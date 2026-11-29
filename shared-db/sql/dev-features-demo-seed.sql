-- dev-features-demo-seed.sql — 開発中の機能（src/config/dev-features.json の
-- portal / api / display）と、撮影で日時がぶれる行のマニュアル撮影用デモデータ。
--
-- tools/docs-screenshots のローカル一時 DB に流す（orchestrate.ts SEED_FILES_POST、
-- system-demo-seed の後）。これらの画面は APP_ENV=dev でしか開かないので、
-- 撮影も manifest の `env: "dev"` のエントリだけが dev の 2 本目のアプリで撮る
-- （tools/docs-screenshots/README.md「開発中の機能を撮る」）。
--
-- 冪等: 全行固定 UUID（'c9a0' プレフィックス）/ 固定日付 + ON CONFLICT。
-- 有効期限は 2030-03-31 に揃える — 過去の日付にすると「期限切れ」で表示が
-- 変わり、now() 基準にすると撮るたびに画像が変わる。
-- 前提: sales-demo-seed（BP-90001 デモ商事 / QOT-202607-00001）・
--        shipping-billing-demo-seed（INV-202606-00001）・masters-demo-seed（拠点 F01）・
--        demo-users-seed（demo1 / demo3）・dev-role-users-seed 適用済み。

BEGIN;

-- ── 取引先ポータル（SY0H）────────────────────────────────────────────────────
-- アカウント 2 件（有効 1 / 無効 1）。email_ref は本来 HMAC（pepper 付き）だが、
-- 撮影では照合しないので固定の 64 桁を入れる（画面には出ない）。
INSERT INTO app.portal_accounts (id, bp_id, email, email_ref, display_name, locale,
  is_active, last_login_at, created_by, created_at, updated_at)
VALUES
  ('c9a00000-0000-4000-8000-000000000001'::uuid, 'd0000000-0000-4000-8000-000000000001'::uuid,
   'tanaka@demo-shoji.example', repeat('a1', 32), '田中 一郎', 'ja',
   true, '2026-07-28T10:15:00+09',
   (SELECT id FROM app.users WHERE username = 'demo1'),
   '2026-07-20T09:00:00+09', '2026-07-21T09:30:00+09'),
  ('c9a00000-0000-4000-8000-000000000002'::uuid, 'd0000000-0000-4000-8000-000000000001'::uuid,
   'suzuki@demo-shoji.example', repeat('b2', 32), '鈴木 花子', 'ja',
   false, NULL,
   (SELECT id FROM app.users WHERE username = 'demo1'),
   '2026-07-25T14:00:00+09', '2026-07-25T14:00:00+09')
ON CONFLICT (id) DO NOTHING;

-- 共有範囲: 作成時に付く BP スコープ（支店宛を含める・需要家としては含めない）。
INSERT INTO app.portal_grants (id, portal_account_id, kind, bp_id,
  include_branches, include_as_end_user, created_by, created_at, updated_at)
VALUES
  ('c9a00000-0000-4000-8000-000000000011'::uuid, 'c9a00000-0000-4000-8000-000000000001'::uuid,
   'BP_SCOPE', 'd0000000-0000-4000-8000-000000000001'::uuid, true, false,
   (SELECT id FROM app.users WHERE username = 'demo1'),
   '2026-07-20T09:00:00+09', '2026-07-20T09:00:00+09'),
  ('c9a00000-0000-4000-8000-000000000012'::uuid, 'c9a00000-0000-4000-8000-000000000002'::uuid,
   'BP_SCOPE', 'd0000000-0000-4000-8000-000000000001'::uuid, true, false,
   (SELECT id FROM app.users WHERE username = 'demo1'),
   '2026-07-25T14:00:00+09', '2026-07-25T14:00:00+09')
ON CONFLICT (id) DO NOTHING;

-- 書類リンク: 請求書に本人確認ありの 1 本（田中さんに紐づく）+ 見積書に
-- リンクのみの 1 本（失効済み — 「失効済み」の印の実例）。resource_id は書類の
-- doc_ref（DB が振る新しい番号）なので旧番号から引く。token_hash は固定値
-- （生のトークンはどこにも無い — 撮影では開かない）。
INSERT INTO app.portal_document_links (id, token_hash, resource_type, resource_id, policy,
  portal_account_id, bound_email, bound_email_ref, label, use_count,
  expires_at, revoked_at, revoked_by, last_used_at, created_by, created_at)
