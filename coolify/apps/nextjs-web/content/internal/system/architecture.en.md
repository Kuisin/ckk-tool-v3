---
title: "System architecture (C4 model)"
description: "The CKK business management system at three C4 levels — system context, containers and components: the external services it connects to, what each container does, what is inside nextjs-web, and the feature list."
---
This page shows what the CKK business management system talks to and what it is made of, split into three levels following the **C4 model**. Higher levels are coarse; lower levels zoom in.

| Level | What it shows | Question it answers |
|---|---|---|
| 1. System context | The whole system as one box, its users and the external services | Who uses it, and what outside services does it connect to? |
| 2. Containers | The apps, databases and supporting services running on the server | What is running, and what calls what? |
| 3. Components | The parts inside the main app (nextjs-web) | Where is each feature implemented? |

**How to read the diagrams** — the colour tells you the kind of box.

| Colour | Kind |
|---|---|
| Navy | Person (user) |
| Blue | This system (or a container inside it) |
| Light blue | A component inside a container |
| Grey | External system (outside service or a separate server) |
| Dashed frame | Boundary (system, server, app) |
| ▶ Expand (n) | A box you can open (it contains n elements) |

> **These diagrams are a design map.** The source of truth for what is actually running is `coolify/README.md` (the stack map) and the repository itself. When you add or remove a service, update this page too.

## Overview — switch levels

The diagram below is drawn from **one model**. Use the buttons to switch level (1 system context / 2 containers / 3 components), or click a box marked “▶ Expand” to open just that box. Click the title of an open boundary to close it. Arrows are redrawn to match: relations into a closed box become a single arrow to that box.

