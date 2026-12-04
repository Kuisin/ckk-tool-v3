/**
 * portal-display.ts — 取引先ポータルでの書類の見せ方を DB から引いて当てる。
 * server-only.
 *
 * 決まりは portal-display-core.ts（純ロジック）。ここは
 *   - 設定の行（app.portal_display_settings）を読む
 *   - 書類ごとの「どの取引先か」（支店 → 親）と取引先の注文書番号を集める
 * だけ。ポータル（portal ロール）からも社内アプリからも呼ぶので、読む列は
 * grants.sql で portal に許した列に限る。
 */

import "server-only";

import { cache } from "react";
import { prisma } from "./db";
import {
  type DisplayRow,
  isNumberDisplayMode,
  joinCustomerRefs,
  type NumberDisplayMode,
  type PortalStatus,
  portalNumberDisplay,
  portalStatusOf,
  type ResolvedDisplay,
  resolvePortalDisplay,
} from "./portal-display-core";
import {
  isPortalDocumentType,
  PORTAL_DOCUMENT_TYPES,
  type PortalDocumentType,
} from "./portal-documents-core";

/** 1 リクエストで何度呼んでも 1 回だけ読む（一覧 + 関連書類で重ねて使うため）。 */
export const loadDisplayRows = cache(async (): Promise<DisplayRow[]> => {
  const rows = await prisma.portalDisplaySetting.findMany({
    // id は主キーで、portal ロールにも読ませてある（grants.sql）。
    select: {
      id: true,
      resourceType: true,
      bpId: true,
      showStatus: true,
      numberDisplay: true,
    },
  });
  return rows.map(({ id: _id, ...r }) => r);
});

/** 見せ方を決める書類 1 件の材料。 */
export interface DisplayTarget {
  type: PortalDocumentType;
  docRef: string;
  /** 社内の書類番号（法人コードなし）。 */
  number: string;
  /** 生の状態（VISIBLE_*_STATUS のどれか）。 */
  status: string;
  /** 宛先の取引先（支店を先に）。親はここで足す。 */
  bpIds: readonly (string | null | undefined)[];
}

export interface PortalDisplayFields {
  /** 取引先に見せる番号（設定によっては取引先の注文書番号）。 */
  displayNumber: string;
  /** 添える番号（BOTH のときの取引先の注文書番号）。無ければ null。 */
  subNumber: string | null;
  /** 取引先に見せる状態。見せない設定なら null。 */
  status: PortalStatus | null;
}

async function parentsOf(
  ids: readonly string[],
): Promise<Map<string, string | null>> {
  if (ids.length === 0) return new Map();
  const rows = await prisma.businessPartner.findMany({
    where: { id: { in: [...ids] } },
    select: { id: true, parentId: true },
  });
  return new Map(rows.map((r) => [r.id, r.parentId]));
}

/** 支店 → その親 → 取引先 → その親、の順（重複なし）。 */
function partyChain(
  bpIds: readonly (string | null | undefined)[],
  parentOf: Map<string, string | null>,
): string[] {
  const out: string[] = [];
  for (const id of bpIds) {
    if (!id) continue;
    for (const v of [id, parentOf.get(id)]) {
      if (v && !out.includes(v)) out.push(v);
    }
  }
  return out;
}

/**
 * 取引先の注文書番号（注文請書の customer_order_ref）。
 *
 *   注文請書 … その請書の番号
 *   納品書   … 出荷書の明細 → 注文明細 → 注文請書
 *   請求書   … 請求明細の注文明細 → 注文請書
 *   見積書   … 無い（注文の前の書類）
 *
 * 複数の注文をまとめた納品書・請求書では、番号を並べて 1 つにする。
 */
export async function customerRefsFor(
  type: PortalDocumentType,
  docRefs: readonly string[],
): Promise<Map<string, string | null>> {
  const out = new Map<string, string | null>();
  if (docRefs.length === 0) return out;
  const refs = [...docRefs];
  switch (type) {
    case "quotes":
      return out;
    case "order_acceptances": {
      const rows = await prisma.orderAcceptance.findMany({
        where: { docRef: { in: refs } },
        select: { docRef: true, customerOrderRef: true },
      });
      for (const r of rows)
        out.set(r.docRef, joinCustomerRefs([r.customerOrderRef]));
      return out;
    }
    case "delivery_notes": {
      const rows = await prisma.deliveryNote.findMany({
        where: { docRef: { in: refs } },
        select: {
          docRef: true,
          deliveryOrder: {
            select: {
              items: {
                orderBy: { sortOrder: "asc" },
                select: {
                  orderLine: {
                    select: {
                      acceptance: { select: { customerOrderRef: true } },
                    },
                  },
                },
              },
            },
          },
        },
      });
      for (const r of rows) {
        out.set(
          r.docRef,
          joinCustomerRefs(
            r.deliveryOrder.items.map(
              (i) => i.orderLine?.acceptance.customerOrderRef,
            ),
          ),
        );
      }
      return out;
    }
    case "invoices": {
      const rows = await prisma.invoice.findMany({
        where: { docRef: { in: refs } },
        select: {
          docRef: true,
          items: {
            orderBy: { sortOrder: "asc" },
            select: {
              orderLine: {
                select: { acceptance: { select: { customerOrderRef: true } } },
              },
            },
          },
        },
      });
      for (const r of rows) {
        out.set(
          r.docRef,
          joinCustomerRefs(
            r.items.map((i) => i.orderLine?.acceptance.customerOrderRef),
          ),
        );
      }
      return out;
    }
  }
}

