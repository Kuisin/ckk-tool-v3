---
title: "Price List — User Manual"
description: "A register where you record the price of each product for each customer. The amounts on a quote come from here automatically."
screenshots: [price-list-list-01, price-list-new-01, price-list-detail-01, price-list-edit-01, price-list-discounts-01, price-list-quote-01]
---
A register where you record "this [product](/manual/en/operations/masters/product/user) costs this much" for each customer. The operation code is `SP21`.

> This app belongs to … [Sales flow](/manual/en/process/sales)

## What you can do with this app

- You can record the selling price of a product for each [customer](/manual/en/operations/masters/business-partner/user).
- Once recorded, the amounts on a [quote](/manual/en/operations/sales/quote/user) **fill in automatically** (you never have to type an amount on the quote screen).
- On an [order acceptance](/manual/en/operations/sales/order-acceptance/user), the unit price on the customer's order form is **compared with the price here automatically**, and you are told if they differ.
- You can set prices per quantity, so that **each piece becomes cheaper when the customer buys more**.
- You can record a campaign discount that only runs for a set period.
- You can make a quote straight from this price list.

Register a price here when you and the customer have agreed a price. From then on, changing this changes the amounts on quotes too.

## Words used on this page

- **価格表 (price list)** … one record is "issuing company × one customer × one product". Within one company, you can only make one record for the same combination.
- **注文種別 (order type)** … the classes **本番 (production) / テスト (test) / サンプル (sample) / その他 (other)**. The same product can have a different price in each class.
- **基準単価 (base unit price)** … the basic price for that order type. Normally it comes from the result of a [price estimate](/manual/en/operations/sales/trial-estimate/user).
- **段階（数量段階）(quantity tier)** … a break by quantity, such as "1–49 pieces cost this much, 50–99 pieces cost this much".
- **倍率 (multiplier)** … the number the base unit price is multiplied by. Below 1 makes it cheaper.
- **値引きルール (discount rule)** … a discount that is taken off automatically when you make a quote, if the period and the number of pieces match the conditions you set.

## Products and regrinds are priced on this same screen

There are two kinds of sellable thing, and **both carry their per-customer price here**. They are not split across separate apps.

| Sellable | Where the item is registered | Order type used |
|---|---|---|
| **Product** | [Products](/manual/en/operations/masters/product/user) (MP11) | Production / test / sample / other |
| **Regrind** (the regrinding service) | [Regrind items](/manual/en/operations/masters/regrind-item/user) (MP21) | 再研磨 (regrind) |

In the list, regrind rows carry a 「**再研磨**」 badge. A tool's name and the name of "the regrinding service" look alike, so the row says which it is. The 「製品」 (product) filter offers regrind items too.

> 💡 **The pairings are fixed.** A regrind item can only carry a regrind price, and a product cannot carry one. They are different things to sell, and a mismatch is refused on save.

> ⚠️ **The customer's tool itself (an external product) is never priced.** You receive it, regrind it and send it back — you do not sell it. It does not appear among this screen's item choices.

### The standard price cannot be edited here

A regrind item carries a customer-independent **standard price**. This screen only **reads** it — edit it on [regrind items](/manual/en/operations/masters/regrind-item/user) (MP21), so the price has one owner rather than two. The detail screen links straight there.

A price resolves in two tiers:

1. the item's **standard price**
2. that customer's **price list** — which wins when one applies

**It falls back only when no price list applies** (none made / inactive / outside its period). ⚠️ A live price list that is missing that quantity tier does **not** fall back — that would hide a configuration hole, so the price stays unresolved. Fix the tier.

As a diagram:

```mermaid
flowchart TD
  q1{"Does a price list apply<br/>for that customer?"} -->|"No"| std["The item's standard price"]
  q1 -->|"Yes"| q2{"Does it have a tier<br/>for that quantity?"}
  q2 -->|"Yes"| pl["The price-list price"]
  q2 -->|"No"| none["Price stays unresolved<br/>(no fallback to the standard price)"]
```

### Pricing per tool [#tool-specific-price]

