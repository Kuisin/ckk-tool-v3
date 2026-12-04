-- analytics スキーマ — Metabase / AI(MCP) 用の名前解決済みレポート用ビュー層。
--
-- 生の 108 テーブルは ID 列だらけで、関連レコードの「名前」（顧客・営業担当・
-- 製品名など）が多段 FK の先にあって BI から読めない（特に
-- order_lines → order_acceptances → sales_rep は複合キーで Metabase から辿れない）。
-- ここで各業務エンティティを 1 ビューに平坦化し、FK を名前へ解決して公開する。
-- Metabase db 5「CKK 業務」と MCP はこの analytics.v_* を参照する。
--
-- 規約:
--   * すべて WITH (security_invoker = true)。ビューは「問い合わせたロール」の権限で
--     実行されるので、grants.sql の metabase_ro マスキング（password_hash 等の列/表
--     REVOKE）がビュー越しでも効く。定義者権限ビューだとマスキングを素通ししてしまう。
--     ⇒ ビューは安全な列だけを SELECT し、マスク対象列・表は参照しない。
--   * マスタ参照は必ず LEFT JOIN（顧客・製品・営業担当・需要家は IMPORT/DRAFT 段階で
--     NULL になり得る。INNER だと作成途中の行が黙って消える）。
--   * 名前は文字列で公開: マスタは coalesce(x.name->>'ja', x.name->>'en')、
--     人は users.display_name（plain text）。マスタは name_ja / name_en も分けて出す。
--   * 書類番号は**DB が払い出した値をそのまま出す**（番号設計 PR-C,
--     20261126230000_document_numbering）: 各書類の doc_number
--     （PREFIX-FFFF-NNNNN。例 QOT-2026-00001 — 自社法人 × 会計年度の連番）、
--     注文明細は order_lines.line_number（ORD-FFFF-NNNNN-NN。枝番が付く前 =
--     未確定の明細は NULL なので、請書の番号 ORD-FFFF-NNNNN へ落とす）。
--     旧い番号の列（(year_month, seq) / po_number / request_number / 子の
--     (…_year_month, …_seq)）は後続の migration で落とす — **番号の導出にも結合にも
--     使わないこと**。親子は uuid（quote_id / acceptance_id / delivery_order_id …）で結ぶ。
--   * 番号つき書類のビューは fiscal_year（会計年度）/ seq（年度内連番 = doc_seq）/
--     company_code（発行した自社法人のコード。番号は法人ごとに 00001 から始まる
--     ので、**法人が 2 つ以上あると番号だけでは一意にならない** — 番号 + これで
--     一意）/ legacy_number（振り直し前の旧番号 PREFIX-YYYYMM-NNNNN。新しい行は
--     NULL）を持つ。明細のビュー（v_quote_items / v_order_lines / v_invoice_items …）
--     も親の company_code を末尾に持つ。出力列名 po_number / request_number は
--     互換のため据え置き（中身は doc_number）。
--   * 列名は英 snake_case（日本語表示は Metabase 側 metabase-business-ja.sql で付ける）。
--   * 冪等。列構成を変えるときは CREATE OR REPLACE では消せないので DROP VIEW してから。
--     書類番号を出すビューは毎回 DROP VIEW IF EXISTS … CASCADE → CREATE で作り直す
--     （CASCADE で落ちる依存ビュー v_order_lines_disp / v_invoices_disp も、この
--     ファイルの後ろで必ず作り直している）。全体を 1 トランザクションで包むので、
--     途中で落ちれば旧ビューがそのまま残り、作り直しの間にビューが消えて見える
--     こともない。権限は既定権限（grants.sql の ALTER DEFAULT PRIVILEGES）で付く。
--     権限は grants.sql（analytics ブロック）が付与する。
--
--   docker exec -i shared-db psql -U postgres -d ckk -v ON_ERROR_STOP=1 < analytics-views.sql

BEGIN;
-- DROP VIEW IF EXISTS / CASCADE の NOTICE でデプロイログを埋めない（この取引の間だけ）。
SET LOCAL client_min_messages = warning;

CREATE SCHEMA IF NOT EXISTS analytics;

-- 金額系ビューは通貨換算列を末尾に持つ:
--   currency（書類/製品の通貨。既定 JPY）
--   *_jpy = 金額 × 100 ÷ rate_per_100_jpy（rate_per_100_jpy = 100 円で買えるその通貨量。JPY = 100）
--   *_usd = 金額 × USD の rate_per_100_jpy ÷ 自通貨の rate_per_100_jpy
-- レートは app.currencies（手動更新の分析用換算）。原値の列はそのまま残す。

-- =====================================================================
-- 通貨 (Currency)
-- =====================================================================

DROP VIEW IF EXISTS analytics.v_currencies;  -- 列名変更(rate_per_100_jpy)のため作り直し
CREATE OR REPLACE VIEW analytics.v_currencies WITH (security_invoker = true) AS
SELECT
  c.code,
  c.name->>'ja' AS name_ja, c.name->>'en' AS name_en,
  c.rate_per_100_jpy, c.is_active, c.sort_order, c.updated_at
FROM app.currencies c;

-- =====================================================================
-- 販売 (Sales)
-- =====================================================================

DROP VIEW IF EXISTS analytics.v_estimates CASCADE;
CREATE OR REPLACE VIEW analytics.v_estimates WITH (security_invoker = true) AS
SELECT
  e.doc_number AS estimate_no,
  e.fiscal_year, e.doc_seq AS seq, e.name, e.tool_type, e.status,
  coalesce(cust.name->>'ja', cust.name->>'en')   AS customer_name,
  coalesce(prod.name->>'ja', prod.name->>'en')   AS product_name,
  coalesce(mt.name->>'ja',   mt.name->>'en')      AS material_type_name,
  su.display_name                                 AS sales_staff,
  cu.display_name                                 AS created_by_name,
  e.reference_unit_price, e.reference_date, e.registered_at,
  e.created_at, e.updated_at,
  -- 結果スナップショット（estimates.result）から。cost_total は計算基準の「原価」の
  -- 印（CP11）を付けた基準の和で、印を入れる前に保存した価格試算は NULL のまま
  -- （推測で埋めない）。列は末尾に足すこと — CREATE OR REPLACE は途中に挿せない。
  -- 原価試算（kind = COST）は見積単価・粗利を出さない（画面と同じ規則）。
  CASE WHEN e.kind = 'PRICE'
       THEN (e.result->'lots'->0->>'estimateUnitPrice')::numeric END AS estimate_unit_price,
  (e.result->'lots'->0->>'minimumPrice')::numeric      AS minimum_price,
  (e.result->>'costTotal')::numeric                     AS cost_total,
  CASE WHEN e.kind = 'PRICE'
       THEN (e.result->'lots'->0->>'estimateUnitPrice')::numeric
            - (e.result->>'costTotal')::numeric END     AS gross_margin,
  e.kind,
  oc.code AS company_code,
  e.legacy_number
FROM app.estimates e
LEFT JOIN app.own_companies oc       ON oc.id = e.own_company_id
LEFT JOIN app.business_partners cust ON cust.id = e.customer_bp_id
LEFT JOIN app.items prod             ON prod.id = e.item_id
LEFT JOIN app.material_types mt      ON mt.id = e.material_type_id
LEFT JOIN app.users su               ON su.id = e.sales_rep_id
LEFT JOIN app.users cu               ON cu.id = e.created_by;

-- 価格試算の計算基準ごとの値（縦持ち: 1 行 = 1 価格試算 × 1 基準）。基準は CP11 で
-- 管理者が増減するので列にはできない。名前・役割・原価の印は**計算した時点**の
-- もので、あとで基準を直しても保存済みの行は動かない。見積単価（final）は含まない
-- — それは v_estimates.estimate_unit_price。印を入れる前に保存した価格試算は
-- result に items を持たないので、このビューに行が出ない。
DROP VIEW IF EXISTS analytics.v_estimate_cost_items CASCADE;
CREATE OR REPLACE VIEW analytics.v_estimate_cost_items WITH (security_invoker = true) AS
SELECT
  e.doc_number AS estimate_no,
  e.fiscal_year, e.tool_type, e.status,
  it.ord::int                    AS item_order,
  it.item->>'id'                 AS criterion_id,
  it.item->>'name'               AS criterion_name,
  it.item->>'role'               AS criterion_role,
  (it.item->>'isCost')::boolean  AS is_cost,
  (it.item->>'value')::numeric   AS value,
  -- 「原価のみに含める」（売価＝小計に足していない）。印以前の行は false。
  coalesce((it.item->>'costOnly')::boolean, false) AS cost_only,
  -- 親の書類を発行した自社法人（番号は法人ごとなので、番号 + これで一意）
  (SELECT oc.code FROM app.own_companies oc WHERE oc.id = e.own_company_id) AS company_code
FROM app.estimates e
CROSS JOIN LATERAL jsonb_array_elements(
  CASE WHEN jsonb_typeof(e.result->'items') = 'array' THEN e.result->'items' ELSE '[]'::jsonb END
) WITH ORDINALITY AS it(item, ord);

DROP VIEW IF EXISTS analytics.v_price_list_entries CASCADE;
CREATE OR REPLACE VIEW analytics.v_price_list_entries WITH (security_invoker = true) AS
SELECT
  pe.doc_number AS price_list_no,
  pe.fiscal_year, pe.doc_seq AS seq, pe.currency, pe.is_active,
  coalesce(cust.name->>'ja', cust.name->>'en') AS customer_name,
  coalesce(prod.name->>'ja', prod.name->>'en') AS product_name,
  su.display_name AS sales_staff,
  pe.created_at, pe.updated_at,
  oc.code AS company_code,
  pe.legacy_number
FROM app.price_list_entries pe
LEFT JOIN app.own_companies oc       ON oc.id = pe.own_company_id
LEFT JOIN app.business_partners cust ON cust.id = pe.customer_bp_id
LEFT JOIN app.items prod             ON prod.id = pe.item_id
LEFT JOIN app.users su               ON su.id = pe.sales_rep_id;

