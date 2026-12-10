# Implementation plan (2026-12-10)

Inputs: Quality-First Engineering Directive, customer brief, System Guide v2, Technical Review
(Dec 7), three screenshots, Green Automations dashboard source. The directive supersedes the
15-hour plan in `Final Report/`. The customer's own dashboard source is not available, so this
is a new build from their documented behaviour.

## Decisions
- Node 20+, **zero npm dependencies**. Server-rendered HTML plus a small script for refresh and saves.
- Port 3210, so it can run beside the customer's current dashboard (3000) during acceptance.
- Listens on 127.0.0.1 only; the host is not configurable.
- Saves are **off by default** (`allowSaves: false`) until the two-computer test passes.
- Only two writes: task done/not done, and the existing email status transitions.
- **No built-in chat or voice** (dropped by Green Automations, 2026-12-10). Third-party apps may
  not run on a person's Claude subscription, so a chat would have needed a paid API key. Each job
  has an "Ask in Claude" button that copies the question for the person's own Claude app.
- No meeting recorder.
- From the Green Automations source we reuse patterns only (loopback, host check, path
  containment). Its agent runner, autopilot, leads, Netlify and research code are excluded.

## Stages
A investigate · B reading layer and pages · C saves, refresh · D recovery and install ·
E performance and polish · F review and documents.
