#!/usr/bin/env bash
# dependency-scan.sh — 依存ライブラリの既知の脆弱性を集め、1 つの要約にする。
#
# security-review-on-merge.yml が dev への merge ごとに呼び、要約を Claude に渡して
# issue を立てさせる。**止めるための検査ではない**（それは dependency-audit.sh —
# 本番依存の high 以上で PR を止める）。ここは全重大度・dev 依存も含めて集め、
# 「どれを issue にするか」の判断は Claude に任せる。advisory は merge と無関係に
# 日々増えるので、差分ではなく**毎回ツリー全体**を見る。
#
# 見るもの:
#   npm    … pnpm audit（ルートの workspace / shared-db / tools/docs-screenshots —
#             後ろ 2 つは workspace 外で lockfile が別）。--prod でも回し、本番依存かを区別
#   Python … pip-audit（リポジトリ内の requirements*.txt ごと）
#
# 出力（第 1 引数のディレクトリ、既定 /tmp/dep-scan）:
#   summary.json … [{ ecosystem, project, package, version?, severity, ids, title, url,
#                     vulnerable, patched, prod, paths }]
#   summary.md   … 人が読む表（GITHUB_STEP_SUMMARY にも足す）
#   raw/         … 各ツールの生の出力
#
# 監査エンドポイントに届かない等で一部が取れなくても止めない — 取れなかったものは
# summary.json の errors に残す（「脆弱性が無い」と「調べられなかった」を混ぜない）。
set -uo pipefail
cd "$(dirname "$0")/../.."
OUT="${1:-/tmp/dep-scan}"
rm -rf "$OUT" && mkdir -p "$OUT/raw"

