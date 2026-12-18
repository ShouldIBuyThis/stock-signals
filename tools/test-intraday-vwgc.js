#!/usr/bin/env node
/**
 * ⤴️ VWAP 아래 선반등(§22 · 원호스트 허락 2026-12-18) 대조 시험
 *
 * 1) index.html `const ID_VWGC = ...;` 한 줄 = tools/intraday-vwgc-gen.js 출력(글자까지 · 손으로 옮겨 적지 않음)
 * 2) 사건 정의 — 연구 실험실(tools/intraday-v3-lab.js --v31 --vwgc --gcdump)을 캡처 정답 자료(backtest/capture-fixtures *_1317)로 돌린
 *    골든크로스 사건 원값과 화면 idRsigEv().gc가 마지막 거래일 봉마다 같은지(시각·VWAP·15분 지지·저점·기울기·여유·고가 거리·CHOP·거래량·일봉 추세)
 * 3) 트랙별 표시 — idSig55: kr20 = 선정 조합 사건만 · kr5 = 선정 조합 · us0 = 표시 없음 · 30분 안 연속은 첫 번째만 · 기본 목록 55% 미만 0
 *    전체 조회 창 계산(from)도 하루 전체 계산과 같은지(봉마다)
 * 4) 2026-12-18 사례(안랩·예스티·하나마이크론) 요약 — 트랙별로 표시되는 시각
 * 사용: node tools/test-intraday-vwgc.js   (요약만 · 실패 있으면 종료 코드 1)
 */
'use strict';
const fs = require('fs'), os = require('os'), path = require('path'), cp = require('child_process'), H = require('./_harness');
let fail = 0; const ok = (c, m) => { if (!c){ fail++; if (fail <= 15) console.log('❌ ' + m); } };

/* 1) 상수 = 생성기 출력 */
const line = require('./intraday-vwgc-gen').line();
const have = H.src().split('\n').find(l => l.startsWith('const ID_VWGC = '));
ok(have === line, '[1] index.html ID_VWGC ≠ tools/intraday-vwgc-gen.js 출력');
console.log(`[1] ID_VWGC = 생성기 출력 ${have === line ? '✅' : '❌'} · 트랙 ${Object.keys(JSON.parse(line.slice(16, -1)).tr).join('·') || '없음'}`);

/* 자료 — test-intraday-55.js와 같은 정규장 봉 */
const SETS = [];
for (const f of fs.readdirSync('backtest/capture-fixtures').filter(f => /_1317\.json$/.test(f)).sort()){
  const [T] = f.split('_'), FX = JSON.parse(fs.readFileSync('backtest/capture-fixtures/' + f, 'utf8'))[T], OFF = FX.bars[0][6] || 32400;
  const mOf = ts => ((ts + OFF) % 86400) / 60;
  const B7 = FX.bars.filter(b => mOf(b[0]) >= 540 && mOf(b[0]) < 930 && !(mOf(b[0]) >= 900 && b[5] === 0));
  SETS.push({ T, off: OFF, B7, B: B7.map(b => b.slice(0, 6)) });
}

/* 2) 연구 실험실 사건 원값 */
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'vwgc-')), fx = path.join(tmp, 'fx.json'), dump = path.join(tmp, 'gc.json');
fs.writeFileSync(fx, JSON.stringify(Object.fromEntries(SETS.map(S => [S.T, { bars: S.B7 }]))));
cp.execFileSync('node', ['--max-old-space-size=4000', 'tools/intraday-v3-lab.js', '--v31', '--vwgc', path.join(tmp, 'w.json'), '--gcdump', dump,
  '--new', fx, '--fresh', fx, '--newend', '2026-12-18', '--out', path.join(tmp, 'v.json')], { stdio: ['ignore', 'ignore', 'ignore'] });
const LAB = JSON.parse(fs.readFileSync(dump, 'utf8'));
fs.rmSync(tmp, { recursive: true, force: true });

