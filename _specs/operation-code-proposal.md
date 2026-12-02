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
- Both letters are spent on the category, so nothing in the code says *which* app it is.

## 2. The rule

```
L1  L2  NN
│   │   └─ 2 digits   screen within the app
│   └───── 1 letter   the app (a mnemonic inside its category)
└───────── 1 letter   the category (work process)
```

Always **2 letters + 2 digits**, pattern `^[A-Z]{2}[0-9]{2}$`. No letters in the digit part,
no fifth character (the reserved `N` suffix is dropped).

**Digits** — the same meaning in every business app:

| NN | Screen | Note |
|----|--------|------|
| `01` | 一覧 (the app itself) | the code shown on launcher cards |
| `02` | 新規 | absent when the app has no create screen |
| `03` | 詳細 (no id → search) | absent when the app has no detail screen |
| `04`+ | companion screens of the same app | e.g. a work queue for that document |

An app with no 新規 simply has no `02` — that is not a hole to be filled later; the digit
keeps its meaning.

**Category letter (L1)**

| L1 | Category | Reads as | Apps | was |
|----|----------|----------|------|-----|
| `G` | 一般 | General | 4 | `CM` |
| `S` | 販売 | Sales | 6 | `SA` |
| `P` | 購買 | Purchasing | 4 | `PU` |
| `W` | 生産 | Work (work orders) | 3 | `PD` |
| `I` | 在庫 | Inventory | 6 | `ST` |
| `D` | 出荷 | Delivery | 2 | `SH` |
| `B` | 請求 | Billing | 2 | `BL` |
| `M` | マスタ | Master data | 9 | `MS` (part) |
| `O` | 組織 | Organization | 4 | `MS` (part) — **new** |
| `C` | 業務設定 | Configuration | 7 | `MS` + `SY` (part) — **new** |
| `X` | 連携 | eXternal integration | 5 | `SY` (part) — **new** |
| `K` | 共有端末 | Kiosk | 3 | `SY` (part) — **new** |
| `Z` | システム管理 | (admin) | 7 | `SY` (part) |
| `H` | ドキュメント | Help | 2 | `DC` |

**マスタ and システム are split.** Today マスタ holds 16 apps and システム 19, and both mix
unrelated things. They become six categories, sorted by *what kind of thing* is maintained:

| Category | Holds | Who touches it |
|----------|-------|----------------|
| `M` マスタ | what we trade and how we make it — partners, items, steps | daily, by the business |
| `O` 組織 | who and where we are — companies, sites, locations | rarely |
| `C` 業務設定 | rules the business runs by — approval, tax, numbering, pricing formula | rarely, by a key user |
| `X` 連携 | doors to the outside — intake, portal, API, accounting, AI | administrator |
| `K` 共有端末 | plant-floor tablets and cards | administrator |
| `Z` システム管理 | users, access, audit, the platform itself | administrator |

With no category above 9 apps, **every app gets its own letter and the system exception is
no longer needed** — `Z`, `K`, `X` and `C` follow the same `01`/`02`/`03` rule as the rest.

## 3. Proposed codes

Columns `01` / `02` / `03` show which screens exist today. "was" is the current list code.

### 3.1 一般 — `G`

| App | L2 | 01 | 02 | 03 | was |
|-----|----|----|----|----|-----|
| ホーム (ダッシュボード) | `GH` Home | GH01 | — | — | CM00 |
| 未処理一覧 | `GT` Tasks | GT01 | — | — | CM01 |
| フォーム | `GF` Forms | GF01 | GF02 | GF03 | CM02 |
| 社内文書 | `GD` Documents | GD01 | GD02 | GD03 | CM03 |

### 3.2 販売 — `S`

| App | L2 | 01 | 02 | 03 | was |
|-----|----|----|----|----|-----|
| 価格試算 | `SE` Estimate | SE01 | SE02 | SE03 | SA01 |
| 価格表 | `SP` Price list | SP01 | SP02 | SP03 | SA02 |
| 見積書 | `SQ` Quote | SQ01 | SQ02 | SQ03 | SA03 |
| 注文請書 | `SO` Order | SO01 | SO02 | SO03 | SA04 |
| 注文明細 | `SL` order Line | SL01 | — | SL03 | SA05 |
| 設計依頼書 | `SD` Design request | SD01 | SD02 | SD03 | SA06 |

### 3.3 購買 — `P`

