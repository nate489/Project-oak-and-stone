'use strict';
// Regression tests for the "final release sprint" list in "Changes and Updates.md".
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');
const { spawn, spawnSync, execFileSync } = require('child_process');
const { createWriter } = require('../lib/writeback');
const { createVault } = require('../lib/vault');
const { parseNote } = require('../lib/notes');
const { createApp } = require('../lib/server');
const { loadConfig } = require('../lib/config');
const model = require('../lib/model');
const { openDashboard } = require('../scripts/open');
const { install, finish, paths } = require('../scripts/install');
const { makeSampleVault } = require('../sample/make-sample-vault');

const APP = path.join(__dirname, '..');
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'oak-sprint-'));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const LOG = 'Jobs/Active/Elm/Logs/a.md';
function setup(text = '## Action Items\n- [ ] Call Bob\n', opts = {}, rel = LOG) {
  const base = tmp(); const root = path.join(base, 'vault'); const dataDir = path.join(base, 'data');
  const file = path.join(root, rel);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, text);
  const writer = createWriter({ root, dataDir, allowSaves: true, quietMs: 0, ...opts });
  return { base, root, dataDir, file, writer, rel, read: () => fs.readFileSync(file, 'utf8') };
}
const tick = (s, line = 2, raw = '- [ ] Call Bob', done = true) => s.writer.setTask({ rel: s.rel, line, raw, done });

test('OAK-031: a rename that commits and then reports "busy" is never called "not saved"', async () => {
  let calls = 0;
  const s = setup(undefined, { rename: async (a, b) => { calls++; await fs.promises.rename(a, b); throw Object.assign(new Error('x'), { code: 'EPERM' }); } });
  const out = await tick(s);
  assert.strictEqual(out.status, 'uncertain');
  assert.strictEqual(calls, 1, 'no blind retry');
});

test('OAK-032: a save waits its turn while a restore on this computer holds the lock, and the lock is cleared', async () => {
  const s = setup();
  fs.mkdirSync(s.dataDir, { recursive: true });
  fs.writeFileSync(path.join(s.dataDir, 'save.lock'), 'x');
  assert.strictEqual((await tick(s)).status, 'busy');
  const old = new Date(Date.now() - 120000);
  fs.utimesSync(path.join(s.dataDir, 'save.lock'), old, old);
  assert.strictEqual((await tick(s)).status, 'saved', 'a lock left by a crash does not block for ever');
  assert.ok(!fs.existsSync(path.join(s.dataDir, 'save.lock')));
  const id = s.writer.listBackups()[0].id;
  fs.writeFileSync(path.join(s.dataDir, 'save.lock'), 'x');
  assert.throws(() => s.writer.restore(id), /being saved/);
});

test('OAK-033: identical to-dos are not ticked from the dashboard, and the save says which line it used', async () => {
  const text = '## Action Items\n- [ ] Call Bob\n- [ ] Call Bob\n';
  const s = setup(text);
  const out = await tick(s);
  assert.strictEqual(out.status, 'stale');
  assert.match(out.message, /identical/);
  assert.strictEqual(s.read(), text);
  assert.ok(parseNote(text).items.every((i) => i.twin));
  const moved = setup('## Action Items\nintro\n\n- [ ] Call Bob\n');
  assert.strictEqual((await tick(moved)).line, 4);
});

test('OAK-030: a note stamped in the future by another computer can still be saved', async () => {
  const s = setup(undefined, { quietMs: 200 });
  const later = new Date(Date.now() + 300000);
  fs.utimesSync(s.file, later, later);
  assert.strictEqual((await tick(s)).status, 'busy', 'just changed');
  await sleep(350);
  assert.strictEqual((await tick(s)).status, 'saved');
});

test('OAK-012: the backup list and change log stay bounded and keep every retained backup', async () => {
  const s = setup();
  fs.mkdirSync(s.dataDir, { recursive: true });
  fs.writeFileSync(path.join(s.dataDir, 'backup-index.jsonl'), Array.from({ length: 1100 }, (_, i) => JSON.stringify({ id: `2001-01-01T00-00-00-000Z_${String(i).padStart(6, '0')}`, rel: LOG })).join('\n') + '\n');
  fs.writeFileSync(path.join(s.dataDir, 'changes.log'), 'x'.repeat(1100000));
  assert.strictEqual((await tick(s)).status, 'saved');
  assert.strictEqual(fs.readFileSync(path.join(s.dataDir, 'backup-index.jsonl'), 'utf8').trim().split('\n').length, 1);
  assert.ok(fs.statSync(path.join(s.dataDir, 'changes.log')).size < 1000);
  assert.ok(fs.existsSync(path.join(s.dataDir, 'changes.log.1')));
  assert.strictEqual(s.writer.listBackups().length, 1);
});

