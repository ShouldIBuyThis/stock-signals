/**
 * 📏 55% 표시 기준 회귀 시험(원호스트 허락 2026-12-18 · docs/2026-12-17-intraday-v3.md §21)
 *
 * 1) 전체 조회(idScanRow)의 '창 앞 40분부터만 계산'이 하루 전체 계산과 같은지 — 봉마다(5분마다) 대조
 *    대조 대상: 55%↑ 연구 신호(rs: 신호 키·시각) · ⚠️ 하락 주의(dn) · 55% 미만 참고 ⭐(ref)
 * 2) 기본 목록에 55% 미만이 하나도 없는지 — rs는 모두 적중 ≥ 55 ∧ 사건 ≥ 15, dn에는 상승 항목 없음
 * 3) 속도 — 같은 자료·같은 시각에서 예전 idScanRow(git HEAD~ 의 index.html)와 새 idScanRow 평균 ms
 *
 * 자료: backtest/capture-fixtures(CI가 받은 실제 국장 5분봉 4종목) + 그중 2종목을 미장 시간대로 옮긴 사본(미장 경로 대조용 · 가격 그대로)
 * 사용: node tools/test-intraday-55.js [--old <커밋>]   (기본 --old HEAD — 커밋 전이면 바뀌기 전 화면)
 *       --only <티커>  그 자료 한 벌만(검사 내용은 같음 · 종목별로 나눠 동시에 돌릴 때) — 6벌: 053800.KQ 067310.KQ 122640.KQ 229200.KS COHR NET
 */
const fs = require('fs'), cp = require('child_process'), H = require('./_harness');
const ARG = process.argv.slice(2), opt = (k, d) => { const i = ARG.indexOf(k); return i < 0 ? d : ARG[i + 1]; };
let fail = 0; const ok = (c, m) => { if (!c){ fail++; console.log('❌ ' + m); } };
const raw = JSON.parse(fs.readFileSync('signals.json', 'utf8'));
const load = source => { const P = H.loadPage(source ? { source } : {}); P.raw = raw; P.runInPage('state.data = normalize(raw);'); return P; };
const P = load(null);
let PO = null; try { PO = load(cp.execSync(`git show ${opt('--old', 'HEAD')}:index.html`, { maxBuffer: 64 << 20 }).toString()); } catch(e){ console.log('예전 index.html 없음 — 속도 비교 생략'); }

/* 자료 */
const SETS = [];
for (const f of fs.readdirSync('backtest/capture-fixtures').filter(f => /_1317\.json$/.test(f))){
  const [T] = f.split('_'), FX = JSON.parse(fs.readFileSync('backtest/capture-fixtures/' + f, 'utf8'))[T], OFF = FX.bars[0][6] || 32400;
  const mOf = ts => ((ts + OFF) % 86400) / 60;
  const B = FX.bars.filter(b => mOf(b[0]) >= 540 && mOf(b[0]) < 930 && !(mOf(b[0]) >= 900 && b[5] === 0)).map(b => b.slice(0, 6));
  SETS.push({ T, tz: 'Asia/Seoul', off: OFF, B, open: 540, close: 930 });
}
/* 미장 사본: 같은 봉을 뉴욕 09:30 시작으로 옮긴다(시각만 이동 · 값 그대로) — 관심종목 티커 이름을 빌려 미장 경로(upgap·consres·us0)를 태운다 */
for (const [src, us] of [['053800.KQ', 'COHR'], ['122640.KQ', 'NET']]){
  const S = SETS.find(x => x.T === src); if (!S) continue;
  const shift = (-18000 - S.off) - 30 * 60;   // 09:00 KST → 09:30 ET (같은 날짜 칸) · 새 시각 = 옛 시각 − shift
  SETS.push({ T: us, tz: 'America/New_York', off: -18000, B: S.B.map(b => [b[0] - shift, ...b.slice(1)]), open: 570, close: 960, from: src });
}

