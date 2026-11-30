---
title: "系统架构（C4 模型）"
description: "按 C4 模型的三层（系统上下文・容器・组件）展示 CKK 业务管理系统的全貌：与外部服务的连接、各容器的职责、nextjs-web 的内部结构以及功能一览。"
---
本页按照 **C4 模型**的思路，分三层说明 CKK 业务管理系统与哪些对象通信、由哪些部分组成。层级越高越概括，越往下越细。

| 层级 | 展示内容 | 回答的问题 |
|---|---|---|
| 1. 系统上下文 | 把整个系统视为一个方框，加上使用者和外部服务 | 谁在使用？与公司外部的哪些服务相连？ |
| 2. 容器 | 服务器上运行的应用、数据库和周边服务 | 运行着什么？谁调用谁？ |
| 3. 组件 | 主应用（nextjs-web）内部的部件 | 各功能在哪里实现？ |

**图的读法** — 颜色表示方框的种类。

| 颜色 | 种类 |
|---|---|
| 藏青 | 人（使用者） |
| 蓝 | 本系统（或其中的容器） |
| 浅蓝 | 容器中的部件（组件） |
| 灰 | 外部系统（公司外部的服务・另一台服务器） |
| 虚线框 | 边界（系统・服务器・应用） |

> **这些图是“设计地图”。** 实际运行内容以 `coolify/README.md`（栈地图）和仓库内容为准。增加或移除服务时，请同时更新本页。

## 1. 系统上下文

把整个系统视为一个方框，只画出使用者以及与外部服务的连接。

```mermaid
flowchart TD
  emp(["员工<br/>[人]<br/>在浏览器中处理业务"]):::person
  op(["现场作业员<br/>[人]<br/>在共用终端上执行工序"]):::person
  ptn(["业务伙伴<br/>[人]<br/>发送订单、接收单据"]):::person
  adm(["系统管理员<br/>[人]<br/>设置・运维・发布"]):::person
  n8n["n8n 等外部对接<br/>[外部系统]<br/>通过 API 读取、接收 Webhook"]:::ext
  gh["GitHub<br/>[外部系统]<br/>源代码与部署的起点"]:::ext
  cf["Cloudflare<br/>[外部系统]<br/>公开隧道・DNS"]:::ext
  ckk["CKK 业务管理系统<br/>[软件系统]<br/>销售・采购・生产・库存・出货・请款・主数据"]:::system
  idp["Samba AD / Authentik<br/>[外部系统・另一台服务器]<br/>员工身份与单点登录（经 VPN）"]:::ext
  sakura["Sakura 邮件服务器<br/>[外部系统]<br/>发送通知・接收订单邮件"]:::ext
  ai["外部 AI 服务商<br/>[外部系统・可选]<br/>OpenAI 兼容 / Anthropic / Gemini"]:::ext
  push["推送服务<br/>[外部系统]<br/>浏览器 Web Push"]:::ext
  fx["汇率 API<br/>[外部系统]<br/>open.er-api.com"]:::ext
  kot["King of Time<br/>[外部系统]<br/>考勤"]:::ext
  tkc["TKC FX4クラウド<br/>[外部系统]<br/>会计"]:::ext

  emp -->|"HTTPS"| cf
  op -->|"HTTPS（共用终端）"| cf
  ptn -->|"门户・单据链接"| cf
  n8n -->|"API（Bearer）"| cf
  cf -->|"隧道"| ckk
  adm -->|"push・合并"| gh
  gh -->|"Webhook 触发构建"| ckk
  ckk -->|"LDAP 同步・OIDC"| idp
  ckk -->|"SMTP 发送 / IMAP 接收"| sakura
  ptn -.->|"订单邮件"| sakura
  ckk -->|"单据识别（仅在设置时）"| ai
  ckk -->|"通知"| push
  ckk -->|"每日获取汇率"| fx
  ckk -->|"导入考勤"| kot
  ckk -.->|"记账凭证 CSV（由人导入）"| tkc
  ckk -->|"Webhook（仅信号）"| n8n

  classDef person fill:#08427b,stroke:#052e56,color:#ffffff
  classDef system fill:#1168bd,stroke:#0b4884,color:#ffffff
  classDef ext fill:#8c8c8c,stroke:#6b6b6b,color:#ffffff
```

### 外部服务

