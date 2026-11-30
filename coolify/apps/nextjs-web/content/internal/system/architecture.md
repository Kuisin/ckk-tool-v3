---
title: "システム構成（C4 モデル）"
description: "CKK 業務管理システムの全体像を C4 モデルの 3 段（システムコンテキスト・コンテナ・コンポーネント）で示す。社外のサービスとの接続、各コンテナの役割、nextjs-web の中身と機能の一覧。"
---
CKK 業務管理システムがどこと話し、何で出来ているかを、**C4 モデル**の考え方で 3 段に分けて示します。上の段ほど大づかみで、下の段ほど細かくなります。

| 段 | 見るもの | 答える問い |
|---|---|---|
| 1. システムコンテキスト | システム全体を 1 つの箱として、使う人と外部のサービス | 誰が使い、社外のどこと繋がっているか |
| 2. コンテナ | サーバーで動いているアプリ・DB・周辺サービス | 何が動いていて、どれがどれを呼ぶか |
| 3. コンポーネント | 本体アプリ（nextjs-web）の中の部品 | 機能はどこに実装されているか |

**図の読み方** — 色が箱の種類を表します。

| 色 | 種類 |
|---|---|
| 紺 | 人（利用者） |
| 青 | このシステム（またはその中のコンテナ） |
| 水色 | コンテナの中の部品（コンポーネント） |
| 灰 | 外部のシステム（社外のサービス・別サーバー） |
| 点線の囲み | 境界（システム・サーバー・アプリ） |

> **この図は「設計の地図」です。** 実際に何が動いているかの正は `coolify/README.md`（スタックの地図）とリポジトリの中身です。サービスを足したり外したりしたときは、このページも直してください。

## 1. システムコンテキスト

システム全体を 1 つの箱とみなし、使う人と、社外のサービスとの繋がりだけを描いたものです。

```mermaid
flowchart TD
  emp(["社員<br/>[人]<br/>ブラウザで業務を行う"]):::person
  op(["現場作業者<br/>[人]<br/>共有端末で工程を実行する"]):::person
  ptn(["取引先<br/>[人]<br/>注文書を送り、書類を受け取る"]):::person
  adm(["システム管理者<br/>[人]<br/>設定・運用・リリース"]):::person
  n8n["n8n ほか外部連携<br/>[外部システム]<br/>API で読み、Webhook を受ける"]:::ext
  gh["GitHub<br/>[外部システム]<br/>ソースとデプロイの起点"]:::ext
  cf["Cloudflare<br/>[外部システム]<br/>公開トンネル・DNS"]:::ext
  ckk["CKK 業務管理システム<br/>[ソフトウェアシステム]<br/>販売・購買・生産・在庫・出荷・請求・マスタ"]:::system
  idp["Samba AD / Authentik<br/>[外部システム・別サーバー]<br/>社員の ID と SSO（VPN 越し）"]:::ext
  sakura["さくらのメールサーバー<br/>[外部システム]<br/>通知の送信・注文書メールの受信"]:::ext
  ai["外部 AI プロバイダ<br/>[外部システム・任意]<br/>OpenAI 互換 / Anthropic / Gemini"]:::ext
  push["プッシュ配信サービス<br/>[外部システム]<br/>ブラウザの Web Push"]:::ext
  fx["為替レート API<br/>[外部システム]<br/>open.er-api.com"]:::ext
  kot["King of Time<br/>[外部システム]<br/>勤怠"]:::ext
  tkc["TKC FX4クラウド<br/>[外部システム]<br/>会計"]:::ext

  emp -->|"HTTPS"| cf
  op -->|"HTTPS（共有端末）"| cf
  ptn -->|"ポータル・書類リンク"| cf
  n8n -->|"API（Bearer）"| cf
  cf -->|"トンネル"| ckk
  adm -->|"push・マージ"| gh
  gh -->|"Webhook でビルド"| ckk
  ckk -->|"LDAP 同期・OIDC"| idp
  ckk -->|"SMTP で送信 / IMAP で受信"| sakura
  ptn -.->|"注文書メール"| sakura
  ckk -->|"読み取り（設定したときだけ）"| ai
  ckk -->|"通知"| push
  ckk -->|"日次でレート取得"| fx
  ckk -->|"勤怠を取込"| kot
  ckk -.->|"仕訳 CSV（人が取り込む）"| tkc
  ckk -->|"Webhook（合図だけ）"| n8n

  classDef person fill:#08427b,stroke:#052e56,color:#ffffff
  classDef system fill:#1168bd,stroke:#0b4884,color:#ffffff
  classDef ext fill:#8c8c8c,stroke:#6b6b6b,color:#ffffff
```

