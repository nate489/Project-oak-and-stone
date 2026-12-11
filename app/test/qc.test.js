'use strict';
// Regression tests for defects found in the five-round quality review.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');
const net = require('net');
const { spawn, execFileSync } = require('child_process');
const { createApp, accessKey } = require('../lib/server');
const { createWriter } = require('../lib/writeback');
const { loadConfig } = require('../lib/config');
const { renderMarkdown } = require('../web/markdown');
const { install, rollback } = require('../scripts/install');
const { openDashboard } = require('../scripts/open');
const { lockPath } = require('../scripts/supervisor');
const release = require('../scripts/release');
const { makeSampleVault } = require('../sample/make-sample-vault');
const { todayIn } = require('../lib/dates');

const APP = path.join(__dirname, '..');
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'oak-'));
const listen = (s) => new Promise((r) => s.listen(0, '127.0.0.1', () => r(s.address().port)));
const freePort = async () => { const s = http.createServer(); const p = await listen(s); await new Promise((r) => s.close(r)); return p; };

async function start(overrides = {}) {
  const root = makeSampleVault(tmp(), { today: todayIn('America/Chicago') });
  const dataDir = tmp();
  const file = path.join(dataDir, 'config.json');
  fs.writeFileSync(file, JSON.stringify({ vaultPath: root, port: 0, requireKey: false, employee: 'Amos', allowSaves: true, quietSeconds: 0, ...overrides }));
  const app = createApp(loadConfig(file, { allowAnyPort: true }));
  const port = await listen(app.server);
  const request = (url, { method = 'GET', headers = {}, body } = {}) => new Promise((resolve, reject) => {
    const req = http.request({ host: '127.0.0.1', port, path: url, method, headers: { host: `127.0.0.1:${port}`, ...headers } }, (res) => {
      let text = '';
      res.setEncoding('utf8');
      res.on('data', (c) => { text += c; });
      res.on('end', () => resolve({ status: res.statusCode, text }));
    });
    req.on('error', reject);
    req.end(body);
  });
  const post = async (url, data, headers = {}) => request(url, {
    method: 'POST', body: JSON.stringify(data),
    headers: { 'content-type': 'application/json', origin: `http://127.0.0.1:${port}`, 'x-oak-token': /name="oak-token" content="([^"]+)"/.exec((await request('/')).text)[1], ...headers },
  });
  return { app, root, dataDir, port, request, post, close: () => app.close() };
}

test('odd characters in the key, cookie or token are refused, not a server error', async () => {
  const s = await start({ requireKey: true });
  try {
    const key = accessKey(s.dataDir);
    const odd = `é${key.slice(1)}`; // same length, more bytes
    assert.strictEqual((await s.request('/', { headers: { cookie: `oak_key=${odd}` } })).status, 401);
    assert.strictEqual((await s.request(`/open?key=${encodeURIComponent(odd)}`)).status, 401);
    const home = await s.request('/', { headers: { cookie: `oak_key=${key}` } });
    const token = /name="oak-token" content="([^"]+)"/.exec(home.text)[1];
    const bad = await s.request('/api/task', { method: 'POST', body: '{}', headers: { cookie: `oak_key=${key}`, origin: `http://127.0.0.1:${s.port}`, 'content-type': 'application/json', 'x-oak-token': `é${token.slice(1)}` } });
    assert.strictEqual(bad.status, 403);
  } finally { await s.close(); }
});

test('an email change with nonsense types is refused, not a server error', async () => {
  const s = await start();
  try {
    const res = await s.post('/api/email', { rel: 'x', from: { toString: 1 }, to: 'sent' });
    assert.strictEqual(res.status, 200);
    assert.strictEqual(JSON.parse(res.text).status, 'denied');
  } finally { await s.close(); }
});

test('the health check answers while the vault is still being read', async () => {
  const s = await start();
  const real = fs.promises.readdir;
  fs.promises.readdir = async (...args) => { await new Promise((r) => setTimeout(r, 700)); return real(...args); };
  try {
    const began = Date.now();
    const res = await s.request('/api/health');
    assert.strictEqual(JSON.parse(res.text).app, 'oak-stone-dashboard');
    assert.ok(Date.now() - began < 500, `took ${Date.now() - began} ms`);
  } finally {
    fs.promises.readdir = real;
    await s.app.snapshot(true);
    await s.close();
  }
});

test('the desktop icon does not give the key to a program that only claims to be the dashboard', async () => {
  const impostor = http.createServer((req, res) => res.end(JSON.stringify({ app: 'oak-stone-dashboard', proof: 'x' })));
  const port = await listen(impostor);
  const dir = tmp();
  const config = path.join(dir, 'config.json');
  fs.writeFileSync(config, JSON.stringify({ vaultPath: tmp(), port }));
  const opened = [];
  try {
    await openDashboard({ configFile: config, browse: (u) => opened.push(u), kick: () => true, launch: () => {}, tries: 1 });
    assert.deepStrictEqual(opened, [`http://127.0.0.1:${port}/`]);
  } finally { impostor.close(); }
});

