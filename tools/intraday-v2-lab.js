/**
 * 장중 신호 v2 — docs/2026-12-16-intraday-v2.md (사전 등록 · 결과 전 고정).
 * 판정은 index.html의 idMtf()·idStarEvents()를 문자열로 추출해 그대로 쓴다(재구현 금지).
 * 사용: node tools/intraday-v2-lab.js --old old.json --new new.json --hl hl.json --dg dg.json [--cut 2026-11-09] [--out backtest/intraday-v2.json]
 */
const fs = require('fs'), vm = require('vm'), H = require('./_harness');
const ARG = process.argv.slice(2), opt = (k, d) => { const i = ARG.indexOf(k); return i < 0 ? d : ARG[i + 1]; };
const CUT = opt('--cut', '2026-11-09'), OUT = opt('--out', 'backtest/intraday-v2.json');
const ctx = vm.createContext({ Math, Date, Number, Array, Object, Set, Map, String, Infinity, isFinite, JSON });
vm.runInContext(['idLocal', 'idEma', 'idAgg', 'idMtf', 'idCandleFeat', 'idStarEvents'].map(H.extractFunction).join('\n') + '\n'
  + H.extractConst('ID_STAR_CANDS').replace('(typeof window !== "undefined" && window.__ID_STAR_CANDS) ||', '') + '\n'
  + H.extractConst('ID_STAR_NEW').replace('(typeof window !== "undefined" && window.__ID_STAR_NEW) ||', '')
  + '\nthis.SE = idStarEvents; this.mtf = idMtf; this.C = ID_STAR_CANDS; this.N = ID_STAR_NEW;', ctx);
const J = f => f && fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, 'utf8')) : null;
const OLD = J(opt('--old')) || {}, NEW = J(opt('--new')) || {}, HL = J(opt('--hl')) || {}, DG = J(opt('--dg')) || {};
const GOLD = new Set(((J('backtest/gold-cases.json') || {}).events || []).map(e => e.ticker + '|' + e.date));
const SIG = J('signals.json'), PRODS = new Set();
for (const s of (SIG && SIG.stocks) || []) if (/ETF|지수|레버리지|인버스/.test((s.category || '') + (s.name || '')) || s.leveraged) PRODS.add(s.ticker);
for (const t of ['069500.KS', '229200.KS', '122630.KS', '114800.KS', '252670.KS', '233740.KQ', '251340.KQ', '0173Y0.KS', '0123G0.KS', '0183J0.KS', '453650.KS']) PRODS.add(t);

/* ── 후보: 매수 연구 후보 6종(위 방향) — 화면과 같은 객체. 국장 지정가 2종은 20분 지연 판(lag 4)을 따로 만든다 ── */
const UP = ctx.C.filter(c => c.dir === 'up').map(c => ({ ...c, id: c.id || (c.pat === '장대양봉' ? 'bigup' : c.pat === '역망치형' ? 'invham' : c.pat) })).concat(ctx.N);
const LAGGED = ctx.N.filter(c => c.kind === 'limvwap' || c.kind === 'limema9').map(c => ({ ...c, id: c.id + '@d20', lag: 4 }));
const CANDS = UP.concat(LAGGED), NAME = Object.fromEntries(UP.map(c => [c.id, c.pat + (c.when ? ' + ' + ({ down: '하락 주의', wait: '진입 대기' })[c.when] + ' 새 진입' : '')]));

/* ── 자료 합치기: 개발 구간(≤CUT)은 옛 스냅샷, 독립 구간(>CUT)은 새 스냅샷 ── */
const dayOf = b => new Date((b[0] + b[6]) * 1000).toISOString().slice(0, 10);
const ORIG = new Set(Object.keys(OLD));
const DATA = {};
for (const [t, D] of Object.entries(OLD)) DATA[t] = D.bars.filter(b => dayOf(b) <= CUT);
for (const [t, D] of Object.entries(NEW)) DATA[t] = (DATA[t] || []).concat(D.bars.filter(b => dayOf(b) > CUT));
const isKR = t => /\.(KS|KQ)$/.test(t), cost = t => isKR(t) ? (PRODS.has(t) ? 0.03 : 0.21) : 0.05;
const HZ = [5, 15, 30, 60, 120];

