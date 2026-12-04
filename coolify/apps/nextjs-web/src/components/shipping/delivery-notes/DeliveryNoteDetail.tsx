"use client";

/**
 * DeliveryNoteDetail — 納品書 詳細 (DN13, design.md §8.2).
 *
 * SummaryGrid（番号 / 出荷書番号 link / 納品先 / 届け先 / 方法 / 価格記載 /
 * 納品日 …）+ 手続き状況（ProcedurePanel — 下書き→発行→納品済、出荷書・
 * 注文明細 ← / 請求書 →）+ 明細テーブル（製品 / 数量 / 単価 / 金額 —
 * 価格記載ありのみ）+ Tabs: 概要 / 履歴。
 *
 * Actions: PDF（/api/pdf/delivery-note?id=DRN-…）/
 * 納品済み（ISSUED → DELIVERED + deliveredAt）。
 * 編集・発行は DRAFT のときだけ出るが、出荷書の確定で自動作成される納品書は
 * 最初から ISSUED なので、通常は現れない（DRAFT は SQL 由来の行だけ）。
 */

import {
  Alert,
  Anchor,
  Badge,
  Paper,
  Stack,
  Table,
  Tabs,
  Text,
  Title,
} from "@mantine/core";
import { modals } from "@mantine/modals";
import { notifications } from "@mantine/notifications";
import {
  IconAlertTriangle,
  IconCheck,
  IconDownload,
  IconTruckDelivery,
} from "@tabler/icons-react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useState, useTransition } from "react";
import {
  issueDeliveryNote,
  markDelivered,
} from "@/app/(dashboard)/shipping/delivery-notes/actions";
import type { InvoiceLink } from "@/components/billing/invoices/model";
import { taxBucketLabel } from "@/components/billing/invoices/model";
import { useFormat } from "@/components/layout/PreferencesProvider";
import { PortalShareCard } from "@/components/settings/portal/PortalShareCard";
import { AppTabs } from "@/components/ui/AppTabs";
import { PrimaryButton } from "@/components/ui/buttons";
import { DocNumber } from "@/components/ui/DocNumber";
import {
  DispatchActionCard,
  type DispatchChoice,
  DispatchSection,
  DocumentDispatchPanel,
  NO_DISPATCH,
  runDispatchAfterIssue,
} from "@/components/ui/DocumentDispatch";
import { FieldValue } from "@/components/ui/FieldValue";
import { HistoryPanel } from "@/components/ui/HistoryPanel";
import { MoneyText } from "@/components/ui/MoneyText";
import { ConfirmModal, ModalShell } from "@/components/ui/modals";
import {
  PdfAttachmentPanel,
  type PdfFileMeta,
} from "@/components/ui/PdfAttachmentPanel";
import {
  type HandoffGroup,
  ProcedurePanel,
  procedureStages,
} from "@/components/ui/ProcedurePanel";
import { StatusBadge } from "@/components/ui/StatusBadge";
import {
  type AuditEntry,
  DetailShell,
  ResourceActions,
  SummaryGrid,
} from "@/components/ui/shells";
import { useTabParam } from "@/hooks/useUrlState";
import { docNo } from "@/lib/doc-number";
import { downloadFile } from "@/lib/download";
import { formatMoney } from "@/lib/format";
import type { PortalShareProps } from "@/lib/portal-share";
import type { ActionResult } from "@/lib/server-action";
import { statusLabel } from "@/lib/status-map";
import { DeliveryMethodBadge } from "./DeliveryNoteTable";
import { type DeliveryNote, deliveryNoteTotals, isEditable } from "./model";

const BASE_PATH = "/shipping/delivery-notes";

