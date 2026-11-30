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

> **These diagrams are a design map.** The source of truth for what is actually running is `coolify/README.md` (the stack map) and the repository itself. When you add or remove a service, update this page too.

## 1. System context

The whole system as a single box, with only its users and its connections to outside services.

```mermaid
flowchart TD
  emp(["Employee<br/>[Person]<br/>Works in the browser"]):::person
  op(["Shop-floor operator<br/>[Person]<br/>Runs steps on a shared device"]):::person
  ptn(["Business partner<br/>[Person]<br/>Sends orders, receives documents"]):::person
  adm(["System administrator<br/>[Person]<br/>Settings, operations, releases"]):::person
  n8n["n8n and other integrations<br/>[External system]<br/>Read the API, receive webhooks"]:::ext
  gh["GitHub<br/>[External system]<br/>Source code and deploy trigger"]:::ext
  cf["Cloudflare<br/>[External system]<br/>Public tunnel, DNS"]:::ext
  ckk["CKK business management system<br/>[Software system]<br/>Sales, purchasing, production, inventory, shipping, billing, master data"]:::system
  idp["Samba AD / Authentik<br/>[External system, separate server]<br/>Employee identity and SSO (over VPN)"]:::ext
  sakura["Sakura mail server<br/>[External system]<br/>Sends notifications, receives order mail"]:::ext
  ai["External AI provider<br/>[External system, optional]<br/>OpenAI-compatible / Anthropic / Gemini"]:::ext
  push["Push services<br/>[External system]<br/>Browser Web Push"]:::ext
  fx["Exchange-rate API<br/>[External system]<br/>open.er-api.com"]:::ext
  kot["King of Time<br/>[External system]<br/>Attendance"]:::ext
  tkc["TKC FX4 Cloud<br/>[External system]<br/>Accounting"]:::ext

  emp -->|"HTTPS"| cf
  op -->|"HTTPS (shared device)"| cf
  ptn -->|"Portal, document links"| cf
  n8n -->|"API (Bearer)"| cf
  cf -->|"Tunnel"| ckk
  adm -->|"Push, merge"| gh
  gh -->|"Webhook triggers build"| ckk
  ckk -->|"LDAP sync, OIDC"| idp
  ckk -->|"Send via SMTP / receive via IMAP"| sakura
  ptn -.->|"Order mail"| sakura
  ckk -->|"Document reading (only when configured)"| ai
  ckk -->|"Notifications"| push
  ckk -->|"Daily rate fetch"| fx
  ckk -->|"Attendance import"| kot
  ckk -.->|"Journal CSV (imported by a person)"| tkc
  ckk -->|"Webhook (signal only)"| n8n

  classDef person fill:#08427b,stroke:#052e56,color:#ffffff
  classDef system fill:#1168bd,stroke:#0b4884,color:#ffffff
  classDef ext fill:#8c8c8c,stroke:#6b6b6b,color:#ffffff
```

### External services

| Service | Used for | How it connects | If it is down |
|---|---|---|---|
| Samba AD / Authentik | Employee identity (AD → employee directory sync) and SSO | Over VPN from `vpn-ldap`. The IdP is on a **separate server** | SSO fails. SSO only completes from the office LAN / VPN — a property of the network, not a bug |
| Cloudflare | Tunnel for the public hostnames (`app.ckk-tool.co.jp` etc.) and DNS (DNS-01 for certificates) | `cloudflared` opens an outbound tunnel; no inbound port is open | Not reachable from outside. On the LAN it still works through `nginx-proxy` |
| Sakura mail server | Sending notification mail (`no-reply@`), receiving order mail (`order-intake@`), and creating mailboxes | Sending: `mailrelay` → Sakura (SMTP auth). Receiving: `intake-gateway` polls IMAP. Mailboxes: admintools drives the control panel | Sending is retried by the relay. Received mail piles up and is imported after recovery |
| External AI provider | The **model** for reading orders / delivery notes and for AI assists (keyword suggestions) | HTTPS from `po-extract`, **only when configured in SY0E**. The default is the local ollama | Irrelevant unless configured. If configured, reading fails and a person enters the data |
| Push services | Browser push notifications | nextjs-web sends Web Push (VAPID) | In-app and email notifications still arrive |
| Exchange-rate API | Conversion rates for the currency master (per 100 JPY) | `fx-rates` fetches daily | The previous rates stay (analysis-only conversion; business does not stop) |
| King of Time | Attendance data (the labour dashboards in Metabase) | Fetched by `kot-import` | Dashboards go stale |
| TKC FX4 Cloud | Accounting | **Not connected directly.** A person imports the journal CSV from SY0J | — |
| n8n and other integrations | External automation that uses business data | `/api/v1` (read API) and outbound webhooks (SY0I) | Only the external side is delayed. Webhooks are retried |
| GitHub | Source code and the deploy trigger | Coolify builds automatically on push / merge (SSH deploy key) | No new versions ship; the running version stays |

