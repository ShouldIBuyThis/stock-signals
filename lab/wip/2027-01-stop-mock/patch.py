import json, sys
R="/home/user/stock-signals/"; O=sys.argv[1]+"/"
def rep(s,a,b,n=1):
    assert s.count(a)==n,(s.count(a),a[:90]); return s.replace(a,b)
# ── 모의주문 ──
s=open(R+"paper-ui.js").read()
s=rep(s,"  /* 가격 채우기 — 변동폭","""  /* 매물대(추정) — 최근 60거래일 거래량을 그날 저가~고가에 고르게 나눠 40칸에 쌓는다. 평균의 1.3배 이상이 이어진 구간 가운데 종가 아래에서 가장 가까운 것. 실제 체결 가격별 거래량이 아니다 */
  function shelf(v) {
    if (v.sh !== undefined) return v.sh; const D = v.D.filter(r => r[5] > 0 && r[2] >= r[3]); if (D.length < 40) return (v.sh = null);
    const N = 40, a = Math.min.apply(null, D.map(r => r[3])), b = Math.max.apply(null, D.map(r => r[2])), w = (b - a) / N, f = new Array(N).fill(0); if (!(w > 0)) return (v.sh = null);
    D.forEach(r => { const g = Math.max(r[2] - r[3], w * 1e-3); for (let i = 0; i < N; i++) f[i] += Math.max(0, Math.min(a + w * (i + 1), r[3] + g) - Math.max(a + w * i, r[3])) / g * r[5]; });
    const m = f.reduce((x, y) => x + y, 0) / N * 1.3, Z = []; for (let i = 0; i < N; i++) if (f[i] >= m) { const z = Z[Z.length - 1]; if (z && z[1] === i) z[1] = i + 1; else Z.push([i, i + 1]); }
    const z = Z.filter(q => a + w * q[0] < v.C * (1 - 1e-9)).pop(); return (v.sh = { a, w, f, top: Math.max.apply(null, f), z, lo: z ? a + w * z[0] : null, hi: z ? a + w * z[1] : null });
  }
  /* 가격 채우기 — 변동폭""")
s=rep(s,"""    const st = trig - GAP[v.kd] * a; if""","""    if (mode === "zn") { const z = shelf(v); if (z && z.lo != null && z.lo - .5 * a < buy) { trig = z.lo - .5 * a; w[0] = "매물대 조금 아래"; } else if (v.V.sup1 != null && v.V.sup1 - .5 * a < buy) { trig = v.V.sup1 - .5 * a; w[0] = "20일 지지선 조금 아래"; } }
    const st = trig - GAP[v.kd] * a; if""")
# 차트: 매물대 막대와 손절 폭
s=rep(s,"""V.forEach((r, i) => { const c = r[4] >= r[1] ? "cu" : "cd"; g +=""","""const Z = shelf(v), bq = L.find(l => l.c === "lb") || L.find(l => l.c === "lp"), xq = L.find(l => l.c === "lx"), pw = w - R; if (bq && xq) g += `<rect class="gp" x="1" width="${f(pw - 1)}" y="${f(y(bq.v))}" height="${f(y(xq.v) - y(bq.v))}"/>`;
    if (Z) Z.f.forEach((q, i) => { const p1 = Math.min(hi, Z.a + Z.w * (i + 1)), p0 = Math.max(lo, Z.a + Z.w * i); if (p1 <= p0 || !(q > 0)) return; const l = q / Z.top * pw * .3, on = Z.z && i >= Z.z[0] && i < Z.z[1]; g += `<rect class="vz${on ? " on" : ""}" x="${f(pw - l)}" width="${f(l)}" y="${f(y(p1) + .6)}" height="${f(Math.max(1, y(p0) - y(p1) - 1.2))}" rx="1"/>`; });
    V.forEach((r, i) => { const c = r[4] >= r[1] ? "cu" : "cd"; g +=""")