test('OAK-015: an old "changed back" warning expires, and damaged entries are ignored', async () => {
  const s = setup();
  fs.mkdirSync(s.dataDir, { recursive: true });
  const entry = (at) => ({ at, rel: LOG, key: 'k', before: '- [ ] Call Bob', after: '- [x] Call Bob' });
  fs.writeFileSync(path.join(s.dataDir, 'recent-saves.json'), JSON.stringify([entry(Date.now() - 10 * 86400000), entry('soon'), entry(Date.now())]));
  assert.strictEqual((await s.writer.reverted()).length, 1);
});

test('OAK-016: a different warning with the same count changes the page version', async () => {
  const s = setup();
  const b = path.join(path.dirname(s.file), 'b.md');
  fs.writeFileSync(b, '## Action Items\n- [ ] Call Bob\n');
  const app = createApp({ ...loadConfig(path.join(s.base, 'none.json')), vaultPath: s.root, dataDir: s.dataDir, backupDataDir: s.dataDir, allowSaves: true, quietSeconds: 0, requireKey: false, problems: [] });
  const state = (rel) => fs.writeFileSync(path.join(s.dataDir, 'recent-saves.json'), JSON.stringify([{ at: Date.now(), rel, key: 'k', before: '- [ ] Call Bob', after: '- [x] Call Bob' }]));
  fs.mkdirSync(s.dataDir, { recursive: true });
  state(LOG); const one = (await app.snapshot(true)).version;
  state('Jobs/Active/Elm/Logs/b.md'); const two = (await app.snapshot(true)).version;
  await app.close();
  assert.notStrictEqual(one, two);
});

test('OAK-026: old temporary files of ours are cleared at start only where saving is on', async () => {
  const s = setup();
  const dir = path.dirname(s.file);
  const old = path.join(dir, '.oak-0123456789ab.tmp'); const fresh = path.join(dir, '.oak-ba9876543210.tmp'); const other = path.join(dir, '.other.tmp');
  const past = new Date(Date.now() - 2 * 3600000);
  for (const f of [old, fresh, other]) fs.writeFileSync(f, 'x');
  fs.utimesSync(old, past, past); fs.utimesSync(other, past, past);
  await createWriter({ root: s.root, dataDir: s.dataDir, allowSaves: false }).clearStale();
  assert.ok(fs.existsSync(old), 'a view-only computer touches nothing');
  await s.writer.clearStale();
  assert.deepStrictEqual([old, fresh, other].map((f) => fs.existsSync(f)), [false, true, true]);
});

test('OAK-023: an email whose status cannot be changed shows no save button and says why', async () => {
  const forms = ['--- \nstatus: pending\n---\n', '---\nstatus: [pending]\n---\n', '---\nstatus: >\n  pending\n---\n', '---\nstatus:\n- pending\n---\n', '---\nstatus: pending\nstatus: pending\n---\n'];
  for (const head of forms) assert.strictEqual(parseNote(`${head}## Draft\nhi\n`).statusEditable, false, JSON.stringify(head));
  assert.strictEqual(parseNote('---\nstatus: "pending" # ok\n---\n').statusEditable, true);
  const root = path.join(tmp(), 'v');
  fs.mkdirSync(path.join(root, 'Jobs/Active/Elm/Outreach'), { recursive: true });
  fs.writeFileSync(path.join(root, 'Jobs/Active/Elm/Outreach/e.md'), '---\nstatus: [pending]\nsubject: Hi\n---\n## Draft\nhello\n');
  const app = createApp({ ...loadConfig(path.join(root, 'none.json')), vaultPath: root, dataDir: tmp(), backupDataDir: tmp(), allowSaves: true, requireKey: false, problems: [] });
  await new Promise((r) => app.server.listen(0, '127.0.0.1', r));
  const html = await (await fetch(`http://127.0.0.1:${app.server.address().port}/emails`)).text();
  await app.close();
  assert.ok(!html.includes('data-to="sent"'));
  assert.match(html, /cannot change/);
});

test('OAK-024: an overdue call is listed once', () => {
  const snap = { jobs: [{ name: 'Elm', stage: 'active' }], events: [], emails: [], logs: [{ job: 'Elm', stage: 'active', rel: LOG, date: '2026-12-01', time: '', title: 't', author: '', items: parseNote('## Action Items\n- [ ] a [kind:: call] [due:: 2026-12-01]\n- [ ] b [kind:: call] [due:: 2026-12-30]\n').items }] };
  const d = model.buildDesk(snap, { nameAliases: {} }, { person: '', category: '', job: '' }, '2026-12-13');
  assert.strictEqual(d.overdue.length, 1);
  assert.strictEqual(d.calls.length, 1);
});

