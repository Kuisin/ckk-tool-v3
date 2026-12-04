"use server";

/**
 * Server Actions — 注文請書 intake (app.order_acceptances, SO11)。
 *
 * ライフサイクル遷移:
 *   IMPORT（抽出失敗）→ 再抽出（retryExtraction — lib/intake の抽出キューへ積む）
 *   DRAFT → saveDraft（ヘッダ + 明細全置換）/ submitForApproval（→ REQUESTED）
 *   REQUESTED → approveAcceptance（→ APPROVED）/ rejectAcceptance（→ DRAFT）
 *   APPROVED → confirmOrderLines（注文確定 → COMPLETED）
 *   COMPLETED → archiveAcceptance（→ ARCHIVED）
 *   COMPLETED → requestAcceptanceCancel（キャンセル承認 → CANCELLED。
 *               明細単位のキャンセルは廃止 — lib/order-acceptance-cancel.ts）
 *
 * 注文確定は注文請書の明細（order_lines）に枝番 1..N を $transaction で一括
 * 採番する（§2: 注文請書 1 → 注文明細 N）。明細番号（ORD-FFFF-NNNNN-NN）と
 * 参照 line_ref は DB が導出する。承認は
 * lib/approvals（approval_requests / approval_records — FIRST 段のみ）。
 */

import { type Access, rowInScope } from "@ckk/authz-core";
import { revalidatePath } from "next/cache";
import { getTranslations } from "next-intl/server";
import { z } from "zod";
import {
  actOnCurrentStep,
  approvalNeed,
  startApprovalFlow,
} from "@/lib/approvals";
import { getCurrentActorId, recordAudit } from "@/lib/audit";
import { checkApprovalDocAccess, checkPermission } from "@/lib/authz";
import { prisma } from "@/lib/db";
import {
  acceptanceLineCompanyMismatch,
  companyForAcceptance,
} from "@/lib/doc-company";
import {
  type DocKey,
  docIdOf,
  docNo,
  orderLineIdOf,
  parseDocKey,
} from "@/lib/doc-number";
import { resolveDocId } from "@/lib/doc-ref";
import { onIssued } from "@/lib/document-dispatch";
import { enqueueExtraction } from "@/lib/intake";
import { normalizeExtraction } from "@/lib/intake-core";
import { aliasLearnings } from "@/lib/match-alias-core";
import { saveAliasLearnings } from "@/lib/match-aliases";
import {
  applyApprovedAcceptanceCancel,
  closeAcceptanceCancelRequest,
  submitAcceptanceCancelRequest,
} from "@/lib/order-acceptance-cancel";
import {
  acceptanceReadiness,
  normalizeShipToBpId,
  readinessSummary,
} from "@/lib/order-acceptance-readiness";
import { linesReplaceBlockReason, nextBranches } from "@/lib/order-line-core";
import { salesLineItemError } from "@/lib/sales-item-guard";
import { resolveSalesRepId } from "@/lib/sales-rep";
import {
  type ActionResult,
  actionError,
  actionOk,
  prismaErrorMessage,
} from "@/lib/server-action";
import {
  checkAcceptancePrices,
  customValueSummary,
  priceDiffSummary,
  priceOverrideSummary,
} from "./price-check";
import { applyPriceListPrices } from "./price-resolve";

const BASE_PATH = "/sales/order-acceptances";
const SALES_ORDERS_PATH = "/sales/order-lines";
const APPROVALS_PATH = "/general/tasks";

type Tr = Awaited<ReturnType<typeof getTranslations>>;

function revalidate(number?: string) {
  revalidatePath(BASE_PATH);
  revalidatePath(APPROVALS_PATH);
  if (number) revalidatePath(`${BASE_PATH}/${number}`);
}

const trimOrNull = (v: string | null | undefined) => {
  const t = (v ?? "").trim();
  return t || null;
};

/** 注文請書の id（CKK~ORD-2026-00001）→ 鍵。法人なし・旧番号・不正は null。 */
function keyOf(number: string): DocKey | null {
  return parseDocKey(number.trim(), "ORD");
}

/**
 * 対象注文請書がスコープ内か（OWN 行チェック）。ALL は素通し。
 * 不存在は true — 既存の not-found 系エラー処理に委ねる。
 */
async function acceptanceInScope(
  access: Access,
  userId: string,
  key: DocKey,
): Promise<boolean> {
  if (access.kind === "ALL") return true;
  const row = await prisma.orderAcceptance.findUnique({
    where: { docRef: key.docRef },
    select: { createdBy: true },
  });
  if (!row) return true;
  return rowInScope(access, { createdBy: row.createdBy }, userId);
}

// ── 入力スキーマ ─────────────────────────────────────────────────────────────

const orderTypeEnum = z.enum([
  "PRODUCTION",
  "TEST",
  "SAMPLE",
  "REGRIND",
  "OTHER",
]);

function itemInputSchema(tr: Tr) {
  return z.object({
    /**
     * 突合済みの製品 — 値は品目 id（items.id、`itemType: "PRODUCT"`）を
     * 文字列化したもの。null = 未突合（productText のみ）。
     */
    itemId: z.string().nullable(),
    productText: z.string().nullable(),
    orderType: orderTypeEnum,
    /**
     * 研ぎ直す工具（再研磨の明細だけ）。値は品目 id（`itemType: "PRODUCT"`。
     * 他社製品でもよい）。**売り物とは別の欄** — 売るのは再研磨という役務で、
     * 預かって数えるのはこの工具のほう。確定済みの再研磨明細では必須
     * （DB の CHECK order_lines_regrind_tool と readiness の両方が守る）。
     */
    toolItemId: z.string().nullable().optional(),
    quantity: z
      .number()
      .int()
      .min(1, tr("sales.orderAcceptanceActions.quantityMin1")),
    unitPrice: z
      .number()
      .min(0, tr("sales.orderAcceptanceActions.unitPriceMin0"))
      .nullable(),
    /**
     * 単価を価格表から外して人が決めた行か（§2）。省略 = 価格表どおりで、
     * その行の unitPrice はサーバーが解決した値に置き換わる
     * （applyPriceListPrices — クライアントの数字は読まない）。
     */
    priceOverridden: z.boolean().optional().default(false),
    deliveryDate: z.string().nullable(),
    notes: z.string().nullable(),
    // ── 配送（§8）— どこへ・どう届けるかは明細ごと ──
    // 出荷先（顧客と異なり得る取引先。任意）
    shipToBpId: z.string().nullable().optional(),
    // 配送方法（通常配送 / ユーザー直送）。省略時は通常配送。
    deliveryMethod: z.enum(["NORMAL", "DIRECT_TO_USER"]).default("NORMAL"),
    // エンドユーザー（最終需要家）— ユーザー直送では必須（lineRefsError で強制）
    endUserBpId: z.string().nullable().optional(),
    // 担当拠点（任意）
    assignedPlantId: z.number().int().positive().nullable().optional(),
    // 出荷作業場所（作業場所マスタ OL11。任意）
    shippingWorkLocationId: z.number().int().positive().nullable().optional(),
  });
}

