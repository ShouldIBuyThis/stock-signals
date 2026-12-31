#!/usr/bin/env node
/* 원화 병기 점검(표시 전용 · 산식·원장과 무관)
   node tools/test-won.js [http://localhost:포트/index.html]   ·   BROWSER=webkit 이면 사파리 계열
   화면의 원화가 '그 가격 날짜의 고시환율 × 달러 가격'과 같은지 따로 계산해 맞춰 보고, 환율이 없거나 오래됐을 때 값을 지어내지 않는지 본다. */
const fs = require("fs"), path = require("path"), http = require("http"), ROOT = path.join(__dirname, "..");
let bad = 0; const ok = (n, c, m) => { console.log(`${c ? "✅" : "❌"} ${n}${m != null ? " — " + m : ""}`); if (!c) bad++; };
const J = n => JSON.parse(fs.readFileSync(path.join(ROOT, "backtest", n), "utf8")), iso = t => new Date(t).toISOString().slice(0, 10);
/* 화면 코드와 따로 짠 환율 찾기: 평일을 하루씩 세어 날짜표를 만들고, 그 날짜에서 평일로 최대 5일 뒤로 간다 */
const table = f => { const o = {}; let t = Date.parse(f.start + "T00:00:00Z"); for (const v of f.v) { while ([0, 6].includes(new Date(t).getUTCDay())) t += 864e5; if (v) o[iso(t)] = v; t += 864e5; } return o; };
const rate = (o, d) => { let t = Date.parse(d + "T00:00:00Z"); while ([0, 6].includes(new Date(t).getUTCDay())) t -= 864e5; for (let k = 0; k <= 5; k++) { if (o[iso(t)]) return o[iso(t)]; do t -= 864e5; while ([0, 6].includes(new Date(t).getUTCDay())); } return null; };
const F = J("fx.json"), H = J("fx-hist.json"), T = table(F), TH = table(H);
ok("최근 환율과 전체 환율이 같은 값", Object.keys(T).every(d => TH[d] === T[d]), `${Object.keys(T).length}일 · 전체 ${Object.keys(TH).length}일`);
ok("환율 범위", Object.values(TH).every(v => v > 900 && v < 2000));

