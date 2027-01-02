/* 주간 브리핑 위젯의 공용 부분 — 갤럭시와 아이폰이 같은 글과 같은 그림을 쓰게 한다.
   1) brief(자료)  : 발행된 파일(wr·wx·wv·ra + CNN 날짜별 값)에서 위젯에 쓸 글과 수만 골라 담는다. 새로 계산하거나 지어내는 값은 없다.
   2) 그림 함수     : 점·선·네모·글자 목록(ops)을 낸다. 안드로이드 Canvas, 아이폰 DrawContext, 시안의 SVG가 이 목록을 그대로 그린다.
   좌표 단위는 dp(pt). 색은 이름으로만 적는다(라이트·다크 색표는 각 위젯에 있다). */
(function (root) {
  "use strict";
  const WD = ["일", "월", "화", "수", "목", "금", "토"], ok = v => typeof v === "number" && isFinite(v);
  const bare = s => String(s || "").replace(/\*\*/g, ""), bold = s => (String(s || "").match(/\*\*(.+?)\*\*/g) || []).map(bare), nick = n => String(n || "").replace(/^원자재·/, "");
  const pct = (v, d = 1) => !ok(v) ? "–" : Math.abs(v) < .5 * 10 ** -d ? (0).toFixed(d) + "%" : (v > 0 ? "+" : "−") + Math.abs(v).toFixed(d) + "%";
  const dir = v => !ok(v) || Math.abs(v) < .05 ? "sub" : v > 0 ? "up" : "dn", md = d => +d.slice(5, 7) + "." + +d.slice(8, 10), wd = d => WD[new Date(d + "T00:00:00Z").getUTCDay()];
  const bat = w => { w = bare(w).replace(/\([^)]*\)$/, "").replace(/[”’"' ]+$/, ""); const c = w.slice(-1); if (c >= "가" && c <= "힣") return (c.charCodeAt(0) - 44032) % 28; return ({ 0: 21, 1: 8, 3: 16, 6: 1, 7: 8, 8: 8 })[c] || (/[LlRr]/.test(c) ? 8 : /[MmNn]/.test(c) ? 16 : 0); };
  const jo = (w, a, b) => w + (bat(w) ? a : b), and = L => L.length < 2 ? L[0] || "" : jo(L[0], "과 ", "와 ") + L.slice(1).join(", ");
  const len = (s, z) => { let n = 0; for (const c of String(s)) n += /[\u1100-\u11ff\u3000-\u9fff\uac00-\ud7ff]/.test(c) ? .87 : /[A-Z%₩$+−&]/.test(c) ? .68 : /[0-9a-z–]/.test(c) ? .56 : .3; return n * z; };

  function brief(wr, wx, wv, ra, cnn) {
    const B = wr.brief, D = B.days, W = B.week, L = wv.lead || [], out = { id: wr.id, title: wv.title, asof: wr.asof, early: !!(wr.sched && wr.sched.early), from: D[0].d, to: D[D.length - 1].d };
    /* 지수: 지난주 마지막 종가 = 0%, 그 뒤 실제로 장이 열린 날만 */
    const P = [["SPY", "S&P500", "us"], ["QQQ", "나스닥100", "us"], ["KOSPI", "한국", "kr"]];
    const last = { SPY: wx.bench.us.p, QQQ: wx.qqq.p, KOSPI: wx.bench.kr.p };
    out.ix = P.map(([k, n, m]) => ({ k, n, s: k === "KOSPI" ? "KODEX 200" : "", r: W[k] && W[k].p, p: last[k], v: [0].concat(D.map(d => { const x = d.px && d.px[k], b = W.d0.px[k]; return x && b && d[m] !== "closed" ? 100 * (x[1] / b - 1) : null; })) }));
    out.wd = D.map(d => d.w); out.wide = D.map(d => d.wide && ok(d.wide.up) ? d.wide.up : null);
    /* 심리 네 가지: 지난주 끝 → 이번 주 마지막 저장값 */
    const end = f => { for (let i = D.length - 1; i >= 0; i--) { const v = f(D[i]); if (ok(v)) return [v, D[i].d]; } return [null, ""]; }, cd = cnn ? Object.keys(cnn).sort() : [], c1 = cd.filter(x => x >= out.from && x <= out.to).pop(), c0 = cd.filter(x => x < out.from).pop();
    const fear = v => v < 25 ? "극단적 공포" : v < 45 ? "공포" : v <= 55 ? "중립" : v <= 75 ? "탐욕" : "극단적 탐욕", g = end(d => d.gpr && d.gpr.p), gd = D.map(d => d.gpr && d.gpr.d).filter(Boolean).pop() || "";
    const ndx = end(d => d.ndx)[0], vix = end(d => d.vix)[0];
    out.mood = [{ n: "CNN 공포탐욕", v: c1 ? Math.round(cnn[c1][0]) : null, p: c0 ? Math.round(cnn[c0][0]) : null, lo: 0, hi: 100, st: c1 ? fear(cnn[c1][0]) : "자료 없음" }, { n: "나스닥 심리", v: ndx, p: W.d0.ndx, lo: 0, hi: 100, st: ok(ndx) ? fear(ndx) : "자료 없음" },
      { n: "VIX", v: vix, p: W.d0.vix, lo: 10, hi: 40, d: 1, st: !ok(vix) ? "자료 없음" : vix < 15 ? "안정" : vix < 20 ? "보통" : vix < 30 ? "불안" : "공포", bad: 1 }, { n: "세계 긴장도", v: g[0], p: W.d0.gpr, lo: 0, hi: 100, st: !ok(g[0]) ? "자료 없음" : g[0] >= 80 ? "경계" : g[0] >= 60 ? "주의" : "보통", bad: 1, at: gd && gd < wr.asof ? md(gd) : "" }];
    /* 테마 */
    out.th = {}; for (const m of ["us", "kr"]) {
      const T = wx.themes[m], R = T.rows, V = (wv.themes || {})[m] || { up: [], down: [] }, of = n => V.up.concat(V.down).find(x => x.n === n), S = (wv.stocks || {})[m] || { up: [], down: [] };
      const why = c => { const x = c && c.s.find(z => z.k === "said" || z.k === "near"); if (!x) return { t: "", k: "none" }; const own = /^테마 안에서는 (.+?)[이가] /.exec(bare(x.s)), bs = bold(x.s); return { t: bs.length ? (own ? own[1] + " · " : "") + bs.join(" · ") : /순환매/.test(x.s) ? "업종 순환매" : "", k: x.k, own: own && own[1] }; };
      const help = c => { const x = c && c.s.find(z => z.k === "help"); return x ? bare(x.s) : ""; };
      const row = r => ({ n: nick(r.n), full: r.n, r: r.r, rk: r.rk, pk: r.pk, why: why(of(r.n)), line: (of(r.n) || {}).l, help: help(of(r.n)), ev: r.ev || {} });
      const all = R.map(row), two = (wv.rotate || {})[m] || [], nm = {}; ["up", "down", "hold", "worse"].forEach(k => (wx.stocks[m][k] || []).forEach(s => { nm[s.t] = s; }));
      /* 오름(내림)이 하루에 몰렸는지 — 해설의 첫 문장에서 날과 뒤 문장만 쓴다 */
      const one = c => { const f = (c.s.find(z => z.k === "fact") || {}).s || "", a = /(.요일) 하루에/.exec(f), b = /그날을 빼면 오히려 (내린|오른) 한 주였어요/.exec(f); return a && b ? `${a[1]} 하루에 몰린 ${b[1] === "내린" ? "상승" : "하락"}이라, 그날을 빼면 오히려 ${b[1]} 한 주였어요.` : /한 주에 걸쳐/.test(f) ? "하루에 몰리지 않고 한 주에 걸쳐 움직였어요." : ""; };
      const stock = c => { const r = nm[c.t] || {}, x = c.s.find(z => z.k === "said" || z.k === "near"), same = x && /같은 날 (.+?) 관련주가 함께/.exec(x.s), by = x ? bold(x.s).join(" · ") : ""; return { t: c.t, n: r.n || c.t, c: nick(r.c || ""), r: r.r, b: c.b, d: c.d, k: x ? x.k : "none", why: by, help: help(c), one: one(c), same: !!same }; };
      out.th[m] = { n: T.n, top: T.top, all, up: all.slice(0, 3), dn: all.slice(-3).reverse(), lead: all[0], gone: all.filter(r => r.pk && r.pk <= 3 && r.rk > T.top).sort((a, b) => b.rk - a.rk)[0] || null, come: R.filter(r => r.st === "new").map(r => nick(r.n)), fade: R.filter(r => r.st === "fade").sort((a, b) => a.pk - b.pk).map(r => nick(r.n)),
        say: two, bench: wx.bench[m].r, su: S.up.map(stock), sd: S.down.map(stock), see: wv.see["rot_" + m], up1: R.filter(r => r.r > 0).length };
    }
    out.opt = D.map(d => d.opt && d.opt.st ? d.opt.st[0] : null); out.nl = D.map(d => d.liq && d.liq.nl ? d.liq.nl[0] : null);
    const nw = {}; D.forEach(d => (d.news || []).forEach(x => { if (!nw[x.n] || nw[x.n].x < x.x) nw[x.n] = { n: x.n, x: x.x, w: d.w }; })); out.news = Object.values(nw).sort((a, b) => b.x - a.x).slice(0, 3);
    out.mk = { econ: wr.market.econ, liq: wr.market.liq, liq20: wr.market.liq20, opt: wr.market.opt, et: wr.market.econ_text };
    const S = wr.signal, A = wr.types.ai; out.ai = { rows: wv.ai.rows.map(r => ({ n: r.n.replace(/\(.*\)$/, "").replace(/·클라우드$/, ""), r: r.r, p: r.p })), s1: S.s1, thr: S.thr, sig: S.sig, picks: (S.picks || []).map(k => (wr.names[k.k || k] || k.k || k)), say: wv.ai.s, why: (A.rows[0] || {}).why || [] };
    out.next = { a: B.next.a, b: B.next.b, days: B.next.days, good: wv.next.good, bad: wv.next.bad, watch: wv.next.watch, q: wv.next.q };
    const R = B.robot || {}; out.bot = { rows: (R.robots || []).map(r => ({ n: r.n, r: r.r, t: r.t })), qqq: R.qqq, n: R.n, w: R.w, l: R.l, say: wv.bot, ok: ra && ra.ok === 1, err: ra ? ra.err : null, sys: ra ? ra.sys.filter(x => x.s === "ok").length : null, na: ra ? ra.sys.filter(x => x.s === "na").length : null, from: R.from, start: R.start };
    out.see = wv.see; out.md = (wv.charts || {}).md || []; out.op = (wv.charts || {}).op || []; out.lead = L; words(out); return out;
  }

  /* ── 글 — 그래프에 이미 있는 수는 되풀이하지 않고, 왜 그런지 → 무엇과 이어지는지 → 무엇을 볼지 차례로 쓴다.
     [굵은 말]은 언론이 이유로 꼽은 것. 언론 보도는 늘 '언론은'으로, 우리가 본 자료는 '거래·옵션 자료에서는'으로 나눈다 ── */
  function words(o) {
    const said = o.lead.filter(x => x.p === 0 && x.k === "said").map(x => x.s), w = o.wide.filter(ok), T = {};
    T.lead = said.length ? said.slice(0, 2) : o.lead.filter(x => x.p === 0).slice(0, 2).map(x => x.s);
    const big = bold(said.join(" ")); T.causes = big; T.sub = `미국은 ${o.th.us.lead.n}, 한국은 ${jo(o.th.kr.lead.n, "이", "가")} 가장 강했어요`;
    if (w.length >= 3) { const a = w[0], b = w[w.length - 1]; T.wide = Math.abs(a - b) < 10 ? "" : b < a ? `S&P500에서 하루에 오른 종목 비율도 ${Math.round(a)}%에서 ${Math.round(b)}%로 줄어, 몇 종목이 아니라 시장 전체로 하락이 번졌어요.` : `S&P500에서 하루에 오른 종목 비율이 ${Math.round(a)}%에서 ${Math.round(b)}%로 늘어, 상승이 여러 종목으로 퍼졌어요.`; }
    T.ixSee = o.see.wk; T.gate = o.see.ix; T.watch = o.next.watch[0];
    const vm = o.md.find(x => /^VIX는 .*움직였고/.test(x)), gm = o.md.find(x => /^세계 긴장도/.test(x)); T.mood = [vm && vm.replace(/\([^)]*→[^)]*\)/, ""), gm].filter(Boolean); T.moodSee = o.see.md;
    for (const m of ["us", "kr"]) {
      const t = o.th[m], L = t.lead, said2 = t.say.filter(x => x.k === "said").map(x => x.s), c = L.ev.call;
      let s = said2[0] || "", o2 = ""; const press = said2.some(x => /순환매/.test(x)); const cut = s.split(/, (?=오르는 쪽 옵션|거래량)/); if (cut.length > 1) { s = cut[0].replace(/꼽았고$/, "꼽았어요.").replace(/꼽혔고$/, "꼽혔어요."); }
      if (c && ok(c[0]) && ok(c[1]) && Math.abs(c[1] - c[0]) >= 10) o2 = c[1] > c[0] ? `옵션시장에서도 오르는 쪽(콜) 비중이 ${Math.round(c[0])}%에서 ${Math.round(c[1])}%로 늘어 관심이 함께 붙었어요.` : `다만 옵션시장에서는 오르는 쪽(콜) 비중이 ${Math.round(c[0])}%에서 ${Math.round(c[1])}%로 줄었어요.`;
      else if (ok(L.ev.vol) && L.ev.vol >= 1.3) o2 = `거래량도 평소의 ${L.ev.vol.toFixed(1)}배로 늘어 관심이 실제 거래로 이어졌어요.`;
      const from = t.gone || (t.fade[0] && { n: t.fade[0] });
      T["rot_" + m] = { why: s || (t.say[0] || {}).s || "", all: said2[0] || (t.say[0] || {}).s || "", mean: L.help, flow: o2, move: from && L.pk > 1 ? `${from.n}에서 ${jo(L.n, "으로", "로")} 관심이 옮겨 갔을 가능성이 있어요. ${press ? "언론도 순환매로 전했지만 " : ""}실제 자금 이동은 확인되지 않았어요.` : "", see: t.see };
      const bad = t.dn.filter(x => x.why.t), same = {}; bad.forEach(x => x.why.t.split(" · ").slice(x.why.own ? 1 : 0).forEach(y => { (same[y] = same[y] || []).push(x); })); const two = Object.entries(same).find(([, v]) => v.length > 1);
      T["bar_" + m] = two ? `약한 쪽에서는 ${and(two[1].map(x => x.why.own ? `${x.n}의 ${x.why.own}` : x.n))} 모두 **${two[0]}**가 이유로 꼽혔어요. ${two[1][0].help}` : bad[0] ? `가장 약한 ${bad[0].n}에서는 ${bad[0].why.own ? bad[0].why.own + "의 " : ""}**${bad[0].why.t.split(" · ").slice(bad[0].why.own ? 1 : 0).join(" · ")}**가 이유로 꼽혔어요. ${bad[0].help}` : "약한 쪽은 뚜렷한 이유를 꼽은 보도가 확인되지 않았어요.";
      T["barSee_" + m] = o.see["br_" + m]; T["stSee_" + m] = o.see["st_" + m];
    }
    /* 긍정·주의 — 저장된 상태 말을 그대로 나눈 것. 점수를 매기지 않는다 */
    const G = [], C = [], N = [], oL = o.opt.filter(Boolean), o1 = oL[oL.length - 1], o0 = oL[0], nl = o.nl.filter(ok), dn = nl.length > 1 ? nl[nl.length - 1] - nl[0] : null;
    if (/개선/.test(o.mk.econ || "")) G.push(["실물경제", "지표가 좋아진 테마가 더 많아요", "실물경제 개선 테마 우위"]); else if (/둔화|악화/.test(o.mk.econ || "")) C.push(["실물경제", "지표가 나빠진 테마가 더 많아요", "실물경제 둔화 테마 우위"]); else if (o.mk.econ) N.push(["실물경제", "뚜렷한 방향이 없어요"]);
    if (o1) (/불안|위험/.test(o1) ? C : /안정/.test(o1) ? G : N).push(["옵션 수급", o0 && o0 !== o1 ? `'${o0}'에서 '${jo(o1 + "'", "으로", "로").replace(o1 + "''", o1 + "'")} 바뀌었어요` : `한 주 내내 '${o1}'이었어요`, `옵션 분위기 '${o1}'`]);
    if (ok(dn)) (Math.abs(dn) < 30 ? N : dn > 0 ? G : C).push(["유동성", `시중에 도는 달러가 월요일보다 ${Math.round(Math.abs(dn) * 10).toLocaleString("en-US")}억 달러 ${dn > 0 ? "늘었어요" : "줄었어요"}`, `시중 달러 ${Math.round(Math.abs(dn) * 10).toLocaleString("en-US")}억 달러 ${dn > 0 ? "증가" : "감소"}`]);
    if (big.length) { const up = ((o.ix[0].r || 0) + (o.ix[2].r || 0)) > 0; (up ? G : C).push(["뉴스", and(big.slice(0, 2).map(x => x.replace(/^(연준의|미국의 대중|국제) ?/, ""))), big[0].replace(/^(연준의|미국의 대중|국제) ?/, "")]); } const lw = o.th.us.lead.why.t; if (lw) G.push(["뉴스", lw.split(" · ")[0].replace(/^미국의 /, "") + ` → ${o.th.us.lead.n} 강세`, `${o.th.us.lead.n} 강세`]);
    T.good = G; T.bad = C; T.mid = N; T.opSee = o.see.op; T.opMean = o.op.find(x => /뜻해요/.test(x)) || "";
    const AW = { "200일선 위 거리": "200일 평균보다 높고", "52주 고점 대비 위치": "52주 고점에 가까운 점", "실물경제 점수": "실물경제 지표가 좋은 점" }, aw = o.ai.why.map(x => AW[x]).filter(Boolean);
    T.ai = [aw.length === 2 ? `${jo(o.ai.rows[0].n, "은", "는")} 주가가 ${aw[0]} ${aw[1]}이 높게 평가됐어요.` : "", o.ai.sig ? `공식 픽은 ${o.ai.picks.join(" · ")}예요.` : "점수가 선정 기준에 못 미쳐 공식 픽은 없어요. 순위는 상승 확률이 아니에요."].filter(Boolean); T.aiSee = o.see.ai;
    T.bot = (o.bot.say || []).slice(0, 2); T.botSee = o.see.bot; T.audit = o.bot.ok == null ? "" : o.bot.ok ? "자체 점검 · 이번 주 이상 없음" : `자체 점검 · 확인할 것 ${o.bot.err}건`;
    o.t = T;
  }

  /* ── 그림 ── */
  const dash = (o, c, w, x0, y0, x1, y1, a = 3, b = 3) => { const n = Math.hypot(x1 - x0, y1 - y0), ux = (x1 - x0) / n, uy = (y1 - y0) / n; for (let t = 0; t < n; t += a + b) { const e = Math.min(n, t + a); o.push(["l", c, w, [x0 + ux * t, y0 + uy * t, x0 + ux * e, y0 + uy * e]]); } };
  const T = (o, s, x, y, z, c = "ink", g = 500, al = 0) => o.push(["t", c, String(s), x, y, z, g, al]);   // y = 글자 가운데
  const cut = (s, z, w) => len(s, z * .86) <= w ? s : s.split("·")[0];
  const fit = (s, z, w, min) => { const a = len(s, z); return a <= w ? z : Math.max(min || z * .8, z * w / a); };

  /** 세 지수의 월~금 흐름 — 점선은 지난주 마지막 종가, 장이 열린 날까지만 */
  function index(o, w, h, z = 1, face) {
    const op = [], n = 3, gap = 9, cw = (w - gap * 2 * (n - 1)) / n, all = o.ix.flatMap(x => x.v.filter(ok)), hi = Math.max(.3, ...all), lo = Math.min(-.3, ...all), top = 43 * z, bot = h - 34 * z;
    o.ix.forEach((x, i) => {
      const x0 = i * (cw + gap * 2), c = dir(x.r), px = k => x0 + 3 + k * (cw - 9) / 5, py = v => top + (hi - v) / (hi - lo) * (bot - top); if (i) op.push(["l", "line", 1, [x0 - gap, 2, x0 - gap, h - 2]]);
      const nz = fit(x.n + (x.s ? " " + x.s : ""), 11.5 * z, cw - 2, 9.5); T(op, x.n, x0, 7 * z, nz, "sub2", 600); if (x.s) T(op, x.s, x0 + len(x.n, nz) + 4, 7 * z, nz * .88, "sub", 500);
      T(op, pct(x.r), x0, 26 * z, 21 * z, c, 700); dash(op, "faint2", 1, px(0), py(0), x0 + cw, py(0));
      const P = x.v.map((v, k) => ok(v) ? [px(k), py(v)] : null), L = P.filter(Boolean); if (L.length > 1) { op.push(["p", c, .1, L.concat([[L[L.length - 1][0], py(0)], [L[0][0], py(0)]]).flat()]); op.push(["l", c, 2.2, L.flat()]); }
      L.slice(1, -1).forEach(p => op.push(["c", "tile", p[0], p[1], 2.3, c, 1.3])); const e = L[L.length - 1]; if (e) op.push(["c", c, e[0], e[1], 3.4]);
      o.wd.forEach((d, k) => { const on = ok(x.v[k + 1]); T(op, d, px(k + 1), h - 21 * z, 10 * z, on ? "sub2" : "faint2", on ? 600 : 400, 1); });
      T(op, "지난주 " + pct(x.p), x0, h - 6 * z, 10.5 * z, "sub", 500);
    }); return { w, h, ops: op };
  }
  /** 심리 네 가지 — 빈 동그라미는 지난주, 찬 동그라미는 이번 주 */
  function mood(o, w, h, z = 1) {
    const op = [], gap = 12, cw = (w - gap * 3) / 4; o.mood.forEach((m, i) => {
      const x0 = i * (cw + gap), p = v => x0 + 5 + (cw - 10) * Math.max(0, Math.min(1, (v - m.lo) / (m.hi - m.lo))), y = 41 * z, f = v => m.d ? v.toFixed(m.d) : String(Math.round(v)); T(op, m.n, x0, 7 * z, fit(m.n, 11 * z, cw, 9), "sub2", 600);
      if (!ok(m.v)) return T(op, "자료 없음", x0, 24 * z, 11 * z, "sub");
      T(op, f(m.v), x0, 24 * z, 17 * z, "ink", 700); const q = ok(m.p) ? m.v - m.p : null; if (ok(q) && Math.abs(q) > .04) T(op, (q > 0 ? "▲" : "▼") + f(Math.abs(q)), x0 + len(f(m.v), 17 * z) + 4, 25 * z, 10.5 * z, q > 0 ? "up" : "dn", 600);
      op.push(["r", "track", x0, y - 2, cw, 4, 2]); if (ok(m.p)) { op.push(["l", "faint2", 1.6, [p(m.p), y, p(m.v), y]]); op.push(["c", "tile", p(m.p), y, 4, "faint", 1.5]); } op.push(["c", "ink", p(m.v), y, 4.6]);
      T(op, m.st, x0, 56 * z, 10.5 * z, "sub2", 600); if (m.at) T(op, m.at, x0 + cw, 56 * z, 9.5 * z, "sub", 400, 2);
    }); return { w, h, ops: op };
  }
  const bez = (x0, y0, x1, y1) => [x0, y0, (x0 + x1) / 2, y0, (x0 + x1) / 2, y1, x1, y1];
  /** 순위 교차 — 왼쪽 지난주, 오른쪽 이번 주. 두 주의 상위 3개를 잇는다. 점선 아래는 3위 밖 */
  function slope(o, m, w, h, z = 1) {
    const op = [], t = o.th[m], R = t.all.filter(r => r.pk && (r.rk <= 3 || r.pk <= 3)), lx = w * .37, rx = w * .55, head = 15 * z, zt = 12.5 * z;
    const slots = k => { const a = R.slice().sort((p, q) => p[k] - q[k]), s = {}; let i = 0; a.forEach(r => { s[r.n] = r[k] <= 3 ? r[k] - 1 : 2 + (++i); }); return [s, 3 + i]; }, [ls, ln] = slots("pk"), [rs, rn] = slots("rk"), N = Math.max(ln, rn), y = s => head + 11 * z + s * (h - head - 20 * z) / (N - 1);
    T(op, "지난주", lx, 6 * z, 10.5 * z, "sub", 500, 1); T(op, "이번 주", rx, 6 * z, 10.5 * z, "ink", 700, 1); dash(op, "faint2", 1, 0, (y(2) + y(3)) / 2, w, (y(2) + y(3)) / 2, 4, 4);
    const col = r => r.n === t.lead.n ? "up" : t.gone && r.n === t.gone.n ? "dn" : "flat"; R.slice().sort((a, b) => (col(a) === "flat" ? 0 : 1) - (col(b) === "flat" ? 0 : 1)).forEach(r => { const c = col(r), a = y(ls[r.n]), b = y(rs[r.n]); op.push(["b", c, c === "flat" ? 2 : 2.8, bez(lx + 7, a, rx - 7, b)]); op.push(["c", c, lx, a, 4]); op.push(["c", c, rx, b, 4]); });
    R.forEach(r => { const a = y(ls[r.n]), b = y(rs[r.n]), L = r.pk <= 3, Q = r.rk <= 3, nz = fit(r.pk + "위 " + r.n, zt, lx - 12, 10); T(op, r.n, lx - 11, a, nz, L ? "ink" : "sub", L ? 600 : 500, 2); T(op, r.pk + "위", lx - 14 - len(r.n, nz), a, nz * .94, "sub", 500, 2);
      const pw = Q ? 48 * z : 0, rz = fit(r.rk + "위 " + r.n, zt, w - rx - 12 - pw, 10); T(op, r.rk + "위", rx + 11, b, rz * .94, "sub", 500); T(op, r.n, rx + 14 + len(r.rk + "위", rz * .94), b, rz, Q ? "ink" : "sub", Q ? 700 : 500); if (Q) T(op, pct(r.r), w, b, 12.5 * z, dir(r.r), 700, 2); });
    return { w, h, ops: op };
  }
  /** 좁은 칸의 순위 교차 — 이번 주 상위 셋이 어디서 왔는지 */
  function slopeMini(o, m, w, h, z = 1, name) {
    const op = [], t = o.th[m], R = t.all.slice(0, 3), a = 27 * z, b = a + Math.min(44 * z, w * .19), head = name ? 17 * z : 2, y = i => head + 9 * z + i * (h - head - 18 * z) / 2, mx = Math.max(...R.map(r => r.pk || 1)), ord = R.slice().sort((p, q) => (p.pk || 99) - (q.pk || 99)), s = {}; ord.forEach((r, i) => { s[r.n] = i; });
    if (name) T(op, name, 0, 7 * z, 11 * z, "sub", 500);
    R.slice().reverse().forEach(r => { const i = r.rk - 1, c = i === 0 ? "up" : "flat", p = y(s[r.n]), q = y(i); op.push(["b", c, i === 0 ? 2.6 : 1.9, bez(a + 5, p, b - 5, q)]); op.push(["c", c, a, p, 3.2]); op.push(["c", c, b, q, 3.2]); });
    R.forEach(r => { const i = r.rk - 1, p = y(s[r.n]), q = y(i), pw = 41 * z, nn = cut(r.n, 12.5 * z, w - b - 9 - pw), nz = fit(nn, 12.5 * z, w - b - 9 - pw, 9.5); T(op, (r.pk || "–") + "위", a - 7, p, 10 * z, "sub", 500, 2); T(op, nn, b + 8, q, nz, "ink", i === 0 ? 700 : 600); T(op, pct(r.r), w, q, 12 * z, dir(r.r), 700, 2); });
    return { w, h, ops: op };
  }
  /** 강세·약세 셋씩 — 이름 아래에 언론이 꼽은 이유, 점선은 지수 */
  function bars(o, m, w, h, z = 1) {
    const op = [], t = o.th[m], R = t.up.concat(t.dn), nw = w * .43, pw = 52 * z, x0 = nw + 4, x1 = w - pw, mxp = Math.max(.5, ...R.map(r => r.r)), mxn = Math.max(.5, ...R.map(r => -r.r)), zero = x0 + (x1 - x0) * mxn / (mxn + mxp), k = (x1 - x0) / (mxn + mxp), gap = 7, rh = (h - gap) / 6;
    R.forEach((r, i) => { const y = i * rh + (i > 2 ? gap : 0) + rh / 2, v = r.r * k, c = dir(r.r), one = r.why.t.split(" · ").slice(0, r.why.own ? 2 : 1).join(" · "), why = one ? (r.why.k === "near" ? "가능한 해석 · " : "") + one : "뚜렷한 이유 확인 안 됨"; let wz = 10.5 * z; T(op, r.n, 0, y - 7 * z, 12.5 * z, "ink", 700); wz = fit(why, wz, nw - 2, 9.5); let s = why; while (len(s, wz) > nw - 2 && s.length > 4) s = s.slice(0, -1); if (s !== why) s = s.replace(/[ ·]+$/, "") + "…"; T(op, s, 0, y + 8 * z, wz, r.why.t ? "sub2" : "sub", 500);
      op.push(["r", c, v >= 0 ? zero : zero + v, y - 7 * z, Math.max(1.5, Math.abs(v)), 14 * z, 3.5]); T(op, pct(r.r), w, y, 12.5 * z, c, 700, 2); });
    op.push(["l", "faint2", 1, [zero, 0, zero, h]]); if (ok(t.bench)) { const b = zero + t.bench * k; dash(op, "ink2", 1.2, b, 0, b, h, 3, 3); } return { w, h, ops: op, note: ok(t.bench) ? `점선 ${m === "us" ? "S&P500" : "KODEX 200"} ${pct(t.bench)}` : "" };
  }
  /** 좁은 칸의 강세·약세 셋씩 — 이름과 수 아래에 얇은 막대 */
  function barsMini(o, m, w, h, z = 1, name) {
    const op = [], t = o.th[m], R = t.up.concat(t.dn), head = name ? 18 * z : 0, gap = 6, rh = (h - head - gap) / 6, mxp = Math.max(.5, ...R.map(r => r.r)), mxn = Math.max(.5, ...R.map(r => -r.r)), zero = w * mxn / (mxn + mxp), k = w / (mxn + mxp); if (name) T(op, name, 0, 7 * z, 11 * z, "sub", 500);
    R.forEach((r, i) => { const y = head + i * rh + (i > 2 ? gap : 0), c = dir(r.r), v = r.r * k; T(op, cut(r.n, 12 * z, w - 48 * z), 0, y + 7 * z, 12 * z, "ink", 600); T(op, pct(r.r), w, y + 7 * z, 12 * z, c, 700, 2); op.push(["r", "track", 0, y + rh - 8 * z, w, 4.5, 2]); op.push(["r", c, v >= 0 ? zero : zero + v, y + rh - 8 * z, Math.max(2, Math.abs(v)), 4.5, 2]); });
    R.forEach((r, i) => { const y = head + i * rh + (i > 2 ? gap : 0) + rh - 8 * z; op.push(["l", "ink2", 1, [zero, y - 1.5, zero, y + 6]]); }); return { w, h, ops: op };
  }
  /** 중형: 지수 셋을 한 줄씩 — 이름 · 월~금 선 · 주간 수익률 */
  function ixMini(o, w, h, z = 1) {
    const op = [], rh = h / 3; o.ix.forEach((x, i) => { const y0 = i * rh + 3, H = rh - 6, L = x.v.map((v, k) => [k, v]).filter(p => ok(p[1])), hi = Math.max(.1, ...L.map(p => p[1])), lo = Math.min(-.1, ...L.map(p => p[1])), x0 = 57 * z, x1 = w - 42 * z, px = k => x0 + 3 + k * (x1 - x0 - 6) / 5, py = v => y0 + 3 + (hi - v) / (hi - lo) * (H - 6), c = dir(x.r), e = L[L.length - 1]; T(op, x.k === "KOSPI" ? "KODEX 200" : x.n, 0, y0 + H / 2, 10.5 * z, "sub2", 600); dash(op, "faint2", 1, x0, py(0), x1, py(0)); op.push(["l", c, 2, L.flatMap(p => [px(p[0]), py(p[1])])]); op.push(["c", c, px(e[0]), py(e[1]), 2.8]); T(op, pct(x.r), w, y0 + H / 2, 12.5 * z, c, 700, 2); }); return { w, h, ops: op };
  }
  /** 테마 하나의 순위 이동 — 지난주 순위에서 이번 주 순위로 */
  const hopLine = (op, r, x0, x1, y0, y1, z) => { const up = !r.pk || r.pk >= r.rk, a = r.pk === r.rk ? (y0 + y1) / 2 : up ? y1 : y0, b = r.pk === r.rk ? a : up ? y0 : y1, c = up ? "up" : "dn"; op.push(["b", c, 2.8, bez(x0 + 5, a, x1 - 5, b)]); op.push(["c", "tile", x0, a, 4, c, 2]); op.push(["c", c, x1, b, 4.6]); return [a, b]; };
  const cause = (r, n) => { const y = r.why.t.split(" · "); return ((r.why.own ? y[1] : y[0]) || "이유 확인 안 됨").replace(new RegExp("^" + n + "의 "), ""); };
  /** 중형: 미국·한국 주도 테마가 몇 위에서 올라왔는지와 이유 */
  function lead2(o, w, h, z = 1) {
    const op = [], rh = h / 2, x = 40 * z; [["us", "미국"], ["kr", "한국"]].forEach(([m, n], i) => { const r = o.th[m].lead, y = i * rh, q = `${r.pk || "–"}→${r.rk}위 · ${cause(r, n)}`; if (i) op.push(["l", "line", 1, [0, y, w, y]]); hopLine(op, r, 6, 28 * z, y + 10 * z, y + rh - 10 * z, z); T(op, n, x, y + rh / 2 - 8 * z, 10.5 * z, "sub", 600); T(op, r.n, x + len(n, 10.5 * z) + 5, y + rh / 2 - 8 * z, 14 * z, "ink", 700); T(op, pct(r.r), w, y + rh / 2 - 8 * z, 13 * z, dir(r.r), 700, 2); T(op, q, x, y + rh / 2 + 9 * z, fit(q, 11 * z, w - x, 9.5), "sub2", 500); }); return { w, h, ops: op };
  }
  /** 소형: 가장 크게 움직인 주도 테마 하나 */
  function hop(o, m, w, h, z = 1, n = "") {
    const op = [], r = o.th[m].lead, s = cause(r, n), xa = 34 * z, xb = xa + 34 * z, [a, b] = hopLine(op, r, xa, xb, 11 * z, h - 30 * z, z); T(op, (r.pk || "–") + "위", xa - 8, a, 12 * z, "sub", 600, 2); T(op, r.rk + "위 " + r.n, xb + 9, b, fit(r.rk + "위 " + r.n, 14 * z, w - xb - 9, 10.5), "ink", 700); T(op, pct(r.r), w, h - 32 * z, 15 * z, dir(r.r), 700, 2); op.push(["l", "line", 1, [0, h - 19 * z, w, h - 19 * z]]); const q = n + " · " + s; T(op, q, 0, h - 7 * z, fit(q, 11.5 * z, w, 9.5), "sub2", 600); return { w, h, ops: op };
  }
  /** 이번 주 평소보다 많이 나온 뉴스 — 점선은 평소(1배) */
  function news(o, w, h, z = 1) {
    const op = [], R = o.news, lw = 118 * z, pw = 42 * z, mx = Math.max(2, ...R.map(r => r.x)), rh = h / Math.max(1, R.length), k = (w - lw - pw) / mx; R.forEach((r, i) => { const y = (i + .5) * rh, nz = fit(r.n, 11.5 * z, lw - 8, 9.5); T(op, r.n, 0, y, nz, "sub2", 600); op.push(["r", "flat", lw, y - 5 * z, Math.max(3, r.x * k), 10 * z, 3]); T(op, r.x.toFixed(1) + "배", w, y, 11.5 * z, "ink", 700, 2); }); dash(op, "ink2", 1.1, lw + k, 0, lw + k, h); return { w, h, ops: op };
  }
  /** 좁은 칸의 AI 관찰 순위 */
  function aiMini(o, w, h, z = 1, rows = 5) {
    const op = [], R = o.ai.rows.slice(0, rows), rh = h / R.length; R.forEach((r, i) => { const y = (i + .5) * rh, up = r.p && r.r < r.p, dn = r.p && r.r > r.p; T(op, String(r.r), 0, y, 12 * z, "sub", 600); T(op, cut(r.n, 12.5 * z, w - 52 * z), 14 * z, y, 12.5 * z, "ink", i ? 600 : 700); T(op, up ? "▲" + (r.p - r.r) : dn ? "▼" + (r.r - r.p) : "유지", w, y, 11 * z, up ? "up" : dn ? "dn" : "sub", 600, 2); }); return { w, h, ops: op };
  }
  /** 테마 하나의 최근 20거래일 — 회색 선은 지수, 옅은 칸이 이번 주 */
  function line(r, w, h, z = 1, nm) {
    const op = [], l = r.line; if (!l) return { w, h, ops: op }; const V = l.v, M = l.m, all = V.concat(M), hi = Math.max(...all), lo = Math.min(...all), px = i => 3 + i * (w - 8) / (V.length - 1), py = v => 5 + (hi - v) / (hi - lo || 1) * (h - 10), c = dir(r.r);
    op.push(["r", "well", px(l.z) - 1, 0, w - px(l.z) + 1, h, 6]); dash(op, "faint2", 1, 0, py(0), w, py(0)); op.push(["l", "flat", 1.5, M.flatMap((v, i) => [px(i), py(v)])]); op.push(["l", c, 2.3, V.flatMap((v, i) => [px(i), py(v)])]); op.push(["c", c, px(V.length - 1), py(V[V.length - 1]), 3.3]); return { w, h, ops: op };
  }
  /** 종목 하나의 최근 20거래일 일봉 — 옅은 칸이 이번 주 */
  function candle(s, from, w, h) {
    const op = [], b = s.b || [], n = b.length; if (!n) return { w, h, ops: op }; const hi = Math.max(...b.map(x => x[2])), lo = Math.min(...b.map(x => x[3])), st = w / n, py = v => 3 + (hi - v) / (hi - lo || 1) * (h - 6), k = b.findIndex(x => x[0] >= from); if (k >= 0) op.push(["r", "well", k * st, 0, w - k * st, h, 5]);
    b.forEach((x, i) => { const m = (i + .5) * st, c = x[4] >= x[1] ? "up" : "dn", a = py(Math.max(x[1], x[4])), e = py(Math.min(x[1], x[4])); op.push(["l", c, 1, [m, py(x[2]), m, py(x[3])]]); op.push(["r", c, m - st * .34, a, st * .68, Math.max(1, e - a), 1]); }); return { w, h, ops: op };
  }
  /** 요일별 네 줄 — 옵션 분위기 · 오른 종목 비율 · 시중 달러 · 가장 늘어난 뉴스 */
  function factors(o, w, h, z = 1) {
    const op = [], lw = 74 * z, n = o.wd.length, cw = (w - lw) / n, cx = i => lw + (i + .5) * cw, rh = (h - 16 * z) / 3, Y = r => 16 * z + (r + .5) * rh; o.wd.forEach((d, i) => T(op, d, cx(i), 6 * z, 10.5 * z, ok(o.wide[i]) ? "sub2" : "faint2", 600, 1));
    ["옵션 분위기", "오른 종목", "시중 달러"].forEach((s, r) => T(op, s, 0, Y(r), 11.5 * z, "sub2", 600));
    o.opt.forEach((s, i) => { if (!s) return T(op, "휴장", cx(i), Y(0), 10 * z, "faint2", 500, 1); const bad = /불안|위험/.test(s), g = /안정/.test(s); op.push(["r", bad ? "caubg" : g ? "posbg" : "well", cx(i) - cw / 2 + 3, Y(0) - 10 * z, cw - 6, 20 * z, 7]); T(op, s, cx(i), Y(0), 11 * z, bad ? "cau" : g ? "pos" : "sub2", 700, 1); });
    o.wide.forEach((v, i) => { if (!ok(v)) return; const H = rh - 17 * z; op.push(["r", v >= 50 ? "up" : "dn", cx(i) - 11, Y(1) + rh / 2 - 3 - H * v / 100, 22, Math.max(2, H * v / 100), Math.min(3, H * v / 200)]); T(op, Math.round(v) + "%", cx(i), Y(1) + rh / 2 - 10 * z - H * v / 100, 10 * z, "sub2", 600, 1); });
    const L = o.nl.map((v, i) => ok(v) ? [cx(i), v] : null).filter(Boolean); if (L.length > 1) { const hi = Math.max(...L.map(p => p[1])), lo = Math.min(...L.map(p => p[1])), py = v => Y(2) - rh / 2 + 9 + (hi - v) / (hi - lo || 1) * (rh - 18), c = L[L.length - 1][1] >= L[0][1] ? "up" : "dn", P = L.map(p => [p[0], py(p[1])]); op.push(["l", c, 2.2, P.flat()]); P.forEach((p, i) => op.push(["c", i === P.length - 1 ? c : "tile", p[0], p[1], 3, c, 1.4])); }
    return { w, h, ops: op };
  }
  /** AI 관찰 순위의 지난주 → 이번 주, 아래는 1위 점수와 선정 기준 */
  function ai(o, w, h, z = 1, rows = 5) {
    const op = [], R = o.ai.rows.slice(0, rows), bar = 30 * z, rh = (h - bar) / R.length, lx = 26 * z, rx = lx + 52 * z, y = i => (i + .5) * rh, ord = R.slice().sort((a, b) => (a.p || 99) - (b.p || 99)), s = {}; ord.forEach((r, i) => { s[r.n] = i; });
    R.forEach((r, i) => { const up = r.p && r.r < r.p, dn = r.p && r.r > r.p, c = up ? "up" : dn ? "dn" : "flat"; op.push(["b", c, up || dn ? 2.3 : 1.9, bez(lx + 5, y(s[r.n]), rx - 5, y(i))]); op.push(["c", c, lx, y(s[r.n]), 3.2]); op.push(["c", c, rx, y(i), 3.2]); T(op, r.p ? r.p + "위" : "–", lx - 7, y(s[r.n]), 10 * z, "sub", 500, 2); T(op, r.r + "위", rx + 9, y(i), 11.5 * z, "sub", 600); T(op, r.n, rx + 14 + len(r.r + "위", 11.5 * z), y(i), 13 * z, "ink", i ? 600 : 700); T(op, up ? "▲" + (r.p - r.r) : dn ? "▼" + (r.r - r.p) : "유지", w, y(i), 11.5 * z, up ? "up" : dn ? "dn" : "sub", 600, 2); });
    const lo = Math.min(o.ai.s1, o.ai.thr) - .12, hi = Math.max(o.ai.s1, o.ai.thr) + .05, px = v => w * (v - lo) / (hi - lo), yb = h - 6 * z; T(op, "1위 점수 " + o.ai.s1.toFixed(3), 0, yb - 14 * z, 10.5 * z, "sub2", 600); T(op, "선정 기준 " + o.ai.thr.toFixed(3), w, yb - 14 * z, 10.5 * z, "sub2", 600, 2); op.push(["r", "track", 0, yb - 3, w, 6, 3]); op.push(["r", o.ai.sig ? "up" : "flat", 0, yb - 3, px(o.ai.s1), 6, 3]); op.push(["l", "ink", 2, [px(o.ai.thr), yb - 7, px(o.ai.thr), yb + 6]]); return { w, h, ops: op };
  }
  /** 나스닥100 최근 20거래일과 20일 평균선 */
  function qline(o, w, h, z = 1) {
    const op = [], q = o.next.q; if (!q) return { w, h, ops: op }; const b = q.b.map(x => Array.isArray(x) ? x[4] : x), m = q.m, all = b.concat(m), hi = Math.max(...all), lo = Math.min(...all), R = 62 * z, px = i => 3 + i * (w - R - 6) / (b.length - 1), py = v => 6 + (hi - v) / (hi - lo || 1) * (h - 12), e = b[b.length - 1], a = m[m.length - 1]; op.push(["l", "flat", 1.8, m.flatMap((v, i) => [px(i), py(v)])]); op.push(["l", "ink", 2.2, b.flatMap((v, i) => [px(i), py(v)])]); op.push(["c", "ink", px(b.length - 1), py(e), 3.3]);
    let y1 = py(e), y2 = py(a); if (Math.abs(y1 - y2) < 15 * z) { const c = (y1 + y2) / 2, s = e >= a ? -1 : 1; y1 = c + s * 7.5 * z; y2 = c - s * 7.5 * z; } const cl = v => Math.max(6, Math.min(h - 6, v)); T(op, "지금 " + Math.round(e), w, cl(y1), 11 * z, "ink", 700, 2); T(op, "20일 " + Math.round(a), w, cl(y2), 11 * z, "sub", 500, 2); return { w, h, ops: op };
  }
  /** 다음 주 달력 — 쉬는 날과 확정된 일정만 */
  function week(o, w, h, z = 1) {
    const op = [], n = 5, cw = w / n, d0 = new Date(o.next.a + "T00:00:00Z").getTime(); for (let i = 0; i < n; i++) { const d = new Date(d0 + i * 864e5).toISOString().slice(0, 10), x = o.next.days.find(q => q.d === d), E = x ? (x.ev || []).map(e => ["ev", (e.t === "고용" ? "고용 지표" : e.t)]).concat((x.er || []).map(e => ["er", e.n])) : [], on = E.length, c = i * cw; op.push(["r", on ? "well" : "tile", c + 2, 0, cw - 4, h, 9]); T(op, wd(d), c + cw / 2, 11 * z, 11 * z, on ? "ink" : "sub", on ? 700 : 500, 1); T(op, String(+d.slice(8)), c + cw / 2, 26 * z, 13 * z, on ? "ink" : "sub", on ? 700 : 500, 1);
      if (on > 1) T(op, "+" + (on - 1), c + cw / 2 + len(String(+d.slice(8)), 13 * z) / 2 + 3, 26 * z, 10 * z, "sub2", 600); E.slice(0, 1).forEach(e => { const s = e[1].length > 5 && len(e[1], 10 * z) > cw - 8 ? [e[1].slice(0, (e[1].length >> 1) + 1), e[1].slice((e[1].length >> 1) + 1)] : [e[1]]; s.forEach((t, k) => T(op, t, c + cw / 2, (42 + k * 12 - (s.length > 1 ? 2 : -3)) * z, 10 * z, e[0] === "ev" ? "cau" : "blue", 700, 1)); }); } return { w, h, ops: op };
  }
  /** 로봇 다섯의 이번 주 — 점선은 나스닥100 */
  function bots(o, w, h, z = 1) {
    const op = [], R = o.bot.rows, lw = 86 * z, pw = 46 * z, all = R.map(r => r.r).concat(o.bot.qqq || 0, 0).filter(ok), hi = Math.max(.3, ...all), lo = Math.min(-.3, ...all), x = v => lw + (w - lw - pw) * (v - lo) / (hi - lo), rh = h / R.length; R.forEach((r, i) => { const y = (i + .5) * rh, a = x(0), b = x(r.r); T(op, r.n, 0, y, 12 * z, "ink", 600); op.push(["r", dir(r.r), Math.min(a, b), y - 5.5 * z, Math.max(1.5, Math.abs(b - a)), 11 * z, 3]); T(op, pct(r.r), w, y, 12 * z, dir(r.r), 700, 2); }); op.push(["l", "faint2", 1, [x(0), 0, x(0), h]]); if (ok(o.bot.qqq)) dash(op, "ink2", 1.2, x(o.bot.qqq), 0, x(o.bot.qqq), h); return { w, h, ops: op, note: ok(o.bot.qqq) ? "점선 나스닥100 " + pct(o.bot.qqq) : "" };
  }
  const API = { brief, bare, bold, pct, dir, md, len, index, mood, slope, slopeMini, bars, barsMini, ixMini, lead2, hop, line, candle, factors, news, ai, aiMini, qline, week, bots }; if (typeof module !== "undefined" && module.exports) module.exports = API; root.BRIEF = API;
})(typeof globalThis !== "undefined" ? globalThis : this);
