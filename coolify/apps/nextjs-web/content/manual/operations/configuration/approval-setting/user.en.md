---
title: "Approval Settings — User Manual"
description: "An app for deciding how many approval steps each document goes through, and who can approve each step. You can also register a stand-in who approves for someone who is away, for a set period."
screenshots: [master-approval-setting-list-01, master-approval-setting-new-01, master-approval-setting-members-01, master-approval-setting-member-add-01, master-approval-setting-delegate-add-01]
---
This app is for deciding **how many approval steps each document goes through** and **who can approve**. The operation code is `CA11`.

You line up the approval steps a document must pass before it can be confirmed, per document type. Each step names a group, and only the people in that group can approve it. **A person who is not in the group cannot approve.**

## What you can do with this app

- Set an **approval flow** per document (which group approves at which step).
- Choose per step whether **any one person** is enough, or **everyone** must approve.
- Turn **approval on or off** per document type.
- Change the steps depending on the document's contents, such as the amount (**conditional flows**).
- Add approval steps only when a value was not carried over from the previous document (**custom value approval**).
- Make **groups** of people who approve.
- Add and remove **members** in a group — permanent members, or members **for a set period**.
- When the person in charge is away on a business trip or on holiday, register a **stand-in** (a person who approves instead) for a set period.
- Stop a group you no longer use without deleting any records.

## Words used on this page

- **Approval** … checking the content and agreeing that it may go ahead.
- **Approval flow** … the order of approvals a document passes before it is confirmed. One flow per document type.
- **Step** … one approval in the flow. You can name it freely ("First approval", "Department approval", …).
- **Group** … a set of people who can approve. An approval request goes to this group, not to a person.
- **Member** … a person who can approve in that group. Only these people can approve.
- **Fixed-term member** … a person who is part of the group, and can approve, only during a set period.
- **Stand-in** … a person who approves **on behalf of** the real approver while they are away. The approval record keeps who they stood in for.

> 💡 **A fixed-term member is not the same as a stand-in.** A fixed-term member is a member in their own right, just for that period. A stand-in presses the button for someone else, and the original approver's name stays in the record. Use a fixed-term member for a temporary transfer or extra help; use a stand-in to cover someone's absence.

## Before you start

- You need the **master** permission to use this app.
- You can only add people who are already registered in the system. If a name does not appear, check that their company account has been created first.

## How the screen is laid out

Opening the app shows three tabs.

- **Approval flows** … the approval steps per document (the tab that opens first).
- **Custom value approval** … approval steps added only when a value was not carried over from the previous document.
- **Approval groups** … the list of groups of people who can approve.

## Setting an approval flow

The 「**承認フロー**」 (Approval flows) tab shows one card for each type of document that can go through approval.

> 📷 A screenshot of this screen will be added at the next capture run.

- There are 16 types: **Order acceptance**, **Work order**, **Material purchase order**, **Purchase request**, **Workflow change**, **Order acceptance cancellation request**, **Internal documents**, **Design request**, **Delivery order**, **Stock-take**, **Invoice**, **Invoice payment**, **Drawing version**, **Work order close-out**, **Machining program change** and **External access change**. Some of them go through approval only in particular situations.
  - **Workflow change** … approval for adding, editing or removing step branches on an approved / in-progress work order.
  - **Order acceptance cancellation request** … approval for cancelling a confirmed order acceptance as a whole (there is no per-line cancellation).
  - **Delivery order** … approval only when shipping more or fewer than ordered (a quantity variance). A shipment of exactly the ordered quantity does not go through approval.
  - **Invoice** … approval only when issuing an invoice with extra charges added from the charge items master.
  - **Invoice payment** … approval for marking an invoice as paid.
  - **Work order close-out** … approval for stopping a work order in progress and returning the parts in the flow to stock as WIP.
  - **Machining program change** … approval for adding, editing, versioning, deleting or retiring the machining programs of a drawing version ([drawings](/manual/en/operations/production/design-file/user)).
  - **External access change** … approval for extending or shortening the expiry of a document link sent to a partner, or deleting the access (the Send tab on the document, [Partner portal](/manual/en/operations/integrations/portal/user)). A deletion stops the link as soon as it is requested; approval makes it final and sending back restores it.
