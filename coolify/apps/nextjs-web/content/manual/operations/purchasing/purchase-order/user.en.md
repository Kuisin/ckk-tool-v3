---
title: "Material Purchase Order — User Manual"
description: "An app for ordering material from a supplier. You order it after approval, and record it right up to the point where it arrives and goes into stock."
screenshots: [purchase-order-list-01, purchase-order-new-01, purchase-order-detail-02, purchase-order-detail-01, purchase-order-complete-01, purchase-order-attachments-01]
---
This app is for making a **素材発注書** (material purchase order), which is how you order material from a supplier. The operation code is `PO11`.

> ⚠️ This app is still being prepared, so it may not appear on the live system yet. If you cannot find it, please ask the person in charge at your company.

> This app belongs to … [Purchasing flow](/manual/en/process/purchasing)

## What you can do with this app

- You can write which supplier, which material, how many pieces, and at what price.
- You can place the order after your manager has given **承認** (approval).
- Once you place the order, the material appears as "arriving soon" on its [stock screen](/manual/en/operations/inventory/inventory-management/user).
- When the material arrives, you record the receipt on the purchase order screen and it **goes into stock automatically**. If it arrives in several deliveries, 「**分割入荷**」 (Partial receipt) records just the part that arrived.
- You can **read a supplier's quote or order acknowledgement with AI** to fill in the purchase order.
- You can keep copies of order forms and delivery notes attached to the purchase order.

## Words used on this page

- **明細** (line item) … one line inside the purchase order. It says "which material, how many, at what price".
- **仕入先** (supplier) … the company you buy the material from.
- **入荷先拠点** (receiving site) … the site (plant or business location) that will receive the material.
- **入荷予定日** (expected arrival date) … the date the material is expected to arrive.
- **入荷** (arrival) … the material actually arriving.
- **証憑** (supporting document) … papers you may want to look at later, such as a copy of the order form or the delivery note.

## Before you start

- The **material you want must be registered in the [material master](/manual/en/operations/masters/material/user)**.
- The **supplier must be registered in the [business partner master](/manual/en/operations/masters/business-partner/user)**. You cannot choose a company that is not registered.
- You need purchasing permission to create, edit, and place orders. If the buttons do not appear, please ask the person in charge at your company.

## The order in which a purchase order moves along

A material purchase order moves along in this order. The coloured badge on the screen tells you where it is now.

```mermaid
flowchart TD
  draft("下書き<br/>Draft"):::gray -->|"Request approval"| req("承認依頼中<br/>Pending approval"):::yellow
  req -->|"Approve"| appr("承認済<br/>Approved"):::blue
  appr -->|"Order"| ord("発注済<br/>Ordered"):::violet
  ord -->|"Partial receipt (part only)"| ord
  ord -->|"Receiving complete / partial receipts reach full qty"| recv("入荷完了<br/>Received"):::green
  ord -.->|"Close without receiving"| recv
  req -.->|"Send back"| draft
  appr -.->|"Withdraw"| can("キャンセル<br/>Cancelled"):::red
```

1. **下書き** (draft) … you have only created it. This is the only time you can change it.
2. **承認依頼中** (pending approval) … you are waiting for your manager's answer.
3. **承認済** (approved) … it was accepted. You can now order from the supplier.
4. **発注済** (ordered) … you have ordered from the supplier. Now you wait for the material.
5. **入荷完了** (receiving complete) … the material arrived and went into stock (an order closed because the rest will not come also ends here).

Before you place the order, you can still withdraw it and make it 「**キャンセル**」 (cancelled).

## How to read the screen

When you open the app, you see a list of the material purchase orders made so far.

![Material purchase order list](../../../assets/screenshots/purchase-order-list-01.en.png)

