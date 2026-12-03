/**
 * proxy.portal.ts — 社外向けポータルのイメージ（app-ex.ckk-tool.co.jp）の proxy。
 *
 * **このファイルは社内アプリでは使われない。** 社外向けのビルドの前に
 * scripts/prune-surface.mjs が `proxy.ts` をこの中身で置き換える。
 *
 * 社内アプリの proxy（Auth.js の認証ガード）を持ち込まない理由: 社外向けの
 * イメージには守るべき社内ページがそもそも入っておらず（同じスクリプトが
 * ルートごと外す）、Auth.js の秘密（AUTH_SECRET）も渡さない。ポータルの認証は
 * 各ページ・各 Server Action が portal_session Cookie で行う（lib/portal-auth.ts）。
 *
 * ここでするのは 1 つだけ — ホストのルート（/）をポータルの入口へ送る。
 * それ以外のパスは素通しで、ポータルに無いものは Next が 404 を返す。
 */

import { type NextRequest, NextResponse } from "next/server";

export default function proxy(request: NextRequest) {
  return NextResponse.redirect(new URL("/portal", request.url));
}

export const config = {
  matcher: ["/"],
};
