/* head-ui.js — 맨 위 줄 정리 · 표시 전용 (2026-12-25)
   ✨ 추천기능 버튼(#recoGuideBtn)은 머리글에서 감춘다. 여는 자리는 도움말 목록 첫 줄(help-ui.js)이고, 눌렀을 때의 기존 동작·내용은 그대로다.
   EN/KR 버튼 자리는 i18n.js가 '참고용' 바로 오른쪽에 만든다. 표시만 바꾸고 자료·산식은 읽지 않는다.
   🤖 AI 비서·▲ 버튼은 위치·모양·동작이 그대로이고, 좁은 화면에서 아래로 읽는 동안만 비켜나 숫자를 가리지 않는다. */
(function () {
  "use strict";
  const b = document.getElementById("recoGuideBtn"), tabs = document.getElementById("tabs"); if (!b || !tabs) return;
  const st = document.createElement("style"); st.id = "headCss"; st.textContent = [
    "header .brand{gap:0 9px}header .brand h1,header .brand .tag,header .brand .monitorInfoLink{white-space:nowrap}",
    ".headrow>.search,.headrow .search input{min-width:0}#langBtn{position:relative}#langBtn::after{content:\"\";position:absolute;inset:-10px -8px}",
    "@media (max-width:389px){header .brand{gap:0 6px}header .brand .monitorInfoLink{font-size:12.5px;letter-spacing:-.03em}header .brand .tag{padding:2px 6px}}",
    "@media (max-width:359px){header .brand{gap:0 5px}header .brand h1{font-size:16px}header .brand .monitorInfoLink{font-size:11.5px;letter-spacing:-.04em}header .brand .tag{font-size:10px;padding:2px 5px}}",
    ".fab{transition:transform .22s,opacity .22s}body.fab-away .fab:not(:focus-visible){transform:translateY(150px);opacity:0;pointer-events:none}@media (prefers-reduced-motion:reduce){.fab{transition:none}}",
    /* 좁은 화면에서 읽기 시작하면 알약이 동그란 아이콘으로 줄어든다 */
    "@media (max-width:1099px){body.fab-mini .fab-ai{width:46px;padding:0;gap:0;justify-content:center;font-size:0}body.fab-mini .fab-ai .fab-ai-ico{font-size:20px}}"
  ].join(""); document.head.appendChild(st);
  b.hidden = true;
  /* 떠 있는 두 버튼: 내리면 비켜나고 올리면 돌아온다. 돌아온 자리가 글·그래프 위면 1.5초 뒤 다시 비켜난다(맨 위에서는 보인다 · 주간 브리핑은 맨 끝에 묻기 단추가 있어 맨 위에서도 비켜난다) */
  const fabs = ["fabAi", "fabTop"].map(i => document.getElementById(i)).filter(Boolean), narrow = window.matchMedia("(max-width:1099px)");
  const away = v => document.body.classList.toggle("fab-away", v);
  const onText = () => fabs.some(f => {
    const q = f.getBoundingClientRect(), seen = new Set(); if (!q.width || q.top >= innerHeight) return false;
    for (let x = q.left + 4; x < q.right; x += 12) for (let y = q.top + 4; y < q.bottom; y += 12) document.elementsFromPoint(x, y).forEach(e => { if (!e.closest(".fab,header,.ai-tip")) seen.add(e); });
    if ([...seen].some(e => e.closest("svg,canvas,img,video,button,summary,a[href],input,select"))) return true;
    const g = document.createRange();
    return [...seen].some(e => [...e.childNodes].some(n => { if (n.nodeType !== 3 || !n.data.trim()) return false; g.selectNodeContents(n); return [...g.getClientRects()].some(t => t.right > q.left && t.left < q.right && t.bottom > q.top && t.top < q.bottom); }));
  });
  const brief = () => { const e = document.querySelector("#wrSec .wb-in"); return !!(e && e.offsetWidth && document.querySelector('#tabs [data-tab="econ"].on,#tabs [data-tab="econ"].active,#tabs [data-tab="econ"][aria-selected="true"]')); };
  let y0 = window.scrollY || 0, rest = 0;
  const settle = () => { clearTimeout(rest); if (narrow.matches) rest = setTimeout(() => { if (!document.body.classList.contains("fab-away") && (y0 >= 80 || brief()) && onText()) away(true); }, 1500); };
  window.addEventListener("scroll", () => {
    const y = Math.max(0, window.scrollY || 0), d = y - y0;
    document.body.classList.toggle("fab-mini", y >= 80);
    if (!narrow.matches || (y < 80 && !brief())) away(false); else if (d > 6) away(true); else if (d < -6) away(false);
    if (Math.abs(d) > 6 || y < 80) y0 = y;
    settle();
  }, { passive: true });
  tabs.addEventListener("click", () => { clearTimeout(rest); away(false); setTimeout(settle, 1200); });
})();
