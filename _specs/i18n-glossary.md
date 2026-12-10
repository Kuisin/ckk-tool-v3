# 翻訳ルールと用語集（ja / en / zh）

多言語化の**作業規則（§2）**と**対訳表（§3）**。利用者に見える文字列を書く・足す・
直すときは、必ずこの 1 本に従う。

- **この文書が i18n の正。** `nextjs-web/messages/*.json` と
  `nextjs-kiosk/src/lib/i18n/messages/*` の両方を支配する。共通語（状態・工程・数量）は
  2 アプリで同じ訳にする。
- **表にある ja に、表と違う訳を当てない。** 無い語は §3 に 1 行足してから使う。
- **決めきれない語は §5 に置く。** 決まるまで使わない。決めた語は §4 に記録する。
- ja が原文。対応言語は `ja` / `en` / `zh`（`src/lib/i18n/index.ts` の `LOCALES`）。zh は簡体字（zh-CN）。

---

## 1. 適用範囲

| | 対象 | 例 |
|---|---|---|
| ○ | アプリにハードコードされた UI 文言 | `.tsx` の文字列、`messages/*.json`、`StatusBadge.tsx`、`enum-labels.ts`、`app-list.ts`、`audit.ts`、PDF/メールのテンプレート文言 |
| ✕ | **DB に入るデータ** | マスタ名称（製品・素材・材種・拠点・工程・検査項目）、取引先名、ロール名、権限の表示名、工具種、不良種類、製品項目の値 |
| ✕ | 識別子 | 書類番号・接頭辞（`QOT-` `ORD-` `PO-` `DRN-` `INV-` `WOR-` `EST-` `PRC-`）、操作コード、DB の enum 値、製品コード・素材コード |
| ✕ | 固有名詞 | 社名・人名・製品名（TKC FX4クラウド / Gotenberg など）、`LD`（社内語） |
| ✕ | **外部 API の誤り本文** | `/api/v1` が返す RFC 9457 の `type` / `title` / `code` / `detail`（`lib/api-problem-core.ts`）。機械向けの契約なので**英語で固定**し、next-intl を通さない —閲覧者ごとに変わる文字列を契約に混ぜない（`_specs/api.md` §4） |

DB データは**訳す対象ではないが、入れ物の作り方は決めてある**（§2.10）。

**現状（2026-08-30）**

| 項目 | 状態 |
|---|---|
| 言語定義・next-intl の配線 | 済（`messages/{ja,en,zh}.json`、中身は common / shell / preferences の約 60 語のみ） |
| 共有端末アプリ（nextjs-kiosk） | **ja/en/zh 完備**（自前辞書、約 250 行 × 3） |
| Web 画面の文言 | ほぼ全部が日本語の直書き（ユニークな日本語リテラル 約 5,650 件） |
| DB の多言語列 | `{ ja, en }` 固定 — §2.10 の可変キー化は**未実装** |

---

## 2. 翻訳ルール

### 2.1 原則

1. **ja が原文。** en/zh は ja から訳す。en を経由して zh を作らない。
2. **語は §3 から取る。** 新しい言い方を発明しない。
3. **ja が不適切なら ja を先に直す。** 訳してから直すと 3 言語ぶん直すことになる。
4. **短くするために意味を削らない。** 幅は §2.8 で合わせる。

### 2.2 英語 (en)

- **Sentence case**（`Work order`）。Title Case にしない。固有名詞と略語だけ大文字（PDF / QR / AI / CSV / BP）。
- ラベルは名詞、ボタンは動詞の原形（`Save` / `Approve` / `Send back`）。
- 帳票名は単数（`Quote`）、一覧のタイトルは複数（`Quotes`）。
- 冠詞はラベルでは省き（`Customer`）、文では付ける（`Select a customer`）。
- 数量の単位は `pcs`。完了通知は 1 語（`Saved`）で、主語を足さない。
- 否定は `Not started` の形。`No` + 名詞は件数ゼロのときだけ（`No results`）。

### 2.3 中国語 (zh)

- **簡体字・大陸の製造業慣用。** 共有端末アプリの既訳（工单 / 工序 / 良品 / 报废 / 支）が正。
- 状態は「已＋動詞」（已批准）、待ちは「待＋動詞」（待审批）で統一。
- ボタンは 2 文字の動詞（保存 / 编辑 / 删除 / 新建）。「请」はボタンに付けない（検証エラーだけ）。
- 「〜書」を字面で持ち込まない（請求書 ≠ 请求书）。
- 句読点は中国語のもの（，。：（））。中国語と半角英数字の間に**半角スペース 1 つ**（`AI 服务商`）。

### 2.4 語調（3 言語共通）

| 場面 | ja | en | zh |
|---|---|---|---|
| ラベル・プレースホルダ | 顧客を選択 | `Select a customer` | 选择客户 |
| 検証エラー | 顧客を選択してください | `Select a customer` | 请选择客户 |
| 完了通知 | 保存しました | `Saved` | 已保存 |
| 破壊操作の確認 | この操作は取り消せません。 | `This cannot be undone.` | 此操作无法撤销。 |

句点は文にだけ付ける（ラベル・ボタンには付けない）。感嘆符は使わない。利用者を責めない
（「入力が不正です」ではなく「数値を入力してください」）。

### 2.5 キーの付け方（`messages/{ja,en,zh}.json`）

- 名前空間は画面ではなく**意味**で切る（`common` / `shell` / `status` / `enum` / `apps` / ドメイン）。同じ語を画面ごとに複製しない。
- キーは英語の lowerCamelCase（`sendBack`）。**意味**を表す名にする（訳文を写した `thisCannotBeUndone` にしない）。
- **3 言語でキー集合を完全に一致させ、空文字を置かない。** どちらも `lib/user-preferences-core.test.ts` が落として教える。
- 型は `src/global.d.ts` が `typeof ja` から作る。**ja に無いキーはビルドで落ちる** — ja → en/zh の順で足す。
- 訳が決まらない画面は、カタログに入れず **ja の直書きのまま**置く。それが正しい途中状態。

### 2.6 変数・複数形・文の組み立て

- **文を連結しない。** `t("saved") + name` は語順が言語で変わるので必ず壊れる。1 文 = 1 キー + 変数（`"{name} を追加しました"`）。
- 変数名は意味を表す英語（`{count}` `{name}` `{date}`）。順番に依存しない。
- 複数形は ICU の `plural`（en は `one/other` が要る。ja/zh は `other` だけ）。
- 数値・日付・金額を訳文に埋め込まない（§2.9）。HTML タグを訳文に入れない（強調は `t.rich`）。

### 2.7 書類の言語（PDF・メール）

- **取引先に出す書類（見積書・納品書・請求書など）は「受取先の言語」で出す。** 取引先に言語設定が無ければ**既定言語（ja）**。
- **閲覧者の表示設定では変わらない。** 同じ書類が開く人によって別言語になってはいけない。
- 日付・タイムゾーン・通貨の書式は従来どおり固定（`documentFormatters` = JST）。**言語だけが受取先で決まる。**

### 2.8 レイアウトと長さ

- en は ja の 1.3〜2 倍に伸びる。ボタン・タブ・列見出しに固定幅（`w={120}`）を置かない。
- 略語で縮めない（`Qty.`）。入らないときは言葉を選び直す。
- 幅が読めない語（アプリ名・状態バッジ）は実画面で 3 言語を切り替えて確認する。

### 2.9 日付・数値・通貨は翻訳しない

`lib/format.ts` が持つ（利用者ごとの日付形式・12/24 時間・タイムゾーン）。訳文に
`2026/06/04` のような具体値を書かない。

### 2.10 DB の多言語データ（マスタ名称など）

訳す対象ではない（§1）が、**入れ物は言語を後から足せる形にする**:

- 言語ごとの入力欄を並べない。「名称」1 欄 + **「多言語」ボタン → モーダルで全言語を編集**。言語が増えてもフォームの形は変わらない。
- 保存は**言語コードをキーにした可変キー JSON**（`{ ja, en, zh, … }`）。列も画面も足さずに言語を追加できる。
- 必須は**既定言語（ja）だけ**。他は任意で、無ければ既定言語へフォールバックして表示する。
- 現行は `{ ja, en }` 固定・欄が 2 つ並ぶ形なので、**この形へ移す作業が要る**（§6）。

### 2.11 用語を足す・変える手順

1. §3 の該当表に 1 行足す（判断が要るなら §5 に上げ、決まるまで使わない）。
2. `messages/*.json` を 3 言語同時に直す。既存語の変更は全画面に効くので、表とカタログを**同じコミット**で直す。
3. 共有端末アプリと重なる語は `nextjs-kiosk/src/lib/i18n/messages/` も一緒に直す。食い違いは本表に寄せる。

### 2.12 チェックリスト

- [ ] §3 の表と同じ語を使っている
- [ ] 3 言語でキー集合が一致し、空文字が無い
- [ ] 文を連結せず、変数を使っている
- [ ] ボタン＝動詞、ラベル＝名詞。ラベル・ボタンに句点が無い
- [ ] 数値・日付を訳文に埋めていない
- [ ] en が sentence case。zh が簡体字で、英数字との間に空白がある
- [ ] 一番長い言語で画面が崩れない

---

## 3. 用語表

### 3.1 カテゴリ

| ja | en | zh |
|---|---|---|
| 一般 | General | 通用 |
| 販売 | Sales | 销售 |
| 購買 | Purchasing | 采购 |
| 生産 | Production | 生产 |
| 在庫 | Inventory | 库存 |
| 出荷 | Delivery | 出货 |
| 請求 | Billing | 请款 |
| マスタ | Master data | 主数据 |
| 組織 | Organization | 组织 |
| 業務設定 | Configuration | 业务设置 |
| 連携 | Integrations | 集成 |
| 共有端末（カテゴリ） | Shared devices | 共用终端 |
| システム管理 | Administration | 系统管理 |
| ヘルプ | Help | 帮助 |
| 共通 | Common | 公共 |

### 3.2 アプリ名（操作コード順）

