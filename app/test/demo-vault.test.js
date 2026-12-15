'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { createDemoVault, validVault, selectSettings } = require('../scripts/demo-vault');
const { loadConfig } = require('../lib/config');
const { install, paths } = require('../scripts/install');

function fixture(t) {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'oak-demo-test-'));
  t.after(() => fs.rmSync(home, { recursive: true, force: true }));
  return home;
}

test('demo creates a populated new local vault without folder picker or customer files', async (t) => {
  const home = fixture(t);
  const replies = ['2', '2'];
  const result = await selectSettings(home, { ask: async () => replies.shift(), pick: () => assert.fail('demo should never open a picker'), say: () => {} });
  assert.equal(result.demoMode, true);
  assert.equal(result.employee, 'Zack');
  assert.ok(validVault(result.vaultPath));
  assert.ok(fs.readdirSync(path.join(result.vaultPath, 'Calendar')).length);
  assert.ok(fs.existsSync(path.join(result.vaultPath, 'Jobs', 'Active', 'Maple Ridge', 'Maple Ridge.md')));
  const again = createDemoVault(home);
  assert.notEqual(again, result.vaultPath);
  assert.ok(validVault(result.vaultPath));
});

test('company setup rejects canceled or incorrect folders without creating a demo', async (t) => {
  const home = fixture(t);
  for (const selection of ['', home]) {
    const replies = ['1', '1'];
    await assert.rejects(selectSettings(home, { ask: async () => replies.shift(), pick: () => selection }), /does not look like the vault/);
  }
  assert.deepEqual(fs.readdirSync(home), []);
});

test('demo installer persists sample vault and disables writes even if config is edited', (t) => {
  const home = fixture(t);
  const platform = 'darwin';
  const vaultPath = createDemoVault(paths(home, platform).data);
  const result = install({ source: path.resolve(__dirname, '..'), home, platform, activate: false, vaultPath, employee: 'Amos', demoMode: true });
  const raw = JSON.parse(fs.readFileSync(result.config));
  assert.equal(raw.demoMode, true);
  assert.equal(raw.vaultPath, vaultPath);
  raw.allowSaves = true; raw.requireKey = false;
  fs.writeFileSync(result.config, JSON.stringify(raw));
  const cfg = loadConfig(result.config);
  assert.equal(cfg.allowSaves, false);
  assert.equal(cfg.requireKey, true);
});

test('switching existing company settings to demo keeps the original settings and disables saving', (t) => {
  const home = fixture(t);
  const platform = 'darwin';
  const opts = { source: path.resolve(__dirname, '..'), home, platform, activate: false };
  const company = path.join(home, 'company');
  fs.mkdirSync(path.join(company, 'Jobs'), { recursive: true });
  fs.mkdirSync(path.join(company, 'Calendar'));
  const first = install({ ...opts, vaultPath: company, employee: 'Zack' });
  const old = JSON.parse(fs.readFileSync(first.config));
  old.allowSaves = true; old.employees[0].email = 'private@example.com';
  fs.writeFileSync(first.config, JSON.stringify(old));
  const demo = createDemoVault(paths(home, platform).data);
  install({ ...opts, vaultPath: demo, employee: 'Amos', demoMode: true, changeSettings: true });
  const saved = fs.readdirSync(path.dirname(first.config)).find((n) => n.startsWith('previous-settings-'));
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(path.dirname(first.config), saved, 'config.json'))), old);
  const cfg = loadConfig(first.config);
  assert.equal(cfg.vaultPath, demo);
  assert.equal(cfg.allowSaves, false);
  assert.equal(cfg.employees[0].email, '');
  assert.ok(validVault(company));
});
