/**
 * bug-report-settings.ts — バグ報告の GitHub 連携の設定（server-only）。
 *
 * 画面（GB11 バグ報告の「GitHub 連携」— system 権限）から設定・変更する。
 * 環境変数にしないのは、トークンの差し替えのたびに Coolify の編集と再デプロイを
 * 要らなくするため（利用者の判断）。
 *
 *   bug_report.github_repo   "owner/repo"
 *   bug_report.github_token  secret-box の封筒（SETTINGS_ENCRYPTION_KEY で暗号化）
 *
 * トークンは AI プロバイダ（XI11）と同じ扱い: 画面へは状態と下 4 桁だけを返し、
 * 平文に触れるのは `githubCredentials()` だけ。監査ログにも残さない。
 * 鍵が無いときは保存を拒否する（守れない秘密は預からない）。
 */

import "server-only";
import type { TokenStatus } from "./ai-provider-core";
import { readConfigNamespace, writeConfigValues } from "./app-config";
import {
  ENCRYPTION_KEY_ENV,
  hasEncryptionKey,
  openSecret,
  sealedLast4,
  sealSecret,
} from "./secret-box";

export type { TokenStatus };

const NAMESPACE = "bug_report";
const REPO_KEY = "bug_report.github_repo";
const TOKEN_KEY = "bug_report.github_token";
const TOKEN_AAD = `system_settings:${TOKEN_KEY}`;

/** owner/repo（GitHub の名前に使える文字だけ）。 */
export const GITHUB_REPO_RE = /^[A-Za-z0-9-]+\/[A-Za-z0-9._-]+$/;

export interface BugReportSettingsView {
  repo: string;
  tokenStatus: TokenStatus;
  tokenLast4: string | null;
  encryptionKeyPresent: boolean;
  encryptionKeyEnv: string;
  /** リポジトリとトークンが揃い、Issue を作れる状態か */
  enabled: boolean;
}

function tokenStatusOf(stored: unknown): TokenStatus {
  const opened = openSecret(stored, TOKEN_AAD);
  if (opened.ok) return opened.usedPreviousKey ? "rotate-pending" : "set";
  if (opened.reason === "absent") return "absent";
  if (opened.reason === "no-key") return "no-key";
  return "undecryptable";
}

/** 画面用（**平文トークンは返さない**）。 */
export async function getBugReportSettings(): Promise<BugReportSettingsView> {
  const byKey = await readConfigNamespace(NAMESPACE);
  const repo =
    typeof byKey.get(REPO_KEY) === "string"
      ? (byKey.get(REPO_KEY) as string)
      : "";
  const stored = byKey.get(TOKEN_KEY) ?? null;
  const tokenStatus = tokenStatusOf(stored);
  return {
    repo,
    tokenStatus,
    tokenLast4: sealedLast4(stored),
    encryptionKeyPresent: hasEncryptionKey(),
    encryptionKeyEnv: ENCRYPTION_KEY_ENV,
    enabled:
      GITHUB_REPO_RE.test(repo) &&
      (tokenStatus === "set" || tokenStatus === "rotate-pending"),
  };
}

/** Issue を作る側だけが呼ぶ。揃っていなければ null（＝連携しない）。 */
export async function githubCredentials(): Promise<{
  repo: string;
  token: string;
} | null> {
  const byKey = await readConfigNamespace(NAMESPACE);
  const repo = byKey.get(REPO_KEY);
  if (typeof repo !== "string" || !GITHUB_REPO_RE.test(repo)) return null;
  const opened = openSecret(byKey.get(TOKEN_KEY) ?? null, TOKEN_AAD);
  if (!opened.ok) return null;
  return { repo, token: opened.secret };
}

export type TokenAction =
  | { action: "keep" }
  | { action: "set"; value: string }
  | { action: "clear" };

export async function saveBugReportSettings(
  repo: string,
  token: TokenAction,
): Promise<{ ok: true } | { ok: false; reason: "no-key" }> {
  const entries: Record<string, unknown> = { [REPO_KEY]: repo };
  if (token.action === "set") {
    const sealed = sealSecret(token.value, TOKEN_AAD);
    if (!sealed.ok) return { ok: false, reason: "no-key" };
    entries[TOKEN_KEY] = sealed.sealed;
  } else if (token.action === "clear") {
    entries[TOKEN_KEY] = null;
  }
  await writeConfigValues(entries);
  return { ok: true };
}
