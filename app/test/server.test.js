'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');
const { createApp } = require('../lib/server');
const { loadConfig } = require('../lib/config');
const { renderMarkdown } = require('../web/markdown');
const { makeSampleVault } = require('../sample/make-sample-vault');
const { todayIn } = require('../lib/dates');

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'oak-'));

async function start(overrides = {}) {
  const root = makeSampleVault(tmp(), { today: todayIn('America/Chicago') });
  const dataDir = tmp();
  const file = path.join(dataDir, 'config.json');
  fs.writeFileSync(file, JSON.stringify({
    vaultPath: root, port: 0, requireKey: false, employee: 'Amos', allowSaves: true, quietSeconds: 0,
    employees: [{ name: 'Amos', email: 'amos@example.com' }, { name: 'Zack', email: 'zack@example.com' }], ...overrides,
  }));
  const app = createApp(loadConfig(file, { allowAnyPort: true }));
  await new Promise((r) => app.server.listen(0, '127.0.0.1', r));
  const port = app.server.address().port;
  const request = (url, { method = 'GET', headers = {}, body } = {}) => new Promise((resolve, reject) => {
    const req = http.request({ host: '127.0.0.1', port, path: url, method, headers: { host: `127.0.0.1:${port}`, ...headers } }, (res) => {
      let text = '';
      res.setEncoding('utf8');
      res.on('data', (c) => { text += c; });
      res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, text }));
    });
    req.on('error', reject);
    req.end(body);
  });
  const token = async () => /name="oak-token" content="([^"]+)"/.exec((await request('/')).text)[1];
  const origin = `http://127.0.0.1:${port}`;
  const post = async (url, data, extra = {}) => request(url, {
    method: 'POST', body: typeof data === 'string' ? data : JSON.stringify(data),
    headers: { 'content-type': 'application/json', origin, 'x-oak-token': await token(), ...extra },
  });
  return { app, root, dataDir, port, request, post, token, origin, close: () => app.close() };
}

test('every page renders with strict security headers and no inline script or style', async () => {
  const s = await start();
  for (const url of ['/', '/calendar', '/meetings', '/meetings?type=all&q=shingle', '/emails', '/settings', '/job?name=Maple%20Ridge',
    '/job?name=Maple%20Ridge&tab=actions', '/job?name=Maple%20Ridge&tab=meetings', '/job?name=Maple%20Ridge&tab=calendar',
    '/job?name=Cedar%20Court&tab=files', '/job?name=Elm%20Street', '/?person=Zack&category=active', '/calendar?month=2027-03&day=2027-03-14']) {
    const r = await s.request(url);
    assert.strictEqual(r.status, 200, url);
    assert.match(r.headers['content-security-policy'], /default-src 'none'/);
    assert.strictEqual(r.headers['x-content-type-options'], 'nosniff');
    assert.strictEqual(r.headers['access-control-allow-origin'], undefined);
    assert.ok(!/<script(?![^>]*src=)/i.test(r.text), `inline script on ${url}`);
    assert.ok(!/ style="| on[a-z]+="/i.test(r.text), `inline style or handler on ${url}`);
  }
  await s.close();
});

