/* 시장 이벤트 팝업 · 실적 탭 달력 브라우저 시험 — 시계와 일정은 시험용으로 고정한다(실제 자료를 바꾸지 않음).
   사용: node tools/test-event-ui.js [찍을 폴더]      서버는 이 파일이 직접 연다.
   확인: 이벤트 없음 ≠ 수집 실패 · 한국시간(서머타임 포함) · 시간 자료 없음 표시 · 휴장·주말을 '다음 거래일'로 부르지 않음 ·
         날짜를 누르면 목록 교체 · 팝업과 달력이 같은 자료 · 추가 요청 0 · 지수 보류/종목 주의 규칙 불변 · 영어 · 오류 0 */
const PW = require('playwright')[process.env.BROWSER || 'chromium'], http = require('http'), fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '..'), OUT = process.argv[2], T = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.css': 'text/css', '.webp': 'image/webp', '.png': 'image/png' };
const srv = http.createServer((q, r) => { const f = path.join(ROOT, decodeURIComponent(q.url.split('?')[0])); if (!f.startsWith(ROOT)) return r.end();
  fs.readFile(f, (e, b) => { r.writeHead(e ? 404 : 200, { 'content-type': T[path.extname(f)] || 'application/octet-stream' }); r.end(e ? '' : b); }); });
const E = (type, name, date, at) => Object.assign({ type, name, date }, at ? { at } : {});
const WIN = [E('네마녀의 날', '선물·옵션 동시 만기 (Quadruple Witching)', '2026-12-18'), E('PCE', 'Core PCE Price Index MM *', '2026-12-23', '2026-12-23T13:30Z'), E('PCE', 'PCE Price Index MM*', '2026-12-23', '2026-12-23T13:30Z'),
  E('FOMC', 'FOMC Minutes', '2026-12-30', '2026-12-30T19:00Z'), E('고용', 'Initial Jobless Claims', '2026-12-31'), E('고용', 'Non-Farm Payrolls', '2027-01-08', '2027-01-08T13:30Z'), E('CPI', 'CPI MM, SA', '2027-01-13', '2027-01-13T13:30Z')];
