/* universe-ui.js — 종목군 재검증(2027-01-02). 도움말 '기술적 신호 · 개별주 적중률'을 펼치거나 '과거 적중률 낮음' 표시를 누를 때만 받는다.
   · 숫자는 전부 tools/universe-check.js가 만든 자료에서 읽는다(backtest/universe-check.json · universe/index.json). 여기서 다시 계산하지 않는다.
   · 9월 3일에 고정한 기록(universe/fixed.json = ticker-record.json 요약)은 그대로 두고 나란히 보여 준다. 기간과 종목이 달라서 바로 빼 보지 않는다.
   · '과거 적중률 낮음' · '제외 후보'는 이름표일 뿐이다. 신호 · 순위 · 검색 · 로봇 규칙은 하나도 바꾸지 않는다.
   · 기준: docs/2027-01-02-종목군-재검증-기준.md(결과를 보기 전에 고정) */
(function () {
  if (window.UC) return;
  const EN = () => window.__LANG === "en", K = (ko, en) => (EN() ? en : ko), E = s => String(s == null ? "" : s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const has = v => v != null && isFinite(v), r1 = v => (Math.round(v * 10) / 10).toFixed(1), pc = v => (has(v) ? r1(v) + "%" : "–"), sg = v => (v > 0 ? "+" : v < 0 ? "−" : "") + r1(Math.abs(v)), sp = v => (has(v) ? sg(v) + "%" : "–"), nf = n => Number(n || 0).toLocaleString("ko-KR");
  const md = d => String(d || "").slice(5, 10).replace(/^0?(\d+)-0?(\d+)$/, "$1/$2"), ymd = d => String(d || "").slice(0, 10).replace(/-/g, ".");
  const SG = ["strong", "multi", "strict", "gold", "cross"], NM = { strong: ["매수신호", "Buy"], multi: ["정밀신호", "Precise"], strict: ["기회신호", "Opportunity"], gold: ["황금신호", "Golden"], cross: ["교차신호", "Crossed"], base: ["평소", "Any day"] }, CO = { strong: "--sg-buy", multi: "--sg-pre", strict: "--sg-opp", gold: "--sg-gold", cross: "--oe-text-tertiary" };
  const GP = { blue: ["우량주", "Large, steady"], grow: ["성장주", "Large, growing"], small: ["중소형주", "Small & mid"], hv: ["고변동성", "High volatility"], etf: ["일반 ETF", "ETF"], lev: ["레버리지 ETF", "Leveraged ETF"] };
  const RG = { strong: ["강세장", "Strong"], neutral: ["중립장", "Neutral"], caution: ["주의장", "Caution"], weak: ["약세장", "Weak"] };
  const HZ = [1, 3, 5, 10, 20], nm = k => K(NM[k][0], NM[k][1]), grade = n => (n >= 50 ? "" : n >= 30 ? K(" · 방향만", " · direction only") : n >= 15 ? K(" · 참고", " · reference") : K(" · 표본 부족", " · few cases"));
  const S = { m: "hit", h: 5, by: "grp", sg: "strong" };
  let D = null, F = null, I = null, P = null, err = false;
  const at = (x, c) => (x ? x[D.cols.indexOf(c)] : null), cell = (o, k, h) => (o && o.s[k] ? o.s[k][h] : null);

  async function get(f) {
    for (const u of ["https://raw.githubusercontent.com/ShouldIBuyThis/stock-signals/main/backtest/", "backtest/"]) {
      const c = new AbortController(), t = setTimeout(() => c.abort(), 12000);
      try { const q = await fetch(u + f, { signal: c.signal }); if (q.ok) { const j = await q.json(); clearTimeout(t); return j; } } catch (e) { /* 다음 주소 */ }
      clearTimeout(t);
    }
    return null;
  }
  const load = () => P || (P = Promise.all([get("universe-check.json"), get("universe/fixed.json"), get("universe/index.json")]).then(([a, b, c]) => { if (a && a.v === 1 && a.sets && a.t) { D = a; F = b; I = Array.isArray(c) ? c : []; } else { err = true; P = null; } }));

  const CSS = `
.uc{margin:26px 0 0;padding:22px 0 0;border-top:1px solid var(--oe-divider);min-width:0}
.uc h4{margin:0;font-size:16px;font-weight:650;line-height:1.45;color:var(--oe-text-primary)}
.uc .m{margin:3px 0 0;font-size:12.5px;line-height:1.5;color:var(--oe-text-secondary)}
.uc .q{margin:12px 0 0;font-size:14px;line-height:1.65;color:var(--oe-text-primary)}.uc .q b{font-weight:650}
.uc-w{margin:8px 0 0;gap:5px}.uc-w li{padding-left:0;font-size:13px;line-height:1.6}.uc-w li::before{display:none}
.uc h5{margin:24px 0 0;font-size:14px;font-weight:650;line-height:1.45;color:var(--oe-text-primary)}
.uc-sgs{display:flex;flex-wrap:wrap;gap:8px;margin:10px 0 0}
.uc-sg{display:flex;flex:1 1 auto;background:var(--oe-surface);border-radius:10px;padding:3px;min-width:0}
.uc-sg button{flex:1 1 auto;min-height:36px;min-width:0;border:0;border-radius:8px;background:none;color:var(--oe-text-secondary);font-size:13px;font-weight:500;padding:0 9px;cursor:pointer;white-space:nowrap}
.uc-sg button[aria-pressed=true]{background:var(--oe-bg);color:var(--oe-text-primary);font-weight:650;box-shadow:0 1px 3px rgba(20,30,50,.12)}
html[data-theme="dark"] .uc-sg button[aria-pressed=true]{background:rgba(255,255,255,.14);box-shadow:none}
.uc-lg{display:flex;flex-wrap:wrap;gap:4px 14px;margin:12px 0 0;font-size:12px;color:var(--oe-text-secondary)}
.uc-lg span{display:flex;align-items:center;gap:5px}.uc-lg i{width:10px;height:10px;border-radius:50%;background:var(--ep-n)}.uc-lg .o{background:var(--oe-bg);border:2px solid var(--oe-text-tertiary);box-sizing:border-box}.uc-lg .b{width:0;height:12px;border-radius:0;background:none;border-left:1.5px dashed var(--oe-text-primary)}
.uc-r{padding:11px 0 10px;border-bottom:1px solid var(--oe-divider)}.uc-r:last-child{border-bottom:0}
.uc-r .t{display:flex;align-items:baseline;justify-content:space-between;gap:4px 10px;flex-wrap:wrap;font-size:14px;line-height:1.4}
.uc-r .t>b{font-weight:600;display:inline-flex;align-items:center;gap:6px}.uc-r .t>b i{width:8px;height:8px;border-radius:3px;background:var(--c)}.uc-r .t>b small{font-size:12px;font-weight:400;color:var(--oe-text-secondary)}
.uc-r .v{font-size:14px;color:var(--oe-text-secondary);font-variant-numeric:tabular-nums;white-space:nowrap}.uc-r .v b{font-size:16px;font-weight:700;color:var(--oe-text-primary)}
.uc-r .k{position:relative;height:16px;margin:7px 7px 5px}.uc-r .k::before{content:"";position:absolute;left:-7px;right:-7px;top:6px;height:4px;border-radius:2px;background:var(--oe-surface)}html[data-theme="dark"] .uc-r .k::before{background:rgba(255,255,255,.1)}
.uc-r .k s{position:absolute;top:7px;height:2px;background:var(--ep-n);opacity:.45}.uc-r .k i{position:absolute;top:2px;width:12px;height:12px;margin-left:-6px;border-radius:50%;background:var(--ep-n);box-shadow:0 0 0 2px var(--oe-bg)}
.uc-r .k i.o{background:var(--oe-bg);border:2px solid var(--oe-text-tertiary);box-sizing:border-box}.uc-r .k u{position:absolute;top:-1px;bottom:-1px;border-left:1.5px dashed var(--oe-text-primary)}
.uc-r>small{display:block;font-size:12px;line-height:1.5;color:var(--oe-text-secondary);font-variant-numeric:tabular-nums}
.uc-tl{display:block;width:100%;max-width:460px;height:auto;margin:8px 0 0;overflow:visible}.uc-tl text{font-size:11.5px;fill:var(--oe-text-secondary);font-variant-numeric:tabular-nums}.uc-tl .n{fill:var(--oe-text-primary);font-weight:650}
.uc-cp{display:grid;grid-template-columns:1fr 1fr;gap:10px;margin:12px 0 0}.uc-cp>div{background:var(--oe-surface);border-radius:14px;padding:13px 14px;min-width:0}html[data-theme="dark"] .uc-cp>div{background:rgba(255,255,255,.06)}
.uc-cp h6{margin:0;font-size:13px;font-weight:650;color:var(--oe-text-primary)}.uc-cp .n{display:block;margin:5px 0 3px;font-size:22px;font-weight:700;line-height:1.25;letter-spacing:-.03em}.uc-cp dl{margin:0;display:grid;gap:1px;font-size:12px;line-height:1.55;color:var(--oe-text-secondary)}.uc-cp dl div{display:flex;gap:6px;flex-wrap:wrap}.uc-cp dt{flex:none}.uc-cp dd{margin:0;color:var(--oe-text-primary)}
.uc-ct{display:grid;grid-template-columns:repeat(4,1fr);gap:8px;margin:4px 0 0}.uc-ct div{background:var(--oe-surface);border-radius:12px;padding:10px 6px;text-align:center;min-width:0}html[data-theme="dark"] .uc-ct div{background:rgba(255,255,255,.06)}.uc-ct b{display:block;font-size:20px;font-weight:700;line-height:1.3}.uc-ct span{font-size:12px;line-height:1.35;color:var(--oe-text-secondary);display:block}
.uc-l{list-style:none;margin:4px 0 0;padding:0}.uc-l li{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:0 10px;align-items:baseline;padding:9px 0;border-bottom:1px solid var(--oe-divider)}.uc-l li:last-child{border-bottom:0}.uc-l b{font-size:14px;font-weight:600}.uc-l b small{font-size:12px;font-weight:400;color:var(--oe-text-secondary);margin-left:6px}.uc-l em{font-style:normal;font-size:15px;font-weight:700;font-variant-numeric:tabular-nums}.uc-l span{grid-column:1/-1;font-size:12px;line-height:1.5;color:var(--oe-text-secondary);font-variant-numeric:tabular-nums}
@media(max-width:360px){.uc-cp{grid-template-columns:1fr}.uc-sg button{padding:0 6px}}`;
  const css = () => { if (document.getElementById("ucCss")) return; const s = document.createElement("style"); s.id = "ucCss"; s.textContent = CSS; document.head.appendChild(s); };

  const seg = (k, a) => `<div class="uc-sg" role="group">${a.map(([v, t]) => `<button type="button" data-ucs="${k}:${v}" aria-pressed="${String(S[k]) === String(v)}">${t}</button>`).join("")}</div>`;
  const dom = (v, m) => { const a = v.filter(has), z = m === "hit" ? 5 : m === "mdd" ? 10 : 2; let lo = Math.floor(Math.min(...a) / z) * z, hi = Math.ceil(Math.max(...a) / z) * z; if (m === "mdd") hi = 0; if (hi <= lo) hi = lo + z; return v0 => Math.max(0, Math.min(100, (v0 - lo) / (hi - lo) * 100)); };
  const val = (o, k, m, h) => (m === "mdd" ? (o.c && o.c[k] ? o.c[k].mdd : null) : at(cell(o, k, h), m === "hit" ? "hit" : "net")), fm = (v, m) => (m === "hit" ? pc(v) : sp(v));

  /* ① 종목이 늘기 전(기존)과 지금(전체) — 신호 다섯 가지 */
  function cmpHtml() {
    const o = D.sets.old, a = D.sets.all, m = S.m, h = S.h, all = SG.flatMap(k => [val(o, k, m, h), val(a, k, m, h)]).concat([val(a, "base", m, h)]), x = dom(all, m), b = val(a, "base", m, h);
    return SG.map(k => { const p = val(o, k, m, h), q = val(a, k, m, h); if (!has(p) || !has(q)) return ""; const l = x(p), r = x(q);
      return `<div class="uc-r" data-k="${k}"><div class="t"><b style="--c:var(${CO[k]})"><i></i>${nm(k)}</b><span class="v">${fm(p, m)} → <b>${fm(q, m)}</b></span></div><div class="k" aria-hidden="true"><u style="left:${x(b)}%"></u><s style="left:${Math.min(l, r)}%;width:${Math.abs(l - r)}%"></s><i class="o" style="left:${l}%"></i><i style="left:${r}%"></i></div><small>${K("표본", "Cases")} ${nf(at(cell(o, k, m === "mdd" ? 5 : h), "n"))} → ${nf(at(cell(a, k, m === "mdd" ? 5 : h), "n"))}${K("건", "")}</small></div>`; }).join("");
  }
  const legend = () => `<div class="uc-lg"><span><i class="o"></i>${K(`기존 ${D.n.old}종목`, `Original ${D.n.old}`)}</span><span><i></i>${K(`지금 ${D.tickers}종목`, `Now ${D.tickers}`)}</span><span><i class="b"></i>${K("평소", "Any day")} ${fm(val(D.sets.all, "base", S.m, S.h), S.m)}</span></div>`;

  /* ② 나눠 보기 — 종목군 · 시장 국면 · 보유 기간 */
  function byHtml() {
    const k = S.sg, h = S.h, rows = S.by === "grp" ? Object.keys(GP).map(g => [K(GP[g][0], GP[g][1]), D.by[g], h, D.by[g] && D.by[g].n + K("종목", "")]) : S.by === "reg" ? Object.keys(RG).map(g => [K(RG[g][0], RG[g][1]), D.reg[g], h, ""]) : HZ.map(z => [K(z + "거래일 뒤", z + " days later"), D.sets.all, z, ""]);
    const L = rows.map(([t, o, z, n]) => ({ t, n, c: cell(o, k, z), b: cell(o, "base", z), mdd: S.by === "grp" && o.c && o.c[k] ? o.c[k].mdd : null })).filter(x => x.c && has(at(x.c, "hit"))), x = dom(L.flatMap(q => [at(q.c, "hit"), at(q.b, "hit")]), "hit");
    const ex = L.filter(q => at(q.c, "n") >= 30).map(q => [q.t, at(q.c, "hit") - at(q.b, "hit")]).sort((p, q) => q[1] - p[1]), a = ex[0], z = ex[ex.length - 1];
    return `${a && z && a !== z ? `<p class="q">${K(`평소보다 가장 앞선 곳은 <b>${a[0]} ${sg(a[1])}%p</b>, 가장 뒤처진 곳은 <b>${z[0]} ${sg(z[1])}%p</b>예요.`, `Furthest ahead of any day: <b>${a[0]} ${sg(a[1])} pts</b>. Furthest behind: <b>${z[0]} ${sg(z[1])} pts</b>.`)}</p>` : ""}
      ${L.map(q => `<div class="uc-r"><div class="t"><b>${q.t}${q.n ? `<small>${q.n}</small>` : ""}</b><span class="v"><b>${pc(at(q.c, "hit"))}</b></span></div><div class="k" aria-hidden="true"><u style="left:${x(at(q.b, "hit"))}%"></u><i style="left:${x(at(q.c, "hit"))}%"></i></div><small>${K("평소", "Any day")} ${pc(at(q.b, "hit"))} · ${K("비용 뺀 평균", "avg after costs")} ${sp(at(q.c, "net"))} · ${K("손익비", "win/loss size")} ${at(q.c, "pl") == null ? "–" : at(q.c, "pl").toFixed(2)}${q.mdd == null ? "" : ` · ${K("최대 낙폭", "max drawdown")} ${sp(q.mdd)}`} · ${nf(at(q.c, "n"))}${K("건", " cases")}${grade(at(q.c, "n"))}</small></div>`).join("")}`;
  }

  /* ③ 검증할 때마다 남긴 기록 — 종목 수가 늘어난 주가 보이게 */
  function tlHtml() {
    const A = ((F && F.hist) || []).map(r => ({ d: r.made, n: r.tickers, s: r.s.strong[3] && r.s.strong[3][1], b: r.s.base[3] && r.s.base[3][1] })).concat((I || []).map(r => ({ d: r.id, n: r.tickers, s: r.s.strong[3] && r.s.strong[3][1], b: r.s.base[3] && r.s.base[3][1] }))).filter(r => has(r.s) && has(r.b)).slice(-8);
    if (A.length < 3) return "";
    const W = 340, H = 168, x = i => 18 + i * (W - 36) / (A.length - 1), lo = Math.floor(Math.min(...A.map(r => r.b)) / 5) * 5 - 2, hi = Math.ceil(Math.max(...A.map(r => r.s)) / 5) * 5 + 2, y = v => 18 + (hi - v) / (hi - lo) * (H - 62), path = k => A.map((r, i) => (i ? "L" : "M") + x(i).toFixed(1) + " " + y(r[k]).toFixed(1)).join("");
    const jump = A.reduce((m, r, i) => (i && r.n - A[i - 1].n > (m ? m.up : 9) ? { i, up: r.n - A[i - 1].n } : m), null);
    return `<h5>${K("검증할 때마다 기록한 적중률", "Hit rate recorded at each check")}</h5><p class="m">${K("매수신호가 뜨고 3거래일 뒤 · 아래 숫자는 그때의 종목 수", "Buy signal, 3 days later · numbers below are the stocks covered")}</p>
      <svg class="uc-tl" viewBox="0 0 ${W} ${H}" role="img" aria-label="${E(A.map(r => `${md(r.d)} ${r.n} ${r1(r.s)}%`).join(", "))}">${jump ? `<rect x="${(x(jump.i - 1) + x(jump.i)) / 2 - 1}" y="6" width="1.5" height="${H - 46}" fill="var(--oe-divider)"></rect>` : ""}
      <path d="${path("b")}" fill="none" stroke="var(--oe-text-tertiary)" stroke-width="1.5" stroke-dasharray="4 3"></path><path d="${path("s")}" fill="none" stroke="var(--ep-n)" stroke-width="2"></path>
      ${A.map((r, i) => `<circle cx="${x(i)}" cy="${y(r.s)}" r="4" fill="var(--ep-n)" stroke="var(--oe-bg)" stroke-width="2"></circle><text class="n" x="${x(i)}" y="${y(r.s) - 9}" text-anchor="middle">${Math.round(r.s)}</text><text x="${x(i)}" y="${H - 22}" text-anchor="middle">${md(r.d)}</text><text class="n" x="${x(i)}" y="${H - 6}" text-anchor="middle">${r.n}</text>`).join("")}<text x="${x(0) - 8}" y="${y(A[0].b) + 15}">${K("평소", "Any day")} ${Math.round(A[0].b)}%</text></svg>
      ${jump ? `<p class="m">${K(`종목이 ${A[jump.i - 1].n}개에서 ${A[jump.i].n}개로 늘어난 ${md(A[jump.i].d)} 검증에서 ${Math.round(A[jump.i - 1].s)}% → ${Math.round(A[jump.i].s)}%로 바뀌었어요.`, `It moved ${Math.round(A[jump.i - 1].s)}% → ${Math.round(A[jump.i].s)}% at the ${md(A[jump.i].d)} check, when coverage grew from ${A[jump.i - 1].n} to ${A[jump.i].n} stocks.`)}</p>` : ""}`;
  }

  /* ④ 기존 고정 기록과 지금 검증을 나란히 */
  function pairHtml() {
    const f = F && F.old && F.old.s.strong[5], a = cell(D.sets.all, "strong", 5); if (!f) return "";
    const c = (t, big, r) => `<div><h6>${t}</h6><b class="n num">${big}</b><dl>${r.map(([q, v]) => `<div><dt>${q}</dt><dd>${v}</dd></div>`).join("")}</dl></div>`, L = [K("검증한 날", "Checked"), K("종목", "Stocks"), K("기간", "Period"), K("표본", "Cases")];
    return `<h5>${K("예전 기록은 그대로 두고 따로 봐요", "The earlier record stays as it was")}</h5><p class="m">${K("매수신호 · 5거래일 뒤 오른 비율", "Buy signal · rose 5 days later")}</p>
      <div class="uc-cp">${c(K("9월에 고정한 기록", "Frozen in September"), pc(f[1]), [[L[0], ymd(F.old.made)], [L[1], F.old.tickers + K("개", "")], [L[2], F.old.window.days + K("거래일", " days")], [L[3], nf(f[0]) + K("건", "")]])}${c(K("지금 종목으로 다시 검증", "Rechecked now"), pc(at(a, "hit")), [[L[0], ymd(D.made)], [L[1], D.tickers + K("개", "")], [L[2], D.days + K("거래일", " days")], [L[3], nf(at(a, "n")) + K("건", "")]])}</div>
      <p class="m">${K("기간과 종목이 모두 달라서 두 숫자를 바로 빼면 안 돼요. 종목이 늘어난 영향은 위의 같은 기간 비교로 보세요. 카드에 적힌 종목별 적중률과 나라별 순위는 이제 오른쪽 재검증 값을 써요. 전체순위의 동점 처리와 로봇 규칙은 9월 기록 그대로예요.", "Period and stocks both differ, so do not subtract one from the other; use the same-period comparison above. Per-stock hit rates and country ranks on the cards now use this recheck. Tie-breaks in the overall ranking and robot rules still use the September record.")}</p>`;
  }

  /* ⑤ 종목별 — 이름표는 표본 · 비용 뺀 평균까지 같이 본 결과 */
  const nameOf = t => { try { const s = allStocks().find(x => x.ticker === t); const n = s ? s.name || t : t; return K(n, "") || (window.__i18n && window.__i18n.tr ? window.__i18n.tr(n) || n : n); } catch (e) { return t; } };
  const list = c => Object.entries(D.t).filter(([, x]) => x.c === c).sort((a, b) => (a[1].net || 0) - (b[1].net || 0));
  const liHtml = a => `<ul class="uc-l">${a.map(([t, x]) => `<li><b>${E(nameOf(t))}<small>${E(t)}</small></b><em>${pc(x.hit)}</em><span>${K("비용 뺀 평균", "Avg")} ${sp(x.net)} · ${K("손익비", "win/loss")} ${x.pl == null ? "–" : x.pl.toFixed(2)} · ${K("10일 뒤", "10 days")} ${sp(x.net10)} · ${x.n}${K("건", " cases")}</span></li>`).join("")}</ul>`;
  function tkHtml() {
    const o = list("out"), l = list("low"), f = list("few"), q = list("hit");
    const b3 = l.filter(([, x]) => x.pl != null && x.pl < 1), sm3 = b3.filter(([, x]) => x.n < D.min.out).length, lg3 = b3.length - sm3;
    const b3s = sm3 && lg3 ? K(`${sm3}개는 표본이 ${D.min.out}건보다 적고 ${lg3}개는 10일 뒤나 앞뒤 기간 결과가 달라서`, `${sm3} have under ${D.min.out} cases and ${lg3} differ on the 10-day or split-half result`) : sm3 ? K(`모두 표본이 ${D.min.out}건보다 적어서`, `all have under ${D.min.out} cases`) : K("10일 뒤나 앞뒤 기간 결과가 달라서", "the 10-day or split-half result differs");
    return `<div class="uc-ct">${[[o.length, K("제외 후보", "Exclusion candidates")], [l.length, K("적중률 낮음", "Low hit rate")], [f.length, K("표본 부족", "Few cases")], [D.tickers - o.length - l.length - f.length, K("해당 없음", "None of these")]].map(([n, t]) => `<div><b class="num">${n}</b><span>${t}</span></div>`).join("")}</div>
      <p class="m" style="margin-top:12px">${K(`매수 신호 뒤 5거래일 기준이에요. <b>적중률 낮음</b>은 표본 ${D.min.badge}건 이상에서 절반도 못 맞고 비용을 빼면 손해였던 종목, <b>제외 후보</b>는 ${D.min.out}건 이상이면서 손익비·10일 뒤 결과·앞뒤 기간까지 모두 나빴던 종목이에요.`, `Based on 5 days after a buy signal. <b>Low hit rate</b>: ${D.min.badge}+ cases, right less than half the time and a loss after costs. <b>Exclusion candidate</b>: ${D.min.out}+ cases and also poor on win/loss size, the 10-day result and both halves.`)}</p>
      ${o.length ? `<h5>${K("제외 후보", "Exclusion candidates")}</h5>${liHtml(o)}` : `<p class="m">${K("모든 조건에 걸린 제외 후보는 없어요.", "No stock meets every exclusion condition.")}${b3.length ? K(` 적중률·평균·손익비 세 가지가 모두 나빴던 종목은 ${b3.length}개(${b3.map(([t]) => E(nameOf(t))).join(", ")})인데, ${b3s} 확정하지 않았어요.`, ` ${b3.length} were poor on hit rate, average and win/loss size (${b3.map(([t]) => E(nameOf(t))).join(", ")}), but ${b3s}.`) : ""}</p>`}
      ${l.length ? `<h5>${K("과거 적중률 낮음", "Low past hit rate")}</h5>${liHtml(l)}` : ""}
      ${q.length ? `<h5>${K("절반은 못 맞았지만 평균은 플러스", "Right less than half the time, but positive on average")}</h5><p class="m">${q.map(([t, x]) => `${E(nameOf(t))} ${pc(x.hit)} · ${sp(x.net)}`).join("<br>")}</p>` : ""}
      ${f.length ? `<h5>${K("표본 부족 — 좋다 나쁘다를 말하지 않아요", "Too few cases to judge")}</h5><p class="m">${f.map(([t, x]) => `${E(nameOf(t))} ${x.n}${K("건", "")}`).join(" · ")}</p>` : ""}`;
  }

  /* ⑥ 이름표가 앞날을 말해 주나 */
  function beHtml() {
    const p = D.persist, g = p.gapHit, no = g.lo <= 0 && g.hi >= 0, x = dom([p.lowHit.v, p.restHit.v, 40, 70], "hit"), r = (t, v, n) => `<div class="uc-r"><div class="t"><b>${t}</b><span class="v"><b>${pc(v)}</b></span></div><div class="k" aria-hidden="true"><i style="left:${x(v)}%"></i></div><small>${nf(n)}${K("건", " cases")}</small></div>`;
    return `<p class="q">${no ? K("앞 기간에 낮았던 종목이 뒤 기간에도 낮았다는 <b>근거는 나오지 않았어요.</b> 그래서 표시만 하고 신호나 로봇에서 빼지 않아요.", "There was <b>no evidence</b> that stocks weak in the first half stayed weak in the second. So they are only labelled, not removed from signals or robots.") : g.v < 0 ? K("앞 기간에 낮았던 종목은 뒤 기간에도 <b>낮은 편이었어요.</b>", "Stocks weak in the first half <b>tended to stay weak</b> in the second.") : K("앞 기간에 낮았던 종목이 뒤 기간에는 오히려 <b>높았어요.</b> 그래서 빼지 않아요.", "Stocks weak in the first half were actually <b>higher</b> in the second, so they are not removed.")}</p>
      <p class="m">${K(`${ymd(D.mid)}부터의 뒤 기간 적중률`, `Hit rate in the second half, from ${ymd(D.mid)}`)}</p>${r(K(`앞 기간에 낮았던 ${p.low}종목`, `${p.low} weak in the first half`), p.lowHit.v, p.n[0])}${r(K(`나머지 ${p.rest}종목`, `The other ${p.rest}`), p.restHit.v, p.n[1])}
      <p class="m">${K(`차이 ${sg(g.v)}%p · 우연을 감안한 범위 ${sg(g.lo)}~${sg(g.hi)}%p`, `Gap ${sg(g.v)} pts · range allowing for chance ${sg(g.lo)} to ${sg(g.hi)} pts`)}</p>`;
  }

  function whyHtml() {
    const a = D.sets, h = k => at(cell(a[k], "strong", 5), "hit"), old = h("old"), now = h("all"), d = now - old, us = h("addus"), kr = h("addkr"), sm = D.same.strong, dh = has(sm.hitFull) && has(sm.hitOnly) ? sm.hitFull - sm.hitOnly : 0, ok = sm.same >= 95 && Math.abs(dh) <= 1, G = D.diff.strong.gap;
    const A = [];
    if (d < -1 && has(us) && has(kr)) { const lo = kr < us ? [K("한국", "Korean"), a.addkr.n, kr, K("미국", "US"), a.addus.n, us] : [K("미국", "US"), a.addus.n, us, K("한국", "Korean"), a.addkr.n, kr]; A.push(K(`추가한 ${lo[0]} ${lo[1]}종목(${pc(lo[2])})이 평균을 낮췄어요. 추가한 ${lo[3]} ${lo[4]}종목은 ${pc(lo[5])}예요.`, `The ${lo[1]} added ${lo[0]} stocks (${pc(lo[2])}) pulled the average down. The ${lo[4]} added ${lo[3]} stocks are at ${pc(lo[5])}.`)); }
    if (G.hi < 0) A.push(K("평소보다 앞선 폭으로 견줘도 추가한 종목이 기존 종목보다 작았어요.", "Even as a gain over any day, the added stocks did less than the original ones."));
    A.push(ok ? K(`기존 종목의 신호는 ${sm.same}%가 그대로이고 적중률 차이도 ${r1(Math.abs(dh))}%p예요. 훼손되지 않았어요.`, `The original stocks' signals are ${sm.same}% unchanged and the hit rate differs by ${r1(Math.abs(dh))} pts: not damaged.`)
      : K(`기존 종목의 신호는 ${sm.same}%가 그대로예요. 나머지가 바뀌면서 적중률이 <b>${r1(Math.abs(dh))}%p ${dh < 0 ? "낮아졌어요" : "높아졌어요"}</b>.${has(sm.fix) && sm.fix >= 99 ? " 관심종목 전체로 재는 시장 폭이 달라진 탓이에요." : ""}`, `${sm.same}% of the original stocks' signals are unchanged; the rest moved the hit rate <b>${dh < 0 ? "down" : "up"} ${r1(Math.abs(dh))} pts</b>.${has(sm.fix) && sm.fix >= 99 ? " The cause is market breadth, which is measured over the whole watchlist." : ""}`));
    return `<p class="q">${Math.abs(d) < 1 ? K(`매수신호 5거래일 적중률은 <b>${pc(now)}</b>로 종목을 추가하기 전과 비슷해요.`, `The 5-day buy-signal hit rate is <b>${pc(now)}</b>, about the same as before stocks were added.`) : K(`매수신호 5거래일 적중률이 ${pc(old)}에서 <b>${pc(now)}</b>로 ${d < 0 ? "낮아졌어요" : "높아졌어요"}.`, `The 5-day buy-signal hit rate went from ${pc(old)} to <b>${pc(now)}</b>.`)}</p><ul class="hx-lim uc-w">${A.map(x => `<li>${x}</li>`).join("")}</ul>`;
  }
  const mHtml = () => `${legend()}${cmpHtml()}${S.m === "mdd" ? `<p class="m">${K("신호가 뜰 때마다 같은 돈을 5거래일씩 넣었을 때 자산이 가장 크게 줄어든 폭이에요.", "Largest drop in value when the same amount is put in for 5 days at every signal.")}</p>` : S.m === "net" ? `<p class="m">${K("사고파는 비용을 뺀 한 번당 평균 수익률이에요.", "Average return per trade after costs.")}</p>` : ""}`;

  function html() {
    if (err) return `<div class="uc" data-noi18n><p class="m">${K("종목군 재검증 자료를 불러오지 못했어요.", "Could not load the recheck data.")} <button type="button" class="hx-more" data-ucs="retry:1">${K("다시 불러오기", "Try again")}</button></p></div>`;
    if (!D) return `<div class="uc" data-noi18n><p class="m">${K("종목군 재검증 자료를 불러오는 중이에요", "Loading the recheck data…")}</p></div>`;
    const ax = at(cell(D.sets.allx, "strong", 5), "hit"), fd = (t, s, b) => `<details class="hx-f" data-ucf="${s}"><summary><span><b>${t}</b></span></summary><div>${b}</div></details>`, hz = HZ.map(h => [h, h + K("일", "d")]), sgs = SG.map(k => [k, K(NM[k][0].replace("신호", ""), NM[k][1])]);
    return `<section class="uc" data-noi18n aria-label="${K("종목군 재검증", "Watchlist recheck")}"><h4>${K("종목이 늘면서 적중률이 달라졌나요?", "Did adding stocks change the hit rate?")}</h4>
      <p class="m">${K(`${ymd(D.made)} 검증 · ${D.tickers}종목 · 매수신호 ${nf(at(cell(D.sets.all, "strong", 5), "n"))}건 · ${ymd(D.from)}~${ymd(D.to)}`, `Checked ${ymd(D.made)} · ${D.tickers} stocks · ${nf(at(cell(D.sets.all, "strong", 5), "n"))} buy signals · ${ymd(D.from)}–${ymd(D.to)}`)}</p>
      ${whyHtml()}
      <div class="uc-sgs">${seg("m", [["hit", K("적중률", "Hit rate")], ["net", K("평균 수익률", "Avg return")], ["mdd", K("최대 낙폭", "Drawdown")]])}<span class="uc-hz"${S.m === "mdd" ? " hidden" : ""} style="display:${S.m === "mdd" ? "none" : "flex"};flex:1 1 auto">${seg("h", hz)}</span></div><div data-ucb="m">${mHtml()}</div>
      <p class="m">${K(`그동안 관심종목에서 뺀 ${D.n.gone}종목까지 넣고 세면 매수신호 5거래일 적중률은 ${pc(ax)}예요.`, `Including the ${D.n.gone} stocks dropped from the watchlist over time, the 5-day buy-signal rate is ${pc(ax)}.`)}</p>
      ${tlHtml()}${pairHtml()}
      ${fd(K("종목군 · 시장 국면 · 보유 기간별", "By group, market and holding period"), "by", `<div class="uc-sgs">${seg("by", [["grp", K("종목군", "Group")], ["reg", K("시장 국면", "Market")], ["hz", K("보유 기간", "Holding")]])}${seg("sg", sgs)}</div><div data-ucb="by">${byHtml()}</div><p class="m">${K("점선은 같은 종목군·국면에서 아무 날에나 샀을 때예요. 고변동성 종목은 다른 종목군과 겹쳐요.", "The dashed line is buying on any day in the same group or market. High-volatility stocks overlap with other groups.")}</p>`)}
      ${fd(K("종목별 결과와 주의 표시", "Per-stock results and labels"), "tk", tkHtml())}
      ${fd(K("이 표시를 얼마나 믿을 수 있나요?", "How far can the label be trusted?"), "be", beHtml())}
      ${fd(K("어떻게 세었나요?", "How it was counted"), "how", `<ul class="hx-lim">${[K("신호가 뜬 날 종가에 사서 정한 날 종가에 판 결과예요. 지금 산식을 과거에 적용한 값이고, 그날 실제로 산 기록이 아니에요.", "Bought at the close on the signal day and sold at the close on the set day. Today's rules applied to the past, not real trades."), K(`적중률은 1% 넘게 움직인 경우만 세요. 비용은 왕복 미국 ${D.cost.us}%, 한국 주식 ${D.cost.kr}%, 한국 ETF ${D.cost.krEtf}%를 뺐어요.`, `Hit rate counts only moves over 1%. Round-trip costs: US ${D.cost.us}%, Korean stocks ${D.cost.kr}%, Korean ETFs ${D.cost.krEtf}%.`), K("황금신호는 장중 조건을 빼고 일봉 조건만으로 셌어요. 분봉 자료가 3년치 없어서예요.", "Golden signals use daily conditions only, since 3 years of intraday data is not available."), K("관심종목은 지금 고른 목록이라 과거 성적이 실제보다 좋게 나와요.", "The watchlist was picked today, so past results look better than they were."), K("종목이 추가되면 그때, 그리고 매주 마지막 거래일 뒤에 다시 세요. 지난 검증 결과는 지우지 않아요.", "Recounted when stocks are added and after each week's last session. Earlier results are kept.")].map(t => `<li>${t}</li>`).join("")}</ul>`)}</section>`;
  }
  function paint(el) { if (!el || !el.isConnected) return; const op = new Set([...el.querySelectorAll("[data-ucf]")].filter(d => d.open).map(d => d.dataset.ucf)); el.innerHTML = html(); el.querySelectorAll("[data-ucf]").forEach(d => { if (op.has(d.dataset.ucf)) d.open = true; }); }
  function mount(el) { css(); if (D) { if (!el.querySelector("section.uc")) paint(el); return; } paint(el); load().then(() => paint(document.getElementById("hxUc") || el)); }

  document.addEventListener("click", e => { const b = e.target.closest && e.target.closest("[data-ucs]"); if (!b) return; const r = b.closest(".uc"), [k, v] = b.dataset.ucs.split(":"); if (k === "retry") { err = false; mount(r.parentElement); return; }
    S[k] = k === "h" ? +v : v; r.querySelectorAll(`[data-ucs^="${k}:"]`).forEach(q => q.setAttribute("aria-pressed", String(q.dataset.ucs === b.dataset.ucs))); const z = r.querySelector(".uc-hz"); z.style.display = S.m === "mdd" ? "none" : "flex";
    if (k === "m" || k === "h") r.querySelector('[data-ucb="m"]').innerHTML = mHtml(); if (k !== "m") r.querySelector('[data-ucb="by"]').innerHTML = byHtml(); });

  /* 종목 하나 — '과거 적중률 낮음'을 누르면. 첫 화면이 이미 받은 작은 이름표 자료만 쓴다 */
  function pop(t, M) {
    const x = M && M.t[t]; if (!x) return; const [c, n, hit, net, base] = x, low = c === "low" || c === "out", b = (k, v, s) => `<div style="background:var(--surface2);border-radius:12px;padding:11px 6px;text-align:center"><span style="display:block;font-size:12px;color:var(--reason)">${k}</span><b style="display:block;font-size:19px;line-height:1.35">${v}</b><small style="font-size:12px;color:var(--reason)">${s}</small></div>`;
    openModal(`<div data-noi18n class="uc-pop" style="word-break:keep-all"><h3>${E(nameOf(t))} · ${low ? K("과거 적중률 낮음", "Low past hit rate") : K("과거 신호 검증", "Past signal check")}</h3><p style="font-size:13px;color:var(--reason);line-height:1.6;margin:0 0 12px">${K(`매수 신호가 뜨고 5거래일 뒤 · ${ymd(M.made)} 검증 · ${ymd(M.from)}~${ymd(M.to)}`, `5 days after a buy signal · checked ${ymd(M.made)} · ${ymd(M.from)}–${ymd(M.to)}`)}</p>
      <div style="display:grid;grid-template-columns:repeat(3,1fr);gap:8px">${b(K("적중률", "Hit rate"), n >= 15 || hit != null ? pc(hit) : "–", K("평소 ", "any day ") + pc(base))}${b(K("비용 뺀 평균", "Avg after costs"), sp(net), K("한 번당", "per trade"))}${b(K("표본", "Cases"), n + K("건", ""), n < 15 ? K("부족", "few") : n < 50 ? K("적은 편", "small") : K("충분", "enough"))}</div>
      <p style="font-size:13.5px;line-height:1.7;margin:14px 0 0">${low ? K("이 종목은 신호가 떠도 절반도 못 맞았고, 비용을 빼면 평균이 손해였어요. 신호와 순위는 그대로 보여 드려요.", "Signals on this stock were right less than half the time and lost money on average after costs. Signals and ranks are still shown as usual.") : n < 15 ? K("표본이 15건보다 적어서 좋다 나쁘다를 말할 수 없어요.", "Fewer than 15 cases, so nothing can be concluded.") : K("지난 기록이고 앞으로 오를 확률이 아니에요.", "This is a past record, not a forecast.")}</p>
      ${low ? `<p style="font-size:13px;line-height:1.7;color:var(--reason);margin:8px 0 0">${K("과거에 낮았다고 앞으로도 낮다는 뜻은 아니에요. 표본이 적은 종목일수록 우연일 수 있어요.", "Weak in the past does not mean weak in the future, especially with a small number of cases.")}</p>` : ""}
      <div class="modal-actions perf-sticky"><button class="primary" onclick="closeModal()">${K("닫기", "Close")}</button></div></div>`);
  }
  window.UC = { mount, pop, load, _s: S };
})();
