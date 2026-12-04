"use client";

/**
 * XP11「送付分析」（_specs/feature/06-document-dispatch.md §5）。
 *
 * 書類の送付がどこまで届いて読まれているかを、書類種別・取引先・期間で絞って
 * 見る。単位は書類（同じ書類に何人へ送っても 1 件）。開封は推定なので、判断は
 * 「リンクを開いた」以降の率で行う — 画面にもそう書く。
 * 細かい切り口は Metabase の analytics.v_document_mail_* で見る。
 */

import {
  Anchor,
  Badge,
  Group,
  Loader,
  Paper,
  Progress,
  SegmentedControl,
  Select,
  SimpleGrid,
  Stack,
  Table,
  Text,
  Title,
} from "@mantine/core";
import { useTranslations } from "next-intl";
import { useEffect, useState } from "react";
import {
  type DispatchAnalyticsFilterInput,
  fetchDispatchAnalytics,
} from "@/app/(dashboard)/integration/portal/analytics-actions";
import { useFormat } from "@/components/layout/PreferencesProvider";
import { useIsMobile } from "@/hooks/useViewport";
import type { DispatchAnalyticsResult } from "@/lib/dispatch-analytics";
import type { DocOutcome } from "@/lib/dispatch-analytics-core";
import { DISPATCH_STAGE_COLOR } from "@/lib/dispatch-status-core";
import { docUrlId, parseDocRef } from "@/lib/doc-ref-core";
import {
  isPortalDocumentType,
  PORTAL_DOCUMENT_DETAIL,
  PORTAL_DOCUMENT_TYPES,
  portalDocumentLabel,
} from "@/lib/portal-documents-core";

function docHref(o: DocOutcome): string | null {
  if (!isPortalDocumentType(o.type)) return null;
  const ref = parseDocRef(o.docRef);
  const id = ref ? docUrlId(ref.companyCode, ref.number) : o.docRef;
  return `${PORTAL_DOCUMENT_DETAIL[o.type].path}/${encodeURIComponent(id)}?tab=dispatch`;
}

