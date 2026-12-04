#!/bin/bash
# recorder-progress.sh — 撮影・録画アプリ（manual-screenshots / manual-videos）の進み具合を 1 行で出す。
#
#   recorder-progress.sh <ログ> <完了の印> [失敗の印]
#
# **イメージの HEALTHCHECK から呼ぶ。** Coolify のデプロイログにはコンテナの出力が
# 流れないが、ヘルスチェックの出力は試行のたびに「Healthcheck logs: …」として載る。
# そこに進み具合を出せば、デプロイ画面を見ているだけで「いまどこまで進んだか」が
# 分かる（以前は 20 分以上「(no logs)」が並ぶだけだった）。
#
# 読むのは entrypoint が tee で書き出したログ（Playwright の list 表示 — 1 件ごとに
# `✓  12 [chromium] › … › <id>`、各回の頭に `Running N tests`）。数えるのは
# 「いまの回」の済んだ件数と失敗の件数。回は ja → en → zh（撮影）のように続く。
#
# 終了コード: 完了の印があれば 0（= healthy）、無ければ 1（= まだ / 失敗）。
# 出力は 1 行・数百文字に収める（Docker が残すヘルスチェックの出力は 4KB まで）。

LOG=${1:?log file}
OK=${2:?ok marker}
FAILED=${3:-}

elapsed=""
if [ -f /tmp/recorder-started ]; then
  s=$(($(date +%s) - $(stat -c %Y /tmp/recorder-started 2>/dev/null || date +%s)))
  elapsed=" | 経過 $((s / 60))分$((s % 60))秒"
fi

if [ -n "$FAILED" ] && [ -f "$FAILED" ]; then
  echo "失敗: $(head -c 300 "$FAILED")${elapsed}"
  exit 1
fi

if [ ! -f "$LOG" ]; then
  echo "起動中${elapsed}"
  [ -f "$OK" ]
  exit $?
fi

# いまの回の 件数 / 全件 / 失敗、何回目か、直前の段（[shots] / [walk] / ==> の行）。
summary=$(awk '
  /Running [0-9]+ tests?/ {
    match($0, /Running [0-9]+/); total = substr($0, RSTART + 8, RLENGTH - 8) + 0
    run++; done = 0; failed = 0; next
  }
  /^[[:space:]]*✓/ { done++; next }
  /^[[:space:]]*✘/ { done++; failed++; next }
  /^\[?.{0,6}\[(shots|walk|pages)\]|^==> / {
    line = $0
    gsub(/\033\[[0-9;]*m/, "", line)
    gsub(/^[[:space:]]+|[[:space:]]+$/, "", line)
    last = substr(line, 1, 120)
  }
  END {
    if (run > 0) printf "%d 回目: %d/%d 件", run, done, total
    if (failed > 0) printf "（失敗 %d）", failed
    if (last != "") printf "%s直前: %s", (run > 0 ? " | " : ""), last
  }
' "$LOG")

if [ -f "$OK" ]; then
  echo "完了 | ${summary}${elapsed}"
  exit 0
fi
echo "${summary:-準備中}${elapsed}"
exit 1