| 服务 | 用途 | 连接方式 | 停止时 |
|---|---|---|---|
| Samba AD / Authentik | 员工身份（AD → 员工名册同步）与单点登录 | 由 `vpn-ldap` 经 VPN 连接。IdP 位于**另一台服务器** | 单点登录失败。单点登录只能在公司 LAN / VPN 内完成（这是网络的性质，不是故障） |
| Cloudflare | 公开域名（`app.ckk-tool.co.jp` 等）的隧道和 DNS（证书的 DNS-01） | `cloudflared` 向外建立隧道，没有开放入站端口 | 公司外部无法访问。LAN 内仍可经 `nginx-proxy` 使用 |
| Sakura 邮件服务器 | 发送通知邮件（`no-reply@`）、接收订单邮件（`order-intake@`）以及创建邮箱 | 发送：`mailrelay` → Sakura（SMTP 认证）。接收：`intake-gateway` 通过 IMAP 轮询。创建：admintools 操作控制面板 | 发送由中继重发。接收的邮件会堆积，恢复后再导入 |
| 外部 AI 服务商 | 订单・送货单识别和 AI 辅助（关键词候选）所用的**模型** | 由 `po-extract` 通过 HTTPS 调用，**仅在 SY0E 中设置时**。默认使用本地 ollama | 未设置则无影响。已设置时识别失败，由人工录入 |
| 推送服务 | 浏览器推送通知 | nextjs-web 通过 Web Push（VAPID）发送 | 应用内通知和邮件通知仍会送达 |
| 汇率 API | 币种主数据的换算汇率（以 100 日元为基准） | `fx-rates` 每日获取 | 沿用上次的汇率（仅用于分析换算，业务不受影响） |
| King of Time | 考勤数据（Metabase 的劳务仪表板） | 由 `kot-import` 获取 | 仪表板数据变旧 |
| TKC FX4クラウド | 会计 | **不直接连接。** 由人导入 SY0J 生成的记账凭证 CSV | — |
| n8n 等外部对接 | 使用业务数据的外部自动化 | `/api/v1`（只读 API）和出站 Webhook（SY0I） | 仅外部处理延迟。Webhook 会重发 |
| GitHub | 源代码与部署的起点 | push / 合并后由 Coolify 自动构建（SSH 部署密钥） | 不会发布新版本，运行中的版本保持不变 |

## 2. 容器

把服务器（`192.168.50.15`）上运行的内容分为**业务流程**和**运维**两张图。应用、数据库、文件和 PDF 生成在 **dev 和 main 中各有一套**（互不共享），图中只画一套。例外是 GPU 的 `ollama` 以及在 `common` 环境中只放一份的周边服务。

### 2-1. 业务流程

```mermaid
flowchart TD
  emp(["员工<br/>[人]"]):::person
  op(["现场作业员<br/>[人]<br/>Android 封装的共用终端"]):::person
  ptn(["业务伙伴<br/>[人]"]):::person
  pi(["管理显示屏<br/>[Raspberry Pi・浏览器]"]):::person

  subgraph edge["入口"]
    cfd["cloudflared<br/>[容器]<br/>公开隧道"]:::container
    ngx["nginx-proxy<br/>[容器]<br/>LAN 的 TLS 终止"]:::container
  end

  subgraph sys["CKK 业务管理系统（dev / main 各一套）"]
    web["nextjs-web<br/>[Next.js 16]<br/>主应用 — 画面・API・PDF・通知・作业"]:::container
    kiosk["nextjs-kiosk<br/>[Next.js + WebSocket]<br/>共用终端 — 二维码 + PIN・工序执行"]:::container
    po["po-extract<br/>[FastAPI]<br/>OCR + 视觉 + LLM 识别"]:::container
    db[("ckk-db<br/>[PostgreSQL 17 + PGroonga + pg_cron]<br/>业务数据・权限・审计・编号")]:::container
    s3[("seaweedfs<br/>[S3 API]<br/>PDF・附件・图纸・照片")]:::container
    gb["gotenberg<br/>[容器]<br/>HTML → PDF"]:::container
    dir[("导入文件夹<br/>[INTAKE_DIR]<br/>订单文件")]:::container
  end

  subgraph common["共享的周边服务（common 环境）"]
    oll["ollama<br/>[GPU・dev 与 main 共享]<br/>本地视觉 / LLM"]:::container
    ig["intake-gateway<br/>[Python]<br/>接收订单邮件"]:::container
    mr["mailrelay + mail-api<br/>[Postfix]<br/>发送邮件中继"]:::container
    ldap["vpn-ldap + ldap-sync<br/>[OpenVPN + socat]<br/>通往 AD・IdP 的线路"]:::container
    fxr["fx-rates<br/>[容器]<br/>获取汇率"]:::container
    kotc["kot-import<br/>[容器]<br/>导入考勤"]:::container
    mb["Metabase + open-webui<br/>[容器]<br/>BI・内部 AI 聊天"]:::container
  end

  idp["Samba AD / Authentik"]:::ext
  sakura["Sakura 邮件服务器"]:::ext
  ai["外部 AI 服务商"]:::ext
  push["推送服务"]:::ext
  fx["汇率 API"]:::ext
  kot["King of Time"]:::ext
  n8n["n8n 等外部对接"]:::ext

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
  web -->|"文件"| s3
  web -->|"生成 PDF"| gb
  web -->|"识别请求"| po
  web -->|"扫描"| dir
  po --> oll
  po -.->|"可选"| ai
  ig -->|"放入附件（仅 main）"| dir
  ig -->|"IMAP"| sakura
  web -->|"邮件"| mr
  mr -->|"SMTP"| sakura
  web -->|"Web Push"| push
  web -->|"Webhook"| n8n
  web -->|"OIDC"| ldap
  ldap --> idp
  ldap -->|"员工名册"| db
  fxr --> fx
  fxr -->|"汇率"| db
  kotc --> kot
  kotc -->|"考勤"| db
  mb -->|"分析视图（只读）"| db

  classDef person fill:#08427b,stroke:#052e56,color:#ffffff
  classDef container fill:#438dd5,stroke:#2e6295,color:#ffffff
  classDef ext fill:#8c8c8c,stroke:#6b6b6b,color:#ffffff
```

