/**
 * 장중 시험 적용(ID_TRIAL · 원호스트 승인 2026-12-17) 대조 도구 — 화면 함수가 연구 정의와 같은 결과를 내는지 본다.
 *
 *  1) 합성 5분봉(국장 5일 × 여러 벌, 시드 고정)으로
 *     - 연구 도구(tools/intraday-v3-lab.js)의 feats()를 문자열로 꺼내 봉마다 재생한 RB1·CHOP와
 *     - 화면(index.html)의 idTrialRb()·idTrialStars()·idChop14()가 하루 전체 자료로 낸 결과를 비교한다.
 *  2) backtest/intraday-v31.json의 12-17 사례(안랩·예스티·하나마이크론)로
 *     - 별표 봉 CHOP(연구 값)와 화면 idChop14(그날 봉만으로 계산 가능한 봉) 일치,
 *     - 연구가 낸 RB1 시각(d17)과 별표 횡보 판정 결과를 요약한다.
 *  산식은 재구현하지 않는다 — 둘 다 원본 파일에서 함수 문자열을 꺼내 쓴다(CLAUDE.md §2).
 *  사용: node tools/intraday-trial-check.js   (요약만 출력 · 불일치 있으면 종료 코드 1)
 */
const fs = require('fs'), path = require('path'), vm = require('vm'), H = require('./_harness');

/* 연구 도구에서 함수 하나 꺼내기(하네스와 같은 중괄호 추적) */
function labFunction(name){
  const s = fs.readFileSync('tools/intraday-v3-lab.js', 'utf8'), st = s.indexOf(`function ${name}(`);
  if (st < 0) H.die(`lab ${name}() 없음`);
  let depth = 0, q = null, esc = false, lc = false, bc = false;
  for (let i = s.indexOf('{', st); i < s.length; i++){
    const c = s[i], n = s[i + 1];
    if (lc){ if (c === '\n') lc = false; continue; }
    if (bc){ if (c === '*' && n === '/'){ bc = false; i++; } continue; }
    if (q){ if (esc){ esc = false; continue; } if (c === '\\'){ esc = true; continue; } if (c === q) q = null; continue; }
    if (c === '/' && n === '/'){ lc = true; i++; continue; }
    if (c === '/' && n === '*'){ bc = true; i++; continue; }
    if (c === '"' || c === "'" || c === '`'){ q = c; continue; }
    if (c === '{') depth++; else if (c === '}'){ depth--; if (depth === 0) return s.slice(st, i + 1); }
  }
  H.die(`lab ${name}() 끝 없음`);
}

