'use strict';
// The desktop icon: make sure the dashboard is running, then open it in the browser with the key.
const path = require('path');
const crypto = require('crypto');
const { execFileSync, spawn } = require('child_process');
const { loadConfig } = require('../lib/config');
const { accessKey } = require('../lib/server');
const { launchDirect, LABEL, TASK } = require('./install');

function startService() {
  try {
    if (process.platform === 'win32') execFileSync('schtasks', ['/Run', '/TN', TASK], { stdio: 'ignore', windowsHide: true });
    else execFileSync('launchctl', ['kickstart', `gui/${process.getuid()}/${LABEL}`], { stdio: 'ignore' });
    return true;
  } catch { return false; }
}

const startDirectly = (config) => launchDirect(process.execPath, path.join(__dirname, 'supervisor.js'), config);

function openBrowser(url) {
  const [command, args] = process.platform === 'win32' ? ['rundll32.exe', ['url.dll,FileProtocolHandler', url]] : ['open', [url]];
  spawn(command, args, { detached: true, stdio: 'ignore' }).unref();
}

/** Our dashboard, not another program on the port: it must show it can read this account's key. */
async function ours(port, key) {
  try {
    const nonce = crypto.randomBytes(16).toString('hex');
    const res = await fetch(`http://127.0.0.1:${port}/api/health?nonce=${nonce}`, { signal: AbortSignal.timeout(2000) });
    const health = await res.json();
    if (health.app !== 'oak-stone-dashboard') return false;
    return !key || health.proof === crypto.createHmac('sha256', key).update(nonce).digest('hex');
  } catch { return false; }
}

async function openDashboard({ configFile = process.argv[2], login = false, browse = openBrowser, kick = startService, launch = startDirectly, tries = 30 } = {}) {
  const cfg = loadConfig(configFile);
  const key = cfg.requireKey ? accessKey(cfg.dataDir) : null;
  let up = await ours(cfg.port, key);
  if (!up && kick() === false) launch(cfg.file);
  for (let i = 0; !up && i < tries; i++) {
    await new Promise((r) => setTimeout(r, 500));
    up = await ours(cfg.port, key);
  }
  // At sign-in the page opens only if the setting allows it; the desktop icon always opens it.
  if (login && !cfg.openAtSignIn) return;
  const base = `http://127.0.0.1:${cfg.port}/`;
  // The key is only handed to a program that passed the check above.
  browse(up && key ? `${base}open?key=${key}` : base);
}

module.exports = { openDashboard, main: () => openDashboard({ login: process.argv[3] === 'login' }) };
if (require.main === module) openDashboard();
