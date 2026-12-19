/**
 * 장중 ⭐ v3 — 산식 개선·횡보 별표 남발·지연 종합 연구. 사전 등록: docs/2026-12-17-intraday-v3.md (결과 전 고정).
 * 판정 함수는 index.html에서 문자열로 추출해 그대로 쓴다(tools/_harness.js · 재구현 금지). 운영 산식·화면은 바꾸지 않는다.
 * 사용:
 *   node tools/intraday-v3-lab.js --select-only --old old.json --new new.json --out /tmp/stages.json      (단계 표본만 — 1분봉 수집 대상)
 *   node tools/intraday-v3-lab.js --old old.json --new new.json --fresh fresh.json --m1 m1.json --hl hl.json --dg dg.json --out backtest/intraday-v3.json
 */
const fs = require('fs'), vm = require('vm'), crypto = require('crypto'), H = require('./_harness');
const ARG = process.argv.slice(2), opt = (k, d) => { const i = ARG.indexOf(k); return i < 0 ? d : ARG[i + 1]; }, has = k => ARG.includes(k);
const CUT = '2026-11-09', NEWTAKE = opt('--newtake', '2026-12-15'), NEWEND = opt('--newend', '2026-12-16'), OUT = opt('--out', has('--v31') ? 'backtest/intraday-v31.json' : 'backtest/intraday-v3.json');
const V31 = has('--v31');
const VWGC = opt('--vwgc', null), GCDUMP = opt('--gcdump', null), PAIR = opt('--pair', null), VGC2 = opt('--vgc2', null), VGC3 = opt('--vgc3', null);   // --vgc3: §28 새 지표 6종 교집합(결과 경로) · --vgc2: §26 VWAP 아래 골크 선반등(두 이평 VWAP 아래·30분 상승 추세) 연구 결과 경로
if ((VGC2 || VGC3) && !VWGC) throw new Error('--vgc2·--vgc3은 --vwgc와 함께 써야 해요(같은 재생의 골든크로스 사건을 쓴다)');   // --pair: §24 선진입 짝 비교 + 횡보×반복 교집합(--vwgc와 함께)
if (PAIR && !VWGC) throw new Error('--pair는 --vwgc와 함께 써야 해요(골든크로스 사건을 같은 재생에서 모은다)');   // --gcdump: 골든크로스 사건 원값(화면 대조 시험 tools/test-intraday-vwgc.js용)   // §22 VWAP 아래 골든크로스 선진입 연구 — 결과 파일 경로(v3.1 자료와 함께만 · 기존 결과·기록 REC는 그대로)   // v3.1(§16) — 국장 1차 표본 출처 수정 · 재돌파(▲) 후보 · 5개 산식 비교. 없으면 v3 그대로
const CASES = ['053800.KQ', '122640.KQ', '067310.KQ'];
const DCASES = ['298040.KS'];   // §13 탐색(역발상) 사례 전용 — 1·2차 종목 선정(CASES 제외 규칙)에는 넣지 않는다
const J = f => f && fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, 'utf8')) : null;

/* ── 화면 함수 추출 ── */
const ctx = vm.createContext({ Math, Date, Number, Array, Object, Set, Map, String, Infinity, isFinite, JSON });
vm.runInContext(['idLocal', 'idEma', 'idAgg', 'idMtf', 'idCandleFeat', 'idStarEvents'].map(H.extractFunction).join('\n') + '\n'
  + H.extractConst('ID_STAR_CANDS').replace('(typeof window !== "undefined" && window.__ID_STAR_CANDS) ||', '') + '\n'
  + H.extractConst('ID_STAR_NEW').replace('(typeof window !== "undefined" && window.__ID_STAR_NEW) ||', '')
  + '\nthis.SE = idStarEvents; this.mtf = idMtf; this.CF = idCandleFeat; this.C = ID_STAR_CANDS; this.N = ID_STAR_NEW;', ctx);
const idOf = c => c.id || (c.pat === '장대양봉' ? 'bigup' : c.pat === '역망치형' ? 'invham' : c.pat);
const UP = ctx.C.filter(c => c.dir === 'up').map(c => ({ ...c, id: idOf(c) })).concat(ctx.N);          // 화면 ⭐(위 방향) — lag 0
const LIMV = [];                                                                                       // 지정가 전략 변형(lag 1·4)
for (const c of ctx.N) if (c.kind === 'limvwap' || c.kind === 'limema9') for (const lag of [1, 4]) LIMV.push({ ...c, id: c.id + '@L' + lag, lag });
const DOWN = ctx.C.filter(c => c.dir === 'down').map(c => ({ ...c, id: 'dn:' + c.pat }));          // 화면 ⚠️(하락 주의) — §13 탐색
const CANDS = UP.concat(DOWN, LIMV);
/* §13 캔들 패턴(방향을 미리 정하지 않고 맥락별로 나눠 잰다) — idCandleFeat 이름 그대로 */
const DPATS = ['잠자리 도지', '비석 도지', '망치형', '교수형', '역망치형', '유성형', '석별형', '샛별형', '하락장악형', '상승장악형', '장대음봉'];
const DREC = [];   // §13 전용 기록 — 사전 등록 표(REC)와 섞지 않는다

/* ── 자료 합치기 ── */
const OLD = J(opt('--old')) || {}, NEW = J(opt('--new')) || {}, FRESH = J(opt('--fresh')) || {}, M1 = J(opt('--m1')) || {};
const HL = J(opt('--hl')) || {}, DG = J(opt('--dg')) || {};
const dayOf = b => new Date((b[0] + b[6]) * 1000).toISOString().slice(0, 10);
const ORIG = new Set(Object.keys(OLD)), DATA = {};
for (const [t, D] of Object.entries(OLD)) DATA[t] = D.bars.filter(b => dayOf(b) <= CUT);
/* v2 스냅샷(run 49725628691)은 12-16 05:20 UTC 수집 — 국장 12-16이 장중 일부라 12-15까지만 쓰고, 12-16·12-17은 이번에 새로 받은 5분봉으로 */
for (const [t, D] of Object.entries(NEW)) DATA[t] = (DATA[t] || []).concat(D.bars.filter(b => { const d = dayOf(b); return d > CUT && d <= NEWTAKE; }));
for (const [t, D] of Object.entries(FRESH)) DATA[t] = (DATA[t] || []).concat(D.bars.filter(b => dayOf(b) > NEWTAKE));
for (const t of Object.keys(DATA)) DATA[t].sort((a, b) => a[0] - b[0]);
const isKR = t => /\.(KS|KQ)$/.test(t);
/* v3.1(§16-1): 국장 종목은 개발 구간(≤CUT) 봉을 v2 스냅샷에서도 합친다 — 같은 시각이면 옛 스냅샷 우선 · 미장은 v3 그대로 */
if (V31) for (const [t, D] of Object.entries(NEW)) if (isKR(t)){ const have = new Set((DATA[t] || []).map(b => b[0])); DATA[t] = (DATA[t] || []).concat(D.bars.filter(b => dayOf(b) <= CUT && !have.has(b[0]))).sort((a, b) => a[0] - b[0]); }
const SIG = J('signals.json'), PRODS = new Set();
/* §22 일봉 상승 추세 — signals.json 원장 hist(그날 실제로 본 값): 전 거래일 종가 > 20일선 ∧ 20일선 > 5거래일 전 20일선. 원장에 없는 날은 '모름'(null) */
const HISTD = {};
if (VWGC && SIG){ const hf = SIG.hist_fields || [], iD = hf.indexOf('date'), iP = hf.indexOf('price'), i20 = hf.indexOf('ma20');
  if (iD >= 0 && iP >= 0 && i20 >= 0) for (const s of SIG.stocks || []) HISTD[s.ticker] = (s.hist || []).map(r => [String(r[iD]), r[iP], r[i20]]).filter(r => r[1] != null && r[2] != null).sort((a, b) => a[0] < b[0] ? -1 : 1); }
const dTrend = (t, day) => { const H = HISTD[t]; if (!H) return null; let j = -1; for (let i = 0; i < H.length && H[i][0] < day; i++) j = i; return j >= 5 ? { up: H[j][1] > H[j][2] && H[j][2] > H[j - 5][2], day: H[j][0] } : null; };
/* §26 급등 후 눌림(원장 hist · 그날 전 거래일까지만): 최근 10거래일 최고 종가 ≥ 그 앞 20거래일 최저 종가 × 1.15 ∧ 전 거래일 종가가 그 최고의 85~97% */
const dPull = (t, day) => { const H = HISTD[t]; if (!H) return null; let j = -1; for (let i = 0; i < H.length && H[i][0] < day; i++) j = i; if (j < 29) return null;
  const hi = Math.max(...H.slice(j - 9, j + 1).map(r => r[1])), lo = Math.min(...H.slice(j - 29, j - 9).map(r => r[1])), c = H[j][1];
  return { surge: (hi / lo - 1) * 100, off: (c / hi - 1) * 100, pb: hi >= lo * 1.15 && c >= hi * 0.85 && c <= hi * 0.97 }; };
for (const s of (SIG && SIG.stocks) || []) if (/ETF|지수|레버리지|인버스/.test((s.category || '') + (s.name || '')) || s.leveraged) PRODS.add(s.ticker);
for (const t of ['069500.KS', '229200.KS', '122630.KS', '114800.KS', '252670.KS', '233740.KQ', '251340.KQ', '0173Y0.KS', '0123G0.KS', '0183J0.KS', '453650.KS']) PRODS.add(t);

/* ── 단계 표본(§2): 분류 창 = CUT 이전 일 종가 ── */
const sha = t => crypto.createHash('sha1').update(t).digest('hex');
function dailyCloses(bars, maxDay){ const m = new Map(); for (const b of bars){ const d = dayOf(b); if (d <= maxDay) m.set(d, b[4]); } return [...m.entries()].sort((a, b) => a[0] < b[0] ? -1 : 1).map(x => x[1]); }
function classify(){
  const info = {};
  /* 분류 자료 = 옛 스냅샷 + v2 스냅샷의 CUT 이전 봉(11-10 뒤에 넣은 종목도 분류되게 · 검증 구간은 보지 않음) */
  const CB = {}; for (const src of [OLD, NEW]) for (const [t, D] of Object.entries(src)) CB[t] = (CB[t] || []).concat(D.bars.filter(b => dayOf(b) <= CUT));
  for (const [t, bars] of Object.entries(CB)){
    bars.sort((x, y) => x[0] - y[0]);
    const c = dailyCloses(bars, CUT); if (c.length < 20) continue;
    const r = c.slice(1).map((x, i) => x / c[i] - 1), mu = r.reduce((a, b) => a + b, 0) / r.length;
    const sd = Math.sqrt(r.reduce((a, b) => a + (b - mu) ** 2, 0) / r.length);
    let jmp = -1; for (let i = 0; i + 5 < c.length; i++) jmp = Math.max(jmp, c[i + 5] / c[i] - 1);
    info[t] = { R: c[c.length - 1] / c[0] - 1, sd, J: jmp, days: c.length };
  }
  const typeOf = {};
  for (const mk of ['us', 'kr']){
    const el = Object.keys(info).filter(t => isKR(t) === (mk === 'kr') && !PRODS.has(t) && !CASES.includes(t));
    const q80 = (arr) => { const s = arr.slice().sort((a, b) => a - b); return s[Math.floor(s.length * 0.8)] ?? Infinity; };
    const sdC = q80(el.map(t => info[t].sd));
    const rest = el.filter(t => info[t].sd < sdC), jC = q80(rest.map(t => info[t].J));
    for (const t of el) typeOf[t] = info[t].sd >= sdC ? '고변동형' : info[t].J >= jC ? '급등형' : info[t].R >= 0.10 ? '상승형' : info[t].R <= -0.10 ? '하락형' : '횡보형';
  }
  return { info, typeOf };
}
const TYPES = ['상승형', '급등형', '횡보형', '하락형', '고변동형'];
function pick(pool, per, typeOf){
  const byT = {}; for (const t of pool.slice().sort((a, b) => sha(a) < sha(b) ? -1 : 1)) (byT[typeOf[t]] = byT[typeOf[t]] || []).push(t);
  const out = []; for (const ty of TYPES) out.push(...(byT[ty] || []).slice(0, per));
  const left = pool.filter(t => !out.includes(t)).sort((a, b) => sha(a) < sha(b) ? -1 : 1);
  while (out.length < per * TYPES.length && left.length) out.push(left.shift());
  return out;
}
const hasDays = (t, f) => new Set((DATA[t] || []).map(dayOf).filter(f)).size;
const { info: CLS, typeOf: TYPE } = classify();
const STG = { s1: {}, s2: {} };
for (const mk of ['us', 'kr']){
  const el = Object.keys(TYPE).filter(t => isKR(t) === (mk === 'kr'));
  STG.s1[mk] = pick(el.filter(t => (ORIG.has(t) || (V31 && mk === 'kr')) && hasDays(t, d => d <= CUT) >= 20), 2, TYPE);   // v3.1: 국장은 옛 스냅샷 소속 조건 없음(§16-1)
  STG.s2[mk] = pick(el.filter(t => !STG.s1[mk].includes(t) && hasDays(t, d => d > CUT && d <= NEWEND) >= 10), 6, TYPE);
}
const stageMeta = { s1: Object.fromEntries(['us', 'kr'].map(mk => [mk, STG.s1[mk].map(t => [t, TYPE[t]])])), s2: Object.fromEntries(['us', 'kr'].map(mk => [mk, STG.s2[mk].map(t => [t, TYPE[t]])])) };
if (has('--select-only')){ fs.writeFileSync(OUT, JSON.stringify(stageMeta)); console.log('단계 표본', JSON.stringify({ s1: { us: STG.s1.us.length, kr: STG.s1.kr.length }, s2: { us: STG.s2.us.length, kr: STG.s2.kr.length } })); process.exit(0); }
const S1 = new Set([...STG.s1.us, ...STG.s1.kr]), S2 = new Set([...STG.s2.us, ...STG.s2.kr]);

