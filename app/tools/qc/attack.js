// Attempts to read or change things from outside, with the access key turned on.
const fs = require('fs'), path = require('path'), os = require('os'), http = require('http');
const A = require('path').resolve(process.argv[2] || '.');
const { createApp, accessKey } = require(A + '/lib/server');
const { loadConfig } = require(A + '/lib/config');
const { makeSampleVault } = require(A + '/sample/make-sample-vault');
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'oak-'));
const tree = (d) => fs.readdirSync(d, { recursive: true }).filter((f) => fs.statSync(path.join(d, f)).isFile()).sort().map((f) => f + fs.readFileSync(path.join(d, f))).join();
(async () => {
  const root = makeSampleVault(tmp(), { today: '2026-12-11' }), data = tmp(), file = path.join(data, 'config.json');
  fs.writeFileSync(file, JSON.stringify({ vaultPath: root, port: 0, allowSaves: true, quietSeconds: 0 }));
  const app = createApp(loadConfig(file, { allowAnyPort: true }));
  await new Promise((r) => app.server.listen(0, '127.0.0.1', r));
  const port = app.server.address().port, key = accessKey(data), before = tree(root);
  const ask = (p, { method = 'GET', headers = {}, body } = {}) => new Promise((res, rej) => {
    const q = http.request({ host: '127.0.0.1', port, path: p, method, headers: { host: `127.0.0.1:${port}`, ...headers } }, (r) => { let t = ''; r.on('data', (c) => { t += c; }); r.on('end', () => res({ s: r.statusCode, t, h: r.headers })); });
    q.on('error', rej); q.end(body);
  });
  const token = /name="oak-token" content="([^"]+)"/.exec((await ask('/', { headers: { cookie: `oak_key=${key}` } })).t)[1];
  const good = { cookie: `oak_key=${key}`, origin: `http://127.0.0.1:${port}`, 'content-type': 'application/json', 'x-oak-token': token };
  const body = JSON.stringify({ rel: 'Jobs/Active/Maple Ridge/Outreach/x.md', from: 'pending', to: 'sent' });
  const cases = {
    'page without key': ['/', {}], 'static traversal': ['/public/../lib/server.js', {}], 'encoded traversal': ['/public/%2e%2e/%2e%2e/package.json', {}], 'key file': ['/public/../../access.key', {}],
    'rebound host': ['/', { headers: { host: `evil.example:${port}`, cookie: `oak_key=${key}` } }], 'wrong key open': ['/open?key=' + 'a'.repeat(48), {}],
    'post no origin': ['/api/email', { method: 'POST', body, headers: { ...good, origin: undefined } }], 'post null origin': ['/api/email', { method: 'POST', body, headers: { ...good, origin: 'null' } }],
    'post other port': ['/api/email', { method: 'POST', body, headers: { ...good, origin: 'http://127.0.0.1:1' } }], 'post no token': ['/api/dismiss', { method: 'POST', body: '{}', headers: { ...good, 'x-oak-token': '' } }],
    'post no cookie': ['/api/email', { method: 'POST', body, headers: { ...good, cookie: '' } }], 'form post': ['/api/email', { method: 'POST', body: 'a=1', headers: { ...good, 'content-type': 'application/x-www-form-urlencoded' } }],
    'preflight': ['/api/task', { method: 'OPTIONS', headers: { origin: 'http://evil.example', cookie: `oak_key=${key}` } }], 'huge body': ['/api/task', { method: 'POST', body: 'x'.repeat(100000), headers: good }],
  };
  for (const [name, [p, o]] of Object.entries(cases)) {
    if (o.headers) for (const k of Object.keys(o.headers)) if (o.headers[k] === undefined) delete o.headers[k];
    const r = await ask(p, o);
    console.log(name.padEnd(18), r.s, r.h['access-control-allow-origin'] ? 'CORS HEADER' : '', /Maple Ridge|"vaultPath"/.test(r.t) ? 'LEAK' : '');
  }
  console.log('vault unchanged', before === tree(root));
  await app.close();
})();