DROP VIEW IF EXISTS analytics.v_price_list_variants CASCADE;
CREATE OR REPLACE VIEW analytics.v_price_list_variants WITH (security_invoker = true) AS
SELECT
  v.id,
  pe.doc_number AS price_list_no,
  coalesce(cust.name->>'ja', cust.name->>'en') AS customer_name,
  coalesce(prod.name->>'ja', prod.name->>'en') AS product_name,
  v.order_type, v.base_unit_price, v.valid_from, v.valid_until,
  est.doc_number AS estimate_no,
  v.is_active, v.created_at, v.updated_at,
  pe.currency,
  round(v.base_unit_price * 100 / nullif(cur.rate_per_100_jpy, 0), 2)                   AS base_unit_price_jpy,
  round(v.base_unit_price * usd.rate_per_100_jpy / nullif(cur.rate_per_100_jpy, 0), 2) AS base_unit_price_usd,
  -- 親の書類を発行した自社法人（番号は法人ごとなので、番号 + これで一意）
  (SELECT oc.code FROM app.own_companies oc WHERE oc.id = pe.own_company_id) AS company_code
FROM app.price_list_variants v
JOIN app.price_list_entries pe ON pe.id = v.entry_id
LEFT JOIN app.estimates est          ON est.id = v.estimate_id
LEFT JOIN app.business_partners cust ON cust.id = pe.customer_bp_id
LEFT JOIN app.items prod             ON prod.id = pe.item_id
LEFT JOIN app.currencies cur         ON cur.code = pe.currency
LEFT JOIN app.currencies usd         ON usd.code = 'USD';

DROP VIEW IF EXISTS analytics.v_quotes CASCADE;
CREATE OR REPLACE VIEW analytics.v_quotes WITH (security_invoker = true) AS
SELECT
  q.doc_number AS quote_no,
  q.fiscal_year, q.doc_seq AS seq, q.status, q.valid_until,
  coalesce(cust.name->>'ja', cust.name->>'en')   AS customer_name,
  coalesce(branch.name->>'ja', branch.name->>'en') AS customer_branch_name,
  su.display_name AS sales_staff,
  cu.display_name AS created_by_name,
  q.created_at, q.updated_at,
  q.currency,
  oc.code AS company_code,
  q.legacy_number
FROM app.quotes q
LEFT JOIN app.own_companies oc         ON oc.id = q.own_company_id
LEFT JOIN app.business_partners cust   ON cust.id = q.customer_bp_id
LEFT JOIN app.business_partners branch ON branch.id = q.customer_branch_bp_id
LEFT JOIN app.users su ON su.id = q.sales_rep_id
LEFT JOIN app.users cu ON cu.id = q.created_by;

DROP VIEW IF EXISTS analytics.v_quote_items CASCADE;
CREATE OR REPLACE VIEW analytics.v_quote_items WITH (security_invoker = true) AS
SELECT
  qi.id,
  q.doc_number AS quote_no,
  coalesce(prod.name->>'ja', prod.name->>'en') AS product_name,
  qi.order_type, qi.quantity, qi.unit_price, qi.discount_amount, qi.amount,
  qi.delivery_date, qi.sort_order,
  q.currency,
  round(qi.unit_price * 100 / nullif(cur.rate_per_100_jpy, 0), 2)                   AS unit_price_jpy,
  round(qi.unit_price * usd.rate_per_100_jpy / nullif(cur.rate_per_100_jpy, 0), 2) AS unit_price_usd,
  round(qi.amount * 100 / nullif(cur.rate_per_100_jpy, 0), 2)                       AS amount_jpy,
  round(qi.amount * usd.rate_per_100_jpy / nullif(cur.rate_per_100_jpy, 0), 2)     AS amount_usd,
  -- 親の書類を発行した自社法人（番号は法人ごとなので、番号 + これで一意）
  (SELECT oc.code FROM app.own_companies oc WHERE oc.id = q.own_company_id) AS company_code
FROM app.quote_items qi
LEFT JOIN app.items prod ON prod.id = qi.item_id
LEFT JOIN app.quotes q ON q.id = qi.quote_id
LEFT JOIN app.currencies cur ON cur.code = q.currency
LEFT JOIN app.currencies usd ON usd.code = 'USD';

-- ship_to_name / assigned_plant_name は @deprecated（order_line_delivery,
-- 20261024090000）— 配送は明細ごとになったので、このヘッダ由来の 2 列は
-- このデプロイ以降アプリが書かなくなった時点の値のまま動かない。保存済みの
-- Metabase の質問が見ているので、列を落とすまでは残す。明細側の
-- 値は v_order_lines の ship_to_name / delivery_method / assigned_plant_name
-- を見ること。ヘッダ列は Phase 2（order_acceptances から DROP COLUMN する
-- migration）と同じコミットで、この 2 列ごとビューから外す。
DROP VIEW IF EXISTS analytics.v_order_acceptances CASCADE;
CREATE OR REPLACE VIEW analytics.v_order_acceptances WITH (security_invoker = true) AS
SELECT
  oa.doc_number AS order_no,
  oa.fiscal_year, oa.doc_seq AS seq, oa.status, oa.order_date, oa.customer_order_ref,
  coalesce(cust.name->>'ja', cust.name->>'en')     AS customer_name,
  coalesce(branch.name->>'ja', branch.name->>'en') AS customer_branch_name,
  coalesce(ship.name->>'ja', ship.name->>'en')     AS ship_to_name,
  su.display_name AS sales_staff,
  cu.display_name AS created_by_name,
  coalesce(pl.name->>'ja', pl.name->>'en')         AS assigned_plant_name,
  oa.created_at, oa.updated_at,
  oa.currency,
  q.doc_number AS quote_no,
  oc.code AS company_code,
  oa.legacy_number
FROM app.order_acceptances oa
LEFT JOIN app.own_companies oc         ON oc.id = oa.own_company_id
LEFT JOIN app.quotes q                 ON q.id = oa.quote_id
LEFT JOIN app.business_partners cust   ON cust.id = oa.customer_bp_id
LEFT JOIN app.business_partners branch ON branch.id = oa.customer_branch_bp_id
LEFT JOIN app.business_partners ship   ON ship.id = oa.ship_to_bp_id
LEFT JOIN app.users su ON su.id = oa.sales_rep_id
LEFT JOIN app.users cu ON cu.id = oa.created_by
LEFT JOIN app.plants pl ON pl.id = oa.assigned_plant_id;

-- 注文明細 — 報告された多段ケース（明細→請書ヘッダ→営業担当）。
-- ⚠️ 列は必ず末尾に足すこと（v_design_requests と同じ注意）。
DROP VIEW IF EXISTS analytics.v_order_lines CASCADE;
CREATE OR REPLACE VIEW analytics.v_order_lines WITH (security_invoker = true) AS
SELECT
  ol.id,
  coalesce(ol.line_number, oa.doc_number) AS order_line_no,
  ol.branch,
  oa.status AS acceptance_status, oa.order_date, oa.customer_order_ref,
  coalesce(cust.name->>'ja', cust.name->>'en') AS customer_name,
  su.display_name                              AS sales_staff,
  coalesce(prod.name->>'ja', prod.name->>'en') AS product_name,
  ol.product_text,
  coalesce(eu.name->>'ja', eu.name->>'en')     AS end_user_name,
  ol.order_type, ol.quantity, ol.unit_price, ol.amount, ol.delivery_date,
  ol.status, ol.lot_number, ol.is_locked,
  ol.created_at, ol.updated_at,
  oa.currency,
  round(ol.unit_price * 100 / nullif(cur.rate_per_100_jpy, 0), 2)                     AS unit_price_jpy,
  round(ol.unit_price * usd.rate_per_100_jpy / nullif(cur.rate_per_100_jpy, 0), 2)   AS unit_price_usd,
  round(ol.amount * 100 / nullif(cur.rate_per_100_jpy, 0), 2)                         AS amount_jpy,
  round(ol.amount * usd.rate_per_100_jpy / nullif(cur.rate_per_100_jpy, 0), 2)       AS amount_usd,
  oa.doc_number AS order_no,
  q.doc_number AS quote_no,
  -- 配送（§2/§8）— 20261024090000 で明細ごとに移した。ヘッダ側
  -- （v_order_acceptances.ship_to_name / assigned_plant_name）はこの時点の
  -- 値のまま動かなくなるので、以後はこちらを読むこと。
  coalesce(ship.name->>'ja', ship.name->>'en') AS ship_to_name,
  ol.delivery_method,
  coalesce(plt.name->>'ja', plt.name->>'en')   AS assigned_plant_name,
  -- 親の書類を発行した自社法人（番号は法人ごとなので、番号 + これで一意）
  (SELECT oc.code FROM app.own_companies oc WHERE oc.id = oa.own_company_id) AS company_code
FROM app.order_lines ol
JOIN app.order_acceptances oa ON oa.id = ol.acceptance_id
LEFT JOIN app.quotes q               ON q.id = oa.quote_id
LEFT JOIN app.business_partners cust ON cust.id = oa.customer_bp_id
LEFT JOIN app.users su               ON su.id = oa.sales_rep_id
LEFT JOIN app.items prod             ON prod.id = ol.item_id
LEFT JOIN app.business_partners eu   ON eu.id = ol.end_user_bp_id
LEFT JOIN app.currencies cur         ON cur.code = oa.currency
LEFT JOIN app.currencies usd         ON usd.code = 'USD'
LEFT JOIN app.business_partners ship ON ship.id = ol.ship_to_bp_id
LEFT JOIN app.plants plt             ON plt.id = ol.assigned_plant_id;

DROP VIEW IF EXISTS analytics.v_design_requests CASCADE;
CREATE OR REPLACE VIEW analytics.v_design_requests WITH (security_invoker = true) AS
SELECT
  dr.id, dr.doc_number AS request_number, dr.trigger, dr.status,
  coalesce(prod.name->>'ja', prod.name->>'en') AS product_name,
  cu.display_name AS created_by_name,
  dr.completed_at, dr.created_at, dr.updated_at,
  coalesce(ol.line_number, ola.doc_number) AS order_line_no,
  q.doc_number AS quote_no,
  -- ⚠️ 列は必ず末尾に足すこと。CREATE OR REPLACE VIEW は既存列の並べ替え・改名を
  -- 拒否するので、途中に挿入すると db-migrate が ON_ERROR_STOP で落ち、
  -- デプロイ全体が失敗扱いになる。
  au.display_name AS assignee_name,
  dr.requested_at,
  dr.approved_at,
  dr.started_at,
  dr.cancelled_at,
  dr.cancel_reason,
  dr.kind,
  dr.desired_at,
  dr.priority,
  dr.change_reason,
  coalesce(cbp.name->>'ja', cbp.name->>'en') AS customer_name,
  dr.fiscal_year, dr.doc_seq AS seq,
  oc.code AS company_code,
  dr.legacy_number
