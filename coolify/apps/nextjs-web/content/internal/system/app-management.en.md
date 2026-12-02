---
title: "App Management — User Manual"
description: "Operation code ZA11. Turns each app's visibility ON/OFF per environment (dev = staging / main = production). A single…"
---
Operation code **ZA11**. Turns each app's visibility ON/OFF per environment (**dev** = staging / **main** = production). A single switch publishes or hides an app.

> This app requires **system permission** (update permission for toggling). Changes take effect immediately for every user.

## What you can do here

- Review the full list of registered apps, with category and operation code.
- Toggle each app's **dev (staging)** and **main (production)** switches independently.
- Search by app name or operation code, and filter by category.

## Opening it

- Home (System) → **アプリ管理 (App Management)**, or type `ZA11` in the search box.

## How the environments work

dev and main have **separate databases**. Visibility is stored with the environment in the key (`app:<app>:<env>`), and each environment reads **only its own environment's rows in its own database**. So **the main (production) switch takes effect in production only when you flip it on the production screen (`app.ckk-tool.co.jp`)**. Flipping the main switch on the dev screen just leaves a row in the dev database and does not reach production. The default behavior differs by environment.

- **dev (staging)** — shown **by default**. Only apps explicitly switched OFF are hidden.
- **main (production)** — hidden **by default**. Only apps explicitly switched ON are shown. This keeps the production launcher limited to released apps.

How it is decided whether an app is shown, as a diagram:

```mermaid
flowchart TD
  env{"Environment"} -->|"dev (staging)"| d{"Explicitly switched OFF?"}
  env -->|"main (production)"| m{"Explicitly switched ON?"}
  d -->|"Yes"| dh["Hidden"]
  d -->|"No (default)"| ds["Shown"]
  m -->|"Yes"| ms["Shown"]
  m -->|"No (default)"| mh["Hidden"]
```

In other words, **turning the main switch ON is the production release itself**. Before flipping it, make sure the app has been verified on dev.

On the dev screen, apps whose **main row in the dev DB** is OFF (including no row) get an orange 「**DEV**」 badge on their home-screen card (a not-yet-released marker). On the dev screen, the main switch only decides whether this badge is shown.

**Apps that belong to an in-development feature (`src/config/dev-features.json`) stay hidden regardless of the switch.** Currently 「取引先ポータル」 (Partner portal, XP11) and 「API クライアント」 (API clients, XA11) are dev-only — turning their main switch ON does not show them in production (opening them there needs a PR and a deploy).

## What happens when an app is OFF

- The app disappears from the launcher, the home screen, and the operation-code search.
- Direct URL access is also blocked (screen guard).
- No data is deleted. Switch it back ON and everything works as before.

## Reading the list

- **Category** — a badge: General / Sales / Purchasing / Production / Inventory / Shipping / Billing / Master data / Documents / System.
- **App** — the app name.
- **Operation code** — the jump code such as `SP21` (monospace).
- **dev (staging)** / **main (production)** — the per-environment visibility switches.

Toggling shows an "Enabled / Disabled" notification and takes effect right away. On failure the switch reverts and an error is shown.

**The main (production) switch asks for confirmation first.** Pressing it opens "Publish to production? / Unpublish from production?", showing the app, what will happen, and whether this screen affects production at all. It switches only when you press "Publish / Unpublish"; Cancel changes nothing. The dev (staging) switch toggles without confirmation.

Above the list are **this screen's environment**, the **number of apps published in production** and the **number shown in dev**, and the current environment's column header is marked "This environment". "Production status" filters the list to published or unpublished apps.

## Change records

Every ON/OFF operation is written to the audit log. In the [Activity Log](/admin-manual/en/system/activity-log) (target "アプリ管理 / App Management") you can see who toggled which app, in which environment, and when.

## FAQ

- **Release a new app to production** — once it is verified on dev, turn its **main (production)** switch ON **on the production screen**.
- **Temporarily hide an app for maintenance** — switch it OFF in the relevant environment. Data is kept; switch it back ON to resume.
- **Add an app to the list** — the list is generated from the app registry built into the system; adding one requires a development change.
- Per-user permissions can be reviewed in [User Management](/admin-manual/en/system/user-management).
