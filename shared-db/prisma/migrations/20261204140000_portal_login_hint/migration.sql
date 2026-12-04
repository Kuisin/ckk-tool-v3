-- ご利用案内・案内メールのログイン URL から生のメールアドレスを外す。
--
-- これまで案内の QR / リンクは `/portal/login?e=<アドレス>` で、アドレスが
-- URL（アクセスログ・ブラウザ履歴・転送先）にそのまま残っていた。代わりに
-- アカウントごとのランダムな値を載せ、ログイン画面がそれを引いて入力欄を埋める。
--
-- **資格情報ではない** — 前埋めするだけで、確認コードは登録アドレスへ届く。
-- 推測できない長さ（122 ビット）にしてあるのは、引けばアドレスが画面に出るため。
-- アドレスを変えたら作り直す（古い案内を持つ人に新しいアドレスを見せない —
-- nextjs-web の changePortalAccountEmail）。
ALTER TABLE "app"."portal_accounts"
  ADD COLUMN "login_hint" VARCHAR(32) NOT NULL
  DEFAULT replace(gen_random_uuid()::text, '-', '');

CREATE UNIQUE INDEX "portal_accounts_login_hint_key"
  ON "app"."portal_accounts" ("login_hint");