Some customers pay **a different regrind price depending on which tool is reground**. For them, set a **[target tool](#field-target-tool)** on the regrind item's price list and make one price list per tool. The same customer × regrind item can have one any-tool price list plus any number of per-tool price lists.

Regrind lines on quotes and order acceptances carry their "tool to regrind", so the price is looked up in this order (the same on both documents):

1. the price list for that tool
2. the any-tool price list
3. the item's standard price

If the tool's price list is inactive, awaiting approval or outside its period, the lookup moves on to the next step. ⚠️ A missing quantity tier does not move on (same reason as above).

> 💡 **The same tool gets the same unit price on the quote and on the order acceptance.** A price that comes from a per-tool price list is marked — on the quote with「対象工具の価格表」(target tool price list) under the unit price, on the order acceptance with the badge「価格表（対象工具）¥…」(price list (target tool)) — so it can be told apart from an any-tool price.

## Before you start

- The [customer](/manual/en/operations/masters/business-partner/user) and the [product](/manual/en/operations/masters/product/user) must already be registered.
- It helps to have a [price estimate](/manual/en/operations/sales/trial-estimate/user) to base the price on. If you set a product on the estimate and set it to 確定 (confirmed), you can choose it on this screen and the amount fills in automatically.
- You can still register a price list without an estimate by typing the price in by hand.

## Reading the screen

When you open the app, the registered price lists are shown as a list. One row is one "customer × product".

![Price list screen](../../../assets/screenshots/price-list-list-01.png)

- **顧客 (customer)** … the customer's name. When there are two or more companies, an issuing-company badge appears next to the name.
- **製品 (product)** … the product's name. Regrind rows carry a「再研磨」(regrind) badge, and when there is a target tool it is shown underneath as「対象工具: …」(target tool).
- **標準価格 (standard price)** … the item's list price (only for items that have one, such as regrind items).
- **注文種別 (order type)** … the classes registered on that price list, shown as badges.
- **段階 (tiers)** … how many quantity breaks there are.
- **単価 (unit price)** … the range from the cheapest price to the most expensive one.
- **値引き (discount)** … the number on the pink badge is how many discount rules can be used.
- **価格試算元 (source estimate)** … which estimate the price was taken from. 「手動」(manual) means it was typed in by hand.
- **状態 (status)** … 「有効」(active) or 「無効」(inactive) shows whether it can be used. While approval is not finished, a「承認依頼中」(pending approval) or「差し戻し」(sent back) badge is shown too.
- **他社との差分 (difference from other companies)** … a column shown only when there are two or more companies (see [Price lists per company](#per-company)).
- Use the fields above the list to filter by customer, product or order type, or to search with「顧客・製品で検索」(search by customer or product).
- Click a row to open the detail screen.

## Making a price list

1. Press「**新規作成**」(New) at the top right of the list screen.
2. Click the「**顧客**」(customer) field and choose the customer.
3. Click the「**製品**」(product) field and choose the product.
4. Check「**営業担当**」(sales rep). When you choose the customer, that customer's main sales rep is filled in automatically.
5. Choose a class in「**注文種別**」(order type). It starts at 「本番」(production). For a regrind item, choose「再研磨」(regrind).
6. Click the「**価格ソース（価格試算）**」(price source, estimate) field and choose the estimate to base the price on. The amount then fills in automatically in「**基準単価**」(base unit price).
7. Choose「**有効開始日**」(valid from).
8. For テスト (test) and サンプル (sample), you must also choose「**有効終了日**」(valid until).
9. In the quantity table, enter「**最小数量**」(minimum quantity),「**最大数量**」(maximum quantity) and「**倍率**」(multiplier).
10. To add another break, press「**範囲を追加**」(add a range). When you add a new order type, its quantity breaks start out filled from the [quantity scale](/manual/en/operations/sales/trial-estimate/settings) (the table of "from how many pieces, at what multiplier" that an administrator maintains). Press「**プリセットに戻す**」(reset to preset) to put that order type's breaks back to that table (ranges you added by hand and custom prices are lost).
11. To register a price for another class too, press「**注文種別を追加**」(add order type) and repeat steps 5 to 10.
12. Press「**保存**」(save).

![New price list form](../../../assets/screenshots/price-list-new-01.png)

When you enter a multiplier, the amount appears on the spot in「**自動計算単価**」(automatically calculated price) and「**採用単価**」(price used), so you can check as you go.

> 💡 Set the quantity breaks like this: "1–49 pieces at multiplier 1.05, 50–99 at 1.00, 100 and above at 0.95". This is how you make each piece cheaper the more the customer buys.

> ⚠️ If you see「この製品にリンクされた確定済みの価格試算はありません」(there is no confirmed estimate linked to this product), no estimate for that product has been confirmed yet. If you want to use an estimate, first set the product on the [price estimate](/manual/en/operations/sales/trial-estimate/user) and confirm it. If you do not want to use an estimate, tick「**カスタム単価を使用**」(use a custom price) and type the base unit price in by hand.

## Looking at what you registered

The price list screen has five tabs (a sixth,「**承認**」(approval), is added when there are approval records).

![Price list detail screen](../../../assets/screenshots/price-list-detail-01.en.png)

- **価格設定 (price settings)** … the base unit price, the valid period, and the price per quantity, for each order type. Press「**注文種別を追加**」(add order type) to open the edit screen.
- **値引き設定 (discount settings)** … the list of discount rules.
- **関連 (related)** … which estimate the price came from, and the quotes made from this price list.
- **承認 (approval)** … the approval records for custom prices (shown only when there are records).
- **コメント (comments)** … a thread where you can post exchanges about this price list.
- **履歴 (history)** … the record of who changed what, and when.

In the quantity table, a row with an orange「**手動**」(manual) badge uses a price typed in by hand instead of the one worked out from the multiplier.

## Changing a price

1. Press「**編集**」(edit) at the top right of the price list screen.
2. Change what you need — the base unit price, the valid period, or the quantity tiers.
3. Press「**保存**」(save).

![Price list edit screen](../../../assets/screenshots/price-list-edit-01.png)

- **The customer and the product cannot be changed after the record is made.** If you need a different combination, make a new record.
- A saved order type, and the estimate its price came from, also cannot be changed.
- Turn off「**有効**」(active) on an order type to stop using only that order type's prices. Press the bin mark to remove that order type (it is removed when you save).
- To stop using the whole price list, turn off「**有効（価格表全体）**」(active, whole price list). This switch is only on the edit screen.
- To give one quantity break a special price, press「**カスタム**」(custom) on that row and enter the amount. A confirmation screen appears — press「**カスタム設定する**」(use a custom setting). Press「**自動に戻す**」(back to auto) to return to the automatic calculation.

## Custom prices go through approval

When the price list steps are set under "**独自値の追加承認**" (custom value approval) in the approval settings (CA11), a price list with **prices not carried over from a price estimate** submits an approval request automatically when saved.

- Custom prices are a base unit price not taken from a price estimate, a base unit price changed from the estimate, and a "custom" tier price (enabled order types only).
- **Until it is approved, the price list is not used to price quotes or order acceptances.** A "pending approval" card appears at the top of the screen, from which approvers can approve or send it back.
- Saving again without changing the custom prices (for example, only the sales rep) does not restart the approval. Changing a price restarts it.
- If it is sent back, fix it and save again, or press "**再承認依頼**" (request again) on the card.

## Price lists per company [#per-company]

Price lists are kept **separately for each issuing company (own company)**. The same customer and product can have one price list per company.

- Prices on quotes, order acceptances and shipments come **only from the price list of that document's issuing company**. Another company's prices are never used.
- Choose the issuing company with "**発行会社**" (Issuing company) on the create screen (it only appears for people whose sites belong to two or more companies). It cannot be changed afterwards.

### Copying from another company's price list

When you choose the customer and product on the create screen and another company already has a price list for that combination, "**他社の価格表があります**" (Another company already has this price list) appears.

1. Press "**〇〇 の価格表からコピー**" (Copy from 〇〇's price list).
2. The order types, base prices, valid periods and quantity tiers are filled in. The discount rules are created together when you save.
3. Check the content and press "**保存**" (Save). A new number is issued for this company.

Custom prices go through approval, just as when you make a price list from scratch.

### Keeping companies in line

When another company has a price list for the same customer and product, the price list screen shows a "**他社の価格表**" (Other companies' price lists) section.

- It shows "**〇〇 と同じ**" (Same as 〇〇) when the content matches, and "**〇〇 と差分あり**" (Differs from 〇〇) when it does not. The comparison covers each order type's base price, valid period and status, the quantity tiers and the discount rules (numbers and dates of creation are not compared).
- "**差分を見る**" (Show differences) shows what differs in a table.
- "**〇〇 の内容で同期**" (Sync from 〇〇) makes this price list's content the same as that company's. Order types only in this price list are deleted. Custom prices go through approval.

In the list, rows with another company's price list show "**同じ**" (Same) or "**差分あり**" (Differs). When there are two or more companies, you can filter by issuing company. The company-code badge next to the customer name (for example `TSP`) tells you whose price list it is ([Issuing company badge](/manual/en/operations/organization/own-company/user#company-badge)).

## Registering a discount rule

1. Open the「**値引き設定**」(discount settings) tab on the price list screen.
2. Press「**値引きルールを追加**」(add discount rule) to the right of the order type you want the discount on.
3. Enter a name you will recognise later in「**名称**」(name) — for example, a summer campaign.
4. In「**値引き種別**」(discount type), choose「**率（%）**」(rate, %) or「**金額（¥/本）**」(amount, ¥ per piece).
5. Enter the discount number.
6. Use「**数量下限**」(minimum quantity) and「**数量上限**」(maximum quantity) to decide from how many pieces it applies. Leave the maximum empty for no upper limit.
7. Choose「**有効開始日**」(valid from). Leave the end date empty for no time limit.
8. Press「**追加**」(add).

![Discount settings tab](../../../assets/screenshots/price-list-discounts-01.png)

A registered discount is taken off automatically when you make a quote, as long as the conditions (period and number of pieces) match. When several rules match, the one with the largest discount is used.

To change a rule press the pencil mark, and to remove it press the bin mark.

## Making a quote from this price list

1. Press「**…**」(the three-dot button) at the top right of the price list screen.
2. Choose「**見積書を作成**」(create a quote).
3. Enter「**注文種別**」(order type) and「**数量**」(quantity). The unit price and the discount are shown automatically.
4. Enter「**納期**」(delivery date) if you need it.
5. Press「**見積書を作成（下書き）**」(create the quote as a draft).

![Screen for creating a quote](../../../assets/screenshots/price-list-quote-01.png)

The [quote](/manual/en/operations/sales/quote/user) creation screen opens with the contents already filled in. You can do the same from「**…**」on a row in the list. When you start from a price list that has a target tool, that tool is also filled into the line's「研ぎ直す工具」(tool to regrind).

## Other things you can do

From「**…**」at the top right of the price list screen, you can also do the following.

- **有効期間を変更 (change the valid period)** … choose one order type; its prices stay the same and only the period moves to a new one. The same 「**有効期間を変更**」 is also on a row's「**…**」in the list (no new price list is made).
- **別の顧客・製品へコピー (copy to another customer or product)** … copies the same price settings to another customer or product. The link to the estimate is dropped, and the copy is treated as typed in by hand.
- **削除 (delete)** … deletes that price list. This cannot be undone. Quotes made from this price list can no longer fill in the unit price automatically.

In the list, you can also tick the checkboxes on the left of several rows and then use「**有効化**」(activate),「**無効化**」(deactivate) or「**一括削除**」(delete all selected).

## Input fields

Every field on the price list screen. The **?** next to a field in the app links straight to its description here.

| Field | Required | What to enter |
|-------|----------|---------------|
| [Customer](#field-customer) | Required | Who the price is for |
| [Product](#field-product) | Required | Which product the price is for |
| [Target tool](#field-target-tool) | Optional | The tool a regrind price is limited to (regrind items only) |
| [Active (whole list)](#field-active) | — | Whether this price list is in use |
| [Order type](#field-order-type) | Required | Production, test and so on |
| [Price source (price estimate)](#field-estimate) | Optional | The estimate the base price comes from |
| [Base price](#field-base-price) | Required | The price the quantity tiers work from |
| [Valid from](#field-valid-from) | Required | When this price starts to apply |
| [Valid until](#field-valid-until) | Optional | When it stops applying |
| [Multiplier](#field-multiplier) | Required | The factor for each quantity tier |
| [Custom price](#field-custom-price) | Optional | Set a tier's price by hand |

### Customer [#field-customer]

Who the price is for. **One price list covers one customer and one product**, and this cannot be changed after creation — recreate the list if it is wrong.

### Product [#field-product]

Which product the price is for. Like the customer, it cannot be changed after creation.

### Target tool [#field-target-tool]

Shown **only when a regrind item is selected**. Pick a tool when this regrind price applies only to regrinding that tool; leave it empty for a price list that applies to **any tool**. Like the customer and product, it cannot be changed after creation. See [Pricing per tool](#tool-specific-price) for how prices are looked up.

### Active (whole list) [#field-active]

Whether this price list is used (shown only on the edit screen). **When it is turned off, quotes and order acceptances can no longer take a unit price from it** ("price list disabled" is shown). Turn off price lists you no longer use.

### Order type [#field-order-type]

Production, test, sample or other. **The same customer and product can hold a different price per type.** For samples, the practice is to set the unit price to zero yourself (it does not become zero automatically).

### Price source (price estimate) [#field-estimate]

The price estimate the base price comes from. **Only confirmed estimates linked to this product can be chosen.** Estimates with no product, or for another product, cannot be chosen. Cost-only estimates cannot be chosen either. Choosing one copies its quoted unit price into the base price and locks that estimate as registered, so past prices cannot change afterwards. Leave it unset to enter the price by hand.

### Base price [#field-base-price]

The price the quantity tiers work from. Each tier's price is this price times its multiplier.

### Valid from [#field-valid-from]

The day this price starts to apply. **If a quote or order acceptance is saved before this date, this price is not used** ("outside the price list's valid period" is shown). Discount rules start and stop separately, by each rule's own valid period.

### Valid until [#field-valid-until]

When it stops applying. **After this date, quotes and order acceptances no longer use this price** ("outside the price list's valid period" is shown). Leave it empty for no end date. **Test and sample prices require an end date** — they cannot be saved without one.

### Multiplier [#field-multiplier]

The factor for each quantity range. Use a value below 1 where buying more should cost less per piece.

### Custom price [#field-custom-price]

Sets one tier's price by hand. When set, it takes precedence over the multiplier calculation.

## Questions and problems

**Q. It says「同一の顧客・製品・対象工具の価格表が既に存在します。既存の価格表を編集してください。」(a price list for the same customer, product and target tool already exists; please edit the existing one).**
A. A price list for that customer and that product already exists. Do not make a new one — open the existing price list and add the order type or the price from「編集」(edit). The creation screen also shows a red note and a link to the existing price list when there is a duplicate.

**Q. The customer and product fields are gray and I cannot choose anything.**
A. On an existing price list, the rule is that the customer and the product cannot be changed. If you need a different combination, make a new record from the list.

**Q. When I try to save, it says「テスト・サンプルは有効終了日が必須です」(test and sample need a valid-until date).**
A. Prices for テスト (test) and サンプル (sample) always need an end date. Choose「有効終了日」(valid until) and save again.

**Q. I cannot type a number into the base unit price field.**
A. When the price is taken from an estimate, the rule is that the base unit price stays as the amount from the estimate. To use a different amount, tick「**カスタム単価を使用**」(use a custom price). A confirmation screen appears.

**Q. On the「見積書を作成」(create a quote) screen it says「この数量に該当する価格段階がありません」(there is no price tier for this quantity).**
A. The price list has no quantity break that covers the number of pieces you entered. From「編集」(edit), add a tier that includes that number. Leaving「最大数量」(maximum quantity) empty on the top tier means no upper limit.

**Q. I changed the price list, but the amount on a quote I made earlier did not change.**
A. A quote keeps the amounts from the time it was made. To use the new amount, open that [quote](/manual/en/operations/sales/quote/user) and do「編集」(edit) →「保存」(save). The amounts are then filled in again from the price list as it is now.

<!-- permissions:start -->
## Permissions required

Using this screen requires the **Price list** (`price_list`) permission.

| What you want to do | Permission needed |
| --- | --- |
| Open the screen, view lists and details | Price list — View |
| Add, change or delete | Price list — Create / Edit / Delete |

Viewing only needs *View*. Where a screen offers adding, changing or deleting, each of those needs its matching permission.

Permissions come through roles. If something is missing, ask an administrator.

For the whole picture see [Permissions and roles](../../../permissions).
<!-- permissions:end -->
