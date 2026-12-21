/**
 * 국장 장중 단타 v4 — 거래량 중심 교집합 · VWAP 4유형 · 손절 연구.
 * 사전 등록: docs/2026-12-17-intraday-v3.md §30 (결과 전 고정 · 바꾸려면 새 번호로 다시 등록).
 * 화면 함수(idMtf·idCandleFeat 등)는 index.html에서 문자열로 추출해 그대로 쓴다(tools/_harness.js · 재구현 금지).
 * 운영 산식·화면·원장은 바꾸지 않는다. 결과는 backtest/intraday-ks4.json(화면이 읽지 않는 연구 파일)에만 쓴다.
 * 새 시세 호출 없음 — 보존 스냅샷(old·new)과 v3.1 보존 5분봉(fresh)만 읽는다.
 *
 * 사용:
 *   node --max-old-space-size=12000 tools/intraday-ks4-lab.js --old /tmp/old.json --new /tmp/new.json --fresh /tmp/fresh.json --out backtest/intraday-ks4.json
 *   (로컬 시험) --minprior 2 --selftest 50 처럼 문턱만 낮춰 돌린다 — 결과 파일로 쓰지 않는다.
 */
const fs = require('fs'), vm = require('vm'), crypto = require('crypto'), H = require('./_harness');
const ARG = process.argv.slice(2), opt = (k, d) => { const i = ARG.indexOf(k); return i < 0 ? d : ARG[i + 1]; };
const CUT = '2026-11-09', NEWTAKE = opt('--newtake', '2026-12-15'), NEWEND = opt('--newend', '2026-12-16');
const OUT = opt('--out', 'backtest/intraday-ks4.json');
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
  let dHi = -Infinity, dHiI = -1;
  for (const i of tdI){
    const pHi = dHi, pHiI = dHiI;   // 이 봉 전까지의 당일 고가(SUP)
    if (h[i] > dHi){ dHi = h[i]; dHiI = i; }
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
    out.push({ i, ts: r.ts, m, MV, MP, MN, lo6: mn(l, i - 6, i - 1), sigL: l[i], atr: atr[i] });
  }
  return { out, R, tdI, o, h, l, c, v, e9, e20, vw, atr, avg20 };
}

/* ── 전체 계산 ── */
const DAYIDX = new Map(); let nDay = 0;
const bars = [];   // 사건 후보 봉(09:05~ · 예열 완료)
const CTX = [];    // 종목·날 — 손절 재생용 오늘 봉 값
let skipDays = 0;
for (let ti = 0; ti < TK.length; ti++){ const t = TK[ti], days = DAYS[t];
  for (let di = 4; di < days.length; di++){ const day = days[di].day;
    const per = day <= CUT ? 0 : day <= NEWEND ? 1 : 2;
    const F = features(t, di, null); if (!F){ skipDays++; continue; }
    if (!DAYIDX.has(day)) DAYIDX.set(day, nDay++);
    const ci = CTX.length, td = F.tdI;
    const pick = a => Float64Array.from(td.map(i => a[i] == null ? NaN : a[i]));
    CTX.push({ t, ti, day, per, ts: Float64Array.from(td.map(i => F.R[i].ts)), o: pick(F.o), h: pick(F.h), l: pick(F.l), c: pick(F.c), v: pick(F.v), e9: pick(F.e9), e20: pick(F.e20), vw: pick(F.vw), atr: pick(F.atr), avg20: pick(F.avg20) });
    const reg = regOf(day);
    for (const x of F.out){ if (x.skip) continue; const k = td.indexOf(x.i);
      bars.push({ ti, ci, k, per, ts: x.ts, m: x.m, seg: x.m < 630 ? 0 : x.m < 780 ? 1 : 2, reg, MV: x.MV, MP: x.MP, MN: x.MN, lo6: x.lo6, sigL: x.sigL, atr: x.atr, di, day }); } }
  if (ti % 10 === 9) lap(`특징 ${ti + 1}/${TK.length}종목`);
}
const N = bars.length; lap(`봉 ${N} · 종목 ${TK.length} · 날 ${nDay} · 건너뛴 날 ${skipDays}`);

