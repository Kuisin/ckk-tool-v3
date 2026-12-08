/**
 * GET /api/github-app/setup — 専用ボットをリポジトリへインストール（または
 * 対象リポジトリを変更）したあとに GitHub から戻ってくる口（setup_url）。
 *
 * 門: ログイン + system:UPDATE。**インストール id は自己申告**なので、そのまま
 * 信じずに、このアプリの App の鍵でそのインストールのトークンを発行できるかで
 * 確かめる — 発行できるのは自分の App のインストールだけ。GitHub の設定画面から
 * 後でリポジトリを変えたときは照合値が付かないので、照合値ではなくこちらを門にする。
 */

import { NextResponse } from "next/server";
import { recordAudit } from "@/lib/audit";
import { checkPermission } from "@/lib/authz";
import { githubAppSecret, saveInstallation } from "@/lib/bug-report-settings";
import { installationRepositories, installationToken } from "@/lib/github-app";
import { appBaseUrl } from "@/lib/mailer";

export const dynamic = "force-dynamic";

const BACK = "/general/bug-reports";

function back(result: string): NextResponse {
  return NextResponse.redirect(`${appBaseUrl()}${BACK}?github=${result}`);
}

export async function GET(request: Request): Promise<NextResponse> {
  const authz = await checkPermission("system", "UPDATE");
  if (!authz.ok) return back("denied");

  const installationId = new URL(request.url).searchParams.get(
    "installation_id",
  );
  if (!installationId || !/^\d+$/.test(installationId)) return back("failed");

  const secret = await githubAppSecret();
  if (!secret) return back("failed");
  const token = await installationToken(
    secret.app.id,
    secret.pem,
    installationId,
  );
  if (!token) return back("failed");

  const repos = (await installationRepositories(token)) ?? [];
  await saveInstallation(installationId, repos);
  await recordAudit({
    action: "UPDATE",
    tableName: "system_settings",
    recordId: "bug_report.github_installation",
    after: { app: secret.app.slug, installationId, repositories: repos },
  });
  return back("installed");
}
