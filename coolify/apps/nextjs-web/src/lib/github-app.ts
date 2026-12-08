/**
 * github-app.ts — このシステム専用の GitHub App（ボット）としての認証（server-only）。
 *
 * 個人のアクセストークンだと Issue が「その人が作った」ことになり、人の異動・
 * 退職・トークン失効で連携が止まる。GitHub App はそれ自体が 1 つの主体
 * （`<slug>[bot]`）で、権限はインストール先のリポジトリと Issues だけに絞れる。
 *
 * 認証は 2 段（GitHub の仕様）:
 *   1. App の秘密鍵で JWT（RS256・10 分）を署名する
 *   2. その JWT でインストールのアクセストークン（1 時間）を発行する
 * 2 の結果は期限の 5 分前までプロセス内に覚えておく（報告のたびに発行しない）。
 *
 * 依存は足さない — RS256 は node:crypto の createSign で足りる。
 */

import "server-only";
import { createSign } from "node:crypto";
import { currentAppEnv } from "./app-env";

const API = "https://api.github.com";
const TIMEOUT_MS = 10_000;
export const GITHUB_HEADERS = {
  accept: "application/vnd.github+json",
  "user-agent": "ckk-tool-bug-report",
  "x-github-api-version": "2022-11-28",
};

function base64url(input: Buffer | string): string {
  return Buffer.from(input)
    .toString("base64")
    .replace(/=+$/, "")
    .replace(/\+/g, "-")
    .replace(/\//g, "_");
}

/** App の JWT（iat は時計のずれに備えて 60 秒戻す。exp は上限 10 分の手前）。 */
export function createAppJwt(
  appId: string,
  privateKeyPem: string,
  now: number = Date.now(),
): string {
  const iat = Math.floor(now / 1000) - 60;
  const header = base64url(JSON.stringify({ alg: "RS256", typ: "JWT" }));
  const payload = base64url(
    JSON.stringify({ iat, exp: iat + 9 * 60, iss: appId }),
  );
  const signer = createSign("RSA-SHA256");
  signer.update(`${header}.${payload}`);
  const signature = base64url(signer.sign(privateKeyPem));
  return `${header}.${payload}.${signature}`;
}

const tokenCache = new Map<string, { token: string; expiresAt: number }>();

/** インストールのアクセストークン。失敗は null（呼び出し側で連携を諦める）。 */
export async function installationToken(
  appId: string,
  privateKeyPem: string,
  installationId: string,
): Promise<string | null> {
  const cacheKey = `${appId}:${installationId}`;
  const cached = tokenCache.get(cacheKey);
  if (cached && cached.expiresAt - 5 * 60_000 > Date.now()) return cached.token;
  try {
    const res = await fetch(
      `${API}/app/installations/${encodeURIComponent(installationId)}/access_tokens`,
      {
        method: "POST",
        headers: {
          ...GITHUB_HEADERS,
          authorization: `Bearer ${createAppJwt(appId, privateKeyPem)}`,
        },
        signal: AbortSignal.timeout(TIMEOUT_MS),
      },
    );
    if (!res.ok) {
      console.error(`installationToken: GitHub responded ${res.status}`);
      return null;
    }
    const data = (await res.json()) as { token?: string; expires_at?: string };
    if (!data.token) return null;
    tokenCache.set(cacheKey, {
      token: data.token,
      expiresAt: data.expires_at
        ? Date.parse(data.expires_at)
        : Date.now() + 3_000_000,
    });
    return data.token;
  } catch (e) {
    console.error("installationToken: request failed", e);
    return null;
  }
}

/** 設定を変えたら覚えているトークンを捨てる。 */
export function clearInstallationTokenCache(): void {
  tokenCache.clear();
}

export interface ConvertedApp {
  id: string;
  slug: string;
  name: string;
  htmlUrl: string;
  owner: string;
  pem: string;
}

/**
 * マニフェストから作った App の資格情報を受け取る（コードは 1 時間・1 回限り）。
 * 認証不要の API — コード自体が使い捨ての秘密。
 */
export async function convertManifestCode(
  code: string,
): Promise<ConvertedApp | null> {
  try {
    const res = await fetch(
      `${API}/app-manifests/${encodeURIComponent(code)}/conversions`,
      {
        method: "POST",
        headers: GITHUB_HEADERS,
        signal: AbortSignal.timeout(TIMEOUT_MS),
      },
    );
    if (!res.ok) {
      console.error(`convertManifestCode: GitHub responded ${res.status}`);
      return null;
    }
    const d = (await res.json()) as {
      id?: number;
      slug?: string;
      name?: string;
      html_url?: string;
      owner?: { login?: string };
      pem?: string;
    };
    if (!d.id || !d.slug || !d.pem) return null;
    return {
      id: String(d.id),
      slug: d.slug,
      name: d.name ?? d.slug,
      htmlUrl: d.html_url ?? `https://github.com/apps/${d.slug}`,
      owner: d.owner?.login ?? "",
      pem: d.pem,
    };
  } catch (e) {
    console.error("convertManifestCode: request failed", e);
    return null;
  }
}

/** インストールが触れるリポジトリ（owner/repo）。失敗は null。 */
export async function installationRepositories(
  token: string,
): Promise<string[] | null> {
  try {
    const res = await fetch(`${API}/installation/repositories?per_page=100`, {
      headers: { ...GITHUB_HEADERS, authorization: `Bearer ${token}` },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!res.ok) return null;
    const d = (await res.json()) as {
      repositories?: { full_name?: string }[];
    };
    return (d.repositories ?? []).map((r) => r.full_name ?? "").filter(Boolean);
  } catch {
    return null;
  }
}

/**
 * GitHub App のマニフェスト（作成画面へ POST する JSON）。
 * 権限は Issues の書き込みだけ（Metadata の読み取りは必須で自動）。
 * Webhook は使わないので無効。公開しない（このアカウント / 組織専用）。
 */
export function bugReportAppManifest(input: {
  name: string;
  baseUrl: string;
}): Record<string, unknown> {
  return {
    name: input.name,
    url: input.baseUrl,
    description:
      "CKK tool — files in-app bug reports as GitHub issues. Created from the app (GB11).",
    public: false,
    redirect_url: `${input.baseUrl}/api/github-app/callback`,
    setup_url: `${input.baseUrl}/api/github-app/setup`,
    setup_on_update: true,
    hook_attributes: { url: `${input.baseUrl}/api/health`, active: false },
    default_permissions: { issues: "write", metadata: "read" },
    default_events: [],
  };
}

/**
 * 既定のボット名。dev と main は別の App を作る（DB も鍵も環境ごとに別）ので、
 * 本番以外は環境名を付けて見分ける。GitHub の App 名は全体で一意・34 文字まで
 * — 重なっていたら GitHub の作成画面で変えられる。
 */
export function defaultBugReportAppName(): string {
  const env = currentAppEnv();
  return env === "main"
    ? "CKK Tool Bug Reporter"
    : `CKK Tool Bug Reporter ${env}`;
}