FROM app.design_requests dr
LEFT JOIN app.own_companies oc ON oc.id = dr.own_company_id
LEFT JOIN app.quotes q ON q.id = dr.quote_id
LEFT JOIN app.items prod ON prod.id = dr.item_id
LEFT JOIN app.users cu ON cu.id = dr.created_by
LEFT JOIN app.users au ON au.id = dr.assignee_id
LEFT JOIN app.business_partners cbp ON cbp.id = dr.customer_bp_id
LEFT JOIN app.order_lines ol ON ol.id = dr.order_line_id
LEFT JOIN app.order_acceptances ola ON ola.id = ol.acceptance_id;

-- =====================================================================
-- 購買 (Purchasing)
-- =====================================================================

DROP VIEW IF EXISTS analytics.v_purchase_requests CASCADE;
CREATE OR REPLACE VIEW analytics.v_purchase_requests WITH (security_invoker = true) AS
SELECT
  pr.id, pr.doc_number AS request_number, pr.status, pr.purpose,
  ru.display_name AS requested_by_name,
  au.display_name AS approved_by_name,
  pr.requested_at, pr.approved_at, pr.created_at, pr.updated_at,
  po.doc_number AS po_number,
  pr.fiscal_year, pr.doc_seq AS seq,
  oc.code AS company_code,
  pr.legacy_number
FROM app.purchase_requests pr
LEFT JOIN app.own_companies oc ON oc.id = pr.own_company_id
LEFT JOIN app.users ru ON ru.id = pr.requested_by
LEFT JOIN app.users au ON au.id = pr.approved_by
LEFT JOIN app.material_purchase_orders po ON po.id = pr.purchase_order_id;

DROP VIEW IF EXISTS analytics.v_purchase_request_items CASCADE;
CREATE OR REPLACE VIEW analytics.v_purchase_request_items WITH (security_invoker = true) AS
SELECT
  pri.id, pri.request_id,
  coalesce(m.name->>'ja', m.name->>'en') AS material_name,
  pri.item_id AS material_id,  -- 列名は互換のため据え置き。値は品目 id（app.items）
  pri.quantity, pri.unit, pri.desired_at,
  coalesce(pl.name->>'ja', pl.name->>'en') AS plant_name,
  pri.sort_order,
  pr.doc_number AS request_number,
  -- 親の書類を発行した自社法人（番号は法人ごとなので、番号 + これで一意）
  (SELECT oc.code FROM app.own_companies oc WHERE oc.id = pr.own_company_id) AS company_code
FROM app.purchase_request_items pri
LEFT JOIN app.items m ON m.id = pri.item_id
LEFT JOIN app.plants pl ON pl.id = pri.plant_id
LEFT JOIN app.purchase_requests pr ON pr.id = pri.request_id;

DROP VIEW IF EXISTS analytics.v_material_purchase_orders CASCADE;
CREATE OR REPLACE VIEW analytics.v_material_purchase_orders WITH (security_invoker = true) AS
SELECT
  po.id, po.doc_number AS po_number, po.status,
  coalesce(sup.name->>'ja', sup.name->>'en') AS supplier_name,
  po.total_amount, po.currency, po.purchase_date,
  ru.display_name AS requested_by_name,
  au.display_name AS approved_by_name,
  ou.display_name AS ordered_by_name,
  po.requested_at, po.approved_at, po.ordered_at, po.completed_at,
  po.created_at, po.updated_at,
  round(po.total_amount * 100 / nullif(cur.rate_per_100_jpy, 0), 2)                   AS total_amount_jpy,
  round(po.total_amount * usd.rate_per_100_jpy / nullif(cur.rate_per_100_jpy, 0), 2) AS total_amount_usd,
  po.fiscal_year, po.doc_seq AS seq,
  oc.code AS company_code,
  po.legacy_number
FROM app.material_purchase_orders po
LEFT JOIN app.own_companies oc ON oc.id = po.own_company_id
LEFT JOIN app.business_partners sup ON sup.id = po.supplier_bp_id
LEFT JOIN app.users ru ON ru.id = po.requested_by
LEFT JOIN app.users au ON au.id = po.approved_by
LEFT JOIN app.users ou ON ou.id = po.ordered_by
LEFT JOIN app.currencies cur ON cur.code = po.currency
LEFT JOIN app.currencies usd ON usd.code = 'USD';

DROP VIEW IF EXISTS analytics.v_material_purchase_order_items CASCADE;
CREATE OR REPLACE VIEW analytics.v_material_purchase_order_items WITH (security_invoker = true) AS
SELECT
  poi.id, poi.purchase_order_id,
  coalesce(m.name->>'ja', m.name->>'en') AS material_name,
  poi.item_id AS material_id,  -- 列名は互換のため据え置き。値は品目 id
  coalesce(pl.name->>'ja', pl.name->>'en') AS plant_name,
  poi.quantity, poi.unit, poi.unit_price, poi.amount, poi.currency,
  poi.received_quantity, poi.expected_at, poi.sort_order,
  round(poi.amount * 100 / nullif(cur.rate_per_100_jpy, 0), 2)                   AS amount_jpy,
  round(poi.amount * usd.rate_per_100_jpy / nullif(cur.rate_per_100_jpy, 0), 2) AS amount_usd,
  po.doc_number AS po_number,
  -- 親の書類を発行した自社法人（番号は法人ごとなので、番号 + これで一意）
  (SELECT oc.code FROM app.own_companies oc WHERE oc.id = po.own_company_id) AS company_code
FROM app.material_purchase_order_items poi
LEFT JOIN app.material_purchase_orders po ON po.id = poi.purchase_order_id
LEFT JOIN app.items m ON m.id = poi.item_id
LEFT JOIN app.plants pl ON pl.id = poi.plant_id
LEFT JOIN app.currencies cur ON cur.code = poi.currency
LEFT JOIN app.currencies usd ON usd.code = 'USD';

DROP VIEW IF EXISTS analytics.v_material_receipts CASCADE;
CREATE OR REPLACE VIEW analytics.v_material_receipts WITH (security_invoker = true) AS
SELECT
  mr.id,
  coalesce(m.name->>'ja', m.name->>'en')   AS material_name,
  mr.item_id AS material_id,  -- 列名は互換のため据え置き。値は品目 id
  coalesce(sup.name->>'ja', sup.name->>'en') AS supplier_name,
  coalesce(pl.name->>'ja', pl.name->>'en') AS plant_name,
  mr.quantity, mr.unit, mr.received_at,
  cu.display_name AS created_by_name,
  mr.created_at,
  po.doc_number AS po_number
FROM app.material_receipts mr
LEFT JOIN app.items m ON m.id = mr.item_id
LEFT JOIN app.business_partners sup ON sup.id = mr.supplier_bp_id
LEFT JOIN app.plants pl ON pl.id = mr.plant_id
LEFT JOIN app.users cu ON cu.id = mr.created_by
LEFT JOIN app.material_purchase_order_items poi ON poi.id = mr.purchase_order_item_id
LEFT JOIN app.material_purchase_orders po ON po.id = poi.purchase_order_id;

-- =====================================================================
-- 生産 (Production)
-- =====================================================================

DROP VIEW IF EXISTS analytics.v_work_orders CASCADE;
CREATE OR REPLACE VIEW analytics.v_work_orders WITH (security_invoker = true) AS
SELECT
  wo.doc_number AS work_order_no,
  wo.work_order_number AS lot_number,
  wo.fiscal_year, wo.doc_seq AS seq, wo.type, wo.status, wo.approval_status, wo.planned_quantity,
  coalesce(prod.name->>'ja', prod.name->>'en') AS product_name,
  coalesce(m.name->>'ja', m.name->>'en')       AS material_name,
  coalesce(sl.name->>'ja', sl.name->>'en')     AS storage_location_name,
  cu.display_name AS created_by_name,
  au.display_name AS approved_by_name,
  wo.approved_at, wo.started_at, wo.completed_at, wo.created_at, wo.updated_at,
  prod.currency,  -- 製品の通貨（指示書自体は通貨を持たない — フィルタ用）
  ords.order_line_nos,  -- 割当済み注文明細番号（ORD-…-NN。m:n — 複数はカンマ区切り、割当ゼロ = NULL）
  oc.code AS company_code,
  wo.legacy_number
FROM app.work_orders wo
LEFT JOIN app.own_companies oc       ON oc.id = wo.own_company_id
LEFT JOIN app.items prod             ON prod.id = wo.product_item_id
LEFT JOIN app.items m                ON m.id = wo.material_item_id
LEFT JOIN app.storage_locations sl   ON sl.id = wo.storage_location_id
LEFT JOIN app.users cu ON cu.id = wo.created_by
LEFT JOIN app.users au ON au.id = wo.approved_by
LEFT JOIN LATERAL (
  SELECT string_agg(
           coalesce(ol.line_number, ola.doc_number),
           ', ' ORDER BY coalesce(ol.line_number, ola.doc_number)) AS order_line_nos
  FROM app.work_order_order_lines wol
  JOIN app.order_lines ol ON ol.id = wol.order_line_id
  JOIN app.order_acceptances ola ON ola.id = ol.acceptance_id
  WHERE wol.work_order_id = wo.id
) ords ON true;

DROP VIEW IF EXISTS analytics.v_work_order_steps CASCADE;
CREATE OR REPLACE VIEW analytics.v_work_order_steps WITH (security_invoker = true) AS
SELECT
  wos.id,
  wo.doc_number AS work_order_no,
  wo.work_order_number AS lot_number,
  coalesce(ps.name->>'ja', ps.name->>'en') AS process_step_name,
  ps.category AS process_category,
  wos.execution_location, wos.status,
  coalesce(pl.name->>'ja', pl.name->>'en')   AS plant_name,
  coalesce(sup.name->>'ja', sup.name->>'en') AS supplier_name,
  wos.input_quantity, wos.output_success_quantity,
  wos.output_defect_semi_finished, wos.output_defect_scrap, wos.output_defect_rework,
  wos.started_at, wos.completed_at, wos.sort_order,
  ords.order_line_nos  -- 指示書に割当済みの注文明細番号（ORD-…-NN）
