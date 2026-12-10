/**
 * bug-report-settings.ts — バグ報告の GitHub 連携の設定（server-only）。
 *
 * 画面（GB11 バグ報告の「GitHub 連携」— system 権限）から設定・変更する。
 * 環境変数にしないのは、トークンの差し替えのたびに Coolify の編集と再デプロイを
 * 要らなくするため（利用者の判断）。
 *
 *   bug_report.github_repo             "owner/repo"
 *   bug_report.github_app              専用ボット（GitHub App）の id / slug / 名前
 *   bug_report.github_app_key          App の秘密鍵（secret-box の封筒）
 *   bug_report.github_installation_id  リポジトリへのインストール
 *   bug_report.github_token            個人のアクセストークン（封筒。ボットが無いときの代替）
 *   bug_report.github_app_state        App 作成・インストールの往復の照合値（10 分）
 *
 * **ボットが揃っていればボットを使う**（Issue は `<slug>[bot]` が作る）。
 * 揃っていなければアクセストークン、どちらも無ければ連携しない。
 * ボットは GB11 の「専用ボットを作成」から GitHub の作成画面へ渡り、GitHub が
 * 資格情報をアプリへ直接返す（マニフェスト方式）— 鍵を人が持ち運ばない。
 *
 * トークンは AI プロバイダ（XI11）と同じ扱い: 画面へは状態と下 4 桁だけを返し、
 * 平文に触れるのは `githubCredentials()` だけ。監査ログにも残さない。
 * 鍵が無いときは保存を拒否する（守れない秘密は預からない）。
 */

import "server-only";
import { randomBytes, timingSafeEqual } from "node:crypto";
import type { TokenStatus } from "./ai-provider-core";
import { readConfigNamespace, writeConfigValues } from "./app-config";
import { clearInstallationTokenCache, installationToken } from "./github-app";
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
const APP_KEY = "bug_report.github_app";
const APP_PEM_KEY = "bug_report.github_app_key";
const APP_PEM_AAD = `system_settings:${APP_PEM_KEY}`;
const INSTALLATION_KEY = "bug_report.github_installation_id";
const STATE_KEY = "bug_report.github_app_state";
const STATE_TTL_MS = 10 * 60_000;

export interface GithubAppInfo {
  id: string;
  slug: string;
  name: string;
  htmlUrl: string;
  owner: string;
}

function appInfoOf(v: unknown): GithubAppInfo | null {
  if (!v || typeof v !== "object") return null;
  const o = v as Record<string, unknown>;
  if (typeof o.id !== "string" || typeof o.slug !== "string") return null;
  return {
    id: o.id,
    slug: o.slug,
    name: typeof o.name === "string" ? o.name : o.slug,
    htmlUrl:
      typeof o.htmlUrl === "string"
        ? o.htmlUrl
        : `https://github.com/apps/${o.slug}`,
    owner: typeof o.owner === "string" ? o.owner : "",
  };
}

/** owner/repo（GitHub の名前に使える文字だけ）。 */
export const GITHUB_REPO_RE = /^[A-Za-z0-9-]+\/[A-Za-z0-9._-]+$/;

export interface BugReportSettingsView {
  repo: string;
  tokenStatus: TokenStatus;
  tokenLast4: string | null;
  encryptionKeyPresent: boolean;
  encryptionKeyEnv: string;
  /** 専用ボット（GitHub App）。作成済みなら情報、無ければ null */
  app: GithubAppInfo | null;
  /** ボットの秘密鍵を読めるか */
  appKeyStatus: TokenStatus;
  /** リポジトリへインストール済みか */
  installed: boolean;
  /** 実際に使う接続方法 */
  method: "app" | "token" | null;
  /** リポジトリと接続方法が揃い、Issue を作れる状態か */
  enabled: boolean;
}

function tokenStatusOf(stored: unknown, aad: string): TokenStatus {
  const opened = openSecret(stored, aad);
  if (opened.ok) return opened.usedPreviousKey ? "rotate-pending" : "set";
  if (opened.reason === "absent") return "absent";
  if (opened.reason === "no-key") return "no-key";
  return "undecryptable";
}

function readable(status: TokenStatus): boolean {
  return status === "set" || status === "rotate-pending";
}

/** 画面用（**平文トークン・秘密鍵は返さない**）。 */
export async function getBugReportSettings(): Promise<BugReportSettingsView> {
  const byKey = await readConfigNamespace(NAMESPACE);
  const repo =
    typeof byKey.get(REPO_KEY) === "string"
      ? (byKey.get(REPO_KEY) as string)
      : "";
  const stored = byKey.get(TOKEN_KEY) ?? null;
  const tokenStatus = tokenStatusOf(stored, TOKEN_AAD);
  const app = appInfoOf(byKey.get(APP_KEY));
  const appKeyStatus = tokenStatusOf(
    byKey.get(APP_PEM_KEY) ?? null,
    APP_PEM_AAD,
  );
  const installed = typeof byKey.get(INSTALLATION_KEY) === "string";
  const method =
    app && readable(appKeyStatus) && installed
      ? "app"
      : readable(tokenStatus)
        ? "token"
        : null;
  return {
    repo,
    tokenStatus,
    tokenLast4: sealedLast4(stored),
    encryptionKeyPresent: hasEncryptionKey(),
    encryptionKeyEnv: ENCRYPTION_KEY_ENV,
    app,
    appKeyStatus,
    installed,
    method,
    enabled: GITHUB_REPO_RE.test(repo) && method !== null,
  };
}