### 外部のサービス

| サービス | 何に使うか | 繋がり方 | 止まったら |
|---|---|---|---|
| Samba AD / Authentik | 社員の ID（AD → 社員名簿の同期）と SSO | `vpn-ldap` から VPN 越し。IdP は**別サーバー** | SSO が通らない。SSO は社内 LAN / VPN からしか完了しない（ネットワークの性質で、不具合ではない） |
| Cloudflare | 公開ドメインのトンネル（`app.ckk-tool.co.jp` ほか）と DNS（証明書の DNS-01） | `cloudflared` が外へ張るトンネル。受け口のポートは開けていない | 社外からは見えない。LAN からは `nginx-proxy` 経由で使える |
| さくらのメールサーバー | 通知メールの送信（`no-reply@`）と、注文書メールの受信（`order-intake@`）。メールボックスの作成も | 送信は `mailrelay` → さくら（SMTP 認証）。受信は `intake-gateway` が IMAP で巡回。作成は admintools がコントロールパネルを操作 | 送信はリレーが再送する。受信は溜まるだけで、復旧後に取り込まれる |
| 外部 AI プロバイダ | 注文書・納品書の読み取りと、AI 補助（キーワード候補）の**モデル** | `po-extract` から HTTPS。**SY0E で設定したときだけ**。既定はローカルの ollama | 設定していなければ無関係。設定していれば読み取りが失敗し、人が入力する |
| プッシュ配信サービス | ブラウザへのプッシュ通知 | nextjs-web が Web Push（VAPID）で送る | アプリ内とメールの通知は届く |
| 為替レート API | 通貨マスタの換算レート（100 円基準） | `fx-rates` が日次で取得 | 前回のレートのまま（分析用の換算なので業務は止まらない） |
| King of Time | 勤怠データ（Metabase の労務ダッシュボード） | `kot-import` が取得 | ダッシュボードが古くなるだけ |
| TKC FX4クラウド | 会計 | **直接は繋がない。** SY0J の仕訳 CSV を人が取り込む | — |
| n8n ほか外部連携 | 業務データを使う外部の自動化 | `/api/v1`（読み取り API）と外向き Webhook（SY0I） | 外部側の処理が遅れるだけ。Webhook は再送される |
| GitHub | ソースコードと、デプロイの起点 | push / マージで Coolify が自動ビルド（SSH デプロイキー） | 新しい版が出ないだけ。動いている版はそのまま |

## 2. コンテナ

サーバー（`192.168.50.15`）で動いているものを、**業務の流れ**と**運用**の 2 枚に分けて描きます。アプリと DB・ファイル・PDF 生成は **dev と main で 1 組ずつ**（何も共有しない）動いていますが、図では 1 組だけ描いています。例外は GPU の `ollama` と、`common` 環境に 1 つだけ置く周辺サービスです。

### 2-1. 業務の流れ

