-- Role grants + search_path for the CKK shared DB.
--
-- 適用は自動 — Coolify の db-migrate-dev / db-migrate-main が **毎デプロイ**
-- 流す（migration ではなく毎回流すのは、後から増えたテーブルにも権限を
-- 行き渡らせる必要があるため）。手で流すときは postgres で:
--   docker exec -i <db> psql -U postgres -d ckk < grants.sql
--
-- 冪等。既定権限（ALTER DEFAULT PRIVILEGES）が今後の migration で増える
-- テーブルもカバーする（migration は postgres で走るので付与者は常に postgres）。

-- ── 前提の作成 ───────────────────────────────────────────────────────
-- まっさらな DB では他アプリのスキーマもロールもまだ無い。ここで先に作って
-- おくことで、このファイルが「新規 DB でもそのまま通る」状態を保つ。
--   kot        — KOT 勤怠取込が自分でテーブルを作る
--   admintools — admintools が自分でテーブルを作る
--   analytics  — analytics-views.sql が使う
CREATE SCHEMA IF NOT EXISTS kot;
CREATE SCHEMA IF NOT EXISTS admintools;
CREATE SCHEMA IF NOT EXISTS analytics;

-- ロールは通常 init/01-roles.sh（初回起動時）が env のパスワード付きで作る。
-- 無い場合（撮影用の使い捨て DB など）だけ、権限の受け皿として NOLOGIN で
-- 用意する — 既にあるロールには一切触れない。
DO $$
DECLARE r text;
BEGIN
  FOREACH r IN ARRAY ARRAY['kot','ldap_sync','admintools','app','kot_ro',
                           'metabase_ro','fx_rates','studio_ro','backup',
                           'kiosk','portal']
  LOOP
    IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = r) THEN
      EXECUTE format('CREATE ROLE %I NOLOGIN', r);
      RAISE NOTICE 'created placeholder role % (NOLOGIN)', r;
    END IF;
  END LOOP;
END
$$;

-- ── search_path per role ─────────────────────────────────────────────
-- Apps use unqualified table names; the first schema in the path is where
-- their CREATE TABLE IF NOT EXISTS statements resolve (must be the schema
-- that already owns their tables).
ALTER ROLE kot        IN DATABASE ckk SET search_path = kot, directory;
ALTER ROLE ldap_sync  IN DATABASE ckk SET search_path = directory, kot;
ALTER ROLE admintools IN DATABASE ckk SET search_path = admintools;
ALTER ROLE kot_ro     IN DATABASE ckk SET search_path = kot, directory;
ALTER ROLE metabase_ro IN DATABASE ckk SET search_path = app, analytics;
ALTER ROLE fx_rates   IN DATABASE ckk SET search_path = app;
ALTER ROLE studio_ro  IN DATABASE ckk SET search_path = app, analytics, kot, directory, admintools;
ALTER ROLE kiosk      IN DATABASE ckk SET search_path = app;
ALTER ROLE portal     IN DATABASE ckk SET search_path = app;

-- ── kot: KOT importer + admintools match_employees ───────────────────
-- CREATE on schema kot: the apps run legacy `CREATE TABLE IF NOT EXISTS`
-- statements at startup — Postgres checks schema CREATE privilege even
-- when the table already exists.
GRANT USAGE, CREATE ON SCHEMA kot TO kot;
GRANT USAGE ON SCHEMA directory TO kot;
GRANT ALL ON ALL TABLES IN SCHEMA kot TO kot;
GRANT ALL ON ALL SEQUENCES IN SCHEMA kot TO kot;
GRANT SELECT ON ALL TABLES IN SCHEMA directory TO kot;
ALTER DEFAULT PRIVILEGES IN SCHEMA kot GRANT ALL ON TABLES TO kot;
ALTER DEFAULT PRIVILEGES IN SCHEMA kot GRANT ALL ON SEQUENCES TO kot;
ALTER DEFAULT PRIVILEGES IN SCHEMA directory GRANT SELECT ON TABLES TO kot;

