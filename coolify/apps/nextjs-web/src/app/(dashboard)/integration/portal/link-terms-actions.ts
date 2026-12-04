"use server";

/**
 * Server Actions — 社外アクセスの有効期限の既定（XP11「有効期限」タブ /
 * MB11 取引先の「ポータルの有効期限」タブ）。
 *
 * 表は app.portal_link_terms、解決は lib/portal-link-term-core.ts。
 * 書くのは portal_admin:UPDATE を持つ人だけ（取引先側のタブも同じ権限 —
 * 取引先マスタを直せることと、社外アクセスの長さを決められることは別）。
 *
 * 一意キーが NULLS NOT DISTINCT の複合キーで、Prisma の upsert は null を含む
 * 複合キーを受けないので、トランザクションの中で「引いて、あれば更新・無ければ
 * 作成・空なら削除」をする。
 */

import { revalidatePath } from "next/cache";
import { getTranslations } from "next-intl/server";
import { z } from "zod";
import { recordAudit } from "@/lib/audit";
import { checkPermission } from "@/lib/authz";
import { prisma } from "@/lib/db";
import { isDevFeatureEnabled } from "@/lib/dev-features";
import {
  PORTAL_DOCUMENT_TYPES,
  type PortalDocumentType,
} from "@/lib/portal-documents-core";
import {
  LINK_TERM_MAX_DAYS,
  LINK_TERM_MIN_DAYS,
} from "@/lib/portal-link-term-core";
import {
  type ActionResult,
  actionError,
  actionOk,
  prismaErrorMessage,
} from "@/lib/server-action";

const days = z.number().int().min(LINK_TERM_MIN_DAYS).max(LINK_TERM_MAX_DAYS);
/** 書類種別ごとの日数。null = 設定しない（上の段に従う）。 */
const byTypeSchema = z.object(
  Object.fromEntries(
    PORTAL_DOCUMENT_TYPES.map((t) => [t, days.nullable()]),
  ) as Record<PortalDocumentType, z.ZodNullable<typeof days>>,
);

const defaultsSchema = z.object({ global: days, byType: byTypeSchema });
export type LinkTermDefaultsInput = z.infer<typeof defaultsSchema>;
export type LinkTermByType = z.infer<typeof byTypeSchema>;

type Tx = Parameters<Parameters<typeof prisma.$transaction>[0]>[0];

/** 1 つの組の行を、値に合わせて作る・直す・消す。変わったら true。 */
async function putTerm(
  tx: Tx,
  scope: { resourceType: string | null; bpId: string | null },
  value: number | null,
  userId: string,
): Promise<{ before: number | null; after: number | null } | null> {
  const row = await tx.portalLinkTerm.findFirst({
    where: { resourceType: scope.resourceType, bpId: scope.bpId },
    select: { id: true, days: true },
  });
  const before = row?.days ?? null;
  if (before === value) return null;
  if (value == null) {
    if (row) await tx.portalLinkTerm.delete({ where: { id: row.id } });
  } else if (row) {
    await tx.portalLinkTerm.update({
      where: { id: row.id },
      data: { days: value, updatedBy: userId },
      select: { id: true },
    });
  } else {
    await tx.portalLinkTerm.create({
      data: { ...scope, days: value, updatedBy: userId },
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

/** 全体と書類種別ごとの既定（XP11）。全体は消せない（必ず 1 行）。 */
export async function saveLinkTermDefaults(
  input: LinkTermDefaultsInput,
): Promise<ActionResult<null>> {
  const tr = await getTranslations();
  const off = featureOff(tr);
  if (off) return actionError(off);
  const authz = await checkPermission("portal_admin", "UPDATE");
  if (!authz.ok) return actionError(authz.error);
  const parsed = defaultsSchema.safeParse(input);
  if (!parsed.success) {
    return actionError(tr("settings.portalLinkTerms.daysOutOfRange"));
  }
  const v = parsed.data;
  try {
    const changes = await prisma.$transaction(async (tx) => {
      const out: Record<string, unknown> = {};
      const g = await putTerm(
        tx,
        { resourceType: null, bpId: null },
        v.global,
        authz.userId,
      );
      if (g) out.global = g;
      for (const t of PORTAL_DOCUMENT_TYPES) {
        const c = await putTerm(
          tx,
          { resourceType: t, bpId: null },
          v.byType[t],
          authz.userId,
        );
        if (c) out[t] = c;
      }
      return out;
    });
    if (Object.keys(changes).length > 0) {
      await recordAudit({
        action: "UPDATE",
        tableName: "portal_link_terms",
        recordId: "defaults",
        before: Object.fromEntries(
          Object.entries(changes).map(([k, c]) => [
            k,
            (c as { before: number | null }).before,
          ]),
        ),
        after: Object.fromEntries(
          Object.entries(changes).map(([k, c]) => [
            k,
            (c as { after: number | null }).after,
          ]),
        ),
      });
    }
    revalidatePath("/integration/portal");
    return actionOk(null);
  } catch (e) {
    return actionError(
      prismaErrorMessage(e, tr("settings.portalLinkTerms.saveFailed"), tr),
    );
  }
}

/** 取引先 × 書類種別の既定（MB11）。null = その書類は上の段に従う。 */
export async function savePartnerLinkTerms(
  bpId: string,
  byType: LinkTermByType,
): Promise<ActionResult<null>> {
  const tr = await getTranslations();
  const off = featureOff(tr);
  if (off) return actionError(off);
  const authz = await checkPermission("portal_admin", "UPDATE");
  if (!authz.ok) return actionError(authz.error);
  const id = z.string().uuid().safeParse(bpId);
  const parsed = byTypeSchema.safeParse(byType);
  if (!id.success || !parsed.success) {
    return actionError(tr("settings.portalLinkTerms.daysOutOfRange"));
  }
  try {
    const exists = await prisma.businessPartner.findUnique({
      where: { id: id.data },
      select: { id: true },
    });
    if (!exists) return actionError(tr("common.targetBusinessPartnerNotFound"));
    const changes = await prisma.$transaction(async (tx) => {
      const out: Record<
        string,
        { before: number | null; after: number | null }
      > = {};
      for (const t of PORTAL_DOCUMENT_TYPES) {
        const c = await putTerm(
          tx,
          { resourceType: t, bpId: id.data },
          parsed.data[t],
          authz.userId,
        );
        if (c) out[t] = c;
      }
      return out;
    });
    if (Object.keys(changes).length > 0) {
      await recordAudit({
        action: "UPDATE",
        tableName: "portal_link_terms",
        recordId: id.data,
        before: Object.fromEntries(
          Object.entries(changes).map(([k, c]) => [k, c.before]),
        ),
        after: Object.fromEntries(
          Object.entries(changes).map(([k, c]) => [k, c.after]),
        ),
      });
    }
    revalidatePath(`/master/business-partners/${id.data}`);
    return actionOk(null);
  } catch (e) {
    return actionError(
      prismaErrorMessage(e, tr("settings.portalLinkTerms.saveFailed"), tr),
    );
  }
}