(async () => {
  const { chromium, webkit } = require("playwright"), TY = { ".html": "text/html", ".js": "text/javascript", ".json": "application/json", ".css": "text/css", ".svg": "image/svg+xml", ".webp": "image/webp" };
  let base = process.argv[2], srv = null;
  if (!base) { srv = http.createServer((q, z) => fs.readFile(path.join(ROOT, decodeURIComponent(q.url.split("?")[0])), (e, b) => { if (e) { z.writeHead(404); return z.end(); } z.writeHead(200, { "content-type": TY[path.extname(q.url.split("?")[0])] || "application/octet-stream" }); z.end(b); })); await new Promise(r => srv.listen(0, r)); base = `http://localhost:${srv.address().port}/index.html`; }
  const B = await (process.env.BROWSER === "webkit" ? webkit : chromium).launch(), errs = [];
  const open = async (width, fx, q) => {
    const c = await B.newContext({ viewport: { width, height: 844 } }), p = await c.newPage(); p.on("pageerror", e => /ResizeObserver/.test(e.message) || errs.push(e.message.slice(0, 160)));
    await p.route("**/*", z => { const u = new URL(z.request().url()); if (u.hostname !== "localhost") return z.abort(); if (fx !== undefined && /\/backtest\/fx(-hist)?\.json$/.test(u.pathname)) return fx === null ? z.fulfill({ status: 404, body: "" }) : z.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(fx) }); return z.continue(); });
    await p.goto(base + (q || "")); p.setDefaultTimeout(15000); await p.waitForFunction(() => typeof state !== "undefined" && state.data && allStocks().length > 100 && window.__muKit && FX_ST !== "wait", null, { timeout: 40000 }); await p.waitForTimeout(700); return p;
  };
  const tab = async (p, t) => { await p.click(`#tabs [data-tab="${t}"]`); if (t === "all") { await p.waitForSelector(".cx-page .cx-seg"); await p.click(".cx-seg [data-view=cards]"); await p.evaluate(() => { state.sort = "overall"; state.displayLimit = 400; render(); }); await p.waitForSelector(".cx-page .stock"); await p.waitForTimeout(300); } else await p.waitForTimeout(t === "econ" ? 1500 : 500); };
  const cards = p => p.evaluate(() => [...document.querySelectorAll("#main .stock")].map(e => ({ t: e.dataset.tk, k: ((e.querySelector(".p.num .kw") || {}).textContent || "").trim() })));
  const wide = async (p, name) => { const r = await p.evaluate(() => { const w = document.documentElement.clientWidth; return { o: document.documentElement.scrollWidth - w, cut: [...document.querySelectorAll("#main .p.num .kw, #main .c-price .kw")].filter(e => { const b = e.getBoundingClientRect(); return b.width && (b.right > w + 1 || b.left < -1); }).length }; }); ok(`가로 넘침 없음 ${name}`, r.o <= 1 && !r.cut, `넘침 ${r.o} · 화면 밖 가격 ${r.cut}`); };
  const JOB = {
    async value() {
      const p = await open(390), all = await p.evaluate(() => allStocks().filter(s => s.price != null).map(s => ({ t: s.ticker, cur: s.currency, p: s.price, d: s.last_date, w: wonS(s, s.price), f: fmtPrice(s) })));
      const us = all.filter(s => s.cur === "USD" && !/^\^/.test(s.t)), kr = all.filter(s => s.cur !== "USD"), off = us.filter(s => { const r = rate(T, s.d); return s.w !== (r ? ` (${Math.round(s.p * r).toLocaleString("en-US")}원)` : " (원화 미확인)"); });
      ok("미국 종목 원화 = 가격 × 그 날짜 고시환율", us.length > 80 && !off.length, `${us.length}종목 · 다름 ${off.length}${off[0] ? " " + JSON.stringify(off[0]) : ""} · 예: ${us[0].t} ${us[0].f}${us[0].w}`);
      ok("한국 종목·지수에는 붙이지 않음", kr.length > 30 && kr.every(s => s.w === "") && all.filter(s => /^\^/.test(s.t)).every(s => s.w === ""), `${kr.length}종목`);
      await tab(p, "all"); const by = {}; all.forEach(s => by[s.t] = s); const dom = (await cards(p)).filter(x => by[x.t]), wrong = dom.filter(x => by[x.t].w.trim() !== x.k);
      ok("전체순위 카드의 원화 = 계산값", dom.length > 120 && dom.filter(x => x.k).length > 80 && !wrong.length, `카드 ${dom.length}장 · 원화 ${dom.filter(x => x.k).length}장 · 다름 ${wrong.length}${wrong[0] ? " " + JSON.stringify(wrong[0]) : ""}`);
      const ln = await p.evaluate(() => (document.getElementById("fxLine") || {}).textContent || ""); ok("환율 기준 한 줄(날짜·출처)", /유럽중앙은행 \d+\/\d+ 고시환율/.test(ln), ln);
      await p.context().close();
    },
    async width() { await Promise.all([[344, 390], [884, 1280]].map(async W => { const p = await open(W[0]); for (const w of W) { await p.setViewportSize({ width: w, height: 844 }); for (const t of ["theme", "all", "econ"]) { await tab(p, t); await wide(p, `${w} ${t}`); } } await p.context().close(); })); },
    async missing() {
      const all = p => p.evaluate(() => allStocks().filter(s => isUsd(s) && s.price != null).map(s => wonS(s, s.price)));
      const n = await open(390, null), a = await all(n); ok("환율을 못 받으면 '원화 미확인'", a.length > 80 && a.every(x => x === " (원화 미확인)")); ok("달러 가격은 그대로", (await n.evaluate(() => fmtPrice(allStocks().find(isUsd)))).startsWith("$")); await n.context().close();
      const m = await open(390, Object.assign({}, F, { v: F.v.slice(0, 40) })), b = await all(m); ok("5평일보다 오래된 환율은 쓰지 않음", b.length > 80 && b.every(x => x === " (원화 미확인)")); await m.context().close();
    },
    async en() { const e = await open(390, undefined, "?lang=en"); await tab(e, "all"); await e.waitForTimeout(1200); const en = (await cards(e)).map(x => x.k).filter(Boolean); ok("영어 화면은 ₩ 표기", en.length > 80 && en.every(x => /₩|KRW/.test(x) && !/[가-힣]/.test(x)), `${en.length}곳 · ${en[0]}${en.find(x => /[가-힣]/.test(x)) || ""}`); await e.context().close(); },
  };
  await Promise.all([JOB.value(), JOB.missing()]); await Promise.all([JOB.width(), JOB.en()]);
  ok("화면 오류 없음", !errs.length, errs.slice(0, 3).join(" | ") || 0);
  await B.close(); if (srv) srv.close(); console.log(bad ? `\n실패 ${bad}` : "\n모두 통과"); process.exit(bad ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