| code | ja | en | zh |
|---|---|---|---|
| GH11 | ホーム | Home | 首页 |
| GT11 | 未処理一覧 | Pending list | 未处理列表 |
| GF11 | フォーム | Forms | 表单 |
| GD11 | 社内文書 | Internal documents | 内部文档 |
| GB11 | 不具合報告 | Bug reports | 错误报告 |
| SP11 | 価格試算 | Price estimates | 价格试算 |
| SP21 | 価格表 | Price lists | 价格表 |
| SQ11 | 見積書 | Quotes | 报价单 |
| SO11 | 注文請書 | Order acceptances | 订单确认书 |
| SO21 | 注文明細 | Order lines | 订单明细 |
| PR11 | 購買依頼 | Purchase requests | 采购申请 |
| PO11 | 素材発注書 | Material purchase orders | 材料采购单 |
| PO21 | 素材入荷 | Material receipts | 材料到货 |
| PS11 | 外注依頼 | Outsource orders | 外协委托单 |
| WO11 | 指示書 | Work orders | 工单 |
| WO31 | 未処理指示書 | Pending work orders | 未处理工单 |
| WD11 | 設計依頼 | Design requests | 设计委托 |
| WD21 | 設計図 | Drawings | 图纸 |
| WL11 | 工程一覧 | Step board | 工序看板 |
| IS11 | 在庫台帳 | Stock ledger | 库存台账 |
| IS14 | 保管場所別在庫 | Stock by location | 按存放位置库存 |
| IS21 | 在庫・所要量 | Stock requirements | 库存・所要量 |
| IM11 | 入出庫伝票 | Stock movements | 出入库单 |
| IM12 | 手動入出庫 | Manual stock movement | 手动出入库 |
| 預け在庫 | Stock held by a partner | 寄存库存 |
| 預け先 | Held by | 寄存方 |
| IM41 | 移動タイプ | Movement types | 移动类型 |
| IC11 | 棚卸 | Stocktaking | 盘点 |
| DO11 | 出荷書 | Delivery orders | 出货单 |
| DO31 | 未処理出荷書 | Pending shipments | 未处理出货 |
| DN11 | 納品書 | Delivery notes | 送货单 |
| BI11 | 請求書 | Invoices | 请款单 |
| BC11 | 締日処理 | Billing closing | 结算处理 |
| MB11 | 取引先 | Business partners | 业务伙伴 |
| MP11 | 製品 | Products | 产品 |
| MP21 | 再研磨品目 | Regrind items | 再研磨服务 |
| MP41 | 製品設定 | Product settings | 产品设置 |
| MP44 | 製品種別 | Product types | 产品类别 |
| MM11 | 素材 | Materials | 材料 |
| MM21 | 材種 | Material types | 材料类别 |
| MM41 | 素材コード構成 | Material code parts | 材料编号构成 |
| MC11 | 料金項目 | Charge items | 费用项目 |
| MR11 | 工程マスタ | Process steps | 工序主数据 |
| MQ11 | 検査表テンプレート | Inspection templates | 检查表模板 |
| MQ21 | 不良種類 | Defect types | 不良类别 |
| OC11 | 自社法人 | Own companies | 本公司法人 |
| OS11 | 拠点 | Sites | 据点 |
| OL11 | 作業場所 | Work locations | 作业场所 |
| OL21 | 保管場所 | Storage locations | 存放位置 |
| CA11 | 承認設定 | Approval settings | 审批设置 |
| CT11 | 税区分 | Tax categories | 税种 |
| CP11 | 価格試算設定 | Price estimate settings | 价格试算设置 |
| CN11 | 通知メール | Notification email | 通知邮件 |
| XO11 | 注文書取込 | Order intake | 订单导入 |
| XP11 | 取引先ポータル | Partner portal | 客户门户 |
| XA11 | API クライアント | API clients | API 客户端 |
| XC11 | 会計連携 | Accounting export | 会计对接 |
| XI11 | AI プロバイダ | AI provider | AI 服务商 |
| KD11 | 端末 | Devices | 终端 |
| KD14 | 共有端末設定 | Shared device settings | 共用终端设置 |
| KC11 | QRカード | QR cards | 二维码卡 |
| ZU11 | ユーザー | Users | 用户 |
| ZU21 | 特権アクセス | Privileged access | 特权访问 |
| ZL11 | 履歴 | History | 历史 |
| ZL14 | ログイン履歴 | Login history | 登录历史 |
| ZA11 | アプリ | Apps | 应用 |
| ZF11 | ファイル | Files | 文件 |
| ZK11 | リンク | Links | 链接 |
| HM11 | マニュアル | Manual | 操作手册 |
| HM21 | 管理マニュアル | Admin manual | 管理手册 |
| KT11 | 工程実行（共有端末アプリ） | Step Execution | 工序执行 |
| KS11 | 指示書スキャン（共有端末アプリ） | Work Order Scan | 工单扫码 |
| KW11 | 指示書一覧（共有端末アプリ） | Work order list | 工单列表 |
| KL11 | 作業場所の工程（共有端末アプリ） | Work Location Steps | 作业场所工序 |

まとめたアプリの**タブ名**（カードの名前とは別の語になるもの — `APP_TAB_LABEL`）:

| アプリ | タブ（ja） | en | zh |
|---|---|---|---|
| 在庫台帳 IS11 | 品目別在庫 | Stock by item | 按品目库存 |
| 製品設定 MP41 | 製品項目 | Product fields | 产品字段 |
| 履歴 ZL11 | 操作履歴 | Activity log | 操作历史 |

**アプリ名の決め方**（2026-12 の整理）: アプリは**扱う物の名前**で呼び、`〜マスタ` /
`〜管理` / `〜一覧` を付けない（カテゴリが既に種類を言っている）。残すのは、名前が物では
なく作業（締日処理・棚卸）か設定画面（承認設定）のとき、および外すと別のアプリと
区別が付かなくなるとき（工程マスタ ⇔ 工程一覧）。依頼は `〜依頼`（`書` を付けない）。
en は数えられる物なら複数形。同じ名前のカテゴリとアプリを作らない。

### 3.3 書類・番号

| ja | en | zh | 備考 |
|---|---|---|---|
| 書類番号 | Document number | 单据编号 | |
| 見積番号 | Quote number | 报价单号 | |
| 注文番号 | Order number | 订单编号 | |
| 注文明細番号 | Order line number | 订单明细编号 | |
| 顧客注文書番号 | Customer order ref. | 客户订单号 | |
| 依頼番号 | Request number | 申请编号 | |
| 発注番号 | PO number | 采购单号 | |
| 納品番号 | Delivery note number | 送货单号 | |
| 請求番号 | Invoice number | 请款单号 | |
| 指示書番号 | Work order number | 工单编号 | |
| ロット番号 | Lot number | 批次号 | |
| 旧番号 | Legacy number | 旧编号 | 振り直し前の書類番号（PREFIX-YYYYMM-NNNNN）。詳細画面と検索に出る |
| 会計年度 | Fiscal year | 会计年度 | 書類番号 `PREFIX-FFFF-NNNNN` の FFFF。年度が始まる年で表す |
| 発行会社を選択 | Select the issuing company | 选择开具公司 | 同じ番号が複数の自社法人にあるときの選択画面（/doc/choose） |
| 印字番号 | Marking number | 打标编号 | 製品にレーザーで刻む通し番号 `A{基数}-{NNN}`（明細ごとなら `A{基数}`）。ロット番号とは別系列 |
| 分割番号 / 分割 {n} | Split number / Split {n} | 分割号 / 分割 {n} | 1 明細を複数の指示書に分けたときの印字番号の枝。接頭辞は `A{基数}{分割番号}`、枝番は分割の中で 001 から（`A2000001-001`）。割当の作成時に決まり、変わらない |
| 分割ごと | Per split | 按分割 | 印字番号の「明細ごと」に対応する、分割 1 つに 1 つ刻むときの番号（`A2000001`） |
| 枝番 | Line branch no. | 分项号 | |
| 採番 / 未採番 | Numbering / Not numbered | 编号 / 未编号 | |
| 帳票・書類 | Document | 单据 | |
| 明細 / 明細数 | Line items / Line count | 明细 / 明细数 | |
| 添付ファイル | Attachment | 附件 | |
| 証憑 | Supporting document | 凭证 | |
| メモ | Memo | 备忘 | 社内限定。備考とは別物 |
| コメント | Comment | 评论 | |
| 備考 | Notes | 备注 | PDF に載る自由記入 |
| 履歴 / 変更履歴 | History / Change history | 历史 / 变更历史 | |
| 版・バージョン | Version | 版本 | |
| GitHub 連携 | GitHub integration | GitHub 集成 | GB11 の不具合報告を Issue に登録する設定 |
| アクセストークン（GitHub） | Access token | 访问令牌 | |
| 専用ボット（GitHub App） | Dedicated bot | 专用机器人 | 不具合報告を Issue にするこのシステム専用の GitHub App。Issue は `<slug>[bot]` 名義 |
| 未登録（Issue になっていない不具合報告） | Not filed | 未登记 | |
| 分類（不具合報告） | Category | 分类 | GitHub の `type:<分類>` ラベル |
| 詳細分類（不具合報告） | Subcategory | 详细分类 | `type:<分類>/<詳細分類>` ラベル |
| 事象の内容（不具合報告の本文） | What the problem is | 问题内容 | |
| 緊急度（不具合報告） | Severity | 紧急程度 | 緊急 / 高 / 中 / 低 = Critical / High / Medium / Low = 紧急 / 高 / 中 / 低。`severity:` ラベル |
| 差分 | Diff | 差异 | |

### 3.4 取引先・組織

