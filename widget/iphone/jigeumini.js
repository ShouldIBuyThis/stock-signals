// Variables used by Scriptable.
// These must be at the very top of the file. Do not edit.
// icon-color: blue; icon-glyph: chart-line;
/* 지금이니? 아이폰 위젯 1.3.1 — 무료 앱 Scriptable에서 돌아간다.
   사이트를 읽기만 한다. 신호를 여기서 다시 계산하지 않고, 사이트 코드가 계산한 값을 그대로 옮긴다. 보내는 것은 없다.
   위젯의 Parameter 칸: 신호 / 경제 / 실적 / 종합(비워 두면 종합) */
const VERSION = "1.3.1", HOUR = 36e5;
const SITE = "https://shouldibuythis.github.io/stock-signals/", RAW = "https://raw.githubusercontent.com/ShouldIBuyThis/stock-signals/main/";
const SMALL = RAW + "backtest/widget.json";   // 이 작은 파일이 있으면 이것만 받는다. 없으면 사이트를 숨은 창에서 연다
const UPDATE = "https://raw.githubusercontent.com/ShouldIBuyThis/stock-signals/claude/bear-market-winrate-analysis-2ysjph/widget/iphone/jigeumini.js";
const HEAD = "/* 보이지 않는 창을 위한 준비 — 사이트 코드보다 먼저 한 번 실행된다. 사이트 값은 건드리지 않는다.\n   1) 저장 공간을 이 창에서만 쓰는 빈 공간으로 바꾼다. 앱에서 사이트를 보며 고른 설정(미장만 보기 등)이 위젯 숫자를 바꾸지 않고, 위젯도 그 설정을 바꾸지 않는다.\n   2) 화면에 보일 때만 받는 자료(마켓 브리핑)를 바로 받게 한다. 사이트 코드에 이미 있는 예비 경로를 쓴다. */\n(function () {\n  function box() { var m = {}; return { getItem: function (k) { return Object.prototype.hasOwnProperty.call(m, k) ? m[k] : null; }, setItem: function (k, v) { m[k] = String(v); }, removeItem: function (k) { delete m[k]; }, clear: function () { m = {}; }, key: function (i) { return Object.keys(m)[i] || null; }, get length() { return Object.keys(m).length; } }; }\n  [\"localStorage\", \"sessionStorage\"].forEach(function (n) { try { var b = box(); Object.defineProperty(window, n, { configurable: true, get: function () { return b; } }); } catch (e) {} });\n  try { delete window.IntersectionObserver; } catch (e) {}\n  window.requestAnimationFrame = function (f) { return setTimeout(function () { f(performance.now()); }, 16); };\n})();\n";
const READ = "/* 지금이니 위젯 — 값 읽기 (읽기 전용)\n   보이지 않는 창에서 사이트를 그대로 연 뒤, 사이트가 스스로 계산해 화면에 그린 값만 옮겨 적는다.\n   신호·개수·순위·국면·수익률을 여기서 계산하거나 바꾸지 않는다. 확인하지 못한 값은 비워 둔다(null). */\n(function () {\n  if (window.__jg !== undefined) return;\n  window.__jg = null;\n  var RAW = \"https://raw.githubusercontent.com/ShouldIBuyThis/stock-signals/main/\", t0 = Date.now(), done = false;\n  var q = function (s, r) { return (r || document).querySelector(s); }, qa = function (s, r) { return [].slice.call((r || document).querySelectorAll(s)); };\n  var tx = function (e) { return e ? e.textContent.replace(/[\\s\\u200B]+/g, \" \").trim() : \"\"; }, num = function (v) { return typeof v === \"number\" && isFinite(v) ? v : null; };\n  var KO = [\"gold\", \"strict\", \"multi\", \"strong\"];   /* 사이트의 네 신호. 새 신호가 정식 승인되면 이 줄과 앱의 Grade 표에 한 칸만 더한다 */\n  function end(o) { if (!done) { done = true; window.__jg = JSON.stringify(o); } }\n  function json(p, local) {\n    var get = function (u) { return fetch(u, { cache: \"no-cache\" }).then(function (r) { if (!r.ok) throw new Error(\"HTTP \" + r.status); return r.json(); }); };\n    return get(RAW + p).catch(function (e) { if (local) return get(p); throw e; });\n  }\n  function soft(f) { try { return f(); } catch (e) { return null; } }\n\n  /* 원화 — 사이트가 가격 옆에 그리는 것과 같은 함수의 결과에서 괄호만 뗀다. 여기서 환율을 곱하지 않는다. 한국 종목·환율 미확인이면 비워 둔다 */\n  function won(s) { return soft(function () { var m = typeof wonS === \"function\" && /\\(([\\d,]+원)\\)/.exec(wonS(s, s.price)); return m ? m[1] : null; }); }\n  function rate(A) { return soft(function () { if (typeof fxAt !== \"function\") return null; var s = A.filter(isUsd)[0], o = s && fxAt(s.last_date); return o ? { d: o.d, r: o.r } : { d: null, r: null }; }); }\n\n  function signals(M, A) {\n    var all = q(\"[data-mu-all]\"); if (all && !M.MU.all) all.click();   /* '더 보기' — 사이트의 목록 순서를 끝까지 읽으려고 */\n    var kind = {}, n = { gold: 0, strict: 0, multi: 0, strong: 0 };\n    qa(\".mu-c3 .c3\").forEach(function (e) {\n      var k = e.dataset.k; if (KO.indexOf(k) < 0) return;\n      n[k] = parseInt(tx(q(\".ct b\", e)), 10) || 0;\n      qa(\".nms [data-rankgoto]\", e).forEach(function (b) { kind[b.dataset.rankgoto] = k; });\n    });\n    var order = qa(\".mu-c3 .k-gold .nms [data-rankgoto]\").map(function (b) { return b.dataset.rankgoto; });\n    qa(\".mu-list .mu-stk\").forEach(function (e) { var b = q(\"[data-rankgoto]\", e); if (b) order.push(b.dataset.rankgoto); });\n    Object.keys(kind).forEach(function (t) { order.push(t); });\n    order = order.filter(function (t, i) { return kind[t] && order.indexOf(t) === i; });\n    var sum = KO.reduce(function (a, k) { return a + n[k]; }, 0), big = /(\\d+)종목/.exec(tx(q(\".mu-big\"))), shown = big ? +big[1] : 0;\n    if (sum !== shown || order.length !== sum) throw new Error(\"신호 개수 불일치 \" + [sum, shown, order.length].join(\"/\"));   /* 화면의 합계와 다르면 저장하지 않는다 */\n    var by = {}; A.forEach(function (s) { by[s.ticker] = s; });\n    return { n: Object.assign({ all: sum }, n), st: order.map(function (t) { var s = by[t]; return { t: t, n: s.name || t, k: kind[t], p: fmtPrice(s), w: won(s), c: num(s.change_1d) }; }) };\n  }\n  function themes() {\n    var o = {};\n    qa(\".tfx-p\").forEach(function (p) {\n      var h = tx(q(\"h3\", p)), k = /미국/.test(h) ? \"us\" : /한국/.test(h) ? \"kr\" : null, dd = q(\".tfx-hc dd\", p); if (!k || !dd) return;\n      o[k] = qa(\".num\", dd).map(function (e) { var a = e.previousSibling; return [String(a ? a.textContent : \"\").replace(/^[\\s·]+|\\s+$/g, \"\"), e.textContent.trim().replace(\"-\", \"−\")]; });\n    });\n    return o;\n  }\n  function ai(M) {\n    var c = ((M.MU.eco && M.MU.eco.core) || []).filter(function (x) { return /^AI 종합/.test(x.title || \"\"); })[0]; if (!c) return null;\n    var R = c.rows || [], L = c.live || null, l = L && L.last, nm = function (r) { return r.name; };\n    return { asof: c.asof || null, rest: !!c.abstain, picks: c.abstain ? [] : R.filter(function (r) { return r.pick; }).map(nm), top: R.slice(0, 3).map(nm),\n      live: L ? { from: L.from, weeks: L.weeks, rest: L.rest } : null,\n      last: l ? { signal: l.signal, picks: (l.picks || []).map(nm), n: num(l.n), h: num(l.h), done: !!l.done, ret: num(l.ret) } : null };\n  }\n  function robots(L, F) {\n    if (!L || !L.bots || !F || !F.names || !F.acc || !(F.days || []).length) return null;   /* 한쪽이라도 못 받았으면 통째로 비운다 → 앱이 이전 값을 그대로 두고 '이전 자료'로 표시 */\n    var back = {}; ((L && L.bots) || []).forEach(function (b) { back[b.id] = b; });\n    var day = F && F.days && F.days.filter(function (d) { return d.eq; }).slice(-1)[0], pc = function (v) { return num(v) == null || !F.seed ? null : (v / F.seed - 1) * 100; };\n    /* 화면 순서는 사이트 로봇 목록 그대로(robot-log.json) · 운영 = 전진 기록 원본의 마지막 종가, 백테스트 = 로봇 화면의 누적 수익률 */\n    var ids = Object.keys((F && F.names) || {}), ord = ((L && L.bots) || []).map(function (b) { return b.id.replace(/^r/, \"\"); });\n    ids.sort(function (a, b) { return ord.indexOf(a) - ord.indexOf(b); });\n    var b0 = back[\"r\" + ids[0]] || {};\n    return { from: F ? F.start : null, asof: day ? day.d : null, days: F && F.days ? F.days.filter(function (d) { return d.eq; }).length : 0, qlive: day ? pc(day.eq.QQQ) : null, qback: num(b0.ixret) == null ? null : b0.ixret * 100, year: b0.frm || null, basof: L ? L.asof : null,\n      list: ids.map(function (i) { var b = back[\"r\" + i] || {}, a = (F.acc && F.acc[i]) || {}; return { i: i, n: F.names[i], live: day ? pc(day.eq[i]) : null, back: num(b.ret) == null ? null : b.ret * 100, held: (a.held || []).map(function (h) { return h.k; }) }; }) };\n  }\n  /* 옵션·경제 초보자 화면 — '종합 전체'나 '옵션·경제' 위젯을 붙였을 때만(window.__jgEco) 그 탭을 한 번 열고, 사이트가 그린 문장과 값을 그대로 옮긴다 */\n  function eco() {\n    var h = qa(\"#ecTab .oe-hl span\").map(tx).filter(Boolean); if (!h.length) return null;\n    var rg = q(\"#ecTab .oe-brief .oe-rg\"), day = /(\\d+)\\/(\\d+)/.exec(tx(q(\"#ecTab .oe-hd .oe-d\"))), ko = function (s) { return (/\\(([^)]+)\\)/.exec(s) || [])[1] || s; };\n    var tone = function (e) { return !e ? null : e.classList.contains(\"p\") ? \"p\" : e.classList.contains(\"c\") ? \"c\" : null; };\n    var ob = function (k) { var e = q(\"#ecTab .oe-obs .oe-ob.\" + k); return e ? { n: qa(\"b\", e).filter(function (b) { return !b.classList.contains(\"none\"); }).map(tx), w: tx(q(\"small\", e)) || null } : null; };\n    var st = qa(\"#ecTab .g4-st.g4-g > span\").map(tx), src = qa(\"#ecTab .g4-st.g4-src > span\").map(tx), NM = { btc: \"비트코인\", cnn: \"CNN\", ndx: \"나스닥\", gpr: \"긴장도\" };\n    var g = qa(\"#ecTab .g4-tabs button[data-g4k]\").map(function (b, i) {\n      var v = tx(q(\"b\", b)), d = /(\\d+)\\/(\\d+)\\s*$/.exec(src[i] || \"\");\n      return { k: b.dataset.g4k, n: NM[b.dataset.g4k] || tx(b).replace(v, \"\").trim(), v: /^\\d+$/.test(v) ? +v : null, s: ko(st[i] || \"\") || null, c: (/g4-([fgl]\\d?)/.exec((q(\"b\", b) || {}).className) || [])[1] || null, d: d ? d[1] + \".\" + d[2] : null };\n    });\n    var f = qa(\"#ecTab .oe-g .oe-c\").map(function (c) { var n = tx(q(\".k\", c)).replace(/[ⓘ?]/g, \"\").trim(), v = tx(q(\".v\", c)), b = q(\".s b\", c); return { n: n, v: v, s: ko(tx(b) || tx(q(\".s\", c))) || null }; }).filter(function (x) { return x.n; });\n    return { d: day ? day[1] + \".\" + day[2] : null, rg: tx(rg) || null, rt: tone(rg), h: h, p: tx(q(\"#ecTab .oe-brief .oe-p\")) || null, up: ob(\"p\"), dn: ob(\"c\"), g: g, f: f, nw: null };\n  }\n  function econ() {\n    if (!window.__jgEco) return Promise.resolve(null);\n    var b = q('#tabs [data-tab=\"econ\"]'); if (!b) return Promise.resolve(null); b.click();\n    var t = Date.now(), old = \"\", n = 0;\n    var page = new Promise(function (ok) {\n      (function f() {\n        var on = q(\"#ecTab .oe-hl\") && qa(\"#ecTab .g4-tabs button[data-g4k] b\").length > 0, now = on ? tx(q(\"#ecTab .oe-brief\")) + tx(q(\"#ecTab .g4-tabs\")) + tx(q(\"#ecTab .oe-g\")) : \"\";\n        n = now && now === old ? n + 1 : 0; old = now;\n        if (n >= 4) return ok(soft(eco)); if (Date.now() - t > 15000) return ok(on ? soft(eco) : null); setTimeout(f, 250);\n      })();\n    });\n    return Promise.all([page, json(\"backtest/market_banner.json\").catch(function () { return null; })]).then(function (r) {\n      var e = r[0], w = r[1] && r[1].news; if (!e || !w) return e;\n      var top = function (a) { return (a || []).slice(0, 3).map(function (x) { return [x.name, num(x.x)]; }).filter(function (x) { return x[0] && x[1] != null; }); };\n      e.nw = { d: w.date || null, g: top(w.g), m: top(w.m) }; return e;\n    });\n  }\n  /* 실적 캘린더 — 사이트 실적 탭과 같은 자료(종목마다 붙은 발표 날짜). 어제(미국 날짜)부터 뒤로만 옮긴다 */\n  function cal(A) {\n    var cs = state.data.calendar_status; if (!cs) return null;\n    var lo = new Date(Date.now() - 864e5).toLocaleDateString(\"en-CA\", { timeZone: \"America/New_York\" });\n    return { ok: !!cs.ok, l: A.filter(function (s) { return s.earnings && /^\\d{4}-\\d\\d-\\d\\d$/.test(s.earnings.date || \"\") && s.earnings.date >= lo; }).map(function (s) {\n      var e = s.earnings, kr = e.market === \"KR\"; return { t: s.ticker, n: s.name || s.ticker, d: e.date, w: kr ? \"\" : e.timing === \"BMO\" || e.timing === \"AMC\" ? e.timing : \"\", kr: kr, s: kr && e.estimated === false, h: !!s.earnings_hold };\n    }).sort(function (a, b) { return a.d < b.d ? -1 : a.d > b.d ? 1 : a.kr - b.kr || (a.t < b.t ? -1 : 1); }) };\n  }\n  function read() {\n    var M = window.__muKit, A = allStocks(), LV = { strong: \"강세\", neutral: \"중립\", caution: \"주의\", weak: \"약세\" };\n    var S = signals(M, A), bs = tx(q(\".mu-bs\")), kr = A.filter(function (s) { return /\\.K[SQ]$/.test(s.ticker) && s.market_level; })[0];\n    var o = { ok: 1, v: 1, gen: state.data.generated_at || null, n: S.n, st: S.st, fx: rate(A),\n      base: { us: (/미장 ([\\d.]+)/.exec(bs) || [])[1] || null, kr: (/국장 ([\\d.]+)/.exec(bs) || [])[1] || null },\n      rg: { us: LV[(state.data.market || {}).level] || null, kr: LV[kr && kr.market_level] || null },\n      say: M.MU.eco ? tx(q(\".mu-mk .mu-mid\")) || null : null, th: soft(themes) || {}, cal: soft(function () { return cal(A); }), ai: soft(function () { return ai(M); }), rb: null };\n    return Promise.all([json(\"backtest/robot-log.json\", true).catch(function () { return null; }), json(\"backtest/robot-forward.json\").catch(function () { return null; }), econ().catch(function () { return null; })])\n      .then(function (r) { o.rb = soft(function () { return robots(r[0], r[1]); }); if (window.__jgEco) o.eco = r[2]; o.ms = Date.now() - t0; end(o); });\n  }\n  /* 늦게 온 자료로 화면이 다시 그려지는 동안에는 읽지 않는다 — 같은 화면이 이어질 때(약 1.5초)만 값을 옮긴다 */\n  var sig = \"\", same = 0;\n  (function wait() {\n    if (done) return;\n    var on = false, late = Date.now() - t0;\n    try { on = typeof state !== \"undefined\" && state.data && allStocks().length > 0 && window.__muKit && !!q(\".mu-big\"); } catch (e) {}\n    if (on) {\n      var full = false; try { full = !!(window.__muKit.MU.eco && q(\".mu-mk .mu-mid\") && q(\".tfx-hc\") && TICKER_BT && SIGNAL_BT && !(typeof FX_ST === \"string\" && FX_ST === \"wait\")); } catch (e) {}\n      var now = qa(\".mu-c3,.mu-list,.mu-big,.mu-mk .mu-mid,.tfx-hc\").map(tx).join(\"|\"); same = now === sig ? same + 1 : 0; sig = now;\n      if (same >= 6 && (full || late > 20000)) {   /* 신호는 반드시, 나머지 자료는 20초까지 기다린다 */\n        try { read().catch(function (e) { end({ ok: 0, e: String(e && e.message || e) }); }); } catch (e) { end({ ok: 0, e: String(e && e.message || e) }); }\n        return;\n      }\n    }\n    if (late > 55000) return end({ ok: 0, e: \"사이트 화면이 열리지 않음\" });\n    setTimeout(wait, 250);\n  })();\n})();\n";
const GO = "/* 위젯에서 누른 곳으로 이동 — 사이트에 원래 있는 버튼과 함수를 그대로 부른다. GO와 TK는 앱이 앞에 붙인다. */\n(function (go, tk) {\n  var n = 0, $ = function (s) { return document.querySelector(s); }, id = (window.__jgGo = (window.__jgGo || 0) + 1);\n  function ready() { try { return typeof state !== \"undefined\" && state.data && allStocks().length > 0 && !!window.__muKit; } catch (e) { return false; } }\n  function tab(k) { var b = $('#tabs [data-tab=\"' + k + '\"]'); if (b && !b.classList.contains(\"on\")) b.click(); }\n  /* 늦게 채워지는 영역 때문에 자리가 밀리므로 약 10초 동안 맞춰 준다. 사용자가 화면을 만지면 바로 그만둔다 */\n  function to(list, open, card) {\n    var k = 0, off = false, stop = function () { off = true; }, ev = [\"touchstart\", \"wheel\", \"keydown\", \"mousedown\"];\n    ev.forEach(function (x) { addEventListener(x, stop, { passive: true, capture: true, once: true }); });\n    setTimeout(function f() {\n      if (off || id !== window.__jgGo) return;\n      var e = null; for (var i = 0; i < list.length && !e; i++) e = $(list[i]);\n      if (e && e.matches(\".tfx\")) e = e.closest(\".section\") || e;   /* 제목 줄부터 보이게 */\n      if (e) {\n        if (open && e.tagName === \"DETAILS\" && !e.open) { open = false; var s = e.querySelector(\"summary\"); if (s) s.click(); else e.open = true; }\n        var bar = $(\"header\"), top = bar && /sticky|fixed/.test(getComputedStyle(bar).position) ? bar.getBoundingClientRect().height : 0, d = e.getBoundingClientRect().top - top - 10;\n        if (card ? d < 0 || d > innerHeight * .7 : Math.abs(d) > 3) scrollTo(0, Math.max(0, scrollY + d));\n      }\n      if (++k < 32) setTimeout(f, 320); else ev.forEach(function (x) { removeEventListener(x, stop, true); });\n    }, card ? 1500 : 0);   /* 종목 카드는 사이트가 먼저 부드럽게 옮긴다 — 그래도 화면 밖일 때만 맞춘다 */\n  }\n  (function w() {\n    if (id !== window.__jgGo) return;\n    if (!ready()) { if (n++ < 200) setTimeout(w, 200); return; }\n    if (go === \"stock\") { gotoStock(tk, \"overall\"); return to(['.stock[data-tk=\"' + CSS.escape(tk) + '\"]'], false, true); }\n    if (go === \"robot\") { tab(\"help\"); return to(['details[data-hx=\"robot\"]'], true); }\n    if (go === \"econ\") { tab(\"econ\"); return to([\".oe-brief\", \"#ecTab\"]); }\n    if (go === \"cal\") {   /* 전체순위 → '실적' 정렬 = 실적 캘린더 */\n      tab(\"all\"); var m = 0;\n      (function f() { var b = $('.cx-sorts [data-sort=\"hold\"]'); if (b) { if (!b.classList.contains(\"on\")) b.click(); } else if (m++ < 25) setTimeout(f, 200); })();\n      return to([\".cx-cal\"]);\n    }\n    tab(\"theme\");\n    if (go === \"signals\") to([\".mu-sig\"]); else if (go === \"brief\") to([\".mu-mkt\"]); else if (go === \"ai\") to([\".mu-ai\", \".mu-mkt\"]); else if (go === \"theme\") to([\".tfx\"]); else scrollTo(0, 0);\n  })();\n})(GO, TK);\n";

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
function meter(box, w, h, share, k) { const b = box.addStack(); b.layoutHorizontally(); b.size = new Size(w, h); b.cornerRadius = h / 2; b.backgroundColor = C("track"); const n = Math.round(w * Math.max(0, Math.min(1, share))); if (n > 0) chip(b, Math.max(n, h), h, k); b.addSpacer(); }
/** 둥근 카드 하나 */
function tile(box, h, go, x = T ? T.px : 13, y = 0, k = "tile") { const c = col(box, 0, h, go); c.backgroundColor = C(k); c.cornerRadius = k === "tile" ? (T ? 19 : 16) : T ? 14 : 11; c.setPadding(y, x, y, x); return c; }
/** 오른쪽 끝에 맞춘 글자 칸 */
function end(box, h, w, s, z, k, b) { const c = row(box, h, w); c.addSpacer(); text(c, s, z, k, b); return c; }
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
function gauges(box, E, W, h, n, big = 16) {
  const L = E.g.slice(0, 4), sp = n > 2 ? 9 : 12, cw = (W - sp * (n - 1)) / n;
  const days = L.filter(g => g.d && g.d !== E.d), up = days.every(g => len(g.n, 10.5) + len(g.d, 9.5) + 4 <= cw);
  for (let k = 0; k < L.length; k += n) {
    if (k) box.addSpacer(5); const r = row(box, h, 0, "econ");
    L.slice(k, k + n).forEach((g, i) => { if (i) r.addSpacer(sp); const t = tone(g), old = g.c === "l", c = col(r, 0, h); c.addSpacer();
      const late = g.d && g.d !== E.d ? g.d : "", fits = late && up;
      const a = row(c, hi(10.5)); text(a, g.n, 10.5, "sub", 5); a.addSpacer(); if (fits) text(a, late, 9.5, "faint", 5);
      const b = row(c, hi(big) - 1), m = cw - len(val(g), big) * 1.12 - 9; text(b, val(g), big, old ? "sub" : "ink", 7, .9); b.addSpacer(5); if (m > 8) meter(b, m, 5, (g.v || 0) / 100, t[1]); b.addSpacer();
      const s = row(c, hi(10.5)); text(s, (g.s || "확인 필요") + (late && !fits ? " " + late : ""), 10.5, t[0], 6, .7); s.addSpacer(); c.addSpacer(); });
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
    else if (lines > 1) a.slice(0, 2).forEach(s => { const y = row(c, hi(12.5)); text(y, s, 12.5, "ink", 6); y.addSpacer(); });
    else { const y = row(c, hi(12.5)); text(y, firstOf(o[1]), 12.5, "ink", 6); y.addSpacer(); }
    if (why && o[1] && o[1].w) { c.addSpacer(1); wrap(o[1].w, 10.5, w, why).forEach(t => { const y = row(c, 13); text(y, t, 10.5, "faint", 4); y.addSpacer(); }); }
    c.addSpacer(); });
}
function news(E, n) { const N = E && E.nw; if (!N) return null; const g = N.g || [], m = (N.m || []).filter(x => !g.some(y => y[0] === x[0])); let a = 0, b = 0; while (a + b < n && (a < g.length || b < m.length)) if (a < g.length && (a <= b || b >= m.length)) a++; else b++; return g.slice(0, a).map((x, i) => [i ? "" : "세계", x]).concat(m.slice(0, b).map((x, i) => [i ? "" : "미국 증시", x])); }
/** 한 줄에 들어가는 만큼: '이란 전쟁 1.8배 · 관세 1.5배' */
function many(x, w, z) { const a = x.map(y => y[0] + " " + y[1].toFixed(1) + "배"); while (a.length > 1 && len(a.join(" · "), z) > w) a.pop(); return a.join(" · "); }