```mermaid
flowchart TD
  emp(["社員<br/>[人]"]):::person
  op(["現場作業者<br/>[人]<br/>Android ラッパーの共有端末"]):::person
  ptn(["取引先<br/>[人]"]):::person
  pi(["管理ディスプレイ<br/>[Raspberry Pi・ブラウザ]"]):::person

  subgraph edge["入口"]
    cfd["cloudflared<br/>[コンテナ]<br/>公開トンネル"]:::container
    ngx["nginx-proxy<br/>[コンテナ]<br/>LAN の TLS 終端"]:::container
  end

  subgraph sys["CKK 業務管理システム（dev / main で 1 組ずつ）"]
    web["nextjs-web<br/>[Next.js 16]<br/>本体 — 画面・API・PDF・通知・ジョブ"]:::container
    kiosk["nextjs-kiosk<br/>[Next.js + WebSocket]<br/>共有端末 — QR + PIN・工程実行"]:::container
    po["po-extract<br/>[FastAPI]<br/>OCR + Vision + LLM の読み取り"]:::container
    db[("ckk-db<br/>[PostgreSQL 17 + PGroonga + pg_cron]<br/>業務データ・権限・監査・採番")]:::container
    s3[("seaweedfs<br/>[S3 API]<br/>PDF・添付・図面・写真")]:::container
    gb["gotenberg<br/>[コンテナ]<br/>HTML → PDF"]:::container
    dir[("取込フォルダ<br/>[INTAKE_DIR]<br/>注文書ファイル")]:::container
  end

  subgraph common["共有の周辺（common 環境）"]
    oll["ollama<br/>[GPU・dev と main で共有]<br/>ローカルの Vision / LLM"]:::container
    ig["intake-gateway<br/>[Python]<br/>注文書メールの受信"]:::container
    mr["mailrelay + mail-api<br/>[Postfix]<br/>送信メールの中継"]:::container
    ldap["vpn-ldap + ldap-sync<br/>[OpenVPN + socat]<br/>AD・IdP への経路"]:::container
    fxr["fx-rates<br/>[コンテナ]<br/>為替レートの取得"]:::container
    kotc["kot-import<br/>[コンテナ]<br/>勤怠の取込"]:::container
    mb["Metabase + open-webui<br/>[コンテナ]<br/>BI・社内 AI チャット"]:::container
  end

  idp["Samba AD / Authentik"]:::ext
  sakura["さくらのメールサーバー"]:::ext
  ai["外部 AI プロバイダ"]:::ext
  push["プッシュ配信サービス"]:::ext
  fx["為替レート API"]:::ext
  kot["King of Time"]:::ext
  n8n["n8n ほか外部連携"]:::ext

  emp -->|"HTTPS"| cfd
  emp -->|"HTTPS（LAN）"| ngx
  op --> cfd
  ptn --> cfd
  pi --> ngx
  n8n -->|"/api/v1"| cfd
  cfd --> web
  cfd --> kiosk
  ngx --> web
  ngx --> kiosk
  web -->|"SQL"| db
  kiosk -->|"SQL"| db
  web -->|"ファイル"| s3
  web -->|"PDF 生成"| gb
  web -->|"読み取り依頼"| po
  web -->|"走査"| dir
  po --> oll
  po -.->|"任意"| ai
  ig -->|"添付を置く（main のみ）"| dir
  ig -->|"IMAP"| sakura
  web -->|"メール"| mr
  mr -->|"SMTP"| sakura
  web -->|"Web Push"| push
  web -->|"Webhook"| n8n
  web -->|"OIDC"| ldap
  ldap --> idp
  ldap -->|"社員名簿"| db
  fxr --> fx
  fxr -->|"レート"| db
  kotc --> kot
  kotc -->|"勤怠"| db
  mb -->|"分析ビュー（読み取り専用）"| db

  classDef person fill:#08427b,stroke:#052e56,color:#ffffff
  classDef container fill:#438dd5,stroke:#2e6295,color:#ffffff
  classDef ext fill:#8c8c8c,stroke:#6b6b6b,color:#ffffff
```

