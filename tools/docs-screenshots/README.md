# docs-screenshots — マニュアル用スクリーンショット自動撮影

`/manual`（fumadocs）に載せるスクリーンショットを、**ローカル一時 DB + 固定シード
+ Playwright** で決定的に撮影するパイプライン。共有 dev DB には一切触れない。

## 前提

- Docker（一時 Postgres `groonga/pgroonga:4.0.6-alpine-17` を起動する）
- pnpm（このディレクトリは独立パッケージ — リポジトリの pnpm workspace 外）
- 初回のみ: `pnpm install && pnpm exec playwright install chromium`

> **同じマシンで別のワークツリーが撮っているときは、ポートとコンテナ名を
> まとめて変える。** 既定値のままだと、後始末（`docker rm -f`）が名前だけで
> 相手を決めるので、**相手の DB を消す**。
>
> ```bash
> SHOT_DB_CONTAINER=ckk-shots-db-2 SHOT_DB_PORT=55433 \
>   SHOT_APP_PORT=3110 SHOT_KIOSK_PORT=3111 SHOT_GOTENBERG_PORT=3112 pnpm docs:shots
> ```
>
> PDF タブを撮るために **Gotenberg も一緒に起動する**（`<SHOT_DB_CONTAINER>-gotenberg`、
> 既定 :3102）。以前は起動しておらず、PDF の画像が「PDF generation failed」のまま
> コミットされていた。

## 使い方

```bash
cd tools/docs-screenshots
pnpm install --ignore-workspace   # 初回（このディレクトリは pnpm workspace 外）
pnpm docs:shots              # 全撮影: DB 起動→シード→build→撮影→lint→破棄
pnpm docs:verify             # 決定性確認: 撮り直して pixelmatch (diff < 0.1%)
pnpm docs:lint               # マニュアル ↔ manifest ↔ PNG の整合性チェックのみ
pnpm docs:seed               # DB 起動 + シードだけして残す（手動確認用）

# 1 枚だけ撮り直す（ラッパ経由だと -- の扱いで引数がずれるので直に呼ぶ）
pnpm exec tsx scripts/orchestrate.ts --only login-01
```

### データモデルに追随していないシードがあるとき

`--skip-seed <file[,file]>` で特定のデモシードを飛ばせる（部分名一致）。
**既定では全部流す** — 飛ばしたシードに依存する画面は当然撮れないので、
それに依存しない画面を撮り直すときの逃げ道として使う。

```bash
pnpm exec tsx scripts/orchestrate.ts --only profile-preferences-01 \
  --skip-seed production-demo-seed.sql
```

> スキーマやテーブル名が変わったら、**シードとマニフェストの両方**が置き去りに
> なる。シードは psql のエラーですぐ分かるが、マニフェストの `steps`（ラベル待ち・
> クエリパラメータ）は 60 秒タイムアウトで初めて気づくので、UI 文言を変えたら
> `pnpm docs:shots` を通しておくこと。過去に order_lines 統合と承認フロー刷新で
> 両方が同時に腐り、しばらく撮影自体ができなくなっていた。

**PNG は git に入れない。** 手元では `tools/docs-screenshots/.shots-out/`（`--out` で
変えられる・.gitignore 済み）に書き出す。環境で配る画像は、デプロイの後で Coolify の
`manual-screenshots-dev` / `-main` が撮る（`coolify/apps/manual-screenshots/README.md`）。
マニュアルの本文は従来どおり `./assets/screenshots/<id>.png` と書き、ビルドのときに
`/manual-media/shots/<id>.png` の URL へ置き換わる（nextjs-web
`src/lib/remark-manual-screenshots.ts`）。画像がまだ無い環境では「準備中」の代わりの
画像が出る。撮った画像を手元のマニュアルで見るには、nextjs-web を
`MANUAL_SHOT_DIR=$PWD/.shots-out` で起動する（`--locales` で撮ると manifest.json も書く）。

以前は PNG をコミットしていたが、撮り直すたびに 80 MB 前後が履歴に積もり、
2026-12 には履歴の 300 MB 超を占めてデプロイの clone を遅くしていたので、
履歴ごと消した。

## 通し確認（smoke-flows.ts）

撮影とは別に、**画面を実際に操作して通しで確かめる**ための使い捨てスクリプト。
この仕組み（一時 DB + 本番ビルド + Playwright）がそのまま使えるので同居させている。
CI では動かさない — 実行するのは人が「今の変更を通しで見たい」ときだけ。

```bash
pnpm docs:seed                      # 一時 DB を起動したまま残す
cd ../../coolify/apps/nextjs-web && pnpm build
DATABASE_URL="postgresql://postgres:shots@127.0.0.1:55432/ckk" \
  AUTH_SECRET="docs-screenshots-fixed-secret-not-production" \
  AUTH_URL="http://localhost:3100" NODE_ENV=production \
  pnpm exec next start -p 3100 &
cd - && pnpm exec tsx smoke-flows.ts   # PASS/FAIL を並べて表示
docker rm -f ckk-shots-db              # 後始末
```