/* ── 미래 자료 점검(§30-7): 무작위 봉을 그 봉에서 잘라 다시 계산 → 조건 비트가 같아야 한다 ── */
let seed = 20261221; const rng = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
const selfRes = { n: 0, same: 0, diff: [] };
for (let q = 0; q < Math.min(SELFTEST, N); q++){ const b = bars[Math.floor(rng() * N)], C = CTX[b.ci], t = C.t, di = b.di;
  const kRaw = DAYS[t][di].bars.findIndex(x => x[0] === b.ts); if (kRaw < 0) continue;
  const F = features(t, di, kRaw); const x = F && F.out.find(z => z.ts === b.ts); selfRes.n++;
  if (x && !x.skip && x.MV === b.MV && x.MP === b.MP && x.MN === b.MN) selfRes.same++;
  else if (selfRes.diff.length < 10) selfRes.diff.push({ t, day: b.day, ts: b.ts, full: [b.MV, b.MP, b.MN], cut: x ? [x.MV, x.MP, x.MN] : null }); }
lap(`미래 자료 점검 ${selfRes.same}/${selfRes.n} 같음`);
if (selfRes.n && selfRes.same !== selfRes.n){ console.error('미래 자료 점검 실패 — 잘라 다시 계산한 값이 다르다', JSON.stringify(selfRes.diff.slice(0, 3))); process.exit(2); }

/* ── 결과(진입·청산 · §30-2) ── */
const OG = new Float32Array(N * 16).fill(NaN), ON = new Float32Array(N * 16).fill(NaN);
function entryIdx(C, k, d){ const want = C.ts[k] + 300 + d * 60; for (let j = k + 1; j < C.ts.length; j++) if (C.ts[j] >= want) return j; return -1; }
for (let i = 0; i < N; i++){ const b = bars[i], C = CTX[b.ci], L = C.ts.length - 1;
  TRK.forEach((T, tr) => { const k0 = entryIdx(C, b.k, T.d); if (k0 < 0) return; const p0 = C.o[k0]; if (!(p0 > 0)) return;
    HZ.forEach((hm, hi) => { const x = hm ? k0 + hm / 5 - 1 : L; if (x > L) return; const p1 = C.c[x];
      OG[i * 16 + tr * 8 + hi] = (p1 / p0 - 1) * 100; ON[i * 16 + tr * 8 + hi] = netOf(p0, p1); }); }); }

/* ── 1단계: 모든 칸 집계 ── */
const TD = new Int32Array(N), TS = new Float64Array(N), MPa = new Int32Array(N);
{ let id = -1, key = null; for (let i = 0; i < N; i++){ const k = bars[i].ci; if (k !== key){ key = k; id++; } TD[i] = id; TS[i] = bars[i].ts; MPa[i] = bars[i].MP; } }
const VLIST = VN.map((_, v) => Int32Array.from(bars.map((b, i) => (b.MV >> v) & 1 ? i : -1).filter(i => i >= 0)));
const ALL = Int32Array.from(bars.map((_, i) => i));
function run(list, pm, pred, cb){   // 같은 사건 연결(앞 충족 봉과 30분 이내 = 같은 사건 · 랩 dedup과 같음)
  let lt = -1, ls = -1e18;
  for (let q = 0; q < list.length; q++){ const i = list[q]; if ((MPa[i] & pm) !== pm) continue; if (pred && !pred(i)) continue;
    if (TD[i] === lt && TS[i] - ls <= 1800){ ls = TS[i]; continue; } lt = TD[i]; ls = TS[i]; cb(i); } }
const COMBO = [];   // {key, v, pm, np}
VN.forEach((n, v) => COMBO.push({ key: 'V:' + n, v, pm: 0, np: 0 }));
PN.forEach((n, p) => COMBO.push({ key: 'P:' + n, v: -1, pm: 1 << p, np: 1 }));
for (let v = 0; v < VN.length; v++){
  for (let a = 0; a < 15; a++) COMBO.push({ key: VN[v] + '∧' + PN[a], v, pm: 1 << a, np: 1 });
  for (let a = 0; a < 15; a++) for (let b = a + 1; b < 15; b++) COMBO.push({ key: VN[v] + '∧' + PN[a] + '∧' + PN[b], v, pm: (1 << a) | (1 << b), np: 2 });
  for (let a = 0; a < 15; a++) for (let b = a + 1; b < 15; b++) for (let c = b + 1; c < 15; c++) COMBO.push({ key: VN[v] + '∧' + PN[a] + '∧' + PN[b] + '∧' + PN[c], v, pm: (1 << a) | (1 << b) | (1 << c), np: 3 }); }
