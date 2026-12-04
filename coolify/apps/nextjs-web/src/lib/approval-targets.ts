/**
 * approval-targets.ts — 承認の対象となる書類種別のレジストリ。
 *
 * 承認は多態で、対象は `targetType`（= テーブルの @@map 名）+ `targetId`
 * （業務キー）で指す。audit / audit-links と同じ規約。
 *
 * ラベル・色・詳細ページの URL はこれまで lib/approvals.ts（TARGET_LABELS）と
 * ApprovalRequestTable.tsx（TARGET_TYPE_LABEL / _COLOR / targetHref）に二重に
 * あった。増える種別ごとに 2 箇所直すのは事故のもとなのでここに 1 本化する。
 *
 * 純データ（I/O なし）— サーバーからもクライアントからも import してよい。
 * そのため `next-intl/server` の `getTranslations()`（リクエストスコープ必須）
 * は使えない — 文言は `lib/messages.ts` の `label()`（フック不要・明示 locale）
 * から引く。`APPROVAL_TARGET[type].label` は既存の呼び出し元（多くは未移行の
 * ページ・通知文言）が locale を持たずに直接読むため、当面は ja 固定で解決
 * した文字列を持つ（値そのものは messages/*.json 由来）。locale を持つ
 * 呼び出し元は `approvalTargetLabel(targetType, locale)` を使うこと。
 */

import { isNewDocNumber } from "./doc-number";
import { docUrlId, parseDocId } from "./doc-ref-core";
import type { Locale } from "./i18n";
import { label } from "./messages";

/** 承認フローを持つ書類種別。DB 側は approval_flows の CHECK 制約が同じ集合を守る。 */
export const APPROVAL_TARGET_TYPES = [
  "order_acceptances",
  "work_orders",
  "material_purchase_orders",
  "purchase_requests",
  "work_order_flow_changes",
  "order_acceptance_cancel_requests",
  "form_responses",
  "internal_pages",
  "design_requests",
  "delivery_orders",
  "stock_takes",
  "invoices",
  "invoice_payments",
  "design_versions",
  "price_list_entries",
  "work_order_aborts",
  "design_program_changes",
  "portal_link_changes",
] as const;

export type ApprovalTargetType = (typeof APPROVAL_TARGET_TYPES)[number];

/**
 * 承認設定（CA11）で段を組む書類種別。
 *
 * **フォームは含めない** — フォームは利用者がいくつでも作るもので、稟議・日報・
 * 点検簿が 1 本の承認を共有する理由が無い。段は `form_approval_steps` に
 * フォームごとへ持たせ、設定はフォームの「承認」タブで行う。
 * 承認エンジンから見た書類種別としては form_responses のままなので、
 * APPROVAL_TARGET_TYPES からは外さない（承認依頼中一覧・履歴はそのまま動く）。
 */
export const FLOW_SETTINGS_TARGET_TYPES: readonly ApprovalTargetType[] =
  APPROVAL_TARGET_TYPES.filter(
    (t) => t !== "form_responses" && t !== "price_list_entries",
  );

/**
 * 「独自値の追加承認」（approval_custom_value_steps）を持てる書類種別と、
 * その書類で何を独自値と数えるかの説明（messages のキー）。
 *
 * 独自値の追加承認は通常の承認フローとは**別建ての段構成**で、書類に前の書類
 * から引き継いでいない値があるときだけ、通常の段の後ろに足される
 * （lib/custom-value-approval-core.ts）。どの書類にも同じ仕組みで足せるが、
 * 「何が独自値か」は書類ごとに決めて判定を書く必要がある — ここに載っている
 * 書類だけが判定を持っている。書類を足すときは、ここに 1 行 + 承認依頼の
 * 入口で `startApprovalFlow({ customValues })` を渡す。
 *
 * 価格表（price_list_entries）は通常のフローを持たない（CA11 の一覧に出ない）—
 * 承認を通るのは独自値があるときだけ。
 */
export const CUSTOM_VALUE_TARGETS: Partial<
  Record<ApprovalTargetType, { descriptionKey: string }>
> = {
  price_list_entries: {
    descriptionKey: "master.customValueApproval.describePriceList",
  },
  order_acceptances: {
    descriptionKey: "master.customValueApproval.describeOrderAcceptance",
  },
};

