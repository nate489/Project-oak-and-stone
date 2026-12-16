# Changes and Updates — Oak & Stone | Final release sprint

Owner-directed cleanup, 2026-12-13 (GPT-6.2). Reviewed main: `b3be6090847c390a7b6435f27eea6398c3259cd0`. Premium UI is now present on main. This is the active work queue, not permission to deploy.

Nine implemented fixes (OAK-001/002/003/004/011/017/018/020/021) are removed from the active bug list; full evidence is preserved in [the previous ledger](https://github.com/nate489/Project-oak-and-stone/blob/b3be6090847c390a7b6435f27eea6398c3259cd0/Changes%20and%20Updates.md). Keep their regression tests. Claude reported 139/139 tests, 19/19 chaos scenarios, 600 saves with zero bad outcomes on the preceding backend build. Independent rerun and Windows/OneDrive acceptance remain pending. OAK-028 contrast and the stale navigation counter are addressed in current UI source; verify in browser rather than reimplement.

## Fix pass — Claude (Sonnet 5.5), 2026-12-13, branch from `c8466a3`

Status of the queue below after this pass. All fixes have tests in `app/test/sprint.test.js` (21, each seen failing first, except the OAK-027 test added afterwards). **Not independently verified; nothing tested on Windows or OneDrive.**

| ID | Status | What changed / what is still left |
|---|---|---|
| OAK-031 | FIXED | A rename error is checked against the file before retrying or reporting; a lost connection now says the save is unconfirmed. |
| OAK-032 | FIXED (this PC) | Saves and Restore share a lock file. Obsidian and OneDrive can still write at any moment: unchanged residual risk. |
| OAK-033 | FIXED | Identical to-dos have no tick box and are refused; Undo uses the line that was saved. |
| OAK-005 | FIXED (simulated) | A new version that does not answer is replaced by the previous one and checked. An installer killed part-way is not covered. Needs real Windows. |
| OAK-010 | FIXED | The watchdog pings the dashboard and restarts it after three missed answers (frozen-process test on Mac). |
| OAK-009, 027, 034 | FIXED | Buttons re-enable, a failed refresh says so, keyboard focus moves to the next button, unchanged page parts are not replaced. |
| OAK-012, 015, 016, 026 | FIXED | Backup list and change log bounded; old warnings expire; warnings versioned by identity; our hour-old temporary files cleared at start when saving is on. |
| OAK-019 | FIXED (simulated) | Installer and Restore both follow LOCALAPPDATA. |
| OAK-023, 024, 025 | FIXED | Uneditable email status shows no button and says why; overdue calls listed once; Restore picks a note, then any of its copies. |
| OAK-029 | FIXED | If nothing answers, the icon shows "still starting". If another program holds the port it still opens the plain address (never the key). |
| OAK-030 | FIXED | A future file time is timed from when this computer first saw it. |
| OAK-022 | FIXED | Drill scripts accept `.`. |
| OAK-013 | DOCUMENTED | Threat model now says no signing key exists. Owner decides whether to sign. |
| OAK-008 | WRITTEN, NOT ON | `app/docs/ci-test.yml` (Windows and Mac). The GitHub login used to push may not add workflows; copy it to `.github/workflows/test.yml` with a login that can. |
| OAK-035 | PARTLY | Browser checked at desktop and 375px: no errors, no security-policy blocks, pop-up widened on phones. Owner approves the look. |
| OAK-014 | OPEN | Needs the customer's confirmation and a 200% zoom pass by eye. |
| OAK-006, 007 | BLOCKED | Need two real Windows PCs with OneDrive. Saves stay off. |

## P0 — Safety and release blockers (finish first)
| ID | Status | Action and acceptance |
|---|---|---|
| OAK-006 | BLOCKED | Two-PC OneDrive simultaneous/offline writes: keep saves off. Demonstrate safe coordination or agree a single-writer/read-only configuration with customer; local locks cannot guarantee cloud consistency. |
| OAK-007 | BLOCKED | Real Windows normal-user install, sign-in, reboot, sleep/wake, antivirus, OneDrive placeholders, both PCs, browser parity, rollback and uninstall; use synthetic data. Complete RELEASE.md. |
| OAK-005 | Open | Failed update must automatically restore previous working version and health-check it; no duplicate server. Inject failed startup, failed stop and interruption. |
| OAK-010 | Reproduced | Hung child never recovers. Authenticated/bounded health checks, restart backoff, no restart storms; freeze child and verify recovery. |
| OAK-031 | Proposed, static | writeback.apply retries rename on EPERM/EACCES/EBUSY, may return stale/busy without checking whether an earlier attempt committed. Inject rename that commits then throws EPERM; result must be uncertain, never assert no write. Also simulate network loss after server commit: public/app.js currently returns "Not saved" on fetch failure. Distinguish unknown outcome, refresh and do not blindly retry. |
| OAK-032 | Proposed, static | Restore remains separate from running writer and final compare-to-rename race (residual OAK-018). Require explicit maintenance exclusion, stop writers, resolve sync conflict and preserve before/after copies; test competing edits. Do not promise atomic distributed writes. |
| OAK-033 | Proposed, static | writeback.setTask still accepts identical raw text at original line after an indistinguishable duplicate has replaced it; undo uses old line even when save relocated task. Refuse ambiguous matches, test duplicate insertion/deletion/reorder and undo after relocation. Prefer conservative rejection to adding a new ID scheme without vault compatibility. |

## P1 — Reliability and professional QC
| ID | Status | Action and acceptance |
|---|---|---|
| OAK-008 | Open | Add simple macOS/Windows CI, npm test and syntax checks per PR. Re-run mutation testing (previous 199/355); kill all meaningful surviving writeback/security mutants or document equivalent mutants. |
| OAK-009 | Open | Save or refresh failure leaves button disabled. Mark stale, allow safe refresh/recovery; no duplicate writes. Test committed save with failed refresh and network loss. |
| OAK-012 | Reproduced | Bound backup index and logs; keep retained entries, crash-safe compaction, test recovery and separate backups. |
| OAK-013 | Decision needed | Reconcile unsigned-update decision with README/threat model. Trusted manual handoff only unless owner approves signing/key management. Test package tampering and document actual guarantees. |
| OAK-015 | Reproduced | Filter expired/invalid recovery state when reading, not only after save. |
| OAK-016 | Reproduced | Version recovery warnings by stable identity not count; test A-to-B same count. |
| OAK-019 | Reproduced (simulated) | Unify installer/restore config paths for redirected LOCALAPPDATA; test real Windows. |
| OAK-023 | Reproduced | Email parser/writer disagree on status forms. Unsupported/duplicate status must show no active save button and clear explanation. |
| OAK-025 | Reproduced | Restore UI must reach all retained backups, including quiet notes; select note then backup. |
| OAK-026 | Reproduced | Clean only stale, owned temporary files under safe maintenance conditions; no deleting active temp files on other PC. |
| OAK-029 | Reproduced | Failed startup opens locked URL; instead show actionable starting/retry message, never expose key to wrong service. |
| OAK-030 | Reproduced (isolated) | Future mtimes can block save until clock skew passes. Handle conservatively; test skew and real sync without weakening quiet-window protection. |

## P2 — Final premium UI and polish
| ID | Status | Action and acceptance |
|---|---|---|
| OAK-014 | Open | Confirm customer dashboard parity, clear local-save vs synced status, stale/offline/conflict notices, every page at 100%/200% zoom. |
| OAK-022 | Reproduced | Resolve QC script paths from cwd; documented dot argument must work. Until fixed use absolute app path. |
| OAK-024 | Reproduced | Avoid double listing overdue calls or clearly label overlap; verify counts. |
| OAK-027 | Open | Keyboard focus after saves and background refresh: next actionable control or content fallback; preserve input/caret and scroll. |
| OAK-034 | Proposed, static | Current premium refresh always replaces main content, even if unchanged; forced refresh may interrupt typed input/focus. Avoid unnecessary replacement; test background refresh while typing, expanded sections and keyboard navigation. |
| OAK-035 | Acceptance | Real browser test premium motion: subtle 120–200ms, reduced motion, no artificial delays, no false checkmark on failed/uncertain save, no flickering on polling, responsive widths and keyboard focus contrast (OAK-028). User approves look; no extra dependencies. |

## Definition of done
- Independently rerun all nine removed fixes and the new regressions on current SHA; reopen any that fail. Keep tests and historical evidence.
- Run npm test, chaos, attack, r3, seeded fuzz, leak, rehearsal, browser and mutation drills on synthetic data. Record commands, SHA, environment and results; no claims for unrun tests.
- Complete two independent clean passes after the final substantive change; no unresolved critical/high defects or release blockers. Real acceptance is separate from synthetic testing. No score guarantees.
- Scope, customer sign-off, rollback/restore, and Green Automations release approval documented. Saves stay disabled until OAK-006/007 are satisfied.

## Reviewer coordination
Keep this as the sole shared QC findings destination. Read current main, release, architecture, threat model and test results each pass. Claim distinct issues; append concise new evidence/status with ID, SHA, model/date, severity, reproduction, verification. Re-fetch blob immediately before writes and merge concurrent findings on conflict. Do not overwrite others or re-add removed bugs without new evidence. Implement on separate branches; no deployment, enabling saves or scope expansion without owner approval. No production/customer data in tests. Prioritize P0 then P1 then P2. Stop after two independent clean passes, reopen on substantive changes.

## Charles (Grok Bot) verification — 2026-12-14 UTC | source `8182e3a3e25138174c4dce5b3956e4784d9c33ad`
Independent rerun of the claimed fixes. Read-only `gh api` snapshot in `/tmp/oak-v5` (no clone). Linux, Node v24.22.3, synthetic data only. No Windows, OneDrive or browser testing. No production code changed.
CI: 0 workflows, 0 runs, no `.github/`. `app/docs/ci-test.yml` exists but is not active (OAK-008).

**Runs (from `app/`)**
- `npm test`: 160 pass, 0 fail.
- chaos `$PWD` and `.`: 19/19 PASS. Leftover `.tmp` after 60 kills: 6–10.
- attack `$PWD` and `.`: refused, vault unchanged (OAK-022 fixed).
- r3: 600 saved, 0 bad.
- fuzz seeds 313131 / 141421 / 271828 / 161803 / 7 / 8 / 9: 900 pages each, 0 problems, DAMAGED 0.
- states OK. redos OK. leak heap 9.6–9.7 MB. rehearse OK.
- `npm run bench`: 64 jobs / 4,808 logs: first read 826 ms, My Desk 80.6 ms.

**Stress**
- Reader vs writer: 200 notes, 20,000 saves (25 at a time, 343/s), 4,042 scans running alongside. 0 partial reads, 0 wrong final files.
- 300 kill-mid-save cycles: note valid 300/300, 10 temp files left.
- Big vault: 15,270 notes, 15,011 checkbox lines. Cold scan about 2.0 s, warm about 0.5 s. One client: My Desk p50 152 ms.
- Same vault, 64 clients at once, 6,000 requests, notes edited every 50 ms: all 200, 12 req/s, p50 166 ms, **p95 about 22.8 s, max 24.6 s**. `/api/health` p95 1.2 s. RSS 310 → 945 MB. 1,400 malformed raw requests: 0 responses with 5xx.
- Reader/writer diff, seeds 1212 / 8080: 160 / 165 refusals, all identical to-dos refused on purpose (OAK-033). 0 other mismatches.
- View-only default: 812 authorised save attempts all `readonly`, no tick buttons, vault byte-identical.

**Status (isolated reproductions)**
| ID | Result |
|---|---|
| OAK-001, 002, 003, 004, 017, 020, 021 | Verified fixed. Mixed-case conflict copy → `conflict`; `.MD` note saves; linked `Jobs` shows nothing from outside; oldest of 500 backups restores; `null` index line skipped; fences parsed correctly; moved-into-fence → `stale`; post-rename change → `uncertain`. |
| OAK-011, 033 | Verified fixed. Duplicate stale tick → `already`; twin inserted above → `stale`, file unchanged. |
| OAK-018, 032 | Conflict copy blocks restore. Restore refused while `save.lock` is held by a live process; a dead process's lock is cleared. Race inside one PC narrowed, not removed across PCs. |
| OAK-010 | Verified fixed. Frozen server (SIGSTOP): restarted with a new PID, health 200 by 75 s. |
| OAK-012 | Bounded. 2,600 saves: 500 backups, index 596 lines, log 305 KB. Retention is still shared by all notes: after 600 saves of one note, a quiet note's backup was gone. |
| OAK-015, 016 | Verified fixed. 10-day-old entry → 0 warnings; A→B with same count changes the version. |
| OAK-019 | Verified fixed (simulated win32, home = real home): both paths `D:\Redirected\Local`. |
| OAK-022, 024, 025 | Verified fixed. Drills run with `.`; overdue call listed once; Restore lists the note's copies. |
| OAK-023 | Verified fixed. 5 unchangeable status forms: 0 buttons, explanation shown; normal emails keep buttons. |
| OAK-026 | Partly fixed. A 2-hour-old temp file is removed at start when saving is on, and stays when saving is off (view-only, the current default). |
| OAK-029 | Verified fixed. Nothing answering → `starting.html`. |
| OAK-030 | Verified fixed. Future mtime: first save `busy`, same request 16 s later `saved`. |
| OAK-031 | Verified fixed. Rename commits then throws EPERM → `uncertain`. |
| OAK-005 | Auto-revert works (simulated check): back to 1.0.1. `previous.txt` is deleted on purpose, so Roll back then says there is no earlier version (1.0.0 still on disk). |
| OAK-028 + nav badge | Fixed in source: focus ring now `--brand` (7.45:1 on bg); `nav.tabs` is swapped on refresh, badge updates. Not checked in a browser. |
| OAK-009, 027, 034 | Code changed as described; browser checks not run here. |
| OAK-006, 007, 008, 013, 014, 035 | Unchanged: need Windows/OneDrive, CI activation, owner decision, or browser/customer check. |

No new defects found.

**Pass log:** (1) tests, drills, ID reproductions; (2) stress runs and fix-specific checks (lock, retention, temp cleanup, revert); (3) hostile fuzz seeds 7–9, r3, XSS/version probes → clean; (4) re-read changed modules (lock, revert, refresh, ping) → clean. Two consecutive clean passes.

Testing auto update

## Windows run and click-through — Claude (Sonnet 5.5), 2026-12-15 | source `3609069` (branch `done-installed`, 1.0.0-rc.6)
Owner's test PC (Windows 11, bundled Node 24), synthetic data only, isolated copies. No app code changed.

**Owner decisions**
- Focus is the dashboard itself and making it solid. The customer PC is updated **in person**; do not build remote or auto update for the customer.

**Test PC setup (outside this repo)**
- `done-installed` auto-installs on the owner's test PC within about 5 minutes of a push (task "Oak and Stone Auto Update", scripts in `%USERPROFILE%\OakStoneAutoUpdate`). Treat that branch as live for that PC and push unfinished work elsewhere. End-to-end update verified once (commit `3609069`). Failed-update cases of those scripts are NOT tested (testing stopped at the owner's request).
- RC6 demo install from the source ZIP worked on this PC (install, start, shortcuts, scheduled task).

