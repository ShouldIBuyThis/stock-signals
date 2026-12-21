/**
 * 국장 장중 v5 — 5·15·30분 교집합 · 사전 눌림목 가격(지정가 계획) · 보유 시간별 전수표.
 * 사전 등록: docs/2026-12-17-intraday-v3.md §32 (결과 전 고정). 자료·구간·트랙·비용·사건 묶기·통과 기준은 §30과 같다.
 * §30 랩(tools/intraday-ks4-lab.js)의 자료·특징 코드(자체 시험 300/300 통과)를 그대로 옮기고, 아래만 더한다:
 *   ① 봉마다 그날 봉을 그 봉까지 잘라 화면 idMtf()를 다시 불러 15·30분 상태(P.held·P.breakout·T.dir·E.ok·state)를 그대로 쓴다(재구현 없음).
 *   ② 신호 시각에 미리 계산한 눌림목 가격 19개 + 겹침 171쌍으로 지정가 체결을 재생한다(도달·체결·체결 후 승률 분리).
 * 화면 함수는 index.html에서 문자열로 추출(tools/_harness.js). 운영 산식·화면·원장은 바꾸지 않는다. 결과는 backtest/intraday-ks5.json(연구 파일)에만.
 * 새 시세 호출 없음 — 보존 스냅샷(old·new)과 v3.1 보존 5분봉(fresh)만 읽는다. 3분봉 없음.
 *
 * 사용:
 *   node --max-old-space-size=12000 tools/intraday-ks5-lab.js --old /tmp/old.json --new /tmp/new.json --fresh /tmp/fresh.json --out backtest/intraday-ks5.json
 *   (로컬 시험) --minprior 2 --selftest 50 처럼 문턱만 낮춰 돌린다 — 결과 파일로 쓰지 않는다.
 */
const fs = require('fs'), vm = require('vm'), crypto = require('crypto'), H = require('./_harness');
const ARG = process.argv.slice(2), opt = (k, d) => { const i = ARG.indexOf(k); return i < 0 ? d : ARG[i + 1]; };
const CUT = '2026-11-09', NEWTAKE = opt('--newtake', '2026-12-15'), NEWEND = opt('--newend', '2026-12-16');
const OUT = opt('--out', 'backtest/intraday-ks5.json');
const MINPRIOR = +opt('--minprior', 10), SELFTEST = +opt('--selftest', 300), BOOTN = +opt('--boot', 2000);
const J = f => f && fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, 'utf8')) : null;
const t0clock = Date.now(), lap = m => console.error(`[${((Date.now() - t0clock) / 1000).toFixed(0)}s] ${m}`);

/* ── 화면 함수 추출(§30-1) ── */
const ctx = vm.createContext({ Math, Date, Number, Array, Object, Set, Map, String, Infinity, isFinite, JSON });
vm.runInContext(['idLocal', 'idEma', 'idAgg', 'idMtf', 'idCandleFeat'].map(H.extractFunction).join('\n') + '\nthis.mtf = idMtf; this.CF = idCandleFeat;', ctx);

/* ── 자료(§30-1): 국장만 · v3.1과 같은 합치기 규칙 ── */
const isKR = t => /\.(KS|KQ)$/.test(t);
const OLD = J(opt('--old')) || {}, NEW = J(opt('--new')) || {}, FRESH = J(opt('--fresh')) || {};
const dayOf = b => new Date((b[0] + b[6]) * 1000).toISOString().slice(0, 10);
const minOf = b => Math.floor(((b[0] + b[6]) % 86400) / 60);
const DATA = {};
for (const [t, D] of Object.entries(OLD)) if (isKR(t)) DATA[t] = D.bars.filter(b => dayOf(b) <= CUT);
for (const [t, D] of Object.entries(NEW)) if (isKR(t)) DATA[t] = (DATA[t] || []).concat(D.bars.filter(b => { const d = dayOf(b); return d > CUT && d <= NEWTAKE; }));
for (const [t, D] of Object.entries(FRESH)) if (isKR(t)) DATA[t] = (DATA[t] || []).concat(D.bars.filter(b => dayOf(b) > NEWTAKE));
for (const [t, D] of Object.entries(NEW)) if (isKR(t)){ const have = new Set((DATA[t] || []).map(b => b[0])); DATA[t] = (DATA[t] || []).concat(D.bars.filter(b => dayOf(b) <= CUT && !have.has(b[0]))); }
for (const t of Object.keys(DATA)){ const seen = new Set(); DATA[t] = DATA[t].filter(b => !seen.has(b[0]) && seen.add(b[0])).sort((a, b) => a[0] - b[0]); }

const SIG = J('signals.json') || { stocks: [] }, PRODS = new Set(), CAT = {};
for (const s of SIG.stocks || []){ if (/ETF|지수|레버리지|인버스/.test((s.category || '') + (s.name || '')) || s.leveraged) PRODS.add(s.ticker); if (isKR(s.ticker)) CAT[s.ticker] = s.category || null; }
for (const t of ['069500.KS', '229200.KS', '122630.KS', '114800.KS', '252670.KS', '233740.KQ', '251340.KQ', '0173Y0.KS', '0123G0.KS', '0183J0.KS', '453650.KS']) PRODS.add(t);
const CASES = ['053800.KQ', '122640.KQ', '067310.KQ'], AHN = '053800.KQ';
const TK = Object.keys(DATA).filter(t => !PRODS.has(t)).sort();
const benchOf = t => /\.KQ$/.test(t) ? '229200.KS' : '069500.KS';

/* 국면(§30-6): 전 거래일 history/kr market_state.level */
const LV = {}; if (fs.existsSync('history/kr')) for (const f of fs.readdirSync('history/kr').filter(f => /^\d{4}-\d\d-\d\d\.json$/.test(f)).sort()){
  try { const x = JSON.parse(fs.readFileSync('history/kr/' + f, 'utf8')); LV[f.slice(0, 10)] = x.market_state && x.market_state.level; } catch (e) {} }
const LVK = Object.keys(LV).sort(), REGN = ['strong', 'neutral', 'caution', 'weak'];
const regOf = day => { let p = null; for (const k of LVK){ if (k < day) p = k; else break; } return p ? REGN.indexOf(LV[p]) : -1; };

/* ── 비용(§30-2 · intraday-v3-lab.js netOf cons와 같은 식) ── */
const tickKR = p => p < 2000 ? 1 : p < 5000 ? 5 : p < 20000 ? 10 : p < 50000 ? 50 : p < 200000 ? 100 : p < 500000 ? 500 : 1000;
const netOf = (p0, p1) => !(p0 > 0) || !(p1 > 0) ? NaN : ((p1 - tickKR(p1)) / (p0 + tickKR(p0)) - 1) * 100 - 0.21;
const HZ = [5, 10, 15, 20, 30, 60, 120, 0], HN = ['m5', 'm10', 'm15', 'm20', 'm30', 'm60', 'm120', 'cl'], TRK = [{ k: 'kr20', d: 20 }, { k: 'kr5', d: 5 }];

/* ── 조건 이름(§30-3) ── */
const VN = ['RV1.2', 'RV1.5', 'RV2', 'RV3', 'RV5', 'VX1.2', 'VX1.5', 'VX2', 'VX3', 'VX5', 'TV5', 'TV15', 'TV30', 'TA5', 'TA15', 'TA30', 'RE'];
const PN = ['BRK', 'VWU', 'GCB', 'VWX', 'VWS', 'SUP', 'RDV', 'MCD', 'HL', 'BBX', 'ENG', 'HAM', 'MST', 'THM', 'PB'];
const NN = ['UW', 'BB', 'DV'];
const VI = Object.fromEntries(VN.map((n, i) => [n, i])), PI = Object.fromEntries(PN.map((n, i) => [n, i]));
const VW_SET = ['RV1.5', 'VX1.5', 'TV15', 'TA15', 'RE'].map(n => 1 << VI[n]);               // 가중합 거래량 5개
const PW_SET = ['BRK', 'VWU', 'GCB', 'VWX', 'VWS', 'SUP', 'MCD', 'HL', 'BBX', 'THM'].map(n => 1 << PI[n]);   // 가중합 가격 10개
const LADDER = [[0, 1, 2, 3, 4], [5, 6, 7, 8, 9], [10, 11, 12], [13, 14, 15], [16]];          // 고원 이웃(거래량 문턱 한 칸)