function draftInputSchema(tr: Tr) {
  return z.object({
    customerBpId: z.string().nullable(),
    // 営業担当 — 顧客の担当一覧（bp_sales_reps）から選ぶ。未指定のまま顧客を
    // 変えたときは、その顧客の主担当を既定として入れる（lib/sales-rep）。
    salesRepId: z.string().nullable().optional(),
    // 配送（出荷先・配送方法・エンドユーザー・担当拠点・出荷作業場所）は
    // ヘッダに無い — 明細ごと（itemInputSchema）が唯一の持ち主（§8）。
    // 顧客が自前の納品書を用意しているか（出荷準備担当への目印。任意）。
    customerProvidesDeliveryNote: z.boolean().default(false),
    customerOrderRef: z.string().nullable(),
    // 参照する見積書の id（CKK~QOT-…。任意 — P2-2 トレーサビリティ）
    quoteNumber: z.string().nullable().optional(),
    orderDate: z.string().nullable(),
    notes: z.string().nullable(),
    items: z.array(itemInputSchema(tr)),
  });
}

function manualInputSchema(tr: Tr) {
  return draftInputSchema(tr).extend({
    customerBpId: z
      .string()
      .min(1, tr("sales.orderAcceptances.selectACustomer")),
    items: z
      .array(itemInputSchema(tr))
      .min(1, tr("common.addAtLeastOneLineItem")),
  });
}

export type OrderAcceptanceDraftInput = z.infer<
  ReturnType<typeof draftInputSchema>
>;
export type OrderAcceptanceManualInput = z.infer<
  ReturnType<typeof manualInputSchema>
>;

/**
 * 見積書の id（CKK~QOT-…。入力欄から番号だけ・旧番号で来ても 1 件に決まれば可）
 * → 鍵と行の uuid（order_acceptances.quote_id）。空・不正・該当なしは null。
 */
async function quoteLinkOf(
  quoteNumber: string | null | undefined,
): Promise<{ key: DocKey | null; quoteId: string | null }> {
  const none = { key: null, quoteId: null };
  const trimmed = quoteNumber?.trim();
  if (!trimmed) return none;
  let key = parseDocKey(trimmed, "QOT");
  if (!key) {
    const r = await resolveDocId("quotes", trimmed);
    if (r.status === "ok") key = { docRef: r.docRef };
  }
  if (!key) return none;
  const row = await prisma.quote.findUnique({
    where: { docRef: key.docRef },
    select: { id: true },
  });
  return row ? { key, quoteId: row.id } : none;
}

/** 配送（明細ごと）の入力 1 行分。lineRefsError が検証する形。 */
interface LineDeliveryInput {
  shipToBpId?: string | null;
  deliveryMethod?: "NORMAL" | "DIRECT_TO_USER";
  endUserBpId?: string | null;
  assignedPlantId?: number | null;
  shippingWorkLocationId?: number | null;
}

/**
 * 注文請書 1 件 = 法人 1 つ（利用者の決定）。明細の担当拠点がどれも請書の法人に
 * 属しているかを確かめる。合わない行があれば行番号つきのエラー文。
 */
async function lineCompanyError(
  tr: Tr,
  orderCompanyId: number,
  items: readonly LineDeliveryInput[],
): Promise<string | null> {
  const { rows, companyCode } = await acceptanceLineCompanyMismatch(
    orderCompanyId,
    items.map((it) => it.assignedPlantId),
  );
  if (rows.length === 0) return null;
  return tr("sales.orderAcceptanceActions.linePlantOtherCompany", {
    rows: rows.join(", "),
    company: companyCode,
  });
}

/**
 * 明細ごとの配送参照（出荷先 / エンドユーザー / 担当拠点 / 出荷作業場所）の
 * 存在・有効チェック（§8）。いずれも任意項目 — 指定されているものだけを
 * 検証する。行数ぶん問い合わせないよう、参照 id は重複を落として一括で
 * `findMany` してから突き合わせる。問題があれば行番号つきのエラー文
 * （null = 全行 OK）。
 */
async function lineRefsError(
  tr: Tr,
  items: readonly LineDeliveryInput[],
): Promise<string | null> {
  const shipToIds = new Set<string>();
  const endUserIds = new Set<string>();
  const plantIds = new Set<number>();
  const workLocationIds = new Set<number>();
  const noEndUser: number[] = [];
  items.forEach((it, i) => {
    // 直送では出荷先は保存時に落とすので（normalizeShipToBpId）、ここでも見ない。
    const shipToBpId = normalizeShipToBpId(
      it.deliveryMethod ?? "NORMAL",
      trimOrNull(it.shipToBpId),
    );
    if (shipToBpId) shipToIds.add(shipToBpId);
    const endUserBpId = trimOrNull(it.endUserBpId);
    // ユーザー直送は届け先（エンドユーザー）が無いと出荷・納品書まで進めない。
    if (it.deliveryMethod === "DIRECT_TO_USER" && !endUserBpId) {
      noEndUser.push(i + 1);
    }
    if (endUserBpId) endUserIds.add(endUserBpId);
    if (it.assignedPlantId != null) plantIds.add(it.assignedPlantId);
    if (it.shippingWorkLocationId != null)
      workLocationIds.add(it.shippingWorkLocationId);
  });
  if (noEndUser.length > 0) {
    return tr("sales.orderAcceptanceActions.directToUserRequiresEndUser", {
      rows: noEndUser.join(", "),
    });
  }

  const bpIds = [...new Set([...shipToIds, ...endUserIds])];
  const [activeBps, activePlants, workLocations] = await Promise.all([
    bpIds.length
      ? prisma.businessPartner.findMany({
          where: { id: { in: bpIds }, isActive: true },
          select: { id: true },
        })
      : Promise.resolve([]),
    plantIds.size
      ? prisma.plant.findMany({
          where: { id: { in: [...plantIds] }, isActive: true },
          select: { id: true },
        })
      : Promise.resolve([]),
    workLocationIds.size
      ? prisma.workLocation.findMany({
          where: { id: { in: [...workLocationIds] } },
          include: { group: { select: { isActive: true } } },
        })
      : Promise.resolve([]),
  ]);
  const activeBpIds = new Set(activeBps.map((b) => b.id));
  const activePlantIds = new Set(activePlants.map((p) => p.id));
  const activeWorkLocationIds = new Set(
    workLocations
      .filter((l) => l.isActive && l.group.isActive)
      .map((l) => l.id),
  );

  for (const id of shipToIds) {
    if (!activeBpIds.has(id))
      return tr("sales.orderAcceptanceActions.shipToInvalid");
  }
  for (const id of endUserIds) {
    if (!activeBpIds.has(id))
      return tr("sales.orderAcceptanceActions.endUserInvalid");
  }
  for (const id of plantIds) {
    if (!activePlantIds.has(id))
      return tr("sales.orderAcceptanceActions.assignedPlantInvalid");
  }
  for (const id of workLocationIds) {
    if (!activeWorkLocationIds.has(id))
      return tr("sales.orderAcceptanceActions.shippingWorkLocationInvalid");
  }
  return null;
}

/**
 * 明細入力 → create データ。
 *
 * 単価は**必ず applyPriceListPrices を通した入力**を渡すこと — 価格表どおりの
 * 行（priceOverridden = false）の単価はサーバーが決める、という約束が
 * そこにある（この関数は受け取った値をそのまま書く）。
 */