-- ── ldap_sync: owns the directory tables + upserts kot.employees ─────
-- Ownership needed: sync.py runs CREATE INDEX IF NOT EXISTS at startup,
-- which requires table ownership even when the index already exists.
-- Prisma migrations still work (they run as postgres, superuser).
GRANT USAGE, CREATE ON SCHEMA directory TO ldap_sync;
GRANT USAGE ON SCHEMA kot TO ldap_sync;
ALTER TABLE directory.employee_directory OWNER TO ldap_sync;
ALTER TABLE directory.ldap_sync_log OWNER TO ldap_sync;
ALTER SEQUENCE directory.ldap_sync_log_id_seq OWNER TO ldap_sync;
GRANT ALL ON ALL TABLES IN SCHEMA directory TO ldap_sync;
GRANT ALL ON ALL SEQUENCES IN SCHEMA directory TO ldap_sync;
GRANT SELECT ON ALL TABLES IN SCHEMA kot TO ldap_sync;
-- kot.employees は KOT 取込アプリが作る。新規 DB ではまだ無いので条件付き
-- （その後 kot-import が起動すれば、次のデプロイでこの GRANT が効く）。
DO $$
BEGIN
  IF to_regclass('kot.employees') IS NOT NULL THEN
    GRANT INSERT, UPDATE ON kot.employees TO ldap_sync;
  END IF;
END
$$;
ALTER DEFAULT PRIVILEGES IN SCHEMA directory GRANT ALL ON TABLES TO ldap_sync;
ALTER DEFAULT PRIVILEGES IN SCHEMA directory GRANT ALL ON SEQUENCES TO ldap_sync;
ALTER DEFAULT PRIVILEGES IN SCHEMA kot GRANT SELECT ON TABLES TO ldap_sync;

-- ── admintools ───────────────────────────────────────────────────────
-- The app self-migrates at startup (ALTER TABLE ... ADD COLUMN IF NOT
-- EXISTS), which requires table OWNERSHIP — so admintools owns its own
-- tables. Prisma migrations still work (they run as postgres, superuser).
GRANT USAGE, CREATE ON SCHEMA admintools TO admintools;
GRANT ALL ON ALL TABLES IN SCHEMA admintools TO admintools;
GRANT ALL ON ALL SEQUENCES IN SCHEMA admintools TO admintools;
ALTER DEFAULT PRIVILEGES IN SCHEMA admintools GRANT ALL ON TABLES TO admintools;
ALTER DEFAULT PRIVILEGES IN SCHEMA admintools GRANT ALL ON SEQUENCES TO admintools;
-- admintools のテーブルはアプリ自身が作る。新規 DB ではまだ無いので条件付き。
DO $$
DECLARE obj text;
BEGIN
  FOREACH obj IN ARRAY ARRAY['admintools.mail_accounts', 'admintools.group_members']
  LOOP
    IF to_regclass(obj) IS NOT NULL THEN
      EXECUTE format('ALTER TABLE %s OWNER TO admintools', obj);
    END IF;
  END LOOP;
  FOREACH obj IN ARRAY ARRAY['admintools.mail_accounts_id_seq', 'admintools.group_members_id_seq']
  LOOP
    IF to_regclass(obj) IS NOT NULL THEN
      EXECUTE format('ALTER SEQUENCE %s OWNER TO admintools', obj);
    END IF;
  END LOOP;
END
$$;

-- ── app: nextjs-web (Prisma Client) — 業務スキーマの読み書き（DML だけ）─────
-- 以前は GRANT ALL だった。アプリが使うのは SELECT / INSERT / UPDATE / DELETE
-- だけなので、それ以外（TRUNCATE = 監査トリガーを通らずに表を空にできる、
-- REFERENCES / TRIGGER = DDL 寄り、シーケンスの setval）は持たせない。
-- アプリが乗っ取られても「行を 1 件ずつ、トリガーを通して」しか壊せない。
--
-- **記録の表は追記だけ**（下の一覧）。アプリは書き足すだけで、直す・消す口を
-- コードに持たない（刈り取りは pg_cron = postgres が行う）。権限でも閉じて
-- おくと、侵入されても足跡を消せない。FK の CASCADE / SET NULL は表の所有者の
-- 権限で動くので、親を消したときの連鎖はこれで止まらない。
--
-- 1 つのトランザクションにまとめる — 毎デプロイ流れるので、REVOKE と GRANT の
-- 間を動いているアプリに見せない。
BEGIN;
GRANT USAGE ON SCHEMA app TO app;
REVOKE TRUNCATE, REFERENCES, TRIGGER ON ALL TABLES IN SCHEMA app FROM app;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA app TO app;
REVOKE UPDATE ON ALL SEQUENCES IN SCHEMA app FROM app;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA app TO app;
ALTER DEFAULT PRIVILEGES IN SCHEMA app REVOKE ALL ON TABLES FROM app;
ALTER DEFAULT PRIVILEGES IN SCHEMA app GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO app;
ALTER DEFAULT PRIVILEGES IN SCHEMA app REVOKE ALL ON SEQUENCES FROM app;
ALTER DEFAULT PRIVILEGES IN SCHEMA app GRANT USAGE, SELECT ON SEQUENCES TO app;

