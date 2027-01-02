#!/usr/bin/env node
/**
 * 시장 폭 · 한국 종목 적중률 연구(읽기 전용 · 원장 아님) — 기준은 docs/2027-01-02-시장폭-한국종목-기준.md (결과를 보기 전에 커밋).
 *   why     : §3 원인 분해 — 산식 · 시장 폭 · 종목 편입, 종목별 기여도, 황금신호 조건 바꿔 넣기, 기회신호 시기/종목, 적중률 순위 비교
 *   breadth : §4 시장 폭 다섯 방식 비교(지금 · 기준 종목 고정 · 대표 지수 · 나라 분리 · 편중 보정)
 * 신호는 다시 짜지 않는다: tools/universe-check.js의 run()(사이트 함수 그대로)에 시장 폭 값만 바꿔 넣고, 황금신호는 재료(상승 신호 · 볼밴 하단 · 나스닥 조건)를 같이 적게만 한다.
 * 사용: node tools/mb-lab.js why <자료 폴더> --groups backtest/universe/groups.json --sept <9/3 index.html> --out why.json
 *       node tools/mb-lab.js breadth <raw.json> [old.json|-] --members <breadth.json> --groups … --out br.json [--jobs 4] [--draw 20]
 */
const fs = require('fs'), path = require('path'), cp = require('child_process'), Module = require('module'), H = require('./_harness');
const V = process.argv.slice(2), arg = (k, d) => { const i = V.indexOf('--' + k); return i < 0 ? d : V[i + 1]; }, J = f => JSON.parse(fs.readFileSync(f, 'utf8'));
const kr = t => /\.(KS|KQ)$/.test(t), rd = (x, k = 2) => (x == null || !isFinite(x) ? null : Math.round(x * 10 ** k) / 10 ** k), HZ = [1, 3, 5, 7, 10, 20];
const KN = { base: '평소', strong: '매수', multi: '정밀', strict: '기회', gold: '황금', cross: '교차' }, BIT = { base: 0, strong: 1, multi: 2, strict: 4, gold: 8, cross: 16 };
const T0 = Date.now(), log = (...a) => console.log(`[${((Date.now() - T0) / 1000).toFixed(0)}초]`, ...a);

/* universe-check.js를 그대로 읽되 황금신호의 재료와 그날 모습을 함께 적게 한다(판정은 바뀌지 않는다) */
function loadUC() {
  const f = path.join(__dirname, 'universe-check.js'); let s = fs.readFileSync(f, 'utf8');
  const rep = (a, b) => { if (!s.includes(a)) H.die('universe-check.js 앵커 없음: ' + a.slice(0, 50)); s = s.replace(a, () => b); };
  rep('out = { ret: {}, tier: {}, flag: {}, px: {}, chk: {} };', 'out = { ret: {}, tier: {}, flag: {}, px: {}, chk: {}, gx: {} };');
  rep('if (mk && (sbItemsFor(', "{ const BL = sbItemsFor(r, { main: true }).some(x => !x.site && !x.noGold && (x.kind === 'green' || x.kind === 'blue')); out.gx[r.ticker + '|' + d] = [BL ? 1 : 0, goldKrBand(r) ? 1 : 0, num(r.ret20), num(r.pct_from_high), num(r.bb_pos), num(r.rsi)]; }\n      if (mk && (sbItemsFor(");
  rep("const mh = {}; (", "out.bulb = Object.fromEntries(qqqSignalHistory(qqqBenchmarkStock()).map(r => [r.d, r.vxn != null && r.bulb ? 1 : 0]));\n    const mh = {}; (");
  const m = new Module(f, module); m.filename = f; m.paths = module.paths; m._compile(s, f); return m.exports;
}
const UC = loadUC(), { COST } = UC;

/* 한국 종목의 미국 입력(VXN · QQQ 20일 수익률)은 그 날짜보다 앞선 마지막 미국 장 값 — main.py us_value_before와 같은 규칙. 재검증 자료에는 같은 날짜 값(몇 시간 뒤에 나오는 값)이 들어 있다 */
function before(map) { const k = Object.keys(map).filter(d => map[d] != null).sort(); return d => { let a = 0, b = k.length; while (a < b) { const m = (a + b) >> 1; k[m] < d ? a = m + 1 : b = m; } return a ? map[k[a - 1]] : null; }; }
function fixKR(raw) {
  const F = raw.hist_fields, ix = k => F.indexOf(k), iD = ix('date'), iV = ix('market_vxn'), iR = ix('rs20'), iT = ix('ret20'), vx = before((raw.macro || {}).vxn || {}), q = {}; ((raw.market || {}).hist || []).forEach(x => { q[x[0]] = x[3]; }); const qb = before(q); let n = 0, c = 0;
  raw.stocks.forEach(s => { if (!kr(s.ticker)) return; (s.hist || []).forEach(h => { while (h.length <= Math.max(iV, iR)) h.push(null); const v = vx(h[iD]), r = qb(h[iD]); h[iV] = v == null ? null : +v; if (h[iT] != null && r != null) { const z = rd(h[iT] - r); if (h[iR] != null && (z > 0) !== (h[iR] > 0)) c++; h[iR] = z; } n++; }); });
  return [n, c];
}
const clone = o => JSON.parse(JSON.stringify(o)), sub = (raw, old, keep) => { const s = raw.stocks.filter(x => keep(x.ticker)), h = new Set(s.map(x => x.ticker)); return { ...raw, stocks: clone(s.concat(((old || {}).stocks || []).filter(x => keep(x.ticker) && !h.has(x.ticker)))) }; };

