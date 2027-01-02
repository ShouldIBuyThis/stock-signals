#!/usr/bin/env node
/**
 * 종목군 재검증 ③ — 기존 종목 · 추가한 종목 · 지금 전체를 같은 기간 · 같은 산식으로 다시 센다(읽기 전용 · 원장 아님).
 * 기준은 docs/2027-01-02-종목군-재검증-기준.md에 먼저 적었다. 여기서 바꾸지 않는다.
 *
 * 매주 신호 품질 · 종목 추가 확인의 기준은 docs/2027-01-02-종목군-품질점검-기준.md.
 *
 * 산식은 다시 짜지 않는다 — index.html의 strategyValidation(실적 제외 · h거래일 뒤 수익) · evaluate · multiSignalRank · sbDailyTier ·
 *   goldMarketOk · goldKrBand · sbItemsFor · patternWidgetRows · washoutLevel, main-ui.js의 stOf · bothOf · xRows · xParts(교차)를 그대로 부른다.
 *
 * 사용: node tools/universe-check.js <폴더> --groups backtest/universe/groups.json --out backtest/universe-check.json
 *        [--marks backtest/universe-marks.json] [--rates backtest/hit-rates.json] [--prev backtest/universe-check.json] [--dir backtest/universe] [--why weekly|added|removed|first]
 *   <폴더> = tools/universe-data.py가 만든 raw.json · old.json · krmk.json
 *   --from <결과.json> : 다시 계산하지 않고 이미 만든 결과에서 화면용 파일만 쓴다
 */
const fs = require('fs'), path = require('path'), H = require('./_harness');
const V = process.argv.slice(2), arg = (k, d) => { const i = V.indexOf('--' + k); return i < 0 ? d : V[i + 1]; };
const DIR = V[0], J = f => JSON.parse(fs.readFileSync(f, 'utf8')), HZ = [1, 3, 5, 7, 10, 20], SIG = ['base', 'strong', 'multi', 'strict', 'gold', 'cross', 'crossx'];
const COST = { us: 0.24, kr: 0.34, krEtf: 0.14 };                       /* 왕복 비용(%) */
const RH = [1, 3, 5, 7], RK = ['strong', 'multi', 'strict', 'gold'];      /* 종목별 성적을 남기는 기간과 신호 */
const MIN = { badge: 15, out: 30, pre: 10 };                            /* 종목별 분류에 필요한 5일 표본 */
const kr = t => /\.(KS|KQ)$/.test(t), rd = (x, k = 2) => (x == null || !isFinite(x) ? null : Math.round(x * 10 ** k) / 10 ** k);

/* ── 화면 코드로 하루하루의 신호와 수익을 뽑는다 ── */
const MU = fs.readFileSync(path.join(__dirname, '..', 'main-ui.js'), 'utf8');
const cut = name => { const a = MU.indexOf(`  function ${name}(`); if (a < 0) H.die('main-ui.js에 ' + name + ' 없음'); const b = MU.indexOf('\n  }', a); return MU.slice(a, b + 4); };
const XSRC = `var __X = (() => { const K = a => a, E = a => a, EN = () => false, TRX = a => a, L = k => k, isBull = k => k === "green" || k === "blue",
  clean = n => String(n || "").replace(/ \\(사이트 판정\\)| \\(희귀 고적중 후보\\)/g, ""), pwName = w => w.code;
  ${['stOf', 'bothOf', 'xRows', 'xParts', 'crossOf'].map(cut).join('\n')}
  return { f: s => stOf(crossOf(s)), xp: xParts }; })();`;
const PATCH = [['baseOut[h].push({ret:(hs[j].price/row.price-1)*100, date:row.last_date, retOpen:openRet(pack,i,j)});',
  'baseOut[h].push({ret:(hs[j].price/row.price-1)*100, date:row.last_date, endDate:hs[j].last_date, ticker:row.ticker, retOpen:openRet(pack,i,j)});']];

