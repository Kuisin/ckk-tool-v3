---
title: "Purchase Request — User Manual"
description: "An app for asking your company to buy a material. After your manager approves it, it turns into a purchase order."
screenshots: [purchase-request-list-01, purchase-request-new-01, purchase-request-detail-02, purchase-request-detail-01, purchase-request-convert-01]
---
This app is for making a **購買依頼** (purchase request) — a way of asking your company to buy a material for you. The operation code is `PR11`.

> ⚠️ This app is still being prepared, so it may not appear on the live system yet. If you cannot find it, please ask the person in charge at your company.

> This app belongs to … [Purchasing flow](/manual/en/process/purchasing)

## What you can do with this app

- You can ask for a material by writing only "what, where to, how many, and by when".
- **You do not write prices or suppliers.** The person who places the order decides those after the request is approved.
- You can check whether your request is still pending approval or already approved.
- With one button, an approved request becomes a [material purchase order](/manual/en/operations/purchasing/purchase-order/user).
- Use it when a material is running low and you want to buy more.

## Words used on this page

- **明細** (line item) … one line inside a request. It says "which material, how many".
- **素材** (material) … the bar stock and other raw material used in machining. You pick one that is already registered in the [material master](/manual/en/operations/masters/material/user).
- **入荷先拠点** (receiving site) … the site (plant or business location) that will receive the material.
- **希望納期** (requested delivery date) … the date by which you want the material.
- **承認** (approval) … your manager agreeing to the request. Without it, the request cannot become an order.
- **差し戻し** (sent back) … your manager returning the request to you and asking you to fix something.

## Before you start

- The **material you want must be registered in the [material master](/manual/en/operations/masters/material/user)**. You cannot choose a material that is not registered.
- If you want to name a receiving place, that **[site](/manual/en/operations/organization/plant/user) must be registered**.
- You need purchasing permission to create and edit requests. If the buttons do not appear, please ask the person in charge at your company.

## The order in which a request moves along

A purchase request moves along in this order. The coloured badge on the screen tells you where it is now.

```mermaid
flowchart TD
  draft("下書き<br/>Draft"):::gray -->|"Request approval"| req("承認依頼中<br/>Pending approval"):::yellow
  req -->|"Approve"| appr("承認済<br/>Approved"):::blue
  appr -->|"Convert to purchase order"| ord("発注済<br/>Ordered"):::violet
  req -->|"Send back"| rej("差し戻し<br/>Sent back"):::red
  rej -.->|"Fix and resubmit"| req
  appr -.->|"Withdraw"| can("キャンセル<br/>Cancelled"):::red
```

1. **下書き** (draft) … you have only created it. You can change it as often as you like.
2. **承認依頼中** (pending approval) … you are waiting for your manager's answer. You cannot change it during this time.
3. **承認済** (approved) … it was accepted. It can now become a purchase order.
4. **発注済** (ordered) … it has become a purchase order. From here the work continues in [material purchase order](/manual/en/operations/purchasing/purchase-order/user).

If your manager returns it, it becomes "**差し戻し**" (sent back). If you withdraw it, it becomes "**キャンセル**" (cancelled).

## How to read the screen

When you open the app, you see a list of the purchase requests made so far.

![Purchase request list](../../../assets/screenshots/purchase-request-list-01.en.png)

