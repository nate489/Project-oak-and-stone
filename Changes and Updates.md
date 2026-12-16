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


## Charles (Grok Bot) debug pass — 2026-12-15 CST | main `07a73e37c1420db91983c8ad47d67d196a653e6a`
App tree unchanged since `8182e3a` (same `app/` tree SHA `ab2c858`). Read-only `gh api` snapshot, no clone. Linux, Node v24.22.3, headless Chrome, synthetic data only. **No production code pushed.** Patches + tests in `/workspace/oak-debug-dec15/patches/` on Charles's box, waiting for owner approval.

| ID | Area | Sev | Label | Evidence / fix |
|---|---|---|---|---|
| OAK-036 | Calendar, My Desk | Medium | Confirmed, reproduced | Times were sorted as text: a day showed 1:00 PM, then 10:00 AM, then 9:00 AM ("8:00" came after "10:00"). Obsidian Full Calendar writes "h:mm a" or "HH:mm". Fix: sort by clock time. |
| OAK-037 | Calendar, meetings | High | Confirmed, reproduced | Repeating events (`type: recurring`, daysOfWeek/startRecur/endRecur) never showed anywhere, only "no valid date" in Settings. A weekly site meeting is invisible. Fix: show each one from 60 days back to 1 year ahead, with the end day excluded (as in Obsidian). The note page shows "Every Mon, Wed". Upcoming lists show only the next time. `rrule` events get a clear "check it in Obsidian" warning. |
| OAK-038 | Emails | Medium | Confirmed, reproduced | An email note with no status or an unknown one (for example `draft`) was on no list (Emails or My Desk), only a line in Settings. Fix: a "Status not recognised" section that says what to fix. No buttons. |
| OAK-039 | Emails | Low | Confirmed, reproduced | A pending note with no "## Draft" text still offered "Edit & send in Gmail" with an empty body. Fix: no Gmail or Copy button, a message instead, and Deny still works. |
| OAK-040 | Calendar | Medium | Inconclusive (code only) | Multi-day all-day `endDate`: the dashboard counts it as the last day, but the Full Calendar plugin treats it as the day after (FullCalendar end is exclusive; drag-created notes store that). Views can differ by 1 day. Owner should confirm which convention Claude's rulebook uses. Not patched. |
| OAK-041 | QA tooling | Medium (box) | Confirmed, reproduced | Each `npm test` leaves about 308 temp folders (about 8,000 inodes) in the OS temp dir. `mutate.py` (402–415 runs) used up the box's inodes (ENOSPC) and crashed. Hung mutants left orphan node processes. Fix: `mutate.py` sets TMPDIR per mutant and kills the process group. Recommend tests remove their temp folders, enforced by a CI step that fails if the temp dir grows. |

**Proof (commands from `app/`)**
- `npm test`: unpatched 160/160 pass. Patched 168/168 (8 new tests, each failing on unpatched or patch-less code).
- Probes (`/workspace/oak-debug-dec15/probes`): p1 calendar order and recurring → reproduced OAK-036/037. p2 emails → OAK-038/039. p3 DST/midnight/desk partition (12 DST instants, 2,000-day addDays, 300 random desks, version changes at midnight) → clean. p5 seeded calendar fuzz, 3×25 vaults → clean.
- Drills on patched: chaos 19/19 (×2), attack refused/unchanged, r3 600 saved 0 bad, states OK, redos OK, leak 9.6–9.7 MB, fuzz seeds 7/8/9/20261215/424242 → 0 problems, DAMAGED 0, rehearse OK. One earlier chaos `kill ESRCH` came while the box was out of inodes. Reruns: 19/19 on both builds.
- Perf, 600 events + 20 daily repeating + 3,000 emails: patched My Desk p50 about 41 ms, Calendar about 50 ms (unpatched 20/8 ms, but it hid the repeating events).
- **E2E journeys** (`e2e/journeys.js`, real `node server.js` + headless Chrome, owner Amos + employee Zack on separate PCs sharing one synthetic vault): patched 31/31, unpatched 29/31 (the 2 fails are OAK-036/037). Covered: key lock, My Desk, scheduling and rescheduling (auto refresh about 4.9 s), deny + undo, mark sent, assigning work, person filter, tick + undo, same task ticked at once ("Already saved.", note intact), Gmail link account, offline (no false "saved", recovers about 5 s), bad URLs/XSS, malformed notes, search, view-only. The app has no roles: each PC's `employee`/`allowSaves` setting is the only difference.
- Chaos: one harness `kill ESRCH` came while the box was out of inodes, and 3 of 12 later runs had it on both builds (patched 2, unpatched 1). Cause: `chaos.js` kills the launcher it spawned last, but supervisor.js makes a second copy exit at once. The dashboard stayed healthy (the step before passed). The other 9 runs passed 19/19. Harness race, not an app defect.
- **Mutation testing completed for the first time** (patched build, fixed `mutate.py`, 2,455 s, inodes flat): 415 mutants, 252 killed, 163 survived (earlier run 199/355). Survivors include writeback.js:215/218 (compare again before rename), 245/257/267/284 (input and already-saved checks), and 93 (path parts). These are test gaps, not observed defects. List: `mutation-survivors-dec15.txt`. Recommend tests for these and making the mutation drill a CI job (OAK-008).
- Passes: (1) read code and probes → OAK-036..041. (2) E2E journeys → repeating events crowded upcoming lists (fixed within OAK-037), calendar fuzz clean. (3) full suite, E2E both builds, chaos ×12, mutation → nothing new. (4) new fuzz seeds 11–14 and 31–33, probes p1–p3, attack, r3 → nothing new. Two consecutive clean passes.
- Open items re-checked: code unchanged, so OAK-005/006/007/008/012/026 stand as logged at `8182e3a`. OAK-008: main still has no `.github/`. A "Windows offline setup" workflow runs only on branch `windows-bundled-setup`.


