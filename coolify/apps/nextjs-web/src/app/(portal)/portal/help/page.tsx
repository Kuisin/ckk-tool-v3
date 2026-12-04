/**
 * /portal/help — 取引先向けの「ご利用方法」。
 *
 * 社内マニュアル（/manual）はポータルの面（app-ex）には無い（prune-surface で
 * 落ちる）ので、取引先が読む説明はポータルの中に置く。**ログイン前でも開ける**
 * — いちばん読まれるのは初めてログインする前だから（ログイン画面からリンク）。
 * データは何も読まない。本文は PortalHelp（クライアント部品）。
 */

import { PortalHelp } from "@/components/portal/PortalHelp";
import { requirePortalFeature } from "@/lib/portal-page";

export const dynamic = "force-dynamic";

export default function PortalHelpPage() {
  requirePortalFeature();
  return <PortalHelp />;
}
