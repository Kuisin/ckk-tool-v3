#!/usr/bin/env bash
# 社外向けポータル（取引先ポータル）のアプリを Coolify に登録する（冪等）。
# Run ON docker-mac-pro:  bash ~/stacks/coolify/add-portal-apps.sh [dev|main|all]
#
# 作るもの:
#   nextjs-portal-dev   branch dev   host :3008   env development  別名 portal-dev
#   nextjs-portal-main  branch main  host :3009   env production   別名 portal-main
#
# ソースは nextjs-web と同じで、Dockerfile だけが違う
# （coolify/apps/nextjs-portal/Dockerfile — ポータル以外のルートを外してビルドする）。
# 社内アプリとの違いは渡すものにある:
#   - DATABASE_URL は DB ロール `portal`（shared-db/sql/grants.sql の許可リスト）
#   - 社内アプリの秘密は**渡さない**（AUTH_SECRET / SETTINGS_ENCRYPTION_KEY /
#     KIOSK_WS_SECRET / AUTHENTIK / AI まわり）。渡すのは下の一覧だけ
#   - LOGIN_ATTEMPT_PEPPER は社内アプリと**同じ値**（アドレスの相関キー email_ref を
#     社内アプリが書き、ポータルが引くため）
#
# 前提（順番）:
#   1. この変更の入った grants.sql が対象の環境に当たっている（merge → db-migrate-*）
#   2. add-db-app-roles.sh を流してある（portal ロールのパスワードと LOGIN）
#
# このスクリプトがやらないこと（人が決める・外から見える変更）:
#   - Cloudflare Tunnel の公開ホスト名（app-ex-dev / app-ex → http://portal-dev:3000 /
#     http://portal-main:3000）。手順は coolify/apps/nextjs-portal/README.md
#   - app.ckk-tool.co.jp / app-dev を Tunnel から外すこと（同上）
#
# 登録のあと: ./deploy.sh portal-dev（または portal-main）。

set -euo pipefail

GIT_REPO="https://github.com/Kuisin/ckk-tool-v3"
BASE_DIR="/"
DOCKERFILE="/coolify/apps/nextjs-portal/Dockerfile"
# ソースは nextjs-web なので、見るパスも nextjs-web と同じ + この Dockerfile。
WATCH_PATHS="coolify/apps/nextjs-web/**\ncoolify/apps/nextjs-portal/**\npackages/**\ntools/swimlane/**\nshared-db/prisma/migrations/**\npnpm-lock.yaml\npnpm-workspace.yaml\npackage.json"
API="http://127.0.0.1:8000/api/v1"
TOKEN_FILE=/data/coolify/source/.api-token
WEBHOOK_FILE=/data/coolify/source/.webhook-secrets
DB_PW_FILE=/data/coolify/source/.ckk-db-app-role-passwords
PEPPER_FILE=/data/coolify/source/.login-attempt-pepper
TARGET="${1:-all}"

