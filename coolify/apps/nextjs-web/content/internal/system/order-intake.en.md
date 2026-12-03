---
title: "Order intake by email — administration guide"
description: "Running the automatic intake of order forms sent to order-intake@ckk-tool.co.jp (intake-gateway): creating the mailbox, checking it works, and reading it when it doesn't."
---
How order forms customers send to **order-intake@ckk-tool.co.jp** become order acceptances without anyone touching them. For the end-user screens, see「[注文書取込 (XO11)](/manual/en/operations/integrations/order-intake/user)」.

> **Email intake lands in production (main).** The gateway is not per-environment — there is **exactly one, in `common`** — and it polls `order-intake@ckk-tool.co.jp` into the **production** intake folder. A mail address cannot be split by environment (there is one domain and one address), so two gateways would compete for the same mailbox.
>
> **There is no email intake on dev.** To try intake there, drop files in from XO11 or straight into the intake folder — the only difference is that email isn't involved; everything after that is the same path.

## The flow

```mermaid
flowchart TD
  c["Customer"] -->|"email"| mb["order-intake@ckk-tool.co.jp<br/>(Sakura mail server)"]
  mb -->|"intake-gateway polls over IMAP<br/>every 120s"| dir["The intake folder (INTAKE_DIR)"]
  dir -->|"nextjs-web's poller scans<br/>every 60s"| num["Number ORD-"]
  num --> ai["AI reading (po-extract)"]
  ai --> mt["Match partner / product"]
  mt --> dr["Draft"]
```

**Once a file lands in the intake folder the path is identical** to someone copying a file into the shared folder by hand. Everything email-specific ends at "pick the attachments and drop them in the folder".

## The pieces

| Name | What it is |
|---|---|
| `order-intake@ckk-tool.co.jp` | Where customers send. **Automated intake only — nobody reads it** |
| `intake-gateway` | The container that polls the mailbox and writes attachments to the folder (Coolify-managed, **one in `common`**, internal only) |
| The intake folder | A folder on the server shared by `intake-gateway` and `nextjs-web` |
| `admintools` | Creates and deletes mail addresses by driving Sakura's control panel |

## Which attachments are taken in

**Taken in** — attachments ending in **PDF / PNG / JPG / WEBP**, up to 20MB each. TIFF (typical of fax) is converted to PDF first.

**Skipped**

- Images embedded in the body — **a company logo in a signature** is the usual case. Taking these in would number a logo as an order acceptance on every single email, so they are excluded deliberately.
- `.p7s` (digital signatures), `.ics` (invites), `.txt`, `.html` and anything else outside the list.
- Mail from senders outside the allow list (`INTAKE_MAIL_ALLOW_FROM`). **Unset means everything is accepted.**

If one email carries three order forms, you get **three order acceptances** (one form = one record).

## What happens to the email afterwards

| Result | The message |
|---|---|
| Every attachment taken in | Marked **read**, moved to **Processed** |
| No usable attachment (body only, signature only) | Marked **read**, left in the inbox so a person can find it |
| Anything failed | Marked **read**, moved to **Failed**. **Not retried automatically** |
| Connection / login failure | Left untouched and unread; retried on the next poll |

The same thing as a diagram:

```mermaid
flowchart TD
  m["Unread message"] --> c{"Connected and logged in?"}
  c -->|"No"| keep["Left unread<br/>retried on the next poll"]
  c -->|"Yes"| a{"Any usable attachment?"}
  a -->|"None"| inbox["Marked read<br/>left in the inbox"]
  a -->|"Yes"| r{"Everything taken in?"}
  r -->|"Yes"| done["Marked read<br/>moved to Processed"]
  r -->|"Anything failed"| fail["Marked read, moved to Failed<br/>not retried automatically"]
```

> **Not retrying a partly-failed message is deliberate.** Reprocessing one guarantees the same order form is registered twice, because there is no way to tell which individual attachment already made it through. When something fails, ask the sender to resend, or save the attachment and use "priority intake" on the order acceptance screen.

