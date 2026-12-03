/**
 * operation-codes.ts — 操作コード（画面番号）レジストリ
 *
 * 形式: 英字 2 文字 + 数字 2 文字（固定 4 文字）。
 *   1 文字目 : カテゴリ（G 一般 / S 販売 / P 購買 / W 生産 / I 在庫 / D 出荷 /
 *              B 請求 / M マスタ / O 組織 / C 業務設定 / X 連携 / K 共有端末 /
 *              Z システム管理 / H ヘルプ）
 *   2 文字目 : ファミリー（同じ物を扱うアプリの組。SO = 注文）
 *   3 文字目 : ファミリー内のアプリ番号（1〜9）
 *   4 文字目 : 画面（1 一覧 / 2 新規 / 3 詳細 / 4〜9 そのアプリの別画面）
 *
 * **コードを書く場所は `app-list.ts` だけ。** ここは `appList` から組み立てる
 * だけで、アプリのコードを 1 つも持たない。以前は 2 つのファイルに同じコードを
 * 手で書いていて、片方だけ直した状態（ホームにはカードが出るのに操作コード
 * 検索では出ない）が実際に起きた。
 *
 * 仕様は `_specs/operation-code.md`。
 */

import {
  type AppCategory,
  type AppEntry,
  appLabel,
  appList,
  CATEGORY_CODE,
  categoryLabel,
} from "./app-list";
import type { Locale } from "./i18n";

export type OperationCodeKind = "list" | "new" | "detail";

/** 操作コードは 4 文字 */
export const OPERATION_CODE_LENGTH = 4;

/** 画面（4 文字目） */
export const OPERATION_SCREEN = {
  list: "1",
  new: "2",
  detail: "3",
} as const;

/** 英字 2 + 数字 2（0 は使わない）。 */
export const OPERATION_CODE_PATTERN = /^[A-Z]{2}[1-9]{2}$/;

export interface OperationCodeEntry {
  code: string;
  /** ja の完成形（例「見積書 新規」）。 */
  label: string;
  href: string;
  category: AppCategory | "共通";
  kind: OperationCodeKind;
  /** `app-list.ts` の key（アプリでない画面は持たない）。 */
  appKey?: string;
  /** 言語ごとの表示名（アプリでない画面だけが持つ）。 */
  labelI18n?: Record<Locale, string>;
}

/** 新規 / 詳細 の接尾辞。 */
const SCREEN_SUFFIX: Record<OperationCodeKind, Record<Locale, string>> = {
  list: { ja: "", en: "", zh: "" },
  new: { ja: " 新規", en: " – new", zh: " 新建" },
  detail: { ja: " 詳細", en: " – details", zh: " 详情" },
};

/** アプリ 1 つから、そのアプリが持つ画面のコードを組み立てる。 */
function entriesForApp(app: AppEntry): OperationCodeEntry[] {
  const stem = app.operationCode.slice(0, 3);
  const own: OperationCodeEntry = {
    code: app.operationCode,
    label: app.label,
    href: app.href,
    category: app.category,
    // 親の「新規」画面として開く行（例: 手動入出庫 = 入出庫伝票の新規）。
    kind: app.operationCode[3] === OPERATION_SCREEN.new ? "new" : "list",
    appKey: app.key,
  };
  const entries = [own];
  if (app.screens?.new) {
    entries.push({
      code: `${stem}${OPERATION_SCREEN.new}`,
      label: `${app.label}${SCREEN_SUFFIX.new.ja}`,
      href: `${app.href}/new`,
      category: app.category,
      kind: "new",
      appKey: app.key,
    });
  }
  if (app.screens?.detail) {
    entries.push({
      code: `${stem}${OPERATION_SCREEN.detail}`,
      label: `${app.label}${SCREEN_SUFFIX.detail.ja}`,
      // ID なしの詳細は検索画面へ
      href: `${app.href}/_search`,
      category: app.category,
      kind: "detail",
      appKey: app.key,
    });
  }
  return entries;
}

/**
 * アプリ一覧に無い画面。
 *   GH11 … ホーム（アプリではないのでランチャーのカードは無い）
 *   PO24 … 素材入荷の「納品書の読み取り」（素材入荷の別画面）
 */
const EXTRA_CODES: OperationCodeEntry[] = [
  {
    code: "GH11",
    label: "ホーム",
    labelI18n: { ja: "ホーム", en: "Home", zh: "首页" },
    href: "/",
    category: "共通",
    kind: "list",
  },
  {
    code: "PO24",
    label: "納品書の読み取り",
    labelI18n: {
      ja: "納品書の読み取り",
      en: "Read a delivery note",
      zh: "读取送货单",
    },
    href: "/purchase/material-receipts/intake",
    category: "購買",
    kind: "list",
  },
];

/** 操作コード → 画面の完全レジストリ（コード順） */
export const OPERATION_CODES: OperationCodeEntry[] = [
  ...EXTRA_CODES,
  ...appList.flatMap(entriesForApp),
].sort(
  (a, b) =>
    categoryRank(a.code) - categoryRank(b.code) || a.code.localeCompare(b.code),
);

/** カテゴリの並び（ランチャーと同じ）でコードを並べるための順位。 */
function categoryRank(code: string): number {
  const rank = Object.values(CATEGORY_CODE).indexOf(code[0]);
  return rank === -1 ? Number.MAX_SAFE_INTEGER : rank;
}

