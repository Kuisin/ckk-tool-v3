import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  parseShotManifest,
  placeholderSvg,
  resolveShot,
  shotUrlFor,
} from "./manual-screenshots-core";
import { remarkManualScreenshots } from "./remark-manual-screenshots";

const manifest = {
  commit: "abc",
  capturedAt: "2026-12-03T00:00:00Z",
  files: ["login-01.png", "quote-list-01.png", "quote-list-01.en.png"],
};

describe("parseShotManifest", () => {
  it("正しい形は通す", () => {
    expect(parseShotManifest(manifest)?.files).toHaveLength(3);
  });
  it("ファイル名の形が違えば全体を捨てる（別のアプリが書いたもの）", () => {
    expect(
      parseShotManifest({ ...manifest, files: ["../etc/passwd"] }),
    ).toBeNull();
    expect(parseShotManifest({ files: [] })).toBeNull();
  });
});

describe("resolveShot", () => {
  const m = parseShotManifest(manifest);
  if (!m) throw new Error("manifest");
  it("一覧にある名前だけを返す", () => {
    expect(resolveShot("login-01.png", m)).toBe("login-01.png");
    expect(resolveShot("missing-01.png", m)).toBeNull();
  });
  it("言語つきが無ければ ja へ落とす", () => {
    expect(resolveShot("quote-list-01.en.png", m)).toBe("quote-list-01.en.png");
    expect(resolveShot("login-01.zh.png", m)).toBe("login-01.png");
  });
  it("パスに見えるものは通さない", () => {
    for (const bad of [
      "../login-01.png",
      "login-01.png/..",
      "%2e%2e/login-01.png",
      "login-01.PNG",
      "login-01.fr.png",
      "manifest.json",
    ]) {
      expect(resolveShot(bad, m), bad).toBeNull();
    }
  });
});

describe("shotUrlFor", () => {
  it("本文の参照を配る URL へ", () => {
    expect(shotUrlFor("./assets/screenshots/login-01.png")).toBe(
      "/manual-media/shots/login-01.png",
    );
    expect(shotUrlFor("../../../assets/screenshots/quote-list-01.en.png")).toBe(
      "/manual-media/shots/quote-list-01.en.png",
    );
  });
  it("画面イメージ以外は触らない", () => {
    expect(shotUrlFor("./assets/diagrams/sales.svg")).toBeNull();
    expect(shotUrlFor("https://example.com/assets/screenshots/x.png")).toBe(
      "/manual-media/shots/x.png",
    );
    expect(shotUrlFor("./assets/screenshots/sub/x.png")).toBeNull();
  });
});

describe("placeholderSvg", () => {
  it("名前に含まれる記号を出さない（SVG に差し込むので）", () => {
    const svg = placeholderSvg('x"><script>alert(1)</script>.png');
    expect(svg).not.toContain("<script>");
    expect(svg).toContain("<svg");
  });
});

describe("remarkManualScreenshots", () => {
  it("image ノードを <img src=/manual-media/shots/…> に置き換える", () => {
    const tree = {
      type: "root",
      children: [
        {
          type: "paragraph",
          children: [
            {
              type: "image",
              url: "./assets/screenshots/login-01.png",
              alt: "ログイン画面",
            },
            { type: "image", url: "./assets/diagrams/flow.svg", alt: "図" },
          ],
        },
      ],
    };
    remarkManualScreenshots()(tree);
    const [shot, diagram] = tree.children[0].children as Record<
      string,
      unknown
    >[];
    expect(shot.type).toBe("mdxJsxTextElement");
    expect(shot.attributes).toContainEqual({
      type: "mdxJsxAttribute",
      name: "src",
      value: "/manual-media/shots/login-01.png",
    });
    expect(diagram.type).toBe("image");
  });
});

/**
 * 画面イメージをリポジトリへ戻さない。撮影はデプロイの後で撮影アプリが行い、
 * 画像は git にもアプリのイメージにも入れない（履歴から消すほど重かった —
 * 1 年で 300 MB を超えた）。撮った画像を誤ってコミットするとここで落ちる。
 */
describe("画面イメージはリポジトリに置かない", () => {
  it("content/manual/assets/screenshots に PNG が無い", () => {
    const dir = join(__dirname, "../../content/manual/assets/screenshots");
    let files: string[] = [];
    try {
      if (statSync(dir).isDirectory()) files = readdirSync(dir);
    } catch {
      files = [];
    }
    expect(files.filter((f) => f.endsWith(".png"))).toEqual([]);
  });

  it("本文の参照はすべて配る URL に置き換えられる形", () => {
    const root = join(__dirname, "../../content/manual");
    const bad: string[] = [];
    const visit = (d: string) => {
      for (const name of readdirSync(d)) {
        const p = join(d, name);
        if (statSync(p).isDirectory()) {
          visit(p);
          continue;
        }
        if (!/\.mdx?$/.test(name)) continue;
        const md = readFileSync(p, "utf8");
        for (const m of md.matchAll(
          /\]\(([^)\s]*assets\/screenshots\/[^)\s]*)\)/g,
        )) {
          if (!shotUrlFor(m[1])) bad.push(`${p}: ${m[1]}`);
        }
      }
    };
    visit(root);
    expect(bad).toEqual([]);
  });
});
