#!/usr/bin/env bash
# アプリごとの DB ロール（kiosk / portal）をログインできるようにし、共有端末アプリの
# 接続先を `app` から `kiosk` へ切り替える（冪等）。
# Run ON docker-mac-pro:  bash ~/stacks/coolify/add-db-app-roles.sh [dev|main|all]
#
# なぜ要るか:
#   ロールは DB の初回起動時に init/01-roles.sh が作る。あとから増やしたロールは
#   既存の DB には居ないので、shared-db/sql/grants.sql が NOLOGIN の受け皿として
#   作る（権限はそちらが毎デプロイ付ける）。ここで行うのは残りの 2 つ:
#     1. パスワードを生成して保存し、ロールを LOGIN にする
#     2. nextjs-kiosk-{dev,main} の DATABASE_URL を kiosk ロールへ替える
#   portal ロールは社外向けアプリ（nextjs-portal）が出るまで使わない — ログイン
#   できるようにするだけで、権限は何も持たない。
#
# **先に、この変更の入った grants.sql が対象の環境に当たっていること**
# （dev / main へ merge → db-migrate-* のデプロイ成功）。当たる前に切り替えると、
# 共有端末は権限の無いロールで繋ぎ、全画面が落ちる。下で確かめてから進む。
#
# 反映には共有端末アプリの再デプロイが要る（./deploy.sh kiosk-dev など）。
# 戻すとき: Coolify で DATABASE_URL のユーザーを app に戻して再デプロイ。

set -euo pipefail

API="http://127.0.0.1:8000/api/v1"
TOKEN_FILE=/data/coolify/source/.api-token
# 既存のロールのパスワード（.ckk-db-passwords）は root の持ち物なので触らない。
# あとから足したロールの分は、このスクリプトの持ち物として別のファイルに置く。
DB_PW_FILE=/data/coolify/source/.ckk-db-app-role-passwords
TARGET="${1:-all}"

TOKEN=$(cat "$TOKEN_FILE")
api() { local m=$1 p=$2; shift 2; curl -sf -X "$m" -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" -H "Accept: application/json" "$API$p" "$@"; }
api GET /version >/dev/null && echo "API ok"

[ -f "$DB_PW_FILE" ] || { : > "$DB_PW_FILE"; chmod 600 "$DB_PW_FILE"; }

# パスワードは環境 × ロールごとに 1 度だけ生成（再実行しても同じ値に収束する）。
for env_key in DEV MAIN; do
  for role in KIOSK PORTAL; do
    if ! grep -q "^${env_key}_${role}_PASSWORD=" "$DB_PW_FILE"; then
      echo "${env_key}_${role}_PASSWORD=$(openssl rand -hex 24)" >> "$DB_PW_FILE"
      echo "generated ${env_key}_${role}_PASSWORD → $DB_PW_FILE"
    fi
  done
done
# shellcheck disable=SC1090
. "$DB_PW_FILE"
pw() { eval "printf '%s' \"\$${1}_${2}_PASSWORD\""; }

# Coolify のコンテナはハッシュ名なので、`coolify` 網の別名から探す。
db_container() { # alias
  local c
  for c in $(docker ps --format '{{.Names}}'); do
    if docker inspect "$c" --format '{{range .NetworkSettings.Networks}}{{join .Aliases " "}} {{end}}' 2>/dev/null \
        | tr ' ' '\n' | grep -qx "$1"; then
      echo "$c"
      return 0
    fi
  done
  return 1
}

set_env() { # app_name key value — 既にあれば値を更新する
  local app=$1 key=$2 value=$3 uuid
  uuid=$(api GET /applications | jq -r ".[] | select(.name == \"$app\") | .uuid" | head -1)
  [ -n "$uuid" ] || { echo "!! app not found: $app"; return 1; }
  if api GET "/applications/$uuid/envs" | jq -e ".[] | select(.key == \"$key\")" >/dev/null; then
    api PATCH "/applications/$uuid/envs" -d "{\"key\": \"$key\", \"value\": \"$value\", \"is_buildtime\": false}" >/dev/null
    echo "$app: $key updated (redeploy to apply)"
  else
    api POST "/applications/$uuid/envs" -d "{\"key\": \"$key\", \"value\": \"$value\", \"is_buildtime\": false}" >/dev/null
    echo "$app: $key added (redeploy to apply)"
  fi
}

provision() { # env_lower ENV_UPPER
  local env=$1 e=$2 alias="ckk-db-$1" c ok
  c=$(db_container "$alias") || { echo "!! $alias のコンテナが見つからない"; return 1; }
  echo "== $env ($c)"

  # grants.sql が当たっているか — kiosk が工程を更新でき、見積を読めないこと。
  ok=$(docker exec -i "$c" psql -U postgres -d ckk -At -c "
    SELECT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'kiosk')
       AND has_table_privilege('kiosk', 'app.work_order_steps', 'UPDATE')
       AND NOT has_table_privilege('kiosk', 'app.quotes', 'SELECT')" 2>/dev/null || echo f)
  if [ "$ok" != "t" ]; then
    echo "!! $env: kiosk ロールの権限がまだ当たっていない（grants.sql）。"
    echo "   この変更を ${env} へ merge し、db-migrate-${env} のデプロイ成功を待ってから再実行。"
    return 1
  fi

  docker exec -i "$c" psql -U postgres -d ckk -v ON_ERROR_STOP=1 -q \
    -c "ALTER ROLE kiosk LOGIN PASSWORD '$(pw "$e" KIOSK)'" \
    -c "ALTER ROLE portal LOGIN PASSWORD '$(pw "$e" PORTAL)'"
  echo "  roles kiosk / portal: LOGIN"

  set_env "nextjs-kiosk-$env" DATABASE_URL "postgresql://kiosk:$(pw "$e" KIOSK)@${alias}:5432/ckk"
}

case "$TARGET" in
  dev) provision dev DEV ;;
  main) provision main MAIN ;;
  all)
    provision dev DEV
    provision main MAIN
    ;;
  *)
    echo "usage: $0 [dev|main|all]"
    exit 2
    ;;
esac

echo
echo "done. 反映するには再デプロイ: ./deploy.sh kiosk-dev / ./deploy.sh kiosk-main"
echo "確認: 共有端末でログイン → 工程の開始・完了ができること。"
echo "      SY0D（ログイン履歴）に共有端末のログインが残ること（書けないと黙って欠ける）。"
