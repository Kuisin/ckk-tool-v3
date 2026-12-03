/**
 * manual-screenshots.ts — マニュアルの画面イメージのディレクトリを読む（サーバー専用）。
 *
 * 置き場は env `MANUAL_SHOT_DIR`（Coolify では ~/manual-screenshots/{dev,main} を
 * 読み取り専用で bind mount したもの）。**未設定・ディレクトリなし・manifest なしは
 * すべて「画面イメージなし」** — 手元の開発・CI・撮影アプリを入れる前の環境では
 * 無いのが普通で、そのときマニュアルは代わりの画像（placeholderSvg）を出す。
 *
 * manifest.json は**リクエストのたびに読む**（キャッシュしない）。撮影アプリが
 * 入れ替えた直後から新しい画像を出すためで、数 KB のファイルなので費用は無い。
 * 動画（lib/manual-videos.ts）と同じ作り。
 */
import "server-only";
import { readFile, stat } from "node:fs/promises";
import { join } from "node:path";
import {
  type ManualScreenshotManifest,
  parseShotManifest,
  resolveShot,
} from "./manual-screenshots-core";

function shotDir(): string | null {
  const dir = process.env.MANUAL_SHOT_DIR?.trim();
  return dir ? dir : null;
}

/** いま配れる画面イメージの一覧。無ければ null。 */
export async function readShotManifest(): Promise<ManualScreenshotManifest | null> {
  const dir = shotDir();
  if (!dir) return null;
  try {
    return parseShotManifest(
      JSON.parse(await readFile(join(dir, "manifest.json"), "utf8")),
    );
  } catch {
    // ファイルが無い・JSON が壊れている（書き換えの途中）— どちらも「なし」。
    return null;
  }
}

export interface ManualShotFile {
  body: Buffer;
  /** 変わったことが分かる印（ETag 用）。 */
  version: string;
}

/**
 * URL のファイル名から画像を読む。許可リスト（manifest の名前）に無い名前は null —
 * 名前をパスに継ぐのは resolveShot を通ったものだけ。
 */
export async function readManualShot(
  name: string,
): Promise<ManualShotFile | null> {
  const dir = shotDir();
  if (!dir) return null;
  const manifest = await readShotManifest();
  if (!manifest) return null;
  const file = resolveShot(name, manifest);
  if (!file) return null;
  const path = join(dir, file);
  try {
    const st = await stat(path);
    if (!st.isFile()) return null;
    return {
      body: await readFile(path),
      version: `${file}-${st.size.toString(36)}-${Math.floor(st.mtimeMs).toString(36)}`,
    };
  } catch {
    return null;
  }
}
