-- アプリの DB ロール（app / kiosk / portal）の権限の境界（sql/grants.sql）の試験。
--
-- CI の migrate-deploy ジョブと tools/ci/local-check.sh（migrate_fresh）が、
-- grants.sql を流した直後に `ON_ERROR_STOP=1` で流す。読むだけなので
-- トランザクションは張るが残すものは無い。
--
-- ここが見るのは「広がっていないこと」。「足りていること」は別の検査が見る —
-- 画面の検査（pnpm scenarios / e2e:pages / walk:check）がアプリをこのロールで
-- 動かすので、足りない権限はそこで `permission denied` になる。
--
-- 落ちたら: 権限を足した・表を足したのが意図どおりかを確かめ、意図どおりなら
-- 下の一覧を直す。**一覧を直さずに grants.sql だけ広げることはできない** —
-- それがこの試験の役目。

BEGIN;

DO $$
DECLARE
  r        record;
  v_extra  text;
  -- 共有端末が書ける表（権限つき）。grants.sql の kiosk の節と同じ一覧。
  v_kiosk_writes text[] := ARRAY[
    'audit_logs:INSERT',
    'defect_records:INSERT',
    'display_devices:UPDATE',
    'display_link_requests:DELETE', 'display_link_requests:INSERT',
    'document_sequences:INSERT', 'document_sequences:UPDATE',
    'inspection_record_items:DELETE', 'inspection_record_items:INSERT', 'inspection_record_items:UPDATE',
    'inspection_records:INSERT', 'inspection_records:UPDATE',
    'inventory_movements:INSERT',
    'inventory_reservations:INSERT', 'inventory_reservations:UPDATE',
    'inventory_transactions:INSERT',
    'item_inventory:INSERT', 'item_inventory:UPDATE',
    'items:INSERT',
    'kiosk_cards:UPDATE',
    'kiosk_device_locations:INSERT',
    'kiosk_device_logs:INSERT',
    'kiosk_devices:UPDATE',
    'kiosk_link_requests:DELETE', 'kiosk_link_requests:INSERT',
    'kiosk_sessions:INSERT', 'kiosk_sessions:UPDATE',
    'login_attempts:INSERT',
    'numbering_sequences:INSERT', 'numbering_sequences:UPDATE',
    'outsource_orders:INSERT',
    'wip_states:INSERT',
    'work_order_final_inspections:INSERT', 'work_order_final_inspections:UPDATE',
    'work_order_step_actuals:INSERT', 'work_order_step_actuals:UPDATE',
    'work_order_step_programs:INSERT',
    'work_order_steps:UPDATE',
    'work_orders:UPDATE'
  ];
  -- 共有端末に読ませない表。
  v_kiosk_hidden text[] := ARRAY[
    'api_client_tokens', 'api_clients', 'api_access_logs', 'api_idempotency_keys',
    'webhook_endpoints', 'webhook_deliveries',
    'portal_accounts', 'portal_grants', 'portal_sessions', 'portal_login_challenges',
    'portal_backup_codes', 'portal_rate_limits', 'portal_document_links', 'portal_access_logs',
    'push_subscriptions', 'kiosk_unlock_pins',
    'user_devices',
    'privileged_access_requests', 'privileged_access_request_operations', 'user_change_requests',
    'estimates', 'quotes', 'quote_items',
    'price_list_entries', 'price_list_variants', 'price_list_tiers', 'price_list_discounts',
    'invoices', 'invoice_items', 'invoice_tax_summaries', 'billing_closings',
    'accounting_documents', 'accounting_document_lines',
    'bp_vendor_attrs'
  ];
  -- Web アプリが追記しかできない表。
  v_app_append_only text[] := ARRAY[
    'audit_logs', 'login_attempts', 'portal_access_logs', 'api_access_logs',
    'kiosk_device_logs', 'approval_records',
    'inventory_movements', 'inventory_transactions', 'accounting_document_lines'
  ];
  t text;
