/**
 * bug-report-github.ts — バグ報告を GitHub Issue として登録する（サーバー専用）。
 *
 * 報告の正本は audit_logs（bug-report-actions.ts）で、ここは**写し**を課題管理へ
 * 出すだけ。失敗しても報告そのものは成立させる（例外を投げず null を返す）。
 *
 * 接続先とトークンは GB11 の「GitHub 連携」で設定する（bug-report-settings.ts）。
 * 揃っていなければ何もしない — 報告は DB と通知で残るので、縮んでも害は無い。
 * トークンは対象リポジトリ 1 つに絞った fine-grained PAT（Issues: Read and write）。
 *
 * **アプリから Issue を書き換えることはしない**（作るだけ）。状態・議論・
 * クローズは GitHub が正で、アプリ側に写しを持つと食い違う。
 *
 * SDK は足さない — 呼ぶのは REST 2 本（作成と接続確認）だけ。
 */

import "server-only";
import type { BugReportIssue } from "./bug-report-issue-core";
import { githubCredentials } from "./bug-report-settings";

const TIMEOUT_MS = 10_000;
const HEADERS = {
  accept: "application/vnd.github+json",
  "user-agent": "ckk-tool-bug-report",
  "x-github-api-version": "2022-11-28",
};

export interface CreatedIssue {
  number: number;
  url: string;
}

async function post(
  repo: string,
  token: string,
  payload: { title: string; body: string; labels?: string[] },
): Promise<Response> {
  return fetch(`https://api.github.com/repos/${repo}/issues`, {
    method: "POST",
    headers: {
      ...HEADERS,
      authorization: `Bearer ${token}`,
      "content-type": "application/json",
    },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
}

export async function createBugReportIssue(
  issue: BugReportIssue,
): Promise<CreatedIssue | null> {
  const creds = await githubCredentials().catch(() => null);
  if (!creds) return null;
  const { repo, token } = creds;
  try {
    let res = await post(repo, token, issue);
    // ラベルを付ける権限が無い / ラベルが不正なときは 422。ラベル無しで出し直す
    // （ラベルのために報告を落とさない）。
    if (res.status === 422 && issue.labels.length > 0) {
      console.warn("createBugReportIssue: 422 with labels, retrying without");
      res = await post(repo, token, { title: issue.title, body: issue.body });
    }
    if (!res.ok) {
      console.error(
        `createBugReportIssue: GitHub responded ${res.status}`,
        (await res.text()).slice(0, 300),
      );
      return null;
    }
    const data = (await res.json()) as { number?: number; html_url?: string };
    if (typeof data.number !== "number" || typeof data.html_url !== "string") {
      return null;
    }
    return { number: data.number, url: data.html_url };
  } catch (e) {
    console.error("createBugReportIssue: request failed", e);
    return null;
  }
}

export type ProbeOutcome =
  | { ok: true; fullName: string; hasIssues: boolean }
  | { ok: false; status: number | null };

/**
 * 接続確認（GB11 の「接続テスト」）。トークンでリポジトリを読めるかと、
 * Issue が有効かを見る。Issue は作らない（試しに作ると GitHub に残る）。
 * トークンに Issues の書き込み権限があるかは、読むだけでは確かめられない。
 */
export async function probeGithubRepo(
  repo: string,
  token: string,
): Promise<ProbeOutcome> {
  try {
    const res = await fetch(`https://api.github.com/repos/${repo}`, {
      headers: { ...HEADERS, authorization: `Bearer ${token}` },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!res.ok) return { ok: false, status: res.status };
    const data = (await res.json()) as {
      full_name?: string;
      has_issues?: boolean;
    };
    return {
      ok: true,
      fullName: data.full_name ?? repo,
      hasIssues: data.has_issues !== false,
    };
  } catch {
    return { ok: false, status: null };
  }
}
