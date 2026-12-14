const fs = require('fs'), path = require('path'), os = require('os');
const A = require('path').resolve(process.argv[2] || '.');
const { createApp } = require(A + '/lib/server');
const { loadConfig } = require(A + '/lib/config');
const { makeSampleVault } = require(A + '/sample/make-sample-vault');
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'oak-'));
const empty = tmp(); fs.mkdirSync(path.join(empty, 'Jobs')); 
const full = makeSampleVault(tmp(), { today: '2026-12-11' });
const states = {
  'no vault': { vaultPath: path.join(tmp(), 'gone') },
  'empty vault': { vaultPath: empty },
  'view only': { vaultPath: full, allowSaves: false },
  'no settings': null,
  'vault is a file': { vaultPath: path.join(A, 'package.json') },
  'data inside vault': { vaultPath: path.dirname(tmp()) },
  'odd settings': { vaultPath: full, employees: [], nameAliases: { a: 5 }, employee: 'Nobody', port: 'x', timeZone: 'Mars/Base', quietSeconds: -1, computerNames: 'x' },
};
(async () => {
  for (const [label, settings] of Object.entries(states)) {
    const data = tmp(), file = path.join(data, 'config.json');
    if (settings) fs.writeFileSync(file, JSON.stringify({ port: 0, requireKey: false, ...settings }));
    const cfg = { ...loadConfig(file, { allowAnyPort: true }), requireKey: false };
    const app = createApp(cfg);
    await new Promise((r) => app.server.listen(0, '127.0.0.1', r));
    const base = `http://127.0.0.1:${app.server.address().port}`;
    const out = [];
    for (const u of ['/', '/calendar', '/meetings', '/emails', '/settings', '/feedback', '/job?name=Maple%20Ridge', '/note?rel=Calendar%2Fx.md', '/api/version', '/api/health']) {
      const r = await fetch(base + u); const t = await r.text();
      const flags = [r.status, /cannot find the vault/.test(t) ? 'says-missing' : '', /data-task|data-email/.test(t.replace(/<script.*?<\/script>/g, '')) ? 'has-buttons' : '', /undefined|\[object|NaN\b/.test(t) ? 'ODD' : ''].filter(Boolean).join(' ');
      out.push(`${u.split('?')[0]}=${flags}`);
    }
    console.log(label.padEnd(18), out.join('  '));
    await app.close();
  }
})();
