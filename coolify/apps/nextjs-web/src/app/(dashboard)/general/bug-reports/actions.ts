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
  saveBugReportSettings,
} from "@/lib/bug-report-settings";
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
