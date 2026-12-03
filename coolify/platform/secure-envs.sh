#!/usr/bin/env bash
# 秘密の env を「実行時だけ」にする（Coolify の is_buildtime=false）。冪等。
# Run ON docker-mac-pro:
#   bash ~/stacks/coolify/secure-envs.sh --env dev        # *-dev のアプリ
#   bash ~/stacks/coolify/secure-envs.sh --env main       # *-main のアプリ（本番）
#   bash ~/stacks/coolify/secure-envs.sh --env common     # 環境を持たない共有アプリ
#   bash ~/stacks/coolify/secure-envs.sh nextjs-web-dev … # 名前を指定
#   bash ~/stacks/coolify/secure-envs.sh --check --env all  # 直さずに数えるだけ（0 件なら exit 0）
#
# ■ なぜ要るか
#   Coolify の env は既定で「ビルド時にも使える」で作られ、その値を Dockerfile の
#   先頭に `ARG KEY=<値>` として書き足してからビルドする。その結果、秘密の値が
#   (1) デプロイログにそのまま出る（Coolify の画面・DB に残る）
#   (2) イメージの履歴（docker history）に残る
#   2026-12-04 に調べたら、DB のパスワード・メールの送信トークン・設定の暗号鍵・
#   相関キーの pepper などが 8 アプリのデプロイログに出ていた。
#   どのアプリもビルドで秘密を使っていない（Next のビルドは DB に繋がない）ので、
#   実行時だけにしても動きは変わらない。
#
# ■ 何を「秘密」とみなすか
#   キー名が SECRET / TOKEN / PASSWORD / _PASS / PEPPER / _KEY / KEY / CREDENTIAL /
#   PRIVATE / DATABASE_URL / _DB_URL を含むもの。NEXT_PUBLIC_* は除く（ビルド時に
#   埋め込む前提の公開値）。値は保存されている形（.value）のまま送り直し、表示もしない。
#
# ■ 流したあとは、そのアプリを 1 回デプロイして起動を確かめる
#   env の書き換えは次のデプロイで初めて .env になる。壊れていると Coolify は古い
#   コンテナを外してから新しいものの起動に失敗し、アプリが止まる。
#
# ■ 反映
#   次のデプロイから。**同じコミットの再デプロイではイメージが使い回され**、古い
#   イメージの履歴は残る（新しいコミットのビルドから消える）。
#   env を足すスクリプト（add-*.sh）は作った後でこれを流すこと（README）。

set -euo pipefail

API="http://127.0.0.1:8000/api/v1"
TOKEN=$(cat /data/coolify/source/.api-token)
RE='SECRET|TOKEN|PASSWORD|_PASS|PEPPER|_KEY|KEY$|CREDENTIAL|PRIVATE|DATABASE_URL|_DB_URL'

api() { curl -sf -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" "$@"; }

CHECK=false
ENV_GROUP=""
APPS=()
while [ $# -gt 0 ]; do
  case "$1" in
    --check) CHECK=true ;;
    --env)
      ENV_GROUP=${2:-}
      shift
      ;;
    *) APPS+=("$1") ;;
  esac
  shift
done

if [ -n "$ENV_GROUP" ]; then
  ALL=$(api "$API/applications" | jq -r '.[].name')
  for n in $ALL; do
    case "$ENV_GROUP" in
      dev) [[ $n == *-dev ]] && APPS+=("$n") ;;
      main) [[ $n == *-main ]] && APPS+=("$n") ;;
      common) [[ $n != *-dev && $n != *-main ]] && APPS+=("$n") ;;
      all) APPS+=("$n") ;;
      *)
        echo "--env は dev / main / common / all"
        exit 2
        ;;
    esac
  done
fi
[ ${#APPS[@]} -gt 0 ] || {
  echo "usage: $0 [--check] (--env dev|main|common|all | <app>...)"
  exit 2
}

left_total=0
for app in "${APPS[@]}"; do
  uuid=$(api "$API/applications" | jq -r --arg n "$app" '.[] | select(.name==$n) | .uuid' | head -1)
  [ -n "$uuid" ] || {
    echo "!! $app が見つからない"
    continue
  }
  rows=$(api "$API/applications/$uuid/envs" | jq -c --arg re "$RE" \
    '.[] | select((.key|test($re)) and (.key|startswith("NEXT_PUBLIC_")|not) and .is_buildtime==true)')
  count=$(printf '%s' "$rows" | grep -c . || true)
  if [ "$CHECK" = true ]; then
    [ "$count" -gt 0 ] && echo "$app: $count 件の秘密がビルド時にも渡っている（$(printf '%s' "$rows" | jq -r .key | sort -u | tr '\n' ' ')）"
    left_total=$((left_total + count))
    continue
  fi
  n=0
  while IFS= read -r row; do
    [ -n "$row" ] || continue
    # **値は .value（保存されている形）をそのまま送る。.real_value は使わない。**
    # real_value は Coolify が解決した後の形で、literal の変数は引用符で包まれ、
    # 共有変数の参照（{{environment.X}}）は中身に置き換わっている。それを送り返すと
    # 引用符が二重になって生成される .env が壊れ、コンテナが起動しない（2026-12-04 に
    # nextjs-web-dev が約 1.5 時間止まった — 古いコンテナを外したあとで起動に失敗した）。
    body=$(jq -c '{key: .key, value: .value, is_preview: .is_preview,
                   is_buildtime: false, is_literal: .is_literal, is_multiline: .is_multiline}' <<<"$row")
    if api -X PATCH "$API/applications/$uuid/envs" -d "$body" >/dev/null; then
      n=$((n + 1))
    else
      echo "  !! $app $(jq -r .key <<<"$row") を直せなかった"
    fi
  done <<<"$rows"
  echo "$app: $n 件を実行時だけにした"
done

if [ "$CHECK" = true ]; then
  if [ "$left_total" -gt 0 ]; then
    echo "!! 合計 $left_total 件。直すには --check を外して流す。"
    exit 1
  fi
  echo "ok — ビルド時に渡っている秘密は無い"
fi
