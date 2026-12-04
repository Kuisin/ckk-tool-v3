---
title: "Order Acceptance — User Manual"
description: "An app that reads the order form sent by the customer, lets you check it, and takes you through to making the order lines."
screenshots: [order-acceptance-list-01, order-acceptance-new-01, order-acceptance-detail-01, order-acceptance-detail-03, order-acceptance-detail-02, order-acceptance-deploy-01]
---
The computer reads the order form sent by the customer (a PDF or a scanned image) by itself. You then check the contents, and go on to make the **注文明細 (order lines)**. The operation code is `SO11`.

> ⚠️ This app is still in trial release. The screens and the steps may change later.

> This app belongs to … [Sales flow](/manual/en/process/sales)

## What you can do with this app

- Load the order form file, and it is registered with **the customer name, the items and the number of pieces already filled in**.
- You can check what was read with your own eyes and correct it before moving on.
- The unit price is filled in from the [price list](/manual/en/operations/sales/price-list/user). Only when you accept the order at a different price do you turn on「単価を上書き」(override the unit price) on that row and set it yourself.
- If a row differs from the price list **without** an override, **the screen tells you**.
- After you get your manager's approval, you can make the **注文明細 (order lines)** all at once — one per line item.
- If there is no order form file, you can register it by typing it in.
- From a confirmed order acceptance you can go straight on to **creating the delivery order**.
- When an order is withdrawn, you can **request cancellation of the whole order acceptance** (it goes through approval).

Use this when an order form arrives from a customer by fax or email.

## Words used on this page

- **注文請書 (order acceptance)** … the record of one order received from a customer. This is what this app handles.
- **注文明細 (order line)** … the internal slip made for each line item of an order acceptance. It is the basis for manufacturing and shipping.
- **明細 (line item)** … one row inside the order. It says which product and how many pieces.
- **注文確定 (confirm)** … the action of making the order lines from an order acceptance all at once.
- **価格差異 (price difference)** … when the unit price on a row that has no override differs from the price on the price list.
- **単価を上書き (override the unit price)** … taking that row's unit price off the price list and setting it yourself. It is a deliberate price, so it is not a price difference (the approver still sees it).
- **取込中 (importing) / 下書き (draft) / 承認依頼中 (pending approval) / 承認済 (approved) / 確定 (confirmed) / アーカイブ (archived) / キャンセル (cancelled)** … where the order acceptance stands now.

## Before you start

- The customer must be registered in the [business partner master](/manual/en/operations/masters/business-partner/user). Without it, the customer stays 「未特定」(not identified) even after reading the form.
- The ordered [product](/manual/en/operations/masters/product/user) must be registered in the product master.
- Having a [price list](/manual/en/operations/sales/price-list/user) makes checking the unit price easier, but you can go on without one.
- Only people in the approval group can approve or send back.

## Reading the screen

When you open the app, you see the list of the order forms that have been imported.

![Order acceptance list screen](../../../assets/screenshots/order-acceptance-list-01.en.png)

- **番号 (number)** … a number starting with `ORD-`. It is added automatically when the form is imported. People who handle documents of two or more own companies see the issuing company's code (for example `TSP`) as a small badge next to the number ([Issuing company badge](/manual/en/operations/organization/own-company/user#company-badge)).
- **取込元 (source)** … how it was registered. It is one of 「監視フォルダ」(watched folder), 「優先取込」(priority import) or 「手入力」(typed in).
- **顧客 (customer)** … rows with an orange 「未特定」(not identified) badge have no customer decided yet.
- **状態 (status)** … a colored badge shows where it stands now.
- **エラー (error)** … a red 「抽出失敗」(reading failed) badge means the reading did not work. An orange 「再試行中」(retrying) badge means the system is reading it again by itself — just wait. Hover the badge to see the cause and what to do.
- The 「監視フォルダ取込」(watched folder import) badge at the top of the screen tells you whether automatic importing is available.
- While a row is still being read, the screen refreshes itself every 30 seconds.

The status moves as follows.

```mermaid
flowchart TD
  imp("取込中<br/>Importing"):::gray -->|"Reading finished"| draft("下書き<br/>Draft"):::blue
  draft -->|"Request approval"| req("承認依頼中<br/>Pending approval"):::yellow
  req -->|"Approve"| appr("承認済<br/>Approved"):::green
  appr -->|"Confirm"| confd("確定<br/>Confirmed"):::teal
  confd -->|"Archive (optional)"| arch("アーカイブ<br/>Archived"):::dark
  req -.->|"Send back"| draft
  confd -.-> ol["Order lines are created"]
  confd -.->|"Cancellation request approved"| can("キャンセル<br/>Cancelled"):::red
```

