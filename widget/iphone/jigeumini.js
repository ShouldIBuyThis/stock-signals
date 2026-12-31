// Variables used by Scriptable.
// These must be at the very top of the file. Do not edit.
// icon-color: blue; icon-glyph: chart-line;
/* 지금이니? 아이폰 위젯 1.1.1 — 무료 앱 Scriptable에서 돌아간다.
   사이트를 읽기만 한다. 신호를 여기서 다시 계산하지 않고, 사이트 코드가 계산한 값을 그대로 옮긴다. 보내는 것은 없다.
   위젯의 Parameter 칸: 신호 / 경제 / 실적 / 종합(비워 두면 종합) */
const VERSION = "1.1.1", HOUR = 36e5;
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
  return save(st);
}
/** 사이트 자료가 바뀌는 때(한국시간) — 미국장 뒤 화~토 아침, 한국장 뒤 월~금 오후 */
function next(now) {
  const k = new Date(now + 9 * HOUR), mid = Date.UTC(k.getUTCFullYear(), k.getUTCMonth(), k.getUTCDate());
  for (let d = 0; d < 5; d++) { const day = new Date(mid + d * 24 * HOUR).getUTCDay(), t = (day > 1 ? [440, 470, 510] : []).concat(day > 0 && day < 6 ? [980, 1010, 1060] : []);
    for (const m of t) { const x = mid + d * 24 * HOUR + m * 6e4 - 9 * HOUR; if (x > now + 3 * 6e4) return x; } }
  return now + 12 * HOUR;
}

// ── 색과 글자
const PAL = { bg: ["#FFFFFF", "#161E2B"], well: ["#F3F6FB", "#222C3C"], ink: ["#191F28", "#F4F7FB"], sub: ["#6B7684", "#A3ADBE"], faint: ["#8A94A3", "#8793A7"], line: ["#E9EDF3", "#2C3749"], blue: ["#2F74E6", "#7FB2FF"],
  gold: ["#8A6A00", "#EBC02B"], strict: ["#7D52CB", "#B497F0"], multi: ["#2A68CB", "#7EB0F5"], strong: ["#13815D", "#50C69D"], gb: ["#EBC02B", "#EBC02B"], sb: ["#9067D8", "#9067D8"], mb: ["#397BDF", "#397BDF"], rb: ["#13815D", "#13815D"], ib: ["#5B9BF0", "#6F9EE8"],
  up: ["#E5484D", "#FF7A7A"], dn: ["#2F6FED", "#7FAAFF"], cau: ["#C9502F", "#F59A82"], pos: ["#1B7F55", "#5CCB98"], track: ["#E4E9F1", "#35425A"], cb: ["#E5825F", "#F08A74"], nb: ["#A9B4C4", "#6C7A90"], pb: ["#4FB388", "#4CC38A"], white: ["#FFFFFF", "#0F1622"] };
