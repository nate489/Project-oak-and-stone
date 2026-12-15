'use strict';
// Put back the copy of a note taken before a save. Asks which one.
const readline = require('readline');
const { loadConfig } = require('../lib/config');
const { createWriter } = require('../lib/writeback');

const cfg = loadConfig(process.env.OAKSTONE_CONFIG);
// Without a vault folder there is nowhere safe to put a copy back.
const writer = cfg.vaultPath && !cfg.demoMode ? createWriter({ root: cfg.vaultPath, dataDir: cfg.backupDataDir, computerNames: cfg.computerNames }) : null;
const list = writer ? writer.listBackups() : [];

if (cfg.demoMode) {
  console.log('Restore is unavailable in read-only demo mode. Nothing was changed.');
} else if (!writer) {
  console.log(`Nothing was changed. The settings file has a problem:\n  ${cfg.problems.join('\n  ')}\nRun Install, then try again.`);
} else if (!list.length) {
  console.log('There are no backups yet.');
} else {
  choose().catch((err) => console.log(`Not completed: ${err.message}`));
}

/** First which note, then which copy of it, so a note that rarely changes is never pushed off the list. */
async function choose() {
  const ask = readline.createInterface({ input: process.stdin, terminal: false });
  const lines = ask[Symbol.asyncIterator]();
  const pick = async (items, label, question) => {
    items.forEach((item, i) => console.log(`${i + 1}. ${label(item)}`));
    process.stdout.write(`\n${question}, or press Return to cancel: `);
    return items[Number((await lines.next()).value) - 1];
  };
  try {
    const when = (id) => new Date(id.slice(0, 24).replace(/T(\d\d)-(\d\d)-(\d\d)-/, 'T$1:$2:$3.')).toLocaleString('en-US', { timeZone: cfg.timeZone });
    const notes = [...new Set(list.map((b) => b.rel))];
    const rel = notes.length === 1 ? notes[0] : await pick(notes, (n) => n, 'Type the number of the note');
    if (!rel) return console.log('Nothing changed.');
    console.log(`\nCopies of ${rel}, newest first:`);
    const copy = await pick(list.filter((b) => b.rel === rel), (b) => when(b.id), 'Type a number to put that copy back');
    if (!copy) return console.log('Nothing changed.');
    console.log(`Restored ${writer.restore(copy.id)}`);
  } finally {
    ask.close();
  }
}