FROM app.work_order_steps wos
JOIN app.work_orders wo ON wo.id = wos.work_order_id
LEFT JOIN app.process_step_catalog ps ON ps.id = wos.process_step_id
LEFT JOIN app.plants pl  ON pl.id = wos.plant_id
LEFT JOIN app.business_partners sup ON sup.id = wos.supplier_bp_id
LEFT JOIN LATERAL (
  SELECT string_agg(
           coalesce(ol.line_number, ola.doc_number),
           ', ' ORDER BY coalesce(ol.line_number, ola.doc_number)) AS order_line_nos
  FROM app.work_order_order_lines wol
  JOIN app.order_lines ol ON ol.id = wol.order_line_id
  JOIN app.order_acceptances ola ON ola.id = ol.acceptance_id
  WHERE wol.work_order_id = wo.id
) ords ON true;

DROP VIEW IF EXISTS analytics.v_work_order_step_plans CASCADE;
CREATE OR REPLACE VIEW analytics.v_work_order_step_plans WITH (security_invoker = true) AS
SELECT
  sp.id, sp.work_order_step_id,
  coalesce(ps.name->>'ja', ps.name->>'en') AS process_step_name,
  u.display_name AS assignee_name,
  coalesce(wl.name->>'ja', wl.name->>'en') AS work_location_name,
  sp.planned_date, sp.planned_start_at, sp.planned_end_at, sp.quantity,
  sp.created_at,
  wo.doc_number AS work_order_no,
  wo.work_order_number AS lot_number
FROM app.work_order_step_plans sp
LEFT JOIN app.work_order_steps wos ON wos.id = sp.work_order_step_id
LEFT JOIN app.work_orders wo ON wo.id = wos.work_order_id
LEFT JOIN app.process_step_catalog ps ON ps.id = wos.process_step_id
LEFT JOIN app.users u ON u.id = sp.user_id
LEFT JOIN app.work_locations wl ON wl.id = sp.work_location_id;

DROP VIEW IF EXISTS analytics.v_work_order_step_actuals CASCADE;
CREATE OR REPLACE VIEW analytics.v_work_order_step_actuals WITH (security_invoker = true) AS
SELECT
  sa.id, sa.work_order_step_id,
  coalesce(ps.name->>'ja', ps.name->>'en') AS process_step_name,
  u.display_name AS worker_name,
  sa.worked_date, sa.started_at, sa.ended_at, sa.quantity,
  round(extract(epoch FROM (sa.ended_at - sa.started_at))/3600.0, 2) AS work_hours,
  sa.created_at,
  wo.doc_number AS work_order_no,
  wo.work_order_number AS lot_number
FROM app.work_order_step_actuals sa
LEFT JOIN app.work_order_steps wos ON wos.id = sa.work_order_step_id
LEFT JOIN app.work_orders wo ON wo.id = wos.work_order_id
LEFT JOIN app.process_step_catalog ps ON ps.id = wos.process_step_id
LEFT JOIN app.users u ON u.id = sa.user_id;

DROP VIEW IF EXISTS analytics.v_inspection_records CASCADE;
CREATE OR REPLACE VIEW analytics.v_inspection_records WITH (security_invoker = true) AS
SELECT
  ir.id, ir.work_order_step_id,
  coalesce(it.name->>'ja', it.name->>'en') AS template_name,
  ir.status,
  ru.display_name AS recorded_by_name,
  au.display_name AS approved_by_name,
  ir.recorded_at, ir.approved_at,
  wo.doc_number AS work_order_no,
  wo.work_order_number AS lot_number
FROM app.inspection_records ir
LEFT JOIN app.inspection_templates it ON it.id = ir.template_id
LEFT JOIN app.users ru ON ru.id = ir.recorded_by
LEFT JOIN app.users au ON au.id = ir.approved_by
LEFT JOIN app.work_order_steps wos ON wos.id = ir.work_order_step_id
LEFT JOIN app.work_orders wo ON wo.id = wos.work_order_id;

DROP VIEW IF EXISTS analytics.v_defect_records CASCADE;
CREATE OR REPLACE VIEW analytics.v_defect_records WITH (security_invoker = true) AS
SELECT
  dr.id, dr.work_order_step_id,
  coalesce(dt.name->>'ja', dt.name->>'en') AS defect_type_name,
  dr.description,
  ru.display_name AS recorded_by_name,
  dr.recorded_at,
  wo.doc_number AS work_order_no,
  wo.work_order_number AS lot_number
FROM app.defect_records dr
LEFT JOIN app.defect_types dt ON dt.id = dr.defect_type_id
LEFT JOIN app.users ru ON ru.id = dr.recorded_by
LEFT JOIN app.work_order_steps wos ON wos.id = dr.work_order_step_id
LEFT JOIN app.work_orders wo ON wo.id = wos.work_order_id;

-- =====================================================================
-- 在庫 (Inventory)
-- =====================================================================

-- 在庫は app.item_inventory の 1 本（品目統合の第 2 段 A）。製品／素材の 2 本立ては
-- **ビューの名前としてだけ**残す — Metabase の質問・ダッシュボードがこの名前で
-- 保存されており、中身が品目になったことは BI の利用者には関係が無い。
-- 品目種別で絞るのが唯一の違い。v_item_inventory は両方を種別付きで出す。
--
-- ⚠️ product_id / material_id 列は**品目 id を返す**（列名は互換のため据え置き）。
--    旧マスタは落ちたので、この値で app.products を引くことはもうできない。
--
-- ⚠️ 製品在庫・素材在庫のビューは **自社の在庫だけ**（custody_bp_id IS NULL AND
--    owner_bp_id IS NULL）。外注に預けている分は手持ちではなく、顧客から預かって
--    いる分（再研磨の工具）は自社の物ではないので、合計に混ぜると在庫金額も
--    回転率も狂う。預け分は v_item_custody_inventory、預り品は
--    v_item_customer_owned_inventory。
-- 加工状態（仕掛品の「どこまで加工したか」= 済んだ形を変える工程の並び）を
-- 1 行 = 1 状態・読める名前付きで出す。在庫のビュー 3 本（製品 / 統合 / 仕掛品）が
-- 同じ名前を引くための部品で、Metabase からもそのまま読める。
--   state_label  呼び名（任意）があればそれ、無ければ工程名を「 › 」で並べたもの。
--                形を変える工程が 1 つも済んでいなければ「未加工」。
--   is_unclassified  移行で行き先を推定できなかった旧来の半製品が指す 1 行
--                （「未分類」— 在庫管理の仕掛品タブで分類する）。
CREATE OR REPLACE VIEW analytics.v_wip_states WITH (security_invoker = true) AS
SELECT
  ws.id,
  coalesce(
    nullif(ws.name->>'ja', ''), nullif(ws.name->>'en', ''),
    (SELECT string_agg(coalesce(c.name->>'ja', c.name->>'en', '#'||s.step_id::text),
                       ' › ' ORDER BY s.ord)
       FROM unnest(ws.step_ids) WITH ORDINALITY AS s(step_id, ord)
       LEFT JOIN app.process_step_catalog c ON c.id = s.step_id),
    '未加工'
  ) AS state_label,
  coalesce(array_length(ws.step_ids, 1), 0) AS wip_step_count,
  ws.is_legacy AS is_unclassified,
  ws.created_at
FROM app.wip_states ws;

-- 製品在庫。**仕掛品（半製品）の行も含む** — 従来どおり目標製品の在庫として出す
-- （is_semi_finished で分けられる — 加工状態を持つ行。列ではなく wip_state_id から
-- 導いた値で、名前は Metabase の既存の問いのために残している）。仕掛品だけを仕掛ブランクの軸で読みたいときは
-- v_wip_inventory。
-- 末尾の 4 列（wip_state / aimed_product_name / finished_*）は足しただけなので
-- 列の追加だけ（途中へ挿すと DROP が要る — ファイル冒頭の規約）。
DROP VIEW IF EXISTS analytics.v_product_inventory CASCADE;
CREATE OR REPLACE VIEW analytics.v_product_inventory WITH (security_invoker = true) AS
SELECT
  ii.id,
  coalesce(prod.name->>'ja', prod.name->>'en') AS product_name,
  prod.id AS product_id,
  coalesce(pl.name->>'ja', pl.name->>'en') AS plant_name,
  coalesce(sl.name->>'ja', sl.name->>'en') AS storage_location_name,
  ii.lot_number, ii.quantity, ii.reserved_quantity,
  (ii.wip_state_id IS NOT NULL) AS is_semi_finished,
  ii.updated_at,
  prod.currency,  -- 品目の通貨（フィルタ用）
  wo.doc_number AS work_order_no,
  -- 仕掛品の中身（完成品の行ではどれも NULL）。
  ws.state_label AS wip_state,
  CASE WHEN ii.aimed_item_id IS NOT NULL
       THEN coalesce(prod.name->>'ja', prod.name->>'en') END AS aimed_product_name,
  ii.finished_diameter_mm,
  ii.finished_length_mm
FROM app.item_inventory ii
-- 半製品は仕掛ブランクの行に移った（20261126200000_wip_backfill）— 品目は
-- ブランクで、製品は目標製品（aimed_item_id）。従来どおり製品の在庫として出す。
JOIN app.items prod
  ON prod.id = CASE WHEN ii.wip_state_id IS NOT NULL THEN coalesce(ii.aimed_item_id, ii.item_id)
                    ELSE ii.item_id END
 AND prod.item_type = 'PRODUCT'
LEFT JOIN app.plants pl ON pl.id = ii.plant_id
LEFT JOIN app.storage_locations sl ON sl.id = ii.storage_location_id
LEFT JOIN app.work_orders wo ON wo.work_order_number = ii.lot_number
LEFT JOIN analytics.v_wip_states ws ON ws.id = ii.wip_state_id
WHERE ii.custody_bp_id IS NULL AND ii.owner_bp_id IS NULL;

CREATE OR REPLACE VIEW analytics.v_material_inventory WITH (security_invoker = true) AS
SELECT
  ii.id,
  coalesce(m.name->>'ja', m.name->>'en') AS material_name,
  ii.item_id AS material_id,
  coalesce(pl.name->>'ja', pl.name->>'en') AS plant_name,
  coalesce(sl.name->>'ja', sl.name->>'en') AS storage_location_name,
  ii.quantity, ii.reserved_quantity, ii.unit, ii.updated_at
FROM app.item_inventory ii
JOIN app.items m ON m.id = ii.item_id AND m.item_type = 'MATERIAL'
LEFT JOIN app.plants pl ON pl.id = ii.plant_id
LEFT JOIN app.storage_locations sl ON sl.id = ii.storage_location_id
WHERE ii.custody_bp_id IS NULL AND ii.owner_bp_id IS NULL;