const pop = x => { let n = 0; while (x){ n += x & 1; x >>>= 1; } return n; };
const VSC = Float32Array.from(bars.map(b => VW_SET.filter(m => b.MV & m).length / 5)), PSC = Float32Array.from(bars.map(b => PW_SET.filter(m => b.MP & m).length / 10));
const WGT = []; for (const w of [0.2, 0.3, 0.4, 0.5, 0.6]) for (const th of [0.4, 0.5, 0.6, 0.7]) WGT.push({ w, th });
WGT.forEach(x => COMBO.push({ key: `W${x.w}≥${x.th}`, v: -1, pm: 0, np: 0, wgt: x }));
const KEYI = new Map(COMBO.map((c, i) => [c.key, i]));
const predOf = c => c.wgt ? (i => c.wgt.w * VSC[i] + (1 - c.wgt.w) * PSC[i] >= c.wgt.th - 1e-9) : null;
const listOf = c => c.v >= 0 ? VLIST[c.v] : ALL;
/* ST[c][per 0..1][tr][h] × {n, hit, net, nhit} */
const ST = new Float64Array(COMBO.length * 2 * 2 * 8 * 4);
const sIx = (c, per, tr, h) => (((c * 2 + per) * 2 + tr) * 8 + h) * 4;
COMBO.forEach((c, ci) => run(listOf(c), c.pm, predOf(c), i => { const per = bars[i].per; if (per > 1) return;
  for (let tr = 0; tr < 2; tr++) for (let h = 0; h < 8; h++){ const g = OG[i * 16 + tr * 8 + h]; if (g !== g) continue; const nt = ON[i * 16 + tr * 8 + h];
    const o = sIx(ci, per, tr, h); ST[o]++; if (g > 0) ST[o + 1]++; ST[o + 2] += nt; if (nt > 0) ST[o + 3]++; } }));
lap(`1단계 집계 ${COMBO.length}조합 × 16칸`);
const cell = (ci, per, tr, h) => { const o = sIx(ci, per, tr, h), n = ST[o]; return { n, win: n ? ST[o + 1] / n * 100 : null, net: n ? ST[o + 2] / n : null, nwin: n ? ST[o + 3] / n * 100 : null }; };
const cellAll = (ci, tr, h) => { const a = cell(ci, 0, tr, h), b = cell(ci, 1, tr, h), n = a.n + b.n; if (!n) return { n: 0 };
  const o0 = sIx(ci, 0, tr, h), o1 = sIx(ci, 1, tr, h); return { n, win: (ST[o0 + 1] + ST[o1 + 1]) / n * 100, net: (ST[o0 + 2] + ST[o1 + 2]) / n, nwin: (ST[o0 + 3] + ST[o1 + 3]) / n * 100 }; };

/* 기준선(§30-2): 3봉마다 아무 시점 */
const BASEL = Int32Array.from(bars.map((b, i) => b.k % 3 === 0 ? i : -1).filter(i => i >= 0));

