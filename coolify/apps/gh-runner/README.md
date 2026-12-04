# gh-runner — GitHub Actions のセルフホストランナー（環境ごとに 3 台）

`nextjs-web CI` の重いジョブを、GitHub のホストランナーではなくこのサーバー
（`docker-mac-pro`）で走らせる。**アプリ・キオスクと同じく環境ごとに 1 組**:

| Coolify アプリ | ブランチ | ラベル | 走らせるもの |
|---|---|---|---|
| `gh-runner-dev` | `dev` | `ckk-ci-dev` | **dev へ入る PR**（ふだんの PR）|
| `gh-runner-main` | `main` | `ckk-ci-main` | **main へ入る PR**（dev → main の昇格）|

どちらを使うかはワークフローが PR の向き先で選ぶ
（`runs-on: [self-hosted, "${{ needs.changes.outputs.runner }}"]` — 式は `changes` ジョブの出力 `runner` 1 か所）。
ランナー自身を直した変更も、アプリと同じ道を通る — dev の組で確かめてから、
昇格で main の組に入る。

| ここで走る | GitHub のまま（`ubuntu-latest`） |
|---|---|
| `web` / `kiosk`（lint・試験・build）| 変更範囲の判定 |
| `migrate-deploy` / `migrate-with-data` | 適用済みマイグレーションの保護 |
| `pages`（全画面の読み込み確認）/ `walkthroughs`（業務の通し操作）| 依存の脆弱性監査・Python・authz-core |
| `e2e — 出荷・検査（手動）`（dev の組）| Claude レビュー・昇格ガードなど |

- **GitHub から繋ぎに来る口は無い。** ランナーが自分から GitHub へ繋いでジョブを
  待つ（外向きの HTTPS だけ）。ドメイン・公開ポート・トンネルの設定は要らない
- 環境ごとに 3 台（`ckk-ci-<env>-1`〜`3`）= 同時に 3 ジョブ。それ以上は待ち行列
- 各ランナーは中に自分の Docker を持つ（ホストの `docker.sock` は渡していない）。
  ジョブ同士も、ジョブとホストのコンテナも、互いに触れない
- ジョブの前に毎回 `job-started.sh` が前回の残り（コンテナ・`/tmp/base`・
  起動したままのアプリ）を片付ける
- ホストランナーに最初から入っていた道具（`psql`・ブラウザの依存）は
  `Dockerfile` に入れてある。ジョブが新しい道具を要るようになったらここへ足す

## デプロイ

Coolify の compose アプリ（`docker-compose.dev.yml` / `docker-compose.main.yml` —
違いは名前・ラベル・データの置き場だけ。**片方を直したらもう片方も直す**）。
`coolify/apps/gh-runner/**` を触ってそのブランチに入ると自動でデプロイされる。
手で流すなら `coolify/platform/deploy.sh gh-runner-dev`（`gh-runner-main`）。

**再デプロイは走っているジョブを落とす**（落ちたジョブは GitHub で Re-run する）。

## 登録（初回・作り直し）

登録トークンは 1 時間で切れる使い捨てで、全台で同じものを使える。Mac から:

```bash
TOKEN=$(gh api -X POST repos/Kuisin/ckk-tool-v3/actions/runners/registration-token --jq .token)
ssh 192.168.50.15 "RUNNER_TOKEN=$TOKEN bash -s" < coolify/platform/add-gh-runner-app.sh
```

スクリプトが 2 つのアプリを作り（あれば設定だけ直し）、`RUNNER_TOKEN` を env に
入れる。登録が済んだら `RUNNER_TOKEN` は空でよい（以後は
`/data/gh-runner/<env>/<n>/state` の資格情報でつながる）。確認:

```bash
gh api repos/Kuisin/ckk-tool-v3/actions/runners --jq '.runners[] | {name,status,busy}'
```

## Coolify へ切り替える（仮ランナーからの移行）

Coolify はそのブランチからビルドするので、**ブランチにこのディレクトリが入るまで
アプリはデプロイできない**。それまでは同じ compose をサーバーで直接起動した
「仮ランナー」が同じ名前・同じデータ置き場で動いている
（`docker compose -p gh-runner-<env> -f docker-compose.<env>.yml up -d --build`、
置き場は `~/stacks/gh-runner/`）。切り替えは環境ごとに:

```bash
ssh 192.168.50.15 'cd ~/stacks/gh-runner && docker compose -p gh-runner-dev -f docker-compose.dev.yml down'
coolify/platform/deploy.sh gh-runner-dev
```

登録情報は `/data/gh-runner/` に残るので、再登録は要らない。main は dev → main の
昇格のあとに同じことをする（**昇格 PR 自身は `ckk-ci-main` で走るので、main の
仮ランナーは昇格が済むまで止めないこと**）。

## 止まっているとき

ランナーが落ちていると、重いジョブは**失敗ではなく待ち（queued）のまま**になる。
PR のチェックが黄色のまま動かないときは、まずここを見る。

```bash
ssh 192.168.50.15 'docker ps -a --filter name=gh-runner --format "{{.Names}}\t{{.Status}}"'
ssh 192.168.50.15 'docker logs --tail 40 $(docker ps -q --filter name=gh-runner-dev-1)'
```

- `A session for this runner already exists` — 同じ登録で 2 つ動いている。片方を止める
- 資格情報が無効（GitHub 側でランナーを消した等）— その台の
  `/data/gh-runner/<env>/<n>/state` を空にして「登録」からやり直す
- ディスク: `/data/gh-runner/<env>/<n>/docker`（中の Docker のイメージ）と `…/work`
  （作業ディレクトリ・Node / pnpm のキャッシュ）。消しても次のジョブが遅くなるだけ
- 急ぎで GitHub 側へ戻すには、ワークフローの `runs-on` を `ubuntu-latest` に
  戻した PR を出す（その PR 自身は、ワークフローの変更なので全ジョブが走る）

## 版を上げる

- ランナー本体は自分で更新する（更新後に再起動される）。`Dockerfile` の
  `RUNNER_VERSION` はイメージを作り直すときの出発点
- Playwright を上げたら `Dockerfile` の `FROM` の版も揃える
