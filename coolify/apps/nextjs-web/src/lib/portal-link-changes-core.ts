/**
 * portal-link-changes-core.ts — 社外アクセス（書類リンク）の期限の変更・削除の
 * 申請の規則（純ロジック・client-safe）。_specs/feature/06-document-dispatch.md §4。
 *
 * 申請のとき（画面とサーバー）と、承認されて**当てるとき**の両方が同じ関数を通す。
 * 当てるときに前提が崩れていれば（もう失効した・期限が過ぎた）FAILED として残す
 * — 古い前提のまま当てない（工程フロー変更と同じ規約）。
 *
 * 上限 180 日は**承認があっても超えない**（利用者の決定）。延長の上限は
 * 「いま」から 180 日（リンクを作った日からではない — 延長するのは今だから）。
 */

import { PORTAL_LINK_MAX_TTL_MS } from "./portal-auth-core";

export const LINK_CHANGE_KINDS = ["EXTEND", "SHORTEN", "DELETE"] as const;
export type LinkChangeKind = (typeof LINK_CHANGE_KINDS)[number];

export interface LinkState {
  expiresAt: Date;
  revokedAt: Date | null;
  suspendedAt: Date | null;
}

export type LinkChangeIssue =
  | "alreadyRevoked"
  | "alreadyExpired"
  | "suspended"
  | "expiryRequired"
  | "notLonger"
  | "notShorter"
  | "inPast"
  | "beyondMax"
  | "reasonRequired";

/**
 * 申請（または適用）してよいか。`applying = true` は承認後に当てるとき —
 * 削除の申請で止めてある（suspended）状態は、当てる側にとっては前提どおり。
 */
export function linkChangeIssue(
  kind: LinkChangeKind,
  link: LinkState,
  newExpiresAt: Date | null,
  reason: string,
  now: Date,
  applying = false,
): LinkChangeIssue | null {
  if (!applying && !reason.trim()) return "reasonRequired";
  if (link.revokedAt) return "alreadyRevoked";
  if (link.suspendedAt && !(applying && kind === "DELETE")) return "suspended";
  if (kind === "DELETE") return null;
  if (link.expiresAt.getTime() <= now.getTime()) return "alreadyExpired";
  if (!newExpiresAt) return "expiryRequired";
  if (newExpiresAt.getTime() <= now.getTime()) return "inPast";
  if (kind === "EXTEND") {
    if (newExpiresAt.getTime() <= link.expiresAt.getTime()) return "notLonger";
    if (newExpiresAt.getTime() - now.getTime() > PORTAL_LINK_MAX_TTL_MS) {
      return "beyondMax";
    }
  } else if (newExpiresAt.getTime() >= link.expiresAt.getTime()) {
    return "notShorter";
  }
  return null;
}

/** 延長で選べる最遅の期限（いまから 180 日の 1 分手前）。 */
export function latestExtension(now: Date): Date {
  return new Date(now.getTime() + PORTAL_LINK_MAX_TTL_MS - 60_000);
}
