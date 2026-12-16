'use strict';
// Installs for the signed-in person only: no administrator rights, no system-wide changes.
//   <root>/versions/<x.y.z>/   the program (earlier versions are kept for rollback)
//   <root>/current.txt         which version runs
//   <data>/config.json         this computer's settings, backups and logs (kept on uninstall)
const fs = require('fs');
const os = require('os');
const path = require('path');
const readline = require('readline');
const crypto = require('crypto');
const { accessKey } = require('../lib/server');
const { execFileSync, spawn } = require('child_process');
const { loadConfig, DEFAULTS } = require('../lib/config');
const { verify, manifest, FILES } = require('./release');
const { validVault, selectSettings } = require('./demo-vault');

const LABEL = 'com.greenautomations.oakstone';
const TASK = 'Oak and Stone Dashboard';

function paths(home, platform) {
  const join = path.join;
  if (platform === 'win32') {
    // Company computers can move this folder; the rest of the dashboard looks where Windows says it is.
    const local = (home === os.homedir() && process.env.LOCALAPPDATA) || join(home, 'AppData', 'Local');
    return {
      root: join(local, 'Programs', 'OakStoneDashboard'), data: join(local, 'OakStoneDashboard'),
      desktop: join(home, 'Desktop'), startup: join(home, 'AppData', 'Roaming', 'Microsoft', 'Windows', 'Start Menu', 'Programs', 'Startup'),
    };
  }
  const support = join(home, 'Library', 'Application Support');
  return { root: join(support, 'OakStoneDashboardApp'), data: join(support, 'OakStoneDashboard'), desktop: join(home, 'Desktop'), startup: join(home, 'Library', 'LaunchAgents') };
}

const xml = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const sh = (s) => `'${String(s).replace(/'/g, `'\\''`)}'`;

/**
 * What to create for login start and the desktop icon. On Windows these are shortcuts (`args`);
 * "conhost --headless" runs Node without a console window and without VBScript.
 */
function autostartFiles(platform, { launcher, node, config, home, desktop }) {
  const p = paths(home, platform);
  if (desktop) p.desktop = desktop;
  if (platform === 'win32') {
    const args = `--headless "${node}" "${launcher}" "${config}"`;
    return [
      { file: path.join(p.startup, 'Oak and Stone Dashboard.lnk'), args: `${args} "login"` },
      { file: path.join(p.desktop, 'Oak & Stone Dashboard.lnk'), args: `${args} "open"` },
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
  // A second entry that runs once per sign-in and opens the page. The first one stays silent.
  const loginPlist = plist.replace(`<key>Label</key><string>${LABEL}</string>`, `<key>Label</key><string>${LABEL}.login</string>`)
    .replace(`<string>${xml(config)}</string></array>`, `<string>${xml(config)}</string><string>login</string></array>`)
    .replace('<key>StartInterval</key><integer>300</integer>\n', '');
  return [
    { file: path.join(p.startup, `${LABEL}.plist`), content: plist },
    { file: path.join(p.startup, `${LABEL}.login.plist`), content: loginPlist },
    { file: path.join(p.desktop, 'Oak & Stone Dashboard.command'), content: `#!/bin/sh\nexec ${sh(node)} ${sh(launcher)} ${sh(config)} open\n`, mode: 0o755 },
  ];
}

// Scripts hold no paths or names: those travel in environment variables, so nothing needs quoting.
const runPowershell = (script, env = {}) => execFileSync('powershell.exe', ['-NoProfile', '-STA', '-Command', `$ErrorActionPreference = 'Stop'; [Console]::OutputEncoding = [Text.Encoding]::UTF8; ${script}`], { encoding: 'utf8', env: { ...process.env, ...env } }).trim();

const SHORTCUT = "$s = (New-Object -ComObject WScript.Shell).CreateShortcut($env:OAK_LNK); $s.TargetPath = Join-Path $env:SystemRoot 'System32\\conhost.exe'; $s.Arguments = $env:OAK_ARGS; $s.IconLocation = $env:OAK_ICON; $s.Save()";

