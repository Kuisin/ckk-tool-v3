#!/usr/bin/env bash
# gh-runner（GitHub Actions のセルフホストランナー 3 台）を Coolify に登録する。
#
#   common 環境 / main ブランチ / dockercompose（coolify/common/gh-runner/）
#   push で自動デプロイ（watch path = coolify/common/gh-runner/**）
#
# サーバー上で実行する（Coolify の API は 127.0.0.1:8000）。何度流してもよい。
#   RUNNER_TOKEN=<登録トークン> bash add-gh-runner-app.sh
# RUNNER_TOKEN は初回の登録（と作り直し）にだけ要る。手順は
# coolify/common/gh-runner/README.md「登録」。
set -euo pipefail

NAME=gh-runner
GIT_REPO="https://github.com/Kuisin/ckk-tool-v3"
BRANCH=main
BASE_DIR="/coolify/common/gh-runner"
WATCH_PATHS='coolify/common/gh-runner/**'
API="http://127.0.0.1:8000/api/v1"
TOKEN_FILE=/data/coolify/source/.api-token
WEBHOOK_FILE=/data/coolify/source/.webhook-secrets
DATA_ROOT=/data/gh-runner

TOKEN=$(cat "$TOKEN_FILE")
api() { local m=$1 p=$2; shift 2; curl -sf -X "$m" -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" -H "Accept: application/json" "$API$p" "$@"; }
api GET /version >/dev/null && echo "API ok"

# ── データ置き場（bind mount。Coolify は名前付きボリュームを改名するため）──────
sudo -n mkdir -p "$DATA_ROOT"
sudo -n chown "$USER" "$DATA_ROOT"
for n in 1 2 3; do mkdir -p "$DATA_ROOT/$n/state" "$DATA_ROOT/$n/docker" "$DATA_ROOT/$n/work"; done

SERVER_UUID=$(api GET /servers | jq -r '.[0].uuid')
PROJECT_UUID=$(api GET /projects | jq -r '.[] | select(.name == "ckk") | .uuid' | head -1)
[ -n "$PROJECT_UUID" ] || { echo "!! project ckk not found — run setup.sh first"; exit 1; }

UUID=$(api GET /applications | jq -r ".[] | select(.name == \"$NAME\") | .uuid" | head -1)
if [ -z "$UUID" ]; then
  SECRET=$(openssl rand -hex 20)
  UUID=$(api POST /applications/public -d "$(jq -n \
    --arg p "$PROJECT_UUID" --arg s "$SERVER_UUID" --arg n "$NAME" \
    --arg r "$GIT_REPO" --arg b "$BRANCH" --arg bd "$BASE_DIR" --arg sec "$SECRET" \
    '{project_uuid: $p, server_uuid: $s, environment_name: "common", name: $n,
      description: "GitHub Actions のセルフホストランナー 3 台 — 外向きの接続のみ",
      git_repository: $r, git_branch: $b, build_pack: "dockercompose",
      base_directory: $bd, docker_compose_location: "/docker-compose.yml",
      ports_exposes: "80", autogenerate_domain: false,
      is_auto_deploy_enabled: true, manual_webhook_secret_github: $sec,
      instant_deploy: false}')" | jq -r '.uuid')
  echo "$NAME github_webhook_secret=$SECRET" >> "$WEBHOOK_FILE"; chmod 600 "$WEBHOOK_FILE"
  echo "created $NAME: $UUID"
else
  echo "exists  $NAME: $UUID"
fi

api PATCH "/applications/$UUID" -d "$(jq -n --arg bd "$BASE_DIR" --arg w "$WATCH_PATHS" \
  '{base_directory: $bd, docker_compose_location: "/docker-compose.yml", watch_paths: $w,
    is_auto_deploy_enabled: true}')" >/dev/null && echo "  build settings applied"

# ── env ─────────────────────────────────────────────────────────────────────
if [ -n "${RUNNER_TOKEN:-}" ]; then
  if api GET "/applications/$UUID/envs" | jq -e '.[] | select(.key == "RUNNER_TOKEN")' >/dev/null 2>&1; then
    api PATCH "/applications/$UUID/envs" -d "$(jq -n --arg v "$RUNNER_TOKEN" '{key: "RUNNER_TOKEN", value: $v}')" >/dev/null \
      && echo "  RUNNER_TOKEN を更新"
  else
    api POST "/applications/$UUID/envs" -d "$(jq -n --arg v "$RUNNER_TOKEN" '{key: "RUNNER_TOKEN", value: $v}')" >/dev/null \
      && echo "  RUNNER_TOKEN を設定"
  fi
else
  echo "  RUNNER_TOKEN は渡されていない（登録済みならそのままでよい）"
fi

# ── 非公開リポジトリ: デプロイキーで clone させる（REST API では設定できない）──
docker exec -i coolify-db psql -U coolify -d coolify -q <<SQL
update applications
   set git_repository = 'git@github.com:Kuisin/ckk-tool-v3.git',
       private_key_id = 1, source_id = null, source_type = null
 where name = '$NAME'
   and (private_key_id is null or git_repository <> 'git@github.com:Kuisin/ckk-tool-v3.git');
SQL
echo "private_key_id / git_repository fixed"

cat <<EOS

次の手順:
  1. main に coolify/common/gh-runner/ が入っていること（dev → main の昇格後）。
  2. 直接デプロイの仮ランナーが動いていれば止める（同じ登録で 2 つは動かせない）:
       cd ~/stacks/gh-runner 2>/dev/null && docker compose down
  3. デプロイ:  ./deploy.sh gh-runner
  4. push での自動デプロイ用に、GitHub の webhook をこのアプリの secret で 1 本足す:
       grep '^$NAME ' $WEBHOOK_FILE
     （Payload URL / 手順は README「GitHub webhook」）
EOS
