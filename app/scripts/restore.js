'use strict';
// Put back the copy of a note taken before a save. Asks which one.
const readline = require('readline');
const { loadConfig } = require('../lib/config');
const { createWriter } = require('../lib/writeback');

const cfg = loadConfig(process.env.OAKSTONE_CONFIG);
// Without a vault folder there is nowhere safe to put a copy back.
const writer = cfg.vaultPath ? createWriter({ root: cfg.vaultPath, dataDir: cfg.dataDir, computerNames: cfg.computerNames }) : null;
const list = writer ? writer.listBackups().slice(0, 20) : [];

if (!writer) {
  console.log(`Nothing was changed. The settings file has a problem:\n  ${cfg.problems.join('\n  ')}\nRun Install, then try again.`);
} else if (!list.length) {
  console.log('There are no backups yet.');
} else {
  // The id starts with the UTC time the copy was taken.
  const when = (id) => new Date(id.slice(0, 24).replace(/T(\d\d)-(\d\d)-(\d\d)-/, 'T$1:$2:$3.')).toLocaleString('en-US', { timeZone: cfg.timeZone });
  list.forEach((b, i) => console.log(`${i + 1}. ${when(b.id)}  ${b.rel}`));
  const ask = readline.createInterface({ input: process.stdin, output: process.stdout });
  ask.question('\nType a number to put that copy back, or press Return to cancel: ', (answer) => {
    ask.close();
    const pick = list[Number(answer) - 1];
    if (!pick) return console.log('Nothing changed.');
    try { console.log(`Restored ${writer.restore(pick.id)}`); } catch (err) { console.log(`Not completed: ${err.message}`); }
  });
}
