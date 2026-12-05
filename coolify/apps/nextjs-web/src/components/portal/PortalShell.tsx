"use client";

/**
 * PortalShell — 取引先ポータルの外枠。
 *
 * 社内の AppShell とは別物にしてある。ランチャー・操作コード・通知・
 * プロフィールメニューは社内の道具で、社外の人には出さない。出すのは
 * 会社名・行き先・ログアウトだけ。
 *
 * ■ 行き先をここに置く理由
 * 以前はホーム（/portal）のリンク一覧が唯一の入口だったので、書類の一覧を
 * 開いたあと注文の進捗へ移るには**ブラウザの戻る**しかなかった。1 画面
 * ぶんの深さしかない面で戻るを強いるのは、道具として成立していない。
 *
 * ■ 幅で畳む（端末では決めない）
 * 広ければ横並び、狭ければハンバーガー → Drawer。判定は `useIsMobile()` では
 * なく **CSS の `visibleFrom` / `hiddenFrom`** で行う —— ここはレイアウトの
 * 骨で、サーバーとクライアントで DOM が食い違うと最初の描画で行き先が消える
 * （design.md §1.7 の「DOM 構造が変わってはいけない場所は CSS で」）。
 *
 * ■ リンク限定セッションには行き先を出さない
 * `/portal/d/<token>` から入った人が見てよいのは**その書類 1 件だけ**で、
 * 一覧も進捗も持たない（lib/portal-progress.ts / portal-documents.ts が
 * 空を返す）。空の画面へ誘う導線を置かないため、`nav={false}` で消す。
 */

import {
  AppShell,
  Burger,
  Container,
  Divider,
  Drawer,
  Group,
  Stack,
  Text,
  UnstyledButton,
} from "@mantine/core";
import { useDisclosure } from "@mantine/hooks";
import {
  IconFileDescription,
  IconForms,
  IconHelp,
  IconHome,
  IconProgress,
} from "@tabler/icons-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useTranslations } from "next-intl";
import type { ReactNode } from "react";
import { PortalLogoutButton } from "@/components/portal/PortalLogoutButton";

interface NavItem {
  href: string;
  labelKey: string;
  icon: typeof IconHome;
}

const NAV: NavItem[] = [
  { href: "/portal", labelKey: "shell.home", icon: IconHome },
  {
    href: "/portal/documents",
    labelKey: "portal.documents.document",
    icon: IconFileDescription,
  },
  {
    href: "/portal/orders",
    labelKey: "common.orderProgress",
    icon: IconProgress,
  },
  { href: "/portal/forms", labelKey: "common.forms", icon: IconForms },
  { href: "/portal/help", labelKey: "portal.help.navLabel", icon: IconHelp },
];

/** ホームだけは完全一致（`/portal` は全ページの接頭辞なので前方一致だと常に当たる）。 */
function isActive(pathname: string, href: string): boolean {
  return href === "/portal" ? pathname === href : pathname.startsWith(href);
}

export function PortalShell({
  children,
  companyName,
  account = null,
  nav = false,
}: {
  children: ReactNode;
  /** フッターに出す自社の名前（既定の自社法人 — lib/portal-company.ts）。 */
  companyName: string;
  /**
   * ログイン中の取引先と担当者（lib/portal-profile.ts）。画面上部とメニューに
   * 出して、いまどの会社として見ているかを常に分かるようにする。
   */
  account?: { companyName: string; displayName: string } | null;
  /** 行き先とログアウトを出すか（= 通常ログインのセッションがあるか）。 */
  nav?: boolean;
}) {
  const tr = useTranslations();
  const pathname = usePathname() ?? "";
  const [opened, { toggle, close }] = useDisclosure(false);

  const links = NAV.map((item) => {
    const active = isActive(pathname, item.href);
    const Icon = item.icon;
    return (
      <UnstyledButton
        component={Link}
        href={item.href}
        key={item.href}
        onClick={close}
        // 画面幅で見た目を変えるので、色と太さだけを状態で切り替える。
        style={{
          borderRadius: "var(--mantine-radius-sm)",
          color: active
            ? "var(--mantine-color-blue-filled)"
            : "var(--mantine-color-text)",
        }}
      >
        <Group gap={6} px="xs" py={6} wrap="nowrap">
          <Icon size={16} />
          <Text fw={active ? 600 : 400} size="sm">
            {tr(item.labelKey)}
          </Text>
        </Group>
      </UnstyledButton>
    );
  });

  return (
    <AppShell header={{ height: 56 }} padding="md">
      <AppShell.Header>
        <Group gap="sm" h="100%" justify="space-between" px="md" wrap="nowrap">
          <Group gap="xs" style={{ minWidth: 0 }} wrap="nowrap">
            {nav ? (
              <Burger
                aria-label={tr("portal.nav.menu")}
                hiddenFrom="sm"
                onClick={toggle}
                opened={opened}
                size="sm"
              />
            ) : null}
            <Text fw={600} size="sm" truncate>
              {tr("portal.portalShell.cKKPartnerPortal")}
            </Text>
          </Group>

          {nav ? (
            <Group
              gap={4}
              style={{ minWidth: 0 }}
              visibleFrom="sm"
              wrap="nowrap"
            >
              {links}
              {account ? (
                <Text
                  c="dimmed"
                  maw={240}
                  px="xs"
                  size="xs"
                  title={`${account.companyName} ${account.displayName}`}
                  truncate
                >
                  {account.companyName} / {account.displayName}
                </Text>
              ) : null}
              <PortalLogoutButton compact />
            </Group>
          ) : null}
        </Group>
      </AppShell.Header>

      {nav ? (
        <Drawer
          hiddenFrom="sm"
          onClose={close}
          opened={opened}
          padding="md"
          size="80%"
          title={tr("portal.nav.menu")}
        >
          <Stack gap={4}>
            {account ? (
              <Stack gap={0} mb="xs" px="xs">
                <Text fw={600} size="sm">
                  {account.companyName}
                </Text>
                <Text c="dimmed" size="xs">
                  {tr("portal.home.greeting", { name: account.displayName })}
                </Text>
              </Stack>
            ) : null}
            {links}
            <Divider my="xs" />
            <PortalLogoutButton />
          </Stack>
        </Drawer>
      ) : null}

      {/* フッターは**画面に固定しない**（以前は AppShell.Footer で下端に固定して
          いた）。固定すると、スマートフォンのブラウザのツールバーやホーム
          インジケーターと重なって本文の最後の行が隠れることがあった。本文の
          後ろに置き、最後までスクロールしたときにだけ見える形にする。 */}
      <AppShell.Main style={{ display: "flex", flexDirection: "column" }}>
        <Container px={0} size="md" style={{ flex: 1 }} w="100%">
          {children}
        </Container>
        <Group
          component="footer"
          justify="center"
          mt="xl"
          pt="md"
          style={{
            borderTop: "1px solid var(--mantine-color-default-border)",
            // iPhone のホームインジケーターの分だけ下を空ける。
            paddingBottom: "env(safe-area-inset-bottom, 0px)",
          }}
        >
          <Text c="dimmed" size="xs">
            {companyName}
          </Text>
        </Group>
      </AppShell.Main>
    </AppShell>
  );
}
