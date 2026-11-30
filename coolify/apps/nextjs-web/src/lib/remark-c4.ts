/**
 * remark-c4.ts — 本文の ```c4 フェンスを `<C4Diagram source="…" />` に置き換える。
 *
 *     ```c4
 *     person emp "社員"
 *     system ckk "CKK 業務管理システム" { … }
 *     emp -> ckk "HTTPS"
 *     ```
 *
 * ```mermaid → `<Mermaid>` / ```video → `<ManualVideo>` と同じ形: 書く側は
 * Markdown にフェンスを置くだけ。書式は lib/c4-model-core.ts、描くのは
 * components/docs/C4Diagram.tsx（段の切り替えと、箱を押して開く / 閉じる）。
 * 書式の誤りはビルドでは止めない（ブラウザ側でソースを出す）— 代わりに
 * c4-model-core.test.ts が content 配下の全フェンスを読んで CI で止める。
 *
 * source.config.ts（ビルド時・Node）から読むので、アプリの他のモジュールを
 * import しない。
 */

interface Node {
  type: string;
  lang?: string | null;
  value?: string;
  children?: Node[];
  [key: string]: unknown;
}

function walk(node: Node): void {
  if (!node.children) return;
  node.children = node.children.map((child) => {
    if (child.type === "code" && child.lang === "c4") {
      return {
        type: "mdxJsxFlowElement",
        name: "C4Diagram",
        attributes: [
          { type: "mdxJsxAttribute", name: "source", value: child.value ?? "" },
        ],
        children: [],
      };
    }
    walk(child);
    return child;
  });
}

export function remarkC4() {
  return (tree: Node): void => walk(tree);
}
