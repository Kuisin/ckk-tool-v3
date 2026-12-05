"use client";

/**
 * 取引先向けの「ご利用方法」（/portal/help）の本文。
 *
 * クライアント部品にしてある — Server Component では Mantine の静的プロパティ
 * （`List.Item` / `Table.Tr` …）がクライアント参照の境界を越えず undefined に
 * なる（2026-12 にこれで 500 を出した）。中身はデータを読まない説明だけ。
 *
 * 形は業務マニュアルの体裁: 手順は番号付きの段、用語・状態は「表示 / 意味」の
 * 表。状態のバッジと進捗のラベルは画面で使っている部品・色をそのまま描く
 * （説明と実物の色が食い違わないように）。文言は messages の portal.help。
 */

import {
  Alert,
  Divider,
  Group,
  Paper,
  Stack,
  Table,
  Text,
  ThemeIcon,
  Title,
} from "@mantine/core";
import { IconInfoCircle } from "@tabler/icons-react";
import { useTranslations } from "next-intl";
import type { ReactNode } from "react";
import { PortalStatusBadge } from "@/components/portal/PortalDocNumber";
import { PortalProgressBadge } from "@/components/portal/PortalProgress";
import { PORTAL_STATUSES } from "@/lib/portal-display-core";
import { PORTAL_PROGRESS } from "@/lib/portal-progress-core";

const STATUS_KEY = {
  issued: "statusIssued",
  confirmed: "statusConfirmed",
  delivered: "statusDelivered",
  sent: "statusSent",
  paid: "statusPaid",
} as const;

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <Stack component="section" gap="sm">
      <Title order={4}>{title}</Title>
      {children}
    </Stack>
  );
}

/** 2 列の表（項目 / 説明）。狭い画面でも列を保つ — 1 列目は短い語だけ。 */
function TermTable({
  head,
  rows,
}: {
  head: [string, string];
  rows: { key: string; term: ReactNode; text: string }[];
}) {
  return (
    <Table layout="fixed" verticalSpacing="sm" withRowBorders withTableBorder>
      <Table.Thead>
        <Table.Tr>
          <Table.Th w={112}>{head[0]}</Table.Th>
          <Table.Th>{head[1]}</Table.Th>
        </Table.Tr>
      </Table.Thead>
      <Table.Tbody>
        {rows.map((r) => (
          <Table.Tr key={r.key}>
            <Table.Td style={{ verticalAlign: "top" }}>{r.term}</Table.Td>
            <Table.Td>
              <Text size="sm">{r.text}</Text>
            </Table.Td>
          </Table.Tr>
        ))}
      </Table.Tbody>
    </Table>
  );
}

export function PortalHelp() {
  const t = useTranslations("portal.help");
  const tr = useTranslations();
  const steps = ["step1", "step2", "step3"] as const;

  return (
    <Paper p={{ base: "md", sm: "xl" }} radius="md" withBorder>
      <Stack gap="xl">
        <Stack gap="xs">
          <Title order={2}>{t("title")}</Title>
          <Text size="sm">{t("intro")}</Text>
        </Stack>

        <Section title={t("loginTitle")}>
          <Stack gap="sm">
            {steps.map((s, i) => (
              <Group align="flex-start" gap="sm" key={s} wrap="nowrap">
                <ThemeIcon radius="xl" size="md" variant="light">
                  <Text fw={700} size="sm">
                    {i + 1}
                  </Text>
                </ThemeIcon>
                <Text pt={2} size="sm" style={{ minWidth: 0 }}>
                  {t(s)}
                </Text>
              </Group>
            ))}
          </Stack>
          <Alert
            color="gray"
            icon={<IconInfoCircle size={16} />}
            title={t("noteTitle")}
            variant="light"
          >
            <Stack gap={4}>
              <Text size="sm">{t("note1")}</Text>
              <Text size="sm">{t("note2")}</Text>
            </Stack>
          </Alert>
          <Text c="dimmed" size="xs">
            {t("note3")}
          </Text>
        </Section>

        <Divider />

        <Section title={t("pagesTitle")}>
          <TermTable
            head={[t("colScreen"), t("colDescription")]}
            rows={[
              { key: "home", term: tr("shell.home"), text: t("pageHome") },
              {
                key: "documents",
                term: tr("portal.documents.document"),
                text: t("pageDocuments"),
              },
              {
                key: "orders",
                term: tr("common.orderProgress"),
                text: t("pageOrders"),
              },
              { key: "forms", term: tr("common.forms"), text: t("pageForms") },
            ].map((r) => ({
              ...r,
              term: (
                <Text fw={500} size="sm">
                  {r.term}
                </Text>
              ),
            }))}
          />
        </Section>

        <Section title={t("documentsTitle")}>
          <TermTable
            head={[t("colDocument"), t("colDescription")]}
            rows={[
              { key: "q", term: tr("common.quote"), text: t("docQuote") },
              {
                key: "o",
                term: tr("common.orderAcceptance"),
                text: t("docOrderAcceptance"),
              },
              {
                key: "d",
                term: tr("common.deliveryNote"),
                text: t("docDeliveryNote"),
              },
              { key: "i", term: tr("common.invoice"), text: t("docInvoice") },
            ].map((r) => ({
              ...r,
              term: (
                <Text fw={500} size="sm">
                  {r.term}
                </Text>
              ),
            }))}
          />
        </Section>

        <Section title={t("statusTitle")}>
          <Text size="sm">{t("statusIntro")}</Text>
          <TermTable
            head={[t("colStatus"), t("colMeaning")]}
            rows={PORTAL_STATUSES.map((s) => ({
              key: s,
              term: <PortalStatusBadge status={s} />,
              text: t(STATUS_KEY[s]),
            }))}
          />
        </Section>

        <Section title={t("numberTitle")}>
          <Text size="sm">{t("number1")}</Text>
          <Text size="sm">{t("number2")}</Text>
        </Section>

        <Section title={t("progressTitle")}>
          <Text size="sm">{t("progressIntro")}</Text>
          <TermTable
            head={[t("colStatus"), t("colMeaning")]}
            rows={PORTAL_PROGRESS.map((p) => ({
              key: p,
              term: <PortalProgressBadge progress={p} />,
              text: t(`progress${p}`),
            }))}
          />
        </Section>

        <Divider />

        <Section title={t("linkTitle")}>
          <Text size="sm">{t("link1")}</Text>
          <Text size="sm">{t("link2")}</Text>
        </Section>

        <Section title={t("helpTitle")}>
          <Text size="sm">{t("help1")}</Text>
        </Section>
      </Stack>
    </Paper>
  );
}
