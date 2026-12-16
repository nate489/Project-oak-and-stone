'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { packageWindows } = require('../scripts/package-windows');
const { digest } = require('../scripts/runtime-windows');

function fixture(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'oak-package-test-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const source = path.join(root, 'source');
  fs.mkdirSync(source);
  for (const dir of ['lib', 'web', 'public', 'scripts', 'installers']) fs.mkdirSync(path.join(source, dir));
  fs.writeFileSync(path.join(source, 'server.js'), 'fixture');
  fs.writeFileSync(path.join(source, 'package.json'), '{}');
  fs.writeFileSync(path.join(source, 'private-notes.md'), 'must not ship');
  fs.writeFileSync(path.join(source, 'lib', '.env'), 'must not ship');
  const node = path.join(root, 'node.exe');
  const binary = Buffer.alloc(128);
  binary.write('MZ'); binary.writeUInt32LE(64, 60);
  binary.writeUInt32LE(0x4550, 64); binary.writeUInt16LE(0x8664, 68);
  fs.writeFileSync(node, binary);
  const license = path.join(root, 'LICENSE');
  fs.writeFileSync(license, 'test license');
  return { source, node, sha256: digest(node), license, output: path.join(root, 'package') };
}

test('portable package is allowlisted, licensed and has a top-level launcher', (t) => {
  const f = fixture(t);
  const out = packageWindows(f);
  assert.equal(digest(path.join(out, 'app/runtime/node.exe')), f.sha256);
  assert.equal(fs.readFileSync(path.join(out, 'app/runtime/LICENSE.txt'), 'utf8'), 'test license');
  assert.ok(fs.existsSync(path.join(out, 'START HERE - Install Dashboard.bat')));
  assert.equal(fs.existsSync(path.join(out, 'app/private-notes.md')), false);
  assert.equal(fs.existsSync(path.join(out, 'app/lib/.env')), false);
  assert.throws(() => packageWindows(f), /new output directory/);
});

test('wrong hash, unsupported binary, nested output and partial signing are refused', (t) => {
  const f = fixture(t);
  assert.throws(() => packageWindows({ ...f, sha256: 'a'.repeat(64) }), /SHA-256/);
  assert.throws(() => packageWindows({ ...f, output: path.join(f.source, 'scripts', 'output') }), /outside/);
  fs.writeFileSync(path.join(f.source, 'release.sig'), 'partial');
  assert.throws(() => packageWindows(f), /Incomplete signed/);
  fs.unlinkSync(path.join(f.source, 'release.sig'));
  fs.writeFileSync(f.node, 'not an executable');
  assert.throws(() => packageWindows({ ...f, sha256: digest(f.node) }), /Windows x64/);
  assert.equal(fs.existsSync(f.output), false);
});
