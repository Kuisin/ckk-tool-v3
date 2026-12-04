---
title: "Partner Portal — Operation Manual"
description: "Settings for managing the entrance through which business partners view the documents addressed to them. You issue accounts and decide the sharing scope."
screenshots: [portal-list-01, portal-detail-01, portal-share-01]
---
Manage the entrance through which a business partner's contact person can **view the documents addressed to their own company by themselves**. The operation code is `XP11`.

> ⚠️ For now this app is available **in the test environment only**. Screens and steps may change before it becomes available in production.

> ⚠️ These settings show documents to people outside the company. If the sharing scope is wrong, **another partner's prices become visible**. Take your time and check each item one by one.

## What you can do with this app

- Issue a portal account to a business partner's contact person.
- Decide the range of documents shown to that person (the sharing scope).
- Produce a "user guide" PDF to hand to the contact person.
- Check and revoke links that show a single document only (document links).
- Check the record of who opened what, and when.

## Words used on this page

- **Portal account** (ポータルアカウント) … the login for a business partner's contact person. It is **separate from employee accounts**.
- **Sharing scope** (共有範囲) … the range of documents shown to that person. It is decided per business partner.
- **Document link** (書類リンク) … a URL that shows a single document only. It can be opened without an account.
- **Identity verification** (本人確認) … a verification code is sent to the registered email address so that only that person can open the document. The code is **8 digits** and is valid for 10 minutes. In Safari on iPhone, iPad and Mac, the code from the email appears above the keyboard and can be filled with one tap (the document then opens by itself).
- **Backup code** (バックアップコード) … a one-time code used when the person cannot receive email.

## Reading the screen

The screen has four tabs: 「**アカウント**」 (Accounts), 「**書類リンク**」 (Document links), 「**送付分析**」 (Sending analysis) and 「**既定の設定**」 (Defaults). At smartphone width the tabs become a drop-down. Accounts and document links show page controls below when they do not fit on one page.

In the Accounts tab, the list shows, for each account, 「取引先」 (Business partner), 「担当者」 (Contact), 「メール」 (Email), 「状態」 (Status), 「最終ログイン」 (Last login) and 「操作」 (Actions).

- **Email** … personal data of someone outside the company, so part of it is hidden.
- **Status** … 「有効」 (Enabled) or 「無効」 (Disabled).
- **Actions** … the buttons 「有効にする」 (Enable), 「無効にする」 (Disable), 「案内」 (Guide) and 「バックアップコード」 (Backup code).

