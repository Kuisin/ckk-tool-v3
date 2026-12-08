/**
 * app-list.ts — App launcher & home page data source
 *
 * Each entry defines one "app" (a route section).
 * Used by AppLauncher (popover) and HomeApps (dashboard grid).
 *
 * DESIGN NOTES:
 * - [Custom] This is a static config file, not a DB table.
 *   The demo system used a similar pattern with `appList` / `shortcutList`.
 * - [Custom] `requiredPermission` maps to the `permissions.code` column in the DB.
 *   The UI filters the list at runtime based on the current user's permissions
 *   (queried via the `user_permissions` view — see CLAUDE.md RBAC note).
 * - [Custom] Icons use @tabler/icons-react (tree-shakeable, Mantine-aligned).
 *   In the real implementation, import each icon by name; listed as string here for reference.
 */

import type { Locale } from "./i18n";

export type AppCategory =
  | "一般"
  | "販売"
  | "購買"
  | "生産"
  | "在庫"
  | "出荷"
  | "請求"
  | "マスタ"
  | "組織"
  | "業務設定"
  | "連携"
  | "共有端末"
  | "システム管理"
  | "ヘルプ";

/**
 * ランチャーに並ぶ順（= 操作コードの 1 文字目の並び）。
 * `_specs/operation-code.md` のカテゴリ表と同じ順にすること。
 */
export const CATEGORY_ORDER: AppCategory[] = [
  "一般",
  "販売",
  "購買",
  "生産",
  "在庫",
  "出荷",
  "請求",
  "マスタ",
  "組織",
  "業務設定",
  "連携",
  "共有端末",
  "システム管理",
  "ヘルプ",
];

/** 操作コードの 1 文字目（カテゴリ）。 */
export const CATEGORY_CODE: Record<AppCategory, string> = {
  一般: "G",
  販売: "S",
  購買: "P",
  生産: "W",
  在庫: "I",
  出荷: "D",
  請求: "B",
  マスタ: "M",
  組織: "O",
  業務設定: "C",
  連携: "X",
  共有端末: "K",
  システム管理: "Z",
  ヘルプ: "H",
};

export interface AppEntry {
  /** Unique key, also used as i18n dict key */
  key: string;
  /** Japanese display label (also used as fallback if i18n not loaded) */
  label: string;
  /**
   * 操作コード（4 文字）— `_specs/operation-code.md`。
   *   1 文字目 = カテゴリ / 2 文字目 = ファミリー（同じ物を扱うアプリの組）/
   *   3 文字目 = ファミリー内のアプリ番号 / 4 文字目 = 画面
   *   （1 一覧 / 2 新規 / 3 詳細 / 4〜9 そのアプリの別画面）。
   * ランチャーに並ぶアプリは必ず `1` で終わる。新規・詳細のコードはここから
   * `lib/operation-codes.ts` が組み立てる（**コードを書く場所はここだけ**）。
   */
  operationCode: string;
  /**
   * 親アプリの key。これを持つ行は**ランチャーに並ばない** — 親アプリの別画面
   * （4 文字目が 4〜9 = タブ、2 = 新規画面）として開く。権限・公開フラグ・
   * ページのゲートは従来どおりこの行自身のものを使う。
   */
  parent?: string;
  /** 新規（`…/new`）・詳細（`…/_search`）の操作コードを持つか。 */
  screens?: { new?: boolean; detail?: boolean };
  /** Route path relative to / */
  href: string;
  /** Tabler icon name — import as Icon{Name} from @tabler/icons-react */
  icon: string;
  /** App category for grouping */
  category: AppCategory;
  /**
   * Permission code required to see this app.
   * Matches `permissions.code` in the DB.
   * null = visible to all authenticated users.
   */
  requiredPermission: string | null;
}

