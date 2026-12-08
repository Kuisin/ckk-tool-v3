/**
 * GET /api/github-app/callback — 専用ボット（GitHub App）を作った直後に
 * GitHub から戻ってくる口（マニフェスト方式の redirect_url）。
 *
 * GitHub は使い捨てのコード（1 時間・1 回限り）を付けて戻すので、それを
 * App の資格情報（id・秘密鍵）と引き換え、秘密鍵は封筒に入れて保存する。
 * 続けてインストール画面（どのリポジトリで使うか）へ送る。
 *
 * 門: ログイン + system:UPDATE + 照合値（同じ人が 10 分以内に始めた往復か）。
 */

import { NextResponse } from "next/server";
import { recordAudit } from "@/lib/audit";
import { checkPermission } from "@/lib/authz";
import {
  issueGithubState,
  saveGithubApp,
  verifyGithubState,
} from "@/lib/bug-report-settings";
import { convertManifestCode } from "@/lib/github-app";
import { appBaseUrl } from "@/lib/mailer";

export const dynamic = "force-dynamic";

const BACK = "/general/bug-reports";

function back(result: string): NextResponse {
  return NextResponse.redirect(`${appBaseUrl()}${BACK}?github=${result}`);
}

export async function GET(request: Request): Promise<NextResponse> {
  const authz = await checkPermission("system", "UPDATE");
  if (!authz.ok) return back("denied");

  const url = new URL(request.url);
  const code = url.searchParams.get("code");
  if (!(await verifyGithubState(url.searchParams.get("state"), authz.userId))) {
    return back("expired");
  }
  if (!code) return back("failed");

  const app = await convertManifestCode(code);
  if (!app) return back("failed");

  const saved = await saveGithubApp(
    {
      id: app.id,
      slug: app.slug,
      name: app.name,
      htmlUrl: app.htmlUrl,
      owner: app.owner,
    },
    app.pem,
  );
  if (!saved.ok) return back("no-key");

  await recordAudit({
    action: "CREATE",
    tableName: "system_settings",
    recordId: "bug_report.github_app",
    after: { id: app.id, slug: app.slug, name: app.name, owner: app.owner },
  });

  // 続けてインストール（どのリポジトリで使うか）。戻り先は setup_url。
  const state = await issueGithubState(authz.userId);
  return NextResponse.redirect(
    `https://github.com/apps/${encodeURIComponent(app.slug)}/installations/new?state=${encodeURIComponent(state)}`,
  );
}
