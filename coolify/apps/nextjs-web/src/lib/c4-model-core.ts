/**
 * c4-model-core.ts — マニュアルの ```c4 フェンス（C4 モデル）を読み、
 * 「どこまで開いているか」に応じた Mermaid の flowchart を組み立てる（純ロジック）。
 *
 * 描くのは components/docs/C4Diagram.tsx。ここが持つのは:
 *
 *   1. **書き方（DSL）の読み取り** — Structurizr DSL に寄せた小さな書式。
 *      要素は入れ子（`{ }`）で親子を表し、関係は最も細かい要素どうしに 1 回だけ書く。
 *
 *          person emp "社員" "ブラウザで業務を行う"
 *          system ckk "CKK 業務管理システム" "販売・購買 …" {
 *            container web "nextjs-web" "本体" "Next.js 16" {
 *              component proxy "proxy.ts" "ログインの関所" "ミドルウェア"
 *            }
 *            store db "ckk-db" "業務データ" "PostgreSQL 17"
 *          }
 *          emp -> proxy "HTTPS"
 *          proxy -.-> db "任意"
 *
 *      種類: person / system / ext（外部システム）/ container / store（DB・
 *      ファイル置き場 — 円柱で描く）/ component / group（見出しだけの囲み）。
 *      文字列は順に 名前・説明・技術（後ろ 2 つは省略可）。`#` から行末はコメント。
 *
 *   2. **見え方の計算** — 開いている要素の中身だけを見せ、閉じた要素の中にある
 *      要素への関係は、**見えている祖先へ持ち上げる**（同じ組の矢印は 1 本に
 *      まとめ、文言は重ねる）。これで「関係は 1 回書くだけで、どの段でも正しい
 *      矢印になる」。C4 の 3 段（コンテキスト・コンテナ・コンポーネント）は、
 *      どこまで開くかの既定の組み合わせにすぎない（`expandedForLevel`）。
 *
 * Mermaid の id は `n_<id>` にする — 素の id だと `end` や `graph` のような
 * Mermaid の予約語と衝突しうるのと、描いた SVG から要素を見つけ直すため
 * （C4Diagram がクリックを要素へ戻すのに使う）。
 */

export type C4Kind =
  | "person"
  | "system"
  | "ext"
  | "container"
  | "store"
  | "component"
  | "group";

export interface C4Element {
  id: string;
  kind: C4Kind;
  name: string;
  description?: string;
  technology?: string;
  parent?: string;
  children: string[];
}

export interface C4Relation {
  from: string;
  to: string;
  label?: string;
  dashed: boolean;
}

export interface C4Model {
  elements: Map<string, C4Element>;
  /** 書いた順の最上位の要素。描く順もこれ。 */
  roots: string[];
  relations: C4Relation[];
}

export class C4ParseError extends Error {}

const KINDS = new Set<C4Kind>([
  "person",
  "system",
  "ext",
  "container",
  "store",
  "component",
  "group",
]);

const ID = /^[a-z][a-z0-9_]*$/;

type Token =
  | { t: "word"; v: string; line: number }
  | { t: "str"; v: string; line: number }
  | { t: "{" | "}" | "nl"; line: number };