export const appList: AppEntry[] = [
  // ─── 一般 ────────────────────────────────────────────────────────────────────
  {
    // 未処理一覧 — 自分の作業予定（work_order_step_plans）と、承認依頼中の
    // 承認依頼（旧 承認管理 PD03 の横断一覧）をまとめた個人のやることアプリ。
    // 承認セクションは approve 権限がある人にだけ出る（ページ側で判定）。
    key: "my-tasks",
    label: "未処理一覧",
    operationCode: "GT11",
    href: "/general/tasks",
    icon: "IconClipboardList",
    category: "一般",
    requiredPermission: null,
  },
  {
    // フォーム — 利用者が項目を組んで作る汎用フォーム（アンケート / 申請・報告）。
    // アプリ自体は全員が開ける（回答するため）。作成できるかは form:CREATE で、
    // 個々のフォームを誰に見せるかは share_grants（フォームごとの共有設定）が決める。
    key: "forms",
    label: "フォーム",
    operationCode: "GF11",
    href: "/general/forms",
    icon: "IconForms",
    category: "一般",
    requiredPermission: null,
    screens: { new: true, detail: true },
  },
  {
    // 社内文書 — 利用者が書く Markdown 文書。手順書・議事録・ノウハウなど。
    // HM21「管理マニュアル」（開発者が書くビルド時の MDX）とは別物。
    // アプリを開けるのは internal_page:READ を持つ人で、個々の文書を誰に
    // 見せるかは share_grants（文書ごとの共有設定）が決める。
    key: "internal-pages",
    label: "社内文書",
    operationCode: "GD11",
    href: "/general/documents",
    icon: "IconFileDescription",
    category: "一般",
    requiredPermission: "internal_page",
    screens: { new: true, detail: true },
  },
  {
    // バグ報告 — ヘッダーのバグ報告ボタンで送った**自分の**報告の記録と、
    // 登録された GitHub Issue へのリンク。誰でも開ける（見えるのは自分の分だけ）。
    // 読むだけの画面: 状態・やり取りは GitHub の Issue が正で、アプリでは
    // 編集させない。system:UPDATE を持つ人には GitHub 連携の設定も出す。
    key: "bug-reports",
    label: "不具合報告",
    operationCode: "GB11",
    href: "/general/bug-reports",
    icon: "IconBug",
    category: "一般",
    requiredPermission: null,
  },

  // ─── 販売 ────────────────────────────────────────────────────────────────────
  {
    key: "trial-estimates",
    label: "価格試算",
    operationCode: "SP11",
    href: "/sales/trial-estimates",
    icon: "IconCalculator",
    category: "販売",
    // 価格試算のアクションは price_list を要求する（見積連動の価格表ソース）
    requiredPermission: "price_list",
    screens: { new: true, detail: true },
  },
  {
    key: "price-lists",
    label: "価格表",
    operationCode: "SP21",
    href: "/sales/price-lists",
    icon: "IconCurrencyYen",
    category: "販売",
    requiredPermission: "price_list",
    screens: { new: true, detail: true },
  },
  {
    key: "quotes",
    label: "見積書",
    operationCode: "SQ11",
    href: "/sales/quotes",
    icon: "IconFileText",
    category: "販売",
    requiredPermission: "quote",
    screens: { new: true, detail: true },
  },
  {
    // 注文請書 intake（§2）— 監視フォルダ / 優先取込の取込状況一覧が本体。
    // 展開後の注文明細管理（SO21）は /sales/order-lines
    // （取込一覧のヘッダーからリンク）。
    key: "order-acceptances",
    label: "注文請書",
    operationCode: "SO11",
    href: "/sales/order-acceptances",
    icon: "IconClipboardCheck",
    category: "販売",
    requiredPermission: "order_acceptance",
    screens: { new: true, detail: true },
  },
  {
    // 注文請書を確定すると明細ごとに ORD-…-NN が採番される。その明細を
    // 注文請書をまたいで横断表示し、指示書・出荷・引当の進捗を追う画面。
    // 作成・編集は注文請書 (SO11) の明細エディタが唯一の入口。
    key: "order-lines",
    label: "注文明細",
    operationCode: "SO21",
    href: "/sales/order-lines",
    icon: "IconListDetails",
    category: "販売",
    requiredPermission: "order_acceptance",
    screens: { detail: true },
  },

  // ─── 購買 ────────────────────────────────────────────────────────────────────
  {
    // 業務フロー上、素材発注書の前段（依頼 → 承認 → 発注書へ変換）
    key: "purchase-requests",
    label: "購買依頼",
    operationCode: "PR11",
    href: "/purchase/purchase-requests",
    icon: "IconClipboardList",
    category: "購買",
    requiredPermission: "purchase_order",
    screens: { new: true, detail: true },
  },
  {
    key: "purchase-orders",
    label: "素材発注書",
    operationCode: "PO11",
    href: "/purchase/purchase-orders",
    icon: "IconShoppingCart",
    category: "購買",
    requiredPermission: "purchase_order",
    screens: { new: true, detail: true },
  },
  {
    key: "material-receipts",
    label: "素材入荷",
    operationCode: "PO21",
    href: "/purchase/material-receipts",
    icon: "IconPackageImport",
    category: "購買",
    requiredPermission: "material_receipt",
    screens: { new: true, detail: true },
  },
  {
    key: "outsource-orders",
    label: "外注依頼",
    operationCode: "PS11",
    href: "/purchase/outsource-orders",
    icon: "IconTruckDelivery",
    category: "購買",
    requiredPermission: "outsource_order",
    screens: { new: true, detail: true },
  },

  // ─── 生産 ────────────────────────────────────────────────────────────────────
  {
    key: "work-orders",
    label: "指示書",
    operationCode: "WO11",
    href: "/production/work-orders",
    icon: "IconSettings2",
    category: "生産",
    requiredPermission: "work_order",
    screens: { new: true, detail: true },
  },
  {
    // 未処理指示書 — 「まだ指示書になっていない注文明細」＋「完了していない
    // 指示書」の作業キュー。指示書一覧 (WO11) が台帳なのに対し、こちらは
    // 「次に手を動かすもの」だけを出す。作成の入口は WO12（同じフォーム）。
    key: "pending-work-orders",
    label: "未処理指示書",
    operationCode: "WO31",
    href: "/production/pending-work-orders",
    icon: "IconProgress",
    category: "生産",
    requiredPermission: "work_order",
  },
  {
    key: "design-requests",
    label: "設計依頼",
    operationCode: "WD11",
    href: "/production/design-requests",
    icon: "IconRuler2",
    category: "生産",
    requiredPermission: "design_request",
    screens: { new: true, detail: true },
  },
  {
    // 設計図 — 図面（design_files）の台帳。版は (製品 × 受注元) ごとに数える。
    // 設計依頼 (WD11) は「作ってほしい」という起票で、こちらはその成果物と
    // 依頼を経ない取り込みの両方を持つ。**版を登録・編集できる唯一の画面**で、
    // 製品マスタ (MP13) と設計依頼 (WD13) は表示だけ。
    key: "design-files",
    label: "設計図",
    operationCode: "WD21",
    href: "/production/design-files",
    icon: "IconFileVector",
    category: "生産",
    requiredPermission: "design_file",
    screens: { new: true, detail: true },
  },
  {
    // 工程一覧（旧 作業場所一覧）— 選んだ日（既定 = 今日）に、作業場所ごとに何の工程が
    // 待っているか。共有端末の「作業場所の工程」(/work-location) を全作業場所
    // ぶん事務所から見る画面。マスタの「作業場所」(OL11) と紛れるので名前を変えた。
    key: "work-location-board",
    label: "工程一覧",
    operationCode: "WL11",
    href: "/production/work-location-board",
    icon: "IconMapPin",
    category: "生産",
    requiredPermission: "work_order",
  },

  // ─── 在庫 ────────────────────────────────────────────────────────────────────
  {
    // 在庫 — 製品在庫 / 素材在庫 を統合した単一アプリ。
    // 製品・素材・仕掛品・ロケーション（保管場所×棚）+ 在庫移動。
    key: "inventory",
    label: "在庫台帳",
    operationCode: "IS11",
    href: "/inventory",
    icon: "IconBoxSeam",
    category: "在庫",
    requiredPermission: "inventory",
  },
  {
    // 保管場所別在庫（旧 在庫一覧）— **拠点・保管場所から見る**画面。「この棚に何があるか」を答える。
    // 品目 1 つを追うのは 在庫・所要量 (IS21) のほうで、目的が違う。
    key: "stock-overview",
    label: "保管場所別在庫",
    operationCode: "IS14",
    href: "/inventory/stock",
    icon: "IconBuildingWarehouse",
    category: "在庫",
    requiredPermission: "inventory",
    parent: "inventory",
  },
  {
    // 在庫・所要量 — **品目 1 つを追う**画面。「この品目は足りるのか」を答える。
    // 過去（入出庫の履歴）と未来（入出庫の予定）を 1 本の時系列に並べる。
    // 保管場所別在庫 (IS14) とは見る向きが逆で、入口も別。
    key: "stock-requirements",
    label: "在庫・所要量",
    operationCode: "IS21",
    href: "/inventory/requirements",
    icon: "IconChartLine",
    category: "在庫",
    requiredPermission: "inventory",
  },
  {
    // 入出庫伝票 — 在庫が動いた出来事 1 回 = 1 枚（明細は取引行そのもの）。
    // **作る画面は無い** — 伝票は在庫を動かした処理が自分で起こすもので、
    // 人が手で起こすものではない（数を直したいときは棚卸 IC11）。
    key: "inventory-movements",
    label: "入出庫伝票",
    operationCode: "IM11",
    href: "/inventory/movements",
    icon: "IconArrowsExchange",
    category: "在庫",
    requiredPermission: "inventory",
    screens: { detail: true },
  },
  {
    // 手動入出庫 — 人が在庫を動かす唯一の口。移動タイプを選び、from/to を
    // 必ず記録して入出庫伝票を 1 枚起こす。
    key: "goods-movement",
    label: "手動入出庫",
    operationCode: "IM12",
    href: "/inventory/goods-movement",
    icon: "IconTransfer",
    category: "在庫",
    requiredPermission: "inventory",
    parent: "inventory-movements",
  },
  {
    // 移動タイプ — 手動入出庫で選ぶ番号つきの型。利用者が増やせる。
    key: "movement-types",
    label: "移動タイプ",
    operationCode: "IM41",
    href: "/inventory/movement-types",
    icon: "IconListNumbers",
    category: "在庫",
    requiredPermission: "inventory",
  },
  {
    // 棚卸 — 実地棚卸。バケット（拠点 × 保管場所 × 棚 × ロット）単位で数え、
    // 確定が差異ぶんの入出庫伝票（ADJUST）を起こす。
    key: "stock-takes",
    label: "棚卸",
    operationCode: "IC11",
    href: "/inventory/stock-takes",
    icon: "IconClipboardList",
    category: "在庫",
    requiredPermission: "inventory",
    screens: { new: true, detail: true },
  },

  // ─── 出荷 ────────────────────────────────────────────────────────────────────
  {
    key: "delivery-orders",
    label: "出荷書",
    operationCode: "DO11",
    href: "/shipping/delivery-orders",
    icon: "IconTruck",
    category: "出荷",
    requiredPermission: "delivery_order",
    screens: { new: true, detail: true },
  },
  {
    // 未処理出荷書 — 「完成したのに出荷書に載っていない注文明細」＋「まだ出て
    // いない出荷書」の作業キュー。出荷書一覧 (DO11) が台帳、こちらが待ち行列。
    key: "pending-shipments",
    label: "未処理出荷書",
    operationCode: "DO31",
    href: "/shipping/pending-shipments",
    icon: "IconTruckLoading",
    category: "出荷",
    requiredPermission: "delivery_order",
  },
  {
    key: "delivery-notes",
    label: "納品書",
    operationCode: "DN11",
    href: "/shipping/delivery-notes",
    icon: "IconReceipt",
    category: "出荷",
    requiredPermission: "delivery_note",
    screens: { new: true, detail: true },
  },

  // ─── 請求 ────────────────────────────────────────────────────────────────────
  {
    key: "invoices",
    label: "請求書",
    operationCode: "BI11",
    href: "/billing/invoices",
    icon: "IconFileInvoice",
    category: "請求",
    requiredPermission: "invoice",
    screens: { new: true, detail: true },
  },
  {
    key: "billing-closings",
    label: "締日処理",
    operationCode: "BC11",
    href: "/billing/closings",
    icon: "IconCalendarDue",
    category: "請求",
    requiredPermission: "billing_closing",
    screens: { new: true, detail: true },
  },

  // ─── マスタ ──────────────────────────────────────────────────────────────────
  {
    key: "master-business-partners",
    label: "取引先",
    operationCode: "MB11",
    href: "/master/business-partners",
    icon: "IconBuilding",
    category: "マスタ",
    requiredPermission: "master",
    screens: { new: true, detail: true },
  },
  {
    key: "master-products",
    label: "製品",
    operationCode: "MP11",
    href: "/master/products",
    icon: "IconCylinder",
    category: "マスタ",
    requiredPermission: "master",
    screens: { new: true, detail: true },
  },
  {
    // 再研磨品目（売る**役務**としての研ぎ直し）。値段はここに付く —
    // 旧 再研マスタ（材料 × 加工箇所 × 刃数 × サイズ帯 → 金額）が 1 行 1 品目に
    // なったもの。研ぐ工具のほうは製品マスタ (MP11) の行。
    key: "master-regrind-items",
    label: "再研磨品目",
    operationCode: "MP21",
    href: "/master/regrind-items",
    icon: "IconTool",
    category: "マスタ",
    requiredPermission: "master",
    screens: { new: true },
  },
  {
    // 製品項目 — 入力項目の定義ライブラリ。system 権限。
    key: "product-items",
    label: "製品設定",
    operationCode: "MP41",
    href: "/master/product-items",
    icon: "IconListDetails",
    category: "マスタ",
    requiredPermission: "system",
  },
  {
    // 製品種別 — 項目を割り当てるテンプレート。system 権限。
    key: "product-types",
    label: "製品種別",
    operationCode: "MP44",
    href: "/master/product-types",
    icon: "IconCategory",
    category: "マスタ",
    requiredPermission: "system",
    parent: "product-items",
  },
  {
    key: "master-materials",
    label: "素材",
    operationCode: "MM11",
    href: "/master/materials",
    icon: "IconBolt",
    category: "マスタ",
    requiredPermission: "master",
    screens: { new: true, detail: true },
  },
  {
    key: "master-material-types",
    label: "材種",
    operationCode: "MM21",
    href: "/master/material-types",
    icon: "IconAtom",
    category: "マスタ",
    requiredPermission: "master",
    screens: { new: true, detail: true },
  },
  {
    key: "master-material-numbering",
    label: "素材コード構成",
    operationCode: "MM41",
    href: "/master/material-numbering",
    icon: "IconHash",
    category: "マスタ",
    requiredPermission: "master",
  },
  {
    // 料金マスタ（送料などの追加項目）。指示書と出荷書に行として足し、
    // 出荷書の行が請求書の明細になる。金額の決まり方（固定 / 可変）は
    // lib/charge-core.ts が唯一の判定元。
    key: "master-charge-items",
    label: "料金項目",
    operationCode: "MC11",
    href: "/master/charge-items",
    icon: "IconCoin",
    category: "マスタ",
    requiredPermission: "master",
    screens: { new: true },
  },
  {
    key: "master-process-steps",
    label: "工程マスタ",
    operationCode: "MR11",
    href: "/master/process-steps",
    icon: "IconGitBranch",
    category: "マスタ",
    requiredPermission: "master",
    screens: { new: true, detail: true },
  },
  {
    key: "master-inspection-templates",
    label: "検査表テンプレート",
    operationCode: "MQ11",
    href: "/master/inspection-templates",
    icon: "IconListCheck",
    category: "マスタ",
    requiredPermission: "master",
    screens: { new: true, detail: true },
  },
  {
    key: "master-defect-types",
    label: "不良種類",
    operationCode: "MQ21",
    href: "/master/defect-types",
    icon: "IconAlertTriangle",
    category: "マスタ",
    requiredPermission: "master",
    screens: { new: true, detail: true },
  },

  // ─── 組織 ────────────────────────────────────────────────────────────────────
  {
    // 自社法人（書類の発行元。CKK / TSP のような同じグループの別法人）。
    // 拠点が 1 つの法人に属し、書類の法人は拠点から決まる
    // （lib/own-company-core.ts が唯一の定義元）。
    key: "master-own-companies",
    label: "自社法人",
    operationCode: "OC11",
    href: "/org/own-companies",
    icon: "IconBuildingBank",
    category: "組織",
    requiredPermission: "master",
    screens: { new: true, detail: true },
  },
  {
    key: "master-plants",
    label: "拠点",
    operationCode: "OS11",
    href: "/org/plants",
    icon: "IconBuildingWarehouse",
    category: "組織",
    requiredPermission: "master",
    screens: { new: true, detail: true },
  },
  {
    // 作業場所（グループ = 機械種別/エリア、場所 = 機械 1 台・1 区画）
    key: "master-work-locations",
    label: "作業場所",
    operationCode: "OL11",
    href: "/org/work-locations",
    icon: "IconMapPin",
    category: "組織",
    requiredPermission: "master",
  },
  {
    // 保管場所（拠点内の倉庫・置場 + 棚。フロアマップへのピン配置も行う）
    key: "master-storage-locations",
    label: "保管場所",
    operationCode: "OL21",
    href: "/org/storage-locations",
    icon: "IconPackages",
    category: "組織",
    requiredPermission: "master",
  },

  // ─── 業務設定 ────────────────────────────────────────────────────────────────
  {
    // key は feature_flags のキー（app:<key>:main）— 変えると main で
    // アプリが消えるので、改称してもキーは据え置く。
    key: "master-approval-groups",
    label: "承認設定",
    operationCode: "CA11",
    href: "/config/approval-settings",
    icon: "IconUsersGroup",
    category: "業務設定",
    requiredPermission: "master",
    screens: { new: true, detail: true },
  },
  {
    // 税区分（課税区分と税率の履歴）。製品と取引先の双方がここを参照する。
    // 率は適用開始日つきの行で、引くときの基準日は注文日（lib/tax-rate.ts）。
    key: "master-tax-categories",
    label: "税区分",
    operationCode: "CT11",
    href: "/config/tax-categories",
    icon: "IconPercentage",
    category: "業務設定",
    requiredPermission: "master",
  },
  {
    // 価格試算カスタマイズ（計算基準・カスタム入力・カスタム計算 JS）。system 権限。
    key: "trial-pricing-engine",
    label: "価格試算設定",
    operationCode: "CP11",
    href: "/config/trial-pricing-engine",
    icon: "IconMathFunction",
    category: "業務設定",
    requiredPermission: "system",
  },
  {
    // 通知メール — 通知をメールで送るときのまとめ方。既定は Teams と同じで
    // 「見逃した未読だけを、間隔をあけて 1 通」。読まれた通知は送らない。
    key: "notification-email",
    label: "通知メール",
    operationCode: "CN11",
    href: "/config/notification-email",
    icon: "IconMailFast",
    category: "業務設定",
    requiredPermission: "system",
  },

  // ─── 連携 ────────────────────────────────────────────────────────────────────
  {
    // 注文書取込 — 受注請書の監視フォルダ（INTAKE_DIR）へまとめて投入し、
    // 待ち / 取込済 / 失敗を見る。取り込まれた中身は SO11 受注請書で見る。
    key: "order-intake",
    label: "注文書取込",
    operationCode: "XO11",
    href: "/integration/order-intake",
    icon: "IconFileImport",
    category: "連携",
    requiredPermission: "system",
  },
  {
    // 取引先ポータル — 社外の人（取引先・需要家）に自社宛の書類を見せるための
    // アカウントと書類リンクの管理。**ZU11 ユーザー管理の拡張にはしない**:
    // あちらの主体は社員（app.users）で、ポータルの主体は別の表
    // （app.portal_accounts）。混ぜると一覧が主体混在の表になる。
    //
    // requiredPermission は portal_admin。**業務ロールには配っていない**
    // （rbac-seed.sql / roles-seed.sql の除外リスト）— 社外の個人データを読み、
    // 書類を外に出せる権限なので、既定で全社員に渡ってはいけない。
    //
    // 開発中は src/config/dev-features.json が dev 限定に閉じており、
    // app-flags.ts の getDisabledAppKeys() がそれを合流させるので main では出ない。
    key: "portal-admin",
    label: "取引先ポータル",
    operationCode: "XP11",
    href: "/integration/portal",
    icon: "IconUsersGroup",
    category: "連携",
    requiredPermission: "portal_admin",
  },
  {
    // 外部 API クライアント — 社外のシステムが業務データを機械的に読むための
    // 資格情報。**ZU11 ユーザー管理には混ぜない**: 一覧に並ぶのは人ではなく
    // 機械で、寿命も操作も違う（発行・差し替え・失効）。
    //
    // requiredPermission は api_client。**業務ロールには配っていない**
    // （rbac-seed.sql / roles-seed.sql の除外リスト）— トークンの発行は
    // 「ロールを帯びた資格情報を作る」操作なので、既定で全社員に渡ってはいけない。
    //
    // ここで作るのは**身元**だけ。そのクライアントが何を読めるかは ZU11 で
    // ロールを割り当てて決める（発行と権限付与を別の人の別の操作に分ける）。
    key: "api-clients",
    label: "API クライアント",
    operationCode: "XA11",
    href: "/integration/api-clients",
    icon: "IconPlugConnected",
    category: "連携",
    requiredPermission: "api_client",
  },
  {
    // 会計連携 — 請求書から出す仕訳 CSV の形（列の並び・文字コード・既定の
    // 科目コード）。会計ソフトの受入レイアウトは環境ごとに違い、経理（税務
    // 事務所）の都合で変わるので、**コードではなく設定で持つ**。
    //
    // 画面にも列名にも会計ソフトの製品名を出さない（i18n-glossary §4 決定 19）。
    key: "accounting",
    label: "会計連携",
    operationCode: "XC11",
    href: "/integration/accounting",
    icon: "IconFileSpreadsheet",
    category: "連携",
    requiredPermission: "system",
  },
  {
    // AI プロバイダ — 文書抽出（注文請書の取込）と AI 補助タスクが使うモデルの
    // 接続先。既定はローカル ollama で、外部プロバイダは管理者が設定したときだけ。
    key: "ai-provider",
    label: "AI プロバイダ",
    operationCode: "XI11",
    href: "/integration/ai-provider",
    icon: "IconRobot",
    category: "連携",
    requiredPermission: "system",
  },

  // ─── 共有端末 ────────────────────────────────────────────────────────────────
  {
    // 端末 — キオスク端末の有効化・状態管理・フロアマップ配置。
    key: "kiosk-devices",
    label: "端末",
    operationCode: "KD11",
    href: "/kiosk/devices",
    icon: "IconDeviceTablet",
    category: "共有端末",
    requiredPermission: "kiosk",
  },
  {
    // 共有端末設定 — ランチャーのアプリ表示 on/off + 認証ポリシー参照。
    key: "kiosk-settings",
    label: "共有端末設定",
    operationCode: "KD14",
    href: "/kiosk/settings",
    icon: "IconDeviceTabletCog",
    category: "共有端末",
    requiredPermission: "kiosk",
    parent: "kiosk-devices",
  },
  {
    // QRカード — キオスク（共有端末）ログイン用カードの発行・割当・印刷。
    key: "kiosk-cards",
    label: "QRカード",
    operationCode: "KC11",
    href: "/kiosk/cards",
    icon: "IconQrcode",
    category: "共有端末",
    // 一覧・詳細はこの権限で見える。発行・割当・PIN は昇格が要る。
    requiredPermission: "kiosk_card",
  },

  // ─── システム管理 ────────────────────────────────────────────────────────────
  {
    // ユーザー — app.users の一覧・詳細（ロール割当・実効権限の確認）。
    key: "user-management",
    label: "ユーザー",
    operationCode: "ZU11",
    href: "/settings/users",
    icon: "IconUserCog",
    category: "システム管理",
    // 利用停止・所属拠点の変更は特権操作（user_admin）。入口もそこへ寄せる —
    // system:READ を入口にすると、申請できるようにするために CP11 価格試算計算や
    // XI11 AI プロバイダまで開いてしまう。
    requiredPermission: "user_admin",
  },
  {
    // 特権アクセス — システム上重要な操作を「申請 → 別の人の承認 → 期限つきで
    // 実行」に分ける。requiredPermission は null（誰でも開ける）: 中身は自分が
    // 申請できるもの / 決裁できるものだけなので、権限の無い人には空で出る。
    // 入口に権限を置くと、申請したい人にまず入口の権限を配ることになり、
    // 分離した意味が薄れる（my-tasks / forms と同じ扱い）。
    key: "privileged-access",
    label: "特権アクセス",
    operationCode: "ZU21",
    href: "/settings/privileged-access",
    icon: "IconShieldCheck",
    category: "システム管理",
    requiredPermission: null,
  },
  {
    // 操作履歴 — 監査ログ（作成・更新・削除の before/after）。
    key: "activity-log",
    label: "履歴",
    operationCode: "ZL11",
    href: "/settings/activity",
    icon: "IconHistory",
    category: "システム管理",
    // 横断検索は個人データ。閲覧そのものに承認が要る（書類ごとの履歴タブは別）。
    requiredPermission: "personal_data",
  },
  {
    // ログイン履歴 — Web / キオスク両方の認証イベント（成功・失敗）。
    // 「誰がどこから何回試したか」を後から追える唯一の場所。
    key: "login-history",
    label: "ログイン履歴",
    operationCode: "ZL14",
    href: "/settings/login-history",
    icon: "IconShieldLock",
    category: "システム管理",
    // 一覧は personal_data:READ で見える。詳細（IP・端末シグネチャ）は昇格が要る。
    requiredPermission: "personal_data",
    parent: "activity-log",
  },
  {
    // アプリ — 環境別のアプリ表示 ON/OFF（feature_flags）。
    key: "app-management",
    label: "アプリ",
    operationCode: "ZA11",
    href: "/settings/apps",
    icon: "IconLayoutGrid",
    category: "システム管理",
    requiredPermission: "system",
  },
  {
    // ファイル — ファイル（SeaweedFS）の Finder 風ブラウザ。閲覧範囲は
    // lib/file-access.ts（system:ADMIN / フォルダ権限 / 所有アプリ権限）で
    // 決まるため誰でも開ける — 権限が無ければ空表示になるだけ。
    key: "file-management",
    label: "ファイル",
    operationCode: "ZF11",
    href: "/settings/files",
    icon: "IconFolder",
    category: "システム管理",
    requiredPermission: null,
  },
  {
    // リンク — メモ / コメント内の外部リンク索引とブロック指定。
    key: "links",
    label: "リンク",
    operationCode: "ZK11",
    href: "/settings/links",
    icon: "IconLink",
    category: "システム管理",
    requiredPermission: "system",
  },

  // ─── ヘルプ ──────────────────────────────────────────────────────────────
  {
    // マニュアル（/manual・fumadocs）。公開ページだが launcher からも開ける。
    key: "docs",
    label: "マニュアル",
    operationCode: "HM11",
    href: "/manual/ja",
    icon: "IconBook2",
    category: "ヘルプ",
    requiredPermission: null,
  },
  {
    // 管理マニュアル（/admin-manual）。端末セットアップ等の管理者向け手順。
    // 公開マニュアル（HM11）とは別権限 — admin_manual を持つ人だけに見せる。
    // 旧称は「社内ドキュメント」(/internal-docs, internal_docs)。一般カテゴリの
    // 社内文書 (GD11) と紛らわしいので改名した。key はフィーチャーフラグの
    // キーでもあるので、変えるときは feature_flags 側も一緒に直すこと。
    key: "admin-manual",
    label: "管理マニュアル",
    operationCode: "HM21",
    href: "/admin-manual/ja",
    icon: "IconBookmarks",
    category: "ヘルプ",
    requiredPermission: "admin_manual",
  },
];

