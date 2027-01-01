-- kot.hr_records の追加列（KOT 日別出力レイアウト auto_import_v2 の新項目）と
-- それを見せる kot.v_labor の拡張。
--
-- kot スキーマは Prisma 管理外（旧来の `CREATE TABLE IF NOT EXISTS` 流儀）で、
-- テーブルの所有者は postgres。kot-import のロール `kot` は所有者ではないので
-- ALTER できない — だからインポーターに自己修復させず、ここに置いて postgres で流す。
-- 適用は db-migrate（coolify/apps/db-migrate/entrypoint.sh）が毎デプロイ行う。
-- kot.hr_records が無い DB では entrypoint 側で飛ばす。
--
-- 冪等（何度流してもよい）。列はすべて NULL 可・追加のみ:
--   NULL = その行を取り込んだ時点の出力レイアウトに項目が無かった（旧 auto_import）
--   0    = 項目はあったが値が空・0
-- 既存の行を 0 で埋めない — 「無かった」と「0 だった」を区別するため。
--
-- 単位は既存列と同じ（分）。刻限は書式を確認できるまで生のテキストで持つ。

BEGIN;

ALTER TABLE kot.hr_records
  ADD COLUMN IF NOT EXISTS wt_scheduled       integer,  -- カ）所定内時間
  ADD COLUMN IF NOT EXISTS wt_holiday         integer,  -- カ）休日時間
  ADD COLUMN IF NOT EXISTS wt_holiday_night   integer,  -- カ）休日深夜
  ADD COLUMN IF NOT EXISTS absence_part       integer,  -- 欠勤(パート)時間休取得時間
  ADD COLUMN IF NOT EXISTS absence_leave      integer,  -- 欠勤(産休育休)時間休取得時間
  ADD COLUMN IF NOT EXISTS shift_limit_start  text,     -- 勤務開始刻限
  ADD COLUMN IF NOT EXISTS shift_limit_end    text;     -- 勤務終了刻限

-- 確定 / 打刻に基づく の対（出力レイアウト auto_import_v3）。KOT の雇用区分は
-- 「退勤予定後の労働時間 [残業]: 勤怠時間として扱わない」なので、退勤予定後の
-- 労働は時間外勤務申請が承認されて初めて「残業時間」に入る。「（打刻に基づく）」は
-- 承認に関係なく打刻どおり。差 = 未承認残業（下の v_labor が計算する）。
-- 2026-10-21〜12-07 の実データで 打刻 < 確定 の行は 0 件（差は常に 0 以上）。
ALTER TABLE kot.hr_records
  ADD COLUMN IF NOT EXISTS ot_extra                          integer,  -- 所定外時間
  ADD COLUMN IF NOT EXISTS ot_extra_punched                  integer,  -- 所定外時間（打刻に基づく）
  ADD COLUMN IF NOT EXISTS ot_normal                         integer,  -- 残業時間
  ADD COLUMN IF NOT EXISTS ot_normal_punched                 integer,  -- 残業時間（打刻に基づく）
  ADD COLUMN IF NOT EXISTS ot_night_extra                    integer,  -- 深夜所定外時間
  ADD COLUMN IF NOT EXISTS ot_night_extra_punched            integer,  -- 深夜所定外時間（打刻に基づく）
  ADD COLUMN IF NOT EXISTS ot_night                          integer,  -- 深夜残業時間
  ADD COLUMN IF NOT EXISTS ot_night_punched                  integer,  -- 深夜残業時間（打刻に基づく）
  ADD COLUMN IF NOT EXISTS ot_legal_holiday                  integer,  -- 法定休日残業時間
  ADD COLUMN IF NOT EXISTS ot_legal_holiday_punched          integer,  -- 法定休日残業時間（打刻に基づく）
  ADD COLUMN IF NOT EXISTS ot_legal_holiday_night            integer,  -- 法定休日深夜残業時間
  ADD COLUMN IF NOT EXISTS ot_legal_holiday_night_punched    integer,  -- 法定休日深夜残業時間（打刻に基づく）
  ADD COLUMN IF NOT EXISTS ot_nonlegal_holiday               integer,  -- 法定外休日残業時間
  ADD COLUMN IF NOT EXISTS ot_nonlegal_holiday_punched       integer,  -- 法定外休日残業時間（打刻に基づく）
  ADD COLUMN IF NOT EXISTS ot_nonlegal_holiday_night         integer,  -- 法定外休日深夜残業時間
  ADD COLUMN IF NOT EXISTS ot_nonlegal_holiday_night_punched integer,  -- 法定外休日深夜残業時間（打刻に基づく）
  -- 法定外休日（土曜など）の所定・所定外。普通残業（カ）がこれも含むので対で持つ
  ADD COLUMN IF NOT EXISTS ot_nonlegal_holiday_sched                integer,  -- 法定外休日所定時間
  ADD COLUMN IF NOT EXISTS ot_nonlegal_holiday_sched_punched        integer,  -- 法定外休日所定時間（打刻に基づく）
  ADD COLUMN IF NOT EXISTS ot_nonlegal_holiday_extra                integer,  -- 法定外休日所定外時間
  ADD COLUMN IF NOT EXISTS ot_nonlegal_holiday_extra_punched        integer,  -- 法定外休日所定外時間（打刻に基づく）
  ADD COLUMN IF NOT EXISTS ot_nonlegal_holiday_night_sched          integer,  -- 法定外休日深夜所定時間
  ADD COLUMN IF NOT EXISTS ot_nonlegal_holiday_night_sched_punched  integer,  -- 法定外休日深夜所定時間（打刻に基づく）
  ADD COLUMN IF NOT EXISTS ot_nonlegal_holiday_night_extra          integer,  -- 法定外休日深夜所定外時間
  ADD COLUMN IF NOT EXISTS ot_nonlegal_holiday_night_extra_punched  integer;  -- 法定外休日深夜所定外時間（打刻に基づく）

