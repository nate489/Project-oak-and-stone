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
