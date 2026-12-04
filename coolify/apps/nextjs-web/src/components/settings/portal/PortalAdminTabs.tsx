"use client";

/**
 * XP11 取引先ポータルのタブ（アカウント / 書類リンク / 送付分析 / 既定の設定）。
 *
 * 以前は 1 枚に縦積みで、アカウントを見に来た人が送付分析と既定の設定の下まで
 * 長い画面を抱えていた。中身は Server Component（page.tsx）が描いて渡し、ここは
 * タブの切り替えだけを持つ。開いているタブは URL（?tab=）に残す — 共有・再読込で
 * 同じタブに戻れるように。タブは AppTabs（design.md §10.11 — 狭い画面では
 * ドロップダウン）。
 */

import { Tabs } from "@mantine/core";
import { useTranslations } from "next-intl";
import type { ReactNode } from "react";
import { AppTabs } from "@/components/ui/AppTabs";
import { useTabParam } from "@/hooks/useUrlState";

const TABS = ["accounts", "links", "analytics", "settings"] as const;
type Tab = (typeof TABS)[number];

const LABEL_KEY: Record<Tab, string> = {
  accounts: "settings.portal.tabAccounts",
  links: "settings.portal.tabLinks",
  analytics: "settings.portal.tabAnalytics",
  settings: "settings.portal.tabSettings",
};

export function PortalAdminTabs({
  panels,
}: {
  panels: Record<Tab, ReactNode>;
}) {
  const tr = useTranslations();
  const [tab, setTab] = useTabParam("accounts");
  const value = (TABS as readonly string[]).includes(tab) ? tab : "accounts";
  return (
    <AppTabs onChange={setTab} value={value}>
      <Tabs.List>
        {TABS.map((t) => (
          <Tabs.Tab key={t} value={t}>
            {tr(LABEL_KEY[t])}
          </Tabs.Tab>
        ))}
      </Tabs.List>
      {TABS.map((t) => (
        // 送付分析は開いたときに読み込む（keepMounted を切る — 見ない人に
        // 集計の問い合わせを撃たない）。
        <Tabs.Panel keepMounted={false} key={t} pt="md" value={t}>
          {panels[t]}
        </Tabs.Panel>
      ))}
    </AppTabs>
  );
}
