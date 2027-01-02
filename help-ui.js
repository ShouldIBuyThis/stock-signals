/* help-ui.js — 도움말 v2(2026-12-24). 도움말 탭을 처음 열 때만 index.html이 이 파일을 받는다(첫 화면 요청 0).
   못 받거나 여기서 오류가 나면 index.html의 helpHtml()이 기존 renderHelp() 화면을 그대로 보여 준다.
   · 하는 일: 기존 renderHelp()가 만든 HTML을 받아 '접힌 줄'로 다시 묶는다. 들어가면 전부 닫혀 있고, 누른 줄만 펼쳐진다.
     순서 = 황금신호 성공사례 → 개별주 대표사례(강한매수 · 강한다중 · 다중신호, 각각 접힘) → 적중률 세 줄(섹터 · 개별주 · 나스닥, 줄 오른쪽에 대표 숫자) → 기존 상세 도움말 → 방명록.
     2026-12-24 사용자 지시: 설명 문구(머리말 · 묶음 설명 · 구역 머리글 · 덧붙임)는 뺐다. 숫자·표·사례 카드·상태 표시(보류 · 관망)는 그대로다.
   · 황금신호·성공 사례·검증 표·상세 도움말의 안쪽 HTML은 기존 것을 그대로 옮긴다(삭제·수치 변경 없음).
   · 숫자는 전부 기존 함수·자료 파일에서 읽는다 — 산식·원장·순위 계산·정렬은 하나도 건드리지 않는다.
   · 색·글자·여백은 econ.js의 .oe 규격(--oe-*, --ep-*)과 같은 이름·같은 값이다. econ.js는 옵션·경제 탭을 처음 열 때만
     받기 때문에(지연 로딩) 그 CSS가 없는 화면에서도 똑같이 보이도록 토큰을 .hx-sh 안에만 따로 둔다.
   · .hx-inner = 기존 블록을 담는 칸. 글자 크기·줄 높이·자간을 페이지 기본값(body 14px, 640px 이하 13.5px)으로 되돌려 지금 사이트와 같은 모양으로 보이게 한다.
   · STEP 영상 줄은 펼친 채 싣는다(2026-12-26). 목록(hv-list.js)만 받고, 카드를 눌러 재생할 때 엔진(hv-player.js)과 그 편(hv-s0N.js)만 받는다. */
