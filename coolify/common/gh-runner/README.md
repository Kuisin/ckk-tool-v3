# gh-runner — GitHub Actions のセルフホストランナー

`nextjs-web CI` の Playwright ジョブ 2 本（`pages` 全画面の読み込み確認 /
`walkthroughs` 業務の通し操作）だけを、このサーバー（`docker-mac-pro`）で走らせる。
ほかのジョブ（lint・build・migration・監査）は GitHub のホストランナーのまま。

- ラベル: `self-hosted` + `ckk-e2e`（ワークフローは `runs-on: [self-hosted, ckk-e2e]`）
- 1 台 = 同時に 1 ジョブ。2 本は順に走る（PR が重なれば待ち行列になる）
- ホストの Docker には触れない（中の Docker を使う）。理由は `docker-compose.yml` の冒頭

## 登録（初回・作り直し）

登録トークンは 1 時間で切れる使い捨て。Mac から:

```bash
TOKEN=$(gh api -X POST repos/Kuisin/ckk-tool-v3/actions/runners/registration-token --jq .token)
ssh 192.168.50.15 "sudo mkdir -p /data/gh-runner && sudo chown \$USER /data/gh-runner; \
  mkdir -p ~/stacks/gh-runner /data/gh-runner/{state,docker,work} && \
  umask 077 && echo RUNNER_TOKEN=$TOKEN > ~/stacks/gh-runner/.env"
cd coolify/common && ./deploy-stack.sh gh-runner
```

登録できたら `.env` の `RUNNER_TOKEN` は空にしてよい（以後は
`/data/gh-runner/state` の資格情報でつながる）。確認:

```bash
gh api repos/Kuisin/ckk-tool-v3/actions/runners --jq '.runners[] | {name,status,busy,labels:[.labels[].name]}'
ssh 192.168.50.15 docker logs --tail 20 gh-runner     # "Listening for Jobs"
```

## 止まっているとき

ランナーが落ちていると、2 本のジョブは**失敗ではなく待ち（queued）のまま**になる。
PR のチェックが黄色のまま動かないときは、まずここを見る。

```bash
ssh 192.168.50.15 'docker ps -a --filter name=gh-runner; docker logs --tail 40 gh-runner'
ssh 192.168.50.15 'cd ~/stacks/gh-runner && docker compose up -d'
```

- `A session for this runner already exists` — 同じ登録で 2 つ動いている。片方を止める
- 資格情報が無効（GitHub 側でランナーを消した等）— `/data/gh-runner/state` を空にして「登録」からやり直す
- ディスク: `/data/gh-runner/docker`（中の Docker のイメージ）と `/data/gh-runner/work`
  （作業ディレクトリ・Node / pnpm のキャッシュ）。消しても次のジョブが遅くなるだけ

## 版を上げる

- ランナー本体は自分で更新する（更新後に再起動される）。イメージの `RUNNER_VERSION` は
  新しく作り直すときの出発点
- Playwright を上げたら `Dockerfile` の `FROM` の版も揃える