## 2. Containers

What runs on the server (`192.168.50.15`), drawn as two diagrams: **business flow** and **operations**. The apps, database, file storage and PDF renderer run **once for dev and once for main** (sharing nothing); the diagrams draw one set. The exceptions are the GPU `ollama` and the supporting services kept once in the `common` environment.

### 2-1. Business flow

```mermaid
flowchart TD
  emp(["Employee<br/>[Person]"]):::person
  op(["Shop-floor operator<br/>[Person]<br/>Shared device (Android wrapper)"]):::person
  ptn(["Business partner<br/>[Person]"]):::person
  pi(["Display board<br/>[Raspberry Pi, browser]"]):::person

  subgraph edge["Entry points"]
    cfd["cloudflared<br/>[Container]<br/>Public tunnel"]:::container
    ngx["nginx-proxy<br/>[Container]<br/>LAN TLS termination"]:::container
  end

  subgraph sys["CKK business management system (one set each for dev / main)"]
    web["nextjs-web<br/>[Next.js 16]<br/>Main app — UI, API, PDF, notifications, jobs"]:::container
    kiosk["nextjs-kiosk<br/>[Next.js + WebSocket]<br/>Shared devices — QR + PIN, step execution"]:::container
    po["po-extract<br/>[FastAPI]<br/>OCR + vision + LLM reading"]:::container
    db[("ckk-db<br/>[PostgreSQL 17 + PGroonga + pg_cron]<br/>Business data, permissions, audit, numbering")]:::container
    s3[("seaweedfs<br/>[S3 API]<br/>PDFs, attachments, drawings, photos")]:::container
    gb["gotenberg<br/>[Container]<br/>HTML → PDF"]:::container
    dir[("Intake folder<br/>[INTAKE_DIR]<br/>Order files")]:::container
  end

  subgraph common["Shared services (common environment)"]
    oll["ollama<br/>[GPU, shared by dev and main]<br/>Local vision / LLM"]:::container
    ig["intake-gateway<br/>[Python]<br/>Receives order mail"]:::container
    mr["mailrelay + mail-api<br/>[Postfix]<br/>Outbound mail relay"]:::container
    ldap["vpn-ldap + ldap-sync<br/>[OpenVPN + socat]<br/>Route to AD and the IdP"]:::container
    fxr["fx-rates<br/>[Container]<br/>Fetches exchange rates"]:::container
    kotc["kot-import<br/>[Container]<br/>Imports attendance"]:::container
    mb["Metabase + open-webui<br/>[Container]<br/>BI, internal AI chat"]:::container
  end

  idp["Samba AD / Authentik"]:::ext
  sakura["Sakura mail server"]:::ext
  ai["External AI provider"]:::ext
  push["Push services"]:::ext
  fx["Exchange-rate API"]:::ext
  kot["King of Time"]:::ext
  n8n["n8n and other integrations"]:::ext

  emp -->|"HTTPS"| cfd
  emp -->|"HTTPS (LAN)"| ngx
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
  web -->|"Files"| s3
  web -->|"PDF rendering"| gb
  web -->|"Reading request"| po
  web -->|"Scan"| dir
  po --> oll
  po -.->|"Optional"| ai
  ig -->|"Drops attachments (main only)"| dir
  ig -->|"IMAP"| sakura
  web -->|"Mail"| mr
  mr -->|"SMTP"| sakura
  web -->|"Web Push"| push
  web -->|"Webhook"| n8n
  web -->|"OIDC"| ldap
  ldap --> idp
  ldap -->|"Employee directory"| db
  fxr --> fx
  fxr -->|"Rates"| db
  kotc --> kot
  kotc -->|"Attendance"| db
  mb -->|"Analytics views (read-only)"| db

  classDef person fill:#08427b,stroke:#052e56,color:#ffffff
  classDef container fill:#438dd5,stroke:#2e6295,color:#ffffff
  classDef ext fill:#8c8c8c,stroke:#6b6b6b,color:#ffffff
```

