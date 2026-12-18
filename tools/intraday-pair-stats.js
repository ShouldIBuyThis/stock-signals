/**
 * §24 선진입 짝 비교 — 사전 등록 docs/2026-12-17-intraday-v3.md §24(CI 실행 전에 고정).
 * intraday-v3-lab.js --v31 --vwgc <파일> --pair <파일> 이 같은 재생에서 모은 골든크로스 사건(GCR · 그날 5분봉 참조 _B)과
 * 기존 기록(REC: ▲ 재돌파·⭐ 별표)을 넘겨 부른다. 사건 정의·비용은 랩 것을 그대로 받는다(재구현 없음). 이 파일은 짝짓기·집계만 한다.
 *
 * 질문: 같은 골든크로스 사건에서 '바로 진입(E)'이 '기존 확인 신호를 기다린 진입(W)'보다 같은 청산 시각에 더 버나?
 *   E = 골든크로스 확정봉 끝 + 지연 뒤 첫 5분봉 시가 · W = 60분 안 첫 확인 신호 확정봉 끝 + 지연 뒤 첫 5분봉 시가(확인 없으면 거래 안 함 = 0%)
 *   같은 봉에서 확인 신호가 함께 나오면 W = E(차이 0 — 기존 산식도 같은 때 들어감)
 *   청산 = 두 전략 같은 봉 종가(m120: E 진입 뒤 120분 봉 · cl: 그날 마지막 봉) · 비용 = 랩 netOf(cons)
 * 원장·화면 상수를 건드리지 않는다. 결과 = backtest/intraday-pair.json(연구 파일 · 화면이 읽지 않음).
 */
