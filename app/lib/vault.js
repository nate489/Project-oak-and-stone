'use strict';
// Reads the vault. Never writes. Unchanged files come from a cache keyed on size and times.
const fs = require('fs');
const fsp = fs.promises;
const path = require('path');
const crypto = require('crypto');
const { parseNote } = require('./notes');
const { isDate } = require('./dates');

const STAGES = { Active: 'active', 'Pre-Construction': 'pre-construction', Finished: 'finished' };
const MAX_NOTE_BYTES = 2 * 1024 * 1024;
// OneDrive appends the computer name to a clashing file; other tools say "conflicted copy".
const CONFLICT = /^(.*?)(?: \([^)]*conflict[^)]*\)|-(?:DESKTOP|LAPTOP)-[A-Za-z0-9]+(?:-\d+)?|-[\w']+(?:-| )(?:PC|MacBook[\w-]*|Mac)(?:-\d+)?)\.md$/i;

const str = (v) => (Array.isArray(v) ? v.join(', ') : v === undefined || v === null ? '' : String(v));

function createVault(root, { computerNames = [] } = {}) {
  const cache = new Map();

  function conflictOriginal(name, siblings) {
    const m = CONFLICT.exec(name);
    if (m && siblings.has(`${m[1]}.md`)) return `${m[1]}.md`;
    for (const c of computerNames) {
      const suffix = `-${c}.md`;
      if (c && name.endsWith(suffix) && siblings.has(name.slice(0, -suffix.length) + '.md')) return name.slice(0, -suffix.length) + '.md';
    }
    return null;
  }

  async function scan() {
    const snap = {
      available: false, scannedAt: new Date().toISOString(), version: '',
      jobs: [], logs: [], events: [], emails: [], conflicts: [], warnings: [],
    };
    const seen = new Set();
    const signature = [];
    const warn = (rel, message) => snap.warnings.push({ rel, message });

    async function list(rel) {
      try {
        const entries = await fsp.readdir(path.join(root, rel), { withFileTypes: true });
        const out = [];
        for (const e of entries.sort((a, b) => a.name.localeCompare(b.name))) {
          if (e.name.startsWith('.') || e.name.startsWith('~$')) continue;
          if (e.isSymbolicLink()) { warn(`${rel}/${e.name}`, 'Skipped a link: only real files inside the vault are read.'); continue; }
          out.push(e);
        }
        return out;
      } catch (err) {
        if (err.code !== 'ENOENT') warn(rel, `Folder could not be read (${err.code}).`);
        return [];
      }
    }

    async function note(rel) {
      const abs = path.join(root, rel);
      let st;
      try {
        st = await fsp.lstat(abs);
        if (!st.isFile()) return null;
        if (st.size > MAX_NOTE_BYTES) { warn(rel, 'Skipped: larger than 2 MB.'); return null; }
        const key = `${st.size}:${st.mtimeMs}:${st.ctimeMs}`;
        seen.add(rel);
        signature.push(`${rel}|${key}`);
        const hit = cache.get(rel);
        if (hit && hit.key === key) return hit.parsed;
        const bytes = await fsp.readFile(abs);
        const text = bytes.toString('utf8');
        const parsed = parseNote(text);
        if (text.includes('\uFFFD')) parsed.error = parsed.error || 'Some characters are not valid text.';
        if (!bytes.length) parsed.error = 'The file is empty. It may still be syncing.';
        cache.set(rel, { key, parsed });
        return parsed;
      } catch (err) {
        // Locked or mid-sync: keep showing the last good copy and say so.
        const hit = cache.get(rel);
        warn(rel, hit ? 'Temporarily unreadable; showing the last copy read.' : `Could not be read (${err.code || err.message}).`);
        if (hit) { seen.add(rel); return hit.parsed; }
        return null;
      }
    }

    async function markdownIn(rel) {
      const names = (await list(rel)).filter((e) => e.isFile() && /\.md$/i.test(e.name)).map((e) => e.name);
      const set = new Set(names);
      const originals = new Set();
      const copies = new Map();
      for (const n of names) {
        const o = conflictOriginal(n, set);
        if (o) { copies.set(n, o); originals.add(o); snap.conflicts.push({ rel: `${rel}/${n}`, original: `${rel}/${o}` }); }
      }
      return names.map((n) => ({ name: n, rel: `${rel}/${n}`, isCopy: copies.has(n), conflicted: copies.has(n) || originals.has(n) }));
    }

    try { snap.available = (await fsp.stat(path.join(root, 'Jobs'))).isDirectory(); } catch { /* reported below */ }
    if (!snap.available) {
      snap.version = 'unavailable';
      return snap;
    }

    const names = new Map();
    for (const [folder, stage] of Object.entries(STAGES)) {
      for (const entry of await list(`Jobs/${folder}`)) {
        if (!entry.isDirectory()) continue;
        const dir = `Jobs/${folder}/${entry.name}`;
        const name = entry.name.replace(/\.md$/i, '');
        signature.push(dir);
        const job = { name, stage, dir, facts: {}, sections: [], sheet: '' };
        const lower = name.toLowerCase();
        if (names.has(lower)) warn(dir, `"${name}" is in more than one stage folder. Check which one is right.`);
        names.set(lower, true);

        const top = await markdownIn(dir);
        const sheet = top.find((f) => f.name.toLowerCase() === `${lower}.md`) || top.find((f) => !f.isCopy);
        if (sheet) {
          const p = await note(sheet.rel);
          if (p) {
            Object.assign(job, { sheet: sheet.rel, facts: p.data, sections: p.sections });
            if (p.error) warn(sheet.rel, p.error);
          }
        } else warn(dir, 'No job sheet yet.');
        snap.jobs.push(job);

        for (const f of await markdownIn(`${dir}/Logs`)) {
          const p = await note(f.rel);
          if (!p) continue;
          if (p.error) warn(f.rel, p.error);
          const named = /^(\d{4}-\d{2}-\d{2}) (\d{2})(\d{2})? - ([^-]+?) - (.*)\.md$/.exec(f.name);
          const date = isDate(str(p.data.date)) ? str(p.data.date) : named ? named[1] : '';
          const type = (str(p.data.log_type) || (named ? named[4] : 'thoughts')).toLowerCase();
          snap.logs.push({
            rel: f.rel, job: name, stage, date, type,
            time: named && named[3] ? `${named[2]}:${named[3]}` : '',
            title: ((!p.error && p.title) || (named ? named[5] : f.name)).replace(/^(meeting|call|thoughts|document)\s*[–-]\s*/i, ''),
            author: str(p.data.author), people: Array.isArray(p.data.people) ? p.data.people.map(str) : str(p.data.people) ? [str(p.data.people)] : [],
            summary: str(p.data.summary), body: p.body, sections: p.sections, items: p.items,
            conflicted: f.conflicted, isCopy: f.isCopy,
          });
        }

        for (const f of await markdownIn(`${dir}/Outreach`)) {
          const p = await note(f.rel);
          if (!p) continue;
          if (p.error) warn(f.rel, p.error);
          const status = str(p.data.status).toLowerCase();
          if (!['pending', 'approved', 'sent', 'denied'].includes(status)) warn(f.rel, 'Email note has no recognised status.');
          const draft = p.sections.find((s) => s.title.toLowerCase() === 'draft');
          if (!draft) warn(f.rel, 'Email note has no "## Draft" section.');
          snap.emails.push({
            rel: f.rel, job: name, stage, status,
            toName: str(p.data.to_name), toEmail: str(p.data.to_email), subject: str(p.data.subject),
            created: str(p.data.created), author: str(p.data.author),
            // The draft runs to the end of the note, so headings inside an email are kept.
            draft: draft ? p.body.slice(p.body.search(/^##\s+draft\s*$/im)).replace(/^.*\n?/, '').trim() : '',
            conflicted: f.conflicted, isCopy: f.isCopy,
          });
        }
      }
    }

    for (const f of await markdownIn('Calendar')) {
      const p = await note(f.rel);
      if (!p) continue;
      const date = str(p.data.date);
      if (p.error) warn(f.rel, p.error);
      if (!isDate(date)) { warn(f.rel, 'Calendar note has no valid date, so it is not on the calendar.'); continue; }
      if (f.isCopy) continue;
      snap.events.push({
        rel: f.rel, date, title: str(p.data.title) || f.name.replace(/\.md$/i, ''),
        job: str(p.data.job), author: str(p.data.author), allDay: p.data.allDay === true,
        start: str(p.data.startTime), end: str(p.data.endTime), details: p.body.trim(), conflicted: f.conflicted,
      });
    }

    for (const key of cache.keys()) if (!seen.has(key)) cache.delete(key);
    snap.version = crypto.createHash('sha256').update(signature.sort().join('\n') + JSON.stringify(snap.warnings)).digest('hex').slice(0, 16);
    return snap;
  }

  return { root, scan };
}

module.exports = { createVault, STAGES };