// schtasks.exe cannot allow running on battery or remove the 3-day time limit, so use the cmdlets.
const REGISTER = [
  "$a = New-ScheduledTaskAction -Execute (Join-Path $env:SystemRoot 'System32\\conhost.exe') -Argument $env:OAK_ARGS",
  '$t = New-ScheduledTaskTrigger -Once -At (Get-Date) -RepetitionInterval (New-TimeSpan -Minutes 5)',
  '$s = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -StartWhenAvailable -MultipleInstances IgnoreNew -ExecutionTimeLimit ([TimeSpan]::Zero)',
  'Register-ScheduledTask -TaskName $env:OAK_TASK -Action $a -Trigger $t -Settings $s -Force | Out-Null',
  'Start-ScheduledTask -TaskName $env:OAK_TASK',
].join('; ');

/** OneDrive often moves the Windows desktop, so ask Windows where it is. */
function realDesktop(platform, run) {
  if (platform !== 'win32') return undefined;
  try { return run("[Environment]::GetFolderPath('Desktop')") || undefined; } catch { return undefined; }
}

/** Compares "1.2.0" and "1.2.0-rc.1" style numbers. A release candidate comes before its release. */
function compareVersions(a, b) {
  const [x, y] = [a, b].map((v) => { const [main, ...pre] = v.split('-'); return { main, pre: pre.join('-') }; });
  const order = (m, n) => m.localeCompare(n, 'en', { numeric: true });
  return order(x.main, y.main) || (x.pre && y.pre ? order(x.pre, y.pre) : (x.pre ? -1 : 0) + (y.pre ? 1 : 0));
}

/** Starts the dashboard without the operating system's help. A second copy just exits. */
const launchDirect = (node, launcher, config) => spawn(node, [launcher, config], { detached: true, stdio: 'ignore', windowsHide: true }).unref();

/** Written beside the file and renamed over it, so a power cut cannot leave it half written. */
function writeWhole(file, text) {
  fs.writeFileSync(`${file}.tmp`, text, { flush: true });
  fs.renameSync(`${file}.tmp`, file);
}

const LAUNCHER = `'use strict';
// Runs whichever version current.txt names. This file never changes between updates.
const fs = require('fs');
const path = require('path');
const version = fs.readFileSync(path.join(__dirname, 'current.txt'), 'utf8').trim();
const script = ['open', 'login'].includes(process.argv[3]) ? 'open.js' : 'supervisor.js';
require(path.join(__dirname, 'versions', version, 'scripts', script)).main();
`;

const readVersion = (p, file = 'current.txt') => { try { return fs.readFileSync(path.join(p.root, file), 'utf8').trim(); } catch { return ''; } };

/** The saved settings, or null if there are none that can be read. */
function readSettings(file) {
  try {
    const settings = JSON.parse(fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, ''));
    return settings && typeof settings === 'object' && !Array.isArray(settings) ? settings : null;
  } catch { return null; }
}

/** Asks the copy of "version" to stop, and waits until it has. */
function stopRunning(p, node, version = readVersion(p)) {
  try {
    execFileSync(node, [path.join(p.root, 'versions', version, 'scripts', 'supervisor.js'), path.join(p.data, 'config.json'), '--stop'], { timeout: 10000 });
  } catch { /* not installed or not running */ }
}

function activateAutostart(platform, p, node, run) {
  if (platform === 'win32') {
    run(REGISTER, { OAK_TASK: TASK, OAK_ARGS: `--headless "${node}" "${path.join(p.root, 'launch.js')}" "${path.join(p.data, 'config.json')}"` });
  } else {
    const plist = path.join(p.startup, `${LABEL}.plist`);
    const domain = `gui/${process.getuid()}`;
    try { execFileSync('launchctl', ['bootout', `${domain}/${LABEL}`], { stdio: 'ignore' }); } catch { /* not loaded */ }
    execFileSync('launchctl', ['bootstrap', domain, plist], { stdio: 'ignore' });
  }
}

/** Sets up autostart. If the system refuses, the dashboard is started anyway and the person is told. */
function startUp(platform, p, node, run, launch) {
  try { activateAutostart(platform, p, node, run); return ''; } catch {
    launch(node, path.join(p.root, 'launch.js'), path.join(p.data, 'config.json'));
    return `${platform === 'win32' ? 'Windows would not create the scheduled task' : 'The system would not set up automatic start'}. The dashboard may not restart by itself if it stops completely. Tell Green Automations.`;
  }
}