/* 화면 */
const raw = JSON.parse(fs.readFileSync('signals.json', 'utf8'));
const P = H.loadPage({}); P.raw = raw; P.runInPage('state.data = normalize(raw);');
const near = (a, b) => (a == null && b == null) || (a != null && b != null && Math.abs(a - b) <= 1e-9 * Math.max(1, Math.abs(a)));
const KEYS = ['c', 'vw', 'below', 'held', 'hl', 'sl20', 'room', 'resP', 'dUp', 'chop', 'vtr'];
let nCmp = 0, nVals = 0;
for (const S of SETS){
  const dOf = ts => new Date((ts + S.off) * 1000).toISOString().slice(0, 10), last = dOf(S.B[S.B.length - 1][0]);
  const dayStart = Date.parse(last + 'T00:00:00Z') / 1000 - S.off, pc = S.B.filter(b => dOf(b[0]) < last).pop();
  const now = S.B[S.B.length - 1][0] + 360, d = { t: S.T, tz: 'Asia/Seoul', gmtoffset: S.off, reg: { start: dayStart + 540 * 60, end: dayStart + 930 * 60 }, lastTrade: now - 30, price: S.B[S.B.length - 1][4], prevClose: pc[4], fetchedAt: now - 20, bars: S.B };
  P.__d = d;
  const scr = P.runInPage('(() => { const E = idRsigEv(__d.t, __d); return E ? E.gc : null; })()');
  if (!scr){ console.log(`  ${S.T}: 관심종목 아님 — 화면 계산 없음(대조 생략)`); continue; }
  const lab = LAB.filter(g => g.t === S.T && g.day === last);
  ok(scr.length === lab.length, `[2] ${S.T} ${last}: 사건 수 화면 ${scr.length} ≠ 연구 ${lab.length} (화면 ${scr.map(g => g.m).join(',')} / 연구 ${lab.map(g => g.m).join(',')})`);
  for (const g of lab){
    const s = scr.find(x => x.ts === g.ts); nCmp++;
    if (!s){ ok(false, `[2] ${S.T} ${g.m}분 사건이 화면에 없음`); continue; }
    for (const k of KEYS){ nVals++; ok(near(s[k], g[k]), `[2] ${S.T} ${g.m}분 ${k}: 화면 ${s[k]} ≠ 연구 ${g[k]}`); }
  }
}
console.log(`[2] 연구 실험실 ↔ 화면 사건 ${nCmp}건 · 값 ${nVals}개 대조 ${fail ? '❌' : '✅'}`);

/* 3) 트랙별 표시 + 창 계산 = 하루 전체 */
const VW = JSON.parse(line.slice(16, -1)), F = {
  G1: g => g.below, S: g => g.held, D: g => g.dUp === true, HL: g => g.hl, V: g => g.vtr != null && g.vtr >= 1, SL: g => g.sl20,
  NC: g => g.chop != null && g.chop <= 61.8, RM: g => g.room != null && g.room >= 0.5, RS: g => g.resP != null && g.resP >= 1.0 };
const expect = (lab, trk) => { const x = VW.tr[trk]; if (!x) return []; const out = []; let p = null;
  for (const g of lab){ if (!x.parts.every(k => F[k](g))) continue; if (p == null || g.ts - p > 1800) out.push(g.ts); p = g.ts; } return out; };
