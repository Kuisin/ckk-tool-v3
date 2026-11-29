#!/usr/bin/env python3
"""metabase-demo-build.py — driven by metabase-demo-shots.sh (step 5).

Wires up a throwaway Metabase instance (already running, empty) against the
throwaway seeded Postgres (already running as `ckk-shots-db`, reachable from
the Metabase container as host `ckk-shots-db`): first-run admin, the two
demo data sources, JA labels (reusing coolify/common/metabase/sql/*-ja.sql
with the data-source name swapped), the 4 CKK業務 dashboards (via the real
build-business-dashboards.py, unmodified), and the 労務分析 dashboard (no
reusable builder exists for that one — built here as 3 query-builder (MBQL)
cards against kot.v_labor that mirror the live bi.ckk-tool.co.jp dashboard:
same card names, joins to directory.employee_directory, aggregations, layout,
and the same 3 filters — 期間 (default 今月, wired to all 3), 会社, and
時間のグルーピング (default 週)). Read the live one with GET /api/dashboard/3
and /api/card/<id> when it changes, then update LABOR_* below.
"""
import argparse
import json
import re
import subprocess
import sys
import time
import urllib.request

# 既定値。metabase-demo-shots.sh が --db-host / --mb-container / --mb-db-container で上書きする
DB_HOST = "ckk-shots-db"
MB_DB_CONTAINER = "ckk-shots-mb-db"
MB_CONTAINER = "ckk-shots-mb"
BIZ_DB_NAME = "CKK 業務（デモ）"
LABOR_DB_NAME = "労務分析（デモ）"


def api(mb_url, method, path, body=None, session=None, api_key=None):
    headers = {"Content-Type": "application/json"}
    if session:
        headers["X-Metabase-Session"] = session
    if api_key:
        headers["x-api-key"] = api_key
    req = urllib.request.Request(
        mb_url + path,
        data=json.dumps(body).encode() if body is not None else None,
        headers=headers,
        method=method,
    )
    with urllib.request.urlopen(req, timeout=30) as r:
        raw = r.read().decode()
        return json.loads(raw) if raw else {}


def psql(container, db, user, sql_path):
    with open(sql_path, "rb") as f:
        subprocess.run(
            ["docker", "exec", "-i", container, "psql", "-U", user, "-d", db, "-v", "ON_ERROR_STOP=1", "-q"],
            stdin=f, check=True,
        )


# ─── 労務分析（本番 bi.ckk-tool.co.jp の dashboard 3 を写したもの） ───────────
# パラメータ ID / 名前 / 既定値は本番と同じ。slug「会社」は本番が URL エンコード
# 済みの文字列をそのまま持っているので、それに合わせる。
LABOR_P_DATE = {"id": "f9160707", "name": "期間", "slug": "date_range",
                "type": "date/all-options", "sectionId": "date", "default": "thismonth"}
LABOR_P_COMPANY = {"id": "1281d05e", "name": "会社", "slug": "%E4%BC%9A%E7%A4%BE",
                   "type": "string/=", "sectionId": "string", "default": None}
LABOR_P_UNIT = {"id": "8f131187", "name": "時間のグルーピング",
                "slug": "%E6%99%82%E9%96%93%E3%81%AE%E3%82%B0%E3%83%AB%E3%83%BC%E3%83%94%E3%83%B3%E3%82%B0",
                "type": "temporal-unit", "sectionId": "temporal-unit", "default": "week"}


