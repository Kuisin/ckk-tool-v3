# coolify — git-push deployment platform for nextjs-web

Self-hosted [Coolify](https://coolify.io) v4.1.2 on docker-mac-pro (`~/stacks/coolify`).
It builds and runs the **nextjs-web** app from git; every other stack stays on the
rsync + `docker compose up -d --build` flow.

## サーバーへの同期

このディレクトリは `coolify/common/` の**外**にあるので `deploy-stack.sh` の
対象ではない（あれは 1 スタック = 1 ディレクトリの前提で、最後に
`docker compose up -d --build` まで走る。Coolify 自身をそれで bounce したくない）。
ここのスクリプトは明示的に上げる:

```bash
rsync -a --exclude '.env' --exclude '*.upstream' \
  coolify/platform/ 192.168.50.15:~/stacks/coolify/
```

サーバー側のディレクトリ名は `~/stacks/coolify` のまま（リポジトリ側だけ
`coolify/platform` に移動した）。compose 自体を更新したときだけ、下の
「Upgrades」に従って `docker compose up -d` を別途流す。

## Topology

Project `ckk` — dev app in the `development` environment, main in `production`:

| App | Env | Branch | Host port | Public host | Ingress path |
|-----|-----|--------|-----------|-------------|--------------|
| `nextjs-web-dev` | development | `dev` | `:3004` | `app-dev.ckk-tool.co.jp` | cloudflared/nginx → `web:3000` relay → `:3004` |
| `nextjs-web-main` | production | `main` | `:3005` | `app.ckk-tool.co.jp` | cloudflared/nginx → `web-main:3000` relay → `:3005` |
| `admintools-dev` | production | `dev` | `:8090` | `admin-dev.ckk-tool.co.jp` (Cloudflare **Access**) | tunnel → `admin-dev:8000` relay → `:8090` |
| `admintools-main` | production | `main` | `:8091` | `admin.ckk-tool.co.jp` (Cloudflare **Access**) | tunnel → `admin:8000` relay → `:8091` |
| `nextjs-kiosk-dev` | development | `dev` | `:3006` | `ckk-kiosk-dev.kai-lab.net` | cloudflared/nginx → `kiosk:3000` relay → `:3006` |
| `nextjs-kiosk-main` | production | `main` | `:3007` | `ckk-kiosk.kai-lab.net` | cloudflared/nginx → `kiosk-main:3000` relay → `:3007` |

`admintools` (mail-account mgmt + DB/storage **restore** tool) mirrors nextjs-web:
a **dev** app (branch `dev`) and a **prod** app (branch `main`), both Coolify-built
(`dockerfile`, base dir `/coolify/apps/admintools`), auto-deploying from GitHub.
Env (DB / LDAP / Sakura / restore-agent) is set in Coolify; both reach `shared-db`,
`vpn-ldap`, `restore-agent` by name on the `coolify` network and share the one
`admintools` DB schema. **It has no built-in auth**, so both public hostnames are
gated by **Cloudflare Access** (allow-list) — never remove that. Cloudflared reaches
each via the `admin-dev` / `admin` socat relays in the `nextjs-web` stack (host
ports 8090/8091, stable across Coolify's per-deploy container names).
Deploy/rollback: `./deploy.sh admin-dev [<sha>]` / `./deploy.sh admin-main [<sha>]`.

`nextjs-kiosk` (共有キオスク端末アプリ — QR カードログイン) mirrors nextjs-web:
dev/main apps built from the repo-root workspace context (base dir `/`,
dockerfile `/coolify/apps/nextjs-kiosk/Dockerfile`), registered by
the idempotent `add-kiosk-apps.sh` (also generates the shared `KIOSK_WS_SECRET`
into `/data/coolify/source/.kiosk-ws-secret` and injects it + each
`NEXT_PUBLIC_KIOSK_WS_URL` into the nextjs-web apps for the admin monitor WS).
The app serves WebSocket upgrades on `/api/kiosk/ws` — the socat relays pass TCP
through unchanged and both cloudflared and the nginx vhosts handle the upgrade.
Deploy/rollback: `./deploy.sh kiosk-dev [<sha>]` / `./deploy.sh kiosk-main [<sha>]`.

- Coolify UI/API: `https://deploy.ckk-tool.co.jp` (LAN via nginx-proxy; public via
  cloudflared once the tunnel hostnames are added — put a Cloudflare Access policy
  in front). Direct LAN fallback: `http://192.168.50.15:8000`. Root login lives in
  `/data/coolify/source/.env` (server-only). API token: `/data/coolify/source/.api-token`.

### git アクセスはデプロイキー（リポジトリが非公開のため）

**このリポジトリは非公開**なので、Coolify は SSH のデプロイキーで clone する。
26 個のアプリすべてが `git@github.com:Kuisin/ckk-tool-v3.git` を見ており、
`applications.private_key_id` は Coolify に登録した鍵
（`coolify-deploy-ckk-tool-v3`, id=1）を指す。

2026-08-29 に公開 → 非公開へ切り替えたとき、**全アプリのビルドが一斉に落ちた**。
それまでは Coolify 組み込みの擬似ソース「Public GitHub」（app_id も
installation も持たない）で **匿名 HTTPS clone** していたため:

```
fatal: could not read Username for 'https://github.com'
```

無関係なアプリ（db-migrate / po-extract / nextjs-web）が同時に落ちたら、
コードではなくこの経路を疑うこと。

**注意点が 2 つある。**

- **`private_key_id` は REST API では設定できない**
  （`{"message":"Validation failed.","errors":{"private_key_id":["This field is not allowed."]}}`）。
  DB を直接更新するしかない:

  ```sql
  update applications
     set git_repository = 'git@github.com:Kuisin/ckk-tool-v3.git',
         private_key_id = 1, source_id = null, source_type = null
   where git_repository = 'Kuisin/ckk-tool-v3';
  ```

- **`setup.sh` / `add-*-apps.sh` で新しくアプリを作ると、既定の公開ソースに戻る。**
  作成後に上の UPDATE を流すこと（さもないとそのアプリだけビルドできない）。

GitHub 側は読み取り専用のデプロイキー（Settings → Deploy keys、
`coolify-deploy (read-only)`）。鍵を入れ替えるときは GitHub 側と
Coolify の private key の両方を差し替える。
- Coolify's Traefik proxy is **not** used (nginx-proxy owns 80/443); apps publish
  plain host ports and the `web`/`web-main` socat relays in the `nextjs-web` stack
  give cloudflared/nginx stable names — deploys and rollbacks never change routing.
- Apps run on the external `coolify` docker network; `shared-db`, `po-extract`,
  `gotenberg`, `seaweedfs` are attached to it so the app resolves them by name.
- The host is managed over SSH as `kaiseisawada` (non-root, docker group) with the
  key Coolify stores under `/data/coolify/ssh/keys/` (`ssh_key@…`, imported into its
  DB at seed time). Non-root management requires **passwordless sudo** for that
  user: `/etc/sudoers.d/kaiseisawada-coolify` with
  `kaiseisawada ALL=(ALL) NOPASSWD: ALL` (mode 440).

## First-time bootstrap

```bash
ssh 192.168.50.15 'bash ~/stacks/coolify/setup.sh'
```

Idempotent — safe to re-run. See the step list in `setup.sh`.

## Deploying

- **dev**: push to `dev` → run `./deploy.sh dev` (or Coolify UI → nextjs-web-dev →
  Deploy). With a public webhook configured (below), pushes deploy automatically.
- **main (production)**: open a PR `dev` → `main`, merge, then `./deploy.sh main`.
  Never commit straight to `main`.
- **Rollback (main)**: Coolify UI → nextjs-web-main → *Deployments* → pick a
  previous successful deployment → *Redeploy this commit*. Each deployment's
  image is kept, so rollback is image-swap fast (no rebuild). CLI equivalent:
  `./deploy.sh main <git-sha>`.

## Dashboard at deploy.ckk-tool.co.jp

- **LAN**: nginx-proxy vhost `deploy.ckk-tool.co.jp` (wildcard cert
  `_.ckk-tool.co.jp.{crt,key}`) proxies `/` → `coolify:8080`, `/app/` →
  `coolify-realtime:6001` (websocket), `/terminal/ws` → `coolify-realtime:6002`.
  Needs the LAN DNS override `deploy.ckk-tool.co.jp → 192.168.50.15`.
- **Public**: Cloudflare Zero Trust public hostnames (see `../cloudflared/README.md`):
  `deploy.ckk-tool.co.jp` → `http://coolify:8080` and path rule `/app/*` →
  `http://coolify-realtime:6001`. **Add a Cloudflare Access policy** — this UI has
  full deploy rights over the server.

## GitHub push auto-deploy (optional, needs the public hostname above)

Once `deploy.ckk-tool.co.jp` is publicly reachable, add a repo webhook:

- Payload URL: `https://deploy.ckk-tool.co.jp/webhooks/source/github/events/manual`
  (Access policy must bypass/service-auth this path, or GitHub can't reach it)
- Content type: `application/json`
- Secret: per-app value from `/data/coolify/source/.webhook-secrets`
- Events: `push`

**Watch paths (monorepo):** every app has `watch_paths` scoped to what actually
affects its build. The pnpm-workspace apps (nextjs-web / nextjs-kiosk dev+main —
base dir `/`, dockerfile under the app dir) watch their app dir **plus**
`packages/**` and the root manifests (`pnpm-lock.yaml`, `pnpm-workspace.yaml`,
`package.json`); admintools keeps `coolify/apps/admintools/**`. So a docs-only
or shared-db-only push deploys nothing. Manual deploys (`deploy.sh`, Coolify
UI/API) ignore watch paths. `setup.sh` (re)applies the settings idempotently
for the nextjs-web apps;
the admintools apps were set once via
`PATCH /api/v1/applications/<uuid> {"watch_paths": "coolify/apps/admintools/**"}`.

## GitHub のデプロイ状態（Vercel と同じ見え方）

dev / main への push ごとに `.github/workflows/coolify-deploy-status.yml` が、その
commit を Coolify がデプロイしたアプリを見張り、GitHub の **Deployments** に写す
（commit のページ・PR の時系列・リポジトリの Environments に「Deployed to
Production – nextjs-web」のように出る。昇格 PR には dev のデプロイが並ぶ）。

- environment 名は `<Coolify の環境> – <アプリ>`（`Production – nextjs-web` /
  `Development – nextjs-web` / `Common – metabase`）。main の環境だけ
  production_environment
- 状態: 待ち → 進行中 → 成功 / 失敗（取り消しは error）。Details から Coolify の
  デプロイログへ、成功したら公開 URL へ飛べる（URL は
  `tools/ci/coolify-deploy-status.mjs` の `APP_URLS`）
- サーバーのセルフホストランナー（dev → `ckk-ci-dev`、main → `ckk-ci-main`）で走り、
  LAN の口 `http://192.168.50.15:8000/api/v1` を読む。ビルドを待つ間ランナーを 1 台使う
- 見張りが落ちても push は赤くならない（デプロイそのものとは無関係）
- 手で流した再デプロイ（`deploy.sh`・Coolify UI）は拾わない — push が起点

**要る秘密は 1 つ**: リポジトリの Actions secret `COOLIFY_API_TOKEN` に、Coolify の
**read 権限だけ**のトークンを入れる（デプロイ・書き込みはできない。
`.api-token` の root トークンを使い回さない）。未設定の間、ワークフローは注記を
出して何もしない。作り方:

1. Coolify UI → **Keys & Tokens** → API tokens → 名前 `github-deploy-status`、
   権限 **read** だけにチェック → 作成
2. Mac で `gh secret set COOLIFY_API_TOKEN --repo Kuisin/ckk-tool-v3`（値を貼る）

手元で確かめる（GitHub へは送らない。トークンはサーバーから出ない）:

```bash
cat tools/ci/coolify-deploy-status.mjs | ssh 192.168.50.15 "docker run --rm -i --network host \
  -e COOLIFY_API_TOKEN=\"\$(cat /data/coolify/source/.api-token)\" -e COOLIFY_API_URL=http://127.0.0.1:8000/api/v1 \
  -e DEPLOY_SHA=$(git rev-parse origin/dev) -e DEPLOY_BRANCH=dev -e DRY_RUN=1 -e MIN_WAIT_SEC=0 -e SETTLE_SEC=0 \
  node:24-slim sh -c 'cat > /tmp/s.mjs; node /tmp/s.mjs'"
```

## Upgrades

`AUTOUPDATE=false` — upgrades are deliberate: bump the pinned tags in
`docker-compose.yml` (compare against the `*.upstream` files for structural
changes), rsync, `docker compose up -d`.

### `NEXT_PUBLIC_APP_VERSION` はビルド時と実行時で同じ値にする

`NEXT_PUBLIC_*` は**クライアント側の束にはビルド時に焼き込まれ**、サーバー側の
描画では**実行時の env を読む**。両アプリのフッターは
`process.env.NEXT_PUBLIC_APP_VERSION ?? "0.0.0"` を client component で描くので、
**ビルド時の値と実行時の値がずれると全画面がハイドレーション不一致（React #418）に
なる**。画面は動いているように見えるので気づきにくい。

いまは Dockerfile の `ARG NEXT_PUBLIC_APP_VERSION=0.1.0`（builder ステージ・
`pnpm build` の前）と Coolify 側の値が一致しているため起きていない
（`app-dev` のフッターは `v0.1.0`、ページエラー無しを 2026-09-10 に確認）。
**Coolify の env でだけバージョンを上げると壊れる** — runner ステージはこの変数を
持たず、Coolify の実行時 env がそのままサーバー側の値になるため。上げるときは
**ビルド引数（Build Variable）にも同じ値を入れる**こと。

ローカルで本番ビルドを動かすときも同じ — `pnpm build` と `next start` に同じ値を
渡す（`tools/docs-screenshots` の巡回・通し確認はこれを揃えている）。

## 秘密の env は「実行時だけ」（`secure-envs.sh`）

Coolify の env は既定で「ビルド時にも使える」で作られ、その値は Dockerfile の先頭に
`ARG KEY=<値>` として書き足される。つまり**秘密がデプロイログ（Coolify の画面と DB）と
イメージの履歴（`docker history`）に残る**。2026-12-04 に調べたら、DB のパスワード・
メールの送信トークン・設定の暗号鍵・pepper などが dev / main / 共有アプリのデプロイログに
出ていた。どのアプリもビルドで秘密を使っていないので、実行時だけで足りる。

```bash
bash ~/stacks/coolify/secure-envs.sh --check --env all   # 数えるだけ（0 件なら exit 0）
bash ~/stacks/coolify/secure-envs.sh --env dev           # dev のアプリを直す（main / common も同じ）
```

- **env を足したら流す。** `add-*.sh` のうち新しいもの（portal / db-app-roles / security-envs）は
  最初から `is_buildtime: false` で作るが、古いスクリプトと画面から足した env は既定のまま。
- 反映は**次のビルドから**。同じコミットの再デプロイはイメージを使い回すので、古いイメージの
  履歴には残る（ロールバック用に残してあるイメージも同じ）。
- 過去のデプロイログに出た値は消えない。出た値を無効にするには鍵そのものを入れ替える
  （入れ替えの影響はリポジトリルートの CLAUDE.md「Secrets」— 例えば
  `CRED_ENCRYPTION_KEY` は保存済みの資格情報が読めなくなる）。