test('OAK-019: on a redirected Windows profile the installer and Restore use the same folder', () => {
  const before = process.env.LOCALAPPDATA;
  process.env.LOCALAPPDATA = path.join(tmp(), 'Redirected');
  try {
    assert.strictEqual(paths(os.homedir(), 'win32').data, path.join(process.env.LOCALAPPDATA, 'OakStoneDashboard'));
    const other = tmp();
    assert.strictEqual(paths(other, 'win32').data, path.join(other, 'AppData', 'Local', 'OakStoneDashboard'));
  } finally { if (before === undefined) delete process.env.LOCALAPPDATA; else process.env.LOCALAPPDATA = before; }
});

test('OAK-029: if nothing answers, the icon shows a "still starting" page, never the locked address', async () => {
  const dir = tmp(); const config = path.join(dir, 'config.json');
  const free = http.createServer(); await new Promise((r) => free.listen(0, '127.0.0.1', r)); const port = free.address().port; await new Promise((r) => free.close(r));
  fs.writeFileSync(config, JSON.stringify({ vaultPath: dir, port }));
  const seen = [];
  await openDashboard({ configFile: config, browse: (u) => seen.push(u), kick: () => true, tries: 1 });
  assert.ok(!seen[0].startsWith('http'), seen[0]);
  assert.match(fs.readFileSync(seen[0], 'utf8'), /still starting/i);
});

test('OAK-025: Restore lets you pick a note first, then any of its backups', async () => {
  const s = setup();
  await tick(s);
  const quiet = s.read();
  const other = 'Jobs/Active/Elm/Logs/b.md';
  fs.writeFileSync(path.join(s.root, other), '## Action Items\n- [ ] Call Bob\n');
  for (let i = 0; i < 25; i++) await s.writer.setTask({ rel: other, line: 2, raw: `- [${i % 2 ? 'x' : ' '}] Call Bob`, done: !(i % 2) });
  const config = path.join(s.dataDir, 'config.json');
  fs.writeFileSync(config, JSON.stringify({ vaultPath: s.root }));
  // Note 2 is the quiet one (older); its only backup is number 1.
  const run = spawnSync(process.execPath, [path.join(APP, 'scripts', 'restore.js')], { env: { ...process.env, OAKSTONE_CONFIG: config }, input: '2\n1\n', encoding: 'utf8', timeout: 20000 });
  assert.match(run.stdout, /Restored Jobs\/Active\/Elm\/Logs\/a\.md/, run.stdout + run.stderr);
  assert.notStrictEqual(s.read(), quiet);
});

test('OAK-022: the documented drill command works with a dot', () => {
  const run = spawnSync(process.execPath, ['tools/qc/attack.js', '.'], { cwd: APP, encoding: 'utf8', timeout: 60000 });
  assert.strictEqual(run.status, 0, run.stderr);
});

test('OAK-005: an update that does not start puts the previous version back and checks it', async () => {
  const home = tmp(); const vault = makeSampleVault(path.join(tmp(), 'v'));
  const pack = (v) => { const d = path.join(tmp(), 'app'); for (const f of ['server.js', 'lib', 'web', 'public', 'scripts', 'installers', 'package.json']) fs.cpSync(path.join(APP, f), path.join(d, f), { recursive: true }); const j = JSON.parse(fs.readFileSync(path.join(d, 'package.json'))); j.version = v; fs.writeFileSync(path.join(d, 'package.json'), JSON.stringify(j)); return d; };
  const o = { home, platform: 'darwin', activate: false };
  install({ ...o, source: pack('1.0.0'), vaultPath: vault, employee: 'Amos' });
  const done = install({ ...o, source: pack('1.0.1') });
  const root = paths(home, 'darwin').root;
  const checked = [];
  await assert.rejects(finish(done, { check: async (port, v) => { checked.push(v); return v === '1.0.0'; }, open: async () => {}, say: () => {} }), /1\.0\.0 is running again/);
  assert.deepStrictEqual(checked, ['1.0.1', '1.0.0']);
  assert.strictEqual(fs.readFileSync(path.join(root, 'current.txt'), 'utf8'), '1.0.0');
  assert.ok(!fs.existsSync(path.join(root, 'previous.txt')), 'Roll back must not return to the broken version');
});