test('--stop returns only after the dashboard has really stopped', { timeout: 30000, skip: process.platform === 'win32' }, async () => {
  const dir = tmp();
  const port = await freePort();
  const config = path.join(dir, 'config.json');
  fs.writeFileSync(config, JSON.stringify({ vaultPath: makeSampleVault(tmp()), port }));
  const supervisor = path.join(APP, 'scripts/supervisor.js');
  const first = spawn(process.execPath, [supervisor, config], { stdio: 'ignore' });
  let pid = 0;
  try {
    for (let i = 0; i < 100; i++) {
      if (await fetch(`http://127.0.0.1:${port}/api/health`).then(() => true, () => false)) break;
      await new Promise((r) => setTimeout(r, 100));
    }
    // A server that is slow to exit, as one in the middle of a read can be.
    pid = Number(fs.readFileSync(path.join(dir, 'server.pid'), 'utf8'));
    process.kill(pid, 'SIGSTOP');
    execFileSync(process.execPath, [supervisor, config, '--stop'], { timeout: 10000 });
    const held = await new Promise((r) => { const c = net.connect(lockPath(dir), () => { c.destroy(); r(true); }); c.on('error', () => r(false)); });
    assert.strictEqual(held, false, 'the old copy still holds the lock');
  } finally {
    first.kill('SIGKILL');
    try { if (pid) process.kill(pid, 'SIGKILL'); } catch { /* already gone */ } // a paused one would stay for ever
  }
});

test('a damaged recent-saves file does not take the pages down', async () => {
  const s = await start();
  try {
    for (const junk of ['{}', '"x"', 'null', '[null]', '[']) {
      fs.writeFileSync(path.join(s.dataDir, 'recent-saves.json'), junk);
      await s.app.snapshot(true);
      assert.strictEqual((await s.request('/')).status, 200, junk);
    }
  } finally { await s.close(); }
});

test('clearing a replaced-change notice keeps watching the other saves', async () => {
  const root = makeSampleVault(tmp());
  const dataDir = tmp();
  const writer = createWriter({ root, dataDir, allowSaves: true, quietMs: 0 });
  const dir = path.join(root, 'Jobs/Active/Maple Ridge/Logs');
  const one = 'Jobs/Active/Maple Ridge/Logs/qc-one.md';
  const two = 'Jobs/Active/Maple Ridge/Logs/qc-two.md';
  const note = (t) => `## Action Items\n- [ ] ${t}\n`;
  fs.writeFileSync(path.join(dir, 'qc-one.md'), note('one'));
  fs.writeFileSync(path.join(dir, 'qc-two.md'), note('two'));
  await writer.setTask({ rel: one, line: 2, raw: '- [ ] one', done: true });
  await writer.setTask({ rel: two, line: 2, raw: '- [ ] two', done: true });
  fs.writeFileSync(path.join(dir, 'qc-one.md'), note('one'));
  await writer.dismissReverted();
  assert.deepStrictEqual(await writer.reverted(), []);
  fs.writeFileSync(path.join(dir, 'qc-two.md'), note('two'));
  assert.deepStrictEqual((await writer.reverted()).map((r) => r.rel), [two]);
});

const installOptions = () => ({ home: tmp(), platform: 'win32', node: process.execPath, vault: makeSampleVault(tmp()) });
const newer = (version) => {
  const source = tmp();
  fs.cpSync(APP, source, { recursive: true, filter: (f) => !/dev-data|node_modules|release-key|release\.(sig|manifest)/.test(f) });
  fs.writeFileSync(path.join(source, 'package.json'), JSON.stringify({ name: 'oak-stone-dashboard', version }));
  return source;
};

test('roll back still starts the dashboard when Windows refuses the scheduled task', () => {
  const { home, platform, node, vault } = installOptions();
  const quiet = { home, platform, node, activate: false, run: () => '' };
  install({ ...quiet, source: APP, vaultPath: vault, employee: 'Amos' });
  install({ ...quiet, source: newer('9.0.0') });
  const launched = [];
  const run = (script) => { if (/ScheduledTask/.test(script)) throw new Error('blocked'); return ''; };
  rollback({ home, platform, node: 'no-such-node', run, launch: (...a) => launched.push(a) });
  assert.strictEqual(launched.length, 1);
});

test('a blocked desktop shortcut does not stop the install from starting the dashboard', () => {
  const { home, platform, node, vault } = installOptions();
  const scripts = [];
  const run = (script) => { scripts.push(script); if (/CreateShortcut/.test(script)) throw new Error('Controlled folder access'); return ''; };
  const done = install({ home, platform, node, run, source: APP, vaultPath: vault, employee: 'Amos', launch: () => {} });
  assert.ok(scripts.some((s) => /Register-ScheduledTask/.test(s)), 'autostart was still set up');
  assert.match(done.warning, /icon/i);
});

