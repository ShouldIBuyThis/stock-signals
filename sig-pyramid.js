/* 신호 4단계 한눈에 보기 — 도움말 맨 위 줄을 펼칠 때만 받는다(2026-12-31 사용자 선택: 3안 떠 있는 층).
   표시만 한다. 새 계산식 없음 — 숫자는 전부 사이트가 이미 쓰는 값에서 읽는다:
     3년 검증 = HR(국가별 적중률 · 기본 미국, 위 탭으로 한국) · 못 받으면 VALID_BT.table(도움말 승률표와 같은 파일) · 최근 실제 기록 = strategyValidation() · 황금신호 = GOLD_3Y, GOLD_CASES + goldOutcome()
   층의 위아래는 '조건이 얼마나 까다로운가'이지 수익 순서가 아니다. */
(() => {
  const EN = () => window.__LANG === "en", T = (ko, en) => (EN() ? en : ko), E = s => String(s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const tr = s => { try { return EN() && window.__i18n && window.__i18n.tr ? window.__i18n.tr(s) || s : s; } catch (e) { return s; } };
  const K = ["gold", "opp", "pre", "buy"];
  const N = k => ({ gold: T("황금신호", "Golden signal"), opp: T("기회신호", "Opportunity signal"), pre: T("정밀신호", "Precision signal"), buy: T("매수신호", "Buy signal") }[k]);
  const NS = k => EN() ? N(k).replace(" signal", "") : N(k);
  const S = k => ({ gold: T("겹침까지 확인", "Overlap confirmed"), opp: T("공포장, 덜 오른 자리", "Fearful market dip"), pre: T("과열을 걸러낸 자리", "Overheating removed"), buy: T("눌림목 또는 바닥 반등", "Dip or rebound") }[k]);
  const M = k => ({
    gold: T("아래 세 신호 중 하나가 켜진 날, 반등 조짐까지 같은 날 겹친 자리예요.", "One of the three signals below is on, and a sign of a rebound shows up the same day."),
    opp: T("시장이 겁먹었을 때, 아직 많이 오르지 않은 종목을 골라낸 자리예요.", "In a fearful market, a stock that has not run up yet."),
    pre: T("매수신호 가운데 이미 달아오른 종목을 한 번 더 걸러낸 자리예요.", "Buy signals with the already overheated names filtered out."),
    buy: T("오르다 잠시 쉬는 자리나, 많이 떨어진 뒤 반등하는 자리예요.", "A pause in an uptrend, or a rebound after a big fall.")
  }[k]);
  /* 조건 — index.html의 실제 판정과 같은 값. 산식을 바꾸면 여기도 함께 고친다(tools/test-signal-names.js가 숫자를 대조한다) */
  const C = k => ({
    gold: [T("그날 <b>매수·정밀·기회신호</b> 중 하나가 켜짐", "One of <b>Buy, Precision or Opportunity</b> is on that day"), T("같은 날 <b>상승 캔들 신호</b>가 함께 나옴", "A <b>bullish candle signal</b> appears the same day"), T("국장은 상승 캔들 대신 <b>볼린저밴드 위치 10 이하</b>여도 인정", "Korea: <b>Bollinger position 10 or below</b> also counts instead of the candle"), T("미장은 나스닥이나 그 종목이 <b>기회신호</b>이고, 장중 5분봉에서 <b>다시 돌파</b>해야 확정", "US: Nasdaq or the stock itself must be an <b>Opportunity signal</b>, and the 5-minute chart must <b>break out again</b>")],
    opp: [T("<b>매수신호</b>가 켜짐", "<b>Buy signal</b> is on"), T("나스닥 변동성지수(VXN) <b>25 이상</b>", "Nasdaq volatility index (VXN) <b>25 or higher</b>"), T("볼린저밴드 위치 <b>80 이하</b>", "Bollinger position <b>80 or below</b>"), T("당일 상승 <b>2% 이하</b>, 3일 누적 <b>5% 이하</b>", "Up <b>2% or less</b> on the day and <b>5% or less</b> over 3 days")],
    pre: [T("<b>매수신호</b>가 켜짐", "<b>Buy signal</b> is on"), T("볼린저밴드 위치 <b>68 이하</b>", "Bollinger position <b>68 or below</b>"), T("RSI <b>60 이하</b>", "RSI <b>60 or below</b>"), T("당일 상승률과 거래량도 함께 확인", "Same-day change and volume are checked too")],
    buy: [T("<b>추세 눌림목</b>과 <b>바닥 반등</b>을 따로 채점", "<b>Trend dips</b> and <b>rebounds</b> are scored separately"), T("둘 중 하나라도 가장 높은 <b>5등급</b>이면 켜짐", "It turns on when either one reaches the top <b>grade 5</b>"), T("이동평균선·볼린저밴드·RSI·거래량 등으로 채점", "Scored with moving averages, Bollinger Bands, RSI, volume and more")]
  }[k]);
  const CN = k => k === "opp" ? T("정밀신호를 꼭 거치는 건 아니에요. 반등만으로 켜진 종목은 조건이 더 붙어요.", "It does not have to pass Precision first. Rebound-only names face extra conditions.") : "";

  /* ── 자료 — 화면에 이미 있는 값만 모은다. 없으면 null로 두고 '자료 부족'이라고 적는다 ── */
  let memo = null;
  const kr = t => /\.K[SQ]$/.test(t), rate = a => { const w = a.filter(v => v > 1).length, l = a.filter(v => v < -1).length; return { n: a.length, w, l, rate: w + l ? Math.round(w / (w + l) * 100) : null }; };
  function data() {
    const key = [state.data, state.overrides, VALID_BT, GOLD_CASES, HR, hitLand]; if (memo && memo.k.every((v, i) => v === key[i])) return memo.v;
    const D = { bt: null, live: null, days: null, gold: null, cases: {} };
    /* 국가별 — 같은 자료(HR)에서 고른 나라만. 한 달 평균도 그 나라 관심종목 기준이다 */
    try { if (HR && HR.c[hitLand]) { const o = HR.c[hitLand].s, f = k => Object.fromEntries(Object.entries(o[k]).map(([h, c]) => [h, { n: c[0], rate: c[1], net: c[3] }])), ms = (new Date(HR.to) - new Date(HR.from)) / 864e5; D.hr = { l: hitLand, n: HR.c[hitLand].n, gold: f("gold"), opp: f("strict"), pre: f("multi"), buy: f("strong"), base: f("base"), mon: ms / 30.44, yr: Math.round(ms / 365) }; } } catch (e) { D.hr = null; }
    try { if (D.hr) D.bt = D.hr; else if (VALID_BT && VALID_BT.table) { const t = VALID_BT.table; D.bt = { opp: t.strict, pre: t.multi, buy: t.strongBuy, base: t.baseline, mon: (new Date(VALID_BT.to) - new Date(VALID_BT.from)) / 864e5 / 30.44, yr: Math.round((new Date(VALID_BT.to) - new Date(VALID_BT.from)) / 864e5 / 365) }; } } catch (e) { D.bt = null; }
    const nm = t => { const s = allStocks().find(x => x.ticker === t); return ((typeof GOLD_KR_LABEL !== "undefined" && GOLD_KR_LABEL[t]) || (s && s.name) || t).replace(/^.*\((KODEX .*)\)$/, "$1"); };
    const chart = (t, d) => { try { const s = allStocks().find(x => x.ticker === t), o = s && goldOutcome(s, d); if (!o || o.i < 0 || o.entry == null) return null; const a = Math.max(0, o.i - 8); return { i: o.i - a, D: o.D.slice(a, o.i + 8), r5: o.r5 }; } catch (e) { return null; } };
    const one = (t, d, r3, back) => { const c = chart(t, d); return c ? { t, d, r3, r5: c.r5, back: !!back, i: c.i, D: c.D, nm: nm(t) } : null; };
    let ev = [];
    try {
      ev = GOLD_CASES.events.filter(e => goldRankOk(e.ticker) && goldMarketOk({ ticker: e.ticker }, e.date, e.tier)).map(e => { const s = allStocks().find(x => x.ticker === e.ticker); return s ? { e, o: goldOutcome(s, e.date) } : null; }).filter(Boolean);
      const ds = ev.map(x => x.e.date).sort(), r = h => rate(ev.filter(x => x.o["r" + h] != null).map(x => x.o["r" + h]));
      if (ev.length) D.gold = { n: ev.length, live: ev.filter(x => x.e.src === "원장").length, days: new Set(ds).size, min: ds[0], max: ds[ds.length - 1], 3: r(3), 5: r(5), 10: r(10) };
      const up = ev.filter(x => x.o.r3 > 1).sort((a, b) => b.o.r3 - a.o.r3), dn = ev.filter(x => x.o.r3 != null && x.o.r3 < -1).sort((a, b) => a.e.date < b.e.date ? 1 : a.e.date > b.e.date ? -1 : a.o.r3 - b.o.r3);
      D.cases.gold = [up.find(x => kr(x.e.ticker)), up.find(x => !kr(x.e.ticker)), dn[0]].filter(Boolean).map(x => one(x.e.ticker, x.e.date, x.o.r3, x.e.src !== "원장")).filter(Boolean);
    } catch (e) { D.gold = D.gold || null; }
    try {
      const v = strategyValidation(), P = v._phaseRows, strict = h => (P.multi[h] || []).filter(r => r.tier === 1);
      D.live = { opp: v._strict, pre: v.multi, buy: v._strongBuy, base: v._baseline };
      const dd = a => { const m = {}; a.forEach(r => { m[r.date] = (m[r.date] || 0) + 1; }); const d = Object.keys(m).sort(), top = d.slice().sort((x, y) => m[y] - m[x])[0]; return a.length ? { n: a.length, d: d.length, min: d[0], max: d[d.length - 1], top: [top, m[top]] } : null; };
      D.days = { opp: dd(strict(1)), pre: dd(P.multi[1] || []), buy: dd(P.strongBuy[1] || []) };
      /* 사례 — 황금신호와 앞 층에서 보여 준 것은 빼고, 그 층에만 해당하는 기록에서 오른 것 둘(국장 1·미장 1) + 가장 최근에 내린 것 하나 */
      const id = r => r.ticker + "|" + r.date, used = new Set(ev.map(x => id(x.e))), inPre = new Set((P.multi[3] || []).map(id));
      [["buy", (P.strongBuy[3] || []).filter(r => !inPre.has(id(r)))], ["opp", strict(3)], ["pre", (P.multi[3] || []).filter(r => r.tier !== 1)]].forEach(([k, a]) => {
        const up = a.filter(r => r.ret > 1 && !used.has(id(r))).sort((x, y) => y.ret - x.ret), dn = a.filter(r => r.ret < -1).sort((x, y) => y.date < x.date ? -1 : y.date > x.date ? 1 : x.ret - y.ret);
        const p = [up.find(r => kr(r.ticker)), up.find(r => !kr(r.ticker))].filter(Boolean); p.forEach(r => used.add(id(r)));
        D.cases[k] = p.concat(dn[0] || []).map(r => one(r.ticker, r.date, r.ret, false)).filter(Boolean);
      });
    } catch (e) { D.live = null; D.days = null; }
    /* 사례 묶음마다 오른 것·내린 것이 몇 개인지는 그릴 때 센다 */
    memo = { k: key, v: D }; return D;
  }

  /* ── 그리기 ── */
  const st = { sel: null, src: "bt", open: null, mv: "" };
  const nf = v => Number(v).toLocaleString(EN() ? "en-US" : "ko-KR"), md = s => { const a = String(s).split("-"); return +a[1] + "/" + +a[2]; }, pc = v => (v > 0 ? "+" : "") + v.toFixed(1) + "%";
  const none = () => `<p class="nt">${T("자료가 아직 부족해요.", "Not enough data yet.")}</p>`;
  /* 한 달 평균 = 3년 검증 건수 ÷ 그 기간의 달 수. 황금신호는 도움말에 적힌 '1년에 약 40번, 한 달 3~4번' */
  const ld = D => D.hr ? (D.hr.l === "kr" ? T("한국", "Korea") : T("미국", "US")) : "", p1 = v => (Math.round(v * 10) / 10).toFixed(1) + "%";
  const perM = (D, k) => k === "gold" && !D.hr ? 3.4 : D.bt ? D.bt[k][1].n / D.bt.mon : null;
  const perT = (D, k) => { const v = perM(D, k); return v == null ? "–" : k === "gold" && !D.hr ? T("3~4건", "3–4") : v < 12 ? T(`약 ${Math.max(1, Math.round(v))}건`, `about ${Math.max(1, Math.round(v))}`) : T(`약 ${Math.round(v / 5) * 5}건`, `about ${Math.round(v / 5) * 5}`); };
  const cond = k => `<ul class="cd">${C(k).map(x => `<li>${x}</li>`).join("")}</ul>${CN(k) ? `<p class="nt">${CN(k)}</p>` : ""}`;
  const freq = (D, k) => {
    const top = perM(D, "buy"), L = D.days && D.days[k], g = D.gold; if (!top) return none();
    const h = K.map(x => `<div class="${x === k ? "me" : ""}"><span>${NS(x)}</span><i style="width:${Math.max(2, perM(D, x) / top * 100)}%"></i><span>${perT(D, x)}</span></div>`).join("");
    const real = k === "gold" ? (g ? T(`실제 기록: ${md(g.min)}~${md(g.max)}에 ${g.n}건, ${g.days}거래일(당시 화면 기록 ${g.live}건 + 나중에 재현 ${g.n - g.live}건)`, `Recent record: ${g.n} cases on ${g.days} trading days, ${md(g.min)}–${md(g.max)} (${g.live} seen live + ${g.n - g.live} recreated later)`) : "")
      : L ? T(`실제 기록: ${md(L.min)}~${md(L.max)}에 ${nf(L.n)}건, ${L.d}거래일. ${md(L.top[0])} 하루에만 ${L.top[1]}건이 몰렸어요.`, `Recent record: ${nf(L.n)} cases on ${L.d} trading days, ${md(L.min)}–${md(L.max)}. ${L.top[1]} of them came on ${md(L.top[0])} alone.`) : "";
    return `<div class="fq">${h}</div><p class="nt">${D.hr ? T(`${ld(D)} 관심종목 ${D.hr.n}개에서 한 달 평균. 약 ${D.hr.yr}년 검증 자료 기준이에요.${k === "gold" && D.hr.l === "us" ? " 장중 확인 조건을 빼고 센 수라 실제로는 더 적어요." : ""}`, `Monthly average across ${D.hr.n} ${ld(D)} stocks, from about ${D.hr.yr} years of backtest data.${k === "gold" && D.hr.l === "us" ? " Counted without the intraday condition, so real signals are fewer." : ""}`) : T(`관심종목 전체에서 한 달 평균. 약 ${D.bt.yr}년 검증 자료 기준이에요.`, `Monthly average across the whole watchlist, from about ${D.bt.yr} years of backtest data.`)}</p>${real ? `<p class="nt">${real}</p>` : ""}`;
  };
  const hr = (l, r, b, n) => r == null ? `<div class="hr"><span>${l}</span><span class="tr"></span><b>–</b><small>${T(nf(n || 0) + "건", nf(n || 0))}</small></div>` : `<div class="hr"><span>${l}</span><span class="tr"><i style="width:${r}%"></i>${b != null ? `<u style="left:${b}%"></u>` : ""}</span><b>${r}%</b><small>${T(nf(n) + "건", nf(n))}</small></div>`;
  const dl = d => T(d + "일 뒤", d + (d === 1 ? " day" : " days"));
  const hit = (D, k) => {
    const real = st.src === "live"; let h = "", n = "";
    if (k === "gold" && (real || !D.hr)) {
      if (real) { const g = D.gold; if (g) { h = [3, 5, 10].map(d => hr(dl(d), g[d].rate, D.live && D.live.base[d] ? D.live.base[d].rate : null, g[d].n)).join("");
        n = T(`${md(g.min)}~${md(g.max)} 기록이고 나중에 재현한 ${g.n - g.live}건이 섞여 있어요.`, `${md(g.min)}–${md(g.max)}, including ${g.n - g.live} recreated later.`) + (g[10].rate != null && g[10].rate < 50 ? T(` 10거래일 뒤에는 오른 것보다 내린 것이 많았어요(오름 ${g[10].w}건, 내림 ${g[10].l}건).`, ` After 10 trading days more had fallen than risen (${g[10].w} up, ${g[10].l} down).`) : ""); } }
      else { const G = [[T("미장", "US"), GOLD_3Y.us], [T("국장", "Korea"), GOLD_3Y.kr]]; h = G.map(([m, o]) => [3, 5, 10].map(d => hr(T(`${m} ${d}일`, `${m} ${d}d`), o["r" + d], null, o.n)).join("")).join("");
        n = (GOLD_3Y.kr.n < 50 ? T(`국장 ${GOLD_3Y.kr.n}건은 표본이 적어 방향만 참고하세요. `, `Korea has only ${GOLD_3Y.kr.n} cases, so read it as direction only. `) : "") + T("3년 자료에는 장중 확인 조건이 빠져 있어요.", "The intraday condition is missing from the 3-year data."); } }
    else { const Q = real ? D.live : D.bt; if (Q) { h = (real || D.hr ? [1, 3, 5, 10] : [1, 3, 5]).map(d => { const q = Q[k][d] || {}, b = Q.base[d] || {}; return hr(dl(d), q.rate, b.rate, q.n); }).join("");
      n = (!real && D.hr && k === "gold" && D.hr.l === "us" ? T("3년 자료에는 장중 확인 조건이 빠져 있어요. ", "The intraday condition is missing from the 3-year data. ") : "") + (k === "pre" ? T("기회신호까지 합친 기록이에요. ", "Opportunity signals are included. ") : k === "buy" ? T("정밀·기회신호까지 합친 기록이에요. ", "Precision and Opportunity signals are included. ") : "") + (real ? T("최근 60거래일 동안 실제로 켜진 신호의 결과예요.", "Results of signals that actually fired over the last 60 trading days.") : T("지금 관심종목으로 과거 3년을 다시 계산한 값이라 실제보다 좋게 나올 수 있어요.", "Recalculated over the past 3 years with today's watchlist, so it can look better than reality.")); } }
    return `<div class="sg" role="group" aria-label="${T("자료 고르기", "Choose data")}"><button type="button" data-src="bt" aria-pressed="${!real}">${T("3년 검증", "3-year test")}</button><button type="button" data-src="live" aria-pressed="${real}">${T("최근 실제 기록", "Recent record")}</button></div>${D.hr ? `<p class="nt ld">${real ? T("미국과 한국을 합친 기록이에요.", "US and Korea combined.") : T(`<b>${ld(D)} ${D.hr.n}종목 기준</b> · ${md(HR.made.slice(0, 10))} 검증`, `<b>${D.hr.n} ${ld(D)} stocks</b> · checked ${md(HR.made.slice(0, 10))}`)}</p>` : ""}${h ? h + `<p class="nt">${k === "gold" && !real && !D.hr ? "" : T("세로선은 신호 없이 아무 날이나 샀을 때예요. ", "The vertical line is buying on any day without a signal. ")}${n}${T(" ±1% 안은 빼고 셌어요.", " Moves within ±1% are left out.")}</p>` : none()}`;
  };
  const spark = c => { const W = 104, H = 54, R = c.D, lo = Math.min(...R.map(r => r[3])), hi = Math.max(...R.map(r => r[2])), y = v => +(5 + (hi - v) / (hi - lo || 1) * (H - 10)).toFixed(1), w = W / R.length;
    return `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${T("신호일 앞뒤 일봉", "Daily candles around the signal")}"><rect x="${(c.i * w).toFixed(1)}" y="0" width="${w.toFixed(1)}" height="${H}" fill="var(--c)" opacity=".2" rx="2"/>${R.map((r, i) => { const x = +(i * w + w / 2).toFixed(1), f = r[4] >= r[1] ? "var(--up)" : "var(--dn)"; return `<path d="M${x} ${y(r[2])}V${y(r[3])}" stroke="${f}"/><rect x="${(x - w * .32).toFixed(1)}" y="${Math.min(y(r[1]), y(r[4]))}" width="${(w * .64).toFixed(1)}" height="${Math.max(1, Math.abs(y(r[1]) - y(r[4]))).toFixed(1)}" fill="${f}"/>`; }).join("")}</svg>`; };
  const cases = (D, k) => { const a = D.cases[k] || []; if (!a.length) return none(); const u = a.filter(c => c.r3 > 0).length, d = a.length - u;
    return `<div class="cs">${a.map(c => `<div><div><b>${E(EN() ? tr(c.nm) : c.nm)}</b><span>${T(`${md(c.d)} 신호, ${c.back ? "나중에 재현" : "당시 기록"}`, `${md(c.d)}, ${c.back ? "recreated later" : "recorded live"}`)}</span><em class="${c.r3 > 0 ? "u" : "d"}">${dl(3)} ${pc(c.r3)}</em>${c.r5 != null ? `<span>${dl(5)} ${pc(c.r5)}</span>` : ""}</div>${spark(c)}</div>`).join("")}</div>
      <p class="nt">${T(`많이 오른 사례 ${u}건과 최근 내린 사례 ${d}건을 골랐어요. 색칠한 날이 신호가 켜진 날이에요.`, `${u} strong gainer${u === 1 ? "" : "s"} and ${d} recent loser${d === 1 ? "" : "s"}, hand-picked by size and date. The shaded day is the signal day.`)}</p>`; };
  const top3 = (D, k) => D.hr ? (D.bt[k][3].rate != null ? p1(D.bt[k][3].rate) : "–") : k === "gold" ? (a => a[0] === a[1] ? a[0] + "%" : a.join("~") + "%")([GOLD_3Y.us.r3, GOLD_3Y.kr.r3].sort((x, y) => x - y)) : D.bt && D.bt[k][3].rate != null ? D.bt[k][3].rate + "%" : "–";
  const VIEW = { fq: freq, ht: hit, cs: cases };
  function html() {
    const D = data(), k = st.sel, at = K.indexOf(k), cx = 108, sz = [28, 52, 78, 104], top = [48, 98, 156, 220];
    const g = K.map((x, i) => { const r = sz[i], y = top[i], q = r * .5, z = 20, on = k === x, ly = i ? y + z / 2 : 38, lx = cx + (i ? r : 22);
      const f = i ? `<polygon class="t" points="${cx},${y - q} ${cx + r},${y} ${cx},${y + q} ${cx - r},${y}" fill="color-mix(in srgb,var(--a) 72%,#fff)"/><polygon points="${cx - r},${y} ${cx},${y + q} ${cx},${y + q + z} ${cx - r},${y + z}" fill="var(--a)"/><polygon points="${cx + r},${y} ${cx},${y + q} ${cx},${y + q + z} ${cx + r},${y + z}" fill="var(--b)"/>`
        : `<polygon class="t" points="${cx},4 ${cx - r},${y} ${cx},${y + q}" fill="var(--a)"/><polygon points="${cx},4 ${cx + r},${y} ${cx},${y + q}" fill="var(--b)"/>`;
      return `<g class="sl${on ? " on" : ""}" data-k="${x}" data-pick="${x}" tabindex="0" role="button" aria-expanded="${on}" aria-label="${N(x)}, ${S(x)}"><rect x="0" y="${i ? y - 26 : 0}" width="360" height="${i ? 62 : 70}" fill="transparent"/>${f}<path d="M${lx + 4} ${ly}H224" stroke="var(--c)" stroke-width="1.2"/><text x="229" y="${ly - 1}" font-size="16" font-weight="700" fill="var(--ct)">${NS(x)}</text><text x="229" y="${ly + 16}" font-size="12.5" fill="var(--t2)">${S(x)}</text></g>`; }).reverse().join("");
    const tile = (id, a, b) => `<button type="button" data-tile="${id}" aria-expanded="${st.open === id}"><small>${a}</small><b>${b}</b></button>`;
    return `<div class="w${k ? " has" : ""}"><div><svg class="iso" viewBox="0 0 360 296">${g}</svg><p class="cap">${T("위로 갈수록 조건이 까다로워 드물게 나와요.<br>수익을 보장하는 순서는 아니에요.", "Higher layers have stricter rules and appear less often.<br>The order does not promise higher returns.")}</p></div>${k ? `<div class="sh"><div class="hd"><button type="button" class="ar" data-go="-1" aria-label="${T("위 단계", "Layer above")}"${at ? "" : " disabled"}><i></i></button><div>${K.map(x => `<button type="button" data-k="${x}" data-pick="${x}" data-keep="1" aria-label="${N(x)}" aria-current="${x === k}"><i></i></button>`).join("")}</div><button type="button" class="ar n" data-go="1" aria-label="${T("아래 단계", "Layer below")}"${at < 3 ? "" : " disabled"}><i></i></button></div>
      <div class="rl${st.mv}"><section data-k="${k}"><h4>${N(k)}</h4><p class="mean">${M(k)}</p>${cond(k)}${D.hr ? `<div class="sg ld" role="group" aria-label="${T("나라 고르기", "Choose a market")}">${[["us", T("미국", "US")], ["kr", T("한국", "Korea")]].map(([v, t]) => `<button type="button" data-land="${v}" aria-pressed="${D.hr.l === v}">${t}</button>`).join("")}</div>` : ""}<div class="tls">${tile("fq", T("한 달에", "Per month"), perT(D, k))}${tile("ht", T("3일 뒤 상승", "Up after 3d"), top3(D, k))}${tile("cs", T("과거 사례", "Past cases"), T((D.cases[k] || []).length + "건", (D.cases[k] || []).length))}</div>${st.open ? `<div class="gp">${VIEW[st.open](D, k)}</div>` : ""}</section></div></div>` : ""}</div>`;
  }
  let host = null;
  document.addEventListener("hitland", () => { if (host && host.isConnected) draw(); });
  const draw = () => { if (!host) return; try { host.innerHTML = html(); } catch (e) { host.innerHTML = none(); if (window.console) console.error("sig-pyramid", e); } st.mv = ""; };
  const go = d => { const j = K.indexOf(st.sel) + d; if (K[j]) { st.sel = K[j]; st.mv = d > 0 ? " nx" : " pv"; draw(); } };
  const pick = b => { const k = b.dataset.pick, keep = b.dataset.keep; st.sel = st.sel === k && !keep ? null : k; st.open = null; draw(); const f = host.querySelector(keep ? `.hd [data-pick="${k}"]` : `g[data-pick="${k}"]`); if (f) f.focus({ preventScroll: true }); };
  function css() { if (document.getElementById("sgpCss")) return; const s = document.createElement("style"); s.id = "sgpCss"; s.textContent = CSS; document.head.appendChild(s); }
  /* el = 도움말 줄 안의 빈 칸. sel을 주면 그 층을 펼친 채로 연다(첫 화면 신호 설명에서 넘어올 때) */
  window.sigPyramid = (el, sel) => {
    css(); if (sel && K.includes(sel)) { st.sel = sel; st.open = null; } host = el; el.className = "sgp"; el.setAttribute("data-noi18n", ""); draw();
    if (el.dataset.on) return; el.dataset.on = "1"; let x0 = null, y0 = 0;
    el.addEventListener("click", e => { const q = s => e.target.closest(s); let b; if ((b = q("[data-land]"))) setHitLand(b.dataset.land); else if ((b = q("[data-src]"))) { st.src = b.dataset.src; draw(); } else if ((b = q("[data-tile]"))) { st.open = st.open === b.dataset.tile ? null : b.dataset.tile; draw(); } else if ((b = q("[data-go]"))) go(+b.dataset.go); else if ((b = q("[data-pick]"))) pick(b); });
    el.addEventListener("keydown", e => { if ((e.key === "Enter" || e.key === " ") && e.target.matches("g[data-pick]")) { e.preventDefault(); pick(e.target); } });
    /* 설명 카드를 옆으로 밀면 다음 층 */
    el.addEventListener("touchstart", e => { x0 = e.target.closest(".sh") ? e.touches[0].clientX : null; y0 = e.touches[0].clientY; }, { passive: true });
    el.addEventListener("touchend", e => { if (x0 === null) return; const dx = e.changedTouches[0].clientX - x0, dy = e.changedTouches[0].clientY - y0; x0 = null; if (Math.abs(dx) > 48 && Math.abs(dx) > Math.abs(dy) * 1.6) go(dx < 0 ? 1 : -1); }, { passive: true });
  };
  const CSS = `.sgp{--t1:#111827;--t2:#4b5563;--t3:#6b7280;--ln:#e5e9f0;--sf:#f5f7fa;--bg:#fff;--up:#d93d43;--dn:#2f6fed;
 --gold:var(--sg-gold);--opp:var(--sg-opp);--pre:var(--sg-pre);--buy:var(--sg-buy);--gold-s:var(--ss-gold);--opp-s:var(--ss-opp);--pre-s:var(--ss-pre);--buy-s:var(--ss-buy);color:var(--t1);font-size:15px;line-height:1.5;word-break:keep-all;-webkit-tap-highlight-color:transparent}
html[data-theme="dark"] .sgp{--t1:#eef2f8;--t2:#bcc6d4;--t3:#a0abbc;--ln:#313c4d;--sf:#202938;--bg:#171e29;--up:#ff7a7a;--dn:#7ea8ff;}
.sgp *{box-sizing:border-box}.sgp button{font:inherit;color:inherit;background:none;border:0;padding:0;margin:0;cursor:pointer;text-align:left}
.sgp :focus-visible{outline:2px solid var(--pre);outline-offset:2px;border-radius:8px}
.sgp .cap{margin:6px 0 0;font-size:13px;color:var(--t3);text-align:center}
.sgp [data-k=gold]{--c:var(--gold);--cs:var(--gold-s);--ct:var(--st-gold);--a0:#EBC02B;--b0:#cb9d12;--tx:#3a2a05}.sgp [data-k=opp]{--c:var(--opp);--cs:var(--opp-s);--ct:var(--st-opp);--a0:#9067D8;--b0:#6f47b8;--tx:#fff}
.sgp [data-k=pre]{--c:var(--pre);--cs:var(--pre-s);--ct:var(--st-pre);--a0:#397BDF;--b0:#265fb9;--tx:#fff}.sgp [data-k=buy]{--c:var(--buy);--cs:var(--buy-s);--ct:var(--st-buy);--a0:#13815D;--b0:#0d6447;--tx:#fff}
.sgp [data-k]{--a:var(--a0);--b:var(--b0)}.sgp .has [data-pick]:not(.on){--a:color-mix(in srgb,var(--a0) 52%,var(--bg));--b:color-mix(in srgb,var(--b0) 52%,var(--bg))}
.sgp .has [data-pick]:not(.on){--tx:color-mix(in srgb,var(--b0) 45%,#000)}html[data-theme="dark"] .sgp .has [data-pick]:not(.on){--tx:#fff}
.sgp h4{margin:0;font-size:18px;font-weight:700;letter-spacing:-.01em;color:var(--ct)}.sgp h5{margin:0 0 6px;font-size:13px;font-weight:600;color:var(--t3)}
.sgp .mean{margin:4px 0 0;font-size:15.5px;font-weight:500}.sgp ul.cd{list-style:none;margin:0;padding:0;display:grid;gap:5px}
.sgp ul.cd li{position:relative;padding-left:16px;font-size:14px;color:var(--t2)}.sgp ul.cd li:before{content:"";position:absolute;left:2px;top:.62em;width:5px;height:5px;border-radius:50%;background:var(--c)}
.sgp ul.cd b{color:var(--t1);font-weight:600}.sgp .nt{margin:8px 0 0;font-size:12.5px;color:var(--t3)}
.sgp .fq{display:grid;gap:7px}.sgp .fq div{display:grid;grid-template-columns:${T('62px','80px')} minmax(0,1fr) 82px;gap:8px;align-items:center;font-size:13px;color:var(--t3)}.sgp .fq i{display:block;height:8px;border-radius:4px;background:var(--ln)}.sgp .fq .me{color:var(--t1);font-weight:600}.sgp .fq .me i{background:var(--c)}.sgp .fq span:last-child{text-align:right;font-variant-numeric:tabular-nums}
.sgp .sg{display:inline-flex;background:var(--sf);border-radius:9px;padding:3px;margin-bottom:10px}.sgp .sg button{padding:6px 12px;border-radius:7px;font-size:13px;color:var(--t3);min-height:32px}.sgp .sg button[aria-pressed=true]{background:var(--bg);color:var(--t1);font-weight:600;box-shadow:0 1px 3px rgba(16,24,40,.12)}
.sgp .sg.ld{margin:14px 0 0}.sgp .sg.ld+.tls{margin-top:8px}.sgp .nt.ld{margin:0 0 6px}
.sgp .hr{display:grid;grid-template-columns:58px minmax(0,1fr) 52px 50px;gap:8px;align-items:center;font-size:13px;color:var(--t2);padding:5px 0}.sgp .hr .tr{position:relative;height:10px;border-radius:5px;background:var(--ln)}.sgp .hr .tr i{position:absolute;inset:0 auto 0 0;border-radius:5px;background:var(--c)}.sgp .hr .tr u{position:absolute;top:-3px;bottom:-3px;width:2px;background:var(--t1);border-radius:1px}
.sgp .hr b{white-space:nowrap;font-size:15px;color:var(--t1);text-align:right;font-variant-numeric:tabular-nums}.sgp .hr small{font-size:12px;color:var(--t3);text-align:right;font-variant-numeric:tabular-nums}
.sgp .cs{display:grid;gap:0}.sgp .cs>div{display:grid;grid-template-columns:minmax(0,1fr) 104px;gap:12px;align-items:center;padding:10px 0;border-top:1px solid var(--ln)}.sgp .cs>div:first-child{border-top:0;padding-top:2px}
.sgp .cs b{display:block;font-size:14.5px;font-weight:600}.sgp .cs span{display:block;font-size:12.5px;color:var(--t3)}.sgp .cs em{font-style:normal;font-size:15px;font-weight:700}.sgp .cs em.u{color:var(--up)}.sgp .cs em.d{color:var(--dn)}.sgp .cs svg{display:block;width:104px;height:54px}
.sgp svg text{font-family:inherit}
.sgp{position:relative}.sgp .iso{display:block;width:100%;max-width:400px;margin:0 auto}.sgp .sl{cursor:pointer;transition:transform .25s;outline:0}.sgp .sl.on{transform:translateX(-7px)}.sgp .sl:focus-visible .t{stroke:var(--t1);stroke-width:2}
.sgp .sh{border:1px solid var(--ln);border-radius:18px;margin-top:10px;background:var(--bg);box-shadow:0 -6px 24px rgba(16,24,40,.07);overflow:hidden}.sgp .hd{display:flex;align-items:center;gap:4px;padding:8px 8px 0}.sgp .hd div{display:flex;flex:1;justify-content:center;gap:4px}.sgp .hd div button{padding:0 6px;min-width:26px;min-height:40px;display:grid;place-items:center}.sgp .hd div i{width:9px;height:9px;border-radius:50%;background:var(--ln)}.sgp .hd div [aria-current=true] i{width:22px;border-radius:5px;background:var(--c)}
.sgp .ar{width:44px;height:40px;display:grid!important;place-items:center}.sgp .ar:disabled{opacity:.25}.sgp .ar i{width:9px;height:9px;border-left:1.8px solid var(--t2);border-bottom:1.8px solid var(--t2);transform:rotate(45deg)}.sgp .ar.n i{transform:rotate(225deg)}
.sgp .rl{padding:4px 16px 14px;touch-action:pan-y;overflow:hidden}.sgp .rl.nx>*{animation:sgpn .22s ease-out}.sgp .rl.pv>*{animation:sgpp .22s ease-out}@keyframes sgpn{from{transform:translateX(28px);opacity:.2}}@keyframes sgpp{from{transform:translateX(-28px);opacity:.2}}.sgp ul.cd{margin-top:12px}.sgp .tls{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px;margin:14px 0 0}.sgp .tls button{min-height:62px;padding:9px 6px;border-radius:12px;background:var(--sf);text-align:center;border:1.5px solid transparent}.sgp .tls button[aria-expanded=true]{background:var(--cs);border-color:var(--c)}.sgp .tls small{display:block;font-size:12.5px;color:var(--t3)}.sgp .tls b{font-size:15px;font-weight:700}.sgp .gp{padding-top:14px}
.sgp{container-type:inline-size}
@container(min-width:640px){.sgp .w.has{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1.1fr);gap:28px;align-items:start}.sgp .has .sh{margin-top:0}}
@media(prefers-reduced-motion:reduce){.sgp *{transition:none!important}}`;
})();
