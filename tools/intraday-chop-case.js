/**
 * 횡보 별표 사례 검증 — 229200.KS·안랩·예스티·하나마이크론 실제 5분봉(backtest/capture-fixtures, CI 수집)
 *
 * 묻는 것(원호스트 허락 2026-12-18): CHOP 필터만으로 횡보 구간 반복 별표가 지워지나?
 *   EMA 간격·기울기·거래량 감소·반복 억제(연구 §8의 S1~S6·R1~R3)와 55% 표시 기준을 같은 사례에 대 본다.
 *
 * 산식은 새로 만들지 않는다 —
 *   ⭐ 사건·상태·CHOP·RB1·연구 신호: index.html 함수 그대로(H.loadPage)
 *   특징(ADX·CHOP·EMA 간격·거래량 추세·12봉 범위)·비용·결과: tools/intraday-v3-lab.js 의 feats·netOf·out5 원문을 잘라 쓴다
 *   S3 기준값(|EMA 간격| 하위 20%) = backtest/intraday-v31.json meta.gapQ20
 *
 * 정의(이번 보고용 — 산식이 아니라 채점 기준):
 *   진입 = 별표 봉 끝 + 20분 뒤 첫 5분봉 시가(kr20 · 국장 20분 지연) · 결과 = 진입 뒤 60분 봉 종가 · 비용 = 연구 §4(netOf)
 *   유효 신호 = 60분 순손익 ≥ +1.0%(연구 v3.1 §16-3 GOOD 그대로)
 *   횡보 별표 = 진입 뒤 60분 동안 고가·저가가 진입가 ±1% 밖으로 한 번도 안 나감(유효 기준과 같은 폭 · 사후 판정)
 *   60분 결과가 아직 없는 별표(오늘 늦은 시각)는 '미확정'으로 따로 센다
 *
 * 사용: node tools/intraday-chop-case.js [--json out.json]
 * 출력: 요약만(사례별 표 + 필터별 제거율·누락률)
 */
const fs = require('fs'), vm = require('vm'), H = require('./_harness');
const ARG = process.argv.slice(2), opt = (k, d) => { const i = ARG.indexOf(k); return i < 0 ? d : ARG[i + 1]; };
const TICKERS = { '229200.KS': 'KODEX 코스닥150', '053800.KQ': '안랩', '122640.KQ': '예스티', '067310.KQ': '하나마이크론' };

/* ── 연구 도구 원문(feats·netOf·out5·tickKR) — 재구현하지 않고 잘라 온다 ── */
const LAB = fs.readFileSync('tools/intraday-v3-lab.js', 'utf8');
function cut(name, isConst){
  const st = LAB.indexOf(isConst ? `const ${name} =` : `function ${name}(`); if (st < 0) throw new Error('lab ' + name + ' 없음');
  if (isConst) return LAB.slice(st, LAB.indexOf('\n', st));
  let depth = 0; for (let i = LAB.indexOf('{', st); i < LAB.length; i++){ if (LAB[i] === '{') depth++; else if (LAB[i] === '}' && --depth === 0) return LAB.slice(st, i + 1); }
  throw new Error('lab ' + name + ' 끝 없음');
}
const PRODS = new Set(['069500.KS', '229200.KS', '122630.KS', '114800.KS', '252670.KS', '233740.KQ', '251340.KQ', '0173Y0.KS', '0123G0.KS', '0183J0.KS', '453650.KS']);
const LX = vm.createContext({ Math, Infinity, isFinite, PRODS, isKR: t => /\.(KS|KQ)$/.test(t) });
vm.runInContext([cut('tickKR', true), cut('netOf'), cut('HZ', true), cut('out5'), cut('feats'), 'this.netOf=netOf;this.out5=out5;this.feats=feats;'].join('\n'), LX);
const V31 = JSON.parse(fs.readFileSync('backtest/intraday-v31.json', 'utf8')), GAPQ20 = V31.meta.gapQ20;
const SIDE = {
  S1: F => F.adx != null && F.adx < 20, S2: F => F.chop != null && F.chop > 61.8, S3: F => Math.abs(F.gap) < GAPQ20,
  S4: F => F.vtr != null && F.vtr < 0.8, S5: F => F.rng12 != null && F.rng12 < 2, S6: F => F.adx != null && F.adx < 20 && F.vtr != null && F.vtr < 0.8 };