function buildItemCreates(
  items: readonly (OrderAcceptanceDraftInput["items"][number] & {
    priceOverridden: boolean;
  })[],
) {
  return items.map((it, i) => {
    const itemId = it.itemId ? Number(it.itemId) : null;
    // 工具は再研磨の明細だけが持つ。種別を再研磨から戻した行の工具を
    // ここで落とす（DB の CHECK order_lines_tool_only_for_regrind と同じ規則）。
    const toolItemId =
      it.orderType === "REGRIND" && it.toolItemId
        ? Number(it.toolItemId)
        : null;
    return {
      itemId,
      toolItemId,
      productText: trimOrNull(it.productText),
      orderType: it.orderType,
      quantity: it.quantity,
      unitPrice: it.unitPrice,
      priceOverridden: it.priceOverridden,
      deliveryDate: it.deliveryDate ? new Date(it.deliveryDate) : null,
      notes: trimOrNull(it.notes),
      sortOrder: i,
      // 配送（§8）— 明細ごと。出荷先は通常配送だけの欄（画面も灰色にしているが、
      // 古いタブや API 直叩きを信用しないので保存側でも落とす）。
      shipToBpId: normalizeShipToBpId(
        it.deliveryMethod,
        trimOrNull(it.shipToBpId),
      ),
      deliveryMethod: it.deliveryMethod,
      // エンドユーザーは配送方法に依らず保持できる（直送では必須 —
      // lineRefsError。通常配送でも記録用に任意で持てる）。
      endUserBpId: trimOrNull(it.endUserBpId),
      assignedPlantId: it.assignedPlantId ?? null,
      shippingWorkLocationId: it.shippingWorkLocationId ?? null,
    };
  });
}

// ── 再抽出（IMPORT のみ） ────────────────────────────────────────────────────

/**
 * 抽出失敗した IMPORT 行の再抽出。
 *
 * **待ち行列へ積んで即戻る** — 抽出は数分かかることがあり、Server Action で
 * 待つと画面が固まるうえ、優先取込の抽出と同時に po-extract を叩いてしまう
 * （GPU は 1 件ずつ）。結果は行の状態（取込中 → 下書き / 抽出失敗）で見る。
 */
export async function retryExtraction(number: string): Promise<ActionResult> {
  const tr = await getTranslations();
  const key = keyOf(number);
  if (!key)
    return actionError(tr("sales.orderAcceptanceActions.invalidNumber"));
  const authz = await checkPermission("order_acceptance", "UPDATE");
  if (!authz.ok) return actionError(authz.error);
  if (!(await acceptanceInScope(authz.access, authz.userId, key))) {
    return actionError(tr("sales.orderAcceptanceActions.scopeDenied"));
  }
  try {
    const prior = await prisma.orderAcceptance.findUnique({
      where: { docRef: key.docRef },
      select: { status: true },
    });
    if (!prior)
      return actionError(tr("sales.orderAcceptanceActions.targetNotFound"));
    if (prior.status !== "IMPORT") {
      return actionError(
        tr("sales.orderAcceptanceActions.onlyImportCanRetryExtraction"),
      );
    }
    // 前回のエラー表示を消してから積む（画面上は「取込中」に戻る）。
    await prisma.orderAcceptance.update({
      where: { docRef: key.docRef },
      data: { extractError: null },
    });
    enqueueExtraction(key);
    revalidate(number);
    return actionOk();
  } catch (e) {
    return actionError(
      prismaErrorMessage(
        e,
        tr("sales.orderAcceptanceActions.retryExtractionFailed"),
        tr,
      ),
    );
  }
}

/**
 * 抽出を待たずに手入力へ切り替える（IMPORT → DRAFT）。
 *
 * 抽出は数分かかることがあり、失敗して止まることもある。待てないときや
 * 内容が分かっているときは、人がその場で引き取れるようにする。
 * 裏で走っている抽出は**結果を捨てる**（runExtraction が IMPORT 以外なら
 * 書き込まない）ので、切り替えたあとの入力が消えることはない。
 */
export async function takeOverManually(number: string): Promise<ActionResult> {
  const tr = await getTranslations();
  const key = keyOf(number);
  if (!key)
    return actionError(tr("sales.orderAcceptanceActions.invalidNumber"));
  const authz = await checkPermission("order_acceptance", "UPDATE");
  if (!authz.ok) return actionError(authz.error);
  if (!(await acceptanceInScope(authz.access, authz.userId, key))) {
    return actionError(tr("sales.orderAcceptanceActions.scopeDenied"));
  }
  try {
    const prior = await prisma.orderAcceptance.findUnique({
      where: { docRef: key.docRef },
      select: { status: true },
    });
    if (!prior)
      return actionError(tr("sales.orderAcceptanceActions.targetNotFound"));
    if (prior.status !== "IMPORT") {
      return actionError(
        tr("sales.orderAcceptanceActions.onlyImportCanTakeOverManually"),
      );
    }
    await prisma.orderAcceptance.update({
      where: { docRef: key.docRef },
      // 抽出済みの値があればそれを残したまま編集させる（0 からとは限らない）。
      data: { status: "DRAFT", extractError: null },
    });
    await recordAudit({
      action: "UPDATE",
      tableName: "order_acceptances",
      recordId: number,
      before: { status: "IMPORT" },
      after: {
        status: "DRAFT",
        note: tr("sales.orderAcceptanceActions.takenOverManually"),
      },
    });
    revalidate(number);
    return actionOk();
  } catch (e) {
    return actionError(
      prismaErrorMessage(
        e,
        tr("sales.orderAcceptanceActions.takeOverFailed"),
        tr,
      ),
    );
  }
}

// ── 下書き保存（DRAFT のみ） ─────────────────────────────────────────────────