export function hasCustomValueLayer(targetType: string): boolean {
  return isApprovalTargetType(targetType) && targetType in CUSTOM_VALUE_TARGETS;
}

/** CA11 で設定する書類種別（通常のフロー or 独自値の追加承認のどちらかを持つ）。 */
export const SETTINGS_TARGET_TYPES: readonly ApprovalTargetType[] =
  APPROVAL_TARGET_TYPES.filter(
    (t) => FLOW_SETTINGS_TARGET_TYPES.includes(t) || t in CUSTOM_VALUE_TARGETS,
  );

/**
 * 適用モード（approval_flows.apply_mode: PRE = 承認後に適用 / POST = 即時適用 +
 * 事後承認）を設定できる書類種別。列は汎用だが、対象の操作が「保留 → 適用」の
 * 形を持つものだけ UI に出す — 現状は 工程フロー変更のみ。
 */
export const APPLY_MODE_TARGETS: readonly ApprovalTargetType[] = [
  "work_order_flow_changes",
];

export interface ApprovalTargetMeta {
  /** 画面に出る書類名。 */
  label: string;
  /** バッジ色（Mantine のカラーキー）。 */
  color: string;
  /** 詳細ページ。targetId は業務キーそのまま。 */
  href: (targetId: string) => string;
  /**
   * 詳細ページの READ ゲートに使う appList のキー。
   *
   * 承認グループの所属と書類の閲覧権限は**別の軸**で、承認者だからといって
   * その書類を開けるとは限らない（例: purchasing ロールは approve:READ を
   * 持つが order_acceptance:READ は持たない）。承認管理 (PD03) はこのキーで
   * 「開けるか」を先に判定し、開けない行にバッジを出す。
   */
  appKey: string;
  /**
   * 承認 / 差し戻しを押すのに必要な権限コード。要求されるのは
   * **その書類の閲覧（READ）または編集（UPDATE）**
   * （lib/authz.ts `checkApprovalDocAccess(code)` — 各書類の approve* Server
   * Action）。承認そのものの可否は権限アクションではなく、承認設定（CA11）の
   * 承認グループ所属だけが決める（旧 `code:APPROVE` 要件は廃止）。
   *
   * これは**追加ゲート**で、実際に押せるかは
   *   ① この権限（code:READ / code:UPDATE。code:ADMIN と system:ADMIN も内包）
   *   ② 承認グループの所属（本人 or 代理 — actOnCurrentStep）
   *   ③ 書類のスコープ（拠点 — *InScope。ALL 以外の grant は書類ごとに変わる）
   * の **すべて**を満たしたときだけ。承認設定 (CA11) はこのコードを画面に出し、
   * 各段のメンバーが ① を持っているかを突き合わせる。
   */
  approvePermission: string;
}

