"use client";

/**
 * C4Diagram.tsx — マニュアル本文の ```c4 フェンスを、段を切り替えて箱を開閉できる
 * C4 図にする（source.config.ts の remarkC4 が `<C4Diagram source="…" />` に置き換える）。
 *
 * 操作は 2 つだけ:
 *   - **段のボタン**（コンテキスト / コンテナ / コンポーネント）— その段の既定の
 *     開き方に揃える（lib/c4-model-core.ts `expandedForLevel`）。
 *   - **箱を押す** — 中身を持つ箱（「▶ 中を見る（n）」が付いている）を押すと開き、
 *     開いた囲みの**見出し**を押すと閉じる。Tab で移って Enter / Space でも同じ。
 *
 * 矢印は開き方に合わせて付け直す（閉じた箱の中への関係はその箱へ持ち上がる）。
 * 計算はすべて c4-model-core.ts、ここは状態と描画とクリックの受け口だけ。
 * Mermaid の本体は Mermaid.tsx と同じ読み込み口（動的 import・設定 1 回）を使う。
 *
 * 文言は docs の言語（URL の lang）で決まる — ManualVideo.tsx と同じ流儀。
 */

import { useParams } from "next/navigation";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import {
  type C4Kind,
  C4ParseError,
  elementIdFromSvgId,
  expandedForLevel,
  isBoundary,
  maxLevel,
  parseC4,
  toMermaid,
} from "@/lib/c4-model-core";
import { mermaidDomId } from "@/lib/docs-mermaid";
import { loadMermaid } from "./Mermaid";

const LABELS = {
  ja: {
    levels: ["システムコンテキスト", "コンテナ", "コンポーネント"],
    level: "表示する段",
    hint: "「▶ 中を見る」の付いた箱を押すと開き、開いた囲みの見出しを押すと閉じます。",
    reset: "初期表示に戻す",
    expand: (n: number) => `▶ 中を見る（${n}）`,
    collapse: (name: string) => `${name} を閉じる`,
    open: (name: string) => `${name} の中を見る`,
    kind: {
      person: "人",
      system: "ソフトウェアシステム",
      ext: "外部システム",
      container: "コンテナ",
      store: "コンテナ",
      component: "コンポーネント",
      group: "",
    },
  },
  en: {
    levels: ["System context", "Containers", "Components"],
    level: "Level to show",
    hint: "Click a box marked “▶ Expand” to open it; click the title of an open boundary to close it.",
    reset: "Reset view",
    expand: (n: number) => `▶ Expand (${n})`,
    collapse: (name: string) => `Collapse ${name}`,
    open: (name: string) => `Expand ${name}`,
    kind: {
      person: "Person",
      system: "Software system",
      ext: "External system",
      container: "Container",
      store: "Container",
      component: "Component",
      group: "",
    },
  },
  zh: {
    levels: ["系统上下文", "容器", "组件"],
    level: "显示的层级",
    hint: "点击带有“▶ 展开”的方框即可展开；点击已展开边界的标题即可收起。",
    reset: "恢复初始显示",
    expand: (n: number) => `▶ 展开（${n}）`,
    collapse: (name: string) => `收起 ${name}`,
    open: (name: string) => `展开 ${name}`,
    kind: {
      person: "人",
      system: "软件系统",
      ext: "外部系统",
      container: "容器",
      store: "容器",
      component: "组件",
      group: "",
    },
  },
} satisfies Record<
  string,
  {
    levels: string[];
    level: string;
    hint: string;
    reset: string;
    expand: (n: number) => string;
    collapse: (name: string) => string;
    open: (name: string) => string;
    kind: Record<C4Kind, string>;
  }
>;

const INITIAL_LEVEL = 1;

function sameSet(a: ReadonlySet<string>, b: ReadonlySet<string>): boolean {
  return a.size === b.size && [...a].every((x) => b.has(x));
}

/** chart = この SVG を描いた元。開閉の直後は古い SVG が残っているので、それと見分ける。 */
type Rendered = { svg: string; chart: string } | { error: string } | null;

