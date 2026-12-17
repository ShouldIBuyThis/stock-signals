#!/usr/bin/env node
/* 국장 전용 앞설 테마 장기 연구 — 사전 등록 docs/2026-12-18-kr-theme-lead.md (읽기 전용 · 연구 자료, 원장 아님)
   화면 함수(themeDailyRows·themeRowsAt·themeProbFeats·themeMultiRank·themeLeadRank·themeProbRank·themeRetAt)를 그대로 쓴다.
   국장은 '입력 종목·날짜'만 국장으로 바꾼 별도 vm(loadPage 패치) — 미장 vm은 패치 없음. 두 계산은 캐시도 따로다.
   사용: node tools/kr-theme-lab.js <raw.json> [out.json] */
const fs = require('fs'), H = require('./_harness');
const input = process.argv[2] || 'backtest/raw.json', outPath = process.argv[3] || 'backtest/kr-theme-lab.json';
const raw = JSON.parse(fs.readFileSync(input, 'utf8'));

const KR_IDX = '["069500.KS","229200.KS"]';   // 코스피200·코스닥150 지수 ETF — 지수라 테마가 아니다
const KR_OK = tk => `(isKR(${tk}) && !THEME_ONLY_TICKERS.has(${tk}) && !${KR_IDX}.includes(${tk}))`;
const KR_PATCH = [
  ['!CONGRESS_TICKERS.has(s.ticker) &&\n    !isKR(s.ticker));', `!CONGRESS_TICKERS.has(s.ticker) &&\n    ${KR_OK('s.ticker')});`],
  ['histories.filter(x=>!isKR(x.s.ticker))', 'histories.filter(x=>isKR(x.s.ticker))'],                 // 국장 거래일을 시계로
  ['if(!isKR(x.s.ticker)) return x.hs.find(', 'if(true) return x.hs.find('],                           // 같은 국장 날짜만(이월 없음)
  ['CONGRESS_TICKERS.has(tk) || isKR(tk)) return;', `CONGRESS_TICKERS.has(tk) || !${KR_OK('tk')}) return;`],
  ['CONGRESS_TICKERS.has(s.ticker) || isKR(s.ticker) || LEVERAGED[s.ticker]) return;', `CONGRESS_TICKERS.has(s.ticker) || !${KR_OK('s.ticker')} || LEVERAGED[s.ticker]) return;`],
];