/* 국면: 전날 원장의 market_state.level(장 시작 전에 아는 값) */
const LV = { us: {}, kr: {} };
for (const m of ['us', 'kr']) { const dir = `history/${m}`; if (!fs.existsSync(dir)) continue;
  for (const f of fs.readdirSync(dir).filter(f => /^\d{4}-\d\d-\d\d\.json$/.test(f)).sort()) { try { const x = JSON.parse(fs.readFileSync(`${dir}/${f}`, 'utf8')); LV[m][f.slice(0, 10)] = x.market_state && x.market_state.level; } catch (e) {} } }
const prevKey = (obj, day) => { let best = null; for (const k of Object.keys(obj)) if (k < day && (!best || k > best)) best = k; return best; };
const LVC = {}; const lvOf = (m, day) => { const k = m + day; if (!(k in LVC)) { const p = prevKey(LV[m], day); LVC[k] = p ? LV[m][p] : null; } return LVC[k]; };
const dgPrev = (t, day) => { const T = DG[t]; if (!T) return null; const p = prevKey(T, day); return p ? { g: T[p][0], m: T[p][1], gold: GOLD.has(t + '|' + p), date: p } : null; };

const SAMP = [], EVS = [], STARS = [], FREQ = { us: {}, kr: {} };
const t0clock = Date.now();
for (const [t, bars] of Object.entries(DATA)) {
  const kr = isKR(t), mk = kr ? 'kr' : 'us', c0 = cost(t);
  const days = []; let cur = null;
  for (const b of bars) { const day = dayOf(b); if (!cur || cur.day !== day) { cur = { day, off: b[6], bars: [] }; days.push(cur); } cur.bars.push(b); }
  for (let di = 4; di < days.length; di++) {
    const today = days[di], B = today.bars, t0 = B[0][0], end = B[B.length - 1][0] + 300, per = today.day <= CUT ? 'dev' : 'ind';
    const hist = days.slice(di - 4, di).flatMap(x => x.bars.map(b => b.slice(0, 6)));
    const base = { tz: kr ? 'Asia/Seoul' : 'America/New_York', gmtoffset: today.off, reg: { start: t0, end } };
    const closeD = B[B.length - 1][4], lv = lvOf(mk, today.day), dg = dgPrev(t, today.day);
    const ctxOf = { t, mk, kr, per, day: today.day, orig: ORIG.has(t), c: c0, lv, dg };
    /* 결과: 진입 봉 k0의 가격 p0 → +h분 종가, 당일 종가 */
    const res = (k0, p0) => { if (k0 < 0 || k0 >= B.length || !(p0 > 0)) return null; const r = {};
      for (const h of HZ) { const i = k0 + h / 5 - 1; r['m' + h] = i < B.length ? (B[i][4] / p0 - 1) * 100 : null; }
      r.cl = (closeD / p0 - 1) * 100; return r; };
    const nextK = ts => B.findIndex(b => b[0] >= ts);
    /* ── 상태 사건 · 기준선 (봉마다 그 봉 끝까지만) ── */
    let prev = null, run = 0, prevRow = null, dayE = 0, lastE = -1e12;
    for (let k = 0; k < B.length; k++) {
      const tau = B[k][0] + 300;
      const A = ctx.mtf({ ...base, lastTrade: tau, bars: hist.concat(B.slice(0, k + 1).map(b => b.slice(0, 6))) }, tau);
      const L = A && A.tf[5].filter(r => r.done).pop();
      if (!L || L.ts !== B[k][0]) continue;
      const D5 = A.tf[5].filter(r => r.done), pr = D5.slice(-21, -1), avgV = pr.length ? pr.reduce((s, r) => s + r.v, 0) / pr.length : 0;
      const k1 = k + 1, k2 = kr ? nextK(tau + 1200) : -1;
      if (k >= 6 && k % 3 === 0) SAMP.push({ ...ctxOf, r1: res(k1, k1 < B.length ? B[k1][1] : null), r2: kr ? res(k2, k2 >= 0 ? B[k2][1] : null) : null });
      if (A.E.bars.find(z => z.ts === L.ts)) { if (L.ts - lastE > 900) dayE++; lastE = L.ts; }
      const st = A.state; run = st === prev ? run + 1 : 1;
      const f = { vr: avgV > 0 && L.v >= 1.5 * avgV, vw: L.vw != null && L.c > L.vw, e9up: !!(prevRow && L.e9 > prevRow.e9), run };
      const push = (typ) => EVS.push({ ...ctxOf, typ, f, r1: res(k1, k1 < B.length ? B[k1][1] : null), r2: kr ? res(k2, k2 >= 0 ? B[k2][1] : null) : null });
      if (st !== prev && st !== 'hold') { push(st); if (st === 'go' && prev === 'pull') push('go_pull'); }
      if (st === 'up' && run === 6) push('up30');
      prev = st; prevRow = L;
    }
    /* ── ⭐ 후보 (idStarEvents 하루 전체) ── */
    const evs = ctx.SE({ ...base, lastTrade: end, price: B[B.length - 1][4], bars: hist.concat(B.map(b => b.slice(0, 6))), w52lo: HL[t] && HL[t][today.day] ? HL[t][today.day][1] : null }, end, CANDS);
    const lastBy = {}; let dayStars = 0; const tkHit = new Set();
    for (const ev of evs) for (const c of ev.items) {
      const lim = c.kind === 'limvwap' || c.kind === 'limema9', kb = B.findIndex(b => b[0] === ev.ts);
      let r1 = null, r2 = null;
      if (lim) { if (kb >= 0) r1 = res(kb, ev.px && ev.px[c.id]); }
      else { const k1 = nextK(ev.ts + 300); r1 = res(k1, k1 >= 0 ? B[k1][1] : null); if (kr) { const k2 = nextK(ev.ts + 300 + 1200); r2 = res(k2, k2 >= 0 ? B[k2][1] : null); } }
      const dup = lastBy[c.id] != null && ev.ts - lastBy[c.id] <= 900; lastBy[c.id] = ev.ts;
      STARS.push({ ...ctxOf, id: c.id.replace('@d20', ''), lag: /@d20/.test(c.id), ts: ev.ts, dup, r1, r2, multi: ev.items.length });
      if (!dup && !/@d20/.test(c.id)) { dayStars++; tkHit.add(t); }
    }
    const F = FREQ[mk][today.day] = FREQ[mk][today.day] || { stars: 0, tks: new Set(), rb: 0, tkd: 0 };
    F.stars += dayStars; tkHit.forEach(x => F.tks.add(x)); F.rb += dayE; F.tkd++;
  }
}
console.error(`재생 ${((Date.now() - t0clock) / 1000).toFixed(0)}초 · 상태 사건 ${EVS.length} · ⭐ ${STARS.length} · 기준 표본 ${SAMP.length}`);

