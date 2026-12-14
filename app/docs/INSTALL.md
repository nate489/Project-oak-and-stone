# Install, update, recover

Not yet run on a Windows computer, on a real OneDrive folder, or with real autostart. Do a
supervised first install and tick off [RELEASE.md](RELEASE.md).

## Before you start
1. Confirm whether the computer runs Windows or macOS.
2. Windows x64: use the packaged `Oak-Stone-Windows-x64.zip` from the Windows offline setup build. No separate Node installation is required. macOS or developer source install: install Node.js LTS.
3. In OneDrive, right-click `1. Oak & Stone Vault` → **Always keep on this device**.
4. Windows: extract the entire package to a folder. macOS: copy this `app` folder to the computer.

## Install
Windows: double-click `Install Oak and Stone.cmd` in the extracted package; leave `payload` beside it. macOS: open `installers/Install (Mac).command`. The GitHub source ZIP is not the bundled Windows package.
Choose the vault folder, then type 1 (Amos) or 2 (Zack).

The system may warn about a downloaded script. Approve that one file when asked (Windows: *More
info → Run anyway*; Mac: *System Settings → Privacy & Security → Open Anyway*). Do not turn any
protection off. On a Mac, allow Node to read the OneDrive folder if it asks.

It installs for the signed-in person only, adds a desktop icon (open the dashboard with it the first time in each browser), starts at login, restarts after a
crash and checks every 5 minutes that it is running.

| | Windows | macOS |
|---|---|---|
| Program | `%LOCALAPPDATA%\Programs\OakStoneDashboard` | `~/Library/Application Support/OakStoneDashboardApp` |
| Settings, backups, logs | `%LOCALAPPDATA%\OakStoneDashboard` | `~/Library/Application Support/OakStoneDashboard` |
| Autostart | Startup shortcut + scheduled task "Oak and Stone Dashboard" (runs on battery) | LaunchAgent `com.greenautomations.oakstone` |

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

## Windows package (support)
The Windows offline setup workflow fetches the latest Node 22 LTS x64 archive from nodejs.org, checks its published SHA-256 and executable Authenticode status, runs the test suite, and uploads a ZIP containing one setup entry point and the required payload. It does not contain customer files or credentials. The runtime is installed per user in `%LOCALAPPDATA%\\OakStoneDashboard\\runtime` without changing system PATH. ARM64 native packaging and real Windows acceptance are not yet verified. Keep the existing manual signing policy; this workflow does not sign the dashboard. Do not use an unsigned package to update a signed installation.

## Tools after installing
Update, Roll back, Restore a note and Uninstall are in the program folder under
`versions/<number>/installers`.

## Update
Green Automations sends a new signed `app` folder. Open **Update** from the installed tools (not
from the new folder) and choose it. A package that is unsigned, signed by someone else, changed after
signing or older than the installed one is refused. Every release needs a new `version` in
`package.json`. Settings are kept and the old version stays on disk.

Signing, once, on Green Automations' computer (keep the private key out of the repository):

```bash
node scripts/release.js keygen ~/oak-stone-signing.pem
```

For every release, then send the whole `app` folder:

```bash
node scripts/release.js sign ~/oak-stone-signing.pem
```

**Decision 2026-12-11: signing is not used for now.** No key has been made, so updates are not
checked. Install and update by hand, from a package you handed over yourself. To turn it on later,
make the key and ship `release-key.pub` with an install; after that every update must be signed.

## Go back / remove
**Roll back** returns to the previous version. **Uninstall** removes the program and autostart;
settings, backups and private Node runtime stay. The vault is never touched. The private runtime can be removed by support after confirming the dashboard has stopped and no installed shortcut or task uses it.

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
