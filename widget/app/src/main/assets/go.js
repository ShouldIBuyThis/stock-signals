/* 위젯에서 누른 곳으로 이동 — 사이트에 원래 있는 버튼과 함수를 그대로 부른다. GO와 TK는 앱이 앞에 붙인다. */
(function (go, tk) {
  var n = 0, $ = function (s) { return document.querySelector(s); }, id = (window.__jgGo = (window.__jgGo || 0) + 1);
  function ready() { try { return typeof state !== "undefined" && state.data && allStocks().length > 0 && !!window.__muKit; } catch (e) { return false; } }
  function tab(k) { var b = $('#tabs [data-tab="' + k + '"]'); if (b && !b.classList.contains("on")) b.click(); }
  /* 늦게 채워지는 영역은 자리가 잡힐 때까지 몇 번 더 맞춘다 */
  function to(list, open) { var k = 0, last = null; (function f() { if (id !== window.__jgGo) return; var e = null; for (var i = 0; i < list.length && !e; i++) e = $(list[i]);
    if (e) { if (open && e.tagName === "DETAILS" && !e.open) { var s = e.querySelector("summary"); if (s) s.click(); else e.open = true; }
      var bar = $("header"), top = bar && /sticky|fixed/.test(getComputedStyle(bar).position) ? bar.getBoundingClientRect().height : 0, y = Math.max(0, e.getBoundingClientRect().top + scrollY - top - 10);
      if (last === null || Math.abs(scrollY - last) < 4) { scrollTo(0, y); last = scrollY; } else return;   /* 사용자가 스크롤했으면 더 움직이지 않는다 */
    }
    if (++k < 12) setTimeout(f, 350); })(); }
  (function w() {
    if (id !== window.__jgGo) return;
    if (!ready()) { if (n++ < 200) setTimeout(w, 200); return; }
    if (go === "stock") return gotoStock(tk, "overall");
    if (go === "robot") { tab("help"); return to(['details[data-hx="robot"]'], true); }
    tab("theme");
    if (go === "signals") to([".mu-sig"]); else if (go === "brief") to([".mu-mkt"]); else if (go === "ai") to([".mu-ai", ".mu-mkt"]); else if (go === "theme") to([".tfx"]); else scrollTo(0, 0);
  })();
})(GO, TK);
