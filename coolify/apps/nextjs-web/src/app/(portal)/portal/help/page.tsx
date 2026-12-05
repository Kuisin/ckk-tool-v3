/**
 * /portal/help — 取引先向けの「ご利用方法」。
 *
 * 社内マニュアル（/manual）はポータルの面（app-ex）には無い（prune-surface で
 * 落ちる）ので、取引先が読む説明はポータルの中に置く。**ログイン前でも開ける**
 * — いちばん読まれるのは初めてログインする前だから（ログイン画面からリンク）。
 * データは何も読まない。本文は PortalHelp（クライアント部品）。
 */

import { Stack } from "@mantine/core";
import { getTranslations } from "next-intl/server";
import { PortalBackLink } from "@/components/portal/PortalDetail";
import { PortalHelp } from "@/components/portal/PortalHelp";
import { getPortalSession } from "@/lib/portal-auth";
import { requirePortalFeature } from "@/lib/portal-page";

export const dynamic = "force-dynamic";

export default async function PortalHelpPage() {
  requirePortalFeature();
  const tr = await getTranslations();
  // 戻り先: ログイン済みならホーム、まだならログイン画面（ここへはログイン画面の
  // リンクから来ることが多い）。
  const session = await getPortalSession();
  return (
    <Stack gap="md">
      {session?.accountId ? (
        <PortalBackLink href="/portal" label={tr("shell.home")} />
      ) : (
        <PortalBackLink
          href="/portal/login"
          label={tr("portal.help.loginScreen")}
        />
      )}
      <PortalHelp />
    </Stack>
  );
}