const Q = (market, cands) => `(() => {
  state.data = normalize(raw);
  const t0 = Date.now(), F = themeProbFeats(), N = F.dates.length, HS = [3, 5, 10, 20], KS = [3, 5];
  /* 분리 확인용: 테마 입력 후보 종목(아래에서 이 시장 종목만 남는지 본다) */
  const inUniverse = themeStocks().filter(s => !s._benchmark && !CONGRESS_TICKERS.has(s.ticker) && !LEVERAGED[s.ticker]);
  const RET = {}; HS.forEach(h => { RET[h] = F.dates.map((d, i) => themeRetAt(F, i, h)); });
  /* h일 안 +1% 도달(themeProbRecord0와 같은 규칙: 구성종목이 그 h일 모두 값이 있어야, 2종목 이상) */
  const TOUCH = {}; HS.forEach(h => { TOUCH[h] = F.dates.map((d, i) => { const o = {}; if (i + h >= N) return o;
    Object.entries(F.mem).forEach(([name, ms]) => { const use = ms.filter(m => { const a = m.get(d); if (!a || !has(a.price) || a.price <= 0) return false;
        for (let k = 1; k <= h; k++){ const b = m.get(F.dates[i + k]); if (!b || !has(b.price)) return false; } return true; });
      if (use.length < 2) return; let hit = 0;
      for (let k = 1; k <= h; k++){ const v = use.reduce((s, m) => s + m.get(F.dates[i + k]).price / m.get(d).price, 0) / use.length - 1; if (v >= 0.01 - 1e-12){ hit = 1; break; } }
      o[name] = hit; }); return o; }); });
  /* 지수 기준(국장 = 코스피200 ETF 069500 · 미장 = SPY가 원본에 있으면) */
  const idxTk = ${JSON.stringify(market === 'kr' ? '069500.KS' : 'SPY')}, idxS = allStocks().find(s => s.ticker === idxTk);
  const idxP = new Map(); if (idxS) (histStocks(idxS) || []).forEach(h => { if (has(h.price)) idxP.set(String(h.last_date), h.price); });
  const idxRet = (i, h) => { if (i + h >= N) return null; const a = idxP.get(F.dates[i]), b = idxP.get(F.dates[i + h]); return a && b ? b / a - 1 : null; };
  const base = i => { const day = F.daily[i]; if (!day || day.rows.length < 5) return null;
    const order = themeMultiRank(day.rows).map(r => r.name); day.rows.forEach(r => { if (!order.includes(r.name)) order.push(r.name); });
    return order.map((name, pos) => ({ name, pos, row: day.rows.find(r => r.name === name), x: (F.TH[name] && F.TH[name][i]) || {} })); };
  const V = (o, k) => { const v = k in o.x ? o.x[k] : o.row ? o.row[k] : null; return v == null || !isFinite(v) ? null : v; };
  const by = (k, dir, filt) => i => { const b = base(i); if (!b) return null;
    return b.filter(o => V(o, k) != null && (!filt || filt(o))).sort((p, q) => dir * (V(q, k) - V(p, k)) || p.pos - q.pos).map(o => o.name); };
  const rsum = (parts, filt) => i => { const b = base(i); if (!b) return null; const a = b.filter(o => parts.every(([k]) => V(o, k) != null) && (!filt || filt(o)));
    const rk = {}; parts.forEach(([k, dir]) => { a.slice().sort((p, q) => dir * (V(q, k) - V(p, k)) || p.pos - q.pos).forEach((o, j) => { rk[o.name] = (rk[o.name] || 0) + j; }); });
    return a.sort((p, q) => rk[p.name] - rk[q.name] || p.pos - q.pos).map(o => o.name); };
  const flagRank = o => o.x.L3 ? 3 : o.x.L2 ? 2 : o.x.D ? 1 : 0;
  const C = {
    L0: i => { const r = themeLeadRank(F, i); return r && !r.short ? r.all.map(o => o.name) : null; },
    L1: by('net5', 1), L2: i => { const b = base(i); return b && b.map(o => o.name); }, L3: by('m20', 1), L4: by('br', 1),
    L5: rsum([['ab200', 1], ['m20', 1]]), L6: rsum([['ab200', 1], ['net5', 1]]), L7: by('ab200', 1, o => V(o, 'd5') != null && V(o, 'd5') > 0), L8: by('score', -1),
    R0: i => { const r = themeProbRank(F, i); return r && !r.short ? r.all.map(o => o.name) : null; },
    R1: by('r5', -1), R2: by('m20', -1), R3: by('net5', -1), R4: by('d5', 1), R5: by('lrd5', -1),
    R6: by('r5', -1, o => V(o, 'ab200') != null && V(o, 'ab200') >= 0.5),
    R7: i => { const b = base(i); if (!b) return null; return b.filter(o => V(o, 'r5') != null).sort((p, q) => flagRank(q) - flagRank(p) || V(p, 'r5') - V(q, 'r5') || p.pos - q.pos).map(o => o.name); },
    R8: rsum([['r5', -1], ['d5', 1]]),
  };
  const want = ${JSON.stringify(cands)};
  const mid = F.dates[Math.floor(N / 2)], mean = a => a.length ? a.reduce((s, x) => s + x, 0) / a.length : null;
  const sd = a => { if (a.length < 2) return null; const m = mean(a); return Math.sqrt(a.reduce((s, x) => s + (x - m) ** 2, 0) / (a.length - 1)); };
  const firstOK = F.dates.findIndex((d, i) => base(i));
  const res = {};
  for (const c of want){ const fn = C[c], L = F.dates.map((d, i) => fn(i)); res[c] = {};
    for (const K of KS) for (const h of HS){
      const days = [], nov = [], nT = { n: 0, up: 0, rs: 0, tc: 0, tn: 0 }, bT = { n: 0, up: 0, tc: 0, tn: 0 }, idxEx = [];
      L.forEach((ord, i) => { if (!ord) return; const ret = RET[h][i], b = base(i).map(o => o.name).filter(n => ret[n] != null);
        if (b.length < 5) return; const top = ord.filter(n => ret[n] != null).slice(0, K); if (top.length < K) return;
        const all = b.map(n => ret[n]), med = all.slice().sort((p, q) => p - q), md = med.length % 2 ? med[(med.length - 1) / 2] : (med[med.length / 2 - 1] + med[med.length / 2]) / 2;
        const tAvg = mean(top.map(n => ret[n])), aAvg = mean(all), ir = idxRet(i, h);
        top.forEach(n => { nT.n++; if (ret[n] > 0) nT.up++; if (ret[n] > md) nT.rs++; const t = TOUCH[h][i][n]; if (t != null){ nT.tn++; nT.tc += t; } });
        b.forEach(n => { bT.n++; if (ret[n] > 0) bT.up++; const t = TOUCH[h][i][n]; if (t != null){ bT.tn++; bT.tc += t; } });
        const rec = { d: F.dates[i], ex: tAvg - aAvg, t: tAvg, a: aAvg, ix: ir == null ? null : tAvg - ir };
        days.push(rec); if ((i - firstOK) % h === 0) nov.push(rec); });
      const st = a => { const e = a.map(x => x.ex), m = mean(e), s = sd(e); return { n: a.length, ex: m, t: s ? m / (s / Math.sqrt(a.length)) : null }; };
      const pc = (x, n) => n ? +(100 * x / n).toFixed(1) : null, r4 = v => v == null ? null : +v.toFixed(5);
      const N1 = nov.filter(x => x.d < mid), N2 = nov.filter(x => x.d >= mid), yr = {};
      nov.forEach(x => { const y = x.d.slice(0, 4); (yr[y] = yr[y] || []).push(x.ex); });
      const sN = st(nov), s1 = st(N1), s2 = st(N2), ixa = nov.filter(x => x.ix != null).map(x => x.ix);
      res[c][K + '|' + h] = { days: days.length, top: r4(mean(days.map(x => x.t))), base: r4(mean(days.map(x => x.a))), ex: r4(mean(days.map(x => x.ex))),
        up: pc(nT.up, nT.n), upBase: pc(bT.up, bT.n), rs: pc(nT.rs, nT.n), touch: pc(nT.tc, nT.tn), touchBase: pc(bT.tc, bT.tn),
        nov: { n: sN.n, ex: r4(sN.ex), t: sN.t == null ? null : +sN.t.toFixed(2) }, h1: { n: s1.n, ex: r4(s1.ex), t: s1.t == null ? null : +s1.t.toFixed(2) }, h2: { n: s2.n, ex: r4(s2.ex), t: s2.t == null ? null : +s2.t.toFixed(2) },
        idxEx: r4(mean(ixa)), idxN: ixa.length, year: Object.fromEntries(Object.entries(yr).map(([y, a]) => [y, { n: a.length, ex: r4(mean(a)) }])) };
    } }
  const lastI = N - 1, today = {}; for (const c of want){ const o = C[c](lastI); today[c] = o ? o.slice(0, 5) : null; }
  const themes = {}; Object.entries(F.mem).forEach(([n, ms]) => { themes[n] = ms.length; });
  const tickers = inUniverse.filter(s => ${market === 'kr' ? KR_OK('s.ticker') : '!isKR(s.ticker)'}).map(s => s.ticker);
  const rowDays = F.daily.filter(d => d.rows.length >= 5).length;
  return JSON.stringify({ market: ${JSON.stringify(market)}, first: F.dates[0], last: F.dates[lastI], dates: N, rowDays, mid, themes, tickers,
    idx: idxS ? idxTk : null, today, res, ms: Date.now() - t0 });
})()`;