test('power loss while switching versions leaves the old version selected', () => {
  const { home, platform, node, vault } = installOptions();
  const quiet = { home, platform, node, activate: false, run: () => '' };
  const one = install({ ...quiet, source: APP, vaultPath: vault, employee: 'Amos' });
  const source = newer('9.0.0');
  const real = fs.writeFileSync;
  fs.writeFileSync = (file, ...rest) => {
    if (path.basename(String(file)).startsWith('current.txt')) { real(file, ''); throw new Error('power cut'); }
    return real(file, ...rest);
  };
  try { assert.throws(() => install({ ...quiet, source })); } finally { fs.writeFileSync = real; }
  assert.strictEqual(fs.readFileSync(path.join(one.root, 'current.txt'), 'utf8'), one.version);
});

test('a restore that is interrupted leaves the note whole', async () => {
  const root = makeSampleVault(tmp());
  const writer = createWriter({ root, dataDir: tmp(), allowSaves: true, quietMs: 0 });
  const rel = 'Jobs/Active/Maple Ridge/Logs/qc.md';
  const file = path.join(root, rel);
  fs.writeFileSync(file, '## Action Items\n- [ ] thing\n');
  await writer.setTask({ rel, line: 2, raw: '- [ ] thing', done: true });
  const saved = fs.readFileSync(file, 'utf8');
  const real = fs.copyFileSync;
  fs.copyFileSync = (from, to) => { fs.writeFileSync(to, ''); throw new Error('disk full'); };
  try { assert.throws(() => writer.restore(writer.listBackups()[0].id)); } finally { fs.copyFileSync = real; }
  assert.strictEqual(fs.readFileSync(file, 'utf8'), saved);
  assert.deepStrictEqual(fs.readdirSync(path.dirname(file)).filter((n) => n.endsWith('.tmp')), []);
});

test('signing with the wrong private key is caught before anything is sent', () => {
  const source = newer('9.0.0');
  const keys = tmp();
  release.keygen(path.join(keys, 'right.pem'), source);
  release.keygen(path.join(keys, 'wrong.pem'), tmp());
  assert.throws(() => release.sign(source, path.join(keys, 'wrong.pem')), /does not match/);
  assert.ok(!fs.existsSync(path.join(source, 'release.sig')));
  release.sign(source, path.join(keys, 'right.pem'));
});

test('a calendar note without a job or end time has no dead link and no dangling dash', async () => {
  const s = await start();
  try {
    fs.writeFileSync(path.join(s.root, 'Calendar/qc.md'), '---\ntitle: Loose event\ndate: 2027-01-05\nstartTime: "09:00"\n---\n');
    await s.app.snapshot(true);
    const res = await s.request(`/note?rel=${encodeURIComponent('Calendar/qc.md')}`);
    assert.strictEqual(res.status, 200);
    assert.ok(!res.text.includes('href="/job"'), 'link to nowhere');
    assert.ok(!res.text.includes('09:00–<'), 'dangling dash');
  } finally { await s.close(); }
});

test('asterisks inside a web address do not break the link', () => {
  const out = String(renderMarkdown('[plan](https://example.com/a**b) is **final**'));
  assert.ok(out.includes('href="https://example.com/a**b"'), out);
  assert.ok(out.includes('<strong>final</strong>'), out);
});

test('badly formed notes cannot stall the dashboard', () => {
  const { parseNote } = require('../lib/notes');
  const cases = [
    () => parseNote(`## Action Items\n- [ ] [a::${' '.repeat(100000)}\n`),
    () => parseNote(`## Action Items\n- [ ] ${'[a:: '.repeat(20000)}\n`),
    () => renderMarkdown('['.repeat(100000)),
  ];
  for (const [i, run] of cases.entries()) {
    const began = Date.now();
    run();
    assert.ok(Date.now() - began < 500, `case ${i} took ${Date.now() - began} ms`);
  }
  assert.deepStrictEqual({ ...parseNote('## Action Items\n- [ ] x [owner::   [[Amos]] ] [due:: 2027-01-01]\n').items[0].fields }, { owner: 'Amos', due: '2027-01-01' });
});

test('temporary files left by a power cut are cleared at the next save, and nothing else is', async () => {
  const root = makeSampleVault(tmp());
  const writer = createWriter({ root, dataDir: tmp(), allowSaves: true, quietMs: 0 });
  const rel = 'Jobs/Active/Maple Ridge/Logs/qc.md';
  const dir = path.dirname(path.join(root, rel));
  fs.writeFileSync(path.join(root, rel), '## Action Items\n- [ ] thing\n');
  const old = new Date(Date.now() - 3600000);
  const make = (name, when) => { fs.writeFileSync(path.join(dir, name), 'x'); if (when) fs.utimesSync(path.join(dir, name), when, when); };
  make('.oak-0123456789ab.tmp', old);
  make('.oak-ba9876543210.tmp'); // fresh: could be a save in progress
  make('.someone-else.tmp', old);
  assert.strictEqual((await writer.setTask({ rel, line: 2, raw: '- [ ] thing', done: true })).status, 'saved');
  assert.deepStrictEqual(fs.readdirSync(dir).filter((n) => n.endsWith('.tmp')).sort(), ['.oak-ba9876543210.tmp', '.someone-else.tmp']);
});