/* ── 장 시작 전에 아는 값: 국면·전날 일봉 등급·황금·유동성 ── */
const LV = { us: {}, kr: {} };
for (const m of ['us', 'kr']){ const dir = `history/${m}`; if (!fs.existsSync(dir)) continue;
  for (const f of fs.readdirSync(dir).filter(f => /^\d{4}-\d\d-\d\d\.json$/.test(f)).sort()){ try { const x = JSON.parse(fs.readFileSync(`${dir}/${f}`, 'utf8')); LV[m][f.slice(0, 10)] = x.market_state && x.market_state.level; } catch (e) {} } }
const prevKey = (obj, day) => { let best = null; for (const k of Object.keys(obj)) if (k < day && (!best || k > best)) best = k; return best; };
const LVC = {}; const lvOf = (m, day) => { const k = m + day; if (!(k in LVC)){ const p = prevKey(LV[m], day); LVC[k] = p ? LV[m][p] : null; } return LVC[k]; };
const GOLD = new Set(((J('backtest/gold-cases.json') || {}).events || []).map(e => e.ticker + '|' + e.date));
const dgPrev = (t, day) => { const T = DG[t]; if (!T) return null; const p = prevKey(T, day); return p ? { g: T[p][0], m: T[p][1], gold: GOLD.has(t + '|' + p) } : null; };
const LIQH = (((J('backtest/liquidity.json') || {}).regime) || {}).hist || [];
const liqAt = day => { let r = null; for (const [s, e, v] of LIQH) if (s < day) r = v; return r; };   // 그날 전 마지막 공개 구간

/* ── 비용(§4) ── */
const tickKR = (p, etf) => etf ? (p < 2000 ? 1 : 5) : p < 2000 ? 1 : p < 5000 ? 5 : p < 20000 ? 10 : p < 50000 ? 50 : p < 200000 ? 100 : p < 500000 ? 500 : 1000;
function netOf(t, p0, p1, mode, limitEntry){
  if (!(p0 > 0) || !(p1 > 0)) return null;
  const kr = isKR(t), etf = PRODS.has(t);
  if (mode === 'base') return (p1 / p0 - 1) * 100 - (kr ? (etf ? 0.03 : 0.21) : 0.05);
  if (kr){ const b = limitEntry ? p0 : p0 + tickKR(p0, etf), s = p1 - tickKR(p1, etf); return (s / b - 1) * 100 - (etf ? 0.03 : 0.21); }
  const sl = etf ? 0.0002 : 0.0003; return ((p1 * (1 - sl)) / (p0 * (limitEntry ? 1 : 1 + sl)) - 1) * 100;
}
const HZ = [5, 15, 30, 60, 120], HK = ['m5', 'm15', 'm30', 'm60', 'm120', 'cl'];
/* 5분봉 결과: 진입 봉 k0 시가(또는 지정 가격) → 각 시간 봉 종가 · 구간 최저(MAE) */
function out5(B, k0, p0){
  if (k0 < 0 || k0 >= B.length) return null; p0 = p0 != null ? p0 : B[k0][1]; if (!(p0 > 0)) return null;
  const ex = [], lo = [], hi = []; let mn = Infinity, mx = -Infinity;
  const lows = [], highs = []; for (let i = k0; i < B.length; i++){ mn = Math.min(mn, B[i][3]); mx = Math.max(mx, B[i][2]); lows.push(mn); highs.push(mx); }
  for (const h of HZ){ const i = k0 + h / 5 - 1; ex.push(i < B.length ? B[i][4] : null); lo.push(i < B.length ? lows[i - k0] : null); hi.push(i < B.length ? highs[i - k0] : null); }
  ex.push(B[B.length - 1][4]); lo.push(lows[lows.length - 1]); hi.push(highs[highs.length - 1]);
  return { p0, ex, lo, hi };
}
/* 1분봉 결과(지연 비교): 시각 ts 이후 첫 1분봉 시가 진입 → +h분 */
function out1(M, ts){
  if (!M || !M.length) return null; let j = M.findIndex(b => b[0] >= ts); if (j < 0) return null;
  const p0 = M[j][1], t0 = M[j][0], ex = [], lo = []; let mn = Infinity, k = j, last = null;
  for (const h of HZ){ const lim = t0 + h * 60 - 60; while (k < M.length && M[k][0] <= lim){ mn = Math.min(mn, M[k][3]); last = M[k]; k++; }
    ex.push(lim <= M[M.length - 1][0] && last ? last[4] : null); lo.push(ex[ex.length - 1] != null ? mn : null); }
  for (; k < M.length; k++) mn = Math.min(mn, M[k][3]);
  ex.push(M[M.length - 1][4]); lo.push(mn);
  return { p0, ex, lo };
}

/* ── 연구용 특징(그 봉까지 확정 값만) ── */
function feats(D, n, ctxDay){
  const L = D[n - 1]; if (n < 30 || !L) return null;
  const sl = (a, b) => D.slice(Math.max(0, a), Math.max(0, b));
  const tr = i => { const b = D[i], pc = i ? D[i - 1].c : b.c; return Math.max(b.h - b.l, Math.abs(b.h - pc), Math.abs(b.l - pc)); };
  let atr = 0; for (let i = n - 14; i < n; i++) atr += tr(i); atr /= 14;
  /* ADX14 (Wilder) — 최근 80봉 */
  const st = Math.max(1, n - 80); let sTR = 0, sP = 0, sM = 0, adx = null, dxs = [];
  for (let i = st; i < n; i++){
    const up = D[i].h - D[i - 1].h, dn = D[i - 1].l - D[i].l, p = up > dn && up > 0 ? up : 0, m = dn > up && dn > 0 ? dn : 0, T = tr(i);
    if (i - st < 14){ sTR += T; sP += p; sM += m; } else { sTR = sTR - sTR / 14 + T; sP = sP - sP / 14 + p; sM = sM - sM / 14 + m; }
    if (i - st >= 13 && sTR > 0){ const pdi = sP / sTR * 100, mdi = sM / sTR * 100, dx = pdi + mdi > 0 ? Math.abs(pdi - mdi) / (pdi + mdi) * 100 : 0;
      if (adx == null){ dxs.push(dx); if (dxs.length === 14) adx = dxs.reduce((a, b) => a + b, 0) / 14; } else adx = (adx * 13 + dx) / 14; }
  }
  let sumTR = 0, hh = -Infinity, ll = Infinity; for (let i = n - 14; i < n; i++){ sumTR += tr(i); hh = Math.max(hh, D[i].h); ll = Math.min(ll, D[i].l); }
  const chop = hh > ll ? 100 * Math.log10(sumTR / (hh - ll)) / Math.log10(14) : null;
  const w12 = sl(n - 12, n), p12 = sl(n - 13, n - 1), rng12 = atr > 0 ? (Math.max(...w12.map(b => b.h)) - Math.min(...w12.map(b => b.l))) / atr : null;
  const p20 = sl(n - 21, n - 1), avgV = p20.length ? p20.reduce((a, b) => a + b.v, 0) / p20.length : 0;
  const l6 = sl(n - 6, n), pv20 = sl(n - 26, n - 6), avg6 = l6.reduce((a, b) => a + b.v, 0) / l6.length, avgP = pv20.length ? pv20.reduce((a, b) => a + b.v, 0) / pv20.length : 0;
  const g = i => (D[i].e9 - D[i].e20) / D[i].c * 100, s9 = i => (D[i].e9 - D[i - 3].e9) / D[n - 1].c * 100;
  const today = D.filter(b => b.day === L.day), hiToday = Math.max(...today.map(b => b.h));
  const pre12 = sl(n - 13, n - 1), hi12 = pre12.length ? Math.max(...pre12.map(b => b.h)) : null;
  const pRng = p12.length ? Math.max(...p12.map(b => b.h)) - Math.min(...p12.map(b => b.l)) : null;
  const vr = avgV > 0 ? L.v / avgV : null;
  return {
    gap: g(n - 1), slope9: s9(n - 1), acc: s9(n - 1) - s9(n - 4), align: g(n - 1) - g(n - 4), adx, atrp: atr / L.c * 100, chop, rng12,
    up6: l6.filter(b => b.c > b.o).length, vr, vtr: avgP > 0 ? avg6 / avgP : null, res: atr > 0 ? (hiToday - L.c) / atr : null,
    vwg: L.vw ? (L.c - L.vw) / L.vw * 100 : null, dret: ctxDay.pc ? (L.c / ctxDay.pc - 1) * 100 : null, mins: (L.ts - ctxDay.t0) / 60,
    brk: hi12 != null && L.c > hi12, cons: pRng != null && atr > 0 && pRng <= 2 * atr && hi12 != null && L.c > hi12 && vr != null && vr >= 1.5 && L.vw != null && L.c > L.vw,
    below20: L.c < L.e20, m: L.m,
  };
}

/* ── 재생 ── */
const UNI = [];   // v3.1 §16-3 기회 누락률: 종목·날마다 봉별 '관측됨/유효 신호 자리' 비트(지연 3 × 시간 6)
/* §28 RL(시장 대비 상대 강도): 같은 보존 자료의 지수 ETF 5분봉 — 코스닥 → 229200.KS · 코스피 → 069500.KS · 미장 → SPY(새 호출 없음) */
const BENCH = {}, benchOf = t => /\.KQ$/.test(t) ? '229200.KS' : /\.KS$/.test(t) ? '069500.KS' : 'SPY';
if (VGC3) for (const bt of ['229200.KS', '069500.KS', 'SPY']) if (DATA[bt]){ const by = {}; let lastC = null, cur = null;
  for (const b of DATA[bt]){ const d = dayOf(b); if (!cur || cur.day !== d){ cur = by[d] = { day: d, pc: lastC, ts: [], c: [] }; } cur.ts.push(b[0]); cur.c.push(b[4]); lastC = b[4]; }
  BENCH[bt] = by; }
const benchRet = (t, day, ts) => { const D = BENCH[benchOf(t)] && BENCH[benchOf(t)][day]; if (!D || D.pc == null) return null; let c = null;
  for (let i = 0; i < D.ts.length && D.ts[i] <= ts; i++) c = D.c[i]; return c == null ? null : (c / D.pc - 1) * 100; };   // 그 봉 시작 시각 이하 마지막 지수 봉(미래 없음)
