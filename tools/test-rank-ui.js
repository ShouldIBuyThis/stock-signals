/* 전체순위 카드·실적 캘린더 화면 회귀 시험 — 표시만 본다(산식은 읽지도 바꾸지도 않는다). 사용: (저장소 루트에서) node tools/test-rank-ui.js
   신호나 실적 일정이 하나도 없는 날도 통과해야 한다. 외부 주소는 전부 끊고 저장소 파일만 쓴다. */
const http = require('http'), fs = require('fs'), path = require('path'), PW = require('playwright'), ROOT = path.join(__dirname, '..');
const TY = { html: 'text/html', js: 'text/javascript', json: 'application/json', css: 'text/css', svg: 'image/svg+xml' };
let bad = 0; const ok = (n, c, x = '') => { if (!c) bad++; console.log(c ? '통과' : '실패', n, x); };
(async () => {
  const srv = http.createServer((q, r) => fs.readFile(path.join(ROOT, decodeURIComponent(q.url.split('?')[0]).replace(/\.\./g, '')), (e, b) => { if (e) { r.writeHead(404); return r.end(); } r.writeHead(200, { 'content-type': TY[path.extname(q.url.split('?')[0]).slice(1)] || 'application/octet-stream' }); r.end(b); }));
  await new Promise(r => srv.listen(0, r)); const base = `http://localhost:${srv.address().port}/index.html`, b = await PW[process.env.BROWSER || 'chromium'].launch();
  const open = async (w, o = {}) => {
    const c = await b.newContext({ viewport: { width: w, height: 844 } }), p = await c.newPage(); p.er = []; p.on('pageerror', e => { if (!/^ResizeObserver loop/.test(e.message)) p.er.push(e.message); });
    await p.route('**/*', async r => { const u = r.request().url(), m = u.match(/raw\.githubusercontent\.com\/[^/]+\/[^/]+\/main\/([^?]*)/); if (m && fs.existsSync(path.join(ROOT, m[1]))) return r.fulfill({ path: path.join(ROOT, m[1]), headers: { 'access-control-allow-origin': '*' } }); return /^http:\/\/localhost/.test(u) ? r.continue() : r.abort(); });
    if (o.at) await p.addInitScript(t => { const O = Date, T = new O(t).getTime(); window.Date = class extends O { constructor(...a) { a.length ? super(...a) : super(T); } static now() { return T; } }; }, o.at);
    await p.goto(base); await p.waitForFunction(() => typeof state !== 'undefined' && state.data && allStocks().length > 0, null, { timeout: 60000 });
    if (o.dark) await p.evaluate(() => { document.documentElement.dataset.theme = 'dark'; });
    await p.click('#tabs [data-tab=all]'); await p.waitForSelector('.cx-page .cx-seg'); await p.click('.cx-seg [data-view=cards]'); await p.waitForSelector('.cx-page .stock', { timeout: 15000 }); return p;
  };
  /* 전 종목 카드를 한 번에 그려 놓고 잰다 */
  const all = (w, dark) => async () => {
    const p = await open(w, { dark }), t = `${w}px${dark ? ' 다크' : ''}`;
    const L = await p.evaluate(() => {
      const S = visibleOverallOrdered(decorateMultiFlags(visible())).concat(hkStocks()); state.expanded = S.map(s => s.ticker);
      document.getElementById('main').innerHTML = '<div class="cx cx-page"><div class="grid">' + S.map((s, i) => s._hk ? hkCard(s) : stockCard(s, i)).join('') + '</div></div>';
      const over = [], out = [], miss = []; let n = 0, rsi2 = 0, tl2 = 0;
      for (const s of S) {
        const c = document.querySelector(`.stock[data-tk="${CSS.escape(s.ticker)}"]`); if (!c) { miss.push(s.ticker + ' 카드'); continue; }
        const B = [...c.querySelectorAll('button,summary')].filter(x => x.offsetParent), R = B.map(x => x.getBoundingClientRect()), q = c.getBoundingClientRect(); n++;
        B.forEach((x, i) => { if (R[i].right > q.right + 1 || R[i].left < q.left - 1) out.push(s.ticker + ' ' + x.className); for (let j = i + 1; j < B.length; j++) { if (x.contains(B[j]) || B[j].contains(x)) continue; const o = Math.min(R[i].right, R[j].right) - Math.max(R[i].left, R[j].left), v = Math.min(R[i].bottom, R[j].bottom) - Math.max(R[i].top, R[j].top); if (o > 1 && v > 1) over.push(s.ticker + ' ' + x.className + '×' + B[j].className); } });
        const e = c.querySelector('.cx-rsi .cx-sn'), h = c.querySelector('.cx-tl>b'); if (e && e.getBoundingClientRect().height > 26) rsi2++; if (h && h.getBoundingClientRect().height > 28) tl2++;
        if (!s._hk) { const tx = c.textContent; if (!tx.includes(s.ticker)) miss.push(s.ticker + ' 티커'); if (!c.querySelector('[data-act=own]') || !c.querySelector('[data-act=cart]') || !c.querySelector('[data-act=hide]') || !c.querySelector('[data-timeline]')) miss.push(s.ticker + ' 단추'); const g = [...c.querySelectorAll('.gauges .grow')]; if (g.length !== 5 || g.map(x => x.querySelectorAll('.tick').length).join() !== '2,2,2,1,1' || !c.querySelector('.cx-pg')) miss.push(s.ticker + ' 기술지표 ' + g.length); }
      }
      return { n, total: S.length, over, out, miss, rsi2, tl2, sx: document.documentElement.scrollWidth - innerWidth };
    });
    ok(`${t} 전 종목 카드: 티커·별·장바구니·숨기기·60거래일·기술지표 5개와 기준선`, L.n === L.total && !L.miss.length, `${L.n}종목 ${L.miss.slice(0, 4).join()}`);
    ok(`${t} 누르는 곳이 겹치거나 카드 밖으로 나가지 않음 · 가로 넘침 없음`, !L.over.length && !L.out.length && L.sx <= 0, `겹침 ${L.over.length} 밖 ${L.out.length} ${[...L.over, ...L.out].slice(0, 3).join(' / ')}`);
    ok(`${t} RSI 줄과 60거래일 제목은 한 줄`, !L.rsi2 && !L.tl2, `${L.rsi2}·${L.tl2}`);
    const D = await p.evaluate(() => { const bad = []; let n = 0;
      for (const s of allStocks().filter(s => !s._benchmark)) { const d = document.createElement('div'); d.innerHTML = cxDotsHtml(s); const N = [...d.querySelectorAll('.cx-n')]; if (!N.length) continue; openTimeline(s.ticker); const R = [...document.querySelectorAll('#modalBox .tlrow')].slice(0, 3).reverse();
        N.forEach((e, i) => { n++; const day = R[i] && R[i].querySelector('.tldate').textContent.trim().split('/')[1], g = R[i] && R[i].querySelector('.tlg').textContent.trim(), k = e.className.split(' ')[1]; if (day !== String(parseInt(e.querySelector('small').textContent, 10))) bad.push(s.ticker + ' 날짜'); if (/^(multi|strict|strong)$/.test(k) && !/매수신호|정밀신호|기회신호/.test(g)) bad.push(s.ticker + ' 매수 ' + k + '/' + g); if (k === 'off' && /매수|정밀|기회/.test(g)) bad.push(s.ticker + ' 중립 ' + g); if ((k === 'multi' || k === 'strict') !== (e.querySelectorAll('circle').length === 2)) bad.push(s.ticker + ' 이중 원 ' + k); }); }
      document.getElementById('modal').classList.remove('on'); return { n, bad }; });
    ok(`${t} 최근 3거래일 점 = 60거래일 팝업의 같은 날짜·신호`, D.n > 100 && !D.bad.length, `점 ${D.n}개 ${D.bad.slice(0, 4).join(' / ')}`);
    /* 신호가 있는 카드에서 세 곳을 실제로 누른다 */
    const TK = await p.evaluate(() => { const A = [...document.querySelectorAll('.stock')], two = A.filter(c => c.querySelector('.cx-sr.two')), one = A.filter(c => c.querySelector('.cx-s1') && !c.querySelector('.cx-sr.two')), r = A.filter(c => c.querySelector('.cx-rsi')); return [...new Set([...two.slice(0, 2), ...one.slice(0, 2), ...r.slice(0, 2)].map(c => c.dataset.tk))]; });
    const q = (tk, s) => p.locator(`.stock[data-tk="${tk}"] ${s}`), st = tk => p.evaluate(tk => { const c = document.querySelector(`.stock[data-tk="${tk}"]`); return { m: document.getElementById('modal').classList.contains('on'), x: document.getElementById('modalBox').innerText.length, o: [...c.querySelectorAll('[data-cxpan]')].filter(e => !e.hidden).map(e => e.dataset.cxpan).join(), rec: !!document.querySelector('#modalBox .tkrec'), rows: document.querySelectorAll('#modalBox .tlrow').length }; }, tk), shut = () => p.evaluate(() => document.getElementById('modal').classList.remove('on'));
    const err = []; let cl = 0;
    for (const tk of TK) {
      for (const e of await q(tk, '.cx-s1 .sb-thumb').all()) { await e.click(); cl++; const s = await st(tk); if (!s.m || s.x < 60 || s.o) err.push(tk + ' 캔들 ' + JSON.stringify(s)); await shut(); }
      for (const e of await q(tk, '[data-cxtg]').all()) { const k = await e.getAttribute('data-cxtg'); await e.click(); let s = await st(tk); if (s.m || s.o !== k) err.push(tk + ' 펼침 ' + k + JSON.stringify(s)); await e.click(); s = await st(tk); if (s.m || s.o) err.push(tk + ' 접힘 ' + k); cl += 2; }
      await q(tk, '[data-timeline]').first().click(); cl++; const s = await st(tk); if (!s.m || !s.rec || s.rows < 3) err.push(tk + ' 60거래일 ' + JSON.stringify(s)); await shut();
    }
    ok(`${t} 작은 캔들 → 큰 캔들 설명 · 화살표와 RSI → 그 자리 펼침 · 60거래일 → 팝업과 승률표(서로 오작동 없음)`, !err.length, `${TK.length}종목 ${cl}번 ${err.slice(0, 3).join(' | ')}`);
    ok(`${t} 화면 오류 없음`, !p.er.length, p.er.join().slice(0, 200)); await p.context().close();
  };
  /* 상단 메뉴 · 기술 상태 ↔ 기술지표 · 보유와 장바구니 */
  const menu = async () => {
    const p = await open(390), first = await p.evaluate(() => document.querySelector('.cx-page .stock').dataset.tk); await p.evaluate(tk => { state.expanded = [tk]; render(); }, first); const pg = () => p.evaluate(tk => { const e = document.querySelector(`.stock[data-tk="${tk}"] .cx-pg`); return e.dataset.pg + [...e.querySelectorAll('.cx-p')].map(x => getComputedStyle(x).visibility[0]).join(''); }, first), q = s => p.locator(`.stock[data-tk="${first}"] ${s}`).first();
    const r = [await pg()]; await q('.cx-nx').click(); await p.waitForTimeout(400); r.push(await pg()); await q('[role=tab][data-cxpg="0"]').click(); await p.waitForTimeout(400); r.push(await pg());
    const sw = (x, y) => p.evaluate(([tk, dx, dy]) => { const v = document.querySelector(`.stock[data-tk="${tk}"] .cx-vp`), b = v.getBoundingClientRect(), X = b.left + b.width / 2, Y = b.top + 30, F = (n, x, y) => { const o = { clientX: x, clientY: y, identifier: 1 }, e = new Event(n, { bubbles: true, cancelable: true }); e.touches = n === 'touchend' ? [] : [o]; e.changedTouches = [o]; e.targetTouches = e.touches; v.dispatchEvent(e); }; F('touchstart', X, Y); F('touchmove', X + dx / 2, Y + dy / 2); F('touchmove', X + dx, Y + dy); F('touchend', X + dx, Y + dy); }, [first, x, y]);
    for (const [x, y] of [[-90, 3], [90, 3], [-20, 2], [-60, 200]]) { await sw(x, y); await p.waitForTimeout(400); r.push(await pg()); }
    ok('기술 상태 ↔ 기술지표: 화살표·탭·좌우 밀기로 전환 · 짧은 스침과 위아래는 그대로', r.join() === '0vh,1hv,0vh,1hv,0vh,0vh,0vh', r.join());
    /* 위쪽 중복 세 줄은 전체순위에서만 감춘다 · 켜 둔 장중 모니터링은 끄지 않는다 · 첫 화면에는 그대로 있다 */
    const top = () => p.evaluate(() => { const v = e => !!e && e.getClientRects().length > 0 && getComputedStyle(e).visibility !== 'hidden' && e.getBoundingClientRect().height > 0, f = document.querySelector('.cx .filters'); return { bar: v(document.getElementById('idBar')), pr: !!document.querySelector('.principle,#matLink'), st: v(document.querySelector('.wrap>.strip')), bas: v(document.querySelector('[data-mu=basis]')), pan: v(document.getElementById('idPanel')), on: ID.on, w: document.getElementById('idOut').clientWidth, gap: f ? Math.round(f.getBoundingClientRect().top - document.querySelector('header').getBoundingClientRect().bottom) : -1 }; });
    const go = async t => { await p.click(`#tabs [data-tab=${t}]`); await p.waitForSelector(t === 'all' ? '.cx-page .cx-seg' : '#main [data-mu=basis]', { state: 'attached' }); await p.evaluate(() => window.scrollTo(0, 0)); };
    await go('theme'); await p.click('#idToggle'); const h1 = await top(); await go('all'); const h2 = await top(); await p.evaluate(tk => { state.hidden = [tk]; render(); }, first); const hid = await p.evaluate(() => [...document.querySelectorAll('#main .strip')].some(e => /숨긴 종목/.test(e.textContent) && e.getBoundingClientRect().height > 0)); await p.evaluate(() => { state.hidden = []; render(); });
    await go('theme'); const h3 = await top(); await p.click('#idToggle'); await go('all'); await p.evaluate(tk => { state.view = 'cards'; state.expanded = [tk]; render(); }, first);
    ok('전체순위: 위쪽 줄 없이 메뉴 바로 아래 필터 · 숨긴 종목 복원 줄은 그대로', !h2.bar && !h2.pr && !h2.st && !h2.pan && h2.gap >= 0 && h2.gap <= 24 && hid, JSON.stringify(h2));
    ok('첫 화면: 장중 모니터링·종가 기준 그대로 · 지운 줄(신호를 봤다면)은 없음 · 켜 둔 장중 모니터링이 다녀와도 유지', [h1, h3].every(x => x.bar && !x.pr && x.bas && x.pan && x.on) && h2.on && h2.w === h1.w, JSON.stringify([h1, h3]));
    const T = await p.evaluate(() => { return { m: [...document.querySelectorAll('[data-sort]')].map(e => e.textContent.trim()) }; });
    ok('정렬 메뉴에 실적(예전 이름 보류는 없음)', T.m.some(x => /^실적/.test(x)) && !T.m.some(x => /^보류/.test(x)), T.m.join());
    const c = s => p.evaluate(([tk, s]) => document.querySelector(`.stock[data-tk="${tk}"] ${s}`).className, [first, s]), o = [];
    for (const [a, s] of [['own', '.own'], ['cart', '.cart']]) { await q(`[data-act=${a}]`).click(); o.push(/\bon\b/.test(await c(s))); await p.evaluate(() => document.getElementById('modal').classList.remove('on')); }
    ok('별(보유)·장바구니를 누르면 켜짐', o.every(Boolean), o.join()); ok('메뉴 화면 오류 없음', !p.er.length, p.er.join().slice(0, 200)); await p.context().close();
  };
  /* 실적 캘린더: 오늘 그대로 + 가장 가까운 실제 일정 날로 시계만 옮긴 화면. 일정·시간은 자료 값 그대로여야 한다(국장은 자료에 발표 시간이 없어 '발표 시간 미확인'이 맞는 표시) */
  const cal = async () => {
    const run = async at => { const p = await open(390, { at }); await p.locator('[data-sort]', { hasText: '실적' }).first().click(); await p.waitForSelector('.cx-cal');
      const g = await p.evaluate(async () => { const w = ms => new Promise(r => setTimeout(r, ms)), ny = new Date().toLocaleDateString('en-CA', { timeZone: 'America/New_York' }), D = [...document.querySelectorAll('.cx-cal:not(.ev-m) .cx-cds button')].map(b => b.dataset.cxcal), bad = []; let n = 0;
        for (const d of D) { document.querySelector(`[data-cxcal="${d}"]`).click(); await w(30); const want = allStocks().filter(s => s.earnings && s.earnings.date === d), rows = [...document.querySelectorAll('.cx-cal:not(.ev-m) .cx-crow')], b = document.querySelector(`[data-cxcal="${d}"]`); n += want.length; if (!b.classList.contains('on') || rows.length !== want.length || !!b.querySelector('.dot') !== want.length > 0 || b.classList.contains('today') !== (d === ny)) bad.push(d + ' ' + rows.length + '/' + want.length);
          want.forEach(s => { const r = rows.find(x => x.querySelector('small').textContent === s.ticker), k = ['BMO', 'AMC'].includes(s.earnings.timing); if (!r || !r.textContent.includes(s.earnings.market === 'KR' ? '발표 시간 미확인' : earningTimingKst(s.earnings)) || r.querySelector('.cx-cc').textContent !== (s.earnings.market === 'KR' ? (s.earnings.estimated === false ? '확정일' : '예상일') : k ? '시간 확인' : '시간 미확인')) bad.push(s.ticker); }); }
        const m = document.querySelector('[data-cxcal=more]'), cs = state.data.calendar_status || {}; let ql = true; if (m) { m.click(); await w(30); if (!document.querySelector('.cx-cal:not(.ev-m) .cx-cq')) { document.querySelector('[data-cxcal=more]').click(); await w(30); } const x = (document.querySelector('.cx-cal:not(.ev-m) .cx-cq') || {}).textContent || ''; ql = x.includes('매칭 ' + (cs.matched ?? '—')) && (cs.missing == null || x.includes('일정 미확인 ' + cs.missing)) && (!cs.skipped_no_earnings || x.includes(cs.skipped_no_earnings + '종목은 위 집계에서 제외')); }
        const h = earningsHoldStocks().length; return { D: D.length, n, bad, ql, none: !!document.querySelector('.cx-cnone'), over: document.documentElement.scrollWidth - innerWidth, h, hb: !h || /실적발표 보류/.test(document.getElementById('main').innerText) }; });
      await p.context().close(); return { ...g, er: p.er }; };
    const a = await run(); ok('실적 캘린더(오늘): 5일 · 날짜마다 자료와 같은 종목 · 수집 품질 · 넘침 없음', a.D === 5 && !a.bad.length && a.ql && a.over <= 0 && a.hb && !a.er.length, JSON.stringify(a));
    const d = JSON.parse(fs.readFileSync(path.join(ROOT, 'signals.json'), 'utf8')), all = JSON.stringify(d).match(/"earnings":\s*\{[^}]*?"date":\s*"\d{4}-\d\d-\d\d"/g) || [], next = all.map(x => x.match(/"date":\s*"([\d-]+)"/)[1]).sort().pop();
    if (next) { const e = await run(next + 'T15:00:00Z'); ok(`실적 캘린더(${next}로 시계만 옮김): 일정 있는 날 표시 · 발표 시간 구분`, e.n > 0 && !e.bad.length && e.over <= 0 && !e.er.length, JSON.stringify(e)); }
  };
  /* 위쪽 줄은 첫 화면에서만 — 전체순위·도움말·옵션·경제(초보자·전문가) 모두 접고 본문이 메뉴 바로 아래에서 시작한다. 켜 둔 장중 모니터링은 어디를 다녀와도 그대로 */
  const top3 = (w, dark) => async () => {
    const p = await open(w, { dark }), t = `${w}px${dark ? ' 다크' : ''}`, R = {}, seg = m => p.locator('#main .oe-seg button', { hasText: m }).first();
    const see = () => p.evaluate(() => { const v = e => !!e && e.getClientRects().length > 0 && getComputedStyle(e).visibility !== 'hidden' && e.getBoundingClientRect().height > 0, hd = document.querySelector('header').getBoundingClientRect().bottom, b = document.querySelector('#main .cx .filters, #main .hx-sh, #main #ecTab'); return { n: [document.querySelector('.wrap>.strip'), document.getElementById('idBar'), document.getElementById('idPanel')].map(v).map(Number).join('') + document.querySelectorAll('.principle,#matLink').length, on: ID.on && document.getElementById('idToggle').getAttribute('aria-checked') === 'true', gap: b ? Math.round(b.getBoundingClientRect().top - hd) : null, over: document.documentElement.scrollWidth > innerWidth }; });
    const go = async (tab, s) => { await p.click(`#tabs [data-tab=${tab}]`); await p.waitForSelector(s, { state: 'attached', timeout: 20000 }); await p.evaluate(() => window.scrollTo(0, 0)); return see(); };
    const home = () => go('theme', '#main [data-mu=basis]');
    await home(); await p.click('#idToggle'); R.home = await see(); R.all = await go('all', '#main .cx .filters'); R.help = await go('help', '#main .hx-sh'); R.econ = await go('econ', '#main #ecTab .oe-seg button');
    await seg('전문가').click(); await p.waitForTimeout(500); await p.evaluate(() => window.scrollTo(0, 0)); R.pro = await see(); await seg('초보자').click(); R.back = await home();
    const sub = [R.all, R.help, R.econ, R.pro], top = [R.home, R.back];
    ok(`${t} 위쪽 줄은 첫 화면에서만 · 다른 탭은 메뉴 바로 아래에서 본문 시작`, sub.every(x => x.n === '0000' && x.gap >= 0 && x.gap <= 16 && !x.over) && top.every(x => x.n === '0110'), JSON.stringify(R));
    ok(`${t} 켜 둔 장중 모니터링은 탭을 옮겨도 켜진 그대로`, sub.concat(top).every(x => x.on)); ok(`${t} 위쪽 줄: 화면 오류 없음`, !p.er.length, p.er.slice(0, 2).join(' / ')); await p.context().close();
  };
  const G = { card: () => Promise.all([all(390)(), all(344, true)(), all(884)()]), menu: () => Promise.all([menu(), cal()]), top: () => Promise.all([top3(390)(), top3(344, true)(), top3(884)()]) }, want = process.argv.slice(2);   /* 인자 없으면 전부(CI) */
  for (const k of want.length ? want : Object.keys(G)) await G[k](); await b.close(); srv.close(); console.log(bad ? `실패 ${bad}` : '모두 통과'); process.exit(bad ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
