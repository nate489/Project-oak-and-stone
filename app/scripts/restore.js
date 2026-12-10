'use strict';
// Put back the copy of a note taken before a save.
//   List:        node scripts/restore.js
//   Restore one: node scripts/restore.js <id>
const { loadConfig } = require('../lib/config');
const { createWriter } = require('../lib/writeback');

const cfg = loadConfig(process.env.OAKSTONE_CONFIG);
const writer = createWriter({ root: cfg.vaultPath, dataDir: cfg.dataDir });
const id = process.argv[2];
(async () => {
  if (id) console.log(`Restored ${await writer.restore(id)}`);
  else for (const b of (await writer.listBackups()).slice(0, 40)) console.log(`${b.id}  ${b.rel}`);
})().catch((err) => { console.error(`Not completed: ${err.message}`); process.exitCode = 1; });
