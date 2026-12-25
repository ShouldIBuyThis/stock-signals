/* 장바구니(cart-ui.js) 회귀 시험 — 표시만 본다. 사용: (저장소 루트에서) node tools/test-cart-ui.js
   외부 주소는 전부 끊고 저장소 파일만 쓴다. 담는 종목은 그날 자료에서 고르므로 종목이 빠져도 시험이 깨지지 않는다. */
const http = require('http'), fs = require('fs'), path = require('path'), PW = require('playwright'), ROOT = path.join(__dirname, '..');
const TY = { html: 'text/html', js: 'text/javascript', json: 'application/json', css: 'text/css', svg: 'image/svg+xml' };
let bad = 0;
const ok = (n, c, x = '') => { if (!c) bad++; console.log(c ? '통과' : '실패', n, x); };

(async () => {
  const srv = http.createServer((q, r) => {
    const f = path.join(ROOT, decodeURIComponent(q.url.split('?')[0]).replace(/\.\./g, ''));
    fs.readFile(f, (e, b) => { if (e) { r.writeHead(404); return r.end(); } r.writeHead(200, { 'content-type': TY[path.extname(f).slice(1)] || 'application/octet-stream' }); r.end(b); });
  });
  await new Promise(r => srv.listen(0, r));
  const base = `http://localhost:${srv.address().port}/index.html`, b = await PW[process.env.BROWSER || 'chromium'].launch();

  const open = async (w, en, dark) => {
    const c = await b.newContext({ viewport: { width: w, height: 844 }, colorScheme: dark ? 'dark' : 'light' }), p = await c.newPage();
    p.er = []; p.ask = 0; p.on('pageerror', e => { if (!/^ResizeObserver loop/.test(e.message)) p.er.push(e.message); });   /* 사파리의 무해한 크기 알림 */
    await p.route('**/*', async r => {
      const u = r.request().url(), m = u.match(/raw\.githubusercontent\.com\/[^/]+\/[^/]+\/main\/([^?]*)/);
      if (/intraday|workers\.dev/.test(u)) p.ask++;
      if (m && fs.existsSync(path.join(ROOT, m[1]))) return r.fulfill({ path: path.join(ROOT, m[1]), headers: { 'access-control-allow-origin': '*' } });
      return u.startsWith('http://localhost') ? r.continue() : r.abort();
    });
    await p.goto(base + (en ? '?lang=en' : ''));
    await p.waitForFunction(() => typeof state !== 'undefined' && state.data && allStocks().length > 0 && document.querySelector('.mu-seg') && document.getElementById('cuPage'), null, { timeout: 60000 });
    await p.waitForTimeout(en ? 4000 : 800);
    p.tk = await p.evaluate(() => {
      const L = cartStocks().filter(s => !s._benchmark), kr = s => /\.K[SQ]$/.test(s.ticker);
      state.cart = [...L.filter(s => !kr(s)).slice(0, 3), ...L.filter(kr).slice(0, 2)].map(s => s.ticker);
      toggleCartPanel(true); return state.cart.slice();
    });
    await p.waitForTimeout(500);
    p.go = async s => { await p.click(s); await p.waitForTimeout(250); };
    return p;
  };
  const st = p => p.evaluate(() => ({ t: [...document.querySelectorAll('.cu-s.on')].map(e => e.dataset.t), m: [...document.querySelectorAll('.cu-i.on')].map(e => e.dataset.k) }));
  const fits = p => p.evaluate(() => document.documentElement.scrollWidth <= innerWidth);

  const one = async (w, en, dark) => {
    const p = await open(w, en, dark), t = `${w}px${en ? ' EN' : ''}${dark ? ' 다크' : ''}`, [A, B] = p.tk;
    ok(`${t} 처음에는 모두 접힘`, !(await st(p)).t.length && (await p.$$('.cu-s')).length === 5);
    const say = await p.evaluate(() => { const z = document.querySelector('.cu-end'), y = z.querySelector('.cu-say'), l = document.querySelector('.cu-list'); return { on: y && y.getBoundingClientRect().height > 60, after: !!(l.compareDocumentPosition(z) & 4), rows: z.querySelectorAll('.cu-say dl>div').length, hd: y.querySelector('.hd').innerText.split(/[.]\s|[.]$/).filter(Boolean).length, folded: !z.querySelector('.cu-all').open && !z.querySelector('.cu-b') && !z.querySelector('.cu-why').open }; });
    ok(`${t} 총평 말풍선은 맨 아래에 처음부터 보이고 근거는 접힘`, say.on && say.after && say.rows >= 3 && say.hd <= 2 && say.folded, JSON.stringify(say));
    await p.go(`[data-cu-t="${A}"]`);
    const keys = await p.$$eval('.cu-s.on [data-cu-m]', a => a.map(x => x.dataset.cuM)), ask0 = p.ask;
    let single = true, over = true;
    for (const k of keys.filter(k => k !== 'id')) { await p.go(`.cu-s.on [data-cu-m="${k}"]`); single = single && (await st(p)).m.join() === k; over = over && await fits(p); }
    ok(`${t} 메뉴 ${keys.length}개 — 한 번에 하나만 · 넘침 없음`, keys.length === 9 && single && over, keys.join());
    ok(`${t} 장중 메뉴를 열기 전에는 장중 조회 없음`, p.ask === ask0, `${ask0}→${p.ask}`);
    await p.go(`[data-cu-t="${B}"]`);
    const s = await st(p), top = await p.evaluate(t => { const h = document.querySelector(`[data-cu-t="${t}"]`).getBoundingClientRect(); return h.top >= 0 && h.bottom <= innerHeight; }, B);
    ok(`${t} 다른 종목을 누르면 앞 종목은 접힘 · 제목이 화면 안`, s.t.join() === B && !s.m.length && top);
    if (en) { const ko = await p.evaluate(() => document.getElementById('cuPage').innerText.split('\n').filter(l => /[가-힣]/.test(l))); ok(`${t} 영어 화면에 한글 없음`, !ko.length, ko.slice(0, 4).join(' / ')); }
    ok(`${t} 가로 넘침·오류 없음`, await fits(p) && !p.er.length, p.er.join().slice(0, 200));
    await p.context().close();
  };

  /* 총평의 근거 — 기존 점검표의 두 말풍선에 나온 종목이 하나도 빠지지 않고, 일곱 구역이 다 있는지 */
  const sum = async () => {
    const p = await open(390); let lost = [], heads = 0, n = 0;
    const sets = await p.evaluate(() => { const L = cartStocks().filter(s => !s._benchmark), has1 = k => L.filter(s => sbItemsFor(s).some(x => x.kind === k)).map(s => s.ticker), t = a => [...new Set(a.filter(Boolean))].slice(0, 5); return [t([has1('red')[0], has1('orange')[0], (L.find(s => s.earnings_hold) || {}).ticker, (L.find(s => LEVERAGED[s.ticker]) || {}).ticker, (L.find(s => s.pct_from_high >= -1) || {}).ticker]), t(L.slice(20, 25).map(s => s.ticker)), t([L[40].ticker])].filter(a => a.length); });
    for (const c of sets) {
      const r = await p.evaluate(async c => {
        const W = ms => new Promise(q => setTimeout(q, ms)); state.cart = c; await openCartReview(); const old = [...document.querySelectorAll('#modal .bub p')].map(e => e.textContent); closeModal();
        toggleCartPanel(false); toggleCartPanel(true); await W(300); document.querySelector('.cu-all>summary').click(); await W(700);
        const b = document.querySelector('.cu-all .cu-b'), tx = b.innerText, nm = t => (allStocks().find(s => s.ticker === t) || {}).name || t, ks = c.filter(t => old.some(l => l.includes(t)));
        return { lost: ks.filter(t => !tx.includes(t) && !tx.includes(nm(t))), heads: b.querySelectorAll('.mu-sec').length };
      }, c); lost = lost.concat(r.lost); heads = Math.max(heads, r.heads); n++;
    }
    ok(`총평 근거에 기존 점검표 내용이 모두 있음(장바구니 ${n}가지)`, !lost.length && heads === 6, lost.join() + ' 구역 ' + heads);
    await p.context().close();
  };

  const calc = async () => {
    const p = await open(390), [A, B] = p.tk, saved = () => p.evaluate(() => localStorage.getItem('sibt-v2')), keep = await saved();
    await p.go(`[data-cu-t="${A}"]`); await p.go('.cu-s.on [data-cu-m=plan]');
    for (const [k, v] of [['e', '100'], ['t', '112'], ['x', '95'], ['q', '7']]) await p.fill(`[data-cu-p=${k}]`, v);
    await p.waitForTimeout(200);
    const o = await p.evaluate(() => document.querySelector('.cu-out').innerText.replace(/\s+/g, ' '));
    ok('모의 계산 = 손으로 계산한 값(투자금 700 · 손익비 2.40 · +12.0% · -5.0%)', /700/.test(o) && /2\.40/.test(o) && /\+12\.0%/.test(o) && /-5\.0%/.test(o), o.slice(0, 160));
    await p.go(`[data-cu-t="${B}"]`); await p.go(`[data-cu-t="${A}"]`); await p.go('.cu-s.on [data-cu-m=plan]');
    ok('다른 종목에 갔다 와도 넣은 값 유지', await p.inputValue('[data-cu-p=q]') === '7');
    ok('펼침·넣은 값은 저장하지 않음', await saved() === keep);
    await p.go('.cu-all>summary'); await p.go('[data-cu-old]'); await p.waitForTimeout(5000);
    ok('기존 점검표가 그대로 열림', await p.evaluate(() => /모의구매 점검/.test((document.querySelector('.modal.on') || {}).innerText || '')));
    await p.evaluate(() => document.getElementById('modal').classList.remove('on'));
    await p.go('[data-cu-edit]'); await p.go(`[data-cu-rm="${B}"]`);
    ok('편집 → 빼기 · 나머지 순서 유지', (await p.evaluate(() => state.cart.join())) === p.tk.filter(x => x !== B).join());
    await p.click('#tabs [data-tab="all"]'); await p.waitForTimeout(400);
    ok('다른 탭을 누르면 장바구니가 접힘', await p.evaluate(() => !document.body.classList.contains('cu-on') && state.tab === 'all') && !p.er.length, p.er.join().slice(0, 200));
    await p.context().close();
  };

  await Promise.all([one(390), one(884, false, true), one(390, true)]);
  /* 점수 · 캔들 모양 · 그래프 전환 — 장중 봉은 시험용 값(외부 조회 없음) */
  const gx = async en => {
    const p = await open(390, en), t = `390px${en ? ' EN' : ''}`, [A] = p.tk;
    const v = await p.evaluate(() => { const L = [...document.querySelectorAll('.cu-s')].map(a => { const s = allStocks().find(q => q.ticker === a.dataset.t), c = candleLabel(s), q = a.querySelector('.cu-q'); return { x: !!a.querySelector('.cu-xl b'), shape: !c || (c.light && /\((좋음|보통|주의|나쁨|good|neutral|caution|bad)\)/.test(q.innerText)) }; });
      const F = cartFacts(), ct = [...document.querySelectorAll('.cu-ct b')].map(b => parseInt(b.textContent, 10)), low = F.activeMine.filter(s => has(s.price) && has(s.ma20) && s.price <= s.ma20).length; return { L, ct, low, n: F.mine.length }; });
    ok(`${t} 접힌 카드마다 교차 여부 · 캔들 모양(좋음/주의)`, v.L.every(z => z.x && z.shape), JSON.stringify(v.L));
    ok(`${t} 총평 위 세 숫자 — 매수 신호는 종목마다 한 번 · 약세는 20일선 아래`, v.ct.length === 3 && v.ct[0] + v.ct[1] <= v.n && v.ct[2] === v.low, JSON.stringify([v.ct, v.low, v.n]));
    await p.evaluate(() => { window.__n = 0; window.idFetch = async t => { window.__n++; const s = allStocks().find(q => q.ticker === t), kr = /\.K[SQ]$/.test(t), b = []; let v = s.price; const o0 = Date.parse(s.last_date + (kr ? 'T00:00:00Z' : 'T14:30:00Z')) / 1000; for (let d = 1; d >= 0; d--) for (let i = 0; i < 78; i++) { const o = v, c = v * (1 + Math.sin(i / 7) * .0015); b.push([o0 - d * 86400 + i * 300, o, Math.max(o, c) * 1.001, Math.min(o, c) * .999, c, 1000 + i]); v = c; } const e = { at: Date.now() / 1000, d: { t, bars: b, src: 'test', tz: kr ? 'Asia/Seoul' : 'America/New_York' } }; ID.cache.set(t, e); return e; }; });
    await p.go(`[data-cu-t="${A}"]`);
    const c = await p.evaluate(() => ({ n: document.querySelectorAll('.cu-s.on .cu-ck li').length, day: !!document.querySelector('.cu-s.on .cu-gxb .rc-big svg'), ask: window.__n }));
    ok(`${t} 점검 항목 8개 그대로 · 처음 그래프는 볼밴 · 조회 없음`, c.n === 8 && c.day && c.ask === 0, JSON.stringify(c));
    /* 100점 만점 점수는 장바구니 어디에도 나오지 않는다(2026-12-25 삭제) — 접힌 근거까지 펼쳐서 본다 */
    await p.go('.cu-why>summary'); const pts = await p.evaluate(() => { const z = document.getElementById('cuPage'), x = z.cloneNode(true); x.querySelectorAll('svg,.cu-m,script,style').forEach(e => e.remove()); return (x.textContent.match(/\d+\s*점|\/\s*100|점검 점수|종합점수|[Cc]heck score|out of 100/g) || []).concat([...z.querySelectorAll('.cu-pt,.pt')].map(e => e.className)); });
    ok(`${t} 점수 표시 없음(카드·점검 항목·총평·안내)`, !pts.length, pts.join());
    const g = []; for (const k of ['30', '15', '5']) { await p.go(`.cu-s.on [data-cu-gx="${k}"]`); await p.waitForTimeout(400); g.push(await p.evaluate(() => { const b = document.querySelector('.cu-s.on .cu-idc'), s = b && b.querySelector('svg,canvas'); return { h: s ? Math.round(s.getBoundingClientRect().height) : 0, on: document.querySelectorAll('.cu-s.on .cu-gx button.on').length, n: window.__n }; })); }
    ok(`${t} 30·15·5분봉 전환 — 그 종목만 한 번 조회`, g.every(z => z.h > 60 && z.on === 1 && z.n === 1), JSON.stringify(g));
    await p.go('.cu-s.on [data-cu-gx="bb"]'); ok(`${t} 볼밴으로 되돌아옴`, await p.evaluate(() => !!document.querySelector('.cu-s.on .cu-gxb .rc-big svg')));
    await p.go('[data-cu-ida]'); await p.waitForTimeout(900);
    ok(`${t} 총평의 장중 조건 확인 — 담은 종목만 한 번씩`, await p.evaluate(() => window.__n === cartStocks().filter(s => state.cart.includes(s.ticker) && !s._benchmark).length && !document.querySelector('[data-cu-ida]')));
    if (en) { const ko = await p.evaluate(() => document.getElementById('cuPage').innerText.split('\n').filter(l => /[가-힣]/.test(l))); ok(`${t} 영어 화면에 한글 없음(그래프·점검 항목·총평)`, !ko.length, ko.slice(0, 4).join(' / ')); }
    ok(`${t} 저장값 그대로 · 넘침·오류 없음`, await fits(p) && !p.er.length, p.er.join().slice(0, 200)); await p.context().close();
  };
  await Promise.all([gx(), gx(true)]);
  await Promise.all([one(320), one(1280), calc(), sum()]);
  await b.close(); srv.close();
  console.log(bad ? `실패 ${bad}` : '모두 통과');
  process.exit(bad ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
