'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');
const { spawn, execFileSync } = require('child_process');
const { backoff } = require('../scripts/supervisor');
const { install, rollback, uninstall, autostartFiles } = require('../scripts/install');
const { createVault } = require('../lib/vault');
const { makeSampleVault } = require('../sample/make-sample-vault');

const APP = path.join(__dirname, '..');
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'oak-'));
const freePort = () => new Promise((r) => { const s = http.createServer().listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => r(p)); }); });
const health = (port) => new Promise((resolve) => {
  const req = http.get(`http://127.0.0.1:${port}/api/health`, (res) => { let t = ''; res.on('data', (c) => { t += c; }); res.on('end', () => { try { resolve(JSON.parse(t)); } catch { resolve(null); } }); });
  req.on('error', () => resolve(null));
  req.setTimeout(1000, () => { req.destroy(); resolve(null); });
});
const until = async (fn, ms = 15000) => { const end = Date.now() + ms; for (;;) { const v = await fn(); if (v) return v; if (Date.now() > end) throw new Error('timed out'); await new Promise((r) => setTimeout(r, 100)); } };
const alive = (pid) => { try { process.kill(pid, 0); return true; } catch { return false; } };

test('restart delay backs off and is capped', () => {
  assert.deepStrictEqual([1, 2, 3, 4, 20].map((n) => backoff(n)), [1000, 2000, 4000, 8000, 60000]);
});

test('the supervisor restarts a killed server, refuses a second copy, and stops cleanly', { timeout: 60000 }, async () => {
  const dir = tmp();
  const port = await freePort();
  const config = path.join(dir, 'config.json');
  fs.writeFileSync(config, JSON.stringify({ vaultPath: makeSampleVault(tmp()), port }));
  const start = () => spawn(process.execPath, [path.join(APP, 'scripts/supervisor.js'), config], { stdio: 'ignore' });
  const first = start();
  const pidFile = path.join(dir, 'server.pid');
  try {
    await until(() => health(port));
    const before = Number(fs.readFileSync(pidFile, 'utf8'));
    const second = start();
    const code = await new Promise((r) => second.on('exit', r));
    assert.strictEqual(code, 0, 'second supervisor leaves quietly');
    process.kill(before, 'SIGKILL');
    await until(async () => Number(fs.readFileSync(pidFile, 'utf8')) !== before && (await health(port)));
    execFileSync(process.execPath, [path.join(APP, 'scripts/supervisor.js'), config, '--stop'], { timeout: 10000 });
    await until(() => first.exitCode !== null || !alive(first.pid));
    assert.strictEqual(await health(port), null);
  } finally {
    first.kill('SIGTERM');
  }
});

test('install, update, rollback and uninstall keep settings and never touch the vault', async () => {
  const home = tmp();
  const vault = makeSampleVault(tmp());
  const before = (await createVault(vault).scan()).version;
  const opts = { home, platform: 'darwin', activate: false, node: process.execPath };
  const one = install({ ...opts, source: APP, vaultPath: vault, employee: 'Zack' });
  const cfg = JSON.parse(fs.readFileSync(one.config, 'utf8'));
  assert.strictEqual(cfg.employee, 'Zack');
  assert.strictEqual(cfg.allowSaves, false, 'saving starts off');
  assert.ok(fs.existsSync(path.join(one.root, 'versions', one.version, 'server.js')));
  assert.ok(!fs.existsSync(path.join(one.root, 'versions', one.version, 'dev-data')));

  const next = tmp();
  for (const item of ['server.js', 'package.json', 'lib', 'web', 'public', 'scripts']) fs.cpSync(path.join(APP, item), path.join(next, item), { recursive: true });
  const pkg = JSON.parse(fs.readFileSync(path.join(next, 'package.json')));
  fs.writeFileSync(path.join(next, 'package.json'), JSON.stringify({ ...pkg, version: '9.9.9' }));
  fs.writeFileSync(one.config, JSON.stringify({ ...cfg, allowSaves: true }));
  const two = install({ ...opts, source: next });
  assert.strictEqual(fs.readFileSync(path.join(two.root, 'current.txt'), 'utf8'), '9.9.9');
  assert.strictEqual(JSON.parse(fs.readFileSync(two.config)).allowSaves, true, 'an update keeps settings');
  assert.strictEqual(rollback(opts), one.version);
  assert.strictEqual(fs.readFileSync(path.join(two.root, 'current.txt'), 'utf8'), one.version);

  uninstall(opts);
  assert.ok(!fs.existsSync(two.root));
  assert.ok(fs.existsSync(one.config), 'settings and backups are left for the person to delete');
  assert.strictEqual((await createVault(vault).scan()).version, before);
});

test('install refuses a folder that is not the vault', () => {
  assert.throws(() => install({ home: tmp(), platform: 'darwin', activate: false, source: APP, vaultPath: tmp(), employee: 'Amos' }), /does not look like the vault/);
});

test('startup entries quote paths with spaces and ampersands', () => {
  const p = { launcher: 'C:\\Users\\A & B\\app\\launch.js', node: 'C:\\Program Files\\nodejs\\node.exe', config: 'C:\\Users\\A & B\\config.json', home: 'C:\\Users\\A & B', port: 3210 };
  const win = autostartFiles('win32', p);
  assert.ok(win.some((f) => f.content.includes('""C:\\Program Files\\nodejs\\node.exe"" ""C:\\Users\\A & B\\app\\launch.js""')));
  const mac = autostartFiles('darwin', { ...p, home: '/Users/a & b', launcher: '/Users/a & b/launch.js', node: '/usr/local/bin/node', config: '/Users/a & b/config.json' });
  assert.ok(mac.some((f) => f.content.includes('<string>/Users/a &amp; b/launch.js</string>')));
});
