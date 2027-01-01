/* 종목 종합 분석 — 장바구니 총평 · 사이트 AI 비서 · Gemini에 보내는 자료가 함께 쓰는 한 곳.
   이미 계산된 값과 기존 판정 함수(__muKit·__cuKit)만 읽는다. 점수·가중치·새 확률을 만들지 않고, 등급·순위·원장에는 쓰지 않는다.
   순서는 '전체 자료 확인 → 특이점만 고르기 → 종합 해석'. 특이점 = 새로 켜진 신호 · 사이트가 이미 쓰는 구간을 벗어난 값 · 그 종목과 테마의 지난 기록에서 드문 움직임.
   평소와 비슷한 값은 총평에서 빼고 '근거 보기'에만 남긴다. 순서만 정해 고르고 점수로 합치지 않는다.
   구간 이름은 사이트가 이미 쓰는 기준(20·60일선 · RSI 30 · 볼린저 20 · 스토캐스틱 20 · 골든크로스)으로 '지금 위치'를 말할 뿐이다. */
(() => {
  "use strict";
  const M = window.__muKit, C = window.__cuKit; if (!M || !C) return;
  const K = M.K, L = M.L, md = M.md, CU = C.CU, LV = "https://raw.githubusercontent.com/ShouldIBuyThis/stock-signals/main/";
  const EN = () => !!K(0, 1), tr = v => { try { return EN() && window.__i18n && window.__i18n.tr ? window.__i18n.tr(v) || v : v; } catch (e) { return v; } };
  const ok = has, sg = (v, d) => (v > 0 ? "+" : "") + Number(v).toFixed(d == null ? 1 : d) + "%", r0 = v => Math.round(v), r1 = v => Math.round(v * 10) / 10;
  const bare = h => { const d = document.createElement("div"); d.innerHTML = String(h == null ? "" : h); return d.textContent.replace(/[\p{Extended_Pictographic}\uFE0F]/gu, "").replace(/\s+/g, " ").trim(); };
  const nm = v => bare(tr(M.clean(v)).replace(/\s*\((?:사이트 판정|site grade)\)/i, "")), name = s => (EN() ? tr(s.name || s.ticker) : s.name || s.ticker);
  /* 조사: 마지막 글자의 받침 */
  const JM = { L: 1, M: 1, N: 1, R: 1 }, bat = w => { const c = String(w).replace(/[)\]\s'’"%]+$/, "").slice(-1); if (/[가-힣]/.test(c)) return (c.charCodeAt(0) - 44032) % 28; if (/[0-9]/.test(c)) return "013678".includes(c) ? 1 : 0; return JM[c.toUpperCase()] ? 1 : 0; };
  const jo = (w, a, b) => w + (bat(w) ? a : b);

  /* ── 함께 쓰는 시장 자료: 처음 필요할 때 한 번만 받는다 ── */
  const EX = { fin: null, px: null, gpr: null, news: null, sz: null, szTry: 0, p: null, bad: false };
  function more() {
    if (EX.p) return EX.p; const get = n => [LV + "backtest/" + n, "backtest/" + n].reduce((q, u) => q.catch(() => fetch(u, { cache: "no-cache" }).then(r => { if (!r.ok) throw 0; return r.json(); })), Promise.reject());
    return (EX.p = Promise.all([window.__envKit ? window.__envKit.load() : 0, get("fin_industry.json").then(v => { EX.fin = v; }, () => { EX.bad = true; }), get("market_banner.json").then(v => { EX.px = v && v.px; EX.gpr = v && v.gpr; EX.news = v && v.news; }, () => { EX.bad = true; })]));
  }
  /* 위성 관측(93KB)은 연결된 테마가 있을 때만 받는다. 관측용이라 긍정·주의에는 쓰지 않는다 */
  const SZ = /^(반도체|반도체·메모리|반도체·파운드리|반도체 장비|2차전지·배터리|자동차·로봇|조선·방산|철강·금속|정유|원자재·유가|전자부품)$/;
  function sat(cat) {
    if (!SZ.test(cat || "")) return null; if (!EX.sz) { if (!EX.szTry) { EX.szTry = 1; const u = "backtest/sat_zones.json"; EX.szP = fetch(LV + u, { cache: "no-cache" }).then(r => { if (!r.ok) throw 0; return r.json(); }).catch(() => fetch(u).then(r => { if (!r.ok) throw 0; return r.json(); })).then(v => { EX.sz = v; document.dispatchEvent(new Event("cu-eco")); }, () => { EX.szTry = 2; }); } return { st: EX.szTry === 2 ? "fail" : "wait" }; }
    const ks = [...new Set(EX.sz.themes.filter(t => t.link.includes(cat)).flatMap(t => t.zones))], Z = ks.map(k => EX.sz.zones[k]).filter(Boolean), out = Z.filter(z => z.st === "up" || z.st === "dn");
    return Z.length ? { st: "ok", n: Z.length, out, asof: EX.sz.meta.asof } : null;
  }
  /* 옵션·경제 + 환율·금융산업 자료가 다 올 때까지(최대 ms) */
  const ready = (ms, cats) => Promise.race([Promise.all([more(), (cats || []).some(c => sat(c) && !EX.sz) ? EX.szP : 0, CU.eco || CU.ecoTry === "fail" ? 0 : new Promise(r => { const q = () => { if (!CU.eco && CU.ecoTry !== "fail") return; document.removeEventListener("cu-eco", q); r(); }; document.addEventListener("cu-eco", q); C.ecoLoad(); q(); })]), new Promise(r => setTimeout(r, ms || 4000))]);

  const hist = (s, n) => { const H = s._hist || s.hist || [], F = (state.data && state.data.hist_fields) || HIST_FIELDS_DEFAULT, ix = k => F.indexOf(k); return H.slice(-n).map(r => (Array.isArray(r) ? { rsi: r[ix("rsi")], bb: r[ix("bb_pos")], k: r[ix("stoch_k")] } : { rsi: r.rsi, bb: r.bb_pos, k: r.stoch_k })); };
  const isLow = r => (ok(r.rsi) && r.rsi <= 30) || (ok(r.bb) && r.bb <= 20) || (ok(r.k) && r.k <= 20);

  /* ── 지금 위치: 추세 약세와 과매도 뒤 반등을 나눈다 ── */
  const ZN = {
    hold: ["실적 영향 구간", "earnings window"], hot: ["과열 구간", "overheated"], up: ["상승 추세", "uptrend"], rec: ["단기 회복 구간", "short-term recovery"], side: ["20일선 위 유지", "holding above the 20-day line"],
    reb: ["과매도 뒤 반등 시도", "rebound attempt after oversold"], low: ["과매도, 반등 확인 전", "oversold, no turn yet"], turn: ["하락 뒤 반등 시도", "rebound attempt after a decline"], dip: ["상승 흐름 속 눌림", "pullback inside a longer uptrend"], weak: ["추세 약세", "weak trend"], na: ["자료 부족", "not enough data"]
  };
  function zone(s, x) {
    const g = s.sig || {}, p = s.price, T1 = [];
    if (g.revGrade === 5) T1.push(K("반등 매수신호", "Rebound Buy signal")); if (s.macd_cross === "golden") T1.push(K("MACD 골든크로스", "MACD golden cross")); if (s.stoch_cross === "golden") T1.push(K("스토캐스틱 상향 교차", "stochastic turning up"));
    if (ok(s.macd_hist) && s.macd_hist > 0 && s.macd_cross !== "golden" && ok(s.ma5) && p > s.ma5) T1.push(K("MACD가 시그널선 위 · 5일선 위", "MACD above signal, price above the 5-day line"));
    const H = hist(s, 10), low = isLow({ rsi: s.rsi, bb: s.bb_pos, k: s.stoch_k }), was = low || H.some(isLow), o = { turn: T1, low, was };
    o.k = s.earnings_hold ? "hold" : !ok(p) || !ok(s.ma20) ? "na" : p > s.ma20 ? (g.overheat ? "hot" : ok(s.ma60) && p < s.ma60 ? "rec" : ok(s.ma5) && ok(s.ma60) && s.ma5 > s.ma20 && s.ma20 > s.ma60 ? "up" : "side")
      : was && T1.length ? "reb" : low ? "low" : T1.length ? "turn" : ok(s.ma60) && p > s.ma60 ? "dip" : "weak";
    o.t = K(ZN[o.k][0], ZN[o.k][1]); return o;
  }
  /* 매수 신호의 성격은 오늘 등급 계산이 이미 나눈 값(반등·추세)을 그대로 읽는다 */
  function kind(s) { const g = s.sig || {}, r = g.revGrade === 5, t = g.pullGrade === 5 || g.breakGrade === 5; return r && t ? K("추세·반등이 함께 맞은", "trend and rebound") : r ? K("반등형", "rebound-type") : t ? K("추세형", "trend-type") : ""; }

  /* ── '평소'와 견주는 도구 — 실제 지난 기록만 쓴다 ── */
  const bars = s => (s.ohlc60 || []).filter(q => q && ok(q[4]));
  /* 마지막 날 종가가 20일선을 넘어섰나(1)·내려왔나(-1). 전날 20일선은 같은 일봉으로 계산 */
  function cross20(s) { const D = bars(s), n = D.length; if (n < 22 || !ok(s.price) || !ok(s.ma20)) return 0; const b0 = D.slice(n - 21, n - 1).reduce((a, q) => a + q[4], 0) / 20, c0 = D[n - 2][4]; return s.price > s.ma20 && c0 <= b0 ? 1 : s.price < s.ma20 && c0 >= b0 ? -1 : 0; }
  /* 마지막 날 움직임이 최근 일봉(최대 60일) 안에서 가장 컸나 */
  function widest(s) { const D = bars(s); if (D.length < 40 || !ok(s.change_1d)) return 0; const v = D.map((q, i) => (i ? (q[4] / D[i - 1][4] - 1) * 100 : 0)), x = v[v.length - 1]; return v.slice(1, -1).every(q => Math.abs(q) < Math.abs(x)) ? D.length : 0; }
  /* 나라별 테마 하루 평균(테마 흐름과 같은 sectorStats · 레버리지 1배 환산 포함)과 최근 5거래일. 두 종목 이상인 테마만 순위를 매긴다 */
  const TC = { k: "", v: null };
  function themes() {
    const V = allStocks().filter(q => !q._benchmark && !/\.HK$/.test(q.ticker)), key = V.length + "|" + V.map(q => q.last_date).sort().slice(-1)[0] + "|" + V.reduce((a, q) => a + (q.change_1d || 0), 0).toFixed(3); if (TC.k === key) return TC.v;
    const day = (l, i) => { const m = new Map(); sectorStats(l.map(q => { if (!i) return q; const D = bars(q), n = D.length - 1 - i; return Object.assign({}, q, { change_1d: n > 0 ? (D[n][4] / D[n - 1][4] - 1) * 100 : null }); })).forEach(q => m.set(q.name, q)); return m; };
    const mk = l => { if (!l.length) return []; const m = [4, 3, 2, 1, 0].map(i => day(l, i)), o = []; m[4].forEach((q, name) => { const v = m.map(z => (z.get(name) || {}).avg); if (q.cnt < 2 || !ok(q.avg)) return; const b = v.slice(0, 4).every(ok) ? v[0] + v[1] + v[2] + v[3] : null; o.push({ name, avg: q.avg, cnt: q.cnt, v, b, turn: b == null ? 0 : b < 0 && q.avg > 0 ? 1 : b > 0 && q.avg < 0 ? -1 : 0 }); }); o.sort((a, b) => b.avg - a.avg).forEach((q, i) => { q.r = i + 1; q.n = o.length; q.p = o.length > 1 ? 1 - i / (o.length - 1) : 1; }); return o; };
    TC.k = key; return (TC.v = { us: mk(V.filter(q => !M.isKr(q))), kr: mk(V.filter(q => M.isKr(q))) });
  }
  const idxOf = s => allStocks().find(q => q.ticker === (/\.KQ$/.test(s.ticker) ? "229200.KS" : "069500.KS"));

  /* 긍정·주의에서 고르는 순서(앞에 있을수록 먼저)와 같은 원인 묶음 — 한 묶음에서는 하나만 말한다 */
  const ORD = { g: ["sig", "id", "rec", "ext", "vo", "ma", "mo", "lv", "ev", "ec", "th"], b: ["er", "dn", "hot", "rk", "ext", "rec", "tr", "ma", "vo", "mo", "lv", "hv", "ev", "ec", "th", "ix", "lev", "sh"] };
  const CA = { ma: "tr", tr: "tr", ec: "th", th: "th", hot: "hot", dn: "dn" }, BK = { dn: "td", tr: "ma", hot: "mo", sh: "bb", ix: "mk", lev: "rk" };
  const sel = (a, w, m, by) => { const o = [], T = a.slice().map((q, i) => [q, ORD[w].indexOf(q.k), i]).sort((x, y) => (x[1] < 0 ? 99 : x[1]) - (y[1] < 0 ? 99 : y[1]) || x[2] - y[2]).map(q => q[0]), cu = q => (q.n || "") + (CA[q.k] || q.k);
    (by ? [1, 0] : [0]).forEach(one => T.forEach(q => { if (o.length >= m || o.includes(q) || o.some(z => cu(z) === cu(q)) || (one && o.some(z => z.n === q.n))) return; o.push(q); })); return o; };

  function brief(s) {
    const x = C.row(s), V = C.lv(s), f = V.f, S = x && x.S, k = C.topKey(x), rk = C.recKey(x), z = zone(s, x), g = s.sig || {}, p = s.price, kr = M.isKr(s), R = M.recOf(s), idx = !!s._benchmark;
    const good = [], bad = [], clash = [], watch = [], miss = [], B = [], G = (a, key, t) => { if (t) a.push({ k: key, t }); }, b = (key, l, t, st) => B.push({ k: key, l, t, st: st || (t ? "ok" : "none") });
    const d20 = ok(p) && ok(s.ma20) ? (p / s.ma20 - 1) * 100 : null, gp = v => (v == null ? null : V.gap(v)), sup = gp(V.sup1), res = gp(V.res1), I0 = M.intraday(s), I = I0 && I0.day >= s.last_date ? I0 : null;

    /* 1 신호 */
    const day = k ? bare(M.onStr(x.on[k], k === "gold")) : "", kd = kind(s), ks = x ? ["gold", "strict", "multi", "strong"].filter(q => x.on[q]) : [], XR = S ? M.xRows(S) : { up: [], dn: [] }, xs = S ? M.xState(S) : "none", xl = S ? M.xLab(S).map(v => bare(v)) : [];
    const upN = XR.up.map(q => nm(q.name)), dnN = XR.dn.filter(q => q.kind !== "caution").map(q => nm(q.name)), cN = S && S.pw && (S.cBull || S.cRisk) ? nm(M.pwName(S.pw)) : "";
    const xt = ["ok", "sig"].includes(xs) ? ` · ${xl[1]}${xl[2] ? `(${bare(xl[2]).replace(/ 외 \d+개| \+\d+/g, "")})` : ""}` : "";
    if (k) G(good, "sig", K(`${jo(L(k), "이", "가")} 켜졌어요${day ? ` (${day}${kd ? " · " + kd : ""})` : kd ? ` (${kd})` : ""}${xt}`, `${L(k)} is on${day ? ` (${day}${kd ? ", " + kd : ""})` : ""}${xt}`));
    else if (upN.length) G(good, "sig", K(`오늘의 신호 ${upN.slice(0, 2).join(", ")}`, `Today's signal: ${upN.slice(0, 2).join(", ")}`)); else if (S && S.cBull && cN) G(good, "sig", K(`캔들 신호 ${cN}`, `Candle signal: ${cN}`));
    if (dnN.length) G(bad, "dn", K(`오늘의 위험 신호 ${dnN.slice(0, 2).join(", ")}`, `Risk signal today: ${dnN.slice(0, 2).join(", ")}`)); if (S && S.cRisk && cN) G(bad, "dn", K(`위험 쪽 캔들 신호 ${cN}`, `Bearish candle signal: ${cN}`));
    b("zn", K("지금 위치", "Position"), `${z.t}${z.was && ["reb", "low", "rec", "turn"].includes(z.k) ? K(` · 최근 10거래일 안에 과매도 기준(RSI 30 · 볼린저 20 · 스토캐스틱 20 이하)에 닿음`, `, touched an oversold line (RSI 30, band 20 or stochastic 20) within 10 days`) : ""}${z.turn.length ? K(` · 돌아서는 지표: ${z.turn.join(", ")}`, `, turning: ${z.turn.join(", ")}`) : ["reb", "low", "turn", "weak", "dip"].includes(z.k) ? K(" · 돌아서는 지표 없음", ", no turning indicator") : ""}`);
    b("sig", K("켜진 신호", "Signals"), idx ? K("지수라서 종목 신호를 만들지 않음", "index — no stock signals") : s.earnings_hold ? K("실적 발표 영향으로 등급 보류", "grade on hold around earnings") : ks.length ? (q => q(ks[0]) + (kd ? ` · ${kd}` : "") + (ks.length > 1 ? K(` (함께 켜진 하위 신호: ${ks.slice(1).map(q).join(", ")})`, ` (lower signals also on: ${ks.slice(1).map(q).join(", ")})`) : ""))(q => `${L(q)} ${bare(M.onStr(x.on[q], q === "gold"))}`) : K("최근 3거래일 안에 켜진 신호 없음", "none in the last 3 trading days"));
    if (g.grade) b("gr", K("현재 등급", "Grade"), `${tr((GRADES || {})[g.grade] || "")}${g.line ? " · " + bare(tr(String(g.line).replace(/^\[[^\]]*\]\s*/, ""))).slice(0, 260) : ""}`);
    if (S) b("td", K("오늘의 신호·캔들 신호·교차", "Today's signals, candle signals, overlap"), [XR.up.length ? K("상승 ", "up: ") + upN.join(", ") : K("오늘 상승 신호 없음", "no up signal today"), dnN.length ? K("위험 ", "risk: ") + dnN.join(", ") : "", cN ? K(`캔들 신호 ${cN}${S.cRisk ? "(위험 쪽)" : ""}`, `candle ${cN}${S.cRisk ? " (risk)" : ""}`) : "", `${xl[1]}${xl[2] ? ` (${xl[2]})` : ""}`].filter(Boolean).join(" · "));

    /* 2 이동평균선 */
    const ab = (n, v) => (ok(v) && ok(p) ? K(`${n}일선 ${f(v)} ${p > v ? "위" : "아래"}(${sg((p / v - 1) * 100)})`, `${n}-day ${f(v)} (${sg((p / v - 1) * 100)})`) : ""), al = ok(s.ma5) && ok(s.ma20) && ok(s.ma60) ? (s.ma5 > s.ma20 && s.ma20 > s.ma60 ? "bull" : s.ma5 < s.ma20 && s.ma20 < s.ma60 ? "bear" : "") : "";
    b("ma", K("이동평균선", "Moving averages"), [ab(5, s.ma5), ab(20, s.ma20), ab(60, s.ma60), ab(120, s.ma120), ab(200, s.ma200), al === "bull" ? K("5·20·60일선 정배열", "5/20/60-day averages stacked up") : al === "bear" ? K("5·20·60일선 역배열", "5/20/60-day averages stacked down") : "", ok(s.ma20_slope) ? K(`20일선 기울기 ${sg(s.ma20_slope)}`, `20-day slope ${sg(s.ma20_slope)}`) : ""].filter(Boolean).join(", "));
    const c20 = cross20(s); if (c20 > 0) G(good, "ma", K(`종가가 20일선 ${jo(f(s.ma20), "을", "를")} 새로 넘었어요`, `Closed back above the 20-day line, ${f(s.ma20)}`)); if (c20 < 0) G(bad, "ma", K(`종가가 20일선 ${f(s.ma20)} 아래로 새로 내려왔어요`, `Closed below the 20-day line, ${f(s.ma20)},`));
    if (z.k === "weak") G(bad, "tr", K(`20일선과 60일선 모두 아래이고 돌아서는 지표가 없어요`, `Below both the 20- and 60-day lines with no turning indicator`)); if (z.k === "low") G(bad, "tr", K("과매도지만 아직 돌아서는 지표가 없어요", "Oversold, but nothing has turned yet"));
    if (ok(s.w_ma20_pos)) b("wk", K("주봉·월봉", "Weekly and monthly"), K(`주봉 RSI ${ok(s.w_rsi) ? r0(s.w_rsi) : "–"} · 20주선 대비 ${sg(s.w_ma20_pos)}${ok(s.w_streak) && s.w_streak ? ` · 주봉 ${Math.abs(s.w_streak)}주 연속 ${s.w_streak > 0 ? "상승" : "하락"}` : ""}${ok(s.m_ma6_pos) ? ` · 6개월선 대비 ${sg(s.m_ma6_pos)}` : ""}`, `weekly RSI ${ok(s.w_rsi) ? r0(s.w_rsi) : "–"}, ${sg(s.w_ma20_pos)} vs the 20-week average${ok(s.m_ma6_pos) ? `, ${sg(s.m_ma6_pos)} vs the 6-month average` : ""}`));

    /* 3 RSI·MACD·스토캐스틱 */
    const mw = s.macd_cross === "golden" ? K("골든크로스", "golden cross") : s.macd_cross === "dead" ? K("데드크로스", "dead cross") : ok(s.macd_hist) ? (s.macd_hist > 0 ? K("시그널선 위", "above signal") : K("시그널선 아래", "below signal")) : "";
    b("mo", K("RSI·MACD·스토캐스틱", "RSI, MACD, stochastic"), [ok(s.rsi) ? `RSI ${r0(s.rsi)}${s.rsi >= 70 ? K("(과열 기준 70 이상)", " (overbought, 70+)") : s.rsi <= 30 ? K("(과매도 기준 30 이하)", " (oversold, ≤30)") : ""}` : "", mw ? `MACD ${mw}${s.macd_zero ? K(s.macd_zero === "above" ? "(0선 위)" : "(0선 아래)", s.macd_zero === "above" ? " (above zero)" : " (below zero)") : ""}` : "", ok(s.stoch_k) ? K(`스토캐스틱 ${r0(s.stoch_k)}${s.stoch_cross === "golden" ? " 상향 교차" : s.stoch_cross === "dead" ? " 하향 교차" : ""}`, `stochastic ${r0(s.stoch_k)}${s.stoch_cross === "golden" ? " turning up" : s.stoch_cross === "dead" ? " turning down" : ""}`) : ""].filter(Boolean).join(" · "));
    if (z.turn.length && (["reb", "turn"].includes(z.k) || (s.macd_cross === "golden" && !["hold", "hot"].includes(z.k)))) { const w = z.turn.filter(t => !/매수신호|Buy signal/.test(t)); if (w.length) G(good, "mo", K(`${["up", "side"].includes(z.k) ? "상승" : "돌아서는"} 지표 — ${w.slice(0, 2).join(", ")}`, `${["up", "side"].includes(z.k) ? "Up" : "Turning up"}: ${w.slice(0, 2).join(", ")}`)); }
    if (s.macd_cross === "dead") G(bad, "mo", K("MACD 데드크로스가 나왔어요", "MACD made a dead cross")); if (ok(s.rsi) && s.rsi >= 70) G(bad, "hot", K(`RSI ${r0(s.rsi)}로 과열 기준(70)을 넘었어요`, `RSI ${r0(s.rsi)} is above the overbought line (70)`));

    /* 4 볼린저밴드·캔들 모양 */
    const c = C.shape(s), bw = !ok(s.bb_pos) ? "" : s.bb_pos >= 100 ? K("밴드 위로 벗어남", "above the band") : s.bb_pos >= 80 ? K("상단 부근", "near the upper band") : s.bb_pos <= 0 ? K("밴드 아래로 벗어남", "below the band") : s.bb_pos <= 20 ? K("하단 부근", "near the lower band") : K("가운데", "middle");
    b("bb", K("볼린저밴드·캔들 모양", "Bollinger band, candle shape"), [ok(s.bb_pos) ? K(`밴드 위치 ${r0(s.bb_pos)}(0 하단 · 100 상단, ${bw})`, `band position ${r0(s.bb_pos)} (0 lower, 100 upper; ${bw})`) : "", c ? K(`마지막 봉 ${bare(c.l)}(${c.v[1]})`, `last candle ${bare(tr(c.l))} (${c.v[2]})`) : ""].filter(Boolean).join(" · "));
    if (c && c.v[0] === "r") G(bad, "sh", K(`마지막 봉 모양이 나쁜 쪽이에요(${bare(c.l)})`, `The last candle is on the bad side (${bare(tr(c.l))})`));

    /* 5 거래량 — 문턱은 기존 점검표와 같다(1.5배 이상 · 0.8배 미만) */
    b("vo", K("거래량", "Volume"), ok(s.vol_ratio) ? K(`20일 평균의 ${r1(s.vol_ratio)}배`, `${r1(s.vol_ratio)}x the 20-day average`) : "");
    if (ok(s.vol_ratio) && s.vol_ratio >= 1.5) { if (s.change_1d >= 0) G(good, "vo", K(`거래량이 평소의 ${r1(s.vol_ratio)}배로 늘며 올랐어요`, `Rose on ${r1(s.vol_ratio)}x normal volume`)); else G(bad, "vo", K(`거래량이 평소의 ${r1(s.vol_ratio)}배로 늘며 내렸어요`, `Fell on ${r1(s.vol_ratio)}x normal volume`)); }
    const wd = widest(s); if (ok(s.change_1d)) b("ext", K("마지막 날 움직임", "Last-day move"), K(`${sg(s.change_1d)}${wd ? ` · 최근 ${wd}거래일 중 가장 큰 폭` : ""}`, `${sg(s.change_1d)}${wd ? `, the largest in ${wd} trading days` : ""}`)); if (wd) G(s.change_1d > 0 ? good : bad, "ext", K(`하루 ${sg(s.change_1d)}, 최근 ${wd}거래일 중 가장 크게 움직였어요`, `${sg(s.change_1d)} in a day, its largest move in ${wd} trading days`));

    /* 6 지지·저항 — 가까움의 기준도 기존 점검표와 같다(지지 5% · 저항 3%) */
    const at = (v, q) => `${f(v)}(${sg(q)})`;
    b("lv", K("지지·저항", "Support and resistance"), [V.sup1 != null ? K(`지지 20일 저점 ${at(V.sup1, sup)}`, `support (20-day low) ${at(V.sup1, sup)}`) : "", V.sup2 != null && V.sup2 !== V.sup1 ? K(`60일 저점 ${at(V.sup2, gp(V.sup2))}`, `60-day low ${at(V.sup2, gp(V.sup2))}`) : "", V.res1 != null ? K(`저항 20일 고점 ${at(V.res1, res)}`, `resistance (20-day high) ${at(V.res1, res)}`) : K("20일 고점 위라 가까운 저항 없음", "above the 20-day high, no nearby resistance"), V.res2 != null && V.res2 !== V.res1 ? K(`60일 고점 ${at(V.res2, gp(V.res2))}`, `60-day high ${at(V.res2, gp(V.res2))}`) : "", ok(s.pct_from_high) ? K(`52주 고점 대비 ${sg(s.pct_from_high)}`, `${sg(s.pct_from_high)} from the 52-week high`) : "", ok(s.pct_from_low) ? K(`52주 저점 대비 ${sg(s.pct_from_low)}`, `${sg(s.pct_from_low)} from the 52-week low`) : ""].filter(Boolean).join(", "));
    if (sup != null && sup <= 0 && sup >= -5) G(good, "lv", K(`가까운 지지 ${f(V.sup1)}까지 ${Math.abs(sup)}%라 기준을 잡기 쉬워요`, `Support ${f(V.sup1)} is ${Math.abs(sup)}% away`)); if (res != null && res >= 0 && res <= 3) G(bad, "lv", K(`바로 위 저항 ${f(V.res1)}까지 ${res}%예요`, `Resistance ${f(V.res1)} is only ${res}% above`));

    /* 7 이 종목의 과거 기록 */
    const rec = [], q5 = R && (R[rk || "strong"] || {}), h5 = q5 && (q5[5] || q5["5"]), rl = L(rk || "strong"); ["strong", "strict", "multi"].forEach(q => { const w = R && R[q]; if (!w || !w.signals) return; const c1 = [1, 3, 5, 10, 20].map(h => [h, w[h] || w[String(h)]]).filter(y => y[1] && y[1].n && ok(y[1].rate)).map(y => K(`${y[0]}거래일 ${r0(y[1].rate)}%(${y[1].n}건)`, `${y[0]}d ${r0(y[1].rate)}% (${y[1].n})`)); if (c1.length) rec.push(`${L(q)} ${c1.join(", ")}`); });
    if (!idx) b("rec", K("이 종목의 신호 뒤 오른 비율(과거 기록)", "Share that rose after this stock's signals (past)"), rec.join(" / ")); const hn = h5 && h5.n && ok(h5.rate) ? h5 : null;
    if (k && hn) { const t = K(`과거 ${rl} 뒤 5거래일에 오른 비율 ${r0(hn.rate)}%(${hn.n}건)`, `After past ${rl} signals it rose in 5 days ${r0(hn.rate)}% of the time (${hn.n} cases)`); if (hn.n < 15) { G(bad, "rec", K(`이 종목의 과거 신호 기록이 ${hn.n}건뿐이라 비율을 믿기 어려워요`, `Only ${hn.n} past signals here, too few to rely on`)); bad[bad.length - 1].few = hn.n; } else if (hn.rate >= 55) G(good, "rec", t); else if (hn.rate < 50) G(bad, "rec", t); }
    else if (k) G(bad, "rec", K(`이 종목의 ${rl} 과거 기록이 아직 없어요`, `No past ${rl} record for this stock yet`));

    /* 8 장중 */
    const ie = CU.idErr.get(s.ticker), vw = I ? bare(M.vwS(I)) : ""; if (!idx) b("id", K("장중 신호·VWAP", "Intraday signal, VWAP"), I ? `${I.sig ? K(`검증 적중률 ${(+I.sig.hit).toFixed(1)}% 신호 있음(${I.sig.at || ""})`, `signal with a ${(+I.sig.hit).toFixed(1)}% validated hit rate (${I.sig.at || ""})`) : I.scanned ? K("적중률 55% 이상 신호 없음", "no signal at 55%+") : K("신호 확인 전", "not checked")} · ${vw}` : "", I ? "ok" : ie && ie !== "…" ? "fail" : "wait");
    const fl4 = I ? M.idFlow(s, I) : null; if (fl4) b("fl", K("장중 흐름", "Intraday flow"), fl4.q.map(q => `${q[1]}(${q[2]})`).join(", "));
    if (I && I.sig) G(good, "id", K(`장중 신호가 있어요(검증 적중률 ${(+I.sig.hit).toFixed(1)}%)`, `An intraday signal is on (validated hit rate ${(+I.sig.hit).toFixed(1)}%)`));

    /* 9 테마 */
    const TM = themes()[kr ? "kr" : "us"], tq = TM.find(q => q.name === s.category), one = !tq && (() => { try { return sectorStats(allStocks().filter(q => !q._benchmark)).find(q => q.name === s.category); } catch (e) { return null; } })(), fl = tq ? tq.avg : one && ok(one.avg) ? one.avg : null;
    const PR = allStocks().filter(q => q.category === s.category && !q._benchmark && M.isKr(q) === kr), pn = PR.filter(q => C.topKey(C.row(q))).length, cat = tr(s.category || "–"), nat = kr ? K("국장", "Korean") : K("미장", "US"), tpos = tq ? K(`${nat} 테마 ${tq.n}개 중 ${tq.r}위`, `#${tq.r} of ${tq.n} ${nat} themes`) : "";
    b("th", K("테마", "Theme"), K(`${cat}${fl == null ? "" : ` · 당일 평균 ${sg(fl)}`}${tpos ? ` · ${tpos}` : ""}${tq && tq.b != null ? ` · 앞 4거래일 ${sg(tq.b)}` : ""} · 같은 테마 ${PR.length}종목 중 신호 ${pn}종목`, `${cat}${fl == null ? "" : `, ${sg(fl)} that day`}${tpos ? `, ${tpos}` : ""}${tq && tq.b != null ? `, prior 4 days ${sg(tq.b)}` : ""}, ${pn} of ${PR.length} peers have a signal`));
    if (tq && !idx) { const mt = tq.turn ? K(` (앞 4거래일 ${sg(tq.b)}에서 방향이 바뀜)`, ` (reversing ${sg(tq.b)} over the prior 4 days)`) : "";   /* 상위·하위 25%는 옵션·경제 표와 같은 구간 */
      if (tq.p >= .75 && fl > 0) G(good, "th", K(`${cat} 테마가 ${sg(fl)}로 ${tpos}예요${mt}`, `Its theme (${cat}) is ${tpos} at ${sg(fl)}${mt}`)); else if (tq.p <= .25 && fl < 0) G(bad, "th", K(`${cat} 테마가 ${sg(fl)}로 ${tpos}예요${mt}`, `Its theme (${cat}) is ${tpos} at ${sg(fl)}${mt}`));
      else if (k && PR.length > 2 && pn >= 2 && pn >= PR.length / 2) G(good, "th", K(`같은 테마 ${PR.length}종목 중 ${pn}종목에 신호가 켜졌어요`, `${pn} of ${PR.length} peers also have a signal`)); }

    /* 10 옵션·경제 순위 — 순위는 관측 자료다. 좋은 점이 아니라 근거와 엇갈림에만 쓴다 */
    const E0 = CU.eco, X0 = CU.cross; let eco = "", ec = null;
    if (E0 && X0) { const l = C.links(s)[0], h = l && (((E0.heat[l.mk] || {}).rows) || []).find(q => q.key === l.key);
      const aw = q => (window.BB && window.BB.ai ? window.BB.ai(q) : { k: "기준 미충족", e: "Bar not met" });
      if (l) { const cell = h ? E0.heat.cols.map(q => [tr(q.lab), h.cells[q.k]]).filter(q => q[1] && q[1].r).map(q => `${q[0]} ${K(`${q[1].r}위/${q[1].n}`, `#${q[1].r}/${q[1].n}`)}`) : [], rks = (E0.core || []).concat(E0.sub || []).map(q => { const r = (q.rows || []).find(w => w.key === l.key); return r ? K(`${q.title} ${r.rank}위${r.pick ? "(이번 선정)" : q.abstain ? `(${aw(q).k})` : ""}${q.ind && q.ind.win != null ? ` — 순위 방식의 과거 적중률 ${q.ind.win}%·${q.ind.n}건` : ""}`, `${tr(q.title)} #${r.rank}${r.pick ? " (picked)" : q.abstain ? ` (${aw(q).e.toLowerCase()})` : ""}${q.ind && q.ind.win != null ? `, method's past hit rate ${q.ind.win}%, ${q.ind.n} cases` : ""}`) : ""; }).filter(Boolean);
        eco = `${tr(l.name)} — ${cell.join(", ") || K("순위 자료 없음", "no ranks")}${rks.length ? " / " + rks.slice(0, 4).join(" / ") : K(" / 핵심·보조 순위에는 없음", " / not on the ranking lists")}`; ec = h && h.cells; } }
    /* 테마 경제 환경 — 공식 통계가 최근 5년 평소와 다른지(관측 자료). 개선·악화일 때만 특이점에 올린다. 평소 수준은 근거에만 두고, 자료 부족은 중립이나 악화로 바꾸지 않고 미확인으로 센다 */
    const VK = window.__envKit, v0 = !idx && VK && VK.get() ? VK.pick(s, X0 ? C.links(s) : []) : null, vd = v0 && (v0.st === "up" || v0.st === "down");
    if (!idx && VK) b("ev", K("테마 경제 환경", "Theme's economic backdrop"), v0 ? v0.t : "", v0 ? (v0.st === "na" ? "na" : "ok") : VK.state() === "fail" ? "fail" : "wait");
    if (vd) { const up = v0.st === "up", L2 = VK.causes(v0.e, 2, up ? 1 : -1).map(q => `${q.name} ${q.val}`).join(", "); G(up ? good : bad, "ev", K(`${VK.nameS(v0.e)} 산업의 공식 통계가 평소보다 ${up ? "좋아요" : "나빠요"}(${L2})`, `Official data for ${VK.nameS(v0.e)} is ${up ? "better" : "worse"} than usual (${L2})`)); }
    /* 실물경제는 위 네 가지 상태로만 말한다. 예전 실물경제 순위도 같은 통계에서 나와, 여기서 또 세면 같은 원인을 두 번 말하게 된다 */
    if (ec) { const ks5 = ["econ", "opt", "tech", "ai", "liq"].filter(q => !(v0 && q === "econ")), hi = ks5.filter(q => ec[q] && ec[q].c === "s"), lo = ks5.filter(q => ec[q] && ec[q].c === "w"), lb = a => a.map(q => tr((E0.heat.cols.find(y => y.k === q) || {}).lab || q)).join("·"), ln = tr((C.links(s)[0] || {}).name || "");
      if (hi.length >= 3) G(good, "ec", K(`${ln} 테마는 ${lb(hi)} 순위가 함께 상위예요(관측)`, `${ln} ranks high on ${lb(hi)} together (observation)`)); else if (lo.length >= 3) G(bad, "ec", K(`${ln} 테마는 ${lb(lo)} 순위가 함께 하위예요(관측)`, `${ln} ranks low on ${lb(lo)} together (observation)`));
      if (v0 && v0.st === "up" && lo.includes("tech")) G(clash, "ec", K(`${VK.nameS(v0.e)} 산업의 공식 통계는 평소보다 좋은데 주가 흐름 순위는 하위예요`, `${VK.nameS(v0.e)}: better official data than usual, weak price rank`)); else if (v0 && v0.st === "down" && hi.includes("tech")) G(clash, "ec", K(`${VK.nameS(v0.e)} 산업의 공식 통계는 평소보다 나쁜데 주가 흐름 순위는 상위예요`, `${VK.nameS(v0.e)}: worse official data than usual, strong price rank`)); }
    const mv = E0 && E0.market && E0.market.movers, l1 = E0 && X0 ? C.links(s)[0] : null; if (mv && l1) [["up", good], ["down", bad]].forEach(d => (mv[d[0]] || []).filter(q => q.key === l1.key && !(v0 && /실물경제/.test(q.card))).slice(0, 1).forEach(q => { b("mv", K("순위 변화", "Rank change"), K(`${q.card} ${q.w} ${q.prev}위 → ${q.rank}위`, `${tr(q.card)} #${q.prev} → #${q.rank}`)); G(d[1], "ec", K(`${tr(q.name)} 테마의 ${q.card} 순위가 ${q.w} ${q.prev}위에서 ${q.rank}위로 바뀌었어요(관측)`, `${tr(q.name)} moved from #${q.prev} to #${q.rank} on ${tr(q.card)} (observation)`)); }));
    const sz = sat(s.category); if (sz) b("sat", K("위성 관측(산업권 대기)", "Satellite (industrial air)"), sz.st === "ok" ? K(`${cat} 관련 ${sz.n}곳 중 평년 범위를 벗어난 곳 ${sz.out.length}곳(${md(sz.asof)} · 관측용)`, `${sz.out.length} of ${sz.n} related sites outside the usual range (${md(sz.asof)}, observation only)`) : "", sz.st);
    b("ec", K("연결된 테마의 옵션·경제 순위", "Options and macro ranks of its theme"), eco, E0 && X0 ? (eco ? "ok" : "none") : CU.ecoTry === "fail" ? "fail" : "wait");
    /* 금융 테마면 미국 은행 산업 수익성(관측 자료) */
    if (!kr && /금융|은행/.test(s.category || "") && EX.fin && EX.fin.s && !(VK && VK.BY[s.ticker] === "")) { const cd = VK && VK.BY[s.ticker] === "fin:card", A = EX.fin.s, two = q => { const v = A[q] || []; return v.length > 4 ? [v[v.length - 1][1], v[v.length - 5][1]].map(z => (+z).toFixed(2)) : null; }, one = (q, a1, b1) => { const v = two(q); return v ? K(`${a1} ${v[0]}%(1년 전 ${v[1]}%)`, `${b1} ${v[0]}% (a year ago ${v[1]}%)`) : ""; }; b("fi", cd ? K("미국 카드 산업 수익성", "US card industry profitability") : K("미국 은행 산업 수익성", "US bank industry profitability"), (cd ? [one("croe", "카드 전문은행 ROE", "card bank ROE"), one("cardco", "카드 대손율", "card charge-off rate"), one("carddel", "카드 연체율", "card delinquency rate")] : [one("roe", "ROE", "ROE"), one("nim", "순이자마진", "net interest margin"), one("nco", "대손율", "charge-off rate")]).filter(Boolean).join(", ") + K(` · ${EX.fin.meta.asof} · 관측 자료`, `, ${EX.fin.meta.asof}, observation only`)); }

    /* 11 실적 */
    const e = s.earnings || {}, dl = earnDaysLeft(s); b("er", K("실적 발표", "Earnings"), e.date ? (dl != null ? K(`${e.date} 예정(${dl}일 뒤)`, `due ${e.date} (in ${dl} days)`) : K(`최근 발표 ${e.date}`, `last report ${e.date}`)) : "", e.date ? "ok" : "none");
    if (s.earnings_hold) G(bad, "er", K("실적 발표 영향으로 등급을 보류한 기간이에요", "Its grade is on hold around earnings")); else if (dl != null && dl <= 14) G(bad, "er", K(`실적 발표가 ${dl ? dl + "일 뒤" : "오늘"}라 크게 움직일 수 있어요`, `Earnings are ${dl ? "in " + dl + " days" : "today"}; expect larger moves`));

    /* 12 켜진 주의 표시 */
    const RK = C.risks(s, x).map(q => [q[0], bare(EN() ? tr(bare(q[1])) : q[1])]).filter(q => !/실적 발표 영향|on hold/.test(q[1]) && !dnN.includes(q[1])); b("rk", K("켜진 주의 표시", "Cautions"), RK.length ? RK.map(q => q[1]).join(", ") : K("없음", "none"));
    const RT = RK.filter(q => /^(약세|역배열)|^(Weak|Bearish|Down)/i.test(q[1])), RH = RK.filter(q => !RT.includes(q) && /과열|overheat|overbought/i.test(q[1])), RO = RK.filter(q => !RT.includes(q) && !RH.includes(q));
    if (RO.length && xs !== "clash") G(bad, "rk", K(`주의 표시: ${RO.slice(0, 2).map(q => q[1]).join(", ")}`, `Caution: ${RO.slice(0, 2).map(q => q[1]).join(", ")}`)); if (RH.length) G(bad, "hot", K(`주의 표시: ${RH[0][1]}`, `Caution: ${RH[0][1]}`)); if (RT.length && z.k !== "weak" && z.k !== "reb") G(bad, "tr", K(`주의 표시: ${RT[0][1]}`, `Caution: ${RT[0][1]}`)); if (typeof LEVERAGED !== "undefined" && LEVERAGED[s.ticker]) G(bad, "lev", K("레버리지 상품이라 오래 들고 있으면 불리해져요", "A leveraged product loses value over long holding"));

    /* ── 엇갈리는 점 ── */
    const mk = (state.data && state.data.market) || {}, weak = mk.level === "weak" || mk.level === "caution";
    if (xs === "clash") G(clash, "x", K("상승 신호와 위험 신호가 함께 떴어요", "Up and risk signals are on together"));
    if (k && d20 != null && d20 < 0) G(clash, "ma", K(`신호는 켜졌지만 20일선보다 ${Math.abs(r1(d20))}% 아래예요${/반등|rebound/.test(kd) ? ". 반등형 신호는 원래 이런 자리에서 나와요" : ""}`, `A signal is on, yet price is ${Math.abs(r1(d20))}% below the 20-day line${/rebound/.test(kd) ? ", where rebound-type signals usually appear" : ""}`));
    if (k && RK.some(q => q[0] === "r") && xs !== "clash") G(clash, "rk", K(`${jo(L(k), "과", "와")} 위험 표시가 함께 있어요`, `${L(k)} and a risk flag are both on`));
    if (["reb", "turn", "rec"].includes(z.k) && (al === "bear" || (ok(s.ma120) && p < s.ma120))) G(clash, "tr", K("짧게는 되돌리지만 긴 흐름(120일선)은 아직 아래예요", "Bouncing short-term, but still below the 120-day line")); 
    const hx = kr ? idxOf(s) : null; if (hx && ok(hx.price) && ok(hx.ma20) && ok(hx.ma60) && hx.price < hx.ma20 && hx.price < hx.ma60) G(bad, "ix", K(`국내 지수(${hx.name})는 20일선과 60일선 아래예요`, `The Korean index (${tr(hx.name)}) is below its 20- and 60-day lines`));
    if (!kr && weak) G(bad, "ix", K("시장(QQQ)이 약한 구간이에요", "The market (QQQ) is in a weak phase")); if (k && weak && !kr) G(clash, "mk", K("신호는 켜졌지만 시장(QQQ)이 약해요", "The signal is on but the market (QQQ) is weak")); if (I && I.last && I.vw != null && k && I.last.c < I.vw) G(clash, "id", K("일봉 신호와 달리 장중 가격은 VWAP 아래예요", "Intraday price is below VWAP despite the daily signal"));
    if (k && v0 && v0.st === "down") G(clash, "ev", K(`신호는 켜졌지만 ${VK.nameS(v0.e)} 산업의 공식 통계는 평소보다 나빠요`, `The signal is on, but official data for ${VK.nameS(v0.e)} is worse than usual`));
    if (hn && hn.n >= 15 && hn.rate < 50 && k) G(clash, "rec", K(`신호는 켜졌지만 이 종목의 과거 비율은 ${r0(hn.rate)}%로 절반이 안 돼요`, `The signal is on, but its past rate here is only ${r0(hn.rate)}%`));

    /* ── 앞으로 확인할 조건: 가격과 날짜로 확인되는 것만 ── */
    if (z.k === "hot" && ok(s.ma5)) G(watch, "ma", K(`식을 때 5일선 ${jo(f(s.ma5), "을", "를")} 지키는지`, `whether the 5-day line, ${f(s.ma5)}, holds as it cools`)); else if (d20 != null && d20 < 0) G(watch, "ma", K(`종가가 20일선 ${jo(f(s.ma20), "을", "를")} 넘는지`, `whether it closes above the 20-day line, ${f(s.ma20)}`)); else if (res != null) G(watch, "lv", K(`저항 ${jo(f(V.res1), "을", "를")} 넘는지`, `whether it clears resistance at ${f(V.res1)}`));
    if (V.sup1 != null) G(watch, "sup", K(`지지 ${jo(f(V.sup1), "을", "를")} 지키는지`, `whether support at ${f(V.sup1)} holds`)); if (dl != null && dl <= 30) G(watch, "er", K(`${+e.date.slice(5, 7)}월 ${+e.date.slice(8, 10)}일 실적 발표 뒤 방향`, `direction after earnings on ${md(e.date)}`));
    if (ok(s.macd_hist) && s.macd_hist < 0) G(watch, "mo", K("MACD가 시그널선을 넘는지", "whether MACD crosses above its signal line"));

    /* ── 한두 문장 총평: ① 신호 ② 지금 위치. 특이점이 없으면 없다고 적는다 ── */
    const offd = !!(k && x.on[k] && x.on[k].last > 0 && x.on[k].now === false), N0 = name(s), le = [], w20 = d20 == null ? "" : Math.abs(r1(d20)), tn = z.turn.filter(t => !/매수신호|Buy signal/.test(t))[0], tn2 = !tn ? "반등 조건이 맞아" : /5일선 위/.test(tn) ? "MACD와 5일선을 되찾아" : `${jo(tn, "이", "가")} 나와`;
    if (idx) le.push(K(`${jo(N0, "은", "는")} 지수라서 종목 신호 없이 흐름만 봐요.`, `${N0} is an index, so only its trend is read.`));
    else if (s.earnings_hold) le.push(K(`${jo(N0, "은", "는")} 실적 발표 영향으로 등급을 보류한 기간이에요.`, `${N0} is on hold around its earnings report.`));
    /* 최근 3거래일 안에 켜졌다가 마지막 거래일에 꺼진 신호를 '켜져 있다'고 말하지 않는다 */
    else if (k && offd) { const w = [["ok", "sig"].includes(xs) ? xl[1].replace(/ 충족$/, "가 충족된").replace(/개가/, "개가") : "", kd].filter(Boolean).join(" "); le.push(K(`${N0}의 ${jo(L(k), "은", "는")} 최근 3거래일 안에 켜졌다가 마지막 거래일에 꺼졌${w ? `고 ${w} 자리예요` : "어요"}.`, `${L(k)} on ${N0} turned on within the last 3 trading days but was off on the last one${kd ? `; ${kd} setup` : ""}${["ok", "sig"].includes(xs) ? `, ${xl[1]}` : ""}.`)); }
    else if (k) le.push(K(`${N0}에 ${jo(L(k), "이", "가")} 켜져 있고${["ok", "sig"].includes(xs) ? ` ${xl[1].replace(/ 충족$/, "가 충족된").replace(/개가/, "개가")}` : ""}${kd ? ` ${kd}` : ""} 자리예요.`.replace("켜져 있고 자리", "켜져 있는 자리"), `${N0} has ${L(k)} on${kd ? `, a ${kd} setup` : ""}${["ok", "sig"].includes(xs) ? ` with ${xl[1]}` : ""}.`));
    else le.push(K(good.length || bad.length ? `${N0}에 최근 3거래일 신호는 없${upN.length ? `고, 오늘의 신호 ${jo(upN[0], "이", "가")} 떴어요.` : "어요."}` : `${jo(N0, "은", "는")} 평소와 다른 움직임이 없어요.`, good.length || bad.length ? `${N0} has had no signal in the last 3 trading days${upN.length ? `, though today's signal shows ${upN[0]}` : ""}.` : `Nothing unusual at ${N0}.`));
    const P = {
      hot: K(`20일선보다 ${w20}% 위이고 과열 기준에 들어 추격보다 식는지 볼 구간이에요.`, `It is ${w20}% above the 20-day line and overheated.`), up: K(`20일선보다 ${w20}% 위이고 5·20·60일선이 상승 순서라 추세가 살아 있어요.`, `It is ${w20}% above the 20-day line with averages stacked up, so the uptrend is intact.`),
      rec: K(`20일선은 ${w20}% 위로 넘었지만 60일선 ${f(s.ma60)} 아래라 단기만 회복한 구간이에요.`, `It is ${w20}% above the 20-day line but below the 60-day line (${f(s.ma60)}), a short-term recovery only.`), side: K(`20일선보다 ${w20}% 위에서 버티고 있지만 이평선 순서는 아직 상승 정렬이 아니에요.`, `It holds ${w20}% above the 20-day line, though the averages are not stacked up yet.`),
      reb: K(`20일선보다 ${w20}% 아래지만 과매도 뒤 ${tn2}, 추세 약세보다 반등 시도에 가까워요.`, `It is ${w20}% below the 20-day line, but after being oversold ${tn ? `(${tn}) ` : ""}it looks more like a rebound attempt than plain weakness.`), low: K(`20일선보다 ${w20}% 아래이고 과매도 구간인데 아직 돌아서는 지표는 없어요.`, `It is ${w20}% below the 20-day line and oversold, with no turn yet.`),
      turn: K(`20일선보다 ${w20}% 아래지만 ${tn2}, 하락이 멈추는지 볼 구간이에요.`, `It is ${w20}% below the 20-day line, but ${tn || "a rebound condition"} hints the fall may be easing.`), dip: K(`20일선보다 ${w20}% 아래지만 60일선 위라 상승 흐름 속 눌림으로 봐요.`, `It is ${w20}% below the 20-day line but above the 60-day line, a pullback in a longer uptrend.`),
      weak: K(`20일선보다 ${w20}% 아래이고 돌아서는 지표도 없어 추세 약세예요.`, `It is ${w20}% below the 20-day line with no sign of turning, so the trend is weak.`), na: K("이평선 자료가 부족해 위치를 판단하지 않았어요.", "Not enough data to judge its position."), hold: d20 == null ? "" : K(`종가는 20일선보다 ${w20}% ${d20 >= 0 ? "위" : "아래"}예요.`, `It closed ${w20}% ${d20 >= 0 ? "above" : "below"} the 20-day line.`)
    }[z.k]; if (P) le.push(w20 === 0 ? P.replace(/20일선보다 0% (위|아래)/, "20일선 바로 $1").replace("20일선은 0% 위로 넘었지만", "20일선은 막 넘었지만").replace(/\b0% (above|below)/, "just $1") : P);
    const hit = new Set(good.concat(bad, clash).map(q => BK[q.k] || q.k)); B.forEach(q => { q.n = q.st === "ok" && hit.has(q.k); q.v = ["sig", "rec", "id"].includes(q.k); if (q.st !== "ok") miss.push(q); });
    if (hit.has("sig") && xs !== "none") B.filter(q => q.k === "td" && q.st === "ok").forEach(q => { q.n = true; });
    return { s, name: N0, x, key: k, offd, day, kind: kd, zone: z, xs, xl, hn, rl, lead: le, good, bad, gTop: sel(good, "g", 3), bTop: sel(bad, "b", 3), clash, watch, basis: B, miss, d20, flow: fl4 };
  }

  /* ── 시장 전체 자료 한 줄씩. n = 사이트가 이미 쓰는 구간(20·80백분위 · 국면 · 상위 25%)을 벗어났는지, st = 확인됨/불러오는 중/실패 ──
     국장 종목이 있으면 국내 지수와 국내 테마를 맨 앞에 둔다 */
  function env(kr, us) {
    const D = state.data || {}, m = D.market || {}, mx = D.market_extra || {}, Q = CU.eco && CU.eco.market, o = [], est = Q ? "none" : CU.ecoTry === "fail" ? "fail" : "wait", W = { strong: ["강세", "strong"], neutral: ["중립", "neutral"], caution: ["주의", "caution"], weak: ["약세", "weak"] }[m.level];
    const add = (l, t, n, st) => o.push(Object.assign([l, t], { n: !!n && !!t, st: t ? "ok" : st || "none" })), tl = a => a.map(q => `${tr(q.name)} ${sg(q.avg)}`).join(", ");
    const TH = themes(), thm = (l, w) => { if (!l.length) return; const up = l.filter(q => q.p >= .75 && q.avg > 0).slice(0, 3), dn = l.filter(q => q.p <= .25 && q.avg < 0).slice(-3).reverse(), tu = l.filter(q => q.turn > 0).sort((a, b) => (b.avg - b.b) - (a.avg - a.b)).slice(0, 2), td = l.filter(q => q.turn < 0).sort((a, b) => (a.avg - a.b) - (b.avg - b.b)).slice(0, 2);
      add(K(`${w[0]} 테마`, `${w[1]} themes`), [up.length ? K("상위 ", "top: ") + tl(up) : "", dn.length ? K("하위 ", "bottom: ") + tl(dn) : ""].filter(Boolean).join(" · "));
      add(K(`${w[0]} 순환매`, `${w[1]} rotation`), tu.length || td.length ? [tu.length ? K("오름으로 바뀜 ", "turned up: ") + tl(tu) : "", td.length ? K("내림으로 바뀜 ", "turned down: ") + tl(td) : ""].filter(Boolean).join(" · ") : K("방향이 바뀐 테마 없음", "no theme changed direction"), tu.length || td.length); };
    if (kr) { ["069500.KS", "229200.KS"].forEach(t => { const q = allStocks().find(z => z.ticker === t); if (!q || !ok(q.ma20)) return; const a = q.price > q.ma20, c = ok(q.ma60) ? q.price > q.ma60 : null; add(tr(q.name), K(`${sg(q.change_1d || 0)} · 20일선 ${a ? "위" : "아래"}${c == null ? "" : ` · 60일선 ${c ? "위" : "아래"}`}`, `${sg(q.change_1d || 0)}, ${a ? "above" : "below"} the 20-day${c == null ? "" : `, ${c ? "above" : "below"} the 60-day line`}`), !a && c === false); }); thm(TH.kr, ["국장", "Korean"]); }
    if (W) add(K("나스닥(QQQ)", "Nasdaq (QQQ)"), K(`${W[0]} · 20일선 ${m.below_ma20 ? "아래" : "위"}${ok(m.ma60) && ok(m.price) ? ` · 60일선 ${m.price > m.ma60 ? "위" : "아래"}` : ""}${ok(m.ret20) ? ` · 최근 20거래일 ${sg(m.ret20)}` : ""}`, `${W[1]}, ${m.below_ma20 ? "below" : "above"} the 20-day line${ok(m.ret20) ? `, ${sg(m.ret20)} in 20 days` : ""}`), m.level !== "neutral");
    if (us || !kr) thm(TH.us, ["미장", "US"]);
    const vp = Q && Q.opt && Q.opt.spy ? Q.opt.spy.vix_pctl : null; if (mx.vxn && ok(mx.vxn.value)) add(K("변동성", "Volatility"), `VXN ${mx.vxn.value}${ok(mx.vxn.prev) ? K(`(전일 ${mx.vxn.prev})`, ` (prev ${mx.vxn.prev})`) : ""}${Q && Q.opt && Q.opt.vol ? ` · ${Q.opt.vol.label.replace("백분위", K("백분위", "th pct"))}` : ""}${ok(vp) ? (vp >= 80 ? K(" · 높은 편", ", high") : vp <= 20 ? K(" · 낮은 편", ", low") : K(" · 보통", ", normal")) : ""}`, ok(vp) && (vp >= 80 || vp <= 20));
    const VK = window.__envKit, VG = VK && VK.get() ? VK.group() : null, y3 = VG && VK.read("x_y10");
    if (mx.tnx && ok(mx.tnx.value)) add(K("미국 10년 금리", "US 10-year yield"), `${mx.tnx.value}%${ok(mx.tnx.prev) ? K(`(전일 ${mx.tnx.prev}%)`, ` (prev ${mx.tnx.prev}%)`) : ""}${y3 ? K(` · ${y3.when} 평균은 ${y3.val}${y3.odd ? `, 평소보다 ${y3.hi ? "크게 오름" : "크게 내림"}` : ""}`, ` · ${y3.when} average ${y3.val}`) : ""}`, y3 && y3.odd);
    add(K("미국 유동성", "US liquidity"), Q && Q.liq ? `${tr(Q.liq.word)}${Q.liq.chg && ok(Q.liq.chg["20"]) ? K(` · 순유동성 20거래일 ${Q.liq.chg["20"] > 0 ? "+" : ""}${Math.round(Q.liq.chg["20"] * 10).toLocaleString("ko-KR")}억 달러${wonB(Q.liq.chg["20"], Q.liq.asof)}`, ` · net liquidity ${Q.liq.chg["20"] > 0 ? "+" : ""}${Q.liq.chg["20"]}B USD${wonB(Q.liq.chg["20"], Q.liq.asof)} in 20 days`) : ""}` : "", Q && Q.liq && Q.liq.now, est);
    add(K("달러·유가·금(20거래일)", "Dollar, oil, gold (20 days)"), EX.px && EX.px.rows ? EX.px.rows.map(q => `${q[0] === "금" ? K("금", "gold") : tr(q[0])} ${sg(q[1])}`).join(", ") : "", false, EX.bad ? "fail" : "wait");
    add(K("옵션 분위기", "Options mood"), Q && Q.opt && Q.opt.flow ? tr(Q.opt.flow.label) : "", Q && Q.opt && Q.opt.flow && /^불안/.test(Q.opt.flow.label), est);
    const vn = a => a.slice(0, 4).map(VK.nameS).join(", ") + (a.length > 4 ? K(` 외 ${a.length - 4}개`, ` +${a.length - 4} more`) : "");
    add(K("미국 실물경제", "US economy"), Q && Q.econ && Q.econ.label ? tr(Q.econ.label) + (VG ? K(` · 테마 ${VK.keys.length}개 중 개선 ${VG.up.length}개${VG.up.length ? `(${vn(VG.up)})` : ""}, 악화 ${VG.down.length}개${VG.down.length ? `(${vn(VG.down)})` : ""}, 자료 부족 ${VG.na.length}개`, ` · of ${VK.keys.length} themes, ${VG.up.length} improving${VG.up.length ? ` (${vn(VG.up)})` : ""}, ${VG.down.length} worsening${VG.down.length ? ` (${vn(VG.down)})` : ""}, ${VG.na.length} without enough data`) : "") : "", VG && VG.up.length + VG.down.length, est);
    const G0 = Q && Q.geo && ok(Q.geo.pctl10y) ? Q.geo.pctl10y : EX.gpr ? EX.gpr.p : null; add(K("세계 긴장도", "Geopolitical tension"), ok(G0) ? K(`지난 10년 중 ${r0(G0)}백분위${G0 >= 80 ? " · 높은 편" : G0 < 20 ? " · 낮은 편" : ""}`, `${r0(G0)}th percentile of 10 years${G0 >= 80 ? ", high" : G0 < 20 ? ", low" : ""}`) : "", ok(G0) && (G0 >= 80 || G0 < 20), est);
    const NW = EX.news ? (EX.news.g || []).concat(EX.news.m || []) : null; add(K("평소보다 늘어난 뉴스", "News above usual"), NW ? NW.slice(0, 3).map(q => `${EN() && q.title ? q.title : q.name} ${(+q.x).toFixed(1)}${K("배", "x")}`).join(", ") || K("없음", "none") : "", NW && NW.length, EX.bad ? "fail" : "wait");
    return o;
  }

  /* ── 여러 종목: 상대적인 특징과 쏠림. 순서만 견주고 점수로 합치지 않는다 ── */
  const TIER = ["gold", "strict", "multi", "strong"];
  function compare(list) {
    const A = list.map(brief), n = A.length, act = A.filter(a => !a.s._benchmark), sigs = act.filter(a => a.key), nmx = a => a.map(q => q.name).join(", "), out = { A, lead: [], feat: [], good: [], bad: [], clash: [], watch: [] };
    const cats = new Map(); list.forEach(s => cats.set(s.category, (cats.get(s.category) || 0) + 1)); const top = [...cats].sort((p, q) => q[1] - p[1])[0], heavy = n >= 2 && top && top[1] >= 2 && top[1] / n >= .5; Object.assign(out, { cats, top, heavy });
    const Zc = q => act.filter(a => q.includes(a.zone.k)), seg = [[Zc(["up", "side", "hot"]), K("추세를 지키는 쪽", "holding trend")], [Zc(["reb", "turn", "rec", "low"]), K("반등을 시도하는 쪽", "attempting a rebound")], [Zc(["dip"]), K("눌림 쪽", "in a pullback")], [Zc(["weak"]), K("추세가 약한 쪽", "weak trend")]].filter(q => q[0].length), odd = act.filter(a => a.good.length || a.bad.length);
    if (n === 1) { out.lead = A[0].lead.slice(0, 2); A[0].good = A[0].good.filter(q => q.k !== "mo" || !["reb", "turn"].includes(A[0].zone.k)); }   /* 돌아서는 지표는 첫 문장이 이미 말한다 */
    else {
      const sOff = sigs.some(a => a.offd), sL = sigs.slice(0, 3).map(a => `${a.name} ${L(a.key)}${a.offd ? K("·마지막 거래일에 꺼짐", ", off on the last day") : ""}`).join(", ");
      out.lead.push(sigs.length && sOff ? K(`${n}종목 중 ${sigs.length}종목에서 최근 3거래일 안에 신호가 켜졌어요(${sL}${sigs.length > 3 ? ` 외 ${sigs.length - 3}` : ""}).`, `${sigs.length} of ${n} stocks had a signal in the last 3 trading days (${sL}).`) : sigs.length ? K(`${n}종목 중 ${sigs.length}종목에 신호가 켜져 있어요(${sigs.slice(0, 3).map(a => `${a.name} ${L(a.key)}`).join(", ")}${sigs.length > 3 ? ` 외 ${sigs.length - 3}` : ""}).`, `${sigs.length} of ${n} stocks have a signal on (${sigs.slice(0, 3).map(a => `${a.name} ${L(a.key)}`).join(", ")}).`) : odd.length ? K(`${n}종목 모두 최근 3거래일 신호는 없어요.`, `None of the ${n} stocks has a signal from the last 3 trading days.`) : K(`${n}종목 모두 평소와 다른 움직임이 없어요.`, `Nothing unusual in any of the ${n} stocks.`));
      if (seg.length) out.lead.push(seg.length === 1 ? K(`모두 ${seg[0][1]}이에요.`, `All are ${seg[0][1]}.`) : K(seg.map(q => `${jo(nmx(q[0].slice(0, 3)) + (q[0].length > 3 ? ` 외 ${q[0].length - 3}종목` : ""), "은", "는")} ${q[1]}`).join(", ") + "이에요.", seg.map(q => `${nmx(q[0].slice(0, 3))}: ${q[1]}`).join("; ") + "."));
    }
    /* 상대 특징 — 한 항목에서 가장 앞선 종목 하나씩. 값이 있는 종목끼리만 */
    const best = (v, w) => { const q = act.map(a => [a, v(a)]).filter(z => z[1] != null && Number.isFinite(z[1])).sort((a, b) => b[1] - a[1]); return q.length > 1 && q[0][1] !== q[1][1] ? w(q[0][0], q[0][1]) : ""; }, xc = a => (["ok", "sig"].includes(a.xs) ? +(a.xl[1].match(/\d+/) || [0])[0] : 0);
    if (n > 1) out.feat = [best(a => (a.key ? 4 - TIER.indexOf(a.key) : 0), a => K(`가장 높은 신호: ${a.name} (${L(a.key)})`, `Highest signal: ${a.name} (${L(a.key)})`)), best(xc, (a, v) => K(`교차가 가장 많은 종목: ${a.name} (${v}개)`, `Most overlaps: ${a.name} (${v})`)), best(a => a.d20, (a, v) => K(`20일선 대비 가장 위: ${a.name} (${sg(v)})`, `Furthest above the 20-day line: ${a.name} (${sg(v)})`)), best(a => (ok(a.s.rsi) ? -a.s.rsi : null), (a, v) => K(`RSI가 가장 낮은 종목: ${a.name} (${r0(-v)})`, `Lowest RSI: ${a.name} (${r0(-v)})`)), best(a => (ok(a.s.vol_ratio) ? a.s.vol_ratio : null), (a, v) => K(`거래량이 가장 붙은 종목: ${a.name} (평소의 ${r1(v)}배)`, `Most active volume: ${a.name} (${r1(v)}x)`)), best(a => (a.hn && a.hn.n >= 15 ? a.hn.rate : null), a => K(`과거 비율이 가장 높은 종목(15건 이상): ${a.name} (${a.rl} 5거래일 ${r0(a.hn.rate)}% · ${a.hn.n}건)`, `Best past rate (15+ cases): ${a.name} (${a.rl}, 5 days ${r0(a.hn.rate)}%, ${a.hn.n} cases)`))].filter(Boolean);
    /* 긍정·주의는 최대 3개. 정해 둔 순서로 고르되 먼저 종목마다 하나씩 — 한 종목이 목록을 다 차지하지 않게. 시장·테마처럼 모두에게 같은 말은 한 번만 */
    const all = key => { const seen = new Set(); return A.flatMap(a => a[key].map(q => Object.assign({}, q, { n: n > 1 && q.k !== "ix" ? a.name : "" }))).filter(q => { const id = q.n + q.t; if (seen.has(id)) return false; seen.add(id); return true; }).reduce((o, q) => { const p = q.n && q.k !== "rk" ? o.find(z => z.n && z.k === q.k && z.t === q.t) : null; if (p) p.w.push(q.n); else o.push(Object.assign(q, { w: [q.n] })); return o; }, []).map(q => { if (q.w.length > 1) q.n = q.w.length === n ? K(`${n}종목 모두`, `All ${n}`) : q.w.join(", "); return q; }); }, mix = (key, m) => { const o = [], u = A.map(a => a[key].slice()); for (let i = 0; o.length < m && u.some(q => q.length); i++) { const q = u[i % u.length]; if (q.length) o.push(Object.assign({ n: n > 1 ? A[i % u.length].name : "" }, q.shift())); } return o; };
    out.good = sel(all("good").filter(q => q.k !== "id"), "g", 3, n > 1);   /* 장중 신호는 장중 흐름 칸에서 한 번만 말한다 */ let bd = all("bad"); const fw = bd.filter(q => q.few); if (fw.length > 1) { bd = bd.filter(q => !q.few); bd.push({ k: "rec", n: fw.map(q => q.n).join(", "), t: K(`과거 신호 기록이 각각 ${fw.map(q => q.few).join("·")}건뿐이라 비율을 믿기 어려워요`, `only ${fw.map(q => q.few).join(", ")} past signals each, too few to rely on`) }); }
    if (heavy) bd.push({ k: "hv", n: "", t: K(`${n}종목 중 ${top[1]}종목이 ${tr(top[0])} 테마라 함께 오르고 함께 빠지기 쉬워요`, `${top[1]} of ${n} are in ${tr(top[0])}, so they tend to move together`) });
    out.badAll = bd; out.bad = sel(bd, "b", 3, n > 1); out.clash = mix("clash", 6); out.watch = mix("watch", n > 1 ? n * 2 : 4);
    /* 확인한 자료 수 — 특이점·평소·미확인을 나눠 센다 */
    const ev = env(list.some(s => M.isKr(s)), list.some(s => !M.isKr(s))), rows = A.flatMap(a => a.basis.map(q => q.st === "ok" ? (q.n ? "n" : "o") : q.st === "none" ? "-" : "x")).concat(ev.map(q => q.st === "ok" ? (q.n ? "n" : "o") : q.st === "none" ? "-" : "x")), ct = k => rows.filter(q => q === k).length;
    out.env = ev; out.count = { all: ct("n") + ct("o"), odd: ct("n"), un: ct("x") }; return out;
  }

  /* ── 오늘 먼저 볼 후보: 신호 단계 → 교차 수 → 과거 비율(15건 이상) 순으로 줄만 세운다. 합친 점수는 없다 ── */
  function picks(f) {
    const A = allStocks().filter(s => !s._benchmark && !/\.HK$/.test(s.ticker) && !s.earnings_hold && (!f || f(s)) && C.topKey(C.row(s))).map(brief), xc = a => (["ok", "sig"].includes(a.xs) ? +(a.xl[1].match(/\d+/) || [0])[0] : 0), rt = a => (a.hn && a.hn.n >= 15 ? a.hn.rate : -1);
    const go = A.filter(a => a.xs !== "clash" && !a.x.S.cRisk && !a.bad.some(q => q.k === "dn")).sort((a, b) => TIER.indexOf(a.key) - TIER.indexOf(b.key) || xc(b) - xc(a) || rt(b) - rt(a) || (a.s.ticker < b.s.ticker ? -1 : 1));
    return { go, hold: A.filter(a => !go.includes(a)) };
  }
  window.__brKit = { brief, compare, picks, env, themes, sel, zone, kind, more, ready, EX, name, jo, bare, tr, sg, TIER };
})();
