'use strict';
// Regression tests for the findings in "Changes and Updates.md" (OAK-001 to OAK-021).
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { createWriter } = require('../lib/writeback');
const { createVault } = require('../lib/vault');
const { parseNote } = require('../lib/notes');
const { findCopies } = require('../lib/conflicts');

const LOG = 'Jobs/Active/Elm/Logs/a.md';
function setup(text = '## Action Items\n- [ ] Call Bob\n', opts = {}, rel = LOG) {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'oak-ledger-'));
  const root = path.join(base, 'vault'); const dataDir = path.join(base, 'data');
  const file = path.join(root, rel);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, text);
  const writer = createWriter({ root, dataDir, allowSaves: true, quietMs: 0, ...opts });
  return { base, root, dataDir, file, writer, read: () => fs.readFileSync(file, 'utf8') };
}
const tick = (w, line, raw, done = true) => w.setTask({ rel: LOG, line, raw, done });

test('OAK-011: two identical to-dos: a stale tick never lands on the other one', async () => {
  const s = setup('## Action Items\n- [x] Call Bob\n- [ ] Call Bob\n');
  assert.strictEqual((await tick(s.writer, 2, '- [ ] Call Bob')).status, 'already');
  assert.strictEqual(s.read(), '## Action Items\n- [x] Call Bob\n- [ ] Call Bob\n');
});

test('OAK-011: the same after a line is inserted above: refuse rather than guess', async () => {
  const text = '## Action Items\nnew line\n- [x] Call Bob\n- [ ] Call Bob\n';
  const s = setup(text);
  assert.strictEqual((await tick(s.writer, 2, '- [ ] Call Bob')).status, 'stale');
  assert.strictEqual(s.read(), text);
});

test('OAK-021: a to-do moved into an example or another section is not changed', async () => {
  for (const text of ['## Action Items\n```\n- [ ] Call Bob\n```\n', '## Template\n- [ ] Call Bob\n']) {
    const s = setup(text);
    assert.strictEqual((await tick(s.writer, 2, '- [ ] Call Bob')).status, 'stale', text);
    assert.strictEqual(s.read(), text);
  }
});

test('OAK-021: a to-do that only moved within Action Items is still saved', async () => {
  const s = setup('## Action Items\nintro\n\n- [ ] Call Bob\n');
  assert.strictEqual((await tick(s.writer, 2, '- [ ] Call Bob')).status, 'saved');
});

test('OAK-020: a code block closes only on a matching fence', () => {
  const tasks = (t) => parseNote(`## Action Items\n${t}`).items.map((i) => i.text);
  assert.deepStrictEqual(tasks('````\n```\n- [ ] FAKE\n```\n````\n- [ ] real\n'), ['real']);
  assert.deepStrictEqual(tasks('~~~\n```\n- [ ] FAKE\n~~~\n- [ ] real\n'), ['real']);
  assert.deepStrictEqual(tasks('```js\ncode\n```\n- [ ] real\n'), ['real']);
  assert.deepStrictEqual(tasks('```inline``` words\n- [ ] real\n'), ['real']);
  assert.ok(parseNote('## Action Items\n````\n```\n- [ ] x\n').error);
});

// --- restore ----------------------------------------------------------------------------
async function saved(opts) {
  const s = setup(undefined, opts);
  assert.strictEqual((await tick(s.writer, 2, '- [ ] Call Bob')).status, 'saved');
  s.id = s.writer.listBackups()[0].id;
  return s;
}

test('OAK-003: the oldest of 500 backups can still be restored', async () => {
  const s = await saved();
  const dir = path.join(s.dataDir, 'backups');
  const old = '2000-01-01T00-00-00-000Z_aaaaaa';
  fs.writeFileSync(path.join(dir, `${old}.md`), 'the oldest copy\n');
  fs.appendFileSync(path.join(s.dataDir, 'backup-index.jsonl'), `${JSON.stringify({ id: old, rel: LOG })}\n`);
  for (let i = 0; i < 498; i++) fs.writeFileSync(path.join(dir, `2001-01-01T00-00-00-000Z_${String(i).padStart(6, '0')}.md`), 'x');
  assert.strictEqual(fs.readdirSync(dir).length, 500);
  assert.strictEqual(s.writer.restore(old), LOG);
  assert.strictEqual(s.read(), 'the oldest copy\n');
  assert.ok(fs.existsSync(path.join(dir, `${old}.md`)), 'the copy just used is kept');
});

test('OAK-017: damaged lines in the backup list are skipped, not fatal', async () => {
  const s = await saved();
  fs.appendFileSync(path.join(s.dataDir, 'backup-index.jsonl'), 'null\n[]\n5\n"x"\n{"id":7}\n{"id":"../../etc","rel":"x"}\n{broken\n');
  assert.deepStrictEqual(s.writer.listBackups().map((b) => b.id), [s.id]);
  s.writer.restore(s.id);
  assert.match(s.read(), /- \[ \] Call Bob/);
});

