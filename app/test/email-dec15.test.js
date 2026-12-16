'use strict';
// Regression tests, QA pass 2026-12-15 (Charles): emails with no usable status or no draft text.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');
const { createApp } = require('../lib/server');
const { loadConfig } = require('../lib/config');

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'oak-mail-'));
const put = (root, rel, text) => { fs.mkdirSync(path.dirname(path.join(root, rel)), { recursive: true }); fs.writeFileSync(path.join(root, rel), text); };

async function pages(files, paths) {
  const root = tmp();
  put(root, 'Jobs/Active/Maple Ridge/Maple Ridge.md', '# Maple Ridge\n');
  for (const [name, text] of Object.entries(files)) put(root, 'Jobs/Active/Maple Ridge/Outreach/' + name, text);
  const dir = tmp();
  put(dir, 'config.json', JSON.stringify({ vaultPath: root, port: 0, requireKey: false, allowSaves: true }));
  const app = createApp(loadConfig(path.join(dir, 'config.json'), { allowAnyPort: true }));
  await new Promise((r) => app.server.listen(0, '127.0.0.1', r));
  const get = (p) => new Promise((resolve) => http.get({ host: '127.0.0.1', port: app.server.address().port, path: p }, (res) => { let t = ''; res.on('data', (c) => { t += c; }); res.on('end', () => resolve(t)); }));
  const out = [];
  for (const p of paths) out.push(await get(p));
  await app.close();
  return out;
}

test('an email with a missing or unknown status is still listed, with what to fix', async () => {
  const [page] = await pages({
    'a.md': '---\nsubject: No status here\nto_email: a@example.com\n---\n## Draft\nHi\n',
    'b.md': '---\nstatus: draft\nsubject: Odd status here\nto_email: b@example.com\n---\n## Draft\nHi\n',
  }, ['/emails']);
  assert.ok(page.includes('No status here') && page.includes('Odd status here'));
  assert.match(page, /Status not recognised/);
  assert.ok(!/data-email[^>]*data-rel="[^"]*\/(a|b)\.md"/.test(page), 'no status buttons for them');
});

test('a pending email without "## Draft" text offers no empty Gmail draft but can still be denied', async () => {
  const [page] = await pages({ 'c.md': '---\nstatus: pending\nsubject: Nothing written\nto_email: c@example.com\n---\nOnly notes\n' }, ['/emails']);
  const card = /Nothing written[\s\S]*?<\/li>/.exec(page)[0];
  assert.ok(!card.includes('mail.google.com'));
  assert.ok(!card.includes('data-copy'));
  assert.match(card, /No “## Draft” section/);
  assert.match(card, /data-to="denied"/);
});

test('a normal pending email keeps its Gmail, copy and status buttons', async () => {
  const [page] = await pages({ 'd.md': '---\nstatus: pending\nsubject: Normal one\nto_email: d@example.com\n---\n## Draft\nHello\n' }, ['/emails']);
  const card = /Normal one[\s\S]*?<\/li>/.exec(page)[0];
  assert.ok(card.includes('mail.google.com') && card.includes('data-copy') && card.includes('data-to="sent"'));
  assert.ok(!page.includes('Status not recognised'));
});
