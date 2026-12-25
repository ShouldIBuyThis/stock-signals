/* head-ui.js — 맨 위 줄 정리 · 표시 전용 (2026-12-25)
   ✨ 추천기능 버튼을 도움말 탭에서만 보이는 떠 있는 버튼으로 옮긴다. 버튼 자체(#recoGuideBtn)와 눌렀을 때의 기존 동작·내용은 그대로다.
   EN/KR 버튼 자리는 i18n.js가 '참고용' 바로 오른쪽에 만든다. 이 파일을 빼면 예전 머리글로 돌아간다.
   🤖 AI 비서·▲ 버튼은 위치·모양·동작이 그대로이고, 좁은 화면에서 아래로 읽는 동안만 비켜나 숫자를 가리지 않는다. */
(function () {
  "use strict";
  const b = document.getElementById("recoGuideBtn"), tabs = document.getElementById("tabs"); if (!b || !tabs) return;
  const st = document.createElement("style"); st.id = "headCss"; st.textContent = [
    "header .brand{gap:0 9px}header .brand h1,header .brand .tag,header .brand .monitorInfoLink{white-space:nowrap}",
    ".headrow>.search,.headrow .search input{min-width:0}#langBtn{position:relative}#langBtn::after{content:\"\";position:absolute;inset:-10px -8px}",
    "@media (max-width:389px){header .brand{gap:0 6px}header .brand .monitorInfoLink{font-size:12.5px;letter-spacing:-.03em}header .brand .tag{padding:2px 6px}}",
    "@media (max-width:359px){header .brand{gap:0 5px}header .brand h1{font-size:16px}header .brand .monitorInfoLink{font-size:11.5px;letter-spacing:-.04em}header .brand .tag{font-size:10px;padding:2px 5px}}",
    ".reco-fab{position:fixed;left:14px;bottom:18px;z-index:59;display:none;align-items:center;height:42px;padding:0 16px;border:1px solid var(--line);border-radius:999px;background:var(--surface);color:var(--ink);font:inherit;font-size:13.5px;font-weight:600;letter-spacing:-.02em;box-shadow:0 4px 16px rgba(16,24,40,.14);cursor:pointer}",
    "body.on-help .reco-fab{display:inline-flex}.reco-fab:active{transform:scale(.97)}.reco-fab:focus-visible{outline:2px solid #3182f6;outline-offset:2px}",
    ".fab{transition:transform .22s,opacity .22s}body.fab-away .fab:not(:focus-visible){transform:translateY(150px);opacity:0;pointer-events:none}@media (prefers-reduced-motion:reduce){.fab{transition:none}}"
  ].join(""); document.head.appendChild(st);
  b.className = "reco-fab"; document.body.appendChild(b);
  /* 떠 있는 두 버튼: 내리면 비켜나고 올리면 돌아온다. 돌아온 자리가 숫자 위면 3초 뒤 다시 비켜난다(맨 위에서는 항상 보인다) */
  const fabs = ["fabAi", "fabTop"].map(i => document.getElementById(i)).filter(Boolean), narrow = window.matchMedia("(max-width:1099px)");
  const away = v => document.body.classList.toggle("fab-away", v);
  const onNum = () => fabs.some(f => {
    const q = f.getBoundingClientRect(), seen = new Set(); if (!q.width || q.top >= innerHeight) return false;
    for (let x = q.left + 4; x < q.right; x += 12) for (let y = q.top + 4; y < q.bottom; y += 12) document.elementsFromPoint(x, y).forEach(e => { if (!e.closest(".fab,header")) seen.add(e); });
    const g = document.createRange();
    return [...seen].some(e => [...e.childNodes].some(n => { if (n.nodeType !== 3 || !/\d/.test(n.data)) return false; g.selectNodeContents(n); return [...g.getClientRects()].some(t => t.right > q.left && t.left < q.right && t.bottom > q.top && t.top < q.bottom); }));
  });
  let y0 = window.scrollY || 0, rest = 0;
  window.addEventListener("scroll", () => {
    const y = Math.max(0, window.scrollY || 0), d = y - y0; clearTimeout(rest);
    if (!narrow.matches || y < 80) away(false); else if (d > 6) away(true); else if (d < -6) away(false);
    if (Math.abs(d) > 6 || y < 80) y0 = y;
    if (narrow.matches && y >= 80) rest = setTimeout(() => { if (!document.body.classList.contains("fab-away") && onNum()) away(true); }, 3000);
  }, { passive: true });
  tabs.addEventListener("click", () => { clearTimeout(rest); away(false); });
  const sync = () => { const on = tabs.querySelector("button.on"); document.body.classList.toggle("on-help", !!on && on.dataset.tab === "help"); };
  new MutationObserver(sync).observe(tabs, { subtree: true, attributes: true, attributeFilter: ["class"] }); sync();
})();
