# syntax=docker/dockerfile:1
# manual-screenshots — マニュアルの画面イメージ（スクリーンショット）を撮る。1 環境 1 アプリ。
#
#   manual-screenshots-dev   branch dev   → /home/kaiseisawada/manual-screenshots/dev
#   manual-screenshots-main  branch main  → /home/kaiseisawada/manual-screenshots/main
#
# 画面イメージは git にもアプリのイメージにも入れない。**リポジトリにあるのは撮り方だけ**
# （tools/docs-screenshots/manifest.ts — 1 エントリ = 1 枚）で、このコンテナが起動時に
# それを走らせて撮り、ホストのディレクトリへ書き出す。nextjs-web は同じディレクトリを
# 読み取り専用で mount して /manual-media/shots で配る。
#
# **アプリのデプロイとは別**（動画の manual-videos と同じ）: watch_paths は撮り方と
# このディレクトリだけなので、ふだんのアプリの push では動かない。画面の見た目が
# 変わって撮り直したいときは `coolify/platform/deploy.sh manual-screenshots-dev` を流す。
#
# 動画（manual-videos）との違いは 2 つ:
#   - 共有端末（nextjs-kiosk）も起動する — キオスクのマニュアルの画面を撮るため
#   - PDF のタブを撮るので、隣の Gotenberg（gotenberg-dev / -main）を env で使う
#
# 中身は 1 コンテナで完結する（業務 DB には**一切つながない**）:
#   - Postgres（PGroonga）— このコンテナの中の使い捨て
#   - nextjs-web / nextjs-kiosk — イメージのビルド時に production build したもの
#   - Chromium（Playwright）— 撮る
#
# Build context = REPO ROOT（base_directory "/"、
# dockerfile_location "/coolify/apps/manual-screenshots/Dockerfile"）。
FROM node:24-bookworm-slim AS node

FROM groonga/pgroonga:4.0.6-debian-17

# Node 24（アプリと同じ版）。公式イメージから実行ファイルごと持ってくる。
COPY --from=node /usr/local/bin/node /usr/local/bin/node
COPY --from=node /usr/local/lib/node_modules /usr/local/lib/node_modules
RUN ln -s ../lib/node_modules/corepack/dist/corepack.js /usr/local/bin/corepack \
 && ln -s ../lib/node_modules/npm/bin/npm-cli.js /usr/local/bin/npm \
 && ln -s ../lib/node_modules/npm/bin/npx-cli.js /usr/local/bin/npx

ENV PNPM_HOME=/pnpm
ENV PATH=$PNPM_HOME:$PATH
ENV COREPACK_ENABLE_DOWNLOAD_PROMPT=0
ENV NEXT_TELEMETRY_DISABLED=1
ENV PLAYWRIGHT_BROWSERS_PATH=/ms-playwright
RUN corepack enable

