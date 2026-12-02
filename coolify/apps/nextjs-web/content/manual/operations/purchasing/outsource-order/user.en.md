---
title: "Outsourcing Orders — User Manual"
description: "An app that shows, in one list, the machining work you have asked outside companies to do — where it is now and when it is due back."
screenshots: [outsource-order-list-01, outsource-order-list-02, outsource-order-work-order-01, outsource-order-step-01]
---
This is the **外注依頼** (outsourcing orders) app, where you check in one list the machining work you have asked outside companies to do. The operation code is `PS11`.

> ⚠️ This app is still being prepared, so it may not appear on the live system yet. If you cannot find it, please ask the person in charge at your company.

> This app belongs to … [Purchasing flow](/manual/en/process/purchasing)

## What you can do with this app

- You can see all the machining work you have asked outside companies to do, in one table.
- You can see at a glance which work is at which company, and when it is due back.
- You can show only the items that have not come back yet.
- Click a row you are interested in and you go straight to the work screen for that step.
- It is handy first thing in the morning, to check what is due back today.

## Words used on this page

- **外注** (outsourcing) … asking an outside company to do part of the machining, such as centreless grinding or coating.
- **外注先** (outsourcing partner) … the company doing the work for you.
- **工程** (step) … one stage of the work of making a product.
- **指示書** (work order) … the instruction that says "make this many of this product". The steps are listed inside it.
- **依頼日** (sent date) … the day you sent the items to the outside company.
- **入荷予定日** (expected return date) … the day the finished work is expected to come back.
- **入荷日** (return date) … the day it actually came back.

## Before you start

This app is a **view-only screen**. You cannot add new outsourcing from here.

To make outsourcing appear in this list, open a step in a [work order](/manual/en/operations/production/work-order/user), choose 「**外注**」 (outsourced) as the place where it is done, and name the outsourcing partner. Partner companies are registered in the [business partner master](/manual/en/operations/masters/business-partner/user).

As a diagram, this is what you enter where:

```mermaid
flowchart TD
  wo["On a work order step, choose<br/>「外注」 (Outsourced) as the execution<br/>location and name the subcontractor"] --> list["It appears in the outsource order list<br/>(this app — view only)"]
  list -->|"Click the row"| step["Enter the dates under 「外注日程」<br/>(Outsourcing schedule) on the step screen"]
  step -.->|"Saved dates show up"| list
```

You need outsourcing order permission to view this screen. If the screen does not open, please ask the person in charge at your company.

## How to read the screen

When you open the app, you see a list of the steps that have been sent out for outsourcing.

![Outsourcing order list](../../../assets/screenshots/outsource-order-list-01.png)

- **依頼番号** (request number) … a number starting with `OUT-`. The system adds it when a 「依頼日」 (requested date) is entered for the step. Rows without a requested date show 「—」.
- **指示書番号** (work order number) … a blue number. Click it to open the [work order](/manual/en/operations/production/work-order/user) screen.
- **製品** (product) … the name of the product being made by that work.
- **工程名** (step name) … the name of the work you asked for, such as centreless grinding.
- **外注先** (outsourcing partner) … the name of the company doing the work.
- **依頼日 / 入荷予定日 / 入荷日** (sent date / expected return date / return date) … the day you sent it, the day it should come back, and the day it actually came back. Dates that have not happened yet are shown as 「—」.
- **状態** (status) … grey is 「未着手」 (not started), blue is 「進行中」 (in progress), green is 「完了」 (finished), and red is 「キャンセル」 (cancelled).

Type a request number, a work order number, a product, a step, or a partner into the search box at the top to narrow down the list. You can also narrow it down with 「**外注先**」 (outsourcing partner) and 「**状態**」 (status) on the right.

