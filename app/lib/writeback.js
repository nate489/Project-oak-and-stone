'use strict';
// The only code that changes vault files. Two operations: a task's checkbox and an email's status.
// Every save: check the path, read, verify what the person saw is still there, back up, write a
// temporary file, confirm nothing changed meanwhile, rename over the note, read it back.
const fs = require('fs');
const fsp = fs.promises;
const path = require('path');
const crypto = require('crypto');
const { CHECKBOX } = require('./notes');
const { findCopies } = require('./conflicts');

const TASK_PATH = /^Jobs\/(Active|Pre-Construction)\/[^/]+\/Logs\/[^/]+\.md$/;
const EMAIL_PATH = /^Jobs\/(Active|Pre-Construction)\/[^/]+\/Outreach\/[^/]+\.md$/;
const EMAIL_MOVES = { pending: ['sent', 'denied'], approved: ['sent', 'denied'], denied: ['pending'] };
const KEEP_BACKUPS = 500;
const WATCH_DAYS = 3;
const OUR_TEMP = /^\.oak-[0-9a-f]{12}\.tmp$/;

const MESSAGES = {
  saved: 'Saved on this computer. OneDrive will sync it.',
  already: 'Already saved.',
  stale: 'Not saved: this note changed. The page has been refreshed; check it and try again.',
  conflict: 'Not saved: there is a conflicting copy of this note. Open the vault and keep the correct one first.',
  busy: 'Not saved: this note was just changed or is in use. Try again in a moment.',
  readonly: 'This dashboard is view only. Saving has not been turned on.',
  denied: 'Not saved: that change is not allowed.',
  missing: 'Not saved: the note has been moved or removed.',
  error: 'Not saved: the file could not be written safely. Nothing was changed.',
};
const result = (status, extra) => ({ ok: status === 'saved' || status === 'already', status, message: MESSAGES[status], ...extra });
const inside = (parent, child) => { const r = path.relative(parent, child); return r === '' || (!r.startsWith('..') && !path.isAbsolute(r)); };

