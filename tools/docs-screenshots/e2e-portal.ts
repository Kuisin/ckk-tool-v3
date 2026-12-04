/**
 * e2e-portal.ts — 社外向けポータルのイメージ（app-ex）を、実際に立てて確かめる。
 *
 * 見ているのは 2 つ:
 *   1. **面** — このビルドにはポータルしか入っていない。社内のページ・API・
 *      ログインは 404 で、ホストのルートはポータルの入口へ送られる。
 *   2. **DB ロール** — アプリは `portal` ロール（shared-db/sql/grants.sql の
 *      許可リスト）で繋いでいる。画面を一通り開き、ログインを試み、書類リンクを
 *      開いて、`permission denied` が 1 つも出ないこと。足りない権限は本番でしか
 *      出ない種類の欠陥なので、ここで踏む。
 *
 * 前提（tools/ci/local-check.sh の portal 段がやっていること）:
 *   - pnpm docs:seed 済みの DB（dev-features-demo-seed のポータルのデモを使う）
 *   - nextjs-web を scripts/prune-surface.mjs portal で絞ってビルドし、
 *     DATABASE_URL を portal ロールにして起動してある
 * 環境変数:
 *   PORTAL_URL          立てたポータル（既定 http://localhost:3103）
 *   SHOT_DB_CONTAINER   下ごしらえと確認に使う使い捨て DB のコンテナ（既定 ckk-shots-db）
 *   ADMIN_DATABASE_URL  docker が無い環境では、代わりに postgres の接続文字列
 *   PORTAL_LOG          アプリのログ（permission denied を探す）
 */
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { chromium, type Page } from "@playwright/test";

const PORTAL = process.env.PORTAL_URL ?? "http://localhost:3103";
const ADMIN_DB = process.env.ADMIN_DATABASE_URL;
const DB_CONTAINER = process.env.SHOT_DB_CONTAINER ?? "ckk-shots-db";
const PORTAL_LOG = process.env.PORTAL_LOG;

/** デモのアカウント（shared-db/sql/dev-features-demo-seed.sql — 田中 一郎）。 */
const ACCOUNT_ID = "c9a00000-0000-4000-8000-000000000001";
const ACCOUNT_EMAIL = "tanaka@demo-shoji.example";
const SESSION_TOKEN = "e2e-portal-session-token-0001";
const LINK_TOKEN = "e2e-portal-link-token-0001";
const LINK_ID = "c9a00000-0000-4000-8000-0000000000e1";
/** 本人確認ありのリンク。宛先は**アカウントの無いアドレス**（社員がアドレスだけを指定して発行した形）。 */
const VERIFY_TOKEN = "e2e-portal-verify-token-0001";
const VERIFY_LINK_ID = "c9a00000-0000-4000-8000-0000000000e2";
const VERIFY_EMAIL = "no-account@example.test";
/** 送られたメールの書き留め（scripts/e2e-portal.ts の受け口）。無ければ本人確認の流れは飛ばす。 */
const MAIL_FILE = process.env.PORTAL_MAIL_FILE;

const sha256 = (s: string) => createHash("sha256").update(s).digest("hex");

function sql(statement: string): string {
  // 既定は使い捨て DB のコンテナへ docker exec（手元に psql が無くても動く）。
  // ADMIN_DATABASE_URL を渡したときだけ psql で直に繋ぐ（docker の無い環境）。
  const [cmd, args] = ADMIN_DB
    ? ["psql", [ADMIN_DB, "-v", "ON_ERROR_STOP=1", "-At"]]
    : ["docker", ["exec", "-i", DB_CONTAINER, "psql", "-U", "postgres", "-d", "ckk", "-v", "ON_ERROR_STOP=1", "-At"]];
  const out = execFileSync(cmd as string, args as string[], { encoding: "utf8", input: statement });
  // 複文のときは最後の行が答え。
  return out.trim().split("\n").pop() ?? "";
}

