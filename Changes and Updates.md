# Changes and Updates — Oak & Stone

Shared engineering/QC ledger for Green Automations and all reviewing models. **This is a findings and improvement ledger, not permission to deploy.** Production code stays under app/. Keep customer data private. The release candidate remains view-only until approved.

## Multi-model working rules
- Read this file, app/docs/RELEASE.md, app/docs/ARCHITECTURE.md, app/docs/THREAT_MODEL.md and app/docs/TEST_RESULTS.md, then inspect current main and record its SHA before each review.
- Pick an unclaimed issue or a distinct review area. Append concise entries with model, UTC date, source SHA, issue ID, severity, file/function, reproduction, expected vs actual, recommendation, test evidence and status. Use statuses PROPOSED / REPRODUCED / IN PROGRESS / FIXED (commit) / VERIFIED (independent test) / BLOCKED. Do not treat a proposal or an AI opinion as a verified bug.
- Use the current blob SHA when appending. Re-fetch immediately before writing; on a conflict re-read, merge only your new entry, retry. Never replace another model's findings. For implementation use separate branches/PRs and avoid competing edits to the same module. Do not merge or deploy without Green Automations approval.
- Prioritize correctness, customer data integrity, security, Windows install/recovery, then usability and performance. Keep changes small; no unnecessary services, framework changes, or new features without scope confirmation.
- Use synthetic vaults only. No customer data, credentials, signing keys, or destructive tests on real systems. Never disable security or silently enable saves.
- A test claim requires an actual command, environment, result and code SHA; distinguish full app runs, isolated reproductions, static inspection and reported evidence. No invented passes. Prefer a regression test for each fix and independent verification. If execution is unavailable, state that plainly and leave the command for a model with a checkout.
- No repeated filler. Append only new evidence, corrections, or actionable findings. Track existing IDs rather than duplicate them. Green Automations owns final decisions.

## Repeatable review loop
1. Inspect changes since previous reviewed SHA; check existing findings and test coverage.
2. Correctness and adversarial pass: malformed input, duplicate tasks, stale reads, concurrency, permissions, path boundaries, broken sync, backup/restore.
3. Reliability: run `cd app && npm test`; then `node tools/qc/chaos.js .`, `node tools/qc/attack.js .`, `node tools/qc/r3.js .`, `node tools/qc/fuzz.js . 101`, `node --expose-gc tools/qc/leak.js .`, and `node tools/qc/rehearse.js` where supported. Record command, seed, runtime, failures, and environment. Do not execute mutation/chaos on a live vault. Rotate seeds; run mutation testing and browser drills periodically. See app/tools/qc/README.md.
4. UX pass: inspect real rendered pages when possible, normal and error states, keyboard access, focus, contrast, responsiveness, clear status, plain language, refresh continuity. Keep the interface familiar and simple; do not claim visual testing without a browser.
5. Verify regressions on a clean checkout and log findings with exact evidence. Stop when no new issues remain for two independent passes; re-open on meaningful code changes. Never confuse synthetic tests with real Windows/OneDrive acceptance.

## Initial GPT review — 2026-12-11
Reviewed source: `70ed8d6abdd860a86f78c53f5cd4a1362b75915a`. Read critical source and docs. Executed isolated Node v22.16.0/Linux reproductions using exact relevant snippets and synthetic temporary files, not the entire private repo. No production code changed. Repository-reported 119 passes and 199/355 mutations caught are not independently rerun. No GitHub Actions runs/workflow in reviewed tree.

