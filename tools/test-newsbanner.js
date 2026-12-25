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
  const open = async ({ data = REAL, raw = 200, local = 200, q = '', clock = 0, fg = FGD, wait = 0, cnn = '', ls = null, ...o } = {}) => {
    const c = await b.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, colorScheme: 'dark', ...o }), p = await c.newPage(); p.er = []; p.on('pageerror', e => p.er.push(e.message)); p.rq = []; p.on('request', x => p.rq.push(x.url()));
    if (ls) await p.addInitScript(a => { for (const k in a) localStorage.setItem(k, a[k]); }, ls);
    await p.route('**/*', async r => { const u = r.request().url(); if (/fear_greed\.json/.test(u)) { if (wait) await new Promise(k => setTimeout(k, wait)); return (fg ? r.fulfill({ json: fg, headers: { 'access-control-allow-origin': '*' } }) : r.fulfill({ status: 404, headers: { 'access-control-allow-origin': '*' } })).catch(() => {}); } if (cnn && /^https:\/\/feargreedflow\.com\/api\/fear-greed\/csv$/.test(u)) return r.fulfill({ body: cnn, contentType: 'text/csv', headers: { 'access-control-allow-origin': '*' } }); if (/market_banner\.json/.test(u)) { const s = /^http:\/\/localhost/.test(u) ? local : raw; return s === 200 ? r.fulfill({ json: data, headers: { 'access-control-allow-origin': '*' } }) : r.fulfill({ status: s, body: '' }); } return /^http:\/\/localhost/.test(u) ? r.continue() : r.abort(); });
    if (clock) await p.clock.install();
    await p.goto(base + q); await p.waitForFunction(() => document.querySelector('#nb.nb-on') || !document.getElementById('nb'), null, { timeout: 20000 }); return p;
  };
  const n = p => p.evaluate(() => document.querySelector('.nb-pane:not([inert]) .nb-ctl span')?.textContent), J = [];
  // 화면을 한꺼번에 21개 열면 느린 실행기에서 시간에 기대는 시험(시계 고정·2초 전환·탭 전환 15초)이 밀려 떨어졌다(2026-12-24 실측 15회 중 4회).
  // 동시에 여는 수만 4개로 줄인다 — 판정 기준은 그대로다. (옵션·경제 탭은 혼자 열면 0.2초, 20개와 같이 열면 4초, CI에서는 15초를 넘겼다.)
  let act = 0; const wq = [], Q = f => new Promise((res, rej) => { const go = () => { act++; f().then(res, rej).finally(() => { act--; if (wq.length) wq.shift()(); }); }; act < 4 ? go() : wq.push(go); });
  // 시계 읽기와 고정 사이가 1초 넘게 벌어지면 'Cannot fast-forward to the past'가 난다 — 다시 읽고 고정한다(성공하면 전과 같은 동작).
  const hold = async p => {
    for (let i = 0; ; i++) try { await p.clock.pauseAt(new Date(await p.evaluate(() => Date.now()) + 1000)); break; } catch (e) { if (i > 4 || !/past/.test(e.message)) throw e; }
    // 고정했다는 답이 와도 화면 시계가 더 흐를 수 있다 — CI가 쓰는 Playwright 1.48.2는 화면이 바빠 밀린 시간을 따라잡는 중이면 그 일을 기다리지 않고 pauseAt을 끝낸다.
    // 그 사이 타이머가 터지면 첫 값을 읽은 뒤 게이지가 한 칸 더 넘어간다(2026-12-25 main 점검 실패 4건 · 같은 판으로 재현: 고정 뒤에도 시계가 움직임 24회 중 16회).
    // 실제 0.1초 간격으로 세 번 연달아 같은 시각이 나올 때까지 기다린다(다 멈춘 뒤에는 runFor만 시계를 움직인다). 판정 기준은 그대로다.
    for (let a = await p.evaluate(() => Date.now()), same = 0, i = 0; same < 3 && i < 100; i++) { await new Promise(k => setTimeout(k, 100)); const b = await p.evaluate(() => Date.now()); same = b === a ? same + 1 : 0; a = b; }
  };
  J.push(Q(async () => { let p = await open({ data: THREE, clock: 1 }); await hold(p);      // 느린 서버에서 실제 시간이 섞이지 않게 시계를 세운다
    await p.tap('#nb [data-t=m]'); const s = [await n(p)]; for (let i = 0; i < 4; i++) { await p.clock.runFor(5600); s.push(await n(p)); } ok('5초마다 1→2→3→1', s.join() === '1/3,2/3,3/3,1/3,2/3', s.join());
    await p.tap('.nb-m [data-a=stop]'); const at = +(await n(p))[0], w = k => `${(at + k + 2) % 3 + 1}/3`; await p.clock.runFor(15000); ok('일시정지', await n(p) === w(0), await n(p));
    await p.tap('.nb-m [data-a=next]'); ok('다음', await n(p) === w(1), await n(p)); await p.tap('.nb-m [data-a=prev]'); await p.tap('.nb-m [data-a=prev]'); ok('이전', await n(p) === w(-1), await n(p));
    await p.evaluate(() => { const e = document.querySelector('.nb-m .nb-list a'), t = x => new Touch({ identifier: 1, target: e, clientX: x, clientY: 9 }), f = (k, x) => e.dispatchEvent(new TouchEvent(k, { bubbles: true, touches: k === 'touchend' ? [] : [t(x)], changedTouches: [t(x)] })); f('touchstart', 200); f('touchend', 120); }); ok('왼쪽 밀기 = 다음', await n(p) === w(0), await n(p));
    ok('화면 오류 없음', !p.er.length, p.er.join()); }));
  J.push(Q(async () => { const p = await open(); const vis = () => p.evaluate(() => document.getElementById('nb').offsetHeight > 0); ok('테마랭킹에서 보임', await vis());
    for (const t of ['all', 'help', 'econ']) { await p.click(`#tabs [data-tab=${t}]`); ok(`${t} 탭에서는 숨김`, !await vis()); } await p.click('#tabs [data-tab=theme]'); ok('돌아오면 다시 보임', await vis());
    await p.evaluate(() => document.querySelectorAll('.nb-tabs button')[1].click()); await p.waitForTimeout(900); ok('숨긴 칸 글자가 비치지 않음', await p.evaluate(() => ![...document.querySelectorAll('.nb-pane[inert] *')].some(x => x.checkVisibility({ opacityProperty: true, visibilityProperty: true })))); }));
  J.push(Q(async () => { const p = await open({ data: NONE }); ok('기준 넘는 뉴스가 없는 날', /평소보다 크게 늘어난 뉴스가 없어요/.test(await p.innerText('#nb')) && !await p.locator('#nb .nb-ctl').count()); }));
  J.push(Q(async () => { const p = await open({ raw: 500, fg: null }); ok('main 자료 실패 → 배포본', /높음|보통|주의|낮음/.test(await p.innerText('#nb'))); }));
  J.push(Q(async () => { const p = await open({ raw: 500, local: 404 }); ok('둘 다 실패 → 자리 제거, 나머지 화면 정상', !await p.locator('#nb').count() && await p.locator('#main .mu-sig').first().waitFor({ state: 'visible', timeout: 15000 }).then(() => true, () => false) && !p.er.length, p.er.join()); }));
  J.push(Q(async () => { const p = await open({ data: { ...REAL, spread: undefined } }); ok('자료가 모자라면 자리 제거', !await p.locator('#nb').count()); }));
  /* 네 지표 게이지(2026-12-24): 2초 전환 · 누르면 멈춤 · 옆으로 밀기 · CNN은 브라우저가 직접 · 실패한 지표만 회색 · 자료가 없으면 예전 게이지 · 늦게 와도 끼워 넣음 */
  const G = p => p.evaluate(() => [document.querySelector('#nb .g4-n>.on')?.textContent, document.querySelector('#nb .g4-mini text')?.textContent, document.querySelector('#nb .g4-src>.on')?.textContent].join(' ')), four = ['비트코인 13', '미국(CNN) 49', '나스닥 44', '세계 긴장도 ' + REAL.gpr.p];
  J.push(Q(async () => { const p = await open({ clock: 1 }); await hold(p); let s = [await G(p)]; for (let i = 0; i < 8; i++) { await p.clock.runFor(2000); await p.clock.runFor(0); s.push(await G(p)); }
    const at = four.findIndex(x => s[0].startsWith(x.split(' ')[0])), nm = s.map(x => x.split(' ')[0]); ok('게이지 2초마다 네 지표 순환', nm.every((x, i) => four[(at + i) % 4].startsWith(x)), s.join(' | '));
    await p.tap('#nb .g4-mini'); await p.clock.runFor(1000); const a = await G(p); await p.clock.runFor(5000); ok('게이지 누르면 멈춤', a === await G(p) && four.some(x => a.startsWith(x)), a); await p.tap('#nb .g4-mini'); await p.clock.runFor(2100); ok('다시 누르면 움직임', a.split(' ')[0] !== (await G(p)).split(' ')[0]); ok('게이지 화면 오류 없음', !p.er.length, p.er.join()); }));
  const slide = (p, sel, dx) => p.evaluate(([sel, dx]) => { const e = document.querySelector(sel), t = x => new Touch({ identifier: 1, target: e, clientX: x, clientY: 9 }), f = (k, x) => e.dispatchEvent(new TouchEvent(k, { bubbles: true, touches: k === 'touchend' ? [] : [t(x)], changedTouches: [t(x)] })); f('touchstart', 200); f('touchmove', 200 + dx); f('touchend', 200 + dx); }, [sel, dx]);
  J.push(Q(async () => { const p = await open({ clock: 1 }); await hold(p); const at = async () => { const x = (await G(p)).split(' ')[0]; return four.findIndex(y => y.startsWith(x)); }, a = await at(), w = await n(p); await slide(p, '#nb .g4-mini', -70); await p.clock.runFor(600); const c = await at(); ok('게이지 왼쪽 밀기 = 다음 · 뉴스는 그대로', c === (a + 1) % 4 && await n(p) === w, `${a}→${c}`);
    await p.clock.runFor(4000); ok('민 뒤 5초는 머묾', await at() === c); await p.clock.runFor(1000); ok('그 뒤 다시 저절로', await at() === (c + 1) % 4); await slide(p, '#nb .g4-mini', 70); ok('오른쪽 밀기 = 이전', await at() === c); }));
  J.push(Q(async () => { const day = i => new Date(Date.now() - i * 864e5).toISOString().slice(0, 10), d = JSON.parse(JSON.stringify(FGD)); d.items.cnn = { ...d.items.cnn, ok: false, d: day(9) }; const p = await open({ fg: d, cnn: 'date,value,rating\n' + Array.from({ length: 60 }, (_, i) => `${day(60 - i)},61.4,Greed`).join('\n') });
    await p.waitForFunction(() => /^CNN/.test(document.querySelectorAll('#nb .g4-src>span')[1].textContent), null, { timeout: 5000 }).catch(() => {}); const t = await p.evaluate(() => ['.g4-src', '.g4-g'].map(q => document.querySelectorAll(`#nb ${q}>span`)[1].textContent)); ok('CNN은 브라우저가 받은 값으로 바뀜', /^CNN/.test(t[0]) && /^Greed/.test(t[1]), t.join(' | '));
    await p.click('#tabs [data-tab=econ]'); await p.waitForSelector('#ecTab .fg svg text', { timeout: 15000 }); await p.waitForSelector('#dk-c3', { timeout: 15000 }); const e = await p.evaluate(() => [document.querySelector('#ecTab .fg').offsetHeight, document.querySelectorAll('#ecDash details[open]').length, document.querySelectorAll('#ecDash .oe-val').length]); ok('옵션·경제 게이지 카드 135px 이하 · 과거 검증은 접힘', e[0] > 60 && e[0] <= 135 && !e[1] && !e[2] && !p.er.length, e.join() + p.er.join()); }));
  J.push(Q(async () => { const d = JSON.parse(JSON.stringify(FGD)); d.items.cnn.ok = false; delete d.items.ndx; const p = await open({ fg: d }); const t = await p.evaluate(() => [...document.querySelectorAll('#nb .g4-src>span')].map(x => x.textContent)); ok('실패한 지표만 마지막 날짜 · 없는 지표는 뺌', t.length === 3 && !/마지막/.test(t[0]) && /^마지막 CNN/.test(t[1]), t.join(' | ')); }));
  J.push(Q(async () => { const p = await open({ fg: null }); ok('자료가 없으면 세계 긴장도 게이지만', !await p.locator('#nb .g4-mini').count() && await p.locator('#nb .nb-gauge').count() === 1); }));
  // 게이지 자료를 일부러 9초 늦게 준다(배너는 2.5초만 기다리고 먼저 뜬다). 4초로는 느린 실행기에서 배너보다 먼저 와 '늦게 온 자료' 상황이 만들어지지 않았다.
  J.push(Q(async () => { const p = await open({ wait: 9000 }); const h = await p.evaluate(() => [document.getElementById('nb').offsetHeight, document.querySelectorAll('#nb .g4-mini').length]); await p.waitForSelector('#nb .g4-mini', { timeout: 20000 }); await p.waitForTimeout(100); const k = await p.evaluate(() => document.getElementById('nb').offsetHeight); ok(`늦게 온 자료도 끼워 넣음 · 높이 ${h[0]}→${k}`, !h[1] && Math.abs(h[0] - k) <= 1 && !p.er.length, p.er.join()); }));
  for (const [w, lang] of [[344, 'ko'], [384, 'ko'], [386, 'ko'], [390, 'ko'], [690, 'ko'], [1280, 'ko'], [344, 'en'], [390, 'en'], [1280, 'en']]) J.push(Q(async () => {
    const p = await open({ viewport: { width: w, height: 844 }, deviceScaleFactor: SHOT ? 2 : 1, q: lang === 'en' ? '?lang=en' : '' }); if (lang === 'en') await p.waitForTimeout(2600);
    const m = () => p.evaluate(() => { const e = document.getElementById('nb'), q = e.querySelector('.nb-pane:not([inert])'); return { h: e.offsetHeight, over: document.documentElement.scrollWidth - innerWidth, cut: [...q.querySelectorAll('.nb-stat>*,.nb-sub p,.nb-as')].filter(x => x.scrollWidth > x.clientWidth + 1 && getComputedStyle(x).display !== 'inline').map(x => x.textContent), out: [...e.querySelectorAll('.nb-top>*,.nb-pane:not([inert]) .nb-stat>*')].filter(x => x.getBoundingClientRect().right > e.getBoundingClientRect().right).length, ko: /[가-힣]/.test(e.innerText) }; });
    const a = await m(); if (SHOT) await p.screenshot({ path: `${SHOT}/site-${w}-${lang}-g.png` }); await p.tap('#nb [data-t=m]'); const d = await m(); if (SHOT) await p.screenshot({ path: `${SHOT}/site-${w}-${lang}-m.png` });
    ok(`${w}px ${lang} 높이 ${a.h}/${d.h} · 넘침·잘림 없음`, a.h === d.h && a.over <= 0 && !a.cut.length && !d.cut.length && !a.out && !d.out && (lang === 'ko' || !a.ko && !d.ko) && !p.er.length, JSON.stringify([a, d, p.er])); }));
  /* 국방부 현금지출은 옵션·경제의 '지정학·뉴스' 칸에만 있다(2026-12-26). 첫 화면에는 초보자·전문가·영어 어디에도 줄이 없고 자료도 받지 않는다. 칸 안의 시험은 test-fin-ui.js. */
  for (const [w, mode, q] of [[390, 'beginner', ''], [344, 'pro', ''], [390, 'pro', ''], [1280, 'pro', ''], [390, 'pro', '?lang=en']]) J.push(Q(async () => {
    const p = await open({ data: THREE, ls: { id_mode: mode }, viewport: { width: w, height: 844 }, q }); await p.waitForTimeout(q ? 2600 : 1500);
    const t = await p.evaluate(() => [document.querySelectorAll('.nb-more,.nb-dt,.nbd').length, /국방|현금지출|관측용/.test(document.getElementById('main').innerText)]), lazy = p.rq.filter(u => /nb-detail\.js|dod_react\.json|liquidity\.json/.test(u)).length;
    ok(`${w}px ${mode}${q} 첫 화면에 국방부 지출 없음 · 자료 요청 0`, !t[0] && !t[1] && !lazy && !p.er.length, JSON.stringify([t, lazy, p.er])); }));
  await Promise.all(J); await b.close(); srv.close(); console.log(bad ? `실패 ${bad}` : '모두 통과'); process.exit(bad ? 1 : 0);
})();
