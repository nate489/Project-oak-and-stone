'use strict';
// One rule for "is this a second copy of a note?", used by both reading and saving.
// "sure": the name is clearly a sync conflict, so its items are not counted twice.
// Otherwise any "name-SOMETHING.md" beside "name.md" (OneDrive appends the computer name, which
// can be anything) is shown normally but locked and listed to be checked.
const KNOWN = /^( \([^)]*conflict[^)]*\)|-(?:DESKTOP|LAPTOP)-[A-Za-z0-9]+(?:-\d+)?|-[\w']+(?:-| )(?:PC|MacBook[\w-]*|Mac)(?:-\d+)?)$/i;

/** names: the .md files of one folder. Returns Map(copyName -> {original, sure}). */
function findCopies(names, computerNames = []) {
  const stems = names.map((n) => n.slice(0, -3));
  const mine = computerNames.map((c) => c.replace(/\.local$/i, '').toLowerCase()).filter(Boolean);
  const copies = new Map();
  for (const stem of stems) {
    for (const original of stems) {
      if (stem.length <= original.length || !stem.startsWith(original)) continue;
      const suffix = stem.slice(original.length);
      const sure = KNOWN.test(suffix) || mine.includes(suffix.slice(1).toLowerCase());
      if (!sure && !/^-\S/.test(suffix)) continue;
      const found = copies.get(`${stem}.md`);
      if (!found || (sure && !found.sure)) copies.set(`${stem}.md`, { original: `${original}.md`, sure });
    }
  }
  return copies;
}

module.exports = { findCopies };
