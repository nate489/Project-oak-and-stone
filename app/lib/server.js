'use strict';
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { createVault } = require('./vault');
const { createWriter } = require('./writeback');
const { todayIn } = require('./dates');
const pages = require('../web/pages');
const { connectVault } = require('./connections');
const { diagnose, askClaude } = require('./setup-assistant');

const VERSION = require('../package.json').version;
const HOST = '127.0.0.1';
const MAX_BODY = 32 * 1024;
const COOKIE = 'oak_key';
const LOCKED = '<!doctype html><meta charset="utf-8"><title>Oak &amp; Stone</title><h1>Open the dashboard from its desktop icon</h1><p>Double-click "Oak &amp; Stone Dashboard" on your desktop. You only need to do this once in each browser.</p>';
const STALE_MS = 15000; // fallback if a file-system event is missed
const PUBLIC = {
  '/public/app.js': ['app.js', 'text/javascript; charset=utf-8'],
  '/public/style.css': ['style.css', 'text/css; charset=utf-8'],
  '/public/icon.svg': ['icon.svg', 'image/svg+xml'],
};
const HEADERS = {
  'Content-Security-Policy': "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self'; connect-src 'self'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'",
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'no-referrer',
  'Cross-Origin-Resource-Policy': 'same-origin',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
  'Cache-Control': 'no-store',
};

/** A random key kept beside the settings, inside this account's own profile. */
function accessKey(dataDir) {
  const file = path.join(dataDir, 'access.key');
  const saved = () => {
    try {
      const text = fs.readFileSync(file, 'utf8').trim();
      return /^[0-9a-f]{48}$/.test(text) ? text : null;
    } catch { return null; } // first start
  };
  const existing = saved();
  if (existing) return existing;
  const fresh = crypto.randomBytes(24).toString('hex');
  fs.mkdirSync(dataDir, { recursive: true });
  try {
    // "wx": the dashboard and the desktop icon can both be first, and must end up with one key.
    fs.writeFileSync(file, fresh, { mode: 0o600, flag: 'wx' });
  } catch (err) {
    if (err.code !== 'EEXIST') throw err;
    const theirs = saved();
    if (theirs) return theirs;
    fs.writeFileSync(file, fresh, { mode: 0o600 }); // what is there is damaged
  }
  return fresh;
}