いま見ているもの:

- タブ（`AppTabs`）が幅に収まらないときだけドロップダウンへ畳み、広げると戻る
- 未処理一覧 (GT11) のタブ表示設定が保存され、隠したタブの URL でも空にならない
- 申請・報告フォームの完了通知 — 共有設定で「完了通知」を付ける → 別の人が提出 →
  GT11「完了した申請」に未読で出る → 開くと既読になる
- 多言語の名称欄（`LocalizedTextInput`）— 打った文字がそのまま欄に入り、日本語も
  他言語も保存される（OL11 作業場所・地域）。`jaProps.onChange` は**値ではなく
  イベント**を受け取るので、`onChange: setNameJa` と書くと欄が `[object Object]`
  になり保存が落ちる（実際に起きた）
- OL11 作業場所が携帯幅（390px）で読める — 6 列の表は 1 行 = 1 件へ、4 つのボタン列は
  「⋯」へ畳み、広げれば表に戻る（判断は端末ではなく**幅**）

**書き足すときの約束**: 落ちたときに何が起きたかが分かるよう、`check()` の第 3 引数に
実測値（URL・幅・ラベル）を渡すこと。合否だけだと原因を追えない。


### URL に載せる画面状態（e2e-url-state.ts）

`hooks/useUrlState.ts`（中身は nuqs）の通し確認。**日本語入力の変換中に検索欄が
壊れない**ことを、CDP の `Input.imeSetComposition` で実際の変換を起こして見る
（Playwright の `keyboard.type` は composition を起こさないので素通りする）。
ほかに ページのリセット・既定値の省略・共有リンクの `sort` / `tab`・戻る・
server モードの RSC 再取得。DB には何も書かないので何度流してもよい。

```bash
APP_URL=http://localhost:3100 pnpm exec tsx e2e-url-state.ts
```

このフックか nuqs の版を触ったら流すこと。

### クライアントが取りに行く読み取り（e2e-client-reads.ts）

TanStack Query に載せた 4 か所（SearchSelect / F4 / ファイル管理 / 版の確認）の
通し確認。応答をわざと遅らせて、**打鍵の追い越しで古い結果が残らない**ことと、
**一度引いた入力がキャッシュから即座に出る**ことを見る。ほかに、置いている間は
検索しに行かない・F4 は検索ボタンでだけ引く・管理者にアップロードが出る。
DB には何も書かない。

```bash
APP_URL=http://localhost:3100 pnpm exec tsx e2e-client-reads.ts
```

## 全画面の読み込み確認（e2e:pages）

**「全部の画面がエラー無しに開く」を合否で言う**試験（`page-load.spec.ts`）。
単体試験は純ロジックしか見ず、`pnpm build` は型とバンドルしか見ないので、
「ページを開いたら RSC が throw する / hydration が割れる / 翻訳鍵が無い /
移設したパスが 404」は実際に開くまで分からない。`audit-crawl.ts`（診断・報告）と
同じ巡り方を Playwright の 1 画面 = 1 テストに落としたもの。

```bash
pnpm e2e:pages                 # 使い捨て DB → シード → build → 起動 → 試験 → 破棄
pnpm e2e:pages -- --no-build   # .next が最新ならビルドを飛ばす
pnpm e2e:pages -- --reuse      # APP_URL（既定 :3100）の起動済みスタックに対して試験だけ
```

巡る対象は 3 種: `src/app/(dashboard)/**/page.tsx` の静的ルート全部、
`manifest.ts` の撮影パス（固定シードの実データを指す詳細・編集・タブ付き URL）、
各一覧の先頭行から着く詳細とその `/edit`。1 画面ごとに HTTP 4xx/5xx・/login への
弾き・pageerror・console.error・本文の `MISSING_MESSAGE` / `[object Object]` /
`Invalid Date` / `NaN` / `undefined` を見る。データ由来で常に出るノイズ
（写真の無いデモユーザーの avatar 404 など）は spec の `IGNORE_CONSOLE` に理由付きで置く。

既定の名前・ポートは撮影と**わざと違える**（`ckk-pages-db` / DB :55452 / app :3120）
— 同じ機械で別のワークツリーが撮影中でも互いのコンテナを消さないため。
結果は `/tmp/page-load-report.json`（`PAGES_REPORT` で変更可）。

## 機能ごとの通し確認と画面の記録（scenarios）

**1 つの機能が、実際の画面でそう動くこと**を確かめ、**手順ごとの画面を残す**。
合否だけでなく、人（と AI）が後から目で見て確かめるためのもの。