/* ── 통계 도구 ── */
const r2 = x => x == null || !isFinite(x) ? null : Math.round(x * 100) / 100;
function sumStats(ev){   // ev: [{g, nt, ts}] — 승률·비용 뒤 승률·평균·손익비·최대 낙폭
  const n = ev.length; if (!n) return { n: 0 };
  let hit = 0, nh = 0, sn = 0, sg = 0, sw = 0, nw = 0, sl = 0, nl = 0;
  for (const e of ev){ if (e.g > 0) hit++; if (e.nt > 0){ nh++; sw += e.nt; nw++; } else { sl += -e.nt; nl++; } sn += e.nt; sg += e.g; }
  const srt = ev.slice().sort((a, b) => a.ts - b.ts); let cum = 0, pk = 0, mdd = 0; for (const e of srt){ cum += e.nt; pk = Math.max(pk, cum); mdd = Math.max(mdd, pk - cum); }
  const aw = nw ? sw / nw : 0, al = nl ? sl / nl : 0;
  return n < 15 ? { n, small: true, net: r2(sn / n) } : { n, win: r2(hit / n * 100), nwin: r2(nh / n * 100), gross: r2(sg / n), net: r2(sn / n), avgW: r2(aw), avgL: r2(al), pf: al > 0 ? r2(aw / al) : null, mdd: r2(mdd), sum: r2(sn) };
}
function bootP(ev, key){   // 날짜 묶음 부트스트랩 — 비용 뒤 평균 ≤ 0 비율(단측 p)
  const g = new Map(); for (const e of ev){ const x = g.get(e.d) || [0, 0]; x[0] += e.nt; x[1]++; g.set(e.d, x); }
  const G = [...g.values()], n = G.length; if (n < 5) return { p: 1, lo: null, days: n };
  let s = parseInt(crypto.createHash('sha1').update(key).digest('hex').slice(0, 8), 16) % 2147483647 || 7; const rr = () => (s = (s * 1103515245 + 12345) % 2147483648) / 2147483648;
  const ms = new Float64Array(BOOTN); for (let b = 0; b < BOOTN; b++){ let sm = 0, c = 0; for (let i = 0; i < n; i++){ const x = G[Math.floor(rr() * n)]; sm += x[0]; c += x[1]; } ms[b] = c ? sm / c : 0; }
  ms.sort(); let le = 0; for (const x of ms) if (x <= 0) le++; return { p: le / BOOTN, lo: r2(ms[Math.floor(BOOTN * 0.025)]), days: n };
}
const half = t => parseInt(crypto.createHash('sha1').update(t).digest('hex')[0], 16) % 2;
function evList(c){ const L = []; run(listOf(c), c.pm, predOf(c), i => L.push(i)); return L; }
const evOf = (L, tr, h, filt) => { const out = []; for (const i of L){ const b = bars[i]; if (b.per > 1 || (filt && !filt(b))) continue; const g = OG[i * 16 + tr * 8 + h]; if (g !== g) continue;
  out.push({ i, g, nt: ON[i * 16 + tr * 8 + h], ts: b.ts, d: b.day, t: TK[b.ti], per: b.per, seg: b.seg, reg: b.reg, mn: b.MN }); } return out; };

/* 손절 재생(§30-5) — 확정봉 조건은 트랙 지연 뒤 첫 봉 시가 */
const STOPS = ['S0', 'S1', 'S2', 'S3', 'S4', 'S5', 'S6', 'S7', 'S8'];
function simStop(i, tr, h, s){
  const b = bars[i], C = CTX[b.ci], L = C.ts.length - 1, d = TRK[tr].d, k0 = entryIdx(C, b.k, d); if (k0 < 0) return null;
  const p0 = C.o[k0], hm = HZ[h], x = hm ? k0 + hm / 5 - 1 : L; if (x > L || !(p0 > 0)) return null;
  const done = p1 => ({ g: (p1 / p0 - 1) * 100, nt: netOf(p0, p1) });
  if (s === 0) return done(C.c[x]);
  if (s >= 1 && s <= 5){ const lv = s === 1 ? b.lo6 : s === 2 ? b.sigL : p0 - b.atr * [0, 0, 0, 0.5, 1, 1.5][s];
    if (!(lv > 0)) return done(C.c[x]);
    if (p0 <= lv) return done(p0 - tickKR(p0));
    for (let j = k0; j <= x; j++) if (C.l[j] <= lv) return done(Math.min(C.o[j], lv) - tickKR(lv));
    return done(C.c[x]); }
  const after = tsEnd => { for (let j = 0; j <= L; j++) if (C.ts[j] >= tsEnd + d * 60) return j; return -1; };
  let trig = -1;
  if (s === 6){ for (let j = k0; j <= x; j++) if (C.e9[j] < C.e20[j]){ trig = C.ts[j] + 300; break; } }
  if (s === 7){ const vw0 = C.vw[k0 - 1]; if (vw0 > 0 && p0 < vw0){ let ok = false; for (let j = k0; j <= Math.min(L, k0 + 5); j++) if (C.c[j] > C.vw[j]){ ok = true; break; }
      if (!ok && k0 + 5 <= L) trig = C.ts[k0 + 5] + 300; } }
  if (s === 8){ for (let j = k0; j <= x; j++) if (C.c[j] < C.o[j] && C.avg20[j] > 0 && C.v[j] >= 2 * C.avg20[j] && (C.o[j] - C.c[j]) >= 0.5 * C.atr[j]){ trig = C.ts[j] + 300; break; } }
  if (trig < 0) return done(C.c[x]);
  const e = after(trig); if (e < 0 || e > x) return done(C.c[x]);
  return done(C.o[e]);
}
function stopTable(L, tr, h){ const o = {}; STOPS.forEach((nm, s) => { const per = [[], []];
    for (const i of L){ const b = bars[i]; if (b.per > 1) continue; const r = simStop(i, tr, h, s); if (!r || r.nt !== r.nt) continue; per[b.per].push({ g: r.g, nt: r.nt, ts: b.ts }); }
    o[nm] = { dev: sumStats(per[0]), ind: sumStats(per[1]), all: sumStats(per[0].concat(per[1])) }; }); return o; }