/** ヘッダ + 明細（全置換）を保存する。DRAFT のみ。 */
export async function saveDraft(
  number: string,
  payload: OrderAcceptanceDraftInput,
): Promise<ActionResult> {
  const tr = await getTranslations();
  const key = keyOf(number);
  if (!key)
    return actionError(tr("sales.orderAcceptanceActions.invalidNumber"));
  const parsed = draftInputSchema(tr).safeParse(payload);
  if (!parsed.success) {
    return actionError(
      parsed.error.issues[0]?.message ?? tr("common.invalidInput"),
    );
  }
  const authz = await checkPermission("order_acceptance", "UPDATE");
  if (!authz.ok) return actionError(authz.error);
  if (!(await acceptanceInScope(authz.access, authz.userId, key))) {
    return actionError(tr("sales.orderAcceptanceActions.scopeDenied"));
  }
  const v = parsed.data;
  try {
    const prior = await prisma.orderAcceptance.findUnique({
      where: { docRef: key.docRef },
      select: {
        status: true,
        ownCompanyId: true,
        customerBpId: true,
        salesRepId: true,
        customerProvidesDeliveryNote: true,
        customerOrderRef: true,
        orderDate: true,
        notes: true,
        // 学習（match_aliases）に使う: 抽出された社名と、保存前の突合状態。
        extracted: true,
        // 学習（match_aliases）の突き合わせに使う保存前の状態。品目統合
        // 第 3 段で学習の行き先も **items.id** になったので、旧 product_id
        // ではなく item_id を読む。
        items: { select: { itemId: true, productText: true } },
      },
    });
    if (!prior)
      return actionError(tr("sales.orderAcceptanceActions.targetNotFound"));
    const refsError = await lineRefsError(tr, v.items);
    if (refsError) return actionError(refsError);
    const companyError = await lineCompanyError(
      tr,
      prior.ownCompanyId,
      v.items,
    );
    if (companyError) return actionError(companyError);
    // 明細の品目が種別と噛み合っているか（他社製品は売り物にならない・
    // 再研磨の行は再研磨の品目を指し、工具は工具の欄に載る）。
    const itemError = await salesLineItemError(v.items, tr);
    if (itemError) return actionError(itemError);
    const customerBpId = trimOrNull(v.customerBpId);
    // 価格表どおりの行の単価はここで確定する（クライアントの表示値は読まない）。
    // 顧客が変わった保存でも、新しい顧客の価格表で解決し直される。
    const creates = buildItemCreates(
      await applyPriceListPrices(customerBpId, prior.ownCompanyId, v.items, tr),
    );
    const salesRepId = await resolveSalesRepId(
      v.salesRepId,
      customerBpId,
      prior.customerBpId,
    );
    const quoteLink = await quoteLinkOf(v.quoteNumber);
    let blocked: string | null = null;
    await prisma.$transaction(async (tx) => {
      // ラインチェック: 確定済みの明細は変更させない。tx 内で読むことで
      // 判定と削除の間に確定が割り込むのを防ぐ（判定は order-line-core に集約）。
      const lines = await tx.orderLine.findMany({
        where: { acceptance: { docRef: key.docRef } },
        select: { status: true, branch: true, isLocked: true },
      });
      blocked = linesReplaceBlockReason(prior.status, lines);
      if (blocked) return;
      await tx.orderLine.deleteMany({
        where: { acceptance: { docRef: key.docRef } },
      });
      await tx.orderAcceptance.update({
        where: { docRef: key.docRef },
        data: {
          customerBpId,
          salesRepId,
          customerProvidesDeliveryNote: v.customerProvidesDeliveryNote,
          customerOrderRef: trimOrNull(v.customerOrderRef),
          quoteId: quoteLink.quoteId,
          orderDate: v.orderDate ? new Date(v.orderDate) : null,
          notes: trimOrNull(v.notes),
          items: { create: creates },
        },
      });
    });
    if (blocked) return actionError(blocked);
    await recordAudit({
      action: "UPDATE",
      tableName: "order_acceptances",
      recordId: number,
      before: {
        customerBpId: prior.customerBpId,
        salesRepId: prior.salesRepId,
        customerProvidesDeliveryNote: prior.customerProvidesDeliveryNote,
        customerOrderRef: prior.customerOrderRef,
        orderDate: prior.orderDate?.toISOString().slice(0, 10) ?? null,
        notes: prior.notes,
      },
      after: {
        customerBpId,
        salesRepId,
        customerProvidesDeliveryNote: v.customerProvidesDeliveryNote,
        customerOrderRef: trimOrNull(v.customerOrderRef),
        orderDate: v.orderDate,
        notes: trimOrNull(v.notes),
        // 配送は明細ごと（§8）— 明細の全置換は下の order_lines 監査行を
        // 読まないと追えないため、ここでは件数だけ残す。
        itemCount: creates.length,
      },
    });

    // 人が手で結び付けた「印字された表記 → マスタ」を覚える（次の取込で効く）。
    // 保存そのものは終わっている — 学習で失敗しても書類は保存済みのまま。
    // 学習の target は **items.id**（app.match_aliases の target_type =
    // 'items'）。画面が送ってくる itemId をそのまま渡す — 品目統合 第 3 段で
    // 突合側も品目へ移ったので、もう旧 id へ戻す必要が無い。
    await saveAliasLearnings(
      aliasLearnings({
        extractedCustomerName: normalizeExtraction(prior.extracted)
          .customerName,
        customer: { before: prior.customerBpId, after: customerBpId },
        items: {
          before: prior.items.map((it) => ({
            productText: it.productText,
            itemId: it.itemId != null ? String(it.itemId) : null,
          })),
          after: v.items.map((it) => ({
            productText: it.productText,
            itemId: it.itemId ? String(Number(it.itemId)) : null,
          })),
        },
      }),
      authz.userId,
    );

    revalidate(number);
    return actionOk();
  } catch (e) {
    return actionError(
      prismaErrorMessage(
        e,
        tr("sales.orderAcceptanceActions.saveDraftFailed"),
        tr,
      ),
    );
  }
}

// ── 承認フロー ───────────────────────────────────────────────────────────────

/**
 * 承認依頼 — DRAFT → REQUESTED（確定と同じ完成条件が要る: 顧客特定 +
 * 明細 1 件以上 + 全行の製品特定・単価入力 — lib/order-acceptance-readiness）。
 *
 * §2 価格照合（監査 P0-8）: 明細単価を価格表と突合し、差異がある場合は
 * `acknowledgePriceDiff: true`（UI の確認モーダル経由）なしには依頼できない。
 * 確認済みで依頼したときは監査ログに差異内容を残す。
 */
export async function submitForApproval(
  number: string,
  acknowledgePriceDiff = false,
): Promise<ActionResult<{ approvedWithoutFlow: true } | undefined>> {
  const tr = await getTranslations();
  const key = keyOf(number);
  if (!key)
    return actionError(tr("sales.orderAcceptanceActions.invalidNumber"));
  const authz = await checkPermission("order_acceptance", "UPDATE");
  if (!authz.ok) return actionError(authz.error);
  if (!(await acceptanceInScope(authz.access, authz.userId, key))) {
    return actionError(tr("sales.orderAcceptanceActions.scopeDenied"));
  }
  try {
    const prior = await prisma.orderAcceptance.findUnique({
      where: { docRef: key.docRef },
      select: {
        status: true,
        customerBpId: true,
        items: {
          orderBy: { sortOrder: "asc" },
          select: {
            itemId: true,
            quantity: true,
            unitPrice: true,
            deliveryMethod: true,
            endUserBpId: true,
            orderType: true,
            toolItemId: true,
            item: { select: { isExternalProduct: true } },
          },
        },
      },
    });
    if (!prior)
      return actionError(tr("sales.orderAcceptanceActions.targetNotFound"));
    if (prior.status !== "DRAFT") {
      return actionError(
        tr("sales.orderAcceptanceActions.onlyDraftCanRequestApproval"),
      );
    }
    // 確定と同じ完成条件を入口で確かめる（lib/order-acceptance-readiness）。
    // 画面のボタンも同じ判定で押せなくなっているので、ここに来るのは
    // 古い画面からの依頼だけ。
    const readiness = acceptanceReadiness(
      {
        customerBpId: prior.customerBpId,
        items: prior.items.map((it) => ({
          itemId: it.itemId,
          quantity: it.quantity,
          unitPrice: it.unitPrice == null ? null : Number(it.unitPrice),
          deliveryMethod: it.deliveryMethod,
          endUserBpId: it.endUserBpId,
          orderType: it.orderType,
          isExternalProduct: it.item?.isExternalProduct ?? false,
          toolItemId: it.toolItemId,
        })),
      },
      tr,
    );
    if (!readiness.ok) {
      return actionError(
        tr("sales.orderAcceptanceActions.readinessIssues", {
          summary: readinessSummary(readiness.issues, tr),
        }),
      );
    }
    // 価格照合はサーバー側で必ず再計算する（クライアント表示値は信用しない）。
    const priceCheck = await checkAcceptancePrices(key);
    const diffLines = priceDiffSummary(priceCheck, tr);
    // 上書きは止めない（人が宣言した意図なので）。ただし承認するのは
    // 「価格表どおり」ではなくその単価なので、監査行には必ず残す。
    const overrideLines = priceOverrideSummary(priceCheck, tr);
    if (priceCheck.diffCount > 0 && !acknowledgePriceDiff) {
      return actionError(
        tr("sales.orderAcceptanceActions.priceDiffFound", {
          diffs: diffLines.join(" / "),
        }),
      );
    }
    // フローが無いと依頼を出しても誰も承認できないので、状態を変える前に確かめる
    const need = await approvalNeed("order_acceptances");
    if (need.kind === "blocked") return actionError(need.error);
    if (need.kind === "skip") {
      // 承認設定で OFF — 依頼を作らず、最終承認と同じ状態（APPROVED）へ直接進める。
      // 依頼時の価格差異・上書きの記録は承認ありのときと同じく監査行に残す。
      const applied = await applyFinalApproval(number, key, "DRAFT", {
        note: tr("approvals.policy.skippedNote"),
        ...(priceCheck.diffCount > 0
          ? {
              priceDiffNote: tr(
                "sales.orderAcceptanceActions.priceDiffAcknowledgedNote",
                { count: priceCheck.diffCount },
              ),
              priceDiffs: diffLines,
            }
          : {}),
        ...(priceCheck.overrideCount > 0
          ? { priceOverrides: overrideLines }
          : {}),
      });
      if (!applied) {
        return actionError(
          tr("sales.orderAcceptanceActions.onlyDraftCanRequestApproval"),
        );
      }
      return actionOk({ approvedWithoutFlow: true });
    }
    // 1 段目の承認依頼を作る（PD03 横断表示・承認記録の紐付け先）。
    // **状態より先に依頼を作る** — 逆順だと依頼の作成が失敗したとき、書類だけが
    // 承認依頼中のまま誰の承認一覧にも出ない（承認も差し戻しもできず動かせない）。
    // 依頼だけが残った側は startApprovalFlow が二重依頼を成功として吸収するので、
    // もう一度依頼を押せば状態が追いつく。
    // 独自値（価格表どおりでない単価 — 上書き・確認済みの差異・価格表なし・
    // 数量段階なし）が 1 行でもあれば、独自値の追加承認の段を後ろに足す
    // （承認設定 CA11。段が無ければ何も足さない）。
    const customValueLines = customValueSummary(priceCheck, tr);
    const started = await startApprovalFlow({
      targetType: "order_acceptances",
      targetId: number,
      customValues: customValueLines.length > 0,
    });
    if (!started.ok)
      return actionError(started.error ?? tr("common.approvalRequestFailed"));
    await prisma.orderAcceptance.update({
      where: { docRef: key.docRef },
      data: { status: "REQUESTED" },
    });
    await recordAudit({
      action: "UPDATE",
      tableName: "order_acceptances",
      recordId: number,
      before: { status: "DRAFT" },
      after: {
        status: "REQUESTED",
        ...(priceCheck.diffCount > 0
          ? {
              note: tr(
                "sales.orderAcceptanceActions.priceDiffAcknowledgedNote",
                {
                  count: priceCheck.diffCount,
                },
              ),
              priceDiffs: diffLines,
            }
          : {}),
        ...(priceCheck.overrideCount > 0
          ? { priceOverrides: overrideLines }
          : {}),
        ...(customValueLines.length > 0
          ? { customValues: customValueLines }
          : {}),
      },
    });
    revalidate(number);
    return actionOk();
  } catch (e) {
    return actionError(
      prismaErrorMessage(e, tr("common.approvalRequestFailed"), tr),
    );
  }
}

