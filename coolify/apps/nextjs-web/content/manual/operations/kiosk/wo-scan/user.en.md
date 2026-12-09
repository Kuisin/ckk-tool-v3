---
title: "Shop-floor Tablet — Work Order Scan"
description: "Scan the QR code on a paper work order to open all of that work order's steps."
screenshots: [kiosk-wo-scan-01, kiosk-wo-scan-steps-01]
---
With 「**指示書スキャン**」 (Work Order Scan) on the tablet, you read the **QR code** printed on a paper work order and open **all the steps** of that work order. The operation code is `KS11`.

## What this app does

- Opens a work order by reading its QR code with the tablet camera.
- If the QR code cannot be read, opens it from the **work order number** instead.
- Lists the work order's steps **in process order**, with how far it has progressed.
- Choosing a step opens the same recording screen as 「工程実行」 (Step Execution).

## How it differs from Step Execution

| | Step Execution (`KT11`) | Work Order Scan (`KS11`) |
|---|---|---|
| Steps shown | Only the steps **assigned to you** | **All** steps of the scanned work order |
| Way in | Just open the app | The QR code (or number) of a paper work order |
| Best for | Working through your own tasks for the day | Advancing or checking one work order you have in hand |

Steps with no assignee do not appear in Step Execution. If you have the paper work order, open them from this app.

## Terms used on this page

- **Work order QR code** … the square code printed on the work order form and inspection sheet. It contains only the work order number, not a URL.
- **Work order number (lot number)** … a serial number such as `#9001`, printed on the paper work order and attached to the goods.

## Before you start

- You need the **work order** permission. If the app does not open, contact your system administrator.
- The tablet camera is used to read QR codes. If the camera cannot be used, see the [FAQ](#faq).

## Opening the app

On the app list, press 「**指示書スキャン**」. `KS11` is shown under the app card.

## Opening a work order

![Work Order Scan screen (camera and number entry)](../../../assets/screenshots/kiosk-wo-scan-01.png)

1. Check that the screen shows 「**指示書の QR コードをスキャンしてください**」 (Scan the work order QR code).
2. Hold the QR code on the paper work order inside the camera frame.
3. Once it is read, the screen switches to that work order's steps.

### If the QR code cannot be read (open by number)

1. In 「**番号で開く**」 (Open by number) at the bottom, enter the work order number (e.g. `9001`).
2. Press 「**開く**」 (Open).

> 💡 Scanning something other than a work order QR code (an employee QR card, or another document's QR code) shows 「**指示書の QR コードではありません**」 (Not a work order QR code). Scan the QR code printed on the work order.

## Reading the steps list

![Steps of the scanned work order](../../../assets/screenshots/kiosk-wo-scan-steps-01.png)

- The card at the top shows **指示書 #9001**, the product name, 「**予定数量 ◯ 本**」 (planned quantity), the material, the **marking numbers** and progress such as 「**完了 3 / 6 工程**」 (3 of 6 steps done).
- Below it, the steps are listed **in process order**. Each step card shows its status, assignee, site, quantities and, if set, the **step due date** (shown in red when it has passed and the step is not finished).
- Pressing a step opens the same recording screen as Step Execution. For starting, pausing, completing and entering quantities, see [Recording steps](/manual/en/operations/kiosk/steps/user).
- Steps assigned to someone else show 「**他の担当者の工程です**」 (Assigned to someone else) and only that person can operate them. **Scanning the QR code does not change which steps you can operate.**
- Press 「**もう一度スキャン**」 (Scan again) at the top left to return to the scan screen and open another work order. On the scan screen, 「**アプリ一覧へ**」 (Back to apps) returns to the app list.

## FAQ / troubleshooting [#faq]

**Q. It says 「カメラを起動できません」 (Cannot start the camera).**
A. The tablet's camera permission has been revoked, or another app is using the camera. Contact your system administrator. Meanwhile you can open work orders by number from 「**番号で開く**」.

**Q. It says 「指示書 #◯◯ が見つかりません」 (Work order #◯◯ not found).**
A. There is no work order with that number. Check the number. Draft work orders that have not been approved cannot be worked on until the office approves them.

**Q. I press a step but cannot start it.**
A. The previous step is not finished yet, or the step is assigned to someone else. The reason is shown on the recording screen. See [Recording steps](/manual/en/operations/kiosk/steps/user).

**Q. I don't have the paper work order.**
A. Use 「**指示書一覧**」 (Work Order List, `KW11`) to pick a work order in progress and open the same screen. See [Work Order List](/manual/en/operations/kiosk/wo-list/user).

<!-- permissions:start -->
## Permissions required

Using this screen requires the **Work order** (`work_order`) permission.

| What you want to do | Permission needed |
| --- | --- |
| Open the screen, view lists and details | Work order — View |
| Add, change or delete | Work order — Create / Edit / Delete |

Viewing only needs *View*. Where a screen offers adding, changing or deleting, each of those needs its matching permission.

Permissions come through roles. If something is missing, ask an administrator.

For the whole picture see [Permissions and roles](../../../permissions).
<!-- permissions:end -->
