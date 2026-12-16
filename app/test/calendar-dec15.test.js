'use strict';
// Regression tests, QA pass 2026-12-15 (Charles): event time order, weekly repeating events.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');
const { createVault } = require('../lib/vault');
const { buildDesk, events } = require('../lib/model');
const { addDays } = require('../lib/dates');
const { createApp } = require('../lib/server');
const { loadConfig } = require('../lib/config');

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'oak-cal-'));
const put = (root, rel, text) => { fs.mkdirSync(path.dirname(path.join(root, rel)), { recursive: true }); fs.writeFileSync(path.join(root, rel), text); };
const CFG = { nameAliases: {} };
const ALL = { person: '', category: '', job: '' };
const today = new Date().toISOString().slice(0, 10);
const vault = () => { const root = tmp(); put(root, 'Jobs/Active/Maple Ridge/Maple Ridge.md', '# Maple Ridge\n'); return root; };
const ev = (root, name, fm) => put(root, 'Calendar/' + name + '.md', '---\n' + fm + '\n---\nDetails.\n');

test('timed events on one day are listed by clock time, whatever the time format', async () => {
  const root = vault();
  const day = addDays(today, 3);
  ev(root, 'a', 'title: Ten\ndate: ' + day + '\nstartTime: "10:00 AM"');
  ev(root, 'b', 'title: Nine\ndate: ' + day + '\nstartTime: "9:00 AM"');
  ev(root, 'c', 'title: OnePM\ndate: ' + day + '\nstartTime: "1:00 PM"');
  ev(root, 'd', 'title: Eight\ndate: ' + day + '\nstartTime: "8:00"');
  ev(root, 'e', 'title: Noon\ndate: ' + day + '\nstartTime: "12:00 PM"');
  ev(root, 'f', 'title: Late\ndate: ' + day + '\nstartTime: "13:30:00"');
  ev(root, 'g', 'title: AllDay\ndate: ' + day + '\nallDay: true');
  const snap = await createVault(root).scan();
  assert.deepStrictEqual(events(snap, CFG, ALL).map((e) => e.title), ['AllDay', 'Eight', 'Nine', 'Ten', 'Noon', 'OnePM', 'Late']);
});

test('a weekly repeating event appears on its days, within its start and (excluded) end day', async () => {
  const root = vault();
  const start = addDays(today, 1);
  const end = addDays(today, 22); // three weeks
  ev(root, 'w', 'title: Site meeting\ntype: recurring\ndaysOfWeek: [M, W, F]\nstartRecur: ' + start + '\nendRecur: ' + end + '\nallDay: false\nstartTime: "07:30"\nendTime: "08:00"\njob: Maple Ridge');
  const snap = await createVault(root).scan();
  const got = events(snap, CFG, ALL).filter((e) => e.title === 'Site meeting');
  const want = [];
  for (let d = start; d < end; d = addDays(d, 1)) if ([1, 3, 5].includes(new Date(d + 'T12:00:00Z').getUTCDay())) want.push(d);
  assert.deepStrictEqual(got.map((e) => e.date), want);
  assert.ok(got.every((e) => e.repeat === 'Every Mon, Wed, Fri' && e.start === '07:30'));
  assert.strictEqual(snap.warnings.length, 0, JSON.stringify(snap.warnings));
  const desk = buildDesk(snap, CFG, ALL, today);
  assert.ok(desk.events.some((e) => e.title === 'Site meeting'), 'shown on My Desk');
});

test('repeating events without an end are bounded; a rule-based one says it is not shown', async () => {
  const root = vault();
  ev(root, 'daily', 'title: Standup\ntype: recurring\ndaysOfWeek: [U, M, T, W, R, F, S]\nallDay: true');
  ev(root, 'rule', 'title: Monthly\ntype: rrule\nstartDate: ' + today + '\nrrule: "FREQ=MONTHLY"\nskipDates: []\nallDay: true');
  ev(root, 'none', 'title: Nothing\ntype: recurring\ndaysOfWeek: []\nallDay: true');
  const snap = await createVault(root).scan();
  const n = snap.events.filter((e) => e.title === 'Standup').length;
  assert.ok(n > 300 && n < 500, String(n));
  assert.match(snap.warnings.find((w) => w.rel === 'Calendar/rule.md').message, /repeating event .*Obsidian/);
  assert.match(snap.warnings.find((w) => w.rel === 'Calendar/none.md').message, /no days of the week/);
});

test('the calendar and the event page show a repeating event', async () => {
  const root = vault();
  const start = addDays(today, -1);
  ev(root, 'w', 'title: Weekly walk\ntype: recurring\ndaysOfWeek: [T]\nstartRecur: ' + start + '\nallDay: true\njob: Maple Ridge');
  const dir = tmp();
  put(dir, 'config.json', JSON.stringify({ vaultPath: root, port: 0, requireKey: false }));
  const app = createApp(loadConfig(path.join(dir, 'config.json'), { allowAnyPort: true }));
  await new Promise((r) => app.server.listen(0, '127.0.0.1', r));
  const get = (p) => new Promise((resolve) => http.get({ host: '127.0.0.1', port: app.server.address().port, path: p }, (res) => { let t = ''; res.on('data', (c) => { t += c; }); res.on('end', () => resolve([res.statusCode, t])); }));
  const [s1, cal] = await get('/calendar');
  const [s2, note] = await get('/note?rel=' + encodeURIComponent('Calendar/w.md'));
  await app.close();
  assert.strictEqual(s1, 200);
  assert.ok(cal.includes('Weekly walk'));
  assert.strictEqual(s2, 200);
  assert.ok(note.includes('Every Tue'));
});

test('lists of what is coming up show a repeating event once, so other events are not crowded out', async () => {
  const root = vault();
  ev(root, 'daily', 'title: Standup\ntype: recurring\ndaysOfWeek: [U, M, T, W, R, F, S]\nallDay: true\njob: Maple Ridge');
  for (let i = 1; i <= 6; i++) ev(root, 'one' + i, 'title: One-off ' + i + '\ndate: ' + addDays(today, i * 2) + '\njob: Maple Ridge');
  const snap = await createVault(root).scan();
  const desk = buildDesk(snap, CFG, ALL, today);
  assert.strictEqual(desk.events.filter((e) => e.title === 'Standup').length, 1);
  assert.strictEqual(desk.events.filter((e) => /One-off/.test(e.title)).length, 6);
});