const splitBy = (ev, f, keys) => Object.fromEntries(keys.map((k, j) => [k, { dev: sumStats(ev.filter(e => e.per === 0 && f(e) === j)), ind: sumStats(ev.filter(e => e.per === 1 && f(e) === j)) }]));
const SEGK = ['초반 09:00~10:30', '중반 10:30~13:00', '후반 13:00~15:00'], REGK = ['상승장', '중립장', '주의장', '약세장'];

/* ── 2단계: 개발 통과 칸 → 독립·재현·고원·쏠림·종목 반쪽 · BH ── */
function neighbors(ci, h){ const c = COMBO[ci], out = [];
  if (h > 0) out.push([ci, h - 1]); if (h < 7) out.push([ci, h + 1]);
  if (c.v >= 0 && !c.wgt){ const lad = LADDER.find(x => x.includes(c.v)), j = lad.indexOf(c.v);
    for (const v2 of [lad[j - 1], lad[j + 1]]) if (v2 != null){ const key = (c.np ? VN[v2] + '∧' + c.key.split('∧').slice(1).join('∧') : 'V:' + VN[v2]); const k2 = KEYI.get(key); if (k2 != null) out.push([k2, h]); } }
  if (c.wgt){ const ws = [0.2, 0.3, 0.4, 0.5, 0.6], ths = [0.4, 0.5, 0.6, 0.7], a = ws.indexOf(c.wgt.w), b = ths.indexOf(c.wgt.th);
    for (const [aa, bb] of [[a - 1, b], [a + 1, b], [a, b - 1], [a, b + 1]]) if (ws[aa] != null && ths[bb] != null) out.push([KEYI.get(`W${ws[aa]}≥${ths[bb]}`), h]); }
  return out; }
