'use strict';
// Loaded before every test process (see "test" in package.json). Each process gets its own
// temporary folder, removed when it exits, so repeated test runs do not fill the disk (OAK-041).
const fs = require('fs');
const os = require('os');
const path = require('path');

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'oak-test-'));
for (const name of ['TMPDIR', 'TMP', 'TEMP']) process.env[name] = dir;
process.on('exit', () => {
  try { fs.rmSync(dir, { recursive: true, force: true, maxRetries: 3 }); } catch { /* a file still open on Windows; left for the OS */ }
});