// ── 신호 집중
function signals(w, st, B) {
  const S = st.snap, { W, H, f, R } = B, n = S.n;
  if (f === "small") { smallHero(w, st, B); w.addSpacer(5); const t = tile(w, 0, null, 10), h = H - 61; t.addSpacer(); if (!n.all) { const r = row(t, 32), x = text(r, "지금 켜진 신호가 없어요", 11.5, "sub"); x.lineLimit = 2; r.addSpacer(); } else names(t, S, W - 20, 11.5, Math.floor((h - 8) / 14.5), 14.5); t.addSpacer(); return; }
  const used = f === "medium" ? mediumHero(w, st, B) : bigHero(w, st, B, B.tall); w.addSpacer(B.gap);
  const t = tile(w, 0, "signals", 13); t.addSpacer(); const h = H - used - B.gap - 12;
  if (!n.all) { const r = row(t, 20); r.addSpacer(); text(r, "지금 켜진 신호가 없어요", 13, "sub"); r.addSpacer(); } else list(t, S, R, h, f === "medium"); t.addSpacer();
}
function list(w, S, W, H, mid) {
  const half = (W - 16) / 2, order = G.flatMap(g => S.st.filter(s => s.k === g[0]).map(s => ({ s, g })));
  const cell = (r, x, cw, price, h) => { const c = row(r, h, price ? 0 : cw, "stock", x.s.t); chip(c, 3, 12, x.g[3]); c.addSpacer(6); text(c, price && !x.s.w ? x.s.n : nick(S, x.s.n, price ? cw - 129 - len(x.s.p, 11.5) : cw - 60, 12.5), 12.5, "ink", 6); c.addSpacer(); if (price) { text(c, x.s.p, 11.5, "sub", 5); if (x.s.w) end(c, h, 60, x.s.w, 10.5, "faint", 5); c.addSpacer(6); } end(c, h, 50, pct(x.s.c), 12, dir(x.s.c), 6); };
  const more = (r, k, cw, n, h) => { const c = row(r, h, cw, "signals"); text(c, "외 " + n + "종목", 11.5, k, 6); c.addSpacer(); };
  if (mid) {
    const rows = Math.max(1, Math.min(Math.ceil(order.length / 2), Math.floor(H / 17))), h = Math.min(21, Math.floor(H / rows)), fit = rows * 2, show = order.length > fit ? fit - 1 : order.length;
    for (let i = 0; i < rows; i++) { const r = row(w, h); [i, i + rows].forEach((k, j) => { if (j) r.addSpacer(); if (k < show) cell(r, order[k], half, false, h); else if (k === show && order.length > show) more(r, "sub", half, order.length - show, h); else row(r, h, half).addSpacer(); }); }
    return;
  }
  /** 두 칸으로 나눌 때: 이름 아래에 가격과 원화를 작게 */
  const pair = (r, x, cw, h) => { const c = row(r, h, cw, "stock", x.s.t), d = cw - 9; chip(c, 3, h - 7, x.g[3]); c.addSpacer(6); const v = col(c, d, h); v.addSpacer(); const a = row(v, 15, d); text(a, nick(S, x.s.n, d - 50, 12), 12, "ink", 6); a.addSpacer(); text(a, pct(x.s.c), 11.5, dir(x.s.c), 6); const b = row(v, 12, d); text(b, x.s.p + (x.s.w ? " · " + x.s.w : ""), 10, "sub", 5); b.addSpacer(); v.addSpacer(); };
  const both = (r, a, b, h) => { pair(r, a, half, h); r.addSpacer(); if (b) pair(r, b, half, h); else row(r, h, half).addSpacer(); };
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
    for (let i = 0; i < x.m; i++) { const r = row(w, hh); for (let j = 0; j < per; j++) { const k = i * per + j; if (j) r.addSpacer(); if (k < show) cell(r, x.a[k], one ? W : half, one, hh); else if (k === show && x.a.length > show) more(r, x.g[0], half, x.a.length - show, hh); else row(r, hh, half).addSpacer(); } } });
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
  if (f === "small") { hero(w, st, { h: 34, x: 11, W: W - 22, rows: [[16, title(st, "공포·탐욕", 12.5)]] }); w.addSpacer(5); const t = tile(w, 0, null, 11), h = (H - 39 - 8) / 4; t.addSpacer(); E.g.slice(0, 4).forEach(g => { const q = tone(g), r = row(t, h); text(r, g.n, 11.5, "sub", 5); r.addSpacer(); text(r, val(g), 15, g.c === "l" ? "sub" : "ink", 7); r.addSpacer(5); const k = row(r, h, 52); text(k, (g.s || "확인 필요") + (g.d && g.d !== E.d ? " " + g.d : ""), 10.5, q[0], 6, .7); k.addSpacer(); }); t.addSpacer(); return; }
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
  const t = tile(w, 0, "econ", 13), n = Math.max(1, Math.floor((left - 12 - 17) / 19)), x = news(E, Math.min(6, n)), rh = x && x.length ? Math.min(34, Math.floor((left - 12 - 17) / x.length)) : 19; t.addSpacer();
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
  c.addSpacer(4); const m = row(c, 5); meter(m, w - 2, 5, (g.v || 0) / 100, t[1]); m.addSpacer(); c.addSpacer();
}

