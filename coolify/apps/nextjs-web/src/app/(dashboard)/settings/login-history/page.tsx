import { getTranslations } from "next-intl/server";
import { LoginHistoryView } from "@/components/settings/security/LoginHistoryView";
import { requireAppRead } from "@/lib/authz-page";
import { prisma } from "@/lib/db";
import {
  getLoginAttemptSummary,
  listLoginAttempts,
} from "@/lib/login-attempts";
import {
  loginHistoryUserLabel,
  parseDeviceOwnership,
  parseLoginHistoryDays,
  parseLoginOutcome,
  parseLoginSurface,
  parseLoginUserId,
} from "@/lib/login-history-filter-core";

export const dynamic = "force-dynamic";

/**
 * ログイン履歴（ZL14）— Web / キオスク両方の認証イベント。system 権限（READ）。
 *
 * 絞り込みは**サーバー側**でやる（ZL11 操作履歴のように全件を持ってきて
 * クライアントで絞る方式は取らない）。認証イベントは 1 日で数千行になりうるし、
 * IP の CIDR 絞り込みは inet の `<<=` に落としたいため。
 */
export default async function LoginHistoryPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const denied = await requireAppRead("login-history");
  if (denied) return denied;

  const sp = await searchParams;
  const one = (key: string): string | null => {
    const v = sp[key];
    const s = Array.isArray(v) ? v[0] : v;
    return s && s.length > 0 ? s : null;
  };

  // enum 列に落ちる値はクエリをそのまま信用せず許可リストで濾す — 外れた値を
  // Prisma に渡すと PrismaClientValidationError で 500 になる（days と同じ扱い）。
  const filter = {
    days: parseLoginHistoryDays(one("days")),
    outcome: parseLoginOutcome(one("outcome")),
    // 「アプリ」の絞り込みは面（Web / 共有端末 / 取引先ポータル）。
    // ポータルは app 列では区別できない（nextjs-web が配信しているので WEB）。
    surface: parseLoginSurface(one("app")),
    ip: one("ip"),
    fingerprint: one("fp"),
    ownership: parseDeviceOwnership(one("own")),
    reason: one("reason"),
    userId: parseLoginUserId(one("user")),
  };

  const tr = await getTranslations();
  const [{ rows, nextCursor }, summary, filterUser] = await Promise.all([
    listLoginAttempts(filter),
    getLoginAttemptSummary(tr),
    // 絞り込み中のユーザーの表示名（選択欄に名前を出すため）。一覧の
    // 「ユーザー」列が見せる以上のものは読まない。
    filter.userId
      ? prisma.user.findUnique({
          where: { id: filter.userId },
          select: { id: true, displayName: true, username: true },
        })
      : null,
  ]);

  return (
    <LoginHistoryView
      filterUser={
        filterUser
          ? { value: filterUser.id, label: loginHistoryUserLabel(filterUser) }
          : null
      }
      hasMore={nextCursor !== null}
      rows={rows}
      summary={summary}
    />
  );
}
