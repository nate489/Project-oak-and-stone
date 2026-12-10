'use strict';
// Reads the YAML subset the Oak & Stone rulebook and Obsidian produce. Read-only: notes are
// never re-serialised, so anything this parser does not understand stays untouched on disk.

function stripComment(s) {
  const i = s.search(/(^|\s)#/);
  return i === -1 ? s : s.slice(0, i);
}

function unquote(raw) {
  const s = raw.trim();
  if (s[0] === '"') {
    const m = /^"((?:[^"\\]|\\.)*)"/s.exec(s);
    if (m) return m[1].replace(/\\(["\\nt])/g, (_, c) => (c === 'n' ? '\n' : c === 't' ? '\t' : c));
  }
  if (s[0] === "'") {
    const m = /^'((?:[^']|'')*)'/s.exec(s);
    if (m) return m[1].replace(/''/g, "'");
  }
  const plain = stripComment(s).trim();
  if (plain === 'true') return true;
  if (plain === 'false') return false;
  if (plain === 'null' || plain === '~') return '';
  return plain;
}

function inlineList(s) {
  const body = s.slice(1, s.lastIndexOf(']'));
  const out = [];
  const re = /\s*("(?:[^"\\]|\\.)*"|'(?:[^']|'')*'|[^,]*)\s*(,|$)/gy;
  let m;
  while ((m = re.exec(body))) {
    if (m[1] !== '') out.push(unquote(m[1]));
    if (m[2] === '') break;
  }
  return out;
}

function openQuote(s) {
  if (s[0] === '"') return !/^"(?:[^"\\]|\\.)*"/s.test(s);
  if (s[0] === "'") return !/^'(?:[^']|'')*'/s.test(s);
  return false;
}

/** @returns {{data: object, bodyStart: number, error: string|null}} bodyStart is a 0-based line index. */
function parseFrontmatter(text) {
  const lines = String(text).replace(/^\uFEFF/, '').split(/\r\n|\n|\r/);
  const data = Object.create(null);
  if ((lines[0] || '').trim() !== '---') return { data, bodyStart: 0, error: null };
  let end = -1;
  for (let i = 1; i < lines.length; i++) if (lines[i].trim() === '---') { end = i; break; }
  if (end === -1) return { data, bodyStart: 0, error: 'The properties block at the top is never closed.' };

  let error = null;
  for (let i = 1; i < end; i++) {
    const line = lines[i];
    if (!line.trim() || line.trim().startsWith('#')) continue;
    const m = /^([A-Za-z0-9_ .-]+?):(?:\s+(.*))?\s*$/.exec(line);
    if (!m) { error = `Could not read property line ${i + 1}.`; continue; }
    const key = m[1].trim();
    let value = (m[2] || '').trim();
    const indented = () => i + 1 < end && (/^\s+/.test(lines[i + 1]) || lines[i + 1].trim() === '');
    if (/^[|>][+-]?$/.test(value)) {
      const block = [];
      const style = value[0];
      while (indented()) block.push(lines[++i].trim());
      data[key] = block.join(style === '|' ? '\n' : ' ').trim();
    } else if (value === '') {
      const items = [];
      while (i + 1 < end && /^\s*-(\s|$)/.test(lines[i + 1])) items.push(unquote(lines[++i].replace(/^\s*-\s*/, '')));
      data[key] = items.length ? items : '';
    } else {
      while (openQuote(value) && indented()) value += ' ' + lines[++i].trim();
      if (openQuote(value)) error = `A quoted value is never closed (line ${i + 1}).`;
      data[key] = value[0] === '[' && value.includes(']') ? inlineList(value) : unquote(value);
    }
  }
  return { data, bodyStart: end + 1, error };
}

module.exports = { parseFrontmatter };
