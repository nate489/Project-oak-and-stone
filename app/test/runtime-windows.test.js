'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { persistRuntime, recordRuntime, digest } = require('../scripts/runtime-windows');

function fixture(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'oak-runtime-test-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const source = path.join(dir, 'downloaded-node.exe');
  fs.writeFileSync(source, 'fake executable fixture, never run');
  return { source, root: path.join(dir, 'settings', 'runtime'), dir, hash: digest(source) };
}

test('runtime survives deleting the downloaded package and is reusable', (t) => {
  const { source, root, hash } = fixture(t);
  const exe = persistRuntime(source, root, hash);
  assert.equal(persistRuntime(source, root, hash), exe);
  recordRuntime(root, hash);
  fs.unlinkSync(source);
  assert.equal(digest(exe), hash);
  assert.equal(fs.readFileSync(path.join(root, 'current.txt'), 'utf8').trim(), hash);
});

test('wrong source checksum never creates runtime or pointer', (t) => {
  const { source, root } = fixture(t);
  assert.throws(() => persistRuntime(source, root, 'a'.repeat(64)), /checksum/);
  assert.equal(fs.existsSync(root), false);
});

test('corrupt saved runtime is refused rather than silently overwritten', (t) => {
  const { source, root, hash } = fixture(t);
  const exe = persistRuntime(source, root, hash);
  fs.writeFileSync(exe, 'corrupt');
  assert.throws(() => persistRuntime(source, root, hash), /damaged/);
  assert.equal(fs.readFileSync(exe, 'utf8'), 'corrupt');
});

test('new runtime is staged separately; old runtime remains usable', (t) => {
  const { source, root, hash } = fixture(t);
  const old = persistRuntime(source, root, hash);
  recordRuntime(root, hash);
  fs.writeFileSync(source, 'new fixture');
  const newer = digest(source);
  const next = persistRuntime(source, root, newer);
  assert.equal(fs.readFileSync(path.join(root, 'current.txt'), 'utf8').trim(), hash);
  recordRuntime(root, newer);
  assert.equal(digest(old), hash);
  assert.equal(digest(next), newer);
  assert.equal(fs.readFileSync(path.join(root, 'current.txt'), 'utf8').trim(), newer);
  assert.throws(() => recordRuntime(root, '../bad'), /Invalid/);
});