const REC = [], BASE = [], BELOW = {}, PERF = { se: [], seLast: [], mtf: [] }, CASE = {}, CBARS = {};
const GCR = [];   // §22 골든크로스 사건(REC와 따로 — 기존 v3.1 집계에 섞지 않는다)
const rnd = (x, k = 3) => x == null || !isFinite(x) ? null : +x.toFixed(k);
const t0clock = Date.now();
for (const [t, bars] of Object.entries(DATA)){
  const kr = isKR(t), mk = kr ? 'kr' : 'us';
  const days = []; let cur = null;
  for (const b of bars){ const day = dayOf(b); if (!cur || cur.day !== day){ cur = { day, off: b[6], bars: [] }; days.push(cur); } cur.bars.push(b); }
  const m1 = M1[t] ? M1[t].bars : null, m1By = {};
  if (m1) for (const b of m1){ const d = dayOf(b); (m1By[d] = m1By[d] || []).push(b); }
  for (let di = 4; di < days.length; di++){
    const today = days[di], B = today.bars, t0 = B[0][0], end = B[B.length - 1][0] + 300;
    const per = today.day <= CUT ? 'dev' : today.day <= NEWEND ? 'ind' : 'new';
    const stage = per === 'dev' && S1.has(t) ? 1 : per === 'ind' && S2.has(t) ? 2 : 0;
    const hist = days.slice(di - 4, di).flatMap(x => x.bars.map(b => b.slice(0, 6)));
    const base = { tz: kr ? 'Asia/Seoul' : 'America/New_York', gmtoffset: today.off, reg: { start: t0, end } };
    const pc = days[di - 1].bars[days[di - 1].bars.length - 1][4], dg = dgPrev(t, today.day);
    const C0 = { t, mk, per, stage, day: today.day, lv: lvOf(mk, today.day), dgS: !!(dg && dg.g >= 4), dgM: !!(dg && dg.m === 1), gold: !!(dg && dg.gold), liq: liqAt(today.day), etf: PRODS.has(t), case: CASES.includes(t) };
    const M = m1By[today.day] || null;
    const nextK = ts => B.findIndex(b => b[0] >= ts);
    const outs = tauEnd => { const o = {}; for (const d of [0, 5, 20]){ const k = nextK(tauEnd + d * 60); o[d] = k >= 0 ? out5(B, k, null) : null; } return o; };
    const outs1 = tauEnd => M ? Object.fromEntries([0, 1, 5, 20].map(d => [d, out1(M, tauEnd + d * 60)])) : null;
    /* 봉마다 그 봉 끝까지만 — 상태·특징 */
    const UG = V31 ? { t, mk, day: today.day, stage, per, case: C0.case, etf: C0.etf, idx: new Map(), good: new Int32Array(B.length) } : null;
    const FE = {}, CXm = {}; let prev = null, run = 0, upRun = 0, dHi = -Infinity, dLo = Infinity;
    const VWR = [], GCD = [];   // §22: 봉마다 종가·VWAP(회복 시점 찾기) · 그날 골든크로스 사건
    for (let k = 0; k < B.length; k++){
      const tau = B[k][0] + 300, q0 = process.hrtime.bigint(); dHi = Math.max(dHi, B[k][2]); dLo = Math.min(dLo, B[k][3]);
      if (UG){ UG.idx.set(B[k][0], k); let gd = 0; [0, 5, 20].forEach((d, j) => { const kk = nextK(tau + d * 60), o = kk >= 0 ? out5(B, kk, null) : null; if (!o) return;
        for (let i = 0; i < 6; i++){ if (o.ex[i] == null) continue; const v = netOf(t, o.p0, o.ex[i], 'cons'); if (v != null && v >= (kr ? 1.0 : 0.5)) gd |= 1 << (j * 6 + i); } }); UG.good[k] = gd; }
      const A = ctx.mtf({ ...base, lastTrade: tau, bars: hist.concat(B.slice(0, k + 1).map(b => b.slice(0, 6))) }, tau);
      PERF.mtf.push(Number(process.hrtime.bigint() - q0) / 1e6);
      const D = A && A.tf[5].filter(r => r.done), L = D && D[D.length - 1];
      if (!L || L.ts !== B[k][0]) continue;
      const st = A.state; run = st === prev ? run + 1 : 1; upRun = st === 'up' ? (prev === 'up' ? upRun + 1 : 1) : 0;
      const F = feats(D, D.length, { pc, t0 }); if (F){ F.state = st; F.upRun = upRun; F.T = A.T ? A.T.dir : null; }
      if (VWGC){ VWR.push({ k, c: L.c, vw: L.vw, ts: L.ts, tau });
        /* 화면 idMtf() 5분 확정봉 그대로: EMA9가 EMA20을 아래→위로 넘은 봉(장 시작 30분 뒤 — 화면 ▲ 재돌파와 같은 시작 제한) */
        const n = D.length, P1 = D[n - 2];
        if (F && P1 && n >= 21 && L.day === today.day && L.ts >= t0 + 1800 && L.e9 > L.e20 && P1.e9 <= P1.e20){
          const lowA = Math.min(...D.slice(n - 6).map(b => b.l)), lowB = Math.min(...D.slice(n - 18, n - 6).map(b => b.l)), dt = dTrend(t, today.day);
          GCD.push({ ...C0, kind: 'gc', ts: B[k][0], k, F: { m: F.m, chop: F.chop, vtr: F.vtr, vr: F.vr, adx: F.adx, gap: F.gap, state: st, T: F.T },
            G: { below: L.vw != null && L.c < L.vw, vw: L.vw, c: L.c, held: !!(A.P && A.P.held), hl: lowA > lowB, sl20: L.e20 > D[n - 4].e20,
              room: L.vw ? (L.vw - L.c) / L.c * 100 : null, resP: (dHi - L.c) / L.c * 100, dUp: dt ? dt.up : null },
            O: outs(tau), O1: outs1(tau), ...(PAIR || VGC2 || VGC3 ? { _B: B } : {}),
            ...(VGC2 || VGC3 ? { X2: (() => { const pv = GCD.length ? GCD[GCD.length - 1] : null, dp = dPull(t, today.day);
              const D30 = A.tf && A.tf[30] ? A.tf[30].filter(r => r.done) : [], j3 = D30.length - 1, x3 = D30[j3];   // 화면 idMtf()의 30분 확정봉 그대로
              const t2 = D30.length >= 20 && x3.e9 > x3.e20 && x3.e20 >= D30[j3 - 3].e20;   // §26 T2: 30분 이평 상승(EMA9 > EMA20 ∧ EMA20 3봉 전 이상 · VWAP 조건 없음)
              return { maB: L.vw != null && L.e9 < L.vw && L.e20 < L.vw, t2, c30vw: x3 && x3.vw != null ? x3.c > x3.vw : null, e9: L.e9, e20: L.e20, s9: F.slope9, acc: F.acc, align: F.align, brk: !!F.brk,
                pb: dp ? dp.pb : null, surge: dp ? rnd(dp.surge, 2) : null, off: dp ? rnd(dp.off, 2) : null, rep: pv ? (B[k][0] - pv.ts) / 60 : null, nGC: GCD.length,
                og: rnd((B[0][1] / pc - 1) * 100, 3), /* §28 og 시가 갭 · rl 당일 수익률 − 지수 ETF 같은 시각 당일 수익률 */ rl: (() => { const br = VGC3 ? benchRet(t, today.day, L.ts) : null; return br == null ? null : rnd((L.c / pc - 1) * 100 - br, 3); })() }; })() } : {}) }); } }   // _B: §24 짝 비교의 같은 청산 봉(그날 5분봉 참조 · 저장 안 함)
      FE[B[k][0]] = F; if (F && F.below20) (BELOW[t + today.day] = BELOW[t + today.day] || []).push(B[k][0]);
      if (k >= 6 && k % 3 === 0 && F) BASE.push({ ...C0, h: Math.floor(F.m / 60), am: F.m < (kr ? 720 : 750), O: outs(tau), O1: outs1(tau) });
      if (F && st !== prev && ['up', 'go', 'wait'].includes(st)) REC.push({ ...C0, kind: 'state', typ: st, ts: B[k][0], F, O: outs(tau), O1: outs1(tau) });
      if (F && st === 'up' && run === 6) REC.push({ ...C0, kind: 'state', typ: 'up30', ts: B[k][0], F, O: outs(tau), O1: outs1(tau) });
      if (F && F.cons) REC.push({ ...C0, kind: 'cons', typ: 'cons', ts: B[k][0], F, O: outs(tau), O1: outs1(tau) });
      /* v3.1 §16-2: 기존 재돌파 = 화면 초록 ▲(idMtf().E.bars) — 그 봉이 확정된 순간 조건 충족 */
      if (V31 && F && A.E && A.E.bars && A.E.bars.length && A.E.bars[A.E.bars.length - 1].ts === B[k][0]) REC.push({ ...C0, kind: 'rb', typ: 'rb', ts: B[k][0], F, O: outs(tau), O1: outs1(tau) });
      /* §13: 캔들 맥락(화면 idCandleFeat 그대로) + 당일 위치 — 하락 주의 상태 진입·패턴 봉은 DREC에만 */
      if (F){ const cf = ctx.CF(A, L); if (cf){
        const cx = { into: cf.f.into, tr30: cf.f.tr30, toS: cf.f.toS, toR: cf.f.toR, cvr: cf.f.vr, pos: dHi > dLo ? (B[k][4] - dLo) / (dHi - dLo) : null, names: cf.names.filter(x => DPATS.includes(x)), m: F.m, state: st };
        CXm[B[k][0]] = cx; const sub = { m: F.m, dret: F.dret, state: st };
        if (st === 'down' && prev !== 'down') DREC.push({ ...C0, kind: 'dstate', ts: B[k][0], F: sub, cx, O: outs(tau) });
        if (cx.names.length) DREC.push({ ...C0, kind: 'cdl', ts: B[k][0], F: sub, cx, O: outs(tau) }); } }
      prev = st;
    }
    /* §22: VWAP 아래 골든크로스 뒤 그날 처음 종가 > VWAP 봉 = 'VWAP 회복까지 기다린 진입' 비교 */
    if (VWGC) for (const g of GCD){ if (g.G.below){ const x = VWR.find(v => v.k > g.k && v.vw != null && v.c > v.vw); if (x) g.RC = { ts: x.ts, bars: x.k - g.k, O: outs(x.tau) }; } GCR.push(g); }
    /* ⭐ (idStarEvents 하루 전체 — 화면 정의 lag 0 + 지정가 전략 변형) */
    const dIn = { ...base, lastTrade: end, price: B[B.length - 1][4], bars: hist.concat(B.map(b => b.slice(0, 6))), w52lo: HL[t] && HL[t][today.day] ? HL[t][today.day][1] : null };
    let q0 = process.hrtime.bigint();
    const evs = ctx.SE(dIn, end, CANDS);
    PERF.se.push(Number(process.hrtime.bigint() - q0) / 1e6);
    if (di % 5 === 0){ q0 = process.hrtime.bigint(); ctx.SE(dIn, end, UP, 12); PERF.seLast.push(Number(process.hrtime.bigint() - q0) / 1e6); }
    let ord = 0, ep = 0, lastTs = -1e12, lastEp = -1e12; const dayStars = [];
    for (const ev of evs){
      const kb = B.findIndex(b => b[0] === ev.ts); if (kb < 0) continue;
      const disp = ev.items.filter(c => c.dir === 'up' && !/@L/.test(c.id)), lims = ev.items.filter(c => /^(krvw|krema)/.test(c.id));
      const dn = ev.items.filter(c => c.dir === 'down');
      if (dn.length){ const cx = CXm[ev.ts] || null; DREC.push({ ...C0, kind: 'dstar', pats: dn.map(c => c.pat), ts: ev.ts, F: cx ? { m: cx.m, state: cx.state } : null, cx, O: outs(ev.ts + 300) }); }
      const lim = {};
      for (const c of lims){ const px = ev.px && ev.px[c.id]; if (px == null) continue;
        const cert = B[kb][3] <= px - (kr ? tickKR(px, PRODS.has(t)) : px * 0.0005);
        lim[c.id] = { px, cert, o: out5(B, kb, px) }; }
      if (!disp.length){ if (Object.keys(lim).length) REC.push({ ...C0, kind: 'lim', ts: ev.ts, lim }); continue; }
      ord++; if (ev.ts - lastEp > 1800){ ep++; } lastEp = ev.ts;
      const F = FE[ev.ts] || null, tau = ev.ts + 300;
      const rec = { ...C0, kind: 'star', ids: disp.map(c => c.id), ts: ev.ts, ord, ep, epFirst: ord === 1 || ev.ts - lastTs > 1800, F, O: outs(tau), O1: outs1(tau), lim, stateAt: ev.stateAt };
      REC.push(rec); dayStars.push(rec);
      lastTs = ev.ts;
    }
    /* 첫 별표 뒤 상승 지속 시간(분): 진입 봉부터 5분봉 종가 < EMA20이 처음 나올 때까지 · 당일 고가까지 */
    const Aend = ctx.mtf({ ...base, lastTrade: end, bars: dIn.bars }, end), TD = Aend ? Aend.tf[5].filter(r => r.done && r.day === today.day) : [];
    for (const r of dayStars){
      const i0 = TD.findIndex(b => b.ts > r.ts); if (i0 < 0) continue;
      let iEnd = TD.slice(i0).findIndex(b => b.c < b.e20); const hiI = TD.slice(i0).reduce((bi, b, i, a) => b.h > a[bi].h ? i : bi, 0);
      r.dur = { below20: iEnd < 0 ? null : iEnd * 5, censored: iEnd < 0, toHigh: hiI * 5 };
    }
    if (per === 'new' && (C0.case || DCASES.includes(t))) CBARS[t] = { day: today.day, rows: TD.map(b => [b.ts, b.o, b.h, b.l, b.c, b.v, rnd(b.e9, 4), rnd(b.e20, 4), b.vw == null ? null : rnd(b.vw, 4)]) };
    if (UG) UNI.push(UG);
    if (C0.case && per === 'new') CASE[t] = { day: today.day, bars: B.length, stars: dayStars.map(r => ({ hm: `${String(Math.floor(r.F ? r.F.m / 60 : 0)).padStart(2, '0')}:${String(r.F ? r.F.m % 60 : 0).padStart(2, '0')}`, ts: r.ts, ids: r.ids, ord: r.ord, ep: r.ep, state: r.F && r.F.state, F: r.F, O: r.O })) };
  }
}
console.error(`재생 ${((Date.now() - t0clock) / 1000).toFixed(0)}초 · 기록 ${REC.length} · 기준 ${BASE.length}`);