def build_labor_dashboard(mb_url, session, labor_id, coll_id):
    meta = api(mb_url, "GET", f"/api/database/{labor_id}/metadata", session=session)
    tid, fid = {}, {}
    for t in meta["tables"]:
        key = f"{t['schema']}.{t['name']}"
        tid[key] = t["id"]
        for f in t["fields"]:
            fid[(key, f["name"])] = f["id"]
    VL, ED = "kot.v_labor", "directory.employee_directory"

    def L(col, **opts):
        return ["field", fid[(VL, col)], opts or None]

    def J(col, alias):
        return ["field", fid[(ED, col)], {"join-alias": alias}]

    def join(alias, left, right):
        return {"source-table": tid[ED], "alias": alias, "strategy": "left-join",
                "condition": ["=", L(left), J(right, alias)]}

    def named(expr, name):
        return ["aggregation-options", expr, {"name": name, "display-name": name}]

    work, ot, otn = (["sum", L(c)] for c in ("work_minutes", "overtime_minutes", "overtime_night_minutes"))
    late = ["sum", L("leave_late_minutes")]

    # 総労働時間【部門別】— 部署 × 週。従業員ディレクトリは従業員コードで結合（会社フィルタ用）
    a44 = "従業員ディレクトリ - 従業員コード"
    q44 = {"source-table": tid[VL],
           "joins": [join(a44, "employee_code", "employee_code")],
           "aggregation": [named(["/", work, 60], "実労働時間"),
                           named(["/", ["+", ot, otn], 60], "残業時間"),
                           named(["/", ["+", work, ot, otn], 60], "総労働時間")],
           "breakout": [L("department"), L("date", **{"temporal-unit": "week"})]}
    v44 = {"graph.dimensions": ["date", "department"], "graph.x_axis.scale": "timeseries",
           "graph.metrics": ["実労働時間", "残業時間", "総労働時間"]}

    # 労働時間【工場別】— 会社（= 工場）× 週。遅早欠は差し引く
    a46 = "ED"
    q46 = {"source-table": tid[VL],
           "joins": [join(a46, "username", "username")],
           "aggregation": [named(["/", ["-", ["+", work, ot, otn], late], 60], "総労働時間")],
           "breakout": [J("company", a46), L("date", **{"temporal-unit": "week"})]}
    v46 = {"graph.dimensions": ["date", "company"], "graph.x_axis.scale": "timeseries",
           "graph.metrics": ["総労働時間"]}

    # 残業時間の日次集計（今月）_v02 — ピボット（部署・氏名 × 日）。セルは
    # 「+ 残業 h + 休 有休 h + 欠 遅早欠 h」の文字列。抽出条件で常に今月だけ
    a132 = "従業員ディレクトリ - ユーザー名"
    E = lambda n: ["expression", n]

    def part(label, expr_name):
        return ["case", [[[">", ["sum", E(expr_name)], 0],
                          ["concat", label, ["text", ["sum", E(expr_name)]], " h"]]], {"default": ""}]

    q132 = {"source-table": tid[VL],
            "joins": [join(a132, "username", "username")],
            "expressions": {
                "残業時間（カスタム）": ["/", ["+", ["coalesce", L("overtime_minutes"), 0],
                                              ["coalesce", L("overtime_night_minutes"), 0]], 60],
                "遅早欠（カスタム）": ["/", ["coalesce", L("leave_late_minutes"), 0], 60],
                "有休時間（カスタム）": ["/", ["coalesce", L("pto_minutes"), 0], 60],
            },
            "aggregation": [named(["substring", ["concat",
                                                  part(" + ", "残業時間（カスタム）"),
                                                  part(" + 休 ", "有休時間（カスタム）"),
                                                  part(" + 欠 ", "遅早欠（カスタム）")], 4, 200], "時間")],
            "breakout": [J("department", a132), L("date", **{"temporal-unit": "day"}), L("employee_name")],
            "filter": ["time-interval", L("date"), 0, "month"],
            "order-by": [["desc", L("date", **{"temporal-unit": "day"})]]}
    v132 = {"pivot.show_column_totals": True, "pivot.condense_duplicate_totals": True,
            "pivot_table.column_split": {"columns": ["date"], "rows": ["department", "employee_name"],
                                         "values": ["時間"]},
            "pivot_table.collapsed_rows": {"rows": ["department", "employee_name"], "value": []},
            "column_settings": {'["name","date"]': {"column_title": "日付",
                                                   "pivot_table.column_sort_order": "ascending"},
                                '["name","department"]': {"column_title": "部署"}}}

    specs = [  # (名前, display, query, viz, row, col, size_x, size_y, 会社の結合 alias, 期間/単位の粒度)
        ("総労働時間【部門別】", "line", q44, v44, 0, 0, 24, 8, a44, "week"),
        ("労働時間【工場別】", "line", q46, v46, 8, 0, 15, 9, a46, "week"),
        ("残業時間の日次集計（今月）_v02", "pivot", q132, v132, 17, 0, 24, 10, a132, "day"),
    ]
    dash = api(mb_url, "POST", "/api/dashboard", {"name": "労務分析", "collection_id": coll_id}, session=session)
    dashcards = []
    for i, (name, display, q, viz, row, col, sx, sy, alias, unit) in enumerate(specs):
        card = api(mb_url, "POST", "/api/card", {
            "name": name, "collection_id": coll_id, "display": display,
            "dataset_query": {"database": labor_id, "type": "query", "query": q},
            "visualization_settings": viz,
        }, session=session)
        cid = card["id"]
        st0 = {"stage-number": 0}
        # 本番の配線: 期間 → 日付（グラフは粒度なし、ピボットは日）、会社 → 結合先の会社、
        # 時間のグルーピング → 日付（カードの粒度）
        date_target = (["dimension", L("date")] if unit == "week"
                       else ["dimension", ["field", fid[(VL, "date")],
                                           {"base-type": "type/Date", "temporal-unit": "day"}], st0])
        dashcards.append({
            "id": -(i + 1), "card_id": cid, "row": row, "col": col, "size_x": sx, "size_y": sy,
            "series": [], "visualization_settings": {},
            "parameter_mappings": [
                {"parameter_id": LABOR_P_DATE["id"], "card_id": cid, "target": date_target},
                {"parameter_id": LABOR_P_COMPANY["id"], "card_id": cid,
                 "target": ["dimension", ["field", fid[(ED, "company")],
                                          {"base-type": "type/Text", "join-alias": alias}], st0]},
                {"parameter_id": LABOR_P_UNIT["id"], "card_id": cid,
                 "target": ["dimension", ["field", fid[(VL, "date")],
                                          {"base-type": "type/Date", "temporal-unit": unit}], st0]},
            ],
        })
    api(mb_url, "PUT", f"/api/dashboard/{dash['id']}",
        {"parameters": [LABOR_P_DATE, LABOR_P_COMPANY, LABOR_P_UNIT], "dashcards": dashcards},
        session=session)
    return dash["id"]


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--mb-url", required=True)
    ap.add_argument("--admin-email", required=True)
    ap.add_argument("--admin-password", required=True)
    ap.add_argument("--ja-business-sql", required=True)
    ap.add_argument("--ja-labor-sql", required=True)
    ap.add_argument("--builder-py", required=True)
    ap.add_argument("--db-host", default=DB_HOST)
    ap.add_argument("--mb-container", default=MB_CONTAINER)
    ap.add_argument("--mb-db-container", default=MB_DB_CONTAINER)
    args = ap.parse_args()
    mb_url = args.mb_url.rstrip("/")
    db_host, mb_container, mb_db_container = args.db_host, args.mb_container, args.mb_db_container

    print("[1/6] first-run setup")
    props = api(mb_url, "GET", "/api/session/properties")
    setup = api(mb_url, "POST", "/api/setup", {
        "token": props["setup-token"],
        "user": {"first_name": "Manual", "last_name": "Shots",
                  "email": args.admin_email, "password": args.admin_password,
                  "locale": "ja"},
        "prefs": {"site_name": "CKK Manual Shots", "allow_tracking": False},
    })
    session = setup["id"]
    # Production's bi.ckk-tool.co.jp has site-locale=ja (real users see a fully
    # Japanese UI, not just Japanese content) — match that here so the demo
    # screenshots are representative, not just Japanese-labeled data inside an
    # English chrome. Also set the admin account's own locale explicitly:
    # `user.locale` at /api/setup is best-effort in some Metabase versions.
    api(mb_url, "PUT", "/api/setting/site-locale", {"value": "ja"}, session=session)
    me = api(mb_url, "GET", "/api/user/current", session=session)
    api(mb_url, "PUT", f"/api/user/{me['id']}", {"locale": "ja"}, session=session)

    print("[2/6] data sources")
    biz_db = api(mb_url, "POST", "/api/database", {
        "engine": "postgres", "name": BIZ_DB_NAME,
        "details": {"host": db_host, "port": 5432, "dbname": "ckk",
                     "user": "metabase_ro", "password": "localshots",
                     "schema-filters-type": "inclusion", "schema-filters-patterns": "app,analytics",
                     "ssl": False},
    }, session=session)
    labor_db = api(mb_url, "POST", "/api/database", {
        "engine": "postgres", "name": LABOR_DB_NAME,
        "details": {"host": db_host, "port": 5432, "dbname": "ckk",
                     "user": "kot_ro", "password": "localshots",
                     "schema-filters-type": "inclusion", "schema-filters-patterns": "kot,directory",
                     "ssl": False},
    }, session=session)
    biz_id, labor_id = biz_db["id"], labor_db["id"]

    api(mb_url, "POST", f"/api/database/{biz_id}/sync_schema", session=session)
    api(mb_url, "POST", f"/api/database/{labor_id}/sync_schema", session=session)
    for _ in range(30):
        meta = api(mb_url, "GET", f"/api/database/{labor_id}/metadata", session=session)
        if any(t["name"] == "v_labor" for t in meta.get("tables", [])):
            break
        time.sleep(2)
    else:
        sys.exit("labor db did not sync in time")

    print("[3/6] JA labels")
    with open(args.ja_business_sql, encoding="utf-8") as f:
        biz_sql = f.read().replace("WHERE name = 'CKK 業務'", f"WHERE name = '{BIZ_DB_NAME}'")
    biz_sql_path = f"/tmp/mb-demo-biz-ja-{mb_container}.sql"
    open(biz_sql_path, "w", encoding="utf-8").write(biz_sql)
    psql(mb_db_container, "metabase", "metabase", biz_sql_path)

    with open(args.ja_labor_sql, encoding="utf-8") as f:
        labor_sql = f.read().replace("LIKE 'King of Time%'", f"= '{LABOR_DB_NAME}'")
    labor_sql_path = f"/tmp/mb-demo-labor-ja-{mb_container}.sql"
    open(labor_sql_path, "w", encoding="utf-8").write(labor_sql)
    psql(mb_db_container, "metabase", "metabase", labor_sql_path)

    print("[4/6] restart to clear label cache")
    subprocess.run(["docker", "restart", mb_container], check=True)
    for _ in range(30):
        try:
            api(mb_url, "GET", "/api/health")
            break
        except Exception:
            time.sleep(3)
    session = api(mb_url, "POST", "/api/session",
                  {"username": args.admin_email, "password": args.admin_password})["id"]

    print("[5/6] CKK業務 dashboards (build-business-dashboards.py)")
    groups = api(mb_url, "GET", "/api/permissions/group", session=session)
    admin_group = next(g["id"] for g in groups if g["name"] == "Administrators")
    key_resp = api(mb_url, "POST", "/api/api-key",
                   {"group_id": admin_group, "name": "manual-shots-builder"}, session=session)
    api_key = key_resp["unmasked_key"]

    biz_coll = api(mb_url, "POST", "/api/collection", {"name": "CKK 業務", "color": "#509EE3"}, session=session)
    subprocess.run(
        [sys.executable, args.builder_py],
        check=True,
        env={"MB_URL": mb_url, "MB_API_KEY": api_key, "MB_DB_ID": str(biz_id),
             "MB_COLLECTION_ID": str(biz_coll["id"]), "PATH": "/usr/bin:/bin:/usr/local/bin"},
    )

    print("[6/6] 労務分析 dashboard (MBQL, mirrors live — no reusable builder)")
    labor_coll = api(mb_url, "POST", "/api/collection", {"name": "労務分析", "color": "#84BB4C"}, session=session)
    dash_id = build_labor_dashboard(mb_url, session, labor_id, labor_coll["id"])

    print(f"done: business dashboards in collection {biz_coll['id']}, labor dashboard {dash_id}")


if __name__ == "__main__":
    main()
