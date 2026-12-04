# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.
Always commit per feature and record change.

## Git workflow (required)

**Always create a new feature branch _before_ starting any feature or change —
never begin work on `dev` or `main`.** Branch first (`git checkout -b <name>`
off up-to-date `dev`), do the work there, and **open a PR against `dev` once the
work is done**. Never commit straight to `dev` or `main`.

**You may merge PRs into `dev`, but NEVER merge to `main`** — production promotion
(`dev`→`main`) is the user's and is done only by them. So: branch first → work →
PR → merge to `dev` = allowed; merging to `main` = not allowed (prepare the
promotion PR and leave it for the user).

**Promotion merge method (required)** — the `dev`→`main` promotion PR must be
merged with **"Create a merge commit"**, never squash/rebase. A squash promotion
creates a `main`-only commit, so `dev` and `main` histories diverge and **every
later promotion PR conflicts** on files touched since (this happened with
`docs-tree.ts`).

**`git merge-base --is-ancestor origin/main origin/dev` failing is NORMAL — do
not open a sync PR for it.** Each promotion leaves a merge commit that exists
only on `main`, so `dev` legitimately "does not contain" `main` right after every
promotion. `promotion-guard.yml` knows this: it first tries `is-ancestor`, and if
that fails it runs `git merge-tree` to test whether the merge would *actually*
conflict. Only a real conflict fails the check. (Two needless sync PRs were
opened against this misreading — the guidance here was stale, not the guard.)

A sync PR into `dev` is only needed when the guard reports a **real conflict**
(`merge-tree` exit 1) — i.e. content genuinely diverged, usually from a squashed
promotion. Then merge `origin/main` into `dev` (resolve in favour of `dev` unless
`main` has content `dev` lacks), and merge that PR **with a merge commit** —
squashing it flattens the join and defeats the fix.

CI enforces both rules on PRs to `main` via
`.github/workflows/promotion-guard.yml` (head must be `dev`; the merge must not
conflict).

**Branch cleanup — the remote side is automatic.** `.github/workflows/branch-archive.yml`
runs on every merged PR: it tags the head branch as **`refs/tags/archive/<branch>`**
and then deletes the branch. Restore one with
`git push origin refs/tags/archive/<name>:refs/heads/<name>`. Long-lived branches
are only `dev`, `main` and `gh-pages`, and the workflow skips them by name —
**do not** turn on GitHub's *Automatically delete head branches* setting instead:
this repo is private on a plan without branch protection / rulesets (the API
returns 403), so that setting would delete `dev` the moment a `dev`→`main`
promotion PR is merged.

Locally you still prune yourself: `git fetch --prune`, then
`git branch -d <branch>` (or `git branch -vv | grep ': gone]'` to find them all).

## コミット・PR の書き方（dev へ入れるもの — required）

**dev → main の昇格 PR の本文は、dev へ入った PR とコミットから機械的に作られる**
（`.github/workflows/promotion-pr.yml` → `tools/ci/promotion-pr-body.sh`。**AI は使わない**
— 要約に書いていない変更が混ざらず、同じ履歴からは同じ本文が出る）。そのスクリプトが
読むのは次の 2 つだけなので、**dev 向けのコミットと PR はこの形で書くこと**。書かなければ
昇格 PR には題名しか出ない。

- **PR 題名 = Conventional Commits**: `type(scope): 何が変わるか`。`type` は
  `feat` / `fix` / `perf` / `refactor` / `docs` / `test` / `ci` / `build` / `chore` の
  どれか（昇格 PR はこれで節を分ける。それ以外は「その他」に落ちる）。`scope` は
  アプリや領域（`portal` / `kiosk` / `db` / `billing` …）。題名は**結果**を書く
  （「〜を直した」ではなく「〜が届くように」）。
- **PR 本文の先頭に `## 変更点`** を置き、**最上位の箇条書き 1 行 = 変更 1 つ**で書く。
  昇格 PR はこの節の最上位の `- ` 行だけを引用する（PR ごとに最大 8 行。入れ子・段落・
  コードブロックは引用されない）。各行は**利用者や運用担当が読んで分かる言葉で、
  何がどう変わるか**を書く — ファイル名や関数名の羅列にしない（それは後ろの節へ）。
  画面・権限・DB・デプロイ手順に効く変更は必ず 1 行にする。
- 本文の残りは `## なぜ`（背景）、`## 確認`（`pnpm check` の結果など）。詳細な実装の
  説明はここ。`.github/pull_request_template.md` がこの形。
- **コミットも同じ規約**: 件名 `type(scope): 要約`（1 行・72 文字目安）、本文に「なぜ」。
  1 コミット = 1 つの変更（「Always commit per feature」）。「wip」「fix」だけの件名は
  作らない — PR を通らずに dev へ入ったコミットは件名がそのまま昇格 PR に並ぶ。
- 英語の既存見出し（`## What changes` / `## Changes`）も読めるが、新しく書くときは
  `## 変更点`。

## Project Overview

Manufacturing Company Business Management System — a Next.js fullstack monolith covering sales, purchasing, production, shipping, billing, and master data. Specs live in `_specs/`; implementation follows those documents.

## Specs

@_specs/structure.md
@_specs/techstack.md
@_specs/tables.md
@_specs/feature.md
@_specs/design.md
@_specs/i18n-glossary.md

## Test locally before every push (required)

**Run `pnpm check` from the repo root before pushing to GitHub.** It is the whole
nextjs-web CI, run locally in one command (`tools/ci/local-check.sh`): install,
dependency audit, Python, authz-core, kiosk, web (every gate + biome strict +
typecheck + build), shared-db migrations on a throwaway DB (fresh and with base
data), and a browser pass — the full page-load crawl plus the URL-state (incl. real
IME input) and client-read suites against a production build. Unlike CI it runs
**every stage to the end** and prints one table, so one run shows every failure.
Logs per stage are under `$TMPDIR/ckk-local-check/<time>/`.

```bash
pnpm check                    # everything (~20 min, needs Docker)
pnpm check -- --changed       # only the jobs CI would run for this diff (same rules)
pnpm check -- --quick         # no Docker / browser (a few minutes)
pnpm check -- --only web,browser   # chosen stages
pnpm check -- --keep          # leave the app + DB up afterwards to poke at (demo1 / demo2026)
```

Push only on `ALL PASS`. **A `pre-push` hook enforces this** (`.githooks/pre-push`;
enable once per clone with `pnpm hooks:install` — it sets `core.hooksPath`, which every
worktree shares). A passing run leaves a stamp for that commit (`.git/ckk-local-check/<sha>`,
only when nothing tracked is uncommitted and stages weren't thinned with `--quick` /
`--only`), and the hook lets stamped commits through instantly. Without a stamp it runs
`pnpm check -- --changed` itself — **so as an AI, run `pnpm check` first and push after**;
inside `git push` the check would outlive your command timeout. Escape hatch, with a
reason only: `SKIP_LOCAL_CHECK=1 git push`. `--changed` is fine for small changes; use the full run for
anything touching shared code, dependencies, schema or CI. Containers and ports are
derived from the worktree path, so parallel worktrees don't collide. **When you add a
step to CI, add it to `local-check.sh` too** — its first stage fails if CI has a
one-line `run:` command the script doesn't (multi-line `run:` blocks are matched by
hand).

**CI itself is trimmed to save Actions minutes** (2026-11): draft PRs run nothing
(CI starts on "Ready for review"), and the `changes` job (`tools/ci/changed-areas.sh`,
tested by `changed-areas.test.sh`) skips jobs whose area the PR didn't touch — e.g.
docs/manual/spec-only PRs skip the 13-minute page crawl. PRs into `main` (promotion)
always run everything; changes to the CI itself run everything except the two Playwright
jobs (`pages`, `walkthroughs`), which the promotion PR still runs before production. When in doubt the rules run the
job. That is why the local run matters: a skipped CI job is not a passed one.

**The heavy CI jobs run on our own server, not on GitHub** — `web`, `kiosk`,
`migrate-deploy`, `migrate-with-data`, `pages` (page-load crawl) and `walkthroughs` run on
self-hosted runners on `docker-mac-pro`. **There is one set of runners per environment,
like the app and the kiosk**: a PR into `dev` runs on `ckk-ci-dev` (Coolify app
`gh-runner-dev`, branch `dev`), a PR into `main` (promotion) runs on `ckk-ci-main`
(`gh-runner-main`, branch `main`); the `runs-on` expression picks by `github.base_ref`.
Source: `coolify/apps/gh-runner/` (see its README). Only the light jobs (changed-area
detection, the applied-migration guard, the dependency audit, Python, authz-core) stay on
`ubuntu-latest`. They are still PR checks and still block a merge. **Runners connect out
to GitHub; nothing connects in** — there is no domain, port or tunnel entry for CI.
**If the runners are down the jobs stay queued (yellow), they do not fail** — check the
runners before assuming CI is slow. Each runner has its own Docker inside (no host
`docker.sock`), so PR code cannot reach the host's containers. When you add a heavy job,
give it the same `runs-on`; a job that needs a tool the hosted image had for free
(`psql`, a browser) needs it added to `gh-runner/Dockerfile`.

## Commands

```bash
# Install — pnpm workspace: ルートで 1 回（lockfile はルートの 1 本）
# 依存を足すときは相談してから `pnpm add` をルートで実行し、lockfile を必ずコミット
#   （方針は coolify/apps/nextjs-web/CLAUDE.md「依存ライブラリ」）
# workspace = nextjs-web / nextjs-kiosk / packages/*（authz-core 等の共有パッケージ）
pnpm install --frozen-lockfile   # リポジトリルートで実行

# Dev server (Turbopack) — 各アプリディレクトリで実行
pnpm dev

# Build
pnpm build

# Lint & format (Biome)
pnpm lint
pnpm format

# Unit tests (Vitest)
pnpm test
pnpm test -- path/to/file.test.ts   # single file

# E2E tests (Playwright)
pnpm e2e
pnpm e2e -- --grep "test name"       # single test

# Prisma
pnpm prisma generate
pnpm prisma migrate dev
pnpm prisma db push                  # dev-only
```

## Code memory (codebase-memory MCP)

