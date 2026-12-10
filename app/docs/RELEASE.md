# Release status: candidate only — do not deploy

## Known limitations
- Not tested on Windows or with real OneDrive.
- Built from the System Guide, technical review and screenshots; the customer's existing dashboard
  source was not available, so behaviour may differ in places.
- No chat, voice or recorder. No phone access. No changes made in Google Calendar appear.
- No logo file; a placeholder mark is used.
- Two computers editing one note before sync can still lose a change (ARCHITECTURE.md).

## Remaining risks
1. Saving through OneDrive from two computers. Mitigation: view only by default.
2. Windows behaviour (online-only files, startup script, scheduled task; VBScript is being retired
   by Microsoft).
3. macOS may block background Node from reading the OneDrive folder.
4. Any program or account on the same computer can open the page.

## Independent review checklist (a human engineer)
- [ ] `lib/writeback.js` and `lib/conflicts.js`: can any input lose or damage a note?
- [ ] `lib/server.js`: Host, Origin, token, routes
- [ ] `scripts/install.js` and the `.bat` files on a real Windows computer
- [ ] Signing key made, stored safely, public key in the package
- [ ] Re-review of the fixes made after the AI review

## Customer acceptance checklist
- [ ] Windows or Mac confirmed for each computer
- [ ] Install, desktop icon, starts after restart, comes back after ending Node
- [ ] No "Skipped a link" or other warnings on the real vault
- [ ] Items, events, emails and meetings match the current dashboard, side by side
- [ ] Gmail "Edit & send" opens the right account
- [ ] Send one test from **Feedback** and confirm Green Automations receives it
- [ ] **Two computers:** tick different items in one note at the same time; tick while the other
      computer is offline; confirm nothing is lost silently
- [ ] Restore a note from a backup
- [ ] Update with a signed package, then roll back
- [ ] Only then set `allowSaves` to `true`
- [ ] Amos and Zack sign off

## Approval
- [ ] Green Automations approves release (name, date)

Not recorded anywhere yet: a signed scope, price or payment for this work. Confirm before delivery.
