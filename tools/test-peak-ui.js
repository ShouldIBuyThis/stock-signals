/* 고점판독기 화면(peak-ui.js) 회귀 시험 — 표시만 본다. 사용: (저장소 루트에서) node tools/test-peak-ui.js
   외부 주소는 전부 끊고 저장소 파일만 쓴다. 별표 종목은 그날 자료에서 상태별로 고르므로 종목·신호가 바뀌어도 시험이 깨지지 않는다. */
const http = require('http'), fs = require('fs'), path = require('path'), PW = require('playwright'), ROOT = path.join(__dirname, '..');
const TY = { html: 'text/html', js: 'text/javascript', json: 'application/json', css: 'text/css', svg: 'image/svg+xml' };
let bad = 0;
const ok = (n, c, x = '') => { if (!c) bad++; console.log(c ? '통과' : '실패', n, x); };
const HG = /[가-힣]/, EMO = /\p{Extended_Pictographic}/u, DEV = /분석하기|#1|#3|∩|미사용|사전등록|실험실|backtest|docs\//, FILES = /\/((?:peak|trim|theme-flow)[\w.-]*\.json)/;
/* 글자 조각 목록 — 이름표 하나하나를 비교한다 */
const TXT = `window.__T=h=>{const t=document.createElement('template');t.innerHTML=h;const o=[];(function w(n){n.childNodes.forEach(c=>c.nodeType===3?o.push(c.nodeValue):w(c))})(t.content);return o.map(x=>x.replace(/\\s+/g,' ').trim()).filter(Boolean)};window.__L=e=>{const o=[];(function w(n){n.childNodes.forEach(c=>c.nodeType===3?o.push(c.nodeValue):w(c))})(e);return o.map(x=>x.replace(/\\s+/g,' ').trim()).filter(Boolean)}`;

