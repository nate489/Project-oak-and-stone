'use strict';
// A deliberately small renderer. Input is escaped first; only the markup below is ever produced.
const { raw, escape } = require('./html');

const emphasis = (text) => text
  .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
  .replace(/(^|\s)\*([^*\s][^*]*)\*/g, '$1<em>$2</em>');

// Code and links are cut out first, so emphasis marks inside them are never rewritten.
function inline(escaped) {
  return escaped
    .split(/(`[^`]*`|\[[^\[\]]+\]\(https?:\/\/[^\s)\[]+\))/)
    .map((chunk, i) => {
      if (!(i % 2)) return emphasis(chunk);
      if (chunk[0] === '`') return `<code>${chunk.slice(1, -1)}</code>`;
      const [, label, address] = /^\[([^\[\]]+)\]\((.*)\)$/.exec(chunk);
      return `<a href="${address}" target="_blank" rel="noopener noreferrer">${emphasis(label)}</a>`;
    })
    .join('');
}

function renderMarkdown(text) {
  const out = [];
  let list = false;
  let fence = null;
  const closeList = () => { if (list) { out.push('</ul>'); list = false; } };
  for (const line of String(text || '').split(/\r\n|\n|\r/)) {
    if (/^\s*(```|~~~)/.test(line)) {
      if (fence) { out.push(`<pre>${fence.join('\n')}</pre>`); fence = null; } else { closeList(); fence = []; }
      continue;
    }
    if (fence) { fence.push(escape(line)); continue; }
    const heading = /^(#{1,6})\s+(.*)$/.exec(line);
    const item = /^\s*(?:[-*+]|\d+\.)\s+(.*)$/.exec(line);
    if (heading) { closeList(); const n = Math.min(heading[1].length + 1, 5); out.push(`<h${n}>${inline(escape(heading[2]))}</h${n}>`); }
    else if (item) {
      if (!list) { out.push('<ul>'); list = true; }
      out.push(`<li>${inline(escape(item[1].replace(/^\[ \]\s*/, '☐ ').replace(/^\[[xX]\]\s*/, '☑ ')))}</li>`);
    } else if (!line.trim()) closeList();
    else { closeList(); out.push(`<p>${inline(escape(line))}</p>`); }
  }
  if (fence) out.push(`<pre>${fence.join('\n')}</pre>`);
  closeList();
  return raw(out.join('\n'));
}

module.exports = { renderMarkdown };
