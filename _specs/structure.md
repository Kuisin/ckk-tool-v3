# Structure

> **この文書は配置の設計意図**であり、**実装の正ではない**。実装の正は
> `coolify/apps/nextjs-web/src/` の実ツリーで、画面の登録簿は
> `src/lib/app-list.ts`。機能を足したり移したりしたときは、ここも直すか、
> 直さないなら「実装の正はツリー」であることを思い出すこと。
> 既知のずれ（2026-09-05 時点）:
> - `lib/journal.ts` は**存在しない**。仕訳の組み立ては `lib/csv-export.ts`
>   の中にあり、会計連携 CSV の生成と一体になっている（現在は
>   `lib/accounting-export-core.ts`）。
> - `production/approvals/` は 一般カテゴリの `general/tasks`（GT11）へ移設済み。
> - システム設定は `settings/*` 配下（`admin/*` は旧パス）。
> - **2026-12 にカテゴリを組み替え、URL をカテゴリに合わせた**（下のツリーは旧配置のまま）:
>   組織 `org/*`（own-companies / plants / work-locations / storage-locations）、
>   業務設定 `config/*`（approval-settings / tax-categories / trial-pricing-engine /
>   notification-email）、連携 `integration/*`（order-intake / portal / api-clients /
>   accounting / ai-provider）、共有端末 `kiosk/*`（devices / cards / settings）、
>   システム管理 `settings/*`（users / privileged-access / activity / login-history /
>   apps / files / links）。設計依頼は `production/design-requests`、製品項目・製品種別は
>   `master/product-items` / `master/product-types`。一覧は `_specs/operation-code.md`。

