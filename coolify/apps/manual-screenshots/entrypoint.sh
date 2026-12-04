#!/bin/bash
# マニュアルの画面イメージを撮って /out へ書き出し、そのあと待機する。
#
#   1. このコンテナの中に使い捨ての Postgres を立てる
#   2. デモシードを入れ、ビルド済みの nextjs-web / nextjs-kiosk を起動し、
#      tools/docs-screenshots/manifest.ts の全エントリを撮る（ja は全部、en / zh は
#      本文が言語つきで参照している分 — scripts/orchestrate.ts --locales）
#   3. /out を入れ替える。**撮れた分は入れ替え、撮れなかった分は前回の画像を残す**
#      （動画と違い 300 枚近くあるので、1 枚の失敗で全部を古いままにしない）。
#      nextjs-web の外の画面（Metabase など — 人が手元で撮って /out/external/ に置く）は
#      毎回そのまま引き継ぐ
#   4. manifest.json（配ってよい名前の一覧）を**最後に**書く
#   5. 全部撮れていれば /tmp/shots-ok を置いて待機（healthy = デプロイ成功）。
#      1 枚でも落ちていれば非 0 で終了 — 入れ替えは済んでいるが、デプロイは失敗として残る
set -euo pipefail

OUT_DIR=${MANUAL_SHOT_OUT:-/out}
# 止まった理由（進み具合の表示に出す — recorder-progress.sh）。
FAILED_MARK=/tmp/shots-failed

# 出力をログにも残す。イメージの HEALTHCHECK（tools/docs-screenshots/scripts/
# recorder-progress.sh）がこれを読んで進み具合を 1 行にまとめ、Coolify のデプロイログの
# 「Healthcheck logs: …」に出す — Coolify はコンテナの出力をデプロイログに流さないので、
# これが無いと 20 分以上「(no logs)」が並ぶだけになる。
RECORDER_LOG=/tmp/recorder.log
[ -f /tmp/recorder-started ] || touch /tmp/recorder-started
exec > >(tee -a "$RECORDER_LOG") 2>&1


# 再起動で撮り直さない（失敗を 20 分かけて延々くり返さない）。次のデプロイは
# 新しいコンテナなので、普通に撮る。
if [ -f /tmp/shots-attempted ]; then
  echo "!! このコンテナでは既に撮影を試みている。撮り直さずに待機する。" >&2
  echo "!! 直して push するか、deploy.sh で流し直すこと（新しいコンテナで撮る）。" >&2
  exec sleep infinity
fi
touch /tmp/shots-attempted

if [ ! -d "$OUT_DIR" ] || ! touch "$OUT_DIR/.write-test" 2>/dev/null; then
  echo "!! 出力先 $OUT_DIR に書けない。Coolify の Persistent Storage（bind mount）を確認すること。" >&2
  echo "出力先 $OUT_DIR に書けない（bind mount を確認）" > "$FAILED_MARK"
  exit 1
fi
rm -f "$OUT_DIR/.write-test"
mkdir -p "$OUT_DIR/external"

if [ -z "${GOTENBERG_URL:-}" ]; then
  echo "-- GOTENBERG_URL が無い: PDF のタブは「PDF generation failed」の画面で撮れる。" >&2
fi

echo "==> 使い捨ての Postgres を起動（このコンテナの中だけ。業務 DB にはつながない）"
export PGDATA=/tmp/pgdata
export POSTGRES_PASSWORD=shots
export POSTGRES_DB=ckk
docker-entrypoint.sh postgres -c listen_addresses=127.0.0.1 >/tmp/postgres.log 2>&1 &

export SHOT_DATABASE_URL="postgresql://postgres:shots@127.0.0.1:5432/ckk"
# Coolify はデプロイしたコミットを SOURCE_COMMIT で渡す。manifest.json に残す。
export SHOT_COMMIT=${SHOT_COMMIT:-${SOURCE_COMMIT:-}}

WORK=/tmp/shots-new
rm -rf "$WORK"
mkdir -p "$WORK"

cd /repo/tools/docs-screenshots
echo "==> 撮影（シード → 起動 → manifest.ts の全エントリ）"
CAPTURE_OK=true
if ! pnpm exec tsx scripts/orchestrate.ts --no-build --locales ja,en,zh --out "$WORK"; then
  CAPTURE_OK=false
  echo "!! 撮れなかった画面がある（上のログ）。撮れた分だけ入れ替え、残りは前回の画像を残す。" >&2
  echo "---- postgres.log（末尾）----" >&2
  tail -n 20 /tmp/postgres.log >&2 || true
fi

echo "==> 入れ替え"
# 撮れなかった分は前回の画像を引き継ぐ。
shopt -s nullglob
for f in "$OUT_DIR"/*.png; do
  name=$(basename "$f")
  [ -e "$WORK/$name" ] || cp -p "$f" "$WORK/$name"
done
# nextjs-web の外の画面（Metabase など）は人が置いたものをそのまま使う。
for f in "$OUT_DIR"/external/*.png; do
  cp -p "$f" "$WORK/$(basename "$f")"
done
shopt -u nullglob

# 画像を先に置き、配る名前の一覧（manifest.json）を最後に書く — 一覧に載った名前は
# 必ずファイルがある状態を保つ。
cp -p "$WORK"/*.png "$OUT_DIR"/ 2>/dev/null || true
node -e '
const fs = require("fs");
const [dir, commit] = process.argv.slice(1);
const files = fs.readdirSync(dir)
  .filter((f) => /^[A-Za-z0-9][A-Za-z0-9_-]{0,95}(\.(en|zh))?\.png$/.test(f))
  .sort();
const tmp = `${dir}/.manifest.json.tmp`;
fs.writeFileSync(tmp, JSON.stringify({ commit: commit || null, capturedAt: new Date().toISOString(), files }, null, 2) + "\n");
fs.renameSync(tmp, `${dir}/manifest.json`);
console.log(`manifest.json: ${files.length} files`);
' "$WORK" "$SHOT_COMMIT"
mv "$WORK/manifest.json" "$OUT_DIR/manifest.json"

# 一覧から外れた古い画像を片付ける（manifest.ts から消した画面）。
node -e '
const fs = require("fs");
const dir = process.argv[1];
const keep = new Set(JSON.parse(fs.readFileSync(`${dir}/manifest.json`, "utf8")).files);
let n = 0;
for (const f of fs.readdirSync(dir)) {
  if (f.endsWith(".png") && !keep.has(f)) { fs.unlinkSync(`${dir}/${f}`); n++; }
}
if (n) console.log(`removed ${n} stale file(s)`);
' "$OUT_DIR"

# nextjs-web は別の uid（1001）で読む。読めるようにしておく。
chmod -R a+rX "$OUT_DIR"

pg_ctl -D "$PGDATA" -m fast stop >/dev/null 2>&1 || pkill postgres || true

if [ "$CAPTURE_OK" != true ]; then
  echo "!! 撮影に失敗した画面がある。入れ替えは済んだが、デプロイは失敗として残す。" >&2
  failed_ids=$(grep -E "^[[:space:]]*✘" "$RECORDER_LOG" | sed -E 's/.*› //; s/ \(.*//' | sort -u | tr '\n' ' ')
  echo "撮れなかった画面: ${failed_ids:-（ログを参照 — 起動や準備の段で止まった）}。撮れた分は入れ替え済み" > "$FAILED_MARK"
  exit 1
fi

echo "==> 撮影完了"
touch /tmp/shots-ok
exec sleep infinity
