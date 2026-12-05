# nextjs-portal — 取引先ポータル（社外向け）

`app-ex.ckk-tool.co.jp`（dev は `app-ex-dev.ckk-tool.co.jp`）で動く、**社外の人が
触れる唯一の業務アプリ**。社内アプリ（`app.ckk-tool.co.jp`）は LAN / VPN 専用にし、
インターネットに出るのはこれだけにする。

## 何が違うのか

**ソースは `coolify/apps/nextjs-web` と同じ**。このディレクトリにあるのは
Dockerfile だけで、違いは 3 つ:

| | 社内アプリ `nextjs-web` | 取引先ポータル `nextjs-portal` |
|---|---|---|
| イメージに入るルート | 全部（`/portal` を除く） | `/portal/**` と `/api/health` だけ |
| DB ロール | `app`（業務スキーマの読み書き） | `portal`（許可リストだけ） |
| 渡す秘密 | 全部 | DB・メール・相関キーの pepper だけ |

ルートを分けているのは実行時の旗ではなく**ビルド**
（`nextjs-web/scripts/prune-surface.mjs`）。社外に出るイメージには社内の画面も
Server Action も入っていないので、env を間違えても社内の画面は出ようがない。
DB ロールは二重の止め — ポータルが乗っ取られても、届くのは
`shared-db/sql/grants.sql` の `portal` の節に書いた表だけ（社員・権限・設定・
原価・在庫・製造・監査には届かない）。

行の絞り込み（この取引先の書類だけを見せる）はアプリの側
（`lib/portal-access.ts`）のまま。

## 検査

```bash
cd tools/docs-screenshots
pnpm e2e:portal        # シード → ポータルの面でビルド → portal ロールで起動 → 検査
```

CI の `portal` ジョブと `pnpm check` の browser 段が同じものを回す。見ているのは
(1) 社内のページ・API が 404 であること (2) `permission denied` が出ないこと
(3) 認証イベントと閲覧記録が実際に書けていること（書き込みは失敗を握りつぶす
作りなので、数で確かめる）。

**ポータルに問い合わせを足したら** `grants.sql` の `portal` の節と
`shared-db/ci/sql-tests/role-privileges.sql` の一覧に足す。足し忘れは上の検査が
止める。

## 環境への出し方（サーバーで・1 回だけ）

順番が大事 — 前の段が済む前に次へ進むと、権限の無いロールで繋いで全部落ちる。

```bash
# 0. この変更が dev（本番は main）に merge され、db-migrate-* のデプロイが成功している

# 1. DB ロールのパスワードと LOGIN（kiosk / portal）。共有端末の接続先も kiosk へ替わる
bash ~/stacks/coolify/add-db-app-roles.sh dev
./deploy.sh kiosk-dev

# 2. ポータルのアプリを登録して出す
bash ~/stacks/coolify/add-portal-apps.sh dev
./deploy.sh portal-dev
./deploy.sh dev                 # 社内アプリが PORTAL_BASE_URL を読み直す

# 3. 中から確かめる
docker run --rm --network coolify curlimages/curl -s -o /dev/null -w '%{http_code}\n' http://portal-dev:3000/portal/login   # 200
docker run --rm --network coolify curlimages/curl -s -o /dev/null -w '%{http_code}\n' http://portal-dev:3000/login          # 404
```

### 4. Cloudflare Tunnel（公開ホスト名）

トンネルは remotely-managed なので、設定は API で読み、`ingress` を直して丸ごと
書き戻す（トークンと URL は リポジトリルートの CLAUDE.md「Secrets」）。

足すもの:

| hostname | service |
|---|---|
| `app-ex-dev.ckk-tool.co.jp` | `http://portal-dev:3000` |
| `app-ex.ckk-tool.co.jp` | `http://portal-main:3000` |

DNS は各ホスト名を `<tunnel-id>.cfargotunnel.com` への CNAME（proxied）にする。

### 5. 社内アプリを LAN / VPN 専用にする

ポータルが `app-ex` で動いているのを確かめてから:

1. トンネルの `ingress` から `app.ckk-tool.co.jp` / `app-dev.ckk-tool.co.jp` を外す。
2. その 2 つの DNS を、トンネルの CNAME から **`192.168.50.15` への A レコード
   （proxy なし）** に替える。LAN では従来どおり nginx-proxy が TLS を終端し、
   VPN の利用者も同じ名前で届く（プライベートアドレスを指す公開 DNS — 外からは
   届かないだけ）。

**外すと社外から届かなくなるもの**（決めたうえで外すこと）:

- 公開マニュアル `/manual`（VPN の外では読めなくなる）
- `/api/v1`（外部 API）と `/api/intake/inbound` — LAN の外から叩いている連携があれば止まる
- 通知メール・プッシュ通知のリンク（VPN の外のスマートフォンでは開けない）

社員のログイン（SSO）は元から LAN / VPN でしか完了しないので、画面の利用は
ほとんど変わらない。

## まだ閉じていないもの

- **ファイル置き場に認証が無い。** ポータルは `SEAWEED_FILER_URL` へ直に繋ぐので、
  乗っ取られると鍵（パス）を知っているファイルは読める。読み取り専用の口を前に
  置くのが筋だが、下のネットワークの分離とセットでないと意味が無い。
- **`coolify` 網が平ら。** ポータルのコンテナから他のサービス（prisma-studio /
  ollama / metabase …）へ名前で届く。DB・ファイル・メールだけを載せた別の網へ
  移すのが次の一手（Coolify で 1 アプリに別の網を持たせられるかは未確認）。
- **行の絞り込みはアプリのコード。** DB の行レベルセキュリティ（RLS）で
  二重にするのは今後。
- **本番（main）のポータルは 2026-12-05 に開けた** — `config/dev-features.json` の
  `portal` に main を足した（社内の XP11 も本番で使えるようになる）。止めたいときは
  そこから main を外して昇格する（`app-ex.ckk-tool.co.jp` は全ページ 404 に戻る）。
