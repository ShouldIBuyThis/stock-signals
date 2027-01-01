/* 첫 화면(main-ui.js · head-ui.js) 회귀 시험 — 표시만 본다. 사용: (저장소 루트에서) node tools/test-main-ui.js
   신호가 하나도 없는 날도 통과해야 한다. 외부 주소는 전부 끊고 저장소 파일만 쓴다. */
const http = require('http'), fs = require('fs'), path = require('path'), PW = require('playwright'), ROOT = path.join(__dirname, '..');
const TY = { html: 'text/html', js: 'text/javascript', json: 'application/json', css: 'text/css', svg: 'image/svg+xml', mp3: 'audio/mpeg' };
let bad = 0; const ok = (n, c, x = '') => { if (!c) bad++; console.log(c ? '통과' : '실패', n, x); };
(async () => {
  const srv = http.createServer((q, r) => { const f = path.join(ROOT, decodeURIComponent(q.url.split('?')[0]).replace(/\.\./g, '')); fs.readFile(f, (e, b) => { if (e) { r.writeHead(404); return r.end(); } const g = /^bytes=(\d+)-(\d*)$/.exec(q.headers.range || ''); if (g) { const z = g[2] ? +g[2] : b.length - 1; r.writeHead(206, { 'content-type': TY[path.extname(f).slice(1)] || 'application/octet-stream', 'accept-ranges': 'bytes', 'content-range': `bytes ${g[1]}-${z}/${b.length}` }); return r.end(b.subarray(+g[1], z + 1)); }   /* 소리 파일 건너뛰기(운영 서버와 같은 구간 요청) */
    r.writeHead(200, { 'content-type': TY[path.extname(f).slice(1)] || 'application/octet-stream' }); r.end(b); }); });
  await new Promise(r => srv.listen(0, r)); const base = `http://localhost:${srv.address().port}/index.html`, b = await PW[process.env.BROWSER || 'chromium'].launch();
  const open = async (w, opt = {}) => {
    const c = await b.newContext({ viewport: { width: w, height: 844 }, ...(opt.ua ? { userAgent: opt.ua } : {}) }), p = await c.newPage(); p.er = []; p.on('pageerror', e => { if (!/^ResizeObserver loop/.test(e.message)) p.er.push(e.message); });   /* 화면 폭을 바꿀 때 사파리가 내는 무해한 알림 — 오류가 아니다 */
    await p.route('**/*', async r => { const u = r.request().url(), m = u.match(/raw\.githubusercontent\.com\/[^/]+\/[^/]+\/main\/([^?]*)/); if (m && fs.existsSync(path.join(ROOT, m[1]))) return r.fulfill({ path: path.join(ROOT, m[1]), headers: { 'access-control-allow-origin': '*' } }); return /^http:\/\/localhost/.test(u) ? r.continue() : r.abort(); });
    if (opt.classic) await p.addInitScript(() => localStorage.setItem('ss-main-view', 'classic'));
    await p.goto(base + (opt.en ? '?lang=en' : '')); await p.waitForFunction(() => typeof state !== 'undefined' && state.data && allStocks().length > 0 && document.querySelector('.mu-seg'), null, { timeout: 60000 }); await p.waitForTimeout(opt.en ? 4000 : 600); return p;
  };
  const one = async (w, en) => {
    const p = await open(w, { en }), t = `${w}px${en ? ' EN' : ''}`;
    const a = await p.evaluate(() => ({ stk: [...document.querySelectorAll('.mu-stk')].map(x => !!x.querySelector('.mu-x .xs')), sig: document.querySelectorAll('#main .mu-sig').length, tiles: new Set([...document.querySelectorAll('.mu-sg [data-mu-pop]')].map(x => x.dataset.muPop)).size, gx: !!document.querySelector('.mu-gx'), t5: document.querySelector('.mu-top5').open, sec: document.querySelectorAll('.sectorlist').length }));
    ok(`${t} 브리핑 한 개 · 집계 네 신호 · 카드마다 교차 여부`, a.sig === 1 && a.tiles === 4 && a.stk.every(Boolean), `카드 ${a.stk.length}`);
    ok(`${t} 처음에는 설명 버튼·TOP 5 접힘 · 테마별 종목 있음`, !a.gx && !a.t5 && a.sec > 0);
    const mk = []; for (let i = 0; i < 4; i++) { if (i) { await p.click('[data-mu-mkt]'); await p.waitForTimeout(150); } mk.push(await p.evaluate(() => { const h = document.querySelector('.mu-sig .mu-h').getBoundingClientRect(); return { m: document.querySelector('[data-mu-mkt]').dataset.muMkt, n: ['strong', 'strict', 'multi', 'gold'].map(k => { const a = document.querySelector(`.mu-c3 .c3[data-k=${k}] .ct b`), z = document.querySelector(`.mu-sg .z0[data-k=${k}] em`); return !a === !z ? NaN : +(a || z).textContent; }), h: h.height, g: state.market }; })); }
    ok(`${t} 시장 전환: 전체 → 미장 → 국장 → 전체 · 미장+국장 = 전체 · 기존 시장 필터 그대로`, mk.map(x => x.m).join() === 'all,us,kr,all' && mk[0].n.every((v, i) => v === mk[1].n[i] + mk[2].n[i] && v === mk[3].n[i]) && mk.every(x => x.h < 40 && x.g === 'all'), mk.map(x => x.n.join('/')).join(' · ') + ' · 줄 높이 ' + mk.map(x => Math.round(x.h)).join('/'));
    if (w === 390) {   /* 제목 줄은 좁은 폰에서도 한 줄 — 글꼴 폭이 달라도 버티게 남는 폭까지 본다 */
      const row = []; for (const v of [360, 375, 384, 390, 402, 412]) { await p.setViewportSize({ width: v, height: 844 }); await p.waitForTimeout(80); row.push(await p.evaluate(() => { const h = document.querySelector('.mu-sig>.mu-h'), H = h.getBoundingClientRect(), k = [...h.children].map(x => x.getBoundingClientRect().width); return { h: Math.round(H.height), s: Math.round(H.width - k[0] - k[1] - parseFloat(getComputedStyle(h).columnGap)) }; })); }
      await p.setViewportSize({ width: w, height: 844 }); await p.waitForTimeout(80);
      ok(`${t} 제목 줄이 360~412px에서 한 줄`, row.every(r => r.h < 40 && r.s >= 0), `남는 폭 ${row.map(r => r.s).join('·')}px`);
    }
    await p.click('[data-mu-info]'); const pops = [];
    for (const k of ['strong', 'multi', 'strict', 'gold', 'today', 'candle']) { await p.evaluate(k => document.querySelector(`.mu-gx [data-mu-pop=${k}]`).click(), k); await p.waitForTimeout(220); pops.push(await p.evaluate(() => { const q = document.querySelectorAll('.mu-pop'), r = q[0] && q[0].getBoundingClientRect(); return q.length === 1 && r.left >= 0 && r.right <= innerWidth && r.top >= 0 && r.bottom <= innerHeight && q[0].querySelector('.ph').textContent.length > 4; })); }
    ok(`${t} 신호 설명 6종 — 한 번에 하나 · 화면 안`, pops.every(Boolean), pops.join());
    await p.keyboard.press('Escape'); await p.click('[data-mu-info]'); ok(`${t} Esc·다시 누름 → 모두 닫힘`, await p.evaluate(() => !document.querySelector('.mu-pop, .mu-gx')));
    await p.evaluate(() => document.querySelector('.mu-mkt').scrollIntoView()); await p.waitForFunction(() => document.querySelector('.mu-m3'), null, { timeout: 15000 }).catch(() => {});
    const m = await p.evaluate(async () => { const e = await (await fetch('backtest/econ_dash.json')).json(), c = e.core.find(x => /^AI 종합/.test(x.title || '')), n = document.querySelector('.mu-mkt'); return { three: n.querySelectorAll('.mu-m3>div').length, table: n.querySelectorAll('table').length, fold: [...n.querySelectorAll('details')].map(x => !!x.closest('.mu-ai') && !x.open), win: !c || c.ind.win == null || n.innerText.includes(c.ind.win + '%') }; });
    ok(`${t} 마켓 브리핑 세 칸 · 표 없음 · 접이식은 AI 자세히 하나(처음엔 접힘) · 적중률은 자료 값 그대로`, m.three === 3 && !m.table && m.fold.length === 1 && m.fold[0] && m.win, JSON.stringify(m));
    /* AI 종합 분석(v2) — 요약 파일이 아니라 원본(주간 전진 기록 · 연구 결과)과 직접 대조한다. 실제 운영과 과거 백테스트가 한 줄에 섞이지 않는지도 본다 */
    const ai = await p.evaluate(async en => {
      const J = f => fetch('backtest/' + f).then(r => r.json()), [e, F, Q] = await Promise.all(['econ_dash.json', 'liquidity-forward.json', 'liquidity-research.json'].map(J)), c = e.core.find(x => x.id === 'c3'), U = Q.markets.us, L = U.live.composite2, T = U.selected.composite2[L.h].test, bx = document.querySelector('.mu-ai');
      const nm = Object.fromEntries(U.themes.map(x => [x.key, x.name])), es = F.entries.filter(x => x.mkt === 'us' && x.fam === 'composite2').sort((a, b) => a.signal < b.signal ? -1 : 1), pk = es.filter(x => x.picks.length), lp = pk[pk.length - 1], md = d => +d.slice(5, 7) + '.' + +d.slice(8, 10), tx = q => (q ? q.textContent : '').replace(/\s+/g, ' ');
      const R = [...bx.querySelectorAll('.ag>.ar')].map(tx), B = tx(bx.querySelector('.ab')), D = bx.querySelector('details'), o = { same: c.asof === U.live_date, R, B }; if (!o.same) return o;   /* 주간 연구 직후 요약이 다시 만들어지기 전 몇 분 */
      const has = (x, a) => a.every(v => x.includes(v)), w3 = L.rows.slice(0, 3).filter(x => !x.picked);
      o.now = en || has(R[0], ['이번 주 픽', md(U.live_date) + ' 종가' + (BB.late(U.live_date, 'week') ? '까지 계산' : ' 기준')]) && (L.abstain ? (BB.late(U.live_date, 'week') ? has(R[0], ['자료 갱신 대기', '종가 반영 전']) && !R[0].includes('기준 미충족') : has(R[0], ['기준 미충족', '매수 타이밍 탐색 중'])) : has(R[0], L.live_pick.map(k => nm[k])));
      o.last = en || (lp ? has(R[1], lp.picks.map(k => nm[k]).concat(md(lp.signal) + ' 선정')) : has(R[1], ['실전 신호 추적 중', `${md(es[0].signal)}부터 ${es.length}주 · 실제 신호 0회`]));
      o.obs = en || !w3.length || has(R[2], ['유망 테마', '관찰 순위'].concat(w3.map(x => x.rank + x.name)));
      o.past = has(B, [T.freq + '%', T.hit_abs + '%', T.n + (en ? '' : '건')]) && (en || has(B, ['과거 백테스트', '실제 운영 기록 아님']));
      o.mix = R.every(x => !x.includes(T.hit_abs + '%') && !x.includes(T.freq + '%') && !/백테스트|backtest/i.test(x)) && !/관망|선정|No pick/.test(B);
      D.open = true; await new Promise(z => setTimeout(z, 60)); const S = document.querySelector('.mu-mkt').getBoundingClientRect(); o.inn = [...bx.querySelectorAll('*')].every(q => { const r = q.getBoundingClientRect(); return !r.width || (r.left >= S.left - 1 && r.right <= S.right + 1); });
      o.ko = !en || !/[가-힣]/.test(bx.textContent); D.open = false; return o;
    }, en);
    ok(`${t} AI 종합 분석 — 이번 주 픽 · 최근 실제 선정 · 관찰 순위 · 과거 백테스트가 원본 기록과 같고 서로 섞이지 않음`, !ai.same || ['now', 'last', 'obs', 'past', 'mix', 'inn', 'ko'].every(k => ai[k]), JSON.stringify(ai));
    /* 글자만 있으면 통과하던 빈틈(2026-12-25: 시장 버튼과 스타일 이름이 겹쳐 상자가 24px로 눌림) — 실제 자리를 잰다 */
    const g = await p.evaluate(() => { const n = document.querySelector('.mu-mkt'), R = e => e.getBoundingClientRect(), s = R(n), x = R(n.querySelector('.mu-mk')), L = [...n.querySelectorAll('.mu-h,.mu-mid,.mu-m3,.mu-ml,.mu-go')].map(R), nx = n.nextElementSibling; return { box: x.width > s.width * .8 && x.height > 150, order: L.every((q, i) => !i || q.top >= L[i - 1].bottom - 2 || q.left >= L[i - 1].right - 2), inn: L.every(q => q.left >= s.left - 1 && q.right <= s.right + 1 && q.bottom <= s.bottom + 1), nx: !nx || R(nx).top >= s.bottom - 1, h: Math.round(x.height) }; });
    ok(`${t} 마켓 브리핑 칸이 겹치거나 상자 밖으로 나가지 않음`, g.box && g.order && g.inn && g.nx, JSON.stringify(g));
    const f = await p.evaluate(async () => { const w = ms => new Promise(r => setTimeout(r, ms)), hid = () => { const c = getComputedStyle(document.getElementById('fabAi')); return +c.opacity < .05 && c.pointerEvents === 'none'; }, o = []; scrollTo(0, 0); await w(350); o.push(!hid()); for (const y of [200, 500, 900]) { scrollTo(0, y); await w(60); } await w(350); o.push(innerWidth > 1099 ? true : hid()); scrollTo(0, 700); await w(350); o.push(!hid()); return o; });
    ok(`${t} AI 비서 버튼: 맨 위 보임 → 내려 읽으면 비켜남 → 올리면 다시 보임`, f.every(Boolean), f.join());
    if (en) { const ko = await p.evaluate(() => (document.querySelector('.mu-sig').innerText + document.querySelector('.mu-mkt').innerText).split('\n').filter(l => /[가-힣]/.test(l))); ok(`${t} 영어 화면에 한글 없음`, !ko.length, ko.slice(0, 4).join(' / ')); }
    ok(`${t} 가로 넘침·오류 없음`, await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth) && !p.er.length, p.er.join().slice(0, 200)); await p.context().close();
  };
  const classic = async () => {
    const p = await open(390, { classic: true }); const v = await p.evaluate(() => ({ on: document.body.classList.contains('mu-on'), sig: !!document.querySelector('.mu-sig'), wd: !!document.querySelector('#main .widgets') })); ok('클래식: 기존 화면 그대로(브리핑 없음)', !v.on && !v.sig && v.wd);
    await p.click('[data-mu-mode=brief]'); await p.waitForTimeout(500); ok('클래식 → 브리핑 전환', await p.evaluate(() => document.querySelectorAll('.mu-sig').length === 1 && !document.querySelector('.mu-cbar')) && !p.er.length); await p.context().close();
  };
  /* 종목 이름 → 전체순위 카드 · 교차 규칙(같은 강한매수는 한 번만 센다) */
  /* 대표 등급 하나 — 황금 > 강한다중 > 다중 > 강한매수. 네 칸의 합 = 종목 수, 날짜마다 신호 하나, 아래 등급은 자료에 그대로 남는다 */
  const rep = async () => {
    const p = await open(390, {}), T = ['gold', 'strict', 'multi', 'strong'], out = [];
    for (let i = 0; i < 3; i++) {
      out.push(await p.evaluate(T => { const t = ['strong', 'strict', 'multi', 'gold'].map(k => { const a = document.querySelector(`.mu-c3 .c3[data-k=${k}] .ct b`), z = document.querySelector(`.mu-sg .z0[data-k=${k}] em`); return !a === !z ? NaN : +(a || z).textContent; }), M = window.__muKit, mm = new Map(currentMultiRanked().map(x => [x.ticker, x])), mk = document.querySelector('[data-mu-mkt]').dataset.muMkt;
        const L = allStocks().filter(s => !s._benchmark && (mk === 'all' || (mk === 'kr') === /\.K[SQ]$/.test(s.ticker))).map(s => M.rowOf(s, mm)).filter(x => x && T.some(k => x.on[k])), top = x => T.find(k => x.on[k]), want = ['strong', 'strict', 'multi', 'gold'].map(k => L.filter(x => top(x) === k).length);
        const nm = ['strong', 'strict', 'multi', 'gold'].map(k => [...document.querySelectorAll(`.mu-c3 .c3[data-k=${k}] .nms [data-rankgoto]`)].map(b => b.dataset.rankgoto).sort().join()), wn = ['strong', 'strict', 'multi', 'gold'].map(k => L.filter(x => top(x) === k).map(x => x.s.ticker).sort().join()), td = ['strong', 'strict', 'multi', 'gold'].every(k => { const e = document.querySelector(`.mu-c3 .c3[data-k=${k}] .ct small, .mu-sg .z0[data-k=${k}]`); return +e.textContent.match(/오늘 (\d+)/)[1] === L.filter(x => top(x) === k && x.on[k].now === true).length; }), bar = [...document.querySelectorAll('.mu-bar i')].map(e => +e.style.flexGrow).join();
        return { mk, t, nm: nm.join('|') === wn.join('|'), td, bar: bar === ['gold', 'strict', 'multi', 'strong'].map(k => want[['strong', 'strict', 'multi', 'gold'].indexOf(k)]).filter(Boolean).join(), want, n: L.length, sum: t.reduce((a, b) => a + b, 0), under: L.filter(x => T.filter(k => x.on[k]).length > 1).length, dup: [...document.querySelectorAll('.mu-tl li')].filter(l => l.querySelectorAll('button').length > 1).length }; }, T));
      await p.click('[data-mu-mkt]'); await p.waitForTimeout(300);
    }
    ok('종류별 종목 이름 = 실제 집계 종목(빠짐·중복 없음) · 오늘 건수 · 막대 비율', out.every(o => o.nm && o.td && o.bar), JSON.stringify(out.map(o => [o.nm, o.td, o.bar])));
    ok(`대표 등급 네 신호의 합 = 신호가 있는 종목 수(전체·미장·국장)`, new Set(out.map(o => o.mk)).size === 3 && out.every(o => o.sum === o.n && o.t.join() === o.want.join()), JSON.stringify(out.map(o => [o.mk, o.t, o.n])));
    ok('타임라인은 날짜마다 신호 하나 · 아래 등급 기록은 남아 있음', out.every(o => !o.dup) && !p.er.length, JSON.stringify(out.map(o => [o.dup, o.under])));
    await p.context().close();
  };
  /* 집계가 맨 위 · 황금신호는 그 아래 카드에만(기본 접힘, 누르면 기존 정보 전부) · 교차 근거 기본 접힘 · 승률 한 줄(2026-12-26). 신호가 없는 날에는 있는 만큼만 본다 */
  const fold = async (w, dark) => {
    const p = await open(w, {}), t = `${w}px${dark ? ' 다크' : ''}`; if (dark) { await p.click('#themeBtn'); await p.waitForTimeout(200); }
    const o0 = await p.evaluate(() => { const g = document.querySelector('.mu-sg'), c = document.querySelector('.mu-gc:not([hidden])'), b = document.querySelector('.mu-sb'), Y = e => e.getBoundingClientRect(); return { ord: c ? Y(g).bottom <= Y(c).top + 1 && Y(c).bottom <= Y(b).top + 1 : Y(g).bottom <= Y(b).top + 1, fold: [...document.querySelectorAll('.mu-gs')].every(e => !e.querySelector('.mu-gb,.sb-thumb,.mu-rc') && e.querySelector('.gx .xs') && e.querySelector('.nm small') && e.querySelector('.pr b')) }; });
    ok(`${t} 집계 → 황금신호 → 종목별 순서 · 황금신호는 기본 접힘(이름·티커·가격·교차만)`, o0.ord && o0.fold, JSON.stringify(o0));
    const gN = await p.locator('.mu-gs .gx').count(); let full = true;
    for (let i = 0; i < gN; i++) { await p.locator('.mu-gs .gx').nth(i).click(); await p.waitForTimeout(250); full = full && await p.evaluate(i => { const e = document.querySelectorAll('.mu-gs')[i], q = s => e.querySelector(s); return document.querySelectorAll('.mu-gb').length === 1 && q('.gx').getAttribute('aria-expanded') === 'true' && (() => { const st = allStocks().find(v => v.ticker === e.dataset.t), n = sbItemsFor(st, { main: true }).length + (patternWidgetRows([st])[0] ? 1 : 0), m = (q('.mu-xm') || {}).textContent || ''; return n ? !!q('.sb-thumb') : !q('.sb-thumb') && m.includes('오늘의 신호 없음') && m.includes('캔들 신호 없음'); })() && !!(q('.mu-rc') || q('.mu-c0')) && !!q('.mu-tl') && !!q('.mu-tb') && !!q('.mu-daily'); }, i); }
    ok(`${t} 황금신호 화살표 → 오늘의 신호·승률·3거래일·과거 성적·일봉이 모두 나옴(한 번에 하나)`, full, `${gN}종목`);
    const a = await p.evaluate(() => { const M = window.__muKit, mm = new Map(currentMultiRanked().map(x => [x.ticker, x])), by = new Map(allStocks().map(s => [s.ticker, s])), T = ['strict', 'multi', 'strong'];
      const G = [...document.querySelectorAll('.mu-gs[data-t]')].map(e => e.dataset.t), S = [...document.querySelectorAll('.mu-stk')].map(e => e.dataset.t), all = allStocks().filter(s => !s._benchmark).map(s => M.rowOf(s, mm)).filter(Boolean);
      const rc = [...document.querySelectorAll('.mu-rc')].map(d => { const x = M.rowOf(by.get(d.dataset.t), mm), R = M.recOf(x.s), r = R[T.find(k => x.on[k])], hs = [1, 2, 3, 5, 7, 10].filter(h => r[h] && r[h].n && r[h].rate != null), mx = Math.max(...hs.map(h => r[h].rate)), q = d.querySelector('summary').innerText.match(/(\d+)거래일 뒤 상승 ([\d.]+)% · (\d+)건/), h = q && +q[1];
        return !!q && !d.open && r[h].rate === mx && +q[2] === mx && +q[3] === r[h].n && d.querySelectorAll('.rg>div').length === hs.length && d.querySelectorAll('.rg .top').length === 1 && [...d.querySelectorAll('.rg>div b')].every((b, i) => parseFloat(b.textContent) === r[hs[i]].rate) && /표본 부족/.test(d.querySelector('summary').innerText) === (r.signals < 15 || r[h].n < 15); });
      const xs = [...document.querySelectorAll('details.mu-bx')].map(d => { const e = d.closest('[data-t]'), x = M.rowOf(by.get(e.dataset.t), mm), k = M.xState(x.S); return { t: e.dataset.t, k, open: d.open, want: false }; });
      return { G, dup: G.filter(k => S.includes(k)), gw: all.filter(x => x.on.gold).map(x => x.s.ticker).sort().join(), rc, xs, n: G.length + S.length }; });
    ok(`${t} 황금신호 종목은 위 카드에만 · 기록에서 켜진 종목과 같음`, !a.dup.length && a.G.slice().sort().join() === a.gw, `${a.G.join()} · 아래 목록과 겹침 ${a.dup.length}`);
    ok(`${t} 승률은 접힌 한 줄 · 값은 기록의 최고 비율과 건수 그대로`, a.rc.every(Boolean), `${a.rc.length}종목`);
    ok(`${t} 교차 근거는 기본 접힘`, a.xs.every(x => x.open === x.want), a.xs.filter(x => x.open !== x.want).map(x => x.t + x.k).join());
    const xq = await p.evaluate(async () => { const d = [...document.querySelectorAll('details.mu-bx')]; for (const e of d) e.querySelector('summary').click(); await new Promise(r => setTimeout(r, 300)); const r = d.every(e => e.open && e.querySelector('.xb')); for (const e of d) e.querySelector('summary').click(); await new Promise(r => setTimeout(r, 200)); return r && d.every(e => !e.open); });
    ok(`${t} 교차 줄을 누르면 근거가 나오고 다시 누르면 접힘`, xq);
    const L = await p.locator('.mu-rc>summary').count(); let one = true, still = true;
    for (let i = 0; i < Math.min(L, 4); i++) { const e = p.locator('.mu-rc>summary').nth(i); await e.scrollIntoViewIfNeeded(); const y = await e.evaluate(n => n.getBoundingClientRect().top); await e.evaluate(n => n.click()); await p.waitForTimeout(350); const r = await e.evaluate(n => [document.querySelectorAll('.mu-rc[open]').length, n.parentNode.open, n.getBoundingClientRect().top]); if (r[0] !== 1 || !r[1]) one = false; if (Math.abs(r[2] - y) > 2) still = false; }
    if (L) { const e = p.locator('.mu-rc[open]>summary'); await e.evaluate(n => n.click()); await p.waitForTimeout(300); one = one && !await p.locator('.mu-rc[open]').count(); }
    ok(`${t} 한 번에 하나만 펼침 · 다시 누르면 접힘 · 누른 줄이 제자리`, one && still, `눌러 본 줄 ${Math.min(L, 4)}`);
    const c = await p.evaluate(() => { const L = q => { const v = q.match(/[\d.]+/g).map(Number).slice(0, 3).map(x => x / 255).map(x => x <= .03928 ? x / 12.92 : ((x + .055) / 1.055) ** 2.4); return .2126 * v[0] + .7152 * v[1] + .0722 * v[2]; }, bg = e => { while (e) { const c = getComputedStyle(e).backgroundColor; if (!/, 0(\.\d+)?\)$|transparent/.test(c)) return c; e = e.parentElement; } return 'rgb(255,255,255)'; };
      return [...document.querySelectorAll('.mu-c3 small,.mu-c3 .tn,.mu-c3 .ct b,.mu-new,.g2 .nm small,.g2 .xs span,.mu-sig .mu-tl em,.mu-sig .mu-stk .nm small,.mu-sig .mu-rc summary,.mu-sig .mu-xm')].map(e => { const a = L(getComputedStyle(e).color), b = L(bg(e)); return (Math.max(a, b) + .05) / (Math.min(a, b) + .05); }); });
    ok(`${t} 보조 글씨 대비 4.5 이상`, c.every(v => v >= 4.5), c.length ? `최저 ${Math.min(...c).toFixed(2)}` : '');
    ok(`${t} 접기 화면 넘침·오류 없음`, await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth) && !p.er.length, p.er.join().slice(0, 200)); await p.context().close();
  };
  const jump = async en => {
    const p = await open(390, { en }), t = `390px${en ? ' EN' : ''}`;
    const r = await p.evaluate(() => { const M = window.__muKit, mm = new Map(currentMultiRanked().map(x => [x.ticker, x])), bad = []; let n = 0;
      allStocks().filter(s => !s._benchmark).forEach(s => { const x = M.rowOf(s, mm), S = x && x.S; if (!S) return; const k = M.xState(S), a = M.xParts(S), R = M.xRows(S); n++;
        if (['ok', 'sig'].includes(k) !== (a.length > 1 && k !== 'clash')) bad.push(s.ticker + ' 개수'); const bear = S.cRisk || S.risk.some(g => ['orange', 'red'].includes(g[0].kind)), hit = !S.tUn && !S.cUn && !bear && !!(S.buy || R.up.some(q => q.site)) && (R.up.length > 0 || S.cBull); if (hit !== ['ok', 'sig'].includes(k)) bad.push(s.ticker + ' 규칙'); if (new Set(a).size !== a.length) bad.push(s.ticker + ' 중복'); });
      return { n, bad }; });
    ok(`${t} 교차 = 최근 3거래일 매수 신호 + 오늘의 신호·캔들 신호(전 종목 ${r.n})`, r.n > 100 && !r.bad.length, r.bad.slice(0, 5).join());
    const jp = await p.evaluate(async () => { const o = []; for (const b of document.querySelectorAll('.mu-c3 .jp')) { scrollTo(0, 0); await new Promise(r => setTimeout(r, 120)); const k = b.dataset.muJump; b.click(); await new Promise(r => setTimeout(r, 900)); const n = document.querySelector(k === 'gold' ? '.mu-gc:not([hidden])' : `.mu-stk[data-k="${k}"]`), y = n && n.getBoundingClientRect().top; o.push([k, !!n && y > -2 && y < innerHeight * .6]); } return o; });
    ok(`${t} 집계 화살표 → 아래 그 신호 종목 자리로 이동`, jp.every(x => x[1]), JSON.stringify(jp));
    const b = p.locator('.mu-stk .nm').first(); if (!await b.count()) { ok(`${t} 이름을 누르면 전체순위 카드로 이동(오늘 카드 없음 — 건너뜀)`, true); await p.context().close(); return; }
    const k = await b.getAttribute('data-rankgoto'); await p.locator(`.mu-stk .nm[data-rankgoto="${k}"]`).first().click();   /* 자료가 늦게 오면 첫 화면이 한 번 더 그려진다 — 누르는 순간의 단추를 다시 찾는다 */ await p.waitForTimeout(1500);
    const g = await p.evaluate(k => { const f = [...document.querySelectorAll('.focus, .card')].find(e => e.innerText && e.innerText.includes(k) && e.getBoundingClientRect().top > -5 && e.getBoundingClientRect().top < innerHeight / 2); return { tab: state.tab, open: state.expanded.includes(k), seen: !!f }; }, k);
    ok(`${t} 이름을 누르면 전체순위의 그 종목 카드로 이동해 펼침`, g.tab === 'all' && g.open && g.seen && !p.er.length, JSON.stringify(g) + p.er.join().slice(0, 120));
    for (const q of ['.mu-c3 .nms button', '.g2 .nm']) { await p.evaluate(() => { document.querySelector('#tabs [data-tab=theme]').click(); scrollTo(0, 0); }); await p.waitForTimeout(700); const e = p.locator(q).last(); if (!await e.count()) continue; const k2 = await e.getAttribute('data-rankgoto'); await e.click();
      const g2 = await p.waitForFunction(k => { const f = [...document.querySelectorAll('.focus, .card, .stock')].find(e => e.innerText && e.innerText.includes(k) && e.getBoundingClientRect().top > -5 && e.getBoundingClientRect().top < innerHeight / 2); return state.tab === 'all' && state.expanded.includes(k) && !!f; }, k2, { timeout: 6000 }).then(() => true, () => false); ok(`${t} ${q === '.g2 .nm' ? '황금신호' : '집계'}의 종목 이름 → 전체순위 카드 펼침`, g2, k2); }
    await p.context().close();
  };
  /* 추천기능: 도움말 목록에서 신호 4단계 피라미드 바로 아래 줄에만 있고(2026-12-31 사용자 승인: 피라미드가 맨 위), 누르면 기존 안내 창이 열린다. 머리글·떠 있는 버튼은 없다 */
  const reco = async (w, en) => {
    const p = await open(w, { en }), t = `${w}px${en ? ' EN' : ''}`, seen = [];
    for (const k of ['theme', 'all', 'econ', 'help']) { if (!await p.$(`#tabs [data-tab=${k}]`)) continue; await p.click(`#tabs [data-tab=${k}]`); await p.waitForTimeout(k === 'help' ? 1500 : 400); seen.push(await p.evaluate(k => { const v = e => !!e && e.getClientRects().length > 0; return [k, v(document.getElementById('recoGuideBtn')), document.querySelectorAll('.reco-fab').length, [...document.querySelectorAll('[data-hx-reco]')].filter(v).length]; }, k)); }
    ok(`${t} 추천기능: 도움말에만 한 줄 · 머리글과 떠 있는 버튼 없음`, seen.length === 4 && seen.every(([k, h, f, r]) => !h && !f && r === (k === 'help' ? 1 : 0)), JSON.stringify(seen));
    const L = await p.evaluate(() => { const s = document.querySelector('.hx-sh'), r = s.querySelector('[data-hx-reco]'), q = r.getBoundingClientRect(); return { first: (L => L[0] && L[0].dataset.hx === 'pyr' && L[1] === r)([...s.querySelectorAll('.hx-pyw>details>summary,.hx-pyw>details,button,summary')].filter((e, i, a) => e.dataset.hx || e === r)), svg: !!r.querySelector('svg'), h: q.height, over: document.documentElement.scrollWidth - innerWidth, ko: /[가-힣]/.test(r.textContent), rows: s.querySelectorAll(':scope>details').length, hv: !!s.querySelector('[data-hx=hv]') }; });
    ok(`${t} 피라미드 줄이 맨 위, 추천기능이 바로 아래 · 기존 목록 그대로`, L.first && L.svg && L.h >= 44 && L.over <= 0 && L.ko === !en && L.rows >= 6 && L.hv === !en, JSON.stringify(L));
    await p.click('[data-hx-reco]'); await p.waitForTimeout(300); ok(`${t} 누르면 기존 안내 창`, await p.evaluate(() => { const m = document.querySelector('.reco-guide'); return !!m && m.getClientRects().length > 0 && m.querySelectorAll('.guide-block').length === 4; }));
    ok(`${t} 추천기능 화면 오류 없음`, !p.er.length, p.er.join());
  };
  /* 도움말: 아이콘·이름·배지·STEP 영상 기본 펼침 */
  const help = async (w, dark) => {
    const p = await open(w), t = `${w}px${dark ? ' 다크' : ''} 도움말`; if (dark) await p.click('#themeBtn'); await p.click('#tabs [data-tab=help]'); await p.waitForSelector('.hx-sh [data-hv="1"]');
    const get = () => p.evaluate(() => { const S = document.querySelector('.hx-sh'), R = [...S.querySelectorAll('.hx-go,.hx-r>summary')], I = R.map(r => r.querySelector('.hx-ic')), st = S.querySelector('[data-hv="1"]').closest('details'); return { n: R.length, ic: I.filter(x => x && x.querySelector('svg')).length, sz: [...new Set(I.map(x => Math.round(x.getBoundingClientRect().width)))], x: [...new Set(I.map(x => Math.round(x.getBoundingClientRect().left)))], tx: R.map(r => r.innerText).join(' '), step: st.open, others: [...S.querySelectorAll('.hx-r')].filter(d => d !== st && d.open).length, over: document.documentElement.scrollWidth - innerWidth }; });
    const a = await get(); ok(`${t}: 줄마다 같은 크기·같은 자리의 아이콘`, a.n >= 9 && a.ic === a.n && a.sz.length === 1 && a.x.length === 1, `${a.n}줄 ${a.sz}px`);
    ok(`${t}: 이름 '황금신호 성공사례·개별주 대표사례' · 건수 배지와 이모지 없음`, /황금신호 성공사례/.test(a.tx) && /개별주 대표사례/.test(a.tx) && !/전체 \d+건|사례 \d+건/.test(a.tx) && !/\p{Extended_Pictographic}|\p{Regional_Indicator}/u.test(a.tx));
    await p.evaluate(() => [...document.querySelectorAll('.hx-sh .hx-r')].find(d => !d.querySelector('[data-hv="1"]')).querySelector('summary').click()); await p.waitForTimeout(500); const b = await get();
    ok(`${t}: STEP 영상만 기본 펼침 · 다른 줄을 열어도 그대로 · 넘침·오류 없음`, a.step && !a.others && b.step && b.others === 1 && a.over <= 0 && b.over <= 0 && !p.er.length, p.er.join().slice(0, 200)); await p.context().close();
  };
  /* STEP 01: 8장면 · 37.2초 · 자막 한 줄 · 장면마다 실제 화면 조각 · 저장값 변화 없음 */
  /* 녹음 소리 = 화면 시계와 같은 자리 · 건너뛰기·음소거·멈춤·닫기를 따라간다. 파일이 없거나 이 브라우저가 mp3를 못 틀면(리눅스 WebKit) 기기 음성으로 바뀌고 화면은 계속 나와야 한다 */
  const step1 = async (w, noFile) => {
    const p = await open(w), t = `${w}px STEP 01${noFile ? ' 소리 파일 없음' : ''}`; if (noFile) await p.route('**/hv-s01.mp3*', x => x.abort()); await p.click('#tabs [data-tab=help]'); await p.waitForSelector('[data-hv="1"]'); await p.evaluate(() => { window.__say = 0; try { (window.__ss = speechSynthesis).speak = () => { window.__say++; }; } catch (e) {} const A = window.Audio; window.Audio = function (u) { return (window.__au = new A(u)); }; });
    const mem = () => p.evaluate(() => JSON.stringify(Object.entries(localStorage).filter(([k]) => k !== "ss-ai-tip-seen").sort()))   /* AI 비서 말풍선의 '봤음' 표시는 영상과 무관 */, m0 = await mem(); ok(`${t}: 누르기 전에는 소리 파일을 받지 않음`, await p.evaluate(() => !window.__au && !performance.getEntriesByType('resource').some(x => /hv-s01/.test(x.name)))); await p.click('[data-hv="1"]'); await p.waitForFunction(() => window.hvScenes && window.hvScenes[1] && document.querySelector('.hvp-fr'));
    const r = await p.evaluate(async () => { const s = window.hvScenes[1], o = []; for (let i = 0; i < s.steps.length; i++) { document.querySelectorAll('.hvp .hvp-sg')[i].click(); await new Promise(q => setTimeout(q, 700)); const c = document.querySelector('.hvp-cap'), d = document.querySelector('.hvp-fr').contentDocument, v = d.querySelector('.hv1-s.on'), st = s.steps[i], cap0 = st.cap, fit = () => Math.round(c.getBoundingClientRect().height / parseFloat(getComputedStyle(c).lineHeight)) <= 1 && c.scrollWidth <= c.clientWidth && parseFloat(getComputedStyle(c).fontSize) >= 14, w = []; const on = !!v && v.innerText.length > 40, txt = c.textContent.trim().length > 4; let all = true; for (const t of [cap0, ...st.b.map(x => x.cap).filter((x, n, a) => x && a.indexOf(x) === n)]) { st.cap = t; document.querySelectorAll('.hvp .hvp-sg')[i].click(); await new Promise(q => setTimeout(q, 60)); all = all && c.textContent === t && fit(); w.push(c.scrollWidth + '/' + c.clientWidth + ' ' + getComputedStyle(c).fontSize); } st.cap = cap0; o.push([all, on, txt, w.join(' · ')]); } return { n: s.steps.length, ms: s.steps.reduce((a, x) => a + x.d, 0), o, w: document.querySelector('.hvp-fr').offsetWidth }; });
    ok(`${t}: 8장면 · 37.2초 · 자막 한 줄(잘림 없음 · 14px 이상) · 화면 있음`, r.n === 8 && r.ms === 37200 && r.o.every(x => x.every(Boolean)) && r.w <= 400, JSON.stringify(r));
    const au = () => p.evaluate(() => { const a = window.__au, ck = document.querySelector('.hvp-ck'); return { t: +a.currentTime.toFixed(2), p: a.paused, m: a.muted, e: !!a.error, say: window.__say, mu: (document.querySelector('.hvp [data-a=mu]') || { getAttribute() {} }).getAttribute('aria-pressed') === 'true', ck: ck ? +ck.textContent.slice(2, 4) : -1 }; }), hit = k => p.evaluate(k => document.querySelector(`.hvp [data-a=${k}]`).click(), k);
    /* 소리 준비가 느린 브라우저: 화면이 소리를 기다린다. 소리가 나아가거나(차이 1.3초 안) 4초 뒤 기기 음성으로 바뀌거나, 둘 중 하나여야 한다 */
    await p.evaluate(() => document.querySelectorAll('.hvp .hvp-sg')[4].click()); let a1, gone, far = 0; for (let k = 0; k < 32; k++) { await p.waitForTimeout(250); a1 = await au(); gone = a1.e || (a1.p && a1.say > 0); if (!gone && !a1.p) far = Math.max(far, Math.abs(a1.t - a1.ck)); if (k >= 5 && (gone ? a1.ck >= 22 : a1.t > 22)) break; }
    if (gone || noFile) {
      /* 브라우저가 소리를 막으면(누른 지 오래됨 등) 스피커가 '꺼짐'으로 보여야 하고, 켜면 바로 읽어야 한다. 막히지 않았는데 조용하면 실패 */
      const blk = a1.mu; let aw = a1; if (blk) { await hit('mu'); await p.waitForTimeout(300); aw = await au(); }
      ok(`${t}: 소리 파일을 못 틀면 기기 음성으로 바뀌고 화면은 계속${blk ? '(브라우저가 소리를 막음 → 스피커를 켜면 읽음)' : ''}`, gone && !aw.mu && (aw.say > 0 || !(await p.evaluate(() => 'speechSynthesis' in window))) && a1.ck >= 22, JSON.stringify([a1, aw]));
    }
    else {
      ok(`${t}: 소리와 화면이 같은 자리(5번째 장면)`, !a1.p && !a1.m && a1.say === 0 && a1.t > 22 && a1.t < 24.5 && far < 1.3, JSON.stringify([a1, far]));
      await hit('mu'); const a2 = await au(); await hit('mu'); await hit('pp'); await p.waitForTimeout(200); const a3 = await au(); await p.waitForTimeout(500); const a4 = await au(); await hit('pp'); let a5; for (let k = 0; k < 16; k++) { await p.waitForTimeout(250); a5 = await au(); if (a5.t > a4.t) break; }
      ok(`${t}: 음소거 · 멈춤 · 이어 보기를 소리도 따라감`, a2.m && !a3.m && a3.p && Math.abs(a4.t - a3.t) < .05 && !a5.p && a5.t > a4.t, JSON.stringify([a2, a3, a4, a5]));
    }
    /* 손가락 밀기: 오른쪽 = 같은 영상의 다음 구간, 왼쪽 = 이전 구간, 위아래·짧은 스침은 무시 */
    const sw = await p.evaluate(async () => { const m = document.querySelector('.hvp-stage'), n = () => parseInt(document.querySelector('.hvp-ix').textContent, 10);
      const s = (dx, dy) => { const e = (t, x, y) => { const o = { clientX: x, clientY: y }, v = new Event(t, { bubbles: true }); v.touches = t === 'touchend' ? [] : [o]; v.changedTouches = [o]; m.dispatchEvent(v); }; e('touchstart', 150, 300); e('touchend', 150 + dx, 300 + dy); return n(); };
      document.querySelectorAll('.hvp .hvp-sg')[2].click(); const o = [n(), s(90, 5), s(90, -8), s(-90, 0), s(20, 0), s(60, 200)]; return o; });
    ok(`${t}: 오른쪽으로 밀면 다음 구간 · 왼쪽은 이전 · 위아래와 짧은 스침은 그대로`, sw.join() === '3,4,5,4,4,4', sw.join());
    await p.click('.hvp [data-a=x]').catch(() => p.keyboard.press('Escape')); await p.waitForTimeout(300);
    ok(`${t}: 닫힘 · 소리 멈춤 · 저장값 그대로 · 오류 없음`, await p.evaluate(() => !document.querySelector('.hvp') && window.__au.paused) && await mem() === m0 && !p.er.length, p.er.join().slice(0, 200)); await p.context().close();
  };
  /* STEP 02 ~ 07: 장면 수 · 길이 · 자막 한 줄 · 장면마다 화면 있음 · 누르기 전 소리 0 · 저장값(장바구니·별표) 변화 없음 */
  const stepN = async (n, cnt, ms, w, dark) => {
    const p = await open(w), t = `${w}px STEP 0${n}${dark ? ' 다크' : ''}`; if (dark) await p.click('#themeBtn'); await p.click('#tabs [data-tab=help]'); await p.waitForSelector(`[data-hv="${n}"]`);
    const mem = () => p.evaluate(() => JSON.stringify([Object.entries(localStorage).filter(([k]) => k !== 'ss-ai-tip-seen').sort(), state.cart, state.holdings])), m0 = await mem(), pre = await p.evaluate(n => performance.getEntriesByType('resource').filter(x => x.name.includes('hv-s0' + n)).length, n);
    await p.click(`[data-hv="${n}"]`); await p.waitForFunction(n => window.hvScenes && window.hvScenes[n] && document.querySelector('.hvp-fr'), n);
    const r = await p.evaluate(async n => { const s = window.hvScenes[n], bad = []; for (let i = 0; i < s.steps.length; i++) { document.querySelectorAll('.hvp .hvp-sg')[i].click(); await new Promise(q => setTimeout(q, 450)); const c = document.querySelector('.hvp-cap'), d = document.querySelector('.hvp-fr').contentDocument, v = [...d.body.querySelectorAll('.on')].some(e => e.innerText && e.innerText.trim().length > 40) || d.body.innerText.trim().length > 40, one = Math.round(c.getBoundingClientRect().height / parseFloat(getComputedStyle(c).lineHeight)) <= 1 && c.scrollWidth <= c.clientWidth; if (!v || !one || c.textContent.trim().length < 5) bad.push([i + 1, v, one, c.textContent]); } return { n: s.steps.length, ms: s.steps.reduce((a, x) => a + x.d, 0), bad }; }, n);
    ok(`${t}: ${cnt}장면 · ${ms / 1000}초 · 자막 한 줄 · 화면 있음 · 누르기 전에는 받지 않음`, !pre && r.n === cnt && r.ms === ms && !r.bad.length, JSON.stringify([pre, r]));
    await p.click('.hvp [data-a=x]').catch(() => p.keyboard.press('Escape')); await p.waitForTimeout(300); ok(`${t}: 닫힘 · 저장값 그대로 · 오류 없음`, await p.evaluate(() => !document.querySelector('.hvp')) && await mem() === m0 && !p.er.length, p.er.join().slice(0, 200)); await p.context().close();
  };
  /* 절전모드 색 보정: 삼성 인터넷의 밝은 테마에만. 다크 테마와 다른 브라우저에는 아무 영향이 없어야 한다 */
  const tone = async () => {
    const f = p => p.evaluate(() => [document.documentElement.hasAttribute('data-sb'), /sbTone/.test(getComputedStyle(document.documentElement).filter), document.querySelectorAll('#sbTone').length]);
    const p = await open(390, { ua: 'Mozilla/5.0 (Linux; Android 16; K) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/28.0 Chrome/130.0.0.0 Mobile Safari/537.36' }), q = await open(390), a = await f(p), n = await f(q);
    const v = await p.evaluate(() => ['R', 'G', 'B'].map(k => { const t = document.querySelector('#sbTone feFunc' + k).getAttribute('tableValues').split(' ').map(Number), y = c => { const x = c / 255 * 32, i = Math.min(31, x | 0); return Math.round((t[i] + (t[i + 1] - t[i]) * (x - i)) * 255); }; return [y(31), y(255), y(128), t.every((x, i) => !i || x >= t[i - 1])]; }));
    if (await p.evaluate(() => document.documentElement.dataset.theme !== 'dark')) await p.click('#themeBtn'); const d = await f(p);
    ok('절전모드 색 보정: 삼성 인터넷 밝은 테마만 · 다크와 다른 브라우저는 그대로', a.join() === 'true,true,1' && d.join() === 'true,false,1' && n.join() === 'false,false,0' && !p.er.length, JSON.stringify([a, d, n]));
    ok('절전모드 색 보정: 회색(31)은 남색(23·30·41)으로 · 흰색과 중간색은 그대로', v.every(x => x[1] === 255 && x[2] === 128 && x[3]) && [23, 30, 41].every((c, i) => Math.abs(v[i][0] - c) <= 1), JSON.stringify(v));
    await p.context().close(); await q.context().close();
  };
  /* 인자로 묶음 이름을 주면 그 묶음만(로컬에서 나눠 돌릴 때). 인자가 없으면 전부 — CI는 항상 전부 돈다 */
  const G = { help: async () => { await Promise.all([help(390), help(344, true), step1(390)]); await Promise.all([step1(1280), step1(344, true)]); await G.steps(); }, steps: () => Promise.all([stepN(2, 7, 39900, 390), stepN(3, 17, 62600, 390), stepN(3, 17, 62600, 344, true)]).then(() => Promise.all([stepN(4, 12, 53100, 390), stepN(5, 13, 52100, 390), stepN(6, 10, 45100, 390), stepN(7, 12, 44500, 344, true)])), one: () => Promise.all([one(390), one(884), one(390, true)]), reco: () => Promise.all([reco(344), reco(884), reco(390, true)]), jump: () => Promise.all([classic(), jump(), jump(true), rep(), tone()]), fold: () => Promise.all([fold(390), fold(344, true), fold(884)]) }, want = process.argv.slice(2);
  for (const k of want.length ? want : Object.keys(G).filter(k => k !== 'steps')) await G[k]();   /* steps는 help 안에서 돈다 */
  await b.close(); srv.close(); console.log(bad ? `실패 ${bad}` : '모두 통과'); process.exit(bad ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
