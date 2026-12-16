'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { createWriter } = require('../lib/writeback');
const { createVault } = require('../lib/vault');
const { makeSampleVault } = require('../sample/make-sample-vault');

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'oak-'));
const TODAY = '2026-12-10';

async function setup(opts = {}) {
  const root = makeSampleVault(tmp(), { today: TODAY });
  const dataDir = tmp();
  const vault = createVault(root);
  const writer = createWriter({ root, dataDir, allowSaves: true, quietMs: 0, computer: 'test', ...opts });
  const snap = await vault.scan();
  const find = (re) => {
    for (const log of snap.logs) for (const it of log.items) if (re.test(it.text)) return { rel: log.rel, line: it.line, raw: it.raw };
    throw new Error('no item ' + re);
  };
  const read = (rel) => fs.readFileSync(path.join(root, rel));
  return { root, dataDir, vault, writer, snap, find, read };
}

test('ticking changes exactly one byte and keeps a backup and a log without note text', async () => {
  const s = await setup();
  const it = s.find(/Order roof trusses/);
  const before = s.read(it.rel);
  const r = await s.writer.setTask({ ...it, done: true });
  assert.strictEqual(r.status, 'saved');
  const after = s.read(it.rel);
  assert.strictEqual(after.length, before.length);
  assert.strictEqual([...after].filter((b, i) => b !== before[i]).length, 1);
  assert.match(r.raw, /^- \[x\] Order roof trusses/);
  const backups = fs.readdirSync(path.join(s.dataDir, 'backups'));
  assert.strictEqual(backups.length, 1);
  assert.deepStrictEqual(fs.readFileSync(path.join(s.dataDir, 'backups', backups[0])), before);
  const log = fs.readFileSync(path.join(s.dataDir, 'changes.log'), 'utf8');
  assert.ok(log.includes('task') && !log.includes('trusses'));
});

test('BOM, CRLF and unicode survive a save and an undo byte for byte', async () => {
  const s = await setup();
  const it = s.find(/façade stone/);
  const before = s.read(it.rel);
  const done = await s.writer.setTask({ ...it, done: true });
  const undo = await s.writer.setTask({ rel: it.rel, line: it.line, raw: done.raw, done: false });
  assert.strictEqual(undo.status, 'saved');
  assert.deepStrictEqual(s.read(it.rel), before);
});

test('repeating a request is harmless', async () => {
  const s = await setup();
  const it = s.find(/Order roof trusses/);
  const first = await s.writer.setTask({ ...it, done: true });
  const second = await s.writer.setTask({ ...it, done: true });
  assert.deepStrictEqual([first.status, second.status], ['saved', 'already']);
});

test('twenty simultaneous requests for different lines of one note all land', async () => {
  const s = await setup();
  const rel = s.find(/Order roof trusses/).rel;
  const list = [/Order roof trusses/, /Call Mike/, /porch stain/].map(s.find);
  const results = await Promise.all([...list, ...list].map((i) => s.writer.setTask({ ...i, done: true })));
  assert.strictEqual(results.filter((r) => r.status === 'saved').length, 3);
  assert.strictEqual(s.read(rel).toString().match(/- \[x\]/g).length, 4);
});

test('a line that moved is still found; a line that changed is refused', async () => {
  const s = await setup();
  const it = s.find(/Order roof trusses/);
  const abs = path.join(s.root, it.rel);
  fs.writeFileSync(abs, fs.readFileSync(abs, 'utf8').replace('## Details\n', '## Details\n- added by Claude\n'));
  assert.strictEqual((await s.writer.setTask({ ...it, done: true })).status, 'saved');

  const other = s.find(/porch stain/);
  fs.writeFileSync(abs, fs.readFileSync(abs, 'utf8').replace('Pick porch stain colour', 'Pick porch stain colour by Friday'));
  const before = fs.readFileSync(abs);
  assert.strictEqual((await s.writer.setTask({ ...other, done: true })).status, 'stale');
  assert.deepStrictEqual(fs.readFileSync(abs), before);
});

