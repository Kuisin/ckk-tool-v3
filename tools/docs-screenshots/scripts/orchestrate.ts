/**
 * orchestrate.ts — スクリーンショット撮影の一括オーケストレーション。
 *
 * フロー（既定 = docs:shots）:
 *   1. ローカル一時 Postgres（groonga/pgroonga, tmpfs, :55432）を起動
 *   2. shared-db の migrate deploy + シード SQL + レガシー import を適用
 *   3. nextjs-web を production build → :3100 で起動
 *   4. Playwright で manifest を撮影 → lint
 *   5. 全て破棄（コンテナ削除・アプリ停止）— 共有 dev DB には一切触れない
 *
 * フラグ:
 *   --seed-only   1–2 だけ実行し、DB を起動したまま終了（手動確認用）
 *   --reuse       1–3 をスキップ（APP_URL の起動済みスタックに対して撮影）
 *   --only <id>   manifest の 1 エントリだけ撮影。カンマ区切りで複数指定可
 *                 （`--only a,b,c`）— playwright の -g へ選言として展開する。
 *   --locale <ja|en|zh>
 *                 撮影ユーザー（demo_shot・admin 撮影用の demo1）の表示言語。
 *                 既定 ja（省略時は今までどおり）。**アプリの再ビルド・再起動は
 *                 不要** — 言語は app.users.locale をリクエストごとに読むだけ
 *                 なので（i18n/request.ts）、DB の値を書き換えて撮り直すだけで
 *                 よい（このスクリプトが `seed()` の直後・`--reuse` の直前に
 *                 UPDATE する）。PNG のファイル名は ja だけ `<id>.png`
 *                 （既存 240 枚と後方互換）、en/zh は `<id>.en.png` /
 *                 `<id>.zh.png`（screenshots.spec.ts が env SHOT_LOCALE で判断）。
 *                 manifest.ts の `steps` 側で日本語の直書きセレクタを
 *                 `text(currentLocale(), "ns.key")`（i18n-text.ts）へ置き換えた
 *                 エントリだけが en/zh でも正しく要素を見つけられる —
 *                 未対応のエントリは en/zh では失敗しうる（既知の制約。
 *                 README 参照）。
 *   --verify      コミット済み PNG を上書きせず一時出力へ撮影し、pixelmatch で
 *                 比較（diff 比率 >= 0.1% で失敗）— 決定性の受け入れ確認。
 *                 committed 側に無い名前（初回の en/zh 撮影など）は警告して
 *                 スキップする（verify-diff.ts）。
 *   --skip-seed <file[,file]>
 *                 指定のデモシードを流さない（部分名一致）。データモデル変更に
 *                 追随できていないシードがあるとき、それに依存しない画面だけを
 *                 撮り直すための逃げ道。**既定では全て流す** — 依存する画面の
 *                 撮影は当然失敗するので、使ったらログに出る警告を読むこと。
 *
 * 前提: Docker / pnpm。psql・gunzip はコンテナ内で実行するので不要。
 *
 * 環境変数（既定のまま使えるが、**別のワークツリーが同時に撮っているときは
 * 4 つまとめて変える**。既定値のままだと相手の DB コンテナを消してしまう）:
 *   SHOT_DB_CONTAINER  使い捨て DB のコンテナ名（既定 ckk-shots-db）
 *   SHOT_DB_PORT       DB のホスト側ポート（既定 55432）
 *   SHOT_APP_PORT      nextjs-web のポート（既定 3100）
 *   SHOT_KIOSK_PORT    nextjs-kiosk のポート（既定 3101）
 *   SHOT_DEV_APP_PORT  開発中の機能を撮る 2 本目の nextjs-web（APP_ENV=dev）のポート
 *                      （既定 3103）。manifest の `env: "dev"` のエントリを撮るときだけ
 *                      起動する（下の startApps 参照）。
 *   SHOT_GOTENBERG_PORT PDF レンダラ（Gotenberg）のポート（既定 3102）。
 *                      コンテナ名は `<SHOT_DB_CONTAINER>-gotenberg`。これが無いと
 *                      PDF タブの撮影が「PDF generation failed」の画像になる
 *                      （実際に quote-pdf-01 がその画像のままコミットされていた）。
 *
 *   SHOT_DATABASE_URL  **docker を使わず、この DB へシードする**（外部 DB モード）。
 *                      コンテナの中から走らせるとき用（録画用の
 *                      coolify/apps/manual-videos — 中に docker が無く、DB は
 *                      compose の隣のサービス）。この DB は起動も削除もしない。
 *                      psql を PATH から使う。**空の使い捨て DB を渡すこと** —
 *                      シードは固定 ID のデモデータを入れるので、実データのある
 *                      DB に向けてはいけない。
 */