| ja | en | zh |
|---|---|---|
| 取引先 | Business partner | 业务伙伴 |
| BPコード | BP code | 业务伙伴编号 |
| 顧客 | Customer | 客户 |
| 受注元 | Ordering customer | 订货方 |
| 最終需要家 | End user | 最终用户 |
| 仕入先 | Supplier | 供应商 |
| 外注先 | Subcontractor | 外协厂商 |
| 支店 | Branch | 分公司 |
| 請求先 | Bill-to | 请款对象 |
| 納品先・出荷先 | Ship-to | 送货对象 |
| 担当者（取引先側） | Contact | 联系人 |
| 取引先ポータル | Partner portal | 客户门户 | 社外の人が自社宛の書類を見る面（XP11 / `/portal`） |
| ポータルアカウント | Portal account | 门户账号 | app.portal_accounts。**社員（app.users）とは別の主体** |
| 確認コード | Verification code | 验证码 | メール OTP。「認証コード」と混ぜない |
| バックアップコード | Backup code | 备用码 | メールが受け取れないときの使い捨てコード |
| 書類リンク | Document link | 单据链接 | 書類 1 件だけを見せるトークン URL |
| 本人確認あり / リンクのみ | Verified / Link-only | 需验证 / 仅链接 | 書類リンクの 2 種類（VERIFY / LINK_ONLY） |
| 共有範囲 | Sharing scope | 共享范围 | portal_grants。どの取引先の書類を見せるか |
| ご利用方法（取引先向けの説明 /portal/help） | How to use | 使用方法 | ログイン前でも開ける |
| ポータルでの書類の見せ方 | How documents appear on the portal | 门户中的单据显示方式 | portal_display_settings。状態を見せるか・番号の出し方 |
| 上の設定に従う | Use the setting above | 按上级设置 | 段のある設定で「この段では決めない」 |
| 貴社注文番号（ポータルで番号に添える） | Your order ref. | 贵公司订单号 | 中身は注文請書の顧客注文書番号 |
| 案内メール（ポータルの入り方を送るメール） | Invite email | 邀请邮件 | 確認コードは載せない。有効なアカウントにだけ送れる |
| 担当者名を変更 / メールアドレスを変更（ポータルアカウント） | Change contact name / Change email address | 更改联系人姓名 / 更改邮箱地址 | メールアドレスの変更は特権操作（portal_admin.change_email） |
| 社外アクセス | External access | 外部访问 | 書類リンクで社外の人が書類を開けること |
| 有効期限の既定（社外アクセス） | Default expiry | 默认有效期限 | portal_link_terms。全体 → 書類種別 → 取引先の 3 段 |
| 全体の既定 / 書類種別の既定 / 取引先の設定 | Global default / Document type default / Partner setting | 全局默认 / 单据类别默认 / 业务伙伴设置 | 有効期限の既定がどの段で決まったか |
| 営業担当（自社） | Sales rep | 销售负责人 |
| 部門 | Department | 部门 |
| 拠点 | Site | 据点 |
| 自社法人 | Own company | 本公司法人 |
| 既定の法人 | Default company | 默认法人 |
| 発行元（書類の） | Issuer | 开具方 |
| 発行会社（作成フォームの欄 / 一覧・詳細の法人コードのバッジ） | Issuing company | 开具公司 |
| 取込口（注文書の入口 — 取込フォルダ・メール・外部連携） | Intake channel | 导入渠道 |
| 取込口の自社法人（注文書取込 XO11 の設定） | Own company of the intake channel | 导入渠道的本公司法人 |
| 法人コード（自社法人を見分ける短い文字。書類の URL に入る） | Company code | 法人编号 |
| 適格請求書発行事業者登録番号 | Invoice registration number | 合格请款单发行事业者登记号 |
| 社印 | Company seal | 公司印章 |
| ロゴ（自社法人の。PDF の見出しに刷る） | Logo | 标志 |
| 会計年度の開始月 | Fiscal year start month | 会计年度开始月 |
| 地域 / 国 | Region / Country | 地区 / 国家 |
| ロール | Role | 角色 |
| 締日 / 支払日 | Closing day / Payment day | 结算日 / 付款日 |
| 支払サイト | Payment terms | 账期 |
| 支払期日 | Due date | 付款期日 |
| 与信限度額 | Credit limit | 信用额度 |
| 課税 / 非課税 / 軽減税率 | Taxable / Tax exempt / Reduced tax rate | 应税 / 免税 / 减免税率 |
| 製品に従う（顧客の課税区分） | Follow the product | 按产品 |
| 振込先 | Bank account | 银行账户 |
| 金融機関 / 支店（金融機関の） / 口座種別 / 口座番号 / 口座名義 | Bank / Branch / Account type / Account number / Account holder | 金融机构 / 分行 / 账户类别 / 账号 / 账户名 |
| 普通 / 当座 | Savings / Checking | 活期 / 支票 |
| 日本 / 中国 / アメリカ / 韓国 | Japan / China / United States / Korea | 日本 / 中国 / 美国 / 韩国 |

### 3.5 製品・素材（項目名）

値そのもの（材種名・素材名・製品名）は DB データなので対象外（§1）。

| ja | en | zh |
|---|---|---|
| 品目 / 品目コード | Item / Item code | 品目 / 品目编号 |
| 品目種別 | Item type | 品目类别 |
| 製品 / 製品コード | Product / Product code | 产品 / 产品编号 |
| 素材 | Material | 材料 |
| 材種 | Material type | 材料类别 |
| メーカー | Manufacturer | 制造商 |
| メーカー材種 | Manufacturer grade | 制造商牌号 |
| 形状 / 種類 | Shape / Kind | 形状 / 种类 |
| 黒皮・研磨 | Surface finish | 表面处理 |
| 直径 / 呼び径 | Diameter / Nominal diameter | 直径 / 公称直径 |
| 全長 / 最大径 | Overall length / Max diameter | 全长 / 最大直径 |
| 単位 | Unit | 单位 |
| 本 / 個 / セット | pcs / pcs / set | 支 / 个 / 套 |
| 仕様 | Specification | 规格 |
| 図面 / 設計書 | Drawing / Design document | 图纸 / 设计文件 |
| 設計図（= 図面。WD21 のアプリ名） | Drawing | 图纸 |
| 版 / 最新版 | Version / Latest version | 版本 / 最新版本 |
| 2D 原図 / 3D 原図 / プレビュー用 / 参考資料 | 2D drawing / 3D model / Preview / Reference | 2D 图纸 / 3D 模型 / 预览 / 参考资料 | 設計図の版に載せるファイルの役割（旧「図面データ」は 2D 原図） |
| 設計図の版 | Drawing version | 图纸版本 | 承認の対象・監査の表名 |
| 図面情報（表題欄の記載） | Title block | 图纸标题栏 | 版が持つ。図脳 SXF から読める |
| 工具番号 | Tool No. | 刀具编号 | 図面情報の項目 |
| 材質（図面の記載） | Material | 材质 | 材種（マスタ）とは別物 — 図面に書かれた文字 |
| ネジレ | Helix angle | 螺旋角 | 図面情報の項目 |
| 刻印 | Marking | 刻印 | 図面情報の項目 |
| 作成年月日（図面） | Drawn date | 绘制日期 | 図面情報の項目 |
| 図脳（図脳RAPID） | Zunou (Zunou RAPID) | 图脑（图脑 RAPID） | CAD ソフトの名前。SXF（.sfc）の書き出し元 |
| 手入力（図面から読んだ値の上書き） | Manual / Edit manually | 手动输入 | 状態の印は Manual、切り替えボタンは Edit manually |
| 図面の値に戻す | Revert to drawing value | 恢复为图纸的值 | 手入力をやめて読み取り専用へ戻す |
| 汎用（受注元を限定しない図面） | Generic | 通用 |
| 系列メモ（製品 × 受注元で共有するメモ） | Series memo | 系列备忘 |
| 加工プログラム | Machining program | 加工程序 |
| プログラム番号 | Program number | 程序编号 |
| 機械（= 作業場所。機種を 0..1 持つ） | Machine | 机器 |
| 機種（同じ型の機械をまとめる名前。加工プログラムの対象） | Machine model | 机型 | 作業場所マスタ（OL11）の「機種」タブ |
| この機種用（工程実行画面の印） | For this machine model | 本机型用 | 計画・実績の機械と同じ機種のプログラム |
| 機種を問わない | Any machine model | 不限机型 | 機種が空のプログラム |
| プログラムの版 / 新しい版を作る | Version / Create new version | 版本 / 创建新版本 | 加工プログラムの版（v1, v2 …）。図面の版とは別 |
| 使用済み / 未使用（加工プログラムの版） | Used / Not used | 已使用 / 未使用 | 工程の開始で記録された版が使用済み |
| 廃止（加工プログラム） | Retired / Retire | 已废止 / 废止 | 新しい工程に出さない。版と記録は残る |
| 加工プログラムの変更（承認の対象） | Machining program change | 加工程序变更 | 承認設定（CA11）の書類種別 |
| キーワード | Keywords | 关键词 |
| 他社製品 | External product | 他社产品 | 他社が作った工具。再研磨専用の品目（製造・本番の明細では使えない） |
| メーカー名（他社製品） | Maker | 制造商 | 自由記入。BP にはしない |
| 顧客品番 | Customer part number | 客户料号 |
| 顧客品名 | Customer part name | 客户品名 |
| 別表記（旧品番など） | Alternate codes | 其他料号 |

### 3.6 販売・価格

| ja | en | zh |
|---|---|---|
| 価格試算 | Price estimate | 价格试算 |
| 見積単価 | Estimated unit price | 试算单价 |
| 基準単価 / 単価 | Base unit price / Unit price | 基准单价 / 单价 |
| 標準価格 | Standard price | 标准价格 |
| 金額 / 合計金額 | Amount / Total amount | 金额 / 合计金额 |
| 小計 / 消費税 | Subtotal / Tax | 小计 / 税额 |
| 税区分 | Tax category | 税种 |
| 税率 | Tax rate | 税率 |
| 標準税率 | Standard tax rate | 标准税率 |
| 適用開始日 | Effective from | 生效日 |
| 既定の税区分 | Default tax category | 默认税种 |
| 既定に従う | Use the default | 按默认 |
| 税率ごとの内訳 | Breakdown by tax rate | 按税率明细 |
| 対象額（その税率の税抜合計） | Taxable amount | 应税金额 |
| 数量 | Quantity | 数量 |
| 数量段階 / 倍率 | Quantity tier / Multiplier | 数量档 / 系数 |
| 数量スケール（価格表の初期の数量段階の表） | Quantity scale | 数量阶梯 |
| プリセット | Preset | 预设 |
| カスタム（ボタン。手で決める） / 自動に戻す | Custom / Back to auto | 自定义 / 恢复自动 |
| 値引き / 値引き設定 | Discount / Discount rules | 折扣 / 折扣设置 |
| 価格設定 | Pricing | 价格设置 |
| 注文種別 | Order type | 订单类别 |
| 本番 / テスト / サンプル / その他 | Production / Test / Sample / Other | 量产 / 试制 / 样品 / 其他 |
| 有効期間 | Valid period | 有效期 |
| 有効開始日 / 有効終了日 | Valid from / Valid until | 生效日 / 失效日 |
| 無期限 | No end date | 无期限 |
| 納期 / 希望納期 | Delivery date / Requested date | 交期 / 希望交期 |
| 注文日 | Order date | 订货日 |
| 通貨 / 円 | Currency / JPY | 币种 / 日元 |
| 価格差異 | Price mismatch | 价格差异 |
| 他社の価格表（同じ顧客 × 品目の、別の発行会社の価格表） | Other companies' price lists | 其他公司的价格表 |
| 〇〇と同じ / 〇〇と差分あり | Same as 〇〇 / Differs from 〇〇 | 与〇〇相同 / 与〇〇有差异 |
| 他社との差分（一覧の列） | Other companies | 与其他公司对比 |
| 他社の価格表からコピー | Copy from another company's price list | 从其他公司的价格表复制 |
| 〇〇の内容で同期 | Sync from 〇〇 | 按〇〇的内容同步 |
| 仕訳 | Journal entry | 记账凭证 |
| 勘定科目 | Account | 科目 |
| 科目コード | Account code | 科目代码 |
| 補助科目 | Sub-account | 辅助科目 |
| 部門コード | Department code | 部门代码 |
| 売掛金 | Accounts receivable | 应收账款 |
| 売上高 | Sales | 销售收入 |
| 仮受消費税 | Tax suspense (received) | 暂收消费税 |
| 消費税コード | Tax code | 税代码 |
| 追加料金 | Additional charge | 附加费用 |
| 料金項目 | Charge items | 费用项目 |
| 固定 / 可変（金額の決まり方） | Fixed / Variable | 固定 / 可变 |