// ── 실적 캘린더 집중
const kst = () => new Date(Date.now() + 9 * HOUR).toISOString().slice(0, 10);
const plus = (s, n) => new Date(Date.parse(s + "T00:00:00Z") + n * 24 * HOUR).toISOString().slice(0, 10);
/** 달력. cw = 0이면 일곱 칸이 폭을 똑같이 나눈다 */
function month(box, L, weeks, cw, high) {
  const today = kst(), from = plus(today, -new Date(today + "T00:00:00Z").getUTCDay()), h = row(box, 13, cw * 7, "cal");
  WD.forEach(d => { const c = row(h, 13, cw); c.addSpacer(); text(c, d, 10, "faint"); c.addSpacer(); });
  for (let k = 0; k < weeks; k++) { const r = row(box, high, cw * 7, "cal"); for (let i = 0; i < 7; i++) {
    const d = plus(from, k * 7 + i), x = L.filter(e => e.d === d), c = col(r, cw, high), now = d === today, past = d < today; c.addSpacer();
    const a = row(c, 18, cw); a.addSpacer(); const b = row(a, 18, Math.min(24, cw || 24)); if (now) { b.backgroundColor = C("blue"); b.cornerRadius = 9; } b.addSpacer(); text(b, d.slice(8) === "01" ? +d.slice(5, 7) + "/1" : +d.slice(8), 12, now ? "white" : x.length ? "ink" : "faint", x.length || now ? 7 : 5).textOpacity = past ? .5 : 1; b.addSpacer(); a.addSpacer();
    const q = row(c, 5, cw); q.addSpacer(); if (x.some(e => !e.kr)) chip(q, 4, 4, "ib"); if (x.some(e => !e.kr) && x.some(e => e.kr)) q.addSpacer(2); if (x.some(e => e.kr)) chip(q, 4, 4, "cb"); q.addSpacer(); c.addSpacer(); } }
}
function events(box, L, n, high, tag) {
  let last = ""; const show = L.length > n ? n - 1 : L.length, dw = tag ? 50 : 32;
  L.slice(0, show).forEach(e => { const r = row(box, high, 0, "stock", e.t), a = row(r, high, dw); if (e.d !== last) text(a, md(e.d) + (tag ? " " + wd(e.d) : ""), 11.5, e.d === kst() ? "blue" : "sub", 6); last = e.d; a.addSpacer();
    chip(r, 5, 5, e.kr ? "cb" : "ib"); r.addSpacer(6); text(r, e.n, 12.5, "ink", 6); r.addSpacer(); if (e.h) { r.addSpacer(4); text(r, "보류", 11, "cau", 6); } if (tag) { r.addSpacer(6); text(r, e.kr ? (e.s ? "확정일" : "예상일") : e.w === "BMO" ? "장 시작 전" : e.w === "AMC" ? "장 종료 후" : "시간 미확인", 11, "sub"); } });
  if (L.length > show) { const r = row(box, high, 0, "cal"); r.addSpacer(dw); text(r, "외 " + (L.length - show) + "종목", 11.5, "sub", 6); r.addSpacer(); }
}
function calendar(w, st, B) {
  const S = st.snap, K = S.cal, L = K ? K.l : [], { W, H, f } = B, big = f !== "small" && f !== "medium", hh = big ? 40 : 32, old = S.old && S.old.cal;
  const dot = r => [["미국", "ib"], ["한국", "cb"]].forEach(x => { r.addSpacer(8); chip(r, 5, 5, x[1]); r.addSpacer(3); text(r, x[0], 10.5, "h_side"); });
  hero(w, st, { h: hh, x: f === "small" ? 11 : 13, W: W - 26, go: "cal", rows: [[big ? 22 : 18, r => { text(r, f === "small" ? "실적 발표" : "실적 캘린더", big ? 14.5 : 12.5, "h_ink", 7); if (f !== "small") old ? (r.addSpacer(7), text(r, "이전 자료", 11, "h_old", 6)) : dot(r); r.addSpacer(); text(r, stamp(st, big && !dot), 11, st.fail ? "h_old" : "h_time", 5); if (f !== "small") { r.addSpacer(7); again(r, big ? 22 : 18); } }]] });
  w.addSpacer(B.gap); const left = H - hh - B.gap, none = !K ? "실적 날짜를 아직 받지 못했어요" : !K.ok && !L.length ? "실적 날짜를 조회하지 못했어요" : !L.length ? "날짜가 나온 관심종목 실적이 없어요" : "";
  const say = (t, z) => { const r = row(t, 32), x = text(r, none, z, "sub"); x.lineLimit = 2; r.addSpacer(); };
  if (!big) { const t = tile(w, 0, null, f === "small" || W < 300 ? 10 : 12), h = left - 10; t.addSpacer(); if (f === "small") none ? say(t, 11.5) : events(t, L, Math.floor(h / 19), 19);
    else { const r = row(t, h), cw = W < 300 ? 18 : 21, a = col(r, cw * 7, h); month(a, L, 3, cw, Math.floor((h - 13) / 3)); a.addSpacer(); r.addSpacer(W < 300 ? 8 : 12); const b = col(r, 0, h); b.addSpacer(); none ? say(b, 11.5) : events(b, L, Math.floor(h / 19), 19); b.addSpacer(); } t.addSpacer(); return; }
  const wk = B.tall ? 5 : 4, day = B.tall ? 36 : 29, mh = 13 + wk * day + 14, t = tile(w, mh, "cal", 10); t.addSpacer(); month(t, L, wk, 0, day); t.addSpacer(); w.addSpacer(5);
  const e = tile(w, 0), h = left - mh - 5 - 12; e.addSpacer(); none ? say(e, 12) : events(e, L, Math.floor(h / 20), Math.max(20, Math.min(25, Math.floor(h / Math.min(L.length, Math.floor(h / 20))))), true); e.addSpacer();
}