/* ── 통계 ── */
const TRACK = { us0: { mk: 'us', d: 0 }, kr20: { mk: 'kr', d: 20 }, kr5: { mk: 'kr', d: 5 }, kr0: { mk: 'kr', d: 0 } };
const hzi = h => HK.indexOf(h);
const val = (r, d, h, mode = 'cons', src = 'O') => { const o = r[src] && r[src][d]; if (!o) return null; const i = hzi(h); return netOf(r.t, o.p0, o.ex[i], mode); };
const gross = (r, d, h, src = 'O') => { const o = r[src] && r[src][d]; if (!o || o.ex[hzi(h)] == null) return null; return (o.ex[hzi(h)] / o.p0 - 1) * 100; };
const maeOf = (r, d, h, src = 'O') => { const o = r[src] && r[src][d]; if (!o || o.lo[hzi(h)] == null) return null; return (o.lo[hzi(h)] / o.p0 - 1) * 100; };
function boot(groups, B = 2000){            // 날짜 묶음 부트스트랩: groups = [[합, 개수], ...]
  const n = groups.length; if (n < 5) return null; let seed = 12345; const rnd01 = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
  const ms = []; for (let b = 0; b < B; b++){ let s = 0, c = 0; for (let i = 0; i < n; i++){ const g = groups[Math.floor(rnd01() * n)]; s += g[0]; c += g[1]; } ms.push(c ? s / c : 0); }
  ms.sort((a, b) => a - b); return { lo: ms[Math.floor(B * 0.025)], hi: ms[Math.floor(B * 0.975)], p: ms.filter(x => x <= 0).length / B };
}
function stats(recs, d, h, o = {}){
  const src = o.src || 'O', mode = o.mode || 'cons', V = [];
  for (const r of recs){ const v = val(r, d, h, mode, src); if (v == null) continue; V.push({ v, g: gross(r, d, h, src), mae: maeOf(r, d, h, src), day: r.day, t: r.t, ts: r.ts, hh: r.F ? Math.floor(r.F.m / 60) : r.h }); }
  const n = V.length; if (!n) return { n: 0 };
  const vs = V.map(x => x.v).sort((a, b) => a - b), net = vs.reduce((a, b) => a + b, 0) / n, gs = V.map(x => x.g), win = V.filter(x => x.v > 0), loss = V.filter(x => x.v <= 0);
  const hit = V.filter(x => x.g > 0).length / n, z = 1.96, wl = (hit + z * z / (2 * n) - z * Math.sqrt(hit * (1 - hit) / n + z * z / (4 * n * n))) / (1 + z * z / n);
  const aw = win.length ? win.reduce((a, b) => a + b.v, 0) / win.length : null, al = loss.length ? loss.reduce((a, b) => a + b.v, 0) / loss.length : null;
  let eq = 0, pk = 0, mdd = 0; for (const x of V.slice().sort((a, b) => a.ts - b.ts)){ eq += x.v; pk = Math.max(pk, eq); mdd = Math.min(mdd, eq - pk); }
  const maes = V.map(x => x.mae).filter(x => x != null).sort((a, b) => a - b);
  const R = { n, days: new Set(V.map(x => x.day)).size, tks: new Set(V.map(x => x.t)).size, hit: rnd(hit * 100, 1), hitLo: rnd(wl * 100, 1), pwin: rnd(win.length / n * 100, 1),
    mean: rnd(gs.reduce((a, b) => a + b, 0) / n), med: rnd(vs[n >> 1]), net: rnd(net), aw: rnd(aw), al: rnd(al), payoff: aw != null && al ? rnd(aw / -al, 2) : null,
    mae: maes.length ? rnd(maes.reduce((a, b) => a + b, 0) / maes.length) : null, mae10: maes.length ? rnd(maes[Math.floor(maes.length * 0.1)]) : null, mdd: rnd(mdd, 2) };
  if (o.boot){ const gm = new Map(); for (const x of V){ const g = gm.get(x.day) || [0, 0]; g[0] += x.v; g[1]++; gm.set(x.day, g); } const b = boot([...gm.values()]); if (b){ R.ci = [rnd(b.lo), rnd(b.hi)]; R.p = rnd(b.p, 4); } }
  if (o.base){ const bh = o.base; let w = 0, s = 0, sh = 0; const cnt = {}; for (const x of V) cnt[x.hh] = (cnt[x.hh] || 0) + 1;
    for (const [hh, c] of Object.entries(cnt)){ const bb = bh[hh]; if (bb){ s += c * bb.net; sh += c * bb.hit; w += c; } }
    if (w){ R.baseNet = rnd(s / w); R.baseHit = rnd(sh / w, 1); R.ex = rnd(net - s / w); } }
  return R;
}
/* 기준선(시간대별): 같은 시장·구간·표본 */
function baseBy(sel, d, h, src = 'O'){ const g = {}; for (const b of BASE) if (sel(b)){ const v = val(b, d, h, 'cons', src), gg = gross(b, d, h, src); if (v == null) continue; const x = g[b.h] = g[b.h] || { s: 0, hs: 0, n: 0 }; x.s += v; x.hs += gg > 0 ? 1 : 0; x.n++; }
  return Object.fromEntries(Object.entries(g).map(([k, x]) => [k, { net: x.s / x.n, hit: x.hs / x.n * 100, n: x.n }])); }
const baseAll = (bh) => { let n = 0, s = 0, hs = 0; for (const x of Object.values(bh)){ n += x.n; s += x.net * x.n; hs += x.hit * x.n; } return n ? { n, net: rnd(s / n), hit: rnd(hs / n, 1) } : { n: 0 }; };
/* 같은 사건 = 같은 종목·날, '앞 별표'와 w초 이내(사슬 기준 · 사전 등록 §3 문구 그대로) — 앞 별표는 지워져도 사슬을 잇는다 */
function dedup(recs, w = 1800){ const out = [], last = {}; for (const r of recs.slice().sort((a, b) => a.t < b.t ? -1 : a.t > b.t ? 1 : a.ts - b.ts)){ const k = r.t + r.day, lp = last[k]; last[k] = r.ts; if (lp != null && r.ts - lp <= w) continue; out.push(r); } return out; }

/* 기본 신호 */
const BASES = {
  star: r => r.kind === 'star', first: r => r.kind === 'star' && r.ord === 1,
  krema: r => r.kind === 'star' && r.ids.includes('krema'), krvw: r => r.kind === 'star' && r.ids.includes('krvw'), kr3: r => r.kind === 'star' && r.ids.includes('kr3'),
  w52: r => r.kind === 'star' && r.ids.includes('w52'), bigup: r => r.kind === 'star' && r.ids.includes('bigup'), invham: r => r.kind === 'star' && r.ids.includes('invham'),
  up: r => r.kind === 'state' && r.typ === 'up', up30: r => r.kind === 'state' && r.typ === 'up30', go: r => r.kind === 'state' && r.typ === 'go', wait: r => r.kind === 'state' && r.typ === 'wait',
  cons: r => r.kind === 'cons',
};
if (V31) BASES.rb = r => r.kind === 'rb';
const CONT = ['gap', 'slope9', 'acc', 'align', 'adx', 'atrp', 'chop', 'rng12', 'up6', 'vr', 'vtr', 'res', 'vwg', 'dret', 'ord', 'mins'];
const CATF = {
  '직전 12봉 고가 돌파': r => r.F && r.F.brk, '오전': r => r.F && r.F.m < (r.mk === 'kr' ? 720 : 750), '오후': r => r.F && r.F.m >= (r.mk === 'kr' ? 720 : 750),
  '전날 강세장': r => r.lv === 'strong', '전날 중립': r => r.lv === 'neutral', '전날 주의장': r => r.lv === 'caution', '전날 약세장': r => r.lv === 'weak',
  '전날 일봉 강세(등급≥4)': r => r.dgS, '전날 💡강한다중': r => r.dgM, '전날 🏆황금': r => r.gold,
  '유동성 확대': r => r.liq === 1, '유동성 중립': r => r.liq === 0, '유동성 축소': r => r.liq === -1,
  '횡보 후 재돌파(CONS)': r => r.F && r.F.cons, '초기 상승형(up 30분 이내)': r => r.F && r.F.state === 'up' && r.F.upRun <= 6, '상승 지속형(up 30분 넘게)': r => r.F && r.F.upRun > 6,
};
/* v3.1 §16-2: 재돌파 탐색에만 더하는 범주 2개(기존 바탕 신호 탐색은 §6 그대로) · RB1 고정 산식 */
const CATX = { '30분 추세 위': r => r.F && r.F.T === 'up', 'VWAP 위': r => r.F && r.F.vwg != null && r.F.vwg > 0 };
const catOf = c => CATF[c] || CATX[c];
const RB1 = { parts: [{ cat: '30분 추세 위', label: '30분 추세 위' }, { cat: '직전 12봉 고가 돌파', label: '직전 12봉 고가 돌파(현재 봉 제외)' }, { cat: 'VWAP 위', label: 'VWAP 위' }] };
const fv = (r, f) => f === 'ord' ? r.ord : r.F ? r.F[f] : null;
const QS = [0.2, 0.4, 0.6, 0.8];
function quant(recs, f){ const xs = recs.map(r => fv(r, f)).filter(x => x != null && isFinite(x)).sort((a, b) => a - b); return xs.length < 20 ? null : QS.map(q => xs[Math.floor(xs.length * q)]); }
const mkFilter = (f, side, thr) => r => { const x = fv(r, f); return x != null && (side === '≥' ? x >= thr : x <= thr); };

/* ── 1차 탐색(§6) ── */
const s1recs = REC.filter(r => r.stage === 1), s2recs = REC.filter(r => r.stage === 2);
const STAGE1 = {}, SEL = {};
for (const [tk, T] of Object.entries({ us0: TRACK.us0, kr20: TRACK.kr20, kr5: TRACK.kr5 })){
  const bsel = b => b.mk === T.mk && b.stage === 1;
  const bh = {}; for (const h of ['m15', 'm30', 'm60']) bh[h] = baseAll(baseBy(bsel, T.d, h));
  STAGE1[tk] = { base: bh, bases: {} }; const passAll = [], passRB = [];
  for (const [bn, bf] of Object.entries(BASES)){
    const PA = bn === 'rb' ? passRB : passAll, CFX = bn === 'rb' ? { ...CATF, ...CATX } : CATF;   // 재돌파는 칸을 따로 씀(§16-2)
    const R = s1recs.filter(r => r.mk === T.mk && bf(r)); if (!R.length) continue;
    const one = STAGE1[tk].bases[bn] = { all: {}, singles: [], pairs: [], tested: 0 };
    for (const h of ['m15', 'm30', 'm60']) one.all[h] = stats(dedup(R), T.d, h);
    const ok = (s, h) => s.n >= 30 && s.net > 0 && s.hit >= bh[h].hit + 3;
    const evalF = (fn, nb) => { let best = null; for (const h of ['m15', 'm30', 'm60']){ const s = stats(dedup(R.filter(fn)), T.d, h); one.tested++;
        if (!ok(s, h)) continue; if (nb){ const sn = stats(dedup(R.filter(nb)), T.d, h); if (!(sn.n >= 30 && sn.net > 0)) continue; s.nb = sn.net; }
        if (!best || s.net > best.s.net) best = { h, s }; } return best; };
    const singles = [];
    for (const f of CONT){ const q = quant(R, f); if (!q) continue;
      for (const side of ['≥', '≤']) for (let i = 0; i < 4; i++){
        const ni = side === '≥' ? (i === 0 ? 1 : i - 1) : (i === 3 ? 2 : i + 1);
        const b = evalF(mkFilter(f, side, q[i]), mkFilter(f, side, q[ni]));
        if (b) singles.push({ f, side, thr: q[i], nbThr: q[ni], h: b.h, ...b.s, label: `${f} ${side} ${rnd(q[i], 3)}` }); } }
    for (const [lab, fn] of Object.entries(CFX)){ const b = evalF(fn, null); if (b) singles.push({ cat: lab, h: b.h, ...b.s, label: lab }); }
    singles.sort((a, b) => b.net - a.net); one.singles = singles.slice(0, 10);
    const top = singles.slice(0, 3), fnOf = s => s.cat ? catOf(s.cat) : mkFilter(s.f, s.side, s.thr), nbOf = s => s.cat ? catOf(s.cat) : mkFilter(s.f, s.side, s.nbThr);
    for (let i = 0; i < top.length; i++) for (let j = i + 1; j < top.length; j++){
      const a = top[i], b = top[j]; const fn = r => fnOf(a)(r) && fnOf(b)(r);
      let best = null; for (const h of ['m15', 'm30', 'm60']){ const s = stats(dedup(R.filter(fn)), T.d, h); one.tested++; if (!ok(s, h)) continue;
        const n1 = stats(dedup(R.filter(r => nbOf(a)(r) && fnOf(b)(r))), T.d, h), n2 = stats(dedup(R.filter(r => fnOf(a)(r) && nbOf(b)(r))), T.d, h);
        if (!(n1.net > 0 && n2.net > 0)) continue; if (!best || s.net > best.s.net) best = { h, s }; }
      if (best) one.pairs.push({ parts: [a, b].map(x => ({ f: x.f, side: x.side, thr: x.thr, nbThr: x.nbThr, cat: x.cat, label: x.label })), h: best.h, ...best.s, label: a.label + ' ∧ ' + b.label });
    }
    for (const s of top) PA.push({ base: bn, parts: [{ f: s.f, side: s.side, thr: s.thr, nbThr: s.nbThr, cat: s.cat, label: s.label }], h: s.h, s1: s, single: true });
    for (const p of one.pairs) PA.push({ base: bn, parts: p.parts, h: p.h, s1: p, single: false });
  }
  passAll.sort((a, b) => (b.single - a.single) || (b.s1.net - a.s1.net));
  SEL[tk] = passAll.slice(0, 8);
  if (V31){ passRB.sort((a, b) => (b.single - a.single) || (b.s1.net - a.s1.net)); SEL[tk] = SEL[tk].concat(passRB.slice(0, 4));
    /* RB1 고정 산식 — 1차 통과와 무관하게 2차로(사전 가설 1개) · 시간 = 1차 15·30·60분 중 비용 뒤 최고 */
    const R = s1recs.filter(r => r.mk === T.mk && r.kind === 'rb'), F1 = RB1.parts.map(p => catOf(p.cat)); let best = null;
    for (const h of ['m15', 'm30', 'm60']){ const s = stats(dedup(R.filter(r => F1.every(f => f(r)))), T.d, h); if (s.n && (!best || s.net > best.s.net)) best = { h, s }; }
    STAGE1[tk].rb1 = best; SEL[tk].push({ base: 'rb', parts: RB1.parts, h: best ? best.h : 'm30', s1: best ? best.s : { n: 0 }, single: false, fixed: true }); }
  STAGE1[tk].tested = Object.values(STAGE1[tk].bases).reduce((a, b) => a + b.tested, 0);
}

