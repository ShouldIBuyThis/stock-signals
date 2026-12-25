/* AI 비서 화면 — 표시 전용(2026-12-25).
   · 답은 모두 사이트에 이미 있는 계산과 그래프(main-ui.js의 __muKit, cart-ui.js의 __cuKit, 기존 비서 함수)를 그대로 꺼내 쓴다.
     점수·승률·가격을 새로 만들지 않고, 산식·순위·원장·보유종목·장바구니를 바꾸지 않는다.
   · 말풍선 문구는 미리 정해 둔 것이라 어떤 요청도 보내지 않는다.
   · Gemini 설명은 사용자가 켜고 직접 물었을 때만 부른다. 키는 중계 서버(cloudflare/ai-worker.mjs)에만 있고 여기에는 없다.
     보내는 것은 질문과 화면에 이미 보이는 종목·시장 자료뿐이고 보유종목·평단·수량·장바구니는 보내지 않는다.
     답의 숫자는 보낸 자료와 하나씩 대조해 없는 숫자가 있으면 버린다. 서버가 없거나 한도를 넘으면 사이트 답변으로 바뀐다.
   · 이 파일을 부르는 줄을 빼면 기존 비서 창으로 돌아간다. */
(function () {
  "use strict";
  const M = window.__muKit, C = window.__cuKit, fab = document.getElementById("fabAi");
  if (!M || !C || !fab) return;
  const K = M.K, T = M.T, N = M.N, E = M.E, L = M.L, dot = M.dot, md = M.md;
  const TIP = "ss-ai-tip", SEEN = "ss-ai-tip-seen", AGAIN = 12 * 3600e3;   /* 같은 메뉴는 12시간에 한 번만 */
  const get = (k, d) => { try { const v = localStorage.getItem(k); return v == null ? d : v; } catch (e) { return d; } }, put = (k, v) => { try { localStorage.setItem(k, v); } catch (e) {} };
  const calm = window.matchMedia("(prefers-reduced-motion: reduce)"), wide = window.matchMedia("(min-width:900px)");
  const AI = { open: false, tk: null, menu: null, pick: null, set: false, old: 0, from: null, bare: 0 };
  const st = t => allStocks().find(s => s.ticker === t) || null, nm = s => (K(0, 1) ? s.ticker : s.name || s.ticker);
  const plain = v => String(v).replace(/[\p{Extended_Pictographic}\uFE0F\u20E3]/gu, "").replace(/\s+/g, " ").trim();

  /* 조사 고르기: 마지막 한글 글자의 받침을 본다(괄호·영문이면 앞의 한글이나 받침 없음으로) */
  const jo = (n, a, b) => { const m = String(n).match(/[가-힣](?=[^가-힣]*$)/), z = /[A-Za-z0-9]\W*$/.test(n) ? (/[LMNR]$/.test(n) ? 1 : 0) : m ? (m[0].charCodeAt(0) - 44032) % 28 : 0; return n + (z ? a : b); };

  /* ── 모양 ── */
  const css = `
.fab-ai{background:#24406e;box-shadow:0 2px 10px rgba(16,24,40,.18);gap:7px;padding:0 17px 0 14px;font-weight:600;letter-spacing:-.02em}
.fab-ai svg{width:20px;height:20px;display:block}html[data-theme="dark"] .fab-ai{background:#2f5597}
.ai-tip{position:fixed;right:14px;bottom:74px;z-index:52;display:flex;align-items:center;max-width:min(300px,calc(100vw - 28px));background:#fff;color:#191f28;border-radius:16px;box-shadow:0 4px 18px rgba(16,24,40,.16);font-size:14px;line-height:1.45;letter-spacing:-.02em;opacity:1;transition:opacity 1s linear}
.ai-tip.up{right:72px}.ai-tip.out{opacity:0}.ai-tip.now{transition:none}
.ai-tip::after{content:"";position:absolute;right:34px;bottom:-6px;width:13px;height:13px;background:inherit;transform:rotate(45deg);border-radius:0 0 3px 0}.ai-tip.up::after{right:14px}
.ai-tip button{background:none;border:0;color:inherit;font:inherit;cursor:pointer}
.ai-tip .go{display:flex;gap:9px;align-items:flex-start;text-align:left;padding:12px 2px 12px 14px;min-height:44px;word-break:keep-all}.ai-tip .go svg{flex:none;width:18px;height:18px;margin-top:1px;color:#3182f6}
.ai-tip .x{flex:none;width:36px;height:44px;color:#8b95a1;font-size:13px}
html[data-theme="dark"] .ai-tip{background:#2b3444;color:var(--ink)}html[data-theme="dark"] .ai-tip .go svg{color:#6aa6ff}
.ai-p{--ai-bg:#fff;--ai-sf:#f7f8fa;--ai-t1:#191f28;--ai-t2:#6b7684;--ai-t3:#8b95a1;--ai-dv:rgba(0,0,0,.07);--ai-bl:#3182f6;--ai-me:#e8f1fd;position:fixed;z-index:55;left:0;right:0;bottom:0;height:min(78dvh,720px);display:flex;flex-direction:column;background:var(--ai-bg);color:var(--ai-t1);border-radius:22px 22px 0 0;box-shadow:0 -6px 30px rgba(16,24,40,.16);font-size:14.5px;line-height:1.6;letter-spacing:-.02em;font-variant-numeric:tabular-nums}
html[data-theme="dark"] .ai-p{--ai-bg:var(--surface);--ai-sf:var(--surface2);--ai-t1:var(--ink);--ai-t2:#a3adbe;--ai-t3:#8490a4;--ai-dv:rgba(255,255,255,.09);--ai-bl:#6aa6ff;--ai-me:#23344f;box-shadow:0 -6px 30px rgba(0,0,0,.5)}
.ai-p[hidden]{display:none}.ai-p button{font:inherit;color:inherit;cursor:pointer;letter-spacing:inherit}
.ai-p>.gr{width:36px;height:4px;border-radius:2px;background:var(--ai-dv);margin:9px auto 0;flex:none}
.ai-h{display:flex;align-items:center;gap:2px;padding:8px 8px 4px 20px;flex:none}.ai-h h2{margin:0 auto 0 0;font-size:18px;font-weight:700;line-height:1.4;color:inherit;outline:none}
.ai-h button{background:none;border:0;min-width:44px;height:44px;border-radius:12px;color:var(--ai-t2);display:grid;place-items:center;font-size:14px;padding:0 8px}.ai-h svg{width:20px;height:20px}
.ai-c{display:flex;gap:6px;padding:2px 20px 10px;flex:none;border-bottom:1px solid var(--ai-dv);flex-wrap:wrap}
.ai-c button{background:var(--ai-sf);border:0;border-radius:10px;padding:8px 11px;font-size:13.5px;color:var(--ai-t2);min-height:38px}.ai-c b{font-weight:600;color:var(--ai-t1);margin-left:5px}.ai-c button[aria-expanded="true"]{box-shadow:inset 0 0 0 1.5px var(--ai-bl)}
.ai-k{flex:none;padding:12px 20px;border-bottom:1px solid var(--ai-dv);max-height:46%;overflow:auto}.ai-k input[type=search]{width:100%;box-sizing:border-box;border:0;border-radius:12px;background:var(--ai-sf);color:var(--ai-t1);font:inherit;font-size:16px;padding:11px 14px;margin:0 0 8px}
.ai-w{display:flex;flex-wrap:wrap;gap:6px}.ai-w button,.ai-ch button{background:var(--ai-sf);border:0;border-radius:12px;padding:9px 13px;font-size:14px;min-height:40px;text-align:left}.ai-w button.on{background:var(--ai-me);color:var(--ai-bl);font-weight:600}
.ai-sw{display:flex;align-items:center;justify-content:space-between;gap:14px;width:100%;background:none;border:0;padding:6px 0;text-align:left;min-height:48px}.ai-sw span{display:block}.ai-sw small{display:block;color:var(--ai-t2);font-size:13px}
.ai-sw i{flex:none;width:48px;height:28px;border-radius:14px;background:#c9cfd8;position:relative;transition:background .15s}.ai-sw i::after{content:"";position:absolute;left:3px;top:3px;width:22px;height:22px;border-radius:50%;background:#fff;transition:transform .15s}.ai-sw[aria-checked="true"] i{background:var(--ai-bl)}.ai-sw[aria-checked="true"] i::after{transform:translateX(20px)}
.ai-l{flex:1;min-height:0;overflow:auto;overscroll-behavior:contain;padding:16px 20px 20px}
.ai-s h3{margin:2px 0 10px;font-size:15px;font-weight:600;color:var(--ai-t1)}.ai-q{display:block;width:100%;text-align:left;background:var(--ai-sf);border:0;border-radius:14px;padding:13px 16px;margin:0 0 8px;font-size:15px;min-height:48px;word-break:keep-all}
.ai-m{display:table;margin:18px 0 12px auto;max-width:86%;background:var(--ai-me);border-radius:16px 16px 4px 16px;padding:9px 14px;word-break:keep-all}
.ai-a{margin:0 0 8px}.ai-a .ai-n{display:flex;align-items:baseline;gap:9px;margin:0 0 4px;flex-wrap:wrap}.ai-a .ai-n b{font-size:26px;font-weight:700;line-height:1.25;letter-spacing:-.03em}.ai-a .ai-n span{color:var(--ai-t2);font-size:14px}
.ai-a .ai-t{margin:0 0 12px;font-size:15.5px;font-weight:600;line-height:1.5;word-break:keep-all}.ai-a .ai-e{margin:10px 0 0;color:var(--ai-t3);font-size:12.5px;line-height:1.55}
.ai-a .mu{background:none;border-radius:0;padding:0;margin:0;color:var(--ai-t1)}.ai-a .cu-s{border:0;padding:0;margin:0;display:block!important}.ai-a .cu-kv b{white-space:normal;overflow-wrap:anywhere}.ai-a .cu-b,.ai-a .cu-i{padding:0;border:0;background:none}
.ai-d{margin:10px 0 0;border-top:1px solid var(--ai-dv)}.ai-d summary{list-style:none;cursor:pointer;padding:12px 0;font-size:14px;color:var(--ai-t2);display:flex;justify-content:space-between;min-height:24px}.ai-d summary::-webkit-details-marker{display:none}.ai-d summary::after{content:"";width:7px;height:7px;border:solid var(--ai-t3);border-width:0 1.5px 1.5px 0;transform:rotate(45deg);margin:6px 4px 0}.ai-d[open] summary::after{transform:rotate(-135deg);margin-top:10px}
.ai-ch{display:flex;flex-wrap:wrap;gap:6px;margin:14px 0 4px}.ai-ch button.go{color:var(--ai-bl);font-weight:600}
.ai-r{list-style:none;margin:0;padding:0}.ai-r li{padding:11px 0;border-top:1px solid var(--ai-dv)}.ai-r li:first-child{border-top:0;padding-top:4px}.ai-r .t{display:flex;justify-content:space-between;gap:10px;align-items:baseline}.ai-r .t b{font-weight:600}.ai-r .t button{background:none;border:0;padding:0;font-weight:600;text-align:left}.ai-r .t span{color:var(--ai-t2);font-size:13.5px;text-align:right}.ai-r p{margin:2px 0 0;color:var(--ai-t2);font-size:13.5px;word-break:keep-all}
.ai-tr{position:relative;height:22px;margin:6px 0 0}.ai-tr::before{content:"";position:absolute;left:0;right:0;top:10px;height:2px;border-radius:1px;background:var(--ai-dv)}.ai-tr u{position:absolute;top:10px;height:2px;background:var(--ai-t3)}.ai-tr i{position:absolute;top:5px;width:12px;height:12px;margin-left:-6px;border-radius:50%;background:var(--ai-t3);box-shadow:0 0 0 2px var(--ai-bg)}.ai-tr i.e{background:var(--ai-bl)}
.ai-lg{display:flex;gap:14px;flex-wrap:wrap;color:var(--ai-t2);font-size:13px;margin:0 0 4px}.ai-lg i{display:inline-block;width:10px;height:10px;border-radius:50%;background:var(--ai-t3);margin-right:5px}.ai-lg i.e{background:var(--ai-bl)}
.ai-5{display:grid;grid-template-columns:repeat(5,1fr);gap:4px;height:46px;margin:8px 0 0;position:relative}.ai-5::before{content:"";position:absolute;left:0;right:0;top:50%;height:1px;background:var(--ai-dv)}.ai-5 i{position:relative}.ai-5 i::before{content:"";position:absolute;left:18%;right:18%;border-radius:3px;height:var(--h);bottom:50%;background:var(--up,#e5484d)}.ai-5 i.d::before{bottom:auto;top:50%;background:var(--down,#3182f6)}.ai-5 i:not(:last-child)::before{opacity:.45}
.ai-dn{display:flex;justify-content:space-between;color:var(--ai-t3);font-size:12px;margin:2px 0 0}
.ai-old .cb{max-width:none;background:none;padding:0;font-size:14.5px;line-height:1.7}.ai-old .cb+.cb{margin-top:10px}.ai-old .cb-bot .adv-card{margin:0}.ai-old td:first-child{white-space:nowrap}
.ai-u{list-style:none;margin:0 0 4px;padding:0}.ai-u li{position:relative;padding:0 0 0 16px;margin:0 0 8px;word-break:keep-all}.ai-u li::before{content:"";position:absolute;left:2px;top:.62em;width:6px;height:6px;border-radius:50%;background:var(--ai-t3)}.ai-u li.good::before{background:#12a150}.ai-u li.bad::before{background:#e5484d}.ai-u li.care::before{background:#e8a100}
.ai-u small{color:var(--ai-t2);font-size:13px;margin-left:6px}.ai-tb{width:100%;border-collapse:collapse;margin:10px 0 0;font-size:14px}.ai-tb th{font-weight:500;color:var(--ai-t2);font-size:13px;text-align:right;padding:6px 0}.ai-tb td{border-top:1px solid var(--ai-dv);padding:9px 0;text-align:right}.ai-tb th:first-child,.ai-tb td:first-child{text-align:left}.ai-tb td+td,.ai-tb th+th{padding-left:10px}
.ai-x{border-top:1px solid var(--ai-dv);margin:14px 0 0;padding:12px 0 0}.ai-x>h4{margin:0 0 8px;font-size:13.5px;font-weight:600;color:var(--ai-t2)}.ai-no{margin:0 0 10px;color:var(--ai-t2);font-size:13.5px;word-break:keep-all}.ai-few{margin:8px 0 0;color:var(--ai-t2);font-size:13px;line-height:1.55;word-break:keep-all}.ai-wt{color:var(--ai-t2)}.ai-wt::after{content:"";display:inline-block;width:14px;height:14px;margin-left:8px;vertical-align:-2px;border-radius:50%;border:2px solid var(--ai-dv);border-top-color:var(--ai-bl);animation:aiSpin .8s linear infinite}@keyframes aiSpin{to{transform:rotate(1turn)}}
.ai-ok{background:var(--ai-sf);border-radius:16px;padding:16px;margin:0 0 8px}.ai-ok b{font-size:15.5px}.ai-ok p{margin:6px 0 0;color:var(--ai-t2);font-size:13.5px;word-break:keep-all}.ai-ok .ai-w{margin:12px 0 0}.ai-ok .ai-w button{background:var(--ai-bg)}.ai-ok .ai-w button.on{background:var(--ai-bl);color:#fff}
.ai-f{flex:none;display:flex;gap:8px;padding:10px 16px calc(10px + env(safe-area-inset-bottom));border-top:1px solid var(--ai-dv)}.ai-f input{flex:1;min-width:0;border:0;border-radius:14px;background:var(--ai-sf);color:var(--ai-t1);font:inherit;font-size:16px;padding:12px 15px}.ai-f button{flex:none;width:48px;border:0;border-radius:14px;background:#24406e;color:#fff;display:grid;place-items:center}html[data-theme="dark"] .ai-f button{background:#2f5597}.ai-f svg{width:20px;height:20px}
.ai-p .ai-h h2:focus-visible{outline:none}.ai-p :focus-visible,.ai-tip :focus-visible{outline:2px solid var(--ai-bl,#3182f6);outline-offset:2px}
@media (min-width:900px){.ai-p{left:auto;right:16px;top:84px;bottom:16px;width:410px;height:auto;border-radius:22px;box-shadow:0 8px 34px rgba(16,24,40,.18)}.ai-p>.gr{display:none}.ai-h{padding-top:14px}body.ai-on .fab-top{right:440px;bottom:18px}body.ai-on .fab-ai{visibility:hidden}}
@media (min-width:640px) and (max-width:899px){.ai-p{left:calc(50% - 310px);right:calc(50% - 310px)}}
@media (max-width:899px){body.ai-on .fab{visibility:hidden}}
@media (prefers-reduced-motion:reduce){.ai-tip,.ai-sw i,.ai-sw i::after{transition:none}.ai-wt::after{animation:none}}`;
  const se = document.createElement("style"); se.id = "aiCss"; se.textContent = css; document.head.appendChild(se);
  const svg = d => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
  const IC = { ai: svg('<path d="M20 11.5a7.5 7.5 0 0 1-7.5 7.5H9l-4 2.5V17a7.5 7.5 0 0 1 7.5-13 7.5 7.5 0 0 1 7.5 7.5z"/><path d="M9.5 14v-3M12.5 14V9M15.5 14v-1.5"/>'), x: svg('<path d="M6 6l12 12M18 6L6 18"/>'), set: svg('<path d="M4 7h9M17 7h3M4 17h3M11 17h9"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="17" r="2"/>'), up: svg('<path d="M12 19V5M6 11l6-6 6 6"/>') };

  /* ── 지금 보고 있는 메뉴 ── */
  const MENU = {
    sig: ["시그널 브리핑", "Signal briefing"], flow: ["테마 흐름", "Theme flow"], all: ["전체순위", "Ranking"], econ: ["옵션·경제", "Options·Macro"],
    cart: ["장바구니", "Cart"], ern: ["실적", "Earnings"], peak: ["고점판독기", "Peak reader"], help: ["도움말", "Help"]
  };
  const ASK = {   /* 메뉴별 대표 질문 + 이어서 볼 질문(모두 실제 있는 기능) */
    sig: ["cross", "why", "flow", "market"], flow: ["flow", "econ", "market", "cross"], all: ["why", "rec", "lv", "day"], econ: ["econ", "flow", "eco", "market"],
    cart: ["plan", "rec", "id", "tech"], ern: ["ern", "why", "rec", "lv"], peak: ["peak", "tech", "day", "lv"], help: ["help", "cross", "market", "peak"]
  };
  const Qs = {
    cross: ["오늘 겹친 신호의 의미는?", "What do today's overlapping signals mean?"],
    why: ["이 종목은 왜 강한매수가 발생했나요?", "Why did this stock get a Strong Buy?", 1],
    econ: ["실물경제와 주가가 엇갈리는 테마는?", "Which themes diverge between the economy and price?"],
    flow: ["최근 테마 흐름은 어떻게 변화했나요?", "How has theme flow changed recently?"],
    plan: ["선택 종목의 진입선과 손절선 산정 근거는?", "What are the entry and stop lines based on?", 1],
    ern: ["실적과 현재 주가 흐름이 일치하나요?", "Do earnings and the price trend agree?", 1],
    peak: ["현재 과열 신호는 무엇인가요?", "What overheating signals are on now?"],
    help: ["놓치기 쉬운 추천 기능은 무엇인가요?", "Which useful features are easy to miss?"],
    rec: ["이 종목은 신호 뒤 얼마나 올랐나요?", "How often did it rise after a signal?", 1],
    lv: ["지지·저항 가격은 어디인가요?", "Where are support and resistance?", 1],
    day: ["캔들과 볼린저밴드는 어떤 모양인가요?", "What do the candles and bands look like?", 1],
    id: ["장중 신호와 VWAP은 어떤가요?", "How do the intraday signal and VWAP look?", 1],
    tech: ["주의할 위험 신호가 있나요?", "Are there risk signals to watch?", 1],
    eco: ["이 종목 테마의 옵션·경제 순위는?", "How does its theme rank in options and macro?", 1],
    market: ["오늘 시장 상황은 어떤가요?", "How is the market today?"]
  };
  const TIPS = { rec: ["거래일별 오른 비율도 물어볼 수 있어요", "You can ask about results by day"], id: ["장중 신호도 물어볼 수 있어요", "You can ask about intraday signals"], tech: ["위험 신호도 물어볼 수 있어요", "You can ask about risk signals"] };   /* 짧은 안내 = 1초 */
  function menuNow() {
    if (document.body.classList.contains("cu-on")) return C.CU.menu === "ern" ? "ern" : "cart";
    try { if (PR_OPEN && !holdPanel.classList.contains("hidden")) return "peak"; } catch (e) {}
    return { theme: "sig", all: "all", econ: "econ", help: "help" }[state.tab] || "sig";
  }
  const stockNow = () => AI.force || (document.body.classList.contains("cu-on") && C.CU.tk) || AI.tk || (typeof _advTk !== "undefined" && _advTk) || null;
  /* 누른 종목을 기억한다(화면 안에서만 · 저장하지 않음) */
  document.addEventListener("click", e => {
    const t = e.target.closest && e.target.closest("[data-rankgoto],[data-goto],[data-cu-t],.mu-stk[data-t],[data-tk]"); if (!t || t.closest(".ai-p,.ai-tip")) return;
    const k = t.dataset.rankgoto || t.dataset.goto || t.dataset.cuT || t.dataset.t || t.dataset.tk; if (k && st(k)) { AI.tk = k; AI.force = null; if (AI.open) bar(); }
  }, true);

  /* ══ 말풍선 — 정해진 문구만 · 요청 없음 ══ */
  let tip = null, tm = 0, wait = 0, busy = 0;
  const tipOn = () => get(TIP, "1") !== "0", seen = () => { try { return JSON.parse(get(SEEN, "{}")) || {}; } catch (e) { return {}; } };
  function tipOff(now) { clearTimeout(tm); if (!tip) return; const n = tip; tip = null; if (now || calm.matches) { n.remove(); return; } n.classList.add("out"); setTimeout(() => n.remove(), 1000); }
  function tipShow(key, txt, short, ask) {
    tipOff(true); const top = document.getElementById("fabTop"), up = top && top.offsetWidth && getComputedStyle(top).display !== "none";
    tip = document.createElement("div"); tip.className = "ai-tip" + (up ? " up" : ""); tip.setAttribute("role", "status"); tip.setAttribute("data-noi18n", "");
    tip.innerHTML = `<button type="button" class="go">${IC.ai}<span>${E(txt)}</span></button><button type="button" class="x" aria-label="${E(K("추천 닫기", "Close suggestion"))}">✕</button>`;
    const n = tip, hold = short ? 1000 : 3000, run = ms => { clearTimeout(tm); tm = setTimeout(() => { if (tip === n) tipOff(); }, calm.matches ? Math.max(ms, 6000) : ms); };   /* 움직임 줄이기를 켠 사용자는 흐려지지 않는 대신 6초 동안 보여 준다 */
    const stay = () => clearTimeout(tm);
    n.addEventListener("pointerenter", stay); n.addEventListener("pointerdown", stay); n.addEventListener("focusin", stay);
    n.addEventListener("pointerleave", e => { if (e.pointerType === "mouse") run(1200); });
    n.querySelector(".x").onclick = e => { e.stopPropagation(); tipOff(true); };
    n.querySelector(".go").onclick = () => { tipOff(true); open(); if (ask) question(ask); };
    document.body.appendChild(n); run(hold);
    if (key) { const o = seen(); o[key] = Date.now(); put(SEEN, JSON.stringify(o)); }
  }
  const typing = () => { const a = document.activeElement; return !!(a && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName)); };
  function hint(key, tries) {
    clearTimeout(wait); tipOff(true); if (!tipOn() || AI.open) return;
    wait = setTimeout(() => {
      if (!tipOn() || AI.open) return;
      if (document.body.classList.contains("fab-away")) return;
      if (typing() || Date.now() - busy < 900 || document.hidden || modal.classList.contains("on")) { if ((tries || 0) < 5) hint(key, (tries || 0) + 1); return; }
      const k = typeof key === "function" ? key() : key; if (!k || Date.now() - (seen()[k] || 0) < AGAIN) return;
      if (TIPS[k]) tipShow(k, K(TIPS[k][0], TIPS[k][1]), true, k); else { const q = ASK[k] && Qs[ASK[k][0]]; if (q) tipShow(k, K(q[0], q[1]), false, ASK[k][0]); }
    }, tries ? 900 : 550);
  }
  ["wheel", "touchmove"].forEach(v => window.addEventListener(v, e => { if (e.target.closest && e.target.closest(".ai-tip")) return; busy = Date.now(); if (tip) tipOff(); }, { passive: true }));
  document.addEventListener("input", () => { busy = Date.now(); if (tip) tipOff(true); }, true);
  document.addEventListener("click", e => {
    const q = v => e.target.closest && e.target.closest(v); if (q(".ai-p,.ai-tip,#fabAi")) return; let b;
    if (q("#tabs [data-tab], #sheetTabs [data-tab], .sheet-btn[data-tab], #btnCart")) hint(menuNow);
    else if (q("[data-peakreader]")) hint(() => (menuNow() === "peak" ? "peak" : null));
    else if ((b = q("[data-cu-m]"))) { const k = b.dataset.cuM; hint(() => (C.CU.menu !== k ? null : k === "ern" || TIPS[k] ? k : null)); }
    else if (q(".tfx")) hint("flow");
  });

  /* ══ 대화 화면 ══ */
  const P = document.createElement("section"); P.className = "ai-p"; P.id = "aiPanel"; P.hidden = true; P.setAttribute("role", "dialog"); P.setAttribute("aria-label", K("AI 비서", "AI assistant"));
  P.innerHTML = `<div class="gr"></div><div class="ai-h"><h2 tabindex="-1" data-noi18n>${K("AI 비서", "AI assistant")}</h2><button type="button" data-ai-new data-noi18n>${K("새 대화", "New chat")}</button><button type="button" data-ai-set aria-expanded="false" aria-label="${E(K("설정", "Settings"))}">${IC.set}</button><button type="button" data-ai-x aria-label="${E(K("닫기", "Close"))}">${IC.x}</button></div><div class="ai-c" data-noi18n></div><div class="ai-k" hidden></div><div class="ai-l" aria-live="polite"></div><form class="ai-f"><input type="text" maxlength="200" autocomplete="off" enterkeyhint="send" placeholder="${E(K("궁금한 점을 적어 주세요", "Ask a question"))}" aria-label="${E(K("질문 입력", "Question"))}"><button aria-label="${E(K("보내기", "Send"))}">${IC.up}</button></form>`;
  document.body.appendChild(P);
  const $ = s => P.querySelector(s), logEl = $(".ai-l"), pk = $(".ai-k");
  function bar() {
    const s = st(stockNow()), m = MENU[AI.menu] || MENU.sig, b = (k, a, v) => `<button type="button" data-ai-pick="${k}" aria-expanded="${AI.pick === k}">${a}<b>${v}</b></button>`;
    $(".ai-c").innerHTML = b("m", K("메뉴", "Menu"), K(m[0], m[1])) + b("s", K("종목", "Stock"), s ? E(nm(s)) : K("선택 안 함", "none"));
  }
  function picker() {
    pk.hidden = !AI.pick && !AI.set; if (pk.hidden) { pk.innerHTML = ""; return; }
    if (AI.set) { const on = tipOn(); pk.innerHTML = `<button type="button" class="ai-sw" role="switch" aria-checked="${on}" data-ai-tip data-noi18n><span>${K("예상 질문 자동추천", "Suggested questions")}<small>${K("메뉴를 바꾸면 버튼 위에 질문을 하나 보여줘요", "Shows one question above the button when you change menus")}</small></span><i></i></button>${GM.st || GM.off() ? `<button type="button" class="ai-sw" role="switch" aria-checked="${GM.agreed()}" data-ai-gm data-noi18n><span>${K("AI 설명(Gemini)", "AI answers (Gemini)")}<small>${K("직접 물었을 때만 질문과 종목·시장 자료를 구글로 보내요. 보유 정보는 보내지 않아요", "Sends your question and market data to Google only when you ask. Holdings are never sent")}</small></span><i></i></button>` : ""}<button type="button" class="ai-sw" data-ai-old data-noi18n><span>${K("예전 입력 화면으로 보기", "Open the older form view")}<small>${K("평단 평가·매매 시점을 칸에 넣어 확인해요", "Fill in a form for average price and timing")}</small></span></button>`; return; }
    if (AI.pick === "m") { pk.innerHTML = `<div class="ai-w" data-noi18n>${Object.keys(MENU).map(k => `<button type="button" class="${k === AI.menu ? "on" : ""}" data-ai-menu="${k}">${K(MENU[k][0], MENU[k][1])}</button>`).join("")}</div>`; return; }
    pk.innerHTML = `<input type="search" autocomplete="off" placeholder="${E(K("종목 이름이나 코드", "Name or ticker"))}" aria-label="${E(K("종목 찾기", "Find a stock"))}"><div class="ai-w"></div>`; found("");
  }
  /* 찾기 규칙은 기존 비서의 종목 찾기와 같은 함수 */
  function found(q) { const w = pk.querySelector(".ai-w"); if (w) w.innerHTML = tickerSearchMatches(q).map(s => `<button type="button" class="${s.ticker === stockNow() ? "on" : ""}" data-ai-tk="${E(s.ticker)}"><span>${E(s.name || s.ticker)}</span></button>`).join("") || `<span data-noi18n>${K("찾는 종목이 없어요", "No match")}</span>`; }
  const qBtn = (k, c) => `<button type="button" class="${c || ""}" data-ai-q="${k}" data-noi18n>${K(Qs[k][0], Qs[k][1])}</button>`;
  function start() {
    logEl.innerHTML = `<div class="ai-s"><h3 data-noi18n>${K("이런 걸 물어볼 수 있어요", "You can ask")}</h3>${ASK[AI.menu].map(k => qBtn(k, "ai-q")).join("")}<details class="ai-d"><summary data-noi18n>${K("평단 평가·매매 시점·다른 질문", "Average price, timing and more")}</summary><div class="ai-ch" style="margin-top:0">${oldChips(chatRootChips().slice(0, 5))}</div></details></div>`; logEl.scrollTop = 0;
  }
  function open() {
    if (!AI.open) { AI.open = true; AI.from = document.activeElement; tipOff(true); clearTimeout(wait); P.hidden = false; document.body.classList.add("ai-on"); }
    const m = menuNow(); if (m !== AI.menu || !logEl.firstChild) { AI.menu = m; if (!logEl.querySelector(".ai-m")) start(); }
    AI.pick = null; AI.set = false; bar(); picker(); place(); $("h2").focus({ preventScroll: true }); GM.check();
  }
  const place = () => { if (!AI.open) return; const h = document.querySelector("header"); P.style.top = wide.matches ? Math.max(16, (h ? h.getBoundingClientRect().bottom : 0) + 12) + "px" : ""; };
  window.addEventListener("scroll", place, { passive: true });
  function close() { if (!AI.open) return; AI.open = false; P.hidden = true; document.body.classList.remove("ai-on"); P.style.bottom = P.style.height = ""; const f = AI.from; if (f && f.isConnected && f.focus) f.focus({ preventScroll: true }); else fab.focus({ preventScroll: true }); }

  /* ── 답 하나 = 핵심 숫자 · 한 줄 요약 · 그래프 · 접힌 근거 · 기준일 · 이동 ── */
  function block(o) {
    if (AI.bare) return `<div class="ai-a">${o.n ? `<p class="ai-n"><b data-noi18n>${o.n[0]}</b><span data-noi18n>${o.n[1] || ""}</span></p>` : ""}${o.v ? "" : `<p class="ai-t">${o.s}</p>`}${o.v || ""}${o.d ? `<details class="ai-d"><summary data-noi18n>${o.dt || K("근거 자세히", "Details")}</summary><div>${o.d}</div></details>` : ""}</div>`;
    return `<div class="ai-a">${o.n ? `<p class="ai-n"><b data-noi18n>${o.n[0]}</b><span data-noi18n>${o.n[1] || ""}</span></p>` : ""}<p class="ai-t">${o.s}</p>${o.v || ""}${o.d ? `<details class="ai-d"><summary data-noi18n>${o.dt || K("근거 자세히", "Details")}</summary><div>${o.d}</div></details>` : ""}${o.f ? `<p class="ai-e" data-noi18n>${o.f}</p>` : ""}<div class="ai-ch">${(o.go || []).map(g => `<button type="button" class="go" data-ai-go="${g[0]}" data-noi18n>${g[1]}</button>`).join("")}${(o.nx || []).map(k => qBtn(k)).join("")}</div></div>`;
  }
  function push(q, fn) {
    if (!logEl.querySelector(".ai-m")) logEl.innerHTML = "";
    const m = document.createElement("div"); m.className = "ai-m"; m.innerHTML = `<span data-noi18n>${E(q)}</span>`; const a = document.createElement("div"); a.className = "ai-o"; logEl.append(m, a);
    a._fn = again(a, () => fn(a)); a._fn(); logEl.scrollTop = m.offsetTop - logEl.offsetTop - 8; return a;
  }
  const again = (a, fn) => () => { let h; try { h = fn(); } catch (e) { if (window.console) console.error("ai-ui", e); h = block({ s: T("이 내용은 지금 표시하지 못했어요.", "This could not be shown right now.") }); } const op = [].map.call(a.querySelectorAll("details"), d => d.open); a.innerHTML = h; [].forEach.call(a.querySelectorAll("details"), (d, i) => { if (op[i]) d.open = true; }); C.draw(a); };
  /* 장바구니 메뉴 내용을 그대로 담는 틀 — 그래프 함수가 이 구조를 읽는다 */
  const body = (s, k, h) => `<div class="mu cu"><div class="cu-s on" data-t="${E(s.ticker)}"><div class="cu-i on" data-k="${k}"><div class="cu-b">${h == null ? C.BD[k](s, C.row(s)) : h}</div></div></div></div>`;
  const asof = s => K(`${md(s.last_date)} 종가 기준`, `As of ${md(s.last_date)} close`), goCard = s => ["card:" + s.ticker, K("전체순위 카드 보기", "Open its ranking card")];
  const need = k => () => block({ s: T("어느 종목이 궁금하세요?", "Which stock?"), v: `<div class="ai-w">${tickerSearchMatches("").slice(0, 6).map(s => `<button type="button" data-ai-tk="${E(s.ticker)}" data-q="${k}"><span>${E(s.name || s.ticker)}</span></button>`).join("")}<button type="button" data-ai-pick="s" data-q="${k}" data-noi18n>${K("직접 찾기", "Search")}</button></div>` });

  const ANS = {
    cross() {
      const A = allStocks().filter(s => !s._benchmark && !/\.HK$/.test(s.ticker)).map(s => [s, C.row(s)]).filter(q => q[1]), on = A.filter(q => ["ok", "sig"].includes(M.xState(q[1].S))), one = A.filter(q => ["today", "candle", "both"].includes(M.xState(q[1].S))), cl = A.filter(q => M.xState(q[1].S) === "clash");
      const li = q => { const t = M.xLab(q[1].S); return `<li><div class="t"><button type="button" data-ai-go="card:${E(q[0].ticker)}"><span>${E(q[0].name || q[0].ticker)}</span></button><span data-noi18n>${t[1]}</span></div><p data-noi18n>${t[2] || ""}</p></li>`; };
      return block({ n: [on.length + K("종목", ""), K(`교차 충족 · ${A.length}종목 중`, `confirmed, of ${A.length} stocks`)], s: T("최근 3거래일 안에 켜진 매수 신호에, 오늘 뜬 오늘의 신호나 캔들 신호가 겹쳤다는 뜻이에요.", "A buy signal from the last 3 trading days is joined by today's signal or a candle signal."),
        v: on.length ? `<ul class="ai-r">${on.slice(0, 5).map(li).join("")}</ul>` : "", d: `<ul class="ai-r"><li><div class="t"><b data-noi18n>${K("오늘 조건만 있고 최근 매수 신호는 없는 종목", "Today's condition only, no recent buy signal")}</b><span data-noi18n>${one.length}${K("종목", "")}</span></div></li><li><div class="t"><b data-noi18n>${K("상승·하락이 부딪친 종목", "Up and down conflict")}</b><span data-noi18n>${cl.length}${K("종목", "")}</span></div></li></ul><p class="ai-e" data-noi18n>${K("오늘의 신호와 캔들 신호가 같은 것이면 한 번만 세요.", "If today's signal and the candle signal are the same one, it counts once.")}</p>`,
        f: K("교차 충족은 상승 확률이 아니에요. 겹친 조합의 적중률은 아직 따로 검증하지 않았어요.", "This is not a probability of rising. The combination's hit rate has not been validated."), go: [["tab:theme", K("시그널 브리핑 보기", "Open signal briefing")]], nx: ["why", "market"] });
    },
    why(s) {
      const x = C.row(s), g = s.sig || {}, is = !s.earnings_hold && g.grade >= 5, R = plain(String(g.line || "").replace(/^\[[^\]]*\]\s*/, "")).split(" · ").filter(Boolean), nb = !!(x && x.on && C.topKey(x));
      return block({ s: s.earnings_hold ? T("실적 발표 영향으로 등급을 보류한 종목이에요.", "Its grade is on hold around earnings.") : is ? T(`${E(jo(nm(s), "은", "는"))} ${g.type === "반등" ? "내린 뒤 되돌아오는" : "오르는 흐름의"} 조건이 맞아 강한매수예요.`, `${E(nm(s))} meets the ${g.type === "반등" ? "rebound" : "uptrend"} conditions for a Strong Buy.`) : T(`지금은 강한매수가 아니에요. 현재 등급은 ‘${E((GRADES || {})[g.grade] || "확인 전")}’이에요.`, `It is not a Strong Buy now.`),
        v: `<div class="mu cu"><div class="cu-s on" data-t="${E(s.ticker)}">${x ? M.tlHtml(x) : ""}<p class="cu-sg">${C.sigLine(s, x)}</p>${x ? C.xl(x) : ""}${C.quick(s, x)}</div></div>`, dt: K("판정 근거 자세히", "Why, in detail"),
        d: `${R.length ? `<ul class="ai-r">${R.map(t => `<li><span>${E(t)}</span></li>`).join("")}</ul>` : ""}${body(s, "sig")}`, f: asof(s), go: [goCard(s)], nx: nb ? ["rec", "lv"] : ["lv", "day"] });
    },
    rec(s) {
      const R = M.recOf(s), x = C.row(s), ks = ["strong", "strict", "multi"].filter(k => R && R[k] && R[k].signals), k = C.recKey(x) && ks.includes(C.recKey(x)) ? C.recKey(x) : ks[0];
      if (!k) return block({ s: T("이 종목은 아직 신호 기록이 없어요.", "No signal record for this stock yet."), f: K("전체 종목의 적중률은 이 종목의 성적이 아니라서 대신 쓰지 않아요.", "All-stock hit rates are not shown in its place."), nx: ["why", "lv"] });
      const r = R[k], h = r[5] || r["5"], ok = h && h.n && has(h.rate);
      return block({ n: ok ? [`${Math.round(h.rate)}%`, K(`5거래일 뒤 오른 비율 · ${h.n}건`, `rose after 5 days · ${h.n} cases`)] : null, s: T(`${E(nm(s))} — ${L(k)} 뒤 기록이에요.${ok && h.n < 30 ? ` ${h.n < 15 ? "사례가 적어 믿기 어려워요." : "사례가 적어 참고만 하세요."}` : ""}`, `${E(nm(s))} after ${L(k)}.${ok && h.n < 30 ? " Few cases, so treat it as a reference." : ""}`),
        v: body(s, "rec", `<div class="cu-g" data-g="rec" data-k="${k}"></div>`), d: body(s, "rec"), f: K("과거 기록이고 앞으로의 확률이 아니에요. ", "Past record, not a forecast. ") + asof(s), go: [goCard(s)], nx: ["why", "lv"] });
    },
    lv(s) {
      const V = C.lv(s), gp = v => (v == null ? "–" : `${V.f(v)} (${V.gap(v) >= 0 ? "+" : ""}${V.gap(v)}%)`);
      return block({ n: [V.f(s.price), K("현재가", "price")], s: T(`지지 ${gp(V.sup1)} · 저항 ${V.res1 == null ? "없음(20일 고점 위)" : gp(V.res1)}`, `Support ${gp(V.sup1)} · resistance ${V.res1 == null ? "none (above 20-day high)" : gp(V.res1)}`), v: body(s, "lv", `<div class="cu-g tall" data-g="lv"></div>`), d: body(s, "lv"), f: K("지지·저항은 최근 20·60거래일의 저점과 고점이에요. ", "Lows and highs of the last 20/60 trading days. ") + asof(s), go: [goCard(s)], nx: ["plan", "rec"] });
    },
    plan(s) {
      const V = C.lv(s);
      return block({ s: T("추천 진입가·손절가는 만들지 않아요. 최근 저점과 고점을 기준으로 직접 넣은 가격만 계산해요.", "No recommended entry or stop is produced. It calculates only the prices you enter, using recent lows and highs as reference."),
        v: body(s, "plan", C.BD.plan(s, C.row(s)).replace(/^\s*<p class="cu-p"[^>]*>.*?<\/p>/, "")), dt: K("기준이 되는 가격", "Reference prices"), d: body(s, "lv", `<table class="cu-t" data-noi18n>${[[K("저항 · 20일 고점", "Resistance · 20d high"), V.res1], [K("현재가", "Price"), s.price], [K("20일선", "20-day average"), V.ma20], [K("지지 · 20일 저점", "Support · 20d low"), V.sup1], [K("지지 · 60일 저점", "Support · 60d low"), V.sup2]].filter(q => q[1] != null).map(q => `<tr><th>${q[0]}</th><td>${V.f(q[1])}</td></tr>`).join("")}</table>`), f: asof(s), go: [["cart", K("장바구니 열기", "Open cart")]], nx: ["lv", "rec"] });
    },
    ern(s) {
      const c = [5, 20].map(n => { const D = (s.ohlc60 || []).filter(r => r && has(r[4])); return D.length > n ? (D[D.length - 1][4] / D[D.length - 1 - n][4] - 1) * 100 : null; }), f = v => (v == null ? "–" : (v >= 0 ? "+" : "") + v.toFixed(1) + "%");
      return block({ n: [f(c[1]), K("최근 20거래일 주가", "price, last 20 days")], s: T("매출·영업이익·EPS는 확인되지 않아서 일치하는지 판단할 수 없어요.", "Revenue, operating profit and EPS are not available here, so agreement cannot be judged."), v: body(s, "ern", C.BD.ern(s).replace(/<p class="mu-line" data-noi18n>[^<]*<\/p>\s*$/, "")), f: K(`최근 5거래일 ${f(c[0])} · 종가끼리 비교 · `, `Last 5 days ${f(c[0])} · close to close · `) + asof(s), go: [goCard(s)], nx: ["why", "lv"] });
    },
    day(s) { const q = C.shape(s); return block({ s: q ? `<span>${C.shTx(q)}</span>` : T("캔들 모양을 읽을 자료가 부족해요.", "Not enough data to read the candle."), v: body(s, "day", C.BD.day(s, C.row(s)).replace(/<p class="cu-p"><b>.*?<\/b> /, '<p class="cu-p">')), f: asof(s), go: [goCard(s)], nx: ["lv", "tech"] }); },
    id(s, a) {
      const I = M.intraday(s); if (!I && !C.CU.idErr.get(s.ticker)) { const p = C.idLoad(s); if (p && p.then) p.then(() => { if (a.isConnected) a._fn(); }); return block({ s: T("장중 자료를 불러오는 중이에요.", "Loading intraday data…") }); }
      if (!I && C.CU.idErr.get(s.ticker) === "…") return block({ s: T("장중 자료를 불러오는 중이에요.", "Loading intraday data…") });
      const g = I && I.sig; return block({ n: g ? [(+g.hit).toFixed(1) + "%", K("마지막 장중 신호의 검증 적중률", "validated hit rate of the last signal")] : null, s: !I ? T("장중 자료를 받지 못했어요.", "Could not load intraday data.") : g ? T("적중률 55% 이상인 장중 신호가 있어요.", "An intraday signal with a 55%+ hit rate is on.") : T("적중률 55% 이상인 장중 신호는 없어요.", "No intraday signal at 55%+."), v: body(s, "id"), go: [goCard(s)], nx: ["lv", "why"] });
    },
    tech(s) { const r = C.risks(s, C.row(s)); return block({ n: [r.length + K("개", ""), K("켜진 주의 표시", "cautions on")], s: r.length ? `<span>${r.slice(0, 2).map(q => q[1]).join(" · ")}</span>` : T("지금 켜진 위험 신호는 없어요.", "No risk signal is on."), d: body(s, "tech"), f: asof(s), go: [goCard(s)], nx: ["day", "lv"] }); },
    eco(s, a) { a.dataset.w = "eco"; const l = C.CU.eco && C.CU.cross ? C.links(s)[0] : null, h = l && (((C.CU.eco.heat[l.mk] || {}).rows) || []).find(r => r.key === l.key), c = h && h.cells, rk = v => (v && v.r ? K(`${v.r}위/${v.n}`, `#${v.r}/${v.n}`) : K("자료 없음", "no data"));
      return block({ n: h ? [rk(c.econ), K("실물경제 순위", "economy rank")] : null, s: h ? `${N(l.name)} ${T(`— 주가 흐름 ${rk(c.tech)} · 옵션 ${rk(c.opt)}`, `— price trend ${rk(c.tech)} · options ${rk(c.opt)}`)}` : `<span>${E(s.category || "–")}</span>`, v: body(s, "eco"), f: asof(s), nx: ["econ", "why"] }); },
    econ(a) {
      const D = C.CU.eco; if (!D) { a.dataset.w = "eco"; if (C.CU.ecoTry === "fail") return block({ s: T("옵션·경제 자료를 받지 못했어요.", "Could not load options & macro data.") }); C.ecoLoad(); return block({ s: T("옵션·경제 순위를 불러오는 중이에요.", "Loading rankings…") }); }
      const all = (((D.heat || {}).us || {}).rows || []), R = all.filter(r => r.cells.econ && r.cells.tech && has(r.cells.econ.p) && has(r.cells.tech.p)).map(r => ({ r, e: r.cells.econ, t: r.cells.tech, d: r.cells.econ.p - r.cells.tech.p })).sort((x, y) => y.d - x.d);
      const up = R.filter(q => q.d > .3).slice(0, 3), dn = R.filter(q => q.d < -.3).slice(-3).reverse(), pc = v => (4 + v * 92).toFixed(1);
      const li = q => `<li><div class="t"><b>${N(q.r.name)}</b><span data-noi18n>${K("실물", "Economy")} ${q.e.r}${K("위", "")}/${q.e.n} · ${K("주가", "Price")} ${q.t.r}${K("위", "")}/${q.t.n}</span></div><div class="ai-tr" aria-hidden="true"><u style="left:${pc(Math.min(q.e.p, q.t.p))}%;width:${(Math.abs(q.d) * 92).toFixed(1)}%"></u><i style="left:${pc(q.t.p)}%"></i><i class="e" style="left:${pc(q.e.p)}%"></i></div></li>`;
      const lg = `<p class="ai-lg" data-noi18n><span><i class="e"></i>${K("실물경제", "Economy")}</span><span><i></i>${K("주가 흐름", "Price trend")}</span><span>${K("오른쪽일수록 상위", "right = higher rank")}</span></p>`, first = up[0] || dn[0];
      return block({ s: first ? `${K(0, 1) ? `${T("", "The widest gap is in")} ${N(first.r.name)}` : T(`가장 크게 엇갈린 테마는 ${E(jo(first.r.name, "이에요", "예요"))}.`, "")}${T(up[0] ? " 실물경제는 상위, 주가는 하위예요." : " 주가는 상위, 실물경제는 하위예요.", up[0] ? ": strong economy, weak price." : ": strong price, weak economy.")}` : T("크게 엇갈린 테마가 없어요.", "No theme diverges widely."),
        v: `${lg}${up.length ? `<p class="mu-sec" data-noi18n style="margin-top:12px">${K("실물경제가 앞선 테마", "Economy ahead")}</p><ul class="ai-r">${up.map(li).join("")}</ul>` : ""}${dn.length ? `<p class="mu-sec" data-noi18n style="margin-top:12px">${K("주가가 앞선 테마", "Price ahead")}</p><ul class="ai-r">${dn.map(li).join("")}</ul>` : ""}`,
        f: K(`미장 ${all.length}개 테마 중 두 순위가 모두 있는 ${R.length}개만 비교했어요. 국장은 함께 비교할 자료가 없어요. 기준일 ${md(((D.heat.us || {}).asof || {}).cross)}. 앞으로 오른다는 뜻은 아니에요.`, `Compared ${R.length} of ${all.length} US themes with both ranks; not available for Korea. As of ${md(((D.heat.us || {}).asof || {}).cross)}. Not a forecast.`), go: [["tab:econ", K("옵션·경제 열기", "Open Options·Macro")]], nx: ["flow", "market"] });
    },
    flow() {
      /* 하루 평균은 기존 sectorStats 그대로 — 날짜만 최근 5거래일로 바꿔 다섯 번 부른다(레버리지 1배 환산 포함) */
      const day = (list, i) => { const m = new Map(); sectorStats(list.map(s => { const D = (s.ohlc60 || []).filter(r => r && has(r[4])), n = D.length - 1 - i; return n > 0 ? Object.assign({}, s, { change_1d: (D[n][4] / D[n - 1][4] - 1) * 100 }) : Object.assign({}, s, { change_1d: null }); })).forEach(q => m.set(q.name, q)); return m; };
      const V = visible().filter(s => !s._benchmark && !/\.HK$/.test(s.ticker)), O = [];
      [["us", V.filter(s => !M.isKr(s))], ["kr", V.filter(s => M.isKr(s))]].forEach(g => { if (!g[1].length) return; const m = [4, 3, 2, 1, 0].map(i => day(g[1], i)); m[4].forEach((q, name) => { const v = m.map(z => (z.get(name) || {}).avg); if (q.cnt >= 2 && v.every(z => has(z))) O.push({ name, mk: g[0], v, b: v[0] + v[1] + v[2] + v[3], t: v[4], c: q.cnt }); }); });
      const up = O.filter(q => q.b < 0 && q.t > 0).sort((a, b) => (b.t - b.b) - (a.t - a.b)), dn = O.filter(q => q.b > 0 && q.t < 0).sort((a, b) => (a.t - a.b) - (b.t - b.b)), pick = up.slice(0, 3).concat(dn.slice(0, 2)), mx = Math.max(1, ...pick.flatMap(q => q.v.map(Math.abs))), sg = v => (v >= 0 ? "+" : "") + v.toFixed(1) + "%";
      const li = q => `<li><div class="t"><b>${N(q.name)}</b><span data-noi18n>${q.mk === "kr" ? K("국장", "KR") : K("미장", "US")} · ${K("앞 4일", "prior 4d")} ${sg(q.b)} → ${K("마지막 날", "last day")} ${sg(q.t)}</span></div><div class="ai-5" role="img" aria-label="${E(q.v.map(sg).join(", "))}">${q.v.map(v => `<i class="${v < 0 ? "d" : ""}" style="--h:${(Math.abs(v) / mx * 48).toFixed(1)}%"></i>`).join("")}</div></li>`;
      const ds = k => { const s = V.find(z => (k === "kr") === M.isKr(z)); return s ? md(s.last_date) : null; };
      return block({ n: [`${up.length} · ${dn.length}`, K("오름으로 바뀐 테마 · 내림으로 바뀐 테마", "turned up · turned down")], s: pick.length ? T(`최근 5거래일 중 앞 4일과 마지막 날의 방향이 바뀐 테마예요.`, `Themes whose last day reversed the prior four days.`) : T("방향이 바뀐 테마가 없어요.", "No theme changed direction."), v: `<ul class="ai-r">${pick.map(li).join("")}</ul>`,
        f: K(`막대는 하루 평균 등락(왼쪽이 오래된 날)이에요. 기준일 미장 ${ds("us") || "–"} · 국장 ${ds("kr") || "–"}. 종목이 2개 이상인 테마만 봤어요. 자금 유입액이 아니에요.`, `Bars = daily average change, oldest first. US ${ds("us") || "–"} · KR ${ds("kr") || "–"}. Themes with 2+ stocks. Not money flow.`), go: [["tab:theme", K("테마 흐름 보기", "Open theme flow")]], nx: ["econ", "market"] });
    },
    peak(a) {
      const hot = allStocks().filter(s => s.sig && s.sig.overheat && !s.earnings_hold);   /* 기존 비서의 '오늘 과열' 기준 그대로 */
      let q = null; try { if (PR_HL) q = allStocks().filter(s => !s._benchmark).map(s => [s, prHlMatch(s)]).filter(z => z[1].length); else if (PR_HL_STATE !== "fail" && !a._hl) { a._hl = 1; prHlLoad(true).then(() => { if (a.isConnected) a._fn(); }, () => {}); } } catch (e) {}
      const r1x = v => (has(v) ? Math.round(v) : "–"), li = s => `<li><div class="t"><button type="button" data-ai-go="card:${E(s.ticker)}"><span>${E(s.name || s.ticker)}</span></button><span data-noi18n>RSI ${r1x(s.rsi)} · ${K("볼린저", "Bollinger")} ${r1x(s.bb_pos)}</span></div></li>`;
      return block({ n: [hot.length + K("종목", ""), K("과열(RSI 70 이상 또는 볼린저 95 이상)", "overheated (RSI 70+ or Bollinger 95+)")], s: hot.length ? T("새로 사기보다 일부 팔 자리인지 먼저 확인하세요.", "Check partial profit-taking before a new entry.") : T("지금 과열 기준에 든 종목은 없어요.", "No stock meets the overheating rule now."), v: hot.length ? `<ul class="ai-r">${hot.slice(0, 6).map(li).join("")}</ul>` : "",
        dt: K("고점 위험 조합", "Peak-risk combinations"), d: q == null ? `<p class="ai-e" data-noi18n>${PR_HL_STATE === "fail" ? K("고점 위험 자료를 받지 못해 확인하지 못했어요.", "Peak-risk data could not be loaded.") : K("고점 위험 자료를 확인하는 중이에요.", "Checking peak data…")}</p>` : q.length ? `<ul class="ai-r">${q.slice(0, 6).map(z => `<li><div class="t"><button type="button" data-ai-go="card:${E(z[0].ticker)}"><span>${E(z[0].name || z[0].ticker)}</span></button><span data-noi18n>${z[1].length}${K("개 조합", " on")}</span></div></li>`).join("")}</ul><p class="ai-e" data-noi18n>${K("많이 흔들리는 종목에서 자주 켜져요. 매도 신호가 아니에요.", "Often on for volatile stocks. Not a sell signal.")}</p>` : `<p class="ai-e" data-noi18n>${K("켜진 고점 위험 조합이 없어요.", "No combination is on.")}</p>`,
        go: [["peak", K("고점판독기 열기", "Open peak reader")]], nx: ["tech", "market"] });
    },
    help() {
      const F = [["peak", "고점판독기", "Peak reader", "너무 오른 자리인지 지표로 확인해요", "Checks whether the price looks stretched"], ["rank", "전체 적중률 순위", "Hit-rate ranking", "신호가 잘 맞았던 종목을 줄 세워요", "Ranks stocks by past signal results"], ["cart", "장바구니", "Cart", "최대 5종목을 한 화면에서 점검해요", "Reviews up to five stocks together"], ["q:id", "장중 신호·VWAP", "Intraday signal·VWAP", "30·15·5분봉과 장중 신호를 봐요", "30/15/5-minute bars and signals"], ["tab:econ", "옵션·경제", "Options·Macro", "테마별 옵션·실물경제 순위를 비교해요", "Compares theme rankings"]];
      return block({ n: [F.length + K("가지", ""), K("자주 놓치는 기능", "features often missed")], s: T("이름을 누르면 바로 열려요.", "Tap a name to open it."), v: `<ul class="ai-r">${F.map(q => `<li><div class="t"><button type="button" ${q[0].slice(0, 2) === "q:" ? `data-ai-q="${q[0].slice(2)}"` : `data-ai-go="${q[0]}"`} data-noi18n>${K(q[1], q[2])}</button></div><p data-noi18n>${K(q[3], q[4])}</p></li>`).join("")}</ul>`, nx: ["cross", "market"] });
    },
    market() {
      /* 숫자는 기존 시장 기록(QQQ·20일선 위 비율·예정 이벤트)과 테마 흐름의 하루 평균(sectorStats) 그대로 */
      const mk = (state.data && state.data.market) || {}, q = qqqBenchmarkStock(), b = breadthNow(), LV = { strong: ["강세", "Strong"], neutral: ["중립", "Neutral"], caution: ["주의", "Caution"], weak: ["약세", "Weak"] }[mk.level], up = k => q && has(q.price) && has(q[k]) ? q.price > q[k] : null, a = up("ma20"), c = up("ma60"), day = (q && q.last_date) || "", seenE = new Set();
      const ev = ((state.data && state.data.market_events) || []).filter(e => e && e.date && e.date > day && !seenE.has((e.type || e.name) + e.date) && seenE.add((e.type || e.name) + e.date)).slice(0, 3), S = sectorStats(visible()).filter(z => has(z.avg) && z.cnt >= 2), sg = v => (v >= 0 ? "+" : "") + v.toFixed(1) + "%", li = (t, v) => `<li><div class="t"><b data-noi18n>${t}</b><span>${v}</span></div></li>`, th = z => `${N(z.name)} <span data-noi18n>${sg(z.avg)}</span>`, D = v => `<span data-noi18n>${v}</span>`;
      return block({ n: LV ? [K(LV[0], LV[1]), K("나스닥 국면", "Nasdaq state")] : null, s: a == null || c == null ? T("시장 자료를 확인하지 못했어요.", "Market data is not available.") : a && c ? T("QQQ가 20일선과 60일선 위에 있어요.", "QQQ is above its 20- and 60-day averages.") : a ? T("QQQ가 20일선 위, 60일선 아래예요. 단기만 회복했어요.", "QQQ is above the 20-day but below the 60-day average.") : c ? T("QQQ가 20일선 아래, 60일선 위예요.", "QQQ is below the 20-day but above the 60-day average.") : T("QQQ가 20일선과 60일선 아래에 있어요.", "QQQ is below its 20- and 60-day averages."),
        v: `<ul class="ai-r">${q && has(q.ret20) ? li(K("QQQ 최근 20거래일", "QQQ, last 20 days"), D(sg(q.ret20))) : ""}${b ? li(K("20일선 위 종목", "Above 20-day average"), D(`${b.pct}% (${b.above}/${b.n})`)) : ""}${S.length > 3 ? li(K("많이 오른 테마", "Top themes"), S.slice(0, 2).map(th).join(" · ")) + li(K("많이 내린 테마", "Bottom themes"), S.slice(-2).reverse().map(th).join(" · ")) : ""}${ev.length ? li(K("예정된 발표", "Upcoming events"), ev.map(e => `${N(e.type || e.name)} ${D(md(e.date))}`).join(" · ")) : ""}</ul>`,
        f: K(`${day ? md(day) + " 종가 기준" : ""}`, `${day ? "As of " + md(day) + " close" : ""}`), go: [["tab:theme", K("마켓 브리핑 보기", "Open market briefing")]], nx: ["cross", "flow"] });
    }
  };
  const qText = (k, s) => { const v = K(Qs[k][0], Qs[k][1]); return s ? v.replace(/^이 종목은/, jo(nm(s), "은", "는")).replace(/^(이|선택) 종목/, nm(s)) : v; };
  function question(k, txt) {
    if (!Qs[k]) return; AI.pick = null; AI.set = false; const s = Qs[k][2] ? st(stockNow()) : null, q = txt || qText(k, s); bar(); picker();
    if (Qs[k][2] && !s) { AI.ask = k; push(q, need(k)); return; }
    rule(k, s, q);
  }
  /* 사이트 답변. AI 설명이 켜져 있으면 끝에 'AI 설명 보기'를 붙인다 */
  function rule(k, s, q, note) { const f = a => { const h = Qs[k][2] ? ANS[k](s, a) : ANS[k](a), i = h.lastIndexOf('<div class="ai-ch">') + 19, b = k !== "help" && k !== "plan" && GM.ready() && !note ? `<button type="button" class="go" data-ai-more data-noi18n>${K("AI 설명 보기", "Ask AI")}</button>` : ""; return (note ? `<p class="ai-no" data-noi18n>${note}</p>` : "") + h.slice(0, i) + b + h.slice(i); }; const a = push(q, f); a._q = q; a._k = k; a._s = s; return a; }

  /* ── 직접 적은 질문: 낱말로 고른다. 모르는 질문에는 지어내지 않고 확인되지 않았다고 답한다 ── */
  const WORD = [
    ["avg", /평단|물타기|average price/i], ["timing", /언제.*(사|팔)|타이밍|timing/i], ["rec", /적중|승률|확률|얼마나 (올|맞)|hit|win rate|how often/i], ["plan", /진입|손절|익절|모의|투자금|entry|stop/i], ["lv", /지지|저항|support|resist/i],
    ["ern", /실적|매출|영업이익|eps|earning|revenue/i], ["id", /장중|분봉|vwap|intraday/i], ["day", /캔들|양봉|음봉|볼밴|볼린저|차트|candle|bollinger|chart/i], ["cross", /겹친|교차|overlap/i], ["econ", /엇갈|diverg/i],
    ["flow", /테마.*(흐름|변화)|theme flow/i], ["peak", /과열|고점|overheat|peak/i], ["tech", /위험|주의|risk|caution/i], ["eco", /실물|옵션|경제|테마|macro|economy|option|theme/i], ["help", /기능|도움|feature|help/i], ["market", /시장|국면|추천|나스닥|market/i], ["why", /왜|이유|강한매수|다중|신호|어때|why|signal|strong/i]
  ];
  const COMMON = new Set("now on it all are be so an or a i do go can has any see you net run key well fast open low cost real play path arm app main big time has how is me my by for at we to up out one two new old good best bid ask buy sell hold day am pm us eu ai pe eps ma".split(" "));
  function namesIn(t) {   /* 이름은 그대로, 티커는 낱말 단위로 찾는다. NOW·ON처럼 흔한 낱말과 같은 티커는 대문자로 적었을 때만 */
    const v = t.toLowerCase(), pos = s => { const n = (s.name || "").toLowerCase(), i = n.length > 1 ? v.indexOf(n) : -1; if (i >= 0) return i; const k = s.ticker.toLowerCase(), m = v.match(new RegExp("(^|[^a-z0-9])(" + k.replace(/[.^$*+?()[\]{}|\\]/g, "\\$&") + ")($|[^a-z0-9])")); if (!m) return -1; const at = m.index + m[1].length; return COMMON.has(k) && t.substr(at, k.length) !== s.ticker ? -1 : at; };
    const L1 = allStocks().filter(s => !s._benchmark).map(s => [s, pos(s)]).filter(q => q[1] >= 0).sort((a, b) => a[1] - b[1] || (b[0].name || "").length - (a[0].name || "").length), out = []; let end = -1;
    L1.forEach(q => { if (q[1] < end) return; out.push(q[0]); end = q[1] + Math.max(v.startsWith((q[0].name || "\u0000").toLowerCase(), q[1]) ? q[0].name.length : 0, q[0].ticker.length * (v.startsWith(q[0].ticker.toLowerCase(), q[1]) ? 1 : 0)); }); return out;
  }
  const nameIn = t => namesIn(t)[0] || null;
  function free(t) {
    const s = nameIn(t); if (s) AI.tk = s.ticker; let k = (WORD.find(q => q[1].test(t)) || [])[0] || (s ? "why" : null);
    if (k === "avg" || k === "timing") { _advTk = s ? s.ticker : ""; legacy(() => (s ? chatPickSame(k) : chatPick(k))); return; }
    if (k === "peak" && s) k = "tech"; if (k === "eco" && !s && !stockNow()) k = "econ";
    if (s && document.body.classList.contains("cu-on")) C.CU.tk === s.ticker || (AI.force = s.ticker);
    if (k === "plan" || k === "help" || MINE.test(t)) { if (k) question(k, t); else dunno(t); return; }   /* 내 투자 정보가 들어갈 수 있는 질문은 밖으로 보내지 않는다 */
    if (GM.on()) { AI.pick = null; AI.set = false; bar(); picker(); GM.check().then(r => (r ? ask(t, k, s) : k ? question(k, t) : dunno(t))); return; }
    if (k) question(k, t); else dunno(t);
  }
  const dunno = (t, note) => push(t, () => (note ? `<p class="ai-no" data-noi18n>${note}</p>` : "") + block({ s: T("이 질문은 사이트 자료로 확인되지 않아요.", "This site's data cannot answer that."), v: `<div class="ai-ch">${ASK[AI.menu].slice(0, 3).map(q => qBtn(q)).join("")}</div>` }));

  /* ══ Gemini 설명 — 중계 서버로 '질문 + 화면에 보이는 자료'만 보내고, 답은 글자로만 받아 사이트 그래프와 함께 보여 준다 ══ */
  const MINE = /평단|평균 ?단가|매수가|(산|샀|매수한) (가격|금액)|\d+ ?주(?![일간차년])|투자금|계좌|잔고|보유 ?(수량|금액)|내 (보유|주식|계좌|수익)|average price|my (shares|holdings|account|position|cost)|\d+ shares/i;
  const ADV = /(사|팔|매수하|매도하|담으|정리하)(세요|시는|는 게 좋|는 것을 추천)|목표 ?(가|주가)|(오를|내릴|상승할|하락할) 확률|무조건|반드시 (오|상승)|you should (buy|sell)|target price|will (rise|fall)/i;
  const GM = {
    url: window.__AI_API || "https://stock-ai.zzz797911.workers.dev/", st: null, at: 0, p: null, memo: new Map(),
    agreed: () => get("ss-ai-ok", "") === "1", off: () => get("ss-ai-ok", "") === "0",
    on() { return !!GM.url && !GM.off(); }, ready() { return GM.on() && GM.st === true; },
    /* 서버가 준비됐는지 — 창을 열었을 때 한 번, 10분 동안 기억. 준비 전이면 버튼도 안내도 보이지 않는다 */
    check() {
      if (!GM.on()) return Promise.resolve(false); if (GM.st !== null && Date.now() - GM.at < 600e3) return Promise.resolve(GM.st); if (GM.p) return GM.p;
      return (GM.p = send("status", null, 5000).then(j => j.ready === true, () => false).then(v => { GM.st = v; GM.at = Date.now(); GM.p = null; return v; }));
    }
  };
  function send(path, body, ms) {
    const c = new AbortController(), t = setTimeout(() => c.abort(), ms);
    return fetch(GM.url + path, Object.assign({ signal: c.signal, cache: "no-store", credentials: "omit", referrerPolicy: "origin" }, body ? { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) } : {})).then(r => r.json().then(j => { if (!r.ok) { const e = new Error("ai"); e.code = j.error; throw e; } return j; })).finally(() => clearTimeout(t));
  }
  /* 화면 조각 → 글자(버튼·접기 제목·그래프 제외) */
  function text(h) { const d = document.createElement("div"); d.innerHTML = String(h || "").replace(/<(\/?)(li|p|tr|div|ul|table|h3|h4|br)\b/g, "\n<$1$2").replace(/<(\/?)(span|b|td|th|em|i|button)\b/g, " <$1$2"); [].forEach.call(d.querySelectorAll("svg,.ai-ch,summary,style,.cu-g,.mu-chart,[data-mu-pop],[data-mu-sig],.mu-chev"), n => n.remove()); return d.textContent.split("\n").map(v => v.replace(/\s+/g, " ").trim()).filter(Boolean).join("\n"); }
  const bareAns = (k, s, a) => { AI.bare = 1; try { return Qs[k][2] ? ANS[k](s, a) : ANS[k](a); } finally { AI.bare = 0; } };
  const pc = (v, d) => (has(v) ? (v > 0 ? "+" : "") + Number(v).toFixed(d == null ? 1 : d) + "%" : null);
  function factStock(s) {
    const x = C.row(s), V = C.lv(s), g = s.sig || {}, q = C.shape(s), R = M.recOf(s), o = [], put1 = (n, v) => { if (v != null && v !== "") o.push(`- ${n}: ${v}`); }, gp = v => (v == null ? null : `${V.f(v)} (현재가 대비 ${V.gap(v) >= 0 ? "+" : ""}${V.gap(v)}%)`);
    put1("테마", s.category); put1("현재가(종가)", V.f(s.price)); put1("하루 등락", pc(s.change_1d)); put1("RSI", has(s.rsi) ? Math.round(s.rsi) : null); put1("볼린저밴드 위치(0 하단~100 상단)", has(s.bb_pos) ? Math.round(s.bb_pos) : null);
    put1("20일선", V.ma20 == null ? null : `${V.f(V.ma20)} · 현재가가 ${s.price >= V.ma20 ? "위" : "아래"}`); put1("지지 20일 저점", gp(V.sup1)); put1("지지 60일 저점", gp(V.sup2)); put1("저항 20일 고점", V.res1 == null ? "없음(20일 고점 위)" : gp(V.res1)); put1("저항 60일 고점", gp(V.res2));
    put1("현재 등급", s.earnings_hold ? "실적 발표 영향으로 보류" : (GRADES || {})[g.grade]); put1("등급 근거", plain(String(g.line || "").replace(/^\[[^\]]*\]\s*/, "")).slice(0, 400));
    if (x) { const on = ["gold", "strict", "multi", "strong"].filter(k => x.on[k]).map(k => L(k)); put1("지금 켜진 매수 신호", on.length ? on.join(", ") : "없음"); const t = M.xLab(x.S); put1("교차 여부", `${t[1]}${t[2] ? " — " + t[2] : ""}`); put1("신호 요약", text(C.sigLine(s, x))); }
    if (q) put1("캔들 모양", `${plain(q.l)} (${K(q.v[1], q.v[2])})${q.d ? " — " + plain(q.d) : ""}`);
    const r = C.risks(s, x); put1("켜진 주의 표시", r.length ? r.map(z => text(z[1])).join(", ") : "없음");
    let n = 0; ["strong", "strict", "multi"].forEach(k => { const z = R && R[k]; if (!z || !z.signals) return; const c = [1, 5, 20].map(h => [h, z[h] || z[String(h)]]).filter(y => y[1] && y[1].n && has(y[1].rate)).map(y => `${y[0]}거래일 뒤 ${Math.round(y[1].rate)}%(${y[1].n}건)`); if (c.length) { n++; put1(`이 종목의 ${L(k)} 뒤 오른 비율(과거 기록 · 비율은 ±1% 보합 제외, 건수는 보합 포함)`, c.join(", ")); } }); if (!n) put1("이 종목의 신호 뒤 오른 비율", "기록 없음");
    const I = M.intraday(s); if (I) put1("장중 신호(5분봉)", I.sig ? `있음 · 검증 적중률 ${(+I.sig.hit).toFixed(1)}%` : "없음");
    if (C.CU.eco && C.CU.cross) { const l = C.links(s)[0], h = l && (((C.CU.eco.heat[l.mk] || {}).rows) || []).find(z => z.key === l.key); if (h) { const c = h.cells, rk = v => (v && v.r ? `${v.r}위/${v.n}` : "자료 없음"); put1(`연결된 테마(${l.name}) 순위`, `실물경제 ${rk(c.econ)}, 주가 흐름 ${rk(c.tech)}, 옵션 ${rk(c.opt)}`); } }
    return `[종목] ${s.name || s.ticker} (${s.ticker}) · ${s.last_date} 종가 기준\n${o.join("\n")}`;
  }
  function facts(t, k, s) {
    const need1 = new Set(["market"]), names = namesIn(t).slice(0, 3), S = names.length ? names : s ? [s] : [];
    if (!S.length || /신호|교차|겹|오늘|추천|종목|signal|stock/i.test(t) || k === "cross") need1.add("cross"); if (/테마|업종|섹터|흐름|theme|sector/i.test(t) || k === "flow" || !S.length) need1.add("flow"); if (/실물|경제|옵션|엇갈|macro|econom|option/i.test(t) || k === "econ" || k === "eco") need1.add("econ"); if (/과열|고점|비싸|overheat|peak/i.test(t) || k === "peak") need1.add("peak");
    const h = { market: "시장 상황(나스닥·미국)", cross: "오늘 겹친 신호", flow: "최근 5거래일 방향이 바뀐 테마", econ: "실물경제와 주가가 엇갈린 테마(미장)", peak: "과열 종목" }, out = S.map(factStock), dm = document.createElement("div");
    need1.forEach(n => { if (n === "econ" && !C.CU.eco) return; out.push(`[${h[n]}]\n${text(bareAns(n, null, dm))}`); });
    /* 하루 테마 등락(테마 흐름과 같은 계산) · 켜진 신호 목록 */
    const V = visible().filter(z => !z._benchmark && !/\.HK$/.test(z.ticker));
    if (need1.has("flow")) [["미장", V.filter(z => !M.isKr(z))], ["국장", V.filter(z => M.isKr(z))]].forEach(g => { const L1 = sectorStats(g[1]).filter(z => has(z.avg) && z.cnt >= 2); if (!L1.length) return; const one = z => `${z.name} ${pc(z.avg)}`; out.push(`[${g[0]} 테마 하루 평균 등락 · ${g[1][0].last_date}]\n오른 테마: ${L1.filter(z => z.avg > 0).slice(0, 7).map(one).join(", ") || "없음"}\n내린 테마: ${L1.filter(z => z.avg < 0).slice(-5).reverse().map(one).join(", ") || "없음"}`); });
    if (need1.has("cross")) { const w = {}; allStocks().filter(z => !z._benchmark && !/\.HK$/.test(z.ticker)).forEach(z => { const k1 = C.topKey(C.row(z)); if (k1) (w[k1] = w[k1] || []).push(z); }); const ln = ["gold", "strict", "multi", "strong"].filter(z => w[z]).map(z => `${L(z)} ${w[z].length}종목: ${w[z].slice(0, 12).map(y => `${y.name || y.ticker}(${y.ticker})`).join(", ")}`); if (ln.length) out.push(`[켜져 있는 매수 신호 — 종목마다 가장 높은 단계 하나로만 셈]\n${ln.join("\n")}`); }
    if (need1.has("econ") && !C.CU.eco) out.push("[실물경제·옵션 순위]\n지금 불러오지 못함");
    return { f: out.join("\n\n").slice(0, 15500), S, q: names.length };
  }
  /* 숫자 대조: 자료에 없는 숫자가 있으면 그 문장은 버린다(반올림은 허용) */
  const nums = v => (String(v).match(/\d[\d,]*(?:\.\d+)?/g) || []).map(n => n.replace(/,/g, "").replace(/\.$/, ""));
  function checker(src) { const A = new Set(nums(src)), B = [...A].map(Number); return v => nums(v).every(n => { if (A.has(n) || A.has(String(Number(n)))) return true; const d = (n.split(".")[1] || "").length, w = Number(n); return B.some(b => b.toFixed(d) === w.toFixed(d)); }); }
  function vet(r, f, t) { const ok = checker(f + "\n" + t), fine = v => ok(v.replace(/(?:15|30)\s*건(?:보다|\s*미만)|(?:fewer|less) than (?:15|30)\b/gi, "")) && !ADV.test(v); if (!r || !r.lead || !fine(r.lead)) return null; const T1 = r.table && r.table.rows.filter(z => z.length === r.table.head.length && z.every(fine)); return Object.assign({}, r, { points: r.points.filter(z => fine(z.text)), table: T1 && T1.length && r.table.head.every(fine) ? { head: r.table.head, rows: T1 } : null }); }
  const WHY = { limit: ["오늘 쓸 수 있는 AI 횟수를 다 써서 사이트 답변으로 보여드려요.", "Today's AI quota is used up, so here is the site's answer."], mine: ["오늘 AI 질문은 40번까지예요. 사이트 답변으로 보여드려요.", "The daily AI limit is 40 questions. Here is the site's answer."], busy: ["질문이 몰려 사이트 답변으로 보여드려요. 1분 뒤 다시 물어보세요.", "AI is busy, so here is the site's answer. Try again in a minute."], region: ["이 지역에서는 AI 설명을 쓸 수 없어 사이트 답변으로 보여드려요.", "AI answers are not offered in your region. Here is the site's answer."], private: ["개인정보로 보이는 내용이 있어 AI로 보내지 않았어요.", "The question looked personal, so it was not sent to AI."], num: ["AI 답의 숫자가 사이트 자료와 달라 버렸어요. 사이트 답변으로 보여드려요.", "The AI answer had numbers not found in the site's data, so it was dropped."], "": ["AI가 답하지 못해 사이트 답변으로 보여드려요.", "AI could not answer, so here is the site's answer."] };
  function ask(t, k, s) {
    if (!GM.agreed()) { AI.wait = [t, k, s]; push(t, () => `<div class="ai-ok" data-noi18n><b>${K("AI 설명을 켤까요?", "Turn on AI answers?")}</b><p>${K("질문과 화면에 보이는 종목·시장 자료를 구글 Gemini로 보내요. 보유종목·평단·수량은 보내지 않아요.", "Your question and the stock and market data on screen are sent to Google Gemini. Your holdings, average price and quantities are never sent.")}</p><p>${K("구글이 서비스 개선에 쓰고 사람이 볼 수 있으니 개인정보는 적지 마세요. 만 18세 이상만 쓸 수 있어요.", "Google may use it to improve its services and people may review it, so do not enter personal information. For ages 18 and over.")}</p><div class="ai-w"><button type="button" class="on" data-ai-yes="1">${K("켜기", "Turn on")}</button><button type="button" data-ai-yes="0">${K("사이트 답변만 보기", "Site answers only")}</button></div></div>`); return; }
    const a = push(t, () => `<p class="ai-wt" role="status" data-noi18n>${K("사이트 자료를 확인하고 있어요", "Checking the site's data")}</p>`), back = w => { const m = a.previousElementSibling; if (!a.isConnected) return; const top = logEl.scrollTop, n = K(...(WHY[w] || WHY[""])), z = k ? (Qs[k][2] && !s && !stockNow() ? (push(t, need(k)), logEl.lastChild) : rule(k, s || st(stockNow()), t, n)) : dunno(t, n); if (m) m.remove(); a.remove(); logEl.scrollTop = Math.min(top, z.previousElementSibling.offsetTop); };
    const cur = s || (k && Qs[k][2] ? st(stockNow()) : null), eco = /실물|경제|옵션|테마|엇갈|macro|econom|option|theme/i.test(t) && !C.CU.eco && C.CU.ecoTry !== "fail" ? new Promise(r => { const q = () => { document.removeEventListener("cu-eco", q); r(); }; document.addEventListener("cu-eco", q); setTimeout(q, 4000); C.ecoLoad(); }) : Promise.resolve();
    return eco.then(() => { const F = facts(t, k, cur), key = [K(0, 1), t.toLowerCase(), F.f].join("|"), hit = GM.memo.get(key); return (hit ? Promise.resolve(hit) : send("", { q: t, facts: F.f, lang: K("ko", "en") }, 20000)).then(r => { const v = vet(r, F.f, t); if (!v) { back("num"); return; } GM.memo.set(key, r); if (!a.isConnected) return; a._fn = again(a, () => reply(v, F, k, a)); a._fn(); const m = a.previousElementSibling; if (m) logEl.scrollTop = m.offsetTop - logEl.offsetTop - 8; }); }).catch(e => { if (e && ["limit", "region", "key"].includes(e.code)) { GM.st = false; GM.at = Date.now(); } back(e && e.code); });
  }
  const HEAD = { cross: ["겹친 신호", "Overlapping signals"], why: ["판정 근거", "Why this grade"], rec: ["신호 뒤 오른 비율", "Results after signals"], lv: ["지지·저항", "Support and resistance"], day: ["캔들·볼린저밴드", "Candles and bands"], tech: ["위험 신호", "Risk signals"], eco: ["테마의 옵션·경제 순위", "Theme ranks"], econ: ["실물경제와 주가가 엇갈린 테마", "Economy vs price"], flow: ["테마 흐름 변화", "Theme flow changes"], peak: ["과열 종목", "Overheated stocks"], market: ["시장 상황", "Market"] };
  function reply(r, F, k, a) {
    const s1 = F.S[0] || null, ko = v => `<span data-noi18n>${E(v)}</span>`, W = { good: K("좋은 점", "Positive"), bad: K("나쁜 점", "Negative"), care: K("주의", "Caution") }, show = r.answerable ? r.show.filter(z => ANS[z] && (!Qs[z][2] || s1)).slice(0, 2) : [], ds = [...new Set(F.S.map(z => z.last_date).concat(F.S.length ? [] : allStocks().slice(0, 1).map(z => z.last_date)))].filter(Boolean).map(md).join("·");
    const all = [r.lead, ...r.points.map(z => z.text), ...(r.table ? r.table.rows.map(q => q.join(" ")) : [])].join("\n"), few = /%|퍼센트/.test(all) && (all.match(/\d+(?=\s*(?:건|cases?\b))/g) || []).some(n => +n < 15) && !/믿기 어|unreliable|not reliable/i.test(all);      // 사례 15건 미만인데 모델이 말하지 않았으면 사이트가 덧붙인다
    const part = (z, i) => { const t1 = (Qs[z][2] && s1 ? nm(s1) + " · " : "") + K(HEAD[z][0], HEAD[z][1]), h = bareAns(z, s1, a); return i ? `<details class="ai-d"><summary data-noi18n>${E(t1)}</summary><div>${h}</div></details>` : `<div class="ai-x"><h4 data-noi18n>${E(t1)}</h4>${h}</div>`; };
    return block({ s: ko(r.lead), v: `${r.points.length ? `<ul class="ai-u">${r.points.map(z => `<li class="${W[z.tone] ? z.tone : ""}">${ko(z.text)}${W[z.tone] ? `<small data-noi18n>${W[z.tone]}</small>` : ""}</li>`).join("")}</ul>` : ""}${r.table ? `<table class="ai-tb" data-noi18n><tr>${r.table.head.map(z => `<th>${E(z)}</th>`).join("")}</tr>${r.table.rows.map(q => `<tr>${q.map(z => `<td>${E(z)}</td>`).join("")}</tr>`).join("")}</table>` : ""}${few ? `<p class="ai-few" data-noi18n>${K("사례가 15건보다 적은 비율은 믿기 어려워요. 오르내림이 ±1% 안이었던 사례는 비율에서 뺐어요.", "Rates from fewer than 15 cases are not reliable. Cases that moved within ±1% are left out of the rate.")}</p>` : ""}${show.map(part).join("")}`,
      f: K(`Gemini가 사이트 자료를 정리한 설명이에요. 숫자는 사이트 자료와 대조했어요.${ds ? ` ${ds} 종가 기준.` : ""}`, `Written by Gemini from this site's data; numbers were checked against it.${ds ? ` As of ${ds} close.` : ""}`), go: (F.q ? F.S.map(z => z.ticker) : [...new Set((r.table ? r.table.rows : []).map(q => (allStocks().find(z => z.name === q[0] || z.ticker === q[0] || nm(z) === q[0]) || {}).ticker).concat(r.tickers))]).map(st).filter(Boolean).slice(0, 3).map(z => ["card:" + z.ticker, E(nm(z)) + K(" 카드 보기", " card")]), nx: (k && ANS[k] ? [k] : ASK[AI.menu].slice(0, 1)).filter(z => !show.includes(z)) });
  }

  /* ── 기존 비서 기능(평단 평가·매매 시점·키워드 질문)은 함수 그대로 쓰고 그리는 자리만 이 화면으로 바꾼다 ── */
  const oldChips = a => (a || []).map(q => `<button type="button" onclick="${q[0]}">${plain(q[1])}</button>`).join("");
  let from = 0;
  function legacy(fn) { _chatLog = []; from = 0; if (!logEl.querySelector(".ai-m")) logEl.innerHTML = ""; fn(); }
  const draw0 = window.renderChat, open0 = window.openAdvisor, go0 = window.advisorGo;
  window.renderChat = chips => {
    if (!AI.open) open(); if (_advTk && st(_advTk) && _advTk !== stockNow()) { AI.tk = _advTk; if (AI.force || document.body.classList.contains("cu-on")) AI.force = _advTk; bar(); } [].forEach.call(logEl.querySelectorAll(".ai-lc"), n => n.remove()); if (!logEl.querySelector(".ai-m") && _chatLog.length) logEl.innerHTML = "";
    if (_chatLog.length < from) from = 0; let first = null;
    _chatLog.slice(from).forEach(m => { const d = document.createElement("div"); if (m.who === "me") { d.className = "ai-m"; d.innerHTML = m.html; } else { d.className = "ai-a ai-old"; d.innerHTML = `<div class="cb cb-bot">${m.html}</div>`; } logEl.appendChild(d); first = first || d; });
    from = _chatLog.length; const c = document.createElement("div"); c.className = "ai-ch ai-lc"; c.innerHTML = oldChips((chips || []).filter(q => !/^chatHome/.test(q[0]))); logEl.appendChild(c); if (first) logEl.scrollTop = first.offsetTop - logEl.offsetTop - 8;
  };
  window.openAdvisor = kind => { if (_advMode === "classic") { open0(kind); return; } open(); };
  window.advisorGo = t => { go0(t); if (!wide.matches) close(); };

  /* ── 이동 ── */
  function go(k) {
    const i = k.indexOf(":"), a = i < 0 ? k : k.slice(0, i), v = i < 0 ? "" : k.slice(i + 1), shut = () => { if (!wide.matches) close(); };
    if (a === "card") { shut(); if (document.body.classList.contains("cu-on")) toggleCartPanel(false); AI.tk = v; gotoStock(v); }
    else if (a === "tab") { shut(); if (document.body.classList.contains("cu-on")) toggleCartPanel(false); const b = document.querySelector(`#tabs [data-tab="${v}"]`); if (b) b.click(); }
    else if (a === "cart") { shut(); toggleCartPanel(true); } else if (a === "peak") { shut(); openPeakReader(); } else if (a === "rank") openHitRankAll();
  }
  P.addEventListener("click", e => {
    const q = v => e.target.closest("[" + v + "]"); let b;
    if (q("data-ai-x")) { close(); return; } if (q("data-ai-new")) { _chatLog = []; from = 0; AI.menu = menuNow(); AI.pick = null; AI.set = false; bar(); picker(); start(); return; }
    if ((b = q("data-ai-set"))) { AI.set = !AI.set; AI.pick = null; b.setAttribute("aria-expanded", AI.set); bar(); picker(); return; }
    if ((b = q("data-ai-tip"))) { put(TIP, tipOn() ? "0" : "1"); picker(); $("[data-ai-tip]").focus(); return; }
    if (q("data-ai-gm")) { put("ss-ai-ok", GM.agreed() ? "0" : "1"); GM.st = GM.st === null ? null : GM.st; GM.check().then(() => { if (AI.set) picker(); }); picker(); const z = $("[data-ai-gm]"); if (z) z.focus(); return; }
    if ((b = q("data-ai-yes"))) { const y = b.dataset.aiYes === "1", w = AI.wait, o = b.closest(".ai-o"); put("ss-ai-ok", y ? "1" : "0"); if (o) { if (o.previousElementSibling) o.previousElementSibling.remove(); o.remove(); } AI.wait = null; if (w) { if (y) ask(w[0], w[1], w[2]); else if (w[1]) question(w[1], w[0]); else dunno(w[0]); } return; }
    if ((b = q("data-ai-more"))) { const o = b.closest(".ai-o"); if (o && o._q) ask(o._q, o._k, o._s); return; }
    if (q("data-ai-old")) { _advMode = "classic"; put("adv-mode", "classic"); close(); open0(); return; }
    if ((b = q("data-ai-pick"))) { const k = b.dataset.aiPick; AI.ask = b.dataset.q || AI.ask; AI.pick = AI.pick === k ? null : k; AI.set = false; bar(); picker(); const i = pk.querySelector("input"); if (i) i.focus(); return; }
    if ((b = q("data-ai-menu"))) { AI.menu = b.dataset.aiMenu; AI.pick = null; bar(); picker(); start(); return; }
    if ((b = q("data-ai-tk"))) { AI.tk = b.dataset.aiTk; if (document.body.classList.contains("cu-on") && C.CU.tk) AI.force = AI.tk; const k = b.dataset.q || AI.ask; AI.ask = null; AI.pick = null; bar(); picker(); if (k) question(k); else start(); return; }
    if ((b = q("data-ai-q"))) { question(b.dataset.aiQ); return; } if ((b = q("data-ai-go"))) { go(b.dataset.aiGo); return; }
    /* 다시 쓰는 장바구니 조각의 버튼 */
    if ((b = q("data-mu-pop"))) { M.popKind(b, b.dataset.muPop); return; } if ((b = q("data-mu-sig"))) { M.popSig(b); return; }
    const box = e.target.closest(".cu-s"), s = box && st(box.dataset.t), ans = e.target.closest(".ai-o");
    if ((b = q("data-mu-tf"))) { M.MU.tf.set(b.dataset.t, +b.dataset.muTf); const w = b.closest(".mu-chart"); [].forEach.call(w.querySelectorAll("[data-mu-tf]"), z => z.classList.toggle("on", z === b)); w.querySelector(".mu-idc").innerHTML = ""; M.drawCharts(w); return; }
    if (q("data-cu-id") && s) { C.CU.idErr.delete(s.ticker); if (ans) ans._fn(); return; } if (q("data-cu-econ")) { go("tab:econ"); return; }
    if ((b = q("data-cu-fill"))) { const i = b.parentNode.querySelector("input"); i.value = b.dataset.v; i.dispatchEvent(new Event("input", { bubbles: true })); return; }
    if ((b = q("data-edubig"))) { openCandleModal(b.dataset.edubig, b.dataset.edutk); return; } if ((b = q("data-rcbig"))) { openRealChartModal(b.dataset.rcbig); return; } if ((b = q("data-rankgoto"))) { go("card:" + b.dataset.rankgoto); return; } if ((b = q("data-explain"))) { explainStyle(b.dataset.explain); }
  });
  P.addEventListener("input", e => {
    if (e.target.matches(".ai-k input")) { found(e.target.value); return; }
    const i = e.target.closest("[data-cu-p]"), a = i && i.closest(".cu-s"), s = a && st(a.dataset.t); if (!s) return;   /* 모의 계산 칸 — 장바구니와 같은 임시 값(저장하지 않음) */
    const p = Object.assign({}, C.CU.plan.get(s.ticker)); p[i.dataset.cuP] = i.value; C.CU.plan.set(s.ticker, p); a.querySelector(".cu-out").innerHTML = C.outHtml(s); C.draw(a);
  });
  P.addEventListener("toggle", e => { if (e.target.open) C.draw(e.target); }, true);
  pk.addEventListener("keydown", e => { if (e.key !== "Enter" || !e.target.matches("input")) return; e.preventDefault(); const b = pk.querySelector("[data-ai-tk]"); if (b) b.click(); });
  $("form").addEventListener("submit", e => { e.preventDefault(); const i = $(".ai-f input"), t = i.value.trim(); if (!t) return; i.value = ""; free(t); });
  document.addEventListener("keydown", e => { if (e.key === "Escape" && AI.open && !modal.classList.contains("on")) close(); });
  document.addEventListener("cu-eco", () => [].forEach.call(logEl.querySelectorAll('[data-w="eco"]'), n => n._fn && n._fn()));
  /* 메뉴를 옮기면 대화는 두고 위쪽 '메뉴' 표시만 바꾼다 */
  document.addEventListener("click", e => { if (!AI.open || !e.target.closest || !e.target.closest("#tabs [data-tab], #sheetTabs [data-tab], .sheet-btn[data-tab], #btnCart, [data-cu-t]")) return; setTimeout(() => { AI.menu = menuNow(); bar(); if (!logEl.querySelector(".ai-m")) start(); }, 60); });
  let rz = 0; window.addEventListener("resize", () => { clearTimeout(rz); rz = setTimeout(() => { if (AI.open) { place(); C.draw(P); } }, 160); });
  /* 휴대폰 자판이 올라오면 입력칸이 가려지지 않게 화면을 그 위로 올린다 */
  if (window.visualViewport) { const f = () => { if (!AI.open || wide.matches) return; const v = window.visualViewport, k = Math.max(0, window.innerHeight - v.height - v.offsetTop); P.style.bottom = k > 60 ? k + "px" : ""; P.style.height = k > 60 ? Math.min(v.height - 12, 720) + "px" : ""; }; visualViewport.addEventListener("resize", f); visualViewport.addEventListener("scroll", f); }

  fab.innerHTML = `${IC.ai}<span data-noi18n>${K("AI 비서", "AI")}</span>`; 
  fab.onclick = () => (AI.open ? close() : window.openAdvisor());
  window.__aiKit = { AI, GM, facts, vet, namesIn, open, close, question, free, hint, tipShow, menuNow, Qs, ASK, tipOn };
  /* 첫 방문: 자료가 그려진 뒤 한 번 */
  let n0 = 0; const t0 = setInterval(() => { if (state.data && document.querySelector("#tabs")) { clearInterval(t0); hint(menuNow); } else if (++n0 > 60) clearInterval(t0); }, 500);
})();