| ID | Severity | Status | Area / observation | Proposed acceptance |
|---|---|---|---|---|
| OAK-001 | High | REPRODUCED (isolated) | lib/writeback.js hasConflictCopy filters with endsWith('.md'); an existing note-DESKTOP-ABC.MD is ignored. lib/conflicts.js reconstructs lowercase extensions rather than retaining actual names. | Case-insensitive extension recognition and mapping that preserves actual filenames; unit/integration cases for mixed extension and stem capitalization on Windows and Mac. Refuse writes to both conflicted notes. |
| OAK-002 | High | REPRODUCED (isolated) | lib/vault.js enters fixed Jobs/Active and Calendar paths directly; a Jobs directory symlink points outside vault while descendant directory/file lstat checks pass. | Validate real containment and each fixed/intermediate directory; test symlinks/junctions at Jobs, stage, Calendar, Logs, Outreach and root; no outside-vault data displayed. Handle legitimate OneDrive placeholders explicitly. |
| OAK-003 | High | REPRODUCED (isolated) | lib/writeback.js restore(id) calls backup before copying chosen backup. At 500 retained backups, restoring the oldest can prune the selected file first, producing ENOENT and losing the restore point. | Read/stage selected backup before pruning; protect selected backup, use serial/maintenance exclusion and verify restore bytes. Test 499/500/501 backups plus failure paths. |
| OAK-004 | High | PROPOSED | lib/writeback.js apply(): rename can succeed, then stat/readback can fail; generic error says Nothing was changed even though file may have changed. | Inject post-rename stat/read failures; distinguish refused/no write from uncertain/committed write; retain backup and show precise recovery instructions. |
| OAK-005 | High | PROPOSED | scripts/install.js switches current.txt before health check; main throws when answering fails without automatic rollback. stopRunning ignores errors. | Fail update startup deliberately; confirm old working version restored, no two active servers, clear failure report. Test rollback on actual Windows. |
| OAK-006 | Critical release gate | BLOCKED | Cross-computer OneDrive edits can lose changes; local serialization cannot coordinate across computers. | Keep allowSaves false. Validate simultaneous/offline edits on two real machines; single designated writer or proven safe coordination if needed. Never claim sync is transactional. |
| OAK-007 | Critical release gate | BLOCKED | Windows/real OneDrive/reboot/antivirus tests not yet independently demonstrated. | Complete app/docs/RELEASE.md acceptance checklist on representative Windows hardware and real sync with synthetic test data. |
| OAK-008 | High | PROPOSED | No checked-in CI workflow; reported mutation score 56%, including missed safety checks. | Add reviewed Windows/macOS CI, run npm test on every PR, target surviving critical mutants first; record outcomes. |
| OAK-009 | Medium | PROPOSED | public/app.js disables clicked save button then calls refresh; failed refresh can leave original control disabled even if save outcome is known. | Simulate network/refresh failure; re-enable or clearly mark stale, keep user feedback visible and avoid double submissions. |
| OAK-010 | Medium | PROPOSED | scripts/supervisor.js restarts exited processes but no explicit hung-server health recovery; watchdog may leave running but unresponsive child. | Test a frozen child process with bounded timeout; safe recovery without reboot or repeated restart thrash. |
| OAK-011 | Medium | PROPOSED | Task identity relies on raw line and position; identical or reordered action items can be ambiguous. | Test duplicate/reordered tasks; reject ambiguous writes, consider stable IDs only if compatible with existing vault format. |
| OAK-012 | Medium | PROPOSED | lib/writeback.js backup-index.jsonl and changes.log grow indefinitely; no independent disaster recovery verification. | Bound logs/index without losing retained recovery entries; test local restore and separate backup recovery. |
| OAK-013 | High | PROPOSED | Signing intentionally disabled per Dec 11 decision; threat model/README still describe signed packages. | Owner reconfirm decision; reconcile docs and use trusted manual handoff, preferably activate implemented signing after key-management review. No automatic update changes without approval. |
| OAK-014 | Medium | PROPOSED | UX: save status must not imply cloud sync completed; stale cached notes, missing vault and conflict warnings should be unmistakable. | Browser walkthrough across every page, keyboard-only, long names, empty/locked/offline states, 100% and 200% zoom. Verify current customer dashboard parity. |

