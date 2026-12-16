const fs = require('fs'), os = require('os'), path = require('path'), http = require('http');
const { spawn } = require('child_process');
const app = require('path').resolve(process.argv[2] || '.');
const { install, rollback, uninstall } = require(app + '/scripts/install');
const { makeSampleVault } = require(app + '/sample/make-sample-vault');
const { createWriter } = require(app + '/lib/writeback');
const { openDashboard } = require(app + '/scripts/open');
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'oakch-'));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const get = (port, url = '/api/health', headers) => fetch(`http://127.0.0.1:${port}${url}`, { headers, signal: AbortSignal.timeout(3000) }).then(async (r) => ({ status: r.status, text: await r.text() }), () => null);
const health = async (port) => { const r = await get(port); return r && JSON.parse(r.text); };
const until = async (fn, ms = 15000) => { const end = Date.now() + ms; while (Date.now() < end) { const v = await fn(); if (v) return v; await sleep(100); } return null; };
const spawned = [];
const report = (name, ok, extra = '') => console.log(ok ? 'PASS' : 'FAIL', name, extra);
(async () => {
  const home = tmp(), vault = makeSampleVault(tmp()), node = process.execPath;
  let launcherArgs;
  const start = () => { const c = spawn(node, launcherArgs, { stdio: 'ignore' }); spawned.push(c); return c; };
  let sup;
  const run = (script, env) => {
    if (/Register-ScheduledTask/.test(script)) { launcherArgs = [...env.OAK_ARGS.matchAll(/"([^"]+)"/g)].slice(1).map((m) => m[1]); sup = start(); }
    return '';
  };
  const port = await new Promise((r) => { const s = http.createServer().listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => r(p)); }); });
  const data = path.join(home, 'AppData/Local/OakStoneDashboard');
  fs.mkdirSync(data, { recursive: true });
  fs.writeFileSync(path.join(data, 'config.json'), JSON.stringify({ vaultPath: vault, port, employee: 'Amos' }));
  const o = { home, platform: 'win32', node, run };
  const pkg = (v) => { const d = tmp(); fs.cpSync(app, d, { recursive: true, filter: (f) => !/dev-data|node_modules|release-key|release\.(sig|manifest)/.test(f) }); fs.writeFileSync(path.join(d, 'package.json'), JSON.stringify({ version: v })); return d; };
  try {
    install({ ...o, source: pkg('1.0.0') });
    report('install starts it', (await until(() => health(port)))?.version === '1.0.0');
    install({ ...o, source: pkg('1.1.0') });
    report('update while running switches version', !!(await until(async () => (await health(port))?.version === '1.1.0')));
    rollback(o);
    report('roll back while running', !!(await until(async () => (await health(port))?.version === '1.0.0')));
    for (let i = 0; i < 6; i++) { rollback(o); }
    report('six rapid version switches settle', !!(await until(async () => (await health(port))?.version === '1.0.0')));
    const urls = [];
    await openDashboard({ configFile: path.join(data, 'config.json'), browse: (u) => urls.push(u), kick: () => true, launch: () => {} });
    const key = fs.readFileSync(path.join(data, 'access.key'), 'utf8');
    report('desktop icon passes the key to the real dashboard', urls[0].endsWith(`/open?key=${key}`));
    const cookie = { cookie: `oak_key=${key}` };
    const pid = () => Number(fs.readFileSync(path.join(data, 'server.pid'), 'utf8'));
    for (let i = 0; i < 3; i++) { const p = pid(); process.kill(p, 'SIGKILL'); await until(async () => pid() !== p && (await health(port)), 30000); }
    report('survives three crashes in a row', !!(await health(port)));
    fs.renameSync(vault, vault + '.away');
    const gone = await until(async () => /cannot find the vault/.test((await get(port, '/', cookie))?.text || ''), 25000);
    report('vault disappears: says so', !!gone);
    fs.renameSync(vault + '.away', vault);
    report('vault returns: recovers by itself', !!(await until(async () => /Due this week/.test((await get(port, '/', cookie))?.text || ''), 25000)));
    const allPids = () => [sup.pid, pid()];
    const [s1, c1] = allPids();
    process.kill(s1, 'SIGKILL');
    report('killing the watchdog also stops its server', !!(await until(() => { try { process.kill(c1, 0); return false; } catch { return true; } }, 5000)));
    sup = start();
    report('next start recovers from the stale lock', !!(await until(() => health(port))));
    const second = start(); await sleep(1500);
    report('a second copy exits', second.exitCode === 0);
    process.kill(sup.pid, 'SIGTERM'); await until(async () => !(await health(port)));
    const squatter = http.createServer((q, r) => r.end('no')).listen(port, '127.0.0.1');
    sup = start(); await sleep(2500);
    squatter.closeAllConnections(); squatter.close();
    report('port taken then freed: comes back', !!(await until(() => health(port), 20000)));
    process.kill(sup.pid, 'SIGTERM'); await until(async () => !(await health(port)));
    const good = fs.readFileSync(path.join(data, 'config.json'));
    fs.writeFileSync(path.join(data, 'config.json'), '{ broken');
    sup = start();
    const onDefault = await sleep(1500);
    report('broken settings file: watchdog stays alive', sup.exitCode === null);
    process.kill(sup.pid, 'SIGTERM'); await sleep(1000);
    fs.writeFileSync(path.join(data, 'config.json'), good);
    sup = start(); await until(() => health(port));
    uninstall(o);
    report('uninstall while running stops it and keeps settings', !!(await until(async () => !(await health(port)), 5000)) && fs.existsSync(path.join(data, 'config.json')) && !fs.existsSync(path.join(home, 'AppData/Local/Programs/OakStoneDashboard')));
    // save failures never damage the note
    const rel = 'Jobs/Active/Maple Ridge/Logs/chaos.md', file = path.join(vault, rel), body = '## Action Items\n- [ ] a\n';
    for (const [label, opts, prep, undo] of [
      ['disk full on rename', { rename: async () => { throw Object.assign(new Error(), { code: 'ENOSPC' }); } }],
      ['file locked by sync', { rename: async () => { throw Object.assign(new Error(), { code: 'EBUSY' }); } }],
      ['backup folder unwritable', {}, (d) => fs.writeFileSync(path.join(d, 'backups'), 'x')],
      // Windows ignores the read-only mode on a folder, so that drill only means something elsewhere.
      ...(process.platform === 'win32' ? [] : [['folder read-only', {}, () => fs.chmodSync(path.dirname(file), 0o555), () => fs.chmodSync(path.dirname(file), 0o755)]]),
    ]) {
      fs.writeFileSync(file, body); const d = tmp(); if (prep) prep(d);
      const out = await createWriter({ root: vault, dataDir: d, allowSaves: true, quietMs: 0, ...opts }).setTask({ rel, line: 2, raw: '- [ ] a', done: true });
      if (undo) undo();
      report(`${label}: note untouched, no leftovers`, !out.ok && fs.readFileSync(file, 'utf8') === body && !fs.readdirSync(path.dirname(file)).some((n) => n.endsWith('.tmp')), out.status);
    }
    // kill a process in the middle of saving, many times
    const worker = path.join(tmp(), 'w.js');
    fs.writeFileSync(worker, `const {createWriter}=require(${JSON.stringify(app + '/lib/writeback')});const w=createWriter({root:${JSON.stringify(vault)},dataDir:${JSON.stringify(tmp())},allowSaves:true,quietMs:0});(async()=>{let d=false;for(;;){d=!d;await w.setTask({rel:${JSON.stringify(rel)},line:2,raw:'- ['+(d?' ':'x')+'] a',done:d});}})();`);
    fs.writeFileSync(file, body + 'tail\n'.repeat(20000)); const size = fs.statSync(file).size; let broken = 0;
    for (let i = 0; i < 60; i++) { const c = spawn(node, [worker], { stdio: 'ignore' }); await sleep(60 + (i * 7) % 90); c.kill('SIGKILL'); await new Promise((r) => c.on('exit', r)); const t = fs.readFileSync(file, 'utf8'); if (t.length !== size || !t.startsWith('## Action Items\n- [')) broken++; }
    report('60 kills during saving: note always whole', broken === 0, `broken=${broken} leftover temp files=${fs.readdirSync(path.dirname(file)).filter((n) => n.endsWith('.tmp')).length}`);
  } catch (e) { console.log('HARNESS ERROR', e.stack); }
  finally { for (const c of spawned) c.kill('SIGKILL'); }
})();