function install({ source, vaultPath, employee, demoMode = false, changeSettings = false, home = os.homedir(), platform = process.platform, activate = true, node = process.execPath, run = runPowershell, launch = launchDirect }) {
  const p = paths(home, platform);
  const config = path.join(p.data, 'config.json');
  const damaged = fs.existsSync(config) && !readSettings(config);
  const fresh = damaged || !fs.existsSync(config);
  if (damaged && !vaultPath) throw new Error('The settings file cannot be read. Run Install to choose the vault folder and person again.');
  if ((fresh || changeSettings) && !validVault(vaultPath)) {
    throw new Error('That folder does not look like the vault. Choose "1. Oak & Stone Vault" (it contains Jobs and Calendar), or use demo setup.');
  }
  if (!['package.json', 'server.js', 'scripts'].every((f) => fs.existsSync(path.join(source, f)))) {
    throw new Error('That folder is not a dashboard update. Choose the "app" folder from Green Automations.');
  }
  const { version } = JSON.parse(fs.readFileSync(path.join(source, 'package.json'), 'utf8'));
  // The version becomes a folder name, so nothing but "1.2.3" or "1.2.3-rc.1" is accepted.
  if (!/^\d+\.\d+\.\d+(-[A-Za-z0-9]+(\.[A-Za-z0-9]+)*)?$/.test(version)) throw new Error('Bad version number.');
  // Once a signing key is installed, every update must be signed with it. The trusted copy sits
  // outside the version folders, so neither a keyless package nor Roll back can switch this off.
  const trusted = path.join(p.root, 'release-key.pub');
  const installed = readVersion(p); // empty on a first install
  const target = path.join(p.root, 'versions', version);
  const reinstall = path.resolve(source) === path.resolve(target);
  if (fs.existsSync(trusted) && !reinstall) {
    verify(source, trusted);
    if (!fs.existsSync(path.join(source, 'release-key.pub'))) throw new Error('This update has no public key in it. Get it from Green Automations.');
  }
  if (installed && !reinstall && compareVersions(version, installed) < 0) throw new Error(`This is an older version (${version}) than the one installed (${installed}). To go back, use Roll back.`);
  const present = fs.existsSync(path.join(target, 'server.js'));
  if (present && !reinstall && manifest(source) !== manifest(target)) throw new Error('This has the same version number as the installed copy but different files. Ask Green Automations for a new version number.');

  if (!present) {
    // Built beside the final folder and renamed into place, so a half copy is never used.
    const staging = `${target}.new`;
    fs.rmSync(staging, { recursive: true, force: true });
    fs.mkdirSync(staging, { recursive: true });
    const visible = (from) => !path.basename(from).startsWith('.');
    for (const item of [...FILES, 'release.manifest', 'release.sig']) {
      if (fs.existsSync(path.join(source, item))) fs.cpSync(path.join(source, item), path.join(staging, item), { recursive: true, filter: visible });
    }
    fs.rmSync(target, { recursive: true, force: true });
    fs.renameSync(staging, target);
  }
  if (fs.existsSync(path.join(target, 'release-key.pub'))) fs.copyFileSync(path.join(target, 'release-key.pub'), trusted);

  if (installed && installed !== version) writeWhole(path.join(p.root, 'previous.txt'), installed);
  writeWhole(path.join(p.root, 'launch.js'), LAUNCHER);
  writeWhole(path.join(p.root, 'current.txt'), version);

  fs.mkdirSync(p.data, { recursive: true });
  const warnings = [];
  if (damaged) {
    fs.copyFileSync(config, `${config}.damaged`);
    warnings.push('The old settings file could not be read. It was kept as "config.json.damaged" and new settings were made. Email addresses and the saving switch need to be set again.');
  }
  if (fresh) {
    writeWhole(config, JSON.stringify({
      vaultPath, port: DEFAULTS.port, employee, demoMode, allowSaves: false, timeZone: DEFAULTS.timeZone,
      requireKey: true, employees: DEFAULTS.employees, nameAliases: DEFAULTS.nameAliases, computerNames: [os.hostname()],
    }, null, 2));
  } else if (changeSettings) {
    const current = readSettings(config);
    // Keep the prior configuration before switching vaults. Never enable writes on a newly chosen vault.
    const saved = fs.mkdtempSync(path.join(p.data, 'previous-settings-'));
    fs.copyFileSync(config, path.join(saved, 'config.json'));
    writeWhole(config, JSON.stringify({ ...current, vaultPath, employee, demoMode, allowSaves: false,
      ...(demoMode ? { employees: DEFAULTS.employees, nameAliases: DEFAULTS.nameAliases } : {}) }, null, 2));
  }
  const { port } = loadConfig(config);
  for (const f of autostartFiles(platform, { launcher: path.join(p.root, 'launch.js'), node, config, home, desktop: realDesktop(platform, run) })) {
    // Security software can block writing to the desktop. That must not leave the dashboard stopped.
    try {
      fs.mkdirSync(path.dirname(f.file), { recursive: true });
      if (f.args) run(SHORTCUT, { OAK_LNK: f.file, OAK_ARGS: f.args, OAK_ICON: `${node},0` });
      else fs.writeFileSync(f.file, f.content, { mode: f.mode || 0o644 });
    } catch {
      warnings.push(`Could not create the icon or startup file "${path.basename(f.file)}". Tell Green Automations.`);
    }
  }
  // Stopped only now: anything that restarts it from here on starts the new version.
  if (activate) {
    if (installed) stopRunning(p, node, installed);
    warnings.push(startUp(platform, p, node, run, launch));
  }
  const previous = installed && installed !== version ? installed : '';
  /** Puts the version that was working back, when the new one does not start. */
  const revert = () => {
    if (activate) stopRunning(p, node, version);
    writeWhole(path.join(p.root, 'current.txt'), previous);
    fs.rmSync(path.join(p.root, 'previous.txt'), { force: true });
    if (activate) startUp(platform, p, node, run, launch);
  };
  return { root: p.root, config, version, port, warning: warnings.filter(Boolean).join('\n'), previous, revert };
}

