'use strict';
// Hostile and unlucky conditions: random input, parallel saves, failing disks, files vanishing.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { parseNote } = require('../lib/notes');
const { createVault } = require('../lib/vault');
const { createWriter } = require('../lib/writeback');
const model = require('../lib/model');
const { renderMarkdown } = require('../web/markdown');
const { makeSampleVault } = require('../sample/make-sample-vault');

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'oak-'));
let seed = 12345; // repeatable
const rand = (n) => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed % n; };
const PIECES = ['---', '\n', '\r\n', ':', ' ', '"', "'", '[', ']', '(', ')', '- [ ] ', '- [x] ', '## Action Items', '[due:: ', 'status:', 'title:', '```', '<script>', '&', '*', '`', 'é', '漢', '\u0000', '﻿', '__proto__', 'constructor', '2026-13-45', '|', '>', '#', '\t'];
const junk = () => Array.from({ length: rand(200) }, () => PIECES[rand(PIECES.length)]).join('');

test('random input never crashes the parsers and never produces live markup', () => {
  for (let i = 0; i < 3000; i++) {
    const text = junk();
    const note = parseNote(text);
    assert.ok(Array.isArray(note.items), JSON.stringify(text));
    const out = renderMarkdown(text).toString();
    assert.ok(!/<script/i.test(out), JSON.stringify(text));
  }
  assert.strictEqual({}.polluted, undefined);
});

test('a vault full of damaged notes still loads and builds every view', async () => {
  const root = makeSampleVault(tmp());
  const logs = path.join(root, 'Jobs/Active/Maple Ridge/Logs');
  for (let i = 0; i < 200; i++) fs.writeFileSync(path.join(logs, `junk ${i}.md`), junk());
  for (let i = 0; i < 50; i++) fs.writeFileSync(path.join(root, 'Calendar', `junk ${i}.md`), junk());
  fs.writeFileSync(path.join(logs, 'binary.md'), Buffer.from([0xff, 0xfe, 0, 1, 2, 3]));
  const snap = await createVault(root).scan();
  const cfg = { nameAliases: {} };
  const f = { person: '', category: '', job: '' };
  assert.ok(model.buildDesk(snap, cfg, f, '2026-12-10').overdue);
  assert.ok(Array.isArray(model.search(snap, cfg, f, { q: 'a', type: 'all' })));
});

function many(count) {
  const root = tmp();
  const rel = 'Jobs/Active/J/Logs/list.md';
  fs.mkdirSync(path.join(root, path.dirname(rel)), { recursive: true });
  const lines = Array.from({ length: count }, (_, i) => `- [ ] item ${i} [owner:: Zack]`);
  fs.writeFileSync(path.join(root, rel), `---\r\ntype: log\r\n---\r\n## Action Items\r\n${lines.join('\r\n')}\r\n`);
  return { root, rel, abs: path.join(root, rel), lines };
}

test('100 saves at once to one note all land, and nothing else changes', async () => {
  const { root, rel, abs, lines } = many(100);
  const before = fs.readFileSync(abs, 'utf8');
  const writer = createWriter({ root, dataDir: tmp(), allowSaves: true, quietMs: 0 });
  const results = await Promise.all(lines.map((raw, i) => writer.setTask({ rel, line: i + 5, raw, done: true })));
  assert.deepStrictEqual([...new Set(results.map((r) => r.status))], ['saved']);
  assert.strictEqual(fs.readFileSync(abs, 'utf8'), before.replaceAll('- [ ]', '- [x]'));
});

test('the same save sent twice is applied once', async () => {
  const { root, rel, lines } = many(1);
  const writer = createWriter({ root, dataDir: tmp(), allowSaves: true, quietMs: 0 });
  const [a, b] = await Promise.all([1, 2].map(() => writer.setTask({ rel, line: 5, raw: lines[0], done: true })));
  assert.deepStrictEqual([a.status, b.status], ['saved', 'already']);
});

test('a full disk, a locked file or a vanishing note leaves the original and no temporary file', async () => {
  for (const [code, status] of [['ENOSPC', 'error'], ['EPERM', 'busy'], ['EIO', 'error'], ['ENOENT', 'missing']]) {
    const { root, rel, abs, lines } = many(1);
    const before = fs.readFileSync(abs);
    const rename = async () => { throw Object.assign(new Error(code), { code }); };
    const writer = createWriter({ root, dataDir: tmp(), allowSaves: true, quietMs: 0, rename });
    const r = await writer.setTask({ rel, line: 5, raw: lines[0], done: true });
    assert.strictEqual(r.status, status, code);
    assert.ok(fs.readFileSync(abs).equals(before), code);
    assert.deepStrictEqual(fs.readdirSync(path.dirname(abs)), ['list.md'], code);
  }
});

test('if the backup cannot be written, the note is not touched', async () => {
  const { root, rel, abs, lines } = many(1);
  const before = fs.readFileSync(abs);
  const dataDir = tmp();
  fs.writeFileSync(path.join(dataDir, 'backups'), 'a file where the folder should be');
  const writer = createWriter({ root, dataDir, allowSaves: true, quietMs: 0 });
  assert.strictEqual((await writer.setTask({ rel, line: 5, raw: lines[0], done: true })).status, 'error');
  assert.ok(fs.readFileSync(abs).equals(before));
});

test('scans keep working while notes are rewritten and removed underneath them', async () => {
  const root = makeSampleVault(tmp(), { extraJobs: 5, logsPerJob: 10 });
  const vault = createVault(root);
  const logs = path.join(root, 'Jobs/Active/Maple Ridge/Logs');
  for (let i = 0; i < 60; i++) {
    const scan = vault.scan();
    const file = path.join(logs, `churn ${i % 5}.md`);
    if (i % 3 === 2) fs.rmSync(file, { force: true });
    else fs.writeFileSync(file, `## Action Items\n- [ ] churn ${i}\n`);
    const snap = await scan;
    assert.ok(snap.available);
    assert.ok(snap.jobs.length >= 4);
  }
});

test('restore will not write through a folder that was swapped for a link', { skip: process.platform === 'win32' }, async () => {
  const { root, rel, lines } = many(1);
  const writer = createWriter({ root, dataDir: tmp(), allowSaves: true, quietMs: 0 });
  await writer.setTask({ rel, line: 5, raw: lines[0], done: true });
  const outside = tmp();
  fs.rmSync(path.join(root, 'Jobs/Active/J/Logs'), { recursive: true });
  fs.symlinkSync(outside, path.join(root, 'Jobs/Active/J/Logs'));
  assert.throws(() => writer.restore(writer.listBackups()[0].id), /not a normal/);
  assert.deepStrictEqual(fs.readdirSync(outside), []);
});