const ctx = vm.createContext({ Math, Date, Number, Array, Object, Set, Map, String, Infinity, isFinite, JSON });
/* 관심종목 전체 확대(ID_TRIAL_ALL·ID_RSIG_ALL · 원호스트 승인 2026-12-18) — 이 vm엔 사이트 종목 목록이 없어 작은 목록으로 대신한다(229200.KS만 관심종목) */
vm.runInContext('var state = { data: 1 }; function allStocks(){ return [{ ticker: "229200.KS" }]; }\n' + ['idLocal', 'idHM', 'idEma', 'idAgg', 'idMtf', 'idCandleFeat', 'idStarEvents', 'idWatchHas', 'idTrialOn', 'idChop14', 'idTrialRb', 'idTrialStars', 'idRsigOn', 'idRsigText', 'idRsigFeat', 'idRsigEv', 'idRsigUS', 'idRsigXHits', 'idRsigXText'].map(H.extractFunction).join('\n') + '\n'
  + 'var __LV = null; function idRsigLvPrev(t, day){ return __LV; }\n'   /* 전날 국면은 [1-c]에서 실제 함수로 따로 대조 — 여기서는 조건을 바꿔 가며 넣는다 */
  + fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8').split('\n').find(l => l.startsWith('const ID_RSIG_X = ')) + '\n'
  + fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8').split('\n').find(l => l.startsWith('const esc = ')) + '\n'  /* 한 줄짜리 — extractConst는 문자열 속 ;에서 끊긴다 */
  + ['ID_RSIG', 'ID_RSIG_STATS', 'ID_RSIG_TRK', 'ID_RSIG_MEMO', 'ID_RSIG_LV'].map(H.extractConst).join('\n') + '\n'
  + H.extractConst('ID_STAR_CANDS').replace('(typeof window !== "undefined" && window.__ID_STAR_CANDS) ||', '') + '\n'
  + H.extractConst('ID_STAR_NEW').replace('(typeof window !== "undefined" && window.__ID_STAR_NEW) ||', '') + '\n'
  + H.extractConst('ID_TRIAL') + '\n' + H.extractConst('ID_TRIAL_CHOP') + '\n' + H.extractConst('ID_TRIAL_ALL') + '\n' + H.extractConst('ID_RSIG_ALL') + '\n' + 'let ID_WATCH_C = null;\n'
  + labFunction('feats') + '\n' + labFunction('dedup') + '\n'
  + 'this.rsEv = idRsigEv; this.rsHits = idRsigXHits; this.rsXText = idRsigXText; this.RSX = ID_RSIG_X; this.setLV = v => { __LV = v; };'
  + 'this.rsFeat = idRsigFeat; this.rsUS = idRsigUS; this.rsText = idRsigText; this.rsOn = idRsigOn; this.dedup = dedup; this.RS = ID_RSIG; this.RSS = ID_RSIG_STATS;'
  + 'this.mtf = idMtf; this.SE = idStarEvents; this.rb = idTrialRb; this.st = idTrialStars; this.chop = idChop14; this.feats = feats; this.on = idTrialOn; this.TR = ID_TRIAL; this.CH = ID_TRIAL_CHOP;', ctx);

let bad = 0;
const fail = m => { bad++; if (bad <= 10) console.log('  ✗', m); };