(async () => {
  const srv = http.createServer((q, r) => {
    const f = path.join(ROOT, decodeURIComponent(q.url.split('?')[0]).replace(/\.\./g, ''));
    fs.readFile(f, (e, b) => { if (e) { r.writeHead(404); return r.end(); } r.writeHead(200, { 'content-type': TY[path.extname(f).slice(1)] || 'application/octet-stream' }); r.end(b); });
  });
  await new Promise(r => srv.listen(0, r));
  const base = `http://localhost:${srv.address().port}/index.html`, b = await PW[process.env.BROWSER || 'chromium'].launch();

  const open = async (w, o = {}) => {
    const c = await b.newContext({ viewport: { width: w, height: 844 }, colorScheme: o.dark ? 'dark' : 'light' }), p = await c.newPage();
    p.er = []; p.rq = []; p.cut = o.cut || null; p.on('pageerror', e => { if (!/^ResizeObserver loop/.test(e.message)) p.er.push(e.message); });
    await p.route('**/*', async r => {
      const u = r.request().url(), m = u.match(/raw\.githubusercontent\.com\/[^/]+\/[^/]+\/main\/([^?]*)/), f = (u.match(FILES) || [])[1];
      if (f) p.rq.push(f);
      if (o.old && /peak-ui\.js/.test(u) || p.cut && p.cut.test(u)) return r.abort();
      if (m && fs.existsSync(path.join(ROOT, m[1]))) return r.fulfill({ path: path.join(ROOT, m[1]), headers: { 'access-control-allow-origin': '*' } });
      return u.startsWith('http://localhost') ? r.continue() : r.abort();
    });
    await p.goto(base + (o.en ? '?lang=en' : ''));
    await p.waitForFunction(old => typeof state !== 'undefined' && state.data && allStocks().length > 0 && document.querySelector('.mu-seg') && (old || window.__pkKit), !!o.old, { timeout: 60000 });
    await p.waitForTimeout(o.en ? 4000 : 800); await p.evaluate(TXT);
    /* 별표: 조합이 완성된 종목(있으면, 아래에서 추가) · 신호가 켜진 종목 둘 · 급등 구간은 아니지만 지표가 켜진 종목 · 급등 구간이지만 꺼진 종목 · 대상 아닌 종목 · 자료 없는 종목 · 목록에서 빠진 종목 */
    p.tk = await p.evaluate(() => {
      const A = allStocks().filter(s => !s._benchmark), run = s => s.peak_reader && (s.peak_reader.run || s.peak_reader.run_recent), on = s => Object.keys((s.peak_reader || {}).on || {}).length;
      const L = [...new Set([...A.filter(s => run(s) && on(s)).sort((a, b) => on(b) - on(a)).slice(0, 2), A.find(s => !run(s) && on(s)), A.find(s => run(s) && !on(s)), A.find(s => s.peak_reader && !run(s)), A.find(s => !s.peak_reader)])].filter(Boolean).map(s => s.ticker);
      state.holdings = [...L, 'ZZZZ']; return state.holdings.slice();
    });
    if (!o.old) p.tk = await p.evaluate(j => { const had = PR_HL; PR_HL = j; const c = allStocks().filter(s => prHlMatch(s).length).slice(0, 2).map(s => s.ticker); PR_HL = had; state.holdings = [...new Set([...c, ...state.holdings])]; return state.holdings.slice(); }, JSON.parse(fs.readFileSync(path.join(ROOT, 'backtest/peak-highlights.json'), 'utf8')));
    return p;
  };
  const sig = p => p.evaluate(() => allStocks().map(s => [s.ticker, JSON.stringify(prJudge(s))]));

  /* 넘쳤을 때만 — 어느 요소가 몇 px 밖으로 나갔는지 적는다(판정에는 안 쓴다) */
  const wide = p => p.evaluate(() => { const R = holdPanel.getBoundingClientRect(), lim = R.left + holdPanel.clientLeft + holdPanel.clientWidth, o = []; if (holdPanel.scrollWidth <= holdPanel.clientWidth && document.documentElement.scrollWidth <= innerWidth) return '';
    holdPanel.querySelectorAll('*').forEach(e => { const b = e.getBoundingClientRect(); if (b.width && b.right > lim + .3 && !e.closest('.pk-ov *, .pr-tabs *')) o.push(`${e.tagName}.${e.getAttribute('class') || ''} +${(b.right - lim).toFixed(1)} "${(e.textContent || '').trim().slice(0, 40)}"`); }); return ` 폭 ${holdPanel.scrollWidth}/${holdPanel.clientWidth} · 화면 ${document.documentElement.scrollWidth}/${innerWidth} ${o.slice(0, 12).join(' | ')}`; });

  /* ① 화면과 동작 */
  const one = async (w, dark) => {
    const p = await open(w, { dark }), t = `${w}px${dark ? ' 다크' : ''}`; p.rq.length = 0;
    await p.click('#btnHold'); await p.waitForTimeout(250);
    const a = await p.evaluate(() => ({ run: holdPanel.querySelector('[data-pkrun]').textContent, old: holdPanel.querySelectorAll('[data-peakreader]').length, list: !!document.getElementById('pkList') }));
    ok(`${t}: 누르기 전에는 '판독하기'만 · 받은 자료 0`, a.run === '판독하기' && !a.old && !a.list && !p.rq.length, JSON.stringify([a, p.rq]));
    await p.click('[data-pkrun]'); await p.waitForSelector('#pkList .pk-it');
    const r = await p.evaluate(() => { const { PK, pkMine } = __pkKit, L = pkMine(); return { n: PK.n, tk: [...document.querySelectorAll('[data-pkrow]')].map(x => x.dataset.pkrow), st: L.map(x => x.st), co: L.map(x => x.co.length), on: L.map(x => x.on.length), lit: L.map(x => Object.keys((x.s.peak_reader || {}).on || {}).length),
      rows: [...document.querySelectorAll('#pkList .pk-r')].map(x => ({ h: (x.querySelector('.h') || {}).textContent || '', q: (x.querySelector('.q') || {}).textContent || '', k: x.querySelector('.k').textContent, fs: parseFloat(getComputedStyle(x.querySelector('.k')).fontSize) })), num: holdPanel.querySelector('.pk-hd .n').textContent, tx: __T(holdPanel.querySelector('.pk').innerHTML), p: holdPanel.querySelectorAll('.pk p').length, lab: holdPanel.querySelector('.pk-f.lab').open }; });
    const done = r.co.filter(Boolean).length;
    ok(`${t}: 별표 종목만 · 조합 완성 종목 먼저 · 상단 수 = 조합 완성 수`, r.tk.length === p.tk.length && r.num === `조합 완성 ${done}/${p.tk.length}` && r.co.every((c, i) => !!c === i < done), JSON.stringify([r.num, r.co, r.on]));
    ok(`${t}: 완성 종목만 대표 결과와 과거 성적 · 나머지는 회색 지표 한 줄`, r.rows.every((x, i) => (r.co[i] ? x.h && /\d+건$/.test(x.q) : !x.h && !x.q) && x.fs <= 12.5), JSON.stringify(r.rows).slice(0, 300));
    ok(`${t}: 켜진 지표는 급등 구간이 아니어도 전부 셈(셋까지 이름, 나머지 외 n개)`, r.on.join() === r.lit.join() && r.rows.every((x, i) => r.on[i] ? x.k.split(' · ').length === Math.min(3, r.on[i]) && (r.on[i] > 3) === x.k.endsWith(` 외 ${r.on[i] - 3}개`) : /^(켜진 지표 없음|판독 자료 없음|갱신 중단 종목)$/.test(x.k)), r.rows.map(x => x.k).join(' / '));
    ok(`${t}: 기본 화면에 설명 문단·연구 용어·이모지 없음 · 자료는 접힘`, !r.p && !r.tx.some(x => DEV.test(x) || EMO.test(x) || /요\.$/.test(x)) && !r.lab, r.tx.filter(x => DEV.test(x) || EMO.test(x)).join());
    const f1 = [...new Set(p.rq)].sort().join(); await p.click('[data-pkrun]'); await p.waitForTimeout(200);
    ok(`${t}: 별표 종목만 계산 · 다시 눌러도 다시 계산하거나 받지 않음 · 연구 자료는 아직 안 받음`, r.n === p.tk.length - 1 && await p.evaluate(() => __pkKit.PK.n) === r.n && [...new Set(p.rq)].sort().join() === f1 && !/examples|reader2/.test(f1), `${r.n}종목 · ${f1}`);
    /* 줄마다 눌러 그 자리에서 펼침 */
    let one1 = true, det = true, move = 0, over = 0;
    for (let i = 0; i < r.tk.length; i++) {
      const s = `[data-pkrow="${r.tk[i]}"]`; await p.locator(s).scrollIntoViewIfNeeded(); await p.evaluate(s => { addEventListener('click', () => { window.__y = document.querySelector(s).getBoundingClientRect().y; }, { capture: true, once: true }); }, s); await p.click(s); const y = await p.evaluate(() => __y);   /* 누르는 순간의 위치 — 시험 도구가 누르기 전에 화면을 밀 수 있다 */
      await p.waitForTimeout(60);
      const d = await p.evaluate(s => { const o = document.querySelectorAll('.pk-b'), e = document.querySelector(s), it = e.parentNode; return { n: o.length, mine: it.contains(o[0]), sg: [...it.querySelectorAll('.pk-s')].filter(x => x.querySelector('time')).map(x => [x.querySelector('time').textContent, [...x.querySelectorAll('dt')].map(q => q.textContent).join(), [...x.querySelectorAll('dd')].every(q => q.textContent.trim().length > 1)]), shut: [...it.querySelectorAll('details')].every(x => !x.open), rep: [...it.querySelectorAll('.pk-rep dd')].map(x => x.textContent), all: it.querySelector('.pk-b').textContent, tx: it.querySelector('.pk-b').innerText, y: e.getBoundingClientRect().y, top: holdPanel.scrollTop < 1, see: (q => q.top >= 0 && q.bottom <= innerHeight)(e.getBoundingClientRect()), ov: holdPanel.scrollWidth - holdPanel.clientWidth }; }, s);
      one1 = one1 && d.n === 1 && d.mine; move = Math.max(move, d.top && d.y < y + 1 && d.see ? 0 : Math.abs(d.y - y));   /* 목록 맨 위라 더 올릴 수 없을 때만 줄이 위로 붙는다(화면 안에는 있어야 한다) */
      over = Math.max(over, d.ov);
      det = det && d.shut && d.sg.length === r.on[i] && d.sg.every(x => /^\d+\/\d+$/.test(x[0]) && x[1] === '수치,기준,검증' && x[2]) && d.rep.length === (r.co[i] ? 3 : 0) && (r.st[i] !== 'na' || /신호가 없다는 뜻이 아님/.test(d.all));
    }
    ok(`${t}: 하나만 그 자리에서 펼침 · 완성 종목은 적중률·표본·추가 효과 먼저 · 지표 수치와 근거는 접힘`, one1 && det); ok(`${t}: 누른 줄이 제자리(목록 맨 위에서는 화면 안) · 가로 넘침 없음`, move <= 2 && over <= 0, `${move}px ${over}`);
    /* 대표 조합과 숫자 — 연구 파일의 날짜 가중 값 그대로, 적중률 순이 아니라 추가 효과 하한 순 */
    const rep = await p.evaluate(() => { const P = x => Math.round(x * 100), bad = []; let n = 0; PR_HL.highlights.forEach(h => { const c = __pkKit.pkHl(h); if (c.rate !== P(h.readers.Q.zb) || c.n !== h.readers.Q.zb_n || (c.ci && c.ci.join() !== h.diag.Q20.ci.map(P).join()) || c.b.length !== h.combo.length) bad.push(h.name); });
      allStocks().map(__pkKit.pkRead).filter(r => r.co.length).forEach(r => { n++; const H = r.co.filter(c => c.t === 'HL'); if (H.length !== prHlMatch(r.s).length || H.some(c => c.ci && (c.ci[0] > H[0].ci[0] || c.ci[0] === H[0].ci[0] && c.days > H[0].days))) bad.push(r.s.ticker); }); return [n, bad]; });
    ok(`${t}: 적중률·추가 효과가 연구 파일의 날짜 가중 값과 같고 대표 조합 순서가 맞음`, !rep[1].length, `조합 완성 ${rep[0]}종목 ${rep[1].join()}`);
    /* 맨 아래 자료를 전부 펼쳐도 깨지지 않음 */
    const op = async q => { await p.evaluate(q => holdPanel.querySelectorAll(q).forEach(d => { d.open = true; }), q); await p.waitForTimeout(700); };
    await op('.pk-f.lab'); await op('.pk-f.lab .pk-f'); const lab = await p.evaluate(() => [...holdPanel.querySelectorAll('.pk-f.lab .pk-f')].map(d => d.lastElementChild.innerText.trim().length));
    ok(`${t}: 과거 사례·차트·성적·연구 방법·전체 종목이 모두 열림 · 넘침 없음`, lab.length === 7 && lab.every(n => n > 60) && await p.evaluate(() => holdPanel.scrollWidth <= holdPanel.clientWidth && document.documentElement.scrollWidth <= innerWidth), lab.join() + await wide(p));
    /* 별표 해제가 바로 반영 · 닫았다 열어도 결과 유지 · 종목 카드로 이동 · 별표 없음 */
    const h = await p.evaluate(() => { const n = () => holdPanel.querySelectorAll('#pkList .pk-it').length, a = n(); holdPanel.querySelector('[data-remove-hold]').click(); const b = n(); toggleHoldPanel(false); toggleHoldPanel(true); return [a, b, n()]; });
    ok(`${t}: 별표를 빼면 바로 줄고, 닫았다 열어도 그대로`, h[1] === h[0] - 1 && h[2] === h[1], h.join());
    const go = await p.evaluate(() => { const k = document.querySelector('[data-pkrow]').dataset.pkrow; if (__pkKit.PK.open !== k) document.querySelector('[data-pkrow]').click(); document.querySelector('.pk-go').click(); return [k, holdPanel.classList.contains('hidden')]; }); const t0 = Date.now(), at = await p.waitForFunction(k => { const c = document.querySelector(`.stock[data-tk="${k}"]`), q = c && c.getBoundingClientRect(); return !!q && q.top < innerHeight && q.bottom > 0; }, go[0], { timeout: 8000 }).then(() => true, () => false);   /* 느린 컴퓨터에서는 순위 화면을 그리는 데 1초 넘게 걸린다 */
    ok(`${t}: '종목 카드'를 누르면 전체순위의 그 종목으로`, go[1] && at, `${go[0]} ${Date.now() - t0}ms`);
    const e = await p.evaluate(() => { state.holdings = []; toggleHoldPanel(true); return [holdPanel.querySelector('[data-pkrun]').disabled, holdPanel.querySelector('.pk').innerText]; });
    ok(`${t}: 별표가 없으면 안내만 · 오류 없음`, e[0] && /별표로 담은 종목이 없어요/.test(e[1]) && !p.er.length, p.er.join().slice(0, 200)); await p.context().close();
  };

  /* ② 판정 · 신호 수 · 연구 자료가 예전 화면과 같은지(예전 화면 = peak-ui.js를 뺀 상태. 파일을 못 받아도 예전 화면이 그대로 열려야 한다) */
  const same = async () => {
    const [o, n] = await Promise.all([open(390, { old: true }), open(390)]);
    const A = await o.evaluate(async () => {
      await openPeakReader(); await prHlLoad(true); renderHoldPanel(); const L = allStocks();
      return { ui: holdPanel.querySelectorAll('.pr-item').length, tx: __T(holdPanel.querySelector('.pr-box').innerHTML), n: L.map(s => { const J = prJudge(s), pr = s.peak_reader, run = pr && (pr.run || pr.run_recent), a = prP20Match(s), b = prVs3Match(s); return [s.ticker, (run ? J.on.length : 0) + (a && !a.held ? 1 : 0) + (b && !b.held ? 1 : 0) + (prHlMatch(s).length ? 1 : 0) + (mtfMatch(s).some(m => m.c.kind === 'pr' && !m.held) ? 1 : 0)]; }) };
    }), ja = await sig(o);
    await n.evaluate(() => openPeakReader()); await n.waitForSelector('#pkList .pk-it'); const op = async q => { await n.evaluate(q => holdPanel.querySelectorAll(q).forEach(d => { d.open = true; }), q); await n.waitForTimeout(700); }; await op('.pk-f.lab'); await op('.pk-f.lab .pk-f');
    const B = await n.evaluate(() => { const { pkRead, pkNum, pkLazy } = __pkKit, L = allStocks(), v = [0, 0, 0], miss = []; L.forEach(s => Object.entries((s.peak_reader || {}).on || {}).forEach(([c, d]) => { const k = pkNum(s, c, d); v[0]++; if (!k) v[1]++; else if (!k.ok) { v[2]++; miss.push(`${s.ticker} ${c} ${k.v}`); } })); return { n: L.map(s => [s.ticker, pkRead(s).sig.length]), v, miss, tx: [...__T(holdPanel.querySelector('.pk').innerHTML), ...state.holdings.filter(t => L.some(s => s.ticker === t)).flatMap(t => __T(pkLazy('stat:' + t)))] }; }), jb = await sig(n);
    ok('판정(모든 종목)이 예전과 같음', JSON.stringify(ja) === JSON.stringify(jb), `${ja.length}종목`); ok('종목별 신호 수가 기존 판정 함수와 같음', JSON.stringify(A.n) === JSON.stringify(B.n), `켜진 종목 ${B.n.filter(x => x[1]).length}`);
    ok('이 파일이 없으면 예전 화면이 열림', A.ui > 0, `${A.ui}줄`);
    /* 저장된 봉은 배당·분할 뒤 소급 수정될 수 있어 소수는 어긋날 수 있다 — 열에 하나를 넘으면 읽는 식이 틀린 것 */
    ok('화면 수치가 기준을 채움(신호 전수)', B.v[1] + B.v[2] <= Math.max(1, B.v[0] * .1), `신호 ${B.v[0]} · 값 없음 ${B.v[1]} · 어긋남 ${B.v[2]} ${B.miss.slice(0, 4).join(' / ')}`);
    /* 예전 화면의 글이 새 화면 어딘가(접힌 자료 포함)에 남아 있는지. 바뀐 안내·버튼과 제목만 예외 */
    const N = x => x.replace(/[\p{Extended_Pictographic}⚪\uFE0F]/gu, '').replace(/[🟡🟠🔴]/gu, '').replace(/\s+/g, ''), have = B.tx.map(N).join('\n'), gone = [...new Set(A.tx.filter(x => N(x).length > 11 && !have.includes(N(x))))].filter(x => !/분석하기|눌러 주세요|누를 때만|단계는|연구 후보|보유종목 고점|과거 고점 사례 연구실|실제 차트|과거 연구 결과|사례 단위 검증|승률 산식별|적중 먼저|미사용 자료 13\/19|OR 미사용|다른 성공 기준|지금 켜진|최근 고점 차트/.test(x));
    ok('검증 자료·연구 글이 빠지지 않음', gone.length === 0, gone.slice(0, 5).map(x => x.slice(0, 70)).join(' | ')); ok('비교 중 오류 없음', !o.er.length && !n.er.length, [...o.er, ...n.er].join().slice(0, 200)); await o.context().close(); await n.context().close();
  };

  /* ③ 자료를 못 받을 때 — 신호 없음으로 보이지 않고 다시 누를 수 있다 */
  const fail = async () => {
    const p = await open(390, { cut: /peak-(reader|highlights)\.json/ }); await p.click('#btnHold'); await p.click('[data-pkrun]'); await p.waitForTimeout(1500);
    const a = await p.evaluate(() => [holdPanel.querySelector('.pk').innerText, !!document.getElementById('pkList')]); p.cut = /peak-highlights\.json/; await p.click('[data-pkrun]'); await p.waitForSelector('#pkList .pk-it');
    const c = await p.evaluate(() => { const r = __pkKit.pkMine().find(x => x.st !== 'na'); document.querySelector(`[data-pkrow="${r.s.ticker}"]`).click(); return holdPanel.querySelector('.pk-b').textContent; }); p.cut = null; await p.click('[data-pkrun]'); await p.waitForFunction(() => PR_HL); await p.waitForTimeout(300); const d = await p.evaluate(() => holdPanel.querySelector('.pk-b').textContent);
    ok('자료를 못 받으면 알리고 다시 누르면 판독', /불러오지 못했어요/.test(a[0]) && !a[1], a[0].replace(/\s+/g, ' ').slice(0, 80)); ok('일부 자료만 못 받으면 확인 못 한 항목을 적고, 받으면 사라짐', /자료를 받지 못해 확인하지 못했어요/.test(c) && !/자료를 받지 못해/.test(d)); await p.context().close();
  };

  /* ④ 영어 화면 */
  const en = async w => {
    const p = await open(w, { en: true }); await p.click('#btnHold'); await p.click('[data-pkrun]'); await p.waitForSelector('#pkList .pk-it'); await p.waitForTimeout(300); const left = new Set(); let over = 0;
    for (const k of p.tk) { await p.evaluate(k => document.querySelector(`[data-pkrow="${k}"]`).click(), k); await p.waitForTimeout(250); const r = await p.evaluate(() => [__L(holdPanel.querySelector('.pk')), holdPanel.scrollWidth - holdPanel.clientWidth]); r[0].filter(x => HG.test(x)).forEach(x => left.add(x)); over = Math.max(over, r[1]); }
    const op = async q => { await p.evaluate(q => holdPanel.querySelectorAll(q).forEach(d => { d.open = true; }), q); await p.waitForTimeout(1500); }; await op('.pk-f.lab'); await op('.pk-f.lab .pk-f'); await op('.pk-f.lab .pk-f details');
    const lab = await p.evaluate(() => __L(holdPanel.querySelector('.pk'))), lk = [...new Set(lab.filter(x => HG.test(x)))]; console.log(`   영어 ${w}px 접힌 연구 자료에 남은 한글 ${lk.length}/${lab.length}`, lk.slice(0, 6).map(x => x.slice(0, 60)).join(' | '));
    ok(`영어 ${w}px: 기본 화면과 종목 상세에 한글 없음 · 넘침·오류 없음`, !left.size && over <= 0 && !p.er.length, [...left].slice(0, 6).join(' | ') + p.er.join().slice(0, 200)); await p.context().close();
  };

  const G = { one: () => Promise.all([one(390), one(344, true), one(884)]), same, fail, en: () => Promise.all([en(390), en(884)]) }, want = process.argv.slice(2);
  for (const k of want.length ? want : Object.keys(G)) await G[k]();
  await b.close(); srv.close(); console.log(bad ? `실패 ${bad}` : '모두 통과'); process.exit(bad ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
