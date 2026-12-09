---
title: "Shop-floor Tablet — Getting Started"
description: "How to log in with your QR card and start using the shared tablet in the factory."
screenshots: [kiosk-login-01, kiosk-home-01, kiosk-header-menu-01]
---
This page is about the **shared tablet** in the factory (the shop-floor device). It is not a PC. It is a tablet that stays in the work area.

## What you can do with this tablet

- You can see **today's work (the steps)** given to you.
- You can scan the QR code on a work order and open that work order's steps.
- You can record when you **start, pause, and finish** the work.
- You can enter how many pieces you made and how many defects came out.
- You can leave inspection records.

The PC screens (quotes, stock, and so on) do not appear here. This screen is only for recording work on the shop floor.

## Words used on this page

- **QRカード** (QR card) … a card like an employee ID card. You hold it up to log in.
- **PIN** … your own secret number. A new PIN has **6 digits**.
- **端末** (device) … the tablet itself. Only tablets registered by an administrator can be used.
- **工程** (step) … one stage of the work, such as cutting, step machining, or inspection.

## Before you start

- You need **your own QR card**. If you do not have one, ask an administrator to issue it.
- Only tablets **registered by an administrator** can be used. If the screen says 「この端末は登録されていません」 (This device is not registered), please contact an administrator.
- The first time you use it, **you choose your own PIN and register it** (the screen guides you during the steps below).

The steps for preparing a brand-new tablet (installing the app, the registration QR code) are in the administrator [internal documents](/admin-manual/en/system/kiosk-device-setup) (you need to log in and have permission to read them).

## Logging in

1. Check that the tablet shows 「**社員QRカードをスキャンしてください**」 (Please scan your employee QR card).
2. Hold the QR code on your card inside the frame on the screen. Hold it a little away from the screen, in a bright place, and it reads more easily.

![Tablet login screen](../../../assets/screenshots/kiosk-login-01.png)

3. When the card is read, the screen changes to the **PIN entry screen**. Enter your PIN with the number buttons on the screen.
4. The first time a card is used, you choose a new PIN and enter it twice (you enter the same number again to confirm it). A new PIN has **6 digits**. The same digit repeated (`111111`), a run like `123456`, or a repeat like `121212` is refused with「**その PIN は使えません**」(That PIN cannot be used).

After you log in, the list of apps you can use appears.

![App list after logging in](../../../assets/screenshots/kiosk-home-01.png)

> 💡 On a tablet you use often, you can log in just by holding up your card for a while. But **on a tablet you use for the first time, it always asks for your PIN**. Also, even if you keep using it, you must **enter your PIN once every 2 weeks**.

> ⚠️ If you get the PIN **wrong 5 times in a row**, that card **cannot be used for 15 minutes**. Please wait a while and try again. If you are in a hurry, an administrator can reset your PIN.

As a diagram, logging in works like this:

```mermaid
flowchart TD
  scan["Hold up your QR card"] --> q{"Is the PIN asked for?"}
  q -->|"First time on this tablet<br/>Not used for 48 hours or more<br/>2 weeks since the last PIN entry"| pin["Enter your PIN"]
  q -->|"None of these"| home["Logged in (app list)"]
  pin -->|"Correct"| home
  pin -.->|"Wrong 5 times in a row"| lock["The card cannot be used for 15 minutes"]
```

## How to read the screen

The bar at the very top shows the following.

- Left … the name of the person logged in. Press it to switch 「**文字の大きさ**」 (Text size) and 「**言語**」 (Language), or to 「**ログアウト**」 (Log out). When nobody is logged in it shows 「**未ログイン**」 (Not logged in).
- Centre … today's date and the time.
- Right … a dot for the connection status and the name of this tablet (for example "1F 加工場 タブレット"). When a work location is set for this tablet, its name appears next to it. A green dot means all is well. Orange means the tablet is opened in a browser instead of the dedicated app, grey means it is not connected, and red means the tablet is not registered. A blinking dot means the connection is unstable.

![Menu that opens when you tap your name (text size, language, log out)](../../../assets/screenshots/kiosk-header-menu-01.png)

The battery left is shown at the right end of the bar at the very bottom.

On the app list screen, your name appears just below the top bar as 「〇〇 さん」. To the right of it you can switch the **screen language** (日本語 / English / 中文). Switching it does not change what gets recorded.

## Starting your work

The app list has the following four apps.

