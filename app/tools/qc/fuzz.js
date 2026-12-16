const fs = require('fs'), os = require('os'), path = require('path'), http = require('http');
const app = require('path').resolve(process.argv[2] || '.'); let seed = Number(process.argv[3] || 1);
const rnd = (n) => { seed = (seed * 48271) % 2147483647; return seed % n; };
const pick = (a) => a[rnd(a.length)];
const { createApp } = require(app + '/lib/server');
const { loadConfig } = require(app + '/lib/config');
const { createVault } = require(app + '/lib/vault');
const { makeSampleVault } = require(app + '/sample/make-sample-vault');
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'oakfz-'));
const BITS = ['---', '\n', '\r\n', ':', ' ', '-', '[ ]', '[x]', '[', ']', '::', '"', "'", '## Action Items', '## Draft', '# ', 'status', 'date', '2027-01-05', 'owner', 'job', 'Maple Ridge', '<script>alert(1)</script>', '"><img src=x onerror=alert(1)>', '|', '>', '#', '```', '﻿', '\0', 'é', '__proto__', 'constructor', 'toString', 'people', 'title', 'log_type', 'endDate', 'startTime', '{', '}', '*', '`', '(http://a)', 'javascript:alert(1)'];
const junk = (n) => Array.from({ length: rnd(n) }, () => pick(BITS)).join('');
const front = () => '---\n' + Array.from({ length: rnd(8) }, () => `${pick(['date','status','job','title','people','author','owner','to_email','subject','created','budget','start_date','__proto__','constructor','toString','log_type','endDate','allDay'])}: ${junk(6)}`).join('\n') + '\n---\n';
(async () => {
  const root = makeSampleVault(tmp(), { today: '2027-01-05' }), data = tmp();
  const dirs = ['Jobs/Active/Maple Ridge', 'Jobs/Active/Maple Ridge/Logs', 'Jobs/Active/Maple Ridge/Outreach', 'Calendar', 'Jobs/Finished/__proto__', 'Jobs/Finished/__proto__/Logs', ...(process.platform === 'win32' ? ["Jobs/Active/b&'", "Jobs/Active/b&'/Logs"] : ["Jobs/Active/<b>&\"'", "Jobs/Active/<b>&\"'/Logs"])];
  for (let i = 0; i < 250; i++) {
    const d = path.join(root, pick(dirs)); fs.mkdirSync(d, { recursive: true });
    const name = pick(['2027-01-05 0900 - meeting - Z', 'note', 'Maple Ridge', (process.platform === 'win32' ? 'x(y' : 'x<y'), 'a&b', "o'q", 'n-DESKTOP-ABC', 'note-LAPTOP-1', 'constructor']) + (rnd(3) ? i : '') + '.md';
    fs.writeFileSync(path.join(d, name), (rnd(2) ? front() : junk(5)) + (rnd(2) ? '## Action Items\n- [ ] ' + junk(12) + '\n' : '') + junk(30));
  }
  const file = path.join(data, 'config.json');
  fs.writeFileSync(file, JSON.stringify({ vaultPath: root, port: 0, requireKey: false, employee: 'Amos', allowSaves: true, quietSeconds: 0 }));
  const errors = [];
  const s = createApp(loadConfig(file, { allowAnyPort: true }), { log: (m) => errors.push(m) });
  await new Promise((r) => s.server.listen(0, '127.0.0.1', r));
  const port = s.server.address().port;
  const req = (url, o = {}) => new Promise((resolve) => {
    let r; try { r = http.request({ host: '127.0.0.1', port, agent: false, path: url, method: o.method || 'GET', headers: { host: `127.0.0.1:${port}`, 'content-length': Buffer.byteLength(o.body || ''), ...o.headers } }, (res) => { let t = ''; res.setEncoding('utf8'); res.on('data', (c) => t += c); res.on('end', () => resolve({ status: res.statusCode, text: t })); }); } catch { return resolve({ status: 0, text: '' }); }
    r.on('error', () => resolve({ status: -1, text: '' })); r.end(o.body);
  });
  // 1. crawl every link on every page
  const seen = new Set(), queue = ['/', '/calendar', '/meetings?type=all', '/emails', '/settings', '/feedback'], bad = [];
  while (queue.length && seen.size < 900) {
    const url = queue.shift(); if (seen.has(url)) continue; seen.add(url);
    const res = await req(url);
    if (res.status !== 200) { bad.push(`${res.status} ${url}`); continue; }
    if (/<script>alert|<img src=x|href="javascript:/i.test(res.text)) bad.push('INJECTION ' + url);
    if (/\[object Object\]|>undefined<|NaN|Invalid Date/.test(res.text)) bad.push('GARBAGE ' + url + ' ' + res.text.match(/.{60}(\[object Object\]|>undefined<|NaN|Invalid Date).{30}/s)?.[0].replace(/\n/g, ' '));
    for (const m of res.text.matchAll(/href="(\/[^"]*)"/g)) { const u = m[1].replace(/&amp;/g, '&').replace(/&#39;/g, "'"); if (!u.startsWith('/public')) queue.push(u); }
  }
  console.log('crawled', seen.size, 'problems', bad.length); console.log([...new Set(bad)].slice(0, 12).join('\n'));
  // 2. every saveable checkbox changes exactly one character
  const token = /name="oak-token" content="([^"]+)"/.exec((await req('/')).text)[1];
  const post = (url, body) => req(url, { method: 'POST', body, headers: { origin: `http://127.0.0.1:${port}`, 'x-oak-token': token, 'content-type': 'application/json' } });
  const snap = await createVault(root).scan(); let saved = 0, refused = {}, damage = 0;
  for (const log of snap.logs) for (const item of log.items.slice(0, 2)) {
    const abs = path.join(root, log.rel), before = fs.readFileSync(abs);
    const res = JSON.parse((await post('/api/task', JSON.stringify({ rel: log.rel, line: item.line, raw: item.raw, done: !item.done }))).text);
    const after = fs.readFileSync(abs);
    let diff = 0; if (before.length === after.length) for (let i = 0; i < before.length; i++) diff += before[i] !== after[i]; else diff = 999;
    if (res.status === 'saved') { saved++; if (diff !== 1) damage++; } else { refused[res.status] = (refused[res.status] || 0) + 1; if (diff) damage++; }
  }
  console.log('saves', saved, 'refused', JSON.stringify(refused), 'DAMAGED', damage);
  // 3. random requests
  const codes = {};
  for (let i = 0; i < 1500; i++) {
    const url = pick(['/', '/note', '/job', '/calendar', '/meetings', '/open', '/api/task', '/api/email', '/api/dismiss', '/api/health', '/api/version', '/public/app.js', '/public/../server.js', '/..%2f..%2fetc%2fpasswd', '//evil/', '/feedback']) + (rnd(2) ? `?${pick(['rel','name','tab','month','day','q','from','to','person','job','category','key','nonce'])}=${encodeURIComponent(junk(4))}` : '');
    const res = await req(url, { method: pick(['GET', 'GET', 'POST', 'HEAD', 'PUT', 'OPTIONS']), body: pick(['', '{}', '[]', 'null', '{"rel":{}}', '{"rel":"../../x","from":"pending","to":"sent"}', '{"rel":["a"],"line":"1","raw":5,"done":"x"}', junk(20), 'x'.repeat(rnd(2) ? 40000 : 5)]), headers: rnd(3) ? { origin: `http://127.0.0.1:${port}`, 'x-oak-token': token, 'content-type': 'application/json' } : { host: pick(['evil.test', `127.0.0.1:${port}`]), cookie: pick(['', 'oak_key=1', 'a=b=c; ;=']) } });
    codes[res.status] = (codes[res.status] || 0) + 1;
    if (res.status === 500) { console.log('500 on', url); break; }
  }
  console.log('random requests', JSON.stringify(codes), 'logged errors', [...new Set(errors.filter((e) => !e.startsWith('save refused')))]);
  // 4. many people at once
  const hits = await Promise.all(Array.from({ length: 300 }, () => req(pick(['/', '/calendar', '/api/version', '/settings']))));
  console.log('parallel', hits.filter((h) => h.status === 200).length, '/ 300');
  await s.close();
})();