/**
 * 最終承認で書類が行き着く状態（APPROVED）を当てる。承認フローの最終段と、
 * 承認設定で OFF のときの依頼（承認なし）の両方がここを通る。
 *
 * - from = "REQUESTED"（最終承認）: 従来どおり無条件に更新する。
 * - from = "DRAFT"（承認なし）: 依頼の判定後に状態が動いていないことを条件に
 *   更新し、動いていれば false を返す（二重押しで監査行を重ねない）。
 */
async function applyFinalApproval(
  number: string,
  key: DocKey,
  from: "REQUESTED" | "DRAFT",
  extraAfter?: Record<string, unknown>,
): Promise<boolean> {
  if (from === "REQUESTED") {
    await prisma.orderAcceptance.update({
      where: { docRef: key.docRef },
      data: { status: "APPROVED" },
    });
  } else {
    const res = await prisma.orderAcceptance.updateMany({
      where: { docRef: key.docRef, status: "DRAFT" },
      data: { status: "APPROVED" },
    });
    if (res.count === 0) return false;
  }
  await recordAudit({
    action: "UPDATE",
    tableName: "order_acceptances",
    recordId: number,
    before: { status: from },
    after: { status: "APPROVED", ...(extraAfter ?? {}) },
  });
  // 注文請書は承認で社外に出せる状態になる — ここが「発行」に当たる
  // （ポータルに出たら PORTAL は済み。lib/document-dispatch.ts onIssued）。
  const actorId = await getCurrentActorId();
  if (actorId) await onIssued("order_acceptances", key.docRef, actorId);
  revalidate(number);
  return true;
}

/** 承認 — 現在の段に承認を記録し、全段通過で APPROVED。 */
export async function approveAcceptance(number: string): Promise<ActionResult> {
  const tr = await getTranslations();
  const key = keyOf(number);
  if (!key)
    return actionError(tr("sales.orderAcceptanceActions.invalidNumber"));
  const authz = await checkApprovalDocAccess("order_acceptance");
  if (!authz.ok) return actionError(authz.error);
  if (!(await acceptanceInScope(authz.access, authz.userId, key))) {
    return actionError(tr("sales.orderAcceptanceActions.scopeDenied"));
  }
  try {
    const prior = await prisma.orderAcceptance.findUnique({
      where: { docRef: key.docRef },
      select: { status: true },
    });
    if (!prior)
      return actionError(tr("sales.orderAcceptanceActions.targetNotFound"));
    if (prior.status !== "REQUESTED") {
      return actionError(tr("sales.orderAcceptanceActions.notPendingApproval"));
    }
    const acted = await actOnCurrentStep({
      targetType: "order_acceptances",
      targetId: number,
      action: "APPROVED",
    });
    if (!acted.ok)
      return actionError(acted.error ?? tr("common.noApprovalPermission"));
    // 全段を通過して初めて APPROVED。途中の段は REQUESTED のまま進む。
    if (!acted.flowCompleted) {
      await recordAudit({
        action: "UPDATE",
        tableName: "order_acceptances",
        recordId: number,
        after: {
          note: acted.stepClosed
            ? tr("common.approvalNextStep")
            : tr("common.approvalRemainingMembers", {
                count: acted.remaining,
              }),
        },
      });
      revalidate(number);
      return actionOk();
    }
    await applyFinalApproval(number, key, "REQUESTED");
    return actionOk();
  } catch (e) {
    return actionError(prismaErrorMessage(e, tr("common.couldNotApprove"), tr));
  }
}

/** 差し戻し — REQUESTED → DRAFT（理由必須）。 */
export async function rejectAcceptance(
  number: string,
  reason: string,
): Promise<ActionResult> {
  const tr = await getTranslations();
  const key = keyOf(number);
  if (!key)
    return actionError(tr("sales.orderAcceptanceActions.invalidNumber"));
  const trimmed = reason.trim();
  if (!trimmed) return actionError(tr("common.enterAReasonForSendingIt"));
  const authz = await checkApprovalDocAccess("order_acceptance");
  if (!authz.ok) return actionError(authz.error);
  if (!(await acceptanceInScope(authz.access, authz.userId, key))) {
    return actionError(tr("sales.orderAcceptanceActions.scopeDenied"));
  }
  try {
    const prior = await prisma.orderAcceptance.findUnique({
      where: { docRef: key.docRef },
      select: { status: true },
    });
    if (!prior)
      return actionError(tr("sales.orderAcceptanceActions.targetNotFound"));
    if (prior.status !== "REQUESTED") {
      return actionError(tr("sales.orderAcceptanceActions.notPendingApproval"));
    }
    const acted = await actOnCurrentStep({
      targetType: "order_acceptances",
      targetId: number,
      action: "REJECTED",
      comment: trimmed,
    });
    if (!acted.ok) {
      return actionError(acted.error ?? tr("common.noSendBackPermission"));
    }
    await prisma.orderAcceptance.update({
      where: { docRef: key.docRef },
      data: { status: "DRAFT" },
    });
    await recordAudit({
      action: "UPDATE",
      tableName: "order_acceptances",
      recordId: number,
      before: { status: "REQUESTED" },
      after: { status: "DRAFT", rejectReason: trimmed },
    });
    revalidate(number);
    return actionOk();
  } catch (e) {
    return actionError(
      prismaErrorMessage(e, tr("common.couldNotSendItBack"), tr),
    );
  }
}