| コンテナ | 役割 | 環境 |
|---|---|---|
| `nextjs-web` | 本体。全カテゴリの画面、Server Action（書き込み）、`/api/*`（PDF・SSE・取込・外部 API）、通知、定期処理（取込ポーラー・通知メール・締日オートラン・Webhook 配送）、マニュアル（`/manual`・`/admin-manual`）、取引先ポータル（`/portal`） | dev / main |
| `nextjs-kiosk` | 共有端末。QR カード + PIN のログイン、工程実行・指示書スキャン・指示書一覧。**書き込みを自分で持つ**（本体の内部 API を呼ばない）。端末の在席を WebSocket で配る（本体の SY09 が見る）。管理ディスプレイ（`/display`）の配信もここ | dev / main |
| `po-extract` | 書類の読み取り（3 段: OCR → Vision → LLM）と、紙なしの AI 補助 `/generate`。内部専用 | dev / main |
| `ckk-db` | PostgreSQL 17。業務データ・権限ビュー・監査ログ・書類番号の採番（トリガー）・全文検索（PGroonga）・DB 側の定期処理（pg_cron） | dev / main |
| `seaweedfs` / `gotenberg` | ファイル本体（S3 API）/ PDF 生成（HTML → PDF） | dev / main |
| `ollama` | ローカルの Vision / LLM。GPU が 1 組なので**両環境で共有**（状態を持たない） | 共有 |
| `intake-gateway` | `order-intake@` を IMAP で巡回し、添付を**本番の**取込フォルダへ置く。DB にもアプリにも繋がない | common（1 つ） |
| `mailrelay` / `mail-api` | 送信メールの中継（失敗しても再送） | common |
| `vpn-ldap` / `ldap-sync` | AD への VPN 経路と社員名簿の同期。IdP（`auth.ckk-tools.loc`）への経路もここ | common |
| `fx-rates` / `kot-import` | 為替レート / 勤怠の取込 | common |
| Metabase / open-webui | BI ダッシュボード（`analytics` ビュー）/ 社内 AI チャット（metabase-mcp 経由で業務データを読む） | common |
| `cloudflared` / `nginx-proxy` | 社外からの入口（トンネル）/ LAN の TLS 終端。どちらも `coolify` ネットワークの別名（`web` / `kiosk` …）へ向ける | common / 直接デプロイ |

### 2-2. 運用（デプロイ・バックアップ・監視）

```mermaid
flowchart TD
  adm(["システム管理者<br/>[人]"]):::person
  gh["GitHub<br/>[外部システム]"]:::ext

  subgraph host["サーバー docker-mac-pro（192.168.50.15）"]
    cool["Coolify<br/>[コンテナ]<br/>ビルド・デプロイ・ロールバック"]:::container
    mig["db-migrate<br/>[コンテナ]<br/>マイグレーション適用"]:::container
    vid["manual-videos<br/>[コンテナ]<br/>マニュアル動画の録画"]:::container
    apps["業務アプリ<br/>[nextjs-web / nextjs-kiosk / po-extract]"]:::container
    db[("ckk-db<br/>[PostgreSQL 17]")]:::container
    s3[("seaweedfs<br/>[S3 API]")]:::container
    bk["db-backup<br/>[コンテナ群]<br/>差分ベースバックアップ・論理ダンプ・復元"]:::container
    adt["admintools<br/>[FastAPI]<br/>メール口の管理・バックアップの復元"]:::container
    mon["monitoring<br/>[Grafana + Loki + Prometheus + Alloy]<br/>ログ・メトリクス・アラート"]:::container
    ptr["Portainer<br/>[コンテナ]<br/>コンテナの確認"]:::container
    wl["Weblate<br/>[コンテナ]<br/>画面文言の翻訳"]:::container
  end

  adm -->|"PR・マージ"| gh
  gh -->|"Webhook"| cool
  cool -->|"ビルド・起動"| apps
  cool -->|"shared-db の変更で起動"| mig
  cool -->|"手動で起動"| vid
  mig -->|"migrate deploy + grants"| db
  vid -->|"動画を書く"| apps
  bk -->|"バックアップ"| db
  bk -->|"バックアップ"| s3
  adt -->|"復元の指示"| bk
  mon -.->|"ログ・メトリクスを集める"| apps
  wl -->|"翻訳の PR"| gh
  adm --> ptr
  adm --> mon
  adm --> adt

  classDef person fill:#08427b,stroke:#052e56,color:#ffffff
  classDef container fill:#438dd5,stroke:#2e6295,color:#ffffff
  classDef ext fill:#8c8c8c,stroke:#6b6b6b,color:#ffffff
```

- **デプロイは Coolify が行います。** `dev` へのマージで検証環境（`app-dev.ckk-tool.co.jp`）、`dev` → `main` の昇格 PR のマージで本番（`app.ckk-tool.co.jp`）に出ます。手でデプロイ・マイグレーションを当てる経路は意図的にありません。
- **Coolify の外に置いているのは 3 つだけ**です — Coolify 自身、`nginx-proxy`（80/443 を Coolify の Traefik と取り合うため）、`db-backup`（復旧手段を、復旧したい相手に依存させないため）。
- `manual-videos` は業務 DB に繋ぎません。コンテナの中に使い捨ての DB を立てて録画し、書き出した動画を nextjs-web が読み取り専用で配ります。