**A local index of `origin/dev`, queried over MCP.** `codebase-memory-mcp`
([DeusData/codebase-memory-mcp](https://github.com/DeusData/codebase-memory-mcp), MIT)
parses the tree into a knowledge graph (~46k nodes / ~149k edges, ~13s) and serves it as
MCP tools — `search_graph`, `trace_path`, `get_architecture`, `get_code_snippet`,
`search_code`, `index_status`, `detect_changes`. **The project key is
`ckk-tool-v3-dev`**; queries take it as `--project` / the `project` argument.

**Use it first — it is the default move, not an option.** Every question that spans files
rather than sitting in one goes to the graph before `grep`, `Explore` or a subagent sweep:
*where is this used, what calls this, what does this subsystem consist of, what would this
change break.* Orient with `get_architecture`, find symbols with `search_graph`, follow
callers with `trace_path`, read the exact source with `get_code_snippet`. It answers with
**locations**, so the graph tells you where to look and then you read the files. It is
**not** a source of truth about behaviour — `_specs/` and the code remain that, and a graph
edge is not a reason to skip reading the function.

**Two narrow exceptions, and only these two.** A keyword you can already name in a file you
can already name — plain `grep` is faster. And anything the current branch touched — the
index holds `origin/dev`, so `git`/`grep` win there (next paragraph). Everything else starts
at the graph.

**What it holds is `origin/dev`, not your branch.** The index is built from a dedicated
detached worktree at `~/.local/share/ckk-index/ckk-tool-v3-dev` that exists only to be
indexed — never work in it. Two consequences that will otherwise waste your time:

- **Your in-progress branch is invisible to it.** Code you just wrote is not in the graph,
  and code you just deleted still is. Trust `git`/`grep` over the index for anything the
  current branch touched.
- **It is deliberately not the main checkout.** That checkout is shared with ~20 worktrees
  and drifts far behind `dev` (it was 311 commits behind when this was set up), so indexing
  it produced a graph that looked current and was not. Pointing the index at a checkout
  nobody works in is what makes "current" true by construction.

**Refresh is automatic.** The `SessionStart` hook in `.claude/settings.json` runs
`tools/codebase-memory/refresh-index.sh` in the background at session start: fetch
`origin/dev` → move the index worktree to it → re-index. It is `async`, so it never delays
startup, and it **exits 0 silently on every failure path** — binary absent, worktree
missing, another session already refreshing (a lock dir guards that). Losing the index is
not worth interrupting anyone. Run it by hand, or check what the index actually holds, with:

```bash
tools/codebase-memory/refresh-index.sh                              # 手動更新（〜13 秒）
codebase-memory-mcp cli index_status --project ckk-tool-v3-dev --verbose   # git.head_sha を見る
codebase-memory-mcp cli list_projects
```

`index_status --verbose` prints `git.head_sha` — **compare it with `origin/dev` whenever an
answer looks wrong.** A stale index is worse than none, because it answers confidently with
line numbers that have since moved.

Traps, all of them found the hard way:

- **The project name is normally derived from the absolute path**, which yields an unusable
  key; `--name` overrides it, which is why `refresh-index.sh` passes `--name`. Re-indexing
  without it silently creates a *second*, path-named project instead of updating this one.
- **Querying the wrong project returns an empty answer, not an error.** There is nothing to
  distinguish "no such project" from "nothing matched".
- **`.claude/` is excluded from indexing**, so `.claude/worktrees/*` never leaks in.
- **Never pass `--persistence`.** It writes `.codebase-memory/graph.db.zst` *into the repo*
  for team sharing. `.gitignore` blocks it; sharing the artifact is a decision to make
  deliberately, not a flag to leave on.
- The binary is **not a repo dependency and not in `pnpm-lock.yaml`** — it is installed per
  machine and registered at **user scope** (`~/.claude.json`), so it is available in every
  repo and committed to none. Nothing here breaks when it is absent; you just lose the
  tools.

Set up on a new Mac (verify the checksum rather than piping the installer into a shell):

```bash
mkdir -p ~/.local/bin
gh release download <tag> --repo DeusData/codebase-memory-mcp \
  --pattern 'codebase-memory-mcp-darwin-arm64.tar.gz' --pattern 'checksums.txt'
shasum -a 256 -c checksums.txt --ignore-missing
tar xzf codebase-memory-mcp-darwin-arm64.tar.gz -C ~/.local/bin codebase-memory-mcp
claude mcp add --scope user codebase-memory "$HOME/.local/bin/codebase-memory-mcp"

# 索引専用の worktree（作業しない）。あとは SessionStart フックが面倒を見る。
git worktree add --detach ~/.local/share/ckk-index/ckk-tool-v3-dev origin/dev
tools/codebase-memory/refresh-index.sh
```

The index lives in `~/.cache/codebase-memory-mcp` (~200 MB; override with `CBM_CACHE_DIR`),
the worktree costs ~122 MB. Deleting either costs one re-index and nothing else — but
`git worktree prune` after removing the worktree, or git keeps its registration.

## Key Patterns

**RBAC** — Always query the `user_permissions` view (not the raw relation tables). It aggregates roles → permissions per user but returns **every grant row** — `(user_id, action, permission_code)` is *not* unique, so a user with two roles gets a row from each. Effective access is the **union** of those rows, resolved by `packages/authz-core` `decide()`; never treat one row as the answer. For *display* (ZU11 実効権限) the rows are folded to **one row per permission code** by `groupPermissionsByCode()` in the same package (widest scope per `(code, action)` via `highestScopeRows()`, then grouped by code with the actions listed inside; an `ADMIN` grant hides the actions it subsumes) — presentation only, never for authorization. For *inspection* (「誰が何を持っているか」を一覧で読む — Metabase / psql / `tools/rbac-matrix`) there is the DB-side twin `app.user_permission_summary` (one row per user: `roles`, `permission_codes`, `grants` as `code:ACTION@SCOPE[codes]`, `permissions` jsonb, `is_superuser`; Metabase reads it as `analytics.v_user_permissions`) — same rule: read it, never decide with it. Roles and grants are owned by two idempotent seeds — `shared-db/sql/rbac-seed.sql` (the permission codes + `admin`/`staff`) and `roles-seed.sql` (the 15 operational roles) — **not** by the app. `system` and `kiosk`, plus the five **privileged codes** (`kiosk_secret` / `kiosk_device` / `kiosk_card` / `personal_data` / `user_admin`), are excluded from every business role. **When you add a permission code, check both seeds' exclusion lists**: `roles-seed.sql` grants `manager` / `viewer` / the six `*_manager` roles via `CROSS JOIN app.permissions`, so a new code is handed to all of them unless you exclude it — this already happened once with `kiosk`. `rbac-seed.sql` also deletes every `APPROVE` grant, excluding only the five privileged codes; widening that DELETE empties `privileged_approver` and silently makes every request undecidable. Two derived references are regenerated, never hand-edited: `_docs/rbac-role-matrix.xlsx` (`tools/rbac-matrix/build_rbac_xlsx.py`, reads the live DB + `app-list.ts`) and the HM21 internal doc「ロールと権限」(`content/internal/rbac/`). Launcher visibility is a separate axis — `feature_flags` (`feature-flags-seed.sql`) decides what is published on `main`, so a grant never publishes an app.

**Auth** — Auth.js v5, DB session + short JWT. Identity sourced from Samba AD via LDAP/OAuth. **SSO only completes on the LAN/VPN**, and that is a property of the network, not a bug: the app is public (`app.ckk-tool.co.jp` via cloudflared) but the IdP is not. `AUTH_AUTHENTIK_ISSUER` is `http://auth.ckk-tools.loc:9000/...`, a **separate server** reached over the VPN — on this host the name exists only as a `vpn-ldap` network alias (socat → `21.10.10.10:9000`), so the server's own resolver cannot resolve it and neither can an off-network browser. The server-to-server token exchange works from any network (container-to-container), but the **browser** legs (`/api/sso` → authorize → the Authentik flow UI) need the client to be on the LAN or VPN; off-network they hang on Authentik's loading screen. Publishing the IdP (e.g. `auth.ckk-tool.co.jp` on the tunnel) is what would change that — deliberately not done. A local `authentik` stack used to exist here; it was unused and was stopped and **removed from the repo** on 2026-08-25 (the server volume is kept).

**Partner portal is a separate image on a separate host (`app-ex.ckk-tool.co.jp`)** — the only business app meant to face the internet; the internal app (`app.ckk-tool.co.jp`) is to be LAN/VPN-only. **Same source, disjoint builds**: `coolify/apps/nextjs-portal/Dockerfile` is the nextjs-web Dockerfile plus one line, `scripts/prune-surface.mjs portal`, which removes every route except `app/(portal)`, the root layout and `/api/health`, swaps `proxy.ts` for `proxy.portal.ts` (no Auth.js) and drops `instrumentation.ts`; the nextjs-web Dockerfile runs `prune-surface.mjs internal`, which removes `app/(portal)`. The split is the **build, not a runtime flag**, because a Server Action can be invoked by id from any path — a page you merely don't serve is not protection, code that is not in the image is. The portal runs as DB role `portal` and is given none of the internal secrets (`AUTH_SECRET`, `SETTINGS_ENCRYPTION_KEY`, …) — only DB, mail relay and `LOGIN_ATTEMPT_PEPPER` (must equal the internal app's, it keys `email_ref`). It is one source tree rather than a copied app because the portal's import closure reaches ~140 shared files; copying would make all of them twin files. Consequences: `pnpm dev` and the CI web build still contain both surfaces (only the images are split); links and guides the internal app issues use `portalBaseUrl()` (`PORTAL_BASE_URL`), never `appBaseUrl()`; anything under `process.env.APP_SURFACE === "portal"` must not call `auth()` (no secret there — it logs `MissingSecret` on every request); **a Server Component cannot set the session cookie** (the 「リンクのみ」 link page did, and 500ed — the open now goes through the `openLinkOnly` Server Action). `pnpm e2e:portal` (`tools/docs-screenshots`) builds the pruned surface, starts it as `portal`, and checks that internal paths 404, that nothing hits `permission denied`, and that login attempts / access logs are actually written. Registration + tunnel cutover runbook: `coolify/apps/nextjs-portal/README.md`. Not closed yet (documented there): SeaweedFS has no auth, the `coolify` network is flat, row scope is app code.

**External API & outbound webhooks (`/api/v1`, XA11)** — design in `_specs/api.md`. **The wiring lives in n8n; the app only exposes two doors:** a read API (Bearer token → `app.users` row → `decide()` → row scope) and **outbound webhooks** (§9). A webhook is a **signal, never the data** — it names the document and what changed (status from→to, changed *field names*), and the receiver pulls values through the API, so authorization lives in one place. Source is `audit_logs` (no business code knows about webhooks): `lib/webhook-dispatcher.ts` tails `audit_logs.id` (5 s settle, cursor in `system_settings['webhook.cursor']`), fans out into an outbox (`webhook_deliveries`, idempotent), and delivers with `FOR UPDATE SKIP LOCKED` leases, Standard-Webhooks signing, 7 attempts, auto-disable after 5 exhausted deliveries. Rules live in `lib/webhook-core.ts` (event registry `WEBHOOK_RESOURCES` — **adding an event = one row there**). **Row scope does not apply to events** (the id/type of an out-of-scope document can appear) — say so, don't paper over it. Creating/widening an endpoint is privileged (`api_client.webhook_manage`). **The reference docs are generated**: `api-resources.ts` + `webhook-core.ts` → `api-openapi.ts` → `fumadocs-openapi` → `content/manual/integration/reference/`; `api-docs-sync.test.ts` fails CI on drift (`UPDATE_API_DOCS=1 pnpm test -- src/lib/api-docs-sync.test.ts` to regenerate). Hand-written guides (api / webhooks / n8n) are ja/en/zh. Gated by `dev-features.json` `api` (dev only).

**Realtime** — SSE via Next.js Route Handlers. Pub/Sub and presence through Valkey (keys + TTL).

**PDF** — HTML + vanilla CSS templates sent to Gotenberg (`app/api/pdf/`). No headless browser. Generated PDFs are stored in SeaweedFS and referenced via the `files` table.

**Jobs** — BullMQ backed by Valkey. AD → PostgreSQL employee sync runs as a repeatable job. Monthly billing closing also runs as a BullMQ job.

**Doc intake / OCR** — Customer order PDFs (incl. scans) are imported via email (imapflow), a watched folder, or upload, then extracted to structured JSON by the `po-extract` API. **Which model runs is configurable at runtime** — XI11 (below) picks between the local ollama (the default) and OpenAI-compatible / Anthropic / Google Gemini; nothing changes until an admin configures one, and the **OCR stage is always local**. po-extract is **Coolify-managed, one instance per environment** — `po-extract-dev` (branch `dev`) and `po-extract-main` (branch `main`), both **internal only** (no host port, no domain; reachable on the `coolify` network via the stable aliases `po-extract-dev` / `po-extract-main`). Source stays at `coolify/apps/po-extract/`; register with `coolify/platform/add-po-extract-apps.sh`, deploy with `coolify/platform/deploy.sh po-extract-dev|po-extract-main`. The GPU service `ollama` stays in `ai-stack` and is **shared by both environments** (one GPU set). It runs a **3-stage hybrid pipeline** for accuracy: (1) an **OCR** text layer from PaddleOCR's PP-OCR models on **ONNXRuntime** (RapidOCR — PaddlePaddle's native inference SIGSEGVs on this Xeon host, so the same models run via ONNX), (2) a **vision-model** transcription (`qwen2.5vl`), then (3) an **LLM** that cross-checks both readings and emits the schema JSON (+ non-destructive numeric reconciliation). Both model stages default to one resident model so the GPU never swaps mid-request (~48s/doc). Endpoints:
- `POST /extract/<doc_type>` (multipart: `file` + optional `prompt`) — uses a **built-in schema** per type. Types: `order-request` (注文請書 intake — the primary one), `purchase-order` + `material-delivery` (the 購買 pair, below), `quote`, `invoice`, `delivery-note`. Each schema matches the v3 data model. **Every prompt states the direction first** — which side of the paper is us and which is the other party — because that is the mistake that fails silently: get it backwards and our own name lands in `customer_name` / `supplier_name`, where it can never match anything.
- `POST /extract` — same, but the caller supplies its own `schema` (JSON Schema string) for ad-hoc shapes.
- `GET /healthz` (status + model + types + tasks), `GET /schemas` (the built-in schemas).

