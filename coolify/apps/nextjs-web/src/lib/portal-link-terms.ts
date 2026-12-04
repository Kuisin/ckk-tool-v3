/**
 * portal-link-terms.ts — 社外アクセスの有効期限の既定を DB から引いて当てる。
 * server-only.
 *
 * 決まりは portal-link-term-core.ts（純ロジック）。ここは
 *   - 既定の行（app.portal_link_terms）を読む・書く
 *   - 書類ごとに「どの取引先か」「書類固有の上限・下限」を集める
 * だけ（_specs/feature/06-document-dispatch.md §1）。
 */

import "server-only";

import { prisma } from "./db";
import { toDocRef } from "./doc-ref";
import {
  isPortalDocumentType,
  PORTAL_DOCUMENT_TYPES,
  type PortalDocumentType,
} from "./portal-documents-core";
import {
  endOfJstDay,
  LINK_TERM_BUILTIN_DAYS,
  type LinkTermRow,
  linkExpiryFromTerm,
  type ResolvedLinkTerm,
  resolveLinkTermDays,
} from "./portal-link-term-core";

export async function loadLinkTermRows(): Promise<LinkTermRow[]> {
  return prisma.portalLinkTerm.findMany({
    select: { resourceType: true, bpId: true, days: true },
  });
}

/** 書類から読む、期限の決め方に効く材料。 */
interface DocumentLinkContext {
  /** 具体的な順（支店 → その親 → 取引先 → その親）。 */
  partyBpIds: string[];
  /** これより後には延ばさない（見積書の有効期限）。 */
  cap: Date | null;
  /** これより前には切らない（請求書の支払期日）。 */
  floor: Date | null;
}

async function loadParties(
  type: PortalDocumentType,
  docRef: string,
): Promise<{
  ids: (string | null)[];
  cap: Date | null;
  floor: Date | null;
} | null> {
  switch (type) {
    case "quotes": {
      const r = await prisma.quote.findUnique({
        where: { docRef },
        select: {
          customerBranchBpId: true,
          customerBpId: true,
          validUntil: true,
        },
      });
      if (!r) return null;
      return {
        ids: [r.customerBranchBpId, r.customerBpId],
        cap: r.validUntil ? endOfJstDay(r.validUntil) : null,
        floor: null,
      };
    }
    case "order_acceptances": {
      const r = await prisma.orderAcceptance.findUnique({
        where: { docRef },
        select: { customerBranchBpId: true, customerBpId: true },
      });
      if (!r) return null;
      return {
        ids: [r.customerBranchBpId, r.customerBpId],
        cap: null,
        floor: null,
      };
    }
    case "delivery_notes": {
      const r = await prisma.deliveryNote.findUnique({
        where: { docRef },
        select: { recipientBranchBpId: true, recipientBpId: true },
      });
      if (!r) return null;
      return {
        ids: [r.recipientBranchBpId, r.recipientBpId],
        cap: null,
        floor: null,
      };
    }
    case "invoices": {
      const r = await prisma.invoice.findUnique({
        where: { docRef },
        select: { customerBranchBpId: true, customerBpId: true, dueDate: true },
      });
      if (!r) return null;
      return {
        ids: [r.customerBranchBpId, r.customerBpId],
        cap: null,
        floor: r.dueDate ? endOfJstDay(r.dueDate) : null,
      };
    }
  }
}

/**
 * 書類の材料を集める。`resourceId` は番号・参照・URL 形のどれでもよい。
 * 書類が無ければ null。
 */
export async function loadDocumentLinkContext(
  type: PortalDocumentType,
  resourceId: string,
): Promise<DocumentLinkContext | null> {
  const docRef = await toDocRef(type, resourceId);
  if (!docRef) return null;
  const doc = await loadParties(type, docRef);
  if (!doc) return null;
  const direct = doc.ids.filter((id): id is string => Boolean(id));
  // 支店の行が無ければ親の取引先の行を使う — 親を各取引先の直後に差し込む。
  const parents = direct.length
    ? await prisma.businessPartner.findMany({
        where: { id: { in: direct } },
        select: { id: true, parentId: true },
      })
    : [];
  const parentOf = new Map(parents.map((p) => [p.id, p.parentId]));
  const partyBpIds: string[] = [];
  for (const id of direct) {
    for (const v of [id, parentOf.get(id)]) {
      if (v && !partyBpIds.includes(v)) partyBpIds.push(v);
    }
  }
  return { partyBpIds, cap: doc.cap, floor: doc.floor };
}

