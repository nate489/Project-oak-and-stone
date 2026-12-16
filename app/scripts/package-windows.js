'use strict';
// Build a portable Windows x64 package using an already verified official Node distribution.
// Usage: node scripts/package-windows.js <node.exe> <sha256> <LICENSE> <new output directory>
const fs = require('node:fs');
const path = require('node:path');
const { FILES, verify } = require('./release');
const { digest } = require('./runtime-windows');

function packageWindows({ source, node, sha256, license, output }) {
  if (!/^[a-f0-9]{64}$/.test(sha256) || !fs.lstatSync(node).isFile() || digest(node) !== sha256) throw new Error('Wrong Node executable SHA-256.');
  const binary = fs.readFileSync(node);
  const pe = binary.length >= 64 ? binary.readUInt32LE(60) : 0;
  if (binary.length < 64 || binary.toString('ascii', 0, 2) !== 'MZ' || pe < 64 || pe + 6 > binary.length ||
      binary.readUInt32LE(pe) !== 0x4550 || binary.readUInt16LE(pe + 4) !== 0x8664) throw new Error('Expected an official Windows x64 Node executable.');
  if (!fs.lstatSync(license).isFile() || !fs.statSync(license).size) throw new Error('Include the license from the same Node distribution.');
  const required = ['server.js', 'package.json', 'lib', 'web', 'public', 'scripts', 'installers'];
  for (const file of required) if (!fs.existsSync(path.join(source, file))) throw new Error('Missing app file: ' + file);
  const key = path.join(source, 'release-key.pub');
  const signed = fs.existsSync(key);
  if (signed) verify(source, key);
  else if (['release.manifest', 'release.sig'].some((f) => fs.existsSync(path.join(source, f)))) throw new Error('Incomplete signed release.');
  const out = path.resolve(output);
  const rel = path.relative(path.resolve(source), out);
  if (!rel || (!rel.startsWith('..' + path.sep) && rel !== '..' && !path.isAbsolute(rel))) throw new Error('Package output must be outside the application source tree.');
  if (fs.existsSync(out)) throw new Error('Choose a new output directory; nothing will be overwritten.');
  fs.mkdirSync(path.dirname(out), { recursive: true });
  const stage = fs.mkdtempSync(path.join(path.dirname(out), '.oak-package-'));
  try {
    const app = path.join(stage, 'app');
    fs.mkdirSync(app);
    const filter = (file) => {
      if (path.basename(file).startsWith('.')) return false;
      const st = fs.lstatSync(file);
      if (!st.isFile() && !st.isDirectory()) throw new Error('Unsupported file in package: ' + file);
      return true;
    };
    for (const file of [...FILES, 'release.manifest', 'release.sig']) {
      const from = path.join(source, file);
      if (fs.existsSync(from)) fs.cpSync(from, path.join(app, file), { recursive: true, filter });
    }
    const runtime = path.join(app, 'runtime');
    fs.mkdirSync(runtime);
    fs.copyFileSync(node, path.join(runtime, 'node.exe'));
    fs.copyFileSync(license, path.join(runtime, 'LICENSE.txt'));
    fs.writeFileSync(path.join(runtime, 'sha256.txt'), sha256 + '\n');
    if (digest(path.join(runtime, 'node.exe')) !== sha256) throw new Error('Packaged runtime copy failed verification.');
    if (signed) verify(app, key);
    // Same name as in the source download, so one set of instructions covers both.
    fs.writeFileSync(path.join(stage, 'START HERE - Install Dashboard.bat'),
      '@echo off\r\nsetlocal DisableDelayedExpansion\r\ncall "%~dp0app\\installers\\Install (Windows).bat"\r\nexit /b %ERRORLEVEL%\r\n');
    fs.writeFileSync(path.join(stage, 'START HERE - Read me.txt'), [
      'OAK & STONE DASHBOARD - WINDOWS x64',
      '',
      '1. Right-click the ZIP, choose Extract All.',
      '2. In the extracted folder, double-click START HERE - Install Dashboard.bat.',
      '3. Choose 1 for the company vault, or 2 for a demo with made-up jobs. Then choose the person.',
      '4. The dashboard opens. Later, use the Oak & Stone Dashboard icon on the desktop.',
      '',
      'No internet or separate Node.js install is needed: the verified runtime is included.',
      'Updates are handed over in person: run Update from the installed tools folder and choose the new app folder.',
      'Only run packages received directly from Green Automations. Do not turn off antivirus or Windows protections.',
      '',
    ].join('\r\n'));
    fs.renameSync(stage, out);
    return out;
  } finally { fs.rmSync(stage, { recursive: true, force: true }); }
}
module.exports = { packageWindows };
if (require.main === module) {
  try {
    const [node, sha256, license, output] = process.argv.slice(2);
    if (!node || !sha256 || !license || !output) throw new Error('Usage: node scripts/package-windows.js <node.exe> <sha256> <LICENSE> <new output directory>');
    console.log('Package ready: ' + packageWindows({ source: path.join(__dirname, '..'), node, sha256, license, output }));
  } catch (err) { console.error(err.message); process.exitCode = 1; }
}