TOKEN=$(cat "$TOKEN_FILE")
api() { local m=$1 p=$2; shift 2; curl -sf -X "$m" -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" -H "Accept: application/json" "$API$p" "$@"; }
api GET /version >/dev/null && echo "API ok"

SERVER_UUID=$(api GET /servers | jq -r '.[0].uuid')
PROJECT_UUID=$(api GET /projects | jq -r '.[] | select(.name == "ckk") | .uuid' | head -1)
[ -n "$PROJECT_UUID" ] || { echo "!! project ckk not found — run setup.sh first"; exit 1; }

[ -f "$DB_PW_FILE" ] || { echo "!! $DB_PW_FILE が無い — add-db-app-roles.sh を先に"; exit 1; }
# shellcheck disable=SC1090
. "$DB_PW_FILE"
pw() { eval "printf '%s' \"\${${1}_${2}_PASSWORD:-}\""; }
[ -s "$PEPPER_FILE" ] || { echo "!! $PEPPER_FILE が無い — add-security-envs.sh を先に"; exit 1; }
PEPPER=$(cat "$PEPPER_FILE")

app_uuid() { api GET /applications | jq -r ".[] | select(.name == \"$1\") | .uuid" | head -1; }

# 社内アプリの env から値を 1 つ写す（メールのリレーなど、同じものを使う設定）。
web_env() { # web_app_name key
  local uuid
  uuid=$(app_uuid "$1")
  [ -n "$uuid" ] || return 0
  api GET "/applications/$uuid/envs" | jq -r ".[] | select(.key == \"$2\") | (.real_value // .value)" | head -1
}

set_env() { # uuid app_name key value — 既にあれば値を更新する
  local uuid=$1 app=$2 key=$3 value=$4 body
  # 実行時だけ（is_buildtime=false）— ビルド時にすると Coolify が値を Dockerfile の
  # ARG に書いてデプロイログとイメージの履歴に残す（secure-envs.sh）。
  body=$(jq -n --arg k "$key" --arg v "$value" '{key: $k, value: $v, is_buildtime: false}')
  if api GET "/applications/$uuid/envs" | jq -e ".[] | select(.key == \"$key\")" >/dev/null; then
    api PATCH "/applications/$uuid/envs" -d "$body" >/dev/null && echo "  $app: $key updated"
  else
    api POST "/applications/$uuid/envs" -d "$body" >/dev/null && echo "  $app: $key added"
  fi
}

create_portal() { # env_lower ENV_UPPER branch host_port coolify_env alias public_url
  local env=$1 e=$2 branch=$3 port=$4 env_name=$5 alias=$6 url=$7
  local name="nextjs-portal-$env" web="nextjs-web-$env" uuid secret password v

  password=$(pw "$e" PORTAL)
  [ -n "$password" ] || { echo "!! ${e}_PORTAL_PASSWORD が無い — add-db-app-roles.sh を先に"; return 1; }

  uuid=$(app_uuid "$name")
  if [ -z "$uuid" ]; then
    secret=$(openssl rand -hex 20)
    uuid=$(api POST /applications/public -d "{
      \"project_uuid\": \"$PROJECT_UUID\",
      \"server_uuid\": \"$SERVER_UUID\",
      \"environment_name\": \"$env_name\",
      \"name\": \"$name\",
      \"description\": \"CKK 取引先ポータル — 社外向け ($branch)\",
      \"git_repository\": \"$GIT_REPO\",
      \"git_branch\": \"$branch\",
      \"build_pack\": \"dockerfile\",
      \"base_directory\": \"$BASE_DIR\",
      \"dockerfile_location\": \"$DOCKERFILE\",
      \"ports_exposes\": \"3000\",
      \"ports_mappings\": \"$port:3000\",
      \"autogenerate_domain\": false,
      \"health_check_enabled\": false,
      \"is_auto_deploy_enabled\": true,
      \"manual_webhook_secret_github\": \"$secret\",
      \"instant_deploy\": false
    }" | jq -r '.uuid')
    echo "$name github_webhook_secret=$secret" >> "$WEBHOOK_FILE"; chmod 600 "$WEBHOOK_FILE"
    echo "created $name: $uuid"
  else
    echo "exists  $name: $uuid"
  fi

  api PATCH "/applications/$uuid" -d "{
    \"base_directory\": \"$BASE_DIR\",
    \"dockerfile_location\": \"$DOCKERFILE\",
    \"watch_paths\": \"$WATCH_PATHS\",
    \"custom_network_aliases\": \"$alias\"
  }" >/dev/null && echo "  build settings + network alias ($alias) applied"

  # 渡すのはこれだけ。社内アプリの秘密を足さないこと。
  set_env "$uuid" "$name" NODE_ENV production
  set_env "$uuid" "$name" APP_SURFACE portal
  set_env "$uuid" "$name" APP_ENV "$env"
  set_env "$uuid" "$name" TZ Asia/Tokyo
  set_env "$uuid" "$name" DATABASE_URL "postgresql://portal:${password}@ckk-db-${env}:5432/ckk"
  set_env "$uuid" "$name" PORTAL_BASE_URL "$url"
  set_env "$uuid" "$name" LOGIN_ATTEMPT_PEPPER "$PEPPER"
  set_env "$uuid" "$name" SEAWEED_FILER_URL "http://seaweedfs-${env}:8888"
  # cloudflared の後ろに居る（プロキシ 1 段）。送信元 IP の取り方は社内アプリと同じ規則。
  v=$(web_env "$web" TRUSTED_PROXY_HOPS)
  set_env "$uuid" "$name" TRUSTED_PROXY_HOPS "${v:-0}"
  set_env "$uuid" "$name" SCHEMA_READINESS_GATE 1
  for key in MAIL_API_URL MAIL_API_TOKEN PORTAL_MAIL_ALLOWLIST; do
    v=$(web_env "$web" "$key")
    if [ -n "$v" ]; then
      set_env "$uuid" "$name" "$key" "$v"
    else
      echo "  -- $web に $key が無い（ポータルにも入れない）"
    fi
  done

  # 社内アプリ側: 案内・書類リンクに載せる URL をポータルのホストへ向ける。
  local web_uuid
  web_uuid=$(app_uuid "$web")
  if [ -n "$web_uuid" ]; then
    set_env "$web_uuid" "$web" PORTAL_BASE_URL "$url"
  fi
}

case "$TARGET" in
  dev) create_portal dev DEV dev 3008 development portal-dev "https://app-ex-dev.ckk-tool.co.jp" ;;
  main) create_portal main MAIN main 3009 production portal-main "https://app-ex.ckk-tool.co.jp" ;;
  all)
    create_portal dev DEV dev 3008 development portal-dev "https://app-ex-dev.ckk-tool.co.jp"
    create_portal main MAIN main 3009 production portal-main "https://app-ex.ckk-tool.co.jp"
    ;;
  *)
    echo "usage: $0 [dev|main|all]"
    exit 2
    ;;
esac

# ── 非公開リポジトリのデプロイキーへ付け替える ─────────────────────────
# **必須。** /applications/public で作ると匿名 HTTPS clone を試みてビルドが落ちる。
# private_key_id は REST API では設定できないため DB を直接更新する
# （coolify/platform/README.md「git アクセスはデプロイキー」）。
docker exec -i coolify-db psql -U coolify -d coolify -q <<SQL
update applications
   set git_repository = 'git@github.com:Kuisin/ckk-tool-v3.git',
       private_key_id = 1, source_id = null, source_type = null
 where name in ('nextjs-portal-dev', 'nextjs-portal-main')
   and (private_key_id is null or git_repository <> 'git@github.com:Kuisin/ckk-tool-v3.git');
SQL
echo "private_key_id / git_repository fixed (非公開リポジトリのデプロイキー)"

cat <<EOS

次の手順:
  1. ./deploy.sh portal-dev            （本番は portal-main）
  2. 社内アプリも再デプロイ（PORTAL_BASE_URL を読み直す）: ./deploy.sh dev
  3. Cloudflare Tunnel に公開ホスト名を足す — coolify/apps/nextjs-portal/README.md
  4. 確認: https://app-ex-dev.ckk-tool.co.jp/ → /portal/login が開く。
          https://app-ex-dev.ckk-tool.co.jp/login は 404（社内のログインは無い）。
EOS