const C = k => Color.dynamic(new Color(PAL[k][0]), new Color(PAL[k][1]));
const FONT = { 4: "regularSystemFont", 5: "mediumSystemFont", 6: "semiboldSystemFont", 7: "boldSystemFont" };
const G = [["gold", "황금", "황금신호", "gb"], ["strict", "기회", "기회신호", "sb"], ["multi", "정밀", "정밀신호", "mb"], ["strong", "매수", "매수신호", "rb"]];
const WD = ["일", "월", "화", "수", "목", "금", "토"];
const len = (s, z) => { let n = 0; for (const c of String(s)) n += /[\u1100-\u11ff\u3000-\u9fff\uac00-\ud7ff]/.test(c) ? .93 : /[A-Z%₩$+−&]/.test(c) ? .7 : /[0-9a-z–]/.test(c) ? .6 : .32; return n * z; };
const pct = v => v == null ? "–" : Math.abs(v) < .005 ? "0.00%" : (v > 0 ? "+" : "−") + Math.abs(v).toFixed(2) + "%";
const dir = v => v == null || Math.abs(v) < .005 ? "sub" : v > 0 ? "up" : "dn";
function text(box, s, z, k, w) { const t = box.addText(String(s)); t.font = Font[FONT[w || 5]](z); t.textColor = C(k || "ink"); t.lineLimit = 1; t.minimumScaleFactor = .7; return t; }
function link(go, tk) { const u = URLScheme.forRunningScript(); return u + (u.includes("?") ? "&" : "?") + "go=" + go + (tk ? "&tk=" + encodeURIComponent(tk) : ""); }
function row(box, h, w, go, tk) { const r = box.addStack(); r.layoutHorizontally(); r.centerAlignContent(); if (h || w) r.size = new Size(w || 0, h || 0); if (go) r.url = link(go, tk); return r; }
function col(box, w, h, go) { const r = box.addStack(); r.layoutVertically(); if (h || w) r.size = new Size(w || 0, h || 0); if (go) r.url = link(go); return r; }
function chip(box, w, h, k) { const b = box.addStack(); b.size = new Size(Math.max(w, 1), h); b.cornerRadius = Math.min(w, h) / 2; b.backgroundColor = C(k); b.addSpacer(); return b; }
function meter(box, w, h, share, k) { const b = box.addStack(); b.layoutHorizontally(); b.size = new Size(w, h); b.cornerRadius = h / 2; b.backgroundColor = C("track"); const n = Math.round(w * Math.max(0, Math.min(1, share))); if (n > 0) chip(b, n, h, k); b.addSpacer(); }
/** 좁은 자리: 이름 뒤의 괄호 설명을 뺀다(다른 종목과 헷갈리면 그대로) */
function nick(S, n, w, z) { const s = n.replace(/\([^)]{3,}\)$/, "").trim(); return len(n, z) <= w || !s || S.st.some(x => x.n !== n && x.n.startsWith(s)) ? n : s; }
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
  const g = G.map(x => ({ g: x, n: S.st.filter(s => s.k === x[0]).map(s => nick(S, s.n, w * .8, z)) })).filter(x => x.n.length); let free = Math.max(0, lines - g.length);
  return g.slice(0, lines).map(x => { const need = pack(x.n, w, z, 99).length, m = Math.min(need, 1 + free); free -= m - 1; return { g: x.g, rows: pack(x.n, w, z, m) }; });
}
function names(box, S, w, z, lines, high) {
  for (const x of grades(S, w - 32, z, lines)) x.rows.forEach((s, i) => { const r = row(box, high, w, "signals"); const k = row(r, high, 32); if (!i) text(k, x.g[1], z - .5, x.g[0], 7); k.addSpacer(); text(r, s, z, "ink", 5); r.addSpacer(); });
}
const stamp = S => { const g = String(S.gen || ""), t = new Date(Date.now() + 9 * HOUR).toISOString().slice(0, 10); return g.length < 16 ? "" : g.slice(0, 10) === t ? g.slice(11, 16) : g.slice(5, 10).replace("-", "."); };
function head(box, st, title, w, side) {
  const r = row(box, 18, w); text(r, title, 13.5, "ink", 7); if (side) { r.addSpacer(7); side(r); } r.addSpacer();
  const bad = !!st.fail; text(r, (bad ? "이전 자료 " : "") + stamp(st.snap), 10.5, bad ? "cau" : "faint", 5); box.addSpacer(5);
}
const tone = g => g.c === "l" ? ["sub", "nb"] : /^(f0|f1|g2|g3|g4)$/.test(g.c) ? ["cau", "cb"] : /^f[34]$/.test(g.c) ? ["pos", "pb"] : ["sub", "ib"];
const short = g => ({ "비트코인": "비트코인", "CNN": "CNN", "나스닥": "나스닥", "긴장도": "긴장도" })[g.n] || g.n;
const md = s => { const p = s.split("-"); return +p[1] + "." + +p[2]; };
const wd = s => WD[new Date(s + "T00:00:00Z").getUTCDay()];

