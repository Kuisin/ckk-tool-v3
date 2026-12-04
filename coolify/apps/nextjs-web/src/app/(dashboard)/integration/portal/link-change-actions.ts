"use server";

/**
 * Server Actions — 社外アクセス（書類リンク）の期限の変更・削除の申請
 * （_specs/feature/06-document-dispatch.md §4）。
 *
 * 申請できるのは、リンクが指す書類を直せる人（書類の UPDATE）か、取引先ポータルの
 * 管理（portal_admin:UPDATE）を持つ人。承認・差し戻しは承認設定（CA11）の
 * 「社外アクセスの変更」の段の承認者（checkApprovalDocAccess("portal_admin")）。
 * 段が無ければ申請と同時に当たる。
 */

import { revalidatePath } from "next/cache";
import { getTranslations } from "next-intl/server";
import { z } from "zod";
import { actOnCurrentStep, cancelApprovalFlow } from "@/lib/approvals";
import { checkApprovalDocAccess, checkPermission } from "@/lib/authz";
import { prisma } from "@/lib/db";
import { docDisplayId } from "@/lib/doc-ref";
import {
  isPortalDocumentType,
  PORTAL_DOCUMENT_DETAIL,
  PORTAL_DOCUMENT_PERMISSION,
} from "@/lib/portal-documents-core";
import {
  applyLinkChange,
  closeLinkChange,
  LINK_CHANGE_TARGET,
  linkChangeDocument,
  requestLinkChange,
} from "@/lib/portal-link-changes";
import { LINK_CHANGE_KINDS } from "@/lib/portal-link-changes-core";
import {
  type ActionResult,
  actionError,
  actionOk,
  prismaErrorMessage,
} from "@/lib/server-action";

const uuid = z.string().uuid();

async function revalidateFor(changeOrLink: {
  resourceType: string;
  docRef: string;
}) {
  revalidatePath("/integration/portal", "layout");
  if (isPortalDocumentType(changeOrLink.resourceType)) {
    const d = PORTAL_DOCUMENT_DETAIL[changeOrLink.resourceType];
    revalidatePath(
      `${d.path}/${docDisplayId(changeOrLink.resourceType, changeOrLink.docRef)}`,
    );
  }
}

/** 書類を直せる人、または取引先ポータルの管理者。 */
async function gateForLink(linkId: string) {
  const tr = await getTranslations();
  if (!uuid.safeParse(linkId).success) {
    return { ok: false as const, error: tr("common.invalidInput") };
  }
  const link = await prisma.portalDocumentLink.findUnique({
    where: { id: linkId },
    select: { resourceType: true, resourceId: true },
  });
  if (!link || !isPortalDocumentType(link.resourceType)) {
    return { ok: false as const, error: tr("common.targetRecordNotFound") };
  }
  const doc = await checkPermission(
    PORTAL_DOCUMENT_PERMISSION[link.resourceType],
    "UPDATE",
  );
  const authz = doc.ok ? doc : await checkPermission("portal_admin", "UPDATE");
  if (!authz.ok) return { ok: false as const, error: authz.error };
  return {
    ok: true as const,
    userId: authz.userId,
    resourceType: link.resourceType,
    docRef: link.resourceId,
  };
}

const requestSchema = z.object({
  linkId: uuid,
  kind: z.enum(LINK_CHANGE_KINDS),
  newExpiresAt: z.string().datetime().nullable(),
  reason: z.string().max(1000),
});
export type LinkChangeInput = z.infer<typeof requestSchema>;

/**
 * 期限の延長・短縮・削除を申請する。段が無ければその場で当たる
 * （`applied: true`）。削除は申請の時点でリンクが止まる。
 */
export async function requestPortalLinkChange(
  input: LinkChangeInput,
): Promise<ActionResult<{ applied: boolean }>> {
  const tr = await getTranslations();
  const parsed = requestSchema.safeParse(input);
  if (!parsed.success) return actionError(tr("common.invalidInput"));
  const g = await gateForLink(parsed.data.linkId);
  if (!g.ok) return actionError(g.error);
  try {
    const r = await requestLinkChange(
      {
        linkId: parsed.data.linkId,
        kind: parsed.data.kind,
        newExpiresAt: parsed.data.newExpiresAt
          ? new Date(parsed.data.newExpiresAt)
          : null,
        reason: parsed.data.reason,
      },
      g.userId,
    );
    await revalidateFor(g);
    if (!r.ok) return actionError(r.error);
    return actionOk({ applied: r.applied });
  } catch (e) {
    return actionError(
      prismaErrorMessage(e, tr("portalLinkChange.requestFailed"), tr),
    );
  }
}