/* ── 통계 ── */
const KEYS = [...HZ.map(h => 'm' + h), 'cl'];
const S = (xs, key, o) => { const v = xs.map(e => e[o] && e[o][key] != null ? [e[o][key], e.c] : null).filter(Boolean);
  const n = v.length; if (!n) return { n: 0 };
  const g = v.filter(x => x[0] > 0).length, z = v.filter(x => x[0] === 0).length, m = v.reduce((a, x) => a + x[0], 0) / n, net = v.reduce((a, x) => a + x[0] - x[1], 0) / n;
  const s = v.map(x => x[0]).sort((a, b) => a - b);
  return { n, hit: +(g / n * 100).toFixed(1), tie: +(z / n * 100).toFixed(1), mean: +m.toFixed(3), net: +net.toFixed(3), med: +s[n >> 1].toFixed(3) }; };
const row = (xs, o) => Object.fromEntries(KEYS.map(k => [k, S(xs, k, o)]));
const basisOf = mk => mk === 'kr' ? 'r2' : 'r1';                       // 현실 기준: 미장 무지연 · 국장 20분 지연
const binomP = (k, n, p) => { if (!n) return 1; let s = 0, lp = Math.log(p), lq = Math.log(1 - p), lc = 0;      // 단측 P(X ≥ k)
  const lg = x => { let r = 0; for (let i = 2; i <= x; i++) r += Math.log(i); return r; }; const LN = lg(n);
  for (let i = k; i <= n; i++) s += Math.exp(LN - lg(i) - lg(n - i) + i * lp + (n - i) * lq); return Math.min(1, s); };
