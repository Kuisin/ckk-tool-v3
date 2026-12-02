# 外部 API（`/api/v1`）

社外のシステムが業務データを機械的に読むための口。**この文書は設計意図**であり、
実装の正は `coolify/apps/nextjs-web/src/app/api/v1/` と `src/lib/api-*.ts`。

いまは**読み取りと外向き Webhook（§9）**。書き込みは §8 の規則を先に決めてあり、
あとから足しても読み取りの形が変わらないようにしてある。

---

## 1. なぜアプリの中に置くのか

業務規則は `src/lib/*` にある（`numbering.ts` / `workflow-core.ts` /
`order-acceptance-price-core.ts` / `work-order-alloc-core.ts` / `inventory.ts`）。
別サービスにすると、規則を写して**黙って食い違う**か、DB を直に読んで規則を
迂回するかのどちらかになる。だから同じアプリの中に置き、同じ関数を通す。

キオスク（`nextjs-kiosk`）が twin file で規則を複製しているのは、あちらが
**別のアプリとして独立に動く必要がある**（現場のタブレットが Web の障害で
止まってはいけない）ため。外部 API にその要求は無い。

## 2. 認証 — 主体は `app.users` の行

`app.api_clients` の 1 行が `app.users` の 1 行（`group = SYSTEM`）に 1:1 で
対応する。**主体がユーザーそのものなので、`user_permissions` →
`decide()` → `Access`（拠点スコープ）→ `audit_logs.user_id` が全部そのまま効く。**
認可の仕組みを 2 つ目に増やさない。

取引先ポータル（`portal_accounts`）とは**逆の判断**である点に注意。あちらの主体は
社外の人で、`app.users` では表現できない（社員ではない）から別立てにした。
こちらは機械だが「社内の権限体系の中の 1 主体」として表現できるので、増やさない。

### 2.1 それでも Auth.js には**絶対に**相乗りしない

`lib/portal-auth.ts` の冒頭が書いている通り、`sessionUserId()` が非 null を返すと
`auth.config.ts` の `authorized` / `requireAppRead` / `shareAccessFor` /
`audit.ts getCurrentActorId` が**全部「社員がログインしている」と解釈する**。

API は Cookie を一切設定せず `auth()` を一度も呼ばないので、この 4 つは
**1 行も触らずに fail-closed になる**。認証は `lib/api-auth.ts` の Bearer
トークンだけが行う。

### 2.2 トークン

```
Authorization: Bearer <43 文字の base64url>
```

`randomBytes(32).toString("base64url")`（256bit）。DB は **sha256 のみ**
（`api_client_tokens.token_hash`）。生値は発行時の応答に 1 度だけ現れ、
どこにも保存されない — `portal_document_links` / `portal_sessions` と同じ規約。

**1 クライアントにつき有効なトークンは 2 本まで。** 差し替え時に無停止で
入れ替えるため。3 本目は発行アクションが拒否する。

### 2.3 拒否は**全部同じ 401**

未提示 / 形式不正 / 未知 / 失効済み / 期限切れ / クライアント無効 / 期限切れ /
IP 範囲外 / 背後のユーザーが利用停止 — **どれも同じ本文の 401** を返す。

理由を出し分けると「そのトークンは存在するのか」が外から読めてしまう。
とくに **IP 範囲外を 403 にしない** — 403 は「トークンは正しい」を確定させる。
真の理由は `api_access_logs.deny_reason` にだけ残る。

タイミングだけは完全には塞げない（存在する方が 1 行ぶん多く働く）。
緩和は「1 クエリで済ませる」「認証段階で権限もスコープも引かない」
「送信元 IP ごとに失敗を数えて締める」の 3 つで、塞ぎ切ったとは書かない。

### 2.4 `timingSafeEqual` はここでは**使わない**

`lib/shared-token.ts` の `tokenMatches` は、メモリ上の**固定の秘密**と突き合わせる
ためのもの（`INTAKE_INBOUND_TOKEN` など）。あそこで素の `===` を使うと、
1 バイトずつ探る神託になる。

