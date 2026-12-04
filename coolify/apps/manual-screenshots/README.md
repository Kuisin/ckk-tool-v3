# manual-screenshots — マニュアルの画面イメージをデプロイの後で撮る

マニュアル（`/manual`）に載せる画面イメージ（スクリーンショット）を撮るだけのアプリ。
**画面イメージは git にもアプリのイメージにも入れない** — リポジトリにあるのは撮り方
（`tools/docs-screenshots/manifest.ts` — 1 エントリ = 1 枚）で、このコンテナが起動時に
それを走らせる。動画の `manual-videos` と同じ作り。

| Coolify アプリ | ブランチ | 書き出し先（ホスト） | 読む側 |
|---|---|---|---|
| `manual-screenshots-dev` | `dev` | `~/manual-screenshots/dev` | `nextjs-web-dev`（`/data/manual-screenshots` に読み取りで mount、`MANUAL_SHOT_DIR`） |
| `manual-screenshots-main` | `main` | `~/manual-screenshots/main` | `nextjs-web-main` |

以前は PNG（約 330 枚・80 MB）をコミットしていた。撮り直すたびに履歴に積もって
300 MB を超え、Coolify がデプロイのたびに行う clone を遅くしていたので、git からも
履歴からも消した（2026-12）。

## マニュアルの側

本文は従来どおり `![説明](./assets/screenshots/<id>.png)` と書く。ビルドのときに
nextjs-web の `src/lib/remark-manual-screenshots.ts` が `/manual-media/shots/<id>.png`
の `<img>` に置き換えるので、**ビルドは画像ファイルを必要としない**。配るのは
`app/manual-media/shots/[file]/route.ts`:

- 配ってよい名前は `manifest.json` に載っているものだけ（このアプリが最後に書く）
- en / zh の画像（`<id>.en.png`）が無ければ ja（`<id>.png`）を出す
- まだ無い・撮影アプリの無い環境（手元・CI）では「準備中」の代わりの画像（SVG）を出す —
  404 にはしない（壊れた画像が並ぶのと、全画面の読み込み確認が落ちるのを避ける）

## いつ動くか

**撮り方か、このディレクトリを変えたときだけ**（watch_paths: `manifest.ts` /
`screenshots.spec.ts` / `playwright.config.ts` / `scripts/orchestrate.ts` / ここ）。
ふだんのアプリの push では動かない — **アプリのデプロイが速いのはこのため**。

画面の見た目が変わって撮り直したいときは手で流す:

```bash
coolify/platform/deploy.sh manual-screenshots-dev    # 本番は manual-screenshots-main
```

つまり画面イメージは「最後に撮ったときの画面」で、アプリより古いことがある。

## 何をするか（`entrypoint.sh`）

1. コンテナの中に**使い捨ての Postgres**（PGroonga）を立てる
2. デモシードを入れ、ビルド済みの nextjs-web と nextjs-kiosk を起動し、
   `orchestrate.ts --no-build --locales ja,en,zh` で撮る。ja は全部、en / zh は
   本文が言語つきで参照している分だけ
3. 入れ替える: **撮れた分は新しい画像、撮れなかった分は前回の画像**。
   `external/` の画像（下）はそのまま引き継ぐ
4. `manifest.json` を最後に書き、一覧から外れた古い画像を消す
5. 全部撮れていれば `/tmp/shots-ok` を置いて待機（= healthy = デプロイ成功）

**業務 DB（`ckk-db-*`）にはつながない。** 渡しているのは PDF のタブを撮るための
`GOTENBERG_URL`（同じ環境の `gotenberg-dev` / `-main`）だけ。写るのは固定のデモデータ。

## 失敗したらどうなるか

1 枚でも撮れないと、コンテナは非 0 で終了して healthy にならず、**Coolify がデプロイを
失敗として記録する**。ただし動画と違い、**撮れた分の入れ替えは済んでいる**（300 枚
近くあるので、1 枚の失敗で全部を古いままにしない）。撮れなかった画面は前回の画像の
まま。デプロイログに「どの id の・どの手順で・何を待って落ちたか」が出る。

同じコンテナが再起動されても撮り直さない（`/tmp/shots-attempted`）。

## nextjs-web の外の画面（Metabase など）

`manifest.ts` で `external: true` のエントリ（Metabase のダッシュボード）は、このアプリでは
撮れない（Metabase のデモ環境が要る）。手元で撮って `external/` に置く:

```bash
cd tools/docs-screenshots
scripts/metabase-demo-shots.sh                       # .shots-out/analytics-*.png
scp .shots-out/analytics-*.png 192.168.50.15:manual-screenshots/dev/external/
```

次の撮影から `manifest.json` に載る（撮り直しを待たずに出したいときは
`deploy.sh manual-screenshots-dev`）。

## 手元で撮る

> ⚠️ Mac の Docker Desktop でこのイメージをビルドしない（中で `next build` が 2 本走り、
> Docker のデーモンごと応答しなくなる — manual-videos と同じ）。

```bash
cd tools/docs-screenshots
pnpm docs:shots                                   # .shots-out/ に撮る（git に入れない）
pnpm exec tsx scripts/orchestrate.ts --locales ja,en,zh   # manifest.json も書く
```

手元のマニュアルで見るには nextjs-web を `MANUAL_SHOT_DIR=<repo>/tools/docs-screenshots/.shots-out`
で起動する。

## 登録

```bash
bash ~/stacks/coolify/add-manual-screenshot-apps.sh     # サーバーで（冪等）
./deploy.sh manual-screenshots-dev && ./deploy.sh dev   # 撮る → 読む側のマウントを効かせる
```

## 進み具合を見る

Coolify のデプロイ画面（Deployments → いま走っているもの）に、15 秒ごとに次のような行が出る:

```
Healthcheck logs: 1 回目: 123/285 件（失敗 1） | 直前: [shots] capturing all manifest entries (ja) | 経過 6分12秒
```

コンテナの出力はデプロイログに流れないので、イメージの HEALTHCHECK が
`tools/docs-screenshots/scripts/recorder-progress.sh` で撮影の出力（`/tmp/recorder.log`）を
読んで 1 行にまとめている。止まったときは `失敗: …`（どの id か・どの段か）が出る。

