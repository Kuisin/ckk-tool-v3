/**
 * /manual-media/shots/<file> — マニュアルの画面イメージ（スクリーンショット）。
 *
 * **ログイン不要**（proxy.ts の matcher で /manual-media は除外してある）。マニュアル
 * /manual が公開コンテンツなので、その中の画像も同じ扱い。写っているのは使い捨て DB の
 * デモデータだけ（撮影は専用の空の DB に対して行う）。
 *
 * 画像はイメージに入っていない。置き場と「無いときの扱い」は lib/manual-screenshots.ts。
 * まだ無いときは 404 ではなく代わりの画像（SVG）を返す — 理由は placeholderSvg。
 */

import { readManualShot } from "@/lib/manual-screenshots";
import { placeholderSvg } from "@/lib/manual-screenshots-core";

export const dynamic = "force-dynamic";

export async function GET(
  request: Request,
  { params }: { params: Promise<{ file: string }> },
): Promise<Response> {
  const { file } = await params;
  const shot = await readManualShot(file);

  if (!shot) {
    return new Response(placeholderSvg(file), {
      headers: {
        "Content-Type": "image/svg+xml; charset=utf-8",
        // 撮れたらすぐ差し替わるように、代わりの画像は持たせない。
        "Cache-Control": "no-cache",
      },
    });
  }

  const etag = `"${shot.version}"`;
  if (request.headers.get("if-none-match") === etag) {
    return new Response(null, { status: 304, headers: { ETag: etag } });
  }
  return new Response(new Uint8Array(shot.body), {
    headers: {
      "Content-Type": "image/png",
      ETag: etag,
      // 撮り直すと中身が変わる（URL は同じ）。手前の Cloudflare には置かせず、
      // ブラウザには短く持たせて ETag で確かめさせる。
      "Cache-Control": "private, max-age=300",
    },
  });
}