| 容器 | 职责 | 环境 |
|---|---|---|
| `nextjs-web` | 主应用。所有类别的画面、Server Action（写入）、`/api/*`（PDF・SSE・导入・外部 API）、通知、定时处理（导入轮询・通知邮件・结算自动运行・Webhook 发送）、手册（`/manual`・`/admin-manual`）、客户门户（`/portal`） | dev / main |
| `nextjs-kiosk` | 共用终端。二维码卡 + PIN 登录、工序执行・工单扫描・工单列表。**自己持有写入路径**（不调用主应用的内部 API）。通过 WebSocket 发布终端在线状态（由主应用的 SY09 查看）。管理显示屏（`/display`）也由这里提供 | dev / main |
| `po-extract` | 单据识别（三阶段：OCR → 视觉 → LLM）以及无纸化 AI 辅助 `/generate`。仅内部 | dev / main |
| `ckk-db` | PostgreSQL 17。业务数据・权限视图・审计日志・单据编号（触发器）・全文检索（PGroonga）・数据库端定时处理（pg_cron） | dev / main |
| `seaweedfs` / `gotenberg` | 文件存储（S3 API）/ PDF 生成（HTML → PDF） | dev / main |
| `ollama` | 本地视觉 / LLM。GPU 只有一套，因此**两个环境共享**（不保存状态） | 共享 |
| `intake-gateway` | 通过 IMAP 轮询 `order-intake@`，把附件放入**正式环境**的导入文件夹。既不连接数据库也不连接应用 | common（一个） |
| `mailrelay` / `mail-api` | 发送邮件中继（失败时重发） | common |
| `vpn-ldap` / `ldap-sync` | 通往 AD 的 VPN 线路与员工名册同步。通往 IdP（`auth.ckk-tools.loc`）的线路也在这里 | common |
| `fx-rates` / `kot-import` | 导入汇率 / 考勤 | common |
| Metabase / open-webui | BI 仪表板（`analytics` 视图）/ 内部 AI 聊天（经 metabase-mcp 读取业务数据） | common |
| `cloudflared` / `nginx-proxy` | 公司外部的入口（隧道）/ LAN 的 TLS 终止。都指向 `coolify` 网络上的别名（`web` / `kiosk` …） | common / 直接部署 |

### 2-2. 运维（部署・备份・监控）