/* ── 2차 독립 검증(§7) ── */
const partFn = (p, nb) => p.cat ? catOf(p.cat) : mkFilter(p.f, p.side, nb ? p.nbThr : p.thr);
const candFn = (c, nbIdx) => r => BASES[c.base](r) && c.parts.every((p, i) => partFn(p, i === nbIdx)(r));
const STAGE2 = [];
for (const [tk, list] of Object.entries(SEL)){ const T = TRACK[tk];
  for (const c of list){
    const bhh = baseBy(b => b.mk === T.mk && b.stage === 2, T.d, c.h);
    const R = dedup(s2recs.filter(r => r.mk === T.mk && candFn(c)(r)));
    const s = stats(R, T.d, c.h, { boot: true, base: bhh });
    const nbs = c.parts.map((p, i) => p.cat ? null : stats(dedup(s2recs.filter(r => r.mk === T.mk && candFn(c, i)(r))), T.d, c.h).net);
    const baseOnly = stats(dedup(s2recs.filter(r => r.mk === T.mk && BASES[c.base](r))), T.d, c.h, { base: bhh });
    STAGE2.push({ track: tk, fixed: !!c.fixed, base: c.base, label: c.parts.map(p => p.label).join(' ∧ '), h: c.h, parts: c.parts, s1: { n: c.s1.n, net: c.s1.net, hit: c.s1.hit }, s2: s, nb: nbs, baseOnly });
  }
}
/* BH 보정 */
{ const ps = STAGE2.map((x, i) => [x.s2.p != null ? x.s2.p : 1, i]).sort((a, b) => a[0] - b[0]), m = ps.length;
  let minq = 1; for (let k = m - 1; k >= 0; k--){ const q = Math.min(minq, ps[k][0] * m / (k + 1)); minq = q; STAGE2[ps[k][1]].q = rnd(q, 4); } }
for (const x of STAGE2){ const s = x.s2;
  x.why = []; if (!(s.n >= 50)) x.why.push(`사건 ${s.n || 0} < 50`); if (!(s.net > 0)) x.why.push(`비용 뒤 ${s.net}% ≤ 0`);
  if (!(s.baseHit != null && s.hit >= s.baseHit + 3)) x.why.push(`적중 ${s.hit}% < 기준선 ${s.baseHit}+3`); if (!(s.ex > 0)) x.why.push(`기준선 대비 ${s.ex} ≤ 0`);
  if (x.nb.some(v => v != null && !(v > 0))) x.why.push('이웃 임계값 비용 뒤 ≤ 0(절벽)'); if (!(x.q < 0.10)) x.why.push(`BH q ${x.q} ≥ 0.10`);
  x.pass = !x.why.length; }

/* ── 3차 전체 확대(§7) ── */
const allDays = [...new Set(REC.filter(r => r.per !== 'new').map(r => r.day))].sort(), blk = d => Math.min(3, Math.floor(allDays.indexOf(d) / (allDays.length / 4)));
const STAGE3 = [];
for (const x of STAGE2.filter(x => x.pass)){ const T = TRACK[x.track], c = { base: x.base, parts: x.parts };
  const pool = REC.filter(r => r.mk === T.mk && r.per !== 'new' && candFn(c)(r));
  const R = dedup(pool.filter(r => !r.case && !r.etf)), bh = baseBy(b => b.mk === T.mk && b.per !== 'new' && !b.case && !b.etf, T.d, x.h);
  const all = stats(R, T.d, x.h, { boot: true, base: bh });
  const halves = { dev: stats(R.filter(r => r.per === 'dev'), T.d, x.h), ind: stats(R.filter(r => r.per === 'ind'), T.d, x.h) };
  const wf = [0, 1, 2, 3].map(b => stats(R.filter(r => blk(r.day) === b), T.d, x.h));
  const byT = {}; for (const r of R){ const v = val(r, T.d, x.h); if (v != null) byT[r.t] = (byT[r.t] || 0) + v; }
  const topT = Object.entries(byT).sort((a, b) => b[1] - a[1])[0], dropTop = topT ? stats(R.filter(r => r.t !== topT[0]), T.d, x.h) : null;
  const withCase = stats(dedup(pool.filter(r => !r.etf)), T.d, x.h), etf = stats(dedup(pool.filter(r => r.etf)), T.d, x.h);
  const why = []; if (!(all.net > 0)) why.push('전체 비용 뒤 ≤ 0'); if (!(halves.dev.net > 0 && halves.ind.net > 0)) why.push('반쪽 검증 실패');
  if (!(wf.filter(s => s.net > 0).length >= 3 && wf[3].net > 0)) why.push('워크포워드 실패'); if (!(dropTop && dropTop.net > 0)) why.push(`1위 종목(${topT && topT[0]}) 빼면 ≤ 0`);
  STAGE3.push({ track: x.track, label: x.base + ' · ' + x.label, h: x.h, all, halves, wf, topT: topT && topT[0], dropTop, withCase, etf, pass: !why.length, why });
}

/* ── §4·§5·§6·§7 서술 표 (2차 표본 독립 구간 · 3차 전체) ── */
const SETS = { s2: r => r.stage === 2, all: r => r.per !== 'new' && !r.case && !r.etf };
const TR4 = { us0: TRACK.us0, kr20: TRACK.kr20, kr5: TRACK.kr5 };
function split(baseFn, groups, hs = ['m15', 'm60'], dd = true){
  const out = {}; for (const [sk, sf] of Object.entries(SETS)) for (const [tk, T] of Object.entries(TR4)){
    const R0 = REC.filter(r => sf(r) && r.mk === T.mk && baseFn(r));
    const row = out[sk + '|' + tk] = {};
    for (const [g, gf] of Object.entries(groups)){ const R = R0.filter(gf); row[g] = {}; for (const h of hs) row[g][h] = stats(dd ? dedup(R) : R, T.d, h); } }
  return out; }
const isStar = BASES.star;
const ORDG = { '1번째': r => r.ord === 1, '2번째': r => r.ord === 2, '3번째 이후': r => r.ord >= 3 };
const HALF = { '오전': CATF['오전'], '오후': CATF['오후'] };
const HOURS = Object.fromEntries([9, 10, 11, 12, 13, 14, 15].map(h => [`${h}시`, r => r.F && Math.floor(r.F.m / 60) === h]));
const DRET = { '< −2%': r => r.F && r.F.dret < -2, '−2~0%': r => r.F && r.F.dret >= -2 && r.F.dret < 0, '0~2%': r => r.F && r.F.dret >= 0 && r.F.dret < 2, '2~5%': r => r.F && r.F.dret >= 2 && r.F.dret < 5, '5~10%': r => r.F && r.F.dret >= 5 && r.F.dret < 10, '≥ 10%': r => r.F && r.F.dret >= 10 };
const REG = { '상승장(strong)': r => r.lv === 'strong', '횡보장(neutral)': r => r.lv === 'neutral', '주의장(caution)': r => r.lv === 'caution', '하락장(weak)': r => r.lv === 'weak' };
const FREQ = { '1개': r => r.ord === 1, '2~3개': r => r.ord >= 2 && r.ord <= 3, '4~6개': r => r.ord >= 4 && r.ord <= 6, '7개 이상': r => r.ord >= 7 };
const UPT = { '초기 상승형': CATF['초기 상승형(up 30분 이내)'], '상승 지속형': CATF['상승 지속형(up 30분 넘게)'], '횡보 후 재상승형': CATF['횡보 후 재돌파(CONS)'] };
const DESC = {
  ord_raw: split(isStar, ORDG, ['m15', 'm60'], false), ord_ep: split(isStar, ORDG), half: split(isStar, HALF), hour: split(isStar, HOURS, ['m60']), dret: split(isStar, DRET), regime: split(isStar, REG), freq: split(isStar, FREQ, ['m15', 'm60'], false), uptype: split(isStar, UPT),
  per_cand: split(r => r.kind === 'star', Object.fromEntries(UP.map(c => [c.id, r => r.ids.includes(c.id)])), ['m15', 'm30', 'm60']),
};
/* 첫 별표 뒤 상승 지속 시간 · 반복 별표 추가 예측력 */
const DUR = {}; for (const mk of ['us', 'kr']){ const R = REC.filter(r => r.kind === 'star' && r.ord === 1 && r.mk === mk && r.per !== 'new' && r.dur);
  const xs = R.filter(r => !r.dur.censored).map(r => r.dur.below20).sort((a, b) => a - b), hs = R.map(r => r.dur.toHigh).sort((a, b) => a - b);
  DUR[mk] = { n: R.length, censored: R.filter(r => r.dur.censored).length, medBelow20: xs.length ? xs[xs.length >> 1] : null, p25: xs.length ? xs[Math.floor(xs.length / 4)] : null, p75: xs.length ? xs[Math.floor(xs.length * 3 / 4)] : null, medToHigh: hs.length ? hs[hs.length >> 1] : null }; }
const REPEAT = {}; for (const [tk, T] of Object.entries(TR4)){ const R = REC.filter(r => r.kind === 'star' && r.mk === T.mk && r.per !== 'new' && !r.case && !r.etf);
  const firstPx = {}; for (const r of R) if (r.ord === 1 && r.O[T.d]) firstPx[r.t + r.day] = r.O[T.d].p0;
  const sec = R.filter(r => r.ord >= 2 && firstPx[r.t + r.day] && r.O[T.d]);
  REPEAT[tk] = { above: stats(sec.filter(r => r.O[T.d].p0 > firstPx[r.t + r.day]), T.d, 'm60'), below: stats(sec.filter(r => r.O[T.d].p0 <= firstPx[r.t + r.day]), T.d, 'm60'), first: stats(R.filter(r => r.ord === 1), T.d, 'm60') }; }

/* §5 횡보 필터·반복 제한 */
const krS1 = s1recs.filter(r => r.kind === 'star' && r.mk === 'kr' && r.F), gq = krS1.map(r => Math.abs(r.F.gap)).sort((a, b) => a - b), GAPQ20 = gq.length ? gq[Math.floor(gq.length * 0.2)] : 0.1;
const SIDE = { S1: r => r.F && r.F.adx != null && r.F.adx < 20, S2: r => r.F && r.F.chop != null && r.F.chop > 61.8, S3: r => r.F && Math.abs(r.F.gap) < GAPQ20,
  S4: r => r.F && r.F.vtr != null && r.F.vtr < 0.8, S5: r => r.F && r.F.rng12 != null && r.F.rng12 < 2, S6: r => r.F && r.F.adx != null && r.F.adx < 20 && r.F.vtr != null && r.F.vtr < 0.8 };
const GOOD = r => r.mk === 'kr' ? 1.0 : 0.5;
function sideCmp(baseFn){
  const out = {};
  for (const [sk, sf] of Object.entries({ s1: r => r.stage === 1, s2: r => r.stage === 2, all: SETS.all })) for (const [tk, T] of Object.entries(TR4)){
    const R = REC.filter(r => sf(r) && r.mk === T.mk && baseFn(r)); if (!R.length) continue;
    const good = R.filter(r => { const v = val(r, T.d, 'm60'); return v != null && v >= GOOD(r); });
    const row = out[sk + '|' + tk] = { all: { m15: stats(R, T.d, 'm15'), m30: stats(R, T.d, 'm30'), m60: stats(R, T.d, 'm60') }, nGood: good.length };
    for (const [k, f] of Object.entries(SIDE)){ const rm = R.filter(f), kp = R.filter(r => !f(r)), gRm = good.filter(f).length;
      row[k] = { rmShare: rnd(rm.length / R.length * 100, 1), missGood: good.length ? rnd(gRm / good.length * 100, 1) : null,
        kept: { m15: stats(kp, T.d, 'm15'), m30: stats(kp, T.d, 'm30'), m60: stats(kp, T.d, 'm60') }, removed: { m15: stats(rm, T.d, 'm15'), m30: stats(rm, T.d, 'm30'), m60: stats(rm, T.d, 'm60') } }; } }
  return out; }
const SIDEW = { krema: sideCmp(BASES.krema), star: sideCmp(isStar), wait: sideCmp(BASES.wait) };
/* 판정(§8): 1차·2차 모두 지운 쪽 < 남긴 쪽 · 남긴 쪽 +0.05%p 이상 · 누락률 ≤ 지운 비율 (현실 트랙, +60분) */
const SIDEV = {}; for (const [bk, tab] of Object.entries(SIDEW)) for (const tk of ['us0', 'kr20', 'kr5']){ for (const k of Object.keys(SIDE)){
  const ok = ['s1', 's2'].every(sk => { const row = tab[sk + '|' + tk]; if (!row || !row[k]) return false; const x = row[k], a = row.all.m60;
    return x.removed.m60.n > 0 && x.kept.m60.net > x.removed.m60.net && x.kept.m60.net - a.net >= 0.05 && x.missGood != null && x.missGood <= x.rmShare; });
  (SIDEV[bk] = SIDEV[bk] || {})[tk + '|' + k] = ok; } }