import { execFileSync, spawn, type ChildProcess } from "node:child_process";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { shots } from "../manifest";
import { ROLE_LOGIN_SQL, roleDatabaseUrl } from "./db-roles";

const HERE = join(fileURLToPath(import.meta.url), "../..");
const REPO = resolve(HERE, "../..");
const SHARED_DB = join(REPO, "shared-db");
const NEXTJS_WEB = join(REPO, "coolify/apps/nextjs-web");
const NEXTJS_KIOSK = join(REPO, "coolify/apps/nextjs-kiosk");
/**
 * 撮った PNG の置き場。**リポジトリの中ではない** — 画面イメージは git に入れない
 * （撮影はデプロイの後で Coolify の manual-screenshots アプリが行う —
 * coolify/apps/manual-screenshots）。手元では `.shots-out/`（.gitignore 済み）に書き、
 * `--out <dir>` で変えられる。マニュアルの画面で見たいときは nextjs-web を
 * `MANUAL_SHOT_DIR=<この置き場>` で起動する（manifest.json もここに書く）。
 */
const SHOT_DIR = resolve(
  (() => {
    const i = process.argv.indexOf("--out");
    return i >= 0 ? process.argv[i + 1] : undefined;
  })() ?? join(HERE, ".shots-out"),
);

const DB_PORT = Number(process.env.SHOT_DB_PORT ?? 55432);
const APP_PORT = Number(process.env.SHOT_APP_PORT ?? 3100);
const APP_URL = process.env.APP_URL ?? `http://localhost:${APP_PORT}`;
const DEV_APP_PORT = Number(process.env.SHOT_DEV_APP_PORT ?? 3103);
const DEV_APP_URL = process.env.DEV_APP_URL ?? `http://localhost:${DEV_APP_PORT}`;
const KIOSK_PORT = Number(process.env.SHOT_KIOSK_PORT ?? 3101);
const KIOSK_URL = process.env.KIOSK_URL ?? `http://localhost:${KIOSK_PORT}`;
// 同じマシンで別のワークツリーが同時に撮っていることがある（この машина は
// ~20 個のワークツリーを抱えている）。ポートは既に環境変数で逃がせるのに
// コンテナ名だけ固定だったので、2 本目を動かすと 1 本目の DB を
// `docker rm -f` で消してしまう（後始末が名前だけで相手を決めるため）。
// 名前も逃がして、SHOT_* を揃えて渡せば完全に独立して回せるようにする。
const DB_CONTAINER = process.env.SHOT_DB_CONTAINER ?? "ckk-shots-db";
const DB_IMAGE = "groonga/pgroonga:4.0.6-alpine-17";
const GOTENBERG_CONTAINER = `${DB_CONTAINER}-gotenberg`;
const GOTENBERG_PORT = Number(process.env.SHOT_GOTENBERG_PORT ?? 3102);
const GOTENBERG_IMAGE = "gotenberg/gotenberg:8.17";
const GOTENBERG_URL = `http://127.0.0.1:${GOTENBERG_PORT}`;
const EXTERNAL_DATABASE_URL = process.env.SHOT_DATABASE_URL;
const DATABASE_URL = EXTERNAL_DATABASE_URL ?? `postgresql://postgres:shots@127.0.0.1:${DB_PORT}/ckk`;
const AUTH_SECRET = "docs-screenshots-fixed-secret-not-production";
// フッターに出るバージョン。**固定しないと撮り直すたびに全画像が変わる** —
// 未設定だと AppFooter が "0.0.0" にフォールバックするので、撮る人の環境
// （.env の有無）で 200 枚超が一斉に差分になっていた。中身は撮影用の固定値。
const APP_VERSION = "0.1.0-local";