/* 시장 폭 — 사이트 함수 marketBreadthOn · breadthByDate에 종목 목록만 바꿔 넣는다 */
function breadths(raw, specs) {
  const page = H.loadPage({}); page.runInPage(`this.__init = j => { state.data = normalize(JSON.parse(j)); state.__all = state.data.stocks; return state.__all.length; };
    this.__br = l => { const S = new Set(JSON.parse(l)); state.data.stocks = state.__all.filter(s => S.has(s.ticker)); state.data._breadthMap = null; _breadthByDate = null; marketBreadthOn('0'); const r = JSON.stringify([state.data._breadthMap || {}, breadthByDate()]); state.data.stocks = state.__all; return r; };`);
  page.__init(JSON.stringify(raw)); const o = {}; for (const k in specs) o[k] = JSON.parse(page.__br(JSON.stringify(specs[k]))); return o;
}
/* 분류마다 같은 무게 — 미국 관심종목에서 ETF · 레버리지를 빼고, 그날 2종목 이상 있는 분류의 평균 */
function catBreadth(raw, tk) {
  const F = raw.hist_fields, iD = F.indexOf('date'), iP = F.indexOf('price'), iM = F.indexOf('ma20'), S = new Set(tk), A = {};
  raw.stocks.forEach(s => { if (!S.has(s.ticker)) return; (s.hist || []).forEach(h => { if (h[iP] == null || h[iM] == null) return; const d = A[h[iD]] || (A[h[iD]] = {}), c = d[s.category] || (d[s.category] = [0, 0]); c[1]++; if (h[iP] > h[iM]) c[0]++; }); });
  const a = {}, b = {}; for (const d in A) { const c = Object.values(A[d]).filter(x => x[1] >= 2), n = Object.values(A[d]).reduce((p, x) => p + x[1], 0); if (n < 20 || c.length < 3) continue; const v = 100 * c.reduce((p, x) => p + x[0] / x[1], 0) / c.length; a[d] = Math.round(v); b[d] = Math.round(v * 10) / 10; } return [a, b];
}
const shift = ([a, b], k) => [Object.fromEntries(Object.entries(a).map(([d, v]) => [d, v == null ? v : v + k])), Object.fromEntries(Object.entries(b).map(([d, v]) => [d, v == null ? v : v + k]))];   // 문턱 30 고정 → 값을 k만큼 옮기면 문턱 30−k와 같다

/* ── 집계 ── */
const bits = (o, k) => { const t = o.tier[k] || 0, f = o.flag[k] || 0; return (t ? 1 : 0) | (t >= 2 ? 2 : 0) | (t === 3 ? 4 : 0) | (f & 1 ? 8 : 0) | (f & 2 ? 16 : 0); };
function book(o) { const px = {}; for (const t in o.px) px[t] = { a: o.px[t], at: new Map(o.px[t].map((x, i) => [x[0], i])) }; return px; }
const hit = a => { let u = 0, d = 0; a.forEach(x => { if (x[0] > 1) u++; else if (x[0] < -1) d++; }); return u + d ? u / (u + d) * 100 : null; }, mean = (a, f) => (a.length ? a.reduce((s, x) => s + f(x), 0) / a.length : null);
function rowsOf(o, px, cost, keep) {   // h → [수익%, 날짜, 종목, 비용, 보유 중 최저%, 비트, 끝날]
  const X = {}; HZ.forEach(h => { X[h] = []; (o.ret[h] || []).forEach(([t, d, e, r]) => { if (keep && !keep(t, d)) return; const P = px[t]; if (!P) return; const i = P.at.get(d), j = P.at.get(e); let lo = null; if (i != null && j != null) { lo = 0; for (let k = i + 1; k <= j; k++) lo = Math.min(lo, (P.a[k][1] / P.a[i][1] - 1) * 100); } X[h].push([r, d, t, cost(t), lo, bits(o, t + '|' + d), e]); }); }); return X;
}
const on = (x, k) => !BIT[k] || (x[5] & BIT[k]);
function cell(a, px, h = 5) { const s = UC.stat(a, '9999'); if (!s) return null; const c = UC.curve(a.map(x => [x[2], x[1]]), px, h); return [s.n, s.hit, s.net, s.pl, c.mdd, s.days, s.mae]; }   // [건수, 적중률, 비용 뺀 평균, 손익비, 최대 낙폭, 날짜 수, 보유 중 평균 하락]
const show = c => (c ? `${c[0]}건 ${c[1]}% ${c[2] > 0 ? '+' : ''}${c[2]} 손익비${c[3]} 낙폭${c[4]} ${c[5]}일` : '—');
function dump(o, out) { fs.writeFileSync(out, JSON.stringify(o)); const s = JSON.stringify(o), b = Buffer.from(require('zlib').gzipSync(s)).toString('base64'); for (let i = 0; i < b.length; i += 6000) console.log('@@' + path.basename(out, '.json') + ' ' + b.slice(i, i + 6000)); console.log(`결과 ${out} ${(s.length / 1024).toFixed(0)}KB`); }