/* ── 같은 시각 거래량·거래대금 기준(전날까지 · 미래 없음) ── */
const SLOT = m => (m - 540) / 5;   // 09:00 → 0 … 14:55 → 71
const DAYS = {};                   // t → [{day, off, bars, vol[72], cumTV[72]}]
for (const t of Object.keys(DATA)){
  const days = []; let cur = null;
  for (const b of DATA[t]){ const d = dayOf(b); if (!cur || cur.day !== d){ cur = { day: d, off: b[6], bars: [] }; days.push(cur); } cur.bars.push(b); }
  for (const D of days){ D.vol = new Float64Array(72).fill(NaN); D.tv = new Float64Array(72).fill(0);
    for (const b of D.bars){ const s = SLOT(minOf(b)); if (s >= 0 && s < 72 && Number.isInteger(s)){ D.vol[s] = b[5] || 0; D.tv[s] = (b[4] || 0) * (b[5] || 0); } }
    D.cum = new Float64Array(72); let a = 0; for (let s = 0; s < 72; s++){ a += D.tv[s]; D.cum[s] = a; } }
  DAYS[t] = days;
}
/* 같은 종목 · 같은 시각 슬롯 · 직전 20거래일(MINPRIOR일 이상일 때만) */
function priorRef(days, di, s, w){   // w=0: 거래량, w>0: w분 누적 거래대금
  let sum = 0, n = 0;
  for (let j = di - 1; j >= 0 && j >= di - 20; j--){ const D = days[j];
    if (w === 0){ const v = D.vol[s]; if (isFinite(v)){ sum += v; n++; } }
    else { const k = w / 5; if (s - k + 1 < 0) continue; const v = D.cum[s] - (s - k >= 0 ? D.cum[s - k] : 0); sum += v; n++; } }
  return n >= MINPRIOR && sum > 0 ? sum / n : null;
}
/* 테마 강세(THM): 업종 동료 · 지수 ETF 당일 수익률 — 그 봉 시작 시각 이하 마지막 봉 종가(미래 없음) */
const DRET = {};   // t → day → {pc, ts[], c[]}
for (const t of Object.keys(DATA)){ const by = {}; let lastC = null, cur = null;
  for (const b of DATA[t]){ const d = dayOf(b); if (!cur || cur.day !== d) cur = by[d] = { day: d, pc: lastC, ts: [], c: [] }; cur.ts.push(b[0]); cur.c.push(b[4]); lastC = b[4]; }   // day 필드 빠짐 버그(run 50732817809 · THM 0%) 수정
  DRET[t] = by; }
const retAt = (t, day, ts) => { const D = DRET[t] && DRET[t][day]; if (!D || !(D.pc > 0)) return null; let c = null;
  for (let i = 0; i < D.ts.length && D.ts[i] <= ts; i++) c = D.c[i]; return c == null ? null : (c / D.pc - 1) * 100; };
const PEERS = {}; for (const t of TK){ const c = CAT[t]; PEERS[t] = c ? TK.filter(x => x !== t && CAT[x] === c) : []; }
function thmAt(t, day, ts){
  const pr = []; for (const p of PEERS[t]){ const r = retAt(p, day, ts); if (r != null) pr.push(r); }
  if (pr.length < 2) return false; const br = retAt(benchOf(t), day, ts); if (br == null) return false;
  return pr.reduce((a, b) => a + b, 0) / pr.length - br >= 1.0;
}