// ── 신호 집중
function signals(w, st, W, H, f) {
  const S = st.snap, n = S.n, all = n.all;
  if (f === "small") { head(w, st, all ? "신호 " + all + "종목" : "신호 없음", W); if (!all) text(w, "지금 켜진 신호가 없어요", 12, "sub").lineLimit = 3; else names(w, S, W, 11.5, Math.floor((H - 23) / 15.5), 15.5); return; }
  head(w, st, all ? "신호 " + all + "종목" : "켜진 신호 없음", W, r => G.forEach(g => { if (n[g[0]]) { text(r, g[1] + " " + n[g[0]], 11, g[0], 6); r.addSpacer(6); } }));
  if (!all) { w.addSpacer(8); text(w, "지금 켜진 신호가 없어요", 13, "sub"); return; }
  const half = (W - 16) / 2, order = G.flatMap(g => S.st.filter(s => s.k === g[0]).map(s => ({ s, g })));
  const cell = (r, x, cw, price) => { const c = row(r, 20, cw, "stock", x.s.t); chip(c, 3, 12, x.g[3]); c.addSpacer(6); text(c, price && !x.s.w ? x.s.n : nick(S, x.s.n, price ? cw - 129 - len(x.s.p, 11.5) : cw - 60, 12.5), 12.5, "ink", 6); c.addSpacer(); if (price) { text(c, x.s.p, 11.5, "sub", 5); if (x.s.w) { const k = row(c, 20, 60); k.addSpacer(); text(k, x.s.w, 10.5, "faint", 5); } c.addSpacer(8); } const q = row(c, 20, 50); q.addSpacer(); text(q, pct(x.s.c), 12, dir(x.s.c), 6); };
  const more = (r, k, cw, n) => { const c = row(r, 20, cw, "signals"); text(c, "외 " + n + "종목", 11.5, k, 6); c.addSpacer(); };
  if (f === "medium") {
    const rows = Math.max(1, Math.floor((H - 23) / 21)), fit = rows * 2, show = order.length > fit ? fit - 1 : order.length;
    for (let i = 0; i < rows; i++) { const r = row(w, 21, W); [i, i + rows].forEach((k, j) => { if (j) r.addSpacer(16); if (k < show) cell(r, order[k], half); else if (k === show && order.length > show) more(r, "sub", half, order.length - show); else row(r, 20, half).addSpacer(); }); }
    return;
  }
  /** 두 칸으로 나눌 때: 이름 아래에 가격과 원화를 작게 */
  const pair = (r, x, cw, h) => { const c = row(r, h, cw, "stock", x.s.t), d = cw - 9; chip(c, 3, h - 7, x.g[3]); c.addSpacer(6); const v = col(c, d, h); v.addSpacer(); const a = row(v, 15, d); text(a, nick(S, x.s.n, d - 50, 12), 12, "ink", 6); a.addSpacer(); text(a, pct(x.s.c), 11.5, dir(x.s.c), 6); text(row(v, 12, d), x.s.p + (x.s.w ? " · " + x.s.w : ""), 9.5, "sub", 5); v.addSpacer(); };
  // 대형: 등급별로 묶어서. 자리가 되면 한 줄에 하나(가격까지), 모자라면 두 칸(이름 아래 가격), 더 모자라면 이름만, 그래도 모자라면 낮은 등급부터 '외 N'
  const g = G.map(x => ({ g: x, a: order.filter(o => o.g === x), m: 0 })).filter(x => x.a.length), room = H - 23 - 15 - g.length * 21, one = W < 270 || order.length * 21 <= room, per = one ? 1 : 2, rows = Math.floor(room / 21);
  const n2 = g.reduce((a, x) => a + Math.ceil(x.a.length / 2), 0), h2 = Math.min(35, Math.floor((H - 38 - g.length * 18) / n2)), two = !one && W >= 300 && h2 >= 28;
  // 제목 줄까지는 못 넣을 때: 중형처럼 제목 없이 색 막대로만 나누고(위 머리줄이 색 풀이) 가격·원화를 지킨다
  const n3 = Math.ceil(order.length / 2), h3 = Math.min(35, Math.floor((H - 38) / n3)), flat = !one && !two && W >= 300 && h3 >= 28;
  if (flat) for (let i = 0; i < n3; i++) { const r = row(w, h3, W); pair(r, order[i], half, h3); r.addSpacer(16); if (order[i + n3]) pair(r, order[i + n3], half, h3); else row(r, h3, half).addSpacer(); }
  if (two) g.forEach(x => { const t = row(w, 18, W, "signals"); text(t, x.g[2], 11.5, x.g[0], 7); t.addSpacer(5); text(t, x.a.length, 11.5, "sub", 6); t.addSpacer(); for (let i = 0; i < x.a.length; i += 2) { const r = row(w, h2, W); pair(r, x.a[i], half, h2); r.addSpacer(16); if (x.a[i + 1]) pair(r, x.a[i + 1], half, h2); else row(r, h2, half).addSpacer(); } });
  let free = rows - g.length; g.forEach(x => { const need = Math.ceil(x.a.length / per); x.m = Math.min(need, 1 + Math.max(0, free)); free -= x.m - 1; });
  if (!two && !flat) g.forEach(x => { const t = row(w, 21, W, "signals"); text(t, x.g[2], 11.5, x.g[0], 7); t.addSpacer(5); text(t, x.a.length, 11.5, "sub", 6); t.addSpacer();
    const fit = x.m * per, show = x.a.length > fit ? fit - 1 : x.a.length;
    for (let i = 0; i < x.m; i++) { const r = row(w, 21, W); for (let j = 0; j < per; j++) { const k = i * per + j; if (j) r.addSpacer(16); if (k < show) cell(r, x.a[k], one ? W : half, one); else if (k === show && x.a.length > show) more(r, x.g[0], half, x.a.length - show); else row(r, 20, half).addSpacer(); } } });
  w.addSpacer(); const b = S.base || {}; text(row(w, 13, W), "가격은 종가" + (b.us ? " · 미국 " + b.us : "") + (b.kr ? " · 한국 " + b.kr : "") + ((one || two || flat) && S.fx ? " · 환율 " + (S.fx.d ? S.fx.d.slice(5).replace("-", ".") : "미확인") : ""), 10, "faint"); return true;
}

