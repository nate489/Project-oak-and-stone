# Oak & Stone — Engineering Research Ledger

*Green Automations | 72-hour pre-development sprint | December 8–11, 2026*

## Governing rules

Research only. No production implementation, repository modifications outside the authorized research files, migration, customer-system access, spending or deployment without explicit authorization. Keep this document restricted to non-sensitive engineering findings: no client records, source code, credentials, recordings, proprietary excerpts or personal data. Never change sharing settings.

Priority: customer safety, data integrity and reliability; then delivery speed, simplicity, maintainability, usability and cost. Follow the GA Quality Control Protocol; use NIST SSDF and OWASP ASVS as reference frameworks, not certification claims. Preserve unresolved risks and distinguish verified evidence from proposals.

## Research acceptance pipeline

Investigate → verify primary evidence → challenge assumptions and alternatives → test with synthetic data when feasible → review business risk → record provisional decision and required final approval. No test is marked executed without evidence.

## Sprint deliverables

Day 1: requirements, architecture alternatives, data and threat models, integration feasibility, recording, UX and costs. Day 2: targeted experiments, failure modes, contracts and test matrix. Day 3: reconcile findings, sequence work, prepare release gates, operational handoff and final GO/NO-GO for implementation.

## Initial status and blockers

Source code and complete customer requirements are pending. Root cause of the reported PC failure is unverified. Hosting, database, migration, provider choices, and business targets remain proposals. No production readiness claim can be made during pre-development research.

## Research record format

ID | timestamp | lane | requirement ID | finding/status (verified, provisional, blocked, rejected) | evidence/source/version | alternatives | failure mode and impact | acceptance criteria/test ID | owner role | dependency | next action. Append only meaningful new work; cross-reference prior records and supersede rather than erase decisions. Never duplicate completed investigations.

## Run log

Initialized December 8, 2026. Original working-ledger charter transferred from Google Drive to GitHub; no completed research sessions were present at transfer. GitHub is the sole ongoing research workspace. Every meaningful research result, including negative findings, evidence, test details and decisions, belongs in this ledger. The final concise engineering handoff will be in README.md in this same folder.

### OS-R-0001 — Manual test run / critical-path reliability (2026-12-08, Central)
Status: pre-build research only; no production implementation. Checked private repository metadata and existing ledger before investigation. Main branch contains no application source code; customer code, complete requirements and incident logs remain blocked. Three distinct investigations below. Evidence checked 2026-12-08; customer report is the Dec 7 technical review, sections 9, 11 and 14, not inspected running code.

#### OS-R-0001-A — Availability independent of interactive login
Requirement OS-REQ-AVAIL-01; status: verified mechanism, provisional architecture; severity high, likelihood unknown, detection currently limited. Microsoft distinguishes boot-start services from logon-triggered tasks. The review reports a dashboard bound to the interactive Windows session; this is a credible failure mode, not the diagnosed cause of the reported incident.
Sources: https://learn.microsoft.com/en-us/windows/win32/services/automatically-starting-services ; https://learn.microsoft.com/en-us/windows/win32/taskschd/trigger-types .
Recommendation: if self-hosting is required, compare a least-privileged auto-start service with managed hosting; require readiness checks, independent monitoring, restart/backoff and backup recovery. A service alone does not fix user-session-dependent file synchronization. Reject auto-login as the primary availability strategy. Alternative: managed host with secure access, budget and internet dependency assessed. Owner role: backend/infrastructure. Dependencies: customer hosting/privacy preference, equipment and incident evidence. OS-T-AVAIL-01 (proposed): cold reboot with no login; verify authenticated dashboard and database health from a second authorized device, no duplicate service, recovery within approved target. OS-T-AVAIL-02: interrupt network and database separately, validate truthful health and recovery. Next: request sanitized symptom, timestamps, service logs and sync status via owner; never access live device unapproved.

#### OS-R-0001-B — Prevent lost updates and audit inconsistency
Requirement OS-REQ-DATA-01; status: mechanism verified in docs and limited synthetic SQLite test, production choice provisional; severity high, likelihood unknown, detection poor in uncontrolled multi-writer design.
PostgreSQL transaction isolation docs describe rechecking update predicates after conflicting writes: https://www.postgresql.org/docs/18/transaction-iso.html . Proposed API contract: authenticated actor, stable task ID, expected version and validated requested state; atomic conditional update and audit insert in one transaction. Zero updated rows is a conflict (after authorization/existence checks), not a success. Do not retry stale user intent silently. For retries of accepted requests, design separate durable idempotency keys; transactions alone do not solve external side effects. Alternative for single-host modest load: SQLite behind one controlled API, not a shared sync folder; compare backup, write load and hosting needs. Reject unrestricted direct AI/file writes.
Executed OS-T-DATA-SYN-01 (Python sqlite3, SQLite 3.46.1, temporary synthetic database, two independent connections, no customer data): create tasks(id,state,version), audit(task_id,version UNIQUE pair); both connections read version 0; first conditional UPDATE WHERE id=1 AND version=0 changes state to done, increments version, inserts audit and commits; second conditional UPDATE using stale version changes 0 rows. Force duplicate audit constraint violation after another task update inside transaction; verify rollback leaves task done/version 1 and exactly one audit record. Actual output: PASS: stale update rejected; forced audit constraint failure rolled back task change; one audit record; SQLite 3.46.1. This sequential stale-read test verifies the design invariant only; it does not establish simultaneous concurrency, PostgreSQL behavior in our implementation, security or performance. OS-T-DATA-02 (proposed): actual chosen DB, synchronized competing requests, crash boundaries, duplicate idempotency keys, unauthorized cross-job access, audit rollback, retry and restore. Owner role: backend. Dependencies: source/data schema, chosen database and approval.

#### OS-R-0001-C — Calendar reconciliation instead of independent copies
Requirement OS-REQ-CAL-01; status: provider capability verified; workflow and authority provisional; severity high for missed deadlines, likelihood unknown, detectability low without reconciliation.
Google Calendar incremental synchronization uses page tokens and a final sync token; expired/invalid tokens produce HTTP 410 requiring a new full synchronization. Sources: https://developers.google.com/workspace/calendar/api/guides/sync ; https://developers.google.com/workspace/calendar/api/guides/errors . Proposed simplest option: Google Calendar is authority for externally edited events, backend stores linked projection and pending commands; business-only tasks remain authoritative locally. Explicitly confirm customer preferences before adoption. Persist provider calendar/event IDs, version/etag where supported, pending/synced/error state; advance token only after all pages are applied durably, process deletions, rebuild only calendar projection on invalid token, never wipe internal jobs/tasks or unsent commands. Alternative: app-authoritative events with restricted external editing; reject uncontrolled two-way overwrite. OS-T-CAL-01 (proposed): repeated pages, changed/deleted event, expired token, partial page failure and network outage; no duplicate events, no false synced state, pending changes survive and recover. Owner role: integration/backend. Dependencies: approved calendar authority, OAuth access/scopes and real provider sandbox. No live API testing performed.

#### Carry-forward / QC
Readiness: requirements and incident diagnosis blocked by customer evidence; architecture/data/integration provisional with verified mechanisms; security, AI, recorder, UI, migration, operations/costs and full test matrix pending dedicated investigation. Prioritize next: least-privilege permission boundary and AI approvals; then recorder durability and deployment options. Trace requirements to acceptance tests above. No production release claim, no code changes, no customer-system access; synthetic test only. Independent human review pending. Manual invocation tests the actual saved research instructions and GitHub connector in this chat; it does not prove scheduled-worker execution.