## Importing an order form (four ways)

The four ways in, as a diagram:

```mermaid
flowchart TD
  mail["1. Receive it by email<br/>(automatic)"] --> imp("取込中<br/>Importing"):::gray
  folder["2. Put the file in the set folder<br/>(automatic)"] --> imp
  pick["3. Choose a file there and then<br/>「優先取込」"] --> imp
  imp -->|"The AI reads it"| draft("下書き<br/>Draft"):::blue
  manual["4. Type it in by hand<br/>「手入力で新規」"] --> draft
```

**1. Receive it by email (automatic)**

When a customer sends an order form to **order-intake@ckk-tool.co.jp**, it is imported **with no action from you**. It appears in the list within a few minutes.

- If one email carries three order forms, you get **three order acceptances** (one form = one record).
- Images embedded in the signature — company logos and the like — are not imported.
- The filename is prefixed with `mail_sender_`, so the list shows **where it came from**.
- Only **PDF, PNG, JPG and WEBP** attachments are imported; anything else is skipped.

> The sender and subject are not recorded on the order acceptance itself. To see them, open that mailbox directly.

**2. Put the file in the set folder**

Put the file in the import folder on the server and it is imported automatically. You can use this when the list shows「**監視フォルダ取込: 有効**」(watched folder import: enabled).

**3. Choose a file there and then**

1. Press「**優先取込**」(priority import) at the top right of the list screen.
2. Choose the order form file (PDF, PNG, JPG or WebP; you can choose several at once).
3. **All** the chosen files are added to the list first (status 「取込中」/ importing). Only once they are all listed does the reading (AI extraction) start, one after another.
4. The progress is shown at the top right of the screen. Reading takes about **1 to 3 minutes** per file.

**4. Type it in by hand**

1. Press「**手入力で新規**」(new, typed in) at the top right of the list screen.
2. Choose the「**顧客**」(customer). This one is required. Choosing it fills「**営業担当**」(sales rep) with that customer's primary rep automatically — change it if needed.
3. Fill in「**顧客注文書番号**」(customer order form number),「**注文日**」(order date) and so on, as far as you know them.
4. If the customer provides their own delivery note, tick「**顧客提供の納品書**」(customer-supplied delivery note) (optional; you can also set it later when editing the draft).
5. On the line item row, enter「**製品**」(product),「**種別**」(type) and「**数量**」(quantity). You can enter the unit price later.
6. To set where it goes, press「**配送**」(delivery) on that row to open it.
7. Choose the「**配送方法**」(delivery method) — normal delivery or direct to user. With direct to user, the「**エンドユーザー**」(end user) must also be chosen.
8. If they are decided, also choose「**出荷先**」(ship-to),「**担当拠点**」(assigned site) and「**出荷作業場所**」(shipping work location). All of them are optional and can be entered later.
9. To add another row, press「**明細を追加**」(add line item).
10. Press「**下書きを作成**」(create draft).

![Order acceptance manual entry screen](../../../assets/screenshots/order-acceptance-new-01.png)

## Checking what was read

When the reading finishes, the status becomes「**下書き**」(draft). This is the only time you can change the contents.

A draft opens in **view mode** (read only). Switch to「**編集**」(edit) only when you need to change something.

