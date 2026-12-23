/**
 * 🔬 국장 단타 교집합 연구 신호(ID_KS5 · 원호스트 허락 2026-12-23 · docs/2026-12-17-intraday-v3.md §35) 대조 시험
 *
 *  1) 상수 — index.html ID_KS5 가 tools/intraday-ks5-gen.js 출력과 글자까지 같은지
 *  2) 봉 대조 — 연구 실험실(tools/intraday-ks5-lab.js)의 앞부분(자료·조건 비트·진입 결과·사건 묶기)을 '원문 그대로' 돌려
 *     규칙마다 사건을 만들고, 화면 idKs5Hits()가 그날 자료로 낸 사건과 종목·날·봉까지 같은지(두 트랙 · 지정가 묶음 포함)
 *  3) 지정가 — 화면 idKs5Plan()의 가격·무효화가·체결 여부가 실험실 식과 같은지
 *  4) 미래 자료·미확정 봉 — 하루를 중간에서 자르고 진행 중 봉을 붙여도 그 시각까지의 사건이 하루 전체 결과와 같은지
 *  5) 성적 재현(--stats) — 화면 사건으로 다시 센 독립 구간 승률이 결과 파일과 같은지(보존 자료가 있을 때만 · 스냅샷이 다르면 건수 차이를 적는다)
 *  산식을 다시 짜지 않는다 — 실험실도 화면도 원본 파일에서 꺼내 쓴다.
 *
 *  사용: node tools/test-intraday-ks5.js                          (저장소의 캡처 시험 자료 + 합성 자료 — 1분 안)
 *        node tools/test-intraday-ks5.js --new /tmp/i5.json --tk 011200.KS   (몇 종목만 · 진단)
 *        node tools/test-intraday-ks5.js --new /tmp/i5.json --stats (CI lab-quick · snapshot_run=49725628691)
 */
const fs = require('fs'), os = require('os'), path = require('path'), H = require('./_harness'), GEN = require('./intraday-ks5-gen');
const ARG = process.argv.slice(2), opt = (k, d) => { const i = ARG.indexOf(k); return i < 0 ? d : ARG[i + 1]; };
let bad = 0; const fail = m => { bad++; if (bad <= 12) console.log('  ✗', m); };

/* 1) 상수 */
const line = H.src().split('\n').find(l => l.startsWith('const ID_KS5 = '));
if (line !== 'const ID_KS5 = ' + JSON.stringify(GEN.gen()) + ';') fail('ID_KS5 상수가 생성기 출력과 다르다'); else console.log('✅ 상수 = 생성기 출력(글자까지)');

/* 자료: --new 가 없으면 캡처 시험 자료(실제 국장 4종목 5일) + 합성 자료(시드 고정 · 업종 동료가 있는 실제 종목 이름을 빌린다)를 만들어 쓴다 */
let NEWF = opt('--new'), minPrior = opt('--minprior', '10');
const SIG = JSON.parse(fs.readFileSync('signals.json', 'utf8'));
if (NEWF && opt('--tk')){ const X = JSON.parse(fs.readFileSync(NEWF, 'utf8')), o = {}; for (const t of opt('--tk').split(',').concat('069500.KS', '229200.KS')) if (X[t]) o[t] = X[t]; NEWF = path.join(os.tmpdir(), 'ks5-tk.json'); fs.writeFileSync(NEWF, JSON.stringify(o)); }   // 몇 종목만 빨리(진단용)
if (!NEWF){
  minPrior = '2';
  const out = {}, R0 = s => () => (s = (s * 1664525 + 1013904223) >>> 0) / 4294967296;
  const cats = {}; for (const s of SIG.stocks) if (/\.(KS|KQ)$/.test(s.ticker)) (cats[s.category] = cats[s.category] || []).push(s.ticker);
  const tks = [...(cats['반도체 장비'] || []).slice(0, 4), ...(cats['인터넷·소프트웨어'] || []).slice(0, 3), ...(cats['은행·증권·보험'] || []).slice(0, 3), '069500.KS', '229200.KS'];
  tks.forEach((t, q) => { const r = R0(20261223 + q * 77), bars = []; let p = [1500, 4200, 15000, 43000, 120000, 330000, 700000][q % 7] * (1 + r() * 0.2);
    for (let d = 0, day = Date.UTC(2026, 10, 2) / 1000; d < 14; day += 86400){ if ([0, 6].includes(new Date(day * 1000).getUTCDay())) continue; d++;
      const drift = (r() - 0.42) * 0.0012, burstAt = 14 + Math.floor(r() * 30);
      for (let k = 0; k < 72; k++){ const quiet = k > burstAt - 10 && k < burstAt, burst = k >= burstAt && k < burstAt + 3, w = quiet ? 0.0006 : burst ? 0.006 : 0.0025;
        const o = p, c = o * (1 + drift + (burst ? 0.004 : 0) + (r() - 0.5) * w), hi = Math.max(o, c) * (1 + r() * w * 0.4), lo = Math.min(o, c) * (1 - r() * w * 0.4);
        bars.push([day + k * 300, +o.toFixed(2), +hi.toFixed(2), +lo.toFixed(2), +c.toFixed(2), Math.round((2000 + 6000 * r()) * (burst ? 4 : 1) * (k < 6 ? 2 : 1)), 32400]); p = c; } }
    out[t] = { bars }; });
  for (const f of fs.readdirSync('backtest/capture-fixtures').filter(f => /_1317\.json$/.test(f))){ const X = JSON.parse(fs.readFileSync('backtest/capture-fixtures/' + f, 'utf8')); for (const [t, D] of Object.entries(X)) if (!out[t]) out[t] = { bars: D.bars.filter(b => { const m = ((b[0] + 32400) % 86400) / 60; return m >= 540 && m < 900; }).map(b => [...b.slice(0, 6), 32400]) }; }
  NEWF = path.join(os.tmpdir(), `ks5-test-${process.pid}.json`); fs.writeFileSync(NEWF, JSON.stringify(out));
}

