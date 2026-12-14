'use strict';
// GA-operated initial deployment only. Never use this to execute an untrusted update.
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const crypto = require('node:crypto');
const { spawnSync } = require('node:child_process');
const hash = (file) => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
function regularFile(file) {
  if (!fs.lstatSync(file).isFile()) throw Error('Expected an ordinary file: ' + path.basename(file));
}
function validateTree(dir) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const file = path.join(dir, entry.name);
    if (entry.isDirectory()) validateTree(file);
    else if (!entry.isFile()) throw Error('Links and special files are not allowed in deployment media.');
  }
}

function copyRuntime(source, expected, root) {
  regularFile(source);
  if (!/^[a-f0-9]{64}$/.test(expected) || hash(source) !== expected) throw Error('Runtime checksum mismatch. Obtain a fresh package from Green Automations.');
  const dir = path.join(root, 'runtime', expected);
  const dest = path.join(dir, 'node.exe');
  fs.mkdirSync(dir, { recursive: true });
  if (!fs.existsSync(dest)) {
    const staged = path.join(dir, 'node-' + crypto.randomUUID() + '.tmp');
    try {
      fs.copyFileSync(source, staged, fs.constants.COPYFILE_EXCL);
      if (hash(staged) !== expected) throw Error('Runtime copy failed verification.');
      fs.renameSync(staged, dest);
    } finally { fs.rmSync(staged, { force: true }); }
  }
  regularFile(dest);
  if (hash(dest) !== expected) throw Error('Installed runtime checksum mismatch. Contact Green Automations.');
  return dest;
}

function build({ app, node, expected, out }) {
  app = path.resolve(app); out = path.resolve(out);
  regularFile(node);
  if (!/^[a-f0-9]{64}$/.test(expected) || hash(node) !== expected) throw Error('Runtime checksum mismatch.');
  if (fs.existsSync(out)) throw Error('Choose a new output directory.');
  const { FILES, verify, manifest } = require('../scripts/release.js');
  // Validate required release files before making a distribution folder.
  for (const item of ['server.js', 'package.json', 'scripts/install.js']) regularFile(path.join(app, item));
  if (fs.existsSync(path.join(app, 'release-key.pub'))) verify(app, path.join(app, 'release-key.pub'));
  const staged = out + '.new-' + crypto.randomUUID();
  try {
    fs.mkdirSync(path.join(staged, 'app'), { recursive: true });
    for (const item of [...FILES, 'release.manifest', 'release.sig']) {
      const source = path.join(app, item);
      if (fs.existsSync(source)) fs.cpSync(source, path.join(staged, 'app', item), { recursive: true, filter: (f) => {
        if (fs.lstatSync(f).isSymbolicLink()) throw Error('Links are not allowed in a deployment package.');
        return !path.basename(f).startsWith('.');
      } });
    }
    if (manifest(app) !== manifest(path.join(staged, 'app'))) throw Error('Application changed or was incomplete during packaging.');
    if (fs.existsSync(path.join(staged, 'app', 'release-key.pub'))) verify(path.join(staged, 'app'), path.join(app, 'release-key.pub'));
    fs.copyFileSync(node, path.join(staged, 'node.exe'));
    if (hash(path.join(staged, 'node.exe')) !== expected) throw Error('Runtime copy failed verification.');
    fs.copyFileSync(__filename, path.join(staged, 'setup.cjs'));
    fs.writeFileSync(path.join(staged, 'runtime.sha256'), expected + '\n');
    fs.writeFileSync(path.join(staged, 'Install Oak and Stone.bat'), '@echo off\r\nsetlocal\r\n"%~dp0node.exe" "%~dp0setup.cjs" install\r\nif errorlevel 1 (\r\n  echo Installation not completed. Contact Green Automations.\r\n  pause\r\n  exit /b 1\r\n)\r\n');
    fs.renameSync(staged, out);
  } finally { fs.rmSync(staged, { recursive: true, force: true }); }
  return out;
}

function setup() {
  if (process.platform !== 'win32') throw Error('Use this package on Windows only.');
  const local = process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local');
  const root = path.join(local, 'Programs', 'OakStoneDashboard');
  if (fs.existsSync(path.join(root, 'current.txt'))) throw Error('Already installed. Use Update from the installed tools, not this initial installer.');
  const app = path.join(__dirname, 'app');
  // The initial USB itself must come from a trusted GA handoff. Validate its tree
  // before executing any application modules. This is not independent code signing.
  validateTree(app);
  const { verify } = require(path.join(app, 'scripts', 'release.js'));
  if (fs.existsSync(path.join(app, 'release-key.pub'))) verify(app, path.join(app, 'release-key.pub'));
  const expected = fs.readFileSync(path.join(__dirname, 'runtime.sha256'), 'utf8').trim();
  const node = copyRuntime(path.join(__dirname, 'node.exe'), expected, root);
  // Store only a validated hash, not a path supplied by removable media.
  const pointer = path.join(root, 'runtime.txt');
  const pending = pointer + '.' + crypto.randomUUID() + '.tmp';
  try {
    fs.writeFileSync(pending, expected + '\n', { flag: 'wx', flush: true });
    fs.renameSync(pending, pointer);
  } finally { fs.rmSync(pending, { force: true }); }
  const result = spawnSync(node, [path.join(app, 'scripts', 'install.js'), 'install'], { stdio: 'inherit', windowsHide: true });
  if (result.error) throw result.error;
  if (result.status !== 0) throw Error('Installation did not complete.');
}

module.exports = { hash, copyRuntime, build, validateTree };
if (require.main === module) {
  try {
    const [cmd, app, node, expected, out] = process.argv.slice(2);
    if (cmd === 'build' && app && node && expected && out) console.log(build({ app, node, expected, out }));
    else if (cmd === 'install') setup();
    else throw Error('Usage: node usb-deploy.cjs build <app> <official node.exe> <verified SHA256> <new output folder>');
  } catch (err) { console.error(err.message); process.exitCode = 1; }
}
