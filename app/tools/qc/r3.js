const fs = require('fs'), path = require('path'), os = require('os'), http = require('http'), net = require('net');
const A = require('path').resolve(process.argv[2] || '.');
const { createApp } = require(A + '/lib/server');
const { loadConfig } = require(A + '/lib/config');
const { makeSampleVault } = require(A + '/sample/make-sample-vault');
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'oak-'));
(async () => {
  const root = makeSampleVault(tmp(), { today: '2026-12-11' }), data = tmp(), file = path.join(data, 'config.json');
  fs.writeFileSync(file, JSON.stringify({ vaultPath: root, port: 0, requireKey: false, allowSaves: true, quietSeconds: 0 }));
  const logged = [];
  const app = createApp(loadConfig(file, { allowAnyPort: true }), { log: (m) => logged.push(m) });
  await new Promise((r) => app.server.listen(0, '127.0.0.1', r));
  const port = app.server.address().port, base = `http://127.0.0.1:${port}`;
  // Raw, malformed request lines
  for (const target of ['//[', '//a:b', '/%', '/%zz?rel=%', 'http://[/', '*', '/note?rel=%E0%A4%A', '//', '\\\\x', '/job?name[]=1', '/?' + 'a&'.repeat(5000)]) {
    const reply = await new Promise((resolve) => {
      let got = '';
      const c = net.connect(port, '127.0.0.1', () => c.write(`GET ${target} HTTP/1.1\r\nHost: 127.0.0.1:${port}\r\nConnection: close\r\n\r\n`));
      c.on('data', (d) => { got += d; }); c.on('close', () => resolve(got.split('\r\n')[0])); c.on('error', (e) => resolve(e.code));
    });
    console.log(JSON.stringify(target.slice(0, 30)), reply);
  }
  const home = await (await fetch(base + '/')).text();
  const token = /name="oak-token" content="([^"]+)"/.exec(home)[1];
  const post = (body) => fetch(base + '/api/task', { method: 'POST', body: JSON.stringify(body), headers: { 'content-type': 'application/json', origin: base, 'x-oak-token': token } }).then((r) => r.json());
  // 600 saves on ten lines, with pages being read at the same time
  const dir = path.join(root, 'Jobs/Active/Maple Ridge/Logs');
  const name = '2026-01-01 0900 - Meeting - Load.md', rel = `Jobs/Active/Maple Ridge/Logs/${name}`;
  const lines = Array.from({ length: 10 }, (_, i) => `- [ ] load ${i}`);
  fs.writeFileSync(path.join(dir, name), `# L\n## Action Items\n${lines.join('\n')}\n`);
  const state = lines.map((l) => l);
  const outcomes = {};
  let reads = 0, bad = 0;
  let going = true;
  const reader = (async () => { while (going) { const r = await fetch(base + '/'); if (r.status !== 200) bad++; await r.text(); reads++; } })();
  for (let round = 0; round < 60; round++) {
    await Promise.all(state.map(async (raw, i) => {
      const done = raw.includes('[ ]');
      const out = await post({ rel, line: i + 3, raw, done });
      outcomes[out.status] = (outcomes[out.status] || 0) + 1;
      if (out.ok) state[i] = out.raw;
    }));
  }
  going = false; await reader;
  const final = fs.readFileSync(path.join(dir, name), 'utf8');
  console.log('saves', outcomes, 'pages read', reads, 'bad', bad);
  console.log('file matches last answers', final === `# L\n## Action Items\n${state.join('\n')}\n`, 'backups kept', fs.readdirSync(path.join(data, 'backups')).length,
    'temp left', fs.readdirSync(dir).filter((n) => n.startsWith('.oak')).length);
  console.log('server log', [...new Set(logged)]);
  await app.close();
})();
