/**
 * bug-report-issue-core.ts — バグ報告を GitHub Issue の形（題名・本文・ラベル）に
 * する純粋関数。I/O は持たない（送信は bug-report-github.ts）。
 *
 * 本文は英語で固定する — 閲覧者の言語で変わってはいけない（PDF と同じ考え方）
 * うえ、読むのは開発者と AI。利用者が書いた説明だけはそのままの言語で載る。
 *
 * 本文は 2 層:
 *   1. 人が読む節（何が起きたか / 報告者 / 環境 / コンソールログ）
 *   2. 末尾の ```json — 同じ内容を構造化したもの。AI（Claude 等）が Issue を
 *      読んで調べるときはこちらを使えば取り違えない。
 *
 * ★ 利用者が書いた文・コンソールログは**そのまま GitHub に出してはいけない**:
 *   - `@名前` は GitHub がメンションとして通知する。特に `@claude` は
 *     claude.yml を起動する（ルート CLAUDE.md の注意）。全部ゼロ幅空白で割る。
 *   - 中の ``` がコードフェンスを閉じて本文を壊す。中身より長いフェンスで囲む。
 */

/** GitHub の Issue 本文の上限は 65,536 文字。余裕を見てここで切る。 */
export const ISSUE_BODY_MAX = 60_000;
const TITLE_MAX = 120;

import type { BugReportCategory, BugReportLevel } from "./bug-report-kind";

export interface BugReportReporter {
  id: string;
  username: string | null;
  displayName: string | null;
  email: string | null;
  roles: string[];
  plants: string[];
}

export interface BugReportIssueInput {
  /** 報告 id（audit_logs.record_id = `bug-report:<id>`） */
  id: string;
  description: string;
  /** サーバーが受け付けた時刻（ISO 8601、UTC） */
  receivedAt: string;
  /** ブラウザ側で送信を押した時刻（ISO 8601。端末の時計なのでずれ得る） */
  clientReportedAt: string;
  reporter: BugReportReporter;
  appEnv: string;
  /** next build の BUILD_ID（無ければ空） */
  buildId: string;
  /** デプロイしたコミット（Coolify の SOURCE_COMMIT。無ければ空） */
  commit: string;
  diagnostics: Record<string, string | number | boolean>;
  logs: { level: string; at: string; message: string }[];
  /** 操作履歴（ZL11）でこの報告を開く URL（無ければ空） */
  auditUrl: string;
  category: BugReportCategory;
  /** 詳細（大分類「その他」だけ null） */
  subcategory: string | null;
  level: BugReportLevel;
  /** 報告したページのアプリ（操作コード。属さなければ null） */
  app: { key: string; operationCode: string; label: string } | null;
}

export interface BugReportIssue {
  title: string;
  body: string;
  labels: string[];
}

/**
 * `@user` / `@org/team` をメンションにならない形へ（ゼロ幅空白を挟む）。
 * 英数字の直後の @（メールアドレス）は GitHub もメンションにしないので残す。
 */
const ZWSP = String.fromCharCode(0x200b);
export function neutralizeMentions(text: string): string {
  return text.replace(/(?<![A-Za-z0-9._%+-])@(?=[A-Za-z0-9])/g, `@${ZWSP}`);
}

