/* 📡 전체종목 모니터링 브라우저 시험 — 가짜 중계 서버(합성 5분봉). 사용: (저장소에서 python3 -m http.server 8765) node tools/test-intraday-scan.js
   확인: 패널을 열기만 하면 호출 0 · 버튼 1번 = 종목당 1호출 · 동시 요청 ≤ 4 · 진행률 · 실패 모음과 재시도 · 90초 캐시 · 줄을 누르면 기존 상세 화면 · 목록 복귀는 재호출 없음 · 국장 지연 표시 · 목록 = 계산 결과 */
const { chromium, devices } = require('playwright');
const OUT = process.env.SHOT_DIR || '';
function mk(t, nowBase){ const kr = /\.(KS|KQ)$/.test(t), off = kr ? 32400 : -18000; let s = 1; for (const ch of t) s = (s*131 + ch.charCodeAt(0)) % 2147483647;
  const r = () => { s = (s*16807) % 2147483647; return s/2147483647 - 0.5; };
  const nb = kr ? 72 : 78, st = nowBase.usStart, bars = []; let p = 50 + Math.abs(r())*200;
  const cut = t === 'KO' ? 44 : 50;   // KO: 마지막 체결이 35분 전인 '오래된 자료' 종목
  for (let d = 4; d >= 0; d--) for (let i = 0; i < nb; i++){ const ts = st - d*86400 + i*300; if (d === 0 && i > cut) break; const o = p; p *= 1 + r()*0.006;
    if (d === 0 && [39, 45, 49].includes(i)) p = o*0.993; if (d === 0 && [40, 46, 50].includes(i)) p = o*1.01;
    let h = Math.max(o, p)*1.002, l = Math.min(o, p)*0.998, v = Math.round(1e4*(1 + Math.abs(r())*3)); if (d === 0 && [40, 46, 50].includes(i)){ v = 9e4; h = p*1.0005; l = o*0.9995; }
    bars.push([ts, o, h, l, p, v]); }
  const last = bars[bars.length-1][0] + 300;
  if (kr) return { t, tz: 'Asia/Seoul', gmtoffset: off, reg: { start: st + 86400, end: st + 86400 + 21600 }, lastTrade: last - 86400*0, price: p, bars: bars.slice(0, bars.length - 51), _closed: true };   // 국장: 장 종료 상태
  return { t, tz: 'America/New_York', gmtoffset: off, reg: { start: st, end: st + 23400 }, lastTrade: last, price: p, fetchedAt: last + 20, bars };
}
(async () => {
  const b = await chromium.launch(); let fail = 0; const ok = (c, m) => { console.log((c ? '✅ ' : '❌ ') + m); if (!c) fail++; };
  for (const [nm, dev] of [['mobile', devices['iPhone 13']], ['desktop', { viewport: { width: 1100, height: 900 } }]]){
    const usStart = Date.UTC(2026, 10, 9, 14, 30)/1000, now = usStart + 51*300 + 90;     // 미장 장중(51번째 봉 끝 + 90초)
    const ctx = await b.newContext(dev); let calls = 0, cur = 0, maxCur = 0; const failSet = new Set(), seen = [];
    await ctx.addInitScript(([n]) => { window.__INTRADAY_API = 'https://fake.test/'; const RD = Date; const F = function(...a){ return a.length ? new RD(...a) : new RD(n*1000 + (RD.now() - F.t0)); }; F.t0 = RD.now(); F.now = () => n*1000 + (RD.now() - F.t0); F.UTC = RD.UTC; F.parse = RD.parse; F.prototype = RD.prototype; window.Date = F; }, [now]);
    await ctx.route('https://fake.test/**', async x => { const t = new URL(x.request().url()).searchParams.get('t'); calls++; cur++; maxCur = Math.max(maxCur, cur); seen.push(t);
      await new Promise(r => setTimeout(r, 25)); cur--;
      if (failSet.has(t)) return x.fulfill({ status: 502, contentType: 'application/json', body: JSON.stringify({ error: '야후 응답 502' }) });
      x.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(mk(t, { usStart })) }); });
    const pg = await ctx.newPage(); const errs = []; pg.on('pageerror', e => errs.push(e.message));
    await pg.goto('http://localhost:8765/index.html'); await pg.waitForTimeout(1600);
    const N = await pg.evaluate(() => idScanTickers('us').length), NK = await pg.evaluate(() => idScanTickers('kr').length);
    ok(/전체종목 장중 모니터링\(실험실\)/.test(await pg.textContent('#idBar')), `[${nm}] 바 제목 '📡 전체종목 장중 모니터링(실험실)'`);
    await pg.click('#idToggle'); await pg.waitForTimeout(300);
    ok(calls === 0, `[${nm}] 패널을 열기만 하면 호출 0건`);
    ok(await pg.isVisible('#idScan') && await pg.isVisible('#idInput') && !(await pg.isVisible('.id-iv')), `[${nm}] 큰 버튼 + 작은 검색창 · 봉 간격 버튼은 종목을 열기 전 숨김`);
    const tks = await pg.evaluate(() => idScanTickers('us').map(x => x.t)); failSet.add(tks[3]); failSet.add(tks[10]);
    await pg.click('#idScan');
    await pg.waitForTimeout(120); const mid = await pg.evaluate(() => ({ btn: document.getElementById('idScan').textContent, dis: document.getElementById('idScan').disabled, prog: !!document.querySelector('.id-prog') }));
    ok(mid.dis && /조회 중/.test(mid.btn) && mid.prog, `[${nm}] 진행 중: 버튼 "${mid.btn}" · 진행 막대`);
    await pg.waitForFunction(() => !ID.scan.running, null, { timeout: 60000 });
    ok(calls === N && maxCur <= 4 && new Set(seen).size === N && !seen.some(t => /\.(KS|KQ)$/.test(t)), `[${nm}] 미장 장중: 미장 ${N}종목만 = 호출 ${calls}건(국장 ${NK}종목 제외) · 동시 요청 최대 ${maxCur}`);
    const r1 = await pg.evaluate(() => { const S = ID.scan, h = document.querySelector('.id-shead'); const rows = [...document.querySelectorAll('.id-srow')].map(e => ({ t: e.dataset.idopen, kind: e.dataset.kind, ts: +e.dataset.ts, text: e.textContent.replace(/\s+/g, ' ') }));
      const hits = S.rows.filter(r => r.kind === 'hit'); return { total: +h.dataset.scanTotal, hit: +h.dataset.scanHit, failN: +h.dataset.scanFail, head: h.textContent, rows, hits: hits.map(r => ({ t: r.t, dir: r.dir, ts: r.ts })), failTxt: (document.querySelector('.id-sfail') || {}).textContent || '', kinds: S.rows.reduce((a, r) => (a[r.kind] = (a[r.kind] || 0) + 1, a), {}) }; });
    ok(r1.failN === 2 && /조회 실패 2종목/.test(r1.failTxt) && r1.failTxt.includes(tks[3]), `[${nm}] 일부 실패: ${r1.failTxt.slice(0, 60)}`);
    /* 2026-12-18 55% 표시 기준: 기본 목록 = 🔬 55% 이상 연구 신호 줄 + ⚠️ 하락 주의 줄만 · 55% 미만 ⭐·▲는 기본 목록에 없음(전문가 접힌 참고 .id-sref) */
    const r55 = await pg.evaluate(() => { const S = ID.scan, def = [...document.querySelectorAll('.id-srow')].filter(e => !e.closest('.id-sref')).map(e => ({ t: e.dataset.idopen, kind: e.dataset.kind, ts: +e.dataset.ts }));
      const hits = S.rows.filter(r => r.kind === 'hit'), rs = hits.filter(r => (r.rs || []).length), dn = hits.filter(r => (r.dn || []).length);
      const low = hits.flatMap(r => r.rs || []).filter(x => !(x.hit >= 55 && x.n >= 15)).length, upDn = hits.flatMap(r => r.dn || []).filter(e => e.items.some(c => c.dir === 'up')).length;
      return { def, rsT: rs.map(r => r.t).sort(), dnT: dn.map(r => r.t).sort(), low, upDn, refN: S.rows.filter(r => (r.ref || []).length).length }; });
    const defRs = r55.def.filter(x => x.kind === 'rsig').map(x => x.t).sort(), defDn = r55.def.filter(x => x.kind === 'down').map(x => x.t).sort();
    ok(JSON.stringify(defRs) === JSON.stringify(r55.rsT) && JSON.stringify(defDn) === JSON.stringify(r55.dnT) && !r55.def.some(x => ['up', 'ref', 'rb', 'mixed'].includes(x.kind)) && !r55.low && !r55.upDn,
      `[${nm}] 기본 목록 ${r55.def.length}줄 = 🔬 ${defRs.length}종목 + ⚠️ ${defDn.length}종목(계산과 일치) · 55% 미만 ${r55.low}건 · ⭐·▲ 줄 0 · 55% 미만 참고 종목 ${r55.refN} · 분류 ${JSON.stringify(r1.kinds)}`);
    /* 2026-12-16: ▲ 5분 재돌파만 있는 종목은 매수 후보 목록이 아니라 상태 비교표(+차트)에만 */
    if (await pg.$('[data-idstall]')) { await pg.click('[data-idstall]'); await pg.waitForTimeout(100); }
    const sT = await pg.evaluate(() => { const S = ID.scan, open = S.rows.filter(r => r.open && r.state && r.state !== 'hold'), trs = [...document.querySelectorAll('.id-stt')][0];
      const rows = trs ? [...trs.querySelectorAll('tbody tr[data-idopen]')].map(e => e.dataset.idopen) : []; const rb = S.rows.filter(r => r.kind === 'state').map(r => r.t);
      return { n: rows.length, open: open.length, all: open.every(r => rows.includes(r.t)), rbIn: rb.every(t => rows.includes(t) || !open.some(r => r.t === t)), rbN: rb.length, say: (document.querySelector('.id-say') || {}).textContent || '' }; });
    ok(sT.n === sT.open && sT.all && sT.rbIn && /장중 \d+종목/.test(sT.say), `[${nm}] 상태 비교표 ${sT.n}줄 = 장중 종목 ${sT.open}개(▲만 있는 ${sT.rbN}종목 포함) · 맨 위 요약 '${sT.say.replace(/\s+/g, ' ').slice(0, 70)}'`);
    const ord = r1.rows.map(x => -x.ts); ok(ord.every((v, i) => !i || ord[i-1] <= v), `[${nm}] 후보 목록 순서: 최근 발생 순(${r1.rows.length}줄)`);
    ok(await pg.evaluate(() => !/강한 매수|매수 추천|매수 확정/.test(document.getElementById('idOut').textContent) && [...document.querySelectorAll('.id-stitle')].some(e => /매매 신호 아님|매수 신호가 아니/.test(e.textContent))), `[${nm}] '강한 매수' 표현 없음 · '매매 신호 아님' 표기`);
    ok(/미장 장중/.test(r1.head) && /국장 제외/.test(r1.head) && /미장 체결 \d+분 전 · 확정봉 \d+분 전 \(야후 \d+분 \+ 서버 저장 \d+분 \+ 브라우저 \d+분\)/.test(r1.head), `[${nm}] 요약: ${r1.head.replace(/\s+/g, ' ').slice(0, 160)}`);
    const st = await pg.evaluate(() => { const inList = document.querySelector('.id-srow[data-idopen="KO"]'), tb = document.querySelector('.id-stt');
      const rows = inList ? [...document.querySelectorAll('.id-srow')] : tb ? [...tb.querySelectorAll('tbody tr[data-idopen]')] : []; const i = rows.findIndex(e => e.dataset.idopen === 'KO');
      return { i, n: rows.length, stale: i >= 0 && rows[i].classList.contains('stale'), lag: i >= 0 ? +rows[i].dataset.lag : null, warn: i >= 0 && /신규 매수 후보로 보지 마세요/.test(rows[i].textContent), after: i >= 0 && rows.slice(i).every(e => e.classList.contains('stale')), fresh: rows.filter(e => !e.classList.contains('stale')).every(e => +e.dataset.lag < 25) }; });
    const w = await pg.evaluate(() => { const rows = [...document.querySelectorAll('.id-srow')]; let ok = 0, bad = [];
      for (const e of rows){ const t = e.dataset.idopen, el = e.querySelector('.id-s52'), stk = allStocks({ themeInputs: true }).find(x => x.ticker.toUpperCase() === t), d = ID.cache.get(t).d;
        if (!el){ if (stk && stk.high_52w > 0) bad.push(t + ' 없음'); else ok++; continue; }
        const hi = (d.price/stk.high_52w - 1)*100, lo = (d.price/stk.low_52w - 1)*100;
        if (Math.abs(hi - +el.dataset.hi) < 0.01 && Math.abs(lo - +el.dataset.lo) < 0.01 && /전일 확정 기준 · 참고/.test(el.textContent)) ok++; else bad.push(t); }
      return { ok, bad, n: rows.length, sample: (document.querySelector('.id-s52') || {}).textContent }; });
    ok(w.ok === w.n && !w.bad.length, `[${nm}] 52주 위치 참고 표시 ${w.ok}/${w.n}줄 = signals.json high_52w·low_52w와 일치 · 예: ${w.sample}`);
    ok(st.i >= 0 && st.stale && st.lag >= 25 && st.warn && st.after && st.fresh, `[${nm}] 오래된 자료(KO 체결 ${st.lag}분 전): 흐리게 · 맨 뒤(${st.i + 1}/${st.n}) · '신규 매수 후보로 보지 마세요' · 나머지는 25분 미만`);
    if (OUT) await pg.locator('#idPanel').screenshot({ path: `${OUT}/scan-${nm}.png` });
    // 재시도(실패 종목만)
    failSet.clear(); const c0 = calls; await pg.click('[data-idretry]'); await pg.waitForFunction(() => !ID.scan.running, null, { timeout: 30000 });
    ok(calls - c0 === 2 && await pg.evaluate(() => ID.scan.fail.length === 0 && ID.scan.rows.length === ID.scan.total), `[${nm}] 실패 종목만 다시 조회 = 추가 호출 ${calls - c0}건 · 실패 0`);
    // 줄 → 기존 상세 화면 → 목록 복귀
    const rowSel = (await pg.$('.id-srow')) ? '.id-srow' : '.id-stt tbody tr[data-idopen]';
    const c1 = calls, first = await pg.getAttribute(rowSel, 'data-idopen'); await pg.click(rowSel); await pg.waitForSelector('#idChart', { timeout: 8000 }); await pg.waitForTimeout(300);
    ok(calls === c1 && await pg.evaluate(t => ID.t === t && !!document.querySelector('.id-card') && !!document.querySelector('[data-idback]') && !document.querySelector('.id-iv').hidden, first), `[${nm}] ${first} 줄 클릭 → 기존 차트·상세 화면(추가 호출 0) · 봉 간격 버튼 표시`);
    if (OUT) await pg.locator('#idPanel').screenshot({ path: `${OUT}/scan-open-${nm}.png` });
    await pg.click('[data-idback]'); await pg.waitForTimeout(200);
    ok(calls === c1 && await pg.evaluate(() => document.querySelectorAll('.id-srow, .id-stt tbody tr[data-idopen]').length > 0 && ID.t === null), `[${nm}] ← 목록으로: 다시 부르지 않고 목록 복귀`);
    // 90초 캐시
    await pg.click('#idScan'); await pg.waitForFunction(() => !ID.scan.running, null, { timeout: 30000 });
    ok(calls === c1 && /방금 받은 자료/.test(await pg.textContent('#idMsg')), `[${nm}] 90초 안 재조회 = 추가 호출 0 · 안내 문구`);
    // 개별 검색 유지
    await pg.fill('#idInput', tks[0]); await pg.click('#idGo'); await pg.waitForSelector('#idChart', { timeout: 8000 });
    ok(await pg.evaluate(t => ID.t === t, tks[0]), `[${nm}] 작은 검색창으로 개별 종목 열기 유지`);
    // 끄면 초기화 · 자동 조회 없음
    const c2 = calls; await pg.click('#idClose'); await pg.waitForTimeout(1500);
    ok(calls === c2 && await pg.evaluate(() => !ID.on && ID.scan.rows.length === 0 && document.getElementById('idOut').innerHTML === ''), `[${nm}] 닫으면 초기화 · 그 뒤 호출 0`);
    const mkt = await pg.evaluate(() => [['2026-11-10T02:00:00Z'], ['2026-11-10T06:50:00Z'], ['2026-11-10T07:05:00Z'], ['2026-11-09T18:00:00Z'], ['2026-11-09T21:05:00Z'], ['2026-11-09T21:15:00Z'], ['2026-11-08T02:00:00Z'], ['2026-07-14T13:40:00Z']].map(([iso]) => idMarketNow(Date.parse(iso))));
    ok(JSON.stringify(mkt) === JSON.stringify(['kr', 'kr', null, 'us', 'us', null, null, 'us']), `[${nm}] 시장 판정(국장 11:00·15:50 / 16:05 / 미장 13:00·16:05 / 16:15 / 일요일 / 서머타임 09:40) = ${JSON.stringify(mkt)}`);
    ok(!errs.length, `[${nm}] 페이지 오류 ${errs.length}건 ${errs[0] || ''}`);
    await ctx.close();
  }
  await b.close(); process.exitCode = fail ? 1 : 0;
})();