```mermaid
flowchart TD
  adm(["系统管理员<br/>[人]"]):::person
  gh["GitHub<br/>[外部系统]"]:::ext

  subgraph host["服务器 docker-mac-pro（192.168.50.15）"]
    cool["Coolify<br/>[容器]<br/>构建・部署・回滚"]:::container
    mig["db-migrate<br/>[容器]<br/>应用迁移"]:::container
    vid["manual-videos<br/>[容器]<br/>录制手册视频"]:::container
    apps["业务应用<br/>[nextjs-web / nextjs-kiosk / po-extract]"]:::container
    db[("ckk-db<br/>[PostgreSQL 17]")]:::container
    s3[("seaweedfs<br/>[S3 API]")]:::container
    bk["db-backup<br/>[容器组]<br/>增量基础备份・逻辑转储・恢复"]:::container
    adt["admintools<br/>[FastAPI]<br/>邮箱管理・备份恢复"]:::container
    mon["monitoring<br/>[Grafana + Loki + Prometheus + Alloy]<br/>日志・指标・告警"]:::container
    ptr["Portainer<br/>[容器]<br/>查看容器"]:::container
    wl["Weblate<br/>[容器]<br/>界面文字翻译"]:::container
  end

  adm -->|"PR・合并"| gh
  gh -->|"Webhook"| cool
  cool -->|"构建・启动"| apps
  cool -->|"shared-db 变更时启动"| mig
  cool -->|"手动启动"| vid
  mig -->|"migrate deploy + grants"| db
  vid -->|"写入视频"| apps
  bk -->|"备份"| db
  bk -->|"备份"| s3
  adt -->|"恢复指令"| bk
  mon -.->|"收集日志・指标"| apps
  wl -->|"翻译 PR"| gh
  adm --> ptr
  adm --> mon
  adm --> adt

  classDef person fill:#08427b,stroke:#052e56,color:#ffffff
  classDef container fill:#438dd5,stroke:#2e6295,color:#ffffff
  classDef ext fill:#8c8c8c,stroke:#6b6b6b,color:#ffffff
```

- **部署由 Coolify 完成。** 合并到 `dev` 后发布到验证环境（`app-dev.ckk-tool.co.jp`），合并 `dev` → `main` 的晋级 PR 后发布到正式环境（`app.ckk-tool.co.jp`）。刻意不提供手动部署或手动应用迁移的途径。
- **放在 Coolify 之外的只有 3 个** — Coolify 本身、`nginx-proxy`（会与 Coolify 的 Traefik 争夺 80/443 端口）、`db-backup`（恢复手段不能依赖要恢复的对象）。
- `manual-videos` 不连接业务数据库。它在自己的容器中启动一次性数据库进行录制，写出的视频由 nextjs-web 以只读方式提供。

## 3. 组件（nextjs-web）

把主应用内部分为**入口・业务功能・公共部件**三层。业务功能（画面）只通过公共部件访问数据库和外部服务。