-- 追記だけの表。★ ここに足す前に、アプリ（Web・共有端末）と DB のトリガーに
-- UPDATE / DELETE が無いことを確かめること。移行用トリガー
-- rewrite_legacy_doc_refs はこのうち数表を UPDATE するが、legacy_number の入った
-- 行でしか動かず（WHEN 句）、それを書くのはシード（postgres）だけ。
REVOKE UPDATE, DELETE ON
  app.audit_logs,                 -- 監査ログ
  app.login_attempts,             -- 認証イベント
  app.portal_access_logs,         -- ポータルのアクセス記録
  app.api_access_logs,            -- 外部 API のアクセス記録
  app.kiosk_device_logs,          -- 共有端末の接続記録
  app.approval_records,           -- 承認・差し戻しの記録
  app.inventory_movements,        -- 入出庫伝票（訂正は逆仕訳の伝票）
  app.inventory_transactions,     -- 在庫取引
  app.accounting_document_lines,  -- 転記済みの仕訳行（訂正は反対仕訳）
  app.kiosk_unlock_pins
FROM app;
-- 退出 PIN の履歴は pg_cron（postgres）だけが書く。アプリは読むだけ。
REVOKE INSERT ON app.kiosk_unlock_pins FROM app;

-- /api/health がマイグレーションの適用状況を読む（lib/schema-readiness.ts）。
GRANT SELECT ON public._prisma_migrations TO app;

GRANT USAGE ON SCHEMA kot, directory TO app;
GRANT SELECT ON ALL TABLES IN SCHEMA kot, directory TO app;
ALTER DEFAULT PRIVILEGES IN SCHEMA kot GRANT SELECT ON TABLES TO app;
ALTER DEFAULT PRIVILEGES IN SCHEMA directory GRANT SELECT ON TABLES TO app;
COMMIT;

-- ── kiosk: nextjs-kiosk（共有端末）— 現場の作業に要る分だけ ────────────────
-- 以前は Web と同じ `app` ロールで繋いでいた。共有端末は工場の床に置いた
-- タブレットから届く要求を受けるアプリで、見積・請求・ユーザー管理には
-- 用が無い。乗っ取られたときに届く範囲を「工程の実行と在庫の計上」に絞る。
--
--   読み: 業務の表は読める（工程・指示書・品目の表示は関連を広くたどる）。
--         ただし下の「読ませない表」は除く — 秘密（トークン・ハッシュ）、
--         個人データ、お金の書類。このファイルは毎デプロイ流れるので、
--         新しい表は次のデプロイで読めるようになる（metabase_ro と同じ流儀）。
--         ★ 秘密・個人データ・お金の表を足したら「読ませない表」にも足すこと。
--   書き: 下に列挙した表だけ。列挙は共有端末のコード（prisma.*.create /
--         update …）と、その書き込みで動くトリガーが触る表から作った。
--
-- ★ 共有端末に書き込みを足したら、ここにも足すこと。足し忘れは
--   `permission denied` で落ちる — 検査（pnpm scenarios / e2e）は共有端末を
--   このロールで動かすので、そこで分かる。
BEGIN;
REVOKE ALL ON ALL TABLES    IN SCHEMA app FROM kiosk;
REVOKE ALL ON ALL SEQUENCES IN SCHEMA app FROM kiosk;
GRANT USAGE ON SCHEMA app TO kiosk;
GRANT SELECT ON ALL TABLES IN SCHEMA app TO kiosk;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA app TO kiosk;

-- 読ませない表
REVOKE SELECT ON
  -- 秘密・認証（共有端末のものではない）
  app.api_client_tokens, app.api_clients, app.api_access_logs, app.api_idempotency_keys,
  app.webhook_endpoints, app.webhook_deliveries,
  app.portal_accounts, app.portal_grants, app.portal_sessions, app.portal_login_challenges,
  app.portal_backup_codes, app.portal_rate_limits, app.portal_document_links, app.portal_access_logs,
  app.portal_link_terms, app.bp_document_dispatch_settings, app.document_dispatches,
  app.document_mail_deliveries, app.portal_link_changes, app.portal_display_settings,
  app.push_subscriptions, app.kiosk_unlock_pins,
  -- 個人データ・特権の申請
  app.login_attempts, app.user_devices,
  app.privileged_access_requests, app.privileged_access_request_operations,
  app.user_change_requests,
  -- お金の書類・取引条件
  app.estimates, app.quotes, app.quote_items,
  app.price_list_entries, app.price_list_variants, app.price_list_tiers, app.price_list_discounts,
  app.invoices, app.invoice_items, app.invoice_tax_summaries, app.billing_closings,
  app.accounting_documents, app.accounting_document_lines,
  app.bp_vendor_attrs