export interface DocumentLinkDefault extends ResolvedLinkTerm {
  /** 既定どおりに発行したときの有効期限（書類固有の上限・下限込み）。 */
  expiresAt: Date;
  /** 書類固有の上限（見積書の有効期限）。画面の注記用。 */
  cap: Date | null;
}

/** 書類 1 件の既定の日数と、既定どおりの有効期限。書類が無ければ null。 */
export async function resolveDocumentLinkDefault(
  type: PortalDocumentType,
  resourceId: string,
  now: Date = new Date(),
): Promise<DocumentLinkDefault | null> {
  const [ctx, rows] = await Promise.all([
    loadDocumentLinkContext(type, resourceId),
    loadLinkTermRows(),
  ]);
  if (!ctx) return null;
  const term = resolveLinkTermDays(rows, type, ctx.partyBpIds);
  return {
    ...term,
    cap: ctx.cap,
    expiresAt: linkExpiryFromTerm(now, term.days, {
      cap: ctx.cap,
      floor: ctx.floor,
    }),
  };
}

/**
 * 発行する人が日数を指定したときの有効期限。書類固有の**上限だけ**を当てる —
 * 下限（請求書の支払期日まで延ばす）は既定にだけ効かせる。人が意図して短く
 * したものを黙って延ばさない。
 */
export async function documentLinkExpiry(
  type: PortalDocumentType,
  resourceId: string,
  days: number,
  now: Date = new Date(),
): Promise<Date | null> {
  const ctx = await loadDocumentLinkContext(type, resourceId);
  if (!ctx) return null;
  return linkExpiryFromTerm(now, days, { cap: ctx.cap });
}

/** 画面用: 書類種別ごとの日数（null = 設定なし = 上の段に従う）。 */
export type LinkTermByTypeView = Record<PortalDocumentType, number | null>;

function emptyByType(): LinkTermByTypeView {
  return Object.fromEntries(
    PORTAL_DOCUMENT_TYPES.map((t) => [t, null]),
  ) as LinkTermByTypeView;
}

/** XP11: 全体と書類種別ごとの既定。 */
export async function loadLinkTermDefaults(): Promise<{
  global: number;
  byType: LinkTermByTypeView;
}> {
  const rows = await prisma.portalLinkTerm.findMany({
    where: { bpId: null },
    select: { resourceType: true, days: true },
  });
  const byType = emptyByType();
  let global = LINK_TERM_BUILTIN_DAYS;
  for (const r of rows) {
    if (r.resourceType == null) global = r.days;
    else if (isPortalDocumentType(r.resourceType))
      byType[r.resourceType] = r.days;
  }
  return { global, byType };
}

/**
 * MB11: 取引先の既定と、設定が無いときに効く値（支店なら親の取引先 → 書類種別
 * → 全体）。`effective` は resolveLinkTermDays をそのまま通した結果なので、
 * 画面の「実際に使われる日数」はサーバーの計算と食い違わない。
 */
export async function loadPartnerLinkTerms(bpId: string): Promise<{
  own: LinkTermByTypeView;
  effective: Record<PortalDocumentType, ResolvedLinkTerm>;
  parentId: string | null;
}> {
  const [rows, bp] = await Promise.all([
    loadLinkTermRows(),
    prisma.businessPartner.findUnique({
      where: { id: bpId },
      select: { parentId: true },
    }),
  ]);
  const own = emptyByType();
  for (const r of rows) {
    if (
      r.bpId === bpId &&
      r.resourceType &&
      isPortalDocumentType(r.resourceType)
    ) {
      own[r.resourceType] = r.days;
    }
  }
  const parties = [bpId, bp?.parentId ?? null];
  const effective = Object.fromEntries(
    PORTAL_DOCUMENT_TYPES.map((t) => [
      t,
      resolveLinkTermDays(rows, t, parties),
    ]),
  ) as Record<PortalDocumentType, ResolvedLinkTerm>;
  return { own, effective, parentId: bp?.parentId ?? null };
}
