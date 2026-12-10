'use strict';
// Installs for the signed-in person only: no administrator rights, no system-wide changes.
//   <root>/versions/<x.y.z>/   the program (earlier versions are kept for rollback)
//   <root>/current.txt         which version runs
//   <data>/config.json         this computer's settings, backups and logs (kept on uninstall)
const fs = require('fs');
const os = require('os');
const path = require('path');
const readline = require('readline');
const { execFileSync, spawn } = require('child_process');
const { loadConfig, DEFAULTS } = require('../lib/config');
const { verify, FILES } = require('./release');

const LABEL = 'com.greenautomations.oakstone';
const TASK = 'Oak and Stone Dashboard';

function paths(home, platform) {
  const join = platform === 'win32' ? path.win32.join : path.posix.join;
  if (platform === 'win32') {
    const local = join(home, 'AppData', 'Local');
    return {
      root: join(local, 'Programs', 'OakStoneDashboard'), data: join(local, 'OakStoneDashboard'),
      desktop: join(home, 'Desktop'), startup: join(home, 'AppData', 'Roaming', 'Microsoft', 'Windows', 'Start Menu', 'Programs', 'Startup'),
    };
  }
  const support = join(home, 'Library', 'Application Support');
  return { root: join(support, 'OakStoneDashboardApp'), data: join(support, 'OakStoneDashboard'), desktop: join(home, 'Desktop'), startup: join(home, 'Library', 'LaunchAgents') };
}

const xml = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
// Windows Script Host string literal: quotes are doubled.
const vbs = (s) => String(s).replace(/"/g, '""');
const sh = (s) => `'${String(s).replace(/'/g, `'\\''`)}'`;

function autostartFiles(platform, { launcher, node, config, home, port, desktop }) {
  const p = paths(home, platform);
  if (desktop) p.desktop = desktop;
  const url = `http://127.0.0.1:${port}/`;
  if (platform === 'win32') {
    const run = `Set sh = CreateObject("WScript.Shell")\r\nsh.Run """${vbs(node)}"" ""${vbs(launcher)}"" ""${vbs(config)}""", 0, False\r\n`;
    return [
      { file: path.win32.join(path.win32.dirname(launcher), 'start-hidden.vbs'), content: run },
      { file: path.win32.join(p.startup, 'Oak and Stone Dashboard.vbs'), content: run },
      // The desktop icon starts it if needed, waits a moment and opens the browser.
      { file: path.win32.join(p.desktop, 'Oak & Stone Dashboard.vbs'), content: `${run}WScript.Sleep 1500\r\nsh.Run "${url}"\r\n` },
    ];
  }
  const plist = `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
<key>Label</key><string>${LABEL}</string>
<key>ProgramArguments</key><array><string>${xml(node)}</string><string>${xml(launcher)}</string><string>${xml(config)}</string></array>
<key>RunAtLoad</key><true/>
<key>StartInterval</key><integer>300</integer>
<key>WorkingDirectory</key><string>${xml(home)}</string>
</dict></plist>
`;
  return [
    { file: path.posix.join(p.startup, `${LABEL}.plist`), content: plist },
    { file: path.posix.join(p.desktop, 'Oak & Stone Dashboard.command'), content: `#!/bin/sh\nlaunchctl kickstart gui/$(id -u)/${LABEL} 2>/dev/null || (nohup ${sh(node)} ${sh(launcher)} ${sh(config)} >/dev/null 2>&1 &)\nsleep 1\nopen ${sh(url)}\n`, mode: 0o755 },
  ];
}

// Windows Script Host reads UTF-8 as the local code page; UTF-16 keeps names like José intact.
const encodeFile = (f) => (f.file.endsWith('.vbs') ? Buffer.from('\ufeff' + f.content, 'utf16le') : Buffer.from(f.content, 'utf8'));

const powershell = (script) => execFileSync('powershell.exe', ['-NoProfile', '-STA', '-Command', `[Console]::OutputEncoding = [Text.Encoding]::UTF8; ${script}`], { encoding: 'utf8' }).trim();

/** OneDrive often moves the Windows desktop, so ask Windows where it is. */
function realDesktop(platform) {
  if (platform !== 'win32' || process.platform !== 'win32') return undefined;
  try { return powershell("[Environment]::GetFolderPath('Desktop')") || undefined; } catch { return undefined; }
}

const LAUNCHER = `'use strict';
// Runs whichever version current.txt names. This file never changes between updates.
const fs = require('fs');
const path = require('path');
const version = fs.readFileSync(path.join(__dirname, 'current.txt'), 'utf8').trim();
require(path.join(__dirname, 'versions', version, 'scripts', 'supervisor.js')).main();
`;