/* ── 1) 합성 자료 대조 ── */
function rng(seed){ let s = seed >>> 0; return () => (s = (s * 1664525 + 1013904223) >>> 0) / 4294967296; }
function synth(seed, drift){
  const R = rng(seed), bars = [], DAY0 = Date.UTC(2026, 10, 2) / 1000;   // 월요일 09:00 KST = 00:00 UTC
  let p = 10000 + Math.floor(R() * 40000), e9 = null;
  const K9 = 2 / 10, inject = drift[4] > 0.1;   // 상승 날에는 'EMA9 아래로 잠깐 → 12봉 고점 돌파 양봉' 모양을 일부러 넣어 RB1 후보를 만든다
  for (let d = 0; d < 5; d++){
    const t0 = DAY0 + d * 86400;
    for (let k = 0; k < 72; k++){
      const wave = Math.sin(2 * Math.PI * (k + seed % 7) / (8 + seed % 5)) * 0.45;   // 눌림·재돌파가 자주 생기도록 파동을 섞는다
      let o = p, c = Math.max(100, o + (R() - 0.5 + drift[d] + wave) * p * 0.004), h, l, v = Math.round((1 + R() * 3) * (R() < 0.25 ? 3 : 1) * 10000);
      const ph = d === 4 && inject ? k % 14 : -1;
      if (ph === 12 && e9 != null){ c = e9 * 0.996; }                                                       // EMA9 아래 마감
      if (ph === 13 && e9 != null){ const hi12 = Math.max(...bars.slice(-12).map(b => b[2])); c = Math.max(hi12, e9) * 1.004; o = p; v *= 4; }   // 직전 12봉 고점 돌파 · 몸통 큰 양봉 · 거래량 급증
      h = Math.max(o, c) * (1 + R() * (ph === 13 ? 0.0005 : 0.003)); l = Math.min(o, c) * (1 - R() * (ph === 13 ? 0.0005 : 0.003));
      bars.push([t0 + k * 300, o, h, l, c, v, 32400]); p = c; e9 = e9 == null ? c : c * K9 + e9 * (1 - K9);
    }
  }
  return bars;
}
const SYN = { days: 0, bars: 0, rb0: 0, rbLab: 0, rbScr: 0, stars: 0, hidLab: 0, hidScr: 0, chopN: 0 };
const T = '122640.KQ';   // 시험 종목 이름으로 돌린다(함수가 시험 종목에만 켜짐)
for (let s = 1; s <= 60; s++){
  const drift = [0, 0, 0, 0, 0].map((_, i) => (s % 3 === 0 ? 0.25 : s % 3 === 1 ? -0.05 : 0.12) * ((i + s) % 2 ? 1 : 0.6));
  const all = synth(s * 7919, drift), DAYS = [...new Set(all.map(b => new Date((b[0] + 32400) * 1000).toISOString().slice(0, 10)))];
  const day = DAYS[4], B = all.filter(b => new Date((b[0] + 32400) * 1000).toISOString().slice(0, 10) === day), hist = all.filter(b => b[0] < B[0][0]);
  const t0 = B[0][0], end = B[B.length - 1][0] + 300, pc = hist[hist.length - 1][4];
  const base = { tz: 'Asia/Seoul', gmtoffset: 32400, reg: { start: t0, end } };
  SYN.days++;
  /* 연구 쪽: 봉마다 그 봉 끝까지만 재생(intraday-v3-lab.js 재생 루프와 같은 호출) */
  const FE = {}, labRb = new Set();
  for (let k = 0; k < B.length; k++){
    const tau = B[k][0] + 300, A = ctx.mtf({ ...base, lastTrade: tau, bars: hist.concat(B.slice(0, k + 1)).map(b => b.slice(0, 6)) }, tau);
    const D = A && A.tf[5].filter(r => r.done), L = D && D[D.length - 1];
    if (!L || L.ts !== B[k][0]) continue;
    const F = ctx.feats(D, D.length, { pc, t0 }); if (F) F.T = A.T ? A.T.dir : null;
    FE[B[k][0]] = F; SYN.bars++;
    if (F && A.E && A.E.bars && A.E.bars.length && A.E.bars[A.E.bars.length - 1].ts === B[k][0]){
      SYN.rb0++; if (F.T === 'up' && F.brk && F.vwg != null && F.vwg > 0) labRb.add(B[k][0]); }
  }
  /* 화면 쪽: 하루 전체 자료 한 번(idRender와 같은 입력) */
  const d = { ...base, lastTrade: end, price: B[B.length - 1][4], bars: hist.concat(B).map(b => b.slice(0, 6)) };
  const A = ctx.mtf(d, end), scr = new Set((ctx.rb(T, d, A) || []).map(z => z.ts));
  SYN.rbLab += labRb.size; SYN.rbScr += scr.size;
  for (const ts of labRb) if (!scr.has(ts)) fail(`seed ${s} RB1 연구만 ${ts}`);
  for (const ts of scr) if (!labRb.has(ts)) fail(`seed ${s} RB1 화면만 ${ts}`);
  /* CHOP — 오늘 모든 봉 */
  const D = A.tf[5].filter(r => r.done);
  D.forEach((r, j) => { if (r.day !== day || !FE[r.ts]) return; const a = FE[r.ts].chop, b = ctx.chop(D, j); SYN.chopN++;
    if ((a == null) !== (b == null) || (a != null && Math.abs(a - b) > 1e-9)) fail(`seed ${s} CHOP ${r.ts} 연구 ${a} 화면 ${b}`); });
  /* ⭐ 횡보 판정 — 연구 S2(F.chop > 61.8)와 화면 idTrialStars 숨김이 같은 별표인지 */
  const SV = ctx.SE({ ...d, w52lo: null }, end), out = ctx.st(T, A, SV), hidS = new Set(out.hid.map(e => e.ts));
  for (const ev of SV){ if (!ev.items.some(c => c.dir === 'up')) continue; SYN.stars++;
    const F = FE[ev.ts], lab = !!(F && F.chop != null && F.chop > 61.8); if (lab) SYN.hidLab++; if (hidS.has(ev.ts)) SYN.hidScr++;
    if (lab !== hidS.has(ev.ts)) fail(`seed ${s} ⭐ ${ev.ts} 연구 ${lab} 화면 ${hidS.has(ev.ts)}`); }
  /* 끄기: 시험 종목이 아니면 null(기존 그대로) */
  if (ctx.rb('ZZZZ.KS', d, A) !== null || ctx.st('ZZZZ.KS', A, SV) !== null) fail('관심종목 밖 종목에 적용됨');
  if (ctx.rb('229200.KS', d, A) === null || ctx.st('229200.KS', A, SV) === null) fail('관심종목(전체 확대)에 적용 안 됨');
}
/* ── 1-b) 🔬 미장 연구 신호(ID_RSIG · 2026-12-17 §19) — 같은 합성 자료를 미장 시험 종목 이름으로.
   연구 쪽 = 실험실 feats()의 gap·res·cons + 봉마다 상태 + 실험실 dedup() · 화면 쪽 = idRsigFeat()·idRsigUS() ── */