/* §24-4 횡보 필터 × 반복 억제 교집합(--pair 실행에서만 · 사전 등록 docs/2026-12-17-intraday-v3.md §24) — S·R 정의는 위 §8 그대로 */
let SIDEX = null, SIDEXV = null;
if (PAIR){
  const RF = new Map(), byTD = {};
  for (const r of REC) if (r.kind === 'star') (byTD[r.t + r.day] = byTD[r.t + r.day] || []).push(r);
  for (const [k, L] of Object.entries(byTD)){ L.sort((a, b) => a.ts - b.ts); let lk = null, prev = null, c = 0;
    for (const r of L){ const R1 = prev != null && r.ts - prev <= 1800, R2 = lk != null && !(BELOW[k] || []).some(ts => ts > lk && ts < r.ts); if (!R2) lk = r.ts; const R3 = ++c > 3; prev = r.ts; RF.set(r, { R1, R2, R3 }); } }
  const REP = { R1: r => RF.get(r).R1, R2: r => RF.get(r).R2, R3: r => RF.get(r).R3 };
  const FX = {}; for (const [sk, sf] of Object.entries(SIDE)) for (const [rk, rf] of Object.entries(REP)) FX[sk + '∧' + rk] = r => sf(r) && rf(r);
  Object.assign(FX, SIDE, REP);
  const FLAT = (r, d) => { const o = r.O && r.O[d]; if (!o || o.hi[3] == null || o.lo[3] == null) return null; const w = GOOD(r) / 100; return o.hi[3] < o.p0 * (1 + w) && o.lo[3] > o.p0 * (1 - w); };
  const lite = s => s && s.n ? [s.n, s.hit, s.net] : [0, null, null];
  SIDEX = {};
  for (const [sk, sf] of Object.entries({ s1: r => r.stage === 1, s2: r => r.stage === 2, all: SETS.all })) for (const [tk, T] of Object.entries(TR4)){
    const R = REC.filter(r => sf(r) && r.mk === T.mk && isStar(r) && RF.has(r)); if (!R.length) continue;
    const v60 = r => val(r, T.d, 'm60'), known = R.filter(r => v60(r) != null), good = known.filter(r => v60(r) >= GOOD(r)), flat = known.filter(r => FLAT(r, T.d));
    const all = stats(R, T.d, 'm60'), row = SIDEX[sk + '|' + tk] = { n: R.length, known: known.length, nGood: good.length, nFlat: flat.length, all: lite(all) };
    for (const [k, f] of Object.entries(FX)){ const rm = R.filter(f), kp = R.filter(r => !f(r));
      row[k] = { rm: rnd(rm.length / R.length * 100, 1), flatRm: flat.length ? rnd(flat.filter(f).length / flat.length * 100, 1) : null, missGood: good.length ? rnd(good.filter(f).length / good.length * 100, 1) : null,
        kept: lite(stats(kp, T.d, 'm60')), removed: lite(stats(rm, T.d, 'm60')) }; } }
  SIDEXV = {};
  for (const tk of Object.keys(TR4)) for (const k of Object.keys(FX)){
    const rows = ['s1', 's2'].map(sk => SIDEX[sk + '|' + tk]).filter(Boolean);
    const rule = rows.length === 2 && rows.every(row => { const x = row[k]; return x && x.removed[0] > 0 && x.kept[2] > x.removed[2] && x.kept[2] - row.all[2] >= 0.05 && x.missGood != null && x.missGood <= x.rm; });
    const k55 = rows.length === 2 && rows.every(row => row[k] && row[k].kept[1] >= 55);
    SIDEXV[tk + '|' + k] = { rule, k55 }; }
}
function repeatCmp(){ const out = {};
  for (const [sk, sf] of Object.entries({ s2: SETS.s2, all: SETS.all })) for (const [tk, T] of Object.entries(TR4)){
    const R = REC.filter(r => sf(r) && r.mk === T.mk && r.kind === 'star').sort((a, b) => a.t < b.t ? -1 : a.t > b.t ? 1 : a.ts - b.ts); if (!R.length) continue;
    /* R2: 별표 뒤 5분봉 종가 < EMA20 봉이 나온 뒤에만 다시(조건 초기화) — 봉마다 기록한 BELOW[종목+날짜] */
    const R2b = [], lastKeep = {};
    for (const r of R){ const k = r.t + r.day, lk = lastKeep[k]; if (lk == null || (BELOW[k] || []).some(ts => ts > lk && ts < r.ts)){ R2b.push(r); lastKeep[k] = r.ts; } }
    const cnt = {}; const R3 = R.filter(r => { const k = r.t + r.day; cnt[k] = (cnt[k] || 0) + 1; return cnt[k] <= 3; });
    const td = new Set(R.map(r => r.t + r.day)).size;
    out[sk + '|' + tk] = Object.fromEntries([['R0 없음', R], ['R1 사건당 첫 별표', dedup(R)], ['R2 EMA20 이탈 뒤 재무장', R2b], ['R3 하루 3개까지', R3]].map(([k, xs]) => [k, { perTkDay: rnd(xs.length / td, 2), m15: stats(xs, T.d, 'm15'), m60: stats(xs, T.d, 'm60') }])); }
  return out; }
const REPEATLIM = repeatCmp();

/* ── 2026-12-17 사용자 추가 지시(결과 전 · 탐색 비교 · 채택 기준 불변) ──
   (a) 반복 별표 묶음 방식: 15·30·60분 사슬 + 추세 전환 초기화(EMA20 아래 종가 봉 뒤에만 새 사건) — 별표 전체, 6시간
   (b) 최초 vs 반복: 그날 최초(ord 1) · 반복 전부(ord≥2, 별표마다) · 반복 중 새 사건 첫 별표 · 사건 안 반복 — 6시간, 날짜 부트스트랩 · 시간대 맞춘 기준선 */
function trReset(R){ const out = [], lastKeep = {}; for (const r of R.slice().sort((a, b) => a.t < b.t ? -1 : a.t > b.t ? 1 : a.ts - b.ts)){ const k = r.t + r.day, lk = lastKeep[k];
  if (lk == null || (BELOW[k] || []).some(ts => ts > lk && ts < r.ts)){ out.push(r); lastKeep[k] = r.ts; } } return out; }
const GROUPX = {}, FIRSTREP = {};
for (const [sk, sf] of Object.entries(SETS)) for (const [tk, T] of Object.entries(TR4)){
  const R = REC.filter(r => sf(r) && r.mk === T.mk && r.kind === 'star'); if (!R.length) continue;
  const td = new Set(R.map(r => r.t + r.day)).size;
  const bsel = b => b.mk === T.mk && (sk === 's2' ? b.stage === 2 : b.per !== 'new' && !b.case && !b.etf), BH = Object.fromEntries(HK.map(h => [h, baseBy(bsel, T.d, h)]));
  const six = xs => Object.fromEntries(HK.map(h => [h, stats(xs, T.d, h, { boot: true, base: BH[h] })]));
  GROUPX[sk + '|' + tk] = Object.fromEntries([['묶음 없음(별표마다)', R], ['15분 묶음', dedup(R, 900)], ['30분 묶음(사전 등록)', dedup(R, 1800)], ['60분 묶음', dedup(R, 3600)], ['추세 전환 초기화(EMA20 이탈 뒤)', trReset(R)]]
    .map(([k, xs]) => [k, { perTkDay: rnd(xs.length / td, 2), ...six(xs) }]));
  FIRSTREP[sk + '|' + tk] = Object.fromEntries([['그날 최초 별표', R.filter(r => r.ord === 1)], ['반복 별표 전부(별표마다)', R.filter(r => r.ord >= 2)],
    ['반복 중 새 사건 첫 별표(30분 넘게 쉰 뒤)', R.filter(r => r.ord >= 2 && r.epFirst)], ['사건 안 반복(30분 이내)', R.filter(r => !r.epFirst)]]
    .map(([k, xs]) => [k, { perTkDay: rnd(xs.length / td, 2), ...six(xs) }])); }

/* §6 첫 별표 교집합 · §7 기존 지표 교집합 */
const FIRSTX = { '첫 별표 단독': r => true, '+ 거래량 급증(1.5배↑)': r => r.F && r.F.vr >= 1.5, '+ 이동평균 상승 가속(acc>0)': r => r.F && r.F.acc > 0, '+ 전날 일봉 강세': r => r.dgS,
  '+ 직전 고가 돌파(재돌파)': r => r.F && r.F.brk, '+ 초기 상승형': UPT['초기 상승형'], '+ 상승 지속형': UPT['상승 지속형'], '+ 횡보 후 재상승형': UPT['횡보 후 재상승형'] };
const FIRST = split(BASES.first, FIRSTX, ['m15', 'm30', 'm60']);
const XDAILY = { '단독': r => true, '전날 일봉 강세(등급≥4)': r => r.dgS, '전날 💡강한다중': r => r.dgM, '전날 🏆황금(개발 구간만)': r => r.gold, ...REG, '유동성 확대': CATF['유동성 확대'], '유동성 중립': CATF['유동성 중립'], '유동성 축소': CATF['유동성 축소'] };
const CROSS = { star: split(isStar, XDAILY), first: split(BASES.first, XDAILY), up: split(BASES.up, XDAILY) };

/* §8 지연 비교 (1분봉 부분 표본: 2차 종목 · 1분봉 있는 날) · 5분봉 0·5·20 */
const DELAY = {}; for (const [bn, bf] of Object.entries({ star_ep: isStar, first: BASES.first, krema: BASES.krema, up: BASES.up, cons: BASES.cons })) for (const mk of ['us', 'kr']){
  const R = dedup(REC.filter(r => r.mk === mk && bf(r) && r.per !== 'new' && !r.case && !r.etf)), R1 = R.filter(r => r.O1 && S2.has(r.t));
  const B1 = BASE.filter(b => b.mk === mk && b.O1 && S2.has(b.t));
  const row = DELAY[bn + '|' + mk] = { m5: {}, m1: {}, base1: {} };
  for (const d of [0, 5, 20]) row.m5[d] = Object.fromEntries(['m5', 'm15', 'm30', 'm60', 'm120', 'cl'].map(h => [h, stats(R, d, h)]));
  for (const d of [0, 1, 5, 20]){ row.m1[d] = Object.fromEntries(['m5', 'm15', 'm30', 'm60'].map(h => [h, stats(R1, d, h, { src: 'O1' })])); row.base1[d] = Object.fromEntries(['m15', 'm60'].map(h => [h, stats(B1, d, h, { src: 'O1' })])); } }
/* 시간별 전체 표(기존 vs 후보): 2차·전체 × 트랙 × 6시간 */
const HZT = {}; for (const [bn, bf] of Object.entries({ '별표 전체(사건)': isStar, '첫 별표': BASES.first, 'EMA9 지정가 별표': BASES.krema, 'VWAP 지정가 별표': BASES.krvw, '적삼병': BASES.kr3, '상승 흐름 진입': BASES.up, '거의 다 왔어요(wait)': BASES.wait, '횡보 후 재돌파(CONS)': BASES.cons }))
  for (const [sk, sf] of Object.entries(SETS)) for (const [tk, T] of Object.entries(TR4)){
    const R = dedup(REC.filter(r => sf(r) && r.mk === T.mk && bf(r))); if (!R.length) continue;
    const bsel = b => b.mk === T.mk && (sk === 's2' ? b.stage === 2 : b.per !== 'new' && !b.case && !b.etf);
    HZT[`${bn}|${sk}|${tk}`] = Object.fromEntries(HK.map(h => [h, stats(R, T.d, h, { boot: true, base: baseBy(bsel, T.d, h) })])); }
const BASEL = {}; for (const [sk, bs] of Object.entries({ s2: b => b.per === 'ind' && S2.has(b.t), all: b => b.per !== 'new' && !b.case && !b.etf })) for (const [tk, T] of Object.entries(TR4))
  BASEL[sk + '|' + tk] = Object.fromEntries(HK.map(h => [h, stats(BASE.filter(b => b.mk === T.mk && bs(b)), T.d, h)]));
/* 지정가 전략 변형: 닿으면 체결 vs 1호가 관통 · lag 0/1/4 */
const LIMS = {}; for (const id of ['krema', 'krvw']) for (const per of ['dev', 'ind']) for (const lag of ['', '@L1', '@L4']){
  const key = id + lag, xs = REC.filter(r => r.per === per && !r.case && r.lim && r.lim[key]);
  const mk = (cert) => xs.filter(r => !cert || r.lim[key].cert);
  const st = (cert, h) => { const vals = []; for (const r of mk(cert)){ const L = r.lim[key]; const v = netOf(r.t, L.px, L.o && L.o.ex[hzi(h)], 'cons', true); if (v != null) vals.push(v); }
    const n = vals.length; return n ? { n, net: rnd(vals.reduce((a, b) => a + b, 0) / n), win: rnd(vals.filter(v => v > 0).length / n * 100, 1) } : { n: 0 }; };
  LIMS[`${key}|${per}`] = { touch: { m15: st(false, 'm15'), m60: st(false, 'm60') }, through: { m15: st(true, 'm15'), m60: st(true, 'm60') }, certShare: xs.length ? rnd(xs.filter(r => r.lim[key].cert).length / xs.length * 100, 1) : null }; }
