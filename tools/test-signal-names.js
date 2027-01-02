/* 신호 이름 통일(황금·기회·정밀·매수신호) + 신호 4단계 피라미드(sig-pyramid.js) 회귀 시험 — 표시만 본다. 2026-12-31.
   사용: (저장소 루트에서) node tools/test-signal-names.js   (BROWSER=webkit 가능 · V=1이면 통과도 찍는다)
   외부 주소는 전부 끊고 저장소 파일만 쓴다. 옛 이름은 주석·원장·JSON에는 남아 있고(원장 불변), 화면에는 한 글자도 나오면 안 된다. */
const http = require('http'), fs = require('fs'), path = require('path'), PW = require('playwright'), ROOT = path.join(__dirname, '..');
const TY = { html: 'text/html', js: 'text/javascript', json: 'application/json', css: 'text/css', svg: 'image/svg+xml', webp: 'image/webp' };
let bad = 0, n = 0;
const ok = (t, c, x = '') => { n++; if (!c) bad++; if (!c || process.env.V) console.log(c ? '통과' : '실패', t, x); };
const OLD = '강한\\s?다중|다중\\s?신호|강한\\s?매수|일반\\s?다중|strict multi|strong (?:multi|buy)|multi[- ]signal';

/* 1. 피라미드에 적힌 조건 숫자 = index.html의 실제 판정 숫자. 산식을 고치면 여기서 걸린다 */
const src = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8'), py = fs.readFileSync(path.join(ROOT, 'sig-pyramid.js'), 'utf8');
const pick = (re, s = src) => { const m = s.match(re); return m ? m.slice(1).map(Number).join() : null; };
const cond = k => { const a = py.indexOf('const C = k'), b = py.indexOf(`    ${k}: [`, a); return py.slice(b, py.indexOf('\n', b)); };
const same = (t, a, b) => ok(`조건 숫자 ${t}`, a !== null && a === b, `판정 ${a} · 화면 ${b}`);
same('정밀(볼밴·RSI)', pick(/function generalTierGate\(s\)\{\s*return has\(s\.bb_pos\) && s\.bb_pos<=(\d+) && has\(s\.rsi\) && s\.rsi<=(\d+);/), pick(/볼린저밴드 위치 <b>(\d+) 이하.*?RSI <b>(\d+) 이하/, cond('pre')));
same('기회(볼밴·당일)', pick(/function strictMultiGate\(s\)\{\s*return has\(s\.bb_pos\)&&s\.bb_pos<=(\d+) && has\(s\.change_1d\)&&s\.change_1d<=(\d+);/), pick(/볼린저밴드 위치 <b>(\d+) 이하.*?당일 상승 <b>(\d+)% 이하/, cond('opp')));
same('기회(VXN)', pick(/const strict=has\(s\.market_vxn\) && s\.market_vxn>=(\d+) && strictMultiGate/), pick(/\(VXN\) <b>(\d+) 이상/, cond('opp')));
same('기회(3일 누적)', pick(/const strictChase = !has\(s\.run3_sum\) \|\| s\.run3_sum\/levX\(s\.ticker\) <= (\d+);/), pick(/3일 누적 <b>(\d+)% 이하/, cond('opp')));

(async () => {
  const srv = http.createServer((q, r) => { const f = path.join(ROOT, decodeURIComponent(q.url.split('?')[0]).replace(/\.\./g, '')); fs.readFile(f, (e, b) => { if (e) { r.writeHead(404); return r.end(); } r.writeHead(200, { 'content-type': TY[path.extname(f).slice(1)] || 'application/octet-stream' }); r.end(b); }); });
  await new Promise(r => srv.listen(0, r));
  const base = `http://localhost:${srv.address().port}/index.html`, B = await PW[process.env.BROWSER || 'chromium'].launch();
  const open = async (w, o = {}) => {
    const c = await B.newContext({ viewport: { width: w, height: 844 }, hasTouch: w < 900 }), p = await c.newPage(); p.er = []; p.py = 0;
    p.on('pageerror', e => { if (!/^ResizeObserver loop/.test(e.message)) p.er.push(e.message); });
    await p.addInitScript(() => { try { localStorage.setItem('ss-ai-ok', '0'); } catch (e) {} });
    await p.route('**/*', async r => { const u = r.request().url(), m = u.match(/raw\.githubusercontent\.com\/[^/]+\/[^/]+\/main\/([^?]*)/);
      if (/sig-pyramid\.js/.test(u)) { p.py++; if (o.fail && p.py === 1) return r.abort(); }
      if (m && fs.existsSync(path.join(ROOT, m[1]))) return r.fulfill({ path: path.join(ROOT, m[1]), headers: { 'access-control-allow-origin': '*' } });
      return u.startsWith('http://localhost') ? r.continue() : r.abort(); });
    await p.goto(base + (o.en ? '?lang=en' : ''));
    await p.waitForFunction(() => typeof state !== 'undefined' && state.data && allStocks().length > 0 && document.querySelector('.mu-seg'), null, { timeout: 60000 });
    await p.waitForTimeout(o.en ? 3500 : 1000);
    if (o.dark) { await p.click('#themeBtn'); await p.waitForTimeout(150); }
    return p;
  };
  /* 지금 문서에 있는 글자(접힌 것 포함)와 이름표·설명 속성에서 옛 이름을 찾는다 */
  const scan = (p, tag, hit) => p.evaluate(([re, tag]) => { const R = new RegExp(re, 'i'), out = [], w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    while (w.nextNode()) { const e = w.currentNode.parentElement; if (e && !/^(SCRIPT|STYLE)$/.test(e.tagName) && R.test(w.currentNode.data)) out.push(tag + ': ' + w.currentNode.data.trim().slice(0, 70)); }
    document.querySelectorAll('[title],[aria-label],[placeholder],[alt]').forEach(e => ['title', 'aria-label', 'placeholder', 'alt'].forEach(a => { const v = e.getAttribute(a); if (v && R.test(v)) out.push(tag + ' ' + a + ': ' + v.slice(0, 70)); })); return out; }, [OLD, tag]).then(a => hit.push(...a));
  const closeAll = p => p.evaluate(() => { const m = document.getElementById('modal'); if (m) m.classList.remove('on'); document.querySelectorAll('.mu-pop,.mu-ov').forEach(e => e.classList.remove('on')); });

  /* 2. 모든 탭 × 브리핑·클래식 × 초보·전문가 × 한국어·영어에 옛 이름 0곳 */
  const sweep = async (en) => { const p = await open(390, { en }), hit = [], t = en ? 'EN ' : '';
    for (const cl of [false, true]) {
      const sw = await p.evaluate(cl => { const b = [...document.querySelectorAll('button')].find(e => e.offsetParent && (cl ? /^(클래식|Classic)$/ : /^(브리핑|Briefing)$/).test(e.textContent.trim())); if (b) b.click(); return !!b; }, cl); if (cl) ok(`${t}클래식 화면으로 전환`, sw); await p.waitForTimeout(900); await scan(p, cl ? '클래식' : '브리핑', hit);
    }
    for (const k of ['theme', 'all', 'econ', 'help']) { if (!await p.$(`#tabs [data-tab=${k}]`)) continue; await p.click(`#tabs [data-tab=${k}]`); await p.waitForTimeout(k === 'econ' ? 2500 : k === 'help' ? 1600 : 700); await scan(p, k, hit); }
    /* 도움말 줄을 전부 펼쳐 본다(한 번에 하나만 열리므로 차례로) */
    const N = await p.evaluate(() => document.querySelectorAll('.hx-sh details').length);
    for (let i = 0; i < N; i++) { const go = await p.evaluate(i => { const d = document.querySelectorAll('.hx-sh details')[i]; if (!d) return false; const s = d.querySelector('summary'); if (!d.open && s) s.click(); return true; }, i); if (go) { await p.waitForTimeout(160); await scan(p, 'help#' + i, hit); } }
    /* 자주 여는 창: 신호 설명, 등급 기준, 60거래일 */
    const M = await p.evaluate(() => ['openSignalScoringHelp', 'openTimeline'].filter(f => typeof window[f] === 'function'));
    for (const f of M) { await p.evaluate(f => window[f](allStocks()[0].ticker), f); await p.waitForTimeout(250); await scan(p, f, hit); await closeAll(p); }
    ok(`${t}모든 화면에 옛 이름 0곳`, !hit.length, `${hit.length}곳 ${[...new Set(hit)].slice(0, 6).join(' | ')}`); if (en) { await p.waitForFunction(() => window.__i18n); const L = await p.evaluate(() => { const U = new Map(); allStocks().forEach(s => { const hs = histStocks(s) || []; hs.forEach((h, i) => { const r = Object.assign({}, s, h); if (i) withPrev(r, hs[i - 1]); const q = evaluate(r).line; if (q) U.set(q.replace(/\d[\d.,]*/g, '#'), q); }); }); return { n: U.size, o: [...U.values()].map(q => __i18n.tr(q)).filter(e => /[가-힣{}]/.test(e)) }; }); ok('EN 모든 기록일의 판정 근거 문장에 한글 없음', L.n > 30 && !L.o.length, `${L.n}종류 중 ${L.o.length} ${L.o.slice(0, 4).join(' | ')}`); }
    ok(`${t}훑는 동안 화면 오류 없음`, !p.er.length, p.er.join().slice(0, 200)); await p.context().close(); };

  /* 3. 피라미드: 도움말 첫 줄, 접힘이 기본, 펼칠 때만 받음, 네 층 순서, 층마다 세 가지 자료, 넘침 없음 */
  const pyr = async (w, o = {}) => { const p = await open(w, o), t = `${w}px${o.dark ? ' 다크' : ''}${o.en ? ' EN' : ''}`;
    await p.click('#tabs [data-tab=help]'); await p.waitForSelector('.hx-py');
    const a = await p.evaluate(() => { const L = [...document.querySelectorAll('.hx-sh details')]; return { first: L[0] && !!L[0].querySelector('#hxPyr'), open: L[0] && L[0].open, js: !!document.querySelector('script[src*="sig-pyramid"]') }; });
    ok(`${t} 도움말 첫 줄 · 접힘이 기본 · 펼치기 전에는 안 받음`, a.first && !a.open && !a.js && p.py === 0, JSON.stringify(a));
    await p.evaluate(() => document.querySelector('.hx-sh details summary').click());
    if (o.fail) { await p.waitForTimeout(700); const m = await p.evaluate(() => document.getElementById('hxPyr').textContent.trim()); ok(`${t} 못 받으면 안내 글`, m.length > 5 && !document_has(m), m.slice(0, 60)); await p.evaluate(() => document.querySelector('.hx-sh details summary').click()); await p.waitForTimeout(200); await p.evaluate(() => document.querySelector('.hx-sh details summary').click()); }
    await p.waitForSelector('#hxPyr svg.iso g[data-pick]', { timeout: 8000 });
    const b = await p.evaluate(() => { const r = document.getElementById('hxPyr'), G = [...r.querySelectorAll('g[data-pick]')]; return { k: G.map(g => g.dataset.pick).join(), y: G.map(g => Math.round(g.getBoundingClientRect().top)), h: G.map(g => g.getBoundingClientRect().height), tx: r.innerText, det: r.querySelectorAll('section').length, over: document.documentElement.scrollWidth - innerWidth }; });
    ok(`${t} 위에서부터 황금·기회·정밀·매수 · 처음엔 설명 없이 피라미드만`, b.k.split(',').map((k, i) => [k, b.y[i]]).sort((x, y) => x[1] - y[1]).map(x => x[0]).join() === 'gold,opp,pre,buy' && !b.det && b.over <= 0, JSON.stringify({ k: b.k, det: b.det, over: b.over }));
    ok(`${t} 누르는 자리 44px 이상`, Math.min(...b.h) >= 44, b.h.map(Math.round).join()); ok(`${t} 수익 보장이 아니라는 안내`, /보장하는 순서는 아니에요|does not promise/.test(b.tx));
    for (const k of ['gold', 'opp', 'pre', 'buy']) {
      await p.locator(`#hxPyr g[data-pick="${k}"] rect`).first().click(); await p.waitForTimeout(80); const R = [];
      const base0 = await p.evaluate(() => { const s = document.querySelector('#hxPyr section'); return s ? { k: s.dataset.k, mean: s.querySelector('.mean').textContent.length, li: s.querySelectorAll('.cd li').length, tiles: s.querySelectorAll('[data-tile]').length, opened: s.querySelectorAll('[data-tile][aria-expanded=true]').length } : null; });
      for (const id of ['fq', 'ht', 'cs']) { await p.click(`#hxPyr [data-tile="${id}"]`); await p.waitForTimeout(50); R.push(await p.evaluate(id => { const s = document.querySelector('#hxPyr section'), q = [...document.querySelectorAll('#hxPyr *')].filter(e => e.getBoundingClientRect().right > innerWidth + 1).length; return { q, over: document.documentElement.scrollWidth - innerWidth, fq: s.querySelectorAll('.fq>div').length, hr: s.querySelectorAll('.hr').length, cs: s.querySelectorAll('.cs>div').length, none: /자료가 아직|Not enough/.test(s.textContent), ko: /[가-힣]/.test(document.getElementById('hxPyr').textContent.replace(/HD|KODEX/g, '')) }; }, id)); }
      await p.click('#hxPyr [data-tile="ht"]'); await p.click('#hxPyr [data-src="live"]'); const lv = await p.evaluate(() => document.querySelectorAll('#hxPyr .hr').length); await p.click('#hxPyr [data-src="bt"]');
      ok(`${t} ${k}: 뜻 한 문장 · 조건 · 자료 세 칸(처음엔 접힘)`, base0 && base0.k === k && base0.mean > 15 && base0.li >= 3 && base0.tiles === 3 && !base0.opened, JSON.stringify(base0));
      ok(`${t} ${k}: 발생 빈도 네 층 비교 · 기간별 적중률 · 실제 사례 · 넘침 없음`, R[0].fq === 4 && R[1].hr >= 3 && R[2].cs >= 1 && lv >= 3 && R.every(x => !x.none && x.over <= 0 && !x.q), JSON.stringify({ R, lv }));
      if (o.en) ok(`${t} ${k}: 영어 화면에 한글 없음`, R.every(x => !x.ko));
    }
    await p.click('#hxPyr [data-go="-1"]'); ok(`${t} 이전 층 화살표`, await p.evaluate(() => document.querySelector('#hxPyr section').dataset.k) === 'pre');
    await p.locator('#hxPyr g[data-pick="pre"] rect').first().click(); ok(`${t} 같은 층을 다시 누르면 접힘`, !await p.evaluate(() => document.querySelectorAll('#hxPyr section').length));
    await p.focus('#hxPyr g[data-pick="opp"]'); await p.keyboard.press('Enter'); ok(`${t} 키보드로도 열림`, await p.evaluate(() => (document.querySelector('#hxPyr section') || { dataset: {} }).dataset.k) === 'opp');
    ok(`${t} 피라미드 화면 오류 없음`, !p.er.length, p.er.join().slice(0, 200)); await p.context().close(); };
  const document_has = m => new RegExp(OLD, 'i').test(m);

  /* 4. 숫자 = 사이트가 이미 쓰는 값. 첫 화면 ⓘ 설명 창과 클래식 설명 창에서 바로 넘어온다 */
  const link = async () => { const p = await open(390);
    for (const [k, want] of [['gold', 'gold'], ['strict', 'opp'], ['multi', 'pre'], ['strong', 'buy']]) {
      const s = await p.evaluate(k => { const b = document.querySelector(`[data-mu-pop="${k}"]`); if (b) { b.click(); return true; } return false; }, k);
      if (!s) { ok(`ⓘ ${k} 단추 있음`, false); continue; } await p.waitForSelector('[data-mu-pyr]', { timeout: 3000 }).catch(() => {});
      const has = await p.$('[data-mu-pyr]'); ok(`ⓘ ${k} 설명 창에 피라미드로 가는 단추`, !!has); if (!has) continue;
      await p.click('[data-mu-pyr]'); await p.waitForSelector('#hxPyr section', { timeout: 8000 }); ok(`ⓘ ${k} → 도움말의 그 층이 펼쳐짐`, await p.evaluate(() => document.querySelector('#hxPyr section').dataset.k) === want); await p.click('#tabs button >> nth=0'); await p.waitForTimeout(500); }
    const V = await p.evaluate(async () => { hxPyramid('buy'); const HS = { opp: 'strict', pre: 'multi', buy: 'strong', gold: 'gold' }, hv = k => [1, 3, 5, 10].map(d => { const c = HR.c[hitLand].s[HS[k]][d]; return c[1] + '%/' + c[0]; }); await new Promise(r => setTimeout(r, 900)); const out = [], H = document.getElementById('hxPyr'), t = VALID_BT.table, L = strategyValidation(), rd = () => [...H.querySelectorAll('.hr')].map(e => e.querySelector('b').textContent + '/' + e.querySelector('small').textContent.replace(/\D/g, ''));
      const go = k => { if ((H.querySelector('section') || { dataset: {} }).dataset.k !== k) H.querySelector(`g[data-pick="${k}"]`).dispatchEvent(new MouseEvent('click', { bubbles: true })); const b = H.querySelector('[data-tile="ht"]'); if (b.getAttribute('aria-expanded') !== 'true') b.click(); };
      for (const [k, a, b] of [['opp', 'strict', '_strict'], ['pre', 'multi', 'multi'], ['buy', 'strongBuy', '_strongBuy']]) { go(k); H.querySelector('[data-src="bt"]').click(); const w1 = HR ? hv(k) : [1, 3, 5].map(d => t[a][d].rate + '%/' + t[a][d].n), g1 = rd(); if (w1.join() !== g1.join()) out.push(k + ' 3년 ' + g1 + ' ≠ ' + w1); H.querySelector('[data-src="live"]').click(); const w2 = [1, 3, 5, 10].map(d => (L[b][d].rate == null ? '–' : L[b][d].rate + '%') + '/' + L[b][d].n), g2 = rd(); if (w2.join() !== g2.join()) out.push(k + ' 실제 ' + g2 + ' ≠ ' + w2); }
      go('gold'); H.querySelector('[data-src="bt"]').click(); const w = HR ? hv('gold') : [GOLD_3Y.us, GOLD_3Y.kr].flatMap(o => [3, 5, 10].map(d => o['r' + d] + '%/' + o.n)), g = rd(); if (w.join() !== g.join()) out.push('gold ' + g + ' ≠ ' + w); return out; });
    ok('적중률·건수 = 도움말 승률표와 같은 값', !V.length, V.join(' | ').slice(0, 400));
    const one = await p.evaluate(async () => { const L = [...document.querySelectorAll('.hx-sh details')], b = L.find((d, i) => i && !d.open && d.querySelector('summary')); b.querySelector('summary').click(); await new Promise(r => setTimeout(r, 400)); return [L[0].open, b.open]; }); ok('다른 도움말을 펼치면 피라미드는 접힘(한 번에 하나)', !one[0] && one[1], one.join());
    ok('연결 화면 오류 없음', !p.er.length, p.er.join().slice(0, 200)); await p.context().close(); };

  const jobs = [() => sweep(false), () => sweep(true), () => pyr(390), () => pyr(344, { dark: true }), () => pyr(884), () => pyr(1280, { dark: true }), () => pyr(390, { en: true }), () => pyr(390, { fail: true }), link], run = async () => { while (jobs.length) { const j = jobs.shift(); try { await j(); } catch (e) { ok('시험이 끝까지 돎', false, String(e.message || e).slice(0, 300)); } } };
  await Promise.all([run(), run(), run()]);
  await B.close(); srv.close(); console.log(`${process.env.BROWSER || 'chromium'}: ${n}가지 확인 · 실패 ${bad}`); process.exit(bad ? 1 : 0);
})();