```bash
pnpm scenarios                      # 全部を並列に（既定 4 並列）→ .verify-out/scenarios/index.html
pnpm scenarios --only a,b           # その id だけ（他の前回結果はレポートに残る）
pnpm scenarios --no-build           # .next が今の変更で作られているとき
pnpm scenarios --list               # 登録されている id
pnpm scenarios --inline             # 画像を埋め込んだ 1 ファイル（report.html）も書く
pnpm scenarios --serve --only <id>  # 走らせずに、その 1 本ぶんの DB とアプリだけ立てて待つ
```

仕組み（`scripts/scenarios.ts`）:

1. ひな形の DB を 1 つ用意する（使い捨て Postgres + デモシード。起動済みなら使い回す —
   マイグレーションやシードを変えたら `--fresh`）
2. シナリオ 1 本ごとに `CREATE DATABASE … TEMPLATE` で**複製**し、その DB に向けた
   アプリを空きポートで起動して走らせ、終わったら消す

だから各シナリオは**シード直後の状態から始まり、互いに独立**で、並列に走らせても
何度流しても同じ結果になる（複製は 1 秒かからない）。`pdf: true` のシナリオがあれば
Gotenberg も起動し、PDF を実際に描いて 1 ページ目を画像にする（要 `pdftotext` / `gs`）。
`kiosk: true` なら共有端末アプリも同じ DB で起動する。`storage: true` なら
ファイルの保存先（SeaweedFS）の代わりにメモリだけの Filer もどき（PUT / GET / HEAD /
DELETE）を 1 本ごとに立てて `SEAWEED_FILER_URL` を渡す — 画像のアップロード
（社印・ロゴ）から PDF に刷られるまでを通しで確かめられる。無ければ保存先は無く、
アップロードは失敗する。

書き方（`scenarios/<id>.ts` → 分野ごとの `scenarios/group-*.ts` に登録）:

```ts
export const markingNumber: Scenario = {
  id: "marking-number",
  title: "印字通し番号 — 確定で採番される",
  feature: "A 印字通し番号 (#974)",
  user: "staff",                       // staff = demo2 / approver = demo_shot / admin = demo1
  fixtures: ["scenarios/fixtures/marking-number.sql"],  // この 1 本の DB にだけ流す SQL（任意）
  steps: [
    {
      caption: "注文請書を確定する — 明細ごとに印字番号が振られる",
      run: async (s) => {
        await s.goto("/sales/order-acceptances/…");
        await s.click(s.page.getByRole("button", { name: "確定", exact: true }));
        await s.shot("確定の確認");                       // 途中の画面を撮る
        s.check("印字番号は 200000 から", s.sql("select …") === "200000", s.sql("select …"));
      },
    },
  ],
};
```

`s` は `Walk`（`click` / `fill` / `pick` / `pickDate` / `menu` / `see` / `switchUser` …）に
`shot` / `check` / `checkVisible` / `sql` / `sqlRows` / `sqlExec` / `pdf` / `openKiosk` を
足したもの（`scenarios/scn.ts`）。決まりごと:

- **手順の終わりには自動で 1 枚撮る。** 途中（入力し終えたフォーム・開いたモーダル）を
  見せたいときだけ `s.shot("ラベル")`。
- **`s.check` は落ちても止めない**（1 回で問題を全部並べる）。第 3 引数に実測値を渡す。
  先へ進めないときは throw する（`s.see` は出なければ throw）— 残りの手順は skipped。
- **確かめる対象の操作は画面で行う。** 準備（別の法人・在庫・進んだ状態の指示書）は
  fixtures の SQL でよいが、機能そのものを SQL で済ませない。
- 番号は決め打ちしない（`doc-number.ts` の `docNumber("QOT")` / `docUrl(…)`）。
- **不具合を見つけたら、正しい挙動を確かめる check のまま残す**（通るように弱めない）。
- 既存の `e2e-*.ts` は `kind: "script"` で 1 本として登録できる（標準出力の
  `PASS` / `FAIL` 行と `SHOT_DIR` の画像を拾う）。

出力は `.verify-out/scenarios/<id>/`（`NN.jpg`・`result.json`・`run.log`・`app.log`・
止まった手順の `step-N-aria.txt`）。CI では動かさない — 直したあと人が流して見る。

## 業務の通し操作と動画（walk:check / docs:videos）

販売 / 購買 / 生産 / 出荷 / 請求 の流れを、マニュアルのプロセス編と同じ順に
**実際に画面で最後まで行う**（書類を作り、承認を依頼し、別の人が承認し、出荷し、
請求書を出す）。1 本 = プロセス編の 1 ページ（`walkthroughs/<分野>.ts`）。

同じ 1 本を 2 通りに走らせる:

```bash
pnpm walk:check                       # 検査 — 待たずに走らせ、止まれば落ちる（約 1 分 + ビルド）
pnpm docs:videos --out /tmp/videos    # 録画 — 人が追える速さで走らせ、動画を書き出す（約 10 分 + ビルド）
pnpm docs:videos --only process-sales # 1 本だけ撮り直す（他は前回のものを残す）
```

どちらも 使い捨て DB を立ててシード → 本番ビルド → 起動 → 実行 → 全部破棄、まで
1 コマンドで行う（`scripts/walkthroughs.ts`。既定は `ckk-walk-db` / DB :55462 /
app :3130）。`--reuse` は起動済みのスタックに対して走らせるが、**DB はシード直後で
あること** — 通し操作は書類を作って先へ進めるので、同じ DB で 2 回目は通らない。

**動画は検査の録画そのもの**なので、「動画では動くのに実際は壊れている」も
「検査は通るのに動画が古い手順」も起きない。録画用の「間」・カーソル・赤枠は
`walkthroughs/walk.ts` だけが持ち、各ウォークスルーは操作の内容しか書かない
（`w.click` / `w.fill` / `w.pick` / `w.menu` / `w.see` / `w.say` / `w.switchUser`）。

| | check | record |
|---|---|---|
| どこで | CI の `walkthroughs` ジョブ（**昇格 PR では必ず**）・`pnpm check` | Coolify の `manual-videos-*` アプリ・手元 |
| 速さ | 待たない | カーソルを動かし、赤枠で示し、一呼吸おく |
| 残すもの | 落ちたときだけ 画面・動画・トレース（`test-results/walkthroughs/`） | `<id>.webm` / `<id>.vtt`（字幕 = 手順）/ `<id>.jpg` / `manifest.json` |

**動画は git に入れない。** 録画のたびにバイト列が変わるので、入れると撮り直すたびに
リポジトリが数 MB ずつ育つ。リポジトリにあるのはスクリプトだけで、動画はデプロイ時に
録る（`coolify/apps/manual-videos/`）。

決まりごと:

- **画面だけで操作する。** SQL で状態を作らない（下の e2e-*.ts は承認や出荷書の作成を
  `docker exec psql` で済ませているが、動画は実際の押し方を見せるものなので近道を
  すると嘘になる）。始まりの状態が足りないときはデモシードを直す。
- **依頼する人と承認する人を分ける。** 担当者 = `demo2`（承認グループに居ない）、
  承認者 = `demo_shot`。`w.switchUser` は cookie を差し替えるだけでログイン画面を
  通さない（ログインは 15 分に 5 回失敗で締め出される）。
- **日付は「今日」か「来月の N 日」**（`w.pickDate`）。固定の年月日を書くと、いつか
  過去の日付になって検証で弾かれる。
- **状態が変わったことを確かめてから次へ進む。** 押した直後に画面のどこかにある語
  （手続き状況の段の名前など）を待つと、サーバーの処理が終わる前に通ってしまう。
  状態バッジの語（`承認済` を完全一致で、など）か、その状態でしか出ない文を待つ。
- 5 本は互いに独立（前の 1 本が作った書類を次の 1 本は使わない）。1 本だけ撮り直せる
  ようにするためと、1 本が落ちても後ろが巻き添えにならないようにするため。
- 字幕は日本語。利用者に見える文言なので用語は `_specs/i18n-glossary.md` に従う。
  字幕には 2 種類ある:
  - **手順の見出し**（`caption`）— 章の題にもなる。「何をするか — なぜ・何が起きるか」
  - **案内**（`await w.say("…")`）— **操作の前に**呼ぶ。「この欄には何を入れるか」と
    「別の場合はどうなるか」（価格表に無い製品・ユーザー直送・一部だけ届いた … ）を言う。
    1 枚 2 行まで。録画では読む時間だけ待ち、check では待たない。
  案内の中身は**操作方法のページの入力欄の説明**（`### 見出し [#field-x]` の最初の段落）
  から取る — 動画だけが別のことを言わないように。画面で確かめていないことは書かない。
- プレビュー（再生する前の画像）は、題と手順の一覧を書いたタイトルカード。録画の
  途中の画面は使わない（何の動画かが分からない）。`walkthroughs.spec.ts` が録画とは
  別のコンテキストで描く。

足すとき: `walkthroughs/<id>.ts` を書いて `walkthroughs/index.ts` に登録 →
`WALK_DEBUG=1` を付けて走らせると、止まった画面の構造（aria スナップショット）が
端末に出る → マニュアルのページの frontmatter `videos:` に id を足す。

## 撮影の追加手順

1. `manifest.ts` にエントリを足す（`id` / `docPage` / `path` / 必要なら `steps`）。
2. マニュアルページ（`content/manual/**.md`）に以下を書く:
   - frontmatter: `screenshots: [<id>]`
   - 本文: `![説明](./assets/screenshots/<id>.png)`（ページ位置に応じた相対パス）
