/* weekly-more.js — 주간 브리핑의 한눈 요약·테마·종목·요일별 강약 (2027-01-01 · 표시 전용)
   자료는 tools/weekly-extra.js가 저장된 종가로 센 backtest/weekly/wx-<날짜>.json 하나다. 여기서 새로 판정하지 않는다.
   자료가 없으면 이 칸만 비고 나머지 브리핑은 그대로 보인다. 발행본(wr-*.json)은 건드리지 않는다.
   - 테마는 가격으로 본 상대강도다. 실제 자금 이동을 확인한 것이 아니므로 '순환매 확정'이라고 쓰지 않는다.
   - 주간 등락과 '지금 신호'는 서로 다른 값이라 늘 따로 적는다. */
(function () {
  "use strict";
  if (window.WX || !window.WR) return;
  const X = window.WR._, { K, EN, esc, ok, foldX, seg, ST, mdS, stockOf } = X;
  const D = I => (ST.wx || {})[I.id] || null;
  const MK = [["us", "미국", "US"], ["kr", "한국", "Korea"]], mkN = m => m === "us" ? K("미국", "US") : K("한국", "Korea"), ixN = m => m === "us" ? K("S&amp;P500", "S&amp;P 500") : "KODEX 200";
  const rd = v => Math.round((Math.abs(v) + 1e-9) * 10) / 10, sg = v => (rd(v) ? (v > 0 ? "+" : "−") : "") + rd(v).toFixed(1), pct = (v, u) => ok(v) ? `<b class="${rd(v) ? (v > 0 ? "up" : "dn") : ""}">${sg(v)}${u || "%"}</b>` : "—";
  const shortN = n => n.replace(/^원자재·/, ""), nm = n => `<span>${esc(shortN(n))}</span>`, josa = (w, a, b) => { const c = (w || "").charCodeAt(w.length - 1) - 44032; return c >= 0 && c < 11172 && c % 28 ? a : b; };
  const won = (v, d) => { try { return typeof wonTxt === "function" ? `<small class="kw" data-noi18n>${wonTxt(v, d, 1)}</small>` : ""; } catch (e) { return ""; } }, isKr = t => /\.K[SQ]$/.test(t);
  const px = r => isKr(r.t) ? K(`${Math.round(r.px).toLocaleString("en-US")}원`, `₩${Math.round(r.px).toLocaleString("en-US")}`) : `$${r.px.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}${won(r.px, r.d)}`;

  /* ── 결론 한 문장 — 저장된 주간 등락과 1위 테마로만 만든다 ── */
  const top1 = (x, m) => (((x.themes || {})[m] || {}).rows || [])[0];
  function say(I, kr, us) {
    const x = D(I); if (!x || !ok(kr) || !ok(us)) return null;
    const f = v => Math.floor(rd(v)), same = kr * us > 0 && rd(kr) && rd(us), w = kr < 0 ? ["하락", "fell"] : ["상승", "rose"], one = v => !rd(v) ? K("보합", "flat") : v > 0 ? K("상승", "up") : K("하락", "down");
    const a = same ? (f(kr) === f(us) && f(kr) ? K(`한국·미국 모두 ${f(kr)}%대 ${w[0]}`, `Korea and the US both ${w[1]} about ${f(kr)}%`) : K(`한국·미국 모두 ${w[0]}`, `Korea and the US both ${w[1]}`)) : K(`한국 ${one(kr)}, 미국 ${one(us)}`, `Korea ${one(kr)}, US ${one(us)}`);
    const u = top1(x, "us"), k = top1(x, "kr"), un = u && shortN(u.n), kn = k && shortN(k.n);
    return [a, un && kn ? K(`미국은 ${un}, 한국은 ${kn}${josa(kn, "이", "가")} 가장 강했어요`, `Strongest: <span>${esc(un)}</span> in the US, <span>${esc(kn)}</span> in Korea`) : ""];
  }
  /* ── 30초 표 — 강한 테마 · 약한 테마 · 주목 종목 ── */
  function glance(I) {
    const x = D(I); if (!x) return ""; const T = m => x.themes[m].rows, S = m => x.stocks[m];
    const c = (m, tab, n, v, t) => `<td><button type="button" data-wr="wg:${tab}|${m}">${t ? `<span data-noi18n>${esc(EN() ? t : n)}</span>` : nm(n)}${pct(v)}</button></td>`, th = (m, i) => { const r = T(m)[i < 0 ? T(m).length - 1 : 0]; return r ? c(m, "th", r.n, r.r) : "<td>—</td>"; }, st = (m, k) => { const r = (S(m)[k] || [])[0]; return r ? c(m, "st", r.n, r.r, r.t) : "<td>—</td>"; };
    const row = (a, k, f) => `<tr class="${k}"><th scope="row">${a}</th>${f("us")}${f("kr")}</tr>`;
    return `<table class="wx-g"><thead><tr><td></td><th scope="col">${mkN("us")}</th><th scope="col">${mkN("kr")}</th></tr></thead><tbody>${row(K("강한 테마", "Strong"), "a", m => th(m, 0))}${row(K("약한 테마", "Weak"), "b", m => th(m, -1))}${row(K("상승 1위", "Top gainer"), "", m => st(m, "up"))}${row(K("하락 1위", "Top loser"), "", m => st(m, "down"))}</tbody></table>`;
  }

  /* ── 시장 나눠 보기: 좁은 화면은 단추로 하나씩, 넓은 화면은 둘을 나란히 ── */
  const mkOf = V => V.open.mk === "kr" ? "kr" : "us", none = () => `<p class="wr-none">${K("이번 주 테마·종목 집계가 아직 들어오지 않았어요.", "This week’s theme and stock tally is not in yet.")}</p>`;
  const two = (V, f) => `<div class="wx-sw">${seg(mkOf(V), MK.map(([k, a, b]) => [k, K(a, b), "wm"]))}</div><div class="wx-two">${MK.map(([m]) => `<section class="wx-mk${m === mkOf(V) ? " on" : ""}" aria-label="${mkN(m)}"><h4 class="wx-mh">${mkN(m)}</h4>${f(m)}</section>`).join("")}</div>`;
  const gap = m => { const d = K(`${ixN(m)}보다`, `vs ${ixN(m)}`); return d; };
  const FL = { new: ["새로 부상", "Rising"], keep: ["강세 지속", "Still strong"], fade: ["힘 약해짐", "Fading"] }, tag = s => FL[s] ? `<em class="wx-t ${s}">${K(FL[s][0], FL[s][1])}</em>` : "";
  const mv = r => r.pk ? `${K(`지난주 ${r.pk}위`, `was #${r.pk}`)}${r.pk !== r.rk ? ` <span class="${r.pk > r.rk ? "up" : "dn"}">${r.pk > r.rk ? "▲" : "▼"}${Math.abs(r.pk - r.rk)}</span>` : ""}` : "";

  /* 지난주 TOP3와 이번 주 TOP3가 어디서 어디로 갔는지 */
  function slope(T, rv) {                                               /* rv: 이번 주 TOP3 옆에 등락률 */
    const R = T.rows.filter(r => r.pk && (r.rk <= 3 || r.pk <= 3)); if (R.length < 2) return "";
    const rk = [...new Set(R.flatMap(r => [r.rk, r.pk]))].sort((a, b) => a - b), y = v => 42 + rk.indexOf(v) * 34, W = rv ? 356 : 350, x0 = 118, x1 = rv ? 188 : 214, h = y(rk[rk.length - 1]) + 20, top = rk.filter(v => v <= 3).length, sep = top < rk.length ? y(rk[top - 1]) + 17 : 0, cut = s => rv && /^인터넷·소프트웨어$/.test(s) ? "인터넷·SW" : s.length > 8 ? s.slice(0, 8) + "…" : s;
    return `<svg class="wx-sl" viewBox="0 0 ${W} ${h}" role="img" aria-label="${esc(R.map(r => `${shortN(r.n)} ${r.pk}${K("위", "")} → ${r.rk}${K("위", "")}`).join(", "))}">
      <text class="cl" x="${x0}" y="14" text-anchor="middle">${K("지난주", "Last week")}</text><text class="cl on" x="${x1}" y="14" text-anchor="middle">${K("이번 주", "This week")}</text>
      ${sep ? `<line class="sp" x1="0" x2="${W}" y1="${sep}" y2="${sep}"/>` : ""}
      ${R.map(r => { const a = y(r.pk), b = y(r.rk), s = FL[r.st] ? r.st : r.rk < r.pk ? "new" : "fade", c = (x1 - x0) * .48; return `<g class="${s}"><path d="M${x0} ${a}C${x0 + c} ${a} ${x1 - c} ${b} ${x1} ${b}"/><circle cx="${x0}" cy="${a}" r="5"/><circle cx="${x1}" cy="${b}" r="5"/>
        <text class="l${r.pk <= 3 ? " h" : ""}" x="${x0 - 12}" y="${a + 4.5}" text-anchor="end"><tspan class="r">${r.pk}${K("위", "")}</tspan> ${esc(cut(shortN(r.n)))}</text><text class="l${r.rk <= 3 ? " h" : ""}" x="${x1 + 12}" y="${b + 4.5}"><tspan class="r">${r.rk}${K("위", "")}</tspan> ${esc(cut(shortN(r.n)))}</text>${rv && r.rk <= 3 ? `<text class="v ${rd(r.r) ? (r.r > 0 ? "up" : "dn") : ""}" x="${W}" y="${b + 4.5}" text-anchor="end">${sg(r.r)}%</text>` : ""}</g>`; }).join("")}</svg>`;
  }
  const EC = { up: ["개선", "Improving"], mid: ["평소 수준", "Usual"], down: ["둔화", "Slowing"] };
  function why(r, m, x) {
    const e = r.ev || {}, L = [], add = (a, b) => L.push(`<div><dt>${a}</dt><dd>${b}</dd></div>`), no = `<span class="z">${K("자료 없음", "no data")}</span>`;
    add(K("거래량", "Volume"), ok(e.vol) ? `${K(`평소의 <b>${e.vol.toFixed(1)}배</b>`, `<b>${e.vol.toFixed(1)}x</b> normal`)} <small>${K("20일 평균과 비교", "vs 20-day average")}</small>` : no);
    if (m === "us") {
      add(K("옵션 수급", "Options"), e.call ? `${K("콜옵션 비중", "Calls")} ${Math.round(e.call[0])}% → <b>${Math.round(e.call[1])}%</b>${ok(e.opt) ? ` <small>${K(`옵션 선행 ${e.opt}위`, `options rank #${e.opt}`)}</small>` : ""}` : no);
      add(K("실물경제", "Economy"), EC[e.econ] ? `<b>${K(EC[e.econ][0], EC[e.econ][1])}</b>` : no);
      add(K("유동성", "Liquidity"), ok(e.liq) ? K(`유동성 선행 <b>${e.liq}위</b>`, `liquidity rank <b>#${e.liq}</b>`) : no);
    } else add(K("옵션·실물경제", "Options, economy"), `<span class="z">${K("한국 테마는 저장된 자료가 없어요", "not stored for Korean themes")}</span>`);
    return `<dl class="wr-dl">${L.join("")}</dl><div class="wr-tk">${r.tk.map(([t, v]) => { const s = stockOf(t); return `<button type="button" data-wr="go:${esc(t)}">${EN() ? esc(t) : esc((s && s.name) || t)} <small class="${v > 0 ? "up" : "dn"}">${sg(v)}%</small></button>`; }).join("")}</div>`;
  }
  /* 줄 아래 한 줄: 평소와 달라진 근거만(없으면 적지 않는다) */
  function sign(r, m) {
    const e = r.ev || {}, L = []; if (ok(e.vol) && e.vol >= 1.3) L.push(K(`거래량 ${e.vol.toFixed(1)}배`, `volume ${e.vol.toFixed(1)}x`));
    if (m === "us") { if (e.call && Math.abs(e.call[1] - e.call[0]) >= 5) L.push(K(`콜옵션 ${Math.round(e.call[0])}→${Math.round(e.call[1])}%`, `calls ${Math.round(e.call[0])}→${Math.round(e.call[1])}%`)); if (EC[e.econ] && e.econ !== "mid") L.push(K(`실물경제 ${EC[e.econ][0]}`, `economy ${EC[e.econ][1].toLowerCase()}`)); if (ok(e.opt) && e.opt <= 5) L.push(K(`옵션 선행 ${e.opt}위`, `options #${e.opt}`)); if (ok(e.liq) && e.liq <= 5) L.push(K(`유동성 선행 ${e.liq}위`, `liquidity #${e.liq}`)); }
    return L.length ? `<small class="c ev">${L.join(" · ")}</small>` : "";
  }
  function tList(R, m, V, x, mx) {
    return `<ol class="wx-l">${R.map(r => { const id = m + "|" + r.n, on = V.open.wt === id; return `<li${on ? ' class="on"' : ""}><button type="button" data-wr="wt:${esc(id)}" aria-expanded="${on}"><span class="k">${r.rk}</span><span class="n"><b>${nm(r.n)}</b>${tag(r.st)}<small class="c">${mv(r)} · <span class="wx-nb">${K(`${r.up}/${r.k}종목 상승`, `${r.up} of ${r.k} up`)}</span></small></span><span class="v">${pct(r.r)}<small>${K("시장보다", "vs mkt")} ${sg(r.rs)}%p</small></span>${sign(r, m)}</button>${on ? `<div class="wx-d">${why(r, m, x)}</div>` : ""}</li>`; }).join("")}</ol>`;
  }
  const allX = (V, m, T) => foldX(V, "ta" + m, K("전체 테마 순위", "All themes"), K(`${T.n}개`, `${T.n}`), () => `<table class="wr-pt t"><thead><tr><th>${K("테마", "Theme")}</th><th>${K("이번 주", "This week")}</th><th>${K("지난주", "Last week")}</th></tr></thead><tbody>${T.rows.map(r => `<tr><th scope="row">${r.rk}. ${nm(r.n)}</th><td>${pct(r.r)}</td><td>${pct(r.p)}</td></tr>`).join("")}</tbody></table>`);
  const flow3 = T => { const fl = k => { const L = T.rows.filter(r => r.st === k); return `<div><dt>${tag(k)}</dt><dd>${L.length ? L.map((r, i) => `<span class="wx-nb">${nm(r.n)}${i < L.length - 1 ? "," : ""}</span>`).join(" ") : "—"}</dd></div>`; }; return `<dl class="wr-dl wx-fl">${fl("new")}${fl("keep")}${fl("fade")}</dl>`; };
  const how = V => foldX(V, "tb", K("계산 방법", "How it is counted"), "", () => `<p class="wr-t">${K("사이트 관심종목을 테마별로 묶어 주간 등락을 단순 평균했어요. 종목이 2개 이상인 테마만 순위에 넣었고, 레버리지 상품은 1배로 환산했어요. ‘새로 부상’은 지난주 상위 3분의 1 밖에서 안으로 들어온 테마, ‘강세 지속’은 두 주 모두 안, ‘힘 약해짐’은 안에서 밖으로 나간 테마예요.", "Simple average of weekly moves of our watchlist by theme. Themes with two or more stocks only; leveraged products are converted to 1x. “Rising” moved into the top third, “Still strong” stayed, “Fading” dropped out.")}</p>`);
  function themes(I, V) {
    const x = D(I); if (!x) return none();
    return two(V, m => {
      const T = x.themes[m], R = T.rows; if (R.length < 6) return none();
      const fl = k => { const L = R.filter(r => r.st === k); return `<div><dt>${tag(k)}</dt><dd>${L.length ? L.map((r, i) => `<span class="wx-nb">${nm(r.n)}${i < L.length - 1 ? "," : ""}</span>`).join(" ") : "—"}</dd></div>`; };
      return `<h4 class="wr-h4">${K("주도 테마 변화", "How the leaders changed")}<small>${K("지난주 TOP3와 이번 주 TOP3", "last week’s and this week’s top 3")}</small></h4>${slope(T)}
        <h4 class="wr-h4">${K("강한 테마 TOP3", "Strongest 3")}</h4>${tList(R.slice(0, 3), m, V, x)}
        <h4 class="wr-h4">${K("약한 테마 TOP3", "Weakest 3")}</h4>${tList(R.slice(-3).reverse(), m, V, x)}
        <dl class="wr-dl wx-fl">${fl("new")}${fl("keep")}${fl("fade")}</dl>
        ${foldX(V, "ta" + m, K("전체 테마 순위", "All themes"), K(`${T.n}개`, `${T.n}`), () => `<table class="wr-pt t"><thead><tr><th>${K("테마", "Theme")}</th><th>${K("이번 주", "This week")}</th><th>${K("지난주", "Last week")}</th></tr></thead><tbody>${R.map(r => `<tr><th scope="row">${r.rk}. ${nm(r.n)}</th><td>${pct(r.r)}</td><td>${pct(r.p)}</td></tr>`).join("")}</tbody></table>`)}`;
    }) + `<p class="wr-t">${K("가격으로 본 상대강도 변화예요. 실제 자금이 옮겨 갔는지는 확인하지 못했어요.", "This is relative strength by price. Actual money flows are not confirmed.")}</p>${how(V)}`;
  }

  /* ── 개별주 ── */
  const SK = [["up", "상승", "Up"], ["down", "하락", "Down"], ["hold", "버틴 종목", "Held up"], ["worse", "더 내린 종목", "Fell more"], ["lag", "실물 강세", "Strong economy"]];
  const SG = { gold: ["황금신호", "Golden"], opp: ["기회신호", "Opportunity"], pre: ["정밀신호", "Precision"], buy: ["매수신호", "Buy"] };
  /* 최신 호는 지금 사이트 신호(기존 판정 함수 그대로), 지난 호는 발행 때 저장한 신호 */
  let LV = null; const live = t => { try { if (!LV || LV.d !== state.data) { const L = allStocks(); LV = { d: state.data, mm: new Map(currentMultiRanked().map(x => [x.ticker, x])), g: new Set(sbGoldCands(L).map(x => x.s ? x.s.ticker : x.ticker)) }; } const s = stockOf(t); if (!s) return null; const k = LV.g.has(t) ? "gold" : sbDailyTier(s, LV.mm) || ""; return { sg: k === "gold" ? k : k ? (/기회/.test(k) ? "opp" : /정밀/.test(k) ? "pre" : "buy") : null, gr: s.sig ? s.sig.grade : null }; } catch (e) { return null; } };
  const newest = I => !((ST.idx || {}).issues || []).some(i => i.id > I.id && Date.parse(i.publish_at) <= Date.now());
  const sig = r => { const s = SG[r.sg]; return s ? `<b class="wx-s ${r.sg}"><i></i>${K(s[0], s[1])}</b>` : r.gr === 4 ? `<b class="wx-s w">${K("매수관심", "Watch")}</b>` : `<b class="wx-s">${K("중립", "Neutral")}</b>`; };
  const why2 = (k, r, S, m) => k === "hold" ? K(`시장이 내린 ${S.dn}일 중 ${r.k}일 상승`, `rose on ${r.k} of ${S.dn} down days`) : k === "worse" ? K(`시장이 내린 ${S.dn}일 모두 더 하락`, `fell more on all ${S.dn} down days`) : k === "lag" ? K(`60일 주가 시장보다 ${sg(r.q)}%p · 산업 지표 ${r.g[1]}개 중 개선 ${r.g[0]}${r.g[2] ? `·악화 ${r.g[2]}` : ""}`, `60-day ${sg(r.q)}pp vs market · ${r.g[0]} of ${r.g[1]} gauges better${r.g[2] ? `, ${r.g[2]} worse` : ""}`) : "";
  const DEF = (k, S, m) => ({ up: K(`관심종목 ${S.n}개 중 ${S.upn}개가 올랐어요`, `${S.upn} of ${S.n} watchlist stocks rose`), down: K(`관심종목 ${S.n}개 중 ${S.n - S.upn}개가 내리거나 그대로였어요`, `${S.n - S.upn} of ${S.n} did not rise`), hold: K("시장이 내린 날에도 대부분 오른 종목이에요", "Rose on most days the market fell"), worse: K("시장이 내린 날마다 시장보다 더 내렸어요", "Fell more than the market on every down day"), lag: K("산업 지표는 좋은데 주가는 시장보다 뒤처진 종목이에요", "Industry gauges are good but the price lags") })[k];
  function stocks(I, V) {
    const x = D(I), nw = newest(I); if (!x) return none(); const k = SK.some(s => s[0] === V.open.sk) ? V.open.sk : "up";
    return `<div class="wx-sk">${seg(k, SK.map(([v, a, b]) => [v, K(a, b), "ws"]), "lab n5")}</div>` + two(V, m => {
      const S = x.stocks[m], L = k === "lag" ? (S.lag || {}).rows : S[k];
      if (k === "lag" && !S.lag) return `<p class="wr-none">${K("한국은 테마별 실물경제 판정 자료가 없어 고르지 않아요.", "No economy rating for Korean themes, so none are listed.")}</p>`;
      if (!L || !L.length) return `<p class="wr-none">${K("이번 주 해당하는 종목이 없어요.", "None this week.")}</p>`;
      return `<p class="wx-df">${DEF(k, S, m)}</p><ol class="wx-l st">${L.map((r, i) => `<li><button type="button" data-wr="go:${esc(r.t)}"><span class="k">${i + 1}</span><span class="n"><b data-noi18n>${esc(EN() ? r.t : r.n)}</b>${EN() || r.n === r.t ? "" : ` <small data-noi18n>${esc(r.t.replace(/\.K[SQ]$/, ""))}</small>`}<small class="c">${nm(r.c)} · ${px(r)}</small>${why2(k, r, S, m) ? `<small class="c">${why2(k, r, S, m)}</small>` : ""}</span><span class="v">${pct(r.r)}<small>${(z => `${z ? K("지금", "Now") : K("발행 때", "At issue")} ${sig(z || r)}`)(nw ? live(r.t) : null)}</small></span></button>${r.nw ? `<p class="nw"><small>${K("테마 뉴스", "Theme news")}</small> ${/^https?:/.test(r.nw.url || "") ? `<a href="${esc(r.nw.url)}" target="_blank" rel="noopener noreferrer nofollow">${EN() ? "source" : `<span>${esc(r.nw.n)}</span>`}</a>` : `<span>${esc(r.nw.n)}</span>`} <small>${K(`${mdS(r.nw.d)} · 평소의 ${r.nw.x}배`, `${mdS(r.nw.d)} · ${r.nw.x}x normal`)}</small></p>` : ""}</li>`).join("")}</ol>`;
    }) + `<p class="wr-t">${K(`색 숫자는 주간 등락, ‘${nw ? "지금" : "발행 때"}’는 매수 신호 상태예요. 많이 올랐다고 신호가 켜진 것은 아니에요.`, `The percentage is the weekly move; “${nw ? "Now" : "At issue"}” is the signal state. A big gain does not mean a buy signal is on.`)}</p>${k === "lag" ? `<p class="wr-t">${K("산업 지표는 그 업종 전체 자료라 회사 실적과 달라요. 관찰용이에요.", "Gauges cover the whole industry, not the company. Watch only.")}</p>` : ""}`;
  }
  /* ── 그날 강한·약한 테마 ── */
  function dayRow(I, d) {
    const x = D(I), y = x && (x.days || []).find(z => z.d === d.d); if (!y || !(y.us || y.kr)) return "";
    const one = (m, k) => y[m] ? `<span class="p"><small>${mkN(m)}</small> ${nm(y[m][k].n)} ${pct(y[m][k].r)}${y[m][k].t ? ` <small>${(s => esc(EN() ? y[m][k].t[0] : (s && s.name) || y[m][k].t[0]))(stockOf(y[m][k].t[0]))} ${sg(y[m][k].t[1])}%</small>` : ""}</span>` : "";
    return `<div><dt>${K("강한 테마", "Strong")}</dt><dd>${one("us", "hi")}${one("kr", "hi")}</dd></div><div><dt>${K("약한 테마", "Weak")}</dt><dd>${one("us", "lo")}${one("kr", "lo")}</dd></div>`;
  }
  /* ── 로봇이 쉰 이유 — 그날 저장된 신호를 고정 규칙에 비춰 본 것 ── */
  const WY = { tq: ["TQQQ 기회신호 없음", "no TQQQ signal"], bu: ["BULZ 기회신호 없음", "no BULZ signal"], ai: ["AI 종합 분석 관망", "AI composite sat out"], gold: ["황금신호 없음", "no golden signal"], rg: ["중립 국면 · 기회신호 없음", "neutral market, no signal"] };
  const idle = (I, no) => { const r = ((D(I) || {}).robots || []).find(z => z.no === no); if (!r || r.held) return ""; return `${WY[r.why] ? K(WY[r.why][0], WY[r.why][1]) : ""}${r.idle === "cash" ? K(" → 현금 보유", " → cash") : K(" → 나스닥100 보유", " → holds QQQ")}`; };

  function act(a, v, V, I, root) {
    if (a === "wm") V.open.mk = v; else if (a === "ws") V.open.sk = v; else if (a === "wt") V.open.wt = V.open.wt === v ? "" : v;
    else if (a === "wg") { const [t, m] = v.split("|"); V.open.mk = m; window.WB.act("tab", t, V, I, root); return true; } else return false;
    X.redraw(root); return true;
  }
  function css() {
    if (document.getElementById("wxCss")) return; const s = document.createElement("style"); s.id = "wxCss"; s.textContent = `
.wx-nb{white-space:nowrap}.wx-g{width:100%;border-collapse:collapse;table-layout:fixed;font-size:14.5px;font-variant-numeric:tabular-nums}.wx-g thead td{width:98px}.wx-g th{font-weight:500;text-align:left;color:var(--w2);font-size:13px;padding:0}.wx-g thead th{padding:0 0 2px}.wx-g td{padding:0}.wx-g tbody tr+tr :is(th,td){border-top:1px solid var(--wd)}.wx-g button{display:flex;flex-wrap:wrap;align-items:baseline;gap:0 6px;width:100%;min-height:44px;align-content:center;border:0;background:none;padding:5px 4px 5px 0;text-align:left;cursor:pointer;font-size:14.5px;line-height:1.35;color:var(--w1)}.wx-g button>span{font-weight:600;min-width:0}.wx-g button b{font-size:14.5px}
.wx-two{display:block}.wx-mk:not(.on){display:none}.wx-mh{display:none}.wx-sw{margin:12px 0 0;max-width:220px}.wx-sk{margin-top:10px}.wx-sw .wr-seg button{min-height:38px;font-size:14px}
.wx-sl{display:block;width:100%;max-width:430px;height:auto;overflow:visible;margin-top:2px}.wx-sl text{font-family:inherit;letter-spacing:-.04em}.wx-sl .cl{font-size:12.5px;fill:var(--w2)}.wx-sl .cl.on{fill:var(--w1);font-weight:600}.wx-sl .l{font-size:13px;fill:var(--w2)}.wx-sl .l.h{fill:var(--w1);font-weight:600}.wx-sl .r{font-weight:500;fill:var(--w2);font-variant-numeric:tabular-nums}.wx-sl .v{font-size:13.5px;font-weight:700;font-variant-numeric:tabular-nums}.wx-sl .v.up{fill:var(--wu)}.wx-sl .v.dn{fill:var(--wn)}.wx-sl .sp{stroke:var(--w3);stroke-dasharray:3 4;opacity:.5}.wx-sl path{fill:none;stroke-width:2.4;stroke-linecap:round}.wx-sl circle{stroke:var(--wb);stroke-width:2}.wx-sl .new path{stroke:var(--wu)}.wx-sl .new circle{fill:var(--wu)}.wx-sl .fade path{stroke:var(--wn)}.wx-sl .fade circle{fill:var(--wn)}.wx-sl .keep path{stroke:var(--w3)}.wx-sl .keep circle{fill:var(--w3)}
.wx-t{font-style:normal;font-size:12px;font-weight:600;white-space:nowrap;margin-left:6px}.wx-t.new{color:var(--wu)}.wx-t.fade{color:var(--wn)}.wx-t.keep{color:var(--w2)}.wx-fl .wx-t{margin:0;font-size:13.5px}.wx-fl{margin-top:10px}.wr .wx-fl>div{align-items:baseline}
.wx-l{list-style:none;margin:0;padding:0}.wx-l li+li{border-top:1px solid var(--wd)}.wx-l button{display:grid;grid-template-columns:18px minmax(0,1fr) auto;gap:0 8px;width:100%;border:0;background:none;padding:10px 0;text-align:left;cursor:pointer;align-items:start;color:var(--w1)}.wx-l .k{font-size:14px;line-height:1.55;color:var(--w2);font-variant-numeric:tabular-nums}.wx-l .n{min-width:0;font-size:15px;line-height:1.45}.wx-l .n>b{font-weight:600}.wx-l small{font-size:12.5px;color:var(--w2);font-weight:400}.wx-l .n>small:last-child,.wx-l small.c{display:block}.wx-l .v{text-align:right;font-variant-numeric:tabular-nums;white-space:nowrap}.wx-l .v>b{font-size:16px;line-height:1.36}.wx-l .v>small{display:block}.wx-l .kw{margin-left:5px}.wx-d{padding:0 0 12px 26px}.wr .wx-d .wr-dl>div{padding:6px 0;grid-template-columns:76px minmax(0,1fr)}.wx-d .wr-tk{margin-top:8px}.wx-d .wr-tk small{font-size:12.5px;margin-left:2px}.wx-d .wr-tk small.up{color:var(--wu)}.wx-d .wr-tk small.dn{color:var(--wn)}
.wx-l .wr-tk button{display:inline-block;width:auto;padding:0 12px}.wx-l small.ev{color:var(--w1);grid-column:2/-1}.wx-l .nw{margin:-4px 0 10px 26px;font-size:13px;line-height:1.5;color:var(--w1)}.wx-l .nw a{color:inherit;text-underline-offset:3px;text-decoration-color:var(--w3)}.wx-df{margin:12px 0 2px!important;font-size:13.5px;color:var(--w2)}
.wx-s{font-size:12.5px;font-weight:600;color:var(--w2)}.wx-s i{display:inline-block;width:7px;height:7px;border-radius:50%;margin-right:3px;vertical-align:1px}.wx-s.gold{color:#8a6a00}.wx-s.opp{color:#7d52cb}.wx-s.pre{color:#2a68cb}.wx-s.buy{color:#13815d}.wx-s.w{color:var(--w1)}.wx-s.gold i{background:var(--sg-gold)}.wx-s.opp i{background:var(--sg-opp)}.wx-s.pre i{background:var(--sg-pre)}.wx-s.buy i{background:var(--sg-buy)}html[data-theme="dark"] .wx-s.gold{color:#ebc02b}html[data-theme="dark"] .wx-s.opp{color:#b497f0}html[data-theme="dark"] .wx-s.pre{color:#7eb0f5}html[data-theme="dark"] .wx-s.buy{color:#50c69d}
.wb-dl .p{display:block}.wb-dl .p b{font-weight:600}
@media (min-width:660px){.wx-sw{display:none}.wx-two{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:0 32px}.wx-mk:not(.on){display:block}.wr .wx-mh{display:block;margin:16px 0 0;font-size:16px;font-weight:700}.wx-sk{max-width:460px}}
@media (max-width:379px){.wx-g thead td{width:84px}.wx-g button,.wx-g button b{font-size:14px}.wx-sk .wr-seg.lab button{letter-spacing:-.07em}}`;
    document.head.appendChild(s);
  }
  css();
  window.WX = { D, say, glance, themes, stocks, dayRow, idle, act, _: { two, slope, tag, why, sign, shortN, nm, josa, px, sig, live, newest, allX, flow3, ixN, mkN, pct, sg, rd, how } };
})();
