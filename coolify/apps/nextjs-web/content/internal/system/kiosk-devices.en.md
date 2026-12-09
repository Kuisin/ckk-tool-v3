---
title: "Kiosk Devices — User Manual"
description: "Operation code KD11. Registers and manages the shared plant-floor tablets (kiosk devices): linking, activation, floor…"
---
Operation code **KD11**. Registers and manages the shared plant-floor tablets (kiosk devices): linking, activation, floor-map placement, and usage history.

> This app is currently available **in the development (dev) environment only**. Screens and steps may change before the production release.

> The entry permission for this app is the code **`kiosk`**. Listing, details, editing names etc. and placing floor-map pins need only `kiosk`. The following are privileged operations: request them in [Privileged access](/manual/en/operations/system/privileged-access/user) (ZU21) and you can perform them only during the period another person approves (system administrators pass straight through).
>
> - **`kiosk_device`** — creating a profile, linking, activating, **re-enabling**, unlinking, revoking (also linking / activating management displays, and unlinking / revoking / deleting them). **Disabling needs no approval** (it reduces access, so it passes straight through — a suspicious device can be stopped at once; `kiosk_device` UPDATE is still required). **Deleting** an awaiting-link profile also needs no approval (`kiosk` DELETE)
> - **`kiosk_secret`** — revealing the device unlock code, the device unlock code history, the PIN a device holds and the app settings code; regenerating the app settings code; resetting the device key
>
>  All operations are recorded in the audit log.

## What you can do here

- Create device profiles, then **link** and **activate** tablets
- Edit device info (name, plant, location); disable / re-enable, unlink, revoke
- Place device pins on **floor maps** with live online status
- View usage history (login / logout, online / offline)

## Device statuses

- **リンク待ち (Awaiting link)** … profile created, no tablet linked yet.
- **有効化待ち (Awaiting activation)** … linked to a tablet, waiting for activation.
- **有効 (Active)** … usable as a kiosk.
- **無効 (Disabled)** … temporarily stopped. Restore with "再有効化" (Re-enable).
- **取り消し (Revoked)** … permanently disabled. **Cannot be undone.**

The status changes, as a diagram (each operation is explained in the sections below):

```mermaid
flowchart TD
  p("リンク待ち<br/>Awaiting link"):::gray -->|"Link device"| l("有効化待ち<br/>Awaiting activation"):::yellow
  l -->|"Activate"| a("有効<br/>Active"):::green
  a -->|"Disable"| d("無効<br/>Disabled"):::gray
  d -->|"Re-enable"| a
  a -.->|"Unlink"| p
  d -.->|"Unlink"| p
  a -->|"Revoke"| r("取り消し<br/>Revoked"):::red
  d -->|"Revoke"| r
```

## Registering a device (link → activate)

Registration is "profile first". For preparing the tablet itself (installing the dedicated app, etc.), see [Kiosk Device Setup](/admin-manual/en/system/kiosk-device-setup).

1. Click **端末プロファイル作成** (Create device profile) and enter a name, plant, and optional location. The status becomes "Awaiting link".
2. The tablet's setup screen shows a **12-character link code** with a QR (valid for **10 minutes**).
3. From the row menu, choose **端末をリンク** (Link device) and type the code — or **scan the QR with your camera** (works on any browser, including phones). On success the status becomes "Awaiting activation".
4. Click **有効化** (Activate). The status becomes "Active" and the tablet detects this automatically and switches to the login screen.

The exchange between the admin screen, the server and the tablet, as a diagram:

```mermaid
sequenceDiagram
  participant A as Administrator (KD11)
  participant S as Server
  participant T as Tablet
  A->>S: Create device profile (Awaiting link)
  T->>S: Open the setup screen
  S-->>T: 12-character link code + QR<br/>(valid for 10 minutes)
  A->>S: Type the code / scan the QR<br/>(Awaiting activation)
  A->>S: Activate (Active)
  T->>S: Check status (detected automatically)
  S-->>T: Switch to the login screen
```

If the code expires, have the tablet display it again and retry. Only profiles in "Awaiting link" can be linked.

## Reading the list

