'use strict';
// Keeps one dashboard running: restarts it after a crash with growing delays.
// A second copy exits immediately, so it is safe to start this from login, a timer and the shortcut.
const fs = require('fs');
const net = require('net');
const path = require('path');
const crypto = require('crypto');
const { spawn } = require('child_process');
const { loadConfig } = require('../lib/config');
const { createLogger } = require('../lib/log');

const backoff = (failures) => Math.min(60000, 1000 * 2 ** (Math.max(1, failures) - 1));
// A dashboard that has not answered three checks in a row is stuck, not merely busy.
const PING_MS = Number(process.env.OAK_PING_MS) || 15000;
const MISSED_LIMIT = 3;

/** A local pipe is the lock: the operating system releases it even if this process is killed. */
function lockPath(dataDir) {
  const id = crypto.createHash('sha256').update(path.resolve(dataDir)).digest('hex').slice(0, 16);
  if (process.platform === 'win32') return `\\\\.\\pipe\\oakstone-${id}`;
  // Beside the settings, where temporary-file cleaners do not reach. Socket paths are limited to ~100 characters.
  const local = path.join(path.resolve(dataDir), 'run.sock');
  return local.length < 100 ? local : path.join('/tmp', `oakstone-${id}.sock`);
}

function acquire(address, onStop) {
  return new Promise((resolve) => {
    const server = net.createServer((c) => {
      c.on('data', (d) => { if (String(d).startsWith('stop')) onStop(); });
      c.on('error', () => {});
    });
    server.once('error', () => {
      // Either another supervisor owns it, or a dead one left a socket file behind.
      const probe = net.connect(address);
      probe.on('connect', () => { probe.destroy(); resolve(null); });
      probe.on('error', () => {
        if (process.platform === 'win32') return resolve(null);
        fs.rmSync(address, { force: true });
        server.once('error', () => resolve(null));
        server.listen(address, () => resolve(server));
      });
    });
    server.listen(address, () => resolve(server));
  });
}

/** Resolves when the running copy has exited: the connection is left open until that closes it. */
function stop(address) {
  return new Promise((resolve) => {
    const c = net.connect(address, () => c.write('stop'));
    c.resume();
    c.on('close', resolve);
    c.on('error', () => resolve());
  });
}

async function main() {
  const configFile = process.argv[2] && !process.argv[2].startsWith('--') ? process.argv[2] : undefined;
  const cfg = loadConfig(configFile);
  const address = lockPath(cfg.dataDir);
  if (process.argv.includes('--stop')) return stop(address);

  fs.mkdirSync(cfg.dataDir, { recursive: true });
  const log = createLogger(cfg.dataDir, 'supervisor.log');
  let child = null;
  let lock = null;
  let stopping = false;
  let failures = 0;
  let wait = null;

  const shutdown = () => {
    if (stopping) return;
    stopping = true;
    clearTimeout(wait);
    log('stopping');
    const done = () => {
      try { fs.rmSync(path.join(cfg.dataDir, 'server.pid'), { force: true }); } catch { /* only informational */ }
      if (lock) lock.close();
      process.exit(0);
    };
    if (!child || child.exitCode !== null || child.signalCode !== null) return done();
    child.once('exit', done);
    child.kill('SIGTERM');
    setTimeout(() => child.kill('SIGKILL'), 3000);
  };
  lock = await acquire(address, shutdown);
  if (!lock) return; // already running

  const run = () => {
    const started = Date.now();
    child = spawn(process.execPath, [path.join(__dirname, '..', 'server.js'), cfg.file], { stdio: ['ignore', 'ignore', 'ignore', 'ipc'], windowsHide: true });
    // For troubleshooting only: a full disk or a locked file must not stop the watchdog.
    try { fs.writeFileSync(path.join(cfg.dataDir, 'server.pid'), String(child.pid)); } catch (err) { log(`could not note the process id (${err.code})`); }
    let ended = false;
    let missed = 0;
    const current = child;
    current.on('message', (m) => { if (m === 'pong') missed = 0; });
    const pinger = setInterval(() => {
      if (missed++ >= MISSED_LIMIT) { log('server stopped responding; restarting it'); current.kill('SIGKILL'); return; }
      if (current.connected) current.send('ping', () => {});
    }, PING_MS);
    const exited = (code) => {
      if (ended || stopping) return;
      ended = true;
      clearInterval(pinger);
      failures = Date.now() - started > 60000 ? 1 : failures + 1;
      const delay = backoff(failures);
      log(`server exited (${code}); restarting in ${delay / 1000}s`);
      wait = setTimeout(run, delay);
    };
    child.on('exit', exited);
    child.on('error', (err) => exited(err.code));
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
  run();
}

module.exports = { backoff, lockPath, main };
if (require.main === module) main();
