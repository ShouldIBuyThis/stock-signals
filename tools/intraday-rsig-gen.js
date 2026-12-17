#!/usr/bin/env node
/* 🔬 연구 신호(55%↑) 화면 숫자 생성기 — backtest/intraday-v31.json만 읽는다(재계산·API 없음).
 * 원호스트 허락 2026-12-18. 화면 상수 ID_RSIG_X는 이 출력과 글자까지 같아야 한다(tools/intraday-trial-check.js가 대조).
 *
 * 표시 규칙(docs/2026-12-17-intraday-v3.md §20 — 결과를 본 뒤 정한 사후 선택이라 '연구 신호'로만 쓴다):
 *  1) 출처 = v3.1(국장 1차 표본 수정판). 화면에서 같은 정의로 다시 만들 수 있는 것만:
 *     별표·첫 별표·상승 흐름 진입·횡보 후 재돌파 + (직전 고가 돌파·초기 상승형·거래량 급증·전날 시장 국면).
 *     빠진 것: 전날 일봉 등급·황금·유동성 조건(화면 대조 전), 지정가 별표(가상 체결), 하락 주의 별표의 역발상(화면 뜻과 반대).
 *  2) 칸 = 상승 적중 ≥ 55% ∧ 사건 ≥ 15 ∧ 날짜 ≥ 5일. 주의장은 사용자 지정으로 날짜 조건을 빼고 'N거래일 몰림'을 붙인다.
 *  3) 트랙 = 국장 개별 조회 20분(kr20) · 캡처 5분(kr5) · 미장 0분(us0) — 섞지 않는다.
 *  4) 보유 시간 = 독립 검증 칸이 있으면 그중, 없으면 전체 구간에서 적중 최고(같으면 비용 뒤가 나은 쪽, 그다음 짧은 쪽).
 *  5) 같은 조건에서 첫 별표와 모든 별표가 둘 다 넘으면 첫 별표만(모든 별표는 표에만).
 * 사용: node tools/intraday-rsig-gen.js            → 화면에 붙일 상수 출력
 *       require('./intraday-rsig-gen').gen()      → 같은 객체(대조용)
 */
const fs = require('fs'), path = require('path');
const HZ = ['m5', 'm15', 'm30', 'm60', 'm120', 'cl'], HN = { m5: 5, m15: 15, m30: 30, m60: 60, m120: 120, cl: 0 };
const SPEC = [
  { key: 'fbrk', nm: '첫 별표 + 직전 고가 돌파', def: '그날 첫 상승 별표 ∧ 그 봉 종가 > 직전 12봉 고가(현재 봉 제외)', ev: 'first', cond: 'brk', src: ['first', '+ 직전 고가 돌파(재돌파)'] },
  { key: 'finit', nm: '첫 별표 + 초기 상승형', def: '그날 첫 상승 별표 ∧ 그 봉 상태가 상승 흐름이 된 지 30분 이내', ev: 'first', cond: 'init', src: ['first', '+ 초기 상승형'] },
  { key: 'fvol', nm: '첫 별표 + 거래량 급증', def: '그날 첫 상승 별표 ∧ 그 봉 거래량 ≥ 직전 20봉 평균 1.5배', ev: 'first', cond: 'vol', src: ['first', '+ 거래량 급증(1.5배↑)'] },
  { key: 'first', nm: '첫 별표', def: '그날 첫 상승 별표(지정가 가상 체결 별표 제외)', ev: 'first', src: ['hz', '첫 별표'], over: 'star|단독' },
  { key: 'cons', nm: '횡보 후 재돌파', def: '직전 12봉 범위 ≤ 2 ATR ∧ 직전 12봉 고가 돌파 ∧ 거래량 ≥ 직전 20봉 평균 1.5배 ∧ VWAP 위(30분 안 연속은 첫 번째만)', ev: 'cons', src: ['hz', '횡보 후 재돌파(CONS)'] },
  { key: 'cautF', nm: '주의장 다음 날 첫 별표', def: '전날 시장 국면 = 주의장 ∧ 그날 첫 상승 별표', ev: 'first', lv: 'caution', src: ['cross', 'first', '주의장(caution)'], over: 'star|주의장(caution)' },
  { key: 'cautUp', nm: '주의장 다음 날 상승 흐름 진입', def: '전날 시장 국면 = 주의장 ∧ 상태가 상승 흐름으로 바뀐 봉(30분 안 연속은 첫 번째만)', ev: 'up', lv: 'caution', src: ['cross', 'up', '주의장(caution)'] },
  { key: 'strongF', nm: '상승장 다음 날 첫 별표', def: '전날 시장 국면 = 상승장 ∧ 그날 첫 상승 별표', ev: 'first', lv: 'strong', src: ['cross', 'first', '상승장(strong)'], over: 'star|상승장(strong)' },
  { key: 'weakS', nm: '하락장 다음 날 상승 별표', def: '전날 시장 국면 = 하락장 ∧ 상승 별표(30분 안 연속은 첫 번째만)', ev: 'star', lv: 'weak', src: ['cross', 'star', '하락장(weak)'] },
];
const TRACKS = ['kr20', 'kr5', 'us0'];