/* 2) 실험실 앞부분을 원문 그대로 실행 — '조합(§32-2)' 앞까지(자료 · 조건 비트 · 진입 결과 · 사건 묶기). 결과 파일을 쓰는 뒷부분은 실행하지 않는다 */
const labSrc = fs.readFileSync('tools/intraday-ks5-lab.js', 'utf8'), cutA = labSrc.indexOf('/* ── 조합(§32-2) ── */');
const planA = labSrc.indexOf('const floorTick ='), planB = labSrc.indexOf('const BASEN =');
if (cutA < 0 || planA < 0 || planB < 0) H.die('실험실 구획 표시가 바뀌었다');
const planSrc = labSrc.slice(planA, planB).replace(/function levelVal[\s\S]*?\n(?=const WB)/, 'const levelVal = (i, j) => bars[i].LV[j];\n');
const argv0 = process.argv; process.argv = [argv0[0], 'lab', '--new', NEWF, '--minprior', minPrior, '--selftest', '20', '--newtake', '2026-12-31', '--newend', opt('--newend', '2026-12-16')];
const L = new Function('require', 'process', 'console', labSrc.slice(0, cutA) + '\n' + planSrc + '\nreturn { features, bars, CTX, TK, DAYS, VI, PI, OG, ON, chain, MVa, MPa, MMa, plan, exitOf, N, entryIdx };')(x => require(x === './_harness' ? path.join(__dirname, '_harness') : x), process, { ...console, error: m => /불일치 [1-9]|실패/.test(m) ? console.log(m) : 0 });
process.argv = argv0; if (!opt('--new')) fs.unlinkSync(NEWF);
console.log(`자료: 종목 ${L.TK.length} · 봉 ${L.N} · 종목·날 ${L.CTX.length}`);

const MT = { GC5: 0, GCB_: 1, V5: 2, CD5: 3, S15: 5, R15: 6, U30: 10, N30: 11 };
const pred = key => { let vm = 0, pm = 0, mm = 0; for (const k of key.split('∧')){ if (L.VI[k] != null) vm |= 1 << L.VI[k]; else if (L.PI[k] != null) pm |= 1 << L.PI[k]; else if (MT[k] != null) mm |= 1 << MT[k]; else H.die('조건 해석 실패 ' + k); }
  return i => (L.MVa[i] & vm) === vm && (L.MPa[i] & pm) === pm && (L.MMa[i] & mm) === mm; };
const K = GEN.gen(), k31 = K.k31.map(pred), RULES = [];
for (const trk of ['kr20', 'kr5']) for (const x of K.tr[trk]) RULES.push({ trk, x, p: pred(x[0]), id: trk + '|' + x[0] });
RULES.push({ trk: 'kr20', x: K.lim.r, p: i => k31.some(f => f(i)), id: 'kr20|LIM', lim: true });
/* 실험실 사건: 규칙 → 종목·날 → 봉 시각 목록 */
for (const r of RULES){ r.lab = new Map(); L.chain(r.p, i => { const c = L.bars[i].ci; if (!r.lab.has(c)) r.lab.set(c, []); r.lab.get(c).push(i); }); }