FROM kiosk;

-- users は password_hash を除く列だけ（列単位の GRANT — 書かない列は見えない）。
-- ★ users に列を足したらここにも足すこと。
REVOKE SELECT ON app.users FROM kiosk;
GRANT SELECT (id, "group", employee_id, username, display_name, email, is_active,
              last_login_at, created_at, updated_at, locale, avatar_file_id,
              avatar_thumb_file_id, date_format, time_format, time_zone,
              password_change_required, font_family, disabled_until, disabled_reason,
              disabled_at, disabled_by, text_scale, bold_text, color_scheme)
  ON app.users TO kiosk;
-- 本人の表示設定（言語・文字の大きさ）だけ直せる。
GRANT UPDATE (locale, text_scale, updated_at) ON app.users TO kiosk;

-- 認証イベントは書くだけ（RETURNING のため id だけ読める）。
GRANT INSERT ON app.login_attempts TO kiosk;
GRANT SELECT (id) ON app.login_attempts TO kiosk;

-- 端末・セッション・カード
GRANT INSERT, UPDATE         ON app.kiosk_sessions TO kiosk;
GRANT UPDATE                 ON app.kiosk_devices, app.kiosk_cards, app.display_devices TO kiosk;
GRANT INSERT, DELETE         ON app.kiosk_link_requests, app.display_link_requests TO kiosk;
GRANT INSERT                 ON app.kiosk_device_logs, app.kiosk_device_locations TO kiosk;

-- 工程の実行（開始・一時停止・完了・検査・不良・最終検査）
GRANT UPDATE                 ON app.work_orders, app.work_order_steps TO kiosk;
GRANT INSERT, UPDATE         ON app.work_order_step_actuals, app.work_order_final_inspections,
                                app.inspection_records TO kiosk;
GRANT INSERT, UPDATE, DELETE ON app.inspection_record_items TO kiosk;
GRANT INSERT                 ON app.defect_records, app.work_order_step_programs TO kiosk;

-- 在庫の計上（最終工程の完了・製品受入（再研磨））
GRANT INSERT, UPDATE         ON app.item_inventory, app.inventory_reservations TO kiosk;
GRANT INSERT                 ON app.inventory_movements, app.inventory_transactions TO kiosk;

-- 監査
GRANT INSERT                 ON app.audit_logs TO kiosk;

-- 上の書き込みで動くトリガーが触る表（関数は呼び出したロールの権限で動く）:
--   document_sequences  入出庫伝票・外注依頼の番号（assign_document_number）
--   own_companies       採番が法人の行を FOR SHARE で掴む。行ロックには UPDATE 権限が
--                       「どれか 1 列に」要るので、害の無い updated_at だけを渡す
--                       （社名・口座・登録番号は直せない）
--   outsource_orders    外注工程に依頼日が入ると 1 行できる
--   items / wip_states  仕掛ブランク・加工状態の自動作成（仕掛品の計上）
--   numbering_sequences 通し番号（lib/numbering.ts の twin）
GRANT INSERT, UPDATE         ON app.document_sequences, app.numbering_sequences TO kiosk;
GRANT UPDATE (updated_at)    ON app.own_companies TO kiosk;
GRANT INSERT                 ON app.outsource_orders, app.items, app.wip_states TO kiosk;
COMMIT;

-- ── portal: 取引先ポータル（社外向けアプリ app-ex.ckk-tool.co.jp）──────────
-- インターネットに出るのはこのロールで繋ぐアプリだけ。**許可リストのみ**:
-- ここに書いた表・列しか読めず、書けない。既定権限も一括の GRANT も付けない —
-- 新しい表は、ここに足すまでポータルからは見えない（閉じた側へ倒す）。
--
-- 一覧は、ポータルのイメージを実際にこのロールで動かして流れた問い合わせから
-- 作った（tools/docs-screenshots/e2e-portal.ts が CI で同じことをする）。
-- ★ ポータルの問い合わせを足したら、ここと ci/sql-tests/role-privileges.sql に
--   足すこと。足し忘れは e2e-portal が `permission denied` で止める。
--
-- 行の絞り込み（この取引先の書類だけ）はアプリの側（lib/portal-access.ts）。
-- ここで閉じているのは「ポータルに用の無い表」— 社員・権限・設定・原価・
-- 在庫・製造・監査には一切届かない。
BEGIN;
REVOKE ALL ON ALL TABLES    IN SCHEMA app FROM portal;
REVOKE ALL ON ALL SEQUENCES IN SCHEMA app FROM portal;
GRANT USAGE ON SCHEMA app TO portal;

