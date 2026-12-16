'use strict';
// Business rules for what appears where. Pure functions over a vault snapshot.
const { addDays, isDate } = require('./dates');

function displayName(name, cfg) {
  const key = String(name || '').trim();
  const aliases = cfg.nameAliases || {};
  const hit = Object.keys(aliases).find((a) => a.toLowerCase() === key.toLowerCase());
  return hit ? aliases[hit] : key;
}

const same = (a, b) => a.toLowerCase() === b.toLowerCase();

function jobMatches(jobName, stage, f) {
  if (f.category && stage !== f.category) return false;
  if (f.job && !same(jobName, f.job)) return false;
  return true;
}

const stageOf = (snap, name) => (snap.jobs.find((j) => same(j.name, name || '')) || {}).stage || '';

function items(snap, cfg) {
  const out = [];
  for (const log of snap.logs) {
    if (log.isCopy) continue; // the conflicting copy is shown as a warning, not counted twice
    for (const it of log.items) {
      const due = isDate(it.fields.due) ? it.fields.due : '';
      out.push({
        rel: log.rel, line: it.line, raw: it.raw, done: it.done, text: it.text || '(no description)',
        owner: displayName(it.fields.owner, cfg), due, badDue: !due && it.fields.due ? it.fields.due : '',
        call: (it.fields.kind || '').toLowerCase() === 'call', contact: it.fields.contact || '', phone: it.fields.phone || '',
        job: log.job, stage: log.stage, logTitle: log.title, locked: log.conflicted || log.stage === 'finished',  twin: it.twin,
      });
    }
  }
  return out;
}

const byDue = (a, b) => (a.due || '9999').localeCompare(b.due || '9999') || a.job.localeCompare(b.job) || a.text.localeCompare(b.text);
// Event notes write times as "9:00 AM", "9:00", "09:00" or "13:00:00": compare them as times. All-day first.
function minutes(e) {
  const m = /^\s*(\d{1,2}):(\d{2})(?::\d{2})?\s*([AaPp][Mm])?\s*$/.exec(e.allDay ? '' : e.start || '');
  if (!m) return -1;
  const h = (Number(m[1]) % (m[3] ? 12 : 24)) + (m[3] && /p/i.test(m[3]) ? 12 : 0);
  return h * 60 + Number(m[2]);
}
const byWhen = (a, b) => a.date.localeCompare(b.date) || a.at - b.at || a.start.localeCompare(b.start);
const newest = (a, b) => (b.date + b.time).localeCompare(a.date + a.time);

function eventKind(title) {
  const t = String(title).toLowerCase();
  if (/inspect/.test(t)) return 'inspection';
  if (/deliver|drop[- ]?off|shipment/.test(t)) return 'delivery';
  if (/meet|walk[- ]?through|review|consult/.test(t)) return 'meeting';
  return 'other';
}

function events(snap, cfg, f) {
  return snap.events
    .map((e) => ({ ...e, author: displayName(e.author, cfg), kind: eventKind(e.title), stage: stageOf(snap, e.job), at: minutes(e) }))
    .filter((e) => jobMatches(e.job, e.stage, f) && (!f.person || same(e.author, f.person)))
    .sort(byWhen);
}

/** Open items on jobs that are not finished (a finished job can still be viewed from its own page). */
function openItems(snap, cfg, f) {
  const wantFinished = f.category === 'finished';
  return items(snap, cfg)
    .filter((i) => !i.done && (i.stage !== 'finished' || wantFinished) && jobMatches(i.job, i.stage, f) && (!f.person || same(i.owner, f.person)))
    .sort(byDue);
}

function logsFor(snap, cfg, f) {
  return snap.logs
    .map((l) => ({ ...l, author: displayName(l.author, cfg) }))
    .filter((l) => jobMatches(l.job, l.stage, f)
      && (!f.person || same(l.author, f.person) || l.items.some((i) => same(displayName(i.fields.owner, cfg), f.person))))
    .sort(newest);
}

function emailsFor(snap, cfg, f) {
  return snap.emails
    .map((e) => ({ ...e, author: displayName(e.author, cfg) }))
    .filter((e) => !e.isCopy && jobMatches(e.job, e.stage, f) && (!f.person || same(e.author, f.person)))
    .sort((a, b) => b.created.localeCompare(a.created));
}

const firstOfEach = (list) => { const seen = new Set(); return list.filter((e) => !e.repeat || (!seen.has(e.rel) && seen.add(e.rel))); };

function buildDesk(snap, cfg, f, today) {
  const open = openItems(snap, cfg, f);
  const weekEnd = addDays(today, 7);
  const live = (x) => x.stage !== 'finished' || f.category === 'finished';
  return {
    overdue: open.filter((i) => i.due && i.due < today),
    week: open.filter((i) => !i.call && i.due >= today && i.due && i.due <= weekEnd),
    calls: open.filter((i) => i.call && !(i.due && i.due < today)), // an overdue call is under Overdue
    later: open.filter((i) => !i.call && (!i.due || i.due > weekEnd)),
    emails: emailsFor(snap, cfg, f).filter((e) => (e.status === 'pending' || e.status === 'approved') && live(e)),
    events: firstOfEach(events(snap, cfg, f).filter((e) => (e.endDate || e.date) >= today && live(e))).slice(0, 15),
    meetings: logsFor(snap, cfg, f).filter((l) => l.type === 'meeting' && live(l) && !l.isCopy).slice(0, 10),
  };
}

function search(snap, cfg, f, { q = '', type = 'meeting', from = '', to = '' } = {}) {
  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  return logsFor(snap, cfg, f).filter((l) => {
    if (type !== 'all' && l.type !== type) return false;
    if (isDate(from) && l.date < from) return false;
    if (isDate(to) && l.date > to) return false;
    const hay = `${l.title} ${l.summary} ${l.job} ${l.author} ${l.people.join(' ')} ${l.body}`.toLowerCase();
    return words.every((w) => hay.includes(w));
  });
}

module.exports = { firstOfEach, buildDesk, search, events, openItems, items, logsFor, emailsFor, eventKind, displayName };