// import:legacy（BP マスタ）より前に流す基盤シード。
// 権限コード / 業務ロール / フィーチャーフラグ自体は migration が入れるので、
// ここに残すのは **撮影用 DB にしか居ないデモユーザー** 関連だけ。
// 順序が重要: demo-users を rbac より先に（rbac-seed の demo1〜5 ロール割当は
// ユーザーが既に居るときだけ効く — 逆順だと 1 回目と 2 回目で結果が変わる）。
const SEED_FILES_PRE = [
  // 本番には入れないマスタ（素材 / 拠点 / 不良種類 / 承認フロー）。
  // 材種・工程マスタ・価格試算設定・RBAC・フラグは migration が入れる。
  "sql/extended-master-seed.sql",
  "sql/demo-users-seed.sql",
  "sql/rbac-seed.sql", // デモユーザーへのロール割当（権限定義そのものは migration）
  "sql/dev-role-users-seed.sql",
  "sql/screenshot-user-seed.sql",
];
// BP マスタ前提のデモデータ。
// kiosk-steps-demo-seed は既存の order_acceptances（実運用データ）前提のため
// まっさらな DB では流せない — 受注〜指示書チェーンのシードが将来できたら追加。
// 順序が重要: sales（デモ顧客/製品/販売伝票）→ masters（架空仕入先/拠点/保管・
// 作業場所/検査テンプレート）→ purchase（購買依頼/発注/入荷 — BP-90003/90004 前提）
// → production（受注→指示書チェーン/在庫 — BP-90004・F01 前提）→ shipping-billing
// （出荷/納品/請求/締日 — production の sales_orders 前提）。
const SEED_FILES_POST = [
  "sql/manufacturing-demo-seed.sql",
  "sql/audit-demo-seed.sql",
  "sql/sales-demo-seed.sql",
  "sql/masters-demo-seed.sql",
  "sql/purchase-demo-seed.sql",
  "sql/production-demo-seed.sql",
  "sql/shipping-billing-demo-seed.sql",
  // 一般カテゴリ（GF11 フォーム / GD11 社内文書）。作成者が demo_shot なので
  // screenshot-user-seed（PRE）の後ならどこでもよいが、system-demo-seed の
  // 監査ログ正規化より前に置く。
  "sql/general-demo-seed.sql",
  "sql/system-demo-seed.sql",
  // 再研磨品目（MP21）だけ。工程リスト・注文・価格表は**作らない** —
  // 理由はシードの頭に書いてある（既存の撮影がずれる / e2e の自動選択が止まる）。
  "sql/regrind-demo-seed.sql",
  // キオスク撮影用の端末（既知トークン）+ カード（PIN 4321・demo_shot 割当）。
  // 拠点 F01（masters-demo）とユーザー demo_shot が先に要るので最後。
  "sql/kiosk-shot-seed.sql",
  // 開発中の機能（取引先ポータル / API クライアント / ディスプレイ — manifest の
  // `env: "dev"`）の撮影データ + now() で入った行の日時の固定。**必ず最後** —
  // 日時の固定は「ここまでに流した行」にしか効かない。
  "sql/dev-features-demo-seed.sql",
];

const args = process.argv.slice(2);
const flag = (f: string) => args.includes(f);
const flagValue = (f: string): string | undefined => {
  const i = args.indexOf(f);
  return i >= 0 ? args[i + 1] : undefined;
};

// ── ロケール ──────────────────────────────────────────────────────────────────
// アプリの言語は URL ではなく app.users.locale（ログイン中ユーザーの設定）で
// 決まる（i18n/request.ts）。next-intl のリクエスト設定は毎リクエスト DB を
// 読むので、**アプリの再ビルド・再起動は要らない** — DB の値を書き換えて
// 撮り直すだけで ja/en/zh を切り替えられる。
//
// PNG のファイル名は ja だけ従来どおり `<id>.png`（コミット済み 240 枚との
// 後方互換）、en/zh は `<id>.en.png` / `<id>.zh.png`（screenshots.spec.ts が
// env SHOT_LOCALE を見て決める）。
const LOCALES = ["ja", "en", "zh"] as const;
type Locale = (typeof LOCALES)[number];
const LOCALE = (flagValue("--locale") ?? "ja") as Locale;
if (!LOCALES.includes(LOCALE)) {
  throw new Error(`--locale must be one of ${LOCALES.join("/")}, got "${LOCALE}"`);
}

/**
 * 撮影用ユーザー（demo_shot / admin 撮影用の demo1）の表示言語を切り替える。
 * DB が起動していればいつでも呼べる（アプリの再起動は不要）。
 */
function setLocale(locale: Locale = LOCALE): void {
  log(`locale: ${locale} (demo_shot, demo1)`);
  psqlInput(
    `UPDATE app.users SET locale = '${locale}' WHERE username IN ('demo_shot', 'demo1');`,
  );
}

