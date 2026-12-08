# 操作コード（画面番号）

キーボードから **4 文字の操作コード** で任意の画面へ直接ジャンプする機能。
マニュアルや会話で画面を指す名前としても使う。

実装: `coolify/apps/nextjs-web/src/lib/app-list.ts` — **コードを書く場所はここだけ**。
`src/lib/operation-codes.ts` は `appList` から新規・詳細のコードを組み立てるだけで、
アプリのコードを 1 つも持たない。規則は `operation-codes.test.ts` が守る。
`tools/demo-system/` は旧方式のままの複製（参照しない）。

---

## 形式

```
C  F  A  S
│  │  │  └─ 数字  画面       1 一覧 / 2 新規 / 3 詳細 / 4〜9 そのアプリの別画面
│  │  └──── 数字  アプリ     1 主 / 2 従・派生 / 3 作業キュー / 4 設定
│  └─────── 英字  ファミリー  同じ物を扱うアプリの組
└────────── 英字  カテゴリ    業務の工程
```

**英字 2 文字 + 数字 2 文字の固定 4 文字**（`^[A-Z]{2}[1-9]{2}$`）。数字の桁に英字は使わず、
`0` も使わない。入力は大文字に正規化する。

- **ファミリー（2 文字目）** は 1 画面ではなく**扱う物**の頭文字。同じ物を扱うアプリは
  同じ文字を共有する — `SO` = 注文 なので、注文請書は `SO1_`、注文明細は `SO2_`。
  単独のアプリは 1 つだけのファミリーで、アプリ番号は `1`（`SQ1_` 見積書）。
- **アプリ（3 文字目）** は画面番号と同じく**意味を持つ**（2026-12 に揃えた）:

  | 番号 | 役割 | 例 |
  |---|---|---|
  | `1` | 主たる書類・マスタ | `SO11` 注文請書 / `WO11` 指示書 / `MP11` 製品 |
  | `2` | 従・派生（主から生まれる・主に付随する記録） | `SO21` 注文明細 / `PO21` 素材入荷 / `WD21` 設計図 / `MM21` 材種 |
  | `3` | 作業キュー（未処理） | `WO31` 未処理指示書 / `DO31` 未処理出荷書 |
  | `4` | 設定・部品マスタ | `MP41` 製品設定 / `MM41` 素材コード構成 / `IM41` 移動タイプ |

  どのファミリーにも `1` がある。番号は詰めない（キューしか無ければ `1` と `3` で
  `2` は欠番）。以前は「ファミリーの中で 1 から詰めて振る」だったので、同じ `2` が
  明細にもキューにも設定にも使われ、番号から何の画面かが読めなかった。
  旧コード → 新コード: `WO21`→`WO31` / `DO21`→`DO31` / `IM21`→`IM41` /
  `MP31`→`MP41`（タブ `MP34`→`MP44`）/ `MM31`→`MM41`。共有端末アプリは
  同じファミリーに対等なアプリが 4 つ並んでいたので、ファミリーを分けた:
  `KT21`→`KS11`（指示書スキャン）/ `KT31`→`KW11`（指示書一覧）/
  `KT41`→`KL11`（作業場所の工程）。
- **画面（4 文字目）** の意味は全アプリ共通。新規画面の無いアプリには `_2` が無い —
  あとで埋める欠番ではない。
- ランチャーのカードに出るコードは一覧画面なので、必ず `1` で終わる。
- **旧方式の接頭辞は使わない**（`CM` `SA` `PU` `PD` `ST` `SH` `BL` `MS` `DC` `SY`）。
  古い資料に残ったコードを新しいコードと取り違えないため。

### カテゴリ（1 文字目）

| | カテゴリ | 読み | 何を置くか |
|---|---|---|---|
| `G` | 一般 | General | 自分のやること・フォーム・社内文書 |
| `S` | 販売 | Sales | 価格 → 見積 → 注文 |
| `P` | 購買 | Purchasing | 購買依頼・素材の発注と入荷・外注 |
| `W` | 生産 | Work | 指示書・設計（依頼と図面）・工程一覧 |
| `I` | 在庫 | Inventory | 在庫・入出庫・棚卸 |
| `D` | 出荷 | Delivery | 出荷書・納品書 |
| `B` | 請求 | Billing | 請求書・締日処理 |
| `M` | マスタ | Master data | 何を売り、どう作るか — 取引先・品目・工程（業務が日々触る） |
| `O` | 組織 | Organization | 誰が・どこで — 自社法人・拠点・場所 |
| `C` | 業務設定 | Configuration | 業務の決め事 — 承認・税・価格試算の式・通知 |
| `X` | 連携 | eXternal | 外との口 — 取込・ポータル・API・会計・AI |
| `K` | 共有端末 | Kiosk | 現場のタブレットとカード |
| `Z` | システム管理 | (admin) | 利用者・権限・履歴・基盤 |
| `H` | ヘルプ | Help | マニュアル |