s=rep(s,""".po-c .cu line{""",""".po-c .gp{fill:var(--po-u);opacity:.07}.po-c .vz{fill:var(--muted);opacity:.2}.po-c .vz.on{fill:#9067D8;opacity:.5}html[data-theme="dark"] .po-c .vz.on{fill:#b79bf0;opacity:.55}
.po-zl{display:flex;flex-wrap:wrap;gap:2px 14px;margin:6px 0 0;font-size:12.5px;color:var(--muted)}.po-zl span{display:inline-flex;align-items:center;gap:6px}.po-zl i{width:14px;height:9px;border-radius:2px;background:#9067D8;opacity:.6}.po-zl i.g{background:var(--po-u);opacity:.18}.po-zl b{color:var(--ink);font-weight:600}
.po-cp{width:100%;margin:12px 0 0;border-collapse:collapse;font-size:13.5px}.po-cp th{padding:6px 0;border-bottom:1px solid var(--line);font-size:12.5px;font-weight:500;color:var(--muted);text-align:right}.po-cp th{white-space:nowrap}.po-cp td{padding:9px 0;border-bottom:1px solid var(--line);text-align:right;white-space:nowrap}.po-cp :is(th,td):first-child{text-align:left}.po-cp td small{display:block;font-size:12px;color:var(--muted);font-weight:400}.po-cp tr.on td{color:var(--cx-ac);font-weight:600}.po-cp tr.on td small{color:var(--muted)}
.po-c .cu line{""")
s=rep(s,"""["lv", "지지·저항"], ["me", "직접"]]""","""["lv", "지지·저항"], ["zn", "매물대"], ["me", "직접"]]""")
s=rep(s,"gp = 26;","gp = Math.max(26, Math.min(31, (H - 50) / Math.max(1, L.length)));")
s=rep(s,"""<div data-po-chart></div>""","""<div data-po-chart></div><div data-po-zl>${zoneHtml(o)}</div>""")
s=rep(s,"""<p class="po-s">감지가에 닿으면 지정가로 팔아요. 급락하면 안 팔릴 수 있어요.</p>""","""<p class="po-s">감지가에 닿으면 지정가로 팔아요. 급락하면 안 팔릴 수 있어요.</p><div data-po-cp>${cmpHtml(o)}</div>""")
s=rep(s,"""  const draw = o => {""","""  function zoneHtml(o) { const v = VW, z = shelf(v); if (!z) return ""; return `<p class="po-zl">${z.lo == null ? `<span>종가 아래에 거래가 몰린 가격대가 없어요</span>` : `<span><i></i>매물대(추정) <b>${$p(v, z.lo)}~${$p(v, z.hi)}</b></span>`}${o.buy && o.trig && !o.bad.trig ? `<span><i class="g"></i>손절 폭 <b>${pc((o.trig / o.buy - 1) * 100)}</b></span>` : ""}</p>`; }
  /* 기준만 바꿔 나란히 — 잃는 돈을 똑같이 맞추면 손절 폭이 넓을수록 살 수 있는 수량이 줄어든다 */
  function cmpHtml(o) {
    const v = VW; if (!o.buy || !v.atr) return ""; const c = o.c, one = s => o.buy * (1 + c[0]) - s * (1 - c[1]), base = o.gx < 0 && o.q ? -o.gx : null, L = [["atr", "변동폭", "1.5배 아래"], ["lv", "지지선", "20일 최저가 아래"], ["zn", "매물대", "거래 몰린 곳 아래(추정)"]].map(m => { const r = fillBy(v, m[0], o.buy); return r && { k: m[0], n: m[1], s: m[0] === "zn" && r.w[0].startsWith("20") ? "매물대 없음 · 지지선 사용" : m[2], t: r.trig, q: base ? Math.floor(base / one(r.stop) + 1e-9) : null }; }).filter(Boolean);
    return `<table class="po-cp"><thead><tr><th>손절 기준</th><th>감지가</th>${base ? "<th>같은 손실이면</th>" : ""}</tr></thead><tbody>${L.map(x => `<tr class="${x.k === F.mode ? "on" : ""}"><td>${x.n}<small>${x.s}</small></td><td>${$p(v, x.t)}<small>${pc((x.t / o.buy - 1) * 100)}</small></td>${base ? `<td>${nf(x.q)}주</td>` : ""}</tr>`).join("")}</tbody></table><p class="po-s">${base ? `손실을 ${v.kr || !v.fx ? $p(v, base) : won(base * v.fx)}으로 똑같이 맞춘 수량이에요. ` : ""}과거 시험에서 세 기준의 성적은 비슷했어요.</p>`;
  }
  const draw = o => {""")
