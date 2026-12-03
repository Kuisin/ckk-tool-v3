/**
 * scripts/e2e-portal.ts — 社外向けポータルのイメージを手元で組み立てて確かめる。
 *
 *   pnpm e2e:portal            シード → ポータルの面だけでビルド → portal ロールで起動 → 検査
 *   pnpm e2e:portal --reuse    シード済みの DB を使う（SHOT_DB_CONTAINER / SHOT_DB_PORT）。
 *                              tools/ci/local-check.sh の browser 段の DB を使い回す用
 *
 * やっていることは coolify/apps/nextjs-portal/Dockerfile と同じ:
 *   scripts/prune-surface.mjs portal でルートを絞る → next build → DB ロール
 *   `portal` で起動。違いは、ソースを**退避して戻す**こと（Docker は捨てる
 *   コピーの上で外すが、ここは作業ツリーなので）と、ビルド先を `.next-portal` に
 *   分けて社内アプリのビルド（.next）を壊さないこと。
 *
 * 検査そのものは e2e-portal.ts（面に社内のものが入っていないこと・portal ロールの
 * 権限で全部の画面が動くこと）。
 *
 * 環境変数: SHOT_DB_CONTAINER（既定 ckk-portal-db）/ SHOT_DB_PORT（既定 55462）/
 *          SHOT_PORTAL_PORT（既定 3130）。並行するワークツリーとは変えること。
 */