/* 화면 */
const P = H.loadPage({}); P.raw = SIG; P.__TK = new Set(L.TK);
P.runInPage('state.data = normalize(raw); idKs5Stock("005930.KS"); ID_KS5_L.a = ID_KS5_L.a.filter(x => __TK.has(x.ticker));');   // 동료 = 실험실 자료에 있는 종목만(같은 비교)
const HMX = { 0: 5, 30: 2, 60: 3, 120: 4 }, S = RULES.map(() => ({ ev: 0, naTA: 0, naTH: 0, late: 0, dev: [0, 0, 0], ind: [0, 0, 0] })), SX = Object.fromEntries(RULES.map((r, j) => [r.id, j]));
const dayD = (t, di, upTo, live) => { const ds = L.DAYS[t], td = ds[di].bars, bars = ds.slice(di - 4, di + 1).flatMap(x => x.bars.map(b => b.slice(0, 6))), t0 = td[0][0], s9 = t0 - Math.round(((t0 + 32400) % 86400) - 32400);
  const B = upTo == null ? bars : bars.filter(b => b[0] < upTo).concat(live ? [live] : []);
  return { t, tz: 'Asia/Seoul', gmtoffset: 32400, reg: { start: s9, end: s9 + 21600 }, lastTrade: upTo == null ? s9 + 23400 : upTo + (live ? 100 : 0), price: null, bars: B }; };
const cacheDay = (day, upTo) => { P.__C = []; for (const t of Object.keys(L.DAYS)){ const di = L.DAYS[t].findIndex(x => x.day === day); if (di < 1){ continue; } const ds = L.DAYS[t].slice(Math.max(0, di - 1), di + 1).flatMap(x => x.bars); P.__C.push([t, { at: 0, d: { gmtoffset: 32400, lastTrade: upTo == null ? ds[ds.length - 1][0] + 7200 : upTo, bars: upTo == null ? ds : ds.filter(b => b[0] < upTo) } }]); }
  for (const t of L.TK) if (!P.__C.some(c => c[0] === t)) P.__C.push([t, { at: 0, d: { gmtoffset: 32400, lastTrade: 9e9, bars: [] } }]);   // 그날 자료가 없는 동료 = 거래 없음(실험실 retAt null)
  P.runInPage('ID.cache = new Map(__C);'); };
const run = (d, now, trk) => { P.__d = d; P.__now = now; P.__trk = trk; return P.runInPage('(() => { const A = idMtf(__d, __now); return A ? idKs5Hits(__d.t, __d, A, __trk) : null; })()'); };
const byDay = new Map(); L.CTX.forEach((c, ci) => { if (!byDay.has(c.day)) byDay.set(c.day, []); byDay.get(c.day).push(ci); });
let nDay = 0, nCmp = 0, planN = 0, cutN = 0, dupN = 0, tMs = 0, tN = 0; /* 어긋난 봉 진단: 이 규칙이 쓰는 볼린저·골든크로스·돌파·거래량 비교의 여유(값 차이 ÷ 값)를 그대로 찍는다. 여유가 1e-12보다 작으면 두 값이 사실상 같은 '동률'(소수점 끝자리 반올림 차이) */
const diag = (t, di, ts, key) => { const F = L.features(t, di, null), R = F.R, i = R.findIndex(r => r.ts === ts), c = F.c, bw = [], bm = [];
  for (let k = 19; k <= i; k++){ let a = 0, q = 0; for (let j = k - 19; j <= k; j++) a += c[j]; const m = a / 20; for (let j = k - 19; j <= k; j++){ const z = c[j] - m; q += z * z; } bm[k] = m; bw[k] = 4 * Math.sqrt(q / 20) / m; }
  const w = bw.slice(i - 60, i).filter(x => x != null).sort((a, b) => a - b), m6 = Math.min(...bw.slice(i - 6, i)), rel = (a, b) => (a - b) / Math.max(Math.abs(a), Math.abs(b), 1e-300), M = {};
  if (/BBX/.test(key)) Object.assign(M, { 폭좁음: rel(w[Math.floor(w.length * 0.2)], m6), 폭확장: rel(bw[i], m6 * 1.3), 중심선: rel(c[i], bm[i]) });
  if (/GC/.test(key)) Object.assign(M, { 교차: rel(F.e9[i], F.e20[i]), 교차전: rel(F.e20[i - 1], F.e9[i - 1]) }); if (/GCB/.test(key)) Object.assign(M, { e9아래: rel(F.vw[i], F.e9[i]), e20아래: rel(F.vw[i], F.e20[i]) });
  if (/BRK/.test(key)) M.돌파 = rel(c[i], Math.max(...F.h.slice(Math.max(0, i - 12), i))); if (/VX|V5/.test(key)) M.거래량배수 = F.v[i] / F.avg20[i];
  return M; };
