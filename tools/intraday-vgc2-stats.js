/**
 * §26 VWAP 아래 골크 선반등 — 사전 등록 docs/2026-12-17-intraday-v3.md §26(CI 실행 전에 고정).
 * intraday-v3-lab.js --v31 --vwgc <f> --vgc2 <out> 이 같은 재생에서 모은 골든크로스 사건(GCR · X2 필드)과 기존 기록(REC)을 넘겨 부른다.
 * 사건·특징은 랩이 화면 idMtf()를 그대로 돌려 만든 값만 쓴다(재구현 없음). 이 파일은 조합·집계·사전 규칙 판정만 한다.
 *
 * 핵심 산식(CORE) = 5분 EMA9가 EMA20을 아래→위로(장 시작 30분 뒤) ∧ 그 봉에서 EMA9·EMA20 둘 다 VWAP 아래 ∧ 15분 지지(held) ∧ 30분 이평 상승(T2)
 *   화면의 '30분 추세 위'는 30분 종가 > VWAP를 요구해 'VWAP 아래' 전제와 부딪혀서 참고(CORE_TS)로만 본다(§26-2).
 * 추가 조건 9개는 CORE에 하나·둘씩 더해 비교. 트랙(kr20·kr5·us0)마다 따로 고르고 숫자를 섞지 않는다.
 * 원장·화면 상수를 건드리지 않는다. 결과 = backtest/intraday-vgc2.json(연구 파일 · 화면 반영은 §26-5 규칙을 통과한 조합만 생성기로).
 */