-- 統合在庫そのもの（種別を分けずに読みたいとき）。仕掛品の行は item_type = 'BLANK'
-- （未分類だけ 'PRODUCT'）で、末尾の列に加工状態・目標製品・仕上がり寸法が入る。
-- 末尾に足しただけなので CREATE OR REPLACE のまま。
CREATE OR REPLACE VIEW analytics.v_item_inventory WITH (security_invoker = true) AS
SELECT
  ii.id,
  ii.item_id,
  i.item_type,
  i.code AS item_code,
  coalesce(i.name->>'ja', i.name->>'en') AS item_name,
  coalesce(pl.name->>'ja', pl.name->>'en') AS plant_name,
  coalesce(sl.name->>'ja', sl.name->>'en') AS storage_location_name,
  sh.code AS shelf_code,
  ii.lot_number, (ii.wip_state_id IS NOT NULL) AS is_semi_finished,
  ii.quantity, ii.reserved_quantity,
  ii.quantity - ii.reserved_quantity AS available_quantity,
  ii.unit, ii.updated_at,
  ws.state_label AS wip_state,
  ii.aimed_item_id AS aimed_product_id,
  coalesce(ap.name->>'ja', ap.name->>'en') AS aimed_product_name,
  ii.finished_diameter_mm,
  ii.finished_length_mm
FROM app.item_inventory ii
JOIN app.items i ON i.id = ii.item_id
LEFT JOIN app.plants pl ON pl.id = ii.plant_id
LEFT JOIN app.storage_locations sl ON sl.id = ii.storage_location_id
LEFT JOIN app.storage_shelves sh ON sh.id = ii.shelf_id
LEFT JOIN analytics.v_wip_states ws ON ws.id = ii.wip_state_id
LEFT JOIN app.items ap ON ap.id = ii.aimed_item_id
WHERE ii.custody_bp_id IS NULL AND ii.owner_bp_id IS NULL;

-- 仕掛品（途中まで加工して在庫に置いた品）。1 行 = 1 バケットで、在庫管理の
-- 「仕掛品」タブと同じ中身（自社の在庫だけ・空のバケットも含む）。
--   仕掛ブランク = 材種 × 径 × 長（品目側）。未分類の行は品目が製品のままなので
--   blank_* / material_type_* / diameter_mm / length_mm が NULL になる。
--   stocked_at  在庫に入った時刻 = 発生工程の完了 → 最初の入庫 →
--               分類元から引き継いだ時刻 → 更新日 の順。
--   age_days    stocked_at からの経過日数（JST の暦日）。
CREATE OR REPLACE VIEW analytics.v_wip_inventory WITH (security_invoker = true) AS
SELECT
  ii.id,
  CASE WHEN i.item_type = 'BLANK' THEN i.id END AS blank_item_id,
  CASE WHEN i.item_type = 'BLANK' THEN i.code END AS blank_code,
  mt.code AS material_type_code,
  coalesce(mt.name->>'ja', mt.name->>'en') AS material_type_name,
  CASE WHEN i.item_type = 'BLANK' THEN i.diameter_mm END AS diameter_mm,
  CASE WHEN i.item_type = 'BLANK' THEN i.length_mm END AS length_mm,
  ii.wip_state_id,
  ws.state_label AS wip_state,
  ws.wip_step_count,
  ws.is_unclassified,
  ii.finished_diameter_mm,
  ii.finished_length_mm,
  ap.id AS aimed_product_id,
  coalesce(ap.name->>'ja', ap.name->>'en') AS aimed_product_name,
  coalesce(pl.name->>'ja', pl.name->>'en') AS plant_name,
  coalesce(sl.name->>'ja', sl.name->>'en') AS storage_location_name,
  sh.code AS shelf_code,
  ii.lot_number,
  ii.quantity, ii.reserved_quantity,
  ii.quantity - ii.reserved_quantity AS available_quantity,
  ii.unit,
  coalesce(ps.name->>'ja', ps.name->>'en') AS source_process_step_name,
  swo.doc_number AS source_work_order_no,
  rcv.stocked_at,
  ((now() AT TIME ZONE 'Asia/Tokyo')::date
    - (rcv.stocked_at AT TIME ZONE 'Asia/Tokyo')::date) AS age_days,
  ii.updated_at
FROM app.item_inventory ii
JOIN app.items i ON i.id = ii.item_id
JOIN analytics.v_wip_states ws ON ws.id = ii.wip_state_id
LEFT JOIN app.material_types mt ON mt.id = i.material_type_id AND i.item_type = 'BLANK'
-- 目標製品。未分類の行は品目が製品のままなので、それが目標製品。
LEFT JOIN app.items ap
  ON ap.id = coalesce(ii.aimed_item_id, CASE WHEN i.item_type = 'PRODUCT' THEN i.id END)
LEFT JOIN app.plants pl ON pl.id = ii.plant_id
LEFT JOIN app.storage_locations sl ON sl.id = ii.storage_location_id
LEFT JOIN app.storage_shelves sh ON sh.id = ii.shelf_id
LEFT JOIN app.work_order_steps wos ON wos.id = ii.source_step_id
LEFT JOIN app.work_orders swo ON swo.id = wos.work_order_id
LEFT JOIN app.process_step_catalog ps ON ps.id = wos.process_step_id
-- 「分類する」（未分類 → 仕掛ブランク。reference_type = 'wip_reclassify'）の入庫は
-- 名乗りを直しただけで、その時に在庫に入ったわけではない。分類元の行
-- （reference_id）の最初の入庫を引き継ぐ — 画面（inventory/wip/data.ts）と同じ順。
LEFT JOIN LATERAL (
  SELECT coalesce(
    wos.completed_at,
    (SELECT min(t.created_at) FROM app.inventory_transactions t
      WHERE t.inventory_id = ii.id AND t.transaction_type = 'IN'
        AND t.reference_type IS DISTINCT FROM 'wip_reclassify'),
    (SELECT min(o.created_at)
       FROM app.inventory_transactions r
       JOIN app.inventory_transactions o
         ON o.inventory_id::text = r.reference_id
        AND o.transaction_type = 'IN'
        AND o.reference_type IS DISTINCT FROM 'wip_reclassify'
      WHERE r.inventory_id = ii.id AND r.transaction_type = 'IN'
        AND r.reference_type = 'wip_reclassify'),
    (SELECT min(t.created_at) FROM app.inventory_transactions t
      WHERE t.inventory_id = ii.id AND t.transaction_type = 'IN'),
    ii.updated_at
  ) AS stocked_at
) rcv ON true
WHERE ii.custody_bp_id IS NULL AND ii.owner_bp_id IS NULL;

-- 預け在庫（外注が持っている分）。**自社在庫とは別のビュー**にしてあるのは、
-- 同じ表に混ぜて出すと必ず合計に足されるから。「いま誰が何本持っているか」
-- だけを答える。
-- owner_bp_id / owner_partner_name を途中に足したので作り直し（CREATE OR REPLACE は
-- 列の挿入・改名ができず、db-migrate が止まる — 2026-09 の再研磨追加で実際に止まった）。
DROP VIEW IF EXISTS analytics.v_item_custody_inventory;
CREATE OR REPLACE VIEW analytics.v_item_custody_inventory WITH (security_invoker = true) AS
SELECT
  ii.id,
  ii.item_id,
  i.item_type,
  i.code AS item_code,
  coalesce(i.name->>'ja', i.name->>'en') AS item_name,
  coalesce(bp.name->>'ja', bp.name->>'en') AS custody_partner_name,
  -- 預り品（顧客の工具）を外注へ出している場合の所有者。null = 自社の物。
  ii.owner_bp_id,
  coalesce(ob.name->>'ja', ob.name->>'en') AS owner_partner_name,
  coalesce(pl.name->>'ja', pl.name->>'en') AS issued_from_plant_name,
  ii.lot_number,
  ii.quantity,
  ii.unit,
  ii.updated_at
FROM app.item_inventory ii
JOIN app.items i ON i.id = ii.item_id
JOIN app.business_partners bp ON bp.id = ii.custody_bp_id
LEFT JOIN app.business_partners ob ON ob.id = ii.owner_bp_id
LEFT JOIN app.plants pl ON pl.id = ii.plant_id
WHERE ii.custody_bp_id IS NOT NULL;

-- 預り品（顧客の工具 — 再研磨のために預かっている分）。自社在庫とは別のビュー
-- （混ぜると合計に足される）。「どの顧客の工具を何本預かっているか」に答える。
-- 外注へ出している分は custody_partner_name が入る。
DROP VIEW IF EXISTS analytics.v_item_customer_owned_inventory CASCADE;
CREATE OR REPLACE VIEW analytics.v_item_customer_owned_inventory WITH (security_invoker = true) AS
SELECT
  ii.id,
  ii.item_id,
  i.item_type,
  i.code AS item_code,
  coalesce(i.name->>'ja', i.name->>'en') AS item_name,
  ii.owner_bp_id,
  coalesce(ob.name->>'ja', ob.name->>'en') AS owner_partner_name,
  coalesce(cb.name->>'ja', cb.name->>'en') AS custody_partner_name,
  coalesce(pl.name->>'ja', pl.name->>'en') AS plant_name,
  ii.lot_number,
  ii.quantity,
  ii.unit,
  ii.updated_at,
  wo.doc_number AS work_order_no
FROM app.item_inventory ii
JOIN app.items i ON i.id = ii.item_id
JOIN app.business_partners ob ON ob.id = ii.owner_bp_id
LEFT JOIN app.business_partners cb ON cb.id = ii.custody_bp_id
LEFT JOIN app.plants pl ON pl.id = ii.plant_id
LEFT JOIN app.work_orders wo ON wo.work_order_number = ii.lot_number
WHERE ii.owner_bp_id IS NOT NULL;

DROP VIEW IF EXISTS analytics.v_inventory_reservations CASCADE;
CREATE OR REPLACE VIEW analytics.v_inventory_reservations WITH (security_invoker = true) AS
SELECT
  r.id, r.inventory_type, r.inventory_id, r.quantity, r.status,
  coalesce(ol.line_number, ola.doc_number) AS order_line_no,
  wo.doc_number AS work_order_no,
  r.reserved_at, r.confirmed_at, r.released_at
