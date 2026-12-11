async (page) => {
  const base = 'http://127.0.0.1:3299', name = encodeURIComponent('Awkward ' + 'W'.repeat(60)), out = {};
  for (const [width, tab] of [[320, ''], [768, ''], [1280, ''], [320, 'actions'], [768, 'calendar']]) {
    await page.setViewportSize({ width, height: 800 });
    await page.goto(`${base}/job?name=${name}&tab=${tab}`);
    out[width + tab] = await page.evaluate(() => {
      document.querySelectorAll('details').forEach((d) => { d.open = true; });
      const w = document.documentElement.clientWidth;
      // the innermost boxes that stick out and are not inside their own scrolling area
      const sticking = [...document.querySelectorAll('body *')].filter((e) => e.getBoundingClientRect().right > w + 1);
      return { over: document.documentElement.scrollWidth - w, who: sticking.filter((e) => !sticking.some((o) => o !== e && e.contains(o))).slice(0, 6).map((e) => `${e.tagName}.${e.className} < ${e.parentElement.tagName}.${e.parentElement.className}`) };
    });
  }
  return out;
}
