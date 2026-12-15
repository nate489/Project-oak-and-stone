'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { loadConfig } = require('../lib/config');
const { connectVault } = require('../lib/connections');
const { createDemoVault } = require('../scripts/demo-vault');
const { createApp } = require('../lib/server');

function fixture(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'oak-connect-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const data = path.join(root, 'data');
  const demo = createDemoVault(data);
  const company = path.join(root, 'company');
  fs.mkdirSync(path.join(company, 'Jobs'), { recursive: true });
  fs.mkdirSync(path.join(company, 'Calendar'));
  const file = path.join(data, 'config.json');
  fs.writeFileSync(file, JSON.stringify({ vaultPath: demo, demoMode: true, employee: 'Amos', requireKey: true, allowSaves: false, port: 0 }));
  return { file, demo, company, data, cfg: loadConfig(file, { allowAnyPort: true }) };
}

test('connect existing vault preserves old settings, demo and company data, and scopes backups', (t) => {
  const f = fixture(t);
  const original = fs.readFileSync(f.file);
  assert.equal(connectVault(f.cfg, f.company), fs.realpathSync(f.company));
  const cfg = loadConfig(f.file, { allowAnyPort: true });
  assert.equal(cfg.demoMode, false); assert.equal(cfg.allowSaves, false);
  assert.equal(cfg.vaultPath, fs.realpathSync(f.company));
  assert.ok(cfg.backupDataDir.startsWith(path.join(f.data, 'vault-backups')));
  const saved = fs.readdirSync(f.data).find(n => n.startsWith('previous-settings-'));
  assert.deepEqual(fs.readFileSync(path.join(f.data, saved, 'config.json')), original);
  assert.ok(fs.existsSync(f.demo)); assert.deepEqual(fs.readdirSync(f.company).sort(), ['Calendar', 'Jobs']);
  assert.throws(() => connectVault(f.cfg, f.company), /Settings changed/);
});

test('invalid paths, internal demo and unlocked development mode are refused', (t) => {
  const f = fixture(t);
  const original = fs.readFileSync(f.file);
  for (const input of [null, 'relative', f.demo, f.data, path.join(f.company, 'Jobs')]) assert.throws(() => connectVault(f.cfg, input));
  assert.throws(() => connectVault({ ...f.cfg, requireKey: false }, f.company));
  assert.throws(() => connectVault({ ...f.cfg, allowSaves: true }, f.company));
  assert.deepEqual(fs.readFileSync(f.file), original);
});

test('connection route requires browser key, origin and page token; valid setup persists', async (t) => {
  const f = fixture(t);
  const app = createApp(f.cfg);
  await new Promise(r => app.server.listen(0, '127.0.0.1', r));
  t.after(() => app.close());
  const base = 'http://127.0.0.1:' + app.server.address().port;
  const key = fs.readFileSync(path.join(f.data, 'access.key'), 'utf8');
  const cookie = 'oak_key=' + key;
  const page = await (await fetch(base + '/settings', { headers: { cookie } })).text();
  assert.match(page, /Connect company vault/);
  const token = /name="oak-token" content="([^"]+)"/.exec(page)[1];
  const post = (headers) => fetch(base + '/api/connect-vault', { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify({ vaultPath: f.company }) });
  assert.equal((await post({ origin: base, 'x-oak-token': token })).status, 401);
  assert.equal((await post({ cookie, origin: 'http://evil.test', 'x-oak-token': token })).status, 403);
  assert.equal((await post({ cookie, origin: base, 'x-oak-token': 'wrong' })).status, 403);
  const ok = await post({ cookie, origin: base, 'x-oak-token': token });
  assert.equal(ok.status, 200); assert.equal((await ok.json()).ok, true);
  assert.equal((await post({ cookie, origin: base, 'x-oak-token': token })).status, 409);
});
