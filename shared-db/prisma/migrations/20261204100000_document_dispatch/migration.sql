-- 書類の送付方法（取引先 × 書類種別）と、書類ごとの送付の記録
-- （_specs/feature/06-document-dispatch.md §2）。
--
-- bp_customer_attrs.invoice_method（単一値・表示のみ）を置き換える。旧列は
-- **まだ落とさない** — db-migrate は旧コンテナが動いている横で走るので、旧版が
-- 書く列を消すと動いているアプリが落ちる。この版が dev・main の両方に出てから
-- 別の migration で落とす。

CREATE TYPE "app"."DOCUMENT_EMAIL_MODE" AS ENUM ('OPTIONAL', 'REQUIRED', 'REQUIRED_ON_ISSUE');

CREATE TABLE "app"."bp_document_dispatch_settings" (
    "bp_id"              UUID NOT NULL,
    "resource_type"      VARCHAR(32) NOT NULL,
    "methods"            "app"."INVOICE_METHOD"[] NOT NULL,
    "email_mode"         "app"."DOCUMENT_EMAIL_MODE",
    "email_to"           TEXT[] NOT NULL DEFAULT '{}',
    "email_cc"           TEXT[] NOT NULL DEFAULT '{}',
    "mail_open_tracking" BOOLEAN NOT NULL DEFAULT true,
    "updated_by"         UUID,
    "created_at"         TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at"         TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "bp_document_dispatch_settings_pkey" PRIMARY KEY ("bp_id", "resource_type")
);

ALTER TABLE "app"."bp_document_dispatch_settings"
  ADD CONSTRAINT "bp_document_dispatch_settings_resource_type_check"
  CHECK ("resource_type" IN ('quotes', 'order_acceptances', 'delivery_notes', 'invoices'));

-- 方法は 1 つ以上。「送らない」は EMAIL を選ばないことで表す。
ALTER TABLE "app"."bp_document_dispatch_settings"
  ADD CONSTRAINT "bp_document_dispatch_settings_methods_check"
  CHECK (cardinality("methods") >= 1);

-- メールのモードは EMAIL を選んだときだけ（ちょうどそのときに）入る。
ALTER TABLE "app"."bp_document_dispatch_settings"
  ADD CONSTRAINT "bp_document_dispatch_settings_email_mode_check"
  CHECK (('EMAIL' = ANY ("methods")) = ("email_mode" IS NOT NULL));

-- 強制の 2 モードは推測した宛先へ送らない — 書類専用の宛先が要る。
ALTER TABLE "app"."bp_document_dispatch_settings"
  ADD CONSTRAINT "bp_document_dispatch_settings_forced_to_check"
  CHECK ("email_mode" IS NULL OR "email_mode" = 'OPTIONAL' OR cardinality("email_to") >= 1);

ALTER TABLE "app"."bp_document_dispatch_settings"
  ADD CONSTRAINT "bp_document_dispatch_settings_bp_id_fkey" FOREIGN KEY ("bp_id")
  REFERENCES "app"."business_partners"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "app"."bp_document_dispatch_settings"
  ADD CONSTRAINT "bp_document_dispatch_settings_updated_by_fkey" FOREIGN KEY ("updated_by")
  REFERENCES "app"."users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- 1 行 = 書類 × 方法の「済んだ」記録。書類は多態参照（resource_id =
-- `<法人コード>/<番号>`）なので FK は張らず、書類の削除は purge_document_children
-- が掃除する。
CREATE TABLE "app"."document_dispatches" (
    "id"            UUID NOT NULL DEFAULT gen_random_uuid(),
    "resource_type" VARCHAR(32) NOT NULL,
    "resource_id"   TEXT NOT NULL,
    "method"        "app"."INVOICE_METHOD" NOT NULL,
    "done_at"       TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "done_by"       UUID,
    "note"          TEXT,

    CONSTRAINT "document_dispatches_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "document_dispatches_resource_method_key"
  ON "app"."document_dispatches" ("resource_type", "resource_id", "method");

ALTER TABLE "app"."document_dispatches"
  ADD CONSTRAINT "document_dispatches_resource_type_check"
  CHECK ("resource_type" IN ('quotes', 'order_acceptances', 'delivery_notes', 'invoices'));

ALTER TABLE "app"."document_dispatches"
  ADD CONSTRAINT "document_dispatches_done_by_fkey" FOREIGN KEY ("done_by")
  REFERENCES "app"."users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- 書類を消したら送付の記録も消す（承認依頼・メモ・添付と同じ仕組み）。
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

  RETURN OLD;
END;
$$;


-- 旧 invoice_method を請求書の送付方法へ写す。EMAIL は「任意」（チェックは
-- 既定オフ）なので、移行した時点で送られるメールは 1 通も増えない。
INSERT INTO "app"."bp_document_dispatch_settings"
  ("bp_id", "resource_type", "methods", "email_mode", "updated_at")
SELECT ca."bp_id", 'invoices', ARRAY[ca."invoice_method"],
       CASE WHEN ca."invoice_method" = 'EMAIL' THEN 'OPTIONAL'::"app"."DOCUMENT_EMAIL_MODE" END,
       CURRENT_TIMESTAMP
  FROM "app"."bp_customer_attrs" ca
ON CONFLICT DO NOTHING;
