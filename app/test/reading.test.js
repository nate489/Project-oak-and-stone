'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { parseFrontmatter } = require('../lib/frontmatter');
const { parseNote } = require('../lib/notes');
const { todayIn, addDays } = require('../lib/dates');
const { createVault } = require('../lib/vault');
const { buildDesk, search, eventKind } = require('../lib/model');
const { makeSampleVault } = require('../sample/make-sample-vault');

const TODAY = '2026-12-10';
const CFG = { employees: [{ name: 'Amos' }, { name: 'Zack' }], nameAliases: { Dad: 'Amos' } };
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'oak-'));
const sample = (opts) => makeSampleVault(tmp(), { today: TODAY, ...opts });
const all = { person: '', category: '', job: '' };

test('frontmatter keeps dates as text and reads quoted, list and block values', () => {
  const { data, error } = parseFrontmatter([
    '---', 'date: 2026-12-04', 'title: "A: \\"quoted\\" # not a comment"', "who: 'O''Neil'",
    'people: ["Mike (framer)", "Owner, Jr"]', 'tags:', '  - a', '  - b', 'allDay: false', 'budget:',
    'note: |', '  line one', '  line two', 'folded: >', '  one', '  two', 'plain: value # comment', '---', 'body',
  ].join('\n'));
  assert.strictEqual(error, null);
  assert.strictEqual(data.date, '2026-12-04');
  assert.strictEqual(data.title, 'A: "quoted" # not a comment');
  assert.strictEqual(data.who, "O'Neil");
  assert.deepStrictEqual(data.people, ['Mike (framer)', 'Owner, Jr']);
  assert.deepStrictEqual(data.tags, ['a', 'b']);
  assert.strictEqual(data.allDay, false);
  assert.strictEqual(data.budget, '');
  assert.strictEqual(data.note, 'line one\nline two');
  assert.strictEqual(data.folded, 'one two');
  assert.strictEqual(data.plain, 'value');
});

test('frontmatter reports a missing closing fence and ignores prototype keys', () => {
  assert.match(parseFrontmatter('---\ntype: log\n').error, /closed/);
  const { data } = parseFrontmatter('---\n__proto__: x\nconstructor: y\n---\n');
  assert.strictEqual(Object.getPrototypeOf(data), null);
});

test('action items are read only under Action Items, with line numbers and exact text', () => {
  const text = '---\ntype: log\n---\n# T\n- [ ] not an action\n## Action Items\n- [ ] Call Mike [kind:: call]\n      [phone:: 479-555-0100] [owner:: Dad]\n- [X] Done thing [due:: 2026-12-01]\n```\n- [ ] in code\n```\n## Source\n- [ ] also not\n';
  const n = parseNote(text);
  assert.strictEqual(n.items.length, 2);
  assert.deepStrictEqual(
    [n.items[0].line, n.items[0].raw, n.items[0].text, n.items[0].done, n.items[0].fields.phone, n.items[0].fields.owner],
    [7, '- [ ] Call Mike [kind:: call]', 'Call Mike', false, '479-555-0100', 'Dad']);
  assert.deepStrictEqual([n.items[1].done, n.items[1].fields.due], [true, '2026-12-01']);
});

test('today follows Central time across midnight and daylight saving', () => {
  assert.strictEqual(todayIn('America/Chicago', new Date('2026-12-10T05:59:00Z')), '2026-12-09');
  assert.strictEqual(todayIn('America/Chicago', new Date('2026-12-10T06:00:00Z')), '2026-12-10');
  assert.strictEqual(todayIn('America/Chicago', new Date('2027-07-01T05:00:00Z')), '2027-07-01');
  assert.strictEqual(addDays('2027-03-13', 1), '2027-03-14');
  assert.strictEqual(addDays('2026-12-31', 1), '2027-01-01');
});

test('vault scan finds jobs by stage and skips templates and rulebook', async () => {
  const snap = await createVault(sample()).scan();
  assert.deepStrictEqual(snap.jobs.map((j) => `${j.stage}:${j.name}`).sort(),
    ['active:Cedar Court', 'active:Maple Ridge', 'finished:Elm Street', 'pre-construction:Birch Lane']);
  assert.ok(!snap.logs.some((l) => l.items.some((i) => /template box/.test(i.text))));
  assert.strictEqual(snap.events.length, 3);
  assert.strictEqual(snap.emails.length, 2);
});

test('malformed notes are reported, never silently dropped', async () => {
  const snap = await createVault(sample()).scan();
  const broken = snap.logs.find((l) => /Broken frontmatter/.test(l.rel));
  assert.ok(broken, 'broken note is still listed');
  assert.ok(snap.warnings.some((w) => /Broken frontmatter/.test(w.rel)));
  assert.strictEqual(broken.items.length, 1);
});

