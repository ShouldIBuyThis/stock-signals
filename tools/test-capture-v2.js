#!/usr/bin/env node
/* 📷 캡처 분석 v2 정확도 시험 — 실제 증권사 캡처(이 저장소에 올리지 않는다) + 같은 시각의 정답 5분봉(backtest/capture-fixtures, CI 수집)
 *
 *   node tools/test-capture-v2.js --img <캡처.rgba> [--fixture backtest/capture-fixtures/053800.KQ_….json] [--t 053800.KQ]
 *        [--at 12:17] [--delay 20] [--variant orig|invert|half|crop]
 *
 * <캡처.rgba> = 앞 8바이트(가로·세로 uint32 LE) + RGBA 픽셀. 캡처 이미지는 개인 화면이라 저장소·사이트에 넣지 않고, 시험하는 사람의 기기에만 둔다.
 *   만들기 예: python3 -c "from PIL import Image;import struct,sys;i=Image.open(sys.argv[1]).convert('RGBA');open(sys.argv[2],'wb').write(struct.pack('<II',*i.size)+i.tobytes())" 캡처.jpg 캡처.rgba
 * 재현: '캡처 시각(--at)에 사이트가 받았을 지연 시세' = 정답 5분봉 중 (캡처 시각 − 지연 분) 이전에 끝난 봉만. 나머지 봉이 캡처로 새로 읽어야 할 정답이다.
 * variant(실제 캡처를 바꾼 것 — 실제 캡처 시험을 대신하지 않는다): invert = 밝기 뒤집기(밝은 화면 대용) · half = 가로세로 절반(작은 화면 대용) · crop = 왼쪽 40% 잘라냄(확대 대용)
 * 출력은 요약만(봉별 표는 새 봉만).
 */
'use strict';
const fs = require('fs'), path = require('path'), vm = require('vm');
const H = require('./_harness');
const arg = k => { const i = process.argv.indexOf('--' + k); return i > 0 ? process.argv[i + 1] : null; };
const img = arg('img');
if (!img || !fs.existsSync(img)){ console.log('실제 캡처(--img)가 없어 건너뜀 — 캡처 이미지는 저장소에 두지 않는다'); process.exit(0); }
const T = arg('t') || '053800.KQ';
const fxDir = path.join(__dirname, '..', 'backtest', 'capture-fixtures');
const fxPath = arg('fixture') || path.join(fxDir, fs.readdirSync(fxDir).filter(f => f.startsWith(T + '_')).sort().pop());
const FX = JSON.parse(fs.readFileSync(fxPath, 'utf8'))[T];
const OFF = FX.bars[0][6] || 32400, day = new Date((FX.bars[FX.bars.length - 1][0] + OFF) * 1000).toISOString().slice(0, 10);
const atHM = (arg('at') || '12:17').split(':').map(Number), delay = +(arg('delay') || 20);
const dayStart = Date.parse(day + 'T00:00:00Z') / 1000 - OFF, nowReal = dayStart + (atHM[0] * 60 + atHM[1]) * 60;
const cutEnd = nowReal - delay * 60;   // 이 시각까지 끝난 봉만 지연 시세로 보인다
const allBars = FX.bars.filter(b => !(b[0] >= dayStart + 15 * 3600 && b[0] < dayStart + 15.5 * 3600 && b[5] === 0));   // 국장 15:00 공식 종가 점 제외(장중 재현)
const seen = allBars.filter(b => b[0] + 300 <= cutEnd).map(b => b.slice(0, 6));
const daily = FX.daily, prevDay = Object.keys(daily).filter(k => k < day).sort().pop();
const d = { t: T, tz: FX.tz || 'Asia/Seoul', gmtoffset: OFF, reg: { start: dayStart + 9 * 3600, end: dayStart + 15.5 * 3600 },
  lastTrade: cutEnd, price: seen[seen.length - 1][4], prevClose: daily[prevDay], fetchedAt: nowReal, bars: seen };

