#!/usr/bin/env python3
"""Metabase「CKK 業務」データソース（app スキーマ）の表示名を日本語化する SQL を生成する。

生の DB 名の自動整形（Order Acceptances / Unit Price …）ではなく、意味の分かる
日本語ラベルに揃える。テーブル名・列名の対応表がこのファイルの唯一の正で、
出力 `metabase-business-ja.sql`（冪等）を Metabase アプリ DB に適用する。

  python3 gen-business-ja.py > metabase-business-ja.sql

対応は _specs/tables.md / _specs/design.md の用語集に準拠。列名はこの DB 内で
概ね同義（created_at はどこでも「作成日時」）なので列名だけをキーに全テーブルへ
当て、意味が分かれる少数の列はテーブル横断でも通じる語を選ぶ。
"""

# ─── テーブル表示名（app スキーマ 108 表） ───────────────────────────
TABLES = {
    # 承認
    "approval_delegates": "承認代理設定",
    "approval_flow_steps": "承認フロー段",
    "approval_flows": "承認フロー定義",
    "approval_group_members": "承認グループメンバー",
    "approval_groups": "承認グループ",
    "approval_records": "承認記録",
    "approval_request_approvers": "承認依頼の承認者",
    "approval_requests": "承認依頼",
    # 監査・システム
    "audit_logs": "監査ログ",
    "feature_flags": "フィーチャーフラグ",
    "files": "ファイル",
    "system_settings": "システム設定",
    "numbering_sequences": "採番シーケンス",
    "document_sequences": "書類番号の連番（自社法人×会計年度）",
    "own_companies": "自社法人",
    "outsource_orders": "外注依頼",
    "match_aliases": "照合エイリアス（学習）",
    "notifications": "通知",
    "push_subscriptions": "プッシュ購読",
    "user_notification_settings": "通知設定",
    "user_home_settings": "ホーム画面設定",
    "link_blacklist": "リンク除外",
    "link_index": "リンク索引",
    "file_folder_grants": "フォルダ権限",
    "document_attachments": "書類添付",
    "document_memos": "書類メモ",
    "document_memo_revisions": "書類メモ改訂",
    # 認証・権限
    "users": "ユーザー",
    "roles": "ロール",
    "role_permission_relation": "ロール権限割当",
    "user_role_relation": "ユーザーロール割当",
    "permissions": "権限コード",
    "user_plants": "ユーザー所属拠点",
    # 取引先
    "business_partners": "取引先",
    "bp_contacts": "取引先担当者",
    "bp_customer_attrs": "顧客属性",
    "bp_end_user_attrs": "最終需要家属性",
    "bp_vendor_attrs": "仕入先・外注先属性",
    "bp_role_assignments": "取引先ロール割当",
    "bp_sales_reps": "営業担当",
    # 拠点・場所
    "plants": "拠点",
    "regions": "地域",
    "work_locations": "作業場所",
    "work_location_groups": "作業場所グループ",
    "storage_locations": "保管場所",
    "storage_shelves": "保管棚",
    # 素材・製品マスタ
    "material_manufacturers": "素材メーカー",
    "material_manufacturer_grades": "メーカー材種",
    "material_shapes": "素材形状",
    "material_kinds": "素材種類",
    "material_types": "材種",
    "material_diameters": "素材直径",
    "material_surface_finishes": "黒皮・研磨区分",
    "material_length_variants": "素材全長",
    "material_type_prices": "材種既定単価",
    "materials": "素材",
    "products": "製品",
    "currencies": "通貨マスタ",
    # 工程マスタ
    "process_step_catalog": "工程マスタ",
    "process_step_exec_dependencies": "工程実行依存",
    "process_step_use_dependencies": "工程使用依存",
    "product_process_routes": "製品工程ルート",
    "product_process_route_versions": "工程ルート版",
    "product_process_route_version_steps": "工程ルート版の工程",
    # 検査・不良
    "inspection_templates": "検査表テンプレート",
    "inspection_template_items": "検査表テンプレート項目",
    "inspection_records": "検査記録",
    "inspection_record_items": "検査記録項目",
    "defect_types": "不良種類",
    "defect_records": "不良記録",
    # 試算・価格・見積
    "estimates": "価格試算",
    "price_list_entries": "価格表エントリ",
    "price_list_variants": "価格表バリアント",
    "price_list_tiers": "価格表数量段階",
    "price_list_discounts": "価格表値引き",
    "quotes": "見積書",
    "quote_items": "見積明細",
    # 受注
    "order_acceptances": "注文請書",
    "order_lines": "注文明細",
    "design_requests": "設計依頼",
    "design_files": "設計ファイル",
    # 指示書・工程実行
    "work_orders": "指示書",
    "work_order_order_lines": "指示書・注文明細割当",
    "work_order_steps": "指示書工程",
    "work_order_step_links": "工程分岐・合流",
    "work_order_step_plans": "工程作業計画",
    "work_order_step_actuals": "工程作業実績",
    "work_order_inspection_templates": "指示書検査表",
    "work_order_flow_changes": "工程フロー変更",
    # 在庫
    "product_inventory": "製品在庫",
    "material_inventory": "素材在庫",
    "inventory_reservations": "在庫予約",
    "inventory_transactions": "在庫トランザクション",
    # 購買
    "purchase_requests": "購買依頼",
    "purchase_request_items": "購買依頼明細",
    "material_purchase_orders": "素材発注書",
    "material_purchase_order_items": "素材発注明細",
    "material_receipts": "素材入荷",
    # 出荷・請求
    "delivery_orders": "出荷書",
    "delivery_order_items": "出荷明細",
    "delivery_notes": "納品書",
    "delivery_note_items": "納品明細",
    "invoices": "請求書",
    "invoice_items": "請求明細",
    "billing_closings": "締日処理",
    # キオスク
    "kiosk_cards": "QRカード",
    "kiosk_devices": "キオスク端末",
    "kiosk_device_locations": "端末フロア配置",
    "kiosk_device_logs": "端末ログ",
    "kiosk_floor_maps": "フロアマップ",
    "kiosk_link_requests": "端末リンク要求",
    "kiosk_sessions": "キオスクセッション",
}