const RSY = { bars: 0, feat: 0, up: 0, cons: 0, upLab: 0, upScr: 0, crLab: 0, crScr: 0, ms: [] }, RX = { fe: 0, up: 0, cons: 0, first: 0, brk: 0, brkT: 0, init: 0, vol: 0, cells: 0, on: 0 };
const UG = 0.5035727504303095, RQ = 1.1101520150836672;
for (let s = 1; s <= 60; s++){
  const drift = [0, 0, 0, 0, 0].map((_, i) => (s % 3 === 0 ? 0.25 : s % 3 === 1 ? -0.05 : 0.12) * ((i + s) % 2 ? 1 : 0.6));
  const all = synth(s * 7919 + 13, drift), DAYS = [...new Set(all.map(b => new Date((b[0] + 32400) * 1000).toISOString().slice(0, 10)))];
  const day = DAYS[4], B = all.filter(b => new Date((b[0] + 32400) * 1000).toISOString().slice(0, 10) === day), hist = all.filter(b => b[0] < B[0][0]);
  const t0 = B[0][0], end = B[B.length - 1][0] + 300, pc = hist[hist.length - 1][4];
  const base = { tz: 'Asia/Seoul', gmtoffset: 32400, reg: { start: t0, end } };
  const lab = [], FEL = {}, upL = [], consL = [];
  let prev = null, upRun = 0;
  for (let k = 0; k < B.length; k++){
    const tau = B[k][0] + 300, A = ctx.mtf({ ...base, lastTrade: tau, bars: hist.concat(B.slice(0, k + 1)).map(b => b.slice(0, 6)) }, tau);
    const D = A && A.tf[5].filter(r => r.done), L = D && D[D.length - 1];
    if (!L || L.ts !== B[k][0]) continue;
    const st = A.state, F = ctx.feats(D, D.length, { pc, t0 }), G = ctx.rsFeat(D, D.length); RSY.bars++;
    if ((F == null) !== (G == null)) fail(`seed ${s} 특징 null 불일치 ${B[k][0]}`);
    else if (F){ RSY.feat++;
      for (const f of ['gap', 'res']) if ((F[f] == null) !== (G[f] == null) || (F[f] != null && Math.abs(F[f] - G[f]) > 1e-9)) fail(`seed ${s} ${f} 연구 ${F[f]} 화면 ${G[f]}`);
      if (F.cons !== G.cons) fail(`seed ${s} cons 연구 ${F.cons} 화면 ${G.cons}`); }
    if (F){ for (const f of ['brk', 'vr']) if ((F[f] == null) !== (G[f] == null) || (F[f] != null && Math.abs(F[f] - G[f]) > 1e-9)) fail(`seed ${s} ${f} 연구 ${F[f]} 화면 ${G[f]}`); }
    upRun = st === 'up' ? (prev === 'up' ? upRun + 1 : 1) : 0; FEL[B[k][0]] = F ? { brk: F.brk, vr: F.vr, st, upRun } : null;   /* 실험실 F.state·F.upRun과 같은 규칙 */
    if (F && st !== prev && st === 'up'){ RSY.up++; upL.push({ t: 'NET', day, ts: B[k][0] }); if (F.gap >= UG) lab.push({ k: 'upgap', t: 'NET', day, ts: B[k][0] }); }
    if (F && F.cons){ RSY.cons++; consL.push({ t: 'NET', day, ts: B[k][0] }); if (F.res != null && F.res <= RQ) lab.push({ k: 'consres', t: 'NET', day, ts: B[k][0] }); }
    prev = st;
  }
  const d = { ...base, lastTrade: end, price: B[B.length - 1][4], bars: hist.concat(B).map(b => b.slice(0, 6)) };
  const q0 = process.hrtime.bigint(), R = ctx.rsUS('NET', d); RSY.ms.push(Number(process.hrtime.bigint() - q0) / 1e6);
  for (const kk of ['upgap', 'consres']){
    const L1 = ctx.dedup(lab.filter(x => x.k === kk)).map(x => x.ts), L2 = (R[kk] || []).map(x => x.ts);
    if (kk === 'upgap'){ RSY.upLab += L1.length; RSY.upScr += L2.length; } else { RSY.crLab += L1.length; RSY.crScr += L2.length; }
    if (JSON.stringify(L1) !== JSON.stringify(L2)) fail(`seed ${s} ${kk} 연구 ${L1} 화면 ${L2}`);
  }
  if (ctx.rsUS('122640.KQ', d) !== null || ctx.rsUS('AAPL', d) !== null) fail('연구 신호가 시험 밖·국장 종목에 켜짐');
  /* [1-c] 55%↑ 확장 — 봉 특징·상승 흐름 진입·cons(두 시장) + 별표 조건(첫 별표·직전 고가 돌파·초기 상승형·거래량 급증·모든 별표) + 전날 국면 조건 */
  for (const tk of ['NET', '122640.KQ']){
    const E = ctx.rsEv(tk, d); if (!E){ fail(`${tk} idRsigEv null`); continue; }
    for (const [ts, x] of Object.entries(FEL)){ const y = E.FE[ts]; RX.fe++;
      if ((x == null) !== (y == null) || (x && (x.brk !== y.brk || x.st !== y.st || x.upRun !== y.upRun || (x.vr == null) !== (y.vr == null) || (x.vr != null && Math.abs(x.vr - y.vr) > 1e-9)))) fail(`seed ${s} ${tk} FE ${ts} 연구 ${JSON.stringify(x)} 화면 ${JSON.stringify(y && { brk: y.brk, vr: y.vr, st: y.st, upRun: y.upRun })}`); }
    for (const [nm, L, Sx] of [['up', upL, E.up], ['cons', consL, E.cons]]){ const a1 = ctx.dedup(L).map(x => x.ts), a2 = Sx.map(x => x.ts); RX[nm] += a1.length;
      if (JSON.stringify(a1) !== JSON.stringify(a2)) fail(`seed ${s} ${tk} ${nm} 연구 ${a1} 화면 ${a2}`); }
    if (tk !== 'NET' && (E.upgap.length || E.consres.length)) fail('국장 종목에 미장 전용 신호');
  }
  const SV = ctx.SE({ ...d, w52lo: null }, end);
  const ups = SV.filter(e => e.day === day && e.items.some(c => c.dir === 'up' && !/@L/.test(String(c.id || '')))).sort((a, b) => a.ts - b.ts);   /* 실험실 disp(위 방향 · 지정가 가상 체결 제외) · ord === 1 */
  const first = ups[0] || null, F1 = first ? FEL[first.ts] : null;
  const want = { first: first ? [first.ts] : [], star: ctx.dedup(ups.map(e => ({ t: 'X', day, ts: e.ts }))).map(x => x.ts), cons: ctx.dedup(consL).map(x => x.ts), up: ctx.dedup(upL).map(x => x.ts) };
  const condOK = { brk: !!(F1 && F1.brk), init: !!(F1 && F1.st === 'up' && F1.upRun <= 6), vol: !!(F1 && F1.vr != null && F1.vr >= 1.5) };
  if (first) RX.first++; RX.brk += condOK.brk; RX.init += condOK.init; RX.vol += condOK.vol;
  for (const lv of [null, 'strong', 'neutral', 'caution', 'weak']){ ctx.setLV(lv);
    for (const [tk, trk] of [['122640.KQ', 'kr20'], ['122640.KQ', 'kr5'], ['NET', 'us0']]){
      for (const h of ctx.rsHits(tk, d, SV, trk)){ RX.cells++;
        let w = want[h.X.ev] || []; if (h.X.cond) w = condOK[h.X.cond] ? w : [];
        if (h.X.lv && lv !== h.X.lv) w = [];
        const got = h.evs.map(e => e.ts); if (got.length) RX.on++;
        if (JSON.stringify(w) !== JSON.stringify(got)) fail(`seed ${s} ${tk} ${trk} ${h.k} 전날 ${lv} 연구 ${w} 화면 ${got}`); } } }
  ctx.setLV(null);
  /* 참 경로 강제 확인 — 직전 고가 돌파 봉에 첫 별표가 있다고 놓고(별표 목록만 바꿈) 첫 별표 + 직전 고가 돌파가 그 시각으로 켜지는지 */
  const tsB = Object.keys(FEL).find(ts => FEL[ts] && FEL[ts].brk);
  if (tsB){ const fake = [{ ts: +tsB, m: 0, day, items: [{ dir: 'up', id: 'x' }] }];
    for (const [tk, trk] of [['122640.KQ', 'kr20'], ['122640.KQ', 'kr5'], ['NET', 'us0']]){ const hb = ctx.rsHits(tk, d, fake, trk).find(h => h.k === 'fbrk');
      if (hb){ RX.brkT++; if (JSON.stringify(hb.evs.map(e => e.ts)) !== JSON.stringify([+tsB])) fail(`seed ${s} ${trk} 직전 고가 돌파 참 경로 ${hb.evs.map(e => e.ts)}`); } } }
}
const msS = RSY.ms.slice().sort((a, b) => a - b);
console.log(`[1-b] 미장 연구 신호 대조: 봉 ${RSY.bars} · 특징 ${RSY.feat}봉(gap·res·cons) · 상승 흐름 진입 ${RSY.up} → EMA 간격 넓음 연구 ${RSY.upLab} / 화면 ${RSY.upScr} · 횡보 후 재돌파 ${RSY.cons} → 고가 근접 연구 ${RSY.crLab} / 화면 ${RSY.crScr} · 화면 계산 중앙 ${msS[msS.length >> 1].toFixed(0)}ms · 최대 ${msS[msS.length - 1].toFixed(0)}ms(하루 72봉 재생)`);
for (const [k, tr] of [['rb1', 'kr20'], ['rb1', 'kr5'], ['upgap', 'us0'], ['consres', 'us0']]){
  const e = ctx.rsText(k, tr, true).replace(/<[^>]+>/g, ''), x = ctx.RSS[k][tr];
  if (!e.includes(`${x.hit}%`) || !e.includes(`${x.n}건`)) fail(`문구 ${k} ${tr}: ${e}`);
  console.log(`      초보자 문구 ${k}·${tr}: ${e}`);
}
console.log(`[1] 합성 대조: ${SYN.days}일 · 봉 ${SYN.bars} · 기존 ▲ ${SYN.rb0} → RB1 연구 ${SYN.rbLab} / 화면 ${SYN.rbScr} · CHOP ${SYN.chopN}봉 · 상승 별표 ${SYN.stars}개 중 횡보 숨김 연구 ${SYN.hidLab} / 화면 ${SYN.hidScr}`);