const DEVPASS = [];
for (let ci = 0; ci < COMBO.length; ci++) for (let tr = 0; tr < 2; tr++) for (let h = 0; h < 8; h++){ const d = cell(ci, 0, tr, h); if (d.n >= 30 && d.win >= 55 && d.net > 0) DEVPASS.push([ci, tr, h]); }
lap(`개발 통과 칸 ${DEVPASS.length}`);
const byCombo = new Map(); for (const x of DEVPASS){ if (!byCombo.has(x[0])) byCombo.set(x[0], []); byCombo.get(x[0]).push(x); }
const RES = [];
for (const [ci, cells] of byCombo){ const L = evList(COMBO[ci]);
  for (const [, tr, h] of cells){ const ev = evOf(L, tr, h), dev = ev.filter(e => e.per === 0), ind = ev.filter(e => e.per === 1);
    const dDays = new Set(dev.map(e => e.d)).size, iDays = new Set(ind.map(e => e.d)).size;
    const S = { dev: sumStats(dev), ind: sumStats(ind), all: sumStats(ev) };
    const bp = bootP(ind, COMBO[ci].key + tr + h);
    const c1 = dDays >= 5;
    const c2 = S.ind.n >= 30 && iDays >= 5 && S.ind.win >= 55 && S.ind.net > 0;
    const c3 = S.all.n >= 50;
    const ex1 = sumStats(ev.filter(e => e.t !== AHN));
    const contrib = new Map(); for (const e of ind) contrib.set(e.t, (contrib.get(e.t) || 0) + e.nt);
    const top = [...contrib.entries()].sort((a, b) => b[1] - a[1])[0], ex2 = top ? sumStats(ev.filter(e => e.t !== top[0])) : null;
    const c4 = ex1.n >= 15 && ex1.win >= 55 && ex1.net > 0 && !!ex2 && ex2.n >= 15 && ex2.win >= 55 && ex2.net > 0;
    const cnt = new Map(); for (const e of ind) cnt.set(e.t, (cnt.get(e.t) || 0) + 1);
    const mx = [...cnt.entries()].sort((a, b) => b[1] - a[1])[0], share = mx && ind.length ? mx[1] / ind.length : 1, c5 = share <= 0.25;
    const nb = neighbors(ci, h).map(([k, hh]) => ({ key: COMBO[k].key, h: HN[hh], ...(x => ({ n: x.n, win: r2(x.win), net: r2(x.net) }))(cell(k, 1, tr, hh)) }));
    const c6 = nb.some(x => x.n >= 15 && x.win >= 52 && x.net > 0);
    const hA = sumStats(ev.filter(e => half(e.t) === 0)), hB = sumStats(ev.filter(e => half(e.t) === 1)), c7 = hA.n > 0 && hB.n > 0 && hA.net > 0 && hB.net > 0;
    RES.push({ ci, key: COMBO[ci].key, np: COMBO[ci].np + (COMBO[ci].v >= 0 ? 1 : 0), tr: TRK[tr].k, trI: tr, h: HN[h], hI: h, dDays, iDays, S, p: bp.p, lo: bp.lo,
      ok: { c1, c2, c3, c4, c5, c6, c7 }, ex: { ahn: ex1, top: top ? { t: top[0], ...ex2 } : null }, share: r2(share * 100), topT: mx ? mx[0] : null, nb, halves: { A: hA, B: hB } }); } }
lap(`2단계 ${RES.length}칸`);
/* BH(개발 통과 칸 전체 = m) */
{ const m = RES.length, srt = RES.map((r, j) => [r.p, j]).sort((a, b) => a[0] - b[0]); let prevQ = 1;
  for (let k = m - 1; k >= 0; k--){ const [p, j] = srt[k]; const q = Math.min(prevQ, p * m / (k + 1)); RES[j].q = q; prevQ = q; } }
for (const r of RES){ r.pass = r.ok.c1 && r.ok.c2 && r.ok.c3 && r.ok.c4 && r.ok.c5 && r.ok.c6 && r.ok.c7; r.statOK = r.q < 0.10; }
const FIN = RES.filter(r => r.pass).sort((a, b) => a.np - b.np || b.S.ind.n - a.S.ind.n || b.S.ind.net - a.S.ind.net);
lap(`통과 ${FIN.length}칸`);

/* 통과 칸 상세: 시간대·국면·손절·감점 후보·다른 트랙 */
const DETAIL = FIN.slice(0, 60).map(r => { const L = evList(COMBO[r.ci]), ev = evOf(L, r.trI, r.hI);
  const pen = Object.fromEntries(NN.map((nm, j) => [nm, { with: { dev: sumStats(ev.filter(e => e.per === 0 && (e.mn >> j) & 1)), ind: sumStats(ev.filter(e => e.per === 1 && (e.mn >> j) & 1)) },
    without: { dev: sumStats(ev.filter(e => e.per === 0 && !((e.mn >> j) & 1))), ind: sumStats(ev.filter(e => e.per === 1 && !((e.mn >> j) & 1))) } }]));
  const other = 1 - r.trI, oc = { dev: cell(r.ci, 0, other, r.hI), ind: cell(r.ci, 1, other, r.hI) };
  const tick = {}; for (const e of ev) tick[e.t] = (tick[e.t] || 0) + 1;
  return { key: r.key, tr: r.tr, h: r.h, seg: splitBy(ev, e => e.seg, SEGK), reg: splitBy(ev, e => e.reg, REGK), stops: stopTable(L, r.trI, r.hI), pen,
    otherTrack: { tr: TRK[other].k, dev: { n: oc.dev.n, win: r2(oc.dev.win), net: r2(oc.dev.net) }, ind: { n: oc.ind.n, win: r2(oc.ind.win), net: r2(oc.ind.net) } },
    tickers: Object.entries(tick).sort((a, b) => b[1] - a[1]).slice(0, 8) }; });
