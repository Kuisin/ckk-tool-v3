/**
 * dispatch-analytics.ts — XP11「送付分析」の材料を集める。server-only.
 * 集計の決まりは dispatch-analytics-core.ts（純ロジック）。
 *
 * 期間は**送った日**（document_mail_deliveries.sent_at）で切る。その期間に
 * 1 通でも送った書類が対象で、出来事は期間を問わずその書類のものを数える
 * （月末に送った請求書が翌月に読まれた、を落とさない）。
 */

import "server-only";

import { prisma } from "./db";
import {
  type AnalyticsDoc,
  analyzeDispatch,
  type DispatchAnalytics,
} from "./dispatch-analytics-core";
import { parseDocRef } from "./doc-ref-core";
import { localized } from "./format";
import {
  PORTAL_DOCUMENT_TYPES,
  type PortalDocumentType,
} from "./portal-documents-core";

export interface DispatchAnalyticsFilter {
  type: PortalDocumentType | null;
  bpId: string | null;
  days: number;
}

export interface DispatchAnalyticsResult extends DispatchAnalytics {
  partners: { id: string; name: string }[];
}

/** 1 回に読む送付の上限（それ以上は Metabase で見る）。 */
const MAX_DELIVERIES = 5000;

interface DocParty {
  docRef: string;
  partnerId: string | null;
  partnerParentId: string | null;
  branchId: string | null;
  partnerName: string | null;
  dueDate: Date | null;
}

const BP = { select: { id: true, parentId: true, name: true } } as const;

async function loadDocParties(
  type: PortalDocumentType,
  refs: string[],
): Promise<DocParty[]> {
  if (refs.length === 0) return [];
  const where = { docRef: { in: refs } };
  const map = (r: {
    docRef: string;
    bp: { id: string; parentId: string | null; name: unknown } | null;
    branch: { id: string } | null;
    dueDate?: Date | null;
  }): DocParty => ({
    docRef: r.docRef,
    partnerId: r.bp?.id ?? null,
    partnerParentId: r.bp?.parentId ?? null,
    branchId: r.branch?.id ?? null,
    partnerName: r.bp ? localized(r.bp.name as never) : null,
    dueDate: r.dueDate ?? null,
  });
  switch (type) {
    case "quotes":
      return (
        await prisma.quote.findMany({
          where,
          select: { docRef: true, customerBp: BP, customerBranchBp: BP },
        })
      ).map((r) =>
        map({ docRef: r.docRef, bp: r.customerBp, branch: r.customerBranchBp }),
      );
    case "order_acceptances":
      return (
        await prisma.orderAcceptance.findMany({
          where,
          select: { docRef: true, customerBp: BP, customerBranchBp: BP },
        })
      ).map((r) =>
        map({ docRef: r.docRef, bp: r.customerBp, branch: r.customerBranchBp }),
      );
    case "delivery_notes":
      return (
        await prisma.deliveryNote.findMany({
          where,
          select: { docRef: true, recipientBp: BP, recipientBranchBp: BP },
        })
      ).map((r) =>
        map({
          docRef: r.docRef,
          bp: r.recipientBp,
          branch: r.recipientBranchBp,
        }),
      );
    case "invoices":
      return (
        await prisma.invoice.findMany({
          where,
          select: {
            docRef: true,
            dueDate: true,
            customerBp: BP,
            customerBranchBp: BP,
          },
        })
      ).map((r) =>
        map({
          docRef: r.docRef,
          bp: r.customerBp,
          branch: r.customerBranchBp,
          dueDate: r.dueDate,
        }),
      );
  }
}

export async function loadDispatchAnalytics(
  filter: DispatchAnalyticsFilter,
  now: Date = new Date(),
): Promise<DispatchAnalyticsResult> {
  const since = new Date(now.getTime() - filter.days * 86_400_000);
  const rows = await prisma.documentMailDelivery.findMany({
    where: {
      sentAt: { gte: since },
      ...(filter.type ? { resourceType: filter.type } : {}),
    },
    orderBy: { sentAt: "desc" },
    take: MAX_DELIVERIES,
    select: {
      resourceType: true,
      resourceId: true,
      status: true,
      sentAt: true,
      recipientMasked: true,
      linkId: true,
      link: { select: { expiresAt: true, revokedAt: true } },
    },
  });

  // 書類ごとの取引先（絞り込みと表示）。
  const parties = new Map<string, DocParty & { type: PortalDocumentType }>();
  for (const t of PORTAL_DOCUMENT_TYPES) {
    const refs = [
      ...new Set(
        rows.filter((r) => r.resourceType === t).map((r) => r.resourceId),
      ),
    ];
    for (const p of await loadDocParties(t, refs)) {
      parties.set(`${t}|${p.docRef}`, { ...p, type: t });
    }
  }
  const partnerOptions = new Map<string, string>();
  for (const p of parties.values()) {
    if (p.partnerId && p.partnerName) {
      partnerOptions.set(p.partnerId, p.partnerName);
    }
  }
  const matchesBp = (p: DocParty | undefined) =>
    !filter.bpId ||
    (p != null &&
      (p.partnerId === filter.bpId ||
        p.partnerParentId === filter.bpId ||
        p.branchId === filter.bpId));

  const kept = rows.filter((r) =>
    matchesBp(parties.get(`${r.resourceType}|${r.resourceId}`)),
  );
  const docKeys = [
    ...new Set(kept.map((r) => `${r.resourceType}|${r.resourceId}`)),
  ];
  const docs: AnalyticsDoc[] = docKeys.map((k) => {
    const [type, docRef] = k.split("|") as [string, string];
    const p = parties.get(k);
    return {
      type,
      docRef,
      number: parseDocRef(docRef)?.number ?? docRef,
      partnerName: p?.partnerName ?? null,
      dueDate: p?.dueDate ? p.dueDate.toISOString().slice(0, 10) : null,
    };
  });

  const events =
    docs.length === 0
      ? []
      : await prisma.portalAccessLog.findMany({
          where: {
            OR: PORTAL_DOCUMENT_TYPES.map((t) => ({
              resourceType: t,
              resourceId: {
                in: docs.filter((d) => d.type === t).map((d) => d.docRef),
              },
            })).filter((w) => w.resourceId.in.length > 0),
          },
          select: {
            resourceType: true,
            resourceId: true,
            action: true,
            createdAt: true,
            linkId: true,
          },
        });

  const analytics = analyzeDispatch(
    docs,
    kept.map((r) => ({
      type: r.resourceType,
      docRef: r.resourceId,
      status: r.status,
      sentAt: r.sentAt.toISOString(),
      linkDead: !r.link || r.link.revokedAt != null || r.link.expiresAt <= now,
      recipient: r.recipientMasked,
      linkId: r.linkId,
    })),
    events.map((e) => ({
      type: e.resourceType,
      docRef: e.resourceId,
      action: e.action,
      at: e.createdAt.toISOString(),
      linkId: e.linkId,
    })),
    now,
  );
  return {
    ...analytics,
    partners: [...partnerOptions.entries()]
      .map(([id, name]) => ({ id, name }))
      .sort((a, b) => a.name.localeCompare(b.name, "ja")),
  };
}