// ── 注文確定（APPROVED → COMPLETED） ────────────────────────────────────────

/**
 * 注文確定 — 明細ごとに注文明細（order_lines）を作成する。
 * 枝番 branch = 1..N を採番する（明細番号 ORD-…-NN は DB が導出する）。
 * 全明細が製品特定済み + 単価入力済みであることが必要。
 */
export async function confirmOrderLines(
  number: string,
): Promise<ActionResult<{ numbers: string[] }>> {
  const tr = await getTranslations();
  const key = keyOf(number);
  if (!key)
    return actionError(tr("sales.orderAcceptanceActions.invalidNumber"));
  const authz = await checkPermission("order_acceptance", "CREATE");
  if (!authz.ok) return actionError(authz.error);
  if (!(await acceptanceInScope(authz.access, authz.userId, key))) {
    return actionError(tr("sales.orderAcceptanceActions.scopeDenied"));
  }
  const onlyApprovedCanConfirm = tr(
    "sales.orderAcceptanceActions.onlyApprovedCanConfirm",
  );
  try {
    const prior = await prisma.orderAcceptance.findUnique({
      where: { docRef: key.docRef },
      include: {
        items: {
          orderBy: { sortOrder: "asc" },
          include: { item: { select: { isExternalProduct: true } } },
        },
      },
    });
    if (!prior)
      return actionError(tr("sales.orderAcceptanceActions.targetNotFound"));
    if (prior.status !== "APPROVED") {
      return actionError(onlyApprovedCanConfirm);
    }
    // 承認依頼と同じ完成条件（lib/order-acceptance-readiness）。通常は
    // 依頼の時点で満たされているが、承認中に明細が壊れる筋道が無いとは
    // 言い切れないので確定の直前にも確かめる。
    const readiness = acceptanceReadiness(
      {
        customerBpId: prior.customerBpId,
        items: prior.items.map((it) => ({
          itemId: it.itemId,
          quantity: it.quantity,
          unitPrice: it.unitPrice == null ? null : Number(it.unitPrice),
          deliveryMethod: it.deliveryMethod,
          endUserBpId: it.endUserBpId,
          orderType: it.orderType,
          isExternalProduct: it.item?.isExternalProduct ?? false,
          toolItemId: it.toolItemId,
        })),
      },
      tr,
    );
    if (!readiness.ok) {
      return actionError(
        tr("sales.orderAcceptanceActions.confirmIssues", {
          summary: readinessSummary(readiness.issues, tr),
        }),
      );
    }

    const completedAt = new Date();
    await prisma.$transaction(async (tx) => {
      // 二重確定ガード — APPROVED の行だけを原子的に COMPLETED へ。
      const updated = await tx.orderAcceptance.updateMany({
        where: { docRef: key.docRef, status: "APPROVED" },
        data: { status: "COMPLETED", completedAt },
      });
      if (updated.count === 0) {
        throw new Error(onlyApprovedCanConfirm);
      }
      // 明細行はすでに存在する — 確定は「枝番の採番 + 金額の凍結」だけ。
      // sortOrder 順に 1..N。以後 branch は不変（公開番号 ORD-…-NN の一部）。
      const branches = nextBranches(0, prior.items.length);
      for (const [i, it] of prior.items.entries()) {
        // 印字番号の基数（marking_base）はここでは書かない — branch が入る
        // この更新で DB のトリガーが専用 SEQUENCE から振る（マイグレーション
        // 20261126180000_order_line_marking_number）。
        await tx.orderLine.update({
          where: { id: it.id },
          data: {
            branch: branches[i],
            status: "CONFIRMED",
            confirmedAt: completedAt,
            // 金額はサーバー側で計算し、この時点で凍結する。
            amount: it.quantity * Number(it.unitPrice),
          },
        });
      }
      // 参照元の見積書の状態は変えない（ACCEPTED は廃止 — 受諾したかどうかは
      // この注文請書自体が下流の「次の書類へ」として見積詳細に出る）。
    });

    // 明細番号と参照（line_ref）は枝番が入った時点で DB が導出する — 読み直す。
    const confirmed = await prisma.orderLine.findMany({
      where: { id: { in: prior.items.map((it) => it.id) } },
      select: { id: true, lineRef: true },
    });
    const lineIdOf = new Map(
      confirmed.map((l) => [l.id, orderLineIdOf(l)] as const),
    );
    // 明細の id（CKK~ORD-…-NN）— 枝番順（= sortOrder 順）。
    const numbers = prior.items
      .map((it) => lineIdOf.get(it.id) ?? null)
      .filter((n): n is string => n != null);
    for (const it of prior.items) {
      const lineId = lineIdOf.get(it.id);
      if (!lineId) continue;
      await recordAudit({
        action: "CREATE",
        tableName: "order_lines",
        recordId: lineId,
        after: {
          note: tr("sales.orderAcceptanceActions.orderLineConfirmedNote", {
            number: docNo(number),
          }),
          customerBpId: prior.customerBpId,
          itemId: it.itemId,
          orderType: it.orderType,
          quantity: it.quantity,
          unitPrice: Number(it.unitPrice),
          status: "CONFIRMED",
        },
      });
    }
    await recordAudit({
      action: "UPDATE",
      tableName: "order_acceptances",
      recordId: number,
      before: { status: "APPROVED" },
      after: { status: "COMPLETED", orderLines: numbers.map(docNo) },
    });
    revalidate(number);
    revalidatePath(SALES_ORDERS_PATH);
    return actionOk({ numbers });
  } catch (e) {
    if (e instanceof Error && e.message === onlyApprovedCanConfirm) {
      return actionError(e.message);
    }
    return actionError(
      prismaErrorMessage(
        e,
        tr("sales.orderAcceptanceActions.confirmFailed"),
        tr,
      ),
    );
  }
}

/** アーカイブ — COMPLETED → ARCHIVED。 */
export async function archiveAcceptance(number: string): Promise<ActionResult> {
  const tr = await getTranslations();
  const key = keyOf(number);
  if (!key)
    return actionError(tr("sales.orderAcceptanceActions.invalidNumber"));
  const authz = await checkPermission("order_acceptance", "UPDATE");
  if (!authz.ok) return actionError(authz.error);
  if (!(await acceptanceInScope(authz.access, authz.userId, key))) {
    return actionError(tr("sales.orderAcceptanceActions.scopeDenied"));
  }
  try {
    const updated = await prisma.orderAcceptance.updateMany({
      where: { ...key, status: "COMPLETED" },
      data: { status: "ARCHIVED", archivedAt: new Date() },
    });
    if (updated.count === 0) {
      return actionError(
        tr("sales.orderAcceptanceActions.onlyCompletedCanArchive"),
      );
    }
    await recordAudit({
      action: "UPDATE",
      tableName: "order_acceptances",
      recordId: number,
      before: { status: "COMPLETED" },
      after: { status: "ARCHIVED" },
    });
    revalidate(number);
    return actionOk();
  } catch (e) {
    return actionError(
      prismaErrorMessage(
        e,
        tr("sales.orderAcceptanceActions.archiveFailed"),
        tr,
      ),
    );
  }
}