# ─── 列表示名 ────────────────────────────────────────────────────────
# 列名 → 意味の日本語。この DB では同名列はほぼ同義なので列名だけをキーに
# 全テーブルへ当てる。金額列は「(税抜)」等は付けず素直な語にする。
COLS = {
    # 主キー・共通メタ
    "id": "ID",
    "created_at": "作成日時",
    "updated_at": "更新日時",
    "created_by": "作成者",
    "updated_by": "更新者",
    "deactivated_at": "無効化日時",
    "deactivate_at": "無効化予定",
    "archived_at": "アーカイブ日時",
    "archived_by": "アーカイブ者",
    "edited_at": "編集日時",
    "edited_by": "編集者",
    "sort_order": "並び順",
    "is_active": "有効",
    "is_system": "システム",
    "is_enabled": "有効",
    "is_locked": "ロック中",
    "is_primary": "主",
    "is_required": "必須",
    "is_latest": "最新",
    "notes": "備考",
    "note": "備考",
    "description": "説明",
    "comment": "コメント",
    "status": "状態",
    "type": "種別",
    "kind": "種別",
    "category": "カテゴリ",
    "code": "コード",
    "name": "名称",
    "name_kana": "名称カナ",
    "short_name": "略称",
    "display_name": "表示名",
    "label": "ラベル",
    "title": "役職・タイトル",
    "value": "値",
    "content": "内容",
    "message": "メッセージ",
    "reason": "理由",
    "history": "履歴",
    "settings": "設定",
    "options": "選択肢",
    "payload": "ペイロード",
    "result": "結果",
    "input": "入力",
    "spec": "仕様",
    "error": "エラー",
    "locale": "ロケール",
    "url": "URL",
    "path_prefix": "パス接頭辞",
    "link_path": "リンクパス",
    "legacy_key": "旧キー",
    "source": "取得元",
    "parent_id": "親ID",
    "key": "キー",
    "type_key": "種別キー",
    "settings_code": "設定コード",
    "group": "グループ",
    "groups": "グループ",
    "starred": "お気に入り",
    "record_style": "表示スタイル",
    # 人・所属
    "user_id": "ユーザー",
    "username": "ユーザー名",
    "employee_id": "従業員",
    "owner_id": "所有者",
    "owner_type": "所有者種別",
    "email": "メールアドレス",
    "phone": "電話番号",
    "fax": "FAX番号",
    "website": "ウェブサイト",
    "department": "部署",
    "contact_person": "担当者",
    "address": "住所",
    "postal_code": "郵便番号",
    "country_code": "国コード",
    "region_id": "地域",
    "avatar_file_id": "アバター画像",
    "avatar_thumb_file_id": "アバターサムネイル",
    "last_login_at": "最終ログイン",
    "last_seen_at": "最終確認日時",
    "last_activity_at": "最終操作日時",
    "last_used_at": "最終使用日時",
    "last_ip_address": "最終IPアドレス",
    "user_agent": "ユーザーエージェント",
    "hostname": "ホスト名",
    # 取引先・営業担当
    "bp_id": "取引先",
    "bp_code": "取引先コード",
    "customer_bp_id": "顧客",
    "customer_branch_bp_id": "顧客支店",
    "supplier_bp_id": "仕入先",
    "ship_to_bp_id": "出荷先",
    "recipient_bp_id": "納品先",
    "recipient_branch_bp_id": "納品先支店",
    "end_user_bp_id": "最終需要家",
    "billing_bp_id": "請求先",
    "customer_code": "顧客コード",
    "vendor_code": "仕入先コード",
    "vendor_type": "仕入先種別",
    "sales_rep_id": "営業担当",
    "customer_order_ref": "顧客注文書番号",
    "credit_limit": "与信限度額",
    "closing_day": "締日",
    "payment_day": "支払日",
    "payment_terms_days": "支払サイト(日)",
    "invoice_method": "請求方法",
    "tax_type": "課税区分",
    "tax_number": "法人番号",
    "industry": "業種",
    "is_consignment": "委託先",
    "role": "ロール",
    "bank_name": "銀行名",
    "bank_branch": "支店名",
    "bank_account_type": "口座種別",
    "bank_account_number": "口座番号",
    "lead_time_days": "リードタイム(日)",
    "match_names": "照合名",
    "match_names_auto": "照合名(自動)",
    "alias": "エイリアス",
    "alias_key": "照合キー",
    "hit_count": "自動確定回数",
    "use_count": "使用回数",
    # 権限・承認
    "role_id": "ロール",
    "rolename": "ロール名",
    "permission_code": "権限コード",
    "action": "アクション",
    "scope": "スコープ",
    "scope_values": "スコープ対象",
    "assigned_at": "割当日時",
    "assigned_by": "割当者",
    "approval_request_id": "承認依頼",
    "approver_id": "承認者",
    "acted_at": "実施日時",
    "acted_by": "実施者",
    "delegate_id": "代理者",
    "delegator_id": "被代理者",
    "delegate_for_id": "被代理者",
    "group_id": "グループ",
    "step_no": "段番号",
    "step_count": "総段数",
    "mode": "承認モード",
    "flow_snapshot": "フロースナップショット",
    "approval_status": "承認状態",
    "approval_min_rank": "必要役職",
    "is_approval_step": "承認工程",
    "requested_at": "依頼日時",
    "requested_by": "依頼者",
    "approved_at": "承認日時",
    "approved_by": "承認者",
    "rejected_at": "差戻日時",
    "rejected_by": "差戻者",
    "reject_reason": "差戻理由",
    "resolved_at": "解決日時",
    "resolved_by": "解決者",
    # 監査
    "table_name": "テーブル名",
    "record_id": "レコードID",
    "before_data": "変更前",
    "after_data": "変更後",
    "kiosk_device_id": "キオスク端末",
    "target_type": "対象種別",
    "target_id": "対象ID",
    "reference_type": "参照種別",
    "reference_id": "参照ID",
    "source_file_id": "元ファイル",
    # 素材・製品
    "material_id": "素材",
    "material_type_id": "材種",
    "manufacturer_code": "メーカーコード",
    "grade_code": "材種コード",
    "shape_code": "形状コード",
    "kind_code": "種類コード",
    "diameter_code": "直径コード",
    "diameter_mm": "直径(mm)",
    "nominal_diameter_mm": "呼び径(mm)",
    "length_mm": "全長(mm)",
    "length_variant_code": "全長コード",
    "surface_finish_code": "黒皮研磨コード",
    "manufacturer_model": "メーカー型式",
    "custom_label": "カスタム識別",
    "product_id": "製品",
    "product_text": "製品(原文)",
    "unit": "単位",
    "design_file_id": "設計ファイル",
    "design_request_id": "設計依頼",
    "file_id": "ファイル",
    "version": "版",
    # 工程
    "process_step_id": "工程",
    "depends_on_step_id": "依存工程",
    "related_process_step_id": "関連工程",
    "relation": "関係",
    "is_negation": "排他条件",
    "is_sync_capable": "同期可",
    "is_inspection": "検査工程",
    "execution_location": "実施場所区分",
    "route_id": "工程ルート",
    "route_version_id": "工程ルート版",
    "step_id": "工程",
    "quantity_tracking": "数量トラッキング",
    "default_work_hours": "既定作業時間",
    # 検査・不良
    "inspection_template_id": "検査表テンプレート",
    "inspection_record_id": "検査記録",
    "template_id": "テンプレート",
    "template_item_id": "テンプレート項目",
    "item_name": "検査項目",
    "measured_value": "実測値",
    "measured_values": "実測値",
    "tolerance_min": "許容下限",
    "tolerance_max": "許容上限",
    "goal_value": "目標値",
    "accept_bool": "合否(真偽)",
    "accept_options": "合格条件",
    "is_pass": "合否",
    "input_type": "入力種別",
    "sampling_mode": "抜取方式",
    "sampling_value": "抜取値",
    "inspected_count": "検査数",
    "passed_count": "合格数",
    "defect_type_id": "不良種類",
    "defect_reasons": "不良理由",
    "recorded_at": "記録日時",
    "recorded_by": "記録者",
    # 試算・価格・見積
    "tool_type": "工具種",
    # 旧番号の部品（PREFIX-YYYYMM-NNNNN）。新しい行は NULL — 番号設計 PR-C 以降は
    # 下の fiscal_year / doc_seq / doc_number が正。analytics ビューの seq は doc_seq。
    "year_month": "年月",
    "seq": "連番",
    # 書類番号（PREFIX-FFFF-NNNNN。自社法人 × 会計年度の連番を DB が払い出す）
    "fiscal_year": "会計年度",
    "doc_seq": "年度内連番",
    "doc_number": "書類番号",
    "doc_ref": "書類参照（法人コード/書類番号）",
    "legacy_number": "旧番号",
    "line_number": "注文明細番号",
    "line_ref": "注文明細参照（法人コード/明細番号）",
    "own_company_id": "発行会社ID",
    "last_seq": "最終連番",
    "reference_unit_price": "参照単価",
    "reference_date": "参照日",
    "reference_overridden": "参照単価上書き",
    "registered_at": "登録日時",
    "entry_year_month": "エントリ年月",
    "entry_seq": "エントリ連番",
    "estimate_year_month": "価格試算年月",
    "estimate_seq": "価格試算連番",
    "base_unit_price": "基準単価",
    "order_type": "注文種別",
    "valid_from": "有効開始",
    "valid_until": "有効終了",
    "variant_id": "バリアント",
    "min_quantity": "数量下限",
    "max_quantity": "数量上限",
    "multiplier": "倍率",
    "price_override": "上書き単価",
    "price_list_tier_id": "数量段階",
    "discount_type": "値引き種別",
    "discount_label": "値引きラベル",
    "discount_amount": "値引き額",
    "quote_year_month": "見積年月",
    "quote_seq": "見積連番",
    "quantity": "数量",
    "unit_price": "単価",
    "amount": "金額",
    "rate_per_100_jpy": "レート(100円あたり)",
    "subtotal": "小計",
    "tax_amount": "消費税額",
    "total_amount": "合計金額",
    "currency": "通貨",
    "delivery_date": "納期",
    "valid_until_date": "有効期限",
    # 受注
    "acceptance_year_month": "注文請書年月",
    "acceptance_seq": "注文請書連番",
    "order_date": "注文日",
    "branch": "枝番",
    "assigned_plant_id": "担当拠点",
    "shipping_work_location_id": "出荷作業場所",
    "order_doc_file_id": "注文書PDF",
    "lot_number": "ロット番号",
    "confirmed_at": "確定日時",
    "cancelled_at": "キャンセル日時",
    "cancelled_by": "キャンセル者",
    "cancel_reason": "キャンセル理由",
    "trigger": "トリガー",
    "request_number": "依頼番号",
    "extracted": "抽出済",
    "extract_error": "抽出エラー",
    # 指示書・工程実行
    "work_order_id": "指示書",
    "work_order_number": "指示書番号(ロット)",
    "work_order_step_id": "指示書工程",
    "order_line_id": "注文明細",
    "planned_quantity": "予定数量",
    "storage_location_id": "保管場所",
    "source_work_order_id": "コピー元指示書",
    "started_at": "開始日時",
    "started_by": "開始者",
    "completed_at": "完了日時",
    "completed_by": "完了者",
    "input_quantity": "受入数",
    "output_success_quantity": "良品数",
    "output_defect_semi_finished": "半製品数",
    "output_defect_scrap": "廃棄数",
    "output_defect_rework": "工程分岐数",
    "received_quantity": "受入数量",
    "branch_stock_disposition": "分岐在庫区分",
    "is_semi_finished": "半製品",
    "session_locked_by": "セッションロック者",
    "session_locked_at": "セッションロック日時",
    "source_step_id": "分岐元工程",
    "target_step_id": "合流先工程",
    "routed_quantity": "経路数量",
    "plant_id": "拠点",
    "from_plant_id": "出荷元拠点",
    "work_location_id": "作業場所",
    "planned_date": "予定日",
    "planned_start_at": "予定開始",
    "planned_end_at": "予定終了",
    "planned_work_hours": "予定作業時間",
    "work_hours": "作業時間",
    "worked_date": "作業日",
    # 価格試算の原価（v_estimates / v_estimate_cost_items）
    "estimate_unit_price": "見積単価", "minimum_price": "最低単価",
    "cost_total": "原価合計", "gross_margin": "粗利",
    "item_order": "評価順", "criterion_id": "計算基準ID", "criterion_name": "計算基準",
    "criterion_role": "計算基準の役割", "is_cost": "原価",
    "cost_only": "原価のみ",
    "outsource_requested_at": "外注依頼日",
    "outsource_expected_at": "外注入荷予定日",
    "outsource_received_at": "外注入荷日",
    "outsource_cost": "外注費",
    # 在庫
    "inventory_type": "在庫種別",
    "inventory_id": "在庫",
    "reserved_quantity": "予約数量",
    "reserved_at": "予約日時",
    "released_at": "解除日時",
    "transaction_type": "取引種別",
    "location": "ロケーション",
    "location_id": "場所",
    "shelf_id": "棚",
    "capacity": "収容数",
    # 購買
    "purchase_order_id": "発注書",
    "purchase_order_item_id": "発注明細",
    "po_number": "発注番号",
    "purchase_date": "発注日",
    "ordered_at": "発注日時",
    "ordered_by": "発注者",
    "received_at": "入荷日",
    "expected_at": "入荷予定日",
    "request_id": "依頼",
    "desired_at": "希望日",
    # 出荷・請求
    "delivery_order_id": "出荷書",
    "delivery_order_year_month": "出荷書年月",
    "delivery_order_seq": "出荷書連番",
    "shipped_at": "出荷日時",
    "delivery_method": "納品方法",
    "delivery_note_year_month": "納品書年月",
    "delivery_note_seq": "納品書連番",
    "include_price": "価格記載",
    "delivered_at": "納品日時",
    "invoice_year_month": "請求書年月",
    "invoice_seq": "請求書連番",
    "billing_period_from": "請求期間(自)",
    "billing_period_to": "請求期間(至)",
    "issued_at": "発行日時",
    "due_date": "支払期限",
    "sent_at": "送付日時",
    "pdf_file_id": "PDF",
    "accounting_exported_at": "会計連携日時",
    "closing_date": "締日",
    "processed_at": "処理日時",
    "processed_by": "処理者",
    # ファイル
    "storage_key": "ストレージキー",
    "filename": "ファイル名",
    "mime_type": "MIMEタイプ",
    "size_bytes": "サイズ(バイト)",
    "uploaded_by": "アップロード者",
    # 採番
    "prefix": "接頭辞",
    "last_year_month": "最終年月",
    "last_sequence": "最終連番",
    # 通知
    "is_read": "既読",
    "read_at": "既読日時",
    "email_enabled": "メール通知",
    "push_enabled": "プッシュ通知",
    "endpoint": "エンドポイント",
    "p256dh": "公開鍵(p256dh)",
    "auth": "認証キー",
    "purpose": "用途",
    "expires_at": "有効期限",
    # キオスク
    "card_id": "カード",
    "device_id": "端末",
    "device_public_key": "端末公開鍵",
    "device_token_hash": "端末トークンハッシュ",
    "device_token_expires_at": "端末トークン期限",
    "fingerprint": "フィンガープリント",
    "pin_hash": "PINハッシュ",
    "pin_set_at": "PIN設定日時",
    "pin_last_verified_at": "PIN最終確認",
    "pin_failed_attempts": "PIN失敗回数",
    "pin_locked_until": "PINロック解除",
    "max_active_sessions": "最大同時セッション",
    "max_active_sessions": "最大同時セッション",
    "activated_at": "有効化日時",
    "activated_by": "有効化者",
    "linked_at": "リンク日時",
    "revoked_at": "失効日時",
    "revoked_by": "失効者",
    "floor_map_id": "フロアマップ",
    "map_x": "マップX",
    "map_y": "マップY",
    "latitude": "緯度",
    "longitude": "経度",
    "accuracy_m": "精度(m)",
    "ended_at": "終了日時",
    "password_hash": "パスワードハッシュ",
    # 表示・書式設定（ホーム/通知設定など）
    "date_format": "日付書式",
    "time_format": "時刻書式",
    "time_zone": "タイムゾーン",
    "allow_manual_override": "手動上書き許可",
    "can_write": "書込可",
    "pattern": "パターン",
    "plain_text": "本文",
    "memo_id": "メモ",
    "extracted": "抽出済",
}