## Update — 2026-12-15 | Charles (Grok Bot)
Four fixes pushed to main in commit `87b8504fa0bf3051d86eabf4a002fb46f481e5e9`, with Nate's approval (Dec 15, 8:58 PM).

- **OAK-036 Fixed:** meetings on the same day showed in the wrong time order (for example 1:00 PM before 9:00 AM). They are now listed by clock time.
- **OAK-037 Fixed:** weekly repeating meetings never appeared on the calendar or My Desk. They now show on each of their days, and the upcoming lists show only the next one.
- **OAK-038 Fixed:** emails with a missing or unknown status were hidden from every list. They now appear under "Status not recognised" on the Emails page, which says what to fix.
- **OAK-039 Fixed:** an email with no draft text still offered "Edit & send in Gmail", which opened an empty email. That button is gone and a note says the draft is missing. Deny still works.
- **OAK-040 Refuted:** a multi-day all-day event ends on its end date (inclusive). Nate confirmed this, and the dashboard already works that way. No change needed.

Verified on the code fetched back from main: `npm test` 168/168, owner and employee journeys 31/31. Only the 3 app files and 2 new test files changed. The mutation tool fix (OAK-041) was not approved and was not pushed.


## RC7 consolidation — December 16
Transferred the approved calendar/email fixes and their regression tests into ready-to-install, preserved RC6 setup and connections, strengthened installer service identity check, and added a test-gated offline package workflow. Pending fresh CI and real Windows acceptance.

## Final checklist pass — Claude (Opus 5.5), 2026-12-16 | base `ac4b4c3` (ready-to-install, 1.0.0-rc.7)
Linux container, Node 22.23.5, synthetic data only. Not pushed by Claude; Nate pushes by hand.

**Fixed**
- `test/hardening.test.js` hung for 60 s and was cancelled on Linux: a vault read that finished after `close()` started a new folder watcher, which kept the process alive. `lib/server.js` no longer watches after close. New regression test fails without the fix.
- OAK-041: each `npm test` left about 300 temporary folders. `tools/isolate-tmp.js` (loaded by `npm test`) gives every test process its own temp folder and removes it. 5 runs: temp folder count unchanged.
- Independent review (separate AI reviewer, read-only): no blockers; its wording, `setlocal` and cleanup nits were applied.
- Roll back now confirms the version it switched to actually answers (same keyed health check as Install/Update).
- Clean package launcher renamed to `START HERE - Install Dashboard.bat` (same as the source ZIP); its read-me no longer mentions signed updates.
- Unused code removed (2 requires in `server.js`, 4 unused test/drill variables). ESLint (no-unused-vars, no-undef): clean.
- `.gitattributes` keeps `.bat` files byte-exact (CRLF) and `.command` files LF.
- Docs: README, START HERE read-me and INSTALL.md rewritten as one short path; superseded `docs/ci-test.yml` removed (the active workflow replaces it); `GA_INSTALLER_REFERENCE.md` (referred to a tool not on this branch) and `INSTALLER-HARDENING.md` moved to `archive/Installer notes/`.

Note on older entries above: `app/docs/ci-test.yml` is gone; `.github/workflows/ready-to-install.yml` (tests on Windows, macOS, Linux, then the package) replaces it, which closes OAK-008's "not active" point once it runs green on GitHub.

**Owner decision applied:** automatic application updates are not built. Updates stay manual, in person (decision of 2026-12-15).

**Results**
- `npm test`: 186/186 pass, 0 skipped on Linux (5 skip on Windows by design: SIGSTOP, symlink and Unix-socket cases). 5 repeated runs: all 186/186.
- Drills: attack (all refused, vault unchanged), states OK, redos OK, r3 600 saved / 0 bad / 0 temp left, leak heap 9.2→10.3 MB over 6,000 requests, rehearse 10/10, fuzz seeds 101 / 7 / 20261216 (0 damaged, 300/300 parallel), chaos 18/19 (the "folder read-only" drill cannot apply when run as root, as on Windows).
- New drills (in this pass only, not in `npm test`): sync failures 14/14 (empty/half-synced file, broken bytes, conflict copy, vault offline and back, sync write during save, note deleted); backups 30 saves → 30 backups, oldest restored byte-for-byte via the Restore tool, pre-restore copy kept.
- Package: built from this tree with the official `node.exe` 24.24.0 (SHA-256 `48d18928…cb38e`, matching the pinned value, obtained from the Node.js npm build `node-win-x64@24.24.0`). Installed the package's app folder into a temporary home in demo mode: keyed health check passed, My Desk shows jobs, 0 save buttons, reinstall OK, rollback without an earlier version refused, uninstall keeps settings.
- Branches: everything approved is in ready-to-install (main's OAK-036..039 included). `feature/usb-deployment`, `installer-update-hardening`, `windows-bundled-setup` hold earlier runtime approaches replaced by RC6's `runtime-windows.js`; not merged. The USB branch's customer welcome page is not included (no approval found).

**Still open (measured, not fixed)**
- Two dashboards ticking one note while another program appends to it every 7 ms: notes always whole, but 3–6% of the other program's lines were overwritten (the compare-to-rename gap in ARCHITECTURE.md). With edits every 2 s: 0 lost. Keep saves off (OAK-006).
- Windows itself was not run here: installer, scheduled task, shortcuts and runtime download need tonight's test.