const CODE_LOOKUP = new Map(
  OPERATION_CODES.map((entry) => [entry.code.toUpperCase(), entry]),
);

function lookupCode(input: string): OperationCodeEntry | undefined {
  return CODE_LOOKUP.get(input.toUpperCase());
}

/** 英数字のみ。大文字。最大 4 文字 */
export function sanitizeOperationCodeInput(input: string): string {
  return input
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, "")
    .slice(0, OPERATION_CODE_LENGTH);
}

export function isValidOperationCodeFormat(code: string): boolean {
  return OPERATION_CODE_PATTERN.test(code.toUpperCase());
}

/** 画面表示用コード */
export function formatOperationCodeDisplay(entry: OperationCodeEntry): string {
  return entry.code;
}

/** 4 文字目を差し替えた、同じアプリの別画面のコード（登録が無ければ null）。 */
function withScreen(code: string, screen: string): string | null {
  const upper = code.toUpperCase();
  if (!OPERATION_CODE_PATTERN.test(upper)) return null;
  const sibling = `${upper.slice(0, 3)}${screen}`;
  return lookupCode(sibling) ? sibling : null;
}

/** 任意の画面のコード → 同じアプリの一覧コード */
export function toListOperationCode(code: string): string | null {
  return withScreen(code, OPERATION_SCREEN.list);
}

/** 任意の画面のコード → 同じアプリの新規コード（新規を持たないアプリは null） */
export function toNewOperationCode(code: string): string | null {
  return withScreen(code, OPERATION_SCREEN.new);
}

/** 任意の画面のコード → 同じアプリの詳細コード（詳細を持たないアプリは null） */
export function toDetailOperationCode(code: string): string | null {
  return withScreen(code, OPERATION_SCREEN.detail);
}

/** 入力を操作コード文字列に正規化（完全一致のみ） */
export function normalizeOperationCodeInput(input: string): string | null {
  const cleaned = sanitizeOperationCodeInput(input.trim());
  if (!isValidOperationCodeFormat(cleaned)) return null;
  return lookupCode(cleaned)?.code ?? null;
}

/** 操作コードから画面定義を取得 */
export function resolveOperationCode(input: string): OperationCodeEntry | null {
  const cleaned = sanitizeOperationCodeInput(input.trim());
  if (!cleaned) return null;
  return lookupCode(cleaned) ?? null;
}

/** コード・ラベルで操作コードを検索（オートコンプリート用） */
export function searchOperationCodes(
  query: string,
  limit = 8,
): OperationCodeEntry[] {
  const q = query.trim();
  if (!q) return [];

  const cleaned = sanitizeOperationCodeInput(q);
  const lower = q.toLowerCase();

  return OPERATION_CODES.filter((entry) => {
    if (cleaned && entry.code.startsWith(cleaned)) return true;
    if (entry.label.toLowerCase().includes(lower)) return true;
    if (
      entry.category !== "共通" &&
      entry.category.toLowerCase().includes(lower)
    )
      return true;
    return false;
  }).slice(0, limit);
}

export interface NavigateByOperationCodeOptions {
  onNavigate?: (href: string) => void;
  router?: { push: (href: string) => void };
}

/**
 * 操作コードで画面へ遷移。見つからなければ null
 *
 * 詳細（4 文字目 3）は ID が無いので `{basePath}/_search` へ遷移する。
 */
export function navigateByOperationCode(
  input: string,
  options?: NavigateByOperationCodeOptions,
): OperationCodeEntry | null {
  const entry = resolveOperationCode(input);
  if (!entry) return null;

  if (options?.onNavigate) {
    options.onNavigate(entry.href);
  } else if (options?.router) {
    options.router.push(entry.href);
  } else if (typeof window !== "undefined") {
    window.location.assign(entry.href);
  }

  return entry;
}

/**
 * 操作コードの表示名を言語ごとに解決する。
 *
 * アプリ名の対訳は **`app-list.ts` の 1 箇所だけ**に置き、ここでは key で
 * 引き当てて「アプリ名 + 画面の接尾辞」を組み立てる。
 */
export function operationCodeLabel(
  entry: OperationCodeEntry,
  locale: Locale,
): string {
  if (locale === "ja") return entry.label;
  if (entry.labelI18n) return entry.labelI18n[locale];
  const app = appList.find((a) => a.key === entry.appKey);
  if (!app) return entry.label;
  // 自分のコードそのもの（一覧、または親の新規画面として開く行）は接尾辞なし。
  const suffix =
    entry.code === app.operationCode ? "" : SCREEN_SUFFIX[entry.kind][locale];
  return `${appLabel(app, locale)}${suffix}`;
}

/**
 * 操作コードのカテゴリ表示名。
 *
 * 「共通」は `AppCategory` に無い — ホームのように、どの工程にも属さない画面の
 * ための区分（`_specs/i18n-glossary.md` §3.1）。それ以外はアプリ一覧の
 * カテゴリ名をそのまま使う。
 */
const COMMON_CATEGORY_I18N: Record<Locale, string> = {
  ja: "共通",
  en: "Common",
  zh: "公共",
};

export function operationCategoryLabel(
  category: OperationCodeEntry["category"],
  locale: Locale,
): string {
  return category === "共通"
    ? COMMON_CATEGORY_I18N[locale]
    : categoryLabel(category, locale);
}
