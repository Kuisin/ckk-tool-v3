-- 社外アクセス（書類リンク）の有効期限の変更と削除を、承認を通して行う
-- （_specs/feature/06-document-dispatch.md §4）。
--
-- 申請 1 件 = 1 行（work_order_flow_changes / design_program_changes と同じ形）。
-- 承認設定（CA11）の新しい書類種別 portal_link_changes に段が無ければ申請と同時に
-- 当てる。**削除は申請の時点でリンクを止める**（suspended_at）— 誤送信のときに
-- 承認を待たずに止められるように。承認で削除が確定（revoked_at）、差し戻し・
-- 取り下げで再開する。アクセス記録は消さない。

ALTER TABLE "app"."portal_document_links" ADD COLUMN "suspended_at" TIMESTAMPTZ(6);

CREATE TABLE "app"."portal_link_changes" (
    "id"                  UUID NOT NULL DEFAULT gen_random_uuid(),
    "link_id"             UUID NOT NULL,
    "kind"                VARCHAR(8) NOT NULL,
    "previous_expires_at" TIMESTAMPTZ(6) NOT NULL,
    "new_expires_at"      TIMESTAMPTZ(6),
    "reason"              TEXT NOT NULL,
    "status"              VARCHAR(12) NOT NULL DEFAULT 'PENDING',
    "error"               TEXT,
    "requested_by"        UUID,
    "requested_at"        TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "resolved_by"         UUID,
    "resolved_at"         TIMESTAMPTZ(6),
    "applied_at"          TIMESTAMPTZ(6),

    CONSTRAINT "portal_link_changes_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "portal_link_changes_kind_check"
      CHECK ("kind" IN ('EXTEND', 'SHORTEN', 'DELETE')),
    CONSTRAINT "portal_link_changes_status_check"
      CHECK ("status" IN ('PENDING', 'APPLIED', 'REJECTED', 'CANCELLED', 'FAILED')),
    -- 延長・短縮は新しい期限を持ち、削除は持たない。
    CONSTRAINT "portal_link_changes_new_expiry_check"
      CHECK (("kind" = 'DELETE') = ("new_expires_at" IS NULL)),
    -- 理由の無い変更を作らない。
    CONSTRAINT "portal_link_changes_reason_check" CHECK (btrim("reason") <> '')
);

CREATE INDEX "portal_link_changes_link_id_idx" ON "app"."portal_link_changes" ("link_id");

ALTER TABLE "app"."portal_link_changes"
  ADD CONSTRAINT "portal_link_changes_link_id_fkey" FOREIGN KEY ("link_id")
  REFERENCES "app"."portal_document_links"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "app"."portal_link_changes"
  ADD CONSTRAINT "portal_link_changes_requested_by_fkey" FOREIGN KEY ("requested_by")
  REFERENCES "app"."users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "app"."portal_link_changes"
  ADD CONSTRAINT "portal_link_changes_resolved_by_fkey" FOREIGN KEY ("resolved_by")
  REFERENCES "app"."users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- 進行中の申請はリンクごとに 1 件だけ。
CREATE UNIQUE INDEX "portal_link_changes_one_pending"
  ON "app"."portal_link_changes" ("link_id") WHERE ("status" = 'PENDING');

-- 承認依頼（approval_requests）は申請の uuid を多態参照で指す — 申請行が
-- 消えたら承認依頼も消す（工程フロー変更・加工プログラムの変更と同じ）。
CREATE TRIGGER purge_children_after_delete AFTER DELETE ON "app"."portal_link_changes"
  FOR EACH ROW EXECUTE FUNCTION "app".purge_document_children('portal_link_changes', 'col', 'id');

-- ─── 承認フローの対象に「社外アクセスの変更」を足す ──────────────────────
-- allow-destructive: CHECK を落として値を 1 つ足して張り直すだけ。旧アプリは新しい値を書かないので、張り直した後も旧アプリの書き込みはすべて通る（加工プログラムの変更・指示書の打ち切りと同じ手順）。
ALTER TABLE "app"."approval_flows" DROP CONSTRAINT IF EXISTS "approval_flows_target_type_check";
ALTER TABLE "app"."approval_flows" ADD CONSTRAINT "approval_flows_target_type_check"
  CHECK (target_type = ANY (ARRAY[
    'work_orders'::text,
    'order_acceptances'::text,
    'material_purchase_orders'::text,
    'purchase_requests'::text,
    'work_order_flow_changes'::text,
    'order_acceptance_cancel_requests'::text,
    'form_responses'::text,
    'internal_pages'::text,
    'design_requests'::text,
    'delivery_orders'::text,
    'stock_takes'::text,
    'invoices'::text,
    'invoice_payments'::text,
    'design_versions'::text,
    'price_list_entries'::text,
    'work_order_aborts'::text,
    'design_program_changes'::text,
    'portal_link_changes'::text
  ]));