function rollback({ home = os.homedir(), platform = process.platform, activate = true, node = process.execPath, run = runPowershell, launch = launchDirect } = {}) {
  const p = paths(home, platform);
  const previous = readVersion(p, 'previous.txt');
  if (!previous || !fs.existsSync(path.join(p.root, 'versions', previous, 'server.js'))) throw new Error('There is no earlier version to go back to.');
  const current = readVersion(p);
  writeWhole(path.join(p.root, 'current.txt'), previous);
  writeWhole(path.join(p.root, 'previous.txt'), current);
  if (activate) {
    stopRunning(p, node, current);
    startUp(platform, p, node, run, launch);
  }
  return previous;
}

function uninstall({ home = os.homedir(), platform = process.platform, activate = true, node = process.execPath, run = runPowershell } = {}) {
  const p = paths(home, platform);
  if (activate) {
    try {
      if (platform === 'win32') run('Unregister-ScheduledTask -TaskName $env:OAK_TASK -Confirm:$false', { OAK_TASK: TASK });
      else execFileSync('launchctl', ['bootout', `gui/${process.getuid()}/${LABEL}`], { stdio: 'ignore' });
    } catch { /* was not set up */ }
    stopRunning(p, node);
  }
  for (const f of autostartFiles(platform, { launcher: path.join(p.root, 'launch.js'), node, config: '', home, desktop: realDesktop(platform, run) })) fs.rmSync(f.file, { force: true });
  fs.rmSync(p.root, { recursive: true, force: true });
  return p.data;
}

function chooseFolder(prompt) {
  try {
    if (process.platform === 'win32') {
      return runPowershell(`Add-Type -AssemblyName System.Windows.Forms; $d = New-Object System.Windows.Forms.FolderBrowserDialog; $d.Description = "${prompt}"; if ($d.ShowDialog() -eq "OK") { $d.SelectedPath }`);
    }
    return execFileSync('osascript', ['-e', `POSIX path of (choose folder with prompt "${prompt}")`], { encoding: 'utf8' }).trim().replace(/\/$/, '');
  } catch { return ''; }
}