### Executed evidence — GPT pass 1
- Mixed-case conflict copy: synthetic directory contains note.md + note-DESKTOP-ABC.MD; exact writer filter and conflict matcher return zero conflicts.
- Linked fixed directory: synthetic vault/Jobs symlink to another temporary directory; exact stat/readdir/lstat checks allow reading outside text. This was an isolated filesystem proof, not a full server/browser exploit.
- Backup retention: created 500 timestamp-sortable backups; exact backup function called before copying oldest selected ID; selected source disappears and copy throws ENOENT, current file unchanged.
- Stress of exact quadratic conflict matcher with nonconflicting synthetic names: 100 ~2.7 ms, 1,000 ~4.8 ms, 5,000 ~46.7 ms on Linux Node v22.16.0, one run each, not a whole-app benchmark. No threshold failure inferred; test larger realistic folders only if warranted.
- All four isolated checks ran successfully as reproductions/measurements; these are defects exposed, not successful full app tests.

Next focus: regression tests for OAK-001 through OAK-005, then browser and Windows/OneDrive acceptance. Do not turn on saving or broaden scope just to improve a score.

## Subsequent model review entries
Append below, preserving previous evidence and linking fix commits/PRs.

### GPT pass 2 — 2026-12-12 UTC | source `9acb6996cd60e195644679f2b6954b385e1c0fef`
- **OAK-015 | Medium | PROPOSED (static):** `lib/writeback.js:reverted()` never checks the three-day cutoff; only `remember()` prunes expired entries. Old warnings can persist indefinitely or reappear after legitimate edits. Filter by valid timestamp/cutoff during reads; test an expired entry without any subsequent save.
- **OAK-016 | Medium | PROPOSED (static):** `lib/server.js:snapshot()` versions reverted warnings by count only. A different reverted entry with the same count and unchanged vault version will not trigger browser refresh. Include stable warning identities in version; test A→B with equal count.
- **OAK-004 | Additional regression:** inject `rename` that successfully replaces the note then throws, and separately inject post-rename `stat`/read failure; verify on-disk bytes and truthful outcome, not merely HTTP status.
- OAK-001–003 remain open; no app source changes since initial review. Full checkout execution and Windows/OneDrive acceptance not available this pass; no new test passes claimed.

### GPT pass 3 — 2026-12-12 UTC | source `134b2f0d71d2d61d399f3c78e2e5cd63b33bd4ec`
- **OAK-017 | Medium | REPRODUCED (isolated):** `lib/writeback.js:listBackups()` accepts JSON `null` into the index, then throws reading `b.id`; one malformed record blocks all valid restores. Node v22.16.0/Linux, `node` stdin, exact function with temporary synthetic index containing one valid entry and `null`: TypeError. Validate object, ID format and allowed relative path per record; skip invalid entries with warning. Regression: valid records remain restorable alongside null, arrays, malformed JSON and invalid IDs.
- Full app and Windows/OneDrive tests not run. OAK-001–003 remain open in current writer source.

### GPT pass 4 — 2026-12-12 UTC | source `50221bd13cb837fe0faad17723d8fcd109a32253`
- **OAK-018 | High | PROPOSED (static):** `lib/writeback.js:restore()` bypasses the save queue, conflict check and final comparison. A live dashboard/Obsidian edit between backup and rename can be silently overwritten; an existing conflict does not prevent restore. Require exclusive maintenance or stop dashboard, refuse unresolved conflicts, compare current bytes immediately before replacement and verify restored bytes. Regression: concurrent edit during restore must survive or restore must refuse; conflict copy must block restore. OAK-003 retention fix remains separate.
- OAK-001–003 still present in current writer. Full checkout, runtime and Windows/OneDrive tests not executed this pass; no source changes.

### GPT pass 5 — 2026-12-12 UTC | source `d92086b73e778e80b5b781794495b1c90e0a9a47`
- **OAK-019 | Medium | PROPOSED (static):** `scripts/install.js:paths()` hardcodes home/AppData/Local, but `lib/config.js:defaultDataDir()` honors LOCALAPPDATA. `scripts/restore.js` uses the latter without the installed config path. On redirected profiles, Restore can report no backups or target a different vault. Use one shared path resolver or pass the installed config explicitly. Regression: synthetic redirected LOCALAPPDATA, install then restore; both must use the same config and backup directory.
- Windows/runtime reproduction pending; no app code changed. Existing release gates remain open.