It also exposes a **paper-free** side for in-app AI tools — no OCR, no vision, one LLM call (seconds, not minutes), JSON body `{ input, prompt? }`:
- `POST /generate/<task>` — built-in task schema + prompt. Tasks: `keywords` (製品・素材マスタのキーワード候補 — MP11 / MM11 の「AI で候補を出す」). `GET /tasks` lists them.
- `POST /generate` — caller supplies `prompt` + `schema` for one-off shapes.
- App side goes through `lib/po-extract.ts` (`generateJson`), never `fetch` directly; a new tool = one entry in `TASK_SCHEMAS`/`TASK_PROMPTS` + one route handler (see `/api/ai/keywords`).

**Model backend is pluggable** (`_chat()` in `app.py` — the single outbound LLM call). The connection is pushed **per request** by nextjs-web as the header `X-AI-Config` (base64url JSON: provider / baseUrl / models / apiKey). **Not a body field** — `/generate/{task}` treats every non-`prompt` body key as model input when `input` is omitted, so a token there would be sent straight into the prompt. No header = the env defaults = the old behaviour, byte for byte. A non-ollama provider with a missing token or model **fails loudly** (`ai_not_configured`) rather than falling back to local. Schema dialects are normalised per provider (Gemini takes no unions and no `additionalProperties`; Anthropic prefers `anyOf`; the existing `OBJ()` is already OpenAI-strict-conformant), and Anthropic is never sent `temperature` (newer models reject it with a 400). Failures come back as HTTP 502 with `detail = "ai_<kind>: …"`, which `lib/intake-extract-error.ts` maps to a cause + a next step — and marks key/model mistakes **non-retryable** so they don't burn the 3-attempt intake budget. `POST /probe` runs one struct + one vision call for the 接続テスト button.

Powers the AI-first 注文請書 intake (scan image + auto-filled form → user confirms; on extraction failure, the user enters every field from scratch). Source: `coolify/apps/po-extract/app.py`.

**購買側の取込（PO11 / PO21）** — the same pipeline read from the other end: the documents a **supplier sends us**. Two doc types, two entry points, and **no numbering and no DB row until the user saves** — unlike the sales side (which mints an `IMPORT` 注文請書 before extracting), these read a file and fill a form, so a failed read costs nothing and needs no retry queue.
- **素材発注書 (PO11)** — `/purchase/purchase-orders/new` gets an「AI で読み取る」panel: a supplier's 見積書 / 注文請書 / 発注書控え → `POST /api/extract/material-order` (gate `purchase_order:CREATE`) → `/extract/purchase-order` → supplier + per-line material matched → a review step → 「フォームに反映」 fills the existing `PurchaseOrderForm`. The form's own validation and submit path are untouched.
- **素材入荷 (PO21)** — a 納品書 has many lines but `material_receipts` is **one row per material**, so it gets its own page `/purchase/material-receipts/intake` (linked from the PO21 list, gated `material_receipt:CREATE`): `POST /api/extract/material-delivery` → `/extract/material-delivery` → an editable table with per-line「この行を登録しない」→ one Server Action creates every selected line **in a single transaction**, posting inventory through the same `onMaterialReceipt` the 1-件 form uses. Half-registered deliveries are the one outcome worth a transaction here.
- Matching mirrors the sales side but swaps both ends: the BP pool is loaded with the **VENDOR** role (`loadBpMatchPool(role)` — the role only decides *auto-confirm*, never who is in the pool), and materials are resolved by `lib/material-match.ts`. **The material code wins outright** (`B01A0001-A060-310` is printed straight back at us by suppliers); names fall through to the same staged `text-match` tiers as products, sharing `productMatchKey` so dimension notation (`φ8.3×330` / `8.3x330`) collapses the same way. The pool is read whole — materials number in the thousands, not the tens of thousands, so no probe ladder.
- **Nothing is invented.** A line that does not resolve keeps its printed text on screen and stays empty; PO11 lets it through to the form (whose validation stops the save) and PO21 refuses to register it. What the user picks is then learned into `match_aliases` (`target_type` gains **`materials`**, keyed by `productMatchKey`), so the next document in the same supplier's format resolves itself.
- The source PDF/image is attached to what gets created (`material_purchase_orders` / `material_receipts`) — **best-effort: a failed attachment never rolls back the document**.
- Extraction failures go through `lib/intake-extract-error.ts`, so the user sees cause + next step, and a key/model mistake says plainly that retrying will not help. Logic split: `lib/purchase-intake-core.ts` (pure normalisation + tests) / `lib/purchase-intake.ts` (server: po-extract call, matching, alias learning).

**再研磨（REGRIND — customer tools reground, not manufactured）** — a 注文請書 line with 注文種別 `REGRIND` becomes a `WORK_ORDER_TYPE.REGRIND` 指示書 on the same 注文明細 → 指示書 → 出荷書 → 請求書 chain (no separate app — WO11 filters by 種別). **What is sold is the service, what is held is the tool** — see the 再研磨 pricing paragraph above: the line's `item_id` is a `REGRIND` item (MP21, where the price is) and `tool_item_id` is the tool. Other makers' tools are **external products** (`items.is_external_product` + `maker_name`) and are **never sold** — no price, no price list, tool field only; no manufacturing route, no 製造/在庫 指示書 (guards: picker `includeExternal`, `lib/sales-item-guard.ts`, readiness `externalProduct` / `regrindTool`, `validateExternalProductType`). **The customer's tools never become our stock**: `item_inventory.owner_bp_id` is a second axis next to `custody_bp_id` (custody = who holds it, owner = whose it is; both may be set when a customer's tool is at a coater), and every own-stock query must say `ownerBpId: null` — `inventory-custody-scope.test.ts` scans both axes. Ledger: the start step `REGRIND_RECEIPT`（製品受入（再研磨）） books 受入本数 into the owner bucket on completion (cause `REGRIND_RECEIPT`, stamp `work_order_steps.regrind_receipt_movement_id`, same tx in web `lib/workflow.ts` and kiosk `step-execution.ts`; rollback refused afterwards); WO completion posts **no** finished/semi IN and no material consumption, only OUTs 返却本数 (= the receipt step's 廃棄 bucket, relabelled 返却（再研磨不可）; `regrindQuantities()`); DISPATCH ships from the owner bucket (`ownerBucketFor`, `lib/inventory-owner-core.ts` twin); outsource issue/return move owner bucket ⇄ owner+custody bucket. Steps come from a **common 再研磨工程リスト** (`product_process_routes.kind = REGRIND`, PREP-shaped, `/master/process-steps/regrind-routes`, always latest version via `applyLatestCommonRoute`; edits on the WO drop the route link instead of minting versions). Which steps a WO type may hold is **master data** — `process_step_catalog.allowed_work_order_types` (MR11, a non-empty multi-select of 在庫分 / 製造分 / 再研磨), read through `stepAllowedForType` / `typeCompositionIssues` in `lib/workflow-core.ts`; server validation, WorkflowBuilder and RouteEditorForm all go through that one function. It used to be guessed from the process category, which could not express a shop's exceptions (re-cutting a cylinder during a regrind, receiving-inspecting a from-stock lot) without a code change. **The two start steps stay pinned in code** (`pinnedWorkOrderType`): PRODUCT_ISSUE is FROM_STOCK-only and REGRIND_RECEIPT is REGRIND-only, because consuming reserved stock and booking the owner bucket both depend on the WO's type — the master value is not even read for them. Allocation invariants (`work-order-alloc-core.ts`): a REGRIND WO takes exactly one REGRIND line, planned = allocated, and a completed REGRIND WO counts as fully served even when tools were returned. 受入本数 is the one place the client's value is authoritative (`resolveReceivedQuantity({ clientAuthoritative })`) — the tools that arrive are not the tools that were promised. The defect type `REGRIND_RETURN` is demo/master data (`extended-master-seed.sql`), not a migration.

**Search** — PGroonga extension on PostgreSQL (not a separate service).

**Logging** — App logs via pino → Loki. Row-level audit via `audit_logs` (before_data / after_data JSON). **Authentication events (both apps, success *and* failure) go to `app.login_attempts`** — `audit_logs` presumes an actor and a failed login is exactly the case where the actor is unresolved. Read it in ZL14 (`/settings/login-history`). `system_logs` from `_specs/tables.md` was never built; `login_attempts` implements its LOGIN half, so anything else (PDF generation, CSV export) is still unlogged — don't double-record auth if you add it. Nginx access logs → Loki via Alloy. Alerts in Grafana.

**Privileged access (特権アクセス, ZU21)** — System-critical operations are no longer "you hold the grant, so you can do it". The coarse `kiosk` / `system` codes were split into five privileged codes, and doing the work needs a **second person's approval, bounded in time**. Two mechanisms, because the operations have two shapes:
- **A. 時限昇格** (`privileged_access_requests` + `_operations`) — for operations whose target can't be named in advance (reveal a PIN, print cards, search history). One request = one code + N chosen operations; the approver may **untick** some before approving (`granted`). **The clock starts on first use, not on approval**, and the grant dies at `min(first use + duration, window end)` — shorter wins. A request may not reach beyond **14 days** from the request (validator + DB CHECK). Codes: `kiosk_secret`, `kiosk_device`, `kiosk_card`, `personal_data`.
- **B. 変更依頼** (`user_change_requests`) — for operations that *are* one concrete change (suspend this person, change their plants). Approval **applies** the change, by re-running the normal mutation so a moved premise lands as `apply_error` instead of being forced. Code: `user_admin`. Same shape as `work_order_flow_changes`.

Enforcement is `lib/privileged-access.ts`, layered **after** `decide()` (authz-core is unchanged). **`peekElevation` vs `useElevation` is the rule that matters**: rendering a screen must only peek, or merely opening KD11 would start someone's clock; only the action that actually performs the operation calls `useElevation`, which arms and checks in one conditional UPDATE (no check-then-use gap, and already-running grants are spent before fresh ones). **Expiry is never a cron job** — `user-suspension-cron.sql` can lag a minute because lag there means *less* access; here it would mean *more*, so `status = 'EXPIRED'` is a display stamp only. `system:ADMIN` is deliberately **not** gated (the user's call) — it is also the only anti-lockout path, which is why no self-approval exists; the bypass is recorded as `bypass: "admin"` in the audit row. The operation registry (23 entries) is `lib/privileged-operations.ts`: adding a privileged operation = one entry there + one `useElevation` line at the call site. Per-document 履歴 tabs are deliberately **not** gated — only ZL11's cross-document search — because an approval in front of every 見積書 detail page is how the control gets switched off.