カテゴリの色・アイコン・en/zh は `app-list.ts`（`CATEGORY_*`）と `lib/icons.ts`。
URL もカテゴリに合わせてある（`/org/*` `/config/*` `/integration/*` `/kiosk/*`。
システム管理は `/settings/*`）。

### 1 枚のカードにまとめたアプリ（`parent`）

別々の画面を 1 つのアプリとして並べるものがある。`app-list.ts` で `parent` を持つ行は
**ランチャーに並ばず**、親アプリの別画面として開く。権限・公開フラグ・ページのゲートは
その行自身のものをそのまま使う（画面は別の URL のまま）。

| 4 文字目 | 開き方 | 例 |
|---|---|---|
| `4`〜`9` | 親の画面の上に出る**タブ**（`components/layout/AppRouteTabs.tsx`） | `ZL14` ログイン履歴 = 履歴 `ZL11` のタブ |
| `2` | 親の一覧の**新規ボタン**から開く | `IM12` 手動入出庫 = 入出庫伝票 `IM11` の新規 |

親のタブとしての名前（履歴 の中の「操作履歴」）は `APP_TAB_LABEL`。

---

## コード一覧

`app-list.ts` から起こした表。食い違ったら**コードが正**。

### `G` 一般

| コード | アプリ | 新規 | 詳細 | パス | en | zh |
|---|---|---|---|---|---|---|
| `GH11` | ホーム（アプリではない — カードは無い） | — | — | `/` | Home | 首页 |
| `GT11` | 未処理一覧 | — | — | `/general/tasks` | Pending list | 未处理列表 |
| `GF11` | フォーム | `GF12` | `GF13` | `/general/forms` | Forms | 表单 |
| `GD11` | 社内文書 | `GD12` | `GD13` | `/general/documents` | Internal documents | 内部文档 |
| `GB11` | 不具合報告 | — | — | `/general/bug-reports` | Bug reports | 错误报告 |

### `S` 販売

| コード | アプリ | 新規 | 詳細 | パス | en | zh |
|---|---|---|---|---|---|---|
| `SP11` | 価格試算 | `SP12` | `SP13` | `/sales/trial-estimates` | Price estimates | 价格试算 |
| `SP21` | 価格表 | `SP22` | `SP23` | `/sales/price-lists` | Price lists | 价格表 |
| `SQ11` | 見積書 | `SQ12` | `SQ13` | `/sales/quotes` | Quotes | 报价单 |
| `SO11` | 注文請書 | `SO12` | `SO13` | `/sales/order-acceptances` | Order acceptances | 订单确认书 |
| `SO21` | 注文明細 | — | `SO23` | `/sales/order-lines` | Order lines | 订单明细 |

### `P` 購買

| コード | アプリ | 新規 | 詳細 | パス | en | zh |
|---|---|---|---|---|---|---|
| `PR11` | 購買依頼 | `PR12` | `PR13` | `/purchase/purchase-requests` | Purchase requests | 采购申请 |
| `PO11` | 素材発注書 | `PO12` | `PO13` | `/purchase/purchase-orders` | Material purchase orders | 材料采购单 |
| `PO21` | 素材入荷 | `PO22` | `PO23` | `/purchase/material-receipts` | Material receipts | 材料到货 |
| `PO24` | 納品書の読み取り（素材入荷 の別画面） | — | — | `/purchase/material-receipts/intake` | Read a delivery note | 读取送货单 |
| `PS11` | 外注依頼 | `PS12` | `PS13` | `/purchase/outsource-orders` | Outsource orders | 外协委托单 |

### `W` 生産