test('an update switches versions before stopping the old copy, so a timed restart cannot bring back the old one', { skip: process.platform === 'win32' }, () => {
  const home = tmp();
  const vault = makeSampleVault(tmp());
  const quiet = { home, platform: 'win32', node: process.execPath, activate: false, run: () => '' };
  const one = install({ ...quiet, source: APP, vaultPath: vault, employee: 'Amos' });
  const seen = path.join(tmp(), 'seen');
  const fakeNode = path.join(tmp(), 'node');
  fs.writeFileSync(fakeNode, `#!/bin/sh\ncat '${path.join(one.root, 'current.txt')}' >> '${seen}'\necho " $1" >> '${seen}'\n`, { mode: 0o755 });
  install({ ...quiet, activate: true, node: fakeNode, source: newer('9.0.0') });
  const [version, script] = fs.readFileSync(seen, 'utf8').trim().split(' ');
  assert.strictEqual(version, '9.0.0', 'current.txt when the old copy was told to stop');
  assert.ok(script.includes(path.join('versions', one.version)), 'the old copy is stopped by its own code');
});

// The checks below already worked; sabotage testing showed nothing would notice if they broke.
const maple = 'Jobs/Active/Maple Ridge';
const taskNote = '## Action Items\n- [ ] thing\n';
function saver(options = {}) {
  const root = makeSampleVault(tmp());
  const dataDir = tmp();
  const rel = `${maple}/Logs/qc.md`;
  fs.writeFileSync(path.join(root, rel), taskNote);
  const writer = createWriter({ root, dataDir, allowSaves: true, quietMs: 0, ...options });
  const tick = (r = rel) => writer.setTask({ rel: r, line: 2, raw: '- [ ] thing', done: true });
  return { root, dataDir, rel, file: path.join(root, rel), writer, tick };
}

test('a save never goes through a linked folder or into a hard-linked file', { skip: process.platform === 'win32' }, async () => {
  const s = saver();
  const outside = tmp();
  fs.writeFileSync(path.join(outside, 'qc.md'), taskNote);
  const job = path.join(s.root, 'Jobs/Active/Linked');
  fs.mkdirSync(job);
  fs.symlinkSync(outside, path.join(job, 'Logs'));
  assert.strictEqual((await s.tick('Jobs/Active/Linked/Logs/qc.md')).status, 'denied');
  assert.strictEqual(fs.readFileSync(path.join(outside, 'qc.md'), 'utf8'), taskNote);
  fs.linkSync(s.file, path.join(outside, 'second-name.md'));
  assert.strictEqual((await s.tick()).status, 'denied');
});

test('a note that is not clean UTF-8 is never rewritten', async () => {
  const s = saver();
  const bytes = Buffer.concat([Buffer.from(taskNote), Buffer.from([0xff, 0xfe, 0x0a])]);
  fs.writeFileSync(s.file, bytes);
  assert.strictEqual((await s.tick()).status, 'denied');
  assert.ok(fs.readFileSync(s.file).equals(bytes));
});

test('a change that lands while the save is waiting for a locked file wins', async () => {
  let s;
  s = saver({ rename: async () => { fs.writeFileSync(s.file, 'someone else\n'); throw Object.assign(new Error(), { code: 'EBUSY' }); } });
  assert.strictEqual((await s.tick()).status, 'stale');
  assert.strictEqual(fs.readFileSync(s.file, 'utf8'), 'someone else\n');
});

test('an email note without one clear status line is left alone', async () => {
  const s = saver();
  const rel = `${maple}/Outreach/qc.md`;
  for (const text of ['status: pending\n', '---\nstatus: pending\nstatus: sent\n---\n']) {
    fs.writeFileSync(path.join(s.root, rel), text);
    assert.strictEqual((await s.writer.setEmail({ rel, from: 'pending', to: 'denied' })).status, 'denied');
    assert.strictEqual(fs.readFileSync(path.join(s.root, rel), 'utf8'), text);
  }
});

test('a tampered backup list cannot make restore write somewhere else', async () => {
  const s = saver();
  await s.tick();
  const [{ id }] = s.writer.listBackups();
  for (const rel of ['../outside.md', 'Jobs/Active/../../x/Logs/a.md', 'Calendar/a.md']) {
    fs.writeFileSync(path.join(s.dataDir, 'backup-index.jsonl'), `${JSON.stringify({ id, rel })}\n`);
    assert.throws(() => s.writer.restore(id), /No such backup/, rel);
  }
});

test('oversized and wrongly shaped requests are refused', async () => {
  const s = await start();
  try {
    assert.strictEqual((await s.post('/api/task', { raw: 'x'.repeat(40000) })).status, 413);
    assert.strictEqual((await s.post('/api/task', [1])).status, 400);
    assert.strictEqual((await s.post('/api/other', {})).status, 404);
  } finally { await s.close(); }
});

