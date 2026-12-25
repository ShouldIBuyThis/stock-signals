// 시안 검수 — node check.js <스크린샷 폴더>  (외부 요청 없음 · file:// 로 연다)
const { chromium } = require('playwright'), path = require('path');
const OUT = process.argv[2] || '.', URL = 'file://' + path.join(__dirname, 'index.html');
const V = [['fold', 344, 882], ['phone', 390, 844], ['foldopen', 690, 829], ['pc', 1280, 800]];
const sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  const br = await chromium.launch(); const rows = [];
  for (const [name, w, h] of V) for (const dark of (name === 'phone' || name === 'pc') ? [0, 1] : [0]) {
    const cx = await br.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 2 }); const p = await cx.newPage();
    const reqs = [], errs = []; p.on('request', r => reqs.push(r.url().split('/').pop())); p.on('pageerror', e => errs.push(String(e))); p.on('console', m => m.type() === 'error' && errs.push(m.text()));
    await p.route('**/*', r => r.request().url().startsWith('file://') ? r.continue() : r.abort());
    await p.goto(URL); if (dark) await p.click('#th');
    const tag = name + (dark ? '-dark' : '');
    const L = await p.evaluate(() => { const c = [...document.querySelectorAll('.hvl-c')], top = c[0].getBoundingClientRect().top;
      return { cards: c.length, cols: c.filter(x => Math.abs(x.getBoundingClientRect().top - top) < 2).length, over: document.documentElement.scrollWidth - innerWidth,
        cut: c.filter(x => { const t = x.querySelector('.hvl-t'); return t.scrollWidth > t.clientWidth; }).length, cutD: c.filter(x => { const t = x.querySelector('.hvl-d'); return t.scrollWidth > t.clientWidth; }).length,
        t1: c[0].querySelector('.hvl-tm').textContent, plays: c[0].querySelectorAll('.hvl-pl').length }; });
    const before = reqs.join(',');
    if (name !== 'foldopen') await p.screenshot({ path: `${OUT}/list-${tag}.png`, fullPage: true });
    await p.click('[data-hv="1"]'); await p.waitForSelector('.hvp-ix'); await sleep(900);
    const geo = () => p.evaluate(() => { const R = e => e.getBoundingClientRect(), st = R(document.querySelector('.hvp-stage')), pg = R(document.querySelector('.hvp-page')), sp = document.querySelector('.hvp-spot'), s = R(sp), hd = document.querySelector('.hvp-hand'), hr = R(hd);
      return { ix: document.querySelector('.hvp-ix').textContent, ck: document.querySelector('.hvp-ck').textContent, stage: [Math.round(st.width), Math.round(st.height)],
        gapL: Math.round(pg.left - st.left), gapR: Math.round(st.right - pg.right), spotOn: +getComputedStyle(sp).opacity > .5, spotIn: s.left >= st.left - 1 && s.right <= st.right + 1 && s.top >= st.top - 1 && s.bottom <= st.bottom + 1,
        handOn: +getComputedStyle(hd).opacity > .5, handIn: hr.left >= st.left && hr.right <= st.right + 8 && hr.top >= st.top && hr.bottom <= st.bottom + 8,
        capLines: Math.round(document.querySelector('.hvp-cap').scrollHeight / parseFloat(getComputedStyle(document.querySelector('.hvp-cap')).lineHeight)), capFits: document.querySelector('.hvp-cap').scrollHeight <= document.querySelector('.hvp-cap').clientHeight + 1,
        over: document.documentElement.scrollWidth - innerWidth, ctl: Math.round(R(document.querySelector('.hvp-ctl')).bottom - innerHeight), jpm: document.querySelector('.hvp-page [data-tk=JPM]').open, amat: document.querySelector('.hvp-page [data-tk=AMAT]').open }; });
    const g1 = await geo();
    await p.click('[data-a=pp]'); const c1 = (await geo()).ck; await sleep(700); const paused = (await geo()).ck === c1; await p.click('[data-a=pp]');
    await p.click('.hvp-sg[data-go="2"]'); await sleep(1500); const g3a = await geo(); await sleep(2800); const g3 = await geo(); await p.screenshot({ path: `${OUT}/play-${tag}.png` });
    await p.click('.hvp-sg[data-go="3"]'); await sleep(1100); const g4 = await geo(); if (name === 'phone' || name === 'pc') await p.screenshot({ path: `${OUT}/play4-${tag}.png` });
    let g6 = null, endTxt = '', next = '';
    if (!dark) { await p.click('.hvp-sg[data-go="5"]'); await sleep(5000); g6 = await geo(); await p.waitForSelector('.hvp-end:not([hidden])', { timeout: 9000 }); endTxt = await p.textContent('.hvp-ec');
      if (name === 'phone') await p.screenshot({ path: `${OUT}/end-${tag}.png` });
      await p.click('[data-a=nx]'); await sleep(500); next = await p.textContent('.hvp-ix') + ' | ' + (await p.evaluate(() => { var b = document.querySelector('.hvp-ec b'); return b ? b.textContent : '재생 시작(장면 있음)'; })); /* 다음 편(STEP 02)에 장면이 생겨서 '준비 중' 카드 대신 바로 재생된다 */ await p.keyboard.press('Escape'); await sleep(200); }
    else await p.click('[data-a=x]');
    const closed = await p.evaluate(() => !document.querySelector('.hvp') && document.documentElement.style.overflow !== 'hidden');
    rows.push({ tag, L, lazy: !/hv-player|hv-s01/.test(before) && /hv-player\.js/.test(reqs.join(',')) && /hv-s01\.js/.test(reqs.join(',')), g1, paused, g3a, g3, g4, g6, endTxt, next, closed, errs });
    await cx.close();
  }
  await br.close();
  for (const r of rows) { console.log('\n== ' + r.tag, JSON.stringify(r.L), 'lazy', r.lazy, 'paused', r.paused, 'closed', r.closed, 'errs', r.errs.length ? r.errs.slice(0, 2) : 0);
    for (const k of ['g1', 'g3a', 'g3', 'g4', 'g6']) if (r[k]) console.log(' ', k, JSON.stringify(r[k])); if (r.endTxt) console.log('  end:', r.endTxt.slice(0, 120), '| next:', r.next); }
})().catch(e => { console.error(String(e).slice(0, 600)); process.exit(1); });