import { execFileSync, spawn, type ChildProcess } from "node:child_process";
import { appendFileSync, createWriteStream, existsSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { roleDatabaseUrl } from "./db-roles";

const HERE = join(fileURLToPath(import.meta.url), "../..");
const REPO = resolve(HERE, "../..");
const NEXTJS_WEB = join(REPO, "coolify/apps/nextjs-web");
const STASH = join(NEXTJS_WEB, ".surface-stash");
const DIST_DIR = ".next-portal";

const args = process.argv.slice(2);
const flag = (f: string) => args.includes(f);

const DB_CONTAINER = process.env.SHOT_DB_CONTAINER ?? "ckk-portal-db";
const DB_PORT = Number(process.env.SHOT_DB_PORT ?? 55462);
const PORTAL_PORT = Number(process.env.SHOT_PORTAL_PORT ?? 3130);
const PORTAL_URL = `http://localhost:${PORTAL_PORT}`;
const DATABASE_URL = `postgresql://postgres:shots@127.0.0.1:${DB_PORT}/ckk`;

function log(msg: string): void {
  console.log(`\x1b[36m[portal]\x1b[0m ${msg}`);
}

function sh(cmd: string, cmdArgs: string[], opts: { cwd?: string; env?: NodeJS.ProcessEnv } = {}): void {
  execFileSync(cmd, cmdArgs, { stdio: "inherit", cwd: opts.cwd ?? HERE, env: { ...process.env, ...opts.env } });
}

let appProc: ChildProcess | undefined;

/** 絞る → ビルド → **必ず戻す**（ビルドが落ちても作業ツリーを絞ったままにしない）。 */
function buildPortal(): void {
  // 前回が途中で止まっていたら、先に戻す。
  sh("node", ["scripts/prune-surface.mjs", "--restore", STASH], { cwd: NEXTJS_WEB });
  sh("node", ["scripts/prune-surface.mjs", "portal", "--stash", STASH], { cwd: NEXTJS_WEB });
  // next build は distDir の型の置き場を tsconfig.json の include に書き足すので、控えておいて戻す。
  const tsconfigPath = join(NEXTJS_WEB, "tsconfig.json");
  const tsconfig = readFileSync(tsconfigPath);
  // next-env.d.ts（git 管理外）も distDir の型を import するよう書き換えられる。戻さないと
  // 社内アプリの typecheck がポータルの経路の型（"/" だけ）を読んで落ちる。
  const nextEnvPath = join(NEXTJS_WEB, "next-env.d.ts");
  const nextEnv = existsSync(nextEnvPath) ? readFileSync(nextEnvPath) : null;
  try {
    sh("pnpm", ["exec", "fumadocs-mdx"], { cwd: NEXTJS_WEB });
    sh("pnpm", ["exec", "next", "build"], {
      cwd: NEXTJS_WEB,
      env: { NEXT_DIST_DIR: DIST_DIR, APP_SURFACE: "portal", NEXT_SKIP_TYPE_CHECK: "1" },
    });
  } finally {
    sh("node", ["scripts/prune-surface.mjs", "--restore", STASH], { cwd: NEXTJS_WEB });
    writeFileSync(tsconfigPath, tsconfig);
    if (nextEnv) writeFileSync(nextEnvPath, nextEnv);
  }
}

async function waitForPortal(): Promise<void> {
  for (let i = 0; i < 90; i++) {
    try {
      const res = await fetch(`${PORTAL_URL}/api/health`);
      if (res.ok) return;
    } catch {
      /* not up yet */
    }
    await new Promise((r) => setTimeout(r, 1000));
  }
  throw new Error(`portal did not come up at ${PORTAL_URL}`);
}

/**
 * メールの受け口（mail-api の代わり）。ポータルが送った確認コードのメールを
 * 1 行 1 通の JSON で書き留める — 検査はそこからコードを読んで本人確認を通す。
 * これが無いと「コードは発行されたが 1 通も送られていない」が見えない（実際に
 * 書類リンクの確認コードが一度も送られていなかった）。
 */
function startMailCapture(file: string): Promise<{ url: string; close: () => void }> {
  return new Promise((done) => {
    const server = createServer((req, res) => {
      let body = "";
      req.on("data", (c) => {
        body += c;
      });
      req.on("end", () => {
        if (req.method === "POST" && req.url === "/send") appendFileSync(file, `${body}\n`);
        res.writeHead(200, { "content-type": "application/json" });
        res.end('{"ok":true}');
      });
    });
    server.listen(0, "127.0.0.1", () => {
      const addr = server.address();
      const port = typeof addr === "object" && addr ? addr.port : 0;
      done({ url: `http://127.0.0.1:${port}`, close: () => server.close() });
    });
  });
}

async function main(): Promise<void> {
  const reuse = flag("--reuse");
  const tmp = mkdtempSync(join(tmpdir(), "ckk-portal-"));
  const logFile = join(tmp, "portal.log");
  const mailFile = join(tmp, "mail.jsonl");
  writeFileSync(mailFile, "");
  const mail = await startMailCapture(mailFile);
  try {
    if (!reuse) {
      log(`seed: ${DB_CONTAINER} on :${DB_PORT}`);
      sh("pnpm", ["exec", "tsx", "scripts/orchestrate.ts", "--seed-only"], {
        env: { SHOT_DB_CONTAINER: DB_CONTAINER, SHOT_DB_PORT: String(DB_PORT) },
      });
    }
    log("ポータルの面だけでビルド（prune-surface portal → next build）");
    buildPortal();

    log(`next start on :${PORTAL_PORT}（DB ロール portal）— log: ${logFile}`);
    appProc = spawn("pnpm", ["exec", "next", "start", "-p", String(PORTAL_PORT)], {
      cwd: NEXTJS_WEB,
      env: {
        ...process.env,
        TZ: "Asia/Tokyo",
        NODE_ENV: "production",
        NEXT_DIST_DIR: DIST_DIR,
        APP_SURFACE: "portal",
        // ポータルは dev でだけ開いている機能（config/dev-features.json）。
        APP_ENV: "dev",
        PORTAL_BASE_URL: PORTAL_URL,
        DATABASE_URL: roleDatabaseUrl(DATABASE_URL, "portal"),
        // 社内アプリの秘密は渡さない（本番のポータルと同じ）。
        AUTH_SECRET: "",
        // メールは手元の受け口へ（startMailCapture）。dev の安全弁（許可リスト）も通す。
        MAIL_API_URL: mail.url,
        MAIL_API_TOKEN: "e2e-portal",
        PORTAL_MAIL_ALLOWLIST: "@example.test",
      },
      stdio: ["ignore", "pipe", "pipe"],
    });
    const out = createWriteStream(logFile);
    appProc.stdout?.pipe(out);
    appProc.stderr?.pipe(out);
    await waitForPortal();

    // **非同期で**走らせる — 同期（execFileSync）だとこのプロセスの処理が止まり、上の
    // メールの受け口が応答できない（ポータルの送信が 10 秒で切れ、送れなかったことになる）。
    await new Promise<void>((done, fail) => {
      const child = spawn("pnpm", ["exec", "tsx", "e2e-portal.ts"], {
        cwd: HERE,
        stdio: "inherit",
        env: {
          ...process.env,
          PORTAL_URL,
          SHOT_DB_CONTAINER: DB_CONTAINER,
          PORTAL_LOG: logFile,
          PORTAL_MAIL_FILE: mailFile,
        },
      });
      child.on("exit", (code) => (code === 0 ? done() : fail(new Error(`e2e-portal.ts exited ${code}`))));
    });
    log("portal ok");
  } finally {
    mail.close();
    if (appProc && !appProc.killed) appProc.kill("SIGTERM");
    if (!reuse) {
      try {
        execFileSync("docker", ["rm", "-f", DB_CONTAINER], { stdio: "ignore" });
      } catch {
        /* already gone */
      }
    }
  }
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