```c4
person emp "Employee" "Works in the browser"
person op "Shop-floor operator" "Runs steps on a shared device (Android wrapper)"
person ptn "Business partner" "Sends orders, receives documents"
person adm "System administrator" "Settings, operations, releases"
person pi "Display board" "Wall screen on the shop floor" "Raspberry Pi"
ext n8n "n8n and other integrations" "Read the API, receive webhooks"
ext cf "Cloudflare" "Public tunnel, DNS"
system ckk "CKK business management system" "Sales, purchasing, production, inventory, shipping, billing, master data" {
  group g_edge "Entry points" {
    container cfd "cloudflared" "Public tunnel endpoint" "Container"
    container ngx "nginx-proxy" "LAN TLS termination" "Container"
  }
  group g_env "Per environment (one set each for dev / main)" {
    container web "nextjs-web" "Main app — UI, API, PDF, notifications, background jobs" "Next.js 16" {
      group g_entry "Entry points" {
        component proxy "proxy.ts" "Login gate" "Middleware"
        component pages "Screens" "Lists, details, forms" "Server Component"
        component actions "Server Action" "Permission → validate → save → audit" "Writes"
        component routes "Route Handler" "PDF, SSE, uploads, intake" "/api/*"
        component api "External API" "Bearer token, read-only" "/api/v1"
        component docs "Manuals" "/manual・/admin-manual" "fumadocs"
        component portal "Partner portal" "Email verification code, document links" "/portal"
      }
      group g_feat "Business features" {
        component sales "Sales" "Price estimates, price lists, quotes, order acceptances, order lines, design requests" "SA"
        component pur "Purchasing" "Purchase requests, material purchase orders, material receipts, outsource orders" "PU"
        component prod "Production" "Work orders, step workflow, drawings, work locations" "PD"
        component inv "Inventory" "Inventory, stock movements, stocktaking, WIP" "ST"
        component ship "Shipping and billing" "Delivery orders, delivery notes, invoices, billing closing, accounting export" "SH・BL"
        component mst "Master data, general, system" "Partners, products, steps, approval settings / pending list, forms, internal documents / SY screens" "MS・CM・SY"
      }
      group g_core "Shared parts (lib)" {
        component authz "Permissions" "decide() + privileged access" "authz-core"
        component appr "Approval flows" "Steps, conditional flows, custom value approval" "lib"
        component audit "Audit" "audit_logs・login_attempts" "lib"
        component wf "Step and inventory rules" "workflow-core / inventory (same files as shared devices)" "twin"
        component price "Pricing" "Price list resolution, price estimate engine, tax" "lib"
        component notif "Notifications" "In-app, email digest, push" "lib"
        component rt "Realtime" "LISTEN/NOTIFY → SSE" "lib"
        component jobs "Background jobs" "Intake poller, notification email, closing autorun" "instrumentation.ts"
        component intake "Intake" "Folder scan, reading, matching, learning" "lib"
        component pdf "Documents" "HTML templates → PDF" "lib"
        component files "Files" "files table + S3" "lib"
        component hook "Webhook delivery" "Outbox that tails audit_logs" "lib"
      }
    }
    container kiosk "nextjs-kiosk" "Shared devices — QR + PIN, step execution, display boards" "Next.js + WebSocket"
    container po "po-extract" "OCR + vision + LLM reading" "FastAPI"
    store db "ckk-db" "Business data, permissions, audit, numbering" "PostgreSQL 17 + PGroonga + pg_cron"
    store s3 "seaweedfs" "PDFs, attachments, drawings, photos" "S3 API"
    container gb "gotenberg" "HTML → PDF" "Container"
    store dir "Intake folder" "Order files" "INTAKE_DIR"
  }
  group g_common "Shared services (common environment)" {
    container oll "ollama" "Local vision / LLM (shared by dev and main)" "GPU"
    container ig "intake-gateway" "Receives order mail" "Python"
    container mr "mailrelay + mail-api" "Outbound mail relay (with retries)" "Postfix"
    container ldap "vpn-ldap + ldap-sync" "Route to AD and the IdP, employee directory sync" "OpenVPN + socat"
    container fxr "fx-rates" "Fetches exchange rates" "Container"
    container kotc "kot-import" "Imports attendance" "Container"
    container mb "Metabase + open-webui" "BI, internal AI chat" "Container"
  }
}
ext idp "Samba AD / Authentik" "Employee identity and SSO (separate server, over VPN)"
ext sakura "Sakura mail server" "Sends notifications, receives order mail"
ext ai "External AI provider (optional)" "OpenAI / Anthropic / Gemini"
ext push "Push services" "Web Push"
ext fx "Exchange-rate API" "open.er-api.com"
ext kot "King of Time" "Attendance"
ext tkc "TKC FX4 Cloud" "Accounting"

emp -> cf "HTTPS"
emp -> ngx "HTTPS (LAN)"
op -> cf "HTTPS (shared device)"
ptn -> cf "Portal, document links"
adm -> ngx "Settings, operations"
pi -> ngx "Display"
n8n -> cf "API（Bearer）"
ptn -.-> sakura "Order mail"
cf -> cfd "Tunnel"
cfd -> proxy
ngx -> proxy
cfd -> kiosk
ngx -> kiosk
proxy -> pages
proxy -> routes
proxy -> api
proxy -> docs
proxy -> portal
proxy -> ldap "SSO (OIDC)"
pages -> g_feat
pages -> actions
actions -> g_feat
g_feat -> authz
g_feat -> appr
g_feat -> wf
g_feat -> price
g_feat -> audit
routes -> pdf
routes -> files
routes -> rt
routes -> intake
api -> authz
jobs -> intake
jobs -> notif
jobs -> hook
appr -> notif
authz -> db "SQL"
audit -> db "SQL"
wf -> db "SQL"
price -> db "SQL"
rt -> db "LISTEN/NOTIFY"
kiosk -> db "SQL"
intake -> dir "Scan"
intake -> po "Reading request"
pdf -> gb "PDF rendering"
files -> s3 "Files"
notif -> mr "Mail"
notif -> push "Web Push"
hook -> n8n "Webhook (signal only)"
ship -.-> tkc "Journal CSV (imported by a person)"
po -> oll "Local inference"
po -.-> ai "Optional"
ig -> sakura "IMAP"
ig -> dir "Drops attachments (main only)"
mr -> sakura "SMTP"
ldap -> idp "VPN"
ldap -> db "Employee directory"
fxr -> fx "Daily fetch"
fxr -> db "Rates"
kotc -> kot "Fetch"
kotc -> db "Attendance"
mb -> db "Analytics views (read-only)"
```

## 1. System context

The whole system as a single box, with only its users and its connections to outside services. This is level **1** of the overview above.

### External services

