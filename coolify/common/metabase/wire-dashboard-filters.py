#!/usr/bin/env python3
"""コレクション内の全ダッシュボードに「期間」・状態（明細 / 請書）・表示通貨フィルタを配線する（レイアウト非破壊）。

  MB_URL=https://bi.ckk-tool.co.jp MB_API_KEY=mb_... MB_DB_ID=5 MB_COLLECTION_ID=6 \
    python3 wire-dashboard-filters.py

build-business-dashboards.py はダッシュボードを**自分のレイアウトで上書き**する。
利用者が UI でカードを並べ替え・追加した後は、そちらを再実行するとレイアウトが
消えるので、フィルタ配線だけを直したいときは**このスクリプト**を使う:

- コレクション直下の全ダッシュボードを対象（利用者が新規に作ったものも含む）。
- パラメータ「期間」(slug date_range) が無ければ追加（既にあればその ID を使う —
  利用者が UI で付けたフィルタも壊さない）。「通貨」（原通貨）フィルタは廃止済み —
  このスクリプトは追加しない（換算切替は「表示通貨」が担う）。
- 状態フィルタは 2 つ（enum が別なので混ぜない）。注文明細系ビューのカードがある
  ダッシュボードには「状態（明細）」(slug line_status)、注文請書 / 注文明細系ビューの
  カードがあるダッシュボードには「状態（請書）」(slug acceptance_status) を、無ければ
  追加する。ID は build-business-dashboards.py と同じ決定的 ID。旧名「状態」の
  line_status は「状態（明細）」へ改名する（本番は 2026-11 時点でこの 2 つ）。
- 各カードのソーステーブル（analytics ビュー）の列から自動でマップ:
  期間 → DATE_PREF の優先順で最初に見つかった日付列 / 通貨 → currency 列があれば。
- 既存の parameter_mappings は保持（同じパラメータの配線が無いときだけ追加）。
- レイアウト（row/col/size）・カード本体・ビジュアル設定は一切変更しない。
- native SQL カードは template tag（date_range / currency）を持つ場合のみ配線。
"""
import json
import os
import urllib.request
import uuid

MB_URL = os.environ.get("MB_URL", "https://bi.ckk-tool.co.jp").rstrip("/")
API_KEY = os.environ["MB_API_KEY"]
DB_ID = int(os.environ.get("MB_DB_ID", "5"))
COLLECTION_ID = int(os.environ.get("MB_COLLECTION_ID", "6"))

# 期間フィルタの列の優先順（テーブルにある最初のもの）
# 注文系ビューは 注文日 を期間の基準にする（order_date 最優先）
DATE_PREF = ["order_date", "date", "created_at", "updated_at", "started_at", "reserved_at",
             "recorded_at", "worked_date", "planned_date", "issued_at",
             "delivered_at", "shipped_at", "requested_at", "acted_at"]


def api(method, path, body=None):
    req = urllib.request.Request(MB_URL + path,
                                 data=json.dumps(body).encode() if body is not None else None,
                                 method=method)
    req.add_header("x-api-key", API_KEY)
    req.add_header("Content-Type", "application/json")
    req.add_header("User-Agent", "ckk-metabase-wire/1.0")
    with urllib.request.urlopen(req, timeout=120) as r:
        raw = r.read().decode()
        return json.loads(raw) if raw else {}


def det_id(*parts):
    return str(uuid.uuid5(uuid.NAMESPACE_URL, "ckk-metabase://" + "/".join(parts)))


# 状態フィルタ（slug → 既定名 / det_id の部品）。build-business-dashboards.py と同じ。
STATUS_PARAMS = {
    "line_status": ("状態（明細）", "param_status"),
    "acceptance_status": ("状態（請書）", "param_acceptance_status"),
}

LINE_STATUS_TABLE_IDS = set()
ACCEPTANCE_STATUS_TABLE_IDS = set()


def load_tables():
    meta = api("GET", f"/api/database/{DB_ID}/metadata")
    tables = {}
    for t in meta.get("tables", []):
        tables[t["id"]] = {f["name"]: f["id"] for f in t.get("fields", [])}
        if t.get("schema") == "analytics" and t["name"] in ("v_order_lines", "v_order_lines_disp"):
            LINE_STATUS_TABLE_IDS.add(t["id"])
            ACCEPTANCE_STATUS_TABLE_IDS.add(t["id"])
        if t.get("schema") == "analytics" and t["name"] == "v_order_acceptances":
            ACCEPTANCE_STATUS_TABLE_IDS.add(t["id"])
    return tables


