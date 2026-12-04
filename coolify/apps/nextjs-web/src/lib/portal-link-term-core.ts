/**
 * portal-link-term-core.ts — 社外アクセス（書類リンク）の有効期限の既定（純ロジック・client-safe）。
 *
 * 既定は 3 段（app.portal_link_terms — _specs/feature/06-document-dispatch.md §1）:
 *
 *   1. 書類種別 × 取引先 … 支店なら**まず支店、無ければ親の取引先**
 *   2. 書類種別
 *   3. 全体
 *   4. 組み込みの 30 日（全体の行が万一無いとき）
 *
 * 具体的なほうが勝つ。日数は 1〜180（リンクの上限と同じ。DB の CHECK でも閉じる）。
 * **ここが唯一の定義** — 発行ダイアログの既定値もサーバーの期限計算もこれを通す。
 */

import {
  PORTAL_LINK_DEFAULT_TTL_MS,
  PORTAL_LINK_MAX_TTL_MS,
} from "./portal-auth-core";
import type { PortalDocumentType } from "./portal-documents-core";

export const DAY_MS = 24 * 60 * 60 * 1000;
export const LINK_TERM_MIN_DAYS = 1;
export const LINK_TERM_MAX_DAYS = PORTAL_LINK_MAX_TTL_MS / DAY_MS;
export const LINK_TERM_BUILTIN_DAYS = PORTAL_LINK_DEFAULT_TTL_MS / DAY_MS;

export interface LinkTermRow {
  resourceType: string | null;
  bpId: string | null;
  days: number;
}

/** どの段で決まったか（画面に「取引先の設定」などと出すため）。 */
export type LinkTermSource = "partner" | "documentType" | "global" | "builtin";

export interface ResolvedLinkTerm {
  days: number;
  source: LinkTermSource;
  /** source = partner のとき、どの取引先（支店 / 親）の行か。 */
  bpId?: string;
}

export function isValidLinkTermDays(days: number): boolean {
  return (
    Number.isInteger(days) &&
    days >= LINK_TERM_MIN_DAYS &&
    days <= LINK_TERM_MAX_DAYS
  );
}

/**
 * 既定の日数を決める。`partyBpIds` は具体的な順（支店 → 親の取引先）。
 * 範囲外の行（あり得ないが DB 以外から来た値）は無いものとして飛ばす。
 */
export function resolveLinkTermDays(
  rows: readonly LinkTermRow[],
  type: PortalDocumentType,
  partyBpIds: readonly (string | null | undefined)[],
): ResolvedLinkTerm {
  const ok = rows.filter((r) => isValidLinkTermDays(r.days));
  for (const bpId of partyBpIds) {
    if (!bpId) continue;
    const hit = ok.find((r) => r.resourceType === type && r.bpId === bpId);
    if (hit) return { days: hit.days, source: "partner", bpId };
  }
  const byType = ok.find((r) => r.resourceType === type && r.bpId == null);
  if (byType) return { days: byType.days, source: "documentType" };
  const global = ok.find((r) => r.resourceType == null && r.bpId == null);
  if (global) return { days: global.days, source: "global" };
  return { days: LINK_TERM_BUILTIN_DAYS, source: "builtin" };
}

/**
 * 既定の日数から有効期限を出す。書類固有の制約を 2 つ受ける:
 *
 *   - `cap`   … これより後には延ばさない（見積書の有効期限の日の終わり —
 *               期限の過ぎた見積書を開けるリンクを残さない）
 *   - `floor` … これより前には切らない（請求書の支払期日の日の終わり —
 *               支払う前に請求書が開けなくなるのを防ぐ）
 *
 * cap が floor より優先（開けてはいけない書類を開けるほうが害が大きい）。
 * どちらにしてもリンクの上限（180 日）は超えない。発行側が上限ちょうどを拒む
 * ので、日数や上限で決まるときは 1 分手前にする（quoteLinkExpiry と同じ扱い）。
 */
export function linkExpiryFromTerm(
  now: Date,
  days: number,
  limits: { cap?: Date | null; floor?: Date | null } = {},
): Date {
  const clamped = Math.min(
    Math.max(days, LINK_TERM_MIN_DAYS),
    LINK_TERM_MAX_DAYS,
  );
  const hardMax = now.getTime() + LINK_TERM_MAX_DAYS * DAY_MS - 60_000;
  let at = now.getTime() + clamped * DAY_MS - 60_000;
  if (limits.floor && limits.floor.getTime() > at) {
    at = Math.min(limits.floor.getTime(), hardMax);
  }
  if (limits.cap && limits.cap.getTime() < at) at = limits.cap.getTime();
  return new Date(at);
}

/** 日付列（UTC 0 時に入っている暦日）の JST 23:59:59。 */
export function endOfJstDay(date: Date): Date {
  return new Date(date.getTime() + (15 * 60 * 60 - 1) * 1000);
}

/**
 * 発行する人が日数を指定したときに受け付けるか。**既定より長くはできない**
 * （長くするのは承認つきの延長 — §4）。`unrestricted` は XP11 の書類リンク
 * 発行（portal_admin）で、上限 180 日まで自由。
 */
export function isRequestedDaysAllowed(
  requested: number,
  defaultDays: number,
  unrestricted: boolean,
): boolean {
  if (!isValidLinkTermDays(requested)) return false;
  return unrestricted || requested <= defaultDays;
}