# ─── フリーフォーム JSON 列（BI で展開しない） ──────────────────────
# Metabase は JSON 列を子フィールドへ自動展開する。監査差分や試算結果のような
# 構造化ブロブは展開すると項目一覧を汚すだけなので unfolding を切る。
# 一方 { ja, en } 多言語列は ja/en の 2 葉だけなので展開を残し、葉に和名を付ける。
BLOB_JSON = [
    "after_data", "before_data", "input", "result", "spec", "history",
    "payload", "flow_snapshot", "options", "settings", "content",
    "measured_values", "defect_reasons",
]


# ─── analytics スキーマ（レポート用ビュー層）の表示名 ───────────────
# analytics.v_* は shared-db/sql/analytics-views.sql で作る名前解決済みビュー。
# 列は英 snake_case なので、ここで日本語表示名を付ける。共通列（status /
# created_at / quantity …）は上の COLS を流用し、ビュー固有の解決名列だけ
# ANALYTICS_COLS で足す（適用時に {**COLS, **ANALYTICS_COLS} で合成）。
ANALYTICS_TABLES = {
    "v_estimates": "価格試算", "v_estimate_cost_items": "価格試算の計算基準別内訳",
    "v_price_list_entries": "価格表",
    "v_price_list_variants": "価格表バリアント", "v_quotes": "見積書",
    "v_quote_items": "見積明細", "v_order_acceptances": "注文請書",
    "v_order_lines": "注文明細", "v_design_requests": "設計依頼",
    "v_purchase_requests": "購買依頼", "v_purchase_request_items": "購買依頼明細",
    "v_material_purchase_orders": "素材発注書",
    "v_material_purchase_order_items": "素材発注明細",
    "v_material_receipts": "素材入荷", "v_work_orders": "指示書",
    "v_work_order_steps": "指示書工程", "v_work_order_step_plans": "工程作業計画",
    "v_work_order_step_actuals": "工程作業実績", "v_inspection_records": "検査記録",
    "v_defect_records": "不良記録", "v_product_inventory": "製品在庫",
    "v_material_inventory": "素材在庫", "v_item_inventory": "在庫（統合）",
    "v_wip_inventory": "仕掛品在庫", "v_wip_states": "加工状態",
    "v_inventory_reservations": "在庫予約",
    "v_inventory_transactions": "在庫取引", "v_delivery_orders": "出荷書",
    "v_delivery_order_items": "出荷明細", "v_delivery_notes": "納品書",
    "v_delivery_note_items": "納品明細", "v_invoices": "請求書",
    "v_invoice_items": "請求明細", "v_billing_closings": "締日処理",
    "v_approval_requests": "承認依頼", "v_approval_records": "承認記録",
    "v_business_partners": "取引先", "v_products": "製品", "v_materials": "素材",
    "v_material_types": "材種", "v_plants": "拠点", "v_users": "従業員",
    "v_user_permissions": "従業員の権限",
    "v_process_step_catalog": "工程マスタ", "v_inspection_templates": "検査表テンプレート",
    "v_defect_types": "不良種類", "v_currencies": "通貨マスタ",
    "v_order_lines_disp": "注文明細(表示通貨別)", "v_invoices_disp": "請求書(表示通貨別)",
    # フォーム (GF11)。項目が利用者定義なので、回答は縦持ち（1 行 = 1 回答 × 1 項目）。
    "v_forms": "フォーム", "v_form_responses": "フォーム回答",
    "v_form_answers": "フォーム回答明細",
    # 書類メールの送付（_specs/feature/06-document-dispatch.md §5）
    "v_document_mail_deliveries": "書類メールの送付", "v_document_mail_events": "書類メールの社外での出来事",
}

