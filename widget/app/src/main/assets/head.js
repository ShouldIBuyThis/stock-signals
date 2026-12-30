/* 보이지 않는 창을 위한 준비 — 사이트 코드보다 먼저 한 번 실행된다. 사이트 값은 건드리지 않는다.
   1) 저장 공간을 이 창에서만 쓰는 빈 공간으로 바꾼다. 앱에서 사이트를 보며 고른 설정(미장만 보기 등)이 위젯 숫자를 바꾸지 않고, 위젯도 그 설정을 바꾸지 않는다.
   2) 화면에 보일 때만 받는 자료(마켓 브리핑)를 바로 받게 한다. 사이트 코드에 이미 있는 예비 경로를 쓴다. */
(function () {
  function box() { var m = {}; return { getItem: function (k) { return Object.prototype.hasOwnProperty.call(m, k) ? m[k] : null; }, setItem: function (k, v) { m[k] = String(v); }, removeItem: function (k) { delete m[k]; }, clear: function () { m = {}; }, key: function (i) { return Object.keys(m)[i] || null; }, get length() { return Object.keys(m).length; } }; }
  ["localStorage", "sessionStorage"].forEach(function (n) { try { var b = box(); Object.defineProperty(window, n, { configurable: true, get: function () { return b; } }); } catch (e) {} });
  try { delete window.IntersectionObserver; } catch (e) {}
  window.requestAnimationFrame = function (f) { return setTimeout(function () { f(performance.now()); }, 16); };
})();