function run(raw, opt = {}) {
  /* VXN — validation-3y.js와 같은 처리(빈 칸만 채운다) */
  const F = raw.hist_fields, iD = F.indexOf('date'), iV = F.indexOf('market_vxn'), VX = (raw.macro || {}).vxn || {};
  if (iV >= 0) for (const s of raw.stocks) for (const r of s.hist || []) { while (r.length <= iV) r.push(null); if (r[iV] == null && VX[r[iD]] != null) r[iV] = +VX[r[iD]]; }
  const page = H.loadPage({ patch: PATCH }); page.runInPage(XSRC);
  page.runInPage(`this.__run = (j, br, qb) => { const RAW = JSON.parse(j); state.data = normalize(RAW);
    if (br) { state.data._breadthMap = JSON.parse(br); _breadthByDate = JSON.parse(qb); }                  /* 뺀 종목을 셀 때 시장 폭은 지금 종목군의 값 그대로 */
    /* 나스닥 전용 등급의 날짜별 입력(연속 하락 · VXN) — 화면 qqqSignalHistory()가 이 값으로 현재 규칙을 매긴다 */
    { const VX = (RAW.macro || {}).vxn || {}, q = qqqBenchmarkStock(), hs = (q && histStocks(q)) || []; let st = 0;
      if (Object.keys(VX).length) state.data.qqq_signal_hist = hs.map((h, i) => { const p = hs[i - 1]; st = p && has(h.price) && has(p.price) && h.price < p.price ? st + 1 : 0; return { date: h.last_date, streak: st, vxn: VX[h.last_date] ?? null, vxn_prev: p ? VX[p.last_date] ?? null : null, breadth: null }; }); }
    const sv = strategyValidation(), R = sv._phaseRows, out = { ret: {}, tier: {}, flag: {}, px: {}, chk: {} };
    [1,3,5,7,10,20].forEach(h => { out.ret[h] = R.base[h].map(x => [x.ticker, x.date, x.endDate, x.ret]); });
    ['strongBuy','multi','strict'].forEach(k => { out.chk[k] = R[k][1].map(x => x.ticker + '|' + x.date); });
    const by = new Map(), rows = new Map(), bulb = new Map();
    allStocks().forEach(s => { if (s._benchmark) return; const hs = histStocks(s); if (!hs || !hs.length) return; const ew = earningsWindowsForValidation(s, hs), L = [];
      out.px[s.ticker] = hs.filter(h => h.last_date && has(h.price)).map(h => [h.last_date, h.price]);
      hs.forEach((h, i) => { if (!h.last_date || !has(h.price) || !h.price || h._qa) return; const row = Object.assign({}, s, h); if (i > 0) withPrev(row, hs[i - 1]);
        row._prevOverallGrade = i > 0 ? evaluate(hs[i - 1]).grade : null; row.sig = evaluate(row); row.earnings_hold = false; row.ext_pair = num(h.ext_pair); row.ext_root = num(h.ext_root);
        row._b = ew.blocked.has(h.last_date); L.push(row); if (!row._b) (by.get(h.last_date) || by.set(h.last_date, []).get(h.last_date)).push(row); });
      rows.set(s.ticker, L); });
    by.forEach((u, d) => { const mm = new Map(multiSignalRank(u).map(x => [x.ticker, x])); u.forEach(r => { const t = sbDailyTier(r, mm); r._t = t === '💡 기회신호' ? 3 : t === '정밀신호' ? 2 : t === '매수신호' ? 1 : 0;
      if (!r._t) return; out.tier[r.ticker + '|' + d] = r._t;
      if (!isKR(r.ticker) && !bulb.has(d)) bulb.set(d, qqqBulbOn(d));
      /* 황금신호 — goldMarketOk(나스닥 조건)와 상승 캔들(한국은 볼밴 하단도). 미국의 장중 조건은 3년 자료가 없어 뺀다 */
      const mk = isKR(r.ticker) || t === '💡 기회신호' ? goldMarketOk(r, d, t) : bulb.get(d);
      if (mk && (sbItemsFor(r, { main: true }).some(x => !x.site && !x.noGold && (x.kind === 'green' || x.kind === 'blue')) || (isKR(r.ticker) && goldKrBand(r)))) { r._g = 1; out.flag[r.ticker + '|' + d] = 1; } }); });
    /* 교차신호 — 최근 3거래일(오늘 포함) 안에 켜진 매수 신호 + 오늘 뜬 상승 쪽 신호 */
    rows.forEach((L, t) => L.forEach((r, i) => { if (r._b) return; let buy = null; for (let k = i; k > i - 3 && k >= 0; k--) { const q = L[k]; if (q._b || !q._t) continue; const v = q._g ? 4 : q._t; if (!buy || v > buy) buy = v; }
      if (!buy) return; const S = Object.assign(__X.f(r), { buy: ['', 'strong', 'multi', 'strict', 'gold'][buy] }), a = __X.xp(S);
      if (a.length < 2) return; const key = t + '|' + r.last_date, R2 = xr(S); out.flag[key] = (out.flag[key] || 0) + 2 + (R2 ? 4 : 0); }));
    function xr(S) { const S2 = Object.assign({}, S, { bull: S.bull.map(g => g.filter(x => !x.site)).filter(g => g.length), bullX: S.bullX.map(g => g.filter(x => !x.site)).filter(g => g.length) }); return __X.xp(S2).length > 1; }
    const mh = {}; ((state.data.market || {}).hist || []).forEach(x => { if (Array.isArray(x)) mh[x[0]] = washoutLevel(x[1], String(x[0])); });
    marketBreadthOn('0'); out.mk = mh; out.br = JSON.stringify(state.data._breadthMap || {}); out.qb = JSON.stringify(breadthByDate());
    const K = allStocks().find(x => x.ticker === '069500.KS'); out.krsi = K ? Object.fromEntries((histStocks(K) || []).map(h => [h.last_date, h.rsi])) : {};
    out.logic = typeof LOGIC_VERSION !== 'undefined' ? LOGIC_VERSION : null; out.table = Object.fromEntries([['strict', sv._strict], ['multi', sv.multi], ['strong', sv._strongBuy], ['base', sv._baseline]].map(([k, o]) => [k, Object.fromEntries([1,3,5].map(h => [h, [(o[h] || {}).n || 0, (o[h] || {}).rate ?? null]]))]));
    return JSON.stringify(out); };`);
  const o = JSON.parse(page.__run(JSON.stringify(raw), opt.br || '', opt.qb || ''));
  /* 자체 점검 — 내가 붙인 신호가 도움말 표의 표본과 정확히 같은 날인지 */
  const have = new Set(o.ret[1].map(x => x[0] + '|' + x[1])), mine = { strongBuy: [], multi: [], strict: [] };
  for (const k in o.tier) if (have.has(k)) { mine.strongBuy.push(k); if (o.tier[k] >= 2) mine.multi.push(k); if (o.tier[k] === 3) mine.strict.push(k); }
  o.same = Object.fromEntries(Object.keys(mine).map(k => { const A = new Set(mine[k]), B = new Set(o.chk[k]); return [k, [A.size, B.size, [...A].filter(x => !B.has(x)).length, [...B].filter(x => !A.has(x)).length]]; }));
  return o;
}

