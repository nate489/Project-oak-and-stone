'use strict';
// One test per finding of the independent review, and for signed updates.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');
const { spawn } = require('child_process');
const { createVault } = require('../lib/vault');
const { createWriter } = require('../lib/writeback');
const { parseNote } = require('../lib/notes');
const { createApp } = require('../lib/server');
const { loadConfig } = require('../lib/config');
const { install, autostartFiles, encodeFile } = require('../scripts/install');
const { keygen, sign, verify } = require('../scripts/release');
const { buildDesk } = require('../lib/model');
const { makeSampleVault } = require('../sample/make-sample-vault');

const APP = path.join(__dirname, '..');
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'oak-'));
const put = (root, rel, text) => { fs.mkdirSync(path.dirname(path.join(root, rel)), { recursive: true }); fs.writeFileSync(path.join(root, rel), text); };

test('a copy with an unfamiliar computer name locks both notes without hiding either', async () => {
  for (const suffix of ['OFFICE', 'AMOS-DELL', 'Zacks-Mac-mini', 'Zacks-MacBook Pro']) {
    const root = tmp();
    const rel = 'Jobs/Active/J/Logs/list.md';
    put(root, rel, '## Action Items\n- [ ] one\n');
    put(root, `Jobs/Active/J/Logs/list-${suffix}.md`, '## Action Items\n- [ ] two\n');
    const snap = await createVault(root).scan();
    assert.strictEqual(snap.conflicts.length, 1, suffix);
    assert.ok(snap.logs.every((l) => l.conflicted), suffix);
    const writer = createWriter({ root, dataDir: tmp(), allowSaves: true, quietMs: 0 });
    assert.strictEqual((await writer.setTask({ rel, line: 2, raw: '- [ ] one', done: true })).status, 'conflict', suffix);
  }
  const root = tmp();
  put(root, 'Jobs/Active/J/Logs/2026-12-01 1000 - meeting - Roof.md', 'a');
  put(root, 'Jobs/Active/J/Logs/2026-12-01 1000 - meeting - Roof - follow up.md', 'b');
  assert.strictEqual((await createVault(root).scan()).conflicts.length, 0, 'spaced hyphens are ordinary names');
});

test('wiki-link owners are understood and an unclosed code block is reported', async () => {
  const n = parseNote('## Action Items\n- [ ] call [owner:: [[Zack]]] [due:: 2026-12-01]\n');
  assert.strictEqual(n.items[0].fields.owner, 'Zack');
  assert.strictEqual(n.items[0].text, 'call');
  assert.match(parseNote('## Action Items\n```\n- [ ] hidden\n').error, /code block/);
});

test('a damaged line in the backup list does not hide the other backups', async () => {
  const root = tmp();
  const dataDir = tmp();
  const rel = 'Jobs/Active/J/Logs/list.md';
  put(root, rel, '## Action Items\n- [ ] one\n');
  const writer = createWriter({ root, dataDir, allowSaves: true, quietMs: 0 });
  await writer.setTask({ rel, line: 2, raw: '- [ ] one', done: true });
  fs.appendFileSync(path.join(dataDir, 'backup-index.jsonl'), '{"id":"cut o');
  assert.strictEqual(writer.listBackups().length, 1);
  put(root, rel, '## Action Items\n- [ ] one\n');
  assert.strictEqual((await writer.reverted()).length, 1);
  writer.dismissReverted();
  assert.strictEqual((await writer.reverted()).length, 0);
});

test('a multi-day event stays upcoming until its last day', async () => {
  const root = makeSampleVault(tmp(), { today: '2026-12-10' });
  put(root, 'Calendar/long.md', '---\ndate: 2026-12-08\nendDate: 2026-12-12\ntitle: Long pour\njob: Maple Ridge\nallDay: true\n---\n');
  const snap = await createVault(root).scan();
  const desk = buildDesk(snap, { nameAliases: {} }, { person: '', category: '', job: '' }, '2026-12-10');
  assert.ok(desk.events.some((e) => e.title === 'Long pour'));
});