/* ══ §3 원인 분해 ══ */
function why() {
  const DIR = V[1], raw0 = J(path.join(DIR, 'raw.json')), old0 = J(path.join(DIR, 'old.json')), krmk = J(path.join(DIR, 'krmk.json')), G = J(arg('groups')).t, rec = J(path.join(__dirname, '..', 'backtest', 'ticker-record.json')), out = {};
  const oldSet = new Set(Object.keys(rec.records).filter(t => t !== 'QQQ')), now = raw0.stocks.map(s => s.ticker), nowS = new Set(now), all82 = t => oldSet.has(t), cat = Object.fromEntries(raw0.stocks.map(s => [s.ticker, s.category])), nm = Object.fromEntries(raw0.stocks.map(s => [s.ticker, s.name]));
  const grp = t => (G[t] || {}).g || null, hv = t => !!(G[t] || {}).hv, cost = t => (kr(t) ? (['etf', 'lev'].includes(grp(t)) ? COST.krEtf : COST.kr) : COST.us);
  log(`종목 ${now.length} · 기존 ${now.filter(all82).length}`);
  /* ⓪ 한국 종목의 미국 입력 날짜 */
  const A0 = UC.run(clone(raw0)), fx = [fixKR(raw0), fixKR(old0)], A = UC.run(clone(raw0)); log('한국 미국 입력 날짜', JSON.stringify(fx), JSON.stringify(A.same));
  if (Object.values(A.same).some(x => x[2] || x[3])) H.die('신호 날짜가 도움말 표와 다름');
  const px = book(A), P0 = rowsOf(A0, px, cost), X = rowsOf(A, px, cost), from = X[1].reduce((m, x) => (x[1] < m ? x[1] : m), '9999'), to = X[1].reduce((m, x) => (x[1] > m ? x[1] : m), ''); out.span = [from, to]; out.date = {};
  for (const k of ['strong', 'multi', 'strict', 'gold']) { const f = Y => Y[5].filter(x => on(x, k) && kr(x[2])); out.date[k] = [cell(f(P0), px), cell(f(X), px)]; console.log(`  한국 ${KN[k]} 같은 날짜 ${show(out.date[k][0])} → 하루 앞 ${show(out.date[k][1])}`); }

  /* ① 산식 × 종목군 × 시장 폭 */
  const sept = arg('sept') ? fs.readFileSync(arg('sept'), 'utf8') : null, svRun = (source, raw) => { const p = H.loadPage(source ? { source, patch: [['baseOut[h].push({ret:(hs[i+h].price/row.price-1)*100, date:row.last_date});', 'baseOut[h].push({ret:(hs[i+h].price/row.price-1)*100, date:row.last_date, endDate:hs[i+h].last_date, ticker:row.ticker});']] } : { patch: [['baseOut[h].push({ret:(hs[j].price/row.price-1)*100, date:row.last_date, retOpen:openRet(pack,i,j)});', 'baseOut[h].push({ret:(hs[j].price/row.price-1)*100, date:row.last_date, endDate:hs[j].last_date, ticker:row.ticker});']] });
    p.runInPage(`this.__sv = j => { state.data = normalize(JSON.parse(j)); const R = strategyValidation()._phaseRows, o = {}; for (const [k, q] of [['base','base'],['strong','strongBuy'],['multi','multi'],['strict','strict']]) o[k] = ((R[q] || {})[5] || []).map(x => [x.ret, x.date, x.ticker]); return JSON.stringify([LOGIC_VERSION, o]); };`); return JSON.parse(p.__sv(JSON.stringify(raw))); };
  const W = { sep: ['2025-12-08', '2026-09-02'], after: ['2026-09-03', '9999'], all: ['0', '9999'] }, all = t => nowS.has(t), rOld = () => sub(raw0, old0, all82), rAll = () => clone(raw0), pxO = book(UC.run(rOld())); for (const t in px) if (!pxO[t]) pxO[t] = px[t];
  const S = []; if (sept) { const a = svRun(sept, rOld()), b = svRun(sept, rAll()); S.push(['9월 산식 · 기존', a[1], all82], ['9월 산식 · 전체', b[1], all]); out.logic = [a[0]]; }
  const c = svRun(null, rOld()), d = svRun(null, rAll()); (out.logic = out.logic || []).push(c[0]); S.push(['지금 산식 · 기존 · 폭 기존', c[1], all82], ['지금 산식 · 기존 · 폭 전체', d[1], t => all82(t) && all(t)], ['지금 산식 · 기존+추가 미국', d[1], t => all(t) && (all82(t) || !kr(t))], ['지금 산식 · 전체', d[1], all]); out.step = {};
  for (const w in W) { out.step[w] = []; for (const [n, R, keep] of S) { const r = {}; for (const k of ['base', 'strong', 'multi', 'strict']) r[k] = cell(R[k].filter(x => keep(x[2]) && x[1] >= W[w][0] && x[1] <= W[w][1]).map(x => [x[0], x[1], x[2], cost(x[2]), null]), pxO); out.step[w].push([n, r]); console.log(`  ${w} ${n}: ` + ['base', 'strong', 'multi', 'strict'].map(k => KN[k] + ' ' + show(r[k])).join(' | ')); } }
  log('① 끝');

  /* ② 기여도 — 더하면 정확히 (전체 − 기존) */
  const dec = a => a.filter(x => Math.abs(x[0]) > 1), by5 = {}; X[5].forEach(x => (by5[x[2]] = by5[x[2]] || []).push(x)); const bh = Object.fromEntries(Object.entries(by5).map(([t, a]) => [t, hit(a)])), bn = Object.fromEntries(Object.entries(by5).map(([t, a]) => [t, mean(a, x => x[0] - x[3])])); out.contrib = {};
  const mkOf = t => (!kr(t) ? '미국' : ['etf', 'lev'].includes(grp(t)) ? '한국 ETF' : t.endsWith('.KQ') ? '코스닥' : '코스피'), szOf = t => mkOf(t).slice(0, 3) + '·' + ({ blue: '대형', small: '중소형', grow: '성장', etf: 'ETF', lev: '레버리지' }[grp(t)] || '미분류');
  for (const k of ['strong', 'multi', 'strict', 'gold', 'cross']) { const a = X[5].filter(x => on(x, k)), D = dec(a), O = D.filter(x => all82(x[2])), N = D.length, M = a.length, hO = hit(O), nO = mean(a.filter(x => all82(x[2])), x => x[0] - x[3]), T = {}; a.forEach(x => (T[x[2]] = T[x[2]] || []).push(x));
    const bO = mean(O, x => bh[x[2]]), row = {}; for (const t in T) { const q = dec(T[t]), h = hit(T[t]), n = mean(T[t], x => x[0] - x[3]); row[t] = { n: T[t].length, h, b: bh[t], net: n, c: h == null ? 0 : q.length / N * (h - hO), cb: h == null ? 0 : q.length / N * (bh[t] - bO), cn: T[t].length / M * (n - nO) }; }
    const tot = Object.values(row).reduce((p, x) => p + x.c, 0), chk = hit(a) - hO; if (Math.abs(tot - chk) > 1e-6) H.die('기여도 합이 안 맞음 ' + tot + ' ' + chk);
    const agg = f => { const g = {}; for (const t in row) { const q = f(t); if (q == null) continue; const z = g[q] = g[q] || [0, 0, 0, 0, 0]; z[0] += row[t].n; z[1] += row[t].c; z[2] += row[t].cb; z[3] += row[t].cn; z[4]++; } for (const q in g) { const z = a.filter(x => f(x[2]) === q); g[q] = [g[q][4], g[q][0], rd(hit(z), 1), rd(mean(dec(z), x => bh[x[2]]), 1), rd(mean(z, x => x[0] - x[3])), rd(g[q][1]), rd(g[q][2]), rd(g[q][1] - g[q][2]), rd(g[q][3], 3)]; } return g; };
    out.contrib[k] = { old: [O.length, rd(hO, 1), rd(bO, 1), rd(nO)], all: [M, rd(hit(a), 1), rd(mean(D, x => bh[x[2]]), 1), rd(mean(a, x => x[0] - x[3]))], diff: rd(chk), market: agg(mkOf), size: agg(szOf), hv: agg(t => (kr(t) ? '한국·' : '미국·') + (hv(t) ? '고변동' : '보통')), sector: agg(t => (kr(t) ? '한국·' : '미국·') + cat[t]), ticker: Object.fromEntries(Object.entries(row).map(([t, x]) => [t, [x.n, rd(x.h, 1), rd(x.b, 1), rd(x.net), rd(x.c, 3), rd(x.cb, 3), rd(x.cn, 4)]])) };
    console.log(`  ${KN[k]} 기존 ${rd(hO, 1)}% → 전체 ${rd(hit(a), 1)}% (${rd(chk)}%p) ` + Object.entries(out.contrib[k].market).map(([g, z]) => `${g} ${z[5]}(평소 몫 ${z[6]})`).join(' · ')); }
  log('② 끝');

  /* ③ 묶음별 성적 · 지수 초과 */
  const ixs = { us: px.SPY, ks: px['069500.KS'], kq: px['229200.KS'] }, ixr = x => { const P = ixs[!kr(x[2]) ? 'us' : x[2].endsWith('.KQ') ? 'kq' : 'ks']; if (!P) return null; const i = P.at.get(x[1]), j = P.at.get(x[6]); return i == null || j == null ? null : (P.a[j][1] / P.a[i][1] - 1) * 100; }; out.group = {};
  const GF = { '미국': t => !kr(t), '한국': kr, '코스피': t => mkOf(t) === '코스피', '코스닥': t => mkOf(t) === '코스닥', '한국 ETF': t => mkOf(t) === '한국 ETF', '코스피200·코스닥150': t => ['069500.KS', '229200.KS'].includes(t), '한국 대형': t => kr(t) && grp(t) === 'blue', '한국 중소형': t => kr(t) && grp(t) === 'small', '코스피 중소형': t => mkOf(t) === '코스피' && grp(t) === 'small', '코스닥 중소형': t => mkOf(t) === '코스닥' && grp(t) === 'small', '한국 성장': t => kr(t) && grp(t) === 'grow', '한국 고변동': t => kr(t) && hv(t), '한국 보통 변동': t => kr(t) && !hv(t) && !['etf', 'lev'].includes(grp(t)), '미국 대형': t => !kr(t) && grp(t) === 'blue', '미국 중소형': t => !kr(t) && grp(t) === 'small', '미국 성장': t => !kr(t) && grp(t) === 'grow', '미국 고변동': t => !kr(t) && hv(t), '미국 ETF': t => !kr(t) && ['etf', 'lev'].includes(grp(t)) };
  for (const g in GF) { const n = now.filter(GF[g]).length; out.group[g] = { n, s: {} }; for (const k in KN) { out.group[g].s[k] = {}; for (const h of HZ) { const a = X[h].filter(x => on(x, k) && GF[g](x[2])), c0 = cell(a, px, h); if (c0) { const e = a.map(x => [x, ixr(x)]).filter(x => x[1] != null); c0.push(rd(e.length ? mean(e, x => x[0][0] - x[0][3] - x[1]) : null)); } out.group[g].s[k][h] = c0; } } console.log(`  ${g}(${n}) ` + ['base', 'strong', 'strict', 'gold'].map(k => KN[k] + ' ' + show(out.group[g].s[k][5])).join(' | ')); }
  log('③ 끝');

  /* ④ 황금신호 — 조건 바꿔 넣기 */
  const bulbB = before(A.bulb), gk = x => A.gx[x[2] + '|' + x[1]], US = X[5].filter(x => !kr(x[2]) && (x[5] & 1)), KR = X[5].filter(x => kr(x[2]) && (x[5] & 1)), st = x => !!(x[5] & 4); out.gold = {};
  const gput = (n, a) => { out.gold[n] = cell(a, px); console.log('  ' + n + ': ' + show(out.gold[n])); };
  gput('미국 · 지금(시장 조건+상승 신호)', US.filter(x => x[5] & 8)); gput('미국 · 시장 조건 없이 상승 신호만', US.filter(x => gk(x)[0])); gput('미국 · 한국식(상승 신호 또는 볼밴 하단)', US.filter(x => gk(x)[0] || gk(x)[1])); gput('미국 · 시장 조건만', US.filter(x => A.bulb[x[1]] || st(x)));
  gput('한국 · 지금(상승 신호 또는 볼밴 하단)', KR.filter(x => x[5] & 8)); gput('한국 · 상승 신호만', KR.filter(x => gk(x)[0])); gput('한국 · 볼밴 하단만', KR.filter(x => !gk(x)[0] && gk(x)[1])); gput('한국 · 미국식(전날 나스닥 조건 또는 기회신호+상승 신호)', KR.filter(x => gk(x)[0] && (bulbB(x[1]) || st(x)))); gput('한국 · 나스닥 조건만', KR.filter(x => bulbB(x[1]) || st(x))); gput('한국 · 매수신호 중 황금 아님', KR.filter(x => !(x[5] & 8)));
  out.goldShare = { all: X[5].filter(x => x[5] & 8).length, kr: KR.filter(x => x[5] & 8).length, bulbDays: Object.values(A.bulb).filter(Boolean).length };

  /* ⑤ 언제 뜨나(시기) · 무엇을 고르나(종목) */
  const krm = {}; krmk.forEach(x => { const q = A.krsi[x[0]]; krm[x[0]] = x[1] === 'weak' && q != null && q <= 35 ? 'neutral' : x[1]; }); const reg = x => (kr(x[2]) ? krm[x[1]] : A.mk[x[1]]) || null, br = JSON.parse(A.br); out.when = {};
  for (const m of ['미국', '한국']) { const B = X[5].filter(x => kr(x[2]) === (m === '한국')), DM = {}; B.forEach(x => { const z = DM[x[1]] = DM[x[1]] || [0, 0, 0, 0]; z[0] += x[0]; z[1]++; z[2] += x[0] > 1 ? 1 : 0; z[3] += x[0] < -1 ? 1 : 0; }); const b0 = mean(B, x => x[0]); out.when[m] = { base: rd(b0) };
    const ex = { '매수만': x => (x[5] & 1) && !(x[5] & 2), '정밀만': x => (x[5] & 2) && !(x[5] & 4), '기회': x => x[5] & 4, '황금': x => x[5] & 8, '교차': x => x[5] & 16 };
    for (const k in ex) { const a = B.filter(ex[k]); if (!a.length) continue; const dd = mean(a, x => DM[x[1]][0] / DM[x[1]][1]), f = (i) => { const q = a.map(gk).filter(z => z && z[i] != null).map(z => z[i]).sort((p, r) => p - r); return q.length ? rd(q[Math.floor(q.length / 2)], 1) : null; }, rg = {}; a.forEach(x => { const r = reg(x) || '?'; (rg[r] = rg[r] || []).push(x); });
      const ds = [...new Set(a.map(x => x[1]))], up = ds.filter(d => DM[d][2] + DM[d][3] && DM[d][2] / (DM[d][2] + DM[d][3]) > .5).length;
      out.when[m][k] = { c: cell(a, px), avg: rd(mean(a, x => x[0])), time: rd(dd - b0), pick: rd(mean(a, x => x[0]) - dd), ret20: f(2), high: f(3), bb: f(4), rsi: f(5), br: m === '미국' ? rd(mean(a.filter(x => br[x[1]] != null), x => br[x[1]]), 0) : null, upDays: [up, ds.length], reg: Object.fromEntries(Object.entries(rg).map(([r, z]) => [r, [z.length, rd(hit(z), 1), rd(mean(z, x => x[0] - x[3]))]])) };
      const o = out.when[m][k]; console.log(`  ${m} ${k} ${show(o.c)} = 평소 ${rd(b0)} + 시기 ${o.time} + 종목 ${o.pick} | 20일 ${o.ret20}% 고점 ${o.high}% 볼밴 ${o.bb} RSI ${o.rsi} 폭 ${o.br} ` + JSON.stringify(o.reg)); } }
  log('⑤ 끝');

  /* ⑥ 적중률 순위 — 9월 기록(최고 칸) vs 최신 · 앞으로 맞나 */
  const sg = h => X[h].filter(x => x[5] & 1), SG = Object.fromEntries([1, 3, 5, 7].map(h => [h, sg(h)])), rank = (a, b) => { const r = v => { const s = v.map((x, i) => [x, i]).sort((p, q) => p[0] - q[0]), o = []; for (let i = 0; i < s.length;) { let j = i; while (j < s.length && s[j][0] === s[i][0]) j++; for (let k = i; k < j; k++) o[s[k][1]] = (i + j - 1) / 2; i = j; } return o; }, p = r(a), q = r(b), n = a.length, m = (n - 1) / 2; let u = 0, v = 0, w = 0; for (let i = 0; i < n; i++) { u += (p[i] - m) * (q[i] - m); v += (p[i] - m) ** 2; w += (q[i] - m) ** 2; } return v && w ? u / Math.sqrt(v * w) : null; };
  const days = [...new Set(X[1].map(x => x[1]))].sort(), M = { '최고 칸(지금 순위)': (t, a, b) => { const c = [1, 3, 5, 7].map(h => SG[h].filter(x => x[2] === t && x[1] >= a && x[6] <= b)).filter(z => z.length >= 5).map(hit).filter(z => z != null); return c.length ? Math.max(...c) : null; }, '5일 적중률': (t, a, b) => { const z = SG[5].filter(x => x[2] === t && x[1] >= a && x[6] <= b); return z.length >= 5 ? hit(z) : null; } };
  const shr = (K, H) => (t, a, b, g) => { let u = 0, d = 0; H.forEach(h => SG[h].forEach(x => { if (x[2] !== t || x[1] < a || x[6] > b) return; if (x[0] > 1) u++; else if (x[0] < -1) d++; })); return u + d >= 5 * H.length ? (u + K * H.length * g[kr(t) ? 1 : 0]) / (u + d + K * H.length) * 100 : null; }; M['5일 · 평균 쪽으로 당김'] = shr(20, [5]); M['3·5·7일 합 · 당김'] = shr(20, [3, 5, 7]);
  out.rank = {}; const fut = (t, a, b) => { const z = SG[5].filter(x => x[2] === t && x[1] > a && x[1] <= b); return z.length >= 5 ? z : null; };
  for (const [nmw, back] of [['최근 189일', 189], ['최근 1년', 252], ['처음부터', 9999]]) for (const m in M) { const o = []; for (let i = 189; i + 68 < days.length; i += 63) { const b = days[i], a = days[Math.max(0, i - back)], e = days[i + 63], g = [0, 1].map(q => (hit(SG[5].filter(x => kr(x[2]) === !!q && x[1] >= a && x[6] <= b)) || 50) / 100), L = now.map(t => [t, M[m](t, a, b, g), fut(t, b, e)]).filter(x => x[1] != null && x[2]); if (L.length < 20) continue; L.sort((p, q) => q[1] - p[1]); const k = Math.floor(L.length / 3), T = L.slice(0, k).flatMap(x => x[2]), D = L.slice(-k).flatMap(x => x[2]); o.push([b, L.length, rd(rank(L.map(x => x[1]), L.map(x => hit(x[2]) ?? 50))), rd(hit(T), 1), rd(hit(D), 1), rd(mean(T, x => x[0] - x[3])), rd(mean(D, x => x[0] - x[3]))]); }
    out.rank[nmw + ' · ' + m] = o; const z = f => rd(mean(o, f)); console.log(`  순위 ${nmw} · ${m}: 시점 ${o.length} 순위상관 ${z(x => x[2])} 상위1/3 ${z(x => x[3])}% ${z(x => x[5])} 하위1/3 ${z(x => x[4])}% ${z(x => x[6])} · 상위가 나은 시점 ${o.filter(x => x[3] > x[4]).length}`); }
  { const R = rec.records, best = t => { const s = R[t] && R[t].strong; if (!s) return null; const c = [1, 3, 5, 7].map(h => s[h]).filter(z => z && z.n >= 5 && z.rate != null).map(z => z.rate); return c.length ? Math.max(...c) : null; }, L = now.map(t => [t, best(t), SG[5].filter(x => x[2] === t && x[1] >= '2026-09-03'), SG[5].filter(x => x[2] === t)]).filter(x => x[1] != null), F = L.filter(x => x[2].length >= 5); F.sort((p, q) => q[1] - p[1]); const k = Math.floor(F.length / 3);
    out.sept = { n: L.length, f: F.length, rho: rd(rank(F.map(x => x[1]), F.map(x => hit(x[2]) ?? 50))), rho3y: rd(rank(L.filter(x => x[3].length >= 15).map(x => x[1]), L.filter(x => x[3].length >= 15).map(x => hit(x[3]) ?? 50))), top: cell(F.slice(0, k).flatMap(x => x[2]), px), bot: cell(F.slice(-k).flatMap(x => x[2]), px), t: Object.fromEntries(L.map(x => [x[0], [x[1], x[2].length, rd(hit(x[2]), 1), x[3].length, rd(hit(x[3]), 1)]])), total: [1, 3, 5, 7].map(h => { let n = 0, u = 0, m = 0; for (const t in R) { const z = (R[t].strong || {})[h]; if (!z || t === 'QQQ') continue; n += z.n; if (z.rate != null) { u += z.n * z.rate; m += z.n; } } return [h, n, rd(u / m, 1)]; }) };
    console.log('  9월 순위 → 9/3 뒤', JSON.stringify({ ...out.sept, t: undefined })); }

  /* ⑦ 가장 좋은 칸도 50% 미만인 종목 */
  out.low = {}; now.forEach(t => { const r = {}; for (const k of ['strong', 'multi', 'strict', 'gold', 'cross']) { let b = null; for (const h of HZ) { const a = X[h].filter(x => x[2] === t && on(x, k)), q = hit(a); if (a.length >= 5 && q != null && (!b || q > b[1])) b = [h, rd(q, 1), a.length, rd(mean(a, x => x[0] - x[3]))]; } if (b) r[k] = b; } const c = Object.values(r).filter(x => x[2] >= 15); if (c.some(x => x[1] < 50) || (r.strong && r.strong[1] < 52)) out.low[t] = r; });
  for (const t in out.low) console.log(`  50% 미만 칸 있음 ${nm[t]}(${t}) ` + Object.entries(out.low[t]).map(([k, b]) => `${KN[k]} ${b[1]}%(${b[0]}일·${b[2]}건·${b[3]})`).join(' '));
  out.names = Object.fromEntries(now.filter(kr).map(t => [t, nm[t]])); dump(out, arg('out', 'why.json')); log('끝');
}

