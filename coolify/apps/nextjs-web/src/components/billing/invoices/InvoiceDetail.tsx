"use client";

/**
 * InvoiceDetail — 請求書 詳細 (BI13, design.md §8.2).
 *
 * SummaryGrid（番号 / 顧客+支店 / 請求期間 / 小計 / 消費税 / 合計 / 支払期限 /
 * 発行日 / 会計連携日時）+ 明細テーブル（摘要 / 数量 / 単価 / 金額 / 由来
 * DOR・DRN リンク）+ 手続き状況（ProcedurePanel — 下書き→発行→送付→入金、
 * 出荷書・納品書 ← / 会計連携 →）+ Tabs: 概要 / 履歴。
 *
 * Actions: PDF（/api/pdf/invoice?id=INV-…）/ 発行（DRAFT → ISSUED）/
 * 送付済み（ISSUED → SENT）/ 入金済み（SENT → PAID）/
 * 会計連携CSV（/api/export/accounting?invoice=INV-… ダウンロード）。
 */

import {
  Anchor,
  Group,
  Paper,
  Stack,
  Table,
  Tabs,
  Text,
  Textarea,
  Title,
} from "@mantine/core";
import { notifications } from "@mantine/notifications";
import {
  IconArrowBackUp,
  IconCash,
  IconCheck,
  IconDownload,
  IconFileSpreadsheet,
  IconSend,
} from "@tabler/icons-react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useState, useTransition } from "react";
import {
  approveInvoiceApproval,
  issueInvoice,
  markPaid,
  markSent,
  rejectInvoiceApproval,
  reverseAccountingDocument,
} from "@/app/(dashboard)/billing/invoices/actions";
import { saveInvoiceCharges } from "@/app/(dashboard)/billing/invoices/charge-actions";
import {
  ApprovalTrailList,
  countTrailRecords,
} from "@/components/approvals/ApprovalTrailList";
import {
  type ChargeItemChoice,
  ChargesPanel,
} from "@/components/charges/ChargesPanel";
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
import { MemoPanel } from "@/components/ui/MemoPanel";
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
import type { AccountingDocumentSummary } from "@/lib/accounting-documents";
import type { ApprovalActionState, ApprovalTrailEntry } from "@/lib/approvals";
import { docNo } from "@/lib/doc-number";
import type { MemoView } from "@/lib/document-memos";
import { downloadFile } from "@/lib/download";
import type { PortalShareProps } from "@/lib/portal-share";
import type { ActionResult } from "@/lib/server-action";
import { InvoiceApprovalCard } from "./InvoiceApprovalCard";
import {
  canIssue,
  canMarkPaid,
  canMarkSent,
  type Invoice,
  resolveTaxBuckets,
  taxBucketLabel,
} from "./model";

const BASE_PATH = "/billing/invoices";

