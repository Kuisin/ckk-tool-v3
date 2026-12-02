---
title: "Sales Flow"
description: "A reference covering the flow from setting the unit price to receiving the order and handing it off to manufacturing, focused on branches, exceptions and each document's states."
screenshots:
  [
    flow-trial-estimate-01,
    flow-price-list-01,
    flow-quote-issue-01,
    flow-order-acceptance-diff-01,
    flow-order-acceptance-01,
    flow-order-deploy-01,
    flow-work-order-new-01,
    flow-design-request-01,
  ]
---

A page covering the flow from setting the unit price to receiving the order and handing it off to manufacturing. It is where you check "what stage things are at now, and who does what next", the **branches** such as price mismatches and being sent back, and each **document's states**. The basic steps to operate belong to [Standard flow](/manual/en/process/default-flow).

```video
process-sales
```

## Overall flow

![Pricing and quotes — from price estimate to issuing the quote](../assets/diagrams/flow-pricing.en.svg)

![Order intake — from receiving the order to confirming order lines](../assets/diagrams/flow-order.en.svg)

The full list of each step's branches and the app to use is in [Business Flow](/manual/en/business-flow#pricing).

For a product with no drawing, a **design request** is raised **in parallel** with this flow. It can be raised at the quote stage or once the order is taken, or **standalone** with no link to any document.

## Stage-by-stage roles and apps

| Stage | What happens | Role | App used |
|-------|--------------|------|----------|
| 1. Calculate the unit price | Calculate a quoted unit price for the product from material and machining costs | Sales | [Price estimate](/manual/en/operations/sales/trial-estimate/user) (`SP11`) |
| 2. Set the price per customer | Build a price list for a customer × product combination. This is also where you set larger orders to be cheaper | Sales | [Price list](/manual/en/operations/sales/price-list/user) (`SP21`) |
| 3. Send out a quote | Make a quote at the price list's unit price, and give the PDF to the customer | Sales | [Quote](/manual/en/operations/sales/quote/user) (`SQ11`) |
| 4. Receive the order | Import the order document from the customer, check the content, and get approval | Sales support | [Order acceptance](/manual/en/operations/sales/order-acceptance/user) (`SO11`) |
| 5. Confirm the order | Confirm the approved order acceptance and make an order line per line item | Sales support | Order lines (`SO21`) |
| 6. Instruct manufacturing | Split into the stock portion and the manufactured portion and make a work order | Sales support | [Work order](/manual/en/operations/production/work-order/user) (`WO11`) |
| (In parallel) No drawing yet | Raise a design request, and once approved, production makes the drawing | Sales / sales support → production | [Design request](/manual/en/operations/production/design-request/user) (`WD11`) |

## What happens at each stage

### 1. Calculating the unit price (price estimate)

A calculated price estimate is saved as「下書き」(draft); once the content is settled, set it to「確定」(confirmed). **Only a confirmed price estimate can be used as the basis for a unit price on the price list.** Once saved, a price estimate's content cannot be edited, whatever its status — to rework it, duplicate it (you can duplicate from any status). A price estimate already used on a price list becomes「価格表登録済」(registered), and its product link can no longer be changed either (steps … [Standard flow §1](/manual/en/process/default-flow#stage-1)).

![Actions menu of a draft price estimate. Confirm is highlighted with a red box](../assets/screenshots/flow-trial-estimate-01.png)

### 2. Setting the price per customer (price list)

