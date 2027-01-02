/* 종목군 재검증 화면 시험 — 실제 index.html에서 눌러 본다. 사용: node tools/test-universe-ui.js   (BROWSER=webkit 이면 사파리 계열)
   숫자는 매주 바뀌므로 저장된 자료와 견준다. 바깥 요청은 raw 자료(저장소 파일로 대신)만 허용한다.
   지키는 것: ① 9월에 고정한 기록은 그대로 나란히 ② 만든 날·종목 수·표본 수를 보인다 ③ '과거 적중률 낮음'은 이름표일 뿐 신호·순서·검색을 바꾸지 않는다 ④ 표본 부족은 낮음과 따로 */
const pw = require("playwright"), http = require("http"), fs = require("fs"), path = require("path"), ROOT = process.env.ROOT || path.join(__dirname, ".."), J = f => JSON.parse(fs.readFileSync(path.join(ROOT, "backtest", f), "utf8"));
const U = J("universe-check.json"), M = J("universe-marks.json"), F = J("universe/fixed.json"), R = J("ticker-record.json"), SIG = JSON.parse(fs.readFileSync(path.join(ROOT, "signals.json"), "utf8"));
let n = 0, bad = 0; const ok = (t, c, x) => { n++; if (!c) bad++; console.log(c ? "  ok " : "FAIL ", t, c ? "" : JSON.stringify(x) || ""); }, r1 = v => (Math.round(v * 10) / 10).toFixed(1), at = (c, k) => c[U.cols.indexOf(k)], nf = v => Number(v).toLocaleString("ko-KR");
(async () => {
  const srv = http.createServer((q, r) => fs.readFile(path.join(ROOT, decodeURIComponent(q.url.split("?")[0]).replace(/\.\./g, "")), (e, b) => { r.writeHead(e ? 404 : 200, { "content-type": ({ html: "text/html; charset=utf-8", js: "text/javascript", json: "application/json", css: "text/css" })[q.url.split("?")[0].split(".").pop()] || "application/octet-stream" }); r.end(e ? "" : b); }));
  await new Promise(k => srv.listen(0, k)); const base = `http://localhost:${srv.address().port}/`, b = await pw[process.env.BROWSER || "chromium"].launch(), cors = { "access-control-allow-origin": "*" };
  const open = async ({ w = 390, h = 844, q = "", off = null } = {}) => {
    const c = await b.newContext({ viewport: { width: w, height: h }, hasTouch: w < 800, locale: "ko-KR", serviceWorkers: "block" }), p = await c.newPage(); p.er = []; p.ask = []; p.setDefaultTimeout(15000); p.on("pageerror", e => p.er.push(e.message));
    await p.route("**/*", r => {
      const u = r.request().url().split("?")[0], here = u.startsWith(base), raw = u.startsWith("https://raw.githubusercontent.com/ShouldIBuyThis/stock-signals/main/"); if (/universe/.test(u)) p.ask.push(u);
      if ((here || raw) && off && off.test(u)) return r.fulfill({ status: 404, body: "", headers: cors });
      if (raw) { const f = path.join(ROOT, u.split("/stock-signals/main/")[1]); return fs.existsSync(f) ? r.fulfill({ body: fs.readFileSync(f), contentType: "application/json", headers: cors }) : r.fulfill({ status: 404, body: "", headers: cors }); }
      return here ? r.continue() : r.abort();
    });
    await p.goto(base + "index.html" + q); await p.waitForFunction(() => typeof allStocks === "function" && allStocks().length > 100, null, { timeout: 40000 }); await p.waitForTimeout(300); return p;
  };
  const help = async p => { await p.evaluate(() => document.querySelector('#tabs [data-tab="help"]').click()); await p.waitForSelector('.hx-sh [data-hx="B"]', { state: "attached" }); await p.evaluate(() => { document.querySelector('.hx-sh [data-hx="B"]').open = true; }); await p.evaluate(() => { const d = document.querySelector('[data-hx="Bx"]'); if (d) d.open = true; }); await p.waitForSelector("#hxUc .uc", { timeout: 20000 }); await p.waitForTimeout(300); };
  const over = p => p.evaluate(() => { const r = [], z = document.querySelector("#hxUc"); z.querySelectorAll("*").forEach(e => { if (e.closest("svg")) return; const q = e.getBoundingClientRect(); if (q.width && q.right > innerWidth + 1) r.push((e.className || e.tagName) + ""); }); return r.slice(0, 5); });

  /* ── 도움말 ── */
  const p = await open(), T = s => p.evaluate(q => (document.querySelector(q) || { innerText: "" }).innerText.replace(/\s+/g, " "), s);
  ok("첫 화면에서는 이름표 파일만 받는다(전체 자료는 펼칠 때)", p.ask.every(u => /universe-marks\.json/.test(u)), p.ask); await help(p); const t = await T("#hxUc"), s5 = U.sets.all.s.strong["5"];
  ok("검증한 날 · 종목 수 · 표본 수를 보여 준다", t.includes(U.made.slice(0, 10).replace(/-/g, ".")) && t.includes(`${U.tickers}개`) && t.includes(nf(at(s5, "n"))), t.slice(0, 300));
  const f5 = F.old.s.strong["5"]; ok("9월에 고정한 기록을 나란히 보여 준다(종목 수 · 거래일 · 표본 · 적중률)", ["87개", `${F.old.window.days}거래일`, `${nf(f5[0])}건`, `${f5[1]}%`, F.old.made.replace(/-/g, ".")].every(x => t.includes(x)), f5);
  ok("고정 요약 = 지금도 그대로인 9월 기록 파일", String(R.built_at || R.generated_at).slice(0, 10) === F.old.made && Object.keys(R.tickers || R.t || R.records || {}).length === F.old.tickers, [Object.keys(R), F.old.made]);
  ok("신호 다섯 가지 모두", await p.evaluate(() => [...document.querySelectorAll('[data-ucb="m"] .uc-r')].map(e => e.dataset.k).join()) === "strong,multi,strict,gold,cross");
  const row = k => p.evaluate(k => document.querySelector(`[data-ucb="m"] .uc-r[data-k="${k}"] .v`).innerText, k); ok("적중률 = 자료(기존 → 지금)", (await row("strong")).replace(/\s/g, "") === `${r1(at(U.sets.old.s.strong["5"], "hit"))}%→${r1(at(s5, "hit"))}%`, await row("strong"));
  await p.click('[data-ucs="h:20"]'); ok("보유 기간을 바꾸면 값이 바뀐다", (await row("strong")).includes(r1(at(U.sets.all.s.strong["20"], "hit")))); await p.click('[data-ucs="h:5"]'); await p.click('[data-ucs="m:net"]'); ok("평균 수익률로 전환(비용을 뺀 값)", (await row("gold")).includes(r1(Math.abs(at(U.sets.all.s.gold["5"], "net")))), await row("gold")); await p.click('[data-ucs="m:mdd"]'); ok("최대 낙폭으로 전환", /−/.test(await row("strong"))); await p.click('[data-ucs="m:hit"]');
  await p.evaluate(() => document.querySelectorAll("#hxUc [data-ucf]").forEach(d => { d.open = true; })); ok("종목군 여섯 줄 — 레버리지와 일반 ETF는 따로", await p.evaluate(() => document.querySelectorAll('[data-ucb="by"] .uc-r').length) === 6 && /일반 ETF/.test(await T('[data-ucb="by"]')) && /레버리지 ETF/.test(await T('[data-ucb="by"]')));
  await p.click('[data-ucs="by:reg"]'); ok("시장 국면 네 줄", await p.evaluate(() => document.querySelectorAll('[data-ucb="by"] .uc-r').length) === 4); await p.click('[data-ucs="by:hz"]'); ok("보유 기간 다섯 줄", await p.evaluate(() => document.querySelectorAll('[data-ucb="by"] .uc-r').length) === 5);
  const L = k => Object.values(U.t).filter(x => x.c === k || x.cls === k).length, mk = k => Object.values(M.t).filter(x => x[0] === k).length, ct = await p.$$eval(".uc-ct .num", e => e.map(x => +x.textContent)); ok("제외 후보 · 낮음 · 표본 부족을 나눠 세고 합이 전체 종목 수", ct[0] === mk("out") && ct[1] === mk("low") && ct[2] === mk("few") && ct.reduce((a, c) => a + c, 0) === U.tickers, [ct, mk("out"), mk("low"), mk("few")]);
  ok("390px에서 넘치지 않는다", !(await over(p)).length, await over(p));

  /* ── 이름표 ── */
  const live = new Set(SIG.stocks.map(s => s.ticker)), low = Object.keys(M.t).filter(k => live.has(k) && ["low", "out"].includes(M.t[k][0])), few = Object.keys(M.t).filter(k => live.has(k) && M.t[k][0] === "few");
  const tag = await p.evaluate(([low, few]) => { const g = t => uniLowTag(allStocks().find(s => s.ticker === t)); return [low.filter(t => !/과거 적중률 낮음/.test(g(t))), few.filter(t => g(t)), allStocks().filter(s => uniLowTag(s)).length]; }, [low, few]); ok("낮음 종목에만 표시 · 표본 부족에는 안 붙는다", !tag[0].length && !tag[1].length && tag[2] === low.length, tag);
  if (low.length) {
    await p.evaluate(t => gotoStock(t), low[0]); await p.waitForSelector(`[data-uc="${low[0]}"]`); await p.evaluate(t => [...document.querySelectorAll(`[data-uc="${t}"]`)].find(e => e.offsetParent).click(), low[0]); await p.waitForSelector(".uc-pop"); const d = await T(".uc-pop"), x = U.t[low[0]];
    ok("누르면 표본 수 · 적중률 · 검증한 날과 '신호는 그대로'를 알려 준다", d.includes(`${x.n}건`) && d.includes(r1(x.hit)) && d.includes(M.made.slice(0, 10).replace(/-/g, ".")), d.slice(0, 260)); await p.evaluate(() => closeModal());
  }
  /* ── 신호 · 순서는 그대로 ── */
  const sigOf = q => q.evaluate(() => { const A = allStocks(), o = {}; for (const k of ["overall", "hit"]) { state.sort = k; o[k] = sortedByState(A.slice()).map(s => s.ticker); } return JSON.stringify([A.map(s => [s.ticker, s.sig]), o]); }), z = await open({ off: /universe.*\.json/ }), a = await sigOf(p), c = await sigOf(z); ok("이름표가 있든 없든 신호와 순서가 같다", a === c && a.length > 50000, [a.length, c.length]);
  ok("자료를 못 받으면 이름표 없이 그대로 쓴다", await z.evaluate(() => allStocks().every(s => !uniLowTag(s) && !uniLine(s)))); await help(z); ok("도움말은 '불러오지 못했어요'와 다시 불러오기", /불러오지 못했/.test(await z.evaluate(() => document.querySelector("#hxUc").innerText)) && await z.evaluate(() => !!document.querySelector('[data-ucs="retry:1"]'))); ok("오류 없음", !p.er.length && !z.er.length, [p.er, z.er].flat().slice(0, 3));

  /* ── 크기 · 영어 ── */
  for (const w of [320, 768, 1280]) { const q = await open({ w, h: 900 }); await help(q); await q.evaluate(() => document.querySelectorAll("#hxUc [data-ucf]").forEach(d => { d.open = true; })); const o = await over(q); ok(`${w}px에서 넘치지 않는다`, !o.length && !q.er.length, [o, q.er.slice(0, 2)]); await q.context().close(); }
  const e = await open({ q: "?lang=en" }); await help(e); await e.evaluate(() => document.querySelectorAll("#hxUc [data-ucf]").forEach(d => { d.open = true; })); const ko = await e.evaluate(() => { const w = document.createTreeWalker(document.querySelector("#hxUc"), 4), r = []; while (w.nextNode()) if (/[가-힣]/.test(w.currentNode.data)) r.push(w.currentNode.data.trim()); return r; }); ok("영어 화면에 한글이 남지 않는다", !ko.length, ko.slice(0, 8)); ok("영어 화면 넘침 · 오류 없음", !(await over(e)).length && !e.er.length, [await over(e), e.er]);
  await b.close(); srv.close(); console.log(`${n}개 중 실패 ${bad}`); process.exit(bad ? 1 : 0);
})().catch(e => { console.error("중단", e.message.slice(0, 400)); process.exit(1); });
