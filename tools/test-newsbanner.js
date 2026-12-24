// 첫 화면 뉴스 배너 시험 — 실제 index.html에 넣은 상태. 외부 요청은 모두 막고 자료만 로컬 파일로 준다.
// 사용: node tools/test-newsbanner.js [--shot 폴더]
const { chromium } = require('playwright'), http = require('http'), fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '..'), SHOT = process.argv.includes('--shot') ? process.argv[process.argv.indexOf('--shot') + 1] : null;
const REAL = JSON.parse(fs.readFileSync(ROOT + '/backtest/market_banner.json', 'utf8')), it = (n, i) => ({ name: n, x: 5 - i, n: 100, usual: 20, outlets: 50, title: 'Real title ' + i, url: 'https://example.com/' + i });
const THREE = { ...REAL, news: { date: '2026-12-22', g: ['가', '나', '다'].map(it), m: ['라', '마', '바'].map(it) } }, NONE = { ...REAL, news: { date: '2026-12-19', g: [], m: [] } };
const FGD = { made: '', items: Object.fromEntries([['btc', 13, 'Extreme Fear'], ['cnn', 48.7, 'Neutral'], ['ndx', 44, 'Fear']].map(([k, v, name]) => [k, { v, name, d: new Date().toISOString().slice(0, 10), d1: 40, w1: 30, m1: 20, ok: true }])) };
let bad = 0; const ok = (n, c, x = '') => { if (!c) bad++; console.log(c ? '통과' : '실패', n, c ? '' : x); };
(async () => {
  const srv = http.createServer((q, r) => { const f = path.join(ROOT, decodeURIComponent(q.url.split('?')[0])); fs.readFile(f, (e, b) => { r.writeHead(e ? 404 : 200, { 'content-type': /\.js$/.test(f) ? 'text/javascript' : /\.json$/.test(f) ? 'application/json' : 'text/html; charset=utf-8' }); r.end(e ? '' : b); }); }).listen(0);
  const base = `http://localhost:${srv.address().port}/index.html`, b = await chromium.launch();
  const open = async ({ data = REAL, raw = 200, local = 200, q = '', clock = 0, fg = FGD, wait = 0, ...o } = {}) => {
    const c = await b.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, colorScheme: 'dark', ...o }), p = await c.newPage(); p.er = []; p.on('pageerror', e => p.er.push(e.message));
    await p.route('**/*', async r => { const u = r.request().url(); if (/fear_greed\.json/.test(u)) { if (wait) await new Promise(k => setTimeout(k, wait)); return (fg ? r.fulfill({ json: fg, headers: { 'access-control-allow-origin': '*' } }) : r.fulfill({ status: 404, headers: { 'access-control-allow-origin': '*' } })).catch(() => {}); } if (/market_banner\.json/.test(u)) { const s = /^http:\/\/localhost/.test(u) ? local : raw; return s === 200 ? r.fulfill({ json: data, headers: { 'access-control-allow-origin': '*' } }) : r.fulfill({ status: s, body: '' }); } return /^http:\/\/localhost/.test(u) ? r.continue() : r.abort(); });
    if (clock) await p.clock.install();
    await p.goto(base + q); await p.waitForFunction(() => document.querySelector('#nb.nb-on') || !document.getElementById('nb'), null, { timeout: 20000 }); return p;
  };
  const n = p => p.evaluate(() => document.querySelector('.nb-pane:not([inert]) .nb-ctl span')?.textContent), J = [];
  J.push((async () => { let p = await open({ data: THREE, clock: 1 }); await p.clock.pauseAt(new Date(await p.evaluate(() => Date.now()) + 1000));      // 느린 서버에서 실제 시간이 섞이지 않게 시계를 세운다
    await p.tap('#nb [data-t=m]'); const s = [await n(p)]; for (let i = 0; i < 4; i++) { await p.clock.runFor(5600); s.push(await n(p)); } ok('5초마다 1→2→3→1', s.join() === '1/3,2/3,3/3,1/3,2/3', s.join());
    await p.tap('.nb-m [data-a=stop]'); const at = +(await n(p))[0], w = k => `${(at + k + 2) % 3 + 1}/3`; await p.clock.runFor(15000); ok('일시정지', await n(p) === w(0), await n(p));
    await p.tap('.nb-m [data-a=next]'); ok('다음', await n(p) === w(1), await n(p)); await p.tap('.nb-m [data-a=prev]'); await p.tap('.nb-m [data-a=prev]'); ok('이전', await n(p) === w(-1), await n(p));
    await p.evaluate(() => { const e = document.querySelector('.nb-m .nb-list a'), t = x => new Touch({ identifier: 1, target: e, clientX: x, clientY: 9 }), f = (k, x) => e.dispatchEvent(new TouchEvent(k, { bubbles: true, touches: k === 'touchend' ? [] : [t(x)], changedTouches: [t(x)] })); f('touchstart', 200); f('touchend', 120); }); ok('왼쪽 밀기 = 다음', await n(p) === w(0), await n(p));
    ok('화면 오류 없음', !p.er.length, p.er.join()); })());
  J.push((async () => { const p = await open(); const vis = () => p.evaluate(() => document.getElementById('nb').offsetHeight > 0); ok('테마랭킹에서 보임', await vis());
    for (const t of ['all', 'help', 'econ']) { await p.click(`#tabs [data-tab=${t}]`); ok(`${t} 탭에서는 숨김`, !await vis()); } await p.click('#tabs [data-tab=theme]'); ok('돌아오면 다시 보임', await vis()); })());
  J.push((async () => { const p = await open({ data: NONE }); ok('기준 넘는 뉴스가 없는 날', /평소보다 크게 늘어난 뉴스가 없어요/.test(await p.innerText('#nb')) && !await p.locator('#nb .nb-ctl').count()); })());
  J.push((async () => { const p = await open({ raw: 500, fg: null }); ok('main 자료 실패 → 배포본', /높음|보통|주의|낮음/.test(await p.innerText('#nb'))); })());
  J.push((async () => { const p = await open({ raw: 500, local: 404 }); ok('둘 다 실패 → 자리 제거, 나머지 화면 정상', !await p.locator('#nb').count() && await p.locator('.strip').first().isVisible() && !p.er.length, p.er.join()); })());
  J.push((async () => { const p = await open({ data: { ...REAL, spread: undefined } }); ok('자료가 모자라면 자리 제거', !await p.locator('#nb').count()); })());
  /* 네 지표 게이지(2026-12-24): 1초 전환 · 누르면 멈춤 · 실패한 지표만 회색 · 자료가 없으면 예전 게이지 · 늦게 와도 끼워 넣음 */
  const G = p => p.evaluate(() => [document.querySelector('#nb .g4-n>.on')?.textContent, document.querySelector('#nb .g4-mini text')?.textContent, document.querySelector('#nb .g4-src>.on')?.textContent].join(' ')), four = ['비트코인 13', '미국(CNN) 49', '나스닥 44', '세계 긴장도 ' + REAL.gpr.p];
  J.push((async () => { const p = await open({ clock: 1 }); await p.clock.pauseAt(new Date(await p.evaluate(() => Date.now()) + 1000)); let s = [await G(p)]; for (let i = 0; i < 8; i++) { await p.clock.runFor(1000); await p.clock.runFor(0); s.push(await G(p)); }
    const at = four.findIndex(x => s[0].startsWith(x.split(' ')[0])), nm = s.map(x => x.split(' ')[0]); ok('게이지 1초마다 네 지표 순환', nm.every((x, i) => four[(at + i) % 4].startsWith(x)), s.join(' | '));
    await p.tap('#nb .g4-mini'); await p.clock.runFor(700); const a = await G(p); await p.clock.runFor(5000); ok('게이지 누르면 멈춤', a === await G(p) && four.some(x => a.startsWith(x)), a); await p.tap('#nb .g4-mini'); await p.clock.runFor(1100); ok('다시 누르면 움직임', a.split(' ')[0] !== (await G(p)).split(' ')[0]); ok('게이지 화면 오류 없음', !p.er.length, p.er.join()); })());
  J.push((async () => { const d = JSON.parse(JSON.stringify(FGD)); d.items.cnn.ok = false; delete d.items.ndx; const p = await open({ fg: d }); const t = await p.evaluate(() => [...document.querySelectorAll('#nb .g4-src>span')].map(x => x.textContent)); ok('실패한 지표만 마지막 날짜 · 없는 지표는 뺌', t.length === 3 && !/마지막/.test(t[0]) && /^마지막 CNN/.test(t[1]), t.join(' | ')); })());
  J.push((async () => { const p = await open({ fg: null }); ok('자료가 없으면 세계 긴장도 게이지만', !await p.locator('#nb .g4-mini').count() && await p.locator('#nb .nb-gauge').count() === 1); })());
  J.push((async () => { const p = await open({ wait: 4000 }); const h = await p.evaluate(() => [document.getElementById('nb').offsetHeight, document.querySelectorAll('#nb .g4-mini').length]); await p.waitForSelector('#nb .g4-mini', { timeout: 9000 }); await p.waitForTimeout(100); const k = await p.evaluate(() => document.getElementById('nb').offsetHeight); ok(`늦게 온 자료도 끼워 넣음 · 높이 ${h[0]}→${k}`, !h[1] && Math.abs(h[0] - k) <= 1 && !p.er.length, p.er.join()); })());
  for (const [w, lang] of [[344, 'ko'], [384, 'ko'], [386, 'ko'], [390, 'ko'], [690, 'ko'], [1280, 'ko'], [344, 'en'], [390, 'en'], [1280, 'en']]) J.push((async () => {
    const p = await open({ viewport: { width: w, height: 844 }, deviceScaleFactor: SHOT ? 2 : 1, q: lang === 'en' ? '?lang=en' : '' }); if (lang === 'en') await p.waitForTimeout(2600);
    const m = () => p.evaluate(() => { const e = document.getElementById('nb'), q = e.querySelector('.nb-pane:not([inert])'); return { h: e.offsetHeight, over: document.documentElement.scrollWidth - innerWidth, cut: [...q.querySelectorAll('.nb-stat>*,.nb-sub p,.nb-as')].filter(x => x.scrollWidth > x.clientWidth + 1 && getComputedStyle(x).display !== 'inline').map(x => x.textContent), out: [...e.querySelectorAll('.nb-top>*,.nb-pane:not([inert]) .nb-stat>*')].filter(x => x.getBoundingClientRect().right > e.getBoundingClientRect().right).length, ko: /[가-힣]/.test(e.innerText) }; });
    const a = await m(); if (SHOT) await p.screenshot({ path: `${SHOT}/site-${w}-${lang}-g.png` }); await p.tap('#nb [data-t=m]'); const d = await m(); if (SHOT) await p.screenshot({ path: `${SHOT}/site-${w}-${lang}-m.png` });
    ok(`${w}px ${lang} 높이 ${a.h}/${d.h} · 넘침·잘림 없음`, a.h === d.h && a.over <= 0 && !a.cut.length && !d.cut.length && !a.out && !d.out && (lang === 'ko' || !a.ko && !d.ko) && !p.er.length, JSON.stringify([a, d, p.er])); })());
  await Promise.all(J); await b.close(); srv.close(); console.log(bad ? `실패 ${bad}` : '모두 통과'); process.exit(bad ? 1 : 0);
})();
