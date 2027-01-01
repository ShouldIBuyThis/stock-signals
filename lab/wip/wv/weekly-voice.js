/* weekly-voice.js — 주간 브리핑 해설판(2027-01-01 · 표시 전용 · 한국어)
   해설 문장은 tools/an-voice.py가 저장된 숫자와 기사 제목만으로 만든 backtest/weekly/wv-<날짜>.json 하나다. 여기서 문장이나 이유를 새로 만들지 않는다.
   해설 파일이 없거나 영어 화면이면 weekly-brief.js의 기존 화면이 그대로 나온다.
   - 그래프는 기존 그래프를 그대로 쓰고 바로 아래에 해설을 붙인다.
   - 이유를 적은 자리에는 기사 매체와 날짜를 같이 적는다. 확인하지 못한 이유는 '이유 확인 안 됨'으로 남긴다. */
(function () {
  "use strict";
  if (window.WN || !window.WB || !window.WX) return;
  const X = window.WR._, { esc, ok, seg, foldX, mdS, ST, EN, dotK, stockOf } = X, B_ = window.WB._, W_ = window.WX._, D = window.WX.D;
  const { wkP, weekPts, pct, sg, rd, cl, day, dead } = B_, { shortN, ixN } = W_;
  const G = I => (ST.wv || {})[I.id] || null, on = I => !EN() && !!G(I) && !!D(I) && !!I.brief;
  const IX = [["SPY", "S&P500"], ["QQQ", "나스닥100"], ["KOSPI", "한국"]], MK = [["us", "미국"], ["kr", "한국"]];

  /* ── 문장 ── */
  const tx = s => esc(s).replace(/\*\*(.+?)\*\*/g, "<b>$1</b>"), bare = s => String(s).replace(/\*\*/g, "");
  const KT = { said: ["언론이 꼽은 이유", "y"], near: ["가능한 해석", ""], late: ["가능한 해석", ""], none: ["이유 확인 안 됨", "n"] }, tag = k => KT[k] ? `<em class="wv-t ${KT[k][1]}">${KT[k][0]}</em>` : "";
  const link = s => /^https?:\/\//.test(s.u || "") ? `<a href="${esc(s.u)}" target="_blank" rel="noopener noreferrer nofollow">${esc(s.s)} ${mdS(s.d)}</a>` : `<span>${esc(s.s)} ${mdS(s.d)}</span>`;
  function refs(I, L) {                                                     /* 근거 기사 — 매체와 날짜. 같은 매체·날짜는 한 번만 */
    const S = G(I).src || [], seen = new Set(), R = [...new Set(L.flatMap(x => x.q || []))].map(i => S[i]).filter(s => s && !seen.has(s.s + s.d) && seen.add(s.s + s.d)); if (!R.length) return "";
    return `<p class="wv-rf">${R.slice(0, 3).map(link).join("")}${R.length > 3 ? `<span>외 ${R.length - 3}건</span>` : ""}</p>`;
  }
  /* 그래프 바로 아래 붙는 해설 — 문자열 목록이나 {s,k,q} 목록 */
  const talk = (I, L, cls) => { const A = (L || []).map(x => typeof x === "string" ? { s: x } : x).filter(x => x.s); return A.length ? `<div class="wv-tk ${cls || ""}"><p>${A.map(x => tx(x.s)).join(" ")}</p>${refs(I, A)}</div>` : ""; };

  /* ── 모든 칸의 순서: 그래프 → 쉬운 해설 → 다음 관전 포인트. 그래프를 먼저 두고 글은 그 아래 짧게 붙인다 ── */
  const say = (I, L, k, h) => {
    const A = (L || []).map(x => typeof x === "string" ? { s: x } : x).filter(x => x && x.s), w = k ? (G(I).see || {})[k] : ""; if (!A.length && !w) return "";
    return `<div class="wv-say">${A.length ? `<p class="l"><b>${h || "해설"}</b></p><p>${A.map(x => tx(x.s)).join(" ")}</p>${refs(I, A)}` : ""}${w ? `<p class="w"><b>${k === "ix" ? "다음 주 관전 포인트" : "관전 포인트"}</b>${tx(w)}</p>` : ""}</div>`;
  };
  const wrap = h => `<div class="wv-v">${h}</div>`;                         /* 그래프·숫자 칸 표시 — 글과 그래프 비율을 잴 때 쓴다 */

  /* ── 시장 총평: 지수 셋 · 심리 게이지 → 해설 ── */
  function spark(v, c) {
    const P = v.map((a, i) => ok(a) ? [i, a] : null).filter(Boolean); if (P.length < 2) return ""; const A = P.map(p => p[1]).concat(0), hi = Math.max(...A), lo = Math.min(...A), y = a => 4 + (hi - a) / (hi - lo || 1) * 26, x = i => 3 + i * 17, e = P[P.length - 1];
    return `<svg class="wv-sp ${c}" viewBox="0 0 94 34" aria-hidden="true"><line x1="3" x2="90" y1="${y(0).toFixed(1)}" y2="${y(0).toFixed(1)}"/><polyline points="${P.map(p => x(p[0]).toFixed(1) + "," + y(p[1]).toFixed(1)).join(" ")}"/><circle cx="${x(e[0]).toFixed(1)}" cy="${y(e[1]).toFixed(1)}" r="3"/></svg>`;
  }
  function nums(I) {
    const W = I.brief.week, x = D(I), P = weekPts(I).px, pv = { SPY: x.bench.us.p, KOSPI: x.bench.kr.p, QQQ: x.qqq && x.qqq.p };
    return `<div class="wv-ix">${IX.map(([k, n]) => { const v = wkP(W, k), p = P.find(z => z.k === k); return `<div><small>${esc(n)}${k === "KOSPI" ? "<i>KODEX 200</i>" : ""}</small>${ok(v) ? pct(v) : `<b class="z">미갱신</b>`}${ok(v) && p ? spark(p.v, cl(v)) : ""}${ok(pv[k]) ? `<small class="s">지난주 ${sg(pv[k])}%</small>` : ""}</div>`; }).join("")}</div>`;
  }
  const leadOf = I => { const w = G(I), see = bare((w.see || {}).ix || ""); return w.lead.filter(x => x.p !== 1 && bare(x.s) !== see); };    /* 테마 이야기는 바로 아래 칸에, 다음 주는 관전 포인트에 있다 */

  /* ── 순환매: 순위 연결 그래프 → 바뀐 배경 ── */
  function rotate(I, V) {
    const x = D(I), w = G(I);
    return `<h4 class="wr-h4">이번 주 주도 테마 변화</h4>${W_.two(V, m => {
      const L = w.rotate[m] || [], cau = L.find(z => /순환매 가능성/.test(z.s)), A = L.filter(z => z !== cau && !/밀려났어요/.test(z.s));
      return `${wrap(W_.slope(x.themes[m], 1))}${say(I, A, "rot_" + m)}${cau ? `<p class="wr-t wv-cau">${tx(cau.s)}</p>` : ""}`; })}`;
  }

  /* ── AI 관찰 테마 — 순위와 점수. 선정 기준을 넘지 못하면 공식 픽은 없다 ── */
  const step = (r, p) => p == null ? "" : p === r ? `<span class="z">유지</span>` : `<span class="${p > r ? "up" : "dn"}">${p > r ? "▲" : "▼"}${Math.abs(p - r)}</span>`;
  function watch(I) {
    const A = G(I).ai, s = I.signal || {}; if (!A || !A.rows) return "";
    return `<h4 class="wr-h4">AI 관찰 테마<em class="wr-b${s.sig ? " p" : ""}">${s.sig ? "공식 픽 있음" : "공식 픽 없음"}</em></h4>${wrap(`<ol class="wv-ai">${A.rows.slice(0, 4).map(r => `<li><span class="k">${r.r}</span><b>${dotK(r.k)}<span>${esc(r.n)}</span></b><span class="v">${ok(r.sc) ? r.sc : "—"}</span><span class="m">${step(r.r, r.p)}</span></li>`).join("")}</ol>`)}<p class="wr-t">순위 점수는 상승 확률이 아니에요.</p>`;
  }

  /* ── 이번 주 모의매매 — 실제 모의운영만. 과거 시험 사례는 아래 '매매' 칸에 따로 둔다 ── */
  function trades(I) {
    const R = I.brief.robot, w = G(I); if (!R || !R.from) return "";
    return `<h4 class="wr-h4">이번 주 모의매매<em class="wr-b">실제 모의운영</em></h4>${wrap(`<div class="wv-bt">${[["익절", R.w, "up"], ["손절", R.l, "dn"], ["종료된 거래", R.n, ""]].map(([a, v, c]) => `<div><small>${a}</small><b class="${v ? c : ""}">${v}<i>건</i></b></div>`).join("")}</div>`)}${talk(I, (w.bot || []).slice(0, 1), "pl")}`;
  }

  /* ── 막대: 강세·약세를 한 눈금에. 점선은 시장(S&P500·KODEX 200·나스닥100) ── */
  function bars(L, mk, lab) {
    const V = L.map(r => r.r).concat(0, ok(mk) ? mk : 0), hi = Math.max(...V), lo = Math.min(...V), w = hi - lo || 1, at = v => (v - lo) / w * 100;
    return `<div class="wv-br" role="img" aria-label="${esc(L.map(r => `${r.n} ${sg(r.r)}%`).join(", "))}">${L.map(r => `<div class="${r.gap ? "gp" : ""}"><span class="n">${esc(r.n)}</span><span class="t"><i class="${cl(r.r)}" style="left:${Math.min(at(0), at(r.r)).toFixed(2)}%;width:${Math.max(.8, Math.abs(r.r) / w * 100).toFixed(2)}%"></i><u style="left:${at(0).toFixed(2)}%"></u>${ok(mk) ? `<s style="left:${at(mk).toFixed(2)}%"></s>` : ""}</span>${pct(r.r)}</div>`).join("")}</div>${ok(mk) ? `<p class="wv-lg"><s></s>${lab} ${sg(mk)}%</p>` : ""}`;
  }
  /* 이유만 남긴다 — 숫자는 바로 위 그래프에 있다. 이유가 하나도 없으면 있는 문장을 그대로 둔다 */
  const reason = (c, pass) => { const A = c.s.filter(x => x.k !== "fact" || (pass && pass(x))); return A.length ? A : c.s; };

  /* ── 테마: 강약 막대 → 해설 → 테마별 근거(거래량·옵션·오른 종목) ── */
  function proof(r) {
    const e = r.ev || {}, L = [], row = (a, g, v) => L.push(`<div><small>${a}</small><span class="g">${g}</span><b>${v}</b></div>`), f = v => Math.max(0, Math.min(100, v)).toFixed(1);
    if (ok(e.vol)) row("거래량", `<i style="width:${f(e.vol / 3 * 100)}%"></i><s style="left:33.3%"></s>`, `평소의 ${e.vol.toFixed(1)}배`);
    if (e.call) { const [a, b] = e.call; row("상승 쪽 옵션", `<i class="d" style="left:${f(Math.min(a, b))}%;width:${f(Math.abs(b - a))}%"></i><em class="o" style="left:${f(a)}%"></em><em style="left:${f(b)}%"></em>`, `${Math.round(a)} → ${Math.round(b)}%`); }
    row("오른 종목", `<i style="width:${f(r.up / r.k * 100)}%"></i>`, `${r.k}개 중 ${r.up}개`); return `<div class="wv-pf">${L.join("")}</div>`;
  }
  function themes(I, V) {
    const x = D(I), w = G(I);
    return W_.two(V, m => {
      const T = x.themes[m], R = T.rows, C = w.themes[m], bk = x.bench[m].r, by = n => R.find(r => r.n === n) || {}; if (R.length < 6) return `<p class="wr-none">집계할 테마가 부족해요.</p>`;
      const up = R.slice(0, 3), dn = R.slice(-3).reverse(), li = c => { const r = by(c.n), id = m + "|" + c.n, o = V.open.wt === id; return `<li><p class="h"><span class="k">${r.rk}위</span><b>${esc(shortN(c.n))}</b>${pct(r.r)}${tag(c.k)}</p>${wrap(proof(r))}${talk(I, reason(c), "in")}<button type="button" class="wv-mo" data-wr="wt:${esc(id)}" aria-expanded="${o}">숫자와 관련 종목</button>${o ? `<div class="wx-d">${talk(I, c.s.filter(z => z.k === "fact"), "in")}${W_.why(r, m, x)}</div>` : ""}</li>`; };
      return `<h4 class="wr-h4">강한 테마 · 약한 테마</h4>${wrap(bars(up.concat(dn.slice().reverse().map((r, i) => ({ ...r, gap: !i }))).map(r => ({ ...r, n: shortN(r.n) })), bk, ixN(m)))}${say(I, w.charts["br_" + m], "br_" + m)}
        <h4 class="wr-h4">강한 테마 TOP3</h4><ol class="wv-c">${C.up.map(li).join("")}</ol><h4 class="wr-h4">약한 테마 TOP3</h4><ol class="wv-c">${C.down.map(li).join("")}</ol>
        ${foldX(V, "tf" + m, "자리가 바뀐 테마", "새로 부상 · 강세 지속 · 힘 약해짐", () => W_.flow3(T))}${W_.allX(V, m, T)}`;
    }) + `<p class="wr-t">거래량의 점선은 평소(최근 20일 평균)예요.</p>` + W_.how(V);
  }

  /* ── 종목: 등락률 막대 → 해설 → 종목별 일봉과 이유 ── */
  const nameS = (t, n) => `<button type="button" class="wv-nm" data-wr="go:${esc(t)}">${esc(n)}</button>`, WDN = d => "일월화수목금토"[new Date(d + "T00:00:00Z").getUTCDay()], DAY1 = /하루에 [\d.]+%/;
  function mini(c, from) {                                                  /* 최근 20거래일 일봉 — 회색 칸은 이번 주, 점선은 지난주 종가, 이름표는 가장 크게 움직인 날 */
    const b = c.b || []; if (b.length < 8) return ""; const n = b.length, W = 320, H = 112, top = 20, hi = Math.max(...b.map(r => r[2])), lo = Math.min(...b.map(r => r[3])), y = p => top + (hi - p) / (hi - lo || 1) * (H - top - 20), cw = W / n, x = i => cw * (i + .5), f = v => v.toFixed(1), k0 = b.findIndex(r => r[0] >= from), at = c.d && DAY1.test(bare(c.s[0].s)) ? b.findIndex(r => r[0] === c.d[0]) : -1;
    const wk = k0 > 0 ? `<rect class="w" x="${f(k0 * cw)}" y="0" width="${f((n - k0) * cw)}" height="${H - 16}" rx="6"/><path class="p" d="M${f(k0 * cw - 6)} ${f(y(b[k0 - 1][4]))}H${W}"/><text class="x" x="${f((k0 + n) * cw / 2)}" y="${H - 2}" text-anchor="middle">이번 주</text>` : "";
    const lx = at < 0 ? 0 : Math.min(W - 30, Math.max(30, x(at)));
    return `<svg class="wv-k" viewBox="0 0 ${W} ${H}" role="img" aria-label="최근 ${n}거래일 일봉">${wk}<text class="x" x="0" y="${H - 2}">${mdS(b[0][0])}</text>${b.map((r, i) => { const u = r[4] >= r[1], a = y(Math.max(r[1], r[4])), h = Math.max(1.4, Math.abs(y(r[1]) - y(r[4]))); return `<g class="${u ? "u" : "d"}"><line x1="${f(x(i))}" x2="${f(x(i))}" y1="${f(y(r[2]))}" y2="${f(y(r[3]))}"/><rect x="${f(x(i) - cw * .34)}" y="${f(a)}" width="${f(cw * .68)}" height="${f(h)}" rx="1"/></g>`; }).join("")}${at >= 0 ? `<text class="e ${cl(c.d[1])}" x="${f(lx)}" y="${f(Math.max(12, y(b[at][2]) - 6))}" text-anchor="middle">${sg(c.d[1])}%</text>` : ""}</svg>`;
  }
  function stocks(I, V) {
    const x = D(I), w = G(I), from = I.brief.days[0].d;
    return W_.two(V, m => {
      const S = x.stocks[m], C = w.stocks[m], up = S.up.slice(0, 3), dn = S.down.slice(0, 3), by = t => S.up.concat(S.down).find(r => r.t === t) || {};
      const li = c => { const r = by(c.t), big = DAY1.test(bare(c.s[0].s)) && c.d, fx = big ? c.s.slice(1) : c.s; return `<li><p class="h">${nameS(c.t, r.n || c.t)}${pct(r.r)}${tag(c.k)}</p>${wrap(mini(c, from) + (big ? `<p class="wv-kd">${WDN(c.d[0])}요일 ${mdS(c.d[0])} <b class="${cl(c.d[1])}">${sg(c.d[1])}%</b>${ok(c.d[2]) ? ` · 거래량 평소의 ${c.d[2].toFixed(1)}배` : ""}${/그날을 빼면/.test(c.s[0].s) ? ` · 나머지 날은 ${c.d[1] > 0 ? "내렸어요" : "올랐어요"}` : ""}</p>` : ""))}${talk(I, fx, "in")}</li>`; };
      const more = C.up.slice(3).concat(C.down.slice(3)); if (!up.length || !dn.length) return `<p class="wr-none">집계할 종목이 부족해요.</p>`;
      return `<h4 class="wr-h4">많이 오른 종목 · 많이 내린 종목</h4>${wrap(bars(up.concat(dn.slice().reverse().map((r, i) => ({ ...r, gap: !i }))), x.bench[m].r, ixN(m)))}${say(I, w.charts["st_" + m], "st_" + m)}
        <h4 class="wr-h4">강세 TOP3<small>최근 20거래일</small></h4><ol class="wv-c">${C.up.slice(0, 3).map(li).join("")}</ol><h4 class="wr-h4">약세 TOP3<small>최근 20거래일</small></h4><ol class="wv-c">${C.down.slice(0, 3).map(li).join("")}</ol>
        ${more.length ? foldX(V, "s5" + m, "4위와 5위", "강세 · 약세", () => `<ol class="wv-c">${more.map(li).join("")}</ol>`) : ""}`;
    }) + `<p class="wr-t">회색 칸이 이번 주, 점선이 지난주 종가예요.</p><div class="wr-fs">${foldX(V, "sl", "종목 목록", "현재가 · 매수 신호 · 버틴 종목", () => window.WX.stocks(I, V))}</div>`;
  }

  /* ── 월~금 일지: 추세 차트 → 해설 → 요일마다 한 줄과 그날 등락 막대, 펼치면 해설과 그날 자료 ── */
  function dayBar(d, mx) {
    const row = (a, k) => { const p = d.px && d.px[k], v = p && p[0], shut = a === "한국" ? d.kr === "closed" : d.us === "closed"; return `<span><small>${a}</small>${ok(v) ? `<span class="g"><i class="${cl(v)}" style="${v < 0 ? "right" : "left"}:50%;width:${Math.max(3, Math.abs(v) / mx * 50).toFixed(1)}%"></i></span><b class="${cl(v)}">${sg(v)}</b>` : `<em>${shut ? "휴장" : "미갱신"}</em>`}</span>`; };
    return `<span class="wv-db">${row("미국", "SPY")}${row("한국", "KOSPI")}</span>`;
  }
  function diary(I, V, root, P) {
    const B = I.brief, w = G(I), mx = Math.max(1, ...B.days.flatMap(d => ["SPY", "KOSPI"].map(k => d.px && d.px[k] && ok(d.px[k][0]) ? Math.abs(d.px[k][0]) : 0)));
    const li = (d, i) => {
      const c = w.days.find(z => z.d === d.d) || { s: [] }, off = dead(d), wt = !off && B_.wait(d, I), o = V.open.day === d.d && !off && !wt;
      const hd = `<span class="d"><b>${esc(d.w)}</b><small>${day(d.d)}</small></span><span class="t">${off || wt ? `<span class="z">${off ? "한국·미국 모두 쉬는 날" : d.kr === "closed" ? "한국 휴장 · 미국장 자료를 기다려요" : "미국장 자료를 기다려요"}</span>` : `<span class="s">${esc(c.h || "")}</span>${(c.w || []).length ? `<span class="q">${c.w.map(esc).join(" · ")}</span>` : ""}`}</span>${off || wt ? "" : dayBar(d, mx)}`;
      return `<li class="${o ? "on" : ""}${off || wt ? " no" : ""}">${off || wt ? `<div class="h">${hd}</div>` : `<button type="button" class="h" data-wr="day:${d.d}" aria-expanded="${o}">${hd}</button>`}${o ? `<div class="wb-dd">${talk(I, c.s, "in")}${foldX(V, "dd" + d.d, "그날 지표와 뉴스", "심리 · 옵션 · 유동성 · 일정", () => B_.pxRow(d) + window.WB.detail(I, { ...d, say: null }, i))}</div>` : ""}</li>`;
    };
    return `<div class="wb-g2"><div>${wrap(B_.graph(I, V, root, "ix"))}${say(I, w.charts.wk, "wk")}</div><div><h4 class="wr-h4">월~금 시장 일지<small>요일을 누르면 해설이 열려요</small></h4>${wrap(`<ol class="wb-tl wv-tl">${B.days.map(li).join("")}</ol>`)}<p class="wr-t">막대는 S&amp;P500과 KODEX 200의 하루 등락률(%)이에요.</p>${P.after(I)}</div></div>`;
  }

  /* ── 심리·지표 ── */
  function mood(I, V, root) {
    const B = I.brief, w = G(I), L = B.days.filter(d => !dead(d)), C = { "안정": "a", "보통": "b", "불안": "c" };
    const op = L.some(d => d.opt && d.opt.st) ? `<h4 class="wr-h4">옵션 분위기와 유동성</h4>${wrap(`<table class="wv-op"><thead><tr><th></th>${L.map(d => `<th scope="col">${esc(d.w)}<small>${day(d.d)}</small></th>`).join("")}</tr></thead><tbody><tr><th scope="row">옵션</th>${L.map(d => { const s = d.opt && d.opt.st; return `<td>${s ? `<em class="${C[s[0]] || "b"}">${esc(s[0])}</em>` : `<span class="z">—</span>`}</td>`; }).join("")}</tr><tr><th scope="row">하락 대비<small>상승 기대의</small></th>${L.map(d => `<td>${d.opt && ok(d.opt.pcr) ? `${d.opt.pcr.toFixed(1)}배` : "—"}</td>`).join("")}</tr><tr><th scope="row">유동성<small>전날보다</small></th>${L.map(d => { const q = d.liq && d.liq.nl; return `<td>${q && ok(q[1]) ? `<b class="${cl(q[1])}">${sg(q[1] * 10, 0)}</b><small>억 달러</small>` : "—"}</td>`; }).join("")}</tr></tbody></table>`)}${say(I, w.charts.op, "op")}` : "";
    return `<div class="wb-g2"><div>${wrap(B_.graph(I, V, root, "md"))}${say(I, w.charts.md, "md")}</div><div>${op}</div></div>`;
  }

  /* ── 매매: 로봇 수익률 막대 → 해설 → 과거 시험 사례 ── */
  function bots(I, V, root) {
    const w = G(I), R = I.brief.robot, L = R && R.from ? R.robots.filter(r => ok(r.r)) : [], live = R && ((R.cases || []).length || (R.open || []).length), nm = r => `${r.no}. ${r.n}`;
    const g = L.length ? `<h4 class="wr-h4">모의매매 로봇 수익률<em class="wr-b">실제 모의운영</em><small>${day(R.from)}~${day(R.to)}</small></h4>${wrap(bars(L.map(r => ({ n: nm(r), r: r.r })), R.qqq, "나스닥100"))}${say(I, w.bot, "bot")}${live ? B_.robotBox(I, V, root) : foldX(V, "rb", "로봇별 기록", "수익률 · 거래 · 관망 이유", () => `<div class="wv-rb">${B_.robotBox(I, V, root)}</div>`)}` : B_.robotBox(I, V, root) + say(I, w.bot, "bot");
    return `<div class="wb-g2"><div>${g}</div><div>${B_.labBox(I, V, root)}</div></div>${B_.mine()}`;
  }
  function caseTxt(I, k) {                                                  /* 연구 사례 차트 아래 해설 — labBox가 부른다 */
    const C = on(I) && G(I).cases; if (!C) return ""; return say(I, (C[k] || []).concat(["up", "dn", "stop"].includes(k) ? C.sum || [] : []));
  }

  /* ── 다음 주: AI 순위 → 해설, 일정표 → 볼 점, 기대 요인과 위험 요소 ── */
  function next(I, V, root, P) {
    const N = G(I).next || {}, A = G(I).ai;
    return `<div class="wb-g2"><div><h4 class="wr-h4">AI 테마 순위</h4>${wrap(P.rankBox(I, V, root))}${A ? say(I, A.s, "ai") : ""}</div>
      <div>${wrap(B_.nextBox(I))}${(N.watch || []).length ? `<div class="wv-say"><p class="l"><b>일정과 테마, 이렇게 보세요</b></p><ol class="wv-w">${N.watch.map(r => `<li><b>${tx(r.h)}</b><span>${tx(r.s)}</span></li>`).join("")}</ol></div>` : ""}
      ${N.good || N.bad ? `<h4 class="wr-h4">다음 주 두 갈래</h4><div class="wv-sc">${N.good ? `<div class="g"><small>기대 요인</small><p>${tx(N.good)}</p></div>` : ""}${N.bad ? `<div class="b"><small>위험 요소</small><p>${tx(N.bad)}</p></div>` : ""}</div>` : ""}</div></div>
      <div class="wr-g"><div>${P.topBox(I, V)}</div><div>${B_.crossTop(I)}${B_.leadBox(I, V)}${B_.trackMini(I)}</div></div>
      <div class="wr-fs">${(I.compare || []).length ? foldX(V, "cmp", "핵심 테마 비교", "왜 뽑혔는지", () => P.cmpBox(I)) : ""}${foldX(V, "sm", "순위 요약", `${(I.summary || []).length}가지`, () => P.sumBox(I, V, true))}${P.folds(I, V)}</div>`;
  }

  const srcs = I => { const S = G(I).src || []; return `<ul class="wv-src">${S.map(s => `<li>${/^https?:\/\//.test(s.u || "") ? `<a href="${esc(s.u)}" target="_blank" rel="noopener noreferrer nofollow">${esc(s.t)}</a>` : esc(s.t)}<small>${esc(s.s)} · ${mdS(s.d)}</small></li>`).join("")}</ul><p class="wr-t">${esc(G(I).note || "")} 같은 날 일어났다는 것만으로 원인이라고 적지 않았어요. 기사 목록은 ${esc(G(I).by || "")}에서 찾았어요.</p>`; };
  const TB = [["th", "테마"], ["st", "종목"], ["day", "일지"], ["md", "심리"], ["bot", "매매"], ["next", "다음 주"]];
  function body(I, V, root, P) {
    css(); B_.cnnLoad(() => X.redraw(root)); const B = I.brief, w = G(I), tab = TB.some(t => t[0] === V.tab) ? V.tab : "th", m = I.market || {}, LV = B_.LVN[m.level], t = window.WX.say(I, wkP(B.week, "KOSPI"), wkP(B.week, "SPY"));
    const inner = { th: () => themes(I, V), day: () => diary(I, V, root, P), st: () => stocks(I, V), md: () => mood(I, V, root), bot: () => bots(I, V, root), next: () => next(I, V, root, P) }[tab]();
    const rg = LV ? `<p class="wb-rg wv-rg"><span>시장 국면</span><b>${esc(m.ko || LV[0])}</b>${m.prev ? `<small>${m.prev === m.level ? "지난주와 같음" : B_.LVN[m.prev] ? `지난주 ${B_.LVN[m.prev][0]}` : ""}</small>` : ""}</p>` : "";
    return `<p class="wr-hd">${day(B.days[0].d)}~${day(B.days[4].d)}${P.hdTag(I)}</p><h3 class="wr-hl wv-hl">${esc(w.title)}${t && t[1] ? `<span>${esc(t[1])}</span>` : ""}</h3>${P.wait}
      <div class="wv-top"><div>${wrap(nums(I) + B_.mood4(I) + rg)}</div><div>${say(I, leadOf(I), "ix", "이번 주 시장 해설")}</div></div>
      <section class="wv-ro">${rotate(I, V)}</section><div class="wv-t2"><div>${watch(I)}</div><div>${trades(I)}</div></div>${P.missBox(I)}
      <div class="wr-seg wb-tab wv-tab" role="group" aria-label="브리핑 나눠 보기">${TB.map(([k, a]) => `<button type="button" data-wr="tab:${k}" aria-pressed="${k === tab}" class="${k === tab ? "on" : ""}">${a}</button>`).join("")}</div>
      <div class="wb-in" data-wbtab="${tab}">${inner}</div><div class="wr-fs">${foldX(V, "ns", "근거 기사", `${(w.src || []).length}건 · 제목 · 매체 · 날짜`, () => srcs(I))}${foldX(V, "src", "자료 출처와 기준", "", B_.srcBox)}</div>${P.buttons}`;
  }
  function act() { return false; }

  /* ── 이미지 저장 — 핵심 숫자·해설·그래프·다음 주까지 한 장(흰 배경). 이 기기의 모의주문은 넣지 않는다 ── */
  function paint(I, V, H) {
    const W = 1080, pad = 64, iw = W - pad * 2, B = I.brief, w = G(I), x0 = D(I), F = getComputedStyle(document.body).fontFamily, C = { ink: "#191f28", sub: "#6b7684", dim: "#8b95a1", line: "#ecedf0", bg: "#f7f8fa", up: "#d92f3a", dn: "#2f6fd6", s: ["#257de0", "#f47230", "#00a383"] }, hue = v => rd(v) ? (v > 0 ? C.up : C.dn) : C.ink;
    const run = x => {                                                      /* x가 없으면 높이만 잰다 — 같은 순서로 두 번 돌린다 */
      let y = 0; const M = x || meas, font = (z, g) => { M.font = `${g || 400} ${z}px ${F}`; }, T = (t, a, b, z, g, c, al) => { if (!x) return; font(z, g); x.fillStyle = c; x.textAlign = al || "left"; x.fillText(t, a, b); }, box = (a, b, c, d, r, f) => { if (!x) return; x.fillStyle = f; x.beginPath(); x.roundRect ? x.roundRect(a, b, c, d, r) : x.rect(a, b, c, d); x.fill(); };
      const para = (s, a, mw, z, lh, c) => {                                /* **굵게**를 살려 줄바꿈 */
        const q = []; String(s).split(/\*\*/).forEach((t, i) => t.split(/(?<=\s)/).forEach(t2 => t2 && q.push([t2, i % 2]))); let L = [[]], lw = 0; const wd = ([t, b]) => { font(z, b ? 700 : 400); return M.measureText(t).width; };
        const G2 = []; q.forEach(p => { const e = G2[G2.length - 1]; if (e && !/\s$/.test(e[e.length - 1][0])) e.push(p); else G2.push([p]); });   /* 띄어쓰기 단위로만 꺾는다 */
        G2.forEach(g => { const n = g.reduce((t, p) => t + wd(p), 0); if (lw + n > mw + 6 && L[L.length - 1].length) { L.push([]); lw = 0; } g.forEach(p => L[L.length - 1].push(p)); lw += n; });
        L.forEach(l => { let cx = a; l.forEach(p => { const k = wd(p); T(p[0], cx, y, z, p[1] ? 700 : 400, c || C.ink); cx += k; }); y += lh; });
      };
      const head = (t, s) => { y += 30; T(t, pad, y, 34, 700, C.ink); if (s) { font(34, 700); const k = M.measureText(t).width; T(s, pad + k + 14, y, 25, 400, C.sub); } y += 22; };
      const say = L => { y += 36; para(L.map(z => z.s || z).join(" "), pad, iw, 28, 43, C.ink); y += 6; };
      y = 96; T("지금이니 주간 브리핑", pad, y, 32, 600, C.sub); T(`${day(B.days[0].d)}~${day(B.days[4].d)}`, W - pad, y, 30, 400, C.sub, "right");
      y += 76; T(w.title, pad, y, 58, 800, C.ink); const t = window.WX.say(I, wkP(B.week, "KOSPI"), wkP(B.week, "SPY")); if (t && t[1]) { y += 52; T(t[1].replace(/어요$/, "습니다"), pad, y, 32, 400, C.sub); }
      y += 36; box(pad, y, iw, 150, 24, C.bg); IX.forEach(([k, n], i) => { const v = wkP(B.week, k), a = pad + 34 + i * (iw - 30) / 3; T(k === "KOSPI" ? "한국(KODEX 200)" : n, a, y + 52, 27, 400, C.sub); T(ok(v) ? sg(v) + "%" : "미갱신", a, y + 112, 52, 800, ok(v) ? hue(v) : C.sub); }); y += 150;
      y += 58; [0, 1, 2].forEach(p => { const L = w.lead.filter(z => z.p === p); if (L.length) { para(L.map(z => z.s).join(" "), pad, iw, 31, 49); y += 18; } });
      y += 4; head("한 주 흐름", "지난주 마지막 종가 대비"); const P = weekPts(I).px; {
        const h = 240, a = pad + 6, b = W - pad - 190, all = P.flatMap(s => s.v).filter(ok).concat(0), hi = Math.max(...all), lo = Math.min(...all), py = v => y + 20 + (hi - v) / (hi - lo || 1) * (h - 60), px = i => a + (b - a) * i / 5;
        if (x) { x.strokeStyle = "#c5ccd6"; x.lineWidth = 2; x.setLineDash([5, 7]); x.beginPath(); x.moveTo(a, py(0)); x.lineTo(b, py(0)); x.stroke(); x.setLineDash([]); ["전주"].concat(B.days.map(d => d.w)).forEach((d, i) => T(d, px(i), y + h + 4, 25, 400, C.sub, i ? "center" : "left"));
          const e = P.map((s, i) => { const L = s.v.map((v, j) => ok(v) ? [px(j), py(v)] : null).filter(Boolean); x.strokeStyle = C.s[i]; x.lineWidth = 5; x.lineJoin = x.lineCap = "round"; x.beginPath(); L.forEach((p, j) => j ? x.lineTo(...p) : x.moveTo(...p)); x.stroke(); const z = L[L.length - 1]; x.fillStyle = C.s[i]; x.beginPath(); x.arc(z[0], z[1], 8, 0, 7); x.fill(); return { y: z[1], n: s.n, v: wkP(B.week, s.k), c: C.s[i], x: z[0], z: z[1] }; }).sort((p, q) => p.y - q.y);
          e.forEach((p, i) => { p.y = Math.max(p.y, i ? e[i - 1].y + 34 : 0); }); e.forEach(p => { box(b + 16, p.y - 6, 14, 6, 3, p.c); T(p.n, b + 38, p.y + 6, 25, 600, C.ink); }); } y += h + 14; }
      say(w.charts.wk);
      head("이번 주 강한 테마와 약한 테마"); MK.forEach(([m, n], c) => { const R = x0.themes[m].rows, L = R.slice(0, 3).concat(R.slice(-3)), cw = (iw - 48) / 2, ox = pad + c * (cw + 48), mx = Math.max(...L.map(r => Math.abs(r.r))); let yy = y + 42; T(n, ox, yy, 28, 700, C.ink); L.forEach((r, i) => { yy += i === 3 ? 62 : 48; const nn = shortN(r.n), s = nn.length > 9 ? nn.slice(0, 9) + "…" : nn; T(s, ox, yy, 26, 400, C.ink); const a = ox + 232, bw = Math.max(4, Math.abs(r.r) / mx * (cw - 232 - 112)); box(a, yy - 20, bw, 22, 5, hue(r.r)); T(sg(r.r) + "%", ox + cw, yy, 27, 700, hue(r.r), "right"); }); }); y += 42 + 48 * 5 + 62;
      MK.forEach(([m, n]) => { const c = w.themes[m].up[0], d = w.themes[m].down[0], f = k => k && (first(k, "said") || first(k, "near")), L = [f(c), f(d)].filter(Boolean); if (L.length) { y += 40; para(`**${n}** ` + L.join(" "), pad, iw, 28, 43); y -= 30; } }); y += 42;
      const A = w.ai; if (A && A.rows) { head("AI 관찰 테마", (I.signal || {}).sig ? "공식 픽 있음" : "공식 픽 없음 · 점수는 상승 확률이 아니에요"); const g = H.geom(I, "ai", 5, iw / 2.1, null), gh = g.h * 2.1; if (x) { x.save(); x.translate(pad, y + 24); x.scale(2.1, 2.1); H.art(x, g, T, t2 => t2); x.restore(); } y += gh + 20; say(A.s); }
      const R = B.robot; if (R && R.from) { head("이번 주 모의매매", "실제 모의운영"); y += 20; [["익절", R.w], ["손절", R.l], ["종료된 거래", R.n]].forEach(([a, v], i) => { const ox = pad + i * iw / 3; T(a, ox, y + 30, 26, 400, C.sub); T(v + "건", ox, y + 82, 44, 800, C.ink); }); y += 96; say((w.bot || []).slice(0, 1)); }
      const N = w.next || {}; if (N.good || N.bad) { head("다음 주"); y += 34; [["좋은 쪽", N.good], ["나쁜 쪽", N.bad]].forEach(([a, s]) => { if (s) { para(`**${a}** ${s}`, pad, iw, 28, 43); y += 12; } }); (N.watch || []).slice(0, 3).forEach(r => { para(`**${r.h}**`, pad, iw, 28, 43); }); }
      const S = w.src || [], o = [...new Set(w.lead.flatMap(z => z.q || []))].map(i => S[i]).filter(Boolean).map(s => `${s.s} ${mdS(s.d)}`); y += 20; if (x) { x.fillStyle = C.line; x.fillRect(pad, y - 20, iw, 2); } y += 24; if (o.length) para("해설 근거 " + [...new Set(o)].join(", "), pad, iw, 23, 35, C.sub); para("관찰용 자료예요. 매수 신호나 수익을 보장하는 자료가 아니에요.", pad, iw, 23, 35, C.sub);
      return y + 30;
    };
    const cv = document.createElement("canvas"); cv.width = W; cv.height = 10; const meas = cv.getContext("2d"), h = Math.round(run(null)); cv.height = h; const x = cv.getContext("2d"); x.fillStyle = "#fff"; x.fillRect(0, 0, W, h); run(x); return cv;
  }

  function css() {
    if (document.getElementById("wvCss")) return; const s = document.createElement("style"); s.id = "wvCss"; s.textContent = `
.wr .wv-hl{font-size:24px;line-height:1.3;margin:4px 0 14px}.wv-hl>span{display:block;font-size:15.5px;font-weight:400;line-height:1.5;color:var(--w2);letter-spacing:-.03em;margin-top:4px}
.wv-ix{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));font-variant-numeric:tabular-nums}.wv-ix>div{padding:0 4px 0 14px;min-width:0}.wv-ix>div:first-child{padding-left:0}.wv-ix>div+div{border-left:1px solid var(--wd)}.wv-ix small{display:block;font-size:13px;color:var(--w2);white-space:nowrap}.wv-ix small i{font-style:normal;font-size:12px;margin-left:4px;letter-spacing:-.05em}.wv-ix b{display:block;font-size:25px;font-weight:750;line-height:1.35;letter-spacing:-.045em}.wv-ix small.s{font-size:12.5px}.wr .wv-ix b.z{font-size:16px;color:var(--w2)}
.wv-sp{display:block;width:100%;max-width:120px;height:auto;margin:4px 0}.wv-sp line{stroke:var(--w3);stroke-dasharray:2 3;opacity:.6}.wv-sp polyline{fill:none;stroke-width:2.2;stroke-linejoin:round;stroke-linecap:round}.wv-sp.up polyline{stroke:var(--wu)}.wv-sp.up circle{fill:var(--wu)}.wv-sp.dn polyline{stroke:var(--wn)}.wv-sp.dn circle{fill:var(--wn)}.wr p.wv-rg{margin:12px 0 0!important}.wv-top .wb-md{margin-top:18px}
.wr .wv-say{background:var(--ws);border-radius:16px;padding:13px 16px 14px;margin-top:14px}.wr .wv-say>p{font-size:14.5px;line-height:1.64;letter-spacing:-.025em;margin:0}.wr .wv-say>p.l{font-size:13px;line-height:1.5;color:var(--w2);margin-bottom:2px}.wv-say b,.wv-tk b{font-weight:650}.wr .wv-say>p.w{margin-top:10px;padding-top:10px;border-top:1px solid var(--wd)}.wv-say>p.w:first-child{margin:0;padding:0;border:0}.wv-say>p.w>b:first-child{display:block;font-size:13px;color:var(--w2);line-height:1.5}
.wr p.wv-rf{display:flex;flex-wrap:wrap;gap:0 10px;margin:3px 0 0!important;font-size:12.5px!important;line-height:1.6!important;color:var(--w2)}.wv-rf a{color:inherit;text-decoration:underline;text-decoration-color:var(--w3);text-underline-offset:3px;padding:3px 0}.wv-rf span{padding:3px 0}.wr p.wv-cau{margin:8px 2px 0!important}
.wv-ro .wx-sl{max-width:470px}
.wv-ai{list-style:none;margin:0;padding:0;font-size:15px}.wv-ai li{display:grid;grid-template-columns:16px minmax(0,1fr) 30px 34px;gap:0 9px;align-items:center;min-height:42px}.wv-ai li+li{border-top:1px solid var(--wd)}.wv-ai .k{color:var(--w2);font-size:14px}.wv-ai b{font-weight:600;letter-spacing:-.03em;min-width:0}.wr .wv-ai b i{display:inline-block;width:8px;height:8px;border-radius:50%;background:var(--l);margin-right:6px;vertical-align:1px}html[data-theme="dark"] .wr .wv-ai b i{background:var(--d)}.wv-ai .v{text-align:right;font-size:17px;font-weight:650;font-variant-numeric:tabular-nums}.wv-ai .m{text-align:right;font-size:13px;font-weight:600;white-space:nowrap}
.wv-bt{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));padding:4px 0}.wv-bt>div{padding:0 4px 0 14px}.wv-bt>div:first-child{padding-left:0}.wv-bt>div+div{border-left:1px solid var(--wd)}.wv-bt small{display:block;font-size:13px;color:var(--w2)}.wv-bt b{font-size:24px;font-weight:700;line-height:1.35;font-variant-numeric:tabular-nums}.wv-bt b i{font-style:normal;font-size:14px;font-weight:500;margin-left:1px}
.wv-tab{grid-auto-columns:auto}.wr .wv-tab button{padding:0 2px;font-size:14px;letter-spacing:-.045em}
.wr .wv-tk>p:not(.wv-rf){font-size:14.5px;line-height:1.64;letter-spacing:-.025em;margin:0}.wv-tk{margin-top:6px}.wv-tk.pl{margin-top:8px}
.wv-br{display:grid;gap:10px;margin-top:6px;font-variant-numeric:tabular-nums}.wv-br>div{display:grid;grid-template-columns:104px minmax(0,1fr) 58px;gap:8px;align-items:center;min-height:24px}.wv-br>.gp{margin-top:10px}.wv-br .n{font-size:13.5px;line-height:1.3;letter-spacing:-.045em}.wv-br b{font-size:15px;text-align:right;letter-spacing:-.03em}.wv-br .t{position:relative;height:18px}.wv-br .t i{position:absolute;top:0;bottom:0;border-radius:3px}.wv-br .t i.up{background:var(--wu)}.wv-br .t i.dn{background:var(--wn)}.wv-br u{position:absolute;top:-5px;bottom:-5px;width:1px;background:var(--w3);opacity:.6}.wv-br s{position:absolute;top:-5px;bottom:-5px;width:0;border-left:1.5px dashed var(--w1);opacity:.55}.wr p.wv-lg{display:flex;align-items:center;justify-content:flex-end;gap:6px;font-size:12.5px;color:var(--w2);margin:8px 0 0!important}.wv-lg s{width:0;height:12px;border-left:1.5px dashed var(--w1);opacity:.55}
.wv-c{list-style:none;margin:0;padding:0}.wv-c>li{padding:14px 0 12px}.wv-c>li+li{border-top:1px solid var(--wd)}.wr .wv-c .h{display:flex;flex-wrap:wrap;align-items:baseline;gap:2px 8px;font-size:16px;margin:0 0 6px}.wv-c .h b{font-weight:650;letter-spacing:-.03em}.wv-c .h .k{font-size:13px;color:var(--w2)}.wv-nm{border:0;background:none;padding:4px 0;margin:-4px 0;font-size:16px;font-weight:650;letter-spacing:-.03em;cursor:pointer;text-decoration:underline;text-decoration-color:var(--wd);text-underline-offset:4px;text-decoration-thickness:1px}
.wv-t{font-style:normal;font-size:12.5px;font-weight:500;color:var(--w2);margin-left:auto;white-space:nowrap}.wv-t.y{color:var(--wrt)}.wr .wv-mo{border:0;background:none;padding:9px 0;margin:0 0 -8px;font-size:13px;color:var(--w2);cursor:pointer}.wv-mo::after{content:"";display:inline-block;width:6px;height:6px;border:solid var(--w3);border-width:0 1.5px 1.5px 0;transform:rotate(45deg);margin:0 0 3px 7px}.wv-mo[aria-expanded="true"]::after{transform:rotate(-135deg);margin-bottom:-1px}.wr .wv-c .wx-d{padding:4px 0 4px}
.wv-pf{display:grid;gap:7px;margin:2px 0 4px;font-variant-numeric:tabular-nums}.wv-pf>div{display:grid;grid-template-columns:72px minmax(0,1fr) 84px;gap:10px;align-items:center}.wv-pf small{font-size:13px;color:var(--w2);white-space:nowrap}.wv-pf b{font-size:13.5px;font-weight:600;text-align:right;letter-spacing:-.03em;white-space:nowrap}.wv-pf .g{position:relative;height:8px;border-radius:4px;background:var(--ws)}.wv-pf .g i{position:absolute;left:0;top:0;bottom:0;border-radius:4px;background:var(--w3)}.wv-pf .g s{position:absolute;top:-4px;bottom:-4px;width:0;border-left:1.5px dashed var(--w1);opacity:.5}.wv-pf .g em{position:absolute;top:50%;width:10px;height:10px;margin:-5px 0 0 -5px;border-radius:50%;background:var(--w1);box-shadow:0 0 0 2px var(--wb)}.wv-pf .g em.o{background:var(--wb);border:2px solid var(--w3);box-shadow:none}
.wv-k{display:block;width:100%;max-width:470px;height:auto;margin:2px 0 0;overflow:visible}.wv-k .w{fill:var(--ws)}.wv-k .p{fill:none;stroke:var(--w3);stroke-dasharray:4 3}.wv-k line{stroke-width:1.2}.wv-k .u line{stroke:var(--wu)}.wv-k .u rect{fill:var(--wu)}.wv-k .d line{stroke:var(--wn)}.wv-k .d rect{fill:var(--wn)}.wv-k text{font-family:inherit;font-size:12.5px;letter-spacing:-.03em;fill:var(--w2);font-variant-numeric:tabular-nums}.wv-k .e{font-size:14px;font-weight:700;paint-order:stroke;stroke:var(--wb);stroke-width:3px}.wv-k .e.up{fill:var(--wu)}.wv-k .e.dn{fill:var(--wn)}.wr p.wv-kd{font-size:13px;line-height:1.5;color:var(--w2);margin:4px 0 0!important}.wv-kd b{font-weight:650}
.wv-tl .t>.s{font-size:15px;font-weight:600}.wv-tl .t>.q{font-size:13px;color:var(--w2)}.wr .wv-tl .h{align-items:center}.wv-tl .wb-px{display:flex;flex-wrap:wrap;gap:1px 12px;font-size:13px;color:var(--w2)}.wv-tl .wr-f{margin-top:12px}.wv-tl .wr-f>summary{min-height:44px;font-size:14px}
.wv-db{display:grid;gap:5px;width:122px;flex:none;margin-left:auto;font-variant-numeric:tabular-nums}.wv-db>span{display:grid;grid-template-columns:24px minmax(0,1fr) 32px;gap:5px;align-items:center}.wv-db small{font-size:12px;color:var(--w2);white-space:nowrap}.wv-db b{font-size:13px;font-weight:650;text-align:right;letter-spacing:-.04em}.wv-db em{grid-column:2/4;font-style:normal;font-size:12.5px;color:var(--w2);text-align:right}.wv-db .g{position:relative;height:10px}.wv-db .g::before{content:"";position:absolute;left:50%;top:-3px;bottom:-3px;width:1px;background:var(--w3);opacity:.5}.wv-db .g i{position:absolute;top:0;bottom:0;border-radius:2px}.wv-db .g i.up{background:var(--wu)}.wv-db .g i.dn{background:var(--wn)}
.wv-op{width:100%;border-collapse:collapse;table-layout:fixed;font-size:14px;font-variant-numeric:tabular-nums;text-align:center}.wv-op th{font-weight:400;font-size:13px;color:var(--w2);padding:6px 0}.wv-op thead th:first-child{width:72px}.wv-op tbody th{text-align:left;color:var(--w1);line-height:1.35}.wv-op td{padding:9px 1px}.wv-op tbody tr{border-top:1px solid var(--wd)}.wv-op small{display:block;font-size:12px;color:var(--w2)}.wv-op b{font-weight:650}.wv-op em{font-style:normal;font-weight:600;font-size:13.5px}.wv-op em.c{color:var(--wwt)}.wv-op em.a{color:var(--wrt)}.wr .wr-h4 .wr-b{margin-left:7px;vertical-align:2px}
.wv-rb>.wr-h4:first-child{display:none}.wv-sc{display:grid;gap:8px}.wv-sc>div{border:1px solid var(--wd);border-radius:14px;padding:12px 15px}.wv-sc small{display:block;font-size:13px;font-weight:650}.wv-sc .g small{color:var(--wu)}.wv-sc .b small{color:var(--wn)}.wr .wv-sc p{font-size:14.5px;line-height:1.64;margin:2px 0 0;letter-spacing:-.025em}.wv-w{list-style:none;margin:0;padding:0}.wv-w li{padding:8px 0;font-size:14px;line-height:1.58;letter-spacing:-.025em}.wv-w li:last-child{padding-bottom:0}.wv-w li+li{border-top:1px solid var(--wd)}.wv-w b{display:block;font-size:14.5px;font-weight:650}
.wv-src{list-style:none;margin:0;padding:0;font-size:13.5px;line-height:1.55}.wv-src li{padding:7px 0}.wv-src li+li{border-top:1px solid var(--wd)}.wv-src a{color:inherit;text-decoration-color:var(--w3);text-underline-offset:3px}.wv-src small{display:block;font-size:12.5px;color:var(--w2)}
@media (min-width:660px){.wv-hl{font-size:26px}.wv-ix b{font-size:28px}.wv-t2,.wv-top{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:0 32px;align-items:start}.wr .wv-top .wv-say{margin-top:0}}
@media (min-width:960px){.wv-t2,.wv-top{gap:0 44px}}
@media (max-width:379px){.wv-ix>div{padding-left:9px}.wv-ix b{font-size:22px}.wv-ix small i{display:block;margin:0}.wv-br>div{grid-template-columns:92px minmax(0,1fr) 54px;gap:6px}.wr .wv-tab button{font-size:13px}.wv-op thead th:first-child{width:62px}.wv-pf>div{grid-template-columns:68px minmax(0,1fr) 78px;gap:8px}.wv-db{width:106px}.wv-db>span{gap:4px}}`;
    document.head.appendChild(s);
  }
  window.WN = { on, body, act, paint, caseTxt };
})();