/* 빈도 */
const FREQT = {}; for (const mk of ['us', 'kr']){ const R = REC.filter(r => r.kind === 'star' && r.mk === mk && r.per !== 'new'), td = new Set(REC.filter(r => r.mk === mk && r.per !== 'new').map(r => r.t + r.day)).size || 1, dd = new Set(R.map(r => r.day)).size || 1;
  FREQT[mk] = { starsPerTkDay: rnd(R.length / td, 2), epPerTkDay: rnd(dedup(R).length / td, 2), starsPerDay: rnd(R.length / dd, 1) }; }
/* 성능 */
const pct = (a, q) => { const s = a.slice().sort((x, y) => x - y); return s.length ? rnd(s[Math.floor(s.length * q)], 2) : null; };
const PERFO = { mtf_ms: { avg: rnd(PERF.mtf.reduce((a, b) => a + b, 0) / (PERF.mtf.length || 1), 2), p95: pct(PERF.mtf, 0.95) },
  se_fullday_ms: { avg: rnd(PERF.se.reduce((a, b) => a + b, 0) / (PERF.se.length || 1), 1), p95: pct(PERF.se, 0.95), max: pct(PERF.se, 0.999) },
  se_last12_ms: { avg: rnd(PERF.seLast.reduce((a, b) => a + b, 0) / (PERF.seLast.length || 1), 1), p95: pct(PERF.seLast, 0.95) } };

/* ── §13 탐색: 하락 주의 신호의 역발상 예측력 · 캔들 패턴 맥락 분리 (사전 등록 판정과 무관 · DREC만 사용) ── */
const mfeOf = (r, d, h) => { const o = r.O && r.O[d]; if (!o || !o.hi || o.hi[hzi(h)] == null) return null; return (o.hi[hzi(h)] / o.p0 - 1) * 100; };
function dstat(recs, d, h, o = {}){   // 오른 비율·내린 비율·평균 등락·평균 최고 상승폭·평균 최대 하락폭·역발상 매수 비용 뒤
  const S = stats(recs, d, h, o); if (!S.n) return S;
  let up = 0, dn = 0, n = 0, mf = 0, nm = 0; for (const r of recs){ const g = gross(r, d, h); if (g == null) continue; n++; if (g > 0) up++; else if (g < 0) dn++; const x = mfeOf(r, d, h); if (x != null){ mf += x; nm++; } }
  return { ...S, up: rnd(up / n * 100, 1), dn: rnd(dn / n * 100, 1), mfe: nm ? rnd(mf / nm) : null }; }
const DSETS = { s1: r => r.stage === 1, s2: r => r.stage === 2, all: r => r.per !== 'new' && !r.case && !r.etf };
const DEVT = { '⚠️ 하락 주의 별표(화면 정의)': r => r.kind === 'dstar', '🔵 하락 주의 상태 진입': r => r.kind === 'dstate',
  ...Object.fromEntries(DPATS.map(p => [`캔들: ${p}`, r => r.kind === 'cdl' && r.cx.names.includes(p)])) };
const DCTX = {
  '직전 30분 흐름': { '오르던 중': r => r.cx && r.cx.into === 'up', '내리던 중': r => r.cx && r.cx.into === 'down', '보합': r => r.cx && r.cx.into === 'flat' },
  '당일 위치': { '저점권(하위 1/3)': r => r.cx && r.cx.pos != null && r.cx.pos < 1 / 3, '중간': r => r.cx && r.cx.pos != null && r.cx.pos >= 1 / 3 && r.cx.pos <= 2 / 3, '고점권(상위 1/3)': r => r.cx && r.cx.pos != null && r.cx.pos > 2 / 3 },
  '지지·저항(15분 · ATR)': { '지지선 근접(≤0.5)': r => r.cx && r.cx.toS != null && r.cx.toS <= 0.5 && !(r.cx.toR != null && r.cx.toR <= 0.5), '저항선 근접(≤0.5)': r => r.cx && r.cx.toR != null && r.cx.toR <= 0.5 && !(r.cx.toS != null && r.cx.toS <= 0.5), '그 밖': r => r.cx && !((r.cx.toS != null && r.cx.toS <= 0.5) !== (r.cx.toR != null && r.cx.toR <= 0.5)) },
  '거래량(직전 20봉 대비)': { '급증(≥1.5배)': r => r.cx && r.cx.cvr != null && r.cx.cvr >= 1.5, '보통 이하(<1.5배)': r => r.cx && r.cx.cvr != null && r.cx.cvr < 1.5 },
};
/* 역발상 산식 2개 — 2026-12-17 효성중공업 사례를 본 뒤 정한 것이라 독립 검증이 아니다(탐색). 12-17은 통계에서 빠진다(per new) */
const isDown = r => r.kind === 'dstar' || r.kind === 'dstate';
const DCAND = {
  'C1 하락 주의 + 저점권 + 지지선 근접 + 거래량 급증': r => isDown(r) && DCTX['당일 위치']['저점권(하위 1/3)'](r) && r.cx.toS != null && r.cx.toS <= 0.5 && DCTX['거래량(직전 20봉 대비)']['급증(≥1.5배)'](r),
  'C2 아랫꼬리(잠자리 도지·망치형) + 내리던 중 + 지지선 근접': r => r.kind === 'cdl' && (r.cx.names.includes('잠자리 도지') || r.cx.names.includes('망치형')) && r.cx.into === 'down' && r.cx.toS != null && r.cx.toS <= 0.5,
};
const D5H = ['m5', 'm15', 'm30', 'm60', 'm120'], CONTRA = { events: {}, ctx: {}, cands: {}, base: {}, case: {} };
for (const [sk, sf] of Object.entries(DSETS)) for (const [tk, T] of Object.entries(TR4)){
  const key = sk + '|' + tk, P = DREC.filter(r => sf(r) && r.mk === T.mk);
  const bsel = b => b.mk === T.mk && (sk === 's1' ? b.stage === 1 : sk === 's2' ? b.stage === 2 : b.per !== 'new' && !b.case && !b.etf), BH = Object.fromEntries(HK.map(h => [h, baseBy(bsel, T.d, h)]));
  const BB = BASE.filter(bsel); CONTRA.base[key] = Object.fromEntries(HK.map(h => [h, dstat(BB, T.d, h)]));
  for (const [en, ef] of Object.entries(DEVT)){ const R = dedup(P.filter(ef)); if (!R.length) continue;
    (CONTRA.events[en] = CONTRA.events[en] || {})[key] = Object.fromEntries(HK.map(h => [h, dstat(R, T.d, h, sk === 's1' ? { base: BH[h] } : { boot: true, base: BH[h] })]));
    if (sk === 's1') continue;   // 맥락 분리는 2차·전체만(크기)
    for (const [cn, levels] of Object.entries(DCTX)) for (const [ln, lf] of Object.entries(levels)){ const X = R.filter(lf); if (X.length < 15) continue;
      ((CONTRA.ctx[en] = CONTRA.ctx[en] || {})[cn + '|' + ln] = CONTRA.ctx[en][cn + '|' + ln] || {})[key] = Object.fromEntries(D5H.map(h => [h, dstat(X, T.d, h, { base: BH[h] })])); } }
  for (const [cn, cf] of Object.entries(DCAND)){ const R = dedup(P.filter(cf));
    (CONTRA.cands[cn] = CONTRA.cands[cn] || {})[key] = Object.fromEntries(HK.map(h => [h, dstat(R, T.d, h, { boot: true, base: BH[h] })])); } }
/* 탐색 기준 표시(사전 등록 §7 2차 문턱을 빌려 '참고'로만): 1차·2차 각각 n≥50 · 비용 뒤>0 · 적중≥기준선+3 · 기준선 대비>0 — 15·30·60분 중 하나라도 */
for (const [cn, byKey] of Object.entries(CONTRA.cands)) for (const tk of Object.keys(TR4)){
  const okAt = (sk, h) => { const x = (byKey[sk + '|' + tk] || {})[h]; return !!(x && x.n >= 50 && x.net > 0 && x.baseHit != null && x.hit >= x.baseHit + 3 && x.ex > 0); };
  (CONTRA.verdict = CONTRA.verdict || {})[cn + '|' + tk] = ['m15', 'm30', 'm60'].filter(h => okAt('s1', h) && okAt('s2', h)); }
/* 사례: 효성중공업 2026-12-17 — 하락 주의 사건 하나하나(통계와 분리) */
for (const t of DCASES){ const R = DREC.filter(r => r.t === t && r.per === 'new').sort((a, b) => a.ts - b.ts); if (!R.length) continue;
  CONTRA.case[t] = { day: R[0].day, events: R.map(r => ({ hm: `${String(Math.floor(r.cx ? r.cx.m / 60 : 0)).padStart(2, '0')}:${String(r.cx ? r.cx.m % 60 : 0).padStart(2, '0')}`, kind: r.kind, pats: r.pats || (r.cx && r.cx.names) || [], cx: r.cx,
    out: Object.fromEntries([0, 5, 20].map(d => [d, Object.fromEntries(D5H.concat('cl').map(h => [h, { g: rnd(gross(r, d, h), 2), up: rnd(mfeOf(r, d, h), 2), dn: rnd(maeOf(r, d, h), 2) }]))])) })) }; }
CONTRA.meta = { n: DREC.length, kinds: Object.fromEntries(['dstar', 'dstate', 'cdl'].map(k => [k, DREC.filter(r => r.kind === k).length])), pats: DPATS, note: '§13 탐색 — 사전 등록 판정과 무관 · 역발상 = 신호 다음 봉(지연 반영) 매수, 보수 비용' };

/* ── 사례 3종목 시험 비교(사용자 지시 2026-12-17 · 원호스트 허락): 사례 종목은 1·2차 표본에서 빠져 있어 그 과거(≤12-16)가 그대로 보류 표본이다.
   기존(후보의 바탕 신호 · 별표 전체) vs 후보 산식 — 5·15·30·60·120분·종가, 좋은 신호 누락률, 12-17 사건 시각(차트용) */
const CASECMP = { note: '사례 종목 과거(개발+독립 구간)는 1·2차 선정·판정에 쓰이지 않은 보류 표본 · 12-17은 사건 시각만', cands: [] };
{ const CR = REC.filter(r => r.case && r.mk === 'kr'), hist = CR.filter(r => r.per !== 'new'), day17 = CR.filter(r => r.per === 'new');
  const pass3 = new Set(STAGE3.filter(x => x.pass).map(x => x.track + '|' + x.label));
  const one = (label, track, baseF, newF, info) => { const T = TRACK[track], O = dedup(hist.filter(baseF)), N = dedup(hist.filter(newF)), S = dedup(hist.filter(isStar));
    const good = O.filter(r => { const v = val(r, T.d, 'm60'); return v != null && v >= 1.0; }), miss = good.filter(r => !newF(r)).length;
    const per = {}; for (const t of CASES){ per[t] = { old: stats(O.filter(r => r.t === t), T.d, 'm15'), oldm60: stats(O.filter(r => r.t === t), T.d, 'm60'), neu: stats(N.filter(r => r.t === t), T.d, 'm15'), neum60: stats(N.filter(r => r.t === t), T.d, 'm60') }; }
    const hm = r => r.F ? `${String(Math.floor(r.F.m / 60)).padStart(2, '0')}:${String(r.F.m % 60).padStart(2, '0')}` : null;
    CASECMP.cands.push({ label, track, ...info,
      starAll: Object.fromEntries(HK.map(h => [h, stats(S, T.d, h)])), old: Object.fromEntries(HK.map(h => [h, stats(O, T.d, h)])), neu: Object.fromEntries(HK.map(h => [h, stats(N, T.d, h)])),
      nGood: good.length, missGood: good.length ? rnd(miss / good.length * 100, 1) : null, per,
      d17: Object.fromEntries(CASES.map(t => [t, { old: day17.filter(r => r.t === t && baseF(r)).map(r => ({ ts: r.ts, hm: hm(r) })), neu: day17.filter(r => r.t === t && newF(r)).map(r => ({ ts: r.ts, hm: hm(r) })) }])) }); };
  for (const [tk, list] of Object.entries(SEL)) if (TRACK[tk].mk === 'kr') for (const c of list){ const st2 = STAGE2.find(x => x.track === tk && x.base === c.base && x.label === c.parts.map(p => p.label).join(' ∧ '));
    one(c.base + ' · ' + c.parts.map(p => p.label).join(' ∧ '), tk, BASES[c.base], candFn(c), { h: c.h, pass2: !!(st2 && st2.pass), pass3: pass3.has(tk + '|' + c.base + ' · ' + c.parts.map(p => p.label).join(' ∧ ')), kind: 'up' }); }
  /* 역발상(§13 탐색) — 사례 3종목 과거의 하락 주의 사건 */
  const DH = DREC.filter(r => r.case && r.per !== 'new'), D17 = DREC.filter(r => r.case && r.per === 'new');
  for (const [cn, cf] of Object.entries(DCAND)) for (const tk of ['kr20', 'kr5']){ const T = TRACK[tk], O = dedup(DH.filter(isDown)), N = dedup(DH.filter(cf));
    CASECMP.cands.push({ label: cn, track: tk, kind: 'contra', pass2: false, pass3: false, explore: (CONTRA.verdict || {})[cn + '|' + tk] || [],
      old: Object.fromEntries(HK.map(h => [h, dstat(O, T.d, h)])), neu: Object.fromEntries(HK.map(h => [h, dstat(N, T.d, h)])),
      d17: Object.fromEntries(CASES.map(t => [t, { old: D17.filter(r => r.t === t && isDown(r)).map(r => ({ ts: r.ts })), neu: D17.filter(r => r.t === t && cf(r)).map(r => ({ ts: r.ts })) }])) }); } }