### 3.7 購買

| ja | en | zh |
|---|---|---|
| 購買依頼 | Purchase request | 采购申请 |
| 発注 / 発注日 | Order / Order date | 下单 / 下单日 |
| 入荷 / 入荷日 | Receipt / Received date | 到货 / 到货日 |
| 入荷予定日 | Expected date | 预计到货日 |
| 入荷先拠点 | Receiving site | 到货据点 |
| 依頼者 / 依頼日 / 依頼区分 | Requester / Requested date / Request kind | 申请人 / 申请日 / 申请类别 |
| リードタイム | Lead time | 交货周期 |

### 3.8 生産・工程

| ja | en | zh | 備考 |
|---|---|---|---|
| 指示書 | Work order | 工单 | |
| 工程 | Step | 工序 | 「工程ステップ」とは言わない。工程マスタ = Process steps / 工序主数据 |
| 工程順 / 工程フロー | Step order / Workflow | 工序顺序 / 工序流程 | |
| 工程リスト | Step list | 工序清单 | 製品工程ルート（product_process_routes）の画面語 |
| 工程納期 | Step due date | 工序交期 | 工程ごとの締切（work_order_steps.due_date）。指示書の「予定納期」とは別 |
| 持ち越し | Carried over | 顺延 | 前日以前の計画で、まだ終わっていない工程（工程一覧 WL11） |
| 作業中（工程一覧の印 — その場所で実績を記録した進行中の工程） | In progress here | 作业中 | 工程一覧 WL11。工程の状態「進行中」とは別の印 |
| 作業場所なし（工程一覧の枠） | No work location | 无作业场所 | 作業計画に作業場所が入っていない工程をまとめる枠（WL11） |
| 使える指示書種別 | Work order types | 可用的工单类别 | 工程マスタ (MR11) の設定 — この工程を載せてよい指示書種別。開始工程（製品出し（在庫）/ 製品受入（再研磨））だけは固定で選べない |
| 準備工程 / 製造工程 | Preparation step / Manufacturing step | 准备工序 / 制造工序 | 工程リストの 2 種別（§7）。準備 = 〇〇出し・受渡し + 材料準備 |
| 準備工程リスト / 製造工程リスト | Preparation step list / Manufacturing step list | 准备工序清单 / 制造工序清单 | 前者は共通、後者は 製品 × 受注元 |
| 予定納期 | Planned delivery | 预定交期 | 指示書の工程ワークフロー見出し。割当明細の納期のうち最も早いもの |
| 分岐 / 合流 / 分岐系列 | Branch / Merge / Branch series | 分支 / 汇合 / 分支序列 | |
| 依存関係 | Dependencies | 依赖关系 | |
| 実施場所 | Execution location | 实施场所 | |
| 社内 | In-house | 厂内 | 「社内のみ」「社内・外注」はこの 2 語で組み立てる |
| 外注 | Outsourced | 外协 | |
| 同期可 | Sync capable | 可同步 | |
| 材料準備 / 加工 / コーティング | Material prep / Machining / Coating | 材料准备 / 加工 / 涂层 | 工程カテゴリ |
| 検査 / 検査承認 | Inspection / Inspection approval | 检查 / 检查批准 | 工程カテゴリ |
| 出荷前検査 | Pre-shipment inspection | 发货前检查 | 工程カタログの PRE_SHIP_INSPECTION。最終検査を記録する既定の工程 |
| 最終検査 | Final inspection | 最终检查 | 旧帳票「■最終検査」欄。指示書 1 件に 1 件 |
| 最終検査工程 | Final inspection step | 最终检查工序 | 工程カタログの印（is_final_inspection） |
| 出荷前確認 | Pre-shipment checks | 出货前确认 | 棚包 → 納品書発行 → 出荷許可 |
| 検査表確認 | Inspection sheet check | 检查表确认 | 記録者・承認者とは別ロールのスタンプ |
| 予定数量 | Planned quantity | 计划数量 | |
| 受入数 / 良品数 | Received / Good | 接收数 / 良品数 | |
| 不良 / 不良種類 | Defect / Defect type | 不良 / 不良类别 | |
| 半製品 / 廃棄 | Semi-finished / Scrapped | 半成品 / 报废 | |
| 工程分岐（不良の行き先） | Process branch | 工序分支 | |
| 検査数 / 合格 / 不合格 | Inspected / Pass / Fail | 检查数 / 合格 / 不合格 | |
| 全数 / 抜取 | 100% inspection / Sampling | 全数 / 抽检 | |
| 検査表 / 検査項目 | Inspection sheet / Inspection item | 检查表 / 检查项目 | |
| 許容値 / 実測値 | Tolerance / Measured value | 公差 / 实测值 | |
| 作業時間 | Work hours | 作业时间 | |
| 予定 / 実績 | Planned / Actual | 计划 / 实绩 | |
| 担当者（作業） / 未割当 | Assignee / Unassigned | 负责人 / 未分配 | |
| 一時停止 / 再開 | Paused / Resume | 已暂停 / 继续 | 工程の状態。QRカードの一時停止は Suspended |
| 工具種 | Tool type | 刀具类别 | 種類の値は DB データ（対象外） |
| 再研磨 | Regrind | 再研磨 | 注文種別・指示書種別・工程カテゴリのすべてで同じ語。顧客の工具を預かって研ぎ直す |
| 再研磨工程リスト | Regrind step list | 再研磨工序清单 | 共通（製品・顧客に紐づかない）。準備工程リストと同型 |
| 製品受入（再研磨） | Tool receipt (regrind) | 产品接收（再研磨） | 再研磨指示書の開始工程。完了で受入本数が預り品として入庫 |
| 受入本数 / 返却本数 / 完成本数 | Received / Returned / Finished | 接收数 / 退回数 / 完成数 | 再研磨の 3 つの本数 |
| 返却（再研磨不可） | Returned as-is (not regrindable) | 退回（无法再研磨） | 製品受入の「廃棄」欄の読み方 = 研ぎ直せずそのまま返す分 |
| 箱番号 | Box number | 箱号 | 再研磨で工具が入ってきた箱。**専用の入力欄は無い** — 製品受入（再研磨）工程の汎用の「ロット/伝票コード」欄に入れ、入出庫伝票の摘要に「箱番号」として出る |
| 再研磨品目 | Regrind item | 再研磨服务 | **売る役務**としての研ぎ直し（ItemType REGRIND）。値段はここに付く。研ぎ直す工具（製品）とは別の物 — zh を「再研磨品目」にしないのは、この行が表すのは品物ではなく役務だから |
| 研ぎ直す工具 | Tool to regrind | 要研磨的刀具 | 再研磨の明細が指すもう 1 つの品目（order_lines.tool_item_id）。預り品・指示書・出荷はこちらで数える |
| 対象工具（価格表） | Target tool | 适用刀具 | 再研磨品目の価格表が任意で持つ工具（price_list_entries.tool_item_id）。その工具を研ぐときだけ当たる値段。未設定は「工具を問わない / Any tool / 不限刀具」 |
| 工具の種類 | Tool class | 刀具种类 | 再研磨品目の条件。例: 超硬ヘリカルエンドミル |
| 加工箇所 | Ground area | 加工部位 | 再研磨品目の条件。例: 外周 + 溝 |
| 刃数 | Flutes | 刃数 | 再研磨品目の条件 |
| サイズ帯 | Size band | 尺寸区间 | 再研磨品目の条件（min < 径 ≤ max）|

### 3.9 在庫