- **発注番号** (order number) … a number starting with `PO-`. The system adds it for you.
- **状態** (status) … a coloured badge shows the current situation. Grey is 「下書き」 (draft), yellow is 「承認依頼中」 (pending approval), blue is 「承認済」 (approved), purple is 「発注済」 (ordered), green is 「入荷完了」 (receiving complete), and red is 「キャンセル」 (cancelled).
- Type an order number or a supplier name into the search box at the top to narrow down the list.
- The 「**状態**」 (status) box on the right lets you show, for example, only the ordered ones.
- If you handle documents of two or more of our companies, a small badge with the company code (for example `TSP`) appears next to the order number ([company badge](/manual/en/operations/organization/own-company/user#company-badge)).
- Click a row to open the detail screen for that purchase order.

## Creating a material purchase order

There are three ways to make one.

### Way 1: create it from scratch

1. Press 「**新規作成**」 (New) at the top right of the list screen.
2. Choose the 「**仕入先**」 (supplier). You must choose one.
3. Enter the 「**発注日**」 (order date). You may leave it blank.
4. Click the 「**素材**」 (material) box on the line item, search by material code or name, and choose one.
5. Choose the site that will receive it in 「**入荷先拠点**」 (receiving site). You may leave it blank.
6. Enter the 「**数量**」 (quantity). The 「**単位**」 (unit) is filled in from the material master when you choose the material, and cannot be changed.
7. Enter the price for one piece in 「**単価**」 (unit price).
8. Enter the date the material should arrive in 「**入荷予定日**」 (expected arrival date). You may leave it blank.
9. To add another material, press 「**明細を追加**」 (Add line item) and repeat steps 4 to 8.
10. Finally, press 「**保存**」 (Save).

![New material purchase order form](../../../assets/screenshots/purchase-order-new-01.png)

The amount (quantity × unit price) and the total are shown automatically as you type. You do not need a calculator.

> 💡 If you leave 「発注日」 (order date) blank, the day you press 「発注」 (Order) later becomes the order date automatically.

### Way 2: convert a purchase request

If a [purchase request](/manual/en/operations/purchasing/purchase-request/user) has been approved, you can create the purchase order from 「**発注書へ変換**」 (Convert to purchase order) on its screen. The material, quantity, and site are carried over, but **the unit prices stay at 0 yen**. Please enter the prices from 「編集」 (Edit) while it is still a draft.

### Way 3: read a supplier's document with AI

If you have the supplier's quote, order acknowledgement or a copy of the purchase order, the 「**AI で読み取る**」 (Read with AI) panel at the top of the new screen saves typing.

1. Press 「**新規作成**」 (New) and choose the document (PDF or image) in the 「**AI で読み取る**」 (Read with AI) panel. One document at a time.
2. Press 「**AI で読み取る**」 (Read with AI). Reading can take about a minute.
3. The supplier, order date and line items (material, quantity, unit, unit price, expected date) that were read are shown. For lines whose material could not be identified, pick it from the candidates.
4. Press 「**フォームに反映**」 (Fill in the form) to copy the content into the purchase order form below.
5. Check and correct the content, then press 「**保存**」 (Save).

Reading alone saves nothing. When you save, the document you read is attached automatically to the purchase order's 「**証憑**」 (supporting documents) tab as 「**取込元（原本）**」 (source original). The system remembers the material names you picked, so the next document in the same supplier's format is matched more easily.

## Asking for approval

1. Open the purchase order screen.
2. Press 「**承認依頼**」 (Request approval) on the 「**承認依頼が必要です**」 (approval request needed) card near the top of the screen.

![Draft material purchase order](../../../assets/screenshots/purchase-order-detail-02.png)

The status changes to 「**承認依頼中**」 (pending approval), and the request reaches the person who approves it. The same request also appears on the [pending list](/manual/en/operations/general/my-tasks/user) (`GT11`) screen.

> ⚠️ The approval steps are decided in [approval settings](/manual/en/operations/configuration/approval-setting/user) (`CA11`). If the material purchase order approval flow has no steps, you cannot request approval (a message such as "the approval flow is not configured" is shown). Ask an administrator to set up the approval settings.

> 💡 If "use approval" is turned off for material purchase orders in the approval settings, pressing 「**承認依頼**」 (Request approval) makes the order 「**承認済**」 (approved) straight away (the message 「**承認なしで承認済にしました**」 (approved without approval) is shown). You can then place the order.

## Approving or sending back (for the approver)

Only the person who approves sees these buttons.

- If the content is fine, press 「**承認**」 (Approve). The status becomes 「承認済」 (approved).
- If something needs fixing, press 「**差し戻し**」 (Send back), write your reason in 「**差し戻し理由**」 (reason for sending back), and press 「**差し戻す**」 (Send back).

A purchase order that was sent back returns to 「**下書き**」 (draft). The person who made it can fix the content and press 「承認依頼」 (Request approval) again.

## Ordering from the supplier

1. Open a purchase order with the status 「承認済」 (approved).
2. Press 「**発注**」 (Order).
3. A small window called 「発注の確認」 (confirm order) appears, so press 「**発注する**」 (Place order).

The status becomes 「**発注済**」 (ordered). From this moment, the material you ordered is shown as "arriving soon" on the [stock screen](/manual/en/operations/inventory/inventory-management/user).

## Recording that the material has arrived

**Always record arrivals of ordered material on this purchase order screen.** A purchase order with the status 「発注済」 (ordered) has three buttons, one for each way the material can arrive.

| Button | When to use it | What happens |
|------|------|------|
| **入荷完了** (Receiving complete) | Everything remaining has arrived | Receives all the unreceived quantity at once and marks the order received |
| **分割入荷** (Partial receipt) | Only part has arrived | Receives just the quantity that arrived this time, per line item. Once every line reaches its ordered quantity, the order becomes received automatically |
| **未入荷のまま完了** (Close without receiving) | The rest will not come (e.g. the supplier is out of stock) | Marks the order received without receiving anything. A reason is required |

> ⚠️ Do not register arrivals of ordered material with 「新規作成」 (New) or 「納品書から登録」 (From a delivery note) in [material receipt](/manual/en/operations/purchasing/material-receipt/user) (`PO21`). Receipts registered there are **not linked to the purchase order**, so the order's remaining quantity does not go down, and pressing 「入荷完了」 (Receiving complete) later **puts the same material into stock a second time**. The material receipt screen is only for material bought without a purchase order (direct purchases).

### When everything has arrived (receiving complete)

1. Open a purchase order with the status 「発注済」 (ordered).
2. Press 「**入荷完了**」 (Receiving complete).

![Ordered material purchase order](../../../assets/screenshots/purchase-order-detail-01.png)

3. A small window called 「入荷完了の確認」 (confirm receiving complete) appears.
4. Check the content and press 「**入荷完了にする**」 (Mark as receiving complete).

![Confirm receiving complete screen](../../../assets/screenshots/purchase-order-complete-01.png)

All the quantity that had not arrived yet is treated as arrived, and it is added to the material stock at the receiving site. At the same time, a [material receipt](/manual/en/operations/purchasing/material-receipt/user) record is created automatically, and the person who requested it and the person who made it are notified.

> ⚠️ Please do not use this when only part of the order has arrived. 「入荷完了」 (Receiving complete) handles all the remaining quantity at once. Use 「**分割入荷**」 (Partial receipt) below instead.

### When only part has arrived (partial receipt)

1. Open a purchase order with the status 「発注済」 (ordered).
2. Press 「**分割入荷**」 (Partial receipt).
3. For each line item, enter the quantity that arrived this time. Lines left at 0 are not received.
4. When you confirm, just that quantity is added to the material stock at the receiving site, and a [material receipt](/manual/en/operations/purchasing/material-receipt/user) record linked to the purchase order is created automatically.

You may record it in as many parts as you need. When every line item reaches its ordered quantity, the purchase order becomes 「**入荷完了**」 (receiving complete) automatically. **You cannot receive more than the ordered quantity** (it is refused per line item).

### When the rest will not come (close without receiving)

Use this when it is decided that the remaining quantity will not arrive, for example because the supplier is out of stock.

1. Open a purchase order with the status 「発注済」 (ordered).
2. Press 「**未入荷のまま完了**」 (Close without receiving).
3. Write the 「**締め切る理由**」 (reason for closing) — it is required — and confirm.

The purchase order becomes 「**入荷完了**」 (receiving complete), but the unreceived quantity **does not go into stock** and drops out of the expected receipts. What has already arrived stays as it is. This cannot be undone.

From 「発注済」 (ordered) onwards, each line item shows how many pieces have arrived so far, like 「**入荷済 20**」 (20 received).

## Keeping documents attached

You can keep copies of order forms and delivery notes together with the purchase order.

1. Open the 「**証憑**」 (supporting documents) tab on the purchase order screen.
2. Press 「**アップロード**」 (Upload) and choose a file.
3. A screen called 「証憑のアップロード」 (upload supporting document) appears. If you like, write something such as "copy of order form" in 「**ラベル（任意）**」 (label, optional).
4. Press 「**アップロード**」 (Upload).

![Supporting documents tab](../../../assets/screenshots/purchase-order-attachments-01.png)

You cannot attach files before approval. If you open the tab before approval, the screen shows 「**証憑の添付は承認後（承認済・発注済・入荷完了）に可能になります**」 (Supporting documents can be attached after approval — approved, ordered, or receiving complete).

## Checking the content

The purchase order screen has four tabs.

- **明細** (line items) … the list of material, quantity, unit price, and amount. The total is shown at the bottom.
- **証憑** (supporting documents) … the list of files you attached.
- **概要** (overview) … the notes.
- **履歴** (history) … a record of who changed what and when.

A purchase order made from a purchase request shows a link to the original request number near the top, as 「**変換元（購買依頼）**」 (converted from — purchase request).

## Input fields

Every field on the material purchase order screen. The **?** next to a field in the app links straight to its description here.

| Field | Required | What to enter |
|-------|----------|---------------|
| [Supplier](#field-supplier) | Required | Who you are buying from |
| [Order date](#field-order-date) | Optional | The date of the order |
| [Notes](#field-notes) | Optional | Notes for the whole order |
| [Material](#field-material) | Required | The material being ordered |
| [Receiving site](#field-plant) | Optional | Where it will be received |
| [Quantity](#field-quantity) | Required | How much to order |
| [Unit](#field-unit) | Required | Pieces, kg and so on |
| [Unit price](#field-unit-price) | Required | Price per unit |
| [Expected arrival](#field-expected-date) | Optional | When it is due |
| [Line notes](#field-item-notes) | Optional | Notes for that material only |

### Supplier [#field-supplier]

Who you are buying the material from. If they are not listed, register them in the [business partner master](/manual/en/operations/masters/business-partner/user).

### Order date [#field-order-date]

The date of the order. You may leave it blank — when it is empty, the day you press 「発注」 (Order) is filled in automatically.

### Notes [#field-notes]

Notes about the order as a whole. Anything specific to one material belongs in the line notes.

### Material [#field-material]

The material being ordered. If the order was created from a purchase request, the request's contents are carried over.

### Receiving site [#field-plant]

The site that receives the material. **Recording the arrival increases stock at this site.** If it is not decided yet, you may leave it blank.

### Quantity [#field-quantity]

How much to order. **Arrivals can be recorded in parts** when the delivery arrives across several shipments.

### Unit [#field-unit]

Pieces, kg, m and so on. Choosing the material fills in the unit registered in the material master. This box cannot be changed.

### Unit price [#field-unit-price]

The price per unit. **This amount is used as the reference material price in trial estimates**, so enter the real transaction price.

### Expected arrival [#field-expected-date]

The date the material is due, as agreed with the supplier.

### Line notes [#field-item-notes]

Notes for that material only. Notes about the whole order go in the notes field above.

## Questions and problems

**Q. The 「編集」 (Edit) button does not appear.**
A. You can only change a purchase order while it is 「下書き」 (draft). Once approval has been requested, you cannot change it. If you try anyway, the screen shows 「**下書きの素材発注書のみ編集できます**」 (Only material purchase orders that are drafts can be edited). If you need to change it, ask the approver to send it back to you.

**Q. The 「承認」 (Approve) and 「差し戻し」 (Send back) buttons do not appear.**
A. Only people in that step's approval group (or a stand-in for them) can approve. Instead of the buttons, the screen shows 「**◯◯ のメンバーのみ承認・差し戻しできます**」 with the group name (Only members of that group can approve or send back).

**Q. I see 「仕入先を選択してください」 (Please select a supplier) and cannot save.**
A. The supplier is still empty. Click the 「仕入先」 (supplier) box and choose a company from the list.

**Q. I want to cancel an order that has already been placed.**
A. 「発注済」 (ordered) and 「入荷完了」 (receiving complete) cannot be cancelled. You can only cancel before the order is placed (draft, pending approval, or approved). If you try anyway, the screen shows 「**発注前の素材発注書のみキャンセルできます**」 (Only material purchase orders before ordering can be cancelled).

**Q. The material arrived in several deliveries.**
A. Press 「**分割入荷**」 (Partial receipt) on this purchase order and record just the part that arrived. When every line item reaches its ordered quantity, the order becomes received automatically. Do not register it in [material receipt](/manual/en/operations/purchasing/material-receipt/user): those receipts are not linked to the purchase order and the material would later go into stock twice.

**Q. The rest of the material is not coming.**
A. Press 「**未入荷のまま完了**」 (Close without receiving), write the reason, and close the order. The unreceived quantity does not go into stock and drops out of the expected receipts. Pressing 「入荷完了」 (Receiving complete) instead would put the missing quantity into stock.

**Q. I see a message that the approval flow is not configured and cannot request approval.**
A. The material purchase order approval flow has no steps. Ask an administrator to create the steps in [approval settings](/manual/en/operations/configuration/approval-setting/user) (`CA11`).

**Q. I see 「未入荷の明細がありません」 (There are no line items still to arrive).**
A. All the quantity is already treated as arrived. There is nothing left to do on this purchase order.

**Q. I see 「明細（…）の単位が素材マスタの単位（…）と一致しません」 (the line's unit does not match the material master's unit) and cannot save.**
A. This happens on a purchase order converted from a purchase request, when the unit chosen in the request differs from the material master's unit. Delete that line and add the same material again with 「**明細を追加**」 (Add line). The material master's unit is filled in again.

<!-- permissions:start -->
## Permissions required

Using this screen requires the **Purchasing** (`purchase_order`) permission.

| What you want to do | Permission needed |
| --- | --- |
| Open the screen, view lists and details | Purchasing — View |
| Add, change or delete | Purchasing — Create / Edit / Delete |

Viewing only needs *View*. Where a screen offers adding, changing or deleting, each of those needs its matching permission.

Permissions come through roles. If something is missing, ask an administrator.

For the whole picture see [Permissions and roles](../../../permissions).
<!-- permissions:end -->