test('OAK-010: a frozen dashboard is replaced by the watchdog', { skip: process.platform === 'win32' && 'needs SIGSTOP' }, async () => {
  const dir = tmp(); const config = path.join(dir, 'config.json');
  const spare = http.createServer(); await new Promise((r) => spare.listen(0, '127.0.0.1', r)); const port = spare.address().port; await new Promise((r) => spare.close(r));
  fs.writeFileSync(config, JSON.stringify({ vaultPath: makeSampleVault(path.join(dir, 'v')), port }));
  const keeper = spawn(process.execPath, [path.join(APP, 'scripts', 'supervisor.js'), config], { env: { ...process.env, OAK_PING_MS: '300' }, stdio: 'ignore' });
  const pid = () => { try { return Number(fs.readFileSync(path.join(dir, 'server.pid'), 'utf8')); } catch { return 0; } };
  const up = async () => { for (let i = 0; i < 60; i++) { try { if ((await fetch(`http://127.0.0.1:${port}/api/health`, { signal: AbortSignal.timeout(300) })).ok) return true; } catch { /* not yet */ } await sleep(150); } return false; };
  try {
    assert.ok(await up());
    const frozen = pid();
    process.kill(frozen, 'SIGSTOP');
    for (let i = 0; i < 60 && pid() === frozen; i++) await sleep(150);
    assert.notStrictEqual(pid(), frozen);
    assert.ok(await up());
  } finally {
    // Never signal process 0: that is this whole test run.
    const last = pid(); keeper.kill('SIGTERM'); await sleep(500);
    if (last > 0) try { process.kill(last, 'SIGKILL'); } catch { /* gone */ }
  }
});

// --- the page script -----------------------------------------------------------------------
function page({ post, refreshOk = true, same = false, onUndo = () => {}, buttons = null } = {}) {
  const handlers = {};
  const toast = { hidden: true, className: '', text: '', buttons: [], replaceChildren(n) { this.text = n.text; this.buttons = []; }, append(b) { this.buttons.push(b); } };
  const clicked = { disabled: false, dataset: { rel: 'r', line: '2', raw: '- [ ] a', done: '0' }, matches: (s) => s === '[data-task]', getAttribute: () => null };
  let swaps = 0;
  const current = { isEqualNode: () => same, replaceWith: () => { swaps++; } };
  const document = {
    hidden: false, activeElement: null, body: null,
    querySelector: (s) => (s.startsWith('meta') ? { content: 'x' } : current),
    querySelectorAll: (s) => (buttons && s === '#content button' ? [clicked] : buttons && s.includes(':not(:disabled)') ? buttons : []),
    getElementById: () => toast, createTextNode: (text) => ({ text }), createElement: () => ({ addEventListener(type, fn) { onUndo(fn); } }),
    addEventListener: (type, fn) => { handlers[type] = fn; }, adoptNode: (n) => n,
  };
  const bodies = [];
  require('vm').runInNewContext(fs.readFileSync(path.join(APP, 'public', 'app.js'), 'utf8'), {
    document, location: { href: 'http://x/' }, navigator: {}, window: {}, scrollX: 0, scrollY: 0, scrollTo() {},
    DOMParser: class { parseFromString() { return { querySelector: () => ({ content: 'y' }) }; } },
    fetch: async (url, o) => {
      if (o && o.method === 'POST') { bodies.push(JSON.parse(o.body)); return post(); }
      if (!refreshOk) throw new Error('down');
      return { status: 200, ok: true, text: async () => '' };
    },
    setTimeout: () => 0, clearTimeout() {}, URLSearchParams, confirm: () => true,
  });
  return { toast, clicked, bodies, swaps: () => swaps, press: () => handlers.click({ target: { closest: () => clicked } }) };
}
const answer = (out) => () => ({ status: 200, json: async () => out });

test('OAK-031: losing the connection during a save is reported as unknown, not "not saved"', async () => {
  const p = page({ post: () => { throw new Error('network'); } });
  await p.press();
  assert.doesNotMatch(p.toast.text, /^Not saved/);
  assert.match(p.toast.text, /could not confirm/i);
});

test('OAK-009: if the page cannot refresh after a save, the button works again and you are told', async () => {
  const p = page({ post: answer({ ok: false, status: 'stale', message: 'Not saved: changed.' }), refreshOk: false });
  await p.press();
  assert.strictEqual(p.clicked.disabled, false);
  assert.match(p.toast.text, /reload/i);
});

test('OAK-033: Undo uses the line the server actually saved', async () => {
  const listeners = [];
  const p = page({ post: answer({ ok: true, status: 'saved', message: 'ok', raw: '- [x] a', line: 7 }), onUndo: (fn) => listeners.push(fn) });
  await p.press();
  await listeners[0]();
  await sleep(10);
  assert.strictEqual(p.bodies[1].line, 7);
});

test('OAK-034: a refresh leaves unchanged parts of the page alone', async () => {
  const p = page({ post: answer({ ok: true, status: 'already', message: 'Already saved.' }), same: true });
  await p.press();
  assert.strictEqual(p.swaps(), 0);
});

test('OAK-027: after a save removes the row, keyboard focus moves to the next button', async () => {
  let focused = false;
  const p = page({ post: answer({ ok: true, status: 'already', message: 'Already saved.' }), buttons: [{ focus: () => { focused = true; } }] });
  await p.press();
  assert.ok(focused);
});