const base = {}; for (const mk of ['us', 'kr']) for (const per of ['dev', 'ind']) for (const o of ['r1', 'r2']) {
  const xs = SAMP.filter(e => e.mk === mk && e.per === per); base[`${mk}|${per}|${o}`] = row(xs, o); }

/* ① 상태 비교 */
const TYP = { up: '상승 흐름 진입', up30: '상승 흐름 30분 지속형', pull: '눌림 진입', go: '5분 재돌파', go_pull: '눌림목 재돌파형(눌림→재돌파)', wait: '진입 대기', down: '하락 주의 진입', flat: '관망' };
const states = {};
for (const mk of ['us', 'kr']) { states[mk] = {};
  for (const typ of Object.keys(TYP)) { states[mk][typ] = {};
    for (const per of ['dev', 'ind']) { const xs = EVS.filter(e => e.mk === mk && e.typ === typ && e.per === per);
      states[mk][typ][per] = { r1: row(xs, 'r1'), ...(mk === 'kr' ? { r2: row(xs, 'r2') } : {}) }; } } }
/* ② 교집합 (상태 × 조건) — +15·+60분, 두 구간 확인 */
const XF = { '거래량 1.5배↑': e => e.f.vr, 'VWAP 위': e => e.f.vw, '9EMA 기울기 상승': e => e.f.e9up, '전날 강세장': e => e.lv === 'strong', '전날 중립': e => e.lv === 'neutral', '전날 주의': e => e.lv === 'caution', '전날 약세장': e => e.lv === 'weak',
  '전날 일봉 강한매수': e => e.dg && e.dg.g === 5, '전날 💡강한다중': e => e.dg && e.dg.m === 1, '전날 🏆황금신호': e => e.dg && e.dg.gold };
const confirm = (a, b, ba, bb) => a.n >= 30 && b.n >= 30 && a.hit >= ba.hit + 3 && b.hit >= bb.hit + 3 && a.net > 0 && b.net > 0;
const cross = [];
for (const mk of ['us', 'kr']) for (const typ of ['up', 'up30', 'pull', 'go', 'go_pull']) for (const [lab, fn] of Object.entries(XF)) {
  const o = basisOf(mk), cell = { mk, typ, x: lab };
  for (const h of ['m15', 'm60']) { const D = EVS.filter(e => e.mk === mk && e.typ === typ && e.per === 'dev' && fn(e)), I = EVS.filter(e => e.mk === mk && e.typ === typ && e.per === 'ind' && fn(e));
    const a = S(D, h, o), b = S(I, h, o); cell[h] = { dev: a, ind: b, ok: confirm(a, b, base[`${mk}|dev|${o}`][h], base[`${mk}|ind|${o}`][h]) }; }
  cross.push(cell); }