```
src/
├── app/
│   ├── (dashboard)/
│   │   ├── layout.tsx
│   │   ├── page.tsx                                # ダッシュボード
│   │   │
│   │   ├── sales/                                  # 販売（§1 価格試算・価格・見積 / §2 注文受付 / §10 設計依頼）
│   │   │   ├── price-lists/                        # 価格表（顧客×製品。注文種別ごとの価格はバリアント）
│   │   │   │   ├── page.tsx
│   │   │   │   ├── new/page.tsx                    # 顧客×製品を選択。製品にリンク済みの確定価格試算を基準単価ソースに選択可
│   │   │   │   └── [id]/
│   │   │   │       ├── page.tsx
│   │   │   │       └── edit/page.tsx
│   │   │   ├── quotes/                             # 見積書
│   │   │   │   ├── page.tsx
│   │   │   │   ├── new/page.tsx
│   │   │   │   └── [id]/
│   │   │   │       ├── page.tsx
│   │   │   │       └── edit/page.tsx
│   │   │   ├── order-acceptances/                  # 注文請書（§2）
│   │   │   │   ├── page.tsx
│   │   │   │   ├── new/page.tsx
│   │   │   │   └── [id]/
│   │   │   │       ├── page.tsx
│   │   │   │       └── edit/page.tsx
│   │   │   ├── order-lines/                        # 注文明細（§3 SO21）
│   │   │   │   │                                   #   注文請書の明細行 = 実行の単位。
│   │   │   │   │                                   #   作成・編集は注文請書側なので
│   │   │   │   │                                   #   new / edit は持たない。
│   │   │   │   ├── page.tsx                        # 横断一覧（確定済みのみ）
│   │   │   │   └── [id]/page.tsx                   # 実行詳細（在庫照合・キャンセル）
│   │   │   ├── design-requests/                    # 設計依頼書（§10）
│   │   │   │   ├── page.tsx
│   │   │   │   ├── new/page.tsx
│   │   │   │   └── [id]/
│   │   │   │       ├── page.tsx
│   │   │   │       └── edit/page.tsx
│   │   │   └── trial-estimates/                    # 価格試算（SP11 価格試算・仕入実績連動。任意で製品にリンク）
│   │   │       ├── page.tsx
│   │   │       ├── new/page.tsx
│   │   │       └── [id]/page.tsx
│   │   │
│   │   ├── purchase/                               # 購買（素材仕入・外注管理）
│   │   │   ├── purchase-orders/                    # 素材発注書（承認フロー：依頼→承認→発注→入荷）
│   │   │   │   ├── page.tsx
│   │   │   │   ├── new/page.tsx
│   │   │   │   └── [id]/
│   │   │   │       ├── page.tsx                    # 詳細（承認状況・明細・入荷状況）
│   │   │   │       └── edit/page.tsx
│   │   │   ├── material-receipts/                  # 素材入荷・受入（発注 or 直接調達）
│   │   │   │   ├── page.tsx
│   │   │   │   ├── new/page.tsx
│   │   │   │   └── [id]/page.tsx
│   │   │   └── outsource-orders/                   # 外注依頼（センタレス・コーティング等）
│   │   │       ├── page.tsx
│   │   │       ├── new/page.tsx
│   │   │       └── [id]/
│   │   │           ├── page.tsx
│   │   │           └── edit/page.tsx
│   │   │
│   │   ├── production/                             # 生産（§4〜§7）
│   │   │   ├── work-orders/                        # 指示書（§3〜§7）
│   │   │   │   ├── page.tsx
│   │   │   │   ├── new/page.tsx
│   │   │   │   └── [id]/
│   │   │   │       ├── page.tsx                    # 詳細（工程ワークフロー DAG・分岐合流表示）
│   │   │   │       ├── edit/page.tsx
│   │   │   │       └── steps/
│   │   │   │           └── [stepId]/
│   │   │   │               └── page.tsx            # 工程実行画面（現場操作・数量/不良入力）
│   │   │   ├── pending-work-orders/                # 未処理指示書（WO31 — 作業キュー）
│   │   │   │   └── page.tsx                        #   未手配の注文明細 + 進行中の指示書
│   │   │   ├── design-files/                       # 設計図（WD21 — 図面の台帳）
│   │   │   │   │                                   #   版は (製品 × 受注元) ごと。
│   │   │   │   │                                   #   **版を登録・編集できる唯一の画面**
│   │   │   │   │                                   #   （製品マスタ MP13 / 設計依頼 WD13 は表示のみ）
│   │   │   │   │                                   #   製品の仕様（材種・寸法・製品項目）も版が持つ
│   │   │   │   ├── page.tsx                        # 一覧（1 行 = 1 系列）
│   │   │   │   ├── new/page.tsx                    # 版を 1 つ下書きで作る（?request= / ?item=。図脳 SXF 読み取り）
│   │   │   │   ├── [itemId]/page.tsx               # 1 製品の全系列（受注元ごとに節・版の一覧）
│   │   │   │   └── versions/[id]/page.tsx          # 版の詳細（下書き → (承認) → 確定、仕様・ファイルの編集）
│   │   │   ├── approvals/                          # 承認管理（§6）
│   │   │   │   ├── page.tsx                        # 承認依頼中一覧
│   │   │   │   └── [id]/page.tsx
│   │   │   └── inventory/                          # 在庫管理（§4・§5）
│   │   │       ├── products/                       # 製品在庫台帳
│   │   │       │   ├── page.tsx
│   │   │       │   └── [id]/page.tsx
│   │   │       └── materials/                      # 素材在庫台帳
│   │   │           ├── page.tsx
│   │   │           └── [id]/page.tsx
│   │   │
│   │   ├── shipping/                               # 出荷（§8）
│   │   │   ├── delivery-orders/                    # 出荷書
│   │   │   │   ├── page.tsx
│   │   │   │   ├── new/page.tsx
│   │   │   │   └── [id]/
│   │   │   │       ├── page.tsx
│   │   │   │       └── edit/page.tsx
│   │   │   ├── pending-shipments/                  # 未処理出荷書（DO31 — 作業キュー）
│   │   │   │   └── page.tsx                        #   未手配の注文明細 + 出荷準備中の出荷書
│   │   │   └── delivery-notes/                     # 納品書
│   │   │       ├── page.tsx
│   │   │       ├── new/page.tsx
│   │   │       └── [id]/
│   │   │           ├── page.tsx
│   │   │           └── edit/page.tsx
│   │   │
│   │   ├── billing/                                # 請求（§9）
│   │   │   ├── invoices/                           # 請求書
│   │   │   │   ├── page.tsx
│   │   │   │   └── [id]/page.tsx
│   │   │   └── closings/                           # 締日処理
│   │   │       ├── page.tsx
│   │   │       └── [id]/page.tsx
│   │   │
│   │   └── master/                                 # マスタ管理
│   │       ├── plants/                          # 拠点（製造・在庫・出荷の拠点）
│   │       │   ├── page.tsx
│   │       │   ├── new/page.tsx
│   │       │   └── [id]/
│   │       │       ├── page.tsx
│   │       │       └── edit/page.tsx
│   │       ├── business-partners/                  # 取引先（顧客・最終需要家・仕入先/外注先を
│   │       │   │                                   #   ロール付与で兼ねる。企業 2階層）
│   │       │   ├── page.tsx
│   │       │   ├── new/page.tsx
│   │       │   └── [id]/
│   │       │       ├── page.tsx
│   │       │       ├── edit/page.tsx
│   │       │       └── branches/                   # 支店
│   │       │           ├── new/page.tsx
│   │       │           └── [branchId]/
│   │       │               ├── page.tsx
│   │       │               └── edit/page.tsx
│   │       ├── products/                           # 製品
│   │       │   ├── page.tsx
│   │       │   ├── new/page.tsx
│   │       │   └── [id]/
│   │       │       ├── page.tsx
│   │       │       └── edit/page.tsx
│   │       ├── material-types/                     # 材種
│   │       │   ├── page.tsx
│   │       │   ├── new/page.tsx
│   │       │   └── [id]/
│   │       │       ├── page.tsx
│   │       │       └── edit/page.tsx
│   │       ├── materials/                          # 素材
│   │       │   ├── page.tsx
│   │       │   ├── new/page.tsx
│   │       │   └── [id]/
│   │       │       ├── page.tsx
│   │       │       └── edit/page.tsx
│   │       ├── process-steps/                      # 工程マスタ（工程カタログ・依存定義）
│   │       │   ├── page.tsx
│   │       │   ├── new/page.tsx
│   │       │   └── [id]/
│   │       │       ├── page.tsx
│   │       │       └── edit/page.tsx
│   │       ├── inspection-templates/               # 検査表テンプレート
│   │       │   ├── page.tsx
│   │       │   ├── new/page.tsx
│   │       │   └── [id]/
│   │       │       ├── page.tsx
│   │       │       └── edit/page.tsx
│   │       ├── defect-types/                       # 不良種類
│   │       │   ├── page.tsx
│   │       │   └── new/page.tsx
│   │       ├── regrind-items/                      # 再研磨品目（MP21 — 売る「役務」としての
│   │       │                                       #   研ぎ直し。値段はここに付く。
│   │       │                                       #   研ぐ工具は products 側の行）
│   │       ├── material-numbering/                 # 素材コード構成（MM41 — 材種/素材コードの部品）
│   │       ├── work-locations/                     # 作業場所（OL11 — 工程の実施場所）
│   │       ├── storage-locations/                  # 保管場所（OL21 — 棚・フロアマップのピン）
│   │       └── approval-settings/                  # 承認設定（承認フロー・グループ・代理）
│   │           ├── page.tsx
│   │           ├── new/page.tsx
│   │           └── [id]/
│   │               ├── page.tsx
│   │               └── edit/page.tsx
│   │
│   ├── api/
│   │   ├── pdf/                                    # Gotenberg PDF生成
│   │   │   ├── quote/route.ts                      # 見積書
│   │   │   ├── order-line/route.ts                 # 注文明細
│   │   │   ├── purchase-order/route.ts             # 素材発注書
│   │   │   ├── work-order/route.ts                 # 指示書
│   │   │   ├── delivery-order/route.ts             # 出荷書
│   │   │   ├── delivery-note/route.ts              # 納品書
│   │   │   └── invoice/route.ts                    # 請求書
│   │   ├── sse/                                    # SSE リアルタイム通知
│   │   │   ├── work-orders/[id]/route.ts           # 製造進捗
│   │   │   └── approvals/route.ts                  # 承認通知
│   │   └── export/
│   │       └── accounting/route.ts                 # 会計連携 CSV エクスポート
│   │
│   ├── (auth)/
│   │   └── login/page.tsx
│   │
│   └── layout.tsx
│
├── components/
│   ├── layout/
│   │   ├── AppShell.tsx                            # 'use client' — AppShell wrapper
│   │   └── AppNav.tsx                              # 'use client' — Navbar nav links
│   ├── ui/
│   │   ├── StatusBadge.tsx                         # status enum → Badge
│   │   ├── FieldValue.tsx                          # label/value display
│   │   ├── PageHeader.tsx                          # title + breadcrumbs + actions
│   │   ├── EmptyState.tsx                          # empty list placeholder
│   │   ├── ConfirmModal.tsx                        # destructive action confirm
│   │   ├── PdfButton.tsx                           # PDF download button
│   │   ├── JsonLocalizedText.tsx                   # ja/en JSON field renderer
│   │   └── MoneyText.tsx                           # formatted currency
│   ├── sales/
│   │   ├── ProductPriceResolverInput.tsx
│   │   ├── QuoteItemsTable.tsx
│   │   └── OrderAcceptanceForm.tsx
│   ├── production/
│   │   ├── WorkOrderStepsPanel.tsx
│   │   ├── WorkflowGraph.tsx                       # 工程 DAG（分岐・合流）表示
│   │   ├── StepCard.tsx                            # 工程カード（数量・不良内訳バッジ含む）
│   │   ├── StepQuantityForm.tsx                    # 受入/良品/不良(半製品・廃棄・手直し)入力
│   │   ├── ApprovalStatusPanel.tsx
│   │   ├── InspectionRecordForm.tsx
│   │   ├── DefectRecordForm.tsx
│   │   ├── InventoryBadge.tsx
│   │   └── AuditTimeline.tsx
│   ├── purchase/
│   │   ├── PurchaseOrderForm.tsx                   # 素材発注書フォーム（@mantine/form）
│   │   ├── PurchaseOrderItemsTable.tsx             # 発注明細（素材×拠点×数量×単価）
│   │   └── PurchaseApprovalPanel.tsx               # 承認状況・承認/差し戻し操作
│   └── master/
│       ├── CustomerSelect.tsx
│       ├── PlantSelect.tsx                       # 拠点選択
│       └── [entity]Table.tsx                       # per master entity
│
├── lib/
│   ├── db.ts                                       # Prisma client
│   ├── auth.ts                                     # Auth.js v5 設定
│   ├── journal.ts                                  # ⚠️ 未実装 — 仕訳の組み立ては csv-export.ts の中
│   ├── accounting-export-core.ts                   # 会計連携 仕訳 CSV 生成
│   ├── inventory.ts                                # 在庫引当・予約ロジック
│   ├── pricing.ts                                  # 価格試算原価計算・価格表解決・見積自動生成・値引き計算
│   ├── numbering.ts                                # 採番ロジック（EST/QOT/ORD/DRN/INV/PO）
│   ├── purchasing.ts                               # 素材発注 承認フロー・在庫予約連携
│   ├── workflow.ts                                 # 製造ワークフロー依存解決・実行可否・DAG分岐合流/数量伝播
│   └── notifications.ts                            # 通知（SSE / メール / Nextcloud）
│
└── types/
    ├── auth.ts
    ├── sales.ts
    ├── production.ts
    ├── inventory.ts
    └── shipping.ts
```
