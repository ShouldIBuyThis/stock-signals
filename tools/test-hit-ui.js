/* 국가별 적중률 화면 시험 — 실제 index.html에서 눌러 본다. 사용: node tools/test-hit-ui.js   (BROWSER=webkit 이면 사파리 계열)
   숫자는 매주 바뀌므로 저장된 자료(backtest/hit-rates.json)와 견준다. 바깥 요청은 raw 자료(저장소 파일로 대신)만 허용한다.
   지키는 것: ① 기본은 미국 ② 탭과 좌우 밀기로 한국 ③ 두 나라를 합친 값은 상세보기에서만 ④ 같은 기간 · 같은 보유 기간 ⑤ 신호 · 전체순위는 자료가 있든 없든 같다 ⑥ 못 받으면 기존 화면 */
const pw = require("playwright"), http = require("http"), fs = require("fs"), path = require("path"), ROOT = process.env.ROOT || path.join(__dirname, ".."), J = f => JSON.parse(fs.readFileSync(path.join(ROOT, f), "utf8"));
const H = J("backtest/hit-rates.json"), SIG = J("signals.json"), live = new Set(SIG.stocks.map(s => s.ticker)), isKr = t => /\.K[SQ]$/.test(t), SK = ["gold", "strict", "multi", "strong", "cross"];
let n = 0, bad = 0; const ok = (t, c, x) => { n++; if (!c) bad++; console.log(c ? "  ok " : "FAIL ", t, c ? "" : JSON.stringify(x) || ""); }, r1 = v => (Math.round(v * 10) / 10).toFixed(1) + "%", sg = v => (v > 0 ? "+" : v < 0 ? "−" : "") + (Math.round(Math.abs(v) * 10) / 10).toFixed(1) + "%", nf = v => Number(v).toLocaleString("ko-KR");
/* 순위를 여기서 따로 센다 */
const board = (kr, h) => { const i = H.th.indexOf(h), a = Object.entries(H.t).filter(([t, x]) => live.has(t) && isKr(t) === kr && x.strong && x.strong[i] && x.strong[i][0] >= 15 && x.strong[i][1] != null).map(([t, x]) => [t, x.strong[i][1], x.strong[i][0], x.strong[i][3]]); return a.sort((x, y) => y[1] - x[1] || y[2] - x[2] || (x[0] < y[0] ? -1 : 1)); };
(async () => {
  const srv = http.createServer((q, r) => fs.readFile(path.join(ROOT, decodeURIComponent(q.url.split("?")[0]).replace(/\.\./g, "")), (e, b) => { r.writeHead(e ? 404 : 200, { "content-type": ({ html: "text/html; charset=utf-8", js: "text/javascript", json: "application/json", css: "text/css" })[q.url.split("?")[0].split(".").pop()] || "application/octet-stream" }); r.end(e ? "" : b); }));
  await new Promise(k => srv.listen(0, k)); const base = `http://localhost:${srv.address().port}/`, b = await pw[process.env.BROWSER || "chromium"].launch(), cors = { "access-control-allow-origin": "*" };
  const open = async ({ w = 390, h = 844, q = "", off = null, dark = false } = {}) => {
    const c = await b.newContext({ viewport: { width: w, height: h }, hasTouch: w < 800, locale: "ko-KR", serviceWorkers: "block" }), p = await c.newPage(); p.er = []; p.ask = []; p.setDefaultTimeout(15000); p.on("pageerror", e => p.er.push(e.message));
    await p.route("**/*", r => {
      const u = r.request().url().split("?")[0], here = u.startsWith(base), raw = u.startsWith("https://raw.githubusercontent.com/ShouldIBuyThis/stock-signals/main/"); if (/hit-ui\.js|hit-rates/.test(u)) p.ask.push(u.split("/").pop());
      if ((here || raw) && off && off.test(u)) return r.fulfill({ status: 404, body: "", headers: cors });
      if (raw) { const f = path.join(ROOT, u.split("/stock-signals/main/")[1]); return fs.existsSync(f) ? r.fulfill({ body: fs.readFileSync(f), contentType: "application/json", headers: cors }) : r.fulfill({ status: 404, body: "", headers: cors }); }
      return here ? r.continue() : r.abort();
    });
    await p.goto(base + "index.html" + q); await p.waitForFunction(() => typeof allStocks === "function" && allStocks().length > 100, null, { timeout: 40000 }); await p.waitForTimeout(500); if (dark) await p.evaluate(() => { document.documentElement.dataset.theme = "dark"; }); return p;
  };
  const T = (p, s) => p.evaluate(q => (document.querySelector(q) || { innerText: "" }).innerText.replace(/\s+/g, " "), s), P = l => `#hxHit .hu-p[data-l="${l}"]`;
  const help = async p => { await p.evaluate(() => document.querySelector('#tabs [data-tab="help"]').click()); await p.waitForSelector('.hx-sh [data-hx="B"]', { state: "attached" }); };
  const row = async p => { await help(p); await p.evaluate(() => { document.querySelector('.hx-sh [data-hx="B"]').open = true; }); await p.waitForSelector("#hxHit .hu-v"); await p.waitForTimeout(400); };
  const land = async (p, l, root) => { await p.waitForFunction(([l, r]) => { const v = document.querySelector(r + " .hu-v"); return hitLand === l && v && Math.abs(v.scrollLeft - (l === "kr" ? v.clientWidth : 0)) < 2; }, [l, root || "#hxHit"], { timeout: 8000 }); await p.waitForTimeout(150); };
  const over = (p, s) => p.evaluate(s => { const r = []; document.querySelectorAll(s).forEach(z => z.querySelectorAll("*").forEach(e => { if (e.closest("svg") || e.closest(".hu-p[inert]") || e.closest(".hx-raw")) return; const q = e.getBoundingClientRect(); if (q.width && (q.right > innerWidth + 1 || q.left < -1)) r.push((e.className || e.tagName) + "|" + Math.round(q.right)); })); return r.slice(0, 5); }, s);
  const split = (p, s) => p.evaluate(s => [...document.querySelectorAll(s)].filter(e => { const r = document.createRange(); r.selectNodeContents(e); return new Set([...r.getClientRects()].map(q => Math.round(q.top))).size > 1; }).map(e => e.textContent).slice(0, 4), s);

  /* ── 도움말 줄 ── */
  const p = await open(); ok("첫 화면에서는 화면 파일을 받지 않는다(자료만)", !p.ask.includes("hit-ui.js") && p.ask.includes("hit-rates.json"), p.ask);
  await help(p); const top = ["strict", "multi", "strong"].map(k => [k, H.c.us.s[k]["5"]]).sort((a, c) => c[1][1] - a[1][1])[0]; const head = await T(p, '.hx-sh [data-hx="B"] > summary'); ok("접힌 줄의 숫자는 미국 기준이고 미국이라고 적는다", head.includes(r1(top[1][1])) && /미국/.test(head), head);
  const gh = await T(p, '.hx-sh [data-hx="gold"] > summary'); ok("황금신호 줄도 미국 기준", /미국/.test(gh) && gh.includes(r1(H.c.us.s.gold["5"][1])), gh);
  await row(p); ok("펼치면 미국이 먼저", await p.evaluate(() => hitLand === "us" && document.querySelector('#hxHit .hu-t [data-l="us"]').getAttribute("aria-selected") === "true"));
  const chk = async (l, h) => { const t = await p.evaluate(s => document.querySelector(s).textContent.replace(/\s+/g, " "), P(l)), o = H.c[l], miss = SK.filter(k => { const c = o.s[k][String(h)]; return !(t.includes(r1(c[1])) && t.includes(sg(c[3])) && t.includes(nf(c[0]) + "건")); }); ok(`${l === "us" ? "미국" : "한국"} ${h}거래일 — 신호 다섯 가지의 적중률 · 평균 수익률 · 표본 = 자료`, !miss.length && t.includes(`${o.n}종목 기준`) && t.includes(r1(o.s.base[String(h)][1])) && t.includes(H.from.replace(/-/g, ".")), [miss, t.slice(0, 200)]); return t; };
  const u5 = await chk("us", 5), k5 = await chk("kr", 5); ok("통합 적중률은 기본 화면에 없다", !/통합/.test(u5 + k5));
  await p.click('#hxHit .hu-t [data-l="kr"]'); await land(p, "kr"); ok("한국 탭 → 한국 칸(다른 칸은 잠금)", await p.evaluate(() => document.querySelector('#hxHit .hu-p[data-l="us"]').inert && !document.querySelector('#hxHit .hu-p[data-l="kr"]').inert && document.querySelector('#hxHit .hu-t [data-l="kr"]').getAttribute("aria-selected") === "true"));
  await p.evaluate(() => { const v = document.querySelector("#hxHit .hu-v"); v.dispatchEvent(new PointerEvent("pointerdown")); v.scrollTo({ left: 0, behavior: "smooth" }); }); await land(p, "us"); ok("옆으로 밀면 탭도 따라온다(한국 → 미국)", true);
  await p.evaluate(() => { const v = document.querySelector("#hxHit .hu-v"); v.dispatchEvent(new PointerEvent("pointerdown")); v.scrollTo({ left: v.clientWidth, behavior: "smooth" }); }); await land(p, "kr"); ok("미국 → 한국으로도 밀린다", true);
  ok("높이는 보이는 칸에 맞는다", await p.evaluate(() => { const v = document.querySelector("#hxHit .hu-v"), q = document.querySelector('#hxHit .hu-p[data-l="kr"]'); return Math.abs(v.offsetHeight - q.offsetHeight) < 3; }));
  await p.click('#hxHit [data-huh="3"]'); await p.waitForTimeout(200); await chk("us", 3); await chk("kr", 3); await p.click('#hxHit [data-huh="5"]'); await p.waitForTimeout(200);
  const top5 = l => p.evaluate(s => [...document.querySelectorAll(s + " [data-hugo]")].map(e => [e.dataset.hugo, e.querySelector(".r").textContent, e.querySelector(".e").firstChild.data]), P(l));
  for (const l of ["us", "kr"]) { const a = await top5(l), w = board(l === "kr", 5).slice(0, 5); ok(`${l === "us" ? "미국" : "한국"} 순위 1~5위 = 따로 센 값`, a.length === 5 && a.every((x, i) => x[0] === w[i][0] && x[2] === r1(w[i][1])), [a, w]); }
  await p.click('#hxHit .hu-t [data-l="us"]'); await land(p, "us");

  /* ── 상세보기 ── */
  await p.evaluate(() => { document.querySelector('[data-hx="Bx"]').open = true; }); await p.waitForSelector("#hxUc .uc", { timeout: 20000 }); const m = await T(p, "#hxHitX"); ok("상세보기에 미국 · 한국 · 통합을 나란히", ["us", "kr", "all"].every(l => SK.every(k => m.includes(r1(H.c[l].s[k]["5"][1])))) && /통합/.test(m), m.slice(0, 300));
  ok("뺀 종목까지 넣은 값과 이유를 적는다", m.includes(r1(H.x.us.s.gold["5"][1])) && m.includes(r1(H.x.kr.s.gold["5"][1])) && /빠졌기 때문/.test(m)); ok("기존 재검증 화면과 기존 검증 표가 상세보기 안에 남아 있다", await p.evaluate(() => !!document.querySelector('[data-hx="Bx"] #hxUc .uc') && !!document.querySelector('[data-hx="Bx"] .hx-raw table')));
  ok("390px에서 넘치지 않는다", !(await over(p, '#hxHit,#hxHitX')).length, await over(p, '#hxHit,#hxHitX')); ok("숫자가 두 줄로 꺾이지 않는다", !(await split(p, ".hu .v,.hu-l .r,.hu-x td small em")).length, await split(p, ".hu .v,.hu-l .r,.hu-x td small em"));

  /* ── 순위표 ── */
  await p.evaluate(() => openHitRankAll()); await p.waitForSelector("#huRank .hu-v"); await p.waitForTimeout(300);
  const full = l => p.evaluate(l => [...document.querySelectorAll(`#huRank .hu-p[data-l="${l}"] [data-hugo]`)].map(e => e.dataset.hugo), l), fu = await full("us"), fk = await full("kr");
  ok("순위표도 나라별 — 미국 표에 한국 종목이 없고 그 반대도 없다", fu.length && fk.length && fu.every(t => !isKr(t)) && fk.every(isKr)); ok("전체 순서 = 따로 센 값", fu.join() === board(false, 5).map(x => x[0]).join() && fk.join() === board(true, 5).map(x => x[0]).join()); ok("순위표도 미국이 먼저", await p.evaluate(() => hitLand) === "us");
  await p.click('#huRank .hu-t [data-l="kr"]'); await land(p, "kr", "#huRank"); ok("순위표에서 바꾸면 뒤쪽 도움말도 같은 나라", await p.evaluate(() => document.querySelector('#hxHit .hu-t [data-l="kr"]').getAttribute("aria-selected")) === "true"); ok("순위표 390px에서 넘치지 않는다", !(await over(p, "#huRank")).length, await over(p, "#huRank"));
  const go = fk[0]; await p.evaluate(t => document.querySelector(`#huRank .hu-p[data-l="kr"] [data-hugo="${t}"]`).click(), go); await p.waitForSelector(`.stock[data-tk="${go}"]`); ok("종목을 누르면 그 종목 카드로 간다", await p.evaluate(() => !document.querySelector("#huRank") || !document.getElementById("modal").classList.contains("show")));

  /* ── 종목 카드 ── */
  const card = await p.evaluate(() => { const o = {}; for (const s of allStocks()) { if (s._benchmark) continue; const r = hitRankOf(s), q = hitRecOf(s); o[s.ticker] = [r && r.land, r && r.rank, r && r.total, q && q.hr ? [1, 3, 5, 7].map(h => q.strong[h].n) : null, tickerRecordTable(s, false)]; } return o; });
  const bk = board(true, 5), bu = board(false, 5), wrong = Object.entries(card).filter(([t, x]) => { const B = isKr(t) ? bk : bu, i = B.findIndex(y => y[0] === t), w = i < 0 ? null : 1 + B.filter(y => y[1] > B[i][1]).length; return (x[1] || null) !== w || (w && (x[2] !== B.length || x[0] !== (isKr(t) ? "한국" : "미국"))) || (H.t[t] && H.t[t].strong && x[3] && x[3].join() !== H.t[t].strong.map(c => c[0]).join()); });
  ok(`카드 ${Object.keys(card).length}장의 나라 · 순위 · 표본 = 따로 센 값`, !wrong.length, wrong.slice(0, 3).map(x => [x[0], x[1].slice(0, 4)])); const kc = card[go][4].replace(/<[^>]+>/g, " ").replace(/\s+/g, " "); ok("한국 종목 카드는 한국 기준과 그 종목의 실제 적중률을 적는다", /한국 적중률 순위/.test(kc) && /한국 기준/.test(kc) && kc.includes(`${Math.round(H.t[go].strong[2][1])}%`), kc.slice(0, 300));
  ok("오류 없음", !p.er.length, p.er.slice(0, 3));

  /* ── 황금신호 · 피라미드 ── */
  await p.evaluate(() => setHitLand("us")); await help(p); await p.evaluate(() => { document.querySelector('.hx-sh [data-hx="gold"]').open = true; }); await p.waitForSelector(".gh-land.hu .hu-v"); await p.waitForTimeout(300); const g = l => p.evaluate(l => document.querySelector(`.gh-land .hu-p[data-l="${l}"]`).textContent.replace(/\s+/g, " "), l);
  for (const l of ["us", "kr"]) { const t = await g(l), c = H.c[l].s.gold["5"]; ok(`황금신호 ${l === "us" ? "미국" : "한국"} 적중률 · 평균 · 표본 = 자료`, t.includes(r1(c[1]).slice(0, -1)) && t.includes(sg(c[3]).slice(0, -1)) && t.includes(nf(c[0]) + "건"), t); } ok("황금신호 칸이 넘치지 않는다", !(await over(p, ".gh-land")).length, await over(p, ".gh-land"));
  await p.evaluate(() => hxPyramid("opp")); await p.waitForSelector("#hxPyr section"); await p.click('#hxPyr [data-tile="ht"]'); const py = () => T(p, "#hxPyr section"); ok("피라미드도 미국이 먼저", (await py()).includes(r1(H.c.us.s.strict["5"][1]))); await p.click('#hxPyr [data-land="kr"]'); await p.waitForTimeout(200); ok("피라미드에서 한국으로 바꾸면 값이 바뀌고 다른 칸도 따라온다", (await py()).includes(r1(H.c.kr.s.strict["5"][1])) && /한국 \d+종목 기준/.test(await py()) && await p.evaluate(() => hitLand) === "kr", await py());
  await p.click('#hxPyr [data-src="live"]'); ok("최근 실제 기록은 두 나라를 합친 것이라고 적는다", /미국과 한국을 합친 기록/.test(await py())); await p.click('#hxPyr [data-src="bt"]'); await p.reload(); await p.waitForFunction(() => typeof allStocks === "function" && allStocks().length > 100); ok("새로 열면 다시 미국", await p.evaluate(() => hitLand) === "us");

  /* ── 자료가 없을 때 · 신호와 순서 ── */
  const z = await open({ off: /hit-rates\.json/ }), sig = q => q.evaluate(() => { const A = allStocks(); state.sort = "overall"; return JSON.stringify([A.map(s => [s.ticker, s.sig]), sortedByState(A.slice()).map(s => s.ticker), currentOverallRanked().map(s => s.ticker), Object.entries(tickerHitRanks()).map(([k, v]) => [k, v.rank]).sort()]); }), a = await sig(p), c = await sig(z); ok("자료가 있든 없든 신호 · 전체순위 · 9월 순위가 같다", a === c && a.length > 50000, [a.length, c.length]);
  await help(z); await z.evaluate(() => { document.querySelector('.hx-sh [data-hx="B"]').open = true; }); await z.waitForSelector("#hxUc .uc", { timeout: 20000 }); ok("자료를 못 받으면 기존 화면 그대로", await z.evaluate(() => !document.querySelector("#hxHit") && !!document.querySelector('[data-hx="B"] .hx-l'))); await z.evaluate(() => openHitRankAll()); await z.waitForTimeout(300); ok("순위표도 기존 표로 열린다", /적중률/.test(await T(z, "#modal")), (await T(z, "#modal")).slice(0, 120)); ok("오류 없음(자료 없음)", !z.er.length, z.er.slice(0, 2));

  /* ── 크기 · 어두운 화면 · 영어 ── */
  for (const [w, dark] of [[320, false], [360, true], [768, false], [1280, true]]) { const q = await open({ w, h: 860, dark }); await row(q); await q.evaluate(() => { document.querySelector('[data-hx="Bx"]').open = true; }); await q.waitForTimeout(300); const o = await over(q, "#hxHit,#hxHitX"), s = await split(q, ".hu .v,.hu-l .r"); await q.click('#hxHit .hu-t [data-l="kr"]'); await land(q, "kr"); ok(`${w}px${dark ? " 어두운 화면" : ""} — 넘침 없음 · 한국 전환`, !o.length && !s.length && !q.er.length, [o, s, q.er.slice(0, 2)]); await q.context().close(); }
  const e = await open({ q: "?lang=en" }); await row(e); await e.evaluate(() => { document.querySelector('[data-hx="Bx"]').open = true; openHitRankAll(); }); await e.waitForSelector("#huRank .hu-v"); await e.waitForTimeout(300); const ko = await e.evaluate(() => { const r = []; document.querySelectorAll("#hxHit,#hxHitX,.hu.pop").forEach(z => { const w = document.createTreeWalker(z, 4); while (w.nextNode()) if (/[가-힣]/.test(w.currentNode.data)) r.push(w.currentNode.data.trim()); }); return r; }); ok("영어 화면에 한글이 남지 않는다", !ko.length && !e.er.length, [ko.slice(0, 5), e.er.slice(0, 2)]); ok("영어 화면도 넘치지 않는다", !(await over(e, "#hxHit,#hxHitX,#huRank")).length, await over(e, "#hxHit,#hxHitX,#huRank"));
  await b.close(); srv.close(); console.log(`${n}개 중 실패 ${bad}`); process.exit(bad ? 1 : 0);
})().catch(e => { console.error("중단", e.message.slice(0, 400)); process.exit(1); });