// ── 手入力作成（MANUAL） ─────────────────────────────────────────────────────

/** 手入力の注文請書を DRAFT で作成する（source = MANUAL）。 */
export async function createManualAcceptance(
  payload: OrderAcceptanceManualInput,
): Promise<ActionResult<{ number: string }>> {
  const tr = await getTranslations();
  const parsed = manualInputSchema(tr).safeParse(payload);
  if (!parsed.success) {
    return actionError(
      parsed.error.issues[0]?.message ?? tr("common.invalidInput"),
    );
  }
  const authz = await checkPermission("order_acceptance", "CREATE");
  if (!authz.ok) return actionError(authz.error);
  const v = parsed.data;
  try {
    const refsError = await lineRefsError(tr, v.items);
    if (refsError) return actionError(refsError);
    const actor = await getCurrentActorId();
    const quoteLink = await quoteLinkOf(v.quoteNumber);
    // 新規は必ず顧客が変わる（prior = null）ので、未指定なら主担当が入る。
    const salesRepId = await resolveSalesRepId(
      v.salesRepId,
      v.customerBpId,
      null,
    );
    // 発行元の自社法人 — 作成時に決めて以後は変えない（lib/doc-company-core.ts）。
    const company = await companyForAcceptance({
      linePlantIds: v.items.map((it) => it.assignedPlantId),
      quoteKey: quoteLink.key,
    });
    if (company.ownCompanyId != null) {
      const companyError = await lineCompanyError(
        tr,
        company.ownCompanyId,
        v.items,
      );
      if (companyError) return actionError(companyError);
    }
    // 番号は DB が払い出す（INSERT トリガー）— 作った行から読み戻す。
    const created = await prisma.orderAcceptance.create({
      data: {
        ...company,
        status: "DRAFT",
        source: "MANUAL",
        customerBpId: v.customerBpId,
        salesRepId,
        customerProvidesDeliveryNote: v.customerProvidesDeliveryNote,
        customerOrderRef: trimOrNull(v.customerOrderRef),
        quoteId: quoteLink.quoteId,
        orderDate: v.orderDate ? new Date(v.orderDate) : null,
        notes: trimOrNull(v.notes),
        createdBy: actor,
        items: {
          create: buildItemCreates(
            await applyPriceListPrices(
              v.customerBpId,
              company.ownCompanyId,
              v.items,
              tr,
            ),
          ),
        },
      },
      select: { docRef: true },
    });
    const number = docIdOf(created);
    await recordAudit({
      action: "CREATE",
      tableName: "order_acceptances",
      recordId: number,
      after: {
        note: tr("sales.orderAcceptanceActions.createdManually"),
        customerBpId: v.customerBpId,
        salesRepId,
        itemCount: v.items.length,
        status: "DRAFT",
      },
    });
    revalidate(number);
    return actionOk({ number });
  } catch (e) {
    return actionError(
      prismaErrorMessage(
        e,
        tr("sales.orderAcceptanceActions.createFailed"),
        tr,
      ),
    );
  }
}

// ── キャンセル済みからの作り直し ────────────────────────────────────────────

/**
 * キャンセル済みの注文請書から、内容を引き継いだ新しい下書きを作る。
 *
 * **確定済みの請書を直す唯一の手順**がこれ。明細は確定後は編集できない
 * （lib/order-line-check.ts）ので、内容を変えたければ 請書ごとキャンセル →
 * ここで作り直す、という流れになる。キャンセルは配下の未着手指示書も連鎖で
 * 止めている（lib/order-line-cancel.ts）ので、作り直した側で改めて手配する。
 *
 * ★ **紐付けを残す**（replaces_id）。これが無いと、
 *   キャンセルした請書は指示書も出荷も無い行き止まりに見え、「あの注文は
 *   どうなったのか」を追う手段が監査ログしか無くなる。
 *
 * ★ **単価は引き継いだ値をそのまま持ってくる**（価格表を引き直さない）。
 *   作り直しは「同じ注文をもう一度起こす」操作で、値段を変える操作ではない。
 *   価格表が動いていたら、確定時の価格差異チェックが従来どおり知らせる。
 *   人が明示的に上書きした行（priceOverridden）も、その意図ごと引き継ぐ。
 *
 * 引き継がないもの: 枝番・ロット番号・金額・確定日時（未確定の下書きに戻す）、
 * 取込元ファイルと抽出結果（原本は元の請書に付いたまま — 同じ PDF を 2 通に
 * ぶら下げると、どちらが取込の結果なのか読めなくなる）。
 */
export async function recreateFromCancelledAcceptance(
  number: string,
): Promise<ActionResult<{ number: string }>> {
  const tr = await getTranslations();
  const authz = await checkPermission("order_acceptance", "CREATE");
  if (!authz.ok) return actionError(authz.error);
  const key = keyOf(number);
  if (!key) return actionError(tr("common.invalidInput"));

  const source = await prisma.orderAcceptance.findUnique({
    where: { docRef: key.docRef },
    include: { items: { orderBy: { sortOrder: "asc" } } },
  });
  if (!source) return actionError(tr("common.targetNotFound"));
  if (source.status !== "CANCELLED") {
    return actionError(
      tr("sales.orderAcceptanceActions.onlyCancelledCanBeRecreated"),
    );
  }
  if (!source.customerBpId) {
    return actionError(tr("sales.orderAcceptances.selectACustomer"));
  }

  try {
    const actor = await getCurrentActorId();
    // 顧客は変わらないので、引き継いだ担当をそのまま使う（resolveSalesRepId は
    // 「顧客が変わったときだけ主担当を入れる」— 空で引き継いだなら空のまま）。
    const salesRepId = await resolveSalesRepId(
      source.salesRepId,
      source.customerBpId,
      source.customerBpId,
    );
    // 番号は DB が払い出す（INSERT トリガー）— 作った行から読み戻す。
    const created = await prisma.orderAcceptance.create({
      data: {
        status: "DRAFT",
        // 原本の PDF は元の請書に残す。作り直した側は人が起こしたもの。
        source: "MANUAL",
        // 作り直した請書は元の請書の発行元を継ぐ（同じ注文の続き）。
        ownCompanyId: source.ownCompanyId,
        replacesId: source.id,
        customerBpId: source.customerBpId,
        customerBranchBpId: source.customerBranchBpId,
        salesRepId,
        customerProvidesDeliveryNote: source.customerProvidesDeliveryNote,
        customerOrderRef: source.customerOrderRef,
        quoteId: source.quoteId,
        orderDate: source.orderDate,
        currency: source.currency,
        notes: source.notes,
        createdBy: actor,
        items: {
          // 配送（§8）も明細ごと引き継ぐ — 作り直しは「同じ注文をもう一度
          // 起こす」操作なので、行ごとに違っていた届け先もそのまま持ってくる。
          create: source.items.map((it, i) => ({
            itemId: it.itemId,
            // 再研磨の行は「何を研ぐか」（顧客の工具）も明細が持つ。落とすと
            // 作り直した請書が regrindToolNotSelected で確定できなくなる。
            toolItemId: it.toolItemId,
            productText: it.productText,
            orderType: it.orderType,
            quantity: it.quantity,
            unitPrice: it.unitPrice,
            priceOverridden: it.priceOverridden,
            deliveryDate: it.deliveryDate,
            shipToBpId: it.shipToBpId,
            deliveryMethod: it.deliveryMethod,
            endUserBpId: it.endUserBpId,
            assignedPlantId: it.assignedPlantId,
            shippingWorkLocationId: it.shippingWorkLocationId,
            notes: it.notes,
            sortOrder: i,
          })),
        },
      },
      select: { docRef: true },
    });
    const newNumber = docIdOf(created);

    await recordAudit({
      action: "CREATE",
      tableName: "order_acceptances",
      recordId: newNumber,
      after: {
        note: tr("sales.orderAcceptanceActions.recreatedFromCancelled", {
          number: docNo(number),
        }),
        replaces: docNo(number),
        customerBpId: source.customerBpId,
        itemCount: source.items.length,
        status: "DRAFT",
      },
    });
    // 元の請書にも残す — 「この請書は作り直された」を元の履歴から読めるように。
    await recordAudit({
      action: "UPDATE",
      tableName: "order_acceptances",
      recordId: number,
      after: {
        note: tr("sales.orderAcceptanceActions.recreatedAs", {
          number: docNo(newNumber),
        }),
        replacedBy: docNo(newNumber),
      },
    });
    revalidate(number);
    revalidate(newNumber);
    return actionOk({ number: newNumber });
  } catch (e) {
    return actionError(
      prismaErrorMessage(
        e,
        tr("sales.orderAcceptanceActions.createFailed"),
        tr,
      ),
    );
  }
}

