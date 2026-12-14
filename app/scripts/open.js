'use strict';
// The desktop icon: make sure the dashboard is running, then open it in the browser with the key.
const fs = require('fs');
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

/** A page to show while nothing is answering, instead of a "locked" or "cannot connect" one. */
function startingPage(dataDir, email) {
  const file = path.join(dataDir, 'starting.html');
  const safe = String(email).replace(/[^A-Za-z0-9@._+-]/g, '');
  fs.mkdirSync(dataDir, { recursive: true });
  fs.writeFileSync(file, `<!doctype html><meta charset="utf-8"><title>Oak &amp; Stone</title><h1>The dashboard is still starting</h1><p>Wait a minute, then double-click the Oak &amp; Stone Dashboard icon again.</p><p>If this keeps happening, tell Green Automations: ${safe}</p>`);
  return file;
}

/**
 * 'ours' only for our dashboard, which shows it can read this account's key; 'other' if some other
 * program answers on the port; '' if nothing does.
 */
async function ask(port, key) {
  try {
    const nonce = crypto.randomBytes(16).toString('hex');
    const res = await fetch(`http://127.0.0.1:${port}/api/health?nonce=${nonce}`, { signal: AbortSignal.timeout(2000) });
    const health = await res.json().catch(() => ({}));
    if (health.app !== 'oak-stone-dashboard') return 'other';
    return !key || health.proof === crypto.createHmac('sha256', key).update(nonce).digest('hex') ? 'ours' : 'other';
  } catch { return ''; }
}

async function openDashboard({ configFile = process.argv[2], login = false, browse = openBrowser, kick = startService, launch = startDirectly, tries = 30 } = {}) {
  const cfg = loadConfig(configFile);
  const key = cfg.requireKey ? accessKey(cfg.dataDir) : null;
  let answer = await ask(cfg.port, key);
  if (answer !== 'ours' && kick() === false) launch(cfg.file);
  for (let i = 0; answer !== 'ours' && i < tries; i++) {
    await new Promise((r) => setTimeout(r, 500));
    answer = await ask(cfg.port, key);
  }
  // At sign-in the page opens only if the setting allows it; the desktop icon always opens it.
  if (login && !cfg.openAtSignIn) return;
  const base = `http://127.0.0.1:${cfg.port}/`;
  // The key is only handed to a program that passed the check above.
  if (!answer) return browse(startingPage(cfg.dataDir, cfg.supportEmail));
  browse(answer === 'ours' && key ? `${base}open?key=${key}` : base);
}

module.exports = { openDashboard, main: () => openDashboard({ login: process.argv[3] === 'login' }) };
if (require.main === module) openDashboard();