/* ══ §4 시장 폭 다섯 방식 ══ */
const SIG4 = ['strong', 'multi', 'strict', 'gold'];
function breadth() {
  const RF = V[1], OF = V[2] && V[2] !== '-' && !V[2].startsWith('--') ? V[2] : null, raw = J(RF), old = OF ? J(OF) : null, G = J(arg('groups')).t, ND = +arg('draw', 20), JB = +arg('jobs', 4), TMP = arg('tmp', fs.mkdtempSync(path.join(require('os').tmpdir(), 'mb-')));
  fixKR(raw); if (old) fixKR(old); const rec = J(path.join(__dirname, '..', 'backtest', 'ticker-record.json')).records, old82 = new Set(Object.keys(rec).filter(t => t !== 'QQQ')), now = raw.stocks.map(s => s.ticker), nowS = new Set(now), ret = (old ? old.stocks : []).map(s => s.ticker).filter(t => !nowS.has(t)), allr = { ...raw, stocks: raw.stocks.concat((old ? old.stocks : []).filter(s => !nowS.has(s.ticker))) };
  const us = t => !kr(t), et = t => ['etf', 'lev'].includes((G[t] || {}).g), fixed = [...now, ...ret].filter(t => old82.has(t) && us(t)), R = {}, rng = (s => () => { s |= 0; s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; })(20270102);
  const L = { V0: now, V0o: now.filter(t => old82.has(t)).concat(ret.filter(t => old82.has(t))), V1: fixed, V3: now.filter(us) }; L.V3o = L.V0o.filter(us);
  for (let i = 0; i < ND; i++) { const u = now.filter(us), dr = new Set(); while (dr.size < 20) dr.add(u[Math.floor(rng() * u.length)]); R[i] = dr; L['V0r' + i] = now.filter(t => !dr.has(t)); L['V3r' + i] = L['V0r' + i].filter(us); }
  const B = breadths(allr, L), C = k => catBreadth(allr, k.filter(t => us(t) && !et(t))); B.V4a = C(now); B.V4ao = C(L.V0o); for (let i = 0; i < ND; i++) B['V4ar' + i] = C(L['V0r' + i]);
  const m = J(arg('members')), idx = (o, f) => { const a = {}, b = {}; for (const d in o) { const v = f(o[d]); if (v == null) continue; a[d] = Math.round(v); b[d] = Math.round(v * 10) / 10; } return [a, b]; }; B.V2a = idx(m.SPX, x => (x[1] >= 50 ? 100 * x[2] / x[1] : null)); B.V2b = idx(m.NDX, x => (x[1] >= 20 ? 100 * x[2] / x[1] : null)); B.V4b = idx(m.SPX, x => x[3]);
  const VS = ['V0', 'V1', 'V2a', 'V2b', 'V3', 'V4a', 'V4b'], jobs = []; VS.forEach(v => [0, 5, -5].forEach(k => jobs.push([v + (k ? (k > 0 ? '@25' : '@35') : ''), shift(B[v], k)]))); ['V0o', 'V3o', 'V4ao', ...Array.from({ length: ND }, (_, i) => ['V0r' + i, 'V3r' + i, 'V4ar' + i]).flat()].forEach(v => jobs.push([v, B[v]]));
  const rawU = { ...allr, stocks: allr.stocks.filter(s => us(s.ticker)) }; fs.writeFileSync(path.join(TMP, 'raw.json'), JSON.stringify(rawU)); fs.writeFileSync(path.join(TMP, 'jobs.json'), JSON.stringify(jobs)); log(`종목 미국 ${rawU.stocks.length} (지금 ${now.filter(us).length} · 기준 목록 ${fixed.length}) · 계산 ${jobs.length}번`);
  /* 앵커 — 종목 전부로 낸 시장 폭을 밖에서 넣은 결과가 사이트가 스스로 낸 결과와 같은가 */
  const own = UC.run(clone(raw)); { const q = UC.run(clone(raw), { br: JSON.stringify(B.V0[0]), qb: JSON.stringify(B.V0[1]) }); if (JSON.stringify(q.tier) !== JSON.stringify(own.tier) || JSON.stringify(q.flag) !== JSON.stringify(own.flag)) H.die('시장 폭 주입 결과가 사이트와 다름'); } log('앵커 통과');
  /* 한 작업을 한 번에 하나씩 새 프로그램으로 돌린다 — 한 프로그램이 여러 번 계산하면 기억 공간이 쌓여 멈춘다 */
  let next = 0; const lane = async () => { while (next < jobs.length) { const i = next++; await new Promise((ok, no) => { const c = cp.spawn(process.execPath, ['--max-old-space-size=3500', __filename, 'work', TMP, String(i)], { stdio: 'inherit' }); c.on('exit', x => (x ? no(new Error('작업 ' + i + ' 실패')) : ok())); }); } };
  return Promise.all(Array.from({ length: JB }, lane)).then(() => { const O = {}; jobs.forEach(([id], i) => { O[id] = J(path.join(TMP, `o${i}.json`)); }); const A = J(path.join(TMP, 'base.json')); score(A, O, B, { now, old82, VS, ND, R, us }); });
}
function work() { const [, TMP, i] = V, t = Date.now(), [id, b] = J(path.join(TMP, 'jobs.json'))[+i], r = UC.run(J(path.join(TMP, 'raw.json')), { br: JSON.stringify(b[0]), qb: JSON.stringify(b[1]) }); fs.writeFileSync(path.join(TMP, `o${i}.json`), JSON.stringify({ tier: Object.fromEntries(Object.entries(r.tier).filter(x => x[1])), flag: Object.fromEntries(Object.entries(r.flag).filter(x => x[1] & 1).map(x => [x[0], 1])) })); if (id === 'V0') fs.writeFileSync(path.join(TMP, 'base.json'), JSON.stringify({ ret: r.ret, px: r.px })); if (+i % 10 === 0) log(`  ${i}번째 · ${((Date.now() - t) / 1000).toFixed(0)}초`); }
function score(A, O, B, { now, old82, VS, ND, R, us }) {
  const px = book(A), cost = () => COST.us, out = { v: {}, same: {}, drop: {}, low: {} }, X = id => rowsOf({ ...O[id], ret: A.ret }, px, cost), base = X('V0'), days = [...new Set(base[1].map(x => x[1]))].sort(); out.span = [days[0], days[days.length - 1], days.length];
  const LV = { strong: 1, multi: 2, strict: 3 }, keys = (id, k, f) => { const o = O[id], s = new Set(); if (k === 'gold') { for (const q in o.flag) if (f(q.split('|')[0])) s.add(q); } else for (const q in o.tier) if (o.tier[q] >= LV[k] && f(q.split('|')[0])) s.add(q); return s; }, same = (a, b) => { let i = 0; a.forEach(q => { if (b.has(q)) i++; }); return rd(i / Math.max(1, a.size, b.size) * 100, 2); };
  const f82 = t => old82.has(t) && us(t) && now.includes(t); for (const [v, o] of [['V0', 'V0o'], ['V3', 'V3o'], ['V4a', 'V4ao']]) out.same[v] = Object.fromEntries(SIG4.map(k => [k, same(keys(v, k, f82), keys(o, k, f82))])); ['V1', 'V2a', 'V2b', 'V4b'].forEach(v => { out.same[v] = Object.fromEntries(SIG4.map(k => [k, 100])); });
  for (const v of ['V0', 'V3', 'V4a']) out.drop[v] = Object.fromEntries(SIG4.map(k => { const z = Array.from({ length: ND }, (_, i) => { const f = t => now.includes(t) && !R[i].has(t); return same(keys(v, k, f), keys(v + 'r' + i, k, f)); }).sort((a, b) => a - b); return [k, [z[0], z[Math.floor(z.length / 2)], z[z.length - 1]]]; }));
  const D0 = Object.fromEntries(SIG4.map(k => [k, base[5].filter(x => on(x, k))]));
  for (const v of VS) for (const s of ['', '@25', '@35']) { const Y = X(v + s), r = {}; for (const k of SIG4) { r[k] = { h: {} }; for (const h of (s ? [5] : [1, 3, 5, 10, 20])) r[k].h[h] = cell(Y[h].filter(x => on(x, k)), px, h);
      if (v !== 'V0') { const ref = s ? X('V0' + s)[5].filter(x => on(x, k)) : D0[k], mine = Y[5].filter(x => on(x, k)), M = new Map(days.map(d => [d, [0, 0, 0, 0, 0, 0, 0, 0]])); [[mine, 0], [ref, 4]].forEach(([a, c]) => a.forEach(x => { const q = M.get(x[1]); if (!q) return; if (x[0] > 1) q[c]++; else if (x[0] < -1) q[c + 1]++; q[c + 2] += x[0] - x[3]; q[c + 3]++; }));
        r[k].dh = UC.boot(days, d => M.get(d), z => (z[0] + z[1] && z[4] + z[5] ? (z[0] / (z[0] + z[1]) - z[4] / (z[4] + z[5])) * 100 : null)); r[k].dn = UC.boot(days, d => M.get(d), z => (z[3] && z[7] ? z[2] / z[3] - z[6] / z[7] : null)); } }
    out.v[v + s] = r; if (!s) { const a = B[v][0], dd = days.filter(d => a[d] != null), lo = dd.filter(d => a[d] < 30); let ep = 0, last = -99; dd.forEach((d, i) => { if (a[d] < 30) { if (i - last > 20) ep++; last = i; } }); out.low[v] = [lo.length, ep, dd.length]; } }
  for (const v of VS) { const s = out.same[v], m = Math.min(...SIG4.map(k => s[k])); console.log(`${v} 신호 일치 ${SIG4.map(k => KN[k] + s[k]).join(' ')} · 30% 아래 ${out.low[v][0]}일 ${out.low[v][1]}번 · 20개 빼기(가운데/최저) ${out.drop[v] ? SIG4.map(k => KN[k] + out.drop[v][k][1] + '/' + out.drop[v][k][0]).join(' ') : '그대로'}`);
    for (const k of SIG4) { const r = out.v[v][k]; console.log(`   ${KN[k]} 5일 ${show(r.h[5])}` + (r.dh ? ` · V0와 차이 적중 ${r.dh.v} [${r.dh.lo}~${r.dh.hi}] 평균 ${r.dn.v} [${r.dn.lo}~${r.dn.hi}]` : '') + ` · 10일 ${show(r.h[10])} · 20일 ${show(r.h[20])}`); }
    if (v !== 'V0') { const ok = s0 => SIG4.every(k => { const r = out.v[v + s0][k]; return r.dh.v >= -0.5 && r.dn.v >= -0.05; }), md = SIG4.every(k => out.v[v][k].h[5] && out.v.V0[k].h[5] && out.v[v][k].h[5][4] >= out.v.V0[k].h[5][4] - 2); out.v[v].judge = { same: m >= 99.5, perf: ok(''), mdd: md, n25: ok('@25'), n35: ok('@35'), better: SIG4.filter(k => out.v[v][k].dh.lo > 0 || out.v[v][k].dn.lo > 0) }; console.log('   판정 ' + JSON.stringify(out.v[v].judge)); } }
  dump(out, arg('out', 'br.json')); log('끝');
}

if (require.main === module) { const m = V[0]; if (m === 'why') why(); else if (m === 'breadth') breadth().catch(e => { console.error(e); process.exit(1); }); else if (m === 'work') work(); else H.die('why | breadth'); }