export function DispatchAnalyticsPanel() {
  const tr = useTranslations();
  const fmt = useFormat();
  const isMobile = useIsMobile();
  const [filter, setFilter] = useState<DispatchAnalyticsFilterInput>({
    type: null,
    bpId: null,
    days: 90,
  });
  const [data, setData] = useState<DispatchAnalyticsResult | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    setData(null);
    void fetchDispatchAnalytics(filter).then((r) => {
      if (!alive) return;
      if (r.ok) setData(r.data);
      else setError(r.error);
    });
    return () => {
      alive = false;
    };
  }, [filter]);

  const pct = (v: number) => `${Math.round(v * 100)}%`;
  const typeLabel = (t: string) =>
    isPortalDocumentType(t) ? portalDocumentLabel(t, tr) : t;

  const docList = (items: DocOutcome[], empty: string) =>
    items.length === 0 ? (
      <Text c="dimmed" size="sm">
        {empty}
      </Text>
    ) : (
      <Stack gap={4}>
        {items.slice(0, 50).map((o) => {
          const href = docHref(o);
          return (
            <Group gap="xs" key={`${o.type}|${o.docRef}`} wrap="wrap">
              <Badge color={DISPATCH_STAGE_COLOR[o.stage]} variant="light">
                {tr(`dispatch.stage.${o.stage}`)}
              </Badge>
              {href ? (
                <Anchor ff="mono" href={href} size="sm">
                  {o.number}
                </Anchor>
              ) : (
                <Text ff="mono" size="sm">
                  {o.number}
                </Text>
              )}
              <Text c="dimmed" size="xs">
                {typeLabel(o.type)}
                {o.partnerName ? ` · ${o.partnerName}` : ""}
                {o.dueDate
                  ? ` · ${tr("dispatch.analytics.due", { date: fmt.date(o.dueDate) })}`
                  : ""}
              </Text>
            </Group>
          );
        })}
      </Stack>
    );

  return (
    <Stack gap="md">
      <Title order={5}>{tr("dispatch.analytics.title")}</Title>
      <Text c="dimmed" size="xs">
        {tr("dispatch.analytics.description")}
      </Text>
      <Group align="flex-end" gap="sm" wrap="wrap">
        <SegmentedControl
          data={[
            { value: "30", label: tr("dispatch.analytics.days", { days: 30 }) },
            { value: "90", label: tr("dispatch.analytics.days", { days: 90 }) },
            {
              value: "365",
              label: tr("dispatch.analytics.days", { days: 365 }),
            },
          ]}
          onChange={(v) =>
            setFilter((f) => ({ ...f, days: Number(v) as 30 | 90 | 365 }))
          }
          value={String(filter.days)}
        />
        <Select
          clearable
          data={PORTAL_DOCUMENT_TYPES.map((t) => ({
            value: t,
            label: portalDocumentLabel(t, tr),
          }))}
          label={tr("dispatch.analytics.documentType")}
          onChange={(v) =>
            setFilter((f) => ({
              ...f,
              type: v && isPortalDocumentType(v) ? v : null,
            }))
          }
          placeholder={tr("common.all")}
          value={filter.type}
          w={isMobile ? "100%" : 180}
        />
        <Select
          clearable
          data={(data?.partners ?? []).map((p) => ({
            value: p.id,
            label: p.name,
          }))}
          label={tr("dispatch.analytics.partner")}
          onChange={(v) => setFilter((f) => ({ ...f, bpId: v }))}
          placeholder={tr("common.all")}
          searchable
          value={filter.bpId}
          w={isMobile ? "100%" : 240}
        />
      </Group>

      {error && <Text c="red">{error}</Text>}
      {!data && !error && <Loader size="sm" />}
      {data && (
        <>
          <SimpleGrid cols={isMobile ? 2 : 4} spacing="sm">
            {[
              [tr("dispatch.analytics.documents"), String(data.documents)],
              [tr("dispatch.analytics.mailsSent"), String(data.mailsSent)],
              [tr("dispatch.analytics.mailsFailed"), String(data.mailsFailed)],
              [
                tr("dispatch.analytics.medianToView"),
                data.medianHoursToView == null
                  ? "—"
                  : tr("dispatch.analytics.hours", {
                      hours: Math.round(data.medianHoursToView * 10) / 10,
                    }),
              ],
            ].map(([label, value]) => (
              <Paper key={label} p="sm" radius="md" withBorder>
                <Text c="dimmed" size="xs">
                  {label}
                </Text>
                <Text
                  fw={700}
                  size="lg"
                  style={{ fontVariantNumeric: "tabular-nums" }}
                >
                  {value}
                </Text>
              </Paper>
            ))}
          </SimpleGrid>

          <Paper p="md" radius="md" withBorder>
            <Stack gap="xs">
              {(
                [
                  ["opened", true],
                  ["linkOpened", false],
                  ["verified", false],
                  ["viewed", false],
                  ["pdf", false],
                ] as const
              ).map(([k, estimate]) => (
                <Stack gap={2} key={k}>
                  <Group justify="space-between">
                    <Text size="sm">
                      {tr(`dispatch.analytics.rate.${k}`)}
                      {estimate ? ` ${tr("dispatch.analytics.estimate")}` : ""}
                    </Text>
                    <Text
                      size="sm"
                      style={{ fontVariantNumeric: "tabular-nums" }}
                    >
                      {pct(data.rates[k])}
                    </Text>
                  </Group>
                  <Progress
                    color={estimate ? "gray" : "blue"}
                    value={data.rates[k] * 100}
                  />
                </Stack>
              ))}
              <Text c="dimmed" size="xs">
                {tr("dispatch.analytics.rateNote")}
              </Text>
            </Stack>
          </Paper>

          {data.byType.length > 0 && (
            <Table withTableBorder>
              <Table.Thead>
                <Table.Tr>
                  <Table.Th>{tr("dispatch.analytics.documentType")}</Table.Th>
                  <Table.Th ta="right">
                    {tr("dispatch.analytics.documents")}
                  </Table.Th>
                  <Table.Th ta="right">
                    {tr("dispatch.analytics.rate.viewed")}
                  </Table.Th>
                </Table.Tr>
              </Table.Thead>
              <Table.Tbody>
                {data.byType.map((r) => (
                  <Table.Tr key={r.type}>
                    <Table.Td>{typeLabel(r.type)}</Table.Td>
                    <Table.Td ta="right">{r.documents}</Table.Td>
                    <Table.Td ta="right">
                      {r.documents ? pct(r.viewed / r.documents) : "—"}
                    </Table.Td>
                  </Table.Tr>
                ))}
              </Table.Tbody>
            </Table>
          )}

          <SimpleGrid cols={isMobile ? 1 : 2} spacing="md">
            <Paper p="md" radius="md" withBorder>
              <Text fw={600} mb="xs" size="sm">
                {tr("dispatch.analytics.dueSoonUnviewed")}
              </Text>
              {docList(data.dueSoonUnviewed, tr("dispatch.analytics.none"))}
            </Paper>
            <Paper p="md" radius="md" withBorder>
              <Text fw={600} mb="xs" size="sm">
                {tr("dispatch.analytics.expiredUnread")}
              </Text>
              {docList(data.expiredUnread, tr("dispatch.analytics.none"))}
            </Paper>
          </SimpleGrid>

          <Paper p="md" radius="md" withBorder>
            <Text fw={600} mb="xs" size="sm">
              {tr("dispatch.analytics.otpTrouble")}
            </Text>
            {data.otpTrouble.length === 0 ? (
              <Text c="dimmed" size="sm">
                {tr("dispatch.analytics.none")}
              </Text>
            ) : (
              <Stack gap={4}>
                {data.otpTrouble.map((o) => (
                  <Text key={`${o.recipient}|${o.number}`} size="sm">
                    {tr("dispatch.analytics.otpTroubleRow", {
                      recipient: o.recipient,
                      number: o.number,
                      count: o.failures,
                    })}
                  </Text>
                ))}
              </Stack>
            )}
          </Paper>
        </>
      )}
    </Stack>
  );
}