3. `pnpm docs:shots:one -- --only <id>` で撮れることを手元で確かめる（PNG は
   `.shots-out/` に出る。コミットしない）。
4. `pnpm docs:lint` が通ることを確認してコミット（manifest.ts と本文だけ）。
5. merge のあと `coolify/platform/deploy.sh manual-screenshots-dev` で環境の画像を
   撮り直す（manifest.ts の変更で自動でも起動する）。

> 本文の参照とマニフェスト登録はどちらが先でも構いません。ビルドは画像ファイルを
> 必要としない（参照は URL に置き換わる）ので、撮る前でもビルドは通り、画面には
> 「準備中」の代わりの画像が出ます。

## 開発中の機能を撮る（manifest の `env: "dev"`）

撮影の既定は **APP_ENV=main**（本番の見た目・リリース済みアプリだけ）。そのため
`coolify/apps/nextjs-web/src/config/dev-features.json` が dev に閉じている機能
（取引先ポータル XP11 と書類の「ポータル共有」タブ / API クライアント XA11 /
KD11 の「ディスプレイ」タブ）は、そのままでは 404 か非表示になって撮れない。

そういう 1 枚には manifest に `env: "dev"` を書く:

```ts
{ id: "portal-list-01", docPage: "…", path: "/integration/portal", user: "admin", env: "dev" }
```

- orchestrate は、今回撮るエントリに `env: "dev"` が 1 枚でもあるときだけ、同じ
  ビルドから **2 本目の nextjs-web を APP_ENV=dev で起動する**
  （`SHOT_DEV_APP_PORT`、既定 3103。外から渡すなら `DEV_APP_URL`）。無ければ起動
  しない — 既定の撮影の挙動も所要時間も変わらない。
- 撮影側（`screenshots.spec.ts` `DEV_LOOK_CSS`）が **開発環境バー（オレンジの帯）を
  消し、ヘッダーの高さを main と同じに戻す**ので、画像は main と見分けがつかない。
  dev と main で違うのはほかにホーム画面の「未リリース」印だけなので、**ホームは
  dev で撮らないこと**。
- dev のアプリには撮影用の固定 `SETTINGS_ENCRYPTION_KEY` を渡す（外向き Webhook の
  「暗号鍵が設定されていません」警告を出さないため）。main には渡さない。
- データは `shared-db/sql/dev-features-demo-seed.sql`（ポータルのアカウント・共有範囲・
  書類リンク・閲覧記録 / API クライアント 2 件とトークン / ディスプレイ 2 台）。
- `--reuse` で撮るときは、dev のアプリも自分で立てておく（`APP_ENV=dev`・同じ
  `DATABASE_URL`・`AUTH_URL=http://localhost:<SHOT_DEV_APP_PORT>`）。cookie は
  ポートを区別しないので、ログインは main 側のものがそのまま効く。
- その機能が本番に出たら（`dev-features.json` の `environments` に main が入ったら）
  `env: "dev"` を外す。
- `content/internal/`（管理マニュアル）にはスクリーンショットの仕組みが無い
  （lint も対象外）。ディスプレイの画像は操作マニュアル（KD11）側に載せている。

## Metabase ダッシュボードの撮影（`analytics.md` 用）

`content/manual/analytics.md`（分析ダッシュボード / CKK 業務・労務分析）の
スクリーンショットだけは別枠。Metabase は nextjs-web の外の別アプリなので
manifest.ts / Playwright の通常フロー（本文 §撮影の追加手順）には乗らず、
`scripts/metabase-demo-shots.sh` が単独で完結する:

```bash
cd tools/docs-screenshots
pnpm exec playwright install chromium   # 初回のみ
# ckk-db-dev の実コンテナ名（Coolify のハッシュ名 — 取り方はスクリプト冒頭）
CKK_DB_DEV_CONTAINER=<name> \
  SHOT_DB_CONTAINER=ckk-mbshots-db SHOT_DB_PORT=55472 MB_PORT=3043 \
  scripts/metabase-demo-shots.sh
```

コンテナ名・ポートは全部上書きできる（`SHOT_DB_CONTAINER` / `SHOT_DB_PORT` /
`MB_PORT`、Metabase 側は `<SHOT_DB_CONTAINER>-mb` / `-mb-db` / `-net`）。
既定の `ckk-shots-db` は他のワークツリーの `docs:shots` と同じ名前で、互いに
`docker rm` し合うので、並行作業中は必ず別の名前を渡すこと。

