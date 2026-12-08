/**
 * bug-report-kind.ts — バグ報告の「種類」と「緊急度」（クライアント・サーバー共用）。
 *
 * 報告者が選び、GitHub Issue のラベルになる（type:<種類> / severity:<緊急度>）。
 * GitHub 側ではラベルで絞り込み・並べ替えをするので、**値（英字）は変えない** —
 * 変えると過去の Issue と新しい Issue でラベルが割れる。表示名は messages の
 * `layout.bugReportModal.category.*` / `.level.*`。
 *
 * 緊急度は報告者の自己申告。判断の物差しを画面に出して揃える
 * （「業務が止まっているか」「回避策があるか」）。
 */

/**
 * 種類は 2 段（大分類 → 詳細）。技術に詳しくない人が「何が起きたか」から
 * 辿れるよう、大分類は**困りごとの場面**で切る（画面の操作 / 数字・データ /
 * 見た目 / 速さ / ログイン・権限 / 印刷・PDF・メール / 要望）。詳細の最後は
 * どれも "other" — 当てはまらない人に無理に別の項目を選ばせないため。
 *
 * GitHub のラベルは `type:<大分類>` と `type:<大分類>/<詳細>` の 2 本。
 * 表示名と説明は messages の `layout.bugReportModal.categoryTree.<大分類>`
 * （label / hint / subs.<詳細>）。網羅は bug-report-kind.test.ts が見る。
 */
export const BUG_REPORT_CATEGORY_TREE = {
  operation: [
    "no-response",
    "cannot-save",
    "page-wont-open",
    "error-message",
    "other",
  ],
  data: ["wrong-numbers", "not-updated", "missing", "other"],
  display: ["layout-broken", "hard-to-read", "wording", "other"],
  performance: ["slow", "frozen", "other"],
  access: ["cannot-login", "cannot-see", "permission-denied", "other"],
  output: ["pdf", "printing", "mail-notification", "other"],
  request: ["new-feature", "improvement", "other"],
  other: [],
} as const satisfies Record<string, readonly string[]>;

export type BugReportCategory = keyof typeof BUG_REPORT_CATEGORY_TREE;
export const BUG_REPORT_CATEGORIES = Object.keys(
  BUG_REPORT_CATEGORY_TREE,
) as BugReportCategory[];

/** 大分類の詳細（無ければ空配列 = 詳細を選ばない）。 */
export function bugReportSubcategories(
  c: BugReportCategory,
): readonly string[] {
  return BUG_REPORT_CATEGORY_TREE[c];
}

/**
 * 大分類と詳細の組が正しいか。詳細を持つ大分類では詳細が必須、持たない
 * 大分類（その他）では null でなければならない。
 */
export function isValidBugReportKind(
  category: unknown,
  subcategory: unknown,
): category is BugReportCategory {
  if (!isBugReportCategory(category)) return false;
  const subs = BUG_REPORT_CATEGORY_TREE[category] as readonly string[];
  if (subs.length === 0)
    return subcategory === null || subcategory === undefined;
  return typeof subcategory === "string" && subs.includes(subcategory);
}

export const BUG_REPORT_LEVELS = [
  "critical", // 業務が止まっている（回避策なし）
  "high", // 業務に大きな支障（回避策はある）
  "medium", // 不便だが業務は続けられる
  "low", // 軽微（見た目など）
] as const;
export type BugReportLevel = (typeof BUG_REPORT_LEVELS)[number];

export const DEFAULT_BUG_REPORT_LEVEL: BugReportLevel = "medium";

/** 緊急度の色（Badge）。 */
export const BUG_REPORT_LEVEL_COLOR: Record<BugReportLevel, string> = {
  critical: "red",
  high: "orange",
  medium: "yellow",
  low: "gray",
};

export function isBugReportCategory(v: unknown): v is BugReportCategory {
  return typeof v === "string" && Object.hasOwn(BUG_REPORT_CATEGORY_TREE, v);
}

export function isBugReportLevel(v: unknown): v is BugReportLevel {
  return (BUG_REPORT_LEVELS as readonly unknown[]).includes(v);
}

type Tr = (key: string) => string;

const TREE_NS = "layout.bugReportModal.categoryTree";

/** 大分類の表示名。 */
export function bugReportCategoryLabel(tr: Tr, c: BugReportCategory): string {
  return tr(`${TREE_NS}.${c}.label`);
}

/** 大分類の説明（例: 「ボタン・保存・画面が開かない など」）。 */
export function bugReportCategoryHint(tr: Tr, c: BugReportCategory): string {
  return tr(`${TREE_NS}.${c}.hint`);
}

/** 詳細の表示名。 */
export function bugReportSubcategoryLabel(
  tr: Tr,
  c: BugReportCategory,
  sub: string,
): string {
  return tr(`${TREE_NS}.${c}.subs.${sub}`);
}

/** 一覧などに出す「大分類 › 詳細」。 */
export function bugReportKindLabel(
  tr: Tr,
  c: BugReportCategory,
  sub: string | null,
): string {
  const major = bugReportCategoryLabel(tr, c);
  return sub ? `${major} › ${bugReportSubcategoryLabel(tr, c, sub)}` : major;
}

export function bugReportLevelLabel(tr: Tr, l: BugReportLevel): string {
  switch (l) {
    case "critical":
      return tr("layout.bugReportModal.levels.critical");
    case "high":
      return tr("layout.bugReportModal.levels.high");
    case "medium":
      return tr("layout.bugReportModal.levels.medium");
    default:
      return tr("layout.bugReportModal.levels.low");
  }
}

/** 緊急度の物差し（選んだ値の下に出す説明）。 */
export function bugReportLevelHint(tr: Tr, l: BugReportLevel): string {
  switch (l) {
    case "critical":
      return tr("layout.bugReportModal.levelHints.critical");
    case "high":
      return tr("layout.bugReportModal.levelHints.high");
    case "medium":
      return tr("layout.bugReportModal.levelHints.medium");
    default:
      return tr("layout.bugReportModal.levelHints.low");
  }
}
