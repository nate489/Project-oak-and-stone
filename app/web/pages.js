'use strict';
const { html, raw } = require('./html');
const { renderMarkdown } = require('./markdown');
const model = require('../lib/model');
const { addDays, format, isDate } = require('../lib/dates');

const CATEGORIES = [['', 'All open jobs'], ['pre-construction', 'Pre-Construction'], ['active', 'Construction'], ['finished', 'Finished']];
const STAGE_LABEL = { active: 'Construction', 'pre-construction': 'Pre-Construction', finished: 'Finished' };
const TABS = [['overview', 'Overview'], ['actions', 'Actions'], ['meetings', 'Meetings'], ['calendar', 'Calendar'], ['files', 'Files']];

function url(path, params) {
  const q = new URLSearchParams(Object.entries(params || {}).filter(([, v]) => v)).toString();
  return q ? `${path}?${q}` : path;
}
const noteUrl = (rel) => url('/note', { rel });
const jobUrl = (name, tab) => url('/job', { name, tab });
// Small line icons for the main tabs. They are decoration, so hidden from screen readers.
const ICONS = {
  desk: '<path d="M3 11l9-8 9 8"/><path d="M5 10v10h14V10"/><path d="M10 20v-6h4v6"/>',
  calendar: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/>',
  meetings: '<path d="M6 3h9l4 4v14H6z"/><path d="M15 3v4h4M9 12h7M9 16h7"/>',
  emails: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M3 7l9 6 9-6"/>',
};
const icon = (key) => raw(`<svg class="ico" aria-hidden="true" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${ICONS[key]}</svg>`);
const plural = (n, word, many = `${word}s`) => `${n} ${n === 1 ? word : many}`;
// Only the first number: an extension or a second number must not be run together with it.
const dial = (phone) => (/\+?\(?\d[\d ().-]*\d/.exec(phone) || [''])[0].replace(/[^\d+]/g, '');

/** `always`: show the page even without the vault (it is how someone finds out why). */
function layout(ctx, { title, nav, body, always = false }) {
  const { cfg, snap, filters, token, version, today } = ctx;
  const link = (key, path, label) => html`<a href="${url(path, filters)}" class="${nav === key ? 'on' : ''}"${nav === key ? raw(' aria-current="page"') : ''}>${icon(key)}${label}</a>`;
  const waiting = snap.available ? model.buildDesk(snap, cfg, { person: '', category: '', job: '' }, today).emails.length : 0;
  const issues = snap.warnings.length + snap.conflicts.length + ctx.reverted.length;
  const read = new Intl.DateTimeFormat('en-US', { timeZone: cfg.timeZone, hour: 'numeric', minute: '2-digit' }).format(new Date(snap.scannedAt));
  return html`<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="oak-token" content="${token}"><meta name="oak-version" content="${version}">
<title>${title} · Oak &amp; Stone</title><link rel="icon" href="/public/icon.svg" type="image/svg+xml">
<link rel="stylesheet" href="/public/style.css"><script src="/public/app.js" defer></script></head>
<body><a class="skip" href="#content">Skip to content</a>
<header class="top"><a class="brand" href="/"><img src="/public/icon.svg" alt="" width="40" height="40"><span>Oak &amp; Stone</span></a>
<div class="tools"><a class="status ${nav === 'feedback' ? 'on' : ''}" href="${url('/feedback', { from: nav === 'feedback' ? '' : nav || 'job' })}">Feedback</a>
<a class="status ${nav === 'settings' ? 'on' : ''}" href="/settings">${cfg.employee || 'Settings'}${issues ? html` <span class="count warn" title="Things to check">${issues}</span>` : ''}</a></div></header>
<nav class="tabs" aria-label="Main">${link('desk', '/', 'My Desk')}${link('calendar', '/calendar', 'Calendar')}${link('meetings', '/meetings', 'Meetings')}
<a href="${url('/emails', filters)}" class="${nav === 'emails' ? 'on' : ''}">${icon('emails')}Emails${waiting ? html` <span class="count">${waiting}</span>` : ''}</a></nav>
<main id="content" tabindex="-1">
${cfg.demoMode ? html`<p class="banner">DEMO MODE — Fictional sample data. No customer vault connected. Saving is disabled.</p>` : cfg.allowSaves ? '' : html`<p class="banner">View only. Ticking items and changing email status is turned off on this computer.</p>`}
${ctx.reverted.length ? html`<p class="banner alert">A change saved here has since been changed back. <a href="/settings">See which</a>.</p>` : ''}
${snap.conflicts.length ? html`<p class="banner alert">${plural(snap.conflicts.length, 'conflicting copy', 'conflicting copies')} found in the vault. Saving on those notes is paused. <a href="/settings">See which</a>.</p>` : ''}
${snap.available || always ? body : html`<section class="panel"><h1>The dashboard cannot find the vault</h1>
<p>Check that OneDrive is signed in and the vault folder is set to “Always keep on this device”.</p>
<p class="muted">Looking for: ${cfg.vaultPath || 'no folder set yet'}</p></section>`}
</main>
<footer class="foot">Read at ${read} Central. Saved changes reach other computers when OneDrive syncs.</footer>
<div id="toast" role="status" aria-live="polite" hidden></div></body></html>`;
}

function filterBar(ctx, path, extra = {}) {
  const { cfg, snap, filters } = ctx;
  const jobs = snap.jobs.filter((j) => (filters.category ? j.stage === filters.category : j.stage !== 'finished')).sort((a, b) => a.name.localeCompare(b.name));
  const chip = (name, label) => html`<a class="${filters.person === name ? 'on' : ''}" href="${url(path, { ...extra, ...filters, person: name })}">${label}</a>`;
  return html`<div class="filters">
${filters.person ? html`<p class="muted wide">Showing ${filters.person}'s items. Events and emails are listed by who recorded them.</p>` : ''}
<div class="seg" role="group" aria-label="Person">${chip('', 'Everyone')}${cfg.employees.map((e) => chip(e.name, e.name))}</div>
<form method="get" action="${path}" data-autosubmit>
${Object.entries({ ...extra, person: filters.person }).filter(([, v]) => v).map(([k, v]) => html`<input type="hidden" name="${k}" value="${v}">`)}
<label>Category <select name="category" data-resets="job">${CATEGORIES.map(([v, l]) => html`<option value="${v}"${filters.category === v ? raw(' selected') : ''}>${l}</option>`)}</select></label>
<label>Job <select name="job"><option value="">All jobs</option>${jobs.map((j) => html`<option value="${j.name}"${filters.job === j.name ? raw(' selected') : ''}>${j.name}</option>`)}</select></label>
<noscript><button>Apply</button></noscript></form></div>`;
}

function dueLabel(item, today) {
  if (item.badDue) return html`<span class="due late">Unreadable date: ${item.badDue}</span>`;
  if (!item.due) return html`<span class="due">No date</span>`;
  const days = Math.round((Date.parse(item.due) - Date.parse(today)) / 86400000);
  const text = days < 0 ? `${plural(-days, 'day')} overdue` : days === 0 ? 'Due today' : days === 1 ? 'Due tomorrow' : `Due ${format(item.due)}`;
  return html`<span class="due ${days < 0 ? 'late' : days === 0 ? 'soon' : ''}">${text}</span>`;
}

function taskRow(ctx, i) {
  const canSave = ctx.cfg.allowSaves && !i.locked && !i.twin;
  const box = canSave
    ? html`<button type="button" class="box ${i.done ? 'done' : ''}" data-task data-rel="${i.rel}" data-line="${i.line}" data-raw="${i.raw}" data-done="${i.done ? '1' : '0'}" aria-pressed="${i.done ? 'true' : 'false'}" aria-label="${i.done ? 'Mark not done' : 'Mark done'}: ${i.text}"></button>`
    : html`<span class="box off ${i.done ? 'done' : ''}" role="img" aria-label="${i.done ? 'Done' : 'Not done'}"></span>`;
  return html`<li class="task ${i.done ? 'is-done' : ''}">${box}<div><div class="what">${i.text}</div>
<div class="meta"><a href="${jobUrl(i.job)}">${i.job}</a>${i.owner ? html`<span>${i.owner}</span>` : ''}${i.done ? '' : dueLabel(i, ctx.today)}
<a href="${noteUrl(i.rel)}">Note</a>${i.twin ? html`<span>Two identical to-dos: change one in Obsidian</span>` : ''}</div></div>
${i.call && dial(i.phone) ? html`<a class="btn" href="tel:${dial(i.phone)}">${i.contact || 'Call'} · ${i.phone}</a>` : i.call ? html`<span class="muted">${i.contact} ${i.phone || '(no number)'}</span>` : ''}</li>`;
}

const MAX_ROWS = 100;

function section(key, title, list, render, empty, { collapsed = false } = {}) {
  const body = list.length ? html`<ul class="list">${list.slice(0, MAX_ROWS).map(render)}</ul>
${list.length > MAX_ROWS ? html`<p class="muted">Showing the first ${MAX_ROWS} of ${list.length}. Filter by person or job to narrow.</p>` : ''}` : html`<p class="empty">${empty}</p>`;
  if (collapsed) return html`<details class="block" data-key="${key}"><summary><h2 id="${key}">${title} <span class="n">${list.length}</span></h2></summary>${body}</details>`;
  return html`<section class="block"><h2 id="${key}">${title} <span class="n">${list.length}</span></h2>${body}</section>`;
}

const eventTime = (e) => (e.allDay || !e.start ? 'All day' : `${e.start}${e.end ? `–${e.end}` : ''}`);

function eventRow(e) {
  return html`<li class="event"><div class="date">${format(e.date, { month: 'short', day: 'numeric' })}<small>${format(e.date, { weekday: 'short' })}</small></div>
<div><div class="what"><a href="${noteUrl(e.rel)}">${e.title}</a></div>
<div class="meta"><span class="tag ${e.kind}">${e.kind === 'other' ? 'event' : e.kind}</span><span>${eventTime(e)}</span>${e.endDate > e.date ? html`<span>until ${format(e.endDate)}</span>` : ''}${e.repeat ? html`<span>${e.repeat}</span>` : ''}${e.author ? html`<span>${e.author}</span>` : ''}</div></div></li>`;
}

function logRow(l) {
  return html`<li class="log"><div class="what"><a href="${noteUrl(l.rel)}">${l.title}</a></div>
<div class="meta"><span class="tag">${l.job}</span><span>${format(l.date)}${l.time ? ` · ${l.time}` : ''}</span>${l.author ? html`<span>By ${l.author}</span>` : ''}<span class="muted">${l.type}</span>${l.conflicted ? html`<span class="due late">Conflicting copy</span>` : ''}</div>
${l.summary ? html`<p>${l.summary}</p>` : ''}</li>`;
}

function gmailLink(cfg, e) {
  // Compose from the person using this computer; fall back to the author's address.
  const person = cfg.employees.find((p) => p.name === cfg.employee) || cfg.employees.find((p) => p.name === e.author);
  const q = new URLSearchParams();
  if (person && person.email) q.set('authuser', person.email);
  for (const [k, v] of [['view', 'cm'], ['fs', '1'], ['to', e.toEmail], ['su', e.subject], ['body', e.draft]]) q.set(k, v);
  return `https://mail.google.com/mail/?${q}`;
}

function emailCard(ctx, e) {
  const href = gmailLink(ctx.cfg, e);
  const open = e.status === 'pending' || e.status === 'approved';
  const ready = open && !!e.draft; // nothing to send without the "## Draft" text
  const savingOn = ctx.cfg.allowSaves && !e.conflicted && e.stage !== 'finished';
  const canSave = savingOn && e.editable !== false;
  const set = (to, label, cls, confirm) => html`<button type="button" class="btn ${cls}" data-email data-rel="${e.rel}" data-from="${e.status}" data-to="${to}"${confirm ? html` data-confirm="${confirm}"` : ''}>${label}</button>`;
  const writer = e.author && ctx.cfg.employee && e.author !== ctx.cfg.employee;
  return html`<li class="email"><div class="what">${e.subject || '(no subject)'}</div>
<div class="meta"><span class="tag">${e.job}</span><span>To ${e.toName}${e.toEmail ? ` <${e.toEmail}>` : ''}</span><span>Written for ${e.author || 'unknown'}</span><span>${format(e.created)}</span></div>
<details data-key="email:${e.rel}"><summary>Read the email</summary><pre class="draft">${e.draft || '(empty)'}</pre></details>
${!e.toEmail ? html`<p class="due late">No email address yet. Add it before sending.</p>` : ''}
${!e.draft ? html`<p class="due late">No “## Draft” section with the email text. Add it in Obsidian.</p>` : ''}
${!['pending', 'approved', 'sent', 'denied'].includes(e.status) ? html`<p class="due late">Status not recognised. Set it to pending, approved, sent or denied in Obsidian.</p>` : ''}
${savingOn && !canSave ? html`<p class="muted">The dashboard cannot change the status of this note. Change it in Obsidian.</p>` : ''}
${writer && open ? html`<p class="muted">Signed as ${e.author}. Check the sign-off before you send.</p>` : ''}
<div class="actions">${ready && href.length < 7500 ? html`<a class="btn primary" href="${href}" target="_blank" rel="noopener noreferrer">Edit &amp; send in Gmail</a>` : ''}
${ready && href.length >= 7500 ? html`<span class="muted">Too long to open in Gmail directly. Copy the text and paste it.</span>` : ''}
${ready ? html`<button type="button" class="btn" data-copy="${e.draft}">Copy text</button>` : ''}
${open && canSave ? [set('sent', 'Mark as sent', '', 'Mark this email as sent? Only do this after you have sent it.'), set('denied', 'Deny', 'quiet')] : ''}
${e.status === 'denied' && canSave ? set('pending', 'Move back to pending', '') : ''}</div></li>`;
}

function deskPage(ctx) {
  const { cfg, snap, filters, today } = ctx;
  const d = model.buildDesk(snap, cfg, filters, today);
  const open = model.openItems(snap, cfg, filters);
  const evs = model.events(snap, cfg, filters);
  const week = Array.from({ length: 7 }, (_, n) => addDays(today, n));
  const task = (i) => taskRow(ctx, i);
  const counter = (n, label, anchor, late) => html`<a class="counter ${late && n ? 'late' : ''}" href="#${anchor}"><strong>${n}</strong><span>${label}</span></a>`;
  return layout(ctx, { title: 'My Desk', nav: 'desk', body: html`
<h1>${format(today, { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' })}</h1>
${filterBar(ctx, '/')}
<div class="counters">${counter(d.overdue.length, 'Overdue', 'overdue', true)}${counter(d.week.length, 'Due this week', 'week')}${counter(d.calls.length, 'Calls', 'calls')}${counter(d.emails.length, 'Emails to review', 'emails')}</div>
<div class="columns"><div>
${section('overdue', 'Overdue', d.overdue, task, 'Nothing overdue.')}
${section('week', 'Due this week', d.week, task, 'Nothing due in the next 7 days.')}
${section('calls', 'Calls to make', d.calls, task, 'No calls to make.')}
${section('emails', 'Emails to review', d.emails, (e) => emailCard(ctx, e), 'No emails waiting.')}
${section('later', 'Later and undated', d.later, task, 'Nothing else open.', { collapsed: true })}
</div><div>
<section class="block"><h2>Next 7 days <a class="more" href="${url('/calendar', filters)}">Calendar</a></h2>
<div class="week">${week.map((day) => {
    const e = evs.filter((x) => x.date <= day && day <= x.endDate).length;
    const t = open.filter((x) => x.due === day).length;
    return html`<a class="${day === today ? 'today' : ''}" href="${url('/calendar', { ...filters, day, month: day.slice(0, 7) })}"><small>${format(day, { weekday: 'short' })}</small><strong>${Number(day.slice(8))}</strong><span>${e ? html`<i class="dot" title="${plural(e, 'event')}"></i>` : ''}${t ? html`<i class="due-n" title="${plural(t, 'item')} due">${t}</i>` : ''}</span></a>`;
  })}</div></section>
${section('upcoming', 'Upcoming dates', d.events.slice(0, 8), eventRow, 'No upcoming dates.')}
${section('recent', 'Recent meeting notes', d.meetings.slice(0, 6), logRow, 'No meeting notes yet.')}
</div></div>` });
}

function calendarPage(ctx, query) {
  const { cfg, snap, filters, today } = ctx;
  const month = /^\d{4}-(0[1-9]|1[0-2])$/.test(query.get('month') || '') ? query.get('month') : today.slice(0, 7);
  const day = isDate(query.get('day')) ? query.get('day') : month === today.slice(0, 7) ? today : `${month}-01`;
  const first = `${month}-01`;
  const start = addDays(first, -new Date(first + 'T12:00:00Z').getUTCDay());
  const shift = (n) => { const d = new Date(first + 'T12:00:00Z'); d.setUTCMonth(d.getUTCMonth() + n); return d.toISOString().slice(0, 7); };
  const evs = model.events(snap, cfg, filters);
  const open = model.openItems(snap, cfg, filters);
  const cells = Array.from({ length: 42 }, (_, n) => addDays(start, n));
  const weeks = cells[35].slice(0, 7) === month ? 6 : 5;
  const go = (m, d, label, text) => html`<a class="btn" href="${url('/calendar', { ...filters, month: m, day: d })}" aria-label="${label}">${text}</a>`;
  const dayEvents = evs.filter((e) => e.date <= day && day <= e.endDate);
  const dayTasks = open.filter((i) => i.due === day);
  return layout(ctx, { title: 'Calendar', nav: 'calendar', body: html`
<h1>Calendar</h1>${filterBar(ctx, '/calendar', { month, day })}
<div class="columns wide"><section class="panel">
<div class="monthbar">${go(shift(-1), '', 'Previous month', '‹')}<h2>${format(first, { month: 'long', year: 'numeric' })}</h2>${go(today.slice(0, 7), today, 'Go to today', 'Today')}${go(shift(1), '', 'Next month', '›')}</div>
<div class="month">${['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((w) => html`<div class="dow">${w}</div>`)}
${cells.slice(0, weeks * 7).map((c) => {
    const e = evs.filter((x) => x.date <= c && c <= x.endDate);
    const t = open.filter((x) => x.due === c).length;
    return html`<a class="day ${c.slice(0, 7) === month ? '' : 'out'} ${c === today ? 'today' : ''} ${c === day ? 'sel' : ''}" href="${url('/calendar', { ...filters, month, day: c })}" aria-label="${format(c, { month: 'long', day: 'numeric' })}, ${plural(e.length, 'event')}, ${plural(t, 'item')} due">
<span>${Number(c.slice(8))}</span>${e.slice(0, 3).map((x) => html`<em class="${x.kind}">${x.title.replace(`${x.job} – `, '')}</em>`)}${e.length > 3 ? html`<em>+${e.length - 3}</em>` : ''}${t ? html`<i class="due-n">${t} due</i>` : ''}</a>`;
  })}</div></section>
<div><h2>${format(day, { weekday: 'long', month: 'long', day: 'numeric' })}</h2>
${section('day-events', 'Events', dayEvents, eventRow, 'No events on this day.')}
${section('day-due', 'Due', dayTasks, (i) => taskRow(ctx, i), 'Nothing due on this day.')}
${section('next', 'Upcoming events', model.firstOfEach(evs.filter((e) => e.endDate >= today)).slice(0, 8), eventRow, 'No upcoming events.')}
<p class="muted">The calendar shows the vault's event notes. Changes made only in Google Calendar do not appear here. Tell Claude to move or cancel events.</p></div></div>` });
}

function meetingsPage(ctx, query) {
  const { cfg, snap, filters } = ctx;
  const opts = { q: (query.get('q') || '').slice(0, 200), type: query.get('type') === 'all' ? 'all' : 'meeting', from: query.get('from') || '', to: query.get('to') || '' };
  const found = model.search(snap, cfg, filters, opts);
  const shown = found.slice(0, 100);
  const extra = { q: opts.q, type: opts.type === 'all' ? 'all' : '', from: opts.from, to: opts.to };
  const tab = (type, label) => html`<a class="${opts.type === type ? 'on' : ''}" href="${url('/meetings', { ...filters, ...extra, type: type === 'all' ? 'all' : '' })}">${label}</a>`;
  return layout(ctx, { title: 'Meetings', nav: 'meetings', body: html`
<h1>Meetings and logs</h1>${filterBar(ctx, '/meetings', extra)}
<form class="search" method="get" action="/meetings">
${Object.entries({ ...filters, type: extra.type }).filter(([, v]) => v).map(([k, v]) => html`<input type="hidden" name="${k}" value="${v}">`)}
<label class="grow">Search <input type="search" name="q" value="${opts.q}" placeholder="Names, materials, decisions"></label>
<label>From <input type="date" name="from" value="${opts.from}"></label><label>To <input type="date" name="to" value="${opts.to}"></label><button class="btn primary">Search</button></form>
<div class="seg">${tab('meeting', 'Meetings only')}${tab('all', 'All logs')}</div>
<p class="muted">${plural(found.length, opts.type === 'all' ? 'log' : 'meeting')}${found.length > shown.length ? '. Showing the newest 100; search to narrow.' : ''}</p>
${shown.length ? html`<ul class="list cards">${shown.map(logRow)}</ul>` : html`<p class="empty">${opts.from && opts.to && opts.from > opts.to ? 'The “From” date is after the “To” date.' : 'Nothing matches.'}</p>`}` });
}

function notePage(ctx, rel) {
  const { cfg, snap } = ctx;
  const log = snap.logs.find((l) => l.rel === rel);
  const event = snap.events.find((e) => e.rel === rel);
  if (!log && !event) return null;
  if (event) {
    const job = snap.jobs.find((j) => j.name.toLowerCase() === event.job.toLowerCase());
    return layout(ctx, { title: event.title, nav: 'calendar', body: html`<article class="panel note"><h1>${event.title}</h1>
<div class="meta">${job ? html`<a href="${jobUrl(job.name)}">${job.name}</a>` : event.job ? html`<span>${event.job}</span>` : ''}<span>${event.repeat || format(event.date, { weekday: 'long', month: 'long', day: 'numeric' })}</span><span>${eventTime(event)}</span></div>
${renderMarkdown(event.details)}<p class="muted path">${event.rel}</p></article>` });
  }
  const tasks = model.items(snap, cfg).filter((i) => i.rel === rel).map((i) => (log.isCopy ? { ...i, locked: true } : i));
  return layout(ctx, { title: log.title, nav: 'meetings', body: html`<article class="panel note"><h1>${log.title}</h1>
<div class="meta"><a href="${jobUrl(log.job)}">${log.job}</a><span>${format(log.date)}${log.time ? ` · ${log.time}` : ''}</span><span>By ${model.displayName(log.author, cfg) || 'unknown'}</span><span>${log.type}</span></div>
${log.people.length ? html`<p class="muted">With ${log.people.join(', ')}</p>` : ''}
${log.conflicted ? html`<p class="banner alert">This note has a conflicting copy. Compare them in Obsidian and keep the right one.</p>` : ''}
${log.sections.length ? log.sections.map((s) => (/^action items\b/i.test(s.title)
    ? html`<h2>${s.title}</h2>${tasks.length ? html`<ul class="list">${tasks.map((i) => taskRow(ctx, i))}</ul>` : html`<p class="muted">None.</p>`}`
    : html`<h2>${s.title}</h2>${renderMarkdown(s.lines.join('\n'))}`)) : renderMarkdown(log.body)}
<p class="muted path">${log.rel}</p></article>` });
}

function jobPage(ctx, name, tabName) {
  const { cfg, snap, today } = ctx;
  const job = snap.jobs.find((j) => j.name === name);
  if (!job) return null;
  const tab = TABS.some(([k]) => k === tabName) ? tabName : 'overview';
  const f = { person: ctx.filters.person, category: job.stage, job: job.name };
  const items = model.items(snap, cfg).filter((i) => i.job === job.name && i.stage === job.stage && (!f.person || i.owner.toLowerCase() === f.person.toLowerCase()))
    .sort((a, b) => (a.due || '9999').localeCompare(b.due || '9999'));
  const logs = model.logsFor(snap, cfg, f);
  const evs = model.events(snap, cfg, f);
  const emails = model.emailsFor(snap, cfg, f);
  const open = items.filter((i) => !i.done);
  const task = (i) => taskRow(ctx, i);
  const fact = (label, v) => (v !== undefined && v !== '' ? html`<dt>${label}</dt><dd>${Array.isArray(v) ? v.join(', ') : String(v)}</dd>` : '');
  const money = /^\d+(\.\d+)?$/.test(String(job.facts.budget || '')) ? `$${Number(job.facts.budget).toLocaleString('en-US')}` : job.facts.budget;
  const sheet = (title) => job.sections.find((s) => s.title.toLowerCase() === title);
  const block = (title, heading = title) => { const s = sheet(title.toLowerCase()); return s && s.lines.join('').replace(/[-\s]/g, '') ? html`<section class="panel"><h2>${heading}</h2>${renderMarkdown(s.lines.join('\n'))}</section>` : ''; };
  const extraSections = job.sections.filter((s) => !['job facts', 'key contacts', 'key dates', 'change log'].includes(s.title.toLowerCase()));
  const folder = { active: 'Active', 'pre-construction': 'Pre-Construction', finished: 'Finished' }[job.stage];
  let body;
  if (tab === 'actions') {
    body = html`${section('open', 'Open', open, task, 'Nothing open.')}${section('done', 'Done', items.filter((i) => i.done), task, 'Nothing ticked off yet.', { collapsed: true })}`;
  } else if (tab === 'meetings') {
    body = section('logs', 'Meetings and logs', logs, logRow, 'No notes yet.');
  } else if (tab === 'calendar') {
    body = html`${section('coming', 'Coming up', model.firstOfEach(evs.filter((e) => e.endDate >= today)), eventRow, 'No upcoming dates.')}${section('past', 'Past', model.firstOfEach(evs.filter((e) => e.date < today).reverse()), eventRow, 'None.', { collapsed: true })}${block('Key Dates')}`;
  } else if (tab === 'files') {
    body = html`${section('docs', 'Document logs', logs.filter((l) => l.type === 'document'), logRow, 'No documents logged.')}
<p class="muted">The vault records what each file says and where it is kept. Open the original in OneDrive under Oak &amp; Stone Construction. This dashboard never opens or changes those files.</p>`;
  } else {
    body = html`<div class="columns"><div>
<section class="panel"><h2>Job facts</h2><dl>${fact('Address', job.facts.address)}${fact('Client', job.facts.client)}${fact('Start', job.facts.start_date && format(job.facts.start_date, { month: 'long', day: 'numeric', year: 'numeric' }))}${fact('Target finish', job.facts.target_completion && format(job.facts.target_completion, { month: 'long', day: 'numeric', year: 'numeric' }))}${fact('Budget', money)}
${Object.entries(job.facts).filter(([k]) => !['type', 'job', 'status', 'address', 'client', 'start_date', 'target_completion', 'budget'].includes(k)).map(([k, v]) => fact(k.replace(/_/g, ' '), v))}</dl></section>
${block('Job Facts', 'About the job')}${block('Key Contacts')}${block('Key Dates')}${extraSections.map((s) => html`<section class="panel"><h2>${s.title}</h2>${renderMarkdown(s.lines.join('\n'))}</section>`)}${block('Change Log')}</div>
<div>${section('open', 'Open items', open.slice(0, 8), task, 'Nothing open.')}${open.length > 8 ? html`<p class="muted">8 of ${open.length} shown. <a href="${jobUrl(job.name, 'actions')}">See all</a></p>` : ''}${section('emails', 'Emails', emails.filter((e) => e.status !== 'sent'), (e) => emailCard(ctx, e), 'No emails waiting.')}
<section class="panel ask"><h2>Ask in Claude</h2><label for="ask">Question about this job</label>
<textarea id="ask" rows="3" maxlength="2000" data-job="${job.name}" data-folder="Jobs/${folder}/${job.name}"></textarea>
<button type="button" class="btn primary" data-ask>Copy and open Claude</button>
<p class="muted">This copies your question. Paste it into Claude and send. Nothing is sent from the dashboard.</p></section></div></div>`;
  }
  return layout(ctx, { title: job.name, nav: '', body: html`
<h1>${job.name} <span class="tag">${STAGE_LABEL[job.stage]}</span></h1>
${job.stage === 'finished' ? html`<p class="banner">This job is finished. It is shown read only.</p>` : ''}
<nav class="seg" aria-label="Job sections">${TABS.map(([k, l]) => html`<a class="${k === tab ? 'on' : ''}" href="${jobUrl(job.name, k === 'overview' ? '' : k)}">${l}</a>`)}</nav>
${body}` });
}

function emailsPage(ctx) {
  const { cfg, snap, filters } = ctx;
  const all = model.emailsFor(snap, cfg, filters);
  const card = (e) => emailCard(ctx, e);
  const unknown = all.filter((e) => !['pending', 'approved', 'sent', 'denied'].includes(e.status));
  return layout(ctx, { title: 'Emails', nav: 'emails', body: html`
<h1>Email review</h1>${filterBar(ctx, '/emails')}
<p class="muted">The dashboard never sends email. “Sent” means someone marked it here or told Claude; it is not checked with Gmail.</p>
${section('waiting', 'Waiting for review', all.filter((e) => (e.status === 'pending' || e.status === 'approved') && e.stage !== 'finished'), card, 'No emails waiting.')}
${section('denied', 'Denied', all.filter((e) => e.status === 'denied'), card, 'None.', { collapsed: true })}
${section('sent', 'Marked as sent', all.filter((e) => e.status === 'sent'), card, 'None.', { collapsed: true })}
${unknown.length ? section('unknown', 'Status not recognised', unknown, card, '') : ''}` });
}

function settingsPage(ctx, info) {
  const { cfg, snap } = ctx;
  const row = (k, v) => html`<dt>${k}</dt><dd>${v}</dd>`;
  const when = (t) => new Intl.DateTimeFormat('en-US', { timeZone: cfg.timeZone, month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }).format(new Date(t));
  return layout(ctx, { title: 'Settings', nav: 'settings', always: true, body: html`
<h1>Settings and health</h1>
<section class="panel"><dl>
${row('This computer is used by', cfg.employee || 'Not set')}${row('Vault folder', cfg.vaultPath || 'Not set')}
${row('Vault', snap.available ? 'Found and readable' : 'Not found')}${row('Last read', when(snap.scannedAt))}
${row('Jobs', String(snap.jobs.length))}${row('Saving', cfg.allowSaves ? 'On' : 'Off (view only)')}

${row('Version', info.version)}${row('Backups of changed notes', info.backupDir)}</dl></section>
<section class="panel"><h2>Setup assistant</h2>
<p>Check common local folders for a company vault without changing any files.</p>
${cfg.requireKey && !cfg.allowSaves ? html`<p><button type="button" class="btn" data-setup-check>Check this computer</button></p>
<label for="setup-question">Ask Claude about setup</label><textarea id="setup-question" rows="3" maxlength="1500" placeholder="How can I connect my vault?"></textarea>
<p><label><input type="checkbox" id="setup-consent"> Send my question and a limited diagnostic summary to Claude. Do not enter credentials, paths or customer information.</label></p>
<p><button type="button" class="btn primary" data-setup-ask>Ask Claude</button></p>
<p class="muted">API authorization and model must be configured separately by Green Automations. API charges may apply. Local checks do not require Claude.</p>
<div id="setup-result" role="status" aria-live="polite"></div><div id="setup-candidates"></div>
<p class="muted">Review any proposed folder and confirm in Connections. Claude cannot execute commands or modify files.</p>` : html`<p>Setup requires the unlocked read-only dashboard.</p>`}</section>
<section class="panel"><h2>Connections</h2>
<h3>Obsidian — ${cfg.demoMode ? 'Not connected (demo)' : snap.available ? 'Vault readable' : 'Vault unavailable'}</h3>
<p>Optional. In Obsidian choose <strong>Open folder as vault</strong> and pick the same company folder. The dashboard reads those files even without Obsidian.</p>
<h3>OneDrive — sync not verified</h3><ol><li>Sign in to OneDrive on this computer and wait for the company folder to appear.</li><li>Right-click that folder and choose <strong>Always keep on this device</strong>.</li><li>Press <strong>Check this computer</strong> above and pick the folder. Or right-click it, choose <strong>Copy as path</strong>, paste it below and press Connect.</li></ol>
${cfg.requireKey && !cfg.allowSaves ? html`<label for="connect-vault-path">Company vault folder path</label><textarea id="connect-vault-path" rows="2" maxlength="2048" placeholder="Paste the full local folder path"></textarea><p><button type="button" class="btn primary" data-connect-vault>Connect company vault</button></p><p class="muted">This saves your old settings and restarts the installed dashboard in read-only mode. It never moves or changes notes.</p>` : html`<p>Connection changes require the installed, read-only dashboard. Contact Green Automations if saving is enabled.</p>`}
<h3>Claude — external account</h3><p>Sign in to your own Claude desktop app and, when it asks which folder to work in, pick the same company folder. The dashboard does not sign in to Claude; its question button copies the text so you can paste it.</p>
<p><a href="https://claude.ai/" target="_blank" rel="noopener noreferrer" class="btn">Open Claude</a></p><p class="muted">Claude permissions, subscription and OneDrive synchronization must be verified separately. No provider passwords or API keys are stored here.</p></section>
${cfg.problems.length ? html`<section class="panel"><h2>Settings problems</h2><ul>${cfg.problems.map((p) => html`<li>${p}</li>`)}</ul></section>` : ''}
${ctx.reverted.length ? html`<section class="panel"><h2>Saved changes that were replaced</h2><p>Check these notes and redo the change if needed. A backup copy is kept. This also appears if someone changed it back on purpose.</p><button type="button" class="btn" data-dismiss>I have checked these</button><ul>${ctx.reverted.map((r) => html`<li>${r.rel} <span class="muted">(saved ${when(r.at)})</span></li>`)}</ul></section>` : ''}
${snap.conflicts.length ? html`<section class="panel"><h2>Conflicting copies</h2><p>Open both in Obsidian, keep the right one and delete the other. The dashboard never merges or deletes them.</p><ul>${snap.conflicts.map((c) => html`<li>${c.rel}</li>`)}</ul></section>` : ''}
<section class="panel"><h2>Files to check</h2>${snap.warnings.length ? html`<ul>${snap.warnings.map((w) => html`<li><strong>${w.rel}</strong><br>${w.message}</li>`)}</ul>` : html`<p class="empty">No problems found.</p>`}</section>
<section class="panel"><h2>About syncing</h2><p>The dashboard reads the copy of the vault on this computer. It cannot tell whether OneDrive is up to date. “Saved” means saved on this computer. If two computers change the same note at the same moment, OneDrive may keep both or only one.</p></section>` });
}

const missingVaultPage = (ctx) => layout(ctx, { title: 'Vault not found', nav: '', body: '' });

const PAGE_NAMES = { desk: 'My Desk', calendar: 'Calendar', meetings: 'Meetings', emails: 'Emails', job: 'A job page', settings: 'Settings' };

function feedbackPage(ctx, version, from) {
  const { cfg } = ctx;
  const mine = cfg.employees.find((e) => e.name === cfg.employee);
  return layout(ctx, { title: 'Feedback', nav: 'feedback', always: true, body: html`
<h1>Tell us what to change</h1>
<section class="panel note"><label for="feedback">What do you not like, or what is not working?</label>
<textarea id="feedback" rows="7" maxlength="4000"></textarea>
<p><button type="button" class="btn primary" data-feedback data-to="${cfg.supportEmail}" data-from="${mine ? mine.email : ''}" data-who="${cfg.employee}" data-page="${Object.hasOwn(PAGE_NAMES, from) ? PAGE_NAMES[from] : 'Not said'}" data-version="${version}">Write the email</button></p>
<p class="muted">This opens Gmail with your message to Green Automations. Check it and press Send. Nothing from the vault is added.</p></section>` });
}

module.exports = { missingVaultPage, feedbackPage, deskPage, calendarPage, meetingsPage, notePage, jobPage, emailsPage, settingsPage, url };
