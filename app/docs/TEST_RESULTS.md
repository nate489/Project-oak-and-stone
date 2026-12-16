# Test results

**Latest (2026-12-16, 1.0.0-rc.7, Linux, Node 22.23.5):** `npm test` 186/186, five repeated runs clean; review drills passed except one chaos drill that cannot apply when run as root; sync-failure and backup drills passed. Details in `Changes and Updates.md`. Earlier results below.

## 2026-12-11

**Environment:** one Mac (Apple M4, Node 22.22.3), synthetic vault only.
**Automated:** `npm test` → 139 passed, 0 failed (2026-12-13, after the review-log fixes; see `Changes and Updates.md`).
**Not tested at all:** Windows, real OneDrive, two computers, real autostart, the interactive
installer window and prompts, a long (multi-day) run, screen readers, other browsers than the
built-in Chromium one.

## Requirements

| Requirement | Evidence | State |
|---|---|---|
| Overdue, this week, calls, emails, upcoming, meetings, later; Everyone/Amos/Zack; "Dad" shows as Amos | `reading.test.js`, browser | Passed |
| Calendar month, day, upcoming, event kinds, multi-day | `server`, `review` tests, browser | Passed |
| Search by words, person, job, date | `reading.test.js` | Passed |
| Job tabs, finished jobs read only | `server.test.js`, browser | Passed |
| Email preview, Gmail compose link, sent/denied/back, never sends | `server`, `writeback` tests; deny + undo in browser | Passed (link not opened in real Gmail) |
| Safe saves: boundary, links, stale, conflict, busy, backup, no partial writes | `writeback`, `robust`, `review` tests | Passed locally; **cross-computer not provable here** |
| Parallel and repeated saves | `robust.test.js` (100 at once) | Passed |
| Full disk, locked file, I/O error | injected errors in `robust.test.js` | Passed (simulated) |
| Damaged and hostile notes | 3,000 random inputs, 250 junk files | Passed |
| Loopback, Host, Origin, token, size, CSP, escaping | `server.test.js`, independent review | Passed |
| Live refresh, offline notice, undo | browser | Passed |
| Pages locked without the desktop icon key | `hardening.test.js`; browser | Passed |
| Windows startup settings, no VBScript | `hardening.test.js` checks the commands only | **Never run on Windows** |
| Feedback button writes an email to Green Automations | `server.test.js`; browser (link built, Gmail not opened) | Passed |
| Text contrast, labelled controls, phone width | browser script on My Desk | Passed (one page, not a full audit) |
| One copy, restart after kill, no orphaned server | `ops`, `review` tests | Passed on Mac |
| Install, update, roll back, uninstall; vault untouched | `ops.test.js` in a temporary home folder | Passed without real autostart |
| Signed updates | `review.test.js` with throwaway keys | Passed |
| Restore a note | `writeback.test.js`; listing run by hand | Passed |

## Speed (`npm run bench`, median of 15)

| Vault | First read | Re-read | My Desk | Calendar | Search | Process memory |
|---|---|---|---|---|---|---|
| 14 jobs, 208 logs | 26 ms | 4 ms | 6 ms | 2 ms | 3 ms | 207 MB |
| 64 jobs, 4,808 logs | 346 ms | 57 ms | 19 ms | 13 ms | 13 ms | 303 MB |

Memory is for the benchmark process, which also builds the test vault. On a local SSD; a OneDrive
folder will be slower on first read.

## Independent review

A separate AI reviewer (not a human engineer) found 11 high/medium and 9 low issues.
Fixed: missed and unlocked conflict copies; urgent items hidden on job overview; Windows desktop
location and non-English paths; supervisor lock and orphaned server; false "replaced" alarm; damaged
backup list; recovery tools out of reach; port clash not detected; wiki-link owners; unclosed code
block; person filter not explained; email undo; long drafts; removed-note notice; multi-day events.

