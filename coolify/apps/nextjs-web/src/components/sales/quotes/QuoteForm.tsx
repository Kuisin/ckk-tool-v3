"use client";

/**
 * QuoteForm — 見積書 新規作成 / 編集 (design.md §8.3).
 *
 * 顧客 + 有効期限 + 状態, then a line-item section where each row is a
 * ProductPriceResolverInput (§12.9) that auto-fills 単価 from the 価格表 for the
 * chosen 顧客×製品×注文種別×数量. Changing 顧客 re-resolves every line
 * against the server-fetched 価格表 entries; the Server Action re-resolves
 * once more at save time (the client values are display-only).
 */

import {
  ActionIcon,
  Box,
  Divider,
  Group,
  Select,
  SimpleGrid,
  Stack,
  Text,
  Textarea,
} from "@mantine/core";
import { DatePickerInput } from "@mantine/dates";
import { useForm } from "@mantine/form";
import { notifications } from "@mantine/notifications";
import { IconCalendar, IconPlus, IconTrash } from "@tabler/icons-react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useMemo, useState, useTransition } from "react";
import { z } from "zod";
import {
  createQuote,
  updateQuote,
} from "@/app/(dashboard)/sales/quotes/actions";
import {
  ProductPriceResolverInput,
  type ResolverValue,
} from "@/components/sales/ProductPriceResolverInput";
import { useStandardPrices } from "@/components/sales/useStandardPrices";
import { GhostButton } from "@/components/ui/buttons";
import { HelpLabel } from "@/components/ui/HelpLabel";
import { IssuingCompanySelect } from "@/components/ui/IssuingCompanySelect";
import { SalesRepSelect } from "@/components/ui/SalesRepSelect";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { FormSection, FormShell } from "@/components/ui/shells";
import type { IssuingCompanyField } from "@/lib/doc-company";
import { fieldHelp } from "@/lib/field-help";
import { zodResolver } from "@/lib/form";
import { formatMoney } from "@/lib/format";
import type { Option } from "@/lib/mock";
import { totalsByRateYen } from "@/lib/money";
import { resolveLineTax, type TaxCatalog } from "@/lib/tax-rate";
import { entriesForCompany } from "../price-lists/company-sync";
import { isoDateJst, type PriceListEntry } from "../price-lists/model";
import {
  lineToolItemId,
  type Quote,
  resolveUnitPriceFromEntries,
} from "./model";

/**
 * バリデーションメッセージが訳を必要とするため、スキーマはコンポーネント内で
 * `tr` を受け取って組み立てる（型だけはモジュールスコープで使えるよう
 * `ReturnType` から導出する）。
 */
function buildSchema(tr: ReturnType<typeof useTranslations>) {
  const itemSchema = z
    .object({
      /** 製品 — 値は品目 id（items.id）。 */
      itemId: z.string().min(1, tr("common.selectAProduct")),
      productName: z.string(),
      /** 研ぎ直す工具（品目 id）— 再研磨の行だけ。必須（下の refine）。 */
      toolItemId: z.string().nullable(),
      toolLabel: z.string().nullable(),
      orderType: z.string().min(1),
      quantity: z.number().int().min(1, tr("sales.quoteForm.atLeast1")),
      // 単価・値引きは価格表から自動解決される（手入力なし）。
      unitPrice: z.number().min(0),
      priceTierId: z.string().nullable(),
      discountAmount: z.number().min(0),
      discountLabel: z.string().nullable(),
      deliveryDate: z.string().nullable(),
      /** 明細の備考（複数行）。見積書 PDF の明細の下に刷る。 */
      notes: z.string(),
    })
    // 見積書は価格表からのみ価格を解決する — 未解決の行は保存できない。
    .refine((it) => it.priceTierId != null, {
      message: tr("sales.quoteForm.noMatchingPriceList"),
      path: ["itemId"],
    })
    // 再研磨の行は研ぐ工具で値段が変わり得る — 工具が決まらないと単価が
    // 注文請書と食い違う（保存側も同じ検査をする）。
    .refine((it) => it.orderType !== "REGRIND" || Boolean(it.toolItemId), {
      message: tr("sales.quoteForm.selectTheToolToRegrind"),
      path: ["toolItemId"],
    });

  return z.object({
    customerId: z.string().min(1, tr("sales.orderAcceptances.selectACustomer")),
    customerBranchId: z.string().nullable(),
    /** 営業担当 — 顧客の担当一覧から選ぶ（未設定なら主担当が既定で入る）。 */
    salesRepId: z.string().nullable(),
    validUntil: z.string().nullable(),
    notes: z.string(),
    items: z.array(itemSchema).min(1, tr("sales.quoteForm.addAtLeastOneLine")),
  });
}