-- 自分の認証まわり
GRANT SELECT                         ON app.portal_accounts, app.portal_grants TO portal;
GRANT UPDATE (last_login_at, updated_at) ON app.portal_accounts TO portal;
GRANT SELECT, INSERT, UPDATE         ON app.portal_sessions TO portal;
GRANT SELECT, INSERT, UPDATE, DELETE ON app.portal_login_challenges, app.portal_rate_limits TO portal;
GRANT SELECT                         ON app.portal_backup_codes TO portal;
GRANT UPDATE (used_at, used_ip)      ON app.portal_backup_codes TO portal;
-- 書類リンク: 読むことと、利用回数を数えることだけ（発行・失効は社内アプリ）。
GRANT SELECT                         ON app.portal_document_links TO portal;
GRANT UPDATE (use_count, last_used_at) ON app.portal_document_links TO portal;
-- 書類メールの開封の目安（/portal/m/<トークン>）: トークンのハッシュで送付を引き、
-- 開封の回数と時刻だけを更新する。宛先（マスク・相関キー）は読ませない。
-- open_count を読めるのは `open_count = open_count + 1` に SELECT が要るため。
GRANT SELECT (id, resource_type, resource_id, link_id, open_token_hash, sent_at, last_opened_at, open_count)
  ON app.document_mail_deliveries TO portal;
GRANT UPDATE (open_count, last_opened_at) ON app.document_mail_deliveries TO portal;
-- 書類の見せ方（状態を出すか・番号の出し方 — lib/portal-display.ts）。読むだけ。
-- id も要る: Prisma は select に無くても主キーを読みに行く（無いと permission denied）。
GRANT SELECT (id, resource_type, bp_id, show_status, number_display)
  ON app.portal_display_settings TO portal;

-- 記録は書くだけ（RETURNING のため id だけ読める）。
GRANT INSERT ON app.portal_access_logs, app.login_attempts TO portal;
GRANT SELECT (id) ON app.portal_access_logs, app.login_attempts TO portal;
GRANT USAGE ON SEQUENCE app.login_attempts_id_seq TO portal;

-- 取引先に見せる書類（読むだけ）
GRANT SELECT ON
  app.business_partners,
  app.quotes, app.quote_items,
  app.order_acceptances, app.order_lines,
  app.delivery_orders, app.delivery_order_items,
  app.delivery_notes, app.delivery_note_items,
  app.invoices, app.invoice_items,
  app.items,
  app.forms, app.form_responses,
  app.files
TO portal;
-- 自社法人は名前だけ（フッターに出す — nextjs-web lib/portal-company.ts）。
-- 住所・口座・登録番号・社印は読ませない。
GRANT SELECT (id, name, is_default, is_active) ON app.own_companies TO portal;
-- 顧客属性は書類の表示に要る列だけ（与信・科目コード・許容幅は見せない）。
GRANT SELECT (bp_id, tax_type, tax_category_id, billing_bp_id) ON app.bp_customer_attrs TO portal;

-- /api/health（Coolify のヘルスチェック）がマイグレーションの適用状況を読む。
GRANT SELECT ON public._prisma_migrations TO portal;
COMMIT;

-- ── kot_ro: Metabase / reporting (read-only) ─────────────────────────
GRANT USAGE ON SCHEMA kot, directory TO kot_ro;
GRANT SELECT ON ALL TABLES IN SCHEMA kot, directory TO kot_ro;
ALTER DEFAULT PRIVILEGES IN SCHEMA kot GRANT SELECT ON TABLES TO kot_ro;
ALTER DEFAULT PRIVILEGES IN SCHEMA directory GRANT SELECT ON TABLES TO kot_ro;