/** Home 絞り込み（工程）で使う URL パラメータのキー。 */
export const WORKPROCESS_PARAM = "wp";

/** 有効な工程（カテゴリ）名か判定する。パンくず/URL の検証に使う。 */
export function isAppCategory(value: string): value is AppCategory {
  return value in CATEGORY_COLORS;
}

/** 工程（カテゴリ）で Home を絞り込むリンク先。 */
export function workprocessHomeHref(category: AppCategory): string {
  return `/?${WORKPROCESS_PARAM}=${encodeURIComponent(category)}`;
}

/**
 * Category color mapping for ThemeIcon in AppLauncher and HomeApps.
 * [Custom] Each category gets a consistent color across all views.
 */
export const CATEGORY_COLORS: Record<AppCategory, string> = {
  一般: "indigo",
  販売: "blue",
  購買: "teal",
  生産: "violet",
  在庫: "cyan",
  出荷: "orange",
  請求: "pink",
  マスタ: "gray",
  組織: "grape",
  業務設定: "yellow",
  連携: "lime",
  共有端末: "green",
  システム管理: "dark",
  ヘルプ: "cyan",
};

/**
 * アプリ名・カテゴリ名の ja→en/zh 対訳（_specs/i18n-glossary.md §3.1〜3.2）。
 * `label`/`category` は内部キー兼 ja フォールバックとして残し、表示だけ
 * ここを経由して言語を切り替える — 呼び出し側は `appLabel(entry, locale)` /
 * `categoryLabel(category, locale)` を使うこと。
 */
