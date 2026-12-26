/* 도움말 STEP 영상 목록(시안 v2) — 목록만 그린다. 재생 엔진·장면 파일은 카드를 누를 때 처음 받는다(자동재생 없음). */
(function () {
  "use strict";
  var I = function (d) { return '<svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + d + "</svg>"; };
  // t = 재생 시간(장면 파일의 단계 길이 합과 같아야 한다 — check.js가 대조). 아직 안 만든 편은 t 없이 '준비 중'. au = 미리 녹음한 소리 파일(없으면 기기 음성).
  var STEPS = [
    { n: 1, k: "buy", ti: "매수 신호 읽기", de: "신호 읽는 순서", t: 28, au: "hv-s01.mp3?v=1", ic: I('<path d="M4 17l5-5 4 3 7-8"/><path d="M15 7h5v5"/>') },
    { n: 2, k: "sell", ti: "익절·고점 신호", de: "과열·고점 구분하기", t: 59, ic: I('<path d="M4 18l5-9 4 5 3-6 4 10"/><path d="M4 21h16"/>') },
    { n: 3, k: "ai", ti: "AI 비서", de: "말로 물어보기", ic: I('<path d="M5 6h14v10H10l-4 3v-3H5z"/><path d="M9.500 11h.01M12 11h.01M14.500 11h.01"/>') },
    { n: 4, k: "econ", ti: "옵션·경제", de: "시장 분위기·테마", t: 57, ic: I('<path d="M5 20V11M10 20V5M15 20v-7M20 20V8"/>') },
    { n: 5, k: "pro", ti: "전문가 모드·위성", de: "실물경제 원자료", ic: I('<circle cx="12" cy="12" r="3"/><path d="M4 12a8 8 0 0 1 8-8M20 12a8 8 0 0 1-8 8"/>') },
    { n: 6, k: "opex", ti: "네 마녀의 날", de: "만기 주간 흐름", t: 58, ic: I('<rect x="4" y="5" width="16" height="15" rx="2"/><path d="M4 10h16M9 3v4M15 3v4"/>') },
    { n: 7, k: "fav", ti: "관심종목·알림", de: "내 종목 신호 받기", t: 58, ic: I('<path d="M12 4l2.400 5 5.400.700-4 3.800 1 5.400L12 16.300 7.200 18.900l1-5.400-4-3.800 5.400-.700z"/>') }
  ];
  var CSS = ".hvl{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px;margin:0;padding:0;list-style:none}" +
    "@media(min-width:720px){.hvl{grid-template-columns:repeat(3,minmax(0,1fr));gap:12px}}@media(min-width:1080px){.hvl{grid-template-columns:repeat(4,minmax(0,1fr))}}" +
    ".hvl-c{display:block;width:100%;min-width:0;padding:0;border:1px solid var(--hv-line);border-radius:16px;background:var(--surface);color:var(--ink);font:inherit;text-align:left;cursor:pointer;overflow:hidden;-webkit-tap-highlight-color:transparent;transition:border-color .15s,transform .15s}" +
    ".hvl-c:hover{border-color:var(--hv-line2)}.hvl-c:active{transform:scale(.985)}.hvl-c:focus-visible{outline:2px solid #3182f6;outline-offset:2px}" +
    ".hvl-th{position:relative;display:flex;align-items:center;justify-content:center;height:76px;background:var(--hv-t);color:var(--hv-i)}" +
    ".hvl-tm{position:absolute;top:8px;right:8px;padding:2px 7px;border-radius:999px;background:var(--surface);color:var(--muted);font-size:11px;font-weight:600;line-height:1.5;font-variant-numeric:tabular-nums}" +
    ".hvl-pl{position:absolute;right:8px;bottom:8px;width:22px;height:22px;border-radius:50%;background:var(--surface);display:flex;align-items:center;justify-content:center}.hvl-pl svg{width:10px;height:10px;margin-left:1px;fill:#3182f6}" +
    ".hvl-b{display:block;padding:10px 12px 12px;min-width:0}.hvl-n{display:block;font-size:11px;font-weight:700;letter-spacing:.04em;color:var(--muted)}" +
    ".hvl-t{display:block;margin-top:2px;font-size:15px;font-weight:700;line-height:1.35;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}" +
    ".hvl-d{display:block;margin-top:2px;font-size:12.5px;line-height:1.4;color:var(--muted);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}" +
    ".hvl{--hv-line:rgba(0,0,0,.08);--hv-line2:rgba(0,0,0,.2)}html[data-theme=dark] .hvl{--hv-line:rgba(255,255,255,.1);--hv-line2:rgba(255,255,255,.28)}" +
    ".hvl-buy{--hv-t:rgba(34,160,107,.12);--hv-i:#1f9263}.hvl-sell{--hv-t:rgba(240,135,43,.14);--hv-i:#d9741b}.hvl-ai{--hv-t:rgba(124,92,255,.12);--hv-i:#6b4eea}.hvl-econ{--hv-t:rgba(49,130,246,.12);--hv-i:#2a74e0}" +
    ".hvl-pro{--hv-t:rgba(20,160,170,.13);--hv-i:#108b94}.hvl-opex{--hv-t:rgba(225,72,122,.11);--hv-i:#cf3f70}.hvl-fav{--hv-t:rgba(226,170,20,.16);--hv-i:#b98600}" +
    "html[data-theme=dark] .hvl-buy{--hv-i:#4cc38a}html[data-theme=dark] .hvl-sell{--hv-i:#ffa94d}html[data-theme=dark] .hvl-ai{--hv-i:#a594ff}html[data-theme=dark] .hvl-econ{--hv-i:#6ea8ff}html[data-theme=dark] .hvl-pro{--hv-i:#45c9d2}html[data-theme=dark] .hvl-opex{--hv-i:#ff7fa8}html[data-theme=dark] .hvl-fav{--hv-i:#f2c64a}";
  function mmss(s) { return Math.floor(s / 60) + ":" + ("0" + (s % 60)).slice(-2); }
  var BASE = (document.currentScript && document.currentScript.src || "").replace(/[^/]*$/, "");
  var got = {};
  function load(f) { return got[f] || (got[f] = new Promise(function (ok, no) { var s = document.createElement("script"); s.src = BASE + f + "?v=4"; s.onload = ok; s.onerror = function () { delete got[f]; no(new Error(f)); }; document.head.appendChild(s); })); }
  function play(n) {
    // 소리 파일은 누른 그 순간에 받기 시작해야 아이폰에서 소리가 막히지 않는다(자동 재생 아님 · 누르기 전에는 받지 않음)
    var f = STEPS[n - 1].au, au = null; if (f) try { au = new Audio(BASE + f); au.preload = "auto"; au.load(); } catch (e) { au = null; }
    // 엔진 → 그 편의 장면 파일 순서로 받는다. 장면이 아직 없으면 엔진이 '준비 중' 안내만 보여 준다.
    return load("hv-player.js").then(function () { var st = STEPS[n - 1]; return (st.t ? load("hv-s0" + n + ".js") : Promise.resolve()).then(function () { window.hvPlayer.open(n, STEPS, play, au); }); })
      .catch(function () { /* 못 받으면 아무 일도 하지 않는다 — 도움말 본문은 그대로 */ });
  }
  window.hvList = function (el) {
    if (!document.getElementById("hvl-css")) { var s = document.createElement("style"); s.id = "hvl-css"; s.textContent = CSS; document.head.appendChild(s); }
    el.innerHTML = '<ul class="hvl">' + STEPS.map(function (s) {
      var no = "STEP " + ("0" + s.n).slice(-2);
      return '<li><button type="button" class="hvl-c hvl-' + s.k + '" data-hv="' + s.n + '" aria-label="' + no + " " + s.ti + (s.t ? " 재생, " + mmss(s.t) : ", 준비 중") + '">' +
        '<span class="hvl-th">' + s.ic + '<span class="hvl-tm">' + (s.t ? mmss(s.t) : "준비 중") + '</span><span class="hvl-pl"><svg viewBox="0 0 10 10" aria-hidden="true"><path d="M2 1l7 4-7 4z"/></svg></span></span>' +
        '<span class="hvl-b"><span class="hvl-n">' + no + '</span><span class="hvl-t">' + s.ti + '</span><span class="hvl-d">' + s.de + "</span></span></button></li>";
    }).join("") + "</ul>";
    el.addEventListener("click", function (e) { var b = e.target.closest("[data-hv]"); if (b) play(+b.dataset.hv); });
  };
  window.hvList.steps = STEPS;
})();