(function () {
  if (window.__hxOn) return; window.__hxOn = 1;
  const E = s => String(s == null ? "" : s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const f1 = v => (Math.round(v * 10) / 10).toFixed(1).replace(/\.0$/, "");
  const sg = v => (v >= 0 ? "+" : "") + f1(v);
  const nf = n => Number(n).toLocaleString("ko-KR");
  const grade = n => n >= 50 ? "사용 가능" : n >= 30 ? "방향만" : n >= 15 ? "참고" : "신뢰 불가";   // 방법론 §5-1 표본 등급 그대로
  const cl = v => Math.max(0, Math.min(100, v));

  const CSS = `
.hx-wrap{display:block}
.hx-sh{--oe-bg:#fff;--oe-surface:#f7f8fa;--oe-text-primary:#191f28;--oe-text-secondary:#5a6572;--oe-text-tertiary:#6c7683;--oe-divider:#e7e9ec;--oe-positive:#22a06b;--oe-caution:#e16a52;--oe-rank-top:#d6eee4;--oe-rank-text:#247453;--ep-g:#d3d9e0;--ep-n:#3182f6;
  background:var(--oe-bg);color:var(--oe-text-primary);border-radius:16px;padding:24px 20px 20px;margin:12px 0 0;font-size:14px;line-height:1.6;letter-spacing:-.025em;word-break:keep-all;overflow-wrap:anywhere;min-width:0}
html[data-theme="dark"] .hx-sh{--oe-bg:var(--surface);--oe-surface:var(--surface2);--oe-text-primary:var(--ink);--oe-text-secondary:#b1bbca;--oe-text-tertiary:#96a1b4;--oe-divider:rgba(255,255,255,.13);--oe-positive:#4cc38a;--oe-caution:#f08a74;--oe-rank-top:#24513f;--oe-rank-text:#a5e0c6;--ep-g:#46536a;--ep-n:#5b9dff}
.hx-sh :is(.hx-p,.hx-t,.hx-up,.hx-gh,.hx-g){margin:0}.hx-sh .num{font-variant-numeric:tabular-nums}
.hx-sh button{font-family:inherit;letter-spacing:inherit}
.hx-sh :is(button,summary,a):focus-visible{outline:2px solid var(--oe-positive);outline-offset:2px;border-radius:6px}
.hx-k{font-size:13px;color:var(--oe-text-secondary)}
.hx-hl{font-size:24px;font-weight:700;line-height:1.35;letter-spacing:-.03em;margin:6px 0 8px}
.hx-p{color:var(--oe-text-secondary);max-width:60ch}
.hx-s{padding:26px 0 0;margin:24px 0 0;border-top:1px solid var(--oe-divider);min-width:0}
.hx-ct{display:flex;align-items:center;justify-content:space-between;gap:8px}
.hx-h{font-size:19px;font-weight:650;line-height:1.4;margin:2px 0 4px}
.hx-b{flex:none;font-size:12px;color:var(--oe-text-secondary);border:1px dashed var(--oe-text-tertiary);border-radius:6px;padding:1px 7px;white-space:nowrap}
.hx-b.ok{border:1px solid transparent;background:var(--oe-rank-top);color:var(--oe-rank-text);font-weight:600}
.hx-hero{display:grid;grid-template-columns:124px minmax(0,1fr);gap:16px 18px;align-items:center;margin:20px 0 0;max-width:560px}
.hx-ring{position:relative;width:124px;height:124px}
.hx-ring svg{display:block;width:100%;height:100%;transform:rotate(-90deg)}
.hx-ring circle{fill:none;stroke-width:11;stroke:var(--oe-positive)}
.hx-ring .t{opacity:.18}.hx-ring .v{stroke-linecap:round}
.hx-ring line{stroke:var(--oe-bg);stroke-width:6}.hx-ring line+line{stroke:var(--oe-text-primary);stroke-width:2.5}
.hx-rc{position:absolute;inset:0;display:grid;place-content:center;justify-items:center;line-height:1.15;text-align:center}
.hx-rc b{font-size:33px;font-weight:700;letter-spacing:-.04em}.hx-rc b small{font-size:15px;font-weight:650;margin-left:1px;letter-spacing:0}
.hx-rc span{display:flex;align-items:center;gap:4px;font-size:11px;color:var(--oe-text-secondary);margin-top:3px;white-space:nowrap}
.hx-rc i{width:2.5px;height:9px;border-radius:1px;background:var(--oe-text-primary)}
.hx-nm{min-width:0}
.hx-nm>b{display:block;font-size:16px;font-weight:650;line-height:1.4}
.hx-nm>b .hx-b{display:inline-block;margin-left:6px;vertical-align:2px;font-weight:600}
.hx-nm>span{display:block;font-size:13px;line-height:1.5;color:var(--oe-text-secondary)}
.hx-up{display:flex;flex-wrap:wrap;align-items:baseline;gap:0 6px;margin-top:8px!important;font-size:13px;color:var(--oe-text-secondary)}
.hx-up b{font-size:23px;font-weight:700;line-height:1.3;letter-spacing:-.03em;color:var(--oe-positive);white-space:nowrap}
.hx-bars{grid-column:1/-1;display:grid;gap:8px}
.hx-bars>div{display:grid;grid-template-columns:48px minmax(0,1fr) 50px;align-items:center;gap:0 10px}
.hx-bars .l{font-size:12.5px;color:var(--oe-text-secondary);white-space:nowrap}
.hx-bars .k{position:relative;height:12px;border-radius:0 4px 4px 0;background:var(--oe-surface)}
.hx-bars .k i{position:absolute;inset:0 auto 0 0;border-radius:0 4px 4px 0;background:var(--ep-g)}
.hx-bars .k u{position:absolute;top:-4px;bottom:-24px;border-left:1.5px dashed var(--oe-text-primary)}
.hx-bars .v{font-size:14px;font-weight:650;text-align:right;white-space:nowrap}
.hx-bars .on .k i{background:var(--oe-positive)}.hx-bars .on .l{color:var(--oe-text-primary);font-weight:600}.hx-bars .on .v{font-weight:700}
.hx-v{display:grid;grid-template-columns:1fr 1fr;gap:12px 16px;margin:20px 0 0}
.hx-v>div{min-width:0}.hx-v .wd{grid-column:1/-1}
.hx-v dt{font-size:12px;color:var(--oe-text-secondary)}
.hx-v dd{margin:0;font-size:16px;font-weight:600;line-height:1.4}
.hx-v dd small{font-size:12px;font-weight:400;color:var(--oe-text-secondary);margin-left:5px;white-space:nowrap}
.hx-v .wd dd{font-size:14px}
.hx-lim{list-style:none;margin:14px 0 0;padding:0;display:grid;gap:6px}
.hx-lim li{position:relative;padding-left:14px;font-size:12.5px;line-height:1.55;color:var(--oe-text-secondary)}
.hx-lim li::before{content:"";position:absolute;left:1px;top:.62em;width:6px;height:6px;border-radius:50%;background:var(--oe-caution)}
.hx-lim b{font-weight:600;color:var(--oe-text-primary)}
.hx-t{font-size:12px;line-height:1.6;color:var(--oe-text-secondary);margin-top:10px!important}
.hx-rest{font-size:11px;line-height:1.5;color:var(--oe-text-secondary);margin:8px 2px 0}
.hx-no{background:var(--oe-surface);border-radius:14px;padding:16px;margin:14px 0 0;font-size:13px;color:var(--oe-text-secondary)}
.hx-f{border-top:1px solid var(--oe-divider);margin:18px 0 0}.hx-f+.hx-f{margin-top:0}
.hx-f>summary{list-style:none;cursor:pointer;display:flex;align-items:center;gap:10px;min-height:48px;padding:10px 0;font-size:14px;line-height:1.45}
.hx-f>summary::-webkit-details-marker{display:none}
.hx-f>summary::after{content:"";flex:none;width:7px;height:7px;margin:-3px 4px 0 auto;border:solid var(--oe-text-tertiary);border-width:0 1.75px 1.75px 0;transform:rotate(45deg);transition:transform .15s}
.hx-f[open]>summary::after{transform:rotate(-135deg);margin-top:4px}
.hx-f>summary>span{min-width:0;display:flex;flex-wrap:wrap;align-items:baseline;gap:0 8px}
.hx-f>summary b{font-weight:600}.hx-f>summary .sub{font-size:12px;color:var(--oe-text-secondary)}
.hx-f>div{padding:2px 0 14px;min-width:0}
.hx-inner{letter-spacing:normal;font-size:14px;line-height:1.55;color:var(--ink);overflow-wrap:normal;word-break:normal;min-width:0}
@media (max-width:640px){.hx-inner{font-size:13.5px}}
.hx-inner>.section{margin:0}
.hx-sc{overflow-x:auto;max-width:100%;-webkit-overflow-scrolling:touch}
.hx-tb{width:100%;min-width:430px;border-collapse:collapse;font-size:13px}
.hx-tb th,.hx-tb td{padding:10px 4px;text-align:right;border-bottom:1px solid var(--oe-divider);font-weight:400;white-space:nowrap}
.hx-tb th{font-size:12px;color:var(--oe-text-secondary)}
.hx-tb .l{text-align:left;white-space:normal;padding-left:0}.hx-tb td.l b{font-weight:600;display:block}.hx-tb td.l small{font-size:12px;color:var(--oe-text-secondary)}
.hx-tb tr:last-child td{border-bottom:0}
.hx-gh{font-size:13px;color:var(--oe-text-secondary);margin:22px 0 2px!important}.hx-gh b{font-size:16px;font-weight:650;color:var(--oe-text-primary);margin-right:6px}
.hx-l{list-style:none;margin:0;padding:0}
.hx-l li{display:grid;grid-template-columns:22px minmax(0,1fr) auto;gap:0 4px;align-items:baseline;padding:8px 0}
.hx-l .r{font-size:14px;font-weight:600;color:var(--oe-text-secondary)}
.hx-l .n{font-size:14px;font-weight:600}.hx-l .n small{font-size:12px;font-weight:400;color:var(--oe-text-secondary);margin-left:6px}
.hx-l .e{font-size:15px;font-weight:700}
.hx-l .y{grid-column:2/-1;font-size:12px;line-height:1.5;color:var(--oe-text-secondary)}
.hx-more{display:block;width:100%;min-height:44px;border:0;background:var(--oe-surface);color:var(--oe-text-secondary);border-radius:10px;font-size:13px;font-weight:500;cursor:pointer;margin-top:10px}
.hx-g{display:flex;flex-wrap:wrap;align-items:baseline;gap:0 8px;font-size:13px;font-weight:600;color:var(--oe-text-primary);margin:24px 0 8px!important}
.hx-g small{font-size:12px;font-weight:400;color:var(--oe-text-secondary)}
.hx-g+.hx-f{margin-top:0}
.hx-r>summary{gap:12px;min-height:62px;padding:12px 0}.hx-r>summary::after,.hx-go::after{margin-right:6px!important}
.hx-r>summary>span{flex:1}
.hx-ic{flex:none;display:grid;place-items:center;width:36px;height:36px;border-radius:11px;background:var(--ib);color:var(--ii)}.hx-ic svg{width:20px;height:20px;display:block}
.hx-mi{display:inline-block;width:16px;height:16px;margin-right:6px;vertical-align:-3px;color:var(--ii)}.hx-mi svg{width:16px;height:16px;display:block}
.hx-sh{--c-blue:#2a74e0;--c-gold:var(--st-gold);--c-mint:#0f8a66;--c-vio:#6b4eea;--c-gray:#5a6572}
html[data-theme="dark"] .hx-sh{--c-blue:#8ab8ff;--c-mint:#5fd3ae;--c-vio:#b3a4ff;--c-gray:#b1bbca}
.hx-blue{--ii:var(--c-blue);--ib:rgba(49,130,246,.11)}.hx-gold{--ii:var(--c-gold);--ib:rgba(235,192,43,.22)}.hx-ks{--ii:var(--st-opp)}.hx-km{--ii:var(--st-pre)}.hx-kb{--ii:var(--st-buy)}.hx-mint{--ii:var(--c-mint);--ib:rgba(18,170,128,.13)}.hx-vio{--ii:var(--c-vio);--ib:rgba(124,92,255,.12)}.hx-gray{--ii:var(--c-gray);--ib:rgba(107,118,132,.13)}
html[data-theme="dark"] .hx-ic{--ib:rgba(255,255,255,.09)}html[data-theme="dark"] .hx-blue{--ib:rgba(91,157,255,.18)}html[data-theme="dark"] .hx-gold{--ib:rgba(235,192,43,.17)}html[data-theme="dark"] .hx-mint{--ib:rgba(76,195,138,.17)}html[data-theme="dark"] .hx-vio{--ib:rgba(150,130,255,.2)}
.hx-r>summary b{font-size:15px}
.hx-r>summary .sub{flex-basis:100%;line-height:1.5}.hx-r>summary .sub b{font-size:12px;font-weight:600;color:var(--oe-text-primary)}
.hx-go{display:flex;align-items:center;gap:12px;width:100%;min-height:62px;margin:18px 0 0;padding:12px 0;border:0;border-top:1px solid var(--oe-divider);background:none;color:var(--oe-text-primary);text-align:left;line-height:1.45;cursor:pointer;-webkit-tap-highlight-color:transparent}
.hx-go::after{content:"";flex:none;width:7px;height:7px;margin:0 6px 0 auto;border:solid var(--oe-text-tertiary);border-width:1.75px 1.75px 0 0;transform:rotate(45deg)}
.hx-go span{min-width:0}.hx-go b{display:block;font-size:15px;font-weight:600}.hx-go small{display:block;font-size:12px;line-height:1.5;color:var(--oe-text-secondary)}
.hx-go:active{opacity:.6}
.hx-wk{margin:14px 0 18px;padding:16px;border:1px solid rgba(49,130,246,.28);border-radius:18px;background:rgba(49,130,246,.05)}.hx-wk .h{display:flex;align-items:center;gap:12px}.hx-wk .h span{min-width:0}.hx-wk b{display:block;font-weight:600}.hx-wk .h b{font-size:17px;font-weight:700;letter-spacing:-.03em}.hx-wk small{display:block;font-size:13px;line-height:1.5;color:var(--oe-text-secondary)}.hx-wk .t{margin:10px 0 0;font-size:14.5px;line-height:1.55}
.hx-wk button{display:flex;align-items:center;justify-content:center;gap:6px;min-height:46px;padding:0 14px;border:1px solid var(--oe-divider);border-radius:13px;background:var(--surface);color:var(--oe-text-primary);font:inherit;font-size:14.5px;font-weight:600;letter-spacing:-.02em;cursor:pointer;-webkit-tap-highlight-color:transparent}.hx-wk button i{font-style:normal;opacity:.7}.hx-wk button:active{opacity:.65}.hx-wk .b{display:grid;grid-template-columns:1.35fr 1fr;gap:8px;margin-top:14px}.hx-wk .b .p{border-color:transparent;background:#2f6fed;color:#fff}.hx-wk .b .p i{opacity:1}
.hx-wk ul{list-style:none;margin:8px 0 0;padding:0;display:grid;gap:8px}.hx-wk li button{width:100%;justify-content:space-between;text-align:left;padding:8px 14px}.hx-wk li b{font-size:14.5px}.hx-wk [hidden]{display:none}html[data-theme="dark"] .hx-wk{border-color:rgba(91,157,255,.35);background:rgba(91,157,255,.09)}@media (max-width:359px){.hx-wk{padding:14px}.hx-wk .b{grid-template-columns:1fr}}.hx-go+.hx-f,.hx-pyw+.hx-go{margin-top:0}
.hx-key{font-style:normal;font-size:12px;font-weight:700;line-height:1.6;border-radius:999px;padding:0 9px;background:rgba(250,204,21,.22);color:#8a6508;white-space:nowrap}
.hx-n>summary>span{flex:1}
.hx-rt{flex:none;font-style:normal;font-size:17px;font-weight:700;letter-spacing:-.02em;color:var(--oe-text-primary);white-space:nowrap}
.hx-rt.w{font-size:13px;font-weight:600;color:var(--oe-text-secondary)}
.hx-rt:empty,.hx-r>summary .sub:empty{display:none}
.hx-r>div>.hx-f+.hx-f{border-top:1px solid var(--oe-divider)}
html[data-theme="dark"] .hx-key{background:rgba(250,204,21,.16);color:#f1cd62}
.hx-r>div>.hx-s{padding:2px 0 0;margin:0;border-top:0}
.hx-split{display:flex;flex-wrap:wrap;gap:6px;margin:0 0 12px}
.hx-split span{font-size:12px;line-height:1.5;border-radius:8px;padding:4px 10px;background:var(--oe-surface);color:var(--oe-text-secondary)}
.hx-split span b{font-weight:600;color:var(--oe-text-primary)}
.hx-st>.gh-cases-h:first-child{margin-top:0}
.hx-wrap>.section{margin:12px 0 0}
.hq-now{border-radius:14px;padding:14px 16px;background:var(--oe-surface)}.hq-now span,.hq-now small{display:block;font-size:12.5px;color:var(--oe-text-secondary)}.hq-now b{display:block;font-size:20px;font-weight:700;letter-spacing:-.03em;line-height:1.4}
.hq-now.on{background:var(--oe-rank-top)}.hq-now.on b{color:var(--oe-rank-text)}
.hq-seg{display:grid;grid-template-columns:repeat(4,1fr);gap:2px;margin:18px 0 0;padding:3px;border-radius:12px;background:var(--oe-surface)}
.hq-seg button{min-height:40px;border:0;border-radius:9px;background:none;color:var(--oe-text-secondary);font-size:14px;font-weight:600;cursor:pointer;transition:background .2s,color .2s}
.hq-seg button[aria-pressed="true"]{background:var(--oe-bg);color:var(--oe-text-primary);box-shadow:0 1px 3px rgba(0,0,0,.12)}html[data-theme="dark"] .hq-seg button[aria-pressed="true"]{background:#3a4658}
.hx-sh .hq-cap,.hx-sh .hq-key{margin:10px 0 0;font-size:12.5px;line-height:1.55;color:var(--oe-text-secondary)}.hq-cap b{font-weight:600;color:var(--oe-text-primary)}.hx-sh .hq-key{font-size:12px}.hq-key b{font-weight:600;color:var(--oe-text-primary)}
.hq-g{display:grid;gap:18px;margin:18px 0 0;max-width:620px}.hq-r .t{display:flex;align-items:baseline;gap:7px}.hq-r .t b{font-size:14px;font-weight:600}.hq-r .t em{font-style:normal;font-size:11.5px;font-weight:650;border-radius:6px;padding:0 7px;line-height:1.75;background:var(--oe-rank-top);color:var(--oe-rank-text)}
.hx-sh .hq-st{margin:10px 0 0;padding:11px 14px;border-radius:12px;background:var(--oe-surface);font-size:13px;line-height:1.55;color:var(--oe-text-secondary)}.hq-st b{font-weight:700;color:var(--oe-text-primary);margin-right:6px}.hq-r .t em.no{background:none;padding:0;font-weight:500;color:var(--oe-text-secondary)}
.hq-r .v{margin-left:auto;font-size:22px;font-weight:700;letter-spacing:-.03em;line-height:1.3}
.hq-r .k{position:relative;height:12px;margin:6px 0 5px;border-radius:6px;background:var(--oe-surface)}.hq-r .k i{position:absolute;top:0;bottom:0;border-radius:6px;background:var(--oe-positive);opacity:.55;transition:left .35s cubic-bezier(.2,.7,.2,1),width .35s cubic-bezier(.2,.7,.2,1)}.hq-r[data-k="base"] .k i{background:var(--ep-g);opacity:1}.hq-r.on .k i{opacity:1}
.hq-r.on[data-k="base"] .k i{background:var(--oe-text-tertiary)}.hq-r .k u{position:absolute;top:-3px;bottom:-3px;width:2px;margin-left:-1px;background:var(--oe-text-primary);transition:left .35s cubic-bezier(.2,.7,.2,1)}.hq-r small{display:block;font-size:12px;color:var(--oe-text-secondary)}
.hx-sh .hq-t{width:100%;border-collapse:collapse;margin:20px 0 0;font-size:13px;max-width:620px}.hq-t th,.hq-t td{padding:9px 0 9px 8px;text-align:right;border:0;border-bottom:1px solid var(--oe-divider);background:none;font-weight:400;vertical-align:baseline}.hq-t th{font-size:12px;color:var(--oe-text-secondary);white-space:nowrap}.hq-t :is(th,td):first-child{text-align:left;padding-left:0}.hq-t .num{white-space:nowrap;font-weight:600}.hq-t .num small{display:block;font-size:11.5px;font-weight:400;color:var(--oe-text-secondary)}.hq-t .num.p{color:var(--oe-positive)}.hq-t tr.on td:first-child{font-weight:650}.hq-t tr:last-child td{border-bottom:0}.hx-sh .hq-w{margin-top:4px}
@media (prefers-reduced-motion:reduce){.hq *{transition:none!important}}
@media (max-width:599px){.hx-sh{margin:12px -14px 0;border-radius:0}.hx-raw{margin-inline:-6px}}
@media (max-width:359px){.hx-hero{grid-template-columns:108px minmax(0,1fr);gap:14px}.hx-ring{width:108px;height:108px}.hx-rc b{font-size:29px}.hx-hl{font-size:22px}}
@media (min-width:600px){.hx-sh{padding:28px 28px 24px}.hx-v{grid-template-columns:1fr 1fr 1.7fr}.hx-v .wd{grid-column:auto}
 .hx-hero{grid-template-columns:136px minmax(0,1fr)}.hx-ring{width:136px;height:136px}.hx-rc b{font-size:36px}}
@media (min-width:1024px){.hx-sh{padding:32px 32px 28px}
 .hx-top{display:grid;grid-template-columns:minmax(0,1.15fr) minmax(0,1fr);gap:0 56px;align-items:center}.hx-top>div{min-width:0}.hx-top .hx-v{grid-template-columns:1fr 1fr;margin-top:20px}.hx-top .hx-v .wd{grid-column:1/-1}
 .hx-l{display:grid;grid-template-columns:1fr 1fr;gap:0 56px}}
@media (prefers-reduced-motion:reduce){.hx-f>summary::after{transition:none}}
@media (max-width:360px){.hx-r>summary,.hx-go{gap:10px}.hx-ic{width:32px;height:32px;border-radius:10px}.hx-ic svg{width:18px;height:18px}.hx-r>summary b{font-size:14.5px}.hx-r>summary .sub,.hx-r>summary .sub b{font-size:11.5px}.hx-rt{font-size:16px}}
`;
  function css() { if (!document.getElementById("hx-css")) { const s = document.createElement("style"); s.id = "hx-css"; s.textContent = CSS; document.head.appendChild(s); } }

  /* ── 공통 조각: 원형 게이지(적중률) · 비교 막대(신호 vs 기준선) · 표본·기간 · 한계 · 접힘 ── */
  function ring(win, base) {
    const a = Math.PI * 2 * cl(base) / 100, x = r => (60 + r * Math.cos(a)).toFixed(1), y = r => (60 + r * Math.sin(a)).toFixed(1), tk = `x1="${x(45)}" y1="${y(45)}" x2="${x(59)}" y2="${y(59)}"`;
    return `<div class="hx-ring" role="img" aria-label="적중률 ${win}% · 기준선 ${base}%"><svg viewBox="0 0 120 120" aria-hidden="true"><circle class="t" cx="60" cy="60" r="52"/><circle class="v" cx="60" cy="60" r="52" pathLength="100" stroke-dasharray="${cl(win)} 100"/><line ${tk}/><line ${tk}/></svg>
      <div class="hx-rc"><b>${win}<small>%</small></b><span><i></i>기준선 ${base}%</span></div></div>`;
  }
  function bars(lab, win, base) {
    return `<div class="hx-bars" role="img" aria-label="${E(lab)} ${win}% · 기준선 ${base}% · 차이 ${sg(win - base)}%p">
      <div class="on"><span class="l">${E(lab)}</span><span class="k"><i style="width:${cl(win)}%"></i><u style="left:${cl(base)}%"></u></span><span class="v num">${win}%</span></div>
      <div><span class="l">기준선</span><span class="k"><i style="width:${cl(base)}%"></i></span><span class="v num">${base}%</span></div></div>`;
  }
  const hero = (o) => `<div class="hx-hero">${ring(o.win, o.base)}<div class="hx-nm"><b>${o.name}</b><span>${o.what}</span><p class="hx-up"><b>${sg(o.d)}%p</b>기준선 대비</p></div>${bars(o.lab, o.win, o.base)}</div>`;
  const meta = a => `<dl class="hx-v">${a.map(x => `<div${x[3] ? ' class="wd"' : ""}><dt>${x[0]}</dt><dd>${x[1]}${x[2] ? `<small>${x[2]}</small>` : ""}</dd></div>`).join("")}</dl>`;
  const lim = a => a.length ? `<ul class="hx-lim">${a.map(x => `<li>${x}</li>`).join("")}</ul>` : "";
  const fold = (t, sub, body) => `<details class="hx-f"><summary><span><b>${t}</b>${sub ? `<span class="sub">${sub}</span>` : ""}</span></summary><div>${body}</div></details>`;
  const head = (k, badge, h, p) => `${k || badge ? `<div class="hx-ct"><span class="hx-k">${k}</span>${badge || ""}</div>` : ""}<h3 class="hx-h">${h}</h3><p class="hx-p">${p}</p>`;

  /* ── A. 섹터(실물경제) — backtest/econ_dash.json(연구 파일에서 그대로 복사한 요약)을 이 줄을 펼칠 때만 받는다 ── */
  let DASH = null, DASH_ERR = 0;
  function loadDash() {
    if (DASH || DASH_ERR === 1) return;
    DASH_ERR = 1;
    fetch("backtest/econ_dash.json").then(r => r.ok ? r.json() : Promise.reject(r.status)).then(j => { DASH = j; DASH_ERR = 0; paintA(); })
      .catch(() => { DASH_ERR = 2; paintA(); });
  }
  function paintA() {
    const el = document.getElementById("hxA"), k = keyA(), a = document.getElementById("hxAk"), b = document.getElementById("hxAs");
    if (el) el.innerHTML = secAbody();
    if (a) { a.textContent = k[0]; a.className = "hx-rt num" + (k[2] ? " w" : ""); }
    if (b) b.innerHTML = k[1];
  }
  /* 줄 오른쪽 한 마디 = [숫자, 덧말, 흐리게] — 통과한 모델의 적중률을 요약 자료에서 그대로 읽는다. 자료를 받기 전에는 비워 둔다 */
  function keyA() {
    if (!DASH) return ["", "", 0];
    const c = (DASH.core || []).filter(c => c.adopted && c.ind && c.ind.n)[0];
    return c ? [f1(c.ind.win) + "%", `<bdi>${E(c.title)}</bdi> · 기준선 ${f1(c.ind.base)}%`, 0] : ["보류", "통과 모델 없음", 1];
  }
  function secAbody() {
    if (DASH_ERR === 2) return `<div class="hx-no">검증 자료를 불러오지 못했어요. 잠시 뒤 다시 열어 주세요.</div>`;
    if (!DASH) return `<p class="hx-t">검증 자료를 불러오는 중…</p>`;
    const core = DASH.core || [], pass = core.filter(c => c.adopted && c.ind && c.ind.n);
    const tbl = `<div class="hx-sc"><table class="hx-tb"><tr><th class="l">모델</th><th>적중률</th><th>기준선</th><th>표본</th><th>판정</th></tr>${core.map(c => { const i = c.ind || {};
      return `<tr><td class="l"><b>${E(c.title)}</b><small>${E(i.lab || "—")} · ${c.h}거래일 뒤</small></td><td class="num">${i.win == null ? "—" : f1(i.win) + "%"}</td><td class="num">${i.base == null ? "—" : f1(i.base) + "%"}</td><td class="num">${i.n || "—"}건</td><td><span class="hx-b${c.adopted ? " ok" : ""}">${c.adopted ? "통과" : "미통과"}</span></td></tr>`; }).join("")}</table></div>`;
    const more = fold("검증 방법 자세히", `핵심 모델 ${core.length}개 · 통과 ${pass.length} · 미통과 ${core.length - pass.length}`, `${pass.map(c => { const i = c.ind;
      return `<p class="hx-t" style="margin-top:0!important"><b>${E(c.title)}</b> · 검증 구간 ${E(i.lab)}${i.ci ? ` · 95% 구간 ${f1(i.ci[0])}~${f1(i.ci[1])}%` : ""}${i.halves ? ` · 앞 절반 ${f1(i.halves[0])}% / 뒤 절반 ${f1(i.halves[1])}%` : ""}<br>${E(c.def || "")}</p>`; }).join("")}${tbl}`);
    if (!pass.length) return `<div class="hx-no"><b>지금은 검증을 통과한 모델이 없어요.</b> 통과 모델이 생기면 여기에 대표 성과가 나타나요.</div>${more}`;
    return pass.map(c => { const i = c.ind, d = i.win - i.base, L = [];
      if (c.abstain) { const a = window.BB && window.BB.ai ? window.BB.ai(c) : { k: "기준 미충족" }; L.push(a.late ? `<b>${a.k}</b> — 그 주 마지막 종가로 아직 계산하지 않았어요` : `<b>${a.k}</b> — 이번 주 실제 선정은 없어요`); }
      return `<div class="hx-top">${hero({ win: f1(i.win), base: f1(i.base), d, lab: "이 모델", name: `${E(c.title)}<span class="hx-b ok">검증 통과</span>`, what: `고른 테마가 ${c.h}거래일 뒤 올라 있던 비율` })}
        <div>${meta([["검증 표본", i.n + "건", E(i.grade || grade(i.n))], ["예측 기간", c.h + "거래일", "약 " + Math.round(c.h / 21) + "개월"], ["검증 구간", E(i.lab), "기준일 " + E(c.asof), 1]])}${lim(L)}</div></div>`; }).join("") + more;
  }
  function secA() {
    return `<section class="hx-s" aria-label="섹터별 적중률"><div id="hxA">${secAbody()}</div>
      <button type="button" class="hx-more" onclick="document.querySelector('#tabs [data-tab=econ]').click()">옵션·경제에서 모델별 검증 보기</button></section>`;
  }

  /* ── B. 개별주(기술적 신호) — 기존 3년 백테스트 표(validationBlock)와 기존 순위표(tickerHitRanks · openHitRankAll)를 그대로 쓴다 ── */
  /* 대표 신호 = 3년 백테스트 표에서 표본 50건 이상 · 기준선보다 5%p 이상 높은 신호(차이 큰 순). 기존 기준 그대로 — 줄 오른쪽 숫자와 펼친 화면이 같은 값을 쓴다 */
  function bRep() {
    try {
      const BT = (typeof VALID_BT !== "undefined" && VALID_BT && VALID_BT.table) ? VALID_BT : null, T = BT && BT.table, H = 3;
      if (!T) return null;
      const base = T.baseline && T.baseline[H], rows = [["기회신호", T.strict], ["정밀신호", T.multi], ["매수신호", T.strongBuy]]
        .map(([lab, o]) => ({ lab, c: o && o[H] })).filter(x => x.c && x.c.n && x.c.rate != null && base && base.rate != null)
        .map(x => Object.assign(x, { d: x.c.rate - base.rate })).filter(x => x.c.n >= 50 && x.d >= 5).sort((a, b) => b.d - a.d);
      return { BT, base, rows };
    } catch (e) { return null; }
  }
  /* 2027-01-02 국가별 분리 — 새 검증 자료(HR)가 있으면 줄 오른쪽 숫자는 고른 나라(처음은 미국), 펼친 안쪽은 미국 | 한국 슬라이드(hit-ui.js). 자료를 못 받으면 아래 기존 화면 그대로 */
  const hitOn = () => typeof HR !== "undefined" && !!HR && typeof huLoad === "function";
  function keyHit() {
    const l = hitLand === "kr" ? "kr" : "us", s = HR.c[l].s, b = s.base[5], a = ["strict", "multi", "strong"].map(k => [k, s[k] && s[k][5]]).filter(x => x[1] && x[1][0] >= 50 && x[1][1] != null && x[1][1] - b[1] >= 5).sort((x, y) => y[1][1] - x[1][1])[0], N = { strict: ["기회신호", "Opportunity signal"], multi: ["정밀신호", "Precision signal"], strong: ["매수신호", "Buy signal"] };
    return a ? [f1(a[1][1]) + "%", `<span data-noi18n>${K(`${l === "kr" ? "한국" : "미국"} <bdi>${N[a[0]][0]}</bdi> 5거래일 · 평소 ${f1(b[1])}%`, `${l === "kr" ? "Korea" : "US"} <bdi>${N[a[0]][1]}</bdi>, 5 days · any day ${f1(b[1])}%`)}</span>`, 0] : [K("보류", "On hold"), K("대표 신호 없음", "No lead signal"), 1];
  }
  /* 펼친 안쪽에서 나라를 바꾸면 두 줄의 제목 옆 숫자도 같은 나라로 바꾼다(처음은 언제나 미국) */
  document.addEventListener("hitland", () => {
    if (!hitOn()) return; const k = keyHit(), q = x => document.getElementById(x), a = q("hxBs"), b = q("hxBk"); if (a && b) { a.innerHTML = k[1]; b.textContent = k[0]; b.classList.toggle("w", !!k[2]); }
    const g = document.querySelector('.hx-sh [data-hx="gold"] > summary .sub'); if (!g || typeof goldLand !== "function") return;
    const t = document.createElement("div"); t.innerHTML = goldLand(hitLand); const x = goldKey(t); if (x) { g.setAttribute("data-noi18n", ""); g.innerHTML = x; }
  });
  const goldKey = gold => [...gold.querySelectorAll(".gh-kpi")].map(k => { const b = k.querySelector("b"), sp = k.querySelector("span"), lb = sp && sp.firstChild && sp.firstChild.nodeType === 3 ? sp.firstChild.nodeValue.trim() : ""; return b && lb ? `${E(lb.replace(/^[\u{1F1E6}-\u{1F1FF}]+\s*/u, ""))} <b class="num">${E(b.textContent.trim())}</b>` : ""; }).filter(Boolean).join(" · ");
  const hitFail = () => `<p class="hx-no" data-noi18n>${K("적중률 자료를 불러오지 못했어요. 이 줄을 닫았다가 다시 열어 주세요.", "Could not load the hit rates. Close and open this row again.")}</p>`;
  const hitMount = () => { huLoad().then(() => { const el = document.getElementById("hxHit"); if (el) window.HU.help(el, document.getElementById("hxHitX")); }).catch(() => { const el = document.getElementById("hxHit"); if (el) el.innerHTML = hitFail(); }); };
  const goldMount = d => { if (hitOn() && d.querySelector(".gh-land:not(.hu)")) huLoad().then(() => { const el = d.querySelector(".gh-land:not(.hu)"); if (el) window.HU.gold(el); }).catch(() => { }); };
  function keyB() { if (hitOn()) return keyHit(); const R = bRep(); return !R ? ["", "", 0] : R.rows.length ? [R.rows[0].c.rate + "%", `<bdi>${R.rows[0].lab}</bdi> · 기준선 ${R.base.rate}%`, 0] : ["보류", "대표 신호 없음", 1]; }
  function secB(validHtml) {
    if (hitOn()) return `<section class="hx-s" aria-label="개별주 적중률"><div id="hxHit"></div>
      <details class="hx-f" data-hx="Bx"><summary><span data-noi18n><b>${K("상세보기", "Details")}</b><span class="sub">${K("두 나라 비교 · 통합 성적 · 종목군 재검증", "Both markets, combined, stock-list recheck")}</span></span></summary><div><div id="hxHitX"></div><div id="hxUc"></div>
      ${fold("신호별 검증 표 · 시장 국면별 승률", "기존 표 그대로", `<div class="hx-inner hx-raw">${validHtml}</div>`)}</div></details></section>`;
    let top = "", rk = "";
    try {
      const R = bRep(), BT = R && R.BT, H = 3;
      if (R) {
        const base = R.base, rows = R.rows;
        const yrs = Math.max(1, Math.round(BT.days / 245));
        top = rows.length ? (() => { const x = rows[0];
          return `<div class="hx-top">${hero({ win: x.c.rate, base: base.rate, d: x.d, lab: "이 신호", name: x.lab, what: `신호가 뜬 날 종가에 사서 ${H}거래일 뒤 오른 비율` })}
            <div>${meta([["검증 표본", nf(x.c.n) + "건", grade(x.c.n)], ["예측 기간", "+" + H + "거래일", ""], ["검증 구간", yrs + "년 백테스트", E(BT.from) + " ~ " + E(BT.to), 1]])}
            ${rows.length > 1 ? `<p class="hx-t">같은 기준을 넘은 다른 신호 · ${rows.slice(1).map(y => `${y.lab} ${y.c.rate}% (${nf(y.c.n)}건)`).join(" · ")}</p>` : ""}</div></div>`; })()
          : `<div class="hx-no"><b>지금은 대표로 내세울 신호가 없어요.</b> 표본 50건 이상이면서 기준선보다 5%p 이상 높은 신호만 대표로 보여 드려요.</div>`;
      } else top = `<div class="hx-no">3년 백테스트 자료를 아직 못 불러왔어요. 아래 최근 기록 표를 참고하세요.</div>`;
    } catch (e) { top = ""; }
    try {
      const m = tickerHitRanks(), list = Object.entries(m).sort((a, b) => a[1].rank - b[1].rank).slice(0, 5);
      const nm = tk => { const s = allStocks().find(x => x.ticker === tk); return s ? (s.name || tk) : tk; };
      if (list.length) rk = `<p class="hx-gh"><b>종목별 적중률 순위</b>상위 5 · 전체 ${Object.keys(m).length}종목</p>
        <ol class="hx-l">${list.map(([tk, x]) => `<li><span class="r num">${x.rank}</span><span class="n">${E(nm(tk))}<small>${E(tk)}${x.tied ? " · 공동" : ""}</small></span><span class="e num">${x.rate}%</span><span class="y">${E(x.kindLabel)} · +${x.h}일 · ${x.n}건 · ${grade(x.n)}</span></li>`).join("")}</ol>
        <button type="button" class="hx-more" onclick="openHitRankAll()">전체 순위표 보기</button>`;
    } catch (e) { rk = ""; }
    return `<section class="hx-s" aria-label="개별주 적중률">${top}${rk}
      <div id="hxUc"></div>
      ${fold("신호별 검증 표 · 시장 국면별 승률", "기존 표 그대로", `<div class="hx-inner hx-raw">${validHtml}</div>`)}</section>`;
  }

  /* ── C. 나스닥(시장 흐름) — 숫자는 기존 QQQ_FACTS·qqqGrade()에서만 읽는다. 게이지는 과거에 실제로 오른 비율이고 예측 확률이 아니다.
     강한 매수 우위의 범위 = 조건 3개(기존 표의 세 줄) 가운데 가장 낮은 값 ~ 가장 높은 값. 신뢰구간이 아니다 ── */
  const EN = () => window.__LANG === "en", K = (ko, en) => (EN() ? en : ko), HZ = [1, 3, 5, 10];
  /* 기간별 재검증(2026-12-24 연구 · 같은 산식 · tools/qqq-window-check.py 출력 그대로). [표본, +1, +3, +5, +10] */
  const QW = [
    { ko: "3년", en: "3 years", w: "2023-12-26 ~ 2026-12-09", b: [742, 56.1, 57.8, 57.3, 60.4], down3: [57, 63.2, 59.6, 61.4, 71.9], vxn: [33, 66.7, 66.7, 57.6, 69.7], bottomVxn: [96, 56.2, 53.1, 54.2, 58.3], multi: [27, 70.4, 66.7, 66.7, 74.1], down2: [143, 60.1, 62.9, 61.5, 66.4], bottom: [197, 51.8, 54.3, 55.8, 58.9] },
    { ko: "5년", en: "5 years", w: "2021-12-23 ~ 2026-12-09", b: [1245, 53.7, 55.0, 56.2, 57.4], down3: [114, 63.2, 54.4, 60.5, 61.4], vxn: [136, 53.7, 50.7, 50.0, 52.2], bottomVxn: [194, 54.6, 52.1, 56.2, 57.7], multi: [89, 60.7, 56.2, 57.3, 53.9], down2: [270, 57.8, 58.5, 59.6, 58.1], bottom: [391, 52.2, 53.2, 58.6, 58.8] }];
  const CD = { down3: ["3일 이상 연속 하락", "3+ straight down days"], vxn: ["VXN 28 이상에서 꺾임", "VXN 28+ turning down"], bottomVxn: ["바닥권 + VXN 꺾임", "Washed-out breadth + VXN down"], multi: ["강한 조건 2개 이상 겹침", "2+ strong conditions at once"], down2: ["2일 연속 하락", "2 straight down days"], bottom: ["바닥권(20일선 위 종목 30% 미만)", "Washed-out breadth (<30% above 20-day)"] };
  const GR = { multi: ["매수 우위 3단계", "Buy edge level 3"], s2: ["매수 우위 2단계", "Buy edge level 2"], s1: ["매수 우위 1단계", "Buy edge level 1"], base: ["평소 상승률", "Any day"] };
  let QH = 3;
  function cData(h) {
    if (typeof QQQ_FACTS === "undefined") return null;
    const F = QQQ_FACTS, g = (() => { try { return qqqGrade(); } catch (e) { return null; } })(), cur = !g ? null : g.tier === 2 ? (g.bulb ? "multi" : "s2") : g.tier === 1 ? "s1" : "base", b = F.base[h];
    const rng = ks => { const v = ks.map(k => F[k].r[h]); return [Math.min(...v), Math.max(...v)]; };
    const rows = [{ k: "base", r: [b, b], n: [F.baseN] }].concat(cur === "s1" ? [{ k: "s1", r: rng(["down2", "bottom"]), n: [F.bottom.n, F.down2.n] }] : [], [{ k: "s2", r: rng(["down3", "vxn", "bottomVxn"]), n: [F.vxn.n, F.down3.n] }, { k: "multi", r: rng(["multi"]), n: [F.multi.n] }]);
    return { F, g, cur, b, rows, on: g ? [g.streak >= 3 && "down3", g.peak && "vxn", g.bottomPeak && "bottomVxn", g.bulb && "multi", g.tier === 1 && g.streak === 2 && "down2", g.tier === 1 && g.bottom && "bottom"].filter(Boolean) : [] };
  }
  const cRows = d => (d.cur === "s1" ? ["down2", "bottom"] : []).concat(["down3", "vxn", "bottomVxn", "multi"]);
  function secC() {
    let t = ""; try { t = qqqGradeRecordTable(false); } catch (e) { t = ""; }
    const d = cData(QH); if (!d) return `<section class="hx-s">${t}</section>`;
    const q = (() => { try { return qqqBenchmarkStock(); } catch (e) { return null; } })(), day = q && q.last_date ? idMDsafe(q.last_date) : "", c = d.cur;
    const now = c ? `<div class="hq-now${c === "base" ? "" : " on"}"><span>${K("지금 나스닥 등급", "Nasdaq grade now")}${day ? ` · ${day} ${K("종가", "close")}` : ""}</span><b>${c === "base" ? K("중립", "Neutral") : K(GR[c][0], GR[c][1])}</b><small>${c === "base" ? K("켜진 매수 조건이 없어 평소 상승률과 같은 자리예요", "No buy condition is on, so the any-day rate applies") : d.on.map(k => K(CD[k][0], CD[k][1])).join(" · ")}</small></div>` : "";
    /* 검증 상태는 접지 않는다: 지금 등급에 쓰는 6개 조건 가운데 최근 5년(+3거래일)에서 대표 성과 기준을 넘은 것이 없다(tools/qqq-window-check.py) */
    const st = `<p class="hq-st"><b>${K("검증 미통과", "Not validated")}</b>${K("평소보다 높았던 기록은 있지만, 최근 5년으로 다시 세면 대표 성과 기준을 넘은 조건이 없어요. 참고 기록으로만 보세요.", "Some past rates were above any day, but over the last 5 years no condition met the headline rules. Treat these as reference only.")}</p>`;
    return `<section class="hx-s hq" aria-label="${K("나스닥 적중률", "Nasdaq hit rates")}" data-noi18n>${now}${st}
      <div class="hq-seg" role="group" aria-label="${K("며칠 뒤", "Days later")}">${HZ.map(h => `<button type="button" data-hq="${h}" aria-pressed="${h === QH}">${h}${K("일", "d")}</button>`).join("")}</div>
      <p class="hq-cap">${K("나스닥100 ETF가 <b class=\"hq-h\">" + QH + "거래일</b> 뒤 올라 있던 비율이에요. 지난 기록이고 앞으로 오를 확률이 아니에요.", "Share of times the Nasdaq-100 ETF was higher <b class=\"hq-h\">" + QH + " trading days</b> later. Past record, not a forecast.")}</p>
      <div class="hq-g">${d.rows.map(r => `<div class="hq-r${r.k === c ? " on" : ""}" data-k="${r.k}"><div class="t"><b>${K(GR[r.k][0], GR[r.k][1])}</b>${r.k === c ? `<em>${K("지금 여기", "now")}</em>` : ""}${r.k === "base" ? "" : `<em class="no">${K("검증 미통과", "not validated")}</em>`}<span class="v num"></span></div><div class="k" role="img"><i></i>${r.k === "base" ? "" : "<u></u>"}</div><small></small></div>`).join("")}</div>
      <p class="hq-key">${K("세로선은 평소 상승률이에요. 2단계의 막대는 조건 3개 중 가장 낮은 값부터 가장 높은 값까지예요. 신뢰구간이 아니에요.", "The tick is the any-day rate. The level 2 bar runs from the lowest to the highest of its three conditions; it is not a confidence interval.")}</p>
      <table class="hq-t"><thead><tr><th>${K("조건", "Condition")}</th><th>${K("오른 비율", "Rose")}</th><th>${K("평소 대비", "vs any day")}</th><th>${K("표본", "Cases")}</th></tr></thead><tbody>${cRows(d).map(k => `<tr data-c="${k}"${d.on.includes(k) ? ' class="on"' : ""}><td>${k === "multi" ? K("3단계: ", "Level 3: ") : ""}${K(CD[k][0], CD[k][1])}</td><td class="num"></td><td class="num"></td><td class="num">${d.F[k].n}${K("건", "")}${d.F[k].n < 30 ? `<small>${K("부족", "few")}</small>` : d.F[k].n < 50 ? `<small>${K("방향만", "direction")}</small>` : ""}</td></tr>`).join("")}</tbody></table>
      <p class="hq-key">${K("대표 성과 기준: 3거래일 뒤 기록이 평소보다 5%p 이상 · 앞뒤 절반 모두 통과 · 표본 15건 이상. ", "Headline rules at 3 days: 5+ points over any day, both halves, 15+ cases. ")}${E(d.F.window).replace("거래일", K("거래일", " trading days"))}</p>
      ${fold(K("검증 기간별로 비교", "Compare test periods"), K("기존 기록 · 3년 · 5년", "original · 3 years · 5 years"), `<div class="hx-sc"><table class="hq-t hq-w"><thead><tr><th>${K("조건", "Condition")}</th><th>${K("기존 기록", "Original")}</th>${QW.map(w => `<th>${K(w.ko, w.en)}</th>`).join("")}</tr></thead><tbody>${["b"].concat(cRows(d), cRows(d).includes("down2") ? [] : ["down2"]).map(k => `<tr data-w="${k}"><td>${k === "b" ? K("평소 상승률", "Any day") : (k === "multi" ? K("3단계: ", "Level 3: ") : "") + K(CD[k][0], CD[k][1])}</td><td class="num"></td>${QW.map(() => `<td class="num"></td>`).join("")}</tr>`).join("")}</tbody></table></div>
        <p class="hq-key">${K(`같은 산식을 최신 자료로 다시 센 값이에요. 3년은 ${QW[0].w}, 5년은 ${QW[1].w}. 바닥권 조건은 지금 관심종목으로 다시 세어 기존 기록과 건수가 달라요.`, `The same rules recounted on newer data. 3 years: ${QW[0].w}; 5 years: ${QW[1].w}. Breadth conditions were recounted on the current watchlist, so counts differ from the original.`)}</p>
        <p class="hq-key"><b>${K("5년으로 늘리면 평소와의 차이가 크게 줄어요.", "Over five years the edge shrinks a lot.")}</b> ${K("3거래일 뒤 기준으로 대표 성과 기준을 5년에서도 넘은 조건은 없었어요. 다음 날 기록은 3일 이상 연속 하락(63%)과 3단계(61%)이 평소(54%)보다 높았어요.", "At 3 days, no condition met the headline rules over five years. The next-day rate was higher after 3+ straight down days (63%) and level 3 (61%) than on any day (54%).")}</p>`)}
      ${t ? fold(K("기존 상세 검증표", "Original detailed table"), K("원래 표 그대로", "unchanged"), `<div class="hx-inner hx-sc">${t}</div>`) : ""}</section>`;
  }
  /* 숫자와 막대를 부드럽게 바꾼다. 움직임을 줄인 기기에서는 바로 바꾼다 */
  function cPaint(root, from) {
    const d = cData(QH), z = root.querySelector(".hq"); if (!d || !z) return; const slow = from != null && !matchMedia("(prefers-reduced-motion:reduce)").matches, d0 = slow ? cData(from) : null;
    z.querySelectorAll("[data-hq]").forEach(b => b.setAttribute("aria-pressed", String(+b.dataset.hq === QH))); const hh = z.querySelector(".hq-h"); if (hh) hh.textContent = K(QH + "거래일", QH + " trading days");
    const put = (el, a, b, w) => { const id = (el._q = (el._q || 0) + 1); if (!a) { el.textContent = w(b); return; } const t0 = performance.now(), f = t => { if (el._q !== id) return; const p = Math.min(1, (t - t0) / 320), e = 1 - Math.pow(1 - p, 3); el.textContent = w(b.map((v, i) => Math.round(a[i] + (v - a[i]) * e))); if (p < 1) requestAnimationFrame(f); }; requestAnimationFrame(f); };
    const rg = v => (v[0] === v[1] ? v[0] + "%" : `${v[0]}~${v[1]}%`), pp = v => (v[0] === v[1] ? sg(v[0]) : `${sg(v[0])}~${sg(v[1])}`) + "%p";
    d.rows.forEach((r, i) => { const el = z.querySelector(`.hq-r[data-k="${r.k}"]`); if (!el) return; const one = r.r[0] === r.r[1], k = el.querySelector(".k"), bar = k.querySelector("i"), u = k.querySelector("u"), lo = r.k === "s2" || r.k === "s1" ? r.r[0] : 0;
      bar.style.left = lo + "%"; bar.style.width = Math.max(1, r.r[1] - lo) + "%"; if (u) u.style.left = d.b + "%"; put(el.querySelector(".v"), d0 && d0.rows[i].r, r.r, rg); const n = r.n[0] === r.n[r.n.length - 1] ? nf(r.n[0]) : `${r.n[0]}~${r.n[1]}`;
      k.setAttribute("aria-label", K(`${QH}거래일 뒤 ${rg(r.r)}`, `${rg(r.r)} after ${QH} days`));
      el.querySelector("small").textContent = r.k === "base" ? K(`아무 날에나 샀을 때 · ${nf(r.n[0])}일`, `buying on any day · ${nf(r.n[0])} days`) : K(`평소보다 ${pp(r.r.map(v => v - d.b))} · ${one ? "" : (r.k === "s2" ? "조건 3개, " : "조건 2개, ")}표본 ${n}건`, `${pp(r.r.map(v => v - d.b))} vs any day · ${one ? "" : (r.k === "s2" ? "3 conditions, " : "2 conditions, ")}${n} cases`) + (r.n[0] < 30 ? K(" · 표본 부족", " · few cases") : ""); });
    cRows(d).forEach(k => { const c = z.querySelector(`tr[data-c="${k}"]`); if (!c) return; const v = d.F[k].r[QH]; put(c.children[1], d0 && [d.F[k].r[from]], [v], a => a[0] + "%"); c.children[2].textContent = sg(v - d.b) + "%p"; c.children[2].className = "num" + (v > d.b ? " p" : ""); });
    const ix = HZ.indexOf(QH) + 1, cell = (v, b, n) => `${f1(v)}%${b == null ? "" : `<small>${sg(v - b)}%p · ${nf(n)}${K("건", "")}</small>`}`;
    z.querySelectorAll("tr[data-w]").forEach(tr => { const k = tr.dataset.w; tr.children[1].innerHTML = k === "b" ? cell(d.b) : cell(d.F[k].r[QH], d.b, d.F[k].n); QW.forEach((w, i) => { tr.children[i + 2].innerHTML = k === "b" ? cell(w.b[ix]) : cell(w[k][ix], w.b[ix], w[k][0]); }); });
  }
  document.addEventListener("click", e => { const b = e.target.closest && e.target.closest("[data-hq]"); if (!b) return; const h = +b.dataset.hq; if (h === QH) return; const o = QH; QH = h; cPaint(b.closest(".hx-sh"), o); });
  document.addEventListener("toggle", e => { const d = e.target; if (d && d.open && d.getAttribute && d.getAttribute("data-hx") === "C") cPaint(d.closest(".hx-sh")); }, true);
  /* 줄 오른쪽 한 마디 — 3거래일 뒤 기록. 대표 성과가 아니라 '과거 기록'임을 함께 적는다 */
  const keyC = () => { const d = cData(3); if (!d) return ["", "", 0]; const s = d.rows.find(r => r.k === "s2").r; return [`${s[0]}~${s[1]}%`, `<span data-noi18n>${K(`매수 우위 2단계 · 평소 ${d.b}% · 검증 미통과`, `Buy edge level 2 · any day ${d.b}% · not validated`)}</span>`, 0]; };

  /* ── 묶기 — 줄 하나는 옵션·경제 접힘 줄 규격(48px + 꺾쇠). key = 화면 자료에서 읽은 짧은 한 마디 ── */
  /* 줄 아이콘 — 전부 같은 크기의 선형 그림(2026-12-26). 색은 묶음 뜻: 블루=기술·안내, 샴페인 골드=황금신호, 민트=상승 사례·추세, 보라=실물경제, 회색=상세 설명 */
  const SV = d => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round">${d}</svg>`;
  const IC = {
    gold: ["gold", '<path d="M7.500 4.500h9L20.500 10 12 20 3.500 10z"/><path d="M3.500 10h17M9.200 10 12 20l2.800-10-2.800-5.500z"/>'],
    cases: ["mint", '<path d="M4 16.500 9.500 11l3.500 3.500L20 7.500"/><path d="M15 7.500h5v5"/>'],
    A: ["vio", '<path d="M5 20v-7M10 20V9M15 20v-5M20 20V5"/>'],
    B: ["blue", '<path d="M7 4v3M7 14v3M17 7v3M17 17v3"/><rect x="4.800" y="7" width="4.400" height="7" rx="1"/><rect x="14.800" y="10" width="4.400" height="7" rx="1"/>'],
    C: ["mint", '<path d="M3.500 18c3.500 0 4-6.500 7.500-6.500S15.500 14 20.500 6"/><path d="M3.500 21h17" opacity=".45"/>'],
    pyr: ["blue", '<path d="M12 3.500 21 20H3z"/><path d="M9 9h6M6 14.500h12"/>'],
    robot: ["blue", '<rect x="5" y="8" width="14" height="11" rx="3.500"/><path d="M12 8V4.500M9.500 13v1.500M14.500 13v1.500M2.800 12.500v3M21.200 12.500v3"/>'],
    hv: ["blue", '<rect x="3.500" y="5" width="17" height="14" rx="3.500"/><path d="M10.300 9.200v5.600l4.700-2.800z" fill="currentColor"/>'],
    way: ["gray", '<path d="M12 20v-6M12 14c0-4-6-3-6-8M12 14c0-4 6-3 6-8"/><path d="M3.700 8.200 6 5.500l2.300 2.700M15.700 8.200 18 5.500l2.300 2.700"/>'],
    sig: ["gray", '<rect x="7.500" y="3" width="9" height="18" rx="4.500"/><circle cx="12" cy="7.500" r="1.300"/><circle cx="12" cy="12" r="1.300"/><circle cx="12" cy="16.500" r="1.300"/>'],
    rule: ["gray", '<path d="M4 7h9M17 7h3M4 17h3M11 17h9"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="17" r="2"/>'],
    book: ["gray", '<path d="M12 6.500C10 5 7 4.800 4 5.300v13c3-.500 6-.300 8 1.200 2-1.500 5-1.700 8-1.200v-13c-3-.500-6-.300-8 1.200z"/><path d="M12 6.500v13"/>'],
    strong: ["kb", '<path d="M12 19V6M6.500 11.500 12 6l5.500 5.500"/>'],
    strict: ["ks", '<path d="m12 4 8 4-8 4-8-4zM4 12l8 4 8-4M4 16l8 4 8-4"/>'],
    multi: ["km", '<path d="m12 6 8 4-8 4-8-4zM4 14l8 4 8-4"/>']
  };
  const icon = k => `<i class="hx-ic hx-${IC[k][0]}" aria-hidden="true">${SV(IC[k][1])}</i>`, mini = k => `<i class="hx-mi hx-${IC[k][0]}" aria-hidden="true">${SV(IC[k][1])}</i>`;
  const icD = t => /전략/.test(t) ? "way" : /오늘의 신호/.test(t) ? "sig" : /매겨|기준/.test(t) ? "rule" : "book";
  const noEmo = t => t.replace(/^(?:\p{Extended_Pictographic}|\uFE0F|\u200D|\s)+/u, "");   // 제목 앞 이모지는 아이콘이 대신한다
  const row = (id, t, key, sub, body, cls, ic, open) => `<details class="hx-f hx-r${cls ? " " + cls : ""}" data-hx="${id}"${open ? " open" : ""}><summary>${icon(ic || id)}<span><b>${t}</b>${key ? `<em class="hx-key num">${key}</em>` : ""}${sub ? `<span class="sub">${sub}</span>` : ""}</span></summary><div>${body}</div></details>`;
  const own = el => el ? [...el.childNodes].filter(n => n.nodeType === 3).map(n => n.nodeValue).join(" ").replace(/\s+/g, " ").trim() : "";   // 요소 바로 아래 글자만(안쪽 단추 글자는 뺀다)
  const rowN = (id, t, k, body) => `<details class="hx-f hx-r hx-n" data-hx="${id}"><summary>${icon(id)}<span><b>${t}</b><span class="sub" id="hx${id}s">${k[1]}</span></span><i class="hx-rt num${k[2] ? " w" : ""}" id="hx${id}k">${k[0]}</i></summary><div>${body}</div></details>`;

  /* ── 개별주 대표사례 — 💪 강한매수(기존 블록 그대로) · 💡 강한다중 · 🔵 다중신호, 각각 접힘.
     강한다중·다중신호 카드 = 검증 표와 같은 원장 표본(strategyValidation()._phaseRows.multi · 신호일 종가 → 3거래일 뒤 종가 · 실적 영향권 제외분은 이미 빠져 있음)에서
     +1% 넘게 오른 것 중 수익률 순으로 국장 1 · 미장 1(강한매수 블록과 같은 고르는 법 · 황금신호 사례와 앞 묶음에서 이미 보여 준 것은 건너뜀).
     건수·상승 비율은 기존 집계값(_strict[3] · multi[3])을 그대로 읽는다 — 다중신호는 기존 표와 같이 강한+일반 합산. 새 산식 없음.
     '이 밖에' 한 줄 = 같은 원장 표본에서 위에 보여 준 것을 뺀 나머지의 +1% 초과·-1% 미만 건수(원장에 있는 기간만 · 과거 소급 자료와 섞지 않는다) */
  function caseCard(x, nm) {
    const kd = nm === "기회신호" ? "opp" : "pre";
    const s = allStocks().find(k => k.ticker === x.ticker) || { ticker: x.ticker, name: x.ticker }, pct = v => (v >= 0 ? "+" : "") + v.toFixed(1) + "%";
    let o = null, chart = ""; try { o = goldOutcome(s, x.date); if (o && o.entry != null && o.i >= 0) chart = goldChartSvg(s, o, "●", kd).replace('font-size="13">●', `font-size="11" fill="var(--st-${kd})">●`); } catch (e) { o = null; chart = ""; }
    const name = (typeof GOLD_KR_LABEL !== "undefined" && GOLD_KR_LABEL[x.ticker]) || s.name || x.ticker;
    return `<article class="gold-case" data-k="${kd}"><div class="gc-head"><div><b>${E(name)}</b><span>${E(x.ticker)} · ${E(idMDsafe(x.date))} <bdi>${nm}</bdi></span></div><em class="gc-badge">실시간 기록</em></div>
      ${chart ? `<div class="gold-chart">${chart}</div>` : ""}
      <div class="gc-stats"><div class="gc-stat"><b class="${x.ret >= 0 ? "up" : "down"}">${pct(x.ret)}</b><span>3거래일 후</span></div>${o && o.mfe != null ? `<div class="gc-stat"><b class="gold">${pct(o.mfe)}</b><span>${o.done5 ? "5일 안 최고" : "지금까지 최고"}</span></div>` : ""}</div>
      <p class="gc-line">신호일 종가 ${Number(x.buyPrice).toLocaleString()}에 샀다면 3거래일 뒤 ${pct(x.ret)}</p>
      <button class="gc-go" data-rankgoto="${E(x.ticker)}" data-rank-sort="overall">${E(x.ticker)} 종목 카드 보기 →</button></article>`;
  }
  function casesRow(sHtml, sN) {
    let v = null, rows = []; try { v = strategyValidation() || {}; rows = ((v._phaseRows || {}).multi || {})[3] || []; } catch (e) { v = null; }
    const gold = new Set(), used = new Set(), isKr = x => /\.(KS|KQ)$/.test(x.ticker), wrap = h => `<div class="hx-inner hx-raw"><div class="section help-block gold-help hx-st">${h}</div></div>`;
    try { ((GOLD_CASES && GOLD_CASES.events) || []).forEach(e => gold.add(e.ticker + "|" + e.date)); } catch (e) { }
    const key = x => x.ticker + "|" + idMDsafe(x.date);
    /* 강한매수 묶음에 이미 나온 종목·날짜는 뒤 묶음에서 다시 보여 주지 않는다(카드 머리글 '종목 · 월/일'에서 읽는다) */
    if (sHtml) { const t = document.createElement("div"); t.innerHTML = sHtml; t.querySelectorAll(".gc-head span").forEach(e => { const m = e.textContent.trim().match(/^(\S+) · (\S+)/); if (m) used.add(m[1] + "|" + m[2]); }); }
    /* 아주 작게 한 줄: 대표로 고른 것 말고도 오른 사례·내린 사례가 몇 건인지 */
    const rest = (rs, pick) => { const r = (rs || []).filter(x => !pick.has(key(x))), d = (rs || []).map(x => x.date).sort(), up = r.filter(x => x.ret > 1).length, dn = r.filter(x => x.ret < -1).length;
      return up + dn ? `<p class="hx-rest">이 밖에 3거래일 뒤 1% 넘게 오른 사례 ${up}건 · 내린 사례 ${dn}건 (${E(idMDsafe(d[0]))}~${E(idMDsafe(d[d.length - 1]))} 기록)</p>` : ""; };
    const sR = ((v && v._phaseRows || {}).strongBuy || {})[3];
    let out = sHtml ? fold(`${mini("strong")}매수신호`, sN ? `대표 ${sN}건` : "", wrap(sHtml + rest(sR, new Set(used)))) : "";
    if (v) [[x => x.tier === 1, "strict", "기회신호", (v._strict || {})[3]], [() => true, "multi", "정밀신호", (v.multi || {})[3]]].forEach(([f, ic, nm, st]) => {
      let cards = "", n = 0; const mine = new Set();
      try {
        const ok = rows.filter(x => f(x) && x.ret > 1 && !gold.has(x.ticker + "|" + x.date) && !used.has(key(x))).sort((a, b) => b.ret - a.ret);
        const pick = [ok.find(isKr), ok.find(x => !isKr(x))].filter(Boolean);
        cards = pick.map(x => caseCard(x, nm)).join(""); n = pick.length; pick.forEach(x => { used.add(key(x)); mine.add(key(x)); });
      } catch (e) { cards = ""; n = 0; }
      const note = st && st.n ? `<p class="gh-note">원장 기록 ${st.n}건${st.rate != null ? ` 중 3일 후 상승 ${st.rate}%(±1% 보합 제외)${n ? " · 위는 그중 고른 사례예요" : ""}` : " · 아직 판단할 결과가 없어요"}</p>` : "";
      out += fold(`${mini(ic)}${nm}`, n ? `대표 ${n}건` : "", wrap((n ? `<div class="gold-cases">${cards}</div>` : `<div class="hx-no">아직 결과가 나온 사례가 없어요.</div>`) + note + rest(rows.filter(f), mine)));
    });
    return out ? row("cases", "개별주 대표사례", "", "", out, "hx-gd") : "";
  }
  /* 실물경제 줄을 펼칠 때만 요약 자료를 받는다(다시 그려져 열린 채 돌아올 때도 같은 길로 온다). toggle은 위로 안 올라와서 캡처로 듣는다 */
  document.addEventListener("toggle", e => { const d = e.target; if (d && d.open && d.getAttribute && d.getAttribute("data-hx") === "A") loadDash(); }, true);
  /* 2026-12-25 사용자 지시 "모든 도움말 기본 접힘, 한 번에 한 항목만 펼치기, 영상은 펼친 후 재생할 때만 로딩".
     한 번에 한 항목만 펼친다 — 같은 단계에서 다른 줄을 열면 먼저 열려 있던 줄은 닫는다. 닫힐 때는 안쪽에 열어 둔 것도 같이 닫아, 다시 열면 접힌 상태로 시작한다.
     위쪽 줄이 닫히며 누른 줄이 화면 밖으로 밀리지 않게, 누른 줄의 화면 위치를 그대로 지킨다(스크롤 보정). */
  let hvP = null, hvOpen = true, rbOpen = false, pyOpen = false, pyP = null, pySel = null;
  /* 신호 4단계 한눈에 보기 — 펼칠 때만 sig-pyramid.js를 받는다(값은 이미 화면에 있는 것만 읽는다) */
  const pyMount = () => {
    const get = () => pyP || (pyP = new Promise((ok, no) => { const sc = document.createElement("script"); sc.src = "sig-pyramid.js?v=5"; sc.onload = ok; sc.onerror = () => { pyP = null; sc.remove(); no(); }; document.head.appendChild(sc); }));
    get().then(() => { const el = document.getElementById("hxPyr"); if (el && window.sigPyramid) { window.sigPyramid(el, pySel); pySel = null; } }).catch(() => { const el = document.getElementById("hxPyr"); if (el) el.innerHTML = `<p class="hx-no">${window.__LANG === "en" ? "Could not load. Close and open this row again." : "불러오지 못했어요. 이 줄을 닫았다가 다시 열어 주세요."}</p>`; });
  };
  /* 첫 화면의 신호 설명 창에서 넘어오는 길 — 도움말을 열고 이 줄을 펼친 뒤 그 신호 층을 고른다 */
  window.hxPyramid = k => {
    pySel = k || null; pyOpen = true; const tab = document.querySelector('#tabs [data-tab="help"]'); if (state.tab !== "help" && tab) tab.click();
    let n = 0; const go = () => { const d = document.querySelector('.hx-sh [data-hx="pyr"]'); if (!d) { if (n++ < 40) setTimeout(go, 50); return; }
      if (!d.open) d.open = true; else pyMount(); const y = d.getBoundingClientRect().top + window.scrollY - 76; window.scrollTo({ top: Math.max(0, y) }); const s = d.querySelector("summary"); if (s) s.focus({ preventScroll: true }); };
    setTimeout(go, 0);
  };
  /* 종목군 재검증(추가 전후 비교) — '개별주 적중률'을 펼칠 때만 universe-ui.js와 자료를 받는다 */
  const ucMount = () => { if (typeof ucLoad !== "function") return; ucLoad().then(() => { const el = document.getElementById("hxUc"); if (el) window.UC.mount(el); }).catch(() => { const el = document.getElementById("hxUc"); if (el) el.innerHTML = `<p class="hx-no" data-noi18n>${K("종목군 재검증을 불러오지 못했어요. 이 줄을 닫았다가 다시 열어 주세요.", "Could not load the recheck. Close and open this row again.")}</p>`; }); };
  /* 모의매매 로봇(실험실) — 펼칠 때만 robot-ui.js가 화면·기록을 받는다. 안쪽은 따로 그린 영역이라 여기의 '하나만 펼치기'가 닿지 않는다 */
  const rbMount = () => { const el = document.getElementById("hxRobot"); if (el && window.__robotUi) window.__robotUi.help(el); };
  const hvMount = () => {
    const get = () => hvP || (hvP = new Promise((ok, no) => { const sc = document.createElement("script"); sc.src = "hv-list.js?v=7"; sc.onload = ok; sc.onerror = () => { hvP = null; no(); }; document.head.appendChild(sc); }));
    get().then(() => { const el = document.getElementById("hxHv"); if (el && !el.dataset.on && window.hvList) { el.dataset.on = "1"; window.hvList(el); } }).catch(() => { });
  };
  document.addEventListener("toggle", e => {
    const d = e.target; if (!d || !d.matches || !d.matches("details")) return;
    const root = d.closest(".hx-sh"); if (!root) return;
    if (d.getAttribute("data-hx") === "hv") { hvOpen = d.open; if (d.open) hvMount(); return; }   /* STEP 영상은 기본 펼침(2026-12-26). 다른 줄을 열어도 닫지 않고, 목록만 받는다 — 재생 엔진·장면은 카드를 눌러 재생할 때 그 편만 받는다 */
    if (d.getAttribute("data-hx") === "B" && d.open) { if (document.getElementById("hxHit")) hitMount(); else ucMount(); }
    if (d.getAttribute("data-hx") === "Bx" && d.open) ucMount();
    if (d.getAttribute("data-hx") === "gold" && d.open) goldMount(d);
    if (d.getAttribute("data-hx") === "robot") { rbOpen = d.open; if (d.open) rbMount(); }
    if (d.getAttribute("data-hx") === "pyr") { pyOpen = d.open; if (d.open) pyMount(); }
    if (!d.open) { d.querySelectorAll("details[open]").forEach(o => { o.open = false; }); return; }
    const up = d.parentElement.closest("details"), top0 = d.getBoundingClientRect().top;
    root.querySelectorAll("details[open]").forEach(o => { if (o !== d && o.getAttribute("data-hx") !== "hv" && !o.contains(d) && o.parentElement.closest("details") === up) o.open = false; });
    const keep = () => { const dy = d.getBoundingClientRect().top - top0; if (Math.abs(dy) > 1) window.scrollBy(0, dy); };
    keep(); requestAnimationFrame(keep);
  }, true);

  /* 추천기능 — 도움말 목록 첫 줄. 안내 창의 내용·동작은 기존 버튼(#recoGuideBtn)의 것을 그대로 연다(두 벌로 만들지 않는다) */
  const recoRow = () => { if (!document.getElementById("recoGuideBtn")) return ""; const en = window.__LANG === "en";
    return `<button type="button" class="hx-go" data-hx-reco aria-haspopup="dialog" data-noi18n><i class="hx-ic hx-blue" aria-hidden="true"><svg viewBox="0 0 24 24" fill="currentColor"><path d="M10 4.2c.9 4.2 2.6 5.9 6.8 6.8-4.2.9-5.9 2.6-6.8 6.8-.9-4.2-2.6-5.9-6.8-6.8 4.2-.9 5.9-2.6 6.8-6.8Z"/><path d="M18.2 14.6c.4 2 1.2 2.8 3.2 3.2-2 .4-2.8 1.2-3.2 3.2-.4-2-1.2-2.8-3.2-3.2 2-.4 2.8-1.2 3.2-3.2ZM18 2.8c.3 1.5.9 2.1 2.4 2.4-1.5.3-2.1.9-2.4 2.4-.3-1.5-.9-2.1-2.4-2.4 1.5-.3 2.1-.9 2.4-2.4Z"/></svg></i><span><b>${en ? "Recommended features" : "추천기능"}</b><small>${en ? "Worth trying first if you're new here" : "처음 왔다면 꼭 써볼 기능"}</small></span></button>`; };
  document.addEventListener("click", e => { if (e.target.closest && e.target.closest("[data-hx-reco]")) { const b = document.getElementById("recoGuideBtn"); if (b) b.click(); } });

  /* 주간 브리핑 — 요일과 관계없이 늘 보이는 카드. 최신 브리핑은 한 번에, 지난 리포트는 최근 것부터 바로 열린다.
     제목·발행일은 실제 발행 기록에서만 채우고, 기록을 못 받으면 단추만 남는다(지어낸 날짜를 적지 않는다) */
  const weekCard = () => { const en = window.__LANG === "en"; setTimeout(weekFill, 0);
    return `<section class="hx-wk" data-noi18n aria-label="${en ? "Weekly Briefing" : "주간 브리핑"}"><div class="h"><i class="hx-ic hx-blue" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 5.5h12.5v13H6a2 2 0 0 1-2-2z"/><path d="M16.5 9H20v7.5a2 2 0 0 1-2 2h-1.5"/><path d="M7 9h6.5M7 12h6.5M7 15h4"/></svg></i><span><b>${en ? "Weekly Briefing" : "주간 브리핑"}</b><small id="hxWkS">${en ? "Every Saturday at 9 AM KST" : "매주 토요일 오전 9시 발행"}</small></span></div><p class="t" id="hxWkT" hidden></p><div class="b"><button type="button" class="p" data-hx-week="new">${en ? "Read the latest" : "최신 브리핑 읽기"}<i aria-hidden="true">→</i></button><button type="button" data-hx-week="list">${en ? "Past reports" : "지난 리포트"}<i aria-hidden="true">→</i></button></div><ul id="hxWkL" hidden></ul></section>`; };
  const weekFill = () => { if (typeof weekIdx !== "function") return; weekIdx().then(J => {
    const en = window.__LANG === "en", s = document.getElementById("hxWkS"); if (!s) return;
    const L = (J.issues || []).filter(i => Date.parse(i.publish_at) <= Date.now()).sort((a, b) => (a.id < b.id ? 1 : -1)); if (!L.length) return;
    const lab = i => { const m = /^(\d+)년 (\d+)월 (\d)주$/.exec(i.label); return en && m ? `${["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"][m[2] - 1]} ${m[1]}, week ${m[3]}` : i.label; };
    const day = i => { const d = String(i.publish_at).slice(0, 10), w = new Date(d + "T00:00:00Z").getUTCDay(); return en ? `published ${+d.slice(5, 7)}/${+d.slice(8)}` : `${+d.slice(5, 7)}월 ${+d.slice(8)}일(${"일월화수목금토"[w]}) 발행`; };
    const head = i => String((i.head || {})[en ? "e" : "t"] || "").replace(/[{}]/g, "");
    s.textContent = `${lab(L[0])} · ${day(L[0])}`; const t = document.getElementById("hxWkT"); t.textContent = (en ? "AI ranking · " : "AI 순위 · ") + head(L[0]); t.hidden = !head(L[0]);
    const u = document.getElementById("hxWkL"), P = L.slice(1, 4); u.hidden = !P.length; u.innerHTML = P.map(i => `<li><button type="button" data-hx-week="${E(i.id)}"><span><b>${E(lab(i))}</b><small>${E(day(i))}</small></span><i aria-hidden="true">→</i></button></li>`).join("");
  }).catch(() => {}); };
  document.addEventListener("click", e => { const b = e.target.closest && e.target.closest("[data-hx-week]"); if (!b) return; const v = b.dataset.hxWeek;
    weeklyLoad().then(W => v === "list" ? W.archive() : W.open(v === "new" ? undefined : v)).catch(() => { if (typeof toast === "function") toast(window.__LANG === "en" ? "Could not load the weekly briefing" : "주간 브리핑을 불러오지 못했어요"); }); });

  window.hxHelp = function (origHtml) {
    const box = document.createElement("div"); box.innerHTML = origHtml;
    const kids = [...box.children];
    const guest = kids.find(k => k.querySelector(".guest")), gold = kids.find(k => k.classList.contains("gold-help")), valid = kids.find(k => k.querySelector(".validation-title"));
    const rest = kids.filter(k => k !== guest && k !== gold && k !== valid);
    if (!gold && !valid && !rest.length) return origHtml;   // 알아볼 구역이 없으면 손대지 않는다
    css();
    const en = window.__LANG === "en", py = `<div class="hx-pyw" data-noi18n>${row("pyr", en ? "The 4 signals at a glance" : "신호 4단계 한눈에 보기", "", en ? "Tap a layer for its meaning and past record" : "층을 누르면 뜻과 과거 기록이 나와요", `<div id="hxPyr"></div>`, "hx-py", "", pyOpen)}</div>`;
    if (pyOpen) setTimeout(pyMount, 0);
    let rows = py + recoRow() + weekCard(), sHtml = "", sN = 0;
    if (window.__robotUi) { rows += row("robot", "모의투자 실험실", "", "로봇 매매 기록을 보고 모의로 사고팔아 봐요", `<div id="hxRobot"></div>`, "", "", rbOpen); if (rbOpen) setTimeout(rbMount, 0); }
    if (gold) {
      /* 제목 앞 트로피·팔 그림은 같은 모양의 선형 아이콘으로(글자·숫자는 그대로) */
      [[".gh-eyebrow", "gold"], [".gh-cases-h", "strong"]].forEach(([q, k]) => gold.querySelectorAll(q).forEach(e => { const n = e.firstChild; if (n && n.nodeType === 3 && /^\s*[🏆💪]/u.test(n.nodeValue)) { n.nodeValue = noEmo(n.nodeValue); e.insertAdjacentHTML("afterbegin", mini(k)); } }));
      gold.querySelectorAll("svg text").forEach(t => { if (/^[🏆💪]$/u.test(t.textContent)) { t.textContent = "●"; t.setAttribute("font-size", "11"); t.setAttribute("fill", t.closest(".gold-case[data-k=buy]") ? "var(--st-buy)" : "var(--st-gold)"); } });
      /* 강한매수 반등 성공 사례 = 황금신호 블록 안의 [제목 줄 · 카드 묶음 · 설명] 세 덩어리. 글자가 아니라 구조로 찾아, 그대로 떼어 바로 다음 줄에 둔다 */
      const ch = [...gold.children]; let at = -1;
      for (let i = 0; i + 2 < ch.length; i++) if (ch[i].matches(".gh-cases-h") && ch[i + 1].matches(".gold-cases") && ch[i + 2].matches("p.gh-note")) at = i;
      if (at >= 0) {
        sN = ch[at + 1].querySelectorAll(".gold-case").length;
        const r = document.createRange(); r.setStartBefore(ch[at]); r.setEndAfter(ch[at + 2]);
        const t = document.createElement("div"); t.appendChild(r.extractContents()); sHtml = t.innerHTML;
      }
      /* 줄 옆 한 마디: 큰 숫자 두 개(이름표·값)를 블록에서 그대로 읽는다. 전체 건수·실패 기록은 펼친 안쪽에 그대로 있다 */
      rows += row("gold", "황금신호 성공사례", "", goldKey(gold), `<div class="hx-inner hx-raw">${gold.outerHTML}</div>`, "hx-gd");
    }
    rows += casesRow(sHtml, sN);
    rows += `<p class="hx-g">적중률</p>`
      + rowN("A", "실물경제 · 섹터별 적중률", keyA(), secA()) + rowN("B", "기술적 신호 · 개별주 적중률", keyB(), secB(valid ? valid.outerHTML : "")) + rowN("C", "시장 흐름 · 나스닥 적중률", keyC(), secC());
    setTimeout(loadDash, 0);   /* 섹터 줄의 숫자를 채우려고 도움말을 열 때 요약 자료 1건을 받는다(한 번만 · 첫 화면 요청은 그대로 0) */
    /* STEP 영상 — 기본 접힘. 펼치기 전에는 아무 파일도 받지 않는다(hv-list.js → 재생 때 hv-player.js + 그 편 hv-s0N.js). 자막·화면이 한국어뿐이라 영어 화면에는 넣지 않는다. */
    if (window.__LANG !== "en") rows += `<p class="hx-g">영상으로 배우기</p>` + row("hv", "STEP 영상", "", "", `<div class="hx-inner"><div id="hxHv"></div></div>`, "", "", hvOpen);
    if (window.__LANG !== "en" && hvOpen) setTimeout(hvMount, 0);
    /* 펼친 안쪽 첫 제목이 바깥 줄 이름과 똑같으면 한 번만 보인다(설명 단추가 붙은 제목은 그대로 둔다) */
    if (rest.length) rows += `<p class="hx-g">상세 도움말</p>` + rest.map(k => { const h = k.querySelector("h3"), t = own(h) || "상세 설명"; if (h && !h.children.length) h.remove();
      const p = window.__LANG === "en" ? [noEmo(t)] : noEmo(t).split(" — "); return row("d", E(p[0]), "", E(p.slice(1).join(" — ")), `<div class="hx-inner hx-raw">${k.outerHTML}</div>`, "", icD(t)); }).join("");
    return `<div class="hx-wrap"><section class="hx-sh" aria-label="도움말"><h2 class="hx-hl">데이터로 증명하는 지금이니</h2>${rows}</section>${guest ? guest.outerHTML : ""}</div>`;
  };
})();