VALUES
  ('c9a00000-0000-4000-8000-000000000021'::uuid, repeat('c3', 32), 'invoices',
   (SELECT doc_ref FROM app.invoices WHERE legacy_number = 'INV-202606-00001'), 'VERIFY',
   'c9a00000-0000-4000-8000-000000000001'::uuid, 'tanaka@demo-shoji.example', repeat('a1', 32),
   '6月分 請求書', 2,
   '2030-03-31T23:59:59+09', NULL, NULL, '2026-07-28T10:20:00+09',
   (SELECT id FROM app.users WHERE username = 'demo1'), '2026-07-21T10:00:00+09'),
  ('c9a00000-0000-4000-8000-000000000022'::uuid, repeat('d4', 32), 'quotes',
   (SELECT doc_ref FROM app.quotes WHERE legacy_number = 'QOT-202607-00001'), 'LINK_ONLY',
   NULL, NULL, NULL,
   '見積書（試作分）', 0,
   '2030-03-31T23:59:59+09', '2026-07-22T17:00:00+09',
   (SELECT id FROM app.users WHERE username = 'demo1'), NULL,
   (SELECT id FROM app.users WHERE username = 'demo1'), '2026-07-22T16:00:00+09')
ON CONFLICT (id) DO NOTHING;

-- 閲覧記録（詳細画面の「閲覧記録」）。
INSERT INTO app.portal_access_logs (id, portal_account_id, link_id, resource_type, resource_id,
  action, ip_address, user_agent, created_at)