/* ── 하루 계산: 화면 idMtf()로 이평·VWAP, 나머지 지표는 그 봉까지만 ── */
function dayRows(t, di, cutK){   // cutK: 그 봉까지만 잘라 다시 계산(미래 자료 점검) · null이면 하루 전체
  const days = DAYS[t], today = days[di], B = cutK == null ? today.bars : today.bars.slice(0, cutK + 1);
  const hist = days.slice(di - 4, di).flatMap(x => x.bars.map(b => b.slice(0, 6)));
  const t0 = today.bars[0][0], end = today.bars[today.bars.length - 1][0] + 300;
  const now = cutK == null ? end : B[B.length - 1][0] + 300;
  const A = ctx.mtf({ tz: 'Asia/Seoul', gmtoffset: today.off, reg: { start: t0, end }, lastTrade: now, bars: hist.concat(B.map(b => b.slice(0, 6))) }, now);
  if (!A || !A.tf || !A.tf[5]) return null;
  return { A, R: A.tf[5].filter(r => r.done) };
}
function features(t, di, cutK){
  const X = dayRows(t, di, cutK); if (!X) return null;
  const { A, R } = X, n = R.length, today = DAYS[t][di], day = today.day;
  const o = R.map(r => r.o), h = R.map(r => r.h), l = R.map(r => r.l), c = R.map(r => r.c), v = R.map(r => r.v || 0);
  const e9 = R.map(r => r.e9), e20 = R.map(r => r.e20), vw = R.map(r => r.vw);
  /* ATR14(단순 평균 · intraday-v3-lab feats와 같은 정의) */
  const tr = R.map((r, i) => i ? Math.max(r.h - r.l, Math.abs(r.h - R[i - 1].c), Math.abs(r.l - R[i - 1].c)) : r.h - r.l);
  const atr = R.map((r, i) => { if (i < 14) return null; let s = 0; for (let j = i - 13; j <= i; j++) s += tr[j]; return s / 14; });
  /* RSI14(Wilder) */
  const rsi = new Array(n).fill(null); { let ag = 0, al = 0; for (let i = 1; i < n; i++){ const d = c[i] - c[i - 1], g = Math.max(d, 0), lo = Math.max(-d, 0);
    if (i <= 14){ ag += g; al += lo; if (i === 14){ ag /= 14; al /= 14; rsi[i] = al === 0 ? 100 : 100 - 100 / (1 + ag / al); } }
    else { ag = (ag * 13 + g) / 14; al = (al * 13 + lo) / 14; rsi[i] = al === 0 ? 100 : 100 - 100 / (1 + ag / al); } } }
  /* MACD(12·26·9) 히스토그램 */
  const ema = (a, k) => { const m = 2 / (k + 1); let e = null; return a.map(x => (e = e === null ? x : x * m + e * (1 - m))); };
  const e12 = ema(c, 12), e26 = ema(c, 26), mac = c.map((x, i) => e12[i] - e26[i]), sg = ema(mac, 9), mh = mac.map((x, i) => x - sg[i]);
  /* 볼린저(20·2) 폭 */
  const bbm = new Array(n).fill(null), bbw = new Array(n).fill(null);
  for (let i = 19; i < n; i++){ let s = 0; for (let j = i - 19; j <= i; j++) s += c[j]; const m = s / 20; let q = 0; for (let j = i - 19; j <= i; j++) q += (c[j] - m) ** 2;
    bbm[i] = m; bbw[i] = m > 0 ? 4 * Math.sqrt(q / 20) / m : null; }
  const avg20 = v.map((x, i) => { if (i < 20) return null; let s = 0; for (let j = i - 20; j < i; j++) s += v[j]; return s / 20; });
  const mx = (a, i0, i1) => { let m = -Infinity; for (let i = Math.max(0, i0); i <= i1; i++) m = Math.max(m, a[i]); return m; };
  const mn = (a, i0, i1) => { let m = Infinity; for (let i = Math.max(0, i0); i <= i1; i++) m = Math.min(m, a[i]); return m; };
  const argmn = (a, i0, i1) => { let m = Infinity, k = -1; for (let i = Math.max(0, i0); i <= i1; i++) if (a[i] < m){ m = a[i]; k = i; } return k; };
  const tdI = []; R.forEach((r, i) => { if (r.day === day) tdI.push(i); });
  if (!tdI.length) return null;
  const first = tdI[0], prev4Hi = first > 0 ? mx(h, 0, first - 1) : null;
  const out = [];
  let dHi = -Infinity, dHiI = -1, dLo = Infinity;
  for (const i of tdI){
    const pHi = dHi, pHiI = dHiI;   // 이 봉 전까지의 당일 고가(SUP)
    if (h[i] > dHi){ dHi = h[i]; dHiI = i; }
    if (l[i] < dLo) dLo = l[i];   // §32 피보나치용 오늘 저가(그 봉 포함)
    const r = R[i], m = r.m, s = SLOT(m);
    if (m < 545 || i < 30 || atr[i] == null || !(atr[i] > 0)) { out.push({ i, ts: r.ts, m, skip: true }); continue; }
    let MV = 0, MP = 0, MN = 0;
    /* V — 거래량(①) */
    const di_ = di, days = DAYS[t];
    const rvRef = Number.isInteger(s) ? priorRef(days, di_, s, 0) : null, rv = rvRef ? v[i] / rvRef : null;
    [1.2, 1.5, 2, 3, 5].forEach((k, j) => { if (rv != null && rv >= k) MV |= 1 << j; });
    const vx = avg20[i] > 0 ? v[i] / avg20[i] : null;
    [1.2, 1.5, 2, 3, 5].forEach((k, j) => { if (vx != null && vx >= k) MV |= 1 << (5 + j); });
    const tdPos = i - first;   // 오늘 몇 번째 봉(0부터)
    [5, 15, 30].forEach((w, j) => { const k = w / 5; if (tdPos + 1 < k || !Number.isInteger(s)) return;
      let cur = 0; for (let q = i - k + 1; q <= i; q++) cur += c[q] * v[q];
      const ref = priorRef(days, di_, s, w), rtv = ref ? cur / ref : null;
      if (rtv != null && rtv >= 2) MV |= 1 << (10 + j);
      if (tdPos + 1 >= 2 * k && rtv != null && rtv >= 1){ let pv = 0; for (let q = i - 2 * k + 1; q <= i - k; q++) pv += c[q] * v[q]; if (pv > 0 && cur / pv >= 1.5) MV |= 1 << (13 + j); } });
    if (avg20[i] > 0 && (v[i - 1] + v[i - 2] + v[i - 3]) / 3 <= avg20[i] * 0.7 && v[i] >= avg20[i] * 1.5) MV |= 1 << 16;
    /* P — 가격·기술(②③) */
    const sameDay = j => j >= first;
    if (c[i] > mx(h, i - 12, i - 1)) MP |= 1 << PI.BRK;
    if (vw[i] != null && c[i] > vw[i] && c[i] > c[i - 1] && e9[i] > e9[i - 1]) MP |= 1 << PI.VWU;
    if (e9[i] > e20[i] && e9[i - 1] <= e20[i - 1] && vw[i] != null && e9[i] < vw[i] && e20[i] < vw[i]) MP |= 1 << PI.GCB;
    if (sameDay(i - 1) && vw[i - 1] != null && vw[i] != null && c[i - 1] <= vw[i - 1] && c[i] > vw[i]) MP |= 1 << PI.VWX;
    if (sameDay(i - 6) && vw[i] != null){ let touch = false, hold = true; for (let j = i - 6; j <= i - 1; j++){ if (vw[j] == null){ hold = false; break; } if (l[j] <= vw[j] * 1.002) touch = true; if (c[j] < vw[j] * 0.998) hold = false; }
      if (touch && hold && c[i] > mx(h, i - 3, i - 1)) MP |= 1 << PI.VWS; }
    if (prev4Hi != null && pHiI >= 0 && pHi > prev4Hi && pHiI >= i - 12 && vw[i] != null && c[i] > vw[i] && c[i] > h[i - 1]){
      const pb = (pHi - mn(l, pHiI, i)) / atr[i], a6 = (v[i - 1] + v[i - 2] + v[i - 3] + v[i - 4] + v[i - 5] + v[i - 6]) / 6;
      if (pb >= 0.3 && pb <= 1.5 && a6 > 0 && v[i] >= a6 * 1.5) MP |= 1 << PI.SUP; }
    if (i >= 24 && rsi[i] != null && rsi[i - 1] != null){ const ka = argmn(l, i - 5, i), kb = argmn(l, i - 23, i - 6);
      if (ka >= 0 && kb >= 0 && l[ka] < l[kb] && rsi[ka] != null && rsi[kb] != null && rsi[ka] > rsi[kb] + 3 && rsi[i] > rsi[i - 1]) MP |= 1 << PI.RDV; }
    if (mh[i] > mh[i - 1] && mh[i - 1] > mh[i - 2] && mh[i - 2] > mh[i - 3]) MP |= 1 << PI.MCD;
    if (mn(l, i - 5, i) > mn(l, i - 17, i - 6)) MP |= 1 << PI.HL;
    if (i >= 66 && bbw[i] != null){ const win = bbw.slice(i - 60, i).filter(x => x != null).sort((a, b) => a - b);
      if (win.length >= 40){ const q20 = win[Math.floor(win.length * 0.2)], m6 = Math.min(...bbw.slice(i - 6, i).filter(x => x != null));
        if (isFinite(m6) && m6 <= q20 && bbw[i] >= m6 * 1.3 && c[i] > bbm[i]) MP |= 1 << PI.BBX; } }
    const cf = ctx.CF(A, r); const names = cf ? cf.names : [];
    if (names.includes('상승장악형')) MP |= 1 << PI.ENG; if (names.includes('망치형')) MP |= 1 << PI.HAM; if (names.includes('샛별형')) MP |= 1 << PI.MST;
    if (thmAt(t, day, r.ts)) MP |= 1 << PI.THM;
    { const off = (dHi - c[i]) / atr[i]; if (off >= 0.5 && off <= 2.5 && c[i] > e20[i] && e9[i] > e20[i] && c[i] > o[i]) MP |= 1 << PI.PB; }
    /* N — 감점 후보(②) */
    if (avg20[i] > 0){ for (let j = i - 2; j <= i; j++){ const rg = h[j] - l[j];
        if (v[j] >= 2 * avg20[i] && rg > 0 && (h[j] - Math.max(o[j], c[j])) >= 0.5 * rg) MN |= 1;
        if (v[j] >= 2 * avg20[i] && c[j] < o[j] && (o[j] - c[j]) >= atr[i]) MN |= 2; }
      if (c[i] > c[i - 3] && (v[i] + v[i - 1] + v[i - 2]) / 3 <= avg20[i] * 0.7) MN |= 4; }
    /* §32-3 눌림목 가격 후보(5분 값 · 15분 값 11·12·14는 잘라 부른 idMtf에서 채움) */
    const L5 = new Float64Array(19).fill(NaN);
    if (vw[i] != null) [0.1, 0.2, 0.3, 0.5, 0.7, 1.0].forEach((x, j) => { L5[j] = vw[i] * (1 - x / 100); });
    [0.25, 0.5, 1].forEach((k, j) => { L5[6 + j] = c[i] - k * atr[i]; });
    L5[9] = e9[i]; L5[10] = e20[i]; L5[13] = mn(l, i - 6, i - 1);
    { const ph = mx(h, i - 12, i - 1); if (c[i] > ph) L5[15] = ph; }
    if (dHi > dLo) [0.236, 0.382, 0.5].forEach((f, j) => { L5[16 + j] = dHi - f * (dHi - dLo); });
    const gc5 = e9[i] > e20[i] && e9[i - 1] <= e20[i - 1] ? 1 : 0;
    out.push({ i, ts: r.ts, m, MV, MP, MN, lo6: mn(l, i - 6, i - 1), sigL: l[i], atr: atr[i], L5, gc5 });
  }
  return { out, R, tdI, o, h, l, c, v, e9, e20, vw, atr, avg20 };
}

/* ── 전체 계산 ── */
const DAYIDX = new Map(); let nDay = 0;
const bars = [];   // 사건 후보 봉(09:05~ · 예열 완료)
const CTX = [];    // 종목·날 — 손절 재생용 오늘 봉 값
let skipDays = 0, skipBars = 0, crefBad = 0;
/* §32-1 — 그 봉까지 잘라 화면 idMtf()를 다시 부른 값(그 시각 화면이 본 15·30분 상태) */
const STN = ['hold', 'down', 'flat', 'go', 'wait', 'pull', 'up'], STC = Object.fromEntries(STN.map((s, j) => [s, j]));
function mtfBits(t, di, kRaw){
  const X = dayRows(t, di, kRaw); if (!X) return null; const A = X.A, P = A.P || {}, T = A.T;
  let mm = 0;
  if (A.E && A.E.ok) mm |= 1 << 4;
  if (P.held) mm |= 1 << 5; if (P.breakout) mm |= 1 << 6;
  if (P.atr > 0 && P.hh6 != null){ const dp = (P.hh6 - A.cref) / P.atr; if (dp >= 0.5 && dp <= 1.5) mm |= 1 << 7; else if (dp > 1.5 && dp <= 2.5) mm |= 1 << 8; }
  if (P.S != null && P.atr > 0 && A.cref >= P.S && A.cref - P.S <= 0.5 * P.atr) mm |= 1 << 9;
  if (T && T.dir === 'up') mm |= 1 << 10; if (T && T.dir !== 'down') mm |= 1 << 11; if ((T && T.dir === 'down') || P.broken) mm |= 1 << 12;
  const D15 = A.tf[15].filter(r => r.done), x15 = D15[D15.length - 1];
  return { mm, st: STC[A.state], cref: A.cref, e9_15: x15 && x15.e9 != null ? x15.e9 : NaN, e20_15: x15 && x15.e20 != null ? x15.e20 : NaN,
    lo15: D15.length >= 4 ? Math.min(...D15.slice(-4).map(r => r.l)) : NaN };
}
for (let ti = 0; ti < TK.length; ti++){ const t = TK[ti], days = DAYS[t];
  for (let di = 4; di < days.length; di++){ const day = days[di].day;
    const per = day <= CUT ? 0 : day <= NEWEND ? 1 : 2;
    const F = features(t, di, null); if (!F){ skipDays++; continue; }
    if (!DAYIDX.has(day)) DAYIDX.set(day, nDay++);
    const ci = CTX.length, td = F.tdI;
    const pick = a => Float64Array.from(td.map(i => a[i] == null ? NaN : a[i]));
    CTX.push({ t, ti, day, per, ts: Float64Array.from(td.map(i => F.R[i].ts)), o: pick(F.o), h: pick(F.h), l: pick(F.l), c: pick(F.c), v: pick(F.v), e9: pick(F.e9), e20: pick(F.e20), vw: pick(F.vw), atr: pick(F.atr), avg20: pick(F.avg20) });
    const reg = regOf(day), rawIx = new Map(days[di].bars.map((z, j) => [z[0], j]));
    for (const x of F.out){ if (x.skip) continue; const k = td.indexOf(x.i);
      const kRaw = rawIx.get(x.ts), Mb = kRaw == null ? null : mtfBits(t, di, kRaw);
      if (!Mb){ skipBars++; continue; }
      if (!(Math.abs(Mb.cref - F.c[x.i]) < 1e-9)) crefBad++;
      const LV = x.L5; LV[11] = Mb.e9_15; LV[12] = Mb.e20_15; LV[14] = Mb.lo15;
      const MM = Mb.mm | x.gc5 | (((x.MP >> PI.GCB) & 1) << 1) | (((x.MV >> VI['VX1.5']) & 1) << 2) | ((x.MP & ((1 << PI.ENG) | (1 << PI.HAM) | (1 << PI.MST))) ? 8 : 0);
      bars.push({ ti, ci, k, per, ts: x.ts, m: x.m, seg: x.m < 630 ? 0 : x.m < 780 ? 1 : 2, reg, MV: x.MV, MP: x.MP, MN: x.MN, MM, st: Mb.st, LV, lo6: x.lo6, sigL: x.sigL, atr: x.atr, di, day }); } }
  if (ti % 10 === 9) lap(`특징 ${ti + 1}/${TK.length}종목`);
}
const N = bars.length; lap(`봉 ${N} · 종목 ${TK.length} · 날 ${nDay} · 건너뛴 날 ${skipDays} · 건너뛴 봉 ${skipBars} · cref 불일치 ${crefBad}`);
if (crefBad) { console.error('잘라 부른 idMtf의 마지막 종가가 하루 계산과 다르다'); process.exit(2); }