s=rep(s,"""W.querySelector("[data-po-risk]").innerHTML = riskHtml(o);""","""W.querySelector("[data-po-risk]").innerHTML = riskHtml(o); W.querySelector("[data-po-zl]").innerHTML = zoneHtml(o); W.querySelector("[data-po-cp]").innerHTML = cmpHtml(o);""")
open(O+"paper-ui.js","w").write(s)
# ── 주간 브리핑 ──
s=open(R+"weekly-brief.js").read()
s=rep(s,"function candle(b, L, ev, w, h, usd) {","function candle(b, L, ev, w, h, usd, af) {")
s=rep(s,"""const M = ev.filter(e => ok(e.px)).map(""","""const k0 = af ? b.findIndex(r => r[0] > af) : -1, AF = k0 > 0 ? `<rect class="af" x="${f1(x(k0) - cw / 2)}" y="2" width="${f1(cw * (b.length - k0))}" height="${h - 24}" rx="4"/><text class="aft" x="${f1(x(k0) - cw / 2 + 6)}" y="15">${K("손절 이후", "After the stop")}</text>` : ""; const M = ev.filter(e => ok(e.px)).map(""")
s=rep(s,"""Daily candles from buy to sell")}">${q.map(""","""Daily candles from buy to sell")}">${AF}${q.map(""")
s=rep(s,"""      ${candle(t.bars, lines,""","""      ${candle(A ? A.bars : t.bars, lines,""")
s=rep(s,"""e.k[0] === "t" ? "s" : "o" })), w, 158, !t.kr)}""","""e.k[0] === "t" ? "s" : "o" })), w, A ? 188 : 158, !t.kr, A && A.d)}""")
s=rep(s,"""    return `<h4 class="wr-h4">${K("모의주문 연구 사례\"""","""    const A = (on === "stop" || on === "miss") && t.after, ab = A ? `<div class="wb-af"><p><b>손절 이후</b><span>${A.back ? `${A.back}거래일째에 산 값을 되찾았어요` : A.n >= 20 ? "20거래일 안에 산 값을 되찾지 못했어요" : "아직 산 값을 되찾지 못했어요"}</span></p><ul>${[1, 3, 5, 10, 20].map(n => `<li><small>${n}거래일</small><b>${ok(A.r[n]) ? pct(A.r[n]) : `<i>${n - A.n}일 남음</i>`}</b></li>`).join("")}</ul><p class="wr-t">손절가와 비교한 종가예요. 최근 석 달 손절 ${A.all.n}건 가운데 20거래일 뒤 손절가보다 높았던 것은 ${A.all.up}%예요.</p></div>` : "";
    return `<h4 class="wr-h4">${K("모의주문 연구 사례\"""")
s=rep(s,"""<b>—</b></li>` : ""}</ol></div>""","""<b>—</b></li>` : ""}</ol>${ab}</div>""")
s=rep(s,""".wb-ev{list-style:none;""",""".wb-k .af{fill:var(--w3);opacity:.13}.wb-k text.aft{font-size:11.5px}.wb-af{margin-top:10px;padding-top:12px;border-top:1px solid var(--wd)}.wb-af p{margin:0}.wb-af>p:first-child{display:flex;justify-content:space-between;gap:10px;align-items:baseline;font-size:14px}.wb-af>p:first-child span{font-size:13px;color:var(--w2)}.wb-af ul{display:grid;grid-template-columns:repeat(5,minmax(0,1fr));margin:10px 0 8px;padding:0;list-style:none;font-variant-numeric:tabular-nums}.wb-af li{min-width:0;padding:0 2px 0 8px}.wb-af li+li{border-left:1px solid var(--wd)}.wb-af li:first-child{padding-left:0}.wb-af li small{display:block;font-size:12px;color:var(--w2);letter-spacing:-.04em;white-space:nowrap}.wb-af li b{font-size:15px;letter-spacing:-.03em;white-space:nowrap}@media (max-width:374px){.wb-af ul{grid-template-columns:repeat(4,minmax(0,1fr)) max-content}.wb-af li{padding:0 0 0 5px}.wb-af li small{font-size:11.5px}.wb-af li b{font-size:13.5px}.wb-af li b i{font-size:11.5px}}.wb-af li b i{font-style:normal;font-size:12.5px;font-weight:500;color:var(--w2)}.wb-ev{list-style:none;""")
open(O+"weekly-brief.js","w").write(s)
# ── 브리핑 자료에 '손절 이후' 붙이기(저장된 일봉으로만 계산) ──
d=json.load(open(R+"backtest/weekly/wr-2027-01-02.json")); S={x["ticker"]:x for x in json.load(open(R+"signals.json"))["stocks"]} if "stocks" in json.load(open(R+"signals.json")) else None
if S is None:
    r=json.load(open(R+"signals.json")); S={x["ticker"]:x for m in r.values() if isinstance(m,list) for x in m if isinstance(x,dict) and "ticker" in x}
X=json.load(open("$SP/xs/after.json")); N=[x for x in X if x["r20"] is not None]
t=d["brief"]["lab"]["cases"]["stop"]; B=S[t["t"]]["ohlc60"]; e=next(q for q in t["ev"] if q["k"]=="stop"); z=[r for r in B if r[0]>e["d"]]
r={n:(z[n-1][4]/e["px"]-1)*100 if len(z)>=n else None for n in (1,3,5,10,20)}; bk=next((i+1 for i,q in enumerate(z) if q[4]>=t["bp"]),None)
b0=t["bars"][0][0]; t["after"]={"d":e["d"],"bars":[q[:5] for q in B if q[0]>=b0],"r":r,"n":len(z),"back":bk,"all":{"n":len(N),"up":round(sum(x["r20"]>0 for x in N)/len(N)*100)}}
m=next(x for x in X if x["t"]==t["t"] and x["s"]==t["s"]); print(t["t"],r,bk,t["after"]["all"],"| 전수 분석 값",{k:m[k] for k in("r1","r3","r5","r10","r20","back")})
json.dump(d,open(O+"wr-2027-01-02.json","w"),ensure_ascii=False)