こちらは秘密を比較しない。`sha256(生値)` を計算して**ダイジェストで索引を引く**。
索引の探索時間はダイジェストの関数で、sha256 は原像計算困難だから、攻撃者は
ダイジェストを目標へ寄せられない。前方一致の神託が存在しないので
`timingSafeEqual` を足しても何も守らず、「この索引引きは危ないのか」と
次に読む人を誤解させるだけになる。

## 3. 認可

`lib/api-authz.ts` の `requireApiPermission(ctx, code, action)`。中身は
**キオスク側のアダプタと同じ形** — `buildPermissionSet(loadPermissionRows(...))`
+ `loadScopeContext` + `decide` を `@ckk/authz-core` から直接呼ぶ。
`checkPermission()`（= Web 用・セッション前提）は呼ばない。

返る `Access` で行レベルのスコープを掛ける（`ownOrPlantWhere` / `rowInScope`）。
**画面と同じ関数を使う** — ここを別に書くと API と画面で見える範囲がずれる。

権限コードは業務の粒度より粗い。API の資源名に合わせて新しいコードを作らない:

| 資源 | コード |
|---|---|
| 注文請書・注文明細 | `order_acceptance` |
| 指示書・工程 | `work_order` |
| 見積書 | `quote` |
| 出荷書 / 納品書 / 請求書 / 締日処理 | `delivery_order` / `delivery_note` / `invoice` / `billing_closing` |
| 取引先・製品・素材・材種・拠点・保管場所 | `master` |
| 製品在庫・素材在庫・在庫取引 | `inventory` |

### 3.1 共有（`share_grants`）は主体に**当たる**

主体が本物のユーザーなので、`share_grants` の `EVERYONE` 行は API クライアントにも
一致する（`lib/share-grants.ts`）。`form` / `internal_page` の READ を与えると
「全員に共有された文書」が見える。**これは「主体をユーザーにする」判断の代金**で、
仕様である。要らないならその 2 コードを与えない。

### 3.2 承認と特権操作は API から**できない**

承認は人の判断であり、押せるトークンは ZU21 を無効化する。特権アクセス
（`kiosk_secret` / `personal_data` ほか）も同じ。v1 では口を作らない。

## 4. 誤りの表し方 — RFC 9457

```json
{ "type": "/problems/forbidden", "title": "Forbidden", "status": 403,
  "code": "forbidden", "detail": "requires quote:CREATE", "instance": "/api/v1/quotes" }
```

- `type` と `code` は**公開契約**。改名しない。呼び出し側は `code` で分岐する。
- **本文は英語で固定し、翻訳しない。** 機械向けの契約に、閲覧者ごとに変わる
  人間向けの文章を混ぜない（`_specs/i18n-glossary.md` §1 の対象外）。
- 401 には `WWW-Authenticate: Bearer` を必ず付ける（RFC 9110 §11.6.1）。

## 5. 一覧の返し方 — keyset のみ

```json
{ "data": [ … ], "page": { "nextCursor": "…", "hasMore": true },
  "syncedAt": "2026-09-10T04:11:52.881Z" }
```

**`OFFSET` は使わない。** 読んでいる最中に行が増えると、`OFFSET` は黙って行を
飛ばす。しかも呼び出し側からは飛んだことが分からない。

カーソルは不透明な文字列で、中身は `(updated_at, id)` の組。**書類も同じ**
で、決着キーは行の主キー（書類は**内部の** uuid — 外の `id` ではない。カーソルは
不透明なので外には出ない。索引 `(updated_at, id)`）。
時刻だけでは同一ミリ秒の行が落ちるので、必ず組で持つ。

番号設計の切り替え（§6.3）より前に発行した**書類のカーソル**
（中身が `(updated_at, year_month, seq)` だったもの）はもう読めず、
`400 invalid_cursor` になる。黙って先頭へ戻さない — カーソル無しで
同期をやり直してもらう。

`syncedAt` は**同じクエリの中で DB の時計から採る**。呼び出し側の時計から
作らせると、ずれた分の行が永久に失われる。次回は これを `?updatedSince=` に
そのまま渡す。

### 5.1 `updated_at` は DB が維持する