## 3. コンポーネント（nextjs-web）

本体アプリの中を、**入口・業務機能・共通の部品**の 3 層に分けて描きます。業務機能（画面）は共通の部品を通してだけ DB や外部と話します。

```mermaid
flowchart TD
  user(["社員・取引先・外部連携"]):::person

  subgraph webapp["nextjs-web"]
    subgraph entry["入口"]
      proxy["proxy.ts<br/>[ミドルウェア]<br/>ログインの関所"]:::component
      pages["画面<br/>[Server Component]<br/>一覧・詳細・フォーム"]:::component
      actions["Server Action<br/>[書き込み]<br/>権限 → 検証 → 保存 → 監査"]:::component
      routes["Route Handler<br/>[/api/*]<br/>PDF・SSE・アップロード・取込"]:::component
      api["外部 API<br/>[/api/v1]<br/>Bearer トークン・読み取り"]:::component
      docs["マニュアル<br/>[fumadocs]<br/>/manual・/admin-manual"]:::component
      portal["取引先ポータル<br/>[/portal]<br/>メール確認コード・書類リンク"]:::component
    end

    subgraph feat["業務機能"]
      sales["販売<br/>価格試算・価格表・見積書・注文請書・注文明細・設計依頼"]:::component
      pur["購買<br/>購買依頼・素材発注書・素材入荷・外注依頼"]:::component
      prod["生産<br/>指示書・工程ワークフロー・設計図・作業場所"]:::component
      inv["在庫<br/>在庫管理・入出庫伝票・棚卸・仕掛品"]:::component
      ship["出荷・請求<br/>出荷書・納品書・請求書・締日処理・会計連携"]:::component
      mst["マスタ・一般・システム<br/>取引先・製品・工程・承認設定 / 未処理一覧・フォーム・社内文書 / SY 各画面"]:::component
    end

    subgraph core["共通の部品（lib）"]
      authz["権限<br/>authz-core decide() + 特権アクセス"]:::component
      appr["承認フロー<br/>段・条件付きフロー・独自値の追加承認"]:::component
      audit["監査<br/>audit_logs・login_attempts"]:::component
      wf["工程・在庫の規則<br/>workflow-core / inventory（共有端末と twin）"]:::component
      price["価格<br/>価格表の解決・価格試算エンジン・税"]:::component
      notif["通知<br/>アプリ内・メールのまとめ送り・プッシュ"]:::component
      rt["リアルタイム<br/>LISTEN/NOTIFY → SSE"]:::component
      jobs["定期処理<br/>instrumentation.ts の setInterval"]:::component
      intake["取込<br/>フォルダ走査・読み取り・突合・学習"]:::component
      pdf["帳票<br/>HTML テンプレート → PDF"]:::component
      files["ファイル<br/>files 表 + S3"]:::component
      hook["Webhook 配送<br/>audit_logs を追う送信ボックス"]:::component
    end
  end

  db[("ckk-db")]:::container
  s3[("seaweedfs")]:::container
  gb["gotenberg"]:::container
  po["po-extract"]:::container
  mr["mailrelay"]:::container
  ext["プッシュ配信・n8n"]:::ext

  user --> proxy
  proxy --> pages
  proxy --> routes
  proxy --> api
  proxy --> docs
  proxy --> portal
  pages --> feat
  actions --> feat
  feat --> authz
  feat --> appr
  feat --> wf
  feat --> price
  feat --> audit
  routes --> pdf
  routes --> files
  routes --> rt
  api --> authz
  jobs --> intake
  jobs --> notif
  jobs --> hook
  appr --> notif
  authz --> db
  audit --> db
  wf --> db
  price --> db
  rt --> db
  intake --> po
  pdf --> gb
  files --> s3
  notif --> mr
  notif --> ext
  hook --> ext

  classDef person fill:#08427b,stroke:#052e56,color:#ffffff
  classDef container fill:#438dd5,stroke:#2e6295,color:#ffffff
  classDef component fill:#85bbf0,stroke:#5d82a8,color:#0b2540
  classDef ext fill:#8c8c8c,stroke:#6b6b6b,color:#ffffff
```

