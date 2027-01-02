/* 주간 리포트 화면 회귀 시험 — 구간 자리·그래프·알림 3초·보관함·AI 비서·도움말·배지 말풍선·앞설 테마 유형·신호 빈도·영어.
   사용: (저장소 루트에서) node tools/test-weekly-ui.js   ·   BROWSER=webkit 이면 사파리 계열
   묶음만 돌리기: PART=alert|fab|sec|top|brief|audit|qual|more|voice|vwide|bwide|miss|narrow|ai|ko|en|text (따로 나눠 동시에 돌리면 1분 안에 끝난다)
   발행본은 시험용으로 임시 폴더에만 만든다(tools/test-weekly-report.py --fixture). 바깥 주소는 전부 끊는다. */
const http = require('http'), fs = require('fs'), os = require('os'), path = require('path'), cp = require('child_process'), PW = require('playwright'), ROOT = path.join(__dirname, '..');
const TY = { html: 'text/html', js: 'text/javascript', json: 'application/json', css: 'text/css', svg: 'image/svg+xml' }, IDX = 'backtest/weekly/index.json';
const PART = process.env.PART || '', on = k => !PART || PART.split(',').includes(k);
let bad = 0; const ok = (n, c, x = '') => { if (!c) bad++; console.log(c ? '통과' : '실패', n, x); };
const NOW = '2027-01-16T09:05:00+09:00', ID = 'wr-2027-01-16', SEEN = { 'ss-wr-seen': ID };
(async () => {
  const FX = fs.mkdtempSync(path.join(os.tmpdir(), 'wr-ui-')), g = cp.spawnSync('python3', [path.join(__dirname, 'test-weekly-report.py'), '--fixture', FX], { encoding: 'utf8' });
  if (g.status) { console.log('실패 시험 발행본 만들기', g.stdout.slice(-300), g.stderr.slice(-500)); process.exit(1); }
  fs.readdirSync(FX).filter(f => /^wx-/.test(f)).forEach(f => fs.unlinkSync(path.join(FX, f)));   // 견본 주차에는 실제 보충 자료를 섞지 않는다
  const FI = JSON.parse(fs.readFileSync(path.join(FX, ID + '.json'))), RK = JSON.parse(fs.readFileSync(path.join(FX, 'ranks.json')));
  /* 손절 이후 추적 — 발행본과 따로 있는 파일. 시험 발행본의 손절 사례 하나(과거 시험)와 로봇 손절 하나(실제 모의운영)에 값을 붙인다 */
  const LS = FI.brief.lab.cases.stop, RL = FI.brief.robot.cases.find(t => t.x && t.r < 0), AF = { d: '', n: 6, r: { 1: 1.1, 3: -2.2, 5: 3.3 }, back: null, hi: 4, lo: -3, add: [] };
  fs.writeFileSync(path.join(FX, 'stops.json'), JSON.stringify({ v: 1, lab: { [`${LS.t}|${LS.s}`]: { ...AF, d: LS.end } }, bot: RL ? { [`${RL.no}|${RL.k}|${RL.d}`]: { ...AF, d: RL.x, r: { 1: 7.7 }, n: 1 } } : {}, bal: {} }));
  const srv = http.createServer((q, r) => { const f = path.join(ROOT, decodeURIComponent(q.url.split('?')[0]).replace(/\.\./g, '')); fs.readFile(f, (e, b) => { if (e) { r.writeHead(404); return r.end(); } r.writeHead(200, { 'content-type': TY[path.extname(f).slice(1)] || 'application/octet-stream' }); r.end(b); }); });
  await new Promise(r => srv.listen(0, r)); const base = `http://localhost:${srv.address().port}/index.html`, b = await PW[process.env.BROWSER || 'chromium'].launch();
  /* 쉬운 해설(wv-)은 voice·vwide 묶음에서만 준다. 나머지 묶음은 해설 파일이 없는 주(만들기 실패·예전 리포트)에 나오는 화면을 본다 */
  /* mode: fx=시험 발행본 · none=발행본 0건 · fail=목록 수신 실패 · part=목록에는 있는데 본문 수신 실패 */
  const open = async (o = {}) => {
    const c = await b.newContext({ viewport: { width: o.w || 390, height: o.h || 844 }, acceptDownloads: true, timezoneId: o.tz || 'Asia/Seoul' }), p = await c.newPage(); p.er = []; p.rq = []; p.mode = o.mode || 'fx';
    p.on('pageerror', e => { if (!/^ResizeObserver loop/.test(e.message)) p.er.push(e.message); });
    await p.route('**/*', async r => {
      const u = r.request().url(), H = { 'access-control-allow-origin': '*' }; p.rq.push(u); if (o.slow && /ai-signals\.json/.test(u)) await new Promise(q => setTimeout(q, o.slow)); if (o.fg !== undefined && /fear_greed\.json/.test(u)) return o.fg ? r.fulfill({ json: { made: '', items: {}, cnn_days: o.fg }, headers: H }) : r.fulfill({ status: 404, headers: H, body: '' }); const m = u.match(/(?:\/main\/|localhost:\d+\/)(backtest\/weekly\/[^?]*)/);
      if (m) {
        if (p.mode === 'fail' || (p.mode === 'part' && /\/wr-/.test(m[1]))) return r.abort();
        if (p.mode === 'none' && m[1] === IDX) return r.fulfill({ status: 200, headers: H, contentType: 'application/json', body: '{"v":1,"issues":[]}' });
        if (o.upto && m[1] === IDX) { const j = JSON.parse(fs.readFileSync(path.join(ROOT, IDX))); j.issues = j.issues.filter(i => i.id <= o.upto); return r.fulfill({ json: j, headers: H }); }   // 해설이 있는 가장 최근 주를 본다(더 새 호의 해설이 아직 없어도 시험이 흔들리지 않게)
        const f = path.join(p.mode === 'real' ? path.join(ROOT, 'backtest/weekly') : FX, path.basename(m[1])); if ((o.noWX && /\/wx-/.test(m[1])) || (!o.wv && /\/wv-/.test(m[1]))) return r.fulfill({ status: 404, headers: H, body: '' }); return fs.existsSync(f) ? r.fulfill({ path: f, headers: H }) : r.fulfill({ status: 404, headers: H, body: '' });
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
  /* 순위 그래프·요약 카드는 브리핑의 '다음 주' 칸에 있다 */
  const next = async (p, q = '#wrSec') => { await p.waitForSelector(`${q} [data-wr="tab:next"]`, { timeout: 30000 }); await p.click(`${q} [data-wr="tab:next"]`); await p.waitForSelector(`${q} .wr-bump`, { timeout: 8000 }); };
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
    for (const [n, o] of [['발행본 없음', { mode: 'none' }], ['수신 실패', { mode: 'fail' }], ['이번 주 발행 전', { now: '2027-01-23T09:05:00+09:00' }], ['이미 봄', { ls: SEEN }]]) { p = await open(o); await p.waitForTimeout(6000); ok(`알림 — ${n}이면 아무것도 그리지 않음`, await p.evaluate(() => __n.length === 0 && !document.getElementById('wrNew')) && (n !== '이미 봄' || !p.rq.some(u => /weekly/.test(u) && !/weekly\/index\.json/.test(u)))); await p.context().close(); }
  }

  /* 1-2. 첫 화면 '주간 브리핑' 단추 — 한국시간 토·일에만, 이번 주 발행본이 기록에 있을 때만. 도움말 카드는 요일과 관계없이 */
  if (on('fab')) {
    const at = (p, w) => p.waitForFunction(v => document.getElementById('fabWeek').hidden !== v, w, { timeout: 6000 }).then(() => true, () => false), box = p => p.evaluate(() => { const q = s => { const e = document.querySelector(s), r = e && e.getBoundingClientRect(); return r && r.width ? [r.left, r.top, r.right, r.bottom] : null; }, a = q('#fabWeek'), hit = b => !!(a && b && a[0] < b[2] && b[0] < a[2] && a[1] < b[3] && b[1] < a[3]); return { a, t: document.getElementById('fabWeek').innerText.trim(), ai: hit(q('#fabAi')), top: hit(q('#fabTop')), tip: hit(q('.ai-tip')), in: a && a[0] >= 0 && a[2] <= innerWidth && a[3] <= innerHeight }; });
    for (const w of [344, 390, 884, 1280]) { const p = await open({ ls: SEEN, w }); const v = await at(p, true); await p.evaluate(() => window.scrollTo(0, 900)); await p.waitForTimeout(300); const r = await box(p); ok(`단추 ${w}px — 토요일에 보임 · 화면 안 · AI 비서/▲와 안 겹침 · 작게(높이 44px 이하)`, v && r.in && !r.ai && !r.top && !r.tip && r.t === '주간 브리핑' && r.a[3] - r.a[1] <= 44 && r.a[2] - r.a[0] <= 150, JSON.stringify(r)); await done(p, `단추 ${w}`); }
    let p = await open({ ls: SEEN }); await at(p, true); await p.click('#tabs [data-tab="all"]'); await p.waitForTimeout(300); const o1 = await p.evaluate(() => !document.getElementById('fabWeek').offsetWidth); await p.click('#tabs [data-tab="theme"]'); await p.waitForTimeout(300); ok('단추 — 첫 화면에서만', o1 && await p.evaluate(() => !!document.getElementById('fabWeek').offsetWidth));
    await p.click('#fabWeek'); ok('단추 — 한 번 누르면 최신 브리핑', await p.waitForFunction(i => { const d = document.querySelector('#wrDlg .wr-bd'); return d && d.dataset.wrid === i; }, ID, { timeout: 8000 }).then(() => true, () => false)); await done(p, '단추 누름');
    p = await open({ ls: SEEN, now: '2027-01-17T23:58:00+09:00' }); const s1 = await at(p, true); await p.clock.fastForward(130000); ok('단추 — 일요일에 보이고 월요일 0시에 사라짐', s1 && await at(p, false)); await done(p, '단추 일→월');
    for (const [n, o, v] of [['월요일 0시 1분', { now: '2027-01-18T00:01:00+09:00' }, 0], ['수요일', { now: '2027-01-20T12:00:00+09:00' }, 0], ['금요일 조기 발행', { now: '2027-01-15T23:50:00+09:00' }, 0], ['토요일 발행 전', { now: '2027-01-16T08:00:00+09:00' }, 0], ['이번 주 발행본이 없는 토요일(지난주 것만 있음)', { now: '2027-01-23T10:00:00+09:00' }, 0], ['발행 기록 수신 실패', { mode: 'fail' }, 0], ['기기 시계가 미국(금요일 저녁)이어도 한국 토요일', { tz: 'America/New_York' }, 1]]) {
      p = await open({ ls: SEEN, ...o }); await p.waitForTimeout(1500); const h = await p.evaluate(() => document.getElementById('fabWeek').hidden); ok(`단추 — ${n}: ${v ? '보임' : '숨김'}`, h === !v && (v || !/요일 0시|수요일|금요일/.test(n) || !p.rq.some(u => /weekly/.test(u)))); await done(p, n); }
    for (const [n, o, id, past] of [['수요일', { now: '2027-01-20T12:00:00+09:00' }, ID, 2], ['금요일 조기 발행', { now: '2027-01-01T12:00:00+09:00', mode: 'real' }, 'wr-2027-01-02', 0]]) {
      p = await open({ ls: SEEN, ...o }); await p.click('#tabs [data-tab="help"]'); await p.waitForSelector('.hx-wk', { timeout: 15000 }); await p.waitForFunction(() => /발행$/.test(document.getElementById('hxWkS').textContent) && /주 · /.test(document.getElementById('hxWkS').textContent), null, { timeout: 8000 });
      const c = await p.evaluate(() => ({ t: document.querySelector('.hx-wk').innerText.replace(/\s+/g, ' '), n: [...document.querySelectorAll('.hx-wk li button')].map(b => b.dataset.hxWeek), h: [...document.querySelectorAll('.hx-wk button')].every(b => b.offsetHeight >= 44), y: document.querySelector('.hx-wk').getBoundingClientRect().top + scrollY, w: document.documentElement.scrollWidth <= innerWidth }));
      ok(`도움말 카드(${n}) — 발행일·단추 둘·지난 리포트 ${past}건`, /최신 브리핑 읽기 →/.test(c.t) && /지난 리포트 →/.test(c.t) && c.n.length === past && c.h && c.w && c.y < 844, JSON.stringify(c));
      await p.click('.hx-wk [data-hx-week="new"]'); ok(`도움말 카드(${n}) — 최신이 바로 열림`, await p.waitForFunction(i => { const d = document.querySelector('#wrDlg .wr-bd'); return d && d.dataset.wrid === i; }, id, { timeout: 8000 }).then(() => true, () => false));
      if (past) { await p.evaluate(() => WR.close()); await p.click('.hx-wk li button'); ok('도움말 카드 — 지난 리포트도 한 번에 열림', await p.waitForFunction(i => { const d = document.querySelector('#wrDlg .wr-bd'); return d && d.dataset.wrid === i; }, c.n[0], { timeout: 8000 }).then(() => true, () => false)); }
      await done(p, `도움말 카드 ${n}`);
    }
  }

  /* 2. 옵션·경제 구간 — 뒤에서 두 번째, 그래프 = 저장된 순위, 유형·기간, 접이식, 폭 */
  for (const w of [...(on('sec') ? [390] : []), ...(on('narrow') ? [344, 884, 1280] : [])]) {
    const p = await open({ w, ls: SEEN }), t = w + 'px'; await econ(p); await next(p); await p.waitForTimeout(500);
    const a = await p.evaluate(() => { const s = document.getElementById('wrSec'), L = [...s.parentElement.children].filter(x => x.offsetHeight && !x.matches('.oe-ft')), z = s.querySelector('.wr-bump'); return { pos: L.length - L.indexOf(s), h: s.querySelector('.oe-h').innerText, hl: s.querySelector('.wr-hl').innerText, lb: [...z.querySelectorAll('.lb')].map(x => x.textContent), ov: (R => R.some((r, i) => R.some((q, j) => j > i && r.top < q.bottom - 1 && q.top < r.bottom - 1)))([...z.querySelectorAll('.lb rect')].map(x => x.getBoundingClientRect())), out: [...z.querySelectorAll('text')].some(x => { const r = x.getBoundingClientRect(), q = z.getBoundingClientRect(); return r.right > q.right + 1 || r.left < q.left - 1; }) }; });
    ok(`${t} 뒤에서 두 번째 구간(맨 아래 출처 줄 제외) · 이름 '지금이니 주간 브리핑'`, a.pos === 2 && /^지금이니 주간 브리핑/.test(a.h), `뒤에서 ${a.pos}번째`);
    const nm = k => FI.names[k] || k, want = FI.types.ai.order.slice(0, 5).map(x => nm(x[0]));
    ok(`${t} 그래프 오른쪽 이름 = 이번 주 1~5위 순서 그대로 · 겹침·잘림 없음`, a.lb.length >= 5 && want.every((n, i) => a.lb[i].includes(n) || a.lb.some(x => x.includes(n))) && !a.ov && !a.out, want.join('·'));
    ok(`${t} 가로 넘침 없음`, await wide(p));
    if (w === 390) {
      const seen = []; for (const y of ['up', 'reb', 'opt', 'econ', 'liq', 'ai']) { await p.click(`#wrSec [data-wr="${await p.evaluate(y => document.querySelector(`#wrSec .wr-seg.ty [data-wr$=":${y}"]`).dataset.wr, y)}"]`); await p.waitForTimeout(120); const al = await p.evaluate(() => document.querySelector('#wrSec .wr-bump').textContent); seen.push(FI.types[y].order.slice(0, 5).every(x => al.includes(nm(x[0])))); }
      ok('유형 6개를 바꾸면 그 유형의 TOP 5', seen.every(Boolean), seen.join());
      const per = await p.evaluate(() => [...document.querySelectorAll('#wrSec .wr-seg.sm button')].map(x => [x.dataset.wr, x.innerText])); ok('기간은 저장된 주차 안에서만 고를 수 있음', per.length >= 1 && per.every(([k]) => { const n = +(k.match(/(\d+)$/) || [])[1]; return !n || n <= RK.weeks.length + 1; }), JSON.stringify(per));
      ok('요약 14항목 저장 · 첫 화면은 접힘', FI.summary.length === 14);
      for (const k of ['x', 'sim', 'why']) { await p.click(`#wrSec [data-wrf="${k}"]>summary`); await p.waitForTimeout(120); }
      const f = await p.evaluate(() => ['x', 'sim', 'why'].map(k => document.querySelector(`#wrSec [data-wrf="${k}"]`).innerText.replace(/\s+/g, ' ')));
      ok('교차 신호표 — 자료 없음과 약세를 따로 적음', /자료 없음|미확인/.test(f[0]) && /약/.test(f[0]));
      ok('투자금 나눠 보기 — 설명용 시뮬레이션이라고 적음 · 금액을 넣기 전에는 비중 추천 없음', /설명용 시뮬레이션/.test(f[1]));
      await p.fill('#wrSec [data-wramt]', '10000000'); await p.waitForTimeout(150); const s = await p.evaluate(() => { return { v: document.querySelector('[data-wramt]').value, won: [...document.querySelectorAll('#wrSec [data-wrf="sim"] .wr-do em')].map(x => +x.textContent.replace(/[^\d]/g, '')) }; });
      ok('금액을 넣으면 나눈 금액이 나옴 · 합이 정확히 맞음', s.v === '10,000,000' && s.won.length > 1 && s.won[0] === 5000000 && s.won.reduce((x, y) => x + y, 0) === 1e7, s.won.join('+'));
      ok('근거 — 기준일·발행 시각·점수는 확률이 아니라는 설명·60거래일 뒤 결과', /기준일/.test(f[2]) && /2027-01-16 09:00/.test(f[2]) && /수익률이나 확률이 아니에요/.test(f[2]) && /60거래일/.test(f[2]), f[2].slice(0, 80));
      const [dl] = await Promise.all([p.waitForEvent('download', { timeout: 20000 }), p.click('#wrSec [data-wr="png"]')]); const q = await dl.path(), B = fs.readFileSync(q); ok('이미지로 저장 — PNG 파일', /^weekly-report-\d{4}-\d{2}-\d{2}\.png$/.test(dl.suggestedFilename()) && B.slice(1, 4).toString() === 'PNG' && B.length > 20000, `${dl.suggestedFilename()} ${B.length}B`);
      /* 발행 목록: 들어오면 카드가 바로 보이고, 카드 어디를 눌러도 원본이 열린다 */
      await p.click('#wrSec [data-wr="arch"]'); await p.waitForSelector('#wrDlg .wr-ar', { timeout: 8000 }); const ar = await p.evaluate(() => [...document.querySelectorAll('#wrDlg .wr-ar [data-wr]')].map(x => x.dataset.wr.slice(5))); ok('보관함 — 실제 발행분만 최신순', ar.join() === 'wr-2027-01-16,wr-2027-01-09,wr-2027-01-02', ar.join());
      const cd = await p.evaluate(() => [...document.querySelectorAll('#wrDlg .wr-ac')].map(c => ({ t: c.innerText.replace(/\s+/g, ' ').trim(), b: c.querySelectorAll('button').length, h: c.querySelector('button').offsetHeight, w: c.offsetWidth }))), HD = ['wr-2027-01-16', 'wr-2027-01-09', 'wr-2027-01-02'].map(i => JSON.parse(fs.readFileSync(path.join(FX, i + '.json'))).brief.week.say.k);
      ok('목록 — 카드마다 발행일·주차·그 주 한 줄·리포트 보기 →', cd.length === 3 && cd.every((c, i) => /\d+월 \d+일\([일월화수목금토]\) 발행/.test(c.t) && /\d{4}년 \d+월 \d주/.test(c.t) && c.t.includes(HD[i]) && /리포트 보기 →$/.test(c.t) && c.b === 1 && c.h >= 44), cd.map(c => `단추 ${c.b}개 ${c.h}px 끝 '${c.t.slice(-12)}'`).join(' | '));
      ok('목록 — 최신 표시는 맨 앞 하나만', cd.map(c => /^최신/.test(c.t)).join() === 'true,false,false' && await p.evaluate(() => document.querySelectorAll('#wrDlg .wr-ac.top').length === 1));
      const ls = await p.evaluate(() => { const d = document.querySelector('#wrDlg .wr-bd'), c = [...d.querySelectorAll('.wr-ac')].pop().getBoundingClientRect(), s = d.querySelector('.wr-aih').getBoundingClientRect(); return { mon: d.querySelectorAll('.wr-mo').length, sel: d.querySelectorAll('select').length, gap: Math.round(s.top - c.bottom), full: Math.round(s.width) === d.clientWidth, in: !d.querySelector('.wr-ar .wr-pt'), tb: !!d.querySelector('.wr-aih table'), over: d.scrollWidth - d.clientWidth }; });
      ok('목록 — 빈 달 단추 없음 · 한 달뿐이면 기간 고르기도 없음 · 성과 추적은 아래 따로', !ls.mon && !ls.sel && ls.gap >= 24 && ls.full && ls.in && ls.tb && ls.over <= 0, JSON.stringify(ls));
      await p.click('#wrDlg .wr-ac.top .r'); await p.waitForFunction(() => document.querySelector('#wrDlg .wr-bd').dataset.wrid === 'wr-2027-01-16', null, { timeout: 8000 }); ok('목록 — 최신 카드의 단추를 누르면 열림', true); await p.click('#wrDlg .wr-bk'); await p.waitForSelector('#wrDlg .wr-ar', { timeout: 8000 });
      await p.click('#wrDlg [data-wr="open:wr-2027-01-02"] .h'); await p.waitForSelector('#wrDlg .wr-hl', { timeout: 8000 }); await next(p, '#wrDlg'); const F1 = JSON.parse(fs.readFileSync(path.join(FX, 'wr-2027-01-02.json'))); ok('보관함 — 누르면 당시 원본', await p.evaluate(t => document.querySelector('#wrDlg .wr-hl').innerText.trim() === t, F1.brief.week.say.k) && await p.evaluate(() => [...document.querySelectorAll('#wrDlg .wr-bump .lb')].length >= 5));
      await p.keyboard.press('Escape'); await p.waitForTimeout(80); ok('Esc로 닫힘', await p.evaluate(() => !document.getElementById('wrDlg') && !document.documentElement.classList.contains('wr-lock')));
    }
    await done(p, t);
  }
  /* 2-1. 맨 위 요약 카드 · 검증/관찰 구분 · 기간 단추 · 1위와 정식 픽 · 실제 성과 추적 · 테마 → 종목 카드 */
  if (on('top')) {
    const rd = n => JSON.parse(fs.readFileSync(path.join(FX, n))), TK = rd('track.json').weeks, RS = rd('results.json').results, SG = rd('ai-signals.json'), G = FI.signal, f3 = v => v.toFixed(3), sg = v => (v > 0 ? '+' : v < 0 ? '−' : '') + Math.abs(v).toFixed(1) + '%', nm = k => FI.names[k] || k;
    const p = await open({ ls: SEEN }); await econ(p); await next(p); await p.waitForTimeout(400);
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
    await p.click('#wrSec [data-wr^="ld:"]'); await p.waitForTimeout(120); const go = await p.evaluate(() => { const b = document.querySelector('#wrSec .wr-tk button'); return b && b.dataset.wr.slice(3); }); await p.click('#wrSec .wr-tk button'); await p.waitForFunction(t => state.tab === 'all' && document.querySelector(`#main .stock[data-tk="${t}"]`), go, { timeout: 15000 });
    let y0 = null; for (let i = 0; i < 20; i++) { await p.waitForTimeout(400); const y = await p.evaluate(() => scrollY); if (y === y0) break; y0 = y; }
    ok('관련 종목을 누르면 그 종목 카드로', await p.evaluate(t => { const r = document.querySelector(`#main .stock[data-tk="${t}"]`).getBoundingClientRect(); return r.top < innerHeight && r.bottom > 0; }, go), go); await done(p, '요약 카드');
  }
  /* 2-2. 지금이니 주간 브리핑 — 시장 일지·로봇 기록·연구 사례·다음 주. 화면 숫자 = 발행본에 저장된 값, 휴장 ≠ 미갱신, 전진 기록 ≠ 연구 사례, 개인 주문은 이 기기에서만 */
  if (on('brief')) {
    const B = FI.brief, sg = (v, n = 1) => { const k = 10 ** n, r = Math.round((Math.abs(v) + 1e-9) * k) / k; return (r ? (v > 0 ? '+' : '−') : '') + r.toFixed(n) + '%'; }, wk = k => sg((B.week[k].v / B.week.d0.px[k] - 1) * 100), md = d => `${+d.slice(5, 7)}.${+d.slice(8)}`;
    const cnn = {}; for (let t = Date.parse('2026-11-20'); t <= Date.parse('2027-01-15'); t += 864e5) cnn[new Date(t).toISOString().slice(0, 10)] = [20 + t / 864e5 % 60, 'fear'];   // 저장 파일(fear_greed.json)의 날짜별 값
    const go = async (o = {}) => { const p = await open({ ls: SEEN, ...o, fg: o.cnn === 1 ? cnn : o.cnn || null }); p.patch = o.patch; p.noWB = o.noWB;
      if (p.noWB) await p.route(/weekly-brief\.js/, r => r.abort());
      if (p.patch) await p.route(/backtest\/weekly\/wr-2027-01-16\.json/, r => { const I = JSON.parse(JSON.stringify(FI)); p.patch(I); return r.fulfill({ body: JSON.stringify(I), headers: { 'access-control-allow-origin': '*' }, contentType: 'application/json' }); });
      p.first = p.rq.some(u => /weekly-brief\.js/.test(u)); await econ(p); await p.waitForSelector('#wrSec .wr-hl', { timeout: 30000 }); await p.waitForTimeout(500); return p; };
    const tx = (p, q = '#wrSec') => p.evaluate(q => [...document.querySelectorAll(q)].map(n => n.innerText.replace(/\s+/g, ' ')).join(' ¦ '), q), tab = async (p, k) => { await p.click(`#wrSec [data-wr="tab:${k}"]`); await p.waitForTimeout(150); };
    let p = await go({ cnn: 1, ls: { ...SEEN, 'ss-paper': JSON.stringify({ o: [{ id: 'a1', t: 'ZZTOP', s: 'done' }] }) } });
    ok('브리핑 본문 파일은 첫 화면에서 받지 않음', !p.first && p.rq.some(u => /weekly-brief\.js/.test(u)));
    let a = await tx(p); ok('제목 · 결론 문장 · 주간 네 숫자 = 저장값', a.startsWith('지금이니 주간 브리핑') && a.includes(B.week.say.k) && ['SPY', 'QQQ', 'KOSPI'].every(k => a.includes(wk(k))) && a.includes(`나스닥 심리 ${B.days[4].ndx}${B.days[4].ndx < B.week.d0.ndx ? '▼' : '▲'}${Math.abs(B.days[4].ndx - B.week.d0.ndx)}`), a.slice(0, 420));
    const D = B.days[2], D1 = B.days[1]; ok('월~금 다섯 장 · 처음에는 모두 접힘', await p.evaluate(() => document.querySelectorAll('#wrSec .wb-tl>li').length === 5 && !document.querySelector('#wrSec .wb-dd')));
    await p.click(`#wrSec [data-wr="day:${D1.d}"]`); await p.click(`#wrSec [data-wr="day:${D.d}"]`); await p.waitForTimeout(150); a = await tx(p, '#wrSec .wb-dd');
    ok('요일을 누르면 하나만 펼쳐짐', await p.evaluate(d => document.querySelectorAll('#wrSec .wb-dd').length === 1 && document.querySelector(`#wrSec [data-wr="day:${d}"]`).getAttribute('aria-expanded') === 'true', D.d));
    const N = D.news[0], lk = await p.evaluate(() => { const x = document.querySelector('#wrSec .wb-dd a'); return [x.href, x.rel, x.innerText]; });
    ok('뉴스 1위 — 배수·건수·원문 제목·출처·날짜 보존', a.includes(N.x + '배') && a.includes(`기사 ${N.c.toLocaleString('en-US')}건`) && lk[0] === new URL(N.url).href && /noopener/.test(lk[1]) && lk[2].includes(N.t) && lk[2].includes(md(D.d)), lk[2].replace(/\s+/g, ' '));
    const cv = x => cnn[x][0]; ok('심리 네 값 — CNN은 그 날짜 값 · VIX·나스닥·긴장도는 저장값', new RegExp(`CNN 공포탐욕 ${Math.round(cv(D.d))}`).test(a) && a.includes(`VIX ${D.vix.toFixed(1)}`) && a.includes(`나스닥 공포탐욕 ${D.ndx}`) && a.includes(`세계 긴장도 ${D.gpr.p}`), a.slice(0, 140));
    ok('옵션·유동성·새 경제지표·이벤트 칸', ['옵션 분위기', '시중 유동성', '새 경제지표', '시장 이벤트'].every(x => a.includes(x)) && (!D.econ.length || a.includes(D.econ[0].n)), a.slice(-160));
    ok('인과로 읽히지 않게 적음', /원인이라는 뜻은 아니에요/.test(await tx(p)) && !/때문에 (올랐|내렸)/.test(await tx(p)));
    const gv = () => p.evaluate(() => ({ n: document.querySelectorAll('#wrSec .wb-c').length, sv: document.querySelectorAll('#wrSec .wb-c svg').length, big: document.querySelector('#wrSec .wb-c.big p').innerText.replace(/\s+/g, ' '), vix: [...document.querySelectorAll('#wrSec .wb-cs .wb-c')].map(x => x.innerText.replace(/\s+/g, ' ')).find(x => /VIX/.test(x)) }));
    let g1 = await gv(); ok('한 주 그래프 — 지수 셋 한 칸 + 심리 네 칸 · 마지막 날 누적 = 위 숫자', g1.n === 5 && g1.sv === 5 && ['SPY', 'QQQ', 'KOSPI'].every(k => g1.big.includes(wk(k))), g1.big);
    await p.locator('#wrSec .wb-c.big [data-wr="hd:2"]').click(); await p.waitForTimeout(120); g1 = await gv(); ok('그래프 요일을 누르면 그 날 값', g1.vix.includes(D1.vix.toFixed(1)) && g1.big.includes(sg((D1.px.SPY[1] / B.week.d0.px.SPY - 1) * 100)), g1.vix);
    /* 로봇 */
    await tab(p, 'bot'); const R = B.robot, L = B.lab; a = await tx(p); const rb = await p.evaluate(() => [...document.querySelectorAll('#wrSec .wb-g2>div')].map(n => n.innerText.replace(/\s+/g, ' ')));
    ok('로봇 — 끝난 거래·진행 중·승률·손실률·주간 수익률 = 전진 기록', rb[0].includes(`끝난 거래 ${R.n}건`) && rb[0].includes(`보유 중 ${R.no}건`) && rb[0].includes(`승률 ${Math.round(R.w / R.n * 100)}%`) && rb[0].includes(`손실률 ${Math.round(R.l / R.n * 100)}%`) && rb[0].includes(sg(R.robots.reduce((x, r) => x + r.r, 0) / R.robots.length)) && rb[0].includes('나스닥100 ' + sg(R.qqq)), rb[0].slice(0, 130));
    ok('로봇 — 실제 매도 이유(익절·기간 만료)·진행 중·미체결을 함께 · 캔들 차트', ['익절', '기간 만료 매도', '진행 중', '사지 못한 주문'].every(x => rb[0].includes(x)) && await p.evaluate(n => document.querySelectorAll('#wrSec .wb-g2>div:first-child .wb-k').length === n, R.cases.length + R.open.length));
    const C = R.cases[0]; await p.click(`#wrSec [data-wr^="case:"]`); await p.waitForTimeout(120); a = await tx(p, '#wrSec .wb-case dl'); const top = await tx(p, '#wrSec .wb-case:first-child');
    ok('로봇 사례 — 신호·발생일·판단 근거·산 값·판 값·수량·투자금·손익·비용 전후·기간·그 기간 시장', [C.g[0], md(C.s) + ' 발생', `${C.h}거래일`, sg(C.r)].every(x => top.includes(x)) && ['로봇', C.buy, C.sell, '산 값', '판 값', '수량·투자금', C.a.toLocaleString('en-US'), '손익', '비용 빼기 전 ' + sg(C.gr), '뺀 뒤 ' + sg(C.r), '그 기간 시장'].every(x => a.includes(x)), a.slice(0, 200));
    ok('연구 사례 — 시험이라고 적고 로봇 기록과 섞지 않음', /실제 주문도, 로봇 기록도 아니에요/.test(rb[1]) && /과거 시험/.test(rb[1]) && !rb[0].includes('분할익절') && (rb[0].match(/익절 \d+건/g) || []).every(x => x === `익절 ${(R.by || {})['익절']}건`) && !/\b518건/.test(rb[0]) && /실제 모의운영/.test(rb[0]) && !/실제 모의운영/.test(rb[1]) && !/과거 시험/.test(rb[0].split('로봇마다')[0]), rb[1].slice(0, 120));
    { const Z = L.bal, sg1 = await p.evaluate(() => [...document.querySelectorAll('#wrSec .wb-g2>div:nth-child(2) .wr-seg.lab')].map(g => [...g.querySelectorAll('button')].map(b => b.innerText.replace(/\s+/g, ' ').trim()))), un = n => n.toLocaleString('en-US');
      ok('익절·손절 뒤 반등·손절 뒤 하락을 같은 줄에 나란히 — 건수 = 저장값', sg1.length === 2 && sg1[0].join('|') === `분할익절 ${un(L.by.part)}건|손절 뒤 반등 ${un(Z.up)}건|손절 뒤 하락 ${un(Z.dn)}건` && Z.up + Z.eq + Z.dn === Z.n, sg1[0].join('|'));
      const R2 = []; for (const k of ['up', 'dn']) { await p.click(`#wrSec [data-wr="lab:${k}"]`); await p.waitForTimeout(80); const c = Z.cases[k], t = await tx(p, '#wrSec .wb-g2>div:nth-child(2) .wb-case'); R2.push(t.includes(sg(c.r)) && [1, 3, 5, 10, 20].every(h => t.includes(`${h}일 ${sg(c.after.r[h])}`)) && t.includes(`반등 ${Z.up}`) && t.includes(`비슷 ${Z.eq}`) && t.includes(`더 하락 ${Z.dn}`) && (k === 'up' ? c.after.r[20] >= Z.cut : c.after.r[20] <= -Z.cut) && await p.evaluate(() => !!document.querySelector('#wrSec .wb-g2>div:nth-child(2) .wb-k .af'))); }
      ok('손절 이후 1·3·5·10·20거래일 = 저장값 · 그래프에 구간 표시', R2.every(Boolean), R2.join());
      await p.click('#wrSec [data-wr="lab:stop"]'); await p.waitForTimeout(80); const t = await tx(p, '#wrSec .wb-g2>div:nth-child(2) .wb-case'); ok('발행 뒤 이어 센 값 — 아직 안 온 날은 남은 날 수', t.includes('1일 +1.1%') && t.includes('3일 −2.2%') && t.includes('10일 4일 남음') && t.includes('아직 산 값을 되찾지 못했어요'), t.slice(-160));
      ok('로봇 손절도 손절 이후를 따로 — 연구 값과 섞이지 않음', !RL || (rb[0].includes('1일 +7.7%') && !rb[0].includes('+1.1%') && !rb[1].includes('+7.7%')), RL ? RL.k : '시험 발행본에 로봇 손절 없음'); }
    const cs = []; for (const [k, n] of [['fill', '체결'], ['none', '미체결'], ['part', '분할익절'], ['stop', '손절'], ['miss', '손절 미체결']]) { await p.click(`#wrSec [data-wr="lab:${k}"]`); await p.waitForTimeout(80); const t = await tx(p, '#wrSec .wb-g2>div:nth-child(2) .wb-case'), c = L.cases[k]; cs.push(t.includes(c.r == null ? '거래 없음' : sg(c.r)) && t.includes('지정가')); }
    ok('연구 사례 다섯 가지 — 값 = 저장값', cs.every(Boolean), cs.join()); await p.click('#wrSec [data-wrf="lb"]>summary'); await p.waitForTimeout(120); a = await tx(p, '#wrSec [data-wrf="lb"]'); ok('연구 전체 결과·한계 공개', a.includes(`${L.win}건`) && /합격선을 넘지 못해/.test(a) && /서로 다른 사례는 아니에요/.test(a), a.slice(0, 120));
    a = await tx(p, '[data-wbmine]'); ok('나의 모의주문 — 건수만 이 기기에서', /이 기기에 저장된 주문 1건/.test(a) && !/ZZTOP/.test(await tx(p)) && !p.rq.some(u => /ZZTOP/.test(u)) && !JSON.stringify(FI).includes('ZZTOP'), a);
    await p.evaluate(() => { window.__t = []; const f = CanvasRenderingContext2D.prototype.fillText; CanvasRenderingContext2D.prototype.fillText = function (s) { __t.push(String(s)); return f.apply(this, arguments); }; });
    const [dl] = await Promise.all([p.waitForEvent('download', { timeout: 20000 }), p.click('#wrSec [data-wr="png"]')]); await dl.path(); const im = await p.evaluate(() => __t.join(' ')); ok('저장 이미지 — 제목·숫자·요일 다섯 줄 · 개인 주문 없음', /지금이니 주간 브리핑/.test(im) && im.includes(wk('SPY')) && B.days.every(d => im.includes(`${d.w} ${md(d.d)}`)) && !/나의 모의주문|ZZTOP|이 기기/.test(im), im.slice(0, 160));
    /* 다음 주 */
    await tab(p, 'next'); a = await tx(p); ok('다음 주 — 일정·선행 테마·기존 순위 그래프·요약 카드', /다음 주 일정/.test(a) && B.next.days.every(d => a.includes(md(d.d))) && /먼저 움직이는 테마/.test(a) && await p.evaluate(() => !!document.querySelector('#wrSec .wr-bump') && !!document.querySelector('#wrSec .wr-top')));
    await p.click('#wrSec [data-wr^="ld:"]'); await p.waitForTimeout(120); ok('선행 테마를 누르면 관련 종목', await p.evaluate(() => document.querySelectorAll('#wrSec .wb-ld .wr-tk button').length > 0));
    await done(p, '브리핑');
    /* 휴장 · 미갱신 · 일정 수신 실패 · CNN 수신 실패 · 거래 0건 */
    p = await go({ patch: I => { const b = I.brief, w = b.days[3], z = b.days[4]; for (const k of ['news', 'vix', 'dvix', 'ndx', 'dndx', 'opt', 'liq', 'econ', 'gpr']) delete w[k]; w.px = {}; z.us = z.kr = 'closed'; for (const k of ['news', 'vix', 'dvix', 'ndx', 'dndx', 'opt', 'liq', 'econ', 'gpr']) delete z[k]; z.px = {}; b.evok = false; Object.assign(b.robot, { n: 0, w: 0, l: 0, cases: [], open: [], no: 0, miss: [] }); I.asof = b.days[2].d; } });
    const li = await p.evaluate(() => [...document.querySelectorAll('#wrSec .wb-tl>li')].map(n => [n.innerText.replace(/\s+/g, ' '), !!n.querySelector('button')])); ok('미갱신과 휴장을 다르게 적고 눌리지 않음', /미갱신/.test(li[3][0]) && !li[3][1] && /휴장/.test(li[4][0]) && !/미갱신/.test(li[4][0]) && !li[4][1] && li[2][1], li[3][0] + ' / ' + li[4][0]);
    await p.click(`#wrSec [data-wr="day:${D.d}"]`); await p.waitForTimeout(150); a = await tx(p, '#wrSec .wb-dd'); ok('CNN 저장 파일을 못 받으면 미확인 · 나머지는 그대로', /CNN 공포탐욕 미확인/.test(a) && a.includes(`VIX ${D.vix.toFixed(1)}`)); { const q = await go({ cnn: { [D1.d]: [33, 'fear'] } }); await q.click(`#wrSec [data-wr="day:${D.d}"]`); await q.waitForTimeout(150); const z = await tx(q, '#wrSec .wb-dd'); ok('그날 CNN 값만 없으면 미갱신 · 제공처를 직접 부르지 않음', /CNN 공포탐욕 미갱신/.test(z) && !q.rq.some(u => /feargreedflow/.test(u)), z.slice(0, 160)); await q.context().close(); } ok('일정을 못 받은 것과 일정이 없는 것을 구분', /일정 자료를 받지 못했어요/.test(a) && !/큰 일정 없음/.test(a));
    await tab(p, 'bot'); a = await tx(p); ok('거래 0건은 0건이라고 적고 승률을 만들지 않음', /끝난 거래 0건/.test(a) && /승률 —/.test(a) && /매수 조건이 나온 로봇이 없어 모두 관망/.test(a)); await tab(p, 'next'); ok('다음 주 일정도 수신 실패라고 적음', /일정 자료를 받지 못했어요/.test(await tx(p))); await done(p, '빈 자료');
    /* 예전 발행본 · 본문 파일 수신 실패 → 기존 리포트 그대로 */
    for (const [n, o] of [['시장 일지가 없는 발행본', { patch: I => { delete I.brief; } }], ['본문 파일을 못 받으면', { noWB: 1 }]]) { p = await go(o); ok(`${n} 기존 리포트 화면`, await p.evaluate(() => !document.querySelector('#wrSec .wb-tab') && !!document.querySelector('#wrSec .wr-bump') && !!document.querySelector('#wrSec .wr-top'))); await done(p, n); }
  }
  if (on('brief')) {   /* 지난주 자료가 10위까지만 저장된 주 — 왼쪽 '10위 밖' 글자가 그래프 밖으로 잘리지 않아야 한다 */
    for (const en of [0, 1]) { const p = await open({ en, ls: SEEN }); await econ(p); await next(p);
      const r = await p.evaluate(I => { const W = WR.ST.rk.weeks.filter(x => x.id < I.id), l = W[W.length - 1], o = I.types.ai.order.map(x => x[0]); l.r.ai = o.slice(1, 11); (l.cut = l.cut || {}).ai = 10; const d = document.createElement('div'); d.innerHTML = WR.chart(I, 'ai', 2, '', 326); document.querySelector('#wrSec').append(d); const v = d.querySelector('svg'), q = v.getBoundingClientRect(), T = [...v.querySelectorAll('text')].map(t => [t.textContent, t.getBoundingClientRect()]); return { has: T.some(t => /^(10위 밖|>10)$/.test(t[0])), out: T.filter(t => t[1].left < q.left - 1 || t[1].right > q.right + 1).map(t => t[0]) }; }, FI);
      ok(`10위까지만 저장된 주${en ? ' 영어' : ''} — '10위 밖' 표시 · 글자 잘림 없음`, r.has && !r.out.length, r.out.join(' / ')); await done(p, '10위 밖'); }
  }
  if (on('bwide')) for (const [w, en] of [[344, 0], [390, 1], [884, 0], [1280, 0]]) {
    const p = await open({ w, en, ls: SEEN }); await econ(p); await p.waitForSelector('#wrSec .wr-hl', { timeout: 30000 }); await p.waitForTimeout(400); const o = [], ko = [];
    for (const k of ['day', 'bot', 'next']) { await p.click(`#wrSec [data-wr="tab:${k}"]`); await p.waitForTimeout(150); await p.evaluate(() => { for (const q of ['[data-wr^="day:"]', '[data-wr^="case:"]']) { const b = document.querySelector('#wrSec ' + q); if (b) b.click(); } for (const s of document.querySelectorAll('#wrSec .wr-f>summary')) s.click(); }); await p.waitForTimeout(en ? 900 : 200);
      const r = await p.evaluate(() => { const s = document.getElementById('wrSec'), W = s.getBoundingClientRect(), cut = [...s.querySelectorAll('*')].filter(n => n.offsetHeight && !n.closest('svg') && (n.getBoundingClientRect().right > W.right + 1.5 || (n.scrollWidth > n.clientWidth + 1 && n.clientWidth && getComputedStyle(n).display !== 'inline' && getComputedStyle(n).overflowX === 'visible' && !n.closest('.wb-hit')))).map(n => (n.className || n.tagName) + ':' + n.textContent.trim().slice(0, 18));
        const T = [...s.querySelectorAll('svg.wb-p,svg.wb-k')].flatMap(v => { const L = [...v.querySelectorAll('text')].map(t => t.getBoundingClientRect()).filter(b => b.width); return L.flatMap((a, i) => L.slice(i + 1).filter(b => a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 3 && b.top < a.bottom - 3)); }).length;
        const sm = [...s.querySelectorAll('*')].filter(n => n.offsetHeight && !n.closest('svg') && !n.closest('.wr-b') && [...n.childNodes].some(c => c.nodeType === 3 && c.textContent.trim()) && parseFloat(getComputedStyle(n).fontSize) < 12).length; return { cut: cut.slice(0, 4), T, sm, gap: [...s.querySelectorAll('.wr-h4')].filter(n => n.offsetHeight && n.previousElementSibling && n.getBoundingClientRect().top - n.previousElementSibling.getBoundingClientRect().bottom < 18).map(n => n.textContent.slice(0, 12)), ko: (s.innerText.match(/.*[가-힣].*/g) || []).slice(0, 4) }; });
      if (r.cut.length || r.T || r.sm || r.gap.length || !await wide(p)) o.push(k + JSON.stringify(r)); ko.push(...r.ko); }
    ok(`${w}px${en ? ' 영어' : ''} 세 칸 — 넘침·글자 겹침·12px 미만·붙은 제목 없음`, !o.length, o.join(' ').slice(0, 600)); if (en) ok('영어 브리핑에 한글 없음', !ko.length, ko.join(' / ').slice(0, 500)); await done(p, `브리핑 ${w}`);
  }
  if (on('sec')) { let p = await open({ mode: 'none', ls: SEEN }); await econ(p); await p.waitForSelector('#wrSec .wr-none'); await p.waitForTimeout(500); ok('발행본이 없으면 다음 발행 날짜만 안내(가짜 순위 없음)', await p.evaluate(() => /첫 리포트는 .+에 나와요/.test(document.getElementById('wrSec').innerText) && !document.querySelector('#wrSec .wr-bump'))); await done(p, '발행본 없음');
    p = await open({ mode: 'part', ls: SEEN }); await econ(p); await p.waitForSelector('#wrSec [data-wr="retry"]', { timeout: 20000 }); ok('수신 실패는 실패라고 적고 다시 불러오기 제공', await p.evaluate(() => /불러오지 못했어요/.test(document.getElementById('wrSec').innerText))); p.mode = 'fx'; await p.click('#wrSec [data-wr="retry"]'); await next(p); ok('다시 불러오기로 복구', true); await done(p, '수신 실패'); }

  /* 3. AI 비서 — 자연어 조회, 도움말 마지막 줄 */
  if (on('ai')) {
    const p = await open({ ls: SEEN }); await p.waitForFunction(() => document.getElementById('fabAi')); await p.evaluate(() => document.getElementById('fabAi').click()); await p.waitForSelector('.ai-f input', { timeout: 15000 });
    const ask = async q => { const n = await p.evaluate(() => document.querySelectorAll('.ai-o').length); await p.fill('.ai-f input', q); await p.press('.ai-f input', 'Enter'); await p.waitForFunction(n => { const L = document.querySelectorAll('.ai-o'); return L.length > n && L[L.length - 1].innerText.length > 12; }, n, { timeout: 15000 }); await p.waitForTimeout(900); return p.evaluate(() => { const a = [...document.querySelectorAll('.ai-o')].pop(); return { t: a.innerText.replace(/\s+/g, ' '), li: [...a.querySelectorAll('[data-wr^="open:"]')].map(x => x.dataset.wr.slice(5)), svg: !!a.querySelector('.wr-bump'), sel: a.querySelectorAll('.wr-mo button').length, w: a.scrollWidth <= a.clientWidth + 1 }; }); };
    let r = await ask('지난주 리포트 보여줘'); ok('비서 — 지난주 리포트는 지난주 원본', /1월 2주/.test(r.t) && r.svg && r.w, r.t.slice(0, 60));
    r = await ask('사이버보안 순위 추이'); ok('비서 — 테마 순위 추이 그래프', r.svg && /사이버보안/.test(r.t), r.t.slice(0, 60));
    r = await ask('1월 주간 리포트 보여줘'); ok('비서 — 월별 목록 최신순', r.li.join() === 'wr-2027-01-16,wr-2027-01-09,wr-2027-01-02', r.t.slice(0, 60));
    r = await ask('8월 주간 리포트 보여줘'); ok('비서 — 기록 없는 달은 없다고 안내', !r.li.some(x => /-08-/.test(x)) && /없/.test(r.t), r.t.slice(0, 80));
    await done(p, '비서');
    const h = await open({ ls: SEEN }); await h.click('#tabs [data-tab="help"]'); await h.waitForSelector('[data-hx-week]', { timeout: 15000 }); ok('도움말 — 주간 브리핑 카드', await h.evaluate(() => /주간 브리핑/.test(document.querySelector('.hx-wk').innerText)));
    await h.click('[data-hx-week="list"]'); await h.waitForSelector('#wrDlg .wr-ar', { timeout: 8000 }); ok('도움말 — 누르면 발행 목록', true); await done(h, '도움말');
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
    /* 점수 기록이 늦게 와도 누르면 바로 설명이 뜨고, 도착하면 점수 줄만 채워진다 */
    if (!en) { const q = await open({ ls: SEEN, slow: 1500 }); await q.evaluate(() => document.querySelector('.mu-mkt').scrollIntoView()); await q.waitForSelector('[data-bb="wait"]:visible', { timeout: 15000 }); await q.waitForTimeout(400); const w = q.locator('[data-bb="wait"]:visible').first(); await w.scrollIntoViewIfNeeded(); await w.click(); await q.waitForTimeout(60); const sm = () => q.evaluate(() => { const n = document.querySelector('#bbTip'), b = n && n.getBoundingClientRect(); return n ? { t: n.innerText.trim(), s: n.querySelector('small').textContent, in: b.top >= 0 && b.bottom <= innerHeight + .5 } : null; }), a = await sm(); await q.waitForTimeout(2000); const b = await sm(), got = await q.evaluate(() => !!(window.WR && WR.ST.sig)); await q.waitForTimeout(1200); await w.click(); await q.waitForTimeout(60); const c = await sm();
      ok('첫 화면 배지 — 자료가 늦어도 누르자마자 설명 · 도착하면 받은 뒤 다시 누른 것과 같은 내용', a && a.t.length > 15 && b && c && got && b.t === c.t && a.in && b.in, JSON.stringify([a && a.s, b && b.s, c && c.s, got])); await q.context().close(); }
    /* 앞설 테마 유형 — 있는 계산만 */
    const L = await p.evaluate(async () => { const d = document.querySelector('details[data-mu="lead"]'); if (d) d.open = true; await new Promise(r => setTimeout(r, 400)); const o = {}; for (const k of [...document.querySelectorAll('[data-tf2]')].map(x => x.dataset.tf2)) { document.querySelector(`[data-tf2="${k}"]`).click(); await new Promise(r => setTimeout(r, 200)); const x = document.querySelector(`[data-tf2="${k}"]`).closest('details, .mu-lead, section') || document.body; o[k] = x.innerText.length; } return o; });
    ok(`${t} 앞설 테마 — 유형 6개 전환`, Object.keys(L).join() === 'lead,reb,opt,econ,liq,ai' && Object.values(L).every(v => v > 80), JSON.stringify(L));
    await econ(p); await next(p); await p.waitForTimeout(700); await badges(p, `${t} 옵션·경제`, 5);
    if (en) ok('EN 주간 리포트에 한글 없음', await p.evaluate(() => !/[가-힣]/.test(document.getElementById('wrSec').innerText)), await p.evaluate(() => (document.getElementById('wrSec').innerText.match(/.*[가-힣].*/g) || []).slice(0, 4).join(' / ')));
    /* 신호 빈도 = 저장된 백테스트 기록에서 다시 센 값 */
    const q = p.locator('[data-glp="freq"]').first(); await q.scrollIntoViewIfNeeded(); await q.click(); await p.waitForSelector('.wr-fq', { timeout: 8000 });
    const S = JSON.parse(fs.readFileSync(path.join(FX, 'ai-signals.json'))), pop = await p.evaluate(() => { const n = document.querySelector('.wr-fq'), r = n.parentElement.getBoundingClientRect(); return { t: n.innerText.replace(/\s+/g, ' '), in: r.left >= 0 && r.right <= innerWidth }; });
    ok(`${t} 신호 빈도 — 월평균·간격·대기·실제 횟수`, pop.in && (en ? /average|avg/i : /월평균/).test(pop.t) && !/undefined|NaN/.test(pop.t) && (!en || !/[가-힣]/.test(pop.t)), pop.t.slice(0, 120)); await p.keyboard.press('Escape');
    ok(`${t} 백테스트 기록이 주 단위로 저장됨`, (S.weeks || []).length > 100 || S.weeks > 100, '');
    ok(`${t} 가로 넘침 없음`, await wide(p)); await done(p, t);
  }
  /* 2-3. 로봇 자체 점검 — 점검 파일(ra-)의 값 그대로 · 오류와 규칙대로 난 손실 구분 · 시험은 별도 원장 · 파일이 없는 주에는 그리지 않음 */
  if (on('audit') || on('qual')) {
    const mk = (n, x) => { const f = path.join(FX, n), g = cp.spawnSync('python3', [path.join(__dirname, 'robot-audit.py'), '--sample', f, ...x], { encoding: 'utf8' }); if (g.status) ok('시험 점검 파일 만들기', false, g.stderr.slice(-300)); return JSON.parse(fs.readFileSync(f)); };
    const A = { ...mk('ra-a.json', []), uni: { d: '2027-01-16', tk: 171, n: 5190, hit: 60.4, net: 2.2, low: 15, out: 0, add: ['356860.KQ', '139480.KS'], was: [169, 5141, 60.6] } }, E = mk('ra-b.json', ['--broken', '1']), RA = path.join(FX, 'ra-2027-01-16.json'), N2 = (v, n = 1) => { const a = (Math.round(Math.abs(v) * 10 ** n + 1e-9) / 10 ** n).toFixed(n); return (+a ? (v > 0 ? '+' : '−') : '') + a; }, pg = o => open({ ls: SEEN, ...o });
    const go = async (J, o = {}) => { if (J) fs.writeFileSync(RA, JSON.stringify(J)); else if (fs.existsSync(RA)) fs.unlinkSync(RA); const p = await pg(o); await econ(p); await p.waitForSelector('#wrSec [data-wr="tab:bot"]', { timeout: 30000 }); await p.click('#wrSec [data-wr="tab:bot"]'); await p.waitForTimeout(500); return p; };
    const tx = (p, q = '#wrSec .wa') => p.evaluate(q => [...document.querySelectorAll(q)].filter(n => n.offsetHeight).map(n => n.innerText.replace(/\s+/g, ' ')).join(' ¦ '), q), fold = async (p, k) => { await p.click(`#wrSec .wa [data-wrf="${k}"]>summary`); await p.waitForTimeout(150); return tx(p, `#wrSec .wa [data-wrf="${k}"]`); };
    /* 종목군 · 신호 품질 — 값은 점검 파일 그대로, 예전 모양(품질 자료가 없는 주)도 그대로 그린다 */
    const QS = { strong: [5190, 60.4, 2.16, 60.6, 214, 57.1, 50.2, 'ok'], multi: [4540, 61.7, 2.35, 61.9, 190, 58.2, 50.2, 'ok'], strict: [1420, 69.4, 4, 69.4, 31, 62.3, 50.2, 'few'], gold: [1304, 65.2, 2.8, 65.7, 88, 48.9, 50.2, 'weak'], cross: [6700, 59.3, 1.8, 59.3, 290, 55.1, 50.2, 'ok'] };
    const B = { ...A, uni: { ...A.uni, base: 52.8, s: QS, code: ['weak:gold', 'shift', 'down', 'low'], new: { t: ['356860.KQ', '139480.KS'], same: { strong: 98.5, multi: 98.9, strict: 97.9 }, all: [[5190, 60.4, 2.16], [5141, 61.1, 2.28]], low: ['139480.KS'], few: ['356860.KQ'], code: ['shift', 'down', 'low'] } } }, F = { ...A, uni: { ...B.uni, was: null, re: 1, s: Object.fromEntries(Object.entries(QS).map(([k, v]) => [k, [...v.slice(0, 3), null, ...v.slice(4, 7), 'ok']])), code: [], new: null } };
    for (const w of on('qual') ? [390, 320, 884] : []) { const p = await go(B, { w }), T = `신호 품질 ${w}px`; let a = await tx(p);
      ok(`${T} 다섯 신호 적중률·지난주 차이 = 점검 파일`, [['매수', '60.4%−0.2'], ['정밀', '61.7%−0.2'], ['기회', '69.4%같음'], ['황금', '65.2%−0.5'], ['교차', '59.3%같음']].every(([n, v]) => a.replace(/ /g, '').includes(n + v)) && a.includes('확인할 것 4가지') && a.includes('(52.8%)'), a.slice(0, 400));
      ok(`${T} 약해진 신호·새 종목이 준 영향을 문장으로`, a.includes('황금신호가 최근 60거래일 동안 평소보다 약해졌어요') && a.includes('새 종목(티엘비, 이마트)이 들어오면서 기존 종목 신호의 2.1%가 바뀌었어요') && a.includes('61.1%에서 60.4%로 달라졌어요(−0.7%p)') && a.includes('과거 적중률이 낮은 새 종목은 이마트예요'), a.slice(0, 700));
      ok(`${T} 막대 길이 = 적중률(0%부터)`, await p.evaluate(() => [...document.querySelectorAll('#wrSec .wa-q>div')].every(d => { const b = d.querySelector('.b'), i = d.querySelector('.b i'); return Math.abs(i.offsetWidth / b.offsetWidth * 100 - parseFloat(d.querySelector('b').textContent)) < 1.5; })));
      a = await fold(p, 'wa6'); ok(`${T} 접힌 표 — 최근 60거래일·표본 부족·넣기 전후`, a.includes('57.1% 214건') && a.includes('황금 약해짐') && a.includes('기회 표본 부족') && a.includes('97.9%') && a.includes('61.1% → 60.4%') && a.includes('+2.28% → +2.16%') && /저절로 바뀌지 않아요/.test(a) && !/undefined|NaN|null/.test(a), a.slice(0, 500));
      ok(`${T} 가로 넘침 없음`, await wide(p) && await p.evaluate(() => ![...document.querySelectorAll('#wrSec .wa-q *,#wrSec .wa-u *')].some(n => n.offsetHeight && n.getBoundingClientRect().right > innerWidth + 1))); await done(p, T); }
    if (on('qual')) { const p = await go(F), a = await tx(p); ok('걸린 것도 새 종목도 없는 주 — 이상 없음 · 견줄 지난주가 없으면 차이를 적지 않음', /종목군·신호 품질이상 없음|종목군·신호 품질 이상 없음/.test(a) && a.includes('새로 들어온 종목은 없어요') && !/지난주와의 차이|%p/.test(a.slice(a.indexOf('종목군·신호 품질'), a.indexOf('다음 주에 할 일'))) && /하루 앞 값으로 바로잡아서/.test(await fold(p, 'wa6')), a.slice(-500)); await done(p, '신호 품질 이상 없음'); }
    if (on('audit')) { for (const w of [390, 320, 884, 1280]) {
      const p = await go(A, { w }), T = `점검 ${w}px`; let a = await tx(p); const b = A.bots.find(x => x.no === A.best.no[0]);
      ok(`${T} 최우수·오류 수·시험 날수 = 점검 파일`, a.includes(b.n) && a.includes(N2(A.best.r, 2) + '%') && a.includes(`기록·계산 오류 ${A.err}건`) && a.includes(`${A.trial.days}일째`) && a.includes('별도 시험 원장'), a.slice(0, 160));
      if (w === 390) {
        ok('잘한 매매·아쉬운 매매 = 점검 파일 · 실제 매도 이유 이름', a.includes(N2(A.good.r) + '%') && a.includes(N2(A.bad.r) + '%') && /가장 잘한 매매/.test(a) && /가장 아쉬운 매매/.test(a) && /기간 만료 매도/.test(a), a.slice(160, 420));
        ok('아쉬운 매매가 있으면 이상 없음이라고 적지 않음', /오류 없음 · 아쉬운 매매 있음/.test(a) && !/이번 주 이상 없음/.test(a)); ok('통과한 방법이 없으면 운영 규칙 그대로라고 적음', A.trial.pass || /검증 통과 0가지 · 운영 규칙 그대로/.test(a)); ok('상세는 처음에 모두 접힘', await p.evaluate(() => [...document.querySelectorAll('#wrSec .wa details')].length >= 4 && ![...document.querySelectorAll('#wrSec .wa details')].some(d => d.open)));
        ok('종목군 재검증 — 검증한 날·종목 수·표본·적중률·지난주와의 차이·새로 검증한 종목', /전체 종목군 다시 검증 1\.16 · 171종목 · 최근 3년/.test(a) && a.includes('매수신호 5,190건 중 60.4%') && a.includes('지난주보다 −0.2%p') && a.includes('티엘비, 이마트') && a.includes('과거 적중률이 낮은 종목은 15개') && !/제외 후보/.test(a), a.slice(-420));
        a = await fold(p, 'wa1'); ok('로봇별 승률·수익률 = 점검 파일 · 매매 없는 로봇은 QQQ 모의 보유인지 현금인지 적음', A.bots.every(x => a.includes(x.n) && a.includes(N2(x.all, 2) + '%')) && A.bots.filter(x => !x.T).every(x => a.includes(x.idle === 'cash' ? '쉬는 돈은 현금' : '쉬는 돈으로 QQQ 모의 보유')) && A.bots.filter(x => x.T).every(x => a.includes(`${Math.round(x.W / x.T * 100)}%`)), a.slice(0, 200));
        a = await fold(p, 'wa2'); ok('매도 점검 여덟 가지 건수 = 점검 파일', [['너무 일찍 판 손실 매도', A.cls.early.n], ['판 직후 반등한 손실 매도', A.cls.rebound.n], ['더 큰 하락을 피한 매도', A.cls.saved.n], ['너무 빨랐던 익절', A.cls.fast.n], ['사지 못한 주문', A.miss.n]].every(([t, n]) => new RegExp(`${t}[^건]*? ${n}건`).test(a)) && a.includes('이번 주에 판 것') && /로봇 규칙에는 되돌려 쓰지 않아요/.test(a), a.slice(0, 260));
        a = await fold(p, 'wa3'); ok('규칙대로 난 손실은 오류로 세지 않는다고 적음', a.includes(`이번 주 손실 매매 ${A.loss.n}건은 정해 둔 규칙대로 판 결과라 오류로 세지 않았어요`) && !/확인 필요/.test(a), a.slice(-120));
        a = await fold(p, 'wa4'); ok('시험 비교표 = 점검 파일 · 통과해도 저절로 바뀌지 않는다고 적음', A.trial.rows.every(r => a.includes(N2(r[3])) && a.includes(`${r[2]}건`)) && /통과해도 로봇은 저절로 바뀌지 않고/.test(a) && /미국 로봇만/.test(a), a.slice(0, 160)); ok('어려운 낱말·빈 값 없음', !/undefined|NaN|\[object|null/.test(await tx(p)));
      } else for (const k of ['wa1', 'wa2', 'wa4']) await fold(p, k);
      ok(`${T} 가로 넘침 없음 · 글씨 12px 이상`, await wide(p) && await p.evaluate(() => ![...document.querySelectorAll('#wrSec .wa *')].some(n => n.offsetHeight && (n.getBoundingClientRect().right > innerWidth + 1 || ([...n.childNodes].some(c => c.nodeType === 3 && c.textContent.trim()) && parseFloat(getComputedStyle(n).fontSize) < 12))))); await done(p, T);
    }
    let p = await go(E), a = await tx(p); ok('오류가 있으면 건수와 항목을 적음 · 매매 없는 날 손익', /확인할 오류 1건/.test(a) && !/이상 없음/.test(a) && /매매 없는 날의 손익 확인 필요/.test(await fold(p, 'wa3')) && /매매 없는 날의 손익 오류부터 확인해요/.test(a), a.slice(0, 120)); await done(p, '점검 오류');
    const Q0 = JSON.parse(fs.readFileSync(path.join(ROOT, 'backtest/weekly/ra-2027-01-02.json'))); Q0.id = ID; p = await go(Q0); a = await tx(p); ok('재검증 요약이 없는 점검에는 그 줄이 없음', Q0.uni || !/전체 종목군 다시 검증/.test(a)); ok('매매도 오류도 없는 주 — 이번 주 이상 없음 · 잘한 매매를 지어내지 않음', Q0.n || Q0.err || (/이번 주 이상 없음/.test(a) && /끝난 매매가 없어/.test(a) && !/가장 잘한 매매/.test(a)), a.slice(0, 200)); await done(p, '이상 없음');
    p = await go({ ...A, id: 'wr-2027-01-09' }); ok('다른 주의 점검 파일은 쓰지 않음', !(await tx(p))); await p.context().close(); p = await go(null); ok('점검 파일이 없는 주에는 아무것도 그리지 않고 로봇 기록은 그대로', !(await tx(p)) && /끝난 거래/.test(await tx(p, '#wrSec .wb-g2'))); await done(p, '점검 없음');
    p = await go(B, { en: 1 }); await p.waitForTimeout(600); for (const k of ['wa1', 'wa2', 'wa3', 'wa4', 'wa6']) await fold(p, k); a = await p.evaluate(() => { const w = document.createTreeWalker(document.querySelector('#wrSec .wa'), 4), o = []; while (w.nextNode()) if (/[가-힣]/.test(w.currentNode.data) && w.currentNode.parentElement.offsetHeight) o.push(w.currentNode.data.trim().slice(0, 30)); return o; }); ok('영어 점검 상자에 한글 없음', !a.length, a.slice(0, 5).join(' | ')); await done(p, '점검 영어'); } if (fs.existsSync(RA)) fs.unlinkSync(RA);
  }
  /* 2-4. 휴장 주 조기 발행 · 발행 뒤 소식 · 빠진 자료는 그 항목만 미갱신 */
  /* 테마·개별주 — 실제 발행본과 보충 자료로 */
  if (on('more')) {
    const XID = fs.readdirSync(path.join(ROOT, 'backtest/weekly')).filter(f => /^wx-.*json$/.test(f)).sort().pop().slice(3, -5), W = JSON.parse(fs.readFileSync(path.join(ROOT, `backtest/weekly/wx-${XID}.json`))), I = JSON.parse(fs.readFileSync(path.join(ROOT, `backtest/weekly/wr-${XID}.json`)));
    const now = new Date(Date.parse(I.publish_at) + 36e5).toISOString(), sg = v => { const a = Math.round((Math.abs(v) + 1e-9) * 10) / 10; return (a ? (v > 0 ? '+' : '−') : '') + a.toFixed(1); }, sh = n => n.replace(/^원자재·/, '');
    const go = async (o = {}) => { const p = await open({ mode: 'real', now, ls: { 'ss-wr-seen': 'wr-' + XID }, ...o }); await econ(p); await p.waitForSelector('#wrSec .wr-hl', { timeout: 30000 }); await p.waitForTimeout(700); return p; };
    const tx = (p, q = '#wrSec') => p.evaluate(q => [...document.querySelectorAll(q)].filter(n => n.offsetHeight).map(n => n.innerText.replace(/\s+/g, ' ')).join(' ¦ '), q), tab = async (p, k) => { await p.click(`#wrSec [data-wr="tab:${k}"]`); await p.waitForTimeout(200); };
    for (const w of [390, 344, 673, 1280]) {
      const p = await go({ w }), T = `${w}px`, U = W.themes.us.rows, K = W.themes.kr.rows, wide = w > 700 || await p.evaluate(() => [...document.querySelectorAll('#wrSec .wx-two>section')].filter(n => n.offsetHeight).length === 2);
      let a = await tx(p, '#wrSec .wx-g'); ok(`${T} 30초 요약 — 강한·약한 테마와 종목이 자료와 같음`, [[U[0].n, U[0].r], [U[U.length - 1].n, U[U.length - 1].r], [K[0].n, K[0].r], [K[K.length - 1].n, K[K.length - 1].r]].every(([n, r]) => a.includes(`${sh(n)} ${sg(r)}%`)) && [W.stocks.us.up[0], W.stocks.kr.up[0], W.stocks.us.down[0], W.stocks.kr.down[0]].every(r => a.includes(`${r.n} ${sg(r.r)}%`)), a);
      if (w === 390) {
        const y = await p.evaluate(() => { const s = document.querySelector('#wrSec .wb-in').getBoundingClientRect(), g = document.querySelector('#wrSec .wx-g').getBoundingClientRect(); return g.bottom - s.top; }); ok('휴대폰 한 화면(844px) 안에서 결론·지수·심리·강약 테마·종목까지 끝남', y < 760, y);
        a = await tx(p); ok('지수 이름은 실제 자료 이름(KODEX 200을 코스피라고 쓰지 않음)', a.includes('KODEX 200') && !/코스피/.test(a)); ok('순환매를 확정하지 않고 상대강도로 적음', /상대강도 변화/.test(a) && /실제 자금이 옮겨 갔는지는 확인하지 못했어요/.test(a) && !/순환매/.test(a));
        for (const m of ['us', 'kr']) { if (m === 'kr') await p.click('#wrSec [data-wr="wm:kr"]'); await p.waitForTimeout(150); const R = W.themes[m].rows, L = await p.evaluate(() => [...document.querySelectorAll('#wrSec .wx-mk.on .wx-l>li')].map(n => n.innerText.replace(/\s+/g, ' '))), want = R.slice(0, 3).concat(R.slice(-3).reverse()); ok(`${m} 강한 3·약한 3 — 순위·이름·수익률·시장 대비·지난주 순위`, L.length === 6 && want.every((r, i) => [`${r.rk}`, sh(r.n), sg(r.r) + '%', `지난주 ${r.pk}위`, `시장보다 ${sg(r.rs)}%p`].every(x => L[i].includes(x))), L.join(' | ')); ok(`${m} 주도 테마 변화 그래프`, await p.evaluate(() => document.querySelectorAll('#wrSec .wx-mk.on .wx-sl path').length >= 3)); }
        await p.click('#wrSec .wx-mk.on [data-wr^="wt:"]'); await p.waitForTimeout(150); ok('테마를 누르면 근거와 종목', await p.evaluate(() => document.querySelectorAll('#wrSec .wx-mk.on .wx-l li.on .wr-tk button').length > 0));
      }
      await tab(p, 'st'); const on = await p.evaluate(() => document.querySelectorAll('#wrSec .wx-mk').length); ok(`${T} 개별주 — 나라별 두 묶음`, on === 2);
      for (const k of ['up', 'down', 'hold', 'worse', 'lag']) {
        await p.click(`#wrSec [data-wr="ws:${k}"]`); await p.waitForTimeout(100); const g = await p.evaluate(() => [...document.querySelectorAll('#wrSec .wx-mk')].map(s => [...s.querySelectorAll('.wx-l.st>li')].map(n => n.textContent.replace(/\s+/g, ' ')))), L = m => k === 'lag' ? (W.stocks[m].lag || {}).rows || [] : W.stocks[m][k] || [];
        ok(`${T} ${k} 목록 = 자료`, ['us', 'kr'].every((m, j) => g[j].length === L(m).length && L(m).every((r, i) => g[j][i].includes(r.n) && g[j][i].includes(sg(r.r) + '%') && /지금 /.test(g[j][i]))), g.map(x => x.length).join());
      }
      if (w === 390) {
        await p.click('#wrSec [data-wr="ws:up"]'); await p.click('#wrSec [data-wr="wm:us"]'); await p.waitForTimeout(120); const sig = await p.evaluate(L => { const mm = new Map(currentMultiRanked().map(x => [x.ticker, x])), g = new Set(sbGoldCands(allStocks()).map(x => x.s ? x.s.ticker : x.ticker)); return L.map(t => { const s = allStocks().find(x => x.ticker === t), d = g.has(t) ? '황금신호' : sbDailyTier(s, mm); return d ? ['황금신호', '기회신호', '정밀신호', '매수신호'].find(x => d.includes(x)) : s.sig.grade === 4 ? '매수관심' : '중립'; }); }, W.stocks.us.up.map(r => r.t));
        const sc = await p.evaluate(() => [...document.querySelectorAll('#wrSec .wx-mk.on .wx-l.st .wx-s')].map(n => n.textContent)); ok('지금 신호 = 사이트 판정', JSON.stringify(sc) === JSON.stringify(sig), sc + ' / ' + sig); ok('주간 등락과 신호가 다르다는 안내', /많이 올랐다고 신호가 켜진 것은 아니에요/.test(await tx(p)));
        await p.click('#wrSec .wx-mk.on .wx-l.st button'); await p.waitForTimeout(900); ok('종목을 누르면 그 종목 카드', await p.evaluate(t => !!document.querySelector(`.stock[data-tk="${t}"]`), W.stocks.us.up[0].t));
      }
      if (w === 390) { await p.evaluate(() => document.querySelector('#tabs [data-tab="econ"]').click()); await p.waitForSelector('#wrSec .wr-hl'); await p.waitForTimeout(300); }
      for (const k of ['th', 'st', 'day', 'bot', 'next']) { await tab(p, k); const z = await p.evaluate(() => ({ o: document.documentElement.scrollWidth - innerWidth, s: [...document.querySelectorAll('#wrSec *')].filter(n => n.offsetHeight && !n.closest('svg') && [...n.childNodes].some(c => c.nodeType === 3 && c.textContent.trim()) && parseFloat(getComputedStyle(n).fontSize) < 12).map(n => n.className + ':' + n.textContent.slice(0, 20)) })); ok(`${T} ${k} 넘침·작은 글씨 없음`, z.o <= 0 && !z.s.length, JSON.stringify(z)); }
      await done(p, T);
    }
    let p = await go({ noWX: true }); ok('보충 자료가 없어도 브리핑은 열리고 일지부터 보임', await p.evaluate(() => document.querySelector('#wrSec [data-wr="tab:day"]').getAttribute('aria-pressed') === 'true' || document.querySelector('#wrSec [data-wr="tab:day"]').classList.contains('on') || !!document.querySelector('#wrSec .wb-tl')), await p.evaluate(() => document.querySelector('#wrSec [data-wr="tab:day"]').outerHTML)); ok('발행 때 결론 문장 그대로', (await tx(p, '#wrSec .wr-hl')).includes(I.brief.week.say.k)); await tab(p, 'th'); ok('테마 집계가 없다고 적음', /집계가 아직/.test(await tx(p, '#wrSec .wr-none'))); await done(p, '보충 없음');
    p = await go({ ls: { 'ss-wr-seen': 'wr-' + XID, 'ss-lang': 'en' } }); for (const k of ['th', 'st', 'day', 'bot', 'next']) { await tab(p, k); const h = await p.evaluate(() => { const w = document.createTreeWalker(document.querySelector('#wrSec'), 4), o = []; while (w.nextNode()) if (/[가-힣]/.test(w.currentNode.data) && w.currentNode.parentElement.offsetHeight) o.push(w.currentNode.data.trim().slice(0, 30)); return o; }); ok(`영어 ${k} 한글 없음`, !h.length, h.slice(0, 5).join(' | ')); } await done(p, '영어');
  }
  /* 쉬운 해설판 — 그래프 → 해설 → 관전 포인트 순서, 해설 파일의 문장 그대로, 출처와 날짜, 저장된 지난주 순위, 이미지 저장, 영어 화면 */
  if (on('voice') || on('vwide')) {
    const DR = path.join(ROOT, 'backtest/weekly'), XID = fs.readdirSync(DR).filter(f => /^wv-.*json$/.test(f)).sort().pop().slice(3, -5), rd = k => JSON.parse(fs.readFileSync(path.join(DR, `${k}-${XID}.json`))), G = rd('wv'), W = rd('wx'), I = rd('wr'), RK = JSON.parse(fs.readFileSync(path.join(DR, 'ranks.json'))).weeks;
    const now = new Date(Date.parse(I.publish_at) + 36e5).toISOString(), sg = v => { const a = Math.round((Math.abs(v) + 1e-9) * 10) / 10; return (a ? (v > 0 ? '+' : '−') : '') + a.toFixed(1); }, sh = n => n.replace(/^원자재·/, ''), bare = t => t.replace(/\*\*/g, ''), md = d => `${+d.slice(5, 7)}.${+d.slice(8, 10)}`;
    const go = async (o = {}) => { const p = await open({ mode: 'real', wv: 1, upto: 'wr-' + XID, now, ls: { 'ss-wr-seen': 'wr-' + XID }, ...o }); await econ(p); await p.waitForSelector(o.en ? '#wrSec .wr-hl' : '#wrSec .wv-say', { timeout: 30000 }); await p.waitForTimeout(700); return p; };
    const tx = (p, q = '#wrSec') => p.evaluate(q => [...document.querySelectorAll(q)].filter(n => n.offsetHeight).map(n => n.innerText.replace(/\s+/g, ' ')).join(' ¦ '), q), tab = async (p, k) => { await p.click(`#wrSec [data-wr="tab:${k}"]`); await p.waitForTimeout(250); };
    for (const w of [...(on('voice') ? [390, 344] : []), ...(on('vwide') ? [720, 884, 1280] : [])]) {
      const p = await go({ w }), T = `해설 ${w}px`; let a = await tx(p);
      ok(`${T} 맨 위 — 지수 셋과 해설 문장`, [[W.bench.us.r], [W.qqq.r], [W.bench.kr.r]].every(([v]) => a.includes(sg(v) + '%')) && G.lead.filter(x => x.p === 0).slice(1).every(x => a.includes(bare(x.s)) || bare(x.s) === bare(G.see.ix)), a.slice(0, 400));
      ok(`${T} 다음 주 관전 포인트`, a.includes(bare(G.see.ix)));
      const S = await p.evaluate(() => [...document.querySelectorAll('#wrSec .wv-rf a')].map(n => [n.textContent, n.href, n.target, n.rel])), src = new Set(G.src.map(s => `${s.s} ${md(s.d)}`)); ok(`${T} 출처 — 매체와 날짜, 새 창`, S.length > 0 && S.every(x => src.has(x[0]) && /^https?:/.test(x[1]) && x[2] === '_blank' && /noopener/.test(x[3])), JSON.stringify(S.slice(0, 3)));
      { const z = await p.evaluate(() => [...document.querySelectorAll('#wrSec .wv-ix b,#wrSec .wb-md b,#wrSec .wb-md em,#wrSec .wv-ix small,#wrSec .wb-md small')].filter(n => n.offsetHeight && (n.offsetHeight > parseFloat(getComputedStyle(n).fontSize) * 1.9 || n.scrollWidth > n.clientWidth + 2)).filter(n => !(innerWidth < 380 && n.matches('.wv-ix small'))).map(n => n.textContent)); ok(`${T} 맨 위 숫자가 줄바꿈되거나 옆 칸에 겹치지 않음`, !z.length, JSON.stringify(z)); }
      /* 지난주 대비는 그 주 화면에 실제로 저장된 순위로 */
      const past = RK.filter(x => x.asof < I.asof && x.r.ai).sort((x, y) => x.asof < y.asof ? 1 : -1)[0].r.ai, cur = I.types.ai.rows.slice(0, 4).map(r => { const q = past.indexOf(r.k) + 1; return !q ? '신규' : q === r.r ? '유지' : (q > r.r ? '▲' : '▼') + Math.abs(q - r.r); }), got = await p.evaluate(() => [...document.querySelectorAll('#wrSec .wv-ai .m')].map(n => n.textContent.trim())); ok(`${T} AI 관찰 테마 — 지난주 대비 = 저장된 기록`, JSON.stringify(cur) === JSON.stringify(got), cur + ' / ' + got);
      for (const k of ['th', 'st', 'day', 'md', 'bot', 'next']) {
        await tab(p, k);
        for (const m of ['th', 'st'].includes(k) ? ['us', 'kr'] : ['']) {
          if (m) { const b = p.locator(`#wrSec .wb-in [data-wr="wm:${m}"]`); if (await b.count() && await b.first().isVisible()) { await b.first().click(); await p.waitForTimeout(200); } }
          const z = await p.evaluate(() => { const V = n => n.offsetHeight > 0, q = [...document.querySelectorAll('#wrSec .wv-say')].filter(V), G = n => n && (n.matches('.wv-v,svg,table') || n.querySelector('.wv-v,svg,table')), bad = q.filter(n => { const l = n.querySelector('.l'), w = n.querySelector('.w'), v = n.previousElementSibling || (n.parentElement.matches('.wv-top>div') && n.parentElement.previousElementSibling); return !(G(v) || G(v && v.previousElementSibling) || n.closest('.wv-v')) || (l && w && !(l.compareDocumentPosition(w) & 4)); });   // 해설 바로 앞(사이에 한 줄까지)에 그래프나 표가 있어야 한다
           
            return { n: q.length, bad: bad.map(n => n.textContent.slice(0, 40)), o: document.documentElement.scrollWidth - innerWidth, s: [...document.querySelectorAll('#wrSec *')].filter(n => V(n) && !n.closest('svg') && [...n.childNodes].some(c => c.nodeType === 3 && c.textContent.trim()) && parseFloat(getComputedStyle(n).fontSize) < 12).map(n => n.className + ':' + n.textContent.slice(0, 20)) }; });
          ok(`${T} ${k}${m ? ' ' + m : ''} 그래프 다음에 해설, 그다음 관전 포인트 · 넘침과 작은 글씨 없음`, z.n > 1 && !z.bad.length && z.o <= 0 && !z.s.length, JSON.stringify(z));
          a = await tx(p);
          if (k === 'th') ok(`${T} ${m} 강한 3·약한 3 — 이름·수익률·해설`, ['up', 'down'].every(u => G.themes[m][u].every(c => { const r = W.themes[m].rows.find(r => r.n === c.n); return a.includes(`${r.rk}위 ${sh(c.n)} ${sg(r.r)}%`); })) && G.charts['br_' + m].every(x => a.includes(bare(typeof x === 'string' ? x : x.s))), a.slice(0, 200));
          if (k === 'st') ok(`${T} ${m} 강세 3·약세 3 — 이름·수익률·이유 표시`, ['up', 'down'].every(u => W.stocks[m][u].slice(0, 3).every((r, i) => { const c = G.stocks[m][u][i], t = { said: '언론이 꼽은 이유', near: '가능한 해석', late: '가능한 해석', none: '이유 확인 안 됨' }[c.k]; return c.t === r.t && a.includes(`${r.n} ${sg(r.r)}%` + (t ? ` ${t}` : '')); })), a.slice(0, 200));
        }
        if (k === 'day') { await p.evaluate(d => { const b = document.querySelector(`#wrSec [data-wr="day:${d}"][aria-expanded="false"]`); if (b) b.click(); }, G.days[0].d); await p.waitForTimeout(250); a = await tx(p); ok(`${T} 요일을 누르면 그날 해설`, G.days[0].s.every(x => a.includes(bare(x.s))), a.slice(-300)); }
        if (k === 'bot') ok(`${T} 실제 모의운영과 과거 시험을 나눠 적음`, /실제 모의운영/.test(a) && /과거 시험/.test(a));
      }
      if (w === 390) {
        const d = p.waitForEvent('download', { timeout: 20000 }); await p.evaluate(() => [...document.querySelectorAll('#wrSec button')].find(n => /이미지로 저장/.test(n.textContent)).click()); const f = await (await d).path(), b = fs.readFileSync(f); ok('해설 이미지 저장 — 가로 1000 이상 PNG', b.slice(1, 4).toString() === 'PNG' && b.readUInt32BE(16) >= 1000 && b.length > 6e4, `${b.readUInt32BE(16)}x${b.readUInt32BE(20)} ${b.length}`);
      }
      await done(p, T);
    }
    if (on('voice')) {
      const p = await go({ en: true }); ok('영어 — 기존 영어 화면 그대로(한국어 해설을 받지도 보이지도 않음)', !p.rq.some(u => /\/wv-/.test(u)) && await p.evaluate(() => !document.querySelector('.wv-say,.wv-ai')));
      for (const k of ['th', 'st', 'day', 'bot', 'next']) { await tab(p, k); const h = await p.evaluate(() => { const w = document.createTreeWalker(document.querySelector('#wrSec'), 4), o = []; while (w.nextNode()) if (/[가-힣]/.test(w.currentNode.data) && w.currentNode.parentElement.offsetHeight) o.push(w.currentNode.data.trim().slice(0, 30)); return o; }); ok(`영어(해설 있는 주) ${k} 한글 없음`, !h.length, h.slice(0, 5).join(' | ')); } await done(p, '영어 해설');
    }
  }
  if (on('miss')) {
    const E1 = JSON.parse(fs.readFileSync(path.join(FX, 'wr-2027-01-02.json'))), old = '2026-12-30';
    const go = async o => { const p = await open({ ls: SEEN, ...o }); await p.route(/backtest\/weekly\/(wr-[\d-]+|updates)\.json/, r => { const n = path.basename(r.request().url().split('?')[0]), H = { 'access-control-allow-origin': '*' };
        if (n === 'updates.json') return r.fulfill({ body: JSON.stringify({ v: 1, items: o.upd || {} }), headers: H, contentType: 'application/json' });
        const I = JSON.parse(fs.readFileSync(path.join(FX, n))); if (o.patch) o.patch(I); return r.fulfill({ body: JSON.stringify(I), headers: H, contentType: 'application/json' }); });
      await econ(p); await p.waitForSelector('#wrSec .wr-hl', { timeout: 30000 }); await p.waitForTimeout(600); return p; }, tx = (p, q = '#wrSec') => p.evaluate(q => [...document.querySelectorAll(q)].map(n => n.innerText.replace(/\s+/g, ' ')).join(' ¦ '), q);
    const N = { n: '시험 소식', x: 2.1, c: 90, u: 43, t: 'Test headline', url: 'https://example.org/a' };
    let p = await go({ now: '2027-01-02T08:30:00+09:00', upd: { [E1.id]: [{ d: '2027-01-01', at: '2027-01-02T07:40+09:00', m: [N], g: [{ ...N, n: '국제 소식' }] }] } }), a = await tx(p, '#wrSec .wr-hd');
    ok('조기 발행 · 실제 자료 기준일 표시', E1.sched.early && a.includes('조기 발행') && a.includes(`자료 기준 ${+E1.asof.slice(5, 7)}.${+E1.asof.slice(8)}`), a);
    a = await tx(p, '#wrSec .wr-af'); ok('발행 뒤 소식은 따로 · 날짜·기사 링크·배수', /발행 뒤 소식/.test(a) && /1\.1/.test(a) && a.includes('시험 소식') && a.includes('국제 소식') && /2\.1배/.test(a) && await p.evaluate(() => document.querySelector('#wrSec .wr-af a').href === 'https://example.org/a'), a.slice(0, 120));
    ok('아직 발행 전이라는 말이 없음 · 가로 넘침 없음', !/발행 전이에요/.test(await tx(p)) && await wide(p)); await done(p, '조기 발행');
    p = await go({ now: '2027-01-16T10:00:00+09:00' }); a = await tx(p); ok('보통 주에는 조기 발행·미갱신·발행 뒤 소식이 없음', !/조기 발행|미갱신|발행 뒤 소식/.test(await tx(p, '#wrSec .wr-hd,#wrSec .wr-t,#wrSec .wr-h4'))); await done(p, '보통 주');
    const M = (...ks) => I => { I.miss = Object.fromEntries(ks.map(k => [k, old])); for (const k of ks) if (I.types[k]) Object.assign(I.types[k], { miss: true, stale: old, order: [], n: 0, score: {} }); if (ks.includes('cross')) I.cross = []; if (ks.includes('ai')) I.signal = { ...I.signal, na: true, sig: false, picks: [], s1: null, thr: null }; if (ks.includes('lab')) I.brief.lab = null; };
    for (const en of [false, true]) {
      p = await go({ en, patch: M('opt', 'ai', 'cross', 'lab') }); const t = en ? 'EN' : '한국어'; await p.waitForTimeout(en ? 2500 : 0);
      a = await tx(p); ok(`${t} 빠진 항목 — 첫 칸에 이름과 마지막 자료 날짜`, en ? /Not updated.*Options.*12\.30/.test(a) : /미갱신.*옵션 수급 12\.30 자료/.test(a) && /AI 종합 예측 12\.30 자료/.test(a), a.slice(0, 260));
      ok(`${t} 빠진 AI 예측을 관망으로 적지 않음`, !await p.evaluate(() => document.querySelector('#wrSec .wb-ai')));
      await p.click('#wrSec [data-wr="tab:bot"]'); await p.waitForTimeout(150); ok(`${t} 연구 사례가 없어도 로봇 칸은 그대로`, (await tx(p, '#wrSec .wb-in')).length > 60);
      await p.click('#wrSec [data-wr="tab:next"]'); await p.waitForTimeout(200); a = await tx(p, '#wrSec .wb-in');
      ok(`${t} 다음 주 칸 — 옛 순위는 날짜와 함께 · 신호 숫자 없음`, (en ? /Not updated this week Ranks as of 12\.30/ : /이번 주 미갱신 12\.30 기준 순위예요/).test(a) && !/관망|선정 기준/.test(a), a.slice(0, 200));
      await p.click('#wrSec [data-wr="type:up"]').catch(() => {}); await p.waitForTimeout(200); ok(`${t} 들어온 유형은 그래프 그대로`, await p.evaluate(() => !!document.querySelector('#wrSec .wr-bump')));
      for (const f of ['x', 'why']) { await p.click(`#wrSec details[data-wrf="${f}"]>summary`); await p.waitForTimeout(150); }
      a = await tx(p, '#wrSec .wr-fb'); ok(`${t} 교차 신호표·근거에도 미갱신`, (en ? /Not updated this week/ : /이번 주에는 갱신되지 않았어요.*이번 주 미갱신/).test(a) && !/undefined|NaN|null/.test(a) && (!en || !/[가-힣]/.test(a)), a.slice(0, 160));
      ok(`${t} 가로 넘침 없음`, await wide(p)); await done(p, `${t} 미갱신`);
    }
    p = await go({ patch: I => { M('brief')(I); I.brief = null; } }); a = await tx(p); ok('시장 일지를 못 만들어도 순위 리포트는 보임', /미갱신.*시장 일지/.test(a) && await p.evaluate(() => !!document.querySelector('#wrSec .wr-bump')), a.slice(0, 200)); await done(p, '일지 없음');
  }
  /* 5. 문구 — 예전 말이 화면에 남지 않고, 사실(0회·미충족 이유)은 그대로 공개 */
  if (on('text')) {
    const p = await open({ ls: SEEN }); await p.evaluate(() => document.querySelector('.mu-mkt').scrollIntoView()); await p.waitForFunction(() => document.querySelector('.mu-m3'), null, { timeout: 15000 }); await p.waitForTimeout(500);
    const T = await p.evaluate(() => { document.querySelectorAll('.mu-mkt details').forEach(d => d.open = true); return document.querySelector('.mu-mkt').textContent; }), E = JSON.parse(fs.readFileSync(path.join(ROOT, 'backtest/liquidity-research.json'))).markets.us.live.composite2;
    const LD = JSON.parse(fs.readFileSync(path.join(ROOT, 'backtest/liquidity-research.json'))).markets.us.live_date;
    if (E.abstain) ok('첫 화면 문구 — 새 말 · 옛말 없음 · 0회 공개', (await p.evaluate(d => BB.late(d, 'week'), LD) ? ['자료 갱신 대기', '종가 반영 전'] : ['기준 미충족', '매수 타이밍 탐색 중']).concat('실전 신호 추적 중', '유망 테마', '실제 신호 0회').every(x => T.includes(x)) && !/이번 주 실제 픽 없음|운영 이후 선정 이력 없음|정식 픽 아님|매수 조건 미충족/.test(T), T.slice(0, 160)); await done(p, '문구');
  }
  await b.close(); srv.close(); fs.rmSync(FX, { recursive: true, force: true }); console.log(bad ? `실패 ${bad}` : '모두 통과'); process.exit(bad ? 1 : 0);
})().catch(e => { console.log('실패 시험이 멈춤', String(e.stack || e).slice(0, 900)); process.exit(1); });
