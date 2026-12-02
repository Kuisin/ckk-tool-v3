# Operation codes — proposal for a clean renumbering

> **Status: proposal, nothing is implemented.** The current scheme
> (`_specs/operation-code.md`, `lib/operation-codes.ts`, `lib/app-list.ts`) stays in force
> until this is approved. The system is not in use yet, so the proposal renumbers
> everything from scratch and keeps **no** old code, alias or redirect.

## 1. Why change

The current code is `{CAT:2 letters}{MODE:1 digit}{IDX:1 char}` (`SA13` = 見積書 新規).

- The index is one character, so it overflowed into letters: `MS0A`…`MS0I`, `SY0A`…`SY0J`.
  `SY0G` does not read as "the 16th system app".
- Moves and removals left holes: `PD01` `PD03` `PD04` `PD07` `PD08` `MS02` `MS03` `SA15`.
- The order no longer follows the work: `ST06` and `ST09` sit before `ST04` in the launcher.
- Both letters are spent on the category, so nothing in the code says *which* app it is,
  and nothing shows that 注文請書 and 注文明細 belong together.
- マスタ (16 apps) and システム (19 apps) mix unrelated things.

## 2. The rule

```
C  F  A  S
│  │  │  └─ digit   Screen   1 一覧 / 2 新規 / 3 詳細 / 4–9 other screens of the app
│  │  └──── digit   App      1, 2, 3 … inside the family
│  └─────── letter  Family   apps that work on the same thing
└────────── letter  Category the work process
```

Always **2 letters + 2 digits**, pattern `^[A-Z]{2}[1-9]{2}$`. No letters in the digit
part, no `0`, no fifth character (the reserved `N` suffix is dropped).

- **Family (2nd letter)** — a mnemonic for the *thing*, not for one screen. Apps that work
  on the same thing share it: `SO` = 注文, so 注文請書 is `SO1_` and 注文明細 is `SO2_`.
  A stand-alone app is a family of one and is always app `1` (`SQ1_` 見積書).
- **App (3rd character)** — numbered in the order the work flows.
- **Screen (4th character)** — the same meaning everywhere. An app with no 新規 simply has
  no `_2`; that is not a hole to fill later.
- The code on a launcher card is the 一覧 screen, so it always ends in `1`.
- **No code reuses an old one.** No family pair equals an old prefix
  (`CM` `SA` `PU` `PD` `ST` `SH` `BL` `MS` `DC` `SY`), so an old code can never be
  mistaken for a new one.
- No exception is needed for system apps any more; they follow the same rule.

**Categories (1st letter)**

| | Category | Reads as | Apps | was |
|---|----------|----------|------|-----|
| `G` | 一般 | General | 4 | `CM` |
| `S` | 販売 | Sales | 5 | `SA` |
| `P` | 購買 | Purchasing | 4 | `PU` |
| `W` | 生産 | Work (work orders) | 5 | `PD` |
| `I` | 在庫 | Inventory | 7 | `ST` |
| `D` | 出荷 | Delivery | 3 | `SH` |
| `B` | 請求 | Billing | 2 | `BL` |
| `M` | マスタ | Master data | 12 | `MS` + `SY` (part) |
| `O` | 組織 | Organization | 4 | `MS` (part) — **new** |
| `C` | 業務設定 | Configuration | 4 | `MS` + `SY` (part) — **new** |
| `X` | 連携 | eXternal integration | 5 | `SY` (part) — **new** |
| `K` | 共有端末 | Kiosk | 3 | `SY` (part) — **new** |
| `Z` | システム管理 | (admin) | 7 | `SY` (part) |
| `H` | ドキュメント | Help | 2 | `DC` |

マスタ has 12 apps but only 6 families, which is what the launcher groups by.

## 3. Proposed codes

One row per app. `—` = the app has no such screen. "was" is the current 一覧 code.

### 3.1 一般 — `G`

| Family | App | 一覧 | 新規 | 詳細 | was |
|--------|-----|------|------|------|-----|
| `GH` Home | ホーム（ダッシュボード） | GH11 | — | — | CM00 |
| `GT` Tasks | 未処理一覧 | GT11 | — | — | CM01 |
| `GF` Forms | フォーム | GF11 | GF12 | GF13 | CM02 |
| `GD` Documents | 社内文書 | GD11 | GD12 | GD13 | CM03 |

### 3.2 販売 — `S`