| ja | en | zh |
|---|---|---|
| 在庫 / 在庫数 | Stock / On hand | 库存 / 库存数 |
| 製品在庫 / 素材在庫 | Product stock / Material stock | 产品库存 / 材料库存 |
| 仕掛品 | WIP | 在制品 |
| 仕掛ブランク | WIP blank | 在制坯料 |
| 加工状態 | Processing state | 加工状态 |
| 加工状態に数える（工程マスタの印） | Counts toward processing state | 计入加工状态 |
| 目標製品 | Target product | 目标产品 |
| 仕上がり径 / 仕上がり長（仕掛品の研削後の寸法） | Finished diameter / Finished length | 成品直径 / 成品长度 |
| 仕上がり寸法 | Finished size | 成品尺寸 |
| 通ってきた経路（合流の後で仕掛品の加工状態を確かめる欄） | Route taken | 经过的路径 |
| 推奨（本流） | Recommended (main line) | 推荐（主线） |
| 未加工（形を変える工程が済んでいない仕掛品） | Unprocessed | 未加工 |
| 打ち切り（進行中の指示書を止め、品を仕掛品として在庫へ戻す） | Close out | 中止 |
| 指示書の打ち切り（承認設定の書類種別・入出庫伝票の事由） | Work order close-out | 工单中止 |
| 打ち切り済み / 打ち切り承認依頼中 | Closed out / Close-out pending approval | 已中止 / 中止审批中 |
| 工程内 / 工程待ち（打ち切りで品がいる位置） | In step / Waiting | 工序中 / 等待中 |
| 仕掛品として戻す数 | Return to stock as WIP | 作为在制品退回的数量 |
| ちょうど / 長い / 太い（仕掛品の突合の区分） | Exact / Longer / Larger diameter | 尺寸一致 / 较长 / 较粗 |
| 工程内（進行中の指示書に乗っている本数。在庫ではない — 在庫管理のタブ名） | In process | 工序内 |
| 未分類（移行で行き先を決められなかった旧来の半製品） | Unclassified | 未分类 |
| 分類する（未分類の仕掛品を仕掛ブランク × 加工状態へ移す） | Classify | 分类 |
| 使える仕掛品（製品に回せる仕掛品の本数） | Usable WIP | 可用在制品 |
| 発生工程（仕掛品を在庫に置いた工程） | Source step | 产生工序 |
| 開始状態（在庫の仕掛品から始める指示書の、投入する仕掛品の加工状態） | Start state | 开始状态 |
| 投入する / 投入数（仕掛品を指示書に使う） | Issue / Issue quantity | 投入 / 投入数 |
| 飛ばす工程 / 飛ばした工程（仕掛品で済んでいて行わない工程） | Skipped steps | 跳过的工序 |
| もう一度行う工程（済んでいるが、この指示書でも行う） | Steps to perform again | 需要再次进行的工序 |
| 加工状態が合わない（製品の工程の先頭部分になっていない仕掛品） | Processing state does not match | 加工状态不符 |
| 仕掛品で済み（工程一覧の印） | Done in WIP | 在制品已完成 |
| 経過日数 | Age | 经过天数 |
| 呼び名（加工状態に付ける任意の名前） | Name | 名称 |
| 予約 / 引当 / 予約解除 | Reserved / Allocated / Released | 预留 / 已分配 / 解除预留 |
| 棚卸調整 | Adjustment | 盘点调整 |
| 棚卸 | Stocktaking | 盘点 |
| 入出庫伝票 | Stock movement | 出入库单 |
| 伝票番号 | Slip number | 单据编号 |
| 事由（入出庫の） | Cause | 事由 |
| 帳簿数 / 実測数 | Book quantity / Counted | 账面数 / 实测数 |
| 差異 | Difference | 差异 |
| 未カウント | Not counted | 未记录 |
| 入庫 / 出庫 | In / Out | 入库 / 出库 |
| 在庫移動 | Stock transfer | 库存调拨 |
| 保管場所 / 棚 | Storage location / Shelf | 存放位置 / 货架 |
| 未手配 / 手配済 | Not planned / Planned | 未安排 / 已安排 |
| 手動（入出庫伝票の事由 — IM12 手動入出庫で作った伝票） | Manual | 手动 |
| 外注支給（入出庫伝票の事由 — 外注へ出して預け在庫が増える） | Issued to subcontractor | 外协发出 |
| 外注戻り（入出庫伝票の事由 — 外注から戻って預け在庫が減る） | Returned from subcontractor | 外协返回 |
| 返品（入出庫伝票の事由 — 出荷後に顧客から戻る） | Sales return | 销售退货 |
| 割当 | Allocation | 分配 |
| 預り品 | Customer-owned stock | 客户寄存品 | 再研磨で預かった顧客の工具。所有者（owner_bp_id）付きのバケットで、自社在庫ではない |
| 所有者 | Owner | 所有者 | 預り品の顧客。預け先（custody）は「誰が持っているか」、所有者は「誰の物か」 |
| 再研磨受入（入出庫の事由） | Regrind receipt | 再研磨接收 | INVENTORY_MOVEMENT_CAUSE.REGRIND_RECEIPT |

### 3.10 出荷・請求

| ja | en | zh |
|---|---|---|
| 出荷 / 出荷日 | Shipment / Shipped date | 出货 / 出货日 |
| 返品 / 返品数 | Return / Return qty | 退货 / 退货数 |
| 出荷元拠点 | From site | 出货据点 |
| 在庫保管（出荷書種別） | Stock storage | 库存保管 |
| 発送 | Dispatch | 发货 |
| 配送方法 | Delivery method | 配送方式 |
| 通常配送・通常納品 | Standard delivery | 常规配送 |
| ユーザー直送 | Direct to end user | 直送最终用户 |
| 納品日 | Delivered date | 交货日 |
| 請求期間 | Billing period | 请款期间 |
| 締日処理 | Billing closing | 结算处理 |
| 試算（実行せずに結果を見る） | Dry run | 试算 |
| 指定日 | Target date | 指定日 |
| 会計連携 | Accounting export | 会计对接 |
| 会計連携CSV | Accounting CSV | 会计对接 CSV |
| 会計連携日時 | Accounting export date | 会计对接时间 |
| 会計文書 | Accounting document | 会计凭证 |
| 転記済み | Posted | 已过账 |
| 反対仕訳 | Reversing entry | 冲销分录 |
| 反対仕訳済み | Reversed | 已冲销 |
| 反対仕訳を作成 | Create reversal | 冲销 |
| 文書履歴 | Document history | 凭证历史 |
| 過不足納品 | Delivery quantity variance | 交货数量差异 |
| 許容の基準 / 許容範囲（過不足の） | Tolerance basis / Tolerance | 允许基准 / 允许范围 |
| 請求単価 | Billing unit price | 请款单价 |
| 送料 | Shipping cost | 运费 |
| 送付（書類を取引先へ出すこと。詳細画面のタブ名） | Send / Sending | 发送 |
| 書類の送付（取引先の設定タブ） | Send documents | 单据发送 |
| 送付方法 | Sending methods | 发送方式 |
| メール / ポータル / 郵送 / FAX（送付方法） | Email / Portal / Post / Fax | 邮件 / 门户 / 邮寄 / 传真 |
| メールのモード | Email mode | 邮件模式 |
| 任意 / 送付必須 / 発行時に必須（メールのモード） | Optional / Required / Required on issue | 可选 / 必须发送 / 发行时必须 |
| 済みにする（郵送・FAX） | Mark as done | 标记为完成 |
| 開封の目安 | Open estimate | 打开估计 |
| 送付状況 | Sending status | 发送状况 |
| 開封（推定） | Opened (estimate) | 已打开（估计） |
| リンクを開いた | Link opened | 已打开链接 |
| 本人確認済み | Verified | 已验证身份 |
| 閲覧済み / PDF を開いた / PDF を保存 | Viewed / PDF opened / Save the PDF | 已查看 / 已打开 PDF / 保存 PDF |
| 読まれないまま期限切れ | Expired unread | 未读即过期 |
| 社外アクセスの変更（承認設定の書類種別） | External access change | 外部访问的变更 |
| 期限を延ばす / 期限を短くする / アクセスを削除 | Extend expiry / Shorten expiry / Delete access | 延长期限 / 缩短期限 / 删除访问 |
| 取り下げる（申請を） | Withdraw | 撤回 |
| 送付分析 | Sending analysis | 发送分析 |

### 3.11 承認

| ja | en | zh | 備考 |
|---|---|---|---|
| 承認 | Approval | 审批 | 名詞 |
| 承認する | Approve | 批准 | 動詞 |
| 差し戻す・差し戻し | Send back | 退回 | 却下（Reject）と区別する |
| 却下 | Reject | 拒绝 | 見積書のみ |
| 承認依頼 | Approval request | 审批申请 | |
| 承認フロー / 承認グループ | Approval flow / Approval group | 审批流程 / 审批组 | |
| 承認設定 | Approval settings | 审批设置 | |
| 段 / 第一承認 / 第二承認 | Step / First approval / Second approval | 级 / 一级审批 / 二级审批 | |
| いずれか1名 / 全員 | Any one member / All members | 任一人 / 全员 | |
| 代理設定 / 代理 | Delegation / Delegate | 代理设置 / 代理人 | |
| 承認者 / 承認記録 | Approver / Approval record | 审批人 / 审批记录 | |
| 理由 | Reason | 理由 | |
| 独自値 | Custom value | 自定义值 | 前の書類から引き継いでいない値（価格試算に無い基準単価・価格表どおりでない単価など） |
| 独自値の追加承認 | Custom value approval | 自定义值追加审批 | CA11 のタブ。独自値があるときだけ通常のフローの後ろに足す段 |
| 手続き状況 | Progress | 办理状态 | ProcedurePanel の見出し |
| 前の書類から / 次の書類へ | From / To | 来源单据 / 后续单据 | |

### 3.12 状態（ステータス）

ラベル単位で固定する（どの書類がどの状態を持つかは `components/ui/StatusBadge.tsx` の
`STATUS_MAPS` が正）。

| ja | en | zh | 使う書類 |
|---|---|---|---|
| 下書き | Draft | 草稿 | ほぼ全書類（素材発注書の「作成中」もこれに統一） |
| 確定 | Confirmed | 已确定 | 価格試算 / 注文請書 / 注文明細 / 出荷書 |
| 発行済 | Issued | 已发行 | 見積書 / 納品書 / 請求書 |
| 期限切れ | Expired | 已过期 | 見積書（保存しない — 発行済み × 有効期限超過から都度導く） |
| 照合中 | Matching | 核对中 | 注文請書 |
| 価格差異 | Price mismatch | 价格差异 | 注文請書 |
| 取込中 | Importing | 导入中 | 注文請書（取込） |
| 承認依頼中 | Pending approval | 审批中 | 全書類（指示書の「承認待ち」もこれに統一） |
| 承認済 | Approved | 已批准 | 多数 |
| 差し戻し | Sent back | 已退回 | 多数 |
| 発注済 | Ordered | 已下单 | 素材発注書 / 購買依頼 |
| 入荷完了 | Received | 已入库 | 素材発注書 |
| 製造中 | In production | 生产中 | 注文明細 |
| 進行中 | In progress | 进行中 | 指示書 / 工程 / 設計依頼 |
| 未着手 | Not started | 未开始 | 工程 / 設計依頼 |
| 完了 | Completed | 已完成 | 指示書 / 工程 / 設計依頼 |
| 一部出荷 / 出荷済 | Partially shipped / Shipped | 部分出货 / 已出货 | 注文明細 / 出荷書 |
| 納品済 | Delivered | 已交货 | 納品書 |
| 送付済 / 支払済 | Sent / Paid | 已寄送 / 已付款 | 請求書 |
| 未実施 / 合格 / 不合格 | Not performed / Pass / Fail | 未实施 / 合格 / 不合格 | 検査記録 |
| 未処理 / 処理済 / エクスポート済 | Unprocessed / Processed / Exported | 未处理 / 已处理 / 已导出 | 締日処理 |
| キャンセル | Cancelled | 已取消 | 多数 |
| アーカイブ | Archived | 已归档 | フォーム / 社内文書 / 注文請書 |
| 公開中 | Published | 已发布 | フォーム / 社内文書 |
| 公開承認待ち | Pending publish approval | 待发布审批 | 社内文書 |
| 提出済 | Submitted | 已提交 | フォーム回答 |
| 受付前 / 受付中 / 受付終了 | Scheduled / Open / Closed | 未开始 / 受理中 / 已结束 | フォーム |
| 価格表登録済 | Registered | 已登记价格表 | 価格試算 |
| 未割当 / 割当済 | Unassigned / Assigned | 未分配 / 已分配 | QRカード |
| 一時停止（カード） | Suspended | 已停用 | QRカード |
| 取り消し | Revoked | 已撤销 | QRカード / 端末 |
| リンク待ち / 有効化待ち | Awaiting link / Awaiting activation | 待关联 / 待启用 | 端末 |
| 有効 / 無効 | Enabled / Disabled | 启用 / 停用 | マスタ全般（端末は Active / Disabled） |