Then fixed as well: OneDrive files listed as links are now checked and read; the Windows startup no
longer uses VBScript and runs on battery; pages need a key from the desktop icon.

A second AI review of those changes found that uninstall and same-version updates would likely fail
on Windows, that a package without a key could switch off update checking, and that nothing started
the dashboard if Windows refused the scheduled task. All fixed, along with hidden files and older
versions being accepted.

Open:
- Everything Windows-specific is reasoned and unit-checked, never run on Windows.
- Windows shortcuts may fail to save if the user folder has characters outside the system code page.
- Everything under `## Draft` goes into the email, as the vault's format intends.

## First five-round review (2026-12-10, by the developing AI, so not independent)

| Round | Method | Found and fixed |
|---|---|---|
| 1 | Read every source file; reproduced each suspect with a failing test | Odd characters in key or token caused errors; slow first read made the icon open a locked page; icon could give the key to an impostor on the port; stop returned early; damaged state file broke every page; "I have checked these" stopped watching other saves; roll back and install could leave nothing running; version file and restore could be left half written; wrong signing key accepted; two page glitches |
| 2 | Random hostile notes, pages and requests | One badly formed line could stall page loads for minutes |
| 3 | Real install, update, kill, lost-folder and failed-save drills | Temporary files left after a power cut; an update could restart the old version |
| 4 | Changed the code on purpose to see if tests notice; drove the browser | Typed search text wiped by refresh; old refresh could overwrite newer content; "locked" shown as "restarting"; undo offered for someone else's tick; safety checks with no test (tests added) |
| 5 | Re-read every change; repeated the drills | Round 1's stop fix would not have worked with Windows pipes; job link lost on different capitals; cryptic message for a wrong update folder |

Drills repeated on the final code: 19 install, crash and failed-save scenarios (including 60 kills
in the middle of saving, note always whole); crawl of 900 pages with hostile content; no errors or
script injection; memory flat over 6,000 requests. These drills are scripts used once during the
review and are not part of `npm test`.

Round 5 still found defects, so the review had not run dry: two clean passes in a row were never
reached. No human engineer has reviewed any of it.

## Second five-round review (2026-12-11, same developing AI)

Every round ran all four passes: correctness, hostile input, crashes and failed saves, and pages
and buttons in a browser. The customer's System Guide was used to check the note format.

| Round | Looked hardest at | Found and fixed |
|---|---|---|
| 1 | Reading notes | Numbered checklists were invisible; items marked other than empty or x vanished without a word; a phone extension was dialled as part of the number; "copys"; job page missed owners in other capitals; Undo offered on an email someone else denied; clipboard copy ordered after opening Claude (modelled in a test, not seen in a real browser) |
| 2 | Installer and recovery | A damaged settings file could not be repaired by Install; Restore a note crashed on it; installer could wait for ever; watchdog could die writing a note-to-self file; a malformed update version number could delete the program folder; instructions pointed to the wrong Install |
| 3 | Server | Malformed addresses gave a server error; a first-start race could leave two access keys; very long names pushed the page sideways |
| 4 | Pages when things are wrong | Settings and Feedback were hidden exactly when the vault was missing; open job pages said "removed" instead; very long feedback would open a Gmail error |
| 5 | Re-reading the changes | Nothing new |

Clean on the final code: 19 install, crash and failed-save scenarios; 900-page hostile crawl;
14 outside-attack attempts refused with the vault unchanged; 600 saves under load, all correct;
memory flat over 6,000 requests; 54 page-and-width combinations and 159 links in the browser.
Only one clean round in a row was reached, not the two asked for before calling a review finished.
These drills are review scripts and are not part of `npm test`.

**How well the tests guard the code:** 355 deliberate breakages were made one at a time; the tests
caught 199 and missed 156 (56% caught). Many misses are page wording and display conditions, but
some are in saving and server checks (for example the read-back after a save in
`lib/writeback.js`). A human reviewer should treat those as untested, not as proven.

