/* 상태 배지 말풍선 + 앞설 테마 유형 구분(2026-12-31 사용자 요청)
   ① [data-bb="이름"]을 누르면 그 자리에 작은 말풍선 — 지금 왜 그 상태인지 실제 수치와 기준으로 적는다. 3초 뒤나 다른 곳을 누르면 없어진다.
   ② 첫 화면 '앞설 테마'의 유형별 대표 테마·TOP 5 — 순위는 이미 있는 자료(econ_dash.json) 그대로이고 여기서 계산하지 않는다.
   판정 기준은 만든 쪽 코드와 같은 값이다: 시장 국면 main.py · 옵션/실물경제 tools/econ-daily.py · 순유동성 tools/liquidity.py · VIX/긴장도 econ.js(vixB·gprW). */
(function () {
  "use strict";
  if (window.BB) return;
  const EN = () => window.__LANG === "en", K = (k, e) => (EN() ? e : k), ok = v => typeof v === "number" && isFinite(v);
  const esc = s => String(s == null ? "" : s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const tr = s => (EN() && window.__i18n ? window.__i18n.tr(String(s)) : String(s == null ? "" : s)), md = d => (/^\d{4}-\d{2}-\d{2}/.test(d || "") ? `${+d.slice(5, 7)}.${+d.slice(8, 10)}` : "");
  const n1 = v => Number(v).toFixed(1), n2 = v => Number(v).toFixed(2), last = w => { const c = String(w).charCodeAt(String(w).length - 1); return c >= 0xac00 && c <= 0xd7a3 ? (c - 0xac00) % 28 : /[136780lmnrLMNR]$/.test(w) ? 1 : 0; }, jo = (w, a, b) => w + (last(w) ? a : b);

  /* ── 자료 — 옵션·경제 탭과 첫 화면이 쓰는 요약 파일 하나. 먼저 받은 쪽 것을 같이 쓴다 ── */
  let P = null;
  function dash() {
    if (window.__ED) return Promise.resolve(window.__ED);
    return P || (P = (async () => { for (const u of ["https://raw.githubusercontent.com/ShouldIBuyThis/stock-signals/main/backtest/econ_dash.json", "backtest/econ_dash.json"]) try { const r = await fetch(u, { cache: "no-cache" }), j = r.ok && await r.json(); if (j && j.market) return (window.__ED = j); } catch (e) {} P = null; throw new Error("dash"); })());
  }
  const M = () => (window.__ED || {}).market || {}, core = id => ((window.__ED || {}).core || []).concat((window.__ED || {}).sub || []).find(c => c.id === id);

  /* ── 자료가 제때 들어왔는지(2027-01-01) — 뉴욕증시 달력(index.html evSess)으로만 본다. 달력 밖의 날은 판단하지 않는다.
        day: 마지막으로 끝난 미국 거래일(그날 뉴욕 19시부터) · week: 그 주 마지막 거래일(목요일이 마지막인 휴장 주 포함) · geo: 매주 월요일에 한 번 나와 12일까지 정상 ── */
  const dplus = (d, n) => new Date(Date.parse(d) + n * 864e5).toISOString().slice(0, 10), isT = d => { try { return /^(open|early)$/.test(evSess(d) || ""); } catch (e) { return false; } };
  const closed = hm => { const t = new Date().toLocaleString("sv-SE", { timeZone: "America/New_York" }); let d = t.slice(0, 10); if (t.slice(11, 16) < hm) d = dplus(d, -1); for (let i = 0; i < 12; i++, d = dplus(d, -1)) if (isT(d)) return d; return null; };
  const wkOf = d => dplus(d, -((new Date(d + "T00:00:00Z").getUTCDay() + 6) % 7));
  function weekEnd() { let d = closed("16:20"); for (let i = 0; d && i < 14; i++, d = dplus(d, -1)) if (isT(d)) { let n = dplus(d, 1); while (!isT(n) && n < dplus(d, 9)) n = dplus(n, 1); if (wkOf(n) !== wkOf(d)) return d; } return null; }
  function late(d, kind) { if (!/^\d{4}-\d{2}-\d{2}/.test(d || "")) return false; if (kind === "geo") return Date.now() - Date.parse(d) > 13 * 864e5; const e = kind === "week" ? weekEnd() : closed("19:00"); return !!e && d.slice(0, 10) < e; }
  /* 픽이 없을 때 두 경우를 나눈다 — 계산은 끝났고 기준을 못 넘은 주 / 그 주 마지막 종가로 아직 계산하지 않은 상태 */
  const ai = c => (late(c && c.asof, "week") ? { late: 1, k: "자료 갱신 대기", e: "Waiting for new data", d: weekEnd() } : { late: 0, k: "기준 미충족", e: "Bar not met" });

  /* ── 판정 이유 [제목, 설명, 기준] — 값이 없으면 만들지 않는다 ── */
  const vixW = p => (p >= 80 ? ["높은 편", "high"] : p <= 20 ? ["낮은 편", "low"] : ["보통", "normal"]);
  const gprW = p => (p < 20 ? ["낮음", "low"] : p < 60 ? ["보통", "normal"] : p < 80 ? ["주의", "elevated"] : p < 95 ? ["높음", "high"] : ["매우 높음", "very high"]);
  const usd = v => K(`${Math.abs(Math.round(v * 10)).toLocaleString()}억 달러`, `$${Math.abs(v).toFixed(1)}B`);
  const R = {
    regime() {
      const g = M().regime; if (!g || !g.ko) return null; const q = (typeof state !== "undefined" && state.data && state.data.market) || {}, same = q.level === g.level && q.last_date === g.date && ok(q.price) && ok(q.ma20) && ok(q.ma60);
      const S = { strong: K("상승장이려면 종가가 20일 평균 위, 20일 평균이 60일 평균 위에서 오르고 있어야 해요", "Bull market: close above the 20-day average, which is above the 60-day average and rising") }, rule = S.strong;
      if (!same) return [tr(g.ko), K(`나스닥100(QQQ)이 ${esc(g.detail)} 상태예요.`, `Nasdaq-100 (QQQ): ${tr(g.detail)}.`), rule];
      const p = n2(q.price), a = n2(q.ma20), b = n2(q.ma60), t = g.level === "strong" ? K(`나스닥100(QQQ) 종가 ${p}가 20일 평균 ${a} 위에 있고, 20일 평균도 60일 평균 ${b} 위에서 오르고 있어요.`, `Nasdaq-100 (QQQ) closed at ${p}, above its 20-day average (${a}), which is rising above the 60-day average (${b}).`)
        : g.level === "weak" ? K(`나스닥100(QQQ) 종가 ${p}가 20일 평균 ${a}와 60일 평균 ${b}보다 모두 아래에 있어요.`, `Nasdaq-100 (QQQ) closed at ${p}, below both its 20-day (${a}) and 60-day (${b}) averages.`)
        : g.level === "caution" ? K(`나스닥100(QQQ) 종가 ${p}가 20일 평균 ${a} 아래로 내려왔고, 60일 평균 ${b} 위는 지키고 있어요.`, `Nasdaq-100 (QQQ) closed at ${p}, below its 20-day average (${a}) but above the 60-day average (${b}).`)
        : q.ma20 < q.ma60 ? K(`나스닥100(QQQ) 종가 ${p}는 20일 평균 ${a} 위예요. 다만 20일 평균이 60일 평균 ${b}보다 아래라 상승장은 아니에요.`, `Nasdaq-100 (QQQ) closed at ${p}, above its 20-day average (${a}), but that average is still below the 60-day average (${b}).`)
        : K(`나스닥100(QQQ) 종가 ${p}는 20일 평균 ${a} 위예요. 다만 20일 평균이 아직 오르지 않고 있어요.`, `Nasdaq-100 (QQQ) closed at ${p}, above its 20-day average (${a}), but that average is not rising yet.`);
      return [tr(g.ko), t, rule];
    },
    opt() {
      const o = M().opt || {}, s = o.spy || {}, g = s.gexA_adv, v = s.vix_pctl, w = (o.flow || {}).label; if (!w || !ok(g)) return null; const hi = ok(v) && v >= 80, vx = ok(v) ? K(` VIX는 ${n1(s.vix)}로 최근 1년 기준 ${vixW(v)[0] === "보통" ? "보통이에요" : vixW(v)[0] + "이에요"}.`, ` VIX is ${n1(s.vix)}, ${vixW(v)[1]} for the past year.`) : "";
      const t = g < 0 ? K(`S&amp;P500 옵션이 음감마 구간(${n1(g)}%)이라 주가 변동폭이 커질 수 있어요.`, `S&amp;P 500 options are in negative gamma (${n1(g)}%), so price swings can grow.`) : hi ? K(`옵션 감마는 양수(+${n1(g)}%)지만 VIX가 높아 불안으로 봐요.`, `Option gamma is positive (+${n1(g)}%), but a high VIX makes it unstable.`) : K(`S&amp;P500 옵션이 양감마 구간(+${n1(g)}%)이에요. 흔들림을 줄이는 쪽이에요.`, `S&amp;P 500 options are in positive gamma (+${n1(g)}%), which tends to dampen swings.`);
      return [tr(w), t + vx, K("음감마이거나 VIX가 최근 1년 상위 20%면 불안 · 딜러 위치를 가정한 계산", "Unstable if gamma is negative or VIX is in its top 20% of the year · assumes dealer positions")];
    },
    vix() {
      const s = (M().opt || {}).spy || {}; if (!ok(s.vix) || !ok(s.vix_pctl)) return null; const p = Math.round(s.vix_pctl), w = vixW(s.vix_pctl);
      return [`VIX ${n1(s.vix)}`, K(`최근 1년을 낮은 날부터 100칸으로 세우면 ${p}번째라 ${w[0] === "보통" ? "보통 구간이에요" : w[0] + "이에요"}.`, `It sits at the ${p}th percentile of the past year, which counts as ${w[1]}.`), K("20 이하 낮음 · 80 이상 높음", "20 or less is low · 80 or more is high")];
    },
    gpr() {
      const p = (M().geo || {}).pctl10y; if (!ok(p)) return null; const w = gprW(p);
      return [K("세계 긴장도", "World tension"), K(`지정학 위험 지수가 최근 10년 중 ${Math.round(p)}번째 백분위라 '${w[0]}' 구간이에요.`, `The geopolitical risk index is at the ${Math.round(p)}th percentile of the past 10 years: ${w[1]}.`), K("20 미만 낮음 · 60 미만 보통 · 80 미만 주의 · 95 미만 높음", "Under 20 low · 60 normal · 80 elevated · 95 high")];
    },
    risk() { const v = R.vix(), g = R.gpr(); return v || g ? [v ? v[0] : g[0], [v && v[1], g && g[1]].filter(Boolean).join(" "), v ? K("VIX 백분위 ", "VIX percentile: ") + v[2] : g[2]] : null; },
    liq() {
      const L = M().liq || {}, c = L.chg || {}, a = c["20"], b = c["60"]; if (!L.word || !ok(a) || !ok(b)) return null; const d = v => K(v >= 0 ? "늘었" : "줄었", v >= 0 ? "rose" : "fell");
      const t = L.now ? K(`순유동성이 20거래일 동안 ${usd(a)}, 60거래일 동안 ${usd(b)} ${d(a)}어요. 두 기간의 방향이 같아요.`, `Net liquidity ${d(a)} ${usd(a)} in 20 trading days and ${usd(b)} in 60. Both point the same way.`)
        : a * b < 0 ? K(`순유동성이 20거래일 동안은 ${usd(a)} ${d(a)}지만 60거래일로는 ${usd(b)} ${d(b)}어요. 방향이 엇갈려요.`, `Net liquidity ${d(a)} ${usd(a)} in 20 trading days but ${d(b)} ${usd(b)} in 60, so there is no clear direction.`)
        : K(`순유동성이 20거래일 동안 ${usd(a)} ${d(a)}는데 평소 움직임 범위 안이에요.`, `Net liquidity ${d(a)} ${usd(a)} in 20 trading days, within its usual range.`);
      const o = L.obs || {}, src = o.walcl && o.tga && o.onrrp ? " " + K(`연준 총자산 ${md(o.walcl)} · 재무부 계좌 ${md(o.tga)} · 역레포 ${md(o.onrrp)} 자료로 계산했어요.`, `Based on Fed assets ${md(o.walcl)}, Treasury account ${md(o.tga)} and reverse repo ${md(o.onrrp)}.`) : "";
      return [tr(L.word), t + src, K("평소보다 크게 움직이고 60거래일 방향까지 같아야 방향이 있다고 봐요", "A direction needs an unusually large move that also matches the 60-day trend")];
    },
    econ() {
      const E = window.__EE || M().econ || {}, g = r => { const m = String(E.text || "").match(r); return m ? +m[1] : null; }, u = g(/가속\s*(\d+)/), d = g(/둔화\s*(\d+)/), o = (M().econ || {}).obs; if (!E.label || u == null || d == null) return null;
      return [tr(E.label), K(`공식 통계로 본 산업 흐름이 빨라지는 테마가 ${u}개, 느려지는 테마가 ${d}개예요.`, `Official data show ${u} themes speeding up and ${d} slowing down.`) + (o ? " " + K(`${+o[0].slice(5, 7)}~${+o[1].slice(5, 7)}월 통계예요.`, `Statistics for ${o[0]} to ${o[1]}.`) : ""), K("한쪽이 다른 쪽의 1.5배를 넘으면 우위, 아니면 혼조", "One side leads if it is more than 1.5 times the other, otherwise mixed")];
    },
    ok(b) {
      const c = core(b.dataset.bbk || "c3"), i = c && c.ind; if (!i || i.win == null) return null; const y = (/(\d{4})~/.exec(i.lab || "") || [])[1];
      return [K("검증 통과", "Validated"), K(`${y ? y + "년 이후 " : ""}고른 ${i.n}건 중 ${i.win}%가 ${i.h}거래일 뒤 올랐어요. 같은 기간 아무 테마나 고르면 ${i.base}%였어요.`, `${i.win}% of ${i.n} picks${y ? " since " + y : ""} were higher after ${i.h} trading days, versus ${i.base}% for any theme.`), K("과거 기준을 넘었다는 뜻이고 앞으로의 수익을 보장하지 않아요", "It passed past tests. It does not guarantee future returns")];
    },
    no(b) {
      const c = core(b.dataset.bbk); if (!c) return null; const w = String((c.why_not || [])[0] || ""), p = (/p\s*([\d.]+)/.exec(w) || [])[1];
      return [K("검증 미통과", "Not validated"), p ? K(`과거 성적이 우연일 가능성이 ${n1(p * 100)}%라 합격선(2.5% 미만)을 넘지 못했어요.`, `There is a ${n1(p * 100)}% chance the past result was luck. The bar is under 2.5%.`) : K("미리 정한 합격 기준을 모두 채우지 못했어요.", "It did not meet every requirement set in advance."), K("참고용 순위예요", "For reference only")];
    },
    ob() { return [K("관찰용", "Observation only"), K("지금 상태를 순서대로 보여 주는 순위예요. 앞으로 오를지 맞히는 힘은 아직 확인되지 않았어요.", "This ranks current conditions. Its power to predict prices has not been confirmed.")]; },
    trend() { return [K("추세 순위", "Trend rank"), K("구성 종목 중 200일 평균보다 위에 있는 종목의 비율이 높은 순서예요. 오를 확률이 아니에요.", "Ranked by the share of stocks above their 200-day average. It is not a probability.")]; },
    prob() { return [K("반등 모델", "Rebound model"), K("5거래일 안에 테마 평균 종가가 한 번이라도 1% 오를 가능성이 높은 순서예요.", "Ranked by the modeled chance that the theme’s average close gains 1% at least once within 5 trading days.")]; },
    async wait(t, again) {
      /* 점수 기록은 처음 누를 때 받는다. 받는 동안에도 설명부터 바로 띄우고, 도착하면 점수 줄만 바꾼다 */
      const c = core("c3") || {}, W = window.WR, s = W && W.ST && W.ST.sig && W.ST.sig.weeks ? W.ST.sig.weeks.find(w => w[0] === c.asof) : null; if (!(W && W.ST && W.ST.sig) && !again) weeklyLoad().then(w => w.loadSig()).then(() => R.wait(t, 1)).then(x => { if (x && x[2] && on && on.t === t) { on.n.querySelector("small").innerHTML = x[2]; place(on.n, t); } }).catch(() => {});
      const r = (c.rows || [])[0];
      const a = ai(c); if (a.late) return [K(a.k, a.e), K(`${md(a.d)} 종가로는 아직 계산하지 않았어요. 지금 순위는 ${md(c.asof)} 종가 기준이에요.`, `The ${md(a.d)} close has not been scored yet. This ranking uses the ${md(c.asof)} close.`), K("계산이 끝나면 이번 주에 고를지 정해져요", "This week’s decision comes after that")];
      return [K(a.k, a.e), K(`${md(c.asof)} 종가로 계산을 마쳤어요. 1위 테마의 점수가 기준보다 낮아 고르지 않았어요.`, `Scored at the ${md(c.asof)} close. The top theme scored below the bar, so nothing was picked.`), s && r && !s[1] ? K(`1위 ${jo(esc(r.name), "의", "의")} 모델 점수 ${s[2].toFixed(3)} · 기준 ${s[3].toFixed(3)} 이상`, `Top theme score ${s[2].toFixed(3)} · needs ${s[3].toFixed(3)} or more`) : K("1위 점수가 최근 2년 중 상위 30% 안에 들어야 해요", "The top score must be in the top 30% of the past two years")];
    },
    live() {
      const L = (core("c3") || {}).live; if (!L || !L.weeks) return null;
      return [K("실전 신호 추적 중", "Tracking live signals"), K(`${md(L.from)}부터 매주 확인하고 있어요. ${L.weeks}주 동안 실제 신호는 ${L.weeks - L.rest}회예요.`, `Checked every week since ${md(L.from)}: ${L.weeks - L.rest} live signal(s) in ${L.weeks} weeks.`)];
    },
  };

  /* ── 말풍선 ── */
  let on = null;
  function close() { if (!on) return; clearTimeout(on.a); clearTimeout(on.b); on.n.remove(); on.t.removeAttribute("aria-describedby"); on = null; }
  function open(t, x) {
    close(); if (!x) return; css();
    const n = document.createElement("div"); n.id = "bbTip"; n.setAttribute("role", "status"); n.setAttribute("data-noi18n", "");
    n.innerHTML = `<b>${x[0]}</b><p>${x[1]}</p>${x[2] ? `<small>${x[2]}</small>` : ""}<i></i>`; document.body.appendChild(n); place(n, t);
    t.setAttribute("aria-describedby", "bbTip"); on = { n, t, a: setTimeout(() => n.classList.add("off"), 2780), b: setTimeout(close, 3000) };
  }
  function place(n, t) {
    const r = t.getBoundingClientRect(), w = n.offsetWidth, h = n.offsetHeight, vw = document.documentElement.clientWidth, cx = r.left + r.width / 2, L = Math.max(10, Math.min(vw - w - 10, cx - w / 2)), hd = document.querySelector("header"), hb = hd && getComputedStyle(hd).position === "sticky" ? hd.getBoundingClientRect().bottom : 0, up = r.top - h - 10 >= hb + 6;
    n.classList.toggle("dn", !up); n.style.left = L + scrollX + "px"; n.style.top = (up ? r.top - h - 9 : r.bottom + 9) + scrollY + "px"; n.lastChild.style.left = Math.max(16, Math.min(w - 16, cx - L)) + "px";
  }
  const hit = e => { const p = (e.composedPath && e.composedPath()[0]) || e.target; return p && p.closest ? p.closest("[data-bb]") : null; };
  document.addEventListener("click", e => {
    const t = hit(e); if (!t) { if (on) close(); return; }
    e.preventDefault(); e.stopPropagation(); if (on && on.t === t) return close(); close();
    const f = R[t.dataset.bb]; if (!f) return; let done = false; Promise.resolve(window.__ED ? 0 : dash().catch(() => 0)).then(() => f(t)).then(x => { if (!done && t.isConnected) { done = true; open(t, x); } }).catch(() => {});
  }, true);
  document.addEventListener("keydown", e => { if (e.key === "Escape" && on) { e.stopPropagation(); close(); return; } const t = (e.key === "Enter" || e.key === " ") && hit(e); if (t && t.tagName !== "BUTTON") { e.preventDefault(); t.click(); } }, true);
  addEventListener("resize", close);

  /* ── 앞설 테마 유형 ── [자료 id, 이름, 뜻, 근거 이름, 근거 말풍선] */
  const LT = [["lead", "", ["기술적 상승 주도", "Uptrend leaders"], ["지금 잘 오르고 있는 테마", "Themes rising right now"], ["추세 순위", "Trend rank"], "trend"], ["reb", "", ["기술적 반등", "Technical rebound"], ["하락 후 다시 오르기 시작할 가능성이 있는 테마", "Themes that may turn up after a decline"], ["반등 모델", "Rebound model"], "prob"],
    ["opt", "s2", ["옵션 수급 선행", "Options lead"], ["옵션시장에서 먼저 긍정적인 신호가 나타나는 테마", "Themes where options turned positive first"]], ["econ", "c1", ["실물경제 선행", "Real economy lead"], ["산업은 좋아지고 있지만 주가에 덜 반영된 테마", "Improving industries not yet priced in"]],
    ["liq", "s1", ["유동성 선행", "Liquidity lead"], ["자금 유입과 금융환경 개선의 수혜가 예상되는 테마", "Themes likely to benefit from easier money"]], ["ai", "c3", ["AI 종합 예측", "AI composite"], ["여러 지표를 종합했을 때 상대적으로 유망한 테마", "Relatively promising across all indicators"]]];
  const badge = c => (c.obs ? ["ob", "관찰용", "Observation"] : c.adopted ? ["ok", "검증 통과", "Validated"] : ["no", "검증 미통과", "Not validated"]);
  const bbA = (k, id, h, cls) => `<span class="lt-b${cls || ""}" role="button" tabindex="0" data-bb="${k}"${id ? ` data-bbk="${id}"` : ""} data-noi18n>${h}</span>`;
  const NM = n => `<span>${esc(n)}</span>`;
  /* 유형 버튼 — 이름 아래 그 유형의 1위. 첫 화면에 이미 있던 전환 버튼 자리를 그대로 쓴다 */
  const seg = (mode, first) => `<div class="tf2-seg lt-seg" role="tablist" aria-label="${K("앞설 테마 유형", "Leading theme types")}">${LT.map(t => `<button type="button" role="tab" data-tf2="${t[0]}" class="${mode === t[0] ? "on" : ""}" aria-selected="${mode === t[0]}"><span data-noi18n>${K(t[2][0], t[2][1])}</span><b data-lt1="${t[0]}">${t[1] ? "·" : first[t[0]] ? NM(first[t[0]]) : `<span data-noi18n>${K("없음", "none")}</span>`}</b></button>`).join("")}</div>`;
  const desc = id => { const t = LT.find(x => x[0] === id); return `<p class="lt-d"><span data-noi18n>${K(t[3][0], t[3][1])}</span>${t[5] ? bbA(t[5], "", K(t[4][0], t[4][1])) : ""}</p>`; };
  const pane = (mode, id) => `<div data-tf2pane="${id}" data-ltp="${id}"${mode === id ? "" : " hidden"}>${desc(id)}<p class="tkrec-note" data-noi18n>${K("불러오는 중이에요", "Loading…")}</p></div>`;
  const panes = mode => LT.filter(t => t[1]).map(t => pane(mode, t[0])).join("");
  const signal = () => `<p class="lt-sg" data-ltsg></p>`;
  function fill() {
    const box = document.querySelectorAll(".tf2"); if (!box.length) return;
    box.forEach(b => LT.filter(t => t[1]).forEach(t => {
      const c = core(t[1]), p = b.querySelector(`[data-ltp="${t[0]}"]`), f = b.querySelector(`[data-lt1="${t[0]}"]`); if (!p || !f) return; const L = ((c || {}).rows || []).slice(0, 5), g = c && badge(c);
      f.innerHTML = L.length ? NM(L[0].name) : `<span data-noi18n>${K("없음", "none")}</span>`;
      p.innerHTML = `<p class="lt-d"><span data-noi18n>${K(t[3][0], t[3][1])}</span>${g ? bbA(g[0], c.id, K(g[1], g[2]), g[0] === "ok" ? " ok" : "") : ""}</p>${L.length ? `<ol class="lt-l">${L.map(r => `<li><span class="tf2-rk" data-noi18n>${K(r.rank + "위", r.rank)}</span><div><b>${NM(r.name)}</b><small>${(r.why || []).slice(0, 1).map(x => NM(x)).join("")}</small></div><em data-noi18n>${r.prev == null ? "" : r.prev === r.rank ? K("유지", "same") : `${r.prev}→${r.rank}`}</em></li>`).join("")}</ol><p class="tkrec-note" data-noi18n>${K(`${md(c.asof)} 미국장 마감 기준 · 매수 신호가 아니에요`, `US close ${md(c.asof)} · Not a buy signal`)}</p>` : `<p class="tkrec-note" data-noi18n>${K("지금 조건을 만족하는 테마가 없어요", "No theme meets the conditions now")}</p>`}`;
    }));
    const c = core("c3"), pk = c ? (c.rows || []).filter(r => r.pick) : [];
    document.querySelectorAll("[data-ltsg]").forEach(n => { n.innerHTML = c ? `<b data-noi18n>${K("정식 투자 신호", "Actual signal")}</b> ${pk.length ? pk.map(r => NM(r.name)).join(", ") : `<span data-noi18n>${K("지금은 없어요", "None right now")}</span>${bbA("wait", "", K(ai(c).k, ai(c).e))}`}` : ""; });
  }
  let tried = false;
  function need() { if (window.__ED) { fill(); return; } if (tried) return; tried = true; css(); dash().then(() => (window.afterPress || (f => f()))(fill)).catch(() => { tried = false; document.querySelectorAll("[data-ltp]").forEach(p => { const q = p.querySelector(".tkrec-note"); if (q) q.textContent = K("자료를 불러오지 못했어요", "Could not load the data"); }); }); }

  function css() {
    if (document.getElementById("bbCss")) return; const s = document.createElement("style"); s.id = "bbCss";
    s.textContent = `[data-bb]{cursor:pointer;-webkit-tap-highlight-color:transparent}[data-bb]:focus-visible{outline:2px solid var(--focus,#3182f6);outline-offset:2px;border-radius:6px}
#bbTip{position:absolute;z-index:9998;width:max-content;max-width:min(292px,calc(100vw - 20px));padding:12px 14px;border-radius:14px;background:#fff;color:#191f28;border:1px solid #e1e5ea;box-shadow:0 8px 24px rgba(25,31,40,.14);font-size:13.5px;line-height:1.55;letter-spacing:-.02em;word-break:keep-all;overflow-wrap:anywhere;animation:bbIn .16s ease-out;transition:opacity .2s}
#bbTip.off{opacity:0}#bbTip b{display:block;font-size:13px;font-weight:600;margin-bottom:2px}#bbTip p{margin:0}#bbTip small{display:block;margin-top:6px;font-size:12px;line-height:1.5;color:#6b7684}
#bbTip>i{position:absolute;bottom:-6px;width:10px;height:10px;margin-left:-5px;background:inherit;border:solid #e1e5ea;border-width:0 1px 1px 0;transform:rotate(45deg)}#bbTip.dn>i{bottom:auto;top:-6px;border-width:1px 0 0 1px}
@keyframes bbIn{from{opacity:0;transform:translateY(3px)}}@media (prefers-reduced-motion:reduce){#bbTip{animation:none}}html[data-theme="dark"] #bbTip{background:#26303f;color:#f1f4f8;border-color:#3d495b}html[data-theme="dark"] #bbTip>i{border-color:#3d495b}html[data-theme="dark"] #bbTip small{color:#b1bbca}
.lt-seg{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));border-radius:14px;gap:3px;padding:3px}.lt-seg button{display:flex;flex-direction:column;justify-content:flex-start;gap:2px;padding:8px 4px;border-radius:11px;font-size:11.5px;font-weight:500;line-height:1.35;word-break:keep-all}.lt-seg button b{font-size:12.5px;font-weight:700;color:var(--ink);overflow-wrap:anywhere}
.lt-d{display:flex;flex-wrap:wrap;align-items:center;gap:4px 8px;margin:4px 0 2px;font-size:12.5px;line-height:1.5;color:var(--muted)}.lt-b{display:inline-block;padding:1px 8px;border:1px solid var(--line);border-radius:999px;font-size:11.5px;color:var(--muted);white-space:nowrap}.lt-b.ok{color:var(--oe-positive,#1b7f57);border-color:currentColor}html[data-theme="dark"] .lt-b.ok{color:#4cc38a}
.lt-l{list-style:none;margin:0;padding:0}.lt-l li{display:flex;align-items:center;gap:8px;padding:9px 0;border-top:1px solid var(--line)}.lt-l li:first-child{border-top:0}.lt-l li>div{flex:1;min-width:0}.lt-l b{display:block;font-size:14px;font-weight:700;color:var(--ink);line-height:1.35}.lt-l small{display:block;font-size:11.5px;color:var(--muted);line-height:1.45}.lt-l em{flex:none;font-style:normal;font-size:12px;color:var(--muted);font-variant-numeric:tabular-nums}
.lt-sg{display:flex;flex-wrap:wrap;align-items:center;gap:4px 8px;margin:12px 0 0;padding-top:11px;border-top:1px solid var(--line);font-size:12.5px;color:var(--muted)}.lt-sg:empty{display:none}.lt-sg b{color:var(--ink);font-weight:700}`;
    document.head.appendChild(s);
  }
  css();
  /* 오래 열어 둔 화면으로 돌아오면(20분 뒤) 요약 파일이 새로 나왔는지 한 번 보고, 바뀌었으면 첫 화면·옵션·경제 탭에도 알린다(ss-dash) */
  let at = Date.now();
  document.addEventListener("visibilitychange", () => {
    if (document.hidden || !window.__ED || Date.now() - at < 12e5) return; at = Date.now();
    fetch("https://raw.githubusercontent.com/ShouldIBuyThis/stock-signals/main/backtest/econ_dash.json", { cache: "no-cache" }).then(r => (r.ok ? r.json() : null)).then(j => {
      if (!j || !j.market || j.generated_utc === window.__ED.generated_utc) return;
      (window.afterPress || (f => f()))(() => { window.__ED = j; fill(); document.dispatchEvent(new CustomEvent("ss-dash", { detail: j })); });
    }).catch(() => {});
  });
  window.BB = { open, close, reg: R, dash, late, ai }; window.LT = { ids: LT.map(t => t[0]), seg, desc, panes, signal, need, fill };
})();