const SIDE_LABEL = { S1: 'ADX<20(추세 약함)', S2: 'CHOP>61.8(횡보 지수)', S3: `|EMA9-20 간격|<${GAPQ20}%`, S4: '거래량 추세<0.8(감소)', S5: '12봉 범위<2ATR', S6: 'ADX<20 ∧ 거래량 감소' };

/* ── 화면 함수 ── */
const P = H.loadPage({});
P.raw = JSON.parse(fs.readFileSync('signals.json', 'utf8')); P.runInPage('state.data = normalize(raw);');
for (const t of Object.keys(TICKERS)) P.runInPage(`(typeof ID_RSIG!=="undefined"&&ID_RSIG.add&&ID_RSIG.add(${JSON.stringify(t)}),typeof ID_TRIAL!=="undefined"&&ID_TRIAL.add&&ID_TRIAL.add(${JSON.stringify(t)}))`);
const gateFn = P.runInPage('typeof idStarGate === "function"');

const hm = m => String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0');
const r1 = x => x == null ? null : Math.round(x * 10) / 10, r2 = x => x == null ? null : Math.round(x * 100) / 100;
const ALL = [], RS = [], DAYS = [];
for (const [T, name] of Object.entries(TICKERS)){
  const fx = fs.readdirSync('backtest/capture-fixtures').filter(f => f.startsWith(T + '_')).sort().pop();
  const FX = JSON.parse(fs.readFileSync('backtest/capture-fixtures/' + fx, 'utf8'))[T], OFF = FX.bars[0][6] || 32400;
  const mOf = ts => ((ts + OFF) % 86400) / 60, dOf = ts => new Date((ts + OFF) * 1000).toISOString().slice(0, 10);
  const B = FX.bars.filter(b => mOf(b[0]) >= 540 && mOf(b[0]) < 930 && !(mOf(b[0]) >= 900 && b[5] === 0)).map(b => b.slice(0, 6));
  const days = [...new Set(B.map(b => dOf(b[0])))];
  for (let di = 1; di < days.length; di++){
    const day = days[di], dayStart = Date.parse(day + 'T00:00:00Z') / 1000 - OFF;
    const today = B.filter(b => dOf(b[0]) === day), lastTs = today[today.length - 1][0], bars = B.filter(b => b[0] <= lastTs);
    const pcDay = days[di - 1], pc = B.filter(b => dOf(b[0]) === pcDay).pop()[4];
    const full = mOf(lastTs) >= 900, now = full ? dayStart + 15.5 * 3600 : lastTs + 300;
    const d = { t: T, tz: 'Asia/Seoul', gmtoffset: OFF, reg: { start: dayStart + 9 * 3600, end: dayStart + 15.5 * 3600 }, lastTrade: now, price: bars[bars.length - 1][4], prevClose: pc, fetchedAt: now, bars };
    P.__d = d; P.__now = now;
    const A = P.runInPage('idMtf(__d,__now)'), SV = P.runInPage('idStarEvents({...__d, w52lo:null}, __now)').filter(e => e.day === day);
    P.__A = A; P.__SV = SV;
    const TRS = P.runInPage('idTrialStars(__d.t, __A, __SV)');
    const rb = (P.runInPage('idTrialRb(__d.t, __d, __A)') || []).filter(z => dOf(z.ts) === day);
    const rsOut = ts => { const k0 = today.findIndex(b => b[0] >= ts + 300 + 20 * 60), o = k0 >= 0 ? LX.out5(today, k0, null) : null; return o; };
    const rs = P.runInPage('idRsigXHits(__d.t, __d, __SV, "kr20")').filter(h => h.evs.length).map(h => ({ k: h.k, hit: h.x.hit, h: h.x.h, n: h.x.n,
      at: h.evs.map(e => hm(Math.round(mOf(e.ts)))), net: h.evs.map(e => { const o = rsOut(e.ts), i = [5, 15, 30, 60, 120].indexOf(h.x.h); return o && o.ex[i] != null ? r2(LX.netOf(T, o.p0, o.ex[i], 'cons')) : null; }),
      net60: h.evs.map(e => { const o = rsOut(e.ts); return o && o.ex[3] != null ? r2(LX.netOf(T, o.p0, o.ex[3], 'cons')) : null; }) }));
    const lv = P.runInPage('idRsigLvPrev(__d.t, ' + JSON.stringify(day) + ')');
    DAYS.push({ T, day, full, last: hm(Math.round(mOf(lastTs))), rb: rb.map(z => hm(Math.round(mOf(z.ts)))), rs, lv, nStar: SV.filter(e => e.items.some(c => c.dir === 'up')).length });
    const D0 = A.tf[5].filter(r => r.done);
    const ups = SV.filter(e => e.items.some(c => c.dir === 'up')).sort((a, b) => a.ts - b.ts);
    const hidTs = new Set(((TRS && TRS.hid) || []).map(e => e.ts));
    let prevTs = null, keptR2 = null, cnt = 0;
    for (const e of ups){
      const tau = e.ts + 300, At = P.runInPage(`idMtf({...__d, bars: __d.bars.filter(b => b[0] + 300 <= ${tau}), lastTrade: ${tau}}, ${tau})`);
      const D = At.tf[5].filter(r => r.done), F = LX.feats(D, D.length, { pc, t0: today[0][0] }), L = D[D.length - 1];
      const k0 = today.findIndex(b => b[0] >= tau + 20 * 60), o = k0 >= 0 ? LX.out5(today, k0, null) : null;
      const net60 = o && o.ex[3] != null ? LX.netOf(T, o.p0, o.ex[3], 'cons') : null;
      const flat = o && o.ex[3] != null ? (o.hi[3] < o.p0 * 1.01 && o.lo[3] > o.p0 * 0.99) : null;
      /* 반복 억제(연구 §8 R1~R3 정의 그대로) */
      const R1 = prevTs != null && e.ts - prevTs <= 1800;                       // 30분 사슬 안의 반복
      const below = D0.some(r => keptR2 != null && r.ts > keptR2 && r.ts < e.ts && r.c < r.e20);
      const R2 = keptR2 != null && !below; if (!R2) keptR2 = e.ts;             // 종가<EMA20 봉이 나온 뒤에만 다시
      const R3 = ++cnt > 3;                                                   // 하루 3개까지
      prevTs = e.ts;
      const ids = e.items.filter(c => c.dir === 'up').map(c => c.id || c.pat);
      const gate = gateFn ? P.runInPage(`idStarGate(${JSON.stringify(T)}, ${JSON.stringify(e.items.filter(c => c.dir === 'up'))}, "kr20")`) : null;
      ALL.push({ T, name, day, hm: hm(Math.round(mOf(e.ts))), ids, chop: r1(F && F.chop), adx: r1(F && F.adx), gap: r2(F && F.gap), vtr: r2(F && F.vtr), rng12: r1(F && F.rng12),
        e9: r1(L.e9), e20: r1(L.e20), vw: r1(L.vw), c: L.c, state: e.stateAt, trialHid: hidTs.has(e.ts),
        S: Object.fromEntries(Object.entries(SIDE).map(([k, f]) => [k, !!(F && f(F))])), R: { R1, R2, R3 }, gate,
        net60: r2(net60), flat, good: net60 == null ? null : net60 >= 1.0 });
    }
  }
}

