/**
 * login-history-filter-core.ts — ログイン履歴（SY0D）の URL クエリ → 絞り込み値。
 *
 * クエリ文字列は誰でも書き換えられる。許可した値以外を Prisma の enum 条件に
 * そのまま流すと PrismaClientValidationError で画面ごと 500 になるので、
 * ここで許可リストと突き合わせて**外れた値は null（絞り込みなし）**に倒す —
 * `days` が既に「範囲外は既定 7 日」としているのに揃える。
 *
 * 純関数（DB・セッションに触れない）。値の集合は lib/login-attempts.ts の
 * LoginAttemptFilter と、Prisma enum（LOGIN_OUTCOME / DEVICE_OWNERSHIP）が正。
 */

import { isUuid } from "@/lib/audit-record-key-core";
import type { DeviceOwnership } from "@/lib/device-ownership-core";

export const LOGIN_OUTCOMES = ["SUCCESS", "FAILURE"] as const;
export type LoginOutcome = (typeof LOGIN_OUTCOMES)[number];

/** 画面の「アプリ」絞り込み（面）。app 列そのものではない（PORTAL は method 接頭辞）。 */
export const LOGIN_SURFACES = ["WEB", "KIOSK", "PORTAL"] as const;
export type LoginSurface = (typeof LOGIN_SURFACES)[number];

export const DEVICE_OWNERSHIPS = [
  "COMPANY_MANAGED",
  "COMPANY_NETWORK",
  "UNMANAGED",
  "UNKNOWN",
] as const satisfies readonly DeviceOwnership[];

/** 何日ぶんを見るか。範囲外・非数は既定 7 日。 */
export const DEFAULT_LOGIN_HISTORY_DAYS = 7;
export const MAX_LOGIN_HISTORY_DAYS = 400;

function oneOf<T extends string>(
  allowed: readonly T[],
  value: string | null | undefined,
): T | null {
  return value != null && (allowed as readonly string[]).includes(value)
    ? (value as T)
    : null;
}

export function parseLoginOutcome(
  value: string | null | undefined,
): LoginOutcome | null {
  return oneOf(LOGIN_OUTCOMES, value);
}

export function parseLoginSurface(
  value: string | null | undefined,
): LoginSurface | null {
  return oneOf(LOGIN_SURFACES, value);
}

export function parseDeviceOwnership(
  value: string | null | undefined,
): DeviceOwnership | null {
  return oneOf(DEVICE_OWNERSHIPS, value);
}

export function parseLoginHistoryDays(
  value: string | null | undefined,
): number {
  const days = Number(value ?? DEFAULT_LOGIN_HISTORY_DAYS);
  return Number.isFinite(days) && days > 0 && days <= MAX_LOGIN_HISTORY_DAYS
    ? days
    : DEFAULT_LOGIN_HISTORY_DAYS;
}

/**
 * 「ユーザー」の絞り込み（`?user=<users.id>`）。uuid の形をしていない値は
 * null（絞り込みなし）— user_id は uuid 列なので、形の違う値を Postgres に
 * 渡すと invalid input syntax で 500 になる。
 */
export function parseLoginUserId(
  value: string | null | undefined,
): string | null {
  return value != null && isUuid(value) ? value.toLowerCase() : null;
}

/**
 * SY0D をあるユーザーに絞って開く URL（SY01 ユーザー詳細からの導線）。
 * days を渡すと期間も合わせる（埋め込み表示は直近 30 日なので、
 * 「続きを見る」で期間が縮まないように）。
 */
export function loginHistoryHrefForUser(userId: string, days?: number): string {
  const q = new URLSearchParams({ user: userId });
  if (days != null) q.set("days", String(days));
  return `/settings/login-history?${q.toString()}`;
}

/** 「ユーザー」絞り込みの候補・選択中の表示名（同姓の人を見分けられる形）。 */
export function loginHistoryUserLabel(u: {
  displayName: string;
  username: string;
}): string {
  return `${u.displayName}（${u.username}）`;
}