/**
 * Issue を作る側だけが呼ぶ。揃っていなければ null（＝連携しない）。
 * ボットが揃っていればインストールのトークン（1 時間）を発行して返す。
 */
export async function githubCredentials(): Promise<{
  repo: string;
  token: string;
  method: "app" | "token";
} | null> {
  const byKey = await readConfigNamespace(NAMESPACE);
  const repo = byKey.get(REPO_KEY);
  if (typeof repo !== "string" || !GITHUB_REPO_RE.test(repo)) return null;

  const app = appInfoOf(byKey.get(APP_KEY));
  const installationId = byKey.get(INSTALLATION_KEY);
  const pem = openSecret(byKey.get(APP_PEM_KEY) ?? null, APP_PEM_AAD);
  if (app && pem.ok && typeof installationId === "string") {
    const token = await installationToken(app.id, pem.secret, installationId);
    if (token) return { repo, token, method: "app" };
    // ボットが使えないときは、トークンがあればそちらへ落ちる
  }
  const opened = openSecret(byKey.get(TOKEN_KEY) ?? null, TOKEN_AAD);
  if (!opened.ok) return null;
  return { repo, token: opened.secret, method: "token" };
}

/** 作成直後の App を保存する（秘密鍵は封筒に入れる）。 */
export async function saveGithubApp(
  app: GithubAppInfo,
  pem: string,
): Promise<{ ok: true } | { ok: false; reason: "no-key" }> {
  const sealed = sealSecret(pem, APP_PEM_AAD);
  if (!sealed.ok) return { ok: false, reason: "no-key" };
  await writeConfigValues({
    [APP_KEY]: app,
    [APP_PEM_KEY]: sealed.sealed,
    [INSTALLATION_KEY]: null,
  });
  clearInstallationTokenCache();
  return { ok: true };
}

/** App の秘密鍵（インストールの確認に使う）。 */
export async function githubAppSecret(): Promise<{
  app: GithubAppInfo;
  pem: string;
} | null> {
  const byKey = await readConfigNamespace(NAMESPACE);
  const app = appInfoOf(byKey.get(APP_KEY));
  const pem = openSecret(byKey.get(APP_PEM_KEY) ?? null, APP_PEM_AAD);
  return app && pem.ok ? { app, pem: pem.secret } : null;
}

/**
 * インストールを記録する。リポジトリが未設定で、インストール先が 1 つだけなら
 * それを連携先にする（人が owner/repo を打たずに済む）。
 */
export async function saveInstallation(
  installationId: string,
  repos: string[],
): Promise<void> {
  const byKey = await readConfigNamespace(NAMESPACE);
  const entries: Record<string, unknown> = {
    [INSTALLATION_KEY]: installationId,
  };
  const current = byKey.get(REPO_KEY);
  const hasRepo = typeof current === "string" && GITHUB_REPO_RE.test(current);
  if (!hasRepo && repos.length === 1) entries[REPO_KEY] = repos[0];
  await writeConfigValues(entries);
  clearInstallationTokenCache();
}

/** ボットとの接続をアプリ側で解除する（GitHub 側の App は残る）。 */
export async function removeGithubApp(): Promise<void> {
  await writeConfigValues({
    [APP_KEY]: null,
    [APP_PEM_KEY]: null,
    [INSTALLATION_KEY]: null,
  });
  clearInstallationTokenCache();
}

/**
 * GitHub との往復（作成 → 戻り、インストール → 戻り）の照合値。
 * 戻ってきた要求が、同じ利用者が 10 分以内に始めたものかを確かめる（CSRF 対策）。
 */
export async function issueGithubState(userId: string): Promise<string> {
  const state = randomBytes(24).toString("base64url");
  await writeConfigValues({
    [STATE_KEY]: { state, userId, expiresAt: Date.now() + STATE_TTL_MS },
  });
  return state;
}

export async function verifyGithubState(
  state: string | null,
  userId: string,
): Promise<boolean> {
  if (!state) return false;
  const byKey = await readConfigNamespace(NAMESPACE);
  const v = byKey.get(STATE_KEY) as
    | { state?: string; userId?: string; expiresAt?: number }
    | undefined;
  if (!v?.state || v.userId !== userId) return false;
  if (typeof v.expiresAt !== "number" || v.expiresAt < Date.now()) return false;
  const a = Buffer.from(v.state);
  const b = Buffer.from(state);
  return a.length === b.length && timingSafeEqual(a, b);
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
  clearInstallationTokenCache();
  return { ok: true };
}