/* ── 요약 ── */
const known = ALL.filter(r => r.good != null), flats = known.filter(r => r.flat), goods = known.filter(r => r.good);
const pct = (a, b) => b ? r1(a / b * 100) + '%' : '-';
const mean = a => a.length ? r2(a.reduce((s, x) => s + x, 0) / a.length) : null;
const FILT = { ...Object.fromEntries(Object.keys(SIDE).map(k => [k, r => r.S[k]])), CHOP_screen: r => r.trialHid, R1: r => r.R.R1, R2: r => r.R.R2, R3: r => r.R.R3,
  'S2∨R1': r => r.S.S2 || r.R.R1, 'S2∨R2': r => r.S.S2 || r.R.R2, 'S3∨R2': r => r.S.S3 || r.R.R2, GATE55: r => r.gate ? !r.gate.pass : true };
const LBL = { ...SIDE_LABEL, CHOP_screen: 'CHOP>61.8(화면 시험 필터 그대로)', R1: '30분 안 반복 억제', R2: 'EMA20 아래 다녀온 뒤에만', R3: '하루 3개까지', 'S2∨R1': 'CHOP ∨ 30분 반복', 'S2∨R2': 'CHOP ∨ EMA20 재무장', 'S3∨R2': 'EMA 간격 ∨ EMA20 재무장', GATE55: '55% 표시 기준(트랙 독립 적중률)' };
const rows = Object.entries(FILT).map(([k, f]) => {
  const rm = ALL.filter(f), kRm = known.filter(f), kKp = known.filter(r => !f(r));
  return { k, label: LBL[k], rmAll: pct(rm.length, ALL.length), flatRm: pct(flats.filter(f).length, flats.length), goodMiss: pct(goods.filter(f).length, goods.length),
    keptNet: mean(kKp.map(r => r.net60)), rmNet: mean(kRm.map(r => r.net60)), keptN: kKp.length, rmN: kRm.length };
});
const perCase = Object.keys(TICKERS).map(T => { const R = ALL.filter(r => r.T === T), K = R.filter(r => r.good != null);
  return { T, name: TICKERS[T], stars: R.length, known: K.length, flat: K.filter(r => r.flat).length, good: K.filter(r => r.good).length, net: mean(K.map(r => r.net60)),
    chopRm: R.filter(r => r.trialHid).length, flatChopRm: K.filter(r => r.flat && r.trialHid).length }; });