function tokenize(src: string): Token[] {
  const out: Token[] = [];
  const lines = src.split("\n");
  lines.forEach((raw, i) => {
    const line = i + 1;
    const s = raw;
    let p = 0;
    while (p < s.length) {
      const c = s[p];
      if (c === "#") break;
      if (c === " " || c === "\t" || c === "\r") {
        p++;
        continue;
      }
      if (c === "{" || c === "}") {
        out.push({ t: c, line });
        p++;
        continue;
      }
      if (c === '"') {
        const end = s.indexOf('"', p + 1);
        if (end < 0)
          throw new C4ParseError(`line ${line}: unterminated string`);
        out.push({ t: "str", v: s.slice(p + 1, end), line });
        p = end + 1;
        continue;
      }
      let q = p;
      while (q < s.length && !/[\s{}"#]/.test(s[q])) q++;
      out.push({ t: "word", v: s.slice(p, q), line });
      p = q;
    }
    out.push({ t: "nl", line });
  });
  return out;
}

/** ```c4 フェンスの中身を読む。誤りは行番号つきの C4ParseError。 */
export function parseC4(src: string): C4Model {
  const tokens = tokenize(src);
  const elements = new Map<string, C4Element>();
  const roots: string[] = [];
  const relations: C4Relation[] = [];
  const stack: string[] = [];
  let i = 0;

  const lineTokens = (): Token[] => {
    const acc: Token[] = [];
    while (i < tokens.length && tokens[i].t !== "nl") acc.push(tokens[i++]);
    i++; // nl
    return acc;
  };

  while (i < tokens.length) {
    const toks = lineTokens();
    if (toks.length === 0) continue;
    const line = toks[0].line;
    const fail = (msg: string): never => {
      throw new C4ParseError(`line ${line}: ${msg}`);
    };

    if (toks.length === 1 && toks[0].t === "}") {
      if (stack.length === 0) fail("} without a matching {");
      stack.pop();
      continue;
    }

    const first = toks[0];
    if (first.t !== "word")
      fail("a line must start with a kind or an element id");
    const head = (first as { v: string }).v;

    // 関係: a -> b "文言"
    const arrow = toks[1];
    if (arrow?.t === "word" && (arrow.v === "->" || arrow.v === "-.->")) {
      const to = toks[2];
      if (to?.t !== "word") fail("arrow has no target");
      const label = toks[3];
      if (label && label.t !== "str") fail("arrow label must be quoted");
      if (toks.length > 4) fail("unexpected tokens after the arrow");
      relations.push({
        from: head,
        to: (to as { v: string }).v,
        label: label ? (label as { v: string }).v : undefined,
        dashed: arrow.v === "-.->",
      });
      continue;
    }

    // 要素: kind id "名前" ["説明"] ["技術"] [{]
    if (!KINDS.has(head as C4Kind)) fail(`unknown kind "${head}"`);
    const idTok = toks[1];
    if (idTok?.t !== "word" || !ID.test(idTok.v))
      fail(
        "id must be lowercase letters, digits and _, starting with a letter",
      );
    const id = (idTok as { v: string }).v;
    if (elements.has(id)) fail(`duplicate id "${id}"`);
    let k = 2;
    const strs: string[] = [];
    while (toks[k]?.t === "str") strs.push((toks[k++] as { v: string }).v);
    if (strs.length === 0) fail("missing quoted name");
    if (strs.length > 3)
      fail("at most 3 strings: name, description, technology");
    const opens = toks[k]?.t === "{";
    if (opens) k++;
    if (k !== toks.length) fail("unexpected tokens at end of line");

    const parent = stack.at(-1);
    elements.set(id, {
      id,
      kind: head as C4Kind,
      name: strs[0],
      description: strs[1] || undefined,
      technology: strs[2] || undefined,
      parent,
      children: [],
    });
    if (parent) elements.get(parent)?.children.push(id);
    else roots.push(id);
    if (opens) stack.push(id);
  }
  if (stack.length > 0)
    throw new C4ParseError(`unclosed { for "${stack.at(-1)}"`);

  for (const r of relations) {
    for (const end of [r.from, r.to]) {
      if (!elements.has(end))
        throw new C4ParseError(`relation refers to unknown element "${end}"`);
    }
    if (r.from === r.to)
      throw new C4ParseError(`relation from "${r.from}" to itself`);
  }
  return { elements, roots, relations };
}

/** C4 の段（1 = コンテキスト / 2 = コンテナ / 3 = コンポーネント）。group は囲む相手に従う。 */
export function rankOf(model: C4Model, id: string): number {
  const el = model.elements.get(id);
  if (!el) return 1;
  switch (el.kind) {
    case "component":
      return 3;
    case "container":
    case "store":
      return 2;
    case "group":
      return el.parent ? rankOf(model, el.parent) : 1;
    default:
      return 1;
  }
}

/** この図で選べる段の数（中身を持つ要素の段 + 1 の最大）。最低 1。 */
export function maxLevel(model: C4Model): number {
  let max = 1;
  for (const el of model.elements.values()) {
    if (el.children.length > 0) max = Math.max(max, rankOf(model, el.id) + 1);
  }
  return Math.min(max, 3);
}

/** 段 `level` の既定で開いておく要素（段が `level` 未満で中身を持つもの）。 */
export function expandedForLevel(model: C4Model, level: number): Set<string> {
  const out = new Set<string>();
  for (const el of model.elements.values()) {
    if (el.children.length > 0 && rankOf(model, el.id) < level) out.add(el.id);
  }
  return out;
}

function ancestors(model: C4Model, id: string): string[] {
  const out: string[] = [];
  let cur = model.elements.get(id)?.parent;
  while (cur) {
    out.unshift(cur);
    cur = model.elements.get(cur)?.parent;
  }
  return out;
}

/** 要素の代わりに描かれるもの = 最も外側の閉じた祖先（すべて開いていれば自分）。 */
export function representative(
  model: C4Model,
  expanded: ReadonlySet<string>,
  id: string,
): string {
  for (const a of ancestors(model, id)) if (!expanded.has(a)) return a;
  return id;
}

/** いま囲みとして描かれる（開いていて中身がある）か。 */
export function isBoundary(
  model: C4Model,
  expanded: ReadonlySet<string>,
  id: string,
): boolean {
  const el = model.elements.get(id);
  return !!el && el.children.length > 0 && expanded.has(id);
}

export interface C4Edge {
  from: string;
  to: string;
  labels: string[];
  dashed: boolean;
}

/** 見えているものどうしの矢印（閉じた要素の中への関係は祖先へ持ち上げ、同じ組はまとめる）。 */
export function visibleEdges(
  model: C4Model,
  expanded: ReadonlySet<string>,
): C4Edge[] {
  const byKey = new Map<string, C4Edge>();
  for (const r of model.relations) {
    const from = representative(model, expanded, r.from);
    const to = representative(model, expanded, r.to);
    if (from === to) continue;
    // 囲みとその中身の間の矢印は描かない（「中にある」ことは囲みで分かる）。
    if (
      ancestors(model, from).includes(to) ||
      ancestors(model, to).includes(from)
    )
      continue;
    const key = `${from}\u0000${to}`;
    const e = byKey.get(key);
    if (e) {
      if (r.label && !e.labels.includes(r.label)) e.labels.push(r.label);
      e.dashed = e.dashed && r.dashed;
    } else {
      byKey.set(key, {
        from,
        to,
        labels: r.label ? [r.label] : [],
        dashed: r.dashed,
      });
    }
  }
  return [...byKey.values()];
}

/** 要素の中にある（入れ子の深さを問わない）要素の数。閉じた箱に「中を見る（n）」と出す。 */
export function descendantCount(model: C4Model, id: string): number {
  const el = model.elements.get(id);
  if (!el) return 0;
  return el.children.reduce((n, c) => n + 1 + descendantCount(model, c), 0);
}

export interface C4RenderLabels {
  /** 種類の既定の表示（技術を書いていないとき `[…]` に出す）。 */
  kind: Record<C4Kind, string>;
  /** 閉じた箱に添える「中を見る（n）」。 */
  expand: (count: number) => string;
}

/** 矢印の文言を重ねる上限（それ以上は「…」）。 */
const MAX_EDGE_LABELS = 3;

export const C4_STYLE = {
  person: "fill:#08427b,stroke:#052e56,color:#ffffff",
  system: "fill:#1168bd,stroke:#0b4884,color:#ffffff",
  ext: "fill:#8c8c8c,stroke:#6b6b6b,color:#ffffff",
  container: "fill:#438dd5,stroke:#2e6295,color:#ffffff",
  store: "fill:#438dd5,stroke:#2e6295,color:#ffffff",
  component: "fill:#85bbf0,stroke:#5d82a8,color:#0b2540",
  group: "fill:#f1f3f5,stroke:#868e96,color:#343a40,stroke-dasharray:4 3",
} as const satisfies Record<C4Kind, string>;

const BOUNDARY_STYLE: Record<C4Kind, string> = {
  person: "fill:#ffffff,stroke:#08427b,stroke-dasharray:6 4",
  system: "fill:#ffffff,stroke:#1168bd,stroke-dasharray:6 4",
  ext: "fill:#ffffff,stroke:#6b6b6b,stroke-dasharray:6 4",
  container: "fill:#f8fbff,stroke:#438dd5,stroke-dasharray:6 4",
  store: "fill:#f8fbff,stroke:#438dd5,stroke-dasharray:6 4",
  component: "fill:#f8fbff,stroke:#5d82a8,stroke-dasharray:6 4",
  group: "fill:#fafafa,stroke:#ced4da,stroke-dasharray:3 3",
};

/** Mermaid のラベル（"…" の中）に入れてよい形へ。 */
function esc(s: string): string {
  return s.replace(/"/g, "#quot;");
}

export function mermaidId(id: string): string {
  return `n_${id}`;
}

/** 描いた SVG の要素 id（`<domId>-flowchart-n_x-3` / `<domId>-n_x`）から要素 id を取り出す。 */
export function elementIdFromSvgId(svgId: string): string | null {
  const node = /-flowchart-n_([a-z][a-z0-9_]*)-\d+$/.exec(svgId);
  if (node) return node[1];
  const cluster = /-n_([a-z][a-z0-9_]*)$/.exec(svgId);
  return cluster ? cluster[1] : null;
}

/** いまの開き方で Mermaid の flowchart を組み立てる。 */
export function toMermaid(
  model: C4Model,
  expanded: ReadonlySet<string>,
  labels: C4RenderLabels,
): string {
  const lines: string[] = ["flowchart TD"];
  const boundaryStyles: string[] = [];

  const nodeLabel = (el: C4Element): string => {
    const parts = [esc(el.name)];
    if (el.kind !== "group")
      parts.push(`[${esc(el.technology ?? labels.kind[el.kind])}]`);
    if (el.description) parts.push(esc(el.description));
    if (el.children.length > 0)
      parts.push(esc(labels.expand(descendantCount(model, el.id))));
    return parts.join("<br/>");
  };

  const emit = (id: string, indent: string) => {
    const el = model.elements.get(id);
    if (!el) return;
    const mid = mermaidId(id);
    if (isBoundary(model, expanded, id)) {
      const title =
        el.kind === "group"
          ? esc(el.name)
          : `${esc(el.name)} [${esc(el.technology ?? labels.kind[el.kind])}]`;
      lines.push(`${indent}subgraph ${mid}["${title}"]`);
      for (const c of el.children) emit(c, `${indent}  `);
      lines.push(`${indent}end`);
      boundaryStyles.push(`  style ${mid} ${BOUNDARY_STYLE[el.kind]}`);
      return;
    }
    const text = nodeLabel(el);
    const shape =
      el.kind === "person"
        ? `(["${text}"])`
        : el.kind === "store"
          ? `[("${text}")]`
          : `["${text}"]`;
    lines.push(`${indent}${mid}${shape}:::c4${el.kind}`);
  };

  for (const r of model.roots) emit(r, "  ");

  for (const e of visibleEdges(model, expanded)) {
    const arrow = e.dashed ? "-.->" : "-->";
    const shown = e.labels.slice(0, MAX_EDGE_LABELS);
    if (e.labels.length > MAX_EDGE_LABELS) shown.push("…");
    const label = shown.length > 0 ? `|"${esc(shown.join(" / "))}"|` : "";
    lines.push(`  ${mermaidId(e.from)} ${arrow}${label} ${mermaidId(e.to)}`);
  }

  lines.push(...boundaryStyles);
  for (const [kind, style] of Object.entries(C4_STYLE)) {
    lines.push(`  classDef c4${kind} ${style}`);
  }
  return `${lines.join("\n")}\n`;
}

/** 3 言語の図が同じ形か（id・種類・親子・関係が一致し、違うのは文言だけ）の比較用。 */
export function c4Shape(model: C4Model): string {
  const els = [...model.elements.values()]
    .map((e) => `${e.id}:${e.kind}:${e.parent ?? ""}`)
    .join(",");
  const rels = model.relations
    .map(
      (r) => `${r.from}${r.dashed ? "-.->" : "->"}${r.to}:${r.label ? 1 : 0}`,
    )
    .join(",");
  return `${els}|${rels}`;
}
