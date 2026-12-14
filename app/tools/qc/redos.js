const app = require('path').resolve(process.argv[2] || '.');
const { parseNote } = require(app + '/lib/notes');
const { renderMarkdown } = require(app + '/web/markdown');
const { findCopies } = require(app + '/lib/conflicts');
const N = 40000, r = (s, n = N) => s.repeat(n);
const cases = {
  'prop spaces+u2028': `---\na:${r(' ')} x\n---\n`,
  'prop dotted key': `---\n${r('a ')}\n---\n`,
  'quote run': `---\na: "${r('\\\\')}\n---\n`,
  'quote cont': `---\na: "x\n${r(' y\n', 4000)}---\n`,
  'inline list': `---\na: [${r('"a,', 8000)}]\n---\n`,
  'comment spaces': `---\na: x${r(' ')}y\n---\n`,
  'field spaces': `## Action Items\n- [ ] [a::${r(' ')}\n`,
  'field brackets': `## Action Items\n- [ ] [a:: ${r('[[x]]', 8000)}\n`,
  'field opens': `## Action Items\n- [ ] ${r('[a:: ', 8000)}\n`,
  'continuations': `## Action Items\n- [ ] a\n${r('  more\n')}`,
  'h2 spaces': `##${r(' ')} \n`,
};
for (const [name, text] of Object.entries(cases)) {
  const t = Date.now(); try { parseNote(text); } catch (e) { console.log('THROW', name, e.message); }
  console.log('parse', name, text.length, Date.now() - t, 'ms');
}
for (const [name, text] of Object.entries({ opens: r('['), stars: r('*a '), dstars: r('**'), ticks: r('`'), link: r('[a](http://', 8000), head: `#${r(' ')} `, item: `-${r(' ')} ` })) {
  const t = Date.now(); renderMarkdown(text); console.log('markdown', name, text.length, Date.now() - t, 'ms');
}
let t = Date.now(); findCopies(Array.from({ length: 5000 }, (_, i) => `2026-01-01 0900 - meeting - x${i}.md`)); console.log('findCopies 5000', Date.now() - t, 'ms');