-- ── metabase_ro: Metabase business DB (read-only, app schema only) ───
-- The 「CKK 業務」 Metabase data source connects as this role. SELECT-only on
-- the v3 business schema `app`; deliberately NOT granted kot/directory
-- (those stay on the separate 労務 data source via kot_ro). Postgres is the
-- grantor of Prisma migrations, so default privileges cover future app tables.
GRANT USAGE ON SCHEMA app TO metabase_ro;
GRANT SELECT ON ALL TABLES IN SCHEMA app TO metabase_ro;
ALTER DEFAULT PRIVILEGES IN SCHEMA app GRANT SELECT ON TABLES TO metabase_ro;

-- ── metabase_ro data masking (must come AFTER the blanket GRANT above) ─
-- BI には不要で、漏れると危険な認証・セッション・端末鍵・PIN・プッシュ秘密を
-- metabase_ro から隠す。Postgres は権限の無いテーブル/列を information_schema
-- に見せないので、これを適用して db 5 を再同期すると Metabase から自動的に
-- 消える（列を追加したらこのリストを見直す — 明示列挙のため新列は既定で不可視）。
--
-- (1) まるごと不要なセッション/秘密テーブル — テーブルごと SELECT を剥奪
REVOKE SELECT ON app.kiosk_sessions      FROM metabase_ro;  -- 稼働中セッション
REVOKE SELECT ON app.kiosk_link_requests FROM metabase_ro;  -- 端末リンクコード
REVOKE SELECT ON app.push_subscriptions  FROM metabase_ro;  -- Web Push 秘密鍵
-- 認証イベントと端末台帳。IP・端末シグネチャ・相関ハッシュ・ハードウェア構成を
-- 含み、従業員監視に隣接する。閲覧は ZL14（system 権限）に閉じるのが設計なので、
-- BI からはテーブルごと外す。
REVOKE SELECT ON app.login_attempts      FROM metabase_ro;  -- 認証イベント（個人データ）
REVOKE SELECT ON app.user_devices        FROM metabase_ro;  -- 端末台帳（個人データ）
-- 共有端末の位置履歴（GPS 緯度・経度・精度）。login_attempts / user_devices と同じく
-- 従業員監視に隣接する個人データで、BI で集計する対象ではない（90 日で pg_cron が刈る。
-- 閲覧は KD11 端末管理に閉じる）。analytics-views.sql は参照していない。
REVOKE SELECT ON app.kiosk_device_locations FROM metabase_ro;  -- 端末の位置履歴（GPS・個人データ）
-- 特権アクセスの申請と決裁。「誰がどの秘密を見たがったか」「誰が誰を止めよう
-- としたか」が理由つきで並ぶ表で、BI で集計する対象ではない。閲覧は ZU21 と
-- 監査ログに閉じる。
REVOKE SELECT ON app.privileged_access_requests            FROM metabase_ro;
REVOKE SELECT ON app.privileged_access_request_operations  FROM metabase_ro;
REVOKE SELECT ON app.user_change_requests                  FROM metabase_ro;
-- 共有端末のメンテナンス退出 PIN。現行値は system_settings['kiosk.unlock_pin']、
-- 履歴は kiosk_unlock_pins に生値で載る（端末が保持している値を引くための表）。
-- どちらも KD11 では特権操作 kiosk_secret の承認を経て初めて見える秘密なので、
-- BI からは表ごと外す。system_settings には AI トークン（暗号化済み）なども
-- 入る汎用 KV で、集計する対象ではない。analytics-views.sql は参照していない。
REVOKE SELECT ON app.kiosk_unlock_pins   FROM metabase_ro;  -- 退出 PIN の履歴（生値）
REVOKE SELECT ON app.system_settings     FROM metabase_ro;  -- 設定 KV（退出 PIN 現行値・暗号化トークン）

-- (2) 一部だけ秘密の表 — テーブル SELECT を剥奪し、安全な列だけ列単位で GRANT
--     （Postgres ではテーブル SELECT があると列単位 REVOKE が効かないため、
--      一旦落として許可列を足し直す）。
REVOKE SELECT ON app.users FROM metabase_ro;
GRANT SELECT (id, "group", employee_id, username, display_name, email,
              is_active, last_login_at, created_at, updated_at, locale,
              avatar_file_id, avatar_thumb_file_id, date_format, time_format,
              time_zone)
  ON app.users TO metabase_ro;  -- 隠す: password_hash

REVOKE SELECT ON app.kiosk_cards FROM metabase_ro;
GRANT SELECT (id, user_id, status, last_used_at, use_count, assigned_at,
              assigned_by, revoked_at, revoked_by, created_at, updated_at,
              valid_from, valid_until, max_active_sessions)
  ON app.kiosk_cards TO metabase_ro;  -- 隠す: pin_hash, pin_set_at, pin_failed_attempts, pin_locked_until, pin_last_verified_at

