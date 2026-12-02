"use server";

/**
 * ログイン履歴（SY0D）の Server Actions。
 *
 * 詳細（ドロワー）を**開いたときだけ**監査に VIEW を残す。一覧を描くたびに
 * 監査行を出すとノイズになって、本当に中身を見た事実が埋もれる。
 */

import { getTranslations } from "next-intl/server";
import { recordAudit } from "@/lib/audit";
import { checkPermission } from "@/lib/authz";
import { prisma } from "@/lib/db";
import { getLoginAttempt, type LoginAttemptDetail } from "@/lib/login-attempts";
import { loginHistoryUserLabel } from "@/lib/login-history-filter-core";
import { elevationAuditNote, useElevation } from "@/lib/privileged-access";
import type { RecentOption } from "@/lib/recents";
import { type ActionResult, actionError, actionOk } from "@/lib/server-action";

const USER_OPTION_LIMIT = 20;

/**
 * 「ユーザー」絞り込みの候補検索。入口（personal_data:READ）と同じ権限で閉じる —
 * 一覧はすでに全ユーザーのログインを名前つきで見せているので、ここで見える
 * 名前は一覧が見せるもの以上ではない。利用停止中の人も候補に入れる
 * （停止された人の過去のログインを追うのはこの画面の用途そのもの）。
 */
export async function searchLoginHistoryUserOptions(
  query: string,
): Promise<RecentOption[]> {
  if (!(await checkPermission("personal_data", "READ")).ok) return [];
  const q = query.trim();
  const rows = await prisma.user.findMany({
    where: {
      // 機械のアカウント（外部 API クライアントの主体）は人を選ぶ一覧に出さない。
      group: { not: "SYSTEM" },
      ...(q
        ? {
            OR: [
              { displayName: { contains: q, mode: "insensitive" } },
              { username: { contains: q, mode: "insensitive" } },
            ],
          }
        : {}),
    },
    orderBy: { username: "asc" },
    take: USER_OPTION_LIMIT,
    select: { id: true, displayName: true, username: true },
  });
  return rows.map((r) => ({ value: r.id, label: loginHistoryUserLabel(r) }));
}

export async function fetchLoginAttemptDetail(
  id: string,
): Promise<ActionResult<LoginAttemptDetail>> {
  const tr = await getTranslations();
  // 1 件の認証イベントを IP・端末シグネチャ・所有区分まで開く操作。
  // 一覧（誰がいつ入ったか）は personal_data:READ で見えるが、ここから先は
  // 従業員監視に隣接するので承認された期間だけに絞る。
  const gate = await useElevation("personal_data.login_history_detail");
  if (!gate.ok) return actionError(gate.error);

  const row = await getLoginAttempt(id);
  if (!row) {
    return actionError(tr("settings.loginHistoryActions.recordNotFound"));
  }

  await recordAudit({
    action: "VIEW",
    tableName: "login_attempts",
    recordId: id,
    after: {
      viewed: true,
      ...elevationAuditNote(gate, "personal_data.login_history_detail"),
    },
  });
  return actionOk(row);
}
