/* 지금이니 위젯 — 값 읽기 (읽기 전용)
   보이지 않는 창에서 사이트를 그대로 연 뒤, 사이트가 스스로 계산해 화면에 그린 값만 옮겨 적는다.
   신호·개수·순위·국면·수익률을 여기서 계산하거나 바꾸지 않는다. 확인하지 못한 값은 비워 둔다(null). */
(function () {
  if (window.__jg !== undefined) return;
  window.__jg = null;
  var RAW = "https://raw.githubusercontent.com/ShouldIBuyThis/stock-signals/main/", t0 = Date.now(), done = false;
  var q = function (s, r) { return (r || document).querySelector(s); }, qa = function (s, r) { return [].slice.call((r || document).querySelectorAll(s)); };
  var tx = function (e) { return e ? e.textContent.replace(/[\s\u200B]+/g, " ").trim() : ""; }, num = function (v) { return typeof v === "number" && isFinite(v) ? v : null; };
  var KO = ["gold", "strict", "multi", "strong"];   /* 사이트의 네 신호. 새 신호가 정식 승인되면 이 줄과 앱의 Grade 표에 한 칸만 더한다 */
  function end(o) { if (!done) { done = true; window.__jg = JSON.stringify(o); } }
  function json(p, local) {
    var get = function (u) { return fetch(u, { cache: "no-cache" }).then(function (r) { if (!r.ok) throw new Error("HTTP " + r.status); return r.json(); }); };
    return get(RAW + p).catch(function (e) { if (local) return get(p); throw e; });
  }
  function soft(f) { try { return f(); } catch (e) { return null; } }

  /* 원화 — 사이트가 가격 옆에 그리는 것과 같은 함수의 결과에서 괄호만 뗀다. 여기서 환율을 곱하지 않는다. 한국 종목·환율 미확인이면 비워 둔다 */
  function won(s) { return soft(function () { var m = typeof wonS === "function" && /\(([\d,]+원)\)/.exec(wonS(s, s.price)); return m ? m[1] : null; }); }
  function rate(A) { return soft(function () { if (typeof fxAt !== "function") return null; var s = A.filter(isUsd)[0], o = s && fxAt(s.last_date); return o ? { d: o.d, r: o.r } : { d: null, r: null }; }); }

  function signals(M, A) {
    var all = q("[data-mu-all]"); if (all && !M.MU.all) all.click();   /* '더 보기' — 사이트의 목록 순서를 끝까지 읽으려고 */
    var kind = {}, n = { gold: 0, strict: 0, multi: 0, strong: 0 };
    qa(".mu-c3 .c3").forEach(function (e) {
      var k = e.dataset.k; if (KO.indexOf(k) < 0) return;
      n[k] = parseInt(tx(q(".ct b", e)), 10) || 0;
      qa(".nms [data-rankgoto]", e).forEach(function (b) { kind[b.dataset.rankgoto] = k; });
    });
    var order = qa(".mu-c3 .k-gold .nms [data-rankgoto]").map(function (b) { return b.dataset.rankgoto; });
    qa(".mu-list .mu-stk").forEach(function (e) { var b = q("[data-rankgoto]", e); if (b) order.push(b.dataset.rankgoto); });
    Object.keys(kind).forEach(function (t) { order.push(t); });
    order = order.filter(function (t, i) { return kind[t] && order.indexOf(t) === i; });
    var sum = KO.reduce(function (a, k) { return a + n[k]; }, 0), big = /(\d+)종목/.exec(tx(q(".mu-big"))), shown = big ? +big[1] : 0;
    if (sum !== shown || order.length !== sum) throw new Error("신호 개수 불일치 " + [sum, shown, order.length].join("/"));   /* 화면의 합계와 다르면 저장하지 않는다 */
    var by = {}; A.forEach(function (s) { by[s.ticker] = s; });
    return { n: Object.assign({ all: sum }, n), st: order.map(function (t) { var s = by[t]; return { t: t, n: s.name || t, k: kind[t], p: fmtPrice(s), w: won(s), c: num(s.change_1d) }; }) };
  }
  function themes() {
    var o = {};
    qa(".tfx-p").forEach(function (p) {
      var h = tx(q("h3", p)), k = /미국/.test(h) ? "us" : /한국/.test(h) ? "kr" : null, dd = q(".tfx-hc dd", p); if (!k || !dd) return;
      o[k] = qa(".num", dd).map(function (e) { var a = e.previousSibling; return [String(a ? a.textContent : "").replace(/^[\s·]+|\s+$/g, ""), e.textContent.trim().replace("-", "−")]; });
    });
    return o;
  }
  function ai(M) {
    var c = ((M.MU.eco && M.MU.eco.core) || []).filter(function (x) { return /^AI 종합/.test(x.title || ""); })[0]; if (!c) return null;
    var R = c.rows || [], L = c.live || null, l = L && L.last, nm = function (r) { return r.name; };
    return { asof: c.asof || null, rest: !!c.abstain, picks: c.abstain ? [] : R.filter(function (r) { return r.pick; }).map(nm), top: R.slice(0, 3).map(nm),
      live: L ? { from: L.from, weeks: L.weeks, rest: L.rest } : null,
      last: l ? { signal: l.signal, picks: (l.picks || []).map(nm), n: num(l.n), h: num(l.h), done: !!l.done, ret: num(l.ret) } : null };
  }
  function robots(L, F) {
    if (!L || !L.bots || !F || !F.names || !F.acc || !(F.days || []).length) return null;   /* 한쪽이라도 못 받았으면 통째로 비운다 → 앱이 이전 값을 그대로 두고 '이전 자료'로 표시 */
    var back = {}; ((L && L.bots) || []).forEach(function (b) { back[b.id] = b; });
    var day = F && F.days && F.days.filter(function (d) { return d.eq; }).slice(-1)[0], pc = function (v) { return num(v) == null || !F.seed ? null : (v / F.seed - 1) * 100; };
    /* 화면 순서는 사이트 로봇 목록 그대로(robot-log.json) · 운영 = 전진 기록 원본의 마지막 종가, 백테스트 = 로봇 화면의 누적 수익률 */
    var ids = Object.keys((F && F.names) || {}), ord = ((L && L.bots) || []).map(function (b) { return b.id.replace(/^r/, ""); });
    ids.sort(function (a, b) { return ord.indexOf(a) - ord.indexOf(b); });
    var b0 = back["r" + ids[0]] || {};
    return { from: F ? F.start : null, asof: day ? day.d : null, days: F && F.days ? F.days.filter(function (d) { return d.eq; }).length : 0, qlive: day ? pc(day.eq.QQQ) : null, qback: num(b0.ixret) == null ? null : b0.ixret * 100, year: b0.frm || null, basof: L ? L.asof : null,
      list: ids.map(function (i) { var b = back["r" + i] || {}, a = (F.acc && F.acc[i]) || {}; return { i: i, n: F.names[i], live: day ? pc(day.eq[i]) : null, back: num(b.ret) == null ? null : b.ret * 100, held: (a.held || []).map(function (h) { return h.k; }) }; }) };
  }
  /* 옵션·경제 초보자 화면 — '종합 전체'나 '옵션·경제' 위젯을 붙였을 때만(window.__jgEco) 그 탭을 한 번 열고, 사이트가 그린 문장과 값을 그대로 옮긴다 */
  function eco() {
    var h = qa("#ecTab .oe-hl span").map(tx).filter(Boolean); if (!h.length) return null;
    var rg = q("#ecTab .oe-brief .oe-rg"), day = /(\d+)\/(\d+)/.exec(tx(q("#ecTab .oe-hd .oe-d"))), ko = function (s) { return (/\(([^)]+)\)/.exec(s) || [])[1] || s; };
    var tone = function (e) { return !e ? null : e.classList.contains("p") ? "p" : e.classList.contains("c") ? "c" : null; };
    var ob = function (k) { var e = q("#ecTab .oe-obs .oe-ob." + k); return e ? { n: qa("b", e).filter(function (b) { return !b.classList.contains("none"); }).map(tx), w: tx(q("small", e)) || null } : null; };
    var st = qa("#ecTab .g4-st.g4-g > span").map(tx), src = qa("#ecTab .g4-st.g4-src > span").map(tx), NM = { btc: "비트코인", cnn: "CNN", ndx: "나스닥", gpr: "긴장도" };
    var g = qa("#ecTab .g4-tabs button[data-g4k]").map(function (b, i) {
      var v = tx(q("b", b)), d = /(\d+)\/(\d+)\s*$/.exec(src[i] || "");
      return { k: b.dataset.g4k, n: NM[b.dataset.g4k] || tx(b).replace(v, "").trim(), v: /^\d+$/.test(v) ? +v : null, s: ko(st[i] || "") || null, c: (/g4-([fgl]\d?)/.exec((q("b", b) || {}).className) || [])[1] || null, d: d ? d[1] + "." + d[2] : null };
    });
    var f = qa("#ecTab .oe-g .oe-c").map(function (c) { var n = tx(q(".k", c)).replace(/[ⓘ?]/g, "").trim(), v = tx(q(".v", c)), b = q(".s b", c); return { n: n, v: v, s: ko(tx(b) || tx(q(".s", c))) || null }; }).filter(function (x) { return x.n; });
    return { d: day ? day[1] + "." + day[2] : null, rg: tx(rg) || null, rt: tone(rg), h: h, p: tx(q("#ecTab .oe-brief .oe-p")) || null, up: ob("p"), dn: ob("c"), g: g, f: f, nw: null };
  }
  function econ() {
    if (!window.__jgEco) return Promise.resolve(null);
    var b = q('#tabs [data-tab="econ"]'); if (!b) return Promise.resolve(null); b.click();
    var t = Date.now(), old = "", n = 0;
    var page = new Promise(function (ok) {
      (function f() {
        var on = q("#ecTab .oe-hl") && qa("#ecTab .g4-tabs button[data-g4k] b").length > 0, now = on ? tx(q("#ecTab .oe-brief")) + tx(q("#ecTab .g4-tabs")) + tx(q("#ecTab .oe-g")) : "";
        n = now && now === old ? n + 1 : 0; old = now;
        if (n >= 4) return ok(soft(eco)); if (Date.now() - t > 15000) return ok(on ? soft(eco) : null); setTimeout(f, 250);
      })();
    });
    return Promise.all([page, json("backtest/market_banner.json").catch(function () { return null; })]).then(function (r) {
      var e = r[0], w = r[1] && r[1].news; if (!e || !w) return e;
      var top = function (a) { return (a || []).slice(0, 3).map(function (x) { return [x.name, num(x.x)]; }).filter(function (x) { return x[0] && x[1] != null; }); };
      e.nw = { d: w.date || null, g: top(w.g), m: top(w.m) }; return e;
    });
  }
  /* 실적 캘린더 — 사이트 실적 탭과 같은 자료(종목마다 붙은 발표 날짜). 어제(미국 날짜)부터 뒤로만 옮긴다 */
  function cal(A) {
    var cs = state.data.calendar_status; if (!cs) return null;
    var lo = new Date(Date.now() - 864e5).toLocaleDateString("en-CA", { timeZone: "America/New_York" });
    return { ok: !!cs.ok, l: A.filter(function (s) { return s.earnings && /^\d{4}-\d\d-\d\d$/.test(s.earnings.date || "") && s.earnings.date >= lo; }).map(function (s) {
      var e = s.earnings, kr = e.market === "KR"; return { t: s.ticker, n: s.name || s.ticker, d: e.date, w: kr ? "" : e.timing === "BMO" || e.timing === "AMC" ? e.timing : "", kr: kr, s: kr && e.estimated === false, h: !!s.earnings_hold };
    }).sort(function (a, b) { return a.d < b.d ? -1 : a.d > b.d ? 1 : a.kr - b.kr || (a.t < b.t ? -1 : 1); }) };
  }
  /* 국가별 과거 적중률 — 사이트 도움말과 같은 자료(매주 다시 계산). 매수신호가 켜지고 5거래일 뒤 오른 비율과 건수를 나라별로 그대로 옮긴다 */
  function hits() {
    var H = typeof HR !== "undefined" && HR; if (!H) return null;
    var f = function (l) { var c = H.c[l]; return { n: c.n, s: KO.map(function (k) { var x = c.s[k]["5"]; return [num(x[1]), num(x[0])]; }) }; };
    return { d: H.made.slice(0, 10), us: f("us"), kr: f("kr") };
  }
  function read() {
    var M = window.__muKit, A = allStocks(), LV = { strong: "강세", neutral: "중립", caution: "주의", weak: "약세" };
    var S = signals(M, A), bs = tx(q(".mu-bs")), kr = A.filter(function (s) { return /\.K[SQ]$/.test(s.ticker) && s.market_level; })[0];
    var o = { ok: 1, v: 1, gen: state.data.generated_at || null, n: S.n, st: S.st, fx: rate(A),
      base: { us: (/미장 ([\d.]+)/.exec(bs) || [])[1] || null, kr: (/국장 ([\d.]+)/.exec(bs) || [])[1] || null },
      rg: { us: LV[(state.data.market || {}).level] || null, kr: LV[kr && kr.market_level] || null },
      say: M.MU.eco ? tx(q(".mu-mk .mu-mid")) || null : null, th: soft(themes) || {}, cal: soft(function () { return cal(A); }), ai: soft(function () { return ai(M); }), hr: soft(hits), rb: null };
    return Promise.all([json("backtest/robot-log.json", true).catch(function () { return null; }), json("backtest/robot-forward.json").catch(function () { return null; }), econ().catch(function () { return null; })])
      .then(function (r) { o.rb = soft(function () { return robots(r[0], r[1]); }); if (window.__jgEco) o.eco = r[2]; o.ms = Date.now() - t0; end(o); });
  }
  /* 늦게 온 자료로 화면이 다시 그려지는 동안에는 읽지 않는다 — 같은 화면이 이어질 때(약 1.5초)만 값을 옮긴다 */
  var sig = "", same = 0;
  (function wait() {
    if (done) return;
    var on = false, late = Date.now() - t0;
    try { on = typeof state !== "undefined" && state.data && allStocks().length > 0 && window.__muKit && !!q(".mu-big"); } catch (e) {}
    if (on) {
      var full = false; try { full = !!(window.__muKit.MU.eco && q(".mu-mk .mu-mid") && q(".tfx-hc") && TICKER_BT && SIGNAL_BT && !(typeof FX_ST === "string" && FX_ST === "wait") && (typeof HR === "undefined" || HR || late > 9000)); } catch (e) {}
      var now = qa(".mu-c3,.mu-list,.mu-big,.mu-mk .mu-mid,.tfx-hc").map(tx).join("|"); same = now === sig ? same + 1 : 0; sig = now;
      if (same >= 6 && (full || late > 20000)) {   /* 신호는 반드시, 나머지 자료는 20초까지 기다린다 */
        try { read().catch(function (e) { end({ ok: 0, e: String(e && e.message || e) }); }); } catch (e) { end({ ok: 0, e: String(e && e.message || e) }); }
        return;
      }
    }
    if (late > 55000) return end({ ok: 0, e: "사이트 화면이 열리지 않음" });
    setTimeout(wait, 250);
  })();
})();