### 3.13 選択肢（enum ラベル）

| ja | en | zh | 出どころ |
|---|---|---|---|
| 在庫分 / 製造分 / 再研磨 | From stock / Manufacture / Regrind | 库存分 / 制造分 / 再研磨 | 指示書種別 |
| 見積時 / 受注時 / 単独 | At quote / At order / Standalone | 报价时 / 接单时 / 独立 | 設計依頼トリガ |
| 新規 / 改訂 | New / Revision | 新增 / 修订 | 設計依頼区分 |
| 通常 / 急ぎ | Normal / High | 普通 / 加急 | 優先度 |
| メール / FAX / 郵送 / ポータル | Email / Fax / Post / Portal | 邮件 / 传真 / 邮寄 / 门户 | 請求方法 |
| 必須 / 任意 / なし | Required / Optional / None | 必填 / 可选 / 无 | ロット入力・検査項目 |
| なし（記録しない） | None (not recorded) | 无（不记录） | 数量管理モード |
| 数量管理（受入・良品・不良） | Flow (received / good / defect) | 数量管理（接收・良品・不良） | 数量管理モード |
| 検査（検査数・合格・不合格） | Inspection (inspected / pass / fail) | 检查（检查数・合格・不合格） | 数量管理モード |
| AND（すべて） / OR（いずれか） | AND (all) / OR (any) | AND（全部） / OR（任一） | 工程依存 |
| 真偽（はい/いいえ） | Yes / No | 是否（是/否） | 検査項目型 |
| 数値 / 単一選択 / 複数選択 | Number / Single select / Multi select | 数值 / 单选 / 多选 | 検査項目型 |
| 全数 / 割合(%) / 本数 | All / Percent / Count | 全数 / 比例(%) / 支数 | 抜取検査 |
| 1行テキスト / 複数行テキスト / リッチテキスト | Short text / Long text / Rich text | 单行文本 / 多行文本 / 富文本 | フォーム項目型 |
| 日付 / 時刻 | Date / Time | 日期 / 时间 | フォーム項目型 |
| ドロップダウン（1つ選択） | Dropdown (single) | 下拉（单选） | フォーム項目型 |
| 業務データ検索 | Business data lookup | 业务数据查找 | フォーム項目型 |
| サブテーブル（行を追加できる表） | Sub-table (repeatable rows) | 子表（可增行） | フォーム項目型 |
| 関連レコード一覧 | Related records | 关联记录 | フォーム項目型 |
| 承認依頼 / 承認結果 / 取込 / 購買 / 共有 / 設計 / システム | Approval request / Approval result / Intake / Purchasing / Sharing / Design / System | 审批申请 / 审批结果 / 导入 / 采购 / 共享 / 设计 / 系统 | 通知種別 |

### 3.14 権限・共有

ロール名・権限の表示名は DB データなので対象外（§1）。

| ja | en | zh |
|---|---|---|
| 権限 / 実効権限 | Permission / Effective permissions | 权限 / 有效权限 |
| 閲覧 / 作成 / 更新 / 削除 | View / Create / Update / Delete | 查看 / 新建 / 更新 / 删除 |
| 書き出し / 管理 | Export / Admin | 导出 / 管理 |
| 全社 | All | 全公司 |
| 地域 / 国 / 拠点 / 部門 / チーム / 配下 | Region / Country / Site / Department / Team / Subordinates | 地区 / 国家 / 据点 / 部门 / 团队 / 下属 |
| 自分の担当 | Own | 本人负责 |
| 所属拠点 | Assigned sites | 所属据点 |
| 共有 / 共有先 | Sharing / Shared with | 共享 / 共享对象 |
| 回答のみ | Respond only | 仅回答 |
| 個人 | User | 个人 |
| ユーザー / ゲスト | User / Guest | 用户 / 访客 |

### 3.15 共有端末・認証

共有端末アプリ内の文言は既訳（`nextjs-kiosk/src/lib/i18n/messages/`）が正。

| ja | en | zh |
|---|---|---|
| 共有端末 | Shared device | 共用终端 |
| 端末 / 端末区分 | Device / Device type | 终端 / 终端类别 |
| QRカード | QR card | 二维码卡 |
| PIN | PIN | PIN |
| アプリ設定コード | App settings code | 应用设置代码 |
| 端末解除コード | Device unlock code | 终端解锁代码 |
| フロアマップ | Floor map | 平面图 |
| 指示書一覧（共有端末アプリ /wo-list） | Work order list | 工单列表 |
| 有効化 / 無効化 | Enable / Disable | 启用 / 停用 |
| リンク / リンク解除 | Link / Unlink | 关联 / 解除关联 |
| 端末アテステーション | Device attestation | 终端认证 |
| 端末シグネチャ | Device signature | 终端指纹 |
| 所有区分 | Ownership | 归属 |
| 社用 / 私用 | Company / Personal | 公司 / 个人 |
| ログイン / ログアウト | Log in / Log out | 登录 / 退出登录 |
| シングルサインオン | Single sign-on | 单点登录 |
| 成功 / 失敗 | Success / Failure | 成功 / 失败 |
| ロック中 / レート制限 | Locked / Rate limited | 已锁定 / 频率限制 |

### 3.16 共通アクション

| ja | en | zh |
|---|---|---|
| 保存 | Save | 保存 |
| キャンセル（操作をやめる） | Cancel | 取消 |
| キャンセル（書類を取り消す） | Cancel document | 作废单据 |
| 編集 | Edit | 编辑 |
| 新規作成・新規 | New | 新建 |
| 追加 / 複製 / 削除 | Add / Duplicate / Delete | 添加 / 复制 / 删除 |
| 一括削除 / 一括有効化 / 一括無効化 | Bulk delete / Bulk enable / Bulk disable | 批量删除 / 批量启用 / 批量停用 |
| 閉じる / 戻る / 一覧へ | Close / Back / Back to list | 关闭 / 返回 / 返回列表 |
| リセット / 検索 / 選択 | Reset / Search / Select | 重置 / 搜索 / 选择 |
| 実行 / 発行 / 登録 / 更新 | Run / Issue / Register / Update | 执行 / 发行 / 登记 / 更新 |
| 解除 / 復元 | Release / Restore | 解除 / 恢复 |
| 印刷 / ダウンロード / アップロード | Print / Download / Upload | 打印 / 下载 / 上传 |
| エクスポート / 取込 | Export / Import | 导出 / 导入 |
| 上へ / 下へ | Move up / Move down | 上移 / 下移 |
| 行を削除 / 明細を追加 | Remove row / Add line | 删除行 / 添加明细 |
| 公開する / 提出 | Publish / Submit | 发布 / 提交 |
| 再取込 / 今すぐスキャン / 接続テスト | Re-import / Scan now / Test connection | 重新导入 / 立即扫描 / 连接测试 |
| 拡大 / 縮小 | Zoom in / Zoom out | 放大 / 缩小 |
| 元のサイズに戻す | Reset zoom | 恢复原始大小 |

### 3.17 画面の部品・項目名

| ja | en | zh | 備考 |
|---|---|---|---|
| ダッシュボード / ホーム | Dashboard / Home | 仪表板 / 首页 | |
| アプリ / 操作コード | Apps / Operation code | 应用 / 操作代码 | |
| 操作メニュー | Actions | 操作菜单 | アイコンのみの「⋯」ボタンの aria-label |
| 〜の詳細を開く | Open details of 〜 | 打开〜的详情 | 履歴などの行を開く aria-label |
| お気に入り | Favorites | 收藏 | |
| 通知 / すべて既読 | Notifications / Mark all read | 通知 / 全部标记为已读 | |
| プロフィール | Profile | 个人资料 | |
| 通知設定 / ホーム画面設定 / 表示設定 | Notification settings / Home layout / Display settings | 通知设置 / 首页设置 / 显示设置 | |
| 言語 | Language | 语言 | |
| 概要 / 関連 / 詳細 / 一覧 | Overview / Related / Details / List | 概要 / 关联 / 详情 / 列表 | タブ・見出し |
| 基本情報 | Basic information | 基本信息 | フォーム節 |
| 名称 | Name | 名称 | |
| 多言語 | Translations | 多语言 | §2.10 のモーダルを開くボタン |
| フリガナ・よみがな | Kana | 假名读音 | |
| コード / 説明 / 表示名 / 表示順 | Code / Description / Display name / Sort order | 编号 / 说明 / 显示名称 / 显示顺序 | |
| 種別・区分 / 状態 | Type / Status | 类别 / 状态 | |
| 作成者 / 作成日時 / 更新日 | Created by / Created / Updated | 创建人 / 创建时间 / 更新日 | |
| 対象 / 条件 / 既定値 | Target / Condition / Default | 对象 / 条件 / 默认值 | |
| 必須 / 任意 / 未設定 / なし | Required / Optional / Not set / None | 必填 / 可选 / 未设置 / 无 | |
| 該当なし | No results | 无匹配结果 | |
| 読み込み中 / 検索中… | Loading / Searching… | 加载中 / 搜索中… | |
| 日付を選択 / すべて | Pick a date / All | 选择日期 / 全部 | |
| 文字の大きさ / 文字を太くする | Text size / Bold text | 文字大小 / 加粗文字 | 表示設定（本人のみ・Web だけ） |
| 最小 / 小 / 標準 / 大 / 最大 | Smallest / Small / Default / Large / Largest | 最小 / 小 / 标准 / 大 / 最大 | 文字の大きさの 5 段。真ん中が従来の大きさ |
| プレビュー | Preview | 预览 | 保存前の見え方（表示設定） |
| 配色 | Color scheme | 配色 | 表示設定（本人のみ・Web だけ）。印刷用の画面と PDF は常にライト |
| ライト / ダーク | Light / Dark | 浅色 / 深色 | 配色の選択肢 |
| 端末の設定に合わせる（配色） | Use system setting | 跟随系统设置 | OS の prefers-color-scheme に従う（DB の値は `auto`） |
| まとめて送る | Digest | 合并发送 | 通知メール（CN11） |
| 送る間隔 / 猶予（分） | Send interval / Grace period (min) | 发送间隔 / 宽限（分钟） | 通知メール（CN11） |
| 1通の件数 / 最大件数 | Items per email / Max items | 每封件数 / 最多件数 | 通知メール（CN11） |
| 元に戻す | Reset to default | 恢复默认 | |
| 動画 | Video | 视频 | マニュアルに載せる業務の通し操作の録画（ManualVideo） |
| 手順（動画の区切り） | Steps | 步骤 | 動画の章 = 通し操作の 1 手順。字幕と同じ文。「チャプター」とは言わない |
| 〜 録画 | Recorded 〜 | 录制于 〜 | 動画の下に出す録画日 |
| 〜 へ移動（動画の位置） | Jump to 〜 | 跳转到 〜 | 手順の時刻ボタンの aria-label |

