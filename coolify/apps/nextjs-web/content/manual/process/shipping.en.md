---
title: "Shipping Flow"
description: "A reference covering the flow from sending out finished products with a delivery order, through issuing the delivery note, until it is delivered, focused on branches and each document's states."
screenshots:
  [
    flow-delivery-order-01,
    flow-delivery-order-confirm-01,
    flow-delivery-order-ship-01,
    flow-delivery-note-01,
    flow-delivery-note-delivered-01,
  ]
---

A page covering the flow from sending out finished products, through issuing the delivery note, until it is delivered. It is where you check "what stage things are at now, and who does what next", the dispatch / stock storage **branch**, and each **document's states**. The basic steps to operate belong to [Standard flow](/manual/en/process/default-flow).

```video
process-shipping
```

## Overall flow

![Shipping — from delivery order to delivery](../assets/diagrams/flow-shipping.en.svg)

The full list of each step's branches and the app to use is in [Business Flow](/manual/en/business-flow#shipping).

## Stage-by-stage roles and apps

| Stage | What happens | Role | App used |
|-------|--------------|------|----------|
| (Entry) Check what is waiting to ship | Check the order lines that are finished but not yet on a delivery order | Shipping | [Pending shipments](/manual/en/operations/shipping/pending-shipment/user) (`DO21`) |
| 1. Make the delivery order | Choose the order acceptance, and decide the lines and lots to send | Shipping | [Delivery order](/manual/en/operations/shipping/delivery-order/user) (`DO11`) |
| 2. Confirm | Confirm the content. **The delivery note is made automatically here** (if a quantity variance needs approval, get it approved first) | Shipping | [Delivery order](/manual/en/operations/shipping/delivery-order/user) (`DO11`) |
| 3. Ship | Actually send it out. Dispatch reduces stock; stock storage adds it to stored stock | Shipping | [Delivery order](/manual/en/operations/shipping/delivery-order/user) (`DO11`) |
| 4. Check the delivery note | Check the content of the automatically-made delivery note (destination, whether prices are shown). It is issued the moment it is created, and there is no action to correct it | Shipping | [Delivery note](/manual/en/operations/shipping/delivery-note/user) (`DN11`) |
| 5. Deliver | Print the PDF and enclose it, and set it to delivered once it arrives | Shipping | [Delivery note](/manual/en/operations/shipping/delivery-note/user) (`DN11`) |

## What happens at each stage

### 1–3. Delivery order