`@updatedAt` は Prisma Client を通る書き込みしか更新しない。psql・
`$executeRaw`・マイグレーションの backfill を通ると更新されず、差分同期が
黙ってその行を飛ばす。だから **`BEFORE UPDATE` トリガーを置いて DB を正にする**
（`@updatedAt` は無害な二重化として残る）。

### 5.2 差分同期に載せられない表

| 表 | 理由 | 出し方 |
|---|---|---|
| `work_order_steps` | `updated_at` も `created_at` も無い | 指示書の子資源。親が動いたら出し直す |
| `*_items`（明細） | 時刻列が無い | ヘッダに埋め込む。単独の一覧にしない |
| `inventory_transactions` | `created_at` だけ — **だが不変の台帳なので正しい** | `(created_at, id)` |

### 5.3 削除は差分同期から**見えない**

行の物理削除は `updated_at` を動かさないし、痕跡も残らない。ただし
アプリ内の物理削除は **下書きの出荷書 1 つだけ**（`deleteDeliveryOrder`）で、
それは監査行を書く。他は状態で表す（`order_lines.cancelled_at`、マスタの
`is_active`）。

そこで `GET /api/v1/deletions?sinceEventId=` を `audit_logs` から出す。
`audit_logs.id` は単調増加の BigInt なので、そのままカーソルになる。
**psql から直に消した行は観測できない** — これは仕様として明記する。

1 件の形は `{ eventId, resource, id, number, deletedAt }`。**`id` は一覧が返す
`id` と同じ値**（書類は `CKK~DOR-2026-00003`、マスタは主キー — §6.3）で、連携先は
これで行を突き合わせる。`number` は表示用の書類番号（id の後半。マスタは `null`）。

`id` は監査行から作る（`lib/api-doc-id-core.ts` `apiIdFromAudit`）: 書類は
`record_key`（保存形の参照 `CKK/DOR-…`）、それが無い古い行は法人付きの
`record_id`、さらに `before_data` / `after_data` の `docRef` / `lineRef`。
`deleteDeliveryOrder` は `before_data.docRef` も書く。**法人まで分からない行
（番号だけが残っている記録）は `id` が `null`** — 既定の法人を黙って当てない。
マスタは `record_key` がそのまま主キー。

## 6. 値の形

| 対象 | 返し方 |
|---|---|
| 識別子 | 書類は `id` = `CKK~ORD-2026-00042`（法人コード + 番号。これ 1 つで一意 — §6.3）。マスタは自分の主キー |
| 状態 | DB の enum 値そのまま（`CONFIRMED`）。日本語ラベルは返さない |
| 多言語列 | `{ "ja": "…", "en": "…" }` の生 JSON。`localized()` を通さない |
| 金額 | 数値（文字列にしない）。通貨は別フィールド |
| 日時 | RFC 3339 UTC。表示設定（利用者ごとの書式）は通さない |

ラベルも書式も**閲覧者ごとに変わる**もので、API には閲覧者が居ない。

## 6.1 製品・素材の id を入れ替えた（2026-09-20・破壊的変更）

製品マスタと素材マスタは 1 つの品目マスタ（`app.items`）に統合された。
**口の URL も項目名も応答の形も変えていない** — 変わったのは id の**値**だけ:

| 口 | 変わった項目 | 変わらないもの |
|---|---|---|
| `/products` / `/materials` | `id` | パス・項目名・`number` / `code` |
| `/order-lines` / `/work-orders` | `productId` / `materialId` | それ以外 |
| `/delivery-orders` / `/delivery-notes` | 明細の `productId` | それ以外 |
| `/inventory/products` / `/inventory/materials` | `productId` / `materialId` | 在庫行の `id`（uuid で不変） |

**利用者の判断で、橋を架けずに切り替えた**（clean break）。旧 id を新 id へ
読み替えて返し続ける選択肢もあったが、それは旧マスタを落とせなくなる橋を
外部契約の側に作ることになる。本番稼働前で連携先がまだ居ないうちに、
1 度だけ壊すほうを選んだ。

