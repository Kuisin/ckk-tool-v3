/**
 * remark-manual-screenshots.ts — 本文の画面イメージ参照を、配る URL の <img> に置き換える。
 *
 *   ![ログイン画面](./assets/screenshots/login-01.png)
 *     → <img alt="ログイン画面" src="/manual-media/shots/login-01.png" />
 *
 * 画面イメージはリポジトリに無い（デプロイの後で撮影アプリが撮る —
 * lib/manual-screenshots-core.ts）。fumadocs の remark-image は相対パスの画像を
 * ビルド時に import してサイズを測るので、参照をそのまま残すとビルドが落ちる。
 * そこで remark-image より**前に**走らせ、image ノードを MDX の <img> 要素に
 * 置き換える（remark-image は image ノードしか見ないので素通りする）。
 * 表示は mdx-components.tsx の img（ZoomableImage）がそのまま受ける。
 *
 * source.config.ts で remarkPlugins を関数の形にして先頭へ置いている — 配列の
 * 形だけを渡すと、既定のプラグイン（remark-image を含む）の後ろに付く。
 *
 * source.config.ts（ビルド時・Node）から読むので、アプリの他のモジュールを
 * import しない。依存も足さない（木は自分で辿る — remark-manual-video.ts と同じ）。
 */

interface Node {
  type: string;
  url?: string;
  alt?: string | null;
  title?: string | null;
  children?: Node[];
  [key: string]: unknown;
}

/** 配る URL の前置き。proxy.ts の matcher で認証の外にある（/manual と同じ公開コンテンツ）。 */
export const SHOT_URL_PREFIX = "/manual-media/shots/";

/**
 * ファイル名（URL の最後の部分）。`<id>.png` か、言語つきの `<id>.<en|zh>.png`。
 * id は英数字・ハイフン・アンダースコア（tools/docs-screenshots/manifest.ts の id と同じ）。
 */
export const SHOT_FILE_RE =
  /^([A-Za-z0-9][A-Za-z0-9_-]{0,95})(?:\.(en|zh))?\.png$/;

/**
 * 本文の画像参照（`./assets/screenshots/x.png`、`../../../assets/screenshots/x.en.png` …）を
 * 配る URL に書き換える。画面イメージの参照でなければ null（そのまま残す）。
 */
export function shotUrlFor(markdownUrl: string): string | null {
  const m = /(?:^|\/)assets\/screenshots\/([^/?#]+)$/.exec(markdownUrl);
  if (!m) return null;
  const file = m[1];
  if (!SHOT_FILE_RE.test(file)) return null;
  return `${SHOT_URL_PREFIX}${file}`;
}

function toJsx(node: Node, src: string): Node {
  const attributes: Node[] = [
    { type: "mdxJsxAttribute", name: "alt", value: node.alt ?? "" },
    { type: "mdxJsxAttribute", name: "src", value: src },
    { type: "mdxJsxAttribute", name: "loading", value: "lazy" },
  ];
  if (node.title) {
    attributes.push({
      type: "mdxJsxAttribute",
      name: "title",
      value: node.title,
    });
  }
  // 画像は段落の中（インライン）にあるので、インラインの要素として置く。
  return { type: "mdxJsxTextElement", name: "img", attributes, children: [] };
}

function walk(node: Node): void {
  if (!node.children) return;
  node.children = node.children.map((child) => {
    if (child.type === "image" && typeof child.url === "string") {
      const src = shotUrlFor(child.url);
      return src ? toJsx(child, src) : child;
    }
    walk(child);
    return child;
  });
}

export function remarkManualScreenshots() {
  return (tree: Node): void => walk(tree);
}