1. Click the row you want in the list. What was read is listed for you to compare against the original order form. The result of the reading is shown at the top of the screen. A green「**全項目を特定できました**」(every field was identified) means every field was matched to the master data. An orange「**確認が必要な項目 N 件**」(N fields need checking) means some were not — press「**内訳を見る**」(view the breakdown) to list the fields that were not in the master data (「**マスタに無い**」) or could not be read (「**読み取れず**」).
2. To change anything, press「**編集**」(edit) at the top right of the screen. The screen turns into input fields.
3. In「**基本情報**」(basic information), check the customer, the customer order form number and the order date.
4. If no customer is set, search for one in the「**顧客**」(customer) field and choose it. Choosing the customer fills「**営業担当**」(sales rep) with that customer's primary rep automatically — change it if needed.
5. If the order follows on from a quote, search for the original quote in the「**見積書（任意）**」(quote, optional) field and choose it (with a customer chosen, only that customer's quotes are listed).
6. In「**明細**」(line items), check the product, type, quantity, unit price and delivery date.
7. On a row with an orange「**製品未特定**」(product not identified) badge, choose the correct product in the「**製品**」(product) field. If candidates are offered under the field as「**もしかして**」(did you mean), one press fills it.
8. Open「**配送**」(delivery) on each row and check the「**配送方法**」(delivery method). With direct to user, the「**エンドユーザー**」(end user) must also be chosen. Choose「**出荷先**」(ship-to),「**担当拠点**」(assigned site) and「**出荷作業場所**」(shipping work location) too if needed (optional).
9. Press「**保存**」(save) at the very bottom of the screen. Saving returns you to view mode.

To stop editing, press「**キャンセル**」(cancel); if you changed something you are asked to confirm, and「**変更を破棄**」(discard changes) returns you to view mode. A draft that has no line items yet (for example one you just created by hand) opens in edit mode straight away.

![Draft check screen with a price difference warning](../../../assets/screenshots/order-acceptance-detail-01.png)

Press the file name link to open the original order form in another tab and compare it side by side.

Once you have read the document, 「**書類を畳む**」 (collapse the document — the left-pointing icon at the top right of the document frame) shrinks the left side to a narrow rail. **The right side grows by the same amount**, so the item table and the input fields fit without wrapping. 「**書類を開く**」 (expand the document) on the rail brings it back. On a phone or a narrow tablet the document still opens and closes with 「書類を見る」 (view the document) as before.

At the top of the screen, 「**製品**」 (products), 「**明細数 / 合計数量**」 (lines / total quantity) and 「**合計金額**」 (total amount) tell you **what, how much and for how much** was ordered without opening the item table. With two or more products it reads 「〇〇 ほか 2 種」 (X and 2 more kinds); hover to read every name. The item table also ends with a **合計** (total) row.

> ⚠️ The total amount adds up **only the lines that have a unit price**. When some lines are still empty it says 「**単価未入力 N 件を除く**」 (excluding N lines with no unit price) — fill those in and it becomes the full amount.

> 💡 On a row that has a price list, the unit price **comes from the price list and cannot be edited as-is** (the blue「**価格表 ￥…**」badge also shows which quantity tier applies). To accept it at a different price, turn on「**単価を上書き**」(override the unit price) on the right of that row and then edit it. An overridden row shows a violet「**上書き（価格表 ￥…）**」(overridden, price list ￥…) badge, and「**単価の上書き N 件**」(N overridden unit prices) appears at the top of the screen.
>
> The orange「**価格差異**」(price difference) badge marks a row that differs from the price list **without** an override — for example because the price list changed after the draft was saved. A gray「**価格表なし**」(no price list) badge only means there is no price list yet for that customer and product (or the price list is still awaiting approval and cannot be used yet) — it is not a mistake, and the unit price on that row is free to enter. An orange「**数量段階なし**」(no quantity tier) badge marks a row whose price list exists but has no tier for that quantity. Its unit price is free to enter, but like a price difference it must be acknowledged before you request approval.

## Which company the order acceptance belongs to (own company) [#own-company]

When two or more companies issue documents ([own companies](/manual/en/operations/organization/own-company/user)), an order acceptance is also created as belonging to **one of them**. If you have only one company, you do not need to think about this.

- **One order acceptance is one company.** Its number (`ORD-…`) is taken from that company's sequence, and unit prices come from that company's [price lists](/manual/en/operations/sales/price-list/user#per-company).
- **It is decided when the document is created.** For an order acceptance made by hand, the system looks at the assigned site of the lines → the source quote, and the first company found wins. If none is found it is the default company. For an imported order acceptance it is decided by "own company of the intake channel" in [Order intake](/manual/en/operations/integrations/order-intake/user#intake-company).
- **It cannot be changed afterwards.** If the company is wrong, cancel the order acceptance and create it again.
- **A line's「担当拠点」(assigned site) must be a site of the same company.** Saving with a site of another company shows「**明細 ◯ 行目: 担当拠点がこの注文請書の自社法人（◯◯）に属していません。注文請書 1 件の明細は同じ自社法人の拠点にしてください**」(line ◯: the assigned site does not belong to this order acceptance's own company; keep the lines of one order acceptance within sites of the same own company). Split the order acceptance for the part handled at another company's site.

You can tell which company an order acceptance belongs to from the company code at the start of the screen URL (`CKK` in `/sales/order-acceptances/CKK~ORD-2026-00001`).

## Asking for approval

1. In view mode, press「**承認依頼**」(request approval) in the card at the very top of the screen. (The button is hidden while you are editing — save first.) The button stays disabled while something is missing: the card lists what it is (for example「顧客が未特定です」— no customer —,「明細 2 行目: 単価が未入力です」— no unit price on row 2 —, or「明細 2 行目: 研ぎ直す工具が未選択です」— no tool to regrind on row 2). Fix it with「**編集**」(edit) first.
2. If there is a price difference (or a row with「数量段階なし」(no quantity tier)), a screen called「価格差異の確認」(check the price difference) appears. Check the contents and press「**差異を確認して依頼**」(confirm the difference and request). Rows with an overridden unit price **do not stop the request** (the price is deliberate), but the approver also sees them as「単価の上書き N 件」(N overridden unit prices).

The status changes to「**承認依頼中**」(pending approval). If「**承認を使う**」(use approval) is turned off for order acceptances in the [approval settings](/manual/en/operations/configuration/approval-setting/user#approval-policy), no request is made and it becomes「**承認済**」(approved) right away (the message「承認なしで承認済にしました」— approved without approval — appears).

> ⚠️ If the「**注文請書**」(order acceptance) flow in [approval settings](/manual/en/operations/configuration/approval-setting/user) has no steps at all, approval cannot be requested (a message says the order acceptance approval flow is not set up). Ask an administrator to add steps. Note that this differs from the cancellation flow, which cancels at once when it has no steps.

> 💡 How many approval steps there are and who approves is decided in the [approval settings](/manual/en/operations/configuration/approval-setting/user). Depending on conditions such as the total amount, the delivery method or the assigned site, the number and makeup of the steps can differ from document to document. If even one row has an overridden unit price, a price difference, 「価格表なし」(no price list) or「数量段階なし」(no quantity tier), the steps of「**独自値の追加承認**」(extra approval for custom values) in the approval settings may be added at the end.

![Order acceptance pending approval](../../../assets/screenshots/order-acceptance-detail-03.png)

The person who approves presses「**承認**」(approve) or「**差し戻し**」(send back) on this screen. To send it back, they enter a reason and then press「**差し戻す**」(send back). An order acceptance that is sent back returns to 「下書き」(draft), so you correct it and ask for approval again.

> ⚠️「**承認依頼**」(request approval) is not shown while you are editing. Press「**保存**」(save) to return to view mode, then request approval.

## Making the order lines (注文確定 / confirm)

Once approved, the card at the very top of the screen says「**確定できます**」(ready to confirm) and a「**確定**」(confirm) button appears.

![Approved order acceptance](../../../assets/screenshots/order-acceptance-detail-02.png)

1. Press「**確定**」(confirm).
2. On the screen called「**確定の確認**」(confirmation), check how many will be made and press「**展開する**」(deploy).

![Deploy confirmation screen](../../../assets/screenshots/order-acceptance-deploy-01.png)

One 注文明細 (order line) is made per line item. The numbers follow the order acceptance number with `-01`, `-02` and so on. At this point a **marking number** (the serial number laser-marked on the products, such as `A200000`) is also assigned automatically to each order line. You can check it on the [order line](/manual/en/operations/sales/order-line/user#marking-number) screen. You can open the order lines that were made from the「**注文明細**」(order line) links under「**手続き状況**」(progress) →「**次の書類へ**」(to), from the「**注文明細**」(order line) column of the item table, or from「**注文明細一覧**」(order line list) at the top right of the list screen.

If you chose a quote, this order acceptance appears on that [quote](/manual/en/operations/sales/quote/user) under 「**手続き状況**」(progress) → 「**次の書類へ**」(to). The quote's own status does not change — whether you won the order is read from whether an order acceptance exists.

After confirmation, a card 「**次のステップ: 出荷書の作成**」 (next step: create the delivery order) appears at the top. Pressing 「**出荷書を作成**」 opens the [delivery order](/manual/en/operations/shipping/delivery-order/user) form with this order acceptance's shippable lines already loaded.

The 「…」 menu at the top right always lists 「**出荷書を作成**」 (create delivery order), 「**アーカイブ**」 (archive), 「**この注文請書から作り直す**」 (recreate from this order acceptance) and 「**キャンセル依頼**」 (request cancellation). Actions you cannot use right now are grayed out with the reason underneath (for example 「確定後に作成できます」 — available after confirmation). When the work is finished, press 「**アーカイブ**」, then 「**アーカイブする**」 (archive) on the confirmation screen, to put it away (optional). Archived records cannot be edited after that.

The tabs at the bottom of the detail screen show, besides the line items, 「**添付**」 (attachments — related files), 「**メモ**」 (memo — internal notes) and 「**履歴**」 (history — who changed what and when).

## Requesting a cancellation

When an order is withdrawn, you cancel the **whole order acceptance** (there is no per-line cancellation).

1. On a confirmed order acceptance, choose 「**キャンセル依頼**」 (request cancellation) from the 「…」 menu.
2. Enter the **reason** (required) and press 「**キャンセルを依頼する**」.

If the 「**注文請書キャンセル**」 (order acceptance cancellation) flow in the [approval settings](/manual/en/operations/configuration/approval-setting/user) has steps, **nothing changes until approval finishes**. A card appears at the top of the screen. People who can approve see 「**注文請書キャンセルの承認**」 (approve the order acceptance cancellation) with 「**承認**」 (approve) and 「**差し戻し**」 (send back) buttons; everyone else sees 「**注文請書キャンセルの承認依頼中**」 (order acceptance cancellation pending approval). Approvers can also act from the [pending list](/manual/en/operations/general/my-tasks/user). With no steps configured, or with 「**承認を使う**」 (use approval) turned off, the cancellation applies immediately (if 「承認を使う」 is turned on but there are no steps, the request cannot be made).

On final approval, the following happens automatically:

- Every order line is **cancelled** and the order acceptance itself becomes 「**キャンセル**」 (cancelled).
- All reserved stock is **released**.
- Unfinished work orders are **cancelled along with it** (completed ones, and combined-lot work orders that also make pieces for other lines, are left alone). **Steps already in progress stop too** — the work session of whoever was working it on a shared device is closed at that moment and the step disappears from their list (the time worked up to then is kept as actuals).

If even one line has already shipped, cancellation cannot be requested. If the request is sent back, nothing changes and the request is closed.

As a diagram:

```mermaid
flowchart TD
  ask["「キャンセル依頼」<br/>Enter the reason and request"] --> q{"Does the 「注文請書キャンセル」<br/>flow have steps?"}
  q -->|"Yes"| wait["Nothing changes<br/>until approval finishes"]
  q -->|"None"| can("キャンセル<br/>Cancelled"):::red
  wait -->|"Final approval"| can
  wait -.->|"Sent back"| keep["Nothing changes;<br/>the request is closed"]
  can -.-> eff["Order lines cancelled<br/>Reserved stock released<br/>Unfinished work orders cancelled"]
```

### Recreate a cancelled order acceptance

Lines cannot be edited once confirmed, so to change the contents you cancel the whole order acceptance and then recreate it.

1. On the cancelled order acceptance, press「**この注文請書から作り直す**」(recreate from this order acceptance) in the「…」menu at the top right.
2. Press「**作り直す**」(recreate) on the confirmation screen.

A **new draft** is made that carries over the customer and the lines (unit prices, the override mark and delivery included). Unit prices are copied as they are, not looked up again in the price list. Line branch numbers, lot numbers and the imported order file are not carried over. The two stay linked as「作り直し元」(recreated from) and「作り直し先」(recreated as).

## Sending (email, portal, post, fax)

Each partner has its own **sending methods** for order acceptances (the 「**書類の送付**」 (Send documents) tab in [Business partners](/manual/en/operations/masters/business-partner/user)): any combination of email, portal, post and fax. For a partner with no setting, it is not sent by email.

- Order acceptances have no Issue step. **Approval** counts as issuing — portal is done at that point. Send the email from the 「**送付**」 (Send) tab (Required on issue behaves like Required).
- Email works one of three ways per partner: **Optional** (you choose; off by default) / **Required** (sending stays outstanding until the email goes out; you may send it after issuing) / **Required on issue** (sent together with issuing; if it cannot be sent, the document cannot be issued).
- **The PDF is not attached.** The email contains a **link**. Opening it sends a **verification code** to that address, and the code opens the document and its PDF. Nobody without that mailbox can open it. Each recipient gets their own email and link.
- The link lasts the **default number of days** set in [Partner portal](/manual/en/operations/integrations/portal/user) and on the partner. 
- **Portal** counts as done as soon as the document is issued (if the partner has no portal account, nobody will see it).
- To email it later or mark post / fax as done, open the 「**送付**」 (Send) tab on the detail screen. While a required method is outstanding, a card appears at the top of the detail screen.
- 「**送付状況**」 (Sending status) on the Send tab lists who was emailed and what happened next, with times: email opened (estimate), link opened, verified, document viewed, PDF opened / saved, attempts on an expired link, and so on. **Opened (estimate)** may be missed or recorded automatically depending on the mail app, so base decisions on “link opened” and later.
- To **extend or shorten a sent link's expiry or delete the access**, use the buttons on the email's row in the 「**送付**」 (Send) tab (a reason is required; it goes through approval if 「**社外アクセスの変更**」 (External access change) has steps). A deletion stops the link as soon as it is requested.
- Where the partner portal is not available, email and portal cannot be used (only post and fax).

## Input fields

Every field on the order acceptance screen. What the AI read from the order lands in these fields too, so this is also **where you correct the reading**. The **?** next to a field in the app links straight to its description here.

| Field | Required | What to enter |
|-------|----------|---------------|
| [Customer](#field-customer) | Required | The customer who ordered |
| [Sales rep](#field-sales-rep) | Optional | Your company's sales rep for this order |
| [Customer order no.](#field-customer-order-ref) | Optional | The number on the customer's own order |
| [Quote](#field-quote-number) | Optional | The quote it came from |
| [Order date](#field-order-date) | Optional | The date the customer ordered |
| [Customer-supplied delivery note](#field-customer-provides-delivery-note) | Optional | Whether the customer provides their own delivery note |
| [Notes](#field-notes) | Optional | Notes for the whole acceptance |
| [Product](#field-product) | Required | The product ordered |
| [Item name (as read)](#field-extracted-name) | — | The item name printed on the order |
| [Order type](#field-order-type) | Required | Production, test and so on |
| [Tool to regrind](#field-tool) | Required for regrind | The tool held and reground (only on rows whose [order type](#field-order-type) is regrind) |
| [Quantity](#field-quantity) | Required | The quantity ordered |
| [Unit price](#field-unit-price) | Required | Price per piece |
| [Delivery date](#field-delivery-date) | Optional | Delivery date for that line |
| [Ship-to](#field-ship-to) | Optional (standard delivery only) | Where that line is delivered |
| [Delivery method](#field-delivery-method) | Required | Normal delivery / direct to end user (per line) |
| [End user](#field-end-user) | Required for direct | Where a direct shipment goes (the end user, per line) |
| [Assigned site](#field-assigned-plant) | Optional | The site that handles that line |
| [Shipping work location](#field-shipping-work-location) | Optional | Where the shipping work is done (per line) |
| [Line notes](#field-item-notes) | Optional | Notes for that line only |

**Ship-to, delivery method, end user, assigned site and shipping work location are all per-line fields.** Some orders ship different lines to different destinations, so delivery is set line by line rather than once for the whole acceptance. They live in a collapsed 「配送」 (delivery) section by default, which is shown open once a value is set. When several lines share the same destination, fill in the first line and use「**先頭行の配送を全行へ適用**」(apply line 1's delivery to all lines) to copy it to the rest.

### Customer [#field-customer]

The customer who placed the order. This is detected from the imported order, but **detection can fail** — choose it here when it does. Prices cannot be checked until the customer is known.

### Sales rep [#field-sales-rep]

Your company's sales person in charge of this order. Choosing the customer fills in that customer's primary rep automatically. If needed, you can pick someone else from the people registered as that customer's reps. Even if the rep in the customer master changes later, the rep on this document does not change.

### Customer order no. [#field-customer-order-ref]

The number printed on the customer's own order document. It is what you search by when they ask about it later.

### Quote [#field-quote-number]

The quote this order came from. Search for it and choose it (with a customer chosen, only that customer's quotes are listed). Setting it lets you reach this order acceptance from that quote's 「手続き状況」(progress) panel.

### Order date [#field-order-date]

The date the customer placed the order, as printed on their document.

### Customer-supplied delivery note [#field-customer-provides-delivery-note]

Check this when the customer provides their own delivery note (for example, for their own barcode). It's a heads-up for shipping staff to include it alongside the delivery note this system issues. Checking it does not change how many delivery notes are auto-created or who they are addressed to.

### Notes [#field-notes]

Notes about the acceptance as a whole. Notes about one line go in that line's own notes.

### Product [#field-product]

The product ordered. **It is matched automatically from the item name, but matching can miss** — choose it by hand when it does. Lines whose product is unresolved cannot move on.

Dimensions or specifications following the item name do not prevent a match. But when all that could be read is a word **several products share** (for example `超硬ソリッド`), no single one is chosen — candidates are offered under「**もしかして**」(did you mean) instead, because letting you choose is safer than silently picking a different product.

When an item name arrives written the same way every time but never matches, register that spelling under 「**キーワード**」 (keywords) in the [product master](/manual/en/operations/masters/product/user#field-keywords) — a customer's own wording or abbreviation — and it will match from then on.

### Item name (as read) [#field-extracted-name]

The item name exactly as printed on the order. It is kept **as a record of what was read**, and is the clue for identifying the product.

### Order type [#field-order-type]

Production, test, sample, **regrind** or other. Prices differ by type.

**A 「再研磨」 (regrind) row asks for different things.** The 「製品」 (product) field becomes a 「**再研磨品目**」 (regrind item) field — what is sold is the regrinding service, so you pick it from the [regrind items](/manual/en/operations/masters/regrind-item/user) — and a 「**研ぎ直す工具**」 (tool to regrind) field appears just below it. The tool is picked from the [product master](/manual/en/operations/masters/product/user), and this is the only field where another maker's tool (an 「他社製品」 (external product)) can be picked. **Switching a row's type into or out of 「再研磨」 clears the item that was picked** — the kind of item is different, so pick it again. **A regrind row can be neither sent for approval nor confirmed until its tool is picked** (「明細 2 行目: 研ぎ直す工具が未選択です」 — the tool to regrind is not selected).

### Tool to regrind [#field-tool]

The customer's own tool that is held and reground. It appears only on rows whose order type is regrind. What is sold is the regrinding service (a [regrind item](/manual/en/operations/masters/regrind-item/user)); this field points at the physical thing that is worked on and returned — customer-owned stock, the work order's target and what ships back are all counted on it.

Choose the tool from the [product master](/manual/en/operations/masters/product/user). **This is the only field where a tool made by another maker (an 「他社製品」 external product) can be chosen.** A regrind row cannot be submitted for approval or confirmed while this field is empty.

### Quantity [#field-quantity]

The quantity ordered. Correct it if the reading was wrong.

### Unit price [#field-unit-price]

The price per piece. **When a price list exists, its unit price is filled in and the field cannot be edited** (change the quantity and the price moves to the tier that covers it).

To accept the order at a different price, turn on「**単価を上書き**」(override the unit price) on that row and then edit it. It starts from the price-list price, so you only change what needs changing. Turning the override off restores the price-list price — **if you save it off, the price you had typed is replaced by the price-list price**, and a badge says so before you save.

For a customer and product with no price list, the field is free to enter from the start (there is no override switch).

On a row whose order type is 「再研磨」 (regrind), the unit price is looked up in this order: a price list for that specific tool, a price list for any tool, then the standard price of the [regrind item](/manual/en/operations/masters/regrind-item/user). A price list for the tool shows a「**価格表（対象工具）￥…**」(price list for the tool) badge; the standard price shows a gray「**標準価格 ￥…**」(standard price) badge. Either way, to accept a different price, turn on「**単価を上書き**」(override the unit price) and edit it.

### Delivery date [#field-delivery-date]

The delivery date for that line. It is set per line — there is no shared default for the whole acceptance.

### Ship-to [#field-ship-to]

Where that line is delivered. Choose it **when it goes to a different company or branch** from the customer who ordered. Left empty, it means it goes to the customer.

This field is for **standard delivery only**. Switch the line's delivery method to direct-to-end-user and it greys out — the destination of a direct shipment is the [end user](#field-end-user), and a line must not carry two destinations. Switching to direct clears whatever ship-to was chosen.

### Delivery method [#field-delivery-method]

How that line's products are delivered. **Normal delivery** goes to the customer (or the ship-to you chose). **Direct to user** ships straight to the end user. A delivery order can only combine lines with **the same customer, the same ship-to and the same delivery method**, so this choice decides how shipments are grouped.

### End user [#field-end-user]

That line's actual destination (end user). **Required when direct to user is selected**; with normal delivery it can be recorded optionally. Choose from business partners registered with the end-user role.

### Assigned site [#field-assigned-plant]

The site of your own company that mainly handles that line. Choose it when you want to make clear which site's work it is. When there are two or more own companies, choose **a site that belongs to this order acceptance's company** ([Which company the order acceptance belongs to](#own-company)).

### Shipping work location [#field-shipping-work-location]

The place where that line's shipping work (packing, loading and so on) is done. Choose from the [work location](/manual/en/operations/organization/work-location/user) master.

### Line notes [#field-item-notes]

Notes for that line only, such as a revision or custom content.

## Questions and problems

**Q. A red failure message appeared.**
A. Reading the order form did not work. The message states **what happened, the likely cause and what to do next** — read that first. Temporary failures (the reading server restarting, heavy load) are **retried automatically up to 3 times**; while that happens the badge turns orange 「再試行中」(retrying) and it may fix itself. After 3 failed tries it stops with the red message: press「**再抽出**」(read again) to try once more, or「**手入力に切り替え**」(switch to typing) to fill it in on the same screen. Failures that cannot fix themselves (a broken or oversized file) go red immediately, without retrying.

**Q. The customer stays 「未特定」(not identified).**
A. The company name on the order form could not be matched to the business partner master. Differences in **how the name is written** — 「(株)」 versus 「株式会社」, full-width versus half-width, a branch name or 「御中」 following the company name — are absorbed automatically, so this only appears when the company is *not registered* or when *several candidates match and none can be singled out*. In edit mode, look under the「**顧客**」(customer) field: if candidates are offered under「**もしかして**」(did you mean), one press fills the field. Otherwise search for the customer, choose it, and press「保存」(save). For customers whose name is often written in different ways, register the other spellings in the [business partner master](/manual/en/operations/masters/business-partner/user) and they will be matched automatically next time.

> 💡 **Your correction is remembered.** When you pick a customer (or a product) by hand and save, the system records "this wording on the order form means this record" and **matches it automatically the next time the same wording arrives**. For a customer who sends the same format every month, you only fix it once. Pick a different record later and it re-learns that one instead.

**Q. I cannot press「承認依頼」(request approval).**
A. Requesting approval needs **a customer, at least one line item, and a product and a unit price on every row** (plus the **tool to regrind** on every row whose order type is regrind, and the **end user** on every row whose delivery method is direct to user). Whatever is missing is listed in the card at the very top of the screen (for example「顧客が未特定です / 明細 2 行目: 単価が未入力です」). Fix it with「**編集**」(edit) and press「**保存**」(save), and the button becomes available.

**Q. On confirming it says「確定できません: 明細 2 行目: 製品が未特定です」(cannot confirm: the product on line item row 2 is not identified).**
A. The product or the unit price on the row shown is empty. The same check runs when approval is requested, so this is rare — if it does happen, it has to go back to a draft, so ask the person who approved it to do「**差し戻し**」(send back), correct that row, and go on from there.

**Q. The approve button does not appear.**
A. Only people in the approval group can approve or send back. The screen shows 「◯◯ のメンバーのみ承認・差し戻しできます」 with the name of that step's approval group (only members of that group can approve or send back). Please ask the person in charge.

**Q. I cannot change the contents of a draft.**
A. A draft opens read only — press「**編集**」(edit) first (top right of the screen). You can only change the contents while the status is 「下書き」(draft). You cannot change them while it is pending approval, approved or confirmed. If you see 「下書きの注文請書のみ編集できます」(only draft order acceptances can be edited), ask for it to be sent back.

**Q. The import does not finish.**
A. Reading takes about 1 to 3 minutes per file. When you choose several files, they are handled one after another, so it takes that much longer. If it still shows「**抽出処理中**」(extracting) after a while, open that order acceptance and press「**抽出を実行**」(run extraction) to start reading again. To type it in without waiting, press「**手入力に切り替え**」(switch to manual entry).

<!-- permissions:start -->
## Permissions required

Using this screen requires the **Order acceptance** (`order_acceptance`) permission.

| What you want to do | Permission needed |
| --- | --- |
| Open the screen, view lists and details | Order acceptance — View |
| Add, change or delete | Order acceptance — Create / Edit / Delete |

Viewing only needs *View*. Where a screen offers adding, changing or deleting, each of those needs its matching permission.

Permissions come through roles. If something is missing, ask an administrator.

For the whole picture see [Permissions and roles](../../../permissions).
<!-- permissions:end -->