| コード | アプリ | 新規 | 詳細 | パス | en | zh |
|---|---|---|---|---|---|---|
| `WO11` | 指示書 | `WO12` | `WO13` | `/production/work-orders` | Work orders | 工单 |
| `WO31` | 未処理指示書 | — | — | `/production/pending-work-orders` | Pending work orders | 未处理工单 |
| `WD11` | 設計依頼 | `WD12` | `WD13` | `/production/design-requests` | Design requests | 设计委托 |
| `WD21` | 設計図 | `WD22` | `WD23` | `/production/design-files` | Drawings | 图纸 |
| `WL11` | 工程一覧 | — | — | `/production/work-location-board` | Step board | 工序看板 |

### `I` 在庫

| コード | アプリ | 新規 | 詳細 | パス | en | zh |
|---|---|---|---|---|---|---|
| `IS11` | 在庫台帳 | — | — | `/inventory` | Stock ledger | 库存台账 |
| `IS14` | 保管場所別在庫（在庫台帳 のタブ） | — | — | `/inventory/stock` | Stock by location | 按存放位置库存 |
| `IS21` | 在庫・所要量 | — | — | `/inventory/requirements` | Stock requirements | 库存・所要量 |
| `IM11` | 入出庫伝票 | — | `IM13` | `/inventory/movements` | Stock movements | 出入库单 |
| `IM12` | 手動入出庫（入出庫伝票 の新規画面） | — | — | `/inventory/goods-movement` | Manual stock movement | 手动出入库 |
| `IM41` | 移動タイプ | — | — | `/inventory/movement-types` | Movement types | 移动类型 |
| `IC11` | 棚卸 | `IC12` | `IC13` | `/inventory/stock-takes` | Stocktaking | 盘点 |

### `D` 出荷

| コード | アプリ | 新規 | 詳細 | パス | en | zh |
|---|---|---|---|---|---|---|
| `DO11` | 出荷書 | `DO12` | `DO13` | `/shipping/delivery-orders` | Delivery orders | 出货单 |
| `DO31` | 未処理出荷書 | — | — | `/shipping/pending-shipments` | Pending shipments | 未处理出货 |
| `DN11` | 納品書 | `DN12` | `DN13` | `/shipping/delivery-notes` | Delivery notes | 送货单 |

### `B` 請求

| コード | アプリ | 新規 | 詳細 | パス | en | zh |
|---|---|---|---|---|---|---|
| `BI11` | 請求書 | `BI12` | `BI13` | `/billing/invoices` | Invoices | 请款单 |
| `BC11` | 締日処理 | `BC12` | `BC13` | `/billing/closings` | Billing closing | 结算处理 |

### `M` マスタ

| コード | アプリ | 新規 | 詳細 | パス | en | zh |
|---|---|---|---|---|---|---|
| `MB11` | 取引先 | `MB12` | `MB13` | `/master/business-partners` | Business partners | 业务伙伴 |
| `MP11` | 製品 | `MP12` | `MP13` | `/master/products` | Products | 产品 |
| `MP21` | 再研磨品目 | `MP22` | — | `/master/regrind-items` | Regrind items | 再研磨服务 |
| `MP41` | 製品設定 | — | — | `/master/product-items` | Product settings | 产品设置 |
| `MP44` | 製品種別（製品設定 のタブ） | — | — | `/master/product-types` | Product types | 产品类别 |
| `MM11` | 素材 | `MM12` | `MM13` | `/master/materials` | Materials | 材料 |
| `MM21` | 材種 | `MM22` | `MM23` | `/master/material-types` | Material types | 材料类别 |
| `MM41` | 素材コード構成 | — | — | `/master/material-numbering` | Material code parts | 材料编号构成 |
| `MC11` | 料金項目 | `MC12` | — | `/master/charge-items` | Charge items | 费用项目 |
| `MR11` | 工程マスタ | `MR12` | `MR13` | `/master/process-steps` | Process steps | 工序主数据 |
| `MQ11` | 検査表テンプレート | `MQ12` | `MQ13` | `/master/inspection-templates` | Inspection templates | 检查表模板 |
| `MQ21` | 不良種類 | `MQ22` | `MQ23` | `/master/defect-types` | Defect types | 不良类别 |

### `O` 組織

| コード | アプリ | 新規 | 詳細 | パス | en | zh |
|---|---|---|---|---|---|---|
| `OC11` | 自社法人 | `OC12` | `OC13` | `/org/own-companies` | Own companies | 本公司法人 |
| `OS11` | 拠点 | `OS12` | `OS13` | `/org/plants` | Sites | 据点 |
| `OL11` | 作業場所 | — | — | `/org/work-locations` | Work locations | 作业场所 |
| `OL21` | 保管場所 | — | — | `/org/storage-locations` | Storage locations | 存放位置 |

