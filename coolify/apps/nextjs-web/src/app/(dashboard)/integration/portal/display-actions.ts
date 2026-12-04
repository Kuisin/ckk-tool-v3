"use server";

/**
 * Server Actions — 取引先ポータルでの書類の見せ方（XP11「書類の見せ方」/
 * MB11 取引先の「ポータルの表示」）。
 *
 * 表は app.portal_display_settings、解決は lib/portal-display-core.ts。
 * 書くのは portal_admin:UPDATE を持つ人だけ（有効期限の既定と同じ）。
 *
 * 一意キーが NULLS NOT DISTINCT の複合キーで、Prisma の upsert は null を含む
 * 複合キーを受けないので、トランザクションの中で「引いて、あれば更新・無ければ
 * 作成・両方空なら削除」をする。
 */

import { revalidatePath } from "next/cache";
import { getTranslations } from "next-intl/server";
import { z } from "zod";
import { recordAudit } from "@/lib/audit";
import { checkPermission } from "@/lib/authz";
import { prisma } from "@/lib/db";
import { isDevFeatureEnabled } from "@/lib/dev-features";
import { NUMBER_DISPLAY_MODES } from "@/lib/portal-display-core";
import {
  PORTAL_DOCUMENT_TYPES,
  type PortalDocumentType,
} from "@/lib/portal-documents-core";
import {
  type ActionResult,
  actionError,
  actionOk,
  prismaErrorMessage,
} from "@/lib/server-action";

const valueSchema = z.object({
  showStatus: z.boolean().nullable(),
  numberDisplay: z.enum(NUMBER_DISPLAY_MODES).nullable(),
});
type Value = z.infer<typeof valueSchema>;

const byTypeSchema = z.object(
  Object.fromEntries(
    PORTAL_DOCUMENT_TYPES.map((t) => [t, valueSchema]),
  ) as Record<PortalDocumentType, typeof valueSchema>,
);

/** 全体の段は「上に従う」を持たない（必ず決まっている）。 */
const globalSchema = z.object({
  showStatus: z.boolean(),
  numberDisplay: z.enum(NUMBER_DISPLAY_MODES),
});

const defaultsSchema = z.object({ global: globalSchema, byType: byTypeSchema });
export type DisplayDefaultsInput = z.infer<typeof defaultsSchema>;
export type DisplayByType = z.infer<typeof byTypeSchema>;

type Tx = Parameters<Parameters<typeof prisma.$transaction>[0]>[0];

function same(a: Value, b: Value): boolean {
  return a.showStatus === b.showStatus && a.numberDisplay === b.numberDisplay;
}

/** 1 つの組の行を、値に合わせて作る・直す・消す。変わったら前後を返す。 */
async function putSetting(
  tx: Tx,
  scope: { resourceType: string | null; bpId: string | null },
  value: Value,
  userId: string,
): Promise<{ before: Value; after: Value } | null> {
  const row = await tx.portalDisplaySetting.findFirst({
    where: { resourceType: scope.resourceType, bpId: scope.bpId },
    select: { id: true, showStatus: true, numberDisplay: true },
  });
  const before: Value = {
    showStatus: row?.showStatus ?? null,
    numberDisplay:
      (row?.numberDisplay as Value["numberDisplay"] | undefined) ?? null,
  };
  if (same(before, value)) return null;
  const empty = value.showStatus == null && value.numberDisplay == null;
  if (empty) {
    if (row) await tx.portalDisplaySetting.delete({ where: { id: row.id } });
  } else if (row) {
    await tx.portalDisplaySetting.update({
      where: { id: row.id },
      data: { ...value, updatedBy: userId },
      select: { id: true },
    });
  } else {
    await tx.portalDisplaySetting.create({
      data: { ...scope, ...value, updatedBy: userId },
      select: { id: true },
    });
  }
  return { before, after: value };
}

function featureOff(tr: Awaited<ReturnType<typeof getTranslations>>) {
  return isDevFeatureEnabled("portal")
    ? null
    : tr("settings.portalActions.featureDisabled");
}

async function audit(
  recordId: string,
  changes: Record<string, { before: Value; after: Value }>,
) {
  if (Object.keys(changes).length === 0) return;
  await recordAudit({
    action: "UPDATE",
    tableName: "portal_display_settings",
    recordId,
    before: Object.fromEntries(
      Object.entries(changes).map(([k, c]) => [k, c.before]),
    ),
    after: Object.fromEntries(
      Object.entries(changes).map(([k, c]) => [k, c.after]),
    ),
  });
}

/** 全体と書類種別ごとの見せ方（XP11）。 */
export async function saveDisplayDefaults(
  input: DisplayDefaultsInput,
): Promise<ActionResult<null>> {
  const tr = await getTranslations();
  const off = featureOff(tr);
  if (off) return actionError(off);
  const authz = await checkPermission("portal_admin", "UPDATE");
  if (!authz.ok) return actionError(authz.error);
  const parsed = defaultsSchema.safeParse(input);
  if (!parsed.success) {
    return actionError(tr("settings.portalDisplay.invalid"));
  }
  const v = parsed.data;
  try {
    const changes = await prisma.$transaction(async (tx) => {
      const out: Record<string, { before: Value; after: Value }> = {};
      const g = await putSetting(
        tx,
        { resourceType: null, bpId: null },
        v.global,
        authz.userId,
      );
      if (g) out.global = g;
      for (const t of PORTAL_DOCUMENT_TYPES) {
        const c = await putSetting(
          tx,
          { resourceType: t, bpId: null },
          v.byType[t],
          authz.userId,
        );
        if (c) out[t] = c;
      }
      return out;
    });
    await audit("defaults", changes);
    revalidatePath("/integration/portal");
    return actionOk(null);
  } catch (e) {
    return actionError(
      prismaErrorMessage(e, tr("settings.portalDisplay.saveFailed"), tr),
    );
  }
}

/** 取引先 × 書類種別の見せ方（MB11）。null = その欄は上の段に従う。 */
export async function savePartnerDisplay(
  bpId: string,
  byType: DisplayByType,
): Promise<ActionResult<null>> {
  const tr = await getTranslations();
  const off = featureOff(tr);
  if (off) return actionError(off);
  const authz = await checkPermission("portal_admin", "UPDATE");
  if (!authz.ok) return actionError(authz.error);
  const id = z.string().uuid().safeParse(bpId);
  const parsed = byTypeSchema.safeParse(byType);
  if (!id.success || !parsed.success) {
    return actionError(tr("settings.portalDisplay.invalid"));
  }
  try {
    const exists = await prisma.businessPartner.findUnique({
      where: { id: id.data },
      select: { id: true },
    });
    if (!exists) return actionError(tr("common.targetBusinessPartnerNotFound"));
    const changes = await prisma.$transaction(async (tx) => {
      const out: Record<string, { before: Value; after: Value }> = {};
      for (const t of PORTAL_DOCUMENT_TYPES) {
        const c = await putSetting(
          tx,
          { resourceType: t, bpId: id.data },
          parsed.data[t],
          authz.userId,
        );
        if (c) out[t] = c;
      }
      return out;
    });
    await audit(id.data, changes);
    revalidatePath(`/master/business-partners/${id.data}`);
    return actionOk(null);
  } catch (e) {
    return actionError(
      prismaErrorMessage(e, tr("settings.portalDisplay.saveFailed"), tr),
    );
  }
}
