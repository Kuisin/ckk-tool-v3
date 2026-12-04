-- 取引先ポータルでの書類の見せ方（_specs/feature/06-document-dispatch.md §6）。
--
-- 2 つを決める:
--   show_status    … 書類の状態（発行済 / 送付済 / 支払済 …）を取引先に見せるか
--   number_display … 番号を社内の書類番号で出すか、取引先の注文書番号で出すか
--
-- 段は有効期限の既定（portal_link_terms）と同じ 全体 → 書類種別 → 書類種別 × 取引先。
-- **列ごとに独立して上の段へ落ちる**（null = この段では決めない）。解決の唯一の
-- 定義は nextjs-web の lib/portal-display-core.ts。
CREATE TABLE "app"."portal_display_settings" (
    "id"             SERIAL NOT NULL,
    "resource_type"  VARCHAR(32),
    "bp_id"          UUID,
    "show_status"    BOOLEAN,
    "number_display" VARCHAR(16),
    "updated_by"     UUID,
    "created_at"     TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at"     TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "portal_display_settings_pkey" PRIMARY KEY ("id")
);

-- 1 つの組に 1 行。全体の行（両方 null）も 1 行だけ — NULLS NOT DISTINCT。
CREATE UNIQUE INDEX "portal_display_settings_scope_key"
  ON "app"."portal_display_settings" ("resource_type", "bp_id")
  NULLS NOT DISTINCT;

CREATE INDEX "portal_display_settings_bp_id_idx"
  ON "app"."portal_display_settings" ("bp_id");

ALTER TABLE "app"."portal_display_settings"
  ADD CONSTRAINT "portal_display_settings_resource_type_check"
  CHECK ("resource_type" IS NULL OR "resource_type" IN
    ('quotes', 'order_acceptances', 'delivery_notes', 'invoices'));

-- 取引先だけ（書類種別なし）の段は持たない — 有効期限の既定と同じ形。
ALTER TABLE "app"."portal_display_settings"
  ADD CONSTRAINT "portal_display_settings_bp_needs_type"
  CHECK ("bp_id" IS NULL OR "resource_type" IS NOT NULL);

ALTER TABLE "app"."portal_display_settings"
  ADD CONSTRAINT "portal_display_settings_number_display_check"
  CHECK ("number_display" IS NULL OR "number_display" IN
    ('INTERNAL', 'CUSTOMER_REF', 'BOTH'));

ALTER TABLE "app"."portal_display_settings"
  ADD CONSTRAINT "portal_display_settings_bp_id_fkey" FOREIGN KEY ("bp_id")
  REFERENCES "app"."business_partners"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "app"."portal_display_settings"
  ADD CONSTRAINT "portal_display_settings_updated_by_fkey" FOREIGN KEY ("updated_by")
  REFERENCES "app"."users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- 全体の既定 = 従来の見え方（状態は出さない・社内の書類番号）。動作は変わらない。
INSERT INTO "app"."portal_display_settings"
  ("resource_type", "bp_id", "show_status", "number_display", "updated_at")
VALUES (NULL, NULL, false, 'INTERNAL', CURRENT_TIMESTAMP);