**本物の bi.ckk-tool.co.jp には一切触れない。** 使い捨ての Postgres（`pnpm
docs:seed` と同じ仕組み）+ 使い捨ての `metabase/metabase:v0.63.14` コンテナを
ローカルに立て、analytics ビュー・grants・JA ラベルを適用し、
`coolify/common/metabase/build-business-dashboards.py` で CKK 業務の 4 枚を、
`scripts/metabase-demo-build.py` 内で労務分析の 1 枚（3 カード・フィルタ 3 つ —
本番と同じ）を組み立てて
撮影し、コンテナを破棄する。労務（`kot` スキーマ）は Prisma 管理外で本番
（ckk-db-main）にしか実データが無いため、`scripts/metabase-kot-demo-seed.sql`
が実物の DDL（`pg_dump --schema-only`）だけを流用し、社員・勤怠は完全に架空の
値を入れる — 実在する社員は 1 人も出てこない。

ダッシュボード（カード構成・フィルタ）が本番で変わったら、このスクリプトも
追随が要る。特に労務分析はビルドスクリプトを持たないぶん `scripts/
metabase-demo-build.py` の `build_labor_dashboard()`（カード・配置・`LABOR_P_*`
フィルタ）を直接書き換える。本番の実際の構成は管理者 API キー（Keychain
`ckk-metabase-admin-api-key`）で **GET だけ** — `/api/dashboard/<id>`（配置・
フィルタ・配線）と `/api/card/<id>`（クエリ）— を読んで確かめる（2026-11 に
この方法で照合済み）。

## 決定性の設計

- **DB**: 毎回 tmpfs の使い捨て Postgres に `prisma migrate deploy` + シード SQL
  （`shared-db/sql/*-seed.sql` + `screenshot-user-seed.sql`）+ レガシー import
  （BP マスタ ~29KB）。データは毎回同一。
- **ユーザー**: `demo_shot` / `shot2026`（`screenshot-user-seed.sql`、固定 UUID、
  staff ロール = system/kiosk 以外の全 READ）。ログインは 1 回だけ行い
  storageState を再利用（アプリに 5 回失敗/15 分のレートリミットがあるため）。
- **画像の高さ**: **全高（ページ全体）が既定**。表示領域ぶん（1440×900）だと
  折り返しより下が切れ、詳細画面のタブ・明細表・フォームの後半が写らなかった。
  全高で撮るために撮影直前に 2 つ手当てをしている（`screenshots.spec.ts`）:
  (1) 表示領域ぶんずつ一度スクロールして、`useInView` で止めてある遅延読み込み
  （設計図ビューアの 3D / PDF / 画像）を起こしてから先頭へ戻す — Chromium の
  全高撮影は表示領域を広げるだけで **IntersectionObserver を発火させない**;
  (2) 固定フッターを隠す — `position: fixed` は表示領域の位置に焼き込まれるため、
  そのままだと画像の途中に横帯が残る（ヘッダーは `top: 0` なので先頭に 1 回
  出るだけで正しい）。表示領域ぶんで撮りたい 1 枚があれば manifest に
  `fullPage: false` を書く（いまは 0 枚）。`clip` 指定の 3 枚（印刷シート・
  モーダル 2 つ）は要素ごと撮るのでこの手当ての対象外。
- **描画**: viewport 1440×900 @2x / ja-JP / Asia/Tokyo / ライト固定 /
  `reducedMotion: reduce`（Mantine は theme.respectReducedMotion: true で対応）/
  `animations: "disabled"` / `caret: "hide"` / workers 1。
- **「今日」問題**: シードの日付は固定だが、日付ピッカー既定値・「今月」見出し
  などは実行日で変わる。そういう画面は `clip` で外すか `mask` に領域を入れる。
  `page.clock` はクライアント側の時計しか固定できない（SSR の日付には効かない）
  ことに注意。
- **検証**: `docs:verify` が撮り直し → 前に撮った PNG（既定は `.shots-out/`、
  `--against <dir>` で変えられる — サーバーの `~/manual-screenshots/dev` を写して渡す）と
  pixelmatch。1 枚でも diff ≥ 0.1% なら fail。

## 既知の制約

- 生 Markdown 配信（`/manual/<lang>/<slug>.md`）では画像が `__img0` プレース
  ホルダになる（fumadocs の processed markdown 仕様 — 画像はビルド時に静的
  import へ変換されるため）。LLM 用途ではテキストが主なので許容。
- en/zh のマニュアルページも同じ ja UI のスクリーンショットを参照する。

## 実機巡回（audit-crawl.ts）

全画面を機械的に回して、**単体テストでは捕まらない種類の欠陥**を集める:
ナビゲーションの HTTP 状態 / `pageerror`（ハイドレーション不一致など）/
`console.error` / 横スクロール（1280px と 375px）/ 本文への "undefined・NaN・
Invalid Date" の混入 / 名前の無いボタン / ラベルの無い入力欄 / 見出しの無い画面 /
44px 未満の押す的（共有端末と工程実行）。2026-09-09 の診断で、畳んだ AppTabs の
横スクロール（20 画面）と価格表の「Invalid Date」はこれでしか見つからなかった。