# poppler-utils（pdftoppm）は PDF の 1 ページ目を画像にする撮影（検査表など — screenshots.spec.ts
# pdfFirstPage）に要る。無いと gs を探して落ちる（最初の撮影で 1 枚落ちた）。
# 日本語フォント。アプリは Noto Sans JP を指定しているが、Web フォントとして
# 配ってはいない（利用者の端末のフォントで描く）。入れないと録画の文字が全部
# 豆腐（□）になる。gzip はレガシー import（.sql.gz）の展開用。
#
# ベースイメージには PGroonga を入れるための外部 apt ソース（Apache Arrow /
# Groonga）が残っていて、署名鍵が期限切れだと `apt-get update` 全体が落ちる
# （実際に Arrow の鍵で落ちた）。PGroonga はもう入っているので、Debian 本体以外の
# ソースを外してから使う — 下の Playwright（--with-deps）も apt を使う。
RUN find /etc/apt/sources.list.d -type f ! -name 'debian.sources' -delete \
 && apt-get update \
 && apt-get install -y --no-install-recommends fonts-noto-cjk ca-certificates gzip poppler-utils \
 && rm -rf /var/lib/apt/lists/*

WORKDIR /repo

# ── 依存（変わりにくい順）────────────────────────────────────────────────────
# Chromium と OS の依存は Playwright の版にしか依らないので最初に入れる —
# スクリプトやアプリを直しただけのデプロイでは、この重い層がキャッシュに当たる。
COPY tools/docs-screenshots/package.json tools/docs-screenshots/pnpm-lock.yaml tools/docs-screenshots/.npmrc tools/docs-screenshots/
RUN --mount=type=cache,id=pnpm,target=/pnpm/store \
    cd tools/docs-screenshots \
 && pnpm install --frozen-lockfile --ignore-workspace \
 && pnpm exec playwright install --with-deps chromium \
 && rm -rf /var/lib/apt/lists/*

COPY shared-db/package.json shared-db/pnpm-lock.yaml shared-db/
RUN --mount=type=cache,id=pnpm,target=/pnpm/store \
    cd shared-db && pnpm install --frozen-lockfile --ignore-workspace --ignore-scripts

COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY packages/authz-core/package.json packages/authz-core/
COPY coolify/apps/nextjs-web/package.json coolify/apps/nextjs-web/
COPY coolify/apps/nextjs-kiosk/package.json coolify/apps/nextjs-kiosk/
RUN --mount=type=cache,id=pnpm,target=/pnpm/store \
    pnpm install --frozen-lockfile --filter nextjs-web... --filter nextjs-kiosk...

# ── アプリ（録画する対象）───────────────────────────────────────────────────
COPY packages ./packages
COPY shared-db ./shared-db
COPY tools/swimlane ./tools/swimlane
COPY coolify/apps/nextjs-web ./coolify/apps/nextjs-web
COPY coolify/apps/nextjs-kiosk ./coolify/apps/nextjs-kiosk
# スキーマは shared-db が正。各アプリの prisma/schema は同期した写しなので、
# ここでも同期し直してから生成する（CI と同じ手順）。
RUN cd coolify/apps/nextjs-web && pnpm db:sync-schema && pnpm db:generate
RUN cd coolify/apps/nextjs-kiosk && pnpm db:sync-schema && pnpm db:generate
# フッターに出る版は撮影と同じ固定値（録画のたびに変わらないように）。
RUN cd coolify/apps/nextjs-web \
 && NEXT_PUBLIC_APP_VERSION=0.1.0-local NEXT_SKIP_TYPE_CHECK=1 pnpm build
RUN cd coolify/apps/nextjs-kiosk \
 && NEXT_PUBLIC_APP_VERSION=0.1.0-local pnpm build

# ── 撮り方（いちばん変わりやすいので最後）───────────────────────────────────
COPY tools/data-migration/imports ./tools/data-migration/imports
COPY tools/docs-screenshots ./tools/docs-screenshots

COPY coolify/apps/manual-screenshots/entrypoint.sh /usr/local/bin/manual-screenshots-entrypoint
RUN chmod +x /usr/local/bin/manual-screenshots-entrypoint

# 撮影が最後まで通ったときだけ healthy（entrypoint が /tmp/shots-ok を置く）。
# 300 枚近くを撮るので 20〜30 分かかる: 30s + 15s × 240 = 約 60 分まで待つ。
# 途中で落ちたときは entrypoint が非 0 で終了するので、上限を待たずにデプロイが失敗になる。
# ヘルスチェックの出力は Coolify のデプロイログに「Healthcheck logs: …」として毎回載る。
# そこへ進み具合（何回目・何件済み・失敗・経過）を 1 行で出す（recorder-progress.sh）。
HEALTHCHECK --interval=15s --timeout=5s --start-period=30s --retries=240 \
  CMD /repo/tools/docs-screenshots/scripts/recorder-progress.sh /tmp/recorder.log /tmp/shots-ok /tmp/shots-failed

# ベースイメージの ENTRYPOINT（postgres を起動するもの）は使わない —
# こちらの entrypoint が必要なときに自分で呼ぶ。
ENTRYPOINT []
CMD ["manual-screenshots-entrypoint"]
