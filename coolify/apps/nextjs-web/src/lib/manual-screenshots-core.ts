/**
 * manual-screenshots-core.ts — マニュアルの画面イメージ（スクリーンショット）の純ロジック。
 *
 * 画面イメージは**リポジトリにもイメージにも入っていない**。撮影は Coolify の
 * manual-screenshots アプリがデプロイの後で行い（tools/docs-screenshots —
 * 撮る手順はリポジトリにある）、ホストのディレクトリへ書き出す。nextjs-web は
 * そこを読み取り専用で mount し、/manual-media/shots/<file> で配る
 * （lib/manual-screenshots.ts・app/manual-media/shots）。動画（manual-videos）と
 * 同じ仕組みで、置き場と撮影のアプリだけが別。
 *
 * 本文の Markdown は従来どおり `./assets/screenshots/<id>.png` と書く。ビルドの
 * ときに remark-manual-screenshots.ts がその参照を /manual-media/shots/ の URL に
 * 置き換える — **ビルドは画像ファイルを必要としない**。
 *
 * ここに置くのは、ファイルシステムに触らずに決められること:
 *   - manifest.json の形の検証（別のアプリが書いたファイルなので境界で確かめる）
 *   - **配ってよいファイル名の許可リスト**（manifest に載っている名前だけ）
 *   - en / zh の画像が無いときに ja へ落とす規則
 *   - 本文の参照 → 配る URL の書き換え規則
 */
import { z } from "zod";

// 形の規則と本文の書き換えは remark プラグインが持つ（ビルド時に Node から読まれ、
// アプリの他のモジュールを import できないため）。ここはそれを再び使う。
import {
  SHOT_FILE_RE as FILE_RE,
  SHOT_URL_PREFIX,
  shotUrlFor,
} from "./remark-manual-screenshots";

export { SHOT_URL_PREFIX, shotUrlFor };

const manifestSchema = z.object({
  commit: z.string().nullable(),
  capturedAt: z.string(),
  files: z.array(z.string().regex(FILE_RE)),
});

export type ManualScreenshotManifest = z.infer<typeof manifestSchema>;

/** manifest.json を検証して返す。形が違えば null（= 画面イメージなしとして扱う）。 */
export function parseShotManifest(
  json: unknown,
): ManualScreenshotManifest | null {
  const parsed = manifestSchema.safeParse(json);
  return parsed.success ? parsed.data : null;
}

/**
 * 配るファイルを決める。**manifest に載っている名前だけ**を通す。
 *
 * 言語つき（`x.en.png`）が無ければ ja（`x.png`）へ落とす — en / zh の画面イメージは
 * まだ一部しか撮っていないので、英語のページに日本語の画面が出るほうが、
 * 何も出ないよりよい（以前もマニュアルの本文側で同じ判断をしていた）。
 *
 * 利用者が URL に書いた文字列をそのままパスへ継がない。形を正規表現で確かめた
 * うえで、manifest の一覧と完全一致したものだけを返す。
 */
export function resolveShot(
  name: string,
  manifest: ManualScreenshotManifest,
): string | null {
  const m = FILE_RE.exec(name);
  if (!m) return null;
  const files = new Set(manifest.files);
  if (files.has(name)) return name;
  const [, id, locale] = m;
  if (locale && files.has(`${id}.png`)) return `${id}.png`;
  return null;
}

/**
 * まだ撮っていない・撮影アプリの無い環境（手元・CI）で返す代わりの画像。
 *
 * 404 にしないのは、壊れた画像アイコンが並ぶのと、全画面の読み込み確認
 * （ブラウザのコンソールのエラーを数える）が落ちるのを避けるため。
 */
export function placeholderSvg(label: string): string {
  const safe = label.replace(/[^A-Za-z0-9_.-]/g, "");
  // 画像の中の文字（日英併記の固定文言）。画面の文言ではないので訳の対象外。
  // i18n-ignore-next-line
  return `<svg xmlns="http://www.w3.org/2000/svg" width="960" height="540" viewBox="0 0 960 540" role="img" aria-label="screenshot not available"><rect width="960" height="540" fill="#f1f3f5"/><rect x="1" y="1" width="958" height="538" fill="none" stroke="#ced4da" stroke-width="2" stroke-dasharray="8 6"/><text x="480" y="262" text-anchor="middle" font-family="system-ui, sans-serif" font-size="22" fill="#868e96">画面イメージは準備中です / Screenshot not available</text><text x="480" y="298" text-anchor="middle" font-family="ui-monospace, monospace" font-size="16" fill="#adb5bd">${safe}</text></svg>`;
}