export const APP_LABEL_I18N: Record<string, { en: string; zh: string }> = {
  "my-tasks": { en: "Pending list", zh: "未处理列表" },
  forms: { en: "Forms", zh: "表单" },
  "internal-pages": { en: "Internal documents", zh: "内部文档" },
  "bug-reports": { en: "Bug reports", zh: "错误报告" },
  "trial-estimates": { en: "Price estimates", zh: "价格试算" },
  "price-lists": { en: "Price lists", zh: "价格表" },
  quotes: { en: "Quotes", zh: "报价单" },
  "order-acceptances": { en: "Order acceptances", zh: "订单确认书" },
  "order-lines": { en: "Order lines", zh: "订单明细" },
  "design-requests": { en: "Design requests", zh: "设计委托" },
  "purchase-requests": { en: "Purchase requests", zh: "采购申请" },
  "purchase-orders": { en: "Material purchase orders", zh: "材料采购单" },
  "material-receipts": { en: "Material receipts", zh: "材料到货" },
  "outsource-orders": { en: "Outsource orders", zh: "外协委托单" },
  "work-orders": { en: "Work orders", zh: "工单" },
  inventory: { en: "Stock ledger", zh: "库存台账" },
  "inventory-movements": { en: "Stock movements", zh: "出入库单" },
  "stock-overview": { en: "Stock by location", zh: "按存放位置库存" },
  "stock-requirements": { en: "Stock requirements", zh: "库存・所要量" },
  "goods-movement": { en: "Manual stock movement", zh: "手动出入库" },
  "movement-types": { en: "Movement types", zh: "移动类型" },
  "stock-takes": { en: "Stocktaking", zh: "盘点" },
  "pending-work-orders": { en: "Pending work orders", zh: "未处理工单" },
  "work-location-board": { en: "Step board", zh: "工序看板" },
  "delivery-orders": { en: "Delivery orders", zh: "出货单" },
  "delivery-notes": { en: "Delivery notes", zh: "送货单" },
  "pending-shipments": { en: "Pending shipments", zh: "未处理出货" },
  invoices: { en: "Invoices", zh: "请款单" },
  "billing-closings": { en: "Billing closing", zh: "结算处理" },
  "master-business-partners": { en: "Business partners", zh: "业务伙伴" },
  "master-products": { en: "Products", zh: "产品" },
  "master-material-types": { en: "Material types", zh: "材料类别" },
  "master-materials": { en: "Materials", zh: "材料" },
  "master-material-numbering": {
    en: "Material code parts",
    zh: "材料编号构成",
  },
  "master-process-steps": { en: "Process steps", zh: "工序主数据" },
  "master-inspection-templates": {
    en: "Inspection templates",
    zh: "检查表模板",
  },
  "master-defect-types": { en: "Defect types", zh: "不良类别" },
  "master-approval-groups": { en: "Approval settings", zh: "审批设置" },
  "master-plants": { en: "Sites", zh: "据点" },
  "master-work-locations": { en: "Work locations", zh: "作业场所" },
  "master-storage-locations": { en: "Storage locations", zh: "存放位置" },
  "master-tax-categories": { en: "Tax categories", zh: "税种" },
  "master-charge-items": { en: "Charge items", zh: "费用项目" },
  "master-regrind-items": { en: "Regrind items", zh: "再研磨服务" },
  "master-own-companies": { en: "Own companies", zh: "本公司法人" },
  docs: { en: "Manual", zh: "操作手册" },
  "admin-manual": { en: "Admin manual", zh: "管理手册" },
  "user-management": { en: "Users", zh: "用户" },
  "trial-pricing-engine": { en: "Price estimate settings", zh: "价格试算设置" },
  "product-items": { en: "Product settings", zh: "产品设置" },
  "product-types": { en: "Product types", zh: "产品类别" },
  "app-management": { en: "Apps", zh: "应用" },
  "file-management": { en: "Files", zh: "文件" },
  "activity-log": { en: "History", zh: "历史" },
  "kiosk-cards": { en: "QR cards", zh: "二维码卡" },
  "kiosk-devices": { en: "Devices", zh: "终端" },
  "kiosk-settings": { en: "Shared device settings", zh: "共用终端设置" },
  links: { en: "Links", zh: "链接" },
  "order-intake": { en: "Order intake", zh: "订单导入" },
  "login-history": { en: "Login history", zh: "登录历史" },
  "ai-provider": { en: "AI provider", zh: "AI 服务商" },
  "notification-email": { en: "Notification email", zh: "通知邮件" },
  accounting: { en: "Accounting export", zh: "会计对接" },
  "design-files": { en: "Drawings", zh: "图纸" },
  "privileged-access": { en: "Privileged access", zh: "特权访问" },
  "portal-admin": { en: "Partner portal", zh: "客户门户" },
  "api-clients": { en: "API clients", zh: "API 客户端" },
};

