# Oak & Stone dashboard (release candidate 1.0.0-rc.2)

A local web page that shows the company's Obsidian vault: tasks, calendar, meeting notes, jobs
and emails waiting for review. One copy runs on each person's computer. **Not approved for
customer use yet** — see [docs/RELEASE.md](docs/RELEASE.md).

- A **Feedback** button on every page opens an email to Green Automations; the person sends it.
  Changes go back to them as a signed update (docs/INSTALL.md).
- No cloud hosting, no database, no accounts, no paid services, no recorder, no built-in chat.
- Reads the vault on the computer. Can tick a task and change an email's status, nothing else.
  Saving is **off** until someone turns it on.

## Try it with made-up data (developers)

```bash
npm run sample -- /tmp/oak-sample
```

Copy `config.example.json` somewhere, set `vaultPath` to `/tmp/oak-sample`, then:

```bash
node server.js /path/to/config.json
```

Open http://127.0.0.1:3210. Tests: `npm test`. Speed check: `npm run bench`.

## Dependencies

Node.js 20 or newer (tested on 22.22.3). No npm packages, so there is no lock file to audit and
nothing is downloaded at install time. The Windows x64 setup package bundles a private Node.js 22 LTS runtime; macOS/source installs still require Node.js.

## Documents
| | |
|---|---|
| [Install, update, recover](docs/INSTALL.md) | for whoever sets up a computer |
| [Architecture and data safety](docs/ARCHITECTURE.md) | how it works, what protects the notes |
| [Threat model](docs/THREAT_MODEL.md) | security |
| [Test results](docs/TEST_RESULTS.md) | requirement matrix, measurements |
| [Release status](docs/RELEASE.md) | limitations, risks, review and acceptance checklists |
| [Sending an update](docs/SENDING_UPDATES.md) | how to hand over a new version |
| [Reusing this for another customer](docs/REUSE.md) | what to change, what to keep |
| [Review drills](tools/qc/README.md) | the scripts used in the quality reviews |