'use strict';
module.exports = function run(L){
  const { GCR, REC, BASES, CATF, CATX, dedup, rnd, netOf, boot, SIDEX, SIDEXV, GAPQ20 } = L;
  const TR = { kr20: { mk: 'kr', d: 20 }, kr5: { mk: 'kr', d: 5 }, us0: { mk: 'us', d: 0 } };
  /* 표본(§22-4와 같은 정의) */
  const SETS = {
    dev: r => r.per === 'dev' && !r.case && !r.etf, ind: r => r.per === 'ind' && !r.case && !r.etf,
    all: r => r.per !== 'new' && !r.case && !r.etf, allC: r => r.per !== 'new' && !r.etf, noAhn: r => r.per !== 'new' && !r.etf && r.t !== '053800.KQ',
  };
  /* 조합(§22 정의 그대로) */
  const G1 = g => g.G.below, S = g => !!g.G.held, V = g => g.F.vtr != null && g.F.vtr >= 1, RM = g => g.G.room != null && g.G.room >= 0.5;
  const CB = L.CBX || {   // L.CBX: 다른 연구(§26)가 자기 조합으로 같은 짝 비교를 부를 때 { 키: [이름, 함수] }
    'B+V': ['15분 지지 + VWAP 아래 골든크로스 + 거래량 회복(kr20 선정)', g => G1(g) && S(g) && V(g)],
    'G1+RM': ['VWAP 아래 골든크로스 + VWAP까지 0.5%↑(kr5 선정)', g => G1(g) && RM(g)],
    B: ['15분 지지 + VWAP 아래 골든크로스(사용자 조합)', g => G1(g) && S(g)],
    G1: ['VWAP 아래 골든크로스 전부', G1],
  };
  /* 확인 신호: 종목·날짜마다 시각 목록 */
  const rb1 = r => BASES.rb && BASES.rb(r) && CATX['30분 추세 위'](r) && CATF['직전 12봉 고가 돌파'](r) && CATX['VWAP 위'](r);
  const CFM = {};
  for (const r of REC){ const k = r.t + '|' + r.day, z = CFM[k] || (CFM[k] = { rb: [], rb1: [], star: [] });
    if (BASES.rb && BASES.rb(r)){ z.rb.push(r.ts); if (rb1(r)) z.rb1.push(r.ts); } else if (BASES.star(r)) z.star.push(r.ts); }
  const WIN = 3600, CONF = { any: '▲·⭐·VWAP 회복 중 가장 이른 것', rb: '▲ 기존 5분 재돌파', rb1: '▲ RB1 개선 재돌파', star: '⭐ 상승 별표', rc: 'VWAP 회복(종가 > VWAP)' };
  const NONE = { rb: [], rb1: [], star: [] };
  const firstIn = (arr, g) => { let b = null; for (const ts of arr) if (ts >= g.ts && ts <= g.ts + WIN && (b == null || ts < b)) b = ts; return b; };
  function confTs(g, c){
    const z = CFM[g.t + '|' + g.day] || NONE;
    if (c === 'rc') return g.RC && g.RC.ts > g.ts && g.RC.ts <= g.ts + WIN ? g.RC.ts : null;
    if (c === 'any'){ const xs = [firstIn(z.rb, g), firstIn(z.star, g), confTs(g, 'rc')].filter(v => v != null); return xs.length ? Math.min(...xs) : null; }
    return firstIn(z[c], g);
  }
  const kAt = (B, ts) => B.findIndex(b => b[0] >= ts);
  const EX = { m120: 24, cl: null };
  function one(g, d, c, ex){
    const B = g._B; if (!B) return null;
    const kE = kAt(B, g.ts + 300 + d * 60); if (kE < 0) return null;
    const kX = ex === 'cl' ? B.length - 1 : kE + EX[ex] - 1; if (kX >= B.length || kX < kE) return null;
    const pE = B[kE][1], pX = B[kX][4], e = netOf(g.t, pE, pX, 'cons'); if (e == null) return null;
    let mn = Infinity; for (let i = kE; i <= kX; i++) mn = Math.min(mn, B[i][3]);
    const r = { day: g.day, t: g.t, e, eUp: pX > pE, w: 0, conf: false, diff: null, gap: null, maePre: null, mae: (mn / pE - 1) * 100 };
    const cts = confTs(g, c);
    if (cts != null){ const kC = kAt(B, cts + 300 + d * 60);
      if (kC >= 0 && kC <= kX){ const pC = B[kC][1], w = netOf(g.t, pC, pX, 'cons');
        if (w != null){ let m2 = Infinity; for (let i = kE; i < kC; i++) m2 = Math.min(m2, B[i][3]);
          Object.assign(r, { w, conf: true, diff: e - w, gap: (pC / pE - 1) * 100, maePre: isFinite(m2) ? (m2 / pE - 1) * 100 : 0, wUp: pX > pC }); } } }
    return r;
  }
  const mean = a => a.length ? a.reduce((s, x) => s + x, 0) / a.length : null;
  const med = a => { if (!a.length) return null; const s = a.slice().sort((x, y) => x - y); return s[s.length >> 1]; };
  const pct = (a, n) => n ? rnd(a / n * 100, 1) : null;
  const ciOf = (rows, f) => { const gm = new Map(); for (const r of rows){ const v = f(r); if (v == null) continue; const x = gm.get(r.day) || [0, 0]; x[0] += v; x[1]++; gm.set(r.day, x); } const b = boot([...gm.values()]); return b ? [rnd(b.lo), rnd(b.hi)] : null; };
  function agg(rows, withCI){
    if (!rows.length) return { n: 0 };
    const C = rows.filter(r => r.conf), U = rows.filter(r => !r.conf), E = mean(rows.map(r => r.e)), W = mean(rows.map(r => r.w));
    const o = { n: rows.length, days: new Set(rows.map(r => r.day)).size, tks: new Set(rows.map(r => r.t)).size, nC: C.length, nU: U.length, conf: pct(C.length, rows.length),
      E: rnd(E), Ehit: pct(rows.filter(r => r.e > 0).length, rows.length), Eup: pct(rows.filter(r => r.eUp).length, rows.length), Emae: rnd(mean(rows.map(r => r.mae))),
      W: rnd(W), Wc: rnd(mean(C.map(r => r.w))), Wchit: pct(C.filter(r => r.w > 0).length, C.length), Wcup: pct(C.filter(r => r.wUp).length, C.length),
      D: rnd(E - W), Dc: rnd(mean(C.map(r => r.diff))), DcMed: rnd(med(C.map(r => r.diff))), DcPos: pct(C.filter(r => r.diff > 0).length, C.length),
      gap: rnd(mean(C.map(r => r.gap))), gapMed: rnd(med(C.map(r => r.gap))), maePre: rnd(mean(C.map(r => r.maePre))),
      Ec: rnd(mean(C.map(r => r.e))), Eu: rnd(mean(U.map(r => r.e))), Euhit: pct(U.filter(r => r.e > 0).length, U.length) };
    if (withCI){ o.ciD = ciOf(rows, r => r.e - r.w); o.ciE = ciOf(rows, r => r.e); }
    return o;
  }
  /* 칸: 조합 × 표본 × 트랙 × 확인 신호 × 청산 */
  const PAIR = {};
  for (const [ck, [, f]] of Object.entries(CB)) for (const [tk, T] of Object.entries(TR)) for (const sk of Object.keys(SETS)){
    const R = dedup(GCR.filter(g => g.mk === T.mk && SETS[sk](g) && f(g)));
    for (const c of Object.keys(CONF)) for (const ex of Object.keys(EX)){
      const withCI = ['dev', 'ind', 'all'].includes(sk) && ['any', 'rb', 'star', 'rc'].includes(c);
      PAIR[[ck, sk, tk, c, ex].join('|')] = agg(R.map(g => one(g, T.d, c, ex)).filter(Boolean), withCI); } }
  /* 판정(§24-3 사전 고정) — 확인 신호 any */
  const VERD = {};
  const VL = L.CBX ? Object.keys(CB).flatMap(ck => Object.keys(TR).map(tk => [ck, tk])) : [['B+V', 'kr20'], ['G1+RM', 'kr5'], ['B', 'kr20'], ['B', 'kr5'], ['B', 'us0'], ['G1', 'kr20'], ['G1', 'kr5'], ['G1', 'us0'], ['B+V', 'kr5'], ['G1+RM', 'kr20']];
  for (const [ck, tk] of VL) for (const ex of Object.keys(EX)){
    const dv = PAIR[[ck, 'dev', tk, 'any', ex].join('|')], iv = PAIR[[ck, 'ind', tk, 'any', ex].join('|')], why = [];
    if (!(dv.n && dv.D > 0)) why.push(`개발 D ${dv.n ? dv.D : '표본 없음'} ≤ 0`);
    if (!(iv.n && iv.D > 0)) why.push(`독립 D ${iv.n ? iv.D : '표본 없음'} ≤ 0`);
    if (!(iv.ciD && iv.ciD[0] > 0)) why.push(`독립 95% 하한 ${iv.ciD ? iv.ciD[0] : '없음'} ≤ 0`);
    if (!(iv.n >= 30)) why.push(`독립 사건 ${iv.n || 0} < 30`);
    const improve = !why.length, profit = improve && iv.E > 0;
    VERD[ck + '|' + tk + '|' + ex] = { primary: !L.CBX && ((ck === 'B+V' && tk === 'kr20') || (ck === 'G1+RM' && tk === 'kr5')), improve, profit, why: improve && !profit ? [`독립 E 평균 ${iv.E}% ≤ 0 — 덜 잃음`] : why }; }
  return { meta: { prereg: 'docs/2026-12-17-intraday-v3.md §24', generated: new Date().toISOString(), tracks: TR, win: WIN, exits: { m120: 'E 진입 뒤 120분 봉 종가(두 전략 같은 봉)', cl: '그날 마지막 봉 종가' },
      conf: CONF, combos: Object.fromEntries(Object.entries(CB).map(([k, [nm]]) => [k, nm])), sets: Object.keys(SETS), gapQ20: GAPQ20,
      rule: '개선 = 개발·독립 D>0 ∧ 독립 날짜 묶음 부트스트랩 95% 하한>0 ∧ 독립 사건≥30 · 수익 = 개선 ∧ 독립 E 평균>0 · 다중 비교 보정 없음',
      note: 'D = 사건당(E − W), 60분 안 확인이 없으면 W = 0(거래 안 함) · Dc = 확인된 짝의 차이 · gap = W 진입가 ÷ E 진입가 − 1(%) · Eu = 확인이 안 온 사건의 E(헛진입)' },
    pair: PAIR, verdict: VERD, sidex: SIDEX, sidexVerdict: SIDEXV };
};