export const CATEGORY_LABEL_I18N: Record<
  AppCategory,
  { en: string; zh: string }
> = {
  一般: { en: "General", zh: "通用" },
  販売: { en: "Sales", zh: "销售" },
  購買: { en: "Purchasing", zh: "采购" },
  生産: { en: "Production", zh: "生产" },
  在庫: { en: "Inventory", zh: "库存" },
  出荷: { en: "Delivery", zh: "出货" },
  請求: { en: "Billing", zh: "请款" },
  マスタ: { en: "Master data", zh: "主数据" },
  組織: { en: "Organization", zh: "组织" },
  業務設定: { en: "Configuration", zh: "业务设置" },
  連携: { en: "Integrations", zh: "集成" },
  共有端末: { en: "Shared devices", zh: "共用终端" },
  システム管理: { en: "Administration", zh: "系统管理" },
  ヘルプ: { en: "Help", zh: "帮助" },
};

/**
 * 親アプリの**タブとしての名前**（ja / en / zh）。
 *
 * 2 つのアプリを 1 枚のカードにまとめると、カードの名前（例: 履歴）と、
 * その中の最初のタブの名前（例: 操作履歴）は別の語になる。子アプリのタブ名は
 * その行自身の `label` なので、ここに要るのは親の分だけ。無い親はアプリ名を
 * そのままタブ名にする。
 */