### GPT pass 7 — 2026-12-12 UTC | source `e3e9f74b30fa0e31c343966e40f0c0b80fbff35e`
- **OAK-020 | Medium | PROPOSED (static):** `lib/notes.js:parseNote()` toggles one boolean for every line beginning with triple backticks or tildes, regardless of opening fence type/length. A four-backtick example containing a triple-backtick line can expose example checkboxes as real tasks; a mismatched tilde fence can hide real tasks. Track opening delimiter and length; close only matching delimiter of sufficient length with whitespace-only suffix. Regression: four-backtick block containing triple backticks and fake action items, then a genuine task after closing; only genuine task should appear. Include mismatched tilde/backtick and unclosed cases.
- Static review only; full app and Windows/OneDrive tests not executed. No source changes or new critical blocker.

### GPT pass 8 — 2026-12-12 UTC | source `1fa8ce1c2117125e2562ef92d863444951e556c8`
- **OAK-021 | High | PROPOSED (static):** `lib/writeback.js:setTask()` matches raw checkbox text anywhere in the note, unlike `lib/notes.js:parseNote()` which limits tasks to Action Items outside fences. If a task is moved into an example or another section after page load, the stale request can still change it. Restrict matching to currently parsed actionable items; refuse if absent or ambiguous. Regression: move a displayed checkbox into a fenced example or another section, then submit its old line/raw; expect stale and byte-identical file. Separate from OAK-011 duplicate identity and OAK-020 fence parsing.
- OAK-001–003 remain open; static review only, no runtime or Windows/OneDrive tests executed. No application changes.

## Charles (Grok Bot) review — 2026-12-13 UTC | source `d76bb66cde748c4a09dc19aaa65845b590739ca7`
Review run 2026-12-12 UTC; appended 2026-12-13. Checked at append time: `main` is still `d76bb66`, no new ledger entries or IDs, and app code is unchanged, so `npm test` was not re-run.
Scope: there are 6 commits since `9acb699` and all are ledger-only (GPT passes 2–8). The `app/` tree is byte-identical to `70ed8d6`/`9acb699` (`diff -rq` clean), so no fixes have landed.
Method: read-only API snapshot of 70 non-archive files into `/tmp/oak-v2` (not a git checkout). Linux 6.18, Node v24.22.1, synthetic data only. No Windows, OneDrive or browser testing. No production code changed.

**Mirror runs (from `app/`)**
- `npm test`: 119 pass, 0 fail, 10.9 s.
- `node tools/qc/chaos.js $PWD`: 19/19 PASS (~30 s). The 60-kill drill left 20 `.tmp` files (see OAK-026).
- `attack.js $PWD`: 14/14 refused, vault unchanged.
- `r3.js $PWD`: 600 saved, 0 bad, 500 backups, 0 temp files left.
- `fuzz.js $PWD 20261212` / `777` / `99`: 900 pages, 0 problems, DAMAGED 0, 300/300 parallel.
- `states.js $PWD`: OK. `redos.js $PWD`: worst case `findCopies` 5,000 names in 619 ms.
- `node --expose-gc tools/qc/leak.js $PWD`: heap 9.5–9.6 MB.
- `rehearse.js`: 10/10 steps.
- The documented form `node tools/qc/attack.js .` → `Cannot find module './lib/server'` (see OAK-022).