function sh(cmd: string, cmdArgs: string[], opts: { cwd?: string; env?: NodeJS.ProcessEnv; input?: Buffer } = {}): string {
  return execFileSync(cmd, cmdArgs, {
    cwd: opts.cwd,
    env: { ...process.env, ...opts.env },
    input: opts.input,
    stdio: opts.input ? ["pipe", "pipe", "inherit"] : ["ignore", "pipe", "inherit"],
    encoding: undefined,
  }) as unknown as string;
}

function log(msg: string): void {
  console.log(`\x1b[36m[shots]\x1b[0m ${msg}`);
}

async function sleep(ms: number): Promise<void> {
  await new Promise((r) => setTimeout(r, ms));
}

// ── 1. ephemeral DB ──────────────────────────────────────────────────────────

function containerRunning(): boolean {
  try {
    const out = sh("docker", ["ps", "-q", "-f", `name=^${DB_CONTAINER}$`]);
    return out.toString().trim() !== "";
  } catch {
    return false;
  }
}

/** 外部 DB モード: 起動はせず、つながるまで待つだけ。 */
async function waitForExternalDb(): Promise<void> {
  log("external DB (SHOT_DATABASE_URL) — waiting for it to accept connections");
  for (let i = 0; i < 60; i++) {
    try {
      sh("psql", [DATABASE_URL, "-q", "-At", "-c", "select 1"]);
      log("postgres is ready");
      return;
    } catch {
      await sleep(1000);
    }
  }
  throw new Error("external postgres did not become ready in 60s");
}

async function startDb(): Promise<void> {
  if (EXTERNAL_DATABASE_URL) return waitForExternalDb();
  if (containerRunning()) {
    log(`DB container ${DB_CONTAINER} already running — reusing`);
    return;
  }
  log(`starting ${DB_IMAGE} on :${DB_PORT} (tmpfs, throwaway)`);
  sh("docker", [
    "run", "-d", "--rm",
    "--name", DB_CONTAINER,
    "-p", `${DB_PORT}:5432`,
    "--tmpfs", "/var/lib/postgresql/data",
    "-e", "POSTGRES_PASSWORD=shots",
    "-e", "POSTGRES_DB=ckk",
    DB_IMAGE,
  ]);
  for (let i = 0; i < 60; i++) {
    try {
      sh("docker", ["exec", DB_CONTAINER, "pg_isready", "-U", "postgres", "-d", "ckk"]);
      log("postgres is ready");
      return;
    } catch {
      await sleep(1000);
    }
  }
  throw new Error("postgres did not become ready in 60s");
}

function startGotenberg(): void {
  if (EXTERNAL_DATABASE_URL) return; // 外部 DB モード（コンテナ内実行）では docker が無い
  try {
    sh("docker", ["rm", "-f", GOTENBERG_CONTAINER]);
  } catch {
    /* none */
  }
  log(`PDF renderer ${GOTENBERG_CONTAINER} on :${GOTENBERG_PORT}`);
  sh("docker", ["run", "-d", "--name", GOTENBERG_CONTAINER, "-p", `${GOTENBERG_PORT}:3000`, GOTENBERG_IMAGE]);
}

function stopGotenberg(): void {
  if (EXTERNAL_DATABASE_URL) return;
  try {
    sh("docker", ["rm", "-f", GOTENBERG_CONTAINER]);
  } catch {
    /* already gone */
  }
}

function stopDb(): void {
  if (EXTERNAL_DATABASE_URL) return; // 借り物の DB は消さない
  try {
    sh("docker", ["rm", "-f", DB_CONTAINER]);
    log("DB container removed");
  } catch {
    /* already gone */
  }
}

// ── 2. migrate + seed ────────────────────────────────────────────────────────

function psqlFile(path: string): void {
  psqlInput(readFileSync(path));
}

function psqlInput(sql: Buffer | string): void {
  if (EXTERNAL_DATABASE_URL) {
    sh("psql", [DATABASE_URL, "-v", "ON_ERROR_STOP=1", "-q"], {
      input: Buffer.isBuffer(sql) ? sql : Buffer.from(sql),
    });
    return;
  }
  sh(
    "docker",
    ["exec", "-i", DB_CONTAINER, "psql", "-U", "postgres", "-d", "ckk", "-v", "ON_ERROR_STOP=1", "-q"],
    { input: Buffer.isBuffer(sql) ? sql : Buffer.from(sql) },
  );
}

