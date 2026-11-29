---
title: "Production Flow"
description: "A reference covering the flow from a confirmed order, through checking stock, approval and running the steps, until it becomes a product ready to ship, focused on branches and each document's states."
screenshots:
  [
    flow-inventory-products-01,
    flow-inventory-materials-01,
    flow-work-order-new-01,
    flow-approval-01,
    flow-steps-01,
    flow-step-complete-01,
    flow-inventory-in-01,
  ]
---

A page covering the flow from a confirmed order, through checking stock, getting approval and running the steps, until it becomes a product ready to ship. It is where you check "what stage things are at now, and who does what next", the **branches** such as stock matching, being sent back and defects, and each **document's states**. The basic steps to operate belong to [Standard flow](/manual/en/process/default-flow).

```video
process-production
```

## Overall flow

![Production planning — from checking stock to approving the work order](../assets/diagrams/flow-planning.en.svg)

![Manufacturing — from running steps to finished goods in stock](../assets/diagrams/flow-production.en.svg)

The full list of each step's branches and the app to use is in [Business Flow](/manual/en/business-flow#planning).

## Stage-by-stage roles and apps

| Stage | What happens | Role | App used |
|-------|--------------|------|----------|
| 1. Check product stock | Split into the portion already in stock and the portion to make new | Production control | [Inventory](/manual/en/operations/inventory/inventory-management/user) (`ST01`) |
| 2. Check material | See whether there is enough material to make it | Production control | [Inventory](/manual/en/operations/inventory/inventory-management/user) (`ST01`) |
| 3. Make the work order | Split into the stock portion and the manufactured portion (only the manufactured portion has steps lined up). Orders to regrind the customer's tools become regrind work orders | Sales support | [Work order](/manual/en/operations/production/work-order/user) (`PD02`) |
| 4. Get approval | Pass every step set in approval settings, so that manufacturing can begin | Approver | [Pending list](/manual/en/operations/general/my-tasks/user) (`CM01`) |
| 5. Run the steps | The shop floor records start, completion and quantities | Production | [Work order](/manual/en/operations/production/work-order/user) / shop-floor tablet |
| 6. Complete | Once every step is done, it becomes product stock | Production / production control | [Inventory](/manual/en/operations/inventory/inventory-management/user) |

## What happens at each stage

### 1–2. Checking stock

First look at product stock and split it into **the portion that can be taken from stock** and **the portion to make new**. For the portion to make, check whether there is enough material; if not, go on to [Purchasing flow](/manual/en/process/purchasing). See [Purchasing flow](/manual/en/process/purchasing) for how semi-finished goods procured from outside are handled.

![Products tab of Inventory. The available column is highlighted with a red box](../assets/screenshots/flow-inventory-products-01.png)

![Materials tab of Inventory. The available column is highlighted with a red box](../assets/screenshots/flow-inventory-materials-01.png)

### 3. Making the work order