test('a signed install refuses a package with no public key, and keys are never overwritten', () => {
  const keys = tmp();
  const key = path.join(keys, 'k.pem');
  const first = newer('1.0.0');
  release.keygen(key, first);
  assert.throws(() => release.keygen(key, first), /already exists/);
  release.sign(first, key);
  const quiet = { home: tmp(), platform: 'win32', node: process.execPath, activate: false, run: () => '' };
  install({ ...quiet, source: first, vaultPath: makeSampleVault(tmp()), employee: 'Amos' });
  const keyless = newer('2.0.0');
  fs.copyFileSync(path.join(first, 'release-key.pub'), path.join(keyless, 'release-key.pub'));
  release.sign(keyless, key);
  fs.rmSync(path.join(keyless, 'release-key.pub'));
  assert.throws(() => install({ ...quiet, source: keyless }), /signature|changed|public key/);
  assert.throws(() => install({ ...quiet, source: newer('../../x') }), /version|signed/i);
});

test('date filters and the "later" list include the right things', () => {
  const model = require('../lib/model');
  const log = (date) => ({ rel: date, job: 'J', stage: 'active', date, time: '', type: 'meeting', title: date, summary: '', author: '', people: [], body: '', items: [] });
  const snap = { jobs: [{ name: 'J', stage: 'active' }], logs: ['2027-01-01', '2027-01-05', '2027-01-09'].map(log), events: [], emails: [] };
  const none = { person: '', category: '', job: '' };
  assert.deepStrictEqual(model.search(snap, {}, none, { from: '2027-01-05', to: '2027-01-05' }).map((l) => l.date), ['2027-01-05']);
  snap.logs = [{ ...log('2027-01-01'), items: [['a', '2027-01-08'], ['b', '2027-01-09'], ['c', '']].map(([t, due], i) => ({ line: i, raw: t, done: false, text: t, fields: due ? { due } : {} })) }];
  const desk = model.buildDesk(snap, {}, none, '2027-01-01');
  assert.deepStrictEqual([desk.week.map((i) => i.text), desk.later.map((i) => i.text)], [['a'], ['b', 'c']]);
});

test('a calendar note that spells the job in other capitals still links to the job', async () => {
  const s = await start();
  try {
    fs.writeFileSync(path.join(s.root, 'Calendar/qc.md'), '---\ntitle: Caps\ndate: 2027-01-05\njob: maple ridge\n---\n');
    await s.app.snapshot(true);
    const res = await s.request(`/note?rel=${encodeURIComponent('Calendar/qc.md')}`);
    assert.ok(res.text.includes('href="/job?name=Maple+Ridge"'), 'no link to the job');
  } finally { await s.close(); }
});

test('choosing the wrong folder for an update gives a plain answer', () => {
  const quiet = { home: tmp(), platform: 'win32', node: process.execPath, activate: false, run: () => '' };
  install({ ...quiet, source: APP, vaultPath: makeSampleVault(tmp()), employee: 'Amos' });
  const wrong = tmp();
  assert.throws(() => install({ ...quiet, source: wrong }), /Choose the "app" folder/);
  fs.writeFileSync(path.join(wrong, 'package.json'), '{"version":"9.0.0"}');
  assert.throws(() => install({ ...quiet, source: wrong }), /Choose the "app" folder/);
});

// ---- Second review, round 1: what the vault guide allows must never silently disappear ----
const { parseNote } = require('../lib/notes');
const addLog = (root, name, items) => {
  const dir = path.join(root, 'Jobs', 'Active', fs.readdirSync(path.join(root, 'Jobs', 'Active'))[0], 'Logs');
  const file = path.join(dir, `${name}.md`);
  fs.writeFileSync(file, `---\ntype: log\nlog_type: meeting\ndate: 2026-01-05\nauthor: Amos\n---\n# ${name}\n## Action Items\n${items}\n`);
  return path.relative(root, file).split(path.sep).join('/');
};