/* 픽셀 + 바꾸기 */
const buf = fs.readFileSync(img); let W = buf.readUInt32LE(0), Hh = buf.readUInt32LE(4); let px = new Uint8ClampedArray(buf.buffer.slice(buf.byteOffset + 8, buf.byteOffset + 8 + W * Hh * 4));
const variant = arg('variant') || 'orig';
if (variant === 'invert'){   // 밝기만 뒤집고 색상은 유지(HSL L → 1−L)
  for (let j = 0; j < px.length; j += 4){ const r = px[j], g = px[j + 1], b = px[j + 2], mx = Math.max(r, g, b), mn = Math.min(r, g, b), sh = 255 - mx - mn; px[j] = r + sh; px[j + 1] = g + sh; px[j + 2] = b + sh; }
} else if (variant === 'half'){
  const W2 = W >> 1, H2 = Hh >> 1, q = new Uint8ClampedArray(W2 * H2 * 4);
  for (let y = 0; y < H2; y++) for (let x = 0; x < W2; x++) for (let c = 0; c < 4; c++){ let s = 0; for (let dy = 0; dy < 2; dy++) for (let dx = 0; dx < 2; dx++) s += px[((2 * y + dy) * W + 2 * x + dx) * 4 + c]; q[(y * W2 + x) * 4 + c] = s / 4; }
  px = q; W = W2; Hh = H2;
} else if (variant === 'crop'){
  const x0 = Math.round(W * 0.4), W2 = W - x0, q = new Uint8ClampedArray(W2 * Hh * 4);
  for (let y = 0; y < Hh; y++) q.set(px.subarray((y * W + x0) * 4, (y * W + W) * 4), y * W2 * 4);
  px = q; W = W2;
}