-- 既存の列を先頭にそのまま残し、新しい列を末尾に足す（CREATE OR REPLACE VIEW の条件）。
CREATE OR REPLACE VIEW kot.v_labor AS
 SELECT h.date,
    h.employee_username AS username,
    COALESCE(ed.display_name, ke.name) AS employee_name,
    e.employee_code,
    ed.department,
    ed.title AS "position",
    ed.company,
    ed.is_active,
    h.wt_normal AS work_minutes,
    round((h.wt_normal::numeric / 60.0), 2) AS work_hours,
    h.wt_overtime AS overtime_minutes,
    round((h.wt_overtime::numeric / 60.0), 2) AS overtime_hours,
    h.wt_overtime_night AS overtime_night_minutes,
    h.wt_night AS night_allowance_minutes,
    h.wt_leave_late AS leave_late_minutes,
    h.pto AS pto_minutes,
    round((h.pto::numeric / 60.0), 2) AS pto_hours,
    array_length(h.record_starts, 1) AS clock_in_count,
    h.plan_start,
    h.plan_end,
    h.record_starts,
    h.record_ends,
    h.wt_scheduled AS scheduled_minutes,
    h.wt_holiday AS holiday_minutes,
    h.wt_holiday_night AS holiday_night_minutes,
    h.absence_part AS absence_part_minutes,
    h.absence_leave AS absence_leave_minutes,
    h.shift_limit_start,
    h.shift_limit_end,
    -- 未承認残業（分）= 打刻に基づく − 確定（下の LATERAL d）。組み合わせは
    -- 普通残業（カ）と同じ（残業 + 法定外休日の所定・所定外・残業）、深夜は
    -- 深夜残業（カ）と同じ系統。auto_import_v3 より前に取り込んだ行は NULL のまま
    -- （「無かった」と「0」を分ける）— GREATEST は NULL を無視して 0 を返すので
    -- 使わず、`CASE WHEN x < 0 THEN 0 ELSE x END`（NULL は ELSE で NULL）にする。
    CASE WHEN d.ot < 0 THEN 0 ELSE d.ot END AS unapproved_overtime_minutes,
    round((CASE WHEN d.ot < 0 THEN 0 ELSE d.ot END)::numeric / 60.0, 2) AS unapproved_overtime_hours,
    CASE WHEN d.night < 0 THEN 0 ELSE d.night END AS unapproved_overtime_night_minutes,
    -- 参考（普通残業に入らない分）: 所定外 = 8h 未満のスケジュールで退勤予定〜8h、
    -- 法定休日 = 休日時間（カ）側
    CASE WHEN d.extra < 0 THEN 0 ELSE d.extra END AS unapproved_extra_minutes,
    CASE WHEN d.legal_holiday < 0 THEN 0 ELSE d.legal_holiday END AS unapproved_holiday_minutes,
    d.ot_approved AS approved_overtime_raw_minutes,
    d.ot_punched AS punched_overtime_raw_minutes
   FROM kot.hr_records h
     CROSS JOIN LATERAL (
       SELECT
         s.ot_punched - s.ot_approved AS ot,
         s.ot_approved,
         s.ot_punched,
         (h.ot_night_punched + h.ot_nonlegal_holiday_night_sched_punched
           + h.ot_nonlegal_holiday_night_extra_punched + h.ot_nonlegal_holiday_night_punched)
         - (h.ot_night + h.ot_nonlegal_holiday_night_sched
           + h.ot_nonlegal_holiday_night_extra + h.ot_nonlegal_holiday_night) AS night,
         (h.ot_extra_punched + h.ot_night_extra_punched)
         - (h.ot_extra + h.ot_night_extra) AS extra,
         (h.ot_legal_holiday_punched + h.ot_legal_holiday_night_punched)
         - (h.ot_legal_holiday + h.ot_legal_holiday_night) AS legal_holiday
       FROM (SELECT
         h.ot_normal + h.ot_nonlegal_holiday_sched + h.ot_nonlegal_holiday_extra
           + h.ot_nonlegal_holiday AS ot_approved,
         h.ot_normal_punched + h.ot_nonlegal_holiday_sched_punched
           + h.ot_nonlegal_holiday_extra_punched + h.ot_nonlegal_holiday_punched AS ot_punched) s
     ) d
     LEFT JOIN kot.employees e ON e.username = h.employee_username
     LEFT JOIN kot.kot_employees ke ON ke.employee_code = e.employee_code
     LEFT JOIN directory.employee_directory ed ON ed.username = h.employee_username;

COMMIT;