test('a numbered checklist under Action Items is shown and can be ticked', async () => {
  const s = await start();
  try {
    const rel = addLog(s.root, '2026-01-05 0900 - Meeting - Numbered', '1. [ ] Order numbered widget [owner:: Amos]');
    assert.match((await s.request('/note?rel=' + encodeURIComponent(rel))).text, /data-raw="1\. \[ \] Order numbered widget/);
    const res = await s.post('/api/task', { rel, line: 9, raw: '1. [ ] Order numbered widget [owner:: Amos]', done: true });
    assert.strictEqual(JSON.parse(res.text).status, 'saved');
    assert.match(fs.readFileSync(path.join(s.root, rel), 'utf8'), /^1\. \[x\] Order numbered widget/m);
  } finally { await s.close(); }
});

test('an item with a mark the dashboard cannot read is reported, not silently dropped', async () => {
  const s = await start();
  try {
    addLog(s.root, '2026-01-05 0900 - Meeting - Half done', '- [/] Half finished roofing [owner:: Amos]');
    assert.match((await s.request('/settings')).text, /Half done\.md<\/strong><br>1 item under Action Items has a mark/);
  } finally { await s.close(); }
});

test('a phone number with an extension or a second number dials only the first number', async () => {
  const s = await start();
  try {
    const rel = addLog(s.root, '2026-01-05 0900 - Meeting - Phones', [
      '- [ ] A [kind:: call] [phone:: 479-555-0100 x12]',
      '- [ ] B [kind:: call] [phone:: (479) 555-0111 / 479-555-0122]',
      '- [ ] C [kind:: call] [phone:: +1 479.555.0133]'].join('\n'));
    const page = (await s.request('/note?rel=' + encodeURIComponent(rel))).text;
    assert.deepStrictEqual([...page.matchAll(/href="tel:([^"]*)"/g)].map((m) => m[1]), ['4795550100', '4795550111', '+14795550133']);
  } finally { await s.close(); }
});

test('two conflicting copies are described in correct words', async () => {
  const s = await start();
  try {
    const rel = addLog(s.root, 'Plural', '- [ ] a');
    for (const n of [1, 2]) fs.copyFileSync(path.join(s.root, rel), path.join(s.root, rel.replace(/\.md$/, `-DESKTOP-AB${n}.md`)));
    const page = (await s.request('/')).text;
    assert.doesNotMatch(page, /copys/);
    assert.match(page, /conflicting copies found/);
  } finally { await s.close(); }
});

test('an owner written in different capitals shows on the job page as it does on My Desk', async () => {
  const s = await start();
  try {
    const rel = addLog(s.root, 'Capitals', '- [ ] Capital check item [owner:: amos]');
    const job = rel.split('/')[2];
    assert.match((await s.request('/?person=Amos')).text, /Capital check item/);
    assert.match((await s.request(`/job?name=${encodeURIComponent(job)}&tab=actions&person=Amos`)).text, /Capital check item/);
  } finally { await s.close(); }
});

/** Runs the real page script against a stand-in browser, and returns a way to press its buttons. */
function pageScript({ answer = {}, onOpen = () => {}, writeText = async () => {}, value = 'text' } = {}) {
  const handlers = {};
  const toast = { hidden: true, className: '', text: '', buttons: [], replaceChildren(n) { this.text = n.text; this.buttons = []; }, append(b) { this.buttons.push(b); } };
  const box = { value, dataset: { job: 'Job', folder: 'Jobs/Active/Job' }, focus() {} };
  const document = {
    hidden: false, activeElement: null,
    querySelector: () => ({ content: 'x' }), querySelectorAll: () => [],
    getElementById: (id) => (id === 'toast' ? toast : box),
    createTextNode: (text) => ({ text }), createElement: () => ({ addEventListener() {} }),
    addEventListener: (type, fn) => { handlers[type] = fn; },
  };
  require('vm').runInNewContext(fs.readFileSync(path.join(APP, 'public', 'app.js'), 'utf8'), {
    document, location: { href: 'http://x/' }, navigator: { clipboard: { writeText } }, window: { open: onOpen },
    fetch: async () => ({ status: 200, ok: false, json: async () => answer }), setTimeout: () => 0, clearTimeout() {}, URLSearchParams, confirm: () => true,
  });
  const press = (attribute, dataset = {}) => {
    const el = { disabled: false, dataset, matches: (s) => s === `[${attribute}]` };
    return handlers.click({ target: { closest: () => el } });
  };
  return { toast, press };
}

test('denying an email someone else already denied offers no Undo', async () => {
  const page = pageScript({ answer: { ok: true, status: 'already', message: 'Already saved.' } });
  await page.press('data-email', { rel: 'r', from: 'pending', to: 'denied' });
  assert.strictEqual(page.toast.text, 'Already saved.');
  assert.strictEqual(page.toast.buttons.length, 0);
});

test('Copy and open Claude copies before the new tab takes the focus away', async () => {
  let opened = false;
  // Browsers refuse clipboard writes from a page that has just lost focus.
  const page = pageScript({ onOpen: () => { opened = true; }, writeText: async () => { if (opened) throw new Error('Document is not focused'); } });
  await page.press('data-ask');
  assert.ok(opened);
  assert.strictEqual(page.toast.text, 'Question copied. Paste it into Claude and send.');
});

// ---- Second review, round 2: repairing a damaged installation ----
const broken = () => {
  const vault = makeSampleVault(tmp(), { today: todayIn('America/Chicago') });
  const home = tmp();
  const options = { source: APP, home, platform: 'win32', activate: false, run: () => '' };
  const { config } = install({ ...options, vaultPath: vault, employee: 'Zack' });
  fs.writeFileSync(config, '{ "vaultPath": "C:\\Users\\x" }'); // single backslashes: not valid
  return { vault, config, options };
};

test('installing over a damaged settings file asks for them again and keeps the damaged copy', () => {
  const { vault, config, options } = broken();
  const done = install({ ...options, vaultPath: vault, employee: 'Zack' });
  assert.deepStrictEqual(loadConfig(config).problems, []);
  assert.match(fs.readFileSync(`${config}.damaged`, 'utf8'), /Users/);
  assert.match(done.warning, /config\.json\.damaged/);
});

test('with a damaged settings file and no new choices, the installer says what to do', () => {
  const { config, options } = broken();
  assert.throws(() => install(options), /settings file cannot be read.*Install/i);
  assert.ok(!fs.existsSync(`${config}.damaged`));
});

test('Restore a note explains a damaged settings file instead of crashing', () => {
  const { config } = broken();
  const out = require('child_process').spawnSync(process.execPath, [path.join(APP, 'scripts', 'restore.js')], { env: { ...process.env, OAKSTONE_CONFIG: config }, cwd: path.dirname(config), input: '\n', encoding: 'utf8' });
  assert.strictEqual(out.stderr, '');
  assert.match(out.stdout, /settings file/i);
});

test('the installer does not wait for ever on a program that never answers', { timeout: 15000 }, async () => {
  const { answering } = require('../scripts/install');
  const silent = http.createServer(() => {});
  const port = await listen(silent);
  try {
    assert.strictEqual(await answering(port, '1', 2), false);
  } finally { silent.closeAllConnections(); silent.close(); }
});

test('the watchdog keeps going when it cannot write its process file', async () => {
  const dir = tmp();
  fs.mkdirSync(path.join(dir, 'server.pid'));
  const port = await freePort();
  const vault = makeSampleVault(tmp(), { today: todayIn('America/Chicago') });
  fs.writeFileSync(path.join(dir, 'config.json'), JSON.stringify({ vaultPath: vault, port }));
  const child = spawn(process.execPath, [path.join(APP, 'scripts', 'supervisor.js'), path.join(dir, 'config.json')], { stdio: 'ignore' });
  try {
    let up = false;
    for (let i = 0; i < 40 && !up; i++) {
      await new Promise((r) => setTimeout(r, 200));
      up = await fetch(`http://127.0.0.1:${port}/api/health`).then((r) => r.ok, () => false);
    }
    assert.ok(up);
    await new Promise((r) => setTimeout(r, 300));
    assert.strictEqual(child.exitCode, null);
  } finally {
    child.kill('SIGKILL');
  }
});

test('an update whose version number is a folder trick is refused before anything is touched', () => {
  const vault = makeSampleVault(tmp(), { today: todayIn('America/Chicago') });
  const home = tmp();
  const options = { home, platform: 'win32', activate: false, run: () => '' };
  const { root, version } = install({ ...options, source: APP, vaultPath: vault, employee: 'Zack' });
  for (const bad of ['..', '.', '1', 'latest']) {
    const source = tmp();
    fs.writeFileSync(path.join(source, 'package.json'), JSON.stringify({ version: bad }));
    fs.writeFileSync(path.join(source, 'server.js'), '');
    fs.mkdirSync(path.join(source, 'scripts'));
    assert.throws(() => install({ ...options, source }), /version number/i, bad);
  }
  assert.ok(fs.existsSync(path.join(root, 'versions', version, 'server.js')));
  assert.ok(fs.existsSync(path.join(root, 'current.txt')));
});

// ---- Second review, round 3: the server ----
test('a web address that cannot be understood is refused, not reported as a fault', async () => {
  const s = await start();
  try {
    for (const target of ['//', '//[', '//a:b', 'http://[/']) {
      const reply = await new Promise((resolve, reject) => {
        const c = net.connect(s.port, '127.0.0.1', () => c.write(`GET ${target} HTTP/1.1\r\nHost: 127.0.0.1:${s.port}\r\nConnection: close\r\n\r\n`));
        let got = '';
        c.on('data', (d) => { got += d; });
        c.on('close', () => resolve(got.split('\r\n')[0]));
        c.on('error', reject);
      });
      assert.match(reply, / (400|404) /, target);
    }
  } finally { await s.close(); }
});

test('losing the race to create the access key keeps the key already on disk', () => {
  const dir = tmp();
  const first = accessKey(dir);
  const real = fs.readFileSync;
  let missed = false;
  // The other program wrote the file between our look and our write.
  fs.readFileSync = (...args) => {
    if (!missed && String(args[0]).endsWith('access.key')) { missed = true; throw Object.assign(new Error('gone'), { code: 'ENOENT' }); }
    return real(...args);
  };
  try {
    assert.strictEqual(accessKey(dir), first);
  } finally { fs.readFileSync = real; }
  fs.writeFileSync(path.join(dir, 'access.key'), 'cut sho');
  assert.match(accessKey(dir), /^[0-9a-f]{48}$/);
});

// ---- Second review, round 4: pages when something is wrong ----
test('with the vault missing, Settings and Feedback still work and explain why', async () => {
  const s = await start({ vaultPath: path.join(tmp(), 'gone'), timeZone: 'Mars/Base' });
  try {
    const settings = (await s.request('/settings')).text;
    assert.match(settings, /Settings and health/);
    assert.match(settings, /is not a real time zone/);
    assert.match((await s.request('/feedback')).text, /data-feedback/);
    assert.match((await s.request('/')).text, /cannot find the vault/);
  } finally { await s.close(); }
});

test('an open job or note page says the vault is missing, not that the page was removed', async () => {
  const s = await start();
  try {
    assert.strictEqual((await s.request('/job?name=Maple%20Ridge')).status, 200);
    fs.renameSync(path.join(s.root, 'Jobs'), path.join(s.root, 'Jobs-away'));
    await s.app.snapshot(true);
    for (const url of ['/job?name=Maple%20Ridge', '/note?rel=Calendar%2Fx.md']) {
      const res = await s.request(url);
      assert.strictEqual(res.status, 200, url);
      assert.match(res.text, /cannot find the vault/);
    }
  } finally { await s.close(); }
});

test('a feedback message too long for a Gmail link is kept and explained, not sent into an error', async () => {
  let opened = 0;
  const page = pageScript({ value: '“'.repeat(4000), onOpen: () => { opened++; } });
  await page.press('data-feedback', { to: 'help@example.com', page: 'My Desk', version: '1' });
  assert.strictEqual(opened, 0);
  assert.match(page.toast.text, /too long.*help@example\.com/i);
});

// --- open the dashboard after install and at sign-in ---------------------------------------
const { autostartFiles, finish } = require('../scripts/install');

test('sign-in setting: on unless switched off, and a bad value is reported and ignored', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'oak-signin-'));
  const make = (extra) => { const f = path.join(dir, `c${Math.random()}.json`); fs.writeFileSync(f, JSON.stringify({ vaultPath: dir, ...extra })); return loadConfig(f); };
  assert.strictEqual(make({}).openAtSignIn, true);
  assert.strictEqual(make({ openAtSignIn: false }).openAtSignIn, false);
  const bad = make({ openAtSignIn: 'no' });
  assert.strictEqual(bad.openAtSignIn, true);
  assert.ok(bad.problems.some((p) => /openAtSignIn/.test(p)));
});