- 「**工程実行**」 (Run step) (`KT11`) … opens the list of the work given to you. For how to use it, see [Recording Work](/manual/en/operations/kiosk/steps/user).
- 「**指示書スキャン**」 (Scan work order) (`KS11`) … scan the QR code printed on a work order with the camera (you can also type the number by hand), and **all the steps** of that work order appear in step order. Choose a step and the same recording screen as 「工程実行」 opens. Steps given to someone else show 「**他の担当者の工程です**」 (This step belongs to another person) and only that person can operate them. For how to use it, see [Work Order Scan](/manual/en/operations/kiosk/wo-scan/user).
- 「**指示書一覧**」 (Work order list) (`KW11`) … when you do not have the paper work order at hand, pick a running work order (approved or in progress) from a list and open the same step list as 「指示書スキャン」. For how to use it, see [Work Order List](/manual/en/operations/kiosk/wo-list/user).
- 「**作業場所の工程**」 (Work location steps) (`KL11`) … shows the steps waiting at **this machine, this place** rather than steps assigned to you. Use it to find work that was only planned with a date and a location and given to no one in particular. For how to use it, see [Work Location Steps](/manual/en/operations/kiosk/work-location/user).

## When you have finished

- Press 「**ログアウト**」 (Log out) at the top right of the app list screen.
- You can also press your name at the left of the top bar and choose 「**ログアウト**」.
- Even if you forget to press it, you are **logged out automatically after 5 minutes with no use**. When little time is left, 「**あと … で自動ログアウト**」 (Automatic logout in …) is shown. The next person should log in with their own card.

> ⚠️ This is a shared tablet. Please **log out when your work is done**. If you stay logged in, the next person's work is recorded under your name.

## Input fields

| Field | Required | What to enter |
|-------|----------|---------------|
| [QR card](#field-card) | Required | Hold up your own card |
| [PIN](#field-pin) | Conditional | The number you chose |
| [Language](#field-language) | — | The language on screen |

### QR card [#field-card]

Hold your own card up to the tablet's camera. Cards are issued **per person**. Do not use someone else's — the record is kept under their name.

### PIN [#field-pin]

The number you chose. A new PIN has **6 digits**; the same digit repeated, a run like `123456`, or a repeat like `121212` cannot be used. A PIN you registered earlier with 4 digits keeps working (after an administrator resets it, the next PIN you choose has 6 digits).

You are always asked for it when:

- you use the card on **that tablet for the first time**
- you have not used the card on that tablet for **48 hours or more**
- **two weeks** have passed since you last entered it

The text on the PIN screen tells you why you are being asked:

- 「**この端末で 48 時間以上使われていない（または初めて使う）ため、本人確認が必要です。**」 (Identity verification is required because this card has not been used on this device for 48 hours or more (or this is its first use here).) … the first or second case above
- 「**前回の PIN 確認から 2 週間たったため、本人確認が必要です。**」 (Identity verification is required because two weeks have passed since your last PIN check.) … only the third case above

Otherwise, holding up the card is enough. **Five wrong tries in a row locks it for 15 minutes.** If you forget it, ask an administrator to reset it.

### Language [#field-language]

The language shown on screen — Japanese, English or Chinese.

## Questions and problems

**Q. Nothing happens when I hold up my card.**
A. Check that the QR code is not dirty and that it is inside the frame on the screen. In a dark place it can be hard to read. If it still does not work, the card may have expired or been stopped, so please check with an administrator.

**Q. I see 「カードが無効です。管理者に確認してください。」 (This card is not valid. Please check with an administrator.)**
A. That card has been stopped, or it has not been given to anyone yet. Please contact an administrator.

**Q. I forgot my PIN.**
A. You cannot restore it yourself. Please ask an administrator to reset your PIN. After the reset, you can choose a new PIN at your next login.

**Q. It asks for my PIN every time.**
A. Your PIN is needed when you use that tablet for the first time, when you have not used that tablet for a while (more than 48 hours), and when 2 weeks have passed since you last entered your PIN.

**Q. Someone else is still logged in.**
A. They are logged out automatically after 5 minutes with no use. If you are in a hurry, ask that person to log out.

**Q. The screen says 「この端末は登録されていません」 (This device is not registered).**
A. That tablet has not been registered yet, or its registration has been removed. Please contact an administrator.

<!-- permissions:start -->
## Permissions required

Opening this screen needs no special permission, but the operations below each need one.

### Permissions per operation

| What you want to do | Permission needed |
| --- | --- |
| Use the apps after logging in (step execution, work order scan, work order list, work location) | Work order（`work_order`）— View |

Permissions come through roles. If something is missing, ask an administrator.

For the whole picture see [Permissions and roles](../../../permissions).
<!-- permissions:end -->