**Project tests (`node --test`)**: 175 tests, 166 pass, 4 fail, 5 skipped (skips not reviewed).
- `sprint.test.js` OAK-016 and OAK-023 fail because of test setup, not the app: `loadConfig` sets `backupDataDir` to a folder that contains the vault, the writer refuses it and saving turns off. Passing `backupDataDir` outside the vault to `createApp` made both pass (not committed).
- `reading.test.js` "symbolic links..." and `writeback.test.js` "a linked folder or file..." fail with `EPERM` creating symlinks without admin rights. **Link protection is unverified on Windows.**

**QC tools on Windows**
- chaos: all lines PASS except "folder read-only" (status `saved`): Windows ignores the read-only mode on a folder, so the drill does not apply. 60 kills during saving: note always whole, 4 temp files left.
- r3 (600 saved, 0 bad), attack (all refused, vault unchanged), states, redos, leak (9.6 MB, flat), rehearse (all 10 steps): OK.
- `fuzz.js` cannot run on Windows: it creates file names containing `<`, `"`. With those names changed in a scratch copy, seeds 101 / 999 / 313131 / 141421 / 271828: 900 pages each, 0 problems, DAMAGED 0.

**Extra stress**
- 100 different to-dos ticked at once and unticked at once: all saved, note intact. Same box 50 times at once: 1 `saved`, 49 `already`. One box flipped 300 times: all saved. Junk save requests refused, note intact, 0 temp files.
- Bursts: up to 200 simultaneous new connections all answered; at 300 and 500, 233 answered and the rest `ECONNREFUSED`; server fine afterwards. Far above two users; no action needed.

