#!/usr/bin/env node
/**
 * §22 'VWAP 아래 선반등' 화면 상수 생성기 — backtest/intraday-vwgc.json(CI 50229034723)의 사전 등록 선정(sel)만 옮긴다.
 * 손으로 옮겨 적지 않는다: index.html의 `const ID_VWGC = ...;` 한 줄은 이 출력과 글자까지 같아야 한다(tools/intraday-trial-check.js [1-f]).
 * 화면 숫자 = 독립 검증 칸(§22-5). 통과해도 통계 검증 통과가 아니다 — 미통과 사유(why)를 같이 만든다.
 *   node tools/intraday-vwgc-gen.js            → 상수 한 줄 출력
 *   node tools/intraday-vwgc-gen.js --report   → 사유 계산 근거 요약
 */
'use strict';
const fs = require('fs'), path = require('path');
const SRC = 'backtest/intraday-vwgc.json';
const HZ = { m5: 5, m15: 15, m30: 30, m60: 60, m120: 120, cl: 0 };

/* 이항 꼬리 P(X ≥ k) — 로그 계승으로(큰 n에서도 넘치지 않게) */
const LF = [0]; const lf = n => { while (LF.length <= n) LF.push(LF[LF.length - 1] + Math.log(LF.length)); return LF[n]; };
function tail(n, p, k){ if (k <= 0) return 1; if (k > n) return 0; let s = 0;
  for (let i = k; i <= n; i++) s += Math.exp(lf(n) - lf(i) - lf(n - i) + i * Math.log(p) + (n - i) * Math.log(1 - p)); return Math.min(1, s); }

function gen(file){
  const W = JSON.parse(fs.readFileSync(file || path.join(__dirname, '..', SRC), 'utf8'));
  const C = W.cells, HK = W.meta.hz, CB = W.combos, out = { nm: 'VWAP 아래 선반등', src: SRC, min: 55, minN: 15, minD: 5, cond: {}, tr: {} };
  out.cond.G1 = 'VWAP 아래 골든크로스: ' + W.meta.base.G1;
  out.cond.S = '15분 지지: ' + W.meta.base.S;
  for (const [k, v] of Object.entries(W.meta.cond)) out.cond[k] = v.nm + ': ' + v.def;
  const tri = c => c && c.n ? [c.n, c.hit, c.net] : null;
  for (const [tk, s] of Object.entries(W.sel)){
    const ch = s.chosen; if (!ch) continue;
    const h = ch.h, i = HK.indexOf(h), ind = ch.ind, dev = ch.dev;
    /* 우연 기대 통과 칸 수 — 후보 칸마다 '그 구간·트랙·보유 시간의 골든크로스 전체(G0) 적중'을 참값으로 두고 개발·독립을 둘 다 넘을 확률의 합(칸끼리 독립 가정 · 근사) */
    let chance = 0;
    for (const [ck, cb] of Object.entries(CB)){ if (cb.kind === 'cmp') continue;
      for (const hh of HK){ const d = (C[ck]['dev|' + tk] || {})[hh] || {}, v = (C[ck]['ind|' + tk] || {})[hh] || {};
        if ((d.n || 0) < 15 || (v.n || 0) < 15) continue;
        const bd = C.G0['dev|' + tk][hh].hit / 100, bi = C.G0['ind|' + tk][hh].hit / 100;
        chance += tail(d.n, bd, Math.ceil(0.55 * d.n - 1e-9)) * tail(v.n, bi, Math.ceil(0.55 * v.n - 1e-9)); } }
    const hzOf = sk => HK.map(hh => { const c = (C[ch.ck][sk + '|' + tk] || {})[hh] || {}; return [HZ[hh], c.n ? c.hit : null, c.n || 0]; });
    const hz = hzOf('ind'), hzDev = hzOf('dev');
    /* 고원(§3): 바로 이웃 보유 시간(개발·독립)도 55% 이상인가 */
    const nb = [i - 1, i + 1].filter(j => j >= 0 && j < HK.length - 1 + (h === 'cl' ? 1 : 0));
    const weak = [];
    for (const j of nb) for (const [sk, row] of [['개발', hzDev], ['독립', hz]]){ const r = row[j]; if (r[1] == null || r[1] < 55 || r[2] < 15) weak.push(`${sk} ${r[0] ? r[0] + '분' : '종가'} ${r[1] == null ? '없음' : r[1] + '%(' + r[2] + ')'}`); }
    /* 지워지는 표본(§3): 기본 조합 B에 조건 하나를 더한 조합이면 '그 조건이 빠진 B'의 성적(incr) */
    const one = /^B\+([A-Z]+)$/.exec(ch.ck), inc = one && W.incr[one[1] + '|ind|' + tk], drop = inc && inc[h] ? inc[h].drop : null;
    const cmpBase = ((W.cmp['base|ind|' + tk] || {})[h] || {}).hit;
    const why = [];
    if (ind.n < 50) why.push(`사건 ${ind.n} < 50`);
    if (ind.net <= 0) why.push(`비용 뒤 평균 ${ind.net > 0 ? '+' : ''}${ind.net}% ≤ 0`);
    why.push(`다중 비교 보정 없음(트랙당 ${s.tests}칸에서 고름 · 우연만으로도 약 ${chance.toFixed(1)}칸 통과 기대)`);
    if (weak.length) why.push(`이웃 보유 시간 기준 미달(${weak.join(', ')}) — 고원 아님`);
    if (drop && drop[1] >= 50) why.push(`조건으로 빠진 표본도 ${drop[1]}% — 지는 표본만 지운 것 아님`);
    out.tr[tk] = { ck: ch.ck, cnm: ch.nm, parts: ch.parts, h: HZ[h], hit: ind.hit, n: ind.n, days: ind.days, tks: ind.tks, base: cmpBase,
      gross: ind.mean, net: ind.net, mae: ind.mae, mae10: ind.mae10, rec: ind.rec, pre: ind.pre, top: ind.top,
      dev: tri(dev), all: tri(ch.all), noAhn: tri(ch.noAhn), allC: tri(ch.allC), drop, hz, hzDev,
      nPass: s.nPass, tests: s.tests, chance: +chance.toFixed(2), why };
  }
  return out;
}
module.exports = { gen, line: f => 'const ID_VWGC = ' + JSON.stringify(gen(f)) + ';' };
if (require.main === module){
  if (process.argv.includes('--report')){ const g = gen(); for (const [k, x] of Object.entries(g.tr)) console.log(k, x.ck, x.h + '분', `독립 ${x.hit}%(${x.n})`, `개발 ${x.dev}`, `우연 기대 ${x.chance}칸 · 통과 ${x.nPass}`, '|', x.why.join(' / ')); }
  else console.log(module.exports.line());
}
