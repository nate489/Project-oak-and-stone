'use strict';
const { parseFrontmatter } = require('./frontmatter');

const CHECKBOX = /^(\s*(?:[-*+]|\d{1,9}[.)]) \[)([ xX])(\] )(.*)$/;
// A box with some other mark ("[/]", "[-]"): not ours to interpret, but it must not vanish unnoticed.
const OTHER_MARK = /^\s*(?:[-*+]|\d{1,9}[.)]) \[[^ xX\]]\](\s|$)/;
// No part of this may overlap another or run past the next "[", or one bad line stalls the page.
const FIELD = /\[([A-Za-z_][\w-]*)::((?:[^\[\]]|\[\[[^\[\]]*\]\]|\[[^\[\]]*\])*)\]/g;

/** The plain `status:` lines in a properties block. Exactly one is needed for the dashboard to change it. */
const statusLines = (block) => [...block.matchAll(/^(status:[ \t]*)(["']?)([A-Za-z]+)\2([ \t]*(?:#[^\r\n]*)?)$/gm)];
const BLOCK = /^\uFEFF?---(\r\n|\n|\r)([\s\S]*?)(\r\n|\n|\r)---[ \t]*(?=\r|\n|$)/;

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
  let fence = null; // the opening run of ``` or ~~~ while inside a code block
  let current = null;
  let unread = 0;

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
    // A block closes only on the same mark, at least as long, with nothing after it.
    const mark = /^\s*(`{3,}|~{3,})(.*)$/.exec(line);
    if (mark && (fence ? mark[1][0] === fence[0] && mark[1].length >= fence.length && !mark[2].trim() : !(mark[1][0] === '`' && mark[2].includes('`')))) {
      finish(); fence = fence ? null : mark[1]; if (section) section.lines.push(line); continue;
    }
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
    } else if (current && /^\s+\S/.test(line) && !/^\s*(?:[-*+]|\d{1,9}[.)]) /.test(line)) {
      current.parts.push(line.trim());
    } else {
      if (OTHER_MARK.test(line)) unread++;
      finish();
    }
  }
  finish();
  const seen = new Map();
  for (const item of items) seen.set(item.raw, (seen.get(item.raw) || 0) + 1);
  for (const item of items) item.twin = seen.get(item.raw) > 1;
  const block = BLOCK.exec(String(text));
  const statusEditable = !!block && statusLines(block[0]).length === 1;
  return { statusEditable, data, unread, error: error || (fence ? 'A code block is never closed, so items after it are not shown.' : null), title, sections, items, body: lines.slice(bodyStart).join('\n') };
}

module.exports = { parseNote, CHECKBOX, statusLines };
