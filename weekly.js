/* weekly.js — 지금이니 주간 브리핑 화면 (2026-12-31 · 표시 전용) · 시장 일지·로봇 기록 본문은 weekly-brief.js
   저장된 발행본(backtest/weekly/wr-*.json)을 그대로 읽어 보여 준다. 순위·점수·신호 판정은 여기서 만들지 않는다.
   발행본이 없으면 없다고, 못 받으면 못 받았다고 나눠 적는다. 기록이 없는 주의 순위는 비워 둔다(추정 없음). */
(function () {
  "use strict";
  if (window.WR) return;
  const EN = () => window.__LANG === "en", K = (k, e) => (EN() ? e : k);
  const esc = s => String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const ok = v => typeof v === "number" && isFinite(v);
  const late = f => (typeof afterPress === "function" ? afterPress(f) : f());
  const jo = (w, a, b) => { const c = String(w).charCodeAt(String(w).length - 1) - 0xAC00; return w + (c >= 0 && c <= 11171 && c % 28 ? a : b); };
  const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  const lab = l => { const m = EN() && /^(\d{4})년 (\d+)월 (\d)주$/.exec(l || ""); return m ? `${MON[m[2] - 1]} ${m[1]}, week ${m[3]}` : String(l || ""); };
  const md = d => { const m = /^\d{4}-(\d{2})-(\d{2})/.exec(d || ""); return m ? (EN() ? `${+m[1]}/${+m[2]}` : `${+m[1]}월 ${+m[2]}일`) : "—"; };
  const mdS = d => { const m = /^\d{4}-(\d{2})-(\d{2})/.exec(d || ""); return m ? `${+m[1]}.${+m[2]}` : ""; };

  /* 테마 고유 색 — 모든 주차·모든 화면에서 같다(라이트, 다크) */
  const HUE = {"ai_infra":["#851ca9","#964bb4"],"ai_semi":["#f84e3a","#f26b59"],"autonomous":["#f74867","#f16779"],"bigtech":["#05ac7d","#13b685"],"biotech":["#0da995","#16b49e"],"copper":["#01a4b9","#0bafc3"],"critical_min":["#b738b0","#bd5ab6"],"crypto":["#3692fe","#4e9dfd"],"cyber":["#0475e1","#3186e9"],"datacenter":["#9f0373","#b23e88"],"defense":["#702abc","#8254c4"],"discretionary":["#5737c8","#6b5dcf"],"drone":["#d556ce","#d470cd"],"ess":["#a86bfd","#ad7ff4"],"financials":["#c52d93","#ca549d"],"fintech":["#098d66","#029e72"],"gold":["#e2b003","#c19710"],"grid":["#8d4dde","#9769dc"],"hbm":["#0159ae","#1570d1"],"healthcare":["#950891","#a644a0"],"homebuilder":["#0b8f42","#03a14a"],"humanoid":["#069ce4","#00a6f2"],"industrials":["#6988fe","#7593ff"],"network":["#a60156","#bb3a6d"],"nuclear":["#a442ca","#ac61cb"],"obesity":["#d6224e","#d85164"],"oil":["#056190","#0079b3"],"optical":["#e54eaf","#e26ab3"],"quantum":["#aa0437","#c03a51"],"rare_earth":["#d57703","#e07f10"],"reit":["#0a84a6","#1394ba"],"robotics":["#4b66f1","#5f7ceb"],"semi_equip":["#c160e8","#c277e3"],"silver":["#3345ce","#4c66d3"],"smallcap":["#027fbb","#008fd2"],"smr":["#59aa0a","#6ab138"],"software":["#ea6309","#ee7233"],"solar":["#13a1ca","#05abd7"],"space":["#d02572","#d35182"],"stablecoin":["#096d31","#05893e"],"staples":["#8a7cfd","#9388ff"],"uranium":["#12a7a7","#19b1b1"],"utilities":["#f1498d","#ec6797"]};
  const CAT = { "소프트웨어": "software", "빅테크": "bigtech", "헬스케어": "healthcare", "반도체·GPU": "ai_semi", "반도체·메모리": "hbm", "데이터센터": "datacenter", "에너지·원전": "nuclear", "광통신": "optical", "암호화폐": "crypto", "양자컴퓨팅": "quantum", "원자재·희토류": "rare_earth", "원자재·유가": "oil", "원자재·금": "gold", "원자재·구리": "copper", "금융": "financials", "경기방어": "staples", "산업재": "industrials", "우주·UAM": "space" };
  const hue = k => HUE[CAT[k] || k] || ["#6b7684", "#9aa5b4"];
  const TYPES = ["ai", "up", "reb", "opt", "econ", "liq"];
  const TN = { ai: ["AI 종합 예측", "AI composite"], up: ["기술적 상승 주도", "Technical leaders"], reb: ["기술적 반등", "Technical rebound"], opt: ["옵션 수급 선행", "Options lead"], econ: ["실물경제 선행", "Economy lead"], liq: ["유동성 선행", "Liquidity lead"] };
  const TD = { ai: ["여러 지표를 종합했을 때 상대적으로 유망한 테마", "Themes that look relatively strong when several gauges are combined"], up: ["지금 잘 오르고 있는 테마", "Themes already rising well"], reb: ["하락 후 다시 오르기 시작할 가능성이 있는 테마", "Themes that may start to recover after a fall"],
    opt: ["옵션시장에서 먼저 긍정적인 신호가 나타나는 테마", "Themes where the options market turned positive first"], econ: ["산업은 좋아지고 있지만 주가에 덜 반영된 테마", "Themes whose industry is improving but whose price has not caught up"], liq: ["자금 유입과 금융환경 개선의 수혜가 예상되는 테마", "Themes expected to benefit from easier money"] };
  const SE = { "검증 통과": "Passed our test", "추세 순위": "Trend ranking", "반등 모델": "Rebound model", "관찰용": "Watch only", "탐색 단계": "Exploratory" };
  const tn = t => K(TN[t][0], TN[t][1]);

  const RAW = "https://raw.githubusercontent.com/ShouldIBuyThis/stock-signals/main/backtest/weekly/", SAME = "backtest/weekly/";
  const ST = { idx: null, rk: null, sig: null, res: null, fix: null, trk: null, stp: null, st: {}, iss: {}, wx: {}, wv: {}, ra: {}, sec: { type: "ai", per: 2, sel: "", open: {} }, dlg: { type: "ai", per: 2, sel: "", open: {} }, sim: { p: "bal", amt: 0, off: {} } };
  async function get(f) {
    for (const b of [RAW, SAME]) {
      const ctl = typeof AbortController === "function" ? new AbortController() : null, tm = ctl ? setTimeout(() => ctl.abort(), 15000) : 0;
      try { const r = await fetch(b + f, Object.assign({ cache: "no-cache" }, ctl ? { signal: ctl.signal } : {})); if (r.ok) return await r.json(); } catch (e) { /* 다음 주소 */ } finally { if (tm) clearTimeout(tm); }
    }
    throw new Error(f);
  }
  const P = {};
  const once = (k, f, put) => P[k] || (P[k] = get(f).then(d => { put(d); ST.st[k] = "ok"; return d; }).catch(e => { ST.st[k] = "err"; P[k] = null; throw e; }));
  const loadIdx = () => once("idx", "index.json", d => { if (!d || !Array.isArray(d.issues)) throw new Error("shape"); ST.idx = d; });
  const loadRk = () => once("rk", "ranks.json", d => { if (!d || !Array.isArray(d.weeks)) throw new Error("shape"); ST.rk = d; });
  const loadIss = id => once(id, id + ".json", d => { if (!d || d.id !== id || !d.types) throw new Error("shape"); ST.iss[id] = d; });
  const opt1 = (k, f, put) => once(k, f, put).catch(() => null);          /* 없어도 되는 자료(평가 결과·정정 이력·진행 성과·과거 신호 기록) */
  const loadSig = () => once("sig", "ai-signals.json", d => { if (!d || !Array.isArray(d.weeks)) throw new Error("shape"); ST.sig = d; });
  /* 발행 시각이 지난 것만 — 최신이 앞 */
  const issues = () => ((ST.idx || {}).issues || []).filter(i => Date.parse(i.publish_at) <= Date.now()).sort((a, b) => (a.id < b.id ? 1 : -1));
  /* 시장 일지가 있는 발행본을 처음 열 때만 본문 파일을 받는다(첫 화면 알림에서는 받지 않는다). 못 받으면 순위 리포트만 보인다 */
  let WBP = null; const VQ = ((document.currentScript || {}).src || "").split("?")[1] || "";
  const addJs = f => new Promise(r => { const s = document.createElement("script"); s.src = f + (VQ ? "?" + VQ : ""); s.onload = () => r(true); s.onerror = () => { s.remove(); r(false); }; document.head.appendChild(s); });
  const loadWB = () => window.WB ? Promise.resolve() : WBP || (WBP = addJs("weekly-brief.js").then(k => k ? Promise.all([addJs("weekly-audit.js"), addJs("weekly-more.js").then(() => addJs("weekly-voice.js"))]) : WBP = null));
  const NAME = () => K("지금이니 주간 브리핑", "Weekly Briefing");
  const full = async id => { await loadIdx(); const l = issues(); const i = id ? l.find(x => x.id === id) : l[0]; if (!i) return null; await Promise.all([loadWB(), loadIss(i.id), loadRk(), opt1("res", "results.json", d => ST.res = d), opt1("fix", "fixes.json", d => ST.fix = d), opt1("trk", "track.json", d => ST.trk = d), opt1("stp", "stops.json", d => ST.stp = d), opt1("upd", "updates.json", d => ST.upd = d), opt1("wx" + i.id, i.id.replace(/^wr-/, "wx-") + ".json", d => { if (d && d.id === i.id && d.themes && d.stocks) ST.wx[i.id] = d; }), opt1("ra" + i.id, i.id.replace(/^wr-/, "ra-") + ".json", d => { if (d && d.id === i.id && (d.none || d.bots)) ST.ra[i.id] = d; }), EN() ? null : opt1("wv" + i.id, i.id.replace(/^wr-/, "wv-") + ".json", d => { if (d && d.id === i.id && d.lead && d.themes) ST.wv[i.id] = d; })]); return ST.iss[i.id]; };

  /* 다음 발행 시각 = 다가오는 토요일 오전 9시(한국시간) */
  function sat(prev) {
    const kst = new Date(Date.now() + 9 * 36e5), dow = kst.getUTCDay(); let add = (6 - dow + 7) % 7;
    if (add === 0 && kst.getUTCHours() >= 9) add = 7;
    if (prev) add -= 7;
    return new Date(Date.UTC(kst.getUTCFullYear(), kst.getUTCMonth(), kst.getUTCDate() + add));
  }
  const iso = d => d.toISOString().slice(0, 10);
  /* 휴장 주에는 더 일찍 나온다 — 발행 도구가 목록에 적어 둔 다음 예정 시각이 있으면 그것을 쓴다 */
  const nx = () => { const n = (ST.idx || {}).next; return n && Date.parse(n.at) > Date.now() ? n : null; };
  const lastId = () => { const L = nx() && issues(); return L && L[0] ? L[0].id : "wr-" + iso(sat(true)); };
  const nextTxt = () => { const n = nx(), d = n ? new Date(Date.parse(n.at) + 9 * 36e5) : sat(false), w = d.getUTCDay(), h = n ? d.getUTCHours() : 9; if (n) return K(`${d.getUTCMonth() + 1}월 ${d.getUTCDate()}일(${"일월화수목금토"[w]}) ${h < 12 ? "오전" : "오후"} ${h % 12 || 12}시`, `${["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"][w]} ${d.getUTCMonth() + 1}/${d.getUTCDate()}, ${h % 12 || 12}:00 ${h < 12 ? "a.m." : "p.m."} KST`); return K(`${d.getUTCMonth() + 1}월 ${d.getUTCDate()}일(토) 오전 9시`, `Sat ${d.getUTCMonth() + 1}/${d.getUTCDate()}, 9:00 a.m. KST`); };

  const nameOf = (I, k) => ((I && I.names) || {})[k] || ((ST.rk || {}).names || {})[k] || k;
  const fill = s => esc(s).replace(/\{\{(.+?)\}\}/g, (_, n) => `<span>${n}</span>`);
  const say = o => (EN() ? fill(o.e) : esc(o.t));

  /* 근거 문구를 쉬운 말로 — 자료의 뜻과 숫자는 그대로 두고 말만 바꾼다. 목록에 없는 문구는 원문 그대로 */
  const EZ = [
    [/^M2 증가율 변화×민감도$/, "통화량(M2) 증가의 영향", "Effect of M2 money growth"], [/^순유동성 (\d+)일 변화×민감도$/, "시중 자금 변화($1일)의 영향", "Effect of net liquidity change ($1 days)"],
    [/^지급준비금 변화×민감도$/, "은행 지급준비금 변화의 영향", "Effect of bank reserves"], [/^단기자금 스프레드×민감도$/, "단기 자금시장 금리의 영향", "Effect of short-term funding rates"],
    [/^같은 유동성 국면의 과거 초과수익$/, "비슷한 자금 환경이던 때의 과거 성적", "Past record in similar money conditions"], [/^(\d+)일 변동성$/, "주가 흔들림 정도($1일)", "Price swings ($1 days)"],
    [/^(\d+)일 상대강도$/, "최근 $1거래일 시장 대비 성적", "$1-day performance vs market"], [/^상대강도 가속$/, "시장 대비 상승 속도", "Pace of gains vs market"],
    [/^(\d+)일선 위 거리$/, "$1일 평균 대비 주가 위치", "Price vs $1-day average"], [/^(\d+)주 고점 대비 위치$/, "$1주 최고가 대비 주가 위치", "Price vs $1-week high"], [/^(\d+)주 고점 대비 (.+)$/, "$1주 최고가 대비 $2", "$2 from $1-week high"],
    [/^VIX 기간구조×베타$/, "변동성지수(VIX) 흐름의 영향", "Effect of the VIX curve"], [/^VVIX×베타$/, "변동성이 급변할 위험의 영향", "Effect of volatility risk"], [/^변동성 프리미엄×베타$/, "옵션 변동성 웃돈의 영향", "Effect of the volatility premium"],
    [/^거래량 증가\((.+)\)$/, "거래량 증가", "Rising volume"], [/^실물경제 점수$/, "실물경제 상태", "Condition of the real economy"], [/^실물경제−주가 괴리$/, "실물경제보다 덜 오른 정도", "Price lag vs the economy"],
    [/^양\(\+\)감마 — 시나리오 A.*$/, "옵션 감마가 플러스(추정) — 주가 흔들림이 작아지기 쉬운 상태", "Positive option gamma (estimate) — swings tend to shrink"], [/^음\(−\)감마 — 시나리오 A.*$/, "옵션 감마가 마이너스(추정) — 주가 흔들림이 커지기 쉬운 상태", "Negative option gamma (estimate) — swings tend to grow"],
    [/^풋\/콜 거래량 비율 낮음 \(PCR\(거래량\) (.+)\)$/, "풋옵션 거래 비중이 낮음 (풋/콜 $1)", "Few puts traded (put/call $1)"], [/^풋\/콜 미결제 비율 낮음 \(PCR\(OI\) (.+)\)$/, "쌓여 있는 풋옵션 비중이 낮음 (풋/콜 $1)", "Few puts outstanding (put/call $1)"],
    [/^현재가가 감마 전환 가격 위 \(감마 전환까지 (.+)\)$/, "주가가 옵션 기준 가격(감마 전환)보다 위 (기준까지 $1)", "Price above the gamma flip ($1 to it)"],
    [/^실물경제 강세 상위 (.+)$/, "실물경제 상위 $1", "Economy: top $1"], [/^실물경제 순위가 주가 순위보다 높음$/, "실물경제 순위가 주가 순위보다 높음", "Economy ranks higher than price"], [/^기술 모멘텀 상위 (.+)$/, "주가 흐름 상위 $1", "Price trend: top $1"], [/^옵션 흐름 상위 (.+)$/, "옵션 흐름 상위 $1", "Options flow: top $1"],
    [/^아직 덜 오름 — 최근 (\d+)거래일 벤치마크 대비 (.+)$/, "아직 덜 오름 — 최근 $1거래일 시장 대비 $2", "Still lagging — $2 vs market over $1 days"], [/^성장 가속 — 실물경제 점수 (\d+)주 변화 (.+)$/, "실물경제가 좋아지는 속도 상승 ($1주 변화 $2)", "Economy improving faster ($2 over $1 weeks)"], [/^최근 (\d+)일 급등\(과열 주의\)$/, "최근 $1일 급등 — 과열 주의", "Sharp rise in $1 days — may be overheated"]
  ];
  const ez = w => { const t = String(w || ""), r = EZ.find(e => e[0].test(t)); return r ? t.replace(r[0], EN() ? r[2] : r[1]) : t; };

  /* ── 순위 기록 읽기 ── */
  function weeksOf(I, type) {                                            /* 이 발행본까지의 주차 — 발행본 자신은 발행본 파일의 순위를 쓴다 */
    const W = ((ST.rk || {}).weeks || []).filter(w => w.id < I.id).map(w => ({ id: w.id, asof: w.asof, r: (w.r || {})[type] || null, cut: (w.cut || {})[type] || 0 }));
    const T = (I.types || {})[type];
    return W.concat([{ id: I.id, asof: I.asof, r: T && !T.miss ? (T.order || []).map(x => x[0]) : null, cut: 0 }]);
  }
  /* 순위 숫자 · 0 = 저장된 목록 밖 · null = 그 주 기록 없음 */
  const rankIn = (w, k) => { if (!w || !w.r) return null; const i = w.r.indexOf(k); return i >= 0 ? i + 1 : 0; };
  const outLab = w => { const n = (w && (w.cut || (w.r || []).length)) || 0; return n ? K(`${n}위 밖`, `>${n}`) : K("목록 밖", "off list"); };
  const PO = [2, 4, 8, 12], NEED = { 2: 2, 4: 3, 8: 6, 12: 9 };                       /* 이만큼 기록이 있어야 그 기간을 고를 수 있다 */
  function periods(I, type) {
    const W = weeksOf(I, type), has = (n, add) => W.slice(-Math.max(0, n - add) || W.length).filter(w => w.r).length * (n > add ? 1 : 0) + Math.min(n, add), o = PO.filter(n => has(n, 0) >= NEED[n]);
    const nx = PO.find(n => !o.includes(n)); let add = 0; if (nx) while (has(nx, add) < NEED[nx]) add++;   /* 다음 기간이 열리려면 몇 주 더 쌓여야 하나 */
    return { o, n: W.filter(w => w.r).length, nx, add };
  }
  const topOf = (I, t) => (((I.types || {})[t] || {}).rows || []).slice(0, 5);

  /* ── 범프 차트: 자리 계산(그리기와 나눔 — 화면은 SVG, 이미지 저장은 캔버스가 같은 자리를 쓴다) ── */
  function geom(I, type, per, w, keys) {
    let W = weeksOf(I, type).slice(-per); while (W.length > 1 && !W[0].r) W = W.slice(1);   /* 기록이 시작되기 전의 빈 주는 앞에서 뺀다 */
    const ks = keys || topOf(I, type).map(r => r.k), N = 5, wide = w >= 560;
    const L = ks.map(k => ({ k, name: nameOf(I, k), c: hue(k), p: W.map(x => rankIn(x, k)) }));
    const outs = [...new Set(L.flatMap(l => l.p).filter(v => v > N))].sort((a, b) => a - b), zero = L.some(l => l.p.includes(0));
    const gap = wide ? 46 : 42, m = outs.length + (zero ? 1 : 0), og = m ? Math.max(14, Math.min(30, 210 / m)) : 0, top = 34;
    const y = {}; for (let i = 1; i <= N; i++) y[i] = top + (i - 1) * gap;
    let by = top + (N - 1) * gap; const sepY = by + 22;
    if (m) { by = sepY + 20; outs.forEach((r, i) => { y[r] = by + i * og; }); if (zero) y[0] = by + outs.length * og; by += (m - 1) * og; }
    const zw = W.find(x => L.some(l => x.r && !x.r.includes(l.k))), ot = zw ? outLab(zw) : "", lw = m ? Math.max(43, Math.ceil([...ot].reduce((q, c) => q + (c.charCodeAt(0) > 0x2e80 ? 12.6 : 7.4), 0)) + 7) : 28, nl = Math.max(...L.map(l => [...K(l.name, (window.__i18n ? window.__i18n.tr(l.name) : l.name))].reduce((s, c) => s + (c.charCodeAt(0) > 0x2e80 ? 1 : .56), 0)), 4);
    const x0 = lw + 8, x1 = Math.max(x0 + 90, w - Math.max(wide ? 176 : 132, nl * (wide ? 15 : 14.2) + 34));
    const xs = W.map((_, i) => (W.length === 1 ? x1 : x0 + (x1 - x0) * i / (W.length - 1)));
    return { W, L, N, y, outs, zero, sepY: m ? sepY : 0, x0, x1, xs, w, h: by + 26, wide, outTxt: ot, type };
  }
  /* 이웃한 주끼리만 잇는다 — 기록이 빈 주는 건너 잇지 않고 끊는다 */
  const segs = (g, l) => { const o = []; for (let i = 1; i < l.p.length; i++) if (l.p[i] != null && l.p[i - 1] != null) o.push([g.xs[i - 1], g.y[l.p[i - 1]], g.xs[i], g.y[l.p[i]], l.p[i] === 0 || l.p[i - 1] === 0]); return o; };
  function colLab(g, i) {
    const n = g.W.length;
    if (n === 2) return i ? K("이번 주", "This week") : K("지난주", "Last week");
    if (i !== 0 && i !== n - 1) { const st = Math.ceil(46 / Math.max(1, g.xs[1] - g.xs[0])); if (i % st || g.xs[n - 1] - g.xs[i] < 46) return ""; }   /* 날짜가 겹치면 건너뛴다 */
    return mdS(g.W[i].asof);
  }
  const moveTxt = (p, r, w) => p == null ? K("지난주 기록 없음", "no record last week") : p === 0 ? K(`지난주 ${outLab(w)}`, `last week ${outLab(w)}`) : p === r ? K(`지난주도 ${p}위`, `also No. ${p} last week`) : K(`지난주 ${p}위`, `No. ${p} last week`);
  function chart(I, type, per, sel, w, keys) {
    const g = geom(I, type, per, w, keys), n = g.W.length, f = v => Math.round(v * 10) / 10, one = keys && keys.length === 1;
    const cv = l => `style="--l:${l.c[0]};--d:${l.c[1]}"`;
    const lane = r => g.y[r] == null ? "" : `<line class="gl" x1="${g.x0}" x2="${g.x1}" y1="${f(g.y[r])}" y2="${f(g.y[r])}"/><text class="rk" x="${g.x0 - 13}" y="${f(g.y[r] + 4)}">${r ? (EN() ? r : r + "위") : esc(g.outTxt)}</text>`;
    const desc = g.L.map(l => `${l.name} ${l.p.map((v, i) => v == null ? "" : `${mdS(g.W[i].asof)} ${v ? v + K("위", "") : g.outTxt}`).filter(Boolean).join(" → ")}`).join(", ");
    return `<svg class="wr-bump${sel ? " has" : ""}" viewBox="0 0 ${g.w} ${f(g.h)}" width="${g.w}" height="${f(g.h)}" role="group" aria-label="${esc(tn(type) + " · " + desc)}">
      ${g.W.map((x, i) => { const t = colLab(g, i); return t ? `<text class="cl${i === n - 1 ? " on" : ""}" x="${f(g.xs[i])}" y="13" text-anchor="${i === 0 ? "start" : i === n - 1 ? "end" : "middle"}"${i === 0 ? ` dx="-5"` : i === n - 1 ? ` dx="5"` : ""}>${t}</text>` : ""; }).join("")}
      ${[1, 2, 3, 4, 5].map(lane).join("")}${g.outs.map(lane).join("")}${g.zero ? lane(0) : ""}
      ${g.sepY ? `<line class="sp" x1="${g.x0 + 4}" x2="${g.x1}" y1="${g.sepY}" y2="${g.sepY}"/><text class="st" x="${g.x0 - 4}" y="${g.sepY + 4}" text-anchor="end">${K("TOP 5 밖", "Below 5")}</text>` : ""}
      ${g.L.map(l => `<g class="ln${sel === l.k ? " on" : ""}" ${cv(l)}>${segs(g, l).map(s => { const c = (s[2] - s[0]) * .48; return `<path class="${s[4] ? "da" : ""}" d="M${f(s[0])} ${f(s[1])}C${f(s[0] + c)} ${f(s[1])} ${f(s[2] - c)} ${f(s[3])} ${f(s[2])} ${f(s[3])}"/>`; }).join("")}
        ${l.p.map((v, i) => v == null ? "" : i === n - 1 || i === 0 || n <= 4 || l.p[i - 1] == null || l.p[i + 1] == null ? `<circle cx="${f(g.xs[i])}" cy="${f(g.y[v])}" r="${n > 5 && i !== n - 1 ? 3.6 : 5}"/>` : "").join("")}</g>`).join("")}
      ${g.L.map(l => { const r = l.p[n - 1], y = g.y[r]; if (r == null) return ""; const pv = l.p[n - 2], d = pv > 0 && r > 0 ? pv - r : 0;
        return `<g class="lb${sel === l.k ? " on" : ""}" ${one ? "" : `data-wr="sel:${esc(l.k)}" role="button" tabindex="0" aria-pressed="${sel === l.k}" aria-label="${esc(l.name)}"`}><rect x="${g.x1 + 8}" y="${f(y - 21)}" width="${f(g.w - g.x1 - 8)}" height="42"/>
          <text class="nm" x="${g.x1 + 15}" y="${f(y + (n >= 2 ? -1 : 4))}">${esc(l.name)}</text>${n >= 2 ? `<text class="pv" x="${g.x1 + 15}" y="${f(y + 14)}">${esc(moveTxt(pv, r, g.W[n - 2]))}${d ? `<tspan class="${d > 0 ? "up" : "dn"}" dx="4">${d > 0 ? "▲" : "▼"}${Math.abs(d)}</tspan>` : ""}</text>` : ""}</g>`; }).join("")}</svg>`;
  }
  const vw = root => { const el = root === "dlg" ? document.querySelector("#wrDlg .wr-bd") : document.getElementById("ecTab") || document.getElementById("main"); let w = el ? el.clientWidth : innerWidth; if (el) { const c = getComputedStyle(el); w -= parseFloat(c.paddingLeft) + parseFloat(c.paddingRight); } return Math.max(270, Math.min(w > 700 ? Math.min(w, 1100) * (root === "sec" && w >= 860 ? .56 : 1) : w, 640)); };

  /* ── 본문 조각 ── */
  const foldX = (V, id, title, sub, inner) => `<details class="wr-f" data-wrf="${id}"${V.open[id] ? " open" : ""}><summary><b>${title}</b>${sub ? `<span>${sub}</span>` : ""}</summary>${V.open[id] ? `<div class="wr-fb">${inner()}</div>` : ""}</details>`;
  const seg = (on, L, cls) => `<div class="wr-seg ${cls || ""}" role="group">${L.map(([v, t, a, no]) => `<button type="button" data-wr="${a}:${v}" aria-pressed="${v === on}" class="${v === on ? "on" : ""}"${no ? " disabled" : ""}>${t}</button>`).join("")}</div>`;
  const PN = { 2: ["지난주 대비", "vs last wk"], 4: ["4주", "4 wk"], 8: ["8주", "8 wk"], 12: ["12주", "12 wk"] };
  function rankBox(I, V, root) {
    const T = (I.types || {})[V.type], pr = periods(I, V.type), per = pr.o.includes(V.per) ? V.per : pr.o.length ? pr.o[0] : 1;
    const rows = topOf(I, V.type), r = rows.find(x => x.k === V.sel), W = weeksOf(I, V.type), pv = r ? rankIn(W[W.length - 2], r.k) : null;
    const why = r => (r.why || []).slice(0, 2).map(w => esc(ez(w))).join(" · ");
    const cap = !rows.length ? "" : r ? `<p class="wr-cap"><b><i style="--l:${hue(r.k)[0]};--d:${hue(r.k)[1]}"></i><span>${esc(nameOf(I, r.k))}</span></b> ${K(`이번 주 ${r.r}위 · ${moveTxt(pv, r.r, W[W.length - 2])}`, `No. ${r.r} this week · ${moveTxt(pv, r.r, W[W.length - 2])}`)}${(r.reps || []).length ? chips(r.reps) : ""}${why(r) ? `<br><small>${K("근거", "Basis")} <span>${why(r)}</span></small>` : ""}</p>`
      : `<p class="wr-hint">${K("테마 이름을 누르면 그 선만 진하게 보여요", "Tap a theme name to highlight its line")}</p>`;
    const nd = pr.nx ? new Date(Date.parse(I.id.slice(3) + "T00:00:00Z") + pr.add * 6048e5).toISOString().slice(0, 10) : "";
    const saved = !pr.nx ? "" : `<p class="wr-t">${pr.n < 2 ? K("이 유형은 지난주 기록이 없어서 이번 주 순위만 보여드려요.", "No record for last week, so only this week is shown.") : K(`저장된 기록 ${pr.n}주치예요. ${PN[pr.nx][0]} 보기는 ${md(nd)} 리포트부터 열려요.`, `${pr.n} weeks on record. The ${pr.nx}-week view opens with the ${md(nd)} report.`)}</p>`;
    const tb = L => L.map(t => [t, tn(t), "type"]);
    return `<p class="wr-gl">${mark("ai", I)}<span>${K("과거 검증 기준을 넘은 모델", "Cleared our past-data test")}</span></p>${seg(V.type, tb(["ai"]), "ty one")}<p class="wr-gl">${mark("up", I)}<span>${K("아직 검증 전이라 참고만 하세요", "Not validated yet. For reference")}</span></p>${seg(V.type, tb(TYPES.slice(1)), "ty five")}
      <div class="wr-ct"><p class="wr-d">${T ? `${K(esc(T.desc), TD[V.type][1])} ${/통과|관찰용/.test(T.status) ? "" : `<small>${EN() ? SE[T.status] || "" : esc(T.status)}</small>`}` : ""}</p>${pr.o.length ? seg(per, PO.map(n => [n, K(PN[n][0], PN[n][1]), "per", !pr.o.includes(n)]), "sm") : ""}</div>
      ${T && T.miss ? `<p class="wr-t"><b>${K("이번 주 미갱신", "Not updated this week")}</b> ${K(`${mdS(T.stale)} 기준 순위예요`, `Ranks as of ${mdS(T.stale)}`)}</p><ul class="wr-sum">${rows.map(x => `<li><b>${x.r}</b><span>${esc(nameOf(I, x.k))}</span></li>`).join("")}</ul>` : rows.length ? `<div class="wr-c">${chart(I, V.type, per, V.sel, vw(root))}</div>${cap}` : `<p class="wr-none">${K("이번 주에는 이 유형의 자료가 없어요.", "No data for this type this week.")}</p>`}${saved}`;
  }
  /* 이번 주에 들어오지 않은 자료 — 항목 이름과 마지막 정상 자료의 날짜만 적는다 */
  const MN = { px: ["주가", "Prices"], kr: ["한국 종가", "Korea closes"], news: ["뉴스 보도량", "News counts"], opt: ["옵션 수급", "Options"], cross: ["교차 신호표", "Cross table"], ai: ["AI 종합 예측", "AI composite"], liq: ["유동성 선행", "Liquidity lead"], econ: ["실물경제 선행", "Economy lead"], up: ["기술적 상승 주도", "Technical leaders"], reb: ["기술적 반등", "Technical rebound"], lab: ["모의주문 연구", "Paper-order study"], brief: ["시장 일지", "Market diary"] };
  const old = d => d ? K(`${mdS(d)} 자료`, `data of ${mdS(d)}`) : K("자료 없음", "no data");
  const missTxt = I => Object.entries(I.miss || {}).map(([k, d]) => `${K((MN[k] || [k])[0], (MN[k] || [k, k])[1])} <small>${old(d)}</small>`).join(" · ");
  const missBox = I => missTxt(I) ? `<p class="wr-t"><b>${K("미갱신", "Not updated")}</b> ${missTxt(I)}</p>` : "";
  const early = I => !!(I.sched || {}).early;
  const hdTag = I => ` · ${K(`자료 기준 ${mdS(I.asof)}`, `data to ${mdS(I.asof)}`)}${early(I) ? ` · <b class="wr-er">${K("조기 발행", "Early issue")}</b>` : ""}`;
  /* 조기 발행 뒤 주말까지 나온 뉴스 — 발행본은 그대로 두고 따로 저장한 updates.json만 보여 준다 */
  const after = I => {
    const L = ((ST.upd || {}).items || {})[I.id] || []; if (!L.length) return "";
    const one = (t, n) => { if (!n) return ""; const u = /^https?:\/\//.test(n.url || "") ? n.url : "", nm = EN() ? `<span data-noi18n>${esc(/[가-힣]/.test(n.t || "") ? "(Korean headline)" : n.t || "—")}</span>` : `<span>${esc(n.n)}</span>`; return `<br><small>${t}</small> ${u ? `<a href="${esc(u)}" target="_blank" rel="noopener noreferrer">${nm}</a>` : nm}${ok(n.x) ? ` <b>${n.x}${K("배", "x")}</b>` : ""}`; };
    return `<div class="wr-af"><h4 class="wr-h4">${K("발행 뒤 소식", "Since this issue")}</h4><ul class="wr-sum">${L.map(x => `<li><b>${esc(mdS(x.d))}</b><span>${[one(K("시장 뉴스", "Market"), (x.m || [])[0]), one(K("국제 정세", "World"), (x.g || [])[0])].join("").replace(/^<br>/, "")}</span></li>`).join("")}</ul><p class="wr-t">${K("보도량 1위 뉴스예요. 발행한 리포트는 고치지 않고 따로 적어요.", "Most covered stories. The issue itself is not changed.")}</p></div>`;
  };
  /* 검증 통과 / 관찰용 — 발행본에 적힌 상태 그대로 둘로만 나눈다 */
  const mark = (t, I) => { const p = (((I || {}).types || {})[t] || { status: t === "ai" ? "검증 통과" : "" }).status === "검증 통과"; return `<em class="wr-b${p ? " p" : ""}">${p ? K("검증 통과", "Validated") : K("관찰용", "Watch only")}</em>`; };
  /* 관련 종목 단추 — 누르면 전체순위의 그 종목 카드로 간다. 우리 목록에 없는 종목은 글자로만 */
  const stockOf = t => { try { return allStocks().find(x => x.ticker === t); } catch (e) { return null; } };
  const chips = L => (L || []).length ? `<div class="wr-tk" role="group" aria-label="${K("관련 종목 카드 보기", "Open stock cards")}">${L.map(t => { const x = stockOf(t); return x ? `<button type="button" data-wr="go:${esc(t)}">${EN() ? esc(t) : `${esc(x.name || t)}${x.name && x.name !== t ? ` <small>${esc(t)}</small>` : ""}`}</button>` : `<span>${esc(t)}</span>`; }).join("")}</div>` : "";
  const pc1 = v => ok(v) ? `<b class="${v > 0 ? "up" : v < 0 ? "dn" : ""}">${v > 0 ? "+" : v < 0 ? "−" : ""}${Math.abs(v).toFixed(1)}%</b>` : "—";
  const dotK = k => `<i style="--l:${hue(k)[0]};--d:${hue(k)[1]}"></i>`;

  /* ── 맨 위 요약 카드 — 1위와 정식 픽을 나란히. 발행본에 저장된 값만 쓴다 ── */
  function topBox(I, V) {
    const s = I.signal || {}, lv = s.live || {}, r = topOf(I, "ai")[0]; if (!r || s.na) return missBox(I);
    const W = weeksOf(I, "ai"), pv = rankIn(W[W.length - 2], r.k), has = ok(s.s1) && ok(s.thr), mx = has ? Math.max(s.s1, s.thr) * 1.18 : 1, f3 = v => v.toFixed(3), nm = L => L.map(k => `<span>${esc(nameOf(I, k))}</span>`).join(", "), row = (a, b) => `<div><dt>${a}</dt><dd>${b}</dd></div>`;
    return `<section class="wr-top" aria-label="${K("이번 주 한눈에", "This week at a glance")}"><div class="wr-tw">
      <div><small>${K("AI 종합 예측 1위", "AI composite No. 1")}</small><b>${dotK(r.k)}<span>${esc(nameOf(I, r.k))}</span></b><p>${esc(moveTxt(pv, r.r, W[W.length - 2]))}</p></div>
      <div><small>${K("이번 주 정식 픽", "Official pick")}</small><b class="${s.sig ? "" : "no"}">${s.sig ? nm(s.picks || []) : K("관망", "None")}</b><p>${s.sig ? K("선정 기준을 넘었어요", "Cleared the bar") : K("이번 주는 쉬어가요", "Sitting out this week")}</p></div></div>
      ${has ? `<div class="wr-th"><p><span>${K("선정 기준", "Selection bar")}</span><b class="${s.sig ? "y" : "n"}">${s.sig ? K("충족", "Met") : K("미충족", "Not met")}</b></p><div class="wr-br" role="img" aria-label="${K(`1위 점수 ${f3(s.s1)}, 기준 ${f3(s.thr)}`, `Top score ${f3(s.s1)}, bar ${f3(s.thr)}`)}"><i style="width:${(s.s1 / mx * 100).toFixed(1)}%"></i><svg style="left:${(s.thr / mx * 100).toFixed(1)}%" width="3" height="16" aria-hidden="true"><rect width="3" height="16" rx="1.5"/></svg></div><p class="s"><span>${K("1위 점수", "Top score")} ${f3(s.s1)}</span><span>${K("기준", "Bar")} ${f3(s.thr)}</span></p></div>` : ""}
      <dl class="wr-dl">${row(K("최근 실제 픽", "Latest live pick"), lv.last ? `${ymd(lv.last.asof)} · ${nm(lv.last.picks)}` : K(`아직 없음${lv.from ? ` <small>${md(lv.from)}부터 ${lv.weeks}주째 확인</small>` : ""}`, `None yet${lv.from ? ` <small>${lv.weeks} weeks since ${md(lv.from)}</small>` : ""}`))}${s.test_last ? row(K("과거 검증 속 신호", "Last in past test"), `${ymd(s.test_last)} <small>${K("실제 픽이 아니에요", "not a live pick")}</small>`) : ""}</dl>${missBox(I)}
      ${foldX(V, "rule", s.sig ? K("어떻게 픽이 됐나요?", "Why is this a pick?") : K("1위인데 왜 픽이 아닌가요?", "No. 1, but why no pick?"), "", () => ruleBox(I))}</section>`;
  }
  function ruleBox(I) {
    const s = I.signal || {}, f3 = v => v.toFixed(3), has = ok(s.s1) && ok(s.thr);
    const t = K("매주 1위는 늘 있지만, 정식 픽은 1위 점수가 최근 2년 치 1위 점수 중 상위 30%에 들 때만 나와요. 그때 상위 3개 테마를 골라요.", "There is a No. 1 every week, but an official pick comes only when its score is in the top 30% of the past two years. Then the top three themes are picked.");
    const n = !has ? "" : s.sig ? K(`이번 주 1위 점수 ${f3(s.s1)}가 기준 ${f3(s.thr)}을 넘었어요.`, `This week’s ${f3(s.s1)} cleared the bar of ${f3(s.thr)}.`) : K(`이번 주 1위 점수는 ${f3(s.s1)}로 기준 ${f3(s.thr)}보다 ${f3(s.thr - s.s1)} 낮아서 쉬어가요.`, `This week’s ${f3(s.s1)} is ${f3(s.thr - s.s1)} short of ${f3(s.thr)}, so we sit out.`);
    let past = "";
    if (ST.sig) { const N = (ST.sig.perf || {}).signal_nonoverlap; past = `<h4 class="wr-h4">${K("1위에 투자했다면 vs 정식 픽", "Buying No. 1 vs official picks")}<small>${K("과거 검증", "past test")}</small></h4>${perfTable(K("정식 픽", "Official picks"))}${N && N.n ? `<p class="wr-t">${K(`기간이 겹치지 않게 세면 정식 픽은 ${N.n}건뿐이고 S&amp;P500을 이긴 비율은 ${N.beat}%예요. 정식 픽이 더 낫다고 확신하기엔 아직 일러요.`, `Counting only non-overlapping periods leaves ${N.n} picks, of which ${N.beat}% beat the S&amp;P 500. It is too early to be sure picks are better.`)}</p>` : ""}<p class="wr-t">${K(`${ST.sig.h}거래일 뒤 · 비용 ${ST.sig.cost_pct}% 뺀 값 · ${ymw(ST.sig.from)}부터. 모델을 고를 때 이미 본 기간이라 새로운 검증은 아니에요.`, `After ${ST.sig.h} trading days and ${ST.sig.cost_pct}% cost, since ${ymw(ST.sig.from)}. The model was chosen on this period, so it is not a new test.`)}</p>`; }
    else if (ST.st.sig !== "err") { loadSig().then(() => { redraw("sec"); redraw("dlg"); }, () => { redraw("sec"); redraw("dlg"); }); past = `<p class="wr-t">${K("과거 검증을 불러오는 중…", "Loading the past test…")}</p>`; }
    else past = `<p class="wr-t">${K("과거 검증 기록을 불러오지 못했어요.", "Could not load the past test.")}</p>`;
    return `<p class="wr-p1">${t}</p>${n ? `<p class="wr-p1">${n} ${K("점수는 테마끼리 비교하는 값이라 오를 확률이나 예상 수익률이 아니에요.", "The score only compares themes. It is not a probability or an expected return.")}</p>` : ""}${past}`;
  }

  /* ── 실제 성과 — 60거래일이 지난 발행본은 한 번 적은 확정 결과, 그 전은 진행 중 값. 없으면 없다고 적는다 ── */
  const perfOf = id => { const d = ((ST.res || {}).results || {})[id], t = ((ST.trk || {}).weeks || {})[id]; return d ? Object.assign({ n: 60, h: 60, done: true, last: d.exit, logged: true }, d) : t ? Object.assign({ done: t.n >= t.h }, t) : null; };
  const stTxt = p => p.done ? K("60거래일 결과", "60-session result") : K(`${p.n}/${p.h}거래일째`, `day ${p.n} of ${p.h}`);
  const avg = L => L.length ? L.reduce((a, x) => a + x.ret, 0) / L.length : null;
  function pathBox(max) {                                                 /* 리포트별로 '1위에 투자했다면'과 '정식 픽'을 나란히 */
    const L = ((ST.rk || {}).weeks || []).map(w => [w, perfOf(w.id)]).filter(x => x[1] && ((x[1].types || {}).ai || [])[0]).reverse().slice(0, max || 12);
    if (!L.length) return `<p class="wr-t">${K("아직 계산할 거래일이 없어요. 기준일 다음 거래일 종가부터 세요.", "No sessions to count yet. Counting starts at the next session’s close.")}</p>`;
    const pub = new Set(issues().map(i => i.id));
    return `<table class="wr-pt"><thead><tr><th>${K("기준일", "As of")}</th><th>${K("1위에 투자했다면", "Buying No. 1")}</th><th>${K("정식 픽", "Official pick")}</th><th>S&amp;P500</th></tr></thead><tbody>${L.map(([w, p]) => { const a = p.types.ai[0]; return `<tr><th scope="row">${mdS(w.asof)}<small>${stTxt(p)}</small></th><td><small><span>${esc(nameOf(null, a.key))}</span></small>${pc1(a.ret)}</td><td>${p.sig ? pc1(avg(p.picks || [])) : p.logged ? `<span class="z">${K("쉬어감", "Sat out")}</span>` : "—"}</td><td>${pc1(p.bench)}</td></tr>`; }).join("")}</tbody></table>
      <p class="wr-t">${L.some(([w]) => !pub.has(w.id)) ? K("첫 발행 전 주는 그때 저장해 둔 순위로 계산했어요. ", "Weeks before the first issue use the ranking saved at the time. ") : ""}${K("다음 거래일 종가에 산 것으로 보고 비용 0.15%를 뺐어요. 60거래일이 되기 전 숫자는 매주 바뀌어요.", "Assumes buying at the next session’s close, less 0.15% cost. Numbers move every week until day 60.")}</p>`;
  }
  function trackBox(I, V) {
    const p = perfOf(I.id), L = p && (p.types || {})[V.type], tech = V.type === "up" || V.type === "reb";
    const one = !p ? `<p class="wr-p1">${K("이 리포트는 아직 성과를 계산할 거래일이 없어요. 기준일 다음 거래일 종가부터 60거래일 동안 지켜봐요.", "No sessions to count yet. We track 60 sessions from the next close.")}</p>`
      : `<div class="wr-pg"><p><b>${p.done ? K("60거래일 확정 결과", "Final 60-session result") : K("진행 중", "In progress")}</b><span>${p.n} / ${p.h}${K("거래일", " sessions")}</span></p><div class="wr-br"><i style="width:${(p.n / p.h * 100).toFixed(1)}%"></i></div><p class="s"><span>${mdS(p.entry)} → ${mdS(p.last)}</span><span>S&amp;P500 ${pc1(p.bench)}</span></p></div>
        ${tech ? `<p class="wr-t">${K(`${tn(V.type)} 순위는 종목 묶음이 달라 아직 성과를 계산하지 않아요.`, `${tn(V.type)} uses a different stock grouping, so results are not calculated yet.`)}</p>` : L && L.some(Boolean) ? `<table class="wr-pt t"><thead><tr><th>${tn(V.type)} TOP 5</th><th>${K("수익률", "Return")}</th><th>${K("시장보다", "vs market")}</th></tr></thead><tbody>${L.map((x, i) => x ? `<tr><th scope="row">${i + 1}. <span>${esc(nameOf(I, x.key))}</span></th><td>${pc1(x.ret)}</td><td>${pc1(x.exc)}</td></tr>` : "").join("")}</tbody></table>` : `<p class="wr-t">${K("이 유형은 계산할 가격 자료가 없어요.", "No price data for this type.")}</p>`}`;
    return `${one}<h4 class="wr-h4">${K("지난 기록", "Track record")}<small>${K("1위 vs 정식 픽", "No. 1 vs official pick")}</small></h4>${pathBox()}`;
  }
  const PICK = ["market", "rise", "signal"];
  const sumLi = s => `<li><b>${EN() ? esc(s.he) : esc(s.h)}</b><span>${say(s)}</span></li>`;
  function sumBox(I, V, all) {
    if (all) return `<ul class="wr-sum">${(I.summary || []).map(sumLi).join("")}</ul>`;
    const S = I.summary || [], on = PICK.filter(k => k !== "signal"), a = S.filter(s => on.includes(s.k)), z = S.filter(s => !on.includes(s.k));   /* 정식 픽은 맨 위 카드에 이미 있다 */
    return `<h4 class="wr-h4">${K("이번 주 요약", "This week in short")}</h4><ul class="wr-sum">${a.map(sumLi).join("")}</ul>${z.length ? foldX(V, "sum", K("요약 더 보기", "More of the summary"), K(`옵션·실물경제·유동성 등 ${z.length}가지`, `${z.length} more points`), () => `<ul class="wr-sum">${z.map(sumLi).join("")}</ul>`) : ""}`;
  }
  const CN = { tech: ["기술", "Technical"], opt: ["옵션", "Options"], econ: ["실물경제", "Economy"], liq: ["유동성", "Liquidity"], ai: ["AI 종합", "AI"] };
  const SLOT = { ai: ["여러 지표를 합친 중기 전망", "Medium-term view from several gauges"], econ: ["산업은 좋은데 주가가 덜 오른 정도 — AI 순위와는 다른 분석", "Industry is strong but price lags — separate from the AI ranking"], move: ["지난주보다 순위가 크게 오른 테마", "Jumped the most since last week"] };
  function cmpBox(I) {
    const C = I.compare || []; if (!C.length) return "";
    const li = c => {
      const row = (((I.types || {})[c.t] || {}).rows || []).find(r => r.k === c.k) || {}, str = ["tech", "opt", "econ", "liq"].filter(k => (c.cells || {})[k] && c.cells[k][2] === "s").map(k => `${K(CN[k][0], CN[k][1])} ${K(c.cells[k][0] + "위", "#" + c.cells[k][0])}`);
      const facts = []; if (c.t === "econ" && ok(c.x5)) facts.push(K(`주가 미반영 ${c.x5}위`, `Price lag #${c.x5}`)); if (c.t === "econ" && ok(c.x9)) facts.push(K(`조기 상승 발굴 ${c.x9}위`, `Early mover #${c.x9}`));
      return `<li><p class="s">${K(SLOT[c.slot][0], SLOT[c.slot][1])}</p><h5><i style="--l:${hue(c.k)[0]};--d:${hue(c.k)[1]}"></i><span>${esc(nameOf(I, c.k))}</span></h5><p class="r">${mark(c.t, I)} ${tn(c.t)} <b>${K(c.r + "위", "#" + c.r)}</b>${c.p != null && c.p > 0 && c.p !== c.r ? ` <small>${K(`지난주 ${c.p}위`, `was #${c.p}`)}</small>` : ""}</p>
        <dl>${facts.length ? `<div><dt>${K("주가와 비교", "Versus price")}</dt><dd>${facts.join(" · ")}</dd></div>` : ""}<div><dt>${K("뽑힌 이유", "Why")}</dt><dd>${(c.why || []).map(w => `<span>${esc(ez(w))}</span>`).join("<br>") || "—"}</dd></div>
        <div><dt>${K("강한 지표", "Strong in")}</dt><dd>${str.length ? `${str.join(" · ")} <small>${K("상위 25%", "top 25%")}</small>` : K("상위 25%에 든 지표 없음", "none in the top 25%")}</dd></div>
        </dl>${chips(row.reps)}</li>`;
    };
    return `${I.brief && window.WB ? `<p class="wr-t">${K("서로 다른 근거로 하나씩 골랐어요", "One per kind of evidence")}</p>` : `<h4 class="wr-h4">${K("핵심 테마 비교", "Key themes compared")}<small>${K("서로 다른 근거로 하나씩 골랐어요", "One per kind of evidence")}</small></h4>`}<ul class="wr-cmp n${C.length}">${C.map(li).join("")}</ul>`;
  }
  function crossBox(I, V) {
    if (!(I.cross || []).length) return `<p class="wr-none">${K("이번 주에는 갱신되지 않았어요.", "Not updated this week.")}</p>`;
    const all = I.cross || [], CK = ["tech", "opt", "econ", "liq", "ai"], n = V.open.xall ? all.length : 10, cl = { s: "s", g: "g", m: "", w: "w" };
    const cell = c => c ? `<td class="${cl[c[2]] || ""}">${c[0]}${c[2] === "w" ? `<small>${K("약함", "weak")}</small>` : ""}</td>` : `<td class="z">—</td>`;
    return `<div class="wr-xw"><table class="wr-x"><thead><tr><th scope="col">${K("테마", "Theme")}</th>${CK.map(c => `<th scope="col">${c === "econ" ? K("실물", "Econ") : c === "liq" && EN() ? "Liq." : c === "tech" && EN() ? "Tech" : c === "opt" && EN() ? "Opt." : K(CN[c][0], CN[c][1])}</th>`).join("")}</tr></thead><tbody>${all.slice(0, n).map(r => `<tr><th scope="row">${(I.reps || {})[r.k] ? `<button type="button" data-wr="xk:${esc(r.k)}" aria-expanded="${V.open.xk === r.k}"><span>${esc(nameOf(I, r.k))}</span></button>` : `<span>${esc(nameOf(I, r.k))}</span>`}${(r.hit || []).length > 1 ? `<em>${K(`${r.hit.length}개 지표 동시 강세`, `Strong in ${r.hit.length}`)}</em>` : ""}</th>${CK.map(c => cell(r[c])).join("")}</tr>${V.open.xk === r.k && (I.reps || {})[r.k] ? `<tr class="xk"><td colspan="6">${chips(I.reps[r.k])}</td></tr>` : ""}`).join("")}</tbody></table></div>
      ${all.length > 10 ? `<button type="button" class="wr-more" data-wr="xall">${V.open.xall ? K("10개만 보기", "Show 10") : K(`전체 ${all.length}개 테마 보기`, `Show all ${all.length}`)}</button>` : ""}
      <p class="wr-lg"><span class="s">${K("상위 25%", "top 25%")}</span><span class="g">${K("상위 절반", "top half")}</span><span class="w">${K("하위 25% 약함", "bottom 25%, weak")}</span><span class="z">— ${K("자료 없음", "no data")}</span></p>
      <p class="wr-t">${K("숫자는 그 지표 안에서의 순위예요. ‘—’는 자료가 없다는 뜻이고 약하다는 판정이 아니에요. AI 종합은 앞의 지표들을 이미 쓰기 때문에 ‘동시 강세’ 수에는 넣지 않았어요.", "Numbers are ranks within each gauge. “—” means no data, not weakness. The AI composite already uses the other gauges, so it is not counted in “strong in”.")}</p>`;
  }

  /* ── 투자금 나눠 보기(설명용) ── */
  const PRE = { con: [70, "보수형", "Cautious"], bal: [50, "균형형", "Balanced"], agg: [30, "공격형", "Bold"] };
  const simKeys = I => [...new Set((I.compare || []).map(c => c.k).concat(topOf(I, "ai").map(r => r.k)))];
  const simOn = I => { const d = (I.compare || []).map(c => c.k); return simKeys(I).filter(k => (k in ST.sim.off ? !ST.sim.off[k] : d.includes(k))); };
  const won = v => K(Math.round(v).toLocaleString("ko-KR") + "원", "₩" + Math.round(v).toLocaleString("en-US"));
  function simOut(I) {
    const S = ST.sim, on = simOn(I), cash0 = on.length ? PRE[S.p][0] : 100, each = on.length ? (100 - cash0) / on.length : 0, pct = v => (Math.round(v * 10) / 10) + "%";
    const rows = on.map(k => ({ k, n: nameOf(I, k), c: hue(k), v: each })), cash = cash0, left = Math.round(S.amt * cash / 100), rest = S.amt - left, amt = rows.map((_, i) => Math.floor(rest / on.length) + (i < rest % on.length ? 1 : 0));   /* 1원 단위까지 합이 맞게 */
    const all = [{ n: K("현금", "Cash"), v: cash, c: null }].concat(rows), R = 52, C = 2 * Math.PI * R; let at = 0;
    const arc = all.map(x => { const len = C * x.v / 100, g = all.length > 1 ? 2.5 : 0, s = `<circle class="${x.c ? "w" : "ca"}" ${x.c ? `style="--l:${x.c[0]};--d:${x.c[1]}"` : ""} cx="70" cy="70" r="${R}" stroke-dasharray="${Math.max(0, len - g).toFixed(2)} ${(C - len + g).toFixed(2)}" stroke-dashoffset="${(-at).toFixed(2)}"/>`; at += len; return s; }).join("");
    return `<div class="wr-do"><svg viewBox="0 0 140 140" role="img" aria-label="${esc(all.map(x => `${x.n} ${pct(x.v)}`).join(", "))}"><g transform="rotate(-90 70 70)">${arc}</g><text x="70" y="66">${K("현금", "Cash")}</text><text class="b" x="70" y="86">${pct(cash)}</text></svg>
      <ul>${all.map((x, i) => `<li><i class="${x.c ? "" : "ca"}" ${x.c ? `style="--l:${x.c[0]};--d:${x.c[1]}"` : ""}></i><span>${esc(x.n)}</span><b>${pct(x.v)}</b>${S.amt ? `<em>${won(i ? amt[i - 1] : left)}</em>` : ""}</li>`).join("")}</ul></div>`;
  }
  function simBox(I) {
    const S = ST.sim, on = simOn(I);
    return `<p class="wr-warn"><b>${K("설명용 시뮬레이션", "Illustration only")}</b> ${K("검증된 배분 비율이 아니고 투자 추천도 아니에요. 비율을 정했을 때 금액이 어떻게 나뉘는지만 보여줘요.", "Not a tested allocation and not advice. It only shows how an amount splits at a given ratio.")}</p>
      ${seg(S.p, Object.keys(PRE).map(k => [k, K(PRE[k][1], PRE[k][2]), "sim"]), "")}
      <label class="wr-amt"><span>${K("투자 가능 금액", "Amount")}</span><input type="text" inputmode="numeric" autocomplete="off" maxlength="19" placeholder="${K("예: 10,000,000", "e.g. 10,000,000")}" value="${S.amt ? S.amt.toLocaleString("en-US") : ""}" data-wramt><b>${K("원", "KRW")}</b></label>
      <div class="wr-chips" role="group" aria-label="${K("관심 테마", "Themes")}">${simKeys(I).map(k => `<button type="button" data-wr="simk:${esc(k)}" aria-pressed="${on.includes(k)}" class="${on.includes(k) ? "on" : ""}"><span>${esc(nameOf(I, k))}</span></button>`).join("")}</div>
      <div class="wr-simo">${simOut(I)}</div><p class="wr-t">${K(`현금 비중은 보수형 70%, 균형형 50%, 공격형 30%로 두고 나머지를 고른 테마에 똑같이 나눴어요. 입력한 금액은 저장하거나 보내지 않아요.`, "Cash is 70% / 50% / 30% and the rest is split equally. The amount is not saved or sent.")}</p>`;
  }

  function basisBox(I) {
    const s = I.signal || {}, lv = s.live || {}, fx = ((ST.fix || {}).fixes || []).filter(f => f.id === I.id), row = (a, b) => `<div><dt>${a}</dt><dd>${b}</dd></div>`;
    return `<dl class="wr-dl">${row(K("기준일", "As of"), K(`${md(I.asof)} 미국장 마감`, `US close, ${md(I.asof)}`))}${row(K("발행", "Published"), esc(String(I.publish_at).slice(0, 16).replace("T", " ")) + K(" (한국시간)", " KST") + (early(I) ? `<br><small>${K("한국·미국 그 주 거래가 먼저 끝나 토요일보다 일찍 냈어요", "Both markets finished the week early")}</small>` : ""))}${missTxt(I) ? row(K("미갱신", "Not updated"), missTxt(I)) : ""}
      ${row(K("AI 모델", "AI model"), `${K("AI 종합 분석", "AI composite")} <small>${esc(s.version || "")}</small>`)}
      ${row(K("정식 신호", "Official signal"), s.na ? K("이번 주 미갱신", "Not updated this week") : s.sig ? K(`발생 — ${(s.picks || []).map(k => esc(nameOf(I, k))).join(", ")}`, `On — ${(s.picks || []).map(k => `<span>${esc(nameOf(I, k))}</span>`).join(", ")}`) : K(`없음 — 1위 점수 ${ok(s.s1) ? s.s1.toFixed(3) : "—"}, 기준 ${ok(s.thr) ? s.thr.toFixed(3) : "—"}`, `None — top score ${ok(s.s1) ? s.s1.toFixed(3) : "—"}, threshold ${ok(s.thr) ? s.thr.toFixed(3) : "—"}`) + `<br><small>${K("점수는 테마끼리 비교하는 값이에요. 수익률이나 확률이 아니에요.", "The score only compares themes. It is not a return or a probability.")}</small>`)}
      ${row(K("실제 운영 신호", "Live signals"), K(`${lv.n || 0}회 (${md(lv.from)}부터)`, `${lv.n || 0} (since ${md(lv.from)})`))}
      ${row(K("결과 확인", "Outcome"), K("‘실제 성과 추적’에서 매주 갱신하고, 60거래일이 지나면 확정해 더 바꾸지 않아요.", "Updated weekly under “Actual results” and fixed for good after 60 sessions."))}</dl>
      ${fx.length ? `<h4 class="wr-h4">${K("정정 이력", "Corrections")}</h4><ul class="wr-sum">${fx.map(f => `<li><b>${esc(mdS(f.at))}</b><span>${esc(K(f.t, f.e || f.t))}</span></li>`).join("")}</ul>` : ""}
      <p class="wr-t">${K("발행한 리포트의 순위와 문장은 나중에 고치지 않아요. 바로잡을 내용이 생기면 원본은 두고 정정 이력으로 따로 적어요. 과거 결과는 앞으로의 수익을 보장하지 않아요.", "Published ranks and text are never edited. Corrections are listed separately. Past results do not guarantee future returns.")}</p>`;
  }

  function body(I, V, root) {
    const L = issues(), latest = L[0] && L[0].id === I.id;
    const wait = root === "sec" && latest && I.id < lastId() ? `<p class="wr-t">${K("이번 주 리포트는 자료를 확인하는 중이라 아직 발행 전이에요. 지난 리포트를 보여드려요.", "This week’s issue is not out yet. Showing the previous one.")}</p>` : "";
    const FX = [foldX(V, "x", K("교차 신호표", "Cross-signal table"), K("여러 지표가 함께 강한 테마", "Themes strong on several gauges"), () => crossBox(I, V)), foldX(V, "perf", K("실제 성과 추적", "Actual results"), (p => p ? stTxt(p) : K("거래 전", "not started"))(perfOf(I.id)), () => trackBox(I, V)), foldX(V, "sim", K("투자금 나눠 보기", "Split an amount"), K("설명용 시뮬레이션", "Illustration only"), () => simBox(I)), foldX(V, "why", K("이 리포트의 근거", "How this was made"), K("기준일 · 모델 · 결과 확인", "Dates, model, outcome"), () => basisBox(I))].join("");
    const bt = `${window.__aiKit ? `<button type="button" class="wr-ask" data-wr="ask">${K("이 브리핑에 대해 AI 비서에게 물어보기", "Ask the AI assistant about this briefing")}</button>` : ""}<div class="wr-bt"><button type="button" data-wr="arch">${K("지난 리포트 보기", "Past reports")}</button><button type="button" data-wr="png">${K("이미지로 저장", "Save as image")}</button></div>`;
    if (I.brief && window.WB) return window.WB.body(I, V, root, { topBox, rankBox, sumBox, cmpBox, folds: () => FX, buttons: bt, wait, lab, hdTag, missBox, after });
    return `<p class="wr-hd"><b>${esc(lab(I.label))}</b>${hdTag(I)}</p><h3 class="wr-hl">${say(I.head || { t: "", e: "" })}</h3>${wait}${topBox(I, V)}
      <div class="wr-g"><div>${rankBox(I, V, root)}</div><div>${sumBox(I, V)}</div></div>${cmpBox(I)}
      ${after(I)}<div class="wr-fs">${FX}</div>${bt}`;
  }

  /* ── 옵션·경제 초보자 화면 구간 ── */
  function section() {
    css();
    const L = issues(), id = L[0] && L[0].id, I = id && ST.iss[id], hd = `<h3 class="oe-h">${NAME()}<small>${K("토요일 오전 9시 발행 · 휴장 주는 더 일찍", "Saturdays 9:00 a.m. KST, earlier in holiday weeks")}</small></h3>`;
    let b;
    if (I && ST.rk) b = body(I, ST.sec, "sec");
    else if (ST.st.idx === "err" || (id && (ST.st[id] === "err" || ST.st.rk === "err"))) b = `<p class="wr-none">${K("주간 리포트를 불러오지 못했어요.", "Could not load the report.")} <button type="button" class="wr-lk" data-wr="retry">${K("다시 불러오기", "Retry")}</button></p>`;
    else if (ST.idx && !id) b = `<p class="wr-none">${K(`첫 리포트는 ${nextTxt()}에 나와요.`, `The first report comes out on ${nextTxt()}.`)}</p>`;
    else { b = `<p class="wr-none">${K("주간 리포트를 불러오는 중…", "Loading the report…")}</p>`; full().then(() => redraw("sec"), () => redraw("sec")); }
    return `<section class="oe-s wr" id="wrSec" data-wrroot="sec" data-wrid="${id || ""}" aria-label="${NAME()}">${hd}${b}</section>`;
  }
  function redraw(root) {
    late(() => {
      if (root === "sec") { const el = document.getElementById("wrSec"); if (el) keepFocus(el, () => { el.outerHTML = section(); return document.getElementById("wrSec"); }); }
      else { const el = document.querySelector("#wrDlg .wr-bd"); if (el && DLG.draw) keepFocus(el, () => { const t = el.scrollTop; el.innerHTML = DLG.draw(); el.scrollTop = t; return el; }); }
    });
  }
  function keepFocus(el, f) {
    const a = document.activeElement, k = a && el.contains(a) && a.dataset ? a.dataset.wr : null, n = f();
    if (k && n) { const b = [...n.querySelectorAll("[data-wr]")].find(x => x.dataset.wr === k); if (b) b.focus({ preventScroll: true }); }
  }

  /* ── 창(지난 리포트 원본 · 발행 목록 · 순위 추이) ── */
  const DLG = { draw: null, back: null, ret: null };
  function dialog(title, draw, back) {
    css(); let d = document.getElementById("wrDlg");
    if (!d) {
      DLG.ret = document.activeElement; d = document.createElement("div"); d.id = "wrDlg"; d.className = "wr";
      d.innerHTML = `<div class="wr-p" role="dialog" aria-modal="true" aria-labelledby="wrDt"><div class="wr-dh"><button type="button" class="wr-bk" data-wr="back" aria-label="${K("뒤로", "Back")}"><i></i></button><b id="wrDt"></b><button type="button" class="wr-cl" data-wr="close" aria-label="${K("닫기", "Close")}">×</button></div><div class="wr-bd" data-wrroot="dlg" tabindex="-1"></div></div>`;
      document.body.appendChild(d); document.documentElement.classList.add("wr-lock");
    }
    DLG.draw = draw; DLG.back = back || null; d.querySelector("#wrDt").textContent = title; d.querySelector(".wr-bk").hidden = !back;
    const b = d.querySelector(".wr-bd"); b.dataset.wrid = ""; b.innerHTML = draw(); b.scrollTop = 0; b.focus({ preventScroll: true });
  }
  function close() { const d = document.getElementById("wrDlg"); if (!d) return; d.remove(); document.documentElement.classList.remove("wr-lock"); DLG.draw = DLG.back = null; if (DLG.ret && DLG.ret.isConnected) DLG.ret.focus({ preventScroll: true }); DLG.ret = null; }
  const none = t => `<p class="wr-none">${t}</p>`;
  const NONE0 = () => K(`아직 발행된 리포트가 없어요. 첫 리포트는 ${nextTxt()}에 나와요.`, `No reports yet. The first comes out on ${nextTxt()}.`), FAIL = () => `${K("리포트를 불러오지 못했어요.", "Could not load reports.")} <button type="button" class="wr-lk" data-wr="retry">${K("다시 불러오기", "Retry")}</button>`;
  function open(id, back) {
    Object.assign(ST.dlg, { type: "ai", per: 2, sel: "", open: {}, tab: "" });
    const T = NAME();
    dialog(T, () => none(K("불러오는 중…", "Loading…")), back);
    return full(id).then(I => { if (!document.getElementById("wrDlg")) return; if (!I) return dialog(T, () => none(NONE0()), back); dialog(T, () => body(I, ST.dlg, "dlg"), back); document.querySelector("#wrDlg .wr-bd").dataset.wrid = I.id; })
      .catch(() => { DLG.redo = () => open(id, back); dialog(T, () => none(FAIL()), back); });
  }
  const ymOf = i => { const m = /^wr-(\d{4})-(\d{2})/.exec(i.id); return m ? m[1] + "-" + m[2] : ""; };
  const ymTxt = ym => K(`${+ym.slice(0, 4)}년 ${+ym.slice(5)}월`, `${MON[+ym.slice(5) - 1]} ${ym.slice(0, 4)}`);
  const itemHtml = i => `<li><button type="button" data-wr="open:${esc(i.id)}"><b>${esc(lab(i.label))}</b><small>${K(`${md(String(i.publish_at))} 발행`, `Published ${md(String(i.publish_at))}`)}</small><span>${say(i.head || { t: "", e: "" })}</span>${(p => { const a = p && ((p.types || {}).ai || [])[0]; return a ? `<span class="pf">${K("1위", "No. 1")} ${pc1(a.ret)} <small>S&amp;P500 ${pc1(p.bench)} · ${stTxt(p)}</small></span>` : ""; })(perfOf(i.id))}</button></li>`;
  /* 발행 목록 — 들어오면 바로 카드로 보인다. 카드 어디를 눌러도(안의 버튼 포함) 그 브리핑이 열린다 */
  const pubTxt = i => { const d = String(i.publish_at).slice(0, 10), w = new Date(d + "T00:00:00Z").getUTCDay(); return K(`${md(d)}(${"일월화수목금토"[w]}) 발행`, `Published ${["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"][w]} ${md(d)}`); };
  const cardHtml = (i, top) => {
    const w = (((ST.iss[i.id] || {}).brief || {}).week || {}).say, h = say(i.head || { t: "", e: "" });
    return `<li class="wr-ac${top ? " top" : ""}" data-wr="open:${esc(i.id)}"><p class="p">${top ? `<span class="wr-b p">${K("최신", "Latest")}</span>` : ""}${pubTxt(i)}</p><h4>${esc(lab(i.label))}</h4><p class="h">${w ? esc(K(w.k, w.e)) : h}</p>${w ? `<p class="a">AI ${K("순위", "ranking")} · ${h}</p>` : ""}<button type="button" class="r" aria-label="${esc(lab(i.label))} ${K("리포트 보기", "View report")}">${K("리포트 보기", "View report")} <i aria-hidden="true">→</i></button></li>`;
  };
  const PER = 8;
  function archive(ym, back) {
    const T = K("지난 주간 리포트", "Past weekly reports"); let n = PER;
    const pick = () => { const L = issues(); return ym && L.some(i => ymOf(i) === ym) ? L.filter(i => ymOf(i) === ym) : L; };
    const heads = () => Promise.all(pick().slice(0, n).map(i => loadIss(i.id).catch(() => 0)));      /* 카드에 적을 그 주의 한 줄. 못 받으면 목록에 저장된 제목을 쓴다 */
    const draw = () => {
      const L = issues(); if (!L.length) return none(NONE0());
      const yms = [...new Set(L.map(ymOf))], on = yms.includes(ym) ? ym : "", R = pick();
      return `${ym && !on ? `<p class="wr-t">${K(`${ymTxt(ym)}에는 발행된 리포트가 없어서 전체를 보여드려요.`, `No reports in ${ymTxt(ym)}, so here are all of them.`)}</p>` : ""}
        ${yms.length > 1 ? `<div class="wr-fl"><span>${K(`브리핑 ${R.length}편`, `${R.length} briefings`)}</span><select data-wrym aria-label="${K("기간 고르기", "Choose a period")}"><option value="">${K("전체 기간", "All dates")}</option>${yms.map(v => `<option value="${v}"${v === on ? " selected" : ""}>${ymTxt(v)} (${L.filter(i => ymOf(i) === v).length})</option>`).join("")}</select></div>` : ""}
        <ul class="wr-ar">${R.slice(0, n).map(i => cardHtml(i, i === L[0])).join("")}</ul>${R.length > n ? `<button type="button" class="wr-more" data-wr="amore">${K("이전 브리핑 더 보기", "Show earlier briefings")}</button>` : ""}
        <p class="wr-t nx">${K(`다음 브리핑은 ${nextTxt()}에 나와요.`, `Next briefing: ${nextTxt()}.`)}</p>
        <section class="wr-aih"><h4 class="wr-h4">${K("AI 예측 성과 추적", "Tracking the AI ranking")}</h4><p class="wr-t">${K("브리핑과 별개로, AI 1위 테마를 그때 샀다면 어땠을지 매주 확인한 기록이에요.", "Separate from the briefings: how buying the AI’s No. 1 theme would have done, checked weekly.")}</p>${pathBox()}</section>`;
    };
    DLG.arch = () => archive(ym); DLG.setYm = v => { ym = v; n = PER; heads().then(() => redraw("dlg")); }; DLG.more = () => { n += PER; heads().then(() => redraw("dlg")); };
    dialog(T, () => none(K("불러오는 중…", "Loading…")), back);
    return Promise.all([loadIdx().then(heads), opt1("rk", "ranks.json", d => ST.rk = d), opt1("res", "results.json", d => ST.res = d), opt1("trk", "track.json", d => ST.trk = d)]).then(() => document.getElementById("wrDlg") && dialog(T, draw, back)).catch(() => { DLG.redo = () => archive(ym, back); dialog(T, () => none(FAIL()), back); });
  }

  /* ── 이미지로 저장 — 화면과 같은 자리·같은 색으로 캔버스에 그린다(흰 배경) ── */
  /* 순위 곡선을 캔버스에 — 기존 이미지와 새 브리핑 이미지가 같이 쓴다 */
  function art(x, g, T, tr) {
    g.W.forEach((w, i) => { const t = colLab(g, i); if (t) T(t, g.xs[i] + (i === 0 ? -5 : i === g.W.length - 1 ? 5 : 0), 13, 12, i === g.W.length - 1 ? 600 : 400, i === g.W.length - 1 ? "#191f28" : "#6b7684", i === 0 ? "left" : i === g.W.length - 1 ? "right" : "center"); });
    const lane = r => { if (g.y[r] == null) return; x.strokeStyle = "#ecedf0"; x.lineWidth = 1; x.beginPath(); x.moveTo(g.x0, g.y[r]); x.lineTo(g.x1, g.y[r]); x.stroke(); T(r ? (EN() ? String(r) : r + "위") : g.outTxt, g.x0 - 13, g.y[r] + 4, 11.5, 400, "#6b7684", "right"); };
    [1, 2, 3, 4, 5].concat(g.outs, g.zero ? [0] : []).forEach(lane);
    if (g.sepY) { x.strokeStyle = "#c5ccd6"; x.setLineDash([3, 4]); x.beginPath(); x.moveTo(g.x0 + 4, g.sepY); x.lineTo(g.x1, g.sepY); x.stroke(); x.setLineDash([]); T(K("TOP 5 밖", "Below 5"), g.x0 - 4, g.sepY + 4, 10, 400, "#8b95a1", "right"); }
    g.L.forEach(l => { x.strokeStyle = l.c[0]; x.lineWidth = 2.4; x.lineCap = "round"; segs(g, l).forEach(q => { const c = (q[2] - q[0]) * .48; x.setLineDash(q[4] ? [4, 5] : []); x.beginPath(); x.moveTo(q[0], q[1]); x.bezierCurveTo(q[0] + c, q[1], q[2] - c, q[3], q[2], q[3]); x.stroke(); }); x.setLineDash([]); });
    g.L.forEach(l => l.p.forEach((v, i) => { const n = l.p.length; if (v == null || !(i === 0 || i === n - 1 || n <= 4 || l.p[i - 1] == null || l.p[i + 1] == null)) return; x.beginPath(); x.arc(g.xs[i], g.y[v], 6.5, 0, 7); x.fillStyle = "#fff"; x.fill(); x.beginPath(); x.arc(g.xs[i], g.y[v], n > 5 && i !== n - 1 ? 3.6 : 5, 0, 7); x.fillStyle = l.c[0]; x.fill(); }));
    g.L.forEach(l => { const n = l.p.length, r = l.p[n - 1]; if (r == null) return; T(tr(l.name), g.x1 + 15, g.y[r] + (n >= 2 ? -1 : 4), 13.5, 600, "#191f28"); if (n >= 2) { const pv = l.p[n - 2], d = pv > 0 && r > 0 ? pv - r : 0; T(moveTxt(pv, r, g.W[n - 2]) + (d ? ` ${d > 0 ? "▲" : "▼"}${Math.abs(d)}` : ""), g.x1 + 15, g.y[r] + 14, 11, 400, "#6b7684"); } });
  }
  function paint(I, V) {
    if (!V.solo && window.WN && window.WN.on(I)) return window.WN.paint(I, V, { geom, art });
    const W = 1080, pad = 64, s = 2.1, cw = (W - pad * 2) / s, pr = periods(I, V.type), g = geom(I, V.type, V.solo ? V.per : pr.o.includes(V.per) ? V.per : pr.o[0] || 1, cw, V.keys);
    const cv = document.createElement("canvas"), x = cv.getContext("2d"), F = getComputedStyle(document.body).fontFamily, tr = t => (EN() && window.__i18n ? window.__i18n.tr(t) : t);
    const plain = o => (EN() ? String(o.e).replace(/\{\{(.+?)\}\}/g, (_, n) => tr(n)) : o.t), font = (z, w) => { x.font = `${w || 400} ${z}px ${F}`; };
    const wrap = (t, max) => { const o = []; let l = ""; String(t).split(/(?<=\s)/).forEach(w => { if (x.measureText(l + w).width > max && l) { o.push(l); l = w; } else l += w; }); if (l) o.push(l); return o; };
    font(34); const ps = (V.solo && (V.keys || V.per !== pr.o[0]) ? [] : (I.summary || []).filter(a => PICK.includes(a.k))).map(a => [EN() ? a.he : a.h, wrap(plain(a), W - pad * 2)]), B = I.brief && window.WB && !V.solo ? window.WB.lines(I) : null, bh = B ? 190 + B.days.length * 52 + 142 : 0, hy = 250 + bh, gh = g.h * s;
    cv.width = W; cv.height = Math.round(hy + 70 + gh + 50 + ps.reduce((a, p) => a + 52 + p[1].length * 50 + 26, 0) + 110);
    const T = (t, a, b, z, w, c, al) => { font(z, w); x.fillStyle = c; x.textAlign = al || "left"; x.fillText(t, a, b); };
    x.fillStyle = "#fff"; x.fillRect(0, 0, W, cv.height);
    T(NAME(), pad, 100, 34, 600, "#6b7684"); T(`${lab(I.label)} · ${K(`${md(I.asof)} 미국장 마감 기준`, `US close ${md(I.asof)}`)}`, W - pad, 100, 28, 400, "#8b95a1", "right");
    font(B ? 44 : 50, 700); wrap(B ? B.hl : plain(I.head), W - pad * 2).slice(0, 1).forEach(t => T(t, pad, 180, B ? 44 : 50, 700, "#191f28"));
    if (B) {                                                              /* 핵심 숫자 넷 · 요일별 한 줄 · 로봇 한 줄(이 기기의 모의주문은 넣지 않는다) */
      const cw4 = (W - pad * 2) / 4; B.kp.forEach((k, i) => { T(k[0], pad + cw4 * i, 256, 27, 400, "#6b7684"); T(k[1], pad + cw4 * i, 302, 40, 700, k[2] > 0 ? "#d92f3a" : k[2] < 0 ? "#2f6fd6" : "#191f28"); });
      x.fillStyle = "#ecedf0"; x.fillRect(pad, 336, W - pad * 2, 2); B.days.forEach((d, i) => { T(d[0], pad, 388 + i * 52, 29, 600, "#191f28"); T(d[1], pad + 150, 388 + i * 52, 29, 400, "#4b5563"); });
      const by = 388 + B.days.length * 52; x.fillStyle = "#ecedf0"; x.fillRect(pad, by - 26, W - pad * 2, 2); if (B.bot) { T(B.bot[0], pad, by + 26, 29, 600, "#191f28"); T(B.bot[1], pad, by + 72, 29, 400, "#4b5563"); }
    }
    T(V.keys ? `${tr(nameOf(I, V.keys[0]))} · ${tn(V.type)} ${K("순위 추이", "rank trend")}` : `${tn(V.type)} TOP 5`, pad, hy, 32, 600, "#191f28");
    x.save(); x.translate(pad, hy + 40); x.scale(s, s);
    art(x, g, T, tr);
    x.restore();
    let y = hy + 40 + gh + 60;
    ps.forEach(p => { T(p[0], pad, y, 30, 600, "#6b7684"); y += 50; p[1].forEach(t => { T(t, pad, y, 34, 400, "#191f28"); y += 50; }); y += 26; });
    T(K("관찰용 순위예요. 매수 신호나 수익을 보장하는 자료가 아니에요.", "For observation only. Not a buy signal or a guarantee of returns."), pad, cv.height - 56, 26, 400, "#8b95a1");
    return cv;
  }
  function save(I, V) {
    paint(I, V).toBlob(b => { if (!b) return; const a = document.createElement("a"), u = URL.createObjectURL(b); a.href = u; a.download = `weekly-report-${I.id.slice(3)}.png`; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(u), 20000); }, "image/png");
  }

  /* ── 누름 ── */
  function act(e, b) {
    const m = /^([a-z]+):?(.*)$/.exec(b.dataset.wr) || [], a = m[1], v = m[2], box = b.closest("[data-wrroot]"), root = box ? box.dataset.wrroot : "", V = root === "dlg" ? ST.dlg : ST.sec, I = box && ST.iss[box.dataset.wrid];
    e.preventDefault();
    if (a === "type") { V.type = v; V.sel = ""; redraw(root); }
    else if (a === "per") { V.per = +v; redraw(root); }
    else if (a === "sel") { V.sel = V.sel === v ? "" : v; redraw(root); }
    else if (a === "xall") { V.open.xall = !V.open.xall; redraw(root); }
    else if (a === "go") { if (root === "dlg") close(); if (typeof gotoStock === "function") gotoStock(v); }
    else if (a === "xk") { V.open.xk = V.open.xk === v ? "" : v; redraw(root); }
    else if (a === "sim") { ST.sim.p = v; redraw(root); }
    else if (a === "simk" && I) { ST.sim.off[v] = simOn(I).includes(v); redraw(root); }
    else if (a === "ask") { const k = window.__aiKit; if (k) { if (root === "dlg") close(); k.open(); } }
    else if (a === "arch") archive("", root === "dlg" && I ? () => open(I.id) : null);
    else if (a === "open") { const r = DLG.arch; open(v, document.getElementById("wrDlg") ? r : null); }
    else if (a === "amore" && DLG.more) DLG.more();
    else if (a === "png" && I) save(I, V);
    else if (a === "retry") { ST.st = {}; if (root === "dlg" && DLG.redo) DLG.redo(); else redraw("sec"); }
    else if (window.WB && window.WB.act(a, v, V, I, root)) return;
    else if (a === "back" && DLG.back) DLG.back();
    else if (a === "close") close();
  }
  document.addEventListener("click", e => {
    const t = e.target; if (!t || !t.closest) return;
    if (t.id === "wrDlg") return close();
    const b = t.closest("[data-wr]"); if (b && !b.disabled) return act(e, b);
    const s = t.closest(".wr-f>summary");
    if (s) { const d = s.parentElement, box = d.closest("[data-wrroot]"); e.preventDefault(); const V = box && box.dataset.wrroot === "dlg" ? ST.dlg : ST.sec; V.open[d.dataset.wrf] = !V.open[d.dataset.wrf]; redraw(box ? box.dataset.wrroot : "sec"); }
  });
  document.addEventListener("keydown", e => {
    const d = document.getElementById("wrDlg");
    if (e.key === "Escape" && d) { e.preventDefault(); e.stopPropagation(); return close(); }
    if ((e.key === "Enter" || e.key === " ") && e.target.closest && e.target.closest("svg [data-wr]")) act(e, e.target.closest("svg [data-wr]"));
    if (e.key === "Tab" && d) { const f = [...d.querySelectorAll('button:not([disabled]):not([hidden]),input,select,summary,[tabindex="0"]')].filter(x => x.getClientRects().length); if (!f.length) return; const i = f.indexOf(document.activeElement); if (e.shiftKey ? i <= 0 : i === f.length - 1) { e.preventDefault(); f[e.shiftKey ? f.length - 1 : 0].focus(); } }
  }, true);
  document.addEventListener("change", e => { const t = e.target; if (t && t.matches && t.matches("#wrDlg [data-wrym]") && DLG.setYm) DLG.setYm(t.value); });
  document.addEventListener("input", e => {
    const t = e.target; if (!t || !t.matches || !t.matches("[data-wramt]")) return;
    const at = t.value.length - (t.selectionStart || 0), n = Math.min(1e12, +t.value.replace(/[^\d]/g, "") || 0), box = t.closest("[data-wrroot]"), I = ST.iss[box && box.dataset.wrid];
    ST.sim.amt = n; t.value = n ? n.toLocaleString("en-US") : ""; const p = Math.max(0, t.value.length - at); try { t.setSelectionRange(p, p); } catch (x) {}
    const o = box.querySelector(".wr-simo"); if (o && I) o.innerHTML = simOut(I);
  });
  let RW = innerWidth, RT = 0;
  addEventListener("resize", () => { if (innerWidth === RW) return; RW = innerWidth; clearTimeout(RT); RT = setTimeout(() => { if (document.querySelector("#wrSec .wr-hl")) redraw("sec"); if (document.querySelector("#wrDlg .wr-hl")) redraw("dlg"); }, 200); });

  /* ── 리포트 자리로 이동(알림·AI 비서) — 초보자 화면이면 그 구간으로, 전문가 화면이면 창으로 ── */
  async function go() {
    if (ST.idx) seen(lastId() || "");
    const pro = typeof PRO === "function" ? PRO() : false, sec = () => document.getElementById("wrSec"), tab = document.querySelector('[data-tab="econ"]');
    if (pro || !tab) return open();
    if (typeof state === "undefined" || state.tab !== "econ") tab.click();
    let stop = false; const off = () => { stop = true; }; ["wheel", "touchmove", "keydown"].forEach(k => addEventListener(k, off, { once: true, passive: true }));
    for (let i = 0; i < 100 && !(sec() && sec().querySelector(".wr-hl")); i++) { if (ST.st.idx === "err" && sec()) break; await new Promise(r => setTimeout(r, 100)); }
    if (!sec()) return open();
    const top = () => { const h = document.querySelector("header"), hh = h && getComputedStyle(h).position === "sticky" ? h.getBoundingClientRect().height : 0; return sec().getBoundingClientRect().top + scrollY - hh - 6; };
    for (let i = 0, last = -1; i < 8 && !stop; i++) { const t = Math.max(0, top()); if (Math.abs(t - last) > 2) scrollTo({ top: t, behavior: "auto" }); last = t; await new Promise(r => setTimeout(r, 250)); }
  }

  /* ── AI 종합 분석 보조 — 신호 빈도(작은 상자)와 믿을 만한지(기존 '과거 검증 결과' 안). 저장된 주별 기록만 세고 새 확률·예상 수익을 만들지 않는다 ── */
  const aiCore = () => { const D = window.__ED || {}; return (D.core || []).find(c => c.id === "c3") || {}; }, ymd = d => K(`${d.slice(0, 4)}.${+d.slice(5, 7)}.${+d.slice(8, 10)}`, `${MON[d.slice(5, 7) - 1]} ${+d.slice(8, 10)}, ${d.slice(0, 4)}`), ymw = d => K(`${d.slice(0, 4)}년 ${+d.slice(5, 7)}월`, `${MON[d.slice(5, 7) - 1]} ${d.slice(0, 4)}`);
  function freqCalc(S, liveFrom) {
    const W = S.weeks, st = W.map((w, i) => (w[1] && !(i && W[i - 1][1]) ? i : -1)).filter(i => i >= 0), k = d => +d.slice(0, 4) * 12 + +d.slice(5, 7) - 1, m0 = k(W[0][0]), mon = Array(k(W[W.length - 1][0]) - m0 + 1).fill(0);
    st.forEach(i => mon[k(W[i][0]) - m0]++); const s = mon.slice().sort((a, b) => a - b), h = s.length >> 1, wait = []; let run = 0, seen1 = false;
    W.forEach(w => { if (w[1]) { if (run && seen1) wait.push(run); run = 0; seen1 = true; } else run++; });
    const past = W.filter(w => w[1] && !(liveFrom && w[0] >= liveFrom));
    return { n: W.length, from: W[0][0], to: W[W.length - 1][0], starts: st.length, mean: st.length / mon.length, med: s.length % 2 ? s[h] : (s[h - 1] + s[h]) / 2, zero: mon.filter(v => !v).length / mon.length * 100, months: mon.length, gap: st.length > 1 ? (st[st.length - 1] - st[0]) / (st.length - 1) : null, max: Math.max(0, ...wait, run), last: past.length ? past[past.length - 1][0] : null, cur: run, wait, longer: wait.filter(v => v > run).length };
  }
  const wkN = n => K(`${n}주`, `${n} wk`), hdG = t => `<div class="gl-h"><b>${t}</b><button type="button" class="gl-x" aria-label="${K("닫기", "Close")}">×</button></div>`;
  function freqHtml() {
    const L = aiCore().live || {}, F = freqCalc(ST.sig, L.from), n = L.weeks ? L.weeks - L.rest : null, r = (a, b) => `<div><dt>${a}</dt><dd>${b}</dd></div>`, rare = F.wait.length >= 10 && F.longer / F.wait.length < .1;
    return `<div class="wr-fq" data-noi18n>${hdG(K("신호 빈도", "Signal frequency"))}<h5>${K("과거 검증", "Past test")}<small>${ymw(F.from)}~${ymw(F.to)}</small></h5><dl>${r(K("월평균 새 신호", "New signals per month"), K(`${F.mean.toFixed(1)}회`, F.mean.toFixed(1)))}${r(K("월별 가운데값", "Monthly median"), K(`${F.med}회`, F.med))}${r(K("신호 사이 평균 간격", "Average gap"), F.gap == null ? K("집계 불가", "n/a") : K(`약 ${Math.round(F.gap)}주`, `about ${Math.round(F.gap)} wk`))}${r(K("신호 없던 달", "Months without one"), Math.round(F.zero) + "%")}${r(K("가장 길었던 대기", "Longest wait"), wkN(F.max))}${r(K("최근 신호", "Latest signal"), F.last ? ymd(F.last) : K("없음", "none"))}</dl>
      <h5>${K("실제 운영", "Live")}<small>${L.from ? K(`${ymd(L.from)}부터`, `since ${ymd(L.from)}`) : ""}</small></h5><dl>${r(K("신호 횟수", "Signals"), n == null ? K("추적 중", "tracking") : K(`${n}회`, n))}${r(K("최근 신호", "Latest signal"), L.last && L.last.signal ? ymd(L.last.signal) : K("아직 없음", "none yet"))}${r(K("지금 대기", "Current wait"), wkN(F.cur))}</dl>
      <p>${F.wait.length >= 10 ? K(`과거 대기 ${F.wait.length}번 중 ${F.longer}번이 지금보다 길었어요. ${rare ? "드물게 긴 편이에요." : "흔한 수준이에요."}`, `${F.longer} of ${F.wait.length} past waits were longer. ${rare ? "This is unusually long." : "This is common."}`) : K("비교할 과거 대기가 아직 적어요.", "Too few past waits to compare.")}</p><p class="m">${K("일주일에 한 번 판정해요. 이어진 신호는 한 번으로, 신호 없는 달은 0회로 셌어요.", "Judged once a week. A continuing signal counts once and months without one count as 0.")}</p></div>`;
  }
  function freq(b) {
    css(); const G = window.GL; if (!G || !G.open) return; const lb = K("신호 빈도", "Signal frequency");
    if (ST.sig) return G.open(b, freqHtml(), lb); G.open(b, hdG(lb) + `<p>${K("불러오는 중…", "Loading…")}</p>`, lb);
    loadSig().then(() => b.isConnected && G.open(b, freqHtml(), lb)).catch(() => b.isConnected && G.open(b, hdG(lb) + `<p>${K("기록을 불러오지 못했어요.", "Could not load the record.")}</p>`, lb));
  }
  (window.GLP = window.GLP || {}).freq = freq;
  function perfTable(first) {
    const P = ST.sig.perf || {}, B = ST.sig.base || {}, p = v => (v == null ? "—" : v.toFixed(1) + "%"), q = v => (v == null ? "—" : (v > 0 ? "+" : v < 0 ? "−" : "") + Math.abs(v).toFixed(1) + "%p"), r = (a, x, n) => (x ? `<tr><th>${a}<small>${n}</small></th><td>${p(x.up)}</td><td>${p(x.beat)}</td><td>${q(x.med_exc)}</td></tr>` : "");
    return `<table class="wr-pf"><thead><tr><th></th><th>${K("오른 비율", "Rose")}</th><th>${K("S&amp;P500 이긴 비율", "Beat S&amp;P 500")}</th><th>${K("초과수익 가운데값", "Median excess")}</th></tr></thead><tbody>${r(first || K("정식 신호", "Actual signal"), P.signal, K(`${(P.signal || {}).n}건 · ${(P.signal || {}).weeks}주`, `${(P.signal || {}).n} picks · ${(P.signal || {}).weeks} wk`))}${r(K("매주 1위 테마", "No. 1 every week"), P.top1, K(`${(P.top1 || {}).n}건`, `${(P.top1 || {}).n}`))}${r(K("대기한 주의 1위", "No. 1 while waiting"), P.rest_top1, K(`${(P.rest_top1 || {}).n}건`, `${(P.rest_top1 || {}).n}`))}<tr><th>${K("아무 테마나", "Any theme")}<small>${K("기준선", "baseline")}</small></th><td>${p(B.up)}</td><td>${p(B.beat)}</td><td>—</td></tr>${r(K("겹치지 않게 센 신호", "Non-overlapping signals"), P.signal_nonoverlap, K(`${(P.signal_nonoverlap || {}).n}건 · 표본 적음`, `${(P.signal_nonoverlap || {}).n} · small sample`))}</tbody></table>`;
  }
  function trust(c, redo) {
    css(); if (!ST.sig) { if (ST.st.sig === "err") return `<p class="wr-tr0">${K("신호 기록을 불러오지 못했어요.", "Could not load the signal record.")}</p>`; loadSig().then(redo, redo); return `<p class="wr-tr0">${K("신호 기록을 불러오는 중…", "Loading the signal record…")}</p>`; }
    const P = ST.sig.perf || {}, w = ST.sig.weeks.find(x => x[0] === c.asof), L = c.live || {};
    return `<div class="wr-tr" data-noi18n><p><b>${K("매수 조건", "Buy condition")}</b> ${w ? (w[1] ? K(`1위 점수 ${w[2].toFixed(3)}가 기준 ${w[3].toFixed(3)}을 넘었어요.`, `Top score ${w[2].toFixed(3)} passed the bar of ${w[3].toFixed(3)}.`) : K(`1위 점수 ${w[2].toFixed(3)} · 기준 ${w[3].toFixed(3)} 이상이어야 해요. 충족 대기 중이에요.`, `Top score ${w[2].toFixed(3)}. It needs ${w[3].toFixed(3)} or more, so we are waiting.`)) : K("1위 점수가 최근 2년 중 상위 30% 안에 들어야 해요.", "The top score must be in the top 30% of the past two years.")}${L.weeks ? K(` 실제 운영 ${L.weeks}주 동안 신호는 ${L.weeks - L.rest}회예요.`, ` ${L.weeks - L.rest} live signal(s) in ${L.weeks} weeks.`) : ""}</p>
      <p><b>${K("순위와 신호, 얼마나 달랐나", "Rank versus signal")}</b></p>${perfTable()}
      ${c.ind && ok(c.ind.win) && P.signal && Math.abs(c.ind.win - P.signal.up) >= .5 ? `<p class="m">${K(`위에 적힌 ${c.ind.win}%는 ${md(c.asof)} 순위를 낼 때 계산한 값이에요. 자료를 다시 받아 같은 방법으로 계산하니 ${P.signal.up}%로 나왔어요.`, `The ${c.ind.win}% above was calculated with the ${md(c.asof)} ranking. Recalculated the same way on refreshed data, it is ${P.signal.up}%.`)}</p>` : ""}<p class="m">${K(`${ST.sig.h}거래일 뒤 · 비용 ${ST.sig.cost_pct}% 뺀 값 · ${ymw(ST.sig.from)}부터. 모델을 고를 때 이미 본 기간이라 새로운 검증은 아니에요. 평균은 몇 번의 큰 상승이 끌어올려서 가운데값으로 적었어요.`, `After ${ST.sig.h} trading days and ${ST.sig.cost_pct}% cost, since ${ymw(ST.sig.from)}. The model was chosen on this period, so it is not a new test. Medians are shown because a few big gains lift the average.`)}</p><p class="m">${K("순위 점수는 오를 확률이나 예상 수익률이 아니라서 바꿔 적지 않아요. 옵션 수급·실물경제 유형은 저장된 기간이 짧아 따로 집계할 수 없어요.", "The score is not a probability or an expected return. Option and real-economy types have too little history to test on their own.")}</p></div>`;
  }

  /* ── 새 리포트 알림(첫 화면) — 화면 위에 잠깐 떠서 배치를 밀지 않고, 3초 뒤나 다른 곳을 누르면 통째로 없어진다 ── */
  const SEEN = "ss-wr-seen", seen = id => { try { if ((localStorage.getItem(SEEN) || "") < id) localStorage.setItem(SEEN, id); } catch (e) {} };
  function notice(id, still) {
    if (document.getElementById("wrNew")) return Promise.resolve(); css(); seen(id);
    return new Promise(done => {
      const b = document.createElement("button"); b.type = "button"; b.id = "wrNew"; b.setAttribute("data-noi18n", "");
      b.innerHTML = `<span class="h"><svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3.5 16.5c5 0 5-9 10-9h3"/><path d="M3.5 7.5c5 0 5 9 10 9h3"/><circle cx="19" cy="7.5" r="1.8"/><circle cx="19" cy="16.5" r="1.8"/></svg><b>${K("주간 리포트", "Weekly Report")}</b></span><span class="t" role="status">${K("새로운 주간 리포트가 나왔어요! 이번 주 순위 변화를 확인해 보세요.", "The new weekly report is out! See how the rankings changed this week.")}</span>`;
      let t1, t2; const end = () => { clearTimeout(t1); clearTimeout(t2); document.removeEventListener("pointerdown", out, true); b.remove(); done(); }, out = e => { if (!b.contains(e.target)) end(); };
      b.onclick = () => { end(); go(); }; document.body.appendChild(b); document.addEventListener("pointerdown", out, true);
      t1 = setTimeout(() => b.classList.add("off"), 2760); t2 = setTimeout(end, 3000); if (still && !still()) end();
    });
  }

  /* ── 자연어 조회(AI 비서) — 저장된 발행본과 순위 기록만 답한다. 없는 달·없는 주는 없다고 적는다 ── */
  const TRE = [["up", /상승 ?주도|주도 ?테마|technical lead/i], ["reb", /반등|rebound/i], ["opt", /옵션|option/i], ["econ", /실물|경제|econom/i], ["liq", /유동성|liquid/i]];
  const SYN = { cyber: ["보안"], biotech: ["제약", "biotech"], crypto: ["코인", "암호화폐", "비트코인", "crypto"], stablecoin: ["스테이블"], ess: ["배터리", "ess"], nuclear: ["원자력"], quantum: ["양자"], space: ["우주"], robotics: ["로봇"], network: ["네트워크"], semi_equip: ["반도체장비"], ai_semi: ["ai반도체"], hbm: ["hbm", "메모리"], gold: ["금광", "골드"], silver: ["은광"], oil: ["유가", "석유"], obesity: ["비만"], reit: ["리츠", "부동산"], smallcap: ["중소형"], homebuilder: ["건설"], ai_infra: ["ai인프라"], staples: ["경기방어"], defense: ["방위"] };
  const flat = v => String(v || "").toLowerCase().replace(/[\s·.,()\-/&]/g, "");
  function themeOf(q) {
    const N = Object.assign({}, (ST.rk || {}).names), t = flat(q); let best = null;
    Object.keys(N).forEach(k => { const en = window.__i18n ? window.__i18n.tr(N[k]) : ""; [N[k], en].flatMap(n => [flat(n)].concat(String(n).split(/[·()\s,/&]+/).map(flat))).concat((SYN[k] || []).map(flat)).filter(w => w.length > 1 && !/^(ai|은행|카드|서버|대형|경기|장비|기타|equipment|large|and|the)$/.test(w)).forEach(w => { if (t.includes(w) && (!best || w.length > best.n)) best = { k, n: w.length }; }); });
    return best && best.k;
  }
  function parse(q) {
    const t = String(q || ""), now = new Date(Date.now() + 9 * 36e5), Y = now.getUTCFullYear(), M = now.getUTCMonth() + 1, back = n => { const d = new Date(Date.UTC(Y, M - 1 - n, 1)); return [d.getUTCFullYear(), d.getUTCMonth() + 1]; };
    const mm = [...t.matchAll(/(?:(\d{4})\s*년\s*)?(?<!\d)(1[0-2]|[1-9])\s*월/g)].map(x => [x[1] ? +x[1] : +x[2] > M ? Y - 1 : Y, +x[2]]), wk = t.match(/월\s*([1-5])\s*(?:주차|째\s*주|주)/);
    if (/이번\s*달|이달|this month/i.test(t)) mm.push([Y, M]); if (/(지난|저번)\s*달|전월|last month/i.test(t)) mm.push(back(1));
    const type = (TRE.find(x => x[1].test(t)) || ["ai"])[0], th = themeOf(t), rk = /순위|rank/i.test(t), mv = /변화|추이|흐름|변동|그래프|trend|history|change/i.test(t);
    if (mm.length > 1 && (/비교|차이|달라|변화|대비|compare|vs/i.test(t) || !/리포트|report/i.test(t))) return { a: "cmp", m: mm.slice(0, 2).sort((x, y) => x[0] - y[0] || x[1] - y[1]), type };
    if (th && (rk || mv)) return { a: "trend", th, type };
    if (rk && mv) return { a: "flow", type, n: /12\s*주|3\s*(개월|달)|세\s*달|석\s*달|분기|three months|quarter/i.test(t) ? 12 : /8\s*주|(두|2)\s*(개월|달)|two months/i.test(t) ? 8 : /지난\s*주(보다|와|랑|대비| 대비)|last week/i.test(t) ? 2 : 4 };
    if (mm.length && wk) return { a: "one", m: mm[0], w: +wk[1] }; if (mm.length) return { a: "month", m: mm[0] };
    if (/(지난|저번)\s*주|전주|last week/i.test(t)) return { a: "last" };
    return { a: /모아|보관|목록|지난\s*리포트|과거|예전|전체|archive|past|all/i.test(t) ? "list" : "new" };
  }
  const chw = w => Math.max(270, Math.min(w || 340, 560)), box = h => `<div class="wr">${h}</div>`, lis = L => box(`<ul class="wr-li">${L.map(itemHtml).join("")}</ul>`), ymk = m => `${m[0]}-${String(m[1]).padStart(2, "0")}`;
  const FULL = i => ["week:open:" + i.id, K("리포트 전체 보기", "Open the full report")], ARC = ym => ["week:arch:" + (ym || ""), K("지난 브리핑 목록", "All briefings")], PNG = v => ["week:png:" + v, K("이미지로 저장", "Save as image")];
  /* 답 = { s 핵심 문장, v 그림·목록, d 접힌 근거, f 기준, go 버튼 } */
  async function answer(q, w) {
    css(); await loadIdx(); const L = issues(); if (!L.length) return { s: esc(NONE0()) };
    await loadRk(); const A = parse(q), I0 = await full(L[0].id), foot = K(`${md(I0.asof)} 미국장 마감 기준 · 관찰용 순위라 매수 신호가 아니에요.`, `US close ${md(I0.asof)} · For observation, not a buy signal.`), lead = I => (I.summary || []).filter(x => PICK.includes(x.k)).map(sumLi).join("");
    const only = K(`지금까지 발행된 리포트는 ${L.length}건이에요.`, `${L.length} report(s) published so far.`);
    if (A.a === "new" || A.a === "one" || A.a === "last") {
      const i = A.a === "new" ? L[0] : A.a === "last" ? L[1] : L.find(x => x.label === `${A.m[0]}년 ${A.m[1]}월 ${A.w}주`);
      if (!i) return { s: A.a === "last" ? K("이번 주보다 앞서 발행된 리포트가 없어요.", "There is no earlier report than this week’s.") : K(`${ymTxt(ymk(A.m))} ${A.w}주에 발행된 리포트가 없어요.`, `No report for week ${A.w} of ${ymTxt(ymk(A.m))}.`), v: lis(L.slice(0, 3)), f: only, go: [ARC()] };
      const I = await full(i.id), per = periods(I, "ai").o[0] || 1;
      return { s: `${esc(lab(I.label))} · ${say(I.head)}`, v: box(`<div class="wr-c">${chart(I, "ai", per, "", chw(w))}</div><ul class="wr-sum">${lead(I)}</ul>`), f: K(`AI 종합 예측 TOP 5 · ${md(I.asof)} 미국장 마감 기준 · 매수 신호가 아니에요.`, `AI composite TOP 5 · US close ${md(I.asof)} · Not a buy signal.`), go: [FULL(i), PNG(`${i.id}|ai|${per}|`), ARC()] };
    }
    if (A.a === "list" || A.a === "month") {
      const ym = A.m && ymk(A.m), l = ym ? L.filter(x => ymOf(x) === ym) : L.slice(0, 6);
      if (!l.length) return { s: K(`${ymTxt(ym)}에는 발행된 리포트가 없어요.`, `No reports were published in ${ymTxt(ym)}.`), f: only, go: [ARC()] };
      return { s: ym ? K(`${ymTxt(ym)} 리포트 ${l.length}건이에요. 누르면 당시 원본이 열려요.`, `${l.length} report(s) in ${ymTxt(ym)}. Tap one to open the original.`) : K(`발행된 리포트 ${L.length}건을 모아뒀어요. 누르면 당시 원본이 열려요.`, `${L.length} report(s) so far. Tap one to open the original.`), v: lis(l), go: [ARC(ym)] };
    }
    if (A.a === "flow") {
      const pr = periods(I0, A.type), W = weeksOf(I0, A.type).slice(-A.n), have = W.filter(x => x.r).length, per = Math.max(1, Math.min(A.n, W.length)), short = have < A.n && A.n > 2;
      if (!topOf(I0, A.type).length) return { s: K(`이번 주에는 ${tn(A.type)} 자료가 없어요.`, `No ${tn(A.type)} data this week.`), go: [FULL(L[0])] };
      return { s: short ? K(`${tn(A.type)} 순위 변화예요. 저장된 기록이 ${pr.n}주치라 그만큼만 보여드려요.`, `${tn(A.type)} rank changes. Only ${pr.n} week(s) are on record.`) : K(`최근 ${A.n === 2 ? "2주" : A.n + "주"} ${tn(A.type)} 순위 변화예요.`, `${tn(A.type)} rank changes over ${A.n} weeks.`), v: box(`<div class="wr-c">${chart(I0, A.type, per, "", chw(w))}</div>`), f: foot, go: [PNG(`${I0.id}|${A.type}|${per}|`), FULL(L[0])] };
    }
    if (A.a === "trend") {
      const n = nameOf(I0, A.th), W = weeksOf(I0, A.type).filter(x => x.r), R = W.map(x => [x, rankIn(x, A.th)]), last = R[R.length - 1], cr = (I0.cross || []).find(x => x.k === A.th), sp = `<span>${esc(n)}</span>`;
      if (!R.some(x => x[1])) return { s: K(`${jo(esc(n), "은", "는")} ${tn(A.type)} 순위 기록이 없어요.`, `No ${tn(A.type)} rank on record for ${sp}.`), go: [FULL(L[0])] };
      const per = Math.min(12, weeksOf(I0, A.type).length), oth = cr ? ["tech", "opt", "econ", "liq", "ai"].map(c => `${K(CN[c][0], CN[c][1])} ${cr[c] ? K(cr[c][0] + "위", "#" + cr[c][0]) : K("자료 없음", "no data")}`).join(" · ") : "", v1 = v => v ? K(v + "위", "No. " + v) : K("목록 밖", "off list");
      return { s: R.length < 2 ? K(`${jo(esc(n), "은", "는")} 이번 주 ${tn(A.type)} ${v1(last[1])}예요. 비교할 지난 기록은 아직 없어요.`, `${sp} is ${v1(last[1])} this week. No earlier record yet.`) : K(`${jo(esc(n), "은", "는")} ${mdS(R[0][0].asof)} ${v1(R[0][1])}에서 이번 주 ${v1(last[1])}${last[1] ? "예요" : "이에요"}.`, `${sp} went from ${v1(R[0][1])} on ${mdS(R[0][0].asof)} to ${v1(last[1])} this week.`),
        v: box(`${last[1] ? `<div class="wr-c">${chart(I0, A.type, per, "", chw(w), [A.th])}</div>` : ""}${oth ? `<p class="wr-t">${K("이번 주 지표별 순위", "Ranks this week")} — ${oth}</p>` : ""}`), dt: K(`주차별 순위 ${R.length}건`, `${R.length} weekly ranks`), d: box(`<dl class="wr-dl">${R.slice().reverse().map(x => `<div><dt>${esc(mdS(x[0].asof))}</dt><dd>${v1(x[1])}</dd></div>`).join("")}</dl>`),
        f: K(`${tn(A.type)} 순위 · `, `${tn(A.type)} rank · `) + foot, go: (last[1] ? [PNG(`${I0.id}|${A.type}|${per}|${A.th}`)] : []).concat([FULL(L[0])]) };
    }
    /* 두 달 비교 — 각 달의 마지막 발행본끼리 */
    const X = A.m.map(m => L.find(x => ymOf(x) === ymk(m))), no = A.m.filter((m, i) => !X[i]);
    if (no.length) return { s: K(`${no.map(m => ymTxt(ymk(m))).join(", ")}에 발행된 리포트가 없어서 비교할 수 없어요.`, `Cannot compare: no reports in ${no.map(m => ymTxt(ymk(m))).join(", ")}.`), f: only, go: [ARC()] };
    const [a, b] = await Promise.all(X.map(x => full(x.id))), T = [a, b].map(I => topOf(I, A.type)), k1 = T[0].map(r => r.k), k2 = T[1].map(r => r.k), nw = k2.filter(k => !k1.includes(k)), of = k1.filter(k => !k2.includes(k)), nn = l => l.map(k => `<span>${esc(nameOf(b, k))}</span>`).join(", ") || K("없음", "none"), cell = (I, r) => (r ? `<i style="--l:${hue(r.k)[0]};--d:${hue(r.k)[1]}"></i><span>${esc(nameOf(I, r.k))}</span>` : "—");
    return { s: K(`${A.m[0][1]}월과 ${A.m[1][1]}월 마지막 리포트의 ${tn(A.type)} TOP 5예요.`, `${tn(A.type)} TOP 5 from the last report of each month.`), v: box(`<table class="wr-cp"><thead><tr><th></th><th>${esc(lab(a.label))}</th><th>${esc(lab(b.label))}</th></tr></thead><tbody>${[0, 1, 2, 3, 4].map(i => `<tr><th>${i + 1}</th><td>${cell(a, T[0][i])}</td><td>${cell(b, T[1][i])}</td></tr>`).join("")}</tbody></table><dl class="wr-dl"><div><dt>${K("새로 들어옴", "New")}</dt><dd>${nn(nw)}</dd></div><div><dt>${K("빠짐", "Left")}</dt><dd>${nn(of)}</dd></div><div><dt>${K("미국 증시", "US market")}</dt><dd><span>${esc((a.market || {}).ko || "—")}</span> → <span>${esc((b.market || {}).ko || "—")}</span></dd></div></dl>`), f: foot, go: [["week:open:" + a.id, lab(a.label)], ["week:open:" + b.id, lab(b.label)]] };
  }
  /* 비서 버튼 — open:번호 · arch:2026-12 · png:번호|유형|주수|테마 */
  function cmd(c) {
    const m = /^(\w+):?(.*)$/.exec(c) || [];
    if (m[1] === "open") return open(m[2] || undefined); if (m[1] === "arch") return archive(m[2]);
    if (m[1] === "png") { const x = m[2].split("|"), I = ST.iss[x[0]]; if (I) save(I, { type: x[1], per: +x[2], keys: x[3] ? [x[3]] : null, solo: true }); }
  }

  function css() {
    if (document.getElementById("wrCss")) return;
    const s = document.createElement("style"); s.id = "wrCss"; s.textContent = `
.wr{--w1:#191f28;--w2:#6b7684;--w3:#8b95a1;--wd:#ecedf0;--ws:#f7f8fa;--wb:#fff;--won:#fff;--wp:#22a06b;--wr1:#d6eee4;--wr2:#e9f3ed;--wrt:#247453;--wr0:#f5f6f8;--wwk:#fbe9e4;--wwt:#b4432c;letter-spacing:-.025em;word-break:keep-all;overflow-wrap:anywhere;color:var(--w1)}
html[data-theme="dark"] .wr{--w1:var(--ink);--w2:var(--muted);--w3:#8490a4;--wd:#2f3744;--ws:var(--surface2);--wb:var(--surface);--won:#364257;--wp:#4cc38a;--wr1:#24513f;--wr2:#1d382f;--wrt:#a5e0c6;--wr0:#222b39;--wwk:#44281f;--wwt:#f5a08c}
.wr p{margin:0}.wr button{font-family:inherit;letter-spacing:inherit;color:inherit}.wr :is(button,summary,input,[role=button]):focus-visible{outline:2px solid var(--wp);outline-offset:2px;border-radius:6px}
.wr-hd{font-size:13.5px;color:var(--w2)}.wr-hd b{font-weight:600;color:var(--w1)}.wr .wr-hl{font-size:20px;font-weight:700;line-height:1.4;margin:2px 0 14px;letter-spacing:-.03em}
.wr-seg{display:grid;grid-auto-flow:column;grid-auto-columns:1fr;gap:2px;padding:3px;border-radius:12px;background:var(--ws)}.wr-seg button{border:0;background:none;border-radius:10px;min-height:44px;padding:0 6px;font-size:14.5px;font-weight:500;color:var(--w2);cursor:pointer}.wr-seg button.on{background:var(--won);color:var(--w1);font-weight:600}
.wr-seg.ty{grid-auto-flow:row;grid-template-columns:repeat(6,minmax(0,1fr))}.wr-seg.ty button{grid-column:span 2}.wr-seg.ty.five button:nth-child(n+4){grid-column:span 3}.wr-seg.ty.one button{grid-column:1/-1}.wr-seg button:disabled{opacity:.42;cursor:default}
.wr-gl{display:flex;align-items:center;gap:7px;font-size:13px;color:var(--w2);margin:12px 0 6px!important}.wr-b{font-style:normal;flex:none;font-size:12px;font-weight:600;line-height:1.5;border-radius:6px;padding:1px 7px;background:var(--wd);color:var(--w2);white-space:nowrap}.wr-b.p{background:var(--wr1);color:var(--wrt)}.wr-seg.ty button{font-size:13.5px;letter-spacing:-.04em;min-height:40px;padding:0 2px}.wr-seg.sm{width:fit-content;border-radius:10px}.wr-seg.sm button{font-size:13.5px;min-height:36px;padding:0 11px;border-radius:8px;white-space:nowrap}
.wr-ct{display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:8px 14px;margin:12px 0 8px}.wr-d{font-size:14px;color:var(--w2);flex:1 1 220px}.wr-d small{font-size:12.5px;white-space:nowrap;color:var(--w3);margin-left:3px}
.wr-bump{display:block;max-width:100%;height:auto;overflow:visible}.wr-bump text{font-family:inherit}.wr-bump .gl{stroke:var(--wd);stroke-width:1}.wr-bump .sp{stroke:var(--w3);stroke-width:1;stroke-dasharray:3 4;opacity:.55}.wr-bump .st{font-size:11px;letter-spacing:-.04em;fill:var(--w3)}
.wr-bump .cl{font-size:13px;fill:var(--w2)}.wr-bump .cl.on{fill:var(--w1);font-weight:600}.wr-bump .rk{font-size:13px;fill:var(--w2);text-anchor:end;font-variant-numeric:tabular-nums}
.wr-bump .ln path{fill:none;stroke:var(--l);stroke-width:2.4;stroke-linecap:round;transition:opacity .15s}.wr-bump .ln path.da{stroke-dasharray:3 6}.wr-bump .ln circle{fill:var(--l);stroke:var(--wb);stroke-width:2;transition:opacity .15s}html[data-theme="dark"] .wr-bump .ln path{stroke:var(--d)}html[data-theme="dark"] .wr-bump .ln circle{fill:var(--d)}
.wr-bump .lb{cursor:pointer}.wr-bump .lb rect{fill:transparent}.wr-bump .lb .nm{font-size:14.5px;font-weight:600;fill:var(--w1);letter-spacing:-.03em}.wr-bump .lb .pv{font-size:12.5px;fill:var(--w2)}.wr-bump .lb .up{fill:var(--up,#e5484d);font-weight:600}.wr-bump .lb .dn{fill:var(--down,#3b82f6);font-weight:600}
.wr-bump.has .ln:not(.on){opacity:.18}.wr-bump.has .lb:not(.on){opacity:.45}.wr-bump.has .ln.on path{stroke-width:3.4}.wr-bump .lb:focus-visible{outline:none}.wr-bump .lb:focus-visible rect{stroke:var(--wp);stroke-width:2;rx:6}
.wr-cap{font-size:14px;line-height:1.6;background:var(--ws);border-radius:12px;padding:11px 13px;margin-top:6px!important}.wr-cap b{font-weight:600}.wr-cap small{font-size:13px;color:var(--w2)}.wr-cap i,.wr-cmp h5 i,.wr-do li i{display:inline-block;width:9px;height:9px;border-radius:50%;background:var(--l);margin-right:6px}html[data-theme="dark"] :is(.wr-cap,.wr-cmp h5,.wr-do li) i{background:var(--d)}
.wr-af{margin-top:20px}.wr-af a{color:inherit;text-decoration:underline;text-underline-offset:3px;text-decoration-color:var(--w3)}.wr-hint{font-size:13px;color:var(--w3);margin-top:4px!important}.wr-t{font-size:13px;line-height:1.6;color:var(--w2);margin-top:8px!important}.wr-none{font-size:14.5px;color:var(--w2);padding:6px 0}.wr-lk{border:0;background:none;padding:10px 4px;margin:-10px 0;font-size:14px;font-weight:600;text-decoration:underline;text-underline-offset:3px;cursor:pointer}
.wr-h4{font-size:16px;font-weight:650;margin:26px 0 8px;letter-spacing:-.03em}.wr-h4 small{font-size:13px;font-weight:400;color:var(--w2);margin-left:7px}
.wr-sum{list-style:none;margin:0;padding:0}.wr-sum li{padding:9px 0;font-size:15px;line-height:1.6}.wr-sum li+li{border-top:1px solid var(--wd)}.wr-sum li>b{display:block;font-size:13px;font-weight:600;color:var(--w2)}
.wr-f{border-top:1px solid var(--wd)}.wr-f>summary{list-style:none;display:flex;align-items:center;gap:8px;min-height:50px;cursor:pointer;font-size:15px}.wr-f>summary::-webkit-details-marker{display:none}.wr-f>summary b{font-weight:600;flex:none}.wr-f>summary span{font-size:13px;color:var(--w2);min-width:0}.wr-f>summary::after{content:"";flex:none;width:7px;height:7px;margin:-3px 4px 0 auto;border:solid var(--w3);border-width:0 1.75px 1.75px 0;transform:rotate(45deg)}.wr-f[open]>summary::after{transform:rotate(-135deg);margin-top:4px}.wr-fb{padding:2px 0 16px}
.wr-fs{margin-top:22px;border-bottom:1px solid var(--wd)}
.wr-cmp{list-style:none;margin:0;padding:0;display:grid;gap:10px}.wr-cmp li{background:var(--ws);border-radius:14px;padding:14px;min-width:0}.wr-cmp .s{font-size:13px;line-height:1.5;color:var(--w2)}.wr-cmp h5{margin:3px 0 2px;font-size:16.5px;font-weight:650;line-height:1.4}.wr-cmp .r{font-size:14px}.wr-cmp .r b{font-weight:650}.wr-cmp .r small{font-size:13px;color:var(--w2)}
.wr-cmp dl,.wr-dl{margin:8px 0 0}.wr-cmp dl>div{display:grid;grid-template-columns:72px minmax(0,1fr);gap:8px;padding:3px 0;font-size:13.5px;line-height:1.55}.wr-cmp dt,.wr-dl dt{color:var(--w2)}.wr-cmp dd,.wr-dl dd{margin:0}.wr-cmp dd small,.wr-dl dd small{font-size:13px;color:var(--w2)}
.wr-dl{margin:0}.wr-dl>div{display:grid;grid-template-columns:96px minmax(0,1fr);gap:10px;padding:8px 0;font-size:14px;line-height:1.55}.wr-dl>div+div{border-top:1px solid var(--wd)}
.wr-x{width:100%;border-collapse:separate;border-spacing:3px;table-layout:fixed;font-size:14px}.wr-x th{font-weight:500;text-align:left;font-size:13.5px;line-height:1.35;padding:0 4px 0 0}.wr-x thead th{font-size:13px;font-weight:400;color:var(--w2);text-align:center;padding:8px 0}.wr-x thead th:first-child{text-align:left;width:34%}.wr-x td{height:42px;text-align:center;border-radius:6px;background:var(--wr0);color:var(--w2);font-variant-numeric:tabular-nums}.wr-x td small{display:block;font-size:11px;line-height:1.1}
.wr-x th em{display:block;font-style:normal;font-size:12px;font-weight:600;color:var(--wrt);line-height:1.3}.wr-x td.s,.wr-lg .s{background:var(--wr1);color:var(--wrt)}.wr-x td.s{font-weight:700}.wr-x td.g,.wr-lg .g{background:var(--wr2);color:var(--wrt)}.wr-x td.w,.wr-lg .w{background:var(--wwk);color:var(--wwt)}.wr-x td.z{background:none;color:var(--w3)}
.wr-lg{display:flex;flex-wrap:wrap;gap:6px;font-size:13px;margin-top:10px!important}.wr-lg span{border-radius:4px;padding:1px 8px}.wr-lg .z{color:var(--w2);padding:1px 2px}.wr-more{display:block;width:100%;min-height:44px;border:0;background:var(--ws);border-radius:10px;font-size:14px;font-weight:500;cursor:pointer;margin-top:8px}
.wr-warn{font-size:13.5px;line-height:1.6;background:var(--ws);border-radius:12px;padding:10px 13px;margin:0 0 12px!important}.wr-warn b{font-weight:650}
.wr-amt{display:flex;align-items:center;gap:8px;margin:12px 0;font-size:14px}.wr-amt span{flex:none;color:var(--w2)}.wr-amt input{flex:1;min-width:0;height:46px;border:1px solid var(--wd);border-radius:10px;background:var(--wb);color:var(--w1);font-size:16.5px;font-weight:600;text-align:right;padding:0 12px;font-variant-numeric:tabular-nums}.wr-amt b{font-weight:500}
.wr-chips{display:flex;flex-wrap:wrap;gap:6px}.wr-chips button{border:1px solid var(--wd);background:none;border-radius:999px;min-height:36px;padding:0 13px;font-size:13.5px;color:var(--w2);cursor:pointer}.wr-chips button.on{border-color:var(--w1);color:var(--w1);font-weight:600}
.wr-do{display:flex;flex-wrap:wrap;align-items:center;gap:10px 22px;margin-top:14px}.wr-do svg{width:140px;height:140px;flex:none;margin:0 auto}.wr-do circle{fill:none;stroke-width:22}.wr-do circle.w{stroke:var(--l)}html[data-theme="dark"] .wr-do circle.w{stroke:var(--d)}.wr-do circle.ca{stroke:#c3cad4}html[data-theme="dark"] .wr-do circle.ca{stroke:#5a6780}.wr-do text{font-size:13px;fill:var(--w2);text-anchor:middle}.wr-do text.b{font-size:17px;font-weight:700;fill:var(--w1)}
.wr-do ul{list-style:none;margin:0;padding:0;flex:1 1 220px;min-width:0}.wr-do li{display:grid;grid-template-columns:auto minmax(0,1fr) auto;align-items:baseline;gap:0 8px;font-size:14px;padding:7px 0}.wr-do li+li{border-top:1px solid var(--wd)}.wr-do li i{margin:0}.wr-do li i.ca{background:#c3cad4!important}html[data-theme="dark"] .wr-do li i.ca{background:#5a6780!important}.wr-do li b{font-weight:600;font-variant-numeric:tabular-nums}.wr-do li em{grid-column:2/4;font-style:normal;color:var(--w2);font-variant-numeric:tabular-nums;text-align:right}
.wr-ask{width:100%;min-height:46px;margin-top:16px;border:1px solid var(--wd);border-radius:12px;background:none;color:var(--w1);font-size:14.5px;font-weight:600;cursor:pointer}.wr-ask+.wr-bt{margin-top:8px}.wr-bt{display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-top:14px}.wr-bt button{min-height:46px;border:0;border-radius:12px;background:var(--ws);font-size:14.5px;font-weight:600;cursor:pointer}
#wrDlg{position:fixed;inset:0;z-index:9990;background:rgba(8,14,26,.42);display:flex;align-items:flex-end;justify-content:center;font-size:15px;line-height:1.6}#wrDlg .wr-p{background:var(--wb);width:100%;height:94vh;height:94dvh;border-radius:20px 20px 0 0;display:flex;flex-direction:column;overflow:hidden}html.wr-lock,html.wr-lock body{overflow:hidden}
.wr-dh{display:flex;align-items:center;gap:4px;padding:6px 8px 6px 20px;border-bottom:1px solid var(--wd);flex:none}.wr-dh b{flex:1;font-size:16.5px;font-weight:650}.wr-dh button{border:0;background:none;width:44px;height:44px;font-size:24px;line-height:1;cursor:pointer;color:var(--w2)}.wr-dh .wr-bk{margin-left:-14px}.wr-dh .wr-bk i{display:block;width:10px;height:10px;margin:0 auto;border:solid currentColor;border-width:0 0 2px 2px;transform:rotate(45deg)}.wr-dh [hidden]{display:none}
.wr-bd{flex:1;overflow-y:auto;overscroll-behavior:contain;padding:16px 20px calc(28px + env(safe-area-inset-bottom));outline:none}
.wr-ar{list-style:none;margin:0;padding:0;display:grid;gap:12px}.wr-ac{display:flex;flex-direction:column;border:1px solid var(--wd);border-radius:18px;padding:16px;background:var(--ws);cursor:pointer;min-width:0;-webkit-tap-highlight-color:transparent;transition:background .15s,border-color .15s}.wr-ac:active{border-color:var(--w2)}@media (hover:hover){.wr-ac:hover{border-color:var(--w3)}}.wr-ac .p{display:flex;align-items:center;gap:8px;font-size:13px;color:var(--w2)}.wr-ac h4{margin:6px 0 0;font-size:17px;font-weight:700;letter-spacing:-.03em;line-height:1.4}.wr-ac .h{margin-top:3px;font-size:15px;line-height:1.55}.wr-ac .a{margin-top:2px;font-size:13px;line-height:1.55;color:var(--w2)}.wr-ac .r{align-self:stretch;border:1px solid var(--wd);border-radius:13px;background:var(--wb);color:var(--w1);min-height:46px;margin:12px 0 0;padding:0 12px;font-size:14.5px;font-weight:600;cursor:pointer}.wr-ac .r i{font-style:normal;margin-left:2px}
.wr-ac.top{border:1.5px solid var(--wp);padding:18px}.wr-ac.top h4{font-size:20px;margin-top:8px}.wr-ac.top .h{font-size:16px}.wr-ac.top{background:var(--wb)}.wr-ac.top .r{min-height:50px;margin:14px 0 0;border:0;border-radius:14px;background:var(--w1);color:var(--wb);font-size:15.5px}
.wr-fl{display:flex;align-items:center;justify-content:space-between;gap:10px;margin:0 0 10px;font-size:14px;color:var(--w2)}.wr-fl select{font:inherit;font-weight:500;color:var(--w1);background:var(--ws);border:0;border-right:10px solid transparent;border-radius:10px;min-height:44px;padding:0 2px 0 12px;max-width:62%;cursor:pointer}.wr .wr-t.nx{margin-top:12px!important}.wr-aih{margin:26px -20px 0;padding:4px 20px 0;border-top:10px solid var(--ws)}.wr-aih .wr-h4{margin:18px 0 0}.wr-aih .wr-h4+.wr-t{margin:2px 0 10px!important}
.wr-fq h5{display:flex;justify-content:space-between;align-items:baseline;margin:10px 0 2px;font-size:13px;font-weight:600}.wr-fq h5 small{font-size:12px;font-weight:400;opacity:.75}.wr-fq dl{margin:0}.wr-fq dl>div{display:flex;justify-content:space-between;gap:12px;padding:3px 0;font-size:13px;line-height:1.5}.wr-fq dt{opacity:.8}.wr-fq dd{margin:0;font-weight:600;font-variant-numeric:tabular-nums;text-align:right}.wr-fq p{margin:8px 0 0;font-size:13px;line-height:1.55;word-break:keep-all}.wr-fq p.m{margin-top:4px;font-size:12px;opacity:.75}
.wr-tr{margin:12px 0}.wr-tr p{margin:8px 0 4px;font-size:13px;line-height:1.6;word-break:keep-all}.wr-tr p.m,.wr-tr0{font-size:12px;color:var(--oe-text-secondary)}.wr-tr table{width:100%;border-collapse:collapse;font-size:12.5px;table-layout:fixed}.wr-tr th{font-weight:400;text-align:left;padding:7px 4px 7px 0;line-height:1.4;word-break:keep-all}.wr-tr thead th{font-size:11.5px;color:var(--oe-text-secondary);text-align:right;vertical-align:bottom;padding-right:0;padding-left:4px}.wr-tr thead th:first-child{width:34%}.wr-tr tbody tr{border-top:1px solid var(--oe-divider)}.wr-tr tbody th small{display:block;font-size:11.5px;color:var(--oe-text-secondary)}.wr-tr td{text-align:right;font-variant-numeric:tabular-nums;padding:7px 0 7px 4px;white-space:nowrap}
#wrNew{position:fixed;left:50%;bottom:78px;z-index:99998;width:min(calc(100vw - 28px),400px);transform:translateX(-50%);display:block;text-align:left;padding:15px 18px 16px;border-radius:20px;cursor:pointer;color:#191f28;background:#fffdf4;border:1.5px solid var(--sg-gold,#ebc02b);box-shadow:0 10px 30px rgba(25,31,40,.16);font:inherit;letter-spacing:-.02em;animation:wrIn .26s ease-out,wrGl 1.5s ease-in-out infinite;-webkit-tap-highlight-color:transparent;transition:opacity .22s,transform .22s}
#wrNew.off{opacity:0;transform:translate(-50%,6px)}#wrNew .h{display:flex;align-items:center;gap:7px;color:var(--st-gold,#8a6a00)}#wrNew .h svg{flex:none;animation:wrTw 1.8s ease-in-out infinite}#wrNew .h b{font-size:13px;font-weight:600}#wrNew .t{display:block;margin-top:5px;font-size:15px;font-weight:600;line-height:1.5;word-break:keep-all}
@keyframes wrIn{from{opacity:0;transform:translate(-50%,10px)}}@keyframes wrTw{50%{opacity:.55}}@keyframes wrGl{0%,100%{box-shadow:0 10px 30px rgba(25,31,40,.16),0 0 0 0 rgba(235,192,43,.42)}50%{box-shadow:0 10px 30px rgba(25,31,40,.16),0 0 0 5px rgba(235,192,43,.2)}}
html[data-theme="dark"] #wrNew{background:#232016;color:#f4f6f9;box-shadow:0 10px 30px rgba(0,0,0,.5)}@media (prefers-reduced-motion:reduce){#wrNew,#wrNew .h svg{animation:none}}@media print{#wrNew{display:none}}
.wr-cp{width:100%;border-collapse:collapse;font-size:14px;table-layout:fixed;margin-bottom:8px}.wr-cp th{font-weight:400;font-size:13px;color:var(--w2);text-align:left;padding:8px 6px 8px 0}.wr-cp thead th:first-child{width:22px}.wr-cp td{padding:8px 6px 8px 0;border-top:1px solid var(--wd);font-weight:500}.wr-cp tbody th{border-top:1px solid var(--wd)}.wr-cp i{display:inline-block;width:8px;height:8px;border-radius:50%;background:var(--l);margin-right:5px}html[data-theme="dark"] .wr-cp i{background:var(--d)}
.wr-li{list-style:none;margin:0;padding:0}.wr-li li+li{border-top:1px solid var(--wd)}.wr-li button{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:0 10px;align-items:baseline;width:100%;text-align:left;border:0;background:none;padding:14px 0;cursor:pointer}.wr-li b{font-size:16px;font-weight:650}.wr-li small{font-size:13px;color:var(--w2)}.wr-li button>span{grid-column:1/-1;font-size:14px;color:var(--w2)}
@media (min-width:600px){.wr-seg.ty button{font-size:14.5px}#wrDlg{align-items:center}#wrDlg .wr-p{width:min(760px,94vw);height:min(90vh,900px);border-radius:20px}.wr-bd{padding:20px 28px 28px}.wr-cmp{grid-template-columns:repeat(2,minmax(0,1fr))}.wr-aih{margin-inline:-28px;padding-inline:28px}.wr-bt{display:flex}.wr-bt button{padding:0 20px}}
@media (min-width:960px){#wrSec .wr-g{display:grid;grid-template-columns:minmax(0,1.35fr) minmax(0,1fr);gap:0 44px;align-items:start}#wrSec .wr-g .wr-h4{margin-top:4px}#wrSec .wr-g *+.wr-h4{margin-top:26px}#wrSec .wr-cmp.n3{grid-template-columns:repeat(3,minmax(0,1fr))}#wrSec .wr-top{display:grid;grid-template-columns:minmax(0,1.15fr) minmax(0,1fr);gap:0 44px;align-items:start}#wrSec .wr-top .wr-f{grid-column:1/-1}#wrSec .wr-top .wr-th{grid-column:2;grid-row:1/3;align-self:center}}
@media (max-width:379px){.wr-seg.ty button{font-size:13px}.wr-seg.sm button{padding:0 8px;font-size:13px}}
.wr-top{border:1px solid var(--wd);border-radius:18px;padding:16px 16px 0;margin:0 0 22px}.wr-tw{display:grid;grid-template-columns:1fr 1fr;gap:0 16px}.wr-tw>div{min-width:0}.wr-tw>div+div{border-left:1px solid var(--wd);padding-left:16px}.wr-tw small{display:block;font-size:13px;color:var(--w2)}.wr-tw b{display:block;font-size:19px;font-weight:700;line-height:1.35;letter-spacing:-.03em;margin:3px 0 2px}.wr-tw b.no{color:var(--w2)}.wr-tw p{font-size:13px;color:var(--w2)}
.wr :is(.wr-tw b,.wr-pt th) i{display:inline-block;width:9px;height:9px;border-radius:50%;background:var(--l);margin-right:7px;vertical-align:2px}html[data-theme="dark"] .wr .wr-tw b i{background:var(--d)}
.wr-th,.wr-pg{margin:15px 0 5px}.wr-th>p,.wr-pg>p{display:flex;justify-content:space-between;align-items:baseline;gap:10px;font-size:14px}.wr-th>p>span:first-child{color:var(--w2)}.wr-th b.n{color:var(--w2)}.wr-th b.y{color:var(--wrt)}.wr-th b,.wr-pg b{font-weight:650}.wr :is(.wr-th,.wr-pg) .s{font-size:13px;color:var(--w2);font-variant-numeric:tabular-nums}.wr-pg>p>span{color:var(--w2);font-variant-numeric:tabular-nums}
.wr-br{position:relative;height:8px;border-radius:4px;background:var(--wd);margin:8px 0 7px}.wr-br i{position:absolute;inset:0 auto 0 0;border-radius:4px;background:var(--wp)}.wr-br svg{position:absolute;top:-4px;fill:var(--w1);transform:translateX(-50%)}
.wr-top .wr-dl{margin-top:8px}.wr-top .wr-dl>div{grid-template-columns:112px minmax(0,1fr);padding:9px 0;border-top:1px solid var(--wd);font-size:14px}.wr-top .wr-dl small{font-size:13px;display:inline-block;word-break:keep-all}
.wr-p1{font-size:14.5px;line-height:1.65}.wr-p1+.wr-p1{margin-top:8px!important}
.wr-er{white-space:nowrap}.wr-tk{display:flex;flex-wrap:wrap;gap:6px;margin-top:10px}.wr-tk button,.wr-tk span{border:1px solid var(--wd);background:var(--wb);border-radius:10px;min-height:38px;padding:0 11px;font-size:13.5px;font-weight:600;line-height:1.3;cursor:pointer}.wr-tk span{display:inline-flex;align-items:center;color:var(--w2);font-weight:400;cursor:default}.wr-tk small{font-size:12px;font-weight:400;color:var(--w2)}
.wr-x th button{border:0;background:none;padding:10px 0;margin:-10px 0;font-size:inherit;font-weight:inherit;text-align:left;line-height:inherit;cursor:pointer;text-decoration:underline;text-decoration-color:var(--w3);text-underline-offset:3px;text-decoration-thickness:1px}.wr-x tr.xk td{background:none;height:auto;text-align:left;padding:0 0 10px}.wr-x tr.xk .wr-tk{margin-top:2px}
.wr-pt,.wr-pf{width:100%;border-collapse:collapse;table-layout:fixed;font-size:14px;font-variant-numeric:tabular-nums}.wr :is(.wr-pt,.wr-pf) :is(th,td){padding:9px 0 9px 6px;text-align:right;font-weight:400;line-height:1.4;vertical-align:middle}.wr :is(.wr-pt,.wr-pf) tr>:first-child{text-align:left;padding-left:0}.wr :is(.wr-pt,.wr-pf) thead th{font-size:12.5px;color:var(--w2);vertical-align:bottom;padding-top:4px;padding-bottom:6px}.wr :is(.wr-pt,.wr-pf) tbody tr{border-top:1px solid var(--wd)}.wr :is(.wr-pt,.wr-pf) small{display:block;font-size:12.5px;color:var(--w2)}.wr-pt .z{color:var(--w2)}
.wr-pt thead th:first-child{width:25%}.wr-pt thead th:nth-child(2){width:33%}.wr-pt.t thead th:first-child{width:54%}.wr-pt.t thead th:nth-child(2){width:23%}.wr-pf thead th:first-child{width:34%}
.wr :is(.wr-pt,.wr-pg,.pf,.wr-tw) b.up{color:var(--up,#e5484d);font-weight:650}.wr :is(.wr-pt,.wr-pg,.pf) b.dn{color:var(--down,#3b82f6);font-weight:650}.wr-li .pf{margin-top:3px}.wr .wr-li .pf b{font-size:14px}
@media (max-width:379px){.wr-tw b{font-size:17.5px}.wr-top{padding:14px 13px 0}.wr-tw>div+div{padding-left:12px}.wr-tw{gap:0 12px}.wr-top .wr-dl>div{grid-template-columns:100px minmax(0,1fr)}}`;
    document.head.appendChild(s);
  }

  window.WR = { ST, freq, freqCalc, trust, notice, answer, parse, cmd, section, open, archive, go, close, issues, full, loadIdx, loadRk, loadIss, loadSig, chart, periods, weeksOf, rankIn, outLab, nameOf, topOf, tn, TYPES, hue, css, nextTxt, lastId, paint, md, ymOf, ymTxt, itemHtml, say,
    _: { K, EN, esc, ok, md, mdS, seg, foldX, mark, dotK, nameOf, topOf, tn, ST, moveTxt, rankIn, weeksOf, ymd, vw, stockOf, chips, redraw, late, lab } };
})();