/* 페이지(evaluate·idMtf 등 실제 함수) + capture.js를 같은 컨텍스트에 */
const ctx = H.loadPage();
ctx.performance = { now: () => Number(process.hrtime.bigint()) / 1e6 };
vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'capture.js'), 'utf8'), ctx, { filename: 'capture.js' });
const CX = ctx.CAPX._test;
const t0 = ctx.performance.now();
const R = CX.readChart({ W, H: Hh, px });
const tRead = ctx.performance.now() - t0;
if (R.fail){ console.log(`[${variant}] 판독 실패: ${R.fail} (${Math.round(tRead)}ms)`); process.exit(2); }
const out = CX.run({ t: T, name: '', c: process.argv.includes('--nodata') ? null : { at: nowReal, d }, hm: arg('hm') || '', nowReal }, R);   // --nodata = 지연 시세를 못 받은 경우(C단계)
const tAll = ctx.performance.now() - t0;
if (!out.ok){ console.log(`[${variant}] 분석 거부: ${out.msg}`); process.exit(2); }
const I = out.info, F = I.F;
const tick = p => p < 200000 ? 100 : p < 500000 ? 500 : 1000;
console.log(`[${variant}] ${W}×${Hh} · 봉 ${R.nBars}/${R.nSlots}칸(흐린 ${R.nWeak}) · 간격 ${R.spacing.toFixed(3)}px · 몸통 ${R.bodyW}px · 창 ${R.panes} · 거래량 ${R.vol ? '읽음' : '못 찾음'} · 격자선 ${R.grid ? R.grid.ys.length : 0} · 축 끝 ${R.plotRight} · 색 상자 ${R.tags.length}`);
console.log(`  단계 ${out.tier}${I.why.length ? ' — ' + I.why.join(' / ') : ''}`);
console.log(`  지연 시세 재현: ${atHM.join(':')} 분석 · ${delay}분 지연 → 확정봉 ${seen.length}개(마지막 ${new Date((seen[seen.length - 1][0] + OFF) * 1000).toISOString().slice(11, 16)} 시작)`);
if (F) console.log(`  맞춤: 연속 ${F.n}봉(캡처 ${F.k0 + 1}~${F.k1 + 1}칸) · 오차 ±${Math.round(F.rms)}원(${(F.ticks || 0).toFixed(2)}틱 · 고저폭의 ${Math.round(F.err * 100)}%) · 색 일치 ${F.dir == null ? '-' : Math.round(F.dir * 100) + '%'} · 1px=${Math.abs(F.b).toFixed(1)}원${I.snap ? ` · 격자 보정 ${I.snap.nice}원/칸(보정 전 ±${Math.round(F.rms0)})` : ''}${I.F2 ? ` · 모호(다른 정렬 ${I.F2.n}봉)` : ''}`);
/* 정답 대조: 캡처 칸 → 시각(맞춘 정렬) → 정답 봉. 지연 시세에 이미 있던 칸(맞춤에 쓰인 칸)과 새 칸을 나눠 센다 */
if (F){
  const A0 = ctx.idMtf(d, nowReal), Y = A0.tf[5].filter(r => r.done), lastY = Y[Y.length - 1];
  const truth = new Map(allBars.map(b => [b[0], b]));
  const rows = [], errs = { old: [], new: [] };
  for (let k = F.k0; k < R.bars.length; k++){
    const x = R.bars[k]; if (!x) continue;
    const j = k + F.s, ts = j < Y.length ? Y[j].ts : lastY.ts + 300 * (j - (Y.length - 1)), tb = truth.get(ts); if (!tb) continue;
    const p = y => F.a + F.b * y, tk = tick(tb[4]);
    const o = p(x.up ? x.yb : x.yt), c = p(x.up ? x.yt : x.yb), h = p(x.yh), l = p(x.yl);
    const e = [o - tb[1], h - tb[2], l - tb[3], c - tb[4]].map(v => Math.abs(v) / tk), up = tb[4] > tb[1] ? true : tb[4] < tb[1] ? false : null;
    const isNew = ts > lastY.ts, live = k === R.bars.length - 1;   // 마지막 칸 = 캡처 때 진행 중이던 봉(정답은 끝난 봉이라 고가·저가·종가가 다를 수 있다 → 따로)
    if (!live) (isNew ? errs.new : errs.old).push({ e, dirOK: up == null || up === x.up });
    if (isNew) rows.push(`${new Date((ts + OFF) * 1000).toISOString().slice(11, 16)} 읽음 ${[o, h, l, c].map(v => Math.round(v / tk) * tk).join('/')} · 정답 ${tb.slice(1, 5).join('/')} · 오차(틱) ${e.map(v => v.toFixed(1)).join('/')}${x.weak ? ' · 흐림' : ''}${up != null && up !== x.up ? ' · 색 불일치' : ''}${live ? ' · 캡처 때 진행 중(집계 제외)' : ''}`);
  }
  const summ = a => { if (!a.length) return '없음'; const all = a.flatMap(z => z.e).sort((x, y) => x - y), mean = all.reduce((s, v) => s + v, 0) / all.length;
    return `${a.length}봉 · 평균 ${mean.toFixed(2)}틱 · 중앙 ${all[all.length >> 1].toFixed(2)} · 90% ${all[Math.floor(all.length * 0.9)].toFixed(2)} · 최대 ${all[all.length - 1].toFixed(2)} · 1틱 이내 ${Math.round(all.filter(v => v <= 1.0001).length / all.length * 100)}% · 색 ${a.filter(z => z.dirOK).length}/${a.length}`; };
  console.log(`  정답 대조(시·고·저·종 각각, 1틱=${tick(lastY.c)}원) — 맞춤 구간: ${summ(errs.old)}`);
  console.log(`  정답 대조 — 지연 시세 뒤 새 확정 칸: ${summ(errs.new)}`);
  rows.slice(-8).forEach(r => console.log('    ' + r));
}
if (out.tier === 'A') console.log(`  새로 이어 붙인 확정봉 ${I.NEW.length}개 · 거래량 ${I.volOK ? `확인(맞춤 오차 ${Math.round(I.vErr * 100)}%)` : `미확인${I.vErr != null ? `(맞춤 오차 ${Math.round(I.vErr * 100)}%)` : ''}`} · 판정 ${I.st0}→${I.st1}${I.st1 !== I.st1h ? '/' + I.st1h : ''} · 연구 신호 ${I.rsigGate ? '미확인: ' + I.rsigGate : '표시'}${I.tagPrice != null ? ` · 화면 현재가 표시 ≈ ${I.tagPrice}` : ''}`);
const Q = I.Q;
if (Q) console.log(`  흐름: ${Q.trend} · ${Q.phase}${Q.pct != null ? ` ${Math.round(Q.pct * 100)}%` : ''} · 지지 ${Q.sup ? Math.round(Q.sup.p) : '-'} · 저항 ${Q.res ? Math.round(Q.res.p) : '-'} · 거래량 ${Q.vr == null ? '-' : Q.vr.toFixed(2)}${Q.vrEst ? '(막대)' : ''} · RSI ${Q.ind.rsi == null ? '-' : Q.ind.rsi.toFixed(1)} · 스토캐스틱 ${Q.ind.st ? Q.ind.st.k.toFixed(1) + '/' + Q.ind.st.d.toFixed(1) : '-'} · MACD ${Q.ind.md ? Q.ind.md.m.toFixed(0) : '-'}`);
/* 화면에 적힌 지표값과 비교용: 캡처 전체 칸(시간외 포함 · 진행 중 봉 포함)을 세로 위치로 계산한 RSI·스토캐스틱(축 배율과 무관) */
{ const cb = R.bars.filter(Boolean).map(x => ({ o: -(x.up ? x.yb : x.yt), h: -x.yh, l: -x.yl, c: -(x.up ? x.yt : x.yb), v: null })), q = CX.qual(cb, false);
  const qp = F ? CX.qual(R.bars.filter(Boolean).map(x => ({ o: F.a + F.b * (x.up ? x.yb : x.yt), h: F.a + F.b * x.yh, l: F.a + F.b * x.yl, c: F.a + F.b * (x.up ? x.yt : x.yb) })), true) : null;
  if (q) console.log(`  캡처 전체 칸 기준(화면 지표와 비교용): RSI ${q.ind.rsi == null ? '-' : q.ind.rsi.toFixed(2)} · 스토캐스틱 %K ${q.ind.st ? q.ind.st.k.toFixed(2) : '-'} · %D ${q.ind.st ? q.ind.st.d.toFixed(2) : '-'}${qp && qp.ind.md ? ` · MACD ${qp.ind.md.m.toFixed(0)}(시그널 ${qp.ind.md.s.toFixed(0)})` : ''}${arg('screen') ? ` · 화면 표시 ${arg('screen')}` : ''}`); }
