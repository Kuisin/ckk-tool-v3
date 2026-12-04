"use client";

/**
 * 書類の一覧（種別ごとのタブ）。
 *
 * タブは `AppTabs` を通す（design.md §10.11）—— 4 種別あるので、狭い画面では
 * 横並びをやめてドロップダウンになる。横スクロールにすると、いま開いている
 * タブが画面の外に隠れる。
 */

import { Badge, Tabs, Text } from "@mantine/core";
import { useTranslations } from "next-intl";
import { PortalDocNumber } from "@/components/portal/PortalDocNumber";
import {
  PortalList,
  type PortalListColumn,
} from "@/components/portal/PortalList";
import { AppTabs } from "@/components/ui/AppTabs";
import { formatMoney } from "@/lib/format";
import type { PortalDocumentListItem } from "@/lib/portal-documents";
import {
  type PortalDocumentType,
  portalDocumentLabel,
} from "@/lib/portal-documents-core";

/**
 * リンクは id（`CKK~QOT-2026-00001`）で張る。番号は自社法人ごとの連番で、
 * 番号だけでは書類が決まらない。画面に出すのは `displayNumber`（設定によっては
 * 取引先の注文書番号 — lib/portal-display-core.ts）。
 */
function href(type: PortalDocumentType, id: string): string {
  return `/portal/documents/${type}/${encodeURIComponent(id)}`;
}

export function PortalDocumentTabs({
  groups,
  initialTab = null,
}: {
  groups: { type: PortalDocumentType; items: PortalDocumentListItem[] }[];
  /** 書類の詳細から戻ってきたときの種別（`?tab=`）。知らない値は無視する。 */
  initialTab?: string | null;
}) {
  const tr = useTranslations();
  // 戻ってきたならそのタブ、そうでなければ中身のあるタブを最初に開く
  // （空のタブで迎えない）。
  const first =
    groups.find((g) => g.type === initialTab)?.type ??
    groups.find((g) => g.items.length > 0)?.type ??
    groups[0]?.type;

  const columns: PortalListColumn<PortalDocumentListItem>[] = [
    {
      key: "number",
      header: tr("common.documentNumber"),
      render: (d) => (
        <PortalDocNumber
          displayNumber={d.displayNumber}
          portalStatus={d.portalStatus}
          subNumber={d.subNumber}
        />
      ),
    },
    {
      key: "issuedOn",
      header: tr("common.date"),
      render: (d) => <Text size="sm">{d.issuedOn?.slice(0, 10) ?? "—"}</Text>,
    },
    {
      key: "amount",
      header: tr("common.amount"),
      align: "right",
      render: (d) => (
        <Text size="sm">
          {d.totalAmount ? formatMoney(Number(d.totalAmount)) : "—"}
        </Text>
      ),
    },
  ];

  return (
    <AppTabs defaultValue={first}>
      <Tabs.List>
        {groups.map((g) => (
          <Tabs.Tab
            key={g.type}
            rightSection={
              g.items.length ? (
                <Badge circle size="xs" variant="light">
                  {g.items.length}
                </Badge>
              ) : null
            }
            value={g.type}
          >
            {portalDocumentLabel(g.type, tr)}
          </Tabs.Tab>
        ))}
      </Tabs.List>

      {groups.map((g) => (
        <Tabs.Panel key={g.type} pt="md" value={g.type}>
          <PortalList
            columns={columns}
            empty={tr("portal.documents.noneToShow", {
              document: portalDocumentLabel(g.type, tr),
            })}
            href={(d) => href(g.type, d.id)}
            mobile={(d) => (
              <>
                <PortalDocNumber
                  displayNumber={d.displayNumber}
                  portalStatus={d.portalStatus}
                  strong
                  subNumber={d.subNumber}
                />
                <Text c="dimmed" size="xs">
                  {d.issuedOn?.slice(0, 10) ?? "—"}
                  {d.totalAmount
                    ? ` · ${formatMoney(Number(d.totalAmount))}`
                    : ""}
                </Text>
              </>
            )}
            rowKey={(d) => d.id}
            rows={g.items}
          />
        </Tabs.Panel>
      ))}
    </AppTabs>
  );
}
