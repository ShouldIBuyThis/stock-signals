/* weekly-brief.js — '지금이니 주간 브리핑' 본문 (2026-12-31 · 표시 전용)
   weekly.js가 발행본에 brief(시장 일지·로봇 기록·연구 사례·다음 주 일정)가 있을 때만 받는다. 못 받아도 기존 리포트는 그대로 보인다.
   - 숫자는 발행본에 저장된 값만 쓴다. 여기서 새로 판정하지 않는다. 휴장과 '아직 안 들어온 자료'는 따로 적는다.
   - CNN 공포탐욕은 첫 화면 게이지·위젯과 같은 저장 파일(backtest/fear_greed.json)의 날짜별 값이다(2027-01-01).
   - 로봇 칸은 실제 전진 기록만, 모의주문 칸은 지난 가격으로 시험한 사례만 쓴다. 둘을 합쳐 세지 않는다.
   - '나의 모의주문'은 이 기기(localStorage)에서만 읽고 이미지 저장·발행본 어디에도 넣지 않는다. */
(function () {
  "use strict";
  if (window.WB || !window.WR) return;
  const X = window.WR._, { K, EN, esc, ok, md, mdS, seg, foldX, mark, dotK, nameOf, topOf, tn, ST, moveTxt, rankIn, weeksOf, ymd } = X;
  const WD = { 월: "Mon", 화: "Tue", 수: "Wed", 목: "Thu", 금: "Fri", 토: "Sat", 일: "Sun" }, IX = [["SPY", "S&P500", "S&P 500"], ["QQQ", "나스닥100", "Nasdaq 100"], ["KOSPI", "KODEX 200", "KODEX 200"]], SH = { SPY: ["S&P", "S&P"], QQQ: ["나스닥", "Nasdaq"], KOSPI: ["KODEX 200", "KODEX 200"] };
  const rd = (v, n) => { const k = Math.pow(10, n == null ? 1 : n); return Math.round((Math.abs(v) + 1e-9) * k) / k; }, sg = (v, n) => (rd(v, n) ? (v > 0 ? "+" : "−") : "") + rd(v, n).toFixed(n == null ? 1 : n), cl = v => (v > 0 ? "up" : v < 0 ? "dn" : ""), pct = (v, n) => ok(v) ? `<b class="${rd(v, n) ? cl(v) : ""}">${sg(v, n)}%</b>` : "—";
  const day = d => mdS(d), wd = w => K(w, WD[w] || w), num = (v, n) => (+v).toLocaleString("en-US", { maximumFractionDigits: n == null ? 2 : n }), hm = t => String(t || "").slice(11, 16);
  const FG = [["extreme fear", "극단적 공포", "Extreme fear"], ["extreme greed", "극단적 탐욕", "Extreme greed"], ["fear", "공포", "Fear"], ["greed", "탐욕", "Greed"], ["neutral", "중립", "Neutral"]], fgN = s => { const r = FG.find(x => x[0] === String(s || "").toLowerCase()); return r ? K(r[1], r[2]) : ""; };
  const HAN = /[가-힣]/;
  const EVN = { "고용": "Jobs report", "네마녀의 날": "Quad witching", "옵션 만기": "Options expiry" }, evN = t => K(esc(t), esc(EVN[t] || t));
  /* '세계에서 많이 나온 뉴스' 이름 */
  const newsN = n => EN() ? `<span data-noi18n>${esc(HAN.test(n.t || "") ? "(Korean headline)" : n.t || "—")}</span>` : `<span>${esc(n.n)}</span>`;

  /* ── CNN 공포탐욕 — 날짜별 값. 첫 화면 게이지(newsbanner.js)가 이미 받은 파일(backtest/fear_greed.json)의 cnn_days를 같이 쓴다. 새로 받지 않는다 ── */
  let cnn = null, cnnSt = "";
  function cnnLoad(redo) {
    const F = window.__FG, D = F && F.data, o = D && D.cnn_days; if (F && D === undefined) { if (cnnSt !== "wait") { cnnSt = "wait"; F.ready.then(redo, redo); } return; }
    cnn = o && Object.values(o).every(v => Array.isArray(v) && v[0] >= 0 && v[0] <= 100) && Object.keys(o).length ? o : null; cnnSt = cnn ? "ok" : "err";
  }
  /* 그 주에 미국장이 끝나 자료가 저장된 날의 값만 */
  const usOn = d => d.us !== "closed" && !!((d.px || {}).SPY || ok(d.vix));
  function cnnWeek(I) {
    if (!cnn) return null; const B = I.brief, prev = d => { const k = Object.keys(cnn).filter(x => x < d).sort().pop(); return k && Date.parse(d) - Date.parse(k) <= 7 * 864e5 ? cnn[k] : null; };
    return { d0: prev(B.days[0].d), days: B.days.map(d => usOn(d) ? cnn[d.d] || null : null) };
  }
  const cnnOf = I => cnnWeek(I), cnnNo = () => cnnSt === "wait" ? K("확인 중", "loading") : cnnSt === "err" ? K("미확인", "n/a") : K("미갱신", "pending");

  /* 주간 등락률 — 저장된 두 종가로 바로 계산해 한 번만 반올림한다(위 숫자와 그래프 숫자가 같게) */
  const wkP = (W, k) => { const w = W[k], a = (W.d0.px || {})[k]; return !w ? null : a && w.v ? (w.v / a - 1) * 100 : w.p; };
  /* ── 요일별 상태 ── */
  const shut = (d, m) => d[m] === "closed", wait = (d, I) => d.us !== "closed" && !(d.px || {}).SPY && !ok(d.vix), dead = d => shut(d, "us") && shut(d, "kr");
  const pxTxt = (d, k, m) => shut(d, m) ? `<i>${K("휴장", "closed")}</i>` : d.px[k] ? pct(d.px[k][0]) : `<i class="q">${K("미갱신", "pending")}</i>`;
  const pxRow = d => `<span class="wb-px">${IX.map(([k]) => `<span>${esc(K(SH[k][0], SH[k][1]))} ${pxTxt(d, k, k === "KOSPI" ? "kr" : "us")}</span>`).join("")}</span>`;

  /* ── 한 줄로 읽는 값들 ── */
  const nlT = v => K(`${Math.floor(v / 1000)}조 ${Math.round(v % 1000 * 10).toLocaleString("en-US")}억 달러`, `$${(v / 1000).toFixed(2)}T`), nlD = v => ok(v) ? K(`${sg(v * 10, 0).replace(/\B(?=(\d{3})+(?!\d))/g, ",")}억`, `${v < 0 ? "−" : "+"}$${Math.abs(v).toFixed(0)}B`) : "";
  const prevOf = (B, i, f) => { for (let j = i - 1; j >= 0; j--) { const v = f(B.days[j]); if (v != null) return v; } return null; };
  const dd = (a, b, c) => `<div${c ? ` class="${c}"` : ""}><dt>${a}</dt><dd>${b}</dd></div>`, na = t => `<span class="z">${t || K("미갱신", "pending")}</span>`, dl = (v, n) => ok(v) ? ` <small class="${cl(v)}">${v ? sg(v, n) : K("그대로", "same")}</small>` : "";
  const host = u => { try { return new URL(u).hostname.replace(/^www\./, ""); } catch (e) { return ""; } };

  function newsBox(d) {
    if (!d.news || !d.news.length) return dd(K("많이 나온 뉴스", "Top story"), na());
    const n = d.news[0], u = /^https?:\/\//.test(n.url || "") ? n.url : "";
    return dd(K("많이 나온 뉴스", "Top story"), `${EN() ? "" : `<b>${newsN(n)}</b> `}${ok(n.x) ? K(`평소의 <b>${n.x}배</b>`, `<b>${n.x}x</b> normal`) : ""} <small>${K(`기사 ${num(n.c, 0)}건 · 평소 ${num(n.u, 0)}건`, `${num(n.c, 0)} stories vs ${num(n.u, 0)}`)}</small>${u ? `<a href="${esc(u)}" target="_blank" rel="noopener noreferrer nofollow"><span data-noi18n>${EN() ? newsN(n) : esc(n.t)}</span><small>${esc(host(u))} · ${day(d.d)}</small></a>` : ""}${d.news.length > 1 ? `<small class="b">${K("그다음", "Then")} ${d.news.slice(1, 3).map(x => `${newsN(x)}${ok(x.x) ? ` ${x.x}${K("배", "x")}` : ""}`).join(" · ")}</small>` : ""}`, "w");
  }
  function mood(I, d, i) {
    const w = cnnOf(I), c = w && w.days[i], c0 = w && (w.days.slice(0, i).filter(Boolean).pop() || w.d0), g = d.gpr, g0 = prevOf(I.brief, i, x => x.gpr && x.gpr.p) ?? I.brief.week.d0.gpr;
    const cell = (a, v, s) => `<div><small>${a}</small><b>${v}</b><small class="s">${s || "&nbsp;"}</small></div>`;
    return `<div class="wb-m">${cell(K("CNN 공포탐욕", "CNN Fear & Greed"), c ? `${Math.round(c[0])}${c0 ? dl(Math.round(c[0]) - Math.round(c0[0]), 0) : ""}` : na(cnnNo()), c ? fgN(c[1]) : "")}
      ${cell(K("나스닥 공포탐욕", "Nasdaq mood"), ok(d.ndx) ? `${d.ndx}${dl(d.dndx, 0)}` : na(), ok(d.ndx) ? K("0 공포 · 100 탐욕", "0 fear · 100 greed") : "")}
      ${cell("VIX", ok(d.vix) ? `${d.vix.toFixed(1)}${dl(d.dvix, 1)}` : na(), ok(d.vix) ? K("높을수록 불안", "higher = nervous") : "")}
      ${cell(K("세계 긴장도", "World tension"), g && ok(g.p) ? `${g.p}${g.new ? dl(g.p - g0, 0) : ""}` : na(), g ? (g.new ? K(`${day(g.d)} 자료 · 잠정치`, `${day(g.d)} data, provisional`) : K("새 자료 없음", "no new data")) : "")}</div>`;
  }
  function econBox(d) {
    if (!d.econ) return dd(K("새 경제지표", "New data"), na());
    if (!d.econ.length) return dd(K("새 경제지표", "New data"), `<span class="z">${K("새로 나온 지표 없음", "Nothing new")}</span>`);
    const dec = v => (String(v).split(".")[1] || "").length, nn = (v, e) => (+v).toLocaleString("en-US", { minimumFractionDigits: Math.min(2, Math.max(dec(e.v), ok(e.p) ? dec(e.p) : 0)), maximumFractionDigits: 2 });
    const li = e => `<li><span>${esc(e.n)}</span> <b>${nn(e.v, e)}</b>${ok(e.p) ? ` <small class="nw">${K("이전", "was")} ${nn(e.p, e)}</small>` : ""} <small class="u"><span>${esc(e.u || "")}</span> · ${K(`${day(e.o)} 기준`, `as of ${day(e.o)}`)} · ${/^https?:/.test(e.url || "") ? `<a href="${esc(e.url)}" target="_blank" rel="noopener noreferrer"><span>${esc(e.s)}</span></a>` : `<span>${esc(e.s || "")}</span>`}</small></li>`;
    return dd(K("새 경제지표", "New data"), `<ul>${d.econ.map(li).join("")}</ul>`, "w");
  }
  const evTxt = L => (L || []).map(e => `${evN(e.t)}${e.at ? ` <small>${hm(e.at)}</small>` : ""}`).join(" · "), erTxt = L => (L || []).map(e => `<span>${esc(e.n)}</span> <small>${K("실적", "earnings")}${e.w === "BMO" ? K(" · 장 시작 전", ", pre-market") : e.w === "AMC" ? K(" · 장 마감 뒤", ", after close") : ""}</small>`).join(" · ");
  function evBox(B, d) {
    if (B.evok === false) return dd(K("시장 이벤트", "Events"), na(K("일정 자료를 받지 못했어요", "Calendar not available")));
    const a = [evTxt(d.ev), erTxt(d.er)].filter(Boolean).join(" · "); return dd(K("시장 이벤트", "Events"), a || `<span class="z">${K("큰 일정 없음", "None")}</span>`);
  }
  function detail(I, d, i) {
    const B = I.brief, o0 = prevOf(B, i, x => x.opt && x.opt.st), st = d.opt && d.opt.st, L = d.liq && d.liq.nl;
    return `${d.say ? `<p class="wr-p1 wb-sy">${esc(K(d.say.k, d.say.e))}</p>` : ""}${mood(I, d, i)}<dl class="wb-dl">${newsBox(d)}${window.WX ? window.WX.dayRow(I, d) : ""}
      ${dd(K("옵션 분위기", "Options mood"), st ? `${o0 && o0[0] !== st[0] ? `${K(o0[0], o0[1])} → ` : ""}<b>${K(st[0], st[1])}</b>${ok(d.opt.pcr) ? ` <small>${K(`하락 대비 주문이 상승 기대의 ${d.opt.pcr.toFixed(1)}배`, `put/call ${d.opt.pcr.toFixed(2)}`)}</small>` : ""}` : na())}
      ${dd(K("시중 유동성", "Liquidity"), L ? `${nlT(L[0])} <small>${K("전날보다", "vs prior")} ${nlD(L[1])}</small>` : na())}
      ${econBox(d)}${evBox(B, d)}</dl>`;
  }
  /* ── 월~금 타임라인 카드 ── */
  /* 접힌 줄에는 그날 한국·미국이 어떻게 됐는지만. 나머지 문장은 펼쳤을 때 */
  const say1 = d => K(d.say.k.replace(/ S&P500 종목은.*$/, ""), d.say.e.replace(/ About \d+ in 10.*$/, ""));
  function dayList(I, V) {
    const B = I.brief;
    return `<ol class="wb-tl">${B.days.map((d, i) => {
      const off = dead(d), wt = !off && wait(d, I), on = V.open.day === d.d && !off && !wt, tag = off ? `<em class="wb-g">${K("휴장", "Closed")}</em>` : wt ? `<em class="wb-g q">${K("미갱신", "Pending")}</em>` : "", n = (d.news || [])[0];
      const head = `<span class="d"><b>${wd(d.w)}</b><small>${day(d.d)}</small></span><span class="t">${off || wt ? `${tag}<span class="z">${off ? K("한국·미국 모두 쉬는 날", "Both markets closed") : d.kr === "closed" ? K("한국 휴장 · 미국장 자료를 기다려요", "Korea closed. Waiting for US data") : K("미국장 자료를 기다려요", "Waiting for US data")}</span>` : `<span class="s">${esc(say1(d))}</span>${pxRow(d)}${n ? `<span class="n">${K("뉴스", "News")} ${newsN(n)}${ok(n.x) ? ` <b>${n.x}${K("배", "x")}</b>` : ""}</span>` : ""}${(d.ev || []).length || (d.er || []).length ? `<span class="n e">${[evTxt(d.ev), erTxt(d.er)].filter(Boolean).join(" · ")}</span>` : ""}`}</span>`;
      return `<li class="${on ? "on" : ""}${off || wt ? " no" : ""}">${off || wt ? `<div class="h">${head}</div>` : `<button type="button" class="h" data-wr="day:${d.d}" aria-expanded="${on}">${head}</button>`}${on ? `<div class="wb-dd">${detail(I, d, i)}</div>` : ""}</li>`;
    }).join("")}</ol>`;
  }

  /* ── 한 주 그래프 — 단위가 다른 값은 한 축에 겹치지 않고 칸을 나눈다. 요일을 누르면 모든 칸이 그 날 값으로 바뀐다 ── */
  const f1 = v => Math.round(v * 10) / 10;
  function weekPts(I) {
    const B = I.brief, W = B.week, w = cnnOf(I), p = k => { const b = (W.d0.px || {})[k]; return [0].concat(B.days.map(d => b && d.px && d.px[k] ? (d.px[k][1] / b - 1) * 100 : null)); };
    return { px: IX.map(([k, a, b], i) => ({ k, n: K(a, b), v: p(k), c: i })), vix: [W.d0.vix].concat(B.days.map(d => d.vix)), ndx: [W.d0.ndx].concat(B.days.map(d => d.ndx)), gpr: [W.d0.gpr].concat(B.days.map(d => d.gpr && d.gpr.p)), cnn: w ? [w.d0 && w.d0[0]].concat(w.days.map(x => x && x[0])) : null };
  }
  const PX = (w, big) => [8, big ? w - 92 : 8 + (w - 8) / 1.1];
  function plot(S, w, h, sel, B, big) {                                      /* S = [{v:[6], c}] · 값이 없는 날은 점을 찍지 않고 있는 날끼리만 잇는다 */
    const all = S.flatMap(s => s.v).filter(ok); if (all.length < 2) return "";
    let lo = Math.min(...all), hi = Math.max(...all); if (big) { lo = Math.min(lo, 0); hi = Math.max(hi, 0); } const pad = (hi - lo) * .14 || 1; lo -= pad; hi += pad;
    const [x0, x1] = PX(w, big), xs = i => x0 + (x1 - x0) * i / 5, y = v => 8 + (hi - v) / (hi - lo) * (h - 32), lab = [big ? K("전주", "Prev") : ""].concat(B.days.map(d => big ? wd(d.w) : K(d.w, (WD[d.w] || d.w)[0])));
    const ends = big ? S.filter(s => s.v.slice(1).some(ok)).map(s => { const i = s.v.reduce((a, v, j) => ok(v) ? j : a, 0); return { s, x: xs(i), y: y(s.v[i]) }; }).sort((a, b) => a.y - b.y) : [];
    ends.forEach((e, i) => { e.ty = Math.max(e.y, i ? ends[i - 1].ty + 17 : 8); }); for (let i = ends.length - 1, m = h - 26; i >= 0; i--) { if (ends[i].ty > m) ends[i].ty = m; m = ends[i].ty - 17; }
    const ex = Math.max(...ends.map(e => e.x), 0);
    return `<svg class="wb-p" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" aria-hidden="true">${big ? `<line class="z0" x1="${x0}" x2="${x1}" y1="${f1(y(0))}" y2="${f1(y(0))}"/>` : ""}${sel > 0 ? `<line class="hr" x1="${f1(xs(sel))}" x2="${f1(xs(sel))}" y1="4" y2="${h - 20}"/>` : ""}
      ${S.map(s => { const P = s.v.map((v, i) => ok(v) ? [xs(i), y(v)] : null).filter(Boolean); return `<g class="c${s.c}"><polyline points="${P.map(q => q.map(f1).join()).join(" ")}"/>${s.v.map((v, i) => ok(v) && (i === sel || (!big && P.length < 3)) ? `<circle cx="${f1(xs(i))}" cy="${f1(y(v))}" r="4.5"/>` : "").join("")}</g>`; }).join("")}
      ${ends.map(e => `<g class="c${e.s.c}"><path d="M${f1(e.x + 7)} ${f1(e.y)}L${f1(ex + 15)} ${f1(e.ty)}"/><text class="e" x="${f1(ex + 19)}" y="${f1(e.ty + 4)}">${esc(e.s.n)}</text></g>`).join("")}
      ${lab.map((t, i) => `<text class="x${i === sel ? " on" : ""}${i && dead(B.days[i - 1]) ? " o" : ""}" x="${f1(xs(i))}" y="${h - 4}" text-anchor="${i ? "middle" : "start"}">${t}</text>`).join("")}</svg>`;
  }
  function graph(I, V, root, part) {                                        /* part: 없으면 전부, "ix" 지수만, "md" 심리 넷만 */
    const B = I.brief, P = weekPts(I), lastI = Math.max(0, ...B.days.map((d, i) => d.px && (d.px.SPY || d.px.KOSPI) || ok(d.vix) ? i + 1 : 0)); if (!lastI) return "";
    const sel = V.open.hd && V.open.hd <= 5 ? V.open.hd : lastI, W = Math.min(X.vw(root), 560), half = Math.floor((W - 12) / 2) - 24, D = sel ? B.days[sel - 1] : null, when = D ? `${wd(D.w)} ${day(D.d)}` : "";
    const hit = (w, big) => { const [a, b] = PX(w, big), st = (b - a) / 5; return `<span class="wb-hit" style="left:${f1((a + st / 2) / w * 100)}%;width:${f1(st * 5 / w * 100)}%">${B.days.map((d, i) => `<button type="button" data-wr="hd:${i + 1}" aria-label="${wd(d.w)} ${day(d.d)}" aria-pressed="${sel === i + 1}"></button>`).join("")}</span>`; };
    const val = (v, n) => { const a = v && v[sel], b = v && v.slice(0, sel).filter(ok).pop(); return ok(a) ? `${n ? a.toFixed(n) : Math.round(a)}${ok(b) ? dl(n ? a - b : Math.round(a) - Math.round(b), n || 0) : ""}` : `<span class="z">${D && shut(D, "us") ? K("휴장", "closed") : K("미갱신", "pending")}</span>`; };
    const small = (n, v, k, miss) => `<div class="wb-c"><p><span>${n}</span><b>${v ? val(v, k) : `<span class="z">${miss}</span>`}</b></p>${v ? `<div class="wb-pl">${plot([{ v, c: 0 }], half, 84, sel, B)}${hit(half)}</div>` : ""}</div>`;
    const hd = `<h4 class="wr-h4">${part === "md" ? "투자 심리 변화" : K("한 주 흐름", "The week in charts")}<small>${when}</small></h4>`, hint = `<p class="wr-hint">${K("지수는 지난주 마지막 종가 대비 누적이에요. 요일을 누르면 그 날 값이 보여요.", "Indexes are cumulative from last week’s close. Tap a day to see its values.")}</p>`;
    const big = `<div class="wb-c big"><p>${P.px.map(s => `<span class="k c${s.c}"><i></i>${esc(s.n)} ${ok(s.v[sel]) ? pct(s.v[sel]) : `<em class="z">${D && shut(D, s.k === "KOSPI" ? "kr" : "us") ? K("휴장", "closed") : K("미갱신", "pending")}</em>`}</span>`).join("")}</p><div class="wb-pl b">${plot(P.px, W - 24, 132, sel, B, true)}${hit(W - 24, true)}</div></div>`, four = `<div class="wb-cs">${small(K("CNN 공포탐욕", "CNN mood"), P.cnn, 0, cnnNo())}${small(K("나스닥 공포탐욕", "Nasdaq mood"), P.ndx, 0)}${small("VIX", P.vix, 1)}${small(K("세계 긴장도", "World tension"), P.gpr, 0)}</div>`;
    return hd + (part === "md" ? "" : big) + (part === "ix" ? "" : four) + (part === "md" ? "" : hint);
  }

  /* ── 작은 캔들 차트 ── */
  function candle(b, L, ev, w, h, usd, af) {
    if (!b || b.length < 3) return `<p class="wr-t">${K("일봉 자료가 없어 그래프는 그리지 않았어요.", "No daily bars, so no chart.")}</p>`;
    const R = 74, lv = L.filter(l => ok(l.v)), all = b.flatMap(r => [r[2], r[3]]).concat(lv.map(l => l.v)), h0 = Math.max(...all), l0 = Math.min(...all), pd = (h0 - l0) * .07 || 1, tp = af ? 20 : 6, y = p => tp + (h0 + pd - p) / (h0 - l0 + 2 * pd) * (h - 22 - tp), cw = Math.min(16, (w - R - 4) / b.length), x = i => 3 + cw * (i + .5), pr = v => usd ? "$" + num(v, v < 10 ? 2 : v < 1000 ? 1 : 0) : num(v, 0);
    const q = lv.map(l => ({ ...l, y: y(l.v) })).sort((a, c) => a.y - c.y); q.forEach((l, i) => { l.t = Math.max(l.y, i ? q[i - 1].t + 27 : 8); }); for (let i = q.length - 1, m = h - 32; i >= 0; i--) { if (q[i].t > m) q[i].t = m; m = q[i].t - 27; }
    const M = ev.filter(e => ok(e.px)).map(e => { const i = b.findIndex(r => r[0] === e.d); return i < 0 ? "" : `<circle class="${e.k}" cx="${f1(x(i))}" cy="${f1(y(e.px))}" r="5"/>`; }).join(""), ex = x(b.length - 1) + cw / 2 + 2;
    const k0 = af ? b.findIndex(r => r[0] > af) : -1, AF = k0 > 0 ? `<rect class="af" x="${f1(x(k0) - cw / 2)}" y="2" width="${f1(cw * (b.length - k0))}" height="${h - 24}" rx="4"/><text class="aft" x="${f1(x(k0) - cw / 2 + (cw * (b.length - k0) < 66 ? -4 : 6))}" y="15"${cw * (b.length - k0) < 66 ? ' text-anchor="end"' : ""}>${K("손절 이후", "After stop")}</text>` : "";
    return `<svg class="wb-k" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" role="img" aria-label="${K("산 날부터 판 날까지 일봉", "Daily candles from buy to sell")}">${AF}${q.map(l => `<path class="l ${l.c}" d="M3 ${f1(l.y)}H${f1(ex)}L${f1(ex + 7)} ${f1(l.t)}"/><text class="${l.c}" x="${f1(ex + 11)}" y="${f1(l.t + 1)}">${l.n}</text><text class="v" x="${f1(ex + 11)}" y="${f1(l.t + 14)}">${pr(l.v)}</text>`).join("")}
      ${b.map((r, i) => `<g class="${r[4] >= r[1] ? "u" : "d"}"><line x1="${f1(x(i))}" x2="${f1(x(i))}" y1="${f1(y(r[2]))}" y2="${f1(y(r[3]))}"/><rect x="${f1(x(i) - cw * .34)}" width="${f1(cw * .68)}" y="${f1(y(Math.max(r[1], r[4])))}" height="${f1(Math.max(1, Math.abs(y(r[1]) - y(r[4]))))}"/></g>`).join("")}${M}
      <text class="x" x="3" y="${h - 4}">${day(b[0][0])}</text><text class="x" x="${f1(ex)}" y="${h - 4}" text-anchor="end">${day(b[b.length - 1][0])}</text></svg>`;
  }
  const isKr = t => /\.K[SQ]$/.test(t), krw = (v, d) => { try { return typeof wonTxt === "function" ? `<small class="kw" data-noi18n>${wonTxt(v, d, 1)}</small>` : ""; } catch (e) { return ""; } };
  const money = (v, t, d, n) => !ok(v) ? "—" : isKr(t) ? K(`${num(v, 0)}원`, `₩${num(v, 0)}`) : `$${num(v, n == null ? 2 : n)}${d ? krw(v, d) : ""}`, plus = (v, t, d) => !ok(v) ? "—" : `<b class="${cl(v)}">${v > 0 ? "+" : "−"}${isKr(t) ? K(`${num(Math.abs(v), 0)}원`, `₩${num(Math.abs(v), 0)}`) : `$${num(Math.abs(v))}`}</b>${!isKr(t) && d ? krw(v, d) : ""}`;
  const stockN = t => { const s = X.stockOf(t); return s && s.name ? s.name : t; }, nameT = t => `<span>${esc(stockN(t))}</span>${stockN(t) !== t ? ` <small data-noi18n>${esc(t)}</small>` : ""}`;

  /* 산 날부터 판 날까지의 시장 — 이 브리핑에 기록된 날만 */
  function during(I, a, b) {
    const L = I.brief.days.filter(d => d.d >= a && d.d <= b && (d.news || d.px.QQQ)); if (!L.length) return "";
    return dd(K("그 기간 시장", "Market then"), `<ul>${L.map(d => `<li><small>${day(d.d)}</small> ${K("나스닥100", "Nasdaq 100")} ${pxTxt(d, "QQQ", "us")}${d.news && d.news[0] ? ` <small>· ${newsN(d.news[0])}</small>` : ""}</li>`).join("")}</ul>`, "w");
  }
  /* ── 손절 이후 — 발행본은 그대로 두고 stops.json에서 이어 센 값(판 값 대비 종가) ── */
  const STP = () => (window.WR && window.WR.ST.stp) || {};
  function afterBox(A, B, bot) {
    if (!A || !A.n) return "";
    const say = A.back ? K(`${A.back}거래일째에 산 값을 되찾았어요`, `Back at the buy price on day ${A.back}`) : A.n >= 20 ? K("20거래일 안에 산 값을 되찾지 못했어요", "Never back at the buy price in 20 days") : K("아직 산 값을 되찾지 못했어요", "Not back at the buy price yet"), s = B && B.n ? [["up", B.up, K("반등", "Up")], ["eq", B.eq, K("비슷", "Flat")], ["dn", B.dn, K("더 하락", "Down")]] : [];
    return `<div class="wb-af"><p><b>${bot ? K("매도 이후", "After the sale") : K("손절 이후", "After the stop")} <small>${K("판 값 대비 종가 · 거래일 기준", "close vs. sale price, trading days")}</small></b></p><ul>${[1, 3, 5, 10, 20].map(n => `<li><small>${K(`${n}일`, `Day ${n}`)}</small><b>${ok(A.r[n]) ? pct(A.r[n]) : `<i>${K(`${n - A.n}일 남음`, `in ${n - A.n}d`)}</i>`}</b></li>`).join("")}</ul><p class="wb-aq">${say}</p>
      ${s.length ? `<p class="wb-at"><b>${K(`손절 ${B.n}건의 ${B.h}거래일 뒤`, `${B.n} stops, ${B.h} days later`)}</b><small>${K(`±${B.cut}% 기준`, `±${B.cut}% cut`)}</small></p><div class="wb-ab" aria-hidden="true">${s.map(([k, v]) => v ? `<i class="k-${k}" style="flex:${v}"></i>` : "").join("")}</div><p class="wb-al">${s.map(([k, v, n]) => `<span><i class="k-${k}"></i>${n} <b>${v}</b></span>`).join("")}</p>` : ""}</div>`;
  }
  /* ── 모의매매 로봇(실제 전진 기록) ── */
  /* 판 까닭 — 이 로봇들은 손절 주문을 걸지 않는다. 손실로 끝나도 기간 만료·추세 이탈로 판 것은 그대로 적는다 */
  const WHY = { 익절: ["익절", "Target hit"], 기한: ["기간 만료 매도", "Time limit"], "50일선 아래": ["추세 이탈 매도", "Trend exit"] }, whyN = (w, win) => WHY[w] ? K(...WHY[w]) : win ? K("이익 매도", "Gain") : K("손실 매도", "Loss");
  const byWhy = R => R.by ? Object.keys(WHY).filter(k => R.by[k]).map(k => K(`${WHY[k][0]} ${R.by[k]}건`, `${WHY[k][1]} ${R.by[k]}`)).join(" · ") : "";
  function robotCase(I, V, t, w) {
    const id = t.no + t.k + t.d, on = V.open.cs === id, live = !t.x, win = !live && t.r > 0, to = t.x || I.brief.robot.to, A = !live && !win && (STP().bot || {})[`${t.no}|${t.k}|${t.d}`], tb = A ? t.b.concat(A.add || []) : t.b;
    return `<li class="wb-case"><p class="h"><em class="wb-g ${live ? "q" : win ? "w" : "l"}">${live ? K("진행 중", "Open") : whyN(t.why, win)}</em><b>${nameT(t.k)}</b><span class="r">${pct(t.r)}</span></p>
      ${candle(tb, [{ n: K("산 값", "Buy"), v: t.p, c: "b" }].concat(live ? [] : [{ n: K("판 값", "Sell"), v: t.xp, c: win ? "s" : "o" }]), [{ d: t.d, k: "b", px: t.p }].concat(live ? [] : [{ d: t.x, k: win ? "s" : "o", px: t.xp }]), w, A ? 180 : 150, !isKr(t.k), A && A.d)}
      <p class="wb-cp"><span><small>${K(`${day(t.d)} 산 값`, `Buy ${day(t.d)}`)}</small><b>${money(t.p, t.k)}</b></span><span><small>${live ? K("지금까지", "So far") : K(`${day(t.x)} 판 값`, `Sell ${day(t.x)}`)}</small><b>${live ? pct(t.r) : money(t.xp, t.k)}</b></span><span><small>${K("보유", "Held")}</small><b>${K(`${t.h}거래일`, `${t.h} days`)}</b></span></p>${afterBox(A, null, 1)}
      <button type="button" class="wb-more" data-wr="case:${esc(id)}" aria-expanded="${on}">${K(esc(t.g[0]), esc(t.g[1]))}${t.s ? ` · ${K(`${day(t.s)} 발생`, day(t.s))}` : ""}</button>${on ? `<dl class="wb-dl">${dd(K("로봇", "Robot"), `<span>${esc(rob(t.rn, t.no))}</span>`)}
      ${t.buy && !EN() ? dd("판단 근거", `${esc(t.buy)}<small class="b">파는 규칙 · ${esc(t.sell || "")}</small>`) : ""}
      ${dd(K("산 값", "Bought"), money(t.p, t.k, t.d))}${live ? "" : dd(K("판 값", "Sold"), `${money(t.xp, t.k, t.x)}${t.why ? ` <small>${whyN(t.why, win)}</small>` : ""}`)}
      ${dd(K("수량·투자금", "Size"), ok(t.a) ? `${num(t.q, 2)}${K("주", " sh")} · ${money(t.a, t.k, t.d, 0)}` : "—")}
      ${live ? "" : dd(K("손익", "Result"), `${plus(t.pl, t.k, t.x)}<small class="b">${K(`비용 빼기 전 ${sg(t.gr)}% · 뺀 뒤 ${sg(t.r)}%`, `before costs ${sg(t.gr)}% · after ${sg(t.r)}%`)}</small>`)}${during(I, t.d, to)}</dl>` : ""}</li>`;
  }
  const rob = (n, no) => EN() && HAN.test(n) ? `Robot ${no}` : n;
  const kpi = L => `<div class="wb-kp${L.length > 4 ? " k5" : ""}">${L.map(([a, b, c]) => `<div><small>${a}</small><b>${b}</b>${c ? `<small class="s">${c}</small>` : ""}</div>`).join("")}</div>`;
  function robotBox(I, V, root) {
    const R = I.brief.robot, w = Math.min(X.vw(root), 420) - 28, hd = `<h4 class="wr-h4">${K("모의매매 로봇", "Paper-trading robots")}<em class="wr-b live">${K("실제 모의운영", "Live record")}</em><small>${R && R.from ? K(`${day(R.from)}${R.from === R.start ? " 종가" : ""}~${day(R.to)}`, `${day(R.from)}${R.from === R.start ? " close" : ""}–${day(R.to)}`) : K("이번 주", "this week")}</small></h4>`;
    if (!R || !R.from) return `${hd}<p class="wr-none">${K("이번 주 로봇 기록이 아직 없어요.", "No robot record for this week yet.")}</p>`;
    const L = R.robots.filter(r => ok(r.r)), av = L.length ? L.reduce((a, r) => a + r.r, 0) / L.length : null, rate = n => R.n ? Math.round(n / R.n * 100) + "%" : "—";
    const WX = window.WX, tb = `<table class="wr-pt t wb-rt"><thead><tr><th>${K("로봇", "Robot")}</th><th>${K("수익률", "Return")}</th><th>${K("거래", "Trades")}</th></tr></thead><tbody>${R.robots.map(r => { const y = !r.t && WX ? WX.idle(I, r.no) : ""; return `<tr><th scope="row"><span>${esc(rob(r.n, r.no))}</span>${y ? `<small>${y}</small>` : ""}</th><td>${pct(r.r)}</td><td>${K(`${r.t}건`, r.t)}</td></tr>`; }).join("")}</tbody></table>`;
    return `${hd}${kpi([[K("평균 수익률", "Avg return"), pct(av), ""], [K("나스닥100", "Nasdaq 100"), pct(R.qqq), ""], [K("끝난 거래", "Closed"), K(`${R.n}건`, R.n), ""], [K("승률", "Win rate"), rate(R.w), R.n ? K(`손실률 ${rate(R.l)}`, `losses ${rate(R.l)}`) : ""], [K("보유 중", "Open"), K(`${R.no}건`, R.no), ""]])}
      ${R.n || R.no ? "" : `<p class="wr-p1 wb-e">${K("매수 조건이 나온 로봇이 없어 모두 관망했어요.", "No robot saw its buy condition, so all of them waited.")}</p>`}${tb}
      ${byWhy(R) ? `<p class="wr-t">${byWhy(R)}</p>` : ""}${R.cases.length || R.open.length ? `<ul class="wb-cl">${R.cases.concat(R.open.slice(0, 2)).map(t => robotCase(I, V, t, w)).join("")}</ul>` : ""}
      ${R.miss.length ? `<p class="wr-t wb-ms"><b>${K(`사지 못한 주문 ${R.nm}건`, `${R.nm} orders not bought`)}</b> ${R.miss.map(m => `${nameT(m.k)} <small>${day(m.d)}${EN() ? "" : " · " + esc(m.why)}</small>`).join(", ")}</p>` : ""}
      <p class="wr-t">${K(`로봇마다 1만 달러로 시작한 모의 계좌예요. 비용을 뺀 값이고 과거 시험 결과는 섞지 않았어요.`, `Each robot runs a $10,000 paper account, net of costs. No backtest results are mixed in.`)}</p>`;
  }
  /* ── 모의주문 연구 사례(지난 가격으로 시험) ── */
  const LK = { up: ["손절 뒤 반등", "Rebounded"], dn: ["손절 뒤 하락", "Fell further"], fill: ["체결", "Filled", "지정가까지 내려와 샀어요", "The price reached the limit and it was bought"], none: ["미체결", "Not filled", "지정가까지 내려오지 않아 사지 않았어요", "The price never reached the limit"], part: ["분할익절", "Split profit", "두 번에 나눠 이익을 챙겼어요", "Profit taken in two steps"], stop: ["손절", "Stopped", "손절가에 닿아 팔았어요", "Sold at the stop price"], miss: ["손절 미체결", "Stop missed", "손절가를 건너뛰고 내려가 제때 팔지 못했어요", "The price jumped past the stop, so the sale was late"] };
  const EK = { buy: ["매수", "Buy"], t1: ["1차 익절", "Target 1"], t2: ["2차 익절", "Target 2"], stop: ["손절", "Stop"], late: ["늦은 손절", "Late stop"], miss: ["손절 미체결", "Stop missed"], dump: ["정리 매도", "Forced exit"], end: ["기간 끝 매도", "Time exit"] };
  function labBox(I, V, root) {
    const L = I.brief.lab; if (!L || !L.cases) return "";
    /* 익절 · 손절 뒤 반등 · 손절 뒤 하락을 같은 크기로 먼저, 나머지 주문 결과는 그 아래. 사례는 갈래마다 가장 최근 것 하나 */
    const BL = L.bal || (STP().bal || {})[I.id], bc = (BL && BL.cases) || {}, T = bc.up && bc.dn && L.cases.part ? ["part", "up", "dn"] : [], ks = T.concat(Object.keys(LK).filter(k => L.cases[k] && !T.includes(k))), on = ks.includes(V.open.lab) ? V.open.lab : ks[0], t = L.cases[on] || bc[on], w = Math.min(X.vw(root), 420) - 28; if (!t) return "";
    const A = t.after || (on === "stop" || on === "miss" ? (STP().lab || {})[`${t.t}|${t.s}`] : null), bars = A && A.add ? t.bars.concat(A.add) : t.bars;
    const b = L.by, cnt = { up: BL && BL.up, dn: BL && BL.dn, fill: L.filled, none: b.none, part: b.part, stop: b.stop, miss: b.miss }, ev = (t.ev || []).filter(e => EK[e.k]), F = [], n = x => ev.filter(e => e.k === x);
    ev.forEach(e => { const z = F[F.length - 1]; if (e.k === "miss" && z && z.k === "miss") { z.n++; z.to = e.d; } else F.push({ ...e, n: 1, to: e.d }); });
    const sold = ev.filter(e => e.k !== "buy" && ok(e.px)), lines = [{ n: K("지정가", "Limit"), v: t.buy, c: "b" }].concat(on === "part" ? sold.slice(0, 2).map((e, i) => ({ n: K(`익절 ${i + 1}`, `Target ${i + 1}`), v: e.px, c: "s" })) : on === "none" ? [] : [{ n: K("손절가", "Stop"), v: t.trig, c: "o" }]);
    return `<h4 class="wr-h4">${K("모의주문 연구 사례", "Paper-order study cases")}<em class="wr-b">${K("과거 시험", "Past test")}</em></h4><p class="wr-t">${K("실제 주문도, 로봇 기록도 아니에요.", "Not real orders and not the robots’ record.")}</p>
      ${[T, ks.slice(T.length)].filter(g => g.length).map(g => seg(on, g.map(k => [k, `${K(LK[k][0], LK[k][1])}<small>${K(`${num(cnt[k], 0)}건`, num(cnt[k], 0))}</small>`, "lab"]), "lab n" + g.length)).join("")}
      <div class="wb-case"><p class="h"><b>${nameT(t.t)}</b><span class="r">${ok(t.r) ? pct(t.r) : `<i>${K("거래 없음", "no trade")}</i>`}</span></p>${LK[on][2] ? `<p class="s">${K(LK[on][2], LK[on][3])}${t.open ? K(" · 아직 보유 중", " · still open") : ""}</p>` : ""}
      ${candle(bars, lines, ev.filter(e => ok(e.px)).map(e => ({ d: e.d, px: e.px, k: e.k === "buy" ? "b" : e.k[0] === "t" ? "s" : "o" })), w, A ? 188 : 158, !t.kr, A && A.d)}
      <ol class="wb-ev"><li><small>${day(t.s)}</small><span>${K("신호 · 지정가 주문", "Signal, limit order")}</span><b>${money(t.buy, t.t, t.s)}</b></li>${F.map(e => `<li><small>${day(e.d)}${e.n > 1 ? `~${day(e.to)}` : ""}</small><span>${K(EK[e.k][0], EK[e.k][1])}${e.n > 1 ? K(` ${e.n}일`, ` ${e.n} days`) : e.q && e.q !== t.q ? K(` ${num(e.q, 0)}주`, ` ${num(e.q, 0)} sh`) : ""}</span><b>${ok(e.px) ? money(e.px, t.t, e.d) : "—"}</b></li>`).join("")}${on === "none" ? `<li><small>${day(t.end)}</small><span>${K("체결 안 됨 · 주문 취소", "Not filled, cancelled")}</span><b>—</b></li>` : ""}</ol>${afterBox(A, BL)}</div>${window.WN ? window.WN.caseTxt(I, on) : ""}
      ${foldX(V, "lb", K("전체 결과와 규칙", "All results and the rule"), K(`${num(L.n, 0)}건 중 체결 ${num(L.filled, 0)}건`, `${num(L.filled, 0)} of ${num(L.n, 0)} filled`), () => `<dl class="wr-dl">${dd(K("기간", "Period"), `${ymd(L.from)} ~ ${ymd(L.asof)} <small>${K(`신호가 난 날 ${L.days}일`, `${L.days} signal days`)}</small>`)}${dd(K("이익으로 끝남", "Ended in profit"), `${K(`${L.win}건`, L.win)} <small>${K(`체결된 주문의 ${Math.round(L.win / L.filled * 100)}%`, `${Math.round(L.win / L.filled * 100)}% of filled`)}</small>`)}${dd(K("한 건 평균", "Average"), `${pct(L.avg, 2)} <small>${K("비용 뺀 값", "net of costs")}</small>`)}${dd(K("규칙", "Rule"), K(`신호 난 날 종가에서 하루 변동폭의 ${L.rule.below * 100}%만큼 아래에 지정가를 두고 ${L.rule.valid}거래일만 기다려요. 절반씩 두 번 익절하고 최대 ${L.rule.hold}거래일 들고 있어요.`, `A limit order ${L.rule.below * 100}% of a daily range below the signal close, valid ${L.rule.valid} session. Half sold at each of two targets, held at most ${L.rule.hold} sessions.`))}</dl><p class="wr-t">${K("이 규칙은 과거 검증에서 합격선을 넘지 못해 추천 가격으로 쓰지 않아요. 같은 날 신호가 몰리는 일이 많아 건수만큼 서로 다른 사례는 아니에요.", "The rule did not pass our past-data test, so it is not used as a recommended price. Many signals fall on the same days, so the cases are not independent.")}</p>`)}`;
  }
  /* ── 나의 모의주문 — 이 기기에서만 ── */
  function mine() {
    if (EN()) return ""; let L = []; try { L = (JSON.parse(localStorage.getItem("ss-paper")) || {}).o || []; } catch (e) { L = []; } L = L.filter(o => !o.hid);
    return `<div class="wb-my" data-wbmine><span><b>나의 모의주문</b><small>${L.length ? `이 기기에 저장된 주문 ${L.length}건` : "아직 저장한 주문이 없어요"}</small></span>${L.length ? `<button type="button" data-wr="mine">결과 보기</button>` : ""}</div><p class="wr-t">나의 주문은 이 기기에서만 보여요. 리포트나 저장한 이미지에는 들어가지 않아요.</p>`;
  }

  /* ── 다음 주 — 일정과 앞서 움직이는 테마 ── */
  function leadBox(I, V) {
    const L = ["econ", "opt", "liq"].map(t => [t, topOf(I, t).slice(0, 3)]).filter(x => x[1].length); if (!L.length) return "";
    return `<h4 class="wr-h4">${K("먼저 움직이는 테마", "Themes moving early")}<em class="wr-b">${K("관찰용", "Watch only")}</em></h4><dl class="wr-dl wb-ld">${L.map(([t, R]) => `<div><dt>${tn(t).replace(" 선행", "")}</dt><dd>${R.map(r => (r.reps || []).length ? `<button type="button" data-wr="ld:${t}|${esc(r.k)}" aria-expanded="${V.open.ld === t + "|" + r.k}">${dotK(r.k)}<span>${esc(nameOf(I, r.k))}</span></button>` : `<span>${dotK(r.k)}<span>${esc(nameOf(I, r.k))}</span></span>`).join("")}${(x => x ? X.chips(x.reps) : "")(R.find(r => V.open.ld === t + "|" + r.k))}</dd></div>`).join("")}</dl><p class="wr-hint">${K("테마를 누르면 관련 종목이 나와요", "Tap a theme to see its stocks")}</p>`;
  }
  function nextBox(I) {
    const N = I.brief.next, B = I.brief; if (!N) return "";
    const li = d => { const c = [d.us && d.us !== "open" ? K(d.us === "half" ? "미국 단축 거래" : "미국 휴장", d.us === "half" ? "US half day" : "US closed") : "", d.kr && d.kr !== "open" ? K("한국 휴장", "Korea closed") : ""].filter(Boolean); return `<li><span class="d">${d.w ? `<b>${wd(d.w)}</b>` : ""}<small>${day(d.d)}</small></span><span>${[evTxt(d.ev), erTxt(d.er), c.join(" · ")].filter(Boolean).join(" · ")}</span></li>`; };
    return `<h4 class="wr-h4">${K("다음 주 일정", "Next week’s calendar")}<small>${day(N.a)}~${day(N.b)}</small></h4>${B.evok === false ? `<p class="wr-none">${K("일정 자료를 받지 못했어요.", "Calendar not available.")}</p>` : `${N.days.length ? `<ul class="wb-nx">${N.days.map(li).join("")}</ul>` : `<p class="wr-t">${K("큰 일정이 없어요.", "Nothing major.")}</p>`}${N.later.length ? `<p class="wr-t">${K("그 뒤", "Later")} · ${N.later.map(d => `${day(d.d)} ${evTxt(d.ev)}`).join(" · ")}</p>` : ""}<p class="wr-t">${K("시각은 한국시간이에요. 실적은 관심종목만 보여드려요.", "Times are KST. Earnings cover watchlist stocks only.")}</p>`}`;
  }

  /* ── 맨 위: 지수 셋 · 심리 넷(지난주와 비교) · 국면 ── */
  const ZN = [[25, "극단적 공포", "Extreme fear"], [45, "공포", "Fear"], [56, "중립", "Neutral"], [76, "탐욕", "Greed"], [101, "극단적 탐욕", "Extreme greed"]], GZ = [[20, "낮음", "Low"], [60, "보통", "Normal"], [80, "주의", "Elevated"], [95, "높음", "High"], [101, "매우 높음", "Very high"]], zone = (L, v) => { const r = L.find(x => v < x[0]); return K(r[1], r[2]); };
  function mood4(I) {
    const B = I.brief, W = B.week, L = f => [...B.days].reverse().map(f).find(ok), w = cnnOf(I), cz = w && w.days.filter(Boolean).pop(), c0 = w && w.d0, g = L(d => d.gpr && d.gpr.p), gd = [...B.days].reverse().find(d => d.gpr && ok(d.gpr.p)), vp = (I.market || {}).vix_pctl, n = L(d => d.ndx), v = L(d => d.vix);
    const cell = (a, now, was, lo, hi, dgt, st, miss) => { const f = x => Math.max(2, Math.min(98, (x - lo) / (hi - lo) * 100)).toFixed(1), d = ok(now) && ok(was) ? (dgt ? now - was : Math.round(now) - Math.round(was)) : null; return `<div><small>${a}</small>${ok(now) ? `<b>${dgt ? now.toFixed(dgt) : Math.round(now)}</b>${ok(d) ? `<em class="${rd(d, dgt) ? cl(d) : ""}">${rd(d, dgt) ? (d > 0 ? "▲" : "▼") + rd(d, dgt).toFixed(dgt) : K("그대로", "same")}</em>` : ""}<span class="tr" aria-hidden="true">${ok(was) ? `<i class="w" style="left:${f(was)}%"></i>` : ""}<i style="left:${f(now)}%"></i></span><small class="s">${st}</small>` : `<b class="z">${miss || K("미갱신", "pending")}</b>`}</div>`; };
    return `<div class="wb-md">${cell(K("CNN 공포탐욕", "CNN F&amp;G"), cz && cz[0], c0 && c0[0], 0, 100, 0, cz ? fgN(cz[1]) || zone(ZN, cz[0]) : "", cnnNo())}${cell(K("나스닥 심리", "NDX mood"), n, W.d0.ndx, 0, 100, 0, ok(n) ? zone(ZN, n) : "")}${cell("VIX", v, W.d0.vix, 10, 40, 1, ok(vp) ? (vp < 30 ? K("낮은 편", "Low") : vp < 70 ? K("보통", "Normal") : vp < 90 ? K("높은 편", "High") : K("매우 높음", "Very high")) : "")}${cell(K("세계 긴장도", "Tension"), g, W.d0.gpr, 0, 100, 0, ok(g) ? zone(GZ, g) : "")}</div>${gd ? `<p class="wb-mn">${K(`○ 지난주 ● 이번 주 · 세계 긴장도는 ${day(gd.gpr.d)} 자료`, `○ last week ● now · tension as of ${day(gd.gpr.d)}`)}</p>` : ""}`;
  }
  const LVN = { strong: ["상승장", "Bull market"], neutral: ["중립장", "Neutral market"], caution: ["주의장", "Caution"], weak: ["하락장", "Bear market"] };
  function topRow(I) {
    const W = I.brief.week, x = window.WX && window.WX.D(I), pv = { SPY: x && x.bench.us.p, KOSPI: x && x.bench.kr.p, QQQ: x && x.qqq && x.qqq.p }, L = ["KOSPI", "SPY", "QQQ"].map(k => IX.find(r => r[0] === k)), m = I.market || {};
    return `<div class="wb-ix">${L.map(([k, a, b]) => `<div><small>${K(a, b)}</small>${ok(wkP(W, k)) ? pct(wkP(W, k)) : `<b class="z">${K("미갱신", "pending")}</b>`}${ok(pv[k]) ? `<small class="s">${K("지난주", "prev")} ${sg(pv[k])}%</small>` : ""}</div>`).join("")}</div>${mood4(I)}${window.WX ? window.WX.glance(I) : ""}`;
  }
  const TB = [["th", "테마", "Themes"], ["st", "종목", "Stocks"], ["day", "일지", "Diary"], ["bot", "로봇", "Robots"], ["next", "다음 주", "Next"]];
  const span = B => `${md(B.days[0].d)}~${md(B.days[4].d)}`;
  function body(I, V, root, P) {
    if (window.WN && window.WN.on(I)) { css(); return window.WN.body(I, V, root, P); }
    css(); const B = I.brief, WX = window.WX, has = !!(WX && WX.D(I)), tab = TB.some(t => t[0] === V.tab) ? V.tab : has ? "th" : "day", m = I.market || {};
    cnnLoad(() => X.redraw(root));
    const inner = tab === "th" ? WX ? WX.themes(I, V) : "" : tab === "st" ? WX ? WX.stocks(I, V) : ""
      : tab === "day" ? `<div class="wb-g2"><div>${graph(I, V, root)}</div><div>${dayList(I, V)}${P.after(I)}</div></div><p class="wr-t wb-end">${K("뉴스와 지수는 같은 날 일을 나란히 적은 것이고, 원인이라는 뜻은 아니에요.", "News and prices are listed side by side. It does not mean one caused the other.")}</p>${foldX(V, "src", K("자료 출처와 기준", "Sources"), "", srcBox)}`
      : tab === "bot" ? `<div class="wb-g2"><div>${robotBox(I, V, root)}${window.WA ? window.WA.box(I, V) : ""}</div><div>${labBox(I, V, root)}</div></div>${mine()}`
        : `<div class="wr-g"><div>${P.topBox(I, V)}${trackMini(I)}</div><div>${crossTop(I)}${leadBox(I, V)}${nextBox(I)}</div></div>${P.rankBox(I, V, root)}<div class="wr-fs">${foldX(V, "sm", K("이번 주 요약", "This week in short"), K(`${(I.summary || []).length}가지`, `${(I.summary || []).length} points`), () => P.sumBox(I, V, true))}${(I.compare || []).length ? foldX(V, "cmp", K("핵심 테마 비교", "Key themes compared"), K("왜 뽑혔는지", "why they stand out"), () => P.cmpBox(I)) : ""}${P.folds(I, V)}</div>`;
    const t = has && WX.say(I, wkP(B.week, "KOSPI"), wkP(B.week, "SPY")), lv = LVN[m.level], same = m.prev && m.prev === m.level;
    return `<p class="wr-hd"><b>${esc(P.lab(I.label))}</b> · ${day(B.days[0].d)}~${day(B.days[4].d)}${P.hdTag(I)}</p><h3 class="wr-hl${t && t[1] ? " two" : ""}">${t ? `${esc(t[0])}${t[1] ? `<span>${EN() ? t[1] : esc(t[1])}</span>` : ""}` : esc(K(B.week.say.k, B.week.say.e))}</h3>${P.wait}${lv ? `<p class="wb-rg"><span>${K("시장 국면", "Regime")}</span><b>${K(m.ko || lv[0], lv[1])}</b>${m.prev ? `<small>${same ? K("지난주와 같음", "unchanged") : LVN[m.prev] ? K(`지난주 ${LVN[m.prev][0]}`, `was ${LVN[m.prev][1]}`) : ""}</small>` : ""}</p>` : ""}${topRow(I)}${tab === "next" ? "" : P.missBox(I)}
      <div class="wr-seg wb-tab n5" role="group" aria-label="${K("브리핑 나눠 보기", "Briefing sections")}">${TB.map(([k, a, b]) => `<button type="button" data-wr="tab:${k}" aria-pressed="${k === tab}" class="${k === tab ? "on" : ""}">${K(a, b)}</button>`).join("")}</div>
      <div class="wb-in" data-wbtab="${tab}">${inner}</div>${P.buttons}`;
  }
  /* ── 여러 지표에서 함께 강한 테마(발행본 cross 그대로) ── */
  function crossTop(I) {
    const L = (I.cross || []).filter(r => (r.hit || []).length >= 2).slice(0, 4); if (!L.length) return "";
    const N = { tech: ["기술", "Technical"], opt: ["옵션", "Options"], econ: ["실물경제", "Economy"], liq: ["유동성", "Liquidity"] };
    return `<h4 class="wr-h4">${K("여러 지표가 함께 강한 테마", "Strong on several gauges")}</h4><ul class="wb-xt">${L.map(r => `<li><b>${dotK(r.k)}<span>${esc(nameOf(I, r.k))}</span></b><span>${r.hit.map(h => N[h] ? `${K(N[h][0], N[h][1])} ${K(`${r[h][0]}위`, `#${r[h][0]}`)}` : "").filter(Boolean).join(" · ")}</span>${((I.reps || {})[r.k] || []).length ? `<p>${I.reps[r.k].map(t => { const s = X.stockOf(t), n = esc(EN() ? t : (s && s.name) || t); return s ? `<button type="button" data-wr="go:${esc(t)}">${n}</button>` : `<span>${n}</span>`; }).join(" ")}</p>` : ""}</li>`).join("")}</ul>`;
  }
  /* ── 지난 예측 추적 — 발행 때 AI 1위가 그 뒤 S&P500보다 얼마나 더 움직였는지. 60거래일 전 값은 '진행 중' ── */
  function trackMini(I) {
    const T = (ST.trk || {}).weeks || {}, R = (ST.res || {}).results || {}, L = [...new Set(Object.keys(T).concat(Object.keys(R)))].filter(id => id < I.id).sort().reverse().slice(0, 6).map(id => { const d = R[id], t = d || T[id], a = ((t || {}).types || {}).ai; return a && a[0] && ok(a[0].exc) ? { id, as: t.asof, a: a[0], n: d ? 60 : t.n, done: !!d || t.n >= (t.h || 60), sig: t.sig } : null; }).filter(Boolean);
    const hd = `<h4 class="wr-h4">${K("지난 예측은 얼마나 맞았나", "How past calls are doing")}<small>${K("AI 1위 − S&amp;P500", "AI No. 1 minus S&amp;P 500")}</small></h4>`; if (!L.length) return `${hd}<p class="wr-t">${K("아직 비교할 지난 리포트가 없어요.", "No earlier issue to compare yet.")}</p>`;
    const mx = Math.max(...L.map(r => Math.abs(r.a.exc)), 1), dn = L.filter(r => r.done);
    return `${hd}<ul class="wb-tk2">${L.map(r => `<li><span class="d">${day(r.as)}<small>${r.done ? K("확정", "final") : K(`${r.n}일째`, `day ${r.n}`)}</small></span><span class="m"><b>${esc(nameOf(I, r.a.key))}</b><i class="${cl(r.a.exc)}" style="width:${(Math.abs(r.a.exc) / mx * 100).toFixed(1)}%"></i></span><span class="v"><b class="${cl(r.a.exc)}">${sg(r.a.exc)}%p</b></span></li>`).join("")}</ul><p class="wr-t">${dn.length ? K(`확정 ${dn.length}건 중 ${dn.filter(r => r.a.exc > 0).length}건이 시장을 이겼어요.`, `${dn.filter(r => r.a.exc > 0).length} of ${dn.length} final results beat the market.`) : K("60거래일이 지나야 맞았는지 확정해요. 아직 확정된 결과는 없어요.", "Results are final only after 60 sessions. None yet.")}</p>`;
  }
  function srcBox() {
    return `<dl class="wr-dl">${dd(K("지수", "Indexes"), K("S&amp;P500은 SPY, 나스닥100은 QQQ의 종가 등락률이에요. 한국은 코스피 지수가 아니라 코스피200을 따라가는 ETF인 KODEX 200의 종가예요.", "S&amp;P 500 = SPY, Nasdaq 100 = QQQ, close to close. Korea uses the KODEX 200 ETF, which tracks the KOSPI 200, not the KOSPI index itself."))}${dd(K("뉴스", "News"), K("GDELT가 센 전 세계 온라인 기사 수예요. 배수는 최근 평소 건수와 비교한 값이고 제목은 원문 그대로예요.", "Worldwide online stories counted by GDELT. The multiple compares with the recent norm. Headlines are the originals."))}${dd(K("심리 지수", "Mood gauges"), K("CNN과 나스닥 공포탐욕 모두 이 사이트가 저장한 그날 종가 기준 값이에요. 첫 화면과 위젯에도 같은 값을 써요.", "Both gauges are this site’s saved values at each day’s close. The home screen and widgets use the same values."))}${dd(K("세계 긴장도", "World tension"), K("지정학 위험 지수(GPR)를 최근 10년과 비교한 위치예요. 처음 나온 값은 잠정치라 나중에 달라질 수 있어요.", "Where the geopolitical risk index (GPR) stands against the past 10 years. First values are provisional."))}${dd(K("옵션·유동성", "Options, liquidity"), K("그날 미국장이 끝난 뒤 저장한 값이에요. 유동성은 연준 자산에서 재무부 현금과 역레포를 뺀 값이에요.", "Saved after each US close. Liquidity = Fed assets minus Treasury cash and reverse repo."))}${dd(K("휴장·미갱신", "Closed vs pending"), K("휴장은 시장이 쉰 날, 미갱신은 자료가 아직 들어오지 않은 값이에요. 비어 있는 값은 채워 넣지 않아요.", "Closed = the market was shut. Pending = data not in yet. Missing values are never filled in."))}</dl>`;
  }

  /* ── 누름 ── */
  function act(a, v, V, I, root) {
    if (window.WN && window.WN.act(a, v, V, I, root)) return true;
    if (window.WX && a !== "tab" && window.WX.act(a, v, V, I, root)) return true;
    if (a === "tab") {                                                       /* 누른 칸이 화면에서 움직이지 않게 자리를 맞춘다 */
      const at = () => { const e = document.querySelector(`${root === "dlg" ? "#wrDlg" : "#wrSec"} .wb-tab`); return e ? e.getBoundingClientRect().top : null; }, y0 = at(); V.tab = v; X.redraw(root);
      X.late(() => { const y = at(); if (y0 != null && y != null && y !== y0) (root === "dlg" ? document.querySelector("#wrDlg .wr-bd") : window).scrollBy(0, y - y0); }); return true;
    }
    if (a === "ld") { V.open.ld = V.open.ld === v ? "" : v; X.redraw(root); return true; }
    if (a === "day") { V.open.day = V.open.day === v ? "" : v; X.redraw(root); return true; }
    if (a === "hd") { V.open.hd = +v; X.redraw(root); return true; }
    if (a === "case") { V.open.cs = V.open.cs === v ? "" : v; X.redraw(root); return true; }
    if (a === "lab") { V.open.lab = v; X.redraw(root); return true; }
    if (a === "mine") { if (typeof poLoad === "function") poLoad().then(() => { if (root === "dlg") window.WR.close(); window.PAPER.list(); }).catch(() => { if (typeof toast === "function") toast("모의주문을 불러오지 못했어요. 잠시 뒤 다시 눌러 주세요"); }); return true; }
    return false;
  }
  /* ── 이미지에 넣을 줄 — 핵심 숫자 넷과 요일별 한 줄, 로봇 한 줄. 이 기기의 모의주문은 넣지 않는다 ── */
  function lines(I) {
    const B = I.brief, W = B.week, last = [...B.days].reverse().find(d => ok(d.ndx)), R = B.robot, p = (v, n) => ok(v) ? [sg(v, n) + "%", v] : ["—", 0], av = R && R.robots.length ? R.robots.reduce((a, r) => a + r.r, 0) / R.robots.length : null;
    return { kp: IX.map(([k, a, b]) => [K(a, b), ...p(wkP(W, k))]).concat([[K("나스닥 심리", "NDX mood"), last && ok(W.d0.ndx) ? `${W.d0.ndx}→${last.ndx}` : "—", 0]]),
      days: B.days.map(d => [`${wd(d.w)} ${day(d.d)}`, dead(d) ? K("한국·미국 휴장", "Markets closed") : wait(d, I) ? K("자료 미갱신", "Data pending") : IX.map(([k, a, b]) => `${K(a, b)} ${shut(d, k === "KOSPI" ? "kr" : "us") ? K("휴장", "closed") : d.px[k] ? sg(d.px[k][0]) + "%" : K("미갱신", "pending")}`).join("   ")]),
      bot: R && R.from ? [K(`모의매매 로봇 ${R.robots.length}개 · ${md(R.from)}~${md(R.to)} 실제 기록`, `${R.robots.length} paper-trading robots · live record ${md(R.from)}–${md(R.to)}`), K(`끝난 거래 ${R.n}건 · 평균 ${ok(av) ? sg(av) + "%" : "—"} · 같은 기간 나스닥100 ${sg(R.qqq)}%`, `${R.n} closed trades · average ${ok(av) ? sg(av) + "%" : "—"} · Nasdaq 100 ${sg(R.qqq)}% over the same days`)] : null, hl: K(W.say.k, W.say.e), span: span(B) };
  }

  function css() {
    if (document.getElementById("wbCss")) return;
    const s = document.createElement("style"); s.id = "wbCss"; s.textContent = `
.wr{--wu:#d92f3a;--wn:#2f6fd6;--c0:#257de0;--c1:#f47230;--c2:#00a383}html[data-theme="dark"] .wr{--wu:#ff8a8f;--wn:#82b4ff;--c0:#5aa2f0;--c1:#e87d42;--c2:#17b294}
.wr .up{color:var(--wu)}.wr .dn{color:var(--wn)}.wr .z{color:var(--w2);font-weight:400}.wr [class^="wb-"] :is(b){font-weight:650}
.wb-kp{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));grid-template-rows:repeat(3,auto);gap:0;padding:12px 0;border-block:1px solid var(--wd);font-variant-numeric:tabular-nums}.wb-kp.k5{grid-template-columns:1.15fr 1.1fr 1fr .9fr .8fr}.wb-kp>div{min-width:0;padding:0 2px 0 10px;display:grid;grid-row:span 3;grid-template-rows:subgrid;align-content:start}.wb-kp>div+div{border-left:1px solid var(--wd)}.wb-kp>div:first-child{padding-left:0}.wb-kp small{display:block;min-width:0;font-size:12.5px;color:var(--w2);word-break:keep-all;overflow-wrap:anywhere;letter-spacing:-.045em}.wb-kp>div>b{display:block;font-size:17px;line-height:1.45;letter-spacing:-.035em;white-space:nowrap}
.wb-ai{display:grid;grid-template-columns:1.25fr .8fr 1.1fr;gap:10px;width:100%;margin:0;padding:12px 18px 12px 0;border:0;border-bottom:1px solid var(--wd);background:none;text-align:left;cursor:pointer;position:relative}.wb-ai::after{content:"";position:absolute;right:4px;top:50%;width:7px;height:7px;margin-top:-4px;border:solid var(--w3);border-width:1.75px 1.75px 0 0;transform:rotate(45deg)}.wb-ai>span{min-width:0}.wb-ai small{display:block;font-size:12.5px;color:var(--w2)}.wb-ai b{display:block;font-size:14.5px;line-height:1.45}.wb-ai b small{display:inline}.wb-ai b.no{color:var(--w2);font-weight:500}
.wr :is(.wb-ai b,.wb-ld) i{display:inline-block;width:8px;height:8px;border-radius:50%;background:var(--l);margin-right:5px;vertical-align:1px}html[data-theme="dark"] .wr :is(.wb-ai b,.wb-ld) i{background:var(--d)}
.wr .wr-hl.two{margin-bottom:10px}.wr-hl.two>span{display:block;font-size:16px;font-weight:500;letter-spacing:-.035em;margin-top:1px}.wb-rg{display:flex;align-items:baseline;gap:7px;margin:0 0 10px!important;font-size:14px}.wb-rg span{color:var(--w2)}.wb-rg b{font-weight:600}.wb-rg small{font-size:13px;color:var(--w2)}
.wb-ix{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));background:var(--ws);border-radius:14px;padding:12px 0;font-variant-numeric:tabular-nums}.wb-ix>div{padding:0 6px 0 14px;min-width:0}.wb-ix>div+div{border-left:1px solid var(--wd)}.wb-ix small{display:block;font-size:13px;color:var(--w2)}.wb-ix b{display:block;font-size:20px;line-height:1.4;letter-spacing:-.04em}.wb-ix small.s{font-size:12.5px}
.wb-md{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:0 14px;margin:14px 0 0;font-variant-numeric:tabular-nums}.wb-md>div{min-width:0}.wb-md small{display:block;font-size:12.5px;color:var(--w2);letter-spacing:-.06em;white-space:nowrap}.wb-md b{font-size:17px;letter-spacing:-.03em}.wb-md b.z{font-size:13px}.wb-md em{font-style:normal;font-size:12.5px;margin-left:4px;color:var(--w2)}.wb-md em.up{color:var(--wu)}.wb-md em.dn{color:var(--wn)}.wb-md .tr{display:block;position:relative;height:3px;border-radius:2px;background:var(--wd);margin:6px 0 5px}.wb-md .tr i{position:absolute;top:50%;width:9px;height:9px;margin:-4.5px 0 0 -4.5px;border-radius:50%;background:var(--w1)}.wb-md .tr i.w{background:var(--wb);box-shadow:inset 0 0 0 1.5px var(--w3)}.wb-md .s{letter-spacing:-.04em}@media (max-width:359px){.wb-md{gap:0 10px}.wb-md small{font-size:12px;letter-spacing:-.08em}.wb-md b{font-size:16px}.wb-md em{margin-left:2px;letter-spacing:-.05em}.wr-seg.wb-tab.n5 button{font-size:13.5px}}.wb-mn{font-size:12.5px;color:var(--w2);margin:6px 0 12px!important}
.wb-rt th small{display:block;font-size:12.5px;font-weight:400;color:var(--w2)}.wb-sy{margin:0 0 10px!important;font-size:14px}
.wb-xt{list-style:none;margin:0;padding:0}.wb-xt li{display:flex;flex-wrap:wrap;align-items:baseline;justify-content:space-between;gap:0 12px;padding:9px 0;font-size:14.5px}.wb-xt li+li{border-top:1px solid var(--wd)}.wb-xt li>b{font-weight:600}.wb-xt p{flex-basis:100%;margin:3px 0 0!important;display:flex;flex-wrap:wrap;gap:4px 12px;font-size:13.5px;color:var(--w2)}.wb-xt p button{border:0;background:none;padding:4px 0;color:var(--w1);font:inherit;text-decoration:underline;text-decoration-color:var(--w3);text-underline-offset:3px;cursor:pointer}.wb-xt li>span{font-size:13px;color:var(--w2)}.wr .wb-xt i{display:inline-block;width:8px;height:8px;border-radius:50%;background:var(--l);margin-right:6px;vertical-align:1px}html[data-theme="dark"] .wr .wb-xt i{background:var(--d)}
.wb-tk2{list-style:none;margin:0;padding:0;font-variant-numeric:tabular-nums}.wb-tk2 li{display:grid;grid-template-columns:54px minmax(0,1fr) 68px;gap:10px;align-items:center;padding:7px 0;font-size:14px}.wb-tk2 .d small{display:block;font-size:12.5px;color:var(--w2)}.wb-tk2 .m b{display:block;font-size:13.5px;font-weight:500}.wb-tk2 .m i{display:block;height:8px;border-radius:0 4px 4px 0;background:var(--w3);margin-top:3px;min-width:3px}.wb-tk2 .m i.up{background:var(--wu)}.wb-tk2 .m i.dn{background:var(--wn)}.wb-tk2 .v{text-align:right;font-size:15px}
.wb-tab{margin:18px 0 4px}.wr-seg.wb-tab.n5 button{padding:0 2px;letter-spacing:-.04em}.wb-tl .t>.s{margin:0;font-weight:500}.wb-tl .n.e{color:var(--w1);font-weight:500}.wb-tl .n.e small{font-size:12.5px}.wb-in{min-height:200px}
.wb-tl{list-style:none;margin:0;padding:8px 0 0;position:relative}.wb-tl>li{position:relative;padding-left:16px}.wb-tl>li::before{content:"";position:absolute;left:3px;top:0;bottom:0;width:1px;background:var(--wd)}.wb-tl>li:first-child::before{top:24px}.wb-tl>li:last-child::before{bottom:auto;height:24px}.wb-tl>li::after{content:"";position:absolute;left:0;top:21px;width:7px;height:7px;border-radius:50%;background:var(--w3);box-shadow:0 0 0 3px var(--wb)}.wb-tl>li.on::after{background:var(--c0)}.wb-tl>li.no::after{background:var(--wb);border:1.5px solid var(--w3);width:4px;height:4px}
.wb-tl .h{display:grid;grid-template-columns:42px minmax(0,1fr);gap:8px;width:100%;padding:13px 24px 13px 0;border:0;background:none;text-align:left;position:relative;font-size:14.5px;line-height:1.5}.wb-tl button.h{cursor:pointer}.wb-tl button.h::after{content:"";position:absolute;right:5px;top:20px;width:7px;height:7px;border:solid var(--w3);border-width:0 1.75px 1.75px 0;transform:rotate(45deg)}.wb-tl>li.on button.h::after{transform:rotate(-135deg);top:24px}.wb-tl .d b{display:block;font-size:15px;line-height:1.35}.wb-tl .d small{font-size:12.5px;color:var(--w2);font-variant-numeric:tabular-nums}
.wb-tl .t,.wb-tl .t>span{display:block;min-width:0}.wb-tl .no .t{display:flex;align-items:center;gap:8px;font-size:14px}.wb-tl .t>.wb-px{display:flex;flex-wrap:wrap;gap:1px 12px;font-size:13px;color:var(--w2);font-variant-numeric:tabular-nums}.wb-px b{font-size:13.5px}.wb-px i{font-style:normal;color:var(--w3)}.wb-px i.q{color:var(--w2)}.wb-tl .s{margin-top:2px}.wb-tl .n{margin-top:3px;font-size:13px;color:var(--w2)}.wb-tl .n b{color:var(--w1)}
.wb-g{flex:none;font-style:normal;font-size:12px;font-weight:600;line-height:1.6;border-radius:6px;padding:1px 7px;background:var(--wd);color:var(--w2);white-space:nowrap}.wb-g.q{background:none;box-shadow:inset 0 0 0 1px var(--w3)}.wb-g.w{background:color-mix(in srgb,var(--wu) 13%,var(--wb));color:var(--wu)}.wb-g.l{background:color-mix(in srgb,var(--wn) 13%,var(--wb));color:var(--wn)}
.wb-dd{padding:0 0 14px}.wb-m{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:1px;background:var(--wd);border-radius:12px;overflow:hidden;margin-bottom:6px}.wb-m>div{background:var(--ws);padding:9px 12px;min-width:0}.wb-m small{display:block;font-size:12.5px;color:var(--w2)}.wb-m b{display:block;font-size:16px;line-height:1.4;font-variant-numeric:tabular-nums}.wb-m b small{display:inline;font-size:13px;font-weight:600}.wb-m b small.up{color:var(--wu)}.wb-m b small.dn{color:var(--wn)}.wb-m .s{font-size:12px}.wb-m .z{font-size:13.5px}
.wb-dl{margin:0}.wb-dl>div{display:grid;grid-template-columns:84px minmax(0,1fr);gap:8px;padding:8px 0;font-size:14px;line-height:1.55;border-top:1px solid var(--wd)}.wb-dl>div:first-child{border-top:0}.wb-dl dt{color:var(--w2);font-size:13.5px}.wb-dl dd{margin:0;min-width:0}.wb-dl small{font-size:12.5px;color:var(--w2)}.wb-dl small.b{display:block;margin-top:3px}.wb-dl ul{list-style:none;margin:0;padding:0}.wb-dl li+li{margin-top:5px}.wb-dl a{color:inherit;text-underline-offset:3px;text-decoration-color:var(--w3)}.wb-dl dd>a{display:block;margin:4px 0 0;padding:4px 0;font-size:13.5px;line-height:1.5}.wb-dl dd>a small{display:block}.wb-dl small.u{display:block}.wb-dl .nw{white-space:nowrap}
.wb-c{background:var(--ws);border-radius:14px;padding:11px 12px 9px;min-width:0}.wb-c p{display:flex;flex-wrap:wrap;align-items:baseline;gap:2px 12px;font-size:13px;color:var(--w2);font-variant-numeric:tabular-nums}.wb-cs p{justify-content:space-between;gap:0 6px;min-height:22px}.wb-cs p>span{white-space:nowrap;letter-spacing:-.04em}.wb-c b{color:var(--w1);font-size:14.5px}.wb-c b.up{color:var(--wu)}.wb-c b.dn{color:var(--wn)}.wb-c b small{font-size:12.5px;font-weight:500}.wb-c em{font-style:normal}.wb-c .k i{display:inline-block;width:9px;height:3px;border-radius:2px;margin-right:5px;vertical-align:4px}.wb-c .k.c0 i{background:var(--c0)}.wb-c .k.c1 i{background:var(--c1)}.wb-c .k.c2 i{background:var(--c2)}
.wb-cs{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px;margin-top:8px}.wb-pl{position:relative;margin-top:6px}.wb-p{display:block;width:100%;height:auto;overflow:visible}.wb-hit{position:absolute;top:0;bottom:0;display:grid;grid-template-columns:repeat(5,1fr)}.wb-hit button{border:0;background:none;padding:0;cursor:pointer;min-width:0}
.wb-p polyline{fill:none;stroke-width:2;stroke-linejoin:round;stroke-linecap:round}.wb-p .c0 :is(polyline,path){stroke:var(--c0)}.wb-p .c1 :is(polyline,path){stroke:var(--c1)}.wb-p .c2 :is(polyline,path){stroke:var(--c2)}.wb-p .c0 circle{fill:var(--c0)}.wb-p .c1 circle{fill:var(--c1)}.wb-p .c2 circle{fill:var(--c2)}.wb-p circle{stroke:var(--ws);stroke-width:2}.wb-p path{fill:none;opacity:.6}.wb-p text{font-size:12px;fill:var(--w2)}.wb-p text.on{fill:var(--w1);font-weight:650}.wb-p text.o{opacity:.55}.wb-p text.e{font-size:12.5px;fill:var(--w1)}.wb-p .z0{stroke:var(--w3);stroke-dasharray:3 4;opacity:.7}.wb-p .hr{stroke:var(--w3);opacity:.55}
.wb-k{display:block;overflow:visible;max-width:100%;height:auto;margin:8px 0 6px}.wb-k .u line{stroke:var(--wu)}.wb-k .u rect{fill:var(--wu)}.wb-k .d line{stroke:var(--wn)}.wb-k .d rect{fill:var(--wn)}.wb-k .l{fill:none;stroke:var(--w3);stroke-width:1.2;stroke-dasharray:4 3}.wb-k .l.b{stroke:var(--wp)}.wb-k .l.s{stroke:var(--wu)}.wb-k .l.o{stroke:var(--wn)}.wb-k circle{stroke:var(--ws);stroke-width:2}.wb-k circle.b{fill:var(--wp)}.wb-k circle.s{fill:var(--wu)}.wb-k circle.o{fill:var(--wn)}.wb-k text{font-size:12px;fill:var(--w2)}.wb-k text.v{font-size:12.5px;font-weight:600;fill:var(--w1)}
.wb-cl{list-style:none;margin:12px 0 0;padding:0;display:grid;gap:10px}.wb-case{background:var(--ws);border-radius:14px;padding:13px 14px;min-width:0}.wb-case .h{display:flex;align-items:center;gap:8px;font-size:15.5px}.wb-case .h>b{min-width:0}.wb-case .h small{font-size:12.5px;font-weight:400;color:var(--w2)}.wb-case .r{margin-left:auto;font-size:16px;font-variant-numeric:tabular-nums;white-space:nowrap}.wb-case .r i{font-style:normal;font-size:13px;color:var(--w2)}.wb-case .s{font-size:13.5px;color:var(--w2);margin-top:2px}
.wb-cp{display:flex;gap:0;font-variant-numeric:tabular-nums;border-top:1px solid var(--wd);padding:9px 0 3px}.wb-cp span{flex:1;min-width:0}.wb-cp small{display:block;font-size:12.5px;color:var(--w2)}.wb-cp b{font-size:15px}.wb-more{display:block;width:100%;min-height:40px;border:0;background:none;padding:0 20px 0 0;text-align:left;font-size:13.5px;color:var(--w2);cursor:pointer;position:relative}.wb-more::after{content:"";position:absolute;right:4px;top:14px;width:7px;height:7px;border:solid var(--w3);border-width:0 1.75px 1.75px 0;transform:rotate(45deg)}.wb-more[aria-expanded=true]::after{transform:rotate(-135deg);top:18px}.wb-ms{margin:12px 0!important}.wr-t.wb-end{margin-bottom:14px}.wb-ms small{font-size:12.5px}
.wb-k .af{fill:var(--w3);opacity:.13}.wb-k text.aft{font-size:12px}.wb-af{margin-top:10px;padding-top:12px;border-top:1px solid var(--wd)}.wb-af p{margin:0;font-size:14px}.wb-af p small{font-size:12.5px;font-weight:400;color:var(--w2)}.wb-af ul{display:grid;grid-template-columns:repeat(5,minmax(0,1fr));margin:9px 0 7px;padding:0;list-style:none;font-variant-numeric:tabular-nums}.wb-af li{min-width:0;padding:0 0 0 7px}.wb-af li+li{border-left:1px solid var(--wd)}.wb-af li:first-child{padding-left:0}.wb-af li small{display:block;font-size:12px;color:var(--w2);letter-spacing:-.04em;white-space:nowrap}.wb-af li b{font-size:14px;letter-spacing:-.04em;white-space:nowrap}.wb-af li b i{font-style:normal;font-size:12.5px;font-weight:500;color:var(--w2)}.wb-af .wb-aq{font-size:13.5px;color:var(--w2)}.wb-af .wb-at{display:flex;justify-content:space-between;align-items:baseline;gap:8px;margin-top:14px}.wb-ab{display:flex;gap:2px;height:10px;margin:8px 0 7px}.wb-ab i{border-radius:3px;min-width:3px}.wb-af .k-up{background:var(--wu)}.wb-af .k-eq{background:var(--w3)}.wb-af .k-dn{background:var(--wn)}.wb-af .wb-al{display:flex;flex-wrap:wrap;gap:2px 16px;font-size:13.5px;font-variant-numeric:tabular-nums}.wb-al i{display:inline-block;width:8px;height:8px;border-radius:2px;margin-right:5px}@media (max-width:374px){.wb-af ul{grid-template-columns:repeat(4,minmax(0,1fr)) max-content}.wb-af li{padding:0 0 0 5px}.wb-af li small{font-size:12px}.wb-af li b{font-size:13px}.wb-af li b i{font-size:12px}}.wb-ev{list-style:none;margin:0;padding:0;font-size:14px;font-variant-numeric:tabular-nums}.wb-ev li{display:grid;grid-template-columns:auto minmax(0,1fr) auto;gap:10px;align-items:baseline;padding:7px 0;border-top:1px solid var(--wd)}.wb-ev small{font-size:12.5px;color:var(--w2)}.wb-ev li>small{min-width:38px}.wb-ev b{text-align:right}.wb-ev b small{font-weight:400}
.wr-seg.lab{margin:10px 0 8px}.wr-seg.lab+.wr-seg.lab{margin-top:-2px}.wr-seg.lab{grid-auto-columns:auto}.wr-seg.lab button{font-size:13.5px;padding:0 3px;line-height:1.3;letter-spacing:-.05em;min-height:46px;white-space:nowrap}.wr-seg.lab small{display:block;font-size:12px;font-weight:400;color:var(--w2)}
.wb-e{margin:12px 0 4px!important;font-size:14px}.wb-in .wr-h4 .wr-b{margin-left:7px;vertical-align:2px}
.wb-my{display:flex;align-items:center;justify-content:space-between;gap:10px;margin-top:22px;padding:12px 14px;border:1px solid var(--wd);border-radius:14px}.wb-my b{display:block;font-size:14.5px}.wb-my small{font-size:13px;color:var(--w2)}.wb-my button{flex:none;min-height:40px;border:0;border-radius:10px;padding:0 14px;background:var(--ws);font-size:14px;font-weight:600;cursor:pointer}
.wb-nx{list-style:none;margin:0;padding:0}.wb-nx li{display:grid;grid-template-columns:58px minmax(0,1fr);gap:10px;padding:9px 0;font-size:14.5px;line-height:1.55;align-items:baseline}.wb-nx li+li{border-top:1px solid var(--wd)}.wb-nx small{font-size:12.5px;color:var(--w2)}.wb-in .wr-t small{font-size:12.5px}.wb-nx .d b{margin-right:5px}.wb-ld dd{display:flex;flex-wrap:wrap;gap:0 14px}.wb-ld :is(dd>button,dd>span){display:inline-flex;align-items:center;min-height:36px;border:0;background:none;padding:0;font-size:14px;text-align:left}.wb-ld dd>button{cursor:pointer}.wb-ld dd>button>span{text-decoration:underline;text-decoration-color:var(--w3);text-underline-offset:4px;text-decoration-thickness:1px}.wb-ld dd>button[aria-expanded=true]{font-weight:650}.wr .wb-ld>div{padding:3px 0;align-items:start}.wb-ld dt{line-height:36px}.wb-ld .wr-tk{width:100%;margin:2px 0 8px}
.wb-in .wr-top{margin-top:14px}
@media (max-width:379px){.wb-kp>div{padding:0 1px 0 7px}.wb-kp>div>b{font-size:15.5px}.wb-kp small{font-size:12px}.wb-ai{gap:7px}.wb-ai b{font-size:13.5px}.wb-dl>div{grid-template-columns:74px minmax(0,1fr)}.wr-seg.lab button{font-size:12.5px}}
@media (min-width:600px){.wb-kp>div>b{font-size:20px}.wb-kp small{font-size:13px}.wb-kp>div{padding:0 18px}.wb-g2 .wb-kp>div{padding:0 0 0 12px}.wb-g2 .wb-kp>div:first-child{padding-left:0}.wb-g2 .wb-kp>div>b{font-size:18px}.wb-g2 .wb-kp small{font-size:12.5px}.wb-m{grid-template-columns:repeat(4,minmax(0,1fr))}.wb-ai b{font-size:15.5px}}
@media (min-width:860px){#wrSec .wb-g2{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:0 40px;align-items:start}#wrSec .wb-m{grid-template-columns:repeat(2,minmax(0,1fr))}#wrSec .wb-tab{width:min(100%,460px)}}`;
    document.head.appendChild(s);
  }
  window.WB = { body, act, lines, cnnOf, detail, _: { graph, mood4, robotBox, byWhy, labBox, mine, leadBox, nextBox, crossTop, trackMini, srcBox, cnnLoad, wkP, weekPts, pct, sg, rd, cl, day, wd, dd, na, dead, wait, pxRow, evTxt, LVN, nlT, nlD } };
})();
