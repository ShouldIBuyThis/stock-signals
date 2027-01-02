/* 위젯에서 누른 곳으로 이동 — 사이트에 원래 있는 버튼과 함수를 그대로 부른다. GO와 TK는 앱이 앞에 붙인다. */
(function (go, tk) {
  var n = 0, $ = function (s) { return document.querySelector(s); }, id = (window.__jgGo = (window.__jgGo || 0) + 1);
  function ready() { try { return typeof state !== "undefined" && state.data && allStocks().length > 0 && !!window.__muKit; } catch (e) { return false; } }
  function tab(k) { var b = $('#tabs [data-tab="' + k + '"]'); if (b && !b.classList.contains("on")) b.click(); }
  /* 늦게 채워지는 영역 때문에 자리가 밀리므로 약 10초 동안 맞춰 준다. 사용자가 화면을 만지면 바로 그만둔다 */
  function to(list, open, card) {
    var k = 0, off = false, stop = function () { off = true; }, ev = ["touchstart", "wheel", "keydown", "mousedown"];
    ev.forEach(function (x) { addEventListener(x, stop, { passive: true, capture: true, once: true }); });
    setTimeout(function f() {
      if (off || id !== window.__jgGo) return;
      var e = null; for (var i = 0; i < list.length && !e; i++) e = $(list[i]);
      if (e && e.matches(".tfx")) e = e.closest(".section") || e;   /* 제목 줄부터 보이게 */
      if (e) {
        if (open && e.tagName === "DETAILS" && !e.open) { open = false; var s = e.querySelector("summary"); if (s) s.click(); else e.open = true; }
        var bar = $("header"), top = bar && /sticky|fixed/.test(getComputedStyle(bar).position) ? bar.getBoundingClientRect().height : 0, d = e.getBoundingClientRect().top - top - 10;
        if (card ? d < 0 || d > innerHeight * .7 : Math.abs(d) > 3) scrollTo(0, Math.max(0, scrollY + d));
      }
      if (++k < 32) setTimeout(f, 320); else ev.forEach(function (x) { removeEventListener(x, stop, true); });
    }, card ? 1500 : 0);   /* 종목 카드는 사이트가 먼저 부드럽게 옮긴다 — 그래도 화면 밖일 때만 맞춘다 */
  }
  (function w() {
    if (id !== window.__jgGo) return;
    if (!ready()) { if (n++ < 200) setTimeout(w, 200); return; }
    if (go === "stock") { gotoStock(tk, "overall"); return to(['.stock[data-tk="' + CSS.escape(tk) + '"]'], false, true); }
    if (go === "robot") { tab("help"); return to(['details[data-hx="robot"]'], true); }
    if (go === "hit") {   /* 도움말 → 개별주 적중률. 위젯에서 보던 나라로 연다 */
      if (typeof setHitLand === "function") setHitLand(tk); tab("help"); return to(['details[data-hx="B"]'], true);
    }
    if (go === "econ") { tab("econ"); return to([".oe-brief", "#ecTab"]); }
    if (go === "weekly") {   /* 그 주의 브리핑을 바로 연다. 아직 그 호가 없으면 첫 화면의 주간 브리핑 자리로 */
      tab("theme"); var z = 0;
      weeklyLoad(); (function f() { if (id !== window.__jgGo) return; if (typeof WR !== "undefined" && WR.open) { if (/^wr-\d{4}-\d\d-\d\d$/.test(tk)) WR.open(tk); } else if (z++ < 60) setTimeout(f, 200); })(); return;
    }
    if (go === "cal") {   /* 전체순위 → '실적' 정렬 = 실적 캘린더 */
      tab("all"); var m = 0;
      (function f() { var b = $('.cx-sorts [data-sort="hold"]'); if (b) { if (!b.classList.contains("on")) b.click(); } else if (m++ < 25) setTimeout(f, 200); })();
      return to([".cx-cal"]);
    }
    tab("theme");
    if (go === "signals") to([".mu-sig"]); else if (go === "brief") to([".mu-mkt"]); else if (go === "ai") to([".mu-ai", ".mu-mkt"]); else if (go === "theme") to([".tfx"]); else scrollTo(0, 0);
  })();
})(GO, TK);