- **Online** … a green / gray dot showing the connection state of active devices. Normally updated in real time (WebSocket); when that is unavailable it falls back to a 30-second auto refresh, or to activity within the last 5 minutes.
- **利用者 (Current user)** … the user currently logged in on that device.
- The value with a 🔑 under the device name is the device app's **attestation key** (fingerprint).
- **端末区分** (Device type) … the automatic ownership judgment (Company (managed device) / Company (in-house network) / Unmanaged / Undetermined). The tooltip shows the basis. Display only — never used for access control.
- Click a row to open the **device detail** page. Its tabs are 「設定コード・解除コード」 (Settings and unlock codes), 「端末情報」 (Device information — ownership and its basis, key fingerprint, last IP / IP when linked, signed device profile), 「利用状況」 (Usage — recent users, usage history), and 「認証エラー」 (Authentication errors — logins rejected on this device). The row menu's **利用履歴** (Usage history) also opens the history.
- Two bands at the top show the approval status for `kiosk_secret` and `kiosk_device`.

## Editing and the app settings code

- **編集** (Edit) changes the name (Japanese + 「多言語」 translations), site, location, **default work location**, and **login screen language** (the language of the pre-login screens; Japanese when unset). **Changing the site removes the pin from the floor map** (maps are per site).
- **Default work location** (optional) … the work location recorded automatically onto the work actuals from this device when a step is started or resumed. Only **work locations of the device's plant** (plus locations in groups with no plant set) can be chosen, and it is **cleared when the plant is changed**.
- The **app settings code** (6 digits) and the **device unlock code** (shared by all devices, auto-rotated daily at 4:00) are shown on the **device detail page under "設定コード・解除コード"**. Revealing them requires a confirmation and **is recorded in the audit log** (auto-hidden after 60 s). The app settings code can also be **regenerated** there.
- Device settings such as the default work location can also be changed from the tablet-side **device settings screen** (5 taps at the bottom left of the screen → unlock with the app settings code). When the 「**作業場所の制限**」 (restrict work location) toggle on the same screen is ON, steps whose work locations are restricted in the process-step master **can only be started / resumed when this device's default work location is among the allowed ones** (they are blocked at non-allowed locations; even when OFF, a non-allowed location is never recorded onto the actuals).

## Replacing or stopping a device

- **リンク解除** (Unlink) … detaches the tablet from the profile and returns it to "Awaiting link". Name, plant, location, and the map pin are kept; sessions, the device token, and the attestation key are destroyed. Use this to replace a broken tablet, then re-link the new one to the same profile.
- **鍵リセット** (Key reset) … clears only the attestation key. The next time that device's app connects, a new key is bound (use after re-initializing a tablet).
- **無効化 / 再有効化** (Disable / Re-enable) … temporarily stop / resume use. A disabled device cannot be used as a shared device. Disabling needs no approval; re-enabling does.
- **取り消し** (Revoke) … permanently disables the device. **Cannot be undone.** The device token is destroyed and open sessions are terminated; re-registration via a new profile is required to use the tablet again.
- **削除** (Delete) … only profiles that have never been linked ("Awaiting link") can be deleted.

## GPS location

Each device reports its GPS position automatically **every 5 minutes**, kept as a history (90-day retention). The device detail page shows the latest coordinates under "GPS 位置（最新）", with a link that opens Google Maps. "未取得" (not acquired) means the tablet has not granted location permission or cannot get a GPS fix. The dedicated app (v0.5.0+) shows the location permission dialog on first use.

## Floor maps

Open via the **フロアマップ** (Floor map) button at the top right of the list. Choose a plant, then each floor (level / area) tab shows its map with device pins. Pin colors follow the online status, and the name of the logged-in user is shown too.

In edit mode (toggle switch) you can:

- **Drag** pins to move them (positions are saved automatically).
- Click an unplaced device in the sidebar to drop it at the center, then drag to adjust.
- Remove a pin with **解除** (Unpin) on a placed device.
- **Add, rename, and delete** floors (a floor with placed devices or **storage locations** cannot be deleted — remove the pins first).
- Upload or replace the **floor drawing image** (PNG / JPG / WEBP, up to 10MB. SVG is not accepted because it can contain scripts).

## Related pages

- Issuing and assigning login QR cards: see [QR cards](/admin-manual/en/system/kiosk-cards).
- Setting up the tablet itself (APK, kiosk lock, auto-update): see [Kiosk Device Setup](/admin-manual/en/system/kiosk-device-setup).