FROM app.inventory_reservations r
LEFT JOIN app.order_lines ol ON ol.id = r.order_line_id
LEFT JOIN app.order_acceptances ola ON ola.id = ol.acceptance_id
LEFT JOIN app.work_orders wo ON wo.id = r.work_order_id;

CREATE OR REPLACE VIEW analytics.v_inventory_transactions WITH (security_invoker = true) AS
SELECT
  t.id, t.inventory_type, t.inventory_id, t.transaction_type, t.quantity,
  t.reference_type, t.reference_id,
  cu.display_name AS created_by_name,
  t.created_at
FROM app.inventory_transactions t
LEFT JOIN app.users cu ON cu.id = t.created_by;

-- =====================================================================
-- 出荷 (Shipping)
-- =====================================================================

-- 出荷書は営業担当スナップショット列を持たない — 明細の注文明細 → 注文請書
-- ヘッダの sales_rep_id から導出する（担当が一意に定まるときだけ名前を出す）。
DROP VIEW IF EXISTS analytics.v_delivery_orders CASCADE;
CREATE OR REPLACE VIEW analytics.v_delivery_orders WITH (security_invoker = true) AS
SELECT
  dor.doc_number AS delivery_order_no,
  dor.fiscal_year, dor.doc_seq AS seq, dor.type, dor.status,
  coalesce(cust.name->>'ja', cust.name->>'en')     AS customer_name,
  coalesce(branch.name->>'ja', branch.name->>'en') AS customer_branch_name,
  rep.sales_staff,
  coalesce(pl.name->>'ja', pl.name->>'en')         AS from_plant_name,
  wo.doc_number AS work_order_no,
  dor.shipped_at, dor.created_at, dor.updated_at,
  ords.order_line_nos,  -- 明細が紐づく注文明細番号（ORD-…-NN。複数はカンマ区切り）
  oc.code AS company_code,
  dor.legacy_number
FROM app.delivery_orders dor
LEFT JOIN app.own_companies oc ON oc.id = dor.own_company_id
LEFT JOIN LATERAL (
  SELECT string_agg(DISTINCT
           coalesce(ol.line_number, ola.doc_number),
           ', ') AS order_line_nos
  FROM app.delivery_order_items di2
  JOIN app.order_lines ol ON ol.id = di2.order_line_id
  JOIN app.order_acceptances ola ON ola.id = ol.acceptance_id
  WHERE di2.delivery_order_id = dor.id
) ords ON true
LEFT JOIN app.business_partners cust   ON cust.id = dor.customer_bp_id
LEFT JOIN app.business_partners branch ON branch.id = dor.customer_branch_bp_id
LEFT JOIN LATERAL (
  SELECT CASE WHEN count(DISTINCT oa.sales_rep_id) = 1
              THEN max(su.display_name) END AS sales_staff
  FROM app.delivery_order_items di
  JOIN app.order_lines ol        ON ol.id = di.order_line_id
  JOIN app.order_acceptances oa  ON oa.id = ol.acceptance_id
  LEFT JOIN app.users su         ON su.id = oa.sales_rep_id
  WHERE di.delivery_order_id = dor.id
    AND oa.sales_rep_id IS NOT NULL
) rep ON true
LEFT JOIN app.plants pl ON pl.id = dor.from_plant_id
LEFT JOIN app.work_orders wo ON wo.id = dor.work_order_id;

DROP VIEW IF EXISTS analytics.v_delivery_order_items CASCADE;
CREATE OR REPLACE VIEW analytics.v_delivery_order_items WITH (security_invoker = true) AS
SELECT
  di.id,
  dor.doc_number AS delivery_order_no,
  coalesce(prod.name->>'ja', prod.name->>'en') AS product_name,
  di.lot_number, di.quantity, di.sort_order,
  coalesce(ol.line_number, ola.doc_number) AS order_line_no,
  -- 親の書類を発行した自社法人（番号は法人ごとなので、番号 + これで一意）
  (SELECT oc.code FROM app.own_companies oc WHERE oc.id = dor.own_company_id) AS company_code
FROM app.delivery_order_items di
LEFT JOIN app.delivery_orders dor ON dor.id = di.delivery_order_id
LEFT JOIN app.items prod ON prod.id = di.item_id
LEFT JOIN app.order_lines ol ON ol.id = di.order_line_id
LEFT JOIN app.order_acceptances ola ON ola.id = ol.acceptance_id;

DROP VIEW IF EXISTS analytics.v_delivery_notes CASCADE;
CREATE OR REPLACE VIEW analytics.v_delivery_notes WITH (security_invoker = true) AS
SELECT
  dn.doc_number AS delivery_no,
  dn.fiscal_year, dn.doc_seq AS seq, dn.delivery_method, dn.status, dn.include_price,
  coalesce(rc.name->>'ja', rc.name->>'en')   AS recipient_name,
  coalesce(rb.name->>'ja', rb.name->>'en')   AS recipient_branch_name,
  coalesce(eu.name->>'ja', eu.name->>'en')   AS end_user_name,
  su.display_name AS sales_staff,
  dn.delivered_at, dn.created_at, dn.updated_at,
  dor.doc_number AS delivery_order_no,
  ords.order_line_nos,  -- 出荷書経由で紐づく注文明細番号（ORD-…-NN）
  oc.code AS company_code,
  dn.legacy_number
FROM app.delivery_notes dn
LEFT JOIN app.own_companies oc ON oc.id = dn.own_company_id
LEFT JOIN app.delivery_orders dor ON dor.id = dn.delivery_order_id
LEFT JOIN app.business_partners rc ON rc.id = dn.recipient_bp_id
LEFT JOIN app.business_partners rb ON rb.id = dn.recipient_branch_bp_id
LEFT JOIN app.business_partners eu ON eu.id = dn.end_user_bp_id
LEFT JOIN app.users su ON su.id = dn.sales_rep_id
LEFT JOIN LATERAL (
  SELECT string_agg(DISTINCT
           coalesce(ol.line_number, ola.doc_number),
           ', ') AS order_line_nos
  FROM app.delivery_order_items di
  JOIN app.order_lines ol ON ol.id = di.order_line_id
  JOIN app.order_acceptances ola ON ola.id = ol.acceptance_id
  WHERE di.delivery_order_id = dn.delivery_order_id
) ords ON true;

DROP VIEW IF EXISTS analytics.v_delivery_note_items CASCADE;
CREATE OR REPLACE VIEW analytics.v_delivery_note_items WITH (security_invoker = true) AS
SELECT
  di.id,
  dn.doc_number AS delivery_no,
  coalesce(prod.name->>'ja', prod.name->>'en') AS product_name,
  di.quantity, di.unit_price, di.amount, di.sort_order,
  -- 親の書類を発行した自社法人（番号は法人ごとなので、番号 + これで一意）
  (SELECT oc.code FROM app.own_companies oc WHERE oc.id = dn.own_company_id) AS company_code
FROM app.delivery_note_items di
LEFT JOIN app.delivery_notes dn ON dn.id = di.delivery_note_id
LEFT JOIN app.items prod ON prod.id = di.item_id;

-- =====================================================================
-- 請求 (Billing)
-- =====================================================================

DROP VIEW IF EXISTS analytics.v_invoices CASCADE;
CREATE OR REPLACE VIEW analytics.v_invoices WITH (security_invoker = true) AS
SELECT
  i.doc_number AS invoice_no,
  i.fiscal_year, i.doc_seq AS seq, i.status,
  coalesce(cust.name->>'ja', cust.name->>'en')     AS customer_name,
  coalesce(branch.name->>'ja', branch.name->>'en') AS customer_branch_name,
  su.display_name AS sales_staff,
  i.billing_period_from, i.billing_period_to,
  i.subtotal, i.tax_amount, i.total_amount,
  i.issued_at, i.due_date, i.sent_at, i.created_at, i.updated_at,
  i.currency,
  round(i.total_amount * 100 / nullif(cur.rate_per_100_jpy, 0), 2)                   AS total_amount_jpy,
  round(i.total_amount * usd.rate_per_100_jpy / nullif(cur.rate_per_100_jpy, 0), 2) AS total_amount_usd,
  oc.code AS company_code,
  i.legacy_number
FROM app.invoices i
LEFT JOIN app.own_companies oc         ON oc.id = i.own_company_id
LEFT JOIN app.business_partners cust   ON cust.id = i.customer_bp_id
LEFT JOIN app.business_partners branch ON branch.id = i.customer_branch_bp_id
LEFT JOIN app.users su ON su.id = i.sales_rep_id
LEFT JOIN app.currencies cur ON cur.code = i.currency
LEFT JOIN app.currencies usd ON usd.code = 'USD';

DROP VIEW IF EXISTS analytics.v_invoice_items CASCADE;
CREATE OR REPLACE VIEW analytics.v_invoice_items WITH (security_invoker = true) AS
SELECT
  ii.id,
  inv.doc_number AS invoice_no,
  ii.description->>'ja' AS description,
  ii.quantity, ii.unit_price, ii.amount, ii.sort_order,
  coalesce(ol.line_number, ola.doc_number) AS order_line_no,
  dor.doc_number AS delivery_order_no,
  dn.doc_number AS delivery_no,
  -- 親の書類を発行した自社法人（番号は法人ごとなので、番号 + これで一意）
  (SELECT oc.code FROM app.own_companies oc WHERE oc.id = inv.own_company_id) AS company_code
FROM app.invoice_items ii
LEFT JOIN app.invoices inv ON inv.id = ii.invoice_id
LEFT JOIN app.delivery_orders dor ON dor.id = ii.delivery_order_id
LEFT JOIN app.delivery_notes dn ON dn.id = ii.delivery_note_id
LEFT JOIN app.order_lines ol ON ol.id = ii.order_line_id
LEFT JOIN app.order_acceptances ola ON ola.id = ol.acceptance_id;

CREATE OR REPLACE VIEW analytics.v_billing_closings WITH (security_invoker = true) AS
SELECT
  bc.id,
  coalesce(cust.name->>'ja', cust.name->>'en') AS customer_name,
  bc.closing_date, bc.status, bc.total_amount,
  pu.display_name AS processed_by_name,
  bc.processed_at, bc.created_at
FROM app.billing_closings bc
LEFT JOIN app.business_partners cust ON cust.id = bc.customer_bp_id
LEFT JOIN app.users pu ON pu.id = bc.processed_by;

-- =====================================================================
-- 承認 (Approvals)
-- =====================================================================

