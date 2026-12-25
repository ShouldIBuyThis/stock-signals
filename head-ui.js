/* head-ui.js — 맨 위 줄 정리 · 표시 전용 (2026-12-25)
   ✨ 추천기능 버튼을 도움말 탭에서만 보이는 떠 있는 버튼으로 옮긴다. 버튼 자체(#recoGuideBtn)와 눌렀을 때의 기존 동작·내용은 그대로다.
   EN/KR 버튼 자리는 i18n.js가 '참고용' 바로 오른쪽에 만든다. 이 파일을 빼면 예전 머리글로 돌아간다. */
(function () {
  "use strict";
  const b = document.getElementById("recoGuideBtn"), tabs = document.getElementById("tabs"); if (!b || !tabs) return;
  const st = document.createElement("style"); st.id = "headCss"; st.textContent = [
    "header .brand{gap:0 9px}header .brand h1,header .brand .tag,header .brand .monitorInfoLink{white-space:nowrap}",
    ".headrow>.search,.headrow .search input{min-width:0}#langBtn{position:relative}#langBtn::after{content:\"\";position:absolute;inset:-10px -8px}",
    "@media (max-width:389px){header .brand{gap:0 6px}header .brand .monitorInfoLink{font-size:12.5px;letter-spacing:-.03em}header .brand .tag{padding:2px 6px}}",
    "@media (max-width:359px){header .brand{gap:0 5px}header .brand h1{font-size:16px}header .brand .monitorInfoLink{font-size:11.5px;letter-spacing:-.04em}header .brand .tag{font-size:10px;padding:2px 5px}}",
    ".reco-fab{position:fixed;left:14px;bottom:18px;z-index:59;display:none;align-items:center;height:42px;padding:0 16px;border:1px solid var(--line);border-radius:999px;background:var(--surface);color:var(--ink);font:inherit;font-size:13.5px;font-weight:600;letter-spacing:-.02em;box-shadow:0 4px 16px rgba(16,24,40,.14);cursor:pointer}",
    "body.on-help .reco-fab{display:inline-flex}.reco-fab:active{transform:scale(.97)}.reco-fab:focus-visible{outline:2px solid #3182f6;outline-offset:2px}"
  ].join(""); document.head.appendChild(st);
  b.className = "reco-fab"; document.body.appendChild(b);
  const sync = () => { const on = tabs.querySelector("button.on"); document.body.classList.toggle("on-help", !!on && on.dataset.tab === "help"); };
  new MutationObserver(sync).observe(tabs, { subtree: true, attributes: true, attributeFilter: ["class"] }); sync();
})();
