const { open } = require(process.env.SP + '/all/lib.js'), fs = require('fs'), M = process.env.SP + '/mk3/';
(async () => {
  const [what, theme, w, t, old] = process.argv.slice(2), o = await open({ w: +w || 390, h: what === 'po' ? 2300 : 900, dpr: 2, now: '2027-01-02T02:00:00Z', ls: {} }), p = o.p, tag = `${what}_${theme}_${w}${t ? '_' + t : ''}${old ? '_old' : ''}`;
  if (!old) for (const f of ['paper-ui.js', 'weekly-brief.js', 'wr-2027-01-02.json']) await o.c.route(u => u.pathname.endsWith('/' + f), r => r.fulfill({ status: 200, headers: { 'access-control-allow-origin': '*' }, contentType: f.endsWith('js') ? 'text/javascript' : 'application/json', body: fs.readFileSync(M + f) }));
  await o.go(''); if (theme === 'dark') await p.click('#themeBtn'); await p.waitForTimeout(600);
  if (what === 'po') {
    await p.evaluate(() => poLoad()); await p.evaluate(x => PAPER.open(x), t); await p.waitForTimeout(700); await p.click('[data-po-p="P6"]'); await p.fill('[data-po-in="won"]', '5000000'); if (!old) await p.click('[data-po-m="zn"]'); await p.waitForTimeout(400);
    const r = await p.evaluate(() => { const d = document.querySelector('.po-d'), a = d.getBoundingClientRect(), e = document.querySelector('[data-po-cp]') || document.querySelector('.po-ld'), b = e.getBoundingClientRect(); return { x: a.x, y: a.y, width: a.width, height: b.bottom - a.y + 14, sw: d.scrollWidth, cw: d.clientWidth, t: document.querySelector('.po-d').innerText.replace(/\n+/g, ' | ').slice(0, 1700) }; });
    console.log(tag, r.sw, r.cw, r.t); delete r.sw; delete r.cw; delete r.t; await p.screenshot({ path: M + tag + '.png', clip: r });
  } else {
    await p.evaluate(() => { const b = [...document.querySelectorAll('[data-wr]')].find(x => /^open/.test(x.dataset.wr)); window.__b = !!b; }); await p.evaluate(async () => { if (typeof wrLoad === 'function') await wrLoad(); }); await p.waitForTimeout(500);
    await p.evaluate(() => WR.open()); await p.waitForTimeout(1500); const bot = await p.$('#wrDlg [data-wr="tab:bot"]'); if (bot) await bot.click(); await p.waitForTimeout(500); await p.click('#wrDlg [data-wr="lab:stop"]'); await p.waitForTimeout(500);
    const el = await p.evaluateHandle(() => [...document.querySelectorAll('#wrDlg .wb-case')].pop()); await el.scrollIntoViewIfNeeded(); console.log(tag, await el.evaluate(e => e.innerText.replace(/\n+/g, ' | ')), await el.evaluate(e => [e.scrollWidth, e.clientWidth].join('/'))); await el.screenshot({ path: M + tag + '.png' });
  }
  console.log('오류', p.errs.length, p.errs.slice(0, 3)); await o.b.close();
})().catch(e => { console.error('실패', e.message.slice(0, 400)); process.exit(1); });