function createApp(cfg, { log = () => {}, restart = null } = {}) {
  let pendingConnection = false;
  let setupBusy = false;
  let lastClaude = 0;
  const token = crypto.randomBytes(24).toString('base64url');
  const vault = createVault(cfg.vaultPath || path.join(cfg.dataDir, 'no-vault-set'), { computerNames: cfg.computerNames });
  let writer;
  try {
    writer = createWriter({ root: cfg.vaultPath || path.join(cfg.dataDir, 'no-vault-set'), dataDir: cfg.backupDataDir || cfg.dataDir, allowSaves: cfg.allowSaves && !!cfg.vaultPath, quietMs: cfg.quietSeconds * 1000, computer: cfg.employee, computerNames: cfg.computerNames });
  } catch (err) {
    cfg = { ...cfg, allowSaves: false, problems: [...cfg.problems, err.message] };
    writer = null;
  }

  const key = cfg.requireKey ? accessKey(cfg.dataDir) : null;
  // Compares bytes, not characters: timingSafeEqual throws if the byte lengths differ.
  const matches = (given, secret) => {
    const [a, b] = [Buffer.from(typeof given === 'string' ? given : ''), Buffer.from(secret)];
    return a.length === b.length && crypto.timingSafeEqual(a, b);
  };
  const proof = (nonce) => crypto.createHmac('sha256', key).update(nonce).digest('hex');
  const hasKey = (req) => !key || String(req.headers.cookie || '').split(';').some((c) => { const [n, v] = c.trim().split('='); return n === COOKIE && matches(v, key); });

  let current = null;
  let inflight = null;
  let dirty = true;
  let watcher = null;
  let timer = null;
  let closed = false;

  function watch() {
    if (closed || watcher || !cfg.vaultPath) return;
    try {
      watcher = fs.watch(cfg.vaultPath, { recursive: true }, () => {
        clearTimeout(timer);
        timer = setTimeout(() => { dirty = true; }, 250);
        timer.unref();
      });
      watcher.on('error', () => { watcher.close(); watcher = null; });
      watcher.unref();
    } catch { watcher = null; } // the age check below still picks up changes
  }

  /** At most one scan runs at a time; everyone waiting shares it. */
  function snapshot(force = false) {
    if (!force && !dirty && current && Date.now() - current.at < (watcher ? STALE_MS : 3000)) return Promise.resolve(current);
    // A change noticed after the running scan began needs another scan before anyone sees a page.
    if (inflight) return dirty || force ? inflight.then(() => inflight || snapshot()) : inflight;
    dirty = false;
    inflight = (async () => {
      const snap = await vault.scan();
      const reverted = writer ? await writer.reverted() : [];
      if (!snap.available && watcher) { watcher.close(); watcher = null; }
      if (snap.available) watch();
      const today = todayIn(cfg.timeZone);
      // Which changes were undone, not how many: one replacing another must refresh the page.
      const undone = crypto.createHash('sha256').update(reverted.map((r) => `${r.at} ${r.rel}`).join('\n')).digest('hex').slice(0, 8);
      current = { at: Date.now(), snap, reverted, version: `${snap.version}.${undone}.${today}` };
      return current;
    })().finally(() => { inflight = null; });
    return inflight;
  }

  function send(res, status, body, type = 'text/html; charset=utf-8') {
    res.writeHead(status, { ...HEADERS, 'Content-Type': type, 'Content-Length': Buffer.byteLength(body) });
    res.end(body);
  }
  const json = (res, status, data) => send(res, status, JSON.stringify(data), 'application/json; charset=utf-8');

  function readJson(req) {
    return new Promise((resolve) => {
      const chunks = [];
      let size = 0;
      req.on('data', (c) => { size += c.length; if (size <= MAX_BODY) chunks.push(c); });
      req.on('end', () => {
        if (size > MAX_BODY) return resolve({ status: 413 });
        try {
          const data = JSON.parse(Buffer.concat(chunks).toString('utf8'));
          if (!data || typeof data !== 'object' || Array.isArray(data)) return resolve({ status: 400 });
          resolve({ data });
        } catch { resolve({ status: 400 }); }
      });
      req.on('error', () => resolve({ status: 400 }));
    });
  }

  async function handle(req, res) {
    const port = server.address().port;
    const hosts = [`${HOST}:${port}`, `localhost:${port}`];
    // Refusing other Host names blocks DNS-rebinding pages from reading the vault.
    if (!hosts.includes(req.headers.host)) return send(res, 421, 'Wrong address', 'text/plain');
    let parsed;
    try { parsed = new URL(req.url, `http://${HOST}`); } catch { return send(res, 400, 'Bad request', 'text/plain'); }
    const route = parsed.pathname;

    // The desktop icon proves who is asking: only this Windows or Mac account can read the key file.
    if (key && route === '/open' && req.method === 'GET') {
      if (!matches(parsed.searchParams.get('key'), key)) return send(res, 401, LOCKED);
      res.writeHead(303, { ...HEADERS, 'Set-Cookie': `${COOKIE}=${key}; HttpOnly; SameSite=Strict; Path=/; Max-Age=31536000`, Location: '/', 'Content-Length': 0 });
      return res.end();
    }
    if (route !== '/api/health' && !Object.hasOwn(PUBLIC, route) && !hasKey(req)) return send(res, 401, LOCKED);

    if (req.method === 'POST') {
      if (!['/api/task', '/api/email', '/api/dismiss', '/api/connect-vault', '/api/setup-assistant'].includes(route)) return json(res, 404, { message: 'Not found' });
      if (req.headers.origin !== `http://${req.headers.host}` || !matches(req.headers['x-oak-token'], token)) {
        return json(res, 403, { status: 'reload', message: 'The dashboard restarted. Reloading the page.' });
      }
      if (!/^application\/json\b/.test(req.headers['content-type'] || '')) return json(res, 415, { message: 'Unsupported' });
      const body = await readJson(req);
      if (body.status) return json(res, body.status, { message: 'Bad request' });
      if (route === '/api/setup-assistant') {
        if (!key || cfg.allowSaves || pendingConnection) return json(res,403,{ok:false,message:'Use the unlocked read-only dashboard.'});
        const {action,question,consent}=body.data;
        if (!['diagnose','ask'].includes(action)) return json(res,400,{ok:false,message:'Unknown setup action.'});
        if (action==='ask' && (consent!==true || typeof question!=='string' || !question.trim() || question.length>1500)) return json(res,400,{ok:false,message:'Enter a question and confirm the Claude data-sharing notice.'});
        if (setupBusy || (action==='ask' && Date.now()-lastClaude<10000)) return json(res,429,{ok:false,message:'A check is running or Claude is cooling down.'});
        setupBusy=true;
        try {
          const report=await diagnose(cfg);
          if(action==='diagnose')return json(res,200,{ok:true,report});
          lastClaude=Date.now();
          try {return json(res,200,{ok:true,report,advice:await askClaude(question,report)});}
          catch {return json(res,200,{ok:false,report,message:'Claude is unavailable. Check API authorization, model and billing; local checks still work.'});}
        } finally {setupBusy=false;}
      }
      if (route === '/api/connect-vault') {
        if (!key || cfg.allowSaves) return json(res, 403, { ok: false, message: 'Connection setup requires the unlocked, read-only dashboard.' });
        if (pendingConnection) return json(res, 409, { ok: false, message: 'A connection is already saved. Restart the dashboard.' });
        try {
          connectVault(cfg, body.data.vaultPath);
          pendingConnection = true;
          if (restart) res.once('finish', restart);
          return json(res, 200, { ok: true, restarting: !!restart, message: restart ? 'Vault settings saved. The dashboard will restart in read-only mode.' : 'Vault settings saved. Restart the computer to apply them.' });
        } catch (err) {
          const message = err.code ? 'Could not save connection settings. Nothing was sent to a provider.' : err.message;
          return json(res, 400, { ok: false, message });
        }
      }
      if (!writer) return json(res, 200, { ok: false, status: 'readonly', message: 'Saving is off.' });
      if (route === '/api/dismiss') { await writer.dismissReverted(); dirty = true; return json(res, 200, { ok: true, status: 'saved', message: 'Cleared.' }); }
      const { rel, line, raw, done, from, to } = body.data;
      const outcome = route === '/api/task' ? await writer.setTask({ rel, line, raw, done }) : await writer.setEmail({ rel, from, to });
      if (!outcome.ok) log(`save refused: ${outcome.status}`);
      dirty = true;
      return json(res, 200, outcome);
    }
    if (req.method !== 'GET' && req.method !== 'HEAD') return send(res, 405, 'Method not allowed', 'text/plain');

    if (Object.hasOwn(PUBLIC, route)) {
      const [file, type] = PUBLIC[route];
      return send(res, 200, await fs.promises.readFile(path.join(__dirname, '..', 'public', file)), type);
    }
    // Answers at once, even while a first or slow read of the vault is still running: the desktop
    // icon and the installer use this to tell whether the dashboard is up.
    if (route === '/api/health') {
      snapshot().catch(() => {});
      const snap = current && current.snap;
      const nonce = parsed.searchParams.get('nonce');
      return json(res, 200, {
        app: 'oak-stone-dashboard', version: VERSION,
        vault: snap ? snap.available : null, lastScan: snap ? snap.scannedAt : null, warnings: snap ? snap.warnings.length : null, conflicts: snap ? snap.conflicts.length : null,
        ...(key && nonce ? { proof: proof(nonce.slice(0, 64)) } : {}),
      });
    }
    const state = await snapshot();
    if (route === '/api/version') return json(res, 200, { version: state.version });

    const q = parsed.searchParams;
    const pick = (k, allowed) => (allowed.includes(q.get(k)) ? q.get(k) : '');
    const filters = {
      person: pick('person', cfg.employees.map((e) => e.name)),
      category: pick('category', ['active', 'pre-construction', 'finished']),
      job: pick('job', state.snap.jobs.map((j) => j.name)),
    };
    const ctx = { cfg, snap: state.snap, reverted: state.reverted, version: state.version, token, filters, today: todayIn(cfg.timeZone) };
    let page = null;
    if (route === '/') page = pages.deskPage(ctx);
    else if (route === '/calendar') page = pages.calendarPage(ctx, q);
    else if (route === '/meetings') page = pages.meetingsPage(ctx, q);
    else if (route === '/feedback') page = pages.feedbackPage(ctx, VERSION, q.get('from'));
    else if (route === '/emails') page = pages.emailsPage(ctx);
    else if (route === '/settings') page = pages.settingsPage(ctx, { version: VERSION, backupDir: path.join(cfg.backupDataDir || cfg.dataDir, 'backups') });
    // A job or note page that is open while the vault goes away must not claim it was removed.
    else if (!state.snap.available && (route === '/note' || route === '/job')) page = pages.missingVaultPage(ctx);
    else if (route === '/note') page = pages.notePage(ctx, q.get('rel'));
    else if (route === '/job') page = pages.jobPage(ctx, q.get('name'), q.get('tab'));
    if (!page) return send(res, 404, '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Not found · Oak &amp; Stone</title><link rel="stylesheet" href="/public/style.css"></head><body><main><h1>Not found</h1><p><a href="/">Back to My Desk</a></p></main></body></html>');
    return send(res, 200, page.toString());
  }

  const server = http.createServer((req, res) => {
    handle(req, res).catch((err) => {
      log(`request failed: ${err.code || err.name}`); // message may contain note text, so it is not logged
      if (!res.headersSent) send(res, 500, 'Something went wrong. Reload the page.', 'text/plain');
      else res.end();
    });
  });
  server.requestTimeout = 15000;
  server.headersTimeout = 10000;

  function close() {
    closed = true; // a scan still running must not start a new watcher after this
    if (watcher) watcher.close();
    watcher = null;
    clearTimeout(timer);
    server.closeAllConnections();
    return new Promise((r) => server.close(() => r()));
  }

  const clearStale = async () => { if (writer) await writer.clearStale(); };

  return { server, close, clearStale, host: HOST, port: cfg.port, snapshot, version: VERSION };
}

module.exports = { createApp, accessKey };
