-- feature-flags-seed.sql — 本番（main）で公開するアプリの明示有効化。冪等。
--
-- 適用: cd shared-db && pnpm remote sh -c 'psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f sql/feature-flags-seed.sql'
--
-- app-flags.ts の main ポリシー「明示的に is_enabled=true の行があるアプリのみ表示」
-- に対応。ここに列挙したアプリだけが本番ランチャー／ホームに表示される
-- （行の無いアプリは本番では非表示。dev は従来どおり既定表示）。
--
-- 公開セット: 販売フロント（試算・価格表・見積書）＋ 試算計算(設定) ＋
--             参照マスタ（取引先・製品・材種・承認グループ）＋
--             システム管理アプリ（system 権限のみに表示 — ユーザー管理・
--             アプリ管理・ファイル管理・操作履歴・リンク管理）＋ QRカード管理。
--
-- キーは app-list.ts の `key` と一致していなければならない（一致しない行は
-- どのアプリにも効かない死にデータ）。以前あった `app:system-settings:main` は
-- システム設定ハブ廃止で該当アプリが無くなったため、後継の
-- `app:user-management:main`（ZU11）へ置き換えた。

BEGIN;

INSERT INTO app.feature_flags (key, is_enabled, description, updated_at) VALUES
  ('app:trial-estimates:main',        true, '価格試算 本番公開',            now()),
  ('app:price-lists:main',            true, '価格表 本番公開',          now()),
  ('app:quotes:main',                 true, '見積書 本番公開',          now()),
  ('app:trial-pricing-engine:main',   true, '価格試算計算(設定) 本番公開',  now()),
  ('app:product-items:main',          true, '製品項目(設定) 本番公開',  now()),
  ('app:product-types:main',          true, '製品種別(設定) 本番公開',  now()),
  ('app:master-business-partners:main', true, '取引先 本番公開',        now()),
  ('app:master-products:main',        true, '製品 本番公開',            now()),
  ('app:master-material-types:main',  true, '材種 本番公開',            now()),
  ('app:master-approval-groups:main', true, '承認グループ 本番公開',    now()),
  ('app:docs:main',                   true, 'マニュアル 本番公開',      now()),
  ('app:admin-manual:main',          true, '管理マニュアル 本番公開（閲覧は admin_manual 権限）', now()),
  ('app:user-management:main',        true, 'ユーザー管理 本番公開',    now()),
  ('app:app-management:main',         true, 'アプリ管理 本番公開',      now()),
  ('app:file-management:main',        true, 'ファイル管理 本番公開',    now()),
  ('app:activity-log:main',           true, '操作履歴 本番公開',        now()),
  ('app:links:main',                  true, 'リンク管理 本番公開',      now()),
  ('app:kiosk-cards:main',            true, 'QRカード管理 本番公開',    now()),
  -- 税区分マスタ (CT11)。製品・取引先の課税区分の定義元で、請求書と見積書の
  -- 税額がここで決まる。本番で税率を直せないと税制改正に追従できないので公開する。
  ('app:master-tax-categories:main',  true, '税区分 本番公開',          now())
ON CONFLICT (key) DO UPDATE
  SET is_enabled = EXCLUDED.is_enabled, updated_at = now();

-- 料金マスタ（MC11）も dev 検証後に本番公開する。**本番で公開しないと
-- 料金項目を登録できず、指示書・出荷書の「追加料金」が選択肢ゼロで出る**ので、
-- 追加料金を本番で使い始めるときは必ずこの行を有効にすること:
--   ('app:master-charge-items:main', true, '料金マスタ 本番公開', now()),

-- 自社法人（OC11）も dev 検証後に本番公開する。公開しなくても書類は既定の法人
-- （= 従来の発行元）で刷られ続けるので壊れはしないが、TSP など別法人の拠点を
-- 付け替えるには本番で画面が要る。公開時は:
--   ('app:master-own-companies:main', true, '自社法人 本番公開', now()),

-- 端末管理（KD11）・キオスク設定（KD14）は dev 検証後に本番公開する。
-- 公開時にコメントを外して再適用:
--   ('app:kiosk-devices:main',  true, '端末管理 本番公開',     now()),
--   ('app:kiosk-settings:main', true, 'キオスク設定 本番公開', now())

-- 注文書取込（XO11）は取込フォルダ（INTAKE_DIR）が要る。main のアプリには
-- まだ設定・マウントが無いため非公開のまま。公開時は先に INTAKE_DIR を
-- 設定してフォルダをコンテナへマウントし、そのうえで:
--   ('app:order-intake:main', true, '注文書取込 本番公開', now())

-- 設計依頼書（WD11）は **承認フローの設定が前提**。承認設定（CA11）で
-- 「設計依頼書」の段を 1 つ以上作っておかないと、公開しても「承認依頼」が
-- 「承認フローが未設定です」で止まり、下書きから先へ進めない。
-- あわせて roles-seed.sql を本番へ再適用しておくこと（production ロールの
-- design_request R·U — 無いと担当者が通知を開いた先で 403 になる）。
--
-- **設計図（WD21）とセットで公開すること。** 依頼の「完了」には、その依頼を
-- 成果物とする版が 1 件以上必要で、版を登録できるのは設計図だけ。設計図を
-- 公開せずに設計依頼だけ出すと、進行中のまま完了できない依頼が溜まる。
-- 両方を済ませて dev で受け入れたら:
--   ('app:design-requests:main', true, '設計依頼書 本番公開', now()),
--   ('app:design-files:main',    true, '設計図 本番公開',     now())

