/* hit-ui.js — 국가별 적중률(2027-01-02). 도움말 '개별주 적중률' · '황금신호 성공사례'를 펼치거나 적중률 순위표를 열 때만 받는다.
   · 숫자는 전부 backtest/hit-rates.json(HR)에서 읽는다. tools/universe-check.js가 미국과 한국을 같은 기간 · 같은 보유 기간으로 따로 센 값이고,
     종목이 들어오거나 빠질 때와 매주 마지막 거래일 뒤에 다시 만든다. 여기서 다시 계산하지 않는다.
   · 기본은 미국. 한국은 탭을 누르거나 옆으로 밀면 나온다. 두 나라를 합친 값은 '상세보기'에서만 보인다.
   · 신호 · 전체순위 · 로봇 규칙은 하나도 바꾸지 않는다. 표시만 한다. */
(function () {
  if (window.HU) return;
  const EN = () => window.__LANG === "en", K = (ko, en) => (EN() ? en : ko), E = s => String(s == null ? "" : s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const has = v => v != null && isFinite(v), r1 = v => (Math.round(v * 10) / 10).toFixed(1), pc = v => (has(v) ? r1(v) + "%" : "–"), sp = v => (has(v) ? (v > 0 ? "+" : v < 0 ? "−" : "") + r1(Math.abs(v)) + "%" : "–"), nf = n => Number(n || 0).toLocaleString("ko-KR");
  const ymd = d => String(d || "").slice(0, 10).replace(/-/g, "."), md = d => String(d || "").slice(5, 10).replace(/^0?(\d+)-0?(\d+)$/, "$1/$2");
  const tr = s => { try { return EN() && window.__i18n && window.__i18n.tr ? window.__i18n.tr(s) || s : s; } catch (e) { return s; } };
  const LD = { us: ["미국", "US"], kr: ["한국", "Korea"], all: ["통합", "Combined"] }, LK = ["us", "kr"], ln = k => K(LD[k][0], LD[k][1]);
  const SG = { gold: ["황금신호", "Golden"], strict: ["기회신호", "Opportunity"], multi: ["정밀신호", "Precision"], strong: ["매수신호", "Buy"], cross: ["교차신호", "Cross"], base: ["평소", "Any day"] }, SK = ["gold", "strict", "multi", "strong", "cross"], nm = k => K(SG[k][0], SG[k][1]);
  const few = n => (n >= 50 ? "" : n >= 30 ? K(" · 방향만", " · direction only") : n >= 15 ? K(" · 표본 적음", " · small sample") : K(" · 표본 부족", " · few cases"));
  const dl = h => K(`${h}거래일 뒤`, `${h} trading day${h > 1 ? "s" : ""} later`), S = { h: 5 };
  const cell = (o, k, h) => (o && o.s && o.s[k] ? o.s[k][h] : null);

  const CSS = `
.hu{max-width:720px;--u1:#191f28;--u2:#5a6572;--u3:#6c7683;--uf:#f2f4f7;--ud:#e7e9ec;--ub:#fff;min-width:0;font-size:14px;line-height:1.5;letter-spacing:-.02em;word-break:keep-all;color:var(--u1);font-variant-numeric:tabular-nums}
html[data-theme="dark"] .hu{--u1:var(--ink);--u2:#b1bbca;--u3:#96a1b4;--uf:rgba(255,255,255,.08);--ud:rgba(255,255,255,.13);--ub:#3a4658}
.hu button{font-family:inherit;letter-spacing:inherit}.hu :is(button,summary):focus-visible{outline:2px solid #3182f6;outline-offset:2px}
.hu-h{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:8px}
.hu-t,.hu-d{position:relative;display:inline-grid;grid-auto-flow:column;grid-auto-columns:1fr;padding:3px;border-radius:10px;background:var(--uf)}
.hu-t button,.hu-d button{position:relative;min-height:34px;padding:0 13px;border:0;border-radius:8px;background:none;color:var(--u2);font-size:13px;font-weight:600;white-space:nowrap;cursor:pointer;-webkit-tap-highlight-color:transparent}
.hu-d button{padding:0 9px;min-width:40px}
.hu-t button::after,.hu-d button::after{content:"";position:absolute;inset:-6px 0}
.hu-t>i{position:absolute;top:3px;bottom:3px;left:3px;width:calc((100% - 6px)/2);border-radius:8px;background:var(--ub);box-shadow:0 1px 3px rgba(20,30,50,.14);transform:translateX(calc(var(--p,0)*100%))}
.hu :is(.hu-t [aria-selected=true],.hu-d [aria-pressed=true]){color:var(--u1)}.hu-d [aria-pressed=true]{background:var(--ub);box-shadow:0 1px 3px rgba(20,30,50,.14)}
.hu-v{display:flex;align-items:flex-start;overflow-x:auto;overflow-y:hidden;scroll-snap-type:x mandatory;overscroll-behavior-x:contain;scrollbar-width:none;-webkit-overflow-scrolling:touch;margin:0 -3px}.hu-v::-webkit-scrollbar{display:none}
.hu-p{flex:0 0 100%;min-width:0;scroll-snap-align:start;scroll-snap-stop:always;padding:12px 3px 3px;box-sizing:border-box}
.hu .c{margin:0;font-size:12.5px;line-height:1.55;color:var(--u2)}.hu .c b{font-weight:650;color:var(--u1)}
.hu-b{display:grid;gap:13px;margin:14px 0 0}
.hu-b>div{display:grid;grid-template-columns:72px minmax(0,1fr) 58px;gap:1px 10px;align-items:center}
.hu-b .n{font-size:14px;font-weight:600;white-space:nowrap}.hu-b .v{white-space:nowrap;text-align:right;font-size:18px;font-weight:700;letter-spacing:-.03em;line-height:1.25}
.hu-b .k{position:relative;height:12px;border-radius:4px;background:var(--uf)}.hu-b .k i{position:absolute;inset:0 auto 0 0;border-radius:4px;background:var(--c)}.hu-b .k u{position:absolute;top:-3px;bottom:-3px;width:2px;margin-left:-1px;background:var(--u1);box-shadow:0 0 0 1px var(--surface,#fff)}
.hu-b small{grid-column:2/-1;font-size:12.5px;line-height:1.5;color:var(--u2)}.hu-b small b{font-weight:650;color:var(--u1)}
.hu [data-k=gold]{--c:var(--sg-gold)}.hu [data-k=strict]{--c:var(--sg-opp)}.hu [data-k=multi]{--c:var(--sg-pre)}.hu [data-k=strong]{--c:var(--sg-buy)}.hu [data-k=cross]{--c:#8b95a1}
html[data-theme="dark"] .hu [data-k=strict]{--c:var(--st-opp)}html[data-theme="dark"] .hu [data-k=multi]{--c:var(--st-pre)}html[data-theme="dark"] .hu [data-k=strong]{--c:var(--st-buy)}
.hu .lg{display:flex;align-items:center;gap:6px;margin:14px 0 0;font-size:12.5px;color:var(--u2)}.hu .lg i{flex:none;width:2px;height:13px;background:var(--u1)}
.hu-g{display:flex;flex-wrap:wrap;align-items:baseline;gap:0 8px;margin:24px 0 2px;font-size:16px;font-weight:650}.hu-g small{font-size:12.5px;font-weight:400;color:var(--u2)}
.hu-l{list-style:none;margin:0;padding:0}.hu-l li,.hu-l button{display:grid;grid-template-columns:30px minmax(0,1fr) auto;gap:0 6px;align-items:center}
.hu-l button{width:100%;min-height:46px;padding:7px 0;border:0;border-bottom:1px solid var(--ud);background:none;color:inherit;text-align:left;cursor:pointer}.hu-l li{display:block}.hu-l li:last-child button{border-bottom:0}
.hu-l .r{font-size:14px;font-weight:600;color:var(--u2)}.hu-l .n{min-width:0;font-size:14px;font-weight:600;line-height:1.35}.hu-l .n small{display:block;font-size:12px;font-weight:400;color:var(--u2)}
.hu-l .e{text-align:right;font-size:16px;font-weight:700;line-height:1.3}.hu-l .e small{display:block;font-size:12px;font-weight:400;color:var(--u2);white-space:nowrap}
.hu-m{display:block;width:100%;min-height:44px;margin:10px 0 0;border:0;border-radius:10px;background:var(--uf);color:var(--u1);font-size:13.5px;font-weight:600;cursor:pointer}
.hu-x{width:100%;border-collapse:collapse;margin:10px 0 0;font-size:14px}.hu-x th,.hu-x td{padding:9px 0 9px 6px;border:0;border-bottom:1px solid var(--ud);background:none;text-align:right;font-weight:600;vertical-align:baseline;white-space:nowrap}
.hu-x th{font-size:13px;font-weight:600}.hu-x th small{display:block;font-size:12px;font-weight:400;color:var(--u2)}.hu-x small s{text-decoration:none}.hu-x small em{font-style:normal}.hu-x :is(th,td):first-child{text-align:left;padding-left:0}.hu-x td small{display:block;font-size:12px;font-weight:400;color:var(--u2)}.hu-x tr:last-child td{border-bottom:0}.hu-x .q{color:var(--u2)}
.hu-n{list-style:none;margin:14px 0 0;padding:0;display:grid;gap:6px}.hu-n li{position:relative;padding-left:13px;font-size:12.5px;line-height:1.6;color:var(--u2)}.hu-n li::before{content:"";position:absolute;left:1px;top:.68em;width:5px;height:5px;border-radius:50%;background:var(--u3)}.hu-n b{font-weight:650;color:var(--u1)}
.hu.gh-land .gh-freq{margin:0 2px 10px}.hu.gh-land .hu-t{background:rgba(0,0,0,.05)}html[data-theme="dark"] .hu.gh-land .hu-t{background:rgba(255,255,255,.08)}
.hu.pop h3{margin:0 0 12px}.hu.pop .hu-l .r{font-size:13.5px}
@media(max-width:430px){.hu-x small s{display:none}.hu-x small em{display:block}}
@media(max-width:359px){.hu-t button{padding:0 11px}.hu-d button{padding:0 6px;min-width:36px}.hu-b>div{grid-template-columns:62px minmax(0,1fr) 56px;gap:1px 8px}.hu-b .v{font-size:17px}}
@media(prefers-reduced-motion:reduce){.hu-v{scroll-behavior:auto}}`;
  const css = () => { if (document.getElementById("huCss")) return; const s = document.createElement("style"); s.id = "huCss"; s.textContent = CSS; document.head.appendChild(s); };

  /* ── 미국 | 한국 — 두 칸을 옆으로 이어 붙이고 손가락을 따라 민다. 높이는 보이는 칸에 맞춘다 ── */
  const live = new Set();
  function slide(host, render, right) {
    host.innerHTML = `<div class="hu-h"><div class="hu-t" role="tablist" aria-label="${K("나라 고르기", "Choose a market")}"><i aria-hidden="true"></i>${LK.map(k => `<button type="button" role="tab" data-l="${k}">${ln(k)}</button>`).join("")}</div>${right || ""}</div><div class="hu-v">${LK.map(k => `<div class="hu-p" role="tabpanel" data-l="${k}" aria-label="${K(ln(k) + " 기준", ln(k))}"></div>`).join("")}</div>`;
    const V = host.querySelector(".hu-v"), T = host.querySelector(".hu-t"), P = [...V.children]; let tm = 0, want = null;
    const at = () => LK.indexOf(hitLand), calm = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
    const mark = () => { const n = at(); T.querySelectorAll("button").forEach((b, i) => { b.setAttribute("aria-selected", i === n); b.tabIndex = i === n ? 0 : -1; }); P.forEach((p, i) => { p.inert = i !== n; }); };
    const size = () => { const w = V.clientWidth; if (!w) return; const q = Math.max(0, Math.min(1, V.scrollLeft / w)), a = P[0].offsetHeight, b = P[1].offsetHeight; V.style.height = Math.round(a + (b - a) * q) + "px"; T.style.setProperty("--p", q.toFixed(3)); };
    const go = soft => { const w = V.clientWidth; if (!w) return; want = at(); V.scrollTo({ left: want * w, behavior: soft && !calm() ? "smooth" : "instant" }); mark(); if (!soft || calm()) { size(); want = null; } };
    const rest = () => { const w = V.clientWidth; if (!w) return; const n = Math.round(V.scrollLeft / w); if (want != null && n !== want) return; want = null; if (n !== at()) setHitLand(LK[n]); else mark(); size(); };
    const draw = () => { P.forEach((p, i) => { p.innerHTML = render(LK[i]); }); size(); };
    V.addEventListener("scroll", () => { size(); clearTimeout(tm); tm = setTimeout(rest, 110); }, { passive: true });
    V.addEventListener("pointerdown", () => { want = null; }, { passive: true });
    T.addEventListener("click", e => { const b = e.target.closest("[data-l]"); if (b) setHitLand(b.dataset.l); });
    T.addEventListener("keydown", e => { if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return; e.preventDefault(); setHitLand(LK[e.key === "ArrowRight" ? 1 : 0]); T.querySelectorAll("button")[at()].focus(); });
    const o = { host, draw, go }; live.forEach(x => { if (!x.host.isConnected || x.host === host) { if (x.ro) x.ro.disconnect(); live.delete(x); } }); live.add(o); mark(); draw();
    let w0 = 0; o.ro = new ResizeObserver(() => { const w = V.clientWidth; if (w && w !== w0) { w0 = w; go(false); } else size(); }); o.ro.observe(V); P.forEach(p => o.ro.observe(p));
    return o;
  }
  document.addEventListener("hitland", () => live.forEach(o => { if (o.host.isConnected) o.go(true); else { if (o.ro) o.ro.disconnect(); live.delete(o); } }));

  const days = () => `<div class="hu-d" role="group" aria-label="${K("보유 기간", "Holding period")}">${HR.th.map(h => `<button type="button" data-huh="${h}" aria-pressed="${h === S.h}">${K(h + "일", h + "d")}</button>`).join("")}</div>`;
  const span = k => `${ymd(HR.from)} ~ ${ymd((HR.last || {})[k] || HR.to)}`, made = () => K(`${md(HR.made)} 검증`, `checked ${md(HR.made)}`);

  /* ── 도움말: 신호 다섯 가지 + 그 나라 상위 5종목 ── */
  function panel(l) {
    const o = HR.c[l], h = S.h, b = cell(o, "base", h), B = hitBoard(l === "kr", h) || [];
    return `<p class="c"><b>${K(`${ln(l)} ${o.n}종목 기준`, `${o.n} ${ln(l)} stocks`)}</b> · ${span(l)} · ${made()}</p>
      <div class="hu-b">${SK.map(k => { const c = cell(o, k, h); return c ? `<div data-k="${k}"><span class="n">${nm(k)}</span><span class="k" aria-hidden="true">${has(c[1]) ? `<i style="width:${c[1]}%"></i>` : ""}${b && has(b[1]) ? `<u style="left:${b[1]}%"></u>` : ""}</span><span class="v">${pc(c[1])}</span><small>${K("평균 수익률", "Average")} <b>${sp(c[3])}</b> · ${nf(c[0])}${K("건", " cases")}${few(c[0])}</small></div>` : ""; }).join("")}</div>
      <p class="lg"><i aria-hidden="true"></i>${K(`신호 없이 아무 날이나 샀을 때 ${pc(b && b[1])}`, `Buying on any day without a signal: ${pc(b && b[1])}`)}</p>
      ${B.length ? `<h4 class="hu-g">${K(`${ln(l)} 종목 적중률 순위`, `${ln(l)} stocks by hit rate`)}<small>${K(`매수신호 ${dl(h)}`, `Buy signal, ${dl(h)}`)}</small></h4>${list(B.slice(0, 5))}<button type="button" class="hu-m" data-hurank="${l}">${K(`${ln(l)} ${B.length}종목 순위 모두 보기`, `See all ${B.length} ${ln(l)} stocks`)}</button>` : ""}`;
  }
  const sOf = t => allStocks().find(x => x.ticker === t), nOf = t => { const s = sOf(t); return tr((s && s.name) || t); };
  const list = a => `<ol class="hu-l">${a.map(x => `<li><button type="button" data-hugo="${E(x.tk)}"><span class="r">${x.rank}</span><span class="n">${E(nOf(x.tk))}<small>${E(x.tk)}${x.tied ? K(" · 공동", " · tied") : ""}</small></span><span class="e">${pc(x.hit)}<small>${K("평균", "avg")} ${sp(x.avg)} · ${x.n}${K("건", "")}${x.n < 30 ? few(x.n) : ""}</small></span></button></li>`).join("")}</ol>`;

  /* ── 상세보기: 두 나라 나란히 + 통합 + 뺀 종목까지 넣은 값 + 읽을 때 알아 둘 점 ── */
  function more() {
    const h = S.h, c = (o, k) => { const v = cell(o, k, h); return v ? `<td${o === HR.c.all ? ' class="q"' : ""}>${pc(v[1])}<small>${sp(v[3])}<s> · </s><em>${nf(v[0])}${K("건", "")}</em></small></td>` : "<td>–</td>"; }, X = HR.x || {}, hit = (o, k) => { const v = cell(o, k, h); return v ? v[1] : null; };
    return `<p class="c">${K(`<b>${dl(h)}</b> · ${ymd(HR.from)} ~ ${ymd(HR.to)} · 두 나라 모두 같은 기간과 같은 보유 기간이에요`, `<b>${dl(h)}</b> · ${ymd(HR.from)} ~ ${ymd(HR.to)} · same period and holding time for both`)}</p>
      <table class="hu-x"><tr><th></th>${["us", "kr", "all"].map(l => `<th>${ln(l)}<small>${HR.c[l].n}${K("종목", " stocks")}</small></th>`).join("")}</tr>${SK.concat("base").map(k => `<tr><td>${nm(k)}</td>${["us", "kr", "all"].map(l => c(HR.c[l], k)).join("")}</tr>`).join("")}</table>
      <ul class="hu-n">${[
        X.kr && X.us ? K(`관심종목에서 <b>뺀 종목까지 다시 넣으면</b> 황금신호는 미국 ${pc(hit(X.us, "gold"))} · 한국 ${pc(hit(X.kr, "gold"))}, 매수신호는 미국 ${pc(hit(X.us, "strong"))} · 한국 ${pc(hit(X.kr, "strong"))}예요. 위 숫자가 더 높은 건 신호가 좋아져서가 아니라 약했던 종목이 빠졌기 때문이에요.`, `<b>Adding back removed stocks</b>, Golden is US ${pc(hit(X.us, "gold"))}, Korea ${pc(hit(X.kr, "gold"))}; Buy is US ${pc(hit(X.us, "strong"))}, Korea ${pc(hit(X.kr, "strong"))}. The figures above are higher because weaker stocks left, not because signals improved.`) : "",
        K("최근 3년에서 잰 값이에요. 같은 미국 관심종목으로 2017~2024년을 재면 황금신호 5거래일 적중률은 <b>57.2%</b>, 비용을 빼면 평균 −0.1%였어요. 지금 숫자가 앞으로도 이어진다고 볼 수 없어요.", "These cover the last three years. On the same US watchlist in 2017–2024, Golden signals hit <b>57.2%</b> after 5 days, averaging −0.1% after costs. Do not expect today's figures to hold."),
        K("미국 황금신호는 3년 치 장중 자료가 없어 장중 확인 조건을 뺀 값이에요.", "US Golden signals leave out the intraday condition because three years of intraday data is not available."),
        K(`지금 산식을 과거에 적용한 결과이고 실제로 산 기록이 아니에요. 1% 넘게 움직인 경우만 적중률로 세고, 평균에서는 왕복 비용(미국 ${HR.cost.us}% · 한국 주식 ${HR.cost.kr}% · 한국 ETF ${HR.cost.krEtf}%)을 뺐어요.`, `Today's rules applied to the past, not real trades. Hit rate counts only moves over 1%; averages are after round-trip costs (US ${HR.cost.us}%, Korean stocks ${HR.cost.kr}%, Korean ETFs ${HR.cost.krEtf}%).`),
        K(`종목 순위는 모두 <b>매수신호</b>와 같은 보유 기간으로 재고, 표본 ${HR_MIN}건 미만은 뺐어요. 9월 순위는 종목마다 가장 잘 나온 기간을 골라 견줬어요.`, `Every stock is ranked on the same <b>Buy signal</b> and holding period, with at least ${HR_MIN} cases. The September ranking used each stock's single best period.`)
      ].filter(Boolean).map(x => `<li>${x}</li>`).join("")}</ul>`;
  }

  /* 도움말 줄 — el: 신호 표 자리, ex: 상세보기 자리 */
  let H = null, X = null, R = null;
  function help(el, ex) { css(); if (!HR) return false; el.className = "hu"; el.setAttribute("data-noi18n", ""); H = slide(el, panel, days()); if (ex) { X = ex; ex.className = "hu"; ex.setAttribute("data-noi18n", ""); ex.innerHTML = more(); } return true; }

  /* 황금신호 줄 — 큰 숫자 두 개를 나라별로 */
  function gold(el) {
    css(); if (!HR) return false; el.className = "hu gh-land"; el.setAttribute("data-noi18n", ""); slide(el, l => goldLand(l)); return true;
  }

  /* 적중률 순위표 */
  function rank(land) {
    css(); if (land) setHitLand(land);
    openModal(`<div class="hu pop" data-noi18n><h3>${K("적중률 순위", "Hit-rate ranking")}</h3><div id="huRank"></div><div class="modal-actions perf-sticky"><button class="primary" onclick="closeModal()">${K("닫기", "Close")}</button></div></div>`);
    R = slide(document.getElementById("huRank"), l => { const B = hitBoard(l === "kr", S.h) || [], a = HR.c[l].n;
      return `<p class="c"><b>${K(`${ln(l)} 기준`, ln(l))}</b> · ${K(`매수신호 ${dl(S.h)} 오른 비율 · 표본 ${HR_MIN}건 이상 ${B.length}종목(전체 ${a})`, `share up ${dl(S.h)} after a Buy signal · ${B.length} of ${a} stocks with ${HR_MIN}+ cases`)}<br>${span(l)} · ${made()} · ${K("비용 뺀 평균", "after costs")}</p>${list(B)}`; }, days());
  }

  document.addEventListener("click", e => {
    const q = s => e.target.closest && e.target.closest(s); let b;
    if ((b = q("[data-huh]"))) { S.h = +b.dataset.huh; document.querySelectorAll(".hu [data-huh]").forEach(x => x.setAttribute("aria-pressed", +x.dataset.huh === S.h)); [H, R].forEach(o => { if (o && o.host.isConnected) o.draw(); }); if (X && X.isConnected) X.innerHTML = more(); }
    else if ((b = q("[data-hurank]"))) rank(b.dataset.hurank);
    else if ((b = q("[data-hugo]"))) { closeModal(); gotoStock(b.dataset.hugo, "overall"); }
  });
  window.HU = { help, gold, rank, slide, _s: S };
})();
