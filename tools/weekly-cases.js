#!/usr/bin/env node
/* 주간 브리핑 — '모의주문 연구 사례'(읽기 전용).
 *
 * 최근 60거래일 원장에 실제로 켜졌던 매수신호에, 모의주문봇 BETA와 똑같은 규칙으로 지정가 주문을 냈다면 어떻게 됐을지를 실제 일봉으로 채점한다.
 *   · 신호 = index.html의 evaluate() 그대로(histStocks). 등급 5가 새로 켜진 날만, 실적 영향권은 뺀다.
 *   · 채점기·가격 계산·비용 = paper-ui.js의 score()·_fill()·costOf() 그대로. 여기서 다시 짜지 않는다.
 *   · 규칙은 하나로 고정: 종가에서 변동폭(ATR 14일)의 절반 아래에 지정가, 다음 거래일 하루만 유효, 익절·손절은 변동폭 기준, 최대 20거래일.
 *   · 대표 사례는 결과 종류마다 '가장 최근 주문' 하나. 잘된 것을 골라 넣지 않는다. 전체 건수와 비율을 같이 적는다.
 *   · bal = 손절 뒤 20거래일이 지난 주문을 반등·비슷·추가 하락으로 나눈 건수와 사례(tools/weekly-stops.js).
 * 실제 주문도, 로봇의 전진 기록도 아니다. 검증을 통과한 가격이 아니다(docs/2026-12-31-paper-order-result.md).
 * 사용: node tools/weekly-cases.js --asof 2026-12-31 [--signals signals.json] [--out cases.json] */