/* ③ ⭐ 후보 6종 */
const starOut = [], tests = [];
for (const c of UP) {
  const hz = 'm' + (c.hz || 15), o = { us: 'r1', kr: c.kind === 'limvwap' || c.kind === 'limema9' ? 'r1' : 'r2' };
  const one = { id: c.id, name: NAME[c.id], hz: c.hz || 15, mkt: c.mkt || 'all', orig: { hit: c.hit, n: c.n, net: c.net != null ? c.net : null, mean: c.mean != null ? c.mean : null, src: c.src, verified: !!c.verified, why: c.why }, by: {} };
  for (const mk of ['us', 'kr']) { if (c.mkt && c.mkt !== mk) continue;
    const pick = (per, lag, dedup, origOnly) => STARS.filter(e => e.id === c.id && e.mk === mk && e.per === per && e.lag === !!lag && (!dedup || !e.dup) && (!origOnly || e.orig));
    const lim = c.kind === 'limvwap' || c.kind === 'limema9';
    const B = {
      dev_raw: row(pick('dev', false, false), 'r1'),                                   // 원 연구 숫자 대조(묶기 전 · 무지연)
      dev: row(pick('dev', false, true), 'r1'), ind: row(pick('ind', false, true), 'r1'), ind_orig: row(pick('ind', false, true, true), 'r1'),
      ...(mk === 'kr' ? { dev_d20: lim ? row(pick('dev', true, true), 'r1') : row(pick('dev', false, true), 'r2'), ind_d20: lim ? row(pick('ind', true, true), 'r1') : row(pick('ind', false, true), 'r2') } : {}) };
    const real = mk === 'kr' ? B.ind_d20 : B.ind, bb = base[`${mk}|ind|${mk === 'kr' ? 'r2' : 'r1'}`][hz], s = real[hz];
    const p = s.n ? binomP(Math.round(s.hit / 100 * s.n), s.n, Math.max(0.01, Math.min(0.99, bb.hit / 100))) : 1;
    one.by[mk] = { ...B, real_basis: mk === 'kr' ? '20분 지연' : '무지연', base_ind: bb, p: +p.toFixed(4) };
    tests.push({ one, mk, p, s, bb });
  }
  starOut.push(one);
}
/* BH 보정 → 판정 */
const sorted = tests.slice().sort((a, b) => a.p - b.p), m = sorted.length;
sorted.forEach((x, i) => { x.q = Math.min(1, x.p * m / (i + 1)); });
for (let i = m - 2; i >= 0; i--) sorted[i].q = Math.min(sorted[i].q, sorted[i + 1].q);
for (const x of tests) { const B = x.one.by[x.mk], s = x.s, bb = x.bb, hz = 'm' + x.one.hz;
  B.q = +x.q.toFixed(4);
  B.verified = s.n >= 30 && s.hit >= bb.hit + 3 && s.net > 0 && x.q < 0.10;
  /* 음수 판정: 독립 15건↑ → 독립 · 아니면 개발 15건↑ → 개발 · 아니면 원 연구 값(순수익, 없으면 평균 − 비용 0.03) */
  const devS = (x.mk === 'kr' ? B.dev_d20 : B.dev)[hz], O = x.one.orig;
  const [useNet, nb] = s.n >= 15 ? [s.net, '독립'] : devS.n >= 15 ? [devS.net, '개발'] : O.net != null ? [O.net, '원 연구'] : O.mean != null ? [+(O.mean - 0.03).toFixed(3), '원 연구(평균−0.03)'] : [null, '없음'];
  B.negative = useNet != null && useNet <= 0; B.neg_basis = nb; B.net_used = useNet;
  B.why = B.verified ? '독립 구간 기준 통과' : [s.n < 30 ? `독립 표본 ${s.n}건 < 30` : null, s.n && s.hit < bb.hit + 3 ? `적중 ${s.hit}% < 기준선 ${bb.hit}%+3` : null, s.n && !(s.net > 0) ? `비용 뺀 평균 ${s.net}%` : null, s.n && x.q >= 0.10 ? `q ${B.q}` : null].filter(Boolean).join(' · ') || '표본 없음'; }

/* ④ 겹침(한 종목 30분 안 서로 다른 후보 2개↑) */
const overlap = {};
for (const mk of ['us', 'kr']) for (const per of ['dev', 'ind']) {
  const xs = STARS.filter(e => e.mk === mk && e.per === per && !e.lag && !e.dup), keyd = e => e.t + '|' + e.day, g = {};
  xs.forEach(e => (g[keyd(e)] = g[keyd(e)] || []).push(e));
  const ov = []; for (const L of Object.values(g)) for (const e of L) if (L.some(z => z.id !== e.id && Math.abs(z.ts - e.ts) <= 1800)) ov.push(e);
  const o = mk === 'kr' ? 'r2' : 'r1';
  overlap[`${mk}|${per}`] = { n_events: ov.length, m15: S(ov, 'm15', o), m60: S(ov, 'm60', o) };
}