/* ── 미래 자료 점검(§30-7): 무작위 봉을 그 봉에서 잘라 다시 계산 → 조건 비트가 같아야 한다 ── */
let seed = 20261221; const rng = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
const selfRes = { n: 0, same: 0, diff: [] };
for (let q = 0; q < Math.min(SELFTEST, N); q++){ const b = bars[Math.floor(rng() * N)], C = CTX[b.ci], t = C.t, di = b.di;
  const kRaw = DAYS[t][di].bars.findIndex(x => x[0] === b.ts); if (kRaw < 0) continue;
  const F = features(t, di, kRaw); const x = F && F.out.find(z => z.ts === b.ts); selfRes.n++;
  const lvSame = x && !x.skip && [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 13, 15, 16, 17, 18].every(j => (isNaN(x.L5[j]) && isNaN(b.LV[j])) || Math.abs(x.L5[j] - b.LV[j]) <= 1e-9 * Math.max(1, Math.abs(b.LV[j])));
  if (x && !x.skip && x.MV === b.MV && x.MP === b.MP && x.MN === b.MN && lvSame) selfRes.same++;
  else if (selfRes.diff.length < 10) selfRes.diff.push({ t, day: b.day, ts: b.ts, full: [b.MV, b.MP, b.MN], cut: x ? [x.MV, x.MP, x.MN] : null }); }
lap(`미래 자료 점검 ${selfRes.same}/${selfRes.n} 같음`);
if (selfRes.n && selfRes.same !== selfRes.n){ console.error('미래 자료 점검 실패 — 잘라 다시 계산한 값이 다르다', JSON.stringify(selfRes.diff.slice(0, 3))); process.exit(2); }

/* ══════════ §32 — 여기부터 v5 ══════════ */
/* ── 시장가 진입 결과(보유 5·15·30·60·120분·종가 · §32-2) ── */
const HZ6 = [5, 15, 30, 60, 120, 0], HN6 = ['m5', 'm15', 'm30', 'm60', 'm120', 'cl'], NH = 6;
const OG = new Float32Array(N * 12).fill(NaN), ON = new Float32Array(N * 12).fill(NaN);
function entryIdx(C, k, d){ const want = C.ts[k] + 300 + d * 60; for (let j = k + 1; j < C.ts.length; j++) if (C.ts[j] >= want) return j; return -1; }
for (let i = 0; i < N; i++){ const b = bars[i], C = CTX[b.ci], L = C.ts.length - 1;
  TRK.forEach((T, tr) => { const k0 = entryIdx(C, b.k, T.d); if (k0 < 0) return; const p0 = C.o[k0]; if (!(p0 > 0)) return;
    HZ6.forEach((hm, hi) => { const x = hm ? k0 + hm / 5 - 1 : L; if (x > L) return; const p1 = C.c[x];
      OG[i * 12 + tr * 6 + hi] = (p1 / p0 - 1) * 100; ON[i * 12 + tr * 6 + hi] = netOf(p0, p1); }); }); }
const TD = new Int32Array(N), TS = new Float64Array(N);
{ let id = -1, key = null; for (let i = 0; i < N; i++){ const k = bars[i].ci; if (k !== key){ key = k; id++; } TD[i] = id; TS[i] = bars[i].ts; } }
const MVa = Int32Array.from(bars.map(b => b.MV)), MPa = Int32Array.from(bars.map(b => b.MP)), MMa = Int32Array.from(bars.map(b => b.MM)), STA = Int8Array.from(bars.map(b => b.st));
/* 사건 묶기: chain = §30과 같은 연결(앞 충족 봉과 30분 이내 = 같은 사건) · spaced = 상태 집합용 간격 규칙(직전 계획에서 30분 지나야 새 계획) */
function chain(pred, cb){ let lt = -1, ls = -1e18; for (let i = 0; i < N; i++){ if (!pred(i)) continue; if (TD[i] === lt && TS[i] - ls <= 1800){ ls = TS[i]; continue; } lt = TD[i]; ls = TS[i]; cb(i); } }
function spaced(pred, cb){ let lt = -1, ls = -1e18; for (let i = 0; i < N; i++){ if (!pred(i)) continue; if (TD[i] === lt && TS[i] - ls < 1800) continue; lt = TD[i]; ls = TS[i]; cb(i); } }

/* ── 조합(§32-2) ── */
const MTN = ['GC5', 'GCB', 'V5', 'CD5', 'RB5', 'S15', 'R15', 'PS15', 'PD15', 'NR15', 'U30', 'N30'], MTI = Object.fromEntries(MTN.map((n, j) => [n, j])), X30 = 1 << 12;
const MSWAP = { GC5: 'GCB', GCB: 'GC5', PS15: 'PD15', PD15: 'PS15', U30: 'N30', N30: 'U30' };
const mkey = toks => toks.slice().sort((a, b) => MTI[a] - MTI[b]).join('∧');
const COMBO = [], addC = o => COMBO.push({ vm: 0, pm: 0, mm: 0, ...o });
for (let a = 0; a < 12; a++) addC({ key: MTN[a], fam: 'mtf', mt: [MTN[a]], mm: 1 << a, np: 1 });
for (let a = 0; a < 12; a++) for (let b = a + 1; b < 12; b++) addC({ key: mkey([MTN[a], MTN[b]]), fam: 'mtf', mt: [MTN[a], MTN[b]], mm: (1 << a) | (1 << b), np: 2 });
for (let a = 0; a < 12; a++) for (let b = a + 1; b < 12; b++) for (let c = b + 1; c < 12; c++) addC({ key: mkey([MTN[a], MTN[b], MTN[c]]), fam: 'mtf', mt: [MTN[a], MTN[b], MTN[c]], mm: (1 << a) | (1 << b) | (1 << c), np: 3 });
for (let v = 0; v < VN.length; v++){
  for (let a = 0; a < 12; a++) addC({ key: VN[v] + '∧' + MTN[a], fam: 'vmtf', v, mt: [MTN[a]], vm: 1 << v, mm: 1 << a, np: 2 });
  for (let a = 0; a < 12; a++) for (let b = a + 1; b < 12; b++) addC({ key: VN[v] + '∧' + mkey([MTN[a], MTN[b]]), fam: 'vmtf', v, mt: [MTN[a], MTN[b]], vm: 1 << v, mm: (1 << a) | (1 << b), np: 3 }); }