The 「**書類リンク**」 (Document links) tab shows the issued document links, newest first, up to 100 — including links not tied to any account (those issued from a document's 「ポータル共有」 (Portal sharing) or by emailing a quote).

![Partner portal list (Accounts tab)](../../../assets/screenshots/portal-list-01.png)

Press the contact person's name to open their detail screen. There you can check three things: 「**共有範囲**」 (Sharing scope), 「**発行済みのリンク**」 (Issued links) and 「**閲覧記録**」 (View log).

![Portal account detail (sharing scope, issued links, view log)](../../../assets/screenshots/portal-detail-01.png)

## Creating an account

1. Press 「**新規作成**」 (New). The 「**ポータルアカウントの作成**」 (Create portal account) screen opens.
2. Choose the 「**取引先**」 (Business partner).
3. Enter the 「**担当者名**」 (Contact name).
4. Enter the 「**メールアドレス**」 (Email address). Verification codes are sent to this address.
5. If needed, tick the two sharing-scope options (see "Deciding the sharing scope" below).
6. Press 「**作成**」 (Create). 「**アカウントを作成しました（既定は無効です）**」 (Account created — disabled by default) is shown.

The business partner, contact name and email address are all required. When the account is created, one sharing scope for the chosen business partner is added automatically.

> ⚠️ **Creating the account alone shows nothing.** The person can log in only after you press 「有効にする」 (Enable). **Enabling requires approval through [Privileged access](/manual/en/operations/system/privileged-access/user) (ZU21).**

As a diagram, this is what it takes before the other party can see documents. **Both** enabling and a sharing scope are needed.

```mermaid
flowchart TD
  c["Create the account<br/>(disabled by default)"] --> a["有効にする (Enable)<br/>(needs privileged-access approval)"]
  c --> s["A sharing scope is added<br/>(at creation)"]
  a --> v["The contact person logs in and sees<br/>the documents addressed to their company"]
  s --> v
```

## Editing an account (contact name, email address)

Use the two buttons on the card at the top of the detail screen.

- 「**担当者名を変更**」 (Change contact name) … changes only the displayed name. No approval needed.
- 「**メールアドレスを変更**」 (Change email address) … use when the contact's address changes. Enter the new address and a reason, then press it.
  - Verification codes then go to the new address. Whoever owns that address can log in, so it **needs [privileged access](/manual/en/operations/system/privileged-access/user) (ZU21) approval** (like enabling an account).
  - Changing it **ends all of that person's sessions** and invalidates unused verification codes. Ask them to log in again with the new address.
  - **The old address is told “your email address was changed”** (so a hijack does not go unnoticed). The change goes through even if that notice cannot be sent.
  - You cannot change it to an address another portal account already uses.
  - Document links tied to this person send codes to the new address. Links issued to a specific address keep that address.
  - The change is recorded in the audit log (addresses masked).

## Deciding the sharing scope

One sharing scope is added for the business partner you choose when creating the account. At that point there are two options.

- **支店宛の書類も含める** (Include documents addressed to branches) … when you share at the parent business partner, documents addressed to its branches are visible too (**it never goes up from a branch to the parent**).
- **需要家・出荷先としての書類も含める** (Include documents where it is the end user or ship-to) … also shows documents in which that company is the end user or the ship-to.

> ⚠️ With the second option, "**a distributor's prices may become visible to the end user**". Turn it on only when needed.

You can check the current scope under 「**共有範囲**」 (Sharing scope) on the detail screen. To stop a scope, press 「**失効**」 (Revoke) on its row. When you revoke a sharing scope, the documents in that scope are no longer visible to that person. When there is no sharing scope at all, 「**共有範囲はまだありません（この人には何も見えません）**」 (No sharing scope yet — this person sees nothing) is shown.

> 💡 There is no button for adding a sharing scope later. To change the scope, create the account again.

## Sending the invitation email

Instead of the printed guide you can email the same content. Press 「**案内メール**」 (Invite email) on the person's row in the list or on the detail screen, check the (masked) address, and press 「**送る**」 (Send).

- The email has the login page URL (it opens with the email address filled in), how to log in with a verification code, what they can see, and the sales rep's contact. **No verification code is included.** If it is forwarded, only the owner of the address can log in.
- It is written in the partner's **document language**. Replies go to the sales rep.
- It can be sent **only to enabled accounts**. No approval is needed (sending it grants no one any access).
- Sending is recorded in the audit log.

## Handing over the user guide PDF

A sheet that tells the contact person how to get into the portal. It has a QR code that opens the login screen. The guide is produced in the business partner's language.

1. On that person's row in the list, press 「**案内**」 (Guide). The PDF opens in a new tab.
2. Print it and hand it to the contact person directly.

You can also produce it from the detail screen: 「**この方の案内 PDF**」 (Guide PDF for this contact) is for that one person, and 「**取引先ぶんをまとめて**」 (All contacts of this partner) covers every enabled account of the same business partner (one page per person).

- A guide can be produced **only for enabled accounts**. While disabled, the 「案内」 button is not shown.
- The guide does not contain verification codes or backup codes.
- Opening the QR code or the email link fills in the email address on the login screen. The URL carries a **random value per account**, not the email address itself. Changing the address regenerates the value, so an older guide's QR code no longer shows the new address (it still opens the login screen).
- Partners have their own explanation at 「**ご利用方法**」 (How to use, `/portal/help`) in the portal, linked below the login screen so it can be read before logging in. It explains the document types, the status badges and the order progress labels.

## Showing a single document only (document link)

A way to show just one document without creating an account. Document links are created in two places:

- **The 「ポータル共有」 (Portal sharing) tab on a document's detail screen** … on the detail screens of quotes, order acceptances, delivery notes and invoices (see "Issuing a link from a document's detail screen" below).
- **Emailing a quote** … when you issue a [quote](/manual/en/operations/sales/quote/user) with 「**発行後に顧客へメール送付する**」 (Email it to the customer once issued) ticked, a verified document link is created and emailed to the customer.

| Kind | What happens |
|---|---|
| **本人確認あり** (Verified) | A verification code is sent to the registered address. Even if the link is forwarded, nobody but that person can open it. |
| **リンクのみ** (Link-only) | **Anyone who knows the URL can open it.** Be careful about forwarding. Issuing it requires privileged-access approval. |

### Issuing a link from a document's detail screen

The 「**ポータル共有**」 (Portal sharing) tab appears only when all three of these are true:

- The partner portal can be used in that environment (currently only the test environment)
- The person viewing has the **create** permission for "Partner portal administration"
- The document is in a state that may be shown outside the company — a quote is 「**発行済**」 (Issued) (not expired), an order acceptance is 「**承認済**」 (Approved), 「**確定**」 (Confirmed) or 「**アーカイブ**」 (Archived), a delivery note is 「**発行済**」 (Issued) or 「**納品済**」 (Delivered), and an invoice is 「**発行済**」 (Issued), 「**送付済**」 (Sent) or 「**支払済**」 (Paid). It does not appear for drafts and the like.

1. On the document's detail screen, open the 「**ポータル共有**」 (Portal sharing) tab.
2. Choose 「**本人確認あり（推奨）**」 (With identity check (recommended)) or 「**リンクのみ**」 (Link-only). 「リンクのみ」 can be chosen only while you have privileged-access (ZU21) approval.
3. For a verified link, enter the 「**送信先メールアドレス**」 (Recipient email address). The verification code goes only to this address.
4. Check the 「**有効期間（日）**」 (Valid period (days)). It starts with the **default number of days**, and the line under the field says which setting decided it (partner setting / document type default / global default). Change it if needed (up to 180 days). For a quote, the link never extends past the **quote's valid-until date**, whatever you enter.
5. Press 「**リンクを発行**」 (Issue a link).
6. Copy the URL shown with 「**発行しました。この URL をお渡しください。**」 (Issued. Hand over this URL.) and give it to the recipient.

Issued links are listed under 「**発行済みのリンク**」 (Issued links) on the same tab.

![The 「ポータル共有」 (Portal sharing) tab on an invoice detail screen](../../../assets/screenshots/portal-share-01.png)

### Revoking a link (deleting access)

You can 「**失効**」 (revoke) a link from any of the following. A reason is required.

- The 「**書類リンク**」 (Document links) tab on XP11 (every link, including links not tied to an account, appears here)
- 「**発行済みのリンク**」 (Issued links) on the 「**ポータル共有**」 (Portal sharing) tab, and the 「**送付**」 (Send) tab, of a document's detail screen
- 「**発行済みのリンク**」 (Issued links) on a portal account's detail screen (only links tied to that person)

Revoking is **a request to delete access**. If 「**社外アクセスの変更**」 (External access change) has steps in [Approval settings](/manual/en/operations/configuration/approval-setting/user), it goes through approval (with no steps it is revoked at once).

- **The link stops as soon as you request it** (it no longer opens, and sessions opened with it stop working). If you notice a mis-sent email, you can stop it without waiting for approval.
- Once approved, the revocation is final and the link is marked 「**失効済み**」 (revoked). Sending back or withdrawing restores it.
- The view log is kept.

From a document's 「**送付**」 (Send) tab the same request can also **extend or shorten the expiry** (extension is at most 180 days from now, even with approval).

## Setting the default expiry

How long external recipients can open a document through a document link or email starts from a **default number of days**. There are three levels, and **the more specific one wins**.

| Level | Where it is set |
|---|---|
| Partner × document type | The 「**ポータル**」 (Portal) tab on the business partner (MB11) detail screen. A branch without its own setting uses its parent partner's |
| Document type | 「**社外アクセスの有効期限**」 (External access expiry) on this screen |
| Global | 「**すべての書類（全体の既定）**」 (All documents (global default)) in the same panel |

1. In 「**社外アクセスの有効期限**」 (External access expiry) on the 「**既定の設定**」 (Defaults) tab, press 「**編集**」 (Edit).
2. Enter the days for 「**すべての書類（全体の既定）**」 (All documents (global default)) — required.
3. Enter the days for each document type. **Leave a type blank to use the global default.**
4. Press 「**保存**」 (Save).

- Days range from 1 to 180.
- A **quote** link never extends past the quote's valid-until date, however long the default (so no link can open an expired quote).
- An **invoice** link is extended so it stays open until the payment due date, however short the default (so it does not close before payment). It is not extended when the person issuing it chose a shorter period themselves.
- Changing a default **does not change links that were already issued**.

## Choosing how documents appear (status and number)

You can decide two things about the documents a partner sees on the partner portal:

- **Status** — whether a document shows a badge such as Issued, Sent or Paid. Only the partner-facing statuses are shown; internal intermediate states such as Draft or Importing never appear (an order acceptance shows Confirmed whether it is approved, expanded or archived).
- **Number** — whether the number is shown as **our document number**, the **partner's order number** (the order acceptance's 「顧客注文書番号」, Customer order ref.), or **both**. Delivery notes and invoices use the numbers of the order acceptances they came from; a document covering several orders lists them. Documents without a partner number (such as quotes) show our document number.

