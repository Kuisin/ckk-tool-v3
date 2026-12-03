/**
 * マニュアル（/manual と /admin-manual）の本文が参照している画像が、すべて実在する
 * 先を指していること。
 *
 * 画像の参照は 3 種類あり、それぞれ「有効」の意味が違う:
 *
 *   1. 画面イメージ `./assets/screenshots/<id>[.en|.zh].png`
 *      … ファイルはリポジトリに無い（撮影アプリが撮る）。代わりに、撮り方の登録簿
 *        （tools/docs-screenshots/manifest.ts）にその id があること。無い id は
 *        どの環境でも撮られず、永久に「準備中」の画像になる。
 *        en / zh の画面イメージを参照するなら、その id は言語つきでも撮れる形で
 *        あること — 撮影アプリは本文の参照から言語つきの id を拾って撮る。
 *   2. それ以外の相対パス（`./assets/diagrams/…` など）… ページの位置から解決して
 *      ファイルがあること。ページを別の階層へ動かすと `../` の数がずれる。
 *   3. `/` で始まる絶対パス … public/ にあるか、アプリが配る口（/manual-media/）であること。
 *
 * 外部 URL（https://…）はここでは見ない（ネットワークに出ない）。
 *
 * `pnpm docs:lint`（tools/docs-screenshots）も 1. を見るが、CI では回っていない。
 * こちらは web の単体試験として毎回回る。
 */
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { shotUrlFor } from "./manual-screenshots-core";

const APP = resolve(__dirname, "../..");
const CONTENT = join(APP, "content");
const PUBLIC = join(APP, "public");
const SHOT_MANIFEST = resolve(
  APP,
  "../../../tools/docs-screenshots/manifest.ts",
);

/** manifest.ts のエントリの id（ファイルを import せずに読む — Playwright の型を引き込まない）。 */
function manifestIds(): Set<string> {
  const src = readFileSync(SHOT_MANIFEST, "utf8");
  return new Set([...src.matchAll(/^\s*id:\s*"([^"]+)"/gm)].map((m) => m[1]));
}

function* markdownFiles(dir: string): Generator<string> {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) yield* markdownFiles(p);
    else if (/\.mdx?$/.test(name)) yield p;
  }
}

interface ImageRef {
  file: string;
  url: string;
}

/** 本文の画像参照（Markdown の `![alt](url "title")` と、生の `<img src="…">`）。 */
function imageRefs(file: string): ImageRef[] {
  // コードブロックの中は例として書かれたもの — 数えない。
  const md = readFileSync(file, "utf8").replace(/^(```|~~~)[\s\S]*?^\1/gm, "");
  const refs: ImageRef[] = [];
  for (const m of md.matchAll(
    /!\[[^\]]*\]\(\s*<?([^)\s>]+)>?(?:\s+"[^"]*")?\s*\)/g,
  )) {
    refs.push({ file, url: m[1] });
  }
  for (const m of md.matchAll(/<img\b[^>]*\bsrc=["']([^"']+)["']/g)) {
    refs.push({ file, url: m[1] });
  }
  return refs;
}

/** frontmatter の `screenshots: [a, b]`（またはダッシュの並び）。 */
function frontmatterShots(file: string): string[] {
  const fm = readFileSync(file, "utf8").match(/^---\n([\s\S]*?)\n---/);
  if (!fm) return [];
  const inline = fm[1].match(/^screenshots:\s*\[([^\]]*)\]/m);
  if (inline) {
    return inline[1]
      .split(",")
      .map((s) => s.trim().replace(/^["']|["']$/g, ""))
      .filter(Boolean);
  }
  const block = fm[1].match(/^screenshots:\s*\n((?:\s*-\s*.+\n?)+)/m);
  return block
    ? [...block[1].matchAll(/-\s*(.+)/g)].map((m) =>
        m[1].trim().replace(/^["']|["']$/g, ""),
      )
    : [];
}

const files = existsSync(CONTENT) ? [...markdownFiles(CONTENT)] : [];
const refs = files.flatMap(imageRefs);
const ids = manifestIds();
const rel = (p: string) => relative(APP, p);

describe("マニュアルの画像参照", () => {
  it("本文と画像参照を読めている（読み取りが黙って 0 件にならない）", () => {
    expect(files.length).toBeGreaterThan(100);
    expect(refs.length).toBeGreaterThan(100);
    expect(ids.size).toBeGreaterThan(100);
  });

  it("画面イメージの id は撮り方の登録簿（manifest.ts）にある", () => {
    const bad: string[] = [];
    for (const { file, url } of refs) {
      if (!shotUrlFor(url)) continue;
      const name = url.split("/").pop() ?? "";
      const id = name.replace(/(\.en|\.zh)?\.png$/, "");
      if (!ids.has(id))
        bad.push(`${rel(file)}: ${url}（manifest.ts に "${id}" が無い）`);
    }
    for (const file of files) {
      for (const id of frontmatterShots(file)) {
        if (!ids.has(id))
          bad.push(
            `${rel(file)}: frontmatter screenshots "${id}"（manifest.ts に無い）`,
          );
      }
    }
    expect(bad).toEqual([]);
  });

  it("画面イメージの参照は配る URL に置き換えられる形（assets/screenshots の直下・.png）", () => {
    const bad = refs
      .filter(
        ({ url }) => /assets\/screenshots\//.test(url) && !shotUrlFor(url),
      )
      .map(({ file, url }) => `${rel(file)}: ${url}`);
    expect(bad).toEqual([]);
  });

  it("それ以外の相対パスの画像は、ページの位置から辿ってファイルがある", () => {
    const bad: string[] = [];
    for (const { file, url } of refs) {
      if (
        /^(https?:)?\/\//.test(url) ||
        url.startsWith("/") ||
        url.startsWith("data:")
      )
        continue;
      if (shotUrlFor(url)) continue;
      const target = resolve(dirname(file), decodeURI(url.split(/[?#]/)[0]));
      if (!existsSync(target))
        bad.push(`${rel(file)}: ${url}（${rel(target)} が無い）`);
    }
    expect(bad).toEqual([]);
  });

  it("/ で始まる画像は public/ にあるか、アプリが配る口（/manual-media/）", () => {
    const bad: string[] = [];
    for (const { file, url } of refs) {
      if (!url.startsWith("/") || url.startsWith("//")) continue;
      if (url.startsWith("/manual-media/")) continue;
      if (!existsSync(join(PUBLIC, decodeURI(url.split(/[?#]/)[0])))) {
        bad.push(`${rel(file)}: ${url}（public${url} が無い）`);
      }
    }
    expect(bad).toEqual([]);
  });
});