### 共通の部品が守っている約束

| 部品 | 約束 | 主なファイル |
|---|---|---|
| 権限 | 判定は `user_permissions` ビューの全行を `decide()` で束ねる。重要な操作はさらに特権アクセス（申請 → 承認 → 期限付き）を通る | `packages/authz-core`・`lib/authz.ts`・`lib/privileged-access.ts` |
| 書き込み | 権限の確認 → zod の検証 → 保存 → 監査ログ → 画面の再検証、の順。ファイルのアップロードだけは Route Handler | `lib/server-action.ts` |
| 採番 | 書類番号は **DB のトリガー**が保存の中で振る（自社法人 × 会計年度の連番） | `app.assign_document_number`・`lib/doc-number.ts` |
| 承認 | 書類種別ごとのフローを依頼時点で写し取る。段が無ければ素通し | `lib/approval-*.ts` |
| 工程・在庫 | 工程の実行可否と在庫の計上は、共有端末と**同じファイル**（twin）を使う | `lib/workflow-core.ts`・`lib/inventory.ts` |
| 通知 | アプリ内 → 見逃したものだけメールでまとめて → プッシュ。リアルタイムは Postgres の LISTEN/NOTIFY を SSE で流す | `lib/notification-*.ts`・`lib/realtime.ts` |
| 外部連携 | Webhook は「何が変わったか」の**合図だけ**を送り、値は API で読ませる（権限の判定を 1 か所に保つ） | `lib/webhook-*.ts`・`lib/api-*.ts` |

## 機能の一覧

カテゴリごとのアプリと、それを支えるコンテナです。アプリの正は `lib/app-list.ts`（操作コードは画面右上の検索から飛べます）。

| カテゴリ | アプリ（操作コード） | 主に使うコンテナ・外部 |
|---|---|---|
| 一般 | 未処理一覧 CM01・フォーム CM02・社内文書 CM03 | nextjs-web・ckk-db |
| 販売 | 価格試算 SA01・価格表 SA02・見積書 SA03・注文請書 SA04・注文明細 SA05・設計依頼書 SA06 | + gotenberg（PDF）・po-extract / intake-gateway（注文書の取込） |
| 購買 | 購買依頼 PU01・素材発注書 PU02・素材入荷 PU03・外注依頼 PU04 | + po-extract（見積書・納品書の読み取り） |
| 生産 | 指示書 PD02・未処理指示書 PD05・設計図 PD06・作業場所一覧 PD09 | + nextjs-kiosk（工程実行）・seaweedfs（図面） |
| 在庫 | 在庫管理 ST01・入出庫伝票 ST04・棚卸 ST05・手動入出庫 ST06 | nextjs-web・nextjs-kiosk |
| 出荷 | 出荷書 SH01・納品書 SH02・未処理出荷書 SH03 | + gotenberg |
| 請求 | 請求書 BL01・締日処理 BL02 | + gotenberg・TKC FX4クラウド（仕訳 CSV） |
| マスタ | 取引先・製品・材種・素材・工程・検査表・承認設定・拠点・作業場所・保管場所・税区分・料金・再研磨品目・自社法人（MS01〜MS0I） | + fx-rates（通貨） |
| ドキュメント | マニュアル DC01・管理マニュアル DC02 | + manual-videos（動画） |
| システム | ユーザー・権限・アプリ・ファイル・操作履歴・QR カード・端末・注文書取込・ログイン履歴・AI プロバイダ・通知メール・特権アクセス・取引先ポータル・外部 API・会計連携（SY01〜SY0J） | + vpn-ldap（AD）・mailrelay・外部 AI・プッシュ配信 |
| 共有端末 | 工程実行・指示書スキャン・指示書一覧 | nextjs-kiosk・ckk-db |
| 分析 | Metabase のダッシュボード・社内 AI チャット | Metabase・open-webui・kot-import |