const fs = require("fs"), path = require("path");
const arg = k => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : null; };
const sf = path.resolve(arg("--signals") || path.join(__dirname, "..", "signals.json")), out = arg("--out") && path.resolve(arg("--out")), asof = arg("--asof") || "9999";
process.chdir(path.join(__dirname, ".."));
const H = require("./_harness"), c = H.loadPage({ patch: [] });
c.raw = JSON.parse(fs.readFileSync(sf, "utf8")); c.asof = asof;
c.runInPage("state.data = normalize(raw); if (!state.overrides) state.overrides = {};");
c.runInPage(fs.readFileSync("paper-ui.js", "utf8"));
const R = JSON.parse(c.runInPage(`(() => {
  const P = window.PAPER, VALID = 1, HOLD = 20, WON = 5e6, L = [];
  const fx = d => (typeof fxAt === "function" && (fxAt(d) || {}).r) || null;
  allStocks().forEach(s => {
    if (s._benchmark || s._hk || !Array.isArray(s.ohlc60)) return;
    const D = s.ohlc60.filter(r => r && r[4] > 0 && r[0] <= asof), hs = histStocks(s); if (!hs || D.length < 25) return;
    const v = P._view(s), bl = earningsWindowsForValidation(s, hs).blocked, at = new Map(D.map((r, i) => [r[0], i]));
    hs.forEach((h, i) => {
      const d = h.last_date, k = at.get(d); if (!i || k == null || k < 3 || k >= D.length - 1 || bl.has(d) || Number(evaluate(h).grade) !== 5 || Number(evaluate(hs[i - 1]).grade) === 5) return;
      if (h.atr_pct == null || Math.abs(D[k][4] / h.price - 1) > .005) return;                          /* 분할 등으로 가격이 다시 매겨진 구간은 뺀다 */
      const atr = h.price * h.atr_pct / 100, buy = P.down(h.price - .5 * atr, v.kr, v.etf), F = P._fill({ atr, kd: v.kd, kr: v.kr, etf: v.etf, V: {} }, "atr", buy); if (!F || !(buy > 0)) return;
      const q = v.kr ? Math.floor(WON / buy) : null, n = q == null ? 100 : q; if (n < 2) return;                 /* 한국은 500만 원어치, 미국은 100주 — 비율을 보려는 것이라 크기는 결과에 영향이 없다 */
      const o = { buy, trig: F.trig, stop: F.stop, t1: F.t1, t2: F.t2, q: n, q1: Math.max(1, Math.floor(n / 2)), tick: P.tickOf(buy, v.kr, v.etf), valid: VALID, hold: HOLD }, B = D.slice(k + 1), r = P.score(o, B), c = P.costOf(v.kd, buy);
      const e = { t: s.ticker, n: s.name || s.ticker, kr: v.kr ? 1 : 0, kd: v.kd, s: d, px: h.price, buy, trig: F.trig, stop: F.stop, t1: F.t1, t2: F.t2, q: n, st: r.st, ev: r.ev, end: r.end, miss: r.miss, amb: r.amb };
      if (r.buy != null) { const last = r.end ? 0 : B[B.length - 1][4], got = (r.in + r.left * last) * (1 - c[1]), paid = r.buy * n * (1 + c[0]); e.r = (got / paid - 1) * 100; const b = r.ev.find(x => x.k === "buy"); e.b = b.d; e.bp = b.px; }
      e.k = k; L.push(e);
    });
  });
  /* 결과 다섯 갈래. 손절 미체결 = 급락해 손절 지정가를 건너뛴 주문(그날 못 팔았거나 나중에 정리) */
  const kind = e => e.st === "none" ? "none" : e.miss ? "miss" : e.ev.some(x => x.k === "t1") ? "part" : e.st === "stop" ? "stop" : e.st === "end" ? "end" : e.st === "hold" ? "hold" : "etc";
  L.forEach(e => { e.kind = kind(e); });
  const done = L.filter(e => e.end), ord = (a, b) => (a.end < b.end ? 1 : a.end > b.end ? -1 : a.s < b.s ? 1 : a.s > b.s ? -1 : a.t < b.t ? -1 : 1), C = {}, r2 = x => Math.round(x * 100) / 100;
  /* fill = 지정가가 체결돼 지금도 들고 있는 주문 · stop = 손절 지정가에 바로 팔린 주문(뒤늦게 팔린 것은 건수에만 넣는다) */
  const PICK = { fill: e => e.kind === "hold", none: e => e.kind === "none", part: e => e.kind === "part" && e.st === "win", stop: e => e.kind === "stop" && e.ev[e.ev.length - 1].k === "stop", miss: e => e.kind === "miss" && e.end };
  Object.keys(PICK).forEach(k => { const e = L.filter(PICK[k]).map(x => Object.assign({}, x, { end: x.end || asof })).sort(ord)[0]; if (!e) return; if (k === "fill") e.open = 1;
    const s = allStocks().find(x => x.ticker === e.t), D = s.ohlc60.filter(r => r && r[4] > 0 && r[0] <= asof), i = k === "fill" ? D.length - 1 : D.findIndex(r => r[0] === e.end); C[k] = Object.assign({}, e, { r: e.r == null ? null : r2(e.r), bars: D.slice(Math.max(0, e.k - 9), Math.min(D.length, i + 3)).map(r => r.slice(0, 5)) }); delete C[k].k; delete C[k].kd; });
  const f = done.filter(e => e.r != null), N = {}; L.forEach(e => { N[e.kind] = (N[e.kind] || 0) + 1; });
  return JSON.stringify({ asof: L.reduce((a, e) => e.s > a ? e.s : a, ""), from: L.reduce((a, e) => e.s < a ? e.s : a, "9999"), n: L.length, done: done.length, days: new Set(L.map(e => e.s)).size, by: N, filled: f.length, win: f.filter(e => e.r > 0).length, avg: f.length ? r2(f.reduce((a, e) => a + e.r, 0) / f.length) : null,
    rule: { below: .5, valid: VALID, hold: HOLD, half: 1 }, stops: L.filter(e => e.kind === "stop").map(e => { const v = e.ev[e.ev.length - 1], c = Object.assign({}, e, { r: r2(e.r) }); delete c.k; delete c.kd; return { t: e.t, s: e.s, end: e.end, k: e.k, px: v.px, bp: e.bp, c: v.k === "stop" ? c : null, D: allStocks().find(x => x.ticker === e.t).ohlc60.filter(r => r && r[4] > 0 && r[0] <= asof) }; }), cases: C });
})()`));
R.bal = require("./weekly-stops").balance(R.stops); delete R.stops;      /* 손절 뒤 20거래일 — 반등·비슷·추가 하락 건수와 갈래마다 가장 최근 사례 하나 */
const txt = JSON.stringify(R);
if (out) fs.writeFileSync(out, txt); else process.stdout.write(txt + "\n");
