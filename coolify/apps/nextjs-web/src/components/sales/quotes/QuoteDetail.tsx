"use client";

/**
 * QuoteDetail — 見積書 詳細 (design.md §8.2).
 *
 * Summary grid + 手続き状況 (ProcedurePanel — 下書き→発行→受諾、価格表 ← /
 * 注文請書 →) + tabs: 明細 (価格表 tier-resolved lines + 値引き + 適用価格表) /
 * PDF (発行時に保存された PDF のメタ + インライン A4 プレビュー) / 関連 (価格試算・
 * 価格表 back-links) / 履歴. 発行 (DRAFT → ISSUED) generates the PDF via the
 * Gotenberg route and stores it in SeaweedFS; the PDF tab streams that stored
 * copy. Backed by sales.quotes via the server page; 発行 persists through the
 * issueQuote Server Action.
 */

import { Anchor, Badge, Stack, Table, Tabs, Text } from "@mantine/core";
import { modals } from "@mantine/modals";
import { notifications } from "@mantine/notifications";
import {
  IconCopy,
  IconDownload,
  IconMail,
  IconRuler2,
  IconSend,
} from "@tabler/icons-react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useState } from "react";
import {
  emailQuote,
  issueQuote,
  previewQuoteMail,
} from "@/app/(dashboard)/sales/quotes/actions";
import { taxBucketLabel } from "@/components/billing/invoices/model";
import { useFormat } from "@/components/layout/PreferencesProvider";
import { DesignRequestLinks } from "@/components/sales/design-requests/DesignRequestLinks";
import type { DesignRequestLink } from "@/components/sales/design-requests/model";
import type { AcceptanceLink } from "@/components/sales/order-acceptances/model";
import { PortalShareCard } from "@/components/settings/portal/PortalShareCard";
import { AppTabs } from "@/components/ui/AppTabs";
import { PrimaryButton } from "@/components/ui/buttons";
import { DocNumber } from "@/components/ui/DocNumber";
import { FieldValue } from "@/components/ui/FieldValue";
import { HistoryPanel } from "@/components/ui/HistoryPanel";
import { MemoPanel } from "@/components/ui/MemoPanel";
import { MoneyText } from "@/components/ui/MoneyText";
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
import type { MemoView } from "@/lib/document-memos";
import { downloadFile } from "@/lib/download";
import { ORDER_TYPE_LABEL } from "@/lib/mock";
import type { PortalShareProps } from "@/lib/portal-share";
import { statusLabel } from "@/lib/status-map";
import { entrySummary, type PriceListEntry } from "../price-lists/model";
import { IssueQuoteModal } from "./IssueQuoteModal";
import {
  findPriceTierRefIn,
  isEditable,
  orderTypeLabel,
  type Quote,
  quoteDisplayStatus,
  quoteTotals,
} from "./model";

const BASE_PATH = "/sales/quotes";