/* ⑤ 빈도 — 최근 60거래일 · 시장별 */
const freq = {};
for (const mk of ['us', 'kr']) { const ds = Object.keys(FREQ[mk]).sort().slice(-60), F = ds.map(d => FREQ[mk][d]);
  if (!F.length) { freq[mk] = null; continue; }
  const sum = k => F.reduce((a, x) => a + (k === 'tks' ? x.tks.size : x[k]), 0), tkd = sum('tkd');
  freq[mk] = { days: ds.length, from: ds[0], to: ds[ds.length - 1], star_per_day: +(sum('stars') / F.length).toFixed(2), star_tickers_per_day: +(sum('tks') / F.length).toFixed(2),
    zero_day_pct: +(F.filter(x => !x.stars).length / F.length * 100).toFixed(1), rb_per_day: +(sum('rb') / F.length).toFixed(2),
    star_vs_rb: sum('rb') ? +(sum('stars') / sum('rb')).toFixed(3) : null, star_per_100td: +(sum('stars') / tkd * 100).toFixed(2), rb_per_100td: +(sum('rb') / tkd * 100).toFixed(2),
    by_cand: Object.fromEntries(UP.map(c => [c.id, +(STARS.filter(e => e.id === c.id && e.mk === mk && !e.lag && !e.dup && ds.includes(e.day)).length / F.length).toFixed(2)])) }; }

const dates = [...new Set(SAMP.map(e => e.day))].sort();
const out = { generated_utc: new Date().toISOString().slice(0, 19) + 'Z', prereg: 'docs/2026-12-16-intraday-v2.md',
  meta: { cut: CUT, dev: [dates[0], dates.filter(d => d <= CUT).pop()], ind: [dates.find(d => d > CUT), dates[dates.length - 1]], tickers: Object.keys(DATA).length, orig_tickers: ORIG.size,
    cost: '미장 0.05% · 국장 ETF 0.03% · 국장 주식 0.21%(세금 포함)', entry: '다음 5분봉 시가(무지연) · 국장 20분 뒤 첫 봉 시가 · 지정가는 체결가', hit: '수익 > 0(보합 제외 아님 · tie 따로)',
    theme_x: { status: '미실시', why: '날짜별 테마 순위 기록이 없음(연구 JSON은 최신 순위만) — 2026-12-16부터 backtest/econ_rank_log.json에 기록 시작' },
    gold_x: '황금신호 목록이 11-10까지라 개발 구간만' },
  base, names: TYP, states, cross, stars: starOut, overlap, freq };
fs.writeFileSync(OUT, JSON.stringify(out));
/* 요약(짧게) */
const pc = s => s && s.n ? `${s.hit}% ${s.net >= 0 ? '+' : ''}${s.net}(n${s.n})` : '—';
console.log(`장중 v2 · 개발 ${out.meta.dev.join('~')} · 독립 ${out.meta.ind.join('~')} · ${out.meta.tickers}종목`);
for (const mk of ['us', 'kr']) { const o = basisOf(mk); console.log(`■ ${mk} 기준선(독립 +60) ${pc(base[`${mk}|ind|${o}`].m60)}`);
  for (const typ of ['up', 'up30', 'pull', 'go', 'go_pull']) console.log(`  ${TYP[typ]}: +60 개발 ${pc(states[mk][typ].dev[o] && states[mk][typ].dev[o].m60)} · 독립 ${pc(states[mk][typ].ind[o] && states[mk][typ].ind[o].m60)}`); }
for (const c of starOut) for (const [mk, B] of Object.entries(c.by)) { const hz = 'm' + c.hz;
  console.log(`⭐ ${c.name} [${mk} +${c.hz}분] 원 ${c.orig.hit}%(${c.orig.n}) · 대조 ${pc(B.dev_raw[hz])} · 독립 ${pc((mk === 'kr' ? B.ind_d20 : B.ind)[hz])} · ${B.verified ? '통과' : '미검증'}${B.negative ? ' · 음수' : ''} · ${B.why}`); }
for (const mk of ['us', 'kr']) if (freq[mk]) console.log(`빈도 ${mk}: ⭐ ${freq[mk].star_per_day}/일 · 종목 ${freq[mk].star_tickers_per_day}/일 · 없는 날 ${freq[mk].zero_day_pct}% · ▲ ${freq[mk].rb_per_day}/일 · ⭐/▲ ${freq[mk].star_vs_rb}`);
console.log(`교집합 확인 칸: ${cross.filter(c => c.m15.ok || c.m60.ok).map(c => `${c.mk} ${TYP[c.typ]}∩${c.x}`).join(', ') || '없음'}`);