export function DeliveryNoteDetail({
  portalShare = null,
  note,
  pdfMeta,
  auditEntries,
  invoices = [],
}: {
  note: DeliveryNote;
  /** 保管済み PDF のメタ（SeaweedFS 由来。未生成なら null）。 */
  pdfMeta: PdfFileMeta | null;
  /** 操作履歴（audit_logs 由来、履歴タブ）。 */
  auditEntries: AuditEntry[];
  /** この納品書を請求した請求書（手続き状況の「次の書類へ」）。 */
  invoices?: InvoiceLink[];
  /** ポータル共有（取引先ポータルの書類リンク）。出せないときは null。 */
  portalShare?: PortalShareProps | null;
}) {
  const tr = useTranslations();
  const fmt = useFormat();
  const router = useRouter();
  // アクティブタブを ?tab= に保持（URL 共有でタブまで再現）
  const [tab, setTab] = useTabParam("overview");
  const [isPending, startTransition] = useTransition();
  const [issueOpen, setIssueOpen] = useState(false);
  const [issueDispatch, setIssueDispatch] =
    useState<DispatchChoice>(NO_DISPATCH);
  const [deliverOpen, setDeliverOpen] = useState(false);

  // 小計 / 税率ごとの消費税 / 合計（税込）。価格記載なしの納品書では null。
  // 請求書とまったく同じ数え方を通すので、納品書に刷った金額と後で届く請求書が
  // 食い違わない。
  const totals = deliveryNoteTotals(note);

  // PDF は発行後のみ閲覧できる（ルート側も 403 で拒否する）。
  const canViewPdf = note.status !== "DRAFT";
  const pdfFilename = `${docNo(note.deliveryNumber)}.pdf`;
  // ユーザー直送で価格記載ありの納品書は、最終需要家へ渡すと事故になる
  // （届けるべき相手は顧客）。開く／ダウンロードの前に一度確認を挟む。
  const showsPriceToDirectUser =
    note.deliveryMethod === "DIRECT_TO_USER" && note.includePrice;
  const confirmBeforePdf = (action: () => void) => {
    if (!showsPriceToDirectUser) {
      action();
      return;
    }
    modals.openConfirmModal({
      title: tr("shipping.deliveryNotes.confirmOpenWithPriceTitle"),
      children: (
        <Text size="sm">
          {tr("shipping.deliveryNotes.confirmOpenWithPriceBody")}
        </Text>
      ),
      labels: {
        confirm: tr("common.openThePdf"),
        cancel: tr("common.cancel"),
      },
      confirmProps: { color: "orange" },
      onConfirm: action,
    });
  };
  const [pdfFile, setPdfFile] = useState<PdfFileMeta | null>(pdfMeta);
  // 再生成でプレビューの iframe を貼り替えるためのキャッシュバスター。
  const [pdfNonce, setPdfNonce] = useState(0);

  const pdfUrl = (extra = "") =>
    `/api/pdf/delivery-note?id=${encodeURIComponent(note.id)}${extra}`;

  // ── 手続き状況（下書き → 発行 → 納品済）─────────────────────────────────
  // 発行済みは「発行」が**済んだ**段。待っているのは納品なので現在段は 2。
  // 出荷書の確定で作った納品書は最初から発行済みなので、下書きは通らない。
  const stages = procedureStages(
    [
      {
        key: "draft",
        label: tr("common.draft"),
        description: fmt.date(note.createdAt),
      },
      {
        key: "issued",
        label: tr("common.issue"),
        description:
          note.status === "DRAFT"
            ? tr("billing.invoices.issueThePdf")
            : tr("common.issued2"),
      },
      {
        key: "delivered",
        label: tr("shipping.deliveryNotes.delivered"),
        description: note.deliveredAt
          ? fmt.date(note.deliveredAt)
          : tr("shipping.deliveryNotes.confirmDelivery"),
      },
    ],
    note.status === "DRAFT" ? 0 : note.status === "ISSUED" ? 2 : 3,
  );

  // 上流 = 出荷書（1 件）と、そこに束ねられた注文明細。
  const sourceGroups: HandoffGroup[] = [
    {
      key: "delivery-order",
      title: tr("common.deliveryOrder"),
      items: [
        {
          key: note.deliveryOrderNumber,
          label: docNo(note.deliveryOrderNumber),
          href: `/shipping/delivery-orders/${note.deliveryOrderNumber}`,
          note: tr("shipping.deliveryNotes.whereThisDeliveryNoteShipsFrom"),
        },
      ],
      emptyNote: "—",
    },
    {
      key: "order-lines",
      title: tr("common.orderLine"),
      summary:
        note.orderLineNumbers.length > 0
          ? tr("common.itemsCount", { count: note.orderLineNumbers.length })
          : null,
      items: note.orderLineNumbers.map((n) => ({
        key: n,
        label: docNo(n),
        href: `/sales/order-lines/${n}`,
      })),
      emptyNote: tr("shipping.deliveryNotes.stockStorageEtcNotTiedTo"),
    },
  ];

  // 下流 = この納品書を請求した請求書。
  const handoffGroups: HandoffGroup[] = [
    {
      key: "invoices",
      title: tr("common.invoice"),
      items: invoices.map((inv) => ({
        key: inv.number,
        label: docNo(inv.number),
        href: `/billing/invoices/${inv.number}`,
        done: inv.status === "PAID",
        note: tr("shipping.deliveryNotes.invoiceNote", {
          status: statusLabel("Invoice", inv.status),
          amount: formatMoney(inv.totalAmount),
        }),
      })),
      emptyNote:
        note.status === "DELIVERED"
          ? tr("shipping.deliveryNotes.notBilledInvoicesAreMadeAt")
          : tr("shipping.deliveryNotes.notBilledBilledAtTheClosing"),
    },
  ];

  const regenerate = async () => {
    try {
      const res = await fetch(pdfUrl("&force=1"));
      if (!res.ok) throw new Error(`PDF route ${res.status}`);
      const blob = await res.blob();
      setPdfFile({
        sizeBytes: blob.size,
        generatedAt: new Date().toISOString(),
      });
      setPdfNonce((n) => n + 1);
      notifications.show({
        title: tr("common.regenerated"),
        message: tr("common.pDFRegeneratedAndSaved"),
        color: "green",
      });
    } catch {
      notifications.show({
        title: tr("common.error2"),
        message: tr("common.couldNotRegenerateThePdf"),
        color: "red",
      });
    }
  };

  const run = (
    action: () => Promise<ActionResult>,
    successTitle: string,
    successMessage: string,
    afterDone?: () => Promise<void>,
  ) => {
    startTransition(async () => {
      const result = await action();
      if (result.ok) {
        if (afterDone) await afterDone();
        notifications.show({
          title: successTitle,
          message: successMessage,
          color: "green",
        });
        router.refresh();
      } else {
        notifications.show({
          title: tr("common.error2"),
          message: result.error,
          color: "red",
        });
      }
    });
  };

  return (
    <DetailShell
      actions={
        <ResourceActions
          menuItems={[
            ...(note.status === "DRAFT"
              ? [
                  {
                    label: tr("common.issue"),
                    icon: <IconCheck size={14} />,
                    onClick: () => setIssueOpen(true),
                  },
                ]
              : []),
            ...(note.status === "ISSUED"
              ? [
                  {
                    label: tr("shipping.deliveryNotes.markAsDelivered"),
                    icon: <IconTruckDelivery size={14} />,
                    onClick: () => setDeliverOpen(true),
                  },
                ]
              : []),
            // PDF は発行後のみ（未発行はルートも 403）。
            ...(canViewPdf
              ? [
                  {
                    label: tr("common.downloadThePdf"),
                    icon: <IconDownload size={14} />,
                    onClick: () =>
                      confirmBeforePdf(
                        () =>
                          void downloadFile(pdfUrl("&download=1"), pdfFilename),
                      ),
                  },
                ]
              : []),
          ]}
          onEdit={
            isEditable(note)
              ? () => router.push(`${BASE_PATH}/${note.id}/edit`)
              : undefined
          }
          pdf={
            canViewPdf
              ? showsPriceToDirectUser
                ? {
                    onClick: () =>
                      confirmBeforePdf(() =>
                        window.open(pdfUrl(), "_blank", "noopener,noreferrer"),
                      ),
                  }
                : { href: pdfUrl() }
              : undefined
          }
        />
      }
      breadcrumbs={[
        tr("common.shipping"),
        { label: tr("common.deliveryNote"), href: BASE_PATH },
        tr("common.detailBreadcrumb"),
      ]}
      company={note.deliveryNumber}
      createdAt={fmt.dateTime(note.createdAt)}
      status={<StatusBadge entity="DeliveryNote" status={note.status} />}
      title={docNo(note.deliveryNumber)}
      updatedAt={fmt.dateTime(note.updatedAt)}
    >
      {showsPriceToDirectUser && (
        <Alert
          color="orange"
          icon={<IconAlertTriangle size={16} />}
          title={tr("shipping.deliveryNotes.confirmOpenWithPriceTitle")}
          variant="light"
        >
          {tr("shipping.deliveryNotes.directToUserPriceWarning")}
        </Alert>
      )}
      <DispatchActionCard
        number={note.deliveryNumber}
        onOpen={() => setTab("dispatch")}
        type="delivery_notes"
      />
      <SummaryGrid>
        <FieldValue
          label={tr("common.deliveryNoteNumber")}
          value={<DocNumber>{note.deliveryNumber}</DocNumber>}
        />
        {note.legacyNumber && (
          <FieldValue
            label={tr("common.legacyNumber")}
            value={<DocNumber>{note.legacyNumber}</DocNumber>}
          />
        )}
        <FieldValue
          label={tr("common.deliveryOrderNumber")}
          value={
            <Anchor
              onClick={() =>
                router.push(
                  `/shipping/delivery-orders/${note.deliveryOrderNumber}`,
                )
              }
              size="sm"
            >
              <DocNumber c="blue">{note.deliveryOrderNumber}</DocNumber>
            </Anchor>
          }
        />
        <FieldValue
          label={tr("common.orderLineNumber")}
          value={
            note.orderLineNumbers.length > 0 ? (
              <Stack gap={2}>
                {note.orderLineNumbers.map((n) => (
                  <DocNumber key={n}>{n}</DocNumber>
                ))}
              </Stack>
            ) : null
          }
        />
        <FieldValue
          label={tr("common.shipTo")}
          value={
            note.recipientBranchName
              ? `${note.recipientName} / ${note.recipientBranchName}`
              : note.recipientName
          }
        />
        <FieldValue
          label={tr("shipping.deliveryNotes.shipToEndUser")}
          value={
            note.deliveryMethod === "DIRECT_TO_USER"
              ? (note.endUserName ?? "—")
              : "—"
          }
        />
        <FieldValue label={tr("common.salesRep")} value={note.salesRepName} />
        <FieldValue label={tr("common.createdBy")} value={note.createdByName} />
        <FieldValue
          label={tr("shipping.deliveryNotes.deliveryMethod")}
          value={<DeliveryMethodBadge method={note.deliveryMethod} />}
        />
        <FieldValue
          label={tr("shipping.deliveryNotes.showPrices")}
          value={
            <Badge color={note.includePrice ? "green" : "gray"} variant="light">
              {note.includePrice ? tr("common.included") : tr("common.none2")}
            </Badge>
          }
        />
        <FieldValue
          label={tr("common.deliveredDate")}
          value={fmt.date(note.deliveredAt)}
        />
        <FieldValue
          label={tr("common.subtotal")}
          value={totals ? <MoneyText ta="left" value={totals.subtotal} /> : "—"}
        />
        {/* 税率ごとに 1 行（請求書と同じ区分記載）。単一税率なら 1 行。 */}
        {totals?.buckets.map((b) => (
          <FieldValue
            key={b.taxRate}
            label={taxBucketLabel({ ...b, categoryName: null }, tr)}
            value={<MoneyText ta="left" value={b.taxAmount} />}
          />
        ))}
        <FieldValue
          label={tr("common.totalAmountInclTax")}
          value={
            totals ? (
              <MoneyText ta="left" value={totals.totalAmountInclTax} />
            ) : (
              "—"
            )
          }
        />
      </SummaryGrid>

      <ProcedurePanel
        handoffGroups={handoffGroups}
        sourceGroups={sourceGroups}
        stages={stages}
      />

      <Paper p="md" radius="md" withBorder>
        <Title mb="sm" order={5}>
          {tr("common.lineItemsWithCount", { count: note.items.length })}
        </Title>
        <Table.ScrollContainer minWidth={560}>
          <Table highlightOnHover>
            <Table.Thead>
              <Table.Tr>
                <Table.Th>{tr("common.product")}</Table.Th>
                <Table.Th ta="right">{tr("common.quantity")}</Table.Th>
                {note.includePrice && (
                  <>
                    <Table.Th ta="right">{tr("common.unitPrice")}</Table.Th>
                    <Table.Th ta="right">{tr("common.amount")}</Table.Th>
                  </>
                )}
                <Table.Th>{tr("common.notes")}</Table.Th>
              </Table.Tr>
            </Table.Thead>
            <Table.Tbody>
              {note.items.map((it) => (
                <Table.Tr key={it.id}>
                  <Table.Td>{it.productName}</Table.Td>
                  <Table.Td className="tabular-nums" ta="right">
                    {it.quantity}
                  </Table.Td>
                  {note.includePrice && (
                    <>
                      <Table.Td ta="right">
                        <MoneyText value={it.unitPrice} />
                      </Table.Td>
                      <Table.Td ta="right">
                        <MoneyText value={it.amount} />
                      </Table.Td>
                    </>
                  )}
                  <Table.Td>
                    <Text c="dimmed" size="sm">
                      {it.notes ?? "—"}
                    </Text>
                  </Table.Td>
                </Table.Tr>
              ))}
            </Table.Tbody>
            {totals && (
              <Table.Tfoot>
                <Table.Tr>
                  <Table.Td fw={700}>{tr("common.subtotal")}</Table.Td>
                  <Table.Td className="tabular-nums" fw={700} ta="right">
                    {note.totalQuantity}
                  </Table.Td>
                  <Table.Td />
                  <Table.Td fw={700} ta="right">
                    <MoneyText value={totals.subtotal} />
                  </Table.Td>
                  <Table.Td />
                </Table.Tr>
                {/* 税率ごとの区分記載。対象額は混在時だけ添える。 */}
                {totals.buckets.map((b) => (
                  <Table.Tr key={b.taxRate}>
                    <Table.Td fw={700}>
                      {taxBucketLabel({ ...b, categoryName: null }, tr)}
                    </Table.Td>
                    <Table.Td />
                    <Table.Td c="dimmed" className="tabular-nums" ta="right">
                      {totals.buckets.length > 1 ? (
                        <MoneyText value={b.taxableBase} />
                      ) : null}
                    </Table.Td>
                    <Table.Td fw={700} ta="right">
                      <MoneyText value={b.taxAmount} />
                    </Table.Td>
                    <Table.Td />
                  </Table.Tr>
                ))}
                <Table.Tr>
                  <Table.Td fw={700}>
                    {tr("common.totalAmountInclTax")}
                  </Table.Td>
                  <Table.Td />
                  <Table.Td />
                  <Table.Td fw={700} ta="right">
                    <MoneyText value={totals.totalAmountInclTax} />
                  </Table.Td>
                  <Table.Td />
                </Table.Tr>
              </Table.Tfoot>
            )}
          </Table>
        </Table.ScrollContainer>
      </Paper>

      <AppTabs onChange={setTab} value={tab}>
        <Tabs.List>
          <Tabs.Tab value="overview">{tr("common.overview")}</Tabs.Tab>
          <Tabs.Tab value="pdf">PDF</Tabs.Tab>
          {portalShare && (
            <Tabs.Tab value="portal">
              {tr("settings.portal.portalSharing")}
            </Tabs.Tab>
          )}
          <Tabs.Tab value="dispatch">{tr("dispatch.tab")}</Tabs.Tab>
          <Tabs.Tab value="history">{tr("common.history")}</Tabs.Tab>
        </Tabs.List>

        <Tabs.Panel pt="md" value="overview">
          <Stack gap="md">
            <div>
              <Text c="dimmed" mb={4} size="xs">
                {tr("common.notes")}
              </Text>
              <Text size="sm" style={{ whiteSpace: "pre-wrap" }}>
                {note.notes || "—"}
              </Text>
            </div>
          </Stack>
        </Tabs.Panel>

        {/* keepMounted={false}: 未表示タブの iframe は読み込まない。 */}
        <Tabs.Panel keepMounted={false} pt="md" value="pdf">
          <PdfAttachmentPanel
            downloadHref={pdfUrl("&download=1")}
            emptyAction={
              note.status === "DRAFT" ? (
                <PrimaryButton
                  leftSection={<IconCheck size={14} />}
                  onClick={() => setIssueOpen(true)}
                >
                  {tr("common.issue")}
                </PrimaryButton>
              ) : undefined
            }
            emptyMessage={tr("common.thePdfBecomesAvailableOnceIt")}
            file={pdfFile}
            filename={pdfFilename}
            onRegenerate={regenerate}
            previewSrc={canViewPdf ? pdfUrl(`&v=${pdfNonce}`) : undefined}
          />
        </Tabs.Panel>

        {portalShare && (
          <Tabs.Panel pt="md" value="portal">
            <PortalShareCard {...portalShare} />
          </Tabs.Panel>
        )}

        <Tabs.Panel pt="md" value="dispatch">
          <DocumentDispatchPanel
            number={note.deliveryNumber}
            type="delivery_notes"
          />
        </Tabs.Panel>

        <Tabs.Panel pt="md" value="history">
          <HistoryPanel entries={auditEntries} />
        </Tabs.Panel>
      </AppTabs>

      <ModalShell
        confirmColor="blue"
        confirmDisabled={issueDispatch.blockIssue}
        confirmLabel={tr("common.issue")}
        loading={isPending}
        onClose={() => setIssueOpen(false)}
        onConfirm={() => {
          setIssueOpen(false);
          run(
            () => issueDeliveryNote(note.deliveryNumber),
            tr("common.issued"),
            tr("shipping.deliveryNotes.issuedBody", {
              number: docNo(note.deliveryNumber),
            }),
            () =>
              runDispatchAfterIssue(
                "delivery_notes",
                note.deliveryNumber,
                issueDispatch,
                tr,
              ),
          );
        }}
        opened={issueOpen}
        size="sm"
        title={tr("common.confirmIssue")}
      >
        <Stack gap="sm">
          <Text size="sm">
            {tr("shipping.deliveryNotes.confirmIssueBody", {
              number: docNo(note.deliveryNumber),
            })}
          </Text>
          <DispatchSection
            number={note.deliveryNumber}
            onChange={setIssueDispatch}
            opened={issueOpen}
            type="delivery_notes"
          />
        </Stack>
      </ModalShell>
      <ConfirmModal
        confirmColor="blue"
        confirmLabel={tr("shipping.deliveryNotes.markAsDelivered")}
        loading={isPending}
        message={tr("shipping.deliveryNotes.confirmDeliveredBody", {
          number: docNo(note.deliveryNumber),
        })}
        onClose={() => setDeliverOpen(false)}
        onConfirm={() =>
          run(
            () => markDelivered(note.deliveryNumber),
            tr("shipping.deliveryNotes.markedAsDelivered"),
            tr("shipping.deliveryNotes.deliveredBody", {
              number: docNo(note.deliveryNumber),
            }),
          )
        }
        opened={deliverOpen}
        title={tr("shipping.deliveryNotes.confirmDelivery")}
      />
    </DetailShell>
  );
}