// ── 注文請書キャンセル（承認フロー） ────────────────────────────────────────
//
// 確定済み（COMPLETED）の注文請書は明細単位ではキャンセルできない。
// キャンセルは注文請書ごと依頼し、承認設定（CA11）の「注文請書キャンセル」
// フローを通す（1 段も無ければ即適用）。対象は依頼行
// （order_acceptance_cancel_requests の id）。実体は lib/order-acceptance-cancel.ts。

/** キャンセル依頼 — 承認設定があれば保留、無ければ即適用。理由必須。 */
export async function requestAcceptanceCancel(
  number: string,
  reason: string,
): Promise<ActionResult<{ pending: boolean }>> {
  const tr = await getTranslations();
  const key = keyOf(number);
  if (!key)
    return actionError(tr("sales.orderAcceptanceActions.invalidNumber"));
  const authz = await checkPermission("order_acceptance", "UPDATE");
  if (!authz.ok) return actionError(authz.error);
  if (!(await acceptanceInScope(authz.access, authz.userId, key))) {
    return actionError(tr("sales.orderAcceptanceActions.scopeDenied"));
  }
  try {
    const result = await submitAcceptanceCancelRequest({ key, reason });
    if (!result.ok) {
      return actionError(
        result.errors?.join(" / ") ??
          tr("sales.orderAcceptanceActions.cancelRequestFailed"),
      );
    }
    revalidate(number);
    revalidatePath(SALES_ORDERS_PATH);
    return actionOk({ pending: result.pending ?? false });
  } catch (e) {
    return actionError(
      prismaErrorMessage(
        e,
        tr("sales.orderAcceptanceActions.cancelRequestSubmitFailed"),
        tr,
      ),
    );
  }
}

/** キャンセル依頼を承認する。最終承認なら、その場でキャンセルを適用する。 */
export async function approveAcceptanceCancel(
  requestId: string,
): Promise<ActionResult<{ completed: boolean; applied: boolean }>> {
  const tr = await getTranslations();
  const authz = await checkApprovalDocAccess("order_acceptance");
  if (!authz.ok) return actionError(authz.error);
  const row = await prisma.orderAcceptanceCancelRequest.findUnique({
    where: { id: requestId },
    select: { status: true, acceptance: { select: { docRef: true } } },
  });
  if (!row)
    return actionError(
      tr("sales.orderAcceptanceActions.targetCancelRequestNotFound"),
    );
  if (row.status !== "PENDING") {
    return actionError(
      tr("sales.orderAcceptanceActions.cancelRequestNotPending"),
    );
  }
  const key: DocKey = { docRef: row.acceptance.docRef };
  if (!(await acceptanceInScope(authz.access, authz.userId, key))) {
    return actionError(tr("sales.orderAcceptanceActions.scopeDenied"));
  }
  try {
    const acted = await actOnCurrentStep({
      targetType: "order_acceptance_cancel_requests",
      targetId: requestId,
      action: "APPROVED",
    });
    if (!acted.ok)
      return actionError(acted.error ?? tr("common.noApprovalPermission"));

    const number = docIdOf(key);
    if (!acted.flowCompleted) {
      revalidate(number);
      return actionOk({ completed: false, applied: false });
    }

    // 最終承認 — ここで初めてキャンセルを当てる（承認依頼中の間に前提が変わって
    // いれば同じ検証で弾かれ、FAILED として残る）。
    const applied = await applyApprovedAcceptanceCancel(requestId);
    revalidate(number);
    revalidatePath(SALES_ORDERS_PATH);
    if (!applied.ok) {
      return actionError(
        applied.errors?.join(" / ") ??
          tr("sales.orderAcceptanceActions.cancelApplyFailed"),
      );
    }
    return actionOk({ completed: true, applied: true });
  } catch (e) {
    return actionError(prismaErrorMessage(e, tr("common.couldNotApprove"), tr));
  }
}

/** キャンセル依頼を差し戻す（注文請書は変わらないまま閉じる）。 */
export async function rejectAcceptanceCancel(
  requestId: string,
  reason: string,
): Promise<ActionResult> {
  const tr = await getTranslations();
  const authz = await checkApprovalDocAccess("order_acceptance");
  if (!authz.ok) return actionError(authz.error);
  const trimmed = reason.trim();
  if (!trimmed) return actionError(tr("common.enterAReasonForSendingIt"));
  const row = await prisma.orderAcceptanceCancelRequest.findUnique({
    where: { id: requestId },
    select: { status: true, acceptance: { select: { docRef: true } } },
  });
  if (!row)
    return actionError(
      tr("sales.orderAcceptanceActions.targetCancelRequestNotFound"),
    );
  if (row.status !== "PENDING") {
    return actionError(
      tr("sales.orderAcceptanceActions.cancelRequestNotPending"),
    );
  }
  const key: DocKey = { docRef: row.acceptance.docRef };
  if (!(await acceptanceInScope(authz.access, authz.userId, key))) {
    return actionError(tr("sales.orderAcceptanceActions.scopeDenied"));
  }
  try {
    const acted = await actOnCurrentStep({
      targetType: "order_acceptance_cancel_requests",
      targetId: requestId,
      action: "REJECTED",
      comment: trimmed,
    });
    if (!acted.ok) {
      return actionError(acted.error ?? tr("common.noSendBackPermission"));
    }
    await closeAcceptanceCancelRequest(requestId, "REJECTED");
    const number = docIdOf(key);
    await recordAudit({
      action: "UPDATE",
      tableName: "order_acceptances",
      recordId: number,
      after: {
        note: tr("sales.orderAcceptanceActions.cancelRequestRejectedNote", {
          reason: trimmed,
        }),
      },
    });
    revalidate(number);
    return actionOk();
  } catch (e) {
    return actionError(
      prismaErrorMessage(e, tr("common.couldNotSendItBack"), tr),
    );
  }
}