test('two identical lines that moved are ambiguous and refused', async () => {
  const s = await setup();
  const it = s.find(/Order roof trusses/);
  const abs = path.join(s.root, it.rel);
  fs.writeFileSync(abs, fs.readFileSync(abs, 'utf8').replace('## Action Items\n', `## Action Items\n- [ ] first\n${it.raw}\n${it.raw}\n`).replace(/\n- \[ \] Order roof trusses[^\n]*\n- \[ \] Call/, '\n- [ ] Call'));
  assert.strictEqual((await s.writer.setTask({ ...it, line: 99, done: true })).status, 'stale');
});

test('paths outside the open jobs are refused', async () => {
  const s = await setup();
  const raw = '- [ ] x';
  for (const rel of ['../secret.md', '/etc/passwd', 'Jobs/Active/../../Company/Claude Instructions.md',
    'Company/Claude Instructions.md', 'Calendar/x.md', 'Jobs/Finished/Elm Street/Logs/x.md', 'Jobs/Active/Maple Ridge/Maple Ridge.md',
    'Jobs\\Active\\Maple Ridge\\Logs\\x.md', 'Jobs/Active/Maple Ridge/Logs/x.txt', 'Jobs/Active/Maple Ridge/Logs/a\u0000.md', '', null]) {
    const r = await s.writer.setTask({ rel, line: 1, raw, done: true });
    assert.strictEqual(r.status, 'denied', String(rel));
  }
});

test('a linked folder or file cannot be used to write outside the vault', async () => {
  const s = await setup();
  const outside = tmp();
  fs.writeFileSync(path.join(outside, 'x.md'), '- [ ] outside\n');
  fs.symlinkSync(outside, path.join(s.root, 'Jobs/Active/Linked Job'), 'junction');
  const rels = ['Jobs/Active/Linked Job/x.md'];
  // Windows needs extra rights for a link to a single file; the folder link is still checked.
  try {
    fs.symlinkSync(path.join(outside, 'x.md'), path.join(s.root, 'Jobs/Active/Maple Ridge/Logs/x.md'));
    rels.push('Jobs/Active/Maple Ridge/Logs/x.md');
  } catch (e) { if (e.code !== 'EPERM') throw e; }
  for (const rel of rels) {
    const r = await s.writer.setTask({ rel, line: 1, raw: '- [ ] outside', done: true });
    assert.ok(['denied', 'missing'].includes(r.status), r.status);
  }
  assert.strictEqual(fs.readFileSync(path.join(outside, 'x.md'), 'utf8'), '- [ ] outside\n');
});

test('saves are refused when turned off, during a conflict, or just after someone else edited', async () => {
  const off = await setup({ allowSaves: false });
  assert.strictEqual((await off.writer.setTask({ ...off.find(/trusses/), done: true })).status, 'readonly');

  const c = await setup();
  const it = c.find(/trusses/);
  fs.copyFileSync(path.join(c.root, it.rel), path.join(c.root, it.rel.replace(/\.md$/, '-DESKTOP-AB12.md')));
  assert.strictEqual((await c.writer.setTask({ ...it, done: true })).status, 'conflict');

  const q = await setup({ quietMs: 60000 });
  assert.strictEqual((await q.writer.setTask({ ...q.find(/trusses/), done: true })).status, 'busy');
});

test('a quiet period does not block ticking several items in a row', async () => {
  const s = await setup({ quietMs: 60000 });
  const rel = s.find(/trusses/).rel;
  const old = new Date(Date.now() - 3600000);
  fs.utimesSync(path.join(s.root, rel), old, old);
  assert.strictEqual((await s.writer.setTask({ ...s.find(/trusses/), done: true })).status, 'saved');
  assert.strictEqual((await s.writer.setTask({ ...s.find(/porch stain/), done: true })).status, 'saved');
});

test('if the backup cannot be written nothing changes', async () => {
  const s = await setup();
  const it = s.find(/trusses/);
  fs.writeFileSync(path.join(s.dataDir, 'backups'), 'a file where the folder should be');
  const before = s.read(it.rel);
  assert.strictEqual((await s.writer.setTask({ ...it, done: true })).status, 'error');
  assert.deepStrictEqual(s.read(it.rel), before);
});

