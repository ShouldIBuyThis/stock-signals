#!/usr/bin/env node
/* 진단용(화면·자료 변경 없음): 실적 캘린더 '모두 보기'를 여러 번 새로 열어 눌러 보고, 안 먹은 때의 화면 다시 그리기·누름 기록을 찍는다.
   ROOT=폴더 BROWSER=webkit N=회차 PAR=동시 개수 */
const http = require('http'), fs = require('fs'), path = require('path'), PW = require('playwright');
const ROOT = path.resolve(process.env.ROOT || path.resolve(__dirname, '..')), TY = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.json': 'application/json', '.css': 'text/css', '.svg': 'image/svg+xml' };
const srv = http.createServer((q, r) => { const f = path.join(ROOT, decodeURIComponent(q.url.split('?')[0]).replace(/\/$/, '/index.html')); if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { r.writeHead(404); return r.end(); } r.writeHead(200, { 'content-type': TY[path.extname(f)] || 'application/octet-stream' }); fs.createReadStream(f).pipe(r); });
let n = 0, bad = 0; const ok = (t, c, d = '') => { n++; if (!c) { bad++; console.log('실패', t, String(d).slice(0, 400)); } };
const SIG = JSON.parse(fs.readFileSync(path.join(ROOT, 'signals.json'))), KR = SIG.stocks.filter(s => /\.K[SQ]$/.test(s.ticker)).map(s => s.ticker);
/* 2026-12-30부터 실제 자료에도 국장 예정일이 들어온다 — 시험은 시험용 날짜만 보도록 국장 일정과 집계를 먼저 비운다(자료 파일은 그대로) */
SIG.stocks.filter(s => /\.K[SQ]$/.test(s.ticker) && s.earnings).forEach(s => { s.earnings = null; s.earnings_hold = false; }); if (SIG.calendar_status) delete SIG.calendar_status.kr; const NONE = JSON.stringify(SIG);
/* 자료 모양은 main.py fetch_kr_earnings()가 만드는 것과 같다 */
const fake = (hold) => { const d = JSON.parse(JSON.stringify(SIG)), D = [['207940.KS', '2027-01-20'], ['009150.KS', '2027-01-21'], ['005930.KS', '2027-01-27'], ['005935.KS', '2027-01-27'], ['000660.KS', '2027-01-27'], ['064350.KS', '2027-01-28', false], ['006400.KS', '2027-02-02'], ['105560.KS', '2027-02-04'], ['034730.KS', '2027-03-16']]; let m = 0;
  D.forEach(([t, dt, e = true]) => { const s = d.stocks.find(x => x.ticker === t); if (!s) return; m++; s.earnings = { date: dt, timing: 'UNKNOWN', timing_raw: '', market: 'KR', estimated: e, source: 'Yahoo calendarEvents', hold_dates: ['2027-01-26', '2027-01-27', '2027-01-28'], event_session: dt, release_session: '2027-01-29', release_open_kst: '2027-01-29 09:00 KST' };
    if (hold && dt === '2027-01-27') Object.assign(s, { earnings_hold: true, earnings_hold_reason: '국장 실적 예상일 2027-01-27 전후 — 발표 시간 미확인, 신규 진입 보류', earnings_hold_date: '2027-01-26', earnings_release_date: '2027-01-29', earnings_release_open_kst: '2027-01-29 09:00 KST' }); });
  d.calendar_status = Object.assign({}, d.calendar_status, { kr: { eligible: 55, matched: m, confirmed: 1, estimated: m - 1, missing: 55 - m, failed: 0 } }); return JSON.stringify(d); };
(async () => {
  await new Promise(r => srv.listen(0, '127.0.0.1', r)); const base = `http://127.0.0.1:${srv.address().port}/`, B = await PW[process.env.BROWSER || 'chromium'].launch(), hold = fake(true), N = +(process.env.N || 4), PAR = +(process.env.PAR || 8);
  let miss = 0, tot = 0, late = 0; const T = [];
  const one = async i => { const c = await B.newContext({ viewport: { width: 1280, height: 860 } }), p = await c.newPage();
    await p.route('**/*', r => { const u = r.request().url(); if (!u.startsWith(base)) return r.abort(); if (/\/signals\.json/.test(u)) return r.fulfill({ contentType: 'application/json', body: hold }); return r.continue(); });
    await p.clock.setFixedTime(new Date('2027-01-26T23:00:00Z')); await p.goto(base + 'index.html'); await p.waitForFunction(() => typeof state !== 'undefined' && state.data && TICKER_BT, null, { timeout: 60000 });
    await p.evaluate(() => { document.documentElement.setAttribute('data-theme', 'dark'); const L = window.__L = [], t0 = performance.now(), T = () => Math.round(performance.now() - t0), d = e => e && e.closest ? ((e.closest('[data-cxcal]') || {}).dataset || {}).cxcal || (e.className && String(e.className).slice(0, 30)) || e.tagName : '?';
      ['pointerdown', 'mousedown', 'mouseup', 'click'].forEach(k => document.addEventListener(k, e => L.push([T(), k, d(e.target), Math.round(e.clientX), Math.round(e.clientY)]), true));
      new MutationObserver(m => { if (m.some(x => [...x.addedNodes].some(n => n.querySelector && (n.matches('.cx-cal') || n.querySelector('.cx-cal'))))) L.push([T(), '캘린더 새로 그림']); }).observe(document.body, { childList: true, subtree: true });
      let y = null; const tick = () => { const b = document.querySelector('[data-cxcal=kr]'); if (b) { const q = Math.round(b.getBoundingClientRect().top); if (q !== y) { L.push([T(), '단추 위치', y, q]); y = q; } } requestAnimationFrame(tick); }; tick(); });
    await p.evaluate(() => { state.tab = 'all'; state.market = 'all'; state.sort = 'hold'; render(); }); await p.waitForTimeout(300);
    await p.click('[data-cxcal=kr]'); await p.waitForTimeout(150); const a = await p.evaluate(() => CX_CAL.kr); await p.waitForTimeout(1500); const b = await p.evaluate(() => CX_CAL.kr), L = await p.evaluate(() => window.__L); tot++; if (!a) { miss++; if (b) late++; if (miss <= 4) console.log('안 먹음', i, '1.5초 뒤', b, JSON.stringify(L).slice(0, 1500)); } else if (T.length < 1) T.push(JSON.stringify(L).slice(0, 900)); await c.close(); };
  for (let k = 0; k < N; k++) await Promise.all([...Array(PAR)].map((_, j) => one(k * PAR + j)));
  console.log(`${process.env.LABEL || ''} ${process.env.BROWSER || 'chromium'}: ${tot}번 중 안 먹음 ${miss} (늦게 먹음 ${late})`); console.log('정상 예', T[0]); await B.close(); srv.close(); process.exit(0);
})().catch(e => { console.error(e); process.exit(1); });