**Device identity & ownership** — Every auth event carries the source IP, UA, and a **device signature**: an in-house, dependency-free fingerprint of browser characteristics (`lib/device-signals-core.ts`, a web⇄kiosk twin). Only *stable* signals feed the hash — UA version, window size and clock skew are recorded but excluded, or a second monitor would make every login look like a new device. **The server always recomputes the hash**; a client-supplied one is a self-asserted ID (replay a known device to look familiar, or randomise to defeat correlation). It is a **correlation key, never an authentication factor**. Signals reach the server through one HMAC-signed `ckk_dev` cookie (`SameSite=Lax`) so they survive the SSO round-trip; `/api/device-signals` must stay excluded from the `proxy.ts` matcher or the unauthenticated POST 307s and the feature dies silently. Ownership (社用/私用) is **auto-detected only** and always carries the strength of its evidence (`lib/device-ownership-core.ts`): a signed Android-wrapper profile is PROVEN, a corporate-CIDR match is CIRCUMSTANTIAL — "on the office network" is **not** "company-issued", and no browser API can prove ownership. `ownership` is display + alerting only and **never gates access**. Env: `LOGIN_ATTEMPT_PEPPER` (identical in both apps or the HMAC correlation keys don't line up), `CORPORATE_CIDRS`, `TRUSTED_PROXY_HOPS` (0 = right-most XFF entry; **never trust the left-most**), web-only `DEVICE_SIGNALS_SECRET`. All of them degrade rather than crash when unset.

**i18n** — UI strings via `next-intl` + `messages/` JSON (ja/en/zh; **ja is the source**). **`_specs/i18n-glossary.md` is the single source of truth for both the translation rules (§2) and every term's ja/en/zh wording (§3) — read it before writing, adding, or changing ANY user-facing string, in either app.** Never invent a second rendering of a term that is already in the table; if a needed word is missing, add the row there first (and put judgement calls in §5 rather than guessing). It governs `nextjs-web/messages/*.json` and `nextjs-kiosk/src/lib/i18n/messages/*` alike — shared vocabulary (statuses, steps, quantities) must match across the two apps. **Data is out of scope** — master names, partner names, role names and other DB-held strings are not translated by the glossary. DB multilingual fields are `{ ja: '', en: '' }` today; the decided shape is a **variable-key JSON keyed by locale, edited in one modal** (never one input per language), so a language can be added without touching every form — decided, not yet built (glossary §2.10). **Documents sent to a partner (見積書 / 納品書 / 請求書) are rendered in the recipient's language**, falling back to the default (ja) — never the viewer's setting.

**Accounting** — `lib/accounting-export-core.ts` produces the journal CSV for TKC FX4クラウド (pure; `lib/accounting-encode.ts` does BOM/Shift_JIS via `iconv-lite`, `lib/accounting-settings.ts` reads `system_settings` `accounting.*`). **There is no `lib/journal.ts`** — the journal rows are built in the same pure module. Rows are grouped **per tax rate** (`invoice_tax_summaries`), never per product, so `Σ借方 = 税込合計` holds; account CODES (not names) come from `tax_categories` / `bp_customer_attrs`, falling back to the settings defaults. The column layout, encoding and defaults are admin-editable in **XC11 会計連携** (`/integration/accounting`) because the vendor import layout differs per installation — the vendor name appears in neither the UI nor a DB column (glossary §4 decision 19). **会計文書は転記して固定・訂正は反対仕訳**（`accounting_documents` / `accounting_document_lines`, SAP FI の BKPF/BSEG を参照 — `lib/accounting-documents.ts`）: 最初の `GET /api/export/accounting` で 1 回だけ `buildJournalRows` の結果を DB に固定し（請求書番号とは別の採番 `ACC-YYYYMM-NNNNN`）、以後は固定した行を `renderJournalCsv` で描き直すだけで再計算しない — マスタ（税区分・取引先の科目コード・XC11 設定）を後から直しても転記済みの文書は動かない（旧 `force=1` は廃止）。訂正が要るときは「反対仕訳を作成」で貸借を反転させた新しい文書を作り、元の文書は明細を変えず `REVERSED` に変わるだけ。「いま有効な転記」は `status='POSTED' AND reversal_of_id IS NULL` の部分 unique 索引で請求書 1 通に常に 0 か 1 本（反対仕訳自体は「今の転記」に数えない）。`invoices.accounting_exported_at` はスタンプとして残るが二重出力ガードの役目は文書の有無に移った。XC11 配下に会計文書の一覧（SAP FB03 相当・簡易）がある。**請求フロー（§9 更新）**: 締日処理は「指定日（既定=今日）までに到来した全顧客」を一括実行し、締日を過ぎた分はそのまま請求書（下書き）まで作る（`lib/closing.ts`）；手動請求（BI12, `/billing/invoices/new`）は締日を待たず選んだ出荷から臨時に作る（`billing_closings.kind = MANUAL`）。承認は 2 か所——`invoices`（**追加費用ありの下書きだけ**、発行前）と `invoice_payments`（入金前、全件）——どちらも CA11 に段が無ければ素通し、承認依頼は `issueInvoice`/`markPaid` を押した時点でサーバーが自動で作る（依頼ボタンは無い）。下書きへの追加費用は料金項目（MC11）からだけ選べ、`invoice_items.charge_item_id` が入り出荷書由来が無い行がそれ（`ChargesPanel` 共用・`saveInvoiceCharges`）。

**Data fetching** — React Server Components for server state; Zustand for client-only state.

**App categories, operation codes** — Apps are grouped into 14 launcher categories and each has a 4-character operation code: category letter, family letter, app number, screen (`SO12` = 販売 / 注文 / 注文請書 / 新規). **Codes are written once, in `lib/app-list.ts`**; `lib/operation-codes.ts` derives new/detail codes from it, and `_specs/operation-code.md` has the rules and the full table. The former マスタ / システム categories are split by what is maintained, and the URL follows the category: マスタ `/master/*` (partners, items, steps), 組織 `/org/*` (own companies, sites, locations), 業務設定 `/config/*` (approval, tax, price-estimate formula, notification mail), 連携 `/integration/*` (order intake, portal, API clients, accounting, AI provider), 共有端末 `/kiosk/*` (devices, QR cards), システム管理 `/settings/*` (users, privileged access, history, apps, files, links). **An app row with `parent` is not a launcher card** — it opens as a tab of its parent (履歴 = 操作履歴 + ログイン履歴, 在庫台帳 = 品目別 + 保管場所別, 製品設定 = 製品項目 + 製品種別, 端末 = 端末 + 共有端末設定; `components/layout/AppRouteTabs.tsx`) or as the parent's 新規 screen (手動入出庫 under 入出庫伝票), keeping its own URL, permission and feature flag. The category breadcrumb is derived from the app list in `PageHeader`, so pages do not need to name their category correctly.

**System settings & app config** — There is **no hub app** for settings (`/settings` redirects to the home システム管理 section). The apps described below were all under `/settings/*` once; their current paths follow the category (see above): **ユーザー** (`ZU11`, `/settings/users` — user directory: list + detail with role assignments and effective permissions from the `user_permissions` view; `lib/users-admin.ts`. **入口は `user_admin`**（旧 `system`）で、利用停止 / 復帰 / 所属拠点の変更 / **ロール割当の変更**は方式 B の変更依頼を通る — 管理者以外は理由を書いて申請し、承認が変更を適用する。ロールの付け外しは ZU11 の唯一の権限変更口で、**外したロールは行ごと消さず `is_active=false` + `deactivate_at`** に倒すので割当履歴が残る。ガードは `canUpdateRoles`（`lib/user-change-core.ts`、画面のボタン活性と Server Action が同じ関数を見る）で、**自分のロールは変えられない** / **最後の管理者から admin を外せない**（管理者ゼロの DB はこの画面からも戻せない — ロールを変えるには `user_admin` が要り、それはどの業務ロールにも配っていないため psql しか残らない）), 価格試算設定 `CP11`, 製品項目 `MP31`, 製品種別 `MP34`, **アプリ管理** (`ZA11`, `/settings/apps`), **ファイル管理** (`ZF11`, `/settings/files` — the「システムファイル」toggle hides **OS/tool leftovers only** (`.DS_Store`, `~$x.xlsx`, `*.tmp`, dot-dirs — `lib/system-files.ts`); business PDFs/attachments are never "system files" and always list), **操作履歴** (`ZL11`, `/settings/activity` — **入口は `personal_data`**、横断検索と詳細は昇格が要る（書類ごとの履歴タブは対象外）。 `audit_logs` rows carry `kiosk_device_id` when the operation came from a shared tablet, shown as a device-name badge in both ZL11 and every 履歴 tab; Web operations have none), **AI プロバイダ** (`XI11`, `/integration/ai-provider` — the model backend for document extraction and the paper-free AI tools: provider / base URL / vision + struct model / API token, applied to **every** AI call. Default is the local ollama, so nothing changes until it is set. The token is **AES-256-GCM encrypted** in `system_settings` (`lib/secret-box.ts`) under **`SETTINGS_ENCRYPTION_KEY`** — a general-purpose settings key, not an AI-specific one, so the next secret reuses it. The envelope carries a `kid` (key fingerprint) so "the key was rotated" is distinguishable from "the ciphertext is corrupt" without attempting decryption, and a plaintext `last4` so the UI can render `●●●●●●ab3x` even with no key. **Saving is refused when the key is unset** — deliberately unlike the `DEVICE_SIGNALS_SECRET` "degrade when unset" precedent, because degrading here means either plaintext storage or borrowing `AUTH_SECRET`. The plaintext token is reachable from exactly one function (`aiConfigHeaders()`), so it cannot reach a form or `audit_logs`; audit rows record only `****last4`), **通知メール** (`CN11`, `/config/notification-email` — 通知を**メールで**送るときのまとめ方。既定は Microsoft Teams の「不在時のアクティビティ」と同じで、**見逃した（猶予を過ぎても未読の）通知だけを、間隔をあけて 1 通**にまとめる。アプリ内やプッシュで先に読んだ通知はメールされない — 送信量が減るのはここ。以前は 1 件 = 1 通で、既読のものにも同じだけ飛んでいた。判定規則は `lib/notification-email-core.ts`（純粋・試験あり）、掃き出しは `lib/notification-digest.ts`、設定は `system_settings` の `notification_email.*`。印は `notifications.email_sent_at` の**1 列だけ**で、(1) 二度送らないための印と (2) その人へ最後に送った時刻（`MAX()` で引く = 送信間隔の基準）を兼ねる。種別ごとに「待たせず即時 1 通」も選べるが**既定は空**。掃き出しは BullMQ ではなく `instrumentation.ts` の `setInterval`（締日オートラン・取込ポーラーと同じ流儀。刻みは `NOTIFICATION_DIGEST_TICK_MS`、既定 5 分 — 刻みは送信間隔ではなく、送るかどうかは毎回設定を読んで決めるので変更に再起動が要らない）), **ログイン履歴** (`ZL14`, `/settings/login-history` — Web + kiosk auth events; server-side filtering incl. CIDR via `inet <<=`; **入口は `personal_data`**、詳細ドロワー（IP・端末シグネチャ・所有区分）は特権操作 `personal_data.login_history_detail` の承認が要り、開くと `VIEW` 監査行を 1 件書く), **注文書取込** (`XO11`, `/integration/order-intake` — the 受注請書 intake watched folder (`INTAKE_DIR`) from the browser: drop many order PDFs in at once, see 取込待ち / 取込済 / 失敗, 今すぐスキャン, and push a failed file back to the queue; `lib/intake-folder.ts` + `POST /api/intake/folder` — putting a file there is all it does, the existing poller still does the numbering + extraction. **Both environments have `INTAKE_DIR`** — dev `/home/kaiseisawada/intake/orders`, main `/home/kaiseisawada/intake/orders-main`, both bind-mounted to `/data/intake` (2026-08-30). The **mail** side is `intake-gateway` — **one app in the `common` environment on `main`**, not per-environment, because a mail address cannot be split by environment (one Sakura domain, one `order-intake@ckk-tool.co.jp`); two gateways would race for the same mailbox. It therefore writes into **main's** intake folder, and **dev has no mail intake**. Mailboxes are created through admintools (`POST /api/v1/accounts` then `/sync`, which drives the Sakura control panel) — note the IMAP login is the **email address**, not the admintools username, when they differ. adminTools `/mail-monitor` watches the intake mailboxes read-only for unread pile-up (gateway stopped) and Failed (a human must pick it up). `POST /api/intake/inbound` is the token-authenticated door for external pushers), **特権アクセス** (`ZU21`, `/settings/privileged-access` — 申請と決裁の 1 画面。requiredPermission は null で、中身は自分が申請できるもの / 決裁できるものだけ) — old `/admin/*` paths redirect. Personal settings live under the profile: **プロフィール写真** is uploaded in-app at `/profile` (never pulled from AD): the picker opens a square cropper (`components/ui/ImageCropModal.tsx` — canvas + pointer events, no dependency; drag / slider / wheel / pinch) which writes **two sizes** — 大 512px + 小 96px — so nothing is resized at display time. Both are stored in SeaweedFS as `avatars/{userId}-{large|small}-{epoch ms}.{ext}` (`lib/file-naming.ts` `avatarStorageKey`) + `files` rows, referenced by `app.users.avatar_file_id` / `avatar_thumb_file_id`, served by `/api/avatars/[userId]?v=<fileId>[&size=sm]` (login required; missing thumb falls back to 大). Upload/delete go through `POST`/`DELETE /api/avatars` (never a Server Action — see the app CLAUDE.md), logic in `lib/avatar.ts`, which **enforces square + max px server-side** via the in-house header parser `lib/image-size.ts`. Always render avatars with `components/ui/UserAvatar.tsx` — it is a true circle (`radius={9999}`, not `radius="xl"`) and picks 大/小 by display size (≤48px → 小, so every list/header/history icon loads the 96px file). Photos also appear in the 履歴 timeline (`AuditTimeline` bullet, actor URL from `lib/audit.ts`). **通知設定** is `/profile/notifications` (old `/settings/notifications` redirects), **ホーム画面設定** is `/profile/home` (per-user home customize — favorite apps pinned on top, 標準/カスタム display mode, custom groups; stored in `app.user_home_settings`, logic in `lib/home-settings-core.ts` + `lib/home-settings.ts`), and the avatar menu holds プロフィール / 通知設定 / ホーム画面設定 / ログアウト. All configurable app logic persists to the ONE generic table `app.system_settings` (key→JSON KV) via `lib/app-config.ts` (`readConfigNamespace` / `writeConfigValues`) — no schema change per new setting. The **価格試算設定** app (op code `CP11`, `/config/trial-pricing-engine`, dedicated システム app, `system` permission; typed adapter `lib/system-settings.ts`) configures 価格試算 pricing: material-price policy, default coefficients, **admin-defined criteria**, **custom inputs**, **admin-defined 工具種** (tool types — add/remove from `/config/trial-pricing-engine/tool-types`; built-in ROUND_BAR/CYLINDER/OH are locked, custom types delete only while unused by estimates; per-type pages also assign which criteria + which final 見積単価 apply, writing the same `toolTypes` membership as the criteria pages; `estimates.tool_type` is varchar, definitions live in `trial_pricing.tool_types`), and admin-defined lookup tables. The CP11 main page **lists** the criteria (reorder/enable/delete/add, persisted immediately via `updateCriteria`); each criterion's fields are edited on its own page (`/config/trial-pricing-engine/criteria/[id]`, `.../new`). The engine (`lib/trial-pricing-engine.ts`) computes 見積単価 as the sum of an ordered **criteria** list (each criterion scopable per 工具種 via `toolTypes`; empty = all) — each a JS **expression** over the simulation-input variables (+ custom inputs, `quantity`, `subtotal`, `r.<id>`, and curated `round()`/lookup helpers), evaluated per lot in the isomorphic sandbox (`lib/trial-pricing-script.ts` `compileSandboxed`; dangerous globals shadowed). `DEFAULT_CRITERIA` (`lib/trial-pricing-criteria.ts`) reproduce the legacy formula 1:1 (kept as `calcTrialPricingLegacy`, the parity-test oracle); reference matrices stay data in `lib/trial-pricing-data.ts`. `calcTrialPricing(input, opts)` + `TrialResult` are unchanged, so all call sites/views are untouched. (The old free-form custom-script post-processor is **retired** — its settings UI was removed and the engine no longer applies it; `customScriptEnabled`/`customScript` remain in the type only for compatibility, marked `@deprecated`.) Settings thread through every call site via `toTrialPricingOptions(settings)`. **Price at point:** create/confirm snapshot the computed result into `estimate.result`; list/detail render that snapshot (fallback: recompute), so changing criteria never re-prices historical estimates. Old `/settings/apps/trial-estimate` redirects to CP11. Env-scoped app on/off flags remain in `feature_flags` (`/settings/apps`).

**Numbering** — **Business document numbers are issued by the database, not the app.** Format `PREFIX-FFFF-NNNNN` (e.g. `QOT-2026-00001`): sequential **per own company × fiscal year** (`FFFF` = the calendar year the fiscal year starts in; start month is `own_companies.fiscal_year_start_month`, April for CKK and TSP). The company is **not** in the number, so **two companies can hold the same number**. A `BEFORE INSERT` trigger `app.assign_document_number` on each numbered table draws from `app.document_sequences` via `app.allocate_document_seq` — inside the save, so a rollback gives the number back (no gaps) — and always overwrites `fiscal_year` / `doc_seq` / `doc_number` / `doc_ref`; `app.document_number_frozen` rejects any later change. The fiscal year comes from the **record date = creation time in JST** (`app.jst_date(created_at)`; `posted_at` for 会計文書), never from business dates. Cancelled documents keep their number; numbers are never reused. Covered (15 tables): `EST` 価格試算, `PRC` 価格表, `QOT` 見積書, `ORD` 注文請書 (注文明細 = `ORD-FFFF-NNNNN-NN`, derived by trigger into `order_lines.line_number` / `line_ref` once the branch is assigned), `PO` 素材発注書, `PRQ` 購買依頼, `DSG` 設計依頼, `DOR` 出荷書, `DRN` 納品書, `INV` 請求書, `WOR` 指示書の書類番号, `ACC` 会計文書, `MOV` 入出庫伝票, `STK` 棚卸, and `OUT` 外注依頼 (table `outsource_orders` holds **only the number** — PS11 is still a view over outsourced `work_order_steps`; a trigger on the step issues the number when the 依頼日 is entered, from web or kiosk alike, and the row outlives the step so the number is never reused). **A document is addressed in three shapes** (`lib/doc-number.ts` is the contract, twin with the kiosk): the *number* `QOT-2026-00001` (what people see — PDFs, mail, CSV, API `number`), the *ref* `CKK/QOT-2026-00001` (column `doc_ref`, unique per table — **rows are looked up by it**, and polymorphic references store it), and the *id* `CKK~QOT-2026-00001` (URLs, Server Action arguments and **screen DTO number fields** — display goes through `<DocNumber>` / `docNo()`, which drop the company code). Detail pages resolve their `[id]` with `lib/doc-param.ts` `docKeyFromParam`: a bare or legacy number redirects to the canonical URL, or to the company chooser `/doc/choose` when the number exists in several companies. **Renumbering**: migration `20261126230000_document_numbering` renumbered every existing document through the same allocator (order: company → fiscal year → created_at → old number) and kept the old number in `legacy_number` — shown as 旧番号 on detail screens, searchable in lists, and old-number URLs / references resolve to the new document. The old columns (`year_month`, `seq`, `po_number`, `request_number`, children's `…_year_month` / `…_seq`) and their compat triggers (`sync_doc_parent_key`, `qualify_doc_ref`, `qualify_audit_record_key`, `rewrite_legacy_*`) are **invisible to the app since PR-D1** (`@ignore` in the Prisma schema — the generated Client no longer selects or writes them) and are dropped by a **follow-up migration** that may only merge once PR-D1 is deployed on both dev and main (the migrator and the app deploy run in parallel, so the app still running during a migration must not lose a column its Client selects). Until then the columns and triggers still exist in the DB but nothing depends on them. SQL seeds/fixtures write the new shape directly: a deterministic `id` (+ `legacy_number` when they want a stable old-number URL — tools/docs-screenshots opens documents by it), children by `<parent>_id`, polymorphic references as the parent's `doc_ref` (`(SELECT doc_ref FROM … WHERE id = …)`), audit rows with `record_id = doc_number` / `record_key = doc_ref`. Do not rely on the DB to rewrite a bare or old number on save — those triggers go with the follow-up. `app.to_doc_ref` / `app.resolve_doc_ref` remain for **looking up** a ref by a bare or legacy number (e2e scripts use them). **Never `INSERT … ON CONFLICT DO NOTHING` / `createMany({ skipDuplicates })` into a numbered table** — the trigger runs before the conflict check and burns a number. When you add a numbered document table: add it to `app.doc_number_prefix` + the trigger pair + CHECKs (new migration), `DOC_TABLE_PREFIX` in `lib/doc-number.ts`, and — if it is a polymorphic reference target — `app.doc_ref_table` + `lib/doc-ref.ts`. SQL tests: `shared-db/ci/sql-tests/document-numbering.sql`. `lib/numbering.ts` (twin) now only issues the **monthly** numbers that are not business documents — `PRD-YYYYMM-NNNN` (製品) / `RGD-YYYYMM-NNNN` (再研磨品目 — 同じ `app.items` の行だが、売る**役務**なので番号を分ける), `FRM-` (フォーム回答), `DOC-` (社内文書) — and the global serials. Lot numbers (= `work_orders.work_order_number`, shared with `order_lines.lot_number` and inventory lots) remain global serial integers (key `WORK_ORDER`) and stay the business key for approvals/memos/audit/QR (`CKK:WO:<int>`) and the kiosk; the WO doc number is the display identity, and `/production/work-orders/[id]` accepts both forms. **Row keys are not numbers (numbering design PR-B):** the 7 tables once keyed by `(year_month, seq)` (estimates, price_list_entries, quotes, order_acceptances, delivery_orders, delivery_notes, invoices) have a uuid `id` primary key, and children point at it via `<parent>_id` only (`lib/doc-ids.ts` turns a doc key into an id). List screens sort the number column with `lib/doc-sort.ts` `docSortValue` (fiscal year → sequence → company), not by the `CKK~…` string. Every numbered document also has `own_company_id` (NOT NULL, defaults to the default company, **immutable** by trigger) — set it on create through `lib/doc-company.ts` (rules in `lib/doc-company-core.ts`: upstream document → plant → default). Documents with no plant (見積書 / 価格試算 / 価格表) take it from the create form's **発行会社** field — prefilled with the user's plants' company when unique (else the default), shown only to users whose plants span several companies, validated server-side (`resolveIssuingCompany`); the quote / design-request PDFs print that company as issuer. **One 注文請書 = one company**: every line's assigned plant must belong to the order's company (`linesOutsideCompany`, checked in the save actions). An **IMPORT 注文請書** has no plant yet, so the **intake channel** decides: XO11 holds the own company of this environment's intake folder (`system_settings['intake.folder_own_company_id']`, `lib/intake-company.ts`; unset = default company) — mail (`intake-gateway`) and `POST /api/intake/inbound` both drop into that one folder, so there is one setting, not one per source; a screen upload uses the uploader's company when their plants resolve to exactly one. A change only affects documents imported afterwards.

**Pricing (S/4HANA-shaped, two tiers)** — a price is resolved from the **item's standard price** (`items.standard_unit_price`, no customer) overridden by the **customer's price list** (`price_list_entries`) when one applies. The fallback to the standard price happens on *no applicable price list* (none / inactive / expired) and **deliberately not on `no-tier`** — a live price list with a quantity hole is a configuration mistake that must stay visible, not something to paper over with the list price. `resolvePriceFromEntries` (`components/sales/quotes/model.ts`) is the only definition; `lib/standard-price.ts` decides **which item types read a standard price at all** — today only `REGRIND`, because quotes depend on products being unpriceable without a price list, so widening it is a deliberate one-line change.

**再研磨 (regrind) sells a service, not a tool** — `app.items` has a third type `REGRIND`: the regrinding itself, one item per 材料 × 加工箇所 × 刃数 × サイズ帯 (the legacy FileMaker 再研マスタ as rows), edited in **MP21 再研磨品目** (`/master/regrind-items`). A regrind order line therefore points at **two** items: `order_lines.item_id` = the service (where the price is) and `order_lines.tool_item_id` = the customer's tool (a product, usually `is_external_product`). **Stock (預り品), the work order's target and what ships back are all counted on the tool**; the read-through lives in exactly one place, `allocTargetItemId` (`lib/work-order-alloc-core.ts`). Billing reads the order line's unit price, so the service's price is what is invoiced. A tool is never sold — `lib/sales-item-guard.ts` refuses an external product in the sold-item field, refuses a price list on one at all, and keeps the regrind price on the regrind item (a product may not carry a `REGRIND` variant).

**File storage** — SeaweedFS via S3 API. All uploaded/generated files stored as `files` table rows (`storage_key`, `filename`, `mime_type`).

**Design** — Mantine v9 with `primaryColor: 'blue'`, `defaultRadius: 'sm'`, global `size: 'sm'` defaults. Page patterns: list → `DataTable` + filter bar in `Paper`; detail → summary grid + `Tabs`; form → `Paper` sections + `@mantine/form` with `zodResolver` + Server Actions. See `_specs/design.md` for full component specs and status-badge color map.

## Deployment & Remote Server

**Branch → environment (deploy to dev first, always)** — All work lands on `dev` and is **deployed to `app-dev.ckk-tool.co.jp` first** for verification. **Feature-branch PRs always target `dev` — never open a PR against `main`.** Promotion to production is by **PR `dev` → `main`**; `main` deploys to **`app.ckk-tool.co.jp`**. Never deploy straight to `main`/production — verify on `app-dev.ckk-tool.co.jp`, then open the PR.

**The repo is private, so Coolify clones over an SSH deploy key** — all apps use `git@github.com:Kuisin/ckk-tool-v3.git` with `applications.private_key_id = 1`. `private_key_id` **cannot be set through the REST API**, so a newly created app comes up on the built-in "Public GitHub" source and fails to build until the DB row is updated by hand; when several unrelated apps fail at once with `could not read Username for 'https://github.com'`, this is why. Details + the SQL: `coolify/platform/README.md`.

**nextjs-web deploys via Coolify** (all other stacks use the rsync + rebuild flow below). Coolify (`~/stacks/coolify`, dashboard `https://deploy.ckk-tool.co.jp`, LAN fallback `http://192.168.50.15:8000`) builds the app from GitHub per branch — see `coolify/platform/README.md` for full topology, bootstrap, and webhook setup. **pnpm workspace build**: the 4 apps build with `base_directory` = `/` (repo root context, root lockfile + `packages/*`) and `dockerfile_location` = `/coolify/apps/nextjs-<app>/Dockerfile`; watch_paths cover the app dir + `packages/**` + root manifests (applied by `setup.sh` / `add-kiosk-apps.sh`). **watch_paths must be separated by real newlines** — writing the two characters `\n` makes Coolify treat the whole value as one pattern that matches nothing, so pushes stop deploying with no error anywhere; check with `jq '.watch_paths | split("\n") | length'` after any API write:

| App | Branch | Host port | Public host |
|-----|--------|-----------|-------------|
| `nextjs-web-dev` | `dev` | `:3004` | `app-dev.ckk-tool.co.jp` (legacy alias: `app-dev.ckk-tool.co.jp`) |
| `nextjs-web-main` | `main` | `:3005` | `app.ckk-tool.co.jp` |
| `nextjs-kiosk-dev` | `dev` | `:3006` | `ckk-kiosk-dev.kai-lab.net` |
| `nextjs-kiosk-main` | `main` | `:3007` | `ckk-kiosk.kai-lab.net` |
| `nextjs-portal-dev` | `dev` | `:3008` | `app-ex-dev.ckk-tool.co.jp` (alias `portal-dev:3000`) |
| `nextjs-portal-main` | `main` | `:3009` | `app-ex.ckk-tool.co.jp` (alias `portal-main:3000`) |
| `po-extract-dev` | `dev` | — (internal) | — (alias `po-extract-dev:8000`) |
| `po-extract-main` | `main` | — (internal) | — (alias `po-extract-main:8000`) |
| `manual-videos-dev` | `dev` | — (internal) | — (writes `~/manual-videos/dev`) |
| `manual-videos-main` | `main` | — (internal) | — (writes `~/manual-videos/main`) |
| `gh-runner-dev` | `dev` | — (outbound only) | — (CI runners for PRs into `dev`) |
| `gh-runner-main` | `main` | — (outbound only) | — (CI runners for PRs into `main`) |

- **Security review on every dev merge**: `security-review-on-merge.yml` (self-hosted `ckk-ci-dev`) has Claude read only that merge's diff for exploitable vulnerabilities and open an issue labelled `security-review` per finding (or comment on an existing open one). No finding = no issue. It also scans **every dependency** on each merge (`tools/ci/dependency-scan.sh`: `pnpm audit` on the root / `shared-db` / `tools/docs-screenshots` lockfiles + `pip-audit` on each `requirements*.txt`): the full list is rewritten into one roll-up issue `[依存] 既知の脆弱性の一覧` (closed at zero), and Claude opens per-package issues (labels `security-review` + `dependencies`) only for production deps that are critical/high or reachable-moderate, closing them when the advisory disappears. Issue bodies must never contain `@claude` (it would trigger `claude.yml`).
- **Deploy status on GitHub**: every push to `dev` / `main` runs `coolify-deploy-status.yml` on the self-hosted runner, which mirrors each Coolify deployment of that commit into GitHub Deployments (`Production – nextjs-web` etc., Vercel-style). Needs the read-only Actions secret `COOLIFY_API_TOKEN` — setup in `coolify/platform/README.md`.
- Deploy: `coolify/platform/deploy.sh dev` (or `main`, `kiosk-dev`, `kiosk-main`) after pushing; GitHub push auto-deploy activates once Coolify is exposed via the tunnel (see README).
- **Rollback (main)**: Coolify UI → nextjs-web-main → Deployments → redeploy a previous build, or `deploy.sh main <git-sha>`. Deployment images are kept, so rollback is fast.
- Ingress is decoupled from deploys by **`custom_network_aliases`**: each app claims a stable name on the `coolify` network (`web` / `web-main` / `kiosk` / `kiosk-main` / `admin-dev` / `admin` / `dockge` / `open-webui` / `po-extract-*` / `ckk-db-*`), so routing never changes on redeploys or rollbacks. The socat relays that used to do this were removed on 2026-08-25 — nginx and cloudflared now attach to **one** network (`coolify`) and resolve everything by alias. Chasing per-stack compose network names is what kept breaking them on every migration.
- Coolify apps run on the external `coolify` docker network; everything they need (`ckk-db-*`, `gotenberg-*`, `seaweedfs-*`, `ollama`) is on it. App env vars are managed in Coolify (not compose).
- **Coolify renames named volumes** to `<appUUID>_<name>` even when the compose declares `external: true` — so a named volume cannot be shared between apps, and a redeploy can silently come up on an empty one. Anything with data that must survive uses a **host bind mount** instead: `/data/ckk-secrets`, `/data/seaweed-dev`, `/data/seaweed-main`, `/data/ollama`, `/data/open-webui`. Bind mounts pass through Coolify unchanged.
- dev and production share **nothing**: separate DB, object storage and PDF renderer (`ckk-db-dev`/`-main`, `seaweedfs-dev`/`-main`, `gotenberg-dev`/`-main`). The one accepted exception is `ollama` (a single GPU set).

**Manual screenshots are captured on the server, never committed** (removed from git *and history* 2026-12 — they were 300 MB of it and slowed every Coolify clone). Same shape as the videos below: the Coolify apps `manual-screenshots-dev` / `-main` (`coolify/apps/manual-screenshots/`, registered by `coolify/platform/add-manual-screenshot-apps.sh`) build nextjs-web + nextjs-kiosk into an image with a throwaway Postgres, run `tools/docs-screenshots/scripts/orchestrate.ts --no-build --locales ja,en,zh`, and write `<id>.png` + `manifest.json` to `~/manual-screenshots/{dev,main}`; nextjs-web mounts that read-only (`MANUAL_SHOT_DIR`) and serves `/manual-media/shots/<file>`. They are **split from the app deploy** (watch paths = `manifest.ts` / `screenshots.spec.ts` / `playwright.config.ts` / `orchestrate.ts` / the app dir), so re-capture after a visible UI change with `coolify/platform/deploy.sh manual-screenshots-dev`. A shot that fails keeps its previous image (unlike videos, the rest are still swapped in) and the deployment is marked failed. Shots of things outside nextjs-web (the Metabase dashboards) are taken by hand with `scripts/metabase-demo-shots.sh` and copied to `~/manual-screenshots/<env>/external/`; the recorder carries them over every run. **Do not commit PNGs under `content/manual/assets/screenshots/`** — `.gitignore` and `manual-screenshots-core.test.ts` both stop it.

**Manual videos (業務の通し操作の動画) are recorded on deploy, never committed.** The five process pages (`/manual/<lang>/process/{sales,purchasing,production,shipping,billing}`) each carry a walkthrough video. The scripts live in `tools/docs-screenshots/walkthroughs/` and **one script is both the test and the recording**: `pnpm walk:check` (no pacing) is the CI job `walkthroughs` — it **always runs on the `dev`→`main` promotion PR**, and on dev PRs only when the walkthroughs or a demo seed changed — and `pnpm docs:videos` (paced, cursor + red outline + captions) is what the Coolify apps `manual-videos-dev` / `-main` run at container start. Those apps are **split from the app deploy** (watch paths = the walkthrough scripts + `coolify/apps/manual-videos/**` only, the same idea as `db-migrate`), so an ordinary app push builds nothing extra; after a visible UI change, re-record by hand with `coolify/platform/deploy.sh manual-videos-dev`. The recorder is one container holding a **throwaway Postgres of its own** (it is given no business-DB URL), a prebuilt nextjs-web and Chromium; it writes `<id>.webm` / `.vtt` / `.jpg` + `manifest.json` to a host bind mount (`~/manual-videos/{dev,main}`) **only when every walkthrough passed** — a failure fails the deployment and leaves the previous videos in place. nextjs-web mounts the same directory read-only (`MANUAL_VIDEO_DIR=/data/manual-videos`) and serves it at the public `/manual-media/<file>` (allow-list = ids in `manifest.json` × known extensions; `Range` supported). The page embeds a ```` ```video ```` fence (→ `components/docs/ManualVideo.tsx`), which asks for the manifest at view time and **renders nothing when there is no video** — local dev, CI and an environment without the recorder all read exactly as before. Registration: `coolify/platform/add-manual-video-apps.sh`. Walkthrough rules (UI only — no SQL shortcuts; requester `demo2` ≠ approver `demo_shot`; dates relative to today) are in `tools/docs-screenshots/README.md`.

**Polymorphic references are `<companyCode>/<docNumber>`, built only by `docRef`** — 承認依頼 (`approval_requests.target_id`), メモ / メモ改訂 (`owner_id`), 添付 (`document_attachments.owner_id`), ポータルのリンク・付与・アクセス記録 (`resource_id`), 入出庫伝票の元書類 (`inventory_movements.source_id`) と在庫取引 (`inventory_transactions.reference_id`), 監査キー (`audit_logs.record_key`) point at a **numbered document** by `CKK/QOT-2026-00001` — never by the bare number, because numbers become per-company sequences (numbering PR-C) and the same number can exist in two companies. The form lives in `lib/doc-ref-core.ts` (`docRef` / `parseDocRef` / `parseDocId`, pure); `lib/doc-ref.ts` turns whatever id the caller has (bare number, stored form, URL form `CKK~QOT-…`) into the stored ref by looking up the document's company (`toDocRef` for reads → `null` = nothing there, `requireDocRef` for writes; several matches throw instead of picking one). **Screens, URLs, `audit_logs.record_id` and API payloads still carry the plain number** — convert at the storage boundary, and turn a stored value back with `docDisplayId(type, stored)`. Only numbered-document types are qualified (the registry `DOC_REF_TYPES` in `lib/doc-ref.ts` ⇄ SQL `app.doc_ref_table` — add a type to both); ids that are uuids, lot numbers (`work_orders`) or master ids stay as they are, and the same type can hold either (inventory `order_lines` sources are uuids) so the shape decides (`isDocNumber`). **Do not count on the DB to repair a bare number** — the `qualify_doc_ref` triggers are transitional and leave with the numbering follow-up migration; `doc-ref-guard.test.ts` (fails when a file touches one of these columns without `lib/doc-ref`) is the guard that stays. `doc-ref.ts` / `doc-ref-core.ts` / `doc-number.ts` are twin files (kiosk `inventory.ts` needs them). Not yet converted: `share_grants.owner_id` for `internal_pages` (still the bare `DOC-…`).

**Polymorphic children are cascaded by trigger, not FK** — 承認依頼 (`approval_requests.target_type/target_id`), メモ (`document_memos`), メモ改訂 (`document_memo_revisions`), 添付 (`document_attachments`) all point at a document by its **business-key string** (for numbered documents the company-qualified ref above — `purge_document_children()` builds it from the deleted row's `own_company_id`), not an FK, so deleting a document would leave them behind — and if 採番 is ever reset, a reused number inherits them (this happened on dev: an approval record predating the document). Each document table therefore carries an `AFTER DELETE` trigger `purge_children_after_delete` → `app.purge_document_children()` (migration `20260911090000_document_children_cascade`) covering the 12 owner tables (+ `delivery_notes`, added in `20261126210000_doc_company_refs`). It is invisible to the Prisma schema, so **add the trigger when you add a document table**. `audit_logs` is deliberately excluded — audit records outlive the document. The app has no document-delete path at all; the trigger exists because real deletions happen via psql/scripts/restores.

**Database migrations (shared-db)** — Schema source of truth is `shared-db/prisma/schema/` (one `.prisma` per domain); migrations are owned by `shared-db` and NEVER run from nextjs-web. Authoring flow (from `shared-db/`): edit schema → `pnpm validate` → `pnpm migrate:dev -- --name <change>` → `pnpm generate` → sync **all three** consumer copies (`coolify/apps/nextjs-web`, `nextjs-kiosk`, `prisma-studio` — each has `pnpm db:sync-schema && pnpm db:generate`).

The history was **squashed on 2026-08-24** into 9 readable migrations: `20260824000001`–`000006` are the schema baseline (schemas/enums → master tables → business tables → system tables → constraints+indexes+FKs → views/functions/triggers; FKs live in the constraints file so table-file membership never matters), and `000007`–`000009` are the one-shot seed data (材種 + 工程マスタ + 価格試算設定 + 通貨 + `system` user; RBAC permissions + roles; feature flags). **A brand-new DB needs nothing but `prisma migrate deploy`** — no seed runbook. Master data that must NOT be in a fresh production DB (素材, 拠点, 不良種類, 承認フロー) cannot live in a migration, since migrations apply to every environment identically — it sits in `shared-db/sql/extended-master-seed.sql`, which dev/screenshot DBs load and production does not. `prisma migrate diff` against such a DB must be **empty**; GIN `match_names` indexes and the `settings_code` default are declared in the schema now, so any diff is a real change.

Never paste a pg_dump preamble into a migration: `set_config('search_path','')` blinds Prisma to `_prisma_migrations` and the deploy dies with **P1014** *after* writing data.

**The DB is Coolify's, and migrations apply themselves — never by hand.** The databases are Coolify apps (`ckk-db-dev` / `ckk-db-main`), and merging to `dev` / `main` triggers the Coolify apps `db-migrate-dev` / `db-migrate-main` (watch path `shared-db/**`), which run `prisma migrate deploy` and then re-apply the three idempotent, evolving artifacts — `grants.sql`, `kiosk-cron.sql`, `analytics-views.sql` — which are deliberately **not** migrations because they must re-run as the schema grows. A failure fails the deployment, visibly, in the Coolify UI.

**マージ済みのマイグレーションは二度と書き換えない。** merge した瞬間に
自動で当たるので、base に載っているマイグレーションは**もう本物の DB に
適用済み**で取り消せない。Prisma は checksum を `_prisma_migrations` に
持っているため、あとから中身を直すと次のデプロイが **P3006**
（`migration ... has been modified after it was applied`）で落ちる。しかも
落ちるのは直した本人ではなく、**次に何かを merge した無関係な人**の番になる。
直したくなったら元のファイルは戻し、差分は**新しいマイグレーション**
（`ALTER` で当てる）として足すこと。CI が `nextjs-web-ci.yml` の
`migrations` ジョブでこれを止める（`shared-db/scripts/check-applied-migrations.sh`）。
2026-08-31 に実際にやりかけた — 同じ PR ブランチが merge されたあと、
続きの作業で元のマイグレーションを書き換えていた。

**There is no manual apply path, on purpose.** `migrate:deploy`, `migrate:deploy:remote`, `grants:remote` and `cron:remote` were removed from `shared-db/package.json` (and from the pre-approved command list) on 2026-08-25. A hand-applied migration produces exactly the failures that are hardest to see later: dev and main drifting apart, `grants.sql` applied but `analytics-views.sql` forgotten, or a migration marked applied in `_prisma_migrations` that no deployment ever ran. If a migration must land, **merge it** — that is the mechanism. If the migrator fails, fix the migration and merge again; read its deployment log for the reason.

Skipping `grants.sql` after adding tables makes the app 500 on those tables (role `app` has no rights) — which is why the migrator always runs it, every deploy.

**Each app connects with its own DB role, and the role is the last line of defence** (`shared-db/sql/grants.sql`, re-applied every deploy). `app` (nextjs-web) holds DML only — no `TRUNCATE` / `REFERENCES` / `TRIGGER`, no `setval` — and the record tables (`audit_logs`, `login_attempts`, `portal_access_logs`, `api_access_logs`, `kiosk_device_logs`, `approval_records`, `inventory_movements`, `inventory_transactions`, `accounting_document_lines`) are **append-only** for it: pg_cron (postgres) prunes them, the app cannot rewrite its own tracks. `kiosk` (nextjs-kiosk) reads business tables **except** a deny list (tokens and hashes, personal data, money documents, `users.password_hash`) and writes **only an explicit list** of tables — step execution, inspection, inventory posting, its own sessions/devices. `portal` (the external partner portal, below) is a strict **allowlist**: its own auth tables, the documents a partner may see (read-only), and insert-only on the two record tables — no blanket grant and no default privileges, so a new table is invisible to it until listed. Three things follow, all found the hard way while building this:

- **DB functions and triggers run as the caller** (there is no `SECURITY DEFINER` anywhere), so a role needs rights on what the triggers touch, not just on the table it writes: a kiosk step update can mint an 外注依頼 (`outsource_orders` → `document_sequences`), and numbering takes `FOR SHARE` on `own_companies`, which needs `UPDATE` on at least one column of that table (the kiosk gets `updated_at` only).
- **Prisma returns every column from `create` / `update`** (`RETURNING *`), which needs `SELECT` on all of them. Under a column-restricted or write-only grant, pass `select: { id: true }` — and note that `kiosk-login-log.ts` swallows errors, so a missing grant there would have silently stopped recording kiosk logins.
- **Adding a kiosk write or a portal query = one line in `grants.sql` + one in `shared-db/ci/sql-tests/role-privileges.sql`.** The SQL test pins the boundary (it fails when a role holds more than the list); the browser checks (`pnpm scenarios`, `e2e:pages`, `e2e:portal`, `walk:check`, the `pnpm check` browser stage) start the apps **as these roles**, not as postgres, so a missing grant fails there instead of in production (`tools/docs-screenshots/scripts/db-roles.ts`). New roles on an existing DB are created `NOLOGIN` by `grants.sql`; `coolify/platform/add-db-app-roles.sh` (run on the server, after the grants have deployed) sets the passwords and repoints the kiosk apps' `DATABASE_URL`.

**Inspection (read-only)** — the DBs publish no host port, so from this Mac use `scripts/remote-db.sh`, which opens an SSH tunnel to the container and rewrites `DATABASE_URL`:

```bash
cd shared-db
pnpm migrate:status:remote     # applied/pending を見る（読むだけ）
pnpm remote psql "$DATABASE_URL" -c '\dt app.*'
pnpm import:legacy:remote      # 取引先マスタ (010_bp) — 再構築後のデータ投入（マイグレーションではない）
```

Overrides: `DB_SSH_HOST`, `DB_CONTAINER`, `DB_TUNNEL_PORT`. **From a cloud Claude session** (sandbox has no LAN route — no SSH, no 192.168.50.x): run the same steps through Claude Code Remote in the Mac bridge environment (`kaisei-mac-studio:ckk-tool-v3`) — `create_trigger` with `create_new_session_on_fire: true` + that `environment_id`, then `fire_trigger`; have the session post its result as a PR comment and subscribe to the PR to receive it.

**Server** — `192.168.50.15` (hostname `docker-mac-pro`; despite the name it runs Linux — Ubuntu noble / t2 kernel). Access: `ssh 192.168.50.15` (key-based, user `kaiseisawada`). **Almost everything is Coolify-managed** — 14 apps in the `common` environment (`ai-stack`, `app-support`, `cloudflared`, `fx-rates`, `gh-runner`, `kot-import`, `legacy-db`, `mailrelay`, `metabase`, `monitoring`, `portainer`, `prisma-studio`, `secrets`, `vpn-ldap`) plus the per-environment apps in `development` / `production`. Only **three** things are deployed directly with `coolify/common/deploy-stack.sh`, each for a stated reason:

| Stack | なぜ Coolify に入れないか |
|---|---|
| `coolify` | Coolify 自身 |
| `nginx-proxy` | LAN の TLS 終端。Coolify がアプリに `ports_exposes: 80,443` を見ると自前の Traefik を起動して 80/443 を奪う（実際に LAN の TLS を落とした） |
| `db-backup` | バックアップは**復旧手段**なので、復旧したい相手（Coolify）に依存させない |

Browsing/inspection is **Portainer** (`dock.kai-lab.net` — the hostname and its `dockge` network alias are leftovers from Dockge, which is gone).

**The stack map is `coolify/README.md`** — every stack grouped by role (Edge / Coolify apps / app support / data / AI / ops / identity), which containers it owns, how it deploys, and the cross-stack network edges. Read it before adding a service, and add the new service there. Rule of the map: **every container belongs to a stack** — nothing is started with a bare `docker run`.

**Source ↔ server** — Each `~/stacks/<stack>` mirrors `coolify/common/<stack>` in this repo, but the **server copies are not git repos** and there is no deploy script/CI. Deploy = rsync the source up, then rebuild. The server's `.env` holds secrets and lives **only on the server** — never overwrite or delete it (always `--exclude '.env'`).

**Secrets (never commit)** — The **Cloudflare DNS API token** (acme.sh DNS-01 for `nginx-proxy`; `Zone:DNS:Edit` on `kai-lab.net` + `ckk-tool.co.jp`) has its operational copy in the server's `~/stacks/nginx-proxy/.env` (`CLOUDFLARE_DNS_API_TOKEN`). A local backup lives in this Mac's login Keychain — retrieve with `security find-generic-password -s ckk-cloudflare-dns-api-token -w`. The **Cloudflare Tunnel API token** (account-scoped, `Cloudflare Tunnel:Edit` — used to manage the tunnel's public-hostname ingress rules via API, e.g. adding `deploy.ckk-tool.co.jp`) lives only in the Keychain: `security find-generic-password -s ckk-cloudflare-tunnel-api-token -w`. Tunnel config API: `PUT /accounts/f3ed926bb74cda704944f32bea936b5e/cfd_tunnel/3c8475a0-8285-4f44-a8d2-b1e0efb50c5b/configurations` (GET first, edit the `ingress` array, PUT back whole). If either token is exposed, rotate it in Cloudflare and update its storage place(s). **`CRED_ENCRYPTION_KEY`** (Fernet) encrypts the admin logins that adminTools' 管理者ログイン modals save (Sakura control panel / King of Time); the operational copy is `/data/coolify/source/.cred-encryption-key` on the server, it is set as an env var on **three** Coolify apps that must all hold the *same* value (`admintools-dev` / `admintools-main` / `kot-import` — kot-import decrypts what admintools-main wrote), it is provisioned idempotently by `coolify/platform/add-cred-encryption-key.sh`, and the Keychain backup is `security find-generic-password -s ckk-cred-encryption-key -w`. **Do not rotate it casually** — a new key doesn't lock anyone out but silently orphans every credential saved through those modals (they fall back to the `SAKURA_ID`/`SAKURA_PW`/`KOT_ID`/`KOT_PW` env vars).

**Deploy a non-Coolify stack** — use `coolify/common/deploy-stack.sh <stack>`. It
rsyncs `coolify/common/<stack>/` up to `~/stacks/<stack>/` (always excluding the
server-only `.env`; no `--delete`, so server-only files/certs/data survive) and runs
`docker compose up -d --build`. This covers **every stack except the Coolify-built
apps** (the nextjs-web app + admintools, which deploy via `coolify/platform/deploy.sh`).

```bash
cd coolify/common
./deploy-stack.sh                    # list deployable stacks
./deploy-stack.sh ai-stack --dry-run # preview the rsync file set (do this first)
./deploy-stack.sh ai-stack           # rsync + rebuild
# server host override: DEPLOY_HOST=<ip> ./deploy-stack.sh <stack>
```

Always `--dry-run` first to confirm the file set. The nextjs-web Dockerfile builds Next.js `output: "standalone"`; PDF templates under `src/pdf-templates/` reach the runtime image via `outputFileTracingIncludes` in `next.config.ts` (file tracing can't follow `fs.readFile` paths). `pnpm install --frozen-lockfile` runs in-build, so the lockfile must always match
`package.json` — 依存を足したら `pnpm-lock.yaml` を必ず同じコミットに含める
（足すかどうかの決め方は `coolify/apps/nextjs-web/CLAUDE.md`「依存ライブラリ」）。

**nextjs-web topology** — the app containers are Coolify-managed (dev `:3004`, main `:3005`, container `:3000`; host `:3000` is taken by open-webui). Public access `https://app-dev.ckk-tool.co.jp` (dev) / `https://app.ckk-tool.co.jp` (main) via the `cloudflared` stack; LAN TLS via `nginx-proxy` (same hostnames, shared `app.ckk-tool.co.jp` SAN cert); both reach the apps over the **`coolify`** network at `http://web:3000` (dev) / `http://web-main:3000` (main) — those are Coolify `custom_network_aliases` on the app containers themselves (the socat relays that used to provide them were removed on 2026-08-25). PDF generation and file storage are per-environment services in the `app-support` stack: `GOTENBERG_URL=http://gotenberg-{dev|main}:3000`, `SEAWEED_FILER_URL=http://seaweedfs-{dev|main}:8888`.

**Kiosk (共有端末)** — second Next.js app `coolify/apps/nextjs-kiosk` (Coolify dev `:3006` / main `:3007`, hostnames `ckk-kiosk-dev.kai-lab.net` / `ckk-kiosk.kai-lab.net`, `coolify` 網の別名 `kiosk` / `kiosk-main`, dedicated `ckk-kiosk.kai-lab.net` SAN cert in nginx-proxy). Plant-floor shared tablets: employees log in with a QR card + required PIN (scan-only only when the card was used **on that device** within 48h AND the last PIN verification is within 2 weeks — first login on a new device always asks PIN, and PIN is re-asked every 2 weeks regardless of activity; 5 fails → 15-min lock) against `app.kiosk_cards`/`kiosk_sessions` (custom DB-session cookies, not Auth.js; 8h hard + 5-min idle). Device trust = 30-day token; enrollment is profile-first: admin creates a device profile in KD11 (open), the TABLET shows a link code/QR (kiosk_link_requests, 10 min), admin scans/types it in KD11 to link — only onto open (PENDING) profiles — and only LINKED profiles can be activated; リンク解除 reopens a profile (kills token/sessions/attestation key, keeps name/plant/map pin) for re-linking a replaced device. Runs a custom Node server (`src/server.ts`, no standalone) exposing WebSocket `/api/kiosk/ws` for live device presence — kiosk tablets connect with the device cookie; the main app's admin UI connects as a monitor using an HMAC token from the shared `KIOSK_WS_SECRET` env (set in both apps; generated by `coolify/platform/add-kiosk-apps.sh`). `kiosk_devices.name` is a localized `{ ja, en }` JSON (KD11 edits both; kiosk screens resolve ja per the pre-login ja-fixed rule; read it via `lib/format.ts` `deviceName()`, which also accepts pre-migration plain strings). Admin UIs live in nextjs-web: QRカード `KC11` `/kiosk/cards` (issue/assign/print/revoke, PIN reset), 端末 `KD11` `/kiosk/devices` (per-plant device list + activation, floor maps `/kiosk/devices/map` with drag-placed pins showing live online status; images in SeaweedFS via `files`). KD11 の入口は `kiosk`、KC11 は `kiosk_card`。**画面に入れることと操作できることは別** — 秘密の開示・端末の登録/失効・カードの発行/PIN は特権操作（`kiosk_secret` / `kiosk_device` / `kiosk_card`）で、ZU21 の申請と承認を経た期間だけ通る（上の Privileged access 節）。一覧・詳細・名称変更・フロアマップのピンは従来どおり `kiosk` で足りる。 **メンテナンス退出 PIN** (右上 5 タップ → Android 設定へ抜ける番号) は全端末共通で、現行値は `system_settings['kiosk.unlock_pin']` の 1 行を pg_cron が毎日 4:00 に**上書き**する (`shared-db/sql/kiosk-cron.sql`)。ところが端末側はその値を**ローカルに保持する** (`PinSync` → SharedPreferences)。つまり **オフラインの端末が受け付けるのは現行値ではなく「最後に同期できた時点の値」** で、上書きしかしていなかった頃はそれを引く手段が無かった（バックアップからの復元しかなかった）。そのため rotate ジョブは同じ 1 本で履歴 `app.kiosk_unlock_pins` にも 1 行残し、400 日を超えた行を刈る。さらに **どの端末が何を受け取ったかは推測しない** — `GET /api/kiosk/unlock-pin` が渡せたときだけ `kiosk_devices.unlock_pin_synced_at` / `.unlock_pin_rotated_at` に受け渡しを記録し、KD11 端末詳細はそこから履歴の行を引いて「この端末が保持している PIN」を出す。`last_activity_at` では代用できない（通信できていても未リンク・トークン切れの 401 や PinSync 以前の APK では PIN は届いていない）。`unlock_pin_synced_at` が null = 一度も受け取れていない = 端末は **ビルド時の既定 PIN**（`BuildConfig.KIOSK_UNLOCK_PIN` — `~/.gradle/gradle.properties` の `KIOSK_UNLOCK_PIN`、無ければ `246810`。サーバー側には存在しない）のまま。表示はいずれも監査ログ記録で、さらに **特権操作 `kiosk_secret` の承認が要る** —退出 PIN・PIN 履歴・端末が保持している PIN・端末設定コードはそれぞれ別の操作として申請する（設定コードは端末 1 台の解錠、退出 PIN は全端末共通なので、まとめて 1 つの承認にしない）。監査行には「どの承認で見たのか」（`grantId`）が入り、管理者の素通しは`bypass:"admin"` として区別される。The kiosk launcher filters apps by the `user_permissions` view; its app registry (`nextjs-kiosk/src/lib/app-list.ts`) declares apps with an i18n `labelKey` (not a hard-coded label). **工程実行** (`/steps`, permission `work_order`) is the first business app: the operator sees the steps assigned to them (assignment = a `work_order_step_plans` row for their user), and can 開始 / 一時停止 / 再開 / 完了 with 受入数 recorded at start and 産出数 at complete (per the step's `quantity_tracking` mode). **一時停止 is derived, not a status** — `STEP_STATUS` gets no `PAUSED`; pause closes the open `work_order_step_actuals` row and releases `session_locked_by`, so 一時停止中 = `IN_PROGRESS AND session_locked_by IS NULL`, resume re-claims the lock and opens a new actual row (one row per work session ⇒ accumulated work time). This keeps every nextjs-web rule (`isWorkOrderComplete` / `computeWipByStep` / rollback guards / the actual+inspection `IN_PROGRESS` gates) unchanged. **指示書スキャン** (`/wo-scan`, permission `work_order`) is the second business app: scan the work-order QR (`CKK:WO:<番号>` — already printed on 指示書帳票/検査表, `qr-payload.ts`; manual number entry as fallback) to see ALL of that work order's steps in 工程順 and open the same execution view (`/steps/[stepId]?from=wo`, back goes to the WO view). The row-level gate for this is `canOperateStep` (`step-execution.ts`) — operable = own plan row / own lock / **step has zero plan rows** (未計画は開放 — deliberate policy so a worker holding the paper can run unplanned ad-hoc steps; steps planned for someone else stay locked to them; the scan itself is never an authorization factor since WO numbers are guessable serials). The same rule gates the detail page (`getMyStep`) and the API. The kiosk owns its write path end-to-end (`src/lib/step-execution.ts` + `POST /api/kiosk/steps/[stepId]`, gated by session → `authz.hasPermission('work_order','UPDATE')` → row-level `canOperateStep`) — it deliberately does **not** call any nextjs-web internal API. Twin pure-TS modules shared by copy between the two apps (`qr.ts` QR encoder, `crockford.ts`, `ws-auth.ts`/`kiosk-ws-token.ts`) — update both when changing. Additionally, `workflow-core.ts`, `workflow-core.test.ts`, **`inventory.ts`** and **`inspection-core.ts`** (+ its test — 検査項目の型別自動合否・抜取サンプル数の判定規則) are **byte-identical copies** of the nextjs-web originals (the kiosk completes the final step, which posts inventory, and records inspections): re-copy with `pnpm twin:sync` and review both sides — `src/lib/twin-files.test.ts` fails the build on any drift. **Device attestation**: the Android wrapper `external/android-kiosk/` (Kotlin WebView; the Android SDK is installed on this Mac at `~/Library/Android/sdk`, so `./gradlew assembleDevDebug` works from the CLI — point `JAVA_HOME` at `/Applications/Android Studio.app/Contents/jbr/Contents/Home` and keep `local.properties` with `sdk.dir` out of git) injects `window.KioskDevice` backed by a hardware Keystore P-256 key; the login page runs challenge→sign→`/api/kiosk/attest`, the key TOFU-binds to the device row (`device_public_key`/`fingerprint`, shown in KD11 with a 鍵リセット action), and with env `KIOSK_ATTESTATION=required` login APIs + WS demand the resulting 12h attest cookie — plain browsers are blocked.

**Cross-stack services** — the `ai-stack` runs `ollama` (`:11434`, local models — attached to the `coolify` network so the per-environment `po-extract` apps can reach it; **shared by dev and main** because there is one GPU set); `metabase` (`:3003`, OSS, postgres app DB) holds the BI dashboards. Cross-stack reachability is by attaching a service to the other stack's external network — the Coolify-built nextjs-web reaches `shared-db`, `gotenberg`, `seaweedfs` because those are attached to the `coolify` network (and `po-extract-dev`/`-main` because they are Coolify apps on it); nothing is reachable cross-stack by default.

**Manage / verify** — `docker ps`, `docker compose logs -f <svc>`, `docker compose restart <svc>`, `docker compose up -d --build` (rebuild after source change). Health/smoke-test from inside the network, e.g. `docker run --rm --network coolify curlimages/curl -sf http://web:3000/`. Coolify containers are hash-named, so find one by alias rather than by name (`docker run --rm --network coolify alpine getent hosts web`). Postgres-backed services (`ckk-db-dev`/`-main`, `metabase-db`, `ckk-legacy-db`) — back up with `docker exec <db> pg_dump` and restore with `pg_restore`/`psql` before mutating live data.

**Backups** — `shared-db` is continuously backed up by the `db-backup` stack (PG17 incremental base backups; hourly kept 72h, daily kept 14 days, monthly kept 12, under `/data/db-backups` on the server). Restore runbook, monitoring, and the one-time live-cluster setup: `coolify/common/db-backup/README.md`. `pg_dump` remains the ad-hoc pre-mutation tool and the only method for `metabase-db`/`ckk-legacy-db`.
