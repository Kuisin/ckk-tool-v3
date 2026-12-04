-- 書類メールの送付状況（_specs/feature/06-document-dispatch.md §3）。
--
-- 1 通 = 1 行（document_mail_deliveries）。開封の目安（1×1 の画像）は送付ごとの
-- ランダムなトークンで引く — DB はハッシュだけ。社外の閲覧・確認コード・期限切れの
-- 試行は既存の portal_access_logs に action を足して残す（action は VARCHAR(16) の
-- まま。値の集合は nextjs-web の lib/portal-access-log.ts）。

CREATE TABLE "app"."document_mail_deliveries" (
    "id"               UUID NOT NULL DEFAULT gen_random_uuid(),
    "resource_type"    VARCHAR(32) NOT NULL,
    "resource_id"      TEXT NOT NULL,
    "link_id"          UUID,
    -- 宛先は生のまま残さない: 表示用のマスクと、相関用の HMAC（login_attempts と同じ。
    -- LOGIN_ATTEMPT_PEPPER が無い環境では null — 平文のハッシュには落とさない）
    "recipient_masked" VARCHAR(254) NOT NULL,
    "recipient_ref"    CHAR(64),
    "is_cc"            BOOLEAN NOT NULL DEFAULT false,
    "status"           VARCHAR(8) NOT NULL,
    "failure_reason"   VARCHAR(32),
    -- sha256(開封の目安のトークン)。開封の目安を切っている取引先では null
    "open_token_hash"  CHAR(64),
    "open_count"       INTEGER NOT NULL DEFAULT 0,
    "last_opened_at"   TIMESTAMPTZ(6),
    "sent_by"          UUID,
    "sent_at"          TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "document_mail_deliveries_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "document_mail_deliveries_open_token_hash_key"
  ON "app"."document_mail_deliveries" ("open_token_hash");
CREATE INDEX "document_mail_deliveries_resource_idx"
  ON "app"."document_mail_deliveries" ("resource_type", "resource_id");
CREATE INDEX "document_mail_deliveries_sent_at_idx"
  ON "app"."document_mail_deliveries" ("sent_at");

ALTER TABLE "app"."document_mail_deliveries"
  ADD CONSTRAINT "document_mail_deliveries_status_check"
  CHECK ("status" IN ('SENT', 'FAILED'));

ALTER TABLE "app"."document_mail_deliveries"
  ADD CONSTRAINT "document_mail_deliveries_resource_type_check"
  CHECK ("resource_type" IN ('quotes', 'order_acceptances', 'delivery_notes', 'invoices'));

ALTER TABLE "app"."document_mail_deliveries"
  ADD CONSTRAINT "document_mail_deliveries_link_id_fkey" FOREIGN KEY ("link_id")
  REFERENCES "app"."portal_document_links"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "app"."document_mail_deliveries"
  ADD CONSTRAINT "document_mail_deliveries_sent_by_fkey" FOREIGN KEY ("sent_by")
  REFERENCES "app"."users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- 開封の目安はリンクのセッションを持たないので、どの送付かを行に持たせる。
ALTER TABLE "app"."portal_access_logs" ADD COLUMN "delivery_id" UUID;
CREATE INDEX "portal_access_logs_delivery_id_idx" ON "app"."portal_access_logs" ("delivery_id");
ALTER TABLE "app"."portal_access_logs"
  ADD CONSTRAINT "portal_access_logs_delivery_id_fkey" FOREIGN KEY ("delivery_id")
  REFERENCES "app"."document_mail_deliveries"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- 書類を消したらメールの記録も消す。
CREATE OR REPLACE FUNCTION "app"."purge_document_children"()
RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  v_owner_type text  := TG_ARGV[0];
  v_mode       text  := TG_ARGV[1];
  v_arg        text  := TG_ARGV[2];
  v_row        jsonb := to_jsonb(OLD);
  v_owner_id   text;
  v_code       text;
BEGIN
  IF v_mode = 'line' THEN
    v_owner_id := v_row ->> 'line_ref';  -- 未確定の明細は公開番号を持たない
  ELSIF "app"."doc_ref_table"(v_owner_type) IS NOT NULL AND (v_row ->> 'doc_ref') IS NOT NULL THEN
    v_owner_id := v_row ->> 'doc_ref';
  ELSIF v_mode = 'col' THEN
    v_owner_id := v_row ->> v_arg;
    -- フォーム回答・社内文書: `<法人コード>/<番号>`
    IF v_owner_id IS NOT NULL AND "app"."doc_ref_table"(v_owner_type) IS NOT NULL
       AND "app"."is_doc_number"(v_owner_id) AND v_row ? 'own_company_id' THEN
      SELECT c."code" INTO v_code FROM "app"."own_companies" c
       WHERE c."id" = (v_row ->> 'own_company_id')::int;
      IF v_code IS NOT NULL THEN
        v_owner_id := v_code || '/' || v_owner_id;
      END IF;
    END IF;
  END IF;

  IF v_owner_id IS NULL THEN
    RETURN OLD;
  END IF;

  DELETE FROM app.approval_requests
   WHERE target_type = v_owner_type AND target_id = v_owner_id;

  DELETE FROM app.document_memos
   WHERE owner_type = v_owner_type AND owner_id = v_owner_id;

  -- memo_id は ON DELETE SET NULL なので、上の削除では消えない
  DELETE FROM app.document_memo_revisions
   WHERE owner_type = v_owner_type AND owner_id = v_owner_id;

  DELETE FROM app.document_attachments
   WHERE owner_type = v_owner_type AND owner_id = v_owner_id;

  -- 送付の記録（20261204100000_document_dispatch）
  DELETE FROM app.document_dispatches
   WHERE resource_type = v_owner_type AND resource_id = v_owner_id;

  -- メール 1 通ごとの記録（20261204110000_document_mail_tracking）
  DELETE FROM app.document_mail_deliveries
   WHERE resource_type = v_owner_type AND resource_id = v_owner_id;

  RETURN OLD;
END;
$$;