console.log(`[1-c] 55%↑ 확장 대조(국장·미장 이름 둘 다): 봉 특징 ${RX.fe} · 상승 흐름 진입 ${RX.up} · 횡보 후 재돌파 ${RX.cons} · 첫 별표 ${RX.first}일(직전 고가 돌파 ${RX.brk} · 초기 상승형 ${RX.init} · 거래량 급증 ${RX.vol} · 직전 고가 돌파 참 경로 강제 ${RX.brkT}) · 국면 5가지 × 트랙 3 칸 ${RX.cells}(켜짐 ${RX.on})`);
{ const G = require('./intraday-rsig-gen').gen(), A1 = JSON.stringify(G), A2 = JSON.stringify(ctx.RSX);
  if (A1 !== A2) fail('ID_RSIG_X ≠ 생성기 출력(backtest/intraday-v31.json) — node tools/intraday-rsig-gen.js로 다시 만들 것');
  let nT = 0;
  for (const [k, X] of Object.entries(ctx.RSX)) for (const [trk, x] of Object.entries(X.tr)){ nT++;
    const e = ctx.rsXText(X, x, trk, true).replace(/<[^>]+>/g, ''), p = ctx.rsXText(X, x, trk, false).replace(/<[^>]+>/g, ''), sp = x.sp === 'ind' ? '독립 검증' : '전체 구간';
    if (!e.includes(`${x.hit}%`) || !e.includes(`${x.n}건`) || !e.includes(sp) || (x.days != null && x.days < 10 && !e.includes('거래일에 몰림'))) fail(`초보 문구 ${k} ${trk}: ${e}`);
    if (!p.includes('통계 검증 미통과') || !p.includes('보유 시간은 결과를 보고 고른 것') || !p.includes(x.sp === 'ind' ? '전체 구간' : '독립 검증') || !p.includes('비용 뒤')) fail(`전문가 문구 ${k} ${trk}`);
    if (x.hit < 55) fail(`${k} ${trk} 55% 미만이 확장 목록에 있음`); }
  console.log(`      생성기 = 화면 상수 ${A1 === A2 ? '일치' : '불일치'} · 항목 ${Object.keys(ctx.RSX).length}개 · 트랙 칸 ${nT}개 · 문구 대조 완료`); }
