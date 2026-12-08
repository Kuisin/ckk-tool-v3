---
title: "Bug reports — User manual"
description: "Review the bug reports you sent with the bug report button at the top right, and the GitHub issues they were filed as."
---
This app shows **your own** reports sent with the bug icon (Bug report) at the top right of the screen. Its operation code is `GB11`.

## Report a bug

1. Stay on the screen where the problem happened and press the **bug icon** at the top right.
2. Choose a "**Type**" and a "**Severity**" (see the table below).
3. Under "**What the problem is**", write what you did, what happened, and what you expected.
4. Press "**Report**".

| Severity | Guide |
| --- | --- |
| Critical | Work has stopped and there is no workaround |
| High | Work is seriously affected (a workaround exists) |
| Medium | Inconvenient, but work can continue (default) |
| Low | Minor, such as appearance |

Type is one of "Not working / no response", "An error is shown", "Wrong numbers or content", "Broken or hard-to-read display", "Slow or frozen", "Improvement request" and "Other".

The following is attached automatically; you do not need to write it:

- The URL and title of the page you were on, and the previous page
- The reporter (name, username, email, roles, sites)
- When you sent it (device clock) and when it was received (server)
- Browser, language, time zone, screen size and app version
- Recent console logs (you can leave them out)

The report is recorded in the activity log and sent to administrators. If the GitHub integration is set up, the same content is also filed as a GitHub **issue**.

## Review your reports

Open this app to see the reports you sent, newest first. Each row shows when it was sent, the severity, the type, the description, the page, and the number of the **issue** it was filed as. Press the number to open the GitHub issue.

- **You cannot edit or delete reports here.** Progress and discussion live on the GitHub issue; keeping a copy in the app would drift. To add details, comment on the issue or send another report.
- To view issues, sign in to GitHub with the read-only account prepared for the company. Ask an administrator for it.
- "**Not filed**" means the GitHub integration was not set up when you sent it, or GitHub could not be reached. The report itself is still in the activity log and reached the administrators.
- You only see your own reports. Administrators see everyone's in the [activity log](/manual/en/operations/system/activity-log/user) (`ZL11`).

## GitHub integration (administrators)

People who can update system settings (`system` update) see "**GitHub integration**" at the top of the screen. Press "**Edit**" to change it.

### Repository [#field-repo]

The repository where reports are filed as issues, written as `owner/repo` (e.g. `Kuisin/ckk-tool-v3`).

### Access token [#field-token]

A GitHub fine-grained token. Limit it to **this one repository** with only **Issues: Read and write**. The token is stored encrypted and only its last 4 characters are shown after saving. Enter it only to change it; saving with the field empty keeps the current token. "Delete the saved token" stops filing issues.

"**Test connection**" checks that the repository can be reached before you save (it does not create an issue).

Issues are filed only when both the repository and the token are set. Each issue gets the labels below, which you can filter by on GitHub. The title starts with the severity, environment and operation code (e.g. `[high][main][SQ11] …`).

- `bug-report` … a report from the app
- `env:dev` / `env:main` … the environment it came from
- `type:<type>` … `not-working` / `error` / `wrong-data` / `display` / `performance` / `request` / `other`
- `severity:<severity>` … `critical` / `high` / `medium` / `low`
- `app:<operation code>` … the app of the reported page (e.g. `app:SQ11`; omitted for pages outside any app)

<!-- permissions:start -->
## Permissions required

Opening this screen needs no special permission, but the operations below each need one.

### Permissions per operation

| What you want to do | Permission needed |
| --- | --- |
| Set up the GitHub integration (repository and access token) | System admin（`system`）— Update |

Permissions come through roles. If something is missing, ask an administrator.

For the whole picture see [Permissions and roles](../../../permissions).
<!-- permissions:end -->