test('My Desk buckets by due date, applies aliases and hides finished jobs', async () => {
  const snap = await createVault(sample()).scan();
  const desk = buildDesk(snap, CFG, all, TODAY);
  const texts = (a) => a.map((i) => i.text);
  assert.deepStrictEqual(texts(desk.overdue), ['Order roof trusses']);
  assert.ok(texts(desk.week).includes('Confirm rough-in date'));
  assert.ok(texts(desk.week).includes('Send revised estimate'), 'exactly +7 days is this week');
  assert.ok(!texts(desk.week).some((t) => /Call Mike/.test(t)), 'calls are listed separately');
  assert.strictEqual(desk.calls.length, 1);
  assert.ok(texts(desk.later).includes('Order water heater'));
  assert.ok(texts(desk.later).includes('Pick porch stain colour'));
  assert.ok(!JSON.stringify(desk).includes('Old item that must not appear'));
  assert.strictEqual(desk.overdue[0].owner, 'Amos');
  assert.strictEqual(desk.emails.length, 1);
});

test('person and job filters narrow every list', async () => {
  const snap = await createVault(sample()).scan();
  const zack = buildDesk(snap, CFG, { ...all, person: 'Zack' }, TODAY);
  assert.strictEqual(zack.overdue.length, 0);
  assert.strictEqual(zack.calls.length, 1);
  assert.strictEqual(zack.emails.length, 0);
  const cedar = buildDesk(snap, CFG, { ...all, job: 'Cedar Court' }, TODAY);
  assert.ok([...cedar.week, ...cedar.later, ...cedar.events].every((x) => x.job === 'Cedar Court'));
  const pre = buildDesk(snap, CFG, { ...all, category: 'pre-construction' }, TODAY);
  assert.deepStrictEqual(pre.week.map((i) => i.job), ['Birch Lane']);
});

test('search matches title, summary, people and body, and can be limited to meetings', async () => {
  const snap = await createVault(sample()).scan();
  assert.ok(search(snap, CFG, all, { q: 'shingle', type: 'all' }).length >= 4);
  assert.ok(search(snap, CFG, all, { q: 'plumber', type: 'meeting' }).length === 0);
  assert.strictEqual(search(snap, CFG, all, { q: 'plumber', type: 'all' }).length, 1);
  assert.ok(search(snap, CFG, all, { q: '', type: 'meeting', from: addDays(TODAY, -1) }).every((l) => l.date >= addDays(TODAY, -1)));
});

test('event kinds come from the title', () => {
  assert.strictEqual(eventKind('Maple – Framing inspection'), 'inspection');
  assert.strictEqual(eventKind('Cedar – Lumber delivery'), 'delivery');
  assert.strictEqual(eventKind('Birch – Client meeting'), 'meeting');
  assert.strictEqual(eventKind('Birch – Pour footings'), 'other');
});

test('conflicted copies are flagged, left alone and not counted twice', async () => {
  const root = sample();
  const dir = path.join(root, 'Jobs/Active/Cedar Court/Logs');
  const name = fs.readdirSync(dir).find((f) => /Plumber/.test(f));
  const copy = name.replace(/\.md$/, '-DESKTOP-7QK2.md');
  fs.copyFileSync(path.join(dir, name), path.join(dir, copy));
  const snap = await createVault(root).scan();
  assert.strictEqual(snap.conflicts.length, 1);
  const logs = snap.logs.filter((l) => /Plumber/.test(l.rel));
  assert.strictEqual(logs.length, 2);
  assert.ok(logs.every((l) => l.conflicted), 'both versions are locked until a person decides');
  assert.strictEqual(buildDesk(snap, CFG, all, TODAY).week.filter((i) => i.text === 'Confirm rough-in date').length, 1);
});

test('duplicate job names across stages are reported', async () => {
  const root = sample();
  fs.mkdirSync(path.join(root, 'Jobs/Finished/Cedar Court'), { recursive: true });
  const snap = await createVault(root).scan();
  assert.ok(snap.warnings.some((w) => /more than one stage/.test(w.message)));
});

test('symbolic links inside the vault are not followed', async () => {
  const root = sample();
  const outside = tmp();
  fs.writeFileSync(path.join(outside, 'secret.md'), '---\ntype: log\n---\nsecret-token\n');
  fs.symlinkSync(outside, path.join(root, 'Jobs/Active/Maple Ridge/Logs/linked'), 'junction');
  // Windows needs extra rights for a link to a single file; the folder link above is still checked.
  try { fs.symlinkSync(path.join(outside, 'secret.md'), path.join(root, 'Jobs/Active/Maple Ridge/Logs/link.md')); } catch (e) { if (e.code !== 'EPERM') throw e; }
  const snap = await createVault(root).scan();
  assert.ok(!JSON.stringify(snap.logs).includes('secret-token'));
  assert.ok(snap.warnings.some((w) => /link/i.test(w.message)));
});

test('a missing vault is reported instead of crashing, and a new job appears on rescan', async () => {
  const gone = await createVault(path.join(tmp(), 'nope')).scan();
  assert.strictEqual(gone.available, false);
  const root = sample();
  const vault = createVault(root);
  const a = await vault.scan();
  fs.mkdirSync(path.join(root, 'Jobs/Active/New House'), { recursive: true });
  const b = await vault.scan();
  assert.notStrictEqual(a.version, b.version);
  assert.ok(b.jobs.some((j) => j.name === 'New House'));
});