| Family | App | 一覧 | 新規 | 詳細 | was |
|--------|-----|------|------|------|-----|
| `SP` 価格 Price | 価格試算 | SP11 | SP12 | SP13 | SA01 |
| | 価格表 | SP21 | SP22 | SP23 | SA02 |
| `SQ` 見積 Quote | 見積書 | SQ11 | SQ12 | SQ13 | SA03 |
| `SO` 注文 Order | 注文請書 | SO11 | SO12 | SO13 | SA04 |
| | 注文明細 | SO21 | — | SO23 | SA05 |

### 3.3 購買 — `P`

| Family | App | 一覧 | 新規 | 詳細 | Other | was |
|--------|-----|------|------|------|-------|-----|
| `PR` 購買依頼 Request | 購買依頼 | PR11 | PR12 | PR13 | | PU01 |
| `PO` 素材発注 Order | 素材発注書 | PO11 | PO12 | PO13 | | PU02 |
| | 素材入荷 | PO21 | PO22 | PO23 | PO24 納品書の読み取り | PU03 |
| `PS` 外注 Subcontract | 外注依頼 | PS11 | PS12 | PS13 | | PU04 |

### 3.4 生産 — `W`

| Family | App | 一覧 | 新規 | 詳細 | was |
|--------|-----|------|------|------|-----|
| `WO` 指示書 Work order | 指示書 | WO11 | WO12 | WO13 | PD02 |
| | 未処理指示書 | WO21 | — | — | PD05 |
| `WD` 設計 Design | 設計依頼書 | WD11 | WD12 | WD13 | SA06 |
| | 設計図 | WD21 | WD22 | WD23 | PD06 |
| `WL` 作業場所 Location board | 作業場所一覧 | WL11 | — | — | PD09 |

### 3.5 在庫 — `I`

| Family | App | 一覧 | 新規 | 詳細 | was |
|--------|-----|------|------|------|-----|
| `IS` 在庫 Stock | 在庫管理 | IS11 | — | — | ST01 |
| | 在庫一覧 | IS21 | — | — | ST02 |
| | 在庫・所要量 | IS31 | — | — | ST03 |
| `IM` 入出庫 Movement | 入出庫伝票 | IM11 | — | IM13 | ST04 |
| | 手動入出庫 | IM21 | — | — | ST06 |
| | 移動タイプ | IM31 | — | — | ST09 |
| `IC` 棚卸 Count | 棚卸 | IC11 | IC12 | IC13 | ST05 |

### 3.6 出荷 — `D`

| Family | App | 一覧 | 新規 | 詳細 | was |
|--------|-----|------|------|------|-----|
| `DO` 出荷書 Delivery order | 出荷書 | DO11 | DO12 | DO13 | SH01 |
| | 未処理出荷書 | DO21 | — | — | SH03 |
| `DN` 納品書 Delivery note | 納品書 | DN11 | DN12 | DN13 | SH02 |

### 3.7 請求 — `B`

| Family | App | 一覧 | 新規 | 詳細 | was |
|--------|-----|------|------|------|-----|
| `BI` 請求書 Invoice | 請求書 | BI11 | BI12（手動請求） | BI13 | BL01 |
| `BC` 締日 Closing | 締日処理 | BC11 | BC12 | BC13 | BL02 |

### 3.8 マスタ — `M`

| Family | App | 一覧 | 新規 | 詳細 | was |
|--------|-----|------|------|------|-----|
| `MB` 取引先 Business partner | 取引先 | MB11 | MB12 | MB13 | MS01 |
| `MP` 製品 Product | 製品 | MP11 | MP12 | MP13 | MS04 |
| | 再研磨品目 | MP21 | MP22 | — | MS0H |
| | 製品項目 | MP31 | — | — | SY03 |
| | 製品種別 | MP41 | — | — | SY04 |
| `MM` 素材 Material | 素材 | MM11 | MM12 | MM13 | MS06 |
| | 材種 | MM21 | MM22 | MM23 | MS05 |
| | 採番構成 | MM31 | — | — | MS07 |
| `MC` 料金 Charge | 料金マスタ | MC11 | MC12 | — | MS0G |
| `MR` 工程 pRocess | 工程マスタ | MR11 | MR12 | MR13 | MS08 |
| `MQ` 品質 Quality | 検査表テンプレート | MQ11 | MQ12 | MQ13 | MS09 |
| | 不良種類 | MQ21 | MQ22 | MQ23 | MS0A |

### 3.9 組織 — `O` (new)