```mermaid
flowchart TD
  user(["员工・业务伙伴・外部对接"]):::person

  subgraph webapp["nextjs-web"]
    subgraph entry["入口"]
      proxy["proxy.ts<br/>[中间件]<br/>登录关卡"]:::component
      pages["画面<br/>[Server Component]<br/>列表・详情・表单"]:::component
      actions["Server Action<br/>[写入]<br/>权限 → 校验 → 保存 → 审计"]:::component
      routes["Route Handler<br/>[/api/*]<br/>PDF・SSE・上传・导入"]:::component
      api["外部 API<br/>[/api/v1]<br/>Bearer 令牌・只读"]:::component
      docs["手册<br/>[fumadocs]<br/>/manual・/admin-manual"]:::component
      portal["客户门户<br/>[/portal]<br/>邮件验证码・单据链接"]:::component
    end

    subgraph feat["业务功能"]
      sales["销售<br/>价格试算・价格表・报价单・订单确认书・订单明细・设计委托"]:::component
      pur["采购<br/>采购申请・材料采购单・材料到货・外协委托单"]:::component
      prod["生产<br/>工单・工序流程・图纸・作业场所"]:::component
      inv["库存<br/>库存管理・出入库单・盘点・在制品"]:::component
      ship["出货・请款<br/>出货单・送货单・请款单・结算处理・会计对接"]:::component
      mst["主数据・通用・系统<br/>业务伙伴・产品・工序・审批设置 / 未处理列表・表单・内部文档 / SY 各画面"]:::component
    end

    subgraph core["公共部件（lib）"]
      authz["权限<br/>authz-core decide() + 特权访问"]:::component
      appr["审批流程<br/>级・条件流程・自定义值追加审批"]:::component
      audit["审计<br/>audit_logs・login_attempts"]:::component
      wf["工序・库存规则<br/>workflow-core / inventory（与共用终端 twin）"]:::component
      price["价格<br/>价格表解析・价格试算引擎・税"]:::component
      notif["通知<br/>应用内・邮件合并发送・推送"]:::component
      rt["实时<br/>LISTEN/NOTIFY → SSE"]:::component
      jobs["定时处理<br/>instrumentation.ts 的 setInterval"]:::component
      intake["导入<br/>文件夹扫描・识别・匹配・学习"]:::component
      pdf["单据<br/>HTML 模板 → PDF"]:::component
      files["文件<br/>files 表 + S3"]:::component
      hook["Webhook 发送<br/>追踪 audit_logs 的发件箱"]:::component
    end
  end

  db[("ckk-db")]:::container
  s3[("seaweedfs")]:::container
  gb["gotenberg"]:::container
  po["po-extract"]:::container
  mr["mailrelay"]:::container
  ext["推送服务・n8n"]:::ext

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

### 公共部件遵守的约定

| 部件 | 约定 | 主要文件 |
|---|---|---|
| 权限 | 判定时用 `decide()` 汇总 `user_permissions` 视图的所有行。重要操作还要经过特权访问（申请 → 批准 → 限时） | `packages/authz-core`・`lib/authz.ts`・`lib/privileged-access.ts` |
| 写入 | 按 确认权限 → zod 校验 → 保存 → 审计日志 → 重新验证画面 的顺序。只有文件上传走 Route Handler | `lib/server-action.ts` |
| 编号 | 单据编号由**数据库触发器**在保存过程中分配（按本公司法人 × 会计年度连续编号） | `app.assign_document_number`・`lib/doc-number.ts` |
| 审批 | 申请时复制该单据类别的流程。没有设置级时直接通过 | `lib/approval-*.ts` |
| 工序・库存 | 工序能否执行和库存记账，使用与共用终端**相同的文件**（twin） | `lib/workflow-core.ts`・`lib/inventory.ts` |
| 通知 | 应用内 → 仅把漏看的通知合并成邮件 → 推送。实时通知把 Postgres 的 LISTEN/NOTIFY 以 SSE 推送 | `lib/notification-*.ts`・`lib/realtime.ts` |
| 外部对接 | Webhook 只发送“发生了什么变化”的**信号**，具体值由对方通过 API 读取（权限判定保持在一处） | `lib/webhook-*.ts`・`lib/api-*.ts` |

## 功能一览

各类别的应用及其依赖的容器。应用以 `lib/app-list.ts` 为准（可从画面上方的搜索框按操作代码跳转）。

| 类别 | 应用（操作代码） | 主要使用的容器・外部服务 |
|---|---|---|
| 通用 | 未处理列表 CM01・表单 CM02・内部文档 CM03 | nextjs-web・ckk-db |
| 销售 | 价格试算 SA01・价格表 SA02・报价单 SA03・订单确认书 SA04・订单明细 SA05・设计委托单 SA06 | + gotenberg（PDF）・po-extract / intake-gateway（订单导入） |
| 采购 | 采购申请 PU01・材料采购单 PU02・材料到货 PU03・外协委托单 PU04 | + po-extract（识别报价单・送货单） |
| 生产 | 工单 PD02・未处理工单 PD05・图纸 PD06・作业场所一览 PD09 | + nextjs-kiosk（工序执行）・seaweedfs（图纸） |
| 库存 | 库存管理 ST01・出入库单 ST04・盘点 ST05・手动出入库 ST06 | nextjs-web・nextjs-kiosk |
| 出货 | 出货单 SH01・送货单 SH02・未处理出货 SH03 | + gotenberg |
| 请款 | 请款单 BL01・结算处理 BL02 | + gotenberg・TKC FX4クラウド（记账凭证 CSV） |
| 主数据 | 业务伙伴・产品・材料类别・材料・工序・检查表・审批设置・据点・作业场所・存放位置・税种・费用项目・再研磨服务・本公司法人（MS01〜MS0I） | + fx-rates（币种） |
| 文档 | 操作手册 DC01・管理手册 DC02 | + manual-videos（视频） |
| 系统 | 用户・权限・应用・文件・操作历史・二维码卡・终端・订单导入・登录历史・AI 服务商・通知邮件・特权访问・客户门户・外部 API・会计对接（SY01〜SY0J） | + vpn-ldap（AD）・mailrelay・外部 AI・推送服务 |
| 共用终端 | 工序执行・工单扫描・工单列表 | nextjs-kiosk・ckk-db |
| 分析 | Metabase 仪表板・内部 AI 聊天 | Metabase・open-webui・kot-import |