test('a failed replace leaves the note whole and no temporary file behind', async () => {
  const s = await setup({ rename: async () => { const e = new Error('disk full'); e.code = 'ENOSPC'; throw e; } });
  const it = s.find(/trusses/);
  const before = s.read(it.rel);
  assert.strictEqual((await s.writer.setTask({ ...it, done: true })).status, 'error');
  assert.deepStrictEqual(s.read(it.rel), before);
  assert.ok(!fs.readdirSync(path.dirname(path.join(s.root, it.rel))).some((f) => f.endsWith('.tmp')));
});

test('an edit arriving between read and replace wins; we report it', async () => {
  let abs;
  const s = await setup({ beforeReplace: async () => fs.appendFileSync(abs, 'new line from Claude\n') });
  const it = s.find(/trusses/);
  abs = path.join(s.root, it.rel);
  assert.strictEqual((await s.writer.setTask({ ...it, done: true })).status, 'stale');
  assert.match(fs.readFileSync(abs, 'utf8'), /- \[ \] Order roof trusses[\s\S]*new line from Claude/);
});

test('email status follows only the allowed transitions and keeps everything else', async () => {
  const s = await setup();
  const email = s.snap.emails.find((e) => e.status === 'pending');
  const before = s.read(email.rel).toString();
  assert.strictEqual((await s.writer.setEmail({ rel: email.rel, from: 'pending', to: 'approved' })).status, 'denied');
  assert.strictEqual((await s.writer.setEmail({ rel: email.rel, from: 'pending', to: 'sent' })).status, 'saved');
  assert.strictEqual(s.read(email.rel).toString(), before.replace('status: pending', 'status: sent'));
  assert.strictEqual((await s.writer.setEmail({ rel: email.rel, from: 'pending', to: 'denied' })).status, 'stale');
  assert.strictEqual((await s.writer.setEmail({ rel: email.rel, from: 'sent', to: 'pending' })).status, 'denied');
});

test('a saved change that sync later undoes is reported', async () => {
  const s = await setup();
  const it = s.find(/trusses/);
  const before = s.read(it.rel);
  await s.writer.setTask({ ...it, done: true });
  assert.deepStrictEqual(await s.writer.reverted(), []);
  fs.writeFileSync(path.join(s.root, it.rel), before); // another device's older copy arrives
  const lost = await s.writer.reverted();
  assert.strictEqual(lost.length, 1);
  assert.strictEqual(lost[0].rel, it.rel);
});

test('restoring a backup brings back the exact earlier bytes', async () => {
  const s = await setup();
  const it = s.find(/trusses/);
  const before = s.read(it.rel);
  await s.writer.setTask({ ...it, done: true });
  const [backup] = s.writer.listBackups();
  s.writer.restore(backup.id);
  assert.deepStrictEqual(s.read(it.rel), before);
});

test('the backup folder may not be inside the vault', async () => {
  const root = makeSampleVault(tmp(), { today: TODAY });
  assert.throws(() => createWriter({ root, dataDir: path.join(root, 'data'), allowSaves: true }), /outside the vault/);
});

test('saving is refused for every kind of copy the reading side flags, including a custom computer name', async () => {
  const fs = require('fs');
  const os = require('os');
  const path = require('path');
  const { createWriter } = require('../lib/writeback');
  const { createVault } = require('../lib/vault');
  for (const copy of ['list-DESKTOP-AB12.md', "list-Amos' PC.md", 'list (conflicted copy 2026-12-10).md', 'list-FRONTDESK.md', 'list-Zacks-MacBook-Pro.md']) {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'oak-'));
    const dir = path.join(root, 'Jobs/Active/J/Logs');
    fs.mkdirSync(dir, { recursive: true });
    for (const n of ['list.md', copy]) fs.writeFileSync(path.join(dir, n), '## Action Items\n- [ ] one\n');
    const names = ['FRONTDESK'];
    const snap = await createVault(root, { computerNames: names }).scan();
    assert.strictEqual(snap.conflicts.length, 1, `reader missed ${copy}`);
    const writer = createWriter({ root, dataDir: fs.mkdtempSync(path.join(os.tmpdir(), 'oak-')), allowSaves: true, quietMs: 0, computerNames: names });
    const r = await writer.setTask({ rel: 'Jobs/Active/J/Logs/list.md', line: 2, raw: '- [ ] one', done: true });
    assert.strictEqual(r.status, 'conflict', copy);
  }
});