| Container | Role | Environment |
|---|---|---|
| `nextjs-web` | The main app. Every category's screens, Server Actions (writes), `/api/*` (PDF, SSE, intake, external API), notifications, background jobs (intake poller, notification email, closing autorun, webhook delivery), the manuals (`/manual`, `/admin-manual`) and the partner portal (`/portal`) | dev / main |
| `nextjs-kiosk` | Shared devices. QR card + PIN login, step execution, work order scan and work order list. **Owns its own write path** (never calls the main app's internal API). Publishes device presence over WebSocket (watched by SY09 in the main app). Also serves the display boards (`/display`) | dev / main |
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

```mermaid
flowchart TD
  adm(["System administrator<br/>[Person]"]):::person
  gh["GitHub<br/>[External system]"]:::ext

  subgraph host["Server docker-mac-pro (192.168.50.15)"]
    cool["Coolify<br/>[Container]<br/>Build, deploy, rollback"]:::container
    mig["db-migrate<br/>[Container]<br/>Applies migrations"]:::container
    vid["manual-videos<br/>[Container]<br/>Records manual videos"]:::container
    apps["Business apps<br/>[nextjs-web / nextjs-kiosk / po-extract]"]:::container
    db[("ckk-db<br/>[PostgreSQL 17]")]:::container
    s3[("seaweedfs<br/>[S3 API]")]:::container
    bk["db-backup<br/>[Container group]<br/>Incremental base backups, logical dumps, restore"]:::container
    adt["admintools<br/>[FastAPI]<br/>Mailbox management, backup restore"]:::container
    mon["monitoring<br/>[Grafana + Loki + Prometheus + Alloy]<br/>Logs, metrics, alerts"]:::container
    ptr["Portainer<br/>[Container]<br/>Container overview"]:::container
    wl["Weblate<br/>[Container]<br/>UI string translation"]:::container
  end

  adm -->|"PR, merge"| gh
  gh -->|"Webhook"| cool
  cool -->|"Build, start"| apps
  cool -->|"Started on shared-db changes"| mig
  cool -->|"Started by hand"| vid
  mig -->|"migrate deploy + grants"| db
  vid -->|"Writes videos"| apps
  bk -->|"Backup"| db
  bk -->|"Backup"| s3
  adt -->|"Restore request"| bk
  mon -.->|"Collects logs and metrics"| apps
  wl -->|"Translation PR"| gh
  adm --> ptr
  adm --> mon
  adm --> adt

  classDef person fill:#08427b,stroke:#052e56,color:#ffffff
  classDef container fill:#438dd5,stroke:#2e6295,color:#ffffff
  classDef ext fill:#8c8c8c,stroke:#6b6b6b,color:#ffffff
```

- **Coolify does the deploying.** A merge into `dev` ships to the verification environment (`app-dev.ckk-tool.co.jp`); merging the `dev` → `main` promotion PR ships to production (`app.ckk-tool.co.jp`). There is deliberately no path for deploying or applying migrations by hand.
- **Only three things live outside Coolify** — Coolify itself, `nginx-proxy` (it would fight Coolify's Traefik for ports 80/443) and `db-backup` (a recovery tool must not depend on the thing it recovers).
- `manual-videos` never connects to the business database. It starts a throwaway database inside its own container, records, and nextjs-web serves the written videos read-only.

## 3. Components (nextjs-web)

The inside of the main app in three layers: **entry points, business features and shared parts**. Business features (screens) only reach the database and outside services through the shared parts.

```mermaid
flowchart TD
  user(["Employees, partners, integrations"]):::person

  subgraph webapp["nextjs-web"]
    subgraph entry["Entry points"]
      proxy["proxy.ts<br/>[Middleware]<br/>Login gate"]:::component
      pages["Screens<br/>[Server Components]<br/>Lists, details, forms"]:::component
      actions["Server Actions<br/>[Writes]<br/>Permission → validate → save → audit"]:::component
      routes["Route Handlers<br/>[/api/*]<br/>PDF, SSE, uploads, intake"]:::component
      api["External API<br/>[/api/v1]<br/>Bearer token, read-only"]:::component
      docs["Manuals<br/>[fumadocs]<br/>/manual, /admin-manual"]:::component
      portal["Partner portal<br/>[/portal]<br/>Email verification code, document links"]:::component
    end

    subgraph feat["Business features"]
      sales["Sales<br/>Price estimates, price lists, quotes, order acceptances, order lines, design requests"]:::component
      pur["Purchasing<br/>Purchase requests, material purchase orders, material receipts, outsource orders"]:::component
      prod["Production<br/>Work orders, step workflow, drawings, work locations"]:::component
      inv["Inventory<br/>Inventory, stock movements, stocktaking, WIP"]:::component
      ship["Shipping and billing<br/>Delivery orders, delivery notes, invoices, billing closing, accounting export"]:::component
      mst["Master data, general, system<br/>Partners, products, steps, approval settings / pending list, forms, internal documents / SY screens"]:::component
    end

    subgraph core["Shared parts (lib)"]
      authz["Permissions<br/>authz-core decide() + privileged access"]:::component
      appr["Approval flows<br/>Steps, conditional flows, custom value approval"]:::component
      audit["Audit<br/>audit_logs, login_attempts"]:::component
      wf["Step and inventory rules<br/>workflow-core / inventory (twin with shared devices)"]:::component
      price["Pricing<br/>Price list resolution, price estimate engine, tax"]:::component
      notif["Notifications<br/>In-app, email digest, push"]:::component
      rt["Realtime<br/>LISTEN/NOTIFY → SSE"]:::component
      jobs["Background jobs<br/>setInterval in instrumentation.ts"]:::component
      intake["Intake<br/>Folder scan, reading, matching, learning"]:::component
      pdf["Documents<br/>HTML templates → PDF"]:::component
      files["Files<br/>files table + S3"]:::component
      hook["Webhook delivery<br/>Outbox that tails audit_logs"]:::component
    end
  end

  db[("ckk-db")]:::container
  s3[("seaweedfs")]:::container
  gb["gotenberg"]:::container
  po["po-extract"]:::container
  mr["mailrelay"]:::container
  ext["Push services, n8n"]:::ext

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
| General | Pending list CM01, Forms CM02, Internal documents CM03 | nextjs-web, ckk-db |
| Sales | Price estimate SA01, Price list SA02, Quote SA03, Order acceptance SA04, Order line SA05, Design request SA06 | + gotenberg (PDF), po-extract / intake-gateway (order intake) |
| Purchasing | Purchase request PU01, Material purchase order PU02, Material receipt PU03, Outsource order PU04 | + po-extract (reading quotes and delivery notes) |
| Production | Work order PD02, Pending work orders PD05, Drawing PD06, Work location board PD09 | + nextjs-kiosk (step execution), seaweedfs (drawings) |
| Inventory | Inventory ST01, Stock movement ST04, Stocktaking ST05, Manual stock movement ST06 | nextjs-web, nextjs-kiosk |
| Shipping | Delivery order SH01, Delivery note SH02, Pending shipments SH03 | + gotenberg |
| Billing | Invoice BL01, Billing closing BL02 | + gotenberg, TKC FX4 Cloud (journal CSV) |
| Master data | Partners, products, material types, materials, process steps, inspection templates, approval settings, sites, work locations, storage locations, tax categories, charge items, regrind items, own companies (MS01–MS0I) | + fx-rates (currencies) |
| Documents | Manual DC01, Admin manual DC02 | + manual-videos (videos) |
| System | Users, permissions, apps, files, activity log, QR cards, devices, order intake, login history, AI provider, notification email, privileged access, partner portal, external API, accounting export (SY01–SY0J) | + vpn-ldap (AD), mailrelay, external AI, push services |
| Shared devices | Step execution, work order scan, work order list | nextjs-kiosk, ckk-db |
| Analytics | Metabase dashboards, internal AI chat | Metabase, open-webui, kot-import |