lap('상세');

/* ── 전수표 · 단독 · VWAP 4유형 · 가중합 · 감점 후보 ── */
const row = (ci, tr, h) => { const d = cell(ci, 0, tr, h), i = cell(ci, 1, tr, h), a = cellAll(ci, tr, h);
  const f = x => x.n >= 15 ? [x.n, r2(x.win), r2(x.nwin), r2(x.net)] : [x.n || 0, null, null, r2(x.net)]; return { dev: f(d), ind: f(i), all: f(a) }; };
const INV = [], TIER = {}, RESM = new Map(RES.map(r => [`${r.ci}|${r.trI}|${r.hI}`, r]));
for (let ci = 0; ci < COMBO.length; ci++) for (let tr = 0; tr < 2; tr++) for (let h = 0; h < 8; h++){ const i = cell(ci, 1, tr, h); if (!(i.n >= 30 && i.win >= 55)) continue;
  const d = cell(ci, 0, tr, h), tier = i.win >= 70 ? 70 : i.win >= 65 ? 65 : i.win >= 60 ? 60 : 55, tk = `${TRK[tr].k}|${tier}|${i.net > 0 ? 'net+' : 'net−'}|${d.n >= 30 && d.win >= 55 && d.net > 0 ? 'dev✓' : 'dev✗'}`;
  TIER[tk] = (TIER[tk] || 0) + 1;
  INV.push([COMBO[ci].key, TRK[tr].k, HN[h], i.n, r2(i.win), r2(i.nwin), r2(i.net), d.n, r2(d.win), r2(d.net), (x => x ? (x.pass ? 'PASS' : 'dev✓') : '')(RESM.get(`${ci}|${tr}|${h}`))]); }
INV.sort((a, b) => (b[10] === 'PASS') - (a[10] === 'PASS') || (b[6] > 0) - (a[6] > 0) || b[4] - a[4] || b[3] - a[3]);
const INV_TOTAL = INV.length; INV.length = Math.min(INV.length, 15000);   // 파일 크기 상한 — 통과·비용 뒤 플러스 칸부터 남긴다(총수는 meta.inv55Total)
const tbl = keys => Object.fromEntries(keys.map(k => { const ci = KEYI.get(k); return [k, Object.fromEntries(TRK.map((T, tr) => [T.k, Object.fromEntries(HN.map((hn, h) => [hn, row(ci, tr, h)]))]))]; }));
const SINGLE = tbl(COMBO.filter(c => c.key.startsWith('V:') || c.key.startsWith('P:')).map(c => c.key));
const VWAP4 = {}; for (const p of ['GCB', 'VWX', 'VWS', 'SUP']){ VWAP4[p] = { alone: tbl(['P:' + p])['P:' + p], withV: tbl(VN.map(v => v + '∧' + p)),
  stops: Object.fromEntries(TRK.map((T, tr) => [T.k, Object.fromEntries([4, 5, 7].map(h => [HN[h], stopTable(evList(COMBO[KEYI.get('P:' + p)]), tr, h)]))])) }; }
const WEIGHT = tbl(WGT.map(x => `W${x.w}≥${x.th}`));
const BASE = Object.fromEntries(TRK.map((T, tr) => [T.k, Object.fromEntries(HN.map((hn, h) => { const ev = []; for (const i of BASEL){ const b = bars[i]; if (b.per > 1) continue; const g = OG[i * 16 + tr * 8 + h]; if (g !== g) continue; ev.push({ g, nt: ON[i * 16 + tr * 8 + h], ts: b.ts, per: b.per, seg: b.seg, reg: b.reg }); }
  return [hn, { dev: sumStats(ev.filter(e => e.per === 0)), ind: sumStats(ev.filter(e => e.per === 1)), seg: splitBy(ev, e => e.seg, SEGK), reg: splitBy(ev, e => e.reg, REGK) }]; }))]));