async function changeTarget(changeId: string) {
  if (!uuid.safeParse(changeId).success) return null;
  const change = await prisma.portalLinkChange.findUnique({
    where: { id: changeId },
    select: { status: true, requestedBy: true },
  });
  if (!change) return null;
  const doc = await linkChangeDocument(changeId);
  return doc ? { ...change, ...doc } : null;
}

/** 承認する。最終承認ならその場で当てる。 */
export async function approvePortalLinkChange(
  changeId: string,
): Promise<ActionResult<{ completed: boolean }>> {
  const tr = await getTranslations();
  const authz = await checkApprovalDocAccess("portal_admin");
  if (!authz.ok) return actionError(authz.error);
  const target = await changeTarget(changeId);
  if (!target) return actionError(tr("common.targetRecordNotFound"));
  if (target.status !== "PENDING") {
    return actionError(tr("approvals.engine.alreadyProcessed"));
  }
  try {
    const acted = await actOnCurrentStep({
      targetType: LINK_CHANGE_TARGET,
      targetId: changeId,
      action: "APPROVED",
    });
    if (!acted.ok) {
      return actionError(acted.error ?? tr("common.couldNotApprove"));
    }
    if (!acted.flowCompleted) {
      await revalidateFor(target);
      return actionOk({ completed: false });
    }
    const applied = await applyLinkChange(changeId, authz.userId);
    await revalidateFor(target);
    if (!applied.ok) return actionError(applied.error);
    return actionOk({ completed: true });
  } catch (e) {
    return actionError(prismaErrorMessage(e, tr("common.couldNotApprove"), tr));
  }
}

/** 差し戻す（何も当てない。削除の申請なら止めたリンクを戻す）。 */
export async function rejectPortalLinkChange(
  changeId: string,
  reason: string,
): Promise<ActionResult> {
  const tr = await getTranslations();
  const authz = await checkApprovalDocAccess("portal_admin");
  if (!authz.ok) return actionError(authz.error);
  if (!reason.trim()) return actionError(tr("common.enterAReasonForSendingIt"));
  const target = await changeTarget(changeId);
  if (!target) return actionError(tr("common.targetRecordNotFound"));
  if (target.status !== "PENDING") {
    return actionError(tr("approvals.engine.alreadyProcessed"));
  }
  try {
    const acted = await actOnCurrentStep({
      targetType: LINK_CHANGE_TARGET,
      targetId: changeId,
      action: "REJECTED",
      comment: reason,
    });
    if (!acted.ok) {
      return actionError(acted.error ?? tr("common.couldNotSendItBack"));
    }
    const closed = await closeLinkChange(changeId, "REJECTED", authz.userId);
    await revalidateFor(target);
    if (!closed.ok) return actionError(closed.error);
    return actionOk();
  } catch (e) {
    return actionError(
      prismaErrorMessage(e, tr("common.couldNotSendItBack"), tr),
    );
  }
}

/** 申請した本人（または取引先ポータルの管理者）が取り下げる。 */
export async function cancelPortalLinkChange(
  changeId: string,
): Promise<ActionResult> {
  const tr = await getTranslations();
  const target = await changeTarget(changeId);
  if (!target) return actionError(tr("common.targetRecordNotFound"));
  const authz = await checkPermission("portal_admin", "UPDATE");
  const self = await checkPermission(
    isPortalDocumentType(target.resourceType)
      ? PORTAL_DOCUMENT_PERMISSION[target.resourceType]
      : "portal_admin",
    "UPDATE",
  );
  const actor = authz.ok ? authz : self;
  if (!actor.ok) return actionError(actor.error);
  if (!authz.ok && target.requestedBy !== actor.userId) {
    return actionError(tr("portalLinkChange.onlyRequesterCanCancel"));
  }
  if (target.status !== "PENDING") {
    return actionError(tr("approvals.engine.alreadyProcessed"));
  }
  // 進行中の承認依頼も取り下げる（承認者の一覧に残さない）。
  await cancelApprovalFlow({
    targetType: LINK_CHANGE_TARGET,
    targetId: changeId,
  });
  const closed = await closeLinkChange(changeId, "CANCELLED", actor.userId);
  await revalidateFor(target);
  if (!closed.ok) return actionError(closed.error);
  return actionOk();
}
