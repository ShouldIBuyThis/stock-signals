/**
 * 📏 55% 표시 기준 실제 화면 시험(원호스트 허락 2026-12-18) — 로컬 서버 + 가짜 중계(외부 요청 0).
 * 자료: backtest/capture-fixtures/*_20261218_1317.json(12-14~12-18 5분봉 · 12:55까지) — 국장 4종목.
 * 본다: 개별 차트(쉬운·전문가) · 전체 조회 기본 목록에 '적중률 X%'로 보이는 숫자가 모두 55% 이상인지,
 *       55% 미만은 전문가 접힌 참고(.id-ref55)에만 있는지, 상승 ⭐가 기본 차트에 55% 미만으로 남지 않았는지, ⚠️는 그대로인지.
 * 사용: (python3 -m http.server 8765 &) ; node tools/test-intraday-55-dom.js [--shots 디렉터리]
 */
const fs = require('fs'), { chromium } = require('playwright');
const SHOTS = (() => { const i = process.argv.indexOf('--shots'); return i > 0 ? process.argv[i + 1] : null; })();
const FX = {};
for (const f of fs.readdirSync('backtest/capture-fixtures').filter(f => /_20261218_1317\.json$/.test(f))){
  const [T] = f.split('_'), X = JSON.parse(fs.readFileSync('backtest/capture-fixtures/' + f, 'utf8'))[T], OFF = X.bars[0][6] || 32400, mOf = ts => ((ts + OFF) % 86400) / 60;
  const B = X.bars.filter(b => mOf(b[0]) >= 540 && mOf(b[0]) < 930 && !(mOf(b[0]) >= 900 && b[5] === 0)).map(b => b.slice(0, 6));
  const dOf = ts => new Date((ts + OFF) * 1000).toISOString().slice(0, 10), day = dOf(B[B.length - 1][0]), dayStart = Date.parse(day + 'T00:00:00Z') / 1000 - OFF;
  const pc = B.filter(b => dOf(b[0]) < day).pop();
  FX[T] = { t: T, tz: 'Asia/Seoul', gmtoffset: OFF, reg: { start: dayStart + 540 * 60, end: dayStart + 930 * 60 }, lastTrade: B[B.length - 1][0] + 300, price: B[B.length - 1][4], prevClose: pc[4], bars: B };
}
const TK = Object.keys(FX), NOW = Math.max(...TK.map(t => FX[t].lastTrade)) + 20 * 60;   // 국장 약 20분 지연 화면 시각
for (const t of TK) FX[t].fetchedAt = NOW - 30;
let fail = 0; const ok = (c, m) => { console.log((c ? '✅ ' : '❌ ') + m); if (!c) fail++; };
/* 화면 글자에서 '적중률 X%'·'적중 X%'를 모두 뽑아 55% 미만을 찾는다 — 접힌 참고(.id-ref55)·오늘 안 맞은 목록은 뺀다 */
const lowRates = () => { const root = document.getElementById('idOut'); const out = [];
  const walk = el => { if (el.matches && (el.matches('.id-ref55') || el.matches('.id-rsig-idle'))) return; if (el.nodeType === 3){ const s = el.textContent; for (const m of s.matchAll(/적중(?:률)?\s*(\d+(?:\.\d+)?)%/g)) if (+m[1] < 55) out.push(s.trim().slice(0, 80)); return; } for (const c of el.childNodes) walk(c); };
  walk(root); return out; };