```bash
pnpm docs:seed
docker exec -i ckk-shots-db psql -U postgres -d ckk -f - < e2e-kiosk-fixtures.sql
# web :3100 / kiosk :3101 を本番ビルドで起動（上と同じ env。kiosk は
# NEXT_PUBLIC_APP_VERSION を**ビルド時と起動時で揃える** — 揃わないと
# フッターのバージョン文字列がサーバーとクライアントで食い違い、全画面で
# React #418 が出る。実機では Dockerfile の ARG で揃っている）
pnpm exec tsx audit-crawl.ts            # 両方。--web / --kiosk で片方だけ
```

結果は標準出力の要約と `/tmp/audit-crawl-{web,kiosk}.json`。Gotenberg / SeaweedFS が
無いので PDF プレビューと図面サムネイルの 502/404 は出る（環境）。

**通し確認 4 本（検査承認 / 出荷+最終検査 / 在庫不足の出荷 / smoke-flows）は
「1 回の種に 1 回だけ」。**
2 回目は状態が残って落ちる — 検査承認は 1 回目で承認を消費し、出荷は工程を進め、
在庫不足の出荷は出荷書を出荷済にし、smoke-flows は列設定を保存する。落ちたら
中身を疑う前に `docker rm -f ckk-shots-db` → `pnpm docs:seed` から作り直すこと。
`e2e-shipping-and-final-inspection.ts` は `e2e-fixtures.sql`、
`e2e-kiosk-inspection-approval.ts` は `e2e-kiosk-fixtures.sql`、
`e2e-ship-shortage.ts` は `e2e-ship-shortage-fixtures.sql` が**必須**。
**`e2e-regrind.ts` だけは自分で fixtures を流し直す**ので、何度でも続けて回せる
（前の実行が作った指示書が残っていると受注残が 0 になり、本題と関係ない
落ち方をするため — 実際に踏んだ）。

### 在庫が足りないまま出荷する（e2e-ship-shortage.ts）

出荷を押したときに出る「在庫が足りません」の確認と、そのまま出したときの
台帳（マイナス・伝票の備考）を、実際に操作して確かめる。**デモシードには
在庫の足りない確定済み出荷書が無い**ので、fixtures が 1 通だけ作る
（品目 9003 × 実在しないロット 9999 × 4 本 — 利用者が dev で踏んだ形）。

```
SHOT_DB_CONTAINER=ckk-ship-db SHOT_DB_PORT=55443 pnpm docs:seed
docker exec -i ckk-ship-db psql -U postgres -d ckk -f - < e2e-ship-shortage-fixtures.sql
# nextjs-web を同じ DATABASE_URL で本番ビルドして :3105 で起動（APP_ENV=dev）
APP_URL=http://localhost:3105 pnpm exec tsx e2e-ship-shortage.ts
```

見ているのは 13 点 — 足りないときにダイアログが出る / 品目と不足数が出る /
「在庫を見る」が IS21 を品目つきで指す / やめると出荷されない / 出すと出荷され
注意が残る / バケットがマイナスになり伝票に「在庫不足のまま出庫」が 1 行立つ /
足りているときはダイアログが出ず、普通に減る。

### 工程マスタの「使える指示書種別」（e2e-process-step-types.ts）

どの工程をどの種別の指示書に載せられるかは**工程マスタ (MR11) が持つ**
（`process_step_catalog.allowed_work_order_types`）。単体試験は純関数
（`stepAllowedForType`）しか見られないので、「マスタを変えたら指示書ビルダーの
候補が変わる」という一連はここでしか確かめられない。

```
SHOT_DB_CONTAINER=ckk-wotype-db SHOT_DB_PORT=55492 pnpm docs:seed
# nextjs-web を同じ DATABASE_URL で本番ビルドして :3126 で起動（APP_ENV=dev）
APP_URL=http://localhost:3126 SHOT_DB_CONTAINER=ckk-wotype-db \
  pnpm exec tsx e2e-process-step-types.ts
```

見ているのは 8 点 — 一覧が指示書種別で絞れる / 編集画面に 3 つのチェックボックスが
出る / **開始工程（製品出し（在庫））は選べず理由が出る** / 変更前は再研磨の候補に
円筒加工が無い / 保存すると行に入る / **設定を変えると再研磨の候補に円筒加工が出る**
/ 1 つも選ばずには保存できない / 画面にエラーが無い。

**fixtures は自分で流し直す**（先頭で 円筒加工 を既定へ戻す）ので何度でも続けて
回せる — 戻さないと 2 回目から「変更前」の検査が本題と関係なく落ちる。

