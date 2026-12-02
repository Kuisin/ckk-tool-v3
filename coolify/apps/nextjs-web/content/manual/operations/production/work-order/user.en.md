---
title: "Work Order — User Manual"
description: "An app for making the document that decides which product to make, how many, and in what order at the factory, and for recording everything from approval to the end of the work."
screenshots: [work-order-list-01, work-order-new-01, work-order-wip-candidates-01, work-order-detail-01, work-order-approval-01, work-order-steps-01, work-order-step-quantity-01, work-order-step-records-01, work-order-step-due-date-01, work-order-abort-01]
---
This app is for making the document (**指示書**, work order) that decides which product to make, how many, and in what order at the factory, and for recording everything from approval to the end of the work. The operation code is `WO11`.

> ⚠️ For now this app works **only in the test environment**. The screens and the steps may change before it can be used for real work.

> This app belongs to … [Production flow](/manual/en/process/production)

## What you can do with this app

- You can make instructions for the factory, based on a customer's order (the order line).
- You can send the work order you made to your manager and get **承認** (approval).
- For each piece of work (each step), you can record that it **started, finished, and how many pieces were made**.
- When defects come up, you can record how many and why.
- When all the work is done, the finished products **go into stock automatically**.

## Words used on this page

- **注文明細** (order line) … an internal document that splits a customer's order by product and by quantity. You choose one of these to make a work order.
- **割当** (allocation) … the link that says which order lines this work order makes pieces for, and how many. You may split one order line across several work orders (splitting), or combine several order lines of the same product into one work order (a combined lot).
- **工程** (step) … one stage of the work, such as cutting, step machining, or inspection.
- **工程リスト** (step list) … the order of steps, registered in advance. There are two: the **prep step list** (issue / handoff and material prep, one list shared by every product) and the **manufacturing step list** (machining onward, per product × customer). A work order combines both to build its step sequence.
- **ロット番号** (lot number) … a serial number such as `#9001` given to a batch of products you made. It is assigned automatically when a work order is created, and is used to trace the lot through stock and shipping.
- **印字番号** (marking number) … a serial number laser-marked on each piece (for example `A200000-001`). It is a different number from the lot number and belongs to the order line ([Check the marking number](#marking-number)).
- **予定納期 / 工程納期** (planned delivery / step due date) … the planned delivery is the delivery date to the customer (the order line's delivery date); the step due date is an internal deadline set **per step** ([Set a step due date](#step-due-date)).
- **受入数 / 良品数** (received quantity / good quantity) … the received quantity is how many pieces came into that step; the good quantity is how many pieces are fine to pass on.
- **承認グループ** (approval group) … the list of people who are allowed to approve. Only people on this list can approve.

## Before you start

- You need a **order line** first. Order lines are made from the import screen of [order acceptance](/manual/en/operations/sales/order-acceptance/user), and you can check them on the order line screen (operation code `SO21`).
- When you run 「**在庫照合**」 (Check stock) on the order line screen, the stock you already have is set aside for that order. You make the missing amount with this app.
- People who approve must be registered in an [approval group](/manual/en/operations/configuration/approval-setting/user) in advance.

## How to read the screen

When you open the app, you see a list of the work orders made so far.

![Work order list](../../../assets/screenshots/work-order-list-01.en.png)

- **指示書番号** (work order number) … a number such as `WOR-2026-00001`, in the same format as other documents (quotes, order acceptances, …), counted from 1 per issuing company and per fiscal year (see [Document number rules](/manual/en/start#doc-number)). The lot number (a serial number such as `#9001`) is assigned separately and shown on the detail screen. People who handle documents of two or more [own companies](/manual/en/operations/organization/own-company/user) see a small badge with the issuing company's code (for example `TSP`) next to the number ([Issuing company badge](/manual/en/operations/organization/own-company/user#company-badge)).
- **注文明細番号** (order line number) … the number of the order line the work order was made from. A work order not linked to an order line shows 「**在庫向け**」 (for stock).
- **製品** (product) … the product to be made.
- **種別** (type) … 「**在庫分**」 (from stock — using stock you already have), 「**製造分**」 (to make — making new pieces) or 「**再研磨**」 (regrind — regrinding tools received from the customer).
- **予定数量** (planned quantity) … how many pieces you plan to make.
- **承認状態** (approval status) … a coloured badge shows 「承認依頼中」 (pending approval), 「承認済」 (approved) or 「差し戻し」 (sent back). Which step it is currently on is shown on the card on the detail screen.
- **状態** (status) … one of 「下書き」 (draft), 「承認依頼中」 (pending approval), 「承認済」 (approved), 「進行中」 (in progress), 「完了」 (finished), or 「キャンセル」 (cancelled). A closed-out work order also carries a 「**打ち切り**」 (closed out) mark (see "Stopping partway (close-out)" below).
- **更新日** (updated) … the date it was last changed.
- Type a work order number, an order line number, or a product name into the search box at the top to find one (the issuing company's code also works). You can also narrow it down with 「**種別**」 (type) and 「**状態**」 (status).
- Click a row to open the detail screen for that work order.

The status moves as follows.

```mermaid
flowchart TD
  draft("下書き<br/>Draft"):::gray -->|"Request approval"| req("承認依頼中<br/>Pending approval"):::yellow
  req -->|"Approved at every step"| appr("承認済<br/>Approved"):::blue
  appr -->|"First step started"| prog("進行中<br/>In progress"):::violet
  prog -->|"All steps completed (automatic)"| done("完了<br/>Completed"):::green
  req -.->|"Send back"| draft
  draft -.->|"Cancel document"| can("キャンセル<br/>Cancelled"):::red
  req -.->|"Cancel document"| can
  appr -.->|"Cancel document (no step started)"| can
  draft -.->|"Approval request (approval switched off)"| appr
  prog -.->|"Close out"| can
```

## Creating a work order

1. Press 「**新規作成**」 (New) at the top right of the list screen. You can also open it from the order line screen, in which case the order line is already chosen.
2. In 「**注文明細の割当**」 (order line allocations), choose the order line to base it on. You can search by order line number, product, or customer. Once you choose it, the customer name, the product, the ordered quantity, and the **remaining allocatable quantity** (the ordered quantity minus what other work orders already cover) appear below.
3. In 「**割当数量**」 (allocation quantity), enter how many pieces this work order makes for that order line. The remaining quantity is filled in automatically, so change it only when you make just a part (splitting).
4. To make other order lines of the same product at the same time (a combined lot), press 「**明細を追加（統合ロット）**」 (add order line — combined lot) and add rows. Order lines for different products cannot go on the same work order.
5. In 「**種別**」 (type), choose 「在庫分」 (from stock) or 「製造分」 (to make). **When the order line already decides the type you cannot choose** — the decided type is shown with the reason why (「**再研磨**」 (regrind) for an order line whose order type is regrind — see "[Regrind work orders](#regrind-work-orders)"; 「製造分」 (to make) for a work order with no order line). To change it, edit the order type on the order acceptance line. A from-stock work order can have only one order line. **A from-stock work order does not use a step list — its steps are picked directly**. It always starts with 「製品出し（在庫）」 (product issue from stock); which other steps can be picked is decided by 「使える指示書種別」 (work order types) in the [process step master](/manual/en/operations/masters/process-step/user#how-to-choose-the-work-order-types) (to begin with, only 「出荷前検査」 (pre-ship inspection)). So steps 11–13 below (the prep step list, the manufacturing step list, and the place/lot settings) apply to made-to-order work orders only.
6. Enter how many pieces to make in 「**予定数量**」 (planned quantity). The total of the allocations is filled in automatically and you cannot enter less than that. Adding extra as spares for defects is up to you.
7. If you chose 「製造分」 (to make), choose the 「**使用素材**」 (material to use). **If a material matches the product's assumed material type (type × diameter), it is already filled in.** The field shows 「製品の想定材種: …」 (assumed material type) underneath, so if that is right you need not touch it.
8. If you already know where the finished products will be kept, choose the 「**保管場所**」 (storage location). It can stay empty.
9. To allow this lot to ship even when the finished quantity does not exactly match the ordered quantity, tick 「**不足 / 超過分も納品してよい**」 (allow shipping short or over). **How far short or over is allowed, and whether it needs approval, is decided by the business partner master** — this checkbox only decides whether this work order permits that kind of shipment. Both have to allow it before a short/over delivery goes through.
10. 「**検査表**」 (inspection sheets) are **auto-assigned per inspection step** — the sheets that name a step as their related step are chosen automatically. You cannot pick them here; to change or add one, use the inspection-sheet popup on the step execution screen after approval.
11. Choose the 「**準備工程リスト**」 (prep step list). See the next section (made-to-order only). It is the order of issue/handoff and material prep steps, shared by every product. If only one is registered, it is chosen automatically.
12. Choose the 「**製造工程リスト**」 (manufacturing step list). See the next section (machining onward).
13. For steps that can be done either in-house or outside, choose 「**社内**」 (in-house) or 「**外注**」 (outsourced) — then choose the site for in-house, or the partner company for outsourced. For each step you can also change 「**ロット入力**」 (lot input — default / lot required / lot optional / no lot) and 「**作業時間**」 (work hours — a rough estimate of the time it takes). A step set to "lot required" cannot be started on the floor without entering a lot or slip code. **Prep steps cannot be edited on this screen** — the latest version of the chosen prep step list is used as it is; to change the order, create a new version on the prep step list in the process step master.
14. In 「**作業計画（担当者）**」 (work plans — assignees), you can enter a person in charge, planned date, and (for steps that require it) a work location. **The assignee is optional unless the process step master marks it required for that step** — it can stay empty and be decided later on the floor. Steps whose master requires a time too show a note that it must be added after creating the work order, in that step's plan panel.
15. Press 「**保存**」 (Save).

![New work order form](../../../assets/screenshots/work-order-new-01.png)

When you save, a 「**下書き**」 (draft) work order is created and its detail screen opens.

> 💡 You can also make only part of an order line first (splitting). The remaining pieces stay listed under 「未手配」 (not yet arranged) on the 未処理指示書 (pending work orders) screen (operation code `WO21`), so you can make them later with another work order.

If there is not enough material, you see a note such as 「**素材在庫が 30 不足しています**」 (material stock is short by 30). This is only a warning, so you can still save. If nothing is due to arrive, you see 「**入荷予定がありません。素材発注を検討してください**」 (nothing is due to arrive — please consider ordering material).

### About the step list

The order of the steps is registered as a 「工程リスト」 (step list). **Made-to-order work orders only** — a from-stock work order does not use one; its steps are picked directly. There are two step lists — the **prep step list** (shared) and the **manufacturing step list** (product × customer) — and a work order combines both into one step sequence.

#### Prep step list (shared)

The order of issue/handoff and material prep steps (cutting, centerless, length adjust, chamfer, and so on). **It is not tied to a product or a customer — one shared list for every product.**

- **You cannot choose a version per work order.** The **latest version** of the list you chose is always used. The work order screen shows 「最新 v◯（日時）を使います」 (using the latest v◯, dated …), followed by a link to the prep step list in the process step master.
- To change the order, do it on the **prep step list in the process step master** (open from [Process step master](/manual/en/operations/masters/process-step/user#manage-the-prep-step-list)), not on the work order — the version history is kept there only.
- If at least one prep step list is registered, a made-to-order work order must choose one (and if there is only one, it is chosen automatically).

#### Manufacturing step list (product × customer)

The steps from machining onward. As before, it is registered per product × customer (business partner).

- Besides 「**汎用**」 (generic) lists usable for any customer, you can also make lists **dedicated to a specific customer**. When you choose a order line, the list is chosen automatically in this order: the list dedicated to that customer → the generic list → the first one in the list. A list dedicated to a different customer is never chosen automatically (you can still pick one by hand).
- When dedicated lists are mixed in, the choices are labelled so you can tell them apart, such as 「リスト名（お客様名）」 (list name — customer name) and 「リスト名（汎用）」 (list name — generic).
- If you choose a different 「**バージョン**」 (version), you can use an earlier order of steps.
- If the product has no manufacturing step list yet, you see 「**この製品の工程リストは未登録です（下で新規作成）**」 (this product has no step list yet — create one below). Enter a 「**新しい工程リスト名**」 (new step list name), such as "standard steps", and saving registers it as a new list. When creating one, you can choose in 「**対象顧客**」 (target customer) between "dedicated to ◯◯" and 「**汎用（全顧客）**」 (generic — all customers). A dedicated list is chosen first on work orders for the same customer × product.
- If you add or remove steps, you see a note saying the list will be saved as a new version. The contents of work orders you used before do not change.

You pick steps from a checklist. **Only manufacturing steps can be picked here** — the prep steps are already decided by the prep step list you chose above, and are shown in the list as read-only badges. The layout and rules are:

- A step whose prerequisite has not been picked yet is disabled (grayed out) with a hint such as 「**要: 全長合わせ**」 (requires: length adjust). The other way around, inspections and approvals a step needs are added automatically when you pick it.
- The bottom section 「**出荷前検査（任意）**」 (pre-ship inspection — optional) can be added or left out; when added it always runs last. **Shipping itself is not a step — it is managed by the [delivery order](/manual/en/operations/shipping/delivery-order/user).**
- If the combination has a problem, a red note appears and you cannot save (「**工程構成にエラーがあります**」 — there is an error in the step setup). Please fix the steps until the red note is gone.

After saving, the work order detail screen shows 「**準備工程リスト**」 (prep step list) and 「**工程ルート**」 (step route, the manufacturing step list), each with the name and version used, for example "standard steps v1". If a newer version than the one used has been registered, a 「**最新 v◯ あり**」 (newer v◯ available) badge appears, so you can tell it is not reflected in this work order. You can open the prep step list in the process step master, or the product's manufacturing step list, from there.

#### Starting from WIP in stock (Usable WIP)

Once the product and step lists are set, **Usable WIP** appears below them. It lists the parts that were processed part-way and put into stock (WIP) that **can be continued into this product**. Parts started for a different product also appear here when the material type, size and processing progress match.

![「使える仕掛品」 (usable WIP) on the work order create screen](../../../assets/screenshots/work-order-wip-candidates-01.png)

Candidates are split into three groups.

| Group | What kind of WIP |
|---|---|
| **Exact** | Same diameter and length |
| **Longer** | Same diameter but longer (cut to length) |
| **Larger diameter** | Larger diameter (ground down; the length is sufficient) |

Each row shows the **processing state** (the steps already completed), **finished size**, **target product** (what it was originally being made into), **lot**, **available** quantity and **skipped steps**.

To use one, tick the checkbox on the left of the row and enter the **Issue quantity (pcs)**.

- Once selected, the steps that WIP has already been through are **not performed in this work order**. They stay in the step list in grey marked **Done in WIP**, and the work order starts from “Semi-finished issue (stock)”.
- Only the **already-completed steps** are skipped. When you select longer or larger-diameter WIP, check that the steps that bring it to size (cutting, grinding) remain. To redo a completed step (for example, re-cutting a longer blank), choose it under **Steps to perform again**.
- **WIP in different processing states cannot be mixed in one work order.** You can select several items in the same processing state.
- A work order that starts from WIP **does not use a material** (the field disappears and no material is reserved).
- The selected WIP is **reserved on approval** and can no longer be used by other work orders. It is deducted from stock **when all steps are completed**. If another work order used it before approval, “The WIP selected for issue is no longer sufficient” appears — edit the work order and select again.

Click **Show WIP whose processing state does not match** below the list to also see WIP whose size is usable but whose completed steps do not fit this product's steps. Using it **requires a reason** after checking the actual parts, and the reason is recorded in the activity log.

After saving, the work order detail screen shows **Start state**: the processing state of the WIP to issue, the skipped steps, and the WIP to issue with its reservation status.

#### Regrind step list (shared)

The one list used only by regrind work orders. It starts with 「製品受入（再研磨）」 (tool receipt) and lines up grinding steps (OD, flute, tip, radius, chamfer, cut-off) and, if needed, coating, inspection and pre-ship inspection. Like the prep step list it is tied to neither product nor customer, and **the latest version is always used**. See "[Regrind work orders](#regrind-work-orders)".

## Regrind work orders

A regrind work order is for tools the customer has used (our own or another maker's) that are received to be reground. Nothing is manufactured, so it differs from a made-to-order work order in a few ways.

- **It starts from an order acceptance.** Make it from an order line whose order type is 「**再研磨**」 (regrind); **The order line's order type decides it, so the work order comes out as regrind no matter which screen you start from** — [pending work orders](/manual/en/operations/production/pending-work-order/user), the order line's "create a work order" button, or "new" on the work order list with the line picked there. A regrind order line points at two items: **what is sold is the regrinding service**, and **what becomes the work order's product is the tool to regrind**. The service is registered as a [regrind item](/manual/en/operations/masters/regrind-item/user), and the tool in the [product master](/manual/en/operations/masters/product/user) (as an 「**他社製品**」 (external product) when another maker made it).
- **Exactly one order line**, and the planned quantity equals the allocation. The number of tools that actually arrived is recorded on the first step, 「製品受入（再研磨）」 (tool receipt) — it may differ from the plan.
- **Put the number of the box the tools arrived in into the receipt step's 「ロット/伝票コード」 (lot / slip code) field.** There is no dedicated "box number" field. When filled in, it is kept on the [stock movement](/manual/en/operations/inventory/inventory-movements/user) as 「箱番号 ◯◯」 (box number), so you can trace later which box a batch came in (optional).
- **No material and no storage location.** The steps come from the "[regrind step list](#field-regrind-route)". Which steps a regrind work order may carry is decided by 「使える指示書種別」 (work order types) in the [process step master](/manual/en/operations/masters/process-step/user#how-to-choose-the-work-order-types) (to begin with, material prep and machining steps are not included).
- **Completing the tool receipt step books the received quantity as the customer's stock** (「預り品」). It is counted separately from our own stock and can be viewed on the [stock overview](/manual/en/operations/inventory/stock-overview/user) with the owner filter. Tools that cannot be reground go into the 「廃棄」 bucket with the reason 「**返却（再研磨不可）**」 (returned as-is — register it under [defect types](/manual/en/operations/masters/defect-type/user)); they do not flow to later steps and are not counted as finished.
- **When every tool comes back as 「返却（再研磨不可）」, the remaining steps are cancelled automatically and the work order closes there and then.** Nothing is left to regrind, so later steps would only ever receive zero. The cancelled steps keep the reason "Auto-cancelled: everything was returned as-is", so it is clear later why those steps were skipped. A partial return (say 2 of 10 received) does not trigger this — the other 8 flow on through the later steps as usual.
- **Completion does not add to our own stock.** The detail screen shows the three regrind quantities: received / returned / finished. The reground pieces are returned to the customer with a [delivery order](/manual/en/operations/shipping/delivery-order/user) (dispatch). The unit price comes from the [regrind item](/manual/en/operations/masters/regrind-item/user) the order line points at — its **standard price**, or the customer's price list when there is one.
- Sending the tools to a coater is recorded as customer-owned stock moving to the subcontractor (never into our own stock).

## Getting approval

Work cannot start on a work order until it is approved. **How many approval stages it goes through** is decided in the [approval settings](/manual/en/operations/configuration/approval-setting/user), and the number of stages can differ depending on what is in the document. The card on the screen shows which stage it is currently on.

> ⚠️ **Work plans must be complete before you can request approval.** Every in-house step needs at least one work plan with a planned date plus whatever that step requires (assignee, work location, and so on — see "Work plans and work actuals" below). If they are not complete, the 「**承認依頼**」 button is disabled and you see a note such as 「**作業計画が揃っていません: ◯◯（作業場所 なし）**」 (work plans are incomplete: ◯◯ (missing work location)) listing which steps are missing what. Outsourced steps and cancelled steps are not counted.

> ⚠️ If the work order approval flow in [approval settings](/manual/en/operations/configuration/approval-setting/user) has no steps at all, the approval request is refused with「**指示書の承認フローが未設定です（承認設定 CA11 で設定してください）**」(The approval flow for work orders is not configured). Ask an administrator to set up the steps. If 「**承認を使う**」 (use approval) is switched off for work orders in the approval settings, pressing 「承認依頼」 (request approval) makes the work order 「**承認済**」 (approved) right away (the message 「承認なしで承認済にしました」 appears; see [Turning approval off for a document type](/manual/en/operations/configuration/approval-setting/user#approval-policy)).

1. On the work order screen, press 「**承認依頼**」 (Request approval) on the card at the very top.
2. The status changes to 「**承認依頼中**」 (pending approval). From this point, the original order line can no longer be edited.
3. The person approving each stage presses 「**承認**」 (Approve) in turn.
4. Once the last stage is through, the status becomes 「**承認済**」 (approved) and the work can start.

![Approval status panel of a work order](../../../assets/screenshots/work-order-approval-01.png)

- Only people **in the approval group** for that step, and stand-ins appointed for a set period, can approve. If you are not in the group, the buttons do not appear and the screen shows 「◯◯ のメンバーのみ承認・差し戻しできます」 (Only members of that group can approve or send back). In addition, you also need **permission to view or edit that work order** (including the scope of the site in charge) — someone in the group who cannot open the document cannot approve it.
- If there is a problem, press 「**差し戻し**」 (Send back). You must enter a 「**差し戻し理由**」 (reason for sending back).
- A work order that was sent back returns to 「下書き」 (draft) and the reason appears in red on the screen. After fixing it, you can send it out again with 「**再承認依頼**」 (Request approval again).
- Records of approvals and send-backs stay under 「手続き状況」 (procedure status). Ones approved by a stand-in are marked 「（代理: 原承認者）」 (stand-in for the original approver).

You can also approve from the list in [Pending list](/manual/en/operations/general/my-tasks/user) (`GT11`).

When a 「製造分」 (to make) work order is approved, the material it will use is **set aside (reserved)** for that work order.

## Connecting a preceding work order (quantity handoff)

A work order can **start by receiving the finished pieces of another work order** — for example a work order that makes a base material, followed by one that finishes it. Set this up in 「**関連指示書（数量受け渡し）**」 (related work orders — quantity handoff) on the work order screen.

1. Press 「**先行指示書を追加**」 (Add preceding work order).
2. In 「**先行指示書番号**」 (preceding work order number), enter the lot number of the work order that must finish first.
3. 「**受け渡し数量**」 (handoff quantity) is optional. If you leave it empty, the full finished quantity of the preceding work order is received when it completes.

Once a preceding work order is connected, the first step here cannot start until that work order is finished (the screen shows 「先行指示書 #◯◯ が未完了です」 — preceding work order #◯◯ is not finished yet). When it finishes, its finished quantity becomes the **initial received quantity** of the first step here.

## Working through the steps

At the bottom of the work order screen is 「**工程ワークフロー**」 (step workflow), where the steps are listed in order. Next to the heading is a 「**予定納期**」 (planned delivery) badge — the earliest delivery date among the allocated order lines (for a combined lot, whichever line is most urgent). It turns red if that date has passed and the work order is not yet finished. For a for-stock work order with no delivery date, the badge does not appear.

Each step card and the flow chart also show a 「**工程納期 ◯/◯**」 (step due date) badge when one is set. This is the internal deadline of that step, and it turns red if the date has passed and the step is not finished ([Set a step due date](#step-due-date)).

![Work order detail screen and step workflow](../../../assets/screenshots/work-order-detail-01.png)

Once approval is done, a link called 「**工程実行ビューを開く**」 (Open step execution view) appears at the top right. Pressing it opens a screen with the list of steps on the left and the work recording screen on the right. Before approval and after completion, the same screen can still be opened from 「**工程ビューを開く**」 (Open step view), but it is **view only** and the work cannot be operated (the link is marked 「（実行は承認後）」 — execution after approval — or 「（閲覧のみ）」 — view only).

![Step execution view](../../../assets/screenshots/work-order-steps-01.en.png)

### Starting the work

1. From the list on the left, choose the step you are about to do.
2. On steps set up to record lots, enter the material lot or slip code in 「**ロット/伝票コード**」 (lot / slip code). On "required" steps you cannot start without it; on "optional" steps it can stay empty. The code can still be corrected while the step is in progress.
3. Press 「**工程開始**」 (Start step).
4. If it cannot be started — for example because the previous step is not finished — you see 「**開始できません**」 (Cannot start) with the reasons listed.

Once you start the work, that step is marked as being used by you. Other people see 「**別のユーザーがセッション中です**」 (Another user is working on this) and cannot operate it.

### Recording the quantity and finishing

Once you start a step, the 「**数量・不良**」 (quantity and defects) boxes appear.

![Quantity and defect entry screen for a step](../../../assets/screenshots/work-order-step-quantity-01.png)

- **受入数** (received quantity) … how many pieces came into that step. The good quantity of the previous step is filled in automatically and you cannot change it here (it shows 「固定」 — fixed).
- **良品数** (good quantity) … calculated automatically (it shows 「自動計算」 — calculated automatically). It goes down by the number of defects you enter.
- **総不良数** (total defects) … the total of the numbers entered on the defect lines. This is also shown automatically.
- **不良内訳** (defect breakdown) … enter this only when there are defects. Press 「**不良を追加**」 (Add defect) and fill in the following on each line:
  - Type … 「**半製品**」 (semi-finished — put back into stock) / 「**廃棄**」 (scrapped) / 「**工程分岐**」 (step branch — pieces sent to another step, such as rework). On a regrind work order 「半製品」 cannot be used, and the 「廃棄」 bucket becomes 「**返却（再研磨不可）**」 (returned as-is — pieces that cannot be reground)
  - Defect type (required) … choose from 「**不良種類を選択**」 (Select defect type), which lists what is registered in [defect types](/manual/en/operations/masters/defect-type/user)
  - Number of pieces
  - Details (required) … describe in words what the defect was
- Finally, press 「**工程完了**」 (Complete step).

**When you put semi-finished pieces into stock** … when you enter 「半製品」 (semi-finished) on a defect row, a 「**在庫に置く仕掛品**」 (WIP going into stock) block appears below it, because semi-finished pieces go into stock as [WIP](/manual/en/operations/inventory/inventory-management/user), separated by processing state and finished size.

- 「**加工状態**」 (processing state) shows the shape-changing steps completed so far (for checking only; you do not enter it).
- Enter the actual current size in 「**仕上がり径 (mm)**」 (finished diameter) and 「**仕上がり長 (mm)**」 (finished length). They are **required** when at least one shape-changing step is completed. When none is completed yet you may leave them empty, and the WIP blank size is used (the size is shown under the fields).
- At a step where a branch merges before it, also choose 「**通ってきた経路**」 (route taken); the main line is preselected.
- The same block appears at the last step of a branch that ends in semi-finished stock.

> ⚠️ **A step that has inspection sheets assigned to it cannot be completed until those sheets are saved.** While a sheet is still unsaved, 「工程完了」 is disabled and the names of the missing sheets are shown next to it. A sheet itself cannot be saved while any of its **required** items is empty, so the order is: required items filled → the sheet can be saved → the step can be completed.

On inspection steps, the boxes are named differently, such as 「**検査数**」 (number inspected), 「**合格数**」 (number passed), 「**不合格（半製品）**」 (failed — semi-finished), and 「**不合格（工程分岐）**」 (failed — step branch). On steps where no quantity is recorded, no boxes appear; the screen shows something like 「この工程は数量記録なしで完了します（通過数 51）」 (this step finishes without recording a quantity — 51 pieces passing through) and you can simply complete it.

> ⚠️ If the defects add up to more than the received quantity, you see 「**不良の合計（55）が受入数（51）を超えています**」 (the defect total, 55, is more than the received quantity, 51) and you cannot complete the step. Please check the numbers again. Also, if a defect line is missing its defect type or details, you see 「**不良の各行に種類と詳細を入力してください**」 (enter a type and details on every defect line). Fill in every line before completing the step.

### Other things you can record

- **検査表の確認・付け替え** (view / reassign the inspection sheet) … on inspection steps, 「**検査表を見る**」 (view inspection sheet) shows the sheets assigned to that step. You can also change them here — press 「**編集**」 (edit), pick the sheets, and press 「**保存**」 (save). There is no need to go back to the work-order edit screen. A step with nothing assigned says 「**検査表が割り当てられていません**」 (no inspection sheet assigned). On a cancelled work order or step it is view-only.
- **検査記録** (inspection record) … on inspection steps, you enter the measured value for each item on the inspection sheet. Pass or fail is judged automatically according to the type of item. For sampling inspections, where you do not measure everything, the number to inspect is decided by the sample size rules. On inspection approval steps, you can approve inspection records that passed (**this can also be done from a shared device on the floor**). The approval screen lists the inspection records of the **whole work order**, because approving is about whether the inspection of that work order is finished as a whole. Only records that **passed** can be approved, and if the inspection sheet names an approval group or specific approvers, only those people can press it. When you cannot press it, the screen says whether it is because the record did not pass or because you are not an approver.

Pressing 「**検査表を見る**」 (view the sheet) opens **the inspection sheet as it was filled in on the earlier step** — items, measured values and pass/fail. You can check it and approve from that same screen. **There is no way to stamp an approval without seeing what you are approving.**

**An inspection approval step does not ask for quantities.** It approves the inspection sheet of an earlier step rather than working on the pieces, so the quantity passes straight through.
- **最終検査・出荷前確認** (final inspection and pre-shipment checks) … on a step flagged as a 「**最終検査工程**」 (final inspection step) — 「出荷前検査」 (pre-shipment inspection) by default — you record the three checks (drawing and label, protective cap, finished quantity) plus spare stock, packing → delivery note → shipping approval, and the checked-by stamp for defects at shipping. The packing → delivery note → shipping approval chain follows the order on paper: you cannot record a stage until the previous one is recorded. **There is one record per work order**, so a work order whose step list has no flagged step has no final inspection at all.
- **不良記録（任意）** (defect record, optional) … you can write down the defect type and what happened.
- **加工プログラム** (machining programs) … if the version of the [drawing](/manual/en/operations/production/design-file/user) this work order uses has machining programs for this step, a 「**加工プログラム**」 box appears (if not, the box is not shown at all). Programs for the machine model of the work location in the work plans / work records come first and carry a 「**この機種用**」 (for this model) mark. For a step that has already started, the **program version recorded when the step was started** is shown (the note 「この工程を開始したときの版を表示しています」 appears).
- **系列メモ** (series memo) … if the drawing has a series memo (a memo shared by every version of that drawing), its box appears. It is read-only here. To rewrite it, use 「**設計図で開く**」 (open in drawings) to go to the drawing screen.
- **作業計画 / 作業実績** (work plan / work result) … you can record who, when and where the work is planned (or was done). Plans carry the person in charge, date, time and work place; actuals add the **quantity** (see "Work plans and work actuals" below).
- **外注日程** (outsourcing schedule) … on outsourced steps, you can record 「依頼日」 (sent date), 「入荷予定日」 (expected return date), 「入荷日」 (return date), and 「外注費」 (outsourcing cost). **Entering the sent date records those pieces as "held by the subcontractor"** (shown under 「預け先」 (held by) on the [stock overview](/manual/en/operations/inventory/stock-overview/user)). Entering the return date brings them back. Each of the two creates one [stock movement](/manual/en/operations/inventory/inventory-movements/user) slip, and you can follow its number from the step screen. Pieces held by the subcontractor are not counted as our own stock, so they are not used for shipping or for reservations.

### Work plans and work actuals

Near the bottom of the step screen there are 「**作業計画**」 (work plans) and 「**作業実績**」 (work actuals) tables. Each row records the person, date (or times) and the **work location**; actuals additionally record the **quantity**. Plans have no quantity — how many pieces actually went through is held by the step's received/good counts and by the actuals.

![The work plan and work actual tables with work locations](../../../assets/screenshots/work-order-step-records-01.png)

- **Work plans can be entered from the 「下書き」 (draft) stage.** This is because they are a condition for requesting approval (see "Getting approval" above). They can be added and removed while the work order is draft, approved, or in progress, as long as no one else is operating that step. **Work actuals can only be recorded once approved, on a step that is in progress.**
- **Which fields are required is decided per step by the process step master.** The planned date is always required for every step. Assignee, work location and start/end time only get a red asterisk when the [process step master](/manual/en/operations/masters/process-step/user#field-plan-required-fields) marks them required for that step. **The assignee is optional by default** — you do not need a placeholder person just to request approval; it can be decided on the floor afterwards. Work actuals, on the other hand, always require an assignee and a date, since they are a record of who did the work.
- **作業場所（work location, required when the process step master requires it）** … which machine or area the work happens (happened) at. For steps whose [process step](/manual/en/operations/masters/process-step/user#field-allowed-locations) restricts allowed work locations, only the allowed places can be chosen. On an environment with no work locations registered at all, this field is not asked for.
- When a step is started or resumed from a shared floor tablet, the actual row is created automatically and its work location is filled with the tablet's **default work location** (or a scanned work-location QR)
- Actuals entered by hand here can carry a work location the same way
- **同時作業数** (concurrent work count) … an actual where one person was working on several steps at the same time gets a 「**同時 ◯**」 (concurrent ◯) badge. The working time is counted as the elapsed time divided by the number of concurrent steps (proration) — for example, two at once counts as half each

### Set a step due date [#step-due-date]

You can set a deadline for each step: by when it should be finished (the **step due date**). It is optional. Separately from the delivery date to the customer (planned delivery), it lets you see **whether an intermediate step is running late**.

- **When creating or editing a work order** … enter a date per step in the 「**工程納期**」 (step due date) section of the create/edit screen.
- **After approval** … change it with 「**工程納期**」 (step due date) above 「作業計画」 (work plan) on the step screen. It is saved as soon as you choose a date.

![Step due date field on the step screen](../../../assets/screenshots/work-order-step-due-date-01.png)

- When the step due date has passed and the step is not completed (or cancelled), it is shown **in red** on the step card, the flow chart, the [Step board](/manual/en/operations/production/work-location-board/user) (`WL11`) and the shared shop-floor device. On the due date itself it is not red yet.
- It can be changed while the step is not started or in progress. Completed and cancelled steps, and steps of a work order that is pending approval, cannot be changed.
- The change is recorded on the 「履歴」 (History) tab.

### When you want to redo something

- **中断（巻き戻し）** (abort) … puts a step that is in progress back to not started, with a reason. Any quantity you had entered is not kept.
- **巻き戻し** (roll back) … puts a finished step back to not started, with a reason. **The step's inspection records are deleted too**, so an inspection step has to be recorded again. It cannot be done if the next step has already started, or if the pieces have already gone into stock (the work order is completed, or a completed「製品受入（再研磨）」(product receipt (regrind)) step has already taken the customer's tools into stock).
- **Pause / resume** … only on the shared device (tablet). The PC screen cannot pause a step.

## Sending step-branch pieces down a different path (adding a branch)

Sometimes you want the pieces sent to a step branch to go through different steps.

1. On the card of a finished step, press the button with three dots.
2. Choose 「**分岐追加**」 (Add branch).
3. In 「**追加する工程（実行順）**」 (steps to add, in the order they run), choose the steps to go through.
4. Enter how many pieces to send down this path in 「**分岐数量**」 (branch quantity).
5. Choose how the branch ends — 「**本流へ合流**」 (rejoin the main line) or 「**在庫へ**」 (to stock). You must choose one.
   - 「**本流へ合流**」 (rejoin the main line) … in 「**合流先（未着手のメインライン工程）**」 (where it rejoins — main-line steps not started yet), choose which step the pieces come back to.
   - 「**在庫へ**」 (to stock) … in 「**入庫先**」 (stock destination), choose semi-finished or finished product. The good pieces of the branch's last step go into that stock when the work order completes.
   - If you choose neither, you see 「合流先を選ぶか、「在庫へ」を選んでください。分岐は必ず合流か在庫で終わります。」 (choose where it rejoins, or choose "to stock" — a branch must end in a rejoin or in stock) and the branch cannot be added.
6. Press 「**分岐を追加**」 (Add branch).

As a diagram, a branch looks like this:

```mermaid
flowchart TD
  src["Finished step"] -->|"Good pieces"| main["Next main-line step"]
  src -.->|"Step-branch pieces (branch quantity)"| br["Added steps (the branch)"]
  br --> endq{"How the branch ends"}
  endq -->|"本流へ合流<br/>Rejoin the main line"| merge["Rejoin target<br/>(a main-line step not started yet)"]
  endq -->|"在庫へ<br/>To stock"| stock["Semi-finished or finished-product stock<br/>(booked when the work order completes)"]
```

Once you make a branch, a picture of the flow of the steps appears above the step workflow, showing how many pieces go from which step to where.

After creating a branch, you can still change the **branch quantity** (only while every step in the branch is not started) and **how it ends** (the rejoin target or stock destination — only while the last step is not started) from the pencil button on the branch block. To swap the steps themselves, delete the branch and make it again.

### Changing a branch may also need approval

If you add, change, or delete a branch on an approved or in-progress work order, and the [approval settings](/manual/en/operations/configuration/approval-setting/user) have a 「工程フロー変更」 (step flow change) stage, the change takes effect **only after it goes through approval**. Depending on the settings, it works in one of two ways.

- **事前承認** (approval first) … the change is held, and is applied to the steps only after approval is done. While it is held, a card appears at the top of the work order screen (people who can approve see approve / send-back buttons).
- **事後承認** (approval afterwards) … the change is applied to the steps right away, and the approval happens afterwards. If it is sent back later, the steps are not put back automatically, so a red notice appears on the screen. Check the steps, fix them by hand if needed, and press 「**確認済みにする**」 (Mark as checked).

If the approval settings have no 「工程フロー変更」 (step flow change) stage at all, or 「**承認を使う**」 (use approval) is switched off for it, the change is applied as it is, without approval. However, if 「承認を使う」 is switched on but there are no stages, the change is refused (a message says the approval flow is not configured).

As a diagram:

```mermaid
flowchart TD
  chg["Add, change or delete a branch<br/>on an approved / in-progress work order"] --> q{"Do the approval settings have a<br/>「工程フロー変更」 (step flow change) stage?"}
  q -->|"No"| now["Applied as it is, without approval"]
  q -->|"Yes (事前承認 — approval first)"| hold["The change is held<br/>(card at the top of the screen)"]
  hold -->|"Approved"| applied["Applied to the steps"]
  q -->|"Yes (事後承認 — approval afterwards)"| first["Applied to the steps right away"]
  first -->|"Approved afterwards"| ok["The change stays"]
  first -.->|"Sent back afterwards"| red["The steps are not put back automatically<br/>Red notice → 「確認済みにする」 (Mark as checked)"]
```

## When everything is finished

When all the steps are finished, the work order automatically becomes 「**完了**」 (finished).

- The good pieces from the last step go into product stock, with the lot number.
- Pieces marked as 「半製品」 (semi-finished) go into stock as **WIP**. They are entered separately per step they came from, by processing state and finished size.
- The material that was set aside is taken out of stock as material used.
- **A regrind work order does not add to our own stock.** Of the tools held as the customer's property, the pieces entered as 「返却（再研磨不可）」 (returned as-is) leave the customer-owned stock at this point; the reground pieces are returned to the customer with a [delivery order](/manual/en/operations/shipping/delivery-order/user).

You can check stock in [inventory management](/manual/en/operations/inventory/inventory-management/user) (IS11). Pieces still being made are shown on the 「**工程内**」 (in process) tab of the same app, and WIP placed in stock on the 「**仕掛品**」 (WIP) tab.

The stock movement at completion is kept as one slip under [stock movements](/manual/en/operations/inventory/inventory-movements/user) (reason 「指示書完了」 — work order completed). **For a work order made from semi-finished items, the semi-finished items used are taken out of stock at this point.**

### Next step: make a delivery order

When a finished work order still has pieces that are not on any delivery order, 「**次のステップ: 出荷書の作成**」 (next step: create a delivery order) appears at the top of its detail screen. Pressing it opens the [delivery order](/manual/en/operations/shipping/delivery-order/user) form with this work order's order lines already filled in.

**If the same order acceptance has other lines that have not shipped yet, you are asked whether to ship them together.** Tick the ones you want and press 「**選んだ明細を追加**」 (add selected lines) to put them on one delivery order, or press 「**この指示書だけ**」 (just this work order) to keep it to this one. You can always add more later with the order acceptance box, so you do not have to decide it here.

You cannot make one from a for-stock work order (one with no order line). In that case start from the delivery order side and pick the order acceptance there.

## Stopping part-way (close-out)

When an order is cancelled or the drawing changes and you want to **stop a work order in progress**, use close-out. The good parts in the flow **go back to stock as WIP**, and another work order can continue them later from "Usable WIP".

Only a **work order in progress for manufacture** can be closed out. Before work starts, cancel it instead. From-stock and regrind work orders cannot be closed out.

1. On the detail screen, open the three-dot button at the top right and choose "**Close out**".
2. One box appears for each place where good parts sit.
   - "**In step**" … parts accepted into a step in progress. That step counts as not done.
   - "**Waiting**" … parts that left a completed step and are waiting for the next one.
3. In each box, enter "**Return to stock as WIP**". The rest becomes "**Scrapped**" automatically and is recorded as scrap.
4. For the parts you return, enter "**Finished diameter**" and "**Finished length**" (if no shaping step is done yet, leave them empty to use the WIP blank size). Where a branch merges before the step, also choose the "**Route taken**" (the main line is preselected).
5. Enter the "**Reason for close-out**" (required) and press "**Close out**".

![Work order close-out screen](../../../assets/screenshots/work-order-abort-01.png)

If the [approval settings](/manual/en/operations/configuration/approval-setting/user) have no steps for "**Work order close-out**", or 「**承認を使う**」 (use approval) is switched off for it, the work order is closed out right away (if 「承認を使う」 is switched on but there are no steps, a message says the approval flow is not configured and it cannot be closed out). Otherwise it becomes an approval request and "**Close-out pending approval**" appears at the top of the screen. The work order stays in progress until approved.

When a work order is closed out:

- It becomes "**Cancelled**" with a "**Closed out**" mark. The mark also shows in the work order list and on the order line's "Work orders" tab, so it can be told apart from a plain cancellation. The remaining steps close and any work in progress ends at the close-out time.
- The returned parts go to stock as WIP (lot number = this work order). You can see them on the "**WIP**" tab of Inventory. The stock movement cause is "**Work order close-out**".
- Reserved material is consumed and any issued WIP is taken out of stock, the same as on completion.
- The original order lines go back to not planned when no other live work order is attached, so you can create a new work order.

**If the steps move on while the request waits for approval, the close-out is not applied.** If you see "Could not apply the close-out", request it again for the current state. If it is sent back, the work order simply continues.

## Check the marking number [#marking-number]

The serial number laser-marked on the products (the **marking number**) is shown as 「**印字番号**」 (marking number) near the top of the work order detail screen.

- The base of the number belongs to the **order line** and is assigned automatically when the order acceptance is confirmed.
- Both forms are always shown. Which one to mark is decided on the shop floor.
  - 「**1 本ずつ**」 (per piece) … consecutive numbers for the line quantity, such as `A200000-001 〜 A200000-150`.
  - 「**明細ごと**」 (per line) … a single number with no suffix, such as `A200000`.
- For a work order allocated to two or more order lines (a combined lot), the numbers are listed per order line.

### Work orders that split an order line [#marking-split]

When one order line is made by several work orders (for example, only 55 of 150 ordered pieces on this work order), each work order gets a **split number** and the head of the marking number changes.

- The head is the line's number followed by the split number: the first split is `A2000001`, the second `A2000002`, and so on.
- The suffix counts from `001` inside the split. A 55-piece split is `A2000001-001 〜 A2000001-055`, a 10-piece split is `A2000002-001 〜 A2000002-010`. Numbers never overlap with another work order.
- The screen shows a 「**分割 1**」 (split 1) mark, and 「**分割ごと**」 (per split, `A2000001`) instead of 「明細ごと」.
- A work order that makes the whole order line is not a split and keeps `A200000-001 〜` as before.
- The split number is decided **once, when the order line is allocated to the work order**, and never changes. Saving the draft again keeps the same number, and changing the allocated quantity later keeps the number from when it was made (so a number that was marked or printed never moves). A split number whose allocation was removed is not reused for another work order.
- Which work order has which split is listed on the [order line](/manual/en/operations/sales/order-line/user#marking-number) screen.
- 「**未採番（注文確定時に採番）**」 (not numbered — assigned at order confirmation) is shown for an order line that has no number yet.
- A for-stock work order (not linked to an order line) has no marking number field.

The marking number also appears on the strip print and on the step screens of the shared shop-floor device.

## Other things you can do

- **編集** (edit) … only while it is 「下書き」 (draft). Press 「**編集**」 (Edit) at the top right of the screen.
- **キャンセル** (cancel document) … possible until work starts — while it is 「下書き」 (draft) or 「承認依頼中」 (pending approval), or 「承認済」 (approved) with no step started yet. Choose 「**キャンセル**」 (Cancel) from the button with three dots at the top right. Cancelling releases the reservations taken at approval (materials and so on) and withdraws a pending approval request. The original order line goes back to 「確定」 (confirmed) if no other live work order covers it, and its lot number is removed.
- **コピー** (copy) … choose 「**コピー**」 (Copy) from the button with three dots at the top right, then choose the order line to use. You get a draft that keeps the steps, the places where they are done, and the inspection sheets. Where it was copied from stays on the detail screen as 「**コピー元**」 (copied from). If there is a newer version than the one you copied, a note suggests copying the latest version.
- **ストリップ印刷** (strip print) … choose 「**ストリップ印刷**」 (Strip print) from the button with three dots at the top right to print strips with the key points of the work order and a QR code (6 strips on a plain A4 sheet). You can stick them on the pieces or the boxes.
- **出荷書を作成** (create delivery order) … choose 「**出荷書を作成**」 from the button with three dots at the top right to open a new delivery order. It can be chosen only when the work order is finished and some finished pieces are not yet on a delivery order (the same as "Next step: make a delivery order" above).
- The tabs on the detail screen are 「**概要**」 (overview — steps and notes), 「**図面**」 (drawing — which drawing version is used, and pinning / unpinning it), 「**関連**」 (related — the original order line and where it was copied from), 「**メモ**」 (memo — internal notes), and 「**履歴**」 (history — who changed what and when).

You need work order permission to use this app.

## Input fields

Every field on the work order screen. The order of the steps themselves is set in the process list.

| Field | Required | What to enter |
|-------|----------|---------------|
| [Order line allocations](#field-order-line) | Optional | Which orders this work order makes pieces for, and how many |
| [Allocation quantity](#field-alloc-quantity) | Conditional | How many pieces for that order line |
| [Product](#field-product) | Required | The product being made |
| [種別](#field-type) (type) | Required | From stock / to make / regrind (the order line may decide it) |
| [Planned quantity](#field-planned-quantity) | Required | How many pieces |
| [Material](#field-material) | Optional | The material used |
| [Storage location](#field-storage-location) | Optional | Where the finished products are kept |
| [Drawing to use](#field-design-file) | Optional | Which version of the drawing to build from |
| [Allow short/over delivery](#field-allow-quantity-variance) | Optional | Whether this lot may ship a quantity that does not exactly match the order |
| [Prep step list](#field-prep-route) | Required (made-to-order) | Issue/handoff and material prep order (always the latest version) |
| [Regrind step list](#field-regrind-route) | Required (regrind) | Tool receipt through grinding and inspection (always the latest version) |
| [Manufacturing step list / version](#field-route) | Required (made-to-order) | Which sequence of steps from machining onward to use |
| [New process list name](#field-new-route-name) | Conditional | Name when creating a new manufacturing step list |
| [Inspection sheets](#field-inspection-templates) | — | Templates auto-assigned per inspection step |
| [Lot input](#field-lot-input-mode) | Optional | How the lot / slip code is recorded per step |
| [Work hours](#field-step-work-hours) | Optional | A rough estimate of the time each step takes |
| [Work plans (assignees)](#field-step-plans) | Conditional | The person in charge, planned date and work location per step |
| [Step due date](#field-step-due-date) | Optional | The deadline of each step |
| [Notes](#field-notes) | Optional | Notes |

### Order line allocations [#field-order-line]

Which orders the work order is for. By adding rows you can **combine several order lines of the same product into one work order (one lot)**, and the other way round, you can split one order line across several work orders. **It can be left empty for work orders that only build stock** (standalone stock work orders).

### Allocation quantity [#field-alloc-quantity]

How many pieces this work order makes for that order line. The upper limit is that line's **remaining allocatable quantity** (the ordered quantity minus what other work orders already cover).

### Product [#field-product]

The product being made. Choosing a order line fills in that order's product.

### 種別 (type) [#field-type]

Whether this work order is 「**在庫分**」 (from stock — using stock you already have), 「**製造分**」 (to make — making new pieces) or 「**再研磨**」 (regrind — regrinding the customer's tools).

**This field is not always yours to choose.** The type is decided by the order acceptance line, not by the work order. When it is already decided, no options are offered — the decided type is shown together with the reason why.

| Situation | Type | Can you choose? |
|---|---|---|
| An order line whose order type is 「再研磨」 (regrind) is allocated | 再研磨 (regrind) | No |
| Any other order line is allocated | 在庫分 / 製造分 | **Yes** — which way to fulfil it is production's call |
| For stock (no order line allocated) | 製造分 (to make) | No |

**To switch a regrind into a made-to-order one (or the other way round), edit 「注文種別」 (order type) on the [order acceptance](/manual/en/operations/sales/order-acceptance/user) line — not here.** If the work order could change its type alone, what is sold (a service or a product) and what is made would no longer agree.

> 💡 It does not matter which screen you start from. From [pending work orders](/manual/en/operations/production/pending-work-order/user), from the order line's "create a work order" button, or from "new" on the list with a line picked there — the type comes from that line's order type either way.

### Planned quantity [#field-planned-quantity]

How many pieces to make. Enter **at least the total of the allocations** (adding extra as spares for defects is up to you; for a from-stock work order it equals the allocation total). It also becomes **the initial received quantity of the first step** (but if a preceding work order is connected, its finished quantity becomes the received quantity instead).

### Material [#field-material]

The material used. When the work order is approved, **this material is reserved from stock.**

Choosing the product fills in **a material matching that product's assumed material type (type × diameter)**, and 「製品の想定材種: …」 is shown beneath the field. Pick something else and you get 「**選択中の素材は製品の想定材種（…）と異なります**」 (the chosen material differs from the product's assumed type) — a warning only, **it does not stop you**. Substitute materials are a normal thing; if you meant it, carry on.

### Drawing to use [#field-design-file]

**Pins** the version of the drawing the shop floor sees. Optional.

Left empty, nothing is pinned and the **newest version at the time** is shown whenever the screen is opened — so if the drawing is revised, what the floor sees changes with it. The field's description shows what would be used ("固定しない場合: …").

Pick a version and it is pinned: later revisions do not change what the floor sees. **A pinned version can no longer be edited or deleted**, because it is the record of what the part was made from.

Drawings are split per product × customer. When nothing is pinned, the series for this work order's customer is used, falling back to the generic series. **Another customer's drawings are never chosen** — showing them silently would mean making the wrong part without noticing. If a work order bundles order lines from more than one customer, the generic series is used.

Pinning and unpinning are also available on the 図面 (drawing) tab of the work order.

### Storage location [#field-storage-location]

Where the finished products are kept. Choose from the [storage location](/manual/en/operations/organization/storage-location/user) master. If it is not decided yet, it can stay empty.

### Allow short/over delivery [#field-allow-quantity-variance]

Whether this lot may ship a quantity that does not exactly match the order. Optional, and off by default. **How far short or over is allowed, and whether approval is required, is decided by the business partner (customer) master** — this checkbox and the customer's settings both have to allow it before a short/over shipment goes through.

### Prep step list [#field-prep-route]

The order of issue/handoff and material prep steps. Choose the one shared list — it is not tied to a product or a customer. **You cannot choose a version** — the latest version of the list you chose is always used. It is required whenever at least one prep step list is registered, and chosen automatically if there is only one. Not used for from-stock work orders (their steps are picked directly). To change the order, create a new version on the [prep step list in the process step master](/manual/en/operations/masters/process-step/user#manage-the-prep-step-list) rather than on the work order.

### Regrind step list [#field-regrind-route]

The order of steps from receiving the customer's tools through regrinding and inspection. Like the prep step list it is a shared list tied to neither product nor customer, and **you cannot choose a version** — the latest version of the list you chose is always used. It is required whenever at least one regrind step list is registered, and chosen automatically if there is only one. You may add or remove steps after it has been filled in (the link to the list is then dropped and the composition is saved as hand-built). To change the order, create a new version on the [regrind step list in the process step master](/manual/en/operations/masters/process-step/user#manage-the-regrind-step-list).

### Manufacturing step list / version [#field-route]

The order of steps from machining onward, chosen from the manufacturing step lists registered for that product × customer. **Choosing a version copies that sequence as it stands** — editing the step list later does not change work orders already created. Not used for from-stock work orders (their steps are picked directly).

### New process list name [#field-new-route-name]

The name when creating a new manufacturing step list here. It becomes selectable for the same product next time.

### Inspection sheets [#field-inspection-templates]

The inspection templates used per inspection step. **You cannot pick them on this screen** — picking a step auto-assigns the sheets that name it as their related step. To change or add one, use the inspection-sheet popup on the step execution screen after approval.

### Lot input [#field-lot-input-mode]

How the lot / slip code is recorded for each step. Choose from "default" (as set in the process step master), "lot required", "lot optional", or "no lot". A "lot required" step cannot be started on the floor without entering the code.

### Work hours [#field-step-work-hours]

A rough estimate of the time each step takes, in hours. It is shown on the step card as 「予定 ◯h」 (planned ◯h), so you can compare it with the actuals.

### Work plans (assignees) [#field-step-plans]

The person in charge, the planned date, and (for steps the process step master requires it) the work location for each step. **Whether each field is required is decided per step by the process step master** (the planned date alone is always required). The assignee is optional by default and can be left empty — filling it in creates a work plan, and the work appears in the 「工程実行」 (step execution) list on that person's floor tablet. To set times as well, add them in each step's plan table after creating the work order. To request approval, every in-house step needs at least one plan row with its required fields filled in (see "Getting approval" above).

### Step due date [#field-step-due-date]

The deadline of each step. It is optional. If it has passed and the step is not finished, the step card and flow chart show it in red. After approval it can be changed in the plan area of the step screen ([Set a step due date](#step-due-date)).

### Notes [#field-notes]

Notes. **The floor reads this when working from the order.** Put anything to watch out for here.

## Questions and problems

**Q. I can open the step screen, but cannot start the work.**
A. That work order has not been approved yet. While the link says 「**工程ビューを開く**（実行は承認後）」 (Open step view — execution after approval), you can only view it. Please get it approved first.

**Q. The approval buttons do not appear.**
A. You are not in the approval group for that step. The screen shows 「◯◯ のメンバーのみ承認・差し戻しできます」 (Only members of that group can approve or send back). Please ask an administrator about being added to the approval group in the approval settings.

**Q. I see 「作業計画が揃っていません」 (work plans are incomplete) and cannot request approval.**
A. One of the listed steps has no work plan with the planned date, or with whatever that step's master requires (assignee, work location, and so on). Add a row for that step in the 「作業計画」 (work plans) table — you can do this from the draft stage.

**Q. I see 「別のユーザーがセッション中です」 (Another user is working on this) and cannot do anything.**
A. Someone else is working on that step. Please wait until they complete or pause it.

**Q. I see 「不良の合計（55）が受入数（51）を超えています」 (the defect total, 55, is more than the received quantity, 51) and cannot complete the step.**
A. The numbers you entered on the defect lines add up to more than the number of pieces you received. Please check the number on each line.

**Q. I see 「工程構成にエラーがあります」 (there is an error in the step setup) and cannot save.**
A. Something is missing in the combination of steps you chose. The red note says which step needs what, so please add that step.

**Q. I reduced the planned quantity and could not save.**
A. The planned quantity is below the total of the 「割当数量」 (allocation quantities). Raise the planned quantity to at least the allocation total, or reduce the allocation quantities instead.

**Q. I see 「割当が受注残を超えています」 (the allocation exceeds the remaining order quantity) and cannot save.**
A. Part of that order line is already allocated to other work orders. You can only allocate up to the remaining quantity (「残」) shown in the note. If you want to make more pieces, leave the allocation as it is and raise the 「予定数量」 (planned quantity) instead (spares for defects).

**Q. I cannot roll back a finished step.**
A. Either the next step has already started, or the work order is finished and the pieces have already gone into stock. Differences in quantity after stock has been updated cannot be fixed on this screen. Please talk to an administrator.

<!-- permissions:start -->
## Permissions required

Using this screen requires the **Work order** (`work_order`) permission.

| What you want to do | Permission needed |
| --- | --- |
| Open the screen, view lists and details | Work order — View |
| Add, change or delete | Work order — Create / Edit / Delete |

Viewing only needs *View*. Where a screen offers adding, changing or deleting, each of those needs its matching permission.

Permissions come through roles. If something is missing, ask an administrator.

For the whole picture see [Permissions and roles](../../../permissions).
<!-- permissions:end -->