⚠️ **旧 id は「見つからない」ではなく「別の行に当たる」。** `products.id` /
`materials.id` / `items.id` はどれも密な連番なので、切り替え前の id をそのまま
渡すと必ず何かに解決する。切り替え前に発行した**カーソル**も
`(updated_at, id)` の組なので、同じ理由で位置がずれる。

**連携先がやること** — 影響する資源を**全件同期からやり直す**（`?updatedSince=`
での追随ではなく、カーソル無しで先頭から）。保存済みの id で突き合わせている
なら、素材は `code`（素材コード）、製品は `number`（`PRD-YYYYMM-NNNN`）で
引き直す。この 2 つは統合をまたいで変わっていない。

同じ注意書きを **`GET /api/v1/openapi.json` の説明**（`lib/api-openapi.ts` の
`DESCRIPTION`）にも置いてある — 連携先が最初に読むのはこの仕様書ではなく
あちらなので、片方だけに書かない。

## 6.2 注文種別・指示書種別に `REGRIND` が増えた（2026-10-18）

再研磨（顧客の工具を預かって研ぎ直す）は専用の口を持たず、**通常の書類の鎖を
そのまま流れる**。そのため既存の口の enum に値が 1 つ増えた:

| 口 | 項目 | 増えた値 |
|---|---|---|
| `/order-lines` | `orderType` | `REGRIND`（従来: PRODUCTION / TEST / SAMPLE / OTHER） |
| `/work-orders` | `type` | `REGRIND`（従来: FROM_STOCK / MANUFACTURE） |

**消した値も変えた形も無い。** OpenAPI 文書はこれらの項目に enum を宣言して
いないので契約そのものは壊れないが、**`default` 節の無い switch を書いている
クライアントは新しい値を取りこぼす**。

注意: 再研磨の明細の `productId` は**売っている役務**（再研磨品目）で、
研ぎ直す工具そのものではない。工具は別の列（`order_lines.tool_item_id`）で、
**この API にはまだ出していない**。

## 6.3 書類番号 — 法人 × 会計年度の連番（番号設計 PR-C・破壊的変更）

書類番号は **DB が INSERT 時に払い出す**（トリガー `app.assign_document_number`）。
形は `PREFIX-FFFF-NNNNN`（例 `QOT-2026-00001`）で、連番は
**自社法人 × 会計年度**ごと。`FFFF` は会計年度（法人の年度開始月で区切る）。
旧い形は `PREFIX-YYYYMM-NNNNN`（月次リセット・全社で 1 本）だった。

**同じ番号が 2 つの法人に存在し得る。** 法人は番号の文字列に入らないので、
`number` だけでは書類が決まらない。

### 6.3.1 書類の id は 1 つだけ — `<法人コード>~<書類番号>`（2026-11-29・破壊的変更）

**利用者の決定**: 書類の外部識別子は、法人と（会計）年度を含む業務キー
**1 つ**にする。どこで見ても同じ値で 1 件に決まること。

```
CKK~QOT-2026-00001        見積書
CKK~ORD-2026-00042-01     注文明細（請書の番号 + 枝番）
```

- 形は**画面の URL・Server Action が使う「id の姿」と同じ**
  （`lib/doc-number.ts` `docIdOf`、純関数は `lib/api-doc-id-core.ts`）。
  新しい形を発明していない。
- 区切りが `~` なのは、**URL のパスの 1 区切りにそのまま入る**から
  （`/` はパスの区切り、`%2F` は経路上のプロキシが戻すことがある。`~` は
  予約されていない）。DB の列（`doc_ref` / `line_ref`）と多態参照は従来どおり
  `/` の保存形 — 外向きの姿だけが `~`。
- **行の uuid は外に出さない。** 一覧の `id`、関係の参照、`/deletions` の `id`、
  Webhook の `resource.id` がすべてこの値。以前は一覧が uuid、Webhook が番号だけ +
  別の `key`（`CKK/…`）で、同じ書類が場所によって 3 通りの名前を持っていた。
- `companyCode` と `number` は **id の 2 つの部品**として残す（表示・絞り込み用）。
  突き合わせ・保存キーには `id` を使う。

番号を持たないもの（この形にできないもの）は自分の主キーのまま:

