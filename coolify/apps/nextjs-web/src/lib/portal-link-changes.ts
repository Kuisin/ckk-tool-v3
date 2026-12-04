/**
 * portal-link-changes.ts — 社外アクセスの期限の変更・削除の申請。server-only.
 * _specs/feature/06-document-dispatch.md §4。規則は portal-link-changes-core.ts。
 *
 * 形は工程フロー変更・加工プログラムの変更と同じ:
 *   申請 → 承認設定（CA11「社外アクセスの変更」）に段が無ければその場で当てる
 *        → 段があれば承認依頼。最終承認で当てる。前提が崩れていれば FAILED。
 *
 * **削除は申請の時点でリンクを止める**（suspended_at）。誤送信に気づいたとき、
 * 承認を待たずに開けなくするため。承認で失効が確定し、差し戻し・取り下げで
 * 再開する。止めたときにそのリンクのセッションも使えなくなる（portal-auth.ts
 * がリンクの suspended_at を見る）。
 */

import "server-only";

import { getTranslations } from "next-intl/server";
import { approvalNeed, startApprovalFlow } from "./approvals";
import { recordAudit } from "./audit";
import { prisma } from "./db";
import {
  type LinkChangeKind,
  linkChangeIssue,
} from "./portal-link-changes-core";

export const LINK_CHANGE_TARGET = "portal_link_changes" as const;

type Result<T extends object = object> =
  | ({ ok: true } & T)
  | { ok: false; error: string };

const LINK_SELECT = {
  id: true,
  expiresAt: true,
  revokedAt: true,
  suspendedAt: true,
  resourceType: true,
  resourceId: true,
} as const;

/** 削除の申請が閉じた（差し戻し・取り下げ・失敗）とき、止めたリンクを戻す。 */
async function unsuspend(linkId: string): Promise<void> {
  await prisma.portalDocumentLink.updateMany({
    where: { id: linkId, revokedAt: null },
    data: { suspendedAt: null },
  });
}

/** 申請する。段が無ければその場で当てる（`applied: true`）。 */
export async function requestLinkChange(
  input: {
    linkId: string;
    kind: LinkChangeKind;
    newExpiresAt: Date | null;
    reason: string;
  },
  actorId: string,
): Promise<Result<{ applied: boolean; changeId: string }>> {
  const tr = await getTranslations();
  const link = await prisma.portalDocumentLink.findUnique({
    where: { id: input.linkId },
    select: LINK_SELECT,
  });
  if (!link) return { ok: false, error: tr("common.targetRecordNotFound") };
  const issue = linkChangeIssue(
    input.kind,
    link,
    input.kind === "DELETE" ? null : input.newExpiresAt,
    input.reason,
    new Date(),
  );
  if (issue) return { ok: false, error: tr(`portalLinkChange.issue.${issue}`) };

  const need = await approvalNeed(LINK_CHANGE_TARGET);
  if (need.kind === "blocked") return { ok: false, error: need.error };

  let row: { id: string };
  try {
    row = await prisma.portalLinkChange.create({
      data: {
        linkId: link.id,
        kind: input.kind,
        previousExpiresAt: link.expiresAt,
        newExpiresAt: input.kind === "DELETE" ? null : input.newExpiresAt,
        reason: input.reason.trim(),
        requestedBy: actorId,
      },
      select: { id: true },
    });
  } catch {
    // 部分 unique（リンクごとに保留 1 件）に当たった。
    return { ok: false, error: tr("portalLinkChange.alreadyPending") };
  }

  if (input.kind === "DELETE") {
    await prisma.portalDocumentLink.updateMany({
      where: { id: link.id, revokedAt: null },
      data: { suspendedAt: new Date() },
    });
  }

  await recordAudit({
    action: "UPDATE",
    tableName: "portal_document_links",
    recordId: link.id,
    after: {
      changeRequested: input.kind,
      newExpiresAt: input.newExpiresAt?.toISOString() ?? null,
      reason: input.reason.trim(),
      suspended: input.kind === "DELETE",
    },
  });

  if (need.kind === "skip") {
    const applied = await applyLinkChange(row.id, actorId);
    if (!applied.ok) return applied;
    return { ok: true, applied: true, changeId: row.id };
  }

  const started = await startApprovalFlow({
    targetType: LINK_CHANGE_TARGET,
    targetId: row.id,
    notes: input.reason.trim(),
  });
  if (!started.ok) {
    // 依頼が作れないなら保留行も残さない（承認できない幽霊を作らない）。
    await prisma.portalLinkChange.delete({ where: { id: row.id } });
    if (input.kind === "DELETE") await unsuspend(link.id);
    return {
      ok: false,
      error:
        started.error ??
        tr("production.workOrderFlowChanges.approvalRequestFailedFallback"),
    };
  }
  return { ok: true, applied: false, changeId: row.id };
}

