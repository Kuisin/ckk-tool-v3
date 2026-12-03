/**
 * mdx-components.tsx — docs ページの MDX コンポーネントマップ。
 * fumadocs の既定（見出しアンカー・コードブロック・Callout 等）をそのまま使う。
 *
 * 画像だけ差し替える理由:
 *   1. **タップで全画面 + 実際に拡大** — スクリーンショットやフロー図は縮小
 *      表示では細部（赤枠・図の文字）が読めないため、`ZoomableImage`
 *      （components/docs/ZoomableImage.tsx）で包む。fumadocs-ui 同梱の
 *      ImageZoom（react-medium-image-zoom）は「縮小⇄原寸」の単発トランジ
 *      ションのみでホイール/ピンチはズームではなく閉じる操作に割り当てられて
 *      いたため、react-zoom-pan-pinch を使った自前のビューアに差し替えた
 *      （経緯は ZoomableImage.tsx 冒頭のコメント）。
 *   2. ローカル画像（スクリーンショット・図）は静的 import されるので、既定
 *      どおり next/image に渡して最適化する。一方 **外部 URL の画像**（社内
 *      ドキュメントのキオスク プロビジョニング QR — リリースごとに再生成される
 *      ため常に最新を参照する必要がある）は next/image に渡すと
 *      images.remotePatterns の許可が必要で、standalone 実行時に許可が効かず
 *      400（"url" parameter is not allowed）になった。外部 URL は素の <img>
 *      を渡し、最適化を経由しない（ZoomableImage の isExternal）。
 *
 * `Mermaid` — 本文の ```mermaid フェンス（source.config.ts の remarkMdxMermaid が
 * `<Mermaid chart="…" />` に置き換える）を図にする。components/docs/Mermaid.tsx。
 *
 * `ManualVideo` — 本文の ```video フェンス（remarkManualVideo が
 * `<ManualVideo id="…" />` に置き換える）を動画プレーヤーにする。動画が無い環境では
 * 何も描かない。components/docs/ManualVideo.tsx。
 *
 * `C4Diagram` — 本文の ```c4 フェンス（remarkC4 が `<C4Diagram source="…" />` に
 * 置き換える）を、段を切り替えて箱を開閉できる C4 図にする。components/docs/C4Diagram.tsx。
 */

import defaultMdxComponents from "fumadocs-ui/mdx";
import type { ImgHTMLAttributes } from "react";
import { C4Diagram } from "./C4Diagram";
import { ManualVideo } from "./ManualVideo";
import { Mermaid } from "./Mermaid";
import { ZoomableImage } from "./ZoomableImage";

function DocsImage(props: ImgHTMLAttributes<HTMLImageElement>) {
  const { src } = props;
  // 外部 URL と、撮影アプリが配る画面イメージ（/manual-media/ — ビルドに無いので
  // サイズが分からず、Next の画像最適化も通せない）は素の <img> で出す。
  const isExternal =
    typeof src === "string" &&
    (/^https?:\/\//.test(src) || src.startsWith("/manual-media/"));
  return <ZoomableImage {...props} isExternal={isExternal} />;
}

export const docsMdxComponents = {
  ...defaultMdxComponents,
  img: DocsImage,
  Mermaid,
  ManualVideo,
  C4Diagram,
};