The defaults have the same three levels as the expiry, and **the more specific level wins**. Status and number fall back **separately** (a partner setting can decide only the number and leave the status to the document type default).

| Level | Where it is set |
|---|---|
| Partner × document type | The 「**書類の送付**」 (Send documents) tab on the business partner (MB11) detail screen. A branch with no setting uses its parent partner's |
| Document type | 「**ポータルでの書類の見せ方**」 (How documents appear on the portal) on this screen |
| All | 「**すべての書類（全体の既定）**」 (All documents) in 「**ポータルでの書類の見せ方**」 on this screen |

1. In 「**ポータルでの書類の見せ方**」 on the 「**既定の設定**」 (Defaults) tab, press 「**編集**」 (Edit).
2. Choose the Status and Number for 「**すべての書類（全体の既定）**」.
3. Choose them per document type. 「**上の設定に従う**」 (Use the setting above) follows the global default.
4. Press 「**保存**」 (Save).

- The initial default is "do not show status, our document number" — the same as before this feature.
- Changes apply the next time the partner opens the portal. Numbers in PDFs, emails and internal screens do not change.

## Sending analysis

The 「**送付分析**」 (Sending analysis) tab shows how far documents sent to partners got and whether they were read. It counts **documents** (one document sent to several people counts once) and filters the period (30, 90 or 365 days) by **the date sent**. You can also filter by document type and partner.

