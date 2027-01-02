/* main-ui.js — 첫 화면(테마랭킹) 정리 · 표시 전용 층 (2026-12-25)
   산식·판정·순위·검증·원장 코드는 여기에 없다. index.html의 기존 함수를 부르기만 하고(읽기), 원본 배열·상태를 바꾸지 않는다.
   이 파일을 빼면(index.html의 script 한 줄) 화면은 예전 배치 그대로 돌아간다. 다른 탭에서는 아무 일도 하지 않는다. */
(function () {
  "use strict";
  const main = document.getElementById("main");
  if (!main || typeof state === "undefined") return;
  const MU = { top5: false, more: "", det: new Set(), ch: new Set(), all: false, busy: false, rec: null, recD: null, recO: null, eco: null, ecoTry: false, goldObs: null, idT: 0, b1: new Set(), tf: new Map(), how: new Set(), gd: false, mkt: "all", goldPlace: null, rc: "", gs: "", xo: new Map(), goldIn: new Set() };
  const EN = () => window.__LANG === "en";
  const K = (ko, en) => (EN() ? en : ko);
  const E = s => String(s == null ? "" : s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const T = (ko, en) => `<span data-noi18n>${EN() ? en : ko}</span>`;      /* 이 파일이 만든 문구(두 언어) */
  const N = v => `<span>${E(v)}</span>`;                                    /* 기존 자료의 이름·값 — 사이트 번역기가 그대로 처리 */
  const mk = (tag, cls, html) => { const e = document.createElement(tag); if (cls) e.className = cls; if (html != null) e.innerHTML = html; return e; };
  const md = d => { const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(d || ""); return m ? (+m[2]) + "." + (+m[3]) : "—"; };
  const isKr = s => !!(s._kr || /\.(KS|KQ)$/.test(s.ticker));
  const isHk = s => /\.HK$/.test(s.ticker);
  const jong = w => { const c = String(w).charCodeAt(String(w).length - 1) - 0xAC00; return c >= 0 && c <= 11171 && c % 28 !== 0; };
  const dl = i => K(i === 0 ? "오늘" : i + "거래일 전", i === 0 ? "today" : i + "d ago");
  const KD = { strong: ["매수신호", "Buy signal"], strict: ["기회신호", "Opportunity signal"], multi: ["정밀신호", "Precision signal"], gold: ["황금신호", "Golden signal"] };
  /* 첫 화면 보기 방식 — 브리핑(이 파일의 정리된 화면) | 클래식(이 파일이 손대지 않은 기존 화면). 따로 둔 저장 칸 하나만 쓴다 */
  const VK = "ss-main-view", viewOf = () => { try { return localStorage.getItem(VK) === "classic" ? "classic" : "brief"; } catch (e) { return MU.view || "brief"; } };
  const setView = v => { MU.view = v; try { localStorage.setItem(VK, v); } catch (e) {} };
  /* 브리핑의 시장 전환(전체 → 미장 → 국장) — 보여 줄 종목만 거른다. 신호 판정·순위는 그대로 읽는다.
     TOP 5·전체순위가 쓰는 기존 시장 필터가 이미 걸려 있으면 그 필터가 우선이고, 그때 누르면 기존 버튼을 눌러 함께 바꾼다 */
  const MKT = { all: ["전체", "All"], us: ["미장", "US"], kr: ["국장", "KR"] }, MKN = { all: "us", us: "kr", kr: "all" };
  const mkOf = () => { const g = state.market; if (g === "us" || g === "kr") { MU.mkt = "all"; return g; } return MKT[MU.mkt] ? MU.mkt : "all"; };
  const inM = s => { const m = mkOf(); return m === "all" || (m === "kr") === isKr(s); };
  const NV = () => (window.innerWidth >= 760 ? 4 : 3);      /* 처음 보이는 종목 수 — 2열 화면은 짝수로 */
  const SPK = n => `<svg class="mu-sp" viewBox="0 0 24 24" width="${n}" height="${n}" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round" aria-hidden="true"><path d="M10.4 5.2c.75 4.3 2.7 6.2 7 7-4.3.75-6.25 2.7-7 7-.75-4.3-2.7-6.25-7-7 4.3-.8 6.25-2.7 7-7z"/><circle cx="18.7" cy="5.5" r="1.9"/></svg>`;
  const L = k => (KD[k] ? K(KD[k][0], KD[k][1]) : "");
  const UN = () => K("미확인", "unconfirmed");

  /* ── 모양: 옵션·경제 화면의 색·글자 크기 값을 그대로 가져와 .mu 안에서만 쓴다(다른 탭·종목 카드에는 닿지 않는다) ── */
  const css = [
    ".mu{--mu-bg:#fff;--mu-sf:#f7f8fa;--mu-t1:#191f28;--mu-t2:#6b7684;--mu-t3:#8b95a1;--mu-dv:#ecedf0;--mu-pos:#22a06b;--mu-cau:#e16a52;--mu-blue:#3182f6;--mu-gold:var(--sg-gold);--mu-gt:var(--st-gold);--mu-goldbg:#fffdf4;--mu-goldln:#f1dc8f;background:var(--mu-bg);border-radius:20px;padding:24px 22px 22px;margin:12px 0;color:var(--mu-t1);font-size:14.5px;font-weight:400;line-height:1.6;letter-spacing:-.02em;font-variant-numeric:tabular-nums}",
    "html[data-theme=\"dark\"] .mu{--mu-bg:var(--surface);--mu-sf:var(--surface2);--mu-t1:var(--ink);--mu-t2:#a3adbe;--mu-t3:#8490a4;--mu-dv:rgba(255,255,255,.09);--mu-pos:#4cc38a;--mu-cau:#f08a74;--mu-blue:#6aa6ff;--mu-gold:var(--sg-gold);--mu-gt:var(--st-gold);--mu-goldbg:#232016;--mu-goldln:#54471c}",
    /* 2026-12-26 첫 화면만 회색 글씨·구분선·타임라인 대비를 올린다(글씨 4.5:1 이상). 절전모드처럼 화면이 어두울 때도 읽히게. 장바구니(.cu)와 골드 색은 그대로 */
    ".mu:not(.cu){--mu-t2:#5a6572;--mu-t3:#6c7683;--mu-dv:#e5e7ea;--mu-ln:#ccd3dc;--mu-of:#a3adb9;--mu-goldln:#f1dc8f}html[data-sb] .mu:not(.cu){--mu-goldln:#dcb52f}html[data-theme=\"dark\"] .mu:not(.cu){--mu-t2:#b1bbca;--mu-t3:#96a1b4;--mu-dv:rgba(255,255,255,.14);--mu-ln:#4b576b;--mu-of:#7c899f;--mu-goldln:#54471c}.mu:not(.cu) .mu-tl li::before{background:var(--mu-ln)}.mu:not(.cu) .mu-tl li:not(.on)::after{border-color:var(--mu-of)}.mu:not(.cu) .mu-dot.n{background:var(--mu-of)}",
    ".mu p{margin:0}.mu button{font-family:inherit;letter-spacing:inherit}",
    "@media (max-width:599px){.mu{margin:10px -14px;border-radius:0;padding:22px 20px 20px}}",
    ".mu-h{display:flex;align-items:center;justify-content:space-between;gap:12px;min-height:32px;margin-bottom:14px}",
    ".mu-h h2{font-size:21px;font-weight:700;line-height:1.35;letter-spacing:-.03em;color:var(--mu-t1);white-space:nowrap;margin:0}",
    ".mu-h>span{font-size:12.5px;color:var(--mu-t3);text-align:right;min-width:0}",
    ".mu-big{font-size:26px;font-weight:700;line-height:1.35;letter-spacing:-.035em;word-break:keep-all}",
    ".mu-mid{font-size:18px;font-weight:600;line-height:1.5;letter-spacing:-.03em;word-break:keep-all}",
    ".mu-bs{display:flex;align-items:baseline;gap:4px;letter-spacing:-.035em}.mu-bs .fv-b{padding-left:2px}.mu-sub .t{min-width:0}@media (max-width:600px){.mu-sub .t{flex:1 1 0}.mu-sub small{order:1;width:100%}}",
    ".mu-bs{font-size:13px;color:var(--mu-t3);margin-top:4px!important;word-break:keep-all}",
    ".mu-seg{flex:none;display:inline-flex;padding:2px;border-radius:9px;background:#eceff3}html[data-theme=\"dark\"] .mu-seg{background:rgba(255,255,255,.07)}html[data-theme=\"dark\"] .mu-seg button[aria-pressed=true]{background:rgba(255,255,255,.13)}",
    ".mu-seg button{border:0;background:none;font:inherit;font-size:12.5px;font-weight:500;line-height:18px;letter-spacing:-.02em;color:var(--muted,#6b7684);padding:5px 11px;border-radius:7px;cursor:pointer;white-space:nowrap}",
    ".mu-seg button[aria-pressed=true]{background:var(--surface,#fff);color:var(--ink,#191f28);font-weight:600;box-shadow:0 1px 3px rgba(0,0,0,.09)}",
    ".mu-seg button:focus-visible,.mu button:focus-visible,.mu summary:focus-visible{outline:2px solid #3182f6;outline-offset:2px}",
    ".mu-sig{padding-top:18px}.mu-cbar{display:flex;justify-content:flex-end;align-items:center;min-height:32px;margin:12px 0 10px;padding:18px 22px 0}@media (max-width:599px){.mu-sig{padding-top:16px}.mu-cbar{margin:10px 0 8px;padding:16px 6px 0}}",
    ".mu-st{display:grid;grid-template-columns:repeat(4,1fr);margin:20px 0 0;border-top:1px solid var(--mu-dv);border-bottom:1px solid var(--mu-dv);padding:16px 0}",
    ".mu-st>div{min-width:0;padding:0 4px 0 12px;border-left:1px solid var(--mu-dv)}.mu-st>div:first-child{border-left:0;padding-left:0}",
    ".mu-st .tn{display:block;border:0;background:none;padding:0;margin:0;font-size:13px;line-height:1.5;color:var(--mu-t2);white-space:nowrap;cursor:pointer;text-align:left}",
    ".mu-st .tn.en{font-size:11.5px;line-height:19.5px;letter-spacing:-.03em}",
    ".mu-st b{display:block;font-size:27px;font-weight:700;line-height:1.3;letter-spacing:-.03em}.mu-st small{display:block;font-size:12px;color:var(--mu-t3);white-space:nowrap}",
    ".mu-st .g b{color:var(--mu-gt)}",
    "@media (max-width:359px){.mu-st{grid-template-columns:1fr 1fr;row-gap:14px}.mu-st>div:nth-child(3){border-left:0;padding-left:0}}",
    ".mu-new{font-size:13px;color:var(--mu-t2);margin-top:12px!important;word-break:keep-all}.mu-new em{font-style:normal;color:var(--mu-t1);font-weight:500}",
    ".mu-gold-slot:empty{display:none}.mu-gold-slot{margin-top:18px}.mu-gold-slot+.mu-sb{margin-top:0}.mu-sb>.mu-sub:first-child{margin-top:22px!important}",
    ".mu{--k-gold:var(--sg-gold);--k-strict:var(--sg-opp);--k-multi:var(--sg-pre);--k-strong:var(--sg-buy);--kt-gold:var(--st-gold);--kt-strict:var(--st-opp);--kt-multi:var(--st-pre);--kt-strong:var(--st-buy)}",
    ".mu-bar{display:flex;gap:4px;margin:14px 0 2px}.mu-bar i{display:block;flex:1 1 0;min-width:10px;height:7px;border-radius:4px}.mu-bar .k-gold{background:var(--k-gold)}.mu-bar .k-strict{background:var(--k-strict)}.mu-bar .k-multi{background:var(--k-multi)}.mu-bar .k-strong{background:var(--k-strong)}",
    ".mu-c3 .c3{display:flex;align-items:center;gap:10px;padding:11px 0;border-bottom:1px solid var(--mu-dv)}.mu-c3 .ct{flex:none;width:82px}.mu-c3 .ct .tn{display:block;border:0;background:none;padding:2px 0;margin:-2px 0 0;font-size:12.5px;font-weight:600;line-height:1.4;white-space:nowrap;cursor:pointer;text-align:left}.mu-c3 .ct p{display:flex;align-items:baseline;gap:6px}.mu-c3 .ct p b{font-size:25px;font-weight:700;line-height:1.2;letter-spacing:-.03em}.mu-c3 .ct small{font-size:12px;color:var(--mu-t2);white-space:nowrap}",
    ".mu-c3 .k-gold .ct b,.mu-c3 .k-gold .tn{color:var(--kt-gold)}.mu-c3 .k-strict .ct b,.mu-c3 .k-strict .tn{color:var(--kt-strict)}.mu-c3 .k-multi .ct b,.mu-c3 .k-multi .tn{color:var(--kt-multi)}.mu-c3 .k-strong .ct b,.mu-c3 .k-strong .tn{color:var(--kt-strong)}",
    ".mu-c3 .nms{flex:1;min-width:0;display:flex;flex-wrap:wrap;gap:2px 14px}.mu-c3 .nms button{border:0;background:none;padding:3px 0;text-align:left;cursor:pointer;color:var(--mu-t1);max-width:100%}.mu-c3 .nms b{display:block;font-size:14.5px;font-weight:600;line-height:1.35;letter-spacing:-.03em;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.mu-c3 .nms small{display:block;font-size:11px;line-height:1.35;color:var(--mu-t3);letter-spacing:0}@media (hover:hover){.mu-c3 .nms button:hover b{text-decoration:underline;text-underline-offset:3px}}",
    ".mu-c3 .jp{flex:none;border:0;background:none;width:36px;height:44px;margin-right:-10px;display:flex;align-items:center;justify-content:center;cursor:pointer}.mu-cv{flex:none;width:12px;height:12px;color:var(--mu-t3);transition:transform .15s}.mu-cv.go{transform:rotate(-90deg);margin-left:-2px}.mu-x .xs .mu-cv{margin-left:auto;margin-right:1px}details[open]>summary .mu-cv:not(.go){transform:rotate(180deg)}.mu-c3 .jp .mu-cv{width:15px;height:15px}.g2 .gx .mu-cv{color:var(--mu-gold)}.g2 .gx[aria-expanded=true] .mu-cv{transform:rotate(180deg)}",
    ".mu-new.f{display:flex;flex-wrap:wrap;align-items:baseline;gap:0 14px;margin-top:9px!important}@media (max-width:599px){.mu-sg .mu-big{font-size:22.5px}}@media (max-width:374px){.mu-sg .mu-big{font-size:20.5px}}.mu-new .tn{border:0;background:none;padding:4px 0;font-size:inherit;font-weight:500;color:var(--mu-t2);cursor:pointer}.mu-new span{white-space:nowrap}.mu-hi{animation:muHi 1.4s ease-out}@keyframes muHi{0%,45%{box-shadow:0 0 0 3px rgba(91,134,208,.35)}100%{box-shadow:0 0 0 3px rgba(91,134,208,0)}}.mu-stk.mu-hi{border-radius:12px}@media (prefers-reduced-motion:reduce){.mu-hi{animation:none}}",
    ".mu-gc{background:var(--mu-goldbg);border:1px solid var(--mu-goldln);border-radius:20px;padding:20px 20px 6px;margin:0 0 22px;color:var(--mu-t1)}",
    ".mu-gc .gh{display:flex;align-items:center;gap:8px;color:var(--mu-gold)}.mu-gc .gh b{margin-right:auto;font-size:15px;font-weight:600;letter-spacing:-.02em}.mu-gc .gh span{font-size:13px;color:var(--mu-t3)}",
    ".mu-sp{flex:none;display:block}.mu-gc .gh .mu-sp{animation:muTw 3.6s ease-in-out infinite}@keyframes muTw{0%,100%{opacity:1}50%{opacity:.55}}@media (prefers-reduced-motion:reduce){.mu-gc .gh .mu-sp{animation:none}}",
    ".mu-gc .gt{font-size:26px;font-weight:700;line-height:1.35;letter-spacing:-.035em;margin:10px 0 18px!important}",
    ".mu-gc .gl{border-top:1px solid var(--mu-goldln);padding-top:6px}",
    ".mu-gc .gr{display:flex;align-items:center;gap:10px;width:100%;text-align:left;border:0;background:none;padding:12px 0;cursor:pointer;color:inherit}",
    ".mu-gc .gr>span{flex:1;min-width:0}.mu-gc .gr b{display:block;font-size:18px;font-weight:650;line-height:1.4;letter-spacing:-.03em}.mu-gc .gr small{display:block;font-size:13px;color:var(--mu-t2);line-height:1.5;margin-top:2px;word-break:keep-all}",
    ".mu-gc .gr>i{flex:none;width:7px;height:7px;border-right:1.6px solid var(--mu-gt);border-top:1.6px solid var(--mu-gt);transform:rotate(45deg);margin-right:3px}",
    ".mu-gd>summary{list-style:none;display:flex;justify-content:center;align-items:center;gap:7px;min-height:44px;font-size:13.5px;font-weight:500;color:var(--mu-gt);cursor:pointer}.mu-gd>summary::-webkit-details-marker{display:none}",
    ".mu-gd>summary .mu-chev{border-color:var(--mu-gt)}",
    ".mu-gd .sb-gold-wrap{padding:4px 0 14px}.mu-gd .sb-group.sb-gold{border:0;background:none;box-shadow:none;border-radius:0;padding:0;margin:0}",
    ".mu-gd .sb-gh{font-size:13px;line-height:1.6;color:var(--mu-t2);background:none;padding:0 0 10px;border:0}.mu-gd .sb-gh b{color:var(--mu-t1);font-weight:600}.mu-gd .sb-gh small{font-size:12.5px;color:var(--mu-t2)}",
    ".mu-gd .sb-goldrow{border-top:1px solid var(--mu-goldln);padding:12px 0}.mu-gd .sb-goldrow .sb-go{border:0;background:none;color:var(--mu-t1);padding:0;font-size:14.5px;font-weight:500}.mu-gd .sb-goldrow .sb-go b{font-weight:600}",
    ".mu-gd .sb-goldl{font-size:13px;line-height:1.65;color:var(--mu-t2)}.mu-gd .sb-goldl b{font-weight:600}.mu-gd .sb-note{font-size:12.5px;line-height:1.65;color:var(--mu-t3)}.mu-gd .sb-rest>summary{font-size:13px;color:var(--mu-t2)}",
    ".mu-sub{display:flex;flex-wrap:wrap;align-items:center;column-gap:8px;font-size:16px;font-weight:650;letter-spacing:-.03em;margin:28px 0 2px!important}",
    "@media(min-width:760px){.mu-list{display:grid;grid-template-columns:1fr 1fr;column-gap:48px;align-items:start}}",
    ".mu-stk{border-top:1px solid var(--mu-dv);padding:20px 0 14px;min-width:0}.mu-list>.mu-stk:first-child{border-top:0;padding-top:14px}@media(min-width:760px){.mu-list>.mu-stk:nth-child(2){border-top:0;padding-top:14px}}",
    ".mu-sh{display:flex;align-items:flex-start;gap:12px}.mu-sh .nm{flex:1;min-width:0;border:0;background:none;padding:0;margin:0;font:inherit;text-align:left;color:inherit;cursor:pointer}.mu-sh .nm .mu-chev.go{transform:rotate(-45deg);width:6px;height:6px;margin:1px 0 0 1px;flex:none}",
    ".mu-sh .nm b{display:flex;align-items:center;gap:6px;font-size:18px;font-weight:650;line-height:1.4;letter-spacing:-.03em;min-width:0}.mu-sh .nm b>span:first-child{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.mu-sh .nm b .mu-sp{color:var(--mu-gold)}",
    ".mu-sh small{display:block;font-size:12.5px;line-height:1.5;color:var(--mu-t3)}",
    ".mu-sh .pr{flex:none;text-align:right}.mu-sh .pr b{display:block;font-size:16px;font-weight:600;line-height:1.6}.mu-sh .pr .kw{font-size:12px;margin:0}.mu-sh .pr .up{color:var(--up,#e5484d)}.mu-sh .pr .down{color:var(--down,#3b82f6)}",
    ".mu-tl{display:grid;grid-template-columns:repeat(3,1fr);list-style:none;margin:16px 0 0;padding:0}",
    ".mu-tl li{position:relative;padding:17px 6px 0 0;min-width:0}",
    ".mu-tl li::before{content:\"\";position:absolute;left:9px;right:0;top:4px;height:1.5px;background:var(--mu-dv)}.mu-tl li:last-child::before{right:calc(100% - 9px)}",
    ".mu-tl li::after{content:\"\";position:absolute;left:0;top:0;width:9px;height:9px;border-radius:50%;box-sizing:border-box;border:1.6px solid #cdd3db}",
    "html[data-theme=\"dark\"] .mu-tl li::after{border-color:#55617a}",
    ".mu-tl li.on::after{background:var(--mu-blue);border-color:var(--mu-blue)}.mu-tl li[data-c=gold]::after{background:var(--k-gold);border-color:var(--k-gold)}.mu-tl li[data-c=strict]::after{background:var(--k-strict);border-color:var(--k-strict)}.mu-tl li[data-c=multi]::after{background:var(--k-multi);border-color:var(--k-multi)}.mu-tl li[data-c=strong]::after{background:var(--k-strong);border-color:var(--k-strong)}.mu-tl li.un::after{border-style:dashed}",
    ".mu-tl em{display:block;font-style:normal;font-size:12px;line-height:1.5;color:var(--mu-t3);white-space:nowrap}",
    ".mu-tl b,.mu-tl button{display:block;border:0;background:none;padding:0;margin:0;font-size:13.5px;font-weight:400;line-height:1.5;color:var(--mu-t3);white-space:nowrap;text-align:left}",
    ".mu-tl button{font-weight:600;color:var(--mu-t1);cursor:pointer}.mu-tl .g{color:var(--mu-gt)}",
    ".mu-dot{display:inline-block;flex:none;width:7px;height:7px;border-radius:50%;margin-right:7px;vertical-align:2px;box-sizing:border-box}",
    ".mu-dot.g{background:var(--mu-pos)}.mu-dot.r{background:var(--mu-cau)}.mu-dot.n{background:#cdd3db}.mu-dot.y{background:none;border:1.5px dashed var(--mu-t3)}html[data-theme=\"dark\"] .mu-dot.n{background:#55617a}",
    ".mu-b1{margin-top:12px}.mu-b1>summary{list-style:none;cursor:pointer;display:flex;align-items:center;gap:10px;min-height:32px;font-size:13.5px;color:var(--mu-t2);line-height:1.55}.mu-b1>summary::-webkit-details-marker{display:none}",
    ".mu-b1 .cs{flex:1;min-width:0;display:grid;gap:3px}.mu-b1 .cs>span{word-break:keep-all}.mu-b1 .cs b{font-weight:500;color:var(--mu-t1)}",
    ".mu-b1[open]{padding-bottom:2px}.mu-c0{font-size:13.5px;color:var(--mu-t3);margin-top:14px!important}",
    ".mu-rec{margin-top:14px;background:var(--mu-sf);border-radius:14px;padding:12px 14px 13px}",
    ".mu-rec .rh{display:flex;justify-content:space-between;gap:10px;font-size:12.5px;line-height:1.55;color:var(--mu-t2);word-break:keep-all}.mu-rec .rh small{flex:none;font-size:12.5px;color:var(--mu-t3)}",
    ".mu-rec .rg{display:grid;grid-template-columns:repeat(4,1fr);margin-top:8px}.mu-rec .rg span{display:block;font-size:12px;color:var(--mu-t3);white-space:nowrap}.mu-rec .rg b{display:block;font-size:17px;font-weight:600;line-height:1.45;letter-spacing:-.02em}",
    ".mu-rec.few .rg b{color:var(--mu-t2);font-weight:500}.mu-rec .rg .now span{color:var(--mu-blue)}.mu-rec .rg .now b{color:var(--mu-t1);font-weight:700}.mu-rec .rn{word-break:keep-all;font-size:12.5px;color:var(--mu-t3);margin-top:6px!important}",
    ".mu-idl{font-size:13.5px;color:var(--mu-t2);margin-top:12px!important;word-break:keep-all}.mu-idl b{font-weight:600;color:var(--mu-t1)}.mu-idl .k{color:var(--mu-t3);margin-right:6px}",
    ".mu-det{margin-top:6px}.mu-det>summary{list-style:none;cursor:pointer;display:inline-flex;align-items:center;gap:7px;min-height:36px;font-size:13.5px;font-weight:500;color:var(--mu-t2)}.mu-det>summary::-webkit-details-marker{display:none}",
    ".mu-chev{flex:none;width:6px;height:6px;border-right:1.6px solid var(--mu-t3);border-bottom:1.6px solid var(--mu-t3);transform:rotate(45deg);margin:-3px 3px 0;transition:transform .15s}details[open]>summary .mu-chev{transform:rotate(-135deg);margin-top:3px}",
    ".mu-card{padding:4px 0 6px}.mu-sec{font-size:14px;font-weight:600;line-height:1.5;margin:22px 0 8px!important}.mu-card>.mu-sec:first-child{margin-top:4px!important}.mu-sec small{font-weight:400;font-size:12.5px;color:var(--mu-t3);margin-left:6px}",
    ".mu-tb,.mu-rgt{width:100%;border-collapse:collapse;font-size:13px}.mu-tb th,.mu-tb td,.mu-rgt th,.mu-rgt td{padding:9px 4px;text-align:center;border-bottom:1px solid var(--mu-dv);white-space:nowrap;font-weight:400}",
    ".mu-tb th,.mu-rgt th{font-size:12px;color:var(--mu-t3);padding-top:2px}.mu-tb td:first-child,.mu-tb th:first-child,.mu-rgt td:first-child,.mu-rgt th:first-child{text-align:left;padding-left:0}",
    ".mu-tb td{color:var(--mu-t3)}.mu-tb td:first-child{color:var(--mu-t1)}.mu-tb td.on{color:var(--mu-blue);font-weight:600}.mu-tb td.go{color:var(--mu-gt);font-weight:600}.mu-tb td:last-child{text-align:right;color:var(--mu-t2);white-space:normal;word-break:keep-all;padding-right:0}",
    ".mu-rgt td.hl{color:var(--mu-blue);font-weight:600}.mu-rgt td small{display:block;font-size:12px;color:var(--mu-t3);font-weight:400}",
    ".mu-line{font-size:12.5px;color:var(--mu-t3);line-height:1.65;margin:8px 0 0!important;word-break:keep-all}.mu-none{font-size:13.5px;color:var(--mu-t3)}",
    ".mu-kv{display:grid;grid-template-columns:repeat(3,1fr);gap:0}.mu-kv>div{min-width:0;padding:0 8px 0 12px;border-left:1px solid var(--mu-dv)}.mu-kv>div:first-child{padding-left:0;border-left:0}",
    ".mu-kv span{display:block;font-size:12px;color:var(--mu-t3);word-break:keep-all}.mu-kv b{display:block;font-size:16px;font-weight:600;line-height:1.5;word-break:keep-all}.mu-kv b.un{font-size:13.5px;font-weight:400;color:var(--mu-t3)}.mu-kv small{display:block;font-size:12px;color:var(--mu-t3);word-break:keep-all}",
    ".mu-chd{margin-top:12px}.mu-chd>summary{display:inline-block;list-style:none}.mu-chd>summary::-webkit-details-marker{display:none}",
    ".mu-chart{margin-top:12px;border-radius:14px;background:var(--mu-sf);padding:12px 8px 6px}.mu-chart p{font-size:12.5px;color:var(--mu-t3);padding:0 6px 6px;word-break:keep-all}.mu-idc{position:relative;display:flex;flex-direction:column;align-items:flex-start}.mu-idc .id-leg{position:static;order:-1;border:0;background:none;padding:0 0 4px;opacity:1;letter-spacing:-.02em}.mu-idc .id-leg br:nth-of-type(-n+2){display:none}.mu-idc .id-leg i{width:8px;margin-right:3px}.mu-idc .id-leg b{margin-right:7px}.mu-idc .id-leg b:last-of-type{margin-right:0}@media(max-width:360px){.mu-idc .id-leg{font-size:9.8px}.mu-idc .id-leg b{margin-right:5px}.mu-idc .id-leg i{margin-right:2px}}.mu-idc svg{overflow:visible}",
    ".mu-tfb{display:inline-flex;gap:2px;margin:0 6px 8px;padding:2px;border-radius:9px;background:var(--mu-bg)}.mu-tfb button{font-size:12.5px;border:0;border-radius:7px;padding:4px 12px;background:none;color:var(--mu-t2);cursor:pointer}.mu-tfb button.on{background:var(--mu-sf);color:var(--mu-t1);font-weight:600}",
    ".mu .mu-daily{--text:var(--mu-t1)}.mu .mu-daily svg path[fill='#111']{fill:var(--mu-t1)}",   /* 다크에서 '마지막 봉' 글자가 묻히지 않게 */
    ".mu-daily .sb-sec2{margin:0}.mu-daily .sb-sec2>summary{display:none}",
    ".mu-acts{display:flex;gap:8px;margin-top:18px;flex-wrap:wrap}.mu-btn{font-size:13.5px;font-weight:500;color:var(--mu-t1);background:var(--mu-sf);border:0;border-radius:11px;padding:10px 15px;cursor:pointer}",
    ".mu-more-btn{display:block;width:100%;margin-top:6px;min-height:46px;font-size:14px;font-weight:500;color:var(--mu-t2);background:var(--mu-sf);border:0;border-radius:13px;cursor:pointer}",
    ".mu-how{margin-top:16px}.mu-how>summary{list-style:none;cursor:pointer;display:inline-flex;align-items:center;gap:7px;min-height:32px;font-size:12.5px;color:var(--mu-t3)}.mu-how>summary::-webkit-details-marker{display:none}",
    ".mu-how ul{margin:4px 0 0;padding:0 0 0 15px;font-size:12.5px;line-height:1.75;color:var(--mu-t2)}.mu-how li{word-break:keep-all}",
    ".mu-note{font-size:12.5px;color:var(--mu-t3);margin-top:4px!important;word-break:keep-all}",
    ".mu-dash{margin:12px 0}@media (max-width:599px){.mu-dash{margin:10px 0}}",
    ".mu-top5,.mu-moreb{padding:8px 22px}.mu-moreb{padding-top:22px}.mu-moreb>.mu-h{margin-bottom:0}",
    "@media (max-width:599px){.mu-top5{padding:6px 14px}.mu-top5>summary.mu-sum{padding-left:6px}.mu-moreb{padding-left:20px;padding-right:20px}}",
    "details>summary.mu-sum{list-style:none;display:flex;flex-wrap:wrap;align-items:center;align-content:center;column-gap:8px;row-gap:2px;min-height:66px;padding:11px 28px 11px 0;position:relative;cursor:pointer;user-select:none;font-size:15px;color:var(--mu-t1)}",
    "details>summary.mu-sum::-webkit-details-marker{display:none}",
    "details>summary.mu-sum>b{font-size:15.5px;font-weight:600;letter-spacing:-.03em;color:var(--mu-t1)}.mu-top5>summary.mu-sum>b{font-size:21px;font-weight:700}",
    "details>summary.mu-sum>.sub,details>summary.mu-sum>.market-bench-summary-main{flex:0 0 100%;margin:0;font-size:12.5px;font-weight:400;color:var(--mu-t3);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}",
    "details>summary.mu-sum::after{content:\"\";position:absolute;right:6px;top:50%;width:7px;height:7px;margin:-6px 0 0;border-right:1.6px solid var(--mu-t3);border-bottom:1.6px solid var(--mu-t3);transform:rotate(45deg);transition:transform .15s}",
    "details[open]>summary.mu-sum::after{content:\"\";transform:rotate(-135deg);margin-top:-2px}",
    ".mu-top5>.section{margin:0 0 14px}.mu-top5>.section>.section-h h2{display:none}",
    ".mu-top5 .widget{box-shadow:none;border:0;background:var(--mu-sf);border-radius:14px}.mu-top5 .wrow{border-bottom-color:var(--mu-dv)}.mu-top5 .widget-h{border-bottom:1px solid var(--mu-dv)}",
    ".mu-rows>details{border:0;border-top:1px solid var(--mu-dv);border-radius:0;background:transparent;box-shadow:none;margin:0;padding:0;overflow:visible}.mu-rows>details:first-child{border-top:0}",
    ".mu-rows>details>.mu-body{padding:0 0 16px}.mu-rows>details>.mu-body>.section{margin:0}.mu-rows>details>.mu-body>.sb-board>.section-h>h2{display:none}.mu-rows>details>.market-bench-body{border-top:0;padding:0 0 14px}",
    ".mu-basis{font-size:13.5px;color:var(--mu-t2);line-height:1.75}",
    ".mu-hkb{padding:0 22px;margin-top:6px}@media (max-width:599px){.mu-hkb{padding:0 20px}}.mu-hkb>details{border:0;background:transparent;box-shadow:none;margin:0;padding:0;border-radius:0}",
    ".mu-hkb>details>summary.mu-sum{min-height:46px;padding-top:6px;padding-bottom:6px}.mu-hkb>details>summary.mu-sum>b{font-size:13px;font-weight:500;color:var(--mu-t2)}.mu-hkb>details>summary.mu-sum>.market-bench-summary-main{font-size:12px}",
    ".mu-goldnote{font-size:12.5px;color:var(--mu-t3);margin:10px 2px 0}",
    "details>summary.mu-sum>.pl-pill,details>summary.mu-sum>.badge,details>summary.mu-sum>[class*=grade]{background:none!important;border:0!important;box-shadow:none!important;padding:0!important;font-size:13px!important;font-weight:500!important;color:var(--mu-t2)!important}",
    ".mu-pop{--mu-bg:#fff;--mu-sf:#f7f8fa;--mu-t1:#191f28;--mu-t2:#6b7684;--mu-t3:#8b95a1;--mu-dv:#ecedf0;--mu-pos:#22a06b;--mu-cau:#e16a52;--mu-blue:#3182f6;--mu-gold:var(--sg-gold);--mu-gt:var(--st-gold);--mu-pbg:#f4f6f8;color:var(--mu-t1);line-height:1.6;letter-spacing:-.02em;font-variant-numeric:tabular-nums}html[data-theme=\"dark\"] .mu-pop{--mu-bg:var(--surface);--mu-sf:var(--surface2);--mu-t1:var(--ink);--mu-t2:#a3adbe;--mu-t3:#8490a4;--mu-dv:rgba(255,255,255,.11);--mu-pos:#4cc38a;--mu-cau:#f08a74;--mu-blue:#6aa6ff;--mu-gold:var(--sg-gold);--mu-gt:var(--st-gold);--mu-pbg:var(--surface2)}",
    ".mu-ht{display:flex;align-items:center;gap:7px;min-width:0}.mu-i{position:relative;flex:none;width:16px;height:16px;border:0;background:none;padding:0;margin:0;color:var(--mu-t3);cursor:pointer;line-height:0}.mu-i::after{content:\"\";position:absolute;inset:-13px -10px}.mu-i svg{display:block;width:15px;height:15px}.mu-i[aria-expanded=true]{color:var(--mu-blue)}",
    ".mu-mkb{position:relative;flex:none;display:inline-flex;align-items:center;gap:5px;height:24px;margin:0 0 0 1px;padding:0 9px 0 3px;border:0;border-radius:12px;background:#eceff3;color:var(--mu-t2);font:inherit;font-size:12px;font-weight:600;letter-spacing:-.02em;line-height:1;white-space:nowrap;cursor:pointer}.mu-mkb::after{content:\"\";position:absolute;inset:-10px -5px -10px -2px}.mu-mkb i{display:grid;place-items:center;width:18px;height:18px;border-radius:50%;background:var(--surface,#fff);box-shadow:0 1px 3px rgba(0,0,0,.12)}.mu-mkb svg{display:block;width:11px;height:11px}.mu-mkb:not([data-mu-mkt=all]){background:#2272eb;color:#fff}.mu-mkb:not([data-mu-mkt=all]) i{background:#fff;color:#2272eb}html[data-theme=\"dark\"] .mu-mkb[data-mu-mkt=all]{background:rgba(255,255,255,.07)}html[data-theme=\"dark\"] .mu-mkb[data-mu-mkt=all] i{background:rgba(255,255,255,.16);box-shadow:none}.mu-gc[hidden]{display:none!important}",
    ".mu-sig>.mu-h{flex-wrap:wrap;gap:8px 12px}@media (max-width:429px){.mu-sig>.mu-h{column-gap:5px}.mu-seg button{padding:5px 7px}.mu-ht{gap:5px}.mu-mkb{padding:0 7px 0 3px;gap:4px}.mu-mkb i{width:17px;height:17px}html[lang=en] .mu-sig>.mu-h h2{font-size:18px}html[lang=en] .mu-seg button{padding:5px 4px;font-size:11.5px}}@media (max-width:374px){.mu-rc>summary{font-size:11px;letter-spacing:-.02em;gap:5px}}@media (max-width:350px){.mu-gs .mu-rc>summary{letter-spacing:-.045em;gap:3px}}@media (max-width:389px){.mu-sig>.mu-h h2{font-size:19.5px}.mu-seg button{padding:5px 5px;font-size:12px}html[lang=en] .mu-sig>.mu-h h2{font-size:16.5px}html[lang=en] .mu-seg button{padding:5px 3px}}",
    ".mu-gx{display:grid;grid-template-columns:repeat(3,1fr);gap:6px;margin:2px 0 18px;animation:muIn .17s ease-out}.mu-gx button{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:5px;min-height:62px;padding:10px 4px 8px;border:0;border-radius:13px;background:var(--mu-sf);color:var(--mu-t2);font-size:12.5px;font-weight:500;line-height:1.3;cursor:pointer}.mu-gx svg{width:20px;height:20px;display:block}.mu-gx .g svg{color:var(--mu-gold)}.mu-gx button[aria-expanded=true]{color:var(--mu-blue)}.mu-gx .g[aria-expanded=true]{color:var(--mu-gt)}",
    "@keyframes muIn{from{opacity:0;transform:translateY(-5px)}to{opacity:1;transform:none}}@media (prefers-reduced-motion:reduce){.mu-gx,.mu-pop{animation:none!important}}@media(min-width:760px){.mu-gx{max-width:430px}}",
    ".mu-pop{position:absolute;z-index:58;box-sizing:border-box;width:292px;max-width:calc(100vw - 24px);padding:17px 18px 14px;border-radius:16px;border:1px solid var(--mu-dv);background:var(--mu-pbg);box-shadow:0 6px 22px rgba(16,24,40,.10);font-size:13.5px;text-align:left;animation:muIn .17s ease-out;overscroll-behavior:contain}.mu-pop p{margin:0;word-break:keep-all}",
    ".mu-pop .px{position:absolute;right:8px;top:8px;width:34px;height:34px;border:0;background:none;padding:0;color:var(--mu-t3);cursor:pointer;display:grid;place-items:center}.mu-pop .pk{font-size:12.5px;color:var(--mu-t3);padding-right:30px}.mu-pop .ph{font-size:18.5px;font-weight:650;line-height:1.4;letter-spacing:-.03em;margin:1px 0 0;padding-right:18px}",
    ".mu-pop .pv{margin:12px 0 12px}.mu-pop .pv>svg{display:block;width:100%;height:auto}.mu-pop .pv small{display:block;font-size:11.5px;color:var(--mu-t3);margin-top:4px}.mu-pop .pv.two{display:grid;grid-template-columns:1fr 1fr;gap:12px}.mu-pop .pv.two svg{display:block;width:100%;height:auto}.mu-pop .pi{font-size:13.5px;color:var(--mu-t1);line-height:1.6}.mu-pop .ps{font-size:13px;color:var(--mu-t2);line-height:1.6;margin-top:4px}",
    ".mu-pop .pc{display:grid;grid-template-columns:1fr 1fr;gap:9px 14px}.mu-pop .pc span{display:block;font-size:12px;color:var(--mu-t3);line-height:1.5}.mu-pop .pc b{display:block;font-size:17px;font-weight:650;line-height:1.4;letter-spacing:-.03em;color:var(--mu-blue)}.mu-pop .pc.g b{color:var(--mu-gt);font-size:14px;font-weight:600}",
    ".mu-pop details{margin-top:8px}.mu-pop summary{list-style:none;display:inline-flex;align-items:center;gap:7px;min-height:34px;font-size:12.5px;color:var(--mu-t3);cursor:pointer}.mu-pop summary::-webkit-details-marker{display:none}.mu-pop details ul{margin:2px 0 0;padding:0 0 0 14px;font-size:12.5px;line-height:1.7;color:var(--mu-t2)}.mu-pop li{word-break:keep-all}.mu-pop .pt{font-size:12.5px;font-weight:600;color:var(--mu-t1);margin:12px 0 4px}",
    ".mu-pop .lk{border:0;background:none;padding:0;margin-top:10px;font:inherit;font-size:12.5px;color:var(--mu-blue);cursor:pointer;min-height:30px;text-align:left}.mu-pop .rel{font-size:12.5px;line-height:1.8;color:var(--mu-t2)}.mu-pop .rel b{font-weight:600;color:var(--mu-t1)}.mu-pop .rel>div{padding-left:14px;position:relative}.mu-pop .rel>div::before{content:\"\";position:absolute;left:3px;top:0;width:7px;height:.9em;border-left:1.2px solid var(--mu-t3);border-bottom:1.2px solid var(--mu-t3);opacity:.6}",
    ".mu-pop table{width:100%;border-collapse:collapse;font-size:12.5px}.mu-pop th,.mu-pop td{font-weight:400;text-align:right;padding:6px 0;border-bottom:1px solid var(--mu-dv);white-space:nowrap}.mu-pop th{font-size:11.5px;color:var(--mu-t3)}.mu-pop th:first-child,.mu-pop td:first-child{text-align:left}.mu-pop td b{font-weight:600}.mu-pop :focus-visible{outline:2px solid #3182f6;outline-offset:2px;border-radius:4px}.mu-pop:focus{outline:none}",
    ".mu-x{margin-top:16px}.mu-x>summary{list-style:none;cursor:pointer;display:block;position:relative}.mu-x>summary::-webkit-details-marker{display:none}.mu-x .xs{display:flex;align-items:center;font-size:14.5px;font-weight:600;line-height:1.5}.mu-x .xs span{font-weight:400;color:var(--mu-t3);font-size:13px;margin-left:7px}.mu-x .xs .mu-chev{margin-left:auto}.mu-x .xs.off{font-weight:500;color:var(--mu-t2)}.mu-x .xs.un{color:#a8741a}html[data-theme=\"dark\"] .mu-x .xs.un{color:#e0b160}.mu-x .xs.no{color:var(--mu-cau)}",
    ".mu-xg{display:grid;grid-template-columns:1fr 1fr;gap:0 18px;margin-top:9px}.mu-xg>div{min-width:0}.mu-xg .k{font-size:12px;color:var(--mu-t3)}.mu-xg .nn{font-size:13.5px;line-height:1.5;color:var(--mu-t1);word-break:keep-all}.mu-xg .nn.z{color:var(--mu-t3)}.mu-x[open] .mu-xn{display:none}",
    ".mu-xg .sb-thumb{display:block;margin:6px 0 7px;padding:7px 9px;border-radius:12px;background:var(--mu-sf);border:0;cursor:pointer;line-height:0}.mu-xg .sb-thumb svg{width:74px;height:auto;display:block}.mu-xg .sn{display:block;border:0;background:none;padding:0;margin:0;font-size:14.5px;font-weight:600;line-height:1.45;letter-spacing:-.025em;color:var(--mu-t1);text-align:left;word-break:keep-all;cursor:pointer}.mu-xg .sn.s{font-size:13px;font-weight:500;color:var(--mu-t2);margin-top:5px}.mu-xg .w{font-size:13px;color:var(--mu-t2);line-height:1.5;margin-top:1px!important;word-break:keep-all}.mu-xg .v{font-size:12px;color:var(--mu-t3);line-height:1.55;margin-top:3px!important;word-break:keep-all}",
    ".mu-xr{font-size:13px;color:var(--mu-t2);line-height:1.55;margin-top:9px!important;word-break:keep-all}.mu-xr button{border:0;background:none;padding:0;font-size:13px;color:inherit;cursor:pointer}",
    ".mu-dot.y{background:#e0a53a;border:0}.mu-rec .rg small{display:block;font-size:12px;color:var(--mu-t3);white-space:nowrap}",
    ".mu-mk .mu-mid{margin-bottom:14px!important}.mu-m3{display:grid;grid-template-columns:repeat(3,1fr);border-top:1px solid var(--mu-dv);border-bottom:1px solid var(--mu-dv);padding:12px 0}.mu-m3>div{min-width:0;padding:0 6px 0 12px;border-left:1px solid var(--mu-dv)}.mu-m3>div:first-child{padding-left:0;border-left:0}.mu-m3 span.k{display:block;font-size:12px;color:var(--mu-t3)}.mu-m3 i.dt{display:inline-block;font-style:normal;margin-left:5px;white-space:nowrap}.mu-m3 small i.dt{margin-left:0}.mu-m3.st .k i.dt{display:block;margin-left:0}@media(max-width:380px){.mu-m3 .k i.dt{display:block;margin-left:0}}.mu-m3 i.q{color:var(--mu-t2,inherit);font-weight:600}.mu-m3 b{display:block;font-size:15.5px;font-weight:600;line-height:1.45;letter-spacing:-.03em;word-break:keep-all}.mu-m3 small{display:block;font-size:12px;line-height:1.45;color:var(--mu-t3);word-break:keep-all}",
    ".mu-ml{padding:11px 0 0;font-size:14px;line-height:1.5}.mu-ml .k{font-size:12px;color:var(--mu-t3);display:block}.mu-ml b{font-weight:600}.mu-ml .d{color:var(--mu-t2);font-size:13.5px}.mu-ml .s{display:block;font-size:12px;color:var(--mu-t3)}.mu-go{border:0;background:none;padding:0;margin-top:10px;min-height:34px;font-size:13.5px;font-weight:500;color:var(--mu-blue);cursor:pointer}@media(min-width:760px){.mu-m2{display:grid;grid-template-columns:1fr 1fr;column-gap:48px}}",
    /* 2026-12-30 — AI 종합 분석(v2): 실제 운영 · 관찰 순위 · 과거 백테스트를 나눠 적는 칸 */
    ".mu-ai{grid-column:1/-1;margin-top:14px;padding-top:14px;border-top:1px solid var(--mu-dv)}.mu-ai .at{margin:0 0 6px;font-size:14px;font-weight:600;line-height:1.5}.mu-ai .nw{white-space:nowrap}.mu-ai i{font-style:normal}.mu-ai .ar{display:grid;grid-template-columns:86px minmax(0,1fr);column-gap:10px;padding:5px 0}.mu-ai .ar .k{line-height:21px}.mu-ai .ar .k i{display:block;font-size:11.5px;line-height:1.4}.mu-ai .ar b{display:block;line-height:21px;word-break:keep-all}.mu-ai .ar em{font-style:normal;font-weight:500;font-size:12px;color:var(--mu-t3);margin-right:4px}.mu-ai .ar .o{margin-right:7px}.mu-ai .ar small{display:block;font-size:12px;line-height:1.5;color:var(--mu-t3);word-break:keep-all}.mu-ai .up{color:var(--up,#e5484d);font-weight:600}.mu-ai .down{color:var(--down,#3b82f6);font-weight:600}",
    ".mu-ai .ab{margin-top:8px;padding:11px 14px 12px;border-radius:12px;background:var(--mu-sf)}.mu-ai .ab p{display:flex;justify-content:space-between;gap:10px;margin:0 0 6px;font-size:12px;line-height:1.5;color:var(--mu-t2)}.mu-ai .ab p i{color:var(--mu-t3)}.mu-ai .ab>div{display:grid;grid-template-columns:auto auto auto;justify-content:space-between;column-gap:12px}.mu-ai .ab span{display:block;font-size:11.5px;line-height:1.5;color:var(--mu-t3);word-break:keep-all}.mu-ai .ab b{display:block;font-size:14.5px;line-height:1.5}.mu-ai .ad>summary{list-style:none;display:flex;align-items:center;gap:6px;width:max-content;min-height:40px;font-size:13px;color:var(--mu-t2);cursor:pointer}.mu-ai .ad>summary::-webkit-details-marker{display:none}.mu-ai .ad ul{list-style:none;margin:0 0 6px;padding:0;font-size:12.5px;line-height:1.6;color:var(--mu-t2);word-break:keep-all}.mu-ai .ad li{padding:7px 0;border-top:1px solid var(--mu-dv)}.mu-ai .ad li b{display:block;font-size:12px;font-weight:500;color:var(--mu-t3)}@media(min-width:760px){.mu-ai .ag{display:grid;grid-template-columns:1fr 1fr;column-gap:48px;align-items:start}.mu-ai .ab{margin-top:4px}}",
    /* 2026-12-26 — 승률 한 줄(누르면 기존 상자) · 황금신호 종목 줄 · 교차 근거 */
    ".mu-rc{margin-top:10px}.mu-rc>summary{list-style:none;cursor:pointer;display:flex;align-items:center;gap:8px;min-height:36px;font-size:12px;line-height:1.5;color:var(--mu-t2);word-break:keep-all}.mu-rc>summary u{text-decoration:none;white-space:nowrap}.mu-rc>summary em{font-style:normal;color:#a8741a}html[data-theme=\"dark\"] .mu-rc>summary em{color:#e0b160}.mu-rc>summary::-webkit-details-marker{display:none}.mu-rc>summary b{font-weight:600;color:var(--mu-blue)}.mu-rc.few>summary b{font-weight:500}.mu-rc .mu-rec{margin-top:2px}.mu-an{animation:muIn .22s ease-out}",
    ".mu-rec .rg{grid-template-columns:none;grid-auto-flow:column;grid-auto-columns:1fr}.mu-rec .rg .top b{color:var(--mu-blue);font-weight:700}.mu-rec.few .rg .top b{font-weight:600}",
    ".mu-bx{margin-top:14px}.mu-bx .xs{white-space:nowrap}.mu-bx .xs span{white-space:normal;min-width:0;word-break:keep-all}.mu-x>summary .xs{min-height:32px}.mu-x .xs .mu-chev{margin-right:3px}.mu-xg.one{grid-template-columns:1fr}.mu-xg.one .bd{display:flex;gap:14px;align-items:center;margin-top:4px}.mu-xg.one .bd>div{min-width:0;flex:1}.mu-xg.one .sb-thumb{margin:0;flex:none}.mu-xm{font-size:12px;color:var(--mu-t3);line-height:1.6;margin-top:8px!important}",
    ".mu-gc{padding:18px 16px 6px}.mu-gc .gh b{font-size:19px;font-weight:700;line-height:1.4;letter-spacing:-.03em;color:var(--mu-t1)}.mu-gc .gl{border-top:0;padding-top:4px}.mu-gs{padding:4px 0 12px}.mu-gs+.mu-gs{border-top:1px solid var(--mu-goldln);padding-top:8px}.mu-gc .gr{align-items:flex-start}.mu-gc .gr .pr{flex:none;text-align:right}.mu-gc .gr .pr b{font-size:16px;font-weight:600;line-height:1.6}.mu-gc .gr .pr .up{color:var(--up,#e5484d)}.mu-gc .gr .pr .down{color:var(--down,#3b82f6)}.mu-gc .gr>i{transform:rotate(135deg);margin:8px 3px 0 2px;transition:transform .2s}.mu-gc .gr[aria-expanded=true]>i{transform:rotate(-45deg);margin-top:12px}",
    ".mu-gs .mu-bx{margin-top:2px}.mu-gs .mu-rec,.mu-gs .sb-thumb,.mu-gs .mu-chart{background:var(--mu-bg)!important}html[data-theme=\"dark\"] .mu-gs .mu-rec,html[data-theme=\"dark\"] .mu-gs .sb-thumb,html[data-theme=\"dark\"] .mu-gs .mu-chart,html[data-theme=\"dark\"] .mu-gs .mu-btn{background:rgba(255,255,255,.05)!important}.mu-gs .mu-card{padding-top:14px}.mu-gs .mu-btn{background:var(--mu-bg)}",
    ".mu-gc.c2{margin:0;padding:15px 16px 4px;border-radius:18px}.mu-gs.g2{padding:8px 0 4px}.g2 .gn{display:flex;align-items:flex-start;gap:10px}.g2 .nm{flex:1;min-width:0;border:0;background:none;padding:2px 0;text-align:left;color:var(--mu-t1);cursor:pointer}.g2 .nm b{display:flex;align-items:center;gap:6px;font-size:18px;font-weight:700;line-height:1.35;letter-spacing:-.03em}.g2 .nm b span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.g2 .gx .xs{white-space:nowrap}.g2 .nm small{display:block;font-size:12.5px;line-height:1.45;color:var(--mu-t3)}.g2 .pr{flex:none;text-align:right}.g2 .pr b{display:block;font-size:16.5px;font-weight:650;line-height:1.45}.g2 .pr small{display:block;font-size:12.5px;line-height:1.45}.g2 .pr .up{color:var(--up,#e5484d)}.g2 .pr .down{color:var(--down,#3b82f6)}",
    ".g2 .gx{display:block;width:100%;margin:0;border:0;background:none;padding:0;text-align:left;color:inherit;cursor:pointer}.g2 .gx .xs{display:flex;align-items:center;min-height:42px}.g2 .gx .xs span{white-space:normal;min-width:0;word-break:keep-all}.g2 .mu-gb{border-top:1px solid var(--mu-goldln);padding-top:10px}.g2 .mu-gb .mu-bx{margin-top:6px}.g2 .mu-tl{margin-top:12px}",
    ".mu-sub small{display:inline-block;white-space:nowrap;font-size:12.5px;font-weight:400;color:var(--mu-t3);letter-spacing:-.02em}@media (prefers-reduced-motion:reduce){.mu-an{animation:none}.mu-chev,.mu-gc .gr>i{transition:none}}",
    "body.mu-on .mu-topstrip{display:none}"
  ].join("");
  const st0 = document.createElement("style"); st0.id = "muCss"; st0.textContent = css; document.head.appendChild(st0);
  const stampEl = document.getElementById("stamp"), topStrip = stampEl && stampEl.closest(".strip");
  if (topStrip) topStrip.classList.add("mu-topstrip");

  /* ── 최근 거래일 재판정: 검증표·황금신호 과거 후보 도구(tools/gold-history-cands.js)와 같은 호출 순서
        (그날 행 → evaluate → 그날 종목 전체로 multiSignalRank → sbDailyTier). 원본 행은 복사해서만 쓴다. ── */
  const NB = 8;
  function recent() {
    if (MU.rec && MU.recD === state.data && MU.recO === state.overrides) return MU.rec;
    const per = new Map(), days = new Map(), hold = new Set();
    allStocks().forEach(s => {
      let hs; try { hs = histStocks(s); } catch (e) { return; }
      if (!hs || !hs.length) return;
      let blocked = new Set(); try { blocked = earningsWindowsForValidation(s, hs).blocked || blocked; } catch (e) {}
      const from = Math.max(0, hs.length - NB);
      for (let i = from; i < hs.length; i++) {
        const h = hs[i]; if (!h.last_date || !has(h.price) || !h.price || h._qa) continue;
        if (blocked.has(h.last_date)) { hold.add(h.last_date + "|" + s.ticker); continue; }
        const row = Object.assign({}, s, h); if (i > 0) withPrev(row, hs[i - 1]);
        row._prevOverallGrade = i > 0 ? evaluate(hs[i - 1]).grade : null; row.sig = evaluate(row);
        const raw = (s._hist || [])[i] || {}; row.ext_pair = raw.ext_pair != null ? raw.ext_pair : null; row.earnings_hold = false;   /* 그날 값만 */
        if (!per.has(h.last_date)) per.set(h.last_date, []);
        per.get(h.last_date).push(row);
      }
      days.set(s.ticker, hs.slice(from).map(h => h.last_date).filter(Boolean).reverse());   /* 최신 → 과거 */
    });
    const stt = new Map();
    per.forEach((rows, d) => {
      let mm = new Map(); try { mm = new Map(multiSignalRank(rows).map(x => [x.ticker, x])); } catch (e) {}
      rows.forEach(r => { let tier = null; try { tier = sbDailyTier(r, mm); } catch (e) {} stt.set(d + "|" + r.ticker, { tier: tier, row: r }); });
    });
    MU.recD = state.data; MU.recO = state.overrides;
    return (MU.rec = { st: stt, days: days, hold: hold, gp: new Map() });
  }
  const tierKey = t => (t === "💡 기회신호" ? "strict" : t === "정밀신호" ? "multi" : t === "매수신호" ? "strong" : "");
  /* 황금신호: 오늘 = 신호판이 이미 계산해 둔 결과(SB_GOLD). 지난 날 = 같은 함수로 그날 행을 다시 본 것.
     미장의 장중 ▲ 조건은 이미 받아 둔 5분봉이 있을 때만 확인하고, 없으면 '후보(장중 미확인)'로 둔다 — 여기서 새로 받지 않는다. */
  function goldToday(s) {
    try {
      const c = (SB_GOLD.cands || []).find(x => x.s.ticker === s.ticker); if (!c) return "off";
      if (c.kr) return "on";
      const r = SB_GOLD.m.get(sbGoldKey(s)); if (!r || r.err) return "cand";
      return r.ok ? "on" : r.r && r.r.kind === "none" ? "off" : "cand";
    } catch (e) { return null; }
  }
  function goldPast(s, x, d, R) {
    const key = d + "|" + s.ticker; if (R.gp.has(key)) return R.gp.get(key);
    let v = "off", keep = true;
    try {
      const r = x.row;
      if (goldRankOk(r.ticker) && goldMarketOk(r, d, x.tier)) {
        const items = sbItemsFor(r, { main: true }), pats = items.filter(y => !y.site && !y.noGold && (y.kind === "green" || y.kind === "blue"));
        const kr = isKr(r), band = kr && goldKrBand(r);
        if (pats.length || band) {
          if (kr) v = "on";
          else { keep = false; const c = ID.cache.get(s.ticker); if (c && c.d) { const q = idLastSignalOn(c.d, d); v = q && q.kind === "rb" ? "on" : q && q.kind === "none" ? "off" : "cand"; } else v = "cand"; }
        }
      }
    } catch (e) { v = null; keep = false; }
    if (keep) R.gp.set(key, v);
    return v;
  }
  function histOf(s, mm) {
    const R = recent(), ds = (R.days.get(s.ticker) || []).slice();
    if (ds[0] !== s.last_date) ds.unshift(s.last_date);
    const lab = [], gold = [];
    ds.forEach((d, i) => {
      if (i === 0) { if (s.earnings_hold) { lab.push("hold"); gold.push(null); } else { let t = null; try { t = sbDailyTier(s, mm); } catch (e) {} lab.push(tierKey(t)); gold.push(goldToday(s)); } return; }
      const k = d + "|" + s.ticker;
      if (R.hold.has(k)) { lab.push("hold"); gold.push(null); return; }
      const x = R.st.get(k); if (!x) { lab.push(null); gold.push(null); return; }
      lab.push(tierKey(x.tier)); gold.push(x.tier ? goldPast(s, x, d, R) : "off");
    });
    return { ds: ds, lab: lab, gold: gold };
  }
  /* 켜진 날: 꺼짐 → 켜짐으로 바뀐 날만 '켜짐'. 그 전날 기록이 없으면(이력 부족·실적 대기) '확인'까지만 말한다. */
  function onset(arr, isOn) {
    let i0 = -1; for (let i = 0; i < Math.min(3, arr.length); i++) if (isOn(arr[i]) === true) { i0 = i; break; }
    if (i0 < 0) return null;
    let j = i0; while (j + 1 < arr.length && isOn(arr[j + 1]) === true) j++;
    const prev = j + 1 < arr.length ? isOn(arr[j + 1]) : null;
    return { last: i0, from: j, known: prev === false, over: j + 1 >= arr.length && arr.length >= NB, now: isOn(arr[0]) };
  }
  const ON = {
    strong: v => (v == null || v === "hold" ? null : v === "strong" || v === "strict" || v === "multi"),
    strict: v => (v == null || v === "hold" ? null : v === "strict"),
    multi: v => (v == null || v === "hold" ? null : v === "multi"),
    gold: v => (v === "on" ? true : v === "off" ? false : null)
  };
  function onStr(o, gold) {
    let a = o.known ? K(dl(o.from) + (gold ? " 발생" : " 켜짐"), (gold ? "fired " : "turned on ") + dl(o.from)) : o.over ? K(o.from + "거래일 넘게 유지", "on for " + o.from + "+ days") : K(dl(o.from) + " 확인", "seen " + dl(o.from));
    if (o.over) return a;
    if (o.last === 0 && o.from > 0) a += K(" · 유지 중", " · still on");
    if (o.last > 0) a += o.now === false ? K(" · 오늘 꺼짐", " · off today") : K(" · 오늘 미확인", " · today unconfirmed");
    return a;
  }
  function sigRows() {
    let mm = null; try { mm = new Map(currentMultiRanked().map(x => [x.ticker, x])); } catch (e) {}
    const out = [];
    visible().forEach(s => {
      if (s._benchmark) return;
      const H = histOf(s, mm), on = { strong: onset(H.lab, ON.strong), strict: onset(H.lab, ON.strict), multi: onset(H.lab, ON.multi), gold: onset(H.gold, ON.gold) };
      const cand = H.gold.slice(0, 3).indexOf("cand");
      if (!on.strong && !on.gold) return;
      const t0 = H.lab[0], g0 = H.gold[0];
      const C = crossOf(s), S = Object.assign(stOf(C), { buy: buyNear(on) });

      const both = S.both;
      const rank = g0 === "on" ? 0 : both ? 1 : t0 === "strict" ? 2 : t0 === "multi" ? 3 : t0 === "strong" ? 4 : 5 + (on.strong ? on.strong.last : 3);
      out.push({ s: s, H: H, on: on, cand: cand, rank: rank, C: C, S: S });
    });
    out.sort((a, b) => a.rank - b.rank || (a.s.ticker < b.s.ticker ? -1 : 1));
    return out;
  }
  /* 오늘의 신호 = 🚦 신호판이 쓰는 sbItemsFor(s,{main:true}) · 캔들 신호 = 🕯 캔들·패턴 신호 위젯이 쓰는 patternWidgetRows([s]).
     두 기존 기능의 결과를 그대로 읽는다. 자료가 없으면 OFF가 아니라 '미확인'. */
  function crossOf(s) {
    const o = { items: null, groups: [], pw: undefined };
    try {
      const it = sbItemsFor(s, { main: true }); it.forEach(x => { x._cau = x.kind === "green" && hasVolCaution(x.s); });
      const by = {}; it.forEach(x => { (by[x.kind] = by[x.kind] || []).push(x); });
      o.groups = SB_ORDER.filter(k => by[k]).map(k => by[k].sort((a, b) => ((b.good || b.research || b.rare) ? 1 : 0) - ((a.good || a.research || a.rare) ? 1 : 0)));
      o.items = s.pat != null || it.length ? it : null;
    } catch (e) { o.items = null; }
    try { const r = patternWidgetRows([s])[0]; o.pw = r || (s.pat != null ? null : undefined); } catch (e) { o.pw = undefined; }
    return o;
  }
  const sbName = g => { const names = [...new Set(g.map(y => y.name.replace(/ \(사이트 판정\)| \(희귀 고적중 후보\)/g, "")))]; return { ic: SB_KIND[g[0].kind].icon, nm: names[0], more: names.length - 1 }; };

  /* 장중 자료 — 사용자가 이미 조회해 둔 5분봉(ID.cache)만 읽는다. 여기서 새로 받지 않는다. */
  const IDM = new Map();
  function intraday(s) {
    try {
      const c = ID.cache.get(s.ticker); if (!c || !c.d) return null;
      const now = Date.now() / 1000, key = (c.at || 0) + "|" + Math.floor(now / 60), m = IDM.get(s.ticker);
      if (m && m.k === key) return m.v;
      const v = intraday0(s, c, now); IDM.set(s.ticker, { k: key, v: v }); return v;
    } catch (e) { return null; }
  }
  const IDD = new WeakMap();
  function idDay(t, c, A, now) {
    if (IDD.has(c.d)) return IDD.get(c.d); let v = null;
    try {
      const st = idStarEvents({ ...c.d, w52lo: idW52Lo(t) }, now), TS = idTrialStars(t, A, st), trk = A.kr ? "kr20" : "us0", G = idSig55(t, c.d, A, { stars0: st, SV: TS ? TS.stars : st, hid: TS ? TS.hid : [], TRB: idTrialRb(t, c.d, A), trk });
      const show = G.show.flatMap(e => e.items.map(q => idStarGateRow(q, trk)).filter(q => q.ok).map(q => ({ nm: "⭐ " + (q.c.pat || q.c.name || q.id), h: q.hz, hit: q.hit, n: q.n, ts: e.ts, m: e.m, at: idHM(e.m + 5) })));
      v = { rs: G.rs.concat(show).sort((a, b) => a.ts - b.ts), pend: !!(G.ks && G.ks.pend) };
    } catch (e) {}
    IDD.set(c.d, v); return v;
  }
  function intraday0(s, c, now) {
    try {
      const A = idMtf(c.d, now); if (!A) return null;
      const D5 = A.tf[5].filter(r => r.done && r.day === A.lastDay), last = D5[D5.length - 1];
      let row = null; try { row = idScanRow(s.ticker, s.name, c.d, now); } catch (e) {}
      /* 전체 조회(idScanRow)는 장중에만 신호를 찾는다. 장이 끝난 날은 개별 차트와 같은 idSig55로 그날 하루를 본다 — 안 본 것을 '신호 없음'이라고 쓰지 않기 위해서 */
      const day = row && row.rs ? { rs: row.rs, pend: !!row.ksPend } : !A.open && !A.settling ? idDay(s.ticker, c, A, now) : null;
      const rs = day && day.rs.length ? day.rs[day.rs.length - 1] : null, sig = rs && rs.hit >= 55 ? rs : null;
      const bar = sig ? D5.find(r => r.ts === sig.ts) : null;
      const tfm = {}; [5, 15, 30].forEach(m => { try { tfm[m] = (A.tf[m] || []).filter(r => r.done && r.day === A.lastDay); } catch (e) { tfm[m] = []; } });
      return { day: A.lastDay, open: !!A.open, rows: D5, tf: tfm, last: last, gap: last && last.vw > 0 ? (last.c / last.vw - 1) * 100 : null, sig: sig, px: bar ? bar.c : null, scanned: !!day, pend: !!(day && day.pend), A: { T: A.T, P: A.P, E: A.E } };
    } catch (e) { return null; }
  }
  const px = (s, v) => { try { return idPxW(s.ticker, v); } catch (e) { return String(v); } };
  /* 마지막 거래일 장중 흐름 네 칸 — 장중 화면(idMtf)이 이미 낸 판정을 짧은 말로 옮기기만 한다. 판정이 없으면 '미확인'.
     VWAP = 마지막 확정 5분봉 종가와 VWAP, 재돌파 = 그날 VWAP 아래에서 위로 다시 넘은 마지막 시각(장중 화면의 'VWAP 교차'와 같은 정의)
     30분 = T.dir · 15분 = P.broken/held/breakout/pull · 5분 = E(재돌파 조건 충족 봉), 실패 = 그 봉의 저가(기존 무효화 기준) 아래로 마감. 장중에는 "마감" 대신 "지금"으로 적는다. [칸, 짧은 말, 자세히, 색, 표 안의 값] */
  function idFlow(s, I) {
    if (!I || !I.A || !I.last) return null; const D = I.rows, l = I.last, T0 = I.A.T, P = I.A.P || {}, E0 = I.A.E || {}, hm = m => idHM(m), un = K("미확인", "n/a"), f = v => px(s, v), o = [], e1 = I.open ? K("지금", "now") : K("마감", "closed");
    let xu = null, xd = null; for (let i = 1; i < D.length; i++) { const a = D[i - 1], b = D[i]; if (a.vw == null || b.vw == null) continue; if (a.c <= a.vw && b.c > b.vw) xu = b; if (a.c >= a.vw && b.c < b.vw) xd = b; }
    if (l.vw == null || !(l.vw > 0)) o.push(["vw", `VWAP ${un}`, K("거래량이 없어 계산하지 못했어요", "no volume to compute it"), "n"]);
    else { const up = l.c > l.vw, g = `${I.gap >= 0 ? "+" : ""}${I.gap.toFixed(1)}%`; o.push(["vw", up ? (xu ? K("VWAP 재돌파", "VWAP reclaimed") : K("VWAP 위", "above VWAP")) : K("VWAP 아래", "below VWAP"), up ? (xu ? K(`${hm(xu.m + 5)}에 다시 넘어 위에서 ${e1}(${g})`, `reclaimed at ${hm(xu.m + 5)}, ${e1} above (${g})`) : K(`내내 위에서 ${e1}(${g})`, `${e1} above (${g})`)) : xd ? K(`${hm(xd.m + 5)}에 내려와 아래에서 ${e1}(${g})`, `lost at ${hm(xd.m + 5)}, ${e1} below (${g})`) : K(`내내 아래에서 ${e1}(${g})`, `${e1} below (${g})`), up ? "b" : "y"]); }
    o.push(!T0 ? ["m30", K("30분 미확인", "30m n/a"), K("확정된 30분봉이 20개보다 적어요", "fewer than 20 closed 30-minute bars"), "n"] : T0.dir === "up" ? ["m30", K("30분 상승", "30m up"), K("상승 추세", "uptrend"), "b"] : T0.dir === "down" ? ["m30", K("30분 하락", "30m down"), K("하락 추세", "downtrend"), "y"] : ["m30", K("30분 횡보", "30m flat"), K("방향이 뚜렷하지 않아요", "no clear direction"), "n"]);
    const S = P.S != null ? `${f(P.S)}` : ""; o.push(P.atr == null ? ["m15", K("15분 미확인", "15m n/a"), K("확정된 15분봉이 모자라요", "not enough 15-minute bars"), "n"] : P.broken ? ["m15", K("15분 지지 이탈", "15m support lost"), K(`지지 기준 ${f(P.inv)} 아래로 마감`, `closed below ${f(P.inv)}`), "y"] : P.breakout ? ["m15", K("15분 저항 돌파", "15m breakout"), K(`그날 고점 ${f(P.R)}을 넘어 마감`, `closed above the day's high ${f(P.R)}`), "b"] : P.held ? ["m15", K("15분 지지 확인", "15m support held"), K(`${S}에서 버티고 마감`, `held ${S}`), "b"] : P.pull ? ["m15", K("15분 지지 시험", "15m testing support"), K(`고점에서 밀려 ${S ? S + " " : ""}지지를 확인하는 중`, `pulling back${S ? " toward " + S : ""}`), "n"] : S ? ["m15", K("15분 지지 위", "15m above support"), K(`지지 ${S} 위에서 움직임${P.R != null ? `, 저항 ${f(P.R)}` : ""}`, `above ${S}${P.R != null ? `, resistance ${f(P.R)}` : ""}`), "n"] : ["m15", K("15분 지지 없음", "15m no support"), K("가격 아래에 가까운 지지가 없어요", "no support below price"), "n"]);
    const Z = (E0.bars || []), z = Z[Z.length - 1]; o.push(E0.early ? ["m5", K("5분 미확인", "5m n/a"), K("장 시작 30분은 판정하지 않아요", "first 30 minutes are not judged"), "n"] : z ? (l.c < z.low ? ["m5", K("5분 돌파 실패", "5m breakout failed"), K(`${hm(z.m + 5)}에 넘었지만 그 봉 저가 ${f(z.low)} 아래로 마감`, `broke out at ${hm(z.m + 5)}, then closed below ${f(z.low)}`), "y"] : ["m5", K("5분 돌파", "5m breakout"), K(`${hm(z.m + 5)}에 거래량과 함께 다시 넘음`, `broke out on volume at ${hm(z.m + 5)}`), "b"]) : ["m5", K("5분 돌파 대기", "5m waiting"), E0.near ? K(`단기선은 넘었지만 ${[!E0.near.candle && "봉 모양", !E0.near.vol && "거래량"].filter(Boolean).join("·")}이 모자라요`, "crossed the short average without enough volume or body") : K("아직 다시 넘은 봉이 없어요", "no breakout bar yet"), "n"]);
    const SH = { "VWAP 재돌파": "재돌파", "VWAP 위": "위", "VWAP 아래": "아래" }, SE = { "VWAP reclaimed": "reclaimed", "above VWAP": "above", "below VWAP": "below", "15m support lost": "lost", "15m support held": "held", "15m testing support": "testing", "15m above support": "above", "15m no support": "none", "5m breakout failed": "failed" };
    o.forEach(q => { q[4] = q[1].endsWith(un) ? un : K(SH[q[1]] || q[1].replace(/^\d+분 /, ""), SE[q[1]] || q[1].replace(/^\d+m /, "")); });
    return { day: I.day, old: I.day < s.last_date, q: o, line: o.map(v => v[1]).join(" · ") };
  }
  function chartCap(s, I) {
    const g = I.gap == null ? "" : K("VWAP 대비 ", "vs VWAP ") + (I.gap >= 0 ? "+" : "") + I.gap.toFixed(2) + "% · VWAP " + K(I.gap >= 0 ? "위" : "아래", I.gap >= 0 ? "above" : "below");
    return `<p>${T("5분봉 · VWAP · 이동평균선 · 거래량" + (I.sig ? " · ▲ 신호 위치" : ""), "5-min bars · VWAP · moving averages · volume" + (I.sig ? " · ▲ signal" : ""))}${g ? " · " + T(g, g) : ""} · <span data-noi18n>${md(I.day)}</span></p>`;
  }

  /* ══ 2026-12-25 수정 명세(v3) ══ 신호등 · 충족 여부별 차등 표시 · 독립 검증 성과 · 종목별 경과일 성과.
     전부 기존 함수의 결과를 읽기만 한다. 새 점수·결합 승률·새 캔들 판별을 만들지 않는다. */
  const TRX = s => { try { return (EN() && s && window.__i18n && window.__i18n.tr) ? (window.__i18n.tr(s) || s) : s; } catch (e) { return s; } };
  const isBull = k => k === "green" || k === "blue";
  const nf = n => { try { return Number(n).toLocaleString("en-US"); } catch (e) { return String(n); } };
  const dot = c => `<i class="mu-dot ${c}" aria-hidden="true"></i>`;
  const clean = n => String(n || "").replace(/ \(사이트 판정\)| \(희귀 고적중 후보\)/g, "");
  const VF_MIN = 30;   /* 기존 신호판의 '표본 부족' 기준(30건 미만)과 같은 값 — 이보다 적으면 숫자를 내지 않는다 */
  /* 독립 검증 성과: 그 신호 유형의 기존 검증 기간별 성과 중 최고 적중률(전체 종목 기준). 두 신호의 값을 합치거나 곱하지 않는다. */
  function bestOf(x) {
    try {
      if (x.rare) return null;
      if (x.site) {
        const S0 = sbSiteStats(), r = S0 && S0[x.code === "SITE_rev" ? "rev" : "pull"]; let b = null;
        [1, 3, 5, 7, 10, 20].forEach(h => { const q = r && r[h]; if (q && q.n >= VF_MIN && has(q.rate) && (!b || q.rate > b.rate)) b = { h: h, rate: q.rate, n: q.n, e: has(q.wins) && has(q.losses) ? q.wins + q.losses : null }; });
        return b ? Object.assign(b, { up: true }) : null;
      }
      const st = x.stat; if (!st || !(st.n >= VF_MIN)) return null;
      let b = null; [[5, st.hit5], [10, st.hit10]].forEach(a => { if (has(a[1]) && (!b || a[1] * 100 > b.rate)) b = { h: a[0], rate: Math.round(a[1] * 1000) / 10, n: st.n }; });
      return b ? Object.assign(b, { up: isBull(x.kind) }) : null;
    } catch (e) { return null; }
  }
  function bestPw(s, pw) {
    try {
      if (s.leveraged || (typeof LEVERAGED !== "undefined" && LEVERAGED[s.ticker])) return null;
      const st = sbStat(pw.code, s.category); if (!st || !(st.n >= VF_MIN)) return null;
      let b = null; [[5, st.hit5], [10, st.hit10]].forEach(a => { if (has(a[1]) && (!b || a[1] * 100 > b.rate)) b = { h: a[0], rate: Math.round(a[1] * 1000) / 10, n: st.n }; });
      return b ? Object.assign(b, { up: pw.p >= 3 }) : null;
    } catch (e) { return null; }
  }
  /* 오늘의 신호·캔들 신호의 당일 상태 — 기존 분류(SB_KIND 색 · 캔들·패턴 신호의 기존 우선순위)를 그대로 읽는다 */
  function stOf(C) {
    const bull = C.groups.filter(g => isBull(g[0].kind)), risk = C.groups.filter(g => !isBull(g[0].kind)), pw = C.pw || null;
    return bothOf({ tUn: C.items == null, cUn: C.pw === undefined, bull: bull, risk: risk, pw: pw, cBull: !!(pw && pw.p >= 3), cRisk: !!(pw && pw.p < 3) });
  }
  /* 오늘의 신호판과 캔들·패턴 신호는 같은 원본 코드(s.pat)를 읽는다 → 같은 코드가 양쪽에 뜨면 '한 조건'이다. 두 번 세지 않는다. */
  function bothOf(S) {
    const other = g => g.some(x => !S.pw || x.code !== S.pw.code);
    S.same = !!(S.pw && S.bull.concat(S.risk).some(g => g.some(x => x.code === S.pw.code)));
    S.bullX = S.bull.filter(other); S.riskX = S.risk.filter(other);
    S.both = S.cBull && S.bullX.length > 0;
    return S;
  }
  const pwName = pw => (typeof SB_NAMES !== "undefined" && SB_NAMES[pw.code]) || pw.why || pw.label;
  /* 오늘의 신호 — 신호판의 기존 캔들 그림(실제 최근 5거래일 일봉) · 실제 신호 이름 · 기존 분류 · 판정 근거 한 줄 · 신호등 · 독립 검증 성과 */
  /* 판정 근거 한 줄의 영어 — 기존 번역 결과에서 빠지는 앞부분만 채운다(숫자는 그대로) */
  const whyEn = w => TRX(w).replace("[추세]", "[Trend]").replace("[반등]", "[Rebound]").replace(/(\d+)일선 위 ([\d.]+)%에서 거래량 ([\d.]+)배로 횡보/, "sideways $2% above the $1-day line on $3x volume");
  /* ══ 오늘의 신호 × 캔들 신호 교차 여부 ══ 두 기존 기능의 결과를 나란히 읽기만 한다. 접힌 상태에서도 항상 보인다.
     확률·점수를 만들지 않고, 같은 조건(같은 코드)이 양쪽에 뜨면 한 번만 센다. '주의 안내'는 방향 신호가 아니라서 충돌로 세지 않는다. */
  function xState(S) {
    if (S.tUn || S.cUn) return "un";
    const bear = S.cRisk || S.risk.some(g => g[0].kind === "orange" || g[0].kind === "red"), bull = S.bull.length > 0 || S.cBull;
    if (bull && bear) return "clash";
    if (xParts(S).length > 1) return S.both ? "ok" : "sig";
    return S.cBull && S.bull.length ? "both" : S.bull.length ? "today" : S.cBull ? "candle" : "none";
  }
  /* 2026-12-26 사용자 규칙: 최근 3거래일 안에 켜진 매수 신호(황금·강한다중·다중·강한매수) + 오늘 뜬 오늘의 신호나 캔들 신호 = 교차.
     오늘의 신호는 '반등·추세 강한매수'(x.site)도 센다. 오늘의 신호와 캔들 신호가 같은 코드면 한 번만 센다. */
  function xParts(S) {
    const R = xRows(S), site = R.up.some(x => x.site), up = R.up.filter(x => !x.site).concat(R.up.filter(x => x.site)), nm = v => E(EN() ? TRX(clean(v)) : clean(v)), a = [];
    if (!S.buy && !site) return a;   /* 최근 매수 신호가 없으면 오늘의 신호와 캔들 신호가 함께 떠도 교차가 아니다 */
    a.push(L(S.buy || "strong"));
    if (up.length) a.push(nm(up[0].name) + (up.length > 1 ? K(` 외 ${up.length - 1}개`, ` +${up.length - 1}`) : ""));
    if (S.cBull && !R.dupC) a.push(nm(pwName(S.pw)));
    return a;
  }
  /* 교차 한 줄에 쓸 값 [점 색, 이름, 덧붙임, 칸 모양] */
  function xLab(S) { const st = xState(S), t = XT[st]; if (st === "ok" || st === "sig") { const a = xParts(S), n = a.length - 1; return ["g", K(`교차 ${n}개 충족`, `${n} overlap${n > 1 ? "s" : ""}`), a.join(" × "), ""]; } return [t[0], K(t[1], t[2]), t[4] ? K(t[4], t[5]) : "", t[3]]; }
  const XT = { ok: ["g", "교차 충족", "Overlap", ""], sig: ["g", "교차 충족", "Overlap", ""], today: ["n", "교차 미충족", "Not met", " off", "오늘의 신호만", "today's signal only"], candle: ["n", "교차 미충족", "Not met", " off", "캔들 신호만", "candle signal only"],
    both: ["n", "교차 미충족", "Not met", " off", "최근 신호 없음", "no recent signal"], none: ["n", "교차 없음", "Neither", " off"], clash: ["r", "방향 불일치", "Signals conflict", " no"], un: ["y", "확인 불가", "Cannot confirm", " un"] };
  const CV = c => `<svg class="mu-cv${c || ""}" viewBox="0 0 12 12" aria-hidden="true"><path d="M2.6 4.3 6 7.7l3.4-3.4" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>`;   /* 테두리로 그린 화살표는 절전모드에서 흐려진다 → 글자색 그림 */
  const xLine = (S, chev) => { const t = xLab(S); return `<p class="xs${t[3]}" data-noi18n>${dot(t[0])}${t[1]}${t[2] ? `<span>${t[2]}</span>` : ""}${chev ? CV() : ""}</p>`; };
  /* 신호가 무엇을 보고 켜졌는지 한 줄(정의는 pattern_flags.py 그대로 · 종류: ma 이동평균선 / shape 캔들 모양 / ind 지표). 전체 조건·원문은 신호 이름을 누르면 나온다 */
  const SH = {
    SITE_rev: ["하락 뒤 반등 조건", "Rebound after a fall", "ind"], SITE_pull: ["상승 중 눌림목 조건", "Dip in an uptrend", "ma"],
    B_DIVUP: ["RSI 저점이 높아짐", "Higher RSI low", "ind"], B_ENGULF: ["전날 음봉을 감싼 양봉", "Up candle engulfs the prior down candle", "shape"], B_HAMMER: ["아래꼬리가 긴 반등 모양", "Long lower wick", "shape"], B_MSTAR: ["음봉·작은 봉·양봉 반전", "Three-candle reversal", "shape"],
    B_VOLUP: ["거래량이 붙은 양봉", "Up candle on volume", "shape"], B_SUPPORT: ["120일 저점 부근 반등", "Bounce near the 120-day low", "ind"], B_STOCH: ["스토캐스틱 20 이하에서 상향", "Stochastic turned up below 20", "ind"], B_BBLO: ["볼밴 하단 안으로 복귀", "Back inside the lower band", "ind"],
    B_MA5: ["5일선 위 이틀 유지", "Two days above the 5-day line", "ma"], B_G520: ["단기 추세 전환", "Short-term trend turn", "ma"], U_MA20: ["20일선 회복", "Back above the 20-day line", "ma"], U_BREAK: ["거래량 1.5배로 새 고점", "New high on 1.5x volume", "ind"],
    U_G520: ["단기 추세 전환", "Short-term trend turn", "ma"], U_G2060: ["중기 추세 전환", "Mid-term trend turn", "ma"], U_PULL: ["눌림 뒤 5일선 회복", "Regained the 5-day line after a dip", "ma"],
    O_RSI: ["단기 과열", "Short-term overheating", "ind"], O_EXT: ["밴드 위로 크게 벗어남", "Far above the band", "ind"], O_TURN: ["과열 뒤 힘이 약해짐", "Fading after overheating", "shape"], O_VOLSTALL: ["거래량 급증 뒤 정체", "Stalling after a volume spike", "ind"],
    X_ESTAR: ["고점 반전 모양", "Reversal shape at a high", "shape"], X_TOPBEAR: ["고점에서 크게 밀린 음봉", "Large down candle at a high", "shape"], X_SUPBREAK: ["20일 저점 이탈", "Broke the 20-day low", "ind"], X_DIVDN: ["RSI 고점이 낮아짐", "Lower RSI high", "ind"], X_MA60: ["60일선 이탈", "Fell below the 60-day line", "ma"],
    D_SEMI: ["밴드 밖 십자형", "Doji outside the band", "shape"], D_SKH: ["긴 윗꼬리", "Long upper wick", "shape"], D_QUANT: ["밴드 안으로 되밀림", "Pushed back inside the band", "ind"], T_HOUSE: ["밴드 밖 · 거래량 1.5배", "Outside the band on 1.5x volume", "ind"], T_QUANTUM: ["밴드 밖에서 힘이 약해짐", "Fading outside the band", "shape"],
    R_BLOW: ["급등 뒤 대량 음봉", "Heavy down candle after a surge", "shape"], R_MA20: ["20일선에서 25% 이상 위", "25%+ above the 20-day line", "ma"], R_MA200: ["200일선에서 80% 이상 위", "80%+ above the 200-day line", "ma"], R_PARA: ["급등 뒤 20일선 첫 이탈", "First break of the 20-day line after a surge", "ma"]
  };
  const shOf = c => SH[c] || (/^M_/.test(c || "") ? ["테마별 저점 반등 규칙", "Theme-specific rebound rule", "ind"] : null);
  /* 기존 판정(verdict)을 짧게 — 원문 문장은 신호 이름 팝업에 그대로 있다 */
  const VS = { "평소와 비슷": ["평소 대비 개선 미미", "little better than usual"], "표본 부족": ["표본 부족", "too few cases"], "최근 재현 안 됨": ["최근 재현 안 됨", "not repeated recently"], "손익비 나쁨": ["손실 폭이 더 컸음", "losses were larger"], "검증 부족": ["최근 표본 적음", "few recent cases"], "검증 완료": ["평소보다 나았음", "better than usual"], "검증됨": ["평소보다 나았음", "better than usual"], "75% 달성": ["평소보다 나았음", "better than usual"], "연구 후보": ["연구 후보", "research candidate"] };
  const vS = v => { const q = VS[v]; return q ? K(q[0], q[1]) : ""; };
  /* 검증 한 줄 — 전체 종목 기준 거래일 · 적중률 · 표본. 보합을 뺀 검증이면 실제 계산에 쓴 건수를 따로 적는다 */
  const vfS = (b, verdict) => { const v = vS(verdict); return `<p class="v" data-noi18n>${b ? K(`${b.h}거래일 · ${b.up ? "" : "하락 "}적중률 ${b.rate}% · ${nf(b.n)}건${b.e != null && b.e !== b.n ? `(보합 제외 ${nf(b.e)}건)` : ""}`, `${b.h}d · ${b.up ? "" : "down "}hit rate ${b.rate}% · ${nf(b.n)} cases${b.e != null && b.e !== b.n ? ` (${nf(b.e)} excl. flat)` : ""}`) : K("검증 자료 없음", "No validation data")}${v ? " · " + v : ""}</p>`; };
  /* 소표본 연구 후보 — 기존 시험 구간 값 "74%(24)"를 그대로 읽을 수 있을 때만 숫자를 적는다 */
  function vfRare(r) { const m = /^(\d+)%\((\d+)\)$/.exec(r.te || ""); return `<p class="v" data-noi18n>${m && r.h ? K(`${r.h}거래일 · 적중률 ${m[1]}% · ${m[2]}건 · `, `${r.h}d · hit rate ${m[1]}% · ${m[2]} cases · `) : ""}${K("소표본 연구 후보", "small-sample research candidate")}</p>`; }
  /* 이동평균선 신호의 그림 — 그 종목의 실제 종가(ohlc60)로 그린 5·20일선. 봉이 모자라면 실제 일봉 그림을 쓴다 */
  function maMini(s, code) {
    try {
      const D = (s.ohlc60 || []).filter(r => r && has(r[4])).map(r => r[4]), n = 14, two = code === "B_G520" || code === "U_G520", ps = two ? [5, 20] : code === "B_MA5" || code === "U_PULL" ? [5] : code === "U_MA20" ? [20] : null;
      if (!ps || D.length < n + 20) return "";
      const sma = (p, i) => { let a = 0; for (let j = i - p + 1; j <= i; j++) a += D[j]; return a / p; }, ix = []; for (let i = D.length - n; i < D.length; i++) ix.push(i);
      const L1 = ps.map(p => ix.map(i => sma(p, i))), px0 = two ? [] : [ix.map(i => D[i])], all = [].concat.apply([], L1.concat(px0)), hi = Math.max.apply(null, all), lo = Math.min.apply(null, all), rg = hi - lo || 1;
      const X = i => 3 + i * 43 / (n - 1), Y = v => 3 + (hi - v) / rg * 24, P = (a, c, w) => `<polyline points="${a.map((v, i) => X(i).toFixed(1) + "," + Y(v).toFixed(1)).join(" ")}" fill="none" stroke="${c}" stroke-width="${w}" stroke-linejoin="round" stroke-linecap="round"/>`;
      return `<svg viewBox="0 0 49 30" width="49" height="30" role="img" aria-label="${E(two ? K("실제 5·20일 이동평균선", "Real 5- and 20-day averages") : K("실제 종가와 이동평균선", "Real closes and moving average"))}">${two ? P(L1[1], "var(--mu-t3)", 1.4) + P(L1[0], "var(--mu-pos)", 1.7) : P(L1[0], "var(--mu-t3)", 1.4) + P(px0[0], "var(--mu-pos)", 1.7)}<circle cx="${X(n - 1)}" cy="${Y(two ? L1[0][n - 1] : px0[0][n - 1]).toFixed(1)}" r="2" fill="var(--mu-pos)"/></svg>`;
    } catch (e) { return ""; }
  }
  function thumb(s, code, g) {
    const m = maMini(s, code); if (m) return `<button class="edu-big sb-thumb" data-rcbig="${E(s.ticker)}" title="${E(K("실제 이동평균선 · 눌러서 일봉 그래프 보기", "Real moving averages · tap for the daily chart"))}">${m}</button>`;
    try { if (g) return sbThumb(g) || ""; const rm = realMiniCandles(s, 5); return rm ? `<button class="edu-big sb-thumb" data-rcbig="${E(s.ticker)}" title="${E(K("실제 최근 5거래일 일봉 · 눌러서 일봉 그래프 보기", "Last 5 real daily candles · tap for the daily chart"))}">${rm}</button>` : ""; } catch (e) { return ""; }
  }
  /* 두 신호에 보일 줄을 한 번에 정리 — 같은 조건이면 캔들 신호 쪽 한 곳에만 둔다(다른 오늘의 신호가 없으면 오늘의 신호 쪽에만) */
  function xRows(S) {
    const seen = new Set(), uniq = gs => [].concat.apply([], gs).filter(x => { const n = clean(x.name); if (seen.has(n)) return false; seen.add(n); return true; });
    const same = x => S.same && S.pw && x.code === S.pw.code, move = S.same && (S.bullX.length > 0 || S.riskX.length > 0), up = uniq(S.bull).filter(x => !(move && same(x))), dn = uniq(S.risk).filter(x => !(move && same(x)));
    return { up: up, dn: dn, dupC: !!(S.same && !move) };
  }
  const whyOf = x => { const q = shOf(x.code); return q ? K(q[0], q[1]) : ""; };
  const nameBtn = (s, src, code, nm, cls) => `<button type="button" class="sn${cls || ""}" data-mu-sig="${src}" data-t="${E(s.ticker)}" data-c="${E(code)}">${N(nm)}</button>`;
  function xBlk(x, S) {
    const s = x.s, st = xState(S), R = xRows(S), pw = S.pw, t0 = R.up[0] || R.dn[0], none = v => `<p class="nn z" data-noi18n>${v}</p>`;
    const kd = x2 => (isBull(x2.kind) ? "g" : x2.kind === "caution" ? "y" : "r"), rest = R.dn.filter(q => q !== t0);
    const tn = S.tUn ? none(K("확인 전", "pending")) : t0 ? `<p class="nn">${dot(kd(t0))}${N(clean(t0.name))}${R.up.length > 1 ? T(` 외 ${R.up.length - 1}개`, ` +${R.up.length - 1}`) : ""}</p>` : none(K("없음", "none"));
    const cn = S.cUn ? none(K("확인 전", "pending")) : !pw ? none(K("없음", "none")) : R.dupC ? none(K("오늘의 신호와 같은 조건", "same condition")) : `<p class="nn">${dot(S.cBull ? "g" : "r")}${N(pwName(pw))}</p>`;
    const kT = `<p class="k" data-noi18n>${K("오늘의 신호", "Today's signal")}</p>`, kC = `<p class="k" data-noi18n>${K("캔들 신호", "Candle signal")}</p>`;
    const risk = rest.length ? `<p class="mu-xr">${rest.map((q, i) => `${i ? T(" · ", " · ") : dot(kd(q))}<button type="button" data-mu-sig="t" data-t="${E(s.ticker)}" data-c="${E(q.code)}">${N(clean(q.name))}</button>`).join("")}</p>` : "";
    if (st === "none" && !t0 && !pw) return `<div class="mu-x"><p class="xs off" data-noi18n>${dot("n")}${K("교차 없음", "Neither")}<span>${K("오늘의 신호·캔들 신호 모두 없음", "no today's signal, no candle signal")}</span></p></div>`;
    const full = () => {
      const a = t0 ? thumb(s, t0.code, [t0]) + nameBtn(s, "t", t0.code, clean(t0.name)) + `<p class="w">${dot(kd(t0))}${T(whyOf(t0), whyOf(t0))}</p>` + (t0.rare ? vfRare(t0.rare) : vfS(bestOf(t0), t0.verdict)) + R.up.slice(1).map(q => nameBtn(s, "t", q.code, clean(q.name), " s")).join("") : tn;
      const q = pw && shOf(pw.code), sv = pw && (() => { try { return (sbStat(pw.code, s.category) || {}).verdict; } catch (e) { return ""; } })();
      const c = pw && !R.dupC ? thumb(s, pw.code) + nameBtn(s, "c", pw.code, pwName(pw)) + `<p class="w">${dot(S.cBull ? "g" : "r")}${q ? T(q[0], q[1]) : N(pw.why || pw.label)}</p>` + vfS(bestPw(s, pw), sv) : cn;
      return `<div class="mu-xg"><div>${kT}${a}</div><div>${kC}${c}</div></div>`;
    };
    if (st === "ok") return `<div class="mu-x ok">${xLine(S)}${full()}${risk}</div>`;
    const open = MU.b1.has(s.ticker);
    return `<details class="mu-x mu-b1" data-t="${E(s.ticker)}"${open ? " open" : ""}><summary>${xLine(S, true)}<div class="mu-xg mu-xn"><div>${kT}${tn}</div><div>${kC}${cn}</div></div></summary>${open ? full() : ""}</details>${risk}`;
  }
  /* 첫 화면의 교차 칸 — 판정(xState·xRows)은 위와 같은 것을 읽고 기본은 한 줄만(접힘)이고, 누르면 실제로 뜬 신호의 근거를 펼친다.
     안 뜬 신호는 작은 한 줄. 주의·과열·하락 신호는 접혀 있어도 항상 보인다. (장바구니·총평은 기존 xBlk 그대로) */
  function xBody(x, S) {
    const s = x.s, R = xRows(S), pw = S.pw, hit = ["ok", "sig"].includes(xState(S)), a = R.up[0] || (hit ? null : R.dn[0]), c = pw && !R.dupC && (S.cBull || !hit) ? pw : null, cell = (k, th, b) => `<div><p class="k" data-noi18n>${k}</p><div class="bd">${th}<div>${b}</div></div></div>`, A = [], M = [];
    const kT = K("오늘의 신호", "Today's signal"), kC = K("캔들 신호", "Candle signal"), kd = q => (isBull(q.kind) ? "g" : q.kind === "caution" ? "y" : "r");
    if (a) A.push(cell(kT, thumb(s, a.code, [a]), nameBtn(s, "t", a.code, clean(a.name)) + `<p class="w">${dot(kd(a))}${T(whyOf(a), whyOf(a))}</p>` + (a.rare ? vfRare(a.rare) : vfS(bestOf(a), a.verdict)) + R.up.slice(1).map(q => nameBtn(s, "t", q.code, clean(q.name), " s")).join("")));
    else M.push(kT + " " + (S.tUn ? K("확인 전", "pending") : K("없음", "none")));
    if (c) { const q = shOf(c.code), sv = (() => { try { return (sbStat(c.code, s.category) || {}).verdict; } catch (e) { return ""; } })(); A.push(cell(kC, thumb(s, c.code), nameBtn(s, "c", c.code, pwName(c)) + `<p class="w">${dot(S.cBull ? "g" : "r")}${q ? T(q[0], q[1]) : N(c.why || c.label)}</p>` + vfS(bestPw(s, c), sv))); }
    else if (!pw || R.dupC || S.cUn) M.push(kC + " " + (S.cUn ? K("확인 전", "pending") : R.dupC ? K("오늘의 신호와 같은 조건", "same condition") : K("없음", "none")));
    return `<div class="xb">${A.length ? `<div class="mu-xg${A.length < 2 ? " one" : ""}">${A.join("")}</div>` : ""}${M.length ? `<p class="mu-xm" data-noi18n>${M.join(" · ")}</p>` : ""}</div>`;
  }
  function xBrief(x, S) {
    const s = x.s, st = xState(S), R = xRows(S), pw = S.pw, hit = st === "ok" || st === "sig";
    if (st === "none" && !R.up.length && !R.dn.length && !pw) return `<div class="mu-x mu-bx"><p class="xs off" data-noi18n>${dot("n")}${K("교차 없음", "Neither")}<span>${K("오늘의 신호·캔들 신호 모두 없음", "no today's signal, no candle signal")}</span></p></div>`;
    const open = MU.xo.get(s.ticker) === true;   /* 2026-12-26 사용자 요청: 근거는 기본 접힘 */
    return `<details class="mu-x mu-bx${hit ? " ok" : ""}" data-t="${E(s.ticker)}" data-d="0"${open ? " open" : ""}><summary>${xLine(S, true)}</summary>${open ? xBody(x, S) : ""}</details>${xRisk(x, S)}`;
  }
  /* 주의·과열·하락 신호 한 줄 — 접혀 있어도 항상 보인다 */
  function xRisk(x, S) {
    const s = x.s, R = xRows(S), pw = S.pw, kd = q => (isBull(q.kind) ? "g" : q.kind === "caution" ? "y" : "r");
    const bad = R.dn.map(q => ["t", q.code, clean(q.name), kd(q)]).concat(pw && !R.dupC && !S.cBull ? [["c", pw.code, pwName(pw), "r"]] : []);
    return bad.length ? `<p class="mu-xr">${bad.map((q, i) => `${i ? T(" · ", " · ") : dot(bad.some(z => z[3] === "r") ? "r" : q[3])}<button type="button" data-mu-sig="${q[0]}" data-t="${E(s.ticker)}" data-c="${E(q[1])}">${N(q[2])}</button>`).join("")}</p>` : "";
  }
  /* 접힌 근거는 펼칠 때 만든다 */
  function xFill(d) { if (d.querySelector(":scope>.mu-xg")) return; const x = sigRows().find(r => r.s.ticker === d.dataset.t); if (!x) return; const t = mk("div", "", xBlk(x, x.S)), g = t.querySelector("details>.mu-xg:not(.mu-xn)"); if (g) d.appendChild(g); }
  /* 이 종목의 신호별 과거 성과 — 국가별로 다시 검증한 종목별 기록(hitRecOf · 평균은 비용을 뺀 값 · 못 받으면 기존 기록), +1·+3·+5·+7거래일만. 켜진 날부터 지난 거래일과 같은 칸만 읽고, 없으면 없다고 쓴다. */
  const HZ = [1, 3, 5, 7];
  function recOf(s) { try { const r = typeof hitRecOf === "function" ? hitRecOf(s) : tickerStrongRecord(s); return r && r.any ? r : null; } catch (e) { return null; } }
  /* 이 종목의 켜진 뒤 성적 — 기존 종목별 기록(+1·+3·+5·+7거래일)만. 지난 거래일과 같은 칸에만 '지금'을 붙이고, 없는 기간은 다른 기간으로 채우지 않는다 */
  /* 2026-12-26: 접힌 상태는 과거 기록 가운데 오른 비율이 가장 높았던 기간 한 줄, 누르면 기존 상자(있는 기간 전부). 숫자는 기록 값 그대로이고 새로 계산하지 않는다 */
  const RH = [1, 2, 3, 5, 7, 10];
  function recHtml(x) {
    const k = ["strict", "multi", "strong"].find(q => x.on[q]); if (!k) return "";
    const R = recOf(x.s), r = R && R[k], o = x.on[k], e = o.known ? o.from : null, nm = L(k), hs = r && r.signals ? RH.filter(h => r[h] && r[h].n && has(r[h].rate)) : [];
    if (!hs.length) return `<p class="mu-c0" data-noi18n>${K(`이 종목의 ${nm} 과거 기록은 아직 없어요`, `No past record of ${nm} for this stock yet`)}</p>${uniLowTag(x.s)}`;
    const top = hs.reduce((a, h) => (r[h].rate > r[a].rate || (r[h].rate === r[a].rate && r[h].n > r[a].n) ? h : a)), T1 = r[top], open = MU.rc === x.s.ticker;
    const few = r.signals < 15, few1 = few || T1.n < 15, note = e == null ? K("켜진 날을 확인할 수 없어 지금 시점은 표시하지 않았어요", "Turn-on day unknown, so “now” is not marked") : e > 0 && hs.indexOf(e) < 0 ? K(`켜진 지 ${e}거래일째예요. 같은 시점의 기록은 없어요`, `Day ${e} since it turned on — no record for that day`) : "";
    const line = `<span>${[K("과거 최고", "Past best"), K(`${top}거래일 뒤 <b>상승 ${T1.rate}%</b>`, `<b>${T1.rate}% rose</b> in ${top}d`), T1.n + K("건", " cases")].concat(few1 ? [`<em>${K("표본 부족", "small sample")}</em>`] : []).map(v => `<u>${v}</u>`).join(" · ")}</span>`;
    return `<details class="mu-rc${few1 ? " few" : ""}" data-t="${E(x.s.ticker)}" data-noi18n${open ? " open" : ""}><summary>${line}<i class="mu-chev" aria-hidden="true"></i></summary><div class="mu-rec${few ? " few" : ""}"><p class="rh"><span>${K(`이 종목 · ${nm} 뒤 오른 비율`, `% that rose after ${nm}`)}</span><small>${r.signals}${K("건", " cases")}${few ? K(" · 표본 부족", " · few") : ""}</small></p>
      <div class="rg"${hs.indexOf(e) >= 0 ? ` style="grid-template-columns:${hs.map(h => (h === e ? "1.4fr" : "1fr")).join(" ")}"` : ""}>${hs.map(h => { const q = r[h]; return `<div class="${h === top ? "top" : ""}"><span>${h}${K("거래일", h > 1 ? " days" : " day")}${e === h ? K(" · 지금", " · now") : ""}</span><b>${q.rate}%</b>${has(q.avg) ? `<small>${(q.avg > 0 ? "+" : "") + Number(q.avg).toFixed(1)}%</small>` : ""}</div>`; }).join("")}</div><p class="rn">${note ? note + K(". ", ". ") : ""}${K("과거에 오른 비율이에요. 앞으로 오를 확률이 아니에요", "Share that rose in the past, not a chance of rising")}</p></div></details>${uniLowTag(x.s)}`;
  }
  function recGrid(x) {
    const R = recOf(x.s), un = `<p class="mu-none" data-noi18n>${K("아직 기록이 없어요", "No record yet")}</p>`; if (!R) return un;
    const row = k => { const r = R[k]; if (!r || !r.signals) return ""; const o = x.on[k], e = o && o.known ? o.from : null;
      return `<tr><td>${L(k)}</td>${HZ.map(h => { const q = r[h]; return q && q.n && has(q.rate) ? `<td class="${e === h ? "hl" : ""}">${q.rate}%<small>${q.n}${K("건", " cases")}${has(q.avg) ? "<br>" + (q.avg > 0 ? "+" : "") + Number(q.avg).toFixed(1) + "%" : ""}</small></td>` : `<td>–</td>`; }).join("")}</tr>`; };
    const body = ["strong", "strict", "multi"].concat(R.hr ? ["gold"] : []).map(row).join(""); if (!body) return un;
    return `<table class="mu-rgt" data-noi18n><tr><th></th>${HZ.map(h => `<th>${h}${K("거래일", "d")}</th>`).join("")}</tr>${body}</table>
      <p class="mu-line" data-noi18n>${K(`큰 숫자는 오른 비율, 작은 숫자는 건수와 평균 수익률이에요${R.hr ? "(비용을 뺀 값)" : ""}. 켜진 날 종가에서 잰 값이라 오늘 새로 살 때의 성적이 아니에요.`, `Large = share that rose; small = cases and average return${R.hr ? " after costs" : ""}. Measured from the close of the turn-on day, not from buying today.`)}${R.hr ? (R.gold && R.gold.signals && !hitKr(x.s.ticker) ? K(" 황금신호는 장중 확인 조건을 빼고 센 값이에요.", " Golden signals are counted without the intraday condition.") : "") : x.on.gold ? K(" 황금신호는 종목별 기록이 없어요.", " Golden signals have no per-stock record.") : ""}</p>`;
  }
  /* 장중 한 줄 — 이미 조회해 둔 오늘 자료만. 지난 날 자료는 오늘 것으로 쓰지 않는다 */
  const idToday = (s, I) => !!(I && I.day >= s.last_date);
  const vwS = I => (I.gap == null ? "" : K(`VWAP보다 ${Math.abs(I.gap).toFixed(2)}% ${I.gap >= 0 ? "위" : "아래"}`, `${Math.abs(I.gap).toFixed(2)}% ${I.gap >= 0 ? "above" : "below"} VWAP`));
  const idMain = (x, I) => !!((x.on.strong || x.on.gold) && (x.S.bull.length || x.S.cBull) && idToday(x.s, I) && I.sig);
  function idLine(I) {
    const a = [`<b>${E(I.sig.nm)}</b>`, K("적중률 ", "hit rate ") + (+I.sig.hit).toFixed(1) + "%", I.sig.n ? I.sig.n + K("건", " cases") : "", E(I.sig.at || ""), vwS(I)];
    return `<p class="mu-idl" data-noi18n><span class="k">${K("장중", "Intraday")}</span>${a.filter(Boolean).join(" · ")}</p>`;
  }
  function chartBox(s, I, cls) {
    const tf = MU.tf.get(s.ticker) || 5, tfs = [5, 15, 30].filter(m => I.tf && I.tf[m] && I.tf[m].length);
    return `<div class="mu-chart ${cls || ""}">${chartCap(s, I)}${tfs.length > 1 ? `<div class="mu-tfb" data-noi18n>${tfs.map(m => `<button data-mu-tf="${m}" data-t="${E(s.ticker)}" class="${m === tf ? "on" : ""}">${m}${K("분", "m")}</button>`).join("")}</div>` : ""}<div class="mu-idc" data-t="${E(s.ticker)}"></div></div>`;
  }

  /* 최근 3거래일 타임라인 — 색 점 + 실제 신호 이름. 이름을 누르면 기존 설명 창 */
  function tlHtml(x) {
    const H = x.H, li = i => { const v = H.lab[i], g = H.gold[i] === "on", d = H.ds[i], on = v && v !== "hold";
      const nm = g ? `<button type="button" class="g" data-mu-pop="gold" aria-haspopup="dialog" aria-expanded="false">${L("gold")}</button>` : on ? `<button type="button" data-mu-pop="${v}" aria-haspopup="dialog" aria-expanded="false">${L(v)}</button>` : `<b>${v == null ? K("확인 전", "pending") : v === "hold" ? K("실적 대기", "earnings") : K("없음", "none")}</b>`;
      return `<li class="${g || on ? "on" : v == null || v === "hold" ? "un" : "off"}${g ? " gd" : ""}"${g || on ? ` data-c="${g ? "gold" : v}"` : ""}><em>${i === 0 ? (d ? md(d) + " " : "") + K("오늘", "today") : d ? md(d) : dl(i)}</em>${nm}</li>`; };
    return `<ol class="mu-tl" data-noi18n aria-label="${E(K("최근 3거래일 신호", "Signals over the last 3 trading days"))}">${[2, 1, 0].map(li).join("")}</ol>`;
  }
  function stockHtml(x) {
    const s = x.s, H = x.H, S = x.S, I = intraday(s), open = MU.det.has(s.ticker), gIdx = H.gold.slice(0, 3).indexOf("on"), idm = idMain(x, I), auto = !!(idm && xState(S) === "ok" && I.rows.length);
    let price = ""; try { price = `<b>${fmtPrice(s)}</b>${wonH(s, s.price)}<small class="${chgCls(s.change_1d)}">${fmtChg(s.change_1d)}</small>`; } catch (e) {}
    return `<article class="mu-stk" data-t="${E(s.ticker)}" data-k="${S.buy || ""}">
      <div class="mu-sh"><button type="button" class="nm" data-rankgoto="${E(s.ticker)}" data-rank-sort="overall" title="${E(K("전체순위 상세 카드로 이동", "Open the full card in Ranking"))}"><b><span>${E(s.name || s.ticker)}</span>${gIdx >= 0 ? SPK(15) : ""}${CV(" go")}</b><small data-noi18n>${E(s.ticker)}</small></button><div class="pr" data-noi18n>${price}</div></div>
      ${tlHtml(x)}${xBrief(x, S)}${recHtml(x)}${idm ? idLine(I) : ""}${auto ? chartBox(s, I, "auto") : ""}
      <details class="mu-det" data-t="${E(s.ticker)}"${open ? " open" : ""}><summary><span data-noi18n>${K("자세히", "Details")}</span><span class="mu-chev"></span></summary>${open ? detHtml(x, x.C, I, auto) : ""}</details>
    </article>`;
  }
  /* 펼친 상세 — 펼칠 때만 만든다(무거운 그래프는 접힌 동안 그리지 않는다) */
  function detHtml(x, C, I, auto) {
    const s = x.s, H = x.H; C = C || x.C || crossOf(s); if (I === undefined) I = intraday(s);
    const live = idMain(x, I); if (auto === undefined) auto = !!(live && xState(x.S) === "ok" && I.rows.length);
    const st = (arr, isOn, i, gold) => { const v = i < arr.length ? isOn(arr[i]) : null;
      return v === true ? `<td class="${gold ? "go" : "on"}">${K("발생", "yes")}</td>` : v === false ? `<td>–</td>` : `<td>${arr[i] === "hold" ? K("실적 대기", "hold") : K("확인 전", "pending")}</td>`; };
    const tr = (k, arr, isOn) => `<tr><td>${L(k)}</td>${[2, 1, 0].map(i => st(arr, isOn, i, k === "gold")).join("")}<td>${x.on[k] ? onStr(x.on[k], k === "gold") : "–"}</td></tr>`;
    const tbl = `<table class="mu-tb" data-noi18n><tr><th></th>${[2, 1, 0].map(i => `<th>${H.ds[i] ? md(H.ds[i]) : dl(i)}</th>`).join("")}<th>${K("켜진 날", "Since")}</th></tr>${tr("strong", H.lab, ON.strong)}${tr("strict", H.lab, ON.strict)}${tr("multi", H.lab, ON.multi)}${tr("gold", H.gold, ON.gold)}</table>`;
    const un = `<b class="un">${K("확인 전", "pending")}</b>`, q = k => `<span>${k}</span>`;
    const kv = !I || !live ? "" : `<div class="mu-kv" data-noi18n><div>${q(K("마지막 장중 신호", "Last signal"))}${I.sig ? `<b>${(+I.sig.hit).toFixed(1)}%</b><small>${E(I.sig.nm)}${I.sig.n ? " · " + I.sig.n + K("건", " cases") : ""} · ${E(I.sig.at || "")}</small>` : `<b class="un">${I.scanned ? K("55% 이상 없음", "none ≥55%") : K("확인 전", "pending")}</b>`}</div>
         <div>${q(K("신호가", "Signal price"))}${I.px != null ? `<b>${E(px(s, I.px))}</b><small>${K("확정 5분봉 종가", "confirming 5-min close")}</small>` : un}</div>
         <div>${q(K("현재가", "Price"))}${I.last ? `<b>${E(px(s, I.last.c))}</b><small>${vwS(I)}</small>` : un}</div></div>`;
    const idChart = I && live && I.rows.length && !auto ? `<details class="mu-chd" data-t="${E(s.ticker)}"${MU.ch.has(s.ticker) ? " open" : ""}><summary class="mu-btn"><span data-noi18n>${K("장중 그래프 보기", "Show intraday chart")}</span></summary>${chartBox(s, I)}</details>` : "";
    /* 일봉 캔들 분석 그래프(볼린저밴드는 여기에만) — 기존 함수 그대로 */
    let daily = ""; try { daily = realChartBlock(s).replace('<details class="sb-sec2">', '<details class="sb-sec2" open>'); } catch (e) {}
    return `<div class="mu-card">
      <p class="mu-sec" data-noi18n>${K("최근 3거래일 신호", "Signals over the last 3 trading days")}</p>${tbl}
      <p class="mu-sec" data-noi18n>${K("이 종목의 과거 성적", "This stock's past results")}</p>${recGrid(x)}
      ${kv ? `<p class="mu-sec" data-noi18n>${K("장중", "Intraday")}<small>${md(I.day)} · ${K(I.open ? "지금까지의 마지막 신호" : "장 마감 뒤 확정", I.open ? "last signal so far" : "confirmed after close")}</small></p>${kv}${idChart}` : ""}
      <p class="mu-sec">${T("일봉 캔들과 볼린저밴드", "Daily candles and Bollinger Bands")}<small data-noi18n>${K("최근 40일", "last 40 days")}</small></p><div class="mu-daily">${daily || `<p class="mu-none" data-noi18n>${K("확인 전", "pending")}</p>`}</div>
      <div class="mu-acts"><button class="mu-btn" data-rankgoto="${E(s.ticker)}" data-rank-sort="overall">${T("전체순위에서 보기", "Open in Ranking")}</button></div>
    </div>`;
  }
  /* ── 황금신호: 최근 3거래일 안에 확정된 종목(집계 칸의 황금신호와 같은 종목)을 여기에만 모은다. 후보·확정 조건은 기존 값을 읽는다.
        이름을 누르면 기존 상세 분석(3거래일 이력·과거 성적·일봉)이 펼쳐지고, 기존 황금 상자는 통째로 아코디언 안에 둔다 ── */
  const fvB = k => fvBtn(k, null, K("전체보기", "View all"));   /* 카드 오른쪽 위 '전체보기'(index.html fvBtn · full-ui.js) */
  const goldRows = () => { const ix = new Map((SB_GOLD.cands || []).map((c, i) => [c.s.ticker, i])), o = x => (x.on.gold.last === 0 && ix.has(x.s.ticker) ? ix.get(x.s.ticker) : 1e3 + x.on.gold.last); return sigRows().filter(x => x.S.buy === "gold").sort((a, b) => o(a) - o(b)); };
  function goldTop(G) {
    const cd = new Map((SB_GOLD.cands || []).map(c => [c.s.ticker, c])), dt = x => x.H.ds[x.on.gold.last];
    return `<div class="gh">${SPK(20)}<b data-noi18n>${K(`황금신호 ${G.length}종목`, `${G.length} golden signal${G.length === 1 ? "" : "s"}`)}</b>${fvB("gold")}</div>
      <div class="gl">${G.map(x => {
        const s = x.s, S = x.S, t = s.ticker, c = x.on.gold.last === 0 ? cd.get(t) : null, open = MU.gs === t, I = intraday(s), idm = idMain(x, I), auto = !!(idm && xState(S) === "ok" && I.rows.length), k = c ? tierKey(c.tier) : ["strict", "multi", "strong"].find(q => x.on[q]), R = xRows(S);
        let price = ""; try { price = `<b>${fmtPrice(s)}</b>${wonH(s, s.price)}<small class="${chgCls(s.change_1d)}">${fmtChg(s.change_1d)}</small>`; } catch (e) {}
        /* 기본: 이름·티커·현재가·등락률·교차 여부와 핵심 근거(+위험 신호). 나머지는 화살표를 눌렀을 때 전부 */
        return `<article class="mu-gs g2" data-t="${E(t)}"><div class="gn"><button type="button" class="nm" data-rankgoto="${E(t)}" data-rank-sort="overall" title="${E(K("전체순위 상세 카드로 이동", "Open the full card in Ranking"))}"><b><span>${E(s.name || t)}</span>${CV(" go")}</b><small data-noi18n>${E(t)}${K(` · ${md(dt(x))} 발생`, ` · fired ${md(dt(x))}`)}</small></button><div class="pr" data-noi18n>${price}</div></div>
        <button type="button" class="gx mu-x" data-mu-gs="${E(t)}" aria-expanded="${open}" title="${E(K("오늘의 신호·과거 성적·일봉 펼치기", "Show today's signal, past results and daily chart"))}">${xLine(S, true)}</button>
        ${c && c.red && !R.dn.length && !S.cRisk ? `<p class="mu-xr" data-noi18n>${dot("r")}${K("위험 패턴도 함께 떴어요", "A risk pattern is also on")}</p>` : ""}${xRisk(x, S)}
        ${open ? `<div class="mu-gb">${k ? `<p class="mu-line" data-noi18n>${K("일봉 ", "Daily ") + L(k)}</p>` : ""}<div class="mu-x mu-bx ok">${xBody(x, S)}</div>${recHtml(x)}${idm ? idLine(I) : ""}${auto ? chartBox(s, I, "auto") : ""}${tlHtml(x)}${detHtml(x, x.C, I, auto)}</div>` : ""}</article>`; }).join("")}</div>`;
  }
  const noCup = el => { const w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT); let n; while ((n = w.nextNode())) if (n.nodeValue.indexOf("🏆") >= 0) n.nodeValue = n.nodeValue.replace(/🏆\s*/g, ""); };

  const mkBtn = () => { const m = mkOf(), n = MKT[m], x = MKT[MKN[m]]; return `<button type="button" class="mu-mkb" data-mu-mkt="${m}" data-noi18n aria-label="${E(K(`시장 전환, 지금 ${n[0]}, 누르면 ${x[0]}`, `Market: ${n[1]}. Tap for ${x[1]}`))}" title="${E(K(`누르면 ${x[0]}`, `Tap for ${x[1]}`))}"><i aria-hidden="true"><svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M3.2 6h9M9.8 3.4 12.4 6M12.8 10h-9M6.2 12.6 3.6 10"/></svg></i><span>${K(n[0], n[1])}</span></button>`; };
  function setMkt() {
    const to = MKN[mkOf()]; MU.all = false; closePop(false);
    if (state.market === "us" || state.market === "kr") { const b = main.querySelector(`.section [data-market="${to}"]`); if (b) { MU.mkt = to; b.click(); const f = main.querySelector("[data-mu-mkt]"); if (f) f.focus({ preventScroll: true }); } return; }
    MU.mkt = to;
    const b = main.querySelector("[data-mu-mkt]"); if (b) { b.insertAdjacentHTML("afterend", mkBtn()); const n = b.nextElementSibling; b.remove(); n.focus({ preventScroll: true }); }
    if (MU.goldPlace) MU.goldPlace(); paintSig();
  }
  const segHtml = m => `<div class="mu-seg" role="group" aria-label="${E(K("첫 화면 보기 방식", "Home view"))}" data-noi18n><button type="button" data-mu-mode="brief" aria-pressed="${m === "brief"}">${K("브리핑", "Briefing")}</button><button type="button" data-mu-mode="classic" aria-pressed="${m === "classic"}">${K("클래식", "Classic")}</button></div>`;
  /* 2026-12-26 C형 초압축 — [맨 위 집계, 아래 종목별 보기]. 집계는 황금신호가 있어도 항상 맨 위. 세는 기준(대표 등급 하나)은 그대로다 */
  const KO4 = ["gold", "strict", "multi", "strong"];
  function sigHtml() {
    const rows = sigRows().filter(x => inM(x.s)), list = visible().filter(s => !s._benchmark && inM(s)), mz = mkOf(), mn = K(MKT[mz][0], MKT[mz][1]);
    const T1 = k => rows.filter(x => x.S.buy === k), cnt = k => T1(k).length, now = k => T1(k).filter(x => x.on[k].now === true).length, fresh = k => T1(k).filter(x => x.on[k].known && x.on[k].from === 0).length;   /* 대표 등급 = 황금 > 강한다중 > 다중 > 강한매수(buyNear) */
    const dates = {}; list.forEach(s => { const k = isKr(s) ? K("국장", "KR") : isHk(s) ? K("홍콩", "HK") : K("미장", "US"); if (!dates[k] || s.last_date > dates[k]) dates[k] = s.last_date; });
    const basis = Object.keys(dates).map(k => k + " " + md(dates[k])).join(" · ");
    const nA = rows.filter(x => ["ok", "sig"].includes(xState(x.S))).length, nUn = rows.filter(x => !x.on.gold && x.cand >= 0).length;
    const lead = !list.length ? K("표시할 종목이 없어요", "No stocks to show") : rows.length ? K(`${mz === "all" ? "" : mn + " "}${rows.length}종목에서 신호가 켜졌어요`, `Signals turned on for ${rows.length} ${mz === "all" ? "" : mn + " "}stocks`) : mz === "all" ? K("켜진 신호가 없어요", "No signal is on") : K(`${mn}에는 켜진 신호가 없어요`, `No signal is on for ${mn} stocks`);
    /* 신호 이름을 누르면 짧은 설명 팝업(상세보기에서 기존 설명 창으로 이어진다) · 종목 이름은 전체순위 카드 · 화살표는 아래 자세한 줄로 */
    const tn = k => `<button type="button" class="tn" data-mu-pop="${k}" aria-haspopup="dialog" aria-expanded="false" title="${E(K("신호 설명 보기", "What this signal means"))}">${L(k)}</button>`;
    const has1 = KO4.filter(k => cnt(k)), zero = KO4.filter(k => !cnt(k));
    const nmB = s => `<button type="button" data-rankgoto="${E(s.ticker)}" data-rank-sort="overall" title="${E(K("전체순위 상세 카드로 이동", "Open the full card in Ranking"))}"><b>${E(s.name || s.ticker)}</b><small data-noi18n>${E(s.ticker)}</small></button>`;
    const line3 = k => `<div class="c3 k-${k}" data-k="${k}"><div class="ct" data-noi18n>${tn(k)}<p><b>${cnt(k)}</b><small>${K("오늘 ", "today ")}${now(k)}</small></p></div><div class="nms">${(k === "gold" ? goldRows().filter(x => inM(x.s)) : T1(k)).map(x => nmB(x.s)).join("")}</div><button type="button" class="jp" data-mu-jump="${k}" aria-label="${E(K(`${KD[k][0]} 종목 자세히 보기`, `See ${KD[k][1]} stocks in detail`))}">${CV(" go")}</button></div>`;
    const fr = KO4.filter(k => fresh(k)).map(k => `${L(k)} <em>${fresh(k)}</em>`).join(" · ");
    const rest = rows.filter(x => !MU.goldIn.has(x.s.ticker)), nG = rows.length - rest.length, show = MU.all ? rest : rest.slice(0, NV()), mix = ["gold", "strict", "multi", "strong"].map(k => [k, rest.filter(x => x.S.buy === k).length]).filter(q => q[1]).map(q => L(q[0]) + " " + q[1]).join(" · ");
    return [`<p class="mu-big" data-noi18n>${lead}</p>
      <p class="mu-bs" data-noi18n><span>${K("최근 3거래일 · ", "Last 3 trading days · ")}${E(basis)} ${K("종가 기준", "close")}</span>${list.length ? fvB("sig") : ""}</p>
      ${has1.length ? `<div class="mu-bar" role="img" data-noi18n aria-label="${E(has1.map(k => K(KD[k][0], KD[k][1]) + " " + cnt(k)).join(" · "))}">${has1.map(k => `<i class="k-${k}" style="flex-grow:${cnt(k)}"></i>`).join("")}</div>
      <div class="mu-c3">${has1.map(line3).join("")}</div>` : ""}
      <p class="mu-new f" data-noi18n>${zero.map(k => `<span class="z0" data-k="${k}">${tn(k)} <em>0</em> ${K("오늘 ", "today ")}${now(k)}</span>`).concat(rows.length ? [`<span>${K("교차 충족 ", "Overlap met on ")}<em>${nA}</em>${K("종목", "")}</span>`] : [], fr ? [`<span>${K("오늘 새로 켜짐 ", "New today ")}${fr}</span>`] : []).join("")}</p>`,
      `${rest.length ? `<p class="mu-sub" data-noi18n><span class="t">${K(`종목별 보기 · ${nG ? "나머지 " : ""}${rest.length}종목`, `By stock · ${nG ? "other " : ""}${rest.length}`)}</span><small>${mix}</small>${fvB("rest")}</p><div class="mu-list">${show.map(stockHtml).join("")}</div>${rest.length > NV() ? `<button class="mu-more-btn" data-mu-all data-noi18n>${MU.all ? K("접기", "Show less") : K(`${rest.length - NV()}종목 더 보기`, `Show ${rest.length - NV()} more`)}</button>` : ""}` : ""}
      <details class="mu-how" data-h="sig"${MU.how.has("sig") ? " open" : ""}><summary><span data-noi18n>${K("숫자 읽는 법", "How to read the numbers")}</span><span class="mu-chev"></span></summary><ul data-noi18n>
        <li>${K("종목마다 최근 3거래일에 켜진 신호 중 가장 높은 것 하나로만 세요(황금신호 > 기회신호 > 정밀신호 > 매수신호). 네 신호의 종목 수를 더하면 전체 종목 수와 같아요. 함께 켜진 아래 단계 신호는 ‘자세히’에 있어요.", "Each stock is counted once, at its highest signal of the last 3 trading days (Golden > Opportunity signal > Precision signal > Buy signal), so the four counts add up to the number of stocks. Lower signals that were also on are under “Details”.")}</li>
        <li>${K("황금신호는 확정된 것만 세요.", "Only confirmed golden signals are counted.")}${nUn ? K(` 장중 자료가 없어 확정하지 못한 날이 있는 ${nUn}종목은 뺐어요.`, ` ${nUn} stock(s) with an unconfirmed day (no intraday data) are left out.`) : ""}</li>
        <li>${K("‘과거 최고’는 그 종목만의 과거 기록에서 오른 비율이 가장 높았던 기간이에요. 앞으로 오를 확률이 아니에요. 신호 이름 아래 적중률은 같은 신호가 뜬 모든 종목의 기록이에요. 검증한 기간 중 가장 높았던 기간의 값이라 신호 이름을 누르면 다른 기간도 볼 수 있어요.", "“Past best” is the period with the highest share of rises in that stock's own record, not a chance of rising. The hit rate under a signal name covers every stock with that signal, for its best validated period. Tap the name for other periods.")}</li>
        <li>${K("‘과거 최고’의 오른 비율은 ±1% 안의 보합을 빼고 계산하지만 건수에는 보합도 들어 있어요. 15건보다 적으면 흐리게 적어요.", "For “Past best”, flat moves within ±1% are excluded from the share but included in the case count. Fewer than 15 cases are shown in a lighter tone.")}</li>
        <li>${K("장중 신호의 55%는 표시 기준이에요. 상승을 보장하지 않고, VWAP 위·아래는 위치만 알려 줘요.", "55% is only the display threshold for intraday signals. Above/below VWAP only tells position.")}</li>
        <li>${K("교차는 최근 3거래일 안에 켜진 신호에, 오늘 뜬 오늘의 신호나 캔들 신호가 겹친 수예요. 오를 확률을 뜻하지 않아요.", "An overlap means a signal from the last 3 trading days is joined by today's signal or a candle signal. It is not a probability of rising.")}</li>
        <li>${K("신호마다 따로 검증한 값이라 서로 더하거나 곱하지 않아요.", "Each signal is validated on its own; rates are never combined.")}</li>
        <li>${K("하루 한 번, 장이 끝난 뒤 종가로 갱신해요(미국장 05:40~06:40 · 한국장 16:40). 몇십 분 늦을 수 있고 프리장·장중 값은 쓰지 않아요.", "Updated once a day from closing prices (US 05:40–06:40, Korea 16:40 KST). It can be some tens of minutes late; pre-market and intraday prices are not used.")}${state.data && state.data.generated_at ? K(" 마지막 갱신 ", " Last update ") + E(state.data.generated_at) : ""}</li></ul></details>
      <p class="mu-note" data-noi18n>${K("참고용 정보예요. 매수·매도 추천이 아니에요.", "For reference only — not a recommendation to buy or sell.")}</p>`];
  }
  /* ══ 신호 설명 ══ 제목 옆 ⓘ → 버튼 6개 → 설명 팝업 하나. 전부 누를 때 만들고 닫으면 지운다. 자료를 새로 받지 않는다.
     조건 숫자는 index.html의 판정 코드(generalMultiGate · generalTierGate · multiSignalRank · sbGoldCands · sbItemsFor · patternWidgetRows)를 말로 옮긴 것 — 산식을 바꾸면 여기도 고친다. */
  const LI = p => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${p}</svg>`;
  const IC = {
    info: LI('<circle cx="12" cy="12" r="9.2"/><path d="M12 11v5.6"/><path d="M12 7.6v.1" stroke-width="2.2"/>'), strong: LI('<path d="M3 17l5.5-6 4 3.5L21 6"/><path d="M15.5 6H21v5.5"/>'), multi: LI('<path d="M4 5h16l-6.2 7.2V19l-3.6-2v-4.8z"/>'),
    strict: LI('<path d="M4 6l6 8 3-3 3.5 4.5"/><path d="M20 12v7h-7"/><path d="M4 20h4"/>'), gold: LI('<circle cx="9" cy="12" r="6"/><circle cx="15" cy="12" r="6"/>'), today: LI('<rect x="4" y="5.5" width="16" height="14.5" rx="3"/><path d="M4 10h16M8.5 3.5v4M15.5 3.5v4"/>'),
    candle: LI('<path d="M8 3.5v4M8 16v4.5M16 5.5v3M16 14.5v4"/><rect x="5.6" y="7.5" width="4.8" height="8.5" rx="1"/><rect x="13.6" y="8.5" width="4.8" height="6" rx="1"/>')
  };
  const PK = ["strong", "multi", "strict", "gold", "today", "candle"], PL = k => (KD[k] ? L(k) : k === "today" ? K("오늘의 신호", "Today's signal") : K("캔들 신호", "Candle signal"));
  const tx = (x, y, s, a, c) => `<text x="${x}" y="${y}" font-size="11.5" text-anchor="${a || "start"}" fill="${c || "var(--mu-t3)"}">${E(s)}</text>`;
  const pl = (d, c, w, da) => `<path d="${d}" fill="none" stroke="${c}" stroke-width="${w || 2}" stroke-linecap="round" stroke-linejoin="round"${da ? ` stroke-dasharray="${da}"` : ""}/>`;
  const PV = {
    strong: () => `<svg viewBox="0 0 256 92" role="img" aria-label="${E(K("상승 중 눌림목과 하락 뒤 반등 개념 그림", "Concept: dip in an uptrend, rebound after a fall"))}">${pl("M4 66C30 58 60 46 112 34", "var(--mu-t3)", 1.3, "3 3")}${pl("M4 58L26 44 42 48 66 22 86 41 94 40 110 24", "var(--mu-pos)")}<circle cx="90" cy="41" r="4" fill="var(--mu-blue)"/>${pl("M144 14L164 30 176 26 198 60 210 58 222 63 250 38", "var(--mu-pos)")}<circle cx="222" cy="63" r="4" fill="var(--mu-blue)"/>${tx(4, 88, K("상승 중 눌림목", "Dip in an uptrend"))}${tx(144, 88, K("하락 뒤 반등", "Rebound after a fall"))}</svg>`,
    multi: () => { const dots = (x, n, c) => Array.from({ length: n }, (_, i) => `<circle cx="${x + (i % 4) * 13}" cy="${16 + Math.floor(i / 4) * 15}" r="4" fill="${c}"/>`).join(""); return `<svg viewBox="0 0 256 74" role="img" aria-label="${E(K("매수신호에서 과열을 덜어내는 개념 그림", "Concept: removing overheated names from Buy signal"))}">${dots(8, 12, "#c3cad3")}${pl("M72 30H92M88 26l4 4-4 4", "var(--mu-t3)", 1.4)}${dots(108, 7, "#c3cad3")}${pl("M172 30H192M188 26l4 4-4 4", "var(--mu-t3)", 1.4)}${dots(208, 3, "var(--mu-blue)")}${tx(28, 70, L("strong"), "middle")}${tx(128, 70, K("과열 제외", "Filter"), "middle")}${tx(226, 70, EN() ? "Precision" : L("multi"), "middle")}</svg>`; },
    strict: () => `<svg viewBox="0 0 256 88" role="img" aria-label="${E(K("공포장에서 급락 뒤 낮은 자리 개념 그림", "Concept: low position after a drop in a fearful market"))}"><rect x="96" y="4" width="156" height="66" rx="8" fill="var(--mu-cau)" opacity=".09"/>${tx(104, 18, K("VXN 25 이상", "VXN 25+"))}${pl("M4 18L30 14 58 22 88 20 118 40 136 36 168 62 186 60 204 52", "var(--mu-pos)")}<circle cx="204" cy="52" r="4" fill="var(--mu-blue)"/>${pl("M212 48C224 34 232 22 246 14", "var(--mu-t3)", 1.4, "3 4")}${tx(200, 84, K("아직 덜 오른 자리", "Not chased yet"), "middle")}</svg>`,
    gold: () => `<svg viewBox="0 0 256 92" role="img" aria-label="${E(K("매수 등급과 상승 신호가 겹치는 개념 그림", "Concept: buy grade and bullish signal overlapping"))}"><defs><clipPath id="muGc"><circle cx="106" cy="38" r="34"/></clipPath></defs><circle cx="150" cy="38" r="34" fill="var(--mu-gold)" opacity=".28" clip-path="url(#muGc)"/><circle cx="106" cy="38" r="34" fill="none" stroke="var(--mu-gold)" stroke-width="1.5"/><circle cx="150" cy="38" r="34" fill="none" stroke="var(--mu-gold)" stroke-width="1.5"/>${tx(64, 34, K("일봉", "Daily"), "end")}${tx(64, 49, K("매수 등급", "buy grade"), "end")}${tx(192, 34, K("상승 신호", "Bullish"))}${tx(192, 49, K("동시 발생", "signal too"))}<g transform="translate(118 28)" color="var(--mu-gold)">${SPK(20)}</g>${tx(128, 89, K("미장은 장중 확인까지 필요해요", "US names also need an intraday check"), "middle")}</svg>`,
    cross: () => `<svg viewBox="0 0 120 74" role="img" aria-label="${E(K("이동평균선 교차 개념 그림", "Concept: moving-average cross"))}">${pl("M6 24C40 34 80 36 114 32", "var(--mu-t3)", 1.6)}${pl("M6 50C36 52 66 40 114 12", "var(--mu-pos)", 2)}<circle cx="70" cy="35" r="4" fill="var(--mu-blue)"/>${tx(0, 71, K("이동평균선 교차", "Average cross"))}</svg>`,
    wick: () => `<svg viewBox="0 0 120 74" role="img" aria-label="${E(K("긴 윗꼬리 캔들 개념 그림", "Concept: long upper wick"))}"><g stroke-width="1.6"><path d="M34 30V54M58 6V52" stroke="#e5484d"/><path d="M82 26V54" stroke="#3b82f6"/></g><rect x="28" y="36" width="12" height="13" fill="#e5484d"/><rect x="52" y="38" width="12" height="10" fill="#e5484d"/><rect x="76" y="32" width="12" height="15" fill="#3b82f6"/>${tx(26, 71, K("긴 윗꼬리", "Long upper wick"))}</svg>`
  };
  const cg = (a, cls) => `<div class="pc${cls || ""}">${a.map(q => `<div><span>${q[0]}</span><b>${q[1]}</b></div>`).join("")}</div>`, ul = a => `<ul>${a.map(v => `<li>${v}</li>`).join("")}</ul>`;
  const REL = () => `<p class="pt">${K("신호 사이 관계", "How the signals relate")}</p><div class="rel"><b>${L("strong")}</b><div>${L("multi")} — ${K("과열을 한 번 더 제외", "extra overheating filter")}</div><div>${L("strict")} — ${K("공포장 · 덜 오른 자리", "fearful market, not chased")}</div><b>${L("gold")}</b><div>${K("위 세 등급 중 하나 + 그날 상승 신호", "one of the three grades + a bullish signal that day")}</div><b>${K("오늘의 신호 · 캔들 신호", "Today's signal · Candle signal")}</b><div>${K("등급과 별개로 그날 조건만 확인", "checked separately from the grades")}</div></div>`;
  const more = (body, k) => `<details><summary>${K("상세보기", "More detail")}<i class="mu-chev" aria-hidden="true"></i></summary>${body}${REL()}<button type="button" class="lk" data-mu-full="${k}">${k === "gold" ? K("황금신호 조건·과거 검증 열기", "Open golden-signal rules and validation") : K("기존 신호 설명 전체 보기", "Open the full explanation")}</button></details>`;
  const PB = {
    strong: () => [K("눌림목과 바닥 반등을 찾아요", "Finds dips in uptrends and rebounds"), `<div class="pv">${PV.strong()}</div><p class="pi">${K("이동평균선 · 볼린저밴드 · RSI · 거래량 · MACD · 스토캐스틱 · VXN", "Moving averages · Bollinger Bands · RSI · volume · MACD · stochastic · VXN")}</p><p class="ps">${K("과열·이격도·시장 국면까지 종합 판단해요.", "Overheating, distance from averages and market regime are weighed too.")}</p>`,
      ul([K("추세 눌림목과 역추세 반등을 따로 채점해요. 둘 중 하나라도 가장 높은 5등급이면 매수신호예요.", "Trend dips and counter-trend rebounds are scored separately. Grade 5 in either one makes a Buy signal."), K("돌파 점수는 참고 표시에만 쓰고 매수신호 판정에는 쓰지 않아요.", "The breakout score is only a side badge — not part of the Buy signal decision.")])],
    multi: () => [K("매수신호 중 과열이 적은 자리", "Buy signals that are not overheated"), `<div class="pv">${PV.multi()}</div>${cg([[K("볼린저밴드 위치", "Bollinger position"), K("68 이하", "≤ 68")], ["RSI", K("60 이하", "≤ 60")]])}<p class="ps" style="margin-top:8px">${K("당일 상승률과 거래량 조건도 추가 확인해요.", "Same-day change and volume are checked too.")}</p>`,
      ul([K("먼저 둘 중 하나를 통과해요. ① 볼밴 위치 80 이하이면서 당일 상승률 2% 이하 ② RSI 65 이하이면서 거래량 0.8배 이상", "First pass one of: ① band position ≤ 80 and same-day change ≤ +2%; ② RSI ≤ 65 and volume ≥ 0.8x."), K("그다음 볼밴 위치 68 이하와 RSI 60 이하를 모두 만족해야 해요.", "Then both band position ≤ 68 and RSI ≤ 60 are required."), K("추세와 반등이 동시에 떠야 하는 신호는 아니에요. 기회신호 조건에 맞으면 기회신호로 표시해요.", "Trend and rebound need not fire together. If Opportunity signal conditions fit, it is shown as an Opportunity signal.")])],
    strict: () => [K("공포장 속 비추격 매수 후보", "Not-chased candidates in a fearful market"), `<div class="pv">${PV.strict()}</div>${cg([["VXN", K("25 이상", "≥ 25")], [K("볼린저밴드 위치", "Bollinger position"), K("80 이하", "≤ 80")], [K("당일 상승률", "Same-day change"), K("2% 이하", "≤ +2%")], [K("3일 누적 상승률", "3-day change"), K("5% 이하", "≤ +5%")]])}<p class="ps" style="margin-top:8px">${K("평온한 시장에서는 나오지 않아요.", "It does not appear in calm markets.")}</p>`,
      ul([K("반등만으로 매수신호가 된 종목은 볼밴 위치 70 이하, RSI 49 이하, 반등점수 2.5 이상, 3일 누적 10% 이하도 만족해야 해요.", "Rebound-only Buy signals also need band position ≤ 70, RSI ≤ 49, rebound score ≥ 2.5 and a 3-day change ≤ 10%."), K("3일 누적은 레버리지 ETF면 1배로 환산해요. 값이 없으면 5% 조건은 건너뛰지만, 반등만으로 켜진 종목은 값이 있어야 해요.", "The 3-day change is converted to 1x for leveraged ETFs. If missing, the 5% rule is skipped, but rebound-only names must have it."), K("정밀신호의 볼밴 68·RSI 60 조건을 모두 채워야 하는 하위 신호가 아니에요.", "It is not a subset of Precision signal (band ≤ 68, RSI ≤ 60)."), K("VXN은 나스닥 변동성지수예요. CNN 공포·탐욕지수와 달라요.", "VXN is the Nasdaq volatility index, not CNN's Fear & Greed Index.")])],
    gold: () => [K("특별한 교차 조건을 포착해요", "Catches a special overlap"), `<div class="pv">${PV.gold()}</div>${cg([[K("국장", "Korea"), K("등급 + 상승 신호, 또는 밴드 위치 10 이하", "Grade + bullish signal, or band position ≤ 10")], [K("미장", "US"), K("등급 + 상승 신호 + 장중 재돌파", "Grade + bullish signal + intraday re-breakout")]], " g")}`,
      ul([K("등급은 그날 매수신호·정밀신호·기회신호 중 하나예요.", "The grade is Buy signal, Precision signal or Opportunity signal that day."), K("상승 신호는 오늘의 신호 중 반등·상승 쪽이에요.", "The bullish signal is a rebound or uptrend item from Today's signal."), K("미장은 나스닥이 매수 우위 3단계이거나 종목 자신이 기회신호여야 해요.", "US names need the Nasdaq at buy edge level 3 or the stock itself to be an Opportunity signal."), K("미장은 그날 5분봉에서 재돌파(▲)를 확인해야 확정이에요. 확인 전에는 후보로만 두고 세지 않아요.", "US names are confirmed only after a 5-minute re-breakout (▲) that day. Until then they are candidates and are not counted.")])],
    today: () => { const x = sigRows().find(r => r.S.bull.length) || sigRows().find(r => r.S.risk.length), s = x && x.s, rm = s ? (() => { try { return realMiniCandles(s, 5, 2); } catch (e) { return ""; } })() : "";
      return [K("오늘 나타난 기술적 변화를 찾아요", "Finds today's technical changes"), rm ? `<div class="pv" style="max-width:150px">${rm.replace(/ width="\d+" height="\d+"/, "")}<small>${EN() ? E(TRX(s.name || s.ticker)) : E(s.name || s.ticker)} · ${K("실제 최근 5거래일", "last 5 real days")}</small></div>` : `<div class="pv"></div>`, `<p class="pi">${K("볼린저밴드 · RSI · 이동평균선 · 거래량 · 스토캐스틱 · 캔들 모양", "Bollinger Bands · RSI · moving averages · volume · stochastic · candle shapes")}</p><p class="ps">${K("등급과 별개로, 그날 어떤 조건이 나왔는지 알려 줘요.", "Separate from the grades: it tells which conditions appeared that day.")}</p>`,
        ul([K("반등: 과매도(RSI·볼밴·낙폭) 뒤 장악형·망치형·샛별형, 다이버전스, 하단 재진입", "Rebound: engulfing, hammer, morning star, divergence or band re-entry after oversold"), K("상승: 20일선 돌파, 골든크로스, 거래량이 붙은 20일 고점 돌파", "Uptrend: 20-day line break, golden cross, 20-day high on volume"), K("과열: 볼밴 상단 밖, RSI 70 이상", "Overheated: outside the upper band, RSI 70+"), K("위험: 석별형, 장대음봉, 지지선·60일선 이탈", "Risk: evening star, large down candle, support or 60-day line break"), K("매수신호가 켜진 종목은 그 사실도 함께 적어요. 모두 장 마감 뒤 확정된 일봉으로 봐요.", "If a Buy signal is on, that is listed too. Only confirmed daily candles are used.")])]; },
    candle: () => [K("가격 형태와 추세 변화를 찾아요", "Finds price shapes and trend turns"), `<div class="pv two">${PV.cross()}${PV.wick()}</div><p class="pi">${K("이동평균선 교차 · 지표 위치 · 캔들 모양", "Average crosses · indicator levels · candle shapes")}</p><p class="ps">${K("모두 장 마감 뒤 확정된 일봉으로 봐요.", "Only confirmed daily candles are used.")}</p>`,
      ul([K("이동평균선: 과매도 뒤 5·20일선 골든크로스, 5일선 위 이틀 유지", "Averages: 5/20-day golden cross or two days above the 5-day line after oversold"), K("지표: 스토캐스틱 20 이하 상향, 볼밴 하단 재진입, 테마별 저점 규칙", "Indicators: stochastic turning up below 20, lower-band re-entry, theme rules"), K("캔들 모양(위험 쪽): 밴드 밖 십자형, 긴 윗꼬리, 교수형, 급등 뒤 대량 음봉", "Candle shapes (risk side): doji outside the band, long upper wick, hanging man, heavy down candle after a surge"), K("망치형·장악형·샛별형 같은 상승 모양은 오늘의 신호에서 알려 줘요.", "Bullish shapes such as hammer, engulfing and morning star appear under Today's signal.")])]
  };
  let popEl = null, popBy = null;
  function closePop(back) { if (!popEl) return; popEl.remove(); popEl = null; if (popBy) { popBy.setAttribute("aria-expanded", "false"); if (back && popBy.isConnected) popBy.focus({ preventScroll: true }); } popBy = null; }
  /* 팝업 자리 — 누른 자리 바로 아래(아래가 모자라면 위). 화면 밖으로 나가지 않게 좌우를 맞추고, 스크롤은 움직이지 않는다 */
  function openPop(by, html, label) {
    const same = popBy === by; closePop(false); if (same) return;
    const p = mk("div", "mu-pop", `<button type="button" class="px" data-mu-px aria-label="${E(K("닫기", "Close"))}"><svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg></button>${html}`);
    p.setAttribute("role", "dialog"); p.setAttribute("aria-label", label); p.tabIndex = -1; document.body.appendChild(p); popEl = p; popBy = by; by.setAttribute("aria-expanded", "true"); placePop(); p.focus({ preventScroll: true });
  }
  function placePop() {
    if (!popEl || !popBy) return; const p = popEl, r = popBy.getBoundingClientRect(), vw = document.documentElement.clientWidth, vh = window.innerHeight, w = p.offsetWidth;
    p.style.maxHeight = ""; p.style.overflowY = ""; const h = p.offsetHeight, below = vh - r.bottom - 18, above = r.top - 18, up = h > below && above > below, room = Math.max(up ? above : below, Math.min(260, vh - 40));
    if (h > room) { p.style.maxHeight = room + "px"; p.style.overflowY = "auto"; }
    const hh = Math.min(h, room), left = Math.max(12, Math.min(r.left + r.width / 2 - w / 2, vw - w - 12)); let top = up ? r.top - hh - 8 : r.bottom + 8; top = Math.max(8, Math.min(top, vh - hh - 8));
    p.style.left = left + window.scrollX + "px"; p.style.top = top + window.scrollY + "px";
  }
  const PYR = { gold: "gold", strict: "opp", multi: "pre", strong: "buy" };   /* 도움말 '신호 4단계 한눈에 보기'의 층 이름 */
  /* 클래식 신호판·캔들 칸의 ⓘ — 같은 설명에 그 칸에 적힌 말의 뜻을 더한다 */
  const EXL = (t, a) => `<p class="pt">${t}</p><div class="rel">${a.map(q => `<div style="margin:0 0 5px"><b>${q[0]}</b> ${q[1]}</div>`).join("")}</div>`;
  const EX = {
    board: () => EXL(K("과거 성적 표시", "Track-record labels"), [
      [K("검증", "Verified"), K("10년 동안 평소보다 5%p 이상 잘 맞았고 최근에도 재현된 신호", "Beat a normal day by 5+ pts over 10 years and held up recently")],
      [K("연구 후보", "Research"), K("평소보다 나았지만 표본이나 최근 재현이 부족한 신호", "Better than usual, but too few cases or not yet repeated")],
      [K("평소 수준", "Average"), K("나와도 과거 성적이 아무 날과 비슷했던 신호", "Past results were about the same as any day")]]),
    act: () => EXL(K("표시된 말의 뜻", "What the labels mean"), [
      [K("살 만함", "Buyable"), K("크게 빠진 뒤 돌아서는 첫 모양", "First turn after a deep drop")],
      [K("조금 팔기", "Trim"), K("볼린저밴드 위로 나간 단기 익절 자리", "Short-term profit spot above the band")],
      [K("비중 줄이기", "Cut size"), K("너무 많이 올라 크게 흔들릴 수 있는 자리", "Stretched — large swings are likely")],
      [K("사지 마", "Don't buy"), K("그 테마에서 이 모양 뒤에 자주 내렸던 자리", "This shape often led to drops in that theme")]])
      + `<button type="button" class="lk" data-mu-hz="1">${K("왜 3일~2주를 보나요?", "Why a 3-day to 2-week view?")}</button>`,
    tc: () => EXL(K("표시된 말의 뜻", "What the labels mean"), [
      [K("조금 팔기", "Trim"), K("같은 테마에서 이 캔들에 팔았을 때 평균 이익이 1% 이상", "Selling on this candle gained 1%+ on average in the theme")],
      [K("들고 가기", "Hold"), K("같은 테마에서 이 캔들에 팔면 평균 손해", "Selling on this candle lost on average in the theme")],
      [K("참고만", "Note only"), K("효과가 작거나 표본이 5건 미만", "Little effect, or fewer than 5 cases")]])
  };
  function popKind(by, k) {
    const ex = (EX[by.dataset.muEx] || (() => ""))();
    const b = PB[k](), body = b.length === 4 ? b[1] + b[2] : b[1], det = b[b.length - 1];
    const py = PYR[k] ? `<button type="button" class="lk" data-mu-pyr="${PYR[k]}">${K("신호 4단계 한눈에 보기", "See the 4 signals at a glance")}</button>` : "";
    openPop(by, `<div data-noi18n><p class="pk">${PL(k)}</p><p class="ph">${b[0]}</p>${body}${ex}${more(det, k)}${py}</div>`, PL(k));
  }
  /* 종목 카드의 신호 이름 → 그 신호의 실제 조건·원래 설명 문장·검증 기간과 표본(전부 기존 값) */
  function popSig(by) {
    const s = allStocks().find(z => z.ticker === by.dataset.t); if (!s) return; const code = by.dataset.c, src = by.dataset.muSig; let nm = "", cond = "", say = "", rows = [], pic = "", foot = "";
    const pc = v => (v == null ? "–" : Math.round(v * 1000) / 10 + "%"), av = v => (v == null ? "–" : (v > 0 ? "+" : "") + Number(v).toFixed(1) + "%"), nt = v => (EN() ? TRX(v) : v);
    try { const rm = maMini(s, code) || realMiniCandles(s, 5, 2); pic = rm ? `<div class="pv" style="max-width:150px">${rm.replace(/ width="\d+" height="\d+"/, "")}<small>${maMini(s, code) ? K("실제 이동평균선", "Real moving averages") : K("실제 최근 5거래일", "Last 5 real days")}</small></div>` : ""; } catch (e) {}
    const fromStat = st => { if (!st) return; const a = st.avg || {}; [[5, st.hit5, a["5"]], [10, st.hit10, a["10"]]].forEach(q => { if (has(q[1])) rows.push([q[0] + K("거래일", "d"), pc(q[1]), av(q[2]), nf(st.n)]); }); foot = K(`같은 날 여러 종목은 1건으로 묶은 전체 관심종목 기록이에요.`, "All watchlist names; several on one day count as one case.") + (has(st.base10) ? K(` 평소 10거래일 상승 비율은 ${pc(st.base10)}예요.`, ` The usual 10-day share is ${pc(st.base10)}.`) : ""); };
    if (src === "c") { const pw = (patternWidgetRows([s]) || [])[0]; if (!pw) return; nm = pwName(pw); cond = condOf(pw.code) || pw.why; try { const st = sbStat(pw.code, s.category); fromStat(st); if (st) say = sbOneLine({ s: s, kind: pw.p >= 3 ? "green" : "red", code: pw.code, stat: st, verdict: st.verdict, good: /검증 완료|검증됨|75% 달성/.test(st.verdict) }); } catch (e) {} }
    else { const x = sbItemsFor(s, { main: true }).find(q => q.code === code); if (!x) return; nm = clean(x.name); try { say = sbOneLine(x); } catch (e) {}
      if (x.site) { cond = (s.sig && s.sig.line) || ""; const r = (sbSiteStats() || {})[code === "SITE_rev" ? "rev" : "pull"] || {}; [1, 3, 5, 7, 10, 20].forEach(h => { const q = r[h]; if (q && q.n >= VF_MIN && has(q.rate)) rows.push([h + K("거래일", "d"), q.rate + "%", av(q.avg), nf(q.n) + (has(q.wins) ? `<small> / ${nf(q.wins + q.losses)}</small>` : "")]); }); foot = K("이 사이트가 실제로 낸 신호의 전체 종목 기록이에요. 건수는 전체 / 보합(±1%)을 뺀 계산 건수예요.", "This site's own signals, all stocks. Cases = total / used after removing flat moves (±1%)."); }
      else if (x.rare) cond = x.rare.rule || ""; else { cond = condOf(code); fromStat(x.stat); } }
    const h = `<p class="pk">${src === "c" ? PL("candle") : PL("today")} · ${E(nt(s.name || s.ticker))}</p><p class="ph">${E(nt(nm))}</p>${pic}${cond ? `<p class="pi">${E(EN() ? whyEn(cond) : cond)}</p>` : ""}${say ? `<p class="ps">${E(nt(say))}</p>` : ""}${rows.length ? `<p class="pt">${K("전체 종목 검증", "All-stock validation")}</p><table><tr><th></th><th>${K("적중률", "Hit rate")}</th><th>${K("평균 수익률", "Avg return")}</th><th>${K("건수", "Cases")}</th></tr>${rows.map(r => `<tr><td>${r[0]}</td><td><b>${r[1]}</b></td><td>${r[2]}</td><td>${r[3]}</td></tr>`).join("")}</table><p class="ps" style="font-size:12px">${foot}</p>` : ""}`;
    openPop(by, `<div data-noi18n>${h}</div>`, nt(nm));
  }
  const condOf = c => { try { return SB_COND[c] || SB_COND[String(c).split("_")[0] + "_"] || ""; } catch (e) { return ""; } };
  function toggleInfo(b) {
    const g = main.querySelector(".mu-gx"); closePop(false);
    if (g) { g.remove(); b.setAttribute("aria-expanded", "false"); return; }
    b.closest(".mu-h").insertAdjacentElement("afterend", mk("div", "mu-gx", PK.map(k => `<button type="button" data-mu-pop="${k}" aria-haspopup="dialog" aria-expanded="false" class="${k === "gold" ? "g" : ""}">${IC[k]}<span data-noi18n>${PL(k)}</span></button>`).join(""))); b.setAttribute("aria-expanded", "true");
  }
  function drawCharts(root) {
    [].forEach.call(root.querySelectorAll(".mu-idc"), box => {
      if (box.firstChild || !box.offsetParent) return;
      try { const s = allStocks().find(z => z.ticker === box.dataset.t), I = s && intraday(s); if (!I || !I.rows.length) return;
        const tf = MU.tf.get(s.ticker) || 5, rows = tf !== 5 && I.tf && I.tf[tf] && I.tf[tf].length ? I.tf[tf] : I.rows;
        idDraw(box, rows, s.ticker, null, rows === I.rows && I.sig ? [I.sig.ts] : null, null, null); } catch (e) {}
    });
  }
  function paintSig() {
    const n = main.querySelector(".mu-sb"); if (!n) return;
    let h; try { h = sigHtml(); } catch (e) { if (window.console) console.error("main-ui", e); return; }
    const g = main.querySelector(".mu-sg");
    if (g && g._muH !== h[0]) { if (popBy && g.contains(popBy)) closePop(false); g._muH = h[0]; g.innerHTML = h[0]; }
    if (n._muH === h[1]) return;
    if (popBy && n.contains(popBy)) closePop(false);
    n._muH = h[1]; n.innerHTML = h[1]; drawCharts(n);
  }

  /* AI 종합 분석(v2) — 실제 운영(이번 주 · 마지막 선정)과 관찰 순위, 과거 백테스트를 줄로 나눠 적는다. 값은 요약 파일(econ_dash.json) 그대로이고 여기서 고르거나 계산하지 않는다 */
  const bb = k => (window.BB ? ` data-bb="${k}" role="button" tabindex="0"` : "");   // 누르면 판정 이유 말풍선(hint-ui.js)
  function aiBox(ai) {
    const d = ai.ind || {}, b = ai.bt || {}, L = ai.live, q = L && L.last, rows = ai.rows || [], ps = rows.filter(r => r.pick), un = T("확인 전", "pending"), nw = h => `<span class="nw">${h}</span>`;
    const names = a => a.map((r, i) => nw(N(r.name) + (i < a.length - 1 ? "," : ""))).join(" "), pc = v => `<span class="${v > 0 ? "up" : v < 0 ? "down" : ""}" data-noi18n>${v > 0 ? "+" : v < 0 ? "−" : ""}${Math.abs(v).toFixed(1)}%</span>`;
    const A = window.BB && window.BB.ai ? window.BB.ai(ai) : { k: "기준 미충족", e: "Bar not met" };   // 기준을 못 넘은 주와 아직 계산하지 않은 주를 나눈다
    const row = (k, ks, v, s) => `<div class="ar"><span class="k">${k}${ks ? `<i>${ks}</i>` : ""}</span><div><b>${v}</b>${s ? `<small>${s}</small>` : ""}</div></div>`;
    /* 이번 주 픽 */
    const now = row(T("이번 주 픽", "This week"), "", ai.abstain ? `<span${bb("wait")}>${T(A.k, A.e)}</span>` : ps.length ? names(ps) : un, A.late ? T(`${md(ai.asof)} 종가까지 계산 · ${md(A.d)} 종가 반영 전`, `scored to ${md(ai.asof)} · ${md(A.d)} close pending`) : T(`${md(ai.asof)} 종가 기준${ai.abstain ? " · 매수 타이밍 탐색 중" : ""}`, `as of ${md(ai.asof)} close${ai.abstain ? " · looking for an entry" : ""}`));
    /* 마지막으로 실제 고른 테마 — 관망 주에도 늘 보인다. 고른 적이 없으면 없다고 적는다 */
    const lastS = q && (q.n == null || q.ret == null ? T(`${md(q.signal)} 선정 · ${q.n == null ? "다음 거래일 종가부터 수익률 계산" : "수익률 확인 전"}`, `picked ${md(q.signal)} · ${q.n == null ? "return starts at the next close" : "return pending"}`)
      : T(`${md(q.signal)} 선정 · ${q.done ? `${q.h}거래일 종료` : `${q.n}거래일째`} · 누적 `, `picked ${md(q.signal)} · ${q.done ? `${q.h}d closed` : `day ${q.n}`} · total `) + pc(q.ret));
    const last = row(T("최근 실제 선정", "Last actual pick"), "", !L ? un : q ? names(q.picks) : `<span${bb("live")}>${T("실전 신호 추적 중", "Tracking live signals")}</span>`, q ? lastS : L && L.weeks ? T(`${md(L.from)}부터 ${L.weeks}주 · 실제 신호 0회`, `0 live signals in ${L.weeks} weeks since ${md(L.from)}`) : "");
    /* 관찰 순위 — 지금 점수 상위 3개. 이번 주 정식으로 고른 테마는 위에 이미 있으므로 뺀다 */
    const w3 = rows.slice(0, 3).filter(r => !r.pick), obs = w3.length ? row(T("유망 테마", "Promising themes"), T("관찰 순위", "watch list"), w3.map(r => `<span class="nw o"><em data-noi18n>${r.rank}</em>${N(r.name)}</span>`).join(" ")) : "";
    /* 과거 백테스트 */
    const cell = (k, v) => `<div><span data-noi18n>${k}</span><b data-noi18n>${v}</b></div>`, past = d.win != null ? `<div class="ab"><p data-noi18n>${K("과거 백테스트", "Past backtest")}<i>${K("실제 운영 기록 아님", "not live results")}</i></p><div>${cell(K("픽 발생률", "Weeks with a pick"), b.freq != null ? b.freq + "%" : K("확인 전", "pending"))}${cell(K(`${d.h}거래일 상승 적중률`, `Up after ${d.h}d`), d.win + "%")}${cell(K("검증 표본", "Sample"), K(`${nf(d.n)}건`, nf(d.n)))}</div></div>` : "";
    /* 접어 둔 자세한 내용 */
    const li = (k, v) => `<li><b data-noi18n>${k}</b>${v}</li>`, pre = L && L.pre, dt = [], top = ai.rule && ai.rule.q != null ? Math.round((1 - ai.rule.q) * 100) : null;
    if (q && q.n != null) dt.push(li(K("선정 이후 수익률", "Return since pick"), q.picks.map(x => nw(N(x.name) + " " + (x.ret == null ? un : pc(x.ret)))).join(", ") + T(`<br>${md(q.entry)} 종가에 사서 ${md(q.asof)} 종가까지 · 비용 ${q.cost}% 뺀 값${q.bench != null ? " · 같은 기간 S&P500 " : ""}`, `<br>bought at ${md(q.entry)} close, through ${md(q.asof)} · after ${q.cost}% cost${q.bench != null ? " · S&P 500 " : ""}`) + (q.bench != null ? pc(q.bench) : "")));
    if (L && L.weeks) dt.push(li(K("실제 운영", "Live record"), T(`${md(L.from)}부터 매주 기록 · ${L.weeks}주 중 실제 신호 ${L.weeks - L.rest}회 · ${L.scored ? `결과가 나온 ${nf(L.scored)}건 중 ${L.win}% 상승` : "아직 결과가 나온 픽 없음"}`, `weekly since ${md(L.from)} · ${L.weeks - L.rest} live signal(s) in ${L.weeks} weeks · ${L.scored ? `${L.win}% of ${nf(L.scored)} closed picks rose` : "no closed picks yet"}`)));
    if (d.win != null) dt.push(li(K("과거 백테스트", "Past backtest"), T(`${b.weeks ? `${b.from}년 이후 ${b.weeks}주 중 ${b.sig_weeks}주에만 골랐고, ` : ""}고른 ${nf(d.n)}건 중 ${d.win}%가 ${d.h}거래일 뒤 올랐어요.${d.base != null ? ` 같은 기간 아무 테마나 고르면 ${d.base}%예요.` : ""}`, `${b.weeks ? `Picked in ${b.sig_weeks} of ${b.weeks} weeks since ${b.from}. ` : ""}${d.win}% of ${nf(d.n)} picks were up after ${d.h} trading days${d.base != null ? ` (any theme: ${d.base}%)` : ""}.`)));
    dt.push(li(K("매수 조건", "Buy condition"), top == null ? un : T(`${ai.abstain ? "유망 테마는 찾았어요. 매수 조건이 충족되는 시점을 추적하고 있어요.<br>" : ""}1위 점수가 최근 2년 중 상위 ${top}% 안에 들지 못하면 그 주는 고르지 않아요.`, `${ai.abstain ? "Promising themes are found. We are tracking when the buy conditions are met.<br>" : ""}If the top score is not in the top ${top}% of the last two years, it picks nothing that week.`)));
    if (pre) dt.push(li(K(`${md(pre.asof)} 시험 계산`, `${md(pre.asof)} trial run`), names(pre.names.map(x => ({ name: x }))) + T(` — 합격선 ${pre.need}%에 못 미친 이전 모델(${pre.win}%)이라 실제 선정으로 세지 않아요.`, ` — from an earlier model that missed the ${pre.need}% bar (${pre.win}%), so it is not counted as an actual pick.`)));
    return `<div class="mu-ml mu-ai"><p class="at">${N(ai.title)}</p><div class="ag">${now}${last}${obs}${past}</div><details class="ad"><summary data-noi18n>${K("자세히", "Details")}<i class="mu-chev"></i></summary><ul>${dt.join("")}</ul></details></div>`;
  }

  /* ── 마켓 브리핑: 해석과 요약만. 자세한 표·순위·위험 수치는 옵션·경제 탭에 있으므로 여기서 반복하지 않는다.
        옵션·경제 탭이 읽는 요약 파일(backtest/econ_dash.json)의 값 그대로 — 새 점수·새 등급을 만들지 않는다. ── */
  function ecoHtml() {
    const D = MU.eco, M = (D && D.market) || {}, rg = M.regime || {}, core = (D && D.core) || [];
    const head = `<div class="mu-h"><h2 data-noi18n>${K("마켓 브리핑", "Market briefing")}</h2><span data-noi18n>${rg.date ? K(md(rg.date) + " 기준", "as of " + md(rg.date)) : ""}</span></div>`;
    if (!D) return head + `<p class="mu-none" data-noi18n>${MU.ecoTry === "fail" ? K("지금은 자료를 불러오지 못했어요", "Could not load the data right now") : K("불러오는 중이에요", "Loading…")}</p>`;
    const un = () => `<span data-noi18n>${K("확인 전", "pending")}</span>`, op = M.opt || {}, ec = M.econ || {}, vol = op.vol || {}, spy = op.spy || {}, geo = M.geo || {};
    const V = v => (v ? N(v) : un()), fl = /^([^(]+)\((.+)\)$/.exec((op.flow && op.flow.label) || ""), vm = /VIX\s*([\d.]+)/.exec(vol.label || ""), vl = / — (높은 편|낮은 편|보통)/.exec((M.say || []).join(" "));
    const VL = { "높은 편": ["높은 편", "high"], "낮은 편": ["낮은 편", "low"], "보통": ["보통", "normal"] }[vl && vl[1]];
    const lead = rg.ko && ec.label ? T("미국 증시는 ", "US stocks: ") + N(rg.ko) + T(", 실물경제는 ", " · real economy: ") + N(ec.label) + T("예요", "").replace("예요", jong(ec.label) ? "이에요" : "예요") : un();
    /* 지표마다 그 값의 실제 날짜. 들어왔어야 할 날이 지났으면 '미갱신' */
    let anyQ = 0; const dt = (d, k) => { const q = d && window.BB && window.BB.late && window.BB.late(d, k); if (q) anyQ = 1; return d ? `<i class="dt${q ? " q" : ""}" data-noi18n>${q ? K("미갱신 ", "Delayed ") : ""}${md(d)}</i>` : ""; };
    const cells = `<div class="mu-m3"><div${rg.ko ? bb("regime") : ""}><span class="k" data-noi18n>${K("미국 증시", "US stocks")}${dt(rg.date)}</span><b>${V(rg.ko)}</b><small>${rg.detail ? N(rg.detail) : ""}</small></div>
      <div${op.flow ? bb("opt") : ""}><span class="k" data-noi18n>${K("옵션 수급", "Options flow")}${dt((op.flow || {}).asof || op.session)}</span><b>${fl ? N(fl[1]) : V(op.flow && op.flow.label)}</b><small>${fl ? N(fl[2]) : ""}</small></div>
      <div${vm ? bb("risk") : ""}><span class="k" data-noi18n>${K("주요 위험", "Key risk")}${dt(vol.asof || op.session)}</span><b data-noi18n>${vm ? "VIX " + vm[1] : K("확인 전", "pending")}</b><small data-noi18n>${[VL ? K("변동성 " + VL[0], "volatility " + VL[1]) : "", has(geo.pctl10y) ? K(`지정학 상위 ${Math.max(1, Math.round(100 - geo.pctl10y))}%`, `geopolitics top ${Math.max(1, Math.round(100 - geo.pctl10y))}%`) + " " + dt(geo.last, "geo") : ""].filter(Boolean).join("<br>")}</small></div></div>`.replace('class="mu-m3"', () => `class="mu-m3${anyQ || EN() ? " st" : ""}"`);   // 날짜가 길어지면 세 칸 모두 한 줄 아래로 — 값 높이를 맞춘다
    /* 주목할 테마 — 기존 순위에서 실제로 '선정'된 테마와 그 순위에 적힌 근거만. 선정이 없으면 이 줄을 만들지 않는다 */
    const pk = new Map(); core.forEach(c => { if (c.abstain) return; (c.rows || []).filter(r => r.pick).forEach(r => { let o = pk.get(r.key); if (!o) pk.set(r.key, (o = { r: r, n: 0, src: [] })); o.n++; o.src.push([c.title, r.rank]); }); });
    const ths = [...pk.values()].sort((a, b) => b.n - a.n || a.src[0][1] - b.src[0][1]), th = ths[0], paren = q => String(q).replace(/ — (.+)$/, " ($1)");
    const thHtml = th ? `<div class="mu-ml"><span class="k" data-noi18n>${K("주목할 테마", "Theme to watch")}</span><b>${N(th.r.name)}</b>${(th.r.why || [])[0] ? ` <span class="d">${N(paren(th.r.why[0]))}</span>` : ""}<span class="s">${th.src.map(z => N(z[0]) + T(` ${z[1]}위`, ` #${z[1]}`)).join(T(" · ", " · "))}</span></div>` : "";
    const ai = core.find(c => /^AI 종합/.test(c.title || "")), aiHtml = ai ? aiBox(ai) : "";
    return head + `<div class="mu-mk"><p class="mu-mid">${lead}</p>${cells}<div class="mu-m2">${thHtml}${aiHtml}</div><button type="button" class="mu-go" data-mu-econ data-noi18n>${K("옵션·경제에서 자세히 보기", "See details in Options·Macro")}</button></div>`;
  }
  function ecoLoad() {
    if (MU.eco || MU.ecoTry) return; MU.ecoTry = true;
    const urls = ["https://raw.githubusercontent.com/ShouldIBuyThis/stock-signals/main/backtest/econ_dash.json", "backtest/econ_dash.json"];
    (function next(i) {
      if (i >= urls.length) { MU.ecoTry = "fail"; paintEco(); return; }
      fetch(urls[i], { cache: "no-cache" }).then(r => { if (!r.ok) throw 0; return r.json(); }).then(j => { if (!j || !j.market) throw 0; MU.eco = j; window.__ED = window.__ED || j; (window.afterPress || (f => f()))(paintEco); }).catch(() => next(i + 1));
    })(0);
  }
  document.addEventListener("ss-dash", e => { if (MU.eco) { MU.eco = e.detail; paintEco(); } });   // 오래 열어 둔 화면에 새 요약이 왔을 때(hint-ui.js)
  function paintEco() { const n = main.querySelector(".mu-mkt"); if (n) n.innerHTML = ecoHtml(); }
  const ecoIO = "IntersectionObserver" in window ? new IntersectionObserver(es => { if (es.some(e => e.isIntersecting)) ecoLoad(); }, { rootMargin: "600px" }) : null;

  /* ── 배치 ── */
  function accRow(key, ic, name, desc, body) {
    const d = mk("details", ""); d.dataset.mu = key;
    d.appendChild(mk("summary", "mu-sum", "<b>" + name + "</b>" + (desc ? '<span class="sub">' + desc + "</span>" : "")));
    const b = mk("div", "mu-body"); if (typeof body === "string") b.innerHTML = body; else if (body) b.appendChild(body); d.appendChild(b);
    return d;
  }
  /* 황금신호 조건 보기 — 오늘 카드가 있으면 그 아코디언을 펼치고, 없으면 원래 자리(더 알아보기 › 오늘의 신호)를 연다 */
  function goldHelp() {
    let d = main.querySelector(".mu-gd"); if (!d) { d = main.querySelector('.mu-rows>details[data-mu="sb"]'); }
    if (!d) return; d.open = true; const to = d.closest(".mu-gc") || d.querySelector(".sb-gold-wrap") || d; setTimeout(() => to.scrollIntoView({ behavior: "smooth", block: "start" }), 30);
  }
  /* 클래식 — 기존 첫 화면을 그대로 두고 전환 버튼 한 줄만 맨 위에 붙인다. 브리핑용 계산·자료 읽기는 하지 않는다 */
  function classic() {
    document.body.classList.remove("mu-on"); if (MU.goldObs) { MU.goldObs.disconnect(); MU.goldObs = null; } if (ecoIO) ecoIO.disconnect();
    const old = cbar(), th = state.tab === "theme" && !!main.querySelector(":scope > .section");
    if (!th) { if (old) old.remove(); return; }
    if (!old) main.insertBefore(mk("div", "mu-cbar", segHtml("classic")), main.firstChild);
  }
  const cbar = () => main.querySelector(":scope > .mu-cbar");
  function apply() {
    if (MU.busy) return;
    if (viewOf() === "classic") { classic(); return; }
    const cb = cbar(); if (cb) cb.remove();
    const kids = [].slice.call(main.children);
    const top5 = kids.find(n => n.matches(".section") && n.querySelector(":scope > .widgets"));
    const board = kids.find(n => n.matches(".section.sb-board"));
    const flow = kids.find(n => n.matches(".section") && n.querySelector(".tfx, .heat"));
    if (state.tab !== "theme" || !top5 || !board || !flow) { document.body.classList.toggle("mu-on", !!main.querySelector(".mu-sig")); return; }
    if (main.querySelector(".mu-sig")) return;
    MU.busy = true;
    try {
      const bench = kids.find(n => n.matches("details.market-bench") && n.id !== "hkWatch"), hk = main.querySelector(":scope > #hkWatch"),
        hl = kids.find(n => n.matches("details.hl-box")), rs = kids.find(n => n.matches("details.rs-box"));
      const sig = mk("section", "mu mu-sig", `<div class="mu-h"><div class="mu-ht"><h2 data-noi18n>${K("시그널 브리핑", "Signal briefing")}</h2><button type="button" class="mu-i" data-mu-info aria-expanded="false" aria-label="${E(K("신호 설명", "Signal guide"))}">${IC.info}</button>${mkBtn()}</div>${segHtml("brief")}</div><div class="mu-sg"></div><div class="mu-gold-slot sb-board"></div><div class="mu-sb"></div>`), mkt = mk("section", "mu mu-mkt");
      /* 황금신호: 확정된 줄(.sb-goldrow.on)이 있을 때만 카드를 만들고 기존 상자를 통째로 카드의 아코디언 안에 둔다. 없으면 카드 전체가 없고 기존 상자는 원래 자리에 그대로. */
      const slot = sig.querySelector(".mu-gold-slot"), wrap = board.querySelector(".sb-gold-wrap"), home = document.createComment("mu-gold");
      if (wrap) { wrap.parentNode.insertBefore(home, wrap);
        const note = mk("p", "mu-goldnote", K("황금신호는 시그널 브리핑에 모아 보여요.", "Golden signals are shown in the Signal briefing.")); note.setAttribute("data-noi18n", "");
        /* 카드 = 최근 3거래일 안에 황금신호가 확정된 종목. 기존 상자는 오늘 확정된 줄(.sb-goldrow.on)이 있을 때만 카드의 아코디언 안으로 옮기고, 아니면 원래 자리에 둔다 */
        const back = () => { if (wrap.parentNode !== home.parentNode) { if (note.parentNode) note.parentNode.removeChild(note); home.parentNode.insertBefore(wrap, home.nextSibling); } };
        const place = () => {
          const on = !!wrap.querySelector(".sb-goldrow.on"), all = goldRows(), G = all.filter(x => inM(x.s)); MU.goldIn = new Set(all.map(x => x.s.ticker));
          if (!on && !all.length) { back(); slot.innerHTML = ""; return; }
          let c = slot.querySelector(".mu-gc"); if (!c) { c = mk("div", "mu-gc c2", '<div class="gtop"></div>'); slot.appendChild(c); }
          const gd = c.querySelector(".mu-gd");
          if (on && !gd) { const d = mk("details", "mu-gd", `<summary><span data-noi18n>${K("발생 근거 및 과거 검증", "Why it fired and past validation")}</span><span class="mu-chev"></span></summary>`); d.open = MU.gd; c.appendChild(d); d.appendChild(wrap); home.parentNode.insertBefore(note, home.nextSibling); }
          else if (!on && gd) { back(); gd.remove(); }
          const t = c.querySelector(".gtop"), g = G.length ? goldTop(G) : ""; if (t._h !== g) { if (popBy && t.contains(popBy)) closePop(false); t._h = g; t.innerHTML = g; drawCharts(t); }
          /* 시장을 고르면 그 시장의 종목만. 고른 시장에 황금신호가 없으면 카드를 감춘다(기존 상자는 그대로 남아 있다) */
          c.hidden = !G.length; const mz = mkOf();
          if (on) { [].forEach.call(wrap.querySelectorAll(".sb-goldrow"), q => { const k = q.querySelector("[data-rankgoto]"); q.hidden = !!k && mz !== "all" && (mz === "kr") !== /\.(KS|KQ)$/.test(k.dataset.rankgoto); }); noCup(wrap); }
        };
        MU.goldPlace = place; place(); if (MU.goldObs) MU.goldObs.disconnect(); MU.goldObs = new MutationObserver(() => { place(); paintSig(); }); MU.goldObs.observe(wrap, { childList: true }); }
      /* 테마별 종목 — TOP 5 안에 있던 기존 상자를 그대로 테마 흐름 바로 아래로(항상 펼침) */
      const sl = top5.querySelector(".widgets .sectorlist"), dashW = sl && sl.closest(".widget"), dash = mk("div", "mu-dash");
      /* 핵심 시그널 TOP 5 — 기존 구역을 접힘 상자 안으로(기본 접힘) */
      const t5 = mk("details", "mu mu-top5"); t5.open = MU.top5;
      t5.appendChild(mk("summary", "mu-sum", `<b>${T("핵심 시그널 TOP 5", "Top 5 key signals")}</b><span class="sub" data-noi18n>${K("정밀 · 종합 · 반등 · 추세 · 거래량 · 캔들·패턴 · 시장 선택", "Precision · Overall · Rebound · Trend · Volume · Candle & pattern · market filter")}</span>`));
      /* 더 알아보기 — 기존 보조 메뉴 전부 */
      const more = mk("section", "mu mu-moreb", `<div class="mu-h"><h2 data-noi18n>${K("더 알아보기", "More")}</h2></div>`), rows = mk("div", "mu-rows"); more.appendChild(rows);
      const hkb = mk("section", "mu mu-hkb");
      main.appendChild(sig); main.appendChild(mkt); main.appendChild(flow); main.appendChild(dash);
      main.appendChild(t5); main.appendChild(more); main.appendChild(hkb);
      if (dashW) dash.appendChild(dashW);
      t5.appendChild(top5);
      rows.appendChild(accRow("sb", "🚦", T("오늘의 신호", "Today's signals"), `<span data-noi18n>${K("상세 신호판 · 색깔별 신호 · 황금신호 후보", "Full signal board · by colour · golden-signal candidates")}</span>`, board));
      if (hl) { hl.dataset.mu = "hl"; rows.appendChild(hl); }
      const lead = [].slice.call(flow.querySelectorAll(":scope > .tkrec-note, :scope > .tkrec.tf2, :scope > details.acc"));
      if (lead.length) { const lb = mk("div", ""); lead.forEach(n => lb.appendChild(n)); rows.appendChild(accRow("lead", "🔭", T("앞설 테마 TOP5", "Leading themes TOP5"), `<span data-noi18n>${K("미장 전용 · 이전 방식 TOP3 포함", "US only · includes the previous TOP3")}</span>`, lb)); }
      if (rs) { rs.dataset.mu = "rs"; rows.appendChild(rs); }
      /* '모든 지표는 장 마감 후 종가 기준입니다' — 맨 위에 있던 기존 설명을 글자 그대로 이 줄로 옮겨 보여 준다 */
      const sd = topStrip && topStrip.querySelector("details"), sdBody = sd && sd.querySelector(":scope > div");
      if (sdBody) rows.appendChild(accRow("basis", "🕘", "모든 지표는 장 마감 후 종가 기준입니다", "", '<div class="mu-basis">' + sdBody.innerHTML.replace(/\sid="[^"]*"/g, "") + "</div>"));
      if (bench) { bench.dataset.mu = "bench"; rows.appendChild(bench); }   /* 미국지수 전용은 맨 아래(2026-12-31 사용자 요청) */
      if (hk) { hk.dataset.mu = "hk"; hkb.appendChild(hk); const hs = hk.querySelector(":scope > summary"); if (hs) hs.classList.add("mu-sum"); } else hkb.style.display = "none";
      [].forEach.call(rows.children, d => { d.open = MU.more === d.dataset.mu; const sm = d.querySelector(":scope > summary"); if (sm) sm.classList.add("mu-sum"); });
      document.body.classList.add("mu-on");
      paintSig(); mkt.innerHTML = ecoHtml();
      if (ecoIO) { ecoIO.disconnect(); ecoIO.observe(mkt); } else ecoLoad();
    } catch (e) { if (window.console) console.error("main-ui", e); }
    MU.busy = false;
  }
  /* 펼치고 접을 때 누른 줄이 화면에서 움직이지 않게 한다(위쪽 상자가 접히면 그만큼 화면을 옮긴다) */
  function stay(el, fn) { const h = document.documentElement, y = el().getBoundingClientRect().top; h.style.overflowAnchor = "none"; fn(); const n = el(); if (n) { const d = n.getBoundingClientRect().top - y; if (Math.abs(d) > .5) window.scrollBy({ top: d, behavior: "instant" }); } requestAnimationFrame(() => requestAnimationFrame(() => { h.style.overflowAnchor = ""; })); }
  /* 접힘 기억 · 더 알아보기는 하나만 펼치기 · 종목 상세는 펼칠 때 만든다 */
  main.addEventListener("toggle", e => {
    const d = e.target; if (!d || !d.matches) return;
    if (d.matches(".mu-top5")) MU.top5 = d.open;
    else if (d.matches(".mu-gd")) { if (d.isConnected) MU.gd = d.open; }
    else if (d.matches(".mu-how")) { if (d.open) MU.how.add(d.dataset.h); else if (d.isConnected) MU.how.delete(d.dataset.h); }
    else if (d.matches(".mu-det")) {
      const t = d.dataset.t;
      if (d.open) { MU.det.add(t); if (!d.querySelector(".mu-card")) { const x = sigRows().find(r => r.s.ticker === t); if (x) { d.insertAdjacentHTML("beforeend", detHtml(x)); const n = main.querySelector(".mu-sb"); if (n) n._muH = null; } } drawCharts(d); }
      else if (d.isConnected) MU.det.delete(t);
    } else if (d.matches(".mu-bx")) {
      const t = d.dataset.t, def = d.dataset.d === "1"; if (d.isConnected) { if (d.open === def) MU.xo.delete(t); else MU.xo.set(t, d.open); }
      if (d.open && !d.querySelector(".xb")) { const x = sigRows().find(r => r.s.ticker === t); if (x) d.insertAdjacentHTML("beforeend", xBody(x, x.S)); }
    } else if (d.matches(".mu-b1")) { if (d.open) { MU.b1.add(d.dataset.t); xFill(d); } else if (d.isConnected) MU.b1.delete(d.dataset.t);
    } else if (d.matches(".mu-chd")) { if (d.open) { MU.ch.add(d.dataset.t); drawCharts(d); } else if (d.isConnected) MU.ch.delete(d.dataset.t); }
    else if (d.parentNode && d.parentNode.classList && d.parentNode.classList.contains("mu-rows")) {
      if (d.open) { MU.more = d.dataset.mu; [].forEach.call(d.parentNode.children, o => { if (o !== d && o.open) o.open = false; }); }
      else if (MU.more === d.dataset.mu) MU.more = "";
    }
  }, true);
  main.addEventListener("click", e => {
    const t = e.target.closest ? e.target : null; if (!t) return;
    if (t.closest("[data-mu-mkt]")) { setMkt(); return; }
    /* 승률 한 줄 — 하나를 펼치면 다른 종목은 접힌다. 누른 줄은 화면의 같은 자리에 그대로 둔다 */
    const rs = t.closest(".mu-rc>summary");
    if (rs) { e.preventDefault(); const d = rs.parentNode, on = !d.open; stay(() => rs, () => { [].forEach.call(main.querySelectorAll(".mu-rc[open]"), o => { if (o !== d) o.open = false; }); d.open = on; MU.rc = on ? d.dataset.t : ""; const r = d.querySelector(".mu-rec"); if (r) r.classList.toggle("mu-an", on); }); return; }
    /* 황금신호 종목 이름 — 기존 상세 분석 펼치기/접기 */
    const gs = t.closest("[data-mu-gs]");
    if (gs) { const k = gs.dataset.muGs, q = () => main.querySelector(`[data-mu-gs="${k}"]`); stay(q, () => { MU.gs = MU.gs === k ? "" : k; if (MU.goldPlace) MU.goldPlace(); const n = q(), z = n && n.closest(".mu-gs").querySelector(".mu-gb"); if (n) n.focus({ preventScroll: true }); if (z) z.classList.add("mu-an"); }); return; }
    const jp = t.closest("[data-mu-jump]");
    if (jp) { const k = jp.dataset.muJump, q = () => main.querySelector(k === "gold" ? ".mu-gc:not([hidden])" : `.mu-stk[data-k="${k}"]`); if (!q() && !MU.all) { MU.all = true; paintSig(); }
      const n = q(); if (n) { const hd = document.querySelector("header"), hs = hd && /sticky|fixed/.test(getComputedStyle(hd).position) ? hd.offsetHeight : 0; window.scrollTo({ top: window.scrollY + n.getBoundingClientRect().top - hs - 14, behavior: matchMedia("(prefers-reduced-motion:reduce)").matches ? "auto" : "smooth" }); n.classList.remove("mu-hi"); void n.offsetWidth; n.classList.add("mu-hi"); } return; }
    const ib = t.closest("[data-mu-info]"); if (ib) { toggleInfo(ib); return; }
    const pb = t.closest("[data-mu-pop]"); if (pb) { popKind(pb, pb.dataset.muPop); return; }
    const sg = t.closest("[data-mu-sig]"); if (sg) { popSig(sg); return; }
    const tfb = t.closest("[data-mu-tf]");
    if (tfb) { MU.tf.set(tfb.dataset.t, +tfb.dataset.muTf); const wrap = tfb.closest(".mu-chart"); if (wrap) { [].forEach.call(wrap.querySelectorAll("[data-mu-tf]"), b => b.classList.toggle("on", b === tfb)); const box = wrap.querySelector(".mu-idc"); if (box) { box.innerHTML = ""; drawCharts(wrap); } const n = main.querySelector(".mu-sb"); if (n) n._muH = null; } }
    else if (t.closest("[data-mu-all]")) { MU.all = !MU.all; paintSig(); }
    else if (t.closest("[data-mu-econ]")) { const b = document.querySelector('#tabs [data-tab="econ"]'); if (b) b.click(); }
  });
  /* 팝업 밖을 누르거나 Esc·닫기 버튼 → 닫힘. 다른 신호를 누르면 앞의 팝업은 저절로 닫힌다 */
  document.addEventListener("click", e => {
    if (!popEl || !e.target.closest) return; const t = e.target;
    if (popEl.contains(t)) { const y = t.closest("[data-mu-pyr]"); if (y) { const k = y.dataset.muPyr; closePop(false); goPyramid(k); return; } if (t.closest("[data-mu-px]")) closePop(true); else if (t.closest("[data-mu-hz]")) { closePop(false); openPatternHorizonHelp(); } else { const f = t.closest("[data-mu-full]"); if (f) { const k = f.dataset.muFull; closePop(false); if (k === "gold") goldHelp(); else openSignalScoringHelp(); } } return; }
    if (!t.closest("[data-mu-pop],[data-mu-sig],[data-mu-info]")) closePop(false);
  });
  document.addEventListener("keydown", e => { if (e.key === "Escape" && popEl) closePop(true); });
  document.addEventListener("toggle", e => { if (popEl && popEl.contains(e.target)) placePop(); }, true);
  window.addEventListener("resize", placePop);
  new MutationObserver(() => { if (popBy && !popBy.isConnected) closePop(false); apply(); }).observe(main, { childList: true });
  /* 장중 조회 결과가 바뀌면(사용자가 조회 버튼을 눌렀을 때) 브리핑의 장중 칸만 다시 그린다 */
  const idp = document.getElementById("idPanel");
  if (idp) new MutationObserver(() => { clearTimeout(MU.idT); MU.idT = setTimeout(() => { if (document.body.classList.contains("mu-on")) { if (MU.goldPlace) MU.goldPlace(); paintSig(); } }, 400); }).observe(idp, { childList: true, subtree: true });
  /* 장바구니 화면(cart-ui.js)이 같은 표시 부품을 쓰게 여는 연결부 — 읽기 전용, 화면에는 아무 영향이 없다 */
  const buyNear = on => ["gold", "strict", "multi", "strong"].find(k => on[k]) || null;   /* 최근 3거래일 안에 켜진 매수 신호 가운데 가장 높은 것(onset이 이미 3거래일만 본다) */
  const rowOf = (s, mm) => { const H = histOf(s, mm), C = crossOf(s), on = { strong: onset(H.lab, ON.strong), strict: onset(H.lab, ON.strict), multi: onset(H.lab, ON.multi), gold: onset(H.gold, ON.gold) }; return { s: s, H: H, on: on, C: C, S: Object.assign(stOf(C), { buy: buyNear(on) }) }; };
  window.__muKit = { MU, K, E, T, N, md, L, SPK, mk, isKr, dot, clean, nf, px, pwName, HZ, XT, onStr, xState, xParts, xLab, xRows, xBlk, tlHtml, recOf, recGrid, intraday, idFlow, vwS, chartBox, idMain, drawCharts, popKind, popSig, rowOf, sigRows, goldRows, inM };
  apply();
  document.addEventListener("click", e => {
    const b = e.target.closest && e.target.closest("[data-mu-mode]"); if (!b) return;
    const v = b.dataset.muMode; if (v === viewOf()) return;
    const y = window.scrollY, at = b.getBoundingClientRect().top; setView(v); render(); apply(); window.scrollTo(0, y);
    /* 클래식에는 기존 종가 기준 띠가 위에 다시 보이므로 그만큼 화면을 옮겨 버튼이 누른 자리에 그대로 있게 한다 */
    const n = document.querySelector('[data-mu-mode="' + v + '"]'); if (n) { window.scrollTo(0, y + n.getBoundingClientRect().top - at); n.focus({ preventScroll: true }); }
  });
})();