export const APP_TAB_LABEL: Record<string, Record<Locale, string>> = {
  inventory: { ja: "品目別在庫", en: "Stock by item", zh: "按品目库存" },
  "product-items": { ja: "製品項目", en: "Product fields", zh: "产品字段" },
  "activity-log": { ja: "操作履歴", en: "Activity log", zh: "操作历史" },
};

/** pathname が属するアプリ（href の最長一致）。属さなければ null。 */
export function appForPath(pathname: string): AppEntry | null {
  let best: AppEntry | null = null;
  for (const app of appList) {
    if (pathname === app.href || pathname.startsWith(`${app.href}/`)) {
      if (!best || app.href.length > best.href.length) best = app;
    }
  }
  return best;
}

/** ランチャー・ホームに並ぶアプリ（親を持つ行は親の画面として開く）。 */
export const launcherApps: AppEntry[] = appList.filter((app) => !app.parent);

export interface AppTab {
  key: string;
  href: string;
  operationCode: string;
}

/**
 * アプリのタブ（自分 + 自分を親に持つ行のうち、4 文字目が 4〜9 のもの）。
 * 子の key を渡しても同じ並びを返す。タブが 1 つしか無いアプリは空配列。
 */
export function appTabs(appKey: string): AppTab[] {
  const self = appList.find((a) => a.key === appKey);
  if (!self) return [];
  const rootKey = self.parent ?? self.key;
  const root = appList.find((a) => a.key === rootKey);
  if (!root) return [];
  const children = appList.filter(
    (a) => a.parent === rootKey && Number(a.operationCode[3]) >= 4,
  );
  if (children.length === 0) return [];
  return [root, ...children].map((a) => ({
    key: a.key,
    href: a.href,
    operationCode: a.operationCode,
  }));
}