// ── 옵션·경제 집중
function gauge4(box, E, W, h, big) {
  const cw = (W - 15) / 4, r = row(box, h, W, "econ");
  E.g.slice(0, 4).forEach((g, i) => { if (i) r.addSpacer(5); const t = tone(g), c = col(r, cw, h); c.backgroundColor = C("well"); c.cornerRadius = 11; c.addSpacer();
    const line = (s, z, k, b) => { const x = row(c, Math.round(z * 1.28), cw); x.addSpacer(8); text(x, s, z, k, b); x.addSpacer(); };
    line(short(g), 10, "sub", 5); c.addSpacer(1); line(g.v == null ? "–" : g.v, big, g.c === "l" ? "sub" : "ink", 7); line(g.s || "확인 필요", 10, t[0], 6); c.addSpacer(h < 64 ? 2 : 4); const b = row(c, 4, cw); b.addSpacer(8); meter(b, cw - 16, 4, (g.v || 0) / 100, t[1]); b.addSpacer(); c.addSpacer(); });
}
function gaugeList(box, E, W, high) { E.g.slice(0, 4).forEach(g => { const t = tone(g), r = row(box, high, W, "econ"); text(r, short(g), 11.5, "sub", 5); r.addSpacer(); text(r, g.v == null ? "–" : g.v, 14, g.c === "l" ? "sub" : "ink", 7); r.addSpacer(5); const k = row(r, high, 58); text(k, g.s || "확인 필요", 10.5, t[0], 6); k.addSpacer(); }); }
const phase = (E, old) => r => { if (old) text(r, "이전 자료", 11, "cau", 6); else if (E && E.rg) text(r, E.rg, 11, "blue", 6); };
function news(E, n) { const N = E.nw; if (!N) return null; const g = N.g || [], m = (N.m || []).filter(x => !g.some(y => y[0] === x[0])); let a = 0, b = 0; while (a + b < n && (a < g.length || b < m.length)) if (a < g.length && (a <= b || b >= m.length)) a++; else b++; return g.slice(0, a).map((x, i) => [i ? "" : "세계", x]).concat(m.slice(0, b).map((x, i) => [i ? "" : "미국 증시", x])); }
function economy(w, st, W, H, f) {
  const S = st.snap, E = S.eco, old = S.old && S.old.eco;
  if (!E) { head(w, st, "옵션·경제", W); text(w, "옵션·경제 요약을 아직 받지 못했어요", 12, "sub").lineLimit = 3; return; }
  if (f === "small") { head(w, st, "공포·탐욕", W); gaugeList(w, E, W, Math.min(26, (H - 23) / 4)); return; }
  head(w, st, "옵션·경제", W, phase(E, old)); const h = row(w, 21, W, "econ"); text(h, E.h.join(" "), f === "medium" ? 14 : 15.5, "ink", 7); h.addSpacer();
  if (f === "medium") { w.addSpacer(5); return gauge4(w, E, W, H - 23 - 26, 19); }
  const p = row(w, 30, W, "econ"), t = text(p, (E.d ? E.d + " 미국 마감 · " : "") + E.p, 11, "sub", 5); t.lineLimit = 2; p.addSpacer(); w.addSpacer(5);
  gauge4(w, E, W, 78, 21); w.addSpacer();
  const left = H - 23 - 21 - 35 - 86, ob = left >= 17 + 3 * 20 + 40, n = Math.max(1, Math.min(6, Math.floor((left - 17 - (ob ? 40 : 0)) / 20))), x = news(E, n);
  const r = row(w, 17, W, "econ"); text(r, "평소보다 늘어난 뉴스", 11.5, "ink", 7); r.addSpacer(); if (E.nw) text(r, md(E.nw.d) + " · 평소 대비 보도량", 10, "faint");
  if (!x || !x.length) text(row(w, 20, W), x ? "크게 늘어난 뉴스가 없어요" : "뉴스 보도량을 아직 받지 못했어요", 11.5, "sub");
  else { const top = Math.max(...x.map(q => q[1][1])); x.forEach(q => { const r = row(w, 20, W, "econ"), k = row(r, 20, 48); text(k, q[0], 10.5, "sub", 5); k.addSpacer(); const m = row(r, 20, W - 48 - 100); text(m, q[1][0], 11.5, "ink", 6); m.addSpacer(); r.addSpacer(6); meter(r, 58, 5, q[1][1] / top, "ib"); r.addSpacer(); text(r, q[1][1].toFixed(1) + "배", 11, "ink", 6); }); }
  if (ob) { w.addSpacer(); [["긍정적 관찰", E.up, "pos"], ["주의 관찰", E.dn, "cau"]].forEach(o => { const r = row(w, 18, W, "econ"), k = row(r, 18, 66); text(k, o[0], 11, o[2], 7); k.addSpacer(); text(r, o[1] && o[1].n && o[1].n.length ? o[1].n.slice(0, 2).join(" · ") : "지금은 없어요", 11.5, "ink", 5); r.addSpacer(); }); return true; }
}