/* 국장 장중(11:00 KST) · 장 없는 시각(토요일) — 부르는 종목 수만 본다 */
async function scenario(label, nowSec, expect){
  const { chromium } = require('playwright'); const b = await chromium.launch(); const ctx = await b.newContext({ viewport: { width: 1000, height: 800 } });
  const seen = [];
  await ctx.addInitScript(([n]) => { window.__INTRADAY_API = 'https://fake.test/'; const RD = Date; const F = function(...a){ return a.length ? new RD(...a) : new RD(n*1000); }; F.now = () => n*1000; F.UTC = RD.UTC; F.parse = RD.parse; F.prototype = RD.prototype; window.Date = F; }, [nowSec]);
  await ctx.route('https://fake.test/**', x => { const t = new URL(x.request().url()).searchParams.get('t'); seen.push(t); x.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(mk(t, { usStart: Date.UTC(2026, 10, 9, 14, 30)/1000 })) }); });
  const pg = await ctx.newPage(); await pg.goto('http://localhost:8765/index.html'); await pg.waitForTimeout(1500);
  await pg.click('#idToggle'); await pg.click('#idScan'); await pg.waitForTimeout(400); await pg.waitForFunction(() => !ID.scan.running, null, { timeout: 30000 });
  const msg = (await pg.textContent('#idMsg')) + ' ' + ((await pg.$('.id-shead')) ? await pg.textContent('.id-shead') : '');
  const N = await pg.evaluate(() => idScanTickers('kr').length);
  const ok = expect(seen, msg, N); console.log((ok ? '✅ ' : '❌ ') + `[${label}] 호출 ${seen.length}건(국장 관심종목 ${N}) ${JSON.stringify(seen.slice(0, 4))} · ${msg.replace(/\s+/g, ' ').trim().slice(0, 90)}`);
  await b.close(); return ok;
}
process.on('beforeExit', async () => {
  if (global.__scDone) return; global.__scDone = true;
  /* 기대 호출 수 = 그 시각 화면이 고르는 국장 종목 수(idScanTickers('kr')) — 국장 관심종목이 2개이던 때의 '2건'·'.KS만'을 박아 둔 낡은 시험 수정(2026-12-18, 지금은 코스닥 포함) */
  const a = await scenario('국장 장중 11:00 KST', Date.UTC(2026, 10, 10, 2, 0)/1000, (s, m, N) => N > 0 && s.length === N && new Set(s).size === N && s.every(t => /\.(KS|KQ)$/.test(t)) && /국장 장중/.test(m) && /미장 제외/.test(m));
  const c = await scenario('토요일 · 장 없음', Date.UTC(2026, 10, 7, 2, 0)/1000, (s, m) => s.length === 0 && /열린 시장이 없어서/.test(m));
  process.exitCode = (process.exitCode || 0) || (a && c ? 0 : 1);
});
