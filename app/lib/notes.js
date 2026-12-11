'use strict';
const { parseFrontmatter } = require('./frontmatter');

const CHECKBOX = /^(\s*[-*+] \[)([ xX])(\] )(.*)$/;
// No part of this may overlap another or run past the next "[", or one bad line stalls the page.
const FIELD = /\[([A-Za-z_][\w-]*)::((?:[^\[\]]|\[\[[^\[\]]*\]\]|\[[^\[\]]*\])*)\]/g;

/**
 * One note: properties, title, "## " sections and the checkboxes under "## Action Items".
 * Item line numbers are 1-based and `raw` is the exact first line, which saves verify against.
 * If the properties block is broken the whole file is treated as body, so nothing disappears.
 */
function parseNote(text) {
  const lines = String(text).replace(/^\uFEFF/, '').split(/\r\n|\n|\r/);
  const { data, bodyStart, error } = parseFrontmatter(text);
  const sections = [];
  const items = [];
  let title = '';
  let section = null;
  let fence = false;
  let current = null;

  const finish = () => {
    if (!current) return;
    const joined = current.parts.join(' ');
    const fields = Object.create(null);
    for (const m of joined.matchAll(FIELD)) fields[m[1].toLowerCase()] = m[2].trim().replace(/^\[\[(?:[^\]|]*\|)?([^\]]*)\]\]$/, '$1');
    current.item.fields = fields;
    current.item.text = joined.replace(FIELD, '').replace(/\s+/g, ' ').trim();
    items.push(current.item);
    current = null;
  };

  for (let i = bodyStart; i < lines.length; i++) {
    const line = lines[i];
    if (/^\s*(```|~~~)/.test(line)) { finish(); fence = !fence; if (section) section.lines.push(line); continue; }
    if (!fence) {
      const h2 = /^##\s+(.*)$/.exec(line);
      if (h2) { finish(); section = { title: h2[1].trim(), lines: [] }; sections.push(section); continue; }
      const h1 = /^#\s+(.*)$/.exec(line);
      if (h1 && !title) { title = h1[1].trim(); continue; }
    }
    if (section) section.lines.push(line);
    if (fence || !section || !/^action items\b/i.test(section.title)) continue;
    const box = CHECKBOX.exec(line);
    if (box) {
      finish();
      current = { item: { line: i + 1, raw: line, done: box[2] !== ' ' }, parts: [box[4]] };
    } else if (current && /^\s+\S/.test(line) && !/^\s*[-*+] /.test(line)) {
      current.parts.push(line.trim());
    } else {
      finish();
    }
  }
  finish();
  return { data, error: error || (fence ? 'A code block is never closed, so items after it are not shown.' : null), title, sections, items, body: lines.slice(bodyStart).join('\n') };
}

module.exports = { parseNote, CHECKBOX };
