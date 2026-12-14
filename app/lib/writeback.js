'use strict';
// The only code that changes vault files. Two operations: a task's checkbox and an email's status.
// Every save: check the path, read, verify what the person saw is still there, back up, write a
// temporary file, confirm nothing changed meanwhile, rename over the note, read it back.
const fs = require('fs');
const fsp = fs.promises;
const path = require('path');
const crypto = require('crypto');
const { CHECKBOX, parseNote, statusLines } = require('./notes');
const { findCopies } = require('./conflicts');

const TASK_PATH = /^Jobs\/(Active|Pre-Construction)\/[^/]+\/Logs\/[^/]+\.[mM][dD]$/;
const EMAIL_PATH = /^Jobs\/(Active|Pre-Construction)\/[^/]+\/Outreach\/[^/]+\.[mM][dD]$/;
const BACKUP_ID = /^\d{4}-\d\d-\d\dT\d\d-\d\d-\d\d-\d{3}Z_[0-9a-z]{6}$/;
const EMAIL_MOVES = { pending: ['sent', 'denied'], approved: ['sent', 'denied'], denied: ['pending'] };
const KEEP_BACKUPS = 500;
const WATCH_DAYS = 3;
const LOG_LIMIT = 1024 * 1024;
const LOCK_STALE_MS = 60000;
const IN_USE = 'Not restored: a change is being saved right now. Try again in a moment.';
const TWINS = 'Not saved: this note has identical to-dos, so it is not clear which one you meant. Change the wording of one in Obsidian.';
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
  uncertain: 'The note may have been changed, but it could not be checked. Open the note and check it. The earlier copy is in the backups.',
};
const result = (status, extra) => ({ ok: status === 'saved' || status === 'already', status, message: MESSAGES[status], ...extra });
const inside = (parent, child) => { const r = path.relative(parent, child); return r === '' || (!r.startsWith('..') && !path.isAbsolute(r)); };