| Service | Used for | How it connects | If it is down |
|---|---|---|---|
| Samba AD / Authentik | Employee identity (AD → employee directory sync) and SSO | Over VPN from `vpn-ldap`. The IdP is on a **separate server** | SSO fails. SSO only completes from the office LAN / VPN — a property of the network, not a bug |
| Cloudflare | Tunnel for the public hostnames (`app.ckk-tool.co.jp` etc.) and DNS (DNS-01 for certificates) | `cloudflared` opens an outbound tunnel; no inbound port is open | Not reachable from outside. On the LAN it still works through `nginx-proxy` |
| Sakura mail server | Sending notification mail (`no-reply@`), receiving order mail (`order-intake@`), and creating mailboxes | Sending: `mailrelay` → Sakura (SMTP auth). Receiving: `intake-gateway` polls IMAP. Mailboxes: admintools drives the control panel | Sending is retried by the relay. Received mail piles up and is imported after recovery |
| External AI provider | The **model** for reading orders / delivery notes and for AI assists (keyword suggestions) | HTTPS from `po-extract`, **only when configured in XI11**. The default is the local ollama | Irrelevant unless configured. If configured, reading fails and a person enters the data |
| Push services | Browser push notifications | nextjs-web sends Web Push (VAPID) | In-app and email notifications still arrive |
| Exchange-rate API | Conversion rates for the currency master (per 100 JPY) | `fx-rates` fetches daily | The previous rates stay (analysis-only conversion; business does not stop) |
| King of Time | Attendance data (the labour dashboards in Metabase) | Fetched by `kot-import` | Dashboards go stale |
| TKC FX4 Cloud | Accounting | **Not connected directly.** A person imports the journal CSV from XC11 | — |
| n8n and other integrations | External automation that uses business data | `/api/v1` (read API) and outbound webhooks (XA11) | Only the external side is delayed. Webhooks are retried |
| GitHub | Source code and the deploy trigger | Coolify builds automatically on push / merge (SSH deploy key) | No new versions ship; the running version stays |

## 2. Containers

What runs on the server (`192.168.50.15`). Level **2** of the overview shows the containers involved in the business flow. The apps, database, file storage and PDF renderer run **once for dev and once for main** (sharing nothing); the diagram draws one set. The exceptions are the GPU `ollama` and the supporting services kept once in the `common` environment.

### 2-1. Business flow

