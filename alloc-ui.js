/* 자금 배분 비교 — 도움말 '모의매매 로봇' 목록 맨 아래에 접어 둔 칸. 펼칠 때만 backtest/alloc_study.json을 받는다.
   · 숫자는 tools/al-lab.py가 과거 가격으로 돌린 값 그대로다. 기존 로봇의 규칙·기록·성적은 읽지도 바꾸지도 않는다.
   · 금액은 시험에 쓴 가정이다. 투자 권유로 읽히는 문구를 쓰지 않는다. */
(() => {
  "use strict";
  if (window.AllocUI) return;
  const E = v => String(v).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const pc = (v, n = 1) => `${v > 0 ? "+" : v < 0 ? "−" : ""}${Math.abs(v * 100).toFixed(n)}%`, cl = v => v > 0 ? "up" : v < 0 ? "dn" : "", man = v => Math.round(v).toLocaleString("en-US");
  const ARM = ["등급만", "등급+조건", "엄격", "과거 성과", "위험 똑같이"], PER = ["고르기", "되짚기"], PN = ["2017~2021년", "2022~2026년"], MET = ["단순", "분할"], MN = ["10일 보유", "나눠 사고팔기"], BASE = { 황금: 1000, 기회: 700, 정밀: 400, 매수: 200 };
  const SAY = [
    "황금 1,000만, 기회 700만, 정밀 400만, 매수 200만 원으로 나눴어요.",
    "등급 금액에서 시작해 조건에 따라 한 칸씩 올리거나 내려요.",
    "적중률·과거 수익·교차가 모두 좋을 때만 투자해요.",
    "같은 등급의 지난 성과가 좋을수록 많이 넣어요.",
    "많이 흔들리는 종목일수록 적게 넣어요."
  ];
  const CSS = `
.al{margin-top:14px}.al .hd{min-height:60px}.al .hd svg{width:16px;height:16px;flex:none;fill:none;stroke:var(--sub);stroke-width:1.8}.al .hd[aria-expanded=true] svg{transform:rotate(180deg)}
.al .top{font-size:16.5px;font-weight:700;line-height:1.45;margin:2px 0 4px}.al .bd>.s{margin-bottom:12px}
.al .arm{display:flex;flex-wrap:wrap;gap:6px;margin:0 0 8px}.al .arm button{min-height:40px;padding:0 13px;border-radius:12px;background:var(--s2);color:var(--sub);font-size:14px}.al .arm button[aria-pressed=true]{background:var(--btn);color:#fff;font-weight:600}
.al .two{display:grid;gap:0 10px}.al .sg{margin:0 0 8px}
.al .cp{width:100%;border-collapse:collapse;margin:10px 0 4px;font-variant-numeric:tabular-nums}.al .cp th,.al .cp td{padding:9px 0;border-top:1px solid var(--ln);text-align:right;font-size:15px;line-height:1.35}.al .cp td,.al .cp thead th+th{padding-left:12px}.al .cp thead th{white-space:nowrap}.al .cp th:first-child{text-align:left;font-weight:400;color:var(--sub);font-size:14px}.al .cp thead th{border-top:0;color:var(--sub);font-size:13.5px;font-weight:600;padding:4px 0 7px}.al .cp td:last-child{font-weight:700}
.al .cp thead i{display:inline-block;width:14px;height:3px;border-radius:2px;margin-right:6px;vertical-align:3px}
.al .rs{margin:0 0 6px;font-size:13.5px;color:var(--sub)}.al .rs em{display:inline-block;margin-right:7px;padding:2px 8px;border-radius:7px;background:var(--s2);color:var(--ink);font-style:normal;font-weight:600;font-size:13px}.al .k4{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));margin:12px 0 6px;border-radius:14px;background:var(--s2);font-variant-numeric:tabular-nums}.al .k4>div{padding:11px 14px;min-width:0}.al .k4>div:nth-child(even){border-left:1px solid var(--ln)}.al .k4>div:nth-child(n+3){border-top:1px solid var(--ln)}.al .k4 span{display:block;font-size:13.5px;color:var(--sub)}.al .k4 b{display:block;font-size:20px;line-height:1.35;letter-spacing:-.03em}.al .k4 small{font-size:13px;color:var(--sub)}.al .nt{background:var(--s2);border-radius:13px;padding:11px 13px;margin:10px 0 4px;font-size:14.5px;line-height:1.55}.al .nt p+p{margin-top:4px;color:var(--sub);font-size:14px}
.al .cx{margin-top:12px}.al .lg2{display:flex;flex-wrap:wrap;gap:2px 14px;white-space:nowrap;font-size:13.5px;color:var(--sub);min-height:22px;font-variant-numeric:tabular-nums}.al .lg2 b{color:var(--ink)}.al .lg2 i{display:inline-block;width:14px;height:3px;border-radius:2px;margin-right:6px;vertical-align:3px}
.al .cx svg{display:block;width:100%;overflow:visible;touch-action:pan-y}.al .cx text{fill:var(--sub);font-size:12px}
.al .rw2{display:flex;align-items:baseline;gap:10px;padding:10px 0;border-top:1px solid var(--ln)}.al .rw2:first-child{border-top:0}.al .rw2>span{flex:1}.al .rw2 b{display:block;font-size:15px}.al .rw2 small{display:block;color:var(--sub);font-size:13.5px;line-height:1.45}.al .rw2>i{font-style:normal;text-align:right;font-weight:700;font-variant-numeric:tabular-nums;white-space:nowrap}.al .rw2>i small{font-weight:400}.al .rw2>i small.up{color:var(--up)}.al .rw2>i small.dn{color:var(--dn)}
.al .vt{width:100%;border-collapse:collapse}.al .vt th,.al .vt td{border-top:1px solid var(--ln);padding:9px 0;font-size:14.5px;text-align:center}.al .vt th:first-child{text-align:left;font-weight:400}.al .vt thead th{border-top:0;color:var(--sub);font-size:13.5px;font-weight:400;padding-top:0}.al .vt .ok{color:var(--ac);font-weight:700}.al .vt td{color:var(--sub)}
@container rl (min-width:560px){.al .k4{grid-template-columns:repeat(4,minmax(0,1fr))}.al .k4>div:nth-child(n+2){border-left:1px solid var(--ln)}.al .k4>div:nth-child(n+3){border-top:0}.al .two{grid-template-columns:1fr 1fr}.al .wide{display:grid;grid-template-columns:1.1fr 1fr;gap:0 24px;align-items:start}}`;
  /* 이 신호에 등급+조건 규칙을 대면 얼마가 되는지, 이유를 자료 값에서 다시 만든다 */
  function why(x) {
    const L = [`${x.g} ${man(BASE[x.g])}만`], smp = x.past != null, up = smp && x.h >= 60 && x.past > 0, dn = smp && (x.h < 50 || x.past <= 0);
    if (up) L.push(`적중률 ${Math.round(x.h)}% ↑`); if (dn) L.push(x.past <= 0 ? "과거 수익 마이너스 ↓" : `적중률 ${Math.round(x.h)}% ↓`);
    if (x.x) L.push("교차 충족 ↑"); if (x.w) L.push("약한 시장 ↓");
    const k = [0, 200, 400, 700, 1000], c = Math.max(0, Math.min(4, k.indexOf(BASE[x.g]) + up - dn + x.x - x.w)), a = x.a[1]; if (a < k[c]) L.push(!smp ? "표본 부족 상한" : x.lev ? "레버리지·변동폭 상한" : "변동폭 상한"); return L.join(" · ");
  }
  function mount(host, D, name) {
    const S = { a: 1, m: 0, p: 1, at: null }; let W = 0;
    const st = document.createElement("style"); st.textContent = CSS; host.before(st); host.classList.add("rl"); host.innerHTML = '<div class="al"></div>'; const el = host.firstChild, key = () => `${MET[S.m]}|${PER[S.p]}`;
    const seg = (k, A) => `<div class="sg" role="group">${A.map((t, i) => `<button type="button" data-${k}="${i}" aria-pressed="${S[k] === i}">${t}</button>`).join("")}</div>`, C0 = "var(--q)", C1 = "var(--m2)";
    function chart() {
      const b = el.querySelector(".cx"); if (!b) return; const w = W = Math.max(240, Math.round(b.clientWidth)), h = 168, A = D.curve[key()], V = [A[0], A[1 + S.a]], n = V[0].length, all = V[0].concat(V[1], 1), lo = Math.min(...all), hi = Math.max(...all), pad = (hi - lo) * .08 || .05, y0 = lo - pad, y1 = hi + pad, L = 44, X = i => L + (w - L - 6) * i / (n - 1), Y = v => 8 + (h - 32) * (y1 - v) / (y1 - y0);
      const step = [.05, .1, .2, .25, .5].find(s => (y1 - y0) / s <= 5) || 1, T = []; for (let v = Math.ceil(y0 / step) * step; v <= y1; v += step) T.push(v); const y = S.p ? 2022 : 2017, at = S.at == null ? n - 1 : S.at, line = (v, c, d) => `<path d="M${v.map((q, i) => `${X(i).toFixed(1)} ${Y(q).toFixed(1)}`).join("L")}" fill="none" stroke="${c}" stroke-width="${d}" stroke-linejoin="round" stroke-linecap="round"/>`;
      const mth = at === n - 1 ? "끝난 뒤" : `${y + Math.floor(at / 12)}년 ${at % 12 + 1}월`;
      b.innerHTML = `<div class="lg2"><span>${mth}</span><span><i style="background:${C0}"></i>정액 <b>${man(V[0][at] * 5000)}만</b></span><span><i style="background:${C1}"></i>${ARM[S.a]} <b>${man(V[1][at] * 5000)}만</b></span></div><svg viewBox="0 0 ${w} ${h}" height="${h}" role="img" aria-label="시작 5,000만 원에서 정액은 ${man(V[0][n - 1] * 5000)}만 원, ${ARM[S.a]}은 ${man(V[1][n - 1] * 5000)}만 원">${T.map(v => `<path d="M${L} ${Y(v).toFixed(1)}H${w - 6}" stroke="var(--ln)" stroke-width="${Math.abs(v - 1) < 1e-9 ? 1.6 : 1}"/><text x="${L - 6}" y="${(Y(v) + 4).toFixed(1)}" text-anchor="end">${man(v * 5000)}</text>`).join("")}${[0, 1, 2, 3, 4].map(i => `<text x="${X(i * 12 + 5.5).toFixed(1)}" y="${h - 5}" text-anchor="middle">${y + i}</text>`).join("")}${line(V[0], C0, 2)}${line(V[1], C1, 2.4)}${S.at == null ? "" : `<path d="M${X(at).toFixed(1)} 8V${h - 24}" stroke="var(--sub)" stroke-dasharray="3 3"/>`}${V.map((v, i) => `<circle cx="${X(at).toFixed(1)}" cy="${Y(v[at]).toFixed(1)}" r="4" fill="${i ? C1 : C0}" stroke="var(--sf)" stroke-width="2"/>`).join("")}</svg>`;
      const s = b.querySelector("svg"), mv = e => { const r = s.getBoundingClientRect(), i = Math.round((e.clientX - r.left - L) / (w - L - 6) * (n - 1)), v = Math.max(0, Math.min(n - 1, i)); if (v !== S.at) { S.at = v; chart(); } }; s.onpointermove = mv; s.onpointerdown = mv;
    }
    function body() {
      const s = D.sum[key()], a = 1 + S.a, row = (t, f, c) => `<tr><th scope="row">${t}</th>${[0, a].map(i => `<td${c ? ` class="${c(i)}"` : ""}>${f(i)}</td>`).join("")}</tr>`, b = Math.round(s.beat500[a] * 40), X = D.mix[key()], md = Math.round(X.dbeat[S.a] * 40), wn = Math.round(D.won[MET[S.m]][S.a][0] * 1e3) * 10;
      const end = i => D.curve[key()][i].slice(-1)[0] * 5000, big = (t, f, c) => `<div><span>${t}</span><b${c ? ` class="${c(a)}"` : ""}>${f(a)}</b><small>정액 ${f(0)}</small></div>`;
      return `<p class="rs"><em>과거 시험</em>실제 손익 아님 · 로봇 미적용</p><p class="top">금액을 다르게 넣어도 수익이 확실히 낫다는 근거는 없었어요</p>
<div class="arm" role="group" aria-label="차등 방식">${ARM.map((t, i) => `<button type="button" data-a="${i}" aria-pressed="${S.a === i}">${t}</button>`).join("")}</div>
<div class="two">${seg("m", MN)}${seg("p", PN)}</div>
<div class="k4">${big("최종 자산", i => man(end(i)) + "만")}${big("수익률", i => pc(s.ret[i]), i => cl(s.ret[i]))}${big("최대 낙폭", i => `−${(s.mdd[i] * 100).toFixed(1)}%`)}${big("승률", i => `${(s.win[i] * 100).toFixed(1)}%`)}</div>
<div class="cx"></div>
<details class="fold"><summary>숫자 더 보기</summary><div><table class="cp"><thead><tr><th></th><th><i style="background:${C0}"></i>정액 500만</th><th><i style="background:${C1}"></i>${ARM[S.a]}</th></tr></thead><tbody>${row("손익비", i => s.rr[i].toFixed(2))}${row("현금 비중", i => `${Math.round(s.cash[i] * 100)}%`)}${row("거래 수", i => `${man(s.n[i])}번`)}${row("한 번에 잃은 최대 금액", i => `${man(-s.worst[i])}만 원`)}</tbody></table>
<div class="nt"><p>40묶음 가운데 <b>${b}묶음</b>에서 정액보다 수익이 높았어요.</p><p>신호 한 번에 넣은 돈 100만 원당 수익은 정액보다 <b>${man(Math.abs(wn))}원 ${wn < 0 ? "적었어요" : "많았어요"}</b>. 두 기간을 합친 값이에요.</p><p>현금 비중을 똑같이 맞추면 낙폭이 더 작은 건 ${md}묶음이에요.</p></div></div></details>
<details class="fold"><summary>계산 규칙</summary><div><p class="s">${SAY[S.a]}</p><p class="s">시작 5,000만 원 · ${man(D.pool)}종목에서 무작위로 뽑은 40묶음의 가운데값이에요.</p></div></details>
<details class="fold"><summary>등급+조건 금액 정하는 순서</summary><div><ol class="st"><li data-i="1"><b>등급 금액</b><span>황금 1,000만 · 기회 700만 · 정밀 400만 · 매수 200만 원</span></li><li data-i="2"><b>한 칸 올리기</b><span>적중률 60% 이상이고 과거 평균 수익이 플러스일 때, 교차를 충족했을 때</span></li><li data-i="3"><b>한 칸 내리기</b><span>적중률 50% 미만이거나 과거 평균 수익이 마이너스일 때, 지수가 약할 때</span></li><li data-i="4"><b>상한</b><span>표본 15건 미만과 레버리지는 400만, 같은 업종은 1,500만, 레버리지 합계는 1,000만 원까지</span></li><li data-i="5"><b>투자 안 함</b><span>200만 원보다 작아지면 건너뛰어요</span></li></ol></div></details>
<details class="fold"><summary>지난 신호에 대 보기</summary><div><p class="s">관심종목에서 결과가 나온 가장 최근 신호 ${D.ex.length}건이에요. 등급+조건, 10일 보유 기준이에요.</p>${D.ex.map(x => `<div class="rw2"><span><b>${E(name(x.t))}</b><small>${Math.floor(x.d / 100) % 100}/${x.d % 100} · ${E(why(x))}</small></span><i>${x.a[1] ? man(x.a[1]) + "만" : "투자 안 함"}<small class="${cl(x.r)}">${pc(x.r / 100)}</small></i></div>`).join("")}</div></details>
<details class="fold"><summary>검증 결과</summary><div><table class="vt"><thead><tr><th></th><th>수익 개선</th><th>낙폭 개선</th></tr></thead><tbody>${MET.map((m, j) => ARM.map((t, i) => `<tr><th scope="row">${t} <small class="s">${MN[j]}</small></th>${D.test[m][i].map(v => `<td class="${v > 1 ? "ok" : ""}">${["미통과", "엇갈림", "통과"][v]}</td>`).join("")}</tr>`).join("")).join("")}</tbody></table><p class="s" style="margin-top:10px">종목을 두 번 따로 뽑아 확인했어요. 엇갈림은 한 번만 통과했다는 뜻이에요. 이미 써 본 자료라 새로운 확인은 앞으로의 신호로 해야 해요. 상장폐지 종목은 빠져 있어요.</p></div></details>`;
    }
    function draw() { const o = [...el.querySelectorAll("details")].map(d => d.open); el.innerHTML = `<section class="card"><div class="bd" style="padding-top:14px">${body()}</div></section>`; el.querySelectorAll("details").forEach((d, i) => { d.open = !!o[i]; }); chart(); }
    el.addEventListener("click", e => { const b = e.target.closest("button"); if (!b) return; const f = Object.keys(b.dataset)[0]; if (!f) return; S[f] = +b.dataset[f]; S.at = null; draw(); const n = el.querySelector(`[data-${f}="${S[f]}"]`); if (n) n.focus({ preventScroll: true }); });
    draw(); new ResizeObserver(() => { const b = el.querySelector(".cx"); if (b && b.clientWidth && Math.max(240, Math.round(b.clientWidth)) !== W) chart(); }).observe(host);
  }
  window.AllocUI = { mount };
})();
