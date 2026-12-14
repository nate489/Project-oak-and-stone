'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { hash, copyRuntime, build } = require('../tools/usb-deploy.cjs');
const app = path.join(__dirname, '..');
function temp(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'oak-usb-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
}

test('USB runtime is copied to local storage and verified after USB removal', t => {
  const dir = temp(t);
  const source = path.join(dir, 'node.exe');
  fs.writeFileSync(source, 'synthetic runtime');
  const expected = hash(source);
  const local = copyRuntime(source, expected, path.join(dir, 'local'));
  assert.equal(hash(local), expected);
  assert.equal(copyRuntime(source, expected, path.join(dir, 'local')), local);
  fs.unlinkSync(source);
  assert.equal(hash(local), expected);
});

test('USB runtime tampering is rejected; a damaged installed runtime is not silently replaced', t => {
  const dir = temp(t);
  const source = path.join(dir, 'node.exe');
  fs.writeFileSync(source, 'synthetic runtime');
  const expected = hash(source);
  const root = path.join(dir, 'local');
  assert.throws(() => copyRuntime(source, '0'.repeat(64), root), /checksum/);
  const dest = copyRuntime(source, expected, root);
  fs.writeFileSync(dest, 'damaged');
  assert.throws(() => copyRuntime(source, expected, root), /checksum/);
  assert.equal(fs.readFileSync(dest, 'utf8'), 'damaged');
});

test('USB build includes only release files and does not overwrite an existing package', t => {
  const dir = temp(t);
  const source = path.join(dir, 'node.exe');
  fs.writeFileSync(source, 'synthetic runtime');
  const out = path.join(dir, 'package');
  const args = {app, node: source, expected: hash(source), out};
  assert.equal(build(args), out);
  assert.equal(hash(path.join(out, 'node.exe')), args.expected);
  assert.ok(fs.existsSync(path.join(out, 'Install Oak and Stone.bat')));
  assert.ok(fs.existsSync(path.join(out, 'app', 'server.js')));
  for (const file of ['.git', 'dev-data', 'test', 'config.json', 'node_modules']) assert.ok(!fs.existsSync(path.join(out, 'app', file)));
  assert.throws(() => build(args), /new output directory/);
});
