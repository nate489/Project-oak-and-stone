'use strict';
// The desktop icon: make sure the dashboard is running, then open it in the browser with the key.
const path = require('path');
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

async function ours(port) {
  try {
    const res = await fetch(`http://127.0.0.1:${port}/api/health`, { signal: AbortSignal.timeout(1000) });
    return (await res.json()).app === 'oak-stone-dashboard';
  } catch { return false; }
}

async function openDashboard({ configFile = process.argv[2], browse = openBrowser, kick = startService, launch = startDirectly, tries = 30 } = {}) {
  const cfg = loadConfig(configFile);
  let up = await ours(cfg.port);
  if (!up && kick() === false) launch(cfg.file);
  for (let i = 0; !up && i < tries; i++) {
    await new Promise((r) => setTimeout(r, 500));
    up = await ours(cfg.port);
  }
  const base = `http://127.0.0.1:${cfg.port}/`;
  // Do not hand the key to some other program that happens to be using the port.
  browse(up && cfg.requireKey ? `${base}open?key=${accessKey(cfg.dataDir)}` : base);
}

module.exports = { openDashboard, main: () => openDashboard() };
if (require.main === module) openDashboard();
