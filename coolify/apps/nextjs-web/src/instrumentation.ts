/**
 * instrumentation.ts — サーバー起動時フック（Next.js instrumentation）。
 *
 * 注文請書の監視フォルダポーラーを起動する。INTAKE_DIR 未設定なら何もしない
 * （ローカル・ビルド時は安全に無効）。間隔は INTAKE_POLL_MS（既定 60 秒）。
 *
 * 通知メールのダイジェスト掃き出しもここで回す（BullMQ は入れていないので、
 * 締日オートラン・取込ポーラーと同じ setInterval に揃える）。
 */

/**
 * 環境変数のミリ秒を読む。数値でない・1 秒未満なら既定値へ倒す —
 * `setInterval(fn, NaN)` は約 1ms ごとに走り、DB を叩き続けるため。
 */
function intervalMs(name: string, fallback: number): number {
  const raw = process.env[name];
  if (raw == null || raw === "") return fallback;
  const n = Number(raw);
  return Number.isFinite(n) && n >= 1_000 ? n : fallback;
}

export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  // 社外向けポータルのイメージでは何も動かさない（締日・通知・Webhook・取込は
  // 社内アプリの仕事で、ポータルの DB ロールにはその権限も無い）。ポータルの
  // ビルドはこのファイルごと外す（scripts/prune-surface.mjs）— これは二重の止め。
  if (process.env.APP_SURFACE === "portal") return;

  // 締日処理の日次オートラン（CLOSING_AUTORUN=1 のとき JST 06 時台に 1 回）
  const { maybeRunDailyClosing } = await import("./lib/closing");
  const closingTimer = setInterval(
    () => {
      maybeRunDailyClosing().catch((e) => console.error("[closing] tick", e));
    },
    10 * 60_000, // 10 分間隔で時刻判定（実行は 1 日 1 回）
  );
  process.on("SIGTERM", () => clearInterval(closingTimer));

  // 通知メールのダイジェスト（見逃した未読だけをまとめて 1 通）。
  // **刻みは固定で、送信間隔そのものではない** — 実際に送るかどうかは
  // 毎回 CN11 の設定（間隔・猶予）を読んで決めるので、設定を変えても
  // 再起動が要らない。既定 5 分刻み（NOTIFICATION_DIGEST_TICK_MS）。
  const { runNotificationDigest } = await import("./lib/notification-digest");
  const digestTick = intervalMs("NOTIFICATION_DIGEST_TICK_MS", 5 * 60_000);
  const digestTimer = setInterval(() => {
    runNotificationDigest().catch((e) =>
      console.error("[notification-digest] tick", e),
    );
  }, digestTick);
  process.on("SIGTERM", () => clearInterval(digestTimer));

  // 外向き Webhook（監査ログ → 送信ボックス → 配送）。`api` 機能が閉じている
  // 環境では runWebhookTick が何もしない。刻みは配送の遅延の上限になる
  // （既定 10 秒）。再入しないので、遅い宛先で刻みが重なることはない。
  const { runWebhookTick } = await import("./lib/webhook-dispatcher");
  const webhookTimer = setInterval(
    () => {
      runWebhookTick().catch((e) => console.error("[webhook] tick", e));
    },
    intervalMs("WEBHOOK_TICK_MS", 10_000),
  );
  process.on("SIGTERM", () => clearInterval(webhookTimer));

  // 抽出待ちのまま落ちた行の拾い直し（優先取込はプロセス内キューで動くため、
  // コンテナが入れ替わると待機分が消える）。十分に古い行だけを対象にするので、
  // ローリングデプロイで旧コンテナが処理中の行を横取りしない。
  const { requeueStuckExtractions } = await import("./lib/intake");
  requeueStuckExtractions().catch(
    (e) => console.error("[intake] 未抽出の再投入に失敗", e), // i18n-ignore — サーバーログのみ（Loki）、UI に出ない
  );

  if (!process.env.INTAKE_DIR) return;

  const { scanIntakeFolder } = await import("./lib/intake");
  const interval = intervalMs("INTAKE_POLL_MS", 60_000);

  console.log(
    `[intake] watcher started: dir=${process.env.INTAKE_DIR} every ${interval}ms`,
  );
  // 起動直後に 1 回、その後は定期実行（scan 側に再入ガードあり）
  scanIntakeFolder().catch((e) => console.error("[intake] initial scan", e));
  const timer = setInterval(() => {
    scanIntakeFolder().catch((e) => console.error("[intake] scan", e));
  }, interval);
  // ローリングデプロイ時の graceful shutdown — 新規スキャンを止める
  // （処理中の 1 件は .processing のまま残り、次コンテナの孤児回収が拾う）
  process.on("SIGTERM", () => {
    clearInterval(timer);
    console.log("[intake] watcher stopped (SIGTERM)");
  });
}