| App | L2 | 01 | 02 | 03 | 04 | was |
|-----|----|----|----|----|----|-----|
| 購買依頼 | `PR` Request | PR01 | PR02 | PR03 | | PU01 |
| 素材発注書 | `PO` Order | PO01 | PO02 | PO03 | | PU02 |
| 素材入荷 | `PG` Goods receipt | PG01 | PG02 | PG03 | PG04 納品書の読み取り | PU03 |
| 外注依頼 | `PS` Subcontract | PS01 | PS02 | PS03 | | PU04 |

### 3.4 生産 — `W`

| App | L2 | 01 | 02 | 03 | 04 | was |
|-----|----|----|----|----|----|-----|
| 指示書 | `WO` work Order | WO01 | WO02 | WO03 | WO04 未処理指示書 | PD02 / PD05 |
| 設計図 | `WD` Drawing | WD01 | WD02 | WD03 | | PD06 |
| 作業場所一覧 | `WB` Board | WB01 | — | — | | PD09 |

### 3.5 在庫 — `I`

| App | L2 | 01 | 02 | 03 | was |
|-----|----|----|----|----|-----|
| 在庫管理 | `IM` Management | IM01 | — | — | ST01 |
| 在庫一覧 | `IO` Overview | IO01 | — | — | ST02 |
| 在庫・所要量 | `IR` Requirements | IR01 | — | — | ST03 |
| 入出庫伝票 | `IV` moVement | IV01 | IV02 手動入出庫 | IV03 | ST04 / ST06 |
| 棚卸 | `IC` Count | IC01 | IC02 | IC03 | ST05 |
| 移動タイプ | `IT` movement Type | IT01 | — | — | ST09 |

### 3.6 出荷 — `D`

| App | L2 | 01 | 02 | 03 | 04 | was |
|-----|----|----|----|----|----|-----|
| 出荷書 | `DO` Delivery order | DO01 | DO02 | DO03 | DO04 未処理出荷書 | SH01 / SH03 |
| 納品書 | `DN` Delivery note | DN01 | DN02 | DN03 | | SH02 |

### 3.7 請求 — `B`

| App | L2 | 01 | 02 | 03 | was |
|-----|----|----|----|----|-----|
| 請求書 | `BI` Invoice | BI01 | BI02 (手動請求) | BI03 | BL01 |
| 締日処理 | `BC` Closing | BC01 | BC02 | BC03 | BL02 |

### 3.8 マスタ — `M`

| App | L2 | 01 | 02 | 03 | was |
|-----|----|----|----|----|-----|
| 取引先 | `MB` Business partner | MB01 | MB02 | MB03 | MS01 |
| 製品 | `MP` Product | MP01 | MP02 | MP03 | MS04 |
| 素材 | `MM` Material | MM01 | MM02 | MM03 | MS06 |
| 材種 | `MT` material Type | MT01 | MT02 | MT03 | MS05 |
| 再研磨品目 | `MG` reGrind item | MG01 | MG02 | — | MS0H |
| 料金マスタ | `MC` Charge | MC01 | MC02 | — | MS0G |
| 工程マスタ | `MR` pRocess step | MR01 | MR02 | MR03 | MS08 |
| 検査表テンプレート | `MI` Inspection | MI01 | MI02 | MI03 | MS09 |
| 不良種類 | `MD` Defect | MD01 | MD02 | MD03 | MS0A |

### 3.9 組織 — `O` (new)

| App | L2 | 01 | 02 | 03 | was |
|-----|----|----|----|----|-----|
| 自社法人 | `OC` Company | OC01 | OC02 | OC03 | MS0I |
| 拠点 | `OS` Site | OS01 | OS02 | OS03 | MS0C |
| 作業場所 | `OW` Work location | OW01 | — | — | MS0D |
| 保管場所 | `OL` storage Location | OL01 | — | — | MS0E |

### 3.10 業務設定 — `C` (new)

| App | L2 | 01 | 02 | 03 | was |
|-----|----|----|----|----|-----|
| 承認設定 | `CA` Approval | CA01 | CA02 | CA03 | MS0B |
| 税区分 | `CX` taX | CX01 | — | — | MS0F |
| 採番構成 | `CN` Numbering | CN01 | — | — | MS07 |
| 価格試算計算 | `CE` Estimate engine | CE01 | — | — | SY02 |
| 製品項目 | `CF` product Fields | CF01 | — | — | SY03 |
| 製品種別 | `CT` product Types | CT01 | — | — | SY04 |
| 通知メール | `CM` notification Mail | CM01 | — | — | SY0F |

