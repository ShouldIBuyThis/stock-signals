#!/usr/bin/env node
/* 주간 브리핑 — '손절 이후' 추적(읽기 전용 계산 → backtest/weekly/stops.json 하나만 쓴다).
 *
 * 발행한 리포트(wr-*.json)는 고치지 않는다. 그 안에 실린 손절·손절 미체결 사례가 팔린 뒤 어떻게 됐는지를 저장된 일봉(signals.json ohlc60)으로 이어서 센다.
 *   · lab = 모의주문 연구 사례(과거 시험) · bot = 모의매매 로봇이 실제로 손실 보고 판 기록(전진 기록). 둘을 따로 적는다.
 *   · 손절한 날 안의 순서는 일봉으로 알 수 없어 세지 않고 다음 거래일부터 센다. 기준은 실제로 판 값.
 *   · 반등 = 20거래일 뒤 종가가 판 값보다 5% 이상 높음 · 추가 하락 = 5% 이상 낮음 · 나머지는 비슷함. 20거래일이 다 지난 손절만 나눈다.
 *   · 일봉이 60거래일 밖으로 밀려나거나 분할로 값이 달라지면 앞서 적어 둔 기록을 그대로 둔다.
 *   · bal = 균형 사례를 싣지 않고 나간 첫 호에만, 그 호의 기준일까지의 자료로 만들어 덧붙인 것(한 번 적으면 바꾸지 않는다).
 * 사용: node tools/weekly-stops.js [--repo .] [--signals signals.json] */
const fs = require("fs"), path = require("path");
const HZ = [1, 3, 5, 10, 20], CUT = 5, r1 = x => Math.round(x * 10) / 10;
/* D = [날짜, 시, 고, 저, 종, …] · end = 판 날 · px = 판 값 · bp = 산 값 */
function after(D, end, px, bp) {
  const i = D.findIndex(r => r[0] === end); if (i < 0 || !(px > 0)) return null;
  const F = D.slice(i + 1, i + 21), n = F.length, o = { d: end, n, r: {} }; HZ.forEach(h => { if (n >= h) o.r[h] = r1((F[h - 1][4] / px - 1) * 100); });
  const b = F.findIndex(r => r[2] >= bp); o.back = b < 0 ? null : b + 1; o.hi = n ? r1((Math.max(...F.map(r => r[2])) / px - 1) * 100) : null; o.lo = n ? r1((Math.min(...F.map(r => r[3])) / px - 1) * 100) : null; return o;
}
const side = a => a && a.n >= 20 ? (a.r[20] >= CUT ? "up" : a.r[20] <= -CUT ? "dn" : "eq") : null;
/* S = [{t, s, end, px, bp, D, k, c(사례)}] → 세 갈래 건수 + 갈래마다 가장 최근 손절 하나(같은 날이면 신호가 늦은 것 → 티커 순) */
function balance(S) {
  const L = S.map(e => ({ ...e, a: after(e.D, e.end, e.px, e.bp) })).map(e => ({ ...e, g: side(e.a) })).filter(e => e.g), N = g => L.filter(e => e.g === g).length, C = {};
  const ord = (a, b) => (a.end < b.end ? 1 : a.end > b.end ? -1 : a.s < b.s ? 1 : a.s > b.s ? -1 : a.t < b.t ? -1 : 1);
  ["up", "dn"].forEach(g => { const e = L.filter(x => x.g === g && x.c).sort(ord)[0]; if (!e) return; const i = e.D.findIndex(r => r[0] === e.end); C[g] = { ...e.c, bars: e.D.slice(Math.max(0, e.k - 9), i + 21).map(r => r.slice(0, 5)), after: e.a }; });
  return { h: 20, cut: CUT, n: L.length, up: N("up"), eq: N("eq"), dn: N("dn"), cases: C };
}
module.exports = { after, side, balance, HZ, CUT };

if (require.main === module) {
  const arg = k => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : null; }, repo = path.resolve(arg("--repo") || path.join(__dirname, "..")), W = path.join(repo, "backtest", "weekly"), J = f => JSON.parse(fs.readFileSync(f, "utf8"));
  const sig = J(arg("--signals") || path.join(repo, "signals.json")), BY = new Map((sig.stocks || Object.values(sig.data || {})).map(s => [s.ticker, s])), out = path.join(W, "stops.json"), old = fs.existsSync(out) ? J(out) : {}, lab = { ...old.lab }, bot = { ...old.bot }, bal = { ...old.bal };
  const bars = t => ((BY.get(t) || {}).ohlc60 || []).filter(r => r && r[4] > 0).map(r => r.slice(0, 5));
  const put = (to, key, t, seen, end, px, bp) => {
    if (to[key] && to[key].n >= 20) return; const D = bars(t), last = seen && seen[seen.length - 1], m = last && D.find(r => r[0] === last[0]); if (!m || Math.abs(m[4] / last[4] - 1) > .005) return;
    const a = after(D, end, px, bp); if (!a || (to[key] && a.n < to[key].n)) return; const e = D.findIndex(r => r[0] === end); to[key] = { ...a, add: D.slice(e + 1, e + 21).filter(r => r[0] > last[0]) };
  };
  const ids = fs.readdirSync(W).filter(f => /^wr-\d{4}-\d\d-\d\d\.json$/.test(f)).sort();
  ids.forEach(f => { const B = J(path.join(W, f)).brief || {};
    if (B.lab && B.lab.cases) ["stop", "miss"].forEach(k => { const c = B.lab.cases[k]; if (!c || c.open) return; const v = (c.ev || []).filter(e => ["stop", "late", "dump"].includes(e.k)).pop(); if (v) put(lab, `${c.t}|${c.s}`, c.t, c.bars, c.end, v.px, c.bp); });
    ((B.robot || {}).cases || []).filter(t => t.x && t.r < 0).forEach(t => put(bot, `${t.no}|${t.k}|${t.d}`, t.k, t.b, t.x, t.xp, t.p)); });
  const add = arg("--bal"); if (add) { const I = J(path.join(W, add + ".json")); if (bal[add] || (I.brief.lab && I.brief.lab.bal)) throw new Error("이미 균형 사례가 있음 — 바꾸지 않음"); const r = JSON.parse(require("child_process").execFileSync("node", [path.join(__dirname, "weekly-cases.js"), "--asof", I.asof, "--signals", arg("--signals") || path.join(repo, "signals.json")], { encoding: "utf8", maxBuffer: 1 << 26 })), L = I.brief.lab; ["asof", "from", "n", "filled", "win"].forEach(k => { if (r[k] !== L[k]) throw new Error(`발행본과 다른 표본(${k}) — 적지 않음`); }); bal[add] = r.bal; }
  const asof = [...BY.values()].reduce((a, s) => { const l = (s.ohlc60 || []).slice(-1)[0]; return l && l[0] > a ? l[0] : a; }, "");
  const txt = JSON.stringify({ v: 1, note: "손절 이후 추적(진행 중). lab = 과거 시험 · bot = 실제 모의운영. 발행본은 고치지 않는다.", asof, lab, bot, bal }); if (!fs.existsSync(out) || fs.readFileSync(out, "utf8") !== txt) fs.writeFileSync(out, txt);
  console.log(`손절 이후 추적 — 기준 ${asof} · 연구 사례 ${Object.keys(lab).length} · 실제 기록 ${Object.keys(bot).length} · 균형 사례 ${Object.keys(bal).length}호`);
}