for (let p = 0; p < PN.length; p++) for (let a = 0; a < 12; a++) addC({ key: PN[p] + '∧' + MTN[a], fam: 'pmtf', mt: [MTN[a]], pm: 1 << p, mm: 1 << a, np: 2 });
/* §31 통과 11칸 — backtest/intraday-ks4.json에서 그대로 읽는다(결과 파일 · 조합 키만) */
const K31 = ((J('backtest/intraday-ks4.json') || {}).pass || []).map(p => { let vm = 0, pm = 0; for (const tk of p.key.split('∧')){ if (VI[tk] != null) vm |= 1 << VI[tk]; else if (PI[tk] != null) pm |= 1 << PI[tk]; else throw new Error('§31 키 해석 실패 ' + p.key); }
  return { key: p.key, tr: p.tr, h: p.h, vm, pm, np: p.key.split('∧').length }; });
for (const k of K31){ addC({ key: '§31:' + k.key, fam: 'k31', vm: k.vm, pm: k.pm, np: k.np, k31: k.key });
  for (let a = 0; a < 12; a++) addC({ key: '§31:' + k.key + '∧' + MTN[a], fam: 'k31mtf', mt: [MTN[a]], vm: k.vm, pm: k.pm, mm: 1 << a, np: k.np + 1, k31: k.key }); }
const MW_SET = ['GC5', 'CD5', 'RB5', 'S15', 'R15', 'NR15', 'U30'].map(n => 1 << MTI[n]);
const VSC = Float32Array.from(bars.map(b => VW_SET.filter(m => b.MV & m).length / 5)), MSC = Float32Array.from(bars.map(b => MW_SET.filter(m => b.MM & m).length / 7));
const WS = [0.2, 0.3, 0.4, 0.5, 0.6], THS = [0.4, 0.5, 0.6, 0.7];
for (const w of WS) for (const th of THS) addC({ key: `W${w}≥${th}`, fam: 'wgt', wgt: { w, th }, np: 0 });
for (const s of ['go', 'wait', 'pull', 'up']) addC({ key: 'ST:' + s, fam: 'state', st: STC[s], np: 0 });
const KEYI = new Map(COMBO.map((c, i) => [c.key, i]));
function predOf(c){
  if (c.wgt) return i => c.wgt.w * VSC[i] + (1 - c.wgt.w) * MSC[i] >= c.wgt.th - 1e-9;
  if (c.fam === 'state') return i => STA[i] === c.st;
  const vm = c.vm, pm = c.pm, mm = c.mm; return i => (MVa[i] & vm) === vm && (MPa[i] & pm) === pm && (MMa[i] & mm) === mm; }
lap(`조합 ${COMBO.length}개`);
/* 1단계 집계 ST[c][per][tr][h] × {n, hit, net, nhit} */
const ST = new Float64Array(COMBO.length * 2 * 2 * NH * 4);
const sIx = (c, per, tr, h) => (((c * 2 + per) * 2 + tr) * NH + h) * 4;
COMBO.forEach((c, ci) => chain(predOf(c), i => { const per = bars[i].per; if (per > 1) return;
  for (let tr = 0; tr < 2; tr++) for (let h = 0; h < NH; h++){ const g = OG[i * 12 + tr * 6 + h]; if (g !== g) continue; const nt = ON[i * 12 + tr * 6 + h];
    const o = sIx(ci, per, tr, h); ST[o]++; if (g > 0) ST[o + 1]++; ST[o + 2] += nt; if (nt > 0) ST[o + 3]++; } }));
lap(`1단계 시장가 집계 ${COMBO.length}조합 × 12칸`);
const cell = (ci, per, tr, h) => { const o = sIx(ci, per, tr, h), n = ST[o]; return { n, win: n ? ST[o + 1] / n * 100 : null, net: n ? ST[o + 2] / n : null, nwin: n ? ST[o + 3] / n * 100 : null }; };

/* ── 통계 도구(§30과 같음) ── */
const r2 = x => x == null || !isFinite(x) ? null : Math.round(x * 100) / 100;
function sumStats(ev){
  const n = ev.length; if (!n) return { n: 0 };
  let hit = 0, nh = 0, sn = 0, sg = 0, sw = 0, nw = 0, sl = 0, nl = 0;
  for (const e of ev){ if (e.g > 0) hit++; if (e.nt > 0){ nh++; sw += e.nt; nw++; } else { sl += -e.nt; nl++; } sn += e.nt; sg += e.g; }
  const srt = ev.slice().sort((a, b) => a.ts - b.ts); let cum = 0, pk = 0, mdd = 0; for (const e of srt){ cum += e.nt; pk = Math.max(pk, cum); mdd = Math.max(mdd, pk - cum); }
  const aw = nw ? sw / nw : 0, al = nl ? sl / nl : 0;
  return n < 15 ? { n, small: true, net: r2(sn / n) } : { n, win: r2(hit / n * 100), nwin: r2(nh / n * 100), gross: r2(sg / n), net: r2(sn / n), avgW: r2(aw), avgL: r2(al), pf: al > 0 ? r2(aw / al) : null, mdd: r2(mdd), sum: r2(sn) };
}
function bootP(ev, key){
  const g = new Map(); for (const e of ev){ const x = g.get(e.d) || [0, 0]; x[0] += e.nt; x[1]++; g.set(e.d, x); }
  const G = [...g.values()], n = G.length; if (n < 5) return { p: 1, lo: null, days: n };
  let s = parseInt(crypto.createHash('sha1').update(key).digest('hex').slice(0, 8), 16) % 2147483647 || 7; const rr = () => (s = (s * 1103515245 + 12345) % 2147483648) / 2147483648;
  const ms = new Float64Array(BOOTN); for (let b = 0; b < BOOTN; b++){ let sm = 0, c = 0; for (let i = 0; i < n; i++){ const x = G[Math.floor(rr() * n)]; sm += x[0]; c += x[1]; } ms[b] = c ? sm / c : 0; }
  ms.sort(); let le = 0; for (const x of ms) if (x <= 0) le++; return { p: le / BOOTN, lo: r2(ms[Math.floor(BOOTN * 0.025)]), days: n };
}
const half = t => parseInt(crypto.createHash('sha1').update(t).digest('hex')[0], 16) % 2;
const splitBy = (ev, f, keys) => Object.fromEntries(keys.map((k, j) => [k, { dev: sumStats(ev.filter(e => e.per === 0 && f(e) === j)), ind: sumStats(ev.filter(e => e.per === 1 && f(e) === j)) }]));
const SEGK = ['초반 09:00~10:30', '중반 10:30~13:00', '후반 13:00~15:00'], REGK = ['상승장', '중립장', '주의장', '약세장'];
function judge(ev, key, nbList){   // c1~c7 공통(§30-7)
  const dev = ev.filter(e => e.per === 0), ind = ev.filter(e => e.per === 1);
  const dDays = new Set(dev.map(e => e.d)).size, iDays = new Set(ind.map(e => e.d)).size;
  const S = { dev: sumStats(dev), ind: sumStats(ind), all: sumStats(ev) }, bp = bootP(ind, key);
  const c1 = dDays >= 5 && S.dev.n >= 30 && S.dev.win >= 55 && S.dev.net > 0;
  const c2 = S.ind.n >= 30 && iDays >= 5 && S.ind.win >= 55 && S.ind.net > 0;
  const c3 = S.all.n >= 50;
  const ex1 = sumStats(ev.filter(e => e.t !== AHN));
  const contrib = new Map(); for (const e of ind) contrib.set(e.t, (contrib.get(e.t) || 0) + e.nt);
  const top = [...contrib.entries()].sort((a, b) => b[1] - a[1])[0], ex2 = top ? sumStats(ev.filter(e => e.t !== top[0])) : null;
  const c4 = ex1.n >= 15 && ex1.win >= 55 && ex1.net > 0 && !!ex2 && ex2.n >= 15 && ex2.win >= 55 && ex2.net > 0;
  const cnt = new Map(); for (const e of ind) cnt.set(e.t, (cnt.get(e.t) || 0) + 1);
  const mx = [...cnt.entries()].sort((a, b) => b[1] - a[1])[0], share = mx && ind.length ? mx[1] / ind.length : 1, c5 = share <= 0.25;
  const c6 = nbList.some(x => x.n >= 15 && x.win >= 52 && x.net > 0);
  const hA = sumStats(ev.filter(e => half(e.t) === 0)), hB = sumStats(ev.filter(e => half(e.t) === 1)), c7 = hA.n > 0 && hB.n > 0 && hA.net > 0 && hB.net > 0;
  return { dDays, iDays, S, p: bp.p, lo: bp.lo, ok: { c1, c2, c3, c4, c5, c6, c7 }, ex: { ahn: ex1, top: top ? { t: top[0], ...ex2 } : null }, share: r2(share * 100), topT: mx ? mx[0] : null, nb: nbList, halves: { A: hA, B: hB } };
}