One price list is built for a customer × product combination. It can hold a separate price per order type (production, test, sample, other), and the unit price can change by quantity range. Price lists are kept separately per issuing company ([own company](/manual/en/operations/organization/own-company/user)) (steps … [Standard flow §2](/manual/en/process/default-flow#stage-2)).

A regrind (re-sharpening) service does not use a price estimate; its standard price is held on the [regrind item](/manual/en/operations/masters/regrind-item/user) (`MP21`). Make a price list only when the price differs by customer — it can also differ by which tool is reground. A regrind item with no matching price list uses its standard price.

A price list whose base unit price was entered by hand, differs from the price estimate, or has an overridden tier price goes through approval when [Approval settings](/manual/en/operations/configuration/approval-setting/user#custom-value-approval) has steps for「独自値の追加承認」(additional approval for custom values). **While that approval is pending or sent back, the price list is not used for unit prices on quotes or order acceptances.** With no such steps it can be used straight away.

![New price list screen. The save button is highlighted with a red box](../assets/screenshots/flow-price-list-01.png)

### 3. Sending out a quote (quote)

Choosing the customer and the product fills in the unit price automatically from the price list. **A product not in the price list (or a line with no tier matching its quantity) gets no unit price, and the quote cannot be saved** — in that case first make a price estimate and a price list, or add a tier. Issuing saves the PDF and puts it in a state ready to give to the customer (steps … [Standard flow §3](/manual/en/process/default-flow#stage-3)).

When two or more companies issue documents ([own companies](/manual/en/operations/organization/own-company/user)), the **issuing company** is decided when the quote is created (the field is shown only to people whose assigned sites span more than one company). Unit prices come from that company's price lists and the number from that company's sequence. A line with a discount gets a discount note, and line notes are printed as written, right under the line on the PDF.

![Quote issue modal. The issue button is highlighted with a red box](../assets/screenshots/flow-quote-issue-01.png)

### 4. Receiving the order (order acceptance)

Importing the order document (fax, PDF) received from the customer runs the reading automatically. Check and correct the results on screen. The delivery method (standard delivery / direct to end user), the ship-to and the end user are also decided here, **per line** (lines in one order document may go to different places) — **if a direct-to-end-user line has no end user specified, neither an approval request nor confirmation is possible** (steps … [Standard flow §4](/manual/en/process/default-flow#stage-4)). The delivery method decided here also **decides how the downstream delivery note is created** — confirming a delivery order for direct to end user automatically makes two delivery notes, one without prices shown (to the end user) and one with prices shown (to the customer) ([Shipping flow](/manual/en/process/shipping)). If the customer brings their own delivery note (e.g. with a barcode printed), attaching「顧客提供の納品書」(customer-supplied delivery note) here lets whoever prepares the shipment know.

**The price-mismatch branch** — a line's unit price is **filled in automatically from the price list** and cannot be edited as it is. When you accept a different price — say, the customer's order document states a different unit price — enter「**単価を上書き**」(override the unit price) on that line and decide it yourself. Since this is a deliberate price, it is not treated as a price mismatch and does not hold up the approval request (the approver's screen shows it as "N overridden unit prices"). A line whose customer and product have no price list takes a freely entered unit price (this is not a price mismatch either).

If even one line's unit price is not as on the price list (overridden, a mismatch accepted after confirmation, no price list, or no quantity tier), the「独自値の追加承認」(additional approval for custom values) steps in [Approval settings](/manual/en/operations/configuration/approval-setting/user#custom-value-approval) are appended after the normal approval (nothing is added when there are no such steps).

What remains a **price mismatch** is only a line that "differs from the price list without being overridden" — this comes up when, say, the price list changes after saving. A line that has a price list but no tier covering its quantity is treated the same as a mismatch. Before going on you must choose one of: go back to the quote and adjust the price, fix the price list, or accept it as an override (a confirmation is required to request approval while a mismatch remains).

How the unit price is handled, as a diagram:

```mermaid
flowchart TD
  auto["The line's unit price is filled in<br/>automatically from the price list"] --> same{"Same unit price as the price list?"}
  same -->|"Same"| go["Carry on as is"]
  same -->|"Different"| ovr{"Is「単価を上書き」(override<br/>the unit price) set on the line?"}
  ovr -->|"Yes"| ok["A deliberate price<br/>Not a price mismatch"]
  ovr -->|"No"| diff["Price mismatch"]
  diff --> q["Go back to the quote<br/>and adjust the price"]
  diff --> p["Fix the price list"]
  diff --> o["Accept it as<br/>an override"]
```

![Order acceptance detail screen showing a price mismatch. The mismatch display is highlighted with a red box](../assets/screenshots/flow-order-acceptance-diff-01.png)

**The approval branch** — once the content is confirmed, request approval. It cannot be edited while the request is pending. If it is sent back, fix the content and request again. How many approval steps it goes through is decided by the conditional rules in [Approval settings](/manual/en/operations/configuration/approval-setting/user), and the steps can vary with the document's content (such as the total amount, the delivery method, or the assigned site). If「[承認を使う](/manual/en/operations/configuration/approval-setting/user#approval-policy)」(use approval) is turned off for order acceptances in Approval settings, the request makes it「承認済」(approved) at once.

![Order acceptance pending approval. The approve action is highlighted with a red box](../assets/screenshots/flow-order-acceptance-01.png)

### 5–6. Confirming the order and instructing manufacturing (order lines, work order)

Confirming the order acceptance creates an **order line** for each line item. Next, a **work order** is made against that order line. See [Production flow](/manual/en/process/production) for how the stock portion and the manufactured portion are split, and the fixed composition of the stock portion. From a confirmed order acceptance you can also go straight on to **making a delivery order** (steps … [Standard flow §5](/manual/en/process/default-flow#stage-5) / [§6](/manual/en/process/default-flow#stage-6)).

On confirmation, a **marking number** (the serial number laser-marked on the products, such as `A200000`) is also assigned automatically to each order line. One order acceptance belongs to one own company, and sites of another company cannot be mixed into the assigned sites of its lines.

![Confirmation modal. The expand button is highlighted with a red box](../assets/screenshots/flow-order-deploy-01.png)

![New work order screen made from an order line. The save button is highlighted with a red box](../assets/screenshots/flow-work-order-new-01.png)

### (In parallel) Design request

For a product with no drawing, a design request is raised at the quote stage, once the order is taken, or **standalone** with no link to either. **Work can only start once it has passed approval** (the steps are decided in [Approval settings](/manual/en/operations/configuration/approval-setting/user), and can vary by trigger, request kind and priority). Production makes the drawing, registers a version in [Drawings](/manual/en/operations/production/design-file/user) and completes the request. The product's latest drawing is replaced when that version is confirmed in Drawings (steps … [Standard flow (in parallel) design request](/manual/en/process/default-flow#design-request)).

Whether it is automatically a **revision** or a **new** one is decided by whether that product × ordering customer series already has a version (it can also be switched by hand); a revision requires a reason for the change.

**The drawing itself belongs to [Drawing](/manual/en/operations/production/design-file/user) (WD21).** The request is a "please make this" — the finished drawing is registered to Drawing as a version (a preview, the drawing data, and reference material bundled together into one version). Versions are counted per "product × ordering customer". A request cannot be completed until at least one deliverable has been registered.

![A design request that has not been started. The start button is highlighted with a red box](../assets/screenshots/flow-design-request-01.png)

## Document states

| Document | How the state moves |
|----------|----------------------|
| Price estimate | Draft → Confirmed → Registered |
| Quote | Draft → Issued (shown as "expired" automatically once past its valid-until date; whether the order was won is read from whether an order acceptance exists) |
| Order acceptance | Importing → Draft → Pending approval → Approved → Confirmed → Archived / Cancelled (with approval turned off it goes straight from Draft to Approved. Only a confirmed order acceptance can be cancelled, applied through a request → approval; with no cancellation approval steps it is applied as soon as it is requested) |
| Order line | Draft → Confirmed → In production → Partially shipped → Shipped (it becomes Shipped short of the ordered quantity when a delivery order uses「この出荷で注文明細を締める」(close the order lines with this shipment). Can only be cancelled via a request made per order acceptance) |
| Work order | Draft → Pending approval → Approved → In progress → Completed / Cancelled (for aborting, see [Production flow](/manual/en/process/production)) |
| Design request | Draft → Pending approval → Not started → In progress → Completed (sent back if the approval fails; can be cancelled before completion) |

## Where things tend to get stuck

**No unit price on the quote**
The price list has no row for that customer and that product. Build a price estimate, then a price list, then make the quote again.

**Cannot edit a price estimate you want to fix**
A price estimate's content is fixed when it is saved and cannot be edited in any status. Duplicate it and rework it as a new price estimate. This mechanism exists so that the amount on a past quote never changes afterward.

**The order's price differs from the quote**
An order acceptance's unit prices are checked against the price list, not the quote, and lines that differ show on the order acceptance screen. To accept the price on the customer's order document, enter「単価を上書き」(override the unit price); if the price list is out of date, fix the price list.

**The order acceptance does not move forward**
Check whether the approval request has completed, or whether the approver has finished approving. If the delivery method is direct to end user but the end user is unspecified, neither the approval request nor confirmation is possible — specify the end user before going on. Once it is approved, pressing「確定」(confirm) creates the order lines, and you can move on to the work order.

**The design request's "request approval" doesn't go through**
[Approval settings](/manual/en/operations/configuration/approval-setting/user) has no step at all registered for "Design request". Register a step before raising the request, or, if you do not use approval for it, turn off「[承認を使う](/manual/en/operations/configuration/approval-setting/user#approval-policy)」(use approval) (the request then becomes「未着手」(not started) at once).

**Cannot complete a design request**
The drawing for that request is not yet registered to [Drawing](/manual/en/operations/production/design-file/user). Register it from「設計図に登録」(register to drawing) on the request screen (the product and the ordering customer are filled in from the request).

## Related pages

- Following a single order from start to finish … [Standard flow](/manual/en/process/default-flow)
- How to operate each app and what each field means … **Operations › Sales** on the left
- Next flow … [Production flow](/manual/en/process/production)
- New to the system … [Getting started](/manual/en/start)