ANALYTICS_COLS = {
    # 書類メールの送付
    "document_type": "書類種別", "document_number": "書類番号", "recipient_masked": "宛先（伏せ字）",
    "is_cc": "CC", "failure_reason": "失敗の理由", "sent_by_name": "送付者", "open_count": "開封（推定）回数",
    "first_mail_open_at": "最初の開封（推定）", "first_link_open_at": "最初にリンクを開いた日時",
    "first_verified_at": "最初の本人確認", "first_view_at": "最初の閲覧", "first_pdf_at": "最初に PDF を開いた日時",
    "otp_failures": "確認コードの失敗回数", "denied_attempts": "使えないリンクへの試行回数",
    "occurred_at": "発生日時", "delivery_id": "送付 ID", "link_id": "リンク ID",
    # 導出書類番号
    "estimate_no": "価格試算番号", "price_list_no": "価格表番号", "quote_no": "見積番号",
    "order_no": "注文番号", "order_line_no": "注文明細番号",
    "order_line_nos": "注文明細番号(一覧)", "work_order_no": "指示書番号",
    "delivery_order_no": "出荷書番号", "delivery_no": "納品番号", "invoice_no": "請求番号",
    "lot_number": "ロット番号",
    # 発行した自社法人のコード（番号は法人ごとに 00001 から — 番号 + これで一意）
    "company_code": "発行会社コード",
    # 解決した名前（人）
    "sales_staff": "営業担当", "created_by_name": "作成者", "approved_by_name": "承認者",
    "requested_by_name": "依頼者", "ordered_by_name": "発注者", "processed_by_name": "処理者",
    "recorded_by_name": "記録者", "worker_name": "作業者", "assignee_name": "担当者",
    "approver_name": "承認者", "delegate_for_name": "被代理者",
    # 解決した名前（取引先・マスタ）
    "customer_name": "顧客名", "customer_branch_name": "顧客支店名", "ship_to_name": "出荷先名",
    "end_user_name": "需要家名", "recipient_name": "納品先名", "recipient_branch_name": "納品先支店名",
    "supplier_name": "仕入先名", "product_name": "製品名", "material_name": "素材名",
    "material_type_name": "材種名", "process_step_name": "工程名", "process_category": "工程カテゴリ",
    "plant_name": "拠点名", "from_plant_name": "出荷元拠点", "assigned_plant_name": "担当拠点",
    "storage_location_name": "保管場所", "work_location_name": "作業場所",
    "template_name": "検査表", "related_process_step_name": "関連工程",
    "defect_type_name": "不良種類", "approval_group_name": "承認グループ",
    "manufacturer_name": "メーカー", "grade_name": "材種グレード", "shape_name": "形状",
    "surface_finish_name": "黒皮研磨", "region_name": "地域",
    # 多言語マスタの分割列
    "name_ja": "名称(日本語)", "name_en": "名称(英語)",
    # 仕掛品（途中まで加工して在庫に置いた品 — v_wip_inventory ほか在庫ビュー）
    "wip_state": "加工状態", "state_label": "加工状態", "wip_step_count": "済んだ工程数",
    "is_unclassified": "未分類", "aimed_product_id": "目標製品ID",
    "aimed_product_name": "目標製品", "blank_item_id": "仕掛ブランクID",
    "blank_code": "仕掛ブランクコード", "material_type_code": "材種コード",
    "source_process_step_name": "発生工程", "source_work_order_no": "発生元指示書番号",
    "stocked_at": "在庫に入った日時", "age_days": "経過日数",
    "available_quantity": "利用可能数", "shelf_code": "棚",
    "item_code": "品目コード", "item_name": "品目名", "item_type": "品目種別",
    # その他ビュー固有
    "acceptance_status": "請書状態", "roles": "ロール", "work_hours": "作業時間",
    "worked_date": "作業日",
    # 通貨換算（currencies.rate_per_100_jpy = 100円で買えるその通貨量）
    "rate_per_100_jpy": "レート(100円あたり)",
    "unit_price_jpy": "単価(JPY)", "unit_price_usd": "単価(USD)",
    "display_currency": "表示通貨", "amount_disp": "金額(表示通貨)",
    "unit_price_disp": "単価(表示通貨)", "total_amount_disp": "合計金額(表示通貨)",
    "amount_jpy": "金額(JPY)", "amount_usd": "金額(USD)",
    "base_unit_price_jpy": "基準単価(JPY)", "base_unit_price_usd": "基準単価(USD)",
    "total_amount_jpy": "合計金額(JPY)", "total_amount_usd": "合計金額(USD)",
    # フォーム (GF11)
    "form_code": "フォームコード", "form_title": "フォーム名", "form_kind": "フォーム種別",
    "form_version": "定義バージョン", "response_no": "回答番号", "record_no": "No.",
    "respondent_name": "回答者", "respondent_visibility": "回答者の表示",
    "response_count": "回答数", "approval_enabled": "承認フロー", "allow_multiple": "複数回答",
    "opens_at": "受付開始", "closes_at": "受付終了", "submitted_at": "提出日時",
    "field_key": "項目キー", "field_label": "項目名", "field_type": "項目の種類",
    "field_order": "項目の並び", "value_text": "回答値", "value_number": "回答値(数値)",
    "value_date": "回答値(日付)", "value_count": "回答値の個数",
}