function stopRunning(p, node) {
  try {
    const version = fs.readFileSync(path.join(p.root, 'current.txt'), 'utf8').trim();
    execFileSync(node, [path.join(p.root, 'versions', version, 'scripts', 'supervisor.js'), path.join(p.data, 'config.json'), '--stop'], { timeout: 10000 });
  } catch { /* not installed or not running */ }
}

function activateAutostart(platform, p) {
  if (platform === 'win32') {
    const hidden = path.join(p.root, 'start-hidden.vbs');
    execFileSync('schtasks', ['/Create', '/F', '/SC', 'MINUTE', '/MO', '5', '/TN', TASK, '/TR', `wscript.exe "${hidden}"`], { stdio: 'ignore' });
    spawn('wscript.exe', [hidden], { detached: true, stdio: 'ignore' }).unref();
  } else {
    const plist = path.join(p.startup, `${LABEL}.plist`);
    const domain = `gui/${process.getuid()}`;
    try { execFileSync('launchctl', ['bootout', `${domain}/${LABEL}`], { stdio: 'ignore' }); } catch { /* not loaded */ }
    execFileSync('launchctl', ['bootstrap', domain, plist], { stdio: 'ignore' });
  }
}

function install({ source, vaultPath, employee, home = os.homedir(), platform = process.platform, activate = true, node = process.execPath }) {
  const p = paths(home, platform);
  const config = path.join(p.data, 'config.json');
  const fresh = !fs.existsSync(config);
  if (fresh) {
    const looksRight = vaultPath && ['Jobs', 'Calendar'].every((d) => fs.existsSync(path.join(vaultPath, d)));
    if (!looksRight) throw new Error('That folder does not look like the vault. Choose "1. Oak & Stone Vault" (it contains Jobs and Calendar).');
  }
  const { version } = JSON.parse(fs.readFileSync(path.join(source, 'package.json'), 'utf8'));
  if (!/^[\w.-]+$/.test(version)) throw new Error('Bad version number.');
  // Once a signing key is installed, an update must carry a valid signature for it.
  try {
    const installed = fs.readFileSync(path.join(p.root, 'current.txt'), 'utf8').trim();
    const key = path.join(p.root, 'versions', installed, 'release-key.pub');
    if (fs.existsSync(key)) verify(source, key);
  } catch (err) { if (err.code !== 'ENOENT') throw err; }
  if (activate) stopRunning(p, node);

  const target = path.join(p.root, 'versions', version);
  const staging = `${target}.new`;
  fs.rmSync(staging, { recursive: true, force: true });
  fs.mkdirSync(staging, { recursive: true });
  for (const item of [...FILES, 'release.manifest', 'release.sig']) {
    if (fs.existsSync(path.join(source, item))) fs.cpSync(path.join(source, item), path.join(staging, item), { recursive: true });
  }
  fs.rmSync(target, { recursive: true, force: true });
  fs.renameSync(staging, target);

  let previous = '';
  try { previous = fs.readFileSync(path.join(p.root, 'current.txt'), 'utf8').trim(); } catch { /* first install */ }
  if (previous && previous !== version) fs.writeFileSync(path.join(p.root, 'previous.txt'), previous);
  fs.writeFileSync(path.join(p.root, 'current.txt'), version);
  fs.writeFileSync(path.join(p.root, 'launch.js'), LAUNCHER);

  fs.mkdirSync(p.data, { recursive: true });
  if (fresh) {
    fs.writeFileSync(config, JSON.stringify({
      vaultPath, port: DEFAULTS.port, employee, allowSaves: false, timeZone: DEFAULTS.timeZone,
      employees: DEFAULTS.employees, nameAliases: DEFAULTS.nameAliases, computerNames: [os.hostname()],
    }, null, 2));
  }
  const { port } = loadConfig(config);
  for (const f of autostartFiles(platform, { launcher: path.join(p.root, 'launch.js'), node, config, home, port, desktop: realDesktop(platform) })) {
    fs.mkdirSync(path.dirname(f.file), { recursive: true });
    fs.writeFileSync(f.file, encodeFile(f), { mode: f.mode || 0o644 });
  }
  if (activate) activateAutostart(platform, p);
  return { root: p.root, config, version, port };
}

function rollback({ home = os.homedir(), platform = process.platform, activate = true, node = process.execPath } = {}) {
  const p = paths(home, platform);
  let previous = '';
  try { previous = fs.readFileSync(path.join(p.root, 'previous.txt'), 'utf8').trim(); } catch { /* none */ }
  if (!previous || !fs.existsSync(path.join(p.root, 'versions', previous, 'server.js'))) throw new Error('There is no earlier version to go back to.');
  if (activate) stopRunning(p, node);
  const current = fs.readFileSync(path.join(p.root, 'current.txt'), 'utf8').trim();
  fs.writeFileSync(path.join(p.root, 'current.txt'), previous);
  fs.writeFileSync(path.join(p.root, 'previous.txt'), current);
  if (activate) activateAutostart(platform, p);
  return previous;
}