/** タブとしての表示名。 */
export function appTabLabel(key: string, locale: Locale): string {
  const own = APP_TAB_LABEL[key]?.[locale];
  if (own) return own;
  const entry = appList.find((a) => a.key === key);
  return entry ? appLabel(entry, locale) : key;
}

/** アプリの表示名を言語ごとに解決する（未登録キー・ja は entry.label のまま）。 */
export function appLabel(entry: AppEntry, locale: Locale): string {
  if (locale === "ja") return entry.label;
  return APP_LABEL_I18N[entry.key]?.[locale] ?? entry.label;
}

/**
 * アプリの表示名を **key だけ**から解決する。
 *
 * `appLabel` は `AppEntry` を要るが、アプリ一覧を写した行（`lib/app-flags.ts` の
 * ZA11 の行など）は key と ja のラベルしか持っていない。そこで ja のまま出して
 * いたので、英語・中国語でもアプリ管理の一覧だけ日本語で並んでいた。
 */
export function appLabelForKey(
  key: string,
  fallbackJa: string,
  locale: Locale,
): string {
  // ja もアプリ一覧から引く — 呼び出し側の既定値は、アプリ名を変えたときに
  // 古い名前のまま残る（一覧に無い key のときだけ使う）。
  const entry = appList.find((a) => a.key === key);
  if (locale === "ja") return entry?.label ?? fallbackJa;
  return APP_LABEL_I18N[key]?.[locale] ?? entry?.label ?? fallbackJa;
}

/** カテゴリの表示名を言語ごとに解決する。 */
export function categoryLabel(category: AppCategory, locale: Locale): string {
  if (locale === "ja") return category;
  return CATEGORY_LABEL_I18N[category]?.[locale] ?? category;
}

/**
 * Returns the launcher apps grouped by category, in launcher order.
 */
export function getAppsByCategory(): Array<{
  category: AppCategory;
  apps: AppEntry[];
  color: string;
}> {
  return CATEGORY_ORDER.map((category) => ({
    category,
    apps: launcherApps.filter((app) => app.category === category),
    color: CATEGORY_COLORS[category],
  }));
}