/* [1-e] 📏 55% 별표 게이트 상수(ID_STAR_GATE) = 생성기(intraday-v2.json 트랙별 독립 검증) 출력 */
{ const G = 'const ID_STAR_GATE = ' + JSON.stringify(require('./intraday-star-gate-gen').gen()) + ';', L = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8').split('\n').find(l => l.startsWith('const ID_STAR_GATE = '));
  if (!L || L.trim() !== G) fail('ID_STAR_GATE ≠ 생성기 출력(backtest/intraday-v2.json) — node tools/intraday-star-gate-gen.js로 다시 만들 것');
  else { const X = JSON.parse(L.slice('const ID_STAR_GATE = '.length).replace(/;\s*$/, '')); let pass = 0, all = 0;
    for (const v of Object.values(X.s)) for (const k of ['us0', 'kr20']) if (v[k]){ all++; if (v[k][0] >= X.min && v[k][1] >= X.minN) pass++; }
    console.log(`[1-e] 별표 게이트 = 생성기 일치 · 칸 ${all}개 중 55%·${X.minN}건 통과 ${pass}개`); } }
/* [1-d] 전날 시장 국면 — 화면 idRsigLvPrev(실제 함수 · signals.json) vs 실험실 lvOf(history/{us,kr} 스냅샷) */
{ const raw = JSON.parse(fs.readFileSync('signals.json', 'utf8')), P = H.loadPage({}); P.raw = raw; P.runInPage('state.data = normalize(raw);');
  const snap = m => Object.fromEntries(fs.readdirSync(`history/${m}`).filter(f => /^\d{4}-\d\d-\d\d\.json$/.test(f)).sort().map(f => { try { return [f.slice(0, 10), (JSON.parse(fs.readFileSync(`history/${m}/${f}`, 'utf8')).market_state || {}).level]; } catch (e) { return [f.slice(0, 10), undefined]; } }));
  const mh0 = String((raw.market.hist || [])[0][0]);
  for (const [m, tk] of [['kr', '122640.KQ'], ['us', 'COHR']]){
    const S = snap(m), ks = Object.keys(S); let same = 0, n = 0;
    for (let i = 1; i < ks.length; i++){ const D = ks[i], prevK = ks[i - 1];
      if (m === 'kr' ? prevK <= mh0 : prevK < mh0) continue;   /* market.hist(최근 60일) 앞은 화면에 자료가 없다 */
      n++; const got = JSON.parse(P.runInPage(`JSON.stringify(idRsigLvPrev(${JSON.stringify(tk)}, ${JSON.stringify(D)}))`));
      if (got === S[prevK]) same++; else fail(`전날 국면 ${m} ${D}: 실험실 ${S[prevK]} 화면 ${got}`); }
    console.log(`[1-d] 전날 국면 ${m}(${tk}): ${same}/${n}일 일치`); } }