const ONLY = opt('--only'); if (ONLY){ const k = SETS.filter(s => s.T === ONLY); if (!k.length) H.die('--only 자료 없음: ' + ONLY); SETS.splice(0, SETS.length, ...k); }
const key = G => JSON.stringify({ rs: G.rs.map(r => [r.key, r.ts]), dn: G.dn.map(e => [e.ts, e.items.map(c => c.pat)]), ref: G.ref.map(s => [s.ev.ts, s.rows.map(r => r.id)]) });
const tNew = [], tOld = []; let nCmp = 0, nRs = 0, nDn = 0, nRef = 0, fullFall = 0;
for (const S of SETS){
  const dOf = ts => new Date((ts + S.off) * 1000).toISOString().slice(0, 10), days = [...new Set(S.B.map(b => dOf(b[0])))];
  for (const day of days.slice(-2)){
    const dayStart = Date.parse(day + 'T00:00:00Z') / 1000 - S.off, today = S.B.filter(b => dOf(b[0]) === day);
    const pc = S.B.filter(b => dOf(b[0]) < day).pop(); if (!pc) continue;
    for (let k = 7; k < today.length; k++){
      const now = today[k][0] + 300 + 60, bars = S.B.filter(b => b[0] <= today[k][0]);
      const d = { t: S.T, tz: S.tz, gmtoffset: S.off, reg: { start: dayStart + S.open * 60, end: dayStart + S.close * 60 }, lastTrade: now - 30, price: bars[bars.length - 1][4], prevClose: pc[4], fetchedAt: now - 20, bars };
      P.__d = d; P.__now = now;
      let q = process.hrtime.bigint(); const row = P.runInPage('idScanRow(__d.t, "", __d, __now)'); tNew.push(Number(process.hrtime.bigint() - q) / 1e6);
      if (PO){ PO.__d = d; PO.__now = now; q = process.hrtime.bigint(); PO.runInPage('idScanRow(__d.t, "", __d, __now)'); tOld.push(Number(process.hrtime.bigint() - q) / 1e6); }
      if (!row.open){ ok(false, `${S.T} ${day} ${k}: 장중으로 안 잡힘(${row.kind})`); continue; }
      /* 하루 전체 계산(창 없이) → 창 안만 */
      const full = P.runInPage(`(() => { const d = __d, now = __now, A = idMtf(d, now), D5 = A.tf[5].filter(r => r.done && r.day === A.lastDay), from = D5[Math.max(0, D5.length - ID_SCAN_BARS)].ts;
        const S0 = idStarEvents({ ...d, w52lo: idW52Lo(d.t) }, now), TRS = idTrialStars(d.t, A, S0), TRB = idTrialRb(d.t, d, A);
        const G = idSig55(d.t, d, A, { stars0: S0, SV: TRS ? TRS.stars : S0, hid: TRS ? TRS.hid : [], TRB, trk: A.kr ? "kr20" : "us0" }), w = e => e.ts >= from;
        return { rs: G.rs.filter(w), dn: G.dn.filter(w), ref: G.ref.stars.filter(s => w(s.ev)) }; })()`);
      nCmp++; nRs += full.rs.length; nDn += full.dn.length; nRef += full.ref.length;
      ok(key(row) === key(full), `${S.T} ${day} 봉 ${k}: 창 계산 ≠ 하루 전체 계산\n  창 ${key(row)}\n  전체 ${key(full)}`);
      for (const r of row.rs) ok(r.hit >= 55 && r.n >= 15, `${S.T} ${day} ${r.key}: 기본 목록에 55% 미만(${r.hit}% · ${r.n}건)`);
      for (const e of row.dn) ok(e.items.every(c => c.dir !== 'up'), `${S.T} ${day}: ⚠️ 줄에 상승 항목`);
    }
  }
}
/* 개별 차트·캡처 경로: 기본 띠(band)에 55% 미만 ⭐가 없는지 — 트랙별 */
let nBand = 0;
for (const S of SETS) for (const trk of S.tz === 'Asia/Seoul' ? ['kr20', 'kr5'] : ['us0']){
  const last = S.B[S.B.length - 1][0], now = last + 300, day = new Date((last + S.off) * 1000).toISOString().slice(0, 10), dayStart = Date.parse(day + 'T00:00:00Z') / 1000 - S.off;
  const pc = S.B.filter(b => new Date((b[0] + S.off) * 1000).toISOString().slice(0, 10) < day).pop();
  P.__d = { t: S.T, tz: S.tz, gmtoffset: S.off, reg: { start: dayStart + S.open * 60, end: dayStart + S.close * 60 }, lastTrade: now, price: S.B[S.B.length - 1][4], prevClose: pc[4], fetchedAt: now, bars: S.B };
  P.__now = now; P.__trk = trk;
  const G = P.runInPage(`(() => { const d = __d, A = idMtf(d, __now), S0 = idStarEvents({ ...d, w52lo: idW52Lo(d.t) }, __now), TRS = idTrialStars(d.t, A, S0);
    return idSig55(d.t, d, A, { stars0: S0, SV: TRS ? TRS.stars : S0, hid: TRS ? TRS.hid : [], TRB: idTrialRb(d.t, d, A), trk: __trk }); })()`);
  for (const e of G.band){ nBand++;
    for (const c of e.items) if (c.dir === 'up') ok(P.runInPage(`idStarGate(${JSON.stringify(S.T)}, [${JSON.stringify(c)}], ${JSON.stringify(trk)}).pass`), `${S.T} ${trk}: 55% 미만 ⭐ ${c.pat}가 기본 띠에`);
    for (const r of e.rsig) ok(r.hit >= 55 && r.n >= 15 && r.trk === trk, `${S.T} ${trk}: 연구 신호 ${r.key} ${r.hit}%(${r.n}) 트랙 ${r.trk}`); }
  ok(!G.rbShow || trk === 'kr5', `${S.T} ${trk}: ▲ 기본 표시는 kr5(RB1 58.8%)에서만이어야 함`);
}
/* 같은 기준(2026-12-18): 55%↑ ⭐가 생기면 차트 띠와 전체 조회 목록에 똑같이 들어가는지 — 지금 통과 별표가 0개라 시험 안에서만 기준을 0%로 낮춰 확인(사건 15건 조건은 그대로) */
P.runInPage('ID_STAR_GATE.__min = ID_STAR_GATE.min; ID_STAR_GATE.min = 0;');
let nShowEv = 0;
for (const S of SETS) for (let k = 20; k < S.B.length; k += 9){
  const day = new Date((S.B[S.B.length - 1][0] + S.off) * 1000).toISOString().slice(0, 10), dOf = ts => new Date((ts + S.off) * 1000).toISOString().slice(0, 10);
  if (dOf(S.B[k][0]) !== day) continue;
  const dayStart = Date.parse(day + 'T00:00:00Z') / 1000 - S.off, now = S.B[k][0] + 300 + 60, bars = S.B.filter(b => b[0] <= S.B[k][0]), pc = S.B.filter(b => dOf(b[0]) < day).pop();
  P.__d = { t: S.T, tz: S.tz, gmtoffset: S.off, reg: { start: dayStart + S.open * 60, end: dayStart + S.close * 60 }, lastTrade: now - 30, price: bars[bars.length - 1][4], prevClose: pc[4], fetchedAt: now - 20, bars }; P.__now = now;
  const r = P.runInPage(`(() => { const d = __d, now = __now, row = idScanRow(d.t, "", d, now), A = idMtf(d, now), D5 = A.tf[5].filter(r => r.done && r.day === A.lastDay), from = D5[Math.max(0, D5.length - ID_SCAN_BARS)].ts;
    const S0 = idStarEvents({ ...d, w52lo: idW52Lo(d.t) }, now), TRS = idTrialStars(d.t, A, S0), trk = A.kr ? "kr20" : "us0";
    const G = idSig55(d.t, d, A, { stars0: S0, SV: TRS ? TRS.stars : S0, hid: TRS ? TRS.hid : [], TRB: idTrialRb(d.t, d, A), trk });
    const band = G.band.filter(e => e.ts >= from).flatMap(e => e.items.filter(c => c.dir === "up").map(c => e.ts + ":" + ID_SID(c))).sort();
    const scan = (row.rs || []).filter(x => x.star).map(x => x.ts + ":" + x.key.slice(5)).sort();
    return { band, scan, low: (row.rs || []).filter(x => x.star && !(x.n >= 15)).length, trk: (row.rs || []).every(x => x.trk === trk) }; })()`);
  nShowEv += r.band.length;
  ok(JSON.stringify(r.band) === JSON.stringify(r.scan) && !r.low && r.trk, `${S.T} 봉 ${k}: 55%↑ ⭐ 차트 띠 ${r.band.length}개 ≠ 전체 조회 ${r.scan.length}개\n  띠 ${r.band.join(',')}\n  조회 ${r.scan.join(',')}`);
}
P.runInPage('ID_STAR_GATE.min = ID_STAR_GATE.__min;');
/* 미장 사본은 국장 봉을 옮긴 것이라 ⭐ 사건이 원래 0개 — 한 벌만 돌릴 때(--only)는 국장 자료에서만 '시험이 비었음'을 본다(전체 실행은 합계로 본다) */
if (!(ONLY && SETS[0].from)) ok(nShowEv > 0, '기준을 낮춘 대조에서 ⭐ 사건이 하나도 없어 시험이 비었음');
console.log(`같은 기준 대조: 기준을 0%로 낮춘 상태에서 차트 띠 ⭐ ${nShowEv}개 = 전체 조회 ⭐`);
const avg = a => a.length ? (a.reduce((x, y) => x + y, 0) / a.length).toFixed(1) : '—', p95 = a => a.length ? a.slice().sort((x, y) => x - y)[Math.floor(a.length * 0.95)].toFixed(1) : '—';
console.log(`대조 ${nCmp}회(${SETS.length}개 자료 × 최근 2일 × 봉마다) · 창 안 연구 신호 ${nRs} · ⚠️ ${nDn} · 참고 ⭐ ${nRef} · 기본 띠 사건 ${nBand}`);
console.log(`idScanRow 평균 ${avg(tNew)}ms(p95 ${p95(tNew)}) · 예전 ${avg(tOld)}ms(p95 ${p95(tOld)})`);
console.log(fail ? `❌ 실패 ${fail}` : '✅ 창 계산 = 하루 전체 계산 · 기본 목록 55% 미만 0 · ▲ 트랙 규칙');
process.exit(fail ? 1 : 0);