/**
 * 書類の束に見せ方を当てる。戻り値は docRef → 表示に使う欄。
 * 取引先の注文書番号は、番号の出し方が INTERNAL でない書類だけ引く。
 */
export async function applyPortalDisplay(
  targets: readonly DisplayTarget[],
): Promise<Map<string, PortalDisplayFields>> {
  const out = new Map<string, PortalDisplayFields>();
  if (targets.length === 0) return out;
  const direct = [
    ...new Set(
      targets.flatMap((t) => t.bpIds.filter((v): v is string => Boolean(v))),
    ),
  ];
  const [rows, parentOf] = await Promise.all([
    loadDisplayRows(),
    parentsOf(direct),
  ]);

  const resolved = targets.map((t) => ({
    t,
    d: resolvePortalDisplay(rows, t.type, partyChain(t.bpIds, parentOf)),
  }));

  // 取引先の番号が要る書類だけ、種別ごとに 1 回ずつ引く。
  const needRefs = new Map<PortalDocumentType, string[]>();
  for (const { t, d } of resolved) {
    if (d.numberDisplay.value === "INTERNAL") continue;
    const list = needRefs.get(t.type) ?? [];
    list.push(t.docRef);
    needRefs.set(t.type, list);
  }
  const refMaps = await Promise.all(
    [...needRefs].map(
      async ([type, list]) =>
        [type, await customerRefsFor(type, list)] as const,
    ),
  );
  const refOf = new Map(refMaps);

  for (const { t, d } of resolved) {
    const customerRef = refOf.get(t.type)?.get(t.docRef) ?? null;
    out.set(t.docRef, {
      ...portalNumberDisplay(d.numberDisplay.value, t.number, customerRef),
      status: d.showStatus.value ? portalStatusOf(t.type, t.status) : null,
    });
  }
  return out;
}

// ── 設定画面 ──────────────────────────────────────────────────────────────

export interface DisplaySettingValue {
  showStatus: boolean | null;
  numberDisplay: NumberDisplayMode | null;
}

export type DisplayByTypeView = Record<PortalDocumentType, DisplaySettingValue>;

function emptyByType(): DisplayByTypeView {
  return Object.fromEntries(
    PORTAL_DOCUMENT_TYPES.map((t) => [
      t,
      { showStatus: null, numberDisplay: null },
    ]),
  ) as DisplayByTypeView;
}

function toValue(r: DisplayRow): DisplaySettingValue {
  return {
    showStatus: r.showStatus,
    numberDisplay: isNumberDisplayMode(r.numberDisplay)
      ? r.numberDisplay
      : null,
  };
}

/** XP11: 全体と書類種別ごとの設定。 */
export async function loadDisplayDefaults(): Promise<{
  global: DisplaySettingValue;
  byType: DisplayByTypeView;
}> {
  const rows = await loadDisplayRows();
  const byType = emptyByType();
  let global: DisplaySettingValue = { showStatus: null, numberDisplay: null };
  for (const r of rows) {
    if (r.bpId != null) continue;
    if (r.resourceType == null) global = toValue(r);
    else if (isPortalDocumentType(r.resourceType)) {
      byType[r.resourceType] = toValue(r);
    }
  }
  return { global, byType };
}

/**
 * MB11: 取引先の設定と、実際に効く値（支店なら親の取引先 → 書類種別 → 全体）。
 * `effective` は resolvePortalDisplay をそのまま通した結果なので、画面の
 * 「実際の見え方」はポータルの表示と食い違わない。
 */
export async function loadPartnerDisplay(bpId: string): Promise<{
  own: DisplayByTypeView;
  effective: Record<PortalDocumentType, ResolvedDisplay>;
}> {
  const [rows, bp] = await Promise.all([
    loadDisplayRows(),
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
      own[r.resourceType] = toValue(r);
    }
  }
  const parties = [bpId, bp?.parentId ?? null];
  const effective = Object.fromEntries(
    PORTAL_DOCUMENT_TYPES.map((t) => [
      t,
      resolvePortalDisplay(rows, t, parties),
    ]),
  ) as Record<PortalDocumentType, ResolvedDisplay>;
  return { own, effective };
}
