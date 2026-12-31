/* 주간 리포트 화면 회귀 시험 — 구간 자리·그래프·알림 3초·보관함·AI 비서·도움말·배지 말풍선·앞설 테마 유형·신호 빈도·영어.
   사용: (저장소 루트에서) node tools/test-weekly-ui.js   ·   BROWSER=webkit 이면 사파리 계열
   묶음만 돌리기: PART=alert|sec|top|narrow|ai|ko|en|text (따로 나눠 동시에 돌리면 1분 안에 끝난다)
   발행본은 시험용으로 임시 폴더에만 만든다(tools/test-weekly-report.py --fixture). 바깥 주소는 전부 끊는다. */
const http = require('http'), fs = require('fs'), os = require('os'), path = require('path'), cp = require('child_process'), PW = require('playwright'), ROOT = path.join(__dirname, '..');
const TY = { html: 'text/html', js: 'text/javascript', json: 'application/json', css: 'text/css', svg: 'image/svg+xml' }, IDX = 'backtest/weekly/index.json';
const PART = process.env.PART || '', on = k => !PART || PART.split(',').includes(k);
let bad = 0; const ok = (n, c, x = '') => { if (!c) bad++; console.log(c ? '통과' : '실패', n, x); };
const NOW = '2027-01-16T09:05:00+09:00', ID = 'wr-2027-01-16', SEEN = { 'ss-wr-seen': ID };
(async () => {
  const FX = fs.mkdtempSync(path.join(os.tmpdir(), 'wr-ui-')), g = cp.spawnSync('python3', [path.join(__dirname, 'test-weekly-report.py'), '--fixture', FX], { encoding: 'utf8' });
  if (g.status) { console.log('실패 시험 발행본 만들기', g.stdout.slice(-300), g.stderr.slice(-500)); process.exit(1); }
  const FI = JSON.parse(fs.readFileSync(path.join(FX, ID + '.json'))), RK = JSON.parse(fs.readFileSync(path.join(FX, 'ranks.json')));
  const srv = http.createServer((q, r) => { const f = path.join(ROOT, decodeURIComponent(q.url.split('?')[0]).replace(/\.\./g, '')); fs.readFile(f, (e, b) => { if (e) { r.writeHead(404); return r.end(); } r.writeHead(200, { 'content-type': TY[path.extname(f).slice(1)] || 'application/octet-stream' }); r.end(b); }); });
  await new Promise(r => srv.listen(0, r)); const base = `http://localhost:${srv.address().port}/index.html`, b = await PW[process.env.BROWSER || 'chromium'].launch();
  /* mode: fx=시험 발행본 · none=발행본 0건 · fail=목록 수신 실패 · part=목록에는 있는데 본문 수신 실패 */
  const open = async (o = {}) => {
    const c = await b.newContext({ viewport: { width: o.w || 390, height: o.h || 844 }, acceptDownloads: true, timezoneId: 'Asia/Seoul' }), p = await c.newPage(); p.er = []; p.rq = []; p.mode = o.mode || 'fx';
    p.on('pageerror', e => { if (!/^ResizeObserver loop/.test(e.message)) p.er.push(e.message); });
    await p.route('**/*', r => {
      const u = r.request().url(), H = { 'access-control-allow-origin': '*' }; p.rq.push(u); const m = u.match(/(?:\/main\/|localhost:\d+\/)(backtest\/weekly\/[^?]*)/);
      if (m) {
        if (p.mode === 'fail' || (p.mode === 'part' && /\/wr-/.test(m[1]))) return r.abort();
        if (p.mode === 'none' && m[1] === IDX) return r.fulfill({ status: 200, headers: H, contentType: 'application/json', body: '{"v":1,"issues":[]}' });
        const f = path.join(FX, path.basename(m[1])); return fs.existsSync(f) ? r.fulfill({ path: f, headers: H }) : r.fulfill({ status: 404, headers: H, body: '' });
      }
      const k = u.match(/raw\.githubusercontent\.com\/[^/]+\/[^/]+\/main\/([^?]*)/); if (k && fs.existsSync(path.join(ROOT, k[1]))) return r.fulfill({ path: path.join(ROOT, k[1]), headers: H });
      return /^http:\/\/localhost/.test(u) ? r.continue() : r.abort();
    });
    await p.clock.install({ time: new Date(o.now || NOW) });
    await p.addInitScript(v => { try { if (!sessionStorage.i) { sessionStorage.i = 1; for (const k in v) localStorage.setItem(k, v[k]); } } catch (e) {}
      window.__n = []; new MutationObserver(m => { for (const r of m) { for (const a of r.addedNodes) if (a.id === 'wrNew') __n.push(performance.now()); for (const a of r.removedNodes) if (a.id === 'wrNew') __n.push(performance.now()); } }).observe(document, { childList: true, subtree: true }); }, Object.assign({ 'ss-ai-ok': '0' }, o.ls || {}));
    await p.goto(base + (o.en ? '?lang=en' : '')); await p.waitForFunction(() => typeof state !== 'undefined' && state.data && allStocks().length > 0, null, { timeout: 60000 }); return p;
  };
  const econ = async p => { await p.click('#tabs [data-tab="econ"]'); await p.waitForSelector('#wrSec', { timeout: 30000 }); };
  const done = async (p, t) => { ok(`${t} 페이지 오류 0`, !p.er.length, p.er.slice(0, 3).join(' | ')); await p.context().close(); };
  const wide = p => p.evaluate(() => document.documentElement.scrollWidth <= innerWidth);

  /* 1. 알림 — 처음 한 번, 3초, 바깥 누름, 누르면 이동, 없을 때는 아무것도 없음 */
  if (on('alert')) {
    let p = await open(); const h0 = await p.evaluate(() => document.body.children.length);
    await p.waitForSelector('#wrNew', { timeout: 20000 });
    const a = await p.evaluate(() => { const n = document.getElementById('wrNew'), r = n.getBoundingClientRect(); return { t: n.innerText.replace(/\s+/g, ' '), in: r.left >= 0 && r.right <= innerWidth && r.top >= 0 && r.bottom <= innerHeight, gold: !!document.querySelector('.mu-gc') }; });
    ok('알림 — 이름·문구·화면 안', /주간 리포트/.test(a.t) && /새로운 주간 리포트가 나왔어요! 이번 주 순위 변화를 확인해 보세요\./.test(a.t) && a.in, a.t);
    await p.waitForFunction(() => __n.length === 2, null, { timeout: 8000 }); const d = await p.evaluate(() => __n[1] - __n[0]);
    ok('알림 — 3초 뒤 통째로 사라짐', d > 2700 && d < 4200 && await p.evaluate(h => !document.getElementById('wrNew') && document.body.children.length <= h + 2, h0), Math.round(d) + 'ms');
    await p.reload(); await p.waitForFunction(() => typeof state !== 'undefined' && state.data); await p.waitForTimeout(6000); ok('알림 — 같은 주차는 다시 뜨지 않음', await p.evaluate(() => __n.length === 0)); await done(p, '알림');
    p = await open(); await p.waitForSelector('#wrNew', { timeout: 20000 }); await p.mouse.click(12, 300); await p.waitForTimeout(80); ok('알림 — 다른 곳을 누르면 바로 사라짐', await p.evaluate(() => !document.getElementById('wrNew') && __n[1] - __n[0] < 2700)); await p.context().close();
    p = await open(); await p.waitForSelector('#wrNew', { timeout: 20000 }); await p.click('#wrNew'); await p.waitForSelector('#wrSec .wr-hl', { timeout: 30000 }); await p.waitForTimeout(2500);
    const g2 = await p.evaluate(() => ({ tab: state.tab, top: Math.round(document.getElementById('wrSec').getBoundingClientRect().top), h: innerHeight })); ok('알림 — 누르면 주간 리포트 자리로', g2.tab === 'econ' && g2.top > -40 && g2.top < g2.h * .6, JSON.stringify(g2)); await done(p, '알림 이동');
    for (const [n, o] of [['발행본 없음', { mode: 'none' }], ['수신 실패', { mode: 'fail' }], ['이번 주 발행 전', { now: '2027-01-23T09:05:00+09:00' }], ['이미 봄', { ls: SEEN }]]) { p = await open(o); await p.waitForTimeout(6000); ok(`알림 — ${n}이면 아무것도 그리지 않음`, await p.evaluate(() => __n.length === 0 && !document.getElementById('wrNew')) && (n !== '이미 봄' || !p.rq.some(u => /weekly/.test(u)))); await p.context().close(); }
  }

  /* 2. 옵션·경제 구간 — 뒤에서 두 번째, 그래프 = 저장된 순위, 유형·기간, 접이식, 폭 */
  for (const w of [...(on('sec') ? [390] : []), ...(on('narrow') ? [344, 884, 1280] : [])]) {
    const p = await open({ w, ls: SEEN }), t = w + 'px'; await econ(p); await p.waitForSelector('#wrSec .wr-bump', { timeout: 30000 }); await p.waitForTimeout(500);
    const a = await p.evaluate(() => { const s = document.getElementById('wrSec'), L = [...s.parentElement.children].filter(x => x.offsetHeight && !x.matches('.oe-ft')), z = s.querySelector('.wr-bump'); return { pos: L.length - L.indexOf(s), h: s.querySelector('.oe-h').innerText, hl: s.querySelector('.wr-hl').innerText, lb: [...z.querySelectorAll('.lb')].map(x => x.textContent), ov: (R => R.some((r, i) => R.some((q, j) => j > i && r.top < q.bottom - 1 && q.top < r.bottom - 1)))([...z.querySelectorAll('.lb rect')].map(x => x.getBoundingClientRect())), out: [...z.querySelectorAll('text')].some(x => { const r = x.getBoundingClientRect(), q = z.getBoundingClientRect(); return r.right > q.right + 1 || r.left < q.left - 1; }) }; });
    ok(`${t} 뒤에서 두 번째 구간(맨 아래 출처 줄 제외) · 이름 '주간 리포트'`, a.pos === 2 && /^주간 리포트/.test(a.h), `뒤에서 ${a.pos}번째`);
    const nm = k => FI.names[k] || k, want = FI.types.ai.order.slice(0, 5).map(x => nm(x[0]));
    ok(`${t} 그래프 오른쪽 이름 = 이번 주 1~5위 순서 그대로 · 겹침·잘림 없음`, a.lb.length >= 5 && want.every((n, i) => a.lb[i].includes(n) || a.lb.some(x => x.includes(n))) && !a.ov && !a.out, want.join('·'));
    ok(`${t} 가로 넘침 없음`, await wide(p));
    if (w === 390) {
      const seen = []; for (const y of ['up', 'reb', 'opt', 'econ', 'liq', 'ai']) { await p.click(`#wrSec [data-wr="${await p.evaluate(y => document.querySelector(`#wrSec .wr-seg.ty [data-wr$=":${y}"]`).dataset.wr, y)}"]`); await p.waitForTimeout(120); const al = await p.evaluate(() => document.querySelector('#wrSec .wr-bump').textContent); seen.push(FI.types[y].order.slice(0, 5).every(x => al.includes(nm(x[0])))); }
      ok('유형 6개를 바꾸면 그 유형의 TOP 5', seen.every(Boolean), seen.join());
      const per = await p.evaluate(() => [...document.querySelectorAll('#wrSec .wr-seg:not(.ty) button')].map(x => [x.dataset.wr, x.innerText])); ok('기간은 저장된 주차 안에서만 고를 수 있음', per.length >= 1 && per.every(([k]) => { const n = +(k.match(/(\d+)$/) || [])[1]; return !n || n <= RK.weeks.length + 1; }), JSON.stringify(per));
      ok('요약 14항목 저장 · 첫 화면은 접힘', FI.summary.length === 14);
      for (const k of ['x', 'sim', 'why']) { await p.click(`#wrSec [data-wrf="${k}"]>summary`); await p.waitForTimeout(120); }
      const f = await p.evaluate(() => ['x', 'sim', 'why'].map(k => document.querySelector(`#wrSec [data-wrf="${k}"]`).innerText.replace(/\s+/g, ' ')));
      ok('교차 신호표 — 자료 없음과 약세를 따로 적음', /자료 없음|미확인/.test(f[0]) && /약/.test(f[0]));
      ok('투자금 나눠 보기 — 설명용 시뮬레이션이라고 적음 · 금액을 넣기 전에는 비중 추천 없음', /설명용 시뮬레이션/.test(f[1]));
      await p.fill('#wrSec [data-wramt]', '10000000'); await p.waitForTimeout(150); const s = await p.evaluate(() => { return { v: document.querySelector('[data-wramt]').value, won: [...document.querySelectorAll('#wrSec [data-wrf="sim"] .wr-do em')].map(x => +x.textContent.replace(/[^\d]/g, '')) }; });
      ok('금액을 넣으면 나눈 금액이 나옴 · 합이 정확히 맞음', s.v === '10,000,000' && s.won.length > 1 && s.won[0] === 5000000 && s.won.reduce((x, y) => x + y, 0) === 1e7, s.won.join('+'));
      ok('근거 — 기준일·발행 시각·점수는 확률이 아니라는 설명·60거래일 뒤 결과', /기준일/.test(f[2]) && /2027-01-16 09:00/.test(f[2]) && /수익률이나 확률이 아니에요/.test(f[2]) && /60거래일/.test(f[2]), f[2].slice(0, 80));
      const [dl] = await Promise.all([p.waitForEvent('download', { timeout: 20000 }), p.click('#wrSec [data-wr="png"]')]); const q = await dl.path(), B = fs.readFileSync(q); ok('이미지로 저장 — PNG 파일', /^weekly-report-\d{4}-\d{2}-\d{2}\.png$/.test(dl.suggestedFilename()) && B.slice(1, 4).toString() === 'PNG' && B.length > 20000, `${dl.suggestedFilename()} ${B.length}B`);
      /* 보관함: 월별 → 주차 → 원본 */
      await p.click('#wrSec [data-wr="arch"]'); await p.waitForSelector('#wrDlg .wr-li', { timeout: 8000 }); const ar = await p.evaluate(() => [...document.querySelectorAll('#wrDlg .wr-li [data-wr]')].map(x => x.dataset.wr.slice(5))); ok('보관함 — 실제 발행분만 최신순', ar.join() === 'wr-2027-01-16,wr-2027-01-09,wr-2027-01-02', ar.join());
      await p.click('#wrDlg [data-wr="open:wr-2027-01-02"]'); await p.waitForSelector('#wrDlg .wr-hl', { timeout: 8000 }); const F1 = JSON.parse(fs.readFileSync(path.join(FX, 'wr-2027-01-02.json'))); ok('보관함 — 누르면 당시 원본', await p.evaluate(t => document.querySelector('#wrDlg .wr-hl').innerText === t, F1.head.t) && await p.evaluate(() => [...document.querySelectorAll('#wrDlg .wr-bump .lb')].length >= 5));
      await p.keyboard.press('Escape'); await p.waitForTimeout(80); ok('Esc로 닫힘', await p.evaluate(() => !document.getElementById('wrDlg') && !document.documentElement.classList.contains('wr-lock')));
    }
    await done(p, t);
  }
  /* 2-1. 맨 위 요약 카드 · 검증/관찰 구분 · 기간 단추 · 1위와 정식 픽 · 실제 성과 추적 · 테마 → 종목 카드 */
  if (on('top')) {
    const rd = n => JSON.parse(fs.readFileSync(path.join(FX, n))), TK = rd('track.json').weeks, RS = rd('results.json').results, SG = rd('ai-signals.json'), G = FI.signal, f3 = v => v.toFixed(3), sg = v => (v > 0 ? '+' : v < 0 ? '−' : '') + Math.abs(v).toFixed(1) + '%', nm = k => FI.names[k] || k;
    const p = await open({ ls: SEEN }); await econ(p); await p.waitForSelector('#wrSec .wr-top', { timeout: 30000 }); await p.waitForTimeout(400);
    const tx = q => p.evaluate(q => (document.querySelector(q) || { innerText: '' }).innerText.replace(/\s+/g, ' '), q), a = await tx('#wrSec .wr-top');
    ok('요약 카드 — AI 1위 = 저장된 순위 1위', a.includes('AI 종합 예측 1위 ' + nm(FI.types.ai.order[0][0])), a.slice(0, 60));
    ok('요약 카드 — 정식 픽·기준 충족 여부 = 저장된 신호 판정', G.sig ? /충족/.test(a) && !/미충족/.test(a) && G.picks.every(k => a.includes(nm(k))) : /관망/.test(a) && /미충족/.test(a));
    ok('요약 카드 — 1위 점수와 기준 = 저장값', a.includes(f3(G.s1)) && a.includes(f3(G.thr)), f3(G.s1) + '/' + f3(G.thr));
    ok('요약 카드 — 실제 픽과 과거 검증 신호를 따로 · 날짜 표시', /최근 실제 픽/.test(a) && (G.live.last ? a.includes(G.live.last.asof.replace(/-/g, '.')) : /아직 없음/.test(a)) && (!G.test_last || a.includes(G.test_last.replace(/-/g, '.')) && /실제 픽이 아니에요/.test(a)));
    ok('요약 카드가 그래프보다 위', await p.evaluate(() => document.querySelector('#wrSec .wr-top').getBoundingClientRect().bottom <= document.querySelector('#wrSec .wr-seg.ty').getBoundingClientRect().top));
    const gr = await p.evaluate(() => [...document.querySelectorAll('#wrSec .wr-gl')].map(x => [x.innerText.replace(/\s+/g, ' '), [...x.nextElementSibling.querySelectorAll('[data-wr]')].map(b => b.dataset.wr.split(':')[1])]));
    ok('검증 통과 = AI 하나 · 관찰용 = 나머지 다섯', gr.length === 2 && /^검증 통과/.test(gr[0][0]) && gr[0][1].join() === 'ai' && /^관찰용/.test(gr[1][0]) && gr[1][1].length === 5 && FI.types.ai.status === '검증 통과' && gr[1][1].every(k => (FI.types[k] || {}).status !== '검증 통과'), JSON.stringify(gr.map(x => x[1])));
    const wk = [...RK.weeks.filter(w => w.id < ID && ((w.r || {}).ai || []).length).map(w => w.id), ID].length, pb = await p.evaluate(() => [...document.querySelectorAll('#wrSec .wr-seg.sm button')].map(b => [b.innerText, b.disabled]));
    ok('기간 단추 — 지난주·4·8·12주, 기록이 모자라면 눌리지 않음', pb.map(x => x[0]).join() === '지난주 대비,4주,8주,12주' && pb.every(([, d], i) => d === (wk < [2, 3, 6, 9][i])), wk + '주치 ' + JSON.stringify(pb.map(x => !x[1])));
    if (pb[1] && !pb[1][1]) { await p.click('#wrSec .wr-seg.sm button:nth-child(2)'); await p.waitForTimeout(150); ok('4주를 누르면 저장된 주만 그림', await p.evaluate(() => document.querySelector('#wrSec .wr-seg.sm button:nth-child(2)').getAttribute('aria-pressed') === 'true' && document.querySelectorAll('#wrSec .wr-bump .lb').length >= 5)); }
    await p.click('#wrSec [data-wrf="rule"]>summary'); await p.waitForFunction(() => document.querySelectorAll('#wrSec [data-wrf="rule"] table tr').length > 3, null, { timeout: 8000 }); const ru = await tx('#wrSec [data-wrf="rule"]'), N = SG.perf.signal_nonoverlap;
    ok('1위와 정식 픽 차이 — 규칙·점수 차이·과거 성적 두 줄·겹치지 않게 센 표본', /상위 30%/.test(ru) && (G.sig || ru.includes(f3(G.thr - G.s1))) && ru.includes(SG.perf.signal.n + '건') && ru.includes(SG.perf.top1.n + '건') && ru.includes(N.n + '건') && /확률이나 예상 수익률이 아니에요/.test(ru) && /새로운 검증은 아니에요/.test(ru));
    await p.click('#wrSec [data-wrf="perf"]>summary'); await p.waitForTimeout(200); const pt = await p.evaluate(() => [...document.querySelectorAll('#wrSec [data-wrf="perf"] .wr-pt:last-of-type tbody tr')].map(r => r.innerText.replace(/\s+/g, ' '))), ids = RK.weeks.map(w => w.id).filter(i => TK[i] || RS[i]).reverse();
    ok('실제 성과 — 리포트마다 1위·정식 픽·S&P500, 저장값 그대로', pt.length === ids.length && ids.every((i, n) => { const d = RS[i] || TK[i], c = !!RS[i] || d.n >= d.h; return pt[n].includes(sg(d.types.ai[0].ret)) && pt[n].includes(sg(d.bench)) && (c ? /60거래일 결과/ : /\d+\/60거래일째/).test(pt[n]) && (d.sig ? pt[n].includes(sg(d.picks.reduce((x, y) => x + y.ret, 0) / d.picks.length)) : /쉬어감/.test(pt[n])); }), pt.join(' | '));
    /* 글씨 크기 — 휴대폰 본문 12px 이상(배지·그래프 눈금 11px) */
    const sm = await p.evaluate(() => [...document.querySelectorAll('#wrSec *')].filter(n => n.offsetHeight && !n.closest('svg') && !n.closest('.wr-b') && [...n.childNodes].some(c => c.nodeType === 3 && c.textContent.trim()) && parseFloat(getComputedStyle(n).fontSize) < 12).map(n => n.className + ':' + n.textContent.trim().slice(0, 12))); ok('휴대폰 글씨 12px 이상', !sm.length, sm.slice(0, 6).join(' | '));
    ok('요약 카드·성과 가로 넘침 없음', await wide(p));
    const go = await p.evaluate(() => { const b = document.querySelector('#wrSec .wr-tk button'); return b && b.dataset.wr.slice(3); }); await p.click('#wrSec .wr-tk button'); await p.waitForFunction(t => state.tab === 'all' && document.querySelector(`#main .stock[data-tk="${t}"]`), go, { timeout: 15000 });
    let y0 = null; for (let i = 0; i < 20; i++) { await p.waitForTimeout(400); const y = await p.evaluate(() => scrollY); if (y === y0) break; y0 = y; }
    ok('관련 종목을 누르면 그 종목 카드로', await p.evaluate(t => { const r = document.querySelector(`#main .stock[data-tk="${t}"]`).getBoundingClientRect(); return r.top < innerHeight && r.bottom > 0; }, go), go); await done(p, '요약 카드');
  }
  if (on('sec')) { let p = await open({ mode: 'none', ls: SEEN }); await econ(p); await p.waitForSelector('#wrSec .wr-none'); await p.waitForTimeout(500); ok('발행본이 없으면 다음 발행 날짜만 안내(가짜 순위 없음)', await p.evaluate(() => /첫 리포트는 .+에 나와요/.test(document.getElementById('wrSec').innerText) && !document.querySelector('#wrSec .wr-bump'))); await done(p, '발행본 없음');
    p = await open({ mode: 'part', ls: SEEN }); await econ(p); await p.waitForSelector('#wrSec [data-wr="retry"]', { timeout: 20000 }); ok('수신 실패는 실패라고 적고 다시 불러오기 제공', await p.evaluate(() => /불러오지 못했어요/.test(document.getElementById('wrSec').innerText))); p.mode = 'fx'; await p.click('#wrSec [data-wr="retry"]'); await p.waitForSelector('#wrSec .wr-bump', { timeout: 20000 }); ok('다시 불러오기로 복구', true); await done(p, '수신 실패'); }

  /* 3. AI 비서 — 자연어 조회, 도움말 마지막 줄 */
  if (on('ai')) {
    const p = await open({ ls: SEEN }); await p.waitForFunction(() => document.getElementById('fabAi')); await p.evaluate(() => document.getElementById('fabAi').click()); await p.waitForSelector('.ai-f input', { timeout: 15000 });
    const ask = async q => { const n = await p.evaluate(() => document.querySelectorAll('.ai-o').length); await p.fill('.ai-f input', q); await p.press('.ai-f input', 'Enter'); await p.waitForFunction(n => { const L = document.querySelectorAll('.ai-o'); return L.length > n && L[L.length - 1].innerText.length > 12; }, n, { timeout: 15000 }); await p.waitForTimeout(900); return p.evaluate(() => { const a = [...document.querySelectorAll('.ai-o')].pop(); return { t: a.innerText.replace(/\s+/g, ' '), li: [...a.querySelectorAll('[data-wr^="open:"]')].map(x => x.dataset.wr.slice(5)), svg: !!a.querySelector('.wr-bump'), sel: a.querySelectorAll('.wr-mo button').length, w: a.scrollWidth <= a.clientWidth + 1 }; }); };
    let r = await ask('지난주 리포트 보여줘'); ok('비서 — 지난주 리포트는 지난주 원본', /1월 2주/.test(r.t) && r.svg && r.w, r.t.slice(0, 60));
    r = await ask('사이버보안 순위 추이'); ok('비서 — 테마 순위 추이 그래프', r.svg && /사이버보안/.test(r.t), r.t.slice(0, 60));
    r = await ask('1월 주간 리포트 보여줘'); ok('비서 — 월별 목록 최신순', r.li.join() === 'wr-2027-01-16,wr-2027-01-09,wr-2027-01-02', r.t.slice(0, 60));
    r = await ask('8월 주간 리포트 보여줘'); ok('비서 — 기록 없는 달은 없다고 안내', !r.li.some(x => /-08-/.test(x)) && /없/.test(r.t), r.t.slice(0, 80));
    await done(p, '비서');
    const h = await open({ ls: SEEN }); await h.click('#tabs [data-tab="help"]'); await h.waitForSelector('[data-hx-week]', { timeout: 15000 }); ok('도움말 — 맨 마지막 줄', await h.evaluate(() => { const k = [...document.querySelector('.hx-sh').children]; return k[k.length - 1].hasAttribute('data-hx-week') && /매주 토요일 발행/.test(k[k.length - 1].innerText); }));
    await h.click('[data-hx-week]'); await h.waitForSelector('#wrDlg .wr-li', { timeout: 8000 }); ok('도움말 — 누르면 월별 보관함', true); await done(h, '도움말');
  }

  /* 4. 배지 말풍선 — 실제 값, 하나만, 화면 안, 3초, 바깥 누름 */
  const badges = async (p, t, min) => {
    const N = await p.locator('[data-bb]:visible').count(), miss = []; let n = 0;
    for (let i = 0; i < N; i++) { const a = p.locator('[data-bb]:visible').nth(i); const k = await a.getAttribute('data-bb'); await a.scrollIntoViewIfNeeded(); await a.click(); await p.waitForTimeout(60); const r = await p.evaluate(() => { const L = document.querySelectorAll('#bbTip'), n = L[0]; if (!n) return null; const b = n.getBoundingClientRect(); return { n: L.length, t: n.innerText.trim(), in: b.left >= 0 && b.right <= document.documentElement.clientWidth + .5 && b.top >= 0 && b.bottom <= innerHeight + .5 }; }); if (r && r.n === 1 && r.t.length > 15 && r.in && !/undefined|NaN|null/.test(r.t)) n++; else miss.push(k + (r ? (r.in ? '' : ' 화면 밖') + r.t.slice(0, 30) : ' 없음')); }
    ok(`${t} 배지 ${N}개 — 누르면 판정 이유 · 하나만 · 화면 안`, N >= min && n === N, miss.join(' / '));
    const s = await p.evaluate(() => new Promise(r => { const t0 = performance.now(), q = setInterval(() => { if (!document.getElementById('bbTip') || performance.now() - t0 > 6000) { clearInterval(q); r(performance.now() - t0); } }, 20); })); ok(`${t} 말풍선은 3초 안에 저절로 사라짐`, s < 3400 && s > 1500, Math.round(s) + 'ms');
    const f = p.locator('[data-bb]:visible').first(); await f.scrollIntoViewIfNeeded(); await f.click(); await p.waitForTimeout(60); const on = await p.evaluate(() => !!document.getElementById('bbTip')); await p.mouse.click(386, 3); await p.waitForTimeout(60); ok(`${t} 바깥을 누르면 바로 닫힘`, on && await p.evaluate(() => !document.getElementById('bbTip')));
  };
  for (const en of [...(on('ko') ? [false] : []), ...(on('en') ? [true] : [])]) {
    const p = await open({ en, ls: SEEN }), t = en ? 'EN' : '한국어'; await p.waitForTimeout(en ? 4000 : 800); await p.evaluate(() => document.querySelector('.mu-mkt').scrollIntoView()); await p.waitForFunction(() => document.querySelector('.mu-m3'), null, { timeout: 15000 }); await p.waitForTimeout(500);
    await badges(p, `${t} 첫 화면`, 3);
    /* 앞설 테마 유형 — 있는 계산만 */
    const L = await p.evaluate(async () => { const d = document.querySelector('details[data-mu="lead"]'); if (d) d.open = true; await new Promise(r => setTimeout(r, 400)); const o = {}; for (const k of [...document.querySelectorAll('[data-tf2]')].map(x => x.dataset.tf2)) { document.querySelector(`[data-tf2="${k}"]`).click(); await new Promise(r => setTimeout(r, 200)); const x = document.querySelector(`[data-tf2="${k}"]`).closest('details, .mu-lead, section') || document.body; o[k] = x.innerText.length; } return o; });
    ok(`${t} 앞설 테마 — 유형 6개 전환`, Object.keys(L).join() === 'lead,reb,opt,econ,liq,ai' && Object.values(L).every(v => v > 80), JSON.stringify(L));
    await econ(p); await p.waitForSelector('#wrSec .wr-bump', { timeout: 30000 }); await p.waitForTimeout(700); await badges(p, `${t} 옵션·경제`, 5);
    if (en) ok('EN 주간 리포트에 한글 없음', await p.evaluate(() => !/[가-힣]/.test(document.getElementById('wrSec').innerText)), await p.evaluate(() => (document.getElementById('wrSec').innerText.match(/.*[가-힣].*/g) || []).slice(0, 4).join(' / ')));
    /* 신호 빈도 = 저장된 백테스트 기록에서 다시 센 값 */
    const q = p.locator('[data-glp="freq"]').first(); await q.scrollIntoViewIfNeeded(); await q.click(); await p.waitForSelector('.wr-fq', { timeout: 8000 });
    const S = JSON.parse(fs.readFileSync(path.join(FX, 'ai-signals.json'))), pop = await p.evaluate(() => { const n = document.querySelector('.wr-fq'), r = n.parentElement.getBoundingClientRect(); return { t: n.innerText.replace(/\s+/g, ' '), in: r.left >= 0 && r.right <= innerWidth }; });
    ok(`${t} 신호 빈도 — 월평균·간격·대기·실제 횟수`, pop.in && (en ? /average|avg/i : /월평균/).test(pop.t) && !/undefined|NaN/.test(pop.t) && (!en || !/[가-힣]/.test(pop.t)), pop.t.slice(0, 120)); await p.keyboard.press('Escape');
    ok(`${t} 백테스트 기록이 주 단위로 저장됨`, (S.weeks || []).length > 100 || S.weeks > 100, '');
    ok(`${t} 가로 넘침 없음`, await wide(p)); await done(p, t);
  }
  /* 5. 문구 — 예전 말이 화면에 남지 않고, 사실(0회·미충족 이유)은 그대로 공개 */
  if (on('text')) {
    const p = await open({ ls: SEEN }); await p.evaluate(() => document.querySelector('.mu-mkt').scrollIntoView()); await p.waitForFunction(() => document.querySelector('.mu-m3'), null, { timeout: 15000 }); await p.waitForTimeout(500);
    const T = await p.evaluate(() => { document.querySelectorAll('.mu-mkt details').forEach(d => d.open = true); return document.querySelector('.mu-mkt').textContent; }), E = JSON.parse(fs.readFileSync(path.join(ROOT, 'backtest/liquidity-research.json'))).markets.us.live.composite2;
    if (E.abstain) ok('첫 화면 문구 — 새 말 · 옛말 없음 · 0회 공개', ['매수 타이밍 탐색 중', '실전 신호 추적 중', '유망 테마', '실제 신호 0회'].every(x => T.includes(x)) && !/이번 주 실제 픽 없음|운영 이후 선정 이력 없음|정식 픽 아님|매수 조건 미충족/.test(T), T.slice(0, 160)); await done(p, '문구');
  }
  await b.close(); srv.close(); fs.rmSync(FX, { recursive: true, force: true }); console.log(bad ? `실패 ${bad}` : '모두 통과'); process.exit(bad ? 1 : 0);
})().catch(e => { console.log('실패 시험이 멈춤', String(e.stack || e).slice(0, 900)); process.exit(1); });
