-- 社外アクセス（書類リンク）の有効期限の既定（_specs/feature/06-document-dispatch.md §1）。
--
-- これまで既定は 30 日の定数で、見積書メールだけが「有効期限の日の終わり」を
-- 使っていた。全体 → 書類種別 → 書類種別 × 取引先 の 3 段で持てるようにする。
-- 解決の唯一の定義は nextjs-web の lib/portal-link-term-core.ts。
CREATE TABLE "app"."portal_link_terms" (
    "id"            SERIAL NOT NULL,
    "resource_type" VARCHAR(32),
    "bp_id"         UUID,
    "days"          INTEGER NOT NULL,
    "updated_by"    UUID,
    "created_at"    TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at"    TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "portal_link_terms_pkey" PRIMARY KEY ("id")
);

-- 1 つの組に 1 行。全体の行（両方 null）も 1 行だけ — NULLS NOT DISTINCT。
CREATE UNIQUE INDEX "portal_link_terms_scope_key"
  ON "app"."portal_link_terms" ("resource_type", "bp_id")
  NULLS NOT DISTINCT;

CREATE INDEX "portal_link_terms_bp_id_idx" ON "app"."portal_link_terms" ("bp_id");

-- 上限はリンクそのものと同じ 180 日（PORTAL_LINK_MAX_TTL_MS）。
ALTER TABLE "app"."portal_link_terms"
  ADD CONSTRAINT "portal_link_terms_days_check" CHECK ("days" BETWEEN 1 AND 180);

-- 書類種別はポータルで社外へ出す 4 種（PORTAL_DOCUMENT_TYPES）だけ。
ALTER TABLE "app"."portal_link_terms"
  ADD CONSTRAINT "portal_link_terms_resource_type_check"
  CHECK ("resource_type" IS NULL OR "resource_type" IN
    ('quotes', 'order_acceptances', 'delivery_notes', 'invoices'));

-- 取引先だけ（書類種別なし）の既定は持たない — 要るのは「書類」と「書類 × 取引先」。
ALTER TABLE "app"."portal_link_terms"
  ADD CONSTRAINT "portal_link_terms_bp_needs_type"
  CHECK ("bp_id" IS NULL OR "resource_type" IS NOT NULL);

ALTER TABLE "app"."portal_link_terms"
  ADD CONSTRAINT "portal_link_terms_bp_id_fkey" FOREIGN KEY ("bp_id")
  REFERENCES "app"."business_partners"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "app"."portal_link_terms"
  ADD CONSTRAINT "portal_link_terms_updated_by_fkey" FOREIGN KEY ("updated_by")
  REFERENCES "app"."users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- 全体の既定 = 従来の定数（PORTAL_LINK_DEFAULT_TTL_MS = 30 日）。動作は変わらない。
INSERT INTO "app"."portal_link_terms" ("resource_type", "bp_id", "days", "updated_at")
VALUES (NULL, NULL, 30, CURRENT_TIMESTAMP);