| Family | App | 一覧 | 新規 | 詳細 | was |
|--------|-----|------|------|------|-----|
| `OC` 自社法人 Company | 自社法人 | OC11 | OC12 | OC13 | MS0I |
| `OS` 拠点 Site | 拠点 | OS11 | OS12 | OS13 | MS0C |
| `OL` 場所 Location | 作業場所 | OL11 | — | — | MS0D |
| | 保管場所 | OL21 | — | — | MS0E |

### 3.10 業務設定 — `C` (new)

| Family | App | 一覧 | 新規 | 詳細 | was |
|--------|-----|------|------|------|-----|
| `CA` 承認 Approval | 承認設定 | CA11 | CA12 | CA13 | MS0B |
| `CT` 税 Tax | 税区分 | CT11 | — | — | MS0F |
| `CP` 価格試算 Pricing engine | 価格試算計算 | CP11 | — | — | SY02 |
| `CN` 通知 Notification | 通知メール | CN11 | — | — | SY0F |

### 3.11 連携 — `X` (new)

| Family | App | 一覧 | was |
|--------|-----|------|-----|
| `XO` 注文書取込 Order intake | 注文書取込 | XO11 | SY0C |
| `XP` ポータル Portal | 取引先ポータル | XP11 | SY0H |
| `XA` API | API クライアント | XA11 | SY0I |
| `XC` 会計 aCcounting | 会計連携 | XC11 | SY0J |
| `XI` AI | AI プロバイダ | XI11 | SY0E |

### 3.12 共有端末 — `K` (new)

| Family | App | 一覧 | was |
|--------|-----|------|-----|
| `KD` 端末 Device | 端末管理 | KD11 | SY09 |
| | 共有端末設定 | KD21 | SY0A |
| `KC` カード Card | QRカード管理 | KC11 | SY08 |

### 3.13 システム管理 — `Z`

| Family | App | 一覧 | 詳細 | was |
|--------|-----|------|------|-----|
| `ZU` ユーザー User | ユーザー管理 | ZU11 | ZU13 | SY01 |
| | 特権アクセス | ZU21 | — | SY0G |
| `ZL` 履歴 Log | 操作履歴 | ZL11 | — | SY07 |
| | ログイン履歴 | ZL21 | — | SY0D |
| `ZA` アプリ Apps | アプリ管理 | ZA11 | — | SY05 |
| `ZF` ファイル Files | ファイル管理 | ZF11 | — | SY06 |
| `ZK` リンク linKs | リンク管理 | ZK11 | — | SY0B |

### 3.14 ドキュメント — `H`

| Family | App | 一覧 | was |
|--------|-----|------|-----|
| `HM` マニュアル Manual | マニュアル | HM11 | DC01 |
| | 管理マニュアル | HM21 | DC02 |

## 4. Decisions to confirm

1. **Category letters.** 購買 and 生産 both want `P`, 生産 and マスタ both want `M`. The proposal
   gives 購買 `P`, マスタ `M`, and 生産 `W` (its documents are **w**ork orders, so 指示書 = `WO`).
   The alternative is 生産 `F` (Factory).
2. **Families that join apps** — confirm each pairing:
   価格試算 + 価格表 (`SP`) / 注文請書 + 注文明細 (`SO`) / 素材発注書 + 素材入荷 (`PO`) /
   指示書 + 未処理指示書 (`WO`) / 設計依頼書 + 設計図 (`WD`) / 出荷書 + 未処理出荷書 (`DO`) /
   在庫管理 + 在庫一覧 + 在庫・所要量 (`IS`) / 入出庫伝票 + 手動入出庫 + 移動タイプ (`IM`) /
   製品 + 再研磨品目 + 製品項目 + 製品種別 (`MP`) / 素材 + 材種 + 採番構成 (`MM`) /
   検査表テンプレート + 不良種類 (`MQ`) / 作業場所 + 保管場所 (`OL`) /
   端末管理 + 共有端末設定 (`KD`) / ユーザー管理 + 特権アクセス (`ZU`) /
   操作履歴 + ログイン履歴 (`ZL`) / マニュアル + 管理マニュアル (`HM`).
3. **Apps that moved category because of their family.** 製品項目・製品種別 go from システム to
   マスタ (next to 製品); 採番構成 stays in マスタ (next to 素材); 移動タイプ stays in 在庫.
   承認設定・税区分 move from マスタ to 業務設定. 設計依頼書 moves from 販売 to 生産
   (next to 設計図) — decided.