/* 화면 문자열이 만들어지는지(초보·전문가) */
for (const m of ['easy', 'pro']){ const h = out.o.head(m); if (!/cap-card/.test(h) || /undefined|NaN/.test(h)) { console.log(`  ✗ ${m} 화면 문자열 이상: ${(h.match(/.{0,40}(undefined|NaN).{0,40}/) || [''])[0]}`); process.exitCode = 1; } }
/* 요약 줄 = 아래 장중 화면(idRender와 같은 idSig55 · kr5) — 새 봉에서 난 55%↑ 연구 신호가 요약에도 같은 시각으로 보이는지(2026-12-18 어긋남 수정 대조) */
if (out.tier === 'A' && out.o.c){
  ctx.__o = out.o;
  const G = vm.runInContext(`(() => { const o = __o, d = o.c.d, t = o.t, now = o.now, A = idMtf(d, now), S0 = idStarEvents({ ...d, w52lo: idW52Lo(t) }, now), TRS = idTrialStars(t, A, S0);
    return idSig55(t, d, A, { stars0: S0, SV: TRS ? TRS.stars : S0, hid: TRS ? TRS.hid : [], TRB: idTrialRb(t, d, A), trk: A.kr ? "kr5" : "us0", gate: o.rsigGate }); })()`, ctx);
  const nb = new Set(I.NEW.map(b => b.ts)), rsNew = G.rs.filter(r => nb.has(r.ts));
  for (const m of ['easy', 'pro']){ const h = out.o.head(m, G), line = (h.match(/새 봉의 55% 이상 신호:[\s\S]*?⚠️ 하락 주의/) || [''])[0];
    const bad = !line || rsNew.some(r => !line.includes(r.at) || !line.includes(r.nm)) || (rsNew.length > 0 && /55% 이상 연구 신호 없음/.test(line)) || G.rs.some(r => r.trk !== G.trk);
    if (bad){ console.log(`  ✗ ${m} 요약 줄 ≠ 장중 화면: 새 봉 연구 신호 ${rsNew.map(r => r.at + ' ' + r.nm).join(', ') || '없음'} · 줄 ${line.replace(/<[^>]+>/g, '').slice(0, 120)}`); process.exitCode = 1; } }
  console.log(`  요약 줄 = 장중 화면(${G.trk}): 새 봉 55%↑ 연구 신호 ${rsNew.length}건${rsNew.length ? '(' + rsNew.map(r => r.at + ' ' + r.nm + ' ' + r.hit + '%').join(', ') + ')' : ''} · 앞 구간 ${G.rs.length - rsNew.length}건 · 게이트 ${out.o.rsigGate ? '미확인' : '열림'}`);
}
console.log(`  시간: 판독 ${Math.round(tRead)}ms · 맞춤·분석 포함 ${Math.round(tAll)}ms (node · 이미지 해독 제외)`);