| 対象 | `id` | 理由 |
|---|---|---|
| マスタ（`/business-partners` `/products` `/materials` `/material-types` `/plants` `/storage-locations`） | 主キー | 法人をまたいで共有し、年度ごとに採番しない |
| `/billing-closings` | 行の uuid | 締日処理は番号を持たない処理記録 |
| `/inventory/*` の行 | 行の uuid | 在庫の行・台帳の行で書類ではない |
| 書類に埋め込んだ子行（`items[].id` / `steps[].id`） | 行の uuid | 親の書類の中でだけ意味を持つ |

**注文明細は枝番の付いたものだけを返す。** 枝番は請書の確定で付き、以後
変わらない。確定前の明細は外から指せる名前をまだ持たないので `/order-lines`
に出さない（確定した時点で `updated_at` が動き、差分同期に載る）。

**書類 1 件を引く口（`/api/v1/<resource>/{id}`）はまだ無い。** 作るときは
この id（`parseApiDocId` — `~` の形だけを受け、uuid・番号だけは受けない）で引く。

### 6.3.2 口ごとの項目

書類を返す口（`/quotes` `/order-acceptances` `/delivery-orders`
`/delivery-notes` `/invoices` `/work-orders`）の共通項目
（`app/api/v1/doc-fields.ts` が 1 か所で組む）:

| 項目 | 中身 |
|---|---|
| `id` | 書類の id `CKK~QOT-2026-00001` |
| `number` | 書類番号 `QOT-2026-00001`（id の後半） |
| `companyCode` | 発行した自社法人のコード（id の前半） |
| `fiscalYear` | 番号に入っている会計年度 |
| `legacyNumber` | 旧番号 `QOT-202607-00001`。切り替え前に採番された書類だけ、他は `null` |

関係の参照（**すべて参照先の書類の id**）:

| 口 | 項目 |
|---|---|
| `/order-lines` | `id`（`CKK~ORD-…-NN`）/ `acceptanceId` |
| `/work-orders` | `orderLines[].orderLineId`。`lotNumber`（通し連番 int・法人をまたいで一意）は従来どおり現場の業務キー |
| `/delivery-orders` | `workOrderId` / `items[].orderLineId` |
| `/delivery-notes` | `deliveryOrderId` |
| `/billing-closings` | `invoiceId` |
| `/inventory/transactions` | `referenceId` — 出荷書・棚卸・指示書・注文明細を指すときは書類の id。指示書・注文明細は保存が uuid なので、ページごとに 1 回ずつ引いて直す。それ以外の参照（素材入荷の uuid など）は保存値そのまま |
| `/deletions` | `id` |
| Webhook | `resource.id` |

**消した項目**（2026-11-29）: `docNumber`（`number` の別名）、
`acceptanceNumber` / `deliveryOrderNumber` / `invoiceNumber`（参照の id に
番号が入っている）、`referenceCompanyCode`（同）、`/deletions` と Webhook の
`key`（`id` が一意になったので不要）。**API は dev 限定**
（`src/lib/dev-features.json` の `api`）で外部の連携先が居ないため、橋を
架けずに切り替えた（§6.1 と同じ判断）。

**旧番号は引ける。** 書類を番号で受ける画面の入口（URL・PDF・取込・
リンクプレビュー・ポータル）は、法人コード付きの id のほかに、番号だけ
（`QOT-2026-00001`）と旧番号（`QOT-202607-00001`）も受ける
（`lib/doc-ref.ts` `resolveDocId`）。`/api/v1` は id の形だけを受ける。

**連携先がやること**

1. 書類を uuid・番号だけ・`key` で保存しているなら、`id`（`CKK~…`）へ
   切り替える。切り替え前に保存した番号は `legacyNumber` と突き合わせて引き直せる。
2. 書類の口は**カーソル無しで全件同期からやり直す**。

## 7. 環境と公開

`src/config/dev-features.json` の `api` で閉じる。`main` に出すには PR が要る。
`APP_ENV` に入っていない環境では、この配下は**全部 404**（401 ではない） —
無い機能の存在を知らせない。