function createWriter({ root, dataDir, allowSaves = false, quietMs = 15000, computer = '', computerNames = [], rename = fsp.rename, beforeReplace = null }) {
  const resolved = (p) => { try { return fs.realpathSync(p); } catch { return path.resolve(p); } };
  if (inside(resolved(root), resolved(dataDir)) || inside(path.resolve(root), path.resolve(dataDir))) {
    throw new Error('The data folder (backups and logs) must be outside the vault.');
  }
  const backupDir = path.join(dataDir, 'backups');
  const logFile = path.join(dataDir, 'changes.log');
  const stateFile = path.join(dataDir, 'recent-saves.json');
  const ours = new Map(); // rel -> "mtime:size" of our own last write
  let queue = Promise.resolve();
  const serial = (fn) => { const next = queue.then(fn, fn); queue = next.catch(() => {}); return next; };

  /** The real absolute path, or null if it is not an allowed file reached without any link or junction. */
  async function locate(rel, pattern) {
    if (typeof rel !== 'string' || /[\0\\]/.test(rel) || !pattern.test(rel)) return { status: 'denied' };
    if (rel.split('/').some((p) => p === '.' || p === '..' || p === '')) return { status: 'denied' };
    try {
      const realRoot = await fsp.realpath(root);
      const abs = path.join(realRoot, rel);
      const st = await fsp.lstat(abs);
      if (!st.isFile() || st.nlink > 1) return { status: 'denied' };
      const real = await fsp.realpath(abs);
      if (real.normalize() !== abs.normalize()) return { status: 'denied' };
      return { abs, st };
    } catch (err) {
      return { status: err.code === 'ENOENT' ? 'missing' : 'error' };
    }
  }

  async function hasConflictCopy(abs) {
    const name = path.basename(abs);
    const copies = findCopies((await fsp.readdir(path.dirname(abs))).filter((n) => n.endsWith('.md')), computerNames);
    return copies.has(name) || [...copies.values()].some((c) => c.original === name);
  }

  /** A power cut during a save can leave our temporary file behind, where OneDrive would sync it. */
  async function clearLeftovers(dir) {
    for (const name of (await fsp.readdir(dir)).filter((n) => OUR_TEMP.test(n))) {
      const file = path.join(dir, name);
      const st = await fsp.lstat(file).catch(() => null);
      if (st && st.isFile() && Date.now() - st.mtimeMs > 600000) await fsp.rm(file, { force: true }).catch(() => {});
    }
  }

  function backup(rel, bytes) {
    fs.mkdirSync(backupDir, { recursive: true });
    const id = `${new Date().toISOString().replace(/[:.]/g, '-')}_${crypto.randomBytes(3).toString('hex')}`;
    fs.writeFileSync(path.join(backupDir, `${id}.md`), bytes, { flag: 'wx' });
    fs.appendFileSync(path.join(dataDir, 'backup-index.jsonl'), JSON.stringify({ id, rel }) + '\n');
    const files = fs.readdirSync(backupDir).sort();
    for (const old of files.slice(0, Math.max(0, files.length - KEEP_BACKUPS))) fs.rmSync(path.join(backupDir, old), { force: true });
  }

  function readState() {
    try {
      const list = JSON.parse(fs.readFileSync(stateFile, 'utf8'));
      return Array.isArray(list) ? list.filter((e) => e && typeof e.rel === 'string') : [];
    } catch { return []; }
  }
  function remember(entry) {
    const cutoff = Date.now() - WATCH_DAYS * 86400000;
    const list = readState().filter((e) => e.at > cutoff && !(e.rel === entry.rel && e.key === entry.key));
    list.push(entry);
    fs.writeFileSync(stateFile, JSON.stringify(list.slice(-200)));
  }

  /** Shared save pipeline. `edit(text)` returns {text} or {status} without writing. */
  async function apply(rel, pattern, edit, action) {
    if (!allowSaves) return result('readonly');
    const where = await locate(rel, pattern);
    if (where.status) return result(where.status);
    const { abs, st } = where;
    let temp = null;
    try {
      if (await hasConflictCopy(abs)) return result('conflict');
      const original = await fsp.readFile(abs);
      const text = original.toString('utf8');
      if (!Buffer.from(text, 'utf8').equals(original)) return result('denied'); // not clean UTF-8: do not rewrite it
      const change = edit(text);
      if (change.status) return result(change.status, change.extra);
      const mine = ours.get(rel) === `${st.mtimeMs}:${st.size}`;
      if (quietMs > 0 && !mine && Date.now() - st.mtimeMs < quietMs) return result('busy');

      backup(rel, original);
      await clearLeftovers(path.dirname(abs));
      temp = path.join(path.dirname(abs), `.oak-${crypto.randomBytes(6).toString('hex')}.tmp`);
      const handle = await fsp.open(temp, 'wx', st.mode & 0o777);
      try { await handle.writeFile(change.text, 'utf8'); await handle.sync(); } finally { await handle.close(); }
      if (beforeReplace) await beforeReplace();
      if (!(await fsp.readFile(abs)).equals(original)) return result('stale');
      for (let attempt = 0; ; attempt++) {
        try { await rename(temp, abs); break; } catch (err) {
          // Windows refuses while OneDrive or Obsidian holds the file open.
          if (!['EPERM', 'EACCES', 'EBUSY'].includes(err.code)) throw err;
          if (attempt >= 4) return result('busy');
          await new Promise((r) => setTimeout(r, 100 * 2 ** attempt));
          if (!(await fsp.readFile(abs)).equals(original)) return result('stale');
        }
      }
      temp = null;
      const after = await fsp.stat(abs);
      ours.set(rel, `${after.mtimeMs}:${after.size}`);
      if ((await fsp.readFile(abs, 'utf8')) !== change.text) return result('error');
      try {
        fs.appendFileSync(logFile, JSON.stringify({ at: new Date().toISOString(), computer, action, rel, ...change.log }) + '\n');
        remember({ at: Date.now(), rel, key: change.key, before: change.before, after: change.after });
      } catch { /* the note is saved and backed up; a logging problem must not claim otherwise */ }
      return result('saved', change.extra);
    } catch (err) {
      return result(err.code === 'ENOENT' ? 'missing' : 'error');
    } finally {
      if (temp) await fsp.rm(temp, { force: true }).catch(() => {});
    }
  }

  /** `raw` is the line the person was looking at; `done` is the state they want (never a blind toggle). */
  function setTask({ rel, line, raw, done }) {
    return serial(() => {
      if (typeof raw !== 'string' || /[\r\n]/.test(raw) || !CHECKBOX.test(raw) || typeof done !== 'boolean' || !Number.isInteger(line)) {
        return result(typeof rel === 'string' && TASK_PATH.test(rel) ? 'stale' : 'denied');
      }
      const wanted = raw.replace(CHECKBOX, `$1${done ? 'x' : ' '}$3$4`);
      return apply(rel, TASK_PATH, (text) => {
        const parts = text.split(/(\r\n|\n|\r)/); // even indexes are lines, odd are their endings
        const clean = (i) => (i === 0 ? parts[i].replace(/^﻿/, '') : parts[i]);
        const matches = (value) => parts.map((_, i) => i).filter((i) => i % 2 === 0 && clean(i) === value);
        const at = (line - 1) * 2;
        let index = clean(at) !== undefined && parts[at] !== undefined && clean(at) === raw ? at : null;
        if (index === null) { const found = matches(raw); if (found.length === 1) index = found[0]; }
        if (index === null) {
          const already = parts[at] !== undefined && clean(at) === wanted;
          return { status: already || (matches(wanted).length === 1 && matches(raw).length === 0) ? 'already' : 'stale', extra: { raw: wanted } };
        }
        if (raw === wanted) return { status: 'already', extra: { raw } };
        parts[index] = (parts[index].startsWith('﻿') ? '﻿' : '') + wanted;
        return { text: parts.join(''), extra: { raw: wanted }, log: { line: index / 2 + 1, done }, key: `task:${raw.replace(CHECKBOX, '$4')}`, before: raw, after: wanted };
      }, 'task');
    });
  }

  function setEmail({ rel, from, to }) {
    return serial(() => {
      if (typeof from !== 'string' || !Object.hasOwn(EMAIL_MOVES, from) || !EMAIL_MOVES[from].includes(to)) return result('denied');
      return apply(rel, EMAIL_PATH, (text) => {
        const block = /^﻿?---(\r\n|\n|\r)([\s\S]*?)(\r\n|\n|\r)---[ \t]*(?=\r|\n|$)/.exec(text);
        if (!block) return { status: 'denied' };
        const lines = [...block[0].matchAll(/^(status:[ \t]*)(["']?)([A-Za-z]+)\2([ \t]*(?:#[^\r\n]*)?)$/gm)];
        if (lines.length !== 1) return { status: 'denied' };
        const [whole, key, quote, value, rest] = lines[0];
        if (value.toLowerCase() === to) return { status: 'already' };
        if (value.toLowerCase() !== from) return { status: 'stale' };
        const next = `${key}${quote}${to}${quote}${rest}`;
        const start = lines[0].index;
        return { text: text.slice(0, start) + next + text.slice(start + whole.length), log: { from, to }, key: 'email', before: whole, after: next };
      }, 'email');
    });
  }

  /** Saves of ours that are no longer in the file while the earlier text is back: another copy replaced them. */
  async function reverted() {
    const lost = [];
    for (const e of readState()) {
      try {
        const lines = (await fsp.readFile(path.join(root, e.rel), 'utf8')).replace(/^﻿/, '').split(/\r\n|\n|\r/);
        if (!lines.includes(e.after) && lines.includes(e.before)) lost.push({ rel: e.rel, at: e.at });
      } catch { /* moved or removed: the vault scan covers that */ }
    }
    return lost;
  }

  /** The person has looked at the replaced changes: stop mentioning them. */
  function dismissReverted() {
    return serial(async () => {
      const seen = new Set((await reverted()).map((r) => `${r.at} ${r.rel}`));
      fs.writeFileSync(stateFile, JSON.stringify(readState().filter((e) => !seen.has(`${e.at} ${e.rel}`))));
    });
  }

  function listBackups() {
    let index = [];
    let lines = [];
    try { lines = fs.readFileSync(path.join(dataDir, 'backup-index.jsonl'), 'utf8').split('\n'); } catch { /* none yet */ }
    for (const l of lines) { try { index.push(JSON.parse(l)); } catch { /* a line cut short by a crash */ } }
    return index.filter((b) => fs.existsSync(path.join(backupDir, `${b.id}.md`))).reverse();
  }

  /** Put an earlier copy back. The current file is backed up first, so a restore can be undone. */
  function restore(id) {
    const entry = listBackups().find((b) => b.id === id);
    if (!entry || !(TASK_PATH.test(entry.rel) || EMAIL_PATH.test(entry.rel)) || entry.rel.split('/').includes('..')) throw new Error('No such backup.');
    const abs = path.join(fs.realpathSync(root), entry.rel);
    if (fs.realpathSync(path.dirname(abs)).normalize() !== path.dirname(abs).normalize()) throw new Error('The target is not a normal folder.');
    if (fs.existsSync(abs)) {
      if (!fs.lstatSync(abs).isFile()) throw new Error('The target is not a normal file.');
      backup(entry.rel, fs.readFileSync(abs));
    }
    const temp = path.join(path.dirname(abs), `.oak-${crypto.randomBytes(6).toString('hex')}.tmp`);
    try {
      fs.copyFileSync(path.join(backupDir, `${id}.md`), temp);
      fs.renameSync(temp, abs);
    } finally {
      fs.rmSync(temp, { force: true });
    }
    return entry.rel;
  }

  return { setTask, setEmail, reverted, dismissReverted, listBackups, restore, allowSaves };
}

module.exports = { createWriter };
