/**
 * §22 VWAP 아래 골든크로스 선진입 연구 — 통계·선정(사전 등록 docs/2026-12-17-intraday-v3.md §22).
 * intraday-v3-lab.js --v31 --vwgc <파일> 이 재생 루프에서 모은 골든크로스 사건(GCR)과 기존 기록(REC·BASE)을 넘겨 부른다.
 * 산식·사건 정의는 랩이 화면 idMtf()를 그대로 돌려 만든 값만 쓴다(재구현 없음). 이 파일은 집계만 한다.
 * 원장·화면 상수를 건드리지 않는다. 결과 = backtest/intraday-vwgc.json(연구 파일 · 화면이 읽지 않음).
 */
'use strict';
module.exports = function run(L){
  const { GCR, REC, BASE, stats, dedup, baseBy, baseAll, HK, rnd, BASES, CATF, CATX, CASES, REG } = L;
  const TR = { kr20: { mk: 'kr', d: 20 }, kr5: { mk: 'kr', d: 5 }, us0: { mk: 'us', d: 0 }, kr0: { mk: 'kr', d: 0 } };
  const MAIN = ['kr20', 'kr5', 'us0'];                       // 화면에 쓸 수 있는 트랙(kr0은 참고)
  const hzi = h => HK.indexOf(h);
  /* 표본(§22-4): 개발 dev · 독립 ind · 2차 종목 s2 · 전체 all — 기본은 사례 3종목(안랩·예스티·하나마이크론)과 ETF 제외 */
  const SETS = {
    dev: r => r.per === 'dev' && !r.case && !r.etf, ind: r => r.per === 'ind' && !r.case && !r.etf, s2: r => r.stage === 2 && !r.case && !r.etf,
    all: r => r.per !== 'new' && !r.case && !r.etf, allC: r => r.per !== 'new' && !r.etf, noAhn: r => r.per !== 'new' && !r.etf && r.t !== '053800.KQ',
    etf: r => r.per !== 'new' && r.etf,
  };
  const SET_NM = { dev: '개발(~11-09)', ind: '독립 검증(11-10~12-16)', s2: '독립 · 2차 종목만', all: '개발+독립', allC: '사례 3종목 포함', noAhn: '안랩만 제외(예스티·하나 포함)', etf: 'ETF만(참고)' };
  /* 조건(§22-2) */
  const X = {
    D: { nm: '일봉 상승 추세', def: '전 거래일 종가 > 20일선 ∧ 20일선이 5거래일 전보다 높음(signals.json 원장 hist)', f: g => g.G.dUp === true },
    HL: { nm: '직전 저점보다 높은 저점', def: '최근 6봉(30분) 최저 > 그 전 12봉(60분) 최저', f: g => !!g.G.hl },
    V: { nm: '거래량 회복', def: '최근 6봉 평균 거래량 ≥ 그 전 20봉 평균', f: g => g.F.vtr != null && g.F.vtr >= 1 },
    SL: { nm: '이동평균 기울기 상승', def: 'EMA20이 3봉 전보다 높음', f: g => !!g.G.sl20 },
    NC: { nm: '횡보장 아님', def: 'CHOP14 ≤ 61.8(기존 횡보 필터와 같은 값)', f: g => g.F.chop != null && g.F.chop <= 61.8 },
    RM: { nm: 'VWAP까지 여유', def: '(VWAP − 종가) ÷ 종가 ≥ 0.5%', f: g => g.G.room != null && g.G.room >= 0.5 },
    RS: { nm: '상단 저항까지 여유', def: '(당일 고가 − 종가) ÷ 종가 ≥ 1.0%', f: g => g.G.resP != null && g.G.resP >= 1.0 },
  };
  const XK = Object.keys(X);
  const G0 = () => true, G1 = g => g.G.below, GA = g => !g.G.below && g.G.vw != null, S = g => !!g.G.held;
  const and = (...fs) => g => fs.every(f => f(g));
  const CB = {}, put = (k, nm, f, kind, parts) => { CB[k] = { nm, f, kind, parts }; };
  put('G0', '5분 골든크로스 전부', G0, 'cmp', []);
  put('G1', 'VWAP 아래 골든크로스', G1, 'cand', ['G1']);
  put('GA', 'VWAP 위 골든크로스', GA, 'cmp', []);
  put('GA+S', 'VWAP 위 골든크로스 + 15분 지지(VWAP 위 진입 비교)', and(GA, S), 'cmp', []);
  put('B', '15분 지지 + VWAP 아래 골든크로스(기본 조합)', and(G1, S), 'cand', ['G1', 'S']);
  for (const x of XK) put('G1+' + x, 'VWAP 아래 골든크로스 + ' + X[x].nm, and(G1, X[x].f), 'cand', ['G1', x]);
  for (const x of XK) put('B+' + x, '기본 + ' + X[x].nm, and(G1, S, X[x].f), 'cand', ['G1', 'S', x]);
  for (let i = 0; i < XK.length; i++) for (let j = i + 1; j < XK.length; j++){ const a = XK[i], b = XK[j]; put(`B+${a}+${b}`, `기본 + ${X[a].nm} + ${X[b].nm}`, and(G1, S, X[a].f, X[b].f), 'pair', ['G1', 'S', a, b]); }
  put('B+ALL', '기본 + 조건 7개 전부', and(G1, S, ...XK.map(x => X[x].f)), 'cand', ['G1', 'S', ...XK]);
  for (const x of XK) put('B+ALL-' + x, '기본 + 조건 전부 − ' + X[x].nm, and(G1, S, ...XK.filter(y => y !== x).map(y => X[y].f)), 'loo', ['G1', 'S', ...XK.filter(y => y !== x)]);

  /* 한 칸 = 기존 stats() + VWAP 회복률·진입 때 이미 VWAP 위·한 종목 쏠림 */
  function cell(recs, d, h){
    const s = stats(recs, d, h); if (!s.n) return { n: 0 };
    const i = hzi(h); let rc = 0, rn = 0, pre = 0; const tk = {};
    for (const r of recs){ const o = r.O && r.O[d]; if (!o || o.ex[i] == null) continue; rn++; tk[r.t] = (tk[r.t] || 0) + 1;
      if (r.G && r.G.vw != null){ if (o.hi && o.hi[i] != null && o.hi[i] >= r.G.vw) rc++; if (o.p0 >= r.G.vw) pre++; } }
    const top = Object.values(tk).reduce((a, b) => Math.max(a, b), 0);
    return { n: s.n, days: s.days, tks: s.tks, hit: s.hit, hitLo: s.hitLo, net: s.net, mean: s.mean, med: s.med, mae: s.mae, mae10: s.mae10,
      rec: rn ? rnd(rc / rn * 100, 1) : null, pre: rn ? rnd(pre / rn * 100, 1) : null, top: rn ? rnd(top / rn * 100, 1) : null };
  }
  const rowOf = (recs, d) => Object.fromEntries(HK.map(h => [h, cell(recs, d, h)]));
  const pick = (f, sk, mk, raw) => { const R = GCR.filter(g => g.mk === mk && SETS[sk](g) && f(g)); return raw ? R : dedup(R); };

  /* 1) 조합 × 표본 × 트랙 × 보유 시간 (30분 안 연속은 첫 번째만 · §22-3) */
  const cells = {}, SK_FULL = Object.keys(SETS), SK_PAIR = ['dev', 'ind', 'all'];
  for (const [ck, C] of Object.entries(CB)){ cells[ck] = {};
    for (const sk of (C.kind === 'pair' ? SK_PAIR : SK_FULL)) for (const [tk, T] of Object.entries(TR)) cells[ck][sk + '|' + tk] = rowOf(pick(C.f, sk, T.mk), T.d); }
  /* 반복 제거 전(원자료) — 기본 조합만 */
  const raw = {}; for (const ck of ['G0', 'G1', 'B']) for (const sk of ['dev', 'ind', 'all']) for (const [tk, T] of Object.entries(TR)) raw[ck + '|' + sk + '|' + tk] = rowOf(pick(CB[ck].f, sk, T.mk, true), T.d);

  /* 2) 기존 신호 비교 — 같은 표본·트랙 · 30분 안 연속은 첫 번째만 */
  const rb1 = r => BASES.rb && BASES.rb(r) && CATX['30분 추세 위'](r) && CATF['직전 12봉 고가 돌파'](r) && CATX['VWAP 위'](r);
  const CMP = { star: ['⭐ 상승 별표(사건)', BASES.star], first: ['⭐ 그날 첫 별표', BASES.first], rb: ['▲ 기존 5분 재돌파', BASES.rb || (() => false)], rb1: ['▲ RB1 개선 재돌파', rb1], cons: ['횡보 후 재돌파(CONS)', BASES.cons] };
  const cmp = {};
  for (const [k, [nm, f]] of Object.entries(CMP)) for (const sk of ['dev', 'ind', 's2', 'all']) for (const [tk, T] of Object.entries(TR)){
    const R = dedup(REC.filter(r => r.mk === T.mk && SETS[sk](r) && f(r))); cmp[k + '|' + sk + '|' + tk] = Object.fromEntries(HK.map(h => { const s = stats(R, T.d, h); return [h, s.n ? { n: s.n, days: s.days, hit: s.hit, net: s.net, mae: s.mae } : { n: 0 }]; })); }
  for (const sk of ['dev', 'ind', 's2', 'all']) for (const [tk, T] of Object.entries(TR)) cmp['base|' + sk + '|' + tk] = Object.fromEntries(HK.map(h => [h, baseAll(baseBy(b => b.mk === T.mk && SETS[sk](b), T.d, h))]));
  /* VWAP 회복까지 기다린 진입(같은 기본 조합 사건 · 그날 처음 종가 > VWAP 봉 다음 봉) vs 선진입 */
  const wait = {};
  for (const sk of ['dev', 'ind', 'all']) for (const [tk, T] of Object.entries(TR)){
    const R = pick(CB.B.f, sk, T.mk), W = R.filter(g => g.RC).map(g => ({ ...g, O: g.RC.O, ts: g.RC.ts }));
    const px = R.filter(g => g.RC && g.O[T.d] && g.RC.O[T.d]).map(g => (g.RC.O[T.d].p0 / g.O[T.d].p0 - 1) * 100).sort((a, b) => a - b);
    const bars = R.filter(g => g.RC).map(g => g.RC.bars).sort((a, b) => a - b);
    wait[sk + '|' + tk] = { n: R.length, reclaim: R.length ? rnd(W.length / R.length * 100, 1) : null, barsMed: bars.length ? bars[bars.length >> 1] : null,
      entryGap: px.length ? rnd(px.reduce((a, b) => a + b, 0) / px.length) : null, entryGapMed: px.length ? rnd(px[px.length >> 1]) : null, rows: rowOf(W, T.d) };
  }

  /* 3) 조건별 추가 효과 — 남긴 표본 vs 지워진 표본(§3 '지워지는 표본의 성적') · 하나씩 뺀 효과 */
  const incr = {};
  for (const x of XK) for (const sk of ['dev', 'ind', 'all']) for (const tk of MAIN){ const T = TR[tk];
    const keep = pick(and(G1, S, X[x].f), sk, T.mk), drop = pick(and(G1, S, g => !X[x].f(g)), sk, T.mk);
    incr[x + '|' + sk + '|' + tk] = Object.fromEntries(['m15', 'm30', 'm60', 'cl'].map(h => { const a = cell(keep, T.d, h), b = cell(drop, T.d, h); return [h, { keep: [a.n, a.hit, a.net], drop: [b.n, b.hit, b.net] }]; })); }

  /* 4) 국면(전날 시장 국면) · 시간대 · VWAP 여유·저항 거리 구간 · 고원(§3) */
  const reg = {}, REGC = ['G1', 'B', ...XK.map(x => 'B+' + x), 'GA+S'];
  for (const ck of REGC) for (const [rn, rf] of Object.entries(REG)) for (const sk of ['all', 'ind']) for (const tk of MAIN){ const T = TR[tk];
    reg[ck + '|' + rn + '|' + sk + '|' + tk] = rowOf(pick(and(CB[ck].f, rf), sk, T.mk), T.d); }
  const hours = {}; for (const sk of ['all', 'ind']) for (const tk of MAIN){ const T = TR[tk]; for (let hh = 9; hh <= 15; hh++){
    const R = pick(and(CB.B.f, g => Math.floor(g.F.m / 60) === hh), sk, T.mk); if (R.length) hours[`${hh}|${sk}|${tk}`] = rowOf(R, T.d); } }
  const BIN = { '<0.3%': [-1e9, 0.3], '0.3~0.7%': [0.3, 0.7], '0.7~1.5%': [0.7, 1.5], '≥1.5%': [1.5, 1e9] };
  const bins = {};
  for (const [fk, key] of [['room', 'room'], ['res', 'resP']]) for (const [bn, [a, b]] of Object.entries(BIN)) for (const sk of ['dev', 'ind', 'all']) for (const tk of MAIN){ const T = TR[tk];
    const R = pick(and(CB.B.f, g => g.G[key] != null && g.G[key] >= a && g.G[key] < b), sk, T.mk); bins[`${fk}|${bn}|${sk}|${tk}`] = Object.fromEntries(['m30', 'm60', 'cl'].map(h => [h, cell(R, T.d, h)])); }
  const plateau = {};
  for (const [fk, key, ths] of [['RM', 'room', [0.3, 0.5, 0.7]], ['RS', 'resP', [0.5, 1.0, 1.5]]]) for (const th of ths) for (const sk of ['dev', 'ind']) for (const tk of MAIN){ const T = TR[tk];
    const R = pick(and(CB.B.f, g => g.G[key] != null && g.G[key] >= th), sk, T.mk); plateau[`${fk}@${th}|${sk}|${tk}`] = Object.fromEntries(['m30', 'm60', 'cl'].map(h => [h, cell(R, T.d, h)])); }

  /* 5) 빈도 — 횡보장 신호 남발 점검(종목·날당 사건 수 · 반복 제거 전/후) */
  const freq = {};
  for (const ck of ['G0', 'G1', 'B']) for (const mk of ['kr', 'us']){
    const R = GCR.filter(g => g.mk === mk && SETS.all(g) && CB[ck].f(g)), D = dedup(R), cnt = new Map(); for (const g of R) cnt.set(g.t + g.day, (cnt.get(g.t + g.day) || 0) + 1);
    const tdAll = new Set(REC.filter(r => r.mk === mk && SETS.all(r)).map(r => r.t + r.day)).size || null, vs = [...cnt.values()];
    freq[ck + '|' + mk] = { raw: R.length, dedup: D.length, tdays: cnt.size, tdAll, perDay: vs.length ? rnd(R.length / vs.length, 2) : null, ge3: vs.length ? rnd(vs.filter(v => v >= 3).length / vs.length * 100, 1) : null,
      chopHi: R.length ? rnd(R.filter(g => g.F.chop != null && g.F.chop > 61.8).length / R.length * 100, 1) : null }; }

  /* 6) 선정(§22-5 사전 등록): 개발 통과(≥55%·15건·5일) → 같은 보유 시간 독립 검증 통과(≥55%·15건·5일) */
  const ok = c => c && c.n >= 15 && c.hit >= 55 && (c.days || 0) >= 5;
  const nCond = ck => CB[ck].parts.length;
  const sel = {};
  for (const tk of MAIN){ const pass = [], devOnly = [], indOnly = [];
    for (const [ck, C] of Object.entries(CB)){ if (C.kind === 'cmp') continue;
      for (const h of HK){ const dv = (cells[ck]['dev|' + tk] || {})[h], iv = (cells[ck]['ind|' + tk] || {})[h];
        if (ok(dv) && ok(iv)) pass.push({ ck, h, dev: dv, ind: iv }); else if (ok(dv)) devOnly.push({ ck, h, dev: dv, ind: iv && iv.n ? iv : null }); else if (ok(iv)) indOnly.push({ ck, h, dev: dv && dv.n ? dv : null, ind: iv }); } }
    /* 트랙마다 하나: 조건 수가 가장 적은 조합 → 독립 사건이 많은 쪽 → 독립 적중이 높은 쪽 · 그 조합 안에서 보유 시간 = 독립 적중 최고(같으면 비용 뒤 → 짧은 쪽) */
    const byC = {}; for (const p of pass) (byC[p.ck] = byC[p.ck] || []).push(p);
    const best = Object.entries(byC).map(([ck, ps]) => { ps.sort((a, b) => b.ind.hit - a.ind.hit || (b.ind.net ?? -9) - (a.ind.net ?? -9) || hzi(a.h) - hzi(b.h)); return { ck, p: ps[0], hs: ps.map(p => p.h) }; })
      .sort((a, b) => nCond(a.ck) - nCond(b.ck) || b.p.ind.n - a.p.ind.n || b.p.ind.hit - a.p.ind.hit);
    const chosen = best[0] ? { ck: best[0].ck, nm: CB[best[0].ck].nm, parts: CB[best[0].ck].parts, h: best[0].p.h, hs: best[0].hs, dev: best[0].p.dev, ind: best[0].p.ind,
      all: (cells[best[0].ck]['all|' + tk] || {})[best[0].p.h], allC: (cells[best[0].ck]['allC|' + tk] || {})[best[0].p.h], noAhn: (cells[best[0].ck]['noAhn|' + tk] || {})[best[0].p.h] } : null;
    const lite = a => a.map(p => ({ ck: p.ck, h: p.h, dev: p.dev ? [p.dev.n, p.dev.hit, p.dev.net] : null, ind: p.ind ? [p.ind.n, p.ind.hit, p.ind.net] : null }));
    sel[tk] = { chosen, pass: lite(pass), devOnly: lite(devOnly).slice(0, 60), indOnly: lite(indOnly).slice(0, 60), nPass: pass.length, nDevOnly: devOnly.length, nIndOnly: indOnly.length, tests: Object.values(CB).filter(c => c.kind !== 'cmp').length * HK.length };
  }

  /* 7) 사례 — 사례 3종목의 사건(독립·보류 구간) */
  const cases = GCR.filter(g => CASES.includes(g.t) && (g.per === 'ind' || g.per === 'new')).map(g => ({ t: g.t, day: g.day, m: g.F.m, below: g.G.below, held: g.G.held, c: g.G.c, vw: rnd(g.G.vw, 2),
    x: XK.filter(x => X[x].f(g)), out: Object.fromEntries([0, 5, 20].map(d => { const o = g.O[d]; return [d, o ? { p0: o.p0, m30: o.ex[2] == null ? null : rnd((o.ex[2] / o.p0 - 1) * 100, 2), m60: o.ex[3] == null ? null : rnd((o.ex[3] / o.p0 - 1) * 100, 2), cl: rnd((o.ex[5] / o.p0 - 1) * 100, 2), mae: o.lo[5] == null ? null : rnd((o.lo[5] / o.p0 - 1) * 100, 2), rec: o.hi[5] != null && g.G.vw != null ? o.hi[5] >= g.G.vw : null } : null]; })) }));

  return { meta: { prereg: 'docs/2026-12-17-intraday-v3.md §22', generated: new Date().toISOString(), sets: SET_NM, tracks: TR, hz: HK, n: GCR.length,
      cond: Object.fromEntries(XK.map(x => [x, { nm: X[x].nm, def: X[x].def }])),
      base: { G1: '5분봉 EMA9가 EMA20을 아래→위로 넘은 확정봉(장 시작 30분 뒤) ∧ 그 봉 종가 < VWAP', S: '그 순간 15분봉 지지 확인(화면 idMtf().P.held)' },
      rule: '선정 = 개발 ≥55%·15건·5일 ∧ 같은 보유 시간 독립 검증 ≥55%·15건·5일 · 30분 안 연속은 첫 번째만 · 적중 = 비용 전 상승 비율 · 비용 뒤 평균은 따로',
      noHL: '이 실행은 52주 최고·최저(야후 일봉)를 다시 받지 않아 ⭐ 52주 저점 별표(w52)는 비교에서 빠짐 — 추가 API 호출 없음' },
    combos: Object.fromEntries(Object.entries(CB).map(([k, c]) => [k, { nm: c.nm, kind: c.kind, parts: c.parts }])),
    cells, raw, cmp, wait, incr, reg, hours, bins, plateau, freq, sel, cases };
};