function run(market, patch, cands){
  const c = H.loadPage({ patch }); c.raw = raw;
  return JSON.parse(c.runInPage(Q(market, cands)));
}
const LEAD = ['L0', 'L1', 'L2', 'L3', 'L4', 'L5', 'L6', 'L7', 'L8'], REB = ['R0', 'R1', 'R2', 'R3', 'R4', 'R5', 'R6', 'R7', 'R8'];
const kr = run('kr', KR_PATCH, LEAD.concat(REB));
const us = run('us', [], ['L0', 'R0']);

/* 분리 확인: 국장 입력에 미장 종목 0 · 미장 입력에 국장 종목 0 · 날짜 집합은 각 시장 거래일 */
const isKR = t => /\.(KS|KQ)$/i.test(t);
const sep = { krHasUS: kr.tickers.filter(t => !isKR(t)).length, usHasKR: us.tickers.filter(isKR).length,
  sameDates: kr.first === us.first && kr.last === us.last && kr.dates === us.dates };
if (sep.krHasUS || sep.usHasKR) { console.error('[ERROR] 분리 실패', sep); process.exit(1); }

/* 판정(사전 등록 §3) — 국장 144칸 BH */
const cells = [];
for (const c of LEAD.concat(REB)) for (const [k, v] of Object.entries(kr.res[c])) {
  const t = v.nov.t;
  cells.push({ c, k, p: t != null && t > 0 ? 1 - normCdf(t) : 1 });   // 단측(초과수익 > 0) · 정규 근사
}
function normCdf(x){ const t = 1 / (1 + 0.2316419 * x), d = 0.3989423 * Math.exp(-x * x / 2);
  return 1 - d * t * (0.3193815 + t * (-0.3565638 + t * (1.781478 + t * (-1.821256 + t * 1.330274)))); }