test('OAK-018: restore refuses while there is a conflicting copy', async () => {
  const s = await saved();
  fs.writeFileSync(path.join(path.dirname(s.file), 'a-DESKTOP-AB12.md'), 'other');
  const before = s.read();
  assert.throws(() => s.writer.restore(s.id), /conflicting copy/);
  assert.strictEqual(s.read(), before);
});

test('OAK-018: an edit made while restoring is kept', async () => {
  let edit = () => {};
  const s = await saved({ beforeRestore: () => edit() });
  edit = () => fs.writeFileSync(s.file, 'typed in Obsidian just now\n');
  assert.throws(() => s.writer.restore(s.id), /changed/);
  assert.strictEqual(s.read(), 'typed in Obsidian just now\n');
  assert.deepStrictEqual(fs.readdirSync(path.dirname(s.file)).filter((n) => n.startsWith('.oak-')), []);
});

// --- truthful results, conflict copies, links ---------------------------------------------
test('OAK-004: if the file was replaced and then something failed, it never says "Nothing was changed"', async () => {
  const thenThrow = async (a, b) => { await fs.promises.rename(a, b); throw Object.assign(new Error('late'), { code: 'EIO' }); };
  const thenEdit = async (a, b) => { await fs.promises.rename(a, b); fs.appendFileSync(b, 'someone else\n'); };
  for (const rename of [thenThrow, thenEdit]) {
    const s = setup(undefined, { rename });
    const out = await tick(s.writer, 2, '- [ ] Call Bob');
    assert.strictEqual(out.status, 'uncertain');
    assert.strictEqual(out.ok, false);
    assert.doesNotMatch(out.message, /Nothing was changed/);
    assert.match(s.read(), /- \[x\] Call Bob/);
    assert.match(fs.readFileSync(path.join(s.dataDir, 'changes.log'), 'utf8'), /"uncertain":true/);
  }
});

test('OAK-004: a failure before the file is replaced still says nothing changed', async () => {
  const s = setup(undefined, { rename: async () => { throw Object.assign(new Error('no'), { code: 'EIO' }); } });
  const out = await tick(s.writer, 2, '- [ ] Call Bob');
  assert.strictEqual(out.status, 'error');
  assert.match(s.read(), /- \[ \] Call Bob/);
});

test('OAK-001: a conflict copy is found whatever the capitals, under its real name', async () => {
  assert.deepStrictEqual([...findCopies(['Note.md', 'note-DESKTOP-AB12.MD'])], [['note-DESKTOP-AB12.MD', { original: 'Note.md', sure: true }]]);
  const s = setup();
  fs.writeFileSync(path.join(path.dirname(s.file), 'A-DESKTOP-AB12.MD'), 'other');
  assert.strictEqual((await tick(s.writer, 2, '- [ ] Call Bob')).status, 'conflict');
});

test('OAK-001: a note ending in .MD can be saved', async () => {
  const rel = 'Jobs/Active/Elm/Logs/b.MD';
  const s = setup(undefined, {}, rel);
  assert.strictEqual((await s.writer.setTask({ rel, line: 2, raw: '- [ ] Call Bob', done: true })).status, 'saved');
});

test('OAK-002: a linked Jobs, stage, Calendar or job folder shows nothing from outside the vault', async () => {
  for (const linked of ['Jobs', 'Jobs/Active', 'Calendar', 'Jobs/Active/Elm', 'Jobs/Active/Elm/Logs']) {
    const base = fs.mkdtempSync(path.join(os.tmpdir(), 'oak-link-'));
    const outside = path.join(base, 'outside'); const root = path.join(base, 'vault');
    fs.mkdirSync(path.join(outside, 'Jobs/Active/Elm/Logs'), { recursive: true });
    fs.mkdirSync(path.join(outside, 'Calendar'), { recursive: true });
    fs.writeFileSync(path.join(outside, 'Jobs/Active/Elm/Logs/a.md'), '## Action Items\n- [ ] SECRET\n');
    fs.writeFileSync(path.join(outside, 'Calendar/e.md'), '---\ndate: 2026-12-20\ntitle: SECRET\n---\n');
    fs.mkdirSync(path.join(root, path.dirname(linked)), { recursive: true });
    if (linked !== 'Jobs') fs.mkdirSync(path.join(root, 'Jobs'), { recursive: true });
    fs.symlinkSync(path.join(outside, linked), path.join(root, linked), 'junction');
    const snap = await createVault(root).scan();
    assert.ok(!JSON.stringify(snap).includes('SECRET'), linked);
    assert.ok(snap.warnings.some((w) => /link/i.test(w.message)), `${linked}: a warning says why`);
  }
});

test('a vault folder that is itself a link still works', async () => {
  const s = setup();
  const alias = path.join(s.base, 'alias');
  fs.symlinkSync(s.root, alias, 'junction');
  assert.ok(JSON.stringify(await createVault(alias).scan()).includes('Call Bob'));
});
