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

export const BUG_REPORT_CATEGORIES = [
  "not-working", // 動かない・押しても反応しない
  "error", // エラーが表示される
  "wrong-data", // 数字・内容が違う
  "display", // 表示が崩れる・見づらい
  "performance", // 遅い・固まる
  "request", // 改善の要望
  "other",
] as const;
export type BugReportCategory = (typeof BUG_REPORT_CATEGORIES)[number];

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
  return (BUG_REPORT_CATEGORIES as readonly unknown[]).includes(v);
}

export function isBugReportLevel(v: unknown): v is BugReportLevel {
  return (BUG_REPORT_LEVELS as readonly unknown[]).includes(v);
}

type Tr = (key: string) => string;

/**
 * 表示名。鍵を組み立てずに 1 つずつ書く（実行時に作った鍵は
 * i18n の鍵検査で追えないため）。
 */
export function bugReportCategoryLabel(tr: Tr, c: BugReportCategory): string {
  switch (c) {
    case "not-working":
      return tr("layout.bugReportModal.categories.notWorking");
    case "error":
      return tr("layout.bugReportModal.categories.error");
    case "wrong-data":
      return tr("layout.bugReportModal.categories.wrongData");
    case "display":
      return tr("layout.bugReportModal.categories.display");
    case "performance":
      return tr("layout.bugReportModal.categories.performance");
    case "request":
      return tr("layout.bugReportModal.categories.request");
    default:
      return tr("layout.bugReportModal.categories.other");
  }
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