`src/proxy.ts` の matcher から `api/v1(?:$|/)` を**アンカー付きで**外す。
素の `api/v1` と書くと将来の `/api/v1beta` まで未認証になる（`api/intake` を
広く書いて `/api/intake/upload` の認証を外した前例と同じ罠）。

## 7.1 資源の登録簿と OpenAPI

口の一覧・必要な権限・並び順は `lib/api-resources.ts` の 1 本が正で、
`GET /api/v1/openapi.json`（要認証）はそこから組み立てる。**手書きの文書を
別に持たない** — 2 つ書けば必ず離れる。`api-resources.test.ts` が
`src/app/api/v1/**` の実ファイルとの一致を機械で確かめるので、口を足して
登録簿に書き忘れる（あるいはその逆）と CI が落ちる。

外部の依存は足していない。zod 4 には `z.toJSONSchema()` があるが、応答の
全フィールドを zod で二重定義すると DTO と離れるので使っていない。文書が
約束するのは**封筒・引数・誤り・どの口に何の権限が要るか**まで。

## 8. 書き込み

**土台は実装済み。業務の書き込み口はまだ開いていない**（下の「なぜ」を参照）。

### 8.1 規則

1. **ルートハンドラは `prisma.x.create` を呼ばない。** Server Action が呼ぶのと
   同じ `lib/` の関数を呼ぶ。Action の中に直書きされている論理は、先に
   `lib/` へ出す（`purchase-intake.ts` / `-core.ts` の分け方が手本）。
   **`scripts/check-api-gates.mjs` が機械で止める** — 書き込みメソッドの本文に
   `prisma.*.create/update/upsert/delete` が現れたら CI が落ちる。
2. **`Idempotency-Key` は必須**（任意ではない）。採番は
   `allocateDocumentKey()` の月次リセット連番なので、webhook の再送で `ORD-` が
   2 本立つと取り返しがつかない。鍵・要求の指紋・応答を
   `app.api_idempotency_keys` に保存し、同じ鍵の再送には**保存した応答を
   そのまま返す**（再実行しない）。同じ鍵で違う本文は **422**。
   窓は 24 時間。**成功した書き込みだけ覚える** — 失敗を覚えると、直しても
   同じ誤りが永久に返る。
3. **`If-Match` は必須 → 一致で実行 / 不一致で 409 / 無指定で 428。**
   無指定を素通しさせない — 「付ければ安全、付けなければ last-write-wins」では
   いちばん雑な呼び出し側がいちばん危険な経路を通る。意図した上書きは
   `If-Match: *` と明示させる（明示は記録に残る）。ETag は `updated_at` から
   作る弱い ETag なので、差分同期の順序キーと同じ値になる。
4. 承認・特権操作は口を作らない（§3.2）。

実装: `lib/api-write-core.ts`（純ロジック・試験あり）と `lib/api-write.ts` の
`runWrite()`。書き込みの口はこの形以外を書かない。

### 8.2 なぜまだ開いていないのか

候補になる書き込みは、いまどれも**業務規則が Server Action の中に直書き**
されている（`createManualAcceptance` は検証・価格表の解決・参照の整合・採番・
営業担当の決定・監査を 1 つの関数に持つ）。そのまま API から呼べないので、
口を開けるには先に `lib/` への抽出が要る。抽出せずに書けば規則が二重になり、
**それはこの API がいちばん避けたいこと**（§1）。

つまり残っているのは API 側の仕事ではなく、**業務ロジックの置き場所を直す
仕事**。読み取りの口はこれに依存しないので、先に運用できる。


---

## 9. 外向き Webhook（このシステム → n8n など）

社外のシステムへ「変わった」を**押し出す**口。読み取り（§1〜§7）の対になる。
実装の正は `lib/webhook-core.ts`（規則）/ `lib/webhook-dispatcher.ts`（配送）/
`lib/webhooks-admin.ts`（管理）。

### 9.1 構成 — つなぐ処理は n8n に置く

```
CKK ──(① 合図・署名つき POST)──▶ n8n ──▶ Slack / 会計 / 他
CKK ◀─(② 値の取得・Bearer GET)── n8n
```

