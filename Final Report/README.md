# Oak & Stone — V1 build plan

**December 10, 2026 | 15 total engineering hours maximum | Desktop-first local reliability upgrade**

This plan supersedes earlier cloud-first, database-replacement and recorder proposals in the historical Research Ledger for V1. Research evidence is retained. The customer's December 7 System Guide and screenshots are the functional baseline; original application source is still required. No production release or deployment has been approved.

## Scope

- Preserve each employee's existing Claude account, OneDrive-synchronized Markdown vault and Obsidian workflow. OneDrive synchronizes the files, not Claude's private chat histories.
- One cross-platform Node.js dashboard codebase, independently installed on each customer's PC, supporting Windows/macOS as applicable. Bind to loopback only, launch at user login, restart after a crash, use local configuration and a desktop shortcut. No always-on server required for desktop use. OneDrive may need user login; never equate process health with sync health.
- Keep My Desk (tasks, calls, email review, dates, recent notes), Calendar, Meetings/All logs, note detail, job pages (Overview, Actions, Meetings, Calendar, Files), person/job filters and existing visual identity. Improve desktop usability. Settings/status should be minimal. Keep existing write scope: tick/untick actions and calls, and allowed email-status transitions; email handoff remains human-controlled and manual sent status is not provider verification. Do not expand writes without approval.
- Keep convenient access to existing Claude workflow. Embedded API chatbot, dictation/talkback and remote phone access are not committed in this desktop baseline; confirm any remaining phone requirement for the other employee and scope separately if necessary. No meeting recorder, long-form audio capture, transcription pipeline, new database, paid hosting or new AI API subscription in the committed baseline.

## Safety and reliability

Read current file before modification, validate path stays inside the approved vault (including symlinks), validate expected content/version, serialize local writes and use safe replacement with backup where feasible; detect and surface conflicts or stale records; never silently choose a winning OneDrive conflicted copy. Per-machine guards cannot guarantee cross-device concurrency or atomic OneDrive synchronization. If conflict-safe editing cannot be established within the budget, restrict dashboard writes/read-only for affected workflows and require owner approval before release. Never report cloud sync as confirmed without reliable evidence. Keep original company files read-only, and do not change Claude's existing rulebook or vault structure without approval. Store no real records, secrets or local customer configuration in GitHub. Escape untrusted Markdown, validate inputs, protect local write endpoints against cross-origin requests, and do not expose network ports. Versioned backups outside the live vault; test restoration to an isolated sample before use. Log errors without exposing sensitive note contents. Rollback to known-good version.

## 15-hour timebox (combined engineering allocation)

| Work | Hours |
|---|---:|
| Source inspection, synthetic baseline, dependency/path review | 2 |
| Essential UI/functionality fixes | 3 |
| File handling, conflict detection and local security | 3 |
| Windows/macOS installation, login startup and recovery | 2 |
| Backup and recovery procedure | 1 |
| Regression, failure, cross-device and customer acceptance tests | 4 |
| Total | 15 |

Stop and escalate if the source is unusable or a critical safety gate cannot be satisfied. No unapproved scope expansion. Prefer existing components over rewrite. Zack's existing assignment is UI; other detailed assignments pending owner coordination.

## Release gates

- Essential pages and existing read/write workflows work on sample vault; malformed/missing notes handled without crash.
- Local-only access, safe path handling, input validation, no untrusted script execution or unauthorized cross-origin writes.
- Two devices + Claude edits, stale reads, concurrent same-note edits, sync interruptions and conflict copies tested; no silent overwrite, false synchronization claim or hidden loss. Unproven mutation paths disabled.
- Both actual supported operating systems: install, login, restart, process kill, reopen; demonstrate recovery without requiring terminal interaction.
- Backup and isolated restore verified; rollback documented; independent review and customer acceptance; no unresolved critical/high security or data-integrity blockers.

## First action — blocked pending source

Obtain sanitized original dashboard source (server.js, package.json and lockfile, UI assets/views, scripts and docs, config example, synthetic sample vault). Exclude node_modules, real vault, backups, logs with customer data, tokens/passwords and real configuration. Inspect before modifying. Do not create a speculative replacement app or touch customer data. Development/actual testing has not begun.

See [Research Ledger](Research%20Ledger.md) for historical investigation and limitations.