// ── 실적 캘린더 집중
const kst = () => new Date(Date.now() + 9 * HOUR).toISOString().slice(0, 10);
const plus = (s, n) => new Date(Date.parse(s + "T00:00:00Z") + n * 24 * HOUR).toISOString().slice(0, 10);
function month(box, L, weeks, cw, high) {
  const today = kst(), from = plus(today, -new Date(today + "T00:00:00Z").getUTCDay()), h = row(box, 13, cw * 7, "cal");
  WD.forEach(d => { const c = row(h, 13, cw); c.addSpacer(); text(c, d, 9.5, "faint"); c.addSpacer(); });
  for (let k = 0; k < weeks; k++) { const r = row(box, high, cw * 7, "cal"); for (let i = 0; i < 7; i++) {
    const d = plus(from, k * 7 + i), x = L.filter(e => e.d === d), c = col(r, cw, high), now = d === today, past = d < today; c.addSpacer();
    const a = row(c, 18, cw); a.addSpacer(); const b = row(a, 18, 24); if (now) { b.backgroundColor = C("blue"); b.cornerRadius = 9; } b.addSpacer(); text(b, d.slice(8) === "01" ? +d.slice(5, 7) + "/1" : +d.slice(8), 11.5, now ? "white" : x.length ? "ink" : "faint", x.length || now ? 7 : 5).textOpacity = past ? .5 : 1; b.addSpacer(); a.addSpacer();
    const q = row(c, 5, cw); q.addSpacer(); if (x.some(e => !e.kr)) chip(q, 4, 4, "ib"); if (x.some(e => !e.kr) && x.some(e => e.kr)) q.addSpacer(2); if (x.some(e => e.kr)) chip(q, 4, 4, "cb"); q.addSpacer(); c.addSpacer(); } }
}
function events(box, L, W, n, high, tag) {
  let last = ""; const show = L.length > n ? n - 1 : L.length;
  L.slice(0, show).forEach(e => { const r = row(box, high, W, "stock", e.t), a = row(r, high, tag ? 48 : 30); if (e.d !== last) text(a, md(e.d) + (tag ? " " + wd(e.d) : ""), 11, "sub", 6); last = e.d; a.addSpacer();
    chip(r, 5, 5, e.kr ? "cb" : "ib"); r.addSpacer(6); text(r, e.n, 12, "ink", 6); r.addSpacer(); if (e.h) { r.addSpacer(4); text(r, "보류", 10.5, "cau", 6); } if (tag) { r.addSpacer(6); text(r, e.kr ? (e.s ? "확정일" : "예상일") : e.w === "BMO" ? "장 시작 전" : e.w === "AMC" ? "장 종료 후" : "시간 미확인", 10.5, "sub"); } });
  if (L.length > show) { const r = row(box, high, W, "cal"); r.addSpacer(tag ? 48 : 30); text(r, "외 " + (L.length - show) + "종목", 11, "sub", 6); r.addSpacer(); }
}
function calendar(w, st, W, H, f) {
  const S = st.snap, K = S.cal, L = K ? K.l : [], legend = r => [["미국", "ib"], ["한국", "cb"]].forEach(x => { chip(r, 5, 5, x[1]); r.addSpacer(3); text(r, x[0], 10, "sub"); r.addSpacer(6); });
  head(w, st, f === "small" ? "실적 발표" : "실적 캘린더", W, f === "small" ? null : S.old && S.old.cal ? r => text(r, "이전 자료", 11, "cau", 6) : legend);
  const none = !K ? "실적 날짜를 아직 받지 못했어요" : !K.ok && !L.length ? "실적 날짜를 조회하지 못했어요" : !L.length ? "날짜가 나온 관심종목 실적이 없어요" : "";
  if (f === "small") return none ? void (text(w, none, 11.5, "sub").lineLimit = 3) : events(w, L, W, Math.floor((H - 23) / 21), 21);
  if (f === "medium") { const r = row(w, H - 23, W), a = col(r, 147, H - 23); month(a, L, 3, 21, Math.floor((H - 36) / 3)); a.addSpacer(); r.addSpacer(12); const b = col(r, W - 159, H - 23); if (none) text(b, none, 11.5, "sub").lineLimit = 3; else events(b, L, W - 159, Math.floor((H - 23) / 21), 21); b.addSpacer(); return; }
  month(w, L, 4, W / 7, 31); w.addSpacer(7); const left = H - 23 - 13 - 124 - 7; if (none) return void text(w, none, 12, "sub"); events(w, L, W, Math.floor(left / 21), 21, true);
}