VALUES
  ('c9a00000-0000-4000-8000-000000000031'::uuid, 'c9a00000-0000-4000-8000-000000000001'::uuid,
   'c9a00000-0000-4000-8000-000000000021'::uuid, 'invoices',
   (SELECT doc_ref FROM app.invoices WHERE legacy_number = 'INV-202606-00001'),
   'VIEW', '203.0.113.24', 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/138.0', '2026-07-28T10:16:00+09'),
  ('c9a00000-0000-4000-8000-000000000032'::uuid, 'c9a00000-0000-4000-8000-000000000001'::uuid,
   'c9a00000-0000-4000-8000-000000000021'::uuid, 'invoices',
   (SELECT doc_ref FROM app.invoices WHERE legacy_number = 'INV-202606-00001'),
   'DOWNLOAD', '203.0.113.24', 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/138.0', '2026-07-28T10:20:00+09')
ON CONFLICT (id) DO NOTHING;

-- ── API クライアント（SY0I）──────────────────────────────────────────────────
-- クライアント 1 件 = backing user 1 人（group SYSTEM・username は api:<slug>。
-- lib/api-clients-admin.ts createApiClient と同じ形）。有効 1 / 無効 1。
INSERT INTO app.users (id, "group", username, display_name, is_active, created_at, updated_at)
VALUES
  ('c9a00000-0000-4000-8000-000000000101'::uuid, 'SYSTEM'::app."USER_GROUP",
   'api:demo-erp', '販売管理システム連携', true, '2026-07-15T09:00:00+09', '2026-07-15T09:00:00+09'),
  ('c9a00000-0000-4000-8000-000000000102'::uuid, 'SYSTEM'::app."USER_GROUP",
   'api:demo-bi', '集計ツール（試験中）', true, '2026-07-26T11:00:00+09', '2026-07-26T11:00:00+09')
ON CONFLICT (id) DO NOTHING;

INSERT INTO app.api_clients (id, name, description, user_id, is_active, expires_at,
  allowed_cidrs, last_used_at, last_used_ip, created_by, created_at, updated_at)
VALUES
  ('c9a00000-0000-4000-8000-000000000111'::uuid, '販売管理システム連携',
   '受注・出荷の実績を販売管理システムへ取り込む（夜間バッチ）',
   'c9a00000-0000-4000-8000-000000000101'::uuid, true, '2030-03-31T23:59:59+09',
   ARRAY['192.168.50.0/24']::text[], '2026-07-29T02:00:00+09', '192.168.50.40',
   (SELECT id FROM app.users WHERE username = 'demo1'),
   '2026-07-15T09:00:00+09', '2026-07-16T10:00:00+09'),
  ('c9a00000-0000-4000-8000-000000000112'::uuid, '集計ツール（試験中）',
   NULL,
   'c9a00000-0000-4000-8000-000000000102'::uuid, false, NULL,
   ARRAY[]::text[], NULL, NULL,
   (SELECT id FROM app.users WHERE username = 'demo1'),
   '2026-07-26T11:00:00+09', '2026-07-26T11:00:00+09')
ON CONFLICT (id) DO NOTHING;

INSERT INTO app.api_client_tokens (id, client_id, token_hash, last4, label, expires_at,
  last_used_at, use_count, created_by, created_at)
VALUES
  ('c9a00000-0000-4000-8000-000000000121'::uuid, 'c9a00000-0000-4000-8000-000000000111'::uuid,
   repeat('e5', 32), 'q7Xa', '夜間バッチ', '2030-03-31T23:59:59+09',
   '2026-07-29T02:00:00+09', 42,
   (SELECT id FROM app.users WHERE username = 'demo1'), '2026-07-16T10:00:00+09')
ON CONFLICT (id) DO NOTHING;

-- 何を読めるかはロールが決める（SY01 で割り当てる）。連携側には閲覧だけ。
INSERT INTO app.user_role_relation (user_id, role_id, is_active, assigned_at, assigned_by)
SELECT 'c9a00000-0000-4000-8000-000000000101'::uuid, r.id, true, '2026-07-16T09:30:00+09',
       (SELECT id FROM app.users WHERE username = 'demo1')
FROM app.roles r WHERE r.rolename = 'viewer'
ON CONFLICT (user_id, role_id) DO NOTHING;

-- ── ディスプレイ（SY09「ディスプレイ」タブ）──────────────────────────────────
-- 有効 1（生産状況・F01。last_seen_at は固定の過去 = 常にオフライン表示）
-- + リンク待ち 1（作った直後の形）。
INSERT INTO app.display_devices (id, name, location, plant_id, content_type, content_config,
  refresh_interval_sec, status, scale_percent, machine_id, screen_index,
  last_seen_at, app_version, linked_at, activated_by, activated_at, created_at, updated_at)
VALUES
  ('c9a00000-0000-4000-8000-000000000201'::uuid,
   '{"ja": "第1工場 生産ボード", "en": "Plant 1 production board"}'::jsonb, '1F 加工エリア 東壁',
   (SELECT id FROM app.plants WHERE code = 'F01'),
   'APP_PAGE'::app."DISPLAY_CONTENT_TYPE", '{"page": "production", "options": {}}'::jsonb,
   60, 'ACTIVE'::app."DISPLAY_DEVICE_STATUS", 100, 'pi-f01-a', 1,
   '2026-07-28T17:45:00+09', '0.1.0', '2026-07-18T10:05:00+09',
   (SELECT id FROM app.users WHERE username = 'demo1'), '2026-07-18T10:10:00+09',
   '2026-07-18T10:00:00+09', '2026-07-18T10:10:00+09'),
  ('c9a00000-0000-4000-8000-000000000202'::uuid,
   '{"ja": "出荷場 予定ボード", "en": "Shipping schedule board"}'::jsonb, '出荷場 入口',
   (SELECT id FROM app.plants WHERE code = 'F01'),
   'APP_PAGE'::app."DISPLAY_CONTENT_TYPE", '{"page": "production", "options": {}}'::jsonb,
   60, 'PENDING'::app."DISPLAY_DEVICE_STATUS", 100, NULL, NULL,
   NULL, NULL, NULL, NULL, NULL,
   '2026-07-27T15:00:00+09', '2026-07-27T15:00:00+09')
ON CONFLICT (id) DO NOTHING;

-- ── ログイン履歴（SY0D のユーザー絞り込み）────────────────────────────────────
-- SY0D は main 未公開なので、撮影（APP_ENV=main）では「この機能は現在利用できません」
-- になる。撮影 DB に限り開ける（system-demo-seed のフラグと同じ扱い）。
INSERT INTO app.feature_flags (key, is_enabled, description, updated_at) VALUES
  ('app:login-history:main', true, 'ログイン履歴（マニュアル撮影用）', now())
ON CONFLICT (key) DO UPDATE SET is_enabled = EXCLUDED.is_enabled, updated_at = now();

-- demo3（佐藤 三郎（製造））— 撮影ではログインしない人。撮影の global-setup が
-- ログインする demo1 / demo_shot / demo2 を選ぶと、撮るたびに行が増える。
-- id は撮影中にアプリが振る番号（1 から）とぶつからない遠い値。
INSERT INTO app.login_attempts (id, created_at, app, outcome, method, reason,
  user_id, identifier, ip_address, user_agent, ownership, ownership_source)
VALUES
  (990001, '2026-07-27T08:31:00+09', 'WEB'::app."LOGIN_APP", 'FAILURE'::app."LOGIN_OUTCOME",
   'PASSWORD', 'BAD_PASSWORD', (SELECT id FROM app.users WHERE username = 'demo3'), 'demo3',
   '192.168.50.62', 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/138.0',
   'COMPANY_NETWORK'::app."DEVICE_OWNERSHIP", 'cidr:inside'),
  (990002, '2026-07-27T08:32:00+09', 'WEB'::app."LOGIN_APP", 'SUCCESS'::app."LOGIN_OUTCOME",
   'PASSWORD', NULL, (SELECT id FROM app.users WHERE username = 'demo3'), 'demo3',
   '192.168.50.62', 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/138.0',
   'COMPANY_NETWORK'::app."DEVICE_OWNERSHIP", 'cidr:inside'),
  (990003, '2026-07-28T08:05:00+09', 'KIOSK'::app."LOGIN_APP", 'SUCCESS'::app."LOGIN_OUTCOME",
   'QR_PIN', NULL, (SELECT id FROM app.users WHERE username = 'demo3'), 'demo3',
   '192.168.50.81', 'Mozilla/5.0 (Linux; Android 14) Chrome/138.0',
   'COMPANY_NETWORK'::app."DEVICE_OWNERSHIP", 'cidr:inside'),
  (990004, '2026-07-29T19:42:00+09', 'WEB'::app."LOGIN_APP", 'SUCCESS'::app."LOGIN_OUTCOME",
   'PASSWORD', NULL, (SELECT id FROM app.users WHERE username = 'demo3'), 'demo3',
   '198.51.100.7', 'Mozilla/5.0 (Macintosh; Intel Mac OS X 15_5) Safari/605.1.15',
   'UNMANAGED'::app."DEVICE_OWNERSHIP", 'cidr:outside')
ON CONFLICT (id) DO NOTHING;

-- ── 撮影で日時がぶれる行を固定する ────────────────────────────────────────────
-- いくつかのシード（demo-users / dev-role-users / screenshot-user / 取引先の
-- レガシー import / 自社法人・拠点・品目など）と migration は行を now() で入れる
-- （dev の実 DB にも流すものなので、そちらは変えない）。そのままだと一覧の
-- 「更新日」やユーザー詳細（SY01）の作成・更新日時が**撮った日**になり、
-- docs:verify が日をまたぐと落ちる。この 1 本の使い捨て DB で今流した行
-- （＝直近 1 時間に作られた / 更新された行）の created_at / updated_at /
-- assigned_at だけを固定の日時に寄せる。
--
-- touch_updated_at トリガー（UPDATE で updated_at を now() に戻す）を
-- 効かせないよう、この 1 回だけ session_replication_role = replica にする
-- （撮影 DB は postgres = superuser なので設定できる）。
-- feature_flags / system_settings / numbering_sequences は画面に日時を出さない
-- 設定行なので触らない。
SET LOCAL session_replication_role = replica;
DO $$
DECLARE
  r record;
BEGIN
  FOR r IN
    SELECT c.table_schema, c.table_name, c.column_name
      FROM information_schema.columns c
      JOIN information_schema.tables t
        ON t.table_schema = c.table_schema AND t.table_name = c.table_name
     WHERE c.table_schema = 'app'
       AND t.table_type = 'BASE TABLE'
       AND c.column_name IN ('created_at', 'updated_at', 'assigned_at')
       AND c.table_name NOT IN ('feature_flags', 'system_settings', 'numbering_sequences')
  LOOP
    EXECUTE format(
      'UPDATE %I.%I SET %I = %L WHERE %I > now() - interval ''1 hour''',
      r.table_schema, r.table_name, r.column_name,
      '2026-07-01T09:00:00+09', r.column_name);
  END LOOP;
END
$$;

COMMIT;
