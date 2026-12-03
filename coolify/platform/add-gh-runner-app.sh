#!/usr/bin/env bash
# gh-runner（GitHub Actions のセルフホストランナー）を Coolify に登録する。
# アプリ・キオスクと同じく環境ごとに 1 つ:
#
#   gh-runner-dev   development / dev  ブランチ / docker-compose.dev.yml   → ラベル ckk-ci-dev
#   gh-runner-main  production  / main ブランチ / docker-compose.main.yml  → ラベル ckk-ci-main
#
# どちらも dockercompose（coolify/apps/gh-runner/）、push で自動デプロイ
# （watch path = coolify/apps/gh-runner/**）。
#
# サーバー上で実行する（Coolify の API は 127.0.0.1:8000）。何度流してもよい。
#   RUNNER_TOKEN=<登録トークン> bash add-gh-runner-app.sh
# RUNNER_TOKEN は初回の登録（と作り直し）にだけ要る。手順は
# coolify/apps/gh-runner/README.md「登録」。
set -euo pipefail

GIT_REPO="https://github.com/Kuisin/ckk-tool-v3"
BASE_DIR="/coolify/apps/gh-runner"
WATCH_PATHS='coolify/apps/gh-runner/**'
API="http://127.0.0.1:8000/api/v1"
TOKEN_FILE=/data/coolify/source/.api-token
WEBHOOK_FILE=/data/coolify/source/.webhook-secrets
DATA_ROOT=/data/gh-runner

TOKEN=$(cat "$TOKEN_FILE")
api() { local m=$1 p=$2; shift 2; curl -sf -X "$m" -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" -H "Accept: application/json" "$API$p" "$@"; }
api GET /version >/dev/null && echo "API ok"

SERVER_UUID=$(api GET /servers | jq -r '.[0].uuid')
PROJECT_UUID=$(api GET /projects | jq -r '.[] | select(.name == "ckk") | .uuid' | head -1)
[ -n "$PROJECT_UUID" ] || { echo "!! project ckk not found — run setup.sh first"; exit 1; }

sudo -n mkdir -p "$DATA_ROOT"
sudo -n chown "$USER" "$DATA_ROOT"

create_runner() { # env(dev|main) coolify_environment
  local env=$1 env_name=$2 name="gh-runner-$1" compose="/docker-compose.$1.yml" uuid secret n
  # データ置き場（bind mount。Coolify は名前付きボリュームを改名するため）
  for n in 1 2 3; do
    mkdir -p "$DATA_ROOT/$env/$n/state" "$DATA_ROOT/$env/$n/docker" "$DATA_ROOT/$env/$n/work"
  done

  uuid=$(api GET /applications | jq -r ".[] | select(.name == \"$name\") | .uuid" | head -1)
  if [ -z "$uuid" ]; then
    secret=$(openssl rand -hex 20)
    uuid=$(api POST /applications/public -d "$(jq -n \
      --arg p "$PROJECT_UUID" --arg s "$SERVER_UUID" --arg e "$env_name" --arg n "$name" \
      --arg r "$GIT_REPO" --arg b "$env" --arg bd "$BASE_DIR" --arg dc "$compose" --arg sec "$secret" \
      '{project_uuid: $p, server_uuid: $s, environment_name: $e, name: $n,
        description: "GitHub Actions のセルフホストランナー 3 台 — 外向きの接続のみ",
        git_repository: $r, git_branch: $b, build_pack: "dockercompose",
        base_directory: $bd, docker_compose_location: $dc,
        ports_exposes: "80", autogenerate_domain: false,
        is_auto_deploy_enabled: true, manual_webhook_secret_github: $sec,
        instant_deploy: false}')" | jq -r '.uuid')
    echo "$name github_webhook_secret=$secret" >> "$WEBHOOK_FILE"; chmod 600 "$WEBHOOK_FILE"
    echo "created $name: $uuid"
  else
    echo "exists  $name: $uuid"
  fi

  api PATCH "/applications/$uuid" -d "$(jq -n --arg bd "$BASE_DIR" --arg dc "$compose" --arg w "$WATCH_PATHS" \
    '{base_directory: $bd, docker_compose_location: $dc, watch_paths: $w,
      is_auto_deploy_enabled: true}')" >/dev/null && echo "  build settings applied"

  if [ -n "${RUNNER_TOKEN:-}" ]; then
    if api GET "/applications/$uuid/envs" | jq -e '.[] | select(.key == "RUNNER_TOKEN")' >/dev/null 2>&1; then
      api PATCH "/applications/$uuid/envs" -d "$(jq -n --arg v "$RUNNER_TOKEN" '{key: "RUNNER_TOKEN", value: $v}')" >/dev/null \
        && echo "  RUNNER_TOKEN を更新"
    else
      api POST "/applications/$uuid/envs" -d "$(jq -n --arg v "$RUNNER_TOKEN" '{key: "RUNNER_TOKEN", value: $v}')" >/dev/null \
        && echo "  RUNNER_TOKEN を設定"
    fi
  else
    echo "  RUNNER_TOKEN は渡されていない（登録済みならそのままでよい）"
  fi
}

create_runner dev  development
create_runner main production

# 非公開リポジトリ: デプロイキーで clone させる（REST API では設定できない）
docker exec -i coolify-db psql -U coolify -d coolify -q <<SQL
update applications
   set git_repository = 'git@github.com:Kuisin/ckk-tool-v3.git',
       private_key_id = 1, source_id = null, source_type = null
 where name in ('gh-runner-dev', 'gh-runner-main')
   and (private_key_id is null or git_repository <> 'git@github.com:Kuisin/ckk-tool-v3.git');
SQL
echo "private_key_id / git_repository fixed"

cat <<EOS

次の手順（環境ごと。README「Coolify へ切り替える」）:
  1. そのブランチに coolify/apps/gh-runner/ が入っていること
     （main は dev → main の昇格後）。
  2. 直接起動した仮ランナーを止める（同じ登録で 2 つは動かせない）:
       docker compose -p gh-runner-<env> down
  3. デプロイ:  ./deploy.sh gh-runner-<env>
  4. push での自動デプロイ用に、GitHub の webhook をアプリの secret で 1 本ずつ足す:
       grep '^gh-runner-' $WEBHOOK_FILE
EOS