/* ── 시장가 2단계 ── */
function evList(c){ const L = []; chain(predOf(c), i => L.push(i)); return L; }
const evOf = (L, tr, h) => { const out = []; for (const i of L){ const b = bars[i]; if (b.per > 1) continue; const g = OG[i * 12 + tr * 6 + h]; if (g !== g) continue;
  out.push({ i, g, nt: ON[i * 12 + tr * 6 + h], ts: b.ts, d: b.day, t: TK[b.ti], per: b.per, seg: b.seg, reg: b.reg, mn: b.MN, mm: b.MM }); } return out; };
function nbMarket(ci, tr, h){ const c = COMBO[ci], out = [], push = (k, hh) => { if (k == null) return; const x = cell(k, 1, tr, hh); out.push({ key: COMBO[k].key, h: HN6[hh], n: x.n, win: r2(x.win), net: r2(x.net) }); };
  if (h > 0) push(ci, h - 1); if (h < NH - 1) push(ci, h + 1);
  const pre = c.fam === 'vmtf' ? VN[c.v] + '∧' : c.fam === 'pmtf' ? c.key.split('∧')[0] + '∧' : c.fam === 'k31mtf' ? '§31:' + c.k31 + '∧' : '';
  if (c.mt) c.mt.forEach((tk, j) => { if (!MSWAP[tk]) return; const m2 = c.mt.slice(); m2[j] = MSWAP[tk]; if (new Set(m2).size < m2.length) return; push(KEYI.get(pre + (c.fam === 'k31mtf' ? m2[0] : mkey(m2))), h); });
  if (c.fam === 'vmtf'){ const lad = LADDER.find(x => x.includes(c.v)), j = lad.indexOf(c.v); for (const v2 of [lad[j - 1], lad[j + 1]]) if (v2 != null) push(KEYI.get(VN[v2] + '∧' + mkey(c.mt)), h); }
  if (c.wgt){ const a = WS.indexOf(c.wgt.w), b = THS.indexOf(c.wgt.th); for (const [aa, bb] of [[a - 1, b], [a + 1, b], [a, b - 1], [a, b + 1]]) if (WS[aa] != null && THS[bb] != null) push(KEYI.get(`W${WS[aa]}≥${THS[bb]}`), h); }
  return out; }
const RES = [];
{ const DP = new Map();
  for (let ci = 0; ci < COMBO.length; ci++) for (let tr = 0; tr < 2; tr++) for (let h = 0; h < NH; h++){ const d = cell(ci, 0, tr, h); if (d.n >= 30 && d.win >= 55 && d.net > 0){ if (!DP.has(ci)) DP.set(ci, []); DP.get(ci).push([tr, h]); } }
  for (const [ci, cells] of DP){ const L = evList(COMBO[ci]);
    for (const [tr, h] of cells){ const ev = evOf(L, tr, h), J0 = judge(ev, COMBO[ci].key + tr + h, nbMarket(ci, tr, h));
      RES.push({ kind: '시장가', ci, key: COMBO[ci].key, fam: COMBO[ci].fam, np: COMBO[ci].np, tr: TRK[tr].k, trI: tr, h: HN6[h], hI: h, ...J0 }); } } }
lap(`시장가 2단계 ${RES.length}칸`);

/* ── 지정가(사전 눌림목 가격) §32-3 ── */
const LVN = ['VWAP−0.1%', 'VWAP−0.2%', 'VWAP−0.3%', 'VWAP−0.5%', 'VWAP−0.7%', 'VWAP−1.0%', '종가−ATR0.25', '종가−ATR0.5', '종가−ATR1', '5분 EMA9', '5분 EMA20', '15분 EMA9', '15분 EMA20',
  '직전 저점(5분 6봉)', '직전 저점(15분 4봉)', '돌파 고점 되돌림', '피보 23.6%', '피보 38.2%', '피보 50%'];
const PAIRS = []; for (let a = 0; a < 19; a++) for (let b = a + 1; b < 19; b++) PAIRS.push([a, b]);
const NLV = 19 + PAIRS.length, LVKEY = LVN.concat(PAIRS.map(([a, b]) => LVN[a] + '∧' + LVN[b]));
const LFAM = [[0, 1, 2, 3, 4, 5], [6, 7, 8], [9, 10], [11, 12], [13, 14], [16, 17, 18]];
const floorTick = p => { const k = tickKR(p); return Math.floor(p / k + 1e-9) * k; };
function levelVal(i, j){ const LV = bars[i].LV; if (j < 19) return LV[j]; const [a, b] = PAIRS[j - 19], x = LV[a], y = LV[b];
  if (!(x > 0) || !(y > 0)) return NaN; return Math.abs(x - y) <= 0.25 * bars[i].atr ? Math.max(x, y) : NaN; }
const WB = [6, 12], WN = ['30분', '60분'], SNM = ['I0 보유 끝', 'I1 무효화 손절'];
function plan(i, tr, j){
  const b = bars[i], C = CTX[b.ci], Lx = C.ts.length - 1, k0 = entryIdx(C, b.k, TRK[tr].d); if (k0 < 0) return null;
  const p0 = C.o[k0]; if (!(p0 > 0)) return null;
  let L = levelVal(i, j); if (!(L > 0)) return null; L = floorTick(L);
  if (!(L <= p0 - 3 * tickKR(p0)) || L < p0 - 3 * b.atr) return null;
  const inv = L - 0.5 * b.atr, tk = tickKR(L);
  let reach = -1, fill = -1, cancel = -1;
  for (let q = k0; q <= Math.min(Lx, k0 + 11); q++){ if (C.o[q] < inv){ cancel = q - k0; break; } if (reach < 0 && C.l[q] <= L) reach = q - k0; if (C.l[q] <= L - tk){ fill = q - k0; break; } }
  return { k0, p0, L, inv, reach, fill, cancel, C, Lx };
}
function exitOf(P, h, s){
  const f = P.k0 + P.fill, C = P.C, hm = HZ6[h], x = hm ? f + hm / 5 - 1 : P.Lx; if (x > P.Lx) return null;
  let p1 = C.c[x];
  if (s === 1){ const sp = P.inv - tickKR(P.inv); for (let q = f; q <= x; q++) if (C.l[q] <= sp){ p1 = q === f ? sp : Math.min(C.o[q], sp); break; } }
  return { g: (p1 / P.L - 1) * 100, nt: netOf(P.L, p1) };
}
const BASEN = ['B0 전체(3봉마다)', 'B1 30분 추세 위', 'B2 화면 상승·눌림·대기', 'B3 §31 후보 11개'];
const BEV = [[], [], [], []];
for (let i = 0; i < N; i++) if (bars[i].k % 3 === 0) BEV[0].push(i);
spaced(i => (MMa[i] >> 10) & 1, i => BEV[1].push(i));
spaced(i => STA[i] === STC.up || STA[i] === STC.pull || STA[i] === STC.wait, i => BEV[2].push(i));
chain(i => K31.some(k => (MVa[i] & k.vm) === k.vm && (MPa[i] & k.pm) === k.pm), i => BEV[3].push(i));
lap(`지정가 기본 집합 ${BEV.map(x => x.length).join(' · ')}`);
const NB = 4, lsIx = (bs, j, tr, w, s, h, per) => ((((((bs * NLV + j) * 2 + tr) * 2 + w) * 2 + s) * NH + h) * 2 + per) * 4;
const lpIx = (bs, j, tr, w, per) => ((((bs * NLV + j) * 2 + tr) * 2 + w) * 2 + per) * 4;
const lmIx = (bs, j, tr, h, per) => ((((bs * NLV + j) * 2 + tr) * NH + h) * 2 + per) * 3;
const lxIx = (bs, j, tr, w, h, per) => (((((bs * NLV + j) * 2 + tr) * 2 + w) * NH + h) * 2 + per) * 2;
const LS = new Float64Array(NB * NLV * 2 * 2 * 2 * NH * 2 * 4), LP = new Float64Array(NB * NLV * 2 * 2 * 2 * 4), LM = new Float64Array(NB * NLV * 2 * NH * 2 * 3), LX = new Float64Array(NB * NLV * 2 * 2 * NH * 2 * 2);
for (let bs = 0; bs < NB; bs++){ for (const i of BEV[bs]){ const per = bars[i].per; if (per > 1) continue;
    for (let tr = 0; tr < 2; tr++) for (let j = 0; j < NLV; j++){ const P = plan(i, tr, j); if (!P) continue;
      for (let h = 0; h < NH; h++){ const g = OG[i * 12 + tr * 6 + h]; if (g !== g) continue; const o = lmIx(bs, j, tr, h, per); LM[o]++; if (g > 0) LM[o + 1]++; LM[o + 2] += ON[i * 12 + tr * 6 + h]; }
      for (let w = 0; w < 2; w++){ const Wb = WB[w], o = lpIx(bs, j, tr, w, per); LP[o]++;
        if (P.reach >= 0 && P.reach < Wb) LP[o + 1]++;
        if (P.fill >= 0 && P.fill < Wb){ LP[o + 2]++;
          for (let s = 0; s < 2; s++) for (let h = 0; h < NH; h++){ const E = exitOf(P, h, s); if (!E) continue; const q = lsIx(bs, j, tr, w, s, h, per); LS[q]++; if (E.g > 0) LS[q + 1]++; LS[q + 2] += E.nt; if (E.nt > 0) LS[q + 3]++; } }
        else { if (P.cancel >= 0 && P.cancel < Wb) LP[o + 3]++;
          for (let h = 0; h < NH; h++){ const g = OG[i * 12 + tr * 6 + h]; if (g !== g) continue; const q = lxIx(bs, j, tr, w, h, per); LX[q]++; LX[q + 1] += ON[i * 12 + tr * 6 + h]; } } } } }
  lap(`지정가 ${BASEN[bs]} ${BEV[bs].length}사건`); }
