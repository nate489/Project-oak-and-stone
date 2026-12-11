'use strict';
// Measures reading and page speed on a large synthetic vault. Usage: npm run bench
const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');
const { createApp } = require('../lib/server');
const { loadConfig } = require('../lib/config');
const { createVault } = require('../lib/vault');
const { makeSampleVault } = require('../sample/make-sample-vault');

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'oak-bench-'));
const ms = (from) => Number(process.hrtime.bigint() - from) / 1e6;
const median = (a) => a.sort((x, y) => x - y)[Math.floor(a.length / 2)];

async function measure(extraJobs, logsPerJob) {
  const root = makeSampleVault(tmp(), { extraJobs, logsPerJob });
  const vault = createVault(root);
  let t = process.hrtime.bigint();
  const snap = await vault.scan();
  const cold = ms(t);
  t = process.hrtime.bigint();
  await vault.scan();
  const warm = ms(t);

  const dir = tmp();
  fs.writeFileSync(path.join(dir, 'config.json'), JSON.stringify({ vaultPath: root, port: 0, requireKey: false }));
  const app = createApp(loadConfig(path.join(dir, 'config.json'), { allowAnyPort: true }));
  await new Promise((r) => app.server.listen(0, '127.0.0.1', r));
  const port = app.server.address().port;
  const get = (url) => new Promise((resolve) => {
    const start = process.hrtime.bigint();
    http.get({ host: '127.0.0.1', port, path: url }, (res) => { let bytes = 0; res.on('data', (c) => { bytes += c.length; }); res.on('end', () => resolve({ time: ms(start), bytes })); });
  });
  await get('/');
  const pages = {};
  for (const url of ['/', '/calendar', '/meetings?q=summary&type=all', '/api/version']) {
    const runs = [];
    let bytes = 0;
    for (let i = 0; i < 15; i++) { const r = await get(url); runs.push(r.time); bytes = r.bytes; }
    pages[url] = `${median(runs).toFixed(1)} ms, ${(bytes / 1024).toFixed(0)} KB`;
  }
  const rss = (process.memoryUsage().rss / 1048576).toFixed(0);
  await app.close();
  fs.rmSync(root, { recursive: true, force: true });
  console.log(JSON.stringify({ jobs: snap.jobs.length, logs: snap.logs.length, firstReadMs: +cold.toFixed(0), rereadMs: +warm.toFixed(0), medianPage: pages, memoryMB: +rss }, null, 2));
}

(async () => {
  console.log(`Node ${process.version}, ${os.platform()} ${os.arch()}, ${os.cpus()[0].model}`);
  await measure(10, 20);
  await measure(60, 80);
})();