test('Windows sign-in shortcut opens the page; Mac gets a second, run-once sign-in entry', () => {
  const win = autostartFiles('win32', { home: 'C:\\Users\\a', launcher: 'C:\\x\\launch.js', node: 'C:\\n\\node.exe', config: 'C:\\c.json', desktop: 'C:\\Users\\a\\Desktop' });
  const startup = win.find((f) => /Startup/.test(f.file));
  assert.ok(startup.args.endsWith(' "login"'), startup.args);
  const mac = autostartFiles('darwin', { home: '/Users/a', launcher: '/Users/a/launch.js', node: '/n/node', config: '/c.json' });
  const main = mac.find((f) => /oakstone\.plist$/.test(f.file));
  const login = mac.find((f) => /oakstone\.login\.plist$/.test(f.file));
  assert.ok(main && login);
  assert.match(login.content, /<string>login<\/string>/);
  assert.match(login.content, /RunAtLoad/);
  assert.ok(!/StartInterval/.test(login.content), 'it must run once per sign-in, not every 5 minutes');
  assert.ok(!/<string>login<\/string>/.test(main.content), 'the background keeper stays silent');
});

test('the launcher sends "login" and "open" to the page opener and everything else to the keeper', () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'oak-launch-'));
  install({ home, platform: 'darwin', source: path.join(__dirname, '..'), vaultPath: makeSampleVault(fs.mkdtempSync(path.join(os.tmpdir(), 'oak-v-'))), employee: 'Amos', activate: false });
  const launcher = fs.readFileSync(path.join(home, 'Library', 'Application Support', 'OakStoneDashboardApp', 'launch.js'), 'utf8');
  assert.match(launcher, /'login'/);
  assert.match(launcher, /'open'/);
});