const SUM = [E('CPI', 'CPI MM, SA', '2027-07-14', '2027-07-14T12:30Z')];
(async () => {
  await new Promise(r => srv.listen(0, r)); const PORT = srv.address().port, B = await PW.launch(); let fail = 0, n = 0;
  const ok = (c, m, x) => { n++; console.log((c ? '✅ ' : '❌ ') + m + (c || x === undefined ? '' : ' → ' + String(x).slice(0, 220))); if (!c) fail++; };
  async function open({ now = '2026-12-30T22:30:00Z', ev = WIN, good = true, lang = 'ko', w = 390, h = 844, gen: g = '2026-12-31 07:20' } = {}) {
    const c = await B.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: OUT ? 2 : 1 }); const p = await c.newPage(), errs = [], reqs = [];
    p.on('pageerror', e => errs.push(e.message)); await p.clock.setFixedTime(new Date(now));
    await p.route('**/*', r => { const u = new URL(r.request().url()); reqs.push(u.pathname); return u.hostname === 'localhost' ? r.continue() : r.abort(); });
    await p.addInitScript(l => { if (l === 'en') localStorage.setItem('ss-lang', 'en'); }, lang);
    await p.goto(`http://localhost:${PORT}/index.html${lang === 'en' ? '?lang=en' : ''}`); await p.waitForFunction(() => typeof state !== 'undefined' && state.data && document.querySelector('.section'), null, { timeout: 40000 });
    await p.waitForTimeout(900);
    await p.evaluate(([ev, good, g]) => { state.data.market_events = ev; state.data.generated_at = g; state.data.calendar_status = Object.assign({}, state.data.calendar_status, { economic_events_ok: good, economic_events_error: good ? '' : 'timeout' }); }, [ev, good, g]);
    const pop = async d => { await p.evaluate(d => openMarketEventModal(d), d); await p.waitForTimeout(250); return p.evaluate(() => document.querySelector('.ev-pop').innerText); };
    const shot = async (sel, name) => { if (OUT) { fs.mkdirSync(OUT, { recursive: true }); await (await p.$(sel)).screenshot({ path: path.join(OUT, name + '.png') }); } };
    return { p, errs, reqs, pop, shot, done: async tag => { ok(!errs.length, tag + ' 페이지 오류 0', errs.join(' | ')); await c.close(); } };
  }
  const A = async () => { const { p, pop, shot, reqs, done } = await open();
    let t = await pop('2026-12-29'); ok(/주요 이벤트 없음/.test(t) && !/확인하지 못했어요|받지 못했/.test(t), '이벤트 없는 날 = 없음', t); await shot('.ev-pop', 'none');
    t = await pop('2026-12-23'); ok(/CPI·PCE 있는 날/.test(t) && /22:30/.test(t) && /한국시간/.test(t) && /08:30 발표/.test(t), '이벤트 날: 이름·유형·한국시간 22:30(겨울)', t);
    ok(/나스닥 지수\(QQQ\)[\s\S]*보류/.test(t) && /개별 종목[\s\S]*그대로/.test(t), '지수 보류와 종목 주의를 나눠 설명', t); await shot('.ev-pop', 'has');
    t = await pop('2026-12-30'); ok(/FOMC·금리 있는 날/.test(t) && /04:00/.test(t) && /한국 12\/31/.test(t), '새벽 발표는 한국 날짜도 표시(04:00 · 한국 12/31)', t);
    await p.click('.ev-pop [data-ev-d="2026-12-31"]'); t = await p.evaluate(() => document.querySelector('.ev-pop').innerText); ok(/신규 실업수당 청구/.test(t) && /미확인/.test(t) && /발표 시간 자료 없음/.test(t) && /다음 거래일/.test(t), '날짜를 누르면 그날 목록 · 시간 모르면 미확인', t); await shot('.ev-pop', 'pick');
    await p.click('.ev-pop [data-ev-d="2027-01-01"]'); t = await p.evaluate(() => document.querySelector('.ev-pop .ev-day').innerText); ok(/미국 휴장/.test(t) && !/거래일/.test(t), '1/1은 휴장이라고만 표시', t);
    await p.click('.ev-pop [data-ev-d="2027-01-02"]'); t = await p.evaluate(() => document.querySelector('.ev-pop .ev-day').innerText); ok(/주말/.test(t) && !/거래일/.test(t), '토요일을 거래일로 부르지 않음', t);
    await p.click('.ev-pop [data-ev-d="2027-01-04"]'); t = await p.evaluate(() => document.querySelector('.ev-pop .ev-day').innerText); ok(/2거래일 뒤/.test(t), '1/4는 휴장·주말을 뺀 2거래일 뒤', t);
    ok(await p.evaluate(() => !document.querySelector('.ev-pop .ev-more').open), '자세히 보기는 처음에 접힘');
    await p.click('.ev-pop .ev-more summary'); t = await p.evaluate(() => document.querySelector('.ev-pop .ev-more').innerText); ok(/보류/.test(t) && /셋째 금요일/.test(t) && /돌발|일정에 없던/.test(t), '수집 범위·보류 기준·감지 한계가 접힌 설명 안에 있음', t);
    const before = reqs.length; await p.evaluate(() => { closeModal(); state.tab = 'all'; state.sort = 'hold'; render(); }); await p.waitForTimeout(500);
    const q = await p.evaluate(() => { const c = [...document.querySelectorAll('.cx-cal')], m = document.querySelector('.ev-m'); return { i: c.indexOf(m), n: c.length, near: m && m.previousElementSibling && m.previousElementSibling.className, dots: [...m.querySelectorAll('[data-ev-d]')].filter(b => b.querySelector('.dts i')).map(b => b.dataset.evD), src: [...new Set(state.data.market_events.map(e => e.date))], days: [...m.querySelectorAll('[data-ev-d]')].map(b => b.dataset.evD) }; });
    ok(q.i === 1 && /cx-cal/.test(q.near || ''), '실적 캘린더 바로 아래에 시장 이벤트 달력', JSON.stringify(q)); ok(q.dots.join() === q.days.filter(d => q.src.includes(d)).join() && q.dots.length >= 4, '점이 찍힌 날 = 자료의 이벤트 날', q.dots.join());
    await p.click('.ev-m [data-ev-d="2027-01-08"]'); t = await p.evaluate(() => document.querySelector('.ev-m').innerText); ok(/비농업 고용자 수/.test(t) && /22:30/.test(t) && /6거래일 뒤/.test(t), '달력 날짜를 누르면 아래에 목록', t); await shot('.ev-m', 'tab');
    ok(reqs.slice(before).filter(x => /event|calendar/i.test(x)).length === 0, '일정을 따로 받아 오지 않음', reqs.slice(before).join());
    const r = await p.evaluate(() => { const q = qqqBenchmarkStock(), k = allStocks().find(s => !s._kr && !s._hk && s.ticker !== 'QQQ'), h = (s, d) => marketEventHold(Object.assign({}, s, { last_date: d, market_events: undefined })); return [h(q, '2026-12-23'), h(q, '2026-12-29'), h(k, '2026-12-23')]; });
    ok(r[0] === true && r[1] === false && r[2] === false, '이벤트 날 지수만 보류 · 종목은 보류 아님(규칙 그대로)', r.join()); await done('기본'); };
  const F = async () => { const { p, pop, shot, done } = await open({ ev: [WIN[0]], good: false });
    let t = await pop('2026-12-29'); ok(/확인하지 못했어요/.test(t) && !/주요 이벤트 없음|예정된 주요 이벤트가 없어요/.test(t), '수집 실패는 없음으로 보이지 않음', t); await shot('.ev-pop', 'fail');
    await p.evaluate(() => { closeModal(); state.tab = 'all'; state.sort = 'hold'; render(); }); await p.waitForTimeout(400); t = await p.evaluate(() => document.querySelector('.ev-m').innerText); ok(/받지 못했어요/.test(t), '달력도 수집 실패를 알림', t); await done('실패'); };
  const S = async () => { const { pop, done } = await open({ now: '2027-07-13T21:00:00Z', ev: SUM, gen: '2027-07-14 07:20' }); const t = await pop('2027-07-14'); ok(/21:30/.test(t) && /08:30 발표/.test(t), '서머타임에는 한국시간 21:30', t); await done('서머타임'); };
  const L = async () => { const { p, pop, shot, done } = await open({ lang: 'en', w: 344 }); const t = await pop('2026-12-23'); ok(!/[가-힣]/.test(t) && /KST/.test(t), '영어 화면에 한글 없음', (t.match(/.*[가-힣].*/g) || []).join('|')); await shot('.ev-pop', 'en');
    await p.evaluate(() => { closeModal(); state.tab = 'all'; state.sort = 'hold'; render(); }); await p.waitForTimeout(400); const u = await p.evaluate(() => [document.querySelector('.ev-m').innerText, document.documentElement.scrollWidth - innerWidth]); ok(!/[가-힣]/.test(u[0]), '영어 달력에 한글 없음', (u[0].match(/.*[가-힣].*/g) || []).join('|')); ok(u[1] <= 0, '344px 가로 넘침 0', u[1]); await done('영어'); };
  await Promise.all([A(), F(), S(), L()].map(x => x.catch(e => ok(false, '시험 중단', e.message)))); await B.close(); srv.close(); console.log(`시장 이벤트 시험 ${n - fail}/${n}`); process.exit(fail ? 1 : 0);
})();
