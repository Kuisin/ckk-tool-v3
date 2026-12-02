---
title: "User Settings Manual"
description: "Settings for your own account. Open them from the avatar menu (top right) → Profile / Notification Settings / Home Screen Settings / Display Settings / My permissions."
screenshots: [profile-home-01, profile-preferences-01]
---
Settings for your own account. Open them from the avatar menu (top right) → **Profile** / **Notification Settings** / **Home Screen Settings** / **Display Settings** / **My permissions**.

> 💡 All of your personal settings live in that avatar menu. There is no settings button on the home screen.

## Profile

- **Display name / username**: synced from the company directory (AD). Ask IT to change them. The profile screen also shows your account type and last login (your department appears only in the header avatar menu).
- **Approval groups**: the approval groups you belong to. Whether you can approve documents is decided by the groups listed here. Ask an administrator to change them.
- **Email (notification address)**: the address that receives notifications. If empty, no email notifications are sent.

### Profile photo

- Upload your own photo from "Set photo" on the profile screen ("Change" once one is set). Choosing an image opens a square-crop dialog — adjust the position and size, then save.
- The saved photo is stored in two sizes; the same photo is used for the header icon and for the small icons in lists and history.
- Photos are never pulled from the company directory (AD) — they are set inside this system. The trash button deletes the photo, reverting to your name initials.

## Password

- If you sign in with SSO, your password is managed by your company account.
- To change a system-account password, use the 「**パスワード変更**」 (Change password) box on the profile screen. Enter 「現在のパスワード」 (current password) and the new password twice (8 characters or more), then press 「**パスワードを変更**」 (Change the password). This box is shown only for accounts that have a password in this system.

## Notifications

- **In-app**: delivered to the bell in the header. Use "Mark all read" to clear them.
- **Email**: sent to the address on your profile.
- **Push**: enable per device under **Notification Settings** in the avatar menu to receive lock-screen / desktop notifications.
- **Channel toggles**: under 「**通知チャネル**」 (Notification channels) at the top of **Notification Settings** are on/off switches for "Email notifications" and "Push notifications". Turning email notifications off stops approval-request and other emails.

## Enabling push per platform

- **Chrome / Edge (desktop)**: **Notification Settings** in the avatar menu → "Enable on this device", then choose **Allow** in the browser permission prompt.
- **Android (Chrome)**: same steps. If an "Install app" button appears, installing adds a home-screen icon (optional). Chrome's notifications must also be allowed in the OS settings.
- **iPhone / iPad (iOS 16.4+)**: push cannot be enabled from a Safari tab. Use Safari's Share button → **Add to Home Screen**, reopen the app from the "CKK" home-screen icon, then press "Enable on this device".
- If you blocked notifications by mistake, set the site's notification permission back to **Allow** in the browser settings, then enable again.

## Registered devices

- Under **Notification Settings → Registered devices**, review and remove devices where push is enabled. The profile screen has the same list under 「**プッシュ通知の登録デバイス**」 (Devices registered for push), where 「**解除**」 (Release) removes one. Remove any device you no longer use.

## Home screen settings

Use **Home Screen Settings** in the avatar menu to customize your home screen layout.

**This screen opens read-only.** It lists your current favorites and display mode; press 「**編集**」(edit) at the top right to change them. Pressing save returns it to the read-only view.

- **Favorite apps** — click the cards to select apps; they appear together as "Favorites" at the top of the home screen, in the order you selected them.
- **Display mode** — switch between **Standard (by category)** and **Custom (by group)**. In custom mode, apps are arranged by the groups you create; apps not assigned to any group are collected under "Other".
- **Custom groups** — type a name into "New group" to add one. Each group can be renamed, moved up/down, or deleted, and you choose which apps belong to it (an app can belong to at most one group; apps already in another group cannot be selected).

![Home screen settings](./assets/screenshots/profile-home-01.png)

## Display settings

Use **Display Settings** in the avatar menu to change the language, how dates and times are shown, and how large text is. These apply to **your account only** — language and date/time also apply to the shop-floor tablets (shared devices), while text size and bold text are web only.

This screen also opens read-only. Press 「**編集**」(edit) at the top right to reveal the fields and the preview.

- **Language** — 日本語 / English / 中文.
- **Date format** — `2026/03/05`, `2026-03-05`, `05/03/2026` or `03/05/2026`.
- **Time format** — 24-hour (14:30) or 12-hour (2:30 PM).
- **Time zone** — which region's clock dates and times are shown in; set it when working from an overseas site or on a trip. Each option shows the **current time** in that zone, so you can see the offset at a glance.
- **Text size** — five steps: Smallest / Small / Default / Large / Largest. The middle one is the size you have today; changing it scales text **and** spacing across the whole app. Each option is drawn at the size it stands for, so you can see what you are picking.
- **Bold text** — makes body text one step heavier. Headings and emphasis, already bold, stay as they are.
- **Color scheme** — choose **Light** (the bright screens you had until now), **Dark**, or **Use system setting**. With "Use system setting" the screens switch automatically when you switch your computer or phone between light and dark. Your choice applies to **the whole screen right away**. **Print views and documents (PDF) are always light.**

Your choices appear immediately in the **Preview** below, so you can check them before saving. **Text size and bold text are applied to the whole screen right away** — whether it reads well depends on lists and buttons too, not on a small sample.  Once saved they apply **everywhere a date or time appears** — lists, detail pages, history.

![Display settings](./assets/screenshots/profile-preferences-01.png)

> 💡 **Changing the time zone does not change the recorded timestamps.** It only changes which region's clock you read them by.

> 💡 **Leave the page without saving and the text size returns to what it was**, so you can try a size before committing to it.

> 💡 **The color scheme is saved to your account**, so it follows you when you sign in on another computer.

### Changing the language switches every screen

The interface text of both the web app and the shop-floor tablets (shared devices) is **complete in all three languages**. The date, time and time-zone settings apply to every screen as well.

What is *not* translated is **the data you enter in the master screens** — product names, business partner names, process names, role names and so on appear in the language they were registered in. Each master screen has a 「多言語」(translations) button for entering them per language.

### PDFs do not follow these settings

Quotes, delivery notes, invoices and other PDFs are always printed with **Japan time and the same format for everyone**, so a finished document never shows different dates depending on who opens it.

## My permissions

Open **My permissions** (「自分の権限」) in the avatar menu to check which permissions you hold and which you do not. Anyone who is logged in can open it.

- For each permission, the actions you hold (view, create, and so on) are shown as badges. Permissions you do not hold are also listed, faintly, as 「**権限なし**」 (No permission), so you can tell "I do not have it" apart from "it does not exist".
- Permissions limited to a range show 「**範囲: …**」 (Scope: …). Permissions that let you approve carry 「**承認できる**」 (Can approve).
- Privileged operations (operations that need another person's approval, such as showing a PIN) show 「**申請が必要**」 (Request required) even if you hold the permission. While an approved grant is in use, the time left is shown.
- Administrators see an 「**管理者**」 (Administrator) note.

For how permissions work, see [Permissions and roles](/manual/en/permissions).

## Manual language

- The manuals (/manual) can be switched between 日本語 / English / 中文 using the language links at the top right. The language of the app itself is changed in **Display Settings** above.