/* ── v3.1 §16-3: 다섯 산식 동일 조건 비교(서술용 — '검증 통과'는 §7·§14로만) · §16-4 시험 적용 선정 ── */
const COMP = {}, TRIAL = { picked: [], notes: [] };
if (V31){
  const STARB = ['star', 'first', 'krema', 'krvw', 'kr3', 'w52', 'bigup', 'invham'];
  const topOf = (tk, pred) => (SEL[tk] || []).find(c => !c.fixed && pred(c.base)) || null;
  const SETC = { s2: { r: r => r.stage === 2, u: u => u.stage === 2 }, all: { r: r => r.per !== 'new' && !r.case && !r.etf, u: u => u.per !== 'new' && !u.case && !u.etf } };
  const dcf = Object.entries(DCAND), WICK = r => r.kind === 'cdl' && (r.cx.names.includes('잠자리 도지') || r.cx.names.includes('망치형'));
  for (const [sk, S] of Object.entries(SETC)) for (const [tk, T] of Object.entries(TR4)){
    const j = [0, 5, 20].indexOf(T.d), U = UNI.filter(u => u.mk === T.mk && S.u(u));
    const goodN = HK.map((h, i) => { let c = 0; for (const u of U) for (let k = 0; k < u.good.length; k++) if ((u.good[k] >> (j * 6 + i)) & 1) c++; return c; });
    const BH = Object.fromEntries(HK.map(h => [h, baseBy(b => b.mk === T.mk && S.r(b), T.d, h)]));
    const rbx = topOf(tk, b => b === 'rb'), st1 = topOf(tk, b => STARB.includes(b)), rb1 = (SEL[tk] || []).find(c => c.fixed);
    const P = REC.filter(r => r.mk === T.mk && S.r(r)), PD = DREC.filter(r => r.mk === T.mk && S.r(r));
    const lab = c => c.parts.map(p => p.label).join(' ∧ ');
    const FAM = [
      ['RB0', '① 기존 재돌파(▲ 화면 그대로)', P, BASES.rb, null],
      ['RB1', '② 개선 재돌파 고정(RB1: ▲ ∧ ' + lab(RB1) + ')', P, rb1 ? candFn(rb1) : null, BASES.rb],
      ['RBX', rbx ? '② 개선 재돌파 탐색(RBX: ▲ ∧ ' + lab(rbx) + ')' : '② 개선 재돌파 탐색(RBX: 1차 통과 후보 없음)', P, rbx ? candFn(rbx) : null, BASES.rb],
      ['ST0', '③ 기존 별표(⭐ 전체)', P, isStar, null],
      ['ST1', st1 ? '④ v3.1 별표(' + st1.base + ' ∧ ' + lab(st1) + ')' : '④ v3.1 별표(1차 통과 후보 없음)', P, st1 ? candFn(st1) : null, st1 ? BASES[st1.base] : null],
      ['C1', '⑤ 역발상 ' + dcf[0][0], PD, dcf[0][1], isDown],
      ['C2', '⑤ 역발상 ' + dcf[1][0], PD, dcf[1][1], WICK],
      ['GO', '참고: 🟢 진입 조건 충족(go 상태 진입)', P, BASES.go, null],
    ];
    const rows = {};
    for (const [id, label, pool, fn, baseF] of FAM){
      if (!fn){ rows[id] = { label, none: true }; continue; }
      const all = pool.filter(fn), R = dedup(all), sig = {}; for (const r of all) (sig[r.t + r.day] = sig[r.t + r.day] || new Set()).add(r.ts);
      const BR = baseF ? dedup(pool.filter(baseF)) : null, cells = {};
      HK.forEach((h, i) => {
        const s = stats(R, T.d, h, { base: BH[h] });
        let cap = 0; for (const u of U){ const st = sig[u.t + u.day]; if (!st) continue; for (const ts of st){ const k = u.idx.get(ts); if (k != null && ((u.good[k] >> (j * 6 + i)) & 1)) cap++; } }
        let missB = null; if (BR){ const g = BR.filter(r => { const v = val(r, T.d, h); return v != null && v >= GOOD(r); }); missB = g.length ? rnd(g.filter(r => !fn(r)).length / g.length * 100, 1) : null; }
        cells[h] = { n: s.n, hit: s.hit, net: s.net, bh: s.baseHit, bn: s.baseNet, ex: s.ex, missU: goodN[i] ? rnd((1 - cap / goodN[i]) * 100, 1) : null, missB };
      });
      rows[id] = { label, sig: all.length, cells };
    }
    rows.BASE = { label: '기준선(같은 시간대 무작위 진입)', cells: Object.fromEntries(HK.map(h => [h, baseAll(BH[h])])) };
    COMP[sk + '|' + tk] = { bars: U.reduce((a, u) => a + u.good.length, 0), goodN: Object.fromEntries(HK.map((h, i) => [h, goodN[i]])), rows };
  }
  /* §16-4 선정: 국장 트랙 3차 통과(상승) → 3차 전체 비용 뒤 순 · 같은 산식은 하나 / 역발상은 §14 기준 */
  const krPass = STAGE3.filter(x => x.pass && TRACK[x.track].mk === 'kr').sort((a, b) => b.all.net - a.all.net), seen = new Set();
  for (const x of krPass){ if (seen.has(x.label) || TRIAL.picked.length >= 3) continue; seen.add(x.label);
    const tracks = krPass.filter(y => y.label === x.label).map(y => y.track);
    TRIAL.picked.push({ kind: 'up', label: x.label, h: x.h, tracks, all: x.all, valid: tracks.includes('kr20') ? '공개 화면(약 20분 지연)에서도 유효' : '캡처·실시간(5분 이내)에서만 유효' }); }
  for (const [cn] of dcf){ const hs = ((CONTRA.verdict || {})[cn + '|kr20']) || [], ok = hs.filter(h => { const x = ((CONTRA.cands[cn] || {})['all|kr20'] || {})[h]; return x && x.ci && x.ci[0] > 0; });
    if (ok.length && TRIAL.picked.length < 3) TRIAL.picked.push({ kind: 'contra', label: cn, h: ok[0], tracks: ['kr20'], all: CONTRA.cands[cn]['all|kr20'][ok[0]], valid: '공개 화면(약 20분 지연)에서도 유효' }); }
  const usPass = STAGE3.filter(x => x.pass && TRACK[x.track].mk === 'us');
  if (usPass.length) TRIAL.notes.push(`미장 3차 통과 ${usPass.length}개 — 대표 3종목이 모두 국장이라 적용 대상이 아님(보고만)`);
  if (!TRIAL.picked.length) TRIAL.notes.push('국장 트랙에서 §7 3차(상승) 또는 §14(역발상)를 통과한 산식이 없음 — 시험 적용하지 않음(§16-4)');
}

const OUTJ = { meta: { prereg: 'docs/2026-12-17-intraday-v3.md', generated: new Date().toISOString(), cut: CUT, newend: NEWEND, tickers: Object.keys(DATA).length,
    days: { dev: [...new Set(REC.filter(r => r.per === 'dev').map(r => r.day))].length, ind: [...new Set(REC.filter(r => r.per === 'ind').map(r => r.day))].length },
    m1: { tickers: Object.keys(M1).length, days: [...new Set(Object.values(M1).flatMap(x => x.bars.map(dayOf)))].sort().filter((d, i, a) => i === 0 || i === a.length - 1) },
    recs: REC.length, base: BASE.length, gapQ20: rnd(GAPQ20, 4), cases: CASES,
    v31: V31 ? { prereg: 'docs/2026-12-17-intraday-v3.md §16', sampleFix: '국장 1차 표본: 개발 구간 봉을 v2 스냅샷(09-18~)에서도 합침 · 옛 스냅샷 소속 조건 제외(국장만) · 미장 v3 그대로', rb: REC.filter(r => r.kind === 'rb').length } : null },
  stages: { ...stageMeta, cls: Object.fromEntries(Object.entries(CLS).map(([t, x]) => [t, [TYPE[t] || null, rnd(x.R * 100, 1), rnd(x.sd * 100, 2), rnd(x.J * 100, 1)]])) },
  stage1: STAGE1, selected: SEL, stage2: STAGE2, stage3: STAGE3, desc: DESC, dur: DUR, repeat: REPEAT, sideways: SIDEW, sidewaysVerdict: SIDEV, repeatLimit: REPEATLIM, groupX: GROUPX, firstRep: FIRSTREP, contra: CONTRA, caseCmp: CASECMP, caseBars: CBARS, comp: V31 ? COMP : undefined, trial: V31 ? TRIAL : undefined,
  first: FIRST, cross: CROSS, delay: DELAY, hz: HZT, baseline: BASEL, limits: LIMS, freq: FREQT, perf: PERFO, cases: CASE,
  unmeasured: ['테마 기술적 강세 순위·상승 가속도 — 날짜별 순위 기록이 2026-12-16부터(econ_rank_log)', '옵션 수급 — 날짜별 기록 2일(option_daily history_days)', '실물경제 순위·AI 종합 — 날짜별 기록 1~2일(econ_rank_history)'] };
fs.writeFileSync(OUT, JSON.stringify(OUTJ));
if (VWGC && GCDUMP) fs.writeFileSync(GCDUMP, JSON.stringify(GCR.map(g => ({ t: g.t, day: g.day, ts: g.ts, m: g.F.m, chop: g.F.chop, vtr: g.F.vtr, ...g.G }))));
if (PAIR){ const PR = require('./intraday-pair-stats')({ GCR, REC, BASES, CATF, CATX, dedup, rnd, netOf, boot, SIDEX, SIDEXV, GAPQ20 });
  fs.writeFileSync(PAIR, JSON.stringify(PR)); console.error(`§24 저장 ${PAIR} · ${(fs.statSync(PAIR).size / 1024).toFixed(0)}KB · 골든크로스 ${GCR.length}`); }
if (VGC2){ const V2 = require('./intraday-vgc2-stats')({ GCR, REC, stats, dedup, HK, rnd, BASES, CATF, CATX, REG, boot, netOf, CASES, pairStats: require('./intraday-pair-stats') });
  fs.writeFileSync(VGC2, JSON.stringify(V2)); console.error(`§26 저장 ${VGC2} · ${(fs.statSync(VGC2).size / 1024).toFixed(0)}KB · 골든크로스 ${V2.meta.gcs} · 선정 ${Object.entries(V2.sel).map(([k, v]) => k + ':' + (v.chosen ? v.chosen.ck + '@' + v.chosen.h : '없음')).join(' ')}`); }
if (VGC3){ const V3 = require('./intraday-vgc2-stats')({ GCR, REC, stats, dedup, HK, rnd, BASES, CATF, CATX, REG, boot, netOf, CASES, pairStats: require('./intraday-pair-stats'), V3: true });
  V3.meta.bench = { tickers: Object.keys(BENCH), rlNull: GCR.filter(g => g.X2 && g.X2.rl == null).length, gcs: GCR.filter(g => g.X2).length };
  fs.writeFileSync(VGC3, JSON.stringify(V3)); console.error(`§28 저장 ${VGC3} · ${(fs.statSync(VGC3).size / 1024).toFixed(0)}KB · 골든크로스 ${V3.meta.gcs} · 지수 ${Object.keys(BENCH).join(',')} · RL 빈 사건 ${V3.meta.bench.rlNull} · 선정 ${Object.entries(V3.sel).map(([k, v]) => k + ':' + (v.chosen ? v.chosen.ck + '@' + v.chosen.h : '없음')).join(' ')}`); }
if (VWGC){ const W = require('./intraday-vwgc-stats')({ GCR, REC, BASE, stats, dedup, baseBy, baseAll, HK, rnd, BASES, CATF, CATX, CASES, REG });
  fs.writeFileSync(VWGC, JSON.stringify(W)); console.error(`§22 저장 ${VWGC} · ${(fs.statSync(VWGC).size / 1024).toFixed(0)}KB · 골든크로스 ${GCR.length} · 선정 ${Object.entries(W.sel).map(([k, v]) => k + ':' + (v.chosen ? v.chosen.ck + '@' + v.chosen.h : '없음')).join(' ')}`); }
console.error(`저장 ${OUT} · ${(fs.statSync(OUT).size / 1024).toFixed(0)}KB · 2차 후보 ${STAGE2.length}개(통과 ${STAGE2.filter(x => x.pass).length}) · 3차 통과 ${STAGE3.filter(x => x.pass).length}${V31 ? ` · v3.1 시험 적용 후보 ${TRIAL.picked.length}개` : ''}`);
