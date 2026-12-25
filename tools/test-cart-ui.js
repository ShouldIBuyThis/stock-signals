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
    const say = await p.evaluate(() => { const z = document.querySelector('.cu-end'), y = z.querySelector('.cu-say'), l = document.querySelector('.cu-list'); return { on: y && y.getBoundingClientRect().height > 60, after: !!(l.compareDocumentPosition(z) & 4), rows: z.querySelectorAll('.cu-say dl>div').length, folded: !z.querySelector('.cu-all').open && !z.querySelector('.cu-b') }; });
    ok(`${t} 총평 말풍선은 맨 아래에 처음부터 보이고 근거는 접힘`, say.on && say.after && say.rows >= 3 && say.folded, JSON.stringify(say));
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
  await Promise.all([one(320), one(1280), calc(), sum()]);
  await b.close(); srv.close();
  console.log(bad ? `실패 ${bad}` : '모두 통과');
  process.exit(bad ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
