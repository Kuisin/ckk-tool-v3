/**
 * /portal/help — 取引先向けの「ご利用方法」。
 *
 * 社内マニュアル（/manual）はポータルの面（app-ex）には無い（prune-surface で
 * 落ちる）ので、取引先が読む説明はポータルの中に置く。**ログイン前でも開ける**
 * — いちばん読まれるのは初めてログインする前だから（ログイン画面からリンク）。
 * 中身は取引先に見せてよい一般的な説明だけで、データは何も読まない。
 *
 * 状態のバッジと注文の進捗のラベルは、画面で使っている部品・色をそのまま描く
 * （説明と実物の色が食い違わないように）。文言は messages の portal.help。
 */

import { Card, Group, List, Stack, Text, Title } from "@mantine/core";
import { getTranslations } from "next-intl/server";
import type { ReactNode } from "react";
import { PortalStatusBadge } from "@/components/portal/PortalDocNumber";
import { PortalProgressBadge } from "@/components/portal/PortalProgress";
import { PORTAL_STATUSES } from "@/lib/portal-display-core";
import { requirePortalFeature } from "@/lib/portal-page";
import { PORTAL_PROGRESS } from "@/lib/portal-progress-core";

export const dynamic = "force-dynamic";

const STATUS_KEY = {
  issued: "statusIssued",
  confirmed: "statusConfirmed",
  delivered: "statusDelivered",
  sent: "statusSent",
  paid: "statusPaid",
} as const;

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <Card padding="lg" radius="md" withBorder>
      <Stack gap="sm">
        <Title order={4}>{title}</Title>
        {children}
      </Stack>
    </Card>
  );
}

export default async function PortalHelpPage() {
  requirePortalFeature();
  const t = await getTranslations("portal.help");

  return (
    <Stack gap="md" maw={760}>
      <Title order={3}>{t("title")}</Title>
      <Text size="sm">{t("intro")}</Text>

      <Section title={t("loginTitle")}>
        <List size="sm" spacing="xs" type="ordered">
          <List.Item>{t("login1")}</List.Item>
          <List.Item>{t("login2")}</List.Item>
          <List.Item>{t("login3")}</List.Item>
        </List>
        <Text c="dimmed" size="xs">
          {t("login4")}
        </Text>
      </Section>

      <Section title={t("pagesTitle")}>
        <List size="sm" spacing="xs">
          <List.Item>{t("pageHome")}</List.Item>
          <List.Item>{t("pageDocuments")}</List.Item>
          <List.Item>{t("pageOrders")}</List.Item>
          <List.Item>{t("pageForms")}</List.Item>
        </List>
      </Section>

      <Section title={t("documentsTitle")}>
        <List size="sm" spacing="xs">
          <List.Item>{t("docQuote")}</List.Item>
          <List.Item>{t("docOrderAcceptance")}</List.Item>
          <List.Item>{t("docDeliveryNote")}</List.Item>
          <List.Item>{t("docInvoice")}</List.Item>
        </List>
      </Section>

      <Section title={t("statusTitle")}>
        <Text size="sm">{t("statusIntro")}</Text>
        <Stack gap="xs">
          {PORTAL_STATUSES.map((s) => (
            <Group align="flex-start" gap="sm" key={s} wrap="nowrap">
              <div style={{ flexShrink: 0, minWidth: 88 }}>
                <PortalStatusBadge status={s} />
              </div>
              <Text size="sm">{t(STATUS_KEY[s])}</Text>
            </Group>
          ))}
        </Stack>
      </Section>

      <Section title={t("numberTitle")}>
        <Text size="sm">{t("number1")}</Text>
        <Text size="sm">{t("number2")}</Text>
      </Section>

      <Section title={t("progressTitle")}>
        <Text size="sm">{t("progressIntro")}</Text>
        <Stack gap="xs">
          {PORTAL_PROGRESS.map((p) => (
            <Group align="flex-start" gap="sm" key={p} wrap="nowrap">
              <div style={{ flexShrink: 0, minWidth: 88 }}>
                <PortalProgressBadge progress={p} />
              </div>
              <Text size="sm">{t(`progress${p}`)}</Text>
            </Group>
          ))}
        </Stack>
      </Section>

      <Section title={t("linkTitle")}>
        <Text size="sm">{t("link1")}</Text>
        <Text size="sm">{t("link2")}</Text>
      </Section>

      <Section title={t("helpTitle")}>
        <Text size="sm">{t("help1")}</Text>
      </Section>
    </Stack>
  );
}