const question = (text) => new Promise((resolve) => {
  const ask = readline.createInterface({ input: process.stdin, output: process.stdout });
  ask.question(text, (answer) => { ask.close(); resolve(answer.trim()); });
});

async function askSettings() {
  return selectSettings(paths(os.homedir(), process.platform).data, { ask: question, pick: chooseFolder });
}

/** Confirms our own dashboard answers, not another program using the same port. */
async function answering(port, version, tries = 20, configFile) {
  const cfg = configFile && loadConfig(configFile);
  const key = cfg && cfg.requireKey ? accessKey(cfg.dataDir) : null;
  for (let i = 0; i < tries; i++) {
    try {
      const nonce = crypto.randomBytes(16).toString('hex');
      const res = await fetch(`http://127.0.0.1:${port}/api/health?nonce=${nonce}`, { signal: AbortSignal.timeout(2000), redirect: 'error' });
      if (!res.ok) throw new Error('health request failed');
      const h = await res.json();
      const proof = key && crypto.createHmac('sha256', key).update(nonce).digest('hex');
      if (h.app === 'oak-stone-dashboard' && h.version === version && (!key || h.proof === proof)) return true;
    } catch { /* not up yet */ }
    await new Promise((r) => setTimeout(r, 500));
  }
  return false;
}

async function main() {
  if (Number(process.versions.node.split('.')[0]) < 20) throw new Error('Node.js 20 or newer is needed. Install the LTS version from nodejs.org.');
  const command = process.argv[2] || 'install';
  if (command === 'rollback') {
    const version = rollback();
    const config = path.join(paths(os.homedir(), process.platform).data, 'config.json');
    // Same check as after an install: our own dashboard, this exact version, proven with the key.
    if (!(await answering(loadConfig(config).port, version, 20, config))) {
      throw new Error(`Switched to version ${version}, but could not confirm it is running (it may still be starting, or be too old to answer this check). Open the desktop icon; if the dashboard does not open, restart the computer and tell Green Automations (logs are in ${path.dirname(config)}).`);
    }
    console.log(`Now using version ${version}. It is running.`);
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
  } else if (!readSettings(config)) {
    if (fs.existsSync(config)) console.log('The settings file cannot be read, so please choose the settings again.');
    settings = await askSettings();
  } else if (!validVault(readSettings(config).vaultPath)) {
    console.log('The saved vault is unavailable. Choose a company vault or demo setup.');
    settings = { ...await askSettings(), changeSettings: true };
  } else if (/^c/i.test(await question('Press Return to keep your settings, or type C to change the vault, person, or demo mode: '))) {
    settings = { ...await askSettings(), changeSettings: true };
  }
  const done = install({ source, ...settings });
  await finish(done);
}

/** Confirms our dashboard answers, says so, and opens the page. */
async function finish(done, { check = answering, open = (config) => require('./open').openDashboard({ configFile: config }), say = console.log } = {}) {
  if (!(await check(done.port, done.version, 20, done.config))) {
    if (done.previous) {
      done.revert();
      const back = await check(done.port, done.previous, 20, done.config);
      throw new Error(`The update did not start. ${back ? `Version ${done.previous} is running again.` : `Version ${done.previous} was put back but is not answering either.`} Tell Green Automations; see logs/dashboard.log in ${path.dirname(done.config)}.`);
    }
    throw new Error(`Installed, but the dashboard is not answering on port ${done.port}. Another program may be using it. See logs/dashboard.log in ${path.dirname(done.config)}.`);
  }
  if (done.warning) say(`\nNote: ${done.warning}`);
  say(`\nInstalled and running: version ${done.version}.\nOpening the dashboard now. Later, use the "Oak & Stone Dashboard" icon on your desktop. It also opens each time you sign in.\nTools (update, roll back, restore, uninstall): ${path.join(done.root, 'versions', done.version, 'installers')}`);
  await open(done.config);
}

module.exports = { install, rollback, uninstall, answering, finish, autostartFiles, paths, launchDirect, LABEL, TASK };
if (require.main === module) main().catch((err) => { console.error(`\nNot completed: ${err.message}`); process.exitCode = 1; });