(async () => {
  const b = await chromium.launch(); const errs = [];
  for (const [vp, w] of [['mobile', 420], ['desktop', 1280]]){
    const ctx = await b.newContext({ viewport: { width: w, height: 1000 } });
    await ctx.addInitScript(([n]) => { window.__INTRADAY_API = 'https://fake.test/'; const RD = Date; const F = function(...a){ return a.length ? new RD(...a) : new RD(n * 1000); }; F.now = () => n * 1000; F.UTC = RD.UTC; F.parse = RD.parse; F.prototype = RD.prototype; window.Date = F; }, [NOW]);
    await ctx.route('https://fake.test/**', x => { const t = new URL(x.request().url()).searchParams.get('t'); const d = FX[t]; d ? x.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(d) }) : x.fulfill({ status: 404, body: '{}' }); });
    const pg = await ctx.newPage(); pg.on('pageerror', e => errs.push(e.message));
    await pg.goto('http://localhost:8765/index.html'); await pg.waitForTimeout(1500);
    await pg.click('#idToggle');
    for (const t of TK){
      await pg.fill('#idInput', t); await pg.click('#idGo'); await pg.waitForTimeout(700);
      for (const mode of ['easy', 'pro']){
        await pg.click(`.id-mode [data-mode="${mode}"]`); await pg.waitForTimeout(300);
        const r = await pg.evaluate(lowRates => { const low = eval('(' + lowRates + ')')();
          const stars = [...document.querySelectorAll('#idChart .id-star')].map(g => ({ ts: +g.dataset.ts, dir: g.dataset.dir }));
          const c = ID.cache.get(ID.t), raw = (c.stars || []).filter(e => e.items.some(x => x.dir === 'up')).length, rawDn = (c.stars || []).filter(e => e.items.some(x => x.dir === 'down')).map(e => e.ts);
          const day = document.querySelector('.id-starday'), rs = document.querySelector('.id-rsig'), ref = document.querySelector('.id-ref55:not(.id-sref)');
          return { low, stars, raw, rawDn, up: stars.filter(s => s.dir !== 'down').length, dn: stars.filter(s => s.dir !== 'up').map(s => s.ts),
            day: day ? { up: +day.dataset.up, down: +day.dataset.down, ref: +day.dataset.ref55, text: day.textContent.slice(0, 120) } : null, rsEv: rs ? +rs.dataset.rsigev : null, none: !!document.querySelector('[data-s55none]'),
            ref: ref ? +ref.dataset.ref55 : null, arrows: [...document.querySelectorAll('#idChart text')].filter(x => x.textContent === '▲').length, trk: rs ? rs.dataset.trk : null }; }, lowRates.toString());
        ok(!r.low.length, `[${vp}/${t}/${mode}] 기본 화면 '적중률' 숫자 55% 미만 ${r.low.length}개${r.low.length ? ' — ' + r.low[0] : ''}`);
        ok(r.up === (r.day ? r.day.up : -1) && (r.rsEv === null || r.up >= r.rsEv - 0) , `[${vp}/${t}/${mode}] 차트 상승 표시 ${r.up}개 = 55% 이상 연구 신호 ${r.day && r.day.up}건(원래 ⭐ ${r.raw}개) · 트랙 ${r.trk}`);
        ok(JSON.stringify(r.dn) === JSON.stringify(r.rawDn), `[${vp}/${t}/${mode}] ⚠️ 하락 주의 ${r.dn.length}개 그대로(상승 기준과 별개)`);
        ok(r.arrows === 0, `[${vp}/${t}/${mode}] 국장 20분 지연 기본 차트에 ▲ 없음(RB1 kr20 46.2% < 55%)`);
        ok(r.up > 0 || r.none, `[${vp}/${t}/${mode}] 신호 없을 때 '55% 이상 연구 신호 없음' ${r.none ? '표시' : '—'}`);
        if (mode === 'pro') ok(r.raw === 0 || (r.ref != null && r.ref > 0), `[${vp}/${t}/pro] 55% 미만 참고 메뉴 ${r.ref}개(지우지 않음)`);
        else ok(r.ref === null, `[${vp}/${t}/easy] 쉬운 화면엔 55% 미만 참고 메뉴 없음`);
        if (SHOTS && vp === 'mobile') await pg.locator('#idPanel').screenshot({ path: `${SHOTS}/s55-${t}-${mode}.png` });
      }
    }
    /* 전체 조회 */
    for (const mode of ['easy', 'pro']){
      await pg.click(`.id-mode [data-mode="${mode}"]`).catch(() => {}); await pg.waitForTimeout(200);
      if (await pg.$('[data-idback]')) { await pg.click('[data-idback]').catch(() => {}); await pg.waitForTimeout(200); }
      await pg.click('#idScan'); await pg.waitForTimeout(300); await pg.waitForFunction(() => !ID.scan.running, null, { timeout: 60000 });
      const s = await pg.evaluate(lowRates => { const low = eval('(' + lowRates + ')')(); const rows = [...document.querySelectorAll('.id-srow')].filter(e => !e.closest('.id-sref')).map(e => e.dataset.kind);
        return { low, rows, ref: !!document.querySelector('.id-sref'), note: (document.querySelector('.id-s55note') || {}).textContent || '', say: ((document.querySelector('.id-say') || {}).textContent || '').replace(/\s+/g, ' ').slice(0, 120), rs: ID.scan.rows.filter(r => (r.rs || []).length).map(r => r.t) }; }, lowRates.toString());
      ok(!s.low.length && !s.rows.some(k => k === 'up' || k === 'ref' || k === 'mixed'), `[${vp}/전체 조회/${mode}] 기본 목록 ${s.rows.length}줄(${[...new Set(s.rows)].join('·') || '없음'}) · 55% 미만 숫자 ${s.low.length}${s.low.length ? ' [' + s.low.join(' / ') + ']' : ''} · 🔬 종목 ${s.rs.join(',') || '없음'} · ${s.say}`);
      if (mode === 'pro') ok(true, `[${vp}/전체 조회/pro] 55% 미만 참고 접힘 ${s.ref ? '있음' : '없음'}`); else ok(!s.ref, `[${vp}/전체 조회/easy] 참고 접힘 없음 · ${s.note.slice(0, 60)}`);
      if (SHOTS && vp === 'mobile') await pg.locator('#idPanel').screenshot({ path: `${SHOTS}/s55-scan-${mode}.png` });
    }
    await ctx.close();
  }
  ok(!errs.length, `페이지 오류 ${errs.length}건 ${errs.slice(0, 2).join(' | ')}`);
  await b.close(); process.exit(fail ? 1 : 0);
})();
