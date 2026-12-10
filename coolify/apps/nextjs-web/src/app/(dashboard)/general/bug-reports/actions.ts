"use server";

/**
 * Server Actions — バグ報告の GitHub 連携の設定（GB11。system:UPDATE）。
 *
 * トークンは監査ログに残さない（状態と下 4 桁だけ）— XI11 AI プロバイダと同じ。
 * 報告の送信は components/layout/bug-report-actions.ts。
 */

import { revalidatePath } from "next/cache";
import { getTranslations } from "next-intl/server";
import { z } from "zod";
import { recordAudit } from "@/lib/audit";
import { checkPermission } from "@/lib/authz";
import { probeGithubRepo } from "@/lib/bug-report-github";
import {
  type BugReportSettingsView,
  GITHUB_REPO_RE,
  getBugReportSettings,
  githubCredentials,
  issueGithubState,
  removeGithubApp,
  saveBugReportSettings,
} from "@/lib/bug-report-settings";
import { bugReportAppManifest } from "@/lib/github-app";
import { appBaseUrl } from "@/lib/mailer";
import { hasEncryptionKey } from "@/lib/secret-box";
import { type ActionResult, actionError, actionOk } from "@/lib/server-action";

const BASE_PATH = "/general/bug-reports";

function payloadSchema(tr: Awaited<ReturnType<typeof getTranslations>>) {
  return z.object({
    repo: z
      .string()
      .trim()
      .regex(GITHUB_REPO_RE, tr("general.bugReportActions.invalidRepo")),
    /** 未入力なら既存のトークンを維持する。 */
    token: z.string().trim().default(""),
    clearToken: z.boolean().default(false),
  });
}

export type BugReportSettingsPayload = z.input<
  ReturnType<typeof payloadSchema>
>;

function redact(v: BugReportSettingsView) {
  return {
    repo: v.repo,
    token:
      v.tokenStatus === "absent"
        ? null
        : `${v.tokenStatus} ****${v.tokenLast4 ?? ""}`,
  };
}

export async function updateBugReportSettings(
  payload: BugReportSettingsPayload,
): Promise<ActionResult> {
  const tr = await getTranslations();
  const authz = await checkPermission("system", "UPDATE");
  if (!authz.ok) return actionError(authz.error);
  const parsed = payloadSchema(tr).safeParse(payload);
  if (!parsed.success) {
    return actionError(
      parsed.error.issues[0]?.message ?? tr("common.invalidInput"),
    );
  }
  const { repo, token, clearToken } = parsed.data;
  try {
    const before = await getBugReportSettings();
    const saved = await saveBugReportSettings(
      repo,
      clearToken
        ? { action: "clear" }
        : token
          ? { action: "set", value: token }
          : { action: "keep" },
    );
    if (!saved.ok) {
      return actionError(
        tr("general.bugReportActions.noEncryptionKey", {
          keyEnv: before.encryptionKeyEnv,
        }),
      );
    }
    const after = await getBugReportSettings();
    await recordAudit({
      action: "UPDATE",
      tableName: "system_settings",
      recordId: "bug_report",
      before: redact(before),
      after: redact(after),
    });
    revalidatePath(BASE_PATH);
    return actionOk();
  } catch (e) {
    console.error("updateBugReportSettings failed", e);
    return actionError(tr("general.bugReportActions.saveFailed"));
  }
}

export type ConnectionTestResult =
  | { ok: true; fullName: string; hasIssues: boolean }
  | { ok: false; status: number | null };

/**
 * 接続テスト。保存前の入力値で試せる（トークン欄が空なら保存済みのものを使う）。
 * Issue は作らない。
 */
export async function testBugReportConnection(
  payload: BugReportSettingsPayload,
): Promise<ActionResult<ConnectionTestResult>> {
  const tr = await getTranslations();
  const authz = await checkPermission("system", "UPDATE");
  if (!authz.ok) return actionError(authz.error);
  const parsed = payloadSchema(tr).safeParse(payload);
  if (!parsed.success) {
    return actionError(
      parsed.error.issues[0]?.message ?? tr("common.invalidInput"),
    );
  }
  const { repo, token } = parsed.data;
  const useToken = token || (await githubCredentials())?.token || "";
  if (!useToken) return actionError(tr("general.bugReportActions.enterToken"));
  return actionOk(await probeGithubRepo(repo, useToken));
}

/** GitHub の組織名・ユーザー名に使える文字。 */
const GITHUB_OWNER_RE = /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,38})$/;

/**
 * 専用ボット（GitHub App）の作成を始める。返した URL へマニフェストを
 * POST すると、GitHub の作成画面が中身を埋めた状態で開く（名前はそこで変えられる）。
 * 作成後は /api/github-app/callback へ戻る。
 */
export async function startGithubAppCreation(input: {
  name: string;
  /** 組織に作るときの組織名。空なら操作している人の個人アカウントに作る */
  org: string;
}): Promise<ActionResult<{ actionUrl: string; manifest: string }>> {
  const tr = await getTranslations();
  const authz = await checkPermission("system", "UPDATE");
  if (!authz.ok) return actionError(authz.error);
  if (!hasEncryptionKey()) {
    const v = await getBugReportSettings();
    return actionError(
      tr("general.bugReportActions.noEncryptionKey", {
        keyEnv: v.encryptionKeyEnv,
      }),
    );
  }
  const name = input.name.trim();
  if (!name || name.length > 34) {
    return actionError(tr("general.bugReportActions.invalidAppName"));
  }
  const org = input.org.trim();
  if (org && !GITHUB_OWNER_RE.test(org)) {
    return actionError(tr("general.bugReportActions.invalidOrg"));
  }
  const state = await issueGithubState(authz.userId);
  const base = org
    ? `https://github.com/organizations/${encodeURIComponent(org)}/settings/apps/new`
    : "https://github.com/settings/apps/new";
  return actionOk({
    actionUrl: `${base}?state=${encodeURIComponent(state)}`,
    manifest: JSON.stringify(
      bugReportAppManifest({ name, baseUrl: appBaseUrl() }),
    ),
  });
}

/** ボットとの接続を解除する（GitHub 側の App の削除は GitHub の設定画面で）。 */
export async function disconnectGithubApp(): Promise<ActionResult> {
  const tr = await getTranslations();
  const authz = await checkPermission("system", "UPDATE");
  if (!authz.ok) return actionError(authz.error);
  try {
    const before = await getBugReportSettings();
    await removeGithubApp();
    await recordAudit({
      action: "DELETE",
      tableName: "system_settings",
      recordId: "bug_report.github_app",
      before: before.app ? { slug: before.app.slug, id: before.app.id } : null,
    });
    revalidatePath(BASE_PATH);
    return actionOk();
  } catch (e) {
    console.error("disconnectGithubApp failed", e);
    return actionError(tr("general.bugReportActions.saveFailed"));
  }
}