/* ── 2) 12-17 사례 ── */
const V = JSON.parse(fs.readFileSync('backtest/intraday-v31.json', 'utf8')), NM = { '053800.KQ': '안랩', '122640.KQ': '예스티', '067310.KQ': '하나마이크론' };
const d17 = ((V.caseCmp.cands || []).find(c => c.d17 && c.track === 'kr20') || {}).d17 || {};
const hm = ts => new Date((ts + 32400) * 1000).toISOString().slice(11, 16);
console.log('[2] 12-17 사례(연구 값 기준 · 화면 함수는 [1]에서 같은 결과 확인)');
for (const t of Object.keys(NM)){
  const C = V.cases[t], rows = (V.caseBars[t] || {}).rows || [];
  const D = rows.map(r => ({ ts: r[0], o: r[1], h: r[2], l: r[3], c: r[4] }));
  let chk = 0, same = 0;
  const kept = [], hid = [];
  for (const s of C.stars){
    const F = s.F || {}, side = F.chop != null && F.chop > 61.8;
    (side ? hid : kept).push(s.hm);
    const j = D.findIndex(r => r.ts === s.ts);
    if (j >= 29){ chk++; const b = ctx.chop(D, j); if (b != null && Math.abs(b - F.chop) < 1e-6) same++; else fail(`${NM[t]} ${s.hm} CHOP 연구 ${F.chop} 화면 ${b}`); }
  }
  const o = (d17[t] || {}).old || [], n = (d17[t] || {}).neu || [];
  console.log(`  ${NM[t]}: ▲ 기존 ${o.length}번(${o.map(x => x.hm).join('·') || '없음'}) → RB1 ${n.length}번(${n.map(x => x.hm).join('·') || '없음'}) · ⭐ ${C.stars.length}개 → 남김 ${kept.length} · 횡보 숨김 ${hid.length}(${hid.join('·') || '없음'}) · CHOP 그날 봉만으로 대조 ${same}/${chk}`);
}
console.log(bad ? `불일치 ${bad}건` : '불일치 0건 — 화면 시험 함수 = 연구 정의');
process.exit(bad ? 1 : 0);
