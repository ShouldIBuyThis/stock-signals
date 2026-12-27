/* 도움말 STEP 영상 재생 엔진(시안 v2) — 장면 파일이 올린 window.hvScenes[n]을 재생한다.
   장면 = { html(실제 화면 조각), css(선택 · 그 조각 전용 스타일), tag, end, set(page,i,after), steps:[{t,cap,d,f,hl,tap,z,f2,hl2,z2}] }
   v2 장면(STEP 01, 2026-12-26) = 위 + { v2:true, set이 지금 보이는 화면 이름을 돌려줌, steps의 b:[{at,f,top,hl,z,tap,ms,cap}](단계 안 박자), note(자막 아래 작은 줄) }
     → 자막 한 줄 · 작은 원형 파동 · 화면 전환 0.26초 · 강조는 글자에 딱 맞게(hl = 선택자, [[가,나]]면 둘을 한 테두리로).
     소리는 미리 녹음한 파일(목록의 au)을 튼다 — 볼 때 AI를 부르지 않는다. 파일을 못 받으면 기기에 깔린 한국어 여성 음성으로 읽는다. v2가 아닌 장면은 예전 그대로 움직인다.
   엔진은 화면 내용을 모른다 → 기능 UI가 바뀌면 장면 파일만 갈아 끼운다. MP4·GIF 없음 · v2가 아닌 편의 소리는 브라우저 읽어 주기. */