### 3.18 定型メッセージ

| ja | en | zh |
|---|---|---|
| 保存しました | Saved | 已保存 |
| 作成しました / 更新しました | Created / Updated | 已创建 / 已更新 |
| 削除しました / 追加しました | Deleted / Added | 已删除 / 已添加 |
| 有効化しました / 無効化しました | Enabled / Disabled | 已启用 / 已停用 |
| 保存に失敗しました / 削除に失敗しました | Could not save / Could not delete | 保存失败 / 删除失败 |
| エラー | Error | 错误 |
| この操作は取り消せません。 | This cannot be undone. | 此操作无法撤销。 |
| 〜を入力してください / 〜を選択してください | Enter 〜 / Select 〜 | 请输入〜 / 请选择〜 |
| 権限がありません | You do not have permission | 没有权限 |
| 見つかりませんでした | Not found | 未找到 |

### 3.19 数量・日付の見せ方

| 種別 | ja | en | zh |
|---|---|---|---|
| 日付 | 2026/06/04 | 2026/06/04 | 2026/06/04 |
| 日時 | 2026/06/04 14:30 | 2026/06/04 14:30 | 2026/06/04 14:30 |
| 金額 | ¥250,000 | ¥250,000 | ¥250,000 |
| 数量 | 50 本 | 50 pcs | 50 支 |
| 相対時刻 | 5分前 | 5 min ago | 5 分钟前 |

書式そのものは `INTL_LOCALES` と表示設定が決める（§2.9）。ここは語だけ。

### 3.20 価格試算・加工の専門語（SP11 / CP11）

| ja | en | zh |
|---|---|---|
| 材料原価 | Material cost | 材料成本 |
| 原価 / 原価に数える | Cost / Count as cost | 成本 / 计入成本 |
| 原価合計 / 粗利 | Total cost / Gross margin | 成本合计 / 毛利 |
| 原価の扱い | Cost handling | 成本处理 |
| 原価に数えない / 原価と売価に数える / 原価のみに含める | Not a cost / Cost and price / Cost only | 不计入成本 / 计入成本和售价 / 仅计入成本 |
| 原価試算（価格試算の種別。原価合計だけを出す） | Cost estimate | 成本试算 |
| 売価試算（価格試算の種別。見積単価まで出す — 従来の価格試算） | Selling-price estimate | 售价试算 |
| 売価試算を作成 | Create selling-price estimate | 创建售价试算 |
| 段加工費 / 段加工長 | Step machining cost / Step length | 阶梯加工费 / 阶梯加工长度 |
| 首下 | Neck length | 颈下长度 |
| 加工単価 | Machining rate | 加工单价 |
| 円筒加工費 / センタレス | Cylindrical grinding cost / Centerless | 圆筒加工费 / 无心磨 |
| コート代 / ラップ処理 | Coating cost / Lapping | 涂层费 / 研磨抛光 |
| LD加工 / LDチャージ | LD machining / LD charge | LD 加工 / LD 费用 |
| LD外径 / LD刃長 | LD outer dia. / LD flute length | LD 外径 / LD 刃长 |
| 先端のみ / 先端+外周 | Tip only / Tip + periphery | 仅前端 / 前端+外周 |
| 補正値 / 掛け率 | Correction factor / Rate | 修正系数 / 系数 |
| 基準数量 / ロット数 | Base quantity / Lots | 基准数量 / 批次数 |
| 参照価格 | Reference price | 参考价格 |
| 最新単価 / 最高単価 / 平均 | Latest / Highest / Average | 最新 / 最高 / 平均 |
| 総型形状 | Form shape | 成型形状 |
| ストレート / テーパー | Straight / Taper | 直身 / 锥度 |
| 仕上げ / 粗 | Finish / Rough | 精加工 / 粗加工 |
| 検査成績書 | Inspection certificate | 检查成绩书 |

### 3.21 外部 API（XA11）

| ja | en | zh |
|---|---|---|
| 外部 API | External API | 外部 API |
| API クライアント | API client | API 客户端 |
| トークン | Token | 令牌 |
| トークンを発行 | Issue token | 签发令牌 |
| 失効 / 失効する | Revoke | 撤销 |
| 有効期限 | Expires | 有效期限 |
| 許可 IP 範囲 | Allowed IP ranges | 允许的 IP 范围 |
| 最終利用 | Last used | 最后使用 |
| 未使用 | Never used | 未使用 |
| このトークンは二度と表示されません | This token will not be shown again | 此令牌不会再次显示 |

### 3.22 外向き Webhook（XA11）

| ja | en | zh |
|---|---|---|
| Webhook | Webhook | Webhook |
| 外向き Webhook | Outbound webhooks | 出站 Webhook |
| 送信先 | Endpoint | 接收地址 |
| 送信先 URL | Endpoint URL | 接收地址 URL |
| 署名鍵 | Signing secret | 签名密钥 |
| 署名鍵を再発行 | Rotate signing secret | 重新签发签名密钥 |
| 配送 / 配送履歴 | Delivery / Deliveries | 发送 / 发送记录 |
| 再送 | Redeliver | 重发 |
| テスト送信 | Send test | 测试发送 |
| イベント | Event | 事件 |
| 合図（Webhook の本文） | Signal | 信号 |

---

## 4. 決定事項（2026-08-30）

| # | 決定 | 効く先 |
|---|---|---|
| 1 | 「注文請書」「注文明細」は**この語のまま**使う（改称しない） | UI・マニュアル・仕様。`_specs/design.md` §17.1 の「未確認」注記は削除済み |
| 2 | 「試算」→ **「価格試算」**（CP11 は「価格試算設定」） | `app-list.ts` / 画面ラベル / マニュアル。`estimates` テーブル・`EST-` は変えない |
| 3 | 拠点の en は **Site**（zh は据点）。Plant / 工厂 は使わない | 全画面。`plants` テーブル名は変えない |
| 4 | 請求書の zh は **请款单**（发票 は税務証憑なので使わない） | 帳票・画面 |
| 5 | 材種の zh は **材料类别** | 画面 |
| 6 | 「承認待ち」は廃し **「承認依頼中」に統一** | `StatusBadge.tsx` の WorkOrder / ApprovalRequest |
| 7 | 「作成中」は廃し **「下書き」に統一** | `enum-labels.ts` の `PURCHASE_STATUS_LABEL` |
| 8 | 工程と工程ステップは 1 語（**工程 / Step / 工序**） | 全画面 |
| 9 | 実施場所は **社内 / 外注** の 2 語だけ。「社内のみ」「社内・外注」はその組み立て | `PROCESS_EXECUTION_LABEL` |
| 10 | **見積書・納品書・請求書は受取先の言語で出す**（未設定なら既定言語 ja）。閲覧者の設定では変わらない | PDF テンプレート / 取引先マスタに言語設定が要る |
| 11 | **DB の多言語データは可変キー JSON + モーダル編集**（§2.10）。言語ごとの入力欄を並べない。**実装済み**（2026-08-30）— `components/ui/shells.tsx` の `LocalizedTextInput`（ja 欄 + 「多言語」ボタン → `LOCALES` を見て組み立てるモーダル）。適用済み: 製品 / 素材 / 材種 / 工程マスタ / 検査表テンプレート / 不良種類 / 承認グループ / 拠点（住所も） / 取引先（住所も）。未適用（従来どおり言語ごとの入力欄）: 作業場所・保管場所・承認フロー（ステップ名・条件ルール名）・地域・キオスク端末名 — 各々 `@mantine/form` を使わない独自の簡易編集 UI のため後日対応 | 全マスタ画面 / `_specs/tables.md` の `{ ja, en }` 規約 |
| 12 | マスタ名称など**ハードコードでない語は本書の対象外** | §1 |
| 13 | 「キオスク」は **共有端末 / Shared device / 共用终端**（en は §2.2 の sentence case により `device` は小文字） | KD14・画面文言（`nextjs-kiosk` のパス名は変えない） |
| 14 | **設計図（WD21）と設計依頼（WD11）は別のもの**。設計図＝図面そのものの台帳、設計依頼書＝「作ってほしい」という起票。en はどちらの ja 語（図面 / 設計図）も **Drawing** で、Blueprint は使わない（同じ物に英語が 2 語できるため） | `app-list.ts` / 権限ラベル / マニュアル |
| 15 | **決定 2（試算 → 価格試算）が効くのは「もの」を指す名詞だけ。** 動詞や複合語の中まで機械的に置き換えない — 2026-08-30 の一括置換が実際に `複製して再価格試算`・`単価を価格試算する` を作った（`再試算`・`試算する` の中の 2 文字まで置換された）。動詞側は素直な日本語にする: **複製して作り直す**（メニュー / 名前の接尾は `（作り直し）`）、**単価を算出する**（スイムレーン図）。en / zh は壊れていないので触らない（`Duplicate and re-estimate` / `复制并重新试算` のまま） | `messages/ja.json` / マニュアル 3 言語 / `tools/swimlane/diagrams/` |
| 16 | **GT11 は「未処理一覧 / Pending list / 未处理列表」**（旧「承認・予定」）。並ぶのは承認だけではない — 作業予定・未回答のフォーム・文書のコメント・特権アクセスの決裁待ちも同じ画面に出るので、「自分がまだ処理していないもの」という 1 語にした。`未処理` は WO31 未処理指示書 / DO31 未処理出荷書 と同じ語（en `Pending` / zh `未处理`）| `app-list.ts` / `operation-codes.ts` / `messages/*.json` / マニュアル 3 言語 |
| 17 | **税区分はマスタ（CT11 税区分 / Tax categories / 税种）に一本化**し、製品と顧客の双方がそれを参照する。**顧客の課税区分が優先**で、顧客が未設定（null）のときだけ製品の区分が効く — その状態を画面では「**製品に従う / Follow the product / 按产品**」と呼ぶ。enum `TAX_TYPE` は `tax_categories.code` の値としてだけ残す（訳語 課税 / 非課税 / 軽減税率 は §3.4 のまま変えない）。率は DB 行で適用開始日を持ち、**引くときの基準日は注文日** | `app-list.ts` / 製品・取引先マスタ / 請求書・見積書の税表示 |

