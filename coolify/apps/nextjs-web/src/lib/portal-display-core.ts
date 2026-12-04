/**
 * portal-display-core.ts — 取引先ポータルでの書類の見せ方（純ロジック・client-safe）。
 *
 * 2 つを決める（app.portal_display_settings — _specs/feature/06-document-dispatch.md §6）:
 *
 *   - showStatus    … 書類の状態（発行済 / 送付済 / 支払済 …）を取引先に見せるか
 *   - numberDisplay … 番号を社内の書類番号で出すか、取引先の注文書番号で出すか
 *
 * 段は有効期限の既定（portal-link-term-core.ts）と同じ:
 *
 *   1. 書類種別 × 取引先 … 支店なら**まず支店、無ければ親の取引先**
 *   2. 書類種別
 *   3. 全体
 *   4. 組み込み（状態は出さない・社内の番号 = 従来の見え方）
 *
 * **列ごとに独立して上の段へ落ちる** — 取引先の行で番号の出し方だけを決め、
 * 状態は書類種別の設定に従う、ができる。ここが唯一の定義で、ポータルの表示も
 * 設定画面の「実際に効く値」もこれを通す。
 */

import type { PortalDocumentType } from "./portal-documents-core";

export const NUMBER_DISPLAY_MODES = [
  "INTERNAL",
  "CUSTOMER_REF",
  "BOTH",
] as const;
export type NumberDisplayMode = (typeof NUMBER_DISPLAY_MODES)[number];

export function isNumberDisplayMode(v: unknown): v is NumberDisplayMode {
  return (
    typeof v === "string" &&
    (NUMBER_DISPLAY_MODES as readonly string[]).includes(v)
  );
}

export const DISPLAY_BUILTIN = {
  showStatus: false,
  numberDisplay: "INTERNAL" as NumberDisplayMode,
};

export interface DisplayRow {
  resourceType: string | null;
  bpId: string | null;
  showStatus: boolean | null;
  numberDisplay: string | null;
}

/** どの段で決まったか（画面に「取引先の設定」などと出すため）。 */
export type DisplaySource = "partner" | "documentType" | "global" | "builtin";

export interface Resolved<T> {
  value: T;
  source: DisplaySource;
  /** source = partner のとき、どの取引先（支店 / 親）の行か。 */
  bpId?: string;
}

export interface ResolvedDisplay {
  showStatus: Resolved<boolean>;
  numberDisplay: Resolved<NumberDisplayMode>;
}

function resolveField<T>(
  rows: readonly DisplayRow[],
  type: PortalDocumentType,
  partyBpIds: readonly (string | null | undefined)[],
  pick: (r: DisplayRow) => T | null,
  builtin: T,
): Resolved<T> {
  for (const bpId of partyBpIds) {
    if (!bpId) continue;
    const hit = rows.find((r) => r.resourceType === type && r.bpId === bpId);
    const v = hit ? pick(hit) : null;
    if (v != null) return { value: v, source: "partner", bpId };
  }
  const byType = rows.find((r) => r.resourceType === type && r.bpId == null);
  const t = byType ? pick(byType) : null;
  if (t != null) return { value: t, source: "documentType" };
  const global = rows.find((r) => r.resourceType == null && r.bpId == null);
  const g = global ? pick(global) : null;
  if (g != null) return { value: g, source: "global" };
  return { value: builtin, source: "builtin" };
}

/**
 * 書類 1 件の見せ方。`partyBpIds` は具体的な順（支店 → 親の取引先）。
 * 知らない番号の出し方（DB 以外から来た値）は無いものとして飛ばす。
 */
export function resolvePortalDisplay(
  rows: readonly DisplayRow[],
  type: PortalDocumentType,
  partyBpIds: readonly (string | null | undefined)[],
): ResolvedDisplay {
  return {
    showStatus: resolveField(
      rows,
      type,
      partyBpIds,
      (r) => r.showStatus,
      DISPLAY_BUILTIN.showStatus,
    ),
    numberDisplay: resolveField(
      rows,
      type,
      partyBpIds,
      (r) => (isNumberDisplayMode(r.numberDisplay) ? r.numberDisplay : null),
      DISPLAY_BUILTIN.numberDisplay,
    ),
  };
}

/**
 * 取引先に見せる状態。**書類ごとの生の状態ではなく、社外向けに畳んだもの**。
 * そもそもポータルに出る状態（portal-documents-core.ts VISIBLE_*_STATUS）しか
 * 来ないので、ここに無い値は null（出さない）にする。
 *
 * 注文請書の 承認済 / 展開済 / アーカイブ は社内の段取りの違いで、取引先から
 * 見ればどれも「確定」— 分けて見せる意味が無い。
 */
export const PORTAL_STATUSES = [
  "issued",
  "confirmed",
  "delivered",
  "sent",
  "paid",
] as const;
export type PortalStatus = (typeof PORTAL_STATUSES)[number];

const STATUS_MAP: Record<PortalDocumentType, Record<string, PortalStatus>> = {
  quotes: { ISSUED: "issued" },
  order_acceptances: {
    APPROVED: "confirmed",
    COMPLETED: "confirmed",
    ARCHIVED: "confirmed",
  },
  delivery_notes: { ISSUED: "issued", DELIVERED: "delivered" },
  invoices: { ISSUED: "issued", SENT: "sent", PAID: "paid" },
};

export function portalStatusOf(
  type: PortalDocumentType,
  status: string,
): PortalStatus | null {
  return STATUS_MAP[type][status] ?? null;
}

/** 状態バッジの色（_specs/design.md §9 の発行済 = blue / 送付済 = violet / 済 = green）。 */
export const PORTAL_STATUS_COLOR: Record<PortalStatus, string> = {
  issued: "blue",
  confirmed: "blue",
  delivered: "green",
  sent: "violet",
  paid: "green",
};

/** 取引先の注文書番号を 1 つの文字列にする（重複を落とし、出てきた順）。 */
export function joinCustomerRefs(
  refs: readonly (string | null | undefined)[],
): string | null {
  const out: string[] = [];
  for (const r of refs) {
    const v = r?.trim();
    if (v && !out.includes(v)) out.push(v);
  }
  return out.length ? out.join(", ") : null;
}

/**
 * 番号の見せ方。`number` は社内の書類番号、`customerRef` は取引先の注文書番号
 * （無ければ null）。
 *
 *   INTERNAL      … 社内の番号だけ（従来どおり）
 *   CUSTOMER_REF  … 取引先の番号を出す。**無い書類は社内の番号に落ちる**
 *                   （番号の無い行を作らない — 見積書には取引先の番号が無い）
 *   BOTH          … 社内の番号 + 取引先の番号を添える
 */
export function portalNumberDisplay(
  mode: NumberDisplayMode,
  number: string,
  customerRef: string | null,
): { displayNumber: string; subNumber: string | null } {
  if (mode === "CUSTOMER_REF" && customerRef) {
    return { displayNumber: customerRef, subNumber: null };
  }
  if (mode === "BOTH" && customerRef) {
    return { displayNumber: number, subNumber: customerRef };
  }
  return { displayNumber: number, subNumber: null };
}
