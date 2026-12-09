/**
 * manifest.ts — スクリーンショットの単一の真実源。
 *
 * 各エントリが 1 枚の PNG（<id>.png）になる。PNG は git に入れない — 撮影アプリ
 * （coolify/apps/manual-screenshots）がホストの置き場に書き、nextjs-web が
 * /manual-media/shots/<id>.png で配る。本文は従来どおり
 * `./assets/screenshots/<id>.png` と書く（ビルド時に URL へ置き換わる）。
 * マニュアル側は frontmatter `screenshots: [<id>]` + 本文の相対画像参照で使う
 * （両者は scripts/lint-screenshots.ts が manifest と突き合わせて検証する）。
 *
 * 決定性の注意:
 *  - 「今日」が見える画面（日付ピッカー既定値・当月見出し等）は clip で外すか
 *    mask に入れる。シード由来の固定日付データは問題ない。
 *  - 撮り直しの diff 判定は docs:verify（pixelmatch, 閾値 0.1%）。
 *
 * ロケール（en/zh 撮影）の注意:
 *  - `steps` の `getByText`/`getByRole({ name })` は既定で**日本語の直書き**。
 *    それは ja 撮影（既定ロケール）が壊れないための出発点であって、en/zh でも
 *    通る保証ではない — アプリの UI 文言は `messages/{ja,en,zh}.json` の
 *    `t("ns.key")` から出るので、en/zh では別の文字列が描画される。
 *  - **UI の文言**（ボタン・見出し・タブ名など）を探すセレクタは
 *    `text(currentLocale(), "ns.key")` に置き換えること — キーは
 *    `messages/ja.json` を正として、実際にそのボタン・見出しが束縛している
 *    `t("...")` 呼び出しをアプリのソースで確認してから書く（同じ日本語文字列が
 *    複数のキーの下にあることがあるため、文字列からの自動逆引きは当てにしない）。
 *    `currentLocale()` は ja のときは今までと完全に同じ文字列を返すので、
 *    この書き換えは ja 撮影の挙動を変えない。
 *  - **DB のデータ**（取引先名・製品名・工程名・書類番号などの demo シード値）は
 *    `_specs/i18n-glossary.md` §1 のとおり翻訳対象外 — ロケールを変えても
 *    同じ文字列のまま描画されるので、直書きのままでよい。
 *  - 直していないエントリは en/zh 撮影では失敗しうる（README・
 *    scripts/orchestrate.ts の既知の制約）。
 *
 * 書類番号の注意（番号は DB が振る）:
 *  - シードは書類に旧番号（legacy_number）を付けて入れる。DB は INSERT 時に新しい番号
 *    （`QOT-2026-00001` — 自社法人 × 会計年度の連番。**流した順で決まる**）を振り、
 *    シードが書いた `QOT-202607-00001` は旧番号（legacy_number）として残る。
 *  - `path` は**旧番号の URL のまま**でよい（`/sales/quotes/QOT-202607-00001`）。
 *    詳細ページが旧番号から書類を引いて、正規の URL（`/sales/quotes/CKK~QOT-2026-00001`）
 *    へ送る。旧番号はシードが書いた固定の値なので、流す順が変わっても
 *    同じ書類を指す — 新しい番号を決め打ちしないこと。
 *  - **画面に出るのは新しい番号**。`steps` で番号の文字を待つときは決め打ちせず、
 *    形で待つ（`anyDocNumber("QOT")` / `ANY_ORDER_LINE_NUMBER` — doc-number.ts）。
 */

import type { Page } from "@playwright/test";
import { ANY_ORDER_LINE_NUMBER, anyDocNumber } from "./doc-number";
import { currentLocale, text } from "./i18n-text";

/**
 * 強調（赤枠）対象。CSS セレクタ文字列 / getByRole 相当の role 指定 /
 * getByText 相当の text 指定のいずれか。日本語ラベルのボタンは CSS では
 * 選べないため role 指定を推奨。読み取り専用の表示（ラベル等）は text 指定。
 * inDialog: 開いているモーダル内で解決する（確認モーダルの確定ボタンなど、
 * 背後のページに同名ボタンがある場合に使う）。
 */
export type HighlightTarget =
  | string
  | { role: string; name?: string | RegExp; exact?: boolean; inDialog?: boolean }
  | { text: string | RegExp; exact?: boolean };

export interface Shot {
  /** PNG ファイル名（拡張子なし）。マニュアルからの参照キー。 */
  id: string;
  /** この画像を使うマニュアルページ（lint の参照チェック対象、記録用）。 */
  docPage: string;
  /** 遷移先パス。 */
  path: string;
  /** ログアウト状態で撮る（storageState を使わない）。 */
  loggedOut?: boolean;
  /** "admin" = system 権限の管理者（demo1）で撮る（/settings/* 用）。既定は demo_shot。 */
  user?: "admin";
  /**
   * "dev" = **開発中の機能を開いたアプリ**（APP_ENV=dev の 2 本目・DEV_APP_URL）で撮る。
   * src/config/dev-features.json が dev に閉じている機能（取引先ポータル / API
   * クライアント / ディスプレイ）は、撮影の既定（APP_ENV=main = 本番の見た目）では
   * 404 か非表示になるため。開発環境バーは撮影側で消すので見た目は main と同じ。
   * orchestrate はこれを持つエントリを撮るときだけ 2 本目を起動する。
   * 本番に出たら（dev-features.json の environments に main が入ったら）外すこと。
   */
  env?: "dev";
  /** "kiosk" = 現場タブレットアプリ（別ポート・端末 cookie 付き・縦長画面）で撮る。 */
  app?: "kiosk";
  /** ページ到達後の操作（モーダルを開く・フォームに入力する等）。 */
  steps?: (page: Page) => Promise<void>;
  /**
   * PDF の URL（`/api/pdf/…`）— 指定時は `path` を開いて `steps` を済ませたあと、
   * **画面ではなくその PDF の 1 ページ目**を撮る（灰色の台に A4 を 1 枚）。
   * 画面に PDF の埋め込みプレビューを持たない帳票用。埋め込みプレビュー
   * （PDF タブ）は指定しなくても自動で 1 ページ目の画像に差し替わる
   * （screenshots.spec.ts rasterizePdfFrames — ヘッドレスは iframe の PDF を描かない）。
   */
  pdf?: string;
  /**
   * PDF の 1 ページ目の下端をこの割合（0〜1）だけ白で塗る。フッターに出力時刻が
   * 刷られる帳票（設計依頼書）を決定的に撮るため。
   */
  pdfMaskBottom?: number;
  /** CSS セレクタ — 指定時はその要素だけを撮る。 */
  clip?: string;
  /**
   * 表示領域ぶんだけを撮る（`false`）。**既定は全高（ページ全体）** —
   * 折り返しより下が切れた画像はマニュアルで説明できないため。いまこれを
   * 明示している撮影は無い。
   */
  fullPage?: boolean;
  /** 撮影時に塗りつぶす揮発領域（時計・相対時刻など）。 */
  mask?: string[];
  /**
   * steps 実行後・撮影直前に赤枠で強調する要素（各対象 .first() 一致）。
   * outline + box-shadow のみでレイアウトを動かさない（docs:verify 安全）。
   * clip と併用する場合は対象が clip 要素の内側にあること（枠のにじみは
   * clip 縁で切れる）。
   */
  highlight?: HighlightTarget[];
  /**
   * 撮影対象が nextjs-web ではない（Metabase 等の別アプリ）ことを示す。
   * 通常の docs:shots / docs:verify はこの id をスキップする — `path` は
   * 記録用（本物の URL）で、実際の撮影は scripts/metabase-demo-shots.sh が
   * 完全に別のローカル使い捨てスタックに対して行う。lint（manifest ↔ 本文 ↔
   * PNG の整合性）だけはこのエントリも対象にする。
   */
  external?: boolean;
}

/**
 * キオスク（現場タブレット）のログイン。
 * 画面の QR スキャナはカメラ必須で自動化できないため、同じ 2 段階
 * （カード照会 → PIN 照合）を API で実行してセッション cookie を得る。
 * cookie はブラウザコンテキストと共有される。
 */
async function kioskLogin(page: Page): Promise<void> {
  const access = await page.request.post("/api/qr/access", {
    data: { cardId: "SHT1234567890ABC" },
  });
  const { ticket } = (await access.json()) as { ticket: string };
  await page.request.post("/api/kiosk/pin", {
    data: { ticket, purpose: "PIN_VERIFY", pin: "4321" },
  });
}

