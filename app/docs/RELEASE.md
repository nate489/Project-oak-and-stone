# Release status: candidate only — do not deploy

## Known limitations
- Not tested on Windows or with real OneDrive.
- Built from the System Guide, technical review and screenshots; the customer's existing dashboard
  source was not available, so behaviour may differ in places.
- No chat, voice or recorder. No phone access. No changes made in Google Calendar appear.
- No logo file; a placeholder mark is used.
- Two computers editing one note before sync can still lose a change (ARCHITECTURE.md).

## Before installing: a dashboard is already in use there
The System Guide dated 2026-12-07 says an earlier dashboard is live on the office computer and on
Amos's computer (`C:\\OakStoneDashboard`, port 3000, saving on). This one installs beside it. Agree
the switch with the customer first:
- [ ] Stop the old one and turn off its auto-start, so only one program changes notes
- [ ] Expect the desktop icon to be replaced: both use the name "Oak & Stone Dashboard"
- [ ] This one starts **view only**; the old one can tick items. Agree this with Amos and Zack
- [ ] Copy their work Gmail addresses into the new settings
- [ ] Keep the old folder until sign-off, so going back is possible (it holds real data: do not copy it elsewhere)

## Windows bundled setup acceptance (rc.2)
- [ ] CI package completes and downloads as a ZIP
- [ ] Extract and install on a Windows x64 computer with no system Node.js; no administrator or PATH changes
- [ ] Install, restart, update, rollback, restore and uninstall work using the private runtime
- [ ] Dashboard app release signing remains off per earlier decision; distribute only through a trusted route
- [ ] Confirm private runtime remains available after deleting the extracted ZIP; check that support tools still work

## Remaining risks
1. Saving through OneDrive from two computers. Mitigation: view only by default.
2. Windows behaviour has never been run: scheduled task, startup shortcut, hidden start
   (`conhost --headless`, a widely used but undocumented switch), uninstall, OneDrive online-only files.
3. It runs only while the person is signed in to Windows. It does not start before sign-in; OneDrive does not sync before sign-in either.
4. macOS may block background Node from reading the OneDrive folder.
5. A hostile program already on the computer is not defended against (THREAT_MODEL.md).

## Independent review checklist (a human engineer)
- [ ] `lib/writeback.js` and `lib/conflicts.js`: can any input lose or damage a note?
- [ ] `lib/server.js`: Host, Origin, token, routes
- [ ] `scripts/install.js` and the `.bat` files on a real Windows computer
- Signing key: **skipped by decision (2026-12-11)**. Updates are unchecked; hand them over in person or by a trusted route
- [ ] Re-review of the fixes made after the AI review

## Customer acceptance checklist
- [ ] Windows or Mac confirmed for each computer
- [ ] Install as the normal (non-administrator) user with no warning about the scheduled task
- [ ] Desktop icon opens it; no black window flashes, including after 10 minutes
- [ ] Starts after restart, comes back after ending Node, including on battery
- [ ] Uninstall from the installed tools folder removes everything but settings, then install again
- [ ] No "Skipped a link" or other warnings on the real vault
- [ ] Items, events, emails and meetings match the current dashboard, side by side
- [ ] Gmail "Edit & send" opens the right account
- [ ] Send one test from **Feedback** and confirm Green Automations receives it
- [ ] **Two computers:** tick different items in one note at the same time; tick while the other
      computer is offline; confirm nothing is lost silently
- [ ] Update **while the dashboard is running**: the new version answers within seconds, not after 5 minutes
- [ ] The folder picker appears in front of the black window, for Install and Update
- [ ] With antivirus and "Controlled folder access" as they have it: install and update finish
- [ ] Sleep, wake and a pulled network cable: the page recovers by itself
- [ ] A second Windows account cannot open the dashboard
- [ ] Leave it running for several working days; check memory and `logs`
- [ ] Restore a note from a backup
- [ ] Damage a copy of the settings file and confirm Install asks again and recovers
- [ ] Tap a phone number and press "Copy and open Claude" in their browser (Brave on Amos's computer)
- [ ] Update with a new package (unsigned), then roll back
- [ ] Only then set `allowSaves` to `true`
- [ ] Amos and Zack sign off

## Approval
- [ ] Green Automations approves release (name, date)

Not recorded anywhere yet: a signed scope, price or payment for this work. Confirm before delivery.
