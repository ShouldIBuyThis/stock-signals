// Variables used by Scriptable.
// These must be at the very top of the file. Do not edit.
// icon-color: blue; icon-glyph: chart-line;
/* 지금이니? 아이폰 위젯 1.4.1 — 무료 앱 Scriptable에서 돌아간다.
   사이트를 읽기만 한다. 신호를 여기서 다시 계산하지 않고, 사이트 코드가 계산한 값을 그대로 옮긴다. 보내는 것은 없다.
   위젯의 Parameter 칸: 신호 / 경제 / 실적 / 종합(비워 두면 종합) / 브리핑 · 브리핑 2 · 브리핑 3(주간 브리핑) */
const VERSION = "1.4.1", HOUR = 36e5;
const SITE = "https://shouldibuythis.github.io/stock-signals/", RAW = "https://raw.githubusercontent.com/ShouldIBuyThis/stock-signals/main/";
const SMALL = RAW + "backtest/widget.json";   // 이 작은 파일이 있으면 이것만 받는다. 없으면 사이트를 숨은 창에서 연다
const UPDATE = "https://raw.githubusercontent.com/ShouldIBuyThis/stock-signals/claude/bear-market-winrate-analysis-2ysjph/widget/iphone/jigeumini.js";
const HEAD = "/* 보이지 않는 창을 위한 준비 — 사이트 코드보다 먼저 한 번 실행된다. 사이트 값은 건드리지 않는다.\n   1) 저장 공간을 이 창에서만 쓰는 빈 공간으로 바꾼다. 앱에서 사이트를 보며 고른 설정(미장만 보기 등)이 위젯 숫자를 바꾸지 않고, 위젯도 그 설정을 바꾸지 않는다.\n   2) 화면에 보일 때만 받는 자료(마켓 브리핑)를 바로 받게 한다. 사이트 코드에 이미 있는 예비 경로를 쓴다. */\n(function () {\n  function box() { var m = {}; return { getItem: function (k) { return Object.prototype.hasOwnProperty.call(m, k) ? m[k] : null; }, setItem: function (k, v) { m[k] = String(v); }, removeItem: function (k) { delete m[k]; }, clear: function () { m = {}; }, key: function (i) { return Object.keys(m)[i] || null; }, get length() { return Object.keys(m).length; } }; }\n  [\"localStorage\", \"sessionStorage\"].forEach(function (n) { try { var b = box(); Object.defineProperty(window, n, { configurable: true, get: function () { return b; } }); } catch (e) {} });\n  try { delete window.IntersectionObserver; } catch (e) {}\n  window.requestAnimationFrame = function (f) { return setTimeout(function () { f(performance.now()); }, 16); };\n})();\n";
const READ = "/* 지금이니 위젯 — 값 읽기 (읽기 전용)\n   보이지 않는 창에서 사이트를 그대로 연 뒤, 사이트가 스스로 계산해 화면에 그린 값만 옮겨 적는다.\n   신호·개수·순위·국면·수익률을 여기서 계산하거나 바꾸지 않는다. 확인하지 못한 값은 비워 둔다(null). */\n(function () {\n  if (window.__jg !== undefined) return;\n  window.__jg = null;\n  var RAW = \"https://raw.githubusercontent.com/ShouldIBuyThis/stock-signals/main/\", t0 = Date.now(), done = false;\n  var q = function (s, r) { return (r || document).querySelector(s); }, qa = function (s, r) { return [].slice.call((r || document).querySelectorAll(s)); };\n  var tx = function (e) { return e ? e.textContent.replace(/[\\s\\u200B]+/g, \" \").trim() : \"\"; }, num = function (v) { return typeof v === \"number\" && isFinite(v) ? v : null; };\n  var KO = [\"gold\", \"strict\", \"multi\", \"strong\"];   /* 사이트의 네 신호. 새 신호가 정식 승인되면 이 줄과 앱의 Grade 표에 한 칸만 더한다 */\n  function end(o) { if (!done) { done = true; window.__jg = JSON.stringify(o); } }\n  function json(p, local) {\n    var get = function (u) { return fetch(u, { cache: \"no-cache\" }).then(function (r) { if (!r.ok) throw new Error(\"HTTP \" + r.status); return r.json(); }); };\n    return get(RAW + p).catch(function (e) { if (local) return get(p); throw e; });\n  }\n  function soft(f) { try { return f(); } catch (e) { return null; } }\n\n  /* 원화 — 사이트가 가격 옆에 그리는 것과 같은 함수의 결과에서 괄호만 뗀다. 여기서 환율을 곱하지 않는다. 한국 종목·환율 미확인이면 비워 둔다 */\n  function won(s) { return soft(function () { var m = typeof wonS === \"function\" && /\\(([\\d,]+원)\\)/.exec(wonS(s, s.price)); return m ? m[1] : null; }); }\n  function rate(A) { return soft(function () { if (typeof fxAt !== \"function\") return null; var s = A.filter(isUsd)[0], o = s && fxAt(s.last_date); return o ? { d: o.d, r: o.r } : { d: null, r: null }; }); }\n\n  function signals(M, A) {\n    var all = q(\"[data-mu-all]\"); if (all && !M.MU.all) all.click();   /* '더 보기' — 사이트의 목록 순서를 끝까지 읽으려고 */\n    var kind = {}, n = { gold: 0, strict: 0, multi: 0, strong: 0 };\n    qa(\".mu-c3 .c3\").forEach(function (e) {\n      var k = e.dataset.k; if (KO.indexOf(k) < 0) return;\n      n[k] = parseInt(tx(q(\".ct b\", e)), 10) || 0;\n      qa(\".nms [data-rankgoto]\", e).forEach(function (b) { kind[b.dataset.rankgoto] = k; });\n    });\n    var order = qa(\".mu-c3 .k-gold .nms [data-rankgoto]\").map(function (b) { return b.dataset.rankgoto; });\n    qa(\".mu-list .mu-stk\").forEach(function (e) { var b = q(\"[data-rankgoto]\", e); if (b) order.push(b.dataset.rankgoto); });\n    Object.keys(kind).forEach(function (t) { order.push(t); });\n    order = order.filter(function (t, i) { return kind[t] && order.indexOf(t) === i; });\n    var sum = KO.reduce(function (a, k) { return a + n[k]; }, 0), big = /(\\d+)종목/.exec(tx(q(\".mu-big\"))), shown = big ? +big[1] : 0;\n    if (sum !== shown || order.length !== sum) throw new Error(\"신호 개수 불일치 \" + [sum, shown, order.length].join(\"/\"));   /* 화면의 합계와 다르면 저장하지 않는다 */\n    var by = {}; A.forEach(function (s) { by[s.ticker] = s; });\n    return { n: Object.assign({ all: sum }, n), st: order.map(function (t) { var s = by[t]; return { t: t, n: s.name || t, k: kind[t], p: fmtPrice(s), w: won(s), c: num(s.change_1d) }; }) };\n  }\n  function themes() {\n    var o = {};\n    qa(\".tfx-p\").forEach(function (p) {\n      var h = tx(q(\"h3\", p)), k = /미국/.test(h) ? \"us\" : /한국/.test(h) ? \"kr\" : null, dd = q(\".tfx-hc dd\", p); if (!k || !dd) return;\n      o[k] = qa(\".num\", dd).map(function (e) { var a = e.previousSibling; return [String(a ? a.textContent : \"\").replace(/^[\\s·]+|\\s+$/g, \"\"), e.textContent.trim().replace(\"-\", \"−\")]; });\n    });\n    return o;\n  }\n  function ai(M) {\n    var c = ((M.MU.eco && M.MU.eco.core) || []).filter(function (x) { return /^AI 종합/.test(x.title || \"\"); })[0]; if (!c) return null;\n    var R = c.rows || [], L = c.live || null, l = L && L.last, nm = function (r) { return r.name; };\n    return { asof: c.asof || null, rest: !!c.abstain, picks: c.abstain ? [] : R.filter(function (r) { return r.pick; }).map(nm), top: R.slice(0, 3).map(nm),\n      live: L ? { from: L.from, weeks: L.weeks, rest: L.rest } : null,\n      last: l ? { signal: l.signal, picks: (l.picks || []).map(nm), n: num(l.n), h: num(l.h), done: !!l.done, ret: num(l.ret) } : null };\n  }\n  function robots(L, F) {\n    if (!L || !L.bots || !F || !F.names || !F.acc || !(F.days || []).length) return null;   /* 한쪽이라도 못 받았으면 통째로 비운다 → 앱이 이전 값을 그대로 두고 '이전 자료'로 표시 */\n    var back = {}; ((L && L.bots) || []).forEach(function (b) { back[b.id] = b; });\n    var day = F && F.days && F.days.filter(function (d) { return d.eq; }).slice(-1)[0], pc = function (v) { return num(v) == null || !F.seed ? null : (v / F.seed - 1) * 100; };\n    /* 화면 순서는 사이트 로봇 목록 그대로(robot-log.json) · 운영 = 전진 기록 원본의 마지막 종가, 백테스트 = 로봇 화면의 누적 수익률 */\n    var ids = Object.keys((F && F.names) || {}), ord = ((L && L.bots) || []).map(function (b) { return b.id.replace(/^r/, \"\"); });\n    ids.sort(function (a, b) { return ord.indexOf(a) - ord.indexOf(b); });\n    var b0 = back[\"r\" + ids[0]] || {};\n    return { from: F ? F.start : null, asof: day ? day.d : null, days: F && F.days ? F.days.filter(function (d) { return d.eq; }).length : 0, qlive: day ? pc(day.eq.QQQ) : null, qback: num(b0.ixret) == null ? null : b0.ixret * 100, year: b0.frm || null, basof: L ? L.asof : null,\n      list: ids.map(function (i) { var b = back[\"r\" + i] || {}, a = (F.acc && F.acc[i]) || {}; return { i: i, n: F.names[i], live: day ? pc(day.eq[i]) : null, back: num(b.ret) == null ? null : b.ret * 100, held: (a.held || []).map(function (h) { return h.k; }) }; }) };\n  }\n  /* 옵션·경제 초보자 화면 — '종합 전체'나 '옵션·경제' 위젯을 붙였을 때만(window.__jgEco) 그 탭을 한 번 열고, 사이트가 그린 문장과 값을 그대로 옮긴다 */\n  function eco() {\n    var h = qa(\"#ecTab .oe-hl span\").map(tx).filter(Boolean); if (!h.length) return null;\n    var rg = q(\"#ecTab .oe-brief .oe-rg\"), day = /(\\d+)\\/(\\d+)/.exec(tx(q(\"#ecTab .oe-hd .oe-d\"))), ko = function (s) { return (/\\(([^)]+)\\)/.exec(s) || [])[1] || s; };\n    var tone = function (e) { return !e ? null : e.classList.contains(\"p\") ? \"p\" : e.classList.contains(\"c\") ? \"c\" : null; };\n    var ob = function (k) { var e = q(\"#ecTab .oe-obs .oe-ob.\" + k); return e ? { n: qa(\"b\", e).filter(function (b) { return !b.classList.contains(\"none\"); }).map(tx), w: tx(q(\"small\", e)) || null } : null; };\n    var st = qa(\"#ecTab .g4-st.g4-g > span\").map(tx), src = qa(\"#ecTab .g4-st.g4-src > span\").map(tx), NM = { btc: \"비트코인\", cnn: \"CNN\", ndx: \"나스닥\", gpr: \"긴장도\" };\n    var g = qa(\"#ecTab .g4-tabs button[data-g4k]\").map(function (b, i) {\n      var v = tx(q(\"b\", b)), d = /(\\d+)\\/(\\d+)\\s*$/.exec(src[i] || \"\");\n      return { k: b.dataset.g4k, n: NM[b.dataset.g4k] || tx(b).replace(v, \"\").trim(), v: /^\\d+$/.test(v) ? +v : null, s: ko(st[i] || \"\") || null, c: (/g4-([fgl]\\d?)/.exec((q(\"b\", b) || {}).className) || [])[1] || null, d: d ? d[1] + \".\" + d[2] : null };\n    });\n    var f = qa(\"#ecTab .oe-g .oe-c\").map(function (c) { var n = tx(q(\".k\", c)).replace(/[ⓘ?]/g, \"\").trim(), v = tx(q(\".v\", c)), b = q(\".s b\", c); return { n: n, v: v, s: ko(tx(b) || tx(q(\".s\", c))) || null }; }).filter(function (x) { return x.n; });\n    return { d: day ? day[1] + \".\" + day[2] : null, rg: tx(rg) || null, rt: tone(rg), h: h, p: tx(q(\"#ecTab .oe-brief .oe-p\")) || null, up: ob(\"p\"), dn: ob(\"c\"), g: g, f: f, nw: null };\n  }\n  function econ() {\n    if (!window.__jgEco) return Promise.resolve(null);\n    var b = q('#tabs [data-tab=\"econ\"]'); if (!b) return Promise.resolve(null); b.click();\n    var t = Date.now(), old = \"\", n = 0;\n    var page = new Promise(function (ok) {\n      (function f() {\n        var on = q(\"#ecTab .oe-hl\") && qa(\"#ecTab .g4-tabs button[data-g4k] b\").length > 0, now = on ? tx(q(\"#ecTab .oe-brief\")) + tx(q(\"#ecTab .g4-tabs\")) + tx(q(\"#ecTab .oe-g\")) : \"\";\n        n = now && now === old ? n + 1 : 0; old = now;\n        if (n >= 4) return ok(soft(eco)); if (Date.now() - t > 15000) return ok(on ? soft(eco) : null); setTimeout(f, 250);\n      })();\n    });\n    return Promise.all([page, json(\"backtest/market_banner.json\").catch(function () { return null; })]).then(function (r) {\n      var e = r[0], w = r[1] && r[1].news; if (!e || !w) return e;\n      var top = function (a) { return (a || []).slice(0, 3).map(function (x) { return [x.name, num(x.x)]; }).filter(function (x) { return x[0] && x[1] != null; }); };\n      e.nw = { d: w.date || null, g: top(w.g), m: top(w.m) }; return e;\n    });\n  }\n  /* 실적 캘린더 — 사이트 실적 탭과 같은 자료(종목마다 붙은 발표 날짜). 어제(미국 날짜)부터 뒤로만 옮긴다 */\n  function cal(A) {\n    var cs = state.data.calendar_status; if (!cs) return null;\n    var lo = new Date(Date.now() - 864e5).toLocaleDateString(\"en-CA\", { timeZone: \"America/New_York\" });\n    return { ok: !!cs.ok, l: A.filter(function (s) { return s.earnings && /^\\d{4}-\\d\\d-\\d\\d$/.test(s.earnings.date || \"\") && s.earnings.date >= lo; }).map(function (s) {\n      var e = s.earnings, kr = e.market === \"KR\"; return { t: s.ticker, n: s.name || s.ticker, d: e.date, w: kr ? \"\" : e.timing === \"BMO\" || e.timing === \"AMC\" ? e.timing : \"\", kr: kr, s: kr && e.estimated === false, h: !!s.earnings_hold };\n    }).sort(function (a, b) { return a.d < b.d ? -1 : a.d > b.d ? 1 : a.kr - b.kr || (a.t < b.t ? -1 : 1); }) };\n  }\n  function read() {\n    var M = window.__muKit, A = allStocks(), LV = { strong: \"강세\", neutral: \"중립\", caution: \"주의\", weak: \"약세\" };\n    var S = signals(M, A), bs = tx(q(\".mu-bs\")), kr = A.filter(function (s) { return /\\.K[SQ]$/.test(s.ticker) && s.market_level; })[0];\n    var o = { ok: 1, v: 1, gen: state.data.generated_at || null, n: S.n, st: S.st, fx: rate(A),\n      base: { us: (/미장 ([\\d.]+)/.exec(bs) || [])[1] || null, kr: (/국장 ([\\d.]+)/.exec(bs) || [])[1] || null },\n      rg: { us: LV[(state.data.market || {}).level] || null, kr: LV[kr && kr.market_level] || null },\n      say: M.MU.eco ? tx(q(\".mu-mk .mu-mid\")) || null : null, th: soft(themes) || {}, cal: soft(function () { return cal(A); }), ai: soft(function () { return ai(M); }), rb: null };\n    return Promise.all([json(\"backtest/robot-log.json\", true).catch(function () { return null; }), json(\"backtest/robot-forward.json\").catch(function () { return null; }), econ().catch(function () { return null; })])\n      .then(function (r) { o.rb = soft(function () { return robots(r[0], r[1]); }); if (window.__jgEco) o.eco = r[2]; o.ms = Date.now() - t0; end(o); });\n  }\n  /* 늦게 온 자료로 화면이 다시 그려지는 동안에는 읽지 않는다 — 같은 화면이 이어질 때(약 1.5초)만 값을 옮긴다 */\n  var sig = \"\", same = 0;\n  (function wait() {\n    if (done) return;\n    var on = false, late = Date.now() - t0;\n    try { on = typeof state !== \"undefined\" && state.data && allStocks().length > 0 && window.__muKit && !!q(\".mu-big\"); } catch (e) {}\n    if (on) {\n      var full = false; try { full = !!(window.__muKit.MU.eco && q(\".mu-mk .mu-mid\") && q(\".tfx-hc\") && TICKER_BT && SIGNAL_BT && !(typeof FX_ST === \"string\" && FX_ST === \"wait\")); } catch (e) {}\n      var now = qa(\".mu-c3,.mu-list,.mu-big,.mu-mk .mu-mid,.tfx-hc\").map(tx).join(\"|\"); same = now === sig ? same + 1 : 0; sig = now;\n      if (same >= 6 && (full || late > 20000)) {   /* 신호는 반드시, 나머지 자료는 20초까지 기다린다 */\n        try { read().catch(function (e) { end({ ok: 0, e: String(e && e.message || e) }); }); } catch (e) { end({ ok: 0, e: String(e && e.message || e) }); }\n        return;\n      }\n    }\n    if (late > 55000) return end({ ok: 0, e: \"사이트 화면이 열리지 않음\" });\n    setTimeout(wait, 250);\n  })();\n})();\n";
const GO = "/* 위젯에서 누른 곳으로 이동 — 사이트에 원래 있는 버튼과 함수를 그대로 부른다. GO와 TK는 앱이 앞에 붙인다. */\n(function (go, tk) {\n  var n = 0, $ = function (s) { return document.querySelector(s); }, id = (window.__jgGo = (window.__jgGo || 0) + 1);\n  function ready() { try { return typeof state !== \"undefined\" && state.data && allStocks().length > 0 && !!window.__muKit; } catch (e) { return false; } }\n  function tab(k) { var b = $('#tabs [data-tab=\"' + k + '\"]'); if (b && !b.classList.contains(\"on\")) b.click(); }\n  /* 늦게 채워지는 영역 때문에 자리가 밀리므로 약 10초 동안 맞춰 준다. 사용자가 화면을 만지면 바로 그만둔다 */\n  function to(list, open, card) {\n    var k = 0, off = false, stop = function () { off = true; }, ev = [\"touchstart\", \"wheel\", \"keydown\", \"mousedown\"];\n    ev.forEach(function (x) { addEventListener(x, stop, { passive: true, capture: true, once: true }); });\n    setTimeout(function f() {\n      if (off || id !== window.__jgGo) return;\n      var e = null; for (var i = 0; i < list.length && !e; i++) e = $(list[i]);\n      if (e && e.matches(\".tfx\")) e = e.closest(\".section\") || e;   /* 제목 줄부터 보이게 */\n      if (e) {\n        if (open && e.tagName === \"DETAILS\" && !e.open) { open = false; var s = e.querySelector(\"summary\"); if (s) s.click(); else e.open = true; }\n        var bar = $(\"header\"), top = bar && /sticky|fixed/.test(getComputedStyle(bar).position) ? bar.getBoundingClientRect().height : 0, d = e.getBoundingClientRect().top - top - 10;\n        if (card ? d < 0 || d > innerHeight * .7 : Math.abs(d) > 3) scrollTo(0, Math.max(0, scrollY + d));\n      }\n      if (++k < 32) setTimeout(f, 320); else ev.forEach(function (x) { removeEventListener(x, stop, true); });\n    }, card ? 1500 : 0);   /* 종목 카드는 사이트가 먼저 부드럽게 옮긴다 — 그래도 화면 밖일 때만 맞춘다 */\n  }\n  (function w() {\n    if (id !== window.__jgGo) return;\n    if (!ready()) { if (n++ < 200) setTimeout(w, 200); return; }\n    if (go === \"stock\") { gotoStock(tk, \"overall\"); return to(['.stock[data-tk=\"' + CSS.escape(tk) + '\"]'], false, true); }\n    if (go === \"robot\") { tab(\"help\"); return to(['details[data-hx=\"robot\"]'], true); }\n    if (go === \"econ\") { tab(\"econ\"); return to([\".oe-brief\", \"#ecTab\"]); }\n    if (go === \"weekly\") {   /* 그 주의 브리핑을 바로 연다. 아직 그 호가 없으면 첫 화면의 주간 브리핑 자리로 */\n      tab(\"theme\"); var z = 0;\n      weeklyLoad(); (function f() { if (id !== window.__jgGo) return; if (typeof WR !== \"undefined\" && WR.open) { if (/^wr-\\d{4}-\\d\\d-\\d\\d$/.test(tk)) WR.open(tk); } else if (z++ < 60) setTimeout(f, 200); })(); return;\n    }\n    if (go === \"cal\") {   /* 전체순위 → '실적' 정렬 = 실적 캘린더 */\n      tab(\"all\"); var m = 0;\n      (function f() { var b = $('.cx-sorts [data-sort=\"hold\"]'); if (b) { if (!b.classList.contains(\"on\")) b.click(); } else if (m++ < 25) setTimeout(f, 200); })();\n      return to([\".cx-cal\"]);\n    }\n    tab(\"theme\");\n    if (go === \"signals\") to([\".mu-sig\"]); else if (go === \"brief\") to([\".mu-mkt\"]); else if (go === \"ai\") to([\".mu-ai\", \".mu-mkt\"]); else if (go === \"theme\") to([\".tfx\"]); else scrollTo(0, 0);\n  })();\n})(GO, TK);\n";

