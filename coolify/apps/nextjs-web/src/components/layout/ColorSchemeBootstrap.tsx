/**
 * ColorSchemeBootstrap — 利用者の配色（app.users.color_scheme）を描画前に当てる。
 *
 * サーバーコンポーネント。ダッシュボードのレイアウトが 1 枚だけ描く。
 * `<head>` の起動スクリプトは localStorage しか知らないので、別の端末で変えた
 * 設定や初めて開いた端末ではひと呼吸ずれる。ここで DB の値を localStorage と
 * html の属性へ書き込み、以後は MantineProvider がその値を持つ
 * （lib/color-scheme-core.ts）。
 *
 * React はクライアント側の遷移でこの `<script>` を再実行しない — 保存後の
 * 切り替えは ColorSchemeSync（クライアント）が受け持つ。
 *
 * noDangerouslySetInnerHtml は biome.json でこのファイルだけ外している:
 * 中身は列挙値から作った固定の文字列で、利用者の自由入力は通らない。
 */

import {
  type ColorSchemePref,
  colorSchemeScript,
} from "@/lib/color-scheme-core";
import { ColorSchemeSync } from "./ColorSchemeSync";

export function ColorSchemeBootstrap({ scheme }: { scheme: ColorSchemePref }) {
  return (
    <>
      <script dangerouslySetInnerHTML={{ __html: colorSchemeScript(scheme) }} />
      <ColorSchemeSync scheme={scheme} />
    </>
  );
}