let ties = 0; const tie = (t, di, tss, key) => tss.length > 0 && tss.every(ts => { const M = diag(t, di, ts, key), v = Object.entries(M).filter(([k]) => k !== '거래량배수'); const near = v.filter(([, x]) => Math.abs(x) < 1e-12); console.log(`  · 진단 ${t} ${new Date((ts + 32400) * 1000).toISOString().slice(0, 16)} ${key} ${JSON.stringify(M)}`); return near.length > 0 && v.every(([, x]) => x > -1e-12); });
const flat = h => JSON.stringify(h.rules.map(z => z.evs.map(e => e.ts)));
for (const [day, cis] of [...byDay].sort((a, b) => a[0] < b[0] ? -1 : 1)){ cacheDay(day, null); const cuts = [];
  for (const ci of cis){ const C = L.CTX[ci], di = L.DAYS[C.t].findIndex(x => x.day === day); nDay++;
    for (const trk of ['kr20', 'kr5']){ const d = dayD(C.t, di), q0 = process.hrtime.bigint(), G = run(d, d.lastTrade + 3600, trk); tMs += Number(process.hrtime.bigint() - q0) / 1e6; tN++;
      if (!G || G.out || G.rules.some(z => z.why)){ fail(`${C.t} ${day} ${trk}: 화면이 판정하지 않음(${G && G.rules[0].why})`); continue; }
      for (const z of G.rules){ const r = RULES[SX[trk + '|' + z.x[0]]], s = S[SX[r.id]], hz = z.x[1], dl = trk === 'kr20' ? 20 : 5; nCmp++;
        const labT = (r.lab.get(ci) || []).map(i => ({ i, ts: L.bars[i].ts, m: L.bars[i].m })), naT = new Set(z.na.map(e => e.ts)), hasTA = /TA5/.test(z.x[0]) || r.lim;
        const pg = z.evs.concat(z.late).map(e => e.ts).sort((a, b) => a - b), inNa = ts => [...naT].some(x => x <= ts && ts - x <= 1800 || x === ts);
        s.late += z.late.length; if (hasTA) s.naTA += naT.size; else if (naT.size){ s.naTH += naT.size; fail(`${C.t} ${day} ${r.id}: 자료가 다 있는데 판정 불가`); }
        const want = labT.map(e => e.ts); if (!hasTA && JSON.stringify(want) !== JSON.stringify(pg)) if (tie(C.t, di, want.filter(x => !pg.includes(x)).concat(pg.filter(x => !want.includes(x))), z.x[0])) ties++; else fail(`${C.t} ${day} ${r.id}: 실험실 ${want.length}건 ≠ 화면 ${pg.length}건`);
        if (hasTA){ for (const ts of want) if (!pg.includes(ts) && !inNa(ts) && !pg.some(x => x > ts && x - ts <= 1800)) fail(`${C.t} ${day} ${r.id} ${ts}: 실험실 사건을 화면이 '없음'으로 봄`);   // 거래대금 급가속은 5일치 자료로 못 봄 → 판정 불가여야지 '없음'이면 안 된다
          for (const ts of pg) if (!want.includes(ts) && !want.some(x => x < ts && ts - x <= 5400)) fail(`${C.t} ${day} ${r.id} ${ts}: 실험실에 없는 화면 사건`); }
        for (const e of z.evs) if (e.m + 5 + dl + (hz || 5) > 900) fail(`${r.id}: 측정 밖 시간대가 신호로`);
        for (const e of labT){ const og = L.OG[e.i * 12 + (trk === 'kr20' ? 0 : 6) + HMX[hz]], late = e.m + 5 + dl + (hz || 5) > 900; if (!r.lim && og === og && late) fail(`${C.t} ${day} ${r.id}: 성적이 있는 봉을 측정 밖으로 봄`); }
        s.ev += z.evs.length;
        /* 성적 재현 — 화면 사건 봉의 실험실 진입 결과 */
        const per = C.per === 0 ? 'dev' : C.per === 1 ? 'ind' : null;
        if (per) for (const e of z.evs){ const lb = (L.barAt || (L.barAt = new Map(L.bars.map((b, i) => [b.ci + '|' + b.ts, i])))).get(ci + '|' + e.ts); if (lb == null){ fail(`${r.id}: 실험실에 없는 봉`); continue; }
          if (r.lim){ const pl = L.plan(lb, 0, 6); planN++; const pp = P.runInPage(`(() => { const R = idMtf(__d, __now).tf[5].filter(r => r.done); return idKs5Plan(R, R.findIndex(r => r.ts === ${e.ts}), ${L.bars[lb].atr}); })()`);
              if (!pl){ if (!['skip', 'pre'].includes(pp.st)) fail(`${C.t} ${day} 지정가: 실험실 해당 없음 ≠ 화면 ${pp.st}`); continue; }
              const f = pl.fill >= 0 && pl.fill < 12; if (Math.abs(pl.L - pp.px) > 1e-6 || Math.abs(pl.inv - pp.inv) > 1e-6 || f !== (pp.st === 'fill')) fail(`${C.t} ${day} 지정가 ${pl.L}/${pl.fill} ≠ 화면 ${pp.px}/${pp.st}`);
              if (f){ const E = L.exitOf(pl, 3, 0); if (E){ s[per][0]++; if (E.g > 0) s[per][1]++; if (E.nt > 0) s[per][2]++; } } }
          else { const o = lb * 12 + (trk === 'kr20' ? 0 : 6) + HMX[hz], g = L.OG[o]; if (g === g){ s[per][0]++; if (g > 0) s[per][1]++; if (L.ON[o] > 0) s[per][2]++; } } } }
      /* 겹침 — 대표 신호는 30분에 하나 · 전체 사건이 빠짐없이 한 묶음에만 */
      const all = G.rules.reduce((a, z) => a + z.evs.length, 0), inCl = G.cl.reduce((a, c) => a + 1 + c.more.length, 0); if (all !== inCl) fail(`${C.t} ${day} ${trk}: 묶음 ${inCl} ≠ 사건 ${all}`);
      G.cl.forEach((c, j) => { if (j && c.ts - G.cl[j - 1].ts <= 1800) fail('대표 신호가 30분 안에 겹침'); }); dupN += all - G.cl.length;
      if (all && cuts.length < 2) cuts.push([ci, di, trk, G]); } }
  /* 4) 하루를 중간에서 자르기(그 시각 화면) — 진행 중 봉은 값이 크게 튀게 만들어 붙인다 */
  for (const [ci, di, trk, G] of cuts) for (const kk of [0.35, 0.6, 0.85]){ const td = L.DAYS[L.CTX[ci].t][di].bars, k = Math.floor(td.length * kk), upTo = td[k][0], live = [upTo, td[k][1], td[k][1] * 1.09, td[k][1], td[k][1] * 1.09, td[k][5] * 50]; cacheDay(day, upTo);
    const d = dayD(L.CTX[ci].t, di, upTo, live), Q = run(d, upTo + 100, trk); cutN++;
    const want = { rules: G.rules.map(z => ({ evs: z.evs.filter(e => e.ts + 300 <= upTo) })) }; if (flat(want) !== flat(Q)) fail(`${L.CTX[ci].t} ${day} ${trk} ${new Date((upTo + 32400) * 1000).toISOString().slice(11, 16)}: 자른 화면 ≠ 하루 전체`); }
  if (cuts.length) cacheDay(day, null); }