4. **Families cannot cross categories.** 作業場所一覧 (`WL`, 生産 — the daily board of what
   runs where) and 作業場所 (`OL`, 組織 — the master that defines the places) stay apart, as
   do 価格試算 (`SP`) and 価格試算計算 (`CP`).
5. **Apps that look like duplicates of each other** — only the codes are cleaned here; whether
   to merge the apps themselves is a separate decision:
   在庫管理 / 在庫一覧 (two views of the same stock) and 入出庫伝票 / 手動入出庫 (the second
   creates the first by hand — it could become the 新規 screen `IM12`).
6. **URLs stay as they are** (`/master/*`, `/settings/*`). Only the launcher category, its
   colour and the code change.

## 5. What the implementation will touch (after approval)

- `lib/operation-codes.ts` — the registry, pattern, `makeResource` (family + app + screen
  digit instead of prefix + mode + index), and its tests.
- `lib/app-list.ts` — `operationCode` and `category` of every app, four new `AppCategory`
  values with colour, icon and ja/en/zh label (`_specs/design.md` §1.1, glossary §3.1);
  the launcher order follows §3, with a family kept together.
- `_specs/operation-code.md` (replaced by this file's content), `_specs/design.md` §6,
  `_specs/i18n-glossary.md` §3.2, `CLAUDE.md`, `coolify/apps/nextjs-web/CLAUDE.md`.
- Manuals (`content/manual`, `content/internal`, ja/en/zh), `field-help`, screenshots tooling
  (`tools/docs-screenshots`), walkthrough scripts, `tools/rbac-matrix`.
- Code comments across both apps and `shared-db` that name a screen by its code
  (roughly 1,300 files match the old code pattern today).

No data migration: codes are not stored in the database. URLs do not change.

## 6. App names (ja / en / zh)

Renaming happens in the same pass as the codes. Today the names follow no single rule:
`工程マスタ` next to `製品`, `ユーザー管理` in ja but `Users` in en, `Quote` (singular) next to
`Business partners` (plural), and several en/zh labels in `app-list.ts` that differ from
`_specs/i18n-glossary.md` §3.2.

### 6.1 Rules

1. **An app is named after the thing it holds** — a plain noun. No `〜マスタ` / `〜管理` /
   `〜一覧` suffix (zh: no `〜管理` / `〜主数据`); the category already says what kind of app it is.
   A suffix stays only when the name is not a thing but an activity (`締日処理`, `棚卸`) or a
   settings page (`承認設定`, `共有端末設定`).
2. **Documents use the document's own name** (`見積書`, `指示書`). A request is `〜依頼`
   without `書`, like 購買依頼 and 外注依頼.
3. **en: plural for anything countable** (the app is the list), sentence case.
   **zh:** the glossary term, no measure-word or `管理` padding.
4. **Two apps never differ only by a suffix** (`作業場所` / `作業場所一覧`), and an app is never
   named like its category (`Inventory` inside Inventory).
5. `app-list.ts` and the glossary must say the same thing; where they differ today the
   table below picks one.

### 6.2 Names that change

Only rows where at least one language changes. **Bold** = changed.

| Code | ja now → proposed | en now → proposed | zh now → proposed |
|------|-------------------|-------------------|-------------------|
| GT11 | 未処理一覧 | Pending list | 未处理列表 |
| SP11 | 価格試算 | Price estimate → **Price estimates** | 价格试算 |
| SP21 | 価格表 | Price list → **Price lists** | 价格表 |
| SQ11 | 見積書 | Quote → **Quotes** | 报价单 |
| SO11 | 注文請書 | Order acceptance → **Order acceptances** | 订单确认书 |
| SO21 | 注文明細 | Order line → **Order lines** | 订单明细 |
| PR11 | 購買依頼 | Purchase request → **Purchase requests** | 采购申请 |
| PO11 | 素材発注書 | Material purchase order → **Material purchase orders** | 材料采购单 |
| PO21 | 素材入荷 | Material receipt → **Material receipts** | 材料到货 |
| PS11 | 外注依頼 | Outsource order → **Outsource orders** | 外协委托单 |
| WO11 | 指示書 | Work order → **Work orders** | 工单 |
| WD11 | 設計依頼書 → **設計依頼** | Design request → **Design requests** | 设计委托单 |
| WD21 | 設計図 | Drawing → **Drawings** | 图纸 |
| WL11 | 作業場所一覧 → **作業場所ボード** | Work location board | 作业场所一览 → **作业场所看板** |
| IS11 | 在庫管理 → **在庫** | Inventory → **Stock** | 库存管理 → **库存** |
| IS21 | 在庫一覧 → **保管場所別在庫** | Stock overview → **Stock by location** | 库存总览 → **按存放位置库存** |
| IS31 | 在庫・所要量 | Stock / requirements → **Stock requirements** | 库存与需求 → **库存・所要量** |
| IM11 | 入出庫伝票 | Stock movement → **Stock movements** | 出入库单 |
| IM21 | 手動入出庫 | Goods movement → **Manual stock movement** | 手动出入库 |
| DO11 | 出荷書 | Delivery order → **Delivery orders** | 出货单 |
| DN11 | 納品書 | Delivery note → **Delivery notes** | 送货单 |
| BI11 | 請求書 | Invoice → **Invoices** | 请款单 |
| MP31 | 製品項目 | Product items → **Product fields** | 产品项目 → **产品字段** |
| MM31 | 採番構成 → **素材コード構成** | Code numbering → **Material code parts** | 编号构成 → **材料编号构成** |
| MC11 | 料金マスタ → **料金項目** | Charge items | 费用项目 |
| MR11 | 工程マスタ → **工程** | Process steps | 工序主数据 → **工序** |
| CP11 | 価格試算計算 → **価格試算設定** | Price estimate engine → **Price estimate settings** | 价格试算计算 → **价格试算设置** |
| KD11 | 端末管理 → **端末** | Devices | 终端管理 → **终端** |
| KC11 | QRカード管理 → **QRカード** | QR cards | 二维码卡管理 → **二维码卡** |
| ZU11 | ユーザー管理 → **ユーザー** | Users | 用户管理 → **用户** |
| ZA11 | アプリ管理 → **アプリ** | Apps | 应用管理 → **应用** |
| ZF11 | ファイル管理 → **ファイル** | Files | 文件管理 → **文件** |
| ZK11 | リンク管理 → **リンク** | Links | 链接管理 → **链接** |
| HM11 | マニュアル | Manual → **Manuals** | 操作手册 |

(GT11 is listed only to record that it was reviewed and stays.)

Unchanged in all three languages: フォーム, 社内文書, 未処理指示書, 未処理出荷書, 棚卸, 移動タイプ,
締日処理, 取引先, 製品, 再研磨品目, 製品種別, 素材, 材種, 検査表テンプレート, 不良種類, 自社法人,
拠点, 作業場所, 保管場所, 承認設定, 税区分, 通知メール, 注文書取込, 取引先ポータル,
API クライアント, 会計連携, AI プロバイダ, 共有端末設定, 特権アクセス, 操作履歴, ログイン履歴,
管理マニュアル.

Glossary §3.2 is corrected where it disagrees with the app: `SY0I` is **API クライアント /
API clients / API 客户端** (the glossary says 外部 API).

### 6.3 Category names

| | ja | en | zh | Note |
|---|----|----|----|------|
| `G` | 一般 | General | 通用 | |
| `S` | 販売 | Sales | 销售 | |
| `P` | 購買 | Purchasing | 采购 | |
| `W` | 生産 | Production | 生产 | |
| `I` | 在庫 | Inventory | 库存 | |
| `D` | 出荷 | Shipping | 出货 | |
| `B` | 請求 | Billing | 请款 | |
| `M` | マスタ | Master data | 主数据 | |
| `O` | **組織** | **Organization** | **组织** | new |
| `C` | **業務設定** | **Configuration** | **业务设置** | new |
| `X` | **連携** | **Integrations** | **集成** | new |
| `K` | **共有端末** | **Shared devices** | **共用终端** | new |
| `Z` | システム → **システム管理** | System → **Administration** | 系统 → **系统管理** | |
| `H` | ドキュメント → **マニュアル** | Documents → **Manuals** | 文档 → **手册** | 社内文書 is also "documents" |

### 6.4 To confirm

- Dropping `〜管理` in ja for the admin apps (ユーザー / アプリ / ファイル / リンク / 端末 / QRカード).
  en already reads this way. The alternative is to keep `〜管理` in ja and zh only.
- `作業場所ボード`, `保管場所別在庫`, `素材コード構成`, `料金項目`, `価格試算設定` are new wordings —
  each needs a row in the glossary before it is used.
- Renames reach the manuals (ja/en/zh), permission labels and screenshots, not only the launcher.
