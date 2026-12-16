# Install, update, recover

Tested by Green Automations on one Windows 11 PC (demo, RC6 installer). Not yet run on the
customer's computers or a real OneDrive vault: do a supervised first install and tick off
[RELEASE.md](RELEASE.md).

## Windows (x64) in four steps
1. Get the package: the clean package from the GitHub packaging run (Node.js included), or for
   testing the branch ZIP (downloads Node.js on first run). Right-click it, **Extract All**.
2. Double-click **START HERE - Install Dashboard.bat**.
3. Type **1** for the company vault (pick the `1. Oak & Stone Vault` folder) or **2** for the demo.
   Then pick the person.
4. The dashboard opens. Afterwards use the desktop icon. Delete the extracted download if you like.

Node.js is checked against its pinned SHA-256 and copied to
`%LOCALAPPDATA%\OakStoneDashboard\runtime`. No administrator rights, nothing installed system-wide.
Before choosing the company vault: in OneDrive, right-click `1. Oak & Stone Vault` →
**Always keep on this device**.

## macOS
Needs Node.js 20 or newer (LTS from nodejs.org). Copy the `app` folder, open
`installers/Install (Mac).command`. If macOS asks, allow Node to read the OneDrive folder.

## What the installer asks and does
Choose setup 1 for the existing company vault or 2 for a read-only demo with fictional jobs, notes, emails and calendar events. Select employee 1 (Amos) or 2 (Zack). Only company setup asks for a folder. Demo setup creates a new local sample vault; Obsidian and OneDrive are not needed. For an existing installation press C to change setup. Previous settings are backed up before switching and saving stays disabled. Demo mode blocks Restore and uses separate backup storage.

The system may warn about a downloaded script. Approve that one file when asked (Windows: *More
info → Run anyway*; Mac: *System Settings → Privacy & Security → Open Anyway*). Do not turn any
protection off.

It installs for the signed-in person only, adds a desktop icon (open the dashboard with it the first time in each browser), starts at login, restarts after a
crash and checks every 5 minutes that it is running.

| | Windows | macOS |
|---|---|---|
| Program | `%LOCALAPPDATA%\Programs\OakStoneDashboard` | `~/Library/Application Support/OakStoneDashboardApp` |
| Settings, backups, logs | `%LOCALAPPDATA%\OakStoneDashboard` | `~/Library/Application Support/OakStoneDashboard` |
| Autostart | Startup shortcut + scheduled task "Oak and Stone Dashboard" (runs on battery) | LaunchAgent `com.greenautomations.oakstone` |

## Setup assistant (draft)
Settings > Setup assistant can check common local folders for a compatible vault. It only suggests candidates; choose and confirm the existing connection action to apply. Optional Claude requests use the official Messages API, requiring ANTHROPIC_API_KEY and OAK_CLAUDE_MODEL in the dashboard service environment (ANTHROPIC_WORKSPACE_ID if needed). Keep keys outside Git and browser code; do not put them in config.json. Explicit consent is required each time. Only the typed question and diagnostic booleans/candidate IDs are sent, not discovered paths or note contents; do not type secrets or customer data. No command execution or automatic writes. Claude subscription alone does not configure this API. Check real Windows operation and API billing before delivery.

## Connect services later
Install in demo mode first. Open Settings and health > Connections. Sign into OneDrive separately, make the company vault available offline, paste its full local folder path and choose Connect company vault. The same folder can be opened in Obsidian. The installed watchdog restarts the dashboard after configuration is saved; otherwise restart the computer. Previous settings are preserved, saving stays off and new backup storage is scoped to the selected vault. Claude uses its existing copy-and-open handoff: sign in separately and grant access to the vault through Claude's own approved file access. This is not a Claude login or an embedded chatbot. OneDrive sync state is not verified. No provider credentials are collected.

## Settings
To change the vault folder or person, run **Install** from the installed tools folder (see below)
and type **C**. An older copy of the `app` folder is refused after an update.

If the settings file is damaged, Install asks for the choices again and keeps the damaged one as
`config.json.damaged`. Copy the email addresses and `computerNames` back from it.

Other settings are in `config.json` in the settings folder (see `config.example.json`). Add each
person's company Gmail address so "Edit & send" opens the right account, and add both computers'
names to `computerNames` so their conflict copies are recognised for certain. Restart the computer
to apply.

`openAtSignIn`: `true` by default. The dashboard page opens after install or update and each time the
person signs in. Set `false` to stop the sign-in pop-up; the dashboard still starts in the background.

`allowSaves`: leave `false` until the two-computer test in RELEASE.md passes.

## Tools after installing
Update, Roll back, Restore a note and Uninstall are in the program folder under
`versions/<number>/installers`.

## Update (by hand, in person)
Decision 2026-12-15: there are no automatic updates for the customer. Green Automations brings a
new `app` folder with a higher `version` in `package.json`. Open **Update** from the installed
tools (not from the new folder) and choose it. An older package, or the same version number with
different files, is refused. Settings are kept and the old version stays on disk for **Roll back**.

Signing is not used (decision 2026-12-11), so the package must come from Green Automations by hand.
To switch signing on later, see `scripts/release.js`; after the first signed install every update
must be signed.

## Go back / remove
**Roll back** returns to the previous version and checks that it answers. **Uninstall** removes the program and autostart;
settings and backups stay. The vault is never touched.

## Recover a note
Before every save the old note is copied to `backups` in the settings folder (last 500 saves).
Open **Restore a note**, pick a number. The replaced file is backed up too. OneDrive's version
history is the second line of defence. Backups are only on this computer.

## If something is wrong
- **"Open the dashboard from its desktop icon":** do that. The icon unlocks that browser.
- **Page will not load:** open the desktop icon and wait a few seconds, or restart the computer.
  `logs/dashboard.log` and `logs/supervisor.log` are in the settings folder. "port 3210 is already
  in use" means another program has the port: change `port`, then run Install again.
- **"Cannot find the vault":** OneDrive is signed out, or the folder moved. Run Install (from the
  installed tools folder), type C.
- **A note is missing:** open Settings → *Files to check*.