export const APPROVAL_TARGET: Record<ApprovalTargetType, ApprovalTargetMeta> = {
  order_acceptances: {
    label: label("common.orderAcceptance", "ja"),
    color: "blue",
    href: (id) => `/sales/order-acceptances/${id}`,
    appKey: "order-acceptances",
    approvePermission: "order_acceptance",
  },
  work_orders: {
    label: label("common.workOrder", "ja"),
    color: "violet",
    href: (id) => `/production/work-orders/${id}`,
    appKey: "work-orders",
    approvePermission: "work_order",
  },
  material_purchase_orders: {
    label: label("common.materialPurchaseOrder", "ja"),
    color: "teal",
    href: (id) => `/purchase/purchase-orders/${id}`,
    appKey: "purchase-orders",
    approvePermission: "purchase_order",
  },
  work_order_flow_changes: {
    label: label("common.workflowChangeRequest", "ja"),
    color: "grape",
    // 対象は変更そのもの（uuid）だが、人が見たいのは指示書 — 保留中の変更は
    // 指示書詳細にカードで出る。この URL は指示書番号へ読み替えて 302 する
    // だけの中継ページ（承認管理の行から 1 クリックで着ける）。
    href: (id) => `/production/work-orders/flow-changes/${id}`,
    appKey: "work-orders",
    approvePermission: "work_order",
  },
  order_acceptance_cancel_requests: {
    label: label("common.orderAcceptanceCancelRequest", "ja"),
    color: "red",
    // 対象は依頼そのもの（uuid）だが、人が見たいのは注文請書 — 保留中の依頼は
    // 注文請書詳細にカードで出る。番号へ読み替えて 302 する中継ページ。
    href: (id) => `/sales/order-acceptances/cancel-requests/${id}`,
    appKey: "order-acceptances",
    approvePermission: "order_acceptance",
  },
  form_responses: {
    label: label("common.formRequest", "ja"),
    color: "indigo",
    // 回答は「どのフォームの何番目か」で辿るのが自然だが、承認一覧からは
    // 業務キー（FRM-…）1 本しか渡ってこない。番号から所属フォームを引いて
    // 実ページへ 302 する中継ページを置く。
    href: (id) => `/general/forms/responses/${id}`,
    appKey: "forms",
    approvePermission: "form",
  },
  internal_pages: {
    label: label("common.internalDocuments", "ja"),
    color: "lime",
    href: (id) => `/general/documents/${id}`,
    appKey: "internal-pages",
    approvePermission: "internal_page",
  },
  purchase_requests: {
    label: label("common.purchaseRequest", "ja"),
    color: "cyan",
    href: (id) => `/purchase/purchase-requests/${id}`,
    appKey: "purchase-requests",
    // 購買依頼は素材発注と同じ権限コード（購買一式で 1 コード）。
    approvePermission: "purchase_order",
  },
  design_requests: {
    label: label("common.designRequest2", "ja"),
    color: "orange",
    href: (id) => `/production/design-requests/${id}`,
    appKey: "design-requests",
    approvePermission: "design_request",
  },
  // 出荷書は**過不足納品のときだけ**承認を通る（§8）。数量ちょうどの出荷は
  // これまでどおり依頼を作らないので、フローを組んでも通常の出荷は止まらない。
  delivery_orders: {
    label: label("common.deliveryOrder", "ja"),
    color: "orange",
    href: (id) => `/shipping/delivery-orders/${id}`,
    appKey: "delivery-orders",
    approvePermission: "delivery_order",
  },
  stock_takes: {
    label: label("common.stockTake", "ja"),
    color: "violet",
    href: (id) => `/inventory/stock-takes/${id}`,
    appKey: "stock-takes",
    approvePermission: "inventory",
  },
  // 請求書の発行前承認 — **追加費用（料金項目から手動で足した明細）が
  // ある請求書だけ**が通る（§9）。追加費用の無い請求書はこれまでどおり
  // 依頼を作らない。
  invoices: {
    label: label("common.invoice", "ja"),
    color: "pink",
    href: (id) => `/billing/invoices/${id}`,
    appKey: "invoices",
    approvePermission: "invoice",
  },
  // 請求書の入金前承認 — 支払い済みにする操作そのもの（§9）。対象は
  // invoices と同じ行（targetId = 請求書番号）だが、発行前承認とは別の段構成を
  // 持てるよう種別を分ける（work_orders / work_order_flow_changes と同じ規約）。
  invoice_payments: {
    label: label("common.invoicePayment", "ja"),
    color: "pink",
    href: (id) => `/billing/invoices/${id}`,
    appKey: "invoices",
    approvePermission: "invoice",
  },
  // 設計図の版の確定前承認。段が 1 つも無ければ承認を通らずに確定する
  // （出荷書と同じ — フローを組まない限り今までどおり）。対象は版の uuid
  // （版には業務キーが無い）。
  design_versions: {
    label: label("common.designVersion", "ja"),
    color: "violet",
    href: (id) => `/production/design-files/versions/${id}`,
    appKey: "design-files",
    approvePermission: "design_file",
  },
  // 指示書の打ち切り — 対象は申請そのもの（uuid）。人が見たいのは指示書
  // （保留中の申請は指示書詳細にカードで出る）なので、工程フロー変更と同じく
  // 指示書番号へ読み替えて 302 する中継ページを置く。段が 1 つも無ければ
  // 申請と同時に適用する（未設定 = 素通し）。
  work_order_aborts: {
    label: label("common.workOrderAbort", "ja"),
    color: "red",
    href: (id) => `/production/work-orders/aborts/${id}`,
    appKey: "work-orders",
    approvePermission: "work_order",
  },
  // 加工プログラムの変更（追加 / 直す / 新しい版 / 削除 / 廃止）— 対象は申請
  // そのもの（uuid）。人が見たいのは図面の版（保留中の申請はその詳細に
  // カードで出る）なので、版の詳細へ読み替えて 302 する中継ページを置く。
  // 段が 1 つも無ければ申請と同時に当たる（未設定 = 素通し）。
  design_program_changes: {
    label: label("common.designProgramChange", "ja"),
    color: "violet",
    href: (id) => `/production/design-files/program-changes/${id}`,
    appKey: "design-files",
    approvePermission: "design_file",
  },
  // 社外アクセス（書類リンク）の期限の延長・短縮・削除 — 対象は申請（uuid）。
  // 人が見たいのは書類の「送付」タブなので、中継ページで読み替えて 302 する。
  // 段が 1 つも無ければ申請と同時に当たる。削除は申請の時点でリンクを止める。
  portal_link_changes: {
    label: label("common.portalLinkChange", "ja"),
    color: "teal",
    href: (id) => `/integration/portal/link-changes/${id}`,
    appKey: "portal-admin",
    approvePermission: "portal_admin",
  },
  // 価格表は**独自値があるときだけ**承認を通る（価格試算から引き継いでいない
  // 基準単価・段階単価の上書き）。通常のフローは持たない。承認待ちの価格表は
  // 価格の解決に使われない。
  price_list_entries: {
    label: label("common.priceList", "ja"),
    color: "blue",
    href: (id) => `/sales/price-lists/${id}`,
    appKey: "price-lists",
    approvePermission: "price_list",
  },
};

