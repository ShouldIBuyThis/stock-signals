/* 장바구니 화면(표시 전용) — 판정·승률·순위·가격은 전부 기존 함수와 기존 자료의 값을 읽기만 한다. 새 산식·점수·추천 가격을 만들지 않는다.
   이 파일의 script 줄을 빼면 기존 장바구니 패널로 돌아간다. 모의 계산에 넣은 값은 이 탭의 메모리에만 있고 저장하지 않는다. */
(function () {
  "use strict";
  const M = window.__muKit; if (!M || typeof state === "undefined") return;
  const { K, E, T, N, md, L, dot, clean, nf, SPK } = M;
  const CU = { gx: new Map(), open: false, tk: null, menu: null, edit: false, all: false, why: false, plan: new Map(), eco: null, cross: null, ecoTry: 0, hlAsk: false, hlDone: false, idErr: new Map(), idAuto: new Set(), y: 0 };
  const LV = "https://raw.githubusercontent.com/ShouldIBuyThis/stock-signals/main/";
  const chev = '<i class="mu-chev" aria-hidden="true"></i>';
  const css = [
    ".cu{--cu-cd:#b6bec9;padding-top:18px}html[data-theme=\"dark\"] .cu{--cu-cd:#66718a}",
    ".cu[hidden]{display:none}body.cu-on #cuPage~*{display:none!important}body.cu-on main#main{display:none!important}",
    ".cu .mu-h h2 small{font-size:14px;font-weight:500;color:var(--mu-t3);margin-left:5px;letter-spacing:0}",
    ".cu-ac{display:flex;gap:2px;margin-right:-10px}.cu-ac button{border:0;background:none;font-size:14px;font-weight:500;color:var(--mu-t2);min-height:40px;padding:0 10px;cursor:pointer}",
    ".cu .mu-bs{margin:-8px 0 6px!important}",
    ".cu-s{border-top:1px solid var(--mu-dv);padding:16px 0 14px;min-width:0}.cu-list>.cu-s:first-child{border-top:0}",
    ".cu-hd{display:flex;align-items:center;gap:4px}.cu-h{flex:1;min-width:0;display:flex;align-items:center;gap:10px;border:0;background:none;padding:0;min-height:46px;text-align:left;color:inherit;cursor:pointer}",
    ".cu-h .nm{flex:1;min-width:0}.cu-h .nm b{display:flex;align-items:center;gap:5px;font-size:18px;font-weight:700;line-height:1.4;letter-spacing:-.03em}.cu-h .nm b>span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.cu-h .nm .mu-sp{color:var(--mu-gold)}.cu-h .nm small{display:block;font-size:12.5px;color:var(--mu-t3)}",
    ".cu-h .pr{flex:none;text-align:right}.cu-h .pr b{display:block;font-size:17px;font-weight:600;line-height:1.45}.cu-h .pr small{font-size:13px}",
    ".cu-h .mu-chev,.cu-ih .mu-chev{margin:-4px 3px 0 6px;width:7px;height:7px}[aria-expanded=true]>.mu-chev{transform:rotate(-135deg);margin-top:3px}",
    ".cu-x{flex:none;width:40px;height:40px;border:0;border-radius:12px;background:var(--mu-sf);color:var(--mu-t2);font-size:14px;cursor:pointer}",
    ".cu-sg{font-size:13.5px;color:var(--mu-t2);line-height:1.6;margin-top:6px!important;word-break:keep-all}.cu-sg b{font-weight:600;color:var(--mu-t1);margin-right:6px}.cu-sg b.gd{color:var(--mu-gt)}.cu-sg .mu-dot{margin-right:6px}.cu .mu-dot.b{background:var(--mu-blue)}.cu .mu-dot.gd{background:var(--mu-gold)}.cu .mu-dot.k-strict{background:var(--k-strict)}.cu .mu-dot.k-multi{background:var(--k-multi)}.cu .mu-dot.k-strong{background:var(--k-strong)}",
    ".cu-r{margin-top:10px}.cu-r p{display:flex;justify-content:space-between;gap:8px;font-size:12.5px;color:var(--mu-t3)}.cu-r ul{list-style:none;margin:5px 0 0;padding:0;display:grid;grid-template-columns:repeat(4,1fr)}.cu-r li{min-width:0}.cu-r li em{display:block;font-style:normal;font-size:12px;color:var(--mu-t3);white-space:nowrap}.cu-r li b{font-size:15.5px;font-weight:600;color:var(--mu-t1);letter-spacing:-.02em}.cu-r li.now em,.cu-r li.now b{color:var(--mu-blue)}.cu-r.few li b{font-weight:500;color:var(--mu-t2)}.cu-r.few li.now b{color:var(--mu-blue)}",
    ".cu-rl{font-size:13px;color:var(--mu-t3);margin-top:6px!important;word-break:keep-all}.cu-rl b{font-weight:600;color:var(--mu-t1)}",
    ".cu-xl{font-size:13px;color:var(--mu-t2);line-height:1.6;margin-top:3px!important;word-break:keep-all}.cu-xl b{font-weight:600;color:var(--mu-t1);margin-right:6px}.cu-xl .mu-dot{margin-right:6px}.cu .mu-dot.g{background:var(--mu-pos)}",
    ".cu-q{display:flex;align-items:center;gap:10px;margin-top:9px}.cu-q .edu-glyph{flex:none;width:44px;height:27px}.cu-q p{flex:1;min-width:0;font-size:13px;color:var(--mu-t3);line-height:1.5;word-break:keep-all}.cu-q p b{font-weight:600;color:var(--mu-t1)}",
    ".cu-gx{margin-top:14px}.cu-gx .mu-tfb{display:flex;margin:0 0 8px;background:var(--mu-sf);border-radius:11px;padding:3px}.cu-gx .mu-tfb button{flex:1;min-height:34px;padding:0 4px;font-size:13px;border-radius:9px}.cu-gx .mu-tfb button.on{background:var(--mu-bg);box-shadow:0 1px 3px rgba(16,24,40,.10)}.cu-gx .rc-big{width:100%;border:0;background:none;padding:0}.cu-gx .rc-big svg{display:block;width:100%;height:auto}.cu-gc{font-size:12.5px;color:var(--mu-t3);margin-top:6px!important;line-height:1.55}",
    ".cu-ck{margin-top:14px}.cu-ck ul{list-style:none;margin:0;padding:0;display:grid;grid-template-columns:1fr 1fr;gap:5px 14px}.cu-ck li{display:flex;align-items:flex-start;line-height:1.45;gap:7px;font-size:13px;color:var(--mu-t1);min-width:0}.cu-ck li i{flex:none;width:17px;height:17px;border-radius:50%;display:grid;place-items:center;font-style:normal;font-size:11px;font-weight:700;background:var(--mu-sf);color:var(--mu-t3)}.cu-ck li.y i{background:var(--mu-blue);color:#fff}.cu-ck li.n,.cu-ck li.u{color:var(--mu-t3)}.cu-ck li i{margin-top:1px}.cu-ck li small{display:block;font-size:11.5px;color:var(--mu-t3)}",
    ".cu-gb{display:grid;gap:14px;margin:14px 0 0}.cu-gb h4{margin:0 0 5px;font-size:13px;font-weight:600;color:var(--mu-t2)}.cu-gb h4 .mu-dot{margin-right:7px}.cu-gb ul{list-style:none;margin:0;padding:0}.cu-gb li{font-size:14px;line-height:1.55;color:var(--mu-t1);padding:2px 0;word-break:keep-all;overflow-wrap:anywhere}.cu-gb li b{font-weight:600}.cu-gb li.z{color:var(--mu-t3)}@media (min-width:640px){.cu-gb{grid-template-columns:1fr 1fr}}.cu-why{margin-top:6px}.cu-why>summary{min-height:44px}.cu-why dl{margin-top:4px!important}.cu-cn{margin-top:12px!important;font-size:12px;line-height:1.6;color:var(--mu-t3);word-break:keep-all}.cu-say dd .i{display:block}.cu-say dd .lk{border:0;background:none;padding:0;color:var(--mu-blue);font-size:inherit;font-family:inherit;cursor:pointer;line-height:inherit;text-align:left}.cu-say dd .lk::after{content:'';position:absolute;inset:-9px -12px}.cu-say dd .lk{position:relative}",
    ".cu-rk{display:flex;flex-wrap:wrap;gap:2px 14px;font-size:13px;color:var(--mu-t2);margin-top:8px!important}.cu-rk .mu-dot{margin-right:5px}",
    ".cu-m{margin-top:14px;border-radius:18px;background:var(--mu-sf);padding:2px 16px}",
    ".cu-i{border-top:1px solid var(--mu-dv)}.cu-i:first-child{border-top:0}.cu-ih{width:100%;display:flex;align-items:center;gap:10px;border:0;background:none;text-align:left;color:inherit;padding:11px 0;min-height:58px;cursor:pointer}.cu-ih>span{flex:1;min-width:0}.cu-ih b{display:block;font-size:15px;font-weight:600;letter-spacing:-.025em;line-height:1.5}.cu-ih small{display:block;font-size:12.5px;color:var(--mu-t3);line-height:1.5;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}",
    ".cu-b{padding:2px 0 18px;min-width:0}.cu-b>.mu-sec:first-child{margin-top:4px!important}.cu .mu-sec{display:block}",
    ".cu-p{font-size:13.5px;color:var(--mu-t2);line-height:1.7;margin-top:8px!important;word-break:keep-all}.cu-p b{font-weight:600;color:var(--mu-t1)}.cu-p .lk{border:0;background:none;padding:0;color:var(--mu-blue);font-size:13.5px;cursor:pointer}",
    ".cu-kv{display:grid;grid-template-columns:repeat(3,1fr);gap:12px 0}.cu-kv>div{min-width:0;padding:0 8px 0 12px;border-left:1px solid var(--mu-dv)}.cu-kv>div:nth-child(3n+1){padding-left:0;border-left:0}.cu-kv.two{grid-template-columns:1fr 1fr}.cu-kv.two>div:nth-child(n){padding-left:14px;border-left:1px solid var(--mu-dv)}.cu-kv.two>div:nth-child(odd){padding-left:0;border-left:0}",
    ".cu-kv span{display:block;font-size:12.5px;color:var(--mu-t3)}.cu-kv span span,.cu-kv b span{display:inline;font-size:inherit;color:inherit}.cu-kv b{display:block;font-size:16px;font-weight:600;line-height:1.5;word-break:keep-all}.cu-kv b.up,.cu-t .up{color:var(--up,#e5484d)}.cu-kv b.down,.cu-t .down{color:var(--down,#3182f6)}.cu-kv small{display:block;font-size:12px;color:var(--mu-t3)}",
    ".cu-g{margin-top:10px;min-height:150px}.cu-g.tall{min-height:236px}.cu-g svg{display:block;max-width:100%}.cu-idc{position:relative;display:flex;flex-direction:column;align-items:flex-start}.cu-idc .id-leg{position:static;order:-1;border:0;background:none;padding:0 0 4px;opacity:1;letter-spacing:-.02em}.cu-idc .id-leg br:nth-of-type(-n+2){display:none}.cu-idc .id-leg i{width:8px;margin-right:3px}.cu-idc .id-leg b{margin-right:7px}.cu-idc .id-leg b:last-of-type{margin-right:0}@media(max-width:360px){.cu-idc .id-leg{font-size:9.8px}.cu-idc .id-leg b{margin-right:5px}.cu-idc .id-leg i{margin-right:2px}}",
    ".cu-t{width:100%;border-collapse:collapse;font-size:14px;margin-top:10px}.cu-t td{padding:9px 0;border-top:1px solid var(--mu-dv);color:var(--mu-t2)}.cu-t tr:first-child td{border-top:0}.cu-t td b{font-weight:600;color:var(--mu-t1)}.cu-t td:nth-child(2){text-align:right}.cu-t td:last-child{text-align:right;width:74px;color:var(--mu-t3)}.cu-t .ln{display:inline-block;width:14px;height:2px;border-radius:2px;vertical-align:middle;margin-right:8px;background:var(--mu-t3)}.cu-t .ln.r{background:var(--up,#e5484d)}.cu-t .ln.b{background:var(--mu-blue)}",
    ".cu-tip ul{margin:12px 0 0;padding-left:17px;font-size:13px;line-height:1.75;color:var(--mu-t2)}.cu-tip .hl{background:none;color:var(--mu-t1);font-weight:600;padding:0}",
    ".cu-l{list-style:none;margin:0;padding:0;font-size:13.5px;line-height:1.7;color:var(--mu-t2)}.cu-l li{word-break:keep-all;padding:3px 0}.cu-l .mu-dot{margin-right:7px}.cu-l.t li{padding-left:12px;position:relative}.cu-l.t li::before{content:\"\";position:absolute;left:0;top:13px;width:4px;height:4px;border-radius:50%;background:var(--mu-t3)}",
    ".cu-old .stars,.cu-old .tkrec,.cu .cu-old>div{max-width:100%}.cu-old .stars{border:0;background:none;padding:0;margin-top:14px}",
    ".cu-d{margin-top:12px}.cu-d>summary,.cu-all>summary{list-style:none;cursor:pointer}.cu-d>summary::-webkit-details-marker,.cu-all>summary::-webkit-details-marker{display:none}.cu-d>summary{display:inline-flex;align-items:center;gap:8px;font-size:13px;color:var(--mu-t2);min-height:36px}",
    ".cu-sb .sb-item{border:0;background:none}.cu-sb .sb-item>summary{border-top:1px solid var(--mu-dv);padding:9px 0}.cu-sb .sb-item:first-child>summary{border-top:0}.cu-sb .sb-tk{display:none}",
    ".cu-th{margin-top:4px}.cu-c5{display:grid;grid-template-columns:repeat(5,1fr);gap:4px}.cu-c5>div{min-width:0;border-radius:11px;padding:8px 2px;text-align:center;background:var(--mu-bg)}.cu-c5 span{font-size:12px;color:var(--mu-t3);word-break:keep-all}.cu-c5 b{display:block;font-size:15px;font-weight:600;line-height:1.45}.cu-c5 small{display:block;font-size:11.5px;color:var(--mu-t3);white-space:nowrap}.cu-c5 .s b,.cu-c5 .g b{color:var(--up,#e5484d)}.cu-c5 .w b,.cu-c5 .m b{color:var(--down,#3182f6)}.cu-c5 .x b,.cu-c5 .z b{color:var(--mu-t3);font-weight:400}",
    ".cu-rks{list-style:none;margin:10px 0 0;padding:0}.cu-rks li{border-top:1px solid var(--mu-dv);padding:10px 0}.cu-rks li>div{display:flex;justify-content:space-between;gap:10px;font-size:14px}.cu-rks li>div b{font-weight:600}.cu-rks li>div>span{flex:none;color:var(--mu-t2)}.cu-rks p{font-size:13px;color:var(--mu-t2);margin-top:2px;word-break:keep-all}.cu-rks small{font-size:12px;color:var(--mu-t3);display:block;word-break:keep-all}",
    ".cu-bb{position:relative;height:6px;border-radius:4px;background:var(--mu-dv);margin:12px 6px 6px}.cu-bb i{position:absolute;top:-4px;width:14px;height:14px;margin-left:-7px;border-radius:50%;background:var(--mu-t1);border:3px solid var(--mu-sf)}.cu-bl{display:flex;justify-content:space-between;font-size:12px;color:var(--mu-t3)}",
    ".cu-po{display:flex;gap:8px;margin:12px 0 4px}.cu-po button{flex:1;min-width:0;min-height:44px;border:1px solid var(--mu-dv);border-radius:12px;background:none;color:var(--mu-t1);font:inherit;font-size:14px;font-weight:600;cursor:pointer}.cu-po button:first-child{border-color:transparent;background:var(--mu-sf);color:var(--mu-blue)}.cu-fs{display:grid;grid-template-columns:1fr 1fr;gap:14px 12px;margin-top:14px}.cu-f{min-width:0;font-size:12.5px;color:var(--mu-t3)}.cu-f>span{display:block;margin-bottom:5px}.cu-f input{width:100%;box-sizing:border-box;height:46px;border:1px solid var(--mu-dv);border-radius:12px;background:var(--mu-bg);color:var(--mu-t1);font:inherit;font-size:16px;font-weight:600;padding:0 12px}.cu-f input::placeholder{font-weight:400;color:var(--mu-t3)}.cu-f input:focus{outline:2px solid var(--mu-blue);outline-offset:-1px}.cu-f button{border:0;background:none;color:var(--mu-blue);font-size:12.5px;padding:0 10px 0 0;min-height:32px;cursor:pointer}",
    ".cu-out{margin-top:14px;padding:14px;border-radius:14px;background:var(--mu-bg)}.cu-out .cu-p{margin:0!important}.cu-out .cu-kv .kw{display:block;margin:1px 0 0;font-size:12px}",
    ".cu-fl{margin:14px 0 0;padding:12px 0 0;border-top:1px solid var(--mu-dv)}.cu-fl table{width:100%;border-collapse:collapse;font-size:13px}.cu-fl :is(th,td){padding:5px 0 5px 6px;text-align:right;font-weight:400;white-space:nowrap;color:var(--mu-t2);vertical-align:baseline}.cu-fl :is(th,td):first-child{padding-left:0;text-align:left;white-space:normal}.cu-fl thead th{font-size:12px;color:var(--mu-t3)}.cu-fl thead th:first-child{font-size:13px;font-weight:600;color:var(--mu-t2)}.cu-fl th small{display:block;font-size:11.5px;font-weight:400;color:var(--mu-t3)}.cu-fl tbody th{font-weight:600;color:var(--mu-t1);word-break:keep-all;overflow-wrap:anywhere}.cu-fl td.b{color:var(--mu-blue)}.cu-fl td.z{color:var(--mu-t3);white-space:normal}.cu-fl p{margin:6px 0 0!important;font-size:12px;line-height:1.5;color:var(--mu-t3)}.cu-fl p.on{font-size:13.5px;color:var(--mu-t1)}",
    ".cu-end{border-top:1px solid var(--mu-dv);padding-top:20px}.cu-eh{margin:0 0 10px;font-size:18px;font-weight:700;letter-spacing:-.03em;line-height:1.4}.cu-say{position:relative;background:var(--mu-sf);border-radius:20px 20px 20px 6px;padding:16px 18px 14px}.cu-say .hd{margin:0!important;font-size:16px;font-weight:600;line-height:1.55;letter-spacing:-.03em;color:var(--mu-t1);word-break:keep-all}.cu-say .hd b{font-weight:700}.cu-say dl{margin:12px 0 0;display:grid;gap:9px}.cu-say dl>div{display:grid;grid-template-columns:104px minmax(0,1fr);gap:8px;font-size:13.5px;line-height:1.6}.cu-say dt{color:var(--mu-t3);white-space:nowrap}.cu-say dt .mu-dot{margin-right:7px}.cu-say dd{margin:0;color:var(--mu-t2);word-break:keep-all;overflow-wrap:anywhere}.cu-say dd b{font-weight:600;color:var(--mu-t1)}.cu-say .nw{white-space:nowrap}@media (max-width:359px){.cu-say{padding:14px}.cu-say dl>div{grid-template-columns:92px minmax(0,1fr);font-size:13px}}",
    ".cu-all{margin-top:6px}.cu-all>summary{display:flex;align-items:center;gap:10px;min-height:66px}.cu-all>summary>span{flex:1;min-width:0}.cu-all>summary b{display:block;font-size:15.5px;font-weight:600;letter-spacing:-.03em}.cu-all>summary small{display:block;font-size:12.5px;color:var(--mu-t3)}.cu .mu-chart{background:var(--mu-bg)}.cu .mu-tfb{background:var(--mu-sf)}",
    "@media (min-width:760px){.cu-m{padding:4px 22px}.cu-fs{grid-template-columns:repeat(4,1fr)}.cu-kv.two{grid-template-columns:repeat(4,1fr)}.cu-kv.two>div:nth-child(n){padding-left:14px;border-left:1px solid var(--mu-dv)}.cu-kv.two>div:first-child{padding-left:0;border-left:0}.cu-s{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);column-gap:36px}.cu-hd,.cu-m,.cu-rk{grid-column:1/-1}.cu-sg,.cu-xl{align-self:start}.cu-gx{grid-column:1}.cu-ck{grid-column:2}.cu-r{margin-top:6px}}",
    "@media (max-width:359px){.cu-fs{grid-template-columns:1fr}.cu-m{padding:2px 12px}.cu-c5 b{font-size:14px}}",
    ".cu-go{border:0;background:none;color:var(--mu-t2);font-size:13px;min-height:40px;padding:0;margin-top:6px;cursor:pointer;justify-self:start}",
    ".cu .mu-daily .rc-big svg{overflow:visible}.cu .mu-daily .rc-big svg text{font-size:16px}.cu .rc-legend{font-size:12px}",
    ".cu-sb .sb-ic{display:none}.cu-sb .sb-item>summary .vb{background:none;border:0;padding:0;color:var(--mu-t3);font-weight:400}.cu-sb .sb-item>summary .sb-hit{color:var(--mu-t2);font-size:12.5px}",
    "@media (min-width:600px){.cu .mu-daily .rc-big svg text{font-size:13px}}",
    ".cu .strow{min-width:0}.cu .strow .snote{min-width:0;white-space:normal;overflow-wrap:anywhere}.cu .cu-old table{max-width:100%}.cu .cu-old .tkrec{overflow-x:auto}",
    ".cu-rl.few b{color:var(--mu-t2);font-weight:500}.cu-kv b{letter-spacing:-.02em}.cu-kv:not(.two) b{white-space:nowrap}",
    "@media (max-width:760px){.mu.cu{padding-bottom:132px}}@media (max-width:480px){.cu .cu-old .tkrec-t{font-size:11.5px}.cu .cu-old .tkrec-t th,.cu .cu-old .tkrec-t td{padding-left:3px;padding-right:3px}}"
  ].join("");
  const st0 = document.createElement("style"); st0.id = "cuCss"; st0.textContent = css; document.head.appendChild(st0);
  const wrap = document.getElementById("holdPanel").parentNode, page = M.mk("section", "mu cu", ""); page.id = "cuPage"; page.hidden = true;
  wrap.insertBefore(page, wrap.firstChild);

  const mine = () => { const by = new Map(cartStocks().map(s => [s.ticker, s])); return state.cart.map(t => by.get(t)).filter(Boolean); };   /* 담은 순서 그대로 */
  const lv = s => cartLevels(s), sg = (v, d) => (v > 0 ? "+" : "") + Number(v).toFixed(d == null ? 1 : d) + "%", un = v => `<p class="mu-none" data-noi18n>${v}</p>`;
  const G = (t, h) => `<p class="mu-sec">${t}${h ? `<small data-noi18n>${h}</small>` : ""}</p>`;
  let mmD = null, mmV = null;
  const mm = () => { if (mmD !== state.data) { mmD = state.data; try { mmV = new Map(currentMultiRanked().map(x => [x.ticker, x])); } catch (e) { mmV = null; } } return mmV; };
  const rows = new Map(); let rowD = null;
  function row(s) {
    if (rowD !== state.data) { rows.clear(); rowD = state.data; }
    if (rows.has(s.ticker)) return rows.get(s.ticker);
    let x = null; if (!s._benchmark) try { x = M.rowOf(s, mm()); } catch (e) {}
    rows.set(s.ticker, x); return x;
  }
  const few = n => (n < 15 ? K(" · 표본 부족", " · few") : "");   /* 방법론 §5-1: 15건 미만은 신뢰하기 어렵다 */
  const noEmo = h => String(h).replace(/(?:[\u{1F300}-\u{1FAFF}]|\u2764)\uFE0F?\s*/gu, "");
  /* 예전 함수가 만든 문장 가운데 영어 사전에 없던 것만 이 화면 안에서 영어로 바꾼다. 한국어 화면은 그대로 통과한다. */
  const EN = [
    [/실적 보류 (\d+)종목 · (.+?) — 실적 영향권이라 매수등급 평가에서 제외했어요\./g, "$1 on earnings hold · $2: no buy grade inside the earnings window."],
    [/^(\S+?)는 20일선 위예요\. 단기 지지선은 살아있는 자리입니다\./g, "$1 is above its 20-day average, so short-term support holds."],
    [/담은 (\d+)종목이 전부 20일선 위예요\. 단기 지지선은 살아있는 자리들이에요\./g, "All $1 stocks are above their 20-day averages."],
    [/(\d+)종목 중 (\d+)개가 20일선 위라 흐름은 나쁘지 않아요\./g, "$2 of $1 stocks are above their 20-day averages, so the trend is not bad."],
    [/매수신호가 (\d+)종목이나 되네요\./g, "$1 stocks are graded Buy signal."],
    [/(\d+)개 테마에 나눠 담아서 한쪽으로 쏠리진 않았어요\./g, "Spread over $1 themes, so it is not concentrated in one."],
    [/시장\(QQQ\)도 20일선 위 강세 국면이라 흐름을 타기엔 무난한 때예요\./g, "The market (QQQ) is also above its 20-day average."],
    [/담은 종목들은 가까운 20일 저항까지 대체로 5% 이상 여유가 있어요\. 분할 진입 후 저항 접근 때 일부 익절 여부를 점검해볼 만해요\./g, "Most have 5%+ of room to the 20-day resistance. Review partial profits as they approach it."],
    [/(\S+?)는 거래량이 평소보다 뚜렷하게 붙어 있어요\. 가격 움직임에 실제 수급이 동반되는지 확인하기 좋은 후보예요\./g, "$1: volume is clearly above usual."],
    [/(\S+?)는 5·20·60일선 정배열이라 중단기 추세 구조가 비교적 안정적이에요\./g, "$1: the 5, 20 and 60-day averages are stacked upward."],
    [/(\S+?)는 가까운 단기 지지 구간과 거리가 크지 않아요\. 손익 기준을 잡기 비교적 쉬운 자리인지 확인해볼 만해요\./g, "$1: close to short-term support."],
    [/현재 후보에서 (.+?) 같은 기술적 확인 신호가 함께 보여요\. 한 지표보다 여러 조건이 겹치는지를 보는 편이 좋아요\./g, "Technical confirmations seen: $1. Overlap matters more than any single one."],
    [/뚜렷한 우위 신호는 많지 않아요\. 지지·저항과 거래량을 함께 보면서 진입 가격을 좁혀보세요\./g, "Few clear advantages now. Watch support, resistance and volume together."],
    [/(\d+)종목 중 (\d+)개가 <b>(.+?)<\/b> 하나예요\.(?: 게다가 오늘 이 테마가 ([+\-\d.]+)%로 (?:이미 달린|밀린) 상태고요\.)? 같이 오르고 같이 빠지니까, 전부 담기보다 한둘로 추려보는 건 어때요\?/g, "$2 of $1 stocks are in one theme, <b>$3</b>. They tend to rise and fall together, so consider narrowing to one or two."],
    [/주의 뱃지가 붙은 게 있어요 — (.+?)\. 신규 진입이라면 오늘 자리가 이미 높은 건 아닌지 보세요\./g, "Caution badges present: $1. For a new entry, check whether the price is already high."],
    [/(\S+) ([\d?]+)배 레버리지 상품이에요\. 하루 단위로 배수가 다시 계산돼서 오래 들고 있으면 불리해집니다\./g, "$1 is a $2x leveraged product. The multiple resets daily, which hurts long holding."],
    [/레버리지 상품이에요\. 하루 단위로 배수가 다시 계산돼서 오래 들고 있으면 불리해집니다\./g, "are leveraged products. The multiple resets daily, which hurts long holding."],
    [/(\S+?)는 가까운 20일 저항이 현재가에서 3% 안쪽이에요\. 추격보다는 돌파 확인이나 저항 부근 분할익절 같은 대응이 더 어울립니다\./g, "$1: the 20-day resistance is within 3%. Waiting for a breakout fits better than chasing."],
    [/<b>(.+?)<\/b>의 (.+?)가 실적발표 영향으로 보류 중이에요\. 같은 섹터는 동반 변동성이 커져 기술적 신호 신뢰도가 평소보다 약해질 수 있으니 필수로 확인하세요\./g, "<b>$1</b>: $2 on earnings hold. Peers can swing too, so signals may be less reliable."],
    [/시장\(QQQ\)이 20일선 아래예요\. 개별 신호가 좋아도 지수가 무너지면 같이 빠집니다\./g, "The market (QQQ) is below its 20-day average. Good single signals can still fall with the index."],
    [/(\d+)종목은 20일선 아래예요\. 단기 추세가 약해진 상태라 거래량 회복이나 지지 재확인을 기다려볼 만합니다\./g, "$1 stock(s) below the 20-day average. The short-term trend is weak; waiting for volume or support is reasonable."],
    [/(\S+?)는 20일선 아래예요\. 단기 추세가 약해진 상태라 거래량 회복이나 지지 재확인을 기다려볼 만합니다\./g, "$1 is below its 20-day average. The short-term trend is weak; waiting for volume or support is reasonable."],
    [/특별히 걸리는 건 안 보여요\. 그래도 아래 ① 외부 재료는 꼭 확인하세요\./g, "Nothing stands out. Still, check outside factors below."],
    [/5·20·60일선이 정배열이라 중단기 추세 구조는 양호합니다\./g, "The 5, 20 and 60-day averages are stacked upward, so the medium-term trend is healthy."],
    [/20일선 위는 유지하고 있어 단기 추세 지지는 아직 살아 있습니다\./g, "Price is holding above the 20-day average, so short-term support is intact."],
    [/20일선 아래라 단기 추세는 약합니다\. 지지 재확인이나 거래량 회복을 기다리는 편이 보수적입니다\./g, "Price is below the 20-day average, so the short-term trend is weak. Waiting for support or volume to return is the cautious choice."],
    [/가까운 20일 지지가 현재가 대비 약 ([\d.]+)% 아래라 손익 기준을 잡기 비교적 쉬운 편입니다./g, "The 20-day support is about $1% below the price, which makes it easier to set limits."],
    [/가까운 20일 지지까지 거리가 약 ([\d.]+)%라 진입 위치가 뜬 상태인지 확인할 필요가 있습니다./g, "The 20-day support is about $1% away, so check whether the price is stretched."],
    [/20일 저항이 약 ([\d.]+)% 위라 바로 위 매물대가 가깝습니다. 돌파 확인 여부가 중요합니다./g, "The 20-day resistance is only about $1% above. Watch whether it breaks through."],
    [/가까운 20일 저항까지 약 ([\d.]+)% 여유가 있습니다./g, "There is about $1% of room to the 20-day resistance."],
    [/최근 20일 고점 위에 있어 단기 저항을 이미 넘긴 상태일 수 있습니다\./g, "Price is above the 20-day high, so it may already have cleared short-term resistance."],
    [/거래량이 20일 평균의 ([\d.]+)배라 가격 움직임에 수급이 동반되고 있습니다./g, "Volume is $1x the 20-day average, so the move has trading behind it."],
    [/거래량이 평균의 ([\d.]+)배로 줄어 있습니다. 눌림·숨고르기라면 긍정적일 수 있지만 돌파 신호라면 확인이 더 필요합니다./g, "Volume has shrunk to $1x the average. Fine for a pullback, but a breakout needs more confirmation."],
    [/실적 영향권이라 매수등급 평가에서 제외했습니다\./g, "Inside the earnings window, so no buy grade is given."],
    [/지지·저항 가격은 위 표에서 참고하되, 신규 진입 판단은 실적 반응이 지난 뒤 다시 확인하세요\./g, "Use support and resistance as reference, and revisit a new entry after the earnings reaction."],
    [/현재 확인 신호:/g, "Current signals:"],
    [/(slab"> *)힘</g, "$1Strength<"],
    [/(slab"> *)상승 속도</g, "$1Momentum<"],
    [/(slab"> *)시장 관심</g, "$1Interest<"],
    [/(slab"> *)단기 상승 여력</g, "$1Short-term room<"],
    [/(slab"> *)가격 위치</g, "$1Price position<"],
    [/지표를 읽기 쉽게 옮긴 것 — 점수·순위와는 별개예요/g, "indicators in plain form, separate from scores and ranks"],
    [/기술 상태 </g, "Technical state <"],
    [/스토캐 /g, "Stoch "],
    [/평소의 ([\d.]+)배/g, "$1x usual"],
    [/볼린저 /g, "Bollinger "],
    [/정수리 부근/g, "Top of the head"],
    [/눈 부근/g, "Eye level"],
    [/가슴 부근/g, "Chest level"],
    [/무릎 부근/g, "Knee level"],
    [/발목 부근/g, "Ankle level"],
    [/발끝 부근/g, "Toe level"],
    [/52주 고가 바로 아래 · 52주 고가 대비/g, "just under the 52-week high ·"],
    [/고점권 · 52주 고가 대비/g, "near the high · vs 52-week high"],
    [/중간권 · 52주 고가 대비/g, "middle · vs 52-week high"],
    [/중간 이하 · 52주 고가 대비/g, "lower half · vs 52-week high"],
    [/저점권 · 52주 고가 대비/g, "low area · vs 52-week high"],
    [/바닥권 · 52주 고가 대비/g, "bottom area · vs 52-week high"],
    [/<b>저항<\/b>\(20일 고점\) <span class="hl">첫 돌파<\/span> → <span class="hl">일부 익절<\/span> 검토 자리/g, "<b>Resistance</b> (20-day high) <span class=\"hl\">first breakout</span> → consider <span class=\"hl\">partial profit</span>"],
    [/<b>지지<\/b>\(20일 저점\) <span class="hl">첫 이탈<\/span> → 분할이 아니라 <span class="hl">청산\(손절\)<\/span> 신호/g, "<b>Support</b> (20-day low) <span class=\"hl\">first break</span> → a signal to <span class=\"hl\">exit (stop)</span>, not to scale in"],
    [/<b>여러 번 두드린 저항<\/b>을 넘었다면 → 밀어붙이기보다 <span class="hl">일부 익절<\/span> 쪽/g, "If it clears <b>resistance tested several times</b> → lean to <span class=\"hl\">partial profit</span>"],
    [/실측: 2번\+ 두드림 뒤 매수신호 \+3일 (.+?)\((\d+)건\) vs 처음~1번 ([\d.]+)%\((\d+)건\) — 평균수익 ([+\-\d.]+)%/g, "Measured: Buy signal +3d after 2+ tests $1 ($2 cases) vs 0–1 test $3% ($4 cases); average return $5%"],
    [/1년 최고가보다 <b>(\d+)% 아래<\/b> · 1년 최저가보다 <b>(\d+)% 위<\/b>/g, "<b>$1% below</b> the 1-year high · <b>$2% above</b> the 1-year low"],
    [/<b>52주 신고가 근처<\/b>\(1년 중 가장 비싼 가격 −1% 안\)/g, "<b>Near the 52-week high</b> (within 1%)"],
    [/<b>52주 신저가 근처<\/b>\(1년 중 가장 싼 가격 \+1% 안\)/g, "<b>Near the 52-week low</b> (within 1%)"],
    [/(tkrec-h">)(.+?) 개별 예측 적중률/g, "$1Hit record of $2"],
    [/(미국|한국) 적중률 순위 <b>(공동 )?(\d+)위<\/b> \/ (\d+)종목/g, (m, l, t, r, n) => `${l === "한국" ? "Korea" : "US"} hit-rank <b>${t ? "tied " : ""}#${r}</b> / ${n} stocks`],
    [/개별 예측 적중률 <b>공동 /g, "Hit-rank <b>tied "],
    [/개별 예측 적중률/g, "Hit-rank"],
    [/<b>(tied )?(\d+)위<\/b> \/ (\d+)종목/g, "<b>$1#$2</b> / $3 stocks"],
    [/최고 (매수신호|기회신호|정밀신호) \+(\d)일/g, "best: $1 +$2d"],
    [/이 종목에 <b>그 신호가 뜬 날<\/b>만 모은 성적이에요\.\s*위: (?:이길 확률|오른 비율) · 가운데: 평균수익(?:\(거래 비용을 뺀 값\))? · 아래: 표본 수\./g, m => `Only the days <b>this signal appeared</b> on this stock. Top: hit rate · middle: average return${/비용/.test(m) ? " after costs" : ""} · bottom: cases.`],
    [/전체 승률과 다를 수 있습니다\. <b>전체가 좋아도 이 종목은 다를 수 있어요\.<\/b>/g, "It can differ from the overall rate. <b>A good overall rate does not carry over to this stock.</b>"],
    [/표본 부족은 색으로 구분해요 — (<b[^>]*>)2건 이하 빨강<\/b>, 3~4건 회색\. 한두 건은 한 번만 뒤집혀도 0%↔100%를 오가니 숫자보다 색을 먼저 보세요\./g, "Small samples are colored: $12 or fewer red</b>, 3–4 grey. One result can swing them from 0% to 100%, so check the color first."],
    [/이 표는 <b>백테스트<\/b>입니다 —\s*지금 산식을 과거에 소급 적용한 결과지 그날 실제로 뜬 신호가 아니에요\.\s*관심종목을 지금 시점에서 골랐으니 <b>성적이 위로 부풀려져 있습니다\.<\/b>/g, "This table is a <b>backtest</b>: today's formula applied to the past, not signals that really appeared. The watchlist was picked today, so <b>results are biased upward.</b>"],
    [/시장 국면·항복 바닥·실적발표 영향권은 원장과 똑같이 뺐지만, 생존 편향은 남습니다\./g, "Market-phase, capitulation and earnings days are excluded as in the ledger, but survivorship bias remains."],
    [/실적발표 영향권도 빼지 못했습니다\./g, "Earnings days could not be excluded."],
    [/위 검증표\(원장 (\d+)거래일\)와 직접 비교하지 마세요\./g, "Do not compare it directly with the $1-day ledger table."],
    [/(매수신호)/g, "Buy signal"],
    [/(기회신호)/g, "Opportunity signal"],
    [/(정밀신호)/g, "Precision signal"],
    [/전날 저가보다 낮게 시작했어요\./g, "Opened below the previous low."],
    [/전날 고가보다 높게 시작했어요\./g, "Opened above the previous high."],
    [/장중 고점에서 밀렸고/g, "Fell from the day's high,"],
    [/장중 고점에서 조금 밀렸지만/g, "Slipped from the day's high,"],
    [/시가가 그날 고가였고/g, "The open was the day's high,"],
    [/그날 고가로 마감했고/g, "Ended at the day's high,"],
    [/장중 저점에서 반등했지만/g, "Bounced from the day's low,"],
    [/장중 저점에서 반등해/g, "Bounced from the day's low,"],
    [/그날 저가 근처에서/g, "Near the day's low,"],
    [/시가가 그날 저가였고/g, "The open was the day's low,"],
    [/시가보다 크게 낮게 마감했어요\(평소보다 큰 움직임\)\./g, "closed well below the open (a bigger move than usual)."],
    [/시가보다 크게 높게 마감했어요\(평소보다 큰 움직임\)\./g, "closed well above the open (a bigger move than usual)."],
    [/시가보다 낮게 마감했어요\./g, "closed below the open."],
    [/시가보다 높게 마감했어요\./g, "closed above the open."],
    [/시가와 비슷하게 마감했어요\./g, "closed near the open."],
    [/BMO · 한국시간 당일 미국장 시작 전 \(서머 22:30 \/ 겨울 23:30 이전\)/g, "Before the US open (BMO)"],
    [/AMC · 한국시간 다음날 새벽 미국장 마감 후 \(서머 05:00 \/ 겨울 06:00 이후\)/g, "After the US close (AMC)"]
  ];
  const en = h => (K(0, 1) ? EN.reduce((q, r) => q.replace(r[0], r[1]), String(h == null ? "" : h)) : h);
  const topKey = x => (x ? ["gold", "strict", "multi", "strong"].find(k => x.on[k]) : null), recKey = x => (x ? ["strict", "multi", "strong"].find(k => x.on[k]) : null);

  /* ══ 2026-12-25 ══ 캔들 모양 · 교차 · 점검 항목 · 전환 그래프. 기존 판정과 기존 자료를 읽어 옮기기만 하고, 순위·등급·원장에는 쓰지 않는다. */
  /* 마지막 봉의 모양 — 이름은 candleLabel(), 좋고 나쁨은 기존 교과서 해석 색(CANDLE_LIGHT) 그대로. 적중률을 확인한 '캔들 신호'와는 다른 것이다 */
  const SHV = { "🔵": ["g", "좋음", "good"], "🟢": ["g", "좋음", "good"], "⚪": ["n", "보통", "neutral"], "🟠": ["y", "주의", "caution"], "🔴": ["r", "나쁨", "bad"] };
  const shape = s => { let c = null; try { c = candleLabel(s); } catch (e) {} return c ? { l: c.label, d: c.desc, v: SHV[c.light] || SHV["⚪"] } : null; };
  const shTx = c => `${N(c.l)}<span data-noi18n>${K("", " ")}(${K(c.v[1], c.v[2])})</span>`;
  const idOf = s => { const I = M.intraday(s); return I && I.day >= s.last_date ? I : null; };   /* 종가 기준일보다 지난 장중 자료는 오늘 조건으로 쓰지 않는다 */
  const idBusy = s => CU.idErr.get(s.ticker) === "…";
  /* 점검 항목 8개 — 좋으면 true, 아니면 false, 확인할 자료가 없으면 null, 이미 센 신호와 같은 신호면 "dup". 점수나 개수로 합치지 않는다 */
  function checks(s, x) {
    if (!x || s.earnings_hold) return null;
    const S = x.S, R = M.xRows(S), k = topKey(x), c = shape(s), I = idOf(s), rk = recKey(x) || "strong", h5 = ((M.recOf(s) || {})[rk] || {})[5];
    return [
      ["buy", "켜진 신호", "Signal", !!k],
      ["today", "오늘의 신호", "Today's signal", S.tUn ? null : R.up.length > 0],
      ["cs", "캔들 신호", "Candle signal", S.cUn ? null : S.cBull && R.dupC ? "dup" : !!S.cBull],
      ["shape", "캔들 모양", "Candle shape", c ? c.v[0] === "g" : null],
      ["ma", "20일선 위", "Above 20-day", has(s.price) && has(s.ma20) ? s.price > s.ma20 : null],
      ["risk", "위험 신호 없음", "No risk signal", !risks(s, x).some(q => q[0] === "r")],
      ["rec", "5일 적중률 55%↑", "5-day hit ≥55%", h5 && h5.n >= 15 && has(h5.rate) ? h5.rate >= 55 : null],
      ["id", "장중 신호 55%↑", "Intraday ≥55%", I && I.scanned ? !!I.sig : null]
    ];
  }
  const quick = (s, x) => { const c = shape(s); let m = ""; try { m = realMiniCandles(s, 5) || ""; } catch (e) {}
    return c ? `<div class="cu-q">${m}<p>${T("캔들 모양", "Candle shape")} <b>${shTx(c)}</b></p></div>` : ""; };
  const xl = x => { if (!x) return ""; const t = M.xLab(x.S); return `<p class="cu-xl" data-noi18n>${dot(t[0])}<b>${t[1]}</b>${t[2] ? `<span>${t[2]}</span>` : ""}</p>`; };
  const ckHtml = (s, x) => { const c = checks(s, x); if (!c) return "";
    return `<div class="cu-ck" data-noi18n><ul>${c.map(q => { const u = typeof q[3] !== "boolean"; return `<li class="${u ? "u" : q[3] ? "y" : "n"}"><i aria-hidden="true">${q[3] === "dup" ? "=" : u ? "?" : q[3] ? "✓" : "–"}</i><span>${K(q[1], q[2])}${u ? `<small>${q[3] === "dup" ? K("오늘의 신호와 같음", "same signal") : q[0] === "id" ? K("조회 전", "not loaded") : K("자료 부족", "no data")}</small>` : ""}</span></li>`; }).join("")}</ul></div>`; };
  /* 전환 그래프: 볼밴(일봉)은 이미 받은 자료, 장중 봉은 누를 때만 그 종목 하나를 조회한다 */
  const GX = [["bb", "볼밴", "Bollinger"], ["30", "30분봉", "30m"], ["15", "15분봉", "15m"], ["5", "5분봉", "5m"]], gx = s => CU.gx.get(s.ticker) || "bb";
  const gxHtml = s => `<div class="cu-gx"><div class="mu-tfb" role="group" aria-label="${E(K("그래프 종류", "Chart type"))}" data-noi18n>${GX.map(q => `<button type="button" data-cu-gx="${q[0]}" aria-pressed="${gx(s) === q[0]}" class="${gx(s) === q[0] ? "on" : ""}">${K(q[1], q[2])}</button>`).join("")}</div><div class="cu-gxb">${gxBody(s)}</div></div>`;
  function gxBody(s) {
    const g = gx(s), cap = h => `<p class="cu-gc" data-noi18n>${h}</p>`;
    if (g === "bb") { let v = ""; try { v = realChartSvg(s, false); } catch (e) {} if (!v) return un(K("일봉 자료가 아직 부족해요", "Not enough daily bars yet"));
      return `<div class="mu-daily"><button type="button" class="rc-big" data-rcbig="${E(s.ticker)}" title="${E(K("눌러서 크게", "Tap to enlarge"))}">${v.replace(/신호일/g, K("마지막 봉", "last bar"))}</button></div>${cap(`${K("최근 40일 · ", "Last 40 days · ")}${md(s.last_date)} ${K("종가", "close")}${has(s.bb_pos) ? K(` · 밴드 ${bbW(s.bb_pos)[0]} ${Math.round(s.bb_pos)}%`, ` · ${bbW(s.bb_pos)[1]} band ${Math.round(s.bb_pos)}%`) : ""}`)}${chartWon(s)}`; }
    const I = M.intraday(s), er = CU.idErr.get(s.ticker);
    if (!I) { if (er && er !== "…") return un(K("장중 자료를 받지 못했어요", "Could not load intraday data")) + `<button type="button" class="mu-btn" data-cu-gx="${g}" data-re="1">${T("다시 조회", "Try again")}</button>`; idLoad(s); return un(K("장중 자료를 불러오는 중이에요", "Loading intraday data…")); }
    if (!(I.tf && I.tf[g] && I.tf[g].length)) return un(K("이 봉으로 그릴 자료가 아직 없어요", "No bars for this interval yet"));
    return `<div class="cu-idc" data-tf="${g}"></div>${cap(`${md(I.day)} · ${M.vwS(I)}${I.sig ? ` · ${K("55% 이상 신호 ", "signal ≥55% ")}${E(I.sig.at || "")}` : I.scanned ? K(" · 55% 이상 신호 없음", " · no signal ≥55%") : ""}`)}`;
  }
  /* 장중 자료를 받은 뒤 그 종목의 그래프·점검 항목·총평만 다시 그린다 */
  function refresh(s) {
    const a = CU.open && [].find.call(page.querySelectorAll(".cu-s"), q => q.dataset.t === s.ticker), x = row(s); if (!a) return;
    const q = a.querySelector(".cu-q"), c = a.querySelector(".cu-ck"), g = a.querySelector(".cu-gxb"); if (q) q.outerHTML = quick(s, x) || "<div class=\"cu-q\"></div>"; if (c) c.outerHTML = ckHtml(s, x);
    if (g && gx(s) !== "bb") { g.innerHTML = gxBody(s); draw(a); }
  }

  /* ── 위험 한 줄: 기존 주의 뱃지 · 오늘의 위험 신호 · 고점 위험 · 실적 보류에서 이름만 모은다(최대 2개) ── */
  function risks(s, x) {
    const a = [], add = (c, h) => { if (!a.some(q => q[1] === h)) a.push([c, h]); };
    if (s.earnings_hold) add("y", T("실적 발표 영향으로 등급 보류", "Grade on hold for earnings"));
    try { peakRiskBadges(s).forEach(b => add("r", N(String(b.text).replace(/^\S+\s/, "").replace(/ \(.+$/, "")))); } catch (e) {}
    if (x && M.xState(x.S) === "clash") add("r", T("오늘의 신호와 캔들 신호 방향이 달라요", "Today's and candle signals conflict"));
    if (x) M.xRows(x.S).dn.forEach(q => add(q.kind === "caution" ? "y" : "r", N(clean(q.name))));
    if (x && x.S.cRisk && x.S.pw) add("r", N(M.pwName(x.S.pw)));
    try { if (s.sig) s.sig.tags.forEach(t => { const k = badgeKey(t.t); if (["⚠ 과열", "⚠ 추격주의", "🚨 추세 이탈", "🔥 과열 분할익절", "📉 역배열 하락", "📉 약세"].includes(k)) add("y", N(k.replace(/^\S+\s/, ""))); }); } catch (e) {}
    return a;
  }
  /* ── 접힌 카드의 승률 한 줄: 그 종목·그 신호의 기존 기록 네 칸. 없으면 없다고 쓴다 ── */
  function recLine(s, x) {
    const k = recKey(x), R = M.recOf(s), r = k && R && R[k];
    if (r && r.signals && M.HZ.some(h => r[h] && r[h].n && has(r[h].rate))) {
      const o = x.on[k], e = o.known ? o.from : null;
      return `<div class="cu-r${r.signals < 15 ? " few" : ""}" data-noi18n><p>${x.on.gold ? K("신호 뒤 오른 비율", "% up after a signal") : K(`${L(k)} 뒤 오른 비율`, `% up after ${L(k)}`)}<span>${x.on.gold ? K(`바탕 신호(${L(k)}) `, `base signal (${L(k)}) `) : ""}${r.signals}${K("건", " cases")}${few(r.signals)}</span></p><ul>${M.HZ.map(h => { const q = r[h], ok = q && q.n && has(q.rate); return `<li class="${e === h ? "now" : ""}"><em>${h}${K("일", "d")}${e === h ? K(" · 지금", " · now") : ""}</em><b>${ok ? q.rate + "%" : "–"}</b></li>`; }).join("")}</ul></div>`;
    }
    const b = !k && (typeof hitBestOf === "function" ? hitBestOf(s) : hitRankOf(s));
    if (b) return `<p class="cu-rl${b.n < 15 ? " few" : ""}" data-noi18n>${K("과거 최고 기록 ", "Best past record ")}<b>${en(N(b.kindLabel))}</b> · ${b.h}${K("일", "d")} <b>${b.rate}%</b> · ${b.n}${K("건", " cases")}${few(b.n)}</p>`;
    return `<p class="cu-rl" data-noi18n>${k ? K(`이 종목의 ${L(k)} 과거 기록은 아직 없어요`, `No past record of ${L(k)} yet`) : K("이 종목의 신호 기록은 아직 없어요", "No signal record for this stock yet")}</p>`;
  }
  function sigLine(s, x) {
    if (s._benchmark) return T("지수라서 종목 신호는 만들지 않아요", "Index — no stock signals");
    const k = topKey(x); if (!k) return T("최근 3거래일 안에 켜진 신호가 없어요", "No signal in the last 3 trading days");
    return `${dot(k === "gold" ? "gd" : "k-" + k)}<b class="${k === "gold" ? "gd" : ""}" data-noi18n>${L(k)}</b><span data-noi18n>${M.onStr(x.on[k], k === "gold")}</span>`;
  }
  function card(s) {
    const x = row(s), on = CU.tk === s.ticker, rk = risks(s, x), g = x && x.on.gold; let pr = "";
    try { pr = `<b>${fmtPrice(s)}</b>${wonH(s, s.price)}<small class="${chgCls(s.change_1d)}">${fmtChg(s.change_1d)}</small>`; } catch (e) {}
    return `<article class="cu-s${on ? " on" : ""}" data-t="${E(s.ticker)}"><div class="cu-hd"><button type="button" class="cu-h" data-cu-t="${E(s.ticker)}" aria-expanded="${on}">
        <span class="nm"><b><span>${E(s.name || s.ticker)}</span>${g ? SPK(15) : ""}</b><small data-noi18n>${E(s.ticker)}</small></span><span class="pr" data-noi18n>${pr}</span>${chev}</button>
        ${CU.edit ? `<button type="button" class="cu-x" data-cu-rm="${E(s.ticker)}" aria-label="${E(K("장바구니에서 빼기", "Remove from cart"))}">✕</button>` : ""}</div>
      <p class="cu-sg">${sigLine(s, x)}</p>${xl(x)}${quick(s, x)}${s._benchmark ? "" : recLine(s, x)}
      ${rk.length ? `<p class="cu-rk">${rk.slice(0, 2).map(q => `<span>${dot(q[0])}${q[1]}</span>`).join("")}${rk.length > 2 ? `<span data-noi18n>+${rk.length - 2}</span>` : ""}</p>` : ""}
      ${on ? `${gxHtml(s)}${ckHtml(s, x)}<div class="cu-m">${menus(s, x)}</div>${s._benchmark ? "" : `<button type="button" class="cu-go" data-cu-goto="${E(s.ticker)}">${T("전체순위에서 이 종목 카드 보기", "Open this stock's card in Ranking")}</button>`}` : ""}</article>`;
  }

  /* ══ 2단계: 분석 메뉴 — 제목과 한 줄 요약만. 하나만 열리고, 열 때만 그린다 ══ */
  const MN = [
    ["sig", "시그널 분석", "Signals", (s, x) => { if (!x) return T("지수는 해당 없음", "Not applicable to an index"); const k = topKey(x), z = M.xLab(x.S); return (k ? T(`${L(k)} ${M.onStr(x.on[k], k === "gold")}`, `${L(k)} ${M.onStr(x.on[k], k === "gold")}`) : T("최근 3거래일 신호 없음", "No signal in 3 days")) + T(` · ${z[1]}`, ` · ${z[1]}`); }],
    ["rec", "이 종목의 신호 성적", "Past results", (s, x) => { const h = hitRankOf(s) || hitBestOf(s); return h ? N(h.kindLabel) + T(` ${h.h}거래일 ${h.rate}% · ${h.n}건${few(h.n)}`, ` ${h.h}d ${h.rate}% · ${h.n} cases${few(h.n)}`) : M.recOf(s) ? T("표본이 적어요", "Few cases") : T("기록 없음", "No record"); }],
    ["eco", "테마와 옵션·경제", "Theme, options & economy", s => { const f = flow(s); return N(s.category || "–") + (f != null ? T(` 테마 ${sg(f)}`, ` theme ${sg(f)}`) : ""); }],
    ["ern", "실적 일정", "Earnings", s => ernSum(s)],
    ["lv", "지지·저항", "Support & resistance", s => { const V = lv(s); return T(`지지 ${V.f(V.sup1)} · 저항 ${V.f(V.res1)}`, `Support ${V.f(V.sup1)} · resistance ${V.f(V.res1)}`); }],
    ["id", "장중 신호·VWAP", "Intraday & VWAP", s => { const I = M.intraday(s); if (!I) return T("눌러서 조회해요", "Tap to load"); return I.sig ? T(`적중률 ${(+I.sig.hit).toFixed(1)}% · ${M.vwS(I)}`, `Hit rate ${(+I.sig.hit).toFixed(1)}% · ${M.vwS(I)}`) : T(`${I.scanned ? "55% 이상 신호 없음" : "신호 확인 전"} · ${M.vwS(I)}`, `${I.scanned ? "No signal ≥55%" : "Signal not checked"} · ${M.vwS(I)}`); }],
    ["day", "일봉·볼린저밴드", "Daily candles & bands", s => { const c = shape(s); return (c ? shTx(c) : T("봉 정보 없음", "No candle data")) + (has(s.bb_pos) ? T(` · 밴드 ${bbW(s.bb_pos)[0]}(${Math.round(s.bb_pos)}%)`, ` · ${bbW(s.bb_pos)[1]} band area (${Math.round(s.bb_pos)}%)`) : ""); }],
    ["tech", "기술 상태와 위험 점검", "Technicals & risk", (s, x) => { const n = risks(s, x).length, up = has(s.price) && has(s.ma20) && s.price > s.ma20; return T(`20일선 ${up ? "위" : "아래"} · 거래량 평소의 ${has(s.vol_ratio) ? r1(s.vol_ratio) + "배" : "–"}${n ? ` · 주의 ${n}개` : ""}`, `${up ? "Above" : "Below"} the 20-day line · volume ${has(s.vol_ratio) ? r1(s.vol_ratio) + "x" : "–"}${n ? ` · ${n} caution${n > 1 ? "s" : ""}` : ""}`); }],
    ["plan", "모의 매매 계획", "Trade plan", s => { const c = calc(s); return c.rr != null ? T(`손익비 ${c.rr.toFixed(2)} · 목표 ${sg(c.up)} · 손절 ${sg(c.dn)}`, `Reward/risk ${c.rr.toFixed(2)} · target ${sg(c.up)} · stop ${sg(c.dn)}`) : T("가격을 직접 넣어 계산해요", "Enter your own prices"); }]
  ];
  const bbW = v => (v >= 100 ? ["위로 벗어남", "above the"] : v >= 80 ? ["상단 부근", "upper"] : v <= 0 ? ["아래로 벗어남", "below the"] : v <= 20 ? ["하단 부근", "lower"] : ["가운데", "middle"]);
  const menus = (s, x) => MN.map(m => { const on = CU.menu === m[0]; let sm = ""; try { sm = m[3](s, x); } catch (e) { sm = T("확인 전", "pending"); }
    return `<section class="cu-i${on ? " on" : ""}" data-k="${m[0]}"><button type="button" class="cu-ih" data-cu-m="${m[0]}" aria-expanded="${on}"><span><b>${T(m[1], m[2])}</b><small>${sm}</small></span>${chev}</button>${on ? `<div class="cu-b">${body(m[0], s, x)}</div>` : ""}</section>`; }).join("");
  function body(k, s, x) { try { return BD[k](s, x) || un(K("자료 없음", "No data")); } catch (e) { if (window.console) console.error("cart-ui", k, e); return un(K("지금은 표시하지 못했어요", "Could not show this right now")); } }
  const flow = s => { try { const q = sectorStats(visible()).find(o => o.name === s.category); return q && has(q.avg) ? q.avg : null; } catch (e) { return null; } };
  function ernSum(s) {
    const e = s.earnings || {}, d = earnDaysLeft(s);
    if (s.earnings_hold) return T("실적 영향 거래일 · 등급 보류", "Earnings window · grade on hold");
    return e.date ? (d != null ? T(`발표 예정 ${md(e.date)} · ${d}일 뒤`, `Due ${md(e.date)} · in ${d} days`) : T(`최근 발표 ${md(e.date)}`, `Last report ${md(e.date)}`)) : T("확인된 일정 없음", "No confirmed date");
  }

  const BD = {
    sig(s, x) {
      if (!x) return un(K("지수는 종목 신호를 만들지 않아요. 시장 흐름만 참고하세요.", "Stock signals are not made for an index."));
      const had = M.MU.b1.has(s.ticker); M.MU.b1.add(s.ticker); let h = ""; try { h = M.xBlk(x, x.S); } finally { if (!had) M.MU.b1.delete(s.ticker); }
      const by = {}; (x.C.items || []).forEach(q => (by[q.kind] = by[q.kind] || []).push(q));
      const list = SB_ORDER.filter(k => by[k]).map(k => sbRowHtml(by[k])).join(""), w = en(noEmo(cart52wText(s)));
      return `${M.tlHtml(x)}${h}${list ? `${G(T("신호별 과거 성적과 실제 사례", "Past results and real cases by signal"))}<div class="cu-sb">${list}</div>` : ""}${w ? `${G(T("52주 위치", "52-week position"))}<p class="cu-p">${w}</p>` : ""}`;
    },
    rec(s, x) {
      const R = M.recOf(s), ks = ["strong", "strict", "multi"].filter(k => R && R[k] && R[k].signals), h = hitRankOf(s);
      if (s._benchmark) return `<div class="cu-old">${en(noEmo(tickerRecordTable(s, false)))}</div>`;
      if (!ks.length) return un(K("이 종목은 아직 신호 기록이 없어요. 전체 종목의 적중률은 이 종목의 성적이 아니라서 대신 쓰지 않아요.", "No signal record for this stock yet. All-stock hit rates are not shown in its place.")) + uniLine(s);
      const k = recKey(x) && ks.includes(recKey(x)) ? recKey(x) : ks[0], r = R[k];
      return `${G(T(`${L(k)} 뒤 오른 비율`, `% that rose after ${L(k)}`), `${r.signals}${K("건", " cases")}${few(r.signals)}`)}<div class="cu-g" data-g="rec" data-k="${k}"></div>
        ${G(T("신호별 전체 기록", "All signals"))}${x ? M.recGrid(x) : ""}${h ? `<p class="mu-line" data-noi18n>${K(`${h.land ? h.land + " 종목 가운데" : "신호가 뜬 종목들 가운데"} ${h.land ? "매수신호 5거래일 " : ""}적중률 ${h.tied ? "공동 " : ""}${h.rank}위 / ${h.total}종목`, `${h.land ? (h.land === "한국" ? "Korea hit-rank " : "US hit-rank ") : "Hit-rank "}${h.tied ? "tied " : ""}#${h.rank} of ${h.total}${h.land ? " (Buy signal, 5 days)" : ""}`)}</p>` : ""}${uniLine(s)}<details class="cu-d"><summary>${T("기존 상세 표 보기", "Show the original table")}${chev}</summary><div class="cu-old">${en(noEmo(tickerRecordTable(s, false)))}</div></details>`;
    },
    eco(s) {
      const f = flow(s), peers = allStocks().filter(q => q.category === s.category && q.ticker !== s.ticker);
      const top = `${G(T("테마", "Theme"))}<div class="cu-kv"><div><span>${T("분류", "Group")}</span><b>${N(s.category || "–")}</b></div><div><span>${T("당일 평균 등락", "Average that day")}</span><b class="${f == null ? "" : f >= 0 ? "up" : "down"}" data-noi18n>${f == null ? "–" : sg(f)}</b></div><div><span>${T("같은 테마", "Same theme")}</span><b data-noi18n>${peers.length}${K("종목", "")}</b></div></div>`;
      if (CU.ecoTry === "fail") return top + envBox(s) + un(K("옵션·경제 자료를 불러오지 못했어요", "Could not load options & macro data"));
      if (!CU.eco || !CU.cross) { ecoLoad(); return top + un(K("옵션·경제 순위를 불러오는 중이에요", "Loading rankings…")); }
      const Q = links(s); if (!Q.length) return top + envBox(s) + un(K("이 종목의 테마는 옵션·경제 순위에 연결된 항목이 없어요. 비슷한 테마로 대신 잇지 않아요.", "This stock's theme has no entry in the options & macro rankings; no similar theme is substituted."));
      return top + envBox(s) + Q.map(q => ecoTheme(q)).join("") + `<button type="button" class="mu-go" data-cu-econ data-noi18n>${K("옵션·경제에서 자세히 보기", "See details in Options·Macro")}</button>`;
    },
    ern(s) {
      const e = s.earnings || {}, d = earnDaysLeft(s), n = earnDownStreak(s), kr = M.isKr(s);
      const a = e.date ? `<div class="cu-kv"><div><span>${d != null ? T("발표 예정일", "Report date") : T("최근 발표일", "Last report")}</span><b data-noi18n>${E(e.date)}</b></div><div><span>${T("남은 날", "Days left")}</span><b data-noi18n>${d == null ? "–" : d + K("일", "")}</b></div><div><span>${T("발표 시각", "Timing")}</span><b>${N(earningTimingKst(e).split(" · ")[0])}</b></div></div><p class="mu-line">${en(N(earningTimingKst(e)))}</p>` : un(kr ? K("국장 종목은 아직 실적 일정을 모으지 않아요.", "Earnings dates are not collected for Korean stocks yet.") : K("확인된 실적 일정이 없어요.", "No confirmed earnings date."));
      return `${s.earnings_hold ? `<p class="cu-p">${dot("y")}${N(s.earnings_hold_reason || "실적 이벤트 영향권 — 기술등급 보류")}</p>` : ""}${a}${d != null && d <= 14 && n ? `<p class="cu-p">${T(`발표를 앞두고 ${n}일 연속 음봉이에요.`, `${n} down days in a row before the report.`)} <button type="button" class="lk" data-earnstreak="${E(s.ticker)}">${T("과거 같은 자리의 성적", "Past results")}</button></p>` : ""}
        <p class="mu-line" data-noi18n>${K(`가격 자료 기준일 ${md(s.last_date)}. 매출·영업이익·EPS는 이 사이트가 아직 모으지 않는 자료라서 표시하지 않아요.`, `Price data as of ${md(s.last_date)}. Revenue, operating profit and EPS are not collected by this site, so they are not shown.`)}</p>`;
    },
    lv(s) {
      const V = lv(s), rs = same(V.res1, V.res2), ss = same(V.sup1, V.sup2), t = [["res2", "60일 고점", "60-day high", "r"], ["res1", "20일 고점", "20-day high", "r"], ["cur", "현재가", "Price", "c"], ["sup1", "20일 저점", "20-day low", "b"], ["sup2", "60일 저점", "60-day low", "b"]].filter(q => !(rs && q[0] === "res2") && !(ss && q[0] === "sup2")).map(q => (rs && q[0] === "res1" ? ["res1", "20·60일 고점", "20/60-day high", "r"] : ss && q[0] === "sup1" ? ["sup1", "20·60일 저점", "20/60-day low", "b"] : q)).map(q => { const v = q[0] === "cur" ? s.price : V[q[0]]; return v == null ? "" : `<tr><td><i class="ln ${q[3]}"></i>${K(q[1], q[2])}</td><td><b>${V.h(v)}</b></td><td>${q[0] === "cur" ? "" : sg(V.gap(v))}</td></tr>`; }).join("");
      return `<div class="cu-g tall" data-g="lv"></div><table class="cu-t" data-noi18n>${t}</table><p class="mu-line" data-noi18n>${K("지지는 최근 20·60거래일의 저점, 저항은 그 기간의 고점이에요. 저항이 없으면 이미 그 고점을 넘어선 상태예요.", "Support = 20/60-day lows; resistance = 20/60-day highs. No resistance means the price is already above it.")}${isUsd(s) ? " " + fxNote(s.last_date) : ""}</p>
        <div class="cu-old cu-tip">${tipHtml(s)}</div>`;
    },
    id(s, x) {
      const I = M.intraday(s), er = CU.idErr.get(s.ticker);
      if (!I) { if (er && er !== "…") return un(K("장중 자료를 받지 못했어요 — " + E(er), "Could not load intraday data — please try again later")) + `<button type="button" class="mu-btn" data-cu-id>${T("다시 조회", "Try again")}</button>`; idLoad(s); return un(K("장중 자료를 불러오는 중이에요", "Loading intraday data…")); }
      const old = I.day < s.last_date, g = I.sig;
      return `<div class="mu-kv" data-noi18n><div><span>${K("마지막 장중 신호", "Last signal")}</span>${g ? `<b>${(+g.hit).toFixed(1)}%</b><small>${N(g.nm)}${g.n ? ` · ${g.n}${K("건", " cases")}` : ""} · ${E(g.at || "")}</small>` : `<b class="un">${I.scanned ? K("55% 이상 없음", "none ≥55%") : K("확인 전", "pending")}</b>`}</div><div><span>${K("신호가", "Signal price")}</span>${I.px != null ? `<b>${E(M.px(s, I.px))}</b>` : `<b class="un">–</b>`}</div><div><span>${K("현재가", "Price")}</span>${I.last ? `<b>${E(M.px(s, I.last.c))}</b><small>${M.vwS(I)}</small>` : `<b class="un">–</b>`}</div></div>
        ${(F4 => (F4 ? `<ul class="cu-l" data-noi18n>${F4.q.map(z => `<li>${dot(z[3])}<b>${E(z[1])}</b> ${E(z[2])}</li>`).join("")}</ul>` : ""))(M.idFlow(s, I))}
        ${x && M.idMain(x, I) ? `<p class="cu-p">${dot("b")}${T("최근 3거래일 신호 · 오늘 상승 신호 · 장중 적중률 55% 이상이 모두 맞았어요.", "Signal within 3 days, today's up signal and an intraday hit rate of 55%+ all line up.")}</p>` : ""}
        <p class="mu-line" data-noi18n>${md(I.day)} ${I.open ? K("장중 · 지금까지의 값이에요", "session in progress") : K("장 마감 뒤 확정된 값이에요", "confirmed after close")}${old ? K(` · 종가 기준일(${md(s.last_date)})보다 지난 자료예요`, ` · older than the closing data (${md(s.last_date)})`) : ""}${g ? K(" · 적중률은 전체 종목 검증값이고 이 종목의 확률이 아니에요", " · the hit rate is an all-stock figure, not this stock's probability") : ""}</p>
        ${M.chartBox(s, I)}<p class="cart-id cu-p" data-cartid="${E(String(s.ticker).toUpperCase())}" data-cartday="${E(s.last_date || "")}">⏱ 장중 5분 재돌파(${E(idMDsafe(s.last_date))}) <span class="lv2">참고</span>: ⏳ 확인 중…</p>`;
    },
    day(s) {
      let c = null; try { c = candleLabel(s); } catch (e) {}
      const b = realChartBlock(s).replace('<details class="sb-sec2">', '<details class="sb-sec2" open>').replace(/신호일/g, K("마지막 봉", "last bar"));   /* 여기서는 화살표가 신호가 아니라 마지막 봉 자리다 */
      return `${c ? `<p class="cu-p"><b>${shTx(shape(s))}</b> ${en(N(c.desc))}</p><p class="mu-line">${T("좋음·주의는 모양의 교과서 해석이에요. 적중률을 확인한 ‘캔들 신호’와는 달라요.", "Good/caution is the textbook reading of the shape, not a validated candle signal.")}</p>` : ""}<div class="mu-daily">${b}</div>${has(s.bb_pos) ? `<div class="cu-bb" data-noi18n><i style="left:${clamp(s.bb_pos, 0, 100)}%"></i></div><p class="cu-bl" data-noi18n><span>${K("하단", "Lower")}</span><span>${K("밴드 안 위치 ", "Position ")}${r1(s.bb_pos)}%</span><span>${K("상단", "Upper")}</span></p>` : ""}<p class="mu-line" data-noi18n>${md(s.last_date)} ${K("종가까지 확정된 일봉이에요. 장중 가격은 섞지 않아요.", "confirmed daily bars; intraday prices are not mixed in.")}</p>`;
    },
    tech(s, x) {
      const rk = risks(s, x), ex = []; [() => mtfHtml(mtfMatch(s), true), () => trimBoostHtml(trimBoostMatch(s), true), () => cautionAuxHtml(cautionAuxMatch(s))].forEach(f => { try { const h = f(); if (h) ex.push(h); } catch (e) {} });
      const nt = s._benchmark ? [] : cartStockNotes(s).map(en);
      return `${rk.length ? `${G(T("주의할 점", "Cautions"))}<ul class="cu-l">${rk.map(q => `<li>${dot(q[0])}${q[1]}</li>`).join("")}</ul>` : ""}${nt.length ? `${G(T("종목별 체크", "Checklist"))}<ul class="cu-l t">${nt.map(q => `<li>${q}</li>`).join("")}</ul>` : ""}<div class="cu-old">${en(noEmo(techStars(s)))}</div>${riskNoticeHtml(s)}${ex.length ? `${G(T("추가 위험 연구 후보", "Further risk research"))}<div class="cu-old">${ex.join("")}</div>` : ""}`;
    },
    plan(s) {
      const p = CU.plan.get(s.ticker) || {}, V = lv(s), f = (k, ko, en, chips) => `<label class="cu-f"><span data-noi18n>${K(ko, en)}</span><input inputmode="decimal" autocomplete="off" data-cu-p="${k}" value="${E(p[k] == null ? "" : p[k])}" placeholder="${k === "q" ? "0" : E(K("직접 입력", "Your price"))}">${chips.map(c => (c[1] == null ? "" : `<button type="button" data-cu-fill="${k}" data-v="${c[1]}" data-noi18n>${c[0]}</button>`)).join("")}</label>`;
      return `<p class="cu-p" data-noi18n>${K("이 사이트는 추천 진입가·손절가·목표가를 만들지 않아요. 아래는 직접 넣은 가격으로만 계산해요.", "This site does not produce recommended entry, stop or target prices. The numbers below use only what you enter.")}</p>
        <div class="cu-fs">${f("e", "진입가(지정가)", "Entry (limit)", [[K("현재가", "Price"), s.price]])}${f("t", "목표 익절가", "Target", [[K("20일 고점", "20d high"), V.res1], [K("60일 고점", "60d high"), V.res2 !== V.res1 ? V.res2 : null]])}${f("x", "손절가", "Stop", [[K("20일 저점", "20d low"), V.sup1], [K("60일 저점", "60d low"), V.sup2 !== V.sup1 ? V.sup2 : null]])}${f("q", "수량", "Shares", [])}</div>
        <div class="cu-out">${outHtml(s)}</div>${window.__LANG === "en" || !["USD", "KRW"].includes(s.currency) ? "" : `<div class="cu-po"><button type="button" data-cu-po>모의주문 해보기</button><button type="button" data-cu-pol>나의 모의주문 <span data-pocnt>${poCount()}</span>건</button></div>`}<div class="cu-g tall" data-g="plan"></div>
        <p class="mu-line" data-noi18n>${K("입력값은 이 화면을 닫을 때까지만 남고 저장하지 않아요. 수수료·세금·환율·슬리피지는 계산에 넣지 않았어요.", "Entries stay only until you leave the page and are not saved. Fees, taxes, FX and slippage are not included.")}${isUsd(s) ? " " + fxNote(s.last_date) : ""}</p>`;
    }
  };
  /* 기존 '언제 팔까 — 자리 참고' 문장을 그대로 꺼내 쓴다 */
  function tipHtml(s) { try { const d = M.mk("div", "", cartExitBlock([s])), t = d.querySelector(".exit-list"); return t ? en(noEmo(t.outerHTML).replace(/자주 이기지만 평균수익은 ([+\-\d.]+%)로 더 적음/, "평균수익 $1"))   /* 예전 고정 문구는 지금 숫자(52% < 60%)와 맞지 않아 숫자만 남긴다 */ + `<p class="mu-line">${T("가격 참고선이지 검증된 승률 규칙이 아니에요. 손절선은 직접 정하세요.", "Reference lines, not a validated rule. Set your own stop.")}</p>` : ""; } catch (e) { return ""; } }

  /* ── 옵션·경제: 기존 순위 파일 두 개를 이 메뉴를 열 때 한 번만 받는다 ── */
  function ecoLoad() {
    if (window.__envKit) window.__envKit.load(); if (CU.ecoTry) return; CU.ecoTry = 1;
    const get = n => [LV + "backtest/" + n, "backtest/" + n].reduce((q, u) => q.catch(() => fetch(u, { cache: "no-cache" }).then(r => { if (!r.ok) throw 0; return r.json(); })), Promise.reject());
    Promise.all([M.MU.eco ? Promise.resolve(M.MU.eco) : get("econ_dash.json"), get("cross_analysis.json")]).then(a => { const z = v => (window.__envKit ? window.__envKit.cleanAll(v) : v); CU.eco = z(a[0]); CU.cross = z(a[1]); }).catch(() => { CU.ecoTry = "fail"; }).then(() => (window.afterPress || (f => f()))(() => { repaintBody("eco"); repaintEnd(); document.dispatchEvent(new Event("cu-eco")); }));
  }
  document.addEventListener("ss-dash", () => { if (CU.eco) CU.ecoTry = 0; });   // 새 요약이 나왔으면 다음에 열 때 다시 받는다(hint-ui.js)
  document.addEventListener("te-env", () => { repaintBody("eco"); repaintEnd(); document.dispatchEvent(new Event("cu-eco")); });
  /* 테마 경제 환경: 개선·평소 수준·악화·자료 부족과 평소와 달라진 원인만. 관측 표시라 순위·신호에는 쓰지 않는다 */
  function envBox(s) {
    const V = window.__envKit; if (!V) return ""; const hd = n => G(T("테마 경제 환경", "Economic backdrop"), n || "");
    if (!V.get()) { V.load(); return hd() + un(V.state() === "fail" ? K("공식 통계 자료를 불러오지 못했어요", "Could not load the official data") : K("공식 통계 자료를 불러오는 중이에요", "Loading official data…")); }
    const L = CU.cross ? links(s) : [], R = V.of(s, L); if (!R.length) return hd() + un(E(V.pick(s, L).t));
    return R.map(e => { const c = V.causes(e, 4); return hd(E(V.name(e))) + `<p class="cu-p" data-noi18n><b>${V.word(e.st)}</b>${e.st === "na" ? ` ${E(V.why(e))}` : c.length ? "" : ` ${K("평소와 다른 지표가 없어요", "No indicator is unusual")}`}</p>${c.length ? `<ul class="cu-l" data-noi18n>${c.map(q => `<li>${dot(q.d > 0 ? "b" : "y")}<b>${E(q.name)}</b> ${E(q.val)}, ${E(q.lv)}${q.when ? ` (${E(q.when)})` : ""}</li>`).join("")}</ul>` : ""}`; }).join("") + `<p class="mu-line" data-noi18n>${K("파란 점은 산업에 좋은 쪽, 노란 점은 나쁜 쪽이에요. 최근 5년 평소와 견준 공식 통계이고 주가 예측이 아니에요.", "Blue dots are good for the industry, yellow dots are bad. Official data compared with its usual 5-year range, not a price forecast.")}</p>`;
  }
  /* 종목 → 테마: ① 그 테마의 대표 종목으로 적힌 경우 ② 사이트 분류가 그 테마에 연결된 경우. 둘 다 아니면 잇지 않는다 */
  function links(s) {
    const o = [], X = CU.cross || {};
    (X.rows || []).forEach(r => { const rep = (r.rep || []).includes(s.ticker), cat = r.site_cat && r.site_cat === s.category; if (rep || cat) o.push({ key: r.key, name: r.name, why: rep ? "rep" : "cat", mk: "us" }); });
    ((X.kr || {}).rows || []).forEach(r => { if (M.isKr(s) && r.name === s.category) o.push({ key: "kr:" + r.name, name: r.name, why: "cat", mk: "kr" }); });
    return o.sort((a, b) => (a.why === b.why ? 0 : a.why === "rep" ? -1 : 1)).slice(0, 2);
  }
  /* 옵션·유동성·실물경제 순위가 위쪽 절반인지 아래쪽 절반인지 한 문장 — 기존 등급 칸을 그대로 읽는다 */
  function ecoSay(h, D) {
    const vs = h ? D.heat.cols.map(c => [c.lab, (h.cells[c.k] || {}).c]).filter(v => v[1] && v[1] !== "x") : [], up = vs.filter(v => v[1] === "s" || v[1] === "g").map(v => v[0]), dn = vs.filter(v => v[1] === "w" || v[1] === "m").map(v => v[0]);
    const say = !vs.length ? "" : up.length && dn.length ? N(up.join("·")) + T(up.length > 1 ? "은 위쪽 절반, " : "은 위쪽 절반, ", " in the upper half, ") + N(dn.join("·")) + T("은 아래쪽 절반이라 서로 엇갈려요.", " in the lower half — mixed.") : up.length ? T(`자료가 있는 ${vs.length}개 항목이 모두 위쪽 절반이에요.`, `All ${vs.length} available measures are in the upper half.`) : T(`자료가 있는 ${vs.length}개 항목이 모두 아래쪽 절반이에요.`, `All ${vs.length} available measures are in the lower half.`);
    return say;
  }
  function ecoTheme(q) {
    const D = CU.eco, h = ((D.heat[q.mk] || {}).rows || []).find(r => r.key === q.key), as = (D.heat[q.mk] || {}).asof || {}, CT = { s: "상위", g: "중상", m: "중하", w: "하위", x: "순위 밖" }, CE = { s: "top", g: "upper", m: "lower", w: "bottom", x: "unranked" };
    const cells = h ? D.heat.cols.map(c => { const v = h.cells[c.k]; return `<div class="${v ? v.c : "z"}"><span>${N(c.lab)}</span><b data-noi18n>${v && v.r ? K(v.r + "위", "#" + v.r) : "–"}</b><small data-noi18n>${v ? (v.r ? "/" + v.n + " " : "") + K(CT[v.c] || "", CE[v.c] || "") : K("자료 없음", "no data")}</small></div>`; }).join("") : "";
    const say = ecoSay(h, D);
    const rk = (D.core || []).concat(D.sub || []).map(c => { const r = (c.rows || []).find(z => z.key === q.key); return r ? { c: c, r: r } : null; }).filter(Boolean);
    return `<div class="cu-th">${G(N(q.name), q.why === "rep" ? K("이 테마의 대표 종목", "a representative stock of this theme") : K("사이트 테마 분류로 연결", "linked by site theme group"))}${cells ? `<div class="cu-c5">${cells}</div>` : ""}${say ? `<p class="cu-p">${say}</p>` : ""}
      ${rk.length ? `<ul class="cu-rks">${rk.map(z => { const i = z.c.ind || {}; return `<li><div><b>${N(z.c.title)}</b><span data-noi18n>${z.r.rank}${K("위", "")}${z.r.pick ? K(" · 이번 선정", " · picked") : z.c.abstain ? (a => K(" · " + a.k, " · " + a.e.toLowerCase()))(window.BB && window.BB.ai ? window.BB.ai(z.c) : { k: "기준 미충족", e: "bar not met" }) : ""}</span></div><p>${(z.r.why || []).slice(0, 2).map(N).join(" · ")}</p>${i.win != null ? `<small data-noi18n>${K(`이 순위 방식의 과거 적중률 ${i.win}% · ${i.h}거래일 · ${nf(i.n)}건`, `Past hit rate of this ranking ${i.win}% · ${i.h}d · ${nf(i.n)} cases`)}</small>` : ""}</li>`; }).join("")}</ul><p class="mu-line" data-noi18n>${K("적중률은 순위 방식 전체의 과거 성적이에요. 이 종목이 오를 확률이 아니에요.", "Hit rates describe the ranking method as a whole, not this stock's chance of rising.")}</p>` : `<p class="mu-line" data-noi18n>${K("지금 순위 목록(핵심·보조)에는 올라 있지 않아요.", "Not on any current ranking list.")}</p>`}
      <p class="mu-line" data-noi18n>${K("기준일 ", "As of ")}${md(as.cross || CU.cross.asof)}${as.live ? K(` · 유동성·AI ${md(as.live)}`, ` · liquidity & AI ${md(as.live)}`) : ""}</p></div>`;
  }
  /* ── 장중: 이 메뉴를 연 종목 하나만 기존 조회 함수로 받는다 ── */
  function idLoad(s) { if (CU.idErr.get(s.ticker) === "…") return; CU.idErr.delete(s.ticker); CU.idErr.set(s.ticker, "…"); return idFetch(s.ticker).then(() => { CU.idErr.delete(s.ticker); }, e => { CU.idErr.set(s.ticker, (e && e.message) || K("오류", "error")); }).then(() => (window.afterPress || (f => f()))(() => { if (CU.tk === s.ticker) repaintBody("id"); refresh(s); repaintEnd(); })); }
  const idAll = () => { mine().filter(s => !s._benchmark && !M.intraday(s)).forEach(s => idLoad(s)); repaintEnd(); };

  /* ── 모의 계산: 직접 입력한 값만 ── */
  const nu = v => { const q = parseFloat(String(v == null ? "" : v).replace(/[^\d.]/g, "")); return q > 0 ? q : null; };
  function calc(s) { const p = CU.plan.get(s.ticker) || {}, e = nu(p.e), t = nu(p.t), x = nu(p.x), q = nu(p.q), o = { e: e, t: t, x: x, q: q, up: null, dn: null, rr: null, bad: "" };
    if (e && t) { if (t > e) o.up = (t / e - 1) * 100; else o.bad = "t"; } if (e && x) { if (x < e) o.dn = (x / e - 1) * 100; else o.bad = o.bad || "x"; } if (o.up != null && o.dn != null) o.rr = (t - e) / (e - x); return o; }
  function outHtml(s) {
    const c = calc(s), f = lv(s).h, m = v => (v == null ? "–" : f(v)), cell = (a, b, d, k) => `<div><span>${a}</span><b class="${k || ""}">${b}</b><small>${d || ""}</small></div>`;
    if (c.bad) return `<p class="cu-p" data-noi18n>${dot("y")}${c.bad === "t" ? K("목표 익절가는 진입가보다 높아야 해요", "The target must be above the entry") : K("손절가는 진입가보다 낮아야 해요", "The stop must be below the entry")}</p>`;
    if (!c.e) return `<p class="mu-none" data-noi18n>${K("진입가를 넣으면 투자금·수익률·손익비를 계산해요", "Enter an entry price to see cost, returns and reward/risk")}</p>`;
    return `<div class="cu-kv two" data-noi18n>${cell(K("예상 투자금", "Cost"), c.e && c.q ? m(c.e * c.q) : "–", c.e && c.q ? K(`${nf(c.q)}주 × ${m(c.e)}`, `${m(c.e)} × ${nf(c.q)}`) : "")}${cell(K("손익비", "Reward/risk"), c.rr == null ? "–" : c.rr.toFixed(2), "")}${cell(K("목표 도달 시", "At target"), c.up == null ? "–" : sg(c.up), c.up != null && c.q ? ("+" + m((c.t - c.e) * c.q)).replace(">(", ">(+") : "", c.up != null ? "up" : "")}${cell(K("손절 도달 시", "At stop"), c.dn == null ? "–" : sg(c.dn), c.dn != null && c.q ? ("−" + m((c.e - c.x) * c.q)).replace(">(", ">(−") : "", c.dn != null ? "down" : "")}</div>`;
  }

  /* ══ 그래프 — 실제 일봉(ohlc60)과 실제 가격축. 캔들은 중립 회색, 지지·진입은 파랑, 저항·목표는 빨강, 손절은 회색 점선 ══ */
  function priceSvg(s, box, ls) {
    const D = (s.ohlc60 || []).filter(r => r && [1, 2, 3, 4].every(k => has(r[k]))).slice(-40), US = isUsd(s) && !!fxAt(s.last_date), W = Math.max(260, Math.round(box.clientWidth)), H = US ? 268 : 236, R = 118, f = lv(s).f0, gp = US ? 42 : 29; if (D.length < 5) return un(K("일봉 자료가 아직 부족해요", "Not enough daily bars yet"));
    const all = D.map(r => r[2]).concat(D.map(r => r[3]), ls.map(l => l.v)), hi0 = Math.max.apply(null, all), lo0 = Math.min.apply(null, all), pad = (hi0 - lo0) * .05 || 1, hi = hi0 + pad, lo = lo0 - pad, y = v => 8 + (hi - v) / (hi - lo) * (H - 28), cw = (W - R - 4) / D.length, X = i => 2 + cw * (i + .5);
    let g = ""; D.forEach((r, i) => { const up = r[4] >= r[1], c = "var(--cu-cd)"; g += `<line x1="${X(i).toFixed(1)}" x2="${X(i).toFixed(1)}" y1="${y(r[2]).toFixed(1)}" y2="${y(r[3]).toFixed(1)}" stroke="${c}"/><rect x="${(X(i) - cw * .33).toFixed(1)}" width="${(cw * .66).toFixed(1)}" y="${y(Math.max(r[1], r[4])).toFixed(1)}" height="${Math.max(1, Math.abs(y(r[1]) - y(r[4]))).toFixed(1)}" fill="${up ? "var(--mu-bg)" : c}" stroke="${c}"/>`; });
    const q = ls.map(l => Object.assign({ y: y(l.v) }, l)).sort((a, b) => a.y - b.y); q.forEach((l, i) => { l.ty = Math.max(l.y, i ? q[i - 1].ty + gp : 12); }); for (let i = q.length - 1, m = H - (US ? 35 : 22); i >= 0; i--) { if (q[i].ty > m) q[i].ty = m; m = q[i].ty - gp; }
    q.forEach(l => { const c = { b: "var(--mu-blue)", r: "var(--up,#e5484d)", c: "var(--mu-t3)", x: "var(--mu-t2)" }[l.c]; g += `<path d="M2 ${l.y.toFixed(1)}H${W - R}l8 ${(l.ty - l.y).toFixed(1)}h4" fill="none" stroke="${c}" stroke-width="${l.me ? 1.8 : 1.2}"${l.da ? ` stroke-dasharray="${l.da}"` : ""}/><text x="${W - R + 16}" y="${(l.ty - 1).toFixed(1)}" font-size="11.5" fill="var(--mu-t3)">${E(l.n)}</text><text x="${W - R + 16}" y="${(l.ty + 13).toFixed(1)}" font-size="13" font-weight="600" fill="${l.c === "c" || l.c === "x" ? "var(--mu-t1)" : c}">${E(f(l.v))}</text>${US ? `<text x="${W - R + 16}" y="${(l.ty + 26).toFixed(1)}" font-size="11" fill="var(--mu-t3)">${E(wonS(s, l.v).trim())}</text>` : ""}`; });
    return `<svg viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-label="${E(K("실제 일봉과 가격선", "Daily bars with price lines"))}" data-noi18n>${g}<text x="2" y="${H - 4}" font-size="11" fill="var(--mu-t3)">${md(D[0][0])}</text><text x="${W - R}" y="${H - 4}" text-anchor="end" font-size="11" fill="var(--mu-t3)">${md(D[D.length - 1][0])}</text></svg>`;
  }
  const same = (a, b) => a != null && b != null && Math.abs(a / b - 1) < 1e-6;
  function lvLines(s) { const V = lv(s), o = [{ v: s.price, n: K("현재가", "Price"), c: "c" }]; if (V.res1 != null) o.push({ v: V.res1, n: same(V.res1, V.res2) ? K("저항 20·60일", "Resist. 20/60d") : K("저항 20일", "Resist. 20d"), c: "r" }); if (V.res2 != null && !same(V.res1, V.res2)) o.push({ v: V.res2, n: K("저항 60일", "Resist. 60d"), c: "r" }); if (V.sup1 != null) o.push({ v: V.sup1, n: same(V.sup1, V.sup2) ? K("지지 20·60일", "Support 20/60d") : K("지지 20일", "Support 20d"), c: "b" }); if (V.sup2 != null && !same(V.sup1, V.sup2)) o.push({ v: V.sup2, n: K("지지 60일", "Support 60d"), c: "b" }); return o; }
  function recSvg(s, k, box) {
    const r = (M.recOf(s) || {})[k] || {}, x = row(s), o = x && x.on[k], e = o && o.known ? o.from : null, W = Math.max(260, Math.round(box.clientWidth)), H = 150, n = M.HZ.length, lp = 30, cw = (W - lp) / n, y = v => 18 + (100 - v) / 100 * (H - 52);
    let g = `<path d="M${lp} ${y(50)}H${W}" stroke="var(--mu-dv)" stroke-dasharray="3 4"/><text x="0" y="${y(50) + 4}" font-size="11" fill="var(--mu-t3)">50%</text>`;
    M.HZ.forEach((h, i) => { const q = r[h], ok = q && q.n && has(q.rate), cx = lp + cw * (i + .5), c = e === h ? "var(--mu-blue)" : "var(--cu-cd)"; if (ok) g += `<rect x="${(cx - 17).toFixed(1)}" y="${y(q.rate).toFixed(1)}" width="34" height="${Math.max(2, y(0) - y(q.rate)).toFixed(1)}" rx="5" fill="${c}"/><text x="${cx.toFixed(1)}" y="${(y(q.rate) - 5).toFixed(1)}" text-anchor="middle" font-size="13.5" font-weight="600" fill="var(--mu-t1)">${q.rate}%</text>`; else g += `<text x="${cx.toFixed(1)}" y="${y(4)}" text-anchor="middle" font-size="12" fill="var(--mu-t3)">–</text>`;
      g += `<text x="${cx.toFixed(1)}" y="${H - 18}" text-anchor="middle" font-size="12" fill="var(--mu-t2)">${h}${K("거래일", "d")}${e === h ? K(" · 지금", " · now") : ""}</text><text x="${cx.toFixed(1)}" y="${H - 3}" text-anchor="middle" font-size="11.5" fill="var(--mu-t3)">${ok ? q.n + K("건", " cases") : ""}</text>`; });
    return `<svg viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-label="${E(K("거래일별 오른 비율", "Share that rose by day"))}" data-noi18n>${g}</svg>`;
  }
  const sOf = a => (a ? mine().find(q => q.ticker === a.dataset.t) || allStocks().find(q => q.ticker === a.dataset.t) : null);
  function draw(root) {
    [].forEach.call(root.querySelectorAll(".cu-g"), b => { const s = sOf(b.closest(".cu-s")); if (!s || !b.clientWidth) return;
      if (b.dataset.g === "rec") b.innerHTML = recSvg(s, b.dataset.k, b); else if (b.dataset.g === "lv") b.innerHTML = priceSvg(s, b, lvLines(s));
      else { const c = calc(s), me = (v, ko, en, k, da) => (v ? [{ v: v, n: K(ko, en), c: k, da: da, me: 1 }] : []), at = same(c.e, s.price), my = [].concat(me(c.t, "내 목표 익절", "My target", "r"), me(c.e, at ? "내 진입가 · 현재가" : "내 진입가", at ? "My entry · price" : "My entry", "b"), me(c.x, "내 손절", "My stop", "x", "5 4")); b.innerHTML = priceSvg(s, b, lvLines(s).filter(l => !my.some(m => same(m.v, l.v)) && (l.c === "c" || !my.length || my.length < 3)).map(l => (l.c === "c" ? l : Object.assign(l, { da: "2 3" }))).concat(my)); } });
    [].forEach.call(root.querySelectorAll(".cu-idc"), b => { const s = sOf(b.closest(".cu-s")), I = s && M.intraday(s), D = I && I.tf && I.tf[b.dataset.tf]; if (!D || !D.length || !b.clientWidth) return; b.innerHTML = ""; try { idDraw(b, D, s.ticker, null, b.dataset.tf === "5" && I.sig ? [I.sig.ts] : null, null, null); } catch (e) {} });
    M.drawCharts(root); if (root.querySelector(".cart-id")) try { cartIdFill(); } catch (e) {}
  }

  /* ── 총평: 기존 점검 함수(cartFacts·cartBubbles·cartRiskNotes)의 결과만 읽는다. 새 점수나 기준은 만들지 않는다 ── */
  /* 기존 문장을 뜻은 그대로 두고 짧게 — 원문은 '기존 점검표'에 그대로 있다 */
  const SM = [
    [/^실적 보류 (\d+)종목 · (.+?) — .+$/, "실적 발표 영향으로 등급 보류 — $2"],
    [/^(\S+?)는 20일선 위예요\. .+$/, "20일선 위 — $1"],
    [/^담은 (\d+)종목이 전부 20일선 위예요\. .+$/, "담은 $1종목이 모두 20일선 위예요."],
    [/^(\d+)종목 중 (\d+)개가 20일선 위라 .+$/, "$1종목 중 $2개가 20일선 위예요."],
    [/^매수신호가 (\d+)종목이나 되네요\.$/, "매수신호가 $1종목이에요."],
    [/^(\d+)개 테마에 나눠 담아서 .+$/, "$1개 테마에 나눠 담아 한쪽으로 쏠리지 않았어요."],
    [/^시장\(QQQ\)도 20일선 위 .+$/, "시장(QQQ)도 20일선 위예요."],
    [/^담은 종목들은 가까운 20일 저항까지 .+$/, "가까운 저항 가격까지 5% 넘게 남아 있어요."],
    [/^(\S+?)는 거래량이 평소보다 .+$/, "거래량이 평소보다 많이 늘었어요 — $1"],
    [/^(\S+?)는 5·20·60일선 정배열이라 .+$/, "5·20·60일선이 상승 순서로 놓였어요 — $1"],
    [/^(\S+?)는 가까운 단기 지지 구간과 .+$/, "가까운 지지 가격이 5% 안쪽이에요 — $1"],
    [/^현재 후보에서 (.+?) 같은 기술적 확인 신호가 .+$/, "함께 보이는 확인 신호 — $1"],
    [/^뚜렷한 우위 신호는 많지 않아요\. .+$/, "뚜렷하게 좋은 신호는 많지 않아요."],
    [/^52주 신고가 근처: (.+?) — .+$/, "52주 신고가 근처 — $1. 강하지만 과열인지 확인이 필요해요."],
    [/^(\d+)종목 중 (\d+)개가 (<b>.+?<\/b>) 하나예요\.(?: 게다가 오늘 이 테마가 ([+\-\d.]+%)로 .+? 상태고요\.)? .+$/, (m, a, b, c, d) => `${a}종목 중 ${b}개가 ${c} 테마예요. 함께 오르고 함께 빠지기 쉬워요.${d ? ` 이 테마는 당일 ${d}였어요.` : ""}`],
    [/^주의 뱃지가 붙은 게 있어요 — (.+?)\. 신규 .+$/, "주의 표시 — $1. 새로 산다면 이미 높은 가격인지 확인하세요."],
    [/^(.+?) 레버리지 상품이에요\. .+$/, "레버리지 상품 — $1. 오래 들고 있으면 불리해져요."],
    [/^(\S+?)는 가까운 20일 저항이 .+$/, "바로 위 저항까지 3% 안쪽 — $1. 넘어서는지 먼저 확인하세요."],
    [/^(<b>.+?<\/b>)의 (.+?)가 실적발표 영향으로 .+$/, "같은 테마 $1에서 실적 보류 — $2. 함께 흔들릴 수 있어요."],
    [/^시장\(QQQ\)이 20일선 아래예요\. .+$/, "시장(QQQ)이 20일선 아래예요. 신호가 좋아도 같이 빠질 수 있어요."],
    [/^(\d+)종목은 20일선 아래예요\. .+$/, "$1종목이 20일선 아래예요. 단기 흐름이 약해요."],
    [/^(\S+?)는 20일선 아래예요\. .+$/, "20일선 아래 — $1. 단기 흐름이 약해요."],
    [/^특별히 걸리는 건 안 보여요\. .+$/, "크게 걸리는 점은 보이지 않아요. 뉴스 같은 외부 재료는 따로 확인하세요."],
    [/^고점·하락 위험 패턴이 뜬 종목: (.+?) — .+$/, "고점·하락 위험 패턴 — $1"],
    [/^단기 과열 패턴: (.+?) — .+$/, "단기 과열 — $1. 쫓아 사기보다 눌림을 기다리는 편이 보수적이에요."],
    [/^52주 신저가 근처: (.+?) — .+$/, "52주 신저가 근처 — $1. 바닥인지 더 내릴지는 아직 몰라요."],
    [/^<b>고점판독기 과거 연구\(Q · 고점 대비 조정\) 조합<\/b>\(.+?\)이 켜진 종목: (.+?) — .+$/, "고점 위험 조합이 켜졌어요 — $1. 과거 이 조합 뒤 20거래일 안에 고점보다 10% 넘게 떨어진 일이 잦았어요. 원래 많이 흔들리는 종목이라 그랬을 수 있어서 매도 신호는 아니에요."],
    [/^같은 테마\((<b>.+?<\/b>)\)의 (<b>.+?<\/b>)에서 고점판독기 .+$/, "같은 테마 $1의 $2에서 고점 위험 조합이 켜졌어요. 담은 종목까지 번지는지는 확인되지 않았어요."],
    [/^고점판독기 과거 연구\(Q\) 조합 자료.+$/, "고점 위험 자료를 받지 못해 이 항목은 확인하지 못했어요."]
  ];
  const EN2 = [
    [/^고점·하락 위험 패턴이 뜬 종목: (.+?) — .+$/, "Peak or breakdown risk pattern: $1"],
    [/^단기 과열 패턴: (.+?) — .+$/, "Short-term overheating: $1. Waiting for a dip is the cautious choice."],
    [/^52주 신저가 근처: (.+?) — .+$/, "Near the 52-week low: $1. Whether this is the bottom is not known yet."],
    [/^52주 신고가 근처: (.+?) — .+$/, "Near the 52-week high: $1. Strong, but check for overheating."],
    [/^<b>고점판독기 과거 연구\(Q · 고점 대비 조정\) 조합<\/b>\(.+?\)이 켜진 종목: (.+?) — .+$/, "Peak-risk combination on: $1. In the past, drops of more than 10% from the high within 20 trading days were frequent after it. That may simply reflect volatile stocks, so it is not a sell signal."],
    [/^같은 테마\((<b>.+?<\/b>)\)의 (<b>.+?<\/b>)에서 고점판독기 .+$/, "Same theme $1: a peak-risk combination is on for $2. Whether it spreads to your stocks is not confirmed."],
    [/^고점판독기 과거 연구\(Q\) 조합 자료.+$/, "Peak-risk data could not be loaded, so this item was not checked."]
  ];
  const krN = t => { const s = !K(0, 1) && allStocks().find(q => q.ticker === t); return s && s.name || t; };   /* 한국어 화면은 종목 이름, 영어 화면은 코드 */
  const nmT = a => { const v = a.slice(0, 3).map(t => E(krN(t))).join(", "); return a.length > 3 ? v + K(` 외 ${a.length - 3}`, ` +${a.length - 3}`) : v; };
  const trx = v => { try { return K(0, 1) && window.__i18n && window.__i18n.tr ? window.__i18n.tr(v) || v : v; } catch (e) { return v; } };
  const plain = h => noEmo(h).replace(/[⚠\uFE0F]\s*/g, "").trim();
  const short = h => { const q = plain(h), r = (K(0, 1) ? EN2 : SM).find(z => z[0].test(q)); return (r ? q.replace(r[0], r[1]) : en(q)).replace(/\b\d{6}\.K[SQ]\b/g, t => E(krN(t))); };
  const kindOf = h => (/실적 보류|실적발표 영향/.test(h) ? "ern" : /하나예요|나눠 담아서|시장\(QQQ\)|같은 테마\(/.test(h) ? "mkt" : /위험 패턴|과열 패턴|조합<\/b>|주의 뱃지|20일선 아래예요|신저가 근처/.test(h) ? "bad" : "miss");
  function review() {
    const F = cartFacts(), b = cartBubbles(F), wait = !PR_HL && !CU.hlDone, B = cartRiskNotes(F, { good: b.goodAll.slice(), care: b.careAll.slice() }), tk = B.tk || { red: [], org: [], nh: [], nl: [], own: [] };
    const o = { F: F, tk: tk, wait: wait, good: [], bad: [], mkt: [], ern: [], miss: [], buy: [], clash: [], peer: [], pos: [] };
    B.good.forEach(h => { if (/뚜렷한 우위 신호는/.test(h) && B.good.length > 1) return; (kindOf(h) === "mkt" ? o.mkt : o.good).push(short(h)); });
    B.care.forEach(h => { if (/특별히 걸리는 건/.test(h) && B.care.length > 1) return; if (window.__brKit && /20일선 아래예요\./.test(plain(h)) && !/^시장\(QQQ\)/.test(plain(h))) return; if (wait && /자료\(peak-highlights/.test(h)) return; const q = short(h); o[kindOf(h)].push(q); if (/^\S*\s*같은 테마\(/.test(h)) o.peer.push(q); });
    F.mine.forEach(s => {
      const x = row(s); if (!x) return; const k = topKey(x), risk = x.S.cRisk || x.S.risk.some(g => g[0].kind === "orange" || g[0].kind === "red");
      if (k) o.buy.push([s.ticker, k]); if (window.__brKit && !s.earnings_hold) { const z = window.__brKit.zone(s, x); o.pos.push([s.ticker, z.t]); if (z.k === "weak") o.bad.push(K(`추세 약세 — ${E(krN(s.ticker))}. 20·60일선 아래이고 돌아서는 지표가 없어요.`, `Weak trend: ${E(s.ticker)}. Below the 20- and 60-day lines with nothing turning.`)); }
      if (M.xState(x.S) === "clash") o.clash.push([s.ticker, K("오늘의 신호와 캔들 신호 방향이 달라요", "today's and candle signals conflict")]); else if (k && risk) o.clash.push([s.ticker, K(`${L(k)}와 위험 신호가 함께 있어요`, `${L(k)} and a risk signal are both on`)]);
      const d = earnDaysLeft(s); if (d != null && d >= 0 && d <= 14 && !s.earnings_hold) o.ern.push(K(`${E(s.ticker)} 실적 발표 ${d ? d + "일 뒤" : "당일"}`, `${E(s.ticker)} reports ${d ? "in " + d + " days" : "today"}`));
    });
    o.danger = [...new Set(tk.own.concat(tk.red))];
    return o;
  }
  /* 말풍선: 두세 문장 + 긍정·주의만. 문장과 항목은 brief-ui.js가 기존 자료를 모두 읽어 만든다(점수·가중치 없음). 나머지 근거는 접어 둔다 */
  function sumHtml(o) {
    const F = o.F, Bk = window.__brKit; if (!Bk) return ""; const Q = Bk.compare(F.mine), n = Q.A.length, tx = v => `<span data-noi18n>${E(v)}</span>`, who = q => (q.n ? `<b>${E(q.n)}</b> ` : ""), li = a => a.map(q => `<li data-noi18n>${who(q)}${E(q.t)}</li>`).join("");
    if (o.danger.length) { Q.badAll.push({ k: "rk", n: "", t: K(`고점·하락 위험 조합: ${o.danger.map(krN).join(", ")}`, `Peak or breakdown risk: ${o.danger.join(", ")}`) }); Q.bad = Bk.sel(Q.badAll.filter(q => q.k !== "rk" || !q.n || !o.danger.some(k => q.n === krN(k))), "b", 3, n > 1); }
    const one = (s, h) => `<span class="i"><b data-noi18n>${E(Bk.name(s))}</b> ${h}</span>`, LS = F.mine.map(s => [s, row(s)]).filter(q => q[1]);
    const xs = LS.filter(q => M.xState(q[1].S) !== "none").map(q => { const t = M.xLab(q[1].S); return one(q[0], `<span data-noi18n>${t[1]}${t[2] ? " · " + t[2] : ""}</span>`); }).join("");
    const cd = LS.map(q => { const c = shape(q[0]), S = q[1].S, w = S.cBull && !M.xRows(S).dupC ? T("신호 ", "signal ") + N(M.pwName(S.pw)) : ""; return c || w ? one(q[0], [w, c ? shTx(c) : ""].filter(Boolean).join(" · ")) : ""; }).join("");
    const L0 = LS.map(q => q[0]), got = L0.filter(s => idOf(s));
    const idr = got.map(s => { const F4 = M.idFlow(s, idOf(s)); return F4 ? one(s, `<span data-noi18n>${E(F4.q.map(z => `${z[1]}: ${z[2]}`).join(" · "))}</span>`) : ""; }).join("");
    const fr = L0.filter(s => !s._benchmark), fd = fr.map(s => [s, M.intraday(s)]), days = [...new Set(fd.filter(q => q[1]).map(q => q[1].day))], hs = fd.filter(q => q[1] && q[1].sig && !(q[1].day < q[0].last_date)), done = fd.filter(q => q[1] && q[1].scanned && !(q[1].day < q[0].last_date)).length, anyB = fr.some(idBusy);
    const fh = K("VWAP|30분|15분|5분", "VWAP|30m|15m|5m").split("|"), flow = !fr.length ? "" : `<div class="cu-fl" data-noi18n><table><thead><tr><th scope="col">${K("장중 흐름", "Intraday")}</th>${fh.map(v => `<th scope="col">${v}</th>`).join("")}</tr></thead><tbody>${fd.map(q => { const F4 = q[1] ? M.idFlow(q[0], q[1]) : null, e = CU.idErr.get(q[0].ticker); return `<tr><th scope="row">${E(Bk.name(q[0]))}${F4 && (days.length > 1 || F4.old) ? `<small>${md(F4.day)}${F4.old ? K(" 자료", " data") : ""}</small>` : ""}</th>${F4 ? F4.q.map(z => `<td class="${z[3]}" title="${E(z[2])}">${E(z[4])}</td>`).join("") : `<td colspan="4" class="z">${e === "…" ? K("불러오는 중", "loading") : e ? K("미확인 · 장중 자료를 받지 못했어요", "n/a · could not load") : K("미확인", "n/a")}</td>`}</tr>`; }).join("")}</tbody></table>${hs.map(q => `<p class="on">${dot("b")}${E(Bk.name(q[0]))} ${N(q[1].sig.nm)} <b>${(+q[1].sig.hit).toFixed(1)}%</b>${q[1].sig.n ? ` · ${nf(q[1].sig.n)}${K("건", " cases")}` : ""}${q[1].sig.at ? ` · ${E(q[1].sig.at)}` : ""}</p>`).join("")}${days.length || (done && !hs.length) ? `<p>${[days.length === 1 ? `${md(days[0])} ${fd.some(q => q[1] && q[1].open) ? K("장중 기준", "in session") : K("마지막 거래일 기준", "last session")}` : "", hs.length || anyB ? "" : done ? K("적중률 55% 이상인 장중 신호는 없었어요", "no intraday signal with a hit rate of 55% or more") : K("장중 신호는 확인하지 못했어요", "intraday signals could not be checked"), done && fd.some(q => q[1] && q[1].pend) ? K("업종 비교 조건은 미확인", "sector-peer condition not checked") : ""].filter(Boolean).join(" · ")}</p>` : ""}${!anyB && fd.some(q => !q[1]) ? `<button type="button" class="lk" data-cu-ida>${K("장중 자료 다시 받기", "Load intraday data")}</button>` : ""}</div>`;
    const pos = Q.A.map(a => one(a.s, `<span data-noi18n>${E(a.zone.t)}${a.key ? ` · ${L(a.key)}${a.kind ? ` · ${E(a.kind)}` : ""}` : ""}</span>`)).join(""), rec = Q.A.filter(a => !a.s._benchmark).map(a => one(a.s, `<span data-noi18n>${a.hn ? K(`${a.rl} 뒤 5거래일 ${Math.round(a.hn.rate)}% · ${a.hn.n}건${a.hn.n < 15 ? " · 표본 부족" : ""}`, `${a.rl}, 5 days ${Math.round(a.hn.rate)}% · ${a.hn.n} cases${a.hn.n < 15 ? " · few" : ""}`) : K("기록 없음", "no record")}</span>`)).join("");
    const eco = Q.A.map(a => { const q = a.basis.find(z => z.k === "ec"); return q && q.t ? one(a.s, `<span data-noi18n>${E(q.t)}</span>`) : ""; }).join(""), th = [...Q.cats].map(c => `${N(c[0] || "–")} <span data-noi18n>${c[1]}/${n}</span>`).join(" · "), er = Q.A.map(a => { const q = a.basis.find(z => z.k === "er"); return q && q.t ? one(a.s, `<span data-noi18n>${E(q.t)}</span>`) : ""; }).join("");
    const evr = Q.A.map(a => { const q = a.basis.find(z => z.k === "ev"); return q && q.t ? one(a.s, `<span data-noi18n>${E(q.t)}</span>`) : ""; }).join("");
    const gone = [...new Set(Q.A.flatMap(a => a.miss.filter(q => q.st !== "wait" && !(q.k === "er" && M.isKr(a.s))).map(q => (n > 1 ? a.name + " " : "") + q.l + (q.st === "fail" ? K("(불러오지 못함)", " (failed to load)") : q.st === "na" ? K("(자료 부족)", " (not enough data)") : K("(사이트에 없음)", " (not on this site)")))))].concat(F.mine.some(s => M.isKr(s)) ? [K("국장 실적 일정(모으지 않음)", "Korean earnings dates (not collected)")] : []);
    const sz = Q.A.map(a => { const q = a.basis.find(z => z.k === "sat"); return q && q.t && q.n !== undefined && !/ 0곳|^0 of/.test(q.t) ? one(a.s, `<span data-noi18n>${E(q.t)}</span>`) : ""; }).join("");
    const lst = a => a.map(q => `<span class="i" data-noi18n>${who(q)}${E(q.t)}</span>`).join(""), R = [
      Q.clash.length ? ["y", K("엇갈리는 신호", "Mixed signals"), lst(Q.clash)] : null, Q.watch.length ? ["b", K("확인할 조건", "What to check"), lst(Q.watch)] : null, ["n", K("종목별 위치", "Position"), pos], Q.feat.length ? ["n", K("서로 견주면", "Compared"), Q.feat.map(v => `<span class="i" data-noi18n>${E(v)}</span>`).join("")] : null,
      xs ? ["g", K("신호·교차", "Overlap"), xs] : null, cd ? ["n", K("캔들", "Candle"), cd] : null, idr ? ["n", K("장중 흐름", "Intraday"), idr] : null, rec ? ["n", K("과거 기록", "Past record"), rec] : null, ["n", K("테마", "Themes"), th], evr ? ["n", K("테마 경제 환경", "Backdrop"), evr] : null, eco ? ["n", K("옵션·경제 순위", "Macro ranks"), eco] : null,
      ["n", K("시장 전체", "Market-wide"), Q.env.filter(q => q.st === "ok").map(q => `<span class="i" data-noi18n>${q.n ? `<b>${E(q[0])}</b>` : E(q[0])} ${E(q[1])}</span>`).join("")], sz ? ["n", K("위성(관측용)", "Satellite (observation)"), sz] : null, er ? ["n", K("실적 일정", "Earnings"), er] : null, gone.length ? ["n", K("없는 자료", "Missing"), `<span data-noi18n>${E(gone.join(" · "))}</span>`] : null].filter(q => q && q[2]);
    const box = (c, t, a, e) => `<div><h4 data-noi18n>${dot(c)}${t}</h4><ul>${a.length ? li(a) : `<li class="z" data-noi18n>${e}</li>`}</ul></div>`;
    return `<div class="cu-say"><p class="hd">${Q.lead.map(tx).join(" ")}</p><div class="cu-gb">${box("b", K("긍정 요인", "Positives"), Q.good, K("특별히 좋은 점은 없어요", "Nothing notable"))}${box("y", K("주의 요인", "Cautions"), Q.bad, o.wait ? K("고점 위험 자료를 확인하는 중이에요", "Checking peak data") : K("특별히 걸리는 점은 없어요", "Nothing notable"))}</div>${flow}<details class="cu-d cu-why"${CU.why ? " open" : ""}><summary><span data-noi18n>${K("근거 보기", "See why")}</span>${chev}</summary><dl>${R.map(q => `<div><dt data-noi18n>${dot(q[0])}${q[1]}</dt><dd>${q[2]}</dd></div>`).join("")}</dl><p class="cu-cn" data-noi18n>${K(`자료 ${Q.count.all}가지를 확인해 평소와 다른 ${Q.count.odd}가지를 골랐어요${Q.count.un ? ` · 미확인 ${Q.count.un}가지` : ""}. 적중률은 과거 기록이고, 경제 환경·순위·위성·시장 자료는 관측값이라 오를 확률이 아니에요.`, `Checked ${Q.count.all} items and picked ${Q.count.odd} that differ from usual${Q.count.un ? `; ${Q.count.un} not available` : ""}. Hit rates are past records; backdrop, ranks, satellite and market data are observations, not odds of rising.`)}</p></details></div>`;
  }
  function allHtml(o) {
    const F = o.F, n = F.activeMine.length, ul = a => `<ul class="cu-l t">${a.map(q => `<li>${q}</li>`).join("")}</ul>`, no = (ko, e) => [T(ko, e)], W = t => `<b>${E(krN(t))}</b>`;
    const grade = [5, 4, 3, 2, 1].filter(g => F.gradeCnt[g]).map(g => `${N(GRADES[g])} <b data-noi18n>${F.gradeCnt[g]}</b>`).join(" · ");
    const buy = o.buy.map(q => `${W(q[0])} ${T(L(q[1]), L(q[1]))}`), cross = F.mine.filter(s => { const x = row(s); return x && ["ok", "sig"].includes(M.xState(x.S)); });
    ecoLoad();
    const th = new Map(); if (CU.eco && CU.cross) F.mine.forEach(s => links(s).slice(0, 1).forEach(q => { const h = ((CU.eco.heat[q.mk] || {}).rows || []).find(r => r.key === q.key), v = h && ecoSay(h, CU.eco); if (v) th.set(q.key, `<b>${N(q.name)}</b> ${v}`); }));
    const eco = th.size ? [...th.values()] : no(CU.ecoTry === "fail" ? "옵션·경제 자료를 불러오지 못했어요." : CU.eco && CU.cross ? "담은 종목의 테마와 이어진 옵션·경제 순위가 없어요." : "옵션·경제 순위를 불러오는 중이에요.", CU.ecoTry === "fail" ? "Could not load options & macro data." : CU.eco && CU.cross ? "No options & macro ranking matches these themes." : "Loading rankings…");
    const kr = F.mine.some(s => M.isKr(s)) ? [T("국장 종목은 실적 일정을 모으지 않아 확인하지 못해요.", "Earnings dates are not collected for Korean stocks.")] : [];
    return `<div class="cu-kv"><div><span>${T("테마", "Themes")}</span><b data-noi18n>${F.cats.length}${K("개", "")}</b></div><div><span>${T("20일선 위", "Above 20-day")}</span><b data-noi18n>${F.above20}/${n}</b></div><div><span>${T("시장", "Market")} ${N(F.mk.ticker || "QQQ")}</span><b>${F.mk.below_ma20 ? T("20일선 아래", "below 20d") : T("20일선 위", "above 20d")}</b></div></div>
      ${grade ? `<p class="cu-p">${T("등급", "Grades")} ${grade}</p>` : ""}
      ${o.pos.length ? G(T("종목별 지금 위치", "Where each stock stands")) + ul(o.pos.map(q => `${W(q[0])} <span data-noi18n>${E(q[1])}</span>`)) : ""}
      ${G(T("좋은 신호", "Good signals"))}${ul(buy.concat(o.good))}
      ${G(T("나쁜 신호와 위험", "Bad signals and risks"))}${ul(o.bad.length ? o.bad : o.wait ? no("고점 자료를 확인하는 중이에요.", "Checking peak data.") : no("뜬 위험 신호는 없어요.", "No risk signal is on."))}
      ${G(T("신호 엇갈림과 교차", "Conflicts and confirmations"))}${ul((o.clash.length ? o.clash.map(q => `${W(q[0])} <span data-noi18n>${q[1]}</span>`) : no("서로 부딪치는 신호는 없어요.", "No conflicting signals.")).concat(cross.map(s => { const t = M.xLab(row(s).S); return `${W(s.ticker)} <span data-noi18n>${t[1]} · ${t[2]}</span>`; })))}
      ${G(T("테마 쏠림과 시장", "Theme concentration and market"))}${ul([F.cats.map(c => `${N(c.name)} <b data-noi18n>${c.n}</b>${c.flow != null ? ` <span data-noi18n>${sg(c.flow)}</span>` : ""}`).join(" · ")].concat(o.mkt))}
      ${G(T("옵션·경제와 실적", "Options, economy and earnings"))}${ul(eco.concat(o.ern.length ? o.ern : F.mine.some(s => !M.isKr(s)) ? no("2주 안에 확인된 실적 발표는 없어요.", "No confirmed report within two weeks.") : [], kr))}
      ${G(T("놓치기 쉬운 점", "Easy to miss"))}${ul(o.miss.concat(F.hasIndex ? [T("지수는 시장 이벤트에 크게 흔들려 개별 종목보다 예측이 어려워요.", "An index reacts to market events and is harder to read than single stocks.")] : [], [T("뉴스 같은 외부 재료를 확인하고, 산다면 조금씩 나눠서 시작하세요.", "Check outside news, and if you buy, start small and in parts.")]))}
      <div class="mu-acts"><button type="button" class="mu-btn" data-cu-old>${T("기존 점검표 전체 보기", "Open the original review")}</button><button type="button" class="mu-btn" data-cu-mat>${T("외부 재료 확인", "Check outside factors")}</button></div>`;
  }
  function endHtml() {
    let o = null; try { o = review(); } catch (e) { if (window.console) console.error("cart-ui", "sum", e); }
    if (!o) return `${un(K("총평을 지금은 표시하지 못했어요", "Could not show the summary right now"))}<div class="mu-acts"><button type="button" class="mu-btn" data-cu-old>${T("기존 점검표 전체 보기", "Open the original review")}</button></div>`;
    return `<h3 class="cu-eh" data-noi18n>${K("담은 종목 총평", "Summary of your cart")}</h3>${sumHtml(o)}<details class="cu-all"${CU.all ? " open" : ""}><summary><span><b>${T("담은 종목 전체 점검", "Review the whole cart")}</b></span>${chev}</summary>${CU.all ? `<div class="cu-b">${allHtml(o)}</div>` : ""}</details>`;
  }
  function repaintEnd() { const z = CU.open && page.querySelector(".cu-end"); if (z) z.innerHTML = endHtml(); }
  /* 고점 위험 자료(약 40KB)는 장바구니를 열 때 한 번만 받는다. 받기 전에는 '위험 없음'이라고 쓰지 않는다 */
  function hlLoad() { if (window.__brKit && !CU.brAsk) { CU.brAsk = true; window.__brKit.ready(8000).then(repaintEnd); } if (PR_HL || CU.hlAsk) return; CU.hlAsk = true; CU.hlDone = false; prHlLoad(true).then(() => {}, () => {}).then(() => { CU.hlDone = true; CU.hlAsk = false; repaintEnd(); }); }
  function html() {
    const A = mine(), d = [...new Set(A.map(s => (M.isKr(s) ? K("국장 ", "KR ") : K("미장 ", "US ")) + md(s.last_date)))].join(" · ");
    return `<div class="mu-h"><h2 data-noi18n>${K("장바구니", "Cart")} <small>${A.length}/${CART_MAX}</small></h2><div class="cu-ac">${A.length ? `<button type="button" data-cu-edit data-noi18n>${CU.edit ? K("완료", "Done") : K("편집", "Edit")}</button>` : ""}<button type="button" data-cu-close data-noi18n>${K("닫기", "Close")}</button></div></div>
      ${A.length ? `<p class="mu-bs" data-noi18n>${d} ${K("종가 기준", "close")}</p><div class="cu-list">${A.map(card).join("")}</div><section class="cu-end">${endHtml()}</section><p class="mu-note" data-noi18n>${K("참고용 정보예요. 매수·매도 추천이 아니에요.", "For reference only — not a recommendation to buy or sell.")}</p>`
        : `<p class="mu-none" data-noi18n>${K("아직 담은 종목이 없어요. 전체순위의 종목 카드에서 🛒를 누르면 여기에 모여요.", "Your cart is empty. Tap 🛒 on a stock card in Ranking to add it.")}</p>`}`;
  }
  const headH = () => { const h = document.querySelector("header"), r = h && h.getBoundingClientRect(); return r && r.bottom > 0 && /sticky|fixed/.test(getComputedStyle(h).position) ? r.bottom : 0; };
  /* 여닫을 때 누른 줄이 화면에서 움직이지 않게 하고, 위로 가려지면 보이는 자리까지만 내린다 */
  function keep(sel, fn) { const a = page.querySelector(sel), y0 = a ? a.getBoundingClientRect().top : null; fn(); const b = page.querySelector(sel); if (b && y0 != null) { const lim = headH() + 8, want = Math.max(y0, lim); window.scrollBy(0, b.getBoundingClientRect().top - want); } }
  /* 장중 한 줄: 총평이 화면에 보일 때, 담은 종목(최대 5개)만 한 번씩 받는다. 전체 종목은 조회하지 않는다 */
  const seen = "IntersectionObserver" in window ? new IntersectionObserver(es => { if (!CU.open || !es.some(e => e.isIntersecting)) return; const a = mine().filter(s => !s._benchmark && !M.intraday(s) && !CU.idErr.has(s.ticker) && !CU.idAuto.has(s.ticker)); a.forEach(s => { CU.idAuto.add(s.ticker); idLoad(s); }); if (a.length) repaintEnd(); }) : null;
  function paint() { page.innerHTML = html(); draw(page); const z = page.querySelector(".cu-end"); if (z && seen) { seen.disconnect(); seen.observe(z); } }
  function repaintBody(k) { if (!CU.open || CU.menu !== k || !CU.tk) return; const s = mine().find(q => q.ticker === CU.tk), i = page.querySelector(`.cu-s.on .cu-i[data-k="${k}"]`); if (!s || !i) return; const x = row(s), m = MN.find(q => q[0] === k); i.querySelector(".cu-b").innerHTML = body(k, s, x); i.querySelector(".cu-ih small").innerHTML = m[3](s, x); draw(i); }
  function show(v) {
    if (v) hlLoad();
    if (v === CU.open) { if (v) paint(); return; }
    CU.open = v; if (v) { CU.y = window.scrollY; CU.tk = CU.menu = null; CU.edit = CU.all = CU.why = false; CU.idAuto = new Set(); try { holdPanel.classList.add("hidden"); holdPanel.dataset.mode = ""; } catch (e) {} }
    page.hidden = !v; document.body.classList.toggle("cu-on", v); btnCartTop.classList.toggle("on", v); if (v) { btnHoldTop.classList.toggle("on", false); paint(); window.scrollTo(0, 0); } else { page.innerHTML = ""; window.scrollTo(0, CU.y); }
  }
  /* 기존 버튼과 기존 호출은 그대로 두고, 여닫는 함수만 이 화면으로 잇는다 */
  window.toggleCartPanel = force => show(force !== undefined ? !!force : !CU.open);
  page.addEventListener("click", e => {
    const t = e.target, q = v => t.closest("[" + v + "]"); let b;
    if ((b = q("data-cu-t"))) { const k = b.dataset.cuT; keep(`[data-cu-t="${CSS.escape(k)}"]`, () => { CU.tk = CU.tk === k ? null : k; CU.menu = null; paint(); }); const f = page.querySelector(`[data-cu-t="${CSS.escape(k)}"]`); if (f) f.focus({ preventScroll: true }); return; }
    if ((b = q("data-cu-gx"))) { const s = mine().find(z => z.ticker === CU.tk), w = b.closest(".cu-gx"); if (!s || !w) return; CU.gx.set(s.ticker, b.dataset.cuGx); if (b.dataset.re) CU.idErr.delete(s.ticker); [].forEach.call(w.querySelectorAll(".mu-tfb button"), z => { const on = z.dataset.cuGx === b.dataset.cuGx; z.classList.toggle("on", on); z.setAttribute("aria-pressed", on); }); w.querySelector(".cu-gxb").innerHTML = gxBody(s); draw(w); return; }
    if (q("data-cu-ida")) { mine().forEach(s => { if (CU.idErr.get(s.ticker) !== "…") CU.idErr.delete(s.ticker); }); idAll(); return; }
    if ((b = q("data-cu-m"))) { const k = b.dataset.cuM; keep(`.cu-s.on [data-cu-m="${k}"]`, () => { CU.menu = CU.menu === k ? null : k; const s = mine().find(z => z.ticker === CU.tk); page.querySelector(".cu-s.on .cu-m").innerHTML = menus(s, row(s)); draw(page); }); const f = page.querySelector(`.cu-s.on [data-cu-m="${k}"]`); if (f) f.focus({ preventScroll: true }); return; }
    if ((b = q("data-cu-rm"))) { const k = b.dataset.cuRm; state.cart = state.cart.filter(z => z !== k); if (CU.tk === k) CU.tk = CU.menu = null; save(); render(); paint(); return; }
    if (q("data-cu-edit")) { CU.edit = !CU.edit; paint(); return; } if (q("data-cu-close")) { show(false); return; }
    if ((b = q("data-cu-goto"))) { const k = b.dataset.cuGoto; show(false); gotoStock(k); return; }
    if (q("data-cu-old")) { openCartReview(); return; } if (q("data-cu-mat")) { openMaterialModal(); return; }
    if (q("data-cu-econ")) { show(false); const z = document.querySelector('#tabs [data-tab="econ"]'); if (z) z.click(); return; }
    if (q("data-cu-id")) { const s = mine().find(z => z.ticker === CU.tk); CU.idErr.delete(CU.tk); idLoad(s); repaintBody("id"); return; }
    if (q("data-cu-po")) { const c = calc(mine().find(z => z.ticker === CU.tk)); poOpen(CU.tk, c.e || c.t || c.x || c.q ? { buy: c.e, t1: c.t, trig: c.x, qty: c.q } : null); return; } if (q("data-cu-pol")) { poList(); return; }
    if ((b = q("data-cu-fill"))) { const i = b.parentNode.querySelector("input"); i.value = b.dataset.v; i.dispatchEvent(new Event("input", { bubbles: true })); return; }
    if ((b = q("data-mu-pop"))) { M.popKind(b, b.dataset.muPop); return; } if ((b = q("data-mu-sig"))) { M.popSig(b); return; }
    if ((b = q("data-mu-tf"))) { M.MU.tf.set(b.dataset.t, +b.dataset.muTf); const w = b.closest(".mu-chart"); [].forEach.call(w.querySelectorAll("[data-mu-tf]"), z => z.classList.toggle("on", z === b)); w.querySelector(".mu-idc").innerHTML = ""; M.drawCharts(w); }
  });
  page.addEventListener("input", e => { const i = e.target.closest("[data-cu-p]"); if (!i || !CU.tk) return; const p = Object.assign({}, CU.plan.get(CU.tk)); p[i.dataset.cuP] = i.value; CU.plan.set(CU.tk, p); const s = mine().find(z => z.ticker === CU.tk), c = i.closest(".cu-i"); c.querySelector(".cu-out").innerHTML = outHtml(s); c.querySelector(".cu-ih small").innerHTML = MN.find(z => z[0] === "plan")[3](s); draw(c); });
  page.addEventListener("toggle", e => { const d = e.target; if (d.matches && d.matches(".cu-why")) CU.why = d.open; if (d.matches && d.matches(".cu-all")) { CU.all = d.open; if (d.open && !d.querySelector(".cu-b")) d.insertAdjacentHTML("beforeend", `<div class="cu-b">${allHtml(review())}</div>`); } }, true);
  /* 다른 화면으로 가면 장바구니는 접는다 */
  document.addEventListener("click", e => { if (!CU.open || !e.target.closest) return; if (e.target.closest("#tabs [data-tab], #sheetTabs [data-tab], #btnHold, .sresult [data-goto], [data-rankgoto]") && !e.target.closest("#btnCart")) show(false); }, true);
  let rz = 0; window.addEventListener("resize", () => { if (CU.open) { clearTimeout(rz); rz = setTimeout(() => draw(page), 150); } });
  /* AI 비서(ai-ui.js)가 같은 화면 조각을 다시 쓰도록 내보낸다 — 읽기 전용 */
  window.__cuKit = { CU, BD, MN, row, draw, lv, md, un, en, shape, shTx, ckHtml, quick, xl, sigLine, risks, topKey, recKey, krN, links, ecoLoad, ecoTheme, calc, outHtml, mine, idLoad };
})();