# ─── ビュー間の PK/FK メタデータ ─────────────────────────────────────
# analytics ビューは実 FK を持たないため、Metabase のノートブックで結合すると
# 結合キーの自動提案が外れる（実例: 注文明細→注文請書で 連番(int)=注文番号(text)
# を提案して SQL エラー）。書類番号キーに PK/FK を宣言しておくと、結合先の提案が
# 正しくなり、暗黙結合（FK 先の列でそのまま集計・内訳）も使えるようになる。
# 通貨列 → v_currencies.code の FK は「どのレート行で換算するかはビューの通貨列が
# 決める」を Metabase にも教える宣言。
VIEW_PKS = [
    ("v_currencies", "code"),
    ("v_order_acceptances", "order_no"), ("v_order_lines", "order_line_no"),
    ("v_quotes", "quote_no"), ("v_work_orders", "work_order_no"),
    ("v_material_purchase_orders", "po_number"), ("v_purchase_requests", "request_number"),
    ("v_invoices", "invoice_no"), ("v_delivery_orders", "delivery_order_no"),
    ("v_delivery_notes", "delivery_no"), ("v_price_list_entries", "price_list_no"),
    ("v_estimates", "estimate_no"),
    ("v_forms", "form_code"), ("v_form_responses", "response_no"),
]