-- 入出庫伝票（IM11）と棚卸（IC11）は **2 つセットで**公開する。伝票の一覧だけを
-- 出しても、そこに並ぶ「棚卸調整」を誰も起こせない（調整を起こす口は棚卸しか
-- 無い）。逆に棚卸だけを出すと、確定した調整が何を動かしたのかを追う先が無い。
-- また公開前に、その環境で
--   SELECT count(*) FROM app.inventory_transactions WHERE movement_id IS NULL;
-- が 0 であることを確かめること（移行前の行に伝票が付いていれば 0 になる）。
-- 0 でないまま公開すると、伝票の一覧に出てこない在庫の動きが残る。
-- 受け入れが済んだら:
--   ('app:inventory-movements:main', true, '入出庫伝票 本番公開', now()),
--   ('app:stock-takes:main',         true, '棚卸 本番公開',       now())

-- ログイン履歴（ZL14）は dev で記録が溜まるのを確認してから本番公開する。
-- 先に本番の env（LOGIN_ATTEMPT_PEPPER / CORPORATE_CIDRS /
-- TRUSTED_PROXY_HOPS）を入れておくこと — 未設定でも落ちないが、相関キーも
-- 所有区分も付かない空の履歴になる。公開時:
--   ('app:login-history:main', true, 'ログイン履歴 本番公開', now())

-- AI プロバイダ（XI11）は **本番の env に SETTINGS_ENCRYPTION_KEY を入れてから**
-- 公開する。未設定のままだと API トークンを保存できず（守れない秘密は預からない
-- 方針で、保存自体を拒否する）、画面を開いても何もできない。鍵は環境ごとに別
-- （openssl rand -base64 32）。公開時:
--   ('app:ai-provider:main', true, 'AI プロバイダ 本番公開', now())

-- バグ報告（GB11）は利用者が自分の送信記録と GitHub Issue のリンクを見る画面。
-- 報告ボタン自体はヘッダーにあり公開とは無関係に動く。GitHub 連携は画面から
-- 設定するトークンを SETTINGS_ENCRYPTION_KEY で暗号化するので、本番の env に
-- 鍵が入っていることを確かめてから公開する。公開時:
--   ('app:bug-reports:main', true, 'バグ報告 本番公開', now())

-- 通知メール（CN11）は dev でダイジェストが期待どおりの量になるのを見てから
-- 本番公開する。**画面が無くてもダイジェスト自体は動く**（既定 = まとめて送る）
-- ので、公開は「管理者が間隔と即時種別を変えられるようにする」ためのもの。
-- 公開時:
--   ('app:notification-email:main', true, '通知メール 本番公開', now())

-- 取引先ポータル（XP11）は **feature_flags では公開しない**。
-- 公開判断は coolify/apps/nextjs-web/src/config/dev-features.json の 1 本が正で、
-- そこに "main" を足す PR とデプロイが要る。ここに
-- ('app:portal-admin:main', true, ...) を置くと「DB の行 1 つで本番を開ける」
-- という誤った期待を残すので、意図的に書かない。
--
-- なぜコードに置くのか: dev と main は同じ DB を共有しているので、この表の行は
-- ZA11 の画面から誰でも切り替えられる。社外向けの未完成な口が本番で開くのを
-- 「画面のうっかり」で起こせる状態にしない。

-- 再研磨品目（MP21）は **単独で公開しても使えない**。再研磨は専用アプリを持たず、
-- 注文請書 → 注文明細 → 指示書 → 出荷書 → 請求書 の通常の鎖をそのまま流れるので、
-- 値段のマスタだけ本番に出しても注文を受ける口が無い。そしてその鎖は**丸ごと
-- 未公開**（下のどれも本番の行が無い）— つまり再研磨の公開は「MP21 を足す」話
-- ではなく「受注から請求までを本番で開ける」判断の一部になる。
--
-- 併せて必要なもの:
--   * 不良種類（MQ21）に「返却（再研磨不可）」を登録する。これは
--     extended-master-seed.sql（dev 専用）にしか無く、本番には入らない。
--     無いと研ぎ直せない工具を記録できない
--   * 工程マスタ（MR11）で再研磨工程リストを 1 本作る。再研磨の指示書は
--     有効なリストが無いと工程を組めない（工程カタログの行自体は
--     マイグレーション 20261106090001 で本番にも入っている）
-- 鎖ごと公開すると決めたときに、まとめてコメントを外して再適用:
--   ('app:master-regrind-items:main', true, '再研磨品目 本番公開',   now()),
--   ('app:order-acceptances:main',    true, '注文請書 本番公開',     now()),
--   ('app:order-lines:main',          true, '注文明細 本番公開',     now()),
--   ('app:work-orders:main',          true, '指示書 本番公開',       now()),
--   ('app:pending-work-orders:main',  true, '未処理指示書 本番公開', now()),
--   ('app:delivery-orders:main',      true, '出荷書 本番公開',       now()),
--   ('app:pending-shipments:main',    true, '未処理出荷書 本番公開', now()),
--   ('app:invoices:main',             true, '請求書 本番公開',       now())
--
-- **このフラグはランチャーの表示だけ。** requireAppRead は権限しか見ないので、
-- 権限を持つ利用者は URL を直に叩けば入れる（アクセス制御ではない）。

COMMIT;
