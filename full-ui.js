/* full-ui.js — 카드별 '전체보기'(2026-12-30 사용자 지시). 표시·탐색 전용.
   · 종목 목록·순서·신호는 index.html·main-ui.js의 기존 함수가 낸 결과를 그대로 받아 늘어놓기만 한다. 점수·등급·순위·신호를 새로 계산하거나 만들지 않는다.
   · 미니 차트 = sbThumb()·plainThumb()(실제 최근 5거래일 봉), 확대 창 = openCandleModal(), 종목 카드 = stockCard()·hkCard()를 그대로 쓴다.
   · 지금 화면 위에 덮어 연다 — 본문은 건드리지 않아서 닫으면 검색어·필터·스크롤이 그대로다. ×·Esc·휴대폰 뒤로 가기로 닫는다.
   · '전체보기' 단추를 처음 누를 때만 받는다(index.html fvLoad). */
(function () {
  "use strict";
  const K = (ko, en) => (window.__LANG === "en" ? en : ko);
  const md = d => { const m = /^\d{4}-(\d\d)-(\d\d)/.exec(String(d || "")); return m ? `${+m[1]}.${m[2]}` : ""; };
  const kit = () => window.__muKit || null;
  const modalOn = () => modal.classList.contains("on");
  const CSS = `.fvw{position:fixed;inset:0;z-index:64;overflow-y:auto;overscroll-behavior:contain;-webkit-overflow-scrolling:touch;background:var(--surface);color:var(--ink);line-height:1.5;letter-spacing:-.02em;font-variant-numeric:tabular-nums;animation:fvIn .16s ease-out}
@keyframes fvIn{from{opacity:0;transform:translateY(8px)}to{opacity:1;transform:none}}@media (prefers-reduced-motion:reduce){.fvw{animation:none}}
.fvw [hidden]{display:none!important}
.fv-in{max-width:1180px;min-height:calc(100% + 1px);margin:0 auto;padding:0 max(18px,env(safe-area-inset-right)) calc(40px + env(safe-area-inset-bottom)) max(18px,env(safe-area-inset-left))}
.fv-h{position:sticky;top:0;z-index:3;background:var(--surface);padding:calc(10px + env(safe-area-inset-top)) 0 0;border-bottom:1px solid var(--line)}
.fv-t{display:flex;align-items:center;gap:8px;min-height:44px}.fv-t h2{flex:1;min-width:0;margin:0;font-size:20px;font-weight:700;line-height:1.35;letter-spacing:-.03em;word-break:keep-all}.fv-t h2:focus{outline:none}.fv-t h2 em{font-style:normal;font-weight:600;color:var(--cx-ac);margin-left:6px;white-space:nowrap}
.fv-x{flex:none;display:grid;place-items:center;width:44px;height:44px;margin-right:-12px;border:0;border-radius:12px;background:none;color:var(--muted);cursor:pointer}.fv-x svg{width:22px;height:22px}
.fv-sub{margin:-2px 0 10px;font-size:12.5px;color:var(--faint);word-break:keep-all}
.fv-tabs{display:flex;gap:2px;margin:0 0 10px;padding:3px;border-radius:11px;background:var(--surface2)}.fv-tabs button{flex:1;min-width:0;min-height:36px;padding:4px 8px;border:0;border-radius:9px;background:none;color:var(--muted);font:inherit;font-size:13.5px;font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;cursor:pointer}.fv-tabs [aria-selected=true]{background:var(--surface);color:var(--cx-ac);box-shadow:0 1px 3px rgba(25,31,40,.1)}html[data-theme="dark"] .fv-tabs [aria-selected=true]{background:#3a475b;box-shadow:none}
.fv-q{display:block;box-sizing:border-box;width:100%;height:42px;margin:0 0 10px;padding:0 14px;border:0;border-radius:12px;background:var(--surface2);color:var(--ink);font:inherit;font-size:16px;-webkit-appearance:none;appearance:none}.fv-q::placeholder{color:var(--faint);opacity:1;font-size:14px}
.fv-chips{display:flex;gap:6px;margin:0 -18px 10px;padding:0 18px;overflow-x:auto;scrollbar-width:none}.fv-chips::-webkit-scrollbar{display:none}.fv-chips button{flex:none;min-height:34px;padding:5px 12px;border:1px solid var(--line);border-radius:17px;background:none;color:var(--muted);font:inherit;font-size:13px;font-weight:600;white-space:nowrap;cursor:pointer}.fv-chips b{margin-left:4px;color:var(--ink)}
.fv-g{padding-top:18px;scroll-margin-top:var(--fvh,120px)}.fv-g>h3{display:flex;align-items:baseline;gap:7px;margin:0 0 2px;font-size:15.5px;font-weight:700;letter-spacing:-.03em}.fv-g>h3 .cx-d{margin:0}.fv-g>h3 small{font-size:12.5px;font-weight:500;color:var(--faint)}.fv-g>h3 .up,.fv-g>h3 .down{font-size:13px;font-weight:600}
.fv-g ul{list-style:none;margin:0;padding:0}.fv-r{border-bottom:1px solid var(--line);scroll-margin-top:var(--fvh,120px);min-width:0}
.fv-l{display:flex;align-items:center;gap:6px}
.fv-m{flex:1;min-width:0;display:grid;grid-template-columns:auto minmax(0,1fr) auto;align-items:baseline;gap:1px 8px;min-height:64px;padding:10px 0;border:0;background:none;color:inherit;font:inherit;letter-spacing:inherit;text-align:left;cursor:pointer}
.fv-m.nr{grid-template-columns:0 minmax(0,1fr) auto;column-gap:0}.fv-m.nr .fv-p,.fv-m.nr .fv-c1{padding-left:8px}
.fv-k{grid-row:1;min-width:26px;font-size:13px;font-weight:700;color:var(--faint);text-align:center;font-variant-numeric:tabular-nums}.fv-k.t{color:var(--cx-ac)}
.fv-n{grid-column:2;display:block;min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.fv-n b{font-size:16px;font-weight:700;letter-spacing:-.03em}.fv-n small{margin-left:5px;font-size:11.5px;color:var(--faint);letter-spacing:0}
.fv-p{grid-column:3;font-size:15px;font-weight:600;text-align:right;white-space:nowrap}.fv-c1{grid-column:3;grid-row:2;font-size:12.5px;font-weight:600;text-align:right;white-space:nowrap}
.fv-s{grid-column:2;grid-row:2;display:block;min-width:0;font-size:12.5px;color:var(--muted);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.fv-s.no{color:var(--faint)}.fv-s b{font-weight:600;color:var(--ink)}.fv-s .cx-d{margin-right:5px}
.fvw .fv-l .sb-thumb{flex:none;display:grid;place-items:center;width:60px;min-height:52px;padding:0;margin-right:-6px;line-height:0}.fv-na{flex:none;width:60px;margin-right:-6px;font-size:11px;color:var(--faint);text-align:center}
.fv-r.on{background:var(--cx-soft);box-shadow:-10px 0 0 var(--cx-soft),10px 0 0 var(--cx-soft)}
.fv-c{padding:0 0 14px}.fv-e{padding:40px 0;text-align:center;color:var(--faint);font-size:14px}
@media (min-width:700px){.fv-g ul{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));column-gap:32px;align-items:start}.fv-q{max-width:360px}}
@media (min-width:1100px){.fv-g ul{grid-template-columns:repeat(3,minmax(0,1fr))}}
@media (max-width:359px){.fv-n b{font-size:15px}.fv-p{font-size:14px}.fvw .fv-l .sb-thumb,.fv-na{width:52px}}
@media (hover:hover){.fv-x:hover,.fv-chips button:hover{background:var(--surface2)}.fv-m:hover .fv-n b{color:var(--cx-ac)}}
.fvw :is(button,input):focus-visible{outline:2px solid var(--cx-ac);outline-offset:-2px;border-radius:9px}`;

  /* ── 카드마다 어떤 종목이 어떤 순서로 들어 있나 — 전부 기존 함수의 결과 ── */
  const rk = () => state._ranks || {};
  const rows = (list, map, val) => list.map(s => ({ s: s, r: map && Number.isFinite(Number(map[s.ticker])) ? Number(map[s.ticker]) : null, v: val ? val(s) : "" }));
  const vis = () => decorateMultiFlags(visible());
  const minus = (list, done) => { const h = new Set(done.map(s => s.ticker)); return visibleOverallOrdered(list).filter(s => !h.has(s.ticker)); };
  const grade = s => gradeLabel(s.sig);
  const G = (t, r, o) => Object.assign({ t: t, rows: r }, o || {});
  const byTheme = list => sectorStats(list).map(x => G(x.name, rows(visibleOverallOrdered(list.filter(s => (s.category || "기타") === x.name)), rk().overall), { th: 1, avg: x.avg }));
  const holdRows = () => earningsHoldStocks().filter(s => !state.hidden.includes(s.ticker)).filter(s => !state.showHoldings || s._hold);
  const holdG = o => { const h = holdRows(); return h.length ? [G(K("실적 보류", "On hold for earnings"), rows(h), o)] : []; };
  function signals(first, name, none) {   /* 신호가 있는 종목 먼저, 그 카드에 신호가 없는 종목은 종합 순으로 뒤에 */
    const rest = minus(vis(), first.map(x => x.s));
    return (first.length ? [G(name, first)] : []).concat(rest.length ? [G(none, rows(rest, rk().overall), { off: 1 })] : []);
  }
  function nowList() {   /* 전체순위에서 지금 보고 있는 목록(정렬·시장·보유만·배지 그대로) */
    if (state.badge) return { t: state.badge, raw: 1, g: [G("", rows(vis().filter(s => badgeMatches(s, state.badge)), rk().overall))] };
    if (state.sort === "hold") return { t: K("실적 보류", "On hold for earnings"), g: holdG() };
    if (state.sort === "category") return { t: K("테마별 종목", "Stocks by theme"), g: byTheme(vis()).concat(holdG()) };
    const m = { signal: rk().total, overall: rk().overall, pull: rk().pull, trend: rk().pull, reversal: rk().rev, volume: rk().vol }[state.sort], L = sortedByState(vis());
    const vol = state.sort === "volume" ? s => (has(s.vol_ratio) ? r1(s.vol_ratio) + K("배", "x") : "") : grade;
    if (state.sort === "signal") return { t: sortLabelNow(), raw: 1, g: signals(rows(L, m, grade), K("정밀신호 있음", "With a Precision signal"), K("정밀신호 없음", "No Precision signal")).concat(holdG()) };
    return { t: sortLabelNow(), raw: 1, g: [G("", rows(L, m, vol))].concat(holdG()) };
  }
  const VIEW = {
    sig() {
      const k = kit(), R = k.sigRows().filter(x => k.inM(x.s)), on = x => K(`${k.md(x.H.ds[x.on[x.S.buy].last])} 발생`, `fired ${k.md(x.H.ds[x.on[x.S.buy].last])}`);
      const g = ["gold", "strict", "multi", "strong"].map(b => G(k.L(b), (b === "gold" ? k.goldRows().filter(x => k.inM(x.s)) : R.filter(x => x.S.buy === b)).map(x => ({ s: x.s, r: null, v: on(x) })))).filter(x => x.rows.length);
      const rest = minus(vis().filter(s => k.inM(s)), R.map(x => x.s));
      return { t: K("시그널 브리핑", "Signal briefing"), sub: K("최근 3거래일에 켜진 신호별로 모았어요", "Grouped by the signals of the last 3 trading days"), g: g.concat(rest.length ? [G(K("켜진 신호 없음", "No signal on"), rows(rest), { off: 1 })] : []) };
    },
    gold() { const g = VIEW.sig().g[0], k = kit(); return { t: k.L("gold"), g: [G("", k.goldRows().some(x => k.inM(x.s)) ? g.rows : [])] }; },
    rest() { const k = kit(), v = VIEW.sig(); return { t: K("종목별 보기", "By stock"), sub: v.sub, g: v.g.filter(x => !x.off && x.t !== k.L("gold")) }; },
    multi() { return { t: K("정밀신호", "Precision signals"), g: signals(rows(signalRanked(visible()), rk().total, grade), K("신호 있음", "With a signal"), K("정밀신호 없음", "No Precision signal")) }; },
    rev() { return { t: K("반등 신호", "Rebound signals"), g: signals(rows(visibleStrategyRanked(visible(), "reversal"), rk().rev, grade), K("신호 있음", "With a signal"), K("반등 신호 없음", "No rebound signal")) }; },
    pull() { return { t: K("추세 신호", "Trend signals"), g: signals(rows(visibleStrategyRanked(visible(), "pull"), rk().pull, grade), K("신호 있음", "With a signal"), K("추세 신호 없음", "No trend signal")) }; },
    overall() { return { t: K("종합 신호", "Overall signals"), g: [G("", rows(visibleOverallOrdered(vis()), rk().overall, grade))] }; },
    vol() { return { t: K("거래량 폭발", "Volume surge"), sub: K("20일 평균 대비 거래량 순", "Ordered by volume vs the 20-day average"), g: [G("", rows(visibleVolumeOrdered(vis()), rk().vol, s => (has(s.vol_ratio) ? r1(s.vol_ratio) + K("배", "x") : "")))] }; },
    pattern() { const P = patternWidgetRows(visible()); return { t: K("캔들·패턴 신호", "Candle & pattern signals"), g: signals(P.map(p => ({ s: p.s, r: null, v: p.label })), K("신호 있음", "With a signal"), K("오늘 캔들·패턴 신호 없음", "No candle or pattern signal today")) }; },
    sector() { return { t: K("테마별 종목", "Stocks by theme"), g: byTheme(vis()) }; },
    theme(v) { const L = vis().filter(s => (v === "kr" ? s._kr : v === "us" ? !s._kr : true)); return { t: v === "kr" ? K("한국 테마별 종목", "Korean stocks by theme") : v === "us" ? K("미국 테마별 종목", "US stocks by theme") : K("테마별 종목", "Stocks by theme"), sub: K("오늘 많이 오른 테마부터", "Strongest themes today first"), g: byTheme(L) }; },
    cat(v) { return { t: v, raw: 1, g: [G("", rows(visibleOverallOrdered(vis().filter(s => (s.category || "기타") === v)), rk().overall, grade))] }; },
    board(v) {
      const L = sbBoardList(), B = sbBoardGroups(L), ks = SB_ORDER.filter(k => B[k].length && (v === "all" || v === k));
      const g = ks.map(k => G(SB_KIND[k].title, rows(B[k].map(x => x[0].s)), { raw: 1, dot: k })), any = new Set(SB_ORDER.flatMap(k => B[k].map(x => x[0].s.ticker)));
      if (v !== "all") return { t: SB_KIND[v].title, raw: 1, g: g.map(x => Object.assign(x, { t: "" })) };
      const rest = L.filter(s => !any.has(s.ticker)), o = visibleOverallOrdered(rest), h = new Set(o.map(s => s.ticker));
      return { t: K("오늘의 신호", "Today's signals"), g: g.concat(rest.length ? [G(K("오늘 신호 없음", "No signal today"), rows(o.concat(rest.filter(s => !h.has(s.ticker)))), { off: 1 })] : []) };
    },
    hk() { const L = hkOrdered(hkStocks()); return { t: K("홍콩주식(실험실)", "Hong Kong stocks (lab)"), g: [G("", rows(L, null, grade))] }; },
    hold() { return { t: K("실적 보류", "On hold for earnings"), g: holdG({}) }; },
    badge() { return nowList(); },
    list() { return nowList(); },
    /* 종목 카드(검색으로 찾은 카드 포함) — 그 카드가 들어 있는 지금 목록과 같은 테마를 오간다 */
    stock(v) {
      const s = allStocks().find(x => x.ticker === v), c = (s && s.category) || "기타";
      return { focus: v, tabs: [nowList(), Object.assign(VIEW.cat(c), { tab: 1 })] };
    }
  };

  /* ── 그리기 ── */
  const X = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>`;
  let S = null;   /* 열려 있을 때만: {root, kind, val, tab, open, q, focus, from} */
  const count = v => new Set(v.g.flatMap(g => g.rows.map(x => x.s.ticker))).size;
  function basis(v) {
    const d = {}; v.g.forEach(g => g.rows.forEach(({ s }) => { const m = s._hk ? K("홍콩", "HK") : s._kr ? K("국장", "KR") : K("미장", "US"); if (s.last_date && (!d[m] || s.last_date > d[m])) d[m] = s.last_date; }));
    return Object.keys(d).map(m => `${m} ${md(d[m])}`).join(" · ") + (Object.keys(d).length ? K(" 종가 기준", " close") : "");
  }
  function rowHtml(x) {
    const s = x.s, P = s._hk ? [] : cxSigParts(s, { main: true }),   /* 첫 화면 '오늘의 신호'와 같은 범위(연구 후보 포함) */
       n = P.flatMap(p => p.nm), th = P.length ? sbThumb(P[0].g) : plainThumb(s);
    const v = x.v ? `<b>${esc(x.v)}</b> · ` : "", dot = { green: "g", blue: "b", orange: "o", red: "r", caution: "y" };
    const sig = s._hk ? (x.v ? `<b>${esc(x.v)}</b>` : "") : P.length ? `<i class="cx-d ${dot[P[0].k]}"></i>${v}${esc(n[0])}${n.length > 1 ? ` <small>+${n.length - 1}</small>` : ""}` : `${v}${s.earnings_hold ? "실적 보류 중" : "오늘 신호 없음"}`;
    return `<li class="fv-r" data-t="${esc(s.ticker)}"><div class="fv-l"><button type="button" class="fv-m${x.r ? "" : " nr"}" aria-expanded="false">${x.r ? `<span class="fv-k${x.r <= 3 ? " t" : ""}">${x.r}</span>` : ""}<span class="fv-n"><b>${esc(s.name || s.ticker)}</b><small data-noi18n>${esc(s.ticker)}</small></span><span class="fv-p">${fmtPrice(s)}${wonH(s, s.price)}</span><span class="fv-s${P.length || x.v ? "" : " no"}">${sig}</span><span class="fv-c1 ${chgCls(s.change_1d)}">${fmtChg(s.change_1d)}</span></button>${th || `<span class="fv-na" data-noi18n>${K("봉 자료 없음", "No candles")}</span>`}</div><div class="fv-c" hidden></div></li>`;
  }
  function view() { const d = VIEW[S.kind](S.val); if (!d.tabs) return { v: d, tabs: null }; S.focus = d.focus; return { v: d.tabs[S.tab] || d.tabs[0], tabs: d.tabs }; }
  function paint() {
    const { v, tabs } = view(), n = count(v), g = v.g.filter(x => x.rows.length), top = S.root.scrollTop;
    const nm = (t, raw) => (raw ? esc(t) : `<span data-noi18n>${esc(t)}</span>`);
    S.root.innerHTML = `<div class="fv-in"><div class="fv-h"><div class="fv-t"><h2 id="fvT" tabindex="-1">${nm(v.t, v.raw)}<em data-noi18n>${n}${K("종목", "")}</em></h2><button type="button" class="fv-x" data-fvx="close" aria-label="${K("전체보기 닫기", "Close full list")}" data-noi18n>${X}</button></div>
      <p class="fv-sub" data-noi18n>${v.sub ? esc(v.sub) + " · " : ""}${esc(basis(v))}</p>
      ${tabs ? `<div class="fv-tabs" role="tablist">${tabs.map((t, i) => `<button type="button" role="tab" data-fvtab="${i}" aria-selected="${i === S.tab}">${t.tab ? `<span data-noi18n>${K("같은 테마", "Same theme")} ${count(t)}</span>` : `${nm(t.t, t.raw)} <span data-noi18n>${count(t)}</span>`}</button>`).join("")}</div>` : ""}
      ${n > 12 ? `<input type="search" class="fv-q" value="${esc(S.q)}" placeholder="${K("이 목록에서 종목 찾기", "Find a stock in this list")}" aria-label="${K("이 목록에서 종목 찾기", "Find a stock in this list")}" autocomplete="off" data-noi18n>` : ""}
      ${g.length > 1 ? `<div class="fv-chips">${g.map((x, i) => `<button type="button" data-fvgo="${i}">${nm(x.t, x.th || x.raw)}<b data-noi18n>${x.rows.length}</b></button>`).join("")}</div>` : ""}</div>
      ${g.map((x, i) => `<section class="fv-g" data-g="${i}">${x.t && g.length > 1 ? `<h3>${x.dot ? `<i class="cx-d ${{ green: "g", blue: "b", orange: "o", red: "r", caution: "y" }[x.dot]}"></i>` : ""}${nm(x.t, x.th || x.raw)}${x.th && has(x.avg) ? `<span class="${chgCls(x.avg)}" data-noi18n>${x.avg > 0 ? "+" : ""}${x.avg.toFixed(2)}%</span>` : ""}<small data-noi18n>${x.rows.length}${K("종목", "")}</small></h3>` : ""}<ul>${x.rows.map(rowHtml).join("")}</ul></section>`).join("")}
      <p class="fv-e" data-noi18n hidden>${K("찾는 종목이 없어요", "No matching stock")}</p>${n ? "" : `<p class="fv-e" data-noi18n>${K("표시할 종목이 없어요", "No stocks to show")}</p>`}</div>`;
    S.root.style.setProperty("--fvh", S.root.querySelector(".fv-h").offsetHeight + "px");
    if (S.open) { const li = rowOf(S.open); if (li) card(li, true); else S.open = null; }
    if (S.q) find();
    if (S.focus) { const li = rowOf(S.focus); if (li) li.classList.add("on"); }
    S.root.scrollTop = top;
  }
  const rowOf = tk => [].find.call(S.root.querySelectorAll(".fv-r"), e => e.dataset.t === tk);
  function find() {
    const q = S.q.trim().toLowerCase(); let n = 0;
    S.root.querySelectorAll(".fv-g").forEach(g => { let k = 0;
      g.querySelectorAll(".fv-r").forEach(li => { const on = !q || li.querySelector(".fv-n").textContent.toLowerCase().includes(q) || (STOCK(li.dataset.t).name || "").toLowerCase().includes(q); li.hidden = !on; if (on) k++; });
      g.hidden = !k; n += k; });
    const e = S.root.querySelector(".fv-e"); e.hidden = !q || n > 0;
  }
  const STOCK = tk => allStocks().find(s => s.ticker === tk) || hkStocks().find(s => s.ticker === tk) || {};
  /* 종목을 누르면 기존 종목 카드를 그 자리에서 펼친다(이동하지 않는다) */
  function card(li, on) {
    const box = li.querySelector(".fv-c"), b = li.querySelector(".fv-m"); b.setAttribute("aria-expanded", String(on)); box.hidden = !on;
    if (!on) { box.innerHTML = ""; return; }
    const s = STOCK(li.dataset.t); box.innerHTML = s._hk ? hkCard(s) : stockCard(vis().find(x => x.ticker === s.ticker) || s, 0, !!s.earnings_hold);
    box.querySelectorAll("[data-fv],.s-rank").forEach(e => e.remove()); box.querySelectorAll("[id]").forEach(e => e.removeAttribute("id"));
  }
  function onClick(e) {
    const t = e.target, x = q => t.closest(q); let b;
    if (x("[data-fvx]")) { close(); return; }
    if ((b = x("[data-fvtab]"))) { S.tab = +b.dataset.fvtab; S.open = null; S.q = ""; S.root.scrollTop = 0; paint(); toFocus(); return; }
    if ((b = x("[data-fvgo]"))) { S.root.querySelector(`.fv-g[data-g="${b.dataset.fvgo}"]`).scrollIntoView({ block: "start" }); return; }
    if ((b = x(".fv-m"))) {
      const li = b.closest(".fv-r"), on = b.getAttribute("aria-expanded") !== "true", y = b.getBoundingClientRect().top;
      S.root.querySelectorAll('.fv-m[aria-expanded="true"]').forEach(o => { if (o !== b) card(o.closest(".fv-r"), false); });
      card(li, on); S.open = on ? li.dataset.t : null; S.root.scrollTop += b.getBoundingClientRect().top - y; return;   /* 누른 줄은 화면에서 제자리 */
    }
    mainClick(e);   /* 미니 차트 확대·카드 안의 단추는 본문과 같은 처리 */
    if (S && x("[data-act]")) paint();
  }
  function toFocus() { const li = S.focus && rowOf(S.focus); if (li) { const r = li.getBoundingClientRect(); S.root.scrollTop += r.top - Math.max(S.root.querySelector(".fv-h").offsetHeight + 12, innerHeight * .34); } }

  /* ── 열고 닫기 ── */
  const twin = o => { const q = [].filter.call(document.querySelectorAll("[data-fv]"), b => b.dataset.fv === o.fv && b.dataset.fvv === o.fvv); return q[o.i] || q[0] || null; };
  function open(b) {
    if (S) return;
    if (!document.getElementById("fvCss")) { const c = document.createElement("style"); c.id = "fvCss"; c.textContent = CSS; document.head.appendChild(c); }
    const o = { fv: b.dataset.fv, fvv: b.dataset.fvv, y: scrollY, top: b.getBoundingClientRect().top };
    o.i = [].filter.call(document.querySelectorAll("[data-fv]"), q => q.dataset.fv === o.fv && q.dataset.fvv === o.fvv).indexOf(b);
    const root = document.createElement("div"); root.className = "fvw cx"; root.setAttribute("role", "dialog"); root.setAttribute("aria-modal", "true"); root.setAttribute("aria-labelledby", "fvT");
    S = { root: root, kind: o.fv, val: o.fvv, tab: 0, open: null, q: "", focus: null, from: o, sr: null };
    document.body.appendChild(root);
    try { paint(); } catch (err) { root.remove(); S = null; throw err; }
    toFocus();
    root.addEventListener("click", onClick);
    root.addEventListener("input", e => { if (e.target.matches(".fv-q")) { S.q = e.target.value; find(); } });
    if (matchMedia("(hover:hover) and (pointer:fine)").matches) { const w = innerWidth - document.documentElement.clientWidth; document.documentElement.style.overflow = "hidden"; if (w > 0) document.documentElement.style.paddingRight = w + "px"; S.lock = 1; }
    try { S.sr = history.scrollRestoration; history.scrollRestoration = "manual"; history.pushState({ fv: 1 }, ""); S.hist = 1; } catch (e) {}
    root.querySelector("#fvT").focus({ preventScroll: true });
  }
  let skip = 0;
  function shut(back, stay) {   /* back = 뒤로 가기 기록도 되돌리기 · stay = 누른 단추가 있던 자리로 */
    if (!S) return; const o = S.from, sr = S.sr, h = S.hist; if (S.lock) { document.documentElement.style.overflow = ""; document.documentElement.style.paddingRight = ""; }
    S.root.remove(); S = null;
    const put = () => { if (!stay) return; const b = twin(o); if (b && b.offsetParent) { const d = b.getBoundingClientRect().top - o.top; if (Math.abs(d) > 1) scrollBy({ top: d, behavior: "instant" }); b.focus({ preventScroll: true }); } else scrollTo({ top: o.y, behavior: "instant" }); };
    put();
    if (h && back) { skip++; history.back(); }
    if (h) setTimeout(() => { try { if (!S) history.scrollRestoration = sr || "auto"; } catch (e) {} }, 400);
  }
  const close = () => shut(true, true);
  addEventListener("popstate", () => {
    if (skip) { skip--; if (S) try { history.pushState({ fv: 1 }, ""); } catch (e) {} return; }   /* 닫자마자 다른 카드를 연 경우 */
    if (!S) return;
    if (modalOn()) { closeModal(); try { history.pushState({ fv: 1 }, ""); } catch (e) {} return; }   /* 확대 차트가 떠 있으면 그것만 닫는다 */
    shut(false, true);
  });
  addEventListener("keydown", e => {
    if (!S || modalOn()) return;
    if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); close(); return; }
    if (e.key !== "Tab") return;
    const f = [].filter.call(S.root.querySelectorAll("button,input,summary,a[href]"), q => q.offsetParent); if (!f.length) return;
    const a = f[0], z = f[f.length - 1], c = document.activeElement;
    if (e.shiftKey && (c === a || !S.root.contains(c))) { e.preventDefault(); z.focus(); } else if (!e.shiftKey && (c === z || !S.root.contains(c))) { e.preventDefault(); a.focus(); }
  }, true);
  window.FVX = { open: open, close: close, leave: () => shut(true, false), isOpen: () => !!S };
})();
