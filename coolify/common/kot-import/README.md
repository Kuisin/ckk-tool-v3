# kot-import — King of Time auto-importer

Headlessly logs into **King of Time** (`s2.ta.kingoftime.jp/admin`), downloads the
last N days of daily attendance CSV, and upserts it into Postgres (`hr_records`),
on a schedule. Replicates `kuisin/ckk-tool-compose` `_automation/bpo_kot`
(`export_daily_csv.py` + `db.py` vendored under `kot/`).

**Coolify-managed** — app `kot-import` in project ckk, environment `common`, follows
`main`; env vars (`KOT_ID` / `KOT_PW` / `DB_PASSWORD` / `CRED_ENCRYPTION_KEY` — the
last must match adminTools' and is already provisioned on all three apps
(2026-09-16) by `coolify/platform/add-cred-encryption-key.sh`, see Notes below)
live in Coolify. Do **not**
run `deploy-stack.sh kot-import` (it would start a second importer). Data goes to
**`ckk-db-main`** (db `ckk`, schema `kot`) — there is no separate `kot-db` any more,
and dev has no importer of its own. The run log is read by admintools
(`/kot`, via its `KOT_DB_URL`).

| Service | Role |
|---------|------|
| `kot-import` | scheduler: every `KOT_INTERVAL_SECONDS`, run the Playwright export + DB load |
| (data) | `ckk-db-main` schema `kot`: `hr_records` (attendance), `employees` (code→username map), `kot_employees` (roster), `kot_match_review`, `import_runs` |

## Setup

```bash
cp .env.example .env      # KOT_ID, KOT_PW, DB_PASSWORD
docker compose up -d --build
docker compose logs -f kot-import
```

The scheduler runs immediately on start, then every `KOT_INTERVAL_SECONDS`
(default 6h), pulling the last `KOT_DAYS` (default 7) days. Each run deletes and
re-inserts that date range, so re-runs are idempotent.

## Force import & month-end cleanup

adminTools `/kot` → 「期間を指定して取り込み」 queues a date range in `kot.import_requests`;
the entrypoint polls it every `KOT_REQUEST_POLL_SECONDS` (20s) and re-imports the range
in 2-month batches (KOT caps the date range of one export) (same delete-then-insert, so repeating is safe). On the **last day of
each month (Asia/Tokyo)** the scheduled run also queues one automatic request for
**the 20th of the previous month → that day** (`source = 'month-end'`, at most one per
month-end), to pick up late corrections to the closing period. **Failsafe:** if the
last day was missed (container down), it is caught up during the following
`KOT_CLEANUP_CATCHUP_DAYS` (7) days; a failed reload is re-queued on later scheduled runs
(every 6h) up to `KOT_CLEANUP_MAX_ATTEMPTS` (3) attempts, never more than one in flight. Both kinds appear in the
adminTools request history and the import log.

## Export layout & columns

The export uses KOT's **出力レイアウト `auto_import_v3`** (`KOT_EXPORT_LAYOUT`, default
`auto_import_v3`; `auto_import_v2` and the legacy `auto_import` still exist in KOT and
still import — the v3-only columns are then NULL). Every CSV field is read **by
header name** (`INT_FIELDS` / `TEXT_FIELDS` in `kot/db.py`), never by position, and each
lists the legacy header as a fallback. A layout missing a required header is rejected
*before* the date range is deleted (a wrong layout used to parse as all-zero rows and
overwrite good data).

**Adding an export column** = one line in `db.py` + `ALTER TABLE` in
`shared-db/sql/kot-columns.sql`. The `kot` schema is not Prisma-managed and role `kot`
does not own `hr_records`, so that SQL is applied **as postgres by `db-migrate`** on every
deploy (only where `kot.hr_records` exists). If the importer happens to deploy before the
migrator, its INSERT fails and the run is recorded as failed — the delete is rolled back,
so nothing is lost; the next run after the migrator succeeds. New columns are NULL for rows imported with the old
layout (NULL = the layout had no such field, 0 = it did and the value was 0). They are
also exposed in `kot.v_labor`; Metabase needs a schema re-sync to see them.

## 未承認残業 (unapproved overtime)

Every 雇用区分 in KOT is set to 「退勤予定後の労働時間の取り扱い [残業]: 勤怠時間として扱わない」,
so work after the scheduled end only becomes 勤怠時間 once a **時間外勤務申請 is approved**.
KOT therefore has two numbers for the same day:

| KOT item | meaning |
|---|---|
| 残業時間 / 所定外時間 / 法定外休日… | **確定** — approved only (what 普通残業（カ） is built from) |
| 〃（打刻に基づく） | what the punches show, approved or not |

`auto_import_v3` exports both for 所定外 / 残業 / 深夜 / 法定・法定外休日 (`ot_*` and
`ot_*_punched` in `hr_records`), and `kot.v_labor` computes
**`unapproved_overtime_minutes` = 打刻 − 確定** over the same items as 普通残業
(残業 + 法定外休日の所定・所定外・残業), plus `unapproved_overtime_night_minutes`,
`unapproved_extra_minutes` (所定外: short schedules, 退勤予定〜8h) and
`unapproved_holiday_minutes` (法定休日). `approved_overtime_raw_minutes` equals 普通残業
on every row (checked on 2,312 real rows, 2026-10-21〜12-07: 1,088.0h both; 未承認 354.5h;
no row with 打刻 < 確定). Rows imported before v3 have NULL there, not 0.

The v3 layout was made in KOT (エクスポート → 日別データ 出力レイアウト作成 → v2 を
「別名で登録」) — editing it there changes what the importer gets; keep the item names
in `INT_FIELDS` in step.

## Employee mapping (required for rows to land)

`db.py` maps the KOT `従業員コード` → an AD `username` via the **`employees`** table
(`employee_code`, `username`). Rows for unmatched codes are skipped and logged. Seed
it, e.g.:

```sql
INSERT INTO employees (employee_code, username) VALUES (1001, 'k.sawada') ...;
```

(In the full system this is kept in sync from AD; populate it however suits you —
manually, a CSV, or a future sync.)

## Notes
- Credentials (`KOT_ID`/`KOT_PW`) can be edited from adminTools (`/kot` → 「King of
  Time 管理者ログイン」→ 編集) — that writes an encrypted row into `kot_settings`
  (same `ckk` DB, `kot` schema) which this container reads on every run
  (`db.get_kot_credentials()`), no redeploy needed. Decrypting that row requires
  `CRED_ENCRYPTION_KEY` to match adminTools' — without it (or the env vars/DB row
  both absent) the env vars `KOT_ID`/`KOT_PW` are the fallback, same as before this
  feature existed. A missing credential now fails fast and is recorded to
  `import_runs` (visible in adminTools' `/kot` log) rather than silently idling.
- Downloaded CSVs live in the container's `kot/downloads/` (ephemeral); the source
  of truth is the DB.