(function () {
  "use strict";
  var HAND = '<svg viewBox="0 0 32 40" aria-hidden="true"><path d="M10 4a3 3 0 0 1 6 0v12.6l2-.5a2.6 2.6 0 0 1 3.2 1.3l.8-.1a2.6 2.6 0 0 1 2.9 1.6l.6 0a2.5 2.5 0 0 1 2.5 2.5V27c0 3.6-1.9 5.7-4 7H12c-2.400-1.500-5.200-5.800-7.600-9.800a2.300 2.300 0 0 1 3.700-2.600l1.900 2.300z" fill="#fff" stroke="#1f2a44" stroke-width="1.6" stroke-linejoin="round"/><path d="M11 34h13.500v4.500H11z" fill="#1f2a44"/><path d="M16 17v5M21 17.500v4.500M24.700 19v3.500" fill="none" stroke="#1f2a44" stroke-width="1.200" stroke-linecap="round"/></svg>';
  var IC = { play: '<path d="M8 5.500l11 6.500-11 6.500z" fill="currentColor" stroke="none"/>', pause: '<path d="M8.500 5.500v13M15.500 5.500v13"/>', re: '<path d="M5 12a7 7 0 1 0 2.200-5.100"/><path d="M4.500 4v4h4"/>', vol: '<path d="M5 10v4h3l4 3V7l-4 3z"/><path d="M15.500 9.500a3.500 3.500 0 0 1 0 5"/>', mute: '<path d="M5 10v4h3l4 3V7l-4 3z"/><path d="M16 10l4 4M20 10l-4 4"/>', fs: '<path d="M5 9V5h4M19 9V5h-4M5 15v4h4M19 15v4h-4"/>', x: '<path d="M6 6l12 12M18 6L6 18"/>' };
  function ic(k) { return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + IC[k] + "</svg>"; }
  var CSS = ".hvp{position:fixed;inset:0;z-index:10000;display:flex;flex-direction:column;background:var(--bg);color:var(--ink);font-family:var(--font);--hvp-dim:rgba(247,248,250,.68);--hvp-l:#e8eaed;--hvp-b:#2a74e0}" +
    "html[data-theme=dark] .hvp{--hvp-dim:rgba(15,20,28,.7);--hvp-l:rgba(255,255,255,.1);--hvp-b:#6ea8ff}" +
    ".hvp-top{flex:none;display:flex;align-items:center;gap:10px;height:48px;padding:0 4px 0 16px;border-bottom:1px solid var(--hvp-l);background:var(--surface)}" +
    ".hvp-h{flex:1;min-width:0;display:flex;align-items:baseline;gap:8px;white-space:nowrap;overflow:hidden}.hvp-no{font-size:11px;font-weight:700;letter-spacing:.04em;color:var(--muted)}.hvp-ti{font-size:15px;font-weight:700;overflow:hidden;text-overflow:ellipsis}" +
    ".hvp-ix{flex:none;padding:3px 9px;border-radius:999px;background:rgba(49,130,246,.1);color:var(--hvp-b);font-size:12px;font-weight:700;font-variant-numeric:tabular-nums;white-space:nowrap}" +
    ".hvp-i{flex:none;width:40px;height:40px;padding:0;border:0;border-radius:10px;background:none;color:var(--ink);display:inline-flex;align-items:center;justify-content:center;cursor:pointer;-webkit-tap-highlight-color:transparent}.hvp-i[hidden]{display:none}" +
    ".hvp-i:hover{background:var(--hvp-l)}.hvp-i:focus-visible,.hvp-sg:focus-visible,.hvp-bt:focus-visible{outline:2px solid #3182f6;outline-offset:-2px}.hvp-i svg{width:20px;height:20px}" +
    ".hvp-main{flex:1;min-height:0;display:flex;flex-direction:column;touch-action:pan-y pinch-zoom}.hvp-stage{flex:1;min-height:0;position:relative;overflow:hidden}" +
    ".hvp-page{position:absolute;left:0;top:0;box-sizing:border-box;padding:12px 12px 56px;transform-origin:0 0;transition:transform .7s cubic-bezier(.3,.7,.2,1);pointer-events:none}" +
    ".hvp-spot{position:absolute;z-index:5;border-radius:14px;box-shadow:0 0 0 2px #3182f6,0 0 0 4000px var(--hvp-dim);opacity:0;transition:left .5s,top .5s,width .5s,height .5s,opacity .3s;pointer-events:none}" +
    ".hvp-hand{position:absolute;left:0;top:0;z-index:7;width:34px;height:42px;margin:-2px 0 0 -14px;opacity:0;transition:transform .7s cubic-bezier(.3,.7,.2,1),opacity .3s;pointer-events:none;filter:drop-shadow(0 2px 3px rgba(0,0,0,.28))}" +
    ".hvp-hand svg{display:block;width:100%;height:100%;transform-origin:40% 10%;transition:transform .12s}.hvp-hand.dn svg{transform:scale(.86)}" +
    ".hvp-rip{position:absolute;left:0;top:0;z-index:6;width:0;height:0;pointer-events:none}.hvp-rip:before,.hvp-rip:after{content:'';position:absolute;left:-30px;top:-30px;width:60px;height:60px;border-radius:50%;border:2px solid #3182f6;background:rgba(49,130,246,.16);opacity:0}" +
    ".hvp-rip.on:before{animation:hvp-r .62s ease-out}.hvp-rip.on:after{animation:hvp-r .62s ease-out .15s}@keyframes hvp-r{0%{transform:scale(.2);opacity:.75}100%{transform:scale(1.5);opacity:0}}" +
    ".hvp-tag{position:absolute;left:10px;bottom:10px;z-index:8;padding:3px 9px;border-radius:999px;background:var(--surface);border:1px solid var(--hvp-l);color:var(--muted);font-size:11px;font-weight:600}" +
    ".hvp-side{flex:none;padding:12px 16px 10px;background:var(--surface);border-top:1px solid var(--hvp-l)}.hvp-steps{display:none;margin:0;padding:0;list-style:none}.hvp-steps.two{grid-template-columns:1fr 1fr}.hvp-cap{margin:0;min-height:4.5em;font-size:15px;font-weight:500;line-height:1.5;word-break:keep-all}" +
    ".hvp-ctl{flex:none;display:flex;align-items:center;gap:2px;height:52px;padding:0 4px;background:var(--surface);border-top:1px solid var(--hvp-l)}.hvp-bar{flex:1;min-width:0;display:flex;gap:3px;margin:0 6px}" +
    ".hvp-sg{flex:1 1 0;min-width:0;height:40px;padding:0;border:0;background:none;cursor:pointer;display:flex;align-items:center}.hvp-sg i{display:block;width:100%;height:4px;border-radius:2px;background:var(--hvp-l);overflow:hidden}.hvp-sg u{display:block;width:0;height:100%;background:#3182f6}" +
    ".hvp-ck{flex:none;margin:0 4px;font-size:12px;color:var(--muted);font-variant-numeric:tabular-nums;white-space:nowrap}" +
    ".hvp-end{position:absolute;inset:0;z-index:9;display:flex;align-items:center;justify-content:center;padding:16px;background:var(--hvp-dim)}.hvp-end[hidden]{display:none}" +
    ".hvp-ec{width:100%;max-width:320px;padding:22px 20px 20px;border-radius:18px;background:var(--surface);border:1px solid var(--hvp-l);text-align:center}.hvp-ec b{display:block;font-size:17px}.hvp-ec p{margin:6px 0 16px;font-size:13.5px;line-height:1.5;color:var(--muted);word-break:keep-all}" +
    ".hvp-bt{display:block;width:100%;min-height:46px;padding:0 12px;border:0;border-radius:12px;background:#3182f6;color:#fff;font:inherit;font-size:15px;font-weight:700;cursor:pointer}.hvp-bt+.hvp-bt{margin-top:8px}.hvp-bt.g{background:var(--hvp-l);color:var(--ink)}" +
    "@media(min-width:900px){.hvp-main{flex-direction:row}.hvp-side{width:340px;box-sizing:border-box;padding:22px 20px;border-top:0;border-left:1px solid var(--hvp-l);display:flex;flex-direction:column;gap:18px;overflow:auto}.hvp-cap{min-height:6em;font-size:17px}" +
    ".hvp-steps{display:block}.hvp-steps.two{display:grid}.hvp-steps li{display:flex;align-items:center;gap:10px;padding:9px 10px;border-radius:10px;font-size:14px;color:var(--muted);cursor:pointer}.hvp-steps li b{flex:none;width:22px;font-size:12px;font-variant-numeric:tabular-nums}" +
    ".hvp-steps li.dn{color:var(--ink)}.hvp-steps li.on{background:rgba(49,130,246,.1);color:var(--ink);font-weight:700}.hvp-steps li.on b{color:var(--hvp-b)}}" +
    ".hvp-v2 .hvp-page{padding:0 0 56px;background:var(--bg)}.hvp-v2 .hvp-stage{background:var(--bg)}.hvp-fr{position:absolute;top:0;border:0;pointer-events:none;transform-origin:0 0;background:var(--bg)}.hvp-v2 .hvp-hand{display:none}.hvp-v2 .hvp-spot{border-radius:10px;box-shadow:0 0 0 1.5px rgba(49,130,246,.75),0 0 0 6px rgba(49,130,246,.14);transition:opacity .26s}" +
    ".hvp-v2 .hvp-rip:before,.hvp-v2 .hvp-rip:after{left:-15px;top:-15px;width:30px;height:30px;border:0;background:rgba(49,130,246,.3)}.hvp-v2 .hvp-rip.pre:before{opacity:1;transform:scale(.55);transition:opacity .26s}.hvp-v2 .hvp-rip.on:after{animation-delay:.1s}" +
    ".hvp-v2 .hvp-side{padding:14px 16px 12px;text-align:center}.hvp-v2 .hvp-cap{min-height:0;font-size:18px;font-weight:700;line-height:1.4;white-space:nowrap;letter-spacing:-.01em}.hvp-note{display:none}.hvp-v2 .hvp-note{display:block;margin:4px 0 0;min-height:18px;font-size:12px;line-height:18px;color:var(--muted);white-space:nowrap}" +
    "@media(max-width:360px){.hvp-v2 .hvp-note{font-size:11px}.hvp-top{gap:4px;padding:0 0 0 12px}.hvp-ix{padding:3px 7px;font-size:11px;letter-spacing:-.02em}}@media(min-width:900px){.hvp-v2 .hvp-side{width:400px;text-align:left}.hvp-v2 .hvp-cap{font-size:17px}.hvp-v2 .hvp-cap,.hvp-v2 .hvp-note{white-space:normal;word-break:keep-all}}" +
    "@media(prefers-reduced-motion:reduce){.hvp-page,.hvp-hand,.hvp-spot{transition-duration:.01s}}";
  var S = null;
  function pad(n) { return ("0" + n).slice(-2); }
  function mmss(ms) { var s = Math.round(ms / 1000); return Math.floor(s / 60) + ":" + pad(s % 60); }
  // 기기에 깔린 한국어 음성 중 여성 목소리를 먼저 고른다. 이름으로 알 수 없으면 남성으로 알려진 것만 피하고 기기 기본값을 쓴다(음성 파일은 싣지 않는다).
  function herVoice() {
    try {
      var vs = speechSynthesis.getVoices().filter(function (v) { return /^ko/i.test(v.lang); });
      var her = vs.filter(function (v) { return /sun-?hi|heami|yuna|sora|suhyun|jimin|seo-?hyeon|yu-?jin|soon-?bok|google|female|여성/i.test(v.name) && !/\bmale|남성/i.test(v.name); });
      var top = her.filter(function (v) { return /natural|neural|premium|enhanced|online|향상|고급/i.test(v.name); })[0];
      return top || her[0] || vs.filter(function (v) { return !/in-?joon|hyunsu|minsu|jinho|bong-?jin|gook-?min|eddy|reed|rocko|grandpa|\bmale|남성/i.test(v.name); })[0] || null;
    } catch (e) { return null; }
  }
  function quiet() { try { window.speechSynthesis && speechSynthesis.cancel(); } catch (e) { } }
  function close() {
    if (!S) return;
    cancelAnimationFrame(S.raf); quiet(); if (S.au) { S.au.onplaying = S.au.onerror = null; S.au.pause(); } document.removeEventListener("visibilitychange", S.vis); removeEventListener("keydown", S.key, true); removeEventListener("resize", S.rs);
    if (document.fullscreenElement) try { document.exitFullscreen(); } catch (e) { }
    S.el.remove(); document.documentElement.style.overflow = S.ov; if (S.back && S.back.focus) S.back.focus(); S = null;
  }
  function open(n, list, playFn, au) {
    close();
    if (!document.getElementById("hvp-css")) { var c = document.createElement("style"); c.id = "hvp-css"; c.textContent = CSS; document.head.appendChild(c); }
    var meta = list[n - 1], sc = (window.hvScenes || {})[n], steps = sc ? sc.steps : [], starts = [], total = 0;
    // 장면이 제 스타일(css)을 들고 오면 한 번만 넣는다 — 그 화면의 모듈(econ.js 등)이 아직 안 올라온 곳에서도 같은 모양으로 보이게. 규칙은 전부 .hvp-page 안으로 한정돼 있다.
    if (sc && sc.css && !document.getElementById("hvp-css-" + n)) { var sx = document.createElement("style"); sx.id = "hvp-css-" + n; sx.textContent = sc.css; document.head.appendChild(sx); }
    steps.forEach(function (s) { starts.push(total); total += s.d; });
    var v2 = !!(sc && sc.v2), el = document.createElement("div"); el.className = v2 ? "hvp hvp-v2" : "hvp"; el.setAttribute("role", "dialog"); el.setAttribute("aria-modal", "true"); el.setAttribute("aria-label", "STEP " + pad(n) + " " + meta.ti);
    el.innerHTML = '<div class="hvp-top"><div class="hvp-h"><span class="hvp-no">STEP ' + pad(n) + '</span><b class="hvp-ti">' + meta.ti + '</b></div><span class="hvp-ix"></span><button type="button" class="hvp-i" data-a="x" aria-label="닫기">' + ic("x") + "</button></div>" +
      '<div class="hvp-main"><div class="hvp-stage">' + (v2 ? '<iframe class="hvp-fr" tabindex="-1" aria-hidden="true" title=""></iframe>' : '<div class="hvp-page">' + (sc ? sc.html : "") + '<i class="hvp-spot"></i></div>') + '<i class="hvp-rip"></i><i class="hvp-hand">' + HAND + "</i>" + (sc && sc.tag ? '<span class="hvp-tag">' + sc.tag + "</span>" : "") + '<div class="hvp-end" hidden></div></div>' +
      '<div class="hvp-side"><p class="hvp-cap" aria-live="polite"></p><p class="hvp-note"></p><ol class="hvp-steps' + (steps.length > 12 ? " two" : "") + '">' + steps.map(function (s, i) { return '<li data-go="' + i + '"><b>' + pad(i + 1) + "</b>" + s.t + "</li>"; }).join("") + "</ol></div></div>" +
      '<div class="hvp-ctl"><button type="button" class="hvp-i" data-a="pp"></button><button type="button" class="hvp-i" data-a="re" aria-label="처음부터 다시 보기">' + ic("re") + '</button><div class="hvp-bar">' +
      steps.map(function (s, i) { return '<button type="button" class="hvp-sg" data-go="' + i + '" style="flex-grow:' + s.d + '" aria-label="' + (i + 1) + "단계 · " + s.t + '"><i><u></u></i></button>'; }).join("") +
      '</div><span class="hvp-ck"></span><button type="button" class="hvp-i" data-a="mu"></button><button type="button" class="hvp-i" data-a="fs" aria-label="전체화면">' + ic("fs") + "</button></div>";
    var $ = function (q) { return el.querySelector(q); }, page = $(".hvp-page"), stage = $(".hvp-stage"), spot = $(".hvp-spot"), hand = $(".hvp-hand"), rip = $(".hvp-rip"), end = $(".hvp-end");
    var st = S = { el: el, i: -1, b: 0, scr: "", at: -1, stall: 0, fix: 0, t: 0, after: false, playing: false, mute: false, hold: 0, last: 0, raf: 0, ov: document.documentElement.style.overflow, back: document.activeElement, au: au || null };
    var fr = $(".hvp-fr"), ox = 0, fk = 1, Wd = 390, base = 1, sw = 0, sh = 0, C = { s: 1, tx: 0, ty: 0 };
    function q(sel) { return sel ? page.querySelector(sel) : null; }
    function beat() { var s = steps[st.i]; return s.b ? s.b[st.b] : null; }
    // 변환(확대·이동)과 무관한 원래 좌표 — offset 사슬로 잰다(전환 도중에 재도 값이 같다)
    function box(e) {
      if (e.offsetWidth === undefined) { var r = e.getBoundingClientRect(), o0 = page.getBoundingClientRect(), k = o0.width / page.offsetWidth || 1; return { x: (r.left - o0.left) / k, y: (r.top - o0.top) / k, w: r.width / k, h: r.height / k }; }   // SVG 안의 표시(신호일 등)
      var x = 0, y = 0, o = e; while (o && o !== page) { x += o.offsetLeft; y += o.offsetTop; o = o.offsetParent; } return { x: x, y: y, w: e.offsetWidth, h: e.offsetHeight }; }
    // 무대가 넓으면 화면 조각을 640px 폭으로 그려 키우고, 좁으면 실제 폭 그대로(1:1) 보여 준다 → 옆 여백 없음
    function layout() { sw = stage.clientWidth; sh = stage.clientHeight; Wd = sw >= 560 ? Math.min(sw, 640) : Math.min(sw, 430); base = sw / Wd; 
      if (v2) { Wd = Math.min(sw, 400); fk = Math.min(sw / Wd, 1.15); ox = (sw - Wd * fk) / 2; fr.style.cssText = "left:" + ox + "px;width:" + Wd + "px;height:" + Math.ceil(sh / fk) + "px;transform:scale(" + fk + ")"; sw = Wd; sh = sh / fk; base = 1; }
      page.style.width = Wd + "px"; }
    // 작은 창에 사이트의 규칙(style·글꼴)과 밝기 설정을 그대로 옮겨 담는다. 같은 문서에서 복사하므로 새로 받는 자료가 없다.
    function frame() {
      var d = fr.contentDocument, h = document.documentElement, at = [].map.call(h.attributes, function (a) { return a.name === "style" ? "" : " " + a.name + '="' + a.value.replace(/"/g, "&quot;") + '"'; }).join("");
      d.open(); d.write("<!doctype html><html" + at + '><head><meta name="viewport" content="width=device-width">' + [].map.call(document.querySelectorAll('style,link[rel="stylesheet"]'), function (e) { return e.outerHTML; }).join("") + "<style>html{filter:none!important}html,body{margin:0;padding:0;overflow:hidden!important;height:100%;background:var(--bg)}</style></head><body class=\"" + document.body.className + '"><div class="hvp-v2"><div class="hvp-page">' + sc.html + '<i class="hvp-spot"></i></div></div></body></html>'); d.close();
      page = d.querySelector(".hvp-page"); spot = d.querySelector(".hvp-spot"); spots = [spot];
    }
    function cam(b, z) {
      var s = Math.min(base * (z || 1), (sh - 28) / b.h), tx = sw / 2 - (b.x + b.w / 2) * s, ty = b.h * s > sh * .7 ? (sh - b.h * s) / 2 - b.y * s : sh * .42 - (b.y + b.h / 2) * s, mx = sw - Wd * s, my = sh - page.offsetHeight * s;   // 대상이 무대보다 길면 그만큼만 줄여 통째로 보여 준다
      tx = mx >= 0 ? mx / 2 : Math.max(mx, Math.min(0, tx)); ty = my >= 0 ? 0 : Math.max(my, Math.min(0, ty));
      C = { s: s, tx: tx, ty: ty }; page.style.transform = "translate(" + tx.toFixed(1) + "px," + ty.toFixed(1) + "px) scale(" + s.toFixed(4) + ")";
    }
    // v2: 줄여 보이지 않고 실제 크기 그대로, 위쪽 기준(top) 또는 가운데에 맞춘다
    // 글자와 아이콘이 실제로 차지한 자리만 잰다(칸의 빈 오른쪽은 빼고). es = 요소 여럿이면 하나로 합친 상자
    function ink(es) {
      var D = page.ownerDocument, o0 = page.getBoundingClientRect(), k = o0.width / page.offsetWidth || 1, L = 1e9, T = 1e9, R = -1e9, B = -1e9;
      function add(r) { if (r.width < 1 || r.height < 1) return; L = Math.min(L, r.left); T = Math.min(T, r.top); R = Math.max(R, r.right); B = Math.max(B, r.bottom); }
      es.forEach(function (e) {
        var w = D.createTreeWalker(e, 4), t; while ((t = w.nextNode())) if (t.nodeValue.trim()) { var g = D.createRange(); g.selectNodeContents(t); [].forEach.call(g.getClientRects(), add); }
        [].forEach.call(e.querySelectorAll("i,svg"), function (x) { add(x.getBoundingClientRect()); });
      });
      return R < L ? null : { x: (L - o0.left) / k, y: (T - o0.top) / k, w: (R - L) / k, h: (B - T) / k };
    }
    function cam2(b, v) {
      var s = base * (v.z || 1), tx = sw / 2 - (b.x + b.w / 2) * s, ty = v.top !== undefined || b.h * s > sh - 24 ? (v.top === undefined ? 14 : v.top) - b.y * s : (sh - b.h * s) / 2 - b.y * s, mx = sw - Wd * s, my = sh - page.offsetHeight * s;
      tx = mx >= 0 ? mx / 2 : Math.max(mx, Math.min(0, tx)); ty = my >= 0 ? 0 : Math.max(my, Math.min(0, ty));
      C = { s: s, tx: tx, ty: ty }; page.style.transform = "translate(" + tx.toFixed(1) + "px," + ty.toFixed(1) + "px) scale(" + s.toFixed(4) + ")";
    }
    // 자막은 한 줄. 폭보다 길면 글자를 조금 줄이고(14px까지), 그래도 길 때만 두 줄로 둔다 — 글꼴이 기기마다 달라 실제 폭으로 잰다
    function capt(t) {
      var c = $(".hvp-cap"); c.textContent = t; if (!v2) return;
      c.style.fontSize = ""; c.style.whiteSpace = "nowrap"; var f = parseFloat(getComputedStyle(c).fontSize);
      // 글자 폭을 1px 단위로 반올림하는 화면에서는 조금 줄여도 폭이 그대로일 수 있어, 들어갈 때까지 되풀이한다
      while (c.scrollWidth > c.clientWidth && f > 14) { f = Math.max(14, Math.min(f - .4, f * c.clientWidth / c.scrollWidth)); c.style.fontSize = f.toFixed(1) + "px"; }
      if (c.scrollWidth > c.clientWidth) c.style.whiteSpace = "normal";
    }
    // 제목도 자막처럼 — 길면 12.5px까지 줄여 끝까지 보인다(짧은 제목은 그대로)
    function fit() { var c = $(".hvp-ti"), f = 15; if (!v2) return; c.style.fontSize = ""; while (c.scrollWidth > c.clientWidth && f > 12.5) c.style.fontSize = (f -= .5) + "px"; }
    var spots = [spot];
    function pose2() {
      var v = beat(), k = sc.set(page, st.i, st.b), jump = k !== st.scr || v.ms === 0; st.scr = k;
      page.style.transitionDuration = jump ? "0s" : (v.ms || 260) + "ms";   // 다른 화면으로 넘어갈 때는 카메라를 끌지 않고 새 화면이 0.26초에 걸쳐 나타난다
      var f = q(v.f); cam2(f ? box(f) : { x: 0, y: 0, w: Wd, h: 1 }, f ? v : { top: 0 }); if (jump) void page.offsetWidth;
      var hs = v.hl ? [].concat(v.hl) : [];
      while (spots.length < hs.length) { var n2 = page.ownerDocument.createElement("i"); n2.className = "hvp-spot"; page.appendChild(n2); spots.push(n2); }
      spots.forEach(function (sp, j) { var h = [].concat(hs[j] || []).map(q).filter(Boolean), b = h.length && ink(h); if (!b) { sp.style.opacity = 0; return; } sp.style.cssText = "left:" + (b.x - 8) + "px;top:" + (b.y - 5) + "px;width:" + (b.w + 16) + "px;height:" + (b.h + 10) + "px;opacity:1"; });
      var tp = q(v.tap); if (tp) { var t = box(tp); rip.style.transform = "translate(" + (ox + (C.tx + (t.x + Math.min(t.w * .5, 120)) * C.s) * fk).toFixed(1) + "px," + ((C.ty + (t.y + t.h * .5) * C.s) * fk).toFixed(1) + "px)"; }
      rip.classList.toggle("pre", !!tp); capt(v.cap || steps[st.i].cap);
    }
    // 박자 넘기기 — 앞 박자에 누를 곳(tap)이 있었으면 파동을 보여 주고 바뀐 화면으로
    function toBeat(n) {
      var was = beat(); st.b = n;
      if (was && was.tap) { rip.classList.remove("on"); void rip.offsetWidth; rip.classList.add("on"); setTimeout(function () { if (S === st && st.b >= n) pose2(); }, 180); } else pose2();
    }
    function pose() {
      if (v2) return pose2();
      var s = steps[st.i], a = st.after; if (sc.set) sc.set(page, st.i, a);
      var f = q(a && s.f2 || s.f); cam(f ? box(f) : { x: 0, y: 0, w: Wd, h: 1 }, (a && s.z2) || s.z || 1);
      var h = q(a && s.hl2 !== undefined ? s.hl2 : s.hl);
      if (h) { var b = box(h); spot.style.cssText = "left:" + (b.x - 6) + "px;top:" + (b.y - 6) + "px;width:" + (b.w + 12) + "px;height:" + (b.h + 12) + "px;opacity:1"; } else spot.style.opacity = 0;
      var tp = q(s.tap);
      if (tp) { var t = box(tp), x = C.tx + (t.x + Math.min(t.w * .5, 150)) * C.s, y = C.ty + (t.y + t.h * .55) * C.s; hand.style.transform = rip.style.transform = "translate(" + x.toFixed(1) + "px," + y.toFixed(1) + "px)"; hand.style.opacity = 1; } else hand.style.opacity = 0;
    }
    function ui() {
      var s = steps[st.i]; $(".hvp-ix").textContent = pad(st.i + 1) + "/" + pad(steps.length) + " · " + s.t; capt(s.cap); fit(); $(".hvp-note").textContent = s.note || sc.note || "";
      [].forEach.call(el.querySelectorAll(".hvp-steps li"), function (li, k) { li.className = k === st.i ? "on" : k < st.i ? "dn" : ""; });
    }
    function bar() {
      var u = el.querySelectorAll(".hvp-sg u");
      for (var k = 0; k < u.length; k++) u[k].style.width = (k < st.i ? 100 : k > st.i ? 0 : Math.min(100, (st.t - starts[k]) / steps[k].d * 100)).toFixed(1) + "%";
      $(".hvp-ck").textContent = mmss(st.t) + " / " + mmss(total);
    }
    function btns() {
      var pp = $("[data-a=pp]"), mu = $("[data-a=mu]");
      pp.innerHTML = ic(st.playing ? "pause" : "play"); pp.setAttribute("aria-label", st.playing ? "일시정지" : "재생");
      mu.innerHTML = ic(st.mute ? "mute" : "vol"); mu.setAttribute("aria-label", st.mute ? "소리 켜기" : "음소거"); mu.setAttribute("aria-pressed", st.mute);
    }
    // 녹음 파일: 화면 시계(st.t)와 같은 자리에서 튼다. 막히거나(자동 재생 차단) 못 받으면 기기 음성·음소거로 바꿔 화면은 계속 나온다.
    function sound() {
      if (!st.au) return; var a = st.au; a.muted = st.mute;
      if (!st.playing || st.t >= total) return a.pause();
      if (Math.abs(a.currentTime * 1000 - st.t) > 250) try { a.currentTime = st.t / 1000; } catch (e) { }
      if (a.paused) { var pr = a.play(); if (pr && pr.catch) pr.catch(function (e) { if (S === st && st.playing && e.name === "NotAllowedError") { st.mute = true; btns(); } }); }
    }
    function lost() { if (S !== st || !st.au) return; var a = st.au; st.au = null; a.pause(); if (st.playing && st.i >= 0) say(steps[st.i].say || steps[st.i].cap); }
    function say(txt) { if (st.au || st.mute || !window.speechSynthesis) return; try { speechSynthesis.cancel(); var u = new SpeechSynthesisUtterance(txt), vo = v2 && herVoice(); u.lang = "ko-KR"; u.rate = 1.05; if (vo) u.voice = vo; speechSynthesis.speak(u); } catch (e) { } }
    function talking() { try { return !st.mute && !!window.speechSynthesis && speechSynthesis.speaking; } catch (e) { return false; } }
    function enter(i) { st.i = i; st.b = 0; st.after = false; st.hold = 0; end.hidden = true; pose(); ui(); sound(); say(steps[i].say || steps[i].cap); }
    function tap() {
      st.after = true; hand.classList.add("dn"); setTimeout(function () { hand.classList.remove("dn"); }, 170);
      rip.classList.remove("on"); void rip.offsetWidth; rip.classList.add("on"); setTimeout(function () { if (S === st && st.after) pose(); }, 150);
    }
    function finish() {
      st.t = total; st.playing = false; sound(); bar(); btns(); hand.style.opacity = 0; spot.style.opacity = 0; var nx = list[n];
      end.innerHTML = '<div class="hvp-ec"><b>STEP ' + pad(n) + " 끝</b><p>" + (sc.end || "") + "</p>" + (nx ? '<button type="button" class="hvp-bt" data-a="nx">다음 · STEP ' + pad(n + 1) + " " + nx.ti + "</button>" : "") + '<button type="button" class="hvp-bt g" data-a="re">다시 보기</button></div>';
      end.hidden = false; end.querySelector("button").focus();
    }
    function play(on) { st.playing = on; try { if (window.speechSynthesis) on ? speechSynthesis.resume() : speechSynthesis.pause(); } catch (e) { } if (st.i >= 0) sound(); btns(); }
    function go(i) { st.t = starts[i]; enter(i); bar(); }
    function tick(now) {
      st.raf = requestAnimationFrame(tick); var dt = Math.min(100, now - st.last); st.last = now; if (!st.playing) return;
      var i = st.i, s = steps[i], e = starts[i] + s.d, nt = st.t + dt, a = st.au;
      if (a && !a.paused) {
        var ct = a.currentTime * 1000; if (ct !== st.at) { st.at = ct; st.stall = 0; } else st.stall += dt;
        if (st.stall > 400 || a.seeking) { if (st.stall < 4000) return; lost(); }          // 소리가 안 나아가면 화면도 기다린다(그동안 다시 맞추면 소리가 처음부터 준비한다). 4초가 넘으면 기기 음성으로 바꾼다
        else if (Math.abs(ct - nt) > 1200) { if (now - st.fix > 1000) { st.fix = now; sound(); } } else if (ct > st.t) nt = ct;   // 화면이 소리를 따라간다(입 모양처럼 어긋나지 않게)
      }
      if (nt >= e && talking() && st.hold < 4000) { st.hold += dt; nt = e - 1; }   // 읽어 주기가 덜 끝났으면 최대 4초 기다린다
      st.t = nt;
      if (s.b) { var n = st.b; while (n + 1 < s.b.length && nt - starts[i] >= s.b[n + 1].at) n++; if (n !== st.b) toBeat(n); }
      if (s.tap && !st.after && nt - starts[i] >= s.d * (s.at || .42)) tap();
      if (nt >= e) { if (i + 1 < steps.length) enter(i + 1); else return finish(); }
      bar();
    }
    el.addEventListener("click", function (ev) {
      var g = ev.target.closest("[data-go]"); if (g) { go(+g.dataset.go); if (!st.playing) play(true); return; }
      var b = ev.target.closest("[data-a]"); if (!b) return; var a = b.dataset.a;
      if (a === "x") close(); else if (a === "pp") { if (st.t >= total) { go(0); play(true); } else play(!st.playing); } else if (a === "re") { go(0); play(true); }
      else if (a === "mu") { st.mute = !st.mute; if (st.mute) quiet(); else if (st.playing && st.i >= 0) say(steps[st.i].say || steps[st.i].cap); sound(); btns(); }   // 녹음을 못 쓰는 기기는 소리를 켠 순간부터 읽어 준다(say는 녹음이 있으면 아무 일도 안 한다)
      else if (a === "fs") { try { var fp = document.fullscreenElement ? document.exitFullscreen() : el.requestFullscreen && el.requestFullscreen(); if (fp && fp.catch) fp.catch(function () { }); } catch (e) { } }   // 거절돼도(끼워 넣은 화면 등) 조용히 넘어간다
      else if (a === "nx") playFn(n + 1);
    });
    // 손가락으로 밀기: 오른쪽 = 같은 영상의 다음 구간, 왼쪽 = 이전 구간(재생 중이면 이어서 재생). 위아래로 움직이거나 짧게 스치면 무시한다.
    var tc = null, mn = $(".hvp-main");
    mn.addEventListener("touchstart", function (ev) { var t = ev.touches[0]; tc = ev.touches.length === 1 && sc && st.i >= 0 && end.hidden ? { x: t.clientX, y: t.clientY } : null; }, { passive: true });
    mn.addEventListener("touchcancel", function () { tc = null; });
    mn.addEventListener("touchend", function (ev) {
      if (!tc) return; var t = ev.changedTouches[0], dx = t.clientX - tc.x, dy = t.clientY - tc.y; tc = null;
      if (Math.abs(dx) < 40 || Math.abs(dx) < Math.abs(dy) * 1.5) return;
      if (dx < 0) go(Math.max(0, st.i - 1)); else if (st.i + 1 < steps.length) go(st.i + 1); else { quiet(); finish(); }
    });
    st.key = function (ev) {
      if (ev.key === "Escape") { if (!document.fullscreenElement) close(); }
      else if (ev.key === "Tab") { var f = [].filter.call(el.querySelectorAll("button"), function (b) { return b.offsetParent; }), a = f[0], z = f[f.length - 1]; if (ev.shiftKey && document.activeElement === a) { ev.preventDefault(); z.focus(); } else if (!ev.shiftKey && document.activeElement === z) { ev.preventDefault(); a.focus(); } }
      else if (!sc) return;
      else if (ev.key === " " && ev.target.tagName !== "BUTTON") { ev.preventDefault(); play(!st.playing); }
      else if (ev.key === "ArrowRight" && st.i + 1 < steps.length) go(st.i + 1); else if (ev.key === "ArrowLeft" && st.i > 0) go(st.i - 1);
    };
    st.rs = function () { layout(); if (sc && st.i >= 0) pose(); };
    addEventListener("keydown", st.key, true); addEventListener("resize", st.rs);
    document.body.appendChild(el); document.documentElement.style.overflow = "hidden"; if (!el.requestFullscreen) $("[data-a=fs]").hidden = true;
    if (v2) frame();
    layout();
    if (!sc) {   // 아직 장면이 없는 편 — 지어낸 화면을 보여 주지 않고 안내만 한다
      $(".hvp-ix").textContent = "준비 중"; $(".hvp-ctl").style.visibility = "hidden"; $(".hvp-side").style.display = "none";
      end.innerHTML = '<div class="hvp-ec"><b>STEP ' + pad(n) + " · " + meta.ti + '</b><p>준비 중이에요. 이 기능의 화면이 확정되면 같은 방식으로 만들어요.</p><button type="button" class="hvp-bt g" data-a="x">닫기</button></div>';
      end.hidden = false; end.querySelector("button").focus(); return;
    }
    if (v2 && window.speechSynthesis) try { speechSynthesis.getVoices(); } catch (e) { }   // 음성 목록은 늦게 채워지는 브라우저가 있어 미리 한 번 부른다
    if (st.au) st.au.onerror = lost, st.au.error && lost();
    st.vis = function () { if (v2 && document.hidden && st.playing) play(false); }; document.addEventListener("visibilitychange", st.vis);
    st.last = performance.now(); enter(0); bar(); play(true); st.raf = requestAnimationFrame(tick); $("[data-a=pp]").focus();
  }
  window.hvScenes = window.hvScenes || {};
  window.hvPlayer = { open: open, close: close };
})();