/**
 * 当てる（最終承認、または段が無いときの申請直後）。前提を確かめ直し、崩れて
 * いれば FAILED として残す（削除なら止めたリンクを戻す）。
 */
export async function applyLinkChange(
  changeId: string,
  actorId: string | null,
): Promise<Result> {
  const tr = await getTranslations();
  const change = await prisma.portalLinkChange.findUnique({
    where: { id: changeId },
    select: {
      id: true,
      status: true,
      kind: true,
      newExpiresAt: true,
      link: { select: LINK_SELECT },
    },
  });
  if (!change) return { ok: false, error: tr("common.targetRecordNotFound") };
  if (change.status !== "PENDING") {
    return { ok: false, error: tr("approvals.engine.alreadyProcessed") };
  }
  const now = new Date();
  const kind = change.kind as LinkChangeKind;
  const issue = linkChangeIssue(
    kind,
    change.link,
    change.newExpiresAt,
    "",
    now,
    true,
  );
  if (issue) {
    await prisma.portalLinkChange.update({
      where: { id: change.id },
      data: {
        status: "FAILED",
        error: issue,
        resolvedAt: now,
        resolvedBy: actorId,
      },
      select: { id: true },
    });
    if (kind === "DELETE") await unsuspend(change.link.id);
    return { ok: false, error: tr(`portalLinkChange.issue.${issue}`) };
  }

  await prisma.$transaction(async (tx) => {
    if (kind === "DELETE") {
      await tx.portalDocumentLink.updateMany({
        where: { id: change.link.id, revokedAt: null },
        data: { revokedAt: now, revokedBy: actorId },
      });
    } else {
      await tx.portalDocumentLink.update({
        where: { id: change.link.id },
        data: { expiresAt: change.newExpiresAt as Date },
        select: { id: true },
      });
    }
    await tx.portalLinkChange.update({
      where: { id: change.id },
      data: {
        status: "APPLIED",
        appliedAt: now,
        resolvedAt: now,
        resolvedBy: actorId,
      },
      select: { id: true },
    });
  });
  await recordAudit({
    action: "UPDATE",
    tableName: "portal_document_links",
    recordId: change.link.id,
    before: { expiresAt: change.link.expiresAt.toISOString() },
    after:
      kind === "DELETE"
        ? { revoked: true, via: "portal_link_changes" }
        : {
            expiresAt: (change.newExpiresAt as Date).toISOString(),
            via: "portal_link_changes",
          },
  });
  return { ok: true };
}

/** 差し戻し・取り下げで閉じる（何も当てない。削除なら止めたリンクを戻す）。 */
export async function closeLinkChange(
  changeId: string,
  status: "REJECTED" | "CANCELLED",
  actorId: string | null,
): Promise<Result> {
  const tr = await getTranslations();
  const change = await prisma.portalLinkChange.findUnique({
    where: { id: changeId },
    select: { status: true, kind: true, linkId: true },
  });
  if (!change) return { ok: false, error: tr("common.targetRecordNotFound") };
  if (change.status !== "PENDING") {
    return { ok: false, error: tr("approvals.engine.alreadyProcessed") };
  }
  await prisma.portalLinkChange.update({
    where: { id: changeId },
    data: { status, resolvedAt: new Date(), resolvedBy: actorId },
    select: { id: true },
  });
  if (change.kind === "DELETE") await unsuspend(change.linkId);
  await recordAudit({
    action: "UPDATE",
    tableName: "portal_document_links",
    recordId: change.linkId,
    after: { changeClosed: status },
  });
  return { ok: true };
}

/** 承認一覧・中継ページ用: 申請が指す書類（種別と保存形の参照）。 */
export async function linkChangeDocument(
  changeId: string,
): Promise<{ resourceType: string; docRef: string; kind: string } | null> {
  const row = await prisma.portalLinkChange.findUnique({
    where: { id: changeId },
    select: {
      kind: true,
      link: { select: { resourceType: true, resourceId: true } },
    },
  });
  if (!row) return null;
  return {
    resourceType: row.link.resourceType,
    docRef: row.link.resourceId,
    kind: row.kind,
  };
}