If you handle documents of two or more of our companies, a small badge with the company code (for example `TSP`) appears next to the number ([company badge](/manual/en/operations/organization/own-company/user#company-badge)).

![Outsourcing order list narrowed down by status](../../../assets/screenshots/outsource-order-list-02.png)

> 💡 The choices in 「外注先」 (outsourcing partner) are built automatically from the companies that appear in this list. A company you have not sent work to yet does not appear as a choice.

## Making outsourcing appear in this list

You cannot add it from this app. On the [work order](/manual/en/operations/production/work-order/user) screen, choose 「**外注**」 (outsourced) as the place where the step is done and name the partner company, and it appears in this list.

![Step list in a work order (an outsourced step)](../../../assets/screenshots/outsource-order-work-order-01.png)

In the step list of a work order, outsourced steps carry an orange 「**外注**」 (outsourced) badge.

## Entering and fixing the dates

You cannot enter the sent date, expected return date, or return date in this list. You enter them on the work screen of the step.

1. In the list, click the row whose dates you want to enter.
2. The work screen for that step opens.
3. Look for the 「**外注日程**」 (outsourcing schedule) box near the bottom.
4. Enter 「**依頼日**」 (sent date), 「**入荷予定日**」 (expected return date), and 「**入荷日**」 (return date).
5. If you know the cost, enter 「**外注費**」 (outsourcing cost) as well.
6. Press 「**外注日程を保存**」 (Save outsourcing schedule).

![The 「外注日程」 box on the step work screen](../../../assets/screenshots/outsource-order-step-01.png)

Once you save, the dates also appear in the outsourcing order list. When you enter the requested date for the first time, a number appears in the list's 「**依頼番号**」 (request number) column.

## Input fields

This screen has no input boxes. It is **a list for seeing the steps that were sent out to a supplier**.

The details (supplier, request date, expected date, received date) are entered on **the step inside the work order**. This screen simply gathers the result.

| Filter | What it changes |
|--------|-----------------|
| [Supplier](#field-supplier) | Which company's work is shown |
| [Status](#field-status) | Narrow by how far the step has got (not started, in progress, completed, cancelled) |
| [Search](#field-search) | Find by request number, work order number, product, step or supplier |

### Supplier [#field-supplier]

Which company's work is shown.

### Status [#field-status]

Narrows by how far the step has got (not started, in progress, completed, cancelled). To find **work that is past its expected date but has not come back**, narrow the status to 「進行中」 (in progress) or similar, sort by the 「入荷予定日」 (expected date) column, and look at rows whose 「入荷日」 (received date) is 「—」.

### Search [#field-search]

Finds by request number, work order number, product, step or supplier. Clicking a row opens the work screen of that step (click the blue work order number to open the work order screen).

## Questions and problems

**Q. The list is empty.**
A. There is no work order with an outsourced step yet. The screen shows 「**外注工程がありません（指示書の工程で外注を選ぶと表示されます）**」 (There are no outsourced steps — they appear once you choose outsourced for a step in a work order). Choose 「外注」 (outsourced) as the place where a step is done in a [work order](/manual/en/operations/production/work-order/user) and it will appear.

**Q. There is no 「新規作成」 (New) button in the list.**
A. This app is view-only. Outsourcing is registered as a step in a work order. You never create a document here.

**Q. I click a date box but I cannot type in it.**
A. You cannot change dates in the list table. Click the row to open the work screen for the step, and enter them in the 「外注日程」 (outsourcing schedule) box.

**Q. I opened the work screen, but the date boxes are grey and I cannot type in them.**
A. One of two things. Either the work order has not been approved yet (so the work cannot be started), or someone else is working on that step and the screen shows 「**別のユーザーがセッション中です**」 (Another user is working on this). Check the status of the work order, or speak to the person working on it.

**Q. The outsourcing partner shows 「—」.**
A. No partner company has been named for that step. Open the step on the work order screen and name the partner.

**Q. Do I also order material here?**
A. No. Buying material is done in [material purchase order](/manual/en/operations/purchasing/purchase-order/user). This app lists only the machining work you ask outside companies to do.

<!-- permissions:start -->
## Permissions required

Using this screen requires the **Outsource order** (`outsource_order`) permission.

| What you want to do | Permission needed |
| --- | --- |
| Open the screen, view lists and details | Outsource order — View |
| Add, change or delete | Outsource order — Create / Edit / Delete |

Viewing only needs *View*. Where a screen offers adding, changing or deleting, each of those needs its matching permission.

Permissions come through roles. If something is missing, ask an administrator.

For the whole picture see [Permissions and roles](../../../permissions).
<!-- permissions:end -->
