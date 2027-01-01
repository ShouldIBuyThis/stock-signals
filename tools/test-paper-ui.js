#!/usr/bin/env node
/* 모의주문봇 BETA 점검 — 채점기(연구 도구 tools/po-lab.py 와 같은 답인지) + 화면 연결. 사이트 산식·원장과 무관
   node tools/test-paper-ui.js [http://localhost:포트/index.html]   ·   BROWSER=webkit 이면 사파리 계열 */
const fs = require("fs"), vm = require("vm"), path = require("path"), http = require("http"), ROOT = path.join(__dirname, "..");
let bad = 0; const ok = (n, c, m) => { console.log(`${c ? "✅" : "❌"} ${n}${m != null ? " — " + m : ""}`); if (!c) bad++; };

/* ── 1. 채점기 ── */
const w = {}; vm.runInNewContext(fs.readFileSync(path.join(ROOT, "paper-ui.js"), "utf8"), { window: w, Intl, Date, Math, isFinite }); const { score, tickOf, down, costOf } = w.PAPER;
const M = { "손절": ["stop"], "손절(늦게)": ["late"], "손절 실패 뒤 정리": ["dump"], "익절": ["t2"], "기간 끝": ["end"], "반 익절 뒤 기간 끝": ["end"] }, C = JSON.parse(fs.readFileSync(path.join(__dirname, "paper-cases.json"))); let diff = 0;
C.forEach(c => {
  const o = Object.assign({ valid: 1, hold: 20, q: 2, q1: 1, trig: 0, stop: 0, t1: 1e12, t2: 1e12 }, c), R = score(o, c.B.map(b => ["d" + b[0]].concat(b.slice(1))));
  if (c.st !== 2) { if (R.buy != null || R.st !== "none") diff++; return; }
  const l = R.ev[R.ev.length - 1]; if (Math.abs(R.buy - c.px) > 1e-9 || Math.abs(R.in / 2 / c.r[0] - 1) > 1e-6 || !M[c.r[1]].includes(l.k) || R.miss !== c.r[3] || (R.amb != null) !== c.r[2]) diff++;
});
ok("연구 도구와 같은 채점", C.length >= 25 && diff === 0, `${C.length}건 중 다름 ${diff}`);
const O = { buy: 100, trig: 95, stop: 94, t1: 105, t2: 110, q: 10, q1: 5, tick: .01, valid: 1, hold: 20 }, D = (...a) => a.map((r, i) => ["d" + i].concat(r)), S = (b, f) => score(O, b, f);
let r = S(D([101, 103, 100, 102, 1])); ok("닿기만 하면 산 것이 아님", r.st === "none" && r.touch === "d0" && r.buy == null);
r = S(D([101, 120, 99, 108, 1])); ok("산 날의 고가로 익절하지 않음", r.st === "hold" && r.same === "d0" && r.in === 0);
r = S(D([101, 102, 99, 100, 1], [100, 111, 94, 100, 1])); ok("같은 날 익절·손절에 모두 닿으면 손절 + 순서 모름", r.st === "stop" && r.amb === "d1" && r.in === 940);
r = S(D([101, 102, 99, 100, 1], [100, 111, 94, 100, 1]), { d1: [[100, 111, 99, 110], [110, 110, 94, 95]] }); ok("5분봉으로 순서를 알면 익절", r.st === "win" && r.amb == null && r.in === 5 * 105 + 5 * 110);
r = S(D([101, 102, 99, 100, 1], [90, 91, 89, 90, 1])); ok("지정가보다 낮게 시작하면 손절 미체결", r.st === "miss" && r.miss === 1 && r.in === 0);
r = S(D([98, 99, 97, 98, 1])); ok("더 낮게 시작하면 시작 가격에 삼", r.buy === 98);
r = S(D([101, 102, 99, 100, 0])); ok("거래가 없던 날은 체결하지 않음", r.buy == null);
r = S(D([101, 102, 99, 100, 1], [104, 106, 103, 105, 1])); ok("부분 익절", r.st === "part" && r.left === 5 && r.in === 525);
ok("매수 전에는 손절도 없음", S(D([120, 121, 101, 90, 1])).in === 0);
ok("호가 단위", tickOf(176100, 1, 0) === 100 && tickOf(10000, 1, 1) === 5 && down(172650, 1, 0) === 172600 && down(305.539, 0, 0) === 305.53);
ok("비용은 팔 때가 더 큼(한국 세금)", costOf("kr", 50000)[1] > costOf("kr", 50000)[0] && costOf("us", 100)[0] === .0015);
const T = JSON.parse(fs.readFileSync(path.join(ROOT, "backtest/paper-table.json"), "utf8")); ok("연구 표 — 종목군 4 × 신호 4", ["us", "kr", "etf", "lev"].every(k => T[k] && ["gold", "strict", "multi", "strong"].every(s => T[k][s])));