export function InvoiceDetail({
  portalShare = null,
  invoice,
  approval,
  approvalTrail,
  pdfMeta,
  auditEntries,
  memos,
  chargeItems,
  canEditCharges,
  accountingDocument,
  accountingHistory,
}: {
  invoice: Invoice;
  /**
   * 発行前承認 / 入金前承認の状態（invoice.status から見ているほうを渡す）。
   * どちらの関門にも当たらない状態（ISSUED / PAID）では null。
   */
  approval: ApprovalActionState | null;
  approvalTrail: ApprovalTrailEntry[];
  /** 保管済み PDF のメタ（SeaweedFS 由来。未生成なら null）。 */
  pdfMeta: PdfFileMeta | null;
  /** 操作履歴（audit_logs 由来、履歴タブ）。 */
  auditEntries: AuditEntry[];
  /** 社内メモ（document_memos 由来、メモタブ）。 */
  memos: MemoView[];
  /** 追加費用の選択肢（料金項目、有効な行だけ）。 */
  chargeItems: ChargeItemChoice[];
  /** 追加費用を編集できるか（invoice:UPDATE を持ち、かつ下書きのとき）。 */
  canEditCharges: boolean;
  /** いま有効な転記（POSTED・反対仕訳ではない）。無ければ null。 */
  accountingDocument: AccountingDocumentSummary | null;
  /** その請求書に紐づく全会計文書（元・反対仕訳・訂正後）。新しい順。 */
  accountingHistory: AccountingDocumentSummary[];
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
  const [sentOpen, setSentOpen] = useState(false);
  const [paidOpen, setPaidOpen] = useState(false);
  // 反対仕訳 — 対象の会計文書番号（null = モーダルを閉じている）。
  const [reverseTarget, setReverseTarget] = useState<string | null>(null);
  const [reverseReason, setReverseReason] = useState("");

  // 税率ごとの区分記載。税区分マスタ以前の請求書はヘッダから 1 本合成されるので、
  // 画面の形は移行の前後で変わらない。
  const taxBuckets = resolveTaxBuckets(invoice);

  // PDF は発行後のみ閲覧できる（ルート側も 403 で拒否する）。
  const canViewPdf = invoice.status !== "DRAFT";
  const pdfFilename = `${docNo(invoice.invoiceNumber)}.pdf`;
  const [pdfFile, setPdfFile] = useState<PdfFileMeta | null>(pdfMeta);
  // 再生成でプレビューの iframe を貼り替えるためのキャッシュバスター。
  const [pdfNonce, setPdfNonce] = useState(0);

  const pdfUrl = (extra = "") =>
    `/api/pdf/invoice?id=${encodeURIComponent(invoice.id)}${extra}`;

  // ── 手続き状況（下書き → 発行 → 送付 → 入金）───────────────────────────
  // 現在段は「次にやること」を指す — 発行済みなら発行は済んでいて、
  // 待っているのは送付（2）。
  const stages = procedureStages(
    [
      {
        key: "draft",
        label: tr("common.draft"),
        description: fmt.date(invoice.createdAt),
      },
      {
        key: "issued",
        label: tr("common.issue"),
        description: invoice.issuedAt
          ? fmt.date(invoice.issuedAt)
          : tr("billing.invoices.issueThePdf"),
      },
      {
        key: "sent",
        label: tr("billing.invoices.send"),
        description: invoice.sentAt
          ? fmt.date(invoice.sentAt)
          : tr("billing.invoices.sendToTheCustomer"),
      },
      {
        key: "paid",
        label: tr("billing.invoices.payment"),
        description: invoice.dueDate
          ? `${tr("billing.invoices.paymentDue")} ${fmt.date(invoice.dueDate)}`
          : tr("billing.invoices.confirmPayment"),
      },
    ],
    invoice.status === "DRAFT"
      ? 0
      : invoice.status === "ISSUED"
        ? 2
        : invoice.status === "SENT"
          ? 3
          : 4,
  );

  // 上流 = 明細の由来（出荷書 / 納品書）。1 請求書は複数の出荷を束ねるので
  // 明細から重複を除いて集める。
  const uniq = (xs: (string | null)[]) => [
    ...new Set(xs.filter((x): x is string => !!x)),
  ];
  const orderNumbers = uniq(invoice.items.map((it) => it.deliveryOrderNumber));
  const noteNumbers = uniq(invoice.items.map((it) => it.deliveryNoteNumber));
  const sourceGroups: HandoffGroup[] = [
    {
      key: "delivery-orders",
      title: tr("common.deliveryOrder"),
      summary:
        orderNumbers.length > 0
          ? tr("common.countItems", { count: orderNumbers.length })
          : null,
      items: orderNumbers.map((n) => ({
        key: n,
        label: docNo(n),
        href: `/shipping/delivery-orders/${n}`,
      })),
      emptyNote: tr("billing.invoices.handEnteredLinesOnly"),
    },
    {
      key: "delivery-notes",
      title: tr("common.deliveryNote"),
      summary:
        noteNumbers.length > 0
          ? tr("common.countItems", { count: noteNumbers.length })
          : null,
      items: noteNumbers.map((n) => ({
        key: n,
        label: docNo(n),
        href: `/shipping/delivery-notes/${n}`,
      })),
      emptyNote: tr("billing.invoices.shipmentWithNoDeliveryNoteIssued"),
    },
  ];

  // 下流 = 会計連携（会計文書の転記）。書類ではないが請求書の最後の
  // 一歩なので、済/未 が判るようにここへ出す。**転記済み** = いま有効な
  // 会計文書（accountingDocument）がある状態 — invoice.accountingExportedAt
  // は「かつて転記した事実」の複写にすぎず、反対仕訳のあとも残るので、
  // 「今転記済みか」の判定には使わない。
  const handoffGroups: HandoffGroup[] = [
    {
      key: "accounting",
      title: tr("billing.invoices.accountingExport"),
      items: accountingDocument
        ? [
            {
              key: "accounting",
              label: docNo(accountingDocument.documentNumber),
              done: true,
              note: tr("billing.invoices.exportedAtLabel", {
                dateTime: fmt.dateTime(accountingDocument.postedAt),
              }),
            },
          ]
        : [],
      emptyNote:
        accountingHistory.length > 0
          ? tr("billing.accountingDocuments.needsRepost")
          : tr("billing.invoices.notExportedAfterIssue"),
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

  const run = <T,>(
    action: () => Promise<ActionResult<T>>,
    successTitle: string,
    successMessage: string,
  ) => {
    startTransition(async () => {
      const result = await action();
      if (result.ok) {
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

  /**
   * 発行 / 入金の実行 — **依頼を作れたのは成功**で、通常の完了とは別の文言
   * を出す（`{ requested: true }`）。ここで分けないと、承認を依頼しただけ
   * なのに「発行しました」と誤って伝わる。
   */
  const runIssueOrPaid = (
    action: () => Promise<ActionResult<{ requested: boolean }>>,
    doneTitle: string,
    doneMessage: string,
    requestedTitle: string,
    afterDone?: () => Promise<void>,
  ) => {
    startTransition(async () => {
      const result = await action();
      if (result.ok) {
        // 発行が通ったら（承認依頼になったときは除く）選んだ送付を行う。
        if (!result.data.requested && afterDone) await afterDone();
        notifications.show({
          title: result.data.requested ? requestedTitle : doneTitle,
          message: result.data.requested
            ? tr("billing.invoiceDetail.approvalRequestedMessage", {
                invoiceNumber: docNo(invoice.invoiceNumber),
              })
            : doneMessage,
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

  const confirmReverse = () => {
    if (!reverseTarget || !reverseReason.trim()) return;
    startTransition(async () => {
      const result = await reverseAccountingDocument(
        reverseTarget,
        reverseReason,
      );
      if (result.ok) {
        notifications.show({
          title: tr("billing.accountingDocuments.reversed"),
          message: docNo(result.data.documentNumber),
          color: "green",
        });
        setReverseTarget(null);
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
            ...(canIssue(invoice)
              ? [
                  {
                    label: tr("common.issue"),
                    icon: <IconCheck size={14} />,
                    onClick: () => setIssueOpen(true),
                  },
                ]
              : []),
            ...(canMarkSent(invoice)
              ? [
                  {
                    label: tr("billing.invoices.markAsSent"),
                    icon: <IconSend size={14} />,
                    onClick: () => setSentOpen(true),
                  },
                ]
              : []),
            ...(canMarkPaid(invoice)
              ? [
                  {
                    label: tr("billing.invoices.markAsPaid"),
                    icon: <IconCash size={14} />,
                    onClick: () => setPaidOpen(true),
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
                      void downloadFile(pdfUrl("&download=1"), pdfFilename),
                  },
                ]
              : []),
            // 会計連携 CSV は発行後のみ（下書きはルートも 409）。**転記済みの
            // 文書は再計算しない** — 再ダウンロードは同じ文書を描き直すだけ
            // なので、force=1 のような上書き用パラメータは持たない
            // （前は force=1 が「同じ請求書番号のまま中身を書き換える」穴だった）。
            ...(invoice.status !== "DRAFT"
              ? [
                  {
                    label: accountingDocument
                      ? tr("billing.accountingDocuments.redownloadCsv")
                      : tr("billing.accountingDocuments.downloadCsv"),
                    icon: <IconFileSpreadsheet size={14} />,
                    divider: true,
                    // 実アンカーで別タブへ（PWA でもアプリ内ブラウザで開く）。
                    href: `/api/export/accounting?invoice=${invoice.invoiceNumber}`,
                  },
                ]
              : []),
            // 反対仕訳 — 有効な転記があるときだけ出す（無ければ打ち消す
            // 対象そのものが無い）。
            ...(accountingDocument
              ? [
                  {
                    label: tr("billing.accountingDocuments.createReversal"),
                    icon: <IconArrowBackUp size={14} />,
                    onClick: () => {
                      setReverseReason("");
                      setReverseTarget(accountingDocument.documentNumber);
                    },
                  },
                ]
              : []),
          ]}
          pdf={canViewPdf ? { href: pdfUrl() } : undefined}
        />
      }
      breadcrumbs={[
        tr("common.billing"),
        { label: tr("common.invoice"), href: BASE_PATH },
        tr("common.detail"),
      ]}
      company={invoice.invoiceNumber}
      createdAt={fmt.dateTime(invoice.createdAt)}
      status={<StatusBadge entity="Invoice" status={invoice.status} />}
      title={docNo(invoice.invoiceNumber)}
      updatedAt={fmt.dateTime(invoice.updatedAt)}
    >
      {/* ヘッダー直下 = ActionCard の定位置（design.md §8.2）。
          発行前 / 入金前どちらの承認にも当たらなければ何も描かない。 */}
      <InvoiceApprovalCard
        canAct={approval?.canAct ?? false}
        invoice={invoice}
        onApprove={approveInvoiceApproval}
        onReject={rejectInvoiceApproval}
      />

      <DispatchActionCard
        number={invoice.invoiceNumber}
        onOpen={() => setTab("dispatch")}
        type="invoices"
      />
      <SummaryGrid>
        <FieldValue
          label={tr("common.invoiceNumber")}
          value={<DocNumber>{invoice.invoiceNumber}</DocNumber>}
        />
        {invoice.legacyNumber && (
          <FieldValue
            label={tr("common.legacyNumber")}
            value={<DocNumber>{invoice.legacyNumber}</DocNumber>}
          />
        )}
        <FieldValue
          label={tr("common.customer")}
          value={
            invoice.customerBranchName
              ? `${invoice.customerName} / ${invoice.customerBranchName}`
              : invoice.customerName
          }
        />
        <FieldValue
          label={tr("common.salesRep")}
          value={invoice.salesRepName}
        />
        <FieldValue
          label={tr("common.createdBy")}
          value={invoice.createdByName}
        />
        <FieldValue
          label={tr("common.billingPeriod")}
          value={`${fmt.date(invoice.billingPeriodFrom)} 〜 ${fmt.date(invoice.billingPeriodTo)}`}
        />
        <FieldValue
          label={tr("common.subtotal")}
          value={<MoneyText ta="left" value={invoice.subtotal} />}
        />
        {/* 税率ごとに 1 行（適格請求書の区分記載）。単一税率なら従来どおり 1 行。 */}
        {taxBuckets.map((b) => (
          <FieldValue
            key={b.taxRate}
            label={taxBucketLabel(b, tr)}
            value={<MoneyText ta="left" value={b.taxAmount} />}
          />
        ))}
        <FieldValue
          label={tr("common.totalAmountInclTax")}
          value={<MoneyText ta="left" value={invoice.totalAmount} />}
        />
        <FieldValue
          label={tr("billing.invoices.paymentDue")}
          value={fmt.date(invoice.dueDate)}
        />
        <FieldValue
          label={tr("common.issueDate")}
          value={fmt.date(invoice.issuedAt)}
        />
        <FieldValue
          label={tr("billing.invoices.accountingExportedAt")}
          value={
            invoice.accountingExportedAt
              ? fmt.dateTime(invoice.accountingExportedAt)
              : tr("billing.invoices.notExported")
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
          {tr("common.lineItemsWithCount", { count: invoice.items.length })}
        </Title>
        <Table.ScrollContainer minWidth={640}>
          <Table highlightOnHover>
            <Table.Thead>
              <Table.Tr>
                <Table.Th>{tr("billing.invoices.summary")}</Table.Th>
                <Table.Th ta="right">{tr("common.quantity")}</Table.Th>
                <Table.Th ta="right">{tr("common.unitPrice")}</Table.Th>
                <Table.Th ta="right">{tr("common.amount")}</Table.Th>
                <Table.Th>{tr("billing.invoices.origin")}</Table.Th>
              </Table.Tr>
            </Table.Thead>
            <Table.Tbody>
              {invoice.items.map((it) => (
                <Table.Tr key={it.id}>
                  <Table.Td>{it.description}</Table.Td>
                  <Table.Td className="tabular-nums" ta="right">
                    {it.quantity}
                  </Table.Td>
                  <Table.Td ta="right">
                    <MoneyText value={it.unitPrice} />
                  </Table.Td>
                  <Table.Td ta="right">
                    <MoneyText value={it.amount} />
                  </Table.Td>
                  <Table.Td>
                    <Group gap="xs" wrap="wrap">
                      {it.deliveryOrderNumber && (
                        <Anchor
                          onClick={() =>
                            router.push(
                              `/shipping/delivery-orders/${it.deliveryOrderNumber}`,
                            )
                          }
                          size="sm"
                        >
                          <DocNumber c="blue">
                            {it.deliveryOrderNumber}
                          </DocNumber>
                        </Anchor>
                      )}
                      {it.deliveryNoteNumber && (
                        <Anchor
                          onClick={() =>
                            router.push(
                              `/shipping/delivery-notes/${it.deliveryNoteNumber}`,
                            )
                          }
                          size="sm"
                        >
                          <DocNumber c="blue">
                            {it.deliveryNoteNumber}
                          </DocNumber>
                        </Anchor>
                      )}
                      {!it.deliveryOrderNumber && !it.deliveryNoteNumber && (
                        <Text c="dimmed" size="sm">
                          —
                        </Text>
                      )}
                    </Group>
                  </Table.Td>
                </Table.Tr>
              ))}
            </Table.Tbody>
            <Table.Tfoot>
              <Table.Tr>
                <Table.Td fw={700}>{tr("common.subtotal")}</Table.Td>
                <Table.Td className="tabular-nums" fw={700} ta="right">
                  {invoice.totalQuantity}
                </Table.Td>
                <Table.Td />
                <Table.Td fw={700} ta="right">
                  <MoneyText value={invoice.subtotal} />
                </Table.Td>
                <Table.Td />
              </Table.Tr>
              {/* 税率ごとに「対象額」と「税額」を並べる（区分記載）。
                  単一税率のときは対象額 = 小計なので、従来と同じ 1 行に見える。 */}
              {taxBuckets.map((b) => (
                <Table.Tr key={b.taxRate}>
                  <Table.Td fw={700}>{taxBucketLabel(b, tr)}</Table.Td>
                  <Table.Td />
                  <Table.Td c="dimmed" className="tabular-nums" ta="right">
                    {taxBuckets.length > 1 ? (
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
                <Table.Td fw={700}>{tr("common.totalAmountInclTax")}</Table.Td>
                <Table.Td />
                <Table.Td />
                <Table.Td fw={700} ta="right">
                  <MoneyText value={invoice.totalAmount} />
                </Table.Td>
                <Table.Td />
              </Table.Tr>
            </Table.Tfoot>
          </Table>
        </Table.ScrollContainer>
      </Paper>

      {/* 会計文書履歴 — 転記・反対仕訳した会計文書（元・反対仕訳・訂正後の
          複数本があり得る）。**ProcedurePanel には乗せない** — 入出庫伝票と
          同じ理由（作られた時点で完結していて、進む先が無い）。 */}
      {accountingHistory.length > 0 && (
        <Paper p="md" radius="md" withBorder>
          <Title mb="sm" order={5}>
            {tr("billing.accountingDocuments.documentHistory")}
          </Title>
          <Table.ScrollContainer minWidth={520}>
            <Table highlightOnHover>
              <Table.Thead>
                <Table.Tr>
                  <Table.Th>
                    {tr("billing.accountingDocuments.documentNumber")}
                  </Table.Th>
                  <Table.Th>{tr("common.status")}</Table.Th>
                  <Table.Th>
                    {tr("billing.accountingDocuments.postedAtLabel")}
                  </Table.Th>
                  <Table.Th ta="right">{tr("common.totalAmount")}</Table.Th>
                  <Table.Th>{tr("common.notes")}</Table.Th>
                </Table.Tr>
              </Table.Thead>
              <Table.Tbody>
                {accountingHistory.map((doc) => (
                  <Table.Tr key={doc.documentNumber}>
                    <Table.Td>
                      <DocNumber>{doc.documentNumber}</DocNumber>
                    </Table.Td>
                    <Table.Td>
                      <StatusBadge
                        entity="AccountingDocument"
                        status={doc.status}
                      />
                    </Table.Td>
                    <Table.Td className="tabular-nums">
                      {fmt.dateTime(doc.postedAt)}
                    </Table.Td>
                    <Table.Td className="tabular-nums" ta="right">
                      <MoneyText value={doc.totalDebit} />
                    </Table.Td>
                    <Table.Td>
                      <Text c="dimmed" size="sm">
                        {doc.isReversal
                          ? tr("billing.accountingDocuments.createReversal")
                          : ""}
                        {doc.reverseReason ? ` ${doc.reverseReason}` : ""}
                      </Text>
                    </Table.Td>
                  </Table.Tr>
                ))}
              </Table.Tbody>
            </Table>
          </Table.ScrollContainer>
        </Paper>
      )}

      <AppTabs onChange={setTab} value={tab}>
        <Tabs.List>
          <Tabs.Tab value="overview">{tr("common.overview")}</Tabs.Tab>
          <Tabs.Tab value="pdf">PDF</Tabs.Tab>
          {countTrailRecords(approvalTrail) > 0 && (
            <Tabs.Tab value="approval">{tr("common.approve")}</Tabs.Tab>
          )}
          <Tabs.Tab value="memo">{tr("common.memo")}</Tabs.Tab>
          {portalShare && (
            <Tabs.Tab value="portal">
              {tr("settings.portal.portalSharing")}
            </Tabs.Tab>
          )}
          <Tabs.Tab value="dispatch">{tr("dispatch.tab")}</Tabs.Tab>
          <Tabs.Tab value="history">{tr("common.history")}</Tabs.Tab>
        </Tabs.List>

        <Tabs.Panel pt="md" value="approval">
          <ApprovalTrailList trail={approvalTrail} />
        </Tabs.Panel>

        <Tabs.Panel pt="md" value="overview">
          <Stack gap="md">
            {/* 追加費用（料金項目からだけ選べる）。**下書きのうちだけ**編集できる
                — 発行後は締日処理・手動請求と同じ「金額を凍結したら根拠も
                凍結する」規約を守る（§9）。 */}
            {invoice.status === "DRAFT" && (
              <ChargesPanel
                canEdit={canEditCharges}
                description={tr("billing.invoices.chargesHelp")}
                items={chargeItems}
                onSave={(rows) =>
                  saveInvoiceCharges(invoice.invoiceNumber, rows)
                }
                rows={invoice.items
                  .filter((it) => it.isManualCharge)
                  .map((it) => ({
                    id: it.id,
                    chargeItemId: it.chargeItemId as number,
                    chargeItemLabel: it.chargeItemLabel ?? "",
                    // 保存時の摘要は「マスタの名称（自由記入の備考）」の形で
                    // 焼き込む（charge-actions.ts）。編集モーダルに戻すため
                    // 同じ形から備考だけを取り出す — マスタの名称を変えていな
                    // ければ復元できる（変えていたら備考は空で出る）。
                    description: (() => {
                      if (!it.chargeItemLabel) return "";
                      const prefix = `${it.chargeItemLabel}（`;
                      return it.description.startsWith(prefix) &&
                        it.description.endsWith("）")
                        ? it.description.slice(prefix.length, -1)
                        : "";
                    })(),
                    quantity: it.quantity,
                    unitPrice: it.unitPrice,
                    amount: it.amount,
                  }))}
                title={tr("charges.title")}
              />
            )}
            <div>
              <Text c="dimmed" mb={4} size="xs">
                {tr("billing.invoices.sentAt")}
              </Text>
              <Text size="sm">{fmt.dateTime(invoice.sentAt)}</Text>
            </div>
            <div>
              <Text c="dimmed" mb={4} size="xs">
                {tr("common.notes")}
              </Text>
              <Text size="sm" style={{ whiteSpace: "pre-wrap" }}>
                {invoice.notes || "—"}
              </Text>
            </div>
          </Stack>
        </Tabs.Panel>

        {/* keepMounted={false}: 未表示タブの iframe は読み込まない。 */}
        <Tabs.Panel keepMounted={false} pt="md" value="pdf">
          <PdfAttachmentPanel
            downloadHref={pdfUrl("&download=1")}
            emptyAction={
              canIssue(invoice) ? (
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

        {/* keepMounted={false}: エディタ（prosemirror）はタブを開くまで読み込まない。 */}
        <Tabs.Panel keepMounted={false} pt="md" value="memo">
          <MemoPanel
            memos={memos}
            mode="memo"
            ownerId={invoice.invoiceNumber}
            ownerType="invoices"
          />
        </Tabs.Panel>

        {portalShare && (
          <Tabs.Panel pt="md" value="portal">
            <PortalShareCard {...portalShare} />
          </Tabs.Panel>
        )}

        <Tabs.Panel pt="md" value="dispatch">
          <DocumentDispatchPanel
            number={invoice.invoiceNumber}
            type="invoices"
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
          runIssueOrPaid(
            () => issueInvoice(invoice.invoiceNumber),
            tr("common.issued"),
            tr("billing.invoiceDetail.issuedWithNumber", {
              invoiceNumber: docNo(invoice.invoiceNumber),
            }),
            tr("billing.invoicesActions.approvalRequested"),
            () =>
              runDispatchAfterIssue(
                "invoices",
                invoice.invoiceNumber,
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
            {tr("billing.invoiceDetail.confirmIssueMessage", {
              invoiceNumber: docNo(invoice.invoiceNumber),
            })}
          </Text>
          <DispatchSection
            number={invoice.invoiceNumber}
            onChange={setIssueDispatch}
            opened={issueOpen}
            type="invoices"
          />
        </Stack>
      </ModalShell>
      <ConfirmModal
        confirmColor="blue"
        confirmLabel={tr("billing.invoices.markAsSent")}
        loading={isPending}
        message={tr("billing.invoiceDetail.confirmMarkSentMessage", {
          invoiceNumber: docNo(invoice.invoiceNumber),
        })}
        onClose={() => setSentOpen(false)}
        onConfirm={() =>
          run(
            () => markSent(invoice.invoiceNumber),
            tr("billing.invoices.markedAsSent"),
            tr("billing.invoiceDetail.markedSentWithNumber", {
              invoiceNumber: docNo(invoice.invoiceNumber),
            }),
          )
        }
        opened={sentOpen}
        title={tr("billing.invoices.confirmSending")}
      />
      <ConfirmModal
        confirmColor="blue"
        confirmLabel={tr("billing.invoices.markAsPaid")}
        loading={isPending}
        message={tr("billing.invoiceDetail.confirmMarkPaidMessage", {
          invoiceNumber: docNo(invoice.invoiceNumber),
        })}
        onClose={() => setPaidOpen(false)}
        onConfirm={() =>
          runIssueOrPaid(
            () => markPaid(invoice.invoiceNumber),
            tr("billing.invoices.markedAsPaid"),
            tr("billing.invoiceDetail.markedPaidWithNumber", {
              invoiceNumber: docNo(invoice.invoiceNumber),
            }),
            tr("billing.invoicesActions.paymentApprovalRequested"),
          )
        }
        opened={paidOpen}
        title={tr("billing.invoices.confirmPayment")}
      />

      <ModalShell
        confirmColor="red"
        confirmDisabled={!reverseReason.trim()}
        confirmLabel={tr("billing.accountingDocuments.createReversal")}
        loading={isPending}
        onClose={() => setReverseTarget(null)}
        onConfirm={confirmReverse}
        opened={reverseTarget != null}
        title={tr("billing.accountingDocuments.confirmReverseTitle")}
      >
        <Text mb="sm" size="sm">
          {tr("billing.accountingDocuments.confirmReverseMessage")}
        </Text>
        <Textarea
          autosize
          label={tr("billing.accountingDocuments.reverseReasonLabel")}
          minRows={3}
          onChange={(e) => setReverseReason(e.currentTarget.value)}
          value={reverseReason}
          withAsterisk
        />
      </ModalShell>
    </DetailShell>
  );
}
