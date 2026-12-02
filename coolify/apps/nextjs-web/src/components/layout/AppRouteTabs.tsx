"use client";

/**
 * AppRouteTabs.tsx — 1 枚のカードにまとめたアプリのタブ（画面の切り替え）。
 *
 * 履歴（操作履歴 / ログイン履歴）のように、別々の画面を 1 つのアプリとして
 * ランチャーに並べているものがある（`app-list.ts` の `parent`）。画面そのものは
 * 別の URL・別の権限のままなので、ここは**URL を切り替えるだけ**のタブ列。
 *
 * - 出すのはタブの先頭画面（各タブの href そのもの）を開いているときだけ。
 *   詳細・編集のような下の階層では出さない（そこにはパンくずがある）。
 * - 権限が無い・公開されていないタブは出さない。残りが 1 つならタブ列ごと消す。
 * - シェル（AppShell）が 1 か所で描くので、各画面は何もしなくてよい。
 */

import { Tabs } from "@mantine/core";
import { usePathname, useRouter } from "next/navigation";
import { useLocale } from "next-intl";
import { useHiddenApps } from "@/components/layout/AppFlags";
import { AppTabs } from "@/components/ui/AppTabs";
import { appForPath, appTabLabel, appTabs } from "@/lib/app-list";
import type { Locale } from "@/lib/i18n";

export function AppRouteTabs() {
  const pathname = usePathname();
  const router = useRouter();
  const locale = useLocale() as Locale;
  const hidden = useHiddenApps();

  const app = pathname ? appForPath(pathname) : null;
  if (!app || pathname !== app.href) return null;
  const tabs = appTabs(app.key).filter((tab) => !hidden.has(tab.key));
  if (tabs.length < 2) return null;

  return (
    <AppTabs
      mb="md"
      onChange={(key) => {
        const next = tabs.find((tab) => tab.key === key);
        if (next && next.href !== pathname) router.push(next.href);
      }}
      value={app.key}
    >
      <Tabs.List>
        {tabs.map((tab) => (
          <Tabs.Tab key={tab.key} value={tab.key}>
            {appTabLabel(tab.key, locale)}
          </Tabs.Tab>
        ))}
      </Tabs.List>
    </AppTabs>
  );
}