const failures: string[] = [];
function check(name: string, ok: boolean, detail?: unknown): void {
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${ok || detail === undefined ? "" : ` — ${JSON.stringify(detail)}`}`);
  if (!ok) failures.push(name);
}

/**
 * 書類の一覧へ戻る導線。書類の詳細からは開いていた種別のタブへ戻る
 * （`/portal/documents?tab=<種別>`）ので、素の一覧 URL と両方を数える。
 */
const LIST_LINK = 'main a[href="/portal/documents"], main a[href^="/portal/documents?tab="]';

/** 下ごしらえ: ログイン済みのセッションと、開ける書類リンクを 1 本ずつ。 */
function prepare(): void {
  sql(`
    DELETE FROM app.portal_sessions WHERE id IN ('${sha256(SESSION_TOKEN)}');
    DELETE FROM app.portal_document_links WHERE id IN ('${LINK_ID}', '${VERIFY_LINK_ID}');
    INSERT INTO app.portal_sessions (id, portal_account_id, method, expires_at, last_activity_at)
    VALUES ('${sha256(SESSION_TOKEN)}', '${ACCOUNT_ID}', 'PORTAL_OTP', now() + interval '1 hour', now());
    INSERT INTO app.portal_document_links (id, token_hash, resource_type, resource_id, policy, label, use_count, expires_at, created_by, created_at)
    SELECT '${LINK_ID}', '${sha256(LINK_TOKEN)}', 'quotes', q.doc_ref, 'LINK_ONLY', 'e2e', 0, now() + interval '1 hour',
           (SELECT id FROM app.users WHERE username = 'demo1'), now()
      FROM app.quotes q WHERE q.status = 'ISSUED'
     ORDER BY EXISTS (SELECT 1 FROM app.quote_items i WHERE i.quote_id = q.id) DESC, q.created_at LIMIT 1;
    INSERT INTO app.portal_document_links (id, token_hash, resource_type, resource_id, policy, bound_email, label, use_count, expires_at, created_by, created_at)
    SELECT '${VERIFY_LINK_ID}', '${sha256(VERIFY_TOKEN)}', 'invoices', i.doc_ref, 'VERIFY', '${VERIFY_EMAIL}', 'e2e verify', 0, now() + interval '1 hour',
           (SELECT id FROM app.users WHERE username = 'demo1'), now()
      FROM app.invoices i WHERE i.status IN ('ISSUED', 'SENT', 'PAID') ORDER BY i.created_at LIMIT 1;
  `);
}

async function statusOf(page: Page, path: string): Promise<number> {
  const res = await page.request.get(`${PORTAL}${path}`, { maxRedirects: 0 });
  return res.status();
}

/** ページを開いて、落ちていないことを見る。 */
async function open(page: Page, path: string, label: string): Promise<boolean> {
  const res = await page.goto(`${PORTAL}${path}`, { waitUntil: "networkidle" });
  const status = res?.status() ?? 0;
  const body = await page.locator("body").innerText();
  const broken = /Application error|Internal Server Error|This page could not be found/.test(body);
  check(`${label}（${path}）が開く`, status === 200 && !broken, { status, url: page.url() });
  return status === 200 && !broken;
}

/** 一覧の最初の詳細リンクを開く。無ければ飛ばす（データが無い種別）。 */
async function openFirstDetail(page: Page, listPath: string, hrefPrefix: string, label: string): Promise<void> {
  if (!(await open(page, listPath, `${label}の一覧`))) return;
  const hrefs = await page.locator(`a[href^="${hrefPrefix}"]`).evaluateAll((els) => els.map((e) => e.getAttribute("href") ?? ""));
  const detail = hrefs.find((h) => h.length > hrefPrefix.length);
  if (!detail) {
    console.log(`SKIP  ${label}の詳細 — 一覧に行が無い`);
    return;
  }
  await open(page, detail, `${label}の詳細`);
}

async function main(): Promise<void> {
  prepare();
  const browser = await chromium.launch();
  const pageErrors: string[] = [];

  // ── 1. 面: ポータル以外は入っていない ──────────────────────────────────
  const anon = await browser.newContext({ locale: "ja-JP", timezoneId: "Asia/Tokyo" });
  const a = await anon.newPage();
  a.on("pageerror", (e) => pageErrors.push(String(e)));
  check("ヘルスチェックが 200", (await statusOf(a, "/api/health")) === 200);
  for (const p of ["/login", "/sales/quotes", "/settings/users", "/integration/portal", "/api/auth/session", "/api/v1/health", "/api/sso", "/manual/ja"]) {
    // 旧 URL の転送（next.config.ts の redirects）は残るので、転送の先まで追う。
    const res = await a.request.get(`${PORTAL}${p}`);
    check(`社内の ${p} は無い（404）`, res.status() === 404, res.status());
  }
  const root = await a.request.get(`${PORTAL}/`, { maxRedirects: 0 });
  check("ホストのルートはポータルへ送られる", [307, 308].includes(root.status()) && (root.headers().location ?? "").endsWith("/portal"), {
    status: root.status(),
    location: root.headers().location,
  });
  await a.goto(`${PORTAL}/portal`, { waitUntil: "networkidle" });
  check("未ログインの /portal はログイン画面へ", a.url().includes("/portal/login"), a.url());
  // ご利用方法はログイン前でも開ける（初めての人がログイン画面から読む）。
  // 2026-12 に Server Component で `List.Item` を使って 500 になった — 開くまで分からない。
  await open(a, "/portal/help", "ご利用方法（未ログイン）");
  check("未ログインのご利用方法はログイン画面へ戻されない", a.url().includes("/portal/help"), a.url());
  await a.goto(`${PORTAL}/portal/login`, { waitUntil: "networkidle" });

  // ── 2. ログインの試行（確認コードの依頼 — 書き込みの経路）──────────────
  const attemptsBefore = Number(sql("SELECT count(*) FROM app.login_attempts WHERE method LIKE 'PORTAL%'"));
  await a.locator('input[type="email"]').first().fill(ACCOUNT_EMAIL);
  await a.getByRole("button").filter({ hasNotText: /^$/ }).first().click();
  // 結果の画面（コード入力）へ進む。メールは送らない環境でも画面は同じ。
  await a.locator('input:not([type="email"])').first().waitFor({ state: "visible", timeout: 20_000 }).catch(() => undefined);
  const challenges = Number(sql(`SELECT count(*) FROM app.portal_login_challenges WHERE created_at > now() - interval '5 minutes'`));
  check("確認コードの依頼が記録される（portal_login_challenges）", challenges >= 1, challenges);
  await anon.close();

  // ── 3. ログイン済み: 画面を一通り ──────────────────────────────────────
  const ctx = await browser.newContext({ locale: "ja-JP", timezoneId: "Asia/Tokyo" });
  await ctx.addCookies([{ name: "portal_session", value: SESSION_TOKEN, url: `${PORTAL}/portal` }]);
  const p = await ctx.newPage();
  p.on("pageerror", (e) => pageErrors.push(String(e)));
  await open(p, "/portal", "ホーム");
  // どの会社として入っているかが出る（担当者名だけにしない）。
  const bpName = sql(`SELECT bp.name->>'ja' FROM app.portal_accounts a JOIN app.business_partners bp ON bp.id = a.bp_id WHERE a.id = '${ACCOUNT_ID}'`);
  const homeText = await p.locator("main").innerText();
  check("ホームに取引先の会社名が出る", bpName !== "" && homeText.includes(bpName), bpName);
  check("ホームにログインのメールアドレスが出る", homeText.includes(ACCOUNT_EMAIL), ACCOUNT_EMAIL);
  check("ログイン済みならログイン画面へ戻されない", !p.url().includes("/portal/login"), p.url());
  if (await open(p, "/portal/documents", "書類の一覧")) {
    const hrefs = await p.locator('a[href^="/portal/documents/"]').evaluateAll((els) => els.map((e) => e.getAttribute("href") ?? ""));
    const byType = new Map<string, string>();
    for (const h of hrefs) {
      const type = h.split("/")[3];
      if (type && h.split("/").length >= 5 && !byType.has(type)) byType.set(type, h);
    }
    check("書類の一覧に行がある", byType.size > 0, hrefs.slice(0, 5));
    for (const [type, href] of byType) await open(p, href, `書類の詳細（${type}）`);
    // アカウントでログインした人には一覧へ戻るリンクがある。
    const back = await p.locator(LIST_LINK).count();
    check("アカウントの詳細には一覧へ戻るリンクがある", back > 0, back);
  }
  await openFirstDetail(p, "/portal/orders", "/portal/orders/", "注文");
  await openFirstDetail(p, "/portal/forms", "/portal/forms/", "フォーム");
  await open(p, "/portal/help", "ご利用方法");

  // ログアウト（セッションの失効 = portal_sessions の UPDATE）
  await p.goto(`${PORTAL}/portal`, { waitUntil: "networkidle" });
  await p.getByRole("button", { name: "ログアウト" }).click();
  await p.waitForURL(/\/portal\/login/, { timeout: 20_000 }).catch(() => undefined);
  check("ログアウトするとログイン画面へ戻る", p.url().includes("/portal/login"), p.url());
  const revoked = sql(`SELECT revoked_at IS NOT NULL FROM app.portal_sessions WHERE id = '${sha256(SESSION_TOKEN)}'`);
  check("セッションが失効している", revoked === "t", revoked);

  // ── 4. 書類リンク（リンクのみ）──────────────────────────────────────────
  const linkCtx = await browser.newContext({ locale: "ja-JP", timezoneId: "Asia/Tokyo" });
  const l = await linkCtx.newPage();
  l.on("pageerror", (e) => pageErrors.push(String(e)));
  await open(l, `/portal/d/${LINK_TOKEN}`, "書類リンク");
  // 開くと書類の詳細へ進む（明細つきの見積書 — quote_items を読む経路）。
  await l.waitForURL(/\/portal\/documents\/quotes\//, { timeout: 20_000 }).catch(() => undefined);
  await l.waitForLoadState("networkidle");
  const linkBody = await l.locator("body").innerText();
  check(
    "書類リンクから見積書の詳細が開く",
    l.url().includes("/portal/documents/quotes/") && !/Application error|Internal Server Error/.test(linkBody),
    l.url(),
  );
  // 書類リンクのセッションは 1 件だけを見せる — 一覧へ戻るリンクを出さない。
  const listLinks = await l.locator(LIST_LINK).count();
  check("書類リンクの詳細に一覧へのリンクが無い", listLinks === 0, listLinks);
  // フッターは既定の自社法人の名前（固定の文字列ではない）。
  const company = sql("SELECT name->>'ja' FROM app.own_companies WHERE is_default AND is_active LIMIT 1");
  const footer = (await l.locator("footer").innerText().catch(() => "")).trim();
  check("フッターに自社法人の名前が出る", company !== "" && footer.includes(company), { footer, company });
  check("フッターに仮置きの社名が無い", !footer.includes("中越"), footer);
  const used = Number(sql(`SELECT use_count FROM app.portal_document_links WHERE id = '${LINK_ID}'`));
  console.log(`      書類リンクの利用回数: ${used}`);
  await linkCtx.close();

  // ── 4b. 書類リンク（本人確認あり・アカウントの無いアドレス）──────────────
  // 確認コードが**実際に送られ**、それで書類が開くこと。以前はアカウントの無い宛先を
  // デコイ扱いにしていて、コードが 1 通も送られていなかった（画面は「送りました」）。
  if (MAIL_FILE) {
    const vCtx = await browser.newContext({ locale: "ja-JP", timezoneId: "Asia/Tokyo" });
    const v = await vCtx.newPage();
    v.on("pageerror", (e) => pageErrors.push(String(e)));
    await open(v, `/portal/d/${VERIFY_TOKEN}`, "本人確認ありの書類リンク");
    const before = readFileSync(MAIL_FILE, "utf8").split("\n").filter(Boolean).length;
    await v.getByRole("button", { name: "確認コードを送る" }).click();
    await v.getByLabel("確認コード").waitFor({ state: "visible", timeout: 20_000 });
    let code: string | null = null;
    let mailSubject = "";
    let mailText = "";
    for (let i = 0; i < 20 && !code; i++) {
      const mails = readFileSync(MAIL_FILE, "utf8").split("\n").filter(Boolean).slice(before);
      for (const raw of mails) {
        const m = JSON.parse(raw) as { to: string; text: string };
        if (m.to !== VERIFY_EMAIL) continue;
        // コードは数字 8 桁だけの行（書類番号 INV-2026-00001 の数字を拾わない）。
        code = /^\s*([0-9]{8})\s*$/m.exec(m.text)?.[1] ?? null;
        mailSubject = (m as { subject?: string }).subject ?? "";
        mailText = m.text;
      }
      if (!code) await new Promise((r) => setTimeout(r, 500));
    }
    check("確認コードのメールが束縛アドレスへ送られる", code !== null, readFileSync(MAIL_FILE, "utf8").slice(-300));
    if (code) {
      // 自動入力（iOS の「メールから」など）が拾える形になっていること。
      check("件名にコードが入っている", mailSubject.includes(code), mailSubject);
      check("本文に英語の 1 文がある", mailText.includes(`Your CKK verification code is ${code}.`), mailText.slice(0, 200));
      check(
        "本文の末尾がホスト名に結びついた書式（@host #code）",
        mailText.trimEnd().endsWith(`@${new URL(PORTAL).host} #${code}`),
        mailText.slice(-80),
      );
      const input = v.getByLabel("確認コード");
      const attrs = await input.evaluate((el) => ({
        autocomplete: el.getAttribute("autocomplete"),
        inputmode: el.getAttribute("inputmode"),
      }));
      check(
        "入力欄が自動入力に対応（autocomplete=one-time-code・inputmode=numeric）",
        attrs.autocomplete === "one-time-code" && attrs.inputmode === "numeric",
        attrs,
      );
      // 自動入力と同じく、値が一度に入る。**ボタンを押さずに**開くこと（桁が揃えば送る）。
      await input.fill(code);
      await v.waitForURL(/\/portal\/documents\/invoices\//, { timeout: 20_000 }).catch(() => undefined);
      const opened = v.url().includes("/portal/documents/invoices/");
      check("コードを入れると請求書が開く", opened, {
        url: v.url(),
        page: opened ? undefined : (await v.locator("body").innerText()).slice(0, 300),
      });
    }
    await vCtx.close();
  } else {
    console.log("SKIP  本人確認ありの書類リンク — メールの受け口が無い（PORTAL_MAIL_FILE）");
  }

  // ── 5. 記録が残っている ────────────────────────────────────────────────
  const attemptsAfter = Number(sql("SELECT count(*) FROM app.login_attempts WHERE method LIKE 'PORTAL%'"));
  // 記録の書き込みは失敗を握りつぶす作りなので、増えていることを数で確かめる。
  check("認証イベントが残る（login_attempts）", attemptsAfter > attemptsBefore, { before: attemptsBefore, after: attemptsAfter });
  const views = Number(sql(`SELECT count(*) FROM app.portal_access_logs WHERE created_at > now() - interval '5 minutes'`));
  check("閲覧記録が残る（portal_access_logs）", views >= 1, views);

  await ctx.close();
  await browser.close();

  check("画面エラー無し", pageErrors.length === 0, pageErrors.slice(0, 3));
  if (PORTAL_LOG && existsSync(PORTAL_LOG)) {
    const denied = readFileSync(PORTAL_LOG, "utf8")
      .split("\n")
      .filter((line) => /permission denied/i.test(line));
    check("アプリのログに permission denied が無い", denied.length === 0, denied.slice(0, 5));
  }

  if (failures.length > 0) {
    console.error(`\n${failures.length} 件 失敗`);
    process.exit(1);
  }
  console.log("\nall passed");
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
