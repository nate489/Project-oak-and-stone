'use strict';
// Windows-only bootstrap. The runtime is kept outside the program's version folders,
// so deleting the download or rolling back the app cannot remove the executable.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { spawnSync } = require('node:child_process');
const os = require('node:os');

const digest = (file) => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
const regular = (file) => fs.lstatSync(file).isFile();
const validHash = (hash) => /^[a-f0-9]{64}$/.test(hash);

function persistRuntime(source, root, expected) {
  if (!validHash(expected) || !regular(source) || digest(source) !== expected) {
    throw new Error('The bundled Node runtime does not match its package checksum.');
  }
  fs.mkdirSync(root, { recursive: true });
  const target = path.join(root, expected);
  const exe = path.join(target, 'node.exe');
  const check = () => {
    if (!fs.lstatSync(target).isDirectory() || !regular(exe) || digest(exe) !== expected) {
      throw new Error('The saved Node runtime is damaged. Contact Green Automations.');
    }
    return exe;
  };
  if (fs.existsSync(target)) return check();
  const stage = fs.mkdtempSync(path.join(root, '.stage-'));
  try {
    fs.copyFileSync(source, path.join(stage, 'node.exe'), fs.constants.COPYFILE_EXCL);
    if (digest(path.join(stage, 'node.exe')) !== expected) throw new Error('Runtime copy failed verification.');
    try { fs.renameSync(stage, target); }
    catch (err) { if (!fs.existsSync(target)) throw err; }
    return check();
  } finally { fs.rmSync(stage, { recursive: true, force: true }); }
}

function recordRuntime(root, hash) {
  if (!validHash(hash)) throw new Error('Invalid runtime identifier.');
  const dir = fs.mkdtempSync(path.join(root, '.pointer-'));
  try {
    const file = path.join(dir, 'current.txt');
    fs.writeFileSync(file, hash + '\n', { flag: 'wx', flush: true });
    fs.renameSync(file, path.join(root, 'current.txt'));
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
}

function main() {
  const command = process.argv[2];
  if (!['install', 'update', 'rollback', 'uninstall', 'restore'].includes(command)) throw new Error('Unknown installer action.');
  if (process.platform !== 'win32' || Number(process.versions.node.split('.')[0]) < 20) throw new Error('Windows and Node 20 or newer are required.');
  const bundled = path.resolve(__dirname, '../runtime/node.exe');
  const root = path.join(process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local'), 'OakStoneDashboard', 'runtime');
  let node = process.execPath;
  let hash;
  if (command === 'install' && fs.existsSync(bundled) && path.resolve(node).toLowerCase() === bundled.toLowerCase()) {
    hash = fs.readFileSync(path.join(path.dirname(bundled), 'sha256.txt'), 'utf8').trim();
    node = persistRuntime(bundled, root, hash);
  }
  const script = path.join(__dirname, command === 'restore' ? 'restore.js' : 'install.js');
  const result = spawnSync(node, [script, ...(command === 'restore' ? [] : [command])], {
    stdio: 'inherit', windowsHide: false, cwd: os.homedir(),
  });
  if (result.error) throw result.error;
  if (result.status === 0 && hash) recordRuntime(root, hash);
  process.exitCode = Number.isInteger(result.status) ? result.status : 1;
}

module.exports = { persistRuntime, recordRuntime, digest };
if (require.main === module) {
  try { main(); } catch (err) { console.error('Not completed: ' + err.message); process.exitCode = 1; }
}
