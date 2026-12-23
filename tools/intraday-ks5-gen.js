/**
 * 국장 단타 교집합 연구 신호 상수(ID_KS5) 생성기 — 원호스트 허락 2026-12-23(docs/2026-12-17-intraday-v3.md §35)
 *
 * 숫자 출처: backtest/intraday-ks5.json(§32 사전 등록 → CI 결과 §33)의 pass 40칸만 — 손으로 옮겨 적지 않는다
 *   (tools/test-intraday-ks5.js 가 이 출력과 index.html 의 상수를 글자까지 대조).
 * 중복 제거: 같은 트랙·보유 시간에서 개발·독립 성적이 글자까지 같은 칸은 같은 사건 묶음이다(예: 거래량 3배 조건에 '거래량 1.5배'를 더한 칸).
 *   조건 수가 가장 적은 것 하나만 남긴다 → 26개(국장 20분 지연 화면 kr20 10개 = 시장가 9 + 지정가 1 · 캡처 5분 이내 kr5 16개).
 * 트랙을 섞지 않는다. 순서 = 독립 표본이 큰 것부터(같은 봉에서 여럿이 맞으면 화면이 표본이 가장 큰 규칙을 대표로 쓴다 — 승률이 높은 것을 고르지 않는다).
 *
 * 칸: [조건 키, 보유 분(0 = 당일 14:55 종가), 독립[n, 승률, 비용 뒤 승률, 비용 전 평균, 비용 뒤 평균, 손익비, 최대 낙폭, 날짜 수], 개발[n, 승률, 비용 뒤 승률, 비용 뒤 평균], 독립 기준선 승률]
 *
 * 사용: node tools/intraday-ks5-gen.js   → 'const ID_KS5 = …;' 한 줄
 */
const fs = require('fs'), path = require('path');
const HM = { m5: 5, m15: 15, m30: 30, m60: 60, m120: 120, cl: 0 };
function gen(){
  const J = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'backtest', 'intraday-ks5.json'), 'utf8'));
  const K4 = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'backtest', 'intraday-ks4.json'), 'utf8'));
  const row = p => { const i = p.S.ind, d = p.S.dev;
    return [p.key.replace(/^§31:/, ''), HM[p.h], [i.n, i.win, i.nwin, i.gross, i.net, i.pf, i.mdd, p.iDays], [d.n, d.win, d.nwin, d.net], J.base[p.tr][p.h].ind.win]; };
  const seen = new Map();
  for (const p of J.pass){ if (p.kind !== '시장가') continue;
    const sig = JSON.stringify([p.tr, p.h, p.S.dev, p.S.ind]), np = p.key.split('∧').length, o = seen.get(sig);
    if (!o || np < o.np) seen.set(sig, { p, np }); }
  const tr = { kr20: [], kr5: [] };
  for (const { p } of seen.values()) tr[p.tr].push(row(p));
  for (const k of Object.keys(tr)) tr[k].sort((a, b) => b[2][0] - a[2][0] || a[0].length - b[0].length || (a[0] < b[0] ? -1 : 1));
  const L = J.pass.filter(p => p.kind === '지정가');
  if (L.length !== 1 || L[0].tr !== 'kr20' || L[0].lv !== '종가−ATR0.25' || !/\|60분\|I0/.test(L[0].key)) throw new Error('지정가 통과 칸이 바뀌었다 — 화면 계획 계산(idKs5Plan)을 다시 볼 것');
  const l = L[0], lim = { r: ['LIM', ...row(l).slice(1)], reach: l.plan.ind.reach, fill: l.plan.ind.fill, plans: l.plan.ind.plans, mkt: [l.mkt.ind.n, l.mkt.ind.win, l.mkt.ind.net], miss: [l.miss.ind.n, l.miss.ind.net] };
  return { src: 'backtest/intraday-ks5.json', min: 55, dev: J.meta.devRange, ind: J.meta.indRange, indReg: J.meta.regDays.ind, cells: J.meta.mktCells + J.meta.lvCells, tr, lim, k31: K4.pass.map(p => p.key) };
}
module.exports = { gen };
if (require.main === module) process.stdout.write('const ID_KS5 = ' + JSON.stringify(gen()) + ';\n');