// ── 종합 전체
const aiRest = a => !a || a.rest || !(a.picks || []).length;
function whole(w, st, W, H, f) {
  const S = st.snap, E = S.eco, n = S.n, A = S.ai, b = S.rb && S.rb.list && S.rb.list[0], O = S.old || {};
  const line = (box, W, k, s, z, tail, tk, go, kw) => { const r = row(box, z + 6, W, go), a = row(r, z + 6, kw); text(a, k, z - .5, "sub", 6); a.addSpacer(); text(r, s, z, "ink", 5); r.addSpacer(); if (tail) { r.addSpacer(4); const b = row(r, z + 6, Math.ceil(len(tail, z)) + 2); b.addSpacer(); text(b, tail, z, tk, 6); } };
  const robot = (box, W, z, kw, tiny) => b ? line(box, W, kw < 40 ? "로봇" : O.rb ? "이전 로봇" : "모의로봇", tiny && len(b.n, z) > W - kw - 46 ? b.n.replace(/ ETF$/, "") : b.n, z, pct(b.live), dir(b.live), "robot", kw) : line(box, W, kw < 40 ? "로봇" : "모의로봇", "자료 없음", z, "", "", "robot", kw);
  const ai = (box, W, z, kw, m) => line(box, W, O.ai ? "이전 AI" : "AI", !A ? "자료 없음" : aiRest(A) ? "이번 주 관망" + (m && A.top && A.top.length ? " · 관찰 " + A.top.slice(0, m).join(", ") : "") : A.picks.slice(0, 3).join(", "), z, "", "", "ai", kw);
  if (f === "small") {
    head(w, st, n.all ? "신호 " + n.all + "종목" : "신호 없음", W); const on = G.filter(g => n[g[0]]), two = on.length > 3 || on.reduce((a, g) => a + len(g[1] + " " + n[g[0]], 11.5) + 6, 0) > W + 12;
    for (let i = 0; i < (two ? on.length : Math.min(1, on.length)); i += 2) { const r = row(w, 15, W); (two ? on.slice(i, i + 2) : on).forEach(g => { const b = two ? row(r, 15, W / 2) : r; text(b, g[1] + " " + n[g[0]], 11.5, g[0], 7); two ? b.addSpacer() : b.addSpacer(6); }); r.addSpacer(); }
    w.addSpacer(5);
    // 줄 수가 모자라면 뒤쪽(주도 테마 → AI)부터 뺀다
    const z = W < 130 ? 10.5 : 11.5, kw = W < 130 ? 31 : 34, u = S.th && S.th.us && S.th.us[0], g = E ? E.g.filter(g => g.n === "CNN" || g.n === "나스닥") : [], room = Math.floor((H - 28 - (two ? Math.ceil(on.length / 2) : 1) * 15) / (z + 6));
    g.forEach(g => line(w, W, g.n, g.v == null ? "–" : g.v, z, g.s || "확인 필요", tone(g)[0], "econ", kw)); robot(w, W, z, kw, true);
    if (room > g.length + 1) ai(w, W, z, kw, 0); if (u && room > g.length + 2) line(w, W, "주도", u[0], z, "", "", "theme", kw); return;
  }
  if (f === "medium") { const L = Math.round(W * .53), R = W - L - 14; head(w, st, n.all ? "신호 " + n.all + "종목" : "켜진 신호 없음", W, E ? phase(E, O.eco) : null); const r = row(w, H - 23, W), a = col(r, L, H - 23); names(a, S, L, 11.5, Math.floor((H - 23) / 17), 17); a.addSpacer(); r.addSpacer(14); const c = col(r, R, H - 23);
    if (E) gaugeList(c, E, R, 19); robot(c, R, R < 120 ? 10.5 : 11, R < 150 ? 26 : 46); c.addSpacer(); return; }
  head(w, st, "지금이니?", W, r => text(r, "미국 " + ((S.rg && S.rg.us) || "–") + " · 한국 " + ((S.rg && S.rg.kr) || "–"), 11, "sub", 5));
  // 아래 칸(요약·게이지·한 줄 정보)의 높이를 먼저 빼고, 남는 줄을 신호 종목에 쓴다
  const x = E ? news(E, 1) : null, th = ["us", "kr"].filter(k => S.th && S.th[k] && S.th[k].length), low = (E ? 22 + 60 + 8 : 0) + ((x && x.length ? 1 : 0) + th.length + 2) * 18, lines = Math.max(2, Math.floor((H - 23 - 19 - 8 - low) / 16));
  const t = row(w, 19, W, "signals"); text(t, n.all ? "신호 " + n.all + "종목" : "지금 켜진 신호가 없어요", 13, "ink", 7); t.addSpacer(); if (n.all) names(w, S, W, 12, lines, 16); w.addSpacer();
  if (E) { const h = row(w, 22, W, "econ"); text(h, E.h.join(" "), 13, "ink", 7); h.addSpacer(); if (O.eco || E.rg) { h.addSpacer(6); phase(E, O.eco)(h); } gauge4(w, E, W, 60, 15); w.addSpacer(); }
  if (x && x.length) line(w, W, "뉴스", x[0][1][0], 12, x[0][1][1].toFixed(1) + "배", "ink", "econ", 52);
  th.forEach(k => { const r = row(w, 18, W, "theme"), a = row(r, 18, 52); text(a, k === "us" ? "미국 주도" : "한국 주도", 11.5, "sub", 6); a.addSpacer(); let left = W - 52; S.th[k].forEach((y, i) => { const need = len(y[0] + " " + y[1], 12) + 14; if (i && need > left) return; left -= need; if (i) r.addSpacer(8); text(r, y[0], 12, "ink", 5); r.addSpacer(3); text(r, y[1], 11.5, y[1][0] === "+" ? "up" : /^[−-]/.test(y[1]) ? "dn" : "sub", 6); }); r.addSpacer(); });
  ai(w, W, 12, 52, 2); robot(w, W, 12, 52); return true;
}