// ── 종합 전체
const aiRest = a => !a || a.rest || !(a.picks || []).length;
function whole(w, st, B) {
  const S = st.snap, { W, H, f } = B, E = S.eco, b = S.rb, O = S.old || {};
  if (f === "small") {
    smallHero(w, st, B); w.addSpacer(5); const t = tile(w, 0, null, 10), R = W - 20, z = W < 130 ? 11.5 : 12, p = T.big ? 17.5 : 14.5, n = Math.floor((H - 61 - 8) / p), need = Math.min(lines(S, R, z), n), g = Math.max(G.filter(x => S.n[x[0]]).length, Math.min(need, n - 2)); t.addSpacer();
    if (!S.n.all) { const r = row(t, p); text(r, "지금 켜진 신호가 없어요", z, "sub"); r.addSpacer(); } else names(t, S, R, z, Math.min(g, need), p);
    // 남는 줄: 나스닥 공포·탐욕 → 대표 로봇 → 미국 주도 테마
    let left = n - (S.n.all ? Math.min(g, need) : 1); const line = (k, s, v, c) => { if (left-- <= 0) return; const r = row(t, p), a = row(r, p, tagw(z)); text(a, k, z - .5, "sub", 6); a.addSpacer(); text(r, s, z, "ink", 5); r.addSpacer(); text(r, v, z, c, 6); };
    const x = E && E.g.find(g => g.n === "나스닥"), q = b && b.list && b.list[0], u = S.th && S.th.us && S.th.us[0];
    if (x) line("공탐", "나스닥 " + val(x), x.s || "확인 필요", tone(x)[0]); if (q) line("로봇", len(q.n + pct(q.live), z) > R - tagw(z) - 4 ? q.n.replace(/ ETF$/, "") : q.n, pct(q.live), dir(q.live)); if (u) line("주도", u[0], u[1], sign(u[1])); t.addSpacer(); return;
  }
  if (f === "medium") {
    const hh = mediumHero(w, st, B); w.addSpacer(B.gap); const h = H - hh - B.gap, r = row(w, h), G2 = E ? Math.round(W * .455) : 0, t = tile(r, h, "signals", 11), R = W - G2 - (E ? 5 : 0) - 22, z = 12, p = T.big ? 17.5 : 15.5, lh = T.big ? 17 : 14.5; t.addSpacer();
    const n = Math.floor((h - 8) / p), need = lines(S, R, z), g = Math.min(need, Math.max(n - 1, 1)); let left = h - 8 - (S.n.all ? g : 1) * p;
    if (!S.n.all) { const q = row(t, p); text(q, "켜진 신호 없음", z, "sub"); q.addSpacer(); } else names(t, S, R, z, g, p);
    const line = (k, s, v, c, go) => { if (left < lh) return; left -= lh; const r = row(t, lh, 0, go), a = row(r, lh, tagw(z)); text(a, k, z - .5, "sub", 6); a.addSpacer(); text(r, s, z, "ink", 5); r.addSpacer(4); r.addSpacer(); text(r, v, z, c, 6); };
    const q = b && b.list && b.list[0], u = S.th && S.th.us && S.th.us[0]; if (q) line("로봇", len(q.n + pct(q.live), z) * .78 > R - tagw(z) - 4 ? q.n.replace(/ ETF$/, "") : q.n, pct(q.live), dir(q.live), "robot"); if (u) line("주도", u[0], u[1], sign(u[1]), "theme"); t.addSpacer();
    if (E) { r.addSpacer(5); const c = tile(r, h, "econ", 11); c.size = new Size(G2, h); c.addSpacer();
      if (h >= 92) gauges(c, E, G2 - 22, Math.min(43, Math.floor((h - 7) / 2)), 2, 15.5);
      else E.g.slice(0, 4).forEach(g => { const p = Math.floor((h - 8) / 4), q = row(c, p), s = g.s || "확인 필요", late = g.d && g.d !== E.d && len(s + g.d, 10) < G2 - 90 ? " " + g.d : ""; text(q, g.n, 10.5, "sub", 5); q.addSpacer(); text(q, val(g), 13, g.c === "l" ? "sub" : "ink", 7); q.addSpacer(4); text(q, s + late, 10, tone(g)[0], 6, .7); });
      c.addSpacer(); } return;
  }
  full(w, st, B);
}
/** 대형·긴 위젯: 갤럭시 종합 위젯과 같은 순서. 모든 칸의 높이를 먼저 재고, 모자라면 덧붙인 설명부터 줄인다 */
function full(w, st, B) {
  const S = st.snap, { W, H, R } = B, E = S.eco, A = S.ai, b = S.rb, O = S.old || {};
  const need = S.n.all ? lines(S, R, B.tall || T.big ? 12.5 : 12) : 1, say = E ? E.h.join(" ") : "", nw = E && E.nw && ((E.nw.g || []).length || (E.nw.m || []).length) ? E.nw : null, th = S.th || {};
  const wl = E ? Math.max(1, ...[E.up, E.dn].map(o => o && o.n ? Math.min(2, o.n.length) : 1)) : 0, sl = E && E.p ? wrap(E.p, 11.5, R, 2).length : 0, short = E && E.p ? (E.p.match(/^[^.]+\./) || [E.p])[0] : "";
  // d = 촘촘한 정도(0·1·2) · sub 설명 줄 · why 관찰 이유 줄 · ob 관찰 이름 줄(0 = 이름표와 한 줄) · nw 뉴스 줄 · th 주도 테마(2 두 줄, 1 한 줄) · tw AI·로봇 줄
  const L = [{ d: 0, sub: sl, why: 2, ob: wl, nw: 2, th: 2, tw: 3 }, { d: 1, sub: sl, why: 2, ob: wl, nw: 2, th: 2, tw: 3 }, { d: 1, sub: sl, why: 1, ob: wl, nw: 2, th: 2, tw: 3 }, { d: 0, sub: sl, ob: wl, nw: 2, th: 2, tw: 3 }, { d: 1, sub: sl, ob: wl, nw: 2, th: 2, tw: 3 },
    { d: 1, sub: 1, ob: wl, nw: 2, th: 2, tw: 3 }, { d: 1, ob: wl, nw: 2, th: 2, tw: 3 }, { d: 1, ob: wl, nw: 2, th: 1, tw: 3 }, { d: 1, ob: 1, nw: 2, th: 1, tw: 3 }, { d: 2, ob: wl, nw: 2, th: 1, tw: 3 }, { d: 2, ob: 1, nw: 1, th: 1, tw: 3 }, { d: 2, ob: 1, nw: 1, th: 1, tw: 2 }, { d: 2, ob: 0, nw: 1, th: 1, tw: 2 }, { d: 2, ob: 0, th: 1, tw: 2 }, { d: 2, th: 1, tw: 2 }, { d: 2, th: 1, tw: 1 }];
  const M = T.big ? [{ hero: 76, z: 12.5, p: 20, sp: 14, g: 49, hl: 19, top: 15, gap: 6, ep: 15, np: 13, nr: 18, th: 52, cp: 14, ct: 15, cr: 19, g0: 6 }, { hero: 70, z: 12.5, p: 18.5, sp: 11, g: 48, hl: 18, top: 14, gap: 5, ep: 11, np: 10, nr: 17, th: 49, cp: 10, ct: 14, cr: 18, g0: 5 }, { hero: 63, z: 12.5, p: 17.5, sp: 9, g: 47, hl: 17, top: 14, gap: 4, ep: 8, np: 8, nr: 17, th: 47, cp: 8, ct: 14, cr: 17, g0: 4 }]
    : [{ hero: 70, z: 12.5, p: 17.5, sp: 15, g: 44, hl: 19, top: 15, gap: 7, ep: 18, np: 15, nr: 17, th: 48, cp: 16, ct: 15, cr: 17.5, g0: 6 }, { hero: 62, z: 12.5, p: 16, sp: 10, g: 41, hl: 18, top: 14, gap: 6, ep: 12, np: 10, nr: 15.5, th: 43, cp: 11, ct: 14, cr: 15.5, g0: 5 }, { hero: 56, z: 12, p: 15, sp: 11, g: 40, hl: 16, top: 13, gap: 5, ep: 12, np: 10, nr: 14.5, th: 44, cp: 11, ct: 13, cr: 14.5, g0: 4 }];
  const one = E && [E.up, E.dn].every(o => !o || !o.w || len(o.w, 10.5) * .8 <= (R - 51) / 2);   // 이유 한 줄은 잘리지 않을 때만
  const size = p => { const m = M[p.d], x = Object.assign({}, m); x.sig = n => n * m.p + m.sp; x.ob = p.ob == null ? 0 : !p.ob ? 22 : 12 + hi(11) + p.ob * hi(12.5) + (p.why ? 1 + p.why * 13 : 0);
    x.eco = !E ? 42 : m.ep + m.top + m.hl + (p.sub ? p.sub * 14 + 2 : 0) + (x.ob ? x.ob + m.gap : 0) + m.g + m.gap;
    x.nw = !nw || !p.nw ? 0 : p.nw > 1 ? m.np + 15 + 2 * m.nr : 26; x.th = p.th > 1 ? m.th : 27; x.tw = m.cp + m.ct + p.tw * m.cr;
    x.fix = m.hero + x.eco + x.nw + x.th + x.tw + m.g0 * (4 + (x.nw ? 1 : 0)); return x; };
  const cap = Math.min(need, B.tall ? 7 : 5); let P, x, n = cap;
  for (n = cap; n > 0 && !P; n -= 1) P = L.find(p => { x = size(p); return x.fix + x.sig(n) <= H && (p.why !== 1 || one); }); n += 1; if (!P) { P = L[L.length - 1]; x = size(P); n = Math.max(1, Math.floor((H - x.fix - 8) / x.p)); }
  // 남는 자리는 칸마다 조금씩 나누고, 어림이 어긋난 만큼만 신호 칸이 늘어난다
  const spare = Math.max(0, H - x.fix - x.sig(n)), cards = 4 + (x.nw ? 1 : 0), more = Math.min(5, spare * .7 / cards), pitch = x.p + Math.min(2, (spare - more * cards) * .6 / n);
  const g0 = x.g0, tight = P.d > 1; bigHero(w, st, B, !tight, x.hero); w.addSpacer(g0);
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
  for (let i = 0; i < P.tw; i++) { const q = row(l, ph); if (pick[i]) { const k = row(q, ph, 15); text(k, i + 1, zz, "blue", 7); k.addSpacer(); text(q, pick[i], zz, "ink", 5, .7); } q.addSpacer(); }
  const t2 = row(r, top); text(t2, O.rb ? "로봇 · 이전 자료" : "모의 로봇", 11.5, O.rb ? "cau" : "sub", 5); t2.addSpacer(); if (b) { end(t2, top, cw, "운영", 10.5, "faint", 5); end(t2, top, cw, "백테스트", 10.5, "faint", 5); } else text(t2, "자료 없음", 11, "sub", 6);
  const rb = b ? (b.list || []).slice(0, P.tw > 2 ? 2 : P.tw > 1 ? 1 : 1).map(q => [len(q.n, x.z) * .66 > R - 21 - lw - 2 * cw ? q.n.replace(/ ETF$/, "") : q.n, q.live, q.back]) : []; if (b && P.tw > 1) rb.push(["나스닥100", b.qlive, b.qback, 1]);
  for (let i = 0; i < P.tw; i++) { const q = row(r, ph), k = rb[i]; if (k) text(q, k[0], zz, k[3] ? "sub" : "ink", 5, .7); q.addSpacer(); if (k) { end(q, ph, cw, pct(k[1]), 12, dir(k[1]), 6); end(q, ph, cw, pct(k[2], 0), 12, dir(k[2]), 6); } }
  c.addSpacer();
}