REVOKE SELECT ON app.kiosk_devices FROM metabase_ro;
-- ownership は「社用/私用」の集計に使えて無害なので許可列に入れる。判定根拠
-- （ownership_source）と端末プロファイルは調査用なので出さない。
GRANT SELECT (id, name, location, plant_id, floor_map_id, map_x, map_y, status,
              device_token_expires_at, user_agent, activated_by, activated_at,
              last_activity_at, created_at, updated_at, linked_at,
              ownership)
  ON app.kiosk_devices TO metabase_ro;  -- 隠す: device_token_hash, device_public_key, fingerprint, last_ip_address, linked_ip_address, ownership_source, device_profile*, settings_code（端末設定画面の解錠コード）

-- 管理ディスプレイ（デジタルサイネージ）。リンクコードは据付中に有効な
-- 生の秘密なので表ごと落とす。端末側は「どこに何台あって、いつまで生きていたか」
-- が BI で意味を持つので列単位で許す。
REVOKE SELECT ON app.display_link_requests FROM metabase_ro;  -- リンクコード（有効中）
REVOKE SELECT ON app.display_devices FROM metabase_ro;
GRANT SELECT (id, name, location, plant_id, status,
              content_type, content_config, refresh_interval_sec, scale_percent,
              machine_id, screen_index,
              device_token_expires_at, last_seen_at, app_version,
              linked_at, activated_by, activated_at, created_at, updated_at)
  ON app.display_devices TO metabase_ro;  -- 隠す: device_token_hash, last_ip_address, user_agent
-- content_config は「何を映しているか」で、METABASE の locked パラメータや URL 種別の
-- 宛先が入る。どちらも社内の設定値で、閲覧できて困るものではないため出している。
-- ★ 列を足したらここにも足すこと（列単位の GRANT なので、書かない列は見えない）。

-- 外向き Webhook（_specs/api.md §9）。送信先 URL には認証トークンが埋まる
-- ことが多く（n8n の Webhook URL 自体が秘密）、secret は署名鍵の封筒。
-- 配送の本文は業務データの写し。いずれも BI へ出さない。
REVOKE SELECT ON app.webhook_endpoints  FROM metabase_ro;
REVOKE SELECT ON app.webhook_deliveries FROM metabase_ro;

-- 取引先ポータル（社外向け）。生きた資格情報とその使われ方が並ぶので、
-- 生の秘密を持つ表はまるごと外す。閲覧は XP11 に閉じる。
REVOKE SELECT ON app.portal_login_challenges FROM metabase_ro;  -- OTP のハッシュ（有効中）
REVOKE SELECT ON app.portal_backup_codes     FROM metabase_ro;  -- バックアップコードのハッシュ
REVOKE SELECT ON app.portal_sessions         FROM metabase_ro;  -- 稼働中セッション
REVOKE SELECT ON app.portal_rate_limits      FROM metabase_ro;  -- 相関キー（アドレス由来の HMAC）
REVOKE SELECT ON app.portal_document_links   FROM metabase_ro;  -- トークンハッシュ + 束縛アドレス
-- 社外の個人が「いつ何を見たか」と送信元 IP。login_attempts と同じ扱い。
REVOKE SELECT ON app.portal_access_logs      FROM metabase_ro;
-- 書類メールの送付記録: 開封の目安のトークンのハッシュと宛先の相関キーは出さない。
-- 分析（analytics.v_document_mail_*）が要る列だけを列単位で戻す — ビューは
-- security_invoker なので、ここで戻した列しか読めない。
REVOKE SELECT ON app.document_mail_deliveries FROM metabase_ro;
GRANT SELECT (id, resource_type, resource_id, link_id, recipient_masked, is_cc, status,
              failure_reason, open_count, last_opened_at, sent_by, sent_at)
  ON app.document_mail_deliveries TO metabase_ro;
-- 閲覧記録は表ごと外したまま、送付の分析に要る列だけ戻す（IP・ブラウザ・
-- アカウントは出さない）。
GRANT SELECT (id, link_id, delivery_id, resource_type, resource_id, action, created_at)
  ON app.portal_access_logs TO metabase_ro;

-- portal_grants は「どの取引先に何を見せているか」で、BI で見て意味がある
-- （共有範囲の棚卸し）。秘密を持たないので列の制限はしない。