**候補の照合はラベルの先頭の語で行う。** 工程の候補は「工程名 + バッジ（同期 /
社内 / 要: …）」というラベルなので、`getByRole("checkbox", { name, exact: true })`
は**必ず 0 件になる** — 0 件を「出ていない」と読むと、本当は出ている工程まで
「出ていない」と判定して試験が嘘をつく（実際に一度そうなった）。

### 再研磨（e2e-regrind.ts）

顧客の工具を預かって研ぎ直す一連（再研磨品目 + 他社製品 → 再研磨の明細 → 指示書 →
製品受入 → 完了 → 出荷 → 請求単価）を、画面から操作して確かめる。**見たいのは台帳** —
顧客の物が自社在庫に化けないこと — で、台帳は画面に出ないので 1 手ごとに SQL で裏を取る。
デモシードには再研磨品目も他社製品も再研磨工程リストも再研磨の明細も無いので
fixtures が作る。

再研磨の明細は**品目を 2 つ指す**（値段は役務、在庫と出荷は工具）ので、fixtures も
2 行作る: 再研磨品目 9102（標準価格 ¥1,200 + 顧客の価格表 ¥1,500）と、研ぎ直す
工具 = 他社製品 9101（値段は持たない）。

```
SHOT_DB_CONTAINER=ckk-regrind-db SHOT_DB_PORT=55462 pnpm docs:seed
# nextjs-web を同じ DATABASE_URL で本番ビルドして :3106 で起動
APP_URL=http://localhost:3106 SHOT_DB_CONTAINER=ckk-regrind-db pnpm exec tsx e2e-regrind.ts
```

見ているのは 37 点 — 他社製品に製造工程リストのタブが出ない / 再研磨の明細に
在庫照合が出ない / 明細の売り物が再研磨品目・工具は別の欄 / 指示書の種別が再研磨に
固定され素材・保管場所の欄が消える / 再研磨工程リストの最新版が入る / 受入の数量欄が
「受入本数・返却（再研磨不可）」になり半製品が選べない / 受入で預り品バケットに入り
**自社在庫は 0 のまま** / 完了しても完成品の入庫が 1 行も立たず、返却分だけ預り品から
落ちる / 詳細に 受入 10・返却 2・完成 8 が出る / 出荷は**所有者バケットから**出る /
**請求単価が明細の再研磨品目の価格表から引かれる**（出荷明細が指す工具には値段が
無いので、これは「請求は明細の品目を読む」ことの証明でもある。標準価格 ¥1,200 では
なく価格表の ¥1,500 が勝つことも同時に見ている）/ 再研磨品目マスタ (MP21) に条件と
標準価格が並び、新規作成でコードが RGD- で採番される / 注文請書の明細エディタで
種別を再研磨にすると欄が「再研磨品目 + 研ぎ直す工具」の 2 つになり、**価格表を
持たない顧客の行には標準価格が画面に出る**（単価の表示はクライアント側で解決して
いるので、画面が標準価格を知らないと「価格表なし」と出しながらサーバーは定価で
保存する — 実際にそうなっていた）。

最後の 2 つ（2026-10-18 追加）は、計画が先送りにしていた 2 つの穴を閉じた分:

- **IM12 で預り品を訂正できる**（K）— 受入の計上後は工程の巻き戻しが禁止なので、
  訂正口は手動入出庫しか無い。所有者の軸が無いと自社バケットへ落ちるので、
  **預り品が動くこと**と**自社在庫が動かないこと**を両方見る。この時点で預り品は
  0（H で全部返した）が行は残るので候補に出る — 数量 0 で候補から消すと
  「返しきったあとに打ち直す」ができなくなるため、わざと数量で絞っていない。
- **全量返却で指示書が閉じる**（L）— fixtures を作り直して 2 本目の指示書を建て、
  受入 10 / 返却 10 で完了する。下流の未着手工程が畳まれ、**受入を完了した時点で**
  指示書が COMPLETED になることと、理由と実行者（`cancelled_by` — コードベースの
  他のどこでも書かれていない列）が残ることを見る。畳まないと「意味のない工程を
  0 で押していく」までこの指示書は閉じない。

**出荷書は下書きで作り、確定を画面から押す** — 請求単価は確定で焼き込まれるので、
SQL で CONFIRMED にすると H4 が何も確かめていないことになる（実際に一度そうなった）。

**承認は見ていない** — 再研磨でも製造分と同じ経路で固有の分岐が無いため、
工程を動かすのに要るぶんだけ SQL で APPROVED にする。

## 通し確認を CI で回す（手動実行）

同じ手順を GitHub Actions からも回せる（`.github/workflows/e2e-shipping-inspection.yml`）。
**手動実行 (`workflow_dispatch`) のみ** — PR ごとに自動では走らない。理由は
ワークフローの先頭に書いてある（重い / デモシードに依存するので、シードを
触った PR が本質と関係なく落ちる）。

```
gh workflow run "e2e — 出荷・検査（手動）" --ref <branch>
```