本体に「会計へ送る」「通知する」といった個別の連携を**足さない**。出入りの口を
2 種類（Webhook と API）に固定し、連携の中身は n8n のワークフローとして持つ。
連携先が増えても本体は変わらない。

### 9.2 送るのは**合図**であって中身ではない

本文は「どの書類が・何をされ・いつ」まで（`event.type` / `resource.id`（一覧の `id` と同じ値 — §6.3）/
`status.from→to` / 変わった**項目名**）。**値（金額・住所・数量）は載せない。**
受け取った側が `/api/v1` を引き直す。

- 認可・行スコープ・DTO の規則が **API の 1 か所**に残る。Webhook が 2 つ目の
  漏えい口にならない（realtime バスが「信号を運び、中身は運ばない」のと同じ約束）。
- Webhook を取りこぼしても、API の差分取得（§5）で必ず追いつける。**Webhook は
  近道、API が正**。至る所で「少なくとも 1 回・順不同」を前提にしてよい。

### 9.3 出どころは `audit_logs`（業務コードに 1 行も足さない）

業務の書き込みは `recordAudit` を必ず通る。ディスパッチャが `audit_logs.id` を
単調増加のカーソルとして追い（`system_settings['webhook.cursor']`）、
`eventTypesForAudit` が種別に変える:

| 監査行 | イベント |
|---|---|
| CREATE / UPDATE / DELETE（登録簿の表） | `<resource>.created` / `.updated` / `.deleted` |
| UPDATE で `status` が変わった | 上に**加えて** `<resource>.status_changed` |
| VIEW / EXPORT / SEED / MIGRATE、登録簿に無い表 | 出さない |

イベントを足すときは `WEBHOOK_RESOURCES`（`lib/webhook-core.ts`）へ 1 行。

`resource.id` は一覧の `id` と同じ値で、監査行から作る（`apiIdFromAudit` —
`/deletions` と同じ関数）。**指示書だけは監査行で決まらない**（`record_key` が
行の uuid）ので、ディスパッチャが 1 回の問い合わせで `doc_ref` を引いて渡す
（`webhook-dispatcher.ts` `resolveAuditIds`）。

**監査行は 5 秒寝かせてから読む（`SETTLE_SECONDS`）。** `audit_logs.id` は挿入時に
採番されコミットは少し遅れるので、id 101 が 100 より先にコミットすると、カーソルが
101 へ進んだ後に現れた 100 が**永久に落ちる**。新しい行は次の刻みへ回す。

初回起動は**いまの最大 id から**始める（過去の監査行を全部送り直さない）。
送信先を作る前に起きた変更は届かない — 必要なら API で全件同期する。

### 9.4 送信ボックスと配送

積む（`webhook_deliveries`）と送る（HTTP）を分ける。`(endpoint, audit_event, type)` の
unique と `skipDuplicates` で積む処理は冪等。送るほうは `FOR UPDATE SKIP LOCKED` で
**借り（リース 120 秒）**を取るので、ローリングデプロイで旧・新コンテナが同時に
刻んでも二重に送らない。クラッシュしても借りが切れれば別の刻みが拾う。

- 成功 = 2xx。**3xx は追わず失敗**（リダイレクトで宛先をすり替えさせない）。タイムアウト 10 秒。
- 再試行 30 秒 → 2 分 → 10 分 → 1 時間 → 6 時間 → 24 時間（初回込み計 7 回、約 31 時間）。
- 尽きたら FAILED。**5 回連続で尽きた送信先は自動で無効化**（死んだ宛先に積み続けない）。
  有効化は特権操作で、失敗カウンタも戻す。
- 失敗した配送は画面から**再送**できる（本文も `webhook-id` も同じなので受け側で重複排除できる）。
- 応答本文は読まず保存しない（相手の内部情報が混ざりうる）。保存するのはステータスと短い理由だけ。
- 配送記録は 30 日（`sql/api-cron.sql`）。`PENDING` は刈らない。

### 9.5 認可 — 送る時点で引き直す

送信先は `api_clients` に紐づく。**積むときと送るときの両方**で、背後のユーザーの
実効権限（`decide`）を引き直し、`<資源の権限コード>:READ` が無ければ送らない。
権限を外せば、購読を消さなくても止まる。クライアントの無効化・失効・背後ユーザーの
停止も同様に止める。