-- ポータルのアカウントは、取引先ごとの利用状況を数えられると有用なので
-- 列単位で許す。**メールアドレスと相関キーは出さない** — 社外の個人データで、
-- 表示は XP11 の権限つき画面（マスク + 監査記録つき）に閉じる設計のため。
REVOKE SELECT ON app.portal_accounts FROM metabase_ro;
GRANT SELECT (id, bp_id, display_name, locale, is_active, disabled_at,
              last_login_at, created_at, updated_at)
  ON app.portal_accounts TO metabase_ro;  -- 隠す: email, email_ref, bp_contact_id, disabled_reason, disabled_by, created_by

-- 外部 API（/api/v1・機械向け）。生きた資格情報とその使われ方が並ぶ。
-- 閲覧は XA11 に閉じる（login_attempts / portal と同じ 3 点セットの 1 つ目）。
REVOKE SELECT ON app.api_client_tokens FROM metabase_ro;  -- トークンハッシュ（有効中）
-- どの呼び出しがなぜ弾かれたか + 送信元 IP。portal_access_logs と同じ扱い。
REVOKE SELECT ON app.api_access_logs   FROM metabase_ro;
-- 冪等キーには**返した応答の本文がそのまま**入る（= 業務データの写し）。
REVOKE SELECT ON app.api_idempotency_keys FROM metabase_ro;

-- api_clients は「どの外部システムに何を許しているか」の棚卸しに使えるので
-- 列単位で許す。**allowed_cidrs は出さない** — 社内ネットワークの構成そのもので、
-- BI から読めて嬉しいものではない。
REVOKE SELECT ON app.api_clients FROM metabase_ro;
GRANT SELECT (id, name, description, user_id, is_active, expires_at,
              last_used_at, created_at, updated_at, revoked_at)
  ON app.api_clients TO metabase_ro;  -- 隠す: allowed_cidrs, last_used_ip, created_by, revoked_by, revoked_reason
-- ★ 列を足したらここにも足すこと（列単位の GRANT なので、書かない列は見えない）。

-- ── fx_rates: 為替レート日次更新（shared-db スタックの fx-rates コンテナ） ──
-- app.currencies の rate_per_100_jpy / updated_at だけを UPDATE できる最小権限。
-- 通貨の追加・削除・名称変更はできない（それはマスタ管理の仕事）。
GRANT USAGE ON SCHEMA app TO fx_rates;
GRANT SELECT ON app.currencies TO fx_rates;
GRANT UPDATE (rate_per_100_jpy, updated_at) ON app.currencies TO fx_rates;

-- ── analytics: name-resolved reporting views for Metabase + AI/MCP ────
-- Views defined in shared-db/sql/analytics-views.sql (run that FIRST — the schema
-- must exist). They are WITH (security_invoker=true), so metabase_ro's own
-- privileges (incl. the masking above) are enforced *through* the views; a view
-- that touched a masked column would just fail for metabase_ro. USAGE + SELECT
-- for the two read-only reporting roles; default privileges (grantor postgres,
-- who owns the views) cover views added later. Not a Prisma-managed schema.
GRANT USAGE ON SCHEMA analytics TO metabase_ro, studio_ro;
GRANT SELECT ON ALL TABLES IN SCHEMA analytics TO metabase_ro, studio_ro;
ALTER DEFAULT PRIVILEGES IN SCHEMA analytics GRANT SELECT ON TABLES TO metabase_ro, studio_ro;

-- ── studio_ro: Prisma Studio browser (read-only, EVERY schema) ────────
-- SELECT-only, so Studio can browse all data but edits fail at the DB.
-- Default privileges here are set by postgres (the migration grantor), so
-- future Prisma-created tables in the v3 schemas are covered automatically.
-- The app-owned schemas (admintools, directory) get FOR ROLE default privs
-- so tables those apps add later are also visible.
GRANT USAGE ON SCHEMA app, kot, directory, admintools TO studio_ro;
GRANT SELECT ON ALL TABLES IN SCHEMA app, kot, directory, admintools TO studio_ro;
ALTER DEFAULT PRIVILEGES IN SCHEMA app, kot, directory GRANT SELECT ON TABLES TO studio_ro;
ALTER DEFAULT PRIVILEGES FOR ROLE admintools IN SCHEMA admintools GRANT SELECT ON TABLES TO studio_ro;
ALTER DEFAULT PRIVILEGES FOR ROLE ldap_sync IN SCHEMA directory GRANT SELECT ON TABLES TO studio_ro;