function uninstall({ home = os.homedir(), platform = process.platform, activate = true, node = process.execPath } = {}) {
  const p = paths(home, platform);
  if (activate) {
    try {
      if (platform === 'win32') execFileSync('schtasks', ['/Delete', '/F', '/TN', TASK], { stdio: 'ignore' });
      else execFileSync('launchctl', ['bootout', `gui/${process.getuid()}/${LABEL}`], { stdio: 'ignore' });
    } catch { /* was not set up */ }
    stopRunning(p, node);
  }
  for (const f of autostartFiles(platform, { launcher: path.join(p.root, 'launch.js'), node, config: '', home, port: 0, desktop: realDesktop(platform) })) fs.rmSync(f.file, { force: true });
  fs.rmSync(p.root, { recursive: true, force: true });
  return p.data;
}

function chooseFolder(prompt) {
  try {
    if (process.platform === 'win32') {
      return powershell(`Add-Type -AssemblyName System.Windows.Forms; $d = New-Object System.Windows.Forms.FolderBrowserDialog; $d.Description = "${prompt}"; if ($d.ShowDialog() -eq "OK") { $d.SelectedPath }`);
    }
    return execFileSync('osascript', ['-e', `POSIX path of (choose folder with prompt "${prompt}")`], { encoding: 'utf8' }).trim().replace(/\/$/, '');
  } catch { return ''; }
}

const question = (text) => new Promise((resolve) => {
  const ask = readline.createInterface({ input: process.stdin, output: process.stdout });
  ask.question(text, (answer) => { ask.close(); resolve(answer.trim()); });
});

async function askSettings() {
  console.log('Choose the vault folder in the window that opens...');
  const vaultPath = chooseFolder('Choose the folder 1. Oak & Stone Vault');
  const employee = { 1: 'Amos', 2: 'Zack' }[await question('Who uses this computer? Type 1 for Amos, 2 for Zack: ')];
  if (!employee) throw new Error('Please run the installer again and type 1 or 2.');
  return { vaultPath, employee };
}

/** Confirms our own dashboard answers, not another program using the same port. */
async function answering(port, version) {
  for (let i = 0; i < 20; i++) {
    try {
      const h = await (await fetch(`http://127.0.0.1:${port}/api/health`)).json();
      if (h.app === 'oak-stone-dashboard' && h.version === version) return true;
    } catch { /* not up yet */ }
    await new Promise((r) => setTimeout(r, 500));
  }
  return false;
}

async function main() {
  if (Number(process.versions.node.split('.')[0]) < 20) throw new Error('Node.js 20 or newer is needed. Install the LTS version from nodejs.org.');
  const command = process.argv[2] || 'install';
  if (command === 'rollback') {
    console.log(`Now using version ${rollback()}.`);
    return;
  }
  if (command === 'uninstall') {
    console.log(`Removed. Your settings and note backups are still in:\n  ${uninstall()}`);
    return;
  }
  const config = path.join(paths(os.homedir(), process.platform).data, 'config.json');
  let source = path.join(__dirname, '..');
  let settings = {};
  if (command === 'update') {
    console.log('Choose the new app folder from Green Automations...');
    source = chooseFolder('Choose the new app folder');
    if (!source) throw new Error('No folder chosen.');
  } else if (!fs.existsSync(config)) {
    settings = await askSettings();
  } else if (/^c/i.test(await question('Press Return to keep your settings, or type C to change the vault folder or person: '))) {
    settings = await askSettings();
    const current = JSON.parse(fs.readFileSync(config, 'utf8').replace(/^\uFEFF/, ''));
    if (!fs.existsSync(path.join(settings.vaultPath || '.', 'Jobs'))) throw new Error('That folder does not look like the vault.');
    fs.writeFileSync(config, JSON.stringify({ ...current, ...settings }, null, 2));
  }
  const done = install({ source, ...settings });
  if (!(await answering(done.port, done.version))) {
    throw new Error(`Installed, but the dashboard is not answering on port ${done.port}. Another program may be using it. See logs/dashboard.log in ${path.dirname(done.config)}.`);
  }
  console.log(`\nInstalled and running: version ${done.version}.\nUse the "Oak & Stone Dashboard" icon on your desktop.\nTools (update, roll back, restore, uninstall): ${path.join(done.root, 'versions', done.version, 'installers')}`);
}

module.exports = { install, rollback, uninstall, autostartFiles, encodeFile, paths };
if (require.main === module) main().catch((err) => { console.error(`\nNot completed: ${err.message}`); process.exitCode = 1; });