/* ── 2. 화면 ── */
(async () => {
  const { chromium, webkit } = require("playwright"), TY = { ".html": "text/html", ".js": "text/javascript", ".json": "application/json", ".css": "text/css", ".svg": "image/svg+xml", ".webp": "image/webp", ".png": "image/png" };
  let base = process.argv[2], srv = null; if (!base) { srv = http.createServer((q, z) => fs.readFile(path.join(ROOT, decodeURIComponent(q.url.split("?")[0])), (e, b) => { if (e) { z.writeHead(404); return z.end(); } z.writeHead(200, { "content-type": TY[path.extname(q.url.split("?")[0])] || "application/octet-stream" }); z.end(b); })); await new Promise(z => srv.listen(0, z)); base = `http://localhost:${srv.address().port}/index.html`; }
  const B = await (process.env.BROWSER === "webkit" ? webkit : chromium).launch(), errs = [];
  const open = async (width, init, q) => {
    const c = await B.newContext({ viewport: { width: width, height: 844 } }), p = await c.newPage(); p.req = []; p.on("pageerror", e => /ResizeObserver/.test(e.message) || errs.push(e.message.slice(0, 140)));
    if (init) await p.addInitScript(init); await p.route("**/*", z => { const u = z.request().url(); if (new URL(u).hostname === "localhost") { p.req.push(u); return z.continue(); } p.req.push("밖 " + u); return z.abort(); });
    await p.goto(base + (q || "")); await p.waitForFunction(() => typeof state !== "undefined" && state.data && allStocks().length > 100 && window.__muKit && typeof FX !== "undefined" && FX, null, { timeout: 60000 }); await p.waitForTimeout(700); return p;
  };
  const p = await open(390), ev = (f, a) => p.evaluate(f, a);
  ok("첫 화면에서는 모의주문 코드를 받지 않음", !p.req.some(u => /paper-(ui|table)/.test(u)));
  await ev(() => gotoStock("JPM"));
  /* 카드로 가는 부드러운 이동이 완전히 끝난 뒤(1초 동안 그대로) 버튼을 화면 가운데에 두고 잰다 */
  const still = () => p.waitForFunction(() => { const y = scrollY; window.__n = window.__y === y ? (window.__n || 0) + 1 : 0; window.__y = y; return window.__n >= 5; }, null, { polling: 200 });
  await p.waitForFunction(() => scrollY > 500 && document.querySelector('.stock.cx[data-tk="JPM"] .po-a')); await still();
  await ev(() => document.querySelector('.stock.cx[data-tk="JPM"] .po-a').scrollIntoView({ block: "center", behavior: "instant" })); await ev(() => { window.__n = 0; }); await still();
  r = await ev(() => { const c = document.querySelector('.stock.cx[data-tk="JPM"]') || document.querySelector(".stock.cx"), b = c.querySelector(".po-a"), z = b.getBoundingClientRect(), e = c.querySelector(".expand").getBoundingClientRect(), m = [...c.querySelector(".s-tools").children].length; return { w: z.width, h: z.height, in: z.bottom <= c.getBoundingClientRect().bottom + 1, t: b.textContent.trim(), hitH: [z.top - 5, z.bottom + 5].every(y => (document.elementFromPoint(z.left + z.width / 2, y) || {}).closest && document.elementFromPoint(z.left + z.width / 2, y).closest(".po-a") === b), row: Math.abs(z.top + z.height / 2 - e.top - e.height / 2) < 8, tools: c.querySelectorAll(".s-tools .po-a").length, n: document.querySelectorAll(".po-a").length }; });
  ok("종목 카드 '모의주문 해보기' — 아랫줄·한 줄·누르는 높이 44", r.t === "모의주문 해보기" && r.w >= 100 && r.h >= 30 && r.h <= 34 && r.hitH && r.in && r.row && r.tools === 0 && r.n > 0, JSON.stringify(r));
  await p.evaluate(() => { const c = document.querySelector('.stock.cx[data-tk="JPM"]'); (c || document).querySelector(".po-a").scrollIntoView({ block: "center" }); });
  const tk = await ev(() => { const c = document.querySelector('.stock.cx[data-tk="JPM"]') || document.querySelector(".stock.cx"); return c.dataset.tk; }); await p.click(`.stock.cx[data-tk="${tk}"] .po-a`); await p.waitForSelector(".po-d [data-po-chart] svg");
  ok("누르면 그 종목 팝업", await ev(t => document.querySelector(".po-d h2").textContent.includes(t), tk));
  ok("검증된 추천 가격은 '없음' — 매수가를 대신 채우지 않음", await ev(() => document.querySelector("[data-po-in=buy]").value === "" && /검증된 추천 가격\s*없음/.test(document.querySelector(".po-rc").innerText)));
  r = await ev(() => { const v = window.PAPER._view(allStocks().find(s => s.ticker === "JPM")), B = [...document.querySelectorAll("[data-po-p]")]; return { n: B.length, all: v.P.every((x, i) => x.v == null ? B[i].disabled : !B[i].disabled && B[i].innerText.includes("$" + x.v.toLocaleString("en-US", { minimumFractionDigits: 2 }))), far: v.P.filter(x => x.no && x.v != null).length }; });
  ok("기술적 참고 가격 일곱 자리는 기준과 상관없이 모두 보임", r.n === 7 && r.all, `멀거나 종가 위인 자리 ${r.far}곳도 표시`);
  ok("저장 전 확인은 값을 넣기 전에는 비어 있음", await ev(() => document.querySelector("[data-po-risk]").textContent === "" && document.querySelector("[data-po-save]").disabled));
  await ev(() => { [...document.querySelectorAll("[data-po-p]")].find(b => !b.disabled).click(); }); await p.fill("[data-po-in=won]", "3000000"); await p.waitForTimeout(150);
  const val = () => ev(() => { const v = k => { const i = document.querySelector(`[data-po-in=${k}]`); return i && +i.value.replace(/,/g, ""); }; return { buy: v("buy"), trig: v("trig"), stop: v("stop"), t1: v("t1"), t2: v("t2"), won: v("won"), qty: v("qty"), out: document.querySelector("[data-po-out]").innerText, save: !document.querySelector("[data-po-save]").disabled, fx: fxAt(allStocks().find(s => s.ticker === document.querySelector(".po-d h2 em").textContent).last_date).r, cost: window.PAPER.costOf(window.PAPER._view(allStocks().find(s => s.ticker === document.querySelector(".po-d h2 em").textContent)).kd, 100)[0] }; });
  let v = await val(); const q = Math.floor(3e6 / (v.fx * v.buy * (1 + v.cost)) + 1e-9);
  ok("원화 → 살 수 있는 주수", v.out.includes(q.toLocaleString("ko-KR") + "주") && q >= 1, `${v.won}원 ÷ $${v.buy} = ${q}주`);
  ok("손절 지정가 < 감지가 < 매수가 < 1차 ≤ 2차", v.stop < v.trig && v.trig < v.buy && v.buy < v.t1 && v.t1 <= v.t2);
  const won = (Math.round(q * v.buy * v.fx)).toLocaleString("ko-KR") + "원"; ok("달러 옆 원화", v.out.includes(`(${won})`), won);
  /* 저장 전 확인: 화면 값과 따로 계산한 값 */
  r = await ev(() => { const x = document.querySelector("[data-po-risk]"), f = document.querySelector(".po-ft p").innerText, s = allStocks().find(y => y.ticker === document.querySelector(".po-d h2 em").textContent); return { t: x.innerText, f, c: window.PAPER.costOf("us", 1), atr: s.price * s.atr_pct / 100, r: +document.querySelector("[data-po-r][aria-pressed=true]").dataset.poR }; });
  { const q1 = Math.min(q, Math.max(1, Math.floor(q * r.r / 100))), pay = q * v.buy * (1 + r.c[0]), g = (x, n) => x * n * (1 - r.c[1]), gx = g(v.stop, q) - pay, gt = q > q1 ? g(v.t1, q1) + g(v.t2, q - q1) - pay : g(v.t1, q1) - pay, gm = g(Math.max(0, v.stop - r.atr), q) - pay, W = n => Math.round(n * v.fx).toLocaleString("ko-KR") + "원";
    ok("예상 최대 손실금 = 손절 지정가에 모두 팔렸을 때", r.t.includes("(−" + W(-gx) + ")") && r.f.includes(W(-gx)) && -gx < pay, W(-gx)); ok("손익비 = 2차까지 이익 ÷ 손실", r.t.includes(`1 : ${(gt / -gx).toFixed(2)}`) && r.f.includes(`1 : ${(gt / -gx).toFixed(2)}`), `1 : ${(gt / -gx).toFixed(2)}`); ok("손절이 안 팔릴 위험 — 과거 비율과 더 내렸을 때 손실", /100번 중/.test(r.t) && r.t.includes(W(-gm)) && -gm > -gx && -gm < pay, W(-gm)); }
  r = await ev(() => { const s = allStocks().find(x => x.ticker === "SOXL") || allStocks()[0], v = Object.assign({}, window.PAPER._view(s), { kr: false, etf: false, kd: "lev", atr: .3622 }), a = window.PAPER._fill(v, "atr", .6997), b = window.PAPER._fill(Object.assign({}, v, { atr: .41 }), "atr", .6997); return { a, b }; });
  ok("손절 지정가가 0 이하가 되는 주문은 만들지 않음", r.b === null && (r.a === null || r.a.stop > 0), JSON.stringify(r));
  /* 손절 기준 셋 — 변동폭·지지선·매물대(추정). 산 날까지의 일봉만 쓰고, 손실을 같게 맞추면 몇 주인지 나란히 */
  r = await ev(() => { const P = window.PAPER, v = P._view(allStocks().find(s => s.ticker === "JPM")), b = +document.querySelector("[data-po-in=buy]").value, D = v.D.filter(x => x[5] > 0), N = 40, lo = Math.min(...D.map(x => x[3])), hi = Math.max(...D.map(x => x[2])), w = (hi - lo) / N, f = Array(N).fill(0);
    D.forEach(x => { const g = Math.max(x[2] - x[3], w * 1e-3); for (let i = 0; i < N; i++) f[i] += Math.max(0, Math.min(lo + w * (i + 1), x[3] + g) - Math.max(lo + w * i, x[3])) / g * x[5]; }); const m = f.reduce((a, c) => a + c, 0) / N * 1.3; let i = N - 1; while (i >= 0 && !(f[i] >= m && (() => { let j = i; while (j > 0 && f[j - 1] >= m) j--; return lo + w * j < v.C * (1 - 1e-9); })())) i--; let j = i; while (j > 0 && f[j - 1] >= m) j--;
    const low = i >= 0 ? lo + w * j : null, want = low != null && low - .5 * v.atr < b ? low - .5 * v.atr : v.V.sup1 != null && v.V.sup1 - .5 * v.atr < b ? v.V.sup1 - .5 * v.atr : b - 1.5 * v.atr;
    return { want: P.down(want, v.kr, v.etf), got: P._fill(v, "zn", b).trig, lv: P._fill(v, "lv", b).trig, atr: P._fill(v, "atr", b).trig, tot: Math.abs(f.reduce((a, c) => a + c, 0) / D.reduce((a, x) => a + x[5], 0) - 1), low, tr: [...document.querySelectorAll("[data-po-cp] tbody tr")].map(x => x.innerText.replace(/\s+/g, " ")), vz: document.querySelectorAll("[data-po-chart] .vz").length, zl: document.querySelector("[data-po-zl]").innerText, seg: [...document.querySelectorAll("[data-po-m]")].map(x => x.textContent).join("|") }; });
  ok("매물대 손절 기준 = 따로 계산한 값 · 추정이라고 적음", Math.abs(r.got - r.want) < 1e-6 && r.tot < 1e-6 && /추정/.test(r.zl + r.tr[2]), `감지가 ${r.got}`); ok("손절 기준 셋을 나란히 · 고를 수 있음", r.tr.length === 3 && [r.atr, r.lv, r.got].every((x, i) => r.tr[i].includes("$" + x.toLocaleString("en-US", { minimumFractionDigits: 2 }))) && r.seg === "변동폭|지지·저항|매물대|직접" && r.vz > 10, r.tr.join(" / "));
  await p.click("[data-po-m=zn]"); await p.waitForTimeout(120); { const z = await val(); ok("매물대를 고르면 손절만 바뀌고 매수가는 그대로", z.buy === v.buy && z.trig === r.got && z.stop < z.trig && z.save); } await p.click("[data-po-m=atr]"); await p.waitForTimeout(120); ok("다시 변동폭으로 돌아옴", (await val()).trig === v.trig);
  await p.click("[data-po-by=qty]"); await p.fill("[data-po-in=qty]", String(q + 3)); await p.waitForTimeout(150); const v2 = await val();
  ok("주수 → 투입금, 가격은 그대로", v2.out.includes("$" + ((q + 3) * v.buy).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })) && v2.buy === v.buy && v2.trig === v.trig && v2.t1 === v.t1);
  await p.fill("[data-po-in=trig]", String(v.buy + 5)); await p.waitForTimeout(100); ok("감지가가 매수가보다 높으면 저장 못 함", !(await val()).save); await p.fill("[data-po-in=trig]", String(v.trig)); await p.waitForTimeout(100); ok("고치면 다시 저장 가능", (await val()).save);
  await ev(() => { document.querySelectorAll(".po-f").forEach(d => { d.open = true; }); document.querySelector("[data-po-al]").click(); }); await p.click("[data-po-save]"); await p.waitForSelector("[data-po-list]");
  r = await ev(() => JSON.parse(localStorage.getItem("ss-paper")).o); ok("저장 — 가격·환율·주수·규칙 고정", r.length === 1 && r[0].buy === v.buy && r[0].q === q + 3 && r[0].fx === v.fx && r[0].v === 1 && r[0].bars.length === 0 && !!r[0].al);
  ok("저장 전에 열린 장으로는 채점하지 않음", await ev(() => /기다리는 중/.test(document.querySelector("[data-po-list]").innerText)));
  /* 며칠 전 저장한 주문 → 실제 일봉이 붙고, 나중에 자료가 바뀌어도 붙은 봉은 그대로 */
  r = await ev(() => { const s = allStocks().find(x => x.ticker === "JPM"), i = s.ohlc60.length - 6, d = s.ohlc60[i], db = window.PAPER._db(), o = Object.assign({}, db.o[0], { id: "t1", t: "JPM", n: s.name, kd: "us", kr: 0, day: d[0], at: Date.parse(d[0] + "T23:00:00Z"), px: d[4], buy: +(d[4] * 1.01).toFixed(2), trig: +(d[4] * .8).toFixed(2), stop: +(d[4] * .79).toFixed(2), t1: d[4] * 2, t2: d[4] * 2, bars: [], seen: 0, al: { b: 1, t: 1, x: 1 } }); db.o.push(o); const n = window.PAPER.news().length, a = JSON.stringify(o.bars), keep = s.ohlc60[s.ohlc60.length - 2][3]; s.ohlc60[s.ohlc60.length - 2][3] = 1; const n2 = window.PAPER.news().length, b = JSON.stringify(o.bars); s.ohlc60[s.ohlc60.length - 2][3] = keep; return { n, n2, len: o.bars.length, same: a === b }; });
  ok("채점한 봉은 고정", r.len === 5 && r.same && r.n === 1, JSON.stringify(r));
  await ev(() => window.PAPER.close()); await ev(() => { window.PAPER._db().o.forEach(o => { o.x = o.id === "t1" ? undefined : "2026-01-01"; }); poOpen("JPM"); }); await p.waitForSelector(".po-d [data-po-chart] svg");
  r = await ev(() => { const db = window.PAPER._db(), d = db.o[0].day; for (let i = 0; i < 4; i++) db.o.push(Object.assign({}, db.o[0], { id: "u" + i, kr: i % 2, day: i % 2 ? "2026-12-29" : d, x: undefined, al: { b: 1, t: 1, x: 1 } })); return d; }); await ev(() => window.PAPER.close()); await ev(() => poOpen("JPM")); await p.waitForSelector(".po-d [data-po-chart] svg");
  const alarm = () => ev(() => { document.querySelectorAll(".po-f").forEach(d => { d.open = true; }); const b = document.querySelector("[data-po-al]"), k = b.closest("[data-po-alb]"); return { off: b.disabled, t: k.innerText, push: k.querySelector(".po-k.off input").disabled }; }), again = async f => { await ev(() => window.PAPER.close()); await ev(f); await ev(() => poOpen("JPM")); await p.waitForSelector(".po-d [data-po-chart] svg"); return alarm(); };
  r = await alarm(); ok("알림 — 국장·미장을 합쳐 세고 취소한 주문은 빼기", !r.off && r.t.includes("오늘 4/5건"), (r.t.match(/오늘 \d+\/5건/) || [""])[0]); ok("사이트 접속 알림과 휴대폰 푸시를 따로 표시 · 푸시는 켤 수 없음", /사이트 접속 알림/.test(r.t) && /휴대폰 푸시 알림/.test(r.t) && /준비 중/.test(r.t) && r.push);
  r = await again(() => { const db = window.PAPER._db(); db.o.push(Object.assign({}, db.o.find(o => o.id === "u0"), { id: "u4" })); }); ok("하루 총 5건이면 더 켤 수 없음", r.off && r.t.includes("오늘 5/5건"));
  r = await again(() => { window.PAPER._db().o.filter(o => /^u/.test(o.id)).forEach(o => { o.at -= 864e5; }); }); ok("다음 날에는 다시 0건부터", !r.off && r.t.includes("오늘 0/5건"));
  await ev(() => window.PAPER.list()); await p.waitForSelector("[data-po-list]"); const n0 = await ev(() => window.PAPER._db().o.length); await ev(() => { const b = [...document.querySelectorAll("[data-po-o]")]; b[b.length - 1].click(); }); await p.waitForTimeout(150); await p.click("[data-po-hid]"); ok("보관해도 기록은 남음", await ev(n => { const o = JSON.parse(localStorage.getItem("ss-paper")).o; return o.length === n && o.some(x => x.hid); }, n0));
  await ev(() => window.PAPER.close()); ok("장중 자료를 저절로 부르지 않음", !p.req.some(u => /intraday|workers\.dev|mock\.invalid/.test(u)));
  /* 장바구니 → 모의주문 */
  await ev(() => { state.cart = ["JPM"]; toggleCartPanel(true); }); await p.waitForTimeout(900); await ev(() => { const a = document.querySelector('[data-cu-t="JPM"]'); if (a.getAttribute("aria-expanded") !== "true") a.click(); }); await p.waitForTimeout(300); await ev(() => document.querySelector('.cu-s.on [data-cu-m="plan"]').click()); await p.waitForSelector("[data-cu-p=e]");
  await p.fill("[data-cu-p=e]", "300"); await p.fill("[data-cu-p=t]", "330"); await p.fill("[data-cu-p=x]", "290"); await p.fill("[data-cu-p=q]", "4"); await p.click("[data-cu-po]"); await p.waitForSelector(".po-d [data-po-chart] svg"); v = await val();
  ok("장바구니 값을 그대로 가져옴", v.buy === 300 && v.trig === 290 && v.t1 === 330 && v.qty === 4, JSON.stringify([v.buy, v.trig, v.t1, v.qty])); await ev(() => window.PAPER.close()); await p.click("[data-cu-pol]"); await p.waitForSelector("[data-po-list]"); ok("장바구니 → 나의 모의주문", await ev(() => document.querySelector("#poT").textContent === "나의 모의주문")); await ev(() => { window.PAPER.close(); toggleCartPanel(false); });
  /* 로봇 화면 탭 */
  const R0 = await open(390); await R0.evaluate(() => { state.tab = "help"; render(); }); /* AI 비서에도 같은 이름의 단추가 있어, 도움말 줄이 그려질 때까지 기다렸다 그 줄만 누른다 */ const row = () => [...document.querySelectorAll("details>summary")].find(x => /모의매매봇/.test(x.textContent)); await R0.waitForFunction(row, null, { timeout: 20000 }); await R0.waitForTimeout(300); await (await R0.evaluateHandle(row)).asElement().click(); await R0.waitForSelector(".rb-t [data-t=po]", { timeout: 20000 }); await R0.waitForTimeout(500);
  const lab = await R0.evaluate(() => document.querySelector(".rb-t").parentNode.innerText.length); await R0.click(".rb-t [data-t=po]"); await R0.waitForSelector(".po .po-e, .po [data-po-o]"); ok("도움말 → 나의 모의주문 탭(저장 없음 안내)", await R0.evaluate(() => /저장한 모의주문이 없어요/.test(document.querySelector(".po").innerText))); await R0.click(".rb-t [data-t=log]"); await R0.waitForTimeout(200); ok("로봇 일지는 그대로", await R0.evaluate(n => document.querySelector(".rb-t").parentNode.innerText.length === n, lab)); await R0.close();
  /* 폭 344·884 넘침, 영어 화면 */
  for (const x of [344, 884]) { const q = await open(x); await q.evaluate(() => poOpen("005930.KS")); await q.waitForSelector(".po-d [data-po-chart] svg"); await q.evaluate(() => { [...document.querySelectorAll("[data-po-p]")].find(b => !b.disabled).click(); document.querySelectorAll(".po-f").forEach(d => { d.open = true; }); }); await q.waitForTimeout(200); const o = await q.evaluate(() => { const d = document.querySelector(".po-d"), W = d.getBoundingClientRect(); return [d.scrollWidth - d.clientWidth, document.documentElement.scrollWidth - innerWidth, [...d.querySelectorAll("*")].filter(e => !e.closest("svg") && e.getBoundingClientRect().right > W.right + 1).length]; }); ok(`${x}px 넘침 없음`, o.every(n => n <= 0), o.join()); await q.close(); }
  const E = await open(390, () => { try { localStorage.setItem("ss-lang", "en"); } catch (e) { } }, "?lang=en"); await E.evaluate(() => gotoStock("JPM")); await E.waitForTimeout(700); ok("영어 화면에는 아직 넣지 않음", await E.evaluate(() => window.__LANG === "en" && !document.querySelector(".po-a"))); await E.close();
  ok("화면 오류 없음", !errs.length, [...new Set(errs)].join(" | ") || "0"); await B.close(); if (srv) srv.close(); console.log(bad ? `\n❌ 실패 ${bad}` : "\n✅ 모두 통과"); process.exit(bad ? 1 : 0);
})().catch(e => { console.error("❌ 시험 중단", e.message.slice(0, 600)); process.exit(1); });