type QuoteFormValues = z.infer<ReturnType<typeof buildSchema>>;
type ItemForm = QuoteFormValues["items"][number];

const BASE_PATH = "/sales/quotes";

const emptyItem = (): ItemForm => ({
  itemId: "",
  productName: "",
  toolItemId: null,
  toolLabel: null,
  orderType: "PRODUCTION",
  quantity: 1,
  unitPrice: 0,
  priceTierId: null,
  discountAmount: 0,
  discountLabel: null,
  deliveryDate: null,
  notes: "",
});

/**
 * 価格表「見積書を作成」からの事前入力（quotes/new?customer=…&product=…）。
 * `itemId` は**品目 id**（items.id）— 価格表エントリの `itemId` をそのまま
 * クエリ（`?product=`）に載せている。
 */
export interface QuotePrefill {
  customerId?: string;
  itemId?: string;
  orderType?: string;
  quantity?: number;
  deliveryDate?: string | null;
  /** 研ぎ直す工具（品目 id）— 工具ごとの価格表から開いたとき（再研磨のみ）。 */
  toolItemId?: string | null;
}

function buildInitial(
  quote: Quote | null | undefined,
  prefill: QuotePrefill | undefined,
  entries: PriceListEntry[],
  tr: ReturnType<typeof useTranslations>,
): QuoteFormValues {
  if (quote) return toFormValues(quote);
  const base: QuoteFormValues = {
    customerId: prefill?.customerId ?? "",
    customerBranchId: null,
    salesRepId: null,
    validUntil: null,
    notes: "",
    items: [emptyItem()],
  };
  if (prefill?.customerId && prefill.itemId) {
    // 価格表から起動 — 単価・値引きを価格表から解決して1行目に流し込む。
    const orderType = prefill.orderType ?? "PRODUCTION";
    const quantity = prefill.quantity ?? 1;
    const toolItemId = lineToolItemId({
      orderType,
      toolItemId: prefill.toolItemId,
    });
    const resolved = resolveUnitPriceFromEntries(
      entries,
      prefill.customerId,
      prefill.itemId,
      orderType,
      quantity,
      tr,
      new Date(),
      null,
      toolItemId,
    );
    base.items = [
      {
        ...emptyItem(),
        itemId: prefill.itemId,
        productName:
          entries.find((e) => e.itemId === prefill.itemId)?.productName ??
          prefill.itemId,
        toolItemId,
        toolLabel: toolItemId
          ? (entries.find((e) => e.toolItemId === toolItemId)?.toolName ??
            toolItemId)
          : null,
        orderType,
        quantity,
        unitPrice: resolved?.unitPrice ?? 0,
        priceTierId: resolved?.tierId ?? null,
        discountAmount: resolved?.discountAmount ?? 0,
        discountLabel: resolved?.discountLabel ?? null,
        deliveryDate: prefill.deliveryDate ?? null,
      },
    ];
  }
  return base;
}

function toFormValues(q: Quote): QuoteFormValues {
  return {
    customerId: q.customerId,
    customerBranchId: q.customerBranchId,
    salesRepId: q.salesRepId,
    validUntil: q.validUntil,
    notes: q.notes ?? "",
    items: q.items.map((it) => ({
      itemId: it.itemId,
      productName: it.productName,
      // 複製・編集でも研ぎ直す工具を引き継ぐ（値段もこの工具で引き直る）。
      toolItemId: it.toolItemId,
      toolLabel: it.toolLabel,
      orderType: it.orderType,
      quantity: it.quantity,
      unitPrice: it.unitPrice,
      priceTierId: it.priceTierId,
      discountAmount: it.discountAmount,
      discountLabel: it.discountLabel,
      deliveryDate: it.deliveryDate,
      notes: it.notes ?? "",
    })),
  };
}