CREATE OR REPLACE VIEW analytics.v_approval_requests WITH (security_invoker = true) AS
SELECT
  ar.id, ar.target_type, ar.target_id, ar.status, ar.step_no, ar.step_count,
  coalesce(ag.name->>'ja', ag.name->>'en') AS approval_group_name,
  ar.mode,
  ru.display_name AS requested_by_name,
  ar.requested_at
FROM app.approval_requests ar
LEFT JOIN app.approval_groups ag ON ag.id = ar.group_id
LEFT JOIN app.users ru ON ru.id = ar.requested_by;

CREATE OR REPLACE VIEW analytics.v_approval_records WITH (security_invoker = true) AS
SELECT
  arc.id, arc.approval_request_id, arc.action, arc.comment,
  ap.display_name AS approver_name,
  df.display_name AS delegate_for_name,
  arc.acted_at
FROM app.approval_records arc
LEFT JOIN app.users ap ON ap.id = arc.approver_id
LEFT JOIN app.users df ON df.id = arc.delegate_for_id;

-- =====================================================================
-- マスタ (Masters) — 名前は ja/en に分割、安全な列のみ
-- =====================================================================

CREATE OR REPLACE VIEW analytics.v_business_partners WITH (security_invoker = true) AS
SELECT
  bp.id, bp.bp_code,
  bp.name->>'ja' AS name_ja, bp.name->>'en' AS name_en,
  bp.name_kana, bp.short_name, bp.country_code,
  r.roles,
  ca.customer_code, ca.closing_day, ca.payment_terms_days, ca.tax_type, ca.invoice_method,
  va.vendor_code, va.vendor_type, va.lead_time_days,
  bp.is_active, bp.created_at, bp.updated_at
FROM app.business_partners bp
LEFT JOIN LATERAL (
  SELECT array_agg(ra.role ORDER BY ra.role) AS roles
  FROM app.bp_role_assignments ra WHERE ra.bp_id = bp.id AND ra.is_active
) r ON true
LEFT JOIN app.bp_customer_attrs ca ON ca.bp_id = bp.id
LEFT JOIN app.bp_vendor_attrs   va ON va.bp_id = bp.id;

-- 製品・素材は app.items の 1 本（item_type で分かれる）。ビューの名前と列は
-- 据え置き — 保存済みの Metabase の質問がこの形を見ている。
--
-- ★ 製品の material_type_id / diameter_mm / length_mm は **その製品が要求する
--   素材**で、素材側の同名列（その素材が「である」実寸）とは意味が逆。
--   値は**設計図の確定済みの版**（app.design_versions）から読む — 仕様は
--   2026-11 に製品マスタ（items.requires_* / spec）から版へ移した。版の選び方は
--   アプリの lib/design-files-core.ts pickSpecVersion（顧客を問わないとき）と同じ:
--   汎用系列の最新版 → 無ければ最後に確定した版。
CREATE OR REPLACE VIEW analytics.v_products WITH (security_invoker = true) AS
SELECT
  p.id, p.name->>'ja' AS name_ja, p.name->>'en' AS name_en,
  coalesce(mt.name->>'ja', mt.name->>'en') AS material_type_name,
  ds.material_type_id,
  ds.diameter_mm,
  ds.length_mm,
  p.unit, p.is_active,
  p.created_at, p.updated_at,
  p.currency
FROM app.items p
LEFT JOIN LATERAL (
  SELECT dv.material_type_id, dv.diameter_mm, dv.length_mm
  FROM app.design_versions dv
  WHERE dv.item_id = p.id AND dv.status = 'CONFIRMED'
  ORDER BY (dv.customer_bp_id IS NULL) DESC,
           CASE WHEN dv.customer_bp_id IS NULL THEN dv.version END DESC NULLS LAST,
           dv.confirmed_at DESC NULLS LAST,
           dv.version DESC
  LIMIT 1
) ds ON true
LEFT JOIN app.material_types mt ON mt.id = ds.material_type_id
WHERE p.item_type = 'PRODUCT';

CREATE OR REPLACE VIEW analytics.v_materials WITH (security_invoker = true) AS
SELECT
  m.id, m.name->>'ja' AS name_ja, m.name->>'en' AS name_en,
  coalesce(mt.name->>'ja', mt.name->>'en') AS material_type_name,
  m.material_type_id, m.diameter_mm, m.length_mm,
  coalesce(sf.name->>'ja', sf.name->>'en') AS surface_finish_name,
  m.unit, m.manufacturer_model, m.is_active, m.created_at, m.updated_at
FROM app.items m
LEFT JOIN app.material_types mt ON mt.id = m.material_type_id
LEFT JOIN app.material_surface_finishes sf ON sf.code = m.surface_finish_code
WHERE m.item_type = 'MATERIAL';

-- 品目マスタそのもの（種別を分けずに読みたいとき）。
-- requires_* は製品の要求寸法（設計図の確定済みの版から — v_products と同じ選び方）。
-- 列名は据え置き（保存済みの Metabase の質問がこの形を見ている）。
CREATE OR REPLACE VIEW analytics.v_items WITH (security_invoker = true) AS
SELECT
  i.id, i.item_type, i.code,
  i.name->>'ja' AS name_ja, i.name->>'en' AS name_en,
  i.unit, i.currency, i.is_active,
  coalesce(reqmt.name->>'ja', reqmt.name->>'en') AS requires_material_type_name,
  ds.diameter_mm AS requires_diameter_mm, ds.length_mm AS requires_length_mm,
  coalesce(mt.name->>'ja', mt.name->>'en') AS material_type_name,
  i.diameter_mm, i.length_mm, i.manufacturer_model,
  i.created_at, i.updated_at
FROM app.items i
LEFT JOIN LATERAL (
  SELECT dv.material_type_id, dv.diameter_mm, dv.length_mm
  FROM app.design_versions dv
  WHERE dv.item_id = i.id AND dv.status = 'CONFIRMED'
  ORDER BY (dv.customer_bp_id IS NULL) DESC,
           CASE WHEN dv.customer_bp_id IS NULL THEN dv.version END DESC NULLS LAST,
           dv.confirmed_at DESC NULLS LAST,
           dv.version DESC
  LIMIT 1
) ds ON i.item_type = 'PRODUCT'
LEFT JOIN app.material_types mt    ON mt.id = i.material_type_id
LEFT JOIN app.material_types reqmt ON reqmt.id = ds.material_type_id;

CREATE OR REPLACE VIEW analytics.v_material_types WITH (security_invoker = true) AS
SELECT
  mt.id, mt.code, mt.name->>'ja' AS name_ja, mt.name->>'en' AS name_en,
  coalesce(mf.name->>'ja', mf.name->>'en') AS manufacturer_name,
  coalesce(gr.name->>'ja', gr.name->>'en') AS grade_name,
  coalesce(sh.name->>'ja', sh.name->>'en') AS shape_name,
  mt.is_active, mt.created_at, mt.updated_at
FROM app.material_types mt
LEFT JOIN app.material_manufacturers mf ON mf.code = mt.manufacturer_code
LEFT JOIN app.material_manufacturer_grades gr
       ON gr.manufacturer_code = mt.manufacturer_code AND gr.code = mt.grade_code
LEFT JOIN app.material_shapes sh ON sh.code = mt.shape_code;

CREATE OR REPLACE VIEW analytics.v_plants WITH (security_invoker = true) AS
SELECT
  pl.id, pl.code, pl.name->>'ja' AS name_ja, pl.name->>'en' AS name_en,
  pl.country_code,
  coalesce(rg.name->>'ja', rg.name->>'en') AS region_name,
  pl.is_active, pl.created_at, pl.updated_at
FROM app.plants pl
LEFT JOIN app.regions rg ON rg.id = pl.region_id;

CREATE OR REPLACE VIEW analytics.v_users WITH (security_invoker = true) AS
SELECT
  u.id, u.username, u.display_name, u.email, u."group", u.is_active,
  u.last_login_at, u.created_at, u.updated_at
FROM app.users u;

-- 利用者ごとの実効権限（1 行 = 1 人）。元は app.user_permission_summary
-- （マイグレーション 20261002090000）。配列は Metabase で読みにくいので
-- カンマ区切りの文字列に落とし、JSON（permissions）は出さない — 詳しく見るのは
-- ZU11 の仕事で、ここは「誰が何を持っているか」を横に並べて眺めるためのもの。
CREATE OR REPLACE VIEW analytics.v_user_permissions WITH (security_invoker = true) AS
SELECT
  s.user_id, s.username, s.display_name, s.is_active,
  array_to_string(s.roles, ', ')            AS roles,
  array_to_string(s.permission_codes, ', ') AS permission_codes,
  array_to_string(s.grants, ', ')           AS grants,
  s.grant_count, s.is_superuser
FROM app.user_permission_summary s;

CREATE OR REPLACE VIEW analytics.v_process_step_catalog WITH (security_invoker = true) AS
SELECT
  ps.id, ps.code, ps.name->>'ja' AS name_ja, ps.name->>'en' AS name_en,
  ps.category, ps.execution_location, ps.is_sync_capable, ps.is_inspection,
  ps.is_approval_step, ps.is_active
FROM app.process_step_catalog ps;

CREATE OR REPLACE VIEW analytics.v_inspection_templates WITH (security_invoker = true) AS
SELECT
  it.id, it.code, it.name->>'ja' AS name_ja, it.name->>'en' AS name_en,
  coalesce(ps.name->>'ja', ps.name->>'en') AS related_process_step_name,
  it.version, it.is_active, it.created_at, it.updated_at
FROM app.inspection_templates it
LEFT JOIN app.process_step_catalog ps ON ps.id = it.related_process_step_id;

CREATE OR REPLACE VIEW analytics.v_defect_types WITH (security_invoker = true) AS
SELECT
  dt.id, dt.code, dt.name->>'ja' AS name_ja, dt.name->>'en' AS name_en,
  dt.is_active, dt.sort_order
FROM app.defect_types dt;

-- =====================================================================
-- 表示通貨切替 (Display currency) — ダッシュボードの JPY / USD 切替用
-- =====================================================================
-- 金額カードを「表示通貨」フィルタ 1 つで JPY/USD 切替できるようにするための
-- 縦持ちビュー。1 行を表示通貨ごとに 2 行（JPY / USD）へ展開し、amount_disp に
-- 換算済み金額を持つ。**必ず display_currency で 1 通貨に絞って使う**（絞らずに
-- 合計すると二重計上）— ダッシュボード側は必須フィルタ（既定 JPY）で保証する。
-- アドホック探索は通常の v_order_lines / v_invoices（*_jpy / *_usd 列）を使うこと。

