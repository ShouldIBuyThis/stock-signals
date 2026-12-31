#!/usr/bin/env node
/* 누르는 도중 늦게 온 자료로 화면이 다시 그려져도 누름이 사라지지 않는지 (표시 전용 · 산식과 무관)
   node tools/test-press.js [http://localhost:포트/index.html]   ·   BROWSER=webkit 이면 사파리 계열
   실제 마우스·손가락 누름으로 확인한다: 누르고 → 떼기 전에 renderSoon()/자료 도착 → 떼기 */
const { chromium, webkit } = require("playwright"), http = require("http"), fs = require("fs"), path = require("path");
const ROOT = path.join(__dirname, ".."), T = { ".html": "text/html", ".js": "text/javascript", ".json": "application/json", ".css": "text/css", ".svg": "image/svg+xml", ".webp": "image/webp", ".png": "image/png" };
let bad = 0; const ok = (n, c, m) => { console.log(`${c ? "✅" : "❌"} ${n}${m != null ? " — " + m : ""}`); if (!c) bad++; };

(async () => {
  let base = process.argv[2], srv = null;
  if (!base) {
    srv = http.createServer((q, r) => { const f = path.join(ROOT, decodeURIComponent(q.url.split("?")[0])); fs.readFile(f, (e, b) => { if (e) { r.writeHead(404); r.end(); return; } r.writeHead(200, { "content-type": T[path.extname(f)] || "application/octet-stream" }); r.end(b); }); });
    await new Promise(z => srv.listen(0, z)); base = `http://localhost:${srv.address().port}/index.html`;
  }
  const B = await (process.env.BROWSER === "webkit" ? webkit : chromium).launch(), errs = [];
  const open = async o => {
    const p = await (await B.newContext(Object.assign({ viewport: { width: 390, height: 844 } }, o))).newPage();
    p.on("pageerror", e => errs.push(e.message.slice(0, 120)));
    await p.route("**/*", r => new URL(r.request().url()).hostname === "localhost" ? r.continue() : r.abort());
    await p.goto(base);
    await p.waitForFunction(() => typeof state !== "undefined" && state.data && document.querySelector(".mu-sig"), null, { timeout: 60000 });
    await p.waitForTimeout(1500);
    return p;
  };
  const mid = async (p, s) => { const l = p.locator(s).first(); await l.scrollIntoViewIfNeeded(); const b = await l.boundingBox(); return [b.x + b.width / 2, b.y + b.height / 2]; };
  const reset = p => p.evaluate(() => { state.tab = "all"; state.view = "compact"; render(); });

  const p = await open({});
  /* 1. 전체순위 '펼쳐보기' — 누르는 도중 renderSoon() */
  const rank = async (redraw, hold) => {
    await reset(p); await p.waitForTimeout(300);
    const [x, y] = await mid(p, ".cx-seg [data-view=cards]");
    await p.evaluate(() => { window.__n = 0; if (!window.__r0) { window.__r0 = render; render = function () { window.__n++; return window.__r0.apply(this, arguments); }; } });
    await p.mouse.move(x, y); await p.mouse.down();
    if (redraw) await p.evaluate(() => renderSoon());
    await p.waitForTimeout(hold); const n0 = await p.evaluate(() => window.__n);
    await p.mouse.up(); await p.waitForTimeout(700);
    return p.evaluate(n => ({ view: state.view, cards: document.querySelectorAll(".cx-page .stock").length, during: n, after: window.__n }), n0);
  };
  let r = await rank(false, 60); ok("그냥 누름 → 카드가 열림", r.view === "cards" && r.cards > 0, JSON.stringify(r));
  r = await rank(true, 450);
  ok("누르는 도중 다시 그리기 요청 → 누름이 살아 있음", r.view === "cards" && r.cards > 0, JSON.stringify(r));
  ok("누르는 동안에는 다시 그리지 않음", r.during === 0, r.during + "번");
  ok("떼고 나서 미뤄 둔 그리기도 실행됨", r.after >= 2, r.after + "번");
  const bad0 = bad; for (let i = 0; i < 8; i++) { r = await rank(true, 160 + i * 30); if (r.view !== "cards" || !r.cards) { ok(`반복 ${i + 1}`, false, JSON.stringify(r)); } }
  ok("누르는 시간을 바꿔 8번 반복", bad === bad0);

  /* 2. 누르지 않을 때는 예전처럼 바로 그린다 · 떼는 신호를 놓쳐도 멈추지 않는다 */
  await reset(p); r = await p.evaluate(async () => { window.__n = 0; renderSoon(); await new Promise(z => setTimeout(z, 260)); return window.__n; });
  ok("누르지 않을 때는 바로 다시 그림", r === 1, r + "번");
  r = await p.evaluate(async () => { window.__n = 0; window.dispatchEvent(new Event("pointerdown")); renderSoon(); await new Promise(z => setTimeout(z, 1000)); const a = window.__n; await new Promise(z => setTimeout(z, 3600)); return [a, window.__n]; });
  ok("떼는 신호를 놓쳐도 4초 뒤에는 그림", r[0] === 0 && r[1] === 1, r.join("→"));
  r = await p.evaluate(async () => { window.__n = 0; window.dispatchEvent(new Event("pointerdown")); renderSoon(); await new Promise(z => setTimeout(z, 250)); window.dispatchEvent(new Event("pointercancel")); await new Promise(z => setTimeout(z, 60)); return window.__n; });
  ok("밀어서 넘기면 곧바로 그림", r === 1, r + "번");

  /* 3. 옵션·경제 탭 — 누르는 도중 자료가 도착 */
  await p.click('#tabs [data-tab="econ"]'); await p.waitForSelector("#ecTab [data-ec]", { timeout: 30000 }); await p.waitForTimeout(1500);
  r = await p.evaluate(async () => { const t0 = document.getElementById("ecTab"); window.dispatchEvent(new Event("pointerdown")); let hit = 0; const f = () => { hit++; }; afterPress(f); afterPress(f); const a = hit; window.dispatchEvent(new Event("pointerup")); window.dispatchEvent(new Event("click")); await new Promise(z => setTimeout(z, 60)); return { a, hit, same: t0 === document.getElementById("ecTab") }; });
  ok("같은 그리기는 한 번만 모아서 실행", r.a === 0 && r.hit === 1, JSON.stringify(r));
  await p.context().close();

  /* 4. 손가락 누름(터치) */
  const q = await open({ hasTouch: true, isMobile: process.env.BROWSER !== "webkit" ? true : undefined });
  await reset(q); await q.waitForTimeout(300);
  let [x, y] = await mid(q, ".cx-seg [data-view=cards]");
  await q.evaluate(() => { renderSoon(); }); await q.waitForTimeout(100); await q.touchscreen.tap(x, y); await q.waitForTimeout(800);
  r = await q.evaluate(() => ({ view: state.view, cards: document.querySelectorAll(".cx-page .stock").length }));
  ok("손가락으로 눌러도 카드가 열림", r.view === "cards" && r.cards > 0, JSON.stringify(r));
  ok("화면 오류 없음", !errs.length, errs.slice(0, 2).join(" / ") || "0건");
  await B.close(); if (srv) srv.close();
  console.log(bad ? `실패 ${bad}건` : "모두 통과"); process.exit(bad ? 1 : 0);
})().catch(e => { console.error("❌ " + e.message.slice(0, 400)); process.exit(1); });