console.log(`${bad ? '❌' : '✅'} 봉 대조 — 종목·날 ${nDay} · 규칙 칸 ${nCmp} · 화면 사건 ${S.reduce((a, s) => a + s.ev, 0)}건(겹쳐서 대표 뒤로 묶인 것 ${dupN}) · 지정가 계획 ${planN}건 · 중간 자르기 ${cutN}회 · 불일치 ${bad} · 동률(값이 같아 끝자리 반올림으로 갈림) ${ties} · 화면 계산 평균 ${(tMs / tN).toFixed(1)}ms`);
if (ARG.includes('--stats')){ console.log('트랙 | 규칙 | 독립 결과 파일 n/승률/비용 뒤 | 화면 재현 n/승률/비용 뒤 | 개발 파일 n/승률 | 화면 재현 | 판정 불가 봉 | 측정 밖');
  const f = a => a[0] ? `${a[0]}/${(a[1] / a[0] * 100).toFixed(2)}/${(a[2] / a[0] * 100).toFixed(2)}` : '0';
  RULES.forEach((r, j) => console.log([r.trk, r.x[0], r.x[2].slice(0, 3).join('/'), f(S[j].ind), r.x[3].slice(0, 2).join('/'), f(S[j].dev), S[j].naTA + S[j].naTH, S[j].late].join(' | '))); }
process.exit(bad ? 1 : 0);