VIEW_FKS = [
    # フォーム (GF11) — 回答明細から回答へ、回答からフォームへ辿れるようにする。
    # これが無いと、Metabase で「項目名で内訳を出しつつフォームで絞る」ができない。
    ("v_form_responses", "form_code", "v_forms", "form_code"),
    ("v_form_answers", "form_code", "v_forms", "form_code"),
    ("v_form_answers", "response_no", "v_form_responses", "response_no"),
    # 通貨 → 通貨マスタ（換算に使うレート行はビューの通貨列が決める）
    ("v_order_acceptances", "currency", "v_currencies", "code"),
    ("v_order_lines", "currency", "v_currencies", "code"),
    ("v_quotes", "currency", "v_currencies", "code"),
    ("v_quote_items", "currency", "v_currencies", "code"),
    ("v_invoices", "currency", "v_currencies", "code"),
    ("v_material_purchase_orders", "currency", "v_currencies", "code"),
    ("v_material_purchase_order_items", "currency", "v_currencies", "code"),
    ("v_price_list_entries", "currency", "v_currencies", "code"),
    ("v_price_list_variants", "currency", "v_currencies", "code"),
    ("v_work_orders", "currency", "v_currencies", "code"),
    ("v_product_inventory", "currency", "v_currencies", "code"),
    ("v_products", "currency", "v_currencies", "code"),
    # 受注（ORD）
    ("v_order_lines", "order_no", "v_order_acceptances", "order_no"),
    ("v_delivery_order_items", "order_line_no", "v_order_lines", "order_line_no"),
    ("v_invoice_items", "order_line_no", "v_order_lines", "order_line_no"),
    ("v_design_requests", "order_line_no", "v_order_lines", "order_line_no"),
    ("v_inventory_reservations", "order_line_no", "v_order_lines", "order_line_no"),
    # 見積（QOT）
    ("v_quote_items", "quote_no", "v_quotes", "quote_no"),
    ("v_order_acceptances", "quote_no", "v_quotes", "quote_no"),
    ("v_order_lines", "quote_no", "v_quotes", "quote_no"),
    ("v_design_requests", "quote_no", "v_quotes", "quote_no"),
    # 指示書（WOR）
    ("v_work_order_steps", "work_order_no", "v_work_orders", "work_order_no"),
    ("v_work_order_step_plans", "work_order_no", "v_work_orders", "work_order_no"),
    ("v_work_order_step_actuals", "work_order_no", "v_work_orders", "work_order_no"),
    ("v_inspection_records", "work_order_no", "v_work_orders", "work_order_no"),
    ("v_defect_records", "work_order_no", "v_work_orders", "work_order_no"),
    ("v_delivery_orders", "work_order_no", "v_work_orders", "work_order_no"),
    ("v_product_inventory", "work_order_no", "v_work_orders", "work_order_no"),
    ("v_inventory_reservations", "work_order_no", "v_work_orders", "work_order_no"),
    # 購買（PO）
    ("v_material_purchase_order_items", "po_number", "v_material_purchase_orders", "po_number"),
    ("v_material_receipts", "po_number", "v_material_purchase_orders", "po_number"),
    ("v_purchase_requests", "po_number", "v_material_purchase_orders", "po_number"),
    ("v_purchase_request_items", "request_number", "v_purchase_requests", "request_number"),
    # 出荷・請求（DOR / DRN / INV）
    ("v_delivery_order_items", "delivery_order_no", "v_delivery_orders", "delivery_order_no"),
    ("v_delivery_notes", "delivery_order_no", "v_delivery_orders", "delivery_order_no"),
    ("v_invoice_items", "delivery_order_no", "v_delivery_orders", "delivery_order_no"),
    ("v_delivery_note_items", "delivery_no", "v_delivery_notes", "delivery_no"),
    ("v_invoice_items", "delivery_no", "v_delivery_notes", "delivery_no"),
    ("v_invoice_items", "invoice_no", "v_invoices", "invoice_no"),
    # 価格表・試算（PRC / EST）
    ("v_price_list_variants", "price_list_no", "v_price_list_entries", "price_list_no"),
    ("v_price_list_variants", "estimate_no", "v_estimates", "estimate_no"),
    ("v_estimate_cost_items", "estimate_no", "v_estimates", "estimate_no"),
]