**Existing IDs: status at d76bb66** (nothing fixed; app unchanged)
| ID | Result |
|---|---|
| OAK-001 | REPRODUCED. Writer saves `n.md` while reader flags `n-DESKTOP-ABC.MD` (1 conflict). Also a note named `n.MD` shows tickable items, but `TASK_PATH`/`EMAIL_PATH` refuse every save ("not allowed"). |
| OAK-002 | REPRODUCED. A `Jobs` symlink pointing outside the vault: outside task text is displayed. |
| OAK-003 | REPRODUCED. With 500 backups, `restore(oldest)` → ENOENT. |
| OAK-004 | REPRODUCED. `rename` hook replaces the note, then another write lands before read-back: result `error` "Nothing was changed.", but the tick is on disk, there is no `changes.log` entry, and 1 backup exists. |
| OAK-009 | Static refinement. The disabled button is restored only by a refresh that succeeds. If save and refresh both fail and the version doesn't change, it stays disabled until reload. |
| OAK-010 | REPRODUCED. Supervisor running, `kill -STOP` on the server child: `/api/health` failed at 5/20/45/75 s, same PID, no restart, empty `supervisor.log`. |
| OAK-011 | REPRODUCED. Two `- [ ] Call Bob` lines. The other PC ticks line 2, then a stale page ticks line 2: **line 3 is ticked, status `saved`** (expected `already`). Fix: if the seen line now equals the wanted state, return `already`. |
| OAK-012 | REPRODUCED. After 600 saves: 500 backups, 600 index lines, 600 `changes.log` lines. Retention is shared across all notes. |
| OAK-015 | REPRODUCED. A 10-day-old `recent-saves.json` entry is still returned by `reverted()`. |
| OAK-016 | REPRODUCED. Reverted list changed from note A to note B with the same count: `snapshot().version` unchanged. |
| OAK-017 | REPRODUCED. One `null` line in `backup-index.jsonl` makes `listBackups()` throw TypeError, so the Restore tool cannot list anything. |
| OAK-018 | Partly REPRODUCED. With `n-DESKTOP-ABC.md` present, `setTask` → `conflict` but `restore()` still overwrites. The concurrent-edit race is still static only. |
| OAK-019 | REPRODUCED (simulated win32). `install.paths()` data = `C:\Users\amos/AppData/Local/…`; `defaultDataDir()` (Restore) = `D:\Redirected\Local/…`. |
| OAK-020 | REPRODUCED. A four-backtick block wrapping `\`\`\`` exposes "FAKE example" as a task. `~~~` closed by `\`\`\`` hides the real task. |
| OAK-021 | REPRODUCED. (a) The task was moved into a fenced example after page load: the fenced line was ticked, status `saved`. (b) The same text under `## Template` (not displayed) is ticked the same way. |
| OAK-005–008, 013, 014 | Unchanged. Need Windows/real OneDrive/browser/CI; not runnable here. |