function seed(): void {
  if (!existsSync(join(SHARED_DB, "node_modules"))) {
    log("installing shared-db deps (first run)");
    // --ignore-workspace が要る: shared-db はルートの pnpm workspace の
    // メンバーではないので、付けないと pnpm がルートまで登って**ルートの**
    // 依存を入れ、shared-db/node_modules は空のまま次の prisma が落ちる
    // （node_modules を持たない新しいワークツリーで必ず起きる）。
    sh("pnpm", ["install", "--frozen-lockfile", "--ignore-workspace"], {
      cwd: SHARED_DB,
    });
  }
  // ベースライン（2026-08-24 のスクウォッシュ）は directory.* も作り、初期マスタ /
  // RBAC / フィーチャーフラグも migration として入るので、directory-bootstrap も
  // P3005 回避（空の _prisma_migrations 手動作成）もシード流しも要らない。
  log("prisma migrate deploy");
  sh("pnpm", ["exec", "prisma", "migrate", "deploy"], {
    cwd: SHARED_DB,
    env: { DATABASE_URL },
  });
  for (const f of SEED_FILES_PRE) {
    log(`seed: ${f}`);
    psqlFile(join(SHARED_DB, f));
  }
  const importsDir = join(REPO, "tools/data-migration/imports");
  if (existsSync(importsDir)) {
    // 999_audit_backfill は旧スキーマ前提（e.base_unit_price）で新規 DB では
    // 落ちる + 撮影に不要なのでスキップ。マスタ import（010_bp 等）だけ流す。
    for (const f of sh("ls", [importsDir])
      .toString()
      .trim()
      .split("\n")
      .filter((n) => n.endsWith(".sql.gz") && !n.startsWith("999_"))
      .sort()) {
      log(`legacy import: ${f}`);
      const gunzipped = execFileSync("gunzip", ["-c", join(importsDir, f)], { maxBuffer: 256 * 1024 * 1024 });
      psqlInput(gunzipped);
    }
  }
  const skips = (flagValue("--skip-seed") ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  for (const f of SEED_FILES_POST) {
    if (skips.some((s) => f.includes(s))) {
      log(`seed: ${f} — SKIPPED (--skip-seed). このシードに依存する画面は撮れない`);
      continue;
    }
    log(`seed: ${f}`);
    psqlFile(join(SHARED_DB, f));
  }
  // アプリは本番と同じロール（app / kiosk）で繋ぐ（scripts/db-roles.ts）。
  // 権限はシードのあと — grants.sql は「いまある表」に付けるので最後に流す。
  log("grants.sql + app / kiosk ロール");
  psqlFile(join(SHARED_DB, "sql/grants.sql"));
  psqlInput(ROLE_LOGIN_SQL);
  log("seeding complete");
}

// ── 3. app build + start ─────────────────────────────────────────────────────

function buildApp(): void {
  // 画面イメージはビルドに入らない（本文の参照は /manual-media/shots/ の URL に
  // 置き換わる）ので、以前のような「未撮影のプレースホルダを先に置く」手当ては要らない。
  // マニュアルの生成物（.source）を先に作る（まっさらなチェックアウトでは無いまま
  // next build が落ちることがある — scripts/scenarios.ts と同じ手当て）。
  execFileSync("pnpm", ["exec", "fumadocs-mdx"], { cwd: NEXTJS_WEB, stdio: "inherit" });
  log("next build (production)");
  execFileSync("pnpm", ["run", "build"], {
    cwd: NEXTJS_WEB,
    env: { ...process.env, DATABASE_URL, NEXT_PUBLIC_APP_VERSION: APP_VERSION },
    stdio: "inherit",
  });
}

/**
 * キオスク（現場タブレット）アプリのビルド・起動。
 * 別アプリ・別ポートだが DB は同じ使い捨て DB を見る。
 * KIOSK_ATTESTATION は設定しない（設定すると Android ラッパー以外は弾かれる）。
 */
function buildKiosk(): void {
  log("next build (kiosk)");
  execFileSync("pnpm", ["run", "build"], {
    cwd: NEXTJS_KIOSK,
    env: { ...process.env, DATABASE_URL, NEXT_PUBLIC_APP_VERSION: APP_VERSION },
    stdio: "inherit",
  });
}

let kioskProc: ChildProcess | null = null;

async function startKiosk(): Promise<void> {
  log(`kiosk server on :${KIOSK_PORT}`);
  kioskProc = spawn("pnpm", ["run", "start"], {
    cwd: NEXTJS_KIOSK,
    env: {
      ...process.env,
      DATABASE_URL: roleDatabaseUrl(DATABASE_URL, "kiosk"),
      NODE_ENV: "production",
      PORT: String(KIOSK_PORT),
      // キオスクのサーバーは HOSTNAME で待ち受ける。コンテナの中では Docker が
      // HOSTNAME にコンテナ ID を入れるので、そのままだとコンテナの IP でだけ
      // 待ち受け、下の localhost への確認が届かない（撮影アプリで実際に落ちた —
      // 手元の Mac では HOSTNAME が無いので起きない）。
      HOSTNAME: "0.0.0.0",
      KIOSK_WS_SECRET: "docs-screenshots-fixed-ws-secret",
    },
    stdio: "inherit",
  });
  for (let i = 0; i < 60; i++) {
    try {
      const res = await fetch(`${KIOSK_URL}/api/healthz`);
      if (res.ok) {
        log("kiosk is up");
        return;
      }
    } catch {
      /* not up yet */
    }
    await sleep(1000);
  }
  throw new Error("kiosk did not become ready in 60s");
}

function stopKiosk(): void {
  if (kioskProc && !kioskProc.killed) {
    kioskProc.kill("SIGTERM");
    log("kiosk stopped");
  }
}

let appProc: ChildProcess | null = null;
let devAppProc: ChildProcess | null = null;

/**
 * nextjs-web を 1 本起動する。同じビルド（.next）を 2 本で共有してよい —
 * `next start` は読むだけ。
 *
 * appEnv は見た目と公開範囲を決める（lib/app-env.ts）:
 *   main … 本番相当の見た目（開発環境バーなし・リリース済みアプリのみ）。既定。
 *   dev  … src/config/dev-features.json が dev に閉じている機能も開く。manifest の
 *          `env: "dev"` のエントリだけがこちらを撮る。開発環境バーは撮影側
 *          （screenshots.spec.ts DEV_LOOK_CSS）が隠して main と同じ見た目に揃える。
 */
async function startAppInstance(
  port: number,
  url: string,
  appEnv: "main" | "dev",
): Promise<ChildProcess> {
  log(`next start on :${port} (APP_ENV=${appEnv})`);
  const proc = spawn("pnpm", ["exec", "next", "start", "-p", String(port)], {
    cwd: NEXTJS_WEB,
    env: {
      ...process.env,
      DATABASE_URL: roleDatabaseUrl(DATABASE_URL, "app"),
      AUTH_SECRET,
      AUTH_URL: url,
      // 外部 DB モード（撮影アプリの中）では、PDF レンダラは env で渡された隣の
      // サービス（gotenberg-dev など）を使う。
      ...(EXTERNAL_DATABASE_URL
        ? process.env.GOTENBERG_URL
          ? { GOTENBERG_URL: process.env.GOTENBERG_URL }
          : {}
        : { GOTENBERG_URL }),
      NODE_ENV: "production",
      APP_ENV: appEnv,
      // 外向き Webhook（XA11）は署名鍵を暗号化して保管する鍵が無いと「暗号鍵が
      // 設定されていません」の警告を出す。撮影用の固定値（本物の秘密ではない）。
      // dev だけに渡す — main の撮影（XI11 AI プロバイダの未設定表示など）は変えない。
      ...(appEnv === "dev"
        ? { SETTINGS_ENCRYPTION_KEY: "docs-screenshots-fixed-settings-key-not-production" }
        : {}),
    },
    stdio: "inherit",
  });
  for (let i = 0; i < 60; i++) {
    try {
      const res = await fetch(`${url}/login`);
      if (res.ok) {
        log(`app is up (:${port})`);
        return proc;
      }
    } catch {
      /* not up yet */
    }
    await sleep(1000);
  }
  throw new Error(`app on :${port} did not become ready in 60s`);
}

/** 今回撮る manifest のエントリ（--only で絞ったもの）。 */
function selectedShots(): typeof shots {
  const only = flagValue("--only");
  if (!only) return shots;
  const ids = new Set(only.split(",").map((s) => s.trim()).filter(Boolean));
  return shots.filter((s) => ids.has(s.id));
}

/**
 * 今回の撮影に dev のアプリが要るか。**要らなければ起動しない** — 既定の撮影
 * （env を書いていない 300 枚弱）の挙動と所要時間は変えない。
 */
function needsDevApp(): boolean {
  return selectedShots().some((s) => s.env === "dev");
}

async function startApp(): Promise<void> {
  // 本番相当の見た目で撮る: 開発環境バー非表示 + リリース済みアプリのみ表示
  appProc = await startAppInstance(APP_PORT, APP_URL, "main");
  if (needsDevApp()) {
    devAppProc = await startAppInstance(DEV_APP_PORT, DEV_APP_URL, "dev");
  }
}

function stopApp(): void {
  for (const p of [appProc, devAppProc]) {
    if (p && !p.killed) p.kill("SIGTERM");
  }
  log("app stopped");
}

// ── 4. capture / verify / lint ───────────────────────────────────────────────

/**
 * 1 回の撮影。`locale` / `onlyIds` を渡さなければ従来どおり（--locale / --only）。
 * `tolerant` なら失敗しても投げずに false を返す — 撮影アプリは撮れた分だけでも
 * 入れ替え、失敗はデプロイの失敗として見せる（scripts/publish-shots.ts）。
 */
function capture(
  outDir?: string,
  opts: { locale?: Locale; onlyIds?: string[]; tolerant?: boolean } = {},
): boolean {
  const locale = opts.locale ?? LOCALE;
  const only = opts.onlyIds ? opts.onlyIds.join(",") : flagValue("--only");
  const pwArgs = ["exec", "playwright", "test"];
  // Playwright の -g はテスト名だけでなく前置き（プロジェクト名 › ファイル名 ›）
  // を含めた文字列に当たるため、`^id$` だと 1 件も一致しない（--only が黙って
  // 「No tests found」で落ちていた）。id は manifest 内で一意なので、末尾一致で
  // 十分に絞れる。
  // カンマ区切りで複数 id も受ける（例: en/zh のパイロット撮影を 1 回の
  // playwright 起動でまとめて撮る）— `(id1|id2|...)$` の選言に展開する。
  if (only) {
    const ids = only.split(",").map((s) => s.trim()).filter(Boolean);
    const pattern = ids.length > 1 ? `(${ids.join("|")})$` : `${ids[0]}$`;
    pwArgs.push("-g", pattern);
  }
  log(only ? `capturing only (${locale}): ${only}` : `capturing all manifest entries (${locale})`);
  try {
  execFileSync("pnpm", pwArgs, {
    cwd: HERE,
    env: {
      ...process.env,
      APP_URL,
      DEV_APP_URL,
      KIOSK_URL,
      SHOT_LOCALE: locale,
      PW_OUT_DIR: outDir ?? SHOT_DIR,
    },
    stdio: "inherit",
  });
  } catch (e) {
    if (!opts.tolerant) throw e;
    log(`!! capture failed (${locale}) — keeping what was captured`);
    return false;
  }
  return true;
}

async function verify(): Promise<void> {
  // 比べる相手は前に撮った PNG の置き場（リポジトリには無い）。既定は --out と同じ
  // 置き場 = 手元で前回撮ったもの。サーバーで撮ったものと比べたいときは
  // ~/manual-screenshots/dev を手元へ写して --against に渡す。
  const baseline = resolve(flagValue("--against") ?? SHOT_DIR);
  const tmp = mkdtempSync(join(tmpdir(), "ckk-shots-verify-"));
  capture(tmp);
  log(`comparing against ${baseline} (threshold 0.1%)`);
  execFileSync("pnpm", ["exec", "tsx", "scripts/verify-diff.ts", baseline, tmp], {
    cwd: HERE,
    stdio: "inherit",
  });
}

function lint(): void {
  execFileSync("pnpm", ["exec", "tsx", "scripts/lint-screenshots.ts", "--shots", SHOT_DIR], {
    cwd: HERE,
    stdio: "inherit",
  });
}

/**
 * 本文（ja / en / zh の .md）が `<id>.<locale>.png` で参照している id。en / zh の
 * 画面イメージはまだ一部しか無いので、言語ごとに撮るのはこの分だけ（無いものは
 * 配る側が ja へ落とす — lib/manual-screenshots-core.ts resolveShot）。
 */
function idsReferencedFor(locale: Locale): string[] {
  const root = join(NEXTJS_WEB, "content/manual");
  const ids = new Set<string>();
  const visit = (dir: string) => {
    for (const name of readdirSync(dir)) {
      const p = join(dir, name);
      if (statSync(p).isDirectory()) visit(p);
      else if (/\.mdx?$/.test(name)) {
        const md = readFileSync(p, "utf8");
        const re = new RegExp(`assets/screenshots/([A-Za-z0-9_-]+)\\.${locale}\\.png`, "g");
        for (const m of md.matchAll(re)) ids.add(m[1]);
      }
    }
  };
  visit(root);
  return [...ids].sort();
}

/** --locales ja,en,zh: 言語ごとに撮って manifest.json を書く。失敗があれば最後に投げる。 */
function captureLocales(): void {
  const wanted = (flagValue("--locales") ?? "ja")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean) as Locale[];
  for (const l of wanted) {
    if (!LOCALES.includes(l)) throw new Error(`--locales: unknown locale "${l}"`);
  }
  mkdirSync(SHOT_DIR, { recursive: true });
  const failed: string[] = [];
  for (const l of wanted) {
    const onlyIds = l === "ja" ? undefined : idsReferencedFor(l);
    if (onlyIds && onlyIds.length === 0) continue;
    setLocale(l);
    if (!capture(SHOT_DIR, { locale: l, onlyIds, tolerant: true })) failed.push(l);
  }
  setLocale("ja");
  writeShotManifest(SHOT_DIR);
  if (failed.length > 0) {
    throw new Error(`capture failed for: ${failed.join(", ")} (撮れた分は ${SHOT_DIR} に残した)`);
  }
}

