/**
 * /portal/m/<トークン> — 書類メールの「開封の目安」（1×1 の透明 GIF）。
 * _specs/feature/06-document-dispatch.md §3。
 *
 * 安全の条件（変えるときは仕様も直すこと）:
 *   - **認証なし・Cookie を読まない・書かない**。ポータルのセッションにも触らない。
 *   - トークンは送付ごとのランダムな値（256bit）で、DB はハッシュだけ。URL に
 *     書類番号・アドレス・取引先は入らない。
 *   - **応答は常に同じ GIF**（トークンが無効・機能が無効でも同じ）— トークンの
 *     有無を漏らさない。記録の失敗も応答に出さない。
 *   - `Cache-Control: no-store` — 中継のキャッシュで 2 回目以降が届かない、を防ぐ。
 *   - 同じ送付は 1 分に 1 行まで。送信直後の取得は自動取得として開封に数えない
 *     （lib/portal-access-log.ts recordMailOpen）。
 */

import { type NextRequest, NextResponse } from "next/server";
import { isDevFeatureEnabled } from "@/lib/dev-features";
import { recordMailOpen } from "@/lib/portal-access-log";
import { clientIpOf, userAgentOf } from "@/lib/request-ip";
import { sha256hex } from "@/lib/token-core";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** 1×1 の透明 GIF（43 バイト）。 */
const GIF = Buffer.from(
  "R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7",
  "base64",
);

function gif(): NextResponse {
  return new NextResponse(GIF, {
    status: 200,
    headers: {
      "Content-Type": "image/gif",
      "Content-Length": String(GIF.length),
      "Cache-Control": "no-store, no-cache, must-revalidate, private",
      "Referrer-Policy": "no-referrer",
    },
  });
}

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ token: string }> },
): Promise<NextResponse> {
  const { token } = await params;
  // トークンは base64url 43 文字（token-core.ts mintToken）。形の違うものは引かない。
  if (isDevFeatureEnabled("portal") && /^[A-Za-z0-9_-]{40,64}$/.test(token)) {
    await recordMailOpen({
      tokenHash: sha256hex(token),
      ipAddress: clientIpOf(req),
      userAgent: userAgentOf(req),
    });
  }
  return gif();
}
