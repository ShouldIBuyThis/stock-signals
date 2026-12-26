/* 테마별 경제 환경(2026-12-26) — 공식 통계로 만든 backtest/theme_env.json을 네 가지 상태(개선·평소 수준·악화·자료 부족)로 읽어 주는 공용 도구.
   옵션·경제, 장바구니, AI 비서가 같은 말을 쓰도록 한 곳에 둔다. 관측 표시 전용 — 순위·매수 신호·적중률·원장에는 쓰지 않는다.
   자료는 처음 필요할 때 한 번만 받는다. 상태와 원인은 tools/theme-env.py가 정하고, 여기서는 새로 계산하지 않는다. */
(() => {
  const RAW = "https://raw.githubusercontent.com/ShouldIBuyThis/stock-signals/main/", F = "backtest/theme_env.json", OLD = 45;
  const EN = () => window.__LANG === "en", K = (ko, en) => (EN() ? en : ko), ok = v => typeof v === "number" && isFinite(v);
  const tr = v => { try { return EN() && window.__i18n && window.__i18n.tr ? window.__i18n.tr(v) || v : v; } catch (e) { return v; } };
  const ST = { up: ["개선", "Improving"], mid: ["평소 수준", "Usual"], down: ["악화", "Worsening"], na: ["자료 부족", "Not enough data"] };
  const me = { data: null, st: "", p: null };
  function load() {
    if (me.p) return me.p;
    me.st = "wait";
    const get = u => fetch(u, { cache: "no-cache" }).then(r => { if (!r.ok) throw 0; return r.json(); }).then(d => { if (!d || !d.th || !d.ind || !d.src) throw 0; return d; });
    return (me.p = get(RAW + F).catch(() => get(F)).then(d => { me.data = d; me.st = "ok"; return d; }, () => { me.st = "fail"; setTimeout(() => { me.p = null; }, 30000); return null; }).then(d => { document.dispatchEvent(new Event("te-env")); return d; }));
  }
  /* 갱신이 멈춘 자료로 '지금 상태'를 말하지 않는다 */
  const old = () => !!me.data && (Date.now() - Date.parse(me.data.meta.updated)) / 864e5 > OLD;
  /* 사이트 분류 하나에 여러 산업이 섞인 종목은 실제 산업 쪽 지표로 잇는다(경제 환경 표시에만 쓰고 기존 순위 연결은 그대로).
     빈 칸 = 맞는 공식 통계가 없는 종목 — 비슷한 테마로 대신 잇지 않는다 */
  const BY = { JPM: "fin:bank", V: "fin:card", MA: "fin:card", INTC: "ai_semi", SMCI: "ai_infra", ENTG: "semi_equip", ITB: "homebuilder", NAIL: "homebuilder", EOSE: "ess", AG: "silver", MRNA: "biotech", UUUU: "uranium", "BRK-B": "", SCHD: "" };
  const at = key => { const d = me.data; if (!d) return null; const e = key.startsWith("fin:") ? d.fin[key.slice(4)] : d.th[key]; return e ? Object.assign({ key }, e, old() ? { st: "na", cl: [], stale: 1 } : null) : null; };
  const name = e => (Array.isArray(e.nm) ? K(e.nm[0], e.nm[1]) : tr(e.nm));
  const word = st => K(ST[st][0], ST[st][1]);
  /* 종목 → 경제 환경. links = 기존 테마 연결(장바구니 links). 국내 업종은 업종별 통계를 아직 모으지 못해 잇지 않는다 */
  function of(s, links) {
    const ks = s.ticker in BY ? [BY[s.ticker]] : (links || []).filter(l => l.mk === "us").map(l => l.key);
    return ks.filter(Boolean).map(at).filter(Boolean);
  }
  const num = (v, n) => { const t = Math.abs(v).toFixed(n); return +t === 0 ? "0" : (v > 0 ? "+" : "−") + t; };
  /* 값 문구: 무엇과 견준 변화인지 그대로 적는다 */
  function val(x) {
    const v = x.v, t = x.t; if (!ok(v)) return "";
    if (t === "diff_q") return K(`전년보다 ${num(v, 2)}%p`, `${num(v, 2)} pts vs a year ago`);
    if (t === "diff3") return K(`3개월 전보다 ${num(v, 2)}%p`, `${num(v, 2)} pts vs 3 months ago`);
    if (t === "diff12") return K(`전년보다 ${num(v, 2)}개월분`, `${num(v, 2)} months vs a year ago`);
    if (t === "dev5y") return K(`5년 평균보다 ${num(v, 1)}%`, `${num(v, 1)}% vs the 5-year average`);
    return num(v, 1) === "0" ? K("전년과 같음", "unchanged from a year ago") : K(`전년보다 ${num(v, 1)}%`, `${num(v, 1)}% vs a year ago`);
  }
  const MO = "Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec".split(" ");
  const when = o => { const q = /^(\d{4})Q(\d)$/.exec(o || ""), m = /^(\d{4})-(\d\d)$/.exec(o || ""); return q ? K(`${q[2]}분기`, `Q${q[2]}`) : m ? K(`${+m[2]}월`, MO[m[2] - 1]) : ""; };
  /* 평소와 다른 원인만, 영향이 큰 순서. 같은 묶음(같은 원인)은 하나로 말하고 나머지는 이름만 붙인다 */
  function causes(e, n, d) {
    const I = me.data.ind;
    return (e.cl || []).filter(c => !d || c[0] === d).slice(0, n || 99).map(c => {
      const x = I[c[1][0]], hi = x.z > 0, w = i => K(I[i].n[0], I[i].n[1]);
      return { d: c[0], hi, id: c[1][0], name: w(c[1][0]), also: c[1].slice(1).map(w), val: val(x), lv: hi ? K("평소보다 높음", "above usual") : K("평소보다 낮음", "below usual"), when: when(x.o) };
    });
  }
  const one = c => `${c.name}${EN() ? " " : ""}(${c.val}, ${c.lv})`;
  /* 자료 부족의 까닭 — 중립이나 악화로 바꿔 말하지 않는다 */
  const why = e => (e.stale ? K("통계 갱신이 멈춰 지금 상태를 말할 수 없어요", "Updates have stopped, so the current state is unknown") : e.lack && e.lack.length && e.of >= 3 ? K("새 발표를 기다리는 지표가 많아요", "Several indicators are waiting for new releases") : K("이 산업만 따로 센 공식 통계가 부족해요", "Too few official statistics cover this industry alone"));
  /* 한 줄 설명: 상태 + 핵심 원인. 평소 수준인 지표는 말하지 않는다 */
  function say(e, n) {
    if (e.st === "na") return `${word("na")} — ${why(e)}`;
    const m = n || 2, g = causes(e, m, 1), b = causes(e, m, -1), P = (l, w) => (l.length ? `${w} ${l.map(one).join(", ")}` : ""), good = P(g, K("좋은 쪽", "positive:")), bad = P(b, K("나쁜 쪽", "negative:"));
    return `${word(e.st)}${good || bad ? ` — ${(e.st === "down" ? [bad, good] : [good, bad]).filter(Boolean).join(EN() ? "; " : " / ")}` : ` — ${K("평소와 다른 지표가 없어요", "no indicator differs from usual")}`}`;
  }
  /* 예전 100점 점수를 담은 문장을 점수 없는 말로 바꾼다(자료 파일은 그대로). r = 그 테마의 교차 분석 줄(기존 순위) */
  const clean = (s, r) => String(s == null ? "" : s).replace(/테마 실물경제 점수 중앙값 \d+ · 가속 (\d+) · 둔화 (\d+)/g, "지표가 빨라진 테마 $1개, 느려진 테마 $2개")
    .replace(/실물경제 \d+점/g, r && r.econ ? `실물경제 ${r.econ}/${r.econ_n}위` : "실물경제").replace(/실물경제 점수 60 이상|실물경제 60 이상\(가속 또는 70 이상\)/g, "실물경제 지표가 평소보다 높음").replace(/높음인데/g, "높은데")
    .replace(/실물경제 40 이하이거나/g, "실물경제 지표가 평소보다 낮거나").replace(/실물경제 40 이하/g, "실물경제 지표가 평소보다 낮음").replace(/실물경제 점수/g, "실물경제 지표").replace(/실물 지표 점수/g, "실물 지표");
  /* 화면에 세는 30개 테마와 묶음 */
  const G = [["반도체·AI", "Chips and AI", "ai_semi hbm semi_equip ai_infra datacenter bigtech software"], ["전력·에너지", "Power and energy", "grid ess utilities nuclear uranium oil"], ["산업·이동", "Industry and transport", "industrials robotics autonomous space defense drone"],
    ["소비·주택·헬스케어", "Consumer, housing, health", "discretionary staples homebuilder reit healthcare"], ["금융·중소형", "Financials and small caps", "financials fintech smallcap"], ["원자재", "Metals", "gold silver copper"]];
  const keys = G.flatMap(g => g[2].split(" ")), group = () => { const o = { up: [], mid: [], down: [], na: [] }; keys.map(at).forEach(e => { if (e) o[e.st].push(e); }); return o; };
  /* 지표 하나. odd = 방향을 줄 만큼(±0.5) 평소를 벗어났나 */
  const read = id => { const x = me.data && !old() && me.data.ind[id]; return x && ok(x.v) && !x.off ? { name: K(x.n[0], x.n[1]), val: val(x), when: when(x.o), odd: Math.abs(x.z) >= .5, hi: x.z > 0 } : null; };
  const nameS = e => name(e).replace(/\s*\(.*\)/, "");
  /* 한국 업종 통계는 세상에 없는 것이 아니라 이 사이트가 아직 못 모은 것이다(관세청 품목별 수출입은 무료 인증키 등록이 필요) */
  const krWhy = () => K("한국 업종별 통계(관세청 수출입 등)를 아직 모으지 못했어요. 미국 통계로 대신하지 않아요", "this site does not collect Korean sector statistics (customs trade data) yet; US data is not used in its place");
  /* 종목의 경제 환경 하나(자료가 있는 첫 테마). 국내 업종과 맞는 통계가 없는 종목은 자료 부족 — 다른 나라·비슷한 테마로 대신하지 않는다 */
  function pick(s, links) {
    const L = of(s, links), e = L.find(q => q.st !== "na") || L[0]; if (e) return { e, st: e.st, t: `${name(e)} ${say(e, 2)}` };
    return { e: null, st: "na", t: `${word("na")} — ${/\.K[SQ]$/.test(s.ticker) ? krWhy() : K("이 종목의 산업에 맞는 공식 통계를 찾지 못했어요", "no official statistics matching this stock's industry were found")}` };
  }
  /* 자료 파일 전체의 문장을 위 규칙으로 바꾼다(숫자·순위 값은 그대로) */
  const cleanAll = (o, r) => { if (!o || typeof o !== "object") return typeof o === "string" && o.indexOf("실물") >= 0 ? clean(o, r) : o; const q = o.econ_n ? o : r; Object.keys(o).forEach(k => { o[k] = cleanAll(o[k], q); }); return o; };
  const put = d => { if (d && d.th) { me.data = d; me.st = "ok"; me.p = Promise.resolve(d); } };
  window.__envKit = { load, put, clean, cleanAll, get: () => me.data, state: () => me.st, at, of, name, word, causes, one, why, say, val, when, K, ST, BY, G, keys, group, read, nameS, pick, krWhy };
})();