/** 置き場の PNG の一覧を manifest.json に書く（nextjs-web が配ってよい名前の一覧）。 */
function writeShotManifest(dir: string): void {
  const files = readdirSync(dir)
    .filter((f) => /^[A-Za-z0-9][A-Za-z0-9_-]{0,95}(\.(en|zh))?\.png$/.test(f))
    .sort();
  writeFileSync(
    join(dir, "manifest.json"),
    `${JSON.stringify(
      {
        commit: process.env.SHOT_COMMIT ?? process.env.SOURCE_COMMIT ?? null,
        capturedAt: new Date().toISOString(),
        files,
      },
      null,
      2,
    )}\n`,
  );
  log(`manifest.json: ${files.length} files`);
}

// ── main ─────────────────────────────────────────────────────────────────────

async function main(): Promise<void> {
  const reuse = flag("--reuse");
  const seedOnly = flag("--seed-only");

  if (seedOnly) {
    await startDb();
    seed();
    setLocale();
    if (EXTERNAL_DATABASE_URL) {
      log("seeded the external DB (SHOT_DATABASE_URL)");
      return;
    }
    log(`DB left running — DATABASE_URL=${DATABASE_URL}`);
    log(`stop it with: docker rm -f ${DB_CONTAINER}`);
    return;
  }

  if (reuse) {
    // DB は起動済みスタック側にある前提（--seed-only で残したもの）。
    // ロケールはアプリ再起動なしで切り替えられるので、撮り直しのたびに
    // 上書きするだけでよい。
    setLocale();
    if (flag("--verify")) await verify();
    else {
      capture();
      lint();
    }
    return;
  }

  try {
    await startDb();
    seed();
    setLocale();
    // --no-build: アプリはビルド済み（撮影アプリのイメージの中で作ってある）。
    if (!flag("--no-build")) buildApp();
    startGotenberg();
    await startApp();
    // キオスク（現場タブレット）マニュアル用。--no-kiosk で省略できる
    // （web だけ撮り直したいときはビルド 1 本ぶん速い）。
    if (!flag("--no-kiosk")) {
      if (!flag("--no-build")) buildKiosk();
      await startKiosk();
    }
    if (flag("--verify")) await verify();
    else if (flagValue("--locales")) {
      // 撮影アプリの流れ: ja は全部、en / zh は本文が言語つきで参照している
      // 分だけ撮り、置き場に manifest.json を書く（配る側の許可リスト）。
      captureLocales();
    } else {
      capture();
      lint();
    }
  } finally {
    stopKiosk();
    stopApp();
    stopGotenberg();
    stopDb();
  }
}

main().catch((e) => {
  console.error(e);
  // --reuse / --seed-only は**借りているスタック**（自分で立てていない DB・
  // Gotenberg）に対して動く。撮影が 1 枚落ちただけでそれを消すと、手元で
  // 撮り直しを回している最中に DB ごと失う（実際に踏んだ）。
  if (flag("--reuse") || flag("--seed-only")) process.exit(1);
  stopKiosk();
  stopApp();
  stopGotenberg();
  stopDb();
  process.exit(1);
});