function cellOf(V, src, sp, tr){
  const k = sp + '|' + tr;
  if (src[0] === 'hz') return V.hz[src[1] + '|' + k] || null;
  if (src[0] === 'first') return (V.first[k] || {})[src[1]] || null;
  if (src[0] === 'cross') return (V.cross[src[1]][k] || {})[src[2]] || null;
  return null;
}
const r1 = v => v == null ? null : Math.round(v * 10) / 10, r3 = v => v == null ? null : Math.round(v * 1000) / 1000;

function gen(file){
  const V = JSON.parse(fs.readFileSync(file || path.join(__dirname, '..', 'backtest', 'intraday-v31.json'), 'utf8'));
  const out = {};
  for (const S of SPEC){
    const caut = S.lv === 'caution', tr = {};
    for (const T of TRACKS){
      const ok = c => c && c.n && c.hit >= 55 && c.n >= 15 && ((c.days || 0) >= 5 || caut);
      const pick = sp => { const C = cellOf(V, S.src, sp, T) || {}; const hs = HZ.filter(h => ok(C[h]));
        hs.sort((a, b) => C[b].hit - C[a].hit || (C[b].net ?? -9) - (C[a].net ?? -9) || HN[a] - HN[b]); return hs.length ? { sp, h: hs[0], C } : null; };
      const P = pick('s2') || pick('all'); if (!P) continue;
      /* 5) 첫 별표와 모든 별표가 같은 조건에서 둘 다 넘으면 첫 별표만 — 반대로 '모든 별표' 쪽 항목은 첫 별표가 넘으면 뺀다 */
      if (S.ev === 'star'){ const f = SPEC.find(x => x.over === 'star|' + S.src[2]); if (f){ const C2 = cellOf(V, f.src, P.sp, T) || {}; if (HZ.some(h => ok(C2[h]))) continue; } }
      const c = P.C[P.h], bl = ((V.baseline[P.sp + '|' + T] || {})[P.h] || {}).hit;
      const osp = P.sp === 's2' ? 'all' : 's2', oc = (cellOf(V, S.src, osp, T) || {})[P.h];
      const why = [];
      if (P.sp === 'all') why.push('독립 검증 아님(개발 구간 포함 전체)');
      if (P.sp === 'all' && !(oc && oc.n)) why.push('독립 검증 구간 사건 0건');
      if (c.n < 50) why.push(`사건 ${c.n} < 50`);
      if (c.net == null || c.net <= 0) why.push('비용 뒤 0 이하');
      if (bl != null && c.hit < bl + 3) why.push(`적중이 기준선 ${bl}% + 3%p 미만`);
      why.push('다중 비교 보정 없음(결과를 보고 고른 칸)');
      tr[T] = { sp: P.sp === 's2' ? 'ind' : 'all', h: HN[P.h], hit: r1(c.hit), n: c.n, days: c.days ?? null, tks: c.tks ?? null, base: r1(bl),
        gross: r3(c.mean), net: r3(c.net), other: oc && oc.n ? { hit: r1(oc.hit), n: oc.n, net: r3(oc.net) } : null,
        hz: HZ.filter(h => P.C[h] && P.C[h].n).map(h => [HN[h], r1(P.C[h].hit), P.C[h].n]), why };
    }
    if (Object.keys(tr).length) out[S.key] = { nm: S.nm, def: S.def, ev: S.ev, cond: S.cond || null, lv: S.lv || null, tr };
  }
  return out;
}
module.exports = { gen, SPEC };
if (require.main === module) process.stdout.write('const ID_RSIG_X = ' + JSON.stringify(gen()) + ';\n');