test('hostile note text is shown as text, never as markup or a script link', async () => {
  const s = await start();
  const list = await s.request('/meetings');
  assert.ok(list.text.includes('&lt;script&gt;alert(1)&lt;/script&gt;'));
  const rel = /href="\/note\?rel=([^"&]*Hostile[^"&]*)/.exec(list.text)[1];
  const note = await s.request(`/note?rel=${rel}`);
  assert.ok(!note.text.includes('<img src=x'));
  assert.ok(!/href="javascript:/i.test(note.text));
  await s.close();
});

test('markdown renders structure but only web links', () => {
  const out = renderMarkdown('### H\n- **bold** and `code`\n[ok](https://example.com/a?b=1&c=2)\n[no](javascript:alert(1))\n<b>x</b>\n```\n<i>\n```').toString();
  assert.match(out, /<strong>bold<\/strong>/);
  assert.match(out, /href="https:\/\/example\.com\/a\?b=1&amp;c=2"/);
  assert.ok(!/javascript:alert\(1\)"/.test(out));
  assert.ok(out.includes('&lt;b&gt;x&lt;/b&gt;') && out.includes('&lt;i&gt;'));
});

test('only this computer, by its own address, is answered', async () => {
  const s = await start();
  for (const host of ['evil.example', `evil.example:${s.port}`, `192.168.1.5:${s.port}`, '127.0.0.1:1']) {
    assert.strictEqual((await s.request('/', { headers: { host } })).status, 421, host);
  }
  assert.strictEqual((await s.request('/', { headers: { host: `localhost:${s.port}` } })).status, 200);
  assert.strictEqual(s.app.host, '127.0.0.1');
  await s.close();
});

test('only listed files and pages are served', async () => {
  const s = await start();
  for (const url of ['/public/../server.js', '/public/%2e%2e%2fpackage.json', '/server.js', '/config.json', '/note?rel=../config.json',
    '/note?rel=Company/Claude%20Instructions.md', '/job?name=..']) {
    assert.strictEqual((await s.request(url)).status, 404, url);
  }
  await s.close();
});

test('saves need the page token, our origin, JSON and a small body', async () => {
  const s = await start();
  const body = { rel: 'Jobs/Active/x/Logs/y.md', line: 1, raw: '- [ ] a', done: true };
  assert.strictEqual((await s.post('/api/task', body, { 'x-oak-token': 'wrong' })).status, 403);
  assert.strictEqual((await s.post('/api/task', body, { origin: 'http://evil.example' })).status, 403);
  assert.strictEqual((await s.post('/api/task', body, { origin: 'null' })).status, 403);
  assert.strictEqual((await s.post('/api/task', body, { 'content-type': 'text/plain' })).status, 415);
  assert.strictEqual((await s.post('/api/task', '{nope')).status, 400);
  assert.strictEqual((await s.post('/api/task', '[]')).status, 400);
  assert.strictEqual((await s.post('/api/task', 'x'.repeat(40000))).status, 413);
  assert.strictEqual((await s.request('/api/task')).status, 404);
  assert.strictEqual((await s.request('/', { method: 'PUT' })).status, 405);
  await s.close();
});

test('a task is ticked from the page data, and the change shows up as a new version', async () => {
  const s = await start();
  const desk = await s.request('/');
  const m = /data-task data-rel="([^"]+)" data-line="(\d+)" data-raw="([^"]+)"/.exec(desk.text);
  const un = (v) => v.replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&');
  const v1 = JSON.parse((await s.request('/api/version')).text).version;
  const r = await s.post('/api/task', { rel: un(m[1]), line: Number(m[2]), raw: un(m[3]), done: true });
  assert.strictEqual(JSON.parse(r.text).status, 'saved', r.text);
  const v2 = JSON.parse((await s.request('/api/version')).text).version;
  assert.notStrictEqual(v1, v2);
  await s.close();
});

test('view-only mode shows no tick boxes and refuses saves', async () => {
  const s = await start({ allowSaves: false });
  const desk = await s.request('/');
  assert.ok(!desk.text.includes('data-task '));
  assert.match(desk.text, /View only/);
  const r = await s.post('/api/email', { rel: 'Jobs/Active/x/Outreach/y.md', from: 'pending', to: 'sent' });
  assert.strictEqual(JSON.parse(r.text).status, 'readonly');
  await s.close();
});

test('Edit and send opens a filled Gmail compose for this computer\'s person', async () => {
  const s = await start({ employee: 'Zack' });
  const r = await s.request('/emails');
  assert.match(r.text, /https:\/\/mail\.google\.com\/mail\/\?authuser=zack%40example\.com&amp;view=cm&amp;fs=1&amp;to=sarah%40example\.com&amp;su=Window\+delivery\+date/);
  assert.match(r.text, /not checked with Gmail/i);
  await s.close();
});

test('a missing vault shows a plain explanation and the server stays up', async () => {
  const s = await start();
  fs.renameSync(s.root, s.root + '-away');
  const r = await s.request('/');
  assert.strictEqual(r.status, 200);
  assert.match(r.text, /cannot find the vault/i);
  assert.strictEqual(JSON.parse((await s.request('/api/health')).text).vault, false);
  fs.renameSync(s.root + '-away', s.root);
  await s.close();
});

test('a broken configuration is explained instead of crashing', async () => {
  const dir = tmp();
  fs.writeFileSync(path.join(dir, 'config.json'), '{ not json');
  const cfg = loadConfig(path.join(dir, 'config.json'));
  assert.ok(cfg.problems.length);
  assert.strictEqual(cfg.allowSaves, false);
  fs.writeFileSync(path.join(dir, 'config.json'), JSON.stringify({ vaultPath: dir, port: 80, allowSaves: 'yes', timeZone: 'Mars/Base' }));
  const c2 = loadConfig(path.join(dir, 'config.json'));
  assert.strictEqual(c2.allowSaves, false);
  assert.strictEqual(c2.port, 3210);
  assert.strictEqual(c2.timeZone, 'America/Chicago');
  assert.ok(c2.problems.length >= 3);
});

test('very long lists are cut off with a note, while the counts stay true', async () => {
  const s = await start();
  const lines = Array.from({ length: 250 }, (_, i) => `- [ ] bulk item ${i}`).join('\n');
  fs.writeFileSync(path.join(s.root, 'Jobs/Active/Maple Ridge/Logs/bulk.md'), `## Action Items\n${lines}\n`);
  const r = await s.request('/job?name=Maple%20Ridge&tab=actions');
  assert.match(r.text, /Showing the first 100 of \d{3}/);
  assert.ok((r.text.match(/data-task /g) || []).length <= 200);
  await s.close();
});

test('every page links to feedback, which addresses Green Automations and carries no vault content', async () => {
  const s = await start();
  assert.match((await s.request('/calendar')).text, /href="\/feedback\?from=calendar"/);
  const r = await s.request('/feedback?from=calendar');
  assert.strictEqual(r.status, 200);
  assert.match(r.text, /data-feedback data-to="nate@greenautomationsar\.com"/);
  assert.match(r.text, /data-page="Calendar"/);
  const bad = await s.request('/feedback?from=<script>');
  assert.match(bad.text, /data-page="Not said"/);
  assert.ok(!/Maple Ridge|Sarah Sample/.test(r.text.split('<main')[1].split('</main>')[0]), 'no job or client names on the form');
  await s.close();
});
