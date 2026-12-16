'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');
const { createApp } = require('../lib/server');
const { loadConfig } = require('../lib/config');
const { createVault } = require('../lib/vault');
const { install, uninstall } = require('../scripts/install');
const { openDashboard } = require('../scripts/open');
const { makeSampleVault } = require('../sample/make-sample-vault');

const APP = path.join(__dirname, '..');
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'oak-'));

async function start() {
  const dir = tmp();
  const file = path.join(dir, 'config.json');
  fs.writeFileSync(file, JSON.stringify({ vaultPath: makeSampleVault(tmp()), port: 0, allowSaves: true }));
  const app = createApp(loadConfig(file, { allowAnyPort: true }));
  await new Promise((r) => app.server.listen(0, '127.0.0.1', r));
  const port = app.server.address().port;
  const get = (url, headers = {}, method = 'GET') => new Promise((resolve, reject) => {
    const req = http.request({ host: '127.0.0.1', port, path: url, method, headers }, (res) => { let t = ''; res.on('data', (c) => { t += c; }); res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, text: t })); });
    req.on('error', reject);
    req.end(method === 'POST' ? '{}' : undefined);
  });
  return { app, dir, file, port, get };
}

test('without the desktop icon\'s key, nothing from the vault is shown or changed', async () => {
  const s = await start();
  const key = fs.readFileSync(path.join(s.dir, 'access.key'), 'utf8');
  assert.match(key, /^[0-9a-f]{48}$/);
  for (const url of ['/', '/job?name=Maple%20Ridge', '/meetings', '/api/version', '/open?key=wrong']) {
    const r = await s.get(url);
    assert.strictEqual(r.status, 401, url);
    assert.ok(!r.text.includes('Maple Ridge') && !r.text.includes('oak-token'), url);
  }
  assert.strictEqual((await s.get('/api/task', { origin: `http://127.0.0.1:${s.port}`, 'content-type': 'application/json' }, 'POST')).status, 401);
  assert.strictEqual((await s.get('/api/health')).status, 200);

  const opened = await s.get(`/open?key=${key}`);
  assert.strictEqual(opened.status, 303);
  const cookie = opened.headers['set-cookie'][0];
  assert.match(cookie, /HttpOnly/);
  assert.match(cookie, /SameSite=Strict/);
  const page = await s.get('/', { cookie: `other=1; ${cookie.split(';')[0]}` });
  assert.strictEqual(page.status, 200);
  assert.ok(page.text.includes('Maple Ridge') && !page.text.includes(key));
  await s.app.close();
});

test('the desktop icon opens with the key only when our own dashboard answers', async () => {
  const s = await start();
  const seen = [];
  const config = path.join(s.dir, 'live.json');
  fs.writeFileSync(config, JSON.stringify({ vaultPath: s.dir, port: s.port }));
  await openDashboard({ configFile: config, browse: (u) => seen.push(u), kick: () => {}, tries: 3 });
  assert.match(seen[0], new RegExp(`^http://127\\.0\\.0\\.1:${s.port}/open\\?key=[0-9a-f]{48}$`));
  await s.app.close();

  const other = http.createServer((q, r) => r.end('{"app":"something else"}'));
  await new Promise((r) => other.listen(s.port, '127.0.0.1', r));
  let kicked = 0;
  await openDashboard({ configFile: config, browse: (u) => seen.push(u), kick: () => { kicked++; }, tries: 2 });
  assert.strictEqual(seen[1], `http://127.0.0.1:${s.port}/`, 'the key is never handed to another program');
  assert.strictEqual(kicked, 1);
  other.closeAllConnections();
  other.close();
});

test('files Windows lists as links but that are real files (OneDrive) are still read', async () => {
  const root = makeSampleVault(tmp());
  const real = fs.promises.readdir;
  const asLink = (e) => ({ name: e.name, isSymbolicLink: () => true, isFile: () => false, isDirectory: () => false });
  fs.promises.readdir = async (...a) => (await real.apply(fs.promises, a)).map(asLink);
  try {
    const snap = await createVault(root).scan();
    assert.strictEqual(snap.jobs.length, 4);
    assert.ok(snap.logs.length > 3 && snap.events.length >= 3);
    assert.ok(!snap.warnings.some((w) => /link/i.test(w.message)));
  } finally { fs.promises.readdir = real; }
});

test('Windows startup uses no VBScript, runs on battery, has no time limit and survives odd names', () => {
  const home = tmp();
  const calls = [];
  const vault = makeSampleVault(tmp());
  const run = (script, env = {}) => { calls.push({ script, env }); return ''; };
  const node = "C:\\Program Files\\nodejs\\node.exe";
  install({ home, platform: 'win32', source: APP, vaultPath: vault, employee: 'Amos', node, run });
  const all = calls.map((c) => c.script).join('\n');
  assert.match(all, /-AllowStartIfOnBatteries/);
  assert.match(all, /-DontStopIfGoingOnBatteries/);
  assert.match(all, /-ExecutionTimeLimit \(\[TimeSpan\]::Zero\)/);
  assert.ok(!all.includes('"'), 'no double quotes in scripts; values travel in the environment');
  const lnks = calls.filter((c) => c.env.OAK_LNK);
  assert.strictEqual(lnks.length, 2);
  assert.ok(lnks.every((c) => c.env.OAK_ARGS.startsWith(`--headless "${node}" "`)));
  assert.strictEqual(lnks.filter((c) => c.env.OAK_ARGS.endsWith(' "open"')).length, 1);
  assert.ok(!JSON.stringify(calls).toLowerCase().includes('.vbs'));
  uninstall({ home, platform: 'win32', node, run, activate: true });
  assert.match(calls.at(-1).script + calls.map((c) => c.script).join(''), /Unregister-ScheduledTask/);
});