- **依頼番号** (request number) … a number starting with `PRQ-`. The system adds it for you.
- **状態** (status) … a coloured badge shows the current situation. Grey is 「下書き」 (draft), yellow is 「承認依頼中」 (pending approval), blue is 「承認済」 (approved), purple is 「発注済」 (ordered), and red is 「差し戻し」 (sent back) or 「キャンセル」 (cancelled).
- **主要素材** (main material) … the material on the first line. If there are more lines, it adds something like 「他 2 件」 (2 more).
- Type a request number, a requester, or a material code into the search box at the top to narrow down the list.
- If you handle documents of two or more of our companies, a small badge with the company code (for example `TSP`) appears next to the request number ([company badge](/manual/en/operations/organization/own-company/user#company-badge)).
- The 「状態」 (status) box on the right lets you show only the ones pending approval.
- Click a row to open the detail screen for that request.

## Creating a purchase request

1. Press 「**新規作成**」 (New) at the top right of the list screen.
2. Write why you need the material in 「**依頼理由**」 (reason for the request). You can also leave it blank and still save.
3. Click the 「**素材**」 (material) box on the line item, search by material code or name, and choose one.
4. Choose the site that will receive it in 「**入荷先拠点**」 (receiving site). You can also leave it blank and still save.
5. Enter how many pieces you need in 「**数量**」 (quantity).
6. Check 「**単位**」 (unit). When you choose the material, the unit from the material master is filled in automatically and cannot be changed.
7. Enter the date you want the material by in 「**希望納期**」 (requested delivery date). You may leave it blank.
8. To add another material, press 「**明細を追加**」 (Add line item) and repeat steps 3 to 7.
9. Finally, press 「**保存**」 (Save).

![New purchase request form](../../../assets/screenshots/purchase-request-new-01.png)

When you save, the request is registered as 「下書き」 (draft) and the detail screen opens.

> 💡 There is no price box on this screen. The supplier and the price are decided later, when the purchase order is made after approval.

## Asking for approval

Once you have checked the content, ask your manager to look at it.

1. Open the request screen.
2. Press 「**承認依頼**」 (Request approval) on the 「**承認依頼が必要です**」 (approval request needed) card near the top of the screen.

The status changes to 「**承認依頼中**」 (pending approval), and the request reaches the person who approves it. The same request also appears on the [pending list](/manual/en/operations/general/my-tasks/user) (`GT11`) screen.

> ⚠️ The approval steps are decided in [approval settings](/manual/en/operations/configuration/approval-setting/user) (`CA11`). If the purchase request approval flow has no steps, you cannot request approval (a message such as "the approval flow is not configured" is shown). Ask an administrator to set up the approval settings.

> 💡 If "use approval" is turned off for purchase requests in the approval settings, pressing 「**承認依頼**」 (Request approval) makes the request 「**承認済**」 (approved) straight away (the message 「**承認なしで承認済にしました**」 (approved without approval) is shown). You can then convert it to a purchase order.

![Purchase request pending approval](../../../assets/screenshots/purchase-request-detail-02.png)

While it is pending approval, you cannot change the content. If you need to change it, either press 「**キャンセル**」 (Cancel) from the 「**…**」 button (the one with three dots) and make it again, or ask your manager to send it back to you.

## Approving or sending back (for the approver)

Only the person who approves sees these buttons.

- If the content is fine, press 「**承認**」 (Approve). The status becomes 「承認済」 (approved).
- If something needs fixing, press 「**差し戻し**」 (Send back). A small window called 「差し戻しの確認」 (confirm send back) appears, so write your reason in 「**差し戻し理由**」 (reason for sending back) and press 「**差し戻す**」 (Send back).

> ⚠️ Please always write a reason for sending back. If you press the button with it empty, the screen shows 「**差し戻し理由を入力してください**」 (Please enter a reason for sending back).

A request that was sent back gets the status 「**差し戻し**」 (sent back), and the reason appears on the screen of the person who made it. They can fix the content and press 「承認依頼」 (Request approval) again. There is no need to make a new request.

## Turning it into a purchase order

An approved request becomes a purchase order, which is what you send to the supplier.

1. Open a request with the status 「承認済」 (approved).
2. Press 「**発注書へ変換**」 (Convert to purchase order).

![Approved purchase request](../../../assets/screenshots/purchase-request-detail-01.png)

3. A small window called 「発注書へ変換の確認」 (confirm conversion to purchase order) appears.
4. Choose the 「**仕入先**」 (supplier).
5. Press 「**変換する**」 (Convert).

![Confirm conversion to purchase order screen](../../../assets/screenshots/purchase-request-convert-01.png)

A [material purchase order](/manual/en/operations/purchasing/purchase-order/user) is created as a draft with the same line items, and you move to its screen. The purchase order uses the material master's unit as of the conversion. The request becomes 「**発注済**」 (ordered) and shows a link to the new purchase order number.

> 💡 On the new purchase order, **every unit price is 0 yen**. Please open 「編集」 (Edit) on the purchase order, enter the prices, and then request approval for the purchase order.

## Checking the content

The request screen has three tabs.

- **明細** (line items) … the list of material, receiving site, quantity, and requested delivery date.
- **概要** (overview) … the reason for the request and any notes.
- **履歴** (history) … a record of who changed what and when.

The 「手続き状況」 (procedure status) box shows how far the request has moved along — request → approval → conversion to purchase order — and who approved it and when. The material purchase order it turned into appears under 「次の書類へ」 (next document).

## Input fields

Every field on the purchase request screen. The **?** next to a field in the app links straight to its description here.

| Field | Required | What to enter |
|-------|----------|---------------|
| [Reason](#field-reason) | Optional | Why it is needed — the approver reads this |
| [Notes](#field-notes) | Optional | Notes for the whole request |
| [Material](#field-material) | Required | The material you want |
| [Receiving site](#field-plant) | Optional | Where it will be received |
| [Quantity](#field-quantity) | Required | How much you want |
| [Unit](#field-unit) | Automatic | The material master's unit (pieces, kg and so on) |
| [Requested date](#field-desired-date) | Optional | When you need it by |
| [Line notes](#field-item-notes) | Optional | Notes for that material only |

### Reason [#field-reason]

Why the material is needed. **The approver decides based on this**, so saying which product and which process step it is for saves a round trip.

### Notes [#field-notes]

Notes about the request as a whole. Anything specific to one material belongs in the line notes instead.

### Material [#field-material]

The material you want. If it is not in the list, register it first in [Materials](/manual/en/operations/masters/material/user).

### Receiving site [#field-plant]

The site that will receive the material. **It enters stock at the site you choose here**, so pick where it will actually be used. If it is not decided yet, you may leave it blank.

### Quantity [#field-quantity]

How much you want. The same quantity carries over to the purchase order.

### Unit [#field-unit]

Pieces, kg, m and so on. When you choose the material, the unit registered for it in the material master is filled in automatically (the field's note says 「**素材マスタの単位で登録します**」 (Registered in the material's unit)). The field is read-only and cannot be changed by hand. If you choose a different material, the unit is filled in again.

### Requested date [#field-desired-date]

The date you would like it by. **It is not a committed date** — the actual expected arrival is agreed with the supplier when the purchase order is created.

### Line notes [#field-item-notes]

Notes for that material only, such as asking for the same lot as last time.

## Questions and problems

**Q. The 「承認」 (Approve) and 「差し戻し」 (Send back) buttons do not appear.**
A. Only people in that step's approval group (or a stand-in for them) can approve. Instead of the buttons, the screen shows 「**◯◯ のメンバーのみ承認・差し戻しできます**」 with the group name (Only members of that group can approve or send back).

**Q. The 「編集」 (Edit) button does not appear.**
A. You can only change a request while it is 「下書き」 (draft) or 「差し戻し」 (sent back). You cannot change it while it is pending approval, approved, or ordered. If you try anyway, the screen shows 「**下書き・差し戻しの購買依頼のみ編集できます**」 (Only draft or sent-back purchase requests can be edited).

**Q. I see 「明細を1件以上追加してください」 (Please add at least one line item) and cannot save.**
A. There is no material line at all. Choose a material in 「素材」 and press 「保存」 (Save) again.

**Q. I see 「素材を選択してください」 (Please select a material).**
A. The 「素材」 (material) box on the line item is empty. Click the box, search by material code or name, and choose from the list. Just typing the text does not count as choosing.

**Q. I want to withdraw a request.**
A. Before it becomes a purchase order (draft, pending approval, approved, or sent back), you can choose 「**キャンセル**」 (Cancel) from the 「**…**」 button at the top right of the screen. You must enter a reason. After it has become a purchase order, it cannot be withdrawn.

**Q. I cannot find a box for the price.**
A. A purchase request has no price box. You enter the price after it becomes a [material purchase order](/manual/en/operations/purchasing/purchase-order/user).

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