const CASE = [];
let nWin = 0, nHtml = 0;
for (const S of SETS){
  const dOf = ts => new Date((ts + S.off) * 1000).toISOString().slice(0, 10), last = dOf(S.B[S.B.length - 1][0]);
  const dayStart = Date.parse(last + 'T00:00:00Z') / 1000 - S.off, pc = S.B.filter(b => dOf(b[0]) < last).pop(), today = S.B.filter(b => dOf(b[0]) === last);
  const lab = LAB.filter(g => g.t === S.T && g.day === last).sort((a, b) => a.ts - b.ts);
  for (let k = 7; k < today.length; k++){
    const nowK = today[k][0] + 360, bars = S.B.filter(b => b[0] <= today[k][0]);
    P.__d = { t: S.T, tz: 'Asia/Seoul', gmtoffset: S.off, reg: { start: dayStart + 540 * 60, end: dayStart + 930 * 60 }, lastTrade: nowK - 30, price: bars[bars.length - 1][4], prevClose: pc[4], fetchedAt: nowK - 20, bars };
    P.__now = nowK;
    const r = P.runInPage(`(() => { const d = __d, now = __now, A = idMtf(d, now), out = {};
      const D5 = A.tf[5].filter(r => r.done && r.day === A.lastDay), from = D5[Math.max(0, D5.length - ID_SCAN_BARS)].ts;
      for (const trk of ["kr20", "kr5", "us0"]){
        const G = idSig55(d.t, d, A, { stars0: [], SV: [], hid: [], TRB: null, trk }), Gw = idSig55(d.t, d, A, { stars0: [], SV: [], hid: [], TRB: null, trk, from });
        const v = G.rs.filter(r => r.key === "vwgc"), vw = Gw.rs.filter(r => r.key === "vwgc");
        out[trk] = { ts: v.map(r => r.ts), win: vw.map(r => r.ts), full: v.filter(r => r.ts >= from).map(r => r.ts), low: G.rs.filter(r => !(r.hit >= 55 && r.n >= 15)).length,
          html: v.length ? idSig55Lines(G, false).join("") + idSig55Lines(G, true).join("") : "" };
      }
      return out; })()`);
    const upto = lab.filter(g => g.ts + 300 <= today[k][0] + 300);
    for (const trk of ['kr20', 'kr5', 'us0']){
      const exp = expect(upto, trk);
      ok(JSON.stringify(r[trk].ts) === JSON.stringify(exp), `[3] ${S.T} 봉 ${k} ${trk}: 화면 ${r[trk].ts} ≠ 연구 정의 ${exp}`);
      ok(JSON.stringify(r[trk].win) === JSON.stringify(r[trk].full), `[3] ${S.T} 봉 ${k} ${trk}: 창 계산 ${r[trk].win} ≠ 하루 전체 ${r[trk].full}`);
      ok(r[trk].low === 0, `[3] ${S.T} 봉 ${k} ${trk}: 기본 목록에 55% 미만 ${r[trk].low}개`);
      nWin++;
      if (r[trk].html){ nHtml++; ok(/통계 검증 <b>미통과<\/b>/.test(r[trk].html) && /비용 뒤 평균 손익/.test(r[trk].html) && /진입 근거/.test(r[trk].html), `[3] ${S.T} ${trk}: 표시에 검증 여부·비용 뒤·근거 없음`); }
    }
    if (k === today.length - 1) CASE.push({ T: S.T, last, lab, r });
  }
}
console.log(`[3] 트랙별 표시·창 계산 ${nWin}회 대조 · 표시 문구(검증 여부·비용 뒤·진입 근거) ${nHtml}회 · 미장(us0) 표시 ${VW.tr.us0 ? '있음' : '없음(통과 조합 없음)'} ${fail ? '❌' : '✅'}`);

/* 4) 사례 요약 */
const hm = m => String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0');
console.log('[4] 마지막 거래일 골든크로스(봉 끝 시각) — 조건 · 트랙별 표시');
for (const c of CASE){
  const at = ts => { const g = c.lab.find(x => x.ts === ts); return g ? hm(g.m + 5) : '?'; };
  console.log(`  ${c.T} ${c.last}: 골든크로스 ${c.lab.length}건 ${c.lab.map(g => `${hm(g.m + 5)}[${Object.keys(F).filter(k => F[k](g)).join(',')}]`).join(' ') || '없음'}`
    + ` → kr20 ${c.r.kr20.ts.map(at).join('·') || '없음'} · kr5 ${c.r.kr5.ts.map(at).join('·') || '없음'} · us0 ${c.r.us0.ts.length || '없음'}`);
}
console.log(fail ? `❌ 실패 ${fail}건` : '✅ VWAP 아래 선반등 — 상수 = 생성기 · 화면 사건 = 연구 정의 · 트랙 분리 · 창 계산 일치 · 55% 미만 0');
process.exit(fail ? 1 : 0);
