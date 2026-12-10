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
- Claude subscriptions may not power an embedded chat (Anthropic Agent SDK terms), so the built-in
  chat needs an API key (paid, off until approved). The free path hands the question to the Claude app.
- From the Green Automations source we reuse patterns (loopback, host check, path containment,
  job question flow). Its agent runner, autopilot, leads, Netlify and research code are excluded.

## Modules (`app/`)
`lib/` dates, frontmatter, notes, vault, model, writeback, config, server, claude/*
`web/` HTML pages · `public/` script and styles · `scripts/` install, supervisor, restore
`sample/` synthetic vault generator · `test/` node:test

## Stages
A investigate · B reading layer and read-only pages · C saves, refresh, Ask Claude, voice ·
D recovery and install · E performance and polish · F review and documents.