// ── 위젯 만들기
const KINDS = { "신호": [signals, "신호 집중", "signals"], "경제": [economy, "옵션·경제 집중", "econ"], "실적": [calendar, "실적 캘린더 집중", "cal"], "종합": [whole, "종합 전체", "home"] };
function kind(p) { p = String(p || ""); return /신호/.test(p) ? "신호" : /경제|옵션|공포|공탐|뉴스/.test(p) ? "경제" : /실적|캘린더|달력/.test(p) ? "실적" : "종합"; }
/** 기종마다 다른 위젯 크기[작은 폭, 중간 폭, 큰 높이]. 모르는 기종은 조금 작게 잡아 넘치지 않게 한다 */
function size(f) {
  const s = Device.screenSize(), a = Math.min(s.width, s.height), b = Math.max(s.width, s.height);
  const t = a >= 428 ? [170, 364, 382] : a >= 414 ? (b >= 890 ? [169, 360, 379] : [159, 348, 357]) : a >= 390 ? [158, 338, 354] : a >= 360 ? (b >= 770 ? [155, 329, 345] : [148, 321, 324]) : [141, 292, 311];
  return f === "small" ? [t[0], t[0]] : f === "medium" ? [t[1], t[0]] : [t[1], t[2]];
}
function widget(st, k, f) {
  const w = new ListWidget(), S = st.snap; w.url = link(KINDS[k][2]);
  if (/^accessory/.test(f || "")) return lock(w, st, f);
  w.backgroundColor = C("bg"); w.setPadding(14, 14, 12, 14); const z = size(f), W = z[0] - 28, H = z[1] - 26;
  if (!S) { w.url = link("get"); text(w, "지금이니?", 15, "ink", 7); w.addSpacer(6); const t = text(w, st.why && st.why !== "앱에서 받기" ? "자료를 받지 못했어요. 눌러서 다시 받기" : "눌러서 첫 자료 받기", 12.5, "sub"); t.lineLimit = 3; w.addSpacer(); }
  else if (!KINDS[k][0](w, st, W, H, f)) w.addSpacer();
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
async function app() {
  const q = args.queryParameters || {}, st = load();
  if (q.go === "get" || (!q.go && !st.snap)) { if (!st.snap && !q.go && await say("지금이니? 위젯", "처음 한 번 자료를 받아요. 10초쯤 걸려요.", ["자료 받기"]) < 0) return; return void await get(true); }
  if (q.go) { await Promise.all([site(q.go, q.tk), refresh(false)]); return; }
  const k = Object.keys(KINDS), i = await say("지금이니? 위젯 " + VERSION, "홈 화면에 붙인 뒤 Parameter 칸에 신호 · 경제 · 실적 · 종합 가운데 하나를 적으세요.", k.map(x => KINDS[x][1] + " 미리보기").concat(["자료 새로 받기", "사이트 열기", "새 버전 확인"]));
  if (i >= 0 && i < k.length) await widget(await refresh(false), k[i], "large").presentLarge(); else if (i === k.length) await get(true); else if (i === k.length + 1) await site("home"); else if (i === k.length + 2) await update();
}
if (config.runsInWidget) Script.setWidget(widget(await refresh(false), kind(args.widgetParameter), config.widgetFamily || "large")); else await app();
Script.complete();