Make a work order for each of the stock portion and the manufactured portion. It is the manufactured portion that has its steps lined up in order, and it always begins with **exactly one**「出し・受渡し」(issue / hand-over) step (more than one cannot be chosen). The steps of the manufactured portion combine two lists: the **preparation step list** shared by all products (issue / hand-over, cutting and so on — always its latest version) and the **manufacturing step list** per product × ordering customer (business partner). The manufacturing step list is chosen automatically in the order: the list whose ordering customer matches → a list not limited to any ordering customer → the first list. **The stock portion uses no step list and begins with「製品出し」(product issue)**; the only other steps it can hold are those marked as usable for the stock portion in Process steps (`MS08`) — by default only「出荷前検査」(pre-shipment inspection). Creating it does not allocate any stock — the allocation is made by「在庫照合」(stock matching) on the order line, and that stock is issued when the work order completes. Shipping itself is not a step; it is managed by [Delivery order](/manual/en/operations/shipping/delivery-order/user). If there is a previous work order for the same ordering customer and product, it can be copied (a warning appears if the content has changed). For each step, decide whether it is done in-house or outsourced; outsourcing it makes it appear in the [Outsource order](/manual/en/operations/purchasing/outsource-order/user) list (steps … [Standard flow §6](/manual/en/process/default-flow#stage-6)).

**Regrinding** (an order to regrind tools the customer has used — ours or another maker's) is made as a **regrind work order** from an order line whose order type is regrind. Nothing is manufactured, so it has no material and no storage location; its steps come from the latest version of the shared **regrind step list** (tool receipt → grinding → optional coating / inspection), tied to neither product nor customer (chosen automatically when there is exactly one active list; with two or more, you choose). Recording the number of tools that arrived on the first step, tool receipt, books them as the customer's stock (separate from our own). Another maker's tool is registered in the product master as an external product first.

**Starting from WIP** — when partly processed pieces are in stock (WIP), you can choose them from "usable WIP" on the work order create screen and continue from there. Candidates are shown grouped as exact size, longer, and larger diameter. WIP whose processing state does not match the product's steps ("other") can also be chosen, but then a reason is required. When chosen, the steps already done are not performed in that work order, and no material is used. The chosen WIP is reserved at approval.

**Step due date** — an internal deadline can be set per step (optional). A step that is past it and not finished is shown in red on the step card, the flow chart, the [Work location board](/manual/en/operations/production/work-location-board/user) (`PD09`) and the shop-floor tablet.

![New work order screen made from an order line. The save button is highlighted with a red box](../assets/screenshots/flow-work-order-new-01.png)

### 4. Approval

A work order cannot start manufacturing until it is approved (if 「承認を使う」 (Use approval) is turned off for work orders in approval settings, requesting approval makes it Approved straight away, without approval). How many approval steps it goes through is decided in [Approval settings](/manual/en/operations/masters/approval-setting/user) (`MS0B`), and it passes the set steps in order. When conditional rules are set, the steps can vary with the work order's content (such as its type or planned quantity). **If it is sent back, fix the content and request approval again** (steps … [Standard flow §7](/manual/en/process/default-flow#stage-7)).

![Work order pending approval. The approve button is highlighted with a red box](../assets/screenshots/flow-approval-01.png)

### 5. Running the steps

The shop floor records start and completion for each step. Enter the received quantity and the defects one row at a time — for each row enter the category (semi-finished, scrapped, process branch), the defect type, details and the quantity; the good quantity and the total per category are decided automatically from that list. **It can be paused and resumed** (only on the shop-floor tablet; the PC screen has no pause, and to start over you abort the step back to not started), and work time accumulates per session. Time spent working on several steps at once is apportioned by the number of steps worked simultaneously (two at once means half each). If machining programs are registered on the drawing version, the step screen shows the programs used in that step (those matching the work location's machine model first; a started step keeps showing the version it was started with). The same operations can be done from the shop-floor tablet (steps … [Standard flow §8](/manual/en/process/default-flow#stage-8)).

**The defect branch** — when defects occur, that portion can be routed to a separate step series (a branch) for rework.

**Changing a branch also needs approval** — adding, changing or removing a branch on an approved or in-progress work order becomes subject to approval when approval settings use approval for「工程フロー変更」(workflow change) and have a step for it. With the pre-approval setting, the change is held until approval is granted; with the post-approval setting, it is applied on the spot and approved afterward. If it is sent back under post-approval, the steps do not revert automatically, and a red notice keeps showing on the work order until it is acknowledged.

As a diagram:

```mermaid
flowchart TD
  chg["Add, change or remove a branch<br/>on an approved or in-progress work order"] --> has{"Do approval settings have a step for<br/>「工程フロー変更」(workflow change)?"}
  has -->|"No"| direct["Applied as is, without approval"]
  has -->|"Yes"| mode{"Pre-approval or post-approval?"}
  mode -->|"Pre-approval"| hold["The change is held<br/>until approval is granted"]
  mode -->|"Post-approval"| apply["Applied on the spot,<br/>approved afterward"]
  apply -.->|"Sent back"| warn["The steps do not revert automatically<br/>A red notice shows until acknowledged"]
```

![Work order step list. The step in progress is highlighted with a red box](../assets/screenshots/flow-steps-01.png)

![Quantity/defect input screen. The complete button is highlighted with a red box](../assets/screenshots/flow-step-complete-01.png)

**Semi-finished pieces go into stock as WIP** — pieces classified as "semi-finished" in the defect category go into stock as WIP when the work order is completed. They are entered separately by how far they were processed (processing state) and by finished size, so the finished diameter and finished length are entered when completing the step (required once a shape-changing step is done).

**Seeing what is waiting where** — from the office, the [Work location board](/manual/en/operations/production/work-location-board/user) (`PD09`) shows that day's plans, carried-over steps and steps being worked on, per work location, all at once. On the shop floor, when the paper work order is not at hand, the "[Work order list](/manual/en/operations/kiosk/wo-list/user)" on the shop-floor tablet lets you pick an approved or in-progress work order and open its steps.

### 6. Completing

Once every step is done, that work order's product goes into stock, and you can go on to [Shipping flow](/manual/en/process/shipping). **A regrind work order does not add to our own stock** — the received tools are recorded as the customer's property, and the reground pieces are returned with a delivery order.

**Close-out** — when an in-progress manufacturing work order has to be stopped partway because the order was cancelled or the drawing changed, use "close out". Good pieces in the middle of the flow go back into stock as WIP (the rest is recorded as scrap) and the work order becomes cancelled. A reason is required, and if the [approval settings](/manual/en/operations/masters/approval-setting/user) use approval for "Work order close-out" and have steps for it, it is applied after approval (otherwise it is applied as soon as it is requested). The original order lines go back to not planned.

![Product stock transaction history. The stock-in record is highlighted with a red box](../assets/screenshots/flow-inventory-in-01.png)

## Document states

| Document | How the state moves |
|----------|----------------------|
| Order line | Draft → Confirmed → In production → Partially shipped → Shipped (can only be cancelled via a request → approval made per order acceptance) |
| Work order | Draft → Pending approval → Approved → In progress → Completed (can be cancelled until work starts — while draft, pending approval, or approved with no step started. An in-progress manufacture work order becomes cancelled through "打ち切り" (stop partway)) |
| Work order approval | Pending approval → Approved (can be sent back). Which step it is on now is shown in the Pending list (`CM01`) and on the work order screen |
| Step | Not started → In progress → Completed (can be cancelled; while paused it stays in progress) |

## Where things tend to get stuck

**Cannot start a step**
The previous step may not be complete yet, or the work order may not be approved. Check the work order's state and that the previous step is complete. It also cannot be started when a lot/slip code is required for the step and has not been entered, when a preceding work order (the "related work orders" on the work order detail screen) is not complete, or when another user has a session open.

**The work order is not approved**
A different person (group) approves at each step. If 「承認を使う」 (Use approval) is on for work orders but approval settings has no step at all, the approval request itself is refused. Check on the work order screen which step it is stuck at now.

**Want to see the steps of a completed work order**
Steps can still be opened after completion or cancellation. The button becomes「詳細」(details), and you can look back at actuals and inspection records.

**Cannot complete a step (stuck on defect input)**
The good quantity is calculated automatically from the received quantity and the total of defects, so a quantity mismatch cannot occur. What stops completion is a defect row missing its defect type or details, or the total of defects exceeding the received quantity. Review the defect rows and make sure each row has its category, defect type, details and quantity.

## Counting stock and moving it by hand

Stock moves automatically within this flow. Besides that there are three ways to touch it, and each leaves a stock movement document.

- Recount and reconcile … [Stock take](/manual/en/operations/inventory/stock-takes/user) (`ST05`). Confirming it corrects the stock by the difference (if approval settings have steps for stock takes, it is confirmed after approval following submission).
- Put in, take out or move by hand … [Manual stock movement](/manual/en/operations/inventory/goods-movement/user) (`ST06`)
- Trace what moved … [Stock movement](/manual/en/operations/inventory/inventory-movements/user) (`ST04`)

What has been sent out to a subcontractor is counted separately, as held by that subcontractor (it is not part of our own stock).
See the quantity per holder in [Stock overview](/manual/en/operations/inventory/stock-overview/user) (`ST02`).

## Related pages

- Following a single order from start to finish … [Standard flow](/manual/en/process/default-flow)
- How to operate each app and what each field means … **Operations › Production** on the left
- Previous flow … [Sales flow](/manual/en/process/sales)
- Next flow … [Shipping flow](/manual/en/process/shipping)