const lcell = (bs, j, tr, w, s, h, per) => { const o = lsIx(bs, j, tr, w, s, h, per), n = LS[o]; return { n, win: n ? LS[o + 1] / n * 100 : null, net: n ? LS[o + 2] / n : null, nwin: n ? LS[o + 3] / n * 100 : null }; };
const lplan = (bs, j, tr, w, per) => { const o = lpIx(bs, j, tr, w, per), n = LP[o]; return { plans: n, reach: n ? r2(LP[o + 1] / n * 100) : null, fill: n ? r2(LP[o + 2] / n * 100) : null, cancel: n ? r2(LP[o + 3] / n * 100) : null }; };
const lmkt = (bs, j, tr, h, per) => { const o = lmIx(bs, j, tr, h, per), n = LM[o]; return { n, win: n ? r2(LM[o + 1] / n * 100) : null, net: n ? r2(LM[o + 2] / n) : null }; };
const lmiss = (bs, j, tr, w, h, per) => { const o = lxIx(bs, j, tr, w, h, per), n = LX[o]; return { n, net: n ? r2(LX[o + 1] / n) : null }; };
function lEvents(bs, j, tr, w, s, h){ const out = [];
  for (const i of BEV[bs]){ const b = bars[i]; if (b.per > 1) continue; const P = plan(i, tr, j); if (!P || !(P.fill >= 0 && P.fill < WB[w])) continue; const E = exitOf(P, h, s); if (!E) continue;
    out.push({ i, g: E.g, nt: E.nt, ts: b.ts, d: b.day, t: TK[b.ti], per: b.per, seg: b.seg, reg: b.reg, mn: b.MN, mm: b.MM }); } return out; }
function nbLimit(bs, j, tr, w, s, h){ const out = [], push = (jj, ww, hh) => { const x = lcell(bs, jj, tr, ww, s, hh, 1); out.push({ key: LVKEY[jj] + ' ' + WN[ww], h: HN6[hh], n: x.n, win: r2(x.win), net: r2(x.net) }); };
  if (h > 0) push(j, w, h - 1); if (h < NH - 1) push(j, w, h + 1); push(j, 1 - w, h);
  if (j < 19){ const fam = LFAM.find(x => x.includes(j)); if (fam){ const k = fam.indexOf(j); for (const jj of [fam[k - 1], fam[k + 1]]) if (jj != null) push(jj, w, h); } }
  return out; }
{ const DP = new Map();
  for (let bs = 0; bs < NB; bs++) for (let j = 0; j < NLV; j++) for (let tr = 0; tr < 2; tr++) for (let w = 0; w < 2; w++) for (let s = 0; s < 2; s++) for (let h = 0; h < NH; h++){
    const d = lcell(bs, j, tr, w, s, h, 0); if (d.n >= 30 && d.win >= 55 && d.net > 0){ const g = `${bs}|${j}|${tr}`; if (!DP.has(g)) DP.set(g, []); DP.get(g).push([w, s, h]); } }
  let nCell = 0; for (const [g, cells] of DP){ const [bs, j, tr] = g.split('|').map(Number);
    for (const [w, s, h] of cells){ const ev = lEvents(bs, j, tr, w, s, h), key = `L:${BASEN[bs]}|${LVKEY[j]}|${WN[w]}|${SNM[s]}`;
      const J0 = judge(ev, key + tr + h, nbLimit(bs, j, tr, w, s, h));
      RES.push({ kind: '지정가', key, base: BASEN[bs], lv: LVKEY[j], np: j < 19 ? 1 : 2, bs, j, w, s, tr: TRK[tr].k, trI: tr, h: HN6[h], hI: h,
        plan: { dev: lplan(bs, j, tr, w, 0), ind: lplan(bs, j, tr, w, 1) }, mkt: { dev: lmkt(bs, j, tr, h, 0), ind: lmkt(bs, j, tr, h, 1) }, miss: { dev: lmiss(bs, j, tr, w, h, 0), ind: lmiss(bs, j, tr, w, h, 1) }, ...J0 });
      if (++nCell % 500 === 0) lap(`지정가 2단계 ${nCell}칸`); } } }
lap(`2단계 합계 ${RES.length}칸`);
/* BH — 시장가·지정가 개발 통과 칸을 한 묶음으로(§32-4) */
{ const m = RES.length, srt = RES.map((r, j) => [r.p, j]).sort((a, b) => a[0] - b[0]); let prevQ = 1;
  for (let k = m - 1; k >= 0; k--){ const [p, j] = srt[k]; const q = Math.min(prevQ, p * m / (k + 1)); RES[j].q = q; prevQ = q; } }
for (const r of RES){ r.pass = Object.values(r.ok).every(Boolean); r.statOK = r.q < 0.10; }
const FIN = RES.filter(r => r.pass).sort((a, b) => a.np - b.np || b.S.ind.n - a.S.ind.n || b.S.ind.net - a.S.ind.net);
lap(`통과 ${FIN.length}칸(시장가 ${FIN.filter(r => r.kind === '시장가').length} · 지정가 ${FIN.filter(r => r.kind === '지정가').length})`);

/* ── 상세 ── */
const penSplit = (ev, f) => ({ with: { dev: sumStats(ev.filter(e => e.per === 0 && f(e))), ind: sumStats(ev.filter(e => e.per === 1 && f(e))) }, without: { dev: sumStats(ev.filter(e => e.per === 0 && !f(e))), ind: sumStats(ev.filter(e => e.per === 1 && !f(e))) } });
const DETAIL = FIN.slice(0, 80).map(r => {
  const ev = r.kind === '시장가' ? evOf(evList(COMBO[r.ci]), r.trI, r.hI) : lEvents(r.bs, r.j, r.trI, r.w, r.s, r.hI);
  const tick = {}; for (const e of ev) tick[e.t] = (tick[e.t] || 0) + 1;
  const o = { key: r.key, kind: r.kind, tr: r.tr, h: r.h, seg: splitBy(ev, e => e.seg, SEGK), reg: splitBy(ev, e => e.reg, REGK),
    pen: { UW: penSplit(ev, e => e.mn & 1), BB: penSplit(ev, e => e.mn & 2), X30: penSplit(ev, e => e.mm & X30) }, tickers: Object.entries(tick).sort((a, b) => b[1] - a[1]).slice(0, 8) };
  const ot = 1 - r.trI;
  if (r.kind === '시장가'){ const a = cell(r.ci, 0, ot, r.hI), b = cell(r.ci, 1, ot, r.hI); o.otherTrack = { tr: TRK[ot].k, dev: { n: a.n, win: r2(a.win), net: r2(a.net) }, ind: { n: b.n, win: r2(b.win), net: r2(b.net) } }; }
  else { const a = lcell(r.bs, r.j, ot, r.w, r.s, r.hI, 0), b = lcell(r.bs, r.j, ot, r.w, r.s, r.hI, 1), s2 = 1 - r.s, c = lcell(r.bs, r.j, r.trI, r.w, s2, r.hI, 1);
    o.otherTrack = { tr: TRK[ot].k, dev: { n: a.n, win: r2(a.win), net: r2(a.net) }, ind: { n: b.n, win: r2(b.win), net: r2(b.net) } };
    o.otherStop = { s: SNM[s2], ind: { n: c.n, win: r2(c.win), net: r2(c.net) } }; }
  return o; });
lap('상세');