export function C4Diagram({ source }: { source: string }) {
  const params = useParams<{ lang?: string }>();
  const lang =
    params.lang === "en" || params.lang === "zh" ? params.lang : "ja";
  const t = LABELS[lang];
  const domId = mermaidDomId(useId());

  const parsed = useMemo(() => {
    try {
      return { model: parseC4(source) };
    } catch (e) {
      return {
        error: e instanceof C4ParseError ? e.message : String(e),
      };
    }
  }, [source]);
  const model = "model" in parsed ? parsed.model : null;
  const levels = model ? maxLevel(model) : 1;

  const [expanded, setExpanded] = useState<ReadonlySet<string>>(() =>
    model ? expandedForLevel(model, INITIAL_LEVEL) : new Set(),
  );
  const [rendered, setRendered] = useState<Rendered>(null);
  const figure = useRef<HTMLDivElement>(null);
  /** 押した箱。描き直したあと、同じ要素（開いた囲みの見出し / 閉じた箱）へフォーカスを戻す。 */
  const lastToggled = useRef<string | null>(null);

  const chart = useMemo(
    () =>
      model
        ? toMermaid(model, expanded, { kind: t.kind, expand: t.expand })
        : "",
    [model, expanded, t],
  );

  useEffect(() => {
    if (!chart) return;
    let cancelled = false;
    loadMermaid()
      .then((mermaid) => mermaid.render(domId, chart))
      .then(({ svg }) => {
        if (!cancelled) setRendered({ svg, chart });
      })
      .catch((e: unknown) => {
        document.getElementById(`d${domId}`)?.remove();
        if (!cancelled)
          setRendered({ error: e instanceof Error ? e.message : String(e) });
      });
    return () => {
      cancelled = true;
    };
  }, [chart, domId]);

  // 描いた SVG の箱に「押せる」印・キーボード操作・読み上げ名を付ける。
  useEffect(() => {
    const root = figure.current;
    if (!model || !root || !rendered || !("svg" in rendered)) return;
    // 開閉した直後はまだ前の SVG — 新しい図が届いてから印を付け、フォーカスを戻す。
    if (rendered.chart !== chart) return;
    for (const g of root.querySelectorAll<SVGGElement>("g.node, g.cluster")) {
      const id = elementIdFromSvgId(g.id);
      const el = id ? model.elements.get(id) : undefined;
      if (!el || el.children.length === 0) continue;
      const boundary = isBoundary(model, expanded, el.id);
      // 囲みは見出しだけを押せるようにする（中の空白を押して閉じてしまわない）。
      const target = boundary
        ? (g.querySelector<SVGGElement>(".cluster-label") ?? g)
        : g;
      target.classList.add("docs-c4-toggle");
      target.setAttribute("tabindex", "0");
      target.setAttribute("role", "button");
      target.setAttribute(
        "aria-label",
        boundary ? t.collapse(el.name) : t.open(el.name),
      );
      target.dataset.c4Id = el.id;
    }
    const back = lastToggled.current;
    if (back) {
      lastToggled.current = null;
      root
        .querySelector<SVGElement>(`[data-c4-id="${back}"]`)
        ?.focus({ preventScroll: true });
    }
  }, [model, rendered, chart, expanded, t]);

  const toggle = (id: string) => {
    lastToggled.current = id;
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const fromEvent = (target: EventTarget | null): string | null => {
    const hit = (target as Element | null)?.closest?.<SVGElement>(
      "[data-c4-id]",
    );
    return hit?.dataset.c4Id ?? null;
  };

  if (!model) {
    return (
      <pre
        className="docs-mermaid-error"
        title={"error" in parsed ? parsed.error : undefined}
      >
        {source}
      </pre>
    );
  }

  const activeLevel = [1, 2, 3]
    .slice(0, levels)
    .find((l) => sameSet(expandedForLevel(model, l), expanded));

  return (
    <div className="docs-c4 not-prose">
      <div className="docs-c4-toolbar">
        <fieldset className="docs-c4-levels">
          <legend className="sr-only">{t.level}</legend>
          {t.levels.slice(0, levels).map((label, i) => {
            const level = i + 1;
            return (
              <button
                aria-pressed={activeLevel === level}
                className="docs-c4-level"
                key={label}
                onClick={() => setExpanded(expandedForLevel(model, level))}
                type="button"
              >
                <span className="docs-c4-level-no">{level}</span>
                {label}
              </button>
            );
          })}
        </fieldset>
        {activeLevel !== INITIAL_LEVEL && (
          <button
            className="docs-c4-reset"
            onClick={() => setExpanded(expandedForLevel(model, INITIAL_LEVEL))}
            type="button"
          >
            {t.reset}
          </button>
        )}
      </div>
      <p className="docs-c4-hint">{t.hint}</p>
      {rendered && "error" in rendered ? (
        <pre className="docs-mermaid-error" title={rendered.error}>
          {chart}
        </pre>
      ) : (
        // biome-ignore lint/a11y/noStaticElementInteractions: 押せる箱は描画後に role="button" + tabindex を付ける（上の effect）。ここはその委譲先。
        <div
          aria-busy={rendered === null}
          className="docs-mermaid docs-c4-figure"
          // biome-ignore lint/security/noDangerouslySetInnerHtml: mermaid が strict で生成した SVG（中で DOMPurify 済み）。ソースは content/ の Markdown。
          dangerouslySetInnerHTML={
            rendered ? { __html: rendered.svg } : undefined
          }
          onClick={(e) => {
            const id = fromEvent(e.target);
            if (id) toggle(id);
          }}
          onKeyDown={(e) => {
            if (e.key !== "Enter" && e.key !== " ") return;
            const id = fromEvent(e.target);
            if (!id) return;
            e.preventDefault();
            toggle(id);
          }}
          ref={figure}
        />
      )}
    </div>
  );
}
