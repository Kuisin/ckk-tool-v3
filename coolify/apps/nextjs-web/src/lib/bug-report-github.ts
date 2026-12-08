/**
 * bug-report-github.ts — バグ報告を GitHub Issue として登録する（サーバー専用）。
 *
 * 報告の正本は audit_logs（bug-report-actions.ts）で、ここは**写し**を課題管理へ
 * 出すだけ。失敗しても報告そのものは成立させる（例外を投げず null を返す）。
 *
 * 環境変数（未設定なら何もしない — DEVICE_SIGNALS_SECRET と同じく「無ければ
 * 機能が黙って縮む」側。報告が DB と通知で残るので、縮んでも害は無い）:
 *   BUG_REPORT_GITHUB_TOKEN  Issues: Read and write だけを持つ fine-grained PAT
 *                            （対象リポジトリ 1 つに絞る）
 *   BUG_REPORT_GITHUB_REPO   "owner/repo"（既定 Kuisin/ckk-tool-v3）
 *
 * SDK は足さない — 呼ぶのは POST 1 本だけ。
 */

import "server-only";
import type { BugReportIssue } from "./bug-report-issue-core";

const DEFAULT_REPO = "Kuisin/ckk-tool-v3";
const TIMEOUT_MS = 10_000;

export interface CreatedIssue {
  number: number;
  url: string;
}

export function bugReportGithubEnabled(): boolean {
  return Boolean(process.env.BUG_REPORT_GITHUB_TOKEN);
}

async function post(
  repo: string,
  token: string,
  payload: { title: string; body: string; labels?: string[] },
): Promise<Response> {
  return fetch(`https://api.github.com/repos/${repo}/issues`, {
    method: "POST",
    headers: {
      accept: "application/vnd.github+json",
      authorization: `Bearer ${token}`,
      "content-type": "application/json",
      "user-agent": "ckk-tool-bug-report",
      "x-github-api-version": "2022-11-28",
    },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
}

export async function createBugReportIssue(
  issue: BugReportIssue,
): Promise<CreatedIssue | null> {
  const token = process.env.BUG_REPORT_GITHUB_TOKEN;
  if (!token) return null;
  const repo = process.env.BUG_REPORT_GITHUB_REPO || DEFAULT_REPO;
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
