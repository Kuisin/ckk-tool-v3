# Feature Plan

製造業務管理システムの機能実装計画。`_docs/business_flow.md` と `_docs/manufacturing_details.md` に記載の業務フロー、`_specs/tables.md` のデータモデル、`_specs/techstack.md` の技術スタックに基づく。

このファイルは詳細な仕様を整理し、以下のセクションごとのファイルに分割しています。

## 技術スタック概要

| 領域 | 採用技術 |
|------|----------|
| フレームワーク | Next.js 16.x (App Router, Turbopack) |
| UI | Mantine v9 + mantine-datatable + Tabler Icons |
| DB | PostgreSQL 17 + PGroonga / Prisma ORM v7 |
| キャッシュ/Pub-Sub | Valkey 8.1 |
| PDF 生成 | Gotenberg 8.17 |
| ファイル | SeaweedFS |
| リアルタイム | SSE (Next.js Route Handler) |
| 認証 | Auth.js v5 (Samba AD LDAP) |
| バックグラウンドジョブ | BullMQ |
| 国際化 | next-intl + messages/ JSON |
| 会計連携 | TKC FX4クラウド (仕訳 CSV エクスポート) |

## 詳細セクション

- `_specs/feature/01-sales.md` — §1 価格・見積、§2 注文受付・価格差異、§3 注文明細・指示書
- `_specs/feature/02-production.md` — §4 製品在庫照合、§5 素材判断・素材在庫、§6 生産判断・部門承認、§7 製造ワークフロー実行
- `_specs/feature/03-shipping-billing.md` — §8 出荷・納品、§9 会計・請求
- `_specs/feature/04-design-and-master-management.md` — §10 設計依頼、マスタ管理
- `_specs/feature/05-cross-cutting-and-appendix.md` — 横断的機能、採番ルール、実装優先順位、関連ドキュメント、Side Systems
- `_specs/feature/06-document-dispatch.md` — 書類の送付（メール・ポータル・郵送・FAX）、社外アクセスの有効期限・削除の承認、送付状況と分析

## 参考ドキュメント

- `_docs/business_flow.md`
- `_docs/manufacturing_details.md`
- `_specs/tables.md`
- `_specs/techstack.md`
- `_specs/structure.md`