## Checking it

**Did it arrive?** XO11「注文書取込」lists it under "waiting" as `mail_sender_filename`. Within about 60 seconds it is renumbered `ORD-…` and appears in the order acceptance list.

**The mailbox** — open `order-intake@ckk-tool.co.jp` in any mail client (IMAP `ckk-tool.sakura.ne.jp`, 993, SSL). Handled mail is in "Processed", failures in "Failed".

**Is it running?** adminTools「メール監視」shows unread piling up (the gateway has stopped) and anything sitting in Failed (an order form a person must pick up). For detail, `docker logs intake-gateway` on the server.

| Log line | Meaning |
|---|---|
| `メール取込を開始します: …` | Started normally |
| `未読 N 通を処理します` → `取込フォルダへ配置: …` | Taking mail in |
| `受理できる添付なし` | No attachment, or only unsupported formats |
| `メール取込は無効です（… が未設定です）` | Configuration missing (it says which). It waits rather than crashing |
| `取込フォルダが使えません` | The folder is missing or not writable. **It will not start polling in this state** — deliberately, so orders are not lost |

## When something is wrong

**A customer sent mail and nothing was imported**

1. Check whether the message is **read** in the mailbox. Read means it was attempted. In "Failed" it failed; still in the inbox means there was no usable attachment.
2. Still unread means the gateway isn't running, or the mail never arrived. Read the log.
3. Check the attachment format — anything other than PDF/PNG/JPG/WEBP is skipped.

**It reaches "waiting" but stays unnumbered** — that is the folder side, not email. Press "scan now" in XO11; if it still doesn't move, read the `nextjs-web` log.

**The inbox is filling up** — the move to "Processed" may be failing. Look for `メールを … へ移せませんでした（既読にはしてあります）` in the log.

## Creating another mailbox

Mail addresses are created by **admintools**, which drives Sakura's control panel for you.

1. Add the account on the admintools mail screen. The **username** and the mail address can differ (system addresses are named with an `other-sys.` prefix here).
2. **Run the sync.** Only then does the mailbox actually exist on Sakura.
3. It creates a **mail user**, plus an **alias** when needed. When the username and the part before `@` differ, **the IMAP login is the mail address**, not the username — that is the case for `order-intake@ckk-tool.co.jp`.
4. Put the address into the gateway's settings (`INTAKE_MAIL_USER` / `INTAKE_MAIL_PASSWORD`) and redeploy.

> **Do not use the sync option that deletes anything missing from the list.** It removes Sakura mailboxes that are not in the management table. Always run "check the difference" first and read what would be created and removed.

> **Do not add a second gateway per environment.** There is only one mail address, so two gateways compete for the same mailbox and a message gets imported by only one of them. That is why there is exactly one, in `common`.

## What is still outstanding

The intake folder was set up on **2026-08-30** (host `/home/kaiseisawada/intake/orders-main` → container `/data/intake`, `INTAKE_DIR` set, poller running), and the mailbox `order-intake@ckk-tool.co.jp` exists.

All that is left is **starting the gateway**:

1. Promote `dev` → `main` (`coolify/apps/intake-gateway/` must exist on `main` to build)
2. `bash coolify/platform/add-intake-gateway-app.sh` on the server (idempotent)
3. Enter the mailbox credentials in the Coolify UI
4. `./deploy.sh intake-gateway`

The step-by-step is in `coolify/apps/intake-gateway/README.md`.

## What is not recorded (known limitation)

**The sender, the subject and the body are not stored on the order acceptance.** There are only two traces:

1. The `mail_sender_` part of the filename (kept in the XO11 list and in the filename after numbering)
2. The `intake-gateway` log

You cannot reach it from the order acceptance detail page, and you cannot search for "mail from this customer". This is the price of keeping the intake mechanism separate from the business data. To read a subject or body, open the mailbox directly.
