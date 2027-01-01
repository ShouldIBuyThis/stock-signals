/* '손절 이후' 추적 시험 — 손계산·미래 자료·고르는 규칙·발행본 불변·실제 파일 대조.  사용: node tools/test-weekly-stops.js */
const fs = require("fs"), os = require("os"), path = require("path"), cp = require("child_process"), T = require("./weekly-stops"), ROOT = path.join(__dirname, "..");
let bad = 0; const ok = (n, c, x = "") => { if (!c) bad++; console.log(c ? "통과" : "실패", n, x); };
const day = i => new Date(Date.UTC(2026, 9, 1 + i)).toISOString().slice(0, 10), bars = C => C.map((c, i) => [day(i), c, c + 1, c - 1, c, 1000]);
let D = bars([100, 90, 99, 88, 95, 80, 90]), a = T.after(D, day(1), 90, 100);
ok("판 다음 날부터 센다 · 판 값 대비 종가", a.n === 5 && a.r[1] === 10 && a.r[3] === 5.6 && a.r[5] === 0 && a.r[10] === undefined, JSON.stringify(a));
ok("산 값 회복은 그날 고가로 · 최고·최저", a.back === 1 && a.hi === 11.1 && a.lo === -12.2);
ok("판 날 안의 움직임은 세지 않음", T.after([[day(0), 100, 120, 80, 90, 1]].concat(bars([91, 92]).map((r, i) => [day(i + 1), ...r.slice(1)])), day(0), 90, 100).hi === 3.3);
ok("20거래일을 넘긴 날은 보지 않음", T.after(bars([100].concat(Array(20).fill(100), 500)), day(0), 100, 300).back === null && T.side(T.after(bars([100].concat(Array(20).fill(100), 500)), day(0), 100, 300)) === "eq");
const mk = (t, end, last, c = {}) => { const E = Number(end), B = bars(Array(E + 21).fill(100).map((v, i) => i === E + 20 ? last : v)); return { t, s: day(E - 1), end: day(E), px: 100, bp: 105, k: E - 1, D: B, c }; };
let b = T.balance([mk("A", 3, 105), mk("B", 5, 106), mk("C", 4, 95), mk("D", 6, 95.1), mk("E", 7, 104.9), { ...mk("F", 9, 50), D: mk("F", 9, 50).D.slice(0, -1) }]);
ok("±5%로 나눈 건수 · 20거래일이 덜 찬 것은 빼기", b.n === 5 && b.up === 2 && b.dn === 1 && b.eq === 2, JSON.stringify([b.n, b.up, b.eq, b.dn]));
ok("사례는 결과 크기가 아니라 가장 최근 손절", b.cases.up.after.d === day(5) && b.cases.dn.after.d === day(4));
/* 저장된 파일 = 지금 다시 계산한 값(같은 일봉) · 발행본은 그대로 */
const W = path.join(ROOT, "backtest/weekly"), J = f => JSON.parse(fs.readFileSync(f, "utf8")), ix = J(path.join(W, "index.json")), S = J(path.join(W, "stops.json")), sha = f => require("crypto").createHash("sha256").update(fs.readFileSync(f)).digest("hex");
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "ws-")), tw = path.join(tmp, "backtest/weekly"); fs.mkdirSync(tw, { recursive: true }); fs.readdirSync(W).forEach(f => fs.copyFileSync(path.join(W, f), path.join(tw, f)));
const run = () => cp.spawnSync("node", [path.join(__dirname, "weekly-stops.js"), "--repo", tmp, "--signals", path.join(ROOT, "signals.json")], { encoding: "utf8" }), before = ix.issues.map(x => sha(path.join(W, x.id + ".json")));
let r = run(); ok("다시 돌려도 발행본은 그대로", !r.status && ix.issues.every((x, i) => sha(path.join(tw, x.id + ".json")) === before[i]), r.stderr.slice(0, 200));
const N = J(path.join(tw, "stops.json")); ok("이미 적힌 값은 앞으로만 늘어남", Object.keys(S.lab).every(k => N.lab[k] && N.lab[k].n >= S.lab[k].n && Object.keys(S.lab[k].r).every(h => Math.abs(N.lab[k].r[h] - S.lab[k].r[h]) < .6)) && JSON.stringify(N.bal) === JSON.stringify(S.bal));
/* 로봇이 실제로 손실 보고 판 기록은 따로 — 연구 사례와 섞이지 않는다 */
const id = ix.issues[0].id, I = J(path.join(tw, id + ".json")), sg = J(path.join(ROOT, "signals.json")).stocks.find(s => s.ticker === "JPM").ohlc60.filter(x => x[4] > 0), e = sg.length - 8, tr = (o = {}) => ({ no: 4, k: "JPM", d: sg[e - 3][0], p: sg[e - 3][4], x: sg[e][0], xp: sg[e][4], r: -4, b: sg.slice(e - 10, e + 2).map(x => x.slice(0, 5)), ...o });
I.brief.robot.cases = [tr(), tr({ no: 1, r: 3 })]; fs.writeFileSync(path.join(tw, id + ".json"), JSON.stringify(I)); r = run(); const M = J(path.join(tw, "stops.json")), m = M.bot[`4|JPM|${sg[e - 3][0]}`];
ok("실제 모의운영 손절은 bot에만 · 익절은 추적하지 않음", m && m.n === 7 && Object.keys(M.bot).length === 1 && m.r[1] === Math.round((sg[e + 1][4] / sg[e][4] - 1) * 1000) / 10 && m.add[0][0] > sg[e + 1][0] && !Object.keys(M.lab).some(k => /^4\|/.test(k)), JSON.stringify(m && m.r));
I.brief.robot.cases = [tr({ b: sg.slice(e - 10, e + 2).map(x => [x[0], x[1] / 2, x[2] / 2, x[3] / 2, x[4] / 2]) })]; fs.writeFileSync(path.join(tw, id + ".json"), JSON.stringify(I)); fs.writeFileSync(path.join(tw, "stops.json"), JSON.stringify(S)); run(); ok("분할로 값이 달라진 종목은 이어 적지 않음", !Object.keys(J(path.join(tw, "stops.json")).bot).length);
console.log(bad ? `\n❌ 실패 ${bad}` : "\n✅ 모두 통과"); process.exit(bad ? 1 : 0);