/** 中身に含まれる最長のバッククォート連続より長いフェンスで囲む。 */
export function fenced(text: string, lang = ""): string {
  const longest = Math.max(
    0,
    ...Array.from(text.matchAll(/`+/g), (m) => m[0].length),
  );
  const fence = "`".repeat(Math.max(3, longest + 1));
  return `${fence}${lang}\n${text}\n${fence}`;
}

function oneLine(text: string, max: number): string {
  const s = text.replace(/\s+/g, " ").trim();
  return s.length > max ? `${s.slice(0, max - 1)}…` : s;
}

/** 表のセル用（| と改行を潰す）。 */
function cell(value: unknown): string {
  const s =
    value === null || value === undefined || value === "" ? "—" : String(value);
  return neutralizeMentions(s.replace(/\|/g, "\\|").replace(/\s*\n\s*/g, " "));
}

function table(rows: [string, unknown][]): string {
  return [
    "| Field | Value |",
    "| --- | --- |",
    ...rows.map(([k, v]) => `| ${k} | ${cell(v)} |`),
  ].join("\n");
}

/**
 * Issue のラベル。GitHub 側の絞り込みの軸なので値は英字で固定する:
 *   bug-report / env:<dev|main> / type:<大分類> / type:<大分類>/<詳細> /
 *   severity:<緊急度> / app:<操作コード>
 */
export function issueLabels(input: {
  appEnv: string;
  category: BugReportCategory;
  subcategory: string | null;
  level: BugReportLevel;
  app: { operationCode: string } | null;
}): string[] {
  const labels = [
    "bug-report",
    `env:${input.appEnv}`,
    `type:${input.category}`,
  ];
  if (input.subcategory) {
    labels.push(`type:${input.category}/${input.subcategory}`);
  }
  labels.push(`severity:${input.level}`);
  if (input.app) labels.push(`app:${input.app.operationCode}`);
  return labels;
}

export function buildBugReportIssue(
  input: BugReportIssueInput,
): BugReportIssue {
  const r = input.reporter;
  const d = input.diagnostics;
  const reporterName = r.displayName || r.username || r.id;
  const title = neutralizeMentions(
    oneLine(
      `[${input.level}][${input.appEnv}]${input.app ? `[${input.app.operationCode}]` : ""} ${oneLine(input.description, TITLE_MAX)}`,
      TITLE_MAX,
    ),
  );

  const logText = input.logs
    .map((l) => `${l.at} [${l.level}] ${l.message}`)
    .join("\n");

  // 構造化ブロック（AI 向け）。人向けの節と同じ値を 1 か所にまとめる。
  // ログは人向けの節と二重に持つと上限を食うので件数だけ。
  const structured = {
    schema: "ckk.bug-report/v1",
    id: input.id,
    receivedAt: input.receivedAt,
    clientReportedAt: input.clientReportedAt,
    environment: {
      appEnv: input.appEnv,
      buildId: input.buildId || null,
      commit: input.commit || null,
    },
    category: input.category,
    subcategory: input.subcategory,
    level: input.level,
    app: input.app,
    reporter: r,
    page: {
      url: d.url ?? null,
      title: d.title ?? null,
      referrer: d.referrer ?? null,
    },
    client: Object.fromEntries(
      Object.entries(d).filter(
        ([k]) => !["url", "title", "referrer"].includes(k),
      ),
    ),
    description: input.description,
    consoleLogCount: input.logs.length,
    auditUrl: input.auditUrl || null,
  };

  const head = [
    "## What happened",
    "",
    neutralizeMentions(input.description),
    "",
    "## Report",
    "",
    table([
      [
        "Type",
        input.subcategory
          ? `${input.category} / ${input.subcategory}`
          : input.category,
      ],
      ["Severity", input.level],
      [
        "App",
        input.app ? `${input.app.operationCode} ${input.app.label}` : null,
      ],
      ["Report ID", `bug-report:${input.id}`],
      ["Received (server, UTC)", input.receivedAt],
      ["Sent (device clock)", input.clientReportedAt],
      ["Reporter", reporterName],
      ["Username", r.username],
      ["Email", r.email],
      ["User ID", r.id],
      ["Roles", r.roles.join(", ")],
      ["Sites", r.plants.join(", ")],
      ["Activity log", input.auditUrl],
    ]),
    "",
    "## Environment",
    "",
    table([
      ["Page URL", d.url],
      ["Page title", d.title],
      ["Referrer", d.referrer],
      ["App environment", input.appEnv],
      ["Commit", input.commit],
      ["Build ID", input.buildId],
      ["App version", d.appVersion],
      ["Browser", d.userAgent],
      ["Language / time zone", `${d.language ?? ""} / ${d.timezone ?? ""}`],
      [
        "Viewport / screen / DPR",
        `${d.viewport ?? ""} / ${d.screen ?? ""} / ${d.devicePixelRatio ?? ""}`,
      ],
      ["Online", d.online],
    ]),
    "",
  ].join("\n");

  const tail = [
    "",
    "<details><summary>Structured data (for AI / automation)</summary>",
    "",
    fenced(neutralizeMentions(JSON.stringify(structured, null, 2)), "json"),
    "",
    "</details>",
    "",
    "---",
    "Created automatically from the in-app bug report button.",
  ].join("\n");

  // コンソールログは長くなる唯一の節。上限に収まるよう古い側から削る。
  const logHeader = `## Console logs (${input.logs.length})\n\n`;
  let logBody = "";
  if (input.logs.length === 0) {
    logBody = "(none / not attached)\n";
  } else {
    const budget =
      ISSUE_BODY_MAX - head.length - tail.length - logHeader.length - 200;
    let text = neutralizeMentions(logText);
    if (text.length > budget) {
      text = `… (older logs omitted)\n${text.slice(text.length - Math.max(0, budget))}`;
    }
    logBody = `${fenced(text)}\n`;
  }

  let body = `${head}${logHeader}${logBody}${tail}`;
  if (body.length > ISSUE_BODY_MAX)
    body = `${body.slice(0, ISSUE_BODY_MAX - 1)}…`;

  return { title, body, labels: issueLabels(input) };
}