'use strict';
module.exports = function run(L){
  const { GCR, REC, stats, dedup, HK, rnd, BASES, CATF, CATX, REG, boot, netOf, CASES } = L;
  const TR = { kr20: { mk: 'kr', d: 20 }, kr5: { mk: 'kr', d: 5 }, us0: { mk: 'us', d: 0 } };
  const hzi = h => HK.indexOf(h);
  /* 표본(§22-4와 같은 정의): 기본은 사례 3종목(안랩·예스티·하나마이크론)과 ETF 제외 */
  const SETS = {
    dev: r => r.per === 'dev' && !r.case && !r.etf, ind: r => r.per === 'ind' && !r.case && !r.etf,
    all: r => r.per !== 'new' && !r.case && !r.etf, allC: r => r.per !== 'new' && !r.etf, noAhn: r => r.per !== 'new' && !r.etf && r.t !== '053800.KQ',
  };
  const SET_NM = { dev: '개발(~11-09)', ind: '독립 검증(11-10~12-16)', all: '개발+독립', allC: '사례 3종목 포함', noAhn: '안랩만 제외(예스티·하나 포함)' };
  /* 간격 확대 기준 = 개발 구간 골든크로스(시장별) EMA9−EMA20 간격 3봉 변화의 중앙값 — 독립 구간을 보지 않고 정한다 */
  const med = a => { const s = a.filter(x => x != null && isFinite(x)).sort((x, y) => x - y); return s.length ? s[s.length >> 1] : null; };
  const ALN = { kr: med(GCR.filter(g => g.X2 && g.mk === 'kr' && SETS.dev(g)).map(g => g.X2.align)), us: med(GCR.filter(g => g.X2 && g.mk === 'us' && SETS.dev(g)).map(g => g.X2.align)) };
  /* 조건 */
  const MB = g => !!(g.X2 && g.X2.maB), S = g => !!g.G.held, T = g => g.X2.t2 === true, TS = g => g.F.T === 'up';   // T = §26 30분 이평 상승(주) · TS = 화면 '30분 추세 위'(VWAP 위 조건 포함 · 참고)
  const X = {
    SA: { nm: 'EMA9 상승 기울기·가속', def: 'EMA9 3봉 기울기 > 0 ∧ 가속(기울기 − 3봉 전 기울기) > 0', f: g => g.X2.s9 != null && g.X2.s9 > 0 && g.X2.acc != null && g.X2.acc > 0 },
    SP: { nm: 'EMA9·EMA20 간격 확대', def: '간격(EMA9−EMA20)/종가 3봉 변화 ≥ 개발 구간 골든크로스 중앙값(시장별)', f: g => g.X2.align != null && ALN[g.mk] != null && g.X2.align >= ALN[g.mk] },
    V: { nm: '거래량 증가', def: '최근 6봉 평균 거래량 ≥ 그 전 20봉 평균(§22 V)', f: g => g.F.vtr != null && g.F.vtr >= 1 },
    HL: { nm: '직전 저점보다 높은 저점', def: '최근 6봉 최저 > 그 전 12봉 최저(§22 HL)', f: g => !!g.G.hl },
    D: { nm: '일봉 상승 추세', def: '전 거래일 종가 > 20일선 ∧ 20일선 > 5거래일 전(원장 hist · §22 D)', f: g => g.G.dUp === true },
    PB: { nm: '급등 후 눌림', def: '최근 10거래일 최고 종가 ≥ 그 앞 20거래일 최저 × 1.15 ∧ 전 거래일 종가 = 그 최고의 85~97%(원장 hist)', f: g => g.X2.pb === true },
    RM: { nm: 'VWAP까지 여유', def: '(VWAP − 종가) ÷ 종가 ≥ 0.5%(§22 RM)', f: g => g.G.room != null && g.G.room >= 0.5 },
    NC: { nm: '횡보장 아님', def: 'CHOP14 ≤ 61.8(§22 NC)', f: g => g.F.chop != null && g.F.chop <= 61.8 },
    NR: { nm: '반복 골든크로스 아님', def: '그날 앞선 골든크로스가 없거나 60분 넘게 지남', f: g => g.X2.rep == null || g.X2.rep > 60 },
  };
  const XK = Object.keys(X);
  /* §28 새 지표 6종(L.V3일 때만 · 사전 등록 docs §28-2 · 임계값 고정) — 시간대는 방향 가설이 없어 오전·오후 둘 다 */
  const NX = L.V3 ? {
    RL: { nm: '시장 대비 상대 강도', def: '당일 수익률 − 같은 시각 지수 ETF 당일 수익률 > 0(코스닥 229200.KS · 코스피 069500.KS · 미장 SPY · 지수 자료 없으면 미충족)', f: g => g.X2.rl != null && g.X2.rl > 0 },
    SL: { nm: '20EMA 상승 기울기', def: '5분 EMA20 > 3봉 전 EMA20(§22 SL)', f: g => !!g.G.sl20 },
    AD: { nm: 'ADX 추세 있음', def: 'ADX(14) ≥ 20(기존 횡보 판정 S1의 반대)', f: g => g.F.adx != null && g.F.adx >= 20 },
    OG: { nm: '시가 갭 하락 아님', def: '당일 첫 5분봉 시가 ≥ 전일 종가', f: g => g.X2.og != null && g.X2.og >= 0 },
    TA: { nm: '오전', def: '국장 12:00 전 · 미장 12:30 전(랩 기존 오전 정의)', f: g => g.F.m != null && g.F.m < (g.mk === 'kr' ? 720 : 750) },
    TP: { nm: '오후', def: '국장 12:00 이후 · 미장 12:30 이후', f: g => g.F.m != null && g.F.m >= (g.mk === 'kr' ? 720 : 750) },
    RR: { nm: '위 저항까지 여유', def: '(당일 고가 − 종가) ÷ 종가 ≥ 1.0%(§22 RS)', f: g => g.G.resP != null && g.G.resP >= 1.0 },
  } : {};
  const NK = Object.keys(NX);
  const and = (...fs) => g => fs.every(f => f(g));
  const CB = {}, put = (k, nm, f, kind, parts) => { CB[k] = { nm, f, kind, parts }; };
  const CORE = and(MB, S, T);
  put('C0', '골든크로스 + 두 이평 VWAP 아래', MB, 'dec', ['MB']);
  if (!L.V3){
  put('C0+S', '골든크로스 + 두 이평 VWAP 아래 + 15분 지지', and(MB, S), 'dec', ['MB', 'S']);
  put('C0+T', '골든크로스 + 두 이평 VWAP 아래 + 30분 이평 상승', and(MB, T), 'dec', ['MB', 'T']);
  put('CORE_TS', '참고: 두 이평 VWAP 아래 + 15분 지지 + 화면 30분 추세 위(30분 종가 VWAP 위 포함)', and(MB, S, TS), 'dec', ['MB', 'S', 'TS']);
  put('CORE', '핵심: 골든크로스 + 두 이평 VWAP 아래 + 15분 지지 + 30분 이평 상승', CORE, 'cand', ['MB', 'S', 'T']);
  for (const x of XK) put('CORE+' + x, '핵심 + ' + X[x].nm, and(CORE, X[x].f), 'cand', ['MB', 'S', 'T', x]);
  for (let i = 0; i < XK.length; i++) for (let j = i + 1; j < XK.length; j++){ const a = XK[i], b = XK[j]; put(`CORE+${a}+${b}`, `핵심 + ${X[a].nm} + ${X[b].nm}`, and(CORE, X[a].f, X[b].f), 'cand', ['MB', 'S', 'T', a, b]); }
  /* 비교(§26-4): §22 정의 · VWAP 위 진입 */
  put('G1', '§22 VWAP 아래 골든크로스(종가 기준)', g => g.G.below, 'cmp', []);
  put('B', '§22 15분 지지 + VWAP 아래 골든크로스', g => g.G.below && S(g), 'cmp', []);
  put('GA', 'VWAP 위 골든크로스', g => !g.G.below && g.G.vw != null, 'cmp', []);
  put('GA+T', 'VWAP 위 골든크로스 + 30분 이평 상승', g => !g.G.below && g.G.vw != null && T(g), 'cmp', []);
  } else {   // §28: 핵심은 참고(이미 §27에서 판정) · 후보 = 핵심 + 새 지표 1개 / + 새 지표 1개 + §26 조건 1개 / + 새 지표 2개(오전+오후 제외)
    put('CORE', '핵심: 골든크로스 + 두 이평 VWAP 아래 + 15분 지지 + 30분 이평 상승', CORE, 'ref', ['MB', 'S', 'T']);
    for (const n of NK) put('CORE+' + n, '핵심 + ' + NX[n].nm, and(CORE, NX[n].f), 'cand', ['MB', 'S', 'T', n]);
    for (const n of NK) for (const x of XK) put(`CORE+${n}+${x}`, `핵심 + ${NX[n].nm} + ${X[x].nm}`, and(CORE, NX[n].f, X[x].f), 'cand', ['MB', 'S', 'T', n, x]);
    for (let i = 0; i < NK.length; i++) for (let j = i + 1; j < NK.length; j++){ const a = NK[i], b = NK[j]; if (a === 'TA' && b === 'TP') continue;
      put(`CORE+${a}+${b}`, `핵심 + ${NX[a].nm} + ${NX[b].nm}`, and(CORE, NX[a].f, NX[b].f), 'cand', ['MB', 'S', 'T', a, b]); }
  }
  const has2 = g => !!g.X2;
  const pick = (f, sk, mk) => dedup(GCR.filter(g => has2(g) && g.mk === mk && SETS[sk](g) && f(g)));

  /* 한 칸 = 기존 stats()(적중 = 비용 전 상승 · net = 비용 뒤 평균) + VWAP 회복률 · 한 종목 쏠림 */
  function cell(recs, d, h, o = {}){
    const s = stats(recs, d, h, o); if (!s.n) return { n: 0 };
    const i = hzi(h); let rc = 0, rn = 0; const tk = {};
    for (const r of recs){ const q = r.O && r.O[d]; if (!q || q.ex[i] == null) continue; rn++; tk[r.t] = (tk[r.t] || 0) + 1;
      if (r.G && r.G.vw != null && q.hi && q.hi[i] != null && q.hi[i] >= r.G.vw) rc++; }
    const top = Object.entries(tk).sort((a, b) => b[1] - a[1])[0];
    return { n: s.n, days: s.days, tks: s.tks, hit: s.hit, hitLo: s.hitLo, net: s.net, mean: s.mean, med: s.med, mae: s.mae, mae10: s.mae10, ci: s.ci,
      rec: rn ? rnd(rc / rn * 100, 1) : null, top: top ? rnd(top[1] / rn * 100, 1) : null, topT: top ? top[0] : null };
  }
  const rowOf = (recs, d) => Object.fromEntries(HK.map(h => [h, cell(recs, d, h)]));

  /* 1) 조합 × 표본 × 트랙 × 보유 시간(30분 안 연속 골든크로스는 첫 번째만) */
  const cells = {};
  for (const [ck, C] of Object.entries(CB)){ cells[ck] = {};
    for (const sk of Object.keys(SETS)) for (const [tk, T0] of Object.entries(TR)) cells[ck][sk + '|' + tk] = rowOf(pick(C.f, sk, T0.mk), T0.d); }

  /* 2) 기존 신호 비교 — ⭐ 별표 · ▲ 재돌파 · RB1 · VWAP 회복까지 기다린 진입(핵심 사건) */
  const rb1 = r => BASES.rb && BASES.rb(r) && CATX['30분 추세 위'](r) && CATF['직전 12봉 고가 돌파'](r) && CATX['VWAP 위'](r);
  const CMP = L.V3 ? {} : { star: ['⭐ 기존 상승 별표', BASES.star], rb: ['▲ 기존 5분 재돌파', BASES.rb || (() => false)], rb1: ['▲ RB1 개선 재돌파', rb1] };
  const cmp = {};
  for (const [k, [nm, f]] of Object.entries(CMP)) for (const sk of ['dev', 'ind', 'all']) for (const [tk, T0] of Object.entries(TR)){
    const R = dedup(REC.filter(r => r.mk === T0.mk && SETS[sk](r) && f(r))); cmp[k + '|' + sk + '|' + tk] = rowOf(R, T0.d); }
  const wait = {};
  for (const sk of L.V3 ? [] : ['dev', 'ind', 'all']) for (const [tk, T0] of Object.entries(TR)){
    const R = pick(CORE, sk, T0.mk), W = R.filter(g => g.RC).map(g => ({ ...g, O: g.RC.O, ts: g.RC.ts }));
    const px = R.filter(g => g.RC && g.O[T0.d] && g.RC.O[T0.d]).map(g => (g.RC.O[T0.d].p0 / g.O[T0.d].p0 - 1) * 100);
    wait[sk + '|' + tk] = { n: R.length, reclaim: R.length ? rnd(W.length / R.length * 100, 1) : null, entryGap: px.length ? rnd(px.reduce((a, b) => a + b, 0) / px.length) : null, entryGapMed: rnd(med(px)), rows: rowOf(W, T0.d) }; }

  /* 3) 조건 하나 더한 효과 — 남긴(CORE∧X) vs 지운(CORE∧¬X) 표본(§3 '지워지는 표본의 성적') */
  const incr = {};
  const IX = L.V3 ? NX : X;
  for (const x of Object.keys(IX)) for (const sk of ['dev', 'ind', 'all']) for (const [tk, T0] of Object.entries(TR)){
    const keep = pick(and(CORE, IX[x].f), sk, T0.mk), drop = pick(and(CORE, g => !IX[x].f(g)), sk, T0.mk);
    incr[x + '|' + sk + '|' + tk] = Object.fromEntries(HK.map(h => { const a = cell(keep, T0.d, h), b = cell(drop, T0.d, h); return [h, { keep: [a.n, a.hit, a.net], drop: [b.n, b.hit, b.net] }]; })); }

  /* 4) 시장 상태(전날 국면 — 기존 분류 그대로) */
  const reg = {};
  for (const ck of L.V3 ? [] : ['C0', 'CORE', 'G1', 'GA']) for (const [rn, rf] of Object.entries(REG)) for (const sk of ['all', 'ind']) for (const [tk, T0] of Object.entries(TR))
    reg[ck + '|' + rn + '|' + sk + '|' + tk] = rowOf(pick(and(CB[ck].f, rf), sk, T0.mk), T0.d);

  /* 5) 선정·적용 판정(§26-5 사전 등록) — 트랙마다 따로 */
  const okDev = c => c && c.n >= 30 && (c.days || 0) >= 5 && c.hit >= 55 && c.net > 0;
  const okInd = c => c && c.n >= 30 && (c.days || 0) >= 5 && c.hit >= 55 && c.net > 0;
  const sel = {}, CAND = Object.keys(CB).filter(k => CB[k].kind === 'cand');
  for (const [tk, T0] of Object.entries(TR)){
    const pass = [], devOnly = [], tried = [];
    for (const ck of CAND) for (const h of HK){
      const dv = cells[ck]['dev|' + tk][h], iv = cells[ck]['ind|' + tk][h];
      if (!okDev(dv)) continue;
      const why = [];
      if (!okInd(iv)) why.push(`독립 ${iv && iv.n ? `${iv.n}건 · ${iv.days}일 · 적중 ${iv.hit}% · 비용 뒤 ${iv.net}%` : '표본 없음'} — 독립 기준(30건·5일·55%·비용 뒤 > 0) 미달`);
      const al = cells[ck]['all|' + tk][h]; if (!(al && al.n >= 50)) why.push(`전체 ${al ? al.n : 0}건 < 50(§5-1 사용 가능 등급)`);
      const na = cells[ck]['noAhn|' + tk][h]; if (!(na && na.n && na.hit >= 55 && na.net > 0)) why.push(`안랩 제외 ${na && na.n ? `적중 ${na.hit}% · 비용 뒤 ${na.net}%` : '표본 없음'} — 유지 실패`);
      /* 한 종목 쏠림: 독립 표본 최다 종목 비중 ≤ 25% ∧ 그 종목을 빼도 55%·비용 뒤 > 0 */
      let topEx = null;
      if (iv && iv.n){ const R = pick(CB[ck].f, 'ind', T0.mk).filter(g => g.t !== iv.topT); topEx = cell(R, T0.d, h);
        if (!(iv.top <= 25)) why.push(`독립 최다 종목 ${iv.topT} 비중 ${iv.top}% > 25%`);
        if (!(topEx.n && topEx.hit >= 55 && topEx.net > 0)) why.push(`최다 종목 ${iv.topT} 빼면 ${topEx.n ? `적중 ${topEx.hit}% · 비용 뒤 ${topEx.net}%` : '표본 없음'}`); }
      /* 고원: 이웃 보유 시간 중 하나 이상이 독립 적중 ≥ 52% */
      const nb = [HK[hzi(h) - 1], HK[hzi(h) + 1]].filter(Boolean).map(x => cells[ck]['ind|' + tk][x]);
      if (!nb.some(c => c && c.n && c.hit >= 52)) why.push(`이웃 보유 시간 독립 적중 ${nb.map(c => c && c.n ? c.hit : '-').join('·')}% — 고원 아님`);
      /* 지워지는 표본: 핵심에 더한 조건이 실제로 지는 표본을 지웠나(개발·독립 둘 다 지운 쪽 비용 뒤 < 남긴 쪽) */
      if (ck !== 'CORE') for (const sk of ['dev', 'ind']){
        const kept = cells[ck][sk + '|' + tk][h], dr = cell(pick(and(CORE, g => !CB[ck].f(g)), sk, T0.mk), T0.d, h);
        if (dr.n && !(dr.net < kept.net)) why.push(`${SET_NM[sk]} 지운 표본 비용 뒤 ${dr.net}% ≥ 남긴 ${kept.net}%`); }
      const row = { ck, h, nC: CB[ck].parts.length, dev: [dv.n, dv.days, dv.hit, dv.net], ind: iv && iv.n ? [iv.n, iv.days, iv.hit, iv.net] : null, all: al && al.n ? [al.n, al.hit, al.net] : null,
        noAhn: na && na.n ? [na.n, na.hit, na.net] : null, top: iv ? [iv.topT, iv.top] : null, topEx: topEx && topEx.n ? [topEx.n, topEx.hit, topEx.net] : null, why };
      (why.length ? devOnly : pass).push(row); tried.push(ck + '@' + h); }
    /* 통과 여럿이면: 조건 수 적은 것 → 독립 사건 많은 것 → 독립 비용 뒤 높은 것 */
    pass.sort((a, b) => a.nC - b.nC || b.ind[0] - a.ind[0] || b.ind[3] - a.ind[3]);
    const ch = pass[0] || null;
    let chosen = null;
    if (ch){ const iv = cells[ch.ck]['ind|' + tk][ch.h], R = pick(CB[ch.ck].f, 'ind', T0.mk), b = cell(R, T0.d, ch.h, { boot: true });
      chosen = { ck: ch.ck, nm: CB[ch.ck].nm, parts: CB[ch.ck].parts, h: ch.h, dev: cells[ch.ck]['dev|' + tk][ch.h], ind: iv, all: cells[ch.ck]['all|' + tk][ch.h], noAhn: cells[ch.ck]['noAhn|' + tk][ch.h],
        ci: b.ci || null, verified: !!(b.ci && b.ci[0] > 0) }; }
    sel[tk] = { chosen, pass, nPass: pass.length, devPassIndFail: devOnly.sort((a, b) => (b.ind ? b.ind[2] : 0) - (a.ind ? a.ind[2] : 0)).slice(0, 40), nDevPass: tried.length, tests: CAND.length * HK.length };
  }

  /* 6) 진입 시점 — 같은 골든크로스에서 바로 진입 vs 60분 안 기존 확인(▲·⭐·VWAP 회복) 대기 · §24 짝 비교 모듈 그대로 */
  const CBX = L.V3 ? {} : { CORE: [CB.CORE.nm, g => has2(g) && CORE(g)], C0: [CB.C0.nm, g => has2(g) && MB(g)] };   // §28은 통과 조합만(핵심·C0은 §27에 있음)
  for (const tk of Object.keys(TR)){ const c = sel[tk].chosen; if (c && !CBX[c.ck]) CBX[c.ck] = [c.nm, g => has2(g) && CB[c.ck].f(g)]; }
  const timing = L.pairStats && Object.keys(CBX).length ? L.pairStats({ GCR, REC, BASES, CATF, CATX, dedup, rnd, netOf, boot, SIDEX: null, SIDEXV: null, GAPQ20: null, CBX }) : null;

  /* 7) 사례 3종목(독립·보류 구간) — 핵심 조건 충족 여부와 지연별 결과 */
  const cases = GCR.filter(g => has2(g) && CASES.includes(g.t) && (g.per === 'ind' || g.per === 'new')).map(g => ({ t: g.t, day: g.day, m: g.F.m, c: g.G.c, vw: rnd(g.G.vw, 2), e9: rnd(g.X2.e9, 2), e20: rnd(g.X2.e20, 2),
    MB: MB(g), S: S(g), T2: g.X2.t2, TS: g.F.T, c30vw: g.X2.c30vw, CORE: CORE(g), x: XK.filter(x => X[x].f(g)), rep: g.X2.rep, ...(L.V3 ? { nx: NK.filter(n => NX[n].f(g)), og: g.X2.og, rl: g.X2.rl, adx: rnd(g.F.adx, 1), resP: rnd(g.G.resP, 2), sl20: !!g.G.sl20 } : {}),
    out: Object.fromEntries([0, 5, 20].map(d => { const o = g.O[d]; return [d, o ? { p0: o.p0, m30: o.ex[2] == null ? null : rnd((o.ex[2] / o.p0 - 1) * 100, 2), m60: o.ex[3] == null ? null : rnd((o.ex[3] / o.p0 - 1) * 100, 2), cl: rnd((o.ex[5] / o.p0 - 1) * 100, 2) } : null]; })) }));

  /* 8) 빈도 — 종목·날당 핵심 사건 수(반복 제거 전/후) */
  const freq = {};
  for (const ck of L.V3 ? [] : ['C0', 'CORE']) for (const mk of ['kr', 'us']){
    const R = GCR.filter(g => has2(g) && g.mk === mk && SETS.all(g) && CB[ck].f(g)), D = dedup(R), cnt = new Map(); for (const g of R) cnt.set(g.t + g.day, (cnt.get(g.t + g.day) || 0) + 1);
    const vs = [...cnt.values()]; freq[ck + '|' + mk] = { raw: R.length, dedup: D.length, tdays: cnt.size, perDay: vs.length ? rnd(R.length / vs.length, 2) : null, ge2: vs.length ? rnd(vs.filter(v => v >= 2).length / vs.length * 100, 1) : null }; }

  return { meta: { prereg: 'docs/2026-12-17-intraday-v3.md ' + (L.V3 ? '§28' : '§26'), generated: new Date().toISOString(), sets: SET_NM, tracks: TR, hk: HK, alignMed: { kr: rnd(ALN.kr, 4), us: rnd(ALN.us, 4) },
      conds: Object.fromEntries(XK.map(x => [x, { nm: X[x].nm, def: X[x].def }])), ...(L.V3 ? { newConds: Object.fromEntries(NK.map(n => [n, { nm: NX[n].nm, def: NX[n].def }])) } : {}), combos: Object.fromEntries(Object.entries(CB).map(([k, c]) => [k, { nm: c.nm, kind: c.kind, parts: c.parts }])),
      rule: '개발(30건·5일·적중≥55%·비용 뒤>0) → 독립(같은 기준) ∧ 전체≥50건 ∧ 안랩 제외 유지 ∧ 독립 최다 종목 ≤25%·빼도 유지 ∧ 이웃 보유 시간 독립≥52% ∧ (추가 조건이면) 지운 표본이 개발·독립 둘 다 더 나쁨 · 다중 비교 보정 없음',
      gcs: GCR.filter(has2).length },
    cells, cmp, wait, incr, reg, sel, timing, cases, freq };
};