- **Price lists** and **forms** are not on this tab. Price lists are set in the 「**独自値の追加承認**」 (custom value approval) tab (see [custom value approval](#custom-value-approval)). Approval for a form is set per form, on the [forms](/manual/en/operations/general/forms/user) screen.
- Each card lists its steps as "1 First approval Plant manager · Any one person". A card with conditional flows shows 「**条件付き N 本**」 (N conditional flows).
- A document with no steps, which therefore cannot request approval, gets a red line on the left of its card and the note 「**未設定 — この書類は承認依頼を出せません**」 (not set — approval cannot be requested for this document). In that state the request button will not take you anywhere, so set up steps or turn off 「承認を使う」 (use approval) (see [Documents that do not use approval](#approval-policy)).
- A card for a document that proceeds without approval shows 「**承認なし**」 (no approval). Workflow change, order acceptance cancellation request, delivery order, stock-take, invoice, invoice payment, drawing version, work order close-out, machining program change and external access change start with no steps, so they are **applied immediately without approval** (so sites that do not run approvals are not blocked). Set up steps if you want them approved.
- Each card also shows the **permission needed to approve** it — being able to **view or edit** that document (for example, an order acceptance needs read/edit rights for "Order acceptance"). There is no approve-action permission: **who can approve is decided solely by the approval groups on this screen**, and someone who cannot open the document cannot approve even when they are in the group.
- Every step carries a badge for the people who can approve it right now.
  - **N can approve** (green) … everyone in the step has the permission.
  - **N of N without permission** (red) … those people are turned away when they press Approve. Hover the badge to see their names.
  - **No members** (red) … nobody can approve that step at the moment, so a request would stall there.
  - **N can approve (N limited)** (yellow) … they have the permission, but only for their own sites, so documents outside that range cannot be approved by them.
- A card with any of these problems also gets the red line on the left (except cards whose 「承認を使う」 is off).

To set it up, press **Edit** on the card (**Set up** when it is empty).

1. Press **Add step** to add one approval step.
2. Enter the step's name in 「**名称（日本語）**」 (name in Japanese) (for example First approval, Department approval). It starts filled in as 「第N承認」 (Nth approval).
3. Choose the **Approval group** that approves that step.
4. Choose **Any one person** or **Everyone**.
   - **Any one person** … the step passes as soon as one person in the group approves.
   - **Everyone** … the flow does not move on until every member of that group has approved.
5. To change the order, swap steps with the **↑** and **↓** buttons. The step numbers are renumbered for you.
6. Remove a step you do not need with the **bin** button.
7. Press **Save**.

You cannot save with no steps at all (「**承認ステップを 1 段以上設定してください**」, set at least one approval step, appears). To stop approval, turn off 「承認を使う」 (use approval) instead of removing the steps. Choosing a disabled group, or a group with nobody who can approve right now, shows 「**第 N 段の承認グループは無効、または今承認できるメンバーがいません**」 (the approval group of step N is disabled or has no member who can approve now) and the flow is not saved.

Once a group is chosen, the same badge and the member names appear below it as **people who can approve this step** — so you can check before saving that the group you picked really can approve.

### A setting only for Workflow change — the apply mode

The edit page for **Workflow change** has, besides the steps, an **Apply mode** field (a setting this document type alone has). Switching it is saved immediately, on the spot.

- **Pre-approval (applied after approval)** … the change is held until the approval finishes, and is reflected in the steps only once the final approval is given (this is the initial setting).
- **Post-approval (applied immediately)** … the change is reflected in the steps first, and then the approval goes round. Choose this when you do not want to keep the floor waiting. However, **even when it is sent back, the steps are not put back automatically**. A red warning appears on the work order screen and stays until you deal with it — fixing the steps by hand if needed — and mark it as checked.

As a diagram, the two modes differ like this:

```mermaid
flowchart TD
  chg["A workflow change is submitted"] --> mode{"Apply mode"}
  mode -->|"Pre-approval"| hold["The change is held"]
  hold -->|"Final approval is given"| app1["Reflected in the steps"]
  mode -->|"Post-approval"| app2["Reflected in the steps first"]
  app2 --> appr["The approval goes round"]
  appr -.->|"Sent back"| warn["The steps are not put back automatically<br/>Red warning on the work order<br/>stays until marked as checked"]
```

> ⚠️ **Changing the settings does not affect documents that are already in approval.** A document in progress runs to the end with the settings as they were when the approval was requested. Changes apply to approval requests made from now on.

## Turning approval off for a document type (the 「承認を使う」 switch) [#approval-policy]

Each card on the 「承認フロー」 (approval flow) tab has a 「**承認を使う**」 (use approval) switch. You can choose, per document type, whether it goes through approval.

| Switch | Has steps | Has no steps |
|--------|-----------|--------------|
| On | Approved through the steps in order | **Approval cannot be requested** (the card turns red) |
| Off | Proceeds without approval (steps are kept but not used) | Proceeds without approval |

- **When it is off**, pressing 「**承認依頼**」 (request approval) on that document puts it straight into the same state as after approval (approved, etc.). Whatever normally happens on approval — reserving stock, notifying the next step — still happens. The history records 「**承認なし（承認設定で OFF）**」 (no approval — turned off in approval settings).
- The steps are not deleted. If you turn it back on, the remaining steps are used as they are.
- A document type whose switch has never been touched **behaves as before** (the card says 「**まだ設定していません（いまの動きを表示しています）**」, not set yet — showing the current behaviour). Until now, some types could not request approval without steps (order acceptance, work order, purchase request, material purchase order, design request, internal documents) and others passed through without approval when there were no steps (delivery quantity variance, invoice, invoice payment, drawing versions, process flow changes, order acceptance cancellation, stock-take, work order close-out, machining program change, external access change). Once the switch is changed, the table above applies.
- Only people who can edit master data can move the switch. Each change is recorded in the activity log.

> ⚠️ A document already part-way through approval is not stopped by changing the switch. It finishes with the approval it was requested under.

## Splitting the flow by document content (conditional flows)

You can vary the approval steps by what is in the document (amount, type and so on) — for example "material purchase orders of ¥500,000 or more get an extra executive step" or "direct-to-user order acceptances go through the sales manager".

Set this up in the "**条件付きフロー**" (conditional flows) section of the edit page.

- A rule = **conditions** (matched when all of them hold) + **its own approval steps**.
- At the moment an approval request is submitted, rules are evaluated **top to bottom** and the **first matching rule's** steps are used. Documents that match no rule proceed with the **default flow** configured above.
- The available condition fields depend on the document type.
  - **Order acceptance** … total amount / delivery method / assigned site
  - **Work order** … type (made-to-order / from stock) / planned quantity
  - **Material purchase order** … total amount
  - **Purchase request** … line count
  - **Workflow change** … the work order's type / the work order's planned quantity
  - **Work order close-out** … the work order's type / the work order's planned quantity
  - **Order acceptance cancellation request** … the order acceptance's total amount / the order acceptance's delivery method
  - **Design request** … trigger / request kind / priority
  - **Delivery order** … total shipped quantity / ship-from site
  - **Stock-take** … site / number of differences
  - **Invoice** / **Invoice payment** … total amount
  - **Internal documents** / **Drawing version** / **Machining program change** / **External access change** … no fields can be used as conditions
- Use "**条件付きフローを追加**" to add a rule with its name, conditions and steps. A rule with **no conditions matches every document** (rules below it and the default flow are never reached — mind the order).
- Use **↑ ↓** to change the evaluation order and the switch to enable / disable a rule.
- Conditional flows **replace** the default flow; they do not create an approval gate on their own. A document type with no default flow cannot submit approval requests even if rules exist — always configure the default flow too.

As a diagram, this is how the flow to use is picked:

```mermaid
flowchart TD
  req["An approval request is submitted"] --> ev{"Conditional flows are<br/>checked from the top"}
  ev -->|"The first one that matches"| rule["Goes through that rule's<br/>own approval steps"]
  ev -->|"None matches"| def["Goes through the default flow"]
```

> ⚠️ As with the default flow, **changes take effect from the next approval request**. Documents already in approval are unaffected.

## Adding approval only for custom values (custom value approval) [#custom-value-approval]

This adds approval steps **at the end** only when a document has **values not carried over from the previous document** (custom values). It is set **separately** from the regular approval flow, per document. The 「**独自値の追加承認**」 (custom value approval) tab of the approval settings shows cards for price lists and order acceptances; press 「**設定**」 (Set up) — or 「**編集**」 (Edit) once set — on a card to build the steps. Steps are built the same way as in an approval flow.

- **Price list** … a base unit price not taken from a price estimate, a base unit price different from the estimate, or a manually set tier price (custom) counts as a custom value. Price lists have no regular approval flow, so they go through these steps only when they have custom values. Saving submits the approval request automatically, and **until it is approved the price list is not used to price quotes or order acceptances**.
- **Order acceptance** … line unit prices that are not from the price list (overridden, differing from the price list, no price list, or no quantity tier) count as custom values. If even one line has one, these steps are added **after** the regular flow (or the matching conditional flow) when the approval request is submitted.

With no steps there is no additional approval (as before). Here too, **changes take effect from the next approval request**.

## Making a group

Open the **Approval groups** tab and press **New** at the top right.

![Approval group list screen](../../../assets/screenshots/master-approval-setting-list-01.png)

1. Enter the group's name in 「**名称（日本語）**」 (name in Japanese) (for example Plant manager, Manufacturing manager). English and Chinese names can be entered from the 「**多言語**」 (Translations) button beside it. They can be left empty.
2. Leave 「**有効**」 (enabled) on.
3. Press **Save**.

![Approval group creation form](../../../assets/screenshots/master-approval-setting-new-01.png)

Saving opens the detail screen. Add members there. The group you made can then be chosen for any step of any approval flow.

> 💡 A group does not itself know "which step" it is. You can use the same group for several documents and several steps.

## Adding members (adding people who can approve)

1. On the group's detail screen, open the **Members** tab.
2. Press **Add member**.
3. Type a name in **Search by name or username** and pick the person to add.
4. Leave **Permanent** selected if they should approve indefinitely. To set a period, choose **Fixed term** and enter **Start** and **End**. Add a **Note** with the reason if you like.
5. Press **Add**.

![Members tab of an approval group](../../../assets/screenshots/master-approval-setting-members-01.png)

![Member add screen](../../../assets/screenshots/master-approval-setting-member-add-01.png)

Above the member table you can see **which documents this group approves and the permission that requires**. A group that is not used in any approval flow says so (adding members to it does nothing).

The member table shows **Name / Username / Term / State / Approval permission**. The state is one of:

- **Permanent** … no period set; can always approve.
- **Active** … fixed term, and currently inside the period. Can approve.
- **Scheduled** … fixed term, but the start has not been reached. Cannot approve yet.
- **Ended** … fixed term, and the end has passed. Can no longer approve.
- **Disabled** … stopped by hand; cannot approve regardless of the period.

The **Approval permission** column shows one badge per document this group approves. **Green** … they can approve. **Yellow** … they have the permission but only within their own sites. **Red** … they cannot view or edit that document and are turned away when they press Approve. Permissions come from **roles in User management (ZU11)**, not from this app.

> 💡 The same column appears for stand-ins on the **Stand-ins** tab. A stand-in approves with **their own** permission, so they also need approval rights for the document.

The buttons on the right of each row let you **change the term**, stop that member temporarily (**Disable**), or take them out of the group (**Delete**).

> 💡 Use "Disable" for stepping away from approvals for a while, "Remove" when the person is no longer involved, and "Fixed term" when the end is known in advance.

## Registering a stand-in (cover for someone who is away)

When an approver is away on a business trip or on holiday, you can hand approval to someone else for a set period.

1. On the group's detail screen, open the **Stand-ins** tab.
2. Press **Add stand-in**.
3. Choose the real approver in **Original approver**. Only members who can currently approve in this group appear here.
4. Choose the person who approves instead in **Stand-in**.
5. Enter **Period (start)** and **Period (end)**.
6. Add a **Reason** such as "business trip / holiday" if you like (it can be left empty).
7. Press **Add**.

![Stand-in add screen](../../../assets/screenshots/master-approval-setting-delegate-add-01.png)

Once the registered period passes, the stand-in stops working automatically. You do not need to delete it by hand. To end it early, delete the row from the stand-in table.

## Checking what is in a group

The detail screen has four tabs.

- **Group information** … check the name.
- **Members** … the list of people who can approve, with their term and state.
- **Stand-ins** … the stand-ins currently registered, with original approver, stand-in, period and reason.
- **History** … a record of who changed members or stand-ins, and when.

To correct the name, press **Edit** at the top right. The **…** button (three dots) next to it offers **Disable** and **Delete**.

## Input fields

The fields you enter on the approval flow and approval group screens.

| Field | What to enter |
|-------|---------------|
| [Step name](#field-step-name) | What that approval step is called |
| [Approval group](#field-group) | The group that approves that step |
| [How the step passes](#field-mode) | Whether any one person is enough, or everyone must approve |
| [Name](#field-name) | The name of the group |
| [Active](#field-active) | Clear it and that group is no longer used for approvals |
| [Start](#field-valid-from) | When a fixed-term member starts being able to approve |
| [End](#field-valid-until) | When a fixed-term member stops being able to approve |

### Step name [#field-step-name]

What that approval step is called. Use wording that makes sense in your company, such as "First approval" or "Department approval". This name appears on the document screen and in the pending-approvals list.

### Approval group [#field-group]

The group that approves that step. Only members of the group you choose here (or their in-period stand-ins) can approve that step.

### How the step passes [#field-mode]

Whether any one person is enough, or everyone must approve. **Any one person** moves on to the next step as soon as one person in the group approves. **Everyone** does not move on until every member as of the moment the approval was requested has approved.

### Name [#field-name]

The name of the group. This is the name shown when choosing a group for a step of an approval flow.

### Active [#field-active]

Clear it and that group is no longer used for approvals. Members and stand-ins are set on the detail screen.

### Start [#field-valid-from]

When a fixed-term member starts being able to approve. It does not apply to permanent members. Before this moment they do not appear as an approver.

### End [#field-valid-until]

When a fixed-term member stops being able to approve. It does not apply to permanent members. Once it passes they can no longer approve automatically, so there is nothing to delete by hand.

## Questions and problems

**Q. It says no approval flow is set up, and I cannot request approval.**
A. That document has no approval flow yet. Open its card on the **Approval flows** tab and set up at least one step.

**Q. Someone who was asked to approve says they cannot.**
A. Three things must line up: (1) they can **view or edit** that document (green in the Approval permission column), (2) they are a **member of the group** for that step, and (3) their state is **Permanent** or **Active** (**Disabled**, **Scheduled** and **Ended** cannot approve). Check the step's group on the Approval flows tab, then check all three on that group's Members tab.

**Q. A member's approval permission is red (no permission).**
A. They do not have permission to view or edit that document. Permissions come from roles, so check that person in **User management (ZU11)** — this app cannot change them. Pass on the permission name shown on the card or badge.

**Q. It says "N limited" in yellow.**
A. They have the permission, but only within their own sites. They can approve documents inside that range and not outside it. If they need to approve company-wide, review the scope of their permission in User management (ZU11).

**Q. A step set to "Everyone" does not move on after one person approves.**
A. That is how it works. "Everyone" waits until every member as of the approval request has approved. The document screen shows "N remaining" with the names of those who have not approved yet.

**Q. I added a step but the number of steps on a document in progress has not changed.**
A. That is intended. A document in progress runs to the end with the settings as they were when the approval was requested. The new step count applies to approval requests made from now on.

**Q. It says the person is already a member.**
A. They are already in this group. Look for the name in the list on the **Members** tab. If it is disabled, the button on the row puts it back to active.

**Q. It says a fixed-term member needs both a start and an end.**
A. Only one of them was entered. Enter both, or switch to **Permanent**.

**Q. It says the end must be later than the start.**
A. The end is the same as, or earlier than, the start. Enter them again.

**Q. It says the original approver must be an active member of this group.**
A. The real approver you want covered is not a member of this group, or is disabled or outside their period. Add or re-activate them on the **Members** tab first.

**Q. It says the original approver and the stand-in must be different users.**
A. The same person is chosen for both. Choose someone else as the person who approves instead.

**Q. I cannot delete a group.**
A. It cannot be deleted while it is used by a step of an approval flow (including conditional flows, custom value approval and form approval), or while an [inspection template](/manual/en/operations/masters/inspection-template/user) names it as its approval group. Take it out of those first, or use **Disable** instead of deleting. Disabling stops it being used for new approvals and leaves the existing records as they are.

<!-- permissions:start -->
## Permissions required

Using this screen requires the **Master data** (`master`) permission.

| What you want to do | Permission needed |
| --- | --- |
| Open the screen, view lists and details | Master data — View |
| Add, change or delete | Master data — Create / Edit / Delete |

Viewing only needs *View*. Where a screen offers adding, changing or deleting, each of those needs its matching permission.

Permissions come through roles. If something is missing, ask an administrator.

For the whole picture see [Permissions and roles](../../../permissions).
<!-- permissions:end -->