Choosing an **order acceptance** fills in the order lines that can be shipped, grouped per line, with the quantity filled in automatically from the work order's finished quantity. The **lot** to send can be chosen per group. A lot is the same as the work order number, and this is what records which manufactured portion was sent. Also choose the from site (lines with no lot chosen **are taken from that site's stock**). You cannot ship more than what remains on the order unless the work order allows quantity variance, and when it is less than the remainder a "partial shipment" confirmation appears. Lines from several order acceptances can be put on one delivery order only when they share **the same customer, the same ship-to and the same delivery method** — choosing a combination that does not meet the conditions shows the reason on the spot (steps … [Standard flow §9](/manual/en/process/default-flow#stage-9)).

**The variance branch** — how a delivery of a different quantity from the order is handled is decided in three places. Whether a variance may be shipped at all is set on the **work order**; how far off the customer accepts, and whether approval is required before confirming, are set on the **business partner master**; and whether to finish the line short is the delivery order's「**この出荷で注文明細を締める**」(close the order lines with this shipment) (without it, the rest becomes a partial shipment to send later on another delivery order; closing short also needs the work order's permission). When approval is required, pressing confirm sends an approval request and the delivery order stays a draft. Once every step has approved, press confirm again. If「承認を使う」(use approval) is switched off in the approval settings, or no step is set up, it is confirmed without approval.

For dispatch, also choose the **billing unit price** (keep the unit price from the order, or re-read the price list for the quantity actually delivered). The unit price at confirmation is fixed on the delivery note and invoice, and does not move if the price list is changed later. **Extra charges** such as shipping are copied to the delivery order from the plan entered on the work order. What gets billed are the delivery order's rows, and they can be changed only while it is a draft.

**Regrind** lines are shipments that return tools the customer left with us. The lot is chosen from the customer's consigned stock, and they cannot be stock storage.

![New delivery order screen. The order acceptance selection field is highlighted with a red box](../assets/screenshots/flow-delivery-order-01.png)

**The type branch** — there are two types.

- **Dispatch** … sent to the customer. Goes on to the delivery note and billing
- **Stock storage** … the spare portion that was made, kept in-house. Does not go on to billing

Shipping a dispatch after confirming reduces stock, and the order line's state changes to「一部出荷」(partially shipped) or「出荷済」(shipped) (shipped once the ordered quantity is reached, or when "close" is ticked). Stock storage is added to the from site's stored stock, and the order line's state does not change. Pressing ship counts the stock first and shows any shortfall — you can still ship, in which case stock goes negative (fix it with a stock take or a manual stock movement). A draft delivery order can be cancelled (the delivery order is deleted). Once confirmed it cannot be cancelled. If the customer sends back goods from a shipped dispatch,「返品を記録」(record a return) puts up to the shipped quantity back into the same lot at the from site (the delivery order's and order line's states and billing do not move).

![Delivery order confirm modal. The confirm button is highlighted with a red box](../assets/screenshots/flow-delivery-order-confirm-01.png)

![Actions menu of a confirmed delivery order. Shipped is highlighted with a red box](../assets/screenshots/flow-delivery-order-ship-01.png)

### 4–5. Delivery note

**You do not make a delivery note — it is already made automatically the moment the delivery order is confirmed.** How many copies are made is decided by the delivery method of the lines on the delivery order (every line on a delivery order shares the same delivery method, so there is exactly one for the whole document).

- **Standard delivery** … **one copy**, addressed to the customer, with prices shown
- **Direct to end user** … **a set of two**. The one **without** prices shown goes to the end user (the party who receives it enclosed with the goods), and the one **with** prices shown goes to the customer (the party in the billing relationship)

Splitting into two for direct delivery is so that no path exists at all by which a priced document reaches the end user. Opening or downloading a direct-delivery delivery note with prices shown puts a confirmation in between, and a warning also appears at the top of the screen. **A delivery order for stock storage does not make a delivery note** (since it is outside the billing flow).

How many delivery notes are made, as a diagram:

```mermaid
flowchart TD
  conf["Confirm the delivery order"] --> kind{"Type"}
  kind -->|"Stock storage"| none["No delivery note is made"]
  kind -->|"Dispatch"| method{"Delivery method"}
  method -->|"Standard delivery"| one["One copy<br/>to the customer, with prices shown"]
  method -->|"Direct to end user"| two["A set of two"]
  two --> eu["Without prices shown<br/>→ end user"]
  two --> cu["With prices shown<br/>→ customer"]
```

The destination (end user) is decided from the order line's own end user field (choosing direct to end user on the line makes the end user required). Only order lines with **the same end user** can be bundled into one delivery order, and this is also a condition that lets the automatic creation settle on a single destination.

The delivery note that is made is **issued at that moment**, and there is no action on the delivery note side to correct its content (the delivery method, end user, whether prices are shown, quantity and unit price are all carried over from the order line and the delivery order). If there is a mistake, start over from the correct order acceptance and delivery order. The PDF can be viewed right away. Once it arrives, set it to「納品済」(delivered) (this is refused until the delivery order is「出荷済」(shipped)). What [Billing flow](/manual/en/process/billing) picks up is dispatches that are「出荷済」(shipped), whether or not the delivery note has been set to delivered (steps … [Standard flow §10](/manual/en/process/default-flow#stage-10)).

![Delivery note tab of a confirmed delivery order. The two automatically-created copies are listed](../assets/screenshots/flow-delivery-note-01.png)

![Actions menu of an issued delivery note. Mark as delivered is highlighted with a red box](../assets/screenshots/flow-delivery-note-delivered-01.png)

## Document states

| Document | How the state moves |
|----------|----------------------|
| Delivery order | Draft → Confirmed → Shipped (a variance needing approval goes through pending approval → approved while still a draft, then is confirmed. Only a draft can be cancelled) |
| Delivery note | Issued → Delivered (issued the moment it is created) |

## Where things tend to get stuck

**Cannot put a line from a different order acceptance on the same delivery order**
Only order lines with the same customer, the same ship-to and the same delivery method can be bundled into one delivery order. Make a separate delivery order for the ones that do not meet the conditions.

**Cannot choose the lot you want to send**
Only lots of **completed work orders** linked to that order line, with goods actually in stock, can be chosen (WIP and anything left with a subcontractor are excluded). To use a lot made for another order, first link it to this order line with a from-stock work order. Look up where the stock is in [Inventory](/manual/en/operations/inventory/inventory-management/user).

**Stock does not decrease**
Check whether the delivery order has stopped at「確定」(confirmed). Stock decreases when the shipment is recorded.

**Don't want amounts on the delivery note**
Whether prices are shown is decided by the delivery method of the lines on the delivery order and cannot be changed on the delivery note side. For direct to end user, one copy without amounts is made automatically for the end user, so hand over that one. Standard delivery gets just one copy, with prices shown.

**No delivery note has been made**
Check whether the delivery order has been confirmed (the delivery note is made at the same time as confirmation). A delivery order of type「在庫保管」(stock storage) does not make a delivery note.

**It does not show up in billing**
The delivery order may not have reached「出荷済」(shipped) yet, or its type may be「在庫保管」(stock storage).

## Related pages

- Following a single order from start to finish … [Standard flow](/manual/en/process/default-flow)
- How to operate each app and what each field means … **Operations › Shipping** on the left
- Previous flow … [Production flow](/manual/en/process/production)
- Next flow … [Billing flow](/manual/en/process/billing)