/* 한국 종목의 미국 입력(VXN · QQQ 20거래일 수익률)은 그 날짜보다 앞선 마지막 미국장 값 — 원장을 쓰는 main.py us_value_before와 같은 규칙.
   자료를 만드는 backfill_backtest.py는 같은 날짜 값(한국장이 끝난 몇 시간 뒤에 나오는 값)을 붙여 두어서 세기 전에 바로잡는다 */
function before(map) { const k = Object.keys(map).filter(d => map[d] != null).sort(); return d => { let a = 0, b = k.length; while (a < b) { const m = (a + b) >> 1; k[m] < d ? a = m + 1 : b = m; } return a ? map[k[a - 1]] : null; }; }
function fixKR(raw) {
  const F = raw.hist_fields, ix = k => F.indexOf(k), iD = ix('date'), iV = ix('market_vxn'), iR = ix('rs20'), iT = ix('ret20'), vx = before((raw.macro || {}).vxn || {}), qb = before(Object.fromEntries(((raw.market || {}).hist || []).map(x => [x[0], x[3]])));
  raw.stocks.forEach(s => { if (!kr(s.ticker)) return; (s.hist || []).forEach(h => { while (h.length <= Math.max(iV, iR)) h.push(null); const v = vx(h[iD]), r = qb(h[iD]); if (iV >= 0) h[iV] = v == null ? null : +v; if (iR >= 0 && h[iT] != null && r != null) h[iR] = rd(h[iT] - r); }); });
  return raw;
}

