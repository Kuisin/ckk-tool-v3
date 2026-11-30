/**
 * c4-model-core.test.ts — ```c4 フェンス（C4 モデル）の読み取りと見え方の計算。
 *
 * 図はブラウザで描くので、書き間違えてもビルドは通る。ここで止めるもの:
 *   1. 書式 — content 配下の全 ```c4 フェンスが読めること（未定義の id への関係も）。
 *   2. 描画 — 全段 + 全部開いた状態の Mermaid が、mermaid 自身のパーサを通ること。
 *   3. 3 言語の揃い — ja / en / zh で要素の id・種類・親子・関係が同じこと
 *      （違ってよいのは文言だけ）。
 */

import { readdirSync, readFileSync, statSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { describe, expect, it } from "vitest";
import {
  C4ParseError,
  c4Shape,
  descendantCount,
  elementIdFromSvgId,
  expandedForLevel,
  maxLevel,
  parseC4,
  representative,
  toMermaid,
  visibleEdges,
} from "./c4-model-core";

const SAMPLE = `
# コメント
person emp "社員" "ブラウザ"
ext idp "AD"
system ckk "CKK" "業務" {
  group g_env "環境ごと" {
    container web "nextjs-web" "本体" "Next.js" {
      component proxy "proxy.ts"
      component authz "権限"
    }
    store db "ckk-db" "業務データ" "PostgreSQL"
  }
  container ldap "vpn-ldap"
}
emp -> proxy "HTTPS"
proxy -> authz
authz -> db "SQL"
ldap -> idp "VPN"
proxy -> ldap "SSO"
web -.-> idp "任意"
`;

const LABELS = {
  kind: {
    person: "人",
    system: "システム",
    ext: "外部",
    container: "コンテナ",
    store: "コンテナ",
    component: "部品",
    group: "",
  },
  expand: (n: number) => `▶ ${n}`,
} as const;

describe("parseC4", () => {
  const m = parseC4(SAMPLE);

  it("入れ子を親子として読む", () => {
    expect(m.roots).toEqual(["emp", "idp", "ckk"]);
    expect(m.elements.get("proxy")?.parent).toBe("web");
    expect(m.elements.get("web")?.parent).toBe("g_env");
    expect(m.elements.get("ckk")?.children).toEqual(["g_env", "ldap"]);
  });

  it("名前・説明・技術を順に読む", () => {
    const db = m.elements.get("db");
    expect(db).toMatchObject({
      name: "ckk-db",
      description: "業務データ",
      technology: "PostgreSQL",
    });
  });

  it("点線の関係を区別する", () => {
    expect(m.relations.find((r) => r.from === "web")?.dashed).toBe(true);
    expect(m.relations.find((r) => r.from === "emp")?.dashed).toBe(false);
  });

  it.each([
    ['person a "A"\nperson a "B"', "duplicate id"],
    ['system s "S" {\n person a "A"', "unclosed"],
    ['person a "A"\na -> b', "unknown element"],
    ['widget a "A"', "unknown kind"],
    ['person A "A"', "id must be"],
    ['person a "A"\na -> a', "to itself"],
    ['person a "A', "unterminated string"],
  ])("誤りを返す（行番号つき・作者向けなので英語）: %s", (src, msg) => {
    expect(() => parseC4(src)).toThrow(C4ParseError);
    expect(() => parseC4(src)).toThrow(msg);
  });
});

describe("段と見え方", () => {
  const m = parseC4(SAMPLE);

  it("段の数は中身を持つ要素から決まる", () => {
    expect(maxLevel(m)).toBe(3);
    expect(maxLevel(parseC4('person a "A"'))).toBe(1);
  });

  it("段 1 は何も開かない / 段 2 はシステム（と中の group）/ 段 3 はコンテナまで", () => {
    expect([...expandedForLevel(m, 1)]).toEqual([]);
    expect([...expandedForLevel(m, 2)].sort()).toEqual(["ckk", "g_env"]);
    expect([...expandedForLevel(m, 3)].sort()).toEqual(["ckk", "g_env", "web"]);
  });

  it("閉じた要素の中にあるものは、最も外側の閉じた祖先が代わりに描かれる", () => {
    expect(representative(m, new Set(), "proxy")).toBe("ckk");
    expect(representative(m, new Set(["ckk"]), "proxy")).toBe("g_env");
    expect(representative(m, new Set(["ckk", "g_env"]), "proxy")).toBe("web");
    expect(representative(m, new Set(["ckk", "g_env", "web"]), "proxy")).toBe(
      "proxy",
    );
  });

  it("段 1: 関係はシステムへ持ち上がり、同じ組は文言を重ねて 1 本になる", () => {
    const edges = visibleEdges(m, expandedForLevel(m, 1));
    expect(edges).toEqual([
      { from: "emp", to: "ckk", labels: ["HTTPS"], dashed: false },
      { from: "ckk", to: "idp", labels: ["VPN", "任意"], dashed: false },
    ]);
  });

  it("中だけで閉じた関係（proxy → authz）は箱の中に消える", () => {
    const edges = visibleEdges(m, expandedForLevel(m, 2));
    expect(edges.some((e) => e.from === e.to)).toBe(false);
    expect(edges).toContainEqual({
      from: "web",
      to: "db",
      labels: ["SQL"],
      dashed: false,
    });
  });

  it("点線は、まとめた関係がすべて点線のときだけ", () => {
    const only = parseC4(
      'person a "A"\nperson b "B"\na -.-> b "x"\na -.-> b "y"',
    );
    expect(visibleEdges(only, new Set())[0].dashed).toBe(true);
  });

  it("囲みとその中身の間の矢印は描かない", () => {
    const nested = parseC4('system s "S" {\n container c "C"\n}\ns -> c "x"');
    expect(visibleEdges(nested, new Set(["s"]))).toEqual([]);
  });

  it("中にある要素の数を入れ子ごと数える", () => {
    expect(descendantCount(m, "ckk")).toBe(6);
    expect(descendantCount(m, "db")).toBe(0);
  });
});

describe("toMermaid", () => {
  const m = parseC4(SAMPLE);

  it("閉じた箱には「中を見る（n）」を添え、開いた要素は subgraph になる", () => {
    const l1 = toMermaid(m, expandedForLevel(m, 1), LABELS);
    expect(l1).toContain(
      'n_ckk["CKK<br/>[システム]<br/>業務<br/>▶ 6"]:::c4system',
    );
    expect(l1).not.toContain("subgraph");
    const l3 = toMermaid(m, expandedForLevel(m, 3), LABELS);
    expect(l3).toContain('subgraph n_web["nextjs-web [Next.js]"]');
    expect(l3).toContain('n_db[("ckk-db<br/>[PostgreSQL]<br/>業務データ")]');
    expect(l3).toContain('n_emp(["社員<br/>[人]<br/>ブラウザ"])');
  });

  it('文言の " は Mermaid の実体に置き換える', () => {
    const q = parseC4('person a "A"\nperson b "B"\na -> b "say “hi”"');
    expect(toMermaid(q, new Set(), LABELS)).toContain('|"say “hi”"|');
  });
});

describe("elementIdFromSvgId", () => {
  it("ノードと囲みの id から要素 id を取り出す", () => {
    expect(elementIdFromSvgId("mmd-r1-flowchart-n_web-12")).toBe("web");
    expect(elementIdFromSvgId("mmd-r1-n_g_env")).toBe("g_env");
    expect(elementIdFromSvgId("mmd-r1-flowchart-x-1")).toBeNull();
  });
});

// ── content 配下の全フェンス ──────────────────────────────────────────

/** docs-mermaid.test.ts と同じ — node では DOMPurify が抜け殻なので素通しを生やす。 */
async function loadMermaidForNode() {
  const require = createRequire(import.meta.url);
  const fromMermaid = createRequire(require.resolve("mermaid"));
  const esm = join(dirname(fromMermaid.resolve("dompurify")), "purify.es.mjs");
  const { default: purify } = await import(pathToFileURL(esm).href);
  Object.assign(purify, {
    sanitize: (s: string) => s,
    addHook: () => {},
    removeHook: () => {},
    removeAllHooks: () => {},
  });
  const { default: mermaid } = await import("mermaid");
  mermaid.initialize({ startOnLoad: false });
  return mermaid;
}

const CONTENT = resolve(__dirname, "../../content");

function walk(dir: string, out: string[] = []): string[] {
  for (const ent of readdirSync(dir)) {
    const p = join(dir, ent);
    if (statSync(p).isDirectory()) walk(p, out);
    else if (ent.endsWith(".md")) out.push(p);
  }
  return out;
}

function c4Blocks(file: string): string[] {
  const text = readFileSync(file, "utf8");
  return [...text.matchAll(/^```c4\n([\s\S]*?)^```$/gm)].map((m) => m[1]);
}

const withModels = walk(CONTENT)
  .map((file) => ({ file, blocks: c4Blocks(file) }))
  .filter((f) => f.blocks.length > 0);

describe("マニュアルの C4 図", () => {
  it("図が 1 つ以上ある（走査が空振りしていない）", () => {
    expect(withModels.length).toBeGreaterThan(0);
  });

  it("すべての図が読め、全段と全部開いた状態が Mermaid として正しい", async () => {
    const mermaid = await loadMermaidForNode();
    const broken: string[] = [];
    for (const { file, blocks } of withModels) {
      for (const [i, src] of blocks.entries()) {
        const where = `${file.slice(CONTENT.length + 1)} #${i + 1}`;
        let model: ReturnType<typeof parseC4>;
        try {
          model = parseC4(src);
        } catch (e) {
          broken.push(`${where}: ${String(e)}`);
          continue;
        }
        const all = new Set(
          [...model.elements.values()]
            .filter((e) => e.children.length > 0)
            .map((e) => e.id),
        );
        const views = [
          ...Array.from({ length: maxLevel(model) }, (_, l) =>
            expandedForLevel(model, l + 1),
          ),
          all,
        ];
        for (const [v, expanded] of views.entries()) {
          try {
            await mermaid.parse(toMermaid(model, expanded, LABELS));
          } catch (e) {
            broken.push(`${where} view ${v + 1}: ${String(e).split("\n")[0]}`);
          }
        }
      }
    }
    expect(broken).toEqual([]);
  });

  it("ja / en / zh で図の数と形が揃っている（違ってよいのは文言だけ）", () => {
    const mismatched: string[] = [];
    for (const { file, blocks } of withModels) {
      if (/\.(en|zh)\.md$/.test(file)) continue;
      for (const lang of ["en", "zh"]) {
        const other = file.replace(/\.md$/, `.${lang}.md`);
        const name = other.slice(CONTENT.length + 1);
        let theirs: string[];
        try {
          theirs = c4Blocks(other);
        } catch {
          mismatched.push(`${name}: ファイルが無い`);
          continue;
        }
        if (theirs.length !== blocks.length) {
          mismatched.push(
            `${name}: 図の数 ${theirs.length} ≠ ${blocks.length}`,
          );
          continue;
        }
        blocks.forEach((src, i) => {
          if (c4Shape(parseC4(src)) !== c4Shape(parseC4(theirs[i])))
            mismatched.push(`${name} #${i + 1}: 形が違う`);
        });
      }
    }
    expect(mismatched).toEqual([]);
  });
});