def targets_for_card(card, tables):
    """カードに対する {slug: target}。マップ不能なスラッグは含まれない。"""
    if card.get("database_id") != DB_ID:
        return {}
    q = card.get("dataset_query") or {}
    if q.get("type") == "native" or q.get("native"):
        tags = (q.get("native") or {}).get("template-tags") or {}
        return {slug: ["dimension", ["template-tag", slug]] for slug in
                ("date_range",) if slug in tags}
    fields = tables.get(card.get("table_id")) or {}
    out = {}
    for col in DATE_PREF:
        if col in fields:
            out["date_range"] = ["dimension", ["field", fields[col], None]]
            break
    # 状態フィルタ（line_status）は注文明細系ビューの status のみ対象
    # （注文請書などの status は別 enum — 誤配線しない）
    if card.get("table_id") in LINE_STATUS_TABLE_IDS and "status" in fields:
        out["line_status"] = ["dimension", ["field", fields["status"], None]]
    # 通貨（原通貨）・表示通貨・状態（請書）は該当パラメータが存在する場合のみ管理
    if "currency" in fields:
        out["currency"] = ["dimension", ["field", fields["currency"], None]]
    if "display_currency" in fields:
        out["display_currency"] = ["dimension", ["field", fields["display_currency"], None]]
    if card.get("table_id") in ACCEPTANCE_STATUS_TABLE_IDS:
        col = "status" if "acceptance_status" not in fields else "acceptance_status"
        if col in fields:
            out["acceptance_status"] = ["dimension", ["field", fields[col], None]]
    return out


def main():
    tables = load_tables()
    items = api("GET", f"/api/collection/{COLLECTION_ID}/items?models=dashboard")
    for it in items.get("data", []):
        did = it["id"]
        d = api("GET", f"/api/dashboard/{did}")
        params = list(d.get("parameters") or [])
        by_slug = {p.get("slug"): p for p in params}
        changed = False
        if "date_range" not in by_slug:
            params.append({"id": det_id(d["name"], "param_date")[:8], "name": "期間",
                           "slug": "date_range", "type": "date/all-options", "sectionId": "date"})
            by_slug["date_range"] = params[-1]
            changed = True
        # 状態（明細）/ 状態（請書）— 該当ビューのカードがあるときだけ追加
        card_tables = {(dc.get("card") or {}).get("table_id") for dc in d.get("dashcards", [])
                       if dc.get("card_id")}
        wants = {"line_status": bool(card_tables & LINE_STATUS_TABLE_IDS),
                 "acceptance_status": bool(card_tables & ACCEPTANCE_STATUS_TABLE_IDS)}
        for slug, (label, id_part) in STATUS_PARAMS.items():
            if not wants[slug]:
                continue
            if slug not in by_slug:
                new = {"id": det_id(d["name"], id_part)[:8], "name": label, "slug": slug,
                       "type": "string/=", "sectionId": "string"}
                # 本番の並び（期間 → 状態（明細）→ 状態（請書）→ 表示通貨）に寄せる
                at = next((i for i, p in enumerate(params)
                           if p.get("slug") == "display_currency"), len(params))
                params.insert(at, new)
                by_slug[slug] = new
                changed = True
            elif slug == "line_status" and by_slug[slug].get("name") == "状態":
                by_slug[slug]["name"] = label
                changed = True
        pid_by_slug = {slug: p["id"] for slug, p in by_slug.items()
                       if slug in ("date_range", "line_status", "currency",
                                   "acceptance_status", "display_currency")}

        dashcards = []
        wired = 0
        for dc in d.get("dashcards", []):
            mappings = list(dc.get("parameter_mappings") or [])
            card = dc.get("card") or {}
            if dc.get("card_id"):
                targets = targets_for_card(card, tables)
                # 既存配線の修理: 自前スラッグのマッピングが今のソーステーブルと
                # 合わない（カードのビューを差し替えた等）場合は付け替える
                for m in mappings:
                    for slug, pid in pid_by_slug.items():
                        if m.get("parameter_id") == pid and slug in targets and m.get("target") != targets[slug]:
                            m["target"] = targets[slug]
                            m["card_id"] = dc["card_id"]
                            wired += 1
                have = {m.get("parameter_id") for m in mappings}
                for slug, pid in pid_by_slug.items():
                    if slug in targets and pid not in have:
                        mappings.append({"parameter_id": pid, "card_id": dc["card_id"],
                                         "target": targets[slug]})
                        wired += 1
            dashcards.append({
                "id": dc["id"], "card_id": dc.get("card_id"),
                "row": dc["row"], "col": dc["col"],
                "size_x": dc["size_x"], "size_y": dc["size_y"],
                "series": dc.get("series") or [],
                "parameter_mappings": mappings,
                "visualization_settings": dc.get("visualization_settings") or {},
            })
        if changed or wired:
            api("PUT", f"/api/dashboard/{did}", {"parameters": params, "dashcards": dashcards})
        print(f"dashboard {d['name']} ({did}): +{wired} mappings"
              + (" (params added)" if changed else ""))


if __name__ == "__main__":
    main()
