/**
 * bug-report-issue-core.ts — バグ報告を GitHub Issue の形（題名・本文・ラベル）に
 * する純粋関数。I/O は持たない（送信は bug-report-github.ts）。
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
    "| 項目 | 値 |",
    "| --- | --- |",
    ...rows.map(([k, v]) => `| ${k} | ${cell(v)} |`),
  ].join("\n");
}

export function issueLabels(appEnv: string): string[] {
  return ["bug-report", `env:${appEnv}`];
}

export function buildBugReportIssue(
  input: BugReportIssueInput,
): BugReportIssue {
  const r = input.reporter;
  const d = input.diagnostics;
  const reporterName = r.displayName || r.username || r.id;
  const title = neutralizeMentions(
    oneLine(
      `[バグ報告][${input.appEnv}] ${oneLine(input.description, TITLE_MAX)}`,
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
    "## 何が起きたか",
    "",
    neutralizeMentions(input.description),
    "",
    "## 報告",
    "",
    table([
      ["報告 ID", `bug-report:${input.id}`],
      ["受付日時（サーバー, UTC）", input.receivedAt],
      ["送信日時（端末）", input.clientReportedAt],
      ["報告者", reporterName],
      ["ユーザー名", r.username],
      ["メール", r.email],
      ["ユーザー ID", r.id],
      ["ロール", r.roles.join(", ")],
      ["所属拠点", r.plants.join(", ")],
      ["操作履歴", input.auditUrl],
    ]),
    "",
    "## 環境",
    "",
    table([
      ["ページ URL", d.url],
      ["ページ題名", d.title],
      ["直前のページ", d.referrer],
      ["実行環境", input.appEnv],
      ["コミット", input.commit],
      ["ビルド ID", input.buildId],
      ["アプリバージョン", d.appVersion],
      ["ブラウザ", d.userAgent],
      ["言語 / タイムゾーン", `${d.language ?? ""} / ${d.timezone ?? ""}`],
      [
        "表示領域 / 画面 / DPR",
        `${d.viewport ?? ""} / ${d.screen ?? ""} / ${d.devicePixelRatio ?? ""}`,
      ],
      ["オンライン", d.online],
    ]),
    "",
  ].join("\n");

  const tail = [
    "",
    "<details><summary>構造化データ（AI・自動処理向け）</summary>",
    "",
    fenced(neutralizeMentions(JSON.stringify(structured, null, 2)), "json"),
    "",
    "</details>",
    "",
    "---",
    "アプリのバグ報告ボタンから自動作成されました。",
  ].join("\n");

  // コンソールログは長くなる唯一の節。上限に収まるよう古い側から削る。
  const logHeader = `## コンソールログ（${input.logs.length} 件）\n\n`;
  let logBody = "";
  if (input.logs.length === 0) {
    logBody = "（なし / 添付されていません）\n";
  } else {
    const budget =
      ISSUE_BODY_MAX - head.length - tail.length - logHeader.length - 200;
    let text = neutralizeMentions(logText);
    if (text.length > budget) {
      text = `…（古いログを省略）\n${text.slice(text.length - Math.max(0, budget))}`;
    }
    logBody = `${fenced(text)}\n`;
  }

  let body = `${head}${logHeader}${logBody}${tail}`;
  if (body.length > ISSUE_BODY_MAX)
    body = `${body.slice(0, ISSUE_BODY_MAX - 1)}…`;

  return { title, body, labels: issueLabels(input.appEnv) };
}