- Documents sent, emails sent, emails not sent, and the median time to view
- The rates of opened (estimate), link opened, verified, viewed and PDF opened. **Opened (estimate) depends on the mail app and can be wrong**, so base decisions on “link opened” and later
- **Invoices due soon but not viewed** and **documents that expired unread** (each number links to the document's Send tab)
- **Recipients with repeated verification code failures** (3 or more — to check mis-sent emails or abuse)

For finer breakdowns use 「**書類メールの送付**」 (Document mail deliveries) and 「**書類メールの社外での出来事**」 (Document mail events) in Metabase (recipients are masked; no IP or browser).

## Backup codes

For a contact person who cannot receive email, you can issue one-time codes (issuing them requires approval).

> ⚠️ **Once you close this screen, they can never be shown again.** Print them or write them down, and hand them directly to the contact person. **Do not send them by email** (they are the fallback for when email cannot be used).

## View log

Under 「**閲覧記録**」 (View log) on the detail screen, you can check who opened what, when, and from which IP address. If nobody has opened anything yet, 「まだ何も閲覧されていません。」 (Nothing has been viewed yet.) is shown.

## Questions and problems

**Q. The other party says "nothing is displayed".**
A. Either there is no sharing scope, or the account is still disabled. Both can be checked from the admin screen.

**Q. I pressed the enable button and was asked for approval.**
A. That is how it is designed. Because the operation lets someone outside the company see documents, it goes through another person's approval.

**Q. I want a branch's contact person to see the documents addressed to the parent company too.**
A. That is not possible. It only works in the parent → branch direction. Create the account with the parent company chosen as 「取引先」 (Business partner), and tick 「支店宛の書類も含める」 (Include documents addressed to branches).

**Q. I handed over the wrong link.**
A. Revoke it immediately. Any session that is open at that moment ends too.

**Q. I cannot find the 「案内」 (Guide) button.**
A. A guide can be produced only for enabled accounts. Enable the account first with 「有効にする」 (Enable).

<!-- permissions:start -->
## Permissions required

Using this screen requires the **Partner portal administration** (`portal_admin`) permission.

| What you want to do | Permission needed |
| --- | --- |
| Open the screen, view lists and details | Partner portal administration — View |
| Add, change or delete | Partner portal administration — Create / Edit / Delete |

Viewing only needs *View*. Where a screen offers adding, changing or deleting, each of those needs its matching permission.

### Operations that need approval

Holding the permission is not enough for the operations below. You **request them in Privileged Access (ZU21) and may act only for the window someone else approves**.

| Operation | Permission | What it unlocks |
| --- | --- | --- |
| Activate a portal account | Partner portal administration（`portal_admin`）— Update | Gives an external person a standing login to their own documents. |
| Change email address | Partner portal administration（`portal_admin`）— Update | Changes a partner portal account's email address (where verification codes go). Whoever owns the new address can log in, so it goes through approval. |
| Issue backup codes | Partner portal administration（`portal_admin`）— Update | Prints one-time codes that bypass e-mail possession. The paper is the key. |
| Mint a link-only URL | Partner portal administration（`portal_admin`）— Create | Creates a document URL anyone holding it can open. Verified links are not gated. |

Permissions come through roles. If something is missing, ask an administrator.

For the whole picture see [Permissions and roles](../../../permissions).
<!-- permissions:end -->
