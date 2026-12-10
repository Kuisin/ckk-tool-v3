import { BugReportsView } from "@/components/general/bug-reports/BugReportsView";
import { checkPermission, sessionUserId } from "@/lib/authz";
import { requireAppRead } from "@/lib/authz-page";
import { getBugReportSettings } from "@/lib/bug-report-settings";
import { defaultBugReportAppName } from "@/lib/github-app";
import { fetchMyBugReports } from "./data";

export const dynamic = "force-dynamic";

/**
 * バグ報告 (GB11) — 自分が送ったバグ報告の記録（送信日時・内容・ページ・
 * GitHub Issue へのリンク）。誰でも開け、見えるのは自分の報告だけ。
 * system:UPDATE を持つ人には GitHub 連携（専用ボットの作成・インストール、
 * リポジトリ、代替のアクセストークン）の設定も出す。
 *
 * 報告の中身・状態はアプリでは編集させない — GitHub の Issue が正。
 */
export default async function BugReportsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const denied = await requireAppRead("bug-reports");
  if (denied) return denied;

  const [userId, canManage] = await Promise.all([
    sessionUserId(),
    checkPermission("system", "UPDATE").then((r) => r.ok),
  ]);
  const [reports, settings] = await Promise.all([
    userId ? fetchMyBugReports(userId) : Promise.resolve([]),
    canManage ? getBugReportSettings() : Promise.resolve(null),
  ]);

  const github = (await searchParams).github;

  return (
    <BugReportsView
      defaultAppName={defaultBugReportAppName()}
      githubResult={typeof github === "string" ? github : null}
      reports={reports}
      settings={settings}
    />
  );
}