**Browser click-through** (test copy, saving on): 150 linked pages with no errors; tick, undo, Deny, Mark as sent, Move back to pending, meeting search, job tabs OK; main pages have no sideways scroll at 375 px.

**Open polish / to check**
| Item | Note |
|---|---|
| Copy text | Showed "Could not copy" in the embedded test browser. Not confirmed in a normal browser; check on the installed dashboard. |
| Wrong address | Bare "Not found" page with no link back. |
| Meetings date filter | "From" after "To" only says "Nothing matches". |
| Phone width | Emails tab wraps to a second line. |

Not covered: keyboard-only use, 200% zoom, real company files, OneDrive, two computers (OAK-006/007 still blocked; keep saves off).

### Fixes for the items above — Claude (Sonnet 5.5), 2026-12-15
- Tests: OAK-016/023 setup now keeps backups outside the vault; link tests use a junction for the folder link (file link only where Windows allows it). `node --test` on Windows: 175 tests, 170 pass, 0 fail, 5 skipped. **Folder-link protection now verified on Windows; single-file link protection still is not.**
- QC tools: `fuzz.js` uses legal file names on Windows (seed 101: 0 problems); `chaos.js` leaves out the folder read-only drill on Windows (no FAIL lines).
- Polish: "Not found" page links back to My Desk; From-after-To date shows a reason; main tabs stay on one line on phones; Copy text falls back to the older copy command (showed "Copied." in the embedded browser).

### Easier connecting — Claude (Sonnet 5.5), 2026-12-15
- A path pasted with quotes (File Explorer "Copy as path") is accepted. Jobs or parent folders are still refused, as before.
- "Check this computer" also looks under the home folder (Teams/SharePoint libraries) and no longer drops a likely vault late in a busy folder. New tests in `app/test/connect-easy.test.js`.
- Settings page has plain steps for OneDrive, Obsidian and Claude.
- Not tried with a real company OneDrive folder, Obsidian or Claude.
