/* tension-ui.js — '세계 긴장도 ⓘ' 팝업(과거 사례와 시장 반응). ⓘ를 누를 때만 받는다(newsbanner.js의 작은 불러오기).
   - 보여 주기 전용이다. 긴장도 산식·구간, 매수 신호, 순위, 원장을 읽거나 바꾸지 않는다.
   - 자료 backtest/tension_cases.json(만드는 곳 tools/gt-cases.py · 기준 고정 문서 docs/2026-12-31-tension-cases-prereg.md).
   - 세 가지를 섞지 않는다: '그때 기록'(사이트가 그날 저장한 값) / '당시 공개본'(제공처의 날짜 붙은 파일) / '다시 계산'(지금 파일로 계산한 값).
   - 전쟁이나 주가를 맞히는 신호로 적지 않는다. 높았지만 별일 없던 때와 전체 횟수를 함께 보여 준다. */
(function () {
  "use strict";
  if (window.tensionOpen) return;
  const en = window.__LANG === "en", K = (a, b) => (en ? b : a), F = "backtest/tension_cases.json";
  const esc = s => String(s).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`), ok = v => typeof v === "number" && isFinite(v);
  const EV = { sep11: "9/11 attacks", iraq: "Iraq War", crimea: "Russia moves into Crimea", soleimani: "US strike on Soleimani", ukraine: "Russia–Ukraine war", gaza: "Israel–Hamas war", iran1: "Iran attacks Israel", iran2: "Iran's second attack on Israel", war12: "Israel–Iran 12-day war", venezuela: "US strikes on Venezuela", iranwar: "US–Israel strikes on Iran", cuba: "US strike on Cuba" };
  const MK = [["sp", "S&P500", "S&P 500"], ["nq", "나스닥", "Nasdaq"], ["gold", "금", "Gold"], ["oil", "유가(WTI)", "Oil (WTI)"]];
  const LV = K(["낮음", "보통", "주의", "높음", "매우 높음"], ["Low", "Normal", "Caution", "High", "Very high"]), lv = p => LV[p < 20 ? 0 : p < 60 ? 1 : p < 80 ? 2 : p < 95 ? 3 : 4];   // 첫 화면 게이지와 같은 구간
  const dot = d => `${d.slice(0, 4)}.${+d.slice(5, 7)}.${+d.slice(8, 10)}`, md = d => `${+d.slice(5, 7)}/${+d.slice(8, 10)}`;
  const pc = (v, n = 1) => { const a = Math.abs(v).toFixed(n); return `${+a === 0 ? "" : v > 0 ? "+" : "−"}${a}%`; }, ud = v => (Math.abs(v) < 0.05 ? "" : v > 0 ? "up" : "dn");
  /* 사건 전 값: 그날 저장된 기록(당시 공개본과 같은 값)이 있으면 그것, 없으면 다시 계산한 값 */
  const rec = (J, x) => { const s = (J.site || []).filter(a => a.saved < x.day).pop(); return s && Math.abs(new Date(x.day) - new Date(s.saved)) < 14 * 864e5 ? s : null; };
  const before = (J, x) => { const s = rec(J, x); return s ? { p: s.p, real: true, s } : x.re ? { p: x.re.p, real: false } : null; };

  const CSS = `.tnsn-w{position:fixed;inset:0;z-index:66;background:rgba(15,23,42,.42);display:flex;align-items:flex-end;justify-content:center;animation:tnsnF .15s ease-out}@keyframes tnsnF{from{opacity:0}to{opacity:1}}@media (prefers-reduced-motion:reduce){.tnsn-w{animation:none}}
.tnsn{--a:#2f6fd6;--r:#d92f3a;--b:#2f6fd6;display:flex;flex-direction:column;width:100%;max-width:560px;max-height:calc(100% - 28px);background:var(--surface);color:var(--ink);border-radius:20px 20px 0 0;overflow:hidden;font-size:14px;line-height:1.5;letter-spacing:-.02em;font-variant-numeric:tabular-nums;word-break:keep-all}html[data-theme=dark] .tnsn{--a:#82b4ff;--r:#ff8a8f;--b:#82b4ff}
@media (min-width:700px){.tnsn-w{align-items:center}.tnsn{border-radius:20px;max-height:calc(100% - 60px)}}
.tnsn .up{color:var(--r)}.tnsn .dn{color:var(--b)}.tnsn small{font-weight:400;color:var(--muted)}.tnsn p{margin:0}
.tnsn-h{display:flex;align-items:flex-start;gap:8px;padding:16px 18px 10px}.tnsn-h h2{flex:1;margin:0;font-size:19px;font-weight:700;letter-spacing:-.03em;line-height:1.4}.tnsn-h h2:focus{outline:none}.tnsn-x{flex:none;display:grid;place-items:center;width:44px;height:44px;margin:-8px -10px 0 0;border:0;border-radius:12px;background:none;color:var(--muted);cursor:pointer}.tnsn-x svg{width:22px;height:22px;fill:none;stroke:currentColor;stroke-width:1.8;stroke-linecap:round}
.tnsn-b{flex:1;min-height:0;overflow-y:auto;overscroll-behavior:contain;padding:0 18px calc(20px + env(safe-area-inset-bottom))}
.tnsn-n{display:flex;align-items:baseline;gap:7px;font-size:13px;color:var(--muted)}.tnsn-n b{font-size:24px;font-weight:700;letter-spacing:-.03em;color:var(--ink)}.tnsn-n b+span{font-size:14.5px;font-weight:600;color:var(--ink)}.tnsn-n time{margin-left:auto}
.tnsn-sc{display:block;width:100%;height:auto;margin:4px 0 2px;overflow:visible}.tnsn-sc text{font-size:11.5px;fill:var(--muted)}.tnsn-sc .nw{font-weight:700;fill:var(--ink)}.tnsn-sc .rl{font-weight:600;fill:var(--a)}
.tnsn-sc circle{fill:var(--surface);stroke:var(--muted);stroke-width:1.5}.tnsn-sc circle.re{fill:var(--a);stroke:var(--a)}.tnsn-sc circle.on{stroke:var(--ink);stroke-width:2.4}
.tnsn-lg{display:flex;flex-wrap:wrap;gap:3px 14px;font-size:12px;color:var(--muted)}.tnsn-lg svg{margin-right:5px;vertical-align:-1px}
.tnsn-nr{margin-top:8px!important;font-size:13.5px}.tnsn-nr b{font-weight:600}
.tnsn-sg{display:flex;gap:2px;margin:18px 0 2px;padding:3px;border-radius:11px;background:var(--surface2)}.tnsn-sg button{flex:1;min-width:0;min-height:42px;padding:4px 6px;border:0;border-radius:9px;background:none;color:var(--muted);font:inherit;font-size:13.5px;font-weight:600;cursor:pointer}.tnsn-sg button[aria-pressed=true]{background:var(--surface);color:var(--ink);box-shadow:0 1px 3px rgba(20,40,80,.12)}html[data-theme=dark] .tnsn-sg button[aria-pressed=true]{background:var(--line)}
.tnsn-c{display:grid;grid-template-columns:minmax(0,1fr) 62px 74px;gap:8px;align-items:center}.tnsn-cs{padding:8px 20px 4px 0;font-size:12px;color:var(--muted);line-height:1.35}.tnsn-c>:not(:first-child){text-align:right}
.tnsn-e{border-top:1px solid var(--line)}.tnsn-e:last-of-type{border-bottom:1px solid var(--line)}.tnsn-e>button{position:relative;width:100%;padding:11px 20px 11px 0;border:0;background:none;color:inherit;font:inherit;letter-spacing:inherit;text-align:left;cursor:pointer}.tnsn-e>button b{display:block;font-size:14.5px;font-weight:600;line-height:1.4}.tnsn-e>button>span{font-size:15px;font-weight:600;line-height:1.35}.tnsn-e>button>span small{display:block;font-size:12px}.tnsn-e>button small{font-size:12.5px}
.tnsn-e>button::after{content:"";position:absolute;right:3px;top:50%;width:7px;height:7px;margin-top:-6px;border:solid var(--faint);border-width:0 1.6px 1.6px 0;transform:rotate(45deg)}.tnsn-e>button[aria-expanded=true]::after{margin-top:-2px;transform:rotate(225deg)}.tnsn-e small.re{font-weight:600;color:var(--a)}
.tnsn-d{padding:2px 0 16px}.tnsn-d h4{margin:16px 0 4px;font-size:13.5px;font-weight:600}.tnsn-d h4 small{margin-left:5px;font-size:12px}.tnsn-nt{margin:6px 0 0!important;font-size:12.5px;color:var(--muted)}.tnsn-nt b{font-weight:600;color:var(--ink)}
.tnsn-t{width:100%;border-collapse:collapse;font-size:13px}.tnsn-t th{padding:4px 0;border-bottom:1px solid var(--line);font-size:12px;font-weight:500;color:var(--muted);text-align:right;vertical-align:bottom;line-height:1.35}.tnsn-t td{padding:7px 0;border-bottom:1px solid var(--line);text-align:right;white-space:nowrap}.tnsn-t :is(th,td):first-child{text-align:left;white-space:normal}.tnsn-t.fx{table-layout:fixed}.tnsn-t.fx th:first-child{width:21%}.tnsn-t.fx th:last-child{width:19%}.tnsn-t tr.hi td{font-weight:600}.tnsn-t small{font-size:12px}
.tnsn-g{display:block;width:100%;height:auto;overflow:visible;touch-action:pan-y}.tnsn-g text{font-size:11px;fill:var(--muted)}.tnsn-g .rv{font-size:12.5px;font-weight:700;fill:var(--a)}.tnsn-g .ax{stroke:var(--line);stroke-width:1}.tnsn-g .ev{stroke:var(--muted);stroke-width:1;stroke-dasharray:2 3}.tnsn-g .cu{stroke:var(--ink);stroke-width:1;opacity:.45}.tnsn-g .l{fill:none;stroke:var(--muted);stroke-width:2;stroke-linejoin:round;stroke-linecap:round}.tnsn-g .m{stroke:var(--ink);stroke-width:1.8}.tnsn-g .pr{opacity:.4}.tnsn-g circle{fill:var(--a);stroke:var(--surface);stroke-width:2}.tnsn-g circle.z{fill:var(--ink)}
.tnsn-m{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px 16px;margin:8px 0 10px}.tnsn-m>div{min-width:0}.tnsn-m p{display:flex;justify-content:space-between;align-items:baseline;gap:4px;font-size:13px;white-space:nowrap}.tnsn-m p b{font-weight:600}.tnsn-m p span{font-size:12.5px;font-weight:600}.tnsn-m p small{font-size:11.5px}
.tnsn-mo{width:100%;min-height:46px;border:0;background:none;color:var(--muted);font:inherit;font-size:13.5px;font-weight:600;cursor:pointer}
.tnsn-al{margin-top:22px;padding:14px;border-radius:14px;background:var(--surface2)}.tnsn-al h3{margin:0 0 6px;font-size:15px;font-weight:700;letter-spacing:-.03em}.tnsn-al .tnsn-t td,.tnsn-al .tnsn-t th{border-color:var(--line)}
.tnsn-f{margin-top:14px;font-size:12.5px;color:var(--muted)}.tnsn-f p+p{margin-top:5px}.tnsn-f a{color:inherit;text-underline-offset:2px}.tnsn-er{padding:34px 0;text-align:center;color:var(--muted)}.tnsn-er button{display:block;min-height:42px;margin:12px auto 0;padding:0 18px;border:1px solid var(--line);border-radius:12px;background:none;color:var(--ink);font:inherit;font-weight:600;cursor:pointer}
.tnsn :is(button,a):focus-visible{outline:2px solid var(--a);outline-offset:-2px;border-radius:9px}@media (max-width:359px){.tnsn-b{padding-left:15px;padding-right:15px}.tnsn-c{grid-template-columns:minmax(0,1fr) 56px 68px;gap:6px}.tnsn-m{gap:12px 12px}.tnsn-t{font-size:12.5px}}`;
  const st = document.createElement("style"); st.textContent = CSS; document.head.appendChild(st);

  let J = null, W = null, back = null, S = { v: "ev", o: "", now: null };
  const get = (u, ms) => { const c = new AbortController(), t = setTimeout(() => c.abort(), ms); return fetch(u, { signal: c.signal }).then(r => { if (!r.ok) throw new Error(r.status); return r.json(); }).then(j => { if (!Array.isArray(j.events) || !j.events.length) throw new Error("모양이 다름"); return j; }).finally(() => clearTimeout(t)); };
  const load = () => J ? Promise.resolve(J) : get("https://raw.githubusercontent.com/ShouldIBuyThis/stock-signals/main/" + F, 6000).catch(() => get(F, 20000)).then(j => (J = j));

  /* ── 눈금 하나에 지금과 과거를 함께 ── */
  const evs = () => J.events.slice().reverse().map(x => ({ k: x.k, day: x.day, name: en ? EV[x.k] || x.n : x.n, b: before(J, x), x }));
  const MO = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"], cases = () => S.v === "ev" ? evs() : J.quiet.map(x => ({ k: "q" + x.day, day: x.day, name: K(`${x.day.slice(0, 4)}년 ${+x.day.slice(5, 7)}월`, `${MO[+x.day.slice(5, 7) - 1]} ${x.day.slice(0, 4)}`), sub: K(`${md(x.day)}에 ${x.p} 도달`, `reached ${x.p} on ${md(x.day)}`), b: { p: x.p, real: false }, x }));
  /* 그래프는 실제 폭으로 그린다 — 폭이 넓어져도 글자 크기는 그대로 */
  const cw = () => { const b = W.querySelector(".tnsn-b"), c = getComputedStyle(b); return Math.max(260, Math.round(b.clientWidth - parseFloat(c.paddingLeft) - parseFloat(c.paddingRight))); };
  function scale() {
    const w = cw(), x = p => 6 + (w - 12) * p / 100, L = evs().filter(c => c.b), n = S.now, put = {}, dots = [];
    for (const c of L.slice().sort((a, b) => a.b.p - b.b.p)) { const q = Math.round(x(c.b.p) / 11); put[q] = (put[q] || 0) + 1; dots.push([c, x(c.b.p), 34 - (put[q] - 1) * 11]); }
    const real = L.find(c => c.b.real && c.k === "cuba"), up = real ? 34 - (Math.max(...dots.filter(d => Math.abs(d[1] - x(real.b.p)) < 14).map(d => (34 - d[2]) / 11)) + 1) * 11 : 0;
    return `<svg class="tnsn-sc" viewBox="0 ${Math.min(0, up - 6)} ${w} ${66 - Math.min(0, up - 6)}" role="img" aria-label="${K("긴장도 눈금 위의 지금 값과 과거 사례", "Now and past cases on the tension scale")}"><rect x="6" y="42" width="${w - 12}" height="6" rx="3" fill="var(--line)"/>${[20, 60, 80, 95].map(p => `<rect x="${x(p) - 1}" y="42" width="2" height="6" fill="var(--surface)"/>${n && Math.abs(n.p - p) < 11 ? "" : `<text x="${x(p)}" y="62" text-anchor="middle">${p}</text>`}`).join("")}${
      dots.map(([c, a, b]) => `<circle cx="${a.toFixed(1)}" cy="${b}" r="4" class="${c.b.real ? "re" : ""}${S.o === c.k ? " on" : ""}"><title>${esc(c.name)} ${c.b.p}</title></circle>`).join("")}${
      real ? `<text class="rl" x="${Math.min(w - 2, x(real.b.p) + 8)}" y="${up + 3}" text-anchor="middle">${esc(K("쿠바 ", "Cuba "))}${real.b.p}</text>` : ""}${
      n ? `<rect x="${x(n.p) - 1.5}" y="38" width="3" height="14" rx="1.5" fill="var(--ink)"/><text class="nw" x="${x(n.p)}" y="62" text-anchor="middle">${K("지금", "Now")} ${n.p}</text>` : ""}</svg>`;
  }
  function near() {
    const n = S.now; if (!n) return "";
    const c = J.events.map(x => ({ x, b: before(J, x) })).filter(c => c.b).sort((a, b) => Math.abs(a.b.p - n.p) - Math.abs(b.b.p - n.p) || (a.x.day < b.x.day ? 1 : -1))[0];
    return `<p class="tnsn-nr">${K(`지금과 가장 가까운 때는 <b>${esc(c.x.n)}</b> 직전 ${c.b.p}이에요.`, `Closest past level: ${c.b.p}, just before the <b>${esc(EV[c.x.k])}</b>.`)}</p>`;
  }

  /* ── 그래프 ── */
  const line = P => P.map((q, i) => `${i ? "L" : "M"}${q[0].toFixed(1)} ${q[1].toFixed(1)}`).join("");
  function tens(c) {
    const w = cw(), h = 118, T = 12, B = 98, G = c.x.g || [], x = d => 24 + (w - 34) * (d + 60) / 120, y = p => B - (B - T) * p / 100; if (G.length < 2) return "";
    const R = c.b.real ? (J.site || []).map(s => ({ d: Math.round((new Date(s.d) - new Date(c.day)) / 864e5), p: s.p })).filter(s => s.d >= -60 && s.d <= 60) : [];
    return `<svg class="tnsn-g" viewBox="0 0 ${w} ${h}" data-tng="t" role="img" aria-label="${K("사건 앞뒤 60일의 긴장도", "Tension 60 days before and after")}">${[0, 80, 100].map(p => `<path class="ax" d="M24 ${y(p)}H${w - 10}"${p === 80 ? ' stroke-dasharray="3 3"' : ""}/><text x="0" y="${y(p) + 4}">${p}</text>`).join("")}<path class="ev" d="M${x(0)} ${T - 4}V${B}"/><path class="l" d="${line(G.map(q => [x(q[0]), y(q[1])]))}"/>${
      R.map(s => `<circle cx="${x(s.d).toFixed(1)}" cy="${y(s.p).toFixed(1)}" r="5"/><text class="rv" x="${(x(s.d) + (s.d ? -8 : 8)).toFixed(1)}" y="${(y(s.p) + (s.p >= 80 ? -5 : 14)).toFixed(1)}" text-anchor="${s.d ? "end" : "start"}">${s.p}</text>`).join("")}<text x="24" y="${h - 4}">${K("60일 전", "−60 days")}</text><text x="${x(0)}" y="${h - 4}" text-anchor="middle">${md(c.day)}</text><text x="${w - 10}" y="${h - 4}" text-anchor="end">${K("60일 뒤", "+60 days")}</text></svg>`;
  }
  const after = m => ok(m.r[2]) ? [K("20일 뒤", "20 days"), m.r[2]] : m.n > 0 ? [K(`${m.n}일째`, `Day ${m.n}`), m.path[m.path.length - 1]] : [K("아직 없음", "none yet"), null];
  function tile([k, ko, e], c) {
    const m = c.x.m && c.x.m[k]; if (!m) return `<div><p><b>${K(ko, e)}</b><small>${K("자료 없음", "no data")}</small></p></div>`;
    const w = Math.round((cw() - 16) / 2), h = 74, P = m.path, lo = Math.min(0, ...P), hi = Math.max(0, ...P), x = i => 3 + (w - 6) * i / (m.o + 60), y = v => 6 + (h - 12) * (hi - v) / Math.max(hi - lo, 2), [t, v] = after(m), q = P.map((p, i) => [x(i), y(p)]), z = q[ok(m.r[2]) ? m.o + 20 : q.length - 1];
    return `<div data-tnm="${k}"><p><b>${K(ko, e)}</b><span class="${v === null ? "" : ud(v)}"><small>${t}</small>${v === null ? "" : " " + pc(v)}</span></p><svg class="tnsn-g" viewBox="0 0 ${w} ${h}" data-tng="${k}" role="img" aria-label="${K(ko, e)} ${t}${v === null ? "" : " " + pc(v)}"><path class="ax" d="M3 ${y(0).toFixed(1)}H${w - 3}"/><path class="ev" d="M${x(m.o).toFixed(1)} 2V${h - 2}"/><path class="l m pr" d="${line(q.slice(0, m.o + 1))}"/><path class="l m" d="${line(q.slice(m.o))}"/><circle class="z" cx="${z[0].toFixed(1)}" cy="${z[1].toFixed(1)}" r="3.6"/></svg></div>`;
  }
  function detail(c) {
    const m0 = c.x.m.sp, L = [1, 5, 20, 60], r = rec(J, c.x), same = c.x.re_same;
    const src = S.v !== "ev" ? `<p class="tnsn-nt">${K("다시 계산한 값이에요. 당시 화면에서 본 숫자와 다를 수 있어요.", "Recalculated value; it may differ from what was shown at the time.")}</p>`
      : c.b.real ? `<table class="tnsn-t"><thead><tr><th>${K("자료 공개일", "Data released")}</th><th>${K("사이트 저장일", "Saved here")}</th><th>${K("긴장도", "Tension")}</th></tr></thead><tbody>${J.site.filter(s => s.saved <= c.day || new Date(s.saved) - new Date(c.day) < 8 * 864e5).slice(-4).map(s => `<tr${s === r ? ' class="hi"' : ""}><td>${dot(s.d)}</td><td>${dot(s.saved)}</td><td>${s.p}${s === r ? ` <small>${K("사건 전 마지막", "last before")}</small>` : ""}</td></tr>`).join("")}</tbody></table>${same && same.p !== r.p ? `<p class="tnsn-nt">${K(`<b>${r.p}은 처음 공개된 잠정치예요.</b> 제공처가 자료를 고친 뒤 같은 날을 다시 계산하면 ${same.p}이에요.`, `<b>${r.p} was the first, provisional figure.</b> After the provider's revisions the same date now gives ${same.p}.`)}</p>` : ""}`
      : `<p class="tnsn-nt">${K("그때 저장해 둔 기록이 없어 지금 자료로 다시 계산했어요. 당시 화면에서 본 숫자와 다를 수 있어요.", "No record was saved at the time, so this is recalculated from today's data and may differ from what was shown then.")}</p>`;
    return `<div class="tnsn-d">${src}<h4>${K("긴장도 흐름", "Tension")}</h4>${tens(c)}<div class="tnsn-lg"><span><svg width="14" height="9" aria-hidden="true"><path d="M0 4.5H14" style="stroke:var(--muted)" stroke-width="2"/></svg>${K("다시 계산한 값", "Recalculated")}</span>${c.b.real ? `<span><svg width="9" height="9" aria-hidden="true"><circle cx="4.5" cy="4.5" r="4" style="fill:var(--a)"/></svg>${K("그때 저장한 기록", "Saved at the time")}</span>` : ""}</div>
      <h4>${K("시장 반응", "Market reaction")}<small>${K(`${dot(m0.base)} 종가 기준`, `from the ${dot(m0.base)} close`)}</small></h4><div class="tnsn-m">${MK.map(k => tile(k, c)).join("")}</div><p class="tnsn-nt">${K("점선 왼쪽은 그 전 20거래일, 오른쪽은 뒤 60거래일이에요. 칸마다 눈금이 달라요.", "Left of the dotted line: prior 20 sessions; right: next 60. Each panel has its own scale.")}</p>
      <table class="tnsn-t fx"><thead><tr><th>${K("거래일 뒤", "Sessions")}</th>${L.map(n => `<th>${K(n + "일", n)}</th>`).join("")}<th>${K("20일 안<br>최대 하락", "Max drop<br>in 20")}</th></tr></thead><tbody>${MK.map(([k, ko, e]) => { const m = c.x.m[k]; return `<tr><td>${K(ko, e)}</td>${L.map((n, i) => m && ok(m.r[i]) ? `<td class="${ud(m.r[i])}">${pc(m.r[i])}</td>` : "<td><small>–</small></td>").join("")}<td class="${m && ok(m.dd) ? ud(m.dd) : ""}">${m && ok(m.dd) ? pc(m.dd) : "–"}</td></tr>`; }).join("")}</tbody></table>${ok(m0.r[3]) ? "" : `<p class="tnsn-nt">${K("아직 지나지 않은 기간은 비워 뒀어요.", "Periods that have not passed yet are left blank.")}</p>`}</div>`;
  }
  function rows() {
    const A = cases(), ev = S.v === "ev", N = ev && !S.all && !A.slice(8).some(c => c.k === S.o) ? 8 : A.length, H = ev ? 20 : 60, col = m => ev ? after(m) : ["", ok(m.r[3]) ? m.r[3] : null];
    return `${ev ? "" : `<p class="tnsn-nt">${K(`80 이상으로 오른 ${J.ep.length}번 중 ${J.ep.filter(e => e[6]).length}번은 60거래일 뒤 S&amp;P500이 올랐고, 그동안 5% 넘게 내린 적도 없었어요. 그중 최근 ${A.length}번이에요.`, `In ${J.ep.filter(e => e[6]).length} of ${J.ep.length} rises to 80+, the S&amp;P 500 was higher 60 sessions later and never fell more than 5%. These are the latest ${A.length}.`)}</p>`}<div class="tnsn-c tnsn-cs"><span>${K("최근 것부터", "Newest first")}</span><span>${S.v === "ev" ? K("사건 전<br>긴장도", "Tension<br>before") : K("긴장도", "Tension")}</span><span>S&amp;P500<br>${K(H + "거래일 뒤", H + " sessions")}</span></div>${A.slice(0, N).map(c => { const [t, v] = col(c.x.m.sp), on = S.o === c.k; return `<div class="tnsn-e"><button type="button" class="tnsn-c" data-tno="${c.k}" aria-expanded="${on}"><span><b>${esc(c.name)}</b><small>${c.sub || dot(c.day)}</small></span><span>${c.b ? c.b.p : "–"}<small${c.b && c.b.real ? ' class="re"' : ""}>${c.b && c.b.real ? K("그때 기록", "saved") : K("다시 계산", "recalc.")}</small></span><span class="${v === null ? "" : ud(v)}">${v === null ? "–" : pc(v)}${ok(c.x.m.sp.r[2]) ? "" : `<small>${t}</small>`}</span></button>${on ? detail(c) : ""}</div>`; }).join("")}${N < A.length ? `<button type="button" class="tnsn-mo" data-tna="1">${K(`이전 사건 ${A.length - N}건 더 보기`, `Show ${A.length - N} earlier events`)}</button>` : ""}`;
  }
  function all() {
    const R = J.rate, B = J.base, E = J.events.map(x => before(J, x)).filter(Boolean), low = E.filter(b => b.p < 80).length, hit = J.ep.filter(e => e[5].length).length, row = (t, a, b) => `<tr><td>${t}</td><td>${Math.round(a)}%</td><td>${Math.round(b)}%</td></tr>`;
    return `<div class="tnsn-al"><h3>${K(`80 이상으로 오른 ${J.ep.length}번을 모두 세면`, `All ${J.ep.length} times it rose to 80+`)}</h3><table class="tnsn-t"><thead><tr><th>${K("S&amp;P500 60거래일", "S&amp;P 500, 60 sessions")}</th><th>${K("80 이상", "At 80+")}</th><th>${K("아무 때나", "Any time")}</th></tr></thead><tbody>${row(K("오른 비율", "Ended higher"), R.up60, B.up60)}${row(K("5% 넘게 내린 적 있음", "Fell more than 5%"), R.fall5, B.fall5)}</tbody></table>
      <p class="tnsn-nt">${K(`<b>차이가 작아서 긴장도만으로 주가 방향을 알 수 없어요.</b> 30일 안에 위 사건이 일어난 때는 ${J.ep.length}번 중 ${hit}번이고, 사건 ${E.length}건 중 ${low}건은 직전 값이 80보다 낮았어요. ${dot(J.from).slice(0, 4)}년부터 ${J.ep.length}번뿐이라 참고만 하세요.`, `<b>The gap is small, so tension alone does not tell you where prices go.</b> One of the events above followed within 30 days in ${hit} of ${J.ep.length} cases, and ${low} of ${E.length} events came when the reading was below 80. Only ${J.ep.length} cases since ${J.from.slice(0, 4)}, so treat this as reference.`)}</p></div>`;
  }
  function draw(keep) {
    const b = W.querySelector(".tnsn-b"), top = b.scrollTop, n = S.now; S.w = cw();
    b.innerHTML = `<div class="tnsn-n">${n ? `<b>${n.p}</b><span>${lv(n.p)}</span><time>${md(n.d)} ${K("자료", "data")}</time>` : ""}</div>${scale()}<div class="tnsn-lg"><span><svg width="9" height="9" aria-hidden="true"><circle cx="4.5" cy="4.5" r="4" style="fill:var(--a)"/></svg>${K("그때 사이트에 저장된 기록", "Saved on this site at the time")}</span><span><svg width="9" height="9" aria-hidden="true"><circle cx="4.5" cy="4.5" r="3.6" fill="none" style="stroke:var(--muted)" stroke-width="1.5"/></svg>${K("지금 자료로 다시 계산", "Recalculated today")}</span></div>${near()}
      <div class="tnsn-sg" role="group"><button type="button" data-tnv="ev" aria-pressed="${S.v === "ev"}">${K("주요 사건", "Major events")}</button><button type="button" data-tnv="q" aria-pressed="${S.v !== "ev"}">${K("높았지만 별일 없던 때", "High but calm")}</button></div>${rows()}${all()}
      <div class="tnsn-f"><p>${K("전쟁이나 주가를 맞히는 신호가 아니에요. 매수 신호와 순위에도 쓰지 않아요.", "This does not predict wars or prices, and is not used in buy signals or rankings.")}</p><p>${K("뉴스에 나온 지정학 위험의 30일 평균이 최근 10년 중 어느 높이인지 0~100으로 나타낸 값이에요. 자료는 매주 월요일에 공개돼요.", "Where the 30-day average of geopolitical risk in the news sits within the last 10 years, 0 to 100. Released every Monday.")} <a href="https://www.matteoiacoviello.com/gpr.htm" target="_blank" rel="noopener noreferrer">${K("출처 Caldara·Iacoviello GPR", "Source: Caldara & Iacoviello GPR")}</a></p></div>`;
    if (keep) b.scrollTop = top;
  }
  /* 손가락이나 마우스를 그래프에 대면 그날 값을 제목 옆에 보여 준다 */
  function probe(e) {
    const s = e.target.closest && e.target.closest("svg[data-tng]"); if (!s || !J) return;
    const c = cases().find(c => c.k === S.o); if (!c) return; const r = s.getBoundingClientRect(), vb = s.viewBox.baseVal, px = (e.clientX - r.left) / r.width * vb.width;
    let X, t, v, box; if (s.dataset.tng === "t") return;
    const m = c.x.m[s.dataset.tng], i = Math.max(0, Math.min(m.path.length - 1, Math.round((px - 3) / (vb.width - 6) * (m.o + 60)))); X = 3 + (vb.width - 6) * i / (m.o + 60); v = m.path[i]; const d = i - m.o; t = d === 0 ? K("기준", "base") : d < 0 ? K(`${-d}일 전`, `−${-d}`) : K(`${d}일 뒤`, `+${d}`); box = s.parentNode.querySelector("p span");
    if (!box.dataset.h) box.dataset.h = box.outerHTML; box.className = ud(v); box.innerHTML = `<small>${t}</small> ${pc(v)}`;
    let u = s.querySelector(".cu"); if (!u) { u = document.createElementNS("http://www.w3.org/2000/svg", "path"); u.setAttribute("class", "cu"); s.appendChild(u); } u.setAttribute("d", `M${X.toFixed(1)} 2V${vb.height - 2}`);
  }
  function unprobe(e) { const s = e.target.closest && e.target.closest("svg[data-tng]"); if (!s || (e.relatedTarget && s.contains(e.relatedTarget))) return; const u = s.querySelector(".cu"), b = s.parentNode.querySelector("p span"); if (u) u.remove(); if (b && b.dataset.h) b.outerHTML = b.dataset.h; }
  /* 접었다 펴면 폭이 달라지니 다시 그린다 */
  const fit = () => { if (W && J && W.querySelector(".tnsn-sc") && S.w !== cw()) draw(true); };
  function close() { if (!W) return; removeEventListener("resize", fit); W.remove(); W = null; document.documentElement.style.overflow = S.of || ""; if (back && back.isConnected) back.focus({ preventScroll: true }); }
  function click(e) {
    const t = e.target.closest("button"); if (e.target === W || (t && t.classList.contains("tnsn-x"))) return close(); if (!t) return;
    if (t.dataset.tnv) { S.v = t.dataset.tnv; S.o = ""; draw(true); W.querySelector(`[data-tnv="${S.v}"]`).focus({ preventScroll: true }); }
    else if (t.dataset.tno) { const k = t.dataset.tno, y = t.getBoundingClientRect().top; S.o = S.o === k ? "" : k; draw(true); const n = W.querySelector(`[data-tno="${k}"]`), b = W.querySelector(".tnsn-b"); b.scrollTop += n.getBoundingClientRect().top - y; n.focus({ preventScroll: true }); }   // 위에 열려 있던 것이 접혀도 누른 줄이 제자리에 있게
    else if (t.dataset.tna) { const n = 8; S.all = true; draw(true); const x = W.querySelectorAll("[data-tno]")[n]; if (x) x.focus({ preventScroll: true }); }
    else if (t.dataset.tnr) fill();
  }
  function fill() {
    const b = W.querySelector(".tnsn-b"); b.innerHTML = `<p class="tnsn-er">${K("불러오는 중", "Loading")}</p>`;
    load().then(() => { if (!W) return; if (!S.now) S.now = J.now && { p: Math.round(J.now.p), d: J.now.d }; draw(); }).catch(() => { if (W) b.innerHTML = `<div class="tnsn-er">${K("자료를 불러오지 못했어요", "Could not load the data")}<button type="button" data-tnr="1">${K("다시 시도", "Try again")}</button></div>`; });
  }
  window.tensionOpen = b => {
    if (W) return; back = b; const p = +b.dataset.tn, d = b.dataset.tnd || ""; S = { v: "ev", o: "", now: b.dataset.tn !== "" && p >= 0 && p <= 100 && d ? { p: Math.round(p), d } : null, of: document.documentElement.style.overflow };
    W = document.createElement("div"); W.className = "tnsn-w"; W.innerHTML = `<div class="tnsn" role="dialog" aria-modal="true" aria-labelledby="tnsnT"><div class="tnsn-h"><h2 id="tnsnT" tabindex="-1">${K("세계 긴장도와 과거 사례", "World tension: past cases")}</h2><button type="button" class="tnsn-x" aria-label="${K("닫기", "Close")}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg></button></div><div class="tnsn-b"></div></div>`;
    document.body.appendChild(W); document.documentElement.style.overflow = "hidden"; addEventListener("resize", fit); W.addEventListener("click", click); W.addEventListener("pointermove", probe); W.addEventListener("pointerdown", probe); W.addEventListener("pointerout", unprobe);
    W.addEventListener("keydown", e => { if (e.key === "Escape") { e.stopPropagation(); return close(); } if (e.key !== "Tab") return; const L = [...W.querySelectorAll("button,a")], i = L.indexOf(document.activeElement); if (e.shiftKey ? i <= 0 : i === L.length - 1) { e.preventDefault(); L[e.shiftKey ? L.length - 1 : 0].focus(); } });
    W.querySelector("h2").focus({ preventScroll: true }); fill();
  };
})();
