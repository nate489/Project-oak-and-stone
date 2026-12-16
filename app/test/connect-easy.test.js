'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs'), os = require('os'), path = require('path');
const { connectVault } = require('../lib/connections');
const { diagnose } = require('../lib/setup-assistant');
const { makeSampleVault } = require('../sample/make-sample-vault');
const tmp = () => fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'oak-connect-')));
const make = (...parts) => { const v = path.join(...parts); fs.mkdirSync(v, { recursive: true }); makeSampleVault(v); return v; };
function connect(value) {
  const data = tmp(), file = path.join(data, 'config.json');
  fs.writeFileSync(file, JSON.stringify({ vaultPath: '' }));
  return connectVault({ requireKey: true, allowSaves: false, dataDir: data, file, vaultPath: '' }, value);
}

test('connect accepts a path pasted with quotes or spaces', () => {
  const vault = make(tmp(), 'Company Vault');
  for (const value of ['"' + vault + '"', '  ' + vault + '  ']) assert.strictEqual(connect(value), vault, value);
});

test('the folder check finds a Teams library and a vault behind many other folders', async () => {
  const home = tmp(), teams = make(home, 'Company', 'Documents - General', 'Vault');
  const busy = path.join(home, 'OneDrive');
  for (let i = 0; i < 100; i++) fs.mkdirSync(path.join(busy, 'folder ' + i), { recursive: true });
  const late = make(busy, 'zz Vault');
  const found = (await diagnose({ dataDir: path.join(home, 'data') }, { home, env: { OneDrive: busy } })).candidates.map((c) => c.path);
  assert.ok(found.includes(late), 'late folder');
  assert.ok(found.includes(teams), 'Teams library');
});