console.log(`표본: ${Object.keys(TICKERS).length}종목 × ${DAYS.length}일(종목별 첫날은 지표 준비용) · 위 방향 ⭐ 사건 ${ALL.length}개 · 60분 결과 확정 ${known.length}개(횡보 ${flats.length} · 유효 ${goods.length}) · 미확정 ${ALL.length - known.length}`);
console.log('\n[사례별]'); for (const c of perCase) console.log(`  ${c.T} ${c.name}: ⭐${c.stars} · 확정 ${c.known} · 횡보 ${c.flat} · 유효 ${c.good} · 60분 평균 ${c.net}% · CHOP 숨김 ${c.chopRm}(횡보 중 ${c.flatChopRm})`);
console.log('\n[필터별] 전체 제거율 / 횡보 별표 제거율 / 유효 신호 누락률 / 남긴 쪽 평균 · 지운 쪽 평균(60분 순손익)');
for (const r of rows) console.log(`  ${r.k.padEnd(12)} ${r.label.padEnd(26)} ${r.rmAll.padStart(6)} ${r.flatRm.padStart(6)} ${r.goodMiss.padStart(6)}   남김 ${r.keptNet}%(${r.keptN}) · 지움 ${r.rmNet}%(${r.rmN})`);
const z = ALL.filter(r => r.T === '229200.KS' && r.day === '2026-12-18');
console.log('\n[229200.KS 2026-12-18]'); for (const r of z) console.log(`  ${r.hm} ${r.ids.join('+')} CHOP ${r.chop} ADX ${r.adx} 간격 ${r.gap}% 거래량추세 ${r.vtr} · EMA9 ${r.e9} EMA20 ${r.e20} VWAP ${r.vw} · 숨김: ${['S2', 'S3', 'S4'].filter(k => r.S[k]).join(',') || '-'}${r.R.R1 ? ',R1' : ''}${r.R.R2 ? ',R2' : ''} · 60분 ${r.net60 == null ? '미확정' : r.net60 + '%'}${r.flat ? '(횡보)' : ''}`);
console.log('\n[연구 신호 55%↑(kr20) · RB1]'); for (const d of DAYS) if (d.rs.length || d.rb.length) console.log(`  ${d.T} ${d.day}: 🔬 ${d.rs.map(x => `${x.k} ${x.h}분 ${x.hit}% @${x.at.join(',')} → ${x.h}분 ${x.net.map(v => v == null ? '미확정' : v + '%').join(',')} · 60분 ${x.net60.map(v => v == null ? '미확정' : v + '%').join(',')}`).join(' / ') || '없음'} · RB1 ${d.rb.join(',') || '없음'} · 전날 국면 ${d.lv}`);
if (opt('--json')) fs.writeFileSync(opt('--json'), JSON.stringify({ gapQ20: GAPQ20, days: DAYS, perCase, filters: rows, stars: ALL }, null, 1));