/* 감점 후보 — V 하나 ∧ P 하나(255 조합) 사건을 모아 '있음/없음' */
const PEN = {}; { const pair = COMBO.filter(c => c.v >= 0 && c.np === 1), Lsets = pair.map(evList);
  const U = [...new Set(Lsets.flat())].sort((a, b) => a - b);   // 같은 봉이 여러 조합에 들어가도 한 번만
  for (const [tr, h] of [[0, 4], [0, 5], [0, 7], [1, 4], [1, 5], [1, 7]]){ const all = evOf(U, tr, h);
    PEN[`${TRK[tr].k}|${HN[h]}`] = Object.fromEntries(NN.map((nm, j) => [nm, { with: { dev: sumStats(all.filter(e => e.per === 0 && (e.mn >> j) & 1)), ind: sumStats(all.filter(e => e.per === 1 && (e.mn >> j) & 1)) },
      without: { dev: sumStats(all.filter(e => e.per === 0 && !((e.mn >> j) & 1))), ind: sumStats(all.filter(e => e.per === 1 && !((e.mn >> j) & 1))) } }])); } }
lap('전수표·표');

const perDays = [0, 1].map(p => new Set(bars.filter(b => b.per === p).map(b => b.day)));
const OUTJ = {
  meta: { reg: '§30 사전 등록 docs/2026-12-17-intraday-v3.md', made: new Date().toISOString(), tickers: TK.length, tk: TK.map(t => [t, CAT[t] || null]), bars: N, days: { dev: perDays[0].size, ind: perDays[1].size },
    devRange: [...perDays[0]].sort().filter((x, i, a) => i === 0 || i === a.length - 1), indRange: [...perDays[1]].sort().filter((x, i, a) => i === 0 || i === a.length - 1),
    combos: COMBO.length, cells: COMBO.length * 16, inv55Total: INV_TOTAL, invCols: ['조합', '트랙', '보유', '독립n', '독립승률', '독립비용뒤승률', '독립비용뒤평균', '개발n', '개발승률', '개발비용뒤평균', '판정'], devPass: RES.length, pass: FIN.length, statPass: FIN.filter(r => r.statOK).length,
    selftest: { n: selfRes.n, same: selfRes.same }, minPrior: MINPRIOR, boot: BOOTN, hz: HN, tracks: TRK.map(T => T.k), excluded: [...PRODS].filter(t => DATA[t]).sort(),
    notes: ['체결 강도: 자료 없음(미실시)', '당일 종가 = 14:55 봉 종가', '같은 사건 = 앞 충족 봉과 30분 이내 연결'],
    freq: Object.fromEntries([...VN.map((n, j) => [n, bars.filter(x => (x.MV >> j) & 1).length]), ...PN.map((n, j) => [n, bars.filter(x => (x.MP >> j) & 1).length]), ...NN.map((n, j) => [n, bars.filter(x => (x.MN >> j) & 1).length])].map(([k, c]) => [k, r2(c / N * 100)])) },
  base: BASE, tier: TIER, inventory55: INV,
  pass: FIN.map(r => ({ key: r.key, tr: r.tr, h: r.h, np: r.np, dev: r.S.dev, ind: r.S.ind, all: r.S.all, dDays: r.dDays, iDays: r.iDays, p: r2(r.p), q: r2(r.q), statOK: r.statOK, lo: r.lo, ex: r.ex, share: r.share, topT: r.topT, nb: r.nb, halves: r.halves })),
  detail: DETAIL,
  devPassFail: (() => { const o = {}; for (const r of RES) if (!r.pass){ const k = Object.entries(r.ok).filter(([, v]) => !v).map(([k]) => k).join('+'); o[k] = (o[k] || 0) + 1; } return o; })(),
  nearMiss: RES.filter(r => !r.pass && r.ok.c2).sort((a, b) => b.S.ind.n - a.S.ind.n).slice(0, 40).map(r => ({ key: r.key, tr: r.tr, h: r.h, ind: r.S.ind, dev: r.S.dev, ok: r.ok, ex: r.ex, share: r.share, topT: r.topT, q: r2(r.q) })),
  single: SINGLE, vwap4: VWAP4, weight: WEIGHT, penalty: PEN,
};
fs.writeFileSync(OUT, JSON.stringify(OUTJ));
lap(`저장 ${OUT} · ${(fs.statSync(OUT).size / 1024).toFixed(0)}KB · 통과 ${FIN.length} · 통계 통과 ${OUTJ.meta.statPass}`);