⚠️ **行スコープは Webhook には掛からない。** 「自分が作った書類だけ」の権限でも、
読めない書類の**番号と種別**がイベントに載りうる（値は載らない）。行の可視性を
厳密に守りたい資源は Webhook を購読せず、API の差分取得だけで読む。マニュアルにも
同じ注意を書いてある。

### 9.6 署名 — Standard Webhooks 互換

`webhook-id` / `webhook-timestamp` / `webhook-signature: v1,<base64 HMAC-SHA256>`。
署名対象は `{id}.{timestamp}.{生の本文}`、鍵は `whsec_<base64>`。受け取り側に
検証ライブラリがある（自前で書かせない）。**再送でも本文は 1 バイトも変わらない**
（送った文字列そのものを `webhook_deliveries.payload` に持つ）。タイムスタンプだけは
試行ごとに更新される。

署名鍵は**生値が要る**（トークンのようにハッシュでは足りない）ので `secret-box`
（AES-256-GCM、`SETTINGS_ENCRYPTION_KEY`）で持つ。AAD に `webhook:<endpoint id>` を結び、
別の行へ貼り替えても開かない。生値は作成・再発行の応答に**1 度だけ**。鍵が無い環境では
送信先を作らせない（平文で持つ・別の鍵を借りる、の 2 択を作らない）。

### 9.7 送信先 URL（SSRF の入口）

`validateWebhookUrl`（保存時）と `sendSigned`（送信時）の**2 段**。

- `https:` は任意のホスト、`http:` は社内（RFC1918・`.loc`・`.local`・`.internal`・単一ラベル =
  Docker のエイリアス）のみ。n8n は同じ Docker ネットワーク / LAN に居るのが普通。
- ループバック・リンクローカル（クラウドのメタデータ 169.254.169.254 を含む）は不可。
  **送信の直前に名前を引き直し**、解決先が不可ならそこでも止める（保存後の DNS 変更・
  DNS リバインディング対策）。
- URL に資格情報を埋めない。リダイレクトは追わない。
- n8n の Webhook URL 自体が秘密なので、一覧では経路を伏せる。監査行にも経路は入れない。

### 9.8 特権操作

`api_client.webhook_manage`（ZU21）— **データを外へ出す口を増やす・広げる**操作
（送信先の追加・URL の変更・署名鍵の再発行・有効化）。止める・消す・購読を狭める・
テスト送信・失敗分の再送は素の `api_client:UPDATE`（アクセスを減らす操作を承認待ちに
しない、という既存の約束と同じ）。

### 9.9 限界（正直に）

- 出どころが `recordAudit` なので、**監査行が書かれない変更は通知されない**
  （psql 直書き・`recordAudit` が失敗した書き込み。後者は best-effort の仕様）。
  `/deletions`（§5.3）と同じ限界。
- **順序は保証しない。** 同じ書類の `created` と `updated` が逆に着くことがある。
  受け側は `occurredAt` で並べるか、毎回 API で最新を引く。
- 配送の遅延は数秒〜十数秒（寝かせ 5 秒 + 刻み 10 秒 `WEBHOOK_TICK_MS`）。リアルタイムではない。
- 刻みは `instrumentation.ts` の setInterval（BullMQ は入れていない）。`api` 機能が
  閉じている環境（main）では何もしない。

### 9.10 マニュアルはコードから同期される

`content/manual/integration/reference/` は **生成物**。
`api-resources.ts`（口）+ `webhook-core.ts`（イベント）→ `api-openapi.ts`（OpenAPI 3.1、
`webhooks` を含む）→ `fumadocs-openapi` → MDX。`api-docs-sync.test.ts` が生成物と
コードのズレを CI で止める。直し方は
`UPDATE_API_DOCS=1 pnpm test -- src/lib/api-docs-sync.test.ts`。
案内（認証・差分同期・署名検証・n8n の組み方）は手書き（ja / en / zh）で、
リファレンスは機械向けの契約なので英語 1 本（3 ロケールに同じものを置く）。