export function QuoteDetail({
  portalShare = null,
  quote,
  pdfMeta,
  relatedEntries,
  auditEntries,
  memos,
  designRequests = [],
  acceptances = [],
}: {
  quote: Quote;
  /** この見積に紐づく設計依頼（§10 — 関連タブの逆リンク）。 */
  designRequests?: DesignRequestLink[];
  /** 保管済み PDF のメタ（SeaweedFS 由来。未生成なら null）。 */
  pdfMeta: PdfFileMeta | null;
  /** この見積の明細 tier が属する価格表エントリ（関連タブ・適用価格表）。 */
  relatedEntries: PriceListEntry[];
  /** 操作履歴（audit_logs 由来、履歴タブ）。 */
  auditEntries: AuditEntry[];
  /** 社内メモ（document_memos 由来、メモタブ）。 */
  memos: MemoView[];
  /** この見積から起きた注文請書（手続き状況の「次の書類へ」）。 */
  acceptances?: AcceptanceLink[];
  /** ポータル共有（取引先ポータルの書類リンク）。出せないときは null。 */
  portalShare?: PortalShareProps | null;
}) {
  const tr = useTranslations();
  const fmt = useFormat();
  const router = useRouter();
  // アクティブタブを ?tab= に保持（URL 共有でタブまで再現）
  const [tab, setTab] = useTabParam("items");
  const totals = quoteTotals(quote);

  const status = quote.status;
  // 発行済み × 有効期限超過は保存しない派生状態（都度判定 — KioskCardsTable の
  // resolveCardValidity と同じ約束。1 回だけ computed）。
  const displayStatus = quoteDisplayStatus(quote);
  const isExpired = displayStatus === "EXPIRED";
  // PDF は発行後のみ閲覧できる（ルート側も 403 で拒否する）。
  const canViewPdf = status !== "DRAFT";
  const pdfFilename = `${docNo(quote.quoteNumber)}.pdf`;
  const [pdfFile, setPdfFile] = useState<PdfFileMeta | null>(pdfMeta);
  const [issueOpen, setIssueOpen] = useState(false);
  // Bumped on 再生成 so the preview iframe reloads the regenerated PDF.
  const [pdfNonce, setPdfNonce] = useState(0);

  const pdfUrl = (extra = "") =>
    `/api/pdf/quote?id=${encodeURIComponent(quote.id)}${extra}`;

  // ── 手続き状況（下書き → 発行）───────────────────────────────────────────
  // 受諾したかどうかは注文請書側の状態から読む（下の handoffGroups の
  // 「次の書類へ」）。期限切れは段を増やさず色で示す
  // （_specs/design.md §9 の EXPIRED = orange）。
  // 発行したら段は全部済み（受諾は注文請書側の話）。期限切れは段を増やさず
  // 「発行」を橙で示す — 済んだ段にも色は効く。
  const stages = procedureStages(
    [
      {
        key: "draft",
        label: tr("common.draft"),
        description: fmt.date(quote.createdAt),
      },
      {
        key: "issued",
        label: tr("common.issue"),
        description: isExpired
          ? tr("sales.quoteDetail.expiredOn", {
              date: fmt.date(quote.validUntil),
            })
          : status === "DRAFT"
            ? tr("sales.quoteDetail.issuePdfDesc")
            : quote.validUntil
              ? tr("sales.quoteDetail.validUntilLabel", {
                  date: fmt.date(quote.validUntil),
                })
              : tr("common.issued2"),
        color: isExpired ? "orange" : undefined,
      },
    ],
    status === "DRAFT" ? 0 : 2,
  );

  // 上流 = 明細の単価を引いた価格表（見積書は価格表からしか値を持たない）。
  const sourceGroups: HandoffGroup[] | undefined =
    relatedEntries.length > 0
      ? [
          {
            key: "price-lists",
            title: tr("common.priceList"),
            summary: tr("common.itemsCount", { count: relatedEntries.length }),
            items: relatedEntries.map((e) => ({
              key: e.entryId,
              // 同じ顧客 × 再研磨品目に工具なし・工具ありが並び得るので、
              // 対象工具も書く（書かないと同じ見出しの行が 2 つ並ぶ）。
              label: e.toolName
                ? `${e.customerName} × ${e.productName}（${tr("sales.priceLists.targetTool")}: ${e.toolName}）`
                : `${e.customerName} × ${e.productName}`,
              href: `/sales/price-lists/${e.entryId}`,
              note: tr("sales.quotes.whereTheUnitPriceCameFrom"),
            })),
            emptyNote: "—",
          },
        ]
      : undefined;

  // 下流 = この見積から起きた注文請書（1 見積から複数回受注し得る）。
  const handoffGroups: HandoffGroup[] = [
    {
      key: "order-acceptances",
      title: tr("common.orderAcceptance"),
      summary:
        acceptances.length > 0
          ? tr("common.itemsCount", { count: acceptances.length })
          : null,
      items: acceptances.map((a) => ({
        key: a.number,
        label: docNo(a.number),
        href: `/sales/order-acceptances/${a.number}`,
        done: a.status === "COMPLETED" || a.status === "ARCHIVED",
        note:
          a.orderLineCount > 0
            ? tr("sales.quoteDetail.acceptanceNoteWithLines", {
                status: statusLabel("OrderAcceptanceIntake", a.status),
                count: a.orderLineCount,
              })
            : statusLabel("OrderAcceptanceIntake", a.status),
      })),
      emptyNote: tr("sales.quotes.noOrderYetTheOrderAcceptance"),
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

  // 「メールで送付」— 宛先を確かめてから送る（宛先は lib/quote-mail-core.ts）。
  const confirmEmail = async () => {
    const preview = await previewQuoteMail(quote.quoteNumber);
    if (!preview.ok) {
      notifications.show({
        title: tr("sales.issueQuoteModal.mailFailed"),
        message: preview.error,
        color: "orange",
      });
      return;
    }
    if ("reason" in preview.data) {
      notifications.show({
        title: tr("sales.issueQuoteModal.mailFailed"),
        message: preview.data.reason,
        color: "orange",
      });
      return;
    }
    const { email } = preview.data;
    modals.openConfirmModal({
      title: tr("sales.issueQuoteModal.resend"),
      children: (
        <Text size="sm">
          {tr("sales.issueQuoteModal.resendConfirm", {
            number: docNo(quote.quoteNumber),
            email,
          })}
        </Text>
      ),
      labels: {
        confirm: tr("sales.issueQuoteModal.resend"),
        cancel: tr("common.cancel"),
      },
      onConfirm: async () => {
        const r = await emailQuote(quote.quoteNumber);
        notifications.show(
          r.ok
            ? {
                title: tr("sales.issueQuoteModal.mailSentTitle"),
                message: tr("sales.issueQuoteModal.mailSent", {
                  email: r.data.to,
                }),
                color: "green",
              }
            : {
                title: tr("sales.issueQuoteModal.mailFailed"),
                message: r.error,
                color: "red",
              },
        );
      },
    });
  };

  return (
    <DetailShell
      actions={
        <ResourceActions
          menuItems={[
            ...(status === "DRAFT"
              ? [
                  {
                    label: tr("common.issue"),
                    icon: <IconSend size={14} />,
                    onClick: () => setIssueOpen(true),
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
            // 発行済み（期限内）の見積書を、保存済みの PDF を添付して送る。
            // 発行時に送れなかった・送らなかった分をあとから送るための口。
            ...(status === "ISSUED" && !isExpired
              ? [
                  {
                    label: tr("sales.issueQuoteModal.resend"),
                    icon: <IconMail size={14} />,
                    onClick: () => void confirmEmail(),
                  },
                ]
              : []),
            // §10 設計依頼は「唯一の次の一歩」ではなく任意の側枝なので、
            // NextStepCard ではなくメニュー項目に置く。
            {
              label: tr("common.raiseADesignRequest"),
              icon: <IconRuler2 size={14} />,
              disabled: isExpired,
              disabledReason: tr("sales.quotes.youCannotRaiseThisFromA"),
              onClick: () =>
                router.push(
                  `/production/design-requests/new?quote=${encodeURIComponent(quote.quoteNumber)}`,
                ),
            },
            {
              label: tr("common.duplicate"),
              icon: <IconCopy size={14} />,
              divider: true,
              onClick: () => router.push(`${BASE_PATH}/new?from=${quote.id}`),
            },
          ]}
          // 発行後は編集不可（直したくなったら複製）。
          onEdit={
            isEditable(quote)
              ? () => router.push(`${BASE_PATH}/${quote.id}/edit`)
              : undefined
          }
          pdf={canViewPdf ? { href: pdfUrl() } : undefined}
        />
      }
      breadcrumbs={[
        tr("common.sales"),
        { label: tr("common.quote"), href: BASE_PATH },
        tr("common.detailBreadcrumb"),
      ]}
      company={quote.quoteNumber}
      createdAt={fmt.dateTime(quote.createdAt)}
      status={<StatusBadge entity="Quote" status={displayStatus} />}
      title={docNo(quote.quoteNumber)}
      updatedAt={fmt.dateTime(quote.updatedAt)}
    >
      <SummaryGrid>
        <FieldValue label={tr("common.customer")} value={quote.customerName} />
        <FieldValue
          label={tr("sales.quotes.branch")}
          value={quote.customerBranchName}
        />
        <FieldValue label={tr("common.salesRep")} value={quote.salesRepName} />
        <FieldValue label={tr("common.createdBy")} value={quote.createdBy} />
        <FieldValue
          label={tr("common.validUntil2")}
          value={fmt.date(quote.validUntil)}
        />
        <FieldValue
          label={tr("common.lineCount")}
          value={tr("sales.quoteDetail.itemCountNoSpace", {
            count: quote.items.length,
          })}
        />
        <FieldValue
          label={tr("common.totalAmountInclTax")}
          value={<MoneyText ta="left" value={totals.grandTotal} />}
        />
        {quote.legacyNumber && (
          <FieldValue
            label={tr("common.legacyNumber")}
            value={quote.legacyNumber}
          />
        )}
      </SummaryGrid>

      <ProcedurePanel
        handoffGroups={handoffGroups}
        sourceGroups={sourceGroups}
        stages={stages}
      />

      <AppTabs onChange={setTab} value={tab}>
        <Tabs.List>
          <Tabs.Tab value="items">{tr("common.lineItems")}</Tabs.Tab>
          <Tabs.Tab value="pdf">PDF</Tabs.Tab>
          <Tabs.Tab value="related">{tr("common.related")}</Tabs.Tab>
          <Tabs.Tab value="memo">{tr("common.memo")}</Tabs.Tab>
          {portalShare && (
            <Tabs.Tab value="portal">
              {tr("settings.portal.portalSharing")}
            </Tabs.Tab>
          )}
          <Tabs.Tab value="history">{tr("common.history")}</Tabs.Tab>
        </Tabs.List>

        <Tabs.Panel pt="md" value="items">
          <Table.ScrollContainer minWidth={860}>
            <Table>
              <Table.Thead>
                <Table.Tr>
                  <Table.Th>{tr("common.product")}</Table.Th>
                  <Table.Th>{tr("common.orderType")}</Table.Th>
                  <Table.Th ta="right">{tr("common.quantity")}</Table.Th>
                  <Table.Th ta="right">{tr("common.unitPrice")}</Table.Th>
                  <Table.Th ta="right">{tr("common.discount")}</Table.Th>
                  <Table.Th ta="right">{tr("common.amount")}</Table.Th>
                  <Table.Th>{tr("common.deliveryDate")}</Table.Th>
                  <Table.Th>{tr("sales.quotes.priceListApplied")}</Table.Th>
                </Table.Tr>
              </Table.Thead>
              <Table.Tbody>
                {quote.items.map((it) => {
                  const tierRef = findPriceTierRefIn(
                    relatedEntries,
                    it.priceTierId,
                    tr,
                  );
                  return (
                    <Table.Tr key={it.id}>
                      <Table.Td>
                        {/* 品名は「名称 コード」。内部の品目 id は出さない
                            （以前は名称の下に連番の id が出ていた）。 */}
                        <Text size="sm">{it.productName}</Text>
                        {/* 再研磨の明細: 売っているのは役務で、研ぐのはこの工具。 */}
                        {it.toolLabel && (
                          <Text c="dimmed" mt={2} size="xs">
                            {tr(
                              "sales.orderAcceptanceItemsEditor.toolToRegrind",
                            )}
                            : {it.toolLabel}
                          </Text>
                        )}
                        {it.notes && (
                          <Text
                            c="dimmed"
                            mt={4}
                            size="xs"
                            style={{ whiteSpace: "pre-line" }}
                          >
                            {it.notes}
                          </Text>
                        )}
                      </Table.Td>
                      <Table.Td>
                        <Badge color="gray" variant="light">
                          {orderTypeLabel(it.orderType)}
                        </Badge>
                      </Table.Td>
                      <Table.Td ta="right">{it.quantity}</Table.Td>
                      <Table.Td ta="right">
                        <MoneyText value={it.unitPrice} />
                      </Table.Td>
                      <Table.Td ta="right">
                        {it.discountAmount > 0 ? (
                          <>
                            <Text
                              c="red"
                              className="tabular-nums"
                              ff="mono"
                              size="sm"
                            >
                              -<MoneyText value={it.discountAmount} />
                            </Text>
                            {it.discountLabel && (
                              <Text c="dimmed" size="xs">
                                {it.discountLabel}
                              </Text>
                            )}
                          </>
                        ) : (
                          <Text c="dimmed" size="sm">
                            —
                          </Text>
                        )}
                      </Table.Td>
                      <Table.Td ta="right">
                        <MoneyText value={it.amount} />
                      </Table.Td>
                      <Table.Td>{fmt.date(it.deliveryDate)}</Table.Td>
                      <Table.Td>
                        {tierRef ? (
                          <>
                            <Text className="tabular-nums" ff="mono" size="xs">
                              {tierRef.label}
                            </Text>
                            {tierRef.toolSpecific && (
                              <Text c="blue" size="xs">
                                {tr(
                                  "sales.productPriceResolverInput.targetToolPrice",
                                )}
                              </Text>
                            )}
                          </>
                        ) : (
                          <Text c="orange" size="xs">
                            {tr("common.noPriceList")}
                          </Text>
                        )}
                      </Table.Td>
                    </Table.Tr>
                  );
                })}
              </Table.Tbody>
              <Table.Tfoot>
                <Table.Tr>
                  <Table.Td colSpan={5} ta="right">
                    <Text c="dimmed" size="sm">
                      {tr("common.subtotal")}
                    </Text>
                  </Table.Td>
                  <Table.Td ta="right">
                    <MoneyText value={totals.subtotal} />
                  </Table.Td>
                  <Table.Td colSpan={2} />
                </Table.Tr>
                {/* 税率ごとに 1 行（請求書と同じ区分記載）。単一税率なら 1 行で
                    従来と同じ見た目になる。 */}
                {totals.buckets.map((b) => (
                  <Table.Tr key={b.taxRate}>
                    <Table.Td colSpan={5} ta="right">
                      <Text c="dimmed" size="sm">
                        {taxBucketLabel({ ...b, categoryName: null }, tr)}
                        {totals.buckets.length > 1
                          ? `（${tr("common.subtotal")} ¥${b.taxableBase.toLocaleString("ja-JP")}）`
                          : ""}
                      </Text>
                    </Table.Td>
                    <Table.Td ta="right">
                      <MoneyText value={b.taxAmount} />
                    </Table.Td>
                    <Table.Td colSpan={2} />
                  </Table.Tr>
                ))}
                <Table.Tr>
                  <Table.Td colSpan={5} ta="right">
                    <Text fw={700} size="sm">
                      {tr("sales.quotes.totalInclTax")}
                    </Text>
                  </Table.Td>
                  <Table.Td ta="right">
                    <MoneyText value={totals.grandTotal} />
                  </Table.Td>
                  <Table.Td colSpan={2} />
                </Table.Tr>
              </Table.Tfoot>
            </Table>
          </Table.ScrollContainer>
        </Tabs.Panel>

        <Tabs.Panel pt="md" value="pdf">
          <PdfAttachmentPanel
            downloadHref={pdfUrl("&download=1")}
            emptyAction={
              status === "DRAFT" ? (
                <PrimaryButton
                  leftSection={<IconSend size={14} />}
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

        <Tabs.Panel pt="md" value="related">
          <Stack gap="md">
            <div>
              <Text c="dimmed" mb={4} size="xs">
                {tr("common.designRequest")}
              </Text>
              <DesignRequestLinks
                createDisabledReason={
                  isExpired
                    ? tr("sales.quotes.youCannotRaiseThisFromA")
                    : undefined
                }
                createHref={`/production/design-requests/new?quote=${encodeURIComponent(quote.quoteNumber)}`}
                links={designRequests}
              />
            </div>

            <div>
              <Text c="dimmed" mb={4} size="xs">
                {tr("sales.quotes.priceListApplied")}
              </Text>
              {relatedEntries.length > 0 ? (
                <Stack gap={4}>
                  {relatedEntries.map((e) => (
                    <Anchor
                      key={e.entryId}
                      onClick={() =>
                        router.push(`/sales/price-lists/${e.entryId}`)
                      }
                      size="sm"
                    >
                      {e.customerName} × {e.productName}
                      {e.toolName
                        ? ` ${tr("sales.priceLists.targetTool")}: ${e.toolName}`
                        : ""}
                      （
                      {tr("sales.quoteDetail.orderTypesAndTierCount", {
                        orderTypes: e.variants
                          .map(
                            (v) => ORDER_TYPE_LABEL[v.orderType] ?? v.orderType,
                          )
                          .join(tr("common.s1")),
                        tierCount: entrySummary(e).tierCount,
                      })}
                      ）
                    </Anchor>
                  ))}
                </Stack>
              ) : (
                <Text c="dimmed" size="sm">
                  {tr("sales.quotes.everyLineWasEnteredByHand")}
                </Text>
              )}
            </div>

            <div>
              <Text c="dimmed" mb={4} size="xs">
                {tr("common.priceEstimateSource")}
              </Text>
              {relatedEntries.some((e) =>
                e.variants.some((v) => v.estimateId),
              ) ? (
                <Stack gap={4}>
                  {relatedEntries
                    .flatMap((e) => e.variants)
                    .filter((v) => v.estimateId)
                    .map((v) => (
                      <Anchor
                        key={`${v.id}-${v.estimateId}`}
                        onClick={() =>
                          router.push(`/sales/trial-estimates/${v.estimateId}`)
                        }
                        size="sm"
                      >
                        <DocNumber c="blue">{v.estimateNumber}</DocNumber>
                      </Anchor>
                    ))}
                </Stack>
              ) : (
                <Text c="dimmed" size="sm">
                  {tr("sales.quotes.thisPriceListWasRegisteredBy")}
                </Text>
              )}
            </div>

            <div>
              <Text c="dimmed" mb={4} size="xs">
                {tr("sales.quotes.orderAcceptance")}
              </Text>
              <Text c="dimmed" size="sm">
                {tr("sales.quotes.createdOnceAccepted")}
              </Text>
            </div>
          </Stack>
        </Tabs.Panel>

        {/* keepMounted={false}: エディタ（prosemirror）はタブを開くまで読み込まない。 */}
        <Tabs.Panel keepMounted={false} pt="md" value="memo">
          <MemoPanel
            memos={memos}
            mode="memo"
            ownerId={quote.quoteNumber}
            ownerType="quotes"
          />
        </Tabs.Panel>

        {portalShare && (
          <Tabs.Panel pt="md" value="portal">
            <PortalShareCard {...portalShare} />
          </Tabs.Panel>
        )}

        <Tabs.Panel pt="md" value="history">
          <HistoryPanel entries={auditEntries} />
        </Tabs.Panel>
      </AppTabs>

      <IssueQuoteModal
        defaultValidUntil={quote.validUntil}
        onClose={() => setIssueOpen(false)}
        // 発行 → 成功後に PDF 生成（PDF ルートは未発行を 403 で拒否する）。
        onIssue={async (validUntil) => {
          const result = await issueQuote(quote.quoteNumber, validUntil);
          if (!result.ok) {
            notifications.show({
              title: tr("common.error2"),
              message: result.error,
              color: "red",
            });
          }
          return result.ok;
        }}
        onIssued={(meta) => {
          setPdfFile(meta);
          setPdfNonce((n) => n + 1);
          router.refresh();
        }}
        opened={issueOpen}
        quoteId={quote.id}
        quoteNumber={quote.quoteNumber}
      />
    </DetailShell>
  );
}