BEGIN
  -- ── どのロールも DDL 寄りの権限を持たない ──────────────────────────────
  SELECT string_agg(g.grantee || ':' || g.table_name || ':' || g.privilege_type, ', ')
    INTO v_extra
    FROM information_schema.role_table_grants g
   WHERE g.table_schema = 'app'
     AND g.grantee IN ('app', 'kiosk', 'portal')
     AND g.privilege_type IN ('TRUNCATE', 'REFERENCES', 'TRIGGER');
  IF v_extra IS NOT NULL THEN
    RAISE EXCEPTION 'app / kiosk / portal が TRUNCATE / REFERENCES / TRIGGER を持っている: %', v_extra;
  END IF;

  -- ── app: 追記だけの表を直せない・消せない ─────────────────────────────
  FOREACH t IN ARRAY v_app_append_only LOOP
    IF has_table_privilege('app', 'app.' || t, 'UPDATE')
       OR has_table_privilege('app', 'app.' || t, 'DELETE') THEN
      RAISE EXCEPTION 'app が追記だけの表 % を UPDATE / DELETE できる', t;
    END IF;
    IF NOT has_table_privilege('app', 'app.' || t, 'INSERT') THEN
      RAISE EXCEPTION 'app が % に INSERT できない', t;
    END IF;
  END LOOP;
  IF has_table_privilege('app', 'app.kiosk_unlock_pins', 'INSERT, UPDATE, DELETE') THEN
    RAISE EXCEPTION 'app が kiosk_unlock_pins を書ける（書くのは pg_cron だけ）';
  END IF;
  IF NOT has_table_privilege('app', 'public._prisma_migrations', 'SELECT') THEN
    RAISE EXCEPTION 'app が _prisma_migrations を読めない（/api/health が 503 になる）';
  END IF;

  -- ── kiosk: 書ける表が一覧のとおりで、それ以外に無い ───────────────────
  SELECT string_agg(x.entry, ', ' ORDER BY x.entry)
    INTO v_extra
    FROM (
      SELECT g.table_name || ':' || g.privilege_type AS entry
        FROM information_schema.role_table_grants g
       WHERE g.table_schema = 'app' AND g.grantee = 'kiosk'
         AND g.privilege_type IN ('INSERT', 'UPDATE', 'DELETE')
    ) x
   WHERE x.entry <> ALL (v_kiosk_writes);
  IF v_extra IS NOT NULL THEN
    RAISE EXCEPTION 'kiosk が一覧に無い書き込み権限を持っている: %', v_extra;
  END IF;

  SELECT string_agg(w, ', ')
    INTO v_extra
    FROM unnest(v_kiosk_writes) AS w
   WHERE NOT has_table_privilege('kiosk', 'app.' || split_part(w, ':', 1), split_part(w, ':', 2));
  IF v_extra IS NOT NULL THEN
    RAISE EXCEPTION 'kiosk に一覧の書き込み権限が無い: %', v_extra;
  END IF;

  -- 列単位の書き込みは users の表示設定と、採番の行ロック用の 1 列だけ。
  SELECT string_agg(c.table_name || '.' || c.column_name || ':' || c.privilege_type, ', ')
    INTO v_extra
    FROM information_schema.column_privileges c
    JOIN pg_namespace n ON n.nspname = c.table_schema
    JOIN pg_class cls ON cls.relnamespace = n.oid AND cls.relname = c.table_name
   WHERE c.table_schema = 'app' AND c.grantee = 'kiosk'
     AND c.privilege_type IN ('INSERT', 'UPDATE')
     AND NOT has_table_privilege('kiosk', cls.oid, c.privilege_type)
     AND NOT (c.table_name = 'users' AND c.privilege_type = 'UPDATE'
              AND c.column_name IN ('locale', 'text_scale', 'updated_at'))
     -- 採番の FOR SHARE のための 1 列（grants.sql）
     AND NOT (c.table_name = 'own_companies' AND c.privilege_type = 'UPDATE'
              AND c.column_name = 'updated_at');
  IF v_extra IS NOT NULL THEN
    RAISE EXCEPTION 'kiosk が一覧に無い列を書ける: %', v_extra;
  END IF;

  -- ── kiosk: 読ませない表・列 ───────────────────────────────────────────
  FOREACH t IN ARRAY v_kiosk_hidden LOOP
    IF has_any_column_privilege('kiosk', 'app.' || t, 'SELECT') THEN
      RAISE EXCEPTION 'kiosk が % を読める', t;
    END IF;
  END LOOP;
  IF has_column_privilege('kiosk', 'app.users', 'password_hash', 'SELECT') THEN
    RAISE EXCEPTION 'kiosk が users.password_hash を読める';
  END IF;
  IF has_table_privilege('kiosk', 'app.login_attempts', 'SELECT') THEN
    RAISE EXCEPTION 'kiosk が login_attempts を読める（書くだけのはず）';
  END IF;
  -- users に列を足したのに grants.sql の列の一覧へ足していない（共有端末は
  -- その列を読めず、列を選ぶ問い合わせだけが本番で落ちる）。
  SELECT string_agg(a.attname, ', ')
    INTO v_extra
    FROM pg_attribute a
   WHERE a.attrelid = 'app.users'::regclass AND a.attnum > 0 AND NOT a.attisdropped
     AND a.attname <> 'password_hash'
     AND NOT has_column_privilege('kiosk', 'app.users', a.attname, 'SELECT');
  IF v_extra IS NOT NULL THEN
    RAISE EXCEPTION 'kiosk が users の列を読めない（grants.sql の列の一覧に足す）: %', v_extra;
  END IF;

  -- ── portal: まだ何も持たない（権限は社外向けアプリと一緒に入れる）──────
  SELECT string_agg(DISTINCT g.table_name, ', ')
    INTO v_extra
    FROM information_schema.role_table_grants g
   WHERE g.grantee = 'portal' AND g.table_schema NOT IN ('pg_catalog', 'information_schema');
  IF v_extra IS NOT NULL THEN
    RAISE EXCEPTION 'portal が表の権限を持っている: %', v_extra;
  END IF;
  FOR r IN
    SELECT c.oid, c.relname FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
     WHERE n.nspname = 'app' AND c.relkind = 'r'
  LOOP
    IF has_any_column_privilege('portal', r.oid, 'SELECT, INSERT, UPDATE') THEN
      RAISE EXCEPTION 'portal が % の列の権限を持っている', r.relname;
    END IF;
  END LOOP;
END
$$;

ROLLBACK;
