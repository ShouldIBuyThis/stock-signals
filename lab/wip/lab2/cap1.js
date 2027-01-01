// 실험실 시안 화면 점검·캡처: node cap1.js <phone|pc|fold|open|dark|save>
const { open } = require(process.env.SP + '/all/lib.js'), K = process.argv[2] || 'phone', O = process.env.SP + '/lab/c/' + K + '/'; require('fs').mkdirSync(O, { recursive: true });
const Z = { phone: { w: 390, h: 844, touch: 1, dpr: 2 }, fold: { w: 344, h: 882, touch: 1, dpr: 2 }, open: { w: 768, h: 900, touch: 1, dpr: 2 }, pc: { w: 1280, h: 900, dpr: 2 }, dark: { w: 390, h: 844, touch: 1, dpr: 2, dk: 1 }, save: { w: 390, h: 844, touch: 1, dpr: 2, fd: 1, cs: 'dark' } }[K];
// 넘침·작은 글자·없어야 할 글자
const chk = `(() => { const out = { over: [], small: [], bad: [] }, W = innerWidth; const walk = r => { for (const e of r.querySelectorAll('*')) { if (e.shadowRoot) walk(e.shadowRoot); const b = e.getBoundingClientRect(); if (!b.width || !b.height) continue; const sc = e.closest('.fl,.tbw,.ov,[style*=overflow]'); if (b.right > W + 1 && !sc && !/^(polyline|path|line|circle|text|g|rect)$/i.test(e.tagName)) out.over.push(e.tagName + '.' + (e.className.baseVal != null ? '' : e.className) + ' ' + Math.round(b.right) + ' ' + (e.textContent || '').slice(0, 18)); const t = [...e.childNodes].filter(n => n.nodeType === 3 && n.data.trim()).map(n => n.data.trim()).join(' '); if (!t) continue; let f = parseFloat(getComputedStyle(e).fontSize); if (e.ownerSVGElement) { const m = e.getScreenCTM(); f *= m ? m.a : 1; } if (f < 11.9) out.small.push(f.toFixed(1) + ' ' + t.slice(0, 20)); if (/undefined|NaN|null|\\[object/.test(t)) out.bad.push(t.slice(0, 60)); if (e.scrollWidth > e.clientWidth + 2 && e.clientWidth && getComputedStyle(e).display !== 'inline' && !sc) out.over.push('clip ' + e.tagName + '.' + e.className + ' ' + t.slice(0, 20)); } }; walk(document.querySelector('.rb-lab')); for (const k in out) out[k] = [out[k].length].concat([...new Set(out[k])].slice(0, 6)); return out; })()`;
(async () => {
  const o = await open(Object.assign({ now: '2027-01-01T20:00:00+09:00' }, Z)), p = o.p; await o.go(); if (Z.dk) { await p.click('#themeBtn'); await p.waitForTimeout(300); }
  await p.click('#tabs [data-tab="help"]'); await p.waitForSelector('#hxRobot', { state: 'attached' });
  await p.evaluate(() => { const d = document.getElementById('hxRobot').closest('details'); d.open = true; d.scrollIntoView(); }); await p.waitForTimeout(3500);
  const C = async n => { const r = await p.evaluate(chk); console.log(K, n, JSON.stringify(r)); await (await p.$('#hxRobot')).screenshot({ path: O + n + '.png' }); };
  const sh = (i, f, a) => p.evaluate(([i, f, a]) => { const r = document.querySelectorAll('.rb-lab>rb-box')[i].shadowRoot; return new Function('r', 'a', f)(r, a); }, [i, f, a]);
  const only = (process.argv[3] || '').split(',').filter(Boolean), on = n => !only.length || only.includes(n);
  await C('1-list');
  if (on('cards')) for (const [id, ks] of [['r3', ['how', 'per', 'reg', 'time', 'num']], ['x4', ['how', 'per', 'reg', 'time', 'num']], ['r1', ['reg', 'num', 'per']], ['dkr', ['per', 'reg', 'num', 'how']], ['e2', ['reg']], ['kd', ['num', 'how']]]) for (const k of ks) {
    await sh(0, `r.querySelector('[data-id="'+a[0]+'"] [data-pk5="'+a[1]+'"]').click()`, [id, k]); await p.waitForTimeout(350); const r = await p.evaluate(chk); console.log(K, id, k, JSON.stringify(r));
    const el = await p.evaluateHandle(id => document.querySelectorAll('.rb-lab>rb-box')[0].shadowRoot.querySelector(`[data-id="${id}"]`), id); await el.screenshot({ path: `${O}2-${id}-${k}.png` }); await sh(0, `r.querySelector('[data-id="'+a[0]+'"] [data-pk5="'+a[1]+'"]').click()`, [id, k]);
  }
  if (on('lab')) { await sh(0, `r.querySelector('.lab0').open=true`); await p.waitForTimeout(200); for (const k of ['all', 'long', 'duel', 'reg', 'al', 'x', 'st']) { await sh(0, `r.querySelector('[data-lab="'+a+'"]').open=true`, k); await p.waitForTimeout(k === 'al' ? 1500 : 500); console.log(K, 'lab', k, JSON.stringify(await p.evaluate(chk))); const el = await p.evaluateHandle(k => document.querySelectorAll('.rb-lab>rb-box')[0].shadowRoot.querySelector(`[data-lab="${k}"]`), k); await el.screenshot({ path: `${O}3-${k}.png` }); } }
  if (on('auto')) {
    await sh(0, `r.querySelector('[data-fw="r3"]').click()`); await p.waitForTimeout(900); await C('4-auto-form'); console.log(K, '저장', await p.evaluate(() => localStorage.getItem('ss-auto')), await p.evaluate(() => localStorage.getItem('ss-paper')));
    await sh(1, `r.querySelector('[data-ok]').click()`); await p.waitForTimeout(150); await sh(1, `r.querySelector('[data-start]').click()`); await p.waitForTimeout(400); await C('5-auto-start'); console.log(K, '시작', await p.evaluate(() => localStorage.getItem('ss-auto')));
    await p.evaluate(() => { const d = JSON.parse(localStorage.getItem('ss-auto')); d.a[0].d0 = 20261224; localStorage.setItem('ss-auto', JSON.stringify(d)); });
    await p.reload({ waitUntil: 'load' }); await p.waitForFunction(() => typeof state !== 'undefined' && state.data); await p.click('#tabs [data-tab="help"]'); await p.waitForSelector('#hxRobot', { state: 'attached' }); await p.evaluate(() => { const d = document.getElementById('hxRobot').closest('details'); d.open = true; d.scrollIntoView(); }); await p.waitForTimeout(2500);
    await p.click('.rb-t [data-t="auto"]'); await p.waitForTimeout(900); await C('6-auto-run');
    await sh(1, `r.querySelector('[data-more0]').click()`); await sh(1, `r.querySelector('[data-pb="r1"]').click()`); await p.waitForTimeout(300); await C('7-auto-more');
    await sh(1, `r.querySelector('[data-ask0]').click()`); await p.waitForTimeout(150); await sh(1, `r.querySelector('[data-stop]').click()`); await p.waitForTimeout(300); console.log(K, '중단', await p.evaluate(() => localStorage.getItem('ss-auto')));
    await p.click('.rb-t [data-t="bots"]'); await p.waitForTimeout(500); await sh(0, `r.querySelector('[data-fw="e1"]').click()`); await p.waitForTimeout(600); await C('8-auto-no');
  }
  if (on('hand')) { await p.click('.rb-t [data-t="hand"]'); await p.waitForTimeout(1500); await C('9-hand'); }
  console.log(K, '오류', JSON.stringify(p.errs)); await o.b.close();
})().catch(e => { console.log(K, 'FAIL', e.message.slice(0, 600)); process.exit(1); });