export const shots: Shot[] = [
  {
    id: "login-01",
    docPage: "start",
    path: "/login",
    loggedOut: true,
    steps: async (page) => {
      await page
        .getByRole("button", { name: "開発用アカウントでログイン" })
        .click();
      // Collapse 展開後のフォームが出るまで待つ
      await page.getByLabel("ユーザー名").waitFor();
    },
  },
  {
    id: "home-01",
    docPage: "start",
    path: "/",
    steps: async (page) => {
      await page.getByText("お気に入り").or(page.getByText("販売")).first().waitFor();
    },
  },
  {
    id: "quote-list-01",
    docPage: "operations/sales/quote/user",
    path: "/sales/quotes",
  },
  // ── 販売: 価格試算（SP11）──────────────────────────────────────────────────────
  {
    id: "trial-estimate-list-01",
    docPage: "operations/sales/trial-estimate/user",
    path: "/sales/trial-estimates",
    steps: async (page) => {
      await page.getByText(anyDocNumber("EST")).first().waitFor();
    },
  },
  {
    id: "trial-estimate-new-01",
    docPage: "operations/sales/trial-estimate/user",
    path: "/sales/trial-estimates/new",
    steps: async (page) => {
      // 材料構成（材種 × 直径 × 黒皮/研磨）を選ぶと参照単価が自動セットされる
      await page.getByRole("combobox", { name: "材種" }).click();
      await page.getByRole("option", { name: /^B01A0001/ }).click();
      await page.getByRole("combobox", { name: "直径" }).click();
      await page.getByRole("option", { name: "φ6", exact: true }).click();
      await page.getByRole("combobox", { name: "黒皮/研磨" }).click();
      await page.getByRole("option", { name: "研磨", exact: true }).click();
      await page.getByRole("textbox", { name: /^最大径/ }).fill("6");
      await page.getByRole("textbox", { name: /^全長/ }).fill("60");
      // 参照単価の自動取得（サーバーアクション）が反映されるまで待つ
      // （購買デモシードの仕入実績から「参照価格 <日付>」バッジが付く）
      await page.getByText(/参照価格/).first().waitFor();
    },
  },
  {
    id: "trial-estimate-detail-01",
    docPage: "operations/sales/trial-estimate/user",
    path: "/sales/trial-estimates/EST-202607-00001",
    steps: async (page) => {
      await page.getByText("価格表で使用済み").first().waitFor();
    },
  },
  // ── 販売: 価格表（SP21）────────────────────────────────────────────────────
  {
    id: "price-list-list-01",
    docPage: "operations/sales/price-list/user",
    path: "/sales/price-lists",
    steps: async (page) => {
      await page.getByText("デモ商事株式会社").first().waitFor();
    },
  },
  {
    id: "price-list-detail-01",
    docPage: "operations/sales/price-list/user",
    path: "/sales/price-lists/PRC-202607-00001",
    steps: async (page) => {
      await page.getByText(anyDocNumber("EST")).first().waitFor();
    },
  },
  {
    id: "price-list-discounts-01",
    docPage: "operations/sales/price-list/user",
    path: "/sales/price-lists/PRC-202607-00001?tab=discounts",
    steps: async (page) => {
      await page.getByText("夏季キャンペーン").first().waitFor();
    },
  },
  {
    id: "price-list-edit-01",
    docPage: "operations/sales/price-list/user",
    path: "/sales/price-lists/PRC-202607-00001/edit",
    steps: async (page) => {
      await page.getByText("注文種別: 本番").first().waitFor();
    },
  },
  // ── 販売: 見積書（SQ11）────────────────────────────────────────────────────
  {
    id: "quote-detail-01",
    docPage: "operations/sales/quote/user",
    path: "/sales/quotes/QOT-202607-00001",
    steps: async (page) => {
      await page.getByText("50〜99本").first().waitFor();
    },
  },
  {
    // 顧客 + 明細 1 行を入力した状態の新規フォーム（単価が自動で入る様子）
    id: "quote-new-01",
    docPage: "operations/sales/quote/user",
    path: "/sales/quotes/new",
    steps: async (page) => {
      await page.getByRole("combobox", { name: "顧客" }).click();
      await page.getByRole("option", { name: /デモ商事/ }).first().click();
      await page.getByRole("combobox", { name: "製品" }).first().click();
      await page.getByRole("option").first().click();
      // 価格表から単価が解決されて金額が表示されるまで待つ
      await page.getByText("合計（税込）").first().waitFor();
    },
  },
  {
    // 発行モーダル（下書きの QOT-202607-00002 でのみ発行できる）
    id: "quote-issue-01",
    docPage: "operations/sales/quote/user",
    path: "/sales/quotes/QOT-202607-00002",
    steps: async (page) => {
      await page.getByRole("button", { name: "操作メニュー" }).first().click();
      await page.getByRole("menuitem", { name: "発行" }).click();
      await page.getByText("見積書の発行").first().waitFor();
    },
  },
  {
    id: "quote-pdf-01",
    docPage: "operations/sales/quote/user",
    path: "/sales/quotes/QOT-202607-00001?tab=pdf",
    steps: async (page) => {
      await page.getByRole("tab", { name: "PDF" }).waitFor();
    },
  },
  // ── 販売: 注文請書（SO11）──────────────────────────────────────────────────
  {
    id: "order-acceptance-list-01",
    docPage: "operations/sales/order-acceptance/user",
    path: "/sales/order-acceptances",
    steps: async (page) => {
      await page.getByText(anyDocNumber("ORD")).first().waitFor();
    },
  },
  {
    id: "order-acceptance-detail-01",
    docPage: "operations/sales/order-acceptance/user",
    path: "/sales/order-acceptances/ORD-202607-00001",
    steps: async (page) => {
      await page.getByText("価格差異").first().waitFor();
    },
  },
  {
    id: "order-acceptance-detail-02",
    docPage: "operations/sales/order-acceptance/user",
    path: "/sales/order-acceptances/ORD-202607-00002",
    steps: async (page) => {
      // 「伝票展開」→「確定」に改称。
      await page.getByRole("button", { name: "確定" }).first().waitFor();
    },
  },
  // ── 販売: 設計依頼（WD11）────────────────────────────────────────────────
  {
    id: "design-request-list-01",
    docPage: "operations/production/design-request/user",
    path: "/production/design-requests",
    steps: async (page) => {
      await page.getByText(anyDocNumber("DSG")).first().waitFor();
    },
  },
  {
    id: "design-request-new-01",
    docPage: "operations/production/design-request/user",
    path: "/production/design-requests/new",
    steps: async (page) => {
      await page.getByText("トリガー").first().waitFor();
    },
  },
  {
    id: "design-request-files-01",
    docPage: "operations/production/design-request/user",
    path: "/production/design-requests/DSG-202607-00002?tab=files",
    steps: async (page) => {
      await page.getByText("設計図面_PRD-202607-0001_v2.pdf").first().waitFor();
    },
    // サムネイルは SeaweedFS の実体を読むが、撮影スタックにストレージは無い
    // ので必ず "Not found" になる。中身は本筋ではないので塗りつぶす。
    mask: ['[title$="を拡大"]'],
  },
  // ── 販売: 初心者向けマニュアル用の追加撮影 ────────────────────────────────
  {
    // 価格試算結果パネル（原価内訳〜見積単価）
    id: "trial-estimate-new-02",
    docPage: "operations/sales/trial-estimate/user",
    path: "/sales/trial-estimates/new",
    steps: async (page) => {
      await page.getByRole("combobox", { name: "材種" }).click();
      await page.getByRole("option", { name: /^B01A0001/ }).click();
      await page.getByRole("combobox", { name: "直径" }).click();
      await page.getByRole("option", { name: "φ6", exact: true }).click();
      await page.getByRole("combobox", { name: "黒皮/研磨" }).click();
      await page.getByRole("option", { name: "研磨", exact: true }).click();
      await page.getByRole("textbox", { name: /^最大径/ }).fill("6");
      await page.getByRole("textbox", { name: /^全長/ }).fill("60");
      await page.getByText(/参照価格/).first().waitFor();
      await page.getByText("価格試算結果").first().scrollIntoViewIfNeeded();
    },
  },
  {
    id: "trial-estimate-detail-02",
    docPage: "operations/sales/trial-estimate/user",
    path: "/sales/trial-estimates/EST-202607-00001?tab=history",
    steps: async (page) => {
      await page.getByText("素材価格推移").first().waitFor();
    },
  },
  {
    // 下書き価格試算の操作メニュー（確定 / 製品にリンク / 複製して作り直す）
    id: "trial-estimate-detail-03",
    docPage: "operations/sales/trial-estimate/user",
    path: "/sales/trial-estimates/EST-202607-00003",
    steps: async (page) => {
      await page.getByRole("button", { name: "操作メニュー" }).first().click();
      await page.getByRole("menuitem", { name: "確定" }).first().waitFor();
    },
  },
  {
    id: "price-list-new-01",
    docPage: "operations/sales/price-list/user",
    path: "/sales/price-lists/new",
    steps: async (page) => {
      await page.getByText("注文種別: 本番").first().waitFor();
    },
  },
  {
    // 価格表から見積書を作るモーダル（送信はしない）
    id: "price-list-quote-01",
    docPage: "operations/sales/price-list/user",
    path: "/sales/price-lists/PRC-202607-00001",
    steps: async (page) => {
      await page.getByRole("button", { name: "操作メニュー" }).first().click();
      await page.getByRole("menuitem", { name: "見積書を作成" }).first().click();
      await page.getByText("値引き（自動適用）").first().waitFor();
    },
  },
  {
    id: "order-acceptance-new-01",
    docPage: "operations/sales/order-acceptance/user",
    path: "/sales/order-acceptances/new",
    steps: async (page) => {
      await page.getByText("明細 1").first().waitFor();
    },
  },
  {
    id: "order-acceptance-detail-03",
    docPage: "operations/sales/order-acceptance/user",
    path: "/sales/order-acceptances/ORD-202607-00003",
    steps: async (page) => {
      await page.getByText("承認依頼中").first().waitFor();
    },
  },
  {
    // 伝票展開の確認モーダル（展開はしない — 実行するとシードが変わる）
    id: "order-acceptance-deploy-01",
    docPage: "operations/sales/order-acceptance/user",
    path: "/sales/order-acceptances/ORD-202607-00002",
    steps: async (page) => {
      // 「伝票展開」→「確定」に改称（確認モーダルは「確定の確認」）。
      await page.getByRole("button", { name: "確定", exact: true }).click();
      await page.getByText("確定の確認").first().waitFor();
    },
  },
  {
    // 未着手の設計依頼（「着手」ボタンが出ている）
    id: "design-request-detail-01",
    docPage: "operations/production/design-request/user",
    path: "/production/design-requests/DSG-202607-00003",
    steps: async (page) => {
      await page.getByRole("button", { name: "着手" }).first().waitFor();
    },
  },
  {
    // 進行中で成果物が登録済みの設計依頼（操作メニューに「完了」）。
    // **DSG-00001 ではない** — あちらは成果物ゼロなので「完了」は出ない
    // （設計図に版が 1 件以上ないと完了できない。design-request-detail-03 参照）。
    id: "design-request-detail-02",
    docPage: "operations/production/design-request/user",
    path: "/production/design-requests/DSG-202607-00006",
    steps: async (page) => {
      await page.getByRole("button", { name: "操作メニュー" }).first().click();
      await page.getByRole("menuitem", { name: "完了" }).first().waitFor();
    },
  },
  {
    // 進行中だが成果物が未登録 — 「図面を登録してください」の案内が出る状態。
    id: "design-request-detail-03",
    docPage: "operations/production/design-request/user",
    path: "/production/design-requests/DSG-202607-00001",
    steps: async (page) => {
      await page.getByText("図面を登録してください").first().waitFor();
    },
    highlight: [{ role: "link", name: "設計図に登録" }],
  },
  // ── 生産: 設計図（WD21）────────────────────────────────────────────────────
  {
    // 一覧 — 1 行 = 1 系列。汎用とデモ商事の 2 系列が並ぶ。
    id: "design-file-list-01",
    docPage: "operations/production/design-file/user",
    path: "/production/design-files",
    steps: async (page) => {
      await page.getByText("汎用").first().waitFor();
    },
  },
  {
    // 詳細 — 1 製品の全系列。製品 9001 は汎用 v2 とデモ商事 v1 を持つ。
    id: "design-file-detail-01",
    docPage: "operations/production/design-file/user",
    path: "/production/design-files/9001",
    steps: async (page) => {
      // ファイル名はボタン（押すと拡大表示）。文字ではなくボタンの名前で待つ。
      await page
        .getByRole("button", { name: "設計図面_デモ商事仕様_v1.pdf" })
        .first()
        .waitFor();
    },
    // サムネイルは SeaweedFS の実体を読むが、撮影スタックにストレージは無い
    // ので必ず "Not found" になる。中身は本筋ではないので塗りつぶす。
    mask: ['[title$="を拡大"]'],
  },
  {
    // 版の画面 — 加工プログラム（機械 = 作業場所・受け持つ工程）。デモ商事向けの
    // 系列 v1（指示書 #9001 が使う版）にシードで 3 本置いてある。
    id: "design-version-programs-01",
    docPage: "operations/production/design-file/user",
    path: "/production/design-files/versions/d9000000-0000-4000-8000-000000000003",
    steps: async (page) => {
      // 現行 v2 と、開いた「過去の版」の v1（使用済み）を一緒に写す。
      await page.getByText("O1202").first().waitFor();
      await page.getByRole("button", { name: /過去の版/ }).first().click();
      await page.getByText("O1201").first().waitFor();
    },
    mask: ['[title$="を拡大"]'],
  },
  {
    // 版の画面の系列メモ（製品の画面と同じ 1 件。版の画面からも書ける）。
    id: "design-version-series-memo-01",
    docPage: "operations/production/design-file/user",
    path: "/production/design-files/versions/d9000000-0000-4000-8000-000000000003",
    clip: "[data-series-memo]",
    steps: async (page) => {
      const panel = page.locator("[data-series-memo]");
      await panel.waitFor();
      // 固定フッターの下に隠れないよう、画面の真ん中へ寄せてから撮る。
      await panel.evaluate((el) => el.scrollIntoView({ block: "center" }));
    },
  },
  {
    // 工程実行画面の系列メモ（読むだけ — 指示書の顧客の系列のもの）。
    id: "work-order-step-series-memo-01",
    docPage: "operations/production/design-file/user",
    path: "/production/work-orders/9001/steps/dc011000-0000-4000-8000-000000000004",
    clip: "[data-series-memo]",
    steps: async (page) => {
      const panel = page.locator("[data-series-memo]");
      await panel.waitFor();
      await panel.evaluate((el) => el.scrollIntoView({ block: "center" }));
    },
  },
  {
    // 登録フォーム — 役割ごとのファイル枠（2D 原図 / 3D 原図 / プレビュー / 参考資料）。
    id: "design-file-new-01",
    docPage: "operations/production/design-file/user",
    path: "/production/design-files/new",
    steps: async (page) => {
      await page.getByText("2D 原図").first().waitFor();
    },
  },
  // ── 購買: 購買依頼（PR11）──────────────────────────────────────────────────
  {
    id: "purchase-request-list-01",
    docPage: "operations/purchasing/purchase-request/user",
    path: "/purchase/purchase-requests",
    steps: async (page) => {
      await page.getByText(anyDocNumber("PRQ")).first().waitFor();
    },
  },
  {
    id: "purchase-request-detail-01",
    docPage: "operations/purchasing/purchase-request/user",
    path: "/purchase/purchase-requests/PRQ-202607-00002",
    steps: async (page) => {
      await page.getByText("発注書へ変換").first().waitFor();
    },
  },
  // ── 購買: 素材発注書（PO11）────────────────────────────────────────────────
  {
    id: "purchase-order-list-01",
    docPage: "operations/purchasing/purchase-order/user",
    path: "/purchase/purchase-orders",
    steps: async (page) => {
      await page.getByText(anyDocNumber("PO")).first().waitFor();
    },
  },
  {
    id: "purchase-order-detail-01",
    docPage: "operations/purchasing/purchase-order/user",
    path: "/purchase/purchase-orders/PO-202607-00001",
    steps: async (page) => {
      await page.getByText("入荷完了").first().waitFor();
    },
  },
  // ── 購買: 素材入荷（PO21）──────────────────────────────────────────────────
  {
    id: "material-receipt-list-01",
    docPage: "operations/purchasing/material-receipt/user",
    path: "/purchase/material-receipts",
    steps: async (page) => {
      await page.getByText("直接調達").first().waitFor();
    },
  },
  {
    id: "material-receipt-detail-01",
    docPage: "operations/purchasing/material-receipt/user",
    path: "/purchase/material-receipts/db300000-0000-4000-8000-000000000001",
    steps: async (page) => {
      await page
        .getByText(text(currentLocale(), "common.receivedDate"))
        .first()
        .waitFor();
    },
  },
  // ── 購買: 外注依頼（PS11）──────────────────────────────────────────────────
  {
    id: "outsource-order-list-01",
    docPage: "operations/purchasing/outsource-order/user",
    path: "/purchase/outsource-orders",
    steps: async (page) => {
      await page.getByText("デモ研磨工業").first().waitFor();
    },
  },
  // ── 購買: 初心者向けマニュアル用の追加撮影 ────────────────────────────────
  {
    id: "purchase-request-new-01",
    docPage: "operations/purchasing/purchase-request/user",
    path: "/purchase/purchase-requests/new",
    steps: async (page) => {
      await page.getByRole("button", { name: "明細を追加" }).first().waitFor();
    },
  },
  {
    // 承認依頼中（第一承認グループのみ操作可）の状態
    id: "purchase-request-detail-02",
    docPage: "operations/purchasing/purchase-request/user",
    path: "/purchase/purchase-requests/PRQ-202607-00001",
    steps: async (page) => {
      await page.getByText("承認依頼中").first().waitFor();
    },
  },
  {
    // 変換確認モーダル（確定はしない）
    id: "purchase-request-convert-01",
    docPage: "operations/purchasing/purchase-request/user",
    path: "/purchase/purchase-requests/PRQ-202607-00002",
    steps: async (page) => {
      await page
        .getByRole("button", { name: "発注書へ変換", exact: true })
        .click();
      await page.getByText("発注書へ変換の確認").first().waitFor();
    },
  },
  {
    id: "purchase-order-new-01",
    docPage: "operations/purchasing/purchase-order/user",
    path: "/purchase/purchase-orders/new",
    steps: async (page) => {
      await page
        .getByText(text(currentLocale(), "common.totalAmount"))
        .first()
        .waitFor();
    },
  },
  {
    // 下書き状態（「承認依頼」ボタンが出ている）
    id: "purchase-order-detail-02",
    docPage: "operations/purchasing/purchase-order/user",
    path: "/purchase/purchase-orders/PO-202607-00003",
    steps: async (page) => {
      await page.getByRole("button", { name: "承認依頼" }).first().waitFor();
    },
  },
  {
    // 入荷完了の確認モーダル（確定はしない）
    id: "purchase-order-complete-01",
    docPage: "operations/purchasing/purchase-order/user",
    path: "/purchase/purchase-orders/PO-202607-00001",
    steps: async (page) => {
      await page
        .getByRole("button", { name: "入荷完了", exact: true })
        .click();
      await page.getByText("入荷完了の確認").first().waitFor();
    },
  },
  {
    id: "purchase-order-attachments-01",
    docPage: "operations/purchasing/purchase-order/user",
    path: "/purchase/purchase-orders/PO-202607-00001?tab=attachments",
    steps: async (page) => {
      await page
        .getByText(text(currentLocale(), "common.supportingDocument"))
        .first()
        .waitFor();
    },
  },
  {
    id: "material-receipt-new-01",
    docPage: "operations/purchasing/material-receipt/user",
    path: "/purchase/material-receipts/new",
    steps: async (page) => {
      await page.getByText("証憑（任意）").first().waitFor();
    },
  },
  {
    // 直接調達（発注書なし）の入荷例
    id: "material-receipt-detail-02",
    docPage: "operations/purchasing/material-receipt/user",
    path: "/purchase/material-receipts/db300000-0000-4000-8000-000000000002",
    steps: async (page) => {
      await page.getByText("直接調達（発注書なし）").first().waitFor();
    },
  },
  {
    id: "outsource-order-list-02",
    docPage: "operations/purchasing/outsource-order/user",
    path: "/purchase/outsource-orders?status=PENDING",
    steps: async (page) => {
      await page.getByText("デモ研磨工業").first().waitFor();
    },
  },
  {
    // 指示書 9001（進行中）の外注バッジが付いた工程カード
    id: "outsource-order-work-order-01",
    docPage: "operations/purchasing/outsource-order/user",
    path: "/production/work-orders/9001",
    steps: async (page) => {
      // 工程名は SVG の <title>（非表示）にも入るため、見える見出しで待つ
      await page.getByRole("heading", { name: "工程ワークフロー" }).waitFor();
    },
  },
  {
    // 外注日程パネル（9001 は進行中なので入力欄が有効）
    id: "outsource-order-step-01",
    docPage: "operations/purchasing/outsource-order/user",
    path: "/production/work-orders/9001/steps/dc011000-0000-4000-8000-000000000003",
    steps: async (page) => {
      await page.getByText("外注日程").first().waitFor();
    },
  },
  // ── 生産: 指示書（WO11）────────────────────────────────────────────────────
  {
    id: "work-order-list-01",
    docPage: "operations/production/work-order/user",
    path: "/production/work-orders",
    steps: async (page) => {
      // 一覧に出るのは書類番号（WOR-…）。ロット番号（9002）は一覧には出ない。
      await page.getByText(anyDocNumber("WOR")).first().waitFor();
    },
  },
  {
    id: "work-order-detail-01",
    docPage: "operations/production/work-order/user",
    path: "/production/work-orders/9001",
    steps: async (page) => {
      await page
        .getByText(
          text(currentLocale(), "production.workOrderStepsPanel.workflow"),
        )
        .first()
        .waitFor();
    },
  },
  {
    id: "work-order-new-01",
    docPage: "operations/production/work-order/user",
    // プリセレクトのクエリは注文明細統合で ?salesOrder → ?orderLine に変わった。
    path: "/production/work-orders/new?orderLine=e0000000-0000-4000-8000-000000000002",
    steps: async (page) => {
      await page.getByText("工程").first().waitFor();
    },
  },
  // ── 生産: 承認管理（PD03）──────────────────────────────────────────────────
  {
    id: "approval-list-01",
    docPage: "operations/production/approval/user",
    // 旧 承認管理 (PD03 /production/approvals) は 未処理一覧 (GT11) へ移設され、
    // 旧パスは 308 リダイレクト。リダイレクト先を直に撮る（旧パスのままだと
    // 「9002」が無い画面で 60 秒待って落ちる）。
    path: "/general/tasks?tab=approvals",
    steps: async (page) => {
      await page.getByRole("tab", { name: /承認依頼中/ }).waitFor();
      // 対象番号の書式に依存しない待ち（列見出しは行があるときだけ出る）。
      await page.getByText("対象番号").first().waitFor();
    },
  },
  {
    id: "approval-panel-01",
    docPage: "operations/production/approval/user",
    path: "/production/work-orders/9002",
    steps: async (page) => {
      await page
        .getByText(text(currentLocale(), "ui.procedurePanel.title"))
        .first()
        .waitFor();
    },
  },
  // ── 生産: 初心者向けマニュアル用の追加撮影 ────────────────────────────────
  {
    // 指示書ページ側の承認カット。approval-panel-01 と URL・撮り方が同じ
    // （どちらも全高）なので中身は同一 — マニュアルの文脈が違うだけ。
    id: "work-order-approval-01",
    docPage: "operations/production/work-order/user",
    path: "/production/work-orders/9002",
    steps: async (page) => {
      await page
        .getByText(text(currentLocale(), "ui.procedurePanel.title"))
        .first()
        .waitFor();
    },
  },
  {
    id: "work-order-steps-01",
    docPage: "operations/production/work-order/user",
    path: "/production/work-orders/9001/steps",
    steps: async (page) => {
      await page.getByText("段加工").first().waitFor();
    },
  },
  {
    // 数量・不良の入力（不良行を 1 行出した状態）
    id: "work-order-step-quantity-01",
    docPage: "operations/production/work-order/user",
    path: "/production/work-orders/9001/steps/dc011000-0000-4000-8000-000000000004",
    steps: async (page) => {
      await page.getByText("数量・不良").first().waitFor();
      await page.getByRole("button", { name: "不良を追加" }).first().click();
      await page.getByRole("combobox", { name: "種別" }).first().waitFor();
    },
  },
  {
    // 作業計画 / 作業実績パネル — 作業場所列（計画・実績とも NC-01 が入った状態）
    id: "work-order-step-records-01",
    docPage: "operations/production/work-order/user",
    path: "/production/work-orders/9001/steps/dc011000-0000-4000-8000-000000000004",
    steps: async (page) => {
      const heading = page.getByRole("heading", { name: "作業実績" });
      await heading.waitFor();
      await heading.scrollIntoViewIfNeeded();
      await page.getByText("NC旋盤 1号機").first().waitFor();
    },
  },
  {
    // 差し戻しの確認モーダル（実行はしない）
    id: "approval-reject-01",
    docPage: "operations/production/approval/user",
    path: "/production/work-orders/9002",
    steps: async (page) => {
      await page.getByRole("button", { name: "差し戻し" }).first().click();
      await page.getByText("差し戻しの確認").first().waitFor();
    },
  },
  {
    id: "approval-detail-01",
    docPage: "operations/production/approval/user",
    path: "/production/approvals/9002",
    steps: async (page) => {
      await page
        .getByText(text(currentLocale(), "ui.procedurePanel.title"))
        .first()
        .waitFor();
    },
  },
  {
    // 製品在庫の詳細（在庫 55 / 予約 50 / 利用可能 5）
    id: "inventory-product-detail-01",
    docPage: "operations/production/product-inventory/user",
    path: "/inventory/products/dc050000-0000-4000-8000-000000000001",
    steps: async (page) => {
      await page.getByText(ANY_ORDER_LINE_NUMBER).first().waitFor();
    },
  },
  {
    // 在庫移動モーダル（保管場所が未割当の行から開く）
    id: "inventory-transfer-01",
    docPage: "operations/production/product-inventory/user",
    path: "/inventory",
    steps: async (page) => {
      await page.getByRole("button", { name: "移動" }).first().click();
      await page.getByText("在庫移動").first().waitFor();
    },
  },
  {
    id: "inventory-transactions-01",
    docPage: "operations/production/product-inventory/user",
    path: "/inventory/products/dc050000-0000-4000-8000-000000000001?tab=transactions",
    steps: async (page) => {
      await page.getByText("取引履歴").first().waitFor();
    },
  },
  {
    // 素材在庫の詳細（利用可能がマイナス + 入荷予定の ATP タイムライン）
    id: "inventory-material-detail-01",
    docPage: "operations/production/material-inventory/user",
    path: "/inventory/materials/dc051000-0000-4000-8000-000000000002",
    steps: async (page) => {
      await page.getByText(anyDocNumber("PO")).first().waitFor();
    },
  },
  {
    id: "inventory-material-transactions-01",
    docPage: "operations/production/material-inventory/user",
    path: "/inventory/materials/dc051000-0000-4000-8000-000000000002?tab=transactions",
    steps: async (page) => {
      await page.getByText("取引履歴").first().waitFor();
    },
  },
  // ── 生産: 在庫管理（IS11）──────────────────────────────────────────────────
  {
    id: "inventory-products-01",
    docPage: "operations/production/product-inventory/user",
    path: "/inventory",
    steps: async (page) => {
      await page.getByText("超硬エンドミル").first().waitFor();
    },
  },
  {
    id: "inventory-locations-01",
    docPage: "operations/production/product-inventory/user",
    path: "/inventory?tab=locations",
    steps: async (page) => {
      await page.getByText("資材倉庫A").filter({ visible: true }).first().waitFor();
    },
  },
  {
    id: "inventory-materials-01",
    docPage: "operations/production/material-inventory/user",
    path: "/inventory?tab=materials",
    steps: async (page) => {
      await page.getByText("B01A0001").first().waitFor();
    },
  },
  {
    id: "inventory-wip-01",
    docPage: "operations/production/material-inventory/user",
    // 進行中の指示書の工程別仕掛数 = 「工程内」タブ（旧「仕掛品」タブ。?tab=wip は
    // 在庫に置いた仕掛品のタブになった）。
    path: "/inventory?tab=in-process",
    steps: async (page) => {
      await page.getByText("9001").filter({ visible: true }).first().waitFor();
    },
  },
  // ── 出荷: 出荷書（DO11）────────────────────────────────────────────────────
  {
    id: "delivery-order-list-01",
    docPage: "operations/shipping/delivery-order/user",
    path: "/shipping/delivery-orders",
    steps: async (page) => {
      await page.getByText(anyDocNumber("DOR")).first().waitFor();
    },
  },
  {
    id: "delivery-order-detail-01",
    docPage: "operations/shipping/delivery-order/user",
    path: "/shipping/delivery-orders/DOR-202607-00001",
    steps: async (page) => {
      // タブ見出しは実際には「明細（{count}）」（common.lineItemsWithCount）。
      // getByText は既定で部分一致なので、変数を含まない基底の訳
      // （common.lineItems）で探せば en/zh でも "Line items (1)" /
      // "明细（1）" にちゃんと当たる。
      await page
        .getByText(text(currentLocale(), "common.lineItems"))
        .first()
        .waitFor();
    },
  },
  // ── 出荷: 納品書（DN11）────────────────────────────────────────────────────
  {
    id: "delivery-note-list-01",
    docPage: "operations/shipping/delivery-note/user",
    path: "/shipping/delivery-notes",
    steps: async (page) => {
      await page.getByText(anyDocNumber("DRN")).first().waitFor();
    },
  },
  {
    id: "delivery-note-detail-01",
    docPage: "operations/shipping/delivery-note/user",
    path: "/shipping/delivery-notes/DRN-202607-00001",
    steps: async (page) => {
      await page.getByText("納品方法").first().waitFor();
    },
  },
  // ── 請求: 請求書（BI11）────────────────────────────────────────────────────
  {
    id: "invoice-list-01",
    docPage: "operations/billing/invoice/user",
    path: "/billing/invoices",
    steps: async (page) => {
      await page.getByText(anyDocNumber("INV")).first().waitFor();
    },
  },
  {
    id: "invoice-detail-01",
    docPage: "operations/billing/invoice/user",
    path: "/billing/invoices/INV-202606-00001",
    steps: async (page) => {
      await page.getByText("支払期限").first().waitFor();
    },
  },
  // ── 請求: 締日処理（BC11）──────────────────────────────────────────────────
  {
    id: "billing-closing-list-01",
    docPage: "operations/billing/billing-closing/user",
    path: "/billing/closings",
    steps: async (page) => {
      await page.getByText("デモ商事株式会社").first().waitFor();
    },
  },
  {
    id: "billing-closing-detail-01",
    docPage: "operations/billing/billing-closing/user",
    path: "/billing/closings/dd000000-0000-4000-8000-000000000041",
    steps: async (page) => {
      await page.getByText("請求書を生成").first().waitFor();
    },
  },
  // ── 出荷・請求: 初心者向けマニュアル用の追加撮影 ──────────────────────────
  // 確認モーダルは「開くだけ」— 確定を押すとデータが変わり撮影が非決定になる。
  {
    id: "delivery-order-new-01",
    docPage: "operations/shipping/delivery-order/user",
    path: "/shipping/delivery-orders/new",
    steps: async (page) => {
      // 出荷元は「注文請書」ではなく「注文明細」を選ぶ形に変わった。
      await page.getByText("注文明細").first().waitFor();
    },
  },
  {
    id: "delivery-order-menu-01",
    docPage: "operations/shipping/delivery-order/user",
    path: "/shipping/delivery-orders/DOR-202607-00002",
    steps: async (page) => {
      await page.getByRole("button", { name: "操作メニュー" }).first().click();
      await page.getByRole("menuitem", { name: "出荷" }).first().waitFor();
    },
  },
  {
    id: "delivery-order-confirm-01",
    docPage: "operations/shipping/delivery-order/user",
    path: "/shipping/delivery-orders/DOR-202607-00003",
    steps: async (page) => {
      await page.getByRole("button", { name: "操作メニュー" }).first().click();
      await page.getByRole("menuitem", { name: "確定" }).first().click();
      await page.getByText("確定の確認").first().waitFor();
    },
  },
  {
    id: "delivery-order-delivery-notes-01",
    docPage: "operations/shipping/delivery-order/user",
    path: "/shipping/delivery-orders/DOR-202607-00001?tab=delivery-notes",
    steps: async (page) => {
      await page.getByText(anyDocNumber("DRN")).first().waitFor();
    },
  },
  {
    // 価格を載せない納品書（単価・金額の列が無い）— ユーザー直送の
    // 最終需要家宛の 1 通。納品書は出荷書の確定で自動でできるので、
    // 新規作成フォームの shot は無い（画面ごと廃止された）。
    id: "delivery-note-detail-noprice-01",
    docPage: "operations/shipping/delivery-note/user",
    path: "/shipping/delivery-notes/DRN-202607-00002",
    steps: async (page) => {
      await page.getByText("ユーザー直送").first().waitFor();
    },
  },
  {
    id: "invoice-items-01",
    docPage: "operations/billing/invoice/user",
    path: "/billing/invoices/INV-202606-00001",
    steps: async (page) => {
      await page.getByText(anyDocNumber("DOR")).first().waitFor();
    },
  },
  {
    id: "invoice-menu-01",
    docPage: "operations/billing/invoice/user",
    path: "/billing/invoices/INV-202606-00001",
    steps: async (page) => {
      await page.getByRole("button", { name: "操作メニュー" }).first().click();
      await page.getByRole("menuitem", { name: "会計連携CSV" }).first().waitFor();
    },
  },
  {
    id: "invoice-sent-01",
    docPage: "operations/billing/invoice/user",
    path: "/billing/invoices/INV-202606-00001",
    steps: async (page) => {
      await page.getByRole("button", { name: "操作メニュー" }).first().click();
      await page.getByRole("menuitem", { name: "送付済みにする" }).first().click();
      await page.getByText("送付の確認").first().waitFor();
    },
  },
  {
    // 年/月の既定値は実行日由来 — 揮発領域なので mask で塗りつぶす
    id: "billing-closing-run-01",
    docPage: "operations/billing/billing-closing/user",
    path: "/billing/closings",
    steps: async (page) => {
      await page.getByRole("button", { name: "締日処理を実行" }).first().click();
      await page.getByText("締日処理の実行").first().waitFor();
    },
    mask: ['[role="dialog"] [role="combobox"]'],
  },
  {
    id: "billing-closing-generate-01",
    docPage: "operations/billing/billing-closing/user",
    path: "/billing/closings/dd000000-0000-4000-8000-000000000041",
    steps: async (page) => {
      await page.getByRole("button", { name: "請求書を生成" }).first().click();
      await page.getByText("請求書生成の確認").first().waitFor();
    },
  },
  {
    id: "billing-closing-processed-01",
    docPage: "operations/billing/billing-closing/user",
    path: "/billing/closings/dd000000-0000-4000-8000-000000000042",
    steps: async (page) => {
      await page.getByText(anyDocNumber("INV")).first().waitFor();
    },
  },
  // 製品項目・製品種別（MP41/MP44）は system 権限 — 管理者で撮影
  {
    id: "product-items-01",
    docPage: "operations/masters/product-type/settings",
    path: "/master/product-items",
    user: "admin",
    steps: async (page) => {
      await page.getByText("表面処理").first().waitFor();
    },
  },
  {
    id: "product-item-edit-01",
    docPage: "operations/masters/product-type/settings",
    path: "/master/product-items/surfaceTreatment",
    user: "admin",
    steps: async (page) => {
      await page.getByText("選択肢").first().waitFor();
    },
  },
  {
    id: "product-type-edit-01",
    docPage: "operations/masters/product-type/settings",
    path: "/master/product-types/standard",
    user: "admin",
    steps: async (page) => {
      await page.getByText("割り当て項目").first().waitFor();
    },
  },
  {
    // 製品種別を選ぶと、その種別の項目が入力欄として出てくる様子。
    // 仕様（素材・製品種別・追加項目）は製品マスタから設計図の版へ移ったので、
    // 撮る画面は設計図の登録フォーム（id は本文の参照を変えないために据え置き）。
    id: "product-form-type-01",
    docPage: "operations/masters/product-type/settings",
    path: "/production/design-files/new",
    steps: async (page) => {
      await page.getByRole("combobox", { name: "製品種別" }).click();
      await page.getByRole("option", { name: "標準品" }).first().click();
      await page.getByText("追加項目").first().waitFor();
    },
  },
  // ── マスタ: 取引先（MB11）──────────────────────────────────────────────────
  // 顧客・最終需要家・外注企業を統合した 1 台帳（ロールで使い分ける）。
  {
    id: "master-bp-list-01",
    docPage: "operations/masters/business-partner/user",
    path: "/master/business-partners?q=%E3%83%87%E3%83%A2",
    steps: async (page) => {
      await page.getByText("デモ商事株式会社").first().waitFor();
    },
  },
  {
    id: "master-bp-branches-01",
    docPage: "operations/masters/business-partner/user",
    path: "/master/business-partners/d0000000-0000-4000-8000-000000000001?tab=branches",
    steps: async (page) => {
      await page.getByText("大阪支店").first().waitFor();
    },
  },
  // ── マスタ: 製品（MP11）────────────────────────────────────────────────────
  {
    id: "master-product-list-01",
    docPage: "operations/masters/product/user",
    path: "/master/products",
    steps: async (page) => {
      await page.getByText("超硬エンドミル").first().waitFor();
    },
  },
  {
    id: "master-product-routes-01",
    docPage: "operations/masters/product/user",
    path: "/master/products/9001?tab=routes",
    steps: async (page) => {
      await page.getByText("標準工程").first().waitFor();
    },
  },
  // ── マスタ: 材種（MM21）────────────────────────────────────────────────────
  {
    id: "master-material-type-list-01",
    docPage: "operations/masters/material-type/user",
    path: "/master/material-types?q=A02",
    steps: async (page) => {
      await page.getByText("A02A0001").first().waitFor();
    },
  },
  // ── マスタ: 素材（MM11）────────────────────────────────────────────────────
  {
    id: "master-material-list-01",
    docPage: "operations/masters/material/user",
    path: "/master/materials?q=A02A0001",
    steps: async (page) => {
      await page.getByText("A02A0001-A010-310").first().waitFor();
    },
  },
  // 仕入先・外注先ロールで絞り込んだ一覧と、その詳細（振込先・リードタイム）。
  {
    id: "master-bp-vendor-list-01",
    docPage: "operations/masters/business-partner/user",
    path: "/master/business-partners?q=%E3%83%87%E3%83%A2&role=VENDOR",
    steps: async (page) => {
      await page.getByText("デモ研磨工業").first().waitFor();
    },
  },
  {
    id: "master-bp-vendor-detail-01",
    docPage: "operations/masters/business-partner/user",
    path: "/master/business-partners/da000000-0000-4000-8000-000000000004",
    steps: async (page) => {
      await page
        .getByRole("heading", { name: "デモ研磨工業株式会社" })
        .waitFor();
    },
  },
  // ── マスタ: 工程マスタ（MR11）──────────────────────────────────────────────
  {
    id: "master-process-step-list-01",
    docPage: "operations/masters/process-step/user",
    path: "/master/process-steps",
    steps: async (page) => {
      await page.getByText("センタレス").first().waitFor();
    },
  },
  // ── マスタ: 検査表テンプレート（MQ11）──────────────────────────────────────
  {
    id: "master-inspection-template-list-01",
    docPage: "operations/masters/inspection-template/user",
    path: "/master/inspection-templates",
    steps: async (page) => {
      await page.getByText("DEMO-INS-01").first().waitFor();
    },
  },
  {
    id: "master-inspection-template-items-01",
    docPage: "operations/masters/inspection-template/user",
    path: "/master/inspection-templates/9102?tab=items",
    steps: async (page) => {
      await page.getByText("検査項目").first().waitFor();
    },
  },
  // ── マスタ: 不良種類（MQ21）────────────────────────────────────────────────
  // ── マスタ: 再研磨品目（MP21）────────────────────────────────────────────
  // **値段の表そのもの**を見せる 1 枚。条件（工具の種類 × 加工箇所 × 刃数 ×
  // サイズ帯）が並んで 1 行 1 金額になる、という読み方が画像で伝わるのが要点。
  {
    id: "master-regrind-item-list-01",
    docPage: "operations/masters/regrind-item/user",
    path: "/master/regrind-items",
    steps: async (page) => {
      // シード値（DB のデータ）なのでロケールを変えても同じ文字列。
      await page.getByText("超硬ヘリカルエンドミル").first().waitFor();
    },
  },
  {
    id: "master-defect-type-list-01",
    docPage: "operations/masters/defect-type/user",
    path: "/master/defect-types",
    steps: async (page) => {
      await page.getByText("キズ").first().waitFor();
    },
  },
  // ── マスタ: 承認設定（CA11）────────────────────────────────────────────────
  {
    id: "master-approval-setting-flow-01",
    docPage: "operations/configuration/approval-setting/user",
    path: "/config/approval-settings",
    steps: async (page) => {
      await page.getByText("注文請書").first().waitFor();
    },
  },
  {
    // 一覧は既定タブがフローになったので、グループのタブを直に開く
    id: "master-approval-setting-list-01",
    docPage: "operations/configuration/approval-setting/user",
    path: "/config/approval-settings?tab=groups",
    steps: async (page) => {
      // 同じ文字列がモバイル用の非表示ブロックにも居るので、可視のものを待つ
      // （first() だと隠れている方を掴んでタイムアウトする）。
      await page
        .getByText("第一承認グループ")
        .filter({ visible: true })
        .first()
        .waitFor();
    },
  },
  // ── マスタ: 拠点（OS11）────────────────────────────────────────────────────
  {
    id: "master-plant-list-01",
    docPage: "operations/organization/plant/user",
    path: "/org/plants",
    steps: async (page) => {
      await page.getByText("第二工場").first().waitFor();
    },
  },
  {
    id: "master-plant-regions-01",
    docPage: "operations/organization/plant/user",
    path: "/org/plants/regions",
    steps: async (page) => {
      await page.getByText("関東").first().waitFor();
    },
  },
  // ── マスタ: 素材コード構成（MM41）────────────────────────────────────────────────
  {
    id: "master-material-numbering-01",
    docPage: "operations/masters/material-numbering/user",
    path: "/master/material-numbering",
    steps: async (page) => {
      await page.getByText("メーカー").first().waitFor();
    },
  },
  // ── マスタ（取引先・製品素材系）: 初心者向けマニュアル用の追加撮影 ────────
  // 公開マニュアル用のため、一覧はデモ* レコードだけが写る URL / 検索を使う
  // （レガシー import には実在の取引先名が入っているため）。
  {
    id: "master-bp-new-01",
    docPage: "operations/masters/business-partner/user",
    path: "/master/business-partners/new",
    steps: async (page) => {
      await page.getByText("住所・連絡先").first().waitFor();
    },
  },
  {
    // ロール選択セクション（未選択の状態 — ここで役割を決める）
    id: "master-bp-roles-01",
    docPage: "operations/masters/business-partner/user",
    path: "/master/business-partners/new",
    steps: async (page) => {
      await page.getByText("ロール").first().scrollIntoViewIfNeeded();
      await page.getByText("見積書・注文請書・請求書の宛先").first().waitFor();
    },
  },
  {
    // 顧客ロールにチェックを入れると「顧客情報」セクションが出る
    id: "master-bp-new-customer-01",
    docPage: "operations/masters/business-partner/user",
    path: "/master/business-partners/new",
    steps: async (page) => {
      await page.getByRole("checkbox", { name: "顧客" }).first().check();
      await page.getByText("顧客情報").first().scrollIntoViewIfNeeded();
      await page.getByText("課税区分").first().waitFor();
    },
  },
  {
    // 仕入先・外注先ロールの入力（取引条件 + 振込先）
    id: "master-bp-new-vendor-01",
    docPage: "operations/masters/business-partner/user",
    path: "/master/business-partners/new",
    steps: async (page) => {
      await page
        .getByRole("checkbox", { name: "仕入先・外注先" })
        .first()
        .check();
      await page.getByText("振込先").first().scrollIntoViewIfNeeded();
      await page.getByText("振込先").first().waitFor();
    },
  },
  {
    id: "master-bp-detail-01",
    docPage: "operations/masters/business-partner/user",
    path: "/master/business-partners/d0000000-0000-4000-8000-000000000001",
    steps: async (page) => {
      await page.getByText("デモ商事株式会社").first().waitFor();
    },
  },
  {
    id: "master-bp-branch-new-01",
    docPage: "operations/masters/business-partner/user",
    path: "/master/business-partners/d0000000-0000-4000-8000-000000000001/branches/new",
    steps: async (page) => {
      await page
        .getByText(text(currentLocale(), "common.contactName"))
        .first()
        .waitFor();
    },
  },
  {
    // 無効化の確認モーダル（実行はしない）
    id: "master-bp-deactivate-01",
    docPage: "operations/masters/business-partner/user",
    path: "/master/business-partners/da000000-0000-4000-8000-000000000005",
    steps: async (page) => {
      await page.getByRole("button", { name: "操作メニュー" }).first().click();
      await page.getByRole("menuitem", { name: "無効化" }).first().click();
      await page.getByText("取引先の無効化").first().waitFor();
    },
  },
  {
    id: "master-product-new-01",
    docPage: "operations/masters/product/user",
    path: "/master/products/new",
    steps: async (page) => {
      // 素材仕様は設計図の版へ移った。製品フォームに残るのは基本情報とキーワード。
      await page.getByRole("heading", { name: "基本情報" }).first().waitFor();
    },
  },
  {
    id: "master-product-detail-01",
    docPage: "operations/masters/product/user",
    path: "/master/products/9001",
    steps: async (page) => {
      await page.getByText("超硬エンドミル").first().waitFor();
    },
  },
  {
    id: "master-product-route-new-01",
    docPage: "operations/masters/product/user",
    path: "/master/products/9001/routes/new",
    steps: async (page) => {
      await page.getByText("工程選択").first().waitFor();
    },
  },
  {
    // メーカー・材種・形状を選ぶと材種コードが自動で組み上がる様子
    id: "master-material-type-new-01",
    docPage: "operations/masters/material-type/user",
    path: "/master/material-types/new",
    steps: async (page) => {
      await page.getByRole("combobox", { name: "メーカー" }).first().click();
      await page.getByRole("option", { name: /^A/ }).first().click();
      await page.getByRole("combobox", { name: "メーカー材種" }).click();
      await page.getByRole("option").first().click();
      await page.getByRole("combobox", { name: "形状" }).click();
      await page.getByRole("option", { name: /通常/ }).first().click();
      await page.getByText(/材種コード/).first().waitFor();
    },
  },
  {
    // id は serial のため検索 → 行クリックで開く
    id: "master-material-type-detail-01",
    docPage: "operations/masters/material-type/user",
    path: "/master/material-types?q=A02A0001",
    steps: async (page) => {
      await page.getByText("A02A0001").first().click();
      await page.getByText("材種コード").first().waitFor();
      await page.waitForLoadState("networkidle");
    },
  },
  {
    id: "master-material-type-prices-01",
    docPage: "operations/masters/material-type/user",
    path: "/master/material-types?q=A02A0001",
    steps: async (page) => {
      await page.getByText("A02A0001").first().click();
      await page.getByRole("tab", { name: "既定単価" }).first().click();
      await page.getByText("直径").first().waitFor();
    },
  },
  {
    // 材種の詳細検索モーダル（欄の左の虫めがね）
    id: "master-material-search-01",
    docPage: "operations/masters/material/user",
    path: "/master/materials/new",
    steps: async (page) => {
      await page.getByRole("button", { name: "詳細検索" }).first().click();
      await page.getByText("材種の詳細検索").first().waitFor();
    },
  },
  {
    // 素材コードが自動で組み上がる様子
    id: "master-material-new-01",
    docPage: "operations/masters/material/user",
    path: "/master/materials/new",
    steps: async (page) => {
      await page.getByRole("combobox", { name: "材種" }).first().click();
      await page.getByRole("option", { name: /^A02A0001/ }).first().click();
      await page.getByRole("combobox", { name: /黒皮/ }).first().click();
      await page.getByRole("option", { name: /黒皮/ }).first().click();
      await page.getByText(/素材コード/).first().waitFor();
    },
  },
  {
    id: "master-material-detail-01",
    // 作成/更新日時はシード投入時刻（now()）由来で撮影ごとに変わる — 塗りつぶす
    mask: ["text=/\\d{4}\\/\\d{2}\\/\\d{2} \\d{2}:\\d{2}/"],
    docPage: "operations/masters/material/user",
    path: "/master/materials?q=A02A0001",
    steps: async (page) => {
      await page.getByText(/^A02A0001-/).first().click();
      // 「素材コード」は一覧の列見出しにもあるため遷移完了の判定に使えない
      // （一覧のまま撮れてしまうレース）。URL（数値 id）と詳細タブで
      // 遷移を確定させる。
      await page.waitForURL(/\/master\/materials\/\d+/);
      await page.getByRole("tab", { name: "概要" }).waitFor();
      // 行クリック→詳細は遷移直後に撮ると描画途中が写る（負荷時に顕著）
      await page.waitForLoadState("networkidle");
    },
  },
  {
    id: "master-material-numbering-grades-01",
    docPage: "operations/masters/material-numbering/user",
    path: "/master/material-numbering",
    steps: async (page) => {
      await page.getByRole("tab", { name: "メーカー材種" }).first().click();
      await page.getByText("メーカー材種").first().waitFor();
    },
  },
  {
    id: "master-material-numbering-add-01",
    docPage: "operations/masters/material-numbering/user",
    path: "/master/material-numbering",
    steps: async (page) => {
      await page.getByRole("button", { name: "メーカーを追加" }).first().click();
      await page.getByText("メーカーの追加").first().waitFor();
    },
  },
  {
    id: "master-material-numbering-diameters-01",
    docPage: "operations/masters/material-numbering/user",
    path: "/master/material-numbering",
    steps: async (page) => {
      await page.getByRole("tab", { name: "直径" }).first().click();
      await page.getByText("直径").first().waitFor();
    },
  },
  // ── はじめに: ランチャー / 操作コード ───────────────────────────────────────
  {
    id: "launcher-01",
    docPage: "start",
    path: "/",
    steps: async (page) => {
      const trigger = page.getByRole("button", { name: "アプリ一覧を開く" });
      const search = page.getByPlaceholder("操作コード / アプリ名...");
      await trigger.click();
      try {
        await search.waitFor({ timeout: 3000 });
      } catch {
        // hydration 前にクリックした場合は開かない — もう一度
        await trigger.click();
        await search.waitFor();
      }
    },
  },
  {
    id: "profile-home-01",
    docPage: "user-settings",
    path: "/profile/home",
    steps: async (page) => {
      // この画面は閲覧で開く（EditablePanel — design.md §10.10）。閲覧側は
      // 「お気に入り: なし / 表示モード: 標準」の 2 行しかなく、マニュアルが
      // 説明しているのは選ぶ側なので、編集を開いてから撮る。
      await page.getByRole("button", { name: "編集" }).first().click();
      await page.getByText("お気に入りアプリ").first().waitFor();
    },
  },
  {
    id: "profile-preferences-01",
    docPage: "user-settings",
    path: "/profile/preferences",
    steps: async (page) => {
      // この画面も閲覧で開く（EditablePanel）。プレビューは編集側にしか無いので
      // 先に編集を開く — 開かないまま待つと 60 秒で落ちる（実際に落ちた）。
      await page.getByRole("button", { name: "編集" }).first().click();
      // プレビュー（固定日時 2026/03/05 のサンプル）が出たら撮る。
      await page.getByText("プレビュー").first().waitFor();
    },
    /*
     * 揮発物なし: タイムゾーンの「その地域のいまの時刻」は開いた一覧にだけ出て、
     * 閉じた入力欄はゾーン名だけ（DisplayPreferencesForm 参照）。プレビューは
     * 固定サンプル時刻なので、mask/clip 無しで決定的に撮れる。
     */
  },
  // ── 設定: 価格試算設定（CP11, 管理者）──────────────────────────────────────────
  {
    id: "trial-pricing-hub-01",
    docPage: "operations/sales/trial-estimate/settings",
    path: "/config/trial-pricing-engine",
    user: "admin",
    steps: async (page) => {
      await page.getByText("計算基準").first().waitFor();
    },
  },
  {
    id: "trial-pricing-criteria-01",
    docPage: "operations/sales/trial-estimate/settings",
    path: "/config/trial-pricing-engine/criteria/material",
    user: "admin",
    steps: async (page) => {
      await page.getByText("材料原価").first().waitFor();
    },
  },
  {
    id: "trial-pricing-tool-types-01",
    docPage: "operations/sales/trial-estimate/settings",
    path: "/config/trial-pricing-engine/tool-types/ROUND_BAR",
    user: "admin",
    steps: async (page) => {
      await page.getByText("適用する計算基準").first().waitFor();
    },
  },
  // ── 設定: 製品種別（MP44, 管理者）──────────────────────────────────────────
  {
    id: "product-types-01",
    docPage: "operations/masters/product-type/settings",
    path: "/master/product-types",
    user: "admin",
    steps: async (page) => {
      await page.getByText("製品種別").first().waitFor();
    },
  },
  // ── マスタ: 作業場所（OL11）────────────────────────────────────────────────
  {
    id: "master-work-location-01",
    docPage: "operations/organization/work-location/user",
    path: "/org/work-locations",
    steps: async (page) => {
      await page.getByText("切削エリア").first().waitFor();
    },
  },
  // ── マスタ: 保管場所（OL21）────────────────────────────────────────────────
  {
    id: "master-storage-location-01",
    docPage: "operations/organization/storage-location/user",
    path: "/org/storage-locations",
    steps: async (page) => {
      await page.getByText("資材倉庫A").first().waitFor();
    },
  },
  {
    id: "master-storage-location-manage-01",
    docPage: "operations/organization/storage-location/user",
    path: "/org/storage-locations",
    steps: async (page) => {
      await page.getByText("本社工場").first().click();
      await page.getByText("保管場所を追加").first().waitFor();
    },
  },
  // ── マスタ（製造定義・拠点系）: 初心者向けマニュアル用の追加撮影 ──────────
  {
    id: "master-process-step-new-01",
    docPage: "operations/masters/process-step/user",
    path: "/master/process-steps/new",
    steps: async (page) => {
      await page
        .getByText(text(currentLocale(), "common.basicInformation"))
        .first()
        .waitFor();
    },
  },
  {
    id: "master-process-step-detail-01",
    docPage: "operations/masters/process-step/user",
    path: "/master/process-steps",
    steps: async (page) => {
      // "円筒加工" は工程マスタのデータ（工程名）— i18n-glossary §1 の対象外で
      // ロケールを変えても同じ文字列のまま描画されるため、直書きのままでよい。
      await page.getByText("円筒加工").first().click();
      await page
        .getByText(text(currentLocale(), "master.processSteps.stepFlags"))
        .first()
        .waitFor();
    },
  },
  {
    id: "master-process-step-dependencies-01",
    docPage: "operations/masters/process-step/user",
    path: "/master/process-steps",
    steps: async (page) => {
      const loc = currentLocale();
      // "円筒加工" は工程マスタのデータ（工程名）— 直書きのままでよい（上と同じ）。
      await page.getByText("円筒加工").first().click();
      await page
        .getByRole("tab", { name: text(loc, "master.processSteps.dependencies") })
        .first()
        .click();
      await page
        .getByText(text(loc, "master.processSteps.useDependency"))
        .first()
        .waitFor();
    },
  },
  {
    // 削除確認モーダル（開くだけ — 実行しない）
    id: "master-defect-type-delete-01",
    docPage: "operations/masters/defect-type/user",
    path: "/master/defect-types",
    steps: async (page) => {
      await page.getByRole("button", { name: "操作" }).first().click();
      await page.getByRole("menuitem", { name: "削除" }).first().click();
      await page.getByText("不良種類の削除").first().waitFor();
    },
  },
  {
    // 編集フォームの「使用依存」セクション
    id: "master-process-step-deps-01",
    docPage: "operations/masters/process-step/user",
    path: "/master/process-steps",
    steps: async (page) => {
      await page.getByText("円筒加工").first().click();
      await page.getByRole("button", { name: "編集" }).first().click();
      // 遷移直後にスクロールすると要素が差し替わるため、見出しの描画を待つだけにする
      await page.getByRole("heading", { name: "使用依存" }).waitFor();
    },
  },
  {
    // 許可作業場所（種別 / 個別）— 段加工は「機械」種別 + 研磨機 1号機を許可
    // （masters-demo-seed の process_step_work_locations）
    id: "master-process-step-locations-01",
    docPage: "operations/masters/process-step/user",
    path: "/master/process-steps",
    steps: async (page) => {
      await page.getByText("段加工", { exact: true }).first().click();
      await page.getByRole("button", { name: "編集" }).first().click();
      const heading = page.getByRole("heading", { name: "許可作業場所" });
      await heading.waitFor();
      await heading.scrollIntoViewIfNeeded();
    },
    highlight: [{ role: "heading", name: "許可作業場所" }],
  },
  {
    id: "master-inspection-template-new-01",
    docPage: "operations/masters/inspection-template/user",
    path: "/master/inspection-templates/new",
    steps: async (page) => {
      await page.getByText("検査対象").first().waitFor();
    },
  },
  {
    id: "master-inspection-template-detail-01",
    docPage: "operations/masters/inspection-template/user",
    path: "/master/inspection-templates/9102",
    steps: async (page) => {
      await page.getByText("記録方式").first().waitFor();
    },
  },
  {
    // 数値項目の追加モーダル（合格範囲の入力欄が出た状態）
    id: "master-inspection-template-item-modal-01",
    docPage: "operations/masters/inspection-template/user",
    path: "/master/inspection-templates/9102?tab=items",
    steps: async (page) => {
      await page.getByRole("button", { name: "項目を追加" }).first().click();
      await page.getByRole("combobox", { name: "入力種別" }).click();
      await page.getByRole("option", { name: "数値", exact: true }).click();
      await page.getByText("合格範囲").first().waitFor();
    },
  },
  {
    id: "master-inspection-template-versions-01",
    docPage: "operations/masters/inspection-template/user",
    path: "/master/inspection-templates/9102?tab=versions",
    steps: async (page) => {
      await page.getByText("使用状況").first().waitFor();
    },
  },
  {
    id: "master-defect-type-new-01",
    docPage: "operations/masters/defect-type/user",
    path: "/master/defect-types/new",
    steps: async (page) => {
      await page.getByText("不良種類 新規作成").first().waitFor();
    },
  },
  {
    id: "master-defect-type-edit-01",
    docPage: "operations/masters/defect-type/user",
    path: "/master/defect-types",
    steps: async (page) => {
      await page.getByText("キズ").first().click();
      await page.getByText("不良種類の編集").first().waitFor();
    },
  },
  {
    id: "master-approval-setting-new-01",
    docPage: "operations/configuration/approval-setting/user",
    path: "/config/approval-settings/new",
    steps: async (page) => {
      await page.getByText("基本情報").first().waitFor();
    },
  },
  {
    id: "master-approval-setting-members-01",
    docPage: "operations/configuration/approval-setting/user",
    path: "/config/approval-settings?tab=groups",
    steps: async (page) => {
      // 一覧の行（セル）を押す。文字だけで探すと、隠れている「承認フロー」タブの
      // 段の説明（同じグループ名を含む）に先に当たり、見えないので押せない。
      await page
        .getByRole("cell", { name: "第一承認グループ（デモ）", exact: true })
        .first()
        .click();
      await page.getByRole("tab", { name: "メンバー" }).first().click();
      await page.getByRole("button", { name: "メンバーを追加" }).first().waitFor();
    },
  },
  {
    id: "master-approval-setting-member-add-01",
    docPage: "operations/configuration/approval-setting/user",
    path: "/config/approval-settings?tab=groups",
    steps: async (page) => {
      // 一覧の行（セル）を押す。文字だけで探すと、隠れている「承認フロー」タブの
      // 段の説明（同じグループ名を含む）に先に当たり、見えないので押せない。
      await page
        .getByRole("cell", { name: "第一承認グループ（デモ）", exact: true })
        .first()
        .click();
      await page.getByRole("tab", { name: "メンバー" }).first().click();
      await page.getByRole("button", { name: "メンバーを追加" }).first().click();
      await page.getByRole("dialog").first().waitFor();
    },
  },
  {
    id: "master-approval-setting-delegate-add-01",
    docPage: "operations/configuration/approval-setting/user",
    path: "/config/approval-settings?tab=groups",
    steps: async (page) => {
      // 一覧の行（セル）を押す。文字だけで探すと、隠れている「承認フロー」タブの
      // 段の説明（同じグループ名を含む）に先に当たり、見えないので押せない。
      await page
        .getByRole("cell", { name: "第一承認グループ（デモ）", exact: true })
        .first()
        .click();
      await page.getByRole("tab", { name: "代理設定" }).first().click();
      await page.getByRole("button", { name: "代理設定を追加" }).first().click();
      await page.getByText("原承認者").first().waitFor();
    },
  },
  {
    id: "master-plant-new-01",
    docPage: "operations/organization/plant/user",
    path: "/org/plants/new",
    steps: async (page) => {
      await page.getByText("連絡先・住所").first().waitFor();
    },
  },
  {
    id: "master-plant-detail-01",
    docPage: "operations/organization/plant/user",
    path: "/org/plants",
    steps: async (page) => {
      await page.getByText("第二工場").first().click();
      await page.getByText("よみがな").first().waitFor();
    },
  },
  {
    // フロアマップ未登録の空状態（シードには画像を入れていない）
    id: "master-plant-floor-maps-01",
    docPage: "operations/organization/plant/user",
    path: "/org/plants",
    steps: async (page) => {
      await page.getByText("第二工場").first().click();
      await page.getByRole("tab", { name: "フロアマップ" }).first().click();
      await page.getByRole("button", { name: "フロアを追加" }).first().waitFor();
    },
  },
  {
    // 「機種」タブ — 機種ごとの機械・プログラムの数（加工プログラムは機種に当てる）
    id: "master-work-location-models-01",
    docPage: "operations/organization/work-location/user",
    path: "/org/work-locations",
    steps: async (page) => {
      await page.getByRole("tab", { name: "機種" }).first().click();
      await page.getByText("NC旋盤 A型").first().waitFor();
    },
  },
  {
    id: "master-work-location-model-new-01",
    docPage: "operations/organization/work-location/user",
    path: "/org/work-locations",
    steps: async (page) => {
      await page.getByRole("tab", { name: "機種" }).first().click();
      await page.getByRole("button", { name: "機種を追加" }).first().click();
      await page.getByRole("dialog").getByText("メーカー").first().waitFor();
    },
  },
  {
    id: "master-work-location-group-new-01",
    docPage: "operations/organization/work-location/user",
    path: "/org/work-locations",
    steps: async (page) => {
      await page.getByRole("button", { name: "グループ追加" }).first().click();
      await page.getByText("グループの追加").first().waitFor();
    },
  },
  {
    id: "master-work-location-add-01",
    docPage: "operations/organization/work-location/user",
    path: "/org/work-locations",
    steps: async (page) => {
      await page.getByRole("button", { name: "場所を追加" }).first().click();
      await page.getByText("キャパシティ").first().waitFor();
    },
  },
  {
    id: "master-work-location-types-01",
    docPage: "operations/organization/work-location/user",
    path: "/org/work-locations",
    steps: async (page) => {
      await page.getByRole("button", { name: "種別管理" }).first().click();
      await page.getByText("組み込み").first().waitFor();
    },
  },
  {
    // QR ラベル印刷 — グループの「QR印刷」ボタン（行の QR アイコンでも 1 枚ずつ刷れる）
    id: "master-work-location-qr-01",
    docPage: "operations/organization/work-location/user",
    path: "/org/work-locations",
    steps: async (page) => {
      await page.getByText("切削エリア").first().waitFor();
    },
    highlight: [{ role: "button", name: "QR印刷" }],
  },
  {
    // 作業場所 QR ラベルの印刷シート（A4 — 機械・エリアに貼るラベル）。
    // ids は撮影 DB では masters-demo-seed の投入順で 1..5 に固定される。
    id: "master-work-location-qr-print-01",
    docPage: "operations/organization/work-location/user",
    path: "/org/work-locations/print?ids=1,2,3,4,5",
    steps: async (page) => {
      await page.getByText("NC旋盤 1号機").first().waitFor();
    },
    clip: ".wl-print-sheet",
  },
  {
    id: "master-storage-location-new-01",
    docPage: "operations/organization/storage-location/user",
    path: "/org/storage-locations",
    steps: async (page) => {
      await page.getByRole("button", { name: "新規作成" }).first().click();
      await page.getByText("保管場所の追加").first().waitFor();
    },
  },
  {
    id: "master-storage-location-shelf-01",
    docPage: "operations/organization/storage-location/user",
    path: "/org/storage-locations",
    steps: async (page) => {
      await page.getByText("本社工場").first().click();
      await page.getByRole("button", { name: "棚を追加" }).first().click();
      await page.getByText("棚コード").first().waitFor();
    },
  },
  {
    // フロアマップ未登録のため「地図なし」の案内が出る状態
    id: "master-storage-location-map-01",
    docPage: "operations/organization/storage-location/user",
    path: "/org/storage-locations",
    steps: async (page) => {
      await page.getByText("本社工場").first().click();
      await page.getByText("フロアマップ配置").first().waitFor();
    },
  },
  // ── システム: ユーザー（ZU11, 管理者）──────────────────────────────────
  {
    id: "settings-users-list-01",
    docPage: "operations/system/user-management/user",
    path: "/settings/users?q=dev_",
    user: "admin",
    steps: async (page) => {
      await page.getByText("dev_").first().waitFor();
    },
  },
  {
    id: "settings-users-detail-01",
    docPage: "operations/system/user-management/user",
    path: "/settings/users?q=dev_",
    user: "admin",
    steps: async (page) => {
      await page.getByText("dev_").first().click();
      await page.getByText("実効権限").first().waitFor();
    },
  },
  // ── システム: アプリ（ZA11, 管理者）────────────────────────────────────
  {
    id: "settings-apps-01",
    docPage: "operations/system/app-management/user",
    path: "/settings/apps",
    user: "admin",
    steps: async (page) => {
      await page.getByText("価格試算").first().waitFor();
    },
  },
  // ── システム: ファイル（ZF11, 管理者）──────────────────────────────────
  {
    id: "settings-files-grants-01",
    docPage: "operations/system/file-management/user",
    path: "/settings/files",
    user: "admin",
    clip: ".mantine-Modal-content",
    steps: async (page) => {
      await page.getByRole("button", { name: /フォルダ権限/ }).click();
      await page.getByText("フォルダ権限").first().waitFor();
    },
  },
  // ── システム: 操作履歴（ZL11, 管理者）──────────────────────────────────────
  {
    id: "settings-activity-01",
    docPage: "operations/system/activity-log/user",
    path: "/settings/activity",
    user: "admin",
    steps: async (page) => {
      await page.getByText("操作履歴").first().waitFor();
    },
  },
  {
    id: "settings-activity-detail-01",
    // 作成/更新日時はシード投入時刻（now()）由来で撮影ごとに変わる — 塗りつぶす
    mask: ["text=/\\d{4}\\/\\d{2}\\/\\d{2} \\d{2}:\\d{2}/"],
    docPage: "operations/system/activity-log/user",
    path: "/settings/activity",
    user: "admin",
    steps: async (page) => {
      await page.getByRole("row").nth(1).click();
      await page.getByText("変更内容").first().waitFor();
    },
  },
  // ── システム: QRカード（KC11, 管理者）──────────────────────────────────
  {
    id: "kiosk-cards-01",
    docPage: "operations/kiosk/kiosk-card/user",
    path: "/kiosk/cards",
    user: "admin",
    steps: async (page) => {
      await page.getByText("カード").first().waitFor();
    },
  },
  // ── システム: 端末（KD11, 管理者）──────────────────────────────────────
  {
    id: "kiosk-devices-01",
    docPage: "operations/kiosk/kiosk-device/user",
    path: "/kiosk/devices",
    user: "admin",
    steps: async (page) => {
      await page.getByText("端末").first().waitFor();
    },
  },
  // ── システム: キオスク設定（KD14, 管理者）──────────────────────────────────
  {
    id: "kiosk-settings-01",
    docPage: "operations/kiosk/kiosk-settings/user",
    path: "/kiosk/settings",
    user: "admin",
    steps: async (page) => {
      await page.getByText("認証ポリシー").first().waitFor();
    },
  },
  // ── システム: 初心者向けマニュアル用の追加撮影（すべて管理者で撮影）──────
  {
    id: "settings-users-roles-01",
    docPage: "operations/system/user-management/user",
    path: "/settings/users?q=dev_",
    user: "admin",
    steps: async (page) => {
      await page.getByText(/^dev_/).first().click();
      await page.getByText("ロール割当").first().waitFor();
    },
  },
  {
    id: "settings-users-plants-01",
    docPage: "operations/system/user-management/user",
    path: "/settings/users?q=dev_",
    user: "admin",
    steps: async (page) => {
      await page.getByText(/^dev_/).first().click();
      await page.getByText("所属拠点").first().waitFor();
    },
  },
  {
    id: "settings-users-permissions-01",
    docPage: "operations/system/user-management/user",
    path: "/settings/users?q=dev_",
    user: "admin",
    steps: async (page) => {
      await page.getByText(/^dev_/).first().click();
      await page.getByText("実効権限").first().waitFor();
    },
  },
  {
    id: "settings-apps-filter-01",
    docPage: "operations/system/app-management/user",
    path: "/settings/apps",
    user: "admin",
    steps: async (page) => {
      await page.getByRole("combobox", { name: "カテゴリ" }).first().click();
      await page.getByRole("option").first().waitFor();
    },
  },
  {
    id: "settings-activity-filter-01",
    docPage: "operations/system/activity-log/user",
    path: "/settings/activity",
    user: "admin",
    steps: async (page) => {
      await page.getByRole("combobox", { name: "対象" }).first().click();
      await page.getByRole("option").first().waitFor();
    },
  },
  {
    // 変更前 / 変更後 の差分表示
    id: "settings-activity-diff-01",
    docPage: "operations/system/activity-log/user",
    path: "/settings/activity",
    user: "admin",
    steps: async (page) => {
      await page.getByText("更新").first().click();
      await page.getByText(/変更前/).first().waitFor();
    },
  },
  {
    id: "kiosk-cards-issue-01",
    docPage: "operations/kiosk/kiosk-card/user",
    path: "/kiosk/cards",
    user: "admin",
    steps: async (page) => {
      await page.getByRole("button", { name: "カードを発行" }).first().click();
      await page.getByText("カードを発行").first().waitFor();
    },
  },
  {
    id: "kiosk-cards-detail-01",
    docPage: "operations/kiosk/kiosk-card/user",
    path: "/kiosk/cards/7A2B3C4D5E6F7G8H",
    user: "admin",
    steps: async (page) => {
      await page.getByText("最近のログイン").first().waitFor();
    },
  },
  {
    id: "kiosk-devices-create-01",
    docPage: "operations/kiosk/kiosk-device/user",
    path: "/kiosk/devices",
    user: "admin",
    steps: async (page) => {
      await page
        .getByRole("button", { name: "端末プロファイル作成" })
        .first()
        .click();
      await page.getByText("端末プロファイル").first().waitFor();
    },
  },
  {
    // PIN・設定コードは伏せたまま撮る（「表示」は押さない）
    id: "kiosk-devices-detail-01",
    docPage: "operations/kiosk/kiosk-device/user",
    path: "/kiosk/devices/de000000-0000-4000-8000-000000000101",
    user: "admin",
    steps: async (page) => {
      await page.getByText("PIN・設定コード").first().waitFor();
    },
  },
  {
    id: "kiosk-settings-apps-01",
    docPage: "operations/kiosk/kiosk-settings/user",
    path: "/kiosk/settings",
    user: "admin",
    steps: async (page) => {
      await page.getByText("ランチャーに表示するアプリ").first().waitFor();
    },
  },
  {
    id: "kiosk-settings-policy-01",
    docPage: "operations/kiosk/kiosk-settings/user",
    path: "/kiosk/settings",
    user: "admin",
    steps: async (page) => {
      await page.getByText("認証ポリシー").first().waitFor();
    },
  },
  // NOTE: カード割当モーダル（旧 kiosk-cards-assign-01）は撮影を見送り。
  // 管理者コンテキストで /kiosk/cards に遷移できず別画面が写るため
  // （原因未特定 — _docs/manual-plan.md の宿題に記載）。
  // ── キオスク（現場タブレット）: 作業者が見る画面 ──────────────────────────
  {
    // ログイン画面。カメラ映像は毎回変わるので video を mask して決定性を保つ。
    id: "kiosk-login-01",
    docPage: "operations/kiosk/start/user",
    app: "kiosk",
    path: "/login",
    mask: ["video", "text=/\\d+\\/\\d+\\(.\\) \\d+:\\d+/"],
    steps: async (page) => {
      await page.getByText("社員QRカードをスキャンしてください").waitFor();
    },
  },
  {
    // ログイン後のアプリ一覧（ランチャー）
    id: "kiosk-home-01",
    // ヘッダーの時計と作業経過時間は実時刻由来 — 塗りつぶして決定的にする
    mask: ["text=/\\d+\\/\\d+\\(.\\) \\d+:\\d+/", "text=/作業 \\d+:\\d+/"],
    docPage: "operations/kiosk/start/user",
    app: "kiosk",
    path: "/login",
    steps: async (page) => {
      await kioskLogin(page);
      await page.goto("/", { waitUntil: "networkidle" });
      await page.getByText("工程実行").first().waitFor();
    },
  },
  {
    // 本日の担当工程一覧
    id: "kiosk-steps-01",
    // ヘッダーの時計と作業経過時間は実時刻由来 — 塗りつぶして決定的にする
    mask: ["text=/\\d+\\/\\d+\\(.\\) \\d+:\\d+/", "text=/作業 \\d+:\\d+/"],
    docPage: "operations/kiosk/steps/user",
    app: "kiosk",
    path: "/login",
    steps: async (page) => {
      await kioskLogin(page);
      await page.goto("/steps", { waitUntil: "networkidle" });
      await page.getByText(/指示書 #/).first().waitFor();
    },
  },
  {
    // 工程の詳細（開始・一時停止・完了のボタンが出る画面）
    id: "kiosk-step-detail-01",
    // ヘッダーの時計と作業経過時間は実時刻由来 — 塗りつぶして決定的にする
    mask: ["text=/\\d+\\/\\d+\\(.\\) \\d+:\\d+/", "text=/作業 \\d+:\\d+/"],
    docPage: "operations/kiosk/steps/user",
    app: "kiosk",
    path: "/login",
    steps: async (page) => {
      await kioskLogin(page);
      await page.goto("/steps", { waitUntil: "networkidle" });
      await page.getByText(/指示書 #/).first().click();
      await page.getByText("工程一覧へ").first().waitFor();
    },
  },
  {
    // 工程の状態: 未着手（開始できる）— 受入数の確認と「工程開始」。#9006 切断（kiosk-shot-seed）
    id: "kiosk-step-start-01",
    mask: ["text=/\\d+\\/\\d+\\(.\\) \\d+:\\d+/", "text=/作業 \\d+:\\d+/"],
    docPage: "operations/kiosk/steps/user",
    app: "kiosk",
    path: "/login",
    steps: async (page) => {
      await kioskLogin(page);
      await page.goto("/steps/dc017000-0000-4000-8000-000000000002", { waitUntil: "networkidle" });
      await page.getByRole("button", { name: "工程開始" }).waitFor();
    },
  },
  {
    // 工程の状態: 一時停止中 —「再開」と「工程完了」。#9007 切断（kiosk-shot-seed）
    id: "kiosk-step-paused-01",
    mask: ["text=/\\d+\\/\\d+\\(.\\) \\d+:\\d+/", "text=/作業 \\d+:\\d+/"],
    docPage: "operations/kiosk/steps/user",
    app: "kiosk",
    path: "/login",
    steps: async (page) => {
      await kioskLogin(page);
      await page.goto("/steps/dc018000-0000-4000-8000-000000000002", { waitUntil: "networkidle" });
      await page.getByRole("button", { name: "再開" }).waitFor();
    },
  },
  {
    // 「工程完了」を押した後の完了の入力欄（良品数・不良）。押すだけで記録はしない（完了するは押さない）
    id: "kiosk-step-complete-01",
    mask: ["text=/\\d+\\/\\d+\\(.\\) \\d+:\\d+/", "text=/作業 \\d+:\\d+/"],
    docPage: "operations/kiosk/steps/user",
    app: "kiosk",
    path: "/login",
    steps: async (page) => {
      await kioskLogin(page);
      await page.goto("/steps", { waitUntil: "networkidle" });
      await page.getByText(/指示書 #/).first().click();
      await page.getByRole("button", { name: "工程完了" }).click();
      await page.getByText("工程を完了").first().waitFor();
    },
  },
  {
    // 工程の状態: 前工程待ち — 開始できない理由が出る。#9001 段加工検査
    id: "kiosk-step-blocked-01",
    mask: ["text=/\\d+\\/\\d+\\(.\\) \\d+:\\d+/", "text=/作業 \\d+:\\d+/"],
    docPage: "operations/kiosk/steps/user",
    app: "kiosk",
    path: "/login",
    steps: async (page) => {
      await kioskLogin(page);
      await page.goto("/steps/dc011000-0000-4000-8000-000000000005", { waitUntil: "networkidle" });
      await page.getByText("前工程が完了していないため開始できません").first().waitFor();
    },
  },
  {
    // 工程の状態: 完了 — 記録した本数を読むだけ。#9001 切断（半製品・廃棄あり）
    id: "kiosk-step-done-01",
    mask: ["text=/\\d+\\/\\d+\\(.\\) \\d+:\\d+/", "text=/作業 \\d+:\\d+/"],
    docPage: "operations/kiosk/steps/user",
    app: "kiosk",
    path: "/login",
    steps: async (page) => {
      await kioskLogin(page);
      await page.goto("/steps/dc011000-0000-4000-8000-000000000002", { waitUntil: "networkidle" });
      await page.getByText("工程一覧へ").first().waitFor();
    },
  },
  {
    // 右下の「作業中 n 件」を押して開く、作業中の工程の一覧
    id: "kiosk-working-panel-01",
    mask: ["text=/\\d+\\/\\d+\\(.\\) \\d+:\\d+/", "text=/作業 \\d+:\\d+/", "text=/^\\d+:\\d{2}$/"],
    docPage: "operations/kiosk/steps/user",
    app: "kiosk",
    path: "/login",
    steps: async (page) => {
      await kioskLogin(page);
      await page.goto("/steps", { waitUntil: "networkidle" });
      await page.getByText(/^作業中 \d+ 件$/).first().click();
      await page.getByText("作業中の工程").first().waitFor();
    },
  },
  {
    // 作業場所パネル — 実績に記録される場所（端末既定 or QR 読み取り）。
    // #9001 段加工は demo_shot が作業中（WORKING）なので読み取りボタンが出る。
    id: "kiosk-step-location-01",
    mask: ["text=/\\d+\\/\\d+\\(.\\) \\d+:\\d+/", "text=/作業 \\d+:\\d+/"],
    docPage: "operations/kiosk/steps/user",
    app: "kiosk",
    path: "/login",
    steps: async (page) => {
      await kioskLogin(page);
      await page.goto("/steps", { waitUntil: "networkidle" });
      await page.getByText(/指示書 #/).first().click();
      await page.getByText("工程一覧へ").first().waitFor();
      await page.getByText("NC旋盤 1号機").first().waitFor();
    },
    highlight: [{ role: "button", name: "作業場所を読み取り" }],
  },
  {
    // 端末設定画面（5タップ + 設定コード）— 既定の作業場所と「作業場所の制限」
    // トグル。設定コードは kiosk-shot-seed の固定値 901234。
    id: "kiosk-device-settings-01",
    // ヘッダーの時計は実時刻由来 — 塗りつぶして決定的にする
    mask: ["text=/\\d+\\/\\d+\\(.\\) \\d+:\\d+/"],
    docPage: "operations/kiosk/kiosk-device/user",
    app: "kiosk",
    path: "/device-settings",
    steps: async (page) => {
      for (const d of ["9", "0", "1", "2", "3", "4"]) {
        await page.getByRole("button", { name: d, exact: true }).click();
      }
      await page.getByRole("button", { name: "確定" }).click();
      await page.getByText("既定の作業場所").first().waitFor();
    },
    highlight: [{ text: "作業場所の制限", exact: true }],
  },
  {
    id: "kiosk-devices-link-01",
    docPage: "operations/kiosk/kiosk-device/user",
    path: "/kiosk/devices",
    user: "admin",
    steps: async (page) => {
      // リンク待ち端末の行メニューから「端末をリンク」モーダルを開く
      await page
        .getByRole("row", { name: /リンク待ち/ })
        .first()
        .getByRole("button", { name: "操作" })
        .click();
      await page.getByRole("menuitem", { name: "端末をリンク" }).click();
      await page.getByRole("dialog").first().waitFor();
    },
  },
  {
    // 端末の編集モーダル — 既定の作業場所（端末の拠点の作業場所で絞り込み）
    id: "kiosk-devices-edit-01",
    docPage: "operations/kiosk/kiosk-device/user",
    path: "/kiosk/devices",
    user: "admin",
    steps: async (page) => {
      // 撮影用端末（既定の作業場所 = NC旋盤 1号機 が入っている行）を開く
      await page
        .getByRole("row", { name: /撮影用/ })
        .first()
        .getByRole("button", { name: "操作" })
        .click();
      await page.getByRole("menuitem", { name: "編集" }).click();
      await page.getByRole("dialog").first().waitFor();
      await page.getByText("既定の作業場所").first().waitFor();
    },
    clip: ".mantine-Modal-content",
    highlight: [{ text: "既定の作業場所", exact: true }],
  },
  {
    // 環境別の表示スイッチ（切り替えはしない — 状態を変えず一覧のまま撮る）
    id: "settings-apps-switch-01",
    docPage: "operations/system/app-management/user",
    path: "/settings/apps",
    user: "admin",
    steps: async (page) => {
      await page.getByRole("switch").first().waitFor();
    },
  },
  {
    id: "trial-pricing-material-policy-01",
    docPage: "operations/sales/trial-estimate/settings",
    path: "/config/trial-pricing-engine/material-policy",
    user: "admin",
    steps: async (page) => {
      await page.getByText("算出方法").first().waitFor();
    },
  },
  {
    id: "trial-pricing-custom-inputs-01",
    docPage: "operations/sales/trial-estimate/settings",
    path: "/config/trial-pricing-engine/custom-inputs",
    user: "admin",
    steps: async (page) => {
      await page.getByText("キー").first().waitFor();
    },
  },
  {
    id: "trial-pricing-lookups-01",
    docPage: "operations/sales/trial-estimate/settings",
    path: "/config/trial-pricing-engine/lookups/centerless",
    user: "admin",
    steps: async (page) => {
      await page.getByText("キー列").first().waitFor();
    },
  },
  // ── プロセス: 標準フロー（process/default-flow）───────────────────────────
  // 一つの注文を価格試算 → 請求まで通しで追うページ用。既存カットの steps を流用し、
  // その段階で押すボタン・見る欄を highlight で赤枠強調する。
  {
    // 下書き価格試算の操作メニュー — 「確定」を強調
    id: "flow-trial-estimate-01",
    docPage: "process/default-flow",
    path: "/sales/trial-estimates/EST-202607-00003",
    steps: async (page) => {
      await page.getByRole("button", { name: "操作メニュー" }).first().click();
      await page.getByRole("menuitem", { name: "確定" }).first().waitFor();
    },
    highlight: [{ role: "menuitem", name: "確定" }],
  },
  {
    // 価格表の新規フォーム — 保存ボタンを強調
    id: "flow-price-list-01",
    docPage: "process/default-flow",
    path: "/sales/price-lists/new",
    steps: async (page) => {
      await page.getByText("注文種別: 本番").first().waitFor();
    },
    highlight: [{ role: "button", name: "保存" }],
  },
  {
    // 見積書の新規フォーム — 価格表から自動計算される単価表示を強調
    // （単価は入力欄ではなく読み取り専用の表示 — 手入力できない設計）
    id: "flow-quote-01",
    docPage: "process/default-flow",
    path: "/sales/quotes/new",
    steps: async (page) => {
      await page.getByRole("combobox", { name: "顧客" }).click();
      await page.getByRole("option", { name: /デモ商事/ }).first().click();
      await page.getByRole("combobox", { name: "製品" }).first().click();
      await page.getByRole("option").first().click();
      await page.getByText("合計（税込）").first().waitFor();
    },
    highlight: [{ text: "単価（価格表）" }],
  },
  {
    // 発行モーダル — モーダル内の発行ボタンを強調
    id: "flow-quote-issue-01",
    docPage: "process/default-flow",
    path: "/sales/quotes/QOT-202607-00002",
    steps: async (page) => {
      await page.getByRole("button", { name: "操作メニュー" }).first().click();
      await page.getByRole("menuitem", { name: "発行" }).click();
      await page.getByText("見積書の発行").first().waitFor();
    },
    highlight: [{ role: "button", name: "発行", exact: true, inDialog: true }],
  },
  {
    // 承認依頼中の注文請書 — 承認操作（ActionCard）を強調
    id: "flow-order-acceptance-01",
    docPage: "process/default-flow",
    path: "/sales/order-acceptances/ORD-202607-00003",
    steps: async (page) => {
      await page.getByText("承認依頼中").first().waitFor();
    },
    highlight: [{ role: "button", name: "承認", exact: true }],
  },
  {
    // 確定の確認モーダル — モーダル内の「展開する」ボタンを強調
    id: "flow-order-deploy-01",
    docPage: "process/default-flow",
    path: "/sales/order-acceptances/ORD-202607-00002",
    steps: async (page) => {
      await page.getByRole("button", { name: "確定", exact: true }).click();
      await page.getByText("確定の確認").first().waitFor();
    },
    highlight: [{ role: "button", name: "展開する", inDialog: true }],
  },
  {
    // 注文明細から作る指示書の新規フォーム — 保存ボタンを強調
    id: "flow-work-order-new-01",
    docPage: "process/default-flow",
    path: "/production/work-orders/new?orderLine=e0000000-0000-4000-8000-000000000002",
    steps: async (page) => {
      await page.getByText("工程").first().waitFor();
    },
    highlight: [{ role: "button", name: "保存" }],
  },
  {
    // 承認依頼中の指示書 — 承認ボタンを強調（demo_shot は承認者）
    id: "flow-approval-01",
    docPage: "process/default-flow",
    path: "/production/work-orders/9002",
    steps: async (page) => {
      await page
        .getByText(text(currentLocale(), "ui.procedurePanel.title"))
        .first()
        .waitFor();
    },
    highlight: [{ role: "button", name: "承認", exact: true }],
  },
  {
    // 工程実行ビュー — 進行中の工程（段加工）のカードを強調
    // （一覧は master-detail で、開始/完了ボタンは工程を開いてから出る）
    id: "flow-steps-01",
    docPage: "process/default-flow",
    path: "/production/work-orders/9001/steps",
    steps: async (page) => {
      await page.getByText("段加工").first().waitFor();
    },
    highlight: ['a[href$="/steps/dc011000-0000-4000-8000-000000000004"]'],
  },
  {
    // 出荷書の新規フォーム — 注文請書の選択欄を強調
    // （注文請書を選ぶと、その出荷できる注文明細が明細に展開される）
    id: "flow-delivery-order-01",
    docPage: "process/default-flow",
    path: "/shipping/delivery-orders/new",
    steps: async (page) => {
      await page.getByText("注文明細").first().waitFor();
    },
    highlight: [{ role: "combobox", name: /注文請書/ }],
  },
  {
    // 確定済み出荷書の操作メニュー — 「出荷」を強調
    id: "flow-delivery-order-ship-01",
    docPage: "process/default-flow",
    path: "/shipping/delivery-orders/DOR-202607-00002",
    steps: async (page) => {
      await page.getByRole("button", { name: "操作メニュー" }).first().click();
      await page.getByRole("menuitem", { name: "出荷" }).first().waitFor();
    },
    highlight: [{ role: "menuitem", name: "出荷" }],
  },
  {
    // 確定した出荷書の「納品書」タブ — 自動でできた納品書の一覧。
    // ユーザー直送なので 2 通（価格記載なし=最終需要家宛 / あり=顧客宛）。
    id: "flow-delivery-note-01",
    docPage: "process/default-flow",
    path: "/shipping/delivery-orders/DOR-202607-00002?tab=delivery-notes",
    steps: async (page) => {
      await page.getByText(anyDocNumber("DRN")).first().waitFor();
    },
  },
  {
    // 締日処理の一覧 — 「締日処理を実行」ボタンを強調（モーダルは開かない —
    // 年/月の既定値が実行日由来で揮発するため）
    id: "flow-billing-closing-01",
    docPage: "process/default-flow",
    path: "/billing/closings",
    steps: async (page) => {
      await page.getByText("デモ商事株式会社").first().waitFor();
    },
    highlight: [{ role: "button", name: "締日処理を実行" }],
  },
  {
    // 処理済み締日の詳細 — 「請求書を生成」ボタンを強調
    id: "flow-invoice-generate-01",
    docPage: "process/default-flow",
    path: "/billing/closings/dd000000-0000-4000-8000-000000000041",
    steps: async (page) => {
      await page.getByText("請求書を生成").first().waitFor();
    },
    highlight: [{ role: "button", name: "請求書を生成" }],
  },
  {
    // 請求書の操作メニュー — 「送付済みにする」を強調（クリックはしない）
    id: "flow-invoice-send-01",
    docPage: "process/default-flow",
    path: "/billing/invoices/INV-202606-00001",
    steps: async (page) => {
      await page.getByRole("button", { name: "操作メニュー" }).first().click();
      await page.getByRole("menuitem", { name: "送付済みにする" }).first().waitFor();
    },
    highlight: [{ role: "menuitem", name: "送付済みにする" }],
  },
  // ── プロセス: 分野別ページ（process/sales〜billing）───────────────────────
  // 各分野ページの「それぞれの段階でおきること」に 1 段階 1 枚で載せる赤枠カット。
  {
    // 価格試算の新規フォーム — 保存ボタンを強調
    id: "flow-trial-estimate-save-01",
    docPage: "process/sales",
    path: "/sales/trial-estimates/new",
    steps: async (page) => {
      await page.getByRole("combobox", { name: "材種" }).click();
      await page.getByRole("option", { name: /^B01A0001/ }).click();
      await page.getByRole("combobox", { name: "直径" }).click();
      await page.getByRole("option", { name: "φ6", exact: true }).click();
      await page.getByRole("combobox", { name: "黒皮/研磨" }).click();
      await page.getByRole("option", { name: "研磨", exact: true }).click();
      await page.getByRole("textbox", { name: /^最大径/ }).fill("6");
      await page.getByRole("textbox", { name: /^全長/ }).fill("60");
      await page.getByText(/参照価格/).first().waitFor();
    },
    highlight: [{ role: "button", name: "保存" }],
  },
  {
    // 価格差異が表示された注文請書 — 差異表示を強調
    id: "flow-order-acceptance-diff-01",
    docPage: "process/sales",
    path: "/sales/order-acceptances/ORD-202607-00001",
    steps: async (page) => {
      await page.getByText("価格差異").first().waitFor();
    },
    highlight: [{ text: "価格差異" }],
  },
  {
    // 未着手の設計依頼 — 着手ボタンを強調
    id: "flow-design-request-01",
    docPage: "process/sales",
    path: "/production/design-requests/DSG-202607-00003",
    steps: async (page) => {
      await page.getByRole("button", { name: "着手" }).first().waitFor();
    },
    highlight: [{ role: "button", name: "着手" }],
  },
  {
    // 購買依頼の新規フォーム — 保存ボタンを強調
    id: "flow-purchase-request-01",
    docPage: "process/purchasing",
    path: "/purchase/purchase-requests/new",
    steps: async (page) => {
      await page.getByRole("button", { name: "明細を追加" }).first().waitFor();
    },
    highlight: [{ role: "button", name: "保存" }],
  },
  {
    // 承認依頼中の購買依頼 — 承認ボタンを強調
    id: "flow-purchase-request-approve-01",
    docPage: "process/purchasing",
    path: "/purchase/purchase-requests/PRQ-202607-00001",
    steps: async (page) => {
      await page.getByText("承認依頼中").first().waitFor();
    },
    highlight: [{ role: "button", name: "承認", exact: true }],
  },
  {
    // 承認済みの購買依頼 — 「発注書へ変換」を強調
    id: "flow-purchase-order-create-01",
    docPage: "process/purchasing",
    path: "/purchase/purchase-requests/PRQ-202607-00002",
    steps: async (page) => {
      await page.getByText("発注書へ変換").first().waitFor();
    },
    highlight: [{ role: "button", name: "発注書へ変換", exact: true }],
  },
  {
    // 下書きの素材発注書 — 「承認依頼」を強調
    id: "flow-purchase-order-approve-01",
    docPage: "process/purchasing",
    path: "/purchase/purchase-orders/PO-202607-00003",
    steps: async (page) => {
      await page.getByRole("button", { name: "承認依頼" }).first().waitFor();
    },
    highlight: [{ role: "button", name: "承認依頼" }],
  },
  {
    // 素材入荷の記録フォーム — 登録ボタンを強調
    // 入荷日の既定値は実行日由来 — 揮発領域なので mask で塗りつぶす
    id: "flow-material-receipt-01",
    docPage: "process/purchasing",
    path: "/purchase/material-receipts/new",
    steps: async (page) => {
      await page.getByText("証憑（任意）").first().waitFor();
    },
    highlight: [{ role: "button", name: "登録", exact: true }],
    mask: ["text=/\\d{4}\\/\\d{2}\\/\\d{2}/"],
  },
  {
    // 外注依頼の一覧 — 外注先の行を強調
    id: "flow-outsource-order-01",
    docPage: "process/purchasing",
    path: "/purchase/outsource-orders",
    steps: async (page) => {
      await page.getByText("デモ研磨工業").first().waitFor();
    },
    highlight: [{ text: "デモ研磨工業" }],
  },
  {
    // 在庫管理（製品タブ）— 利用可能列を強調
    id: "flow-inventory-products-01",
    docPage: "process/production",
    path: "/inventory",
    steps: async (page) => {
      await page.getByText("超硬エンドミル").first().waitFor();
    },
    highlight: [{ text: "利用可能" }],
  },
  {
    // 在庫管理（素材タブ）— 利用可能列を強調
    id: "flow-inventory-materials-01",
    docPage: "process/production",
    path: "/inventory?tab=materials",
    steps: async (page) => {
      await page.getByText("B01A0001").first().waitFor();
    },
    highlight: [{ role: "columnheader", name: "利用可能" }],
  },
  {
    // 工程の数量・不良入力 — 完了ボタンを強調
    id: "flow-step-complete-01",
    docPage: "process/production",
    path: "/production/work-orders/9001/steps/dc011000-0000-4000-8000-000000000004",
    steps: async (page) => {
      await page.getByText("数量・不良").first().waitFor();
    },
    highlight: [{ role: "button", name: /完了/ }],
  },
  {
    // 製品在庫の取引履歴 — 入庫行を強調
    id: "flow-inventory-in-01",
    docPage: "process/production",
    path: "/inventory/products/dc050000-0000-4000-8000-000000000001?tab=transactions",
    steps: async (page) => {
      await page.getByText("取引履歴").first().waitFor();
    },
    highlight: [{ text: "入庫" }],
  },
  {
    // 出荷書の確定モーダル — モーダル内の確定ボタンを強調
    id: "flow-delivery-order-confirm-01",
    docPage: "process/shipping",
    path: "/shipping/delivery-orders/DOR-202607-00003",
    steps: async (page) => {
      await page.getByRole("button", { name: "操作メニュー" }).first().click();
      await page.getByRole("menuitem", { name: "確定" }).first().click();
      await page.getByText("確定の確認").first().waitFor();
    },
    highlight: [{ role: "button", name: "確定", exact: true, inDialog: true }],
  },
  {
    // 発行済み納品書の操作メニュー — 「納品済みにする」を強調
    id: "flow-delivery-note-delivered-01",
    docPage: "process/shipping",
    path: "/shipping/delivery-notes/DRN-202607-00001",
    steps: async (page) => {
      await page.getByRole("button", { name: "操作メニュー" }).first().click();
      await page.getByRole("menuitem", { name: /納品済/ }).first().waitFor();
    },
    highlight: [{ role: "menuitem", name: /納品済/ }],
  },
  {
    // 請求書の明細と金額 — 合計を強調
    id: "flow-invoice-check-01",
    docPage: "process/billing",
    path: "/billing/invoices/INV-202606-00001",
    steps: async (page) => {
      await page.getByText(anyDocNumber("DOR")).first().waitFor();
    },
    highlight: [{ text: /合計/ }],
  },
  {
    // 請求書の操作メニュー — 「会計連携CSV」を強調
    id: "flow-invoice-csv-01",
    docPage: "process/billing",
    path: "/billing/invoices/INV-202606-00001",
    steps: async (page) => {
      await page.getByRole("button", { name: "操作メニュー" }).first().click();
      await page.getByRole("menuitem", { name: "会計連携CSV" }).first().waitFor();
    },
    highlight: [{ role: "menuitem", name: "会計連携CSV" }],
  },

  // ─── Metabase（分析ダッシュボード）── scripts/metabase-demo-shots.sh が
  // 完全に別のローカル使い捨て Metabase + DB に対して撮影する（external: true
  // で通常の docs:shots / docs:verify から除外）。path は本番の実 URL（記録用）。
  // ── 2026-11 追加: 自社法人（OC11）/ 工程一覧（WL11）/ 共有端末の指示書一覧 /
  //    工程納期 / 仕掛品 ──────────────────────────────────────────────────────
  {
    id: "master-own-company-list-01",
    docPage: "operations/organization/own-company/user",
    path: "/org/own-companies",
    steps: async (page) => {
      // 既定の法人（migration が入れる 1 社）。DB のデータなのでロケールに依らない。
      await page.getByText("シー・ケィ・ケー株式会社").first().waitFor();
    },
  },
  {
    id: "master-own-company-new-01",
    docPage: "operations/organization/own-company/user",
    path: "/org/own-companies/new",
    steps: async (page) => {
      await page
        .getByText(text(currentLocale(), "master.ownCompanies.bank"))
        .first()
        .waitFor();
    },
  },
  {
    id: "master-own-company-detail-01",
    docPage: "operations/organization/own-company/user",
    path: "/org/own-companies",
    steps: async (page) => {
      await page.getByText("シー・ケィ・ケー株式会社").first().click();
      await page
        .getByText(text(currentLocale(), "master.ownCompanies.issuerPreview"))
        .first()
        .waitFor();
    },
  },
  {
    // 社印タブ（アップロードのボタンは master:UPDATE を持つ人にだけ出る）
    id: "master-own-company-seal-01",
    docPage: "operations/organization/own-company/user",
    user: "admin",
    path: "/org/own-companies",
    steps: async (page) => {
      await page.getByText("シー・ケィ・ケー株式会社").first().click();
      await page
        .getByRole("tab", {
          name: text(currentLocale(), "master.ownCompanies.seal"),
        })
        .first()
        .click();
      await page
        .getByRole("button", {
          name: text(currentLocale(), "master.ownCompanies.uploadSeal"),
        })
        .first()
        .waitFor();
    },
  },
  {
    // ロゴタブ（PDF の見出しに刷るロゴ。アップロードのボタンは master:UPDATE の人だけ）
    id: "master-own-company-logo-01",
    docPage: "operations/organization/own-company/user",
    user: "admin",
    path: "/org/own-companies",
    steps: async (page) => {
      await page.getByText("シー・ケィ・ケー株式会社").first().click();
      await page
        .getByRole("tab", {
          name: text(currentLocale(), "master.ownCompanies.logo"),
        })
        .first()
        .click();
      await page
        .getByRole("button", {
          name: text(currentLocale(), "master.ownCompanies.uploadLogo"),
        })
        .first()
        .waitFor();
    },
  },
  {
    // 今日の一覧（持ち越し・作業中の印が出る）。日付欄だけが実時刻由来なので塗る。
    // 行はシードの計画（2026-07-21 / 07-22）が「持ち越し」として出る。
    id: "work-location-board-01",
    docPage: "operations/production/work-location-board/user",
    path: "/production/work-location-board",
    mask: ['[aria-label="日付"]'],
    steps: async (page) => {
      await page.getByText("NC旋盤 1号機").first().waitFor();
    },
  },
  {
    // 共有端末: 指示書スキャン（カメラと「番号で開く」）。カメラ映像は毎回変わるので
    // video を塗りつぶす（kiosk-login-01 と同じ）。
    id: "kiosk-wo-scan-01",
    mask: ["video", "text=/\\d+\\/\\d+\\(.\\) \\d+:\\d+/", "text=/作業 \\d+:\\d+/"],
    docPage: "operations/kiosk/wo-scan/user",
    app: "kiosk",
    path: "/login",
    steps: async (page) => {
      await kioskLogin(page);
      await page.goto("/wo-scan", { waitUntil: "networkidle" });
      await page.getByText("指示書の QR コードをスキャンしてください").first().waitFor();
    },
  },
  {
    // 共有端末: 読み取った指示書の工程（番号で開いた形 — QR と同じ画面）。
    // #9001 は撮影用シードの指示書（工程が複数あり、一部が進行中）。
    id: "kiosk-wo-scan-steps-01",
    mask: ["text=/\\d+\\/\\d+\\(.\\) \\d+:\\d+/", "text=/作業 \\d+:\\d+/"],
    docPage: "operations/kiosk/wo-scan/user",
    app: "kiosk",
    path: "/login",
    steps: async (page) => {
      await kioskLogin(page);
      await page.goto("/wo-scan/9001", { waitUntil: "networkidle" });
      await page.getByText(/完了 \d+ \/ \d+ 工程/).first().waitFor();
    },
  },
  {
    // 共有端末: 指示書一覧（承認済み・進行中。端末の拠点で絞る）
    id: "kiosk-wo-list-01",
    mask: ["text=/\\d+\\/\\d+\\(.\\) \\d+:\\d+/", "text=/作業 \\d+:\\d+/"],
    docPage: "operations/kiosk/wo-list/user",
    app: "kiosk",
    path: "/login",
    steps: async (page) => {
      await kioskLogin(page);
      await page.goto("/wo-list", { waitUntil: "networkidle" });
      await page.getByText(/指示書 #/).first().waitFor();
    },
  },
  {
    // 共有端末: 一覧から開いた指示書の工程（左上が「指示書一覧へ」になる）
    id: "kiosk-wo-list-steps-01",
    mask: ["text=/\\d+\\/\\d+\\(.\\) \\d+:\\d+/", "text=/作業 \\d+:\\d+/"],
    docPage: "operations/kiosk/wo-list/user",
    app: "kiosk",
    path: "/login",
    steps: async (page) => {
      await kioskLogin(page);
      await page.goto("/wo-list", { waitUntil: "networkidle" });
      await page.getByText(/指示書 #/).first().click();
      await page.waitForURL(/\/wo-scan\/\d+/);
      await page.getByText(/完了 \d+ \/ \d+ 工程/).first().waitFor();
    },
  },
  {
    // 工程実行画面の計画パネル — 工程納期の欄（未着手の工程 = 段加工検査。
    // 計画を触れる人にだけ出るので管理者で撮る）
    id: "work-order-step-due-date-01",
    docPage: "operations/production/work-order/user",
    user: "admin",
    path: "/production/work-orders/9001/steps/dc011000-0000-4000-8000-000000000005",
    steps: async (page) => {
      await page
        .getByText(text(currentLocale(), "production.stepDueDate.label"))
        .first()
        .waitFor();
    },
    highlight: [
      { text: text(currentLocale(), "production.stepDueDate.label"), exact: true },
    ],
  },
  {
    // 指示書の新規作成 — 「使える仕掛品」（在庫向け・超硬エンドミル φ6×60。
    // シードの仕掛品 #9001 未加工 2 本が「ちょうど」に出る）
    id: "work-order-wip-candidates-01",
    docPage: "operations/production/work-order/user",
    user: "admin",
    path: "/production/work-orders/new",
    steps: async (page) => {
      await page
        .getByText(
          text(currentLocale(), "common.forStockNoOrderLine"),
          { exact: true },
        )
        .click();
      const product = page.getByPlaceholder(
        text(currentLocale(), "common.searchByProductCodeOrName"),
      );
      await product.click();
      await product.fill("4枚刃 φ6×60");
      await page
        .getByRole("option", { name: /超硬エンドミル 4枚刃 φ6×60/ })
        .first()
        .click();
      await page.locator("[data-wip-group]").first().waitFor();
    },
    highlight: ["[data-wip-group]"],
  },
  {
    // 打ち切りのモーダル（実行はしない）— 進行中の製造分 #9001
    id: "work-order-abort-01",
    docPage: "operations/production/work-order/user",
    user: "admin",
    path: "/production/work-orders/9001",
    clip: ".mantine-Modal-content",
    steps: async (page) => {
      await page.getByRole("button", { name: "操作メニュー" }).first().click();
      await page.getByRole("menuitem", { name: "打ち切り" }).click();
      await page.getByRole("dialog").getByText("打ち切りの理由").first().waitFor();
    },
  },
  {
    // 在庫管理 — 仕掛品タブ（在庫に置いた仕掛品。経過日数は実時刻由来なので塗る）
    id: "inventory-wip-stock-01",
    docPage: "operations/inventory/inventory-management/user",
    path: "/inventory?tab=wip",
    mask: ["text=/^\\d+ 日$/"],
    steps: async (page) => {
      await page.locator("[data-wip-row]").first().waitFor();
    },
  },
  {
    // 未分類の仕掛品を分類するモーダル（実行はしない）
    id: "inventory-wip-classify-01",
    docPage: "operations/inventory/inventory-management/user",
    user: "admin",
    path: "/inventory?tab=wip",
    clip: ".mantine-Modal-content",
    steps: async (page) => {
      await page.getByRole("button", { name: "分類する" }).first().click();
      await page.getByRole("dialog").getByText("分類する数量").first().waitFor();
    },
  },
  // ── PDF（埋め込みプレビューは screenshots.spec.ts が 1 ページ目の画像に差し替える）──
  {
    id: "delivery-note-pdf-01",
    docPage: "operations/shipping/delivery-note/user",
    path: "/shipping/delivery-notes/DRN-202607-00001?tab=pdf",
    steps: async (page) => {
      await page.locator("iframe").first().waitFor();
    },
  },
  {
    id: "invoice-pdf-01",
    docPage: "operations/billing/invoice/user",
    path: "/billing/invoices/INV-202606-00001?tab=pdf",
    steps: async (page) => {
      await page.locator("iframe").first().waitFor();
    },
  },
  {
    // 承認済み（未着手）の設計依頼の帳票
    id: "design-request-pdf-01",
    docPage: "operations/production/design-request/user",
    path: "/production/design-requests/DSG-202607-00003?tab=pdf",
    // フッターに「出力: <今の時刻>」が刷られる — 撮るたびに変わるので消す
    pdfMaskBottom: 0.056,
    steps: async (page) => {
      await page.locator("iframe").first().waitFor();
    },
  },
  {
    // 手書き用の空欄シート — 画面に埋め込みが無いので PDF そのものを撮る
    id: "master-inspection-template-sheet-01",
    docPage: "operations/masters/inspection-template/user",
    path: "/master/inspection-templates/9102",
    pdf: "/api/pdf/inspection-sheet?templateId=9102",
  },
  // ── マスタ: 検査表テンプレート（MQ11）の追加分 ──────────────────────────────
  {
    // テンプレート情報タブの「参考画像」の欄（付け替えは master:UPDATE の人だけ）
    id: "master-inspection-template-image-01",
    docPage: "operations/masters/inspection-template/user",
    path: "/master/inspection-templates/9102",
    user: "admin",
    steps: async (page) => {
      await page.getByText("参考画像", { exact: true }).first().waitFor();
    },
    highlight: [{ text: "参考画像", exact: true }],
  },
  {
    id: "master-inspection-template-groups-01",
    docPage: "operations/masters/inspection-template/user",
    path: "/master/inspection-templates",
    user: "admin",
    steps: async (page) => {
      await page.getByRole("button", { name: "グループ管理" }).click();
      await page.getByRole("dialog").waitFor();
    },
  },
  {
    id: "master-inspection-template-transfer-01",
    docPage: "operations/masters/inspection-template/user",
    path: "/master/inspection-templates",
    user: "admin",
    steps: async (page) => {
      await page.getByRole("button", { name: "書き出し / 取込" }).click();
      await page.getByRole("dialog").getByText("JSON で書き出す").first().waitFor();
    },
  },
  // ── 共有端末: 追加分 ────────────────────────────────────────────────────────
  {
    // 上の帯の名前を押したメニュー（文字の大きさ・言語・ログアウト）
    id: "kiosk-header-menu-01",
    mask: ["text=/\\d+\\/\\d+\\(.\\) \\d+:\\d+/", "text=/作業 \\d+:\\d+/"],
    docPage: "operations/kiosk/start/user",
    app: "kiosk",
    path: "/login",
    fullPage: false,
    steps: async (page) => {
      await kioskLogin(page);
      await page.goto("/", { waitUntil: "networkidle" });
      await page.getByText("工程実行").first().waitFor();
      // 「ログアウト」はメニューの外（本人の欄）にもあるので、それを待っても
      // メニューが開いた証拠にならない — 水和の前に押すと開かないまま撮れていた。
      // メニューにしか無い「文字の大きさ」が出るまで押し直す。
      const menu = page.getByText("文字の大きさ").first();
      for (let i = 0; i < 5 && !(await menu.isVisible()); i++) {
        await page.getByRole("button", { name: "利用者" }).first().click();
        await menu.waitFor({ timeout: 2_000 }).catch(() => {});
      }
      await menu.waitFor();
    },
  },
  {
    // 工程の画面で「不良を記録」を開いたところ（段加工 = demo_shot が作業中）
    id: "kiosk-step-defect-01",
    mask: ["text=/\\d+\\/\\d+\\(.\\) \\d+:\\d+/", "text=/作業 \\d+:\\d+/"],
    docPage: "operations/kiosk/steps/user",
    app: "kiosk",
    path: "/login",
    steps: async (page) => {
      await kioskLogin(page);
      await page.goto("/steps/dc011000-0000-4000-8000-000000000004", { waitUntil: "networkidle" });
      await page.getByRole("button", { name: "不良を記録" }).first().click();
      await page.getByText("不良記録を保存").first().waitFor();
    },
  },
  {
    // 作業場所の工程 — 端末の既定の作業場所（NC旋盤 1号機）に待っている工程
    id: "kiosk-work-location-01",
    mask: ["text=/\\d+\\/\\d+\\(.\\) \\d+:\\d+/", "text=/作業 \\d+:\\d+/"],
    docPage: "operations/kiosk/work-location/user",
    app: "kiosk",
    path: "/login",
    steps: async (page) => {
      await kioskLogin(page);
      await page.goto("/work-location", { waitUntil: "networkidle" });
      await page.getByText("NC旋盤 1号機").first().waitFor();
    },
  },
  // ── 一般: 未処理一覧（GT11）────────────────────────────────────────────────
  {
    // 承認できる人（demo1）で開く — 承認依頼中のタブに書類が並ぶ
    id: "my-tasks-01",
    docPage: "operations/general/my-tasks/user",
    path: "/general/tasks",
    // 承認依頼中タブは「自分が承認する番の依頼」だけ（#1003）。管理者 demo1 は
    // デモの承認グループに居ないので空になる — グループに居る demo_shot で撮る。
    steps: async (page) => {
      await page.getByRole("tab", { name: /^承認依頼中/ }).click();
      // 作業予定タブ（隠れたまま DOM に残る）にも WOR 番号があるので、見えている方を待つ
      await page.getByText(anyDocNumber("WOR")).filter({ visible: true }).first().waitFor();
    },
  },
  // ── 販売: 注文明細（SO21）──────────────────────────────────────────────────
  {
    id: "order-line-list-01",
    docPage: "operations/sales/order-line/user",
    path: "/sales/order-lines",
    steps: async (page) => {
      await page.getByText(ANY_ORDER_LINE_NUMBER).first().waitFor();
    },
  },
  {
    id: "order-line-detail-01",
    docPage: "operations/sales/order-line/user",
    path: "/sales/order-lines",
    steps: async (page) => {
      await page.getByText(ANY_ORDER_LINE_NUMBER).first().click();
      await page.waitForURL(/\/sales\/order-lines\/[^/?]+$/);
      await page.getByText("手続き状況").first().waitFor();
    },
  },
  // ── 共有端末: 検査承認 / 最終検査（kiosk-shot-seed の指示書 #9005）─────────
  {
    id: "kiosk-step-inspection-approval-01",
    mask: ["text=/\\d+\\/\\d+\\(.\\) \\d+:\\d+/", "text=/作業 \\d+:\\d+/"],
    docPage: "operations/kiosk/steps/user",
    app: "kiosk",
    path: "/login",
    steps: async (page) => {
      await kioskLogin(page);
      await page.goto("/steps/dc015000-0000-4000-8000-000000000002", { waitUntil: "networkidle" });
      await page.getByText(/承認依頼中 \d+ 件/).first().waitFor();
    },
  },
  {
    id: "kiosk-step-final-inspection-01",
    mask: ["text=/\\d+\\/\\d+\\(.\\) \\d+:\\d+/", "text=/作業 \\d+:\\d+/"],
    docPage: "operations/kiosk/steps/user",
    app: "kiosk",
    path: "/login",
    steps: async (page) => {
      await kioskLogin(page);
      await page.goto("/steps/dc015000-0000-4000-8000-000000000003", { waitUntil: "networkidle" });
      await page.getByText("最終検査・出荷前確認").first().waitFor();
    },
  },
  // ── 一般: フォーム（GF11）/ 社内文書（GD11）— general-demo-seed ──────────
  {
    id: "forms-list-01",
    docPage: "operations/general/forms/user",
    path: "/general/forms",
    steps: async (page) => {
      await page.getByText("社員食堂アンケート").first().waitFor();
    },
  },
  {
    id: "forms-detail-01",
    docPage: "operations/general/forms/user",
    path: "/general/forms/DEMOFRM1",
    mask: ["text=/^https?:\\/\\/localhost:\\d+/"],
    steps: async (page) => {
      await page.getByText("満足度").first().waitFor();
    },
  },
  {
    // 回答タブ（回答 3 件 — 集計と書き出しの入口）
    id: "forms-responses-01",
    docPage: "operations/general/forms/user",
    path: "/general/forms/DEMOFRM1",
    // 共有 URL は撮影ポートで変わる（localhost:<SHOT_APP_PORT>）ので塗る
    mask: ["text=/^https?:\\/\\/localhost:\\d+/"],
    steps: async (page) => {
      await page.getByRole("tab", { name: /^回答/ }).click();
      await page.getByText(/FRM-\d{4}/).first().waitFor();
    },
  },
  {
    id: "internal-pages-list-01",
    docPage: "operations/general/internal-pages/user",
    path: "/general/documents",
    steps: async (page) => {
      await page.getByText("出荷前チェックの手順").first().waitFor();
    },
  },
  {
    id: "internal-page-detail-01",
    docPage: "operations/general/internal-pages/user",
    path: "/general/documents/DOC-202607-00001",
    steps: async (page) => {
      await page.getByText("φ0.6 以下は保護キャップ", { exact: false }).first().waitFor();
    },
  },
  {
    // 「⋯」のメニュー — アーカイブする（編集できる人 = demo1 で開く）
    id: "internal-page-archive-01",
    docPage: "operations/general/internal-pages/user",
    path: "/general/documents/DOC-202607-00001",
    user: "admin",
    steps: async (page) => {
      await page.getByRole("button", { name: "操作メニュー" }).first().click();
      await page.getByRole("menuitem", { name: "アーカイブする" }).waitFor();
    },
    highlight: [{ role: "menuitem", name: "アーカイブする" }],
  },
  {
    // アーカイブ済みの文書（公開のカードが出ない）
    id: "internal-page-archived-01",
    docPage: "operations/general/internal-pages/user",
    path: "/general/documents/DOC-202607-00002",
    steps: async (page) => {
      await page.getByText("緩衝材を詰める").first().waitFor();
    },
  },
  // ── 出荷: 出荷書の追加料金 / マスタ: 料金項目（MC11）─────────────────────
  {
    // 下書きの出荷書の概要タブ — 追加料金（送料 1 行）
    id: "delivery-order-charges-01",
    docPage: "operations/shipping/delivery-order/user",
    path: "/shipping/delivery-orders/DOR-202607-00004",
    steps: async (page) => {
      await page.getByText("○○運輸 元払い").first().waitFor();
    },
    highlight: [{ text: "○○運輸 元払い" }],
  },
  {
    id: "master-charge-item-list-01",
    docPage: "operations/masters/charge-item/user",
    path: "/master/charge-items",
    steps: async (page) => {
      await page.getByText("梱包料").first().waitFor();
    },
  },
  // ── 開発中の機能（env: "dev" — APP_ENV=dev の 2 本目のアプリで撮る）─────────
  // データは shared-db/sql/dev-features-demo-seed.sql。本番に出たら env を外す。
  {
    // XP11 取引先ポータル — アカウント一覧 + 書類リンク
    id: "portal-list-01",
    docPage: "operations/integrations/portal/user",
    path: "/integration/portal",
    user: "admin",
    env: "dev",
    steps: async (page) => {
      await page.getByText("田中 一郎").first().waitFor();
      await page.getByText("鈴木 花子").first().waitFor();
    },
  },
  {
    // XP11 アカウント詳細 — 共有範囲・発行済みのリンク・閲覧記録
    id: "portal-detail-01",
    docPage: "operations/integrations/portal/user",
    path: "/integration/portal/c9a00000-0000-4000-8000-000000000001",
    user: "admin",
    env: "dev",
    steps: async (page) => {
      await page.getByText("閲覧記録").first().waitFor();
      await page.getByText("203.0.113.24").first().waitFor();
    },
  },
  {
    // 書類詳細の「ポータル共有」タブ（請求書。見積書はデモの有効期限が過ぎていて出ない）
    id: "portal-share-01",
    docPage: "operations/integrations/portal/user",
    path: "/billing/invoices/INV-202606-00001?tab=portal",
    user: "admin",
    env: "dev",
    steps: async (page) => {
      await page.getByRole("button", { name: "リンクを発行" }).first().waitFor();
      await page.getByText("t***@d***.example").first().waitFor();
    },
  },
  {
    // XA11 API クライアント — 一覧（クライアント・トークン）
    id: "api-clients-list-01",
    docPage: "operations/integrations/external-api/user",
    path: "/integration/api-clients",
    user: "admin",
    env: "dev",
    steps: async (page) => {
      await page.getByText("販売管理システム連携").first().waitFor();
      await page.getByText("••••••q7Xa").first().waitFor();
    },
  },
  {
    // XA11 編集モーダル（説明・許可 IP 範囲・有効期限）
    id: "api-clients-edit-01",
    docPage: "operations/integrations/external-api/user",
    path: "/integration/api-clients",
    user: "admin",
    env: "dev",
    steps: async (page) => {
      await page.getByText("販売管理システム連携").first().waitFor();
      await page.getByRole("button", { name: "編集", exact: true }).first().click();
      await page.getByRole("dialog").getByText("API クライアントを編集").first().waitFor();
    },
  },
  {
    // KD11 端末 — 「ディスプレイ」タブ
    id: "kiosk-devices-displays-01",
    docPage: "operations/kiosk/kiosk-device/user",
    path: "/kiosk/devices",
    user: "admin",
    env: "dev",
    steps: async (page) => {
      await page.getByRole("tab", { name: "ディスプレイ" }).click();
      await page.getByText("第1工場 生産ボード").first().waitFor();
    },
  },
  {
    // KD11 ディスプレイの詳細 — 表示内容 / 設定 / 履歴
    id: "kiosk-display-detail-01",
    docPage: "operations/kiosk/kiosk-device/user",
    path: "/kiosk/devices/displays/c9a00000-0000-4000-8000-000000000201",
    user: "admin",
    env: "dev",
    steps: async (page) => {
      await page.getByText("第1工場 生産ボード").first().waitFor();
      await page.getByRole("tab", { name: "表示内容" }).first().waitFor();
    },
  },
  // ── ZL14 ログイン履歴: 1 人に絞る（ZU11 ユーザー詳細の「すべて見る」から）──
  {
    id: "login-history-user-01",
    docPage: "operations/system/login-history/user",
    path: "/settings/users?q=demo3",
    user: "admin",
    steps: async (page) => {
      await page.getByText("demo3", { exact: true }).first().click();
      await page.getByRole("link", { name: "ログイン履歴（ZL14）ですべて見る" }).click();
      await page.waitForURL(/\/settings\/login-history\?/);
      // 絞り込み欄に選んだ人の名前が出て、シードの 4 件が並ぶまで待つ
      await page.getByText("198.51.100.7").first().waitFor();
      // 選択欄は開いた直後に候補を取りに行き、その間だけ右端に読み込み中の印が
      // 回る。写ると撮るたびに画像が変わるので、消えるまで待つ。
      await page.waitForLoadState("networkidle");
      await page
        .locator(".mantine-InputWrapper-root:has(input[role=combobox]) .mantine-Loader-root")
        .waitFor({ state: "detached" });
    },
    // 上のまとめ（直近 24 時間の件数）は撮影中のログインで変わる
    mask: [".mantine-SimpleGrid-root"],
    highlight: [{ role: "combobox", name: "ユーザー" }],
  },
  {
    id: "analytics-sales-01",
    docPage: "analytics",
    path: "https://bi.ckk-tool.co.jp/dashboard/4-受注-売上",
    external: true,
  },
  {
    id: "analytics-production-01",
    docPage: "analytics",
    path: "https://bi.ckk-tool.co.jp/dashboard/5-生産進捗",
    external: true,
  },
  {
    id: "analytics-billing-01",
    docPage: "analytics",
    path: "https://bi.ckk-tool.co.jp/dashboard/6-請求",
    external: true,
  },
  {
    id: "analytics-inventory-01",
    docPage: "analytics",
    path: "https://bi.ckk-tool.co.jp/dashboard/7-在庫",
    external: true,
  },
  {
    id: "analytics-labor-01",
    docPage: "analytics",
    path: "https://bi.ckk-tool.co.jp/dashboard/3-労務分析",
    external: true,
  },
];