// ── 저장과 받기
const fm = FileManager.local(), FILE = fm.joinPath(fm.documentsDirectory(), "jigeumini-widget.json");
function load() { try { return fm.fileExists(FILE) ? JSON.parse(fm.readString(FILE)) : {}; } catch (e) { return {}; } }
function save(s) { fm.writeString(FILE, JSON.stringify(s)); return s; }
const header = (r, k) => { const h = (r.response && r.response.headers) || {}; for (const x in h) if (x.toLowerCase() === k) return h[x]; return ""; };
/** 파일이 바뀌었는지 표시만 물어본다. 사이트 두 파일은 꼭 확인돼야 한다 */
async function ask() {
  const x = await Promise.all([SITE + "signals.json", SITE + "index.html", RAW + "backtest/econ_dash.json", RAW + "backtest/robot-forward.json", RAW + "backtest/market_banner.json", RAW + "backtest/fx.json"].map(async (u, i) => {
    try { const r = new Request(u); r.method = "HEAD"; r.timeoutInterval = 10; await r.load(); if (r.response.statusCode !== 200) throw new Error("HTTP " + r.response.statusCode); return header(r, "etag").replace(/^W\//, "") || header(r, "last-modified"); }
    catch (e) { if (i < 2) throw new Error("사이트에 연결하지 못함"); return "?"; }
  }));
  return VERSION + "|" + x.join("|");
}
/** 보이지 않는 창에서 사이트를 그대로 열고, 화면에 그려진 값을 옮겨 적는다. 사이트와 저장소 원본 말고는 연결을 막는다 */
async function read() {
  const q = new Request(SITE + "index.html"); q.timeoutInterval = 25; const html = await q.loadString();
  if (q.response.statusCode !== 200) throw new Error("HTTP " + q.response.statusCode);
  const from = "https://shouldibuythis.github.io https://raw.githubusercontent.com";
  const top = '<meta http-equiv="Content-Security-Policy" content="default-src ' + from + " 'unsafe-inline' 'unsafe-eval' data: blob:\"><script>window.__jgEco=1;" + HEAD + "</script><script>" + READ + "</script>";
  if (!/<head>/i.test(html)) throw new Error("사이트 화면이 열리지 않음");
  const wv = new WebView(); await wv.loadHTML(html.replace(/<head>/i, m => m + top), SITE);
  const out = await wv.evaluateJavaScript('(function(t){(function w(){if(window.__jg)completion(String(window.__jg));else if(Date.now()-t>' + (config.runsInWidget ? 22e3 : 58e3) + ')completion("");else setTimeout(w,200)})()})(Date.now())', true);
  if (!out) throw new Error("시간 안에 다 읽지 못함");
  const s = JSON.parse(out); if (!s.ok) throw new Error(s.e || "값을 읽지 못함"); return s;
}
async function small(st) {
  if (st.none && Date.now() - st.none < 24 * HOUR) return null;
  try { const r = new Request(SMALL); r.timeoutInterval = 12; const x = await r.loadString(); if (r.response.statusCode === 404) { st.none = Date.now(); return null; } const s = JSON.parse(x); return s.ok && s.v === 1 ? s : null; } catch (e) { return null; }
}
function keep(st, s, tags) {
  // 이번에 못 읽은 부분은 전에 받은 값을 '이전 자료'로 남긴다
  const p = st.snap; s.old = {}; if (p) for (const k of ["ai", "rb", "eco", "cal"]) if (!s[k] && p[k]) { s[k] = p[k]; s.old[k] = true; }
  st.snap = s; st.tags = tags; st.ok = st.full = Date.now(); delete st.fail; delete st.why; delete st.busy;
}
async function refresh(force) {
  const st = load();
  try {
    const s = await small(st);
    if (s) keep(st, s, "");
    else {
      const tags = await ask(), same = st.tags === tags;
      if (!force && st.snap && same && Date.now() - st.full < 24 * HOUR) { st.ok = Date.now(); delete st.fail; delete st.why; }
      else {
        // 위젯 안에서 같은 자료를 받다가 끝내지 못했으면(아이폰이 멈춤) 되풀이하지 않고 앱에서 받게 한다
        if (config.runsInWidget && st.busy && st.asked === tags && Date.now() - st.busy < 6 * HOUR) throw new Error("앱에서 받기");
        st.busy = Date.now(); st.asked = tags; save(st); keep(st, await read(), tags);
      }
    }
  } catch (e) { st.fail = Date.now(); st.why = String((e && e.message) || e); if (st.why !== "앱에서 받기" && !config.runsInWidget) delete st.busy; }
  const u = load(); for (const k of ["long", "type"]) if (u[k] === undefined) delete st[k]; else st[k] = u[k];   // 받는 사이에 앱에서 고른 설정을 지우지 않는다
  return save(st);
}
/** 사이트 자료가 바뀌는 때(한국시간) — 미국장 뒤 화~토 아침, 한국장 뒤 월~금 오후 */
function next(now) {
  const k = new Date(now + 9 * HOUR), mid = Date.UTC(k.getUTCFullYear(), k.getUTCMonth(), k.getUTCDate());
  for (let d = 0; d < 5; d++) { const day = new Date(mid + d * 24 * HOUR).getUTCDay(), t = (day > 1 ? [440, 470, 510] : []).concat(day > 0 && day < 6 ? [980, 1010, 1060] : []);
    for (const m of t) { const x = mid + d * 24 * HOUR + m * 6e4 - 9 * HOUR; if (x > now + 3 * 6e4) return x; } }
  return now + 12 * HOUR;
}

// ── 색과 글자: 갤럭시 위젯의 색표(values·values-night/colors.xml)를 그대로 쓴다. 앞 = 라이트, 뒤 = 다크
const PAL = { box: ["#E9EFF8", "#111823"], tile: ["#FFFFFF", "#1F2937"], well: ["#F3F6FB", "#273347"], ink: ["#191F28", "#F4F7FB"], sub: ["#6B7684", "#A3ADBE"], faint: ["#6E7885", "#95A1B4"], sub2: ["#434E5C", "#CBD3E0"], sub3: ["#525D6B", "#B7C1D1"], line: ["#E3E8F0", "#364357"], blue: ["#2F74E6", "#7FB2FF"],
  gold: ["#8A6A00", "#EBC02B"], strict: ["#7D52CB", "#B497F0"], multi: ["#2A68CB", "#7EB0F5"], strong: ["#13815D", "#50C69D"], gb: ["#EBC02B", "#EBC02B"], sb: ["#9067D8", "#9067D8"], mb: ["#397BDF", "#397BDF"], rb: ["#13815D", "#13815D"], ib: ["#5B9BF0", "#6F9EE8"],
  up: ["#E5484D", "#FF7A7A"], dn: ["#2F6FED", "#7FAAFF"], cau: ["#C9502F", "#F59A82"], pos: ["#1B7F55", "#5CCB98"], track: ["#E4E9F1", "#35425A"], cb: ["#E5825F", "#F08A74"], nb: ["#A9B4C4", "#6C7A90"], pb: ["#4FB388", "#4CC38A"], white: ["#FFFFFF", "#0F1622"] };
const HERO = ["#1D2B4B", "#2A4F94"], HC = { ink: "#FFFFFF", time: "#C3D3EE", side: "#D5E1F6", old: "#FFC3B0" };   // 머리 칸은 라이트·다크 같은 색
const C = k => HC[k.slice(2)] && k.startsWith("h_") ? new Color(HC[k.slice(2)]) : Color.dynamic(new Color(PAL[k][0]), new Color(PAL[k][1]));
const FONT = { 4: "regularSystemFont", 5: "mediumSystemFont", 6: "semiboldSystemFont", 7: "boldSystemFont" };
const G = [["gold", "황금", "황금신호", "gb"], ["strict", "기회", "기회신호", "sb"], ["multi", "정밀", "정밀신호", "mb"], ["strong", "매수", "매수신호", "rb"]];
const WD = ["일", "월", "화", "수", "목", "금", "토"];
/** 종합 위젯의 글씨 모양 세 가지(앱 메뉴에서 고르고 저장한다). txt 글 · name 종목명과 제목 · num 숫자의 크기 배율, b 굵기 단계, nb 종목명 굵기 단계, face 글꼴, deep 회색 글씨를 진하게, px 카드 안쪽 여백.
 *  다른 위젯을 그릴 때는 T가 비어 있어 예전 모양 그대로다 */
const TYPE = {
  base: { n: "기본형", s: "부드럽고 여유 있게", txt: .93, name: .93, num: 1, b: -1, nb: -1, px: 14 },
  clear: { n: "가독성형", s: "또렷한 글꼴 · 진한 글씨", txt: .97, name: .97, num: 1, b: 0, nb: 0, px: 14, face: "AppleSDGothicNeo-", deep: 1 },
  big: { n: "큰 글씨형", s: "종목명과 숫자를 크게", txt: .95, name: 1.12, num: 1.12, b: 0, nb: 1, px: 12, big: 1 } };
const DEEP = { sub: "sub2", faint: "sub3", h_time: "h_side" };
let T = null;
const isNum = (s, z) => /^[+−-]?[\d.,]+[%배]?$/.test(s) && (z >= 15 || String(s).length > 1);   // 순위 번호 1 · 2 · 3은 이름과 같은 크기
const isName = z => z >= 16 || (z >= 12 && z < 14.5);
const fz = (s, z) => { if (!T) return z; const k = isNum(s, z) ? (z < 12 ? 1 : T.num) : isName(z) ? T.name : T.txt; return Math.max(Math.min(z, 10.5), Math.round(z * k * 10) / 10); };
/** 글꼴: 가독성형만 아이폰에 들어 있는 애플 산돌고딕을 직접 쓴다 */
function face(w, z) { if (T && T.face) try { return new Font(T.face + { 4: "Regular", 5: "Medium", 6: "SemiBold", 7: "Bold" }[w], z); } catch (e) {} return Font[FONT[w]](z); }
/** 글자 폭 어림(실제 아이폰 화면에서 잰 폭보다 조금 넉넉하게) */
const len = (s, z) => { let n = 0; z = fz(s, z); for (const c of String(s)) n += /[\u1100-\u11ff\u3000-\u9fff\uac00-\ud7ff]/.test(c) ? .9 : /[A-Z%₩$+−&]/.test(c) ? .7 : /[0-9a-z–]/.test(c) ? .6 : .3; return n * z; };
const pct = (v, d = 2) => v == null ? "–" : Math.abs(v) < .5 * 10 ** -d ? (0).toFixed(d) + "%" : (v > 0 ? "+" : "−") + Math.abs(v).toFixed(d) + "%";
const dir = v => v == null || Math.abs(v) < .005 ? "sub" : v > 0 ? "up" : "dn";
const sign = p => p[0] === "+" ? "up" : /^[−-]/.test(p) ? "dn" : "sub";
const hi = z => Math.round(z * (T && T.big && z >= 12 ? 1.12 : 1) * 1.28);   // 글자 한 줄이 차지하는 높이
function text(box, s, z, k, w, min) { const t = box.addText(String(s)); w = w || 5; if (T && !isNum(s, z)) w = Math.max(4, Math.min(7, w + (w > 4 ? isName(z) ? T.nb : T.b : 0))); t.font = face(w, fz(s, z)); k = k || "ink"; t.textColor = C((T && T.deep && DEEP[k]) || k); t.lineLimit = 1; t.minimumScaleFactor = min || .75; return t; }
function link(go, tk) { const u = URLScheme.forRunningScript(); return u + (u.includes("?") ? "&" : "?") + "go=" + go + (tk ? "&tk=" + encodeURIComponent(tk) : ""); }
/* 폭은 정해 두지 않는다(0). 안에 늘어나는 여백이 하나 있으면 위젯의 실제 폭에 맞춰진다 — 그래서 기종을 잘못 짐작해도 가장자리가 잘리지 않는다 */
function row(box, h, w, go, tk) { const r = box.addStack(); r.layoutHorizontally(); r.centerAlignContent(); if (h || w) r.size = new Size(w || 0, h || 0); if (go) r.url = link(go, tk); return r; }
function col(box, w, h, go) { const r = box.addStack(); r.layoutVertically(); if (h || w) r.size = new Size(w || 0, h || 0); if (go) r.url = link(go); return r; }
function chip(box, w, h, k) { const b = box.addStack(); b.size = new Size(Math.max(w, 1), h); b.cornerRadius = Math.min(w, h) / 2; b.backgroundColor = C(k); b.addSpacer(); return b; }
/** 가로 막대. wide = 칸의 실제 폭에 맞춰 늘어난다(거의 가득 찬 막대는 늘어나는 여백이 밀어내므로 폭을 정한다) */
function meter(box, w, h, share, k, wide) { const b = box.addStack(), n = Math.round(w * Math.max(0, Math.min(1, share))), m = n > 0 ? Math.max(n, h) : 0, e = wide && w - m > 9; b.layoutHorizontally(); b.size = new Size(e ? 0 : w, h); b.cornerRadius = h / 2; b.backgroundColor = C("track"); if (m) chip(b, m, h, k); if (e) b.addSpacer(); else if (w > m) b.addSpacer(w - m); }
/** 둥근 카드 하나 */
function tile(box, h, go, x = T ? T.px : 13, y = 0, k = "tile") { const c = col(box, 0, h, go); c.backgroundColor = C(k); c.cornerRadius = k === "tile" ? (T ? 19 : 16) : T ? 14 : 11; c.setPadding(y, x, y, x); return c; }
/** 오른쪽 끝에 맞춘 글자 칸. 늘어나는 여백(8포인트부터)을 두면 숫자가 줄어들 만큼 좁은 칸은 남는 만큼만 고정 여백을 둔다 */
function end(box, h, w, s, z, k, b) { const c = row(box, h, w), n = len(s, z); n * .97 > w - 8 ? c.addSpacer(Math.max(0, w - n * 1.08)) : c.addSpacer(); text(c, s, z, k, b); return c; }
/** 좁은 자리: 이름 뒤의 괄호 설명을 뺀다(다른 종목과 헷갈리면 그대로) */
function nick(S, n, w, z) { const s = n.replace(/\([^)]{3,}\)$/, "").trim(); return len(n, z) <= w || !s || S.st.some(x => x.n !== n && x.n.startsWith(s)) ? n : s; }
/** 이름 줄에 쓰는 짧은 이름 — 갤럭시와 같이 미국은 티커, 한국은 이름 */
const brief = s => /^[A-Z-]+$/.test(s.t) ? s.t : s.n;
/** 이름을 폭에 맞춰 여러 줄로. 넘치면 마지막 줄에 '외 N' */
function pack(names, w, z, max) {
  const out = []; let i = 0;
  while (i < names.length && out.length < max) {
    const last = out.length === max - 1; let s = names[i++];
    while (i < names.length) { const t = s + " · " + names[i], left = names.length - i - 1; if (len(t + (last && left ? " 외 " + left : ""), z) > w) break; s = t; i++; }
    if (last && i < names.length) s += " 외 " + (names.length - i);
    out.push(s);
  }
  return out;
}
/** 등급별로 줄을 나눈다: 등급마다 한 줄은 두고, 남는 줄은 높은 등급부터 */
function grades(S, w, z, lines) {
  const g = G.map(x => ({ g: x, n: S.st.filter(s => s.k === x[0]).map(brief) })).filter(x => x.n.length); let free = Math.max(0, lines - g.length);
  return g.slice(0, lines).map(x => { const need = pack(x.n, w, z, 99).length, m = Math.min(need, 1 + free); free -= m - 1; return { g: x.g, rows: pack(x.n, w, z, m) }; });
}
const tagw = z => Math.ceil(len("황금", z)) + 8;
const lines = (S, w, z) => grades(S, w - tagw(z), z, 99).reduce((a, x) => a + x.rows.length, 0);
function names(box, S, w, z, n, high) {
  const k = tagw(z);
  for (const x of grades(S, w - k, z, n)) x.rows.forEach((s, i) => { const r = row(box, high, 0, "signals"), a = row(r, high, k); if (!i) text(a, x.g[1], z - .5, x.g[0], 7); a.addSpacer(); text(r, s, z, "ink", 5); r.addSpacer(); });
}
const two = n => String(n).padStart(2, "0");
/** 종합 위젯과 주간 브리핑(1 · 2 · 3)이 같이 쓰는 한 장의 규격. 위젯 크기가 같으면 늘 같다: P 바깥 여백 · gap 카드 사이 · head 머리 칸 높이 · hx 머리 칸 안여백 · tx 카드 안여백(모두 포인트) */
function frame(f, tall, y, H) { const s = f === "small", m = f === "medium"; return { P: 7, gap: s || m ? 5 : tall ? 6 : 4, head: s ? 56 : m ? (H < 138 ? 38 : 42) : (tall ? 70 : 56) + (y.big ? 7 : 0), hx: s ? 11 : y.px, tx: s ? 10 : m ? 11 : y.px }; }
/** 폭이 정해진 좁은 칸의 한가운데에 글자 하나(날짜 · 요일). 늘어나는 여백은 아이폰이 양쪽에 8포인트씩 먼저 떼어 두 자리 숫자가 잘리므로, 글자 자리를 먼저 두고 남는 만큼만 고정 여백으로 채운다 */
function spot(box, h, w, s, z, k, b) { const c = row(box, h, w), p = Math.max(0, Math.floor(w - len(s, z) * 1.12 - 1) / 2); if (p) c.addSpacer(p); const t = text(c, s, z, k, b); if (p) c.addSpacer(p); return [c, t]; }
/** 자료 시각과 확인 시각 */
function stamp(st, long) {
  const g = String(st.snap.gen || ""); if (g.length < 16) return st.fail ? "이전 자료" : "";
  const today = new Date(Date.now() + 9 * HOUR).toISOString().slice(0, 10), day = g.slice(5, 10).replace("-", "."), t = g.slice(11, 16), a = long ? day + " " + t : g.slice(0, 10) === today ? t : day;
  if (st.fail) return "이전 자료 " + a; const o = st.ok && new Date(st.ok + 9 * HOUR); return long ? a + " 자료" + (o ? " · " + two(o.getUTCHours()) + ":" + two(o.getUTCMinutes()) + " 확인" : "") : a;
}
const regime = S => "미국 " + ((S.rg && S.rg.us) || "–") + " · 한국 " + ((S.rg && S.rg.kr) || "–");
const count = S => S.n.all ? "신호 " + S.n.all + "종목" : "켜진 신호 없음";
/** 신호 종류별 비율 막대 한 장(투명 바탕). 놓이는 칸의 폭에 맞춰 늘고 준다 */
function ratio(S, w) {
  const on = G.filter(g => S.n[g[0]]), room = w - 3 * (on.length - 1), sum = on.reduce((a, g) => a + S.n[g[0]], 0), d = new DrawContext(); d.size = new Size(w, 6); d.opaque = false; d.respectScreenScale = true;
  const min = on.map(g => Math.max(8, room * S.n[g[0]] / sum)), over = min.reduce((a, b) => a + b, 0) / room; let x = 0;
  on.forEach((g, i) => { const k = min[i] / over, p = new Path(); p.addRoundedRect(new Rect(x, 0, k, 6), 3, 3); d.addPath(p); d.setFillColor(new Color(PAL[g[3]][0])); d.fillPath(); x += k + 3; }); return d.getImage();
}
/** 누르면 앱에서 새로 받는 동그란 버튼 */
function again(r, z) { const b = row(r, z, z, "get"); b.cornerRadius = z / 2; b.backgroundColor = new Color("#FFFFFF", .16); b.addSpacer(); const i = b.addImage(SFSymbol.named("arrow.clockwise").image); i.imageSize = new Size(z * .52, z * .52); i.tintColor = new Color("#FFFFFF"); b.addSpacer(); }
/** 파란 머리 칸. o = { h 높이, x 좌우 안여백, rows: [칸을 채우는 함수…], bar 비율 막대, W 안쪽 폭 } */
function hero(box, st, o) {
  const c = col(box, 0, o.h, o.go), g = new LinearGradient(); g.colors = HERO.map(x => new Color(x)); g.locations = [0, 1]; g.startPoint = new Point(0, 0); g.endPoint = new Point(1, 1);
  c.backgroundGradient = g; c.cornerRadius = T ? 19 : 16; const px = o.x || (T ? T.px : 13); c.setPadding(0, px, 0, px); c.addSpacer();
  o.rows.forEach((x, i) => { if (i) c.addSpacer(o.gap || 2); const r = row(c, x[0]); x[1](r); });
  if (o.bar && st.snap.n.all) { c.addSpacer(o.gap ? o.gap + 2 : 4); const r = row(c, 8); r.addImage(ratio(st.snap, o.W)); r.addSpacer(0); }
  c.addSpacer(); return c;
}
const title = (st, s, z, long, btn) => r => { text(r, s, z, "h_ink", 7); r.addSpacer(); text(r, stamp(st, long), z - 2, st.fail ? "h_old" : "h_time", 5); if (btn) { r.addSpacer(7); again(r, btn); } };
const tone = g => g.c === "l" ? ["sub", "nb"] : /^(f0|f1|g2|g3|g4)$/.test(g.c) ? ["cau", "cb"] : /^f[34]$/.test(g.c) ? ["pos", "pb"] : ["sub", "ib"];
const md = s => { const p = s.split("-"); return +p[1] + "." + +p[2]; };
const wd = s => WD[new Date(s + "T00:00:00Z").getUTCDay()];
const val = g => g.v == null ? "–" : String(g.v);
const phase = (E, old) => r => { if (old) text(r, "이전 자료", 11.5, "cau", 6); else if (E && E.rg) text(r, E.rg, 11.5, E.rt === "c" ? "cau" : E.rt === "p" ? "pos" : "blue", 6); };

// ── 여러 위젯이 같이 쓰는 칸
/** 낱말 사이에서만 줄을 나눈다(아이폰에 맡기면 낱말 중간이 잘린다). 모자라면 마지막 줄이 남은 글을 갖고 줄여 쓴다 */
function wrap(s, z, w, n) { const a = String(s).split(" "), out = [""]; for (const x of a) { const i = out.length - 1, t = out[i] ? out[i] + " " + x : x; if (out[i] && out.length < n && len(t, z) > w) out.push(x); else out[i] = t; } return out; }
/** 공포·탐욕·긴장도 네 칸: 이름(날짜) / 숫자와 가로 막대 / 상태. n = 한 줄에 놓는 칸 수 */
function gauges(box, E, W, h, n, big = 16, tight) {
  const lo = tight ? 12.6 : hi(10.5), mid = tight ? Math.ceil(big * (T && T.big ? 1.12 : 1) * 12) / 10 : hi(big) - 1;   // tight = 낮은 칸: 줄 높이를 글자에 맞추고 위아래 여백을 카드에 남긴다
  const L = E.g.slice(0, 4), sp = n > 2 ? 9 : 12, cw = (W - sp * (n - 1)) / n;
  const days = L.filter(g => g.d && g.d !== E.d), up = days.every(g => len(g.n, 10.5) + len(g.d, 9.5) + 9 <= cw);
  for (let k = 0; k < L.length; k += n) {
    if (k) box.addSpacer(tight ? 3 : 5); const r = row(box, h, 0, "econ");
    L.slice(k, k + n).forEach((g, i) => { if (i) r.addSpacer(sp); const t = tone(g), old = g.c === "l", c = col(r, 0, h); if (!tight) c.addSpacer();
      const late = g.d && g.d !== E.d ? g.d : "", fits = late && up;
      const a = row(c, lo); text(a, g.n, 10.5, "sub", 5); a.addSpacer(); if (fits) text(a, late, 9.5, "faint", 5);
      const b = row(c, mid), m = cw - len(val(g), big) * 1.12 - 6; text(b, val(g), big, old ? "sub" : "ink", 7, .9); b.addSpacer(5); if (m > 8) meter(b, m, 5, (g.v || 0) / 100, t[1]);
      const s = row(c, lo); text(s, (g.s || "확인 필요") + (late && !fits ? " " + late : ""), 10.5, t[0], 6, .7); s.addSpacer(); if (!tight) c.addSpacer(); });
  }
}
/** 관찰 이름이 여럿이면 첫 이름과 나머지 수. 사이트 카드는 이름을 둘만 적고 나머지는 이유 글의 '외 N개'로 알려주므로 그 수도 더한다 */
function firstOf(o) { const a = o.n, r = a.length - 1 + +((/외 (\d+)개/.exec(o.w || "") || [])[1] || 0); return a[0] + (r > 0 ? " 외 " + r : ""); }
/** 긍정적·주의 관찰 카드 두 장. lines = 테마 이름 줄 수, why = 이유 줄 수 */
function watch(box, E, h, lines, why, k = "well", w = 120) {
  const r = row(box, h, 0, "econ");
  if (!lines) {   // 글 길이에 맞춰 두 칸의 폭을 나눈다
    const t = [E.up, E.dn].map(o => { const a = o && o.n || []; return a.length ? firstOf(o) : "지금은 없어요"; }), n = t.map(x => len(x, 12) + 46), all = 2 * w + 26, a = Math.round(Math.max(76, Math.min(all - 76, n[0] + (all - n[0] - n[1]) / 2)));
    [["긍정", "pos"], ["주의", "cau"]].forEach((o, i) => { if (i) r.addSpacer(6); const c = tile(r, h, null, 9, 0, k); if (!i) c.size = new Size(a, h); c.addSpacer(); const x = row(c, hi(12)); text(x, o[0], 11, o[1], 7); x.addSpacer(6); text(x, t[i], 12, "ink", 6, .7); x.addSpacer(); c.addSpacer(); }); return;
  }
  [["긍정적 관찰", E.up, "pos"], ["주의 관찰", E.dn, "cau"]].forEach((o, i) => { if (i) r.addSpacer(k === "well" ? 7 : 5); const c = tile(r, h, null, k === "well" ? (T ? T.px - 2 : 10) : 13, 0, k), a = o[1] && o[1].n || []; c.addSpacer();
    const x = row(c, hi(11)); text(x, o[0], 11, o[2], 7); x.addSpacer();
    if (!a.length) { const y = row(c, hi(12)); text(y, "지금은 없어요", 12, "sub"); y.addSpacer(); }
    else if (lines > 1) a.slice(0, 2).forEach(s => { const y = row(c, hi(12.5)); text(y, s, 12.5, "ink", 6, w < 110 ? .6 : 0); y.addSpacer(); });
    else { const y = row(c, hi(12.5)); text(y, firstOf(o[1]), 12.5, "ink", 6, w < 110 ? .6 : 0); y.addSpacer(); }
    if (why && o[1] && o[1].w) { c.addSpacer(1); wrap(o[1].w, 10.5, w, why).forEach(t => { const y = row(c, 13); text(y, t, 10.5, "faint", 4); y.addSpacer(); }); }
    c.addSpacer(); });
}
function news(E, n) { const N = E && E.nw; if (!N) return null; const g = N.g || [], m = (N.m || []).filter(x => !g.some(y => y[0] === x[0])); let a = 0, b = 0; while (a + b < n && (a < g.length || b < m.length)) if (a < g.length && (a <= b || b >= m.length)) a++; else b++; return g.slice(0, a).map((x, i) => [i ? "" : "세계", x]).concat(m.slice(0, b).map((x, i) => [i ? "" : "미국 증시", x])); }
/** 한 줄에 들어가는 만큼: '이란 전쟁 1.8배 · 관세 1.5배' */
function many(x, w, z) { const a = x.map(y => y[0] + " " + y[1].toFixed(1) + "배"); while (a.length > 1 && len(a.join(" · "), z) > w) a.pop(); return a.join(" · "); }

// ── 신호 집중
function signals(w, st, B) {
  const S = st.snap, { W, H, f, R } = B, n = S.n;
  if (f === "small") { smallHero(w, st, B); w.addSpacer(5); const t = tile(w, 0, null, 10), h = H - 61, q = Math.floor((h - 8) / 14.5); t.addSpacer(); if (!n.all) { const r = row(t, 32), x = text(r, "지금 켜진 신호가 없어요", 11.5, "sub"); x.lineLimit = 2; r.addSpacer(); } else names(t, S, W - 20, 11.5, q, Math.min(14.5, (h - 16) / q)); t.addSpacer(); return; }
  const used = f === "medium" ? mediumHero(w, st, B) : bigHero(w, st, B, B.tall); w.addSpacer(B.gap);
  const t = tile(w, 0, "signals", 13); t.addSpacer(); const h = H - used - B.gap - 16;
  if (!n.all) { const r = row(t, 20); r.addSpacer(); text(r, "지금 켜진 신호가 없어요", 13, "sub"); r.addSpacer(); } else list(t, S, R, h, f === "medium"); t.addSpacer();
}
function list(w, S, W, H, mid) {
  const half = (W - 16) / 2, order = G.flatMap(g => S.st.filter(s => s.k === g[0]).map(s => ({ s, g })));
  const cell = (r, x, cw, price, h) => { const c = row(r, h, 0, "stock", x.s.t); chip(c, 3, 12, x.g[3]); c.addSpacer(6); text(c, price && !x.s.w ? x.s.n : nick(S, x.s.n, price ? cw - 129 - len(x.s.p, 11.5) : cw - 60, 12.5), 12.5, "ink", 6, cw < 125 ? .58 : 0); c.addSpacer(); if (price) { text(c, x.s.p, 11.5, "sub", 5); if (x.s.w) end(c, h, 60, x.s.w, 10.5, "faint", 5); c.addSpacer(6); } end(c, h, 50, pct(x.s.c), 12, dir(x.s.c), 6); };
  const more = (r, k, n, h) => { const c = row(r, h, 0, "signals"); text(c, "외 " + n + "종목", 11.5, k, 6); c.addSpacer(); };
  if (mid) {
    const rows = Math.max(1, Math.min(Math.ceil(order.length / 2), Math.floor(H / 16))), h = Math.min(21, Math.floor(H / rows)), fit = rows * 2, show = order.length > fit ? fit - 1 : order.length;
    for (let i = 0; i < rows; i++) { const r = row(w, h); [i, i + rows].forEach((k, j) => { if (j) r.addSpacer(16); if (k < show) cell(r, order[k], half, false, h); else if (k === show && order.length > show) more(r, "sub", order.length - show, h); else row(r, h).addSpacer(); }); }
    return;
  }
  /** 두 칸으로 나눌 때: 이름 아래에 가격과 원화를 작게 */
  const pair = (r, x, cw, h) => { const c = row(r, h, 0, "stock", x.s.t), d = cw - 9; chip(c, 3, h - 7, x.g[3]); c.addSpacer(6); const v = col(c, 0, h); v.addSpacer(); const a = row(v, 15); text(a, nick(S, x.s.n, d - 50, 12), 12, "ink", 6); a.addSpacer(); text(a, pct(x.s.c), 11.5, dir(x.s.c), 6); const b = row(v, 12); text(b, x.s.p + (x.s.w ? " · " + x.s.w : ""), 10, "sub", 5); b.addSpacer(); v.addSpacer(); };
  const both = (r, a, b, h) => { pair(r, a, half, h); r.addSpacer(16); if (b) pair(r, b, half, h); else row(r, h).addSpacer(); };
  const top = (x, h) => { const t = row(w, h, 0, "signals"); text(t, x.g[2], 11.5, x.g[0], 7); t.addSpacer(5); text(t, x.a.length, 11.5, "sub", 6); t.addSpacer(); };
  // 등급별로 묶어서. 자리가 되면 한 줄에 하나(가격까지), 모자라면 두 칸(이름 아래 가격), 더 모자라면 이름만, 그래도 모자라면 낮은 등급부터 '외 N'
  const g = G.map(x => ({ g: x, a: order.filter(o => o.g === x), m: 0 })).filter(x => x.a.length), low = H - 15, one = W < 270 || (order.length + g.length) * 20 <= low, wide = W >= 270, per = one ? 1 : 2;
  const hh = one ? Math.max(20, Math.min(27, Math.floor(low / (order.length + g.length)))) : 21, rows = Math.floor((low - g.length * hh) / hh);
  const n2 = g.reduce((a, x) => a + Math.ceil(x.a.length / 2), 0), h2 = Math.min(35, Math.floor((low - g.length * 17) / n2)), pairs = !one && wide && h2 >= 28;
  // 제목 줄까지는 못 넣을 때: 중형처럼 제목 없이 색 막대로만 나누고(위 머리 칸이 색 풀이) 가격·원화를 지킨다
  const n3 = Math.ceil(order.length / 2), h3 = Math.min(35, Math.floor(low / n3)), flat = !one && !pairs && wide && h3 >= 28;
  if (flat) for (let i = 0; i < n3; i++) both(row(w, h3), order[i], order[i + n3], h3);
  if (pairs) g.forEach(x => { top(x, 17); for (let i = 0; i < x.a.length; i += 2) both(row(w, h2), x.a[i], x.a[i + 1], h2); });
  let free = rows - g.length; g.forEach(x => { const need = Math.ceil(x.a.length / per); x.m = Math.min(need, 1 + Math.max(0, free)); free -= x.m - 1; });
  if (!pairs && !flat) g.forEach(x => { top(x, hh);
    const fit = x.m * per, show = x.a.length > fit ? fit - 1 : x.a.length;
    for (let i = 0; i < x.m; i++) { const r = row(w, hh); for (let j = 0; j < per; j++) { const k = i * per + j; if (j) r.addSpacer(16); if (k < show) cell(r, x.a[k], one ? W : half, one, hh); else if (k === show && x.a.length > show) more(r, x.g[0], x.a.length - show, hh); else row(r, hh).addSpacer(); } } });
  w.addSpacer(2); const b = S.base || {}, e = row(w, 13); text(e, "가격은 종가" + (b.us ? " · 미국 " + b.us : "") + (b.kr ? " · 한국 " + b.kr : "") + ((one || pairs || flat) && S.fx ? " · 환율 " + (S.fx.d ? S.fx.d.slice(5).replace("-", ".") : "미확인") : ""), 10, "faint"); e.addSpacer();
}

// ── 머리 칸 크기별. 돌려주는 값 = 쓴 높이
function smallHero(w, st, B, name) { hero(w, st, { h: 56, x: 11, W: B.W - 22, bar: !name, rows: name ? [[16, title(st, name, 12.5)]] : [[14, title(st, "지금이니?", 11.5)], [T && T.big ? 23 : 19, r => { text(r, st.snap.n.all ? count(st.snap) : "신호 없음", 16, "h_ink", 7); r.addSpacer(); }]] }); return 56; }
function mediumHero(w, st, B) {
  const S = st.snap, h = B.H < 138 ? 38 : 42; hero(w, st, { h, W: B.R, bar: true, go: "signals", rows: [[T && T.big ? 23 : 19, r => { text(r, count(S), 16, "h_ink", 7); if (!st.fail) { r.addSpacer(8); text(r, regime(S), 11, "h_side", 5); } r.addSpacer(); text(r, stamp(st), 11, st.fail ? "h_old" : "h_time", 5); r.addSpacer(7); again(r, 19); }]] }); return h;
}
function bigHero(w, st, B, rich, h = rich ? 74 : 60) {
  const S = st.snap; hero(w, st, { h, W: B.R, bar: true, go: "signals", gap: rich && h > 70 ? 3 : 0, rows: [[rich ? 23 : 19, title(st, "지금이니?", rich ? 13.5 : 13, true, rich ? 23 : 19)], [(rich ? 21 : 18) + (T && T.big ? 4 : 0), r => { text(r, count(S), rich ? 18 : 16, "h_ink", 7); r.addSpacer(); text(r, regime(S), rich ? 12.5 : 12, "h_side", 5); }]] }); return h;
}

// ── 옵션·경제 집중
function economy(w, st, B) {
  const S = st.snap, E = S.eco, { W, H, f, R } = B, old = S.old && S.old.eco;
  if (!E) { const h = f === "small" ? smallHero(w, st, B, "옵션·경제") : 42; if (f !== "small") hero(w, st, { h, W: R, rows: [[20, title(st, "옵션·경제", 14, false, 20)]] }); w.addSpacer(B.gap); const t = tile(w, 0), r = row(t, 34), x = text(r, "옵션·경제 요약을 아직 받지 못했어요", 12, "sub"); x.lineLimit = 2; r.addSpacer(); return; }
  if (f === "small") { hero(w, st, { h: 34, x: 11, W: W - 22, rows: [[16, title(st, "공포·탐욕", 12.5)]] }); w.addSpacer(5); const nar = W < 130, t = tile(w, 0, null, nar ? 8 : 11), h = (H - 39 - 16) / 4; t.addSpacer(); E.g.slice(0, 4).forEach(g => { const q = tone(g), r = row(t, h); text(r, g.n, 11.5, "sub", 5); r.addSpacer(); text(r, val(g), 15, g.c === "l" ? "sub" : "ink", 7); r.addSpacer(5); const k = row(r, h, nar ? 46 : 52); text(k, (g.s || "확인 필요") + (g.d && g.d !== E.d ? " " + g.d : ""), 10.5, q[0], 6, .6); k.addSpacer(); }); t.addSpacer(); return; }
  // 머리 칸에 한 줄 결론과 국면, 대형은 덧붙인 설명까지
  const say = E.h.join(" "), tag = old ? "이전 자료" : E.rg || "", m = f === "medium", z = Math.max(12, Math.min(m ? 14 : 15.5, (m ? 14 : 15.5) * (R - 2) / len(say, m ? 14 : 15.5))), sub = (E.d ? E.d + " 미국 마감 · " : "") + (E.p || ""), sub2 = m ? [] : wrap(sub, 11, R, 2), sl = sub2.length;
  const hh = m ? 46 : 22 + 3 + hi(z) + sl * 17 + 14;
  hero(w, st, { h: hh, W: R, gap: m ? 1 : 3, go: "econ", rows: [[m ? 17 : 22, r => { text(r, "옵션·경제", m ? 11.5 : 13, m ? "h_side" : "h_ink", 7); if (tag) { r.addSpacer(7); text(r, tag, m ? 11 : 12, old ? "h_old" : "h_side", 6); } r.addSpacer(); text(r, stamp(st, !m), 11, st.fail ? "h_old" : "h_time", 5); r.addSpacer(7); again(r, m ? 17 : 22); }], [hi(z), r => { text(r, say, z, "h_ink", 7); r.addSpacer(); }]].concat(sub2.map(t => [14, r => { text(r, t, 11, "h_side", 5); r.addSpacer(); }])) });
  w.addSpacer(B.gap); let left = H - hh - B.gap;
  if (m) { const r = row(w, left, 0, "econ"); E.g.slice(0, 4).forEach((g, i) => { if (i) r.addSpacer(5); card(r, g, E, (W - 15) / 4, left, 21, 8); }); return; }
  // 대형: 게이지 네 장(두 장씩) → 관찰 두 장 → 뉴스. 긴 위젯은 관찰 이유와 뉴스 줄을 더 쓴다
  const gh = Math.min(left > 400 ? 86 : 74, Math.max(56, Math.floor((left - 10 - 50 - 68 - 5) / 2))), on = [0, 2]; on.forEach((k, j) => { const r = row(w, gh, 0, "econ"); E.g.slice(k, k + 2).forEach((g, i) => { if (i) r.addSpacer(5); card(r, g, E, (W - 5) / 2, gh, gh > 80 ? 27 : gh > 64 ? 24 : 20, 13, true); }); w.addSpacer(5); });
  left -= gh * 2 + 10; const why = left > 190 ? 2 : 0, names = left > 150 ? 2 : 1, oh = 12 + hi(11) + names * hi(12.5) + (why ? 28 : 0) + (left > 190 ? 12 : 0);
  watch(w, E, oh, names, why, "tile", (W - 57) / 2); w.addSpacer(5); left -= oh + 5;
  const t = tile(w, 0, "econ", 13), n = Math.max(1, Math.floor((left - 12 - 17) / 19)), x = news(E, Math.min(6, n)), rh = x && x.length ? Math.min(34, Math.floor((left - 16 - 17) / x.length)) : 19; t.addSpacer();
  const r = row(t, 17); text(r, "평소보다 늘어난 뉴스", 11.5, "ink", 7); r.addSpacer(); if (E.nw) text(r, md(E.nw.d) + " · 평소 대비 보도량", 10, "faint");
  if (!x || !x.length) { const q = row(t, 19); text(q, x ? "크게 늘어난 뉴스가 없어요" : "뉴스 보도량을 아직 받지 못했어요", 11.5, "sub"); q.addSpacer(); }
  else { const top = Math.max(...x.map(q => q[1][1])); x.forEach(q => { const r = row(t, rh), k = row(r, rh, 50); text(k, q[0], 11, "sub", 5); k.addSpacer(); text(r, q[1][0], 12, "ink", 6); r.addSpacer(); meter(r, 52, 5, q[1][1] / top, "ib"); end(r, rh, 40, q[1][1].toFixed(1) + "배", 12, "ink", 6); }); }
  t.addSpacer();
}
/** 게이지 한 장짜리 카드 */
function card(r, g, E, cw, h, big, x, wide) {
  const t = tone(g), c = tile(r, h, null, x), old = g.c === "l", late = g.d && g.d !== E.d ? g.d : "", w = cw - 2 * x; c.addSpacer();
  const a = row(c, hi(11)); text(a, wide ? (g.n === "긴장도" ? "세계 긴장도" : g.n + " 공포·탐욕") : g.n, wide ? 11.5 : 10.5, "sub", 5, .7); a.addSpacer(); if (wide && late) text(a, late, 10, "cau", 5);
  const b = row(c, hi(big) - 2); text(b, val(g), big, old ? "sub" : "ink", 7, .9); b.addSpacer(); if (wide) text(b, g.s || "확인 필요", 12.5, t[0], 6);
  if (!wide) { const s = row(c, hi(10.5)); text(s, (g.s || "확인 필요"), 10.5, t[0], 6, .7); s.addSpacer(); if (E.g.some(q => q.d && q.d !== E.d)) { const d = row(c, 12); if (late) text(d, late + " 값", 9.5, "cau", 5); d.addSpacer(); } }
  c.addSpacer(4); const m = row(c, 5); meter(m, w - 1, 5, (g.v || 0) / 100, t[1], true); c.addSpacer();
}

// ── 실적 캘린더 집중
const kst = () => new Date(Date.now() + 9 * HOUR).toISOString().slice(0, 10);
const plus = (s, n) => new Date(Date.parse(s + "T00:00:00Z") + n * 24 * HOUR).toISOString().slice(0, 10);
/** 달력. 일곱 칸은 늘 같은 폭(cw)이고, 칸마다 숫자 자리를 먼저 둔다. fit = 칸 사이를 똑같이 벌려 카드 폭을 채운다 */
function month(box, L, weeks, cw, high, fit) {
  const today = kst(), from = plus(today, -new Date(today + "T00:00:00Z").getUTCDay()), line = (h, fn) => { const r = row(box, h, fit ? 0 : cw * 7, "cal"); for (let i = 0; i < 7; i++) { if (fit && i) r.addSpacer(); fn(r, i); } }, side = (r, n) => { if (cw > n) r.addSpacer((cw - n) / 2); };
  line(13, (r, i) => spot(r, 13, cw, WD[i], 10, "faint"));
  for (let k = 0; k < weeks; k++) line(high, (r, i) => {
    const d = plus(from, k * 7 + i), x = L.filter(e => e.d === d), us = x.some(e => !e.kr), kr = x.some(e => e.kr), now = d === today, v = (high - 23) / 2, first = +d.slice(5, 7) + "/1", s = d.slice(8) === "01" && len(first, 12) * 1.1 <= cw ? first : String(+d.slice(8)), bw = Math.min(cw, s === first ? 32 : 24), dots = us && kr ? 10 : 4, c = col(r, cw, high); if (v > 0) c.addSpacer(v);
    const a = row(c, 18, cw); side(a, bw); const [b, t] = spot(a, 18, bw, s, 12, now ? "white" : x.length ? "ink" : "faint", x.length || now ? 7 : 5); t.textOpacity = d < today ? .5 : 1; if (now) { b.backgroundColor = C("blue"); b.cornerRadius = 9; } side(a, bw);
    const q = row(c, 5, cw); side(q, dots); if (us) chip(q, 4, 4, "ib"); if (us && kr) q.addSpacer(2); if (kr) chip(q, 4, 4, "cb"); side(q, dots); if (v > 0) c.addSpacer(v); });
}
function events(box, L, n, high, tag) {
  let last = ""; const show = L.length > n ? n - 1 : L.length, dw = tag ? 50 : 32;
  L.slice(0, show).forEach(e => { const r = row(box, high, 0, "stock", e.t), a = row(r, high, dw); if (e.d !== last) text(a, md(e.d) + (tag ? " " + wd(e.d) : ""), 11.5, e.d === kst() ? "blue" : "sub", 6); last = e.d; a.addSpacer();
    chip(r, 5, 5, e.kr ? "cb" : "ib"); r.addSpacer(6); text(r, e.n, 12.5, "ink", 6, tag ? 0 : .66); r.addSpacer(); if (e.h) { r.addSpacer(4); text(r, "보류", 11, "cau", 6); } if (tag) { r.addSpacer(6); text(r, e.kr ? (e.s ? "확정일" : "예상일") : e.w === "BMO" ? "장 시작 전" : e.w === "AMC" ? "장 종료 후" : "시간 미확인", 11, "sub"); } });
  if (L.length > show) { const r = row(box, high, 0, "cal"); r.addSpacer(dw); text(r, "외 " + (L.length - show) + "종목", 11.5, "sub", 6); r.addSpacer(); }
}
function calendar(w, st, B) {
  const S = st.snap, K = S.cal, L = K ? K.l : [], { W, H, f } = B, big = f !== "small" && f !== "medium", hh = big ? 40 : 32, old = S.old && S.old.cal;
  const dot = r => [["미국", "ib"], ["한국", "cb"]].forEach(x => { r.addSpacer(8); chip(r, 5, 5, x[1]); r.addSpacer(3); text(r, x[0], 10.5, "h_side"); });
  hero(w, st, { h: hh, x: f === "small" ? 11 : 13, W: W - 26, go: "cal", rows: [[big ? 22 : 18, r => { text(r, f === "small" ? "실적 발표" : "실적 캘린더", big ? 14.5 : 12.5, "h_ink", 7); if (f !== "small") old ? (r.addSpacer(7), text(r, "이전 자료", 11, "h_old", 6)) : dot(r); r.addSpacer(); text(r, stamp(st, big && !dot), 11, st.fail ? "h_old" : "h_time", 5); if (f !== "small") { r.addSpacer(7); again(r, big ? 22 : 18); } }]] });
  w.addSpacer(B.gap); const left = H - hh - B.gap, none = !K ? "실적 날짜를 아직 받지 못했어요" : !K.ok && !L.length ? "실적 날짜를 조회하지 못했어요" : !L.length ? "날짜가 나온 관심종목 실적이 없어요" : "";
  const say = (t, z) => { const r = row(t, 32), x = text(r, none, z, "sub"); x.lineLimit = 2; r.addSpacer(); };
  if (!big) { const t = tile(w, 0, null, f === "small" || W < 300 ? 10 : 12), h = left - 16, n = Math.floor((left - 10) / 19), eh = Math.min(19, h / n); t.addSpacer(); if (f === "small") none ? say(t, 11.5) : events(t, L, n, eh);
    else { const r = row(t, h), cw = W < 300 ? 18 : 21, a = col(r, cw * 7, h); month(a, L, 3, cw, Math.floor((h - 13) / 3)); a.addSpacer(); r.addSpacer(W < 300 ? 8 : 12); const b = col(r, 0, h); b.addSpacer(); none ? say(b, 11.5) : events(b, L, n, eh); b.addSpacer(); } t.addSpacer(); return; }
  const wk = B.tall ? 5 : 4, day = B.tall ? 36 : 29, mh = 13 + wk * day + 14, t = tile(w, mh, "cal", 10); t.addSpacer(); month(t, L, wk, Math.min(32, Math.floor((W - 20 - 48) / 7) - 2), day, true); t.addSpacer(); w.addSpacer(5);
  const e = tile(w, 0), h = left - mh - 5 - 16, n = Math.floor((h + (B.tall ? 8 : 0)) / 20); e.addSpacer(); none ? say(e, 12) : events(e, L, n, Math.min(25, Math.floor(h / Math.min(L.length, n) * 10) / 10), true); e.addSpacer();
}

// ── 종합 전체
const aiRest = a => !a || a.rest || !(a.picks || []).length;
function whole(w, st, B) {
  const S = st.snap, { W, H, f } = B, E = S.eco, b = S.rb, O = S.old || {};
  if (f === "small") {
    smallHero(w, st, B); w.addSpacer(5); const t = tile(w, 0, null, 10), R = W - 20, z = W < 130 ? 11.5 : 12, p0 = T.big ? 17.5 : 14.5, n = Math.floor((H - 61 - 8) / p0), p = Math.min(p0, (H - 61 - 16) / n), need = Math.min(lines(S, R, z), n), g = Math.max(G.filter(x => S.n[x[0]]).length, Math.min(need, n - 2)); t.addSpacer();
    if (!S.n.all) { const r = row(t, p); text(r, "지금 켜진 신호가 없어요", z, "sub"); r.addSpacer(); } else names(t, S, R, z, Math.min(g, need), p);
    // 남는 줄: 나스닥 공포·탐욕 → 대표 로봇 → 미국 주도 테마
    let left = n - (S.n.all ? Math.min(g, need) : 1); const line = (k, s, v, c) => { if (left-- <= 0) return; const r = row(t, p), a = row(r, p, tagw(z)); text(a, k, z - .5, "sub", 6); a.addSpacer(); text(r, s, z, "ink", 5); r.addSpacer(); text(r, v, z, c, 6); };
    const x = E && E.g.find(g => g.n === "나스닥"), q = b && b.list && b.list[0], u = S.th && S.th.us && S.th.us[0];
    if (x) line("공탐", "나스닥 " + val(x), x.s || "확인 필요", tone(x)[0]); if (q) line("로봇", len(q.n + pct(q.live), z) > R - tagw(z) - 4 ? q.n.replace(/ ETF$/, "") : q.n, pct(q.live), dir(q.live)); if (u) line("주도", u[0], u[1], sign(u[1])); t.addSpacer(); return;
  }
  if (f === "medium") {
    const hh = mediumHero(w, st, B); w.addSpacer(B.gap); const h = H - hh - B.gap, r = row(w, 0), G2 = E ? Math.round(W * .455) : 0, t0 = tile(r, 0, "signals", 11), R = W - G2 - (E ? 5 : 0) - 22, z = 12, p = T.big ? 17.5 : 15.5, lh = T.big ? 17 : 14.5; t0.addSpacer(); const t = col(t0, 0, h - 16);   // 카드는 위젯 바닥까지 늘어나고, 글은 정해진 높이 안에서 가운데
    const n = Math.floor((h - 8) / p), need = lines(S, R, z), g = Math.min(need, Math.max(n - 1, 1)); let left = h - 8 - (S.n.all ? g : 1) * p;
    if (!S.n.all) { const q = row(t, p); text(q, "켜진 신호 없음", z, "sub"); q.addSpacer(); } else names(t, S, R, z, g, p);
    const line = (k, s, v, c, go) => { if (left < lh) return; left -= lh; const r = row(t, lh, 0, go), a = row(r, lh, tagw(z)); text(a, k, z - .5, "sub", 6); a.addSpacer(); text(r, s, z, "ink", 5); r.addSpacer(4); r.addSpacer(); text(r, v, z, c, 6); };
    const q = b && b.list && b.list[0], u = S.th && S.th.us && S.th.us[0]; if (q) line("로봇", len(q.n + pct(q.live), z) * .78 > R - tagw(z) - 4 ? q.n.replace(/ ETF$/, "") : q.n, pct(q.live), dir(q.live), "robot"); if (u) line("주도", u[0], u[1], sign(u[1]), "theme"); t0.addSpacer();
    if (E) { r.addSpacer(5); const c0 = tile(r, 0, "econ", 11); c0.size = new Size(G2, 0); c0.addSpacer(); const c = col(c0, 0, h - 16);
      if (h >= 92) h < 105 ? gauges(c, E, G2 - 22, T.big ? 44.7 : 42.6, 2, 14.5, true) : gauges(c, E, G2 - 22, 43, 2, 15.5);
      else E.g.slice(0, 4).forEach(g => { const p = Math.floor((h - 8) / 4), q = row(c, p), s = g.s || "확인 필요", late = g.d && g.d !== E.d && len(s + g.d, 10) < G2 - 90 ? " " + g.d : ""; text(q, g.n, 10.5, "sub", 5); q.addSpacer(); text(q, val(g), 13, g.c === "l" ? "sub" : "ink", 7); q.addSpacer(4); text(q, s + late, 10, tone(g)[0], 6, .7); });
      c0.addSpacer(); } return;
  }
  full(w, st, B);
}
/** 대형·긴 위젯: 갤럭시 종합 위젯과 같은 순서. 모든 칸의 높이를 먼저 재고, 모자라면 덧붙인 설명부터 줄인다 */
function full(w, st, B) {
  const S = st.snap, { W, H, R } = B, E = S.eco, A = S.ai, b = S.rb, O = S.old || {}, fr = frame(B.f, B.tall, T, H);
  const need = S.n.all ? lines(S, R, B.tall || T.big ? 12.5 : 12) : 1, say = E ? E.h.join(" ") : "", nw = E && E.nw && ((E.nw.g || []).length || (E.nw.m || []).length) ? E.nw : null, th = S.th || {};
  const wl = E ? Math.max(1, ...[E.up, E.dn].map(o => o && o.n ? Math.min(2, o.n.length) : 1)) : 0, sl = E && E.p ? wrap(E.p, 11.5, R, 2).length : 0, short = E && E.p ? (E.p.match(/^[^.]+\./) || [E.p])[0] : "";
  // d = 촘촘한 정도(0·1·2) · sub 설명 줄 · why 관찰 이유 줄 · ob 관찰 이름 줄(0 = 이름표와 한 줄) · nw 뉴스 줄 · th 주도 테마(2 두 줄, 1 한 줄) · tw AI·로봇 줄
  const L = [{ d: 0, sub: sl, why: 2, ob: wl, nw: 2, th: 2, tw: 3 }, { d: 1, sub: sl, why: 2, ob: wl, nw: 2, th: 2, tw: 3 }, { d: 1, sub: sl, why: 1, ob: wl, nw: 2, th: 2, tw: 3 }, { d: 0, sub: sl, ob: wl, nw: 2, th: 2, tw: 3 }, { d: 1, sub: sl, ob: wl, nw: 2, th: 2, tw: 3 },
    { d: 1, sub: 1, ob: wl, nw: 2, th: 2, tw: 3 }, { d: 1, ob: wl, nw: 2, th: 2, tw: 3 }, { d: 1, ob: wl, nw: 2, th: 1, tw: 3 }, { d: 1, ob: 1, nw: 2, th: 1, tw: 3 }, { d: 2, ob: wl, nw: 2, th: 1, tw: 3 }, { d: 2, ob: 1, nw: 1, th: 1, tw: 3 }, { d: 2, ob: 1, nw: 1, th: 1, tw: 2 }, { d: 2, ob: 0, nw: 1, th: 1, tw: 2 }, { d: 2, ob: 0, th: 1, tw: 2 }, { d: 2, th: 1, tw: 2 }, { d: 2, th: 1, tw: 1 }];
  const M = T.big ? [{ z: 12.5, p: 20, sp: 14, g: 49, hl: 19, top: 15, gap: 6, ep: 15, np: 13, nr: 18, th: 52, cp: 14, ct: 15, cr: 19 }, { z: 12.5, p: 18.5, sp: 11, g: 48, hl: 18, top: 14, gap: 5, ep: 11, np: 10, nr: 17, th: 49, cp: 10, ct: 14, cr: 18 }, { z: 12.5, p: 17.5, sp: 9, g: 47, hl: 17, top: 14, gap: 4, ep: 8, np: 8, nr: 17, th: 47, cp: 8, ct: 14, cr: 17 }]
    : [{ z: 12.5, p: 17.5, sp: 15, g: 44, hl: 19, top: 15, gap: 7, ep: 18, np: 15, nr: 17, th: 48, cp: 16, ct: 15, cr: 17.5 }, { z: 12.5, p: 16, sp: 10, g: 41, hl: 18, top: 14, gap: 6, ep: 12, np: 10, nr: 15.5, th: 43, cp: 11, ct: 14, cr: 15.5 }, { z: 12, p: 15, sp: 11, g: 40, hl: 16, top: 13, gap: 5, ep: 12, np: 10, nr: 14.5, th: 44, cp: 11, ct: 13, cr: 14.5 }];
  const one = E && [E.up, E.dn].every(o => !o || !o.w || len(o.w, 10.5) * .8 <= (R - 51) / 2);   // 이유 한 줄은 잘리지 않을 때만
  const size = p => { const m = M[p.d], x = Object.assign({}, m, { hero: fr.head, g0: fr.gap }); x.sig = n => n * m.p + Math.max(16, m.sp); x.ob = p.ob == null ? 0 : !p.ob ? 22 : 12 + hi(11) + p.ob * hi(12.5) + (p.why ? 1 + p.why * 13 : 0);
    x.eco = !E ? 42 : m.ep + m.top + m.hl + (p.sub ? p.sub * 14 + 2 : 0) + (x.ob ? x.ob + m.gap : 0) + m.g + m.gap;
    x.nw = !nw || !p.nw ? 0 : p.nw > 1 ? m.np + 15 + 2 * m.nr : 26; x.th = p.th > 1 ? m.th : 27; x.tw = m.cp + m.ct + p.tw * m.cr;
    x.fix = x.hero + x.eco + x.nw + x.th + x.tw + x.g0 * (4 + (x.nw ? 1 : 0)); return x; };
  const cap = Math.min(need, B.tall ? 7 : 5); let P, x, n = cap;
  for (n = cap; n > 0 && !P; n -= 1) P = L.find(p => { x = size(p); return x.fix + x.sig(n) <= H && (p.why !== 1 || one); }); n += 1; if (!P) { P = L[L.length - 1]; x = size(P); n = Math.max(1, Math.floor((H - x.fix - 8) / x.p)); }
  // 남는 자리는 칸마다 조금씩 나누고, 어림이 어긋난 만큼만 신호 칸이 늘어난다
  const spare = Math.max(0, H - x.fix - x.sig(n)), cards = 4 + (x.nw ? 1 : 0), more = Math.min(5, spare * .7 / cards), pitch = x.p + Math.min(2, (spare - more * cards) * .6 / n);
  const g0 = x.g0, tight = P.d > 1; bigHero(w, st, B, B.tall, x.hero); w.addSpacer(g0);
  const s = tile(w, 0, "signals"); s.addSpacer(); if (S.n.all) names(s, S, R, x.z, n, pitch); else { const r = row(s, 20); r.addSpacer(); text(r, "지금 켜진 신호가 없어요", 13, "sub"); r.addSpacer(); } s.addSpacer(); w.addSpacer(g0);
  // 옵션·경제
  const e = tile(w, x.eco + more, "econ"); e.addSpacer();
  if (!E) { const r = row(e, 20); text(r, "옵션·경제 요약을 아직 받지 못했어요", 12, "sub"); r.addSpacer(); }
  else {
    const a = row(e, x.top); text(a, "옵션·경제" + (E.d ? " · " + E.d + " 미국 마감" : ""), tight ? 11 : 11.5, "sub", 5); a.addSpacer(); phase(E, O.eco)(a);
    const z = [15, 14.5, 14, 13.5, 13, 12.5, 12].find(v => len(say, v) <= R - 1) || 12, q = row(e, x.hl); text(q, say, tight ? Math.min(z, 13.5) : z, "ink", 7, .8); q.addSpacer();
    if (P.sub) { e.addSpacer(2); wrap(P.sub < sl ? short : E.p, 11.5, R, P.sub).forEach(t => { const v = row(e, 14); text(v, t, 11.5, "sub", 5); v.addSpacer(); }); }
    if (x.ob) { e.addSpacer(x.gap); watch(e, E, x.ob, P.ob, P.why || 0, "well", (R - 51) / 2); } e.addSpacer(x.gap); gauges(e, E, R, x.g, 4, tight ? 15 : 16);
  }
  e.addSpacer(); w.addSpacer(g0);
  // 뉴스
  if (x.nw) { const t = tile(w, x.nw + more, "econ"); t.addSpacer();
    if (P.nw > 1) { const r = row(t, 15); text(r, "평소보다 늘어난 뉴스", 11.5, "sub", 5); r.addSpacer(); text(r, md(nw.d) + " · 숫자는 보도량", 10.5, "faint", 5); [["세계", nw.g], ["미국 증시", nw.m]].forEach(k => { const r = row(t, x.nr), a = row(r, 15, 54); text(a, k[0], 11.5, "sub", 5); a.addSpacer(); text(r, (k[1] || []).length ? many(k[1], R - 54, 12) : "크게 늘어난 뉴스가 없어요", 12, (k[1] || []).length ? "ink" : "sub", 5); r.addSpacer(); }); }
    else { const r = row(t, 16); text(r, "늘어난 뉴스", 11, "sub", 5); r.addSpacer(7); text(r, many((nw.g || []).concat((nw.m || []).filter(y => !(nw.g || []).some(v => v[0] === y[0]))), R - len("늘어난 뉴스", 11) - 42, 12), 12, "ink", 5); r.addSpacer(); text(r, md(nw.d), 10.5, "faint", 5); }
    t.addSpacer(); w.addSpacer(g0); }
  // 미국·한국 주도 테마 좌우
  const h = row(w, x.th + more, 0, "theme"), rw = (W - g0) / 2 - 24, fit = (z, t) => [th.us, th.kr].every(k => !k || !k[0] || (len("미국" + t, z - 1.5) + len(k[0][0], z) + len(k[0][1], z)) * .97 + 9 <= rw), zt = [12.5, 12, 11.5].find(z => fit(z, " 주도")) || [12.5, 12, 11.5, 11].find(z => fit(z, "")) || 11, long = fit(zt, " 주도");
  [["미국", th.us], ["한국", th.kr]].forEach((k, i) => { if (i) h.addSpacer(g0); const t = tile(h, x.th + more, null, P.th > 1 ? T.px : 12), y = k[1] && k[1][0]; t.addSpacer();
    if (P.th > 1) { const a = row(t, 15); text(a, k[0] + " 주도 테마", 11.5, "sub", 5); a.addSpacer(); const c = row(t, T.big ? 21 : 18); text(c, y ? y[0] : "자료 없음", 13.5, y ? "ink" : "sub", 6, .7); c.addSpacer(4); c.addSpacer(); if (y) text(c, y[1], 13.5, sign(y[1]), 7, .9); }
    else { const c = row(t, 17); text(c, k[0] + (long ? " 주도" : ""), zt - 1.5, "sub", 5); c.addSpacer(5); text(c, y ? y[0] : "자료 없음", zt, y ? "ink" : "sub", 6, .7); c.addSpacer(4); c.addSpacer(); if (y) text(c, y[1], zt, sign(y[1]), 7, .9); }
    t.addSpacer(); });
  w.addSpacer(g0);
  // AI 관찰 테마 | 모의 로봇(운영 · 백테스트)
  const c = tile(w, x.tw + more), cw = R < 270 ? 43 : T.big ? 51 : 46, zz = x.z, ph = x.cr, top = x.ct, lw = Math.round((R - 21) / (R < 270 ? 2.38 : 2.3)), rest = aiRest(A), pick = A ? (rest ? A.top : A.picks) || [] : []; c.addSpacer();
  const d = row(c, top + P.tw * ph), l = col(d, lw, top + P.tw * ph, "ai"); d.addSpacer(10); const bar = d.addStack(); bar.size = new Size(1, top + P.tw * ph); bar.backgroundColor = C("line"); bar.addSpacer(); d.addSpacer(10); const r = col(d, 0, top + P.tw * ph, "robot");
  const t1 = row(l, top); text(t1, rest ? "AI 관찰 테마" : "AI 이번 주 픽", 11.5, "sub", 5); t1.addSpacer(); text(t1, !A ? "자료 없음" : O.ai ? "이전 자료" : rest ? "관망" : pick.length + "개", 11, O.ai ? "cau" : rest ? "sub" : "blue", 6);
  for (let i = 0; i < P.tw; i++) { const q = row(l, ph); if (pick[i]) { const k = row(q, ph, 15); text(k, i + 1, zz, "blue", 7); k.addSpacer(5); text(q, pick[i], zz, "ink", 5, R < 270 ? .6 : .7); } q.addSpacer(); }
  const t2 = row(r, top); text(t2, O.rb ? "로봇 · 이전 자료" : "모의 로봇", 11.5, O.rb ? "cau" : "sub", 5); t2.addSpacer(); if (b) { end(t2, top, cw, "운영", 10.5, "faint", 5); end(t2, top, cw, "백테스트", 10.5, "faint", 5); } else text(t2, "자료 없음", 11, "sub", 6);
  const rb = b ? (b.list || []).slice(0, P.tw > 2 ? 2 : P.tw > 1 ? 1 : 1).map(q => [len(q.n, x.z) * .66 > R - 21 - lw - 2 * cw ? q.n.replace(/ ETF$/, "") : q.n, q.live, q.back]) : []; if (b && P.tw > 1) rb.push(["나스닥100", b.qlive, b.qback, 1]);
  for (let i = 0; i < P.tw; i++) { const q = row(r, ph), k = rb[i]; if (k) text(q, k[0], zz, k[3] ? "sub" : "ink", 5, .62); q.addSpacer(); if (k) { end(q, ph, cw, pct(k[1]), 12, dir(k[1]), 6); end(q, ph, cw, pct(k[2], 0), 12, dir(k[2]), 6); } }
  c.addSpacer();
}

// ── 위젯 만들기
const KINDS = { "신호": [signals, "신호 집중", "signals"], "경제": [economy, "옵션·경제 집중", "econ"], "실적": [calendar, "실적 캘린더 집중", "cal"], "종합": [whole, "종합 전체", "home"], "브리핑": [null, "주간 브리핑", "weekly"] };
function kind(p) { p = String(p || ""); return /브리핑|주간/.test(p) ? "브리핑" : /신호/.test(p) ? "신호" : /경제|옵션|공포|공탐|뉴스/.test(p) ? "경제" : /실적|캘린더|달력/.test(p) ? "실적" : "종합"; }
/** 브리핑 2 · 브리핑 3: 세로로 긴 위젯의 둘째 · 셋째 장 */
const leaf = p => +((/브리핑\s*([123])/.exec(String(p || "")) || [])[1] || 1);
/** 기종마다 다른 위젯 크기(어림). 폭은 실제 위젯에 맞춰 늘고 주니 글을 나눌 때만 쓴다. 모르는 기종은 조금 작게 잡는다.
 *  크기 이름이 소·중·대가 아니면 세로로 긴 새 크기(가로 4칸 × 세로 6칸)로 본다 */
function size(f, st) {
  const s = Device.screenSize(), a = Math.min(s.width, s.height), b = Math.max(s.width, s.height), pad = Device.isPad();
  const t = pad ? [141, 305, 305] : a >= 428 ? (b / a < 1.9 ? [158, 338, 354] : [170, 364, 382]) : a >= 414 ? (b >= 890 ? [169, 360, 379] : [159, 348, 357]) : a >= 390 ? [158, 338, 354] : a >= 360 ? (b >= 770 ? [155, 329, 345] : [148, 321, 324]) : [141, 292, 311];
  const tall = !pad && f !== "small" && f !== "medium" && (st.long != null ? st.long : f !== "large");
  return { tall, w: f === "small" ? t[0] : t[1], h: f === "small" || f === "medium" ? t[0] : tall ? 2 * t[2] - t[0] - 5 : t[2] };
}
function widget(st, k, f) {
  const w = new ListWidget(), S = st.snap; w.url = link(KINDS[k][2]);
  if (/^accessory/.test(f || "")) return lock(w, st, f);
  const z = size(f, st), P = 7, W = z.w - 2 * P; w.backgroundColor = C("box"); w.setPadding(P, P, P, P);
  if (!S) { w.url = link("get"); hero(w, st, { h: 40, rows: [[20, r => { text(r, "지금이니?", 14, "h_ink", 7); r.addSpacer(); }]] }); w.addSpacer(5); const c = tile(w, 0), r = row(c, 50), t = text(r, st.why && st.why !== "앱에서 받기" ? "자료를 받지 못했어요. 눌러서 다시 받기" : "눌러서 첫 자료 받기", 12.5, "sub"); t.lineLimit = 3; r.addSpacer(); }
  else { T = k === "종합" ? TYPE[st.type] || TYPE.base : null; KINDS[k][0](w, st, { W, H: z.h - 2 * P, R: W - 2 * (T ? T.px : 13), f, tall: z.tall, gap: z.tall ? 6 : f === "small" || f === "medium" ? 5 : 4 }); T = null; }
  w.refreshAfterDate = new Date(st.fail ? Date.now() + 20 * 6e4 : Math.min(next(Date.now()), Date.now() + 3 * HOUR));
  return w;
}
/** 잠금화면: 한 줄 · 동그라미 · 네모 */
function lock(w, st, f) {
  const S = st.snap, n = S && S.n, plain = (box, s, z, b) => { const t = box.addText(String(s)); t.font = Font[FONT[b]](z); t.lineLimit = 1; t.minimumScaleFactor = .7; return t; }, on = n ? G.filter(g => n[g[0]]) : [];
  if (!S) { plain(w, "지금이니? 눌러서 받기", 12, 6); return w; }
  if (f === "accessoryInline") plain(w, "신호 " + n.all + on.slice(0, 2).map(g => " · " + g[1] + " " + n[g[0]]).join(""), 12, 6);
  else if (f === "accessoryCircular") { w.addAccessoryWidgetBackground = true; const a = row(w); a.addSpacer(); plain(a, n.all, 20, 7); a.addSpacer(); const b = row(w); b.addSpacer(); plain(b, "신호", 10, 6); b.addSpacer(); }
  else { plain(w, "지금이니? 신호 " + n.all + "종목", 13, 7); on.slice(0, 2).forEach(g => plain(w, g[1] + " " + pack(S.st.filter(s => s.k === g[0]).map(s => s.n), 118, 12, 1)[0], 12, 5)); if (!on.length) plain(w, "켜진 신호 없음", 12, 5); }
  return w;
}

// ── 주간 브리핑: 글과 그림은 갤럭시와 같은 코드(widget/brief)가 만들고, 여기서는 받아서 그리기만 한다. 사이트 본문은 읽지 않는다
const [BC, BV] = (function (module, globalThis) {
/* 주간 브리핑 위젯의 공용 부분 — 갤럭시와 아이폰이 같은 글과 같은 그림을 쓰게 한다.
   1) brief(자료)  : 발행된 파일(wr·wx·wv·ra + CNN 날짜별 값)에서 위젯에 쓸 글과 수만 골라 담는다. 새로 계산하거나 지어내는 값은 없다.
   2) 그림 함수     : 점·선·네모·글자 목록(ops)을 낸다. 안드로이드 Canvas, 아이폰 DrawContext, 시안의 SVG가 이 목록을 그대로 그린다.
   좌표 단위는 dp(pt). 색은 이름으로만 적는다(라이트·다크 색표는 각 위젯에 있다). */
(function (root) {
  "use strict";
  const WD = ["일", "월", "화", "수", "목", "금", "토"], ok = v => typeof v === "number" && isFinite(v);
  const bare = s => String(s || "").replace(/\*\*/g, ""), bold = s => (String(s || "").match(/\*\*(.+?)\*\*/g) || []).map(bare), nick = n => String(n || "").replace(/^원자재·/, "");
  const pct = (v, d = 1) => !ok(v) ? "–" : Math.abs(v) < .5 * 10 ** -d ? (0).toFixed(d) + "%" : (v > 0 ? "+" : "−") + Math.abs(v).toFixed(d) + "%";
  const dir = v => !ok(v) || Math.abs(v) < .05 ? "sub" : v > 0 ? "up" : "dn", md = d => +d.slice(5, 7) + "." + +d.slice(8, 10), wd = d => WD[new Date(d + "T00:00:00Z").getUTCDay()];
  const bat = w => { w = bare(w).replace(/\([^)]*\)$/, "").replace(/[”’"' ]+$/, ""); const c = w.slice(-1); if (c >= "가" && c <= "힣") return (c.charCodeAt(0) - 44032) % 28; return ({ 0: 21, 1: 8, 3: 16, 6: 1, 7: 8, 8: 8 })[c] || (/[LlRr]/.test(c) ? 8 : /[MmNn]/.test(c) ? 16 : 0); };
  const jo = (w, a, b) => w + (bat(w) ? a : b), and = L => L.length < 2 ? L[0] || "" : jo(L[0], "과 ", "와 ") + L.slice(1).join(", ");
  const len = (s, z) => { let n = 0; for (const c of String(s)) n += /[\u1100-\u11ff\u3000-\u9fff\uac00-\ud7ff]/.test(c) ? .87 : /[A-Z%₩$+−&]/.test(c) ? .68 : /[0-9a-z–]/.test(c) ? .56 : .3; return n * z; };

  function brief(wr, wx, wv, ra, cnn) {
    const B = wr.brief, D = B.days, W = B.week, L = wv.lead || [], out = { id: wr.id, title: wv.title, asof: wr.asof, early: !!(wr.sched && wr.sched.early), from: D[0].d, to: D[D.length - 1].d };
    /* 지수: 지난주 마지막 종가 = 0%, 그 뒤 실제로 장이 열린 날만 */
    const P = [["SPY", "S&P500", "us"], ["QQQ", "나스닥100", "us"], ["KOSPI", "한국", "kr"]];
    const last = { SPY: wx.bench.us.p, QQQ: wx.qqq.p, KOSPI: wx.bench.kr.p };
    out.ix = P.map(([k, n, m]) => ({ k, n, s: k === "KOSPI" ? "KODEX 200" : "", r: W[k] && W[k].p, p: last[k], v: [0].concat(D.map(d => { const x = d.px && d.px[k], b = W.d0.px[k]; return x && b && d[m] !== "closed" ? 100 * (x[1] / b - 1) : null; })) }));
    out.wd = D.map(d => d.w); out.wide = D.map(d => d.wide && ok(d.wide.up) ? d.wide.up : null);
    /* 심리 네 가지: 지난주 끝 → 이번 주 마지막 저장값 */
    const end = f => { for (let i = D.length - 1; i >= 0; i--) { const v = f(D[i]); if (ok(v)) return [v, D[i].d]; } return [null, ""]; }, cd = cnn ? Object.keys(cnn).sort() : [], c1 = cd.filter(x => x >= out.from && x <= out.to).pop(), c0 = cd.filter(x => x < out.from).pop();
    const fear = v => v < 25 ? "극단적 공포" : v < 45 ? "공포" : v <= 55 ? "중립" : v <= 75 ? "탐욕" : "극단적 탐욕", g = end(d => d.gpr && d.gpr.p), gd = D.map(d => d.gpr && d.gpr.d).filter(Boolean).pop() || "";
    const ndx = end(d => d.ndx)[0], vix = end(d => d.vix)[0];
    out.mood = [{ n: "CNN 공포탐욕", v: c1 ? Math.round(cnn[c1][0]) : null, p: c0 ? Math.round(cnn[c0][0]) : null, lo: 0, hi: 100, st: c1 ? fear(cnn[c1][0]) : "자료 없음" }, { n: "나스닥 심리", v: ndx, p: W.d0.ndx, lo: 0, hi: 100, st: ok(ndx) ? fear(ndx) : "자료 없음" },
      { n: "VIX", v: vix, p: W.d0.vix, lo: 10, hi: 40, d: 1, st: !ok(vix) ? "자료 없음" : vix < 15 ? "안정" : vix < 20 ? "보통" : vix < 30 ? "불안" : "공포", bad: 1 }, { n: "세계 긴장도", v: g[0], p: W.d0.gpr, lo: 0, hi: 100, st: !ok(g[0]) ? "자료 없음" : g[0] >= 80 ? "경계" : g[0] >= 60 ? "주의" : "보통", bad: 1, at: gd && gd < wr.asof ? md(gd) : "" }];
    /* 테마 */
    out.th = {}; for (const m of ["us", "kr"]) {
      const T = wx.themes[m], R = T.rows, V = (wv.themes || {})[m] || { up: [], down: [] }, of = n => V.up.concat(V.down).find(x => x.n === n), S = (wv.stocks || {})[m] || { up: [], down: [] };
      const why = c => { const x = c && c.s.find(z => z.k === "said" || z.k === "near"); if (!x) return { t: "", k: "none" }; const own = /^테마 안에서는 (.+?)[이가] /.exec(bare(x.s)), bs = bold(x.s); return { t: bs.length ? (own ? own[1] + " · " : "") + bs.join(" · ") : /순환매/.test(x.s) ? "업종 순환매" : "", k: x.k, own: own && own[1] }; };
      const help = c => { const x = c && c.s.find(z => z.k === "help"); return x ? bare(x.s) : ""; };
      const row = r => ({ n: nick(r.n), full: r.n, r: r.r, rk: r.rk, pk: r.pk, why: why(of(r.n)), line: (of(r.n) || {}).l, help: help(of(r.n)), ev: r.ev || {} });
      const all = R.map(row), two = (wv.rotate || {})[m] || [], nm = {}; ["up", "down", "hold", "worse"].forEach(k => (wx.stocks[m][k] || []).forEach(s => { nm[s.t] = s; }));
      /* 오름(내림)이 하루에 몰렸는지 — 해설의 첫 문장에서 날과 뒤 문장만 쓴다 */
      const one = c => { const f = (c.s.find(z => z.k === "fact") || {}).s || "", a = /(.요일) 하루에/.exec(f), b = /그날을 빼면 오히려 (내린|오른) 한 주였어요/.exec(f); return a && b ? `${a[1]} 하루에 몰린 ${b[1] === "내린" ? "상승" : "하락"}이라, 그날을 빼면 오히려 ${b[1]} 한 주였어요.` : /한 주에 걸쳐/.test(f) ? "하루에 몰리지 않고 한 주에 걸쳐 움직였어요." : ""; };
      const stock = c => { const r = nm[c.t] || {}, x = c.s.find(z => z.k === "said" || z.k === "near"), same = x && /같은 날 (.+?) 관련주가 함께/.exec(x.s), by = x ? bold(x.s).join(" · ") : ""; return { t: c.t, n: r.n || c.t, c: nick(r.c || ""), r: r.r, b: c.b, d: c.d, k: x ? x.k : "none", why: by, help: help(c), one: one(c), same: !!same }; };
      out.th[m] = { n: T.n, top: T.top, all, up: all.slice(0, 3), dn: all.slice(-3).reverse(), lead: all[0], gone: all.filter(r => r.pk && r.pk <= 3 && r.rk > T.top).sort((a, b) => b.rk - a.rk)[0] || null, come: R.filter(r => r.st === "new").map(r => nick(r.n)), fade: R.filter(r => r.st === "fade").sort((a, b) => a.pk - b.pk).map(r => nick(r.n)),
        say: two, bench: wx.bench[m].r, su: S.up.map(stock), sd: S.down.map(stock), see: wv.see["rot_" + m], up1: R.filter(r => r.r > 0).length };
    }
    out.opt = D.map(d => d.opt && d.opt.st ? d.opt.st[0] : null); out.nl = D.map(d => d.liq && d.liq.nl ? d.liq.nl[0] : null);
    const nw = {}; D.forEach(d => (d.news || []).forEach(x => { if (!nw[x.n] || nw[x.n].x < x.x) nw[x.n] = { n: x.n, x: x.x, w: d.w }; })); out.news = Object.values(nw).sort((a, b) => b.x - a.x).slice(0, 3);
    out.mk = { econ: wr.market.econ, liq: wr.market.liq, liq20: wr.market.liq20, opt: wr.market.opt, et: wr.market.econ_text };
    const S = wr.signal, A = wr.types.ai; out.ai = { rows: wv.ai.rows.map(r => ({ n: r.n.replace(/\(.*\)$/, "").replace(/·클라우드$/, ""), r: r.r, p: r.p })), s1: S.s1, thr: S.thr, sig: S.sig, picks: (S.picks || []).map(k => (wr.names[k.k || k] || k.k || k)), say: wv.ai.s, why: (A.rows[0] || {}).why || [] };
    out.next = { a: B.next.a, b: B.next.b, days: B.next.days, good: wv.next.good, bad: wv.next.bad, watch: wv.next.watch, q: wv.next.q };
    const R = B.robot || {}; out.bot = { rows: (R.robots || []).map(r => ({ n: r.n, r: r.r, t: r.t })), qqq: R.qqq, n: R.n, w: R.w, l: R.l, say: wv.bot, ok: ra && ra.ok === 1, err: ra ? ra.err : null, sys: ra ? ra.sys.filter(x => x.s === "ok").length : null, na: ra ? ra.sys.filter(x => x.s === "na").length : null, from: R.from, start: R.start };
    out.see = wv.see; out.md = (wv.charts || {}).md || []; out.op = (wv.charts || {}).op || []; out.lead = L; words(out); return out;
  }

  /* ── 글 — 그래프에 이미 있는 수는 되풀이하지 않고, 왜 그런지 → 무엇과 이어지는지 → 무엇을 볼지 차례로 쓴다.
     [굵은 말]은 언론이 이유로 꼽은 것. 언론 보도는 늘 '언론은'으로, 우리가 본 자료는 '거래·옵션 자료에서는'으로 나눈다 ── */
  function words(o) {
    const said = o.lead.filter(x => x.p === 0 && x.k === "said").map(x => x.s), w = o.wide.filter(ok), T = {};
    T.lead = said.length ? said.slice(0, 2) : o.lead.filter(x => x.p === 0).slice(0, 2).map(x => x.s);
    const big = bold(said.join(" ")); T.causes = big; T.sub = `미국은 ${o.th.us.lead.n}, 한국은 ${jo(o.th.kr.lead.n, "이", "가")} 가장 강했어요`;
    if (w.length >= 3) { const a = w[0], b = w[w.length - 1]; T.wide = Math.abs(a - b) < 10 ? "" : b < a ? `S&P500에서 하루에 오른 종목 비율도 ${Math.round(a)}%에서 ${Math.round(b)}%로 줄어, 몇 종목이 아니라 시장 전체로 하락이 번졌어요.` : `S&P500에서 하루에 오른 종목 비율이 ${Math.round(a)}%에서 ${Math.round(b)}%로 늘어, 상승이 여러 종목으로 퍼졌어요.`; }
    T.ixSee = o.see.wk; T.gate = o.see.ix; T.watch = o.next.watch[0];
    const vm = o.md.find(x => /^VIX는 .*움직였고/.test(x)), gm = o.md.find(x => /^세계 긴장도/.test(x)); T.mood = [vm && vm.replace(/\([^)]*→[^)]*\)/, ""), gm].filter(Boolean); T.moodSee = o.see.md;
    for (const m of ["us", "kr"]) {
      const t = o.th[m], L = t.lead, said2 = t.say.filter(x => x.k === "said").map(x => x.s), c = L.ev.call;
      let s = said2[0] || "", o2 = ""; const press = said2.some(x => /순환매/.test(x)); const cut = s.split(/, (?=오르는 쪽 옵션|거래량)/); if (cut.length > 1) { s = cut[0].replace(/꼽았고$/, "꼽았어요.").replace(/꼽혔고$/, "꼽혔어요."); }
      if (c && ok(c[0]) && ok(c[1]) && Math.abs(c[1] - c[0]) >= 10) o2 = c[1] > c[0] ? `옵션시장에서도 오르는 쪽(콜) 비중이 ${Math.round(c[0])}%에서 ${Math.round(c[1])}%로 늘어 관심이 함께 붙었어요.` : `다만 옵션시장에서는 오르는 쪽(콜) 비중이 ${Math.round(c[0])}%에서 ${Math.round(c[1])}%로 줄었어요.`;
      else if (ok(L.ev.vol) && L.ev.vol >= 1.3) o2 = `거래량도 평소의 ${L.ev.vol.toFixed(1)}배로 늘어 관심이 실제 거래로 이어졌어요.`;
      const from = t.gone || (t.fade[0] && { n: t.fade[0] });
      T["rot_" + m] = { why: s || (t.say[0] || {}).s || "", all: said2[0] || (t.say[0] || {}).s || "", mean: L.help, flow: o2, move: from && L.pk > 1 ? `${from.n}에서 ${jo(L.n, "으로", "로")} 관심이 옮겨 갔을 가능성이 있어요. ${press ? "언론도 순환매로 전했지만 " : ""}실제 자금 이동은 확인되지 않았어요.` : "", see: t.see };
      const bad = t.dn.filter(x => x.why.t), same = {}; bad.forEach(x => x.why.t.split(" · ").slice(x.why.own ? 1 : 0).forEach(y => { (same[y] = same[y] || []).push(x); })); const two = Object.entries(same).find(([, v]) => v.length > 1);
      T["bar_" + m] = two ? `약한 쪽에서는 ${and(two[1].map(x => x.why.own ? `${x.n}의 ${x.why.own}` : x.n))} 모두 **${two[0]}**가 이유로 꼽혔어요. ${two[1][0].help}` : bad[0] ? `가장 약한 ${bad[0].n}에서는 ${bad[0].why.own ? bad[0].why.own + "의 " : ""}**${bad[0].why.t.split(" · ").slice(bad[0].why.own ? 1 : 0).join(" · ")}**가 이유로 꼽혔어요. ${bad[0].help}` : "약한 쪽은 뚜렷한 이유를 꼽은 보도가 확인되지 않았어요.";
      T["barSee_" + m] = o.see["br_" + m]; T["stSee_" + m] = o.see["st_" + m];
    }
    /* 긍정·주의 — 저장된 상태 말을 그대로 나눈 것. 점수를 매기지 않는다 */
    const G = [], C = [], N = [], oL = o.opt.filter(Boolean), o1 = oL[oL.length - 1], o0 = oL[0], nl = o.nl.filter(ok), dn = nl.length > 1 ? nl[nl.length - 1] - nl[0] : null;
    if (/개선/.test(o.mk.econ || "")) G.push(["실물경제", "지표가 좋아진 테마가 더 많아요", "실물경제 개선 테마 우위"]); else if (/둔화|악화/.test(o.mk.econ || "")) C.push(["실물경제", "지표가 나빠진 테마가 더 많아요", "실물경제 둔화 테마 우위"]); else if (o.mk.econ) N.push(["실물경제", "뚜렷한 방향이 없어요"]);
    if (o1) (/불안|위험/.test(o1) ? C : /안정/.test(o1) ? G : N).push(["옵션 수급", o0 && o0 !== o1 ? `'${o0}'에서 '${jo(o1 + "'", "으로", "로").replace(o1 + "''", o1 + "'")} 바뀌었어요` : `한 주 내내 '${o1}'이었어요`, `옵션 분위기 '${o1}'`]);
    if (ok(dn)) (Math.abs(dn) < 30 ? N : dn > 0 ? G : C).push(["유동성", `시중에 도는 달러가 월요일보다 ${Math.round(Math.abs(dn) * 10).toLocaleString("en-US")}억 달러 ${dn > 0 ? "늘었어요" : "줄었어요"}`, `시중 달러 ${Math.round(Math.abs(dn) * 10).toLocaleString("en-US")}억 달러 ${dn > 0 ? "증가" : "감소"}`]);
    if (big.length) { const up = ((o.ix[0].r || 0) + (o.ix[2].r || 0)) > 0; (up ? G : C).push(["뉴스", and(big.slice(0, 2).map(x => x.replace(/^(연준의|미국의 대중|국제) ?/, ""))), big[0].replace(/^(연준의|미국의 대중|국제) ?/, "")]); } const lw = o.th.us.lead.why.t; if (lw) G.push(["뉴스", lw.split(" · ")[0].replace(/^미국의 /, "") + ` → ${o.th.us.lead.n} 강세`, `${o.th.us.lead.n} 강세`]);
    T.good = G; T.bad = C; T.mid = N; T.opSee = o.see.op; T.opMean = o.op.find(x => /뜻해요/.test(x)) || "";
    const AW = { "200일선 위 거리": "200일 평균보다 높고", "52주 고점 대비 위치": "52주 고점에 가까운 점", "실물경제 점수": "실물경제 지표가 좋은 점" }, aw = o.ai.why.map(x => AW[x]).filter(Boolean);
    T.ai = [aw.length === 2 ? `${jo(o.ai.rows[0].n, "은", "는")} 주가가 ${aw[0]} ${aw[1]}이 높게 평가됐어요.` : "", o.ai.sig ? `공식 픽은 ${o.ai.picks.join(" · ")}예요.` : "점수가 선정 기준에 못 미쳐 공식 픽은 없어요. 순위는 상승 확률이 아니에요."].filter(Boolean); T.aiSee = o.see.ai;
    T.bot = (o.bot.say || []).slice(0, 2); T.botSee = o.see.bot; T.audit = o.bot.ok == null ? "" : o.bot.ok ? "자체 점검 · 이번 주 이상 없음" : `자체 점검 · 확인할 것 ${o.bot.err}건`;
    o.t = T;
  }

  /* ── 그림 ── */
  const dash = (o, c, w, x0, y0, x1, y1, a = 3, b = 3) => { const n = Math.hypot(x1 - x0, y1 - y0), ux = (x1 - x0) / n, uy = (y1 - y0) / n; for (let t = 0; t < n; t += a + b) { const e = Math.min(n, t + a); o.push(["l", c, w, [x0 + ux * t, y0 + uy * t, x0 + ux * e, y0 + uy * e]]); } };
  const T = (o, s, x, y, z, c = "ink", g = 500, al = 0) => o.push(["t", c, String(s), x, y, z, g, al]);   // y = 글자 가운데
  const cut = (s, z, w) => len(s, z * .86) <= w ? s : s.split("·")[0];
  const fit = (s, z, w, min) => { const a = len(s, z); return a <= w ? z : Math.max(min || z * .8, z * w / a); };

  /** 세 지수의 월~금 흐름 — 점선은 지난주 마지막 종가, 장이 열린 날까지만 */
  function index(o, w, h, z = 1, face) {
    const op = [], n = 3, gap = 9, cw = (w - gap * 2 * (n - 1)) / n, all = o.ix.flatMap(x => x.v.filter(ok)), hi = Math.max(.3, ...all), lo = Math.min(-.3, ...all), top = 43 * z, bot = h - 34 * z;
    o.ix.forEach((x, i) => {
      const x0 = i * (cw + gap * 2), c = dir(x.r), px = k => x0 + 3 + k * (cw - 9) / 5, py = v => top + (hi - v) / (hi - lo) * (bot - top); if (i) op.push(["l", "line", 1, [x0 - gap, 2, x0 - gap, h - 2]]);
      const nz = fit(x.n + (x.s ? " " + x.s : ""), 11.5 * z, cw - 2, 9.5); T(op, x.n, x0, 7 * z, nz, "sub2", 600); if (x.s) T(op, x.s, x0 + len(x.n, nz) + 4, 7 * z, nz * .88, "sub", 500);
      T(op, pct(x.r), x0, 26 * z, 21 * z, c, 700); dash(op, "faint2", 1, px(0), py(0), x0 + cw, py(0));
      const P = x.v.map((v, k) => ok(v) ? [px(k), py(v)] : null), L = P.filter(Boolean); if (L.length > 1) { op.push(["p", c, .1, L.concat([[L[L.length - 1][0], py(0)], [L[0][0], py(0)]]).flat()]); op.push(["l", c, 2.2, L.flat()]); }
      L.slice(1, -1).forEach(p => op.push(["c", "tile", p[0], p[1], 2.3, c, 1.3])); const e = L[L.length - 1]; if (e) op.push(["c", c, e[0], e[1], 3.4]);
      o.wd.forEach((d, k) => { const on = ok(x.v[k + 1]); T(op, d, px(k + 1), h - 21 * z, 10 * z, on ? "sub2" : "faint2", on ? 600 : 400, 1); });
      T(op, "지난주 " + pct(x.p), x0, h - 6 * z, 10.5 * z, "sub", 500);
    }); return { w, h, ops: op };
  }
  /** 심리 네 가지 — 빈 동그라미는 지난주, 찬 동그라미는 이번 주 */
  function mood(o, w, h, z = 1) {
    const op = [], gap = 12, cw = (w - gap * 3) / 4; o.mood.forEach((m, i) => {
      const x0 = i * (cw + gap), p = v => x0 + 5 + (cw - 10) * Math.max(0, Math.min(1, (v - m.lo) / (m.hi - m.lo))), y = 41 * z, f = v => m.d ? v.toFixed(m.d) : String(Math.round(v)); T(op, m.n, x0, 7 * z, fit(m.n, 11 * z, cw, 9), "sub2", 600);
      if (!ok(m.v)) return T(op, "자료 없음", x0, 24 * z, 11 * z, "sub");
      T(op, f(m.v), x0, 24 * z, 17 * z, "ink", 700); const q = ok(m.p) ? m.v - m.p : null; if (ok(q) && Math.abs(q) > .04) T(op, (q > 0 ? "▲" : "▼") + f(Math.abs(q)), x0 + len(f(m.v), 17 * z) + 4, 25 * z, 10.5 * z, q > 0 ? "up" : "dn", 600);
      op.push(["r", "track", x0, y - 2, cw, 4, 2]); if (ok(m.p)) { op.push(["l", "faint2", 1.6, [p(m.p), y, p(m.v), y]]); op.push(["c", "tile", p(m.p), y, 4, "faint", 1.5]); } op.push(["c", "ink", p(m.v), y, 4.6]);
      T(op, m.st, x0, 56 * z, 10.5 * z, "sub2", 600); if (m.at) T(op, m.at, x0 + cw, 56 * z, 9.5 * z, "sub", 400, 2);
    }); return { w, h, ops: op };
  }
  const bez = (x0, y0, x1, y1) => [x0, y0, (x0 + x1) / 2, y0, (x0 + x1) / 2, y1, x1, y1];
  /** 순위 교차 — 왼쪽 지난주, 오른쪽 이번 주. 두 주의 상위 3개를 잇는다. 점선 아래는 3위 밖 */
  function slope(o, m, w, h, z = 1) {
    const op = [], t = o.th[m], R = t.all.filter(r => r.pk && (r.rk <= 3 || r.pk <= 3)), lx = w * .37, rx = w * .55, head = 15 * z, zt = 12.5 * z;
    const slots = k => { const a = R.slice().sort((p, q) => p[k] - q[k]), s = {}; let i = 0; a.forEach(r => { s[r.n] = r[k] <= 3 ? r[k] - 1 : 2 + (++i); }); return [s, 3 + i]; }, [ls, ln] = slots("pk"), [rs, rn] = slots("rk"), N = Math.max(ln, rn), y = s => head + 11 * z + s * (h - head - 20 * z) / (N - 1);
    T(op, "지난주", lx, 6 * z, 10.5 * z, "sub", 500, 1); T(op, "이번 주", rx, 6 * z, 10.5 * z, "ink", 700, 1); dash(op, "faint2", 1, 0, (y(2) + y(3)) / 2, w, (y(2) + y(3)) / 2, 4, 4);
    const col = r => r.n === t.lead.n ? "up" : t.gone && r.n === t.gone.n ? "dn" : "flat"; R.slice().sort((a, b) => (col(a) === "flat" ? 0 : 1) - (col(b) === "flat" ? 0 : 1)).forEach(r => { const c = col(r), a = y(ls[r.n]), b = y(rs[r.n]); op.push(["b", c, c === "flat" ? 2 : 2.8, bez(lx + 7, a, rx - 7, b)]); op.push(["c", c, lx, a, 4]); op.push(["c", c, rx, b, 4]); });
    R.forEach(r => { const a = y(ls[r.n]), b = y(rs[r.n]), L = r.pk <= 3, Q = r.rk <= 3, nz = fit(r.pk + "위 " + r.n, zt, lx - 12, 10); T(op, r.n, lx - 11, a, nz, L ? "ink" : "sub", L ? 600 : 500, 2); T(op, r.pk + "위", lx - 14 - len(r.n, nz), a, nz * .94, "sub", 500, 2);
      const pw = Q ? 48 * z : 0, rz = fit(r.rk + "위 " + r.n, zt, w - rx - 12 - pw, 10); T(op, r.rk + "위", rx + 11, b, rz * .94, "sub", 500); T(op, r.n, rx + 14 + len(r.rk + "위", rz * .94), b, rz, Q ? "ink" : "sub", Q ? 700 : 500); if (Q) T(op, pct(r.r), w, b, 12.5 * z, dir(r.r), 700, 2); });
    return { w, h, ops: op };
  }
  /** 좁은 칸의 순위 교차 — 이번 주 상위 셋이 어디서 왔는지 */
  function slopeMini(o, m, w, h, z = 1, name) {
    const op = [], t = o.th[m], R = t.all.slice(0, 3), a = 27 * z, b = a + Math.min(44 * z, w * .19), head = name ? 17 * z : 2, y = i => head + 9 * z + i * (h - head - 18 * z) / 2, mx = Math.max(...R.map(r => r.pk || 1)), ord = R.slice().sort((p, q) => (p.pk || 99) - (q.pk || 99)), s = {}; ord.forEach((r, i) => { s[r.n] = i; });
    if (name) T(op, name, 0, 7 * z, 11 * z, "sub", 500);
    R.slice().reverse().forEach(r => { const i = r.rk - 1, c = i === 0 ? "up" : "flat", p = y(s[r.n]), q = y(i); op.push(["b", c, i === 0 ? 2.6 : 1.9, bez(a + 5, p, b - 5, q)]); op.push(["c", c, a, p, 3.2]); op.push(["c", c, b, q, 3.2]); });
    R.forEach(r => { const i = r.rk - 1, p = y(s[r.n]), q = y(i), pw = 41 * z, nn = cut(r.n, 12.5 * z, w - b - 9 - pw), nz = fit(nn, 12.5 * z, w - b - 9 - pw, 9.5); T(op, (r.pk || "–") + "위", a - 7, p, 10 * z, "sub", 500, 2); T(op, nn, b + 8, q, nz, "ink", i === 0 ? 700 : 600); T(op, pct(r.r), w, q, 12 * z, dir(r.r), 700, 2); });
    return { w, h, ops: op };
  }
  /** 강세·약세 셋씩 — 이름 아래에 언론이 꼽은 이유, 점선은 지수 */
  function bars(o, m, w, h, z = 1) {
    const op = [], t = o.th[m], R = t.up.concat(t.dn), nw = w * .43, pw = 52 * z, x0 = nw + 4, x1 = w - pw, mxp = Math.max(.5, ...R.map(r => r.r)), mxn = Math.max(.5, ...R.map(r => -r.r)), zero = x0 + (x1 - x0) * mxn / (mxn + mxp), k = (x1 - x0) / (mxn + mxp), gap = 7, rh = (h - gap) / 6;
    R.forEach((r, i) => { const y = i * rh + (i > 2 ? gap : 0) + rh / 2, v = r.r * k, c = dir(r.r), one = r.why.t.split(" · ").slice(0, r.why.own ? 2 : 1).join(" · "), why = one ? (r.why.k === "near" ? "가능한 해석 · " : "") + one : "뚜렷한 이유 확인 안 됨"; let wz = 10.5 * z; T(op, r.n, 0, y - 7 * z, 12.5 * z, "ink", 700); wz = fit(why, wz, nw - 2, 9.5); let s = why; while (len(s, wz) > nw - 2 && s.length > 4) s = s.slice(0, -1); if (s !== why) s = s.replace(/[ ·]+$/, "") + "…"; T(op, s, 0, y + 8 * z, wz, r.why.t ? "sub2" : "sub", 500);
      op.push(["r", c, v >= 0 ? zero : zero + v, y - 7 * z, Math.max(1.5, Math.abs(v)), 14 * z, 3.5]); T(op, pct(r.r), w, y, 12.5 * z, c, 700, 2); });
    op.push(["l", "faint2", 1, [zero, 0, zero, h]]); if (ok(t.bench)) { const b = zero + t.bench * k; dash(op, "ink2", 1.2, b, 0, b, h, 3, 3); } return { w, h, ops: op, note: ok(t.bench) ? `점선 ${m === "us" ? "S&P500" : "KODEX 200"} ${pct(t.bench)}` : "" };
  }
  /** 좁은 칸의 강세·약세 셋씩 — 이름과 수 아래에 얇은 막대 */
  function barsMini(o, m, w, h, z = 1, name) {
    const op = [], t = o.th[m], R = t.up.concat(t.dn), head = name ? 18 * z : 0, gap = 6, rh = (h - head - gap) / 6, mxp = Math.max(.5, ...R.map(r => r.r)), mxn = Math.max(.5, ...R.map(r => -r.r)), zero = w * mxn / (mxn + mxp), k = w / (mxn + mxp); if (name) T(op, name, 0, 7 * z, 11 * z, "sub", 500);
    R.forEach((r, i) => { const y = head + i * rh + (i > 2 ? gap : 0), c = dir(r.r), v = r.r * k; T(op, cut(r.n, 12 * z, w - 48 * z), 0, y + 6 * z, 12 * z, "ink", 600); T(op, pct(r.r), w, y + 6 * z, 12 * z, c, 700, 2); op.push(["r", "track", 0, y + rh - 6.5 * z, w, 4, 2]); op.push(["r", c, v >= 0 ? zero : zero + v, y + rh - 6.5 * z, Math.max(2, Math.abs(v)), 4, 2]); });
    R.forEach((r, i) => { const y = head + i * rh + (i > 2 ? gap : 0) + rh - 6.5 * z; op.push(["l", "ink2", 1, [zero, y - 1, zero, y + 5]]); }); return { w, h, ops: op };
  }
  /** 중형: 지수 셋을 한 줄씩 — 이름 · 월~금 선 · 주간 수익률 */
  function ixMini(o, w, h, z = 1) {
    const op = [], rh = h / 3; o.ix.forEach((x, i) => { const y0 = i * rh + 3, H = rh - 6, L = x.v.map((v, k) => [k, v]).filter(p => ok(p[1])), hi = Math.max(.1, ...L.map(p => p[1])), lo = Math.min(-.1, ...L.map(p => p[1])), x0 = 57 * z, x1 = w - 42 * z, px = k => x0 + 3 + k * (x1 - x0 - 6) / 5, py = v => y0 + 3 + (hi - v) / (hi - lo) * (H - 6), c = dir(x.r), e = L[L.length - 1]; T(op, x.k === "KOSPI" ? "KODEX 200" : x.n, 0, y0 + H / 2, 10.5 * z, "sub2", 600); dash(op, "faint2", 1, x0, py(0), x1, py(0)); op.push(["l", c, 2, L.flatMap(p => [px(p[0]), py(p[1])])]); op.push(["c", c, px(e[0]), py(e[1]), 2.8]); T(op, pct(x.r), w, y0 + H / 2, 12.5 * z, c, 700, 2); }); return { w, h, ops: op };
  }
  /** 테마 하나의 순위 이동 — 지난주 순위에서 이번 주 순위로 */
  const hopLine = (op, r, x0, x1, y0, y1, z) => { const up = !r.pk || r.pk >= r.rk, a = r.pk === r.rk ? (y0 + y1) / 2 : up ? y1 : y0, b = r.pk === r.rk ? a : up ? y0 : y1, c = up ? "up" : "dn"; op.push(["b", c, 2.8, bez(x0 + 5, a, x1 - 5, b)]); op.push(["c", "tile", x0, a, 4, c, 2]); op.push(["c", c, x1, b, 4.6]); return [a, b]; };
  const cause = (r, n) => { const y = r.why.t.split(" · "); return ((r.why.own ? y[1] : y[0]) || "이유 확인 안 됨").replace(new RegExp("^" + n + "의 "), ""); };
  /** 중형: 미국·한국 주도 테마가 몇 위에서 올라왔는지와 이유 */
  function lead2(o, w, h, z = 1) {
    const op = [], rh = h / 2, x = 40 * z; [["us", "미국"], ["kr", "한국"]].forEach(([m, n], i) => { const r = o.th[m].lead, y = i * rh, q = `${r.pk || "–"}→${r.rk}위 · ${cause(r, n)}`; if (i) op.push(["l", "line", 1, [0, y, w, y]]); hopLine(op, r, 6, 28 * z, y + 10 * z, y + rh - 10 * z, z); T(op, n, x, y + rh / 2 - 8 * z, 10.5 * z, "sub", 600); T(op, r.n, x + len(n, 10.5 * z) + 5, y + rh / 2 - 8 * z, 14 * z, "ink", 700); T(op, pct(r.r), w, y + rh / 2 - 8 * z, 13 * z, dir(r.r), 700, 2); T(op, q, x, y + rh / 2 + 9 * z, fit(q, 11 * z, w - x, 9.5), "sub2", 500); }); return { w, h, ops: op };
  }
  /** 소형: 가장 크게 움직인 주도 테마 하나 */
  function hop(o, m, w, h, z = 1, n = "") {
    const op = [], r = o.th[m].lead, s = cause(r, n), xa = 34 * z, xb = xa + 34 * z, [a, b] = hopLine(op, r, xa, xb, 11 * z, h - 30 * z, z); T(op, (r.pk || "–") + "위", xa - 8, a, 12 * z, "sub", 600, 2); T(op, r.rk + "위 " + r.n, xb + 9, b, fit(r.rk + "위 " + r.n, 14 * z, w - xb - 9, 10.5), "ink", 700); T(op, pct(r.r), w, h - 32 * z, 15 * z, dir(r.r), 700, 2); op.push(["l", "line", 1, [0, h - 19 * z, w, h - 19 * z]]); const q = n + " · " + s; T(op, q, 0, h - 7 * z, fit(q, 11.5 * z, w, 9.5), "sub2", 600); return { w, h, ops: op };
  }
  /** 이번 주 평소보다 많이 나온 뉴스 — 점선은 평소(1배) */
  function news(o, w, h, z = 1) {
    const op = [], R = o.news, lw = 118 * z, pw = 42 * z, mx = Math.max(2, ...R.map(r => r.x)), rh = h / Math.max(1, R.length), k = (w - lw - pw) / mx; R.forEach((r, i) => { const y = (i + .5) * rh, nz = fit(r.n, 11.5 * z, lw - 8, 9.5); T(op, r.n, 0, y, nz, "sub2", 600); op.push(["r", "flat", lw, y - 5 * z, Math.max(3, r.x * k), 10 * z, 3]); T(op, r.x.toFixed(1) + "배", w, y, 11.5 * z, "ink", 700, 2); }); dash(op, "ink2", 1.1, lw + k, 0, lw + k, h); return { w, h, ops: op };
  }
  /** 좁은 칸의 AI 관찰 순위 */
  function aiMini(o, w, h, z = 1, rows = 5) {
    const op = [], R = o.ai.rows.slice(0, rows), rh = h / R.length; R.forEach((r, i) => { const y = (i + .5) * rh, up = r.p && r.r < r.p, dn = r.p && r.r > r.p; T(op, String(r.r), 0, y, 12 * z, "sub", 600); T(op, cut(r.n, 12.5 * z, w - 52 * z), 14 * z, y, 12.5 * z, "ink", i ? 600 : 700); T(op, up ? "▲" + (r.p - r.r) : dn ? "▼" + (r.r - r.p) : "유지", w, y, 11 * z, up ? "up" : dn ? "dn" : "sub", 600, 2); }); return { w, h, ops: op };
  }
  /** 테마 하나의 최근 20거래일 — 회색 선은 지수, 옅은 칸이 이번 주 */
  function line(r, w, h, z = 1, nm) {
    const op = [], l = r.line; if (!l) return { w, h, ops: op }; const V = l.v, M = l.m, all = V.concat(M), hi = Math.max(...all), lo = Math.min(...all), px = i => 3 + i * (w - 8) / (V.length - 1), py = v => 5 + (hi - v) / (hi - lo || 1) * (h - 10), c = dir(r.r);
    op.push(["r", "well", px(l.z) - 1, 0, w - px(l.z) + 1, h, 6]); dash(op, "faint2", 1, 0, py(0), w, py(0)); op.push(["l", "flat", 1.5, M.flatMap((v, i) => [px(i), py(v)])]); op.push(["l", c, 2.3, V.flatMap((v, i) => [px(i), py(v)])]); op.push(["c", c, px(V.length - 1), py(V[V.length - 1]), 3.3]); return { w, h, ops: op };
  }
  /** 종목 하나의 최근 20거래일 일봉 — 옅은 칸이 이번 주 */
  function candle(s, from, w, h) {
    const op = [], b = s.b || [], n = b.length; if (!n) return { w, h, ops: op }; const hi = Math.max(...b.map(x => x[2])), lo = Math.min(...b.map(x => x[3])), st = w / n, py = v => 3 + (hi - v) / (hi - lo || 1) * (h - 6), k = b.findIndex(x => x[0] >= from); if (k >= 0) op.push(["r", "well", k * st, 0, w - k * st, h, 5]);
    b.forEach((x, i) => { const m = (i + .5) * st, c = x[4] >= x[1] ? "up" : "dn", a = py(Math.max(x[1], x[4])), e = py(Math.min(x[1], x[4])); op.push(["l", c, 1, [m, py(x[2]), m, py(x[3])]]); op.push(["r", c, m - st * .34, a, st * .68, Math.max(1, e - a), 1]); }); return { w, h, ops: op };
  }
  /** 요일별 네 줄 — 옵션 분위기 · 오른 종목 비율 · 시중 달러 · 가장 늘어난 뉴스 */
  function factors(o, w, h, z = 1) {
    const op = [], lw = 74 * z, n = o.wd.length, cw = (w - lw) / n, cx = i => lw + (i + .5) * cw, rh = (h - 16 * z) / 3, Y = r => 16 * z + (r + .5) * rh; o.wd.forEach((d, i) => T(op, d, cx(i), 6 * z, 10.5 * z, ok(o.wide[i]) ? "sub2" : "faint2", 600, 1));
    ["옵션 분위기", "오른 종목", "시중 달러"].forEach((s, r) => T(op, s, 0, Y(r), 11.5 * z, "sub2", 600));
    o.opt.forEach((s, i) => { if (!s) return T(op, "휴장", cx(i), Y(0), 10 * z, "faint2", 500, 1); const bad = /불안|위험/.test(s), g = /안정/.test(s); op.push(["r", bad ? "caubg" : g ? "posbg" : "well", cx(i) - cw / 2 + 3, Y(0) - 10 * z, cw - 6, 20 * z, 7]); T(op, s, cx(i), Y(0), 11 * z, bad ? "cau" : g ? "pos" : "sub2", 700, 1); });
    o.wide.forEach((v, i) => { if (!ok(v)) return; const H = rh - 17 * z; op.push(["r", v >= 50 ? "up" : "dn", cx(i) - 11, Y(1) + rh / 2 - 3 - H * v / 100, 22, Math.max(2, H * v / 100), Math.min(3, H * v / 200)]); T(op, Math.round(v) + "%", cx(i), Y(1) + rh / 2 - 10 * z - H * v / 100, 10 * z, "sub2", 600, 1); });
    const L = o.nl.map((v, i) => ok(v) ? [cx(i), v] : null).filter(Boolean); if (L.length > 1) { const hi = Math.max(...L.map(p => p[1])), lo = Math.min(...L.map(p => p[1])), py = v => Y(2) - rh / 2 + 9 + (hi - v) / (hi - lo || 1) * (rh - 18), c = L[L.length - 1][1] >= L[0][1] ? "up" : "dn", P = L.map(p => [p[0], py(p[1])]); op.push(["l", c, 2.2, P.flat()]); P.forEach((p, i) => op.push(["c", i === P.length - 1 ? c : "tile", p[0], p[1], 3, c, 1.4])); }
    return { w, h, ops: op };
  }
  /** AI 관찰 순위의 지난주 → 이번 주, 아래는 1위 점수와 선정 기준 */
  function ai(o, w, h, z = 1, rows = 5) {
    const op = [], R = o.ai.rows.slice(0, rows), bar = 30 * z, rh = (h - bar) / R.length, lx = 26 * z, rx = lx + 52 * z, y = i => (i + .5) * rh, ord = R.slice().sort((a, b) => (a.p || 99) - (b.p || 99)), s = {}; ord.forEach((r, i) => { s[r.n] = i; });
    R.forEach((r, i) => { const up = r.p && r.r < r.p, dn = r.p && r.r > r.p, c = up ? "up" : dn ? "dn" : "flat"; op.push(["b", c, up || dn ? 2.3 : 1.9, bez(lx + 5, y(s[r.n]), rx - 5, y(i))]); op.push(["c", c, lx, y(s[r.n]), 3.2]); op.push(["c", c, rx, y(i), 3.2]); T(op, r.p ? r.p + "위" : "–", lx - 7, y(s[r.n]), 10 * z, "sub", 500, 2); T(op, r.r + "위", rx + 9, y(i), 11.5 * z, "sub", 600); T(op, r.n, rx + 14 + len(r.r + "위", 11.5 * z), y(i), 13 * z, "ink", i ? 600 : 700); T(op, up ? "▲" + (r.p - r.r) : dn ? "▼" + (r.r - r.p) : "유지", w, y(i), 11.5 * z, up ? "up" : dn ? "dn" : "sub", 600, 2); });
    const lo = Math.min(o.ai.s1, o.ai.thr) - .12, hi = Math.max(o.ai.s1, o.ai.thr) + .05, px = v => w * (v - lo) / (hi - lo), yb = h - 6 * z; T(op, "1위 점수 " + o.ai.s1.toFixed(3), 0, yb - 14 * z, 10.5 * z, "sub2", 600); T(op, "선정 기준 " + o.ai.thr.toFixed(3), w, yb - 14 * z, 10.5 * z, "sub2", 600, 2); op.push(["r", "track", 0, yb - 3, w, 6, 3]); op.push(["r", o.ai.sig ? "up" : "flat", 0, yb - 3, px(o.ai.s1), 6, 3]); op.push(["l", "ink", 2, [px(o.ai.thr), yb - 7, px(o.ai.thr), yb + 6]]); return { w, h, ops: op };
  }
  /** 나스닥100 최근 20거래일과 20일 평균선 */
  function qline(o, w, h, z = 1) {
    const op = [], q = o.next.q; if (!q) return { w, h, ops: op }; const b = q.b.map(x => Array.isArray(x) ? x[4] : x), m = q.m, all = b.concat(m), hi = Math.max(...all), lo = Math.min(...all), R = 62 * z, px = i => 3 + i * (w - R - 6) / (b.length - 1), py = v => 6 + (hi - v) / (hi - lo || 1) * (h - 12), e = b[b.length - 1], a = m[m.length - 1]; op.push(["l", "flat", 1.8, m.flatMap((v, i) => [px(i), py(v)])]); op.push(["l", "ink", 2.2, b.flatMap((v, i) => [px(i), py(v)])]); op.push(["c", "ink", px(b.length - 1), py(e), 3.3]);
    let y1 = py(e), y2 = py(a); if (Math.abs(y1 - y2) < 15 * z) { const c = (y1 + y2) / 2, s = e >= a ? -1 : 1; y1 = c + s * 7.5 * z; y2 = c - s * 7.5 * z; } const cl = v => Math.max(6, Math.min(h - 6, v)); T(op, "지금 " + Math.round(e), w, cl(y1), 11 * z, "ink", 700, 2); T(op, "20일 " + Math.round(a), w, cl(y2), 11 * z, "sub", 500, 2); return { w, h, ops: op };
  }
  /** 다음 주 달력 — 쉬는 날과 확정된 일정만 */
  function week(o, w, h, z = 1) {
    const op = [], n = 5, cw = w / n, d0 = new Date(o.next.a + "T00:00:00Z").getTime(); for (let i = 0; i < n; i++) { const d = new Date(d0 + i * 864e5).toISOString().slice(0, 10), x = o.next.days.find(q => q.d === d), E = x ? (x.ev || []).map(e => ["ev", (e.t === "고용" ? "고용 지표" : e.t)]).concat((x.er || []).map(e => ["er", e.n])) : [], on = E.length, c = i * cw; op.push(["r", on ? "well" : "tile", c + 2, 0, cw - 4, h, 9]); T(op, wd(d), c + cw / 2, 11 * z, 11 * z, on ? "ink" : "sub", on ? 700 : 500, 1); T(op, String(+d.slice(8)), c + cw / 2, 26 * z, 13 * z, on ? "ink" : "sub", on ? 700 : 500, 1);
      if (on > 1) T(op, "+" + (on - 1), c + cw / 2 + len(String(+d.slice(8)), 13 * z) / 2 + 3, 26 * z, 10 * z, "sub2", 600); E.slice(0, 1).forEach(e => { const s = e[1].length > 5 && len(e[1], 10 * z) > cw - 8 ? [e[1].slice(0, (e[1].length >> 1) + 1), e[1].slice((e[1].length >> 1) + 1)] : [e[1]]; s.forEach((t, k) => T(op, t, c + cw / 2, (42 + k * 12 - (s.length > 1 ? 2 : -3)) * z, 10 * z, e[0] === "ev" ? "cau" : "blue", 700, 1)); }); } return { w, h, ops: op };
  }
  /** 로봇 다섯의 이번 주 — 점선은 나스닥100 */
  function bots(o, w, h, z = 1) {
    const op = [], R = o.bot.rows, lw = 86 * z, pw = 46 * z, all = R.map(r => r.r).concat(o.bot.qqq || 0, 0).filter(ok), hi = Math.max(.3, ...all), lo = Math.min(-.3, ...all), x = v => lw + (w - lw - pw) * (v - lo) / (hi - lo), rh = h / R.length; R.forEach((r, i) => { const y = (i + .5) * rh, a = x(0), b = x(r.r); T(op, r.n, 0, y, 12 * z, "ink", 600); op.push(["r", dir(r.r), Math.min(a, b), y - 5.5 * z, Math.max(1.5, Math.abs(b - a)), 11 * z, 3]); T(op, pct(r.r), w, y, 12 * z, dir(r.r), 700, 2); }); op.push(["l", "faint2", 1, [x(0), 0, x(0), h]]); if (ok(o.bot.qqq)) dash(op, "ink2", 1.2, x(o.bot.qqq), 0, x(o.bot.qqq), h); return { w, h, ops: op, note: ok(o.bot.qqq) ? "점선 나스닥100 " + pct(o.bot.qqq) : "" };
  }
  const API = { brief, bare, bold, pct, dir, md, len, index, mood, slope, slopeMini, bars, barsMini, ixMini, lead2, hop, line, candle, factors, news, ai, aiMini, qline, week, bots }; if (typeof module !== "undefined" && module.exports) module.exports = API; root.BRIEF = API;
})(typeof globalThis !== "undefined" ? globalThis : this);

/* 주간 브리핑 위젯의 배치 — core.js의 글과 그림을 카드로 묶는다. 갤럭시와 아이폰이 같은 목록을 그린다.
   카드 = {h 제목, n 제목 옆 작은 글, x 제목 카드(파란 머리), b [칸…]}. 칸의 종류(k):
   g 그림 · t 문단(l 이름표) · s 볼 것 · p 한 줄 이름과 수 · u 작은 회색 글 · i 이름표 달린 한 줄 · d 가는 줄 · w 두 칸 나란히 · v 빈 틈 */
(function (root) {
  "use strict";
  const C = typeof module !== "undefined" && module.exports ? require("./core.js") : root.BRIEF, N = [["us", "미국"], ["kr", "한국"]];
  /** 색 이름 → 라이트·다크 */
  const PAL = { light: { box: "#E9EFF8", tile: "#FFFFFF", well: "#F1F5FB", ink: "#191F28", ink2: "#434E5C", sub: "#6B7684", sub2: "#434E5C", faint: "#8B95A3", faint2: "#B9C3D0", line: "#E3E9F1", track: "#E4E9F1", up: "#E5484D", dn: "#2F6FED", flat: "#A9B4C2", pos: "#1B7F55", cau: "#C9502F", posbg: "#E4F4EC", caubg: "#FCEBE5", blue: "#3565B0" },
    dark: { box: "#111823", tile: "#1F2937", well: "#273347", ink: "#F4F7FB", ink2: "#CBD3E0", sub: "#A3ADBE", sub2: "#CBD3E0", faint: "#8492A6", faint2: "#566378", line: "#33415A", track: "#35425A", up: "#FF7A7A", dn: "#7FAAFF", flat: "#64748B", pos: "#5CCB98", cau: "#F59A82", posbg: "#1F3D35", caubg: "#45302F", blue: "#A9D4FF" } };
  const t = (s, l, o) => s ? Object.assign({ k: "t", s, l }, o) : null, s = (x, o) => x ? Object.assign({ k: "s", s: x }, o) : null, u = (x, c, o) => Object.assign({ k: "u", s: x, c }, o), p = (n, v, c, o) => Object.assign({ k: "p", n, v, c }, o), d = h => ({ k: "d", h: h || 21 }), gap = h => ({ k: "v", h });
  /** 그림: f(높이) → 점·선 목록. lo~hi 사이에서 높이를 바꿀 수 있다 */
  const g = (f, h, lo, hi) => ({ k: "g", f, h, lo: lo || h, hi: hi || h });
  const two = (a, b, q) => ({ k: "w", a: a.filter(Boolean), b: b.filter(Boolean), q }), card = (h, n, b, o) => Object.assign({ h, n, b: b.filter(Boolean) }, o);
  /** 이유 보도가 있는 종목을 먼저 */
  const rep = L => L.find(x => (x.k === "said" || x.k === "near") && x.why) || L[0], span = o => C.md(o.from) + "~" + C.md(o.to);
  const why = x => u(x.why ? (x.k === "near" ? "가능한 해석 · " : "언론 · ") + "**" + x.why + "**" : "뚜렷한 이유 확인 안 됨", "ink2", { one: 1 });
  const word = o => o.ai.sig ? "정식 픽 있음" : "정식 픽 없음", short = x => x.replace(/^(연준의|미국의 대중|국제) ?/, "");
  const lead = o => N.map(([k]) => k).sort((a, b) => { const j = k => { const r = o.th[k].lead; return (r.pk || r.rk) - r.rk; }; return j(b) - j(a); })[0];

  /** 전체 — 갤럭시에서 밀어 보는 카드들. w = 카드 안쪽 폭 */
  function all(o, w) {
    const T = o.t, half = (w - 12) / 2, K = {};
    K.ix = card("이번 주 지수", "점선 = 지난주 종가 · 흐린 요일 = 휴장", [g(h => C.index(o, w, h), 164), t(T.wide), s(T.ixSee)]);
    K.mood = card("시장 심리", "○ 지난주 → ● 이번 주", [g(h => C.mood(o, w, h, 1.15), 74), t(T.mood[0]), s(T.moodSee)]);
    N.forEach(([k, n]) => {
      const R = T["rot_" + k], z = o.th[k], dot = C.bars(o, k, w, 252).note, L = x => [p(x.n, C.pct(x.r), C.dir(x.r)), x.line && g(h => C.line(x, half, h), 88)];
      K["rot_" + k] = card(n + " 테마 순환매", "지난주 → 이번 주 순위", [g(h => C.slope(o, k, w, h), k === "us" ? 200 : 212), t([R.why, R.mean].filter(Boolean).join(" ")), t([R.flow, R.move].filter(Boolean).join(" ")), s(R.see)]);
      K["bar_" + k] = card(n + " 강한 테마 · 약한 테마", dot, [g(h => C.bars(o, k, w, h), 252), d(), two(L(z.up[0]), L(z.dn[0]), 12), u(`최근 20거래일 · 회색 = ${k === "us" ? "S&P500" : "KODEX 200"} · 옅은 칸 = 이번 주`), t(T["bar_" + k]), s(T["barSee_" + k])]);
    });
    const st = (x, lab) => x ? [u(lab), p(x.n, C.pct(x.r), C.dir(x.r)), g(h => C.candle(x, o.from, half, h), 104), why(x)] : [u(lab), u("자료 없음")], a = o.th.us, b = o.th.kr, say = x => x && x.one ? t(`**${x.n}** · ${x.one}`) : null;
    K.stock = card("대표 종목", "최근 20거래일 일봉", [two(st(rep(a.su), "미국 강세"), st(rep(a.sd), "미국 약세"), 12), d(), two(st(rep(b.su), "한국 강세"), st(rep(b.sd), "한국 약세"), 12), say(rep(a.su)), say(rep(a.sd)), s(T.stSee_us)]);
    const li = L => L.map(x => ({ k: "i", l: x[0], s: x[1] }));
    K.fac = card("긍정 요인 · 주의 요인", "오른 종목 = S&P500 기준", [g(h => C.factors(o, w, h), 190)].concat(o.news.length ? [d(), u("평소보다 늘어난 뉴스 · 점선 = 평소"), gap(4), g(h => C.news(o, w, h), 24 * o.news.length)] : [], T.good.length || T.bad.length ? [d()] : [], T.good.length ? [p("긍정", "", "pos", { nc: "pos" })].concat(li(T.good)) : [], T.bad.length ? [gap(7), p("주의", "", "cau", { nc: "cau" })].concat(li(T.bad)) : [], [s([T.opSee, T.opMean].filter(Boolean).join(" "))]));
    K.ai = card("AI 관찰 테마", word(o), [g(h => C.ai(o, w, h), 220), t(T.ai.join(" ")), s(T.aiSee)]);
    K.next = card("다음 주", C.md(o.next.a) + "~" + C.md(o.next.b), [g(h => C.week(o, w, h), 66)].concat(o.next.q ? [gap(11), u("나스닥100(QQQ) · 회색 = 20일 평균"), gap(3), g(h => C.qline(o, w, h), 120)] : [], [t(o.next.good, "좋은 쪽", { lc: "pos" }), t(o.next.bad, "나쁜 쪽", { lc: "cau" }), T.watch && s("**" + T.watch.h + "**")]));
    if (o.bot.rows.length) K.bot = card("로봇 모의매매", C.bots(o, w, 150).note, [g(h => C.bots(o, w, h), 30 * o.bot.rows.length), t(T.bot.join(" ")), s((T.audit ? "**" + T.audit + "** · " : "") + (T.botSee || ""))]);
    return K;
  }
  const top = (o, r, h, x, y) => ({ x: 1, l: "지금이니? 주간 브리핑" + (y || ""), r: r || span(o), h, p: x });
  /** 대형에 들어가는 두 카드: 지수 · 테마 순위 이동 */
  const ixCard = (o, w, h, lo, hi) => card("", "", [g(q => C.index(o, w, q), h, lo, hi)]);
  const mini = (o, w, f, h, lo, hi, n) => two([g(q => C[f](o, "us", (w - 18) / 2, q, 1, "미국 " + n), h, lo, hi)], [g(q => C[f](o, "kr", (w - 18) / 2, q, 1, "한국 " + n), h, lo, hi)], 18);
  const watch = (o, l) => o.t.watch ? t("**" + o.t.watch.h + "**", l || "볼 것", { lc: "ink", one: 1 }) : null;
  const big = (o, w) => [Object.assign(top(o, "", o.title, o.t.causes.slice(0, 2).map(x => "**" + x + "**").join(" · ") || o.t.sub), { one: 1 }), ixCard(o, w, 98, 92, 132), card("", "", [mini(o, w, "slopeMini", 70, 66, 92, "테마 순위 이동")].concat(N.map(([k, n]) => t(o.t["rot_" + k].why, n, { one: 1 })), [watch(o)]))];

  /** 세로로 긴 아이폰 위젯 세 장. drop이 큰 카드부터 자리가 모자랄 때 뺀다 */
  function page(o, n, w) {
    const T = o.t, U = o.th.us, R = o.th.kr, c = (w - 18) / 2;
    if (n === 2) {
      const ln = x => x.line ? [p(x.n + " 20일", "", "", { z: 12 }), g(h => C.line(x, c, h), 32, 26, 46)] : [], st = x => x ? [p(x.n, C.pct(x.r), C.dir(x.r), { z: 12.5 }), g(h => C.candle(x, o.from, c, h), 36, 30, 52), why(x)] : [u("자료 없음")];
      return [top(o, "2 / 3", "", "", " · 테마와 종목"), card("", "", [mini(o, w, "barsMini", 156, 154, 176, "강세·약세 TOP 3"), gap(6), two(ln(U.up[0]), ln(R.up[0]), 18)]),
        card("", "", [two(st(rep(U.su)), st(rep(R.su)), 18), gap(5), two(st(rep(U.sd)), st(rep(R.sd)), 18)], { drop: 1 }), card("", "", [t(T.bar_us), t(T.barSee_us, "볼 것", { lc: "ink" })], { drop: 2 })];
    }
    if (n === 3) {
      const li = (L, a, k) => [p(a, "", "", { nc: k, z: 12 })].concat(L.length ? L.slice(0, 3).map(x => u(x[2] || x[1], "ink", { z: 12.5, one: 1 })) : [u("뚜렷한 것 없음")]);
      return [top(o, "3 / 3", "", "", " · 긍정·주의와 다음 주"), card("", "", [g(h => C.factors(o, w, h), 113, 104, 136), gap(7), two(li(T.good, "긍정 요인", "pos"), li(T.bad, "주의 요인", "cau"), 18)]),
        card("", "", [two([p("AI 관찰 테마", word(o).replace(" 있음", ""), "sub", { vz: 11.5 }), gap(3), g(h => C.aiMini(o, c, h), 92, 82, 112)], [p("로봇", T.audit ? T.audit.includes("이상 없음") ? "이상 없음" : "확인 필요" : "", "sub", { vz: 11.5 }), gap(3), g(h => C.bots(o, c, h, .88), 92, 82, 112)], 18)], { drop: 2 }),
        card("", "", [g(h => C.week(o, w, h), 61, 61, 72), t(T.watch && T.watch.s), t(T.ixSee, "볼 것", { lc: "ink" })], { drop: 1 })];
    }
    return [top(o, "", o.title, T.lead[0] || T.sub), card("", "", [g(h => C.index(o, w, h), 112, 100, 146), d(15), g(h => C.mood(o, w, h), 62, 62, 66)]),
      card("", "", [mini(o, w, "slopeMini", 80, 70, 104, "테마 순위 이동")].concat(N.map(([k, n]) => t(T["rot_" + k].all, n)))), card("", "", [watch(o, "다음 주 볼 것")], { drop: 1 })];
  }
  /** 중형 그림 한 장: 왼쪽 지수 셋, 오른쪽 주도 테마 둘 */
  function mid(o, w, h) {
    const a = C.ixMini(o, 134, h), x = 134 + 29, b = C.lead2(o, w - x, h), ops = a.ops.concat([["l", "line", 1, [134 + 14.5, 2, 134 + 14.5, h - 2]]], b.ops.map(q => move(q, x, 0))); return { w, h, ops };
  }
  const move = (q, x, y) => { q = q.slice(); const P = v => v.map((n, i) => n + (i % 2 ? y : x)); if (q[0] === "t") { q[3] += x; q[4] += y; } else if (q[0] === "c" || q[0] === "r") { q[2] += x; q[3] += y; } else q[3] = P(q[3]); return q; };
  const medium = (o, w, h) => [{ x: 1, l: "", r: "주간 " + span(o), h: o.title, p: o.t.causes.slice(0, 2).map(short).join(" · ") || o.t.sub, one: 1 }, card("", "", [g(q => mid(o, w, q), h, 70, 200)])];
  const small = (o, w, h) => { const k = lead(o); return [{ x: 1, l: "주간 브리핑", r: span(o), h: o.title, one: 1 }, card("", "", [g(q => C.hop(o, k, w, q, 1, k === "us" ? "미국" : "한국"), h, 70, 190)])]; };

  /** 그림을 정해진 높이로 그려 넣는다(갤럭시: 그대로 저장) */
  const R1 = v => Math.round(v * 100) / 100, slim = ops => ops.map(q => q.map(v => typeof v === "number" ? R1(v) : Array.isArray(v) ? v.map(R1) : v));
  const set = b => b.k === "g" ? { k: "g", g: (c => ({ w: c.w, h: c.h, ops: slim(c.ops) }))(b.f(b.h)) } : b.k === "w" ? { k: "w", a: b.a.map(set), b: b.b.map(set), q: b.q } : b, done = L => L.map(c => c.b ? Object.assign({}, c, { b: c.b.map(set) }) : c);
  /** 갤럭시에 넘기는 전부. one = 한 줄로 밀어 보기, big = 대형에서 먼저 보이는 카드, duo = 펼친 화면 두 줄 */
  function galaxy(o) {
    const w = 312, K = all(o, w), L = k => k.map(x => K[x]).filter(Boolean), H = top(o, "", o.title, o.t.lead.join(" ") || o.t.sub);
    const cards = { hero: H, big: big(o, w) }; for (const k in K) cards[k] = K[k];
    const out = { v: 1, pal: PAL, id: o.id, title: o.title, asof: o.asof, c: {}, one: ["ix", "mood", "rot_us", "rot_kr", "bar_us", "bar_kr", "stock", "fac", "ai", "next", "bot"].filter(k => K[k]), rest: ["mood", "bar_us", "bar_kr", "stock", "fac", "ai", "next", "bot"].filter(k => K[k]), duo: [["ix", "rot_us", "bar_us", "fac", "next"], ["mood", "rot_kr", "bar_kr", "stock", "ai", "bot"]].map(a => a.filter(k => K[k])) };
    out.c.hero = H; L(Object.keys(K)); for (const k in K) out.c[k] = done([K[k]])[0]; out.big = done(big(o, w));
    out.med = [84, 104, 126, 150].map(h => done(medium(o, 326, h))); out.sm = [80, 98, 118].map(h => done(small(o, 134, h))); return out;
  }
  const API = { PAL, all, big, page, medium, small, galaxy, span, rep }; if (typeof module !== "undefined" && module.exports) module.exports = API; root.BVIEW = API;
})(typeof globalThis !== "undefined" ? globalThis : this);

return [globalThis.BRIEF, globalThis.BVIEW]; })(undefined, {});
const BFILE = fm.joinPath(fm.documentsDirectory(), "jigeumini-brief.json"), WK = RAW + "backtest/weekly/";
/** 새 호가 나왔는지 작은 목록(1KB 안팎)만 먼저 보고, 나왔을 때만 본문을 받는다. 못 받으면 가지고 있던 호를 그대로 둔다 */
async function issue() {
  let x = {}; try { if (fm.fileExists(BFILE)) x = JSON.parse(fm.readString(BFILE)); } catch (e) {}
  const now = Date.now(), get = async u => { const r = new Request(u); r.timeoutInterval = 12; const s = await r.loadString(); if (r.response.statusCode !== 200) throw new Error("HTTP " + r.response.statusCode); return JSON.parse(s); }, part = u => get(u).catch(() => null);
  try {
    const ix = await get(WK + "index.json"), it = ix.issues.reduce((a, b) => b.id > a.id ? b : a), d = it.id.slice(3), sig = [it.id, it.sha, VERSION].join("|"); if (!/^wr-\d{4}-\d\d-\d\d$/.test(it.id)) throw new Error("주간 브리핑 번호가 다름");
    if (!x.o || x.sig !== sig || now - x.at > (x.whole ? 24 : 1) * HOUR) {
      const [wr, wx, wv, ra, cnn] = await Promise.all([get(WK + it.id + ".json"), get(WK + "wx-" + d + ".json"), get(WK + "wv-" + d + ".json"), part(WK + "ra-" + d + ".json"), part(RAW + "backtest/fear_greed.json")]), whole = !!(ra && cnn);
      if (whole || !x.o || x.sig !== sig) { x.o = BC.brief(wr, wx, wv, ra, cnn && cnn.cnn_days); x.sig = sig; x.whole = whole; } x.at = now;
    }
    x.next = Date.parse((ix.next || {}).at) || 0; x.ok = now; delete x.fail; delete x.why;
  } catch (e) { x.fail = now; x.why = String((e && e.message) || e); }
  fm.writeString(BFILE, JSON.stringify(x)); return x;
}
/** 지난 호를 보고 있는지: 다음 호가 나올 시각을 6시간 넘겼거나, 이틀 넘게 확인하지 못했을 때 */
const late = x => x.next > 0 && Date.now() > x.next + 6 * HOUR || Date.now() - (x.ok || 0) > 48 * HOUR;
const wake = x => { const n = Date.now(), t = x.next ? [12, 45, 120].map(m => x.next + m * 6e4).find(v => v > n + 3 * 6e4) : 0; return new Date(Math.min(n + (x.fail ? .5 : 6) * HOUR, t || Infinity)); };
/* 그림은 두 겹이다: 색이 있는 모양은 밝은 화면과 어두운 화면에서 모두 읽히는 중간 색으로 바탕에 깔고, 글자와 회색 선은 투명도만 그린 뒤 화면 모드에 맞는 색을 입힌다.
   그래서 아이폰의 라이트·다크가 바뀌어도 다시 받지 않고 바로 바뀐다 */
const MID = { up: ["#EB5A5C"], dn: ["#4A84F5"], flat: ["#8E9BAD"], pos: ["#2F9E6E"], cau: ["#DB6A48"], blue: ["#4B7FD0"], tile: ["#FFFFFF"], well: ["#8696AF", .13], track: ["#8696AF", .24], posbg: ["#2F9E6E", .15], caubg: ["#DB6A48", .15] };
const INK = { ink: 1, ink2: .84, sub: .66, sub2: .84, faint: .55, faint2: .34, line: .13 };
const BT = { base: { k: 1, w: 0 }, clear: { k: 1, w: 100, deep: 1, face: TYPE.clear.face }, big: { k: 1.1, w: 50 } }, BP = BV.PAL;
let F = BT.base, K = 1;   // F = 글씨 모양, K = 기종 폭에 맞춘 배율(시안의 폭 364 기준)
const bc = k => k === "h2" ? new Color("#E3EBF9") : k.startsWith("h_") ? C(k) : Color.dynamic(new Color(BP.light[k]), new Color(BP.dark[k]));
const isN = s => /^[+−▲▼-]?[\d.,]+%?$/.test(s), bz = (s, z, w) => z * (F.k > 1 ? (isN(s) || w >= 700 ? F.k : 1 + (F.k - 1) / 2) : 1), plain = s => String(s).replace(/\*\*/g, "");
function bf(z, w) { const n = Math.max(4, Math.min(7, Math.round((w + F.w) / 100 - .01))); if (F.face) try { return new Font(F.face + { 4: "Regular", 5: "Medium", 6: "SemiBold", 7: "Bold" }[n], z); } catch (e) {} return Font[FONT[n]](z); }
const bl = (s, z, w) => { let n = 0; for (const c of String(s)) n += /[\u1100-\u11ff\u3000-\u9fff\uac00-\ud7ff]/.test(c) ? .9 : /[A-Z%₩$+−&]/.test(c) ? .7 : /[0-9a-z–]/.test(c) ? .6 : .3; return n * bz(s, z, w || 500); };
/** 그림 목록(점·선·네모·글자) 한 겹. over = 글자와 회색 선 */
function paint(g, over) {
  const d = new DrawContext(), c0 = x => over ? new Color("#000000", INK[F.deep && x === "sub" ? "sub2" : x]) : new Color(...MID[x]); d.size = new Size(g.w * K, g.h * K); d.opaque = false; d.respectScreenScale = true; let n = 0;
  const holes = g.ops.filter(q => q[0] === "c" && q[1] === "tile"), P = (x, y) => new Point(x * K, y * K), mine = x => (x in INK) === over, dot = (c, x, y, r) => { d.setFillColor(c0(c)); d.fillEllipse(new Rect((x - r) * K, (y - r) * K, 2 * r * K, 2 * r * K)); };
  for (const q of g.ops) {
    const t = q[0], c = q[1];
    if (t === "c") { const [, , x, y, r, s, sw] = q; if (mine(c)) { dot(c, x, y, r); n++; } if (s && !over) { const m = s in MID ? s : "flat"; d.setStrokeColor(c0(m)); d.setLineWidth(sw * K); d.strokeEllipse(new Rect((x - r) * K, (y - r) * K, 2 * r * K, 2 * r * K)); n++; } continue; }
    if (!mine(c) || (t === "r" && c === "tile")) continue; n++;   // 카드와 같은 색 네모는 그리지 않아도 같다
    if (t === "r") { const w = Math.max(.1, q[4]) * K, h = Math.max(.1, q[5]) * K, r = Math.min((q[6] || 0) * K, w / 2, h / 2), p = new Path(); p.addRoundedRect(new Rect(q[2] * K, q[3] * K, w, h), r, r); d.addPath(p); d.setFillColor(c0(c)); d.fillPath(); }
    else if (t === "l") {   // 꺾이는 곳이 뾰족해지지 않게 마디마다 나눠 긋고 둥근 점을 얹는다. 회색 선은 빈 동그라미 안으로 들어가지 않게 줄인다
      const a = q[3].slice(), p = new Path(), m = a.length; if (over) for (const o of holes) for (const [i, j] of [[0, 2], [m - 2, m - 4]]) if (Math.hypot(a[i] - o[2], a[i + 1] - o[3]) < .6) { const v = Math.hypot(a[j] - a[i], a[j + 1] - a[i + 1]), u = Math.min(1, (o[4] + .8) / (v || 1)); a[i] += (a[j] - a[i]) * u; a[i + 1] += (a[j + 1] - a[i + 1]) * u; }
      for (let i = 0; i + 3 < m; i += 2) { p.move(P(a[i], a[i + 1])); p.addLine(P(a[i + 2], a[i + 3])); } d.addPath(p); d.setStrokeColor(c0(c)); d.setLineWidth(q[2] * K); d.strokePath();
      if (!over && q[2] >= 1.5) for (let i = 0; i < m; i += 2) dot(c, a[i], a[i + 1], q[2] / 2);
    } else if (t === "b") { const a = q[3], p = new Path(); p.move(P(a[0], a[1])); p.addCurve(P(a[6], a[7]), P(a[2], a[3]), P(a[4], a[5])); d.addPath(p); d.setStrokeColor(c0(c)); d.setLineWidth(q[2] * K); d.strokePath(); }
    else if (t === "p") { const a = q[3], p = new Path(); p.move(P(a[0], a[1])); for (let i = 2; i < a.length; i += 2) p.addLine(P(a[i], a[i + 1])); p.closeSubpath(); d.addPath(p); d.setFillColor(new Color(MID[c][0], q[2])); d.fillPath(); }
    else if (t === "t") { const z = bz(q[2], q[5], q[6]) * K, x = q[3] * K, W = 400, al = q[7] || 0, y = q[4] * K + z * .36 - z * (F.face ? .9 : .952); d.setFont(bf(z, q[6])); d.setTextColor(c0(c)); d[["setTextAlignedLeft", "setTextAlignedCenter", "setTextAlignedRight"][al]](); d.drawTextInRect(String(q[2]), new Rect(x - W * al / 2, y, W, z * 1.6)); }
  }
  return n ? d.getImage() : null;
}
function pic(box, g) {
  const s = box.addStack(), a = paint(g, false), b = paint(g, true); s.size = new Size(g.w * K, g.h * K); if (a) s.backgroundImage = a;
  if (b) { const i = s.addImage(b); i.imageSize = new Size(g.w * K, g.h * K); i.tintColor = bc("ink"); } else s.addSpacer();
}
/** 낱말 사이에서만 줄을 나눈다. 첫 줄은 이름표만큼 짧다 */
function cut(s, z, w, first, n) { const out = [""]; for (const x of plain(s).split(" ")) { const i = out.length - 1, t = out[i] ? out[i] + " " + x : x; if (out[i] && out.length < n && bl(t, z) > w - (i ? 0 : first)) out.push(x); else out[i] = t; } return out; }
const lab = b => b.l ? bl(b.l, 11.5, 600) + 6 : 0, LT = 13 * 1.42, two2 = (b, w) => (w - (b.q || 18)) / 2;
/** 칸 하나의 높이. 그림(g)은 늘고 줄 수 있어 따로 센다 */
function tallOf(b, w) { return b.k === "g" ? 0 : b.k === "t" ? 4 + LT * (b.one ? 1 : cut(b.s, 13, w, lab(b), 9).length) : b.k === "u" ? 2 + (b.z || 11.5) * 1.42 : b.k === "p" ? (b.z || 13) * 1.42 : b.k === "d" ? b.h || 21 : b.k === "v" ? b.h : Math.max(...[b.a, b.b].map(L => L.reduce((a, x) => a + tallOf(x, two2(b, w)), 0))); }
const flex = L => L.filter(Boolean).flatMap(b => b.k === "g" ? [b] : b.k === "w" ? [b.a.find(x => x.k === "g") || b.b.find(x => x.k === "g")].filter(Boolean) : []);
function word(r, s, z, k, w, min) { const t = r.addText(plain(s)); t.font = bf(bz(plain(s), z, w || 500) * K, w || 500); t.textColor = bc(F.deep && k === "sub" ? "sub2" : k); t.lineLimit = 1; t.minimumScaleFactor = min || .75; return t; }
const bar = (box, h) => { const r = box.addStack(); r.layoutHorizontally(); r.centerAlignContent(); r.size = new Size(0, h * K); return r; };
function block(box, b, w, high) {
  const sp = h => box.addSpacer(h * K);
  if (b.k === "g") return pic(box, b.f(high(b)));
  if (b.k === "v") return sp(b.h);
  if (b.k === "d") { sp((b.h || 21) / 2 - .5); const r = bar(box, 1); r.backgroundColor = bc("line"); r.addSpacer(); return sp((b.h || 21) / 2 - .5); }
  if (b.k === "t") { sp(4); (b.one ? [plain(b.s)] : cut(b.s, 13, w, lab(b), 9)).forEach((s, i) => { const r = bar(box, LT); if (!i && b.l) { const e = bar(r, LT); e.size = new Size(lab(b) * K, LT * K); word(e, b.l, 11.5, b.lc || "sub", 600, .9); e.addSpacer(); } word(r, s, 13, "ink", b.one && /^\*\*/.test(b.s) ? 700 : 500, b.one ? .7 : .8); r.addSpacer(); }); return; }
  if (b.k === "u") { sp(2); const r = bar(box, (b.z || 11.5) * 1.42); word(r, b.s, b.z || 11.5, b.c || "sub", 500, .7); return r.addSpacer(); }
  if (b.k === "p") { const r = bar(box, (b.z || 13) * 1.42); word(r, b.n, b.z || 13, b.nc || "ink", 700, .7); r.addSpacer(); if (b.v) word(r, b.v, b.vz || b.z || 13, b.c || "sub", b.vz ? 500 : 700, .9); return; }
  if (b.k === "w") { const r = box.addStack(), c = two2(b, w); r.layoutHorizontally(); [b.a, b.b].forEach((L, i) => { if (i) r.addSpacer(w * K - 2 * c * K); const o = r.addStack(); o.layoutVertically(); o.size = new Size(c * K, 0); L.forEach(x => block(o, x, c, high)); }); }
}
/** 머리 칸: 종합 위젯과 같은 칸에 작은 이름 한 줄과 제목 한 줄. 중형은 제목 한 줄만 */
function crown(w, st, V, f, W, l, r, h, old) {
  const right = (q, z) => { q.addSpacer(); text(q, old ? "이전 자료" : r, z, old ? "h_old" : "h_time", old ? 6 : 5, .9); }, k = f === "small" ? [14, 11, 20, 14.5] : f === "large" ? [16, 12, 24, 18.5] : [19, 13, 27, 20.5];
  T = TYPE[st.type] || TYPE.base;
  hero(w, st, { h: V.head, x: V.hx, W: W - 2 * V.hx, gap: f === "long" ? 3 : 1, rows: f === "medium" ? [[24, q => { text(q, h, 16, "h_ink", 7, .7); right(q, 11.5); }]] : [[k[0], q => { text(q, l, k[1], "h_time", 5); right(q, k[1]); }], [k[2], q => { text(q, h, k[3], "h_ink", 7, .7); q.addSpacer(); }]] });
  T = null;
}
/** 브리핑 위젯 하나. n = 세로로 긴 위젯의 장 번호(1·2·3) */
function weekly(st, x, f, n) {
  const w = new ListWidget(), o = x.o; w.url = link("weekly", o ? o.id : ""); w.refreshAfterDate = wake(x);
  if (/^accessory/.test(f || "")) {
    const t = (b, s, z, k) => { const e = b.addText(String(s)); e.font = Font[FONT[k]](z); e.lineLimit = 1; e.minimumScaleFactor = .7; };
    if (!o) t(w, "주간 브리핑 눌러서 받기", 12, 6); else if (f === "accessoryInline") t(w, "주간 " + o.title, 12, 6); else if (f === "accessoryCircular") { w.addAccessoryWidgetBackground = true; for (const [s, z] of [["주간", 13], ["브리핑", 10]]) { const r = row(w); r.addSpacer(); t(r, s, z, 7); r.addSpacer(); } }
    else { t(w, "주간 브리핑 " + BV.span(o), 12, 6); t(w, o.title, 13, 7); if (o.t.watch) t(w, o.t.watch.h, 12, 5); } return w;
  }
  const z = size(f, st), y = TYPE[st.type] || TYPE.base, W = z.w - 14; F = BT[st.type] || BT.base; f = f === "small" || f === "medium" ? f : z.tall || n > 1 ? "long" : "large";
  // 바깥 여백 · 머리 칸 · 카드 폭 · 모서리 · 카드 사이는 종합 위젯과 같은 값(frame). K는 카드 안의 글과 그림에만 쓴다
  const V = frame(f, f === "long", y, z.h - 14), py = f === "long" ? 10 : f === "large" ? 9 : 8; K = Math.max(.88, Math.min(1, z.w / (f === "small" ? 170 : 364))); const iw = (W - 2 * V.tx) / K, H = (z.h - 14 - V.head) / K, gap = V.gap / K, pad = 2 * py / K;
  w.backgroundColor = bc("box"); w.setPadding(V.P, V.P, V.P, V.P);
  const sheet = h => { w.addSpacer(V.gap); const t = w.addStack(); t.layoutVertically(); t.size = new Size(0, h); t.backgroundColor = bc("tile"); t.cornerRadius = 19; t.setPadding(0, V.tx - 10, 0, V.tx - 10); t.addSpacer(); return t; };
  /** 폭이 정해진 글·그림을 카드 가운데에 놓고, 카드는 위젯 폭만큼 늘인다. 양쪽의 늘어나는 여백(8포인트부터)과 카드 안여백을 더해 V.tx가 된다 */
  const line = (t, fn) => { const r = t.addStack(); r.layoutHorizontally(); r.addSpacer(); const e = r.addStack(); e.layoutVertically(); e.size = new Size(iw * K, 0); fn(e); r.addSpacer(); };
  if (!o) { crown(w, st, V, f, W, "지금이니?", "", "주간 브리핑"); const t = sheet(0); line(t, e => { const m = e.addText("자료를 받지 못했어요. 눌러서 이번 주 브리핑 열기"); m.font = bf(12.5, 500); m.textColor = bc("sub"); m.lineLimit = 3; }); t.addSpacer(); return w; }
  const A = f === "long" ? BV.page(o, n, iw) : f === "large" ? BV.big(o, iw) : f === "medium" ? BV.medium(o, iw, 84) : BV.small(o, iw, 80), top = A[0], more1 = (s, c) => s ? [{ k: "t", s, one: c }] : [];
  let L = A.slice(1).map(c => Object.assign({}, c, { b: c.b.filter(Boolean) })).filter(c => c.b.length);
  // 머리 칸에 있던 해설은 바로 아래 카드로: 긴 위젯은 해설 카드 한 장, 대형·중형은 첫 카드의 첫 줄
  if (f === "long" && top.p) L.unshift({ b: more1(top.p) }); else if (f === "large") L[0].b = more1(top.p, 1).concat(L[0].b); else if (f === "medium") L[0].b = [{ k: "u", s: top.p, z: 12.5, c: "ink2" }].concat(L[0].b);
  crown(w, st, V, f, W, f === "small" ? "주간 브리핑" : "지금이니? 주간 브리핑", top.r, top.h || (n === 2 ? "테마와 종목" : "긍정 · 주의와 다음 주"), late(x));
  const fixed = c => pad + c.b.reduce((a, b) => a + tallOf(b, iw), 0), sum = () => L.reduce((a, c) => a + gap + fixed(c) + flex(c.b).reduce((p, b) => p + b.lo, 0), 0);
  while (sum() > H && L.some(c => c.drop)) { const m = Math.max(...L.map(c => c.drop || 0)); L.splice(L.findIndex(c => c.drop === m), 1); }   // 자리가 모자라면 뒤쪽 카드부터 뺀다
  const G0 = L.flatMap(c => flex(c.b)), size0 = new Map(G0.map(b => [b, b.lo])); let left = H - sum();
  if (left < 0 && G0.length) { const all = G0.reduce((a, b) => a + b.lo, 0); G0.forEach(b => size0.set(b, b.lo * Math.max(.7, 1 + left / all))); left = 0; }
  for (let r = 0; r < 6 && left > .5; r++) { const open = G0.filter(b => size0.get(b) < b.hi - .1); if (!open.length) break; const e = left, all = open.reduce((p, b) => p + b.hi - b.lo, 0); for (const b of open) { const v = Math.min(e * (b.hi - b.lo) / all, b.hi - size0.get(b)); size0.set(b, size0.get(b) + v); left -= v; } }
  const near = b => size0.has(b) ? size0.get(b) : null, more = Math.max(0, left) / (L.length || 1);
  L.forEach((c, i) => {   // 마지막 카드는 높이를 정하지 않아 위젯 바닥까지 늘어난다 → 아래 여백도 종합과 같다
    const t = sheet(i === L.length - 1 ? 0 : (fixed(c) + flex(c.b).reduce((a, b) => a + near(b), 0) + more) * K);
    c.b.forEach(b => { const v = flex([b])[0]; line(t, e => block(e, b, iw, g => near(g) || near(v))); }); t.addSpacer();
  });
  return w;
}

// ── 앱에서 열었을 때
async function site(go, tk) { const wv = new WebView(); await wv.loadURL(SITE); await wv.evaluateJavaScript(GO.replace("(GO, TK)", () => "(" + JSON.stringify(go) + "," + JSON.stringify(tk || "") + ")") + ";0"); await wv.present(true); }
async function say(title, msg, buttons) { const a = new Alert(); a.title = title; if (msg) a.message = msg; buttons.forEach(b => a.addAction(b)); a.addCancelAction("닫기"); return a.present(); }
async function get(force) { const st = await refresh(force), bad = !!st.fail; await say(bad ? "받지 못했어요" : "받았어요", bad ? st.why : "자료 기준 " + st.snap.gen + "\n홈 화면 위젯은 아이폰이 정한 때에 바뀌어요(보통 몇 분~몇십 분).", []); return st; }
/** 새 버전: 저장소의 이 파일을 내려받아 자기 자신을 바꾼다. 누를 때만 한다 */
async function update() {
  const r = new Request(UPDATE), s = await r.loadString(), v = (/const VERSION = "([\d.]+)"/.exec(s) || [])[1];
  if (r.response.statusCode !== 200 || !v || !s.startsWith("// Variables used by Scriptable.")) return say("새 버전을 확인하지 못했어요", "", []);
  if (v === VERSION) return say("지금이 최신이에요", "버전 " + VERSION, []);
  const f = /Mobile Documents/.test(module.filename) ? FileManager.iCloud() : fm; f.writeString(module.filename, s); return say("새 버전 " + v + "으로 바꿨어요", "Scriptable을 닫았다 열면 적용돼요.", []);
}
const BIG = ["자동", "일반 대형(정사각형)", "세로로 긴 특대형"];
/** 세로로 긴 위젯을 아이폰이 그냥 '대형'이라고 알려 줄 때만 쓴다. 위젯을 다시 붙이지 않고 모양만 바꾼다 */
async function fit(st) {
  const e = st.seen, c = st.long == null ? 0 : st.long ? 2 : 1, i = await say("큰 위젯 크기 고르기", "지금: " + BIG[c] + (e ? "\n아이폰이 알려 준 크기: " + e : ""), BIG);
  if (i < 0) return; const s = load(); if (i) s.long = i === 2; else delete s.long; save(s); await say("저장했어요", "위젯은 아이폰이 정한 때에 바뀌어요(보통 몇 분).", []);
}
/** 종합 · 주간 브리핑 위젯의 글씨를 고른다. 위젯을 다시 붙이지 않고 글씨만 바뀐다 */
async function letters(st) {
  const k = Object.keys(TYPE), c = TYPE[st.type] ? st.type : "base", i = await say("종합 · 브리핑 글씨 고르기", "지금: " + TYPE[c].n + "\n종합 위젯과 주간 브리핑 위젯에 적용돼요.", k.map(x => TYPE[x].n + " · " + TYPE[x].s));
  if (i < 0) return; const s = load(); if (i) s.type = k[i]; else delete s.type; save(s);
  if (await say("저장했어요", "홈 화면 위젯은 아이폰이 정한 때에 바뀌어요(보통 몇 분).", ["미리 보기"]) === 0) await show(s, "종합");
}
/** 앱 안의 미리보기는 늘 정사각형이라 모양도 일반 대형으로 맞춘다 */
const show = async (st, k) => (k === "브리핑" ? weekly(Object.assign({}, st, { long: false }), await issue(), "large", 1) : widget(Object.assign({}, st, { long: false }), k, "large")).presentLarge();
async function shape(st) {
  if (st.long != null || st.sized || !/^large/.test(st.seen || "")) return;
  const i = await say("큰 위젯 크기를 골라 주세요", "아이폰이 정확한 크기를 알려 주지 않아요. 한 번만 물어봐요.", BIG.slice(1));
  if (i < 0) return; const s = load(); s.long = i === 1; save(s);
}
async function app() {
  const q = args.queryParameters || {}; if (!q.go || q.go === "get") await shape(load()); const st = load();
  if (q.go === "get" || (!q.go && !st.snap)) { if (!st.snap && !q.go && await say("지금이니? 위젯", "처음 한 번 자료를 받아요. 10초쯤 걸려요.", ["자료 받기"]) < 0) return; return void await get(true); }
  if (q.go) { await Promise.all([site(q.go, q.tk), q.go === "weekly" ? issue() : refresh(false)]); return; }
  const k = Object.keys(KINDS), i = await say("지금이니? 위젯 " + VERSION, "홈 화면에 붙인 뒤 Parameter 칸에 신호 · 경제 · 실적 · 종합 · 브리핑 가운데 하나를 적으세요.\n세로로 긴 위젯은 브리핑 2 · 브리핑 3도 있어요.", k.map(x => KINDS[x][1] + " 미리보기").concat(["자료 새로 받기", "사이트 열기", "새 버전 확인", "큰 위젯 크기 고르기", "종합 · 브리핑 글씨 고르기"]));
  if (i >= 0 && i < k.length) await show(k[i] === "브리핑" ? st : await refresh(false), k[i]); else if (i === k.length) await get(true); else if (i === k.length + 1) await site("home"); else if (i === k.length + 2) await update(); else if (i === k.length + 3) await fit(st); else if (i === k.length + 4) await letters(st);
}
if (config.runsInWidget) {
  const p = args.widgetParameter, wk = kind(p) === "브리핑", x = wk && await issue(), st = wk ? load() : await refresh(false), f = config.widgetFamily || "long", z = Device.screenSize(), seen = (config.widgetFamily || "이름 없음") + " · " + Math.round(z.width) + "×" + Math.round(z.height);
  if (!/^(small|medium|accessory)/.test(f) && st.seen !== seen) { st.seen = seen; save(st); }
  Script.setWidget(wk ? weekly(st, x, f, leaf(p)) : widget(st, kind(p), f));
} else await app();
Script.complete();
