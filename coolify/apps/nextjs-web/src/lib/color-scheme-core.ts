/**
 * color-scheme-core.ts — 配色（ライト / ダーク / システムに従う）の純ロジック。
 *
 * 利用者ごとの設定は app.users.color_scheme（表示設定 /profile/preferences）。
 * 実際の切り替えは Mantine の仕組み（html の `data-mantine-color-scheme` 属性 +
 * localStorage の `mantine-color-scheme-value`）にそのまま乗せる — globals.css の
 * `[data-mantine-color-scheme="dark"]` 規則と Tailwind の `dark:` も同じ属性を
 * 見ているので、適用の仕方は 1 通りだけ。
 *
 * **どこで値が決まるか**:
 *   1. `<head>` の起動スクリプト（MANTINE_COLOR_SCHEME_SCRIPT）が、描画前に
 *      localStorage の値で属性を立てる。公開マニュアル・ログインもこれに従う。
 *   2. ダッシュボードのレイアウトが DB の値をその場で localStorage と属性へ
 *      書き込む（ColorSchemeBootstrap）。別の端末で変えた設定もここで追いつく。
 *   3. MantineProvider が localStorage を読んで以後の切り替えを持つ。"auto" の
 *      ときは OS の設定変更にも追従する。
 *
 * ★ **印刷用の画面は常にライト**（isPrintPath）。紙に暗い背景を刷らない —
 *   PDF（Gotenberg）はそもそもこの設定を読まない。
 */

/** DB の値（CHECK と同じ集合）。"auto" = OS / ブラウザの設定に従う。 */
export const COLOR_SCHEMES = ["light", "dark", "auto"] as const;
export type ColorSchemePref = (typeof COLOR_SCHEMES)[number];

/** 既定はライト — 導入前と同じ見た目。 */
export const DEFAULT_COLOR_SCHEME: ColorSchemePref = "light";

/** Mantine の localStorage キー（localStorageColorSchemeManager の既定）。 */
export const COLOR_SCHEME_STORAGE_KEY = "mantine-color-scheme-value";

export function normalizeColorScheme(
  value: string | null | undefined,
): ColorSchemePref {
  return (COLOR_SCHEMES as readonly string[]).includes(value ?? "")
    ? (value as ColorSchemePref)
    : DEFAULT_COLOR_SCHEME;
}

/**
 * 印刷用の画面（`(print)` ルートグループ — URL が `/print` で終わる）か。
 * 起動スクリプトにも同じ正規表現を埋めている（PRINT_PATH_PATTERN）。
 */
const PRINT_PATH_PATTERN = "/print/?$";
export function isPrintPath(pathname: string | null | undefined): boolean {
  return new RegExp(PRINT_PATH_PATTERN).test(pathname ?? "");
}

/**
 * 描画前に配色を当てるインラインスクリプトの本体。
 *
 * `preferred` を渡すと（ダッシュボード — DB の値が分かっている）その値を
 * localStorage へ書いてから当てる。渡さないと（ルートの `<head>`）localStorage
 * の値で当てる。どちらも印刷用の画面ではライトに固定する。
 *
 * 埋め込む値は列挙（ColorSchemePref）と固定の定数だけなので、利用者の自由入力は
 * 通らない（`<script>` の中身は生テキストでエスケープされない）。
 */
export function colorSchemeScript(preferred?: ColorSchemePref): string {
  const write = preferred
    ? `window.localStorage.setItem(${JSON.stringify(COLOR_SCHEME_STORAGE_KEY)}, ${JSON.stringify(preferred)});`
    : "";
  return `
try {
  ${write}
  var _colorScheme = window.localStorage.getItem(${JSON.stringify(COLOR_SCHEME_STORAGE_KEY)});
  var colorScheme = _colorScheme === "light" || _colorScheme === "dark" || _colorScheme === "auto" ? _colorScheme : ${JSON.stringify(DEFAULT_COLOR_SCHEME)};
  if (new RegExp(${JSON.stringify(PRINT_PATH_PATTERN)}).test(window.location.pathname)) colorScheme = "light";
  var computedColorScheme = colorScheme !== "auto" ? colorScheme : window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
  document.documentElement.setAttribute("data-mantine-color-scheme", computedColorScheme);
} catch (e) {}
`.trim();
}