const srt = cells.slice().sort((a, b) => a.p - b.p), m = srt.length; let prev = 1;
for (let j = m - 1; j >= 0; j--) { prev = Math.min(prev, srt[j].p * m / (j + 1)); srt[j].q = prev; }
const qOf = {}; cells.forEach(x => { qOf[x.c + '@' + x.k] = +x.q.toFixed(4); });
const verdict = {};
for (const c of LEAD.concat(REB)) {
  const clone = c[0] === 'L' ? 'L0' : 'R0', why = {}; let pass = true;
  for (const K of [3, 5]) for (const h of [3, 5, 10, 20]) {
    const k = K + '|' + h, v = kr.res[c][k], cl = kr.res[clone][k], nb = [3, 5, 10, 20].filter(x => Math.abs([3, 5, 10, 20].indexOf(x) - [3, 5, 10, 20].indexOf(h)) === 1);
    const r = [];
    if (!(v.nov.ex > 0 && v.nov.t >= 2 && qOf[c + '@' + k] < 0.10)) r.push('t·q');
    if (!(v.h1.ex > 0 && v.h2.ex > 0)) r.push('반쪽');
    const other = kr.res[c][(K === 3 ? 5 : 3) + '|' + h]; if (!(other.nov.ex > 0)) r.push('TOP3·5');
    if (!nb.every(x => kr.res[c][K + '|' + x].nov.ex > 0)) r.push('이웃 기간');
    if (!(v.nov.n >= 50)) r.push('표본<50');
    if (c !== clone && !(v.nov.ex > cl.nov.ex)) r.push('복제 이하');
    why[k] = r.length ? r : ['통과'];
  }
  verdict[c] = why;
}
const out = { meta: { prereg: 'docs/2026-12-18-kr-theme-lead.md', input, generated: new Date().toISOString(), sep,
  note: '소급 백테스트 · 생존 편향(지금 관심종목을 과거에 적용) · 원장 아님' }, kr, us, q: qOf, verdict };
fs.writeFileSync(outPath, JSON.stringify(out));
/* 요약만 찍는다(표본 목록 X) */
const f = v => v == null ? '  —  ' : (v >= 0 ? '+' : '') + (v * 100).toFixed(2) + '%';
console.log(`국장 ${kr.first}~${kr.last} ${kr.dates}일(테마 5개↑ ${kr.rowDays}일) 테마 ${Object.keys(kr.themes).length} 종목 ${kr.tickers.length} · 미장 ${us.first}~${us.last} 종목 ${us.tickers.length} · 분리 ${JSON.stringify(sep)}`);
for (const [mk, R, cs] of [['KR', kr, LEAD.concat(REB)], ['US', us, ['L0', 'R0']]]) for (const c of cs) {
  const row = [3, 5, 10, 20].map(h => { const v = R.res[c]['5|' + h]; return `${h}d ${f(v.nov.ex)} t${v.nov.t ?? '—'} 적중${v.up}/${v.upBase}`; }).join(' · ');
  const pass = mk === 'KR' ? Object.values(verdict[c]).some(r => r[0] === '통과') : '';
  console.log(`${mk} ${c} TOP5 ${row}${pass ? ' ★통과칸 있음' : ''}`);
}
console.log(`저장: ${outPath} · 국장 ${kr.ms}ms · 미장 ${us.ms}ms`);