| Container | Role | Environment |
|---|---|---|
| `nextjs-web` | The main app. Every category's screens, Server Actions (writes), `/api/*` (PDF, SSE, intake, external API), notifications, background jobs (intake poller, notification email, closing autorun, webhook delivery), the manuals (`/manual`, `/admin-manual`) and the partner portal (`/portal`) | dev / main |
| `nextjs-kiosk` | Shared devices. QR card + PIN login, step execution, work order scan and work order list. **Owns its own write path** (never calls the main app's internal API). Publishes device presence over WebSocket (watched by KD11 in the main app). Also serves the display boards (`/display`) | dev / main |
| `po-extract` | Document reading (3 stages: OCR → vision → LLM) and the paper-free AI assists `/generate`. Internal only | dev / main |
| `ckk-db` | PostgreSQL 17. Business data, permission views, audit log, document numbering (triggers), full-text search (PGroonga), database-side scheduled jobs (pg_cron) | dev / main |
| `seaweedfs` / `gotenberg` | File storage (S3 API) / PDF rendering (HTML → PDF) | dev / main |
| `ollama` | Local vision / LLM. There is one GPU set, so it is **shared by both environments** (it holds no state) | Shared |
| `intake-gateway` | Polls `order-intake@` over IMAP and drops attachments into the **production** intake folder. Connects to neither the database nor the app | common (one) |
| `mailrelay` / `mail-api` | Outbound mail relay (retries on failure) | common |
| `vpn-ldap` / `ldap-sync` | VPN route to AD and the employee directory sync. Also the route to the IdP (`auth.ckk-tools.loc`) | common |
| `fx-rates` / `kot-import` | Exchange-rate / attendance import | common |
| Metabase / open-webui | BI dashboards (`analytics` views) / internal AI chat (reads business data through metabase-mcp) | common |
| `cloudflared` / `nginx-proxy` | The public entry point (tunnel) / LAN TLS termination. Both route to aliases on the `coolify` network (`web`, `kiosk` …) | common / deployed directly |

### 2-2. Operations (deploy, backup, monitoring)

Deploy, backup and monitoring are drawn separately from the business flow. Open the server box to see the containers inside.

```c4
person adm "System administrator" "Settings, operations, releases"
ext gh "GitHub" "Source code and deploy trigger"
system host "Server docker-mac-pro" "192.168.50.15 — business apps and operations platform" {
  container cool "Coolify" "Build, deploy, rollback" "Container"
  container mig "db-migrate" "Applies migrations" "Container"
  container vid "manual-videos" "Records manual videos" "Container"
  container apps "Business apps" "nextjs-web / nextjs-kiosk / po-extract" "Container"
  store db "ckk-db" "Business database" "PostgreSQL 17"
  store s3 "seaweedfs" "File storage" "S3 API"
  container bk "db-backup" "Incremental base backups, logical dumps, restore" "Container"
  container adt "admintools" "Mailbox management, backup restore" "FastAPI"
  container mon "monitoring" "Logs, metrics, alerts" "Grafana + Loki + Prometheus + Alloy"
  container ptr "Portainer" "Container overview" "Container"
  container wl "Weblate" "UI string translation" "Container"
}

adm -> gh "PR, merge"
gh -> cool "Webhook"
cool -> apps "Build, start"
cool -> mig "Started on shared-db changes"
cool -.-> vid "Started by hand"
mig -> db "migrate deploy + grants"
vid -> apps "Writes videos"
bk -> db "Backup"
bk -> s3 "Backup"
adt -> bk "Restore request"
mon -.-> apps "Collects logs and metrics"
wl -> gh "Translation PR"
adm -> ptr
adm -> mon
adm -> adt
```

- **Coolify does the deploying.** A merge into `dev` ships to the verification environment (`app-dev.ckk-tool.co.jp`); merging the `dev` → `main` promotion PR ships to production (`app.ckk-tool.co.jp`). There is deliberately no path for deploying or applying migrations by hand.
- **Only three things live outside Coolify** — Coolify itself, `nginx-proxy` (it would fight Coolify's Traefik for ports 80/443) and `db-backup` (a recovery tool must not depend on the thing it recovers).
- `manual-videos` never connects to the business database. It starts a throwaway database inside its own container, records, and nextjs-web serves the written videos read-only.

## 3. Components (nextjs-web)

The inside of the main app. Level **3** of the overview (or clicking the nextjs-web box at level 2) shows three layers: **entry points, business features and shared parts**. Business features (screens) only reach the database and outside services through the shared parts.

### Rules the shared parts enforce

| Part | Rule | Main files |
|---|---|---|
| Permissions | Access is decided by folding every row of the `user_permissions` view through `decide()`. Critical operations additionally go through privileged access (request → approval → time-limited) | `packages/authz-core`, `lib/authz.ts`, `lib/privileged-access.ts` |
| Writes | Check permission → validate with zod → save → audit log → revalidate the screen. Only file uploads go through a Route Handler | `lib/server-action.ts` |
| Numbering | Document numbers are assigned by a **database trigger** inside the save (sequential per own company × fiscal year) | `app.assign_document_number`, `lib/doc-number.ts` |
| Approval | The flow for the document type is copied at request time. With no steps configured, it passes straight through | `lib/approval-*.ts` |
| Steps and inventory | Whether a step may run and how stock is posted use **the same files** (twins) as the shared-device app | `lib/workflow-core.ts`, `lib/inventory.ts` |
| Notifications | In-app → an email digest of only the missed ones → push. Realtime streams Postgres LISTEN/NOTIFY as SSE | `lib/notification-*.ts`, `lib/realtime.ts` |
| Integrations | Webhooks send only a **signal** of what changed; the receiver reads the values through the API (keeps the permission check in one place) | `lib/webhook-*.ts`, `lib/api-*.ts` |

## Feature list

The apps per category and the containers behind them. The source of truth for apps is `lib/app-list.ts` (jump to any operation code from the search at the top of the screen).

| Category | Apps (operation code) | Main containers / external services |
|---|---|---|
| General | Pending list GT11, Forms GF11, Internal documents GD11 | nextjs-web, ckk-db |
| Sales | Price estimate SP11, Price list SP21, Quote SQ11, Order acceptance SO11, Order line SO21, Design request WD11 | + gotenberg (PDF), po-extract / intake-gateway (order intake) |
| Purchasing | Purchase request PR11, Material purchase order PO11, Material receipt PO21, Outsource order PS11 | + po-extract (reading quotes and delivery notes) |
| Production | Work order WO11, Pending work orders WO21, Drawing WD21, Work location board WL11 | + nextjs-kiosk (step execution), seaweedfs (drawings) |
| Inventory | Inventory IS11, Stock movement IM11, Stocktaking IC11, Manual stock movement IM12 | nextjs-web, nextjs-kiosk |
| Shipping | Delivery order DO11, Delivery note DN11, Pending shipments DO21 | + gotenberg |
| Billing | Invoice BI11, Billing closing BC11 | + gotenberg, TKC FX4 Cloud (journal CSV) |
| Master data | Partners, products, material types, materials, process steps, inspection templates, approval settings, sites, work locations, storage locations, tax categories, charge items, regrind items, own companies (MB11–OC11) | + fx-rates (currencies) |
| Documents | Manual HM11, Admin manual HM21 | + manual-videos (videos) |
| System | Users, permissions, apps, files, activity log, QR cards, devices, order intake, login history, AI provider, notification email, privileged access, partner portal, external API, accounting export (ZU11–XC11) | + vpn-ldap (AD), mailrelay, external AI, push services |
| Shared devices | Step execution, work order scan, work order list | nextjs-kiosk, ckk-db |
| Analytics | Metabase dashboards, internal AI chat | Metabase, open-webui, kot-import |