export function QuoteForm({
  mode,
  quote,
  prefill,
  customerOptions,
  branchesByCustomer,
  entries,
  taxCatalog,
  taxCategoryByCustomer,
  taxCategoryByProduct,
  issuingCompany,
}: {
  /** 発行会社の欄（作成時のみ。所属拠点が複数の法人にまたがる人だけに出る）。 */
  issuingCompany?: IssuingCompanyField;
  mode: "create" | "edit";
  /** Edit / 複製: the source quote (server-fetched view-model). */
  quote?: Quote | null;
  prefill?: QuotePrefill;
  customerOptions: Option[];
  /** 顧客 BP id → 支店 options. */
  branchesByCustomer: Record<string, Option[]>;
  /** 全顧客の価格表エントリ — 行のライブ解決に使用。 */
  entries: PriceListEntry[];
  /**
   * 顧客 BP id → 課税区分（tax_type）。消費税のライブ計算に使う（lib/tax-rate）。
   * 載っていない顧客は課税扱い。保存側の合計は quoteTotals が同じ表で出す。
   */
  /** 税区分マスタ 1 式（サーバーが読んで渡す。クライアントは DB を見ない）。 */
  taxCatalog: TaxCatalog;
  /** 顧客 BP id → 課税区分 id。**null は「製品に従う」**。 */
  taxCategoryByCustomer?: Record<string, number | null>;
  /** 製品 id → 課税区分 id。価格表に載っている製品だけ。 */
  taxCategoryByProduct?: Record<string, number | null>;
}) {
  const tr = useTranslations();
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  // 発行会社は作成時にだけ決める（以後は変えられない）。
  const [ownCompanyId, setOwnCompanyId] = useState<number | null>(
    issuingCompany?.prefill ?? null,
  );
  const quoteId = mode === "edit" ? quote?.id : undefined;
  // 価格は**見積書の発行会社の価格表だけ**から引く（価格表は会社ごとに別々）。
  // 編集では作成時に決まった会社、作成・複製では選んでいる会社。
  const pricingCompanyId =
    mode === "edit" ? (quote?.ownCompanyId ?? null) : ownCompanyId;
  const companyEntries = useMemo(
    () => entriesForCompany(entries, pricingCompanyId),
    [entries, pricingCompanyId],
  );

  const form = useForm<QuoteFormValues>({
    validate: zodResolver(buildSchema(tr)),
    initialValues: buildInitial(quote, prefill, companyEntries, tr),
  });

  const branches = branchesByCustomer[form.values.customerId] ?? [];

  // 標準価格（品目の定価）— 当たる価格表が無い行はこちらへ落ちる。画面と
  // 保存側が同じものを見ていないと「見えている単価」と「保存される単価」が
  // ずれる。いま値が入るのは再研磨の品目だけ。
  const standardPrices = useStandardPrices(
    form.values.items.map((it) => it.itemId),
  );

  /** 全行の単価・値引きを、指定の顧客 × 価格表で引き直す。 */
  const reresolveItems = (customerId: string, priceEntries: PriceListEntry[]) =>
    form.setFieldValue(
      "items",
      form.values.items.map((it) => {
        const r = it.itemId
          ? resolveUnitPriceFromEntries(
              priceEntries,
              customerId,
              it.itemId,
              it.orderType,
              it.quantity,
              tr,
              new Date(),
              standardPrices[it.itemId] ?? null,
              lineToolItemId(it),
            )
          : null;
        return {
          ...it,
          unitPrice: r?.unitPrice ?? 0,
          priceTierId: r?.tierId ?? null,
          discountAmount: r?.discountAmount ?? 0,
          discountLabel: r?.discountLabel ?? null,
        };
      }),
    );

  /** Changing 顧客 → re-resolve every line's 単価・値引き against the new customer's 価格表. */
  const onCustomerChange = (customerId: string) => {
    form.setFieldValue("customerId", customerId);
    form.setFieldValue("customerBranchId", null);
    reresolveItems(customerId, companyEntries);
  };

  /** 発行会社を変えたら、その会社の価格表で引き直す（他社の価格は載せない）。 */
  const onCompanyChange = (id: number | null) => {
    setOwnCompanyId(id);
    reresolveItems(form.values.customerId, entriesForCompany(entries, id));
  };

  // ライブ計算も保存時と**同じ関数**を通す（lib/tax-rate.ts / lib/money.ts）。
  // 画面の合計と保存後の合計が別々の数え方になると、利用者は保存するまで
  // どちらが正しいのか分からない。基準日は保存時と同じく「今日」。
  const liveBasisDate = isoDateJst(new Date());
  const customerTaxCategoryId =
    taxCategoryByCustomer?.[form.values.customerId] ?? null;
  const liveTotals = totalsByRateYen(
    form.values.items.map((it) => ({
      amount: Math.max(0, it.unitPrice * it.quantity - it.discountAmount),
      taxRate: resolveLineTax(taxCatalog, {
        customerTaxCategoryId,
        productTaxCategoryId: taxCategoryByProduct?.[it.itemId] ?? null,
        basisDate: liveBasisDate,
      }).rate,
    })),
  );
  const subtotal = liveTotals.subtotal;
  const tax = liveTotals.taxAmount;
  const grandTotal = liveTotals.totalAmount;

  const handleSubmit = (values: QuoteFormValues) => {
    const payload = {
      ownCompanyId,
      customerBpId: values.customerId,
      customerBranchBpId: values.customerBranchId,
      salesRepId: values.salesRepId,
      validUntil: values.validUntil,
      notes: values.notes,
      items: values.items.map((it) => ({
        itemId: it.itemId,
        orderType: it.orderType as
          | "PRODUCTION"
          | "TEST"
          | "SAMPLE"
          | "REGRIND"
          | "OTHER",
        toolItemId: lineToolItemId(it),
        quantity: it.quantity,
        deliveryDate: it.deliveryDate,
        notes: it.notes.trim() ? it.notes : null,
      })),
    };
    startTransition(async () => {
      const result =
        mode === "edit" && quoteId
          ? await updateQuote(quoteId, payload)
          : await createQuote(payload);
      if (result.ok) {
        notifications.show({
          title: tr("common.saved2"),
          message:
            mode === "edit"
              ? tr("sales.quotes.theQuoteWasUpdated")
              : tr("sales.quotes.theQuoteWasCreated"),
          color: "green",
        });
        // 作成・更新後は詳細（ビュー）ページへ。
        router.push(`${BASE_PATH}/${result.data.number}`);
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
    <FormShell
      breadcrumbs={[
        tr("common.sales"),
        { label: tr("common.quote"), href: BASE_PATH },
        mode === "edit" ? tr("common.edit") : tr("common.new2"),
      ]}
      isDirty={form.isDirty()}
      isPending={isPending}
      onCancel={() =>
        router.push(quoteId ? `${BASE_PATH}/${quoteId}` : BASE_PATH)
      }
      onSubmit={form.onSubmit(handleSubmit)}
      status={
        mode === "edit" ? (
          <StatusBadge entity="Quote" status="DRAFT" />
        ) : undefined
      }
      title={
        mode === "edit"
          ? tr("sales.quoteForm.editTitle")
          : tr("sales.quotes.newQuote")
      }
    >
      <FormSection title={tr("common.basicInformation")}>
        <SimpleGrid cols={{ base: 1, sm: 2 }} spacing="sm">
          <Select
            data={customerOptions}
            error={form.errors.customerId}
            label={<HelpLabel {...fieldHelp(tr, "quote", "customer")} />}
            onChange={(v) => onCustomerChange(v ?? "")}
            placeholder={tr("common.selectACustomer")}
            searchable
            value={form.values.customerId || null}
            withAsterisk
          />
          <Select
            clearable
            data={branches}
            disabled={branches.length === 0}
            label={<HelpLabel {...fieldHelp(tr, "quote", "customerBranch")} />}
            placeholder={
              branches.length
                ? tr("sales.quoteForm.selectABranch")
                : tr("common.noBranch")
            }
            {...form.getInputProps("customerBranchId")}
          />
          {mode === "create" && (
            <IssuingCompanySelect
              field={issuingCompany}
              onChange={onCompanyChange}
              value={ownCompanyId}
            />
          )}
          <SalesRepSelect
            customerBpId={form.values.customerId || null}
            initial={
              quote?.salesRepId && quote.salesRepName
                ? { id: quote.salesRepId, name: quote.salesRepName }
                : null
            }
            onChange={(v) => form.setFieldValue("salesRepId", v)}
            value={form.values.salesRepId}
          />
          <DatePickerInput
            clearable
            label={<HelpLabel {...fieldHelp(tr, "quote", "validUntil")} />}
            leftSection={<IconCalendar size={14} />}
            placeholder={tr("common.pickADate")}
            valueFormat="YYYY/MM/DD"
            {...form.getInputProps("validUntil")}
          />
        </SimpleGrid>
      </FormSection>

      <FormSection
        description={tr("sales.quotes.unitPriceBaseQuantityMultiplierAnd")}
        title={tr("common.lineItems")}
      >
        <Stack gap="md">
          {form.values.items.map((item, ri) => (
            <Box key={form.key(`items.${ri}`)}>
              {ri > 0 && <Divider mb="md" />}
              <Group align="flex-end" gap="sm" wrap="nowrap">
                <Box flex={1}>
                  <ProductPriceResolverInput
                    customerId={form.values.customerId}
                    // 単価が引けないのはたいてい「まだ図面が無い新規品」なので、
                    // 保存できない旨だけを出さずに §10 設計依頼へ逃がす。
                    // `item=` は品目 id（items.id）。製品マスタからの
                    // `product=`（products.id）とは別の入口。
                    designRequestHref={(itemId) =>
                      `/production/design-requests/new?item=${encodeURIComponent(itemId)}`
                    }
                    entries={companyEntries}
                    onChange={(next: ResolverValue) => {
                      form.setFieldValue(`items.${ri}.itemId`, next.itemId);
                      form.setFieldValue(
                        `items.${ri}.productName`,
                        next.productName,
                      );
                      form.setFieldValue(
                        `items.${ri}.toolItemId`,
                        next.toolItemId,
                      );
                      form.setFieldValue(
                        `items.${ri}.toolLabel`,
                        next.toolLabel,
                      );
                      form.setFieldValue(
                        `items.${ri}.orderType`,
                        next.orderType,
                      );
                      form.setFieldValue(`items.${ri}.quantity`, next.quantity);
                      form.setFieldValue(
                        `items.${ri}.unitPrice`,
                        next.unitPrice,
                      );
                      form.setFieldValue(
                        `items.${ri}.priceTierId`,
                        next.priceTierId,
                      );
                      form.setFieldValue(
                        `items.${ri}.discountAmount`,
                        next.discountAmount,
                      );
                      form.setFieldValue(
                        `items.${ri}.discountLabel`,
                        next.discountLabel,
                      );
                    }}
                    standardPrices={standardPrices}
                    toolError={form.errors[`items.${ri}.toolItemId`]}
                    value={item}
                  />
                </Box>
                <ActionIcon
                  aria-label={tr("common.removeLine")}
                  color="red"
                  disabled={form.values.items.length <= 1}
                  mb={4}
                  onClick={() => form.removeListItem("items", ri)}
                  variant="subtle"
                >
                  <IconTrash size={16} />
                </ActionIcon>
              </Group>
              <DatePickerInput
                clearable
                label={
                  <HelpLabel {...fieldHelp(tr, "quote", "deliveryDate")} />
                }
                leftSection={<IconCalendar size={14} />}
                maw={220}
                mt="xs"
                placeholder={tr("common.pickADate")}
                valueFormat="YYYY/MM/DD"
                {...form.getInputProps(`items.${ri}.deliveryDate`)}
              />
              <Textarea
                autosize
                description={tr("sales.quoteForm.lineNotesDescription")}
                label={tr("common.notes")}
                maxRows={8}
                minRows={1}
                mt="xs"
                {...form.getInputProps(`items.${ri}.notes`)}
              />
            </Box>
          ))}
        </Stack>

        {typeof form.errors.items === "string" && (
          <Text c="red" mt="xs" size="xs">
            {form.errors.items}
          </Text>
        )}

        <GhostButton
          leftSection={<IconPlus size={16} />}
          mt="md"
          onClick={() => form.insertListItem("items", emptyItem())}
          size="xs"
        >
          {tr("common.addLine")}
        </GhostButton>

        <Divider my="md" />
        <Group gap="xl" justify="flex-end">
          <Text c="dimmed" size="sm">
            {tr("sales.quoteForm.subtotalAmount", {
              amount: formatMoney(subtotal),
            })}
          </Text>
          <Text c="dimmed" size="sm">
            {tr("sales.quoteForm.taxAmount", { amount: formatMoney(tax) })}
          </Text>
          <Text fw={700}>
            {tr("sales.quoteForm.totalInclTaxAmount", {
              amount: formatMoney(grandTotal),
            })}
          </Text>
        </Group>
      </FormSection>

      <Textarea
        autosize
        label={<HelpLabel {...fieldHelp(tr, "quote", "notes")} />}
        minRows={2}
        {...form.getInputProps("notes")}
      />
    </FormShell>
  );
}
