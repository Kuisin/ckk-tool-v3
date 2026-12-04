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
    'portal_link_terms', 'bp_document_dispatch_settings', 'document_dispatches',
    'document_mail_deliveries', 'portal_link_changes', 'portal_display_settings',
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
  -- 社外向けポータルの許可リスト（表の権限）。grants.sql の portal の節と同じ。
  v_portal_tables text[] := ARRAY[
    'app.portal_accounts:SELECT', 'app.portal_grants:SELECT',
    'app.portal_sessions:SELECT', 'app.portal_sessions:INSERT', 'app.portal_sessions:UPDATE',
    'app.portal_login_challenges:SELECT', 'app.portal_login_challenges:INSERT',
    'app.portal_login_challenges:UPDATE', 'app.portal_login_challenges:DELETE',
    'app.portal_rate_limits:SELECT', 'app.portal_rate_limits:INSERT',
    'app.portal_rate_limits:UPDATE', 'app.portal_rate_limits:DELETE',
    'app.portal_backup_codes:SELECT', 'app.portal_document_links:SELECT',
    'app.portal_access_logs:INSERT', 'app.login_attempts:INSERT',
    'app.business_partners:SELECT', 'app.quotes:SELECT', 'app.quote_items:SELECT',
    'app.order_acceptances:SELECT', 'app.order_lines:SELECT',
    'app.delivery_orders:SELECT', 'app.delivery_order_items:SELECT',
    'app.delivery_notes:SELECT', 'app.delivery_note_items:SELECT',
    'app.invoices:SELECT', 'app.invoice_items:SELECT',
    'app.items:SELECT', 'app.forms:SELECT', 'app.form_responses:SELECT', 'app.files:SELECT',
    'public._prisma_migrations:SELECT'
  ];
  -- 同じく列単位の権限。
  v_portal_columns text[] := ARRAY[
    'portal_accounts.last_login_at:UPDATE', 'portal_accounts.updated_at:UPDATE',
    'portal_backup_codes.used_at:UPDATE', 'portal_backup_codes.used_ip:UPDATE',
    'portal_document_links.use_count:UPDATE', 'portal_document_links.last_used_at:UPDATE',
    'document_mail_deliveries.id:SELECT', 'document_mail_deliveries.resource_type:SELECT',
    'document_mail_deliveries.resource_id:SELECT', 'document_mail_deliveries.link_id:SELECT',
    'document_mail_deliveries.open_token_hash:SELECT', 'document_mail_deliveries.sent_at:SELECT',
    'document_mail_deliveries.last_opened_at:SELECT', 'document_mail_deliveries.open_count:SELECT',
    'document_mail_deliveries.open_count:UPDATE', 'document_mail_deliveries.last_opened_at:UPDATE',
    'portal_display_settings.id:SELECT',
    'portal_display_settings.resource_type:SELECT', 'portal_display_settings.bp_id:SELECT',
    'portal_display_settings.show_status:SELECT', 'portal_display_settings.number_display:SELECT',
    'portal_access_logs.id:SELECT', 'login_attempts.id:SELECT',
    'own_companies.id:SELECT', 'own_companies.name:SELECT',
    'own_companies.is_default:SELECT', 'own_companies.is_active:SELECT',
    'bp_customer_attrs.bp_id:SELECT', 'bp_customer_attrs.tax_type:SELECT',
    'bp_customer_attrs.tax_category_id:SELECT', 'bp_customer_attrs.billing_bp_id:SELECT'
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

  -- ── portal: 許可リストのとおりで、それ以外に無い ────────────────────────
  SELECT string_agg(x.entry, ', ' ORDER BY x.entry)
    INTO v_extra
    FROM (
      SELECT g.table_schema || '.' || g.table_name || ':' || g.privilege_type AS entry
        FROM information_schema.role_table_grants g
       WHERE g.grantee = 'portal'
         AND g.table_schema NOT IN ('pg_catalog', 'information_schema')
    ) x
   WHERE x.entry <> ALL (v_portal_tables);
  IF v_extra IS NOT NULL THEN
    RAISE EXCEPTION 'portal が一覧に無い表の権限を持っている: %', v_extra;
  END IF;

  SELECT string_agg(w, ', ')
    INTO v_extra
    FROM unnest(v_portal_tables) AS w
   WHERE NOT has_table_privilege('portal', split_part(w, ':', 1), split_part(w, ':', 2));
  IF v_extra IS NOT NULL THEN
    RAISE EXCEPTION 'portal に一覧の権限が無い: %', v_extra;
  END IF;

  -- 列単位（表の権限でまかなわれている列は数えない）
  SELECT string_agg(x.entry, ', ' ORDER BY x.entry)
    INTO v_extra
    FROM (
      SELECT c.table_name || '.' || c.column_name || ':' || c.privilege_type AS entry
        FROM information_schema.column_privileges c
        JOIN pg_namespace n ON n.nspname = c.table_schema
        JOIN pg_class cls ON cls.relnamespace = n.oid AND cls.relname = c.table_name
       WHERE c.table_schema = 'app' AND c.grantee = 'portal'
         AND NOT has_table_privilege('portal', cls.oid, c.privilege_type)
    ) x
   WHERE x.entry <> ALL (v_portal_columns);
  IF v_extra IS NOT NULL THEN
    RAISE EXCEPTION 'portal が一覧に無い列の権限を持っている: %', v_extra;
  END IF;

  SELECT string_agg(w, ', ')
    INTO v_extra
    FROM unnest(v_portal_columns) AS w
   WHERE NOT has_column_privilege('portal', 'app.' || split_part(split_part(w, ':', 1), '.', 1),
                                  split_part(split_part(w, ':', 1), '.', 2), split_part(w, ':', 2));
  IF v_extra IS NOT NULL THEN
    RAISE EXCEPTION 'portal に一覧の列の権限が無い: %', v_extra;
  END IF;

  -- 念のための名指し: 社員・設定・監査には届かない。
  FOREACH t IN ARRAY ARRAY['users', 'system_settings', 'audit_logs', 'user_role_relation',
                           'api_client_tokens', 'kiosk_cards', 'estimates', 'item_inventory'] LOOP
    IF has_any_column_privilege('portal', 'app.' || t, 'SELECT, INSERT, UPDATE') THEN
      RAISE EXCEPTION 'portal が % に届く', t;
    END IF;
  END LOOP;
END
$$;

ROLLBACK;