### `C` 業務設定

| コード | アプリ | 新規 | 詳細 | パス | en | zh |
|---|---|---|---|---|---|---|
| `CA11` | 承認設定 | `CA12` | `CA13` | `/config/approval-settings` | Approval settings | 审批设置 |
| `CT11` | 税区分 | — | — | `/config/tax-categories` | Tax categories | 税种 |
| `CP11` | 価格試算設定 | — | — | `/config/trial-pricing-engine` | Price estimate settings | 价格试算设置 |
| `CN11` | 通知メール | — | — | `/config/notification-email` | Notification email | 通知邮件 |

### `X` 連携

| コード | アプリ | 新規 | 詳細 | パス | en | zh |
|---|---|---|---|---|---|---|
| `XO11` | 注文書取込 | — | — | `/integration/order-intake` | Order intake | 订单导入 |
| `XP11` | 取引先ポータル | — | — | `/integration/portal` | Partner portal | 客户门户 |
| `XA11` | API クライアント | — | — | `/integration/api-clients` | API clients | API 客户端 |
| `XC11` | 会計連携 | — | — | `/integration/accounting` | Accounting export | 会计对接 |
| `XI11` | AI プロバイダ | — | — | `/integration/ai-provider` | AI provider | AI 服务商 |

### `K` 共有端末

| コード | アプリ | 新規 | 詳細 | パス | en | zh |
|---|---|---|---|---|---|---|
| `KD11` | 端末 | — | — | `/kiosk/devices` | Devices | 终端 |
| `KD14` | 共有端末設定（端末 のタブ） | — | — | `/kiosk/settings` | Shared device settings | 共用终端设置 |
| `KC11` | QRカード | — | — | `/kiosk/cards` | QR cards | 二维码卡 |
| `KT11` | 工程実行（共有端末アプリ） | — | — | `/steps`（nextjs-kiosk） | Step Execution | 工序执行 |
| `KS11` | 指示書スキャン（共有端末アプリ） | — | — | `/wo-scan`（nextjs-kiosk） | Work Order Scan | 工单扫码 |
| `KW11` | 指示書一覧（共有端末アプリ） | — | — | `/wo-list`（nextjs-kiosk） | Work order list | 工单列表 |
| `KL11` | 作業場所の工程（共有端末アプリ） | — | — | `/work-location`（nextjs-kiosk） | Work Location Steps | 作业场所工序 |

### `Z` システム管理

| コード | アプリ | 新規 | 詳細 | パス | en | zh |
|---|---|---|---|---|---|---|
| `ZU11` | ユーザー | — | — | `/settings/users` | Users | 用户 |
| `ZU21` | 特権アクセス | — | — | `/settings/privileged-access` | Privileged access | 特权访问 |
| `ZL11` | 履歴 | — | — | `/settings/activity` | History | 历史 |
| `ZL14` | ログイン履歴（履歴 のタブ） | — | — | `/settings/login-history` | Login history | 登录历史 |
| `ZA11` | アプリ | — | — | `/settings/apps` | Apps | 应用 |
| `ZF11` | ファイル | — | — | `/settings/files` | Files | 文件 |
| `ZK11` | リンク | — | — | `/settings/links` | Links | 链接 |

### `H` ヘルプ

| コード | アプリ | 新規 | 詳細 | パス | en | zh |
|---|---|---|---|---|---|---|
| `HM11` | マニュアル | — | — | `/manual/ja` | Manual | 操作手册 |
| `HM21` | 管理マニュアル | — | — | `/admin-manual/ja` | Admin manual | 管理手册 |

---

## 追加・変更の手順

1. `app-list.ts` に 1 行足す（`operationCode` は一覧のコード。新規・詳細があれば `screens`）。
   既存のファミリーに入るならそのファミリーの次の番号、無ければ新しい文字を選ぶ。
2. `APP_LABEL_I18N` に en / zh、`lib/icons.ts` にアイコン。
3. この表と `_specs/i18n-glossary.md` §3.2 に 1 行足す。
4. `pnpm test -- src/lib/operation-codes.test.ts`（形式・重複・カテゴリの文字・並び）。

アプリを消したときは、ファミリーの中を詰め直す（番号が飛ぶと試験が落ちる）。
利用開始後にコードを動かすのは利用者への影響が大きいので、そのときは
「欠番を許す」に試験のほうを変える判断をすること。