# ── npm ────────────────────────────────────────────────────────────────
npm_projects=(".:root" "shared-db:shared-db" "tools/docs-screenshots:docs-screenshots")
for entry in "${npm_projects[@]}"; do
  dir=${entry%%:*} name=${entry##*:}
  [ -f "$dir/pnpm-lock.yaml" ] || continue
  flags=()
  [ "$dir" != "." ] && flags+=(--ignore-workspace)
  (cd "$dir" && pnpm audit --json ${flags[@]+"${flags[@]}"}) > "$OUT/raw/npm-$name.json" 2> "$OUT/raw/npm-$name.err"
  (cd "$dir" && pnpm audit --json --prod ${flags[@]+"${flags[@]}"}) > "$OUT/raw/npm-$name.prod.json" 2>> "$OUT/raw/npm-$name.err"
done

# ── Python ─────────────────────────────────────────────────────────────
PIP_AUDIT="${PIP_AUDIT:-pip-audit}"
if command -v "$PIP_AUDIT" > /dev/null 2>&1; then
  while IFS= read -r req; do
    name=$(dirname "$req" | tr '/' '_')
    # まず依存を解決して推移的な依存まで見る。解決できない（そのプラットフォームに
    # wheel が無い等）ときは、ピン留めされた直接依存だけを見る（requirements は全部 ==）。
    if ! "$PIP_AUDIT" -r "$req" --format json --progress-spinner off \
      > "$OUT/raw/py-$name.json" 2> "$OUT/raw/py-$name.err"; then
      if grep -q '"dependencies"' "$OUT/raw/py-$name.json" 2> /dev/null; then
        : # 脆弱性が見つかって非 0 で終わっただけ
      elif "$PIP_AUDIT" -r "$req" --no-deps --disable-pip --format json --progress-spinner off \
        > "$OUT/raw/py-$name.json" 2>> "$OUT/raw/py-$name.err"; then
        echo "direct" > "$OUT/raw/py-$name.directonly"
      else
        grep -q '"dependencies"' "$OUT/raw/py-$name.json" 2> /dev/null && echo "direct" > "$OUT/raw/py-$name.directonly"
      fi
    fi
    echo "$req" > "$OUT/raw/py-$name.path"
  done < <(git ls-files '*requirements*.txt')
else
  echo "pip-audit が無い — Python は見ていない" > "$OUT/raw/py-missing.err"
fi

# ── 要約 ───────────────────────────────────────────────────────────────
node - "$OUT" <<'JS'
const fs = require("node:fs");
const path = require("node:path");
const out = process.argv[2];
const raw = path.join(out, "raw");
const rows = [];
const errors = [];
const read = (f) => {
  try {
    const t = fs.readFileSync(f, "utf8").trim();
    return t ? JSON.parse(t) : null;
  } catch {
    return null;
  }
};
const SEV = { critical: 4, high: 3, moderate: 2, medium: 2, low: 1, info: 0, unknown: 0 };

for (const f of fs.readdirSync(raw)) {
  const m = f.match(/^npm-(.+)\.json$/);
  if (!m || f.endsWith(".prod.json")) continue;
  const name = m[1];
  const all = read(path.join(raw, f));
  const prod = read(path.join(raw, `npm-${name}.prod.json`));
  if (!all?.advisories) {
    errors.push(`npm ${name}: 監査結果を取れなかった（${fs.readFileSync(path.join(raw, `npm-${name}.err`), "utf8").split("\n")[0] || "出力なし"}）`);
    continue;
  }
  const prodIds = new Set(Object.keys(prod?.advisories ?? {}));
  for (const [id, a] of Object.entries(all.advisories)) {
    rows.push({
      ecosystem: "npm",
      project: name,
      package: a.module_name,
      severity: a.severity,
      ids: [a.github_advisory_id, ...(a.cves ?? [])].filter(Boolean),
      title: a.title,
      url: a.url,
      vulnerable: a.vulnerable_versions,
      patched: a.patched_versions,
      prod: prodIds.has(id),
      paths: [...new Set((a.findings ?? []).flatMap((x) => x.paths ?? []))].slice(0, 5),
    });
  }
}

for (const f of fs.readdirSync(raw)) {
  const m = f.match(/^py-(.+)\.json$/);
  if (!m) continue;
  const req = fs.readFileSync(path.join(raw, `py-${m[1]}.path`), "utf8").trim();
  const data = read(path.join(raw, f));
  const deps = Array.isArray(data) ? data : data?.dependencies;
  if (!deps) {
    errors.push(`python ${req}: pip-audit の結果を取れなかった（${fs.readFileSync(path.join(raw, `py-${m[1]}.err`), "utf8").split("\n").filter(Boolean).pop() || "出力なし"}）`);
    continue;
  }
  if (fs.existsSync(path.join(raw, `py-${m[1]}.directonly`))) errors.push(`python ${req}: 依存を解決できず、直接依存（ピン留め）だけを見た — 推移的な依存は未確認`);
  for (const d of deps) {
    for (const v of d.vulns ?? []) {
      rows.push({
        ecosystem: "pypi",
        project: req,
        package: d.name,
        version: d.version,
        severity: "unknown", // pip-audit は重大度を返さない — Claude が advisory を見て判断する
        ids: [v.id, ...(v.aliases ?? [])],
        title: (v.description ?? "").split("\n")[0].slice(0, 200),
        url: `https://osv.dev/vulnerability/${v.id}`,
        vulnerable: d.version,
        patched: (v.fix_versions ?? []).join(", ") || null,
        prod: true, // requirements はそのままイメージに入る
        paths: [req],
      });
    }
  }
}
if (fs.existsSync(path.join(raw, "py-missing.err"))) errors.push("python: pip-audit が無く、Python 依存は見ていない");

rows.sort((a, b) => (SEV[b.severity] ?? 0) - (SEV[a.severity] ?? 0) || a.package.localeCompare(b.package));
fs.writeFileSync(path.join(out, "summary.json"), JSON.stringify({ count: rows.length, errors, advisories: rows }, null, 2));

const md = [
  `### 依存の脆弱性（${rows.length} 件）`,
  "",
  ...(errors.length ? ["**調べられなかったもの**", ...errors.map((e) => `- ${e}`), ""] : []),
  "| 重大度 | 本番 | エコシステム | パッケージ | 該当 | 修正版 | ID |",
  "|---|---|---|---|---|---|---|",
  ...rows.map(
    (r) =>
      `| ${r.severity} | ${r.prod ? "○" : "dev"} | ${r.ecosystem} (${r.project}) | ${r.package} | ${r.vulnerable ?? ""} | ${r.patched ?? "—"} | ${r.ids[0] ?? ""} |`,
  ),
].join("\n");
fs.writeFileSync(path.join(out, "summary.md"), md);
console.log(md);
JS

if [ -n "${GITHUB_STEP_SUMMARY:-}" ]; then
  cat "$OUT/summary.md" >> "$GITHUB_STEP_SUMMARY"
fi
exit 0
