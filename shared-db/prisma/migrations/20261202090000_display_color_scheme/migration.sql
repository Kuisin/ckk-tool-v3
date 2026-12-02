-- 表示設定に「配色」を足す（本人が /profile/preferences で変える。
-- text_scale / bold_text / font_family と同じ並び）。
--
--   light = 明るい配色（既定 — 従来どおり）
--   dark  = 暗い配色
--   auto  = OS / ブラウザの設定に従う（prefers-color-scheme）
--
-- 印刷用の画面と PDF は対象外・常に明るい配色（紙に暗い背景は刷らない）。
ALTER TABLE "app"."users"
  ADD COLUMN "color_scheme" VARCHAR(8) NOT NULL DEFAULT 'light';

-- font_family と同じく、値の集合は DB 側でも閉じる。
ALTER TABLE "app"."users"
  ADD CONSTRAINT "users_color_scheme_check"
  CHECK ("color_scheme" IN ('light', 'dark', 'auto'));