export function isApprovalTargetType(v: string): v is ApprovalTargetType {
  return (APPROVAL_TARGET_TYPES as readonly string[]).includes(v);
}

/** `approvalTargetLabel` が引く messages/*.json のキー。 */
const TARGET_LABEL_KEY: Record<ApprovalTargetType, string> = {
  order_acceptances: "common.orderAcceptance",
  work_orders: "common.workOrder",
  material_purchase_orders: "common.materialPurchaseOrder",
  work_order_flow_changes: "common.workflowChangeRequest",
  order_acceptance_cancel_requests: "common.orderAcceptanceCancelRequest",
  form_responses: "common.formRequest",
  internal_pages: "common.internalDocuments",
  purchase_requests: "common.purchaseRequest",
  design_requests: "common.designRequest2",
  delivery_orders: "common.deliveryOrder",
  stock_takes: "common.stockTake",
  invoices: "common.invoice",
  invoice_payments: "common.invoicePayment",
  design_versions: "common.designVersion",
  price_list_entries: "common.priceList",
  work_order_aborts: "common.workOrderAbort",
  design_program_changes: "common.designProgramChange",
  portal_link_changes: "common.portalLinkChange",
};

/**
 * 書類名（未知の種別はキーをそのまま出す — 画面が空白になるより読める）。
 * `locale` を渡さない呼び出しは ja（= `APPROVAL_TARGET[type].label` と同じ値）。
 */
export function approvalTargetLabel(
  targetType: string,
  locale: Locale = "ja",
): string {
  if (!isApprovalTargetType(targetType)) return targetType;
  return label(
    TARGET_LABEL_KEY[targetType],
    locale,
    APPROVAL_TARGET[targetType].label,
  );
}

/**
 * 詳細ページの URL（未知の種別は null）。
 *
 * `targetId` は DB の参照（`CKK/ORD-2026-00001`）のまま渡してよい — URL には
 * `/` を使えないので、ここで id の姿（`CKK~ORD-2026-00001`）へ直す。
 * フォーム回答・社内文書（番号が全社で一意のままの書類）は番号だけにする。
 * uuid・ロット番号・すでに id の姿のものはそのまま。
 */
export function approvalTargetHref(
  targetType: string,
  targetId: string,
): string | null {
  if (!isApprovalTargetType(targetType)) return null;
  const { companyCode, number } = parseDocId(targetId);
  const id = !companyCode
    ? targetId
    : isNewDocNumber(number)
      ? docUrlId(companyCode, number)
      : targetType === "form_responses" || targetType === "internal_pages"
        ? number
        : targetId;
  return APPROVAL_TARGET[targetType].href(id);
}

/** 承認に必要な権限コード（未知の種別は null）。 */
export function approvePermissionCode(targetType: string): string | null {
  return isApprovalTargetType(targetType)
    ? APPROVAL_TARGET[targetType].approvePermission
    : null;
}