/* ── 표 ── */
const mcellOut = (ci, tr, h) => { const d = cell(ci, 0, tr, h), i = cell(ci, 1, tr, h); const f = x => x.n >= 15 ? [x.n, r2(x.win), r2(x.nwin), r2(x.net)] : [x.n || 0, null, null, r2(x.net)]; return { dev: f(d), ind: f(i) }; };
const tblOf = ci => Object.fromEntries(TRK.flatMap((T, tr) => HN6.map((hn, h) => [`${T.k}/${hn}`, mcellOut(ci, tr, h)])));
const BEFORE = Object.fromEntries(['go', 'wait', 'pull', 'up'].map(s => [s, tblOf(KEYI.get('ST:' + s))]));
const MTFS = Object.fromEntries(MTN.map(n => [n, tblOf(KEYI.get(n))]));
{ const L = []; chain(i => !!(MMa[i] & X30), i => L.push(i)); const T = {};   // X30(추세 붕괴) 단독 — 감점 후보
  TRK.forEach((Tk, tr) => HN6.forEach((hn, h) => { const ev = evOf(L, tr, h); const f = x => x.n >= 15 ? [x.n, x.win, x.nwin, x.net] : [x.n, null, null, x.net]; T[`${Tk.k}/${hn}`] = { dev: f(sumStats(ev.filter(e => e.per === 0))), ind: f(sumStats(ev.filter(e => e.per === 1))) }; })); MTFS.X30 = T; }
const WGTT = Object.fromEntries(COMBO.map((c, ci) => [c, ci]).filter(([c]) => c.fam === 'wgt').map(([c, ci]) => [c.key, tblOf(ci)]));
const K31T = K31.map(k => { const tr = TRK.findIndex(T => T.k === k.tr), h = HN6.indexOf(k.h); if (h < 0) return { key: k.key, tr: k.tr, h: k.h, note: '§32 보유 시간 목록에 없음' };
  const base = mcellOut(KEYI.get('§31:' + k.key), tr, h);
  return { key: k.key, tr: k.tr, h: k.h, base, plus: Object.fromEntries(MTN.map(n => [n, mcellOut(KEYI.get('§31:' + k.key + '∧' + n), tr, h)])) }; });
const BASEL = []; for (let i = 0; i < N; i++) if (bars[i].k % 3 === 0) BASEL.push(i);
const BASE = Object.fromEntries(TRK.map((T, tr) => [T.k, Object.fromEntries(HN6.map((hn, h) => { const ev = evOf(BASEL, tr, h); return [hn, { dev: sumStats(ev.filter(e => e.per === 0)), ind: sumStats(ev.filter(e => e.per === 1)) }]; }))]));
/* 눌림목 가격 요약(단독 19개 · 기본 집합별 · 30·60분 창 · I0) */
const PLANSUM = [];
for (let bs = 0; bs < NB; bs++) for (let j = 0; j < 19; j++) for (let tr = 0; tr < 2; tr++) for (let w = 0; w < 2; w++){
  const row = { base: BASEN[bs], lv: LVN[j], tr: TRK[tr].k, win: WN[w], dev: lplan(bs, j, tr, w, 0), ind: lplan(bs, j, tr, w, 1), after: {} };
  for (const h of [2, 3, 5]){ const a = lcell(bs, j, tr, w, 0, h, 0), b = lcell(bs, j, tr, w, 0, h, 1), m = lmkt(bs, j, tr, h, 1);
    row.after[HN6[h]] = { dev: [a.n, r2(a.win), r2(a.net)], ind: [b.n, r2(b.win), r2(b.net)], mktInd: [m.n, m.win, m.net] }; }
  PLANSUM.push(row); }
/* 전수표: 독립 n≥30 ∧ 독립 승률 ≥55 */
const INV = [], TIER = {};
const tierKey = (kind, tr, win, net, dev) => `${kind}|${tr}|${win >= 70 ? 70 : win >= 65 ? 65 : win >= 60 ? 60 : 55}|${net > 0 ? 'net+' : 'net−'}|${dev ? 'dev✓' : 'dev✗'}`;
const RESM = new Map(RES.map(r => [r.key + '|' + r.tr + '|' + r.h, r]));
const verdict = k => (x => x ? (x.pass ? 'PASS' : 'dev✓') : '')(RESM.get(k));
for (let ci = 0; ci < COMBO.length; ci++) for (let tr = 0; tr < 2; tr++) for (let h = 0; h < NH; h++){ const i = cell(ci, 1, tr, h); if (!(i.n >= 30 && i.win >= 55)) continue;
  const d = cell(ci, 0, tr, h), dv = d.n >= 30 && d.win >= 55 && d.net > 0; const tk = tierKey('시장가', TRK[tr].k, i.win, i.net, dv); TIER[tk] = (TIER[tk] || 0) + 1;
  INV.push(['시장가', COMBO[ci].key, TRK[tr].k, HN6[h], i.n, r2(i.win), r2(i.nwin), r2(i.net), d.n, r2(d.win), r2(d.net), null, verdict(COMBO[ci].key + '|' + TRK[tr].k + '|' + HN6[h])]); }
for (let bs = 0; bs < NB; bs++) for (let j = 0; j < NLV; j++) for (let tr = 0; tr < 2; tr++) for (let w = 0; w < 2; w++) for (let s = 0; s < 2; s++) for (let h = 0; h < NH; h++){
  const i = lcell(bs, j, tr, w, s, h, 1); if (!(i.n >= 30 && i.win >= 55)) continue; const d = lcell(bs, j, tr, w, s, h, 0), dv = d.n >= 30 && d.win >= 55 && d.net > 0;
  const tk = tierKey('지정가', TRK[tr].k, i.win, i.net, dv); TIER[tk] = (TIER[tk] || 0) + 1; const key = `L:${BASEN[bs]}|${LVKEY[j]}|${WN[w]}|${SNM[s]}`;
  INV.push(['지정가', key, TRK[tr].k, HN6[h], i.n, r2(i.win), r2(i.nwin), r2(i.net), d.n, r2(d.win), r2(d.net), lplan(bs, j, tr, w, 1).fill, verdict(key + '|' + TRK[tr].k + '|' + HN6[h])]); }
INV.sort((a, b) => (b[12] === 'PASS') - (a[12] === 'PASS') || (b[7] > 0) - (a[7] > 0) || b[4] - a[4]);
const failCnt = {}; for (const r of RES) if (!r.pass){ const k = Object.entries(r.ok).filter(([, v]) => !v).map(([k]) => k).join('+'); failCnt[k] = (failCnt[k] || 0) + 1; }
const NEAR = RES.filter(r => !r.pass && r.ok.c2).sort((a, b) => Object.values(b.ok).filter(Boolean).length - Object.values(a.ok).filter(Boolean).length || b.S.ind.n - a.S.ind.n).slice(0, 40)
  .map(r => ({ kind: r.kind, key: r.key, tr: r.tr, h: r.h, dev: r.S.dev, ind: r.S.ind, ok: r.ok, share: r.share, topT: r.topT, q: r2(r.q) }));
const regDays = { dev: {}, ind: {} }; for (const d of DAYIDX.keys()){ const per = d <= CUT ? 'dev' : d <= NEWEND ? 'ind' : null; if (!per) continue; const k = REGN[regOf(d)] || 'none'; regDays[per][k] = (regDays[per][k] || 0) + 1; }
const strip = r => { const { ci, trI, hI, bs, j, w, s, ...o } = r; o.q = r2(r.q); return o; };
const OUTJ = {
  meta: { reg: '§32 사전 등록 docs/2026-12-17-intraday-v3.md', made: new Date().toISOString(), tk: TK.length, bars: N, days: nDay, devRange: [[...DAYIDX.keys()].filter(d => d <= CUT).sort()[0], CUT], indRange: ['2026-11-10', NEWEND],
    regDays, combos: COMBO.length, mktCells: COMBO.length * 12, lvCells: NB * NLV * 2 * 2 * 2 * NH, planBase: BEV.map(x => x.length), devPass: RES.length, devPassMkt: RES.filter(r => r.kind === '시장가').length,
    pass: FIN.length, passMkt: FIN.filter(r => r.kind === '시장가').length, passLim: FIN.filter(r => r.kind === '지정가').length, statPass: FIN.filter(r => r.statOK).length,
    selftest: { n: selfRes.n, same: selfRes.same }, crefBad, skipBars, minPrior: MINPRIOR, boot: BOOTN, hz: HN6, tracks: TRK, levels: LVN, bases: BASEN,
    invCols: ['종류', '조합', '트랙', '보유', '독립n', '독립승률', '독립비용뒤승률', '독립비용뒤평균', '개발n', '개발승률', '개발비용뒤평균', '독립체결률', '판정'], inv55Total: INV.length },
  base: BASE, before: BEFORE, mtfSingle: MTFS, k31: K31T, weight: WGTT, planSum: PLANSUM, tier: TIER,
  pass: FIN.map(strip), detail: DETAIL, devPassFail: failCnt, nearMiss: NEAR, inventory55: INV.slice(0, 8000) };
fs.writeFileSync(OUT, JSON.stringify(OUTJ));
lap(`저장 ${OUT} · ${(fs.statSync(OUT).size / 1024).toFixed(0)}KB`);
