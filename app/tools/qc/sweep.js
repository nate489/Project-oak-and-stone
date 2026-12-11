async (page) => {
  const base = 'http://127.0.0.1:3299';
  const problems = [];
  const errors = [];
  page.on('console', (m) => { if (m.type() === 'error') errors.push(`${page.url()} ${m.text()}`); });
  page.on('pageerror', (e) => errors.push(`${page.url()} ${e.message}`));
  page.on('dialog', (d) => d.accept());
  await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
  // Never leave the computer: Gmail and Claude are answered with a blank page.
  await page.context().route(/^https:\/\//, (r) => r.fulfill({ body: 'stub', contentType: 'text/html' }));

  const go = async (u) => { const r = await page.goto(base + u); if (r.status() !== 200) problems.push(`${u} status ${r.status()}`); };
  await go('/job?name=Maple%20Ridge&tab=meetings');
  const note = await page.locator('li.log a').first().getAttribute('href');
  await go('/calendar');
  const event = await page.locator('li.event a').first().getAttribute('href');
  const urls = ['/', '/?person=Zack', '/?category=finished', '/?job=Cedar%20Court', '/calendar', '/calendar?month=2027-02', '/meetings', '/meetings?type=all&q=zzzz', '/emails', '/settings', '/feedback',
    ...['', '&tab=actions', '&tab=meetings', '&tab=calendar', '&tab=files'].map((t) => `/job?name=Maple%20Ridge${t}`), note, event];
  const links = new Set();
  for (const width of [320, 768, 1280]) {
    await page.setViewportSize({ width, height: 800 });
    for (const u of urls) {
      await go(u);
      const found = await page.evaluate(() => {
        document.querySelectorAll('details').forEach((d) => { d.open = true; });
        const out = [];
        const doc = document.documentElement;
        if (doc.scrollWidth > doc.clientWidth + 1) out.push(`scrolls sideways by ${doc.scrollWidth - doc.clientWidth}px`);
        for (const el of document.querySelectorAll('button, a[href], input:not([type=hidden]), select, textarea')) {
          const name = el.getAttribute('aria-label') || el.innerText || el.labels?.[0]?.innerText || el.querySelector('img')?.alt || el.closest('a')?.innerText;
          if (!name?.trim()) out.push(`control with no name: ${el.outerHTML.slice(0, 80)}`);
          const r = el.getBoundingClientRect();
          if (r.width && (r.right > doc.clientWidth + 1 || r.left < -1) && !el.classList.contains('skip')) out.push(`off screen: ${el.outerHTML.slice(0, 80)}`);
        }
        const ids = [...document.querySelectorAll('[id]')].map((e) => e.id);
        for (const d of new Set(ids.filter((x, i) => ids.indexOf(x) !== i))) out.push(`duplicate id ${d}`);
        for (const a of document.querySelectorAll('a[href^="#"]')) if (!document.getElementById(a.getAttribute('href').slice(1))) out.push(`dead anchor ${a.getAttribute('href')}`);
        if (/undefined|\[object |NaN\b|copys/.test(document.body.innerText)) out.push('odd text on page');
        return { out, links: [...document.querySelectorAll('a[href^="/"]')].map((a) => a.getAttribute('href')) };
      });
      for (const p of found.out) problems.push(`${width} ${u}: ${p}`);
      found.links.forEach((l) => links.add(l));
    }
  }
  for (const l of links) { const r = await page.request.get(base + l); if (r.status() !== 200) problems.push(`broken link ${l} ${r.status()}`); }

  // Buttons
  await page.setViewportSize({ width: 1280, height: 800 });
  const toast = () => page.locator('#toast').innerText();
  const expectToast = async (step, pattern) => {
    try { await page.waitForFunction((p) => new RegExp(p).test(document.querySelector('#toast').innerText), pattern, { timeout: 5000 }); }
    catch { problems.push(`${step}: message was "${await toast()}"`); }
  };
  await go('/');
  const before = await page.locator('button[data-task]').count();
  await page.locator('button[data-task]').first().click();
  await expectToast('tick', 'Marked done');
  await page.locator('#toast button').click();
  await expectToast('undo tick', 'Marked not done');
  await page.waitForTimeout(300);
  if (await page.locator('button[data-task]').count() !== before) problems.push('undo did not restore the item');
  await page.locator('button[data-task]').first().focus();
  await page.keyboard.press('Space');
  await expectToast('tick with keyboard', 'Marked done');
  await page.locator('#toast button').click();
  await expectToast('undo keyboard tick', 'Marked not done');

  await go('/emails');
  const waiting = await page.locator('button[data-to="denied"]').count();
  if (waiting) {
    await page.locator('details[data-key^="email:"] summary').first().click();
    await page.locator('button[data-copy]').first().click();
    await expectToast('copy email', '^Copied');
    await page.locator('button[data-to="denied"]').first().click();
    await expectToast('deny', 'Saved');
    await page.locator('#toast button').click();
    await page.waitForTimeout(600);
    if (await page.locator('button[data-to="denied"]').count() !== waiting) problems.push('undo deny did not restore');
  } else problems.push('no waiting email to test');

  await go('/job?name=Maple%20Ridge');
  await page.locator('button[data-ask]').click();
  await expectToast('ask empty', 'Type your question first');
  await page.locator('#ask').fill('What is due?');
  const [claude] = await Promise.all([page.context().waitForEvent('page'), page.locator('button[data-ask]').click()]);
  await claude.close();
  await expectToast('ask', 'Question copied');
  await page.locator('#ask').fill('half typed');
  await page.waitForTimeout(5500);
  if (await page.locator('#ask').inputValue() !== 'half typed') problems.push('typed question lost on refresh');

  await go('/feedback');
  await page.locator('button[data-feedback]').click();
  await expectToast('feedback empty', 'Type your message first');
  await page.locator('#feedback').fill('Bigger text please');
  const [gmail] = await Promise.all([page.context().waitForEvent('page'), page.locator('button[data-feedback]').click()]);
  if (!gmail.url().startsWith('https://mail.google.com/')) problems.push(`feedback opened ${gmail.url()}`);
  await gmail.close();

  await go('/meetings');
  await page.locator('.search input[name="q"]').fill('truss');
  await page.keyboard.press('Enter');
  await page.waitForURL(/q=truss/);
  await go('/');
  await page.locator('select[name="category"]').selectOption('finished');
  await page.waitForURL(/category=finished/);
  await go('/');
  await page.keyboard.press('Tab');
  if (!(await page.evaluate(() => document.activeElement.classList.contains('skip')))) problems.push('first Tab is not the skip link');

  return { pages: urls.length * 3, links: links.size, problems: [...new Set(problems)], errors: [...new Set(errors)] };
}
