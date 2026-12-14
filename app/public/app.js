'use strict';
// Saves, undo, background refresh. Pages work without this script except for saving.
(() => {
  const meta = (name) => document.querySelector(`meta[name="${name}"]`);
  let version = meta('oak-version').content;
  let token = meta('oak-token').content;
  let busy = 0;
  let toastTimer = null;
  const toast = document.getElementById('toast');

  function say(message, { undo = null, error = false } = {}) {
    clearTimeout(toastTimer);
    toast.replaceChildren(document.createTextNode(message));
    toast.className = error ? 'error' : '';
    if (undo) {
      const b = document.createElement('button');
      b.type = 'button';
      b.textContent = 'Undo';
      b.addEventListener('click', () => { toast.hidden = true; undo(); }, { once: true });
      toast.append(b);
    }
    toast.hidden = false;
    toastTimer = setTimeout(() => { toast.hidden = true; }, error || undo ? 12000 : 4000);
  }

  async function save(url, body) {
    busy++;
    try {
      const res = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json', 'x-oak-token': token }, body: JSON.stringify(body) });
      if (res.status === 401) return { ok: false, message: 'Not saved: open the dashboard again from the desktop icon.' };
      const out = await res.json();
      if (out.status === 'reload') { say(out.message); setTimeout(() => location.reload(), 1200); }
      return out;
    } catch {
      // The request may have arrived before the connection was lost, so this must not claim either way.
      return { ok: false, message: 'Could not confirm whether that saved: the dashboard stopped responding. Check the note before trying again.' };
    } finally {
      busy--;
    }
  }

  /** The page could not be brought up to date after a change. */
  function stale(out) {
    say(`${out.message || ''} This page could not refresh: reload it to see how things stand.`.trim(), { error: true });
  }

  /** After a save, keyboard users stay where they were even if that row moved away. */
  function keepPlace(spot) {
    const active = document.activeElement;
    if (spot < 0 || (active && active !== document.body)) return;
    const buttons = document.querySelectorAll('#content button:not(:disabled)');
    buttons[Math.min(spot, buttons.length - 1)]?.focus({ preventScroll: true });
  }

  async function setTask(task, done) {
    const out = await save('/api/task', { ...task, done });
    if (await refresh(true) === false && out.status !== 'already') return stale(out);
    if (!out.ok) return say(out.message, { error: true });
    if (out.status === 'already') return say(out.message); // someone else did it: nothing of ours to undo
    const line = out.line || task.line; // the note may have shifted: this is the line that was saved
    if (done && out.status === 'saved') {
      const checked = [...document.querySelectorAll('[data-task][data-done="1"]')].filter((el) =>
        el.dataset.rel === task.rel && el.dataset.raw === out.raw && Number(el.dataset.line) === line);
      if (checked.length === 1) checked[0].classList.add('oak-confirmed');
    }
    say(done ? 'Marked done. Saved on this computer.' : 'Marked not done. Saved on this computer.',
      { undo: () => setTask({ ...task, line, raw: out.raw }, !done) });
  }

  async function setEmail(email, to, undoable) {
    const out = await save('/api/email', { ...email, to });
    if (await refresh(true) === false && out.status !== 'already') return stale(out);
    if (!out.ok) return say(out.message, { error: true });
    say(out.message, undoable && out.status !== 'already' ? { undo: () => setEmail({ rel: email.rel, from: to }, 'pending', false) } : {});
  }

  const TYPED = 'textarea[id], .search input:not([type="hidden"])';

  function snapshotView() {
    return {
      open: new Map([...document.querySelectorAll('details[data-key]')].map((d) => [d.dataset.key, d.open])),
      // Only what the person has typed but not sent; everything else comes fresh from the vault.
      typed: [...document.querySelectorAll(TYPED)].filter((t) => t.value !== t.defaultValue).map((t) => [t.name || t.id, t.value]),
      focus: document.activeElement?.getAttribute('aria-label'),
      x: scrollX,
      y: scrollY,
    };
  }

  function restoreView(v) {
    for (const d of document.querySelectorAll('details[data-key]')) if (v.open.has(d.dataset.key)) d.open = v.open.get(d.dataset.key);
    for (const [key, value] of v.typed) { const box = [...document.querySelectorAll(TYPED)].find((t) => (t.name || t.id) === key); if (box) box.value = value; }
    if (v.focus) [...document.querySelectorAll('[aria-label]')].find((e) => e.getAttribute('aria-label') === v.focus)?.focus({ preventScroll: true });
    scrollTo(v.x, v.y);
  }

  // Swap in the new content without a page reload.
  let newest = 0;
  async function refresh(force) {
    const active = document.activeElement;
    if (!force && (busy || (active && active.matches('input, select, textarea')))) return false;
    const mine = ++newest;
    try {
      const res = await fetch(location.href, { cache: 'no-store' });
      if (res.status === 404) say('This page was moved or removed in the vault.', { error: true });
      if (!res.ok) return false;
      const next = new DOMParser().parseFromString(await res.text(), 'text/html');
      if (mine !== newest) return null; // a later refresh is on its way: do not put older content back
      const view = snapshotView();
      for (const sel of ['#content', 'header.top', 'nav.tabs', 'footer.foot']) {
        const from = next.querySelector(sel);
        const current = document.querySelector(sel);
        // Unchanged parts stay put, so focus, selection and animations are not disturbed.
        if (from && current && !current.isEqualNode(from)) current.replaceWith(document.adoptNode(from));
      }
      version = next.querySelector('meta[name="oak-version"]').content;
      token = next.querySelector('meta[name="oak-token"]').content;
      restoreView(view);
      return true;
    } catch {
      return false;
    }
  }

  let offline = false;
  async function check() {
    try {
      const res = await fetch('/api/version', { cache: 'no-store' });
      if (res.status === 401) return say('Open the dashboard again from the desktop icon.', { error: true });
      const out = await res.json();
      if (offline) { offline = false; toast.hidden = true; await refresh(true); }
      else if (out.version !== version) await refresh(false);
    } catch {
      if (!offline) say('The dashboard is restarting. What you see may be out of date.', { error: true });
      offline = true;
    }
  }
  async function poll() {
    if (!document.hidden) await check();
    setTimeout(poll, 5000);
  }

  document.addEventListener('click', async (event) => {
    const el = event.target.closest('[data-task], [data-email], [data-copy], [data-ask], [data-dismiss], [data-feedback]');
    if (!el || el.disabled) return;
    const spot = [...document.querySelectorAll('#content button')].indexOf(el);
    if (el.matches('[data-task]')) {
      el.disabled = true; // no double submissions
      await setTask({ rel: el.dataset.rel, line: Number(el.dataset.line), raw: el.dataset.raw }, el.dataset.done !== '1');
      el.disabled = false;
      keepPlace(spot);
    } else if (el.matches('[data-feedback]')) {
      const box = document.getElementById('feedback');
      const message = box.value.trim();
      if (!message) { box.focus(); return say('Type your message first.'); }
      const { to, from, who, page, version } = el.dataset;
      const body = `${message}\n\n---\nFrom: ${who || 'not set'}\nPage: ${page}\nDashboard version: ${version}`;
      const query = new URLSearchParams({ view: 'cm', fs: '1', to, su: `Dashboard feedback from ${who || 'Oak & Stone'}`, body });
      if (from) query.set('authuser', from);
      // Gmail refuses very long links; opening one would lose the message in an error page.
      if (query.toString().length > 7500) return say(`Too long to open in Gmail. Shorten it, or paste it into an email to ${to}.`, { error: true });
      window.open(`https://mail.google.com/mail/?${query}`, '_blank', 'noopener');
      say('Gmail is opening. Press Send there.');
    } else if (el.matches('[data-dismiss]')) {
      el.disabled = true;
      const out = await save('/api/dismiss', {});
      if (await refresh(true) === false) stale(out);
      el.disabled = false;
    } else if (el.matches('[data-email]')) {
      if (el.dataset.confirm && !confirm(el.dataset.confirm)) return;
      el.disabled = true;
      await setEmail({ rel: el.dataset.rel, from: el.dataset.from }, el.dataset.to, el.dataset.to === 'denied' && el.dataset.from === 'pending');
      el.disabled = false;
      keepPlace(spot);
    } else if (el.matches('[data-copy]')) {
      try { await navigator.clipboard.writeText(el.dataset.copy); say('Copied.'); } catch { say('Could not copy. Select the text instead.', { error: true }); }
    } else {
      const box = document.getElementById('ask');
      const question = box.value.trim();
      if (!question) { box.focus(); return say('Type your question first.'); }
      const text = `About the job "${box.dataset.job}": ${question}\n\nRead the notes in 1. Oak & Stone Vault/${box.dataset.folder}/ before answering. Do not save or send anything.`;
      // Start copying while this page still has the focus, then open Claude within the same click.
      const copying = navigator.clipboard?.writeText(text) ?? Promise.reject(new Error('no clipboard'));
      window.open('https://claude.ai/new', '_blank', 'noopener');
      try { await copying; say('Question copied. Paste it into Claude and send.'); } catch { say('Could not copy. Copy your question by hand.', { error: true }); }
    }
  });

  document.addEventListener('change', (event) => {
    const select = event.target.closest('form[data-autosubmit] select');
    if (!select) return;
    if (select.dataset.resets) select.form.elements[select.dataset.resets].value = '';
    select.form.requestSubmit();
  });

  // A browser-local introduction, not a vault write. Always accessible from Settings.
  // Storage denial must never stop access to the dashboard.
  const welcomeKey = 'oak-welcome-complete-v1';
  try {
    if (location.pathname === '/' && !location.search && !localStorage.getItem(welcomeKey)) {
      location.replace('/welcome');
      return;
    }
  } catch { /* private browsing or policy: use the Settings link instead */ }
  document.addEventListener('click', (event) => {
    if (location.pathname !== '/welcome') return;
    const link = event.target.closest('a[data-welcome-done], nav.tabs a, header.top a.brand');
    if (link) { try { localStorage.setItem(welcomeKey, '1'); } catch { /* optional */ } }
  });

  setTimeout(poll, 5000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) check(); });
})();