DROP VIEW IF EXISTS analytics.v_order_lines_disp CASCADE;
CREATE OR REPLACE VIEW analytics.v_order_lines_disp WITH (security_invoker = true) AS
SELECT
  ol.order_line_no, ol.order_no,
  ol.branch,
  ol.status, ol.customer_name, ol.sales_staff, ol.product_name,
  ol.quantity, ol.currency, ol.created_at,
  d.display_currency,
  CASE d.display_currency WHEN 'JPY' THEN ol.amount_jpy     ELSE ol.amount_usd     END AS amount_disp,
  CASE d.display_currency WHEN 'JPY' THEN ol.unit_price_jpy ELSE ol.unit_price_usd END AS unit_price_disp,
  ol.acceptance_status,  -- 請書状態（ダッシュボードの 状態（請書） フィルタ用）
  ol.order_date          -- 注文日（期間フィルタ・月次集計の基準）
FROM analytics.v_order_lines ol
CROSS JOIN (VALUES ('JPY'), ('USD')) AS d(display_currency);

DROP VIEW IF EXISTS analytics.v_invoices_disp CASCADE;
CREATE OR REPLACE VIEW analytics.v_invoices_disp WITH (security_invoker = true) AS
SELECT
  i.invoice_no, i.status, i.customer_name, i.customer_branch_name, i.sales_staff,
  i.currency, i.issued_at, i.created_at,
  d.display_currency,
  CASE d.display_currency WHEN 'JPY' THEN i.total_amount_jpy ELSE i.total_amount_usd END AS total_amount_disp
FROM analytics.v_invoices i
CROSS JOIN (VALUES ('JPY'), ('USD')) AS d(display_currency);

-- =====================================================================
-- フォーム (GF11) — 利用者が項目を組むので、列は固定できない
-- =====================================================================
--
-- 普通の業務表と違い、フォームは**項目そのものが利用者定義**なので「1 列 = 1 項目」の
-- 横長ビューは作れない（フォームごとに列が変わる）。そこで **1 行 = 1 回答 × 1 項目**の
-- 縦持ちで公開する。Metabase 側はスキーマを知らなくても
-- 「field_label で group by して value_text を数える」だけで集計できる。
--
-- 回答者は forms.respondent_visibility を尊重する。アプリが「回答者を表示しない」と
-- 約束したフォームは、BI からも辿れないようにする（ここを素通しにすると、
-- 画面で隠した意味が無くなる）。

CREATE OR REPLACE VIEW analytics.v_forms WITH (security_invoker = true) AS
SELECT
  f.code AS form_code,
  f.title AS form_title,
  CASE f.kind WHEN 'REQUEST' THEN '申請・報告' ELSE 'アンケート' END AS form_kind,
  f.status,
  CASE f.respondent_visibility WHEN 'HIDDEN' THEN '表示しない' ELSE '表示する' END
    AS respondent_visibility,
  f.approval_enabled,
  f.allow_multiple,
  f.current_version AS form_version,
  f.opens_at,
  f.closes_at,
  cu.display_name AS created_by_name,
  f.created_at,
  f.updated_at,
  (SELECT count(*) FROM app.form_responses r
    WHERE r.form_id = f.id AND r.status <> 'DRAFT') AS response_count
FROM app.forms f
LEFT JOIN app.users cu ON cu.id = f.created_by;

CREATE OR REPLACE VIEW analytics.v_form_responses WITH (security_invoker = true) AS
SELECT
  r.response_number AS response_no,
  r.record_no,
  f.code AS form_code,
  f.title AS form_title,
  CASE f.kind WHEN 'REQUEST' THEN '申請・報告' ELSE 'アンケート' END AS form_kind,
  r.status,
  r.version AS form_version,
  -- 「回答者を表示しない」フォームでは名前を出さない（アプリと同じ約束）。
  CASE WHEN f.respondent_visibility = 'SHOWN' THEN u.display_name END AS respondent_name,
  r.submitted_at,
  r.approved_at,
  r.rejected_at,
  r.created_at,
  r.updated_at
FROM app.form_responses r
JOIN app.forms f ON f.id = r.form_id
LEFT JOIN app.users u ON u.id = r.submitted_by
WHERE r.status <> 'DRAFT';

CREATE OR REPLACE VIEW analytics.v_form_answers WITH (security_invoker = true) AS
SELECT
  r.response_number AS response_no,
  r.record_no,
  f.code AS form_code,
  f.title AS form_title,
  r.status,
  CASE WHEN f.respondent_visibility = 'SHOWN' THEN u.display_name END AS respondent_name,
  r.submitted_at,
  r.created_at,
  fld.field_key,
  fld.field_label,
  fld.field_type,
  fld.field_order,
  val.value_text,
  -- 数値・日付は型を分けて出す（Metabase が文字列のまま扱うと集計も並べ替えもできない）
  CASE WHEN fld.field_type = 'number' AND val.value_text ~ '^-?[0-9]+(\.[0-9]+)?$'
       THEN val.value_text::numeric END AS value_number,
  CASE WHEN fld.field_type = 'date' AND val.value_text ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'
       THEN val.value_text::date END AS value_date,
  -- 複数選択・添付・サブテーブルは「いくつ入っているか」も出す
  CASE WHEN jsonb_typeof(r.answers -> fld.field_key) = 'array'
       THEN jsonb_array_length(r.answers -> fld.field_key) END AS value_count
FROM app.form_responses r
JOIN app.forms f ON f.id = r.form_id
LEFT JOIN app.users u ON u.id = r.submitted_by
-- 回答は「回答した時点の版」の項目で読む。あとから項目を消しても過去の回答は読める。
JOIN app.form_versions v ON v.form_id = r.form_id AND v.version = r.version
CROSS JOIN LATERAL (
  SELECT
    e->>'key' AS field_key,
    coalesce(e->'label'->>'ja', e->'label'->>'en', e->>'key') AS field_label,
    e->>'type' AS field_type,
    coalesce((e->>'order')::int, 0) AS field_order
  FROM jsonb_array_elements(v.schema) AS e
) fld
CROSS JOIN LATERAL (
  SELECT CASE jsonb_typeof(r.answers -> fld.field_key)
    WHEN 'string' THEN r.answers ->> fld.field_key
    WHEN 'number' THEN r.answers ->> fld.field_key
    -- 業務データ検索は保存済みのラベルを出す（id は人が読めない）
    WHEN 'object' THEN coalesce(
      r.answers -> fld.field_key ->> 'label',
      r.answers -> fld.field_key ->> 'id')
    WHEN 'array' THEN (
      SELECT string_agg(
        CASE jsonb_typeof(x)
          WHEN 'string' THEN x #>> '{}'
          WHEN 'object' THEN coalesce(x ->> 'label', x ->> 'id')
          ELSE NULL END, ', ')
      FROM jsonb_array_elements(r.answers -> fld.field_key) AS x)
    ELSE NULL
  END AS value_text
) val
WHERE r.status <> 'DRAFT'
  -- 表示専用の項目は値を持たない
  AND fld.field_type <> 'related';


-- ─── 書類メールの送付（_specs/feature/06-document-dispatch.md §3・§5） ───────
--
-- 1 行 = メール 1 通。宛先はマスク済みの表示だけ（相関キー・開封のトークンは
-- 出さない）。first_* は社外での最初の出来事の時刻 — 開封（推定）は送付の行に、
-- それ以外はリンクに結びつく。段（stage）の決め方は nextjs-web の
-- lib/dispatch-status-core.ts dispatchStage と同じ順序（ここは書類ではなく 1 通ごと）。
DROP VIEW IF EXISTS analytics.v_document_mail_deliveries CASCADE;
CREATE VIEW analytics.v_document_mail_deliveries WITH (security_invoker = true) AS
SELECT
  d.id,
  d.resource_type                          AS document_type,
  split_part(d.resource_id, '/', 2)        AS document_number,
  split_part(d.resource_id, '/', 1)        AS company_code,
  d.recipient_masked,
  d.is_cc,
  d.status,
  d.failure_reason,
  d.sent_at,
  u.display_name                           AS sent_by_name,
  d.open_count,
  (SELECT min(l.created_at) FROM app.portal_access_logs l
    WHERE l.delivery_id = d.id AND l.action = 'MAIL_OPEN')                         AS first_mail_open_at,
  (SELECT min(l.created_at) FROM app.portal_access_logs l
    WHERE l.link_id = d.link_id AND l.action IN ('LINK_OPEN', 'OTP_SENT'))        AS first_link_open_at,
  (SELECT min(l.created_at) FROM app.portal_access_logs l
    WHERE l.link_id = d.link_id AND l.action = 'VERIFIED')                        AS first_verified_at,
  (SELECT min(l.created_at) FROM app.portal_access_logs l
    WHERE l.link_id = d.link_id AND l.action = 'VIEW')                            AS first_view_at,
  (SELECT min(l.created_at) FROM app.portal_access_logs l
    WHERE l.link_id = d.link_id AND l.action IN ('PDF_VIEW', 'DOWNLOAD'))         AS first_pdf_at,
  (SELECT count(*) FROM app.portal_access_logs l
    WHERE l.link_id = d.link_id AND l.action IN ('OTP_FAILED', 'OTP_LOCKED'))     AS otp_failures,
  (SELECT count(*) FROM app.portal_access_logs l
    WHERE l.link_id = d.link_id
      AND l.action IN ('DENIED_EXPIRED', 'DENIED_REVOKED', 'DENIED_EXHAUSTED'))   AS denied_attempts
FROM app.document_mail_deliveries d
LEFT JOIN app.users u ON u.id = d.sent_by;

-- 1 行 = 社外での出来事 1 件（書類単位で集計するため）。IP・ブラウザ・
-- アカウントは出さない。
DROP VIEW IF EXISTS analytics.v_document_mail_events CASCADE;
CREATE VIEW analytics.v_document_mail_events WITH (security_invoker = true) AS
SELECT
  l.id,
  l.created_at                       AS occurred_at,
  l.action,
  l.resource_type                    AS document_type,
  split_part(l.resource_id, '/', 2)  AS document_number,
  split_part(l.resource_id, '/', 1)  AS company_code,
  l.delivery_id,
  l.link_id
FROM app.portal_access_logs l
WHERE l.resource_type IN ('quotes', 'order_acceptances', 'delivery_notes', 'invoices');

COMMIT;
