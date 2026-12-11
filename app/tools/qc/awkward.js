async (page) => {
  const base = 'http://127.0.0.1:3299', out = [], dialogs = [];
  page.on('dialog', (d) => { dialogs.push(d.message()); d.dismiss(); });
  const name = encodeURIComponent('Awkward ' + 'W'.repeat(60));
  const urls = ['/', '/calendar', '/meetings', '/emails', '/settings', `/job?name=${name}`, `/job?name=${name}&tab=actions`, `/job?name=${name}&tab=calendar`,
    `/note?rel=${encodeURIComponent('Jobs/Active/Awkward ' + 'W'.repeat(60) + '/Logs/2026-12-11 0900 - Meeting - Odd.md')}`, `/note?rel=${encodeURIComponent('Calendar/2026-12-11 Awkward.md')}`];
  for (const width of [320, 768, 1280]) {
    await page.setViewportSize({ width, height: 800 });
    for (const u of urls) {
      const r = await page.goto(base + u);
      const over = await page.evaluate(() => { document.querySelectorAll('details').forEach((d) => { d.open = true; }); return document.documentElement.scrollWidth - document.documentElement.clientWidth; });
      if (r.status() !== 200 || over > 1) out.push(`${width} ${u.slice(0, 40)} status ${r.status()} sideways ${over}px`);
    }
  }
  return { checked: urls.length * 3, out, dialogs };
}