| 18 | **入出庫伝票 = Stock movement / 出入库单**、**棚卸 = Stocktaking / 盘点**。既にある 在庫移動（Stock transfer / 库存调拨）と 棚卸調整（Adjustment / 盘点调整）とは**別の語**として扱う — 前者は「保管場所・拠点の間で動かす操作」、入出庫伝票は「在庫が動いた出来事の記録そのもの」で、en で Stock transfer を使い回すと 2 つが同じものに見える | `app-list.ts` / IM11・IC11 の画面 / `enum.INVENTORY_MOVEMENT_CAUSE_LABEL` |
| 20 | **製品と素材は 1 つのマスタ（品目 / Item / 品目）に統合した**（`app.items`、2026-09-20）。画面の語としては **製品・素材も残る** — MP11 製品 / MM11 素材 は「品目のうち製品だけ / 素材だけ」を編集する入口で、利用者にとっては従来どおりの 2 つのマスタに見える。**品目**を使うのは両方が混ざる場所だけ（在庫・入出庫伝票・棚卸・手動入出庫・照合エラー）。zh は **品目** をそのまま使う（物料 は当てない — 素材だけを指すと読めてしまうため） | `app-list.ts` / 在庫まわりの全画面 / `inventoryNote.*` |
| 19 | **会計ソフトは TKC FX4クラウド**（旧 弥生会計 Next）。ただし**画面には製品名を出さない** — ボタンも履歴も列も「会計連携CSV / Accounting CSV / 会计对接 CSV」「会計連携日時」で統一し、製品名は仕様書とマニュアル本文にだけ書く。理由は 2 つ: 会計ソフトが替わるたびに 3 言語の文言と DB 列名を直す作業が再発すること、および zh に「FX4クラウド」の定訳が無く、弥生のときは「弥生会计」という造語を当てていたこと。仕訳の勘定科目は**マスタの列**（`tax_categories` / `bp_customer_attrs`）から引き、空なら `system_settings` の `accounting.*` の既定に落ちる。列レイアウトと文字コードは XC11 で可変 | `app-list.ts` / `messages/*.json` / `lib/accounting-export-core.ts` / CT11・MB11 / マニュアル 3 言語 |
| 21 | **再研磨の値段は「再研磨品目」（MP21 / Regrind items / 再研磨服务）が持つ** — 研ぎ直しという**役務**そのものを 1 つの品目にして、そこに値段を付ける。注文明細は品目を 2 つ指し、売り物は再研磨品目、**研ぎ直す工具 / Tool to regrind / 要研磨的刀具**は別の欄。工具（他社製品を含む製品）は**売り物にならない**ので値段も価格表も持たない。ただし**再研磨品目の価格表は任意で「対象工具」を持てる**（顧客 × 役務 × 工具。解決は 工具一致 → 工具なし → 標準価格）— 値段の持ち主はあくまで役務で、工具は条件にすぎない。zh を「再研磨品目」にしないのは、この行が表すのは品物ではなく役務だから |
| 22 | **製品の仕様（材種・直径・全長・製品種別と製品項目）は設計図の版が持つ**（`app.design_versions`、2026-09-25）。製品マスタ（MP11）では直せず、確定した版の値を読むだけ。版の状態は書類と同じ **下書き / 承認依頼中 / 確定 / 差し戻し**（新語を作らない）で、承認は承認設定（CA11）の「**設計図の版 / Drawing version / 图纸版本**」に段を組んだときだけ通る。ファイルの役割「図面データ」は **2D 原図 / 2D drawing / 2D 图纸** に改め、**3D 原図 / 3D model / 3D 模型** を足した。図面の表題欄の記載は **図面情報 / Title block / 图纸标题栏** — 材種（マスタの値）と図面の「材質」（書かれた文字）は別の語として扱う | `messages/*.json` の `production.designVersion.*` / `enum.DESIGN_FILE_ROLE_LABEL` / 設計図・製品のマニュアル 3 言語 |
| 23 | **書類の発行元は「自社法人」（OC11 / Own companies / 本公司法人）が持つ**（2026-11-26）。CKK と TSP のように同じグループの別法人が書類を出すため。**拠点が 1 つの法人に属し、書類の法人は拠点から決まる** — 書類ごとに法人を選ばせない。拠点の分からない書類は**既定の法人 / Default company / 默认法人**。zh を「自社」の字面（自社法人）にせず 本公司法人 にしているのは、自社 は中国語で通じないため。発行元 = Issuer / 开具方 | `lib/own-company-core.ts` / 見積書・納品書・請求書の PDF |
| 24 | **拠点を持たない書類（見積書・価格試算・価格表）は作成フォームの「発行会社 / Issuing company / 开具公司」で法人を決める**（2026-11-25、決定 23 の補足）。拠点から法人が決まらない書類だけの欄で、初期値は作成者の所属拠点の法人が 1 つならそれ、そうでなければ既定の法人。**所属拠点が 2 つ以上の法人にまたがる人にだけ出す**。作成後は変えられない。「発行元 / Issuer」は帳票に刷る側の語、「発行会社」は入力欄の語 — 同じ自社法人を指すが場面で使い分ける | `components/ui/IssuingCompanySelect.tsx` / `lib/doc-company-core.ts` |
| 25 | **操作コードは「英字 2 + 数字 2」（カテゴリ・ファミリー・アプリ番号・画面）に振り直し、マスタ / システムを 6 カテゴリ（マスタ・組織・業務設定・連携・共有端末・システム管理）に分けた**（2026-12）。合わせてアプリ名を整理した — 設計依頼書 → **設計依頼**、作業場所一覧 → **工程一覧**（Step board / 工序看板。マスタの「作業場所」と紛れるため。`工程リスト` = Step list とは別の語）、在庫管理 → **在庫台帳**（カテゴリ名「在庫」と同じ名前にしない）、在庫一覧 → **保管場所別在庫**（在庫台帳のタブ）、採番構成 → **素材コード構成**、料金マスタ → **料金項目**、価格試算計算 → **価格試算設定**、〜管理（ユーザー / アプリ / ファイル / リンク / 端末 / QRカード）は〜管理を外す。製品項目 + 製品種別 = **製品設定**、操作履歴 + ログイン履歴 = **履歴** は 1 枚のカードにまとめ、元の名前はタブ名として残る。カテゴリ「ドキュメント」は **ヘルプ**（社内文書も「文書」のため）、出荷の en は **Delivery**（書類が Delivery order / note のため。生産の en は Production のまま — Work orders にするとアプリ名と同じになる）。書類そのものの名前（PDF の題・承認の対象としての「設計依頼」など）と DB のテーブル名は変えていない | `lib/app-list.ts` / `_specs/operation-code.md` / `messages/*.json` |
| 26 | **共有端末の 2 つの番号は「アプリ設定コード」「端末解除コード」と呼ぶ**（2026-12-09）。旧「端末設定コード」（左下 5 タップ・端末 1 台ずつ・アプリの設定画面を開く）→ **アプリ設定コード / App settings code / 应用设置代码**、旧「メンテナンス（退出）PIN」（右上 5 タップ・全端末共通・毎日 4:00 更新・Android の設定を開く）→ **端末解除コード / Device unlock code / 终端解锁代码**。「PIN」はカードでログインするときの個人の暗証番号（QR + PIN）にだけ使い、端末の番号には使わない — 同じ語が 2 つの別の番号を指していて、現場で取り違えられたため。DB・API・コードの識別子（`kiosk.unlock_pin`、`settings_code` など）は変えない | KD11・共有端末アプリ・Android ラッパーのダイアログ・マニュアル 3 言語 |

## 5. 未決

**「キャンセル」が動詞と状態で同語。** ボタンの「キャンセル」（操作をやめる）と、
書類の状態「キャンセル」（取り消し済み）。en は `Cancel` / `Cancelled` で割れるが、
zh は `取消` / `已取消` で字面が近い。§3.16 は暫定で**書類の取り消し操作を「作废单据」**
にしてある。これで良いか確認したい。

## 6. 次の作業（確定後）

1. **ja の統一を先に入れる**（決定 2・6・7・8・9・13）— 多言語化と混ぜると差分が読めない。`StatusBadge.tsx` / `enum-labels.ts` / `app-list.ts` の 3 ファイルでほぼ済む。
2. 1 箇所で効くものからカタログ化 — `StatusBadge.tsx` / `enum-labels.ts` / `app-list.ts` / `audit.ts`。
3. 画面はカテゴリ単位で移す（販売 → 購買 → 生産 …）。未移行の画面は日本語直書きのまま動く。
4. ~~決定 11 の実装~~ — 済（`LocalizedTextInput` + 13 マスタ: 9 マスタ + 作業場所・保管場所・承認フロー（既定フロー / 条件付きルール / GF11 フォームの個別フロー）・地域・キオスク端末名）。残るのは `work_location.types`（`system_settings` の JSON リストで DB の `Json` 列ではないため同じ部品に載せられない）だけ。`_specs/tables.md` の `{ ja, en }` 規約説明を可変キーに触れるよう更新することも未着手。
5. ~~決定 10 の実装~~ — 済（見積書・納品書・請求書の PDF、`business_partners.document_locale` + `lib/pdf-labels.ts`）。残るのは `lib/enum-labels.ts` の ja 専用ドロップダウン（税区分・単位・国など）— 123 箇所の呼び出し元を書き換える規模の作業で、他画面同様「触ったときに直す」の対象として意図的に先送り。ログイン履歴（ZL14）の Web/共有端末 フィルタは next-intl 化 済（`loginHistory` 名前空間）。
