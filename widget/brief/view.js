/* 주간 브리핑 위젯의 배치 — core.js의 글과 그림을 카드로 묶는다. 갤럭시와 아이폰이 같은 목록을 그린다.
   카드 = {h 제목, n 제목 옆 작은 글, x 제목 카드(파란 머리), b [칸…]}. 칸의 종류(k):
   g 그림 · t 문단(l 이름표) · s 볼 것 · p 한 줄 이름과 수 · u 작은 회색 글 · i 이름표 달린 한 줄 · d 가는 줄 · w 두 칸 나란히 · v 빈 틈 */
(function (root) {
  "use strict";
  const C = typeof module !== "undefined" && module.exports ? require("./core.js") : root.BRIEF, N = [["us", "미국"], ["kr", "한국"]];
  /** 색 이름 → 라이트·다크 */
  const PAL = { light: { box: "#E9EFF8", tile: "#FFFFFF", well: "#F1F5FB", ink: "#191F28", ink2: "#434E5C", sub: "#6B7684", sub2: "#434E5C", faint: "#8B95A3", faint2: "#B9C3D0", line: "#E3E9F1", track: "#E4E9F1", up: "#E5484D", dn: "#2F6FED", flat: "#A9B4C2", pos: "#1B7F55", cau: "#C9502F", posbg: "#E4F4EC", caubg: "#FCEBE5", blue: "#3565B0" },
    dark: { box: "#111823", tile: "#1F2937", well: "#273347", ink: "#F4F7FB", ink2: "#CBD3E0", sub: "#A3ADBE", sub2: "#CBD3E0", faint: "#8492A6", faint2: "#566378", line: "#33415A", track: "#35425A", up: "#FF7A7A", dn: "#7FAAFF", flat: "#64748B", pos: "#5CCB98", cau: "#F59A82", posbg: "#1F3D35", caubg: "#45302F", blue: "#A9D4FF" } };
  const t = (s, l, o) => s ? Object.assign({ k: "t", s, l }, o) : null, s = (x, o) => x ? Object.assign({ k: "s", s: x }, o) : null, u = (x, c, o) => Object.assign({ k: "u", s: x, c }, o), p = (n, v, c, o) => Object.assign({ k: "p", n, v, c }, o), d = h => ({ k: "d", h: h || 21 }), gap = h => ({ k: "v", h });
  /** 그림: f(높이) → 점·선 목록. lo~hi 사이에서 높이를 바꿀 수 있다 */
  const g = (f, h, lo, hi) => ({ k: "g", f, h, lo: lo || h, hi: hi || h });
  const two = (a, b, q) => ({ k: "w", a: a.filter(Boolean), b: b.filter(Boolean), q }), card = (h, n, b, o) => Object.assign({ h, n, b: b.filter(Boolean) }, o);
  /** 이유 보도가 있는 종목을 먼저 */
  const rep = L => L.find(x => (x.k === "said" || x.k === "near") && x.why) || L[0], span = o => C.md(o.from) + "~" + C.md(o.to);
  const why = x => u(x.why ? (x.k === "near" ? "가능한 해석 · " : "언론 · ") + "**" + x.why + "**" : "뚜렷한 이유 확인 안 됨", "ink2", { one: 1 });
  const word = o => o.ai.sig ? "정식 픽 있음" : "정식 픽 없음", short = x => x.replace(/^(연준의|미국의 대중|국제) ?/, "");
  const lead = o => N.map(([k]) => k).sort((a, b) => { const j = k => { const r = o.th[k].lead; return (r.pk || r.rk) - r.rk; }; return j(b) - j(a); })[0];

  /** 전체 — 갤럭시에서 밀어 보는 카드들. w = 카드 안쪽 폭 */
  function all(o, w) {
    const T = o.t, half = (w - 12) / 2, K = {};
    K.ix = card("이번 주 지수", "점선 = 지난주 종가 · 흐린 요일 = 휴장", [g(h => C.index(o, w, h), 164), t(T.wide), s(T.ixSee)]);
    K.mood = card("시장 심리", "○ 지난주 → ● 이번 주", [g(h => C.mood(o, w, h, 1.15), 74), t(T.mood[0]), s(T.moodSee)]);
    N.forEach(([k, n]) => {
      const R = T["rot_" + k], z = o.th[k], dot = C.bars(o, k, w, 252).note, L = x => [p(x.n, C.pct(x.r), C.dir(x.r)), x.line && g(h => C.line(x, half, h), 88)];
      K["rot_" + k] = card(n + " 테마 순환매", "지난주 → 이번 주 순위", [g(h => C.slope(o, k, w, h), k === "us" ? 200 : 212), t([R.why, R.mean].filter(Boolean).join(" ")), t([R.flow, R.move].filter(Boolean).join(" ")), s(R.see)]);
      K["bar_" + k] = card(n + " 강한 테마 · 약한 테마", dot, [g(h => C.bars(o, k, w, h), 252), d(), two(L(z.up[0]), L(z.dn[0]), 12), u(`최근 20거래일 · 회색 = ${k === "us" ? "S&P500" : "KODEX 200"} · 옅은 칸 = 이번 주`), t(T["bar_" + k]), s(T["barSee_" + k])]);
    });
    const st = (x, lab) => x ? [u(lab), p(x.n, C.pct(x.r), C.dir(x.r)), g(h => C.candle(x, o.from, half, h), 104), why(x)] : [u(lab), u("자료 없음")], a = o.th.us, b = o.th.kr, say = x => x && x.one ? t(`**${x.n}** · ${x.one}`) : null;
    K.stock = card("대표 종목", "최근 20거래일 일봉", [two(st(rep(a.su), "미국 강세"), st(rep(a.sd), "미국 약세"), 12), d(), two(st(rep(b.su), "한국 강세"), st(rep(b.sd), "한국 약세"), 12), say(rep(a.su)), say(rep(a.sd)), s(T.stSee_us)]);
    const li = L => L.map(x => ({ k: "i", l: x[0], s: x[1] }));
    K.fac = card("긍정 요인 · 주의 요인", "오른 종목 = S&P500 기준", [g(h => C.factors(o, w, h), 190)].concat(o.news.length ? [d(), u("평소보다 늘어난 뉴스 · 점선 = 평소"), gap(4), g(h => C.news(o, w, h), 24 * o.news.length)] : [], T.good.length || T.bad.length ? [d()] : [], T.good.length ? [p("긍정", "", "pos", { nc: "pos" })].concat(li(T.good)) : [], T.bad.length ? [gap(7), p("주의", "", "cau", { nc: "cau" })].concat(li(T.bad)) : [], [s([T.opSee, T.opMean].filter(Boolean).join(" "))]));
    K.ai = card("AI 관찰 테마", word(o), [g(h => C.ai(o, w, h), 220), t(T.ai.join(" ")), s(T.aiSee)]);
    K.next = card("다음 주", C.md(o.next.a) + "~" + C.md(o.next.b), [g(h => C.week(o, w, h), 66)].concat(o.next.q ? [gap(11), u("나스닥100(QQQ) · 회색 = 20일 평균"), gap(3), g(h => C.qline(o, w, h), 120)] : [], [t(o.next.good, "좋은 쪽", { lc: "pos" }), t(o.next.bad, "나쁜 쪽", { lc: "cau" }), T.watch && s("**" + T.watch.h + "**")]));
    if (o.bot.rows.length) K.bot = card("로봇 모의매매", C.bots(o, w, 150).note, [g(h => C.bots(o, w, h), 30 * o.bot.rows.length), t(T.bot.join(" ")), s((T.audit ? "**" + T.audit + "** · " : "") + (T.botSee || ""))]);
    return K;
  }
  const top = (o, r, h, x, y) => ({ x: 1, l: "지금이니? 주간 브리핑" + (y || ""), r: r || span(o), h, p: x });
  /** 대형에 들어가는 두 카드: 지수 · 테마 순위 이동 */
  const ixCard = (o, w, h, lo, hi) => card("", "", [g(q => C.index(o, w, q), h, lo, hi)]);
  const mini = (o, w, f, h, lo, hi, n) => two([g(q => C[f](o, "us", (w - 18) / 2, q, 1, "미국 " + n), h, lo, hi)], [g(q => C[f](o, "kr", (w - 18) / 2, q, 1, "한국 " + n), h, lo, hi)], 18);
  const watch = (o, l) => o.t.watch ? t("**" + o.t.watch.h + "**", l || "볼 것", { lc: "ink", one: 1 }) : null;
  const big = (o, w) => [Object.assign(top(o, "", o.title, o.t.causes.slice(0, 2).map(x => "**" + x + "**").join(" · ") || o.t.sub), { one: 1 }), ixCard(o, w, 98, 92, 132), card("", "", [mini(o, w, "slopeMini", 70, 66, 92, "테마 순위 이동")].concat(N.map(([k, n]) => t(o.t["rot_" + k].why, n, { one: 1 })), [watch(o)]))];

  /** 세로로 긴 아이폰 위젯 세 장. drop이 큰 카드부터 자리가 모자랄 때 뺀다 */
  function page(o, n, w) {
    const T = o.t, U = o.th.us, R = o.th.kr, c = (w - 18) / 2;
    if (n === 2) {
      const ln = x => x.line ? [p(x.n + " 20일", "", "", { z: 12 }), g(h => C.line(x, c, h), 32, 26, 46)] : [], st = x => x ? [p(x.n, C.pct(x.r), C.dir(x.r), { z: 12.5 }), g(h => C.candle(x, o.from, c, h), 36, 30, 52), why(x)] : [u("자료 없음")];
      return [top(o, "2 / 3", "", "", " · 테마와 종목"), card("", "", [mini(o, w, "barsMini", 156, 154, 176, "강세·약세 TOP 3"), gap(6), two(ln(U.up[0]), ln(R.up[0]), 18)]),
        card("", "", [two(st(rep(U.su)), st(rep(R.su)), 18), gap(5), two(st(rep(U.sd)), st(rep(R.sd)), 18)], { drop: 1 }), card("", "", [t(T.bar_us), t(T.barSee_us, "볼 것", { lc: "ink" })], { drop: 2 })];
    }
    if (n === 3) {
      const li = (L, a, k) => [p(a, "", "", { nc: k, z: 12 })].concat(L.length ? L.slice(0, 3).map(x => u(x[2] || x[1], "ink", { z: 12.5, one: 1 })) : [u("뚜렷한 것 없음")]);
      return [top(o, "3 / 3", "", "", " · 긍정·주의와 다음 주"), card("", "", [g(h => C.factors(o, w, h), 113, 104, 136), gap(7), two(li(T.good, "긍정 요인", "pos"), li(T.bad, "주의 요인", "cau"), 18)]),
        card("", "", [two([p("AI 관찰 테마", word(o).replace(" 있음", ""), "sub", { vz: 11.5 }), gap(3), g(h => C.aiMini(o, c, h), 92, 82, 112)], [p("로봇", T.audit ? T.audit.includes("이상 없음") ? "이상 없음" : "확인 필요" : "", "sub", { vz: 11.5 }), gap(3), g(h => C.bots(o, c, h, .88), 92, 82, 112)], 18)], { drop: 2 }),
        card("", "", [g(h => C.week(o, w, h), 61, 61, 72), t(T.watch && T.watch.s), t(T.ixSee, "볼 것", { lc: "ink" })], { drop: 1 })];
    }
    return [top(o, "", o.title, T.lead[0] || T.sub), card("", "", [g(h => C.index(o, w, h), 112, 100, 146), d(15), g(h => C.mood(o, w, h), 62, 62, 66)]),
      card("", "", [mini(o, w, "slopeMini", 80, 70, 104, "테마 순위 이동")].concat(N.map(([k, n]) => t(T["rot_" + k].all, n)))), card("", "", [watch(o, "다음 주 볼 것")], { drop: 1 })];
  }
  /** 중형 그림 한 장: 왼쪽 지수 셋, 오른쪽 주도 테마 둘 */
  function mid(o, w, h) {
    const a = C.ixMini(o, 134, h), x = 134 + 29, b = C.lead2(o, w - x, h), ops = a.ops.concat([["l", "line", 1, [134 + 14.5, 2, 134 + 14.5, h - 2]]], b.ops.map(q => move(q, x, 0))); return { w, h, ops };
  }
  const move = (q, x, y) => { q = q.slice(); const P = v => v.map((n, i) => n + (i % 2 ? y : x)); if (q[0] === "t") { q[3] += x; q[4] += y; } else if (q[0] === "c" || q[0] === "r") { q[2] += x; q[3] += y; } else q[3] = P(q[3]); return q; };
  const medium = (o, w, h) => [{ x: 1, l: "", r: "주간 " + span(o), h: o.title, p: o.t.causes.slice(0, 2).map(short).join(" · ") || o.t.sub, one: 1 }, card("", "", [g(q => mid(o, w, q), h, 70, 200)])];
  const small = (o, w, h) => { const k = lead(o); return [{ x: 1, l: "주간 브리핑", r: span(o), h: o.title, one: 1 }, card("", "", [g(q => C.hop(o, k, w, q, 1, k === "us" ? "미국" : "한국"), h, 70, 190)])]; };

  /** 그림을 정해진 높이로 그려 넣는다(갤럭시: 그대로 저장) */
  const R1 = v => Math.round(v * 100) / 100, slim = ops => ops.map(q => q.map(v => typeof v === "number" ? R1(v) : Array.isArray(v) ? v.map(R1) : v));
  const set = b => b.k === "g" ? { k: "g", g: (c => ({ w: c.w, h: c.h, ops: slim(c.ops) }))(b.f(b.h)) } : b.k === "w" ? { k: "w", a: b.a.map(set), b: b.b.map(set), q: b.q } : b, done = L => L.map(c => c.b ? Object.assign({}, c, { b: c.b.map(set) }) : c);
  /** 갤럭시에 넘기는 전부. one = 한 줄로 밀어 보기, big = 대형에서 먼저 보이는 카드, duo = 펼친 화면 두 줄 */
  function galaxy(o) {
    const w = 312, K = all(o, w), L = k => k.map(x => K[x]).filter(Boolean), H = top(o, "", o.title, o.t.lead.join(" ") || o.t.sub);
    const cards = { hero: H, big: big(o, w) }; for (const k in K) cards[k] = K[k];
    const out = { v: 1, pal: PAL, id: o.id, title: o.title, asof: o.asof, c: {}, one: ["ix", "mood", "rot_us", "rot_kr", "bar_us", "bar_kr", "stock", "fac", "ai", "next", "bot"].filter(k => K[k]), rest: ["mood", "bar_us", "bar_kr", "stock", "fac", "ai", "next", "bot"].filter(k => K[k]), duo: [["ix", "rot_us", "bar_us", "fac", "next"], ["mood", "rot_kr", "bar_kr", "stock", "ai", "bot"]].map(a => a.filter(k => K[k])) };
    out.c.hero = H; L(Object.keys(K)); for (const k in K) out.c[k] = done([K[k]])[0]; out.big = done(big(o, w));
    out.med = [84, 104, 126, 150].map(h => done(medium(o, 326, h))); out.sm = [80, 98, 118].map(h => done(small(o, 134, h))); return out;
  }
  const API = { PAL, all, big, page, medium, small, galaxy, span, rep }; if (typeof module !== "undefined" && module.exports) module.exports = API; root.BVIEW = API;
})(typeof globalThis !== "undefined" ? globalThis : this);
