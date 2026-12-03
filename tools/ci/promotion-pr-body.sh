#!/usr/bin/env bash
# 昇格 PR（dev → main）の本文を**コミット履歴から機械的に**組み立てる。
#
#   tools/ci/promotion-pr-body.sh [BASE] [HEAD]   # 既定 origin/main origin/dev
#
# AI は使わない（利用者の決定）— 同じ履歴からは常に同じ本文が出る。中身は:
#   1. dev の first-parent に並ぶ「Merge pull request #N」= dev へ入った PR。
#      種別（feat / fix / …）は PR 題名の Conventional Commits 接頭辞で分ける。
#   2. 各 PR の本文の「## 変更点」節（無ければ「## What changes」「## Changes」）の
#      箇条書き。書き方は root CLAUDE.md「コミット・PR の書き方」が決める —
#      ここはその約束を読むだけなので、節の無い PR は題名だけになる。
#   3. PR を通らずに dev へ入ったコミット（main → dev の同期マージなど）。
#
# gh が使えない（ローカルで未ログイン等）ときは PR 本文を読まず、題名だけで出す。
# GitHub の PR 本文の上限（65,536 文字）を超えないよう末尾を切る。
set -euo pipefail

BASE="${1:-origin/main}"
HEAD="${2:-origin/dev}"
MAX_BULLETS="${MAX_BULLETS:-8}"
LIMIT="${BODY_LIMIT:-60000}"

have_gh=0
if command -v gh >/dev/null 2>&1 && gh auth status >/dev/null 2>&1; then have_gh=1; fi
# Actions では GH_TOKEN があれば auth status が通る。

tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT

# 種別ごとのバケット（表示順）
TYPES=(feat fix perf refactor docs test ci build chore other)
label() {
  case "$1" in
    feat) echo "機能追加 (feat)" ;;
    fix) echo "不具合修正 (fix)" ;;
    perf) echo "性能 (perf)" ;;
    refactor) echo "リファクタリング (refactor)" ;;
    docs) echo "ドキュメント (docs)" ;;
    test) echo "テスト (test)" ;;
    ci) echo "CI (ci)" ;;
    build) echo "ビルド・依存 (build)" ;;
    chore) echo "雑務 (chore)" ;;
    *) echo "その他" ;;
  esac
}
for t in "${TYPES[@]}"; do : >"$tmp/$t"; done
: >"$tmp/direct"

# PR 本文から「変更点」節の箇条書きを抜く（最上位の "- " / "* " 行だけ）。
extract_changes() {
  awk -v max="$MAX_BULLETS" '
    BEGIN { on = 0; n = 0 }
    /^##[ \t]/ {
      h = tolower($0)
      on = (h ~ /^##[ \t]+(変更点|変更内容|what changes|what changed|changes)[ \t]*$/)
      next
    }
    on && /^[-*][ \t]+/ {
      if (n < max) { sub(/^[-*][ \t]+/, ""); print "  - " $0 }
      n++
    }
    END { if (n > max) print "  - …ほか " (n - max) " 件" }
  '
}

pr_count=0
# first-parent = dev に直接積まれた単位（PR のマージ or 直接のコミット）
while IFS=$'\t' read -r sha subject; do
  if [[ "$subject" =~ ^Merge\ pull\ request\ \#([0-9]+) ]]; then
    num="${BASH_REMATCH[1]}"
    title="" author="" body=""
    if [ "$have_gh" = 1 ]; then
      if json="$(gh pr view "$num" --json title,author,body 2>/dev/null)"; then
        title="$(jq -r '.title' <<<"$json")"
        author="$(jq -r '.author.login // empty' <<<"$json")"
        body="$(jq -r '.body // ""' <<<"$json" | tr -d '\r')"
      fi
    fi
    # gh が無いとき: GitHub のマージコミットは本文 1 行目が PR 題名
    [ -n "$title" ] || title="$(git log -1 --format=%b "$sha" | sed -n '1p')"
    [ -n "$title" ] || title="$subject"

    type="other"
    if [[ "$title" =~ ^([a-z]+)(\([^\)]*\))?!?: ]]; then
      case "${BASH_REMATCH[1]}" in
        feat | fix | perf | refactor | docs | test | ci | build | chore) type="${BASH_REMATCH[1]}" ;;
      esac
    fi
    line="- #${num} ${title}"
    [ -n "$author" ] && line="${line} (@${author})"
    {
      echo "$line"
      [ -n "$body" ] && extract_changes <<<"$body"
    } >>"$tmp/$type"
    pr_count=$((pr_count + 1))
  else
    echo "- \`${sha:0:8}\` ${subject}" >>"$tmp/direct"
  fi
done < <(git log --first-parent --format='%H%x09%s' "${BASE}..${HEAD}")

commit_count="$(git rev-list --count "${BASE}..${HEAD}")"

{
  echo "**本番昇格 PR（dev → main）** — dev が更新されるたびに GitHub Actions が自動で作成/更新します（\`.github/workflows/promotion-pr.yml\`）。下の変更一覧はコミット履歴から機械的に作っています（AI 不使用・\`tools/ci/promotion-pr-body.sh\`）。"
  echo
  echo "## マージ時の注意（必読）"
  echo "- **必ず「Create a merge commit」でマージ**（squash / rebase は禁止 — dev と main の履歴が分岐し、以降の昇格が毎回コンフリクトします）。"
  echo "- **Promotion Guard が赤の場合**: dev と main の merge が実際に衝突しています。先に **main → dev の同期マージ PR**（merge commit・原則 dev 優先）をマージしてから、この PR を昇格してください。"
  echo "- 昇格（マージ）は運用担当が行います。マージすると Coolify が本番（\`nextjs-web-main\` / \`nextjs-kiosk-main\` ほか）を自動デプロイします。"
  echo
  echo "## 含まれる変更"
  echo "PR ${pr_count} 件 / コミット ${commit_count} 件（\`${BASE#origin/}..${HEAD#origin/}\`）"
  for t in "${TYPES[@]}"; do
    if [ -s "$tmp/$t" ]; then
      echo
      echo "### $(label "$t")"
      cat "$tmp/$t"
    fi
  done
  if [ -s "$tmp/direct" ]; then
    echo
    echo "### PR を通らずに dev へ入ったコミット"
    cat "$tmp/direct"
  fi
} >"$tmp/body.md"

if [ "$(wc -c <"$tmp/body.md")" -gt "$LIMIT" ]; then
  head -c "$LIMIT" "$tmp/body.md" | sed '$d'
  echo
  echo "…（本文の上限に達したため以降を省略。全件は \`git log --first-parent main..dev\`）"
else
  cat "$tmp/body.md"
fi