/* ── 집계 ── */
function stat(a, mid) {                                                  /* a = [수익%, 날짜, 종목, 비용, 보유 중 최저%] */
  if (!a.length) return null;
  const m = (x, f) => (x.length ? x.reduce((s, v) => s + f(v), 0) / x.length : null), up = a.filter(x => x[0] > 1), dn = a.filter(x => x[0] < -1), w = a.filter(x => x[0] > 0), l = a.filter(x => x[0] < 0);
  const hit = b => { const u = b.filter(x => x[0] > 1).length, d = b.filter(x => x[0] < -1).length; return u + d ? rd(u / (u + d) * 100, 1) : null; }, f = a.filter(x => x[1] < mid), b = a.filter(x => x[1] >= mid), ma = m(a.filter(x => x[4] != null), x => x[4]);
  const gw = m(w, x => x[0]), gl = m(l, x => -x[0]);
  return { n: a.length, hit: up.length + dn.length ? rd(up.length / (up.length + dn.length) * 100, 1) : null, avg: rd(m(a, x => x[0])), net: rd(m(a, x => x[0] - x[3])), pl: gw && gl ? rd(gw / gl) : null,
    mae: rd(ma), worst: rd(a.reduce((z, x) => (x[4] != null && x[4] < z ? x[4] : z), 0)), days: new Set(a.map(x => x[1])).size, tk: new Set(a.map(x => x[2])).size, hf: hit(f), hb: hit(b), nf: rd(m(f, x => x[0] - x[3])), nb: rd(m(b, x => x[0] - x[3])) };
}
/* 신호가 뜰 때마다 같은 돈으로 5거래일씩 들고 있었을 때의 자산 곡선 → 가장 크게 줄어든 폭 */
function curve(a, px, h = 5) {
  const day = new Map();
  for (const [t, d] of a) { const P = px[t], i = P.at.get(d); for (let k = 1; k <= h && i + k < P.a.length; k++) { const D = P.a[i + k][0], r = P.a[i + k][1] / P.a[i + k - 1][1] - 1, x = day.get(D) || day.set(D, [0, 0]).get(D); x[0] += r; x[1]++; } }
  let e = 1, top = 1, dd = 0; [...day.keys()].sort().forEach(d => { const x = day.get(d); e *= 1 + x[0] / x[1]; top = Math.max(top, e); dd = Math.min(dd, e / top - 1); });
  return { end: rd((e - 1) * 100, 1), mdd: rd(dd * 100, 1), days: day.size };
}
/* 같은 난수(고정 씨앗)로 20거래일 묶음을 다시 뽑는다 */
const rng = s => () => { s |= 0; s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
function boot(days, acc, val, B = 2000) {                               /* acc(날짜) → 더할 수 있는 숫자 배열 · val(합) → 통계량 */
  const bl = []; for (let i = 0; i < days.length; i += 20) { const s = days.slice(i, i + 20).map(acc); bl.push(s[0].map((_, k) => s.reduce((p, x) => p + x[k], 0))); }
  const r = rng(20270102), o = [], sum = ix => bl[0].map((_, k) => ix.reduce((p, i) => p + bl[i][k], 0)), v = val(sum(bl.map((_, i) => i)));
  for (let b = 0; b < B; b++) { const x = val(sum(bl.map(() => Math.floor(r() * bl.length)))); if (x != null && isFinite(x)) o.push(x); }
  o.sort((p, q) => p - q); return { v: rd(v, 2), lo: rd(o[Math.floor(o.length * .025)], 2), hi: rd(o[Math.floor(o.length * .975)], 2) };
}

/* 신호 품질 — 최근 60거래일에 뜬 신호가 평소보다 앞선 폭을, 겹치지 않는 지난 60거래일 묶음들과 견준다 */
const CALC = 2;   // 세는 방법의 번호 — 2: 한국 종목의 미국 입력을 하루 앞 값으로 바로잡음. 번호가 다른 결과끼리는 지난주 차이를 내지 않는다
const Q = { win: 60, step: 5, min: 50, p: .1, same: 99, hit: .5, net: .05 };
function quality(rows, dates, on) {
  const sum = (a, b, k) => { let u = 0, d = 0, bu = 0, bd = 0, s = 0, n = 0; rows.forEach(x => { const i = x[6]; if (i < a || i >= b) return; const U = x[0] > 1, D = x[0] < -1; if (U) bu++; if (D) bd++; if (on(x, k)) { if (U) u++; if (D) d++; s += x[0] - x[3]; n++; } }); return { n, hit: u + d ? u / (u + d) * 100 : null, base: bu + bd ? bu / (bu + bd) * 100 : null, net: n ? s / n : null }; };
  const at = new Map(dates.map((d, i) => [d, i])); let hi = 0; rows.forEach(x => { x[6] = at.get(x[1]); if (x[6] != null && x[6] >= hi) hi = x[6] + 1; }); const o = {};
  for (const k of SIG.slice(1, 6)) { const z = sum(hi - Q.win, hi, k), P = []; for (let e = hi - Q.win; e >= Q.win; e -= Q.step) { const w = sum(e - Q.win, e, k); if (w.n >= Q.min) P.push(w.hit - w.base); } P.sort((a, b) => a - b);
    const lo = P.length >= 10 ? P[Math.floor(P.length * Q.p)] : null, ed = z.hit == null ? null : z.hit - z.base; o[k] = [z.n, rd(z.hit, 1), rd(z.base, 1), rd(z.net), rd(lo, 1), z.n < Q.min || lo == null ? 'few' : ed < lo && z.net < 0 ? 'weak' : 'ok']; }
  return o;                                                                /* [최근 60거래일 건수, 적중률, 평소, 비용 뺀 평균, 지난 묶음들의 하위 10% 폭, 판정] */
}

function build(data, groups, fixedSet, last) {
  const t0 = Date.now(); fixKR(data.raw); fixKR(data.old); const A = run(data.raw), G = groups.t, log = m => console.log(`[${((Date.now() - t0) / 1000).toFixed(0)}초] ${m}`);
  log('지금 종목군 ' + JSON.stringify(A.same)); const bad = Object.values(A.same).some(x => x[2] || x[3]); if (bad) H.die('신호 날짜가 도움말 표와 다름');
  const R = run(data.old, { br: A.br, qb: A.qb }); log('뺀 종목 ' + JSON.stringify(R.same));
  const now = Object.keys(A.px), gone = Object.keys(R.px).filter(t => !A.px[t]), all = [...now, ...gone], old = new Set(fixedSet.filter(t => t !== 'QQQ'));
  const px = {}; [[A, now], [R, gone]].forEach(([o, L]) => L.forEach(t => { px[t] = { a: o.px[t], at: new Map(o.px[t].map((x, i) => [x[0], i])) }; }));
  const grp = t => (G[t] || {}).g || null, hv = t => !!(G[t] || {}).hv, cost = t => (kr(t) ? (['etf', 'lev'].includes(grp(t)) ? COST.krEtf : COST.kr) : COST.us);
  const krm = {}; (data.krmk || []).forEach(x => { const q = A.krsi[x[0]]; krm[x[0]] = x[1] === 'weak' && q != null && q <= 35 ? 'neutral' : x[1]; });
  const regime = (t, d) => (kr(t) ? krm[d] : A.mk[d]) || null;
  /* 한 줄 = 종목·날짜·기간별 수익. 신호 표시는 비트로: 1 매수 2 정밀 4 기회 8 황금 16 교차 32 교차(당일 매수신호 자체는 빼고) */
  const X = {}, bit = (o, k) => { const t = o.tier[k] || 0, f = o.flag[k] || 0; return (t ? 1 : 0) | (t >= 2 ? 2 : 0) | (t === 3 ? 4 : 0) | (f & 1 ? 8 : 0) | (f & 2 ? 16 : 0) | (f & 4 ? 32 : 0); };
  HZ.forEach(h => { X[h] = []; [[A, null], [R, new Set(gone)]].forEach(([o, only]) => o.ret[h].forEach(([t, d, e, r]) => { if ((only && !only.has(t)) || !px[t]) return; const P = px[t], i = P.at.get(d), j = P.at.get(e); let lo = null;
    if (i != null && j != null) { lo = 0; for (let k = i + 1; k <= j; k++) lo = Math.min(lo, (P.a[k][1] / P.a[i][1] - 1) * 100); } X[h].push([r, d, t, cost(t), lo, bit(o, t + '|' + d)]); })); });
  const dates = [...new Set(X[1].map(x => x[1]))].sort(), mid = dates[Math.floor(dates.length / 2)], B = { base: 0, strong: 1, multi: 2, strict: 4, gold: 8, cross: 16, crossx: 32 }, on = (x, k) => k === 'base' || (x[5] & B[k]);
  const table = (f, hz = HZ, sig = SIG) => Object.fromEntries(sig.map(k => [k, Object.fromEntries(hz.map(h => [h, stat(X[h].filter(x => on(x, k) && f(x[2], x[1])), mid)]))]));
  const nowS = new Set(now), S = { old: t => old.has(t), add: t => nowS.has(t) && !old.has(t), all: t => nowS.has(t), gone: t => !nowS.has(t), allx: () => true, oldus: t => old.has(t) && !kr(t), oldkr: t => old.has(t) && kr(t), addus: t => nowS.has(t) && !old.has(t) && !kr(t), addkr: t => nowS.has(t) && !old.has(t) && kr(t),
    us: t => nowS.has(t) && !kr(t), kr: t => nowS.has(t) && kr(t), usx: t => !kr(t), krx: kr };   /* us·kr = 지금 관심종목을 나라별로, usx·krx = 그동안 뺀 종목까지 */
  const sets = Object.fromEntries(Object.entries(S).map(([k, f]) => [k, { n: all.filter(f).length, s: table(f), c: Object.fromEntries(SIG.map(g => [g, curve(X[1].filter(x => on(x, g) && f(x[2])).map(x => [x[2], x[1]]), px)])) }])); log('묶음');
  const GR = { blue: t => grp(t) === 'blue', grow: t => grp(t) === 'grow', small: t => grp(t) === 'small', hv: t => hv(t), etf: t => grp(t) === 'etf', lev: t => grp(t) === 'lev' };
  const by = Object.fromEntries(Object.entries(GR).map(([k, f]) => { const g = t => nowS.has(t) && f(t); return [k, { n: now.filter(f).length, s: table(g), c: Object.fromEntries(SIG.map(q => [q, curve(X[1].filter(x => on(x, q) && g(x[2])).map(x => [x[2], x[1]]), px)])) }]; })); log('종목군');
  const reg = Object.fromEntries(['strong', 'neutral', 'caution', 'weak'].map(r => [r, { days: { us: Object.entries(A.mk).filter(x => x[1] === r && x[0] >= dates[0]).length, kr: Object.entries(krm).filter(x => x[1] === r && x[0] >= dates[0]).length }, s: table((t, d) => nowS.has(t) && regime(t, d) === r) }])); log('국면');

  /* 판정 1 — 기존 종목만 넣고 돌려도 신호가 같은가 */
  const keep = t => old.has(t), only = () => ({ ...data.raw, stocks: data.raw.stocks.filter(s => keep(s.ticker)).concat(data.old.stocks.filter(s => keep(s.ticker))) }), C = run(only()); log('기존 종목만 ' + JSON.stringify(C.same));
  const F0 = run(only(), { br: A.br, qb: A.qb }); log('기존 종목만 · 시장 폭은 전체 ' + JSON.stringify(F0.same));
  const both = now.filter(keep), cmp = {}; for (const [k, lv] of [['strong', 1], ['multi', 2], ['strict', 3]]) { const P = o => new Set(Object.keys(o.tier).filter(q => o.tier[q] >= lv && nowS.has(q.split('|')[0]) && old.has(q.split('|')[0]))), a = P(A), c = P(C), i = [...a].filter(q => c.has(q)).length;
    const rt = (o, s) => { const v = o.ret[5].filter(x => s.has(x[0] + '|' + x[1])), u = v.filter(x => x[3] > 1).length, d = v.filter(x => x[3] < -1).length; return u + d ? rd(u / (u + d) * 100, 1) : null; };
    cmp[k] = { full: a.size, only: c.size, both: i, same: rd(i / Math.max(1, a.size, c.size) * 100, 1), hitFull: rt(A, a), hitOnly: rt(C, c) };
    /* 달라진 까닭 — 시장 폭(관심종목 중 20일선 위 비율)만 전체 종목군 값으로 맞추면 얼마나 같아지나 + 달라진 날 수 */
    const f = P(F0), j = [...a].filter(q => f.has(q)).length; cmp[k].fix = rd(j / Math.max(1, a.size, f.size) * 100, 1); cmp[k].days = new Set([...a].filter(q => !c.has(q)).concat([...c].filter(q => !a.has(q))).map(q => q.split('|')[1])).size; }

  /* 판정 3 — 평소보다 나은 정도(초과 적중률)가 기존과 추가에서 다른가 */
  const diff = {}; for (const k of SIG.slice(1)) { const M = new Map(dates.map(d => [d, [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]])); X[5].forEach(x => { if (!nowS.has(x[2]) && !old.has(x[2])) return; const c = old.has(x[2]) ? 0 : 6, v = M.get(x[1]); if (!v) return;
      const u = x[0] > 1 ? 1 : 0, d = x[0] < -1 ? 1 : 0; v[c + 2] += u; v[c + 3] += d; if (on(x, k)) { v[c] += u; v[c + 1] += d; v[c + 4] += x[0] - x[3]; v[c + 5]++; } });
    const ex = (s, c) => (s[c] + s[c + 1] && s[c + 2] + s[c + 3] ? (s[c] / (s[c] + s[c + 1]) - s[c + 2] / (s[c + 2] + s[c + 3])) * 100 : null), get = d => M.get(d);
    diff[k] = { old: boot(dates, get, s => ex(s, 0)), add: boot(dates, get, s => ex(s, 6)), gap: boot(dates, get, s => { const a = ex(s, 6), b = ex(s, 0); return a == null || b == null ? null : a - b; }),
      net: boot(dates, get, s => (s[5] && s[11] ? s[10] / s[11] - s[4] / s[5] : null)) }; }

  /* 종목별 분류 */
  /* 그 종목만의 신호별 성적 — 카드와 국가별 순위가 읽는다. 기간 1·3·5·7거래일, 칸 = [건수, 적중률, 평균, 비용 뺀 평균] */
  const mine = {}; RH.forEach(h => X[h].forEach(x => { if (nowS.has(x[2])) ((mine[x[2]] ||= {})[h] ||= []).push(x); }));
  const cells = t => Object.fromEntries(RK.map(k => [k, RH.map(h => { const z = stat(((mine[t] || {})[h] || []).filter(x => on(x, k)), mid); return z ? [z.n, z.hit, z.avg, z.net] : null; })]).filter(x => x[1].some(Boolean)));
  const T = {}; now.forEach(t => { const f = h => X[h].filter(x => x[2] === t && (x[5] & 1)), a5 = f(5).sort((a, b) => (a[1] < b[1] ? -1 : 1)), s5 = stat(a5, mid), s10 = stat(f(10), mid), hl = Math.floor(a5.length / 2), nt = a => (a.length ? a.reduce((p, x) => p + x[0] - x[3], 0) / a.length : null), n1 = nt(a5.slice(0, hl)), n2 = nt(a5.slice(hl));
    let c = 'ok'; if (!s5 || s5.n < MIN.badge) c = 'few'; else if (s5.hit != null && s5.hit < 50) { if (s5.net < 0) { c = 'low'; if (s5.n >= MIN.out && s5.pl != null && s5.pl < 1 && s10 && s10.net < 0 && n1 < 0 && n2 < 0) c = 'out'; } else c = 'hit'; }
    const q = h => { const z = stat(f(h), mid); return z ? [z.n, z.hit, z.avg] : null; }, b = stat(X[5].filter(x => x[2] === t), mid);
    T[t] = { c, g: grp(t), hv: hv(t) ? 1 : 0, o: old.has(t) ? 1 : 0, n: s5 ? s5.n : 0, hit: s5 ? s5.hit : null, avg: s5 ? s5.avg : null, net: s5 ? s5.net : null, pl: s5 ? s5.pl : null, net10: s10 ? s10.net : null, h: [rd(n1), rd(n2)], mae: s5 ? s5.mae : null, base: b ? b.hit : null, d0: px[t].a[0][0], z: { 1: q(1), 3: q(3), 10: q(10), 20: q(20) }, k: cells(t) }; });
  /* 이름표가 쓸모 있나 — 앞 절반만 보고 '낮음'으로 고른 종목이 뒤 절반에서도 나빴나 */
  const P5 = X[5].filter(x => nowS.has(x[2]) && (x[5] & 1)), FB = {}; now.forEach(t => { const a = P5.filter(x => x[2] === t && x[1] < mid); if (a.length >= MIN.pre) { const s = stat(a, mid); FB[t] = s.hit != null && s.hit < 50 && s.net < 0 ? 1 : 0; } });
  const back = dates.filter(d => d >= mid), W = new Map(back.map(d => [d, [0, 0, 0, 0, 0, 0, 0, 0]])); P5.forEach(x => { if (x[1] < mid || FB[x[2]] == null) return; const v = W.get(x[1]), c = FB[x[2]] ? 0 : 4; v[c] += x[0] > 1 ? 1 : 0; v[c + 1] += x[0] < -1 ? 1 : 0; v[c + 2] += x[0] - x[3]; v[c + 3]++; });
  const hr = (s, c) => (s[c] + s[c + 1] ? s[c] / (s[c] + s[c + 1]) * 100 : null), persist = { low: Object.values(FB).filter(v => v).length, rest: Object.values(FB).filter(v => !v).length, lowHit: boot(back, d => W.get(d), s => hr(s, 0)), restHit: boot(back, d => W.get(d), s => hr(s, 4)),
    gapHit: boot(back, d => W.get(d), s => { const a = hr(s, 0), b = hr(s, 4); return a == null || b == null ? null : a - b; }), gapNet: boot(back, d => W.get(d), s => (s[3] && s[7] ? s[2] / s[3] - s[6] / s[7] : null)), n: [back.reduce((p, d) => p + W.get(d)[3], 0), back.reduce((p, d) => p + W.get(d)[7], 0)] };
  log('종목별 · 되풀이 확인');
  /* 지난 주간 점검 뒤에 들어온 종목 때문에 나빠졌나 — 그 종목들만 빼고 한 번 더 돌린다 */
  const q = { win: Q.win, s: quality(X[5].filter(x => nowS.has(x[2])), dates, on), add: null, code: [] }, fresh = last ? now.filter(t => !last.t[t]) : [];
  if (fresh.length) { const N = new Set(fresh), W = run({ ...data.raw, stocks: data.raw.stocks.filter(s => !N.has(s.ticker)) }), a = { since: last.id, t: fresh, same: {}, low: fresh.filter(t => ['low', 'out'].includes(T[t].c)), few: fresh.filter(t => T[t].c === 'few'), code: [] };
    for (const [k, lv] of [['strong', 1], ['multi', 2], ['strict', 3]]) { const P = o => new Set(Object.keys(o.tier).filter(x => o.tier[x] >= lv && nowS.has(x.split('|')[0]) && !N.has(x.split('|')[0]))), f = P(A), c = P(W); a.same[k] = f.size || c.size ? Math.floor([...f].filter(x => c.has(x)).length / Math.max(f.size, c.size) * 1000) / 10 : 100; }
    const tot = (o, p) => stat(o.ret[5].filter(x => nowS.has(x[0]) && p(x[0]) && o.tier[x[0] + '|' + x[1]]).map(x => [x[3], x[1], x[0], cost(x[0]), null]), mid), f = tot(A, () => true), g = tot(W, t => !N.has(t)); a.all = [[f.n, f.hit, f.net], [g.n, g.hit, g.net]];
    if (Object.values(a.same).some(v => v < Q.same)) a.code.push('shift'); if (rd(f.hit - g.hit, 1) <= -Q.hit || rd(f.net - g.net) <= -Q.net) a.code.push('down'); if (a.low.length) a.code.push('low'); q.add = a; log('새 종목 ' + JSON.stringify(a)); }
  for (const k in q.s) if (q.s[k][5] === 'weak') q.code.push('weak:' + k); if (q.add) q.code.push(...q.add.code); log('신호 품질 ' + JSON.stringify(q.s) + ' · 확인할 것 ' + (q.code.join(' ') || '없음'));
  const last1 = k => dates.filter(d => X[1].some(x => x[1] === d && kr(x[2]) === k)).pop() || null;
  return { v: 1, made: new Date().toISOString(), logic: A.logic, from: dates[0], to: dates[dates.length - 1], mid, days: dates.length, last: { us: last1(false), kr: last1(true) }, tickers: now.length, cost: COST, min: MIN, fail: { now: data.raw.failed || [], old: data.old.failed || [] },
    n: { old: all.filter(S.old).length, add: now.filter(S.add).length, gone: gone.length, few: Object.values(T).filter(x => x.c === 'few').length }, same: cmp, c: CALC, q, diff, persist, sets, by, reg, t: T, site: A.table };
}

/* 화면이 읽을 만큼만 배열로 줄인다 — [건수, 적중률, 평균, 비용 뺀 평균, 손익비, 보유 중 평균 하락, 가장 큰 하락, 날짜 수, 종목 수, 앞 적중률, 뒤 적중률, 앞 비용 뺀 평균, 뒤 비용 뺀 평균] */
const COLS = ['n', 'hit', 'avg', 'net', 'pl', 'mae', 'worst', 'days', 'tk', 'hf', 'hb', 'nf', 'nb'];
const slim = o => { const q = s => Object.fromEntries(Object.entries(s).map(([k, v]) => [k, Object.fromEntries(Object.entries(v).map(([h, x]) => [h, x ? COLS.map(c => x[c]) : null]))])), f = m => Object.fromEntries(Object.entries(m).map(([k, v]) => [k, { ...v, s: q(v.s) }])); return { ...o, cols: COLS, sets: f(o.sets), by: f(o.by), reg: f(o.reg) }; };

/* 지난 주간 점검(없으면 첫 점검) — 그 뒤에 들어온 종목을 새 종목으로 본다 */
function lastWeek(dir) { const ix = dir && path.join(dir, 'index.json'); if (!ix || !fs.existsSync(ix)) return null; const r = J(ix).filter(x => x.why === 'weekly' || x.why === 'first').pop(), f = r && path.join(dir, `uc-${r.id}.json`); return f && fs.existsSync(f) ? { id: r.id, t: J(f).t } : null; }

/* 화면이 읽을 파일들을 쓴다 — 전체 결과 · 종목별 이름표만 담은 작은 파일 · 검증 시점마다 한 벌(덮어쓰지 않음) · 목록 한 줄 */
const LOW = o => Object.values(o.t).filter(x => x.c === 'low' || x.c === 'out').length, OUT = o => Object.values(o.t).filter(x => x.c === 'out').length;
/* 국가별 적중률 — 첫 화면·카드·순위·위젯이 읽는 작은 파일. 미국·한국을 같은 기간, 같은 보유 기간으로 센 값만 옮긴다(새로 계산하지 않는다)
   c = 나라별 [건수, 적중률, 평균, 비용 뺀 평균] · x = 그동안 뺀 종목까지 넣었을 때 · t = 종목별 [1·3·5·7거래일] */
function rates(o) {
  const S5 = ['base', 'gold', 'strict', 'multi', 'strong', 'cross'], ix = COLS.indexOf('net'), c = k => ({ n: o.sets[k].n, s: Object.fromEntries(S5.map(g => [g, Object.fromEntries(HZ.map(h => { const v = o.sets[k].s[g][h]; return [h, v ? [v[0], v[1], v[2], v[ix]] : null]; }))])) });
  return { v: 1, made: o.made, from: o.from, to: o.to, days: o.days, last: o.last, tickers: o.tickers, cost: o.cost, h: HZ, th: RH, c: { us: c('us'), kr: c('kr'), all: c('all') }, x: { us: c('usx'), kr: c('krx') }, t: Object.fromEntries(Object.entries(o.t).map(([t, x]) => [t, x.k])) };
}
function publish(o, { out, marks, rate, prev, dir, why }) {
  const has = f => f && fs.existsSync(f); o.why = why;
  if (has(prev)) { const q = J(prev); o.added = Object.keys(o.t).filter(t => !q.t[t]); o.removed = Object.keys(q.t).filter(t => !o.t[t]); o.prev = { made: q.made, tickers: q.tickers }; }   // 지난번 검증에 없던 종목 = 새로 들어와 처음 검증한 종목
  const txt = JSON.stringify(o); fs.writeFileSync(out, txt);
  if (marks) fs.writeFileSync(marks, JSON.stringify({ v: 1, made: o.made, from: o.from, to: o.to, tickers: o.tickers, t: Object.fromEntries(Object.entries(o.t).map(([t, x]) => [t, [x.c, x.n, x.hit, x.net, x.base]])) }));   // [분류, 5일 표본, 5일 적중률, 5일 비용 뺀 평균, 평소 적중률]
  if (rate) fs.writeFileSync(rate, JSON.stringify(rates(o)));
  if (dir) { const day = o.made.slice(0, 10); let id = day, k = 1; while (has(path.join(dir, `uc-${id}.json`))) id = `${day}-${++k}`;   // 같은 날 두 번 돌아도 앞의 것을 지우지 않는다
    const ix = path.join(dir, 'index.json'), L = has(ix) ? J(ix) : [], g = k => { const r = {}; for (const h of [3, 5]) { const x = o.sets.all.s[k][h]; r[h] = x ? [x[0], x[1], x[3]] : null; } return r; };
    fs.writeFileSync(path.join(dir, `uc-${id}.json`), txt);
    L.push({ id, from: o.from, to: o.to, tickers: o.tickers, why: o.why, added: o.added || [], ...((o.removed || []).length ? { removed: o.removed } : {}), low: LOW(o), out: OUT(o), ...(o.q ? { c: o.c, q: o.q } : {}), s: Object.fromEntries(['base', 'strong', 'multi', 'strict', 'gold', 'cross'].map(k => [k, g(k)])) }); fs.writeFileSync(ix, JSON.stringify(L)); }
  return txt.length;
}

module.exports = { run, fixKR, quality, stat, curve, boot, build, slim, rates, publish, COST, MIN, XSRC };
if (require.main === module) {
  const from = arg('from', null); let o;   // --from: 이미 계산한 결과 파일에서 화면용 파일만 만든다
  if (from) o = J(from); else { const fx = Object.keys(J(path.join(__dirname, '..', 'backtest', 'ticker-record.json')).records); o = slim(build({ raw: J(path.join(DIR, 'raw.json')), old: J(path.join(DIR, 'old.json')), krmk: J(path.join(DIR, 'krmk.json')) }, J(arg('groups', 'backtest/universe/groups.json')), fx, lastWeek(arg('dir', null)))); }
  const n = publish(o, { out: arg('out', 'backtest/universe-check.json'), marks: arg('marks', null), rate: arg('rates', null), prev: arg('prev', null), dir: arg('dir', null), why: arg('why', 'manual') });
  console.log(`■ ${o.from}~${o.to} · ${o.tickers}종목 · ${(n / 1024).toFixed(0)}KB · 산식 ${o.logic} · 적중률 낮음 ${LOW(o)} · 제외 후보 ${OUT(o)}${o.added ? ` · 처음 검증 ${o.added.join(', ') || '없음'}` : ''}`);
}