### 3.11 連携 — `X` (new)

| App | L2 | 01 | was |
|-----|----|----|-----|
| 注文書取込 | `XO` Order intake | XO01 | SY0C |
| 取引先ポータル | `XP` Portal | XP01 | SY0H |
| API クライアント | `XA` API | XA01 | SY0I |
| 会計連携 | `XC` aCcounting | XC01 | SY0J |
| AI プロバイダ | `XI` aI | XI01 | SY0E |

### 3.12 共有端末 — `K` (new)

| App | L2 | 01 | was |
|-----|----|----|-----|
| 端末管理 | `KD` Devices | KD01 | SY09 |
| QRカード管理 | `KC` Cards | KC01 | SY08 |
| 共有端末設定 | `KS` Settings | KS01 | SY0A |

### 3.13 システム管理 — `Z`

| App | L2 | 01 | 03 | was |
|-----|----|----|----|-----|
| ユーザー管理 | `ZU` Users | ZU01 | ZU03 | SY01 |
| 特権アクセス | `ZP` Privileged access | ZP01 | — | SY0G |
| ログイン履歴 | `ZL` Login history | ZL01 | — | SY0D |
| 操作履歴 | `ZH` History | ZH01 | — | SY07 |
| アプリ管理 | `ZA` Apps | ZA01 | — | SY05 |
| ファイル管理 | `ZF` Files | ZF01 | — | SY06 |
| リンク管理 | `ZK` linKs | ZK01 | — | SY0B |

### 3.14 ドキュメント — `H`

| App | L2 | 01 | was |
|-----|----|----|-----|
| マニュアル | `HM` Manual | HM01 | DC01 |
| 管理マニュアル | `HA` Admin manual | HA01 | DC02 |

## 4. Decisions to confirm

1. **Category letters.** 購買 and 生産 both want `P`, 生産 and マスタ both want `M`. The proposal
   gives 購買 `P`, マスタ `M`, and 生産 `W` (its documents are **w**ork orders, so 指示書 = `WO`).
   The alternative is 生産 `F` (Factory). 出荷 is `D` because its documents are delivery
   order / delivery note; 請求 keeps `B`.
2. **Queues fold into their document.** 未処理指示書 → `WO04`, 未処理出荷書 → `DO04`. They stay
   separate launcher cards; only the code says "this is a view of 指示書 / 出荷書".
   Alternative: their own letters (`WQ01`, `DQ01`).
3. **手動入出庫 = `IV02`.** It is the screen that creates an 入出庫伝票 by hand, so it takes the
   新規 slot of 入出庫伝票. Alternative: its own app `IG01`.
4. **The split of マスタ / システム (§2, §3.8–3.13).** Borderline placements:
   - 工程マスタ・検査表テンプレート・不良種類 stay in `M` (9 apps). Alternative: a seventh
     category for production master data, leaving `M` with 6.
   - 承認設定・税区分・採番構成 move from マスタ to `C`; 通知メール sits in `C` rather than `Z`.
   - 移動タイプ stays in 在庫 (`IT01`) although it is configuration.
5. **URLs stay as they are** (`/master/*`, `/settings/*`). Only the launcher category, its
   colour and the code change. Moving the routes to match (`/org/*`, `/config/*`, …) is
   possible but is a much larger change with redirects of its own.
6. **Home gets a code** (`GH01`) although it is not a launcher card — same as `CM00` today.

## 5. What the implementation will touch (after approval)

- `lib/operation-codes.ts` — the registry, `OPERATION_CODE_PREFIX`, pattern, `makeResource`
  (digits `01/02/03` instead of mode + index), and its tests.
- `lib/app-list.ts` — `operationCode` and `category` of every app, four new `AppCategory`
  values with colour, icon and ja/en/zh label (`_specs/design.md` §1.1, glossary §3.1);
  the launcher order follows §3.
- `_specs/operation-code.md` (replaced by this file's content), `_specs/design.md` §6,
  `_specs/i18n-glossary.md` §3.2, `CLAUDE.md`, `coolify/apps/nextjs-web/CLAUDE.md`.
- Manuals (`content/manual`, `content/internal`, ja/en/zh), `field-help`, screenshots tooling
  (`tools/docs-screenshots`), walkthrough scripts, `tools/rbac-matrix`.
- Code comments across both apps and `shared-db` that name a screen by its code
  (roughly 1,300 files mention a code today, most of them in comments).

No data migration: codes are not stored in the database. URLs do not change.