const { keygen, sign } = require('../scripts/release');

function copyApp(version) {
  const to = tmp();
  for (const item of ['server.js', 'package.json', 'lib', 'web', 'public', 'scripts', 'installers']) fs.cpSync(path.join(APP, item), path.join(to, item), { recursive: true });
  if (version) fs.writeFileSync(path.join(to, 'package.json'), JSON.stringify({ name: 'oak-stone-dashboard', version }));
  return to;
}
const fresh = (source) => {
  const opts = { home: tmp(), platform: 'darwin', activate: false };
  return { opts, done: install({ ...opts, source, vaultPath: makeSampleVault(tmp()), employee: 'Amos' }) };
};

test('a running version is never overwritten: same number must mean same files, older is refused', () => {
  const { opts, done } = fresh(copyApp('1.2.0'));
  install({ ...opts, source: copyApp('1.2.0') });
  const installed = path.join(done.root, 'versions', '1.2.0');
  install({ ...opts, source: installed });
  assert.ok(fs.existsSync(path.join(installed, 'server.js')));
  const changed = copyApp('1.2.0');
  fs.appendFileSync(path.join(changed, 'lib/model.js'), '\n// different');
  assert.throws(() => install({ ...opts, source: changed }), /same version number/);
  assert.throws(() => install({ ...opts, source: copyApp('1.1.9') }), /older/);
  assert.throws(() => install({ ...opts, source: copyApp('1.2.0-rc.1') }), /older/);
  install({ ...opts, source: copyApp('1.10.0') });
});

test('update checking cannot be switched off by a package without a key, or by rolling back', () => {
  const keys = path.join(tmp(), 'k.pem');
  const first = copyApp('1.0.0');
  const { opts } = fresh(first);
  const signed = copyApp('1.1.0');
  keygen(keys, signed);
  sign(signed, keys);
  install({ ...opts, source: signed });
  const keyless = copyApp('1.2.0');
  assert.throws(() => sign(keyless, keys), /public key/);
  fs.writeFileSync(path.join(keyless, 'release.manifest'), '');
  assert.throws(() => install({ ...opts, source: keyless }));
  require('../scripts/install').rollback(opts);
  assert.throws(() => install({ ...opts, source: copyApp('1.3.0') }), /signed|public key/);
});

test('hidden files that the signature does not cover are not installed', () => {
  const source = copyApp('1.0.0');
  fs.writeFileSync(path.join(source, 'lib/.extra.js'), 'x');
  const { done } = fresh(source);
  assert.ok(!fs.existsSync(path.join(done.root, 'versions', '1.0.0', 'lib/.extra.js')));
});

test('if Windows refuses the scheduled task, install still finishes and starts the dashboard itself', () => {
  const started = [];
  const run = (script) => { if (/Register-ScheduledTask/.test(script)) throw new Error('Access is denied'); return ''; };
  const done = install({ home: tmp(), platform: 'win32', source: APP, vaultPath: makeSampleVault(tmp()), employee: 'Amos', node: 'node.exe', run, launch: (...a) => started.push(a) });
  assert.strictEqual(started.length, 1);
  assert.match(done.warning, /scheduled task/i);
});

test('the desktop icon starts the dashboard directly if the service cannot be started', async () => {
  const dir = tmp();
  const config = path.join(dir, 'c.json');
  fs.writeFileSync(config, JSON.stringify({ vaultPath: dir, port: 45999 }));
  let direct = 0;
  await openDashboard({ configFile: config, browse: () => {}, kick: () => false, launch: () => { direct++; }, tries: 1 });
  assert.strictEqual(direct, 1);
});

test('closing while a vault read is still running leaves nothing watching, so the process can exit', () => {
  const { spawnSync } = require('child_process');
  const script = `
    const fs = require('fs'), os = require('os'), path = require('path');
    const { createApp } = require(${JSON.stringify(path.join(APP, 'lib/server'))});
    const { loadConfig } = require(${JSON.stringify(path.join(APP, 'lib/config'))});
    const { makeSampleVault } = require(${JSON.stringify(path.join(APP, 'sample/make-sample-vault'))});
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'oak-'));
    const vault = fs.mkdtempSync(path.join(os.tmpdir(), 'oak-'));
    const file = path.join(dir, 'c.json');
    fs.writeFileSync(file, JSON.stringify({ vaultPath: makeSampleVault(vault), port: 0 }));
    const app = createApp(loadConfig(file, { allowAnyPort: true }));
    const scan = app.snapshot(true);
    app.close().then(() => scan).then(() => { for (const d of [dir, vault]) fs.rmSync(d, { recursive: true, force: true }); });`;
  const r = spawnSync(process.execPath, ['-e', script], { timeout: 20000 });
  assert.strictEqual(r.error, undefined, 'process did not exit after close');
  assert.strictEqual(r.status, 0, String(r.stderr));
});