test('the job overview shows the most urgent items first and says when there are more', async () => {
  const root = makeSampleVault(tmp());
  const later = Array.from({ length: 12 }, (_, i) => `- [ ] future ${i} [due:: 2099-01-01]`).join('\n');
  put(root, 'Jobs/Active/Maple Ridge/Logs/2020-01-01 1000 - thoughts - a.md', `## Action Items\n${later}\n`);
  put(root, 'Jobs/Active/Maple Ridge/Logs/z.md', '## Action Items\n- [ ] VERY LATE [due:: 2001-01-01]\n');
  const dir = tmp();
  put(dir, 'config.json', JSON.stringify({ vaultPath: root, port: 0 }));
  const app = createApp(loadConfig(path.join(dir, 'config.json'), { allowAnyPort: true }));
  await new Promise((r) => app.server.listen(0, '127.0.0.1', r));
  const text = await new Promise((resolve) => http.get({ host: '127.0.0.1', port: app.server.address().port, path: '/job?name=Maple%20Ridge' }, (res) => { let t = ''; res.on('data', (c) => { t += c; }); res.on('end', () => resolve(t)); }));
  await app.close();
  assert.ok(text.includes('VERY LATE'));
  assert.match(text, /8 of \d+ shown/);
});

test('Windows startup files are written so non-English folder names survive, on the real desktop', () => {
  const files = autostartFiles('win32', { launcher: 'C:\\Users\\José\\app\\launch.js', node: 'node.exe', config: 'c.json', home: 'C:\\Users\\José', port: 3210, desktop: 'C:\\Users\\José\\OneDrive\\Desktop' });
  assert.ok(files.some((f) => f.file.startsWith('C:\\Users\\José\\OneDrive\\Desktop\\')));
  const bytes = encodeFile(files[0]);
  assert.deepStrictEqual([bytes[0], bytes[1]], [0xff, 0xfe]);
  assert.ok(bytes.toString('utf16le').includes('José'));
});

test('the server stops when its supervisor is killed outright', { timeout: 60000 }, async () => {
  const dir = tmp();
  const port = await new Promise((r) => { const s = http.createServer().listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => r(p)); }); });
  put(dir, 'config.json', JSON.stringify({ vaultPath: makeSampleVault(tmp()), port }));
  const up = () => new Promise((resolve) => { const q = http.get(`http://127.0.0.1:${port}/api/health`, (res) => { res.resume(); resolve(true); }); q.on('error', () => resolve(false)); });
  const wait = async (want) => { for (let i = 0; i < 150; i++) { if ((await up()) === want) return true; await new Promise((r) => setTimeout(r, 100)); } return false; };
  const sup = spawn(process.execPath, [path.join(APP, 'scripts/supervisor.js'), path.join(dir, 'config.json')], { stdio: 'ignore' });
  assert.ok(await wait(true));
  sup.kill('SIGKILL');
  const stopped = await wait(false);
  if (!stopped) process.kill(Number(fs.readFileSync(path.join(dir, 'server.pid'), 'utf8')));
  assert.ok(stopped);
});

function copyApp() {
  const to = tmp();
  for (const item of ['server.js', 'package.json', 'lib', 'web', 'public', 'scripts', 'installers']) fs.cpSync(path.join(APP, item), path.join(to, item), { recursive: true });
  return to;
}

test('once a signing key is installed, only intact packages signed with it can update', () => {
  const keys = tmp();
  const first = copyApp();
  keygen(path.join(keys, 'private.pem'), first);
  const privateKey = path.join(keys, 'private.pem');
  sign(first, privateKey);
  const home = tmp();
  const vault = makeSampleVault(tmp());
  const opts = { home, platform: 'darwin', activate: false };
  const done = install({ ...opts, source: first, vaultPath: vault, employee: 'Amos' });
  const trusted = path.join(done.root, 'versions', done.version);

  const next = copyApp();
  fs.copyFileSync(path.join(first, 'release-key.pub'), path.join(next, 'release-key.pub'));
  assert.throws(() => install({ ...opts, source: next }), /not signed/);
  sign(next, privateKey);
  verify(next, path.join(trusted, 'release-key.pub'));
  fs.appendFileSync(path.join(next, 'lib/server.js'), '\n// tampered');
  assert.throws(() => install({ ...opts, source: next }), /changed/);
  sign(next, privateKey);
  put(next, 'lib/extra.js', 'x');
  assert.throws(() => install({ ...opts, source: next }), /changed/);

  const stranger = copyApp();
  keygen(path.join(keys, 'other.pem'), stranger);
  sign(stranger, path.join(keys, 'other.pem'));
  assert.throws(() => install({ ...opts, source: stranger }), /signature/);

  fs.rmSync(path.join(next, 'lib/extra.js'));
  install({ ...opts, source: next });
});