**New findings**
| ID | Sev | Status | Observation | Fix + regression test |
|---|---|---|---|---|
| OAK-022 | Low | REPRODUCED | The QC drill commands documented in this ledger and `tools/qc/README.md` pass `.`. `require(app+'/lib/…')` then resolves against `tools/qc/`, so 7 drills crash. | Use `path.resolve(process.argv[2])`. Test: each drill exits 0 when given `.`. |
| OAK-023 | Medium | REPRODUCED | Reader and writer disagree on the front matter of email notes. The reader shows "pending" with buttons, but `setEmail` refuses ("not allowed") for: `--- `, `---\t` opening line; `status: [pending]`; `status: >`; a `- pending` list; duplicate `status:`. | Have the reader mark these as not saveable (hide the buttons and warn), or accept them in the writer. Test: each form either saves or shows no buttons. |
| OAK-024 | Low | REPRODUCED | `model.buildDesk`: an overdue call is in both `overdue` and `calls`, so it shows twice and counts as Overdue 1 + Calls 1. | Show each item once, or label the double listing as intended. Test: 1 overdue call gives 1 distinct desk row. |
| OAK-025 | Low | REPRODUCED | `scripts/restore.js` shows only the newest 20 of 500 kept backups. | Choose the note first, then its backups. Test: the oldest backup of a quiet note is reachable. |
| OAK-026 | Low | REPRODUCED (repo drill) | Kills during saving leave `.oak-*.tmp` files (20 here) in the vault's Logs folder. They are cleared only by a later save in that folder after 10 minutes; view-only PCs never clear them; OneDrive syncs them. | Clear old temp files of ours on startup. Test: an old temp file is removed at start and notes are untouched. |
| OAK-027 | Medium | PROPOSED (static) | `public/app.js`: the clicked button is disabled, then focus is restored by the old `aria-label`. The label changes, or the row leaves My Desk, so keyboard focus drops to the page after every tick. | Focus the next task button, or `#content` if none is left. Browser test: Tab+Space through 3 items without starting from the top again. |
| OAK-028 | Low | REPRODUCED (calc) | The `:focus-visible` outline `#c87f45` has contrast 2.86:1 on `--bg` and 2.59:1 on `--sunken` (WCAG 1.4.11 needs 3:1). | Use `--brand` or a darker copper. Test: contrast check on the CSS variables. |
| OAK-029 | Low | REPRODUCED | `scripts/open.js`: if the dashboard does not answer in about 15 s, the icon opens the URL without the key. A browser with no cookie gets 401 "Open the dashboard from its desktop icon", which the user just did. | Show "Starting… try again shortly" instead. Test: `openDashboard` with nothing listening never opens the locked page. |
| OAK-030 | Low | REPRODUCED (isolated); real-world unverified | The quiet-window check in `writeback.apply` uses `Date.now() - mtime`. A note with a future mtime (the other PC's clock ahead; OneDrive may keep the remote mtime) gets `busy` for the whole skew: +5 min → busy. | Clamp future mtimes, or use `max(mtime, ctime)` limited to now. Test: mtime +5 min saves (or refuses) within 15 s. Check against real OneDrive first. |

**Evidence** (repo modules loaded from the snapshot; scripts in `/workspace/oak-and-stone-review-repro`): `r1_writer.js`, `r2_email_header.js`, `r3_desk_calls.js`, `r4_ext_retention_restore.js`, `r5_icon_contrast.js`, `r8_prior_ids.js`, `r9_gpt_015_019.js`, `r10_quiet_email_forms.js`, `supervisor_hang.sh`. The outputs are quoted in the tables above.

**Pass log**
1. Re-ran the tests and drills, and re-checked every existing ID → OAK-022…026 and 029 confirmed. OAK-023 widened (4 more forms).
2. Writer timing and edge cases (quiet window, email forms), UI and docs → **OAK-030** new.
3. Ops, config, sample, docs, routes; reader/writer differential fuzz on seeds 20261212 / 31337 / 4242 (357 + 430 + 432 saves, 0 wrong lines) → no new findings.
4. Hostile re-run (`fuzz.js` seed 99, attack, XSS probes, `compareVersions` 6/6, prototype-safe front matter) → no new findings.
Two consecutive clean passes (3, 4). Re-open when app code changes. Top priorities: OAK-011/021 (wrong line saved), OAK-003/017/018 (restore), OAK-004.

## Claude (Sonnet 5.5) fixes — 2026-12-13 UTC | on source `8c15dee`
Each item below had a failing test first (`app/test/ledger.test.js`). macOS, Node 22.22.3, synthetic data only. Not tested on Windows or real OneDrive. **Needs independent verification.**

| ID | Status | What changed |
|---|---|---|
| OAK-001 | FIXED (a5c40ce) | Conflict copies matched without regard to capitals and under their real names; `.MD` notes can be saved. |
| OAK-002 | FIXED (a5c40ce) | The reader skips any linked folder inside the vault and warns. The vault folder itself may still be a link. Windows junction and OneDrive placeholder behaviour needs a real check. |
| OAK-003 | FIXED (a5c40ce) | The backup being restored is never pruned. |
| OAK-004 | FIXED (a5c40ce) | New result `uncertain` when the note may have been replaced; logged; no "Nothing was changed". |
| OAK-011 | FIXED (a5c40ce) | Identical to-dos: already done at that line returns `already`; a moved line with a twin is refused. |
| OAK-017 | FIXED (a5c40ce) | Damaged backup-index records are skipped. |
| OAK-018 | FIXED (a5c40ce) | Restore refuses on a conflict copy and if the note changes while restoring. A very small window before the rename remains. |
| OAK-020 | FIXED (a5c40ce) | Code fences close only on a matching mark of at least the same length. |
| OAK-021 | FIXED (a5c40ce) | Only to-dos the dashboard would show under Action Items can be changed. |

Evidence: `npm test` 139/139 three times; `chaos.js` 19/19; `attack.js` vault unchanged; `r3.js` 600 saves, 0 bad; `fuzz.js` seed 606, 0 problems, 0 damaged; `rehearse.js`, `states.js`, `redos.js`, `leak.js` as before. Mutation and browser drills not re-run.

Still open: OAK-005 to 010, 012 to 016, 019, 022 to 030.