function createWriter({ root, dataDir, allowSaves = false, quietMs = 15000, computer = '', computerNames = [], rename = fsp.rename, beforeReplace = null, beforeRestore = null }) {
  const resolved = (p) => { try { return fs.realpathSync(p); } catch { return path.resolve(p); } };
  if (inside(resolved(root), resolved(dataDir)) || inside(path.resolve(root), path.resolve(dataDir))) {
    throw new Error('The data folder (backups and logs) must be outside the vault.');
  }
  const backupDir = path.join(dataDir, 'backups');
  const logFile = path.join(dataDir, 'changes.log');
  const stateFile = path.join(dataDir, 'recent-saves.json');
  const ours = new Map(); // rel -> "mtime:size" of our own last write
  const ahead = new Map(); // rel -> a file time from the future, and when this computer first saw it
  const lockFile = path.join(dataDir, 'save.lock');
  let queue = Promise.resolve();
  const serial = (fn) => { const next = queue.then(fn, fn); queue = next.catch(() => {}); return next; };

  /**
   * One change at a time on this computer, across the dashboard and the Restore tool.
   * Returns the release function, or null if someone else holds it. It cannot cover other computers.
   */
  function hold() {
    fs.mkdirSync(dataDir, { recursive: true });
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        fs.writeFileSync(lockFile, String(process.pid), { flag: 'wx' });
        return () => fs.rmSync(lockFile, { force: true });
      } catch (err) {
        if (err.code !== 'EEXIST') throw err;
        let dead = false;
        try {
          const pid = Number(fs.readFileSync(lockFile, 'utf8'));
          if (Number.isInteger(pid) && pid > 0) process.kill(pid, 0);
          dead = Date.now() - fs.statSync(lockFile).mtimeMs > LOCK_STALE_MS;
        } catch (e) { dead = e.code === 'ESRCH' || e.code === 'ENOENT'; }
        if (!dead) return null;
        fs.rmSync(lockFile, { force: true });
      }
    }
    return null;
  }

  /** True while a file may still be being written, so it is left alone. */
  function unsettled(rel, mtimeMs) {
    if (quietMs <= 0) return false;
    const age = Date.now() - mtimeMs;
    if (age > -quietMs) return age < quietMs;
    // Stamped well into the future by a computer with a wrong clock: time it from when it was first seen.
    const seen = ahead.get(rel);
    if (seen && seen.mtimeMs === mtimeMs) return Date.now() - seen.at < quietMs;
    ahead.set(rel, { mtimeMs, at: Date.now() });
    return true;
  }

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
    const copies = findCopies((await fsp.readdir(path.dirname(abs))).filter((n) => /\.md$/i.test(n)), computerNames);
    return copies.has(name) || [...copies.values()].some((c) => c.original === name);
  }

  /** A power cut during a save can leave our temporary file behind, where OneDrive would sync it. */
  async function clearLeftovers(dir, olderThan = 600000) {
    for (const name of (await fsp.readdir(dir)).filter((n) => OUR_TEMP.test(n))) {
      const file = path.join(dir, name);
      const st = await fsp.lstat(file).catch(() => null);
      if (st && st.isFile() && Date.now() - st.mtimeMs > olderThan) await fsp.rm(file, { force: true }).catch(() => {});
    }
  }

  /** At start-up, on a computer that saves: remove our temporary files left by a crash an hour or more ago. */
  async function clearStale() {
    if (!allowSaves) return;
    const folders = async (dir) => (await fsp.readdir(dir, { withFileTypes: true }).catch(() => [])).filter((d) => d.isDirectory()).map((d) => path.join(dir, d.name));
    for (const stage of ['Active', 'Pre-Construction']) {
      for (const job of await folders(path.join(root, 'Jobs', stage))) {
        for (const dir of await folders(job)) if (/^(Logs|Outreach)$/.test(path.basename(dir))) await clearLeftovers(dir, 3600000);
      }
    }
  }

  function backup(rel, bytes, keep = '') {
    fs.mkdirSync(backupDir, { recursive: true });
    const id = `${new Date().toISOString().replace(/[:.]/g, '-')}_${crypto.randomBytes(3).toString('hex')}`;
    fs.writeFileSync(path.join(backupDir, `${id}.md`), bytes, { flag: 'wx' });
    fs.appendFileSync(path.join(dataDir, 'backup-index.jsonl'), JSON.stringify({ id, rel }) + '\n');
    const files = fs.readdirSync(backupDir).sort();
    const prunable = files.filter((f) => f !== `${keep}.md`);
    for (const old of prunable.slice(0, Math.max(0, files.length - KEEP_BACKUPS))) fs.rmSync(path.join(backupDir, old), { force: true });
    compact();
  }

  /** The list of backups and the change log must not grow for ever. Every backup still kept stays listed. */
  function compact() {
    const index = path.join(dataDir, 'backup-index.jsonl');
    try {
      const lines = fs.readFileSync(index, 'utf8').split('\n').filter(Boolean);
      if (lines.length > KEEP_BACKUPS * 2) {
        const keep = listBackups().reverse().map((b) => JSON.stringify(b));
        fs.writeFileSync(`${index}.new`, `${keep.join('\n')}\n`);
        fs.renameSync(`${index}.new`, index);
      }
      if (fs.statSync(logFile).size > LOG_LIMIT) fs.renameSync(logFile, `${logFile}.1`);
    } catch { /* tidying can wait for the next save; the backups themselves are untouched */ }
  }

  function readState() {
    try {
      const list = JSON.parse(fs.readFileSync(stateFile, 'utf8'));
      const cutoff = Date.now() - WATCH_DAYS * 86400000;
      const valid = (e) => e && Number.isFinite(e.at) && e.at > cutoff && [e.rel, e.key, e.before, e.after].every((v) => typeof v === 'string');
      return Array.isArray(list) ? list.filter(valid) : [];
    } catch { return []; }
  }
  function remember(entry) {
    const list = readState().filter((e) => !(e.rel === entry.rel && e.key === entry.key));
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
    let release = null;
    let replacing = null; // set once the note may have been replaced
    /** The save happened or may have: record it, and do not claim nothing changed. */
    const uncertain = (change) => {
      try {
        fs.appendFileSync(logFile, JSON.stringify({ at: new Date().toISOString(), computer, action, rel, uncertain: true, ...change.log }) + '\n');
      } catch { /* the backup is still there */ }
      return result('uncertain');
    };
    try {
      release = hold();
      if (!release) return result('busy');
      if (await hasConflictCopy(abs)) return result('conflict');
      const original = await fsp.readFile(abs);
      const text = original.toString('utf8');
      if (!Buffer.from(text, 'utf8').equals(original)) return result('denied'); // not clean UTF-8: do not rewrite it
      const change = edit(text);
      if (change.status) return result(change.status, change.extra);
      const mine = ours.get(rel) === `${st.mtimeMs}:${st.size}`;
      if (!mine && unsettled(rel, st.mtimeMs)) return result('busy');

      backup(rel, original);
      await clearLeftovers(path.dirname(abs));
      temp = path.join(path.dirname(abs), `.oak-${crypto.randomBytes(6).toString('hex')}.tmp`);
      const handle = await fsp.open(temp, 'wx', st.mode & 0o777);
      try { await handle.writeFile(change.text, 'utf8'); await handle.sync(); } finally { await handle.close(); }
      if (beforeReplace) await beforeReplace();
      if (!(await fsp.readFile(abs)).equals(original)) return result('stale');
      replacing = { change, original };
      for (let attempt = 0; ; attempt++) {
        try { await rename(temp, abs); break; } catch (err) {
          // Windows refuses while OneDrive or Obsidian holds the file open.
          if (!['EPERM', 'EACCES', 'EBUSY'].includes(err.code)) throw err;
          // An error does not prove nothing happened: look before saying so or trying again.
          const now = await fsp.readFile(abs);
          if (now.equals(Buffer.from(change.text, 'utf8'))) return uncertain(change);
          if (!now.equals(original)) return result('stale');
          if (attempt >= 4) return result('busy');
          await new Promise((r) => setTimeout(r, 100 * 2 ** attempt));
          if (!(await fsp.readFile(abs)).equals(original)) return result('stale');
        }
      }
      temp = null;
      const after = await fsp.stat(abs);
      ours.set(rel, `${after.mtimeMs}:${after.size}`);
      if ((await fsp.readFile(abs, 'utf8')) !== change.text) return uncertain(change);
      try {
        fs.appendFileSync(logFile, JSON.stringify({ at: new Date().toISOString(), computer, action, rel, ...change.log }) + '\n');
        remember({ at: Date.now(), rel, key: change.key, before: change.before, after: change.after });
      } catch { /* the note is saved and backed up; a logging problem must not claim otherwise */ }
      return result('saved', change.extra);
    } catch (err) {
      if (replacing) {
        const now = await fsp.readFile(abs).catch(() => null);
        if (!now || !now.equals(replacing.original)) return uncertain(replacing.change);
      }
      return result(err.code === 'ENOENT' ? 'missing' : 'error');
    } finally {
      if (temp) await fsp.rm(temp, { force: true }).catch(() => {});
      if (release) release();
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
        // Only lines the dashboard would show as to-dos can be changed: not examples or other sections.
        const items = parseNote(text).items;
        const found = (value) => items.filter((i) => i.raw === value);
        const here = items.find((i) => i.line === line);
        // Identical lines cannot be told apart once they move, so none of them is changed from here.
        if (found(raw).length > 1) return { status: 'stale', extra: { raw, message: TWINS } };
        if (here && raw === wanted && here.raw === raw) return { status: 'already', extra: { raw } };
        let item = here && here.raw === raw ? here : null;
        if (!item) {
          // The line moved, or someone else already did it.
          if (here && here.raw === wanted) return { status: 'already', extra: { raw: wanted } };
          const same = found(raw).length;
          const done = found(wanted).length;
          if (same === 1 && done === 0) [item] = found(raw);
          else return { status: same === 0 && done === 1 ? 'already' : 'stale', extra: { raw: wanted } };
        }
        if (raw === wanted) return { status: 'already', extra: { raw } };
        const index = (item.line - 1) * 2;
        parts[index] = (parts[index].startsWith('\uFEFF') ? '\uFEFF' : '') + wanted;
        return { text: parts.join(''), extra: { raw: wanted, line: item.line }, log: { line: item.line, done }, key: `task:${raw.replace(CHECKBOX, '$4')}`, before: raw, after: wanted };
      }, 'task');
    });
  }

  function setEmail({ rel, from, to }) {
    return serial(() => {
      if (typeof from !== 'string' || !Object.hasOwn(EMAIL_MOVES, from) || !EMAIL_MOVES[from].includes(to)) return result('denied');
      return apply(rel, EMAIL_PATH, (text) => {
        const block = /^﻿?---(\r\n|\n|\r)([\s\S]*?)(\r\n|\n|\r)---[ \t]*(?=\r|\n|$)/.exec(text);
        if (!block) return { status: 'denied' };
        const lines = statusLines(block[0]);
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
    let lines = [];
    try { lines = fs.readFileSync(path.join(dataDir, 'backup-index.jsonl'), 'utf8').split('\n'); } catch { /* none yet */ }
    const index = [];
    for (const l of lines) {
      let b;
      try { b = JSON.parse(l); } catch { continue; } // a line cut short by a crash
      if (b && typeof b.id === 'string' && BACKUP_ID.test(b.id) && typeof b.rel === 'string') index.push(b);
    }
    return index.filter((b) => fs.existsSync(path.join(backupDir, `${b.id}.md`))).reverse();
  }

  /** Put an earlier copy back. The current file is backed up first, so a restore can be undone. */
  function restore(id) {
    const entry = listBackups().find((b) => b.id === id);
    if (!entry || !(TASK_PATH.test(entry.rel) || EMAIL_PATH.test(entry.rel)) || entry.rel.split('/').includes('..')) throw new Error('No such backup.');
    const abs = path.join(fs.realpathSync(root), entry.rel);
    const dir = path.dirname(abs);
    if (fs.realpathSync(dir).normalize() !== dir.normalize()) throw new Error('The target is not a normal folder.');
    const copies = findCopies(fs.readdirSync(dir).filter((n) => /\.md$/i.test(n)), computerNames);
    const name = path.basename(abs);
    if (copies.has(name) || [...copies.values()].some((c) => c.original === name)) {
      throw new Error('There is a conflicting copy of this note. Open the vault and keep the correct one first.');
    }
    const release = hold();
    if (!release) throw new Error(IN_USE);
    try {
      replace(entry, abs, dir, id);
    } finally {
      release();
    }
    return entry.rel;
  }

  function replace(entry, abs, dir, id) {
    let current = null;
    if (fs.existsSync(abs)) {
      if (!fs.lstatSync(abs).isFile()) throw new Error('The target is not a normal file.');
      current = fs.readFileSync(abs);
      backup(entry.rel, current, id);
    }
    const temp = path.join(dir, `.oak-${crypto.randomBytes(6).toString('hex')}.tmp`);
    try {
      fs.copyFileSync(path.join(backupDir, `${id}.md`), temp, fs.constants.COPYFILE_EXCL);
      const chosen = fs.readFileSync(temp);
      if (beforeRestore) beforeRestore();
      const now = fs.existsSync(abs) ? fs.readFileSync(abs) : null;
      if (current ? !now || !now.equals(current) : now) throw new Error('Not restored: the note changed just now. Close it and try again.');
      fs.renameSync(temp, abs);
      if (!fs.readFileSync(abs).equals(chosen)) throw new Error('The note could not be checked after restoring. Open it and check it.');
    } finally {
      fs.rmSync(temp, { force: true });
    }
  }

  return { setTask, setEmail, reverted, dismissReverted, listBackups, restore, clearStale, allowSaves };
}

module.exports = { createWriter };