test('at sign-in the page opens only if the setting is on; the icon always opens it', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'oak-open-'));
  const vault = makeSampleVault(path.join(dir, 'v'));
  const write = (extra) => { const f = path.join(dir, 'config.json'); fs.writeFileSync(f, JSON.stringify({ vaultPath: vault, port: 3977, requireKey: false, ...extra })); return f; };
  const seen = [];
  const go = (config, login) => openDashboard({ configFile: config, login, browse: (u) => seen.push(u), kick: () => true, launch: () => {}, tries: 1 });
  await go(write({ openAtSignIn: false }), true);
  assert.strictEqual(seen.length, 0, 'switched off: nothing opens at sign-in');
  await go(write({ openAtSignIn: false }), false);
  assert.strictEqual(seen.length, 1, 'the icon still opens it');
  await go(write({ openAtSignIn: true }), true);
  assert.strictEqual(seen.length, 2);
});

test('after install or update the page opens, but not if the dashboard is not answering', async () => {
  const done = { port: 1, version: '9.9.9', config: '/c.json', root: '/r' };
  const said = []; let opened = 0;
  await finish(done, { check: async () => true, open: async () => { opened++; }, say: (m) => said.push(m) });
  assert.strictEqual(opened, 1);
  assert.match(said.join(' '), /Installed and running/);
  await assert.rejects(finish(done, { check: async () => false, open: async () => { opened++; }, say: () => {} }), /not answering/);
  assert.strictEqual(opened, 1, 'no page is opened when the dashboard is down');
});