def sql_lit(s: str) -> str:
    return "'" + s.replace("'", "''") + "'"


def main() -> None:
    out = []
    out.append("-- 生成物: gen-business-ja.py が出力。手で編集しない（生成元を直す）。")
    out.append("-- Metabase「CKK 業務」データソース（app スキーマ）の表示名を日本語化する。")
    out.append("-- 適用先は Metabase アプリ DB（metabase-db）。冪等。")
    out.append("--   ssh 192.168.50.15 \"docker exec -i metabase-db psql -U metabase -d metabase\" < metabase-business-ja.sql")
    out.append("")
    out.append("BEGIN;")
    out.append("")
    out.append("-- ─── テーブル表示名 ─────────────────────────────")
    out.append("WITH target AS (SELECT id FROM metabase_database WHERE name = 'CKK 業務'),")
    out.append("m(tbl, ja) AS (VALUES")
    rows = [f"  ({sql_lit(k)}, {sql_lit(v)})" for k, v in TABLES.items()]
    out.append(",\n".join(rows))
    out.append(")")
    out.append("UPDATE metabase_table t SET display_name = m.ja")
    out.append("FROM m, target")
    out.append("WHERE t.db_id = target.id AND t.schema = 'app' AND t.name = m.tbl")
    out.append("  AND t.display_name IS DISTINCT FROM m.ja;")
    out.append("")
    out.append("-- ─── 列表示名 ───────────────────────────────────")
    out.append("WITH target AS (SELECT id FROM metabase_database WHERE name = 'CKK 業務'),")
    out.append("m(col, ja) AS (VALUES")
    rows = [f"  ({sql_lit(k)}, {sql_lit(v)})" for k, v in COLS.items()]
    out.append(",\n".join(rows))
    out.append(")")
    out.append("UPDATE metabase_field f SET display_name = m.ja")
    out.append("FROM m, metabase_table t, target")
    out.append("WHERE f.table_id = t.id AND t.db_id = target.id AND t.schema = 'app'")
    out.append("  AND f.name = m.col AND f.display_name IS DISTINCT FROM m.ja;")
    out.append("")
    out.append("-- ─── 多言語 { ja, en } 列の葉に和名 ────────────────")
    out.append("WITH target AS (SELECT id FROM metabase_database WHERE name = 'CKK 業務')")
    out.append("UPDATE metabase_field f SET display_name = CASE f.name WHEN 'ja' THEN '日本語' ELSE '英語' END")
    out.append("FROM metabase_table t, metabase_field p, target")
    out.append("WHERE f.table_id = t.id AND t.db_id = target.id AND t.schema = 'app'")
    out.append("  AND f.parent_id = p.id AND p.name NOT IN (" + ", ".join(sql_lit(b) for b in BLOB_JSON) + ")")
    out.append("  AND f.name IN ('ja','en')")
    out.append("  AND f.display_name IS DISTINCT FROM (CASE f.name WHEN 'ja' THEN '日本語' ELSE '英語' END);")
    out.append("")
    out.append("-- ─── フリーフォーム JSON 列は展開しない ────────────")
    out.append("WITH target AS (SELECT id FROM metabase_database WHERE name = 'CKK 業務')")
    out.append("UPDATE metabase_field f SET json_unfolding = false")
    out.append("FROM metabase_table t, target")
    out.append("WHERE f.table_id = t.id AND t.db_id = target.id AND t.schema = 'app'")
    out.append("  AND f.parent_id IS NULL AND f.name IN (" + ", ".join(sql_lit(b) for b in BLOB_JSON) + ")")
    out.append("  AND f.json_unfolding IS DISTINCT FROM false;")
    out.append("")
    out.append("-- ─── analytics ビューのテーブル表示名 ──────────────")
    out.append("WITH target AS (SELECT id FROM metabase_database WHERE name = 'CKK 業務'),")
    out.append("m(tbl, ja) AS (VALUES")
    rows = [f"  ({sql_lit(k)}, {sql_lit(v)})" for k, v in ANALYTICS_TABLES.items()]
    out.append(",\n".join(rows))
    out.append(")")
    out.append("UPDATE metabase_table t SET display_name = m.ja")
    out.append("FROM m, target")
    out.append("WHERE t.db_id = target.id AND t.schema = 'analytics' AND t.name = m.tbl")
    out.append("  AND t.display_name IS DISTINCT FROM m.ja;")
    out.append("")
    out.append("-- ─── analytics ビューの列表示名（COLS ∪ ANALYTICS_COLS） ──")
    out.append("WITH target AS (SELECT id FROM metabase_database WHERE name = 'CKK 業務'),")
    out.append("m(col, ja) AS (VALUES")
    merged = {**COLS, **ANALYTICS_COLS}
    rows = [f"  ({sql_lit(k)}, {sql_lit(v)})" for k, v in merged.items()]
    out.append(",\n".join(rows))
    out.append(")")
    out.append("UPDATE metabase_field f SET display_name = m.ja")
    out.append("FROM m, metabase_table t, target")
    out.append("WHERE f.table_id = t.id AND t.db_id = target.id AND t.schema = 'analytics'")
    out.append("  AND f.name = m.col AND f.display_name IS DISTINCT FROM m.ja;")
    out.append("")
    out.append("-- ─── ビュー間 PK/FK メタデータ（結合キーの自動提案・暗黙結合用） ──")
    out.append("WITH target AS (SELECT id FROM metabase_database WHERE name = 'CKK 業務'),")
    out.append("m(tbl, col) AS (VALUES")
    out.append(",\n".join(f"  ({sql_lit(t)}, {sql_lit(c)})" for t, c in VIEW_PKS))
    out.append(")")
    out.append("UPDATE metabase_field f SET semantic_type = 'type/PK'")
    out.append("FROM m, metabase_table t, target")
    out.append("WHERE f.table_id = t.id AND t.db_id = target.id AND t.schema = 'analytics'")
    out.append("  AND t.name = m.tbl AND f.name = m.col")
    out.append("  AND f.semantic_type IS DISTINCT FROM 'type/PK';")
    out.append("")
    for st, sc, tt, tc in VIEW_FKS:
        out.append("WITH target AS (SELECT id FROM metabase_database WHERE name = 'CKK 業務')")
        out.append("UPDATE metabase_field f SET semantic_type = 'type/FK', fk_target_field_id = tf.id")
        out.append("FROM metabase_table t, metabase_table tt, metabase_field tf, target")
        out.append(f"WHERE f.table_id = t.id AND t.db_id = target.id AND t.schema = 'analytics'")
        out.append(f"  AND t.name = {sql_lit(st)} AND f.name = {sql_lit(sc)}")
        out.append(f"  AND tt.db_id = target.id AND tt.schema = 'analytics' AND tt.name = {sql_lit(tt)}")
        out.append(f"  AND tf.table_id = tt.id AND tf.name = {sql_lit(tc)}")
        out.append("  AND (f.semantic_type IS DISTINCT FROM 'type/FK' OR f.fk_target_field_id IS DISTINCT FROM tf.id);")
    out.append("")
    out.append("COMMIT;")
    print("\n".join(out))


if __name__ == "__main__":
    main()