// ── 위젯 만들기
const KINDS = { "신호": [signals, "신호 집중", "signals"], "경제": [economy, "옵션·경제 집중", "econ"], "실적": [calendar, "실적 캘린더 집중", "cal"], "종합": [whole, "종합 전체", "home"] };
function kind(p) { p = String(p || ""); return /신호/.test(p) ? "신호" : /경제|옵션|공포|공탐|뉴스/.test(p) ? "경제" : /실적|캘린더|달력/.test(p) ? "실적" : "종합"; }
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
/** 종합 위젯의 글씨를 고른다. 위젯을 다시 붙이지 않고 글씨만 바뀐다 */
async function letters(st) {
  const k = Object.keys(TYPE), c = TYPE[st.type] ? st.type : "base", i = await say("종합 위젯 글씨 고르기", "지금: " + TYPE[c].n + "\n종합 위젯에만 적용돼요.", k.map(x => TYPE[x].n + " · " + TYPE[x].s));
  if (i < 0) return; const s = load(); if (i) s.type = k[i]; else delete s.type; save(s);
  if (await say("저장했어요", "홈 화면 위젯은 아이폰이 정한 때에 바뀌어요(보통 몇 분).", ["미리 보기"]) === 0) await show(s, "종합");
}
/** 앱 안의 미리보기는 늘 정사각형이라 모양도 일반 대형으로 맞춘다 */
const show = (st, k) => widget(Object.assign({}, st, { long: false }), k, "large").presentLarge();
async function shape(st) {
  if (st.long != null || st.sized || !/^large/.test(st.seen || "")) return;
  const i = await say("큰 위젯 크기를 골라 주세요", "아이폰이 정확한 크기를 알려 주지 않아요. 한 번만 물어봐요.", BIG.slice(1));
  if (i < 0) return; const s = load(); s.long = i === 1; save(s);
}
async function app() {
  const q = args.queryParameters || {}; if (!q.go || q.go === "get") await shape(load()); const st = load();
  if (q.go === "get" || (!q.go && !st.snap)) { if (!st.snap && !q.go && await say("지금이니? 위젯", "처음 한 번 자료를 받아요. 10초쯤 걸려요.", ["자료 받기"]) < 0) return; return void await get(true); }
  if (q.go) { await Promise.all([site(q.go, q.tk), refresh(false)]); return; }
  const k = Object.keys(KINDS), i = await say("지금이니? 위젯 " + VERSION, "홈 화면에 붙인 뒤 Parameter 칸에 신호 · 경제 · 실적 · 종합 가운데 하나를 적으세요.", k.map(x => KINDS[x][1] + " 미리보기").concat(["자료 새로 받기", "사이트 열기", "새 버전 확인", "큰 위젯 크기 고르기", "종합 위젯 글씨 고르기"]));
  if (i >= 0 && i < k.length) await show(await refresh(false), k[i]); else if (i === k.length) await get(true); else if (i === k.length + 1) await site("home"); else if (i === k.length + 2) await update(); else if (i === k.length + 3) await fit(st); else if (i === k.length + 4) await letters(st);
}
if (config.runsInWidget) {
  const st = await refresh(false), f = config.widgetFamily || "long", z = Device.screenSize(), seen = (config.widgetFamily || "이름 없음") + " · " + Math.round(z.width) + "×" + Math.round(z.height);
  if (!/^(small|medium|accessory)/.test(f) && st.seen !== seen) { st.seen = seen; save(st); }
  Script.setWidget(widget(st, kind(args.widgetParameter), f));
} else await app();
Script.complete();
