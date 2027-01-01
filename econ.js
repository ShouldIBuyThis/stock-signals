/* econ.js — '옵션·경제' 탭 (2026-12-15 원호스트 허락 요청으로 추가)
   이 파일은 계산하지 않고 보여 주기만 한다. 수치는 전부 CI(.github/workflows/econ-daily.yml → tools/econ-daily.py)가 만든
   backtest/option_daily.json · alternative_data.json · cross_analysis.json 그대로다.
   - 기존 판정(evaluate)·매수/매도·테마 점수·전체순위·과거 승률·원장에 아무것도 더하지 않는다.
   - 순위는 전부 '서술형 관찰 순위'다. 검증(⑥)을 통과하기 전에는 상승 확률이라고 쓰지 않는다.
   - 값이 없으면 0이 아니라 '수집 불가'·'준비 중'·'누적 중'·'순위 산출 불가'로 쓴다(아래로 밀지 않는다).
   - 미국·한국은 따로 보여 준다. 옵션만기일 패널(opex.js)은 ② 아코디언 안에서만 그린다(중복 렌더링 없음).
   - ⑦ 미국 유동성 추적기 = backtest/liquidity.json(tools/liquidity.py · .github/workflows/liquidity.yml) +
     liquidity-research.json(tools/liquidity-research.py · liquidity-research.yml). 펼칠 때만 받는다. */
(function () {
  "use strict";
  const RAW = "https://raw.githubusercontent.com/ShouldIBuyThis/stock-signals/main/backtest/";
  const FILES = { env: "theme_env.json", fin: "fin_industry.json", sum: "econ_summary.json", sz: "sat_zones.json", sxc: "sat_cross.json", opt: "option_daily.json", alt: "alternative_data.json", cx: "cross_analysis.json", lr: "lead-research.json", lq: "liquidity.json", dod: "dod_react.json", lqr: "liquidity-research.json", lx: "lead-intersect.json",
                  tl: "theme-leadlag.json", tld: "theme-leadlag-detail.json",
                  bn: "market_banner.json", dash: "econ_dash.json", mdl: "econ_models.json",
                  rel: "theme_rel.json", relen: "theme_rel_en.json", tw: "theme_watch.json", ver: "ai-model-versions.json",   // 전문가 요약(expert-view.js) — 전문가 보기에서만 받는다
                  nuc: "nuclear_status.json" };   // 미국 원전 가동(tools/nuclear-status.py) — 전문가 전력·산업 칸을 펼칠 때만 받는다   // 2026-12-16 F — 첫 화면 대시보드 요약 · 모델 비교표(tools/econ-dash.py)
  const S = { data: {}, st: {}, open: {}, sub: {}, more: {}, ol: "improve", el: "C", msort: "win", gl: "georisk", cl: "triple", vz: "quad_oe",
              mk: null, sort: "tech", vm: "C", vh: "20", ith: null, lm: "us", lh: null, lt: null,
              lqm: null, lqh: "20", lqk: "us", lqb: "20", lqc: "20" };

  /* ── 작은 도우미 ── */
  const esc = v => String(v == null ? "" : v).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const ok = v => typeof v === "number" && isFinite(v);
  const NA = t => `<span class="ec-na">${esc(t || "자료 없음")}</span>`;
  const fx = (v, d = 1, u = "") => ok(v) ? `<span class="num">${v.toFixed(d)}${u}</span>` : NA("—");
  const sg = (v, d = 1, u = "") => ok(v) ? `<span class="num ${v > 0 ? "up" : v < 0 ? "down" : ""}">${v > 0 ? "+" : ""}${v.toFixed(d)}${u}</span>` : NA("—");
  const sn = (v, d = 1, u = "") => ok(v) ? `<span class="num">${v > 0 ? "+" : ""}${v.toFixed(d)}${u}</span>` : NA("—");
  const big = v => !ok(v) ? "—" : Math.abs(v) >= 1e9 ? (v / 1e9).toFixed(1) + "십억" : Math.abs(v) >= 1e6 ? (v / 1e6).toFixed(1) + "백만" : Math.abs(v) >= 1e4 ? (v / 1e3).toFixed(0) + "천" : v.toFixed(v % 1 ? 2 : 0);
  /* 순위 변화는 어디서나 '23위→1위(22계단 상승)' 한 형식(2026-12-16 F) — 지난 기록 대비(과거)이고 예측 기간과 다르다. */
  const mv = (prev, rank, w, cut) => RCH(prev, rank, w || "전일", cut);
  /* 주간 순위의 지난주는 그때 저장한 기록(카드의 prev_keys) 하나만 쓴다 — 연구 파일의 prev는 지금 자료로 다시 계산한 값이라 그 주 화면·주간 브리핑과 다를 수 있다. */
  const WKC = { composite2: "c3", liquidity: "s1", X5: "c1", X9: "c2", N3: "c4" };
  const mvr = (r, w, f, asof) => {
    const D = S.data.dash || {}, c = WKC[f] && (D.core || []).concat(D.sub || []).find(x => x.id === WKC[f]);
    if (r && c && Array.isArray(c.prev_keys) && c.asof === asof) { const i = c.prev_keys.indexOf(r.key); return mv(i < 0 ? null : i + 1, r.rank, w, c.prev_cut); }
    return r && "prev" in r ? mv(r.prev, r.rank, w) : "";
  };
  const TAG = { ob: `<span class="ec-tag ob" title="실제 관측값(실시간·일별 자료)">관측</span>`,
                es: `<span class="ec-tag es" title="가정에 따른 추정(예: 딜러 포지션 가정 감마)">가정</span>`,
                va: `<span class="ec-tag va" title="과거 자료로 검증한 통계">검증</span>`,
                nv: `<span class="ec-tag nv" title="아직 검증되지 않음 — 예측이 아니라 서술">미검증</span>` };
  const qcls = q => q === "높음" ? "hi" : q === "보통" ? "mid" : "lo";
  const Q = q => q ? `<span class="ec-q ${qcls(String(q).slice(0, 2))}">${esc(q)}</span>` : NA("—");
  /* 대표 종목: 국장 코드(035420.KS 등)는 사이트 자료(state.data.stocks)의 종목명으로 보여 준다 — 표시만, 이름이 없으면 코드 그대로 */
  let TKN = null;
  const tkName = t => {
    if (!TKN) { try { const st = typeof state !== "undefined" && state && state.data && state.data.stocks; if (st && st.length) { TKN = {}; st.forEach(x => { if (x && x.ticker && x.name) TKN[x.ticker] = x.name; }); } } catch (e) { /* 자료 전 */ } }
    return TKN && /\.(KS|KQ)$/.test(t) && TKN[t] ? TKN[t] : t; };
  const reps = a => (a || []).length ? `<span class="ec-rep">${(a || []).map(t => { const n = tkName(t); return n === t ? esc(t) : `<span title="${esc(t)}">${esc(n)}</span>`; }).join(" · ")}</span>` : "";
  /* 옵션 자료를 새로 받지 못한 날 — 보여 주는 값이 며칠 것인지 함께 적는다(tools/econ-daily.py keep_options) */
  const optFail = o => { const f = ((o || {}).meta || {}).fail; return f ? `${md(f.session)} 갱신 실패 · ${md(o.meta.session)} 자료` : ""; };
  const md = s => { const t = String(s || ""); return t.length >= 10 ? `${+t.slice(5, 7)}/${+t.slice(8, 10)}` : t; };
  /* 다음 발표 추정(감사 D, 2026-12-16) — 예전 release_est는 '이미 받은 달'의 발표 추정일이라 지난 날짜(10/20 등)가 '다음 발표'로 보였다.
     다음 달 = (관측 달 + 1)의 말일 + 같은 지연. 새 파일은 release_next를 직접 준다. 예정일이 지났는데 아직 없으면 지연으로 적는다. */
  const relNext = x => {
    if (x.release_next && x.release_next !== x.release_est) return x.release_next;      // 2026-12-24 이전 파일은 둘이 같다(월말 계산 오류) → 아래에서 다시 센다
    if (!x.release_est || !/^\d{4}-\d{2}$/.test(String(x.obs || ""))) return null;
    const y = +x.obs.slice(0, 4), m = +x.obs.slice(5, 7);
    const lag = Math.round((Date.parse(x.release_est + "T00:00:00Z") - Date.UTC(y, m, 0)) / 864e5);
    return isFinite(lag) ? new Date(Date.UTC(y, m + 1, 0) + lag * 864e5).toISOString().slice(0, 10) : null;
  };
  const relNextHtml = x => {
    const n = relNext(x); if (!n) return "";
    const today = new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10);   // 한국 날짜
    return n < today ? `다음 발표 추정 ${esc(md(n))} <span class="ec-warn">지났는데 아직 수집 안 됨(발표·수집 지연)</span>` : `다음 발표 추정 ${esc(md(n))}`;
  };

  /* ── 초보자/전문가 보기 · 쉬운 해석 · 용어 풀이 — 2026-12-16 3단계(원호스트 허락 요청) ──
     보기 방식은 장중 모니터링·⑦과 같은 저장값(localStorage id_mode)이다. 두 보기는 '보여 주는 말'만 다르고
     순위·판정·숫자는 같은 자료의 같은 행·같은 순서에서 나온다(화면은 새로 계산하지 않는다).
     초보자: 지금 상황·순위·방향·이유·볼 것·위험을 쉬운 말로 · 전문가: 예전 표·산식·통계 전부.
     그래프마다 💬 쉬운 해석 한두 문장 · 밑줄 친 전문용어는 눌러서 뜻을 본다(window.ecTerm — opex.js도 같이 쓴다). */
  const mode = () => { try { const m = localStorage.getItem("id_mode"); if (m) return m === "pro" ? "pro" : "easy"; } catch (e) { /* 저장소 막힘 */ } return S.lqm || "easy"; };
  const PRO = () => mode() === "pro";
  const ez = t => t ? `<div class="ec-ez"><span aria-hidden="true">💬</span> ${t}</div>` : "";
  /* 용어 사전은 공통 팝업 파일(gloss.js — index.html이 이 파일보다 먼저 불러온다)에 있다. 못 불러오면 그냥 글자로 보인다. */
  const GLOSS_ = () => (window.GL && window.GL.terms) || {};
  const T = (k, lab) => { const G = GLOSS_(); return G[k] ? `<button type="button" class="ec-term" data-term="${esc(k)}">${esc(lab || G[k][0])}</button>` : esc(lab || k); };
  /* 자료 문장(이유·요약) 속 전문용어를 찾아 눌러 보기 단추로 — 문장마다 같은 용어는 처음 한 번만 */
  const TM = [["PCR(OI)", "pcr"], ["PCR", "pcr"], ["풋/콜", "pcr"], ["미결제약정", "oi"], ["미결제", "oi"], ["감마 전환", "flip"], ["전환가", "flip"],
    ["감마", "gamma"], ["콜 벽", "wall"], ["풋 벽", "wall"], ["IV−RV", "ivrv"], ["IV30", "iv"], ["내재변동성", "iv"], ["실현변동성", "rv"], ["스큐", "skew"],
    ["근월물", "front"], ["변동성 지수", "vix"], ["VIX", "vix"], ["백분위", "pctl"], ["표준점수", "z"], ["전년 대비", "yoy"], ["가속도", "accel"],
    ["표본 외", "oos"], ["사전 등록", "prereg"], ["사전등록", "prereg"], ["초과수익", "exc"], ["신뢰구간", "ci"], ["관망", "abstain"],
    ["역레포", "rrp"], ["TGA", "tga"], ["순유동성", "nl"], ["SOFR", "sofr"], ["지급준비금", "res"], ["GPR", "gpr"], ["안전자산", "safe"],
    ["상대강도", "rs"], ["생존 편향", "surv"], ["민감도", "sens"], ["GSCPI", "gscpi"], ["MDD", "mdd"], ["옵션만기일", "witch"],
    ["워크포워드", "wf"], ["숨긴 과거", "hold"], ["교집합", "inter"], ["기준선", "base"], ["챔피언", "champ"], ["p값", "pval"],
    ["실물경제 지표", "econind"], ["선행 발굴", "leadfind"], ["옵션 수급", "optflow"], ["악재 선반영", "reverse"], ["경기 바닥", "bottom"],
    ["유동성", "liq"], ["시장 국면", "mregime"], ["선행·후행", "leadlag"]];
  const TM_K = {};
  TM.forEach(([w, k]) => { TM_K[w] = k; });
  const TM_RX = new RegExp(TM.map(x => x[0]).sort((a, b) => b.length - a.length).map(w => w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|"), "g");
  const plain = v => { const seen = {}; return esc(v).replace(TM_RX, m => { const k = TM_K[m]; if (!k || seen[k]) return m; seen[k] = 1; return T(k, m); }); };

  /* 자료는 저장소 main을 먼저 읽는다(분석 워크플로우가 사이트 배포 뒤에 자료를 갱신한다) → 실패하면 사이트 사본.
     2026-12-16 원호스트 허락 요청 — 지연 로딩: 탭을 열면 요약(econ_summary.json, 수 KB)만 받고, 큰 파일 셋은 해당 아코디언을 펼칠 때 받는다.
     실패는 굳지 않는다(30초 뒤 다시 그릴 때 자동 재시도 + '다시 불러오기'). 받은 자료는 모양을 확인한다.
     캐시는 'no-cache' = 서버에 바뀌었는지 묻고 같은 버전이면(304) 받아 둔 사본을 그대로 쓴다. */
  const SHAPE = { sum: d => d && (d.summary || d.opt || d.alt || d.cx), opt: d => d && d.meta && d.meta.session && d.rank,
                  alt: d => d && d.meta && d.meta.updated && d.us, cx: d => d && Array.isArray(d.rows) && d.lists,
                  lr: d => d && d.meta && d.markets && !d.meta.synthetic,
                  lq: d => d && d.meta && d.latest && d.daily && d.regime && !d.meta.synthetic,
                  lqr: d => d && d.meta && d.markets && !d.meta.synthetic,
                  dod: d => d && Array.isArray(d.events) && Array.isArray(d.targets) && d.split && d.verdict && d.table && !!d.made,
                  lx: d => d && d.meta && d.markets && !d.meta.synthetic,
                  tl: d => d && d.meta && d.themes && !d.meta.synthetic, tld: d => d && d.meta && d.themes && !d.meta.synthetic,
                  bn: d => d && d.news && d.spread, dash: d => d && d.market && Array.isArray(d.core) && Array.isArray(d.sub), mdl: d => d && Array.isArray(d.models),
                  sz: d => d && d.meta && d.zones && Array.isArray(d.themes) && d.map, sxc: d => d && Number.isFinite(d.tests) && Number.isFinite(d.passed) && Array.isArray(d.bundles) && !!d.made,
                  fin: d => d && d.meta && d.meta.asof && d.s && Array.isArray(d.s.roe), env: d => d && d.meta && d.th && d.ind && d.src && d.fin,
                  rel: d => d && d.meta && d.m && d.v && Array.isArray(d.sub), relen: d => d && Object.keys(d).length > 300, tw: d => d && d.meta && d.i && d.src, ver: d => d && Array.isArray(d.versions),
                  nuc: d => d && d.meta && d.meta.asof && d.us && d.units && Array.isArray(d.units.list) && Array.isArray(d.week_band) && d.d90 && d.season };
  const ERRAT = {};
  /* 테마별 실물경제 100점 점수는 보여 주지 않는다(2026-12-26). 자료 문장에 섞인 점수도 순위나 쉬운 말로 바꾼다 — 순위·분류 값은 그대로 */
  const PTS = { sum: 1, dash: 1, cx: 1, alt: 1, opt: 1, mdl: 1, lr: 1, lx: 1, lqr: 1 };
  const noPts = d => window.__envKit ? window.__envKit.cleanAll(d) : d;
  /* 테마별 경제 환경 — theme-env.js의 공용 도구. 자료가 없으면 null */
  const KE = (ko, en) => window.__LANG === "en" ? en : ko;
  const envK = () => { const k = window.__envKit; if (!k) return null; if (!k.get()) { const d = need("env"); if (d) k.put(d); } return k.get() ? k : null; };
  function load(k) {
    if (S.st[k] === "err" && Date.now() - (ERRAT[k] || 0) > 30000) delete S.st[k];
    if (S.st[k]) return;
    S.st[k] = "loading";
    const urls = [RAW + FILES[k]];
    if (location.protocol.indexOf("http") === 0) urls.push(location.href.split(/[?#]/)[0].replace(/[^/]*$/, "") + "backtest/" + FILES[k]);
    (async () => {
      /* 받기와 그리기를 나눈다(감사 B, 2026-12-16): 예전에는 그리기 오류가 '받기 실패'로 잡혀 같은 파일을 다른 주소에서
         또 받고 끝내 'err'로 굳었다. 주소마다 20초 시간 제한 — 응답이 멎은 주소 하나가 다음 후보를 막지 않게. */
      let got = null, gotAt = -1;
      for (let i = 0; i < urls.length && !got; i++) {
        const ctl = typeof AbortController === "function" ? new AbortController() : null;
        const tm = ctl ? setTimeout(() => ctl.abort(), 20000) : 0;
        try {
          const cm = k === "bn" || k === "nuc" ? "default" : "no-cache";   // 뉴스 배너 자료는 첫 화면이 이미 받아 둔 사본을 쓴다
          const r = await fetch(urls[i], ctl ? { cache: cm, signal: ctl.signal } : { cache: cm });
          if (!r.ok) continue;
          const j = JSON.parse(SN(await r.text()).replace(/네 ?마녀의 날( 특별 ?분석)?/g, "옵션만기일 직전 주가흐름")), ee = k === "dash" && j.market ? Object.assign({}, j.market.econ) : null, d = PTS[k] ? noPts(j) : j;
          if (SHAPE[k](d)) { got = d; gotAt = i; if (ee) window.__EE = ee; }      // 형식이 다르면(옛 파일·깨진 파일) 다음 주소
        } catch (e) { /* 다음 주소 */ } finally { if (tm) clearTimeout(tm); }
      }
      if (got) { S.data[k] = got; S.st[k] = "ok"; if (k === "dash") window.__ED = got; }
      else { S.st[k] = "err"; ERRAT[k] = Date.now(); }
      late(rerender);
    })();
  }
  const need = k => { if (!S.data[k]) load(k); return S.data[k]; };
  const wait = k => S.st[k] === "err"
    ? `<div class="ec-note">자료(backtest/${esc(FILES[k])})를 아직 불러올 수 없어요 — 첫 갱신 전이거나 네트워크 문제예요. <button type="button" class="ec-link" data-ec="retry:${k}">다시 불러오기</button></div>`
    : `<div class="ec-note">불러오는 중…</div>`;
  /* 첫 화면용 가벼운 사본: 큰 파일이 이미 있으면 그것을, 아니면 요약 파일의 같은 모양 부분을 쓴다.
     요약 파일을 못 받으면(첫 갱신 전 등) 예전처럼 큰 파일을 받는다. */
  const lite = k => S.data[k] || (S.st.sum === "err" ? need(k) : ((need("sum") || {})[k] || null));
  /* 늦게 온 자료로 다시 그리는 일은 누르는 동안 미룬다(index.html afterPress) — 단추를 눌러 그리는 rerender()는 그대로 바로 그린다 */
  const late = f => { try { typeof afterPress === "function" ? afterPress(f) : f(); } catch (e) { if (typeof console !== "undefined") console.error(e); } };
  function rerender() {
    const el = document.getElementById("ecTab");
    if (el) el.outerHTML = tab();
    try { tlRefresh(); } catch (e) { /* 팝업 갱신 실패는 화면에 영향 없음 */ }
  }
  document.addEventListener("ss-dash", () => { if (S.data.dash && S.st.dash === "ok") { delete S.st.dash; load("dash"); } });   // 오래 열어 둔 화면에 새 요약이 왔을 때(hint-ui.js)
  if (window.GL && window.GL.ms) window.GL.ms.on("ec", rerender);   // 테마 여러 개 고르기 단추(gloss.js)가 누르면 다시 그린다

  /* ── 아코디언 ── */
  function acc(id, icon, title, sub, inner, defOpen) {
    const open = S.open[id] != null ? S.open[id] : !!defOpen;
    return `<details class="ec-acc" data-ecd="${id}" id="ec-${id}"${open ? " open" : ""}>
      <summary><span class="ec-ic">${icon}</span><b>${esc(title)}</b><span class="sub">${sub || ""}</span></summary>
      ${open ? `<div class="ec-body">${modeBar(false)}${safe(() => BRF(brief(id)))}${safe(inner)}</div>` : ""}</details>`;
  }
  function sub(id, title, subt, inner, defOpen) {
    const open = S.sub[id] != null ? S.sub[id] : !!defOpen;
    return `<details class="ec-sub" data-ecs="${id}"${open ? " open" : ""}><summary><b>${esc(title)}</b><span class="sub">${subt || ""}</span></summary>
      ${open ? `<div class="ec-sbody">${safe(inner)}</div>` : ""}</details>`;
  }
  function safe(fn) {
    try { return fn(); } catch (e) { return `<div class="ec-note">이 부분을 그리지 못했어요(${esc(e && e.message || e)}). 다른 부분은 그대로 볼 수 있어요.</div>`; }
  }
  const btn = (act, lab, on, title) => `<button class="ec-btn${on ? " on" : ""}" data-ec="${esc(act)}"${title ? ` title="${esc(title)}"` : ""}>${lab}</button>`;
  const seg = items => `<div class="ec-seg" role="tablist">${items.join("")}</div>`;
  const modeBar = big => { const pro = PRO();
    return `<div class="ec-modebar${big ? " big" : ""}"><span class="ec-mut">보기</span>${seg([btn("lqm:easy", "🟢 초보자", !pro, "쉬운 말로 핵심만"), btn("lqm:pro", "🔵 전문가", pro, "표·산식·통계 전부")])}${big
      ? `<span class="ec-mut">${pro ? "표·산식·통계를 모두 보여 줘요." : "지금 상황·순위·이유·볼 것·위험만 쉬운 말로 보여 줘요."} 두 보기의 판정·순위는 같아요. 밑줄 친 말을 누르면 뜻이 나와요.</span>` : ""}</div>`; };
  const moreBtn = (id, n, shown) => n > shown || S.more[id] ? `<button class="ec-more" data-ec="more:${esc(id)}">${S.more[id] ? "접기 ▲" : `전체 보기 (${n}) ▼`}</button>` : "";

  /* ── SVG ── */
  function spark(arr, w = 86, h = 22) {
    const pts = (arr || []).filter(p => ok(p[1]));
    if (pts.length < 3) return NA("—");
    const vs = pts.map(p => p[1]), lo = Math.min(...vs), hi = Math.max(...vs), sp = hi - lo || 1;
    const X = i => 2 + i * (w - 4) / (pts.length - 1), Y = v => h - 3 - (v - lo) / sp * (h - 6);
    const d = pts.map((p, i) => (i ? "L" : "M") + X(i).toFixed(1) + "," + Y(p[1]).toFixed(1)).join("");
    const z = lo < 0 && hi > 0 ? `<line x1="0" x2="${w}" y1="${Y(0).toFixed(1)}" y2="${Y(0).toFixed(1)}" class="ec-zero"/>` : "";
    return `<svg class="ec-spark" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" role="img" aria-label="${esc(pts[0][0])}~${esc(pts[pts.length - 1][0])} 추이">
      <title>${esc(pts[0][0])} ${vs[0]} → ${esc(pts[pts.length - 1][0])} ${vs[vs.length - 1]}</title>${z}<path d="${d}" class="ec-ln"/>
      <circle cx="${X(pts.length - 1).toFixed(1)}" cy="${Y(vs[vs.length - 1]).toFixed(1)}" r="2.2" class="ec-dot"/></svg>`;
  }
  function ticks(lo, hi, n) {
    const span = hi - lo || 1, raw = span / Math.max(1, n), p = Math.pow(10, Math.floor(Math.log10(raw)));
    const st = [1, 2, 2.5, 5, 10].map(x => x * p).find(x => x >= raw) || p * 10;
    const out = [];
    for (let v = Math.ceil(lo / st) * st; v <= hi + 1e-9; v += st) out.push(+v.toFixed(6));
    return out;
  }
  /* 사분면 산점도 — 축은 0에서 교차. 이름표는 바깥쪽 몇 개만(겹침 방지), 나머지는 마우스를 올리면 보인다. */
  function quad(pts, xl, yl, qlab, xu) {
    pts = (pts || []).filter(p => ok(p.x) && ok(p.y));
    if (pts.length < 3) return `<div class="ec-note">점이 3개 미만이라 그리지 않아요(자료 누적 중 또는 산출 불가).</div>`;
    const W = 340, H = 250, L = 34, R = 10, T = 12, B = 30;
    const xs = pts.map(p => p.x), ys = pts.map(p => p.y);
    const xa = Math.max(Math.abs(Math.min(...xs)), Math.abs(Math.max(...xs))) * 1.1 || 1, ya = Math.max(Math.abs(Math.min(...ys)), Math.abs(Math.max(...ys))) * 1.1 || 1;
    const X = v => L + (v + xa) / (2 * xa) * (W - L - R), Y = v => T + (ya - v) / (2 * ya) * (H - T - B);
    const lab = new Set();
    [...pts].sort((a, b) => (Math.abs(b.x) / xa + Math.abs(b.y) / ya) - (Math.abs(a.x) / xa + Math.abs(a.y) / ya)).slice(0, 7).forEach(p => lab.add(p.key));
    const g = ticks(-xa, xa, 4).map(v => `<text x="${X(v).toFixed(1)}" y="${H - B + 13}" class="ec-ax" text-anchor="middle">${v}</text>`).join("") +
              ticks(-ya, ya, 4).map(v => `<text x="${L - 4}" y="${(Y(v) + 3).toFixed(1)}" class="ec-ax" text-anchor="end">${v}</text>`).join("");
    const q = qlab || ["", "", "", ""];
    return `<svg class="ec-quad" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(xl)} 대 ${esc(yl)} 사분면">
      <line x1="${X(0)}" x2="${X(0)}" y1="${T}" y2="${H - B}" class="ec-axis"/><line x1="${L}" x2="${W - R}" y1="${Y(0)}" y2="${Y(0)}" class="ec-axis"/>
      <text x="${W - R - 2}" y="${T + 10}" text-anchor="end" class="ec-ql">${esc(q[0])}</text><text x="${L + 3}" y="${T + 10}" class="ec-ql">${esc(q[1])}</text>
      <text x="${L + 3}" y="${H - B - 4}" class="ec-ql">${esc(q[2])}</text><text x="${W - R - 2}" y="${H - B - 4}" text-anchor="end" class="ec-ql">${esc(q[3])}</text>
      ${g}<text x="${(L + W - R) / 2}" y="${H - 2}" text-anchor="middle" class="ec-axl">${esc(xl)}</text>
      <text x="10" y="${(T + H - B) / 2}" text-anchor="middle" class="ec-axl" transform="rotate(-90 10 ${(T + H - B) / 2})">${esc(yl)}</text>
      ${pts.map(p => `<g><circle cx="${X(p.x).toFixed(1)}" cy="${Y(p.y).toFixed(1)}" r="4.5" class="ec-pt"/><title>${esc(p.name)} · ${esc(xl)} ${p.x}${xu || ""} · ${esc(yl)} ${p.y}</title>
        ${lab.has(p.key) ? `<text x="${(X(p.x) + 6).toFixed(1)}" y="${(Y(p.y) + 3).toFixed(1)}" class="ec-pl">${esc(p.name)}</text>` : ""}</g>`).join("")}</svg>`;
  }
  function lagBars(rows) {
    rows = (rows || []).filter(r => ok(r.rho));
    if (!rows.length) return NA("산출 불가");
    const W = 340, H = 150, L = 30, R = 8, T = 10, B = 28;
    const a = Math.max(0.05, ...rows.map(r => Math.abs(r.rho))) * 1.15;
    const bw = (W - L - R) / rows.length;
    const Y = v => T + (a - v) / (2 * a) * (H - T - B);
    return `<svg class="ec-quad" viewBox="0 0 ${W} ${H}" role="img" aria-label="시차별 상관">
      <line x1="${L}" x2="${W - R}" y1="${Y(0)}" y2="${Y(0)}" class="ec-axis"/>
      ${ticks(-a, a, 4).map(v => `<text x="${L - 4}" y="${(Y(v) + 3).toFixed(1)}" class="ec-ax" text-anchor="end">${v}</text>`).join("")}
      ${rows.map((r, i) => { const x = L + i * bw + 2, y0 = Y(0), y1 = Y(r.rho);
        return `<g><rect x="${x.toFixed(1)}" y="${Math.min(y0, y1).toFixed(1)}" width="${(bw - 4).toFixed(1)}" height="${Math.max(1, Math.abs(y1 - y0)).toFixed(1)}" rx="2"
          class="${r.p < 0.05 ? "ec-bar" : "ec-bar2"}"/><title>${r.lag > 0 ? `점수 ${r.lag}개월 뒤 수익` : r.lag < 0 ? `점수 ${-r.lag}개월 전 수익` : "같은 달"} · 상관 ${r.rho} · p ${r.p} · n ${r.n}</title>
          <text x="${(x + (bw - 4) / 2).toFixed(1)}" y="${H - B + 12}" text-anchor="middle" class="ec-ax">${r.lag > 0 ? "+" + r.lag : r.lag}</text></g>`; }).join("")}
      <text x="${(L + W - R) / 2}" y="${H - 2}" text-anchor="middle" class="ec-axl">시차(개월) — 양수 = 실물경제 지표가 수익보다 먼저</text></svg>`;
  }
  /* 그래프에 보일 테마 여러 개 고르기(gloss.js 공용 단추 · 기본 TOP5) — gloss.js를 못 받으면 전부 보인다 */
  const MSB = (id, items, top) => window.GL && window.GL.ms ? window.GL.ms.bar("ec", id, items, top) : "";
  const MSG = (id, keys, top) => window.GL && window.GL.ms ? window.GL.ms.get(id, keys, top) : keys;
  function divLines(div) {
    if (!(div || []).length) return `<div class="ec-note">괴리 추세를 그릴 자료가 없어요(실물경제 이력 부족).</div>`;
    const items = div.map(d => [d.key || d.name, d.name]), on = MSG("ec-div", items.map(x => x[0]), 5);
    const shown = div.filter(d => on.indexOf(d.key || d.name) >= 0);
    return MSB("ec-div", items, 5) + (!shown.length ? `<div class="ec-note">위에서 테마를 하나 이상 고르세요.</div>` : "") + `<div class="ec-mult">${shown.map(d => {
      const pts = d.pts.filter(p => ok(p[1]));
      if (pts.length < 3) return "";
      const W = 160, H = 64, X = i => 4 + i * (W - 8) / (pts.length - 1), Y = v => 6 + (100 - v) / 200 * (H - 12);
      const path = pts.map((p, i) => (i ? "L" : "M") + X(i).toFixed(1) + "," + Y(p[1]).toFixed(1)).join("");
      const last = pts[pts.length - 1][1];
      return `<div class="ec-mc"><div class="ec-mt">${esc(d.name)} <span class="num ${last > 0 ? "up" : last < 0 ? "down" : ""}">${last > 0 ? "+" : ""}${last}</span></div>
        <svg viewBox="0 0 ${W} ${H}" class="ec-mini" role="img" aria-label="${esc(d.name)} 가격-실물경제 괴리"><line x1="0" x2="${W}" y1="${Y(0)}" y2="${Y(0)}" class="ec-axis"/>
        <path d="${path}" class="ec-ln"/><title>${esc(pts[0][0])} ${pts[0][1]} → ${esc(pts[pts.length - 1][0])} ${last}</title>${pts.map((p, i) => { const sw = (W - 8) / Math.max(1, pts.length - 1);
          return `<rect x="${(X(i) - sw / 2).toFixed(1)}" y="0" width="${sw.toFixed(1)}" height="${H}" class="lq-hv"><title>${esc(d.name)} ${esc(p[0])} 괴리 ${p[1] > 0 ? "+" : ""}${p[1]}</title></rect>`; }).join("")}</svg></div>`; }).join("")}</div>`;
  }

  /* ══ 탭 ══ */
  /* ── 💡 한눈에 해설 (2026-12-16 E-2) ──
     모든 아코디언 맨 위에 ①지금 ②주목 ③이유 ④위험을 자료로 자동 생성한다. 숫자를 문장으로 늘어놓지 않고 여러 지표가
     같은 쪽(일치)인지 엇갈리는지(충돌)를 먼저 말한다. 예측이 아니라 지금 자료의 요약이다(참고용). 판정·순위 산식과 무관.
     실물경제 하위권이라는 이유만으로 나쁘게 말하지 않는다 — 테마별 선후 관계(theme-leadlag 연구)를 보고 해석한다. */
  const BRF = o => o && (o.now || o.watch) ? `<div class="ec-brief" role="note"><span class="ec-brief-h">💡 한눈에 해설</span>${[["지금", o.now], ["주목", o.watch], ["이유", o.why], ["위험", o.risk]]
    .filter(x => x[1]).map(([k, v]) => `<span class="ec-brief-p"><i class="ec-brief-k">${k}</i> ${v}</span>`).join("")}<span class="ec-brief-n">자료로 자동 작성 · 참고용(예측 아님)</span></div>` : "";
  const mkLevel = () => { try { return (typeof state !== "undefined" && state && state.data && state.data.market && state.data.market.level) || null; } catch (e) { return null; } };
  const tlOf = k => (((S.data.tl || {}).themes) || {})[k] || null;
  const bn = rows => rows.filter(Boolean).slice(0, 3).map(r => `<b>${esc(r.name)}</b>`).join(", ");   // 이름 안에 '·'가 있어 쉼표로 구분
  /* 이름 뒤 조사(은/는·이/가…) — 마지막 글자 받침으로 고른다. 괄호 설명은 앞말에 맞추고(금(금광주)은), 영문·숫자는 읽는 소리로(UAM은·VIX가). */
  function jo(s, a, b) {
    const t = String(s).replace(/<[^>]*>/g, "").replace(/(\s*\([^()]*\))+\s*$/, "").trim(), c = t.slice(-1), u = c.charCodeAt(0);
    const has = u >= 0xAC00 && u <= 0xD7A3 ? (u - 0xAC00) % 28 !== 0 : /[0-9]/.test(c) ? /[013678]/.test(c) : /[lmnr]/i.test(c);
    return s + (has ? a : b);
  }
  const cxRows = (cx, code) => cx ? (((cx.lists || {})[code] || {}).keys || []).map(k => (cx.rows || []).find(r => r.key === k)).filter(Boolean) : [];
  /* 실물경제 하위권인데 주가가 먼저 움직이는(주가 선행) 테마가 시장보다 강하면 '악재 선반영' 후보(참고) */
  const preRev = () => Object.values(((S.data.tl || {}).themes) || {}).filter(t => t.mkt === "us" && t.econ_type === "주가 선행" && ok((t.snap || {}).rank_pct) && t.snap.rank_pct <= 30 && ok(t.snap.r20) && t.snap.r20 > 0);
  const typeWord = t => t ? ({ "주가 선행": "주가가 먼저 움직이는 테마", "지표 선행": "실물경제가 먼저 움직이는 테마", "양방향": "주가·실물이 앞서거니 뒤서거니 하는 테마", "동행": "주가·실물이 같이 움직이는 테마" }[t.econ_type] || "") : "";
  function brief(id) {
    if (id === "a4" || id === "a5" || id === "aL" || id === "a9") need("tl");   // 테마별 선후 관계(요약 56KB) — 해석에 쓴다
    const opt = lite("opt"), alt = lite("alt"), cx = lite("cx");
    if (id === "a3" && opt) {
      const R = opt.rank || {}, st = ((R.strong || {}).rows) || [], im = ((R.improve || {}).rows) || [], vr = ((R.volrisk || {}).rows) || [];
      const idx = (opt.index || {}).SPY || {}, ng = ok(idx.gexA_adv) && idx.gexA_adv < 0;
      const jump = st.filter(r => r.prev != null && r.prev - r.rank >= 5);
      return { now: `S&P500 옵션은 ${ng ? `<b>${T("gamma", "음감마")}</b>(딜러가 흔들림을 키우는 쪽 — 가정)` : `${T("gamma", "양감마")}(흔들림을 줄이는 쪽 — 가정)`}${ok(idx.pcr_oi) ? ` · 풋/콜 ${idx.pcr_oi.toFixed(2)}` : ""}${ok(idx.vix_pctl) ? ` · VIX ${Math.round(idx.vix_pctl)}백분위` : ""}.`,
        watch: st.length ? `${bn(st)}${jump.length ? ` · 급상승 ${bn(jump)}` : ""}` : "",
        why: "오를 쪽(콜) 거래·미결제약정이 다른 테마보다 상대적으로 많이 쌓였어요" + (im.length ? ` · 개선 1위 ${bn(im.slice(0, 1))}` : "") + ".",
        risk: `옵션 순위는 예측력이 검증되지 않은 서술이에요${vr.length ? ` · 변동성 위험 1위 ${bn(vr.slice(0, 1))}` : ""}${ng ? " · 음감마 구간은 지수가 한쪽으로 쏠리기 쉬워요(가정)" : ""}.` };
    }
    if (id === "a4") return null;      // 네 가지 상태가 바로 아래에 있어 같은 말을 되풀이하지 않는다
    if (id === "a5" && cx) {
      const tri = cxRows(cx, "triple"), lead = cxRows(cx, "lead"), hot = cxRows(cx, "hot"), weak = cxRows(cx, "weak");
      return { now: `셋 다 강함 ${tri.length}개 · 실물만 강함(선행 발굴) ${lead.length}개 · 주의 관찰 ${hot.length}개 · 셋 다 약함 ${weak.length}개.`,
        watch: tri.length ? `${bn(tri)} (${T("inter", "교집합")})` : lead.length ? bn(lead) : "",
        why: "기술(주가)·옵션·실물경제 순위가 같은 쪽을 가리키는 테마는 근거가 겹쳐요" + (lead.length ? ` · ${jo(bn(lead.slice(0, 2)), "은", "는")} 실물이 앞서 있어 주가가 따라오는지 볼 후보예요(검증 전)` : "") + ".",
        risk: (hot.length ? `${jo(bn(hot), "은", "는")} ${hotWhy(hot)}(하락 예측은 아니에요)` : "") + (weak.length ? `${hot.length ? " · " : ""}셋 다 약한 ${bn(weak)}도 주가 선행형이면 바닥을 먼저 만들 수 있어요(ⓘ)` : "") };
    }
    if (id === "a6") {
      const v = S.data.cx && S.data.cx.validation;
      if (!v) return null;
      const M = v.models || {}, hit = [];
      let tot = 0;
      Object.entries(M).forEach(([mk, m]) => Object.entries(m || {}).forEach(([h, r]) => { if (r && typeof r === "object" && !r.status && r.verdict != null) { tot++; if (String(r.verdict).indexOf("예측력 확인") === 0) hit.push(`${mk}·${h}거래일`); } }));
      return { now: `모형·기간 ${tot}칸 중 예측력이 확인된 칸 <b>${hit.length}개</b>(월말 ${v.months || 0}회 기준).`,
        watch: hit.length ? `확인된 칸: ${esc(hit.slice(0, 3).join(", "))}` : "아직 확인된 칸이 없어 옵션·실물경제 순위는 '서술'로만 봐야 해요.",
        why: "BH 보정 q < 0.10이면서 앞뒤 기간이 같은 방향이어야 '확인'이에요.",
        risk: `월말 표본 ${v.months || 0}회는 아직 적어요 · 과거 통계는 미래를 보장하지 않아요.` };
    }
    if (id === "aL") {
      const L = S.data.lq, rg = L && L.regime, now = rg ? ({ 1: "확대", 0: "중립", "-1": "축소" }[String(rg.now)] || "—") : null;
      const liqFirst = Object.values(((S.data.tl || {}).themes) || {}).filter(t => t.first && t.first.driver === "liq");
      return { now: now ? `미국 순유동성 <b>${now}</b> 국면(${esc(md(rg.since))}부터 · 20일 ${ok(rg.d20) ? (rg.d20 > 0 ? "+" : rg.d20 < 0 ? "−" : "") + usd(Math.abs(rg.d20)) : "—"}).` : "펼치면 미국 순유동성(연준 자산 − TGA − 역레포)을 불러와요.",
        watch: liqFirst.length ? `${bn(liqFirst)} — 과거 검증에서 유동성이 주가보다 먼저 움직인 테마` : "",
        why: liqFirst.length ? `유동성 변화가 ${liqFirst.map(t => `${esc(t.name)} 약 ${t.first.lag_days}거래일`).slice(0, 2).join(" · ")} 앞서 나타났어요(검증).` : "",
        risk: "유동성은 시장 전체에 같이 작용해서 테마 하나를 고르는 근거로는 약해요 · 선행 시차가 길어 단기 매매엔 맞지 않아요." };
    }
    if (id === "a7") {
      const F = ((((S.data.lr || {}).summary || {}).us || {}).families) || null;
      if (!F) return null;
      const fam = Object.entries(F), ad = fam.filter(([, f]) => f && f.adopted), best = fam.filter(([, f]) => f && ok(f.test_hit_abs)).sort((a, b) => b[1].test_hit_abs - a[1].test_hit_abs)[0];
      const FK = { tech: "기술", options: "옵션", econ: "실물경제", geo: "지정학", liq: "유동성", composite: "복합" };
      return { now: `미국 지표 묶음 ${fam.length}개 중 표본 밖 기준(60%)을 통과해 채택된 묶음 <b>${ad.length}개</b>.`,
        watch: ad.length ? `${ad.map(([k]) => FK[k] || k).join("·")} 묶음의 이번 주 픽` : best ? `가장 가까운 ${FK[best[0]] || best[0]} 묶음(시험 적중 ${best[1].test_hit_abs}% · 표본 ${best[1].test_n})도 기준 미달이에요.` : "",
        why: "2012~2020에서 정하고 2021~에서 처음 확인한 적중률이라 과최적화를 걸러요.",
        risk: ad.length ? "채택된 묶음도 앞뒤 기간 성적이 달라질 수 있어요 · 생존 편향이 있어요." : "채택된 묶음이 없어 아래 순위는 모두 참고용이에요 · 생존 편향이 있어요." };
    }
    if (id === "a9") {
      const sc = S.data.tl && S.data.tl.screen;
      if (!sc) return null;
      const top = sc.top10 || [], pl = top.filter(r => r.lead === "주가 선행"), B60 = (sc.baseline || {})["60"] || {};
      return { now: `사전 등록 조합 ${Object.keys(sc.combos || {}).length}개 중 통과 <b>${(sc.passed || []).length}개</b> — 지금 조건에 맞는 테마 ${top.length}개는 연구 후보(참고)예요.`,
        watch: pl.length ? `${bn(pl)} — 실물 하위권이지만 과거에 주가가 실물경제보다 먼저 움직인 테마` : top.length ? bn(top) : "",
        why: "실물경제가 바닥권이어도 주가가 먼저 움직이는 업종은 악재가 이미 가격에 들어가 있을 수 있어요.",
        risk: `검증을 통과한 조합이 없어요 · 테마 전체 기준 60거래일 안 −10% 추가 하락 확률 ${ok(B60.p_dd10) ? B60.p_dd10 + "%" : "—"}(최대낙폭 평균 ${ok(B60.mdd60) ? B60.mdd60 + "%" : "—"}).` };
    }
    /* a2(옵션만기일)는 패널 맨 위의 한 줄 해석이 그 일을 한다(opex.js wxTop) — 같은 말을 두 번 하지 않는다 */
    return null;
  }
  /* 나스닥 중장기 전망 카드(1·3·6·12개월 + 하락장 탈출 가능성) — 재사용 부품. 예측기가 아직 없어 화면에는 나오지 않는다.
     자료(backtest/nasdaq-forecast.json, 형식은 아래)가 생기면 FILES에 nf를 넣고 ①의 맨 위에서 fcCard(need("nf"))를 부르면 된다.
     { meta:{asof, verified:false}, h:{ "1m":{p_up, med, lo, hi, n}, "3m":…, "6m":…, "12m":… }, bear_exit:{p, within:"6m", n} } */
  function fcCard(F) {
    if (!F || !F.h) return "";
    const V = F.meta && F.meta.verified, H = [["1m", "1개월"], ["3m", "3개월"], ["6m", "6개월"], ["12m", "12개월"]];
    return `<div class="ec-card ec-fc"><div class="ec-ct">나스닥 중장기 전망 ${V ? TAG.va : `<span class="ec-tag nv">참고용 · 검증 전</span>`}</div>
      <div class="ec-fc-g">${H.map(([k, lab]) => { const x = F.h[k] || {}; return `<div><span class="k">${lab}</span><b class="num">${ok(x.p_up) ? Math.round(x.p_up) + "%" : "—"}</b><small>오를 확률${ok(x.med) ? ` · 중앙 ${x.med > 0 ? "+" : ""}${x.med}%` : ""}${ok(x.lo) && ok(x.hi) ? `<br>범위 ${x.lo}~${x.hi}%` : ""}${x.n ? ` · 표본 ${x.n}` : ""}</small></div>`; }).join("")}
      ${F.bear_exit ? `<div><span class="k">하락장 탈출</span><b class="num">${ok(F.bear_exit.p) ? Math.round(F.bear_exit.p) + "%" : "—"}</b><small>${esc(F.bear_exit.within || "")} 안 · 표본 ${F.bear_exit.n || "—"}</small></div>` : ""}</div>
      <div class="ec-mini-n">기준 ${esc((F.meta && F.meta.asof) || "—")} · 확률은 과거 비슷한 국면의 빈도예요(예측 보장 아님).</div></div>`;
  }

  /* ── ⑨ 경기 바닥 발굴 연구 (2026-12-16 E-4) — 기존 실물경제 순위와 별개. 연구 후보 목록일 뿐 판정·순위·원장과 무관. ── */
  function a9(A) {
    const sc = A.screen || {}, CK = sc.cond_ko || {}, C = sc.combos || {}, B = sc.baseline || {}, top = sc.top10 || [], hz = ["20", "60", "120", "250"];
    const passed = (sc.passed || []).length, nC = Object.keys(C).length;
    const flags = r => Object.keys(r.flags || {}).filter(c => r.flags[c]).map(c => `<span class="ec-tag nv" title="${esc(CK[c] || c)}">${esc(c)}</span>`).join(" ");
    const head = `<div class="ec-${passed ? "ok" : "warn"}box">${passed ? `사전 등록한 조합 ${nC}개 중 ${passed}개가 표본 밖 기준을 통과했어요.` : `<b>검증 미통과</b> — 사전 등록한 조합 ${nC}개 중 표본 밖 기준(2012~2019에서 정하고 2020~에서 확인)을 통과한 조합이 <b>0개</b>예요. 아래 TOP10은 '지금 조건에 맞는 테마' 목록일 뿐 오른다는 근거가 아니에요(${esc(sc.top10_status || "참고용")}).`}</div>
      <div class="ec-mut ec-unit">조건: ${Object.entries(CK).map(([c, t]) => `<b>${esc(c)}</b> ${esc(t)}`).join(" · ")} · 기준일 ${esc(sc.asof || "—")} · 기존 실물경제 강세 순위는 그대로 두고 따로 계산해요.</div>`;
    const tbl = top.length ? (PRO() ? `<div class="ec-scroll"><table class="ec-tbl"><thead><tr><th>#</th><th>테마</th><th>맞은 조건</th><th>실물경제 순위(하위일수록 낮음)</th><th>자기 이력 위치</th><th>주가 20일(절대)</th><th>선후 관계</th></tr></thead><tbody>
        ${top.map((r, i) => `<tr><td class="num">${i + 1}</td><td>${TLN(r)}</td><td>${flags(r)}</td><td class="num">${ok(r.rank_pct) ? r.rank_pct + "백분위" : "—"}</td><td class="num">${ok(r.own_pct) ? r.own_pct + "%" : "—"}</td><td>${sg(r.r20, 1, "%")}</td><td>${tlType(r.lead)}</td></tr>`).join("")}</tbody></table></div>`
      : `<ol class="ez-list">${top.map(r => `<li>${TLN(r)} <span class="ec-mut">— ${Object.keys(r.flags || {}).filter(c => r.flags[c]).map(c => esc(CK[c] || c)).join(" · ")}${r.lead === "주가 선행" ? " · <b>주가가 먼저 움직이는 테마</b>" : ""}</span></li>`).join("")}</ol>`) : NA("지금 조건에 맞는 테마 없음");
    const cell = x => x ? `${fx(x.win, 1, "%")}<div class="ec-mut">[${x.win_lo}~${x.win_hi}] · 평균 ${x.mean > 0 ? "+" : ""}${x.mean}%p · ${x.n_weeks}주</div>` : NA("—");
    const best = Object.entries(C).map(([k, v]) => ({ k, v, w: ((v["250"] || {}).win) || 0 })).sort((a, b) => b.w - a.w)[0];
    const comb = PRO() ? `<div class="ec-h3">조합별 검증 — S&P500 대비 초과 승률 [95% 구간] · 평균 초과수익 ${TAG.va}</div>
      <div class="ec-scroll"><table class="ec-tbl ec-tight"><thead><tr><th>조합</th>${hz.map(h => `<th>${h}거래일</th>`).join("")}<th>60일 추가 하락</th><th>판정</th></tr></thead><tbody>
      <tr><td><b>기준선</b><div class="ec-mut">미국 테마 전체</div></td>${hz.map(h => `<td>${cell(B[h])}</td>`).join("")}<td>${B["60"] ? `최대낙폭 ${B["60"].mdd60}% · −10% 확률 ${B["60"].p_dd10}%` : "—"}</td><td></td></tr>
      ${Object.entries(C).map(([k, v]) => `<tr><td><b>${esc(v.conds || k)}</b></td>${hz.map(h => `<td>${cell(v[h])}</td>`).join("")}<td>${v["60"] && ok(v["60"].mdd60) ? `${v["60"].mdd60}% · ${v["60"].p_dd10}%` : "—"}</td><td>${v["60"] && v["60"].pass ? TAG.va : `<span class="ec-mut">미통과${v["60"] && ok(v["60"].q) ? ` · q ${v["60"].q}` : ""}</span>`}</td></tr>`).join("")}
      </tbody></table></div><div class="ec-mut ec-unit">판정은 60거래일 기준(사전 등록): BH q &lt; 0.10 · 앞뒤 기간 같은 방향 · 초과 승률 구간이 기준선 위. 20·120·250일은 참고. 250일은 겹치지 않는 표본이 15주뿐이라 넓게 흔들려요.</div>`
      : best ? `<div class="ec-ez"><span aria-hidden="true">💬</span> 가장 좋아 보인 조합 <b>${esc(best.v.conds)}</b>도 250거래일 초과 승률 ${best.v["250"].win}%(95% 구간 ${best.v["250"].win_lo}~${best.v["250"].win_hi}%)로 50%를 품고, 앞뒤 기간 결과가 달라 통과하지 못했어요. 기준선(테마 전체)은 ${B["250"] ? B["250"].win : "—"}%예요.</div>` : "";
    const H = A.housing || {}, HS = H.summary || {}, HC = H.monthly_corr || {};
    const hrow = k => { const x = HS[k]; return x ? `<li><b>${esc(k)}</b> — 사례 ${x.n}번 · 평균 ${x.mean_m > 0 ? "+" : ""}${x.mean_m}개월 · 중앙 ${x.med_m > 0 ? "+" : ""}${x.med_m}개월</li>` : ""; };
    const cc = k => { const x = HC[k]; return x ? `${x.rho > 0 ? "+" : ""}${x.rho}(개발 ${x.rho_dev} / 시험 ${x.rho_test})` : "—"; };
    const house = `<div class="ec-h3">주택건설 — 모기지 금리 고점·주가 저점·주택 지표 저점의 시차 <span class="ec-tag nv">참고 등급</span></div>
      <ul class="ec-ul">${["금리 고점→주택주6 저점", "주택주6 저점→주택 착공 저점", "주택주6 저점→건축 허가 저점", "주택주6 저점→신규주택 판매 저점", "주택주6 저점→주거용 건설지출 저점"].map(hrow).join("")}</ul>
      <div class="ec-ez"><span aria-hidden="true">💬</span> +는 '뒤에 왔다'는 뜻이에요. 과거엔 주택주(대표 6종목 평균)가 바닥을 찍고 <b>몇 달 뒤</b> 착공·허가·건설지출이 바닥을 찍은 경우가 많았고(중앙 5~7개월), 신규주택 판매는 거의 같은 달이었어요. 모기지 금리 고점과 주택주 저점은 중앙값 기준 거의 같은 때였어요. 사이클이 몇 번뿐이라 통계적 유의성은 판단할 수 없어요.</div>
      ${PRO() ? `<div class="ec-mut ec-unit">월별 순위 상관 — 주가→착공 1·3·6개월 뒤 ${cc("주가→착공:1")} · ${cc("주가→착공:3")} · ${cc("주가→착공:6")} / 금리→주가 3·6개월 뒤 ${cc("금리→주가:3")} · ${cc("금리→주가:6")}. 시험 구간(2020~)에서 약해졌어요. ${esc(H.note || "")}</div>
        <div class="ec-scroll"><table class="ec-tbl ec-tight"><thead><tr><th>금리 고점</th><th>금리</th>${(H.series_used && H.series_used.price || []).map(t => `<th>${esc(t)}</th>`).join("")}</tr></thead><tbody>
        ${(H.mort_peaks || []).map(r => `<tr><td>${esc(r.mort_peak)}</td><td class="num">${r.mort}%</td>${(H.series_used.price || []).map(t => `<td class="num">${ok(r[t]) ? (r[t] > 0 ? "+" : "") + r[t] : "—"}</td>`).join("")}</tr>`).join("")}</tbody></table></div>
        <div class="ec-mut ec-unit">칸 = 금리 고점에서 그 종목 주가 저점까지 개월(+면 금리 고점 뒤, −면 먼저). ITB·XHB·NAIL은 상장 뒤 사이클만.</div>` : ""}`;
    return head + `<div class="ec-h3">악재 선반영·경기 바닥 발굴 TOP10 <span class="ec-tag nv">연구 후보 · 참고용</span></div>${tbl}${comb}${house}
      <div class="ec-foot">연구 자료(원장 아님) · 지금 구성 종목으로 과거를 잰 값(생존 편향) · 실물경제는 발표일 이후에만 사용 · 매주 토요일 갱신.</div>`;
  }

  /* ── 종합 대시보드 (2026-12-16 F, 원호스트 허락 요청) — 오늘의 시장 상황 · 핵심 순위 4 · 보조 순위 4 ──
     값은 전부 backtest/econ_dash.json(tools/econ-dash.py가 각 연구 결과 파일에서 그대로 복사 — 새 계산 없음).
     같은 순위가 두 곳에 나오지 않게: 핵심·보조 순위는 여기서만, 아래 아코디언은 상세(표·그래프·산식)만 보여 준다.
     점수는 확률이 아니다. 검증 통과 여부·관망(이번 주 실제 픽 없음)·작은 표본은 카드마다 따로 표시한다. */
  const CUT = (n, c, r) => `<span class="${c}" title="지난주에는 ${n}위 밖이었어요">${r <= n ? `${n}위 진입` : `${n}위 밖`}</span>`;   // 지난주 기록이 앞 n개만 저장된 순위
  const RCH = (prev, rank, w, cut) => {
    if (!ok(rank)) return "";
    if (prev == null && cut) return CUT(cut, "ec-mut dk-rc", rank);
    if (prev == null || !ok(+prev)) return `<span class="ec-mut dk-rc" title="${esc(w || "직전")} 순위 없음(첫 기록·미산출)">신규</span>`;
    const d = +prev - rank;
    return d === 0 ? `<span class="ec-mut dk-rc">${esc(jo(w || "직전", "과", "와"))} 같음</span>`
      : `<span class="num dk-rc ${d > 0 ? "up" : "down"}" title="${esc(w || "직전")} ${prev}위 → 지금 ${rank}위">${prev}위→${rank}위(${Math.abs(d)}계단 ${d > 0 ? "상승" : "하락"})</span>`;
  };
  const pctS = v => ok(v) ? `${Math.round(v * 10) / 10}%` : "—";
  /* MDD는 연구마다 정의가 달라 같은 칸에 섞이면 비교가 틀린다 — econ_dash.json의 mdd_k로 이름·설명을 나눈다 */
  const MDDK = { 곡선: ["MDD", "자산 곡선 최대 낙폭 — 겹치지 않게 이어 붙인 픽들의 동일가중 곡선이 고점에서 가장 크게 떨어진 폭. 0%는 이어 붙인 구간에서 손실이 한 번도 없었거나(픽이 적을 때 흔함) 픽 없는 구간(현금)뿐이었다는 뜻"],
    누적: ["MDD(누적)", "누적 초과수익 곡선의 최대 낙폭(%p) — 기준선 대비 성과가 고점에서 가장 크게 밀린 폭"],
    평균: ["평균 낙폭", "신호마다 보유 기간 안 최저가까지 떨어진 폭의 평균 — 곡선 MDD와 다른 값이라 직접 비교하지 마세요"] };
  const mddT = s => { if (!s || !ok(s.mdd)) return ""; const d = MDDK[s.mdd_k] || ["MDD", "낙폭 정의는 연구마다 달라요"]; return ` · <span class="mdd-k" title="${esc(d[1])}">${d[0]} ${sn(s.mdd, 1, s.mdd_k === "누적" ? "%p" : "%")}</span>`; };
  const GRD = { "사용 가능": "va", "방향만": "nv", "참고": "nv", "신뢰 불가": "es" };
  const grdTag = g => g ? `<span class="ec-tag ${GRD[g] || "nv"}" title="표본 등급(방법론 §5-1): 50+ 사용 가능 · 30~50 방향만 · 15~30 참고 · 15 미만 신뢰 불가">표본 ${esc(g)}</span>` : "";
  function dkStat(s, pro) {
    if (!s) return `<span class="ec-na">검증 자료 없음</span>`;
    const base = ok(s.base) ? ` · 같은 기간 ${T("base", "기준선")} ${pctS(s.base)}` : "";
    if (!pro) return `${esc(s.lab)} <b>${pctS(s.win)}</b>${base} ${grdTag(s.grade)}`;
    return `<b>${esc(s.lab)}</b> 적중 <b>${pctS(s.win)}</b>${s.ci ? ` [${s.ci[0]}~${s.ci[1]}]` : ""}${base} · 비용 뺀 ${T("exc", "초과수익")} ${sg(s.exc, 2, "%")} · n ${s.n} ${grdTag(s.grade)}${mddT(s)}${ok(s.p) ? ` · p ${s.p}` : ""}${s.halves ? ` · 전후반 ${s.halves.map(x => ok(x) ? x : "—").join("/")}%` : ""}`;
  }
  /* 아래 상세 아코디언에서 위 카드와 같은 순위를 다시 그리지 않는다 — 같은 자료·같은 순서라 안내 한 줄로 바꾼다. */
  const DUPC = { "o-strong": "s2", "e-us-A": "s3", "e-us-B": "s4", "lq-us-liquidity": "s1", "lq-us-composite2": "c3", "lx-us-X5": "c1", "lx-us-X9": "c2", "lx-us-N3": "c4" };
  const DKN = { c1: "실물경제 강세 + 주가 미반영", c2: "초기 상승 발굴", c3: "AI 종합 분석(v2)", c4: "다중조건 교집합", s1: "유동성 수혜", s2: "일일 옵션 수급", s3: "실물경제 강세", s4: "실물경제 성장 가속" };
  const DUP = id => { const c = DUPC[id]; return c && !(PRO() && c[0] === "c") ? c : null; };      // 전문가 화면엔 핵심 예측 순위(c*) 카드가 없다 → 목록을 제자리에 그린다
  const dupNote = cid => `<div class="ec-note dk-dup">↑ 이 순위는 위 <button type="button" class="ec-link" data-ec="dk:${esc(cid)}">'${esc(DKN[cid] || cid)}'</button> 카드에 있어요 — 같은 자료·같은 순서라 여기서는 다시 싣지 않아요.</div>`;
  /* 카드 ↔ 아래 상세 아코디언 연결(같은 순위를 두 번 싣지 않고 한 기능으로 묶는다) */
  const DKGO = { c1: ["a5", "교집합 과거 검증"], c2: ["a5", "교집합 과거 검증"], c4: ["a5", "교집합 과거 검증"], c3: ["aL", "유동성·복합 모형 상세"], s1: ["aL", "유동성 상세"],
    s2: ["a3", "개선·악화·변동성 위험 순위와 지수 옵션 표"], s3: ["a4", "실물경제 지표 상세"], s4: ["a4", "실물경제 지표 상세"] };
  /* ── 분석 모델별 예측력·활용도 비교 (2026-12-16 F) — backtest/econ_models.json(연구 결과 파일에서 자동으로 모음, 하드코딩 없음).
     독립 검증을 워크포워드보다 먼저 보인다. 기간·기준이 연구마다 달라 칸마다 적는다. 활용도는 주관(통계 아님)이라 따로 둔다. */
  const MSORT = { win: "승률", exc: "초과", n: "표본" };
  const mPri = x => x.ind || x.all || x.wf || null;
  const mUse = x => x.adopted ? ["높음", "검증 통과 — 그래도 과거 통계"] : (() => { const p = mPri(x); return p && p.n >= 50 && ok(p.win) && ok(p.base) && p.win >= p.base + 3 ? ["보통", "후보를 좁히는 참고용"] : ["낮음", "참고만"]; })();
  function modelTable(M) {
    const rows = ((M && M.models) || []).slice(), k = S.msort || "win";
    const key = x => { const p = mPri(x) || {}; return k === "n" ? (p.n || 0) : ok(p[k === "exc" ? "exc" : "win"]) ? p[k === "exc" ? "exc" : "win"] : -1e9; };
    rows.sort((a, b) => key(b) - key(a));
    const n = S.more.mtab ? rows.length : Math.min(rows.length, 20);
    const cell = s => !s ? `<span class="ec-na">—</span>` : `<b>${ok(s.win) ? pctS(s.win) : ok(s.auc) ? "AUC " + s.auc : "—"}</b>${ok(s.base) ? `<span class="ec-mut">/${pctS(s.base)}</span>` : ""} · ${sn(s.exc, 2, "%")}<div class="ec-mut">n ${s.n}${s.unit_n ? esc(s.unit_n) : ""} ${esc(s.grade || "")}${mddT(s)}${s.ci && ok(s.ci[0]) ? ` · [${s.ci[0]}~${s.ci[1]}]` : ""}</div><div class="ec-mut">${esc(s.lab || "")}</div>`;
    return `<div class="ec-mut ec-unit">정렬 ${seg(Object.entries(MSORT).map(([kk, lab]) => btn("msort:" + kk, lab, k === kk)))} · 승률 칸의 '/숫자'는 같은 기간 ${T("base", "기준선")}(아무거나 골랐을 때) · 초과 = 비용 뺀 초과수익(연구마다 비교 대상이 달라 '기준'에 적었어요)</div>
      <div class="ec-scroll"><table class="ec-tbl mt-tbl"><thead><tr><th>연구 · 모델</th><th>독립 검증</th><th>${T("wf", "워크포워드")}</th><th>기간·기준</th><th>통계 판정</th><th>활용도(주관)</th></tr></thead><tbody>
      ${rows.slice(0, n).map(x => { const u = mUse(x); return `<tr><td><span class="ec-tag nv">${esc(x.grp)}</span> <b>${esc(x.name)}</b><div class="ec-mut">${esc(x.purpose || "")}${ok(x.h) ? ` · ${x.h}거래일` : ""} · ${esc(x.unit || "")}</div></td>
        <td>${cell(x.ind || x.all)}</td><td>${cell(x.wf)}</td><td class="ec-mut">${esc(x.metric || "")}<div>${esc(x.src || "")} · ${esc(md(x.asof))}</div></td>
        <td>${x.adopted ? TAG.va : ""} ${esc(x.verdict || "—")}</td><td><b>${u[0]}</b><div class="ec-mut">${u[1]}</div></td></tr>`; }).join("")}</tbody></table></div>
      ${rows.length > 20 ? `<button class="ec-more" data-ec="more:mtab">${S.more.mtab ? "20개만 ▲" : `전체 ${rows.length}개 보기 ▼`}</button>` : ""}
      <div class="ec-mut ec-unit">독립 검증 = 규칙을 정할 때 안 본 기간(연구마다 2005~2011 숨긴 과거 · 2021~ 표본 외 · 2024~ 고정 산식 등). 표본 외 칸이 없는 연구(교차 분석·경기 바닥·옵션만기일·국면)는 전체 기간 값을 같은 칸에 두고 그렇게 적었어요.
        낙폭은 연구마다 정의가 달라 이름을 나눴어요 — <b>MDD</b> = 겹치지 않게 이은 픽 곡선의 최대 낙폭(0%는 이은 구간에 손실이 없었다는 뜻, 픽이 적을 때 흔함) · <b>MDD(누적)</b> = 누적 초과수익 곡선의 낙폭(%p) · <b>평균 낙폭</b> = 신호마다 보유 기간 안 최저가 낙폭의 평균. 서로 다른 값이라 직접 비교하지 마세요(이름에 마우스를 올리면 설명).
        활용도(주관)는 '이 사이트에서 어떻게 쓰면 좋을지'에 대한 의견이에요 — 검증 통과면 높음, 독립 표본 50+에서 기준선보다 3%p 넘게 높으면 보통, 나머지는 낮음. 통계 판정과 따로 보세요.
        새 연구가 결과 파일에 model_cards를 넣으면 이 표에 자동으로 붙어요. 사이트 원장(실제 기록) 승률은 소급 연구와 섞지 않아 이 표에 없어요.</div>`;
  }

  /* ══ 첫 화면(2026-12-24 UI 정리 · 산식·자료·순위 변경 없음) ══
     값은 전부 backtest/econ_dash.json(tools/econ-dash.py가 연구 파일에서 그대로 복사)과 econ_summary.json. 새 계산·새 판정 없음.
     브리핑 제목만 '이미 있는 두 판정(실물경제 label × 운영 국면 level)'을 문장으로 옮긴 표(OE_HL)를 쓴다. */
  const OE_PAR = { a2: "o1", a3: "o1", a9: "o2", aT: "o2", a5: "o2", a4: "o3", aL: "o3" };          // 상세 묶음 — 안쪽 칸을 열 때 바깥 묶음도 연다
  const OE_SUB = { s2: "o1", s1: "o3", s3: "o3", s4: "o3" };                                         // 보조 순위가 들어간 묶음
  const chg = (prev, rank, w, cut) => {                                                               // 순위 변화 짧은 표기(전체 문장은 title)
    if (!ok(rank)) return "";
    if (prev == null && cut) return CUT(cut, "oe-ch", rank);
    if (prev == null || !ok(+prev)) return `<span class="oe-ch" title="${esc(w)} 순위 없음(첫 기록·미산출)">신규</span>`;
    const d = +prev - rank;
    return d === 0 ? `<span class="oe-ch" title="${esc(jo(w, "과", "와"))} 같음">유지</span>`
      : `<span class="oe-ch num" title="${esc(w)} ${prev}위 → 지금 ${rank}위(${Math.abs(d)}계단 ${d > 0 ? "상승" : "하락"})">${prev}→${rank}위 <b class="${d > 0 ? "up" : "down"}">${d > 0 ? "▲" : "▼"}${Math.abs(d)}</b></span>`;
  };
  const tlI = r => typeof r.key === "string" && /^(kr:|(?!g_)[a-z])/.test(r.key) ? `<button type="button" class="oe-i" data-glp="tl" data-glk="${esc(r.key)}" data-tln="${esc(r.name)}" title="선행지표 특성 — 주가·실물경제·유동성·옵션 중 무엇이 먼저 움직였나" aria-label="${esc(r.name)} 선행지표 특성">ⓘ</button>` : "";
  const fold = (id, title, subt, inner) => sub(id, title, subt, inner, false);

  /* ── A. 헤더 ── */
  function oeHead(D) {
    const m = (D && D.market) || {}, d = ((m.opt || {}).session) || ((m.regime || {}).date), pro = PRO();
    return `<div class="oe-hd xq-hd"><div><h2>옵션·경제</h2><span class="oe-d">${d ? `${esc(md(d))} 미국 마감 기준` : ""}${lateD(d) ? ` <span data-noi18n>· ${LQ()}</span>` : ""}</span></div>
      <div class="oe-seg" role="group" aria-label="보기 방식">${btn("lqm:easy", "초보자", !pro, "쉬운 말로 핵심만")}${btn("lqm:pro", "전문가", pro, "표·산식·통계 전부")}</div></div><div class="xq-tm">${termStrip()}</div>`;
  }

  /* ── B. 오늘의 시장 브리핑 ── */
  const OE_E = { "개선 우위": 1, "혼조": 0, "둔화 우위": -1 }, OE_R = { strong: 1, neutral: 0, caution: -1, weak: -1 };
  const OE_HL = {
    "1": { "1": ["실물경제와 나스닥 추세가", "함께 좋은 흐름이에요."], "0": ["실물경제는 좋아지는데", "나스닥 추세는 뚜렷하지 않아요."], "-1": ["실물경제는 좋아지는데", "나스닥은 약해져 있어요."] },
    "0": { "1": ["나스닥 추세는 좋은데", "실물경제는 엇갈려요."], "0": ["실물경제도 나스닥 추세도", "방향이 뚜렷하지 않아요."], "-1": ["나스닥이 약해져 있고", "실물경제는 엇갈려요."] },
    "-1": { "1": ["나스닥 추세는 좋은데", "실물경제는 느려지고 있어요."], "0": ["실물경제가 느려지고", "나스닥 추세도 뚜렷하지 않아요."], "-1": ["실물경제와 나스닥이", "함께 약해져 있어요."] } };
  /* VIX 말 — 최근 1년(252거래일) 백분위 80·20 기준(예전부터 쓰던 구간). CNN 공포·탐욕 지수와 다른 지표라 Fear/Greed 이름을 쓰지 않는다 */
  const vixB = p => !ok(p) ? -1 : p >= 80 ? 2 : p <= 20 ? 0 : 1, VIXW = [["Low", "낮은 편"], ["Normal", "보통"], ["High", "높은 편"]];
  const gprW = p => !ok(p) ? "" : p < 20 ? "낮음" : p < 60 ? "보통" : p < 80 ? "주의" : p < 95 ? "높음" : "매우 높음";   // 첫 화면 뉴스 배너(newsbanner.js)와 같은 구간
  function oeSay(m, short) {
    const L = m.liq || {}, vp = ((m.opt || {}).spy || {}).vix_pctl, gp = (m.geo || {}).pctl10y, out = [];
    if (!short && L.now != null) out.push(`${T("liq", "유동성")}은 ${{ "1": "늘어나는 쪽이에요", "0": "뚜렷한 방향이 없어요", "-1": "줄어드는 쪽이에요" }[String(L.now)] || esc(L.word || "—")}.`);
    if (ok(vp) && ok(gp)) { const b = vixB(vp), hot = b < 2 && gp >= 80;
      out.push(`<span>변동성은 ${VIXW[b][1]}이${hot ? "지만" : "고,"} 세계 긴장도는 ${{ "낮음": "낮아요", "보통": "보통이에요", "주의": "주의할 수준이에요", "높음": "높아요", "매우 높음": "매우 높아요" }[gprW(gp)]}.</span>`); }
    return out.join(" ");
  }
  /* 주의 관찰에 든 실제 이유 — 분류 규칙(주가 흐름 상위 1/4이면서 실물경제 순위값(econ_score) 40 이하 또는 옵션 변동성 위험 상위 20%)을 그 테마 값으로 되짚는다. 하락 예측이 아니다 */
  const hotWhy = rows => { const e = rows.filter(r => ok(r.econ_score) && r.econ_score <= 40).length;
    return "주가 흐름은 강한데 " + (!rows.length || (e && e < rows.length) ? "실물경제 지표가 약하거나 옵션 변동성이 커요" : e ? "실물경제 지표가 약해요" : "옵션 변동성이 커요"); };
  /* 상태 배지 — 누르면 지금 그렇게 판정된 이유를 말풍선으로(hint-ui.js). 모양은 그대로다 */
  const bb = (k, id) => (window.BB ? ` data-bb="${k}"${id ? ` data-bbk="${id}"` : ""} role="button" tabindex="0"` : "");
  if (window.BB) {
    const E_ = () => window.__LANG === "en", nm = r => esc(E_() && window.__i18n ? window.__i18n.tr(r.name) : r.name), KN = { tech: ["기술", "technical"], opt: ["옵션", "options"], econ: ["실물경제", "real economy"], liq: ["유동성", "liquidity"], ai: ["AI", "AI"] };
    window.BB.reg.good = () => { const R = ((((S.data.dash || {}).heat || {}).us || {}).rows) || [], k = R.some(r => r.strong >= 3) ? 3 : 2, L = R.filter(r => r.strong >= k).slice(0, 2); if (!L.length) return null;
      const w = r => Object.keys(KN).filter(q => r.cells[q] && r.cells[q].r && r.cells[q].c === "s").map(q => KN[q][E_() ? 1 : 0]).join("·");
      return [E_() ? "Positive watch" : "긍정적 관찰", L.map(r => E_() ? `${nm(r)}: ${w(r)} in the top 25%.` : `${nm(r)} — ${w(r)} 순위가 상위 25%예요.`).join("<br>"), E_() ? `At least ${k} of 5 rankings in the top 25%. Not a buy signal` : `다섯 순위 중 ${k}개 이상이 상위 25%일 때예요 · 매수 신호가 아니에요`]; };
    window.BB.reg.hot = () => { const L = cxRows(lite("cx"), "hot").slice(0, 2); if (!L.length) return null;
      return [E_() ? "Caution watch" : "주의 관찰", L.map(r => { const e = ok(r.econ_score) && r.econ_score <= 40; return E_() ? `${nm(r)}: strong price trend, but ${e ? "weak real-economy data" : "large option volatility"}.` : `${nm(r)} — 주가 흐름은 강한데 ${e ? "실물경제 지표가 약해요" : "옵션 변동성이 커요"}.`; }).join("<br>"), E_() ? "Not a forecast of a fall" : "하락 예측이 아니에요"]; };
  }
  function oeObs(D) {
    const R = (((D.heat || {}).us || {}).rows) || [], k = R.some(r => r.strong >= 3) ? 3 : 2, good = R.filter(r => r.strong >= k);
    const cx = lite("cx"), hot = cxRows(cx, "hot");
    const box = (cls, h, rows, why) => `<div class="oe-ob ${cls}"><span class="h"${rows.length ? bb(cls === "p" ? "good" : "hot") : ""}>${h}</span>${rows.length ? rows.slice(0, 2).map(r => `<b>${esc(r.name)}</b>`).join("") : `<b class="none">지금은 없어요</b>`}<small>${why}${rows.length > 2 ? ` · 외 ${rows.length - 2}개` : ""}</small></div>`;
    return `<div class="oe-obs">${box("p", "긍정적 관찰", good, `다섯 지표 중 ${k}개 이상이 상위 25%`)}${box("c", "주의 관찰", hot, hotWhy(hot))}</div>`;
  }
  function oeNewsTop(N) {
    const li = (r, i) => `<li><i>${i + 1}</i><a href="${/^https?:/.test(r.url) ? esc(r.url) : "#"}" target="_blank" rel="noopener noreferrer" title="${esc(`대표 기사: ${r.title} · 기사 ${r.n}건(평소 ${Math.round(r.usual)}건)`)}">${esc(window.__LANG === "en" ? r.title : r.name)}</a><span class="num">평소의 ${r.x.toFixed(1)}배</span></li>`;
    const grp = (h, a) => `<div class="oe-ng"><h4>${h}</h4>${(a || []).length ? `<ol>${a.map(li).join("")}</ol>` : `<p>평소보다 크게 늘어난 뉴스가 없어요</p>`}</div>`;
    const s = N && N.spread, p = v => `${v > 0 ? "+" : v < 0 ? "−" : ""}${Math.abs(v).toFixed(1)}%`;
    return `<div class="oe-n2">${grp("세계", N.news.g)}${grp("미국 증시", N.news.m)}</div>
      <p class="oe-t"><span>배수는 기사 수가 늘어난 정도이고 주가가 아니에요(${esc(md(N.news.date))} · 뉴스 GDELT).</span>${s ? ` <span>미국 업종은 11개 중 ${s.sectors_up}개가 올랐고 1위는</span> <b>${esc((window.__LANG === "en" && s.best[2]) || s.best[0])}</b><span>(${p(s.best[1])})예요.</span> <span>종목은 ${Math.round(s.up)}%가 올랐고 ${Math.round(s.beat)}%가 S&amp;P500을 이겼어요(${esc(md(s.date))}).</span>` : ""}${N.px ? ` <span>20거래일 변화: ${N.px.rows.map(r => `${esc(r[0])} ${p(r[1])}`).join(" · ")}.</span>` : ""}</p>`;
  }
  function oeNews(D) {
    const N = need("bn"), m = D.market || {}, news = !N ? wait("bn") : oeNewsTop(N);
    const tl = need("tl"), sc = tl && tl.screen, pr = tl ? preRev() : [];
    const rev = !tl ? wait("tl") : `<p>${pr.length ? `${jo(bn(pr), "은", "는")} 실물경제가 하위권인데 최근 20일 주가는 올랐고, 과거에 주가가 먼저 움직인 테마예요. 악재가 먼저 반영됐을 가능성을 볼 후보예요(참고).` : "실물경제가 하위권인데 주가가 먼저 버티는 테마가 지금은 없어요."}${sc ? ` <span>다만 미리 정한 조합 ${Object.keys(sc.combos || {}).length}개 중 검증을 통과한 것은 ${(sc.passed || []).length}개예요.</span>` : ""} <button type="button" class="ec-link" data-ec="go:a9">발굴 목록 보기</button></p>`;
    return `<div class="oe-bk"><h4 class="oe-h4">뉴스 보도량 TOP3</h4>${safe(() => news)}<h4 class="oe-h4">악재 선반영 여부</h4>${safe(() => rev)}
      <h4 class="oe-h4">브리핑 근거</h4>${(m.say || []).map(s => `<p>${plain(s)}</p>`).join("")}<p class="oe-t">제목은 '실물경제' 판정과 '나스닥 운영 국면' 두 가지를 그대로 옮긴 말이에요. 예측이 아니에요.</p></div>`;
  }
  function oeBrief(D) {
    const m = D.market || {}, R = m.regime || {}, a = OE_E[(m.econ || {}).label], b = OE_R[R.level], hl = a != null && b != null ? OE_HL[a][b] : null;
    return `<section class="oe-s oe-brief" aria-label="오늘의 시장 브리핑"><div class="oe-k"><span>오늘의 시장 브리핑</span><span class="oe-rg ${b === 1 ? "p" : b === -1 ? "c" : ""}"${R.ko ? bb("regime") : ""}>${window.BB && R.ko ? esc(R.ko) : T("mregime", R.ko || "—")}</span></div>
      <h3 class="oe-hl">${hl ? `<span>${hl[0]}</span> <span>${hl[1]}</span>` : plain((m.say || [])[0] || "요약 자료를 기다리고 있어요.")}</h3><p class="oe-p">${oeSay(m)}</p>
      ${safe(() => oeObs(D))}${fold("oeNews", "뉴스 TOP3와 악재 선반영", "", () => oeNews(D))}</section>`;
  }

  /* ── D. 시장 건전성 ── */
  /* 지표 값의 실제 날짜 — 들어왔어야 할 미국 거래일이 지났으면 '미갱신'(판단은 hint-ui.js BB.late) */
  const lateD = (d, k) => !!(d && window.BB && window.BB.late && window.BB.late(d, k)), LQ = () => KE("미갱신", "Delayed");
  const asof = (d, k, w) => { const q = lateD(d, k); return d ? `<em class="dt${q ? " q" : ""}" data-noi18n>${q ? LQ() + " " : ""}${esc(w || md(d))}</em>` : ""; };
  /* 실물경제는 월간 통계라 '모은 날'이 아니라 통계가 가리키는 달을 적는다(econ-dash.py econ.obs) */
  const MON = "Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec".split(" ");
  const obsM = E => { const [a, b] = ((E || {}).obs || []).map(x => +String(x).slice(5, 7)); return b ? KE(`${a === b ? "" : a + "~"}${b}월 통계`, `${a === b ? "" : MON[a - 1] + "–"}${MON[b - 1]} data`) : (E || {}).updated ? KE(`${md(E.updated)} 수집`, `collected ${md(E.updated)}`) : ""; };
  const oeBar = (p, cls) => { if (!ok(p)) return ""; const x = Math.max(0, Math.min(100, p)); return `<u></u><i class="${cls}" style="width:${x}%"></i><i class="d ${cls}" style="left:${x}%"></i>`; };
  function oeHealth(D) {
    const m = D.market || {}, L = m.liq || {}, O = m.opt || {}, E = m.econ || {}, G = m.geo || {}, R = m.regime || {}, spy = O.spy || {}, vp = spy.vix_pctl, gp = G.pctl10y, ch = L.chg || {}, pro = PRO();
    const n = (rx) => { const x = String(E.text || "").match(rx); return x ? +x[1] : null; }, up = n(/가속\s*(\d+)/), dn = n(/둔화\s*(\d+)/);
    const cell = (k, v, bar, st, cls, note, w, d, kd, dw) => `<div class="oe-c"><div class="kh"><span class="k">${k}</span>${asof(d, kd, dw)}</div><div class="v"${w && !st ? bb(w) : ""}>${v}</div>${bar ? `<div class="oe-bw">${bar}</div>` : ""}<div class="s"><b class="${cls}"${w && st ? bb(w) : ""}>${st}</b>${note ? ` <span>${note}</span>` : ""}</div></div>`;
    const lw = REGKO[String(L.now)] || "—", vb = vixB(vp);
    const ek = envK(), ec4 = ek ? envN(ek) : null;
    const split = ec4 ? envBar(ec4) : ok(up) && ok(dn) && up + dn ? `<div class="oe-sp" role="img" aria-label="가속 ${up}개, 둔화 ${dn}개"><i class="p" style="flex:${up}"></i><i class="c" style="flex:${dn}"></i></div>` : "";
    const row = (k, v) => `<dt>${k}</dt><dd>${v}</dd>`;
    const drv = (L.drivers || []).filter(x => x.full).slice(0, 2).map(x => esc(x.full)).join("<br>");
    const more = () => `<dl class="oe-dl">
      ${row("시장 수급 환경", `<b>${esc(R.ko || "—")}</b> ${esc(R.detail || "")}<br>나스닥(QQQ) 20일 ${sg(R.ret20, 1, "%")}${ok(spy.pcr_oi) ? ` · ${T("pcr", "PCR(OI)")} ${spy.pcr_oi.toFixed(2)}` : ""}<br>${T("optflow", "옵션")} 수급 ${plain((O.flow || {}).label || "—")} · ${esc(md(O.session || R.date))} 마감 · 딜러 포지션은 가정`
        + (pro && m.regime_lab && ok(m.regime_lab.cmp) ? `<br><span title="추세·변동성·시장 폭·신용·유동성·실물·옵션 7묶음 평균(표준점수). 운영 국면에는 넣지 않았어요(2026-12-16 연구).">연구용 종합 점수 ${sn(m.regime_lab.cmp, 2)} · 운영 미반영</span>` : ""))}
      ${row("VIX", `최근 1년 중 ${ok(vp) ? Math.round(vp) : "—"}백분위 · ${plain((O.vol || {}).text || "")}<br><span class="ec-mut">VIX는 S&amp;P500 옵션으로 잰 예상 흔들림이에요. 7가지 지표를 합친 CNN 공포·탐욕 지수와는 다른 값이라 서로 다르게 나올 수 있어요.</span>`)}
      ${row("공포·탐욕", "비트코인·CNN·나스닥은 낮을수록 공포, 세계 긴장도는 높을수록 긴장이에요. 지수마다 만드는 법이 달라 숫자끼리 비교하지 않아요.")}
      ${row("지정학 위험", `${T("gpr", "GPR")} 30일 평균 ${fx(G.ma30, 0)} · 10년 중 ${fx(gp, 0)}백분위${ok(G.riskoff_share) ? `<br>${T("safe", "안전자산")} 중 S&amp;P500보다 강한 비율 ${Math.round(G.riskoff_share)}%` : ""}`)}
      ${row("순유동성", `${esc(L.word || "—")}${L.since ? ` · ${esc(md(L.since))}부터` : ""}<br><span class="oe-chs">${["1", "5", "20", "60"].map(h => `<span>${h}일 ${sUsd(ch[h])}</span>`).join("")}</span>${drv ? `<br>주요 원인 ${drv}` : ""}<br><span class="ec-mut">기준 ${esc(md(L.asof))} · 연준 총자산 − 재무부 계좌 − 역레포 · 과거 변화(예측 아님)</span>`)}
      ${row("실물경제", `${plain(E.text || "")}<br>강세 ${esc((E.strong || []).join(", ") || "—")}<br>가속 ${esc((E.accel || []).join(", ") || "—")}<br><span class="ec-mut">갱신 ${esc(md(E.updated))} · 지표마다 발표가 몇 주~두 달 늦어요</span>`)}</dl>`;
    return `<section class="oe-s oe-health" aria-label="시장 건전성"><h3 class="oe-h">시장 건전성</h3>${window.__FG ? window.__FG.card(ok(gp) && G.last ? { p: Math.round(gp), date: G.last } : null) : ""}<div class="oe-g">
      ${cell(`시장 변동성 ${T("vix", "VIX")}`, ok(spy.vix) ? `<span class="num">${spy.vix.toFixed(1)}</span>` : plain((O.vol || {}).label || "—"), oeBar(vp, vb === 2 ? "c" : "p"), vb < 0 ? "" : `${VIXW[vb][0]}${window.__LANG === "en" ? "" : ` <small>(${VIXW[vb][1]})</small>`}`, vb === 2 ? "c" : vb === 0 ? "p" : "", `${ok(vp) ? `최근 1년 중 ${Math.round(vp)}백분위` : ""}`, ok(vp) ? "vix" : "", (O.vol || {}).asof || O.session)}
      ${cell(`세계 긴장도${window.__TN ? window.__TN(ok(gp) ? gp : null, G.last) : ""}`, ok(gp) ? `<span class="num">${Math.round(gp)}</span><small>/ 100</small>` : "—", oeBar(gp, gp >= 60 ? "c" : "p"), gprW(gp), gp >= 60 ? "c" : gp < 20 ? "p" : "", "10년 백분위", ok(gp) ? "gpr" : "", G.last, "geo")}
      ${cell(T("liq", "순유동성"), `<span class="w">${lw}</span>`, "", esc(L.word || "—"), L.now === 1 ? "p" : L.now === -1 ? "c" : "", ok(ch["20"]) ? `20일 ${sUsd(ch["20"])}` : "", L.word ? "liq" : "", L.asof)}
      ${cell(T("econind", "실물경제"), `<span class="w"${E.label ? bb("econ") : ""}>${plain(E.label || "—")}</span>`, split, ec4 ? ec4.map(x => `${x[0]} ${x[2].length}`).join(" · ") : ok(up) && ok(dn) ? `가속 ${up} · 둔화 ${dn}` : esc(E.text || ""), "", "", "", E.updated, "", obsM(E))}</div>
      <p class="oe-env"><span>시장 수급 환경</span> <b${R.ko ? bb("regime") : ""}>${esc(R.ko || "—")}</b> · 옵션 <span class="oe-bbt"${(O.flow || {}).label ? bb("opt") : ""} data-noi18n>${(O.flow || {}).label ? window.__LANG === "en" && window.__i18n ? esc(window.__i18n.tr(O.flow.label)) : plain(O.flow.label) : "—"}</span></p>
      ${fold("oeMk", "수치 자세히", "", more)}</section>`;
  }

  /* 모델 설명 팝업 — 제목 글자를 누르면 공통 팝업(gloss.js)에 정의·쓰임을 보여 준다(문장은 자료 그대로 · 2026-12-24) */
  const tip = (k, html) => `<button type="button" class="ec-term" data-glp="dk" data-glk="${esc(k)}" aria-haspopup="dialog">${html}</button>`;
  (window.GLP = window.GLP || {}).dk = b => {
    const D = S.data.dash || {}, c = (D.core || []).concat(D.sub || []).find(x => x.id === b.dataset.glk), hd = t => `<div class="gl-h"><b>${esc(t)}</b><button type="button" class="gl-x" aria-label="닫기">×</button></div>`;
    if (!window.GL) return;
    window.GL.open(b, c ? `${hd(c.title)}<p>${esc(c.def)}</p>${c.use ? `<p><b>이럴 때 봐요</b><br>${esc(c.use)}</p>` : ""}${c.obs ? `<p class="gl-mut">${esc(c.val_note || "예측력 미확인")}</p>` : ""}<p class="gl-mut">점수는 확률이 아니에요</p>`
      : `${hd("탐색 단계 모델")}<p>미리 정한 기준을 넘지 못했거나 독립 시험을 하지 않았어요</p>`, "모델 설명");
  };

  /* ── 핵심 예측 순위(보조 순위도 같은 틀) — 순위·픽·검증 숫자는 자료 그대로 ── */
  function dkCard(c, pro) {
    if (!c) return "";
    const rows = c.rows || [], id = "dk-" + c.id, all = Math.min(rows.length, 10), n = S.more[id] ? all : Math.min(5, all);
    const obs = !!c.obs, w = obs ? (c.prev_w || "직전") : "지난주";
    const hz = ok(c.h) ? `앞으로 ${c.h}거래일(${hzKo(c.h)}) 기준` : "지금 상태 관찰(예측 기간 없음)";
    const st = obs ? `<span class="oe-b"${bb("ob")}>관찰 순위 · 예측력 미검증</span>` : c.adopted ? `<span class="oe-b ok"${bb("ok", c.id)}>검증 통과</span>` : `<span class="oe-b"${bb("no", c.id)}>미채택 · 예측 확정 아님</span>`;
    const wk = /^(liquidity-research|lead-intersect)/.test(c.src || ""), A = window.BB && window.BB.ai ? window.BB.ai(c) : { k: "기준 미충족", e: "Bar not met" };   // 매주 마지막 거래일에 계산하는 모델
    const ab = !obs && c.abstain && c.adopted ? `<span class="oe-ab"${bb("wait")} data-noi18n>${KE(A.k, A.e)}</span>${c.id === "c3" && window.WR ? ` <button type="button" class="oe-fq" data-glp="freq" data-noi18n>${window.__LANG === "en" ? "Signal frequency" : "신호 빈도"}</button>` : ""}`
      : !obs && c.abstain ? `<span class="oe-ab" title="이 모형의 관망 규칙: 1위 점수가 문턱 아래면 그 주는 고르지 않는다">관망 — 이번 주 실제 픽 없음</span>` : !obs && c.picks ? `<span class="oe-ab on">이번 주 실제 픽 ${c.picks}개</span>` : "";
    const s = c.ind || c.wf;
    const stat = !s ? "" : `<dl class="oe-v3"><div><dt>적중</dt><dd class="num">${pctS(s.win)}</dd></div><div><dt>${T("base", "기준선")}</dt><dd class="num">${pctS(s.base)}</dd></div><div><dt>표본</dt><dd class="num" title="표본 등급(방법론 §5-1): 50+ 사용 가능 · 30~50 방향만 · 15~30 참고 · 15 미만 신뢰 불가">${s.n}<small>${esc(s.grade || "")}</small></dd></div></dl>`;
    const go = DKGO[c.id] ? `<button type="button" class="ec-link" data-ec="go:${DKGO[c.id][0]}">${esc(DKGO[c.id][1])} ›</button>` : "";
    const ths = rows.filter(r => r.th);                                                                // 테마별 성적도 검증 결과라 같이 접어 둔다(2026-12-24 사용자 요청)
    const valid = () => `<div class="oe-val"><p><span class="ec-mut">${s ? esc(s.lab) : "자료 없음"} · 모형 전체 · 픽 기준</span></p>${stat}${c.id === "c3" && window.WR ? safe(() => window.WR.trust(c, () => late(rerender))) : ""}
        ${pro ? `<p>${dkStat(c.ind, pro)}<br>${dkStat(c.wf, pro)}${c.ref ? `<br>${dkStat(c.ref, pro)}` : ""}</p>` : ""}
        ${!c.adopted && (c.why_not || []).length ? `<p class="ec-mut">미채택 이유: ${(c.why_not || []).slice(0, pro ? 4 : 1).map(plain).join(" · ")}</p>` : ""}
        ${!c.adopted && !(c.why_not || []).length && !c.champion && c.src.indexOf("lead-intersect") === 0 ? `<p class="ec-mut">워크포워드는 넘었지만 독립 시험은 1등 조합만 해서 위 독립 숫자는 참고예요.</p>` : ""}
        ${ths.length ? `<p>테마만 따로 잰 성적</p><ul class="oe-th">${ths.map(r => `<li><span>${esc(r.name)}</span> ${th(r)}</li>`).join("")}</ul>` : ""}<p class="oe-use">점수는 확률이 아니에요${go ? " · " + go : ""}</p></div>`;
    const why = r => (r.why || []).slice(0, 1).map(plain).join("") || (r.acc ? esc(r.acc) : "");
    const th = r => r.th ? `<span title="이 테마만 따로 잰 과거 성적(테마별) — 모형 전체 숫자와 다름">테마별 ${pctS(r.th.win)}·n${r.th.n}${r.th.n < 30 ? `(${esc(r.th.grade)})` : ""}</span>` : "";
    const val = r => obs && ok(r.v) ? `<span class="num">${c.unit === "점" ? fx(r.v, c.id === "s2" ? 2 : 0) + "점" : sn(r.v, 2)}</span>` : "";
    const pick = r => r.pick ? `<span class="oe-pk" title="모형 규칙대로 이번 주 실제로 고른 테마">★ 픽</span>` : "";
    const list = !rows.length ? `<div class="ec-note">${c.status && c.status !== "ok" ? esc(c.status) : "지금 조건을 만족하는 테마가 없어요 — 그래서 순위도 없어요."}</div>`
      : `<ol class="oe-l">${rows.slice(0, n).map(r => `<li><b class="r num">${r.rank}</b><div class="n"><span class="nm">${esc(r.name)}</span>${tlI(r)}${pick(r)}</div>${chg(r.prev, r.rank, w, c.prev_cut)}
          <div class="y">${(r.reps || []).length ? `<span class="tk">${reps(r.reps).replace(/^<span class="ec-rep">|<\/span>$/g, "")}</span>` : ""}${[why(r), pro && !obs ? (r.risk || []).map(x => "<i>위험</i> " + plain(x)).join("") : "", val(r)].filter(Boolean).map(x => `<span>${x}</span>`).join(" · ")}</div></li>`).join("")}</ol>`;
    return `<article class="oe-card${c.adopted ? " ok" : ""}" id="${esc(id)}"><div class="oe-ct"><h4>${tip(c.id, esc(c.title))}</h4>${st}</div>
      <p class="oe-meta">${hz} · 기준 ${esc(md(c.asof))}${lateD(c.asof, wk ? "week" : "") ? ` <span data-noi18n>· ${LQ()}</span>` : ""}${ab ? `${!obs && c.adopted && c.abstain ? "<br>" : " · "}${ab}` : ""}${pro ? `<br>${esc(c.src)}${c.model ? " · " + esc(c.model) : ""}` : ""}</p>
      ${list}${all > 5 ? `<button type="button" class="oe-more" data-ec="more:${esc(id)}">${S.more[id] ? "TOP5만 보기" : `TOP${all} 모두 보기`}</button>` : ""}
      ${obs ? (go ? `<p class="oe-use">${go}</p>` : "") : fold("dkv-" + c.id, "과거 검증 결과", "", valid)}</article>`;
  }
  function oeCore(D) {
    const pro = PRO(), C = D.core || [];
    /* 순서 — 미리 정한 기준을 통과한(adopted) 모델이 먼저, 나머지는 자료 순서 그대로. 적중률로 줄 세우지 않는다(모델마다 검증 기간이 다르다). */
    const cards = L => `<div class="oe-cards${L.length === 3 ? " tri" : ""}">${L.map(c => safe(() => dkCard(c, pro))).join("")}</div>`;
    const A = C.filter(c => c.adopted), B = C.filter(c => !c.adopted);
    const body = (A.length ? `<p class="oe-gh"><b>검증을 통과한 모델 ${A.length}개</b></p>${cards(A)}` : "")
      + (B.length ? `<p class="oe-gh"><b>${tip("grp", `탐색 단계 모델 ${B.length}개`)}</b></p>${cards(B)}` : "");
    return `<section class="oe-s oe-core" id="ecDash" aria-label="핵심 예측 순위"><h3 class="oe-h">핵심 예측 순위<small>연구 모델 ${C.length}개 · 순위 변화는 지난주 대비</small></h3>${body}</section>`;
  }
  /* 연구 모델 전체 성적 비교 — 맨 아래에 작게(2026-12-24 사용자 요청) */
  function oeModels() {
    return `<div class="oe-mini">${menu("aM", "", "연구 모델 전체 성적 비교", S.data.mdl ? `연구 모델 ${(S.data.mdl.models || []).length}개 · 승률·초과·표본으로 정렬` : "독립 검증 먼저 · 모델마다 기간과 기준이 달라요", () => need("mdl") ? modelTable(S.data.mdl) : wait("mdl"))}</div>`;
  }

  /* ── E. 테마 종합 순위(히트맵) — 순위·정렬 기준은 그대로, 색만 순위 구간으로 ── */
  const HMC = { s: "상위 25%", g: "25~50%", m: "50~75%", w: "하위 25%" };
  function heatBlock(D, pro) {
    const H = (D && D.heat) || {}, mk = S.mk === "kr" ? "kr" : "us", M = H[mk] || {}, cols = H.cols || [];
    const mkSeg = `<div class="oe-seg sm" role="group" aria-label="시장">${btn("mk:us", "미장", mk === "us")}${btn("mk:kr", "국장", mk === "kr")}</div>`;
    if (!(M.rows || []).length) return `<div class="oe-hb">${mkSeg}</div><div class="ec-note">종합 히트맵 자료가 아직 없어요 — 다음 갱신 때 채워져요.</div>`;
    const k = cols.some(c => c.k === S.hs) ? S.hs : "focus";
    const rv = c => !c ? 1e6 : c.r ? c.r : 1e5;   // 순위 → 10위 밖 → 자료 없음 순
    const rows = M.rows.slice().sort((a, b) => k === "focus" ? a.focus - b.focus : (rv(a.cells[k]) - rv(b.cells[k])) || (a.focus - b.focus));
    const all = rows.length, n = S.more.heat ? all : Math.min(10, all), SH = window.__LANG === "en" ? { "기술": "Tech", "옵션": "Opt", "실물경제": "Econ", "유동성": "Liq", "AI 종합": "AI" } : { "실물경제": "경제", "AI 종합": "AI" };   // 좁은 휴대폰 칸용 짧은 이름
    const cell = (x, c, j, lab) => {
      if (!c) return `<td class="z" title="${esc(lab)}: 자료 없음 — 이 테마는 이 지표를 계산할 자료가 없어요">—</td>`;
      const pv = x.prev ? x.prev[j] : null;
      if (!c.r) return `<td class="o" title="${esc(lab)}: 10위 밖 — 순위 대상이지만 TOP10에 없어요(이 지표는 TOP10만 공개)"><span>밖</span></td>`;
      const d = pv > 0 ? pv - c.r : null, nw = pv === 0;
      return `<td class="${c.r <= 3 ? "t" : c.r <= 10 ? "g" : "o"}${c.c === "s" ? " q" : ""}" title="${esc(lab)} ${c.r}위 / ${c.n} · ${HMC[c.c] || ""}${pv > 0 ? ` · 직전 ${pv}위` : nw ? " · 직전 10위 밖" : ""}"><span class="num">${c.r}${pro ? `<small>/${c.n}</small>` : ""}${d ? `<i>${d > 0 ? "▲" : "▼"}${Math.abs(d)}</i>` : nw ? `<i>새</i>` : ""}</span></td>`;
    };
    const th = (kk, lab, tip, cls) => `<th scope="col"${cls ? ` class="${cls}"` : ""}${k === kk ? ' aria-sort="ascending"' : ""}><button type="button" class="${k === kk ? "on" : ""}" data-ec="hs:${kk}" title="${esc(tip || lab + " 순위 순으로 정렬")}">${lab}</button></th>`;
    const nm = x => `<button type="button" class="oe-nm" data-glp="tl" data-glk="${esc(x.key)}" data-tln="${esc(x.name)}" title="선행지표 특성 — 이 테마는 주가·실물경제·유동성·옵션 중 무엇이 먼저 움직였나">${esc(x.name)}</button>`;
    return `<div class="oe-hb">${mkSeg}<span class="oe-d">${n >= all && all > 10 ? `전체 ${all}개` : `TOP${n}`}</span></div>
      <div class="oe-sc"><table class="oe-ht"><thead><tr>${th("focus", "테마", "주요 관심 테마 순(선정 기준은 '표 읽는 법')", "l")}${cols.map(c => th(c.k, esc(SH[c.lab] || c.lab), `${c.lab} 순위 순으로 정렬`)).join("")}</tr></thead><tbody>
      ${rows.slice(0, n).map(x => `<tr><th scope="row" class="l"><i class="num" title="관심 순서">${x.focus}</i><div>${nm(x)}${pro ? reps(x.reps) : ""}</div></th>${cols.map((c, j) => cell(x, x.cells[c.k], j, c.lab)).join("")}</tr>`).join("")}</tbody></table></div>
      ${all > 10 ? `<button type="button" class="oe-more" data-ec="more:heat">${S.more.heat ? "TOP10만 보기" : `전체 ${all}개 테마 보기`}</button>` : ""}`;
  }
  function oeHeat(D) {
    const H = D.heat || {}, mk = S.mk === "kr" ? "kr" : "us", M = H[mk] || {}, MV = (D.market || {}).movers || {}, mv = (MV.up || []).concat(MV.down || []), t = mv[0];
    const go = x => OE_SUB[x.cid] ? `go:${OE_SUB[x.cid]}` : PRO() && DKGO[x.cid] ? `go:${DKGO[x.cid][0]}` : `dk:${x.cid}`;
    const mvs = () => mv.length ? `<ul class="oe-mv">${mv.map(x => `<li><b>${esc(x.name)}</b>${chg(x.prev, x.rank, x.w)}<button type="button" class="ec-link" data-ec="${esc(go(x))}" title="${esc(x.card)} 순위로 이동">${esc(x.card)}</button></li>`).join("")}</ul><p class="oe-t">핵심·보조 순위 안 직전 기록과 비교한 과거 변화예요. 앞으로의 예측이 아니에요.</p>` : `<p>핵심·보조 순위에 직전 대비 변화가 없어요</p>`;
    const read = () => `<div class="oe-bk">${(M.say || []).map(s => `<p>${plain(s)}</p>`).join("")}
      <p class="oe-t">${esc(String(H.rule || "").replace("'진한 초록'(그 지표 안 상위 25%) 칸", "'굵은 숫자'(그 지표 안 상위 25%) 칸"))} 숫자는 그 지표 안 순위(전문가 보기에서 '/전체 수')이고, 제목을 누르면 그 지표 순으로 정렬해요. 기술·옵션·실물경제는 전체 순위, 유동성·AI 종합은 TOP10만 공개돼 나머지는 '밖'으로 적었어요${mk === "kr" ? " · 국장은 옵션·실물경제 자료가 아직 없어요" : ""}.</p></div>`;
    return `<section class="oe-s oe-heat" aria-label="테마 종합 순위"><h3 class="oe-h">테마 종합 순위</h3><div class="oe-h2"><div>${safe(() => heatBlock(D, PRO()))}</div><div>
      <p class="oe-lg"><span class="t">1~3위</span><span class="g">4~10위</span><span class="o">11위부터</span><span class="z">— 자료 없음</span></p><p class="oe-t">굵은 숫자는 그 지표 안 상위 25%예요. 기준 ${esc(md((M.asof || {}).cross))}${(M.asof || {}).live ? ` · 유동성·AI ${esc(md(M.asof.live))}` : ""}${M.prev_date ? ` · ▲▼는 ${esc(md(M.prev_date))} 대비` : ""}</p>
      ${fold("oeMv", "주요 순위 변화", t ? `${esc(t.name)} ${t.prev}→${t.rank}위${mv.length > 1 ? ` · 외 ${mv.length - 1}개` : ""}` : "", mvs)}${fold("oeRd", "표 읽는 법과 해석", "", read)}</div></div></section>`;
  }

  /* ── F. 상세 분석 — 기존 칸을 세 묶음에 그대로 담는다(펼칠 때만 자료를 받는 규칙 유지) ── */
  const OE_IC = { o1: '<path d="M3 17l5-6 4 3 8-9"/><path d="M15 5h5v5"/>', o2: '<circle cx="11" cy="11" r="6.5"/><path d="M16 16l5 5"/>', o3: '<path d="M4 20V11M10 20V5M16 20v-7M21 20H3"/>', aM: '<path d="M4 6h16M4 12h10M4 18h6"/>' };
  function menu(id, tag, title, subt, inner) {
    const open = !!S.open[id];
    return `<details class="oe-m" data-ecd="${id}" id="ec-${id}"${open ? " open" : ""}><summary><svg viewBox="0 0 24 24" aria-hidden="true">${OE_IC[id] || ""}</svg><span><b>${esc(title)}</b><small>${subt || ""}</small></span>${tag ? `<em>${esc(tag)}</em>` : ""}</summary>${open ? `<div class="ec-body">${safe(inner)}</div>` : ""}</details>`;
  }
  function oeDetail(D, opt, alt, cx) {
    const pro = PRO(), ph = typeof window.opexPhaseInfo === "function" ? window.opexPhaseInfo() : { active: false }, sc = id => { const c = (D.sub || []).find(x => x.id === id); return c ? safe(() => dkCard(c, pro)) : ""; };
    const cards = ids => `<h4 class="oe-h4">보조 순위</h4><div class="oe-cards">${ids.map(sc).join("")}</div><h4 class="oe-h4">상세 자료</h4>`;
    return `<section class="oe-s oe-det" aria-label="상세 분석"><h3 class="oe-h">상세 분석</h3><div class="oe-ms">
      ${menu("o1", ph.active ? "옵션만기일 구간" : "", "옵션 수급 · 감마", "기관 수급과 옵션 포지셔닝", () => cards(["s2"])
        + acc("a3", "", "일일 옵션 상세 추적", opt ? `${optFail(opt) ? `<b class="ec-warn">${optFail(opt)}</b> · ` : ""}기준 ${esc(md(opt.meta && opt.meta.session))} · 미결제약정 ${esc(md(opt.meta && opt.meta.oi_asof))} · 지수 옵션 표·개선/악화/변동성 위험 순위` : "불러오는 중", () => need("opt") ? a3(S.data.opt) : wait("opt"))
        + acc("a2", "", "옵션만기일 직전 주가흐름", esc(ph.label || ""),
            () => typeof window.opexSectionHtml === "function" ? window.opexSectionHtml({ embed: true }) : `<div class="ec-note">옵션만기일 직전 주가흐름을 불러오지 못했어요.</div>`, ph.active))}
      ${menu("o2", "", "선행 발굴 · 악재 선반영", "바닥권 및 선행 신호 탐색", () => acc("a9", "", "경기 바닥·악재 선반영 발굴", S.data.tl ? `기준 ${esc(md((S.data.tl.screen || {}).asof))} · 연구 후보 · 검증 미통과는 참고용 · 주택건설 시차` : "실물경제 하위권에서 주가가 먼저 바닥을 만드는지 · 주택건설 시차 · 펼치면 불러와요", () => need("tl") ? a9(S.data.tl) : wait("tl"))
        + acc("aT", "", "테마별 선행·후행 연구", S.data.tl ? `테마 ${Object.keys(S.data.tl.themes || {}).length}개 · 실물경제·유동성·옵션·금리·신용·지정학 중 무엇이 먼저 움직였나 · 검증 ${Object.values(S.data.tl.themes || {}).filter(t => t.verified).length}개` : "주가·실물경제·유동성·옵션·금리 중 무엇이 먼저 움직였나 · 펼치면 불러와요", () => need("tl") ? tlAcc(S.data.tl) : wait("tl"))
        + acc("a5", "", "교집합 및 과거 검증", cx ? `기준 ${esc(md(cx.asof))} · 기술×옵션×실물경제 교차 · 과거 적중률·통계 검증 · 선행 테마 연구(표본 외)` : "불러오는 중", () => xvAcc(alt)))}
      ${menu("o3", "", "경제지표 · 유동성", "세부 지표와 추세 그래프", () => cards(["s1", "s3", "s4"])
        + (pro ? `<button type="button" class="ep-up" data-ec="go:a4"><b>실물경제 상세 추적</b><span>위쪽 데이터 터미널에서 봐요</span></button>` : acc("a4", "", "실물경제 상세 추적", alt ? `갱신 ${esc(md(alt.meta && alt.meta.updated))} · 무역·위성·물류·소매·채용·산업·지정학` : "불러오는 중", () => need("alt") ? a4(S.data.alt) : wait("alt")))
        + acc("aL", "", "유동성 상세 추적", S.data.lq ? lqSub(S.data.lq) : "TGA·역레포·연준 자산·지준·국채 발행·SOFR·M2 · 재무부·연준·뉴욕 연은 공식 자료 · 펼치면 불러와요", () => need("lq") ? lqBlock(S.data.lq) : wait("lq")))}
      </div></section>`;
  }

  /* ── G. 하단 ── */
  /* ── 결과 교차 비교 — 핵심 예측 순위 TOP5(4개 모델 합집합) × 지금 교차 분석 진단(cross_analysis.json의 checks). 새 점수·새 판정 없음 ── */
  const OX_SH = { "에너지저장장치(ESS)": "ESS", "금(금광주)": "금광주", "은(은광주)": "은광주" };      // 좁은 칸용 짧은 이름(전체 이름은 title)
  const oxNm = n => OX_SH[n] || n;
  const OX = [["lead", "경제 선행"], ["rebound", "반등 진행"], ["flow", "옵션 선행"], ["hot", "주의 관찰"]];
  const OX_T = { lead: "leadfind", flow: "optflow" };                                                // 이미 있는 용어 풀이만 연결(없는 것은 아래 설명 줄로)
  const OX_M = { c3: "AI", c1: "실물", c2: "초기", c4: "다중" };
  function oxData(D, cx) {
    const C = D.core || [], L = C.filter(c => c.adopted).concat(C.filter(c => !c.adopted)), by = {}, out = [];
    L.forEach(c => (c.rows || []).filter(r => r.rank <= 5).forEach(r => { if (!by[r.key]) { by[r.key] = { key: r.key, name: r.name }; out.push(by[r.key]); } }));
    out.forEach(x => { x.m = {}; L.forEach(c => { const r = (c.rows || []).find(q => q.key === x.key); if (r) x.m[c.id] = r.rank; });
      x.r = (cx.rows || []).find(q => q.key === x.key) || {}; const k = x.r.checks || {}; x.d = OX.map((o, i) => k[o[0]] ? i : -1).filter(i => i >= 0); x.weak = !!k.weak; });
    const pos = x => x.d.length ? x.d.reduce((a, b) => a + b, 0) / x.d.length : 9;                    // 줄이 덜 겹치게 같은 진단끼리 모은다(순위 아님)
    return { L, rows: out.map((x, i) => [x, i]).sort((a, b) => pos(a[0]) - pos(b[0]) || a[1] - b[1]).map(a => a[0]) };
  }
  const oxTag = x => x.d.length || x.weak ? x.d.map(i => `<em class="d${i}">${OX[i][1]}</em>`).join("") + (x.weak ? `<em class="dn">동반 약화</em>` : "") : `<em class="dn">해당 없음</em>`;
  function oxFlow(rows) {
    const R = rows.filter(x => x.d.length), none = rows.filter(x => !x.d.length), ds = OX.map((_, i) => i).filter(i => !S.xw || i === 3), h = 40, g = 10;
    if (!R.length) return `<p class="oe-t">지금 네 진단에 해당하는 후보가 없어요.</p>`;
    const H = Math.max(R.length * (h + g) - g, ds.length * 62), step = H / R.length, y = i => step * (i + .5), Y = j => H * (j + .5) / ds.length, hi = S.xh;
    const on = (x, i) => !hi || hi === x.key || hi === "d" + i;
    const ln = R.map((x, a) => x.d.map(i => ds.indexOf(i) < 0 ? "" : `<path class="d${i}${on(x, i) ? "" : " off"}" d="M0 ${y(a).toFixed(1)}C50 ${y(a).toFixed(1)} 50 ${Y(ds.indexOf(i)).toFixed(1)} 100 ${Y(ds.indexOf(i)).toFixed(1)}"/>`).join("")).join("");
    return `<div class="xq-fh"><span>미래 상승 후보</span><span>현재 시장 진단${S.xt ? "" : ` <em>눌러 보기</em>`}</span></div>
      <div class="xq-flow${S.xt ? "" : " tap"}" style="height:${H}px"><div class="xq-a">${R.map((x, a) => `<button type="button" class="xq-n${hi && !(hi === x.key || x.d.some(i => hi === "d" + i)) ? " off" : ""}" style="top:${(y(a) - h / 2).toFixed(1)}px" data-ec="xh:${esc(x.key)}" aria-pressed="${hi === x.key}" title="${esc(x.name)}">${esc(oxNm(x.name))}</button>`).join("")}</div>
      <svg viewBox="0 0 100 ${H}" preserveAspectRatio="none" style="height:${H}px" aria-hidden="true">${ln}</svg>
      <div class="xq-b">${ds.map((i, j) => { const n = R.filter(x => x.d.indexOf(i) >= 0).length; return `<button type="button" class="xq-n d${i}${hi && !(hi === "d" + i || R.some(x => x.key === hi && x.d.indexOf(i) >= 0)) ? " off" : ""}" style="top:${(Y(j) - 26).toFixed(1)}px;--i:${j}" data-ec="xh:d${i}" aria-pressed="${hi === "d" + i}">${OX[i][1]}<small>${n}</small></button>`; }).join("")}</div></div>
      ${none.length && !S.xw ? `<p class="oe-t xq-no"><span>네 진단에 해당 없음 —</span> ${none.map(x => esc(oxNm(x.name))).join(" · ")}</p>` : ""}`;
  }
  function oxTable(rows, L) {
    return `<div class="oe-sc"><table class="xq-tb"><thead><tr><th scope="col" class="l">후보 테마</th>${L.map(c => `<th scope="col" title="${esc(c.title)}">${OX_M[c.id] || esc(c.title)}</th>`).join("")}<th scope="col" class="l">현재 진단</th></tr></thead><tbody>
      ${rows.map(x => `<tr><th scope="row" class="l" title="${esc(x.name)}">${esc(oxNm(x.name))}</th>${L.map(c => `<td class="num${x.m[c.id] <= 3 ? " t" : ""}">${x.m[c.id] ? x.m[c.id] : `<i>–</i>`}</td>`).join("")}<td class="l"><span class="xq-tg">${oxTag(x)}</span></td></tr>`).join("")}</tbody></table></div>
      <p class="oe-t">숫자는 그 모델 안 순위예요. ${L.map(c => `${OX_M[c.id]} = ${esc(c.title)}`).join(" · ")}</p>`;
  }
  function oxBars(rows) {
    const cell = (k, lab, p, v, u, cls) => `<div class="xq-bc"><span class="k">${T(k, lab)}</span>${ok(p) ? `<b class="num">${v}<small>${u}</small></b><div class="xq-tr"><i class="${cls}" style="width:${Math.max(2, Math.round(p * 100))}%"></i></div>` : `<b class="na">자료 없음</b><div class="xq-tr na"></div>`}</div>`;
    return `<div class="xq-vs">${rows.map(x => { const r = x.r, P = r.P || {}; return `<div class="xq-v"><div class="xq-bn"><b title="${esc(x.name)}">${esc(oxNm(x.name))}</b><span class="xq-tg">${oxTag(x)}</span></div>
      <div class="xq-b3">${cell("tech", "주가 흐름", P.t, r.tech, `/${r.tech_n}위`, "b1")}${cell("optflow", "옵션", P.o, r.opt, `/${r.opt_n}위`, "b2")}${cell("econind", "실물경제", ok(r.econ) && r.econ_n > 1 ? 1 - (r.econ - 1) / (r.econ_n - 1) : null, r.econ, `/${r.econ_n}위`, "b0")}</div></div>`; }).join("")}</div>`;
  }
  function oeCross(D) {
    const cx = need("cx"), head = `<h3 class="oe-h">결과 교차 비교</h3><p class="xq-q"><span>미래 상승 후보는</span> <span>지금 어떤 상태일까요?</span></p><p class="oe-p">예측 순위와 현재 시장 진단을 함께 비교해요.</p>`;
    if (!cx) return `<section class="oe-s xq" id="ecCross" aria-label="결과 교차 비교">${head}${wait("cx")}</section>`;
    const X = oxData(D, cx), rows = S.xw ? X.rows.filter(x => x.d.indexOf(3) >= 0) : X.rows, v = S.xv === "tb" ? "tb" : "fl";
    const cnt = i => X.rows.filter(x => x.d.indexOf(i) >= 0).length, mult = X.rows.some(x => x.d.length > 1);
    return `<section class="oe-s xq" id="ecCross" aria-label="결과 교차 비교">${head}
      <dl class="xq-c">${OX.map((o, i) => `<div><dt>${o[1]}</dt><dd class="num${i === 3 && cnt(i) ? " w" : ""}">${cnt(i)}<small>개</small></dd></div>`).join("")}</dl>
      <div class="xq-g"><div class="xq-g1"><div class="xq-bar"><div class="xq-seg" role="group" aria-label="보기">${btn("xv:tb", "비교표", v === "tb")}${btn("xv:fl", "흐름도", v === "fl")}</div>
        <button type="button" class="xq-w" role="checkbox" aria-checked="${!!S.xw}" data-ec="xw:1"><i></i>주의만</button></div>
        ${v === "tb" ? oxTable(rows, X.L) : oxFlow(rows)}</div>
        <dl class="xq-lg">${OX.map((o, i) => `<div><dt class="d${i}">${OX_T[o[0]] ? T(OX_T[o[0]], o[1]) : o[1]}</dt><dd>${esc((XE[o[0]] || ["", ""])[1].replace(/ — .*$/, ""))}</dd></div>`).join("")}</dl></div>
      <p class="oe-t xq-ft"><span>후보는 핵심 예측 순위 4개의 TOP5를 합친 ${X.rows.length}개예요(예측 ${esc(md((D.core[0] || {}).asof))} · 진단 ${esc(md(cx.asof))} 기준 · 미국 테마).</span>${mult ? " <span>한 테마가 두 진단에 함께 들 수 있어요.</span>" : ""} <span>진단은 미리 정한 규칙으로 나눈 관찰이고 상승 확률이 아니에요.</span> <button type="button" class="ec-link" data-ec="go:a5">전체 테마 교차표와 과거 검증 ›</button></p></section>`;
  }
  /* 테마별 투자 시각 — 이미 있는 세 순위(주가 흐름·옵션·실물경제)를 나란히. 처음엔 접어 둔다 */
  function oeView(D) {
    const cx = S.data.cx; if (!cx) return "";
    const X = oxData(D, cx), o = !!S.sub.xqv, n = (cx.rows || [])[0] || {};
    return `<details class="xq-fold" data-ecs="xqv" id="ecView"${o ? " open" : ""}><summary><span><b>테마별 투자 시각</b><span class="s">후보 ${X.rows.length}개를 주가 흐름·옵션·실물경제로 나란히 봐요</span></span></summary>
      ${o ? `<div class="ec-sbody xq-fb"><p class="xq-fp">막대가 길수록 앞선 자리예요.</p>${safe(() => oxBars(X.rows))}<p class="oe-t"><span>주가 흐름은 ${n.tech_n}개, 옵션은 ${n.opt_n}개, 실물경제는 ${n.econ_n}개 테마 가운데 순위예요.</span> <span>세 값을 합친 점수는 만들지 않아요.</span></p></div>` : ""}</details>`;
  }

  function oeFoot(D) {
    const U = ((D && D.market) || {}).updates || [];
    return `<div class="oe-ft"><p class="a">자료 기준일 ${U.map(u => `${esc(u.k)} ${u.k === "실물경제" ? `<span data-noi18n>${esc(obsM(D.market.econ))}</span>` : esc(md(u.d))}${lateD(u.d, /순위/.test(u.k) ? "week" : "") ? ` <span data-noi18n>(${LQ()})</span>` : ""}`).join(" · ")}${D && D.generated_utc ? ` · 요약 생성 ${esc(String(D.generated_utc).replace("T", " ").replace("Z", " UTC"))}` : ""}</p>
      <p>순위 변화는 지난 기록 대비(과거)이고, '앞으로 N거래일'은 그 모형이 보는 기간이에요. 모형 전체 승률과 테마별 승률은 따로 잰 값이에요. 지금 구성 종목으로 과거를 잰 값이라 생존 편향이 있어요.</p>
      <p>관찰·연구 자료(원장 아님) · 사이트 매수/매도 판정·테마 점수·전체순위·과거 승률과 무관 · 상관은 인과가 아닙니다 · 과거 통계는 미래 수익을 보장하지 않습니다 · 미국 거래일마다 미장 마감 뒤 갱신</p></div>`;
  }
  function tab() {
    const opt = lite("opt"), alt = lite("alt"), cx = lite("cx"), D = need("dash");   // 첫 화면 = 요약 두 개(수십 KB) — 큰 파일은 상세 칸을 펼칠 때
    if (!S.mk) S.mk = typeof state !== "undefined" && state && state.market === "kr" ? "kr" : "us";
    return `<section class="section ec oe" id="ecTab">${oeHead(D)}${!D ? (S.st.dash === "err" ? wait("dash") : `<div class="ec-note">시장 브리핑과 핵심 순위를 불러오는 중…</div>`)
      : `${PRO() ? safe(() => oePro(D)) : `<div class="oe-top">${safe(() => oeBrief(D))}${safe(() => oeHealth(D))}</div>${safe(() => oeCore(D))}`}${safe(() => oeHeat(D))}`}${safe(() => oeDetail(D || {}, opt, alt, cx))}${D ? safe(() => oeCross(D)) + safe(() => oeView(D)) + (!PRO() && window.WR ? safe(() => window.WR.section()) : "") + safe(() => oeModels()) : ""}${oeFoot(D)}</section>`;
  }
  /* 테마별 선행·후행 연구 한눈에(2026-12-16 G) — theme-leadlag.json을 그대로 표로(새 계산 없음). 테마 이름 = 선행지표 특성 팝업.
     '일반 특성'(업종 분류 — 일반 지식)과 '검증 통계'(이 사이트 연구 통과)를 칸을 나눠 섞지 않는다. */
  const TLD = ["econ", "liq", "opt", "rate", "credit", "geo"], TLDK = { econ: "실물경제", liq: "유동성", opt: "옵션", rate: "금리", credit: "신용", geo: "지정학" };
  const CATK = { early: "경기 초기 반등형", late: "경기 후반·원자재형", growth: "성장·기술형", defensive: "방어형", rate: "금리 민감형", policy: "정책·수주형", safe: "안전자산형", freight: "운임·물동량형" };
  function tlAcc(A) {
    const mk = S.mk === "kr" ? "kr" : "us", th = A.themes || {}, dk = A.drivers_ko || {};
    const L = Object.entries(th).filter(([, t]) => t.mkt === mk).map(([k, t]) => ({ k, ...t }))
      .sort((a, b) => (b.verified - a.verified) || (a.name || "").localeCompare(b.name || "", "ko"));
    const mkSeg = seg([btn("mk:us", "🇺🇸 미장", mk === "us"), btn("mk:kr", "🇰🇷 국장", mk === "kr")]);
    if (!L.length) return mkSeg + `<div class="ec-note">이 시장의 선행·후행 연구 자료가 없어요.</div>`;
    const ty = t => (t || "자료 없음");
    const grp = (lab, f) => { const x = L.filter(f); return x.length ? `<li><b>${lab}</b> ${x.length}개 — ${x.slice(0, 8).map(t => `<button type="button" class="hm-nm" data-glp="tl" data-glk="${esc(t.k)}" data-tln="${esc(t.name)}">${esc(t.name)}</button>`).join(" · ")}${x.length > 8 ? " …" : ""}</li>` : ""; };
    const any = (t, v) => TLD.some(d => (t.types || {})[d] === v);
    const ez = `<ul class="ec-ul tl-grp">${grp("지표가 주가보다 먼저 움직인 테마", t => any(t, "지표 선행"))}${grp("주가가 실물경제보다 먼저 움직인 테마", t => (t.types || {}).econ === "주가 선행")}
      ${grp("실물경제와 주가가 서로 영향(양방향)", t => (t.types || {}).econ === "양방향")}${grp("옵션(변동성 지수)과 같이 움직임(동행)", t => (t.types || {}).opt === "동행")}
      ${grp("선후가 통계로 확인되지 않음(불명확·자료 없음)", t => !t.verified)}</ul>`;
    const tbl = `<div class="ec-scroll"><table class="ec-tbl ec-tight tl-acc"><thead><tr><th>테마</th><th>일반 특성 <span class="ec-mut">(일반 지식)</span></th>${TLD.map(d => `<th>${esc(TLDK[d])}</th>`).join("")}<th>먼저 움직인 지표 <span class="ec-mut">(검증)</span></th></tr></thead><tbody>
      ${L.map(t => `<tr><td><button type="button" class="hm-nm" data-glp="tl" data-glk="${esc(t.k)}" data-tln="${esc(t.name)}">${esc(t.name)}</button>${t.verified ? ` <span class="ec-tag va">검증</span>` : ""}</td><td class="ec-mut">${esc(CATK[t.cat] || "—")}</td>
        ${TLD.map(d => `<td>${tlType(ty((t.types || {})[d]))}</td>`).join("")}<td>${t.first ? `${esc(dk[t.first.driver] || t.first.driver)} 약 ${t.first.lag_days}거래일 먼저` : `<span class="ec-mut">없음</span>`}</td></tr>`).join("")}</tbody></table></div>`;
    return `${mkSeg}<div class="ec-mut ec-unit">칸 = 그 지표와 테마 주가(시장 대비)의 선후 관계(2012~2019에서 방향을 정하고 2020~에서 확인). <b>주가 선행</b> = 주가가 먼저 · <b>지표 선행</b> = 지표가 먼저 · <b>동행</b> = 같이 · <b>불명확</b> = 통계로 확인 안 됨.
      경기민감 업종(예: 주택건설)은 실물경제가 낮을 때 주가가 먼저 오르는 일이 많아 실물경제 순위가 낮다고 곧 나쁜 신호는 아니에요 — 테마 이름을 누르면 7항목 설명과 그래프가 나와요.</div>
      ${PRO() ? tbl : ez + `<div class="ec-mut ec-unit">전문가 보기로 바꾸면 테마 × 지표 표 전체가 나와요.</div>`}
      <div class="ec-foot">연구 자료(원장 아님) · '일반 특성'은 업종에 대해 흔히 알려진 설명이고 검증 통계가 아니에요 · 지금 구성 종목으로 과거를 잰 값(생존 편향) · 매주 토요일 갱신 · 갱신 ${esc(((A.meta || {}).generated_et) || "—")}</div>`;
  }
  /* 교집합 및 과거 검증 — 예전 ⑤ 교차 분석 · ⑥ 과거 적중률 · ⑧ 선행 테마 연구를 한 아코디언으로(같은 함수 그대로, 순위 반복 없음) */
  function xvAcc(alt) {
    return `<div class="ec-mut ec-unit">위 핵심 순위의 '다중조건 교집합'·'실물경제 강세 + 주가 미반영'은 이 교차 분석을 발전시켜 과거 검증까지 한 버전이에요. 여기 교차 분석의 유형별 목록은 매일 바뀌는 단순 규칙판(검증 전)이에요.</div>
      ${sub("x5", "기술 × 옵션 × 실물경제 교차 분석", "유형별 목록 · 교차 표 · 시각화", () => need("cx") ? a5(S.data.cx) : wait("cx"), true)}
      ${sub("x6", "과거 적중률 및 통계 검증", "예측력 확인 전에는 '미확인'으로 표시", () => need("cx") ? a6(S.data.cx, alt) : wait("cx"), false)}
      ${sub("x7", "선행 테마 연구 — 표본 외 검증", S.data.lr ? a7sub(S.data.lr) : "실물경제·옵션·지정학·기술 · 목표 표본 외 60% · 교집합 v2 · 펼치면 불러와요", () => need("lr") ? a7(S.data.lr) : wait("lr"), false)}`;
  }
  /* 어려운 말 모음 — 누르면 같은 팝업(gloss.js)에 쉬운 설명과 개념 그림이 나온다(2026-12-16 E-1). */
  const termStrip = () => window.GL ? `<div class="ec-terms"><span class="ec-mut">어려운 말 눌러 보기</span>${[["econind", "실물경제 지표"], ["leadfind", "선행 발굴"], ["reverse", "악재 선반영"],
    ["leadlag", "선행·후행"], ["liq", "유동성"], ["optflow", "옵션 수급"], ["gamma", "감마"], ["inter", "교집합"], ["ci", "신뢰구간"], ["mregime", "시장 국면"]]
    .map(([k, l]) => T(k, l)).join("")}</div>` : "";
  /* ── ③ 일일 옵션 수급 추적기 ── */
  const OL = [["strong", "옵션 수급 강세"], ["improve", "개선"], ["worsen", "악화"], ["volrisk", "변동성 위험"], ["flip", "감마 전환 가격 접근"]];
  /* 순위표 맨 위 한 줄 해설(E-5) — 1위·가장 많이 오른/내린 테마 + 1위 테마의 선후 관계(연구)로 읽는 법. 순위 산식과 무관. */
  function rkLine(rows) {
    rows = (rows || []).filter(r => r && r.name);
    if (rows.length < 2) return "";
    const d = rows.filter(r => r.prev != null && ok(r.rank) && ok(+r.prev)).map(r => ({ r, d: +r.prev - r.rank }));
    const up = d.filter(x => x.d > 0).sort((a, b) => b.d - a.d)[0], dn = d.filter(x => x.d < 0).sort((a, b) => a.d - b.d)[0];
    const t = tlOf(rows[0].key), tw = typeWord(t);
    return `<div class="ec-rkb"><span aria-hidden="true">💬</span> 1위 <b>${esc(rows[0].name)}</b>${tw ? `(${tw})` : t && t.econ_type === "불명확" ? "(실물경제와 주가의 선후는 불명확)" : ""}${up ? ` · 가장 많이 오른 <b>${esc(up.r.name)}</b> ▲${up.d}` : ""}${dn ? ` · 가장 많이 내린 <b>${esc(dn.r.name)}</b> ▼${-dn.d}` : ""} <span class="ec-mut">· 순위 해설 · 참고</span></div>`;
  }
  function rankRows(id, L, cols, topN) {
    if (DUP(id)) return dupNote(DUPC[id]);
    if (!L) return NA("순위 산출 불가");
    if (L.status && L.status !== "ok" && !(L.rows || []).length) return `<div class="ec-note">${esc(L.status)} — ${esc(L.note || "")}</div>`;
    const rows = L.rows || [], n = S.more[id] ? Math.min(rows.length, L.top || 10) : Math.min(rows.length, topN || 5);
    return `${rkLine(rows)}<div class="ec-scroll"><table class="ec-tbl"><thead><tr><th>순위</th><th>전일</th>${cols.map(c => `<th>${c[0]}</th>`).join("")}</tr></thead><tbody>
      ${rows.slice(0, n).map(r => `<tr><td class="num"><b>${r.rank}</b></td><td>${mv(r.prev, r.rank)}</td>${cols.map(c => `<td>${c[1](r)}</td>`).join("")}</tr>`).join("")}</tbody></table></div>
      ${moreBtn(id, Math.min(rows.length, L.top || 10), topN || 5)}
      ${S.more[id] && (L.na || []).length ? `<div class="ec-na-list"><b>순위 산출 불가</b>(자료 부족 — 아래로 밀지 않고 따로 표시): ${L.na.map(esc).join(", ")}</div>` : ""}`;
  }
  function a3(o) {
    if (!PRO()) return a3e(o);
    const m = o.meta || {}, q = m.quality || {};
    const L = (o.rank || {})[S.ol];
    const idx = o.index || {};
    const IDX = ["SPY", "QQQ", "IWM", "DIA", "GLD", "SLV", "TLT", "USO"];
    const g = (x, f, d, u) => x && ok(x[f]) ? fx(x[f], d, u) : NA("—");
    return `<div class="ec-meta">기준 거래일 <b>${esc(m.session)}</b> · 미결제약정 기준 <b>${esc(m.oi_asof)}</b> · 수집 ${esc(m.fetched_et || "")} · 근월 만기 ${esc(m.front_exp || "")}
        · 옵션 ${m.n_ok || 0}/${m.n_tickers || 0}종목 · 이력 ${m.history_days || 1}거래일째 ${TAG.nv}
        ${m.intraday ? `<br><b class="ec-warn">⚠ 장중 수집분 — 마감값이 아니에요.</b>` : ""}${m.stale ? `<br><b class="ec-warn">⚠ ${esc(m.stale)}</b>` : ""}</div>
      <div class="ec-h3">지수·안전자산 옵션 ${TAG.ob} ${TAG.es}</div>
      <div class="ec-scroll"><table class="ec-tbl ec-idx"><thead><tr><th>종목</th><th>종가</th><th>${T("pcr", "PCR")}<br>(${T("oi", "OI")})</th><th>${T("pcr", "PCR")}<br>(거래량)</th><th>${T("gamma", "감마")}/거래대금 ${TAG.es}</th>
        <th>${T("flip", "감마 전환가")}<br>거리 ${TAG.es}</th><th>${T("wall", "콜 벽")}<br>거리</th><th>${T("wall", "풋 벽")}<br>거리</th><th>${T("iv", "IV30")}</th><th>IV90</th><th>${T("rv", "RV20")}</th><th>${T("ivrv", "IV−RV")}</th><th>${T("skew", "스큐30")}</th><th title="다음 월물 만기(표 위 '근월 만기')에 몰린 미결제약정 비중 — 당일 만기(0DTE)가 아님">${T("front", "근월물")}<br>비중</th><th>${T("vix", "변동성 지수")}<br>(1년 ${T("pctl", "백분위")})</th></tr></thead><tbody>
      ${IDX.filter(t => idx[t]).map(t => { const x = idx[t];
        return `<tr><td><b>${t}</b></td><td>${g(x, "spot", 2)}</td><td>${g(x, "pcr_oi", 2)}</td><td>${g(x, "pcr_vol", 2)}</td><td>${sn(x.gexA_adv, 1, "%")}</td>
          <td>${ok(x.flipA) ? `${fx(x.flipA, 0)} <span class="ec-mut">(${sn(x.flipA_gap, 1, "%")})</span>` : NA("산출 불가")}</td>
          <td>${ok(x.call_wall) ? `${fx(x.call_wall, 0)} <span class="ec-mut">(${sn(x.call_wall_gap, 1, "%")})</span>` : "—"}</td>
          <td>${ok(x.put_wall) ? `${fx(x.put_wall, 0)} <span class="ec-mut">(${sn(x.put_wall_gap, 1, "%")})</span>` : "—"}</td>
          <td>${g(x, "iv30", 1, "%")}</td><td>${g(x, "iv90", 1, "%")}</td><td>${g(x, "rv20", 1, "%")}</td><td>${sn(x.iv_rv, 1, "%p")}</td><td>${g(x, "skew30", 1, "%p")}</td><td>${g(x, "t0_share", 1, "%")}</td>
          <td>${x.vix_name ? `${esc(x.vix_name)} ${fx(x.vix, 1)} <span class="ec-mut">(${fx(x.vix_pctl, 0)})</span>` : "—"}</td></tr>`; }).join("") || `<tr><td colspan="15">${NA("지수 옵션 자료 없음")}</td></tr>`}
      </tbody></table></div>
      <div class="ec-h3">테마 순위 TOP10 <span class="ec-mut">— ${esc(o.label || "서술형 관찰 순위 — 상승 확률 아님")}</span></div>
      ${seg(OL.map(([k, lab]) => btn("ol:" + k, lab, S.ol === k)))}
      ${L ? `<div class="ec-mut ec-unit">단위: ${esc(L.unit || "")}${L.status && L.status !== "ok" ? ` · ${esc(L.status)}` : ""}</div>` : ""}
      ${rankRows("o-" + S.ol, L, [["테마", r => `${TLN(r)}`], ["값", r => fx(r.val, 2)],
        ["이유", r => (r.why || []).length ? (r.why || []).map(esc).join("<br>") : NA("—")], ["대표 종목", r => reps(r.rep)],
        ["신선도", r => `<span class="ec-mut">${esc(r.fresh || "")}</span>`], ["신뢰도", r => Q(r.q) + ((r.flags || []).length ? `<div class="ec-flag">${r.flags.map(esc).join("<br>")}</div>` : "")]])}
      ${sub("o-all", "테마별 전체 값", `${Object.keys(o.themes || {}).length}개 테마 · 1·5·20거래일 변화`, () => themeOptTable(o))}
      ${sub("o-q", "자료 품질·주의", `계약 ${big(q.contracts)}개 · 호가 중간값 비중 ${ok(q.mid_share) ? Math.round(q.mid_share * 100) + "%" : "—"}`, () => `
        <ul class="ec-ul">
          <li><b>미결제약정(OI) 발표 지연</b>: OCC가 장 마감 뒤 집계해 다음 날 아침 공개 → 이번 OI는 ${esc(m.oi_asof)} 기준(가격·거래량·IV는 ${esc(m.session)}).</li>
          <li><b>장외 호가 공백</b>: 호가가 비면 그 거래일 체결가를 쓴다. 호가 중간값 비중 ${ok(q.mid_share) ? Math.round(q.mid_share * 100) + "%" : "—"}.</li>
          <li><b>오래된 체결</b>(그 거래일 체결 없음 → 제외): ${big(q.stale)}개 · <b>비정상 IV</b>(역산 실패·범위 밖 → 제외): ${big(q.ivbad)}개</li>
          <li><b>그릭스 산출 실패</b>(IV 표면 부족): ${(q.greeks_fail || []).length ? q.greeks_fail.map(esc).join(", ") : "없음"}</li>
          <li><b>빠진 월물 만기</b>: ${Object.keys(q.missing_monthly || {}).length ? Object.entries(q.missing_monthly).map(([t, v]) => `${esc(t)}(${(v || []).map(esc).join(", ")})`).join(" · ") : "없음"}</li>
          <li><b>수집 실패 종목</b>: ${(m.failed || []).length ? m.failed.map(f => `${esc(f[0])}(${esc(f[1])})`).join(" · ") : "없음"}</li>
          <li>만기 선택: ${esc(m.rule || "")} · 무위험 금리 ${ok(m.r_free) ? (m.r_free * 100).toFixed(2) + "%" : "—"}(13주 국채)</li>
        </ul><ul class="ec-ul ec-mut">${(m.notes || []).map(n => `<li>${esc(n)}</li>`).join("")}</ul>`)}`;
  }
  function themeOptTable(o) {
    const th = Object.entries(o.themes || {}).sort((a, b) => (b[1].strong ?? -9) - (a[1].strong ?? -9));
    const ch = (x, h, f, d) => { const v = ((x.chg || {})[h] || {})[f]; return ok(v) ? sn(v, d || 2) : NA("—"); };
    return `<div class="ec-scroll"><table class="ec-tbl"><thead><tr><th>테마</th><th>종목</th><th>PCR(OI)</th><th>PCR(거래량)</th><th>감마/거래대금 ${TAG.es}</th><th>전환가 거리</th>
      <th>IV30</th><th>RV20</th><th>스큐</th><th title="다음 월물 만기에 몰린 미결제약정 비중">근월물</th><th>강세 점수</th><th>1일 Δ</th><th>5일 Δ</th><th>20일 Δ</th><th>OI 1일 Δ</th><th>신뢰도</th></tr></thead><tbody>
      ${th.map(([k, x]) => `<tr><td><b>${esc(x.name)}</b>${tlB(k, x.name)}${reps(x.rep)}</td><td class="num">${x.n}/${x.n_need}</td><td>${fx(x.pcr_oi, 2)}</td><td>${fx(x.pcr_vol, 2)}</td>
        <td>${sn(x.gexA_adv, 1, "%")}</td><td>${sn(x.flip_gap, 1, "%")}</td><td>${fx(x.iv30, 1, "%")}</td><td>${fx(x.rv20, 1, "%")}</td><td>${fx(x.skew30, 1)}</td><td>${fx(x.t0_share, 1, "%")}</td>
        <td>${fx(x.strong, 2)}</td><td>${ch(x, "1", "strong")}</td><td>${ch(x, "5", "strong")}</td><td>${ch(x, "20", "strong")}</td><td>${ch(x, "oi1", "oi", 1)}</td>
        <td>${Q(x.q)}${(x.flags || []).length ? `<div class="ec-flag">${x.flags.map(esc).join("<br>")}</div>` : ""}</td></tr>`).join("")}</tbody></table></div>
      <div class="ec-mut ec-unit">변화(Δ)는 전 거래일 스냅샷 대비. OI 기반 값은 OI 기준일끼리 비교한다(발표 지연 반영). 이력이 쌓이기 전에는 '—'.</div>`;
  }

  /* ── ④ 실물경제 추적기 ── */
  const EL = [["A", "실물경제 강세"], ["B", "성장 가속"], ["C", "둔화"], ["D", "수출·생산 개선"], ["E", "채용·설비투자 개선"], ["F", "수요·판매 개선"]];
  /* 직전 기록보다 '점수에 쓴 지표 수'가 달라진 테마에 붙인다(2026-12-24) — 점수·순위가 경제 변화가 아니라 자료가 끊기거나 돌아온 탓에 움직였을 수 있다.
     값은 수집기가 적은 n_prev(직전 기록의 지표 수)와 n(지금)을 그대로 비교한다. 새 점수·판정 없음. */
  const covNote = r => r && ok(r.n_prev) && ok(r.n) && r.n !== r.n_prev
    ? `<div class="ec-cov" title="직전 기록보다 이 테마 순위에 쓴 지표 수가 달라졌어요. 순위가 움직인 까닭이 경제 변화가 아니라 자료 수집 변화일 수 있어요.">${r.n > r.n_prev ? "자료 복구" : "자료 끊김"} · 지표 ${r.n_prev}→${r.n}개</div>` : "";
  const covLine = M => {
    const a = ((((M || {}).lists || {}).A || {}).rows || []).filter(r => ok(r.n_prev) && ok(r.n) && r.n !== r.n_prev); if (!a.length) return "";
    const f = (rs, w) => rs.length ? `<b>${w}</b> ${rs.map(r => `<span>${esc(r.name)}</span> <span class="num">지표 ${r.n_prev}→${r.n}개</span>`).join(", ")}` : "";
    return `<div class="ec-note ec-covl">${[f(a.filter(r => r.n > r.n_prev), "자료 복구"), f(a.filter(r => r.n < r.n_prev), "자료 끊김")].filter(Boolean).join(" · ")}<div>이 테마의 순위는 경제 변화가 아니라 자료 수집 변화 때문에 움직였을 수 있어요.</div></div>`; };
  function econRank(alt) {
    const M = alt[S.mk] || {}, el = S.elp || "A";
    const L = (M.lists || {})[el];
    const cols = [["테마", r => `${TLN(r)}`], ["전주", r => mv(r.prevw, r.rank, "지난주")], ["가속도", r => `${sn(r.accel, 2)} <span class="ec-mut">${esc(r.acc_lab || "")}</span>`],
      ["가장 큰 +요인", r => r.up ? `${esc(r.up.name)} <span class="ec-mut">${sn(r.up.c, 2)}</span>` : NA("—")],
      ["가장 큰 −요인", r => r.down ? `${esc(r.down.name)} <span class="ec-mut">${sn(r.down.c, 2)}</span>` : NA("—")],
      ["대표 종목", r => reps(r.rep)], ["지표·적용률", r => `<span class="num">${r.n}/${r.n_map}</span> <span class="ec-mut">(${fx(r.cov, 0)}%)</span>${covNote(r)}`],
      ["최근 발표·출처", r => `<span class="num">${esc(r.latest || "—")}</span><div class="ec-mut">${(r.src || []).map(esc).join(", ")}</div>`],
      ["품질", r => Q(r.q)], ["검증", r => `<span title="${esc(r.valid || "")}">${String(r.valid || "").indexOf("확인 지평") >= 0 ? TAG.va : TAG.nv}</span>`]];
    return `${seg([btn("mk:us", "🇺🇸 미국", S.mk === "us"), btn("mk:kr", "🇰🇷 한국", S.mk === "kr")])}
      ${seg(EL.map(([k, lab]) => btn("el:" + k, lab, el === k)))}
      <div class="ec-mut ec-unit">${esc(L ? L.title : "")} · 서술형 관찰 순위 ${TAG.nv} — 히트맵과 교차 비교에 쓰는 기존 순위예요. 상승 확률이 아니에요.</div>
      ${covLine(M)}
      ${L && (L.rows || []).length ? rankRows(`pe-${S.mk}-${el}`, L, cols) : `<div class="ec-note">${S.mk === "kr" ? "한국 실물경제 순위: <b>순위 산출 불가</b> — 관세청 수출입 자료(무료 서비스 키 필요)가 아직 없어요. 키가 GitHub 비밀값에 들어오면 다음 갱신부터 채워져요(준비 중)." : "순위 산출 불가 — 근거 지표 부족"}</div>
        ${L && (L.na || []).length ? `<div class="ec-na-list"><b>순위 산출 불가</b>: ${L.na.map(esc).join(", ")}</div>` : ""}`}`;
  }
  const a4 = alt => a4e(alt);                       // 초보자 화면 — 전문가 화면은 맨 위 oePro()
  /* ── 전문가 화면 위쪽(2026-12-24 사용자 확정) — ① 데이터 개요 ② 데이터 터미널(접힌 카테고리). 히트맵부터 아래는 그대로.
     그림은 모두 '비교 기준 대비 지금'이다: 회색 = 비교 기준, 파랑 = 지금. 새 점수·추정값 없음(자료의 값을 그대로 나눈 비율만).
     접힌 카테고리는 아무것도 그리지 않고, 늘고 줄어든 것을 좋고 나쁨의 색으로 칠하지 않는다. ── */
  const EPC = [
    ["ship", "항만·물류", "해협 통과 선박, 공급망 압력, 운임, 항공 여객", '<path d="M3 15h18l-2.5 5h-13zM6 15V9h5v6M13 15v-4h5v4M8.5 9V5"/>'],
    ["geo", "지정학·뉴스", "세계와 나라별 위험 지수, 주제별 보도량, 국방부 지출", '<circle cx="12" cy="12" r="8.5"/><path d="M3.5 12h17M12 3.5c3 2.6 3 14.4 0 17M12 3.5c-3 2.6-3 14.4 0 17"/>'],
    ["liq", "유동성·거시경제", "순유동성 구성, 시장 변동성, 금리, 통화량, 은행 대출", '<path d="M3 9.5 12 4l9 5.5M4 20h16M6 10v7M10 10v7M14 10v7M18 10v7"/>'],
    ["fin", "금융산업·수익성", "은행, 카드·결제망, 증권, 보험, 핀테크 업계 실적", '<path d="M3.5 19.5h17M6 19.5V13M11 19.5V8.5M16 19.5v-5M5 8.5 10 4l4.5 5L20 4.5M16.5 4.5H20V8"/>'],
    ["life", "소비·고용·주택", "소매판매, 업종별 고용과 채용 공고, 주택 착공과 판매", '<path d="M4 11.5 12 5l8 6.5M6 10v9.5h12V10M10 19.5v-5h4v5"/>'],
    ["fuel", "에너지·원자재", "원유와 가스 재고, 생산량, 유가, 금과 구리", '<path d="M12 3s6.5 6.6 6.5 11.2A6.5 6.5 0 0 1 12 21a6.5 6.5 0 0 1-6.5-6.8C5.5 9.6 12 3 12 3zM9 14.5a3 3 0 0 0 3 3"/>'],
    ["sat", "위성 관측", "철강·석유화학·항만·원유 산업권의 이상 변화 감지", '<path d="m9 9 6 6M7.5 10.5l-4-4 3-3 4 4zM16.5 19.5l-4-4 3-3 4 4zM5 14a5 5 0 0 0 5 5M9 9l3-1 4 4-1 3"/>'],
    ["ind", "전력·산업", "발전량, 반도체와 방산 생산, 공장과 데이터센터 건설", '<path d="M3 20V9l6 4V9l6 4V4h5v16zM7 16.5h2M12 16.5h2"/>'],
    ["trade", "한국 수출입", "반도체, 자동차, 배터리, 화장품 등 품목별 금액", '<path d="M3 7h18v11H3zM7 7v11M12 7v11M17 7v11"/>'],
    ["meta", "순위·산식·출처", KE("테마별 경제 환경, 기존 순위, 계산 방법, 자료 상태", "Backdrop by theme, existing ranking, method, data status"), '<path d="M6 3.5h9l4 4v13H6zM15 3.5v4h4M9 12h7M9 16h7"/>']];
  const epOne = id => EPC.reduce((n, [k]) => "t-" + k !== id && S.sub["t-" + k] ? (S.sub["t-" + k] = false, n + 1) : n, 0);      // 하나를 펼치면 먼저 펼친 칸은 접는다
  const epN = v => v.toLocaleString("en-US", { maximumFractionDigits: Math.abs(v) >= 1e3 ? 0 : Math.abs(v) >= 100 ? 1 : 2 });
  const epP = (v, d = 1, u = "%") => !ok(v) ? "—" : `${v > 0 ? "+" : v < 0 ? "−" : ""}${Math.abs(v).toFixed(d)}${u}`;
  const epHead = (t, s, r) => `<div class="ep-h"><h4>${t}</h4>${s ? `<p>${s}</p>` : ""}${r || ""}</div>`;
  const epKey = b => `<p class="ep-k"><span><i class="g"></i>${b}</span><span><i></i>지금</span></p>`;
  const epScope = L => `<dl class="ep-sc">${L.map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join("")}</dl>`;
  const epLate = o => `<p class="oe-t">${o} 자료를 아직 받지 못했어요. 다음 갱신 때 다시 받아요.</p>`;
  const epSrc = t => `<p class="ep-s">출처 ${t}</p>`;
  const epMx = L => { const m = Math.max(100, ...L.filter(ok)); return m <= 150 ? 150 : m <= 200 ? 200 : 300; };
  /* 비교 막대 — 기준 = 100. 그림(배·상자·공장)이 이어진 길이가 비율이고 점선이 기준 자리다. 그림 하나는 기준의 10%이고 배 한 척이 아니다. */
  const epBar = (ic, v, mx) => !ok(v) ? "" : `<span class="ep-b ${ic}${v > mx ? " cut" : ""}" style="--n:${mx / 10};--b:${(1e4 / mx).toFixed(2)}%;--v:${(Math.min(v, mx) / mx * 100).toFixed(2)}%" role="img" aria-label="기준 100, 지금 ${v.toFixed(1)}"><i></i><i></i></span>`;
  const epRow = (r, ic, mx) => { const top = `<span class="t"><b>${r.name}</b><em class="num">${r.d}</em></span>${epBar(ic, r.v, mx)}<small>${r.s}${ok(r.v) && r.v > mx ? ` · 그림은 ${mx / 100}배까지만 그려요` : ""}</small>`;
    if (!r.more) return `<div class="ep-r">${top}</div>`;
    const k = "ep-" + r.id, open = !!S.sub[k];
    return `<details class="ep-r" data-ecs="${esc(k)}"${open ? " open" : ""}><summary>${top}</summary>${open ? `<div class="ec-sbody">${r.more()}</div>` : ""}</details>`; };
  const epRows = (L, ic, mx) => { mx = mx || epMx(L.map(r => r.v)); return `<div class="ep-l">${L.map(r => epRow(r, ic, mx)).join("")}</div>`; };
  const epDl = L => `<dl>${L.filter(d => d[1]).map(d => `<div><dt>${d[0]}</dt><dd>${d[1]}</dd></div>`).join("")}</dl>`;
  const epYm = s => { const m = String(s || "").match(/^(\d{4})-(\d{2})$/); return m ? `${m[1]}년 ${+m[2]}월` : esc(s || ""); };
  /* 월간 지표 한 줄 — 비교 기준은 작년 같은 달(저장된 36개월 값에서 그대로 읽는다) */
  function epMon(id, x, scale = 1, more) {
    const ly = (() => { const m = String(x.obs || "").match(/^(\d{4})(-\d{2})$/), p = m && (x.spark || []).find(q => q[0] === (m[1] - 1) + m[2]); return p && ok(p[1]) ? p[1] : null; })();
    const v = x.value, pct = x.unit === "%", base = ly && ly > 0;
    return { id, name: esc(x.name), v: base && ok(v) ? v / ly * 100 : null, d: !ok(v) ? "—" : !base ? "—" : pct ? epP(v - ly, 2, "%p") : epP((v / ly - 1) * 100),
      s: !ok(v) ? esc(String(x.status || "자료 없음").split(" — ")[0]) : `${base ? `작년 ${epN(ly / scale)} → ` : ""}${epYm(x.obs)} ${epN(v / scale)} ${esc(x.unit)}${base ? "" : " · 작년 같은 달 자료 없음"}`,
      more: ok(v) ? () => `${spark(x.spark, 340, 76)}${more()}` : null };
  }
  const epIdx = (alt, L) => epMx(L.map(i => epMon(i, alt.indicators[i]).v));          // 한 카테고리 안에서는 같은 눈금을 쓴다
  const EPRAW = (alt, x) => [[esc(x.tfname || "변환값"), ok(x.tval) ? sn(x.tval, 1, /^diff/.test(x.tf) ? (x.unit === "%" ? "%p" : " " + x.unit) : "%") : ""], ["2년 연율", ok(x.cagr2) ? sn(x.cagr2, 1, "%") : ""],
        [T("z", "표준점수"), ok(x.z) ? sn(x.z, 2) : ""], x.native_obs && x.native_obs.slice(0, 7) !== x.obs ? [`최근 값(${esc(md(x.native_obs))})`, ok(x.native_value) ? `<span class="num">${epN(x.native_value)}</span>` : ""] : ["", ""],
        ["발표", relNextHtml(x)], ["최초 수집", x.first_seen ? esc(x.first_seen) : ""], ["개정", (x.revised || []).map(esc).join(", ")], ["출처", esc((alt.sources[x.src] || {}).org || x.src)], ["상태", x.status === "ok" ? (x.flags || []).map(esc).join(" · ") : esc(x.status)]];
  const epRaw = (alt, x) => epDl(EPRAW(alt, x));
  function epInd(alt, L, ic, mx) {
    const R = L.map(i => { const x = alt.indicators[i];
      return epMon(i, x, 1, () => epRaw(alt, x)); });
    const have = R.filter(r => r.v != null || r.more), no = R.filter(r => r.v == null && !r.more);
    return epRows(have, ic, mx) + (no.length ? `<p class="oe-t">아직 못 받은 지표: ${no.map(r => `${r.name}(${r.s})`).join(", ")}</p>` : "");
  }
  /* 가운데가 0인 막대 — 늘고 줄어든 방향 */
  const epDiv = (v, mx) => `<span class="ep-d" role="img" aria-label="${epP(v)}"><i style="--w:${(Math.min(1, Math.abs(v) / mx) * 50).toFixed(2)}%" class="${v < 0 ? "m" : ""}"></i></span>`;
  /* 5년 범위 띠 */
  function epRange(q, scale, unit) {
    const lo = Math.min(q.min, q.v), hi = Math.max(q.max, q.v), pad = (hi - lo) * .12 || 1, X = v => ((v - lo + pad) / (hi - lo + 2 * pad) * 100).toFixed(1), n = v => epN(v / scale);
    return `<svg class="ep-rg" viewBox="0 0 100 10" preserveAspectRatio="none" role="img" aria-label="5년 최소 ${n(q.min)} · 평균 ${n(q.avg)} · 최대 ${n(q.max)} · 지금 ${n(q.v)} ${unit}"><rect class="r0" y="3" width="100" height="4"/><rect class="r1" x="${X(q.min)}" y="3" width="${(X(q.max) - X(q.min)).toFixed(1)}" height="4"/><path class="r2" d="M${X(q.avg)} 0V10"/><path class="r3" d="M${X(q.v)} 0V10"/></svg>
      <p class="ep-rl"><span>최소 ${n(q.min)}</span><span>평균 ${n(q.avg)}</span><span>최대 ${n(q.max)}</span></p>`;
  }
  function epTank(id, x, tank, scale, unit, alt) {
    const q = x.norm5, d = (q.v / q.avg - 1) * 100, top = q.max * 1.15, Y = v => 92 - v / top * 84, st = q.v > q.max ? "지난 5년 최대보다 많아요" : q.v < q.min ? "지난 5년 최소보다 적어요" : "지난 5년 범위 안이에요";
    return `<div class="ep-tw"><div class="ep-tk">${tank ? `<svg viewBox="0 0 72 100" aria-hidden="true"><clipPath id="ep-c-${id}"><rect x="4" y="6" width="64" height="88" rx="10"/></clipPath><g clip-path="url(#ep-c-${id})"><rect class="t0" x="4" y="6" width="64" height="88"/><rect class="t1" x="4" y="${Y(q.v).toFixed(1)}" width="64" height="100"/><rect class="t2" x="4" y="${Y(q.max).toFixed(1)}" width="64" height="${(Y(q.min) - Y(q.max)).toFixed(1)}"/></g><path class="t3" d="M0 ${Y(q.avg).toFixed(1)}H72"/></svg>` : ""}
      <div><span class="t"><b>${esc(x.name)}</b><em class="num">${epP(d)}</em></span><p class="v num">${epN(q.v / scale)}<small>${unit}</small></p><p>${esc(md(q.last))} 관측, 5년 평균 대비. ${st}</p>${epRange(q, scale, unit)}</div></div>
      ${(k => `<details class="ep-r" data-ecs="${k}"${S.sub[k] ? " open" : ""}><summary><small>36개월 추세와 원자료 보기</small></summary>${S.sub[k] ? `<div class="ec-sbody">${spark(x.spark, 340, 76)}${epRaw(alt, x)}</div>` : ""}</details>`)("ep-" + id)}</div>`;
  }
  /* 미국 원전 가동(2026-12-24 승인) — 전력·산업 칸을 펼쳤을 때만 backtest/nuclear_status.json을 받는다(need("nuc")).
     EIA 공식 파일을 tools/nuclear-status.py가 하루 한 번 요약한 표시 전용 자료다. 테마 점수·순위에는 쓰지 않는다.
     파일의 값(설비·정지 MW, 정지 비율)과 그 5년 평균·범위만 그린다 — 새 점수·추정값 없음. 냉각탑 하나 = 원자로 한 기(실제 기수). */
  const NUT = '<path d="M4 1h6c-.5 4 0 8 1.5 12h-9C4 9 4.5 5 4 1z"/>', NUS = { winter: ["겨울", "12~2월"], spring: ["봄", "3~5월"], summer: ["여름", "6~8월"], fall: ["가을", "9~11월"] }, NUD = [0, 31, 59, 90, 120, 151, 181, 212, 243, 273, 304, 334];
  const nuCl = o => o >= 99.9 ? "off" : o > 0 ? "lo" : "on", nuIc = (c, t) => `<svg viewBox="0 0 14 14" class="${c}" aria-hidden="true">${t ? `<title>${t}</title>` : ""}${NUT}</svg>`;
  function nuChart(N) {
    const B = N.week_band, D = N.d90, L = 30, R = 312, T = 8, Bt = 124, ym = Math.max(25, Math.ceil(Math.max(...B.map(b => b[3]), ...D.v) / 5) * 5);
    const X = d => L + d / 365 * (R - L), Y = v => Bt - v / ym * (Bt - T), pt = (d, v) => `${X(d).toFixed(1)},${Y(v).toFixed(1)}`, wd = w => (w - .5) * 7;
    const doy = D.days.map(t => NUD[+t.slice(0, 2) - 1] + +t.slice(3, 5)), seg = [[]];
    doy.forEach((d, i) => { if (i && d < doy[i - 1]) seg.push([]); seg[seg.length - 1].push(pt(d, D.v[i])); });      // 해가 바뀌면 선을 끊는다
    const n = D.v.length - 1, ex = X(doy[n]), ey = Y(D.v[n]), up = ey > Bt - 16, lb = (y, t) => `<text class="e" x="${(ex + 8).toFixed(1)}" y="${y.toFixed(1)}">${t}</text>`;
    return `<svg class="ep-nuc" viewBox="0 0 360 150" role="img" aria-label="주별 정지 비율: 5년 범위와 최근 90일">
      ${[0, 1, 2, 3, 4, 5].map(i => { const v = ym / 5 * i, y = Y(v).toFixed(1); return `<line x1="${L}" x2="${R}" y1="${y}" y2="${y}"/><text x="${L - 6}" y="${+y + 4}" text-anchor="end">${v}%</text>`; }).join("")}
      ${[["1월", 15], ["4월", 105], ["7월", 196], ["10월", 288]].map(([t, d]) => `<text x="${X(d).toFixed(1)}" y="${Bt + 16}" text-anchor="middle">${t}</text>`).join("")}
      <polygon class="b" points="${B.map(b => pt(wd(b[0]), b[3])).concat(B.slice().reverse().map(b => pt(wd(b[0]), b[2]))).join(" ")}"/><polyline class="a" points="${B.map(b => pt(wd(b[0]), b[1])).join(" ")}"/>
      ${seg.map(q => `<polyline class="n" points="${q.join(" ")}"/>`).join("")}<circle cx="${ex.toFixed(1)}" cy="${ey.toFixed(1)}" r="4"/>${lb(up ? ey - 19 : ey - 2, "지금")}${lb(up ? ey - 6 : ey + 11, D.v[n].toFixed(1) + "%")}</svg>`;
  }
  function nuclear() {
    const N = need("nuc");
    if (!N) return `<div class="ep-nu">${epHead("미국 원전 가동")}${wait("nuc")}</div>`;
    const u = N.us, U = N.units, M = N.meta, L = U.list.slice().sort((a, b) => a[2] - b[2]), pick = c => L.filter(x => nuCl(x[2]) === c), off = pick("off"), lo = pick("lo"), p1 = v => v.toFixed(1) + "%";
    const age = Math.floor((Date.now() - Date.parse(M.asof)) / 864e5), sm = Math.max(20, Math.ceil(Math.max(u.out_pct, ...N.season.rows.map(r => r[1])) / 5) * 5);
    return `<div class="ep-nu">${epHead("미국 원전 가동", `원자로 ${U.n}기의 ${esc(md(M.asof))} 상태예요. 그림 하나가 원자로 한 기예요.`)}
      ${age > 4 ? `<p class="oe-t">새 자료를 받지 못해 ${esc(md(M.asof))} 관측을 그대로 보여 줘요.</p>` : ""}
      <svg width="0" height="0" style="position:absolute" aria-hidden="true"><defs><linearGradient id="ep-nuh"><stop offset="50%" style="stop-color:var(--ep-n)"/><stop offset="50%" style="stop-color:var(--ep-n);stop-opacity:0"/></linearGradient></defs></svg>
      <div class="ep-nug" role="img" aria-label="원자로 ${U.n}기: 정상 출력 ${U.on}, 출력 낮춤 ${U.reduced}, 정지 ${U.off}">${L.map(x => nuIc(nuCl(x[2]), `${esc(x[0])} · ${epN(x[1])}MW · ${epN(100 - x[2])}%`)).join("")}</div>
      <p class="ep-nuk"><span>${nuIc("on")}정상 출력 <b class="num">${U.on}</b></span><span>${nuIc("lo")}출력 낮춤 <b class="num">${U.reduced}</b></span><span>${nuIc("off")}정지 <b class="num">${U.off}</b></span></p>
      <div class="ep-nuv"><div><span>가동률</span><b class="num">${p1(u.run_pct)}</b><small>설비 용량 기준</small></div><div><span>평년 대비</span><b class="num">${ok(u.vs_norm) ? p1(u.vs_norm) : "—"}</b><small>같은 주 5년 평균 ${p1(u.norm_run_pct)}</small></div><div><span>정지 비율</span><b class="num">${p1(u.out_pct)}</b><small class="num">${epN(u.out_mw)} / ${epN(u.cap_mw)}MW</small></div></div>
      ${off.length ? `<p class="ep-nul"><b>정지한 원자로</b> ${off.map(x => esc(x[0])).join(" · ")}</p>` : ""}${lo.length ? `<p class="ep-nul"><b>출력을 낮춘 원자로와 지금 출력</b> ${lo.map(x => `${esc(x[0])} ${epN(100 - x[2])}%`).join(" · ")}</p>` : ""}
      ${epHead("계절별 평균 정지 비율", `봄과 가을에 연료를 갈아 끼우느라 많이 멈춰요. ${M.base_years[0]}~${M.base_years[1]}년 평균이에요.`)}
      <div class="ep-nus">${N.season.rows.map(([k, v]) => { const now = k === N.season.now; return `<div><span class="l">${NUS[k][0]}<small>${NUS[k][1]}</small></span><span class="k"><i style="width:${(v / sm * 100).toFixed(1)}%"></i>${now ? `<u style="left:${(u.out_pct / sm * 100).toFixed(1)}%"></u>` : ""}</span><span class="v num">${p1(v)}</span>${now ? `<em>지금 ${p1(u.out_pct)}</em>` : ""}</div>`; }).join("")}</div>
      ${epHead("주별 정지 비율", "1월 1일부터 7일씩 묶은 주예요. 회색 띠는 5년 동안의 최저와 최고, 회색 선은 평균이에요.")}
      <p class="ep-k"><span><i class="g"></i>5년 범위와 평균</span><span><i class="nl"></i>최근 90일</span></p>${nuChart(N)}
      <p class="oe-t">가동률은 100에서 정지 비율을 뺀 값이고 설비 용량으로 가중했어요. 보기만 하는 자료라서 테마 점수와 순위에는 쓰지 않아요.</p>
      ${epSrc(`미국 에너지정보청(EIA) Status of U.S. Nuclear Outages. 원자료는 원자력규제위원회(NRC) 일일 원자로 출력 보고예요. 하루 한 번 갱신, 관측일 <span class="num">${esc(M.asof)}</span>`)}</div>`;
  }
  /* ── 위성 야간 조명 사진(2026-12-24) — NASA GIBS가 브라우저에 직접 주는 그림을 '위성 관측' 칸을 펼쳤을 때만 받는다.
     표시 전용: 밝기 수치·변화율·생산량 추정을 만들지 않고 테마 점수·순위에도 넣지 않는다. 관측일은 GIBS가 알려 주는
     층의 날짜 범위(작은 XML 한 번)에서 읽고, 그 범위 밖 날짜는 요청하지 않는다(범위 밖은 빈 그림이 온다).
     그림은 서버가 저장 금지(no-store)로 주므로 한 번 받은 것을 메모리에 들고 다시 그릴 때 재요청하지 않는다. ── */
  const SATL = "VIIRS_NOAA20_GapFilled_BRDF_Corrected_DayNightBand_Radiance", SATH = "https://gibs.earthdata.nasa.gov/";
  const SATS = [["ulsan", "울산", "석유화학·조선·자동차", 35.49, 129.36, .25], ["pt", "평택·화성", "반도체", 37.10, 127.05, .25], ["ys", "여수·광양", "석유화학·제철", 34.88, 127.70, .25],
    ["hc", "대만 신주", "반도체", 24.80, 121.00, .25], ["ysn", "상하이 양산항", "컨테이너 항만", 30.63, 122.06, .25], ["perm", "미국 퍼미안 분지", "셰일 유전", 31.85, -102.90, .75], ["rot", "로테르담 항만", "유럽 물류·정유", 51.93, 4.25, .25]];
  const SAT = { dom: null, at: 0, img: {} };
  function satGet(u, blob) {
    const ctl = typeof AbortController === "function" ? new AbortController() : null, tm = ctl ? setTimeout(() => ctl.abort(), 25000) : 0;
    return fetch(u, ctl ? { referrerPolicy: "no-referrer", signal: ctl.signal } : { referrerPolicy: "no-referrer" }).then(r => { if (!r.ok) throw 0; return blob ? r.blob() : r.text(); }).then(v => { if (tm) clearTimeout(tm); return v; }, e => { if (tm) clearTimeout(tm); throw e; });
  }
  const satDone = () => late(rerender);
  function satDom() {
    if (SAT.dom === "err" && Date.now() - SAT.at > 30000) SAT.dom = null;
    if (SAT.dom) return SAT.dom;
    SAT.dom = "loading";
    satGet(SATH + "wmts/epsg4326/best/1.0.0/" + SATL + "/default/500m/all/all.xml").then(t => {
      const m = /<Domain>([^<]+)<\/Domain>/.exec(t || ""), D = /^\d{4}-\d\d-\d\d$/;
      const g = m ? m[1].split(",").map(x => x.split("/")).filter(x => D.test(x[0]) && D.test(x[1]) && x[0] <= x[1]) : [];
      if (!g.length) throw 0;
      SAT.dom = g;
    }).catch(() => { SAT.dom = "err"; SAT.at = Date.now(); }).then(satDone);
    return SAT.dom;
  }
  function satImg(u) {
    const c = SAT.img[u];
    if (c) return c;
    SAT.img[u] = { l: 1 };
    /* 범위 안 날짜인데도 빈 그림(약 1KB)이 오면 '사진 없음'으로 본다 — 빈 그림을 관측 사진처럼 보여 주지 않는다 */
    satGet(u, 1).then(b => { if (!b || b.size < 2000 || !/^image\//.test(b.type)) throw 0; SAT.img[u] = { u: URL.createObjectURL(b) }; }).catch(() => { SAT.img[u] = { e: 1 }; }).then(satDone);
    return SAT.img[u];
  }
  function satRetry() {
    if (SAT.dom === "err") SAT.dom = null;
    Object.keys(SAT.img).forEach(u => { if (SAT.img[u].e) delete SAT.img[u]; });
  }
  const satUrl = (s, d) => {
    const dy = s[5], dx = dy * 4 / 3 / Math.cos(s[3] * Math.PI / 180), f = v => v.toFixed(3);
    return `${SATH}wms/epsg4326/best/wms.cgi?SERVICE=WMS&VERSION=1.3.0&REQUEST=GetMap&LAYERS=${SATL}&CRS=EPSG:4326&BBOX=${f(s[3] - dy)},${f(s[4] - dx)},${f(s[3] + dy)},${f(s[4] + dx)}&WIDTH=400&HEIGHT=300&FORMAT=image/jpeg&TIME=${d}`;
  };
  /* 평소 = 지난 3년의 같은 날(2월 29일은 28일). 층의 날짜 범위에 있는 날만 쓴다. */
  const satPast = (g, d) => [1, 2, 3].map(n => (+d.slice(0, 4) - n) + "-" + (d.slice(5) === "02-29" ? "02-28" : d.slice(5))).filter(x => g.some(r => r[0] <= x && x <= r[1]));
  /* 위성 관측 › 산업권 대기 변화(2026-12-24 승인) — 위성 칸을 펼쳤을 때만 backtest/sat_zones.json(약 93KB)을 받는다(need("sz")).
     Sentinel-5P NO₂의 지역 상자 통계를 tools/sat-zones-build.py가 주 1회 요약한 표시 전용 자료다.
     '주변 권역 대비 농도'를 지난 해들의 같은 90일과 비교한 값이고, 공장 가동률·생산량이 아니다. 테마 점수·순위·신호 산식에는 쓰지 않는다.
     원본 위성 사진(satMap)은 맨 아래 접이식으로 옮겼다. */
  /* ── 위성: 산업권 대기 변화 대시보드 — 카테고리를 펼칠 때만 sat_zones.json 한 파일을 받는다. 점수·순위·산식과 무관한 관측 자료 ── */
  const SXS = { up: ["이상 증가", "▲"], in: ["범위 내", "●"], dn: ["이상 감소", "▼"], na: ["판정 불가", "–"] };
  const SXF = { high: ["NO₂로 잘 보임", "연료를 많이 태우는 업종이라 이 수치에 잘 드러나요."], mid: ["일부만 보임", "선박·차량·설비 배출이 섞여 있어요."], low: ["참고만", "공장 자체 배출이 적어서, 이 수치는 공장보다 주변 도시·교통 활동에 가까워요."] };
  const sxChip = s => `<span class="sx-chip ${s}">${SXS[s][1]} ${SXS[s][0]}</span>`, sxNm = z => z.name.split("(")[0];
  function sxMap(D, zk) {
    const G = D.map, Z = D.zones, X = l => (l - G.L0) / (G.L1 - G.L0) * G.W, Y = a => (G.A1 - a) / (G.A1 - G.A0) * G.H, inb = z => z.lon >= G.L0 && z.lon <= G.L1 && z.lat >= G.A0 && z.lat <= G.A1;
    const P = zk.filter(k => inb(Z[k])).map(k => ({ k, z: Z[k], x: X(Z[k].lon), y: Y(Z[k].lat) })).sort((a, b) => a.y - b.y), out = zk.filter(k => !inb(Z[k]));
    P.forEach((p, i) => { p.r = p.x <= 205; p.ly = p.y; P.slice(0, i).forEach(q => { if (q.r === p.r && Math.abs(q.x - p.x) < 84 && p.ly - q.ly < 11.5) p.ly = q.ly + 11.5; }); });
    const bg = Object.keys(Z).filter(k => !zk.includes(k) && inb(Z[k])).map(k => `<circle class="bg" cx="${X(Z[k].lon).toFixed(1)}" cy="${Y(Z[k].lat).toFixed(1)}" r="1.8"/>`).join("");
    return `<div class="sx-m"><svg viewBox="0 0 ${G.W} ${G.H}" role="img" aria-label="산업권 위치와 평년 대비 상태"><path class="land" d="${G.d}"/><text class="geo" x="${X(113)}" y="${Y(33.5)}">중국</text>${bg}
      ${P.map(p => `${Math.abs(p.ly - p.y) > 1 ? `<path class="ld" d="M${p.x.toFixed(1)} ${p.y.toFixed(1)}L${(p.x + (p.r ? 8 : -8)).toFixed(1)} ${p.ly.toFixed(1)}"/>` : ""}<circle class="pt ${p.z.st}" cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="4.6"><title>${esc(p.z.name)} · ${SXS[p.z.st][0]}${ok(p.z.pct) ? " " + epP(p.z.pct, 0) : ""}</title></circle>`).join("")}
      ${P.map(p => `<text class="lb" x="${(p.x + (p.r ? 9 : -9)).toFixed(1)}" y="${(p.ly + 3.2).toFixed(1)}"${p.r ? "" : ' text-anchor="end"'}>${esc(sxNm(p.z))}${ok(p.z.pct) ? ` <tspan class="${p.z.st}">${epP(p.z.pct, 0)}</tspan>` : ""}</text>`).join("")}</svg>
      ${out.length ? `<p class="sx-out">지도 밖 ${out.map(k => `<span><i class="sx-d ${Z[k].st}"></i>${esc(sxNm(Z[k]))}${ok(Z[k].pct) ? " " + epP(Z[k].pct, 0) : ""}</span>`).join("")}</p>` : ""}
      <p class="sx-out sx-lg"><span><i class="sx-d in"></i>● 범위 내</span><span><i class="sx-d up"></i>▲ 이상 증가 · ▼ 이상 감소</span><span><i class="sx-d na"></i>– 판정 불가</span></p></div>`;
  }
  function sxChart(z) {
    const byM = {}; z.mon.forEach(m => { if (m[1] != null) (byM[m[0].slice(5)] = byM[m[0].slice(5)] || []).push([+m[0].slice(0, 4), m[1]]); });
    const pts = z.mon.slice(-12).map(m => { const pr = (byM[m[0].slice(5)] || []).filter(p => p[0] < +m[0].slice(0, 4)).map(p => p[1]), has = pr.length >= 2; return { ym: m[0], v: m[1], n: m[3], lo: has ? Math.min(...pr) : null, hi: has ? Math.max(...pr) : null, mean: has ? pr.reduce((a, b) => a + b, 0) / pr.length : null }; });
    const all = pts.flatMap(p => [p.v, p.lo, p.hi]).filter(ok);
    if (all.length < 6) return `<div class="ec-note">월별로 그릴 만큼 유효한 관측이 없어요.</div>`;
    let lo = Math.min(...all), hi = Math.max(...all); const pad = (hi - lo || .1) * .14; lo -= pad; hi += pad;
    const W = 320, H = 156, L = 36, R = 30, T = 8, B = 22, n = pts.length, x = i => L + i * (W - L - R) / (n - 1), y = v => T + (hi - v) / (hi - lo) * (H - T - B);
    const step = [.02, .05, .1, .2, .25, .5, 1, 2].find(s => (hi - lo) / s <= 4) || 2, ticks = []; for (let v = Math.ceil(lo / step) * step; v <= hi + 1e-9; v += step) ticks.push(+v.toFixed(2));
    const runs = (f) => { const o = []; let c = []; pts.forEach((p, i) => { if (f(p)) c.push(i); else if (c.length) { o.push(c); c = []; } }); if (c.length) o.push(c); return o; };
    const band = runs(p => ok(p.lo)).map(c => `<path class="bd" d="M${c.map(i => `${x(i).toFixed(1)} ${y(pts[i].hi).toFixed(1)}`).join("L")}L${c.slice().reverse().map(i => `${x(i).toFixed(1)} ${y(pts[i].lo).toFixed(1)}`).join("L")}Z"/><path class="mn" d="M${c.map(i => `${x(i).toFixed(1)} ${y(pts[i].mean).toFixed(1)}`).join("L")}"/>`).join("");
    const line = runs(p => ok(p.v)).map(c => c.length > 1 ? `<path class="ln" d="M${c.map(i => `${x(i).toFixed(1)} ${y(pts[i].v).toFixed(1)}`).join("L")}"/>` : "").join("");
    const lastI = pts.map((p, i) => ok(p.v) ? i : -1).filter(i => i >= 0).pop();
    return `<svg class="sx-g" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(z.name)} 월별 주변 대비 농도">${ticks.map(v => `<path class="gr" d="M${L} ${y(v).toFixed(1)}H${W - R}"/><text class="ax" x="${L - 5}" y="${(y(v) + 3).toFixed(1)}" text-anchor="end">${v.toFixed(step < .1 ? 2 : 1)}배</text>`).join("")}
      ${band}${line}${pts.map((p, i) => ok(p.v) ? `<circle class="dt" cx="${x(i).toFixed(1)}" cy="${y(p.v).toFixed(1)}" r="2.6"><title>${p.ym} · 주변의 ${p.v.toFixed(2)}배 · 유효 ${p.n}일${ok(p.mean) ? ` · 지난 해 평균 ${p.mean.toFixed(2)}배` : ""}</title></circle>` : "").join("")}
      ${lastI != null ? `<text class="vl" x="${(x(lastI) + 5).toFixed(1)}" y="${(y(pts[lastI].v) + 3.5).toFixed(1)}">${pts[lastI].v.toFixed(2)}</text>` : ""}
      ${pts.map((p, i) => i % 2 === (n - 1) % 2 ? `<text class="ax" x="${x(i).toFixed(1)}" y="${H - 7}" text-anchor="middle">${+p.ym.slice(5) === 1 || i < 2 ? `<tspan>’${p.ym.slice(2, 4)}.</tspan>` : ""}${+p.ym.slice(5)}월</text>` : "").join("")}</svg>
      <p class="ep-k sx-k"><span><i class="g"></i>지난 해들의 같은 달 범위와 평균(점선)</span><span><i></i>최근 12개월</span></p>`;
  }
  /* ── 위성: 산업활동 조기경보판(2026-12-25) ──
     철강 · 석유화학 · 해운·항만 · 원유 생산 4개 산업만 보인다. 반도체·배터리·자동차·조선·전자 조립은
     자료 파일(sat_zones.json)과 수집에는 그대로 있고 화면에서만 뺐다.
     판정은 자료 파일의 st(범위 안·높음·낮음·불가)를 그대로 읽는다 — 여기서 새 문턱·새 점수를 만들지 않는다.
     초록 = 평년 범위 안(호재 아님) · 주황 = 범위 밖(▲ 증가 / ▼ 감소 — 호재·악재 아님). 색만으로 구분하지 않고 기호와 글자를 같이 쓴다. */
  const SWV = ["steel", "chem", "port", "oil"], SWX = 40;
  const SWN = { ph: "한국", ysg: "한국", us: "한국", bsn: "한국", rt: "네덜란드", pm: "미국" };      // 나머지 지역은 중국
  const swPos = p => Math.max(2, Math.min(98, 50 + p / SWX * 50)).toFixed(1);
  const swMed = a => { const v = a.slice().sort((x, y) => x - y), n = v.length; return !n ? null : n % 2 ? v[(n - 1) / 2] : (v[n / 2 - 1] + v[n / 2]) / 2; };
  const swRng = T => ok(T) ? `−${(T / (1 + T / 100)).toFixed(1)} ~ +${T.toFixed(1)}%` : "—";
  const swD = s => { const t = String(s || ""); return t.length === 7 ? `${+t.slice(5)}월` : md(t); };
  const swHot = z => z.st === "up" || z.st === "dn";
  /* 화면에서 뺀 업종 이름은 지역 설명에서도 보이지 않게 한다(자료는 그대로) — 섞여 있다는 사실은 '외 다른 업종 혼재'로 남긴다 */
  const SWH = /반도체|배터리|2차전지|자동차|조선|전자|디스플레이/;
  const swZ = z => { if (!SWH.test(z.name + z.ind)) return z; const a = String(z.ind).split("·"), b = a.filter(x => !SWH.test(x)); return { ...z, name: SWH.test(z.name) ? sxNm(z) : z.name, ind: b.join("·") + (b.length < a.length ? " 외 다른 업종 혼재" : "") }; };
  /* 이상일 때만 보이는 해석 — [② 가능한 원인, ③ 함께 확인되면]. 가능성일 뿐이고 단정하지 않는다. chk = ④ 확인할 지표 */
  const SWW = {
    steel: { th: "철강·금속", chk: "조강 생산량 · 철강 가격 · 수출량 · 재고 · 철광석·구리 가격",
      up: ["가동 확대, 주변 교통·난방 증가, 바람이 약한 날씨일 가능성", "생산·가격 상승에 재고 감소가 함께 확인되면 수요 회복형, 생산 증가에 가격 하락·재고 증가가 겹치면 공급 과잉형이에요"],
      dn: ["감산, 정기 보수, 환경 규제, 날씨 영향일 가능성", "중국 감산과 철강 가격 상승이 함께 확인될 경우 한국 철강 기업에 유리할 수 있어요"] },
    chem: { th: "석유화학", chk: "중국 생산량 · 제품 가격 · 마진 · 원유·나프타 가격 · 한국 수출 단가",
      up: ["가동 확대, 신규 설비 가동, 날씨 영향일 가능성", "생산 증가에 제품 가격 하락과 마진 축소가 겹치면 공급 과잉형이에요"],
      dn: ["감산, 정기 보수, 날씨 영향일 가능성", "중국 공급 감소와 제품 가격 상승, 한국 수출 단가 상승이 함께 확인될 경우 한국 석유화학 기업의 반사이익 가능성이 있어요"] },
    port: { th: "해운", chk: "PortWatch 물동량 · 항만 입출항 · 운임 · 주요 해협 통과량",
      up: ["입출항 선박과 하역 장비, 배후 교통 증가일 가능성", "물동량 증가가 함께 확인되면 수요 확대형, 물동량은 그대로인데 운임만 오르면 항로 차질형이에요"],
      dn: ["물동량 감소, 항로 우회, 날씨 영향일 가능성", "물동량 감소가 함께 확인되면 수요 둔화 쪽, 운임 상승이 겹치면 항로 차질 쪽이에요"] },
    oil: { th: "석유·가스", chk: "EIA 원유 생산량 · 원유 재고 · WTI·브렌트 가격 · FIRMS 열 관측",
      up: ["시추와 운송 증가, 가스 연소(플레어링) 증가일 가능성", "생산량 증가가 함께 확인되면 생산 확대형이에요. 열 관측은 화재·플레어링 등 원인이 여러 가지라 생산량이나 사고로 단정할 수 없어요"],
      dn: ["시추 감소, 설비 중단, 한파 같은 날씨 영향일 가능성", "생산량과 재고 감소가 함께 확인되면 공급 차질형이에요"] } };
  /* ⑤ 교차 확인 — 이미 수집 중인 값만 그대로 옮긴다([이름, 값, 관측 시점]). 수집하지 않는 것은 값이 null → '자료 없음' */
  function swX(k, alt) {
    const I = (alt && alt.indicators) || {}, st = ((alt && alt.geo) || {}).state || {}, px = st.prices || {}, cps = (st.chokepoints || []).filter(c => ok(c.yoy)), g = st.gscpi || {};
    const ind = (id, nm) => { const x = I[id]; return [nm, x && ok(x.yoy) ? `작년 대비 ${epP(x.yoy)}` : null, x && x.obs]; };
    const pr = (t, nm) => { const x = px[t]; return [nm, x && ok(x.d60) ? `60거래일 ${epP(x.d60)}` : null, x && x.last]; }, no = nm => [nm, null, null];
    if (k === "steel") return [pr("HG=F", "구리 선물"), ind("us_ip_copper", "미국 구리·니켈·아연 광산 생산"), ind("kr_x_72", "한국 철강 수출"), no("조강 생산량"), no("철강 가격"), no("철강 재고"), no("철광석 가격")];
    if (k === "chem") return [pr("CL=F", "WTI 선물"), pr("BZ=F", "브렌트 선물"), ind("kr_x_2710", "한국 석유제품 수출"), no("중국 석유화학 생산량"), no("제품 가격·마진"), no("나프타 가격")];
    if (k === "port") return [["주요 해협 통과 선박", cps.length ? `${cps.length}곳 중 ${cps.filter(c => c.yoy < 0).length}곳이 작년보다 감소` : null, cps.length ? cps[0].last : null], pr("BDRY", "건화물 운임 ETF"),
      ["공급망 압력(GSCPI)", ok(g.v) ? `${epP(g.v, 2, "")} · 0이 평균` : null, g.last], no("항만별 입출항 집계"), no("컨테이너 운임 지수")];
    return [ind("us_crude_prod", "미국 원유 생산(EIA)"), ind("us_crude_stk", "미국 원유 재고"), pr("CL=F", "WTI 선물"), pr("BZ=F", "브렌트 선물"), no("퍼미안 열 관측(FIRMS)")];
  }
  /* 관측용 지표 창 머리(2026-12-25 사용자 지시) — 위성 값은 예측 검증을 통과하지 못한 관측 자료다.
     검증 결과 숫자는 연구 결과 파일(sat_cross.json · 위성 칸을 펼칠 때만 받는다)에서 읽고, 여기에는 적어 두지 않는다. */
  function swObs() {
    const X = need("sxc"), n = v => v.toLocaleString("en-US");
    const res = X ? `교차 검증 ${n(X.tests)}개 시험 중 기준 통과 ${X.passed}개(${esc(md(X.made))} 검증).` : S.st.sxc === "err" ? "교차 검증 결과 파일을 불러오지 못했어요." : "교차 검증 결과를 불러오는 중이에요.";
    return `<div class="sw-ob" role="note"><p class="sw-obt"><span class="sw-obb"><svg viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="8" r="5.5"/><circle cx="8" cy="8" r="1.6"/></svg>관측용 지표</span><span class="sw-obb pro">전문가 전용</span></p>
      <p class="sw-obs"><b>${X && X.passed > 0 ? `검증을 통과한 시험이 ${X.passed}개 있지만 참고용이에요.` : "예측 검증을 통과하지 못한 참고 자료예요."}</b> 매수·익절 신호, AI 종합 분석, 핵심 예측 순위, 테마 점수 계산에 쓰지 않아요.</p>
      <dl class="sw-obk"><div><dt>관측용 지표</dt><dd>이 창의 자료 전부예요. 위성 이산화질소 변화와 이상 감지. ${res}</dd></div>
        <div><dt>검증된 예측 지표</dt><dd>이 창에는 없어요. ‘핵심 예측 순위’(초보자 보기)에 검증 결과와 함께 있어요.</dd></div></dl></div>`;
  }
  function swObsLi() {
    const X = need("sxc"); if (!X) return `<li><b>예측 검증 결과</b> ${S.st.sxc === "err" ? "결과 파일을 불러오지 못했어요." : "불러오는 중이에요."} 점수·순위·신호에는 쓰지 않아요.</li>`;
    const W = X.window || {}, n = v => v.toLocaleString("en-US");
    return `<li><b>예측 검증 결과</b> 범위를 벗어난 뒤 주가와 업황이 어떻게 됐는지 ${n(X.tests)}개 시험으로 확인했고, 기준(${esc(X.crit)})을 통과한 것은 ${X.passed}개예요. 그래서 점수·순위·신호에 쓰지 않아요.
      <div class="sx-tw"><table class="sx-t"><thead><tr><th>묶음</th><th>시험</th><th>검정 가능</th><th>p&lt;0.05</th><th>기준 통과</th></tr></thead><tbody>${X.bundles.map(b => `<tr><th>${esc(b.name)}</th><td>${n(b.tests)}</td><td>${n(b.testable)}</td><td>${b.p05}</td><td>${b.passed}</td></tr>`).join("")}</tbody></table></div>
      p&lt;0.05는 시험이 많으면 우연으로도 나와요(검정 가능한 시험의 약 5%). ${ok(W.weeks) ? `1차 규칙은 판정 가능 기간이 ${esc(String(W.from).slice(0, 7))}~${esc(String(W.to).slice(0, 7))}(${W.weeks}주)라 3년·5년 검증은 할 수 없었어요.` : ""}</li>`;
  }
  function sxDash(alt) {
    const D = need("sz"); if (!D) return wait("sz");
    const Z = Object.fromEntries(Object.entries(D.zones).map(([k, z]) => [k, swZ(z)])), M = D.meta, TH = SWV.map(k => D.themes.find(t => t.key === k)).filter(Boolean), U = [...new Set(TH.flatMap(t => t.zones))];      // U = 겹치는 산업권을 한 번만 센 지역
    const cnt = ks => ks.reduce((o, k) => (o[Z[k].st]++, o), { up: 0, in: 0, dn: 0, na: 0 }), A = cnt(U);
    const hot = TH.filter(t => t.zones.some(k => swHot(Z[k]))), hz = U.filter(k => swHot(Z[k])), Tn = U.map(k => Z[k].T).find(ok), th = TH.find(t => t.key === S.sx) || null;
    const age = M.run ? Math.floor((Date.now() - Date.parse(M.run + "T00:00:00Z")) / 864e5) : null, late = age != null && age > 10;      // 주 1회 갱신 — 열흘 넘게 안 바뀌면 멈춘 것
    const nm = k => esc(sxNm(Z[k])), sg = z => `${SXS[z.st][1]} ${epP(z.pct, 0)}`;
    const hl = hz.length ? `<b>이상 변화 감지 — ${hot.map(t => esc(t.name)).join(" · ")}</b><span>${hz.map(k => `${nm(k)} ${sg(Z[k])}`).join(", ")}</span>`
      : A.in ? `<b>뚜렷한 이상 변화 없음</b><span>${A.in}곳이 평년 범위 안이에요${A.na ? `. 판정 불가 ${A.na}곳은 자료가 부족한 것이고, 이상이 없다는 뜻이 아니에요` : ""}</span>`
        : `<b>판정할 자료가 부족해요</b><span>최근 ${M.win}일 유효 관측이 모자라요. 이상이 없다는 뜻이 아니에요</span>`;
    const card = t => { const c = cnt(t.zones), v = t.zones.map(k => Z[k].pct).filter(ok), m = swMed(v), n = t.zones.length, on = th === t, Tt = t.zones.map(k => Z[k].T).find(ok);
      const hs = t.zones.filter(k => swHot(Z[k])), st = c.up && c.dn ? "mx" : c.up ? "up" : c.dn ? "dn" : c.in ? "in" : "na", al = st !== "in" && st !== "na";
      const chip = st === "mx" ? `<span class="sx-chip up">▲▼ 이상 변화</span>` : `<span class="sx-chip ${st}">${SXS[st][1]} ${SXS[st][0]}</span>`, top = hs.slice().sort((a, b) => Math.abs(Z[b].pct) - Math.abs(Z[a].pct))[0];
      const say = st === "na" ? "유효 관측이 부족해 판정하지 않았어요" : al ? (n > 1 ? `${n}곳 중 ${hs.length}곳이 평년 범위 밖${st === "mx" ? `(▲${c.up} ▼${c.dn})` : ""} · 중앙값 ${epP(m, 1)}` : "평년 범위를 벗어났어요")
        : `${c.na ? `${c.in}곳은 범위 안, ${c.na}곳은 판정 불가예요` : `${n > 1 ? `${c.in}곳 모두 ` : ""}범위 안이에요`}`;
      const g = st === "na" ? `<span class="sw-g na">최근 ${M.win}일 유효 관측 부족</span>`
        : `<span class="sw-g"><i class="t" style="left:${swPos(-Tt / (1 + Tt / 100))}%;right:${(100 - swPos(Tt)).toFixed(1)}%"></i><i class="c"></i>${t.zones.filter(k => ok(Z[k].pct)).map(k => `<i class="z ${Z[k].st}" style="left:${swPos(Z[k].pct)}%"></i>`).join("")}${n > 1 && ok(m) ? `<i class="m" style="left:${swPos(m)}%"></i>` : ""}</span><span class="sw-ax"><i>◀ 감소</i><i>평년</i><i>증가 ▶</i></span>`;
      return `<button type="button" class="sw-c${on ? " on" : ""}${al ? " al" : ""}${st === "na" ? " na" : ""}" data-ec="sx:${t.key}" aria-expanded="${on}"><span class="h"><b>${esc(t.name)}</b>${chip}</span>
        <span class="v">${top ? `<b class="num">${SXS[Z[top].st][1]} ${epP(Z[top].pct, 1)}</b><small>${nm(top)}</small>` : ok(m) ? `<b class="num">${epP(m, 1)}</b><small>${n > 1 ? `${v.length}곳 중앙값` : nm(t.zones[0])}</small>` : `<b class="x">—</b><small>값 없음</small>`}</span>${g}
        ${st === "na" ? "" : `<span class="r">평년 변동 범위 <b>${swRng(Tt)}</b></span>`}<span class="s">${say}</span><span class="go">${on ? "지역별 상세 접기" : "지역별 상세 보기"}</span></button>`; };
    const warn = t => { const W = SWW[t.key], X = swX(t.key, alt);
      return `<div class="sw-al"><h5>${esc(t.name)} <small>이상 변화 해석 · 가능성이고 단정이 아니에요</small></h5>${t.zones.filter(k => swHot(Z[k])).map(k => { const z = Z[k], up = z.st === "up", nat = SWN[k] || "중국";
        const eff = !up && SWN[k] && (t.key === "steel" || t.key === "chem") ? "이 지역 설비의 감산·보수라면 해당 기업의 출하가 줄 수 있어요" : W[z.st][1];
        return `<dl class="sw-dl"><div><dt>① 무엇이 달라졌나</dt><dd>${sxNm(z).startsWith(nat) ? "" : nat + " "}${nm(k)}의 주변 대비 NO₂가 평년보다 <em>${SXS[z.st][1]} ${Math.abs(z.pct).toFixed(1)}% ${up ? "높아요" : "낮아요"}</em> <small>변동 범위 ${swRng(z.T)} · 유효 ${z.n}일</small></dd></div>
          <div><dt>② 가능한 원인</dt><dd>${W[z.st][0]} — 위성만으로는 구분할 수 없어요${TH.filter(x => x.zones.includes(k)).length > 1 ? `<small>이 지역은 ${TH.filter(x => x.zones.includes(k)).map(x => esc(x.name)).join("과 ")} 산업권이 겹쳐 있어 어느 쪽 변화인지도 구분할 수 없어요</small>` : ""}</dd></div><div><dt>③ 영향 범위</dt><dd>${nat} · ${esc(W.th)} 테마 — ${eff}</dd></div></dl>`; }).join("")}
        <dl class="sw-dl"><div><dt>④ 확인할 지표</dt><dd>${W.chk}</dd></div>
        <div><dt>⑤ 교차 확인</dt><dd><span class="sw-x">${X.map(r => `<i${r[1] ? "" : ' class="no"'}>${esc(r[0])} <b>${r[1] || "자료 없음"}</b>${r[1] && r[2] ? ` <small>${esc(swD(r[2]))}</small>` : ""}</i>`).join("")}</span>
        <small>수집 중인 값을 그대로 옮긴 거예요. 위 가능성과 같은 방향인지는 <b>확인 필요</b> — 자동 판정은 검증 전이에요.</small></dd></div></dl></div>`; };
    const detail = t => { const zk = t.zones, zs = zk.includes(S.sy) ? S.sy : (zk.find(k => Z[k].st !== "na") || zk[0]), Dv = Object.assign({}, D, { zones: Object.fromEntries(U.map(k => [k, Z[k]])) }), X = SWX, pos = p => Math.max(1.5, Math.min(98.5, 50 + p / X * 50)).toFixed(1), mp = sxMap(Dv, zk);
      const row = k => { const z = Z[k];
        const bar = z.st === "na" ? `<span class="sx-b na">유효 관측 ${z.n}일 · 비교할 지난 해 ${z.pri.length}개 — 판정하기엔 부족해요</span>`
          : `<span class="sx-b"><i class="t" style="left:${pos(-z.T / (1 + z.T / 100))}%;right:${(100 - pos(z.T)).toFixed(1)}%"></i><i class="c"></i>${z.pri.map(p => `<i class="y" style="left:${pos((p[1] / z.norm - 1) * 100)}%" title="${p[0]}년 같은 기간 ${p[1].toFixed(2)}배"></i>`).join("")}<i class="d ${z.st}" style="left:${pos(z.pct)}%"></i></span>`;
        return `<button type="button" class="sx-r${k === zs ? " on" : ""}" data-ec="sy:${k}"><span class="h"><b>${esc(z.name)}</b>${sxChip(z.st)}</span>
          <span class="v">${z.R == null ? "최근 90일 관측 없음" : `주변의 <b>${z.R.toFixed(2)}배</b>${ok(z.norm) ? ` · 평년 ${z.norm.toFixed(2)}배 · <em class="${z.st}">${epP(z.pct, 0)}</em>` : ""}`}</span>${bar}
          <small>${esc(z.ind)} · ${esc(z.reg)} · 유효 ${z.n}일/${M.win}일</small></button>`; };
      const cell = v => ok(v) ? epP(v, 0) : `<span class="x">부족</span>`;
      return `<div class="sw-dt">${epHead(`${esc(t.name)} — 지역별 상세 관측`, `${SXF[t.fit][1]} 농도는 바람·기온·교통량에도 움직이니 공장 가동률이나 생산량으로 읽으면 안 돼요.`)}
        <div class="${mp.includes('class="pt ') ? "sx-2" : "sw-1"}">${mp.includes('class="pt ') ? mp : `<p class="oe-t">이 산업권은 동아시아 지도 밖이라 지도를 생략했어요.</p>`}<div class="sx-rs">${zk.map(row).join("")}<p class="sx-cap"><span class="sx-sc"><i>−${X}%</i><i>평년</i><i>+${X}%</i></span>가운데 선 = 평년 · 옅은 띠 = 평년 변동 범위 · 작은 눈금 = 지난 해들 · 큰 점 = 최근 ${M.win}일</p></div></div>
        <div class="sx-3"><div>${epHead(`${esc(Z[zs].name)} — 월별 추세`, "달마다의 주변 대비 농도예요. 유효 관측이 4일 미만인 달은 비워 둬요. 지역 이름을 누르면 바뀌어요.")}${sxChart(Z[zs])}</div>
        <div>${epHead("원자료 변화율(참고)", "지역 상공 농도 자체의 변화예요. 날씨·바람에 크게 흔들려서 판정에 쓰지 않아요.")}
        <div class="sx-tw"><table class="sx-t"><thead><tr><th>지역</th><th>전주</th><th>전월</th><th>전년</th><th>평년(90일)</th></tr></thead><tbody>${zk.map(k => `<tr><th>${nm(k)}</th><td>${cell(Z[k].w7.prev)}</td><td>${cell(Z[k].w30.prev)}</td><td>${cell(Z[k].w30.yoy)}</td><td>${cell(Z[k].rawpct)}</td></tr>`).join("")}</tbody></table></div></div></div>
        <p class="oe-t">전주 = 최근 7일 ÷ 그 앞 7일(유효 3일 이상), 전월·전년 = 최근 30일 ÷ 그 앞 30일·작년 같은 30일(유효 8일 이상). 구름 낀 날이 많으면 '부족'으로 둬요.</p></div>`; };
    const xr = ((D.xc || {}).rows || []).filter(r => !/반도체|2차전지|배터리/.test(r.b)), f2 = v => ok(v) ? (v > 0 ? "+" : v < 0 ? "−" : "") + Math.abs(v).toFixed(2) : "—";
    const fr = D.fire && { ...D.fire, rows: (D.fire.rows || []).filter(r => U.some(k => D.zones[k].name === r[0])) }, C = M.chk;
    return `${epHead("산업활동 조기경보판", `위성이 잰 이산화질소(NO₂, 연료를 태울 때 나오는 기체)가 <b>주변보다 얼마나 짙은지</b>를 지난 해들의 같은 ${M.win}일과 비교해요. 공장 가동률·생산량이 아니에요.`)}
      ${swObs()}
      <div class="sw-hl${hz.length ? " al" : A.in ? "" : " na"}">${hl}</div>
      ${late ? `<p class="ec-warn">⚠ 자동 갱신이 ${age}일째 멈춰 있어요. 아래는 ${esc(md(M.asof))}까지의 값이에요.</p>` : ""}
      <dl class="sw-mt"><div><dt>관측 기준일</dt><dd class="num">${esc(md(M.asof))}</dd></div><div><dt>갱신일</dt><dd class="num">${M.run ? esc(md(M.run)) : "—"}</dd></div><div><dt>관측 산업권</dt><dd>${U.length}곳</dd></div><div><dt>이상 감지</dt><dd>산업 ${hot.length}개 · 지역 ${hz.length}곳</dd></div></dl>
      <div class="sx-st sw-st"><div><b>${A.in}</b><span>● 범위 내</span></div><div><b>${A.up}</b><span>▲ 이상 증가</span></div><div><b>${A.dn}</b><span>▼ 이상 감소</span></div><div><b>${A.na}</b><span>– 판정 불가</span></div></div>
      <div class="sw-cs">${TH.map(card).join("")}</div>
      <p class="oe-t sw-nt">초록은 평년 범위 안이라는 뜻이고 호재가 아니에요. 증가·감소도 그 자체로 호재·악재가 아니에요.</p>
      ${hot.map(warn).join("")}${th ? detail(th) : ""}
      <button type="button" class="oe-more sx-mo" data-ec="more:sxm">${S.more.sxm ? "판정 기준·보정·교차검증 접기" : "판정 기준 · 보정 방법 · 교차검증 · 다른 위성 자료"}</button>
      ${S.more.sxm ? `${epHead("판정 기준은 어떻게 정했나요", "")}<ul class="ec-ul"><li><b>통계로 계산한 운영 기준이에요.</b> 지난 해들(3~4개 해)의 같은 ${M.win}일이 해마다 흔들린 폭의 2배를 넘으면 이상으로 봐요. 지금은 ${swRng(Tn)}이고, 고정된 ±15%가 아니라 갱신할 때마다 다시 계산해요.</li>
        ${C ? `<li><b>과거에 얼마나 자주 벗어났나</b> ${esc(md(C.from))}부터 주마다 다시 판정해 보면 ${C.judged.toLocaleString("en-US")}건 중 ${C.out}건(${(C.out / C.judged * 100).toFixed(1)}%)이 범위 밖이었어요.</li>` : ""}
        ${swObsLi()}</ul>
        ${epHead("어떻게 보정했나요", "")}<ul class="ec-ul"><li><b>구름·눈</b> 품질값 75 이상인 화소만 써요. 그런 화소가 지역 상자의 30%·5개에 못 미치는 날은 버려요.</li><li><b>계절</b> 올해 90일을 지난 해들의 같은 달력 90일과만 비교해요.</li><li><b>날씨·처리 방식 변화</b> 지역 농도를 같은 날 주변 권역 농도로 나눠요. 바람·기온과 자료 처리 판 변경(${esc(Object.keys(M.versions).pop())} 판이 ${esc(md((M.versions[Object.keys(M.versions).pop()] || [])[0]))}부터)처럼 함께 움직이는 요인이 덜어져요.</li><li><b>결측</b> 최근 90일 유효일이 ${M.need}일 미만이거나 비교할 지난 해가 3개 미만이면 '판정 불가'예요.</li><li><b>관측각</b> 따로 보정하지 않았어요. 품질값 기준으로 걸러진 만큼만 반영돼요.</li><li><b>대조 지역</b> 공장이 적은 대조 ${D.control.length}곳: ${D.control.map(k => `${esc(sxNm(Z[k]))} ${epP(Z[k].pct, 0)}`).join(", ")}</li></ul>
        ${epHead("실제 산업 통계와 맞춰 본 결과", `${esc(String(M.first).slice(0, 7))}부터 월별로 비교했어요. 일관되게 앞서는 관계는 확인되지 않았어요 — 그래서 점수·순위에 넣지 않아요.`)}
        <div class="sx-tw"><table class="sx-t"><thead><tr><th>위성 값</th><th>비교 대상</th><th>같은 달</th><th>위성 1개월 먼저</th><th>표본</th></tr></thead><tbody>${xr.map(r => `<tr><th>${esc(r.a)}</th><td class="l">${esc(r.b)}</td><td>${f2(r.r0)}</td><td>${r.lead === undefined || r.lead === null ? "—" : f2(r.lead)}</td><td>${r.n}개월</td></tr>`).join("")}</tbody></table></div><p class="oe-t">${esc((D.xc || {}).note || "")} 세계은행 중국 산업생산·수출 자료는 ${esc(String((D.xc || {}).wb_last || "").replace("M", "년 "))}월까지예요.</p>
        ${epHead("다른 위성 자료", "")}<ul class="ec-ul"><li><b>야간 밝기(NASA Black Marble)</b> 숫자 미확보 — 무료 Earthdata 계정 토큰이 있어야 해요. 공개 지도 그림은 밝기 숫자가 아니고 도심이 하얗게 포화돼 비교에 쓸 수 없어요.</li>${fr && fr.rows.length ? `<li><b>열원(NASA FIRMS)</b> <span>최근 7일(${esc(fr.span)}) 열 감지(NOAA-20 위성):</span> ${fr.rows.map(r => `<span>${esc(sxNm({ name: r[0] }))} ${r[1]}건</span>`).join(", ")}. <span>${esc(fr.zero)}</span> <span>화재·가스 연소 등 원인이 여러 가지라 생산량으로 읽지 않아요. 과거 자료는 무료 키가 필요해서 평년 비교는 아직 못 해요.</span></li>` : ""}<li><b>기상(NASA POWER)</b> 기온·풍속·강수는 받을 수 있어요. 아직 보정에는 쓰지 않았어요.</li></ul>${epSrc(esc(M.source))}` : ""}
      <button type="button" class="oe-more sx-mo" data-ec="more:sxp">${S.more.sxp ? "원본 위성 사진 접기" : "원본 위성 사진 보기(참고)"}</button>
      ${S.more.sxp ? safe(satMap) : ""}
      <p class="oe-t">위성으로 받은 선박 위치 신호(AIS)로 센 통과량은 ${btn("ept:ship", "항만·물류", false)}에서 이미 쓰고 있어요.</p>`;
  }
  /* 카테고리를 펼치면 맨 위에 나오는 한 줄 브리핑(2026-12-25) — 테마별 경제 환경(theme-env)이 개선·악화인 테마 가운데
     '이 칸의 지표가 원인'인 테마만 옮긴다. 점수를 만들지 않는다.
     테마 점수에 연결된 지표가 없는 칸(항만·지정학·유동성)은 지금 상태만 한 줄로 적고 테마를 짚지 않는다. */
  const EPBC = { trade: "trade", retail: "life", hire: "life", house: "life", tank: "fuel", fuel: "fuel", ind: "ind" };
  function epBr(k, alt, D) {
    const I = alt.indicators || {}, st = (alt.geo || {}).state || {}, one = (t, s) => `<div class="ep-b1"><p>${t}</p>${s ? `<small>${s}</small>` : ""}</div>`;
    if (k === "ship") { const c = (st.chokepoints || []).filter(x => ok(x.yoy)), g = st.gscpi || {};
      return c.length ? one(`주요 해협 ${c.length}곳 중 <b>${c.filter(x => x.yoy < 0).length}곳</b>에서 통과 선박이 작년보다 줄었어요${ok(g.v) ? ` · 공급망 압력 <b>${epP(g.v, 2, "")}</b>(0이 평균)` : ""}`, "이 칸의 지표는 테마 점수에 직접 연결돼 있지 않아서 유리한 테마·조심할 테마를 짚지 않아요.") : ""; }
    if (k === "geo") { const G = st.gpr || {}, v = (((alt.geo || {}).validation || {}).georisk || {}).verdict;
      return ok(G.pctl10y) ? one(`지정학 위험 지수는 최근 10년 가운데 <b>${gprW(G.pctl10y)}</b> 수준이에요(${G.pctl10y.toFixed(0)}번째 백분위)`, `지정학에 민감한 테마 순위는 '${esc(v || "검증 전")}' 상태라 테마를 짚지 않아요.`) : ""; }
    if (k === "liq") { const m = (D && D.market) || {}, L = m.liq || {}, R = m.regime || {};
      return L.word ? one(`미국 유동성은 <b>${esc(L.word)}</b>${R.ko ? `, 나스닥은 운영 기준 <b>${esc(R.ko)}</b>` : ""}이에요`, "") : ""; }
    if (!Object.values(EPBC).includes(k)) return "";
    const ek = envK(); if (!ek) return "";
    if (k === "trade") return one(KE("수출입 지표는 테마 상태에 직접 연결돼 있지 않아 유리한 테마·조심할 테마를 짚지 않아요.", "Trade data does not feed the theme states directly, so no theme is singled out here."), "");
    const cat = id => I[id] ? EPBC[epCat(id, I[id])] : /^x_px_|^x_ip_drill/.test(id) ? "fuel" : /^(h_|x_emp_|x_ret_|p_rent|p_crel|q_lease|x_cre)/.test(id) ? "life" : /^(f_|c_|q_(pay|lend|broker|exch|asset|ins)|p_ins|x_(ci|loans|rev|y|curve))/.test(id) ? "" : "ind";
    const pick = (st, d) => EVK.map(ek.at).filter(e => e && e.st === st).map(e => [e, ek.causes(e, 0, d).filter(c => cat(c.id) === k)]).filter(x => x[1].length), up = pick("up", 1), dn = pick("down", -1);
    const row = (c, lab, L) => { const why = [...new Set(L.flatMap(x => x[1].map(y => y.name)))];
      return `<div class="${c}"><b>${lab}</b><p>${L.slice(0, 6).map(x => esc(ek.name(x[0]))).join(" · ")}${L.length > 6 ? KE(` 외 ${L.length - 6}`, ` +${L.length - 6} more`) : ""}<small>${KE("이유", "Why")} — ${why.slice(0, 4).map(esc).join(" · ")}${why.length > 4 ? KE(` · 외 ${why.length - 4}`, ` +${why.length - 4} more`) : ""}</small></p></div>`; };
    if (!up.length && !dn.length) return one(KE("이 칸의 지표가 원인인 개선·악화 테마가 지금은 없어요", "No theme is improving or worsening because of these indicators now"), "");
    return `<div class="ep-b1 g">${up.length ? row("u", KE("＋ 개선", "＋ Improving"), up) : ""}${dn.length ? row("d", KE("！ 악화", "！ Worsening"), dn) : ""}
      <small>${KE("이 칸의 지표가 평소와 달라 경제 환경이 개선·악화로 나온 미국 테마예요. 주가 예측이 아니에요.", "US themes improving or worsening because indicators in this group are unusual. Not a price forecast.")}</small></div>`;
  }
  function satMap() {
    const T = "산업단지 야간 조명 사진", g = satDom();
    if (!Array.isArray(g)) return `<div class="ep-sa">${epHead(T)}${g === "err"
      ? `<div class="ec-note">NASA 지도 서버에서 관측일을 받지 못했어요. 관측일을 확인한 뒤에만 사진을 보여요. <button type="button" class="ec-link" data-ec="retry:sat">다시 불러오기</button></div>`
      : `<div class="ec-note">불러오는 중…</div>`}</div>`;
    const last = g[g.length - 1][1], s = SATS.find(x => x[0] === S.es) || SATS[0], v = S.ev === "norm" || S.ev === "chg" ? S.ev : "now";
    const pd = satPast(g, last), now = v !== "norm" ? satImg(satUrl(s, last)) : null, pa = v !== "now" ? pd.map(d => [d, satImg(satUrl(s, d))]) : [];
    const got = pa.filter(x => x[1].u), busy = (now && now.l) || pa.some(x => x[1].l), bad = (now && now.e) || (v !== "now" && !busy && !got.length);
    const im = u => `<img src="${u}" alt="" width="400" height="300">`, avg = () => got.map((x, i) => `<img src="${x[1].u}" alt="" width="400" height="300"${i ? ` style="opacity:${(1 / (i + 1)).toFixed(4)}"` : ""}>`).join("");
    const msg = t => `<p class="m">${t}</p>`;
    const body = busy ? msg("사진을 불러오는 중…")
      : bad ? msg(v !== "now" && !pd.length ? "비교할 지난해 사진이 이 자료에 없어요." : `이 사진을 받지 못했어요. <button type="button" class="ec-link" data-ec="retry:sat">다시 불러오기</button>`)
      : v === "now" ? im(now.u) : v === "norm" ? avg() : `<div class="a">${avg()}</div><div class="b">${im(now.u)}</div>`;
    const dts = got.map(x => x[0]).join(" · ");
    const cap = busy || bad ? "" : v === "now" ? `<p class="ep-sac"><span>관측일</span> <b class="num">${last}</b></p>`
      : v === "norm" ? `<p class="ep-sac"><span>같은 날 사진 ${got.length}장을 겹친 평균</span> <b class="num">${dts}</b></p>`
      : `<p class="ep-k ep-sak"><span><i class="r"></i>지금이 더 밝은 곳</span><span><i class="c"></i>평소가 더 밝았던 곳</span><span><i class="w"></i>비슷한 곳</span></p><p class="ep-sac"><span>지금</span> <b class="num">${last}</b></p><p class="ep-sac"><span>평소</span> <b class="num">${dts}</b></p><p class="oe-t">색은 두 사진의 밝기 차이를 겹쳐 보인 것이에요. 바다나 산처럼 어두운 곳의 옅은 색은 배경 밝기 차이이고, 아주 밝은 곳은 두 사진 모두 흰색이라 차이가 보이지 않아요.</p>`;
    return `<div class="ep-sa">${epHead(T, "밤에 위성이 찍은 불빛이에요. 지역을 고르고 현재, 평소, 변화를 눌러 비교해요.", seg([btn("ev:now", "현재", v === "now"), btn("ev:norm", "평소", v === "norm"), btn("ev:chg", "변화", v === "chg")]))}
      ${seg(SATS.map(x => btn("es:" + x[0], x[1], x === s)))}
      <p class="ep-sat"><b>${s[1]}</b><span>${s[2]}</span><span>사진 세로 약 ${Math.round(s[5] * 222)}km</span></p>
      <div class="ep-sav${v === "chg" && !busy && !bad ? " chg" : ""}" role="img" aria-label="야간 조명 위성 사진">${body}</div>${cap}
      <p class="oe-t">눈으로 비교하는 사진이고 밝기 수치나 변화율은 계산하지 않았어요. 눈이 쌓였는지, 위성이 본 각도, 구름을 메운 날짜에 따라서도 달라 보여요. 생산량이나 가동률을 추정하지 않고 테마 점수와 순위에도 쓰지 않아요.</p>
      ${epSrc(`NASA 블랙 마블 야간 조명(NOAA-20 위성, 달빛과 구름을 보정하고 가려진 곳은 가장 최근의 맑은 날 관측으로 메운 자료) · NASA GIBS 제공 · 가장 최근 관측일 ${last}`)}</div>`;
  }
  /* ── 주제별 뉴스 보도량 보완(2026-12-24) — CI는 공유 IP라 GDELT 요청 한도(429)에 자주 걸려 주제가 며칠씩 묵는다.
     전문가 '지정학' 칸을 펼쳤을 때 이틀 넘게 묵은 주제만 이 기기가 GDELT에 직접 묻는다(GDELT가 브라우저 호출을 허용: CORS *).
     요청 제한: 한 번에 하나, 응답 뒤 6.5초 쉬고 다음(GDELT 안내는 5초에 1회), 주제당 6시간에 한 번(localStorage), 한 번이라도
     실패하면 멈추고 30분 쉰다, 화면이 가려져 있으면 보내지 않는다. 표시 전용 — 저장 파일·점수·순위·쉬운 풀이의 문장은 그대로다.
     검색어는 tools/econ-daily.py GDELT_Q와 같아야 한다(tools/test-gdelt-queries.py가 지킨다). 계산도 그쪽과 같다. ── */
  const GDQ = { conflict: '(airstrike OR "missile attack" OR "military strike")', sanction: "(sanctions OR embargo)", tariff: '(tariff OR tariffs OR "trade war")', sealane: '("red sea" OR "strait of hormuz" OR "suez canal" OR "panama canal")',
    taiwan: '"taiwan strait"', cyber: "(cyberattack OR ransomware)", drone: '("drone attack" OR "drone strike")', energy: '("oil supply" OR "gas supply" OR opec)' };
  const GD = { c: null, run: 0 };
  const gdC = () => { if (!GD.c) { try { GD.c = JSON.parse(localStorage.getItem("ec_gd1") || "{}") || {}; } catch (e) { GD.c = {}; } } return GD.c; };
  const gdPut = () => { try { localStorage.setItem("ec_gd1", JSON.stringify(GD.c)); } catch (e) { /* 저장을 못 해도 화면은 그대로 */ } };
  function gdCalc(j) {
    const s = ((((j || {}).timeline || [])[0] || {}).data || []).map(x => [String(x.date).slice(0, 8), +x.value]).filter(x => /^\d{8}$/.test(x[0]) && isFinite(x[1])).sort((a, b) => a[0] < b[0] ? -1 : 1);
    if (s.length < 30) return null;
    const iso = d => d.slice(0, 4) + "-" + d.slice(4, 6) + "-" + d.slice(6), last = iso(s[s.length - 1][0]), avg = a => a.reduce((t, x) => t + x[1], 0) / a.length;
    const cut = new Date(Date.parse(last) - 7 * 864e5).toISOString().slice(0, 10).replace(/-/g, ""), B = s.filter(x => x[0] <= cut).slice(-180), base = B.length ? avg(B) : 0, r7 = avg(s.slice(-7));
    if (!(base > 0)) return null;
    const roll = [];
    for (let i = 6; i < s.length; i++) roll.push([iso(s[i][0]), +avg(s.slice(i - 6, i + 1)).toFixed(4)]);
    return { last, v7: +r7.toFixed(4), base: +base.toFixed(4), ratio: +(r7 / base).toFixed(2), days: s.length, bn: B.length, spark: roll.slice(-120).filter((x, i) => i % 2 === 0) };
  }
  const gdOld = () => new Date(Date.now() - 2 * 864e5).toISOString().slice(0, 10);
  const gdMerge = L => { const c = gdC(); return L.map(x => { const f = c[x.key]; return f && f.last > (x.last || "") ? Object.assign({}, x, f, { live: 1 }) : x; }); };
  function gdKick(L) {
    const c = gdC(), now = Date.now(), lim = gdOld();
    if (GD.run || typeof fetch !== "function" || (c._hold && now < c._hold)) return;
    const q = L.filter(x => GDQ[x.key] && (x.last || "") < lim && !(c[x.key] && now - c[x.key].t < 6 * 36e5)).sort((a, b) => (a.last || "") < (b.last || "") ? -1 : 1).map(x => x.key);
    if (!q.length) return;
    GD.run = 1;
    const step = () => {
      const k = q.shift();
      if (!k || document.visibilityState === "hidden") { GD.run = 0; satDone(); return; }
      const ctl = typeof AbortController === "function" ? new AbortController() : null, tm = ctl ? setTimeout(() => ctl.abort(), 40000) : 0;
      fetch("https://api.gdeltproject.org/api/v2/doc/doc?query=" + encodeURIComponent(GDQ[k]) + "&mode=timelinevol&format=json&timespan=6m", ctl ? { referrerPolicy: "no-referrer", signal: ctl.signal } : { referrerPolicy: "no-referrer" })
        .then(r => { if (!r.ok) throw 0; return r.json(); })
        .then(j => { const v = gdCalc(j); if (!v) throw 0; v.t = Date.now(); c[k] = v; gdPut(); if (tm) clearTimeout(tm); satDone(); setTimeout(step, 6500); },
          () => { if (tm) clearTimeout(tm); c._hold = Date.now() + 18e5; gdPut(); GD.run = 0; satDone(); });
    };
    step();
  }
  const epStrait = { "Malacca Strait": "말라카해협", "Taiwan Strait": "대만해협", "Korea Strait": "대한해협", "Luzon Strait": "루손해협", "Cape of Good Hope": "희망봉", "Suez Canal": "수에즈운하", "Bab el-Mandeb Strait": "바브엘만데브(홍해 입구)", "Panama Canal": "파나마운하", "Strait of Hormuz": "호르무즈해협", "Bosporus Strait": "보스포루스해협" };
  const EPG = { USA: "미국", CHN: "중국", TWN: "대만", KOR: "한국", JPN: "일본", RUS: "러시아", UKR: "우크라이나", ISR: "이스라엘", SAU: "사우디아라비아", TUR: "튀르키예", IND: "인도", DEU: "독일" };
  const epBase = (c, y) => { const v = y ? c.ly7 : c.avg23, r = y ? c.yoy : c.vs2023; return ok(v) ? v : ok(r) && r > -99 ? c.n7 / (1 + r / 100) : null; };
  /* ── 금융산업·수익성(전문가 전용 · 관측용) — 공식 산업 통계의 값과 증감만 쓴다. 테마 점수·순위·신호에는 넣지 않는다.
     [키] = [이름, 단위(p 비율% · b 금액 10억 달러), 늘면 업계에 +1 유리 / −1 불리 / 0 판단 안 함, 비슷함으로 보는 폭, 뜻, 출처] ── */
  const FDIC_ = "미국 예금보험공사(FDIC) 은행 분기 보고서", QSS_ = "미국 인구조사국 분기 서비스업 조사", FED_ = "연준 은행 대출 연체·상각률";
  const FIN = {
    roe: ["자기자본이익률(ROE)", "p", 1, .3, "은행이 주주 돈 100원으로 1년에 몇 원을 벌었는지예요.", FDIC_],
    roa: ["총자산이익률(ROA)", "p", 1, .03, "은행이 가진 자산 100원으로 1년에 몇 원을 벌었는지예요.", FDIC_],
    nim: ["순이자마진(NIM)", "p", 1, .05, "빌려주고 받은 이자에서 예금 이자를 뺀 몫이에요. 은행의 기본 수입원이에요.", FDIC_],
    eff: ["비용수익비율", "p", -1, .5, "100원을 버는 데 쓴 비용이에요. 낮을수록 효율이 좋아요.", FDIC_],
    npl: ["부실채권비율", "p", -1, .04, "빌려준 돈 가운데 90일 넘게 못 받았거나 이자를 못 받는 대출의 비율이에요.", FDIC_],
    nco: ["대손율", "p", -1, .03, "빌려준 돈 가운데 못 받을 것으로 보고 손실로 처리한 비율이에요(1년 기준).", FDIC_],
    cet1: ["보통주자본비율(CET1)", "p", 1, .2, "손실을 버틸 수 있는 가장 단단한 자본의 비율이에요. 위험가중자산을 신고한 은행만 모아 계산해요.", FDIC_],
    bis: ["총자본비율(BIS)", "p", 1, .2, "보통주자본에 나머지 규제 자본까지 더한 비율이에요. 규제 최소 기준은 8%예요.", FDIC_],
    carddel: ["카드 연체율", "p", -1, .05, "카드 대금을 30일 넘게 못 갚은 비율이에요(계절 영향 제거).", FED_],
    cardco: ["카드 상각률", "p", -1, .05, "카드 대금 가운데 못 받을 것으로 보고 손실로 처리한 비율이에요(계절 영향 제거, 1년 기준).", FED_],
    croe: ["카드 전문은행 ROE", "p", 1, .5, "카드 대출이 주력인 은행만 모은 자기자본이익률이에요. 은행 수가 적어 한 곳의 합병이나 손실에도 크게 흔들려요.", FDIC_],
    cardloan: ["카드 대출 잔액", "b", 0, 1, "은행 전체의 카드 대출 잔액이에요. 늘면 이자 수입도 늘지만 못 받을 돈도 늘 수 있어요.", FDIC_],
    pay: ["결제 지원 업종 매출", "b", 1, 1, "카드 결제 처리, 송금, 대출 중개처럼 금융 거래를 돕는 업종의 분기 매출이에요. 비자·마스터카드 한 회사의 실적이 아니에요.", QSS_],
    lend: ["비은행 대출 업종 매출", "b", 1, 1, "예금을 받지 않는 대출 회사(할부·카드·소비자 금융)의 분기 매출이에요. 이자가 올라도 매출이 늘어요.", QSS_],
    broker: ["증권·중개 매출", "b", 1, 1, "투자은행과 증권 중개 업종의 분기 매출이에요.", QSS_],
    asset: ["자산운용·자문 매출", "b", 1, 1, "자산운용과 투자 자문 업종의 분기 매출이에요. 주가가 오르면 수수료도 늘어요.", QSS_],
    exch: ["거래소 매출", "b", 1, 1, "증권·상품 거래소의 분기 매출이에요.", QSS_],
    trade: ["은행 트레이딩 수익", "b", 1, 3, "은행이 주식·채권·환율을 사고팔아 번 돈이에요. 분기마다 크게 흔들려요.", FDIC_],
    ins: ["보험사 매출", "b", 1, 1, "보험료와 투자 수입을 합친 분기 매출이에요. 얼마나 남겼는지는 알 수 없어요.", QSS_],
    insag: ["보험 대리·중개 매출", "b", 1, 1, "보험 대리점과 중개사의 분기 매출이에요.", QSS_] };
  const FING = { roe: "자기자본 대비 수익성", roa: "전체 자산 대비 수익성", nim: "이자로 버는 몫", eff: "경영 효율성", npl: "못 받는 대출", nco: "대출 손실 수준", cet1: "보통주자본 건전성", bis: "전체 규제자본 건전성", carddel: "30일 넘게 밀린 돈", cardco: "손실로 처리한 돈" };   // 줄마다 붙는 쉬운 말
  const FINT = [["bank", "은행", ["roe", "roa", "nim", "eff", "npl", "nco", "cet1", "bis"], ""],
    ["card", "카드·결제", ["carddel", "cardco", "croe", "cardloan", "pay"], "비자·마스터카드 같은 결제망의 결제액, 해외 결제액, 영업이익률, 주당순이익, 현금흐름"],
    ["sec", "증권", ["broker", "asset", "exch", "trade"], "증권사 ROE, 운용자산, 투자은행 수익"],
    ["ins", "보험", ["ins", "insag"], "보험사 ROE, 합산비율, 보험료 증가율, 투자수익률"],
    ["tech", "핀테크", ["pay", "lend"], "핀테크 회사의 영업이익률, 결제액, 매출 증가율, 현금흐름"]];
  const finQ = q => `${q.slice(0, 4)}년 ${q.slice(5)}분기`;
  /* 한 지표의 지금 값 · 작년 같은 분기 · 지난 분기. 작년 값이 없으면 증감을 만들지 않는다. */
  function finV(d, k) {
    const a = (d.s[k] || []).filter(x => ok(x[1])), n = a[a.length - 1], f = FIN[k]; if (!n || n[0] !== d.meta.asof) return null;      // 기준 분기 값이 없으면 지난 분기로 대신하지 않는다
    const at = q => { const x = a.find(y => y[0] === q); return x ? x[1] : null; }, y = +n[0].slice(0, 4), qn = +n[0].slice(5);
    const ly = at(`${y - 1}Q${qn}`), pq = at(qn > 1 ? `${y}Q${qn - 1}` : `${y - 1}Q4`), P = f[1] === "p", df = b => ok(b) ? P ? n[1] - b : (n[1] / b - 1) * 100 : null, c = df(ly);
    return { k, q: n[0], v: n[1], ly, pq, c, cq: df(pq), dir: !ok(c) ? null : Math.abs(c) < f[3] ? 0 : Math.sign(c), good: !ok(c) || !f[2] ? null : Math.abs(c) < f[3] ? 0 : Math.sign(c) * f[2], a };
  }
  const finN = (k, v) => !ok(v) ? "—" : FIN[k][1] === "p" ? `${v.toFixed(2)}%` : v >= 1e3 ? `${(v / 1e3).toFixed(2)}조 달러` : `${epN(Math.round(v * 10))}억 달러`;
  const finD = (k, c) => FIN[k][1] === "p" ? epP(c, 2, "%p") : epP(c, 1);
  const finS = (k, c) => FIN[k][1] === "p" ? `${Math.abs(c).toFixed(2)}%p` : `${Math.abs(c).toFixed(1)}%`;
  const finI = k => `<button type="button" class="oe-i" data-glp="fin" data-glk="${k}" aria-label="${esc(FIN[k][0])} 설명 보기">ⓘ</button>`;
  /* 한 줄 브리핑 — 실제 값과 작년 대비 방향으로만 문장을 고른다. 위험은 자료에서 확인될 때만 한 문장 붙는다. */
  function finBr(t, X) {
    const up = (x, a, b, c) => !x || x.dir == null ? "" : x.dir > 0 ? a : x.dir < 0 ? b : c, w = (x, nm) => x ? `${nm} <b>${finN(x.k, x.v)}</b>${x.dir == null ? ", 작년 값이 없어 비교하지 않아요" : up(x, `, 작년보다 ${finS(x.k, x.c)} 높아요`, `, 작년보다 ${finS(x.k, x.c)} 낮아요`, ", 작년과 비슷해요")}` : "이번 분기 자료가 아직 없어요";
    const no = nm => `${nm} 자료가 이번 분기에 아직 없어요`, m = (x, nm) => !x ? no(nm + " 매출") : x.dir == null ? `${nm} 매출은 <b>${finN(x.k, x.v)}</b>, 작년 값이 없어 비교하지 않아요` : `${nm} 매출이 작년보다 ${up(x, `<b>${finS(x.k, x.c)}</b> 늘었어요`, `<b>${finS(x.k, x.c)}</b> 줄었어요`, "거의 그대로예요")}`;
    const g = L => { const v = L.filter(x => x && x.good != null).map(x => x.good); return v.length < L.length ? null : v.every(x => x > 0) ? 2 : v.every(x => x < 0) ? -2 : Math.sign(v.reduce((p, x) => p + x, 0)); };
    const J = (x, a, b) => x && x.good === -1 ? `${FIN[x.k][0]}${a} ${finN(x.k, x.ly)}에서 ${finN(x.k, x.v)}로 ${x.dir > 0 ? "올랐" : "내렸"}어요. ${b}` : "";
    let now, why, risk, e;
    if (t === "bank") { const r = X.roe, n = X.nco; now = w(r, "은행의 자기자본이익률은"); e = g([r, n]);
      why = e == null ? "" : r.good > 0 && n.good > 0 ? "수익성은 높아지고 떼인 돈의 비율은 줄어, 은행업 환경은 작년보다 나아요." : r.good > 0 && n.good < 0 ? "수익성은 높아졌지만 떼인 돈의 비율도 늘어, 좋아졌다고만 보기 어려워요." : r.good < 0 && n.good > 0 ? "떼인 돈의 비율은 줄었지만 수익성도 낮아졌어요." : r.good < 0 && n.good < 0 ? "수익성은 낮아지고 떼인 돈의 비율은 늘어, 은행업 환경은 작년보다 나빠요." : !r.good && !n.good ? "수익성과 떼인 돈의 비율이 모두 작년과 비슷해요." : !n.good ? "떼인 돈의 비율은 작년과 비슷해요." : n.good > 0 ? "떼인 돈의 비율은 줄었어요." : "떼인 돈의 비율은 늘었어요.";
      risk = J(X.npl, "이", "못 받는 대출이 늘고 있어요.") || J(X.cet1, "이", "손실을 버티는 여유가 작년보다 줄었어요.") || J(X.nim, "이", "이자로 버는 몫이 줄었어요."); }
    else if (t === "card") { const r = X.carddel, n = X.cardco; now = w(r, "카드 연체율은"); e = g([r, n]);
      why = e == null ? "" : r.good > 0 && n.good > 0 ? "연체와 손실 처리가 함께 줄어, 카드사의 손실 부담은 작년보다 가벼워요." : r.good < 0 && n.good < 0 ? "연체와 손실 처리가 함께 늘어, 카드사의 손실 부담은 작년보다 커요." : r.good < 0 || n.good < 0 ? "연체와 손실 처리가 서로 달라 방향이 분명하지 않아요." : "카드사의 손실 부담은 작년과 비슷하거나 조금 가벼워요.";
      risk = J(X.carddel, "이", "") || J(X.cardco, "이", ""); }
    else if (t === "sec") { const r = X.broker, n = X.asset; now = m(r, "증권·중개"); e = g([r, n]);
      why = e == null ? "" : r.good > 0 && n.good > 0 ? "자산운용 매출도 함께 늘었어요. 얼마나 남겼는지는 업계 통계에 없어요." : r.good < 0 && n.good < 0 ? "자산운용 매출도 함께 줄었어요. 얼마나 남겼는지는 업계 통계에 없어요." : n.good > 0 ? "자산운용 매출은 늘었어요. 얼마나 남겼는지는 업계 통계에 없어요." : n.good < 0 ? "자산운용 매출은 줄었어요. 얼마나 남겼는지는 업계 통계에 없어요." : "자산운용 매출은 작년과 비슷해요. 얼마나 남겼는지는 업계 통계에 없어요.";
      risk = X.trade && X.trade.good === -1 ? `은행의 트레이딩 수익은 작년보다 ${finS("trade", X.trade.c)} 줄었어요.` : X.exch && X.exch.good === -1 ? `거래소 매출은 작년보다 ${finS("exch", X.exch.c)} 줄었어요.` : ""; }
    else if (t === "ins") { const r = X.ins; now = m(r, "보험사"); e = g([r, X.insag]);
      why = !r ? "" : "보험금을 주고 얼마나 남겼는지는 업계 통계에 없어요.";
      risk = r && r.good === -1 ? "보험사 매출이 줄고 있어요." : ""; }
    else { const r = X.pay, n = X.lend; now = m(r, "결제 지원 업종"); e = g([r, n]);
      why = `${n && ok(n.c) ? `비은행 대출 업종 매출은 ${finS("lend", n.c)} ${n.c < 0 ? "줄었" : "늘었"}어요. ` : ""}핀테크만 따로 모은 공식 통계는 없어 가장 가까운 두 업종으로 봐요.`;
      risk = X.pay && ok(X.pay.cq) && X.pay.cq <= -3 ? `결제 지원 업종 매출이 지난 분기보다 ${finS("pay", X.pay.cq)} 줄었어요.` : ""; }
    const sale = t !== "bank" && t !== "card", lab = sale ? e == null ? "비교 불가" : e >= 2 ? "작년보다 늘어남" : e <= -2 ? "작년보다 줄어듦" : "비슷하거나 엇갈림" : e == null ? "판단 안 함" : e >= 2 ? "작년보다 나음" : e <= -2 ? "작년보다 나쁨" : e === 0 ? "비슷하거나 엇갈림" : e > 0 ? "조금 나음" : "조금 나쁨";
    return `<div class="fi-br"><span class="fi-e">${sale ? "업계 매출" : "업계 환경"} <b>${lab}</b><button type="button" class="oe-i" data-glp="fin" data-glk="_env" aria-label="업계 환경 설명 보기">ⓘ</button></span><p>${now}${now && !/요$/.test(now) ? "" : "."}</p>${why ? `<p class="y">${why}</p>` : ""}${risk ? `<small>주의: ${risk.trim()}</small>` : ""}</div>`;
  }
  (window.GLP = window.GLP || {}).fin = b => {
    const d = S.data.fin, k = b.dataset.glk; if (!d || !window.GL) return;
    const box = (t, h) => window.GL.open(b, `<div class="gl-h"><b>${t}</b><button type="button" class="gl-x" aria-label="닫기">×</button></div>${h}`, t);
    if (k === "_env") return box("업계 환경과 매출", `<p>은행과 카드는 수익성과 손실률이, 나머지는 매출이 작년 같은 분기보다 나아졌는지만 보고 정한 말이에요.</p><p>주가가 오른다는 예측이나 매수 추천이 아니에요. 테마 점수와 순위에도 들어가지 않아요.</p>`);
    const f = FIN[k], x = finV(d, k); if (!f || !x) return;
    const a = x.a, vs = a.map(y => y[1]);
    box(f[0], `<p>${f[4]}</p><div class="fi-pop">${spark(a, 300, 84)}<p class="fi-ax"><span>${finQ(a[0][0])}<b>${finN(k, a[0][1])}</b></span><span>${finQ(x.q)}<b>${finN(k, x.v)}</b></span></p></div>
      <p class="gl-ex">이 기간 최저 ${finN(k, Math.min(...vs))}, 최고 ${finN(k, Math.max(...vs))}<br>작년 같은 분기 ${finN(k, x.ly)}<br>지난 분기 ${finN(k, x.pq)} (${finD(k, x.cq)})</p><p class="gl-mut">출처 ${f[5]}${f[5] === QSS_ ? ". 최신 분기는 속보라 나중에 고쳐질 수 있어요. 물가와 계절 영향을 빼지 않은 금액이에요." : ""}</p>`);
  };
  const EPP = {
    ship(alt) {
      const st = (alt.geo || {}).state || {}, y = S.eb !== "23", L = (st.chokepoints || []).filter(c => epStrait[c.name]).map(c => { const b = epBase(c, y), r = y ? c.yoy : c.vs2023; return { name: epStrait[c.name], v: ok(r) ? 100 + r : null, d: epP(r),
        s: `${y ? "작년 하루" : "2023년 하루"} ${b ? epN(+b.toFixed(1)) : "—"}척 → ${esc(md(c.last))} ${epN(c.n7)}척` }; }).filter(r => r.v != null).sort((a, b) => Math.abs(Math.log(b.v / 100 || .01)) - Math.abs(Math.log(a.v / 100 || .01)));
      const t = st.tsa, tb = t && ok(t.yoy) ? t.v7 / (1 + t.yoy / 100) : null;
      return `${epHead("해협별 선박 통과량", "최근 7일 하루 평균이에요. 배 하나가 비교 기준의 10%라서 실제 배 척수는 아니에요.", seg([btn("eb:1y", "작년 같은 주와 비교", y), btn("eb:23", "2023년 평균과 비교", !y)]))}${epKey(y ? "작년 같은 주 = 100" : "2023년 평균 = 100")}${epRows(L, "sh")}${epSrc("IMF PortWatch, 위성으로 받은 선박 위치 신호 집계")}
        ${logistics(alt)}
        ${tb ? epHead("미국 공항 이용객", "검색대를 통과한 사람, 7일 하루 평균") + epKey("작년 같은 주 = 100") + epRows([{ name: "항공 여객", v: t.v7 / tb * 100, d: epP(t.yoy), s: `작년 약 ${epN(Math.round(tb / 1e3) * 1e3)}명 → ${esc(md(t.last))} 약 ${epN(Math.round(t.v7 / 1e3) * 1e3)}명` }], "bk") + epSrc("미국 교통안전청(TSA)") : ""}`;
    },
    sat(alt) { return sxDash(alt); },
    fuel(alt) {
      const I = alt.indicators, px = ((alt.geo || {}).state || {}).prices || {}, tk = [["us_crude_stk", 1, 1e3, "백만 배럴"], ["us_ng_stor", 1, 1, "Bcf"], ["us_crude_prod", 0, 1e3, "백만 배럴/일"]].filter(t => I[t[0]] && I[t[0]].norm5);
      const h = S.ed === "20" ? "20" : "60", P = ["CL=F", "BZ=F", "NG=F", "GC=F", "SI=F", "HG=F", "DX-Y.NYB", "^OVX", "^GVZ"].map(t => px[t]).filter(p => p && ok(p["d" + h])), mx = Math.max(10, ...P.map(p => Math.abs(p["d" + h]))), r = px.ratios;
      const rest = Object.keys(I).filter(i => epCat(i, I[i]) === "fuel");
      return `${tk.length ? epHead("재고와 생산", "지난 5년 같은 주와 비교해요. 재고가 줄어든 이유는 수요 증가일 수도, 공급 차질일 수도 있어요.") + `<p class="ep-k"><span><i class="g"></i>5년 최소~최대</span><span><i class="ln"></i>5년 평균</span><span><i></i>지금</span></p><div class="ep-tks">${tk.map(t => epTank(t[0], I[t[0]], t[1], t[2], t[3], alt)).join("")}</div>` + epSrc("미국 에너지정보청(EIA) 주간 자료, 전략비축유 제외") : epHead("재고와 생산") + epLate("미국 에너지정보청(EIA)")}
        ${P.length ? epHead("가격 변화", "선물은 가장 가까운 만기 기준이에요.", seg([btn("ed:20", "20거래일 전과 비교", h === "20"), btn("ed:60", "60거래일 전과 비교", h === "60")])) + `<div class="ep-l">${P.map(p => `<div class="ep-r"><span class="t"><b>${esc(p.name)}</b><em class="num">${epP(p["d" + h])}</em></span>${epDiv(p["d" + h], mx)}<small>${esc(md(p.last))} ${epN(p.v)}</small></div>`).join("")}</div>
          ${r ? `<p class="oe-t">금/은 비율 ${fx(r.gold_silver, 1)}(60거래일 ${sn(r.gold_silver_d60, 1, "%")}), 구리/금 비율 ×1000 ${fx(r.copper_gold_x1000, 3)}(60거래일 ${sn(r.copper_gold_d60, 1, "%")})</p>` : ""}${epSrc("야후 파이낸스 지연 시세")}` : ""}
        ${epHead("현물 가격과 생산지수", "월간 자료예요. 누르면 36개월 추세와 원자료가 나와요.")}${epKey("작년 같은 달 = 100")}${epInd(alt, rest, "bk")}${epSrc("현물 가격은 미국 에너지정보청(EIA), 생산지수는 연방준비제도(G.17)")}`;
    },
    trade(alt) {
      const I = alt.indicators, E = alt.eu_kr || {}, L = Object.keys(I).filter(i => epCat(i, I[i]) === "trade"), got = L.some(i => ok(I[i].value));
      const eu = f => (E.rows || []).filter(x => x.flow === f).sort((p, q) => (q.value || 0) - (p.value || 0)).map(x => epMon("eu" + f + x.hs, { name: x.name, obs: x.obs, unit: "백만 유로", value: x.value, spark: x.spark }, 1e6, () => epDl([["최근 3개월 전년 대비", sn(x.yoy3, 1, "%")], ["품목 번호(HS)", esc(x.hs)]])));
      const a = eu(1), b = eu(2), all = S.more.epeu;
      return `${a.length ? epHead("EU 27개국의 한국산 수입액", "한국 전체 수출액이 아니에요. 금액이 큰 품목부터 보여요.") + epScope([["무엇을 셌나요", "EU 27개국이 신고한 한국산 상품 수입액"], ["빠진 금액", "미국, 중국 등 EU 밖으로 나간 수출"], ["금액 기준", "유로, EU 국경까지의 운임과 보험료 포함"], ["기준 월", `${epYm(E.rows[0].obs)}, ${esc(md(E.updated))} 갱신`], ["출처", `<a href="https://ec.europa.eu/eurostat/web/international-trade-in-goods/database" target="_blank" rel="noopener noreferrer">유럽통계청 Comext</a> DS-045409`]]) + epKey("작년 같은 달 = 100, 컨테이너 하나가 10%") + epRows(all ? a : a.slice(0, 8), "bx", epMx(a.map(r => r.v))) + moreBtn("epeu", a.length, 8) : epHead("EU 27개국의 한국산 수입액") + epLate("유럽통계청")}
        ${b.length ? epHead("EU 27개국의 한국행 반도체 장비 수출액", "한국의 전체 장비 수입액이 아니에요. EU가 신고한 수출액이고 운임과 보험료는 빠져 있어요.") + epRows(b, "bx") + epSrc("유럽통계청 Comext DS-045409") : ""}
        ${epHead("한국 전체 수출입", got ? "근무일당 금액, 품목 기준 추정" : "")}${got ? epKey("작년 같은 달 = 100") + epInd(alt, L, "bx") : `<p class="oe-t">관세청 품목별 수출입은 공공데이터포털의 무료 서비스 키가 있어야 받을 수 있어요. 키가 들어오면 ${L.length}개 품목이 채워져요.</p>`}`;
    },
    ind(alt) {
      const I = alt.indicators, L = Object.keys(I).filter(i => epCat(i, I[i]) === "ind");
      return `${safe(nuclear)}<p class="oe-t">작년 같은 달을 공장 10개로 놓고 비교해요. 생산지수는 2017년 평균이 100인 지수예요. 누르면 36개월 추세와 원자료가 나와요.</p>${epKey("작년 같은 달 = 100")}
        ${[...new Set(L.map(i => I[i].sub))].map(sb => epHead(esc(sb === "소비" ? "의약품" : sb)) + epInd(alt, L.filter(i => I[i].sub === sb), "fa", epIdx(alt, L))).join("")}
        ${epSrc("연방준비제도 산업생산(G.17), 인구조사국 건설지출")}<p class="oe-t">연준 은행 대출(H.8)은 80MB 파일로만 나와서 매일 받지 않아요.</p>`;
    },
    liq() {
      const d = need("lq"), O = ((S.data.dash || {}).market || {}).opt || {}, spy = O.spy || {};
      if (!d) return wait("lq");
      const X = d.latest || {}, v = k => (X[k] || {}).v, h = ["5", "20", "60"].includes(S.eh) ? S.eh : "20", c = k => ((X[k] || {}).chg || {})[h], C = [["연준 총자산", c("walcl"), "늘면 시중 돈이 늘어요"], ["재무부 계좌(TGA)", -c("tga"), "쌓이면 시중 돈이 줄어요"], ["역레포(ON RRP)", -c("onrrp"), "맡기면 시중 돈이 줄어요"], ["순유동성", c("nl"), "위 세 가지를 더한 결과예요"]], mx = Math.max(1, ...C.map(r => Math.abs(r[1])));
      return `${epHead("순유동성은 이렇게 구성돼요", "연준 총자산에서 재무부 계좌와 역레포에 묶인 돈을 뺀 금액이에요.")}
        <div class="ep-st" role="img" aria-label="연준 총자산을 나눈 막대 · 순유동성 · 재무부 계좌(TGA) · 역레포(ON RRP)"><i style="flex:${v("nl")}"></i><i class="b" style="flex:${v("tga")}"></i><i class="c" style="flex:${v("onrrp")}"></i></div>
        <dl class="ep-sl"><div><dt><i></i>순유동성</dt><dd class="num">${usd(v("nl"))}${typeof kwTag === "function" ? kwTag(wonB(v("nl"), (d.meta || {}).asof)) : ""}</dd></div><div><dt><i class="b"></i>재무부 계좌(TGA)</dt><dd class="num">${usd(v("tga"))}${typeof kwTag === "function" ? kwTag(wonB(v("tga"), (d.meta || {}).asof)) : ""}</dd></div><div><dt><i class="c"></i>역레포(ON RRP)</dt><dd class="num">${usd(v("onrrp"))}${typeof kwTag === "function" ? kwTag(wonB(v("onrrp"), (d.meta || {}).asof)) : ""}</dd></div></dl>
        ${epHead("무엇이 늘리고 줄였나요", "가운데보다 오른쪽이면 시중 돈을 늘렸고 왼쪽이면 줄였어요.", seg([["5", "5거래일"], ["20", "20거래일"], ["60", "60거래일"]].map(([k, n]) => btn("eh:" + k, n, h === k))))}
        <div class="ep-l">${C.map((r, i) => `<div class="ep-r${i === 3 ? " sum" : ""}"><span class="t"><b>${r[0]}</b><em class="num">${r[1] > 0 ? "+" : r[1] < 0 ? "−" : ""}${usd(Math.abs(r[1]))}</em></span>${epDiv(r[1], mx)}<small>${r[2]}</small></div>`).join("")}</div>
        ${epSrc(`연준 H.4.1, 재무부 일일 현금표, 뉴욕 연은. 기준 ${esc(md((d.meta || {}).asof))}`)}
        ${ok(spy.vix) && ok(spy.vix_pctl) ? epHead("시장 변동성(VIX)", "S&amp;P500 옵션으로 잰 예상 흔들림이에요.") + `<div class="ep-r"><span class="t"><b>${spy.vix.toFixed(2)}</b><em class="num">${Math.round(spy.vix_pctl)}백분위</em></span><span class="ep-p"><i style="left:${spy.vix_pctl}%"></i></span><small>${esc(md((O.vol || {}).asof || O.session))} 기준. 최근 1년에서 0이 가장 낮고 100이 가장 높아요</small></div>` : ""}
        ${lqTable(d)}<p class="oe-t">국면 판정과 2년 추세 그래프, 재무부 자금 흐름은 아래 ${btn("go:aL", "유동성 상세 추적", false)}에 있어요.</p>`;
    },
    fin() {
      const d = need("fin"); if (!d) return wait("fin");
      const t = FINT.find(x => x[0] === S.epf) || FINT[0], X = {}; t[2].forEach(k => { X[k] = finV(d, k); });
      const src = [...new Set(t[2].map(k => FIN[k][5]))];
      return `<div class="oe-seg fi-t" role="group" aria-label="금융 업종">${FINT.map(([k, n]) => btn("epf:" + k, n, k === t[0])).join("")}</div>
        ${finBr(t[0], X)}
        <div class="fi-l">${t[2].map(k => { const x = X[k], [nm, ab] = FIN[k][0].replace(")", "").split("("); if (!x) return `<div class="fi-r"><span class="n"><b>${nm}</b><small>이번 분기 자료 없음</small></span></div>`;
          return `<div class="fi-r"><span class="n"><b>${nm}${finI(k)}</b><small>${k === "croe" ? `은행 ${d.meta.cards}곳 합계` : [ab, FING[k]].filter(Boolean).join(", ")}</small></span>${spark(x.a.slice(-12), 66, 28)}<span class="v num"><b>${finN(k, x.v)}</b><small>작년보다 ${ok(x.c) ? finD(k, x.c) : "비교 불가"}</small></span></div>`; }).join("")}</div>
        ${t[3] ? `<p class="fi-no"><b>자료 없음</b>${t[3]}. 회사별 공시에만 있어 비워 뒀어요.</p>` : ""}
        <p class="ep-s">${finQ(d.meta.asof)} 기준, ${t[0] === "bank" ? `미국 은행 ${epN(d.meta.banks)}곳을 합한` : "미국 산업 전체"} 통계예요. 개별 회사 실적이 아니에요. 금융·보험 고용은 '소비·고용·주택'에 있어요.<br>출처 ${src.join(", ")}</p>`;
    },
    geo(alt) {
      const st = (alt.geo || {}).state || {}, g = st.gpr, y = S.eg !== "1y", R = (st.gpr_c || []).map(c => { const b = y ? c.avg10 : c.ly; return { id: "gc" + c.c, name: EPG[c.c] || c.c, v: b ? c.v / b * 100 : null, d: b ? `${(c.v / b).toFixed(2)}배` : "—", s: `${y ? "10년 평균" : "작년 같은 달"} ${epN(b)}% → ${epYm(c.last)} ${epN(c.v)}%`, more: () => spark(c.spark, 340, 76) }; }).filter(r => r.v != null).sort((a, b) => b.v - a.v);
      const G0 = st.gdelt || [], GM = gdMerge(G0), gh = gdC()._hold > Date.now() && GM.some(x => (x.last || "") < gdOld());
      gdKick(G0);
      const gd = GM.filter(x => ok(x.ratio)).map(x => ({ id: "gd" + x.key, name: esc(x.name), v: x.ratio * 100, d: `${x.ratio.toFixed(2)}배`, s: x.live ? `${esc(md(x.last))}까지 7일 평균, 그 전 ${x.bn}일 평균과 비교 · 이 기기가 방금 받은 값` : `${esc(md(x.last))}까지 7일 평균, 그 전 180일 평균과 비교`, more: () => spark(x.spark, 340, 76) })).sort((a, b) => b.v - a.v), no = GM.filter(x => !ok(x.ratio));
      const N = need("bn");
      return `${g ? epHead("세계 지정학 위험", "전쟁과 테러, 군사 긴장을 다룬 신문 기사 비중으로 만든 지수예요.") + epKey("1985~2019년 평균 = 100") + epRows([["전체, 최근 7일", g.ma7], ["전체, 최근 30일", g.ma30], ["실제 행동, 최근 30일", g.act30], ["위협 발언, 최근 30일", g.threat30]].filter(r => ok(r[1])).map(([n, v]) => ({ name: n, v, d: epN(v), s: `${esc(md(g.last))}까지` })), "bk") + `<p class="oe-t">30일 평균은 최근 10년에서 ${fx(g.pctl10y, 0)}백분위예요. 하루 값은 ${fx(g.v, 0)}이에요.</p>` : ""}
        ${R.length ? epHead("나라별 위험", "그 나라의 위험을 다룬 기사 비중이에요. 기준은 그 나라 자신의 과거예요.", seg([btn("eg:10", "10년 평균과 비교", y), btn("eg:1y", "작년 같은 달과 비교", !y)])) + epKey(y ? "10년 평균 = 1배" : "작년 같은 달 = 1배") + epRows(R, "bk") : ""}${g ? epSrc("Caldara &amp; Iacoviello(2022) 지정학 위험 지수") : ""}
        ${gd.length ? epHead("주제별 뉴스 보도량", "보도가 늘었다는 뜻이고 사건이 늘었다는 뜻은 아니에요.") + epKey("평소 = 1배") + epRows(gd, "bk") + (no.length ? `<p class="oe-t">${no.map(x => `${esc(x.name)}(${esc(x.status || "자료 없음")})`).join(", ")}</p>` : "") + (GD.run ? `<p class="oe-t">날짜가 오래된 주제를 이 기기가 GDELT에서 하나씩 받고 있어요. 받는 대로 바뀌어요.</p>` : gh ? `<p class="oe-t">GDELT가 지금 요청을 받지 않아요. 30분 뒤에 다시 받아 보고, 그때까지는 저장된 값을 마지막 날짜와 함께 보여요.</p>` : "") + epSrc("GDELT Project") : ""}
        ${N ? epHead("많이 늘어난 뉴스") + oeNewsTop(N) : wait("bn")}${geoBlock(alt)}`;
    },
    life(alt) {
      const I = alt.indicators, f = t => Object.keys(I).filter(i => epCat(i, I[i]) === t), key = epKey("작년 같은 달 = 100");
      return `${epHead("소매판매", alt.meta && alt.meta.retail_real === false ? "물가 자료를 못 받아 전체도 명목 금액이에요." : "전체는 물가를 뺀 실질 금액, 업종별은 명목 금액이에요.")}${key}${epInd(alt, f("retail"), "bk")}<ul class="ec-ul ec-mut">${((alt.retail_inventory || {}).notes || []).map(x => `<li>${esc(x)}</li>`).join("")}</ul>
        ${epHead("주택")}${key}${epInd(alt, f("house"), "ho")}${epHead("고용")}${key}${epInd(alt, f("hire"), "bk")}${hiring(alt)}`;
    },
    meta: alt => `${sub("ep-rank", KE("테마별 경제 환경", "Economic backdrop by theme"), "", () => envList(), true)}${sub("ep-esrc", KE("경제 환경 자료 출처와 발표 주기", "Backdrop data sources and release dates"), "", () => envSrc())}${sub("ep-old", KE("기존 실물경제 순위", "Existing real economy ranking"), KE("히트맵과 교차 비교에 쓰는 순위", "Used by the heatmap and cross-check"), () => econRank(alt))}${sub("ep-how", KE("기존 순위 계산 방법", "How the existing ranking works"), "", () => method(alt))}${sub("ep-srcs", "자료 상태와 출처", "", () => sources(alt))}`
  };
  function epCat(i, x) {
    if (x.cat === "trade" || x.cat === "retail") return x.cat;
    if (x.cat === "hiring") return "hire";
    if (x.norm5) return "tank";                      // 재고·생산은 5년 범위 그림에서 보여 준다
    return x.sub === "주택" ? "house" : x.sub === "에너지" || i === "us_ip_gold" || i === "us_ip_copper" ? "fuel" : "ind";
  }
  /* 개요 맨 위 — 두 줄 브리핑과 테마별 경제 환경(2026-12-26 사용자 승인). 문장은 초보자 화면과 같은 판정(OE_HL·vixB·gprW)이다.
     100점 점수는 없앴다. 상태는 개선·평소 수준·악화·자료 부족 네 가지뿐이고, 평소와 달라진 원인만 적는다(주가 예측 아님). */
  const EVG = ((window.__envKit || {}).G || []).map(g => [KE(g[0], g[1]), g[2]]), EVK = EVG.flatMap(g => g[1].split(" ")), EVC = { up: "g", mid: "m", down: "b", na: "x" };
  const envN = k => ["up", "mid", "down", "na"].map(s => [k.word(s), EVC[s], EVK.map(k.at).filter(e => e && e.st === s)]).filter(x => x[2].length);
  const envBar = G => `<div class="ev-bar" aria-hidden="true">${G.map(x => `<i class="${x[1]}" style="flex:${x[2].length}"></i>`).join("")}</div>`;
  const evN = (k, e) => esc(k.nameS(e));
  function envSum() {
    const k = envK(); if (!k) return wait("env");
    const G = envN(k), M = k.get().meta;
    return `<div class="ep-im ev"><p class="ep-ih"><b>${KE("테마별 경제 환경", "Economic backdrop by theme")}</b><span>${esc(k.K(M.note[0], M.note[1]))}</span></p>${envBar(G)}
      <dl class="ev-g">${G.map(x => `<div class="${x[1]}"><dt><b>${x[0]}</b><span class="num">${x[2].length}${KE("개", "")}</span></dt><dd>${x[2].map(e => `<span>${evN(k, e)}</span>`).join(", ")}</dd></div>`).join("")}</dl>
      <p class="oe-t">${KE("국장 업종은 업종별 통계(관세청 수출입 등)를 아직 모으지 못해 자료 부족이에요.", "Korean sectors: not enough data, because sector statistics such as customs trade data are not collected yet.")}${PRO() ? ` ${btn("ept:meta", KE(`테마 ${EVK.length}개 원인 보기`, `See the causes for ${EVK.length} themes`), false)}` : ""}</p></div>`;
  }
  /* 테마마다 한 줄: 상태와 핵심 원인. 펼치면 평소와 달라진 지표만 실제 값으로 */
  function envRow(k, key) {
    const e = k.at(key); if (!e) return "";
    const c = EVC[e.st], L = k.causes(e), hd = (e.st === "up" ? k.causes(e, 2, 1) : e.st === "down" ? k.causes(e, 2, -1) : L.slice(0, 2)), ar = x => `${esc(x.name)}\u2060<i aria-label="${x.lv}">${x.hi ? "↑" : "↓"}</i>`;
    const line = e.st === "na" ? esc(k.why(e)) : hd.length ? hd.map(ar).join(", ") : KE("평소와 다른 지표가 없어요", "No indicator is unusual"), nm = `<span><b>${esc(k.name(e))}</b><small>${line}</small></span><em>${k.word(e.st)}</em>`;
    if (!L.length) return `<div class="ev-r ${c}" data-evk="${key}"><p class="ev-h">${nm}</p></div>`;
    return `<details class="ev-r ${c}" data-evk="${key}"><summary class="ev-h">${nm}</summary><ul>${L.map(x => `<li><span>${esc(x.name)}<small>${esc(x.val)}, ${esc(x.lv)} (${esc(x.when)})${x.also.length ? `<br>${KE("같은 방향", "Same direction")}: ${x.also.map(esc).join(", ")}` : ""}</small></span><em class="${x.d > 0 ? "g" : "b"}">${x.d > 0 ? KE("좋은 쪽", "Positive") : KE("나쁜 쪽", "Negative")}</em></li>`).join("")}</ul></details>`;
  }
  function envList() {
    const k = envK(); if (!k) return wait("env");
    const D = k.get(), rest = Object.keys(D.th).filter(x => !EVK.includes(x)), g = (t, ks) => `<h5>${t}</h5>${ks.map(x => envRow(k, x)).join("")}`;
    return `<div class="ev"><p class="ev-n">${KE("↑↓는 최근 5년 평소보다 높은지 낮은지예요. 평소 수준인 지표는 적지 않아요.", "↑↓ show above or below the usual 5-year range. Indicators at usual levels are left out.")} ${esc(k.K(D.meta.test[0], D.meta.test[1]))}</p>
      ${EVG.map(([t, ks]) => g(t, ks.split(" ").flatMap(x => x === "financials" ? [x, "fin:bank", "fin:card", "fin:ins"] : [x]))).join("")}${g(KE("그 밖의 테마", "Other themes"), rest)}<p class="ev-n">${KE("갱신", "Updated")} ${esc(md(D.meta.updated))}</p></div>`;
  }
  function envSrc() {
    const k = envK(); if (!k) return wait("env");
    const D = k.get(), w = a => esc(k.K(a[0], a[1])), off = Object.values(D.ind).filter(x => x.off);
    return `<div class="ec-scroll"><table class="ec-tbl"><thead><tr>${[["자료", "Data"], ["기관", "Agency"], ["발표 주기", "Released"], ["최근 자료", "Latest"], ["받은 날", "Fetched"], ["이용 조건", "Terms"]].map(x => `<th>${KE(x[0], x[1])}</th>`).join("")}</tr></thead><tbody>
      ${Object.values(D.src).map(s => `<tr><td><a href="${esc(s.url)}" target="_blank" rel="noopener">${w(s.nm)}</a> <span class="ec-mut num">${s.n}${KE("개", "")}</span></td><td class="ec-mut">${w(s.org)}</td><td>${w(s.cad)}</td><td class="num">${esc(s.last || "—")}</td><td class="num">${esc(md(s.got))}${s.fail ? ` <span class="ec-mut">${KE("이번에 못 받아 앞 자료 사용", "fetch failed, using earlier data")}</span>` : ""}</td><td class="ec-mut">${w(s.lim)}</td></tr>`).join("")}</tbody></table></div>
      <ul class="ec-ul ec-mut"><li>${KE(`지표마다 최근 5년의 자기 값과 견줘 평소보다 높은지 낮은지 봐요. 서로 다른 근거가 ${D.meta.need}개, 종류가 2가지 이상일 때만 상태를 정해요.`, `Each indicator is compared with its own last 5 years. A state needs at least ${D.meta.need} separate sources of evidence of 2 or more kinds.`)}</li><li>${KE("발표가 45일 넘게 늦어지면 그 지표를 빼요. 모자라면 중립이나 악화가 아니라 자료 부족으로 적어요.", "An indicator is dropped when its release is over 45 days late. If too few are left, the theme shows Not enough data, never Usual or Worsening.")}</li>${off.length ? `<li>${KE("지금 뺀 지표", "Dropped now")}: ${off.map(x => w(x.n)).join(", ")}</li>` : ""}</ul>`;
  }
  function oeSum(D, alt) {
    const m = D.market || {}, a = OE_E[(m.econ || {}).label], b = OE_R[(m.regime || {}).level], hl = a != null && b != null ? OE_HL[a][b].join(" ") : plain((m.say || [])[0] || "");
    return `<div class="ep-br"><p>${hl}</p><p>${oeSay(m, 1) || oeSay(m)}</p></div>`;
  }
  /* 전문가 요약(2026-12-27): 핵심 예측 순위 4개 모델 · 긍정·주의 관찰 · 테마별 실물경제 현황(top)과 괴리 분석 및 검증 근거(rec).
     그리기는 expert-view.js가 하고 여기서는 이미 받은 자료를 넘기기만 한다. 파일을 못 받으면 예전 요약(envSum)으로 돌아간다 */
  let XVS = "";
  function xvPart(part, D) {
    const old = () => part === "top" ? envSum() : "";
    if (!window.__xv && !XVS) { XVS = "wait"; const c = document.createElement("script"), e = document.querySelector('script[src*="econ.js"]'); c.src = "expert-view.js" + (((e && e.src) || "").match(/\?.*$/) || [""])[0]; c.onload = () => { XVS = "ok"; late(rerender); }; c.onerror = () => { XVS = "err"; late(rerender); }; document.head.append(c); }
    const k = envK(), en = window.__LANG === "en", d = { dash: D, env: k && k.get(), err: {} };
    for (const x of ["rel", "tw", "ver", "cx"].concat(en ? ["relen"] : [])) { d[x] = need(x); if (S.st[x] === "err") d.err[x] = 1; }
    if (XVS === "err" || d.err.rel || !D.core || (!d.env && S.st.env === "err")) return old();
    if (window.__xv) window.__xv.put(d);
    return `<xv-view part="${part}">${part === "top" ? '<div class="ec-note">불러오는 중…</div>' : ""}</xv-view>`;
  }
  function oeOver(D, alt) {
    const m = D.market || {}, spy = (m.opt || {}).spy || {}, L = m.liq || {}, I = alt.indicators || {}, st = (alt.geo || {}).state || {}, cp = n => (st.chokepoints || []).find(c => c.name === n) || {}, g = st.gscpi || {}, q = (I.us_crude_stk || {}).norm5, ip = I.us_ip_total || {}, G = st.gpr || {}, vb = vixB(spy.vix_pctl), mo = s => `${+String(s || "").slice(5, 7)}월`;
    const card = (to, k, v, s) => v == null ? "" : `<button type="button" data-ec="ept:${to}"><span>${k}</span><b class="num">${v}</b><small>${s}</small></button>`;
    const hz = cp("Strait of Hormuz"), lz = cp("Luzon Strait"), crude = q ? [epP((q.v / q.avg - 1) * 100), `5년 평균 대비, ${esc(md(q.last))}`] : ok((I.us_crude_stk || {}).yoy) ? [epP(I.us_crude_stk.yoy), `작년 대비, ${mo(I.us_crude_stk.obs)}`] : [null];
    return `${safe(() => oeSum(D, alt))}<div class="ep-o">${card("liq", "시장 변동성", ok(spy.vix) ? spy.vix.toFixed(2) : null, `VIX${vb < 0 ? "" : ", " + VIXW[vb][1]}, ${esc(md((m.opt || {}).session))}`)}${card("liq", "순유동성", ok(L.nl) ? usd(L.nl) + (typeof kwTag === "function" ? kwTag(wonB(L.nl, L.asof || D.asof)) : "") : null, `20거래일 ${L.chg && ok(L.chg["20"]) ? (L.chg["20"] > 0 ? "+" : "−") + usd(Math.abs(L.chg["20"])) : "—"}`)}
      ${card("ship", "호르무즈해협", ok(hz.yoy) ? epP(hz.yoy) : null, `통과 선박 작년 대비, ${esc(md(hz.last))}`)}${card("ship", "루손해협", ok(lz.yoy) ? epP(lz.yoy) : null, `통과 선박 작년 대비, ${esc(md(lz.last))}`)}
      ${card("ship", "공급망 압력", ok(g.v) ? epP(g.v, 2, "") : null, `GSCPI, 평균 0, ${mo(g.last)}`)}${card("fuel", "원유 재고", crude[0], crude[1])}
      ${card("ind", "미국 산업생산", ok(ip.yoy) ? epP(ip.yoy) : null, `작년 대비, ${mo(ip.obs)}`)}${card("geo", "지정학 위험", ok(G.ma7) ? epN(Math.round(G.ma7)) : null, `GPR 7일, 평균 100, ${esc(md(G.last))}`)}</div>${safe(() => xvPart("top", D))}`;
  }
  function oePro(D) {
    const alt = need("alt"), V = Object.values((alt && alt.indicators) || {}), epa = S.epa, eu = !V.some(x => x.cat === "trade" && ok(x.value));
    return `<section class="oe-s oe-pro" aria-label="실물경제 데이터 개요"><h3 class="oe-h">실물경제 데이터 개요</h3>${alt ? safe(() => oeOver(D, alt)) : wait("alt")}</section>
      <section class="oe-s" id="ec-a4" aria-label="실물경제 데이터 터미널"><h3 class="oe-h">실물경제 데이터 터미널${alt ? `<small>${esc(md(alt.meta && alt.meta.updated))} 갱신, 지표 ${V.length}개 중 ${V.filter(x => ok(x.value)).length}개 수집</small>` : ""}</h3>
      ${alt && alt.meta && alt.meta.stale ? `<p class="ec-warn">⚠ ${esc(alt.meta.stale)}</p>` : ""}<div class="oe-ms">${EPC.map(([k, n, s, ic]) => { const id = "t-" + k, open = !!S.sub[id];
        return `<details class="oe-m ep-m" data-ecs="${id}" id="ec-${id}"${open ? " open" : ""}><summary><svg viewBox="0 0 24 24" aria-hidden="true">${ic}</svg><span><b>${n}</b><small>${k === "trade" && eu ? "EU 27개국과 거래한 품목별 금액, 한국 전체는 아직 없음" : s}</small></span></summary>${open ? `<div class="ec-sbody ep-body${epa === id ? " go" : ""}">${alt ? safe(() => (() => { try { return epBr(k, alt, D); } catch (e) { return ""; } })() + EPP[k](alt)) : wait("alt")}</div>` : ""}</details>`; }).join("")}</div>${(() => { if (alt && S.st[{ "t-liq": "lq", "t-geo": "bn", "t-ind": "nuc", "t-fin": "fin" }[epa]] !== "loading") S.epa = null; return ""; })()}</section>${safe(() => xvPart("rec", D))}`;
  }
  function logistics(alt) {
    const st = (alt.geo || {}).state || {}, cps = st.chokepoints || [], gs = st.gscpi, px = st.prices || {};
    return `<div class="ec-h4">해협·운하 하루 평균 통과 선박(최근 7일) ${TAG.ob}</div>
      ${st.chokepoints_stale && cps.length ? `<div class="ec-mut ec-unit">⚠ 오늘 PortWatch 수집 실패 — ${esc(md(st.chokepoints_stale))} 자료를 그대로 보여 줘요.</div>` : ""}
      ${cps.length ? `<div class="ec-scroll"><table class="ec-tbl"><thead><tr><th>해협·운하</th><th>최근 관측</th><th>7일 평균</th><th>1년 전 대비</th><th>2023년 평균 대비</th><th>유조선</th><th>컨테이너선</th></tr></thead><tbody>
        ${cps.slice(0, S.more.cp ? 40 : 10).map(c => `<tr><td><b>${esc(epStrait[c.name] || c.name)}</b>${epStrait[c.name] ? `<div class="ec-mut">${esc(c.name)}</div>` : ""}</td><td class="num">${esc(md(c.last))}</td><td>${fx(c.n7, 1)}</td><td>${sg(c.yoy, 1, "%")}</td><td>${sg(c.vs2023, 1, "%")}</td><td>${fx(c.tanker7, 1)}</td><td>${fx(c.container7, 1)}</td></tr>`).join("")}
        </tbody></table></div>${moreBtn("cp", cps.length, 10)}` : NA("PortWatch 수집 실패")}
      ${gs ? epHead("공급망 압력", "가운데가 1998년 이후 평균이에요. 오른쪽으로 갈수록 평소보다 빡빡해요.") + `<div class="ep-r"><span class="t"><b>GSCPI</b><em class="num">${epP(gs.v, 2, "")}</em></span>${epDiv(gs.v, 4.5)}<small>${epYm(gs.last)}, 표준편차 단위. 3개월 전보다 ${epP(gs.d3, 2, "")}. 막대 끝은 ±4.5예요</small>${spark(gs.spark, 340, 60)}</div>` : NA("GSCPI 수집 실패")}
      ${px.BDRY ? epHead("건화물 운임", "운임 선물을 담은 ETF(BDRY)의 가격 변화예요.") + `<div class="ep-l">${[["20거래일 전과 비교", px.BDRY.d20], ["60거래일 전과 비교", px.BDRY.d60]].map(q => `<div class="ep-r"><span class="t"><b>${q[0]}</b><em class="num">${epP(q[1])}</em></span>${epDiv(q[1], Math.max(20, Math.abs(px.BDRY.d20 || 0), Math.abs(px.BDRY.d60 || 0)))}<small>${esc(md(px.BDRY.last))} 기준</small></div>`).join("")}</div>` : ""}
      <div class="ec-mut ec-unit">출처: IMF PortWatch(portwatch.imf.org, 통계 자료 — IMF 출처 표기) · © ${new Date().getFullYear()} Federal Reserve Bank of New York. Content from the New York Fed subject to the Terms of Use at newyorkfed.org. 항만별 원자료(약 680MB)는 받지 않아요.</div>`;
  }
  function hiring(alt) {
    const j = alt.jobs || {};
    return `<div class="ec-h4">기업 공개 채용 게시판 공고 수 ${TAG.ob} <span class="ec-mut">— ${esc(j.status || "")}</span></div>
      ${(j.rows || []).length ? `<div class="ec-scroll"><table class="ec-tbl"><thead><tr><th>기업</th><th>테마</th><th>공고(중복 제거)</th><th>생산·제조</th><th>시설·건설</th><th>연구개발</th><th>신규</th><th>마감</th><th>상시(90일+)</th><th>재게시</th><th>28일 변화</th><th>누적</th></tr></thead><tbody>
        ${j.rows.map(r => `<tr><td><b>${esc(r.ticker)}</b></td><td class="ec-mut">${esc(r.theme)}</td><td class="num">${r.n}</td><td class="num">${r.prod}</td><td class="num">${r.fac}</td><td class="num">${r.rnd}</td>
          <td class="num">${r.new == null ? "—" : r.new}</td><td class="num">${r.closed == null ? "—" : r.closed}</td><td class="num">${r.evergreen}</td><td class="num">${r.repost}</td><td>${sg(r.chg28, 1, "%")}</td><td class="num">${r.days}일</td></tr>`).join("")}</tbody></table></div>` : NA("수집 실패")}
      ${(j.fail || []).length ? `<div class="ec-flag">수집 실패: ${j.fail.map(esc).join(" · ")}</div>` : ""}
      <ul class="ec-ul ec-mut">${(j.notes || []).map(x => `<li>${esc(x)}</li>`).join("")}</ul>`;
  }
  const GL = [["georisk", "지정학적 위험 민감"], ["commodity", "원자재 공급 변화 민감"], ["safehaven", "안전자산 상대강도"], ["supply", "공급망 악화 영향"], ["global", "글로벌 경제환경 개선"]];
  function geoBlock(alt) {
    const geo = alt.geo || {};
    const L = (geo.lists || {})[S.gl];
    const sensCols = [["테마", r => `${TLN(r)}${r.extra ? ` <span class="ec-tag nv">보조 업종</span>` : ""}${r.link ? ` <span class="ec-tag ob">${esc(r.link)}</span>` : ""}`],
      ["민감도", r => `${sn(r.eff, 2, "%")}${r.factor ? `<div class="ec-mut">${esc(r.factor)}</div>` : ""}`], ["t값", r => fx(r.t, 1)], ["유의성", r => `<span class="ec-mut">${esc(r.sig || "")}${ok(r.q) ? ` (q ${r.q})` : ""}</span>`],
      ["전후반", r => r.stable ? `<span class="ec-q hi">안정</span>` : `<span class="ec-q lo">불안정</span>`], ["표본", r => `<span class="num">${r.n}</span><div class="ec-mut num">${esc(r.since || "")}~</div>`],
      ["대표 종목", r => reps(r.rep)]];
    if (S.gl === "commodity") sensCols.splice(2, 0, ["최근 20일 시나리오", r => ok(r.scen) ? `${sn(r.scen, 2, "%")}<div class="ec-mut">${esc(r.factor)} ${sn(r.ch20, 1, "%")} 가정</div>` : NA("—")]);
    const shCols = [["자산", r => `<b>${esc(r.name)}</b>`], ["20일 상대강도", r => sg(r.rs20, 1, "%p")], ["60일 상대강도", r => sg(r.rs60, 1, "%p")], ["20일 수익률", r => sg(r.r20, 1, "%")], ["기준", r => `<span class="ec-mut">${esc(md(r.last))}</span>`]];
    const rank = () => `<div class="ec-mut ec-unit">${(() => { const gv = (geo.validation || {})[S.gl];
        return gv && gv.verdict === "순위가 표본 밖에서도 유지됨" ? `<span class="ec-tag va" title="민감도 순위가 표본 밖(${esc(gv.split || "")}~)에서도 유지됨(스피어만 ${sn(gv.rho, 2)}) — 수익 예측력 검증은 아님">검증 · 민감도 안정</span>` : TAG.nv; })()}</div>
      ${seg(GL.map(([k, lab]) => btn("gl:" + k, lab, S.gl === k)))}
      ${L ? `<div class="ec-mut ec-unit">${esc(L.unit || "")}${L.state ? ` · 현재 글로벌 요인 4주 합 ${sn(L.state.sum4, 2)} (${esc(L.state.read)}, ${fx(L.state.pctl, 0)}백분위)` : ""}${L.riskoff_share != null ? ` · 안전자산 중 S&P500보다 강한 비율 ${fx(L.riskoff_share, 0)}%` : ""}</div>` : ""}
      ${rankRows("g-" + S.gl, L, S.gl === "safehaven" ? shCols : sensCols)}
      ${S.gl !== "safehaven" && (geo.validation || {})[S.gl] ? `<div class="ec-mut ec-unit">표본 외 안정성: 2016~2020년 민감도 순위와 2021년~ 순위의 스피어만 상관 ${fx(geo.validation[S.gl].rho, 2)} (p ${esc(geo.validation[S.gl].p)}, 테마 ${geo.validation[S.gl].n}개) → <b>${esc(geo.validation[S.gl].verdict || geo.validation[S.gl].status || "")}</b></div>` : ""}`;
    return `<div class="ep-fs">${window.__LANG === "en" ? "" : sub("ep-dod", "미국 국방부 현금지출", "관측용 지표, 예측 검증은 통과하지 못했어요", dodWin)}${sub("ep-grank", "지정학·원자재 순위 TOP10", "", rank)}${sub("ep-pizza", "펜타곤 피자 지수", "비공식, 점수 미반영", () => pizzaBlock(geo.pizza || {}))}</div>
      <div class="ec-links"><span class="ec-mut">위 자료의 원출처:</span><a href="https://www.matteoiacoviello.com/gpr.htm" target="_blank" rel="noopener noreferrer">GPR 지수 ↗</a><a href="https://portwatch.imf.org/" target="_blank" rel="noopener noreferrer">IMF PortWatch ↗</a><a href="https://www.eia.gov/" target="_blank" rel="noopener noreferrer">미국 에너지정보청(EIA) ↗</a></div>
      <ul class="ec-ul ec-mut">${(geo.notes || []).map(x => `<li>${esc(x)}</li>`).join("")}</ul>
      ${((geo.src || {}).fail || []).length ? `<div class="ec-flag">수집 실패: ${geo.src.fail.map(esc).join(" · ")}</div>` : ""}`;
  }
  function method(alt) {
    const m = alt.method || {};
    const W = (m.weights || []).filter(w => w.mkt === S.mk);
    return `<ol class="ec-ul">${(m.formula || []).map(x => `<li>${esc(x)}</li>`).join("")}</ol>
      ${seg([btn("mk:us", "🇺🇸 미국 지표", S.mk === "us"), btn("mk:kr", "🇰🇷 한국 지표", S.mk === "kr")])}
      <div class="ec-scroll"><table class="ec-tbl"><thead><tr><th>지표</th><th>묶음(상관 지표)</th><th>종류</th><th>변환</th><th>발표 지연(일)</th><th>테마 가중치(− = 오르면 나쁨)</th></tr></thead><tbody>
      ${W.map(w => `<tr><td>${esc(w.name)}</td><td class="ec-mut">${esc(w.cluster)}</td><td>${esc(w.kind)}</td><td class="ec-mut" style="min-width:104px">${esc(w.tf)}</td><td class="num">${w.lag}</td>
        <td class="ec-mut">${Object.entries(w.th || {}).map(([k, v]) => `${esc(String(k).replace(/^kr:/, ""))} ${v > 0 ? "+" : ""}${v}`).join(" · ") || "점수 미반영(표시만)"}</td></tr>`).join("")}</tbody></table></div>`;
  }
  function sources(alt) {
    const S2 = alt.sources || {};
    return `<div class="ec-scroll"><table class="ec-tbl ec-src"><thead><tr><th>출처</th><th>자료</th><th>상태</th><th>이용 조건</th></tr></thead><tbody>
      ${Object.entries(S2).map(([k, s]) => `<tr><td><a href="${esc(s.url)}" target="_blank" rel="noopener noreferrer"><b>${esc(s.org)}</b></a></td><td>${esc(s.name)}</td>
        <td><span class="ec-q ${s.status === "정상" ? "hi" : s.status === "일부 실패" ? "mid" : "lo"}">${esc(s.status)}</span>${(s.fail || []).length ? `<div class="ec-flag">${s.fail.slice(0, 4).map(esc).join("<br>")}</div>` : ""}</td>
        <td class="ec-mut">${esc(s.terms)}</td></tr>`).join("")}</tbody></table></div>
      <div class="ec-h4">받지 못하는 자료(이유·대안)</div>
      <div class="ec-scroll"><table class="ec-tbl ec-src"><thead><tr><th>자료</th><th>이유</th><th>대안</th></tr></thead><tbody>
      ${(alt.blocked || []).map(b => `<tr><td><b>${esc(b.name)}</b></td><td class="ec-mut">${esc(b.why)}</td><td class="ec-mut">${esc(b.alt)}</td></tr>`).join("")}</tbody></table></div>
      <div class="ec-mut ec-unit">출처 표기: U.S. Census Bureau · Board of Governors of the Federal Reserve System(G.17) · U.S. Energy Information Administration · U.S. Bureau of Labor Statistics ·
        Freddie Mac Primary Mortgage Market Survey® · Realtor.com® Economic Research · U.S. Nuclear Regulatory Commission · Transportation Security Administration ·
        © ${new Date().getFullYear()} Federal Reserve Bank of New York(GSCPI) · Caldara & Iacoviello GPR · IMF PortWatch · GDELT Project. 원자료 파일은 저장소에 다시 올리지 않고 파생 수치만 보여 줘요.</div>
      ${(alt.errors || []).length ? `<div class="ec-flag">이번 갱신 오류: ${alt.errors.map(e => `${esc(e.part)} — ${esc(e.error)}`).join(" · ")}</div>` : ""}`;
  }

  /* ── ⑤ 교차 분석 ── */
  const VZ = [["quad_oe", "옵션×실물경제"], ["quad_re", "가격 상대강도×실물경제"], ["heat", "히트맵"], ["chg", "순위 변화"], ["div", "괴리 추세"]];
  function a5(cx) {
    if (!PRO()) return a5e(cx);
    if (S.mk === "kr") return `${seg([btn("mk:us", "🇺🇸 미국", false), btn("mk:kr", "🇰🇷 한국", true)])}${crossKR(cx.kr || {})}`;
    const L = (cx.lists || {})[S.cl] || {};
    const byKey = {};
    (cx.rows || []).forEach(r => { byKey[r.key] = r; });
    const sel = (L.keys || []).map(k => byKey[k]).filter(Boolean);
    const n = S.more["x-" + S.cl] ? sel.length : Math.min(5, sel.length);
    return `${seg([btn("mk:us", "🇺🇸 미국", true), btn("mk:kr", "🇰🇷 한국", false)])}
      ${seg((cx.types || []).map(t => btn("cl:" + t[0], esc(t[1]) + ` <span class="ec-mut">${((cx.lists || {})[t[0]] || {}).keys ? cx.lists[t[0]].keys.length : 0}</span>`, S.cl === t[0])))}
      <div class="ec-mut ec-unit">규칙: ${esc(L.rule || "")} ${TAG.nv}${L.status && L.status !== "ok" ? ` · ${esc(L.status)}` : ""}</div>
      ${sel.length ? `<ol class="ec-top">${sel.slice(0, n).map(r => `<li>${TLN(r)} <span class="ec-mut">${(r.why || []).map(esc).join(" · ")}</span> ${reps(r.rep)}</li>`).join("")}</ol>${moreBtn("x-" + S.cl, sel.length, 5)}`
        : `<div class="ec-note">오늘은 이 유형에 해당하는 테마가 없어요.</div>`}
      ${(L.na || []).length ? `<div class="ec-na-list"><b>판정 불가</b>(필요한 자료 없음): ${L.na.slice(0, 12).map(esc).join(", ")}${L.na.length > 12 ? ` 외 ${L.na.length - 12}개` : ""}</div>` : ""}
      ${sub("x-tbl", "교차 분석 표", `${(cx.rows || []).length}개 테마 · 미국`, () => crossTable(cx), true)}
      <div class="ec-h3">시각화</div>${seg(VZ.map(([k, lab]) => btn("vz:" + k, lab, S.vz === k)))}${safe(() => viz(cx))}
      <ul class="ec-ul ec-mut">${(cx.notes || []).map(x => `<li>${esc(x)}</li>`).join("")}</ul>`;
  }
  function crossTable(cx) {
    const rk = (v, n) => ok(v) ? `<span class="num">${v}</span><span class="ec-mut">/${n}</span>` : NA("순위 산출 불가");
    const key = { site: r => r.site_rank ?? 999, tech: r => r.tech ?? 999, opt: r => r.opt ?? 999, econ: r => r.econ ?? 999, acc: r => -(r.accel ?? -99) }[S.sort] || (r => r.tech ?? 999);
    const all = [...(cx.rows || [])].sort((a, b) => key(a) - key(b));
    const rows = S.more["x-all"] ? all : all.slice(0, 10);
    const TN = {};
    (cx.types || []).forEach(t => { TN[t[0]] = t[1]; });
    return `${seg([["site", "기존 순위"], ["tech", "기술"], ["opt", "옵션"], ["econ", "실물경제"], ["acc", "가속도"]].map(([k, lab]) => btn("sort:" + k, lab + " 순", S.sort === k)))}
      <div class="ec-scroll"><table class="ec-tbl ec-wide"><thead><tr><th>테마명</th><th>기존 테마 순위</th><th>기술 순위</th><th>옵션 수급 순위</th><th>실물경제 순위</th><th>성장 가속도</th>
        <th>교차 분석 유형</th><th>대표 종목</th><th>핵심 근거</th><th>데이터 신뢰도</th></tr></thead><tbody>
      ${rows.map(r => `<tr><td>${TLN(r)}</td>
        <td>${r.site_cat ? `${ok(r.site_rank) ? `<span class="num">${r.site_rank}</span><span class="ec-mut">/${r.site_n}</span>` : NA("—")}<div class="ec-mut">${esc(r.site_cat)}</div>` : `<span class="ec-mut">사이트 테마 없음</span>`}</td>
        <td>${rk(r.tech, r.tech_n)}</td><td>${rk(r.opt, r.opt_n)}</td><td>${rk(r.econ, r.econ_n)}${((k, e) => e ? `<div class="ec-mut">${KE("환경", "Backdrop:")} ${k.word(e.st)}</div>` : "")(envK(), envK() && envK().at(r.key))}</td>
        <td>${sn(r.accel, 2)} <span class="ec-mut">${esc(r.acc_lab || "")}</span></td>
        <td>${(r.types || []).length ? r.types.map(t => `<span class="ec-type">${esc(TN[t] || t)}</span>`).join(" ") : `<span class="ec-mut">해당 없음</span>`}</td>
        <td>${reps(r.rep)}</td><td class="ec-mut">${esc((r.why || [])[0] || "")}</td><td>${Q(r.rel)}</td></tr>`).join("")}</tbody></table></div>${moreBtn("x-all", all.length, 10)}
      <div class="ec-mut ec-unit">'기존 테마 순위' = 지금 사이트 테마 순위(사이트 분류 ${all[0] ? all[0].site_n : 0}개 중) — 43개 테마 중 사이트 분류와 이어진 것만 값이 있어요.</div>`;
  }
  function viz(cx) {
    const v = cx.viz || {};
    if (S.vz === "quad_oe") return quad(v.quad_oe, "옵션 수급 강세(표준점수)", "실물경제(표준점수)", ["둘 다 강함", "경제만 강함", "둘 다 약함", "옵션만 강함"]) +
      `<div class="ec-mut ec-unit">가로 = 옵션 수급 강세 점수(테마 간 표준점수 평균), 세로 = 실물경제 지표(표준점수). 옵션 이력이 짧아 서술용이에요.</div>${ez("점 하나가 테마 하나예요. 오른쪽일수록 옵션 분위기가 좋고, 위쪽일수록 실물경제가 좋아요. 오른쪽 위 = 둘 다 좋음, 왼쪽 아래 = 둘 다 약함.")}`;
    if (S.vz === "quad_re") return quad(v.quad_re, "60일 상대강도(%p, S&P500 대비)", "실물경제(표준점수)", ["가격·경제 강함", "경제만 강함(괴리)", "둘 다 약함", "가격만 강함(괴리)"], "%p") +
      `<div class="ec-mut ec-unit">왼쪽 위 = 경제는 좋은데 가격이 덜 오른 테마, 오른쪽 아래 = 가격이 경제보다 앞서 간 테마(괴리). 인과가 아니에요.</div>${ez("오른쪽일수록 최근 60일 주가가 S&P500보다 강했고, 위쪽일수록 실물경제가 좋아요. 왼쪽 위는 경제는 좋은데 주가는 덜 오른 테마(먼저 찾아볼 후보), 오른쪽 아래는 주가가 경제보다 앞서간 테마예요.")}`;
    if (S.vz === "heat") {
      const H = [...(v.heat || [])].sort((a, b) => (b.t ?? -1) - (a.t ?? -1));
      const EP = {}; (cx.rows || []).forEach(r => { if (ok(r.econ) && r.econ_n > 1) EP[r.name] = 1 - (r.econ - 1) / (r.econ_n - 1); });      // 실물경제도 다른 두 칸처럼 순위 백분위
      const cell = x => ok(x) ? `<td class="ec-hc" style="background:rgba(47,111,237,${(0.08 + 0.5 * x).toFixed(2)})"><span class="num">${Math.round(x * 100)}</span></td>` : `<td class="ec-hc ec-hna">—</td>`;
      return `<div class="ec-scroll"><table class="ec-tbl ec-heat"><thead><tr><th>테마</th><th>기술</th><th>옵션</th><th>실물경제</th></tr></thead><tbody>
        ${H.map(h => `<tr><td>${esc(h.name)}</td>${cell(h.t)}${cell(h.o)}${cell(EP[h.name])}</tr>`).join("")}</tbody></table></div>
        <div class="ec-mut ec-unit">칸 숫자 = 백분위(100 = 가장 강함), 색이 진할수록 강함. '—' = 자료 없음(순위 산출 불가).</div>${ez("칸이 진할수록 그 기준에서 강한 테마예요. 세 칸이 모두 진하면 주가·옵션·실물경제가 다 좋은 테마예요.")}`;
    }
    if (S.vz === "chg") {
      const R = [...(cx.rows || [])].filter(r => ok(r.tech)).sort((a, b) => a.tech - b.tech);
      const bar = (r, x, h) => ok(x) ? `<span class="ec-dv"><span class="ec-dvf ${x > 0 ? "p" : x < 0 ? "n" : ""}" style="width:${Math.min(50, Math.abs(x) * 2)}%;${x >= 0 ? "left:50%" : `left:${50 - Math.min(50, Math.abs(x) * 2)}%`}"></span></span>${RCH(r.tech + x, r.tech, h + "거래일 전")}` : NA("—");
      return `<div class="ec-scroll"><table class="ec-tbl"><thead><tr><th>테마(기술 순위)</th><th>20거래일</th><th>60거래일</th><th>120거래일</th></tr></thead><tbody>
        ${R.map(r => `<tr><td><span class="num">${r.tech}</span> ${esc(r.name)}</td><td>${bar(r, r.ch20, 20)}</td><td>${bar(r, r.ch60, 60)}</td><td>${bar(r, r.ch120, 120)}</td></tr>`).join("")}</tbody></table></div>
        <div class="ec-mut ec-unit">기술 순위(화면 테마 산식)의 과거 변화 — N거래일 전 순위 → 지금 순위. 앞으로의 예측이 아니에요.</div>${ez("'15위→3위(12계단 상승)'은 그 기간 동안 주가 흐름 순위가 그만큼 올라간 거예요. 막대가 길수록 많이 바뀐 거예요(오른쪽 = 상승).")}`;
    }
    return divLines(v.div) + `<div class="ec-mut ec-unit">값 = 기술 순위 백분위 − 실물경제 순위 백분위(월말). +면 가격이 경제보다 앞서고, −면 경제가 가격보다 앞서요. 괴리가 큰 8개 테마.</div>${ez("선이 0보다 위면 주가가 경제보다 앞서 가는 중, 아래면 경제가 주가보다 앞서 가는 중이에요. 0 쪽으로 돌아오는지는 아직 검증 전이에요.")}`;
  }
  function crossKR(k) {
    const rows = k.rows || [];
    return `<div class="ec-mut ec-unit">기준 ${esc(k.asof || "—")} · 국장 업종(사이트 분류) — 미국 자료와 섞지 않아요.</div>
      <div class="ec-scroll"><table class="ec-tbl"><thead><tr><th>업종</th><th>기술 순위</th><th>20일 수익률</th><th>20일선 위</th><th>20일 순위 변화</th><th>옵션</th><th>실물경제</th><th>대표 종목</th></tr></thead><tbody>
      ${rows.map(r => `<tr><td>${TLN({ name: r.name, key: r.key || "kr:" + r.name })} <span class="ec-mut">${r.n}종목</span></td><td>${ok(r.tech) ? `<span class="num">${r.tech}</span><span class="ec-mut">/${r.tech_n}</span>` : NA("순위 산출 불가")}</td>
        <td>${sg(r.m20, 1, "%")}</td><td>${fx(r.br, 0, "%")}</td><td>${ok(r.ch20) && ok(r.tech) ? RCH(r.tech + r.ch20, r.tech, "20거래일 전") : "—"}</td>
        <td>${NA("자료 없음")}</td><td><span class="ec-na">${esc(r.econ_status || "자료 부족")}</span></td><td>${reps(r.rep)}</td></tr>`).join("")}</tbody></table></div>
      <ul class="ec-ul ec-mut">${(k.notes || []).map(x => `<li>${esc(x)}</li>`).join("")}</ul>`;
  }

  /* ── ⑥ 검증 ── */
  function a6(cx, alt) {
    if (!PRO()) return a6e(cx, alt);
    const v = cx.validation || {};
    const M = v.models || {}, H = (v.horizons || []).map(String), N = v.names || {};
    const conf = Object.values(M).some(m => Object.values(m || {}).some(r => r && String(r.verdict || "").indexOf("예측력 확인") === 0));
    const cellv = r => !r || r.status ? NA(r && r.status || "—") : `${sn(r.ic, 3)}<div class="ec-mut">q ${ok(r.q) ? r.q : "—"} ${String(r.verdict || "").indexOf("예측력 확인") === 0 ? "✓" : ""}</div>`;
    const d = ((M[S.vm] || {})[S.vh]) || null;
    return `<div class="ec-${conf ? "ok" : "warn"}box">${conf ? "일부 모형·지평에서 예측력이 확인됐어요(아래 ✓). 그래도 과거 통계일 뿐이에요." : "<b>예측력 미확인</b> — 아직 어떤 모형도 BH 보정·전후반 같은 부호 기준을 통과하지 못했어요. 모든 순위는 서술형 관찰이에요."}</div>
      <div class="ec-h3">모형 비교 — 같은 날짜·같은 테마·같은 지평 ${TAG.va}</div>
      <div class="ec-mut ec-unit">월말 ${v.months || 0}회(${esc(v.first || "")}~${esc(v.last || "")}) · 칸 = ${T("ic", "순위 상관(IC)")}(클수록 좋음) · ${T("q", "q")} = BH 보정 p값 · ✓ = 예측력 확인</div>
      <div class="ec-scroll"><table class="ec-tbl"><thead><tr><th>모형</th>${H.map(h => `<th>${h}거래일</th>`).join("")}</tr></thead><tbody>
      ${["A", "B", "C", "D", "E", "F", "G"].map(k => `<tr><td><b>${k}</b> ${esc(N[k] || "")}</td>${(M[k] || {}).status ? `<td colspan="${H.length}">${NA(M[k].status)}</td>` : H.map(h => `<td>${cellv((M[k] || {})[h])}</td>`).join("")}</tr>`).join("")}
      </tbody></table></div>
      ${seg(["A", "C", "E"].map(k => btn("vm:" + k, `${k} ${esc(N[k] || "")}`, S.vm === k)))}${seg(H.map(h => btn("vh:" + h, h + "일", S.vh === h)))}
      ${d && !d.status ? `<div class="ec-kvg">
        <div><span>표본(월)</span><b class="num">${d.n}</b></div><div><span>IC 평균</span><b>${sn(d.ic, 3)}</b></div><div><span>IC t값(뉴이-웨스트)</span><b>${fx(d.ic_t, 2)}</b></div>
        <div><span>q(BH)</span><b class="num">${ok(d.q) ? d.q : "—"}</b></div><div><span>전반 · 후반 IC</span><b>${sn(d.ic_h1, 3)} · ${sn(d.ic_h2, 3)}</b></div>
        <div><span>TOP5 적중률(시장 초과 &gt; 0)</span><b>${fx(d.hit5, 1, "%")}</b></div><div><span>TOP5 초과(전체 평균 대비)</span><b>${sn(d.top5, 2, "%p")}</b></div>
        <div><span>TOP10 초과</span><b>${sn(d.top10, 2, "%p")}</b></div><div><span>상위5−하위5</span><b>${sn(d.spread, 2, "%p")}</b></div>
        <div><span>비용 차감 TOP5</span><b>${sn(d.top5_net, 2, "%p")}</b></div><div><span>교체율</span><b>${fx(d.turnover, 0, "%")}</b></div><div><span>최대 낙폭(누적 초과)</span><b>${sn(d.mdd, 1, "%p")}</b></div>
        <div><span>판정</span><b>${esc(d.verdict || "")}</b></div></div>` : NA(d && d.status || "표본 부족")}
      <ul class="ec-ul ec-mut">${(v.notes || []).map(x => `<li>${esc(x)}</li>`).join("")}</ul>
      <div class="ec-h3">만기 검증 — 가격만 vs 실제 옵션</div>
      <div class="ec-scroll"><table class="ec-tbl"><tbody>
        <tr><td><b>가격만 이용한 만기 검증</b> ${TAG.va}</td><td>${esc((v.expiry_price_only || {}).note || "")} 가설 ${(v.expiry_price_only || {}).n_hyp || 0}개.</td></tr>
        <tr><td><b>실제 옵션 자료 검증</b></td><td>${NA((v.expiry_options || {}).status || "누적 중")}</td></tr>
        <tr><td><b>옵션 행사가 지지·저항</b></td><td>${NA((v.strike_sr || {}).status || "누적 중")}</td></tr></tbody></table></div>
      <div class="ec-h3">변동성 예측 — 변동성 지수 vs 이후 20거래일 실현변동성 ${TAG.va}</div>
      ${(v.vol || []).length ? `<div class="ec-scroll"><table class="ec-tbl"><thead><tr><th>지수</th><th>기초자산</th><th>순위 상관</th><th>평균 프리미엄(내재−실현)</th><th>상위 20% 때 실현변동성 중앙값 초과 비율</th><th>표본(일)</th></tr></thead><tbody>
        ${v.vol.map(r => `<tr><td><b>${esc(r.iv)}</b></td><td>${esc(r.und)}</td><td>${fx(r.rho, 2)}</td><td>${sn(r.prem, 1, "%p")}</td><td>${fx(r.hit_hi, 0, "%")} <span class="ec-mut">(기준 50%)</span></td><td class="num">${r.n}</td></tr>`).join("")}</tbody></table></div>` : NA("산출 불가")}
      <div class="ec-h3">실물경제 → 가격 선행·후행 ${TAG.va}</div>${lagBars(v.leadlag)}${ez(lagEz(v.leadlag))}
      <div class="ec-mut ec-unit">테마별 실물경제 지표와 시장 대비 월간 수익의 시차별 순위 상관(테마별 평균 제거). 진한 막대 = p&lt;0.05. 상관이지 인과가 아니에요.</div>
      ${alt && alt.geo && alt.geo.validation ? `<div class="ec-h3">지정학 민감도의 표본 외 안정성</div><div class="ec-scroll"><table class="ec-tbl"><thead><tr><th>순위</th><th>스피어만 상관</th><th>p</th><th>테마 수</th><th>판정</th></tr></thead><tbody>
        ${Object.entries(alt.geo.validation).map(([k, r]) => `<tr><td>${esc((GL.find(g => g[0] === k) || [k, k])[1])}</td><td>${fx(r.rho, 2)}</td><td class="num">${esc(r.p ?? "—")}</td><td class="num">${esc(r.n ?? "—")}</td><td>${esc(r.verdict || r.status || "")}</td></tr>`).join("")}</tbody></table></div>` : ""}`;
  }

  /* ── ⑦ 미국 유동성 추적기 — tools/liquidity.py(재무부 Fiscal Data·연준 H.4.1/H.6/H.8·뉴욕 연은 공식 API) → backtest/liquidity.json,
     연구 tools/liquidity-research.py → backtest/liquidity-research.json · 사전 등록 docs/2026-12-16-liquidity-research.md (2026-12-16 원호스트 허락 요청).
     CI가 만든 사실 집계를 보여 주기만 한다(화면 계산은 은행 대출 전년 대비 한 줄뿐). 원장 아님 · 판정(evaluate)·테마 점수·전체순위와 무관.
     초보자/전문가 보기는 장중 모니터링의 보기 방식과 같은 저장값(localStorage id_mode)을 쓴다. */
  const REGKO = { "1": "확대", "0": "중립", "-1": "축소" };
  const lqMode = mode;
  const usdW = (b, d) => usd(b) + (ok(b) && typeof wonB === "function" ? wonB(b, d) : "");   // 원화 병기 — 자료 기준일 환율
  const usd = b => !ok(b) ? "—" : Math.abs(b) >= 1000 ? `${(b / 1000).toFixed(2)}조 달러` : `${Math.round(b * 10).toLocaleString("ko-KR")}억 달러`;
  const sUsd = b => !ok(b) ? NA("—") : `<span class="num ${b > 0 ? "up" : b < 0 ? "down" : ""}">${b > 0 ? "+" : b < 0 ? "−" : ""}${usd(Math.abs(b))}</span>`;
  const regTag = r => r === 1 ? `<span class="lq-rg x">확대</span>` : r === -1 ? `<span class="lq-rg c">축소</span>` : r === 0 ? `<span class="lq-rg n">중립</span>` : NA("—");
  const bf = v => ok(v) ? (Math.abs(v) >= 1000 ? (v / 1000).toFixed(2) + "조" : v.toFixed(Math.abs(v) < 100 ? 1 : 0) + "B") : "—";
  const yB = (v, lo, hi) => Math.max(Math.abs(lo), Math.abs(hi)) >= 1000 ? (v / 1000).toFixed(1) + "조" : String(+v.toFixed(0));
  /* 선 그래프 — 축 하나(같은 단위만). 국면 띠·기준선·끝 이름표·범례(2개 이상), 마우스를 올리면 그 날짜 값(세로 칸 최대 120개). */
  function lineChart(o) {
    const x = o.x || [], ser = (o.series || []).filter(s => (s.v || []).some(ok));
    if (x.length < 3 || !ser.length) return `<div class="ec-note">그릴 자료가 없어요.</div>`;
    const W = 420, H = o.h || 170, L = 38, R = o.endLab === false ? 8 : 92, T = 8, B = 20;
    let lo = Infinity, hi = -Infinity;
    ser.forEach(s => s.v.forEach(v => { if (ok(v)) { lo = Math.min(lo, v); hi = Math.max(hi, v); } }));
    (o.lines || []).forEach(l => { lo = Math.min(lo, l.y); hi = Math.max(hi, l.y); });
    if (o.zero) { lo = Math.min(lo, 0); hi = Math.max(hi, 0); }
    const pad = (hi - lo) * 0.06 || 1; lo -= pad; hi += pad;
    const n = x.length, X = i => L + i * (W - L - R) / (n - 1), Y = v => T + (hi - v) / (hi - lo) * (H - T - B);
    const f = o.fmt || (v => String(v)), yf = o.yfmt || (v => String(+v.toFixed(2)));
    let band = "";
    if (o.band) {
      let st = 0, cur = o.band[0];
      const flush = (a, b, r) => { if (r === 1 || r === -1) band += `<rect x="${X(a).toFixed(1)}" y="${T}" width="${Math.max(1, X(b) - X(a)).toFixed(1)}" height="${H - T - B}" class="${r === 1 ? "lq-bx" : "lq-bc"}"/>`; };
      for (let i = 1; i < n; i++) if (o.band[i] !== cur) { flush(st, i, cur); st = i; cur = o.band[i]; }
      flush(st, n - 1, cur);
    }
    const grid = ticks(lo, hi, 4).map(v => `<line x1="${L}" x2="${W - R}" y1="${Y(v).toFixed(1)}" y2="${Y(v).toFixed(1)}" class="lq-g"/><text x="${L - 4}" y="${(Y(v) + 3).toFixed(1)}" class="ec-ax" text-anchor="end">${esc(yf(v, lo, hi))}</text>`).join("");
    const zero = o.zero && lo < 0 && hi > 0 ? `<line x1="${L}" x2="${W - R}" y1="${Y(0).toFixed(1)}" y2="${Y(0).toFixed(1)}" class="ec-axis"/>` : "";
    const lines = (o.lines || []).map(l => `<line x1="${L}" x2="${W - R}" y1="${Y(l.y).toFixed(1)}" y2="${Y(l.y).toFixed(1)}" class="lq-th"/>${l.t ? `<text x="${L + 3}" y="${(Y(l.y) - 3).toFixed(1)}" class="lq-tt">${esc(l.t)}</text>` : ""}`).join("");
    const paths = ser.map((s, si) => { let d = "", pen = false;
      s.v.forEach((v, i) => { if (ok(v)) { d += (pen ? "L" : "M") + X(i).toFixed(1) + "," + Y(v).toFixed(1); pen = true; } else pen = false; });
      return `<path d="${d}" class="lq-l lq-s${s.c || si + 1}"/>`; }).join("");
    let ends = "";
    if (o.endLab !== false) {
      const e = ser.map((s, si) => { let i = s.v.length - 1; while (i >= 0 && !ok(s.v[i])) i--;
        return i < 0 ? null : { x: X(i), y0: Y(s.v[i]), y: Y(s.v[i]), t: `${s.name} ${f(s.v[i])}`, c: s.c || si + 1 }; }).filter(Boolean).sort((a, b) => a.y - b.y);
      for (let k = 1; k < e.length; k++) if (e[k].y - e[k - 1].y < 12) e[k].y = e[k - 1].y + 12;
      ends = e.map(z => `<circle cx="${z.x.toFixed(1)}" cy="${z.y0.toFixed(1)}" r="3.2" class="lq-d${z.c}"/><text x="${(W - R + 5).toFixed(1)}" y="${(z.y + 3).toFixed(1)}" class="lq-el">${esc(z.t)}</text>`).join("");
    }
    const nl = Math.min(5, n), xs = [];
    for (let k = 0; k < nl; k++) { const i = Math.round(k * (n - 1) / (nl - 1)); xs.push(`<text x="${X(i).toFixed(1)}" y="${H - 5}" class="ec-ax" text-anchor="${k === 0 ? "start" : k === nl - 1 ? "end" : "middle"}">${esc(o.xfmt ? o.xfmt(x[i]) : String(x[i]).slice(0, 7))}</text>`); }
    const NC = Math.min(120, n), cw = (W - L - R) / NC;
    let hov = "";
    for (let c = 0; c < NC; c++) {
      const i = Math.min(n - 1, Math.round((c + 0.5) * (n - 1) / NC));
      const tip = `${x[i]} · ` + ser.map(s => `${s.name} ${ok(s.v[i]) ? f(s.v[i]) : "—"}`).join(" · ") + (o.band && o.band[i] != null ? ` · 국면 ${REGKO[o.band[i]] || "—"}` : "");
      hov += `<rect x="${(L + c * cw).toFixed(1)}" y="${T}" width="${cw.toFixed(2)}" height="${H - T - B}" class="lq-hv"><title>${esc(tip)}</title></rect>`;
    }
    const bl = o.band ? `<span><i class="lq-k lq-kb lq-bx"></i>확대 국면</span><span><i class="lq-k lq-kb lq-bc"></i>축소 국면</span>` : "";
    const legend = ser.length >= 2 || bl ? `<div class="lq-lg">${ser.length >= 2 ? ser.map((s, si) => `<span><i class="lq-k lq-b${s.c || si + 1}"></i>${esc(s.name)}</span>`).join("") : ""}${bl}</div>` : "";
    return `<div class="lq-c">${o.title ? `<div class="lq-ct">${esc(o.title)}</div>` : ""}${legend}<svg class="lq-svg" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(o.title || "추이")}">${band}${grid}${zero}${lines}${paths}${ends}${xs.join("")}${hov}</svg>${o.note ? `<div class="ec-mut ec-unit">${o.note}</div>` : ""}${o.ez ? ez(o.ez) : ""}</div>`;
  }
  const pendTxt = (d, keys) => Object.entries(d.pending || {}).filter(([k]) => !keys || keys.includes(k))
    .map(([k, v]) => `${({ tga: "TGA", flows: "입출금", onrrp: "ON RRP", walcl: "H.4.1", sofr: "SOFR", bank: "H.8", m2: "M2" })[k] || esc(k)} ${esc(md(v.obs))} 관측분은 발표됐지만 ${v.use_from ? esc(md(v.use_from)) + " 값부터" : "다음 거래일부터"} 반영해요`);
  function lqFresh(d) {
    const o = d.obs || {}, m = d.meta || {};
    const it = [["TGA·입출금(재무부 DTS)", o.tga], ["ON RRP", o.onrrp], ["연준 총자산·지준(H.4.1 수요일)", o.walcl], ["SOFR", o.sofr], ["은행 대출(H.8)", o.bank], ["M2(H.6)", o.m2 ? String(o.m2).slice(0, 7) : null]];
    const pend = pendTxt(d);
    return `<div class="ec-fresh">계산 기준 <b>${esc(m.asof || "—")}</b> 미국 장 마감 시점(그때까지 발표된 자료만 써서 미래 자료를 참조하지 않아요) · 갱신 ${esc(m.generated_et || "—")}<br>
      관측일: ${it.map(([a, b]) => `${a} ${b ? esc(md(b)) : "—"}`).join(" · ")}${pend.length ? `<br>${pend.join(" · ")}` : ""}</div>`;
  }
  const causeOf = (k, a) => {
    if (!ok(a)) return null;
    const m = usd(Math.abs(a));
    if (Math.abs(a) < 5) return { a, t: ({ walcl: "연준 총자산은 거의 그대로였어요", tga: "재무부 계좌(TGA) 잔액은 거의 그대로였어요", onrrp: "역레포(ON RRP) 잔액은 거의 그대로였어요" })[k] };
    if (k === "walcl") return { a, t: a > 0 ? `연준 총자산이 ${m} 늘어 시중 돈이 늘었어요` : `연준 총자산이 ${m} 줄어 시중 돈이 줄었어요` };
    if (k === "tga") return { a, t: a > 0 ? `재무부 계좌(TGA) 잔액이 ${m} 줄어 그만큼 시중에 풀렸어요` : `재무부가 계좌(TGA)에 ${m}를 더 쌓아 시중 돈이 줄었어요` };
    return { a, t: a > 0 ? `역레포(ON RRP)에서 ${m}가 빠져 시중으로 나왔어요` : `역레포(ON RRP)에 ${m}가 더 묶였어요` };
  };
  function lqBlock(d) {
    const pro = PRO(), R = d.regime || {}, LT = d.latest || {}, nl = LT.nl || {}, ch = nl.chg || {};
    const r = R.now, word = r === 1 ? "늘어나는 중" : r === -1 ? "줄어드는 중" : "뚜렷한 방향 없음";
    const causes = ["walcl", "tga", "onrrp"].map(k => causeOf(k, (R.attr20 || {})[k])).filter(Boolean).sort((a, b) => Math.abs(b.a) - Math.abs(a.a));
    const head = `<div class="lq-hero ${r === 1 ? "x" : r === -1 ? "c" : "n"}">
      <div class="lq-h1">지금 미국 유동성: <b>${esc(word)}</b> ${regTag(r)}${R.since ? `<span class="ec-mut"> ${esc(md(R.since))}부터</span>` : ""}</div>
      <div class="lq-h2">순유동성 <b class="num">${usdW(nl.v, (d.meta || {}).asof)}</b> · 최근 20거래일 ${sUsd(ch["20"])} · 60거래일 ${sUsd(ch["60"])}</div>
      ${pro ? `<div class="ec-mut lq-h3">z20 ${fx(R.z20, 2)} · 지난 3년 중 ${fx(R.pct20, 0)}백분위 · d20 ${sn(R.d20, 1)}B · d60 ${sn(R.d60, 1)}B · 2009년 이후 국면 비율 확대 ${fx((R.share || {})["1"], 1, "%")} · 중립 ${fx((R.share || {})["0"], 1, "%")} · 축소 ${fx((R.share || {})["-1"], 1, "%")}</div>` : ""}
    </div>`;
    const why = causes.length ? `<div class="ec-h3">무엇 때문에? (최근 20거래일, 순유동성 변화에 보탠 몫)</div><ul class="ec-ul">${causes.map(c => `<li>${sUsd(c.a)} — ${esc(c.t)}</li>`).join("")}</ul>` : "";
    const meaning = `<div class="ec-h3">무슨 뜻인가요?</div><ul class="ec-ul">
      <li>순유동성은 '연준이 푼 돈(총자산)'에서 재무부 계좌(TGA)와 역레포(ON RRP)에 묶여 시장에 돌지 않는 돈을 뺀 값이에요. 늘면 금융시장에 도는 달러가 많아졌다는 뜻이에요.</li>
      <li>${r === 1 ? "흔히 유동성이 늘면 주식 같은 위험자산에 우호적이라고들 해요." : r === -1 ? "흔히 유동성이 줄면 위험자산에 부담이라고들 해요." : "지금은 늘지도 줄지도 않는 중립 구간이에요."} 다만 이것으로 앞으로의 수익을 맞힐 수 있는지는 <b>아직 확인되지 않았어요</b> — 이 사이트가 2012년부터 직접 잰 결과를 아래 '테마 영향'에 그대로 적었어요.</li></ul>`;
    const D = d.daily || {}, Wk = d.weekly || {};
    const longC = lineChart({ title: "순유동성 장기 추이(주간, 2009~)", x: Wk.d, series: [{ name: "순유동성", v: Wk.nl, c: 1 }, { name: "연준 총자산", v: Wk.walcl, c: 2 }], fmt: bf, yfmt: yB, xfmt: s => String(s).slice(0, 4),
      note: "연준 H.4.1 수요일 값 · 단위 십억 달러(B$, 1조 = 1,000B) · 순유동성 = 총자산 − 재무부 일반계정(TGA) − 역레포(해외 공적 계정 제외)",
      ez: "선이 오르면 금융시장에 도는 달러가 늘었다는 뜻이에요. 연준 총자산 선과의 간격이 벌어지면 재무부 계좌(TGA)·역레포에 묶여 시장에 돌지 않는 돈이 많다는 뜻이에요." });
    const recentC = lineChart({ title: "최근 2년 순유동성(일별 추정)과 국면", x: D.d, series: [{ name: "순유동성", v: D.nl, c: 1 }], band: D.reg, fmt: bf, yfmt: yB,
      note: "일별 추정 = 그날까지 공개된 최신 연준 총자산(수요일) − 그날까지 발표된 TGA − ON RRP. 띠 = 사전 등록한 국면 규칙.",
      ez: `띠 색은 그때의 국면(확대·축소)이에요. 지금 순유동성은 최근 20거래일 동안 ${usd(Math.abs(ch["20"]))} ${ok(ch["20"]) ? (ch["20"] >= 0 ? "늘었고" : "줄었고") : "변했고"}, 60거래일 동안 ${usd(Math.abs(ch["60"]))} ${ok(ch["60"]) ? (ch["60"] >= 0 ? "늘었어요" : "줄었어요") : "변했어요"}.` });
    const easy = () => `${why}${meaning}<div class="ec-h3">테마 영향 (이 사이트가 잰 결과)</div>${lqThemesEasy(r)}<div class="lq-grid">${recentC}${longC}</div>
      <div class="ec-note">1·5·20·60·120거래일 변화표, 재무부 자금 흐름(지출·세입·국채 발행·바이백), SOFR, M2, 은행 대출 그래프와 산식·발표 시점·점검 결과는 ${btn("lqm:pro", "🔵 전문가", false, "전문가 보기로 바꾸기")} 보기에 있어요.</div>`;
    const proV = () => `${why}${lqTable(d)}<div class="lq-grid">${recentC}
      ${lineChart({ title: "국면 판정값 z20(최근 2년)", x: D.d, series: [{ name: "z20", v: D.z20, c: 1 }], band: D.reg, lines: [{ y: 0.5, t: "+0.5" }, { y: -0.5, t: "−0.5" }], zero: true, fmt: v => v.toFixed(2),
        note: "z20 = 순유동성 20거래일 변화를 지난 756거래일(최소 252) 분포로 표준화. 확대 = z20 ≥ +0.5이고 60거래일 변화 > 0 · 축소 = z20 ≤ −0.5이고 60거래일 변화 < 0 · 나머지 중립.", ez: "선이 +0.5 위로 올라가고 60거래일 변화도 플러스면 '확대', −0.5 아래이고 60거래일 변화도 마이너스면 '축소' 국면이에요. 그 사이는 '중립'이에요." })}
      ${longC}
      ${lineChart({ title: "지급준비금·TGA·역레포(주간, 2009~)", x: Wk.d, series: [{ name: "지급준비금", v: Wk.res, c: 1 }, { name: "TGA", v: Wk.tga, c: 2 }, { name: "역레포", v: Wk.rrp, c: 3 }], fmt: bf, yfmt: yB, xfmt: s => String(s).slice(0, 4), note: "연준 H.4.1 수요일 수준 · 단위 B$", ez: "지급준비금은 은행의 여유 자금, TGA·역레포는 시장 밖에 묶인 돈이에요. TGA·역레포가 늘면 그만큼 시장에 도는 돈이 줄어요." })}</div>
      ${lqRegHist(R)}
      ${sub("lq-flow", "재무부 자금 흐름 — 지출·세입·국채 발행/상환·바이백·국방부", "재무부 일일 현금표(DTS) · 20영업일 합", () => lqFlows(d), false)}
      ${sub("lq-fund", "단기 자금시장 — SOFR·ON RRP 금리 차", "뉴욕 연은 · bp", () => lineChart({ title: "SOFR − ON RRP 금리(최근 2년, bp)", x: D.d, series: [{ name: "SOFR−RRP", v: D.sofr_rrp_bp, c: 1 }], zero: true, fmt: v => v.toFixed(0) + "bp",
          note: "0에 가까우면 단기 자금이 넉넉하고, 커지면 빠듯하다는 신호예요(분기말·세금 납부일에 튀기 쉬워요).", ez: "위로 튄 날일수록 하루짜리 돈을 빌리기 빠듯했던 날이에요." }), false)}
      ${sub("lq-m2", "M2·은행 대출", "H.6 월간 · H.8 주간(계절조정)", () => lqMoney(d), false)}
      ${sub("lq-src", "산식 · 발표 시점(미래 참조 방지) · 점검 · 출처", "단위·주기 통일 규칙", () => lqMethod(d), false)}`;
    return `${head}${lqFresh(d)}${pro ? proV() : easy()}
      ${sub("lq-res", "유동성 연구 — 국면별 테마 수익·선행 시차·유동성 TOP10·복합 모형", "사전 등록 · 표본 외(2021~) 검증 · 예측력 미검증은 그렇게 표시", () => need("lqr") ? lqResearch(S.data.lqr, pro) : wait("lqr"), pro)}`;
  }
  function lqRegHist(R) {
    const h = (R.hist || []).slice(-8).reverse();
    if (!h.length) return "";
    return `<div class="ec-h4">최근 국면 이력(구간 시작~끝)</div><div class="ec-kv">${h.map(x => `${regTag(x[2])} ${esc(x[0])}~${esc(md(x[1]))}`).join(" · ")}</div>`;
  }
  const LQROWS = [["nl", "순유동성(일별 추정)", "B", "asof"], ["nl_w", "순유동성(주간 공식)", "B", "walcl"], ["walcl", "연준 총자산(WALCL)", "B", "walcl"], ["tga", "TGA(재무부 일반계정)", "B", "tga"],
    ["onrrp", "ON RRP(익일물 역레포)", "B", "onrrp"], ["res_w", "은행 지급준비금", "B", "walcl"], ["cur_w", "화폐 발행", "B", "walcl"], ["sofr", "SOFR", "%", "sofr"],
    ["sofr_rrp_bp", "SOFR − ON RRP 금리", "bp", "sofr"], ["sofr_tail_bp", "SOFR 99분위 − SOFR", "bp", "sofr"], ["spend20", "정부 지출(20영업일 합)", "B", "flows"],
    ["rcpt20", "세입 등 입금(20영업일 합)", "B", "flows"], ["netiss20", "국채 순발행(20영업일 합)", "B", "flows"], ["bills20", "단기채 순발행(20영업일)", "B", "flows"],
    ["cpn20", "이표채 순발행(20영업일)", "B", "flows"], ["bb60", "국채 바이백(60거래일 합)", "B", null], ["dod20", "국방부 현금 지출(20영업일)", "B", "flows"],
    ["m2", "M2(비계절조정)", "B", "m2"], ["m2_yoy", "M2 전년 대비", "%", "m2"], ["credit", "은행 신용(H.8)", "B", "bank"], ["loans", "은행 대출·리스(H.8)", "B", "bank"], ["loans_yoy", "대출 전년 대비", "%", "bank"]];
  function lqTable(d) {
    const LT = d.latest || {}, o = Object.assign({ asof: (d.meta || {}).asof }, d.obs || {}), K = (d.meta || {}).ks || [1, 5, 20, 60, 120];
    const cell = (u, v) => u === "%" ? sn(v, 2, "%p") : u === "bp" ? sn(v, 0, "bp") : sn(v, 1);
    return `<div class="ec-h3">변화표 — 1·5·20·60·120거래일 (미국 거래일 축 · 그날까지 공개된 자료 기준)</div><div class="ec-scroll"><table class="ec-tbl ec-tight"><thead><tr><th>항목</th><th>현재</th>${K.map(k => `<th>${k}일</th>`).join("")}<th>관측일</th></tr></thead><tbody>
      ${LQROWS.filter(([k]) => LT[k]).map(([k, lab, u, ok_]) => { const x = LT[k], c = x.chg || {};
        return `<tr><td>${esc(lab)}</td><td class="num"><b>${u === "B" ? esc(bf(x.v)) : u === "%" ? fx(x.v, 2, "%") : fx(x.v, 0, "bp")}</b></td>${K.map(kk => `<td>${cell(u, c[String(kk)])}</td>`).join("")}<td class="ec-mut">${ok_ && o[ok_] ? esc(ok_ === "m2" ? String(o[ok_]).slice(0, 7) : md(o[ok_])) : "—"}</td></tr>`; }).join("")}
      </tbody></table></div><div class="ec-mut ec-unit">단위: 금액 십억 달러(B$) · 금리 % · 스프레드 bp · % 항목의 변화는 %p. 주간(H.4.1·H.8)·월간(M2) 자료는 새 발표가 있을 때만 바뀌어 1·5일 변화가 0일 수 있어요. 흐름(20영업일 합)은 그 기간 누적액이고, 변화는 그 누적액의 차이예요.</div>`;
  }
  function dodChart(d, h) {
    const D = d.daily || {}, dd = d.dod || {};
    return lineChart({ title: "국방부 현금 지출(최근 2년, 20영업일 합)", x: D.d, series: [{ name: "국방부", v: D.dod20, c: 1 }], fmt: v => v.toFixed(1) + "B", h: h || 150,
      note: `재무부 DTS 출금 항목 중 국방부 항목 합(${(dd.cats || []).map(c => esc(c[0])).join(" · ")}) · 재무부가 분류를 바꾼 날 ${(dd.breaks || []).map(esc).join(", ") || "없음"} — 그 전후 수준은 직접 비교하지 않아요.`, ez: "국방부가 실제로 지출한 돈(급여·조달 대금 등)의 흐름이에요. 군사 활동이나 전쟁 가능성을 예측하는 지표는 아니에요." });
  }
  function lqFlows(d) {
    const D = d.daily || {}, LT = d.latest || {}, ya = d.yago || {};
    const yr = (k, lab) => ok(ya[k]) && LT[k] ? `<li>${esc(lab)}: 지금 ${esc(bf(LT[k].v))} · 1년 전 같은 때 ${esc(bf(ya[k]))}</li>` : "";
    return `<div class="lq-grid">${lineChart({ title: "정부 지출·세입·국채 순발행(최근 2년, 20영업일 합)", x: D.d, series: [{ name: "지출", v: D.spend20, c: 1 }, { name: "세입 등", v: D.rcpt20, c: 2 }, { name: "국채 순발행", v: D.netiss20, c: 3 }], zero: true, fmt: bf, yfmt: yB,
        note: "지출 = TGA 출금 − 국채 현금 상환 · 세입 등 = 입금 − 국채 현금 발행 · 순발행 = 발행 − 상환(계정 간 이체·소계 행 제외). 예산 지출(MTS)과 범위가 달라요(일부 비예산 이체 포함).", ez: "지출 선이 세입 선보다 위면 정부가 받은 돈보다 많이 쓴 기간이에요. 그 차이는 대개 국채를 새로 발행해 메워요." })}
      ${lineChart({ title: "단기채(T-bill)·이표채 순발행(최근 2년, 20영업일 합)", x: D.d, series: [{ name: "단기채", v: D.bills20, c: 1 }, { name: "이표채", v: D.cpn20, c: 2 }], zero: true, fmt: bf, yfmt: yB,
        ez: "단기채는 만기 1년 이하, 이표채는 그보다 긴 국채예요. 순발행이 플러스면 그만큼 투자자의 돈이 새 국채로 들어갔다는 뜻이에요." })}</div>
      <ul class="ec-ul">${yr("spend20", "지출")}${yr("rcpt20", "세입 등")}${yr("netiss20", "국채 순발행")}${yr("bills20", "단기채 순발행")}</ul>
      <div class="ec-h4">최근 국채 바이백(재무부 Fiscal Data)</div>
      ${(d.buybacks || []).length ? `<div class="ec-scroll"><table class="ec-tbl ec-tight"><thead><tr><th>실시일</th><th>결제일</th><th>목적</th><th>액면(B$)</th></tr></thead><tbody>${d.buybacks.slice().reverse().map(b => `<tr><td>${esc(b.d)}</td><td>${esc(b.settle || "—")}</td><td>${esc(b.type === "Liquidity Support" ? "유동성 지원" : b.type === "Cash Management" ? "현금 관리" : b.type)}</td><td class="num">${fx(b.b, 2)}</td></tr>`).join("")}</tbody></table></div>` : `<div class="ec-note">최근 바이백 없음</div>`}
      ${dodChart(d)}`;
  }
  function lqMoney(d) {
    const Mo = d.monthly || {}, Wk = d.weekly || {};
    const lo = Wk.loans || [], yoy = lo.map((v, i) => i >= 52 && ok(v) && ok(lo[i - 52]) && lo[i - 52] ? +((v / lo[i - 52] - 1) * 100).toFixed(2) : null);
    return `<div class="lq-grid">${lineChart({ title: "M2 전년 대비(월간, 비계절조정)", x: Mo.d, series: [{ name: "M2 전년 대비", v: Mo.m2_yoy, c: 1 }], zero: true, fmt: v => v.toFixed(1) + "%", yfmt: v => +v.toFixed(1) + "%",
        xfmt: s => String(s).slice(0, 4), note: "연준 H.6 · 다음 달 넷째 화요일 무렵 발표(연구에서는 월말 +35일 뒤부터 사용) · 과거 값은 나중에 수정될 수 있어요.", ez: "0보다 위면 1년 전보다 시중 통화량(M2)이 늘었다는 뜻이에요." })}
      ${lineChart({ title: "은행 대출·리스 전년 대비(주간, 계절조정)", x: Wk.d, series: [{ name: "대출 전년 대비", v: yoy, c: 1 }], zero: true, fmt: v => v.toFixed(1) + "%", yfmt: v => +v.toFixed(1) + "%",
        xfmt: s => String(s).slice(0, 4), note: "연준 H.8(전체 상업은행, 계절조정) · 52주 전 대비는 화면에서 계산 · 다음 주 금요일 발표(연구에서는 +13일 뒤부터).", ez: "0보다 위면 은행 대출이 1년 전보다 늘었다는 뜻이에요." })}</div>`;
  }
  function lqMethod(d) {
    const F = d.formula || {}, C = d.checks || {}, a = C.tga_dts_vs_h41 || {}, b = C.onrrp_vs_h41 || {}, c = C.tga_identity || {};
    return `<ul class="ec-ul">${["nl", "nl_w", "regime", "flows", "sofr"].filter(k => F[k]).map(k => `<li>${esc(F[k])}</li>`).join("")}<li>${esc((d.meta || {}).units || "")}</li></ul>
      <div class="ec-h4">발표 주기·사용 시점(미래 자료 참조 방지)</div>
      <div class="ec-scroll"><table class="ec-tbl ec-tight"><thead><tr><th>자료</th><th>주기</th><th>발표</th><th>사용 시점</th></tr></thead><tbody>${(d.lags || []).map(x => `<tr><td>${esc(x.name)}</td><td>${esc(x.freq)}</td><td>${esc(x.pub)}</td><td>${esc(x.use)}</td></tr>`).join("")}</tbody></table></div>
      <div class="ec-h4">점검 — 서로 다른 공식 자료끼리 맞춰 보기</div><ul class="ec-ul">
        <li>재무부 DTS TGA(수요일) = 연준 H.4.1 TGA: ${a.n || 0}주 중 10억 달러 이내 ${fx(a.share_within_1b, 1, "%")} (차이 중앙값 ${fx(a.median_abs_b, 2)}B)</li>
        <li>뉴욕 연은 ON RRP = H.4.1 역레포 '기타'(수요일): ${b.n || 0}주 중 50억 달러 이내 ${fx(b.share_within_5b, 1, "%")}</li>
        <li>TGA 잔액 항등식(마감 − 개시 = 입금 − 출금): ${esc(c.since || "")}~ ${c.n || 0}일 중 5천만 달러 이내 ${fx(c.share_within_0_05b, 1, "%")} (최대 차이 ${fx(c.worst_b, 2)}B)</li></ul>
      <ul class="ec-ul ec-mut">${(d.notes || []).map(x => `<li>${esc(x)}</li>`).join("")}</ul>
      <div class="ec-h4">출처·이용 조건</div>
      <div class="ec-scroll"><table class="ec-tbl"><thead><tr><th>출처</th><th>상태</th><th>이용 조건</th></tr></thead><tbody>${Object.values(d.sources || {}).map(s => `<tr><td><a href="${esc(s.url)}" target="_blank" rel="noopener noreferrer"><b>${esc(s.org)}</b></a></td>
        <td><span class="ec-q ${s.status === "정상" ? "hi" : s.status === "일부 실패" ? "mid" : "lo"}">${esc(s.status)}</span>${(s.fail || []).length ? `<div class="ec-flag">${s.fail.map(esc).join("<br>")}</div>` : ""}</td><td class="ec-mut">${esc(s.terms)}</td></tr>`).join("")}</tbody></table></div>
      <div class="ec-mut ec-unit">${(d.notice || []).map(esc).join("<br>")}</div>`;
  }
  /* 초보자용 테마 영향 — 연구 A(국면별 20거래일 초과수익)와 유동성 TOP10. 연구 파일은 이 부분을 그릴 때 불러온다. */
  function lqThemesEasy(r) {
    const dr = need("lqr");
    if (!dr) return wait("lqr");
    const R = (dr.markets || {}).us || {}, A = ((R.regimeA || {})["20"]) || {};
    if (!A.themes) return `<div class="ec-note">${esc(R.status || "국면별 테마 결과가 아직 없어요.")}</div>`;
    const rows = A.themes.filter(x => x.dev && ok(x.dev.spread));
    const nConf = rows.filter(x => x.status === "확인됨").length;
    const live = ((R.live || {}).liquidity) || {};
    const st = x => x.status === "확인됨" ? `<span class="ec-tag va">2021년 이후에도 확인</span>` : x.status === "후보(개발만)" ? `<span class="ec-tag nv">2012~2020에만 보임</span>` : `<span class="ec-tag nv">뚜렷한 차이 없음</span>`;
    let part = "";
    if (r === 1 || r === -1) {
      const g = r === 1 ? "exp" : "con", o2 = r === 1 ? "con" : "exp";
      const top = rows.slice().sort((a, b) => r === 1 ? b.dev.spread - a.dev.spread : a.dev.spread - b.dev.spread).slice(0, 5);
      part = `<div class="ec-mut ec-unit">과거(2012~2020) ${REGKO[r]} 국면일 때 성적이 반대 국면보다 가장 좋았던 미국 테마 5개예요 — 20거래일 동안 S&P500 대비 초과수익(비용 차감) 평균.</div>
        <ul class="ec-ul">${top.map(x => `<li>${TLN(x)} — ${REGKO[r]} 국면 ${sg(((x.dev.by || {})[g] || {}).mean, 2, "%")} · 반대 국면 ${sg(((x.dev.by || {})[o2] || {}).mean, 2, "%")} ${st(x)}</li>`).join("")}</ul>`;
    } else part = `<div class="ec-note">지금은 중립 국면이라 확대·축소 국면별 차이를 적용하지 않아요.</div>`;
    const lv = live.rows && DUPC["lq-us-liquidity"] ? `<div class="ec-h4">유동성 기반 선행 테마 TOP10</div>${dupNote(DUPC["lq-us-liquidity"])}` : live.rows ? `<div class="ec-h4">유동성 기반 선행 테마 TOP10 ${live.adopted ? TAG.va : `<span class="ec-tag nv">예측력 미검증 · 참고용</span>`}</div>
      <div class="ec-kv">${live.rows.map(x => `${x.rank}. ${esc(x.name)}${x.picked ? " ★" : ""}`).join(" · ")}</div>
      <div class="ec-mut ec-unit">${live.adopted ? `표본 외(2021~) 사전 등록 기준을 통과한 모형이에요(${live.h}거래일). 그래도 과거 통계예요.` : `이 순위를 만든 모형(${esc(live.model_ko || live.model || "")}, ${live.h || "—"}거래일)은 표본 외(2021~) 기준(적중 60%·초과수익 > 0 등)을 통과하지 못해 <b>예측력이 검증되지 않았어요</b>.`} ★ = 이번 주 실제 픽(관망 규칙 적용) · 기준 ${esc(md(R.live_date))}.</div>` : `<div class="ec-note">${esc(live.status || "유동성 TOP10이 아직 없어요.")}</div>`;
    return `${part}<div class="ec-mut ec-unit">테마 ${rows.length}개 중 '확대 − 축소' 차이가 2012~2020과 2021년 이후 모두에서 확인된 테마: <b>${nConf}개</b>${nConf ? "" : " — 위 목록은 참고용이에요"}. 과거 관계는 미래를 보장하지 않아요.</div>${lv}`;
  }
  /* 채택됐어도 근거가 약하면 숫자로 밝힌다 — 시험 95% 구간 하단이 50%나 '아무 테마나 고른 평균'보다 낮으면 '확정 아님'. */
  function lqWeak(R, f) {
    const D = (R.display || {})[f] || {}, s = (((R.selected || {})[f] || {})[String(D.h)]) || {}, t = s.test || {}, v = s.val || {};
    const b = (((R.baselines || {})[String(D.h)] || {}).test) || {}, ci = t.ci_abs || [], lo = ci[0];
    if (!ok(lo) || !ok(t.hit_abs)) return "";
    const base = ok(b.all_hit_abs) ? b.all_hit_abs : 50;
    if (lo >= Math.max(50, base)) return "";
    return `단, ${esc(LQF[f] || f)}의 시험 적중 ${fx(t.hit_abs, 1, "%")}는 95% 구간 ${fx(lo, 1, "%")}~${fx(ci[1], 1, "%")}${lo < 50 ? "(50% 포함)" : ""}이고, 아무 테마나 고른 평균 ${fx(base, 1, "%")}보다 ${sg(t.hit_abs - base, 1, "%p")} 높을 뿐이에요${ok(v.n) ? ` · 검증 표본 ${v.n}건` : ""}. <b>우연과 구분되지 않아 예측력은 확정이 아니에요.</b>`;
  }
  /* 연구 결과(초보자·전문가 공통 하위 칸) */
  const LQF = { liquidity: "유동성", composite2: "종합 v2", tech_ref: "기술(참고·오염)", composite_v1_ref: "종합 v1(참고·오염)" };
  function lqResearch(dr, pro) {
    const M = dr.markets || {}, mk = M[S.lqk] && M[S.lqk].display ? S.lqk : (M.us && M.us.display ? "us" : "kr"), R = M[mk] || {}, meta = dr.meta || {};
    const NM = (dr.names && dr.names.model) || {};
    const head = seg([["us", "🇺🇸 미국"], ["kr", "🇰🇷 한국"]].map(([k, l]) => btn("lqk:" + k, l, mk === k)));
    if (!R.display) return head + `<div class="ec-note">${esc(R.status || "이 시장 결과가 없어요.")}</div>`;
    const fams = ["liquidity", "composite2", "tech_ref", "composite_v1_ref"].filter(f => R.display[f]);
    const adopted = ["liquidity", "composite2"].filter(f => R.display[f] && R.display[f].adopted);
    const yr = esc(String(meta.test_start || "").slice(0, 4));
    const box = adopted.length ? `<div class="ec-okbox"><b>채택 ${adopted.length}개</b> — ${adopted.map(f => `${esc(LQF[f])}(${R.display[f].h}거래일)`).join(" · ")}: 표본 외(${yr}~) 사전 등록 기준을 모두 넘었어요. 그래도 과거 통계이고, 깨끗한 검증은 2026-12-16 이후 전진 기록이에요.${adopted.map(f => lqWeak(R, f)).filter(Boolean).map(x => `<div style="margin-top:6px">${x}</div>`).join("")}</div>`
      : `<div class="ec-warnbox"><b>예측력 미검증</b> — 유동성·종합 v2 가족 모두 표본 외(${yr}~)에서 사전 등록 기준(절대 적중 60%·초과 적중 50%·비용 차감 초과수익 &gt; 0·BH q &lt; 0.10·전후반 55%)을 넘지 못했어요. 아래 순위는 <b>참고용</b>이고 확률은 표시하지 않아요.</div>`;
    const sel = f => (((R.selected || {})[f] || {})[String(R.display[f].h)]) || {};
    const famRow = f => { const D = R.display[f], s = sel(f), v = s.val || {}, t = s.test || {};
      return `<tr><td><b>${esc(LQF[f] || f)}</b><div class="ec-mut">${esc(NM[D.model] || D.model)}</div></td><td class="num">${D.h}거래일${D.q != null ? `<div class="ec-mut">관망 q${D.q}</div>` : ""}</td>
        <td>${fx(v.hit_abs, 1, "%")} · ${sg(v.exc, 2, "%")}<div class="ec-mut">픽 ${v.n || 0}</div></td><td><b>${fx(t.hit_abs, 1, "%")}</b> · 초과 ${fx(t.hit_exc, 1, "%")}<div class="ec-mut">${t.ci_abs ? `95% ${t.ci_abs[0]}~${t.ci_abs[1]}%` : ""}</div></td>
        <td>${sg(t.exc, 2, "%")}</td><td class="num">${t.n || 0}<div class="ec-mut">신호 주 ${fx(t.freq, 0, "%")}${nGrade(t.n || 0)}</div></td><td class="num">${ok(t.q_bh) ? t.q_bh : "—"}</td>
        <td class="ec-why">${D.adopted ? `<span class="ec-tag va">채택</span>` : D.contaminated ? `<span class="ec-tag nv">참고(오염)</span>${D.ref_pass ? ` <span class="ec-mut">계산상 기준 통과</span>` : ""}` : `<span class="ec-tag nv">미채택</span>`}<div class="ec-mut">${(s.why || []).map(esc).join(" · ")}</div></td></tr>`; };
    const famTbl = `<div class="ec-h3">가족별 결과 — 검증(2016~2020)으로 고른 설정을 시험(${yr}~)에서 한 번 평가</div><div class="ec-scroll"><table class="ec-tbl"><thead><tr><th>가족 · 모형</th><th>지평</th><th>검증 적중 · 초과수익</th><th>시험 절대 · 초과 적중</th><th>시험 초과수익(비용 차감)</th><th>시험 픽</th><th>q(BH)</th><th>판정</th></tr></thead><tbody>${fams.map(famRow).join("")}</tbody></table></div>
      <div class="ec-mut ec-unit">'참고(오염)' = 기술·종합 v1은 2021~ 시험 구간을 선행 테마 연구에서 이미 봐서 깨끗한 표본 외가 아니에요. 채택 판단은 유동성·종합 v2만 해요.</div>`;
    const liveTbl = f => { const L = (R.live || {})[f]; if (!L) return ""; if (!L.rows) return `<div class="ec-note">${esc(L.status || "순위 없음")}</div>`;
      const tbl = lqTbl(dr, R, L, mk === "us" ? f : "");
      return L.adopted ? `<div class="ec-h3">${esc(LQF[f])} TOP10 ${lqWeak(R, f) ? `<span class="ec-tag va">사전 기준 통과</span> <span class="ec-tag nv">확정 아님</span>` : TAG.va}</div>${tbl}` : sub(`lqr-${mk}-${f}`, `${LQF[f]} TOP10 — 예측력 미검증 · 참고용`, `${esc(NM[L.model] || L.model)} · 확률 표시 안 함`, () => tbl, f === "liquidity"); };
    const RA = R.regimeA || {}, ah = ["5", "20", "60"].includes(S.lqh) ? S.lqh : "20", A = RA[ah] || {};
    const regA = () => { const b = A.bench || {}, bd = b.dev || {}, bt = b.test || {};
      return `${seg(["5", "20", "60"].map(h => btn("lqh:" + h, h + "거래일", ah === h)))}
        <div class="ec-mut ec-unit">테마 ${A.n_themes || 0}개 · 개발 구간에서 차이(BH q &lt; 0.10) ${A.n_candidates || 0}개 · 그중 시험에서도 확인 ${A.n_confirmed || 0}개 · 칸 = 비용 차감 초과수익 평균(%) · 차이 = 확대 − 축소(뉴이-웨스트 t)</div>
        <div class="ec-kv">벤치마크 자체(절대 수익): 개발 확대 ${sg(((bd.by || {}).exp || {}).mean, 2, "%")} · 축소 ${sg(((bd.by || {}).con || {}).mean, 2, "%")} (차이 t ${fx(bd.t, 2)}) · 시험 확대 ${sg(((bt.by || {}).exp || {}).mean, 2, "%")} · 축소 ${sg(((bt.by || {}).con || {}).mean, 2, "%")} (t ${fx(bt.t, 2)})</div>
        <div class="ec-scroll"><table class="ec-tbl ec-tight"><thead><tr><th>테마</th><th>개발 확대</th><th>중립</th><th>축소</th><th>차이 · t · q</th><th>시험 차이 · t</th><th>판정</th></tr></thead><tbody>
        ${(A.themes || []).map(x => { const a = x.dev || {}, t = x.test || {}, by = a.by || {}; return `<tr><td>${TLN(x)}</td><td>${sg((by.exp || {}).mean, 2)}<div class="ec-mut">${(by.exp || {}).n || 0}주</div></td><td>${sg((by.neu || {}).mean, 2)}</td><td>${sg((by.con || {}).mean, 2)}<div class="ec-mut">${(by.con || {}).n || 0}주</div></td>
          <td>${sg(a.spread, 2)} · ${fx(a.t, 2)}<div class="ec-mut">q ${ok(a.q) ? a.q : "—"}</div></td><td>${t && ok(t.spread) ? `${sg(t.spread, 2)} · ${fx(t.t, 2)}` : NA("—")}</td><td>${x.status === "확인됨" ? `<span class="ec-tag va">확인됨</span>` : `<span class="ec-mut">${esc(x.status)}</span>`}</td></tr>`; }).join("")}
        </tbody></table></div><div class="ec-mut ec-unit">테마를 여럿 보면 우연히 좋아 보이는 테마가 섞여요 — '확인됨'은 개발 구간 BH q &lt; 0.10이고 시험(${yr}~)에서도 같은 방향(t ≥ 1.65)인 경우만이에요. 기간마다 국면 비율이 달라 시험 표본이 작을 수 있어요.</div>`; };
    const LB = R.leadB || {}, bh = ["5", "20", "60"].includes(S.lqb) ? S.lqb : "20";
    const leadT = () => { const mkR = (LB.market || {})[bh] || [], xs = (LB.xs || {})[bh] || [], best = (LB.best || {})[bh] || {};
      const c = z => z ? `${sn(z.r != null ? z.r : z.ic, 3)}<div class="ec-mut">t ${ok(z.t) ? z.t : "—"} · n ${z.n || 0}</div>` : NA("—");
      const bs = z => z ? `${z.lag}주(개발 t ${z.dev_t}, 시험 t ${z.test_t != null ? z.test_t : "—"} · ${z.same_sign ? "같은 부호" : "부호 다름"})` : "—";
      return `${seg(["5", "20", "60"].map(h => btn("lqb:" + h, h + "거래일", bh === h)))}
        <div class="ec-scroll"><table class="ec-tbl ec-tight"><thead><tr><th>앞당김</th><th>시장: 개발 상관</th><th>시장: 시험</th><th>테마 간 IC: 개발</th><th>테마 간 IC: 시험</th></tr></thead><tbody>
        ${mkR.map((m, i) => `<tr><td class="num">${m.lag}주</td><td>${c(m.dev)}</td><td>${c(m.test)}</td><td>${c((xs[i] || {}).dev)}</td><td>${c((xs[i] || {}).test)}</td></tr>`).join("")}</tbody></table></div>
        <div class="ec-mut ec-unit">시장 = 순유동성 z20을 그만큼 앞당긴 값과 벤치마크의 다음 ${bh}거래일 수익의 상관(뉴이-웨스트 t) · 테마 간 = 순유동성 민감도 특징(앞당김)과 테마 초과수익의 주간 순위 상관(IC).
          개발 구간 |t| 최대: 시장 ${bs(best.market)} · 테마 간 ${bs(best.xs)}. 설명용이고, 이 표로 모형을 고르지 않았어요.</div>`; };
    const H = (meta.horizons || [5, 10, 20, 60]).map(String), ch = H.includes(S.lqc) ? S.lqc : "20";
    const cmp = () => { const MM = R.models || {}, b = (R.baselines || {})[ch] || {}, bv = b.val || {}, bt = b.test || {}, G = (R.liq_gain || {})[ch], MF = (dr.names || {}).model_family || {};
      return `${seg(H.map(h => btn("lqc:" + h, h + "거래일", ch === h)))}
        <div class="ec-scroll"><table class="ec-tbl"><thead><tr><th>모형</th><th>가족</th><th>검증 적중 · 초과수익</th><th>시험 적중 · 초과 적중</th><th>시험 초과수익</th><th>시험 픽</th></tr></thead><tbody>
        ${Object.keys(MM).map(nm => { const r2 = (MM[nm] || {})[ch] || {}, v = r2.val || {}, t = r2.test || {}; return `<tr><td><b>${esc(NM[nm] || nm)}</b></td><td class="ec-mut">${esc(LQF[MF[nm]] || MF[nm] || "")}</td><td>${fx(v.hit_abs, 1, "%")} · ${sg(v.exc, 2, "%")}</td><td>${fx(t.hit_abs, 1, "%")} · ${fx(t.hit_exc, 1, "%")}</td><td>${sg(t.exc, 2, "%")}</td><td class="num">${t.n || 0}</td></tr>`; }).join("")}
        <tr><td><b>기준: 모든 테마 평균</b></td><td></td><td>${fx(bv.all_hit_abs, 1, "%")} · ${sg(bv.all_exc, 2, "%")}</td><td>${fx(bt.all_hit_abs, 1, "%")} · ${fx(bt.all_hit_exc, 1, "%")}</td><td>${sg(bt.all_exc, 2, "%")}</td><td class="num">${bt.n_theme_weeks || 0}</td></tr>
        </tbody></table></div>${G ? `<div class="ec-kv">유동성을 더한 효과(검증 구간, ${ch}거래일): 종합 로지스틱 v2 ${sg(G.exc_v2, 2, "%")} vs v1 ${sg(G.exc_v1, 2, "%")} → 차이 ${sg(G.diff, 2, "%p")}</div>` : ""}
        <div class="ec-mut ec-unit">관망 없이 매주 점수 상위 3개 · 다음 거래일 종가 진입 · 비용 차감. 참고(오염) 모형의 시험 성적은 선행 테마 연구(교집합 및 과거 검증 안)에서 이미 본 구간이에요.</div>`; };
    const abl = () => { const A2 = R.ablation || {}, FK = { T: "기술", O: "옵션", E: "실물경제", G: "지정학", M: "시장 변동성", L: "유동성" };
      return `<div class="ec-scroll"><table class="ec-tbl ec-tight"><thead><tr><th>지평</th><th>전부</th>${Object.keys(FK).map(k => `<th>${FK[k]} 빼면</th>`).join("")}</tr></thead><tbody>
        ${Object.keys(A2).map(h => `<tr><td class="num">${h}일</td>${["full", ...Object.keys(FK)].map(k => { const z = A2[h][k]; return `<td>${z ? `${sg(z.exc, 2, "%")}<div class="ec-mut">AUC ${ok(z.auc) ? z.auc : "—"}</div>` : "—"}</td>`; }).join("")}</tr>`).join("")}
        </tbody></table></div><div class="ec-mut ec-unit">검증 구간 · 종합 로지스틱 v2에서 가족을 하나씩 빼 본 결과. 빼서 좋아지면 그 가족은 도움이 안 된 거예요.</div>`; };
    const calib = () => `<div class="ec-scroll"><table class="ec-tbl"><thead><tr><th>가족</th><th>브라이어(낮을수록 좋음)</th><th>기준(평균 확률)</th><th>구간별 예측 → 실제(표본)</th></tr></thead><tbody>
      ${fams.map(f => { const c = (R.calibration || {})[f]; return c ? `<tr><td><b>${esc(LQF[f])}</b></td><td class="num">${c.brier}</td><td class="num">${c.brier_base}</td><td class="ec-mut">${(c.bins || []).map(b => `${b[0]}%→${b[1]}%(${b[2]})`).join(" · ")}</td></tr>` : ""; }).join("")}</tbody></table></div>`;
    const fwd = () => { const F = dr.forward || {}, s = F.summary || {};
      return `<div class="ec-note">사전 등록 §8: 2026-12-16부터 매주 마지막 거래일의 유동성·종합 v2 픽을 기록만 하고(고치지 않음), 청산일이 지나면 한 번 채점해요. 지금까지 ${F.n || 0}줄${F.updated_et ? ` · 갱신 ${esc(F.updated_et)}` : ""}.</div>
        ${Object.keys(s).length ? `<div class="ec-scroll"><table class="ec-tbl ec-tight"><thead><tr><th>시장·가족</th><th>채점된 주</th><th>픽</th><th>절대 적중</th><th>초과 적중</th><th>평균 초과수익</th><th>등급</th></tr></thead><tbody>${Object.entries(s).map(([k, v]) => `<tr><td>${esc(k)}</td><td class="num">${v.weeks}</td><td class="num">${v.n}</td><td>${fx(v.hit_abs, 1, "%")}</td><td>${fx(v.hit_exc, 1, "%")}</td><td>${sg(v.exc, 2, "%")}</td><td class="ec-mut">${esc(v.grade)}</td></tr>`).join("")}</tbody></table></div>` : `<div class="ec-mut ec-unit">아직 채점된 기록이 없어요(첫 청산일 전).</div>`}`; };
    const methodR = () => `<ul class="ec-ul">${(dr.prereg || []).map(x => `<li>${esc(x)}</li>`).join("")}</ul>
      <ul class="ec-ul ec-mut"><li>유동성 특징 채움률(2012~): ${Object.entries(R.liq_cover || {}).map(([k, v]) => `${esc(((dr.names || {}).feature || {})[k] || k)} ${v}%`).join(" · ")}</li>
      <li>생존 편향: 지금 테마 구성 종목을 과거로 소급했어요. M2·H.8 과거 값은 수정치예요(수정 전 값 이력은 키 없이 받을 수 없어요).</li>
      <li>사전 등록 ${esc(meta.prereg_version || "")} · 계산 ${esc(meta.generated_et || "")} · 유동성 자료 기준 ${esc(meta.liq_asof || "")} · 문서 ${esc(meta.prereg_doc || "")}</li></ul>`;
    return `${head}${box}${famTbl}${["liquidity", "composite2"].map(f => DUP(`lq-${mk}-${f}`) ? dupNote(DUPC[`lq-${mk}-${f}`]) : liveTbl(f)).join("")}
      ${sub("lqr-a", "국면별 테마 수익 (연구 A)", "확대·중립·축소 국면의 비용 차감 초과수익 · 개발 2012~2020 vs 시험 " + yr + "~", regA, false)}
      ${sub("lqr-b", "선행 시차 (연구 B)", "0·1·2·4·8·13주 앞당김 · 시장·테마 간", leadT, false)}
      ${sub("lqr-c", "모형 비교 · 유동성을 더한 효과", "5·10·20·60거래일 · v1 종합 대비", cmp, false)}
      ${sub("lqr-ab", "가족 빼기 실험 · 확률 보정", "검증 구간", () => abl() + calib(), false)}
      ${sub("lqr-f", "전진 기록(깨끗한 표본 외 검증)", "2026-12-16~ 매주 기록 · 만기 후 채점", fwd, false)}
      ${sub("lqr-m", "방법 · 사전 등록 · 한계", "결과를 보기 전에 고정한 규칙", methodR, false)}`;
  }
  /* 유동성·종합 v2 TOP10 — ⑦ 연구 칸과 ⑧ 목록이 같이 쓴다(같은 파일·같은 행·같은 순서라 두 곳 순위가 늘 같다).
     변화 = 지난주 마지막 거래일 순위 대비(2026-12-16 원호스트 허락 요청 · 계산·순위와 무관한 표시 칸). */
  function lqTbl(dr, R, L, wk) {
    const NM = (dr.names && dr.names.model) || {};
    const rows = L.rows.map(x => { const th = x.th || {}; return `<tr><td class="num">${x.rank}</td><td>${mvr(x, "지난주", wk, R.live_date)}</td><td>${TLN(x)}${x.picked ? ` <span class="ec-tag ob" title="이번 주 실제 픽(관망 규칙 적용)">픽</span>` : ""}${reps(x.reps)}</td><td class="num">${fx(x.score, 0)}</td>
      <td>${L.calibrated && ok(x.p_up) ? `<b class="num">${x.p_up.toFixed(0)}%</b>` : `<span class="ec-mut" title="채택됐고 보정이 기준보다 나을 때만 확률을 보여요">—</span>`}</td><td>${sn(x.beta_nl, 2)}</td><td>${sg(x.regm, 2, "%")}</td>
      <td>${th.n ? `${fx(th.hit_abs, 0, "%")} · ${sg(th.exc, 2, "%")}<div class="ec-mut">픽 ${th.n}${nGrade(th.n)}</div>` : `<span class="ec-mut">시험에서 안 뽑힘</span>`}</td><td>${(x.why || []).map(esc).join(" · ") || "—"}</td><td>${(x.risk || []).map(esc).join(" · ") || "—"}</td><td>${grade(x.grade)}</td></tr>`; }).join("");
    return `<div class="ec-mut ec-unit">${esc(NM[L.model] || L.model)} · 선행 ${L.h}거래일${L.q != null ? ` · 관망 q${L.q}` : ""}${L.abstain ? " · 이번 주는 관망(1위 점수가 문턱 아래)" : ""} · 기준 ${esc(md(R.live_date))} 종가 · 그 주 국면 ${regTag((R.live_regime || {}).reg)}</div>
      <div class="ec-scroll"><table class="ec-tbl"><thead><tr><th>순위</th><th>변화</th><th>테마</th><th>점수</th><th>확률(보정)</th><th>순유동성 민감도 β</th><th>같은 국면 과거 주간 초과</th><th>시험 성적(이 테마)</th><th>주요 근거</th><th>위험</th><th>신뢰</th></tr></thead><tbody>${rows}</tbody></table></div>`;
  }
  /* 초보자용 같은 목록 — 같은 행·같은 순서를 쉬운 말로(확률은 채택·보정 통과 때만) */
  function lqEz(dr, R, L, f, us) {
    const NM = (dr.names && dr.names.model) || {}, wk = L.adopted ? lqWeak(R, f) : "";
    return `<div class="ec-mut ec-unit">기준 ${esc(md(R.live_date))} 종가 · ${esc(NM[L.model] || L.model)} · 예상 ${T("lead", "선행 기간")} ${L.h}거래일(${hzKo(L.h)})${L.abstain ? " · 이번 주는 관망(1위 점수가 문턱 아래라 쉬어요)" : ""} · 그 주 유동성 국면 ${regTag((R.live_regime || {}).reg)}</div>
      ${L.adopted ? (wk ? `<div class="ec-note">${wk}</div>` : "") : `<div class="ec-note">이 순위를 만든 모형은 ${T("oos", "표본 외")} 시험 기준을 넘지 못해 <b>예측력이 검증되지 않았어요</b> — 참고용이에요.</div>`}
      ${ezList(L.rows, x => { const th = x.th || {};
        return `${TLN(x)} ${mvr(x, "지난주", us && f, R.live_date)}${x.picked ? ` <span class="ec-tag ob" title="이번 주 실제 픽(관망 규칙 적용)">이번 주 픽</span>` : ""} ${grade(x.grade)}${reps(x.reps)}
          <div class="ez-why">올라갈 근거: ${(x.why || []).map(plain).join(" · ") || "—"}</div>
          <div class="ez-why">내려갈 위험: ${(x.risk || []).map(plain).join(" · ") || "—"}</div>
          <div class="ez-why">이 테마의 과거 검증: ${th.n ? `${fx(th.hit_abs, 0, "%")} 적중 · ${T("nsamp", "표본")} ${th.n}${nGrade(th.n)}` : "시험 기간에 뽑힌 적이 없어 검증 자료 없음"}${L.calibrated && ok(x.p_up) ? ` · 상승 확률(보정) ${x.p_up.toFixed(0)}%` : ""}</div>`; }, 10)}`;
  }
  /* ⑧ 안의 유동성·종합 v2 TOP10 — 펼칠 때만 ⑦ 연구 파일(liquidity-research.json)을 불러온다. */
  function lq8(mk, f, pro) {
    if (DUP(`lq-${mk}-${f}`)) return dupNote(DUPC[`lq-${mk}-${f}`]);
    const d = S.data.lqr, R = d && (d.markets || {})[mk], L = R && (R.live || {})[f];
    const st = !L ? "" : L.adopted ? (lqWeak(R, f) ? " — 사전 기준 통과 · 확정 아님" : " — 검증 통과") : " — 예측력 미검증 · 참고용";
    const subt = !d ? "유동성 상세 추적의 연구와 같은 자료 · 펼치면 불러와요" : L ? `예상 선행 ${L.h}거래일 · ${L.calibrated ? "확률(보정) 표시" : "확률 표시 안 함"} · 유동성 상세 추적과 같은 순위` : "이 시장 순위 없음";
    return sub(`lr8-${mk}-${f}`, `${LQF[f] || f} TOP10${st}`, subt, () => {
      const d2 = need("lqr"); if (!d2) return wait("lqr");
      const R2 = (d2.markets || {})[mk] || {}, L2 = (R2.live || {})[f];
      if (!L2) return `<div class="ec-note">${esc(R2.status || "이 시장에는 이 순위가 없어요.")}</div>`;
      if (!L2.rows) return `<div class="ec-note">${esc(L2.status || "순위 없음")}</div>`;
      return pro ? lqTbl(d2, R2, L2, mk === "us" ? f : "") : lqEz(d2, R2, L2, f, mk === "us");
    }, false);
  }
  /* 펜타곤 피자 지수 — 자동 수집·재게시하지 않는 이유(tools/econ-daily.py PIZZA, 확인일 표시)와 공식 대체 자료(재무부 DTS 국방부 현금 지출). */
  function pizzaBlock(pz) {
    const src = pz.sources || [];
    const two = `<div class="ec-cards"><div class="ec-card"><div class="ec-ct">실제 피자 주문량</div><div class="ec-kv"><b>공개 자료 없음</b></div><div class="ec-mut">가게·배달 앱 내부 자료라 공개된 집계가 없어요.</div></div>
      <div class="ec-card"><div class="ec-ct">지도 서비스 혼잡도 추정</div><div class="ec-kv"><b>이 사이트에 옮기지 않음</b></div><div class="ec-mut">피자 지수 사이트들의 원자료(구글 지도 '붐빔')는 약관상 추출·저장·재배포가 금지돼요. 아래 링크에서 직접 보세요.</div></div></div>`;
    const tbl = src.length ? `<div class="ec-scroll"><table class="ec-tbl"><thead><tr><th>출처</th><th>무엇을 재나</th><th>갱신</th><th>API·피드</th><th>이용 조건</th><th>이 사이트 판단</th></tr></thead><tbody>${src.map(s => `<tr><td><b>${esc(s.name)}</b></td><td>${esc(s.basis)}</td><td class="ec-mut">${esc(s.update)}</td><td class="ec-mut">${esc(s.api)}</td><td class="ec-mut">${esc(s.terms)}</td><td>${esc(s.verdict)}</td></tr>`).join("")}</tbody></table></div>
      <div class="ec-mut ec-unit">확인일 ${esc(pz.checked || "—")} · 각 사이트의 공개 페이지·약관·robots.txt를 확인한 결과예요(자동 수집 안 함).</div>` : "";
    return `<div class="ec-h3">🍕 펜타곤 피자 지수 <span class="ec-tag nv">비공식 · 점수 미반영</span></div>
      ${pz.basis ? `<div class="ec-kv">${esc(pz.basis)}</div>` : ""}${src.length ? two : ""}${tbl}
      <ul class="ec-ul">${(pz.notes || []).map(x => `<li>${esc(x)}</li>`).join("")}</ul>
      <div class="ec-links">${(pz.links || []).map(l => `<a href="${esc(l.url)}" target="_blank" rel="noopener noreferrer nofollow">${esc(l.name)} ↗</a>`).join("")}</div>
      ${sub("pz-dod", "공식 대체 자료 — 국방부 일일 현금 지출(재무부 DTS)", "실제 집행액 · 군사 활동 예측 지표 아님 · 유동성 상세 추적과 같은 자료", () => need("lq") ? dodCard(S.data.lq) : wait("lq"), true)}`;
  }
  /* 국방부 현금지출 관측 창(nb-detail.js) — 이 칸 안에서만 보여 준다. 펼칠 때만 모듈과 자료를 받고, 다시 그려도 고른 날짜가 남도록 만든 창을 그대로 끼운다.
     예측 검증을 통과하지 못한 관측 자료라 점수·순위·신호 계산과 이어져 있지 않다. */
  let DW = null, DWS = 0;
  function dodWin() {
    const a = need("lq"), b = need("dod"); if (!a || !b) return wait(a ? "dod" : "lq");
    if (!window.nbDetail) {
      if (DWS === 2) { DWS = 0; return `<div class="ec-note">화면을 불러오지 못했어요. 접었다가 다시 펼쳐 주세요.</div>`; }
      if (!DWS) { DWS = 1; const c = document.createElement("script"); c.src = "nb-detail.js?v=2"; c.onload = () => { DWS = 0; late(rerender); }; c.onerror = () => { DWS = 2; late(rerender); }; document.head.append(c); }
      return `<div class="ec-note">불러오는 중…</div>`;
    }
    if (!DW) { DW = document.createElement("div"); DW.className = "nbd-h"; try { window.nbDetail(DW, a, b); } catch (e) { DW = null; throw e; } }
    queueMicrotask(() => { const q = document.querySelector("#ecTab [data-dodw]"); if (q && DW && DW.parentNode !== q) q.replaceChildren(DW); });
    return `<div data-dodw></div>`;
  }
  function dodCard(d) {
    const LT = d.latest || {}, dd = d.dod || {}, ya = d.yago || {}, x = LT.dod20 || {}, m = d.meta || {}, pend = pendTxt(d, ["flows"]);
    const yo = dd.yago_ok && ok(ya.dod20) && ok(x.v) && ya.dod20 ? ` · 1년 전 같은 때 ${fx(ya.dod20, 1)}B(${sg((x.v / ya.dod20 - 1) * 100, 1, "%")})` : dd.yago_ok ? "" : " · 1년 전 비교 안 함(그사이 재무부 분류 변경)";
    return `<div class="ec-kv">최근 20영업일 국방부 현금 지출 <b class="num">${fx(x.v, 1)}B</b>(${esc(usdW(x.v, m.asof).replace(" (", " · ").replace(/\)$/, ""))}) · 20영업일 전 대비 ${sn((x.chg || {})["20"], 1)}B${yo}</div>
      ${dodChart(d, 140)}
      <div class="ec-fresh">출처 미 재무부 Fiscal Data(Daily Treasury Statement · 제한 없이 재사용 가능한 공개 자료) · 관측일 ${esc(md((d.obs || {}).flows))} · 계산 기준 ${esc(m.asof || "—")} · 갱신 ${esc(m.generated_et || "—")}${pend.length ? `<br>${pend.join(" · ")}` : ""}</div>
      <ul class="ec-ul ec-mut"><li>급여·연금·의료·조달 대금처럼 실제로 나간 돈이에요. 군사 활동이나 전쟁 가능성을 예측하는 지표가 아니에요.</li><li>종합 점수·판정·테마 순위 어디에도 넣지 않아요.</li></ul>`;
  }
  const lqSub = d => { const r = (d.regime || {}).now, nl = ((d.latest || {}).nl || {}); return `기준 ${esc(md((d.meta || {}).asof))} · 순유동성 ${esc(usdW(nl.v, (d.meta || {}).asof))} · 국면 ${esc(REGKO[r] || "—")} · 재무부·연준·뉴욕 연은`; };

  /* ── ⑧ 선행 테마 연구(표본 외 검증) — tools/lead-research.py · 사전등록 docs/2026-12-16-lead-research.md (2026-12-16 원호스트 허락 요청) ──
     사전등록 기준을 통과(채택)한 가족만 '예상 상승 확률'(검증 구간으로 보정)을 보여 준다. 나머지는 '검증 미통과 · 운영 순위 아님'으로
     접어 두고 확률을 내지 않는다. 원장 아님 · 사이트 판정·테마 점수·전체순위와 무관. */
  const LF = { econ: "실물경제", options: "옵션시장(변동성 지수)", composite: "종합", tech: "기술", geo: "지정학" };
  const LFO = ["econ", "options", "composite", "tech", "geo"];
  const grade = g => `<span class="ec-q ${g === "A" ? "hi" : g === "B" ? "mid" : "lo"}" title="A 채택·시험 픽 200+ · B 채택·50+ · C 검증만 통과 · D 미통과 · 실물경제 자료가 120일 넘게 묵었으면 한 단계 내림">${esc(g || "—")}</span>`;
  const nGrade = n => n >= 50 ? "" : n >= 30 ? " · 방향만" : n >= 15 ? " · 참고" : " · 신뢰 불가";
  /* 기준 통과 설정 — 가족 대표(표시 지평)만 보면 다른 지평에서 통과한 설정이 화면에서 빠진다(2026-12-16 첫 실제 실행: 미장 기술·모멘텀 20거래일).
     표시 지평 규칙은 사전등록대로 두고, 통과 사실은 가족×지평 전체에서 세어 그대로 보인다. */
  const passOf = R => Object.entries(R.selected || {}).flatMap(([f, hs]) => Object.entries(hs || {}).filter(([, x]) => x && x.adopted).map(([h, x]) => ({ f, h: +h, s: x })));
  const nTested = R => Object.values(R.selected || {}).reduce((a, hs) => a + Object.values(hs || {}).filter(x => x && x.test).length, 0);
  /* 주당 픽 — 사전등록 문서는 '1위가 문턱보다 낮으면 그 주는 쉰다'만 적었는데 구현(picks_for)은 문턱을 상위 3개 픽마다 걸었다.
     순위 점수(모멘텀)는 1위만 늘 문턱을 넘어 '매주 1위 1개'가 된다 — 통과 설정이 이 차이에서 나왔는지 화면에 그대로 밝힌다(2026-12-16). */
  const perWeek = p => { const t = p.s.test || {}; return t.sig_weeks ? t.n / t.sig_weeks : NaN; };
  function a7sub(d) {
    const M = d.markets || {}, f = m => { const R = M[m] || {}; if (!R.display) return ""; const p = passOf(R);
      const k = (d.meta || {}).k || 3;
      return `${m === "us" ? "미장" : "국장"} 기준 통과 ${p.length}/${nTested(R)}${p.length ? `(${p.map(x => `${LF[x.f] || x.f} ${x.h}일${perWeek(x) < k - 0.5 ? " — 구현 차이로 확정 아님" : ""}`).join("·")})` : ""}`; };
    return esc([f("us"), f("kr")].filter(Boolean).join(" · ") + ` · 시험 ${String((d.meta || {}).test_start || "").slice(0, 4)}~ · ${md(String((d.meta || {}).generated_et || "").slice(0, 10))} 계산`);
  }
  function a7(d) {
    if (!PRO()) return a7e(d);
    const M = d.markets || {}, mk = M[S.lm] ? S.lm : (M.us ? "us" : "kr"), R = M[mk] || {}, meta = d.meta || {};
    const NM = (d.names && d.names.model) || {}, FK = (d.names && d.names.feature) || {};
    const head = seg([["us", "🇺🇸 미국"], ["kr", "🇰🇷 한국"]].map(([k, l]) => btn("lm:" + k, l, mk === k)));
    if (!R.display) return head + `<div class="ec-note">${esc(R.status || "이 시장 결과가 없어요.")}</div>`;
    const fams = LFO.filter(f => R.display[f]);
    const adopted = fams.filter(f => R.display[f].adopted);
    const cost = (meta.cost_pct || {})[mk];
    const pass = passOf(R), tested = nTested(R), yr = esc(String(meta.test_start || "").slice(0, 4));
    const rankFams = mk === "us" ? ["econ", "options", "composite"] : ["options", "composite"];
    const pdesc = p => { const t = p.s.test || {}; return `<b>${esc(LF[p.f] || p.f)} · ${esc(NM[p.s.model] || p.s.model)} · ${p.h}거래일</b> — 시험 절대 적중 ${fx(t.hit_abs, 1, "%")}${t.ci_abs ? `(95% ${t.ci_abs[0]}~${t.ci_abs[1]}%)` : ""} · 초과 적중 ${fx(t.hit_exc, 1, "%")} · 비용 차감 초과수익 ${sg(t.exc, 2, "%")}${t.ci_exc ? `(95% ${t.ci_exc[0]}~${t.ci_exc[1]}%)` : ""} · 픽 ${t.n || 0}(주당 ${isFinite(perWeek(p)) ? perWeek(p).toFixed(1) : "—"}개) · q ${ok(t.q_bh) ? t.q_bh : "—"} · MDD ${sn(t.mdd, 1, "%")}`; };
    const pnotes = () => { const n = [], K = meta.k || 3;
      pass.forEach(p => { const t = p.s.test || {}, per = perWeek(p); if (!(per < K - 0.5)) return;
        const b = ((((R.models || {})[p.s.model] || {})[String(p.h)]) || {}).test || {}, same = t.freq === 100;
        n.push(`${LF[p.f] || p.f} ${p.h}거래일 통과 설정은 주당 픽이 ${per.toFixed(1)}개예요. 사전등록 문서는 '1위가 문턱보다 낮으면 그 주는 쉰다'만 적었는데, 구현은 문턱을 픽마다 걸어 문턱 아래 2·3위도 뺐어요.`
          + (same ? ` 이 설정은 1위가 늘 문턱을 넘어(신호 주 100%) 문서대로라면 관망 없는 상위 ${K}개와 같고, 그 성적은 시험 ${b.hit_abs}% · 초과 적중 ${b.hit_exc}% · 초과수익 ${b.exc > 0 ? "+" : ""}${b.exc}%${(!(b.hit_abs >= 60) || !(b.hit_exc >= 50) || !(b.exc > 0)) ? "로 기준 미달이에요" : "예요"}.` : " 문서대로의 성적은 따로 계산하지 않았어요.")
          + " 문서와 구현이 어긋난 데서 나온 통과라 확정 채택으로 보지 않아요(계산은 실제 실행 전에 커밋한 코드 그대로이고, 결과를 본 뒤 바꾸지 않았어요)."); });
      if (pass.some(p => !rankFams.includes(p.f))) n.push(`운영 순위 가족(${rankFams.map(f => LF[f]).join("·")})이 아닌 설정은 순위 목록이 없어요 — 기술·모멘텀은 사전등록에서 비교 기준으로 둔 모형이에요.`);
      if (pass.some(p => { const c = (p.s.test || {}).ci_abs; return c && c[0] < 60; })) n.push("적중률 95% 구간 하단이 60% 아래라 '60% 이상'이 통계적으로 확인된 것은 아니에요(50%보다 낫다는 것까지만).");
      n.push("지금 구성 종목으로 과거 테마 지수를 만들어 생존 편향이 섞여 있어요 — 실제보다 좋게 나올 수 있어요(아래 '모형 비교'의 '모든 테마 평균' 행도 같은 편향).");
      if (pass.some(p => R.display[p.f] && R.display[p.f].h !== p.h)) n.push("가족 대표 지평(아래 표)은 검증 초과수익이 가장 큰 지평으로 미리 정해 두어 통과 지평과 다를 수 있어요.");
      return n.map(esc).join(" "); };
    const box = adopted.length
      ? `<div class="ec-okbox"><b>채택 ${adopted.length}개</b> — ${adopted.map(f => `${esc(LF[f])}(${R.display[f].h}거래일)`).join(" · ")}. 사전등록 기준(표본 외 ${esc(String(meta.test_start || "").slice(0, 4))}~ 절대 적중 60%·초과 적중 50%·비용 차감 초과수익 &gt; 0·BH q &lt; 0.10·전후반 55%)을 모두 넘었어요. 그래도 과거 통계예요.</div>`
      : pass.length
      ? `<div class="ec-warnbox"><b>운영 순위 목표 미달</b> — ${rankFams.map(f => esc(LF[f])).join("·")} 순위 가족은 표본 외(${yr}~)에서 사전등록 기준을 넘지 못해 아래 순위는 <b>참고용</b>이고 상승 확률은 표시하지 않아요.
          <div style="margin-top:6px">기준(절대 적중 60%·초과 적중 50%·비용 차감 초과수익 &gt; 0·BH q &lt; 0.10·전후반 55%)을 모두 넘은 설정은 가족×지평 ${tested}개 중 ${pass.length}개: ${pass.map(pdesc).join(" / ")}</div>
          <div class="ec-mut" style="margin-top:4px">${pnotes()}</div></div>`
      : `<div class="ec-warnbox"><b>목표 미달</b> — 표본 외(${yr}~)에서 절대 적중 60%·비용 차감 초과수익 &gt; 0 등 사전등록 기준을 모두 넘은 설정이 없어요(가족×지평 ${tested}개 전부). 아래 순위는 <b>참고용</b>이고 상승 확률은 표시하지 않아요.</div>`;
    const sel = f => (((R.selected || {})[f] || {})[String(R.display[f].h)]) || {};
    const famRow = f => {
      const D = R.display[f], s = sel(f), v = s.val || {}, t = s.test || {};
      return `<tr><td><b>${esc(LF[f] || f)}</b><div class="ec-mut">${esc(NM[D.model] || D.model)}</div></td>
        <td class="num">${D.h}거래일${D.q != null ? `<div class="ec-mut">관망 q${D.q}</div>` : ""}</td>
        <td>${fx(v.hit_abs, 1, "%")} · ${sg(v.exc, 2, "%")}<div class="ec-mut">픽 ${v.n || 0}</div></td>
        <td><b>${fx(t.hit_abs, 1, "%")}</b> · 초과 ${fx(t.hit_exc, 1, "%")}<div class="ec-mut">${t.ci_abs ? `95% ${t.ci_abs[0]}~${t.ci_abs[1]}%` : ""}</div></td>
        <td>${sg(t.exc, 2, "%")}<div class="ec-mut">${t.ci_exc ? `95% ${t.ci_exc[0]}~${t.ci_exc[1]}%` : ""}</div></td>
        <td class="num">${t.n || 0}<div class="ec-mut">신호 주 ${fx(t.freq, 0, "%")}${t.sig_weeks ? ` · 주당 ${(t.n / t.sig_weeks).toFixed(1)}개` : ""}</div></td>
        <td>${fx(t.payoff, 2)}<div class="ec-mut">MDD ${sn(t.mdd, 1, "%")}</div></td>
        <td class="num">${ok(t.q_bh) ? t.q_bh : "—"}</td>
        <td class="ec-why">${D.adopted ? `<span class="ec-tag va">채택</span>` : `<span class="ec-tag nv">미채택</span><div class="ec-mut">${(s.why || []).map(esc).join(" · ")}</div>`}${pass.filter(p => p.f === f && p.h !== D.h).map(p => `<div style="margin-top:4px"><span class="ec-tag va">${p.h}거래일 설정은 계산상 기준 통과</span> <span class="ec-mut">${esc(NM[p.s.model] || p.s.model)} · 시험 ${fx((p.s.test || {}).hit_abs, 1, "%")} · ${sg((p.s.test || {}).exc, 2, "%")}${perWeek(p) < (meta.k || 3) - 0.5 ? " · 구현 차이로 확정 아님" : ""} (위 설명)</span></div>`).join("")}</td></tr>`;
    };
    const liveTbl = f => {
      const L = (R.live || {})[f]; if (!L) return "";
      if (!L.rows) return `<div class="ec-note">${esc(L.status || "순위 없음")}</div>`;
      const s = sel(f), t = s.test || {};
      const line = `<div class="ec-mut ec-unit">${esc(NM[L.model] || L.model)} · 선행 ${L.h}거래일 · 시험 ${esc(String(meta.test_start || "").slice(0, 4))}~ 픽 ${t.n || 0}개 적중 ${fx(t.hit_abs, 1, "%")} · 비용(${ok(cost) ? cost.toFixed(2) : "—"}%) 차감 초과수익 ${sg(t.exc, 2, "%")} · 기준 ${esc(md(R.live_date))} 종가</div>`;
      const rows = L.rows.map(r => { const th = r.th || {}, tn = th.n || 0; return `<tr>
        <td class="num">${r.rank}</td><td>${mvr(r, "지난주")}</td><td>${TLN(r)}${reps(r.reps)}</td><td class="num">${fx(r.score, 0)}</td>
        <td>${L.adopted && ok(r.p_up) ? `<b class="num">${r.p_up.toFixed(0)}%</b><div class="ec-mut">초과 ${fx(r.p_exc, 0, "%")}</div>` : `<span class="ec-mut" title="검증 미통과 모형은 확률을 내지 않아요">—</span>`}</td>
        <td>${tn ? `${fx(th.hit_abs, 0, "%")}<div class="ec-mut">${esc(nGrade(tn).replace(" · ", "") || "사용 가능")}${th.ci ? ` · 단순 95% ${th.ci[0]}~${th.ci[1]}%` : ""}${ok(th.mdd) ? ` · MDD ${sn(th.mdd, 1, "%")}` : ""}</div>` : `<span class="ec-mut">시험에서 안 뽑힘</span>`}</td>
        <td class="num">${tn}</td><td class="num">${L.h}거래일</td><td>${tn ? sg(th.exc, 2, "%") : "—"}</td>
        <td class="ec-tx">${(r.why || []).map(esc).join(" · ") || "—"}</td><td class="ec-tx">${(r.risk || []).map(esc).join(" · ") || "—"}</td>
        <td><span class="ec-mut">가격 ${esc(md((r.fresh || {}).px))}${(r.fresh || {}).econ ? ` · 실물 ${esc(r.fresh.econ)}(${r.fresh.econ_age}일)` : ""}</span></td><td>${grade(r.grade)}</td></tr>`; }).join("");
      const tbl = `${line}<div class="ec-scroll"><table class="ec-tbl"><thead><tr><th>순위</th><th>변화</th><th>테마 · 대표 종목</th><th>점수(0~100)</th><th>예상 상승 확률(보정)</th><th>과거 검증 승률(이 테마)</th><th>표본 수</th><th>예상 선행</th><th>평균 초과수익(비용 차감)</th><th>주요 상승 근거</th><th>하락 위험</th><th>자료 신선도</th><th>신뢰</th></tr></thead><tbody>${rows}</tbody></table></div>`;
      return L.adopted ? `<div class="ec-h3">${esc(LF[f])} TOP10 ${TAG.va}</div>${tbl}`
        : sub(`lr-${mk}-${f}`, `${LF[f]} TOP10 — 검증 미통과 · 운영 순위 아님`, `${esc(NM[L.model] || L.model)} · 확률 표시 안 함 · 참고용`, () => tbl, false);
    };
    const H = (meta.horizons || [1, 3, 5, 10, 20, 60]).map(String), lh = H.includes(S.lh) ? S.lh : "20";
    const cmp = () => {
      const MM = R.models || {}, b = (R.baselines || {})[lh] || {}, bv = b.val || {}, bt = b.test || {};
      return `${seg(H.map(h => btn("lh:" + h, h + "일", lh === h)))}
        <div class="ec-mut ec-unit">관망 없이 매주 점수 상위 3개를 다음 거래일 종가에 사서 ${lh}거래일 뒤 종가에 판 성적(비용 차감) · 검증 2016~2020 · 시험 ${esc(String(meta.test_start || "").slice(0, 4))}~</div>
        <div class="ec-scroll"><table class="ec-tbl"><thead><tr><th>모형</th><th>가족</th><th>검증 적중 · 초과수익</th><th>시험 적중 · 초과 적중</th><th>시험 초과수익</th><th>시험 픽</th></tr></thead><tbody>
        ${Object.keys(MM).map(nm => { const r = (MM[nm] || {})[lh] || {}, v = r.val || {}, t = r.test || {}; const fam = ((d.names || {}).model_family || {})[nm]; return `<tr><td><b>${esc(NM[nm] || nm)}</b></td><td class="ec-mut">${esc(LF[fam] || "")}</td><td>${fx(v.hit_abs, 1, "%")} · ${sg(v.exc, 2, "%")}</td><td>${fx(t.hit_abs, 1, "%")} · ${fx(t.hit_exc, 1, "%")}</td><td>${sg(t.exc, 2, "%")}</td><td class="num">${t.n || 0}</td></tr>`; }).join("")}
        <tr><td><b>기준: 모든 테마 평균</b></td><td></td><td>${fx(bv.all_hit_abs, 1, "%")} · ${sg(bv.all_exc, 2, "%")}</td><td>${fx(bt.all_hit_abs, 1, "%")} · ${fx(bt.all_hit_exc, 1, "%")}</td><td>${sg(bt.all_exc, 2, "%")}</td><td class="num">${bt.n_theme_weeks || 0}</td></tr>
        <tr><td><b>기준: 벤치마크(${esc(mk === "us" ? "SPY" : "KODEX 200")})</b></td><td></td><td>${fx(bv.bench_hit_abs, 1, "%")} · 평균 ${sg(bv.bench_mean, 2, "%")}</td><td>${fx(bt.bench_hit_abs, 1, "%")}</td><td>평균 ${sg(bt.bench_mean, 2, "%")}</td><td></td></tr>
        </tbody></table></div><div class="ec-mut ec-unit">기준(모멘텀·모든 테마 평균·벤치마크)보다 나은지 같이 보세요. 모형마다 검증에서 가장 좋은 지평이 달라 이 표 하나로 고르지 않아요.</div>`;
    };
    const thStats = () => { const PT = R.per_theme || {}, fs = fams.filter(f => (PT[f] || []).length), lt = fs.includes(S.lt) ? S.lt : fs[0];
      if (!lt) return `<div class="ec-note">테마별 성적이 없어요.</div>`;
      const NMT = Object.fromEntries((R.themes || []).map(x => [x.key, x.name])), D = R.display[lt] || {};
      const rows = (PT[lt] || []).slice().sort((x, y) => (y.n || 0) - (x.n || 0) || (y.exc || -99) - (x.exc || -99));
      return `${seg(fs.map(f => btn("lt:" + f, LF[f] || f, lt === f)))}
        <div class="ec-mut ec-unit">${esc(LF[lt] || lt)} 표시 설정(${esc(NM[D.model] || D.model || "")} · ${D.h}거래일${D.q != null ? ` · 관망 q${D.q}` : ""})으로 시험 구간(${esc(String(meta.test_start || "").slice(0, 4))}~)에 그 테마가 뽑혔을 때의 성적 · 비용 차감 · 구간 = 단순 윌슨 95%${D.h > 5 ? ` — ${D.h}거래일 보유가 매주 겹쳐 실제 불확실성보다 좁아요` : ""} · MDD = 겹치지 않게 ${Math.max(1, Math.ceil((D.h || 5) / 5))}주 간격 복리</div>
        <div class="ec-scroll"><table class="ec-tbl"><thead><tr><th>테마</th><th>픽</th><th>절대 적중</th><th>95% 구간</th><th>초과 적중</th><th>평균 수익</th><th>초과수익</th><th>손익비</th><th>MDD</th></tr></thead><tbody>
        ${rows.map(r => `<tr><td><b>${esc(NMT[r.key] || r.key)}</b></td><td class="num">${r.n || 0}<div class="ec-mut">${esc(nGrade(r.n || 0).replace(" · ", "") || "사용 가능")}</div></td><td>${fx(r.hit_abs, 1, "%")}</td><td class="ec-mut">${r.ci ? `${r.ci[0]}~${r.ci[1]}%` : "—"}</td><td>${fx(r.hit_exc, 1, "%")}</td><td>${sg(r.mean, 2, "%")}</td><td>${sg(r.exc, 2, "%")}</td><td>${fx(r.payoff, 2)}</td><td>${sn(r.mdd, 1, "%")}</td></tr>`).join("")}
        </tbody></table></div><div class="ec-mut ec-unit">표본 등급: 50+ 사용 가능 · 30~50 방향만 · 15~30 참고 · 15 미만 신뢰 불가. 테마를 여럿 보면 우연히 좋은 테마가 섞여요(다중 비교) — 한 테마 숫자로 고르지 마세요.</div>`; };
    const regimes = () => `<div class="ec-scroll"><table class="ec-tbl"><thead><tr><th>가족(표시 설정)</th><th>상승장</th><th>하락장</th><th>횡보</th><th>고변동(20일 변동성 25%↑)</th><th>시험 전반 · 후반</th></tr></thead><tbody>
      ${fams.map(f => { const t = sel(f).test || {}, g = t.regime || {}; const c = k => g[k] ? `${fx(g[k].hit_abs, 0, "%")} · ${sg(g[k].exc, 2, "%")}<div class="ec-mut">픽 ${g[k].n}${nGrade(g[k].n)}</div>` : "—"; return `<tr><td><b>${esc(LF[f])}</b></td><td>${c("bull")}</td><td>${c("bear")}</td><td>${c("side")}</td><td>${c("hivol")}</td><td>${fx(t.h1_abs, 0, "%")} · ${fx(t.h2_abs, 0, "%")}</td></tr>`; }).join("")}
      </tbody></table></div><div class="ec-mut ec-unit">칸 = 절대 적중 · 비용 차감 초과수익(시험). 국면 = 벤치마크 200일선과 그 기울기.</div>`;
    const prerise = () => `<div class="ec-scroll"><table class="ec-tbl"><thead><tr><th>가족</th><th>큰 상승(상위 10%) 중 미리 뽑은 비율</th><th>무작위로 뽑았을 때</th><th>뽑은 것 중 큰 상승 비율</th><th>기준</th></tr></thead><tbody>
      ${fams.map(f => { const p = (R.pre_rise || {})[f]; return p ? `<tr><td><b>${esc(LF[f])}</b></td><td>${fx(p.recall, 1, "%")}</td><td>${fx(p.random, 1, "%")}</td><td>${fx(p.precision, 1, "%")}</td><td>${fx(p.base, 0, "%")}</td></tr>` : ""; }).join("")}
      </tbody></table></div><div class="ec-mut ec-unit">시험 구간 · 관망 없이 매주 상위 3개 기준. '미리 뽑은 비율'이 무작위보다 커야 오르기 전에 잡는다고 볼 수 있어요.</div>`;
    const leads = () => { const L = R.lead || {}; return `<div class="ec-scroll"><table class="ec-tbl"><thead><tr><th>점수</th>${H.map(h => `<th>${h}일</th>`).join("")}</tr></thead><tbody>
      ${Object.keys(L).map(nm => `<tr><td><b>${esc(NM[nm] || nm)}</b></td>${H.map(h => { const x = (L[nm] || {})[h] || {}, a = x.dev || {}, b = x.test || {}; return `<td>${sn(a.ic, 3)}<div class="ec-mut">t ${ok(a.t) ? a.t : "—"} · 시험 ${sn(b.ic, 3)}</div></td>`; }).join("")}</tr>`).join("")}
      </tbody></table></div><div class="ec-mut ec-unit">칸 = 주간 순위 상관(IC, 비용 차감 초과수익과) · 위 = 개발 2012~2020(t = 뉴이-웨스트) · 아래 = 시험. 어느 지평에서 IC가 가장 큰지가 '선행 기간'이에요. 상관은 인과가 아니에요.</div>`; };
    const feats = () => { const F = R.features || {}, A = R.ablation || {};
      return ["5", "20"].map(h => `<div class="ec-h3">지표별 근거 — ${h}거래일 (개발 2012~2020)</div><div class="ec-scroll"><table class="ec-tbl"><thead><tr><th>지표</th><th>가족</th><th>IC</th><th>t</th><th>약한·중복 제거 뒤 남음(2012~2015로 선택)</th></tr></thead><tbody>
        ${(F[h] || []).map(r => `<tr><td>${esc(r.ko || FK[r.f] || r.f)}</td><td class="ec-mut">${esc(((d.names || {}).family || {})[r.fam] || r.fam)}</td><td>${sn(r.ic, 3)}</td><td class="num">${ok(r.t) ? r.t : "—"}</td><td>${r.kept ? "✓ 채택" : `<span class="ec-mut">제외</span>`}</td></tr>`).join("")}</tbody></table></div>`).join("")
        + `<div class="ec-h3">가족 하나씩 빼기 — 종합 로지스틱(검증 구간)</div><div class="ec-scroll"><table class="ec-tbl"><thead><tr><th>지평</th><th>전부</th>${["T", "O", "E", "G", "M"].map(k => `<th>${esc((((d.names || {}).family || {})[k]) || k)} 빼면</th>`).join("")}</tr></thead><tbody>
        ${Object.keys(A).map(h => `<tr><td class="num">${h}일</td>${["full", "T", "O", "E", "G", "M"].map(k => { const x = A[h][k]; return `<td>${x ? `${sg(x.exc, 2, "%")}<div class="ec-mut">AUC ${ok(x.auc) ? x.auc : "—"}</div>` : "—"}</td>`; }).join("")}</tr>`).join("")}
        </tbody></table></div><div class="ec-mut ec-unit">칸 = 검증 구간 비용 차감 초과수익(관망 없이 상위 3개)과 AUC(0.5 = 무작위). 빼서 좋아지면 그 가족은 도움이 안 된 것.</div>`; };
    const calib = () => `<div class="ec-scroll"><table class="ec-tbl"><thead><tr><th>가족</th><th>브라이어 점수(낮을수록 좋음)</th><th>기준(시험 평균 적중률을 그대로 쓸 때)</th><th>구간별 예측 → 실제</th></tr></thead><tbody>
      ${fams.map(f => { const c = (R.calibration || {})[f]; return c ? `<tr><td><b>${esc(LF[f])}</b></td><td class="num">${c.brier}</td><td class="num">${c.brier_base}</td><td class="ec-mut">${(c.bins || []).map(b => `${b[0]}%→${b[1]}%(${b[2]})`).join(" · ")}</td></tr>` : ""; }).join("")}
      </tbody></table></div><div class="ec-mut ec-unit">검증 구간으로 맞춘 보정(등위 회귀)을 시험 구간에 적용. 기준보다 낮아야 확률에 정보가 있어요.</div>`;
    const method = () => { const D = d.data || {}; return `<ul class="ec-ul">${(d.prereg || []).map(x => `<li>${esc(x)}</li>`).join("")}</ul>
      <ul class="ec-ul ec-mut"><li>${esc(D.options_note || "")}</li><li>${esc(D.kr_econ_note || "")}</li>
      <li>생존 편향: 지금 테마 구성 종목·업종 분류를 과거로 소급했어요. 실물경제 과거 값은 개정치예요(발표 지연은 보수적으로 적용).</li>
      <li>실물경제 지연 점검: econ-daily 식과 최대 차이 ${esc(String((D.econ_check || {}).max_abs_diff ?? "—"))} (${(D.econ_check || {}).pairs || 0}쌍) · 지연을 통상보다 길게 쓴 지표 ${(D.econ_lags || []).filter(x => x.used > x.reg_lag).length}/${(D.econ_lags || []).length}개</li>
      <li>사전등록 ${esc(meta.prereg_version || "")} · 계산 ${esc(meta.generated_et || "")} · 문서 docs/2026-12-16-lead-research.md</li></ul>`; };
    return `${head}${box}
      <div class="ec-h3">가족별 결과 — 검증으로 고른 설정을 시험에서 한 번 평가 ${TAG.va}</div>
      <div class="ec-scroll"><table class="ec-tbl"><thead><tr><th>가족 · 모형</th><th>지평</th><th>검증 적중 · 초과수익</th><th>시험 절대 적중 · 초과 적중</th><th>시험 초과수익(비용 차감)</th><th>시험 픽</th><th>손익비 · MDD</th><th>q(BH)</th><th>판정</th></tr></thead><tbody>${fams.map(famRow).join("")}</tbody></table></div>
      ${LST8(mk).map(f => LQ8[f] ? lq8(mk, f, true) : liveTbl(f)).join("")}
      ${mk === "kr" ? `<div class="ec-note">${esc((d.data || {}).kr_econ_note || "")}</div>` : ""}
      ${lx8(mk, true)}
      ${sub("lr-cmp", "모형 비교 (지평별)", "모멘텀·기술·옵션·실물경제·지정학·종합 · 고정·동적 가중 · 로지스틱 · 조건부 확률 · 트리 · 앙상블", cmp, false)}
      ${sub("lr-th", "테마별 시험 성적", "픽 · 적중 · 95% 구간 · 평균 · 초과수익 · 손익비 · MDD", thStats, false)}
      ${sub("lr-reg", "국면별 · 전후반", "상승·하락·횡보·고변동 · 시험 구간", regimes, false)}
      ${sub("lr-pre", "오르기 전에 잡았나 (큰 상승 사전 포착)", "상위 10% 상승 중 미리 뽑은 비율", prerise, false)}
      ${sub("lr-lead", "선행 기간 (지평별 순위 상관)", "1·3·5·10·20·60거래일", leads, false)}
      ${sub("lr-feat", "지표 채택·제거", "약한·중복 지표 · 가족 빼기 실험", feats, false)}
      ${sub("lr-cal", "확률 보정", "브라이어 점수", calib, false)}
      ${sub("lr-m", "방법 · 사전등록 · 한계", "결과를 보기 전에 고정한 규칙", method, false)}`;
  }

  /* ── 스타일(사이트 색 변수 — 밝은/어두운 화면 모두) ── */
  /* ══ 초보자 보기 — 같은 자료·같은 행·같은 순서를 쉬운 말로(새 계산 없음) ══
     목록 번호는 자료의 순위(rank)를 그대로 쓴다(li value) — 전문가 표와 순위가 같다. */
  const ezBox = (now, body, watch, risk, more) => {
    const w = (watch || []).filter(Boolean), r = (risk || []).filter(Boolean);
    return `<div class="ez">${now ? `<div class="ez-now"><b>📍 지금</b> ${now}</div>` : ""}${body || ""}
      ${w.length ? `<div class="ez-sec ez-watch"><b>👀 볼 것</b><ul>${w.map(x => `<li>${x}</li>`).join("")}</ul></div>` : ""}
      ${r.length ? `<div class="ez-sec ez-risk"><b>⚠️ 위험·주의</b><ul>${r.map(x => `<li>${x}</li>`).join("")}</ul></div>` : ""}
      ${more ? `<div class="ez-more">${more} ${btn("lqm:pro", "🔵 전문가 보기", false, "전문가 보기로 바꾸기")}에 있어요.</div>` : ""}</div>`;
  };
  const ezList = (rows, f, n) => (rows || []).length
    ? `<ol class="ez-list">${rows.slice(0, n || 10).map(r => `<li${ok(r.rank) ? ` value="${r.rank}"` : ""}>${f(r)}</li>`).join("")}</ol>`
    : `<div class="ec-note">지금은 순위를 낼 수 없어요(자료 부족·누적 중).</div>`;
  const names = (rows, n) => (rows || []).slice(0, n || 3).map(r => `<b>${esc(r.name)}</b>`).join(" · ");
  const dataWarn = (...ds) => [ds.some(x => x && x.meta && x.meta.intraday) ? "옵션 자료가 장중에 수집돼 마감값과 다를 수 있어요." : "",
    (ds.map(optFail).find(Boolean) || "") && `<b>${ds.map(optFail).find(Boolean)}</b>예요. 다음 갱신 때 자동으로 다시 받아요.`, ds.some(x => x && x.meta && x.meta.stale && !x.meta.fail) ? "일부 자료는 이번 갱신에 실패해 이전 값을 보여 줘요." : ""];
  const OBSN = () => `여기 순위는 지금 상태를 줄 세운 ${T("obs", "관찰 순위")}예요 — 앞으로 오를 확률이 아니고, 예측력은 '교집합 및 과거 검증'에서 따로 검증해요.`;
  const ACC = { "가속": "빨라지는 중", "둔화": "느려지는 중", "보합": "비슷한 속도" };
  const lagEz = rows => {
    rows = (rows || []).filter(r => ok(r.rho));
    if (!rows.length) return "";
    const sig = rows.filter(r => r.p < 0.05 && r.lag > 0);
    return `막대가 위(+)로 길면 그 시차에서 실물경제 지표와 주가가 같은 방향이었다는 뜻이에요. 진한 막대만 우연이 아닐 가능성이 높아요(p&lt;0.05). ${sig.length
      ? `실물경제가 먼저인 쪽(+시차)의 진한 막대: ${sig.map(r => "+" + r.lag + "개월").join(" · ")}.` : "실물경제가 먼저인 쪽(+시차)에는 진한 막대가 없어요 — 주가보다 앞서 알려 준다는 근거가 약해요."}`;
  };
  /* ③ 초보자 */
  const OLE = { strong: ["분위기 좋음", "옵션 거래로 본 상승 쪽 자리가 강한 테마예요"], improve: ["좋아지는 중", "하루 사이 옵션 분위기가 가장 좋아진 테마예요"],
    worsen: ["나빠지는 중", "하루 사이 옵션 분위기가 가장 나빠진 테마예요"], volrisk: ["흔들림 위험", "급등락에 대비하는 거래가 몰린 테마예요"],
    flip: ["변곡 가격 근처", "주가가 감마 전환 가격(추정) 가까이 있는 테마예요 — 이 근처에서는 흔들림이 커지기 쉽다고들 해요(검증 전)"] };
  function a3e(o) {
    const m = o.meta || {}, idx = o.index || {}, R = o.rank || {}, L = R[S.ol];
    const one = t => {
      const x = idx[t];
      if (!x) return "";
      const p = [];
      if (ok(x.pcr_oi)) p.push(`하락 대비 풋이 콜의 <b>${x.pcr_oi.toFixed(2)}배</b>`);
      if (ok(x.iv30) && ok(x.rv20)) p.push(`${T("iv", "예상 흔들림")} ${x.iv30.toFixed(0)}% · ${T("rv", "최근 실제 흔들림")} ${x.rv20.toFixed(0)}%${x.iv30 < x.rv20 ? "(실제가 예상보다 커요)" : ""}`);
      if (ok(x.flipA_gap)) p.push(`${T("flip", "감마 전환 가격")}(추정)은 현재가보다 ${Math.abs(x.flipA_gap).toFixed(1)}% ${x.flipA_gap > 0 ? "위 — 지금은 그 아래(흔들림이 커지기 쉬운 쪽)" : "아래"}`);
      if (x.vix_name && ok(x.vix_pctl)) p.push(`${T("vix", "변동성 지수")} 1년 ${T("pctl", "백분위")} ${x.vix_pctl.toFixed(0)}`);
      return `<li><b>${esc(t)}</b> — ${p.join(" · ") || NA("자료 없음")}</li>`;
    };
    const nm = k => names(((R[k] || {}).rows) || []);
    const list = DUPC["o-" + S.ol] ? dupNote(DUPC["o-" + S.ol]) : rkLine((L && L.rows) || []) + ezList((L && L.rows) || [], r => `${TLN(r)} ${mv(r.prev, r.rank)} <span class="ec-mut">자료 신뢰도</span> ${Q(r.q)}${reps(r.rep)}
      <div class="ez-why">${(r.why || []).map(plain).join(" · ")}</div>${(r.flags || []).length ? `<div class="ec-flag">${r.flags.map(esc).join(" · ")}</div>` : ""}`, 10);
    return ezBox(`<b>${esc(m.session || "")}</b> 마감 기준 옵션 시장이에요(${T("oi", "미결제약정")}은 ${esc(m.oi_asof || "")} 기준 — 하루 늦게 공개돼요).<ul class="ez-ul">${["SPY", "QQQ", "IWM"].map(one).join("")}</ul>`,
      `<div class="ec-h3">테마 순위 TOP10 — ${esc((OLE[S.ol] || [""])[0])}</div>${seg(OL.map(([k]) => btn("ol:" + k, (OLE[k] || [k])[0], S.ol === k)))}
       <div class="ec-mut ec-unit">${(OLE[S.ol] || ["", ""])[1]} · ${OBSN()}</div>${list}`,
      [S.ol !== "improve" && nm("improve") ? `하루 새 옵션 분위기가 가장 좋아진 테마: ${nm("improve")}` : "",
        S.ol !== "flip" && nm("flip") ? `감마 전환 가격(추정)에 가까운 테마: ${nm("flip")} — 이 가격을 넘나들면 흔들림이 커지기 쉽다고들 해요(검증 전)` : "",
        "미결제약정은 다음 날 아침 공개라 하루 늦은 정보예요."],
      [`옵션 자료가 쌓인 지 ${m.history_days || 1}거래일밖에 안 돼 예측력은 아직 검증 전이에요.`,
        S.ol !== "volrisk" && nm("volrisk") ? `급등락 대비가 가장 몰린 테마: ${nm("volrisk")}` : "",
        `딜러 포지션은 공개되지 않아 ${T("gamma", "감마")} 값은 가정에 따른 추정이에요.`,
        "콜옵션이 많다고 오른다는 뜻은 아니에요 — 산 사람과 판 사람을 구분할 수 없어요.", ...dataWarn(o)],
      "지수 옵션 15개 항목 표·테마별 전체 값·자료 품질 점검은");
  }

  /* ④ 초보자(지정학 포함) */
  function a4e(alt) {
    const M = alt[S.mk] || {}, L = (M.lists || {})[S.el], rows = (L && L.rows) || [], LS = (alt.us || {}).lists || {};
    const now = KE("공장 가동·주문·고용·판매·건설 같은 <b>공식 통계</b>가 최근 5년 평소와 다른지 테마마다 봤어요. 주가 예측은 아니에요.", "For each theme we check whether <b>official statistics</b> such as output, orders, jobs, sales and construction differ from their usual 5-year range. Not a price forecast.");
    /* 히트맵에 쓰는 기존 순위 — 점수 없이 순위만 */
    const old = () => `${seg([btn("mk:us", "🇺🇸 미국", S.mk === "us"), btn("mk:kr", "🇰🇷 한국", S.mk === "kr")])}${seg(EL.map(([k, lab]) => btn("el:" + k, lab, S.el === k)))}` + (S.mk === "kr" && !rows.length ? `<div class="ec-note">한국 실물경제 순위는 아직 <b>준비 중</b>이에요 — 관세청 수출입 자료(무료 서비스 키)가 들어오면 다음 갱신부터 채워져요.</div>` : covLine(M) + (DUPC[`e-${S.mk}-${S.el}`] ? dupNote(DUPC[`e-${S.mk}-${S.el}`]) : rkLine(rows) + ezList(rows, r => `${TLN(r)} ${mv(r.prev, r.rank)}${r.acc_lab ? ` <span class="ec-mut">${esc(ACC[r.acc_lab] || r.acc_lab)}</span>` : ""}${reps(r.rep)}
      <div class="ez-why">${r.up ? `순위를 올린 지표: ${esc(r.up.name)}` : ""}${r.up && r.down ? " · " : ""}${r.down ? `내린 지표: ${esc(r.down.name)}` : ""}${!r.up && !r.down ? "크게 움직인 지표 없음" : ""} · 최근 발표 ${esc(r.latest || "—")} · 자료 신뢰도 ${Q(r.q)}</div>`, 10)));
    const geoS = sub("s7", "🌐 지정학·원자재·안전자산", (alt.geo || {}).asof ? `기준 ${esc(md(alt.geo.asof))} · 쉬운 말 요약` : "자료 없음", () => geoEasy(alt));
    return `${alt.meta && alt.meta.stale ? `<div class="ec-warn">⚠ ${esc(alt.meta.stale)}</div>` : ""}` + ezBox(now, `${safe(() => envSum())}${safe(() => envList())}${sub("s8", KE("기존 실물경제 순위", "Existing real economy ranking"), KE("히트맵과 교차 비교에 쓰는 순위", "Used by the heatmap and cross-check"), old)}${geoS}`,
      [S.el !== "B" && ((LS.B || {}).rows || []).length ? `실물경제가 빨라지는(가속) 테마: ${names(LS.B.rows)}` : "",
        "지표마다 발표가 늦어요(대개 몇 주~두 달) — 지금 보이는 상태는 그만큼 지난 경제예요."].map(x => x.startsWith("지표마다") ? KE(x, "Releases lag by weeks to two months, so the state you see describes the economy back then.") : x),
      ["실물경제가 좋아도 주가에는 이미 반영됐을 수 있어요(위 '실물경제 강세 + 주가 미반영' 카드에서 따로 봐요).",
        S.el !== "C" && ((LS.C || {}).rows || []).length ? `실물경제가 느려지는(둔화) 테마: ${names(LS.C.rows)}` : "",
        KE("'자료 부족'은 쓸 수 있는 공식 통계가 적다는 뜻이에요. 나쁘다는 뜻이 아니에요.", "'Not enough data' means few official statistics cover the theme. It does not mean bad."), preRev().length ? `실물경제 하위권 ${jo(bn(preRev()), "은", "는")} 주가가 먼저 움직이는 테마라 하위권이라고 나쁘게만 볼 일은 아니에요(악재 선반영 가능 · 참고).` : "", OBSN()],
      "지표별 표(무역·위성·물류·소매·채용·산업)·산식과 가중치·출처와 수집 상태는");
  }
  const GLE = { georisk: ["지정학 위험에 민감", "지정학 위험 지수가 크게 오른 주에 시장보다 더 오르거나(+) 더 내린(−) 테마"],
    commodity: ["원자재에 민감", "유가·천연가스·구리 가격이 크게 움직인 주에 같이 움직인 테마"], safehaven: ["안전자산의 힘", "금·장기 국채·달러 등이 최근 20일 S&P500보다 얼마나 강한지"],
    supply: ["공급망 악화에 약함", "공급망 압력이 커진 달에 시장보다 덜(−) 또는 더(+) 오른 테마"], global: ["세계 경기 개선에 유리", "세계 경기 신호(구리/금 비율·달러 약세 등)가 좋아진 주에 더 오른 테마"] };
  function geoEasy(alt) {
    const geo = alt.geo || {}, st = geo.state || {}, g = st.gpr, px = st.prices || {}, L = (geo.lists || {})[S.gl], rows = (L && L.rows) || [], gv = (geo.validation || {})[S.gl];
    const now = g ? `${T("gpr", "지정학 위험 지수")} 30일 평균 <b>${fx(g.ma30, 0)}</b> — 지난 10년 중 ${T("pctl", "백분위")} <b>${fx(g.pctl10y, 0)}</b>${g.pctl10y >= 80 ? "(긴장이 높은 편)" : g.pctl10y <= 20 ? "(조용한 편)" : "(보통)"}.
        ${spark(g.spark, 220, 40)}${ez(`선이 오를수록 신문에 전쟁·테러·군사 긴장 기사가 많았다는 뜻이에요. 최근 7일 평균 ${fx(g.ma7, 0)} · 30일 평균 ${fx(g.ma30, 0)}.`)}` : NA("지정학 위험 지수 수집 실패");
    const pxs = [["CL=F", "유가(WTI)"], ["GC=F", "금"], ["DX-Y.NYB", "달러지수"]].filter(([t]) => px[t]).map(([t, n]) => `${n} 20일 ${sg(px[t].d20, 1, "%")}`).join(" · ");
    const li = S.gl === "safehaven" ? r => `<b>${esc(r.name)}</b> — 최근 20일 S&P500보다 ${sg(r.rs20, 1, "%p")}`
      : r => `${TLN(r)}${reps(r.rep)}<div class="ez-why">${T("sens", "민감도")} ${sn(r.eff, 2, "%")}${r.factor ? `(${esc(r.factor)})` : ""} · ${String(r.sig || "").indexOf("유의(") === 0 ? "우연이 아닐 가능성 높음" : "우연과 구분 안 됨"} · ${r.stable ? "앞뒤 기간 같은 방향(안정)" : "기간마다 달라짐(불안정)"} · 표본 ${esc(r.n)}${nGrade(r.n)}</div>`;
    const hot = (st.gdelt || []).filter(x => ok(x.ratio) && x.ratio >= 1.5);
    return ezBox(now + (pxs ? `<br>원자재·달러: ${pxs}` : ""),
      `<div class="ec-h3">테마 순위 TOP10 — ${esc((GLE[S.gl] || [""])[0])}</div>${seg(GL.map(([k]) => btn("gl:" + k, (GLE[k] || [k])[0], S.gl === k)))}
       <div class="ec-mut ec-unit">${esc((GLE[S.gl] || ["", ""])[1])}</div>${ezList(rows, li, 10)}
       ${gv && S.gl !== "safehaven" ? `<div class="ec-mut ec-unit">이 순위가 나중 기간에도 비슷했나: <b>${esc(gv.verdict || gv.status || "")}</b> — 수익 예측력을 검증한 것은 아니에요.</div>` : ""}`,
      [hot.length ? `${T("gdelt", "뉴스 보도량")}이 평소보다 눈에 띄게 늘어난 주제: ${hot.map(x => `<b>${esc(x.name)}</b>(${x.ratio.toFixed(1)}배)`).join(" · ")}` : ""],
      [`${T("sens", "민감도")}는 과거에 같이 움직였던 정도예요 — 앞으로도 그렇다는 보장은 없어요.`, "지정학 사건은 예고 없이 터져요 — 이 지수는 이미 나온 기사로 만든 거예요."],
      "원자재·달러 표·뉴스 보도량·항공 여객·민감도 통계(t값·표본·기간)·피자 지수는");
  }

  /* ⑤ 초보자 */
  const XE = { triple: ["셋 다 강함", "주가 흐름·옵션·실물경제가 모두 상위권"], lead: ["경제는 좋은데 주가는 아직", "실물경제 지표는 좋은데 주가 흐름 순위는 아래쪽 — 먼저 찾아보는 후보(검증 전)"],
    flow: ["옵션 분위기가 먼저 좋아짐", "옵션 수급은 좋은데 주가 흐름 순위는 아래쪽"], hot: ["주의 관찰", "주가 흐름은 상위권인데 실물경제 지표가 약하거나 옵션 변동성이 큼"],
    rebound: ["바닥에서 반등 중", "20거래일 전 하위권에서 빠르게 올라옴"], weak: ["셋 다 약함", "주가·실물경제·옵션이 함께 하위권"] };
  function a5e(cx) {
    if (S.mk === "kr") {
      const k = cx.kr || {}, rows = k.rows || [];
      return seg([btn("mk:us", "🇺🇸 미국", false), btn("mk:kr", "🇰🇷 한국", true)]) + ezBox(`국장 업종(사이트 분류)을 주가 흐름으로 줄 세웠어요(기준 ${esc(k.asof || "—")}). 한국은 옵션·실물경제 자료가 아직 없어 주가 흐름만 봐요.`,
        ezList(rows, r => `${TLN(r)} <span class="ec-mut">${ok(r.tech) ? `주가 흐름 ${r.tech}위` : "순위 산출 불가"}</span> ${ok(r.ch20) && ok(r.tech) ? RCH(r.tech + r.ch20, r.tech, "20거래일 전") : ""}${reps(r.rep)}
          <div class="ez-why">최근 20일 ${sg(r.m20, 1, "%")} · 20일 평균선 위 종목 ${fx(r.br, 0, "%")}</div>`, 10),
        [], ["한국 실물경제 순위는 관세청 자료 키가 들어오기 전까지 준비 중이에요.", OBSN()], "업종별 전체 표는");
    }
    const byKey = {};
    (cx.rows || []).forEach(r => { byKey[r.key] = r; });
    const cards = (cx.types || []).map(t => {
      const L = (cx.lists || {})[t[0]] || {}, sel = (L.keys || []).map(k => byKey[k]).filter(Boolean), e = XE[t[0]] || [t[1], t[2] || ""];
      return `<div class="ec-card ez-card"><div class="ec-ct">${esc(e[0])} <span class="ec-mut">${sel.length}</span></div><div class="ec-mut ez-sub">${esc(e[1])}</div>
        ${sel.length ? `<ul class="ez-ul">${sel.slice(0, 5).map(r => `<li>${TLN(r)}${reps(r.rep)}<div class="ez-why">${(r.why || []).map(plain).join(" · ")}</div></li>`).join("")}</ul>${sel.length > 5 ? `<div class="ec-mut">외 ${sel.length - 5}개(전문가 보기)</div>` : ""}`
          : `<div class="ec-note">오늘은 해당 테마가 없어요.</div>`}</div>`;
    }).join("");
    const vzE = [["quad_re", "주가 vs 경제"], ["quad_oe", "옵션 vs 경제"], ["heat", "색 지도"], ["chg", "순위 변화"], ["div", "괴리 추세"]];
    return seg([btn("mk:us", "🇺🇸 미국", true), btn("mk:kr", "🇰🇷 한국", false)]) + ezBox(`주가 흐름(${T("tech", "기술 순위")})·옵션·실물경제 세 가지를 겹쳐 테마를 여섯 묶음으로 나눴어요(기준 ${esc(cx.asof || "—")}). 미리 정한 규칙으로 고른 관찰 목록이에요.`,
      `<div class="ec-cards">${cards}</div><div class="ec-h3">그래프로 보기</div>${seg(vzE.map(([k, lab]) => btn("vz:" + k, lab, S.vz === k)))}${safe(() => viz(cx))}`,
      ["'경제는 좋은데 주가는 아직'(선행 후보)이 나중에 실제로 올랐는지는 '교집합 및 과거 검증' 안 선행 테마 연구에서 따로 검증해요."],
      ["'주의 관찰'은 주가 흐름은 강한데 실물경제 지표가 약하거나 옵션 변동성이 큰 테마예요 — 내린다는 예측이 아니에요.", "묶음은 미리 정한 규칙(상위 1/3 등)으로 나눈 관찰이에요 — 오를 확률이 아니에요."],
      "교차 분석 전체 표(테마별 기존·기술·옵션·실물경제 순위와 정렬)는");
  }

  /* ⑥ 초보자 */
  function a6e(cx, alt) {
    const v = cx.validation || {}, M = v.models || {}, H = (v.horizons || []).map(String), N = v.names || {};
    const okv = r => r && String(r.verdict || "").indexOf("예측력 확인") === 0;
    const conf = Object.values(M).some(m => Object.values(m || {}).some(okv));
    const lines = ["A", "B", "C", "D", "E", "F", "G"].filter(k => M[k]).map(k => {
      const m = M[k];
      if (m.status) return `<li><b>${esc(N[k] || k)}</b> — ${NA(m.status)}</li>`;
      const good = H.filter(h => okv(m[h]));
      return `<li><b>${esc(N[k] || k)}</b> — ${good.length ? `<span class="up">확인됨</span>(${good.map(h => h + "거래일").join(" · ")})` : `<span class="ec-mut">확인 안 됨</span>`}</li>`;
    }).join("");
    const vol = (v.vol || []).map(r => `<li><b>${esc(r.iv)}</b>(${esc(r.und)}): 변동성 지수가 높았던 날(상위 20%) 뒤 20거래일 동안 실제 흔들림이 보통(중앙값)보다 컸던 비율 <b>${fx(r.hit_hi, 0, "%")}</b> <span class="ec-mut">(아무 관계 없으면 50%)</span></li>`).join("");
    const gv = alt && alt.geo && alt.geo.validation;
    return ezBox(conf ? "일부 모형·기간에서 예측력이 확인됐어요(아래 '확인됨'). 그래도 과거 통계예요." : `<b>아직 예측력이 확인된 모형이 없어요.</b> 그래서 이 탭의 순위는 모두 지금 상태를 보여 주는 ${T("obs", "관찰 순위")}예요.`,
      `<div class="ec-h3">모형별 결과 — 월말 ${v.months || 0}회(${esc(v.first || "")}~${esc(v.last || "")})</div><ul class="ez-ul">${lines}</ul>
       <div class="ec-mut ec-unit">'확인됨' = 여러 개를 한꺼번에 시험한 것까지 보정(${T("q", "q값")} &lt; 0.10)하고, 앞·뒤 절반 기간이 모두 같은 방향일 때만이에요.</div>
       ${vol ? `<div class="ec-h3">변동성 지수는 앞으로의 흔들림을 맞혔나?</div><ul class="ez-ul">${vol}</ul>` : ""}
       <div class="ec-h3">실물경제가 주가보다 먼저 움직였나?</div>${lagBars(v.leadlag)}${ez(lagEz(v.leadlag))}
       ${gv ? `<div class="ec-h3">지정학 민감도 순위는 나중 기간에도 비슷했나?</div><ul class="ez-ul">${Object.entries(gv).map(([k, r]) => `<li>${esc((GLE[k] || [(GL.find(x => x[0] === k) || [k, k])[1]])[0])}: <b>${esc(r.verdict || r.status || "")}</b></li>`).join("")}</ul>` : ""}`,
      ["옵션 자료로 하는 만기 검증·행사가 지지/저항 검증은 자료가 쌓이는 중이에요(약 250거래일 필요)."],
      ["과거에 맞았던 관계도 앞으로는 안 맞을 수 있어요.", "상관은 인과가 아니에요."],
      "모형 비교 표(순위 상관·보정 p값·적중률·초과수익·낙폭)는");
  }

  /* ⑧ 초보자 — 순위·근거·위험·예상 선행 기간·과거 검증 승률과 신뢰도. 검증 미통과 모형은 확률을 내지 않는다(전문가 표와 같은 규칙). */
  function a7e(d) {
    const M = d.markets || {}, mk = M[S.lm] ? S.lm : (M.us ? "us" : "kr"), R = M[mk] || {}, meta = d.meta || {};
    const head = seg([["us", "🇺🇸 미국"], ["kr", "🇰🇷 한국"]].map(([k, l]) => btn("lm:" + k, l, mk === k)));
    if (!R.display) return head + `<div class="ec-note">${esc(R.status || "이 시장 결과가 없어요.")}</div>`;
    const yr = esc(String(meta.test_start || "").slice(0, 4)), pass = passOf(R), adopted = LFO.filter(f => R.display[f] && R.display[f].adopted);
    const cost = (meta.cost_pct || {})[mk];
    const now = adopted.length
      ? `목표(나중 기간 ${T("hit", "적중률")} 60% 이상·비용 뺀 ${T("exc", "초과수익")} 플러스 등 사전 기준)를 넘은 모형: <b>${adopted.map(f => esc(LF[f] || f)).join(" · ")}</b>. 그래도 과거 통계예요.`
      : `<b>아직 목표에 못 미쳤어요.</b> ${yr}년부터의 ${T("oos", "표본 외")} 시험에서 적중률 60% 이상·비용 뺀 초과수익 플러스 등 ${T("prereg", "사전 등록")} 기준을 모두 넘은 운영 순위가 없어요${pass.length ? `(계산상 통과한 설정 ${pass.length}개는 구현 차이 등으로 확정이 아니에요 — 전문가 보기 설명 참고)` : ""}. 아래 순위는 <b>참고용</b>이에요.`;
    const lists = LST8(mk).map(f => {
      if (LQ8[f]) return lq8(mk, f, false);
      const L = (R.live || {})[f];
      if (!L) return "";
      const D = R.display[f] || {}, t = ((((R.selected || {})[f] || {})[String(D.h)]) || {}).test || {};
      const body = () => !L.rows ? `<div class="ec-note">${esc(L.status || "순위 없음")}</div>`
        : `<div class="ec-mut ec-unit">기준 ${esc(md(R.live_date))} 종가 · 예상 ${T("lead", "선행 기간")} ${L.h}거래일 · 이 모형의 시험 성적: 적중 ${fx(t.hit_abs, 1, "%")} · 비용(${ok(cost) ? cost.toFixed(2) : "—"}%) 뺀 초과수익 ${sg(t.exc, 2, "%")}</div>
          ${ezList(L.rows, r => { const th = r.th || {}, tn = th.n || 0;
            return `${TLN(r)} ${mvr(r, "지난주")} ${grade(r.grade)}${reps(r.reps)}
              <div class="ez-why">올라갈 근거: ${(r.why || []).map(plain).join(" · ") || "—"}</div>
              <div class="ez-why">내려갈 위험: ${(r.risk || []).map(plain).join(" · ") || "—"}</div>
              <div class="ez-why">이 테마의 과거 검증: ${tn ? `${fx(th.hit_abs, 0, "%")} 적중 · ${T("nsamp", "표본")} ${tn}${nGrade(tn)}` : "시험 기간에 뽑힌 적이 없어 검증 자료 없음"}${L.adopted && ok(r.p_up) ? ` · 상승 확률(보정) ${r.p_up.toFixed(0)}%` : ""}</div>`; }, 10)}`;
      return sub(`lre-${mk}-${f}`, `${LF[f] || f} TOP10${L.adopted ? "" : " — 검증 미통과 · 참고용"}`, `예상 선행 ${L.h}거래일 · ${L.adopted ? "검증 통과" : "확률 표시 안 함"}`, body, false);
    }).join("");
    return head + ezBox(now, lists,
      [`순위는 갱신마다 바뀌어요(지금 기준 ${esc(md(R.live_date))}).`, `${T("grade", "신뢰 등급")} A·B만 사전 기준을 통과한 모형이에요.`],
      [`지금 구성 종목으로 과거를 재서 ${T("surv", "생존 편향")}이 섞여 있어요 — 실제보다 좋게 나올 수 있어요.`,
        `적중률에는 오차 범위(${T("ci", "95% 구간")})가 있어요 — 하단이 60%보다 낮으면 '60% 이상'이 확정된 게 아니에요.`],
      "모형 비교·기간별(1~60거래일) 성적·사전 등록 기준 표는") + lx8(mk, false);
  }

  /* ⑧ 목록 순서 — 옵션·실물경제·유동성·종합(+종합 v2). 유동성·종합 v2는 ⑦ 연구 파일에서 온다(같은 순위). */
  const LQ8 = { liquidity: 1, composite2: 1 };
  const LST8 = mk => mk === "us" ? ["econ", "options", "liquidity", "composite", "composite2"] : ["options", "liquidity", "composite", "composite2"];

  /* ── ⑧ 교집합 연구 v2 — tools/lead-intersect.py · 사전 등록 docs/2026-12-16-lead-intersect.md (2026-12-16 원호스트 허락 요청) ──
     조건이 '동시에' 맞은 테마만 고르면 더 잘 맞나. 2012~2020으로만 고르고(해마다 워크포워드), 숨겨 둔 2005~2011에서 1등 하나만 한 번 시험.
     운영 산식(판정·테마 점수·전체 순위)과 무관 · 원장 아님 · 검증된 확률이 없어 확률은 안 보인다. 두 보기는 같은 파일·같은 행·같은 순서. */
  const hzKo = h => h >= 60 ? "약 3개월" : h >= 20 ? "약 1개월" : h >= 10 ? "약 2주" : h >= 5 ? "약 1주" : `${h}거래일`;
  const abKo = a => a === "W" ? "주간 관망" : a === "P" ? "픽별 관망" : "관망 없음";
  const cfgTxt = f => f ? `${f.h}거래일 · 상위 ${f.k}개 · ${abKo(f.ab)}` : "적격 설정 없음";
  const LXP = { hold: "숨긴 과거 2005~2011", dev: "개발 2012~2020", ref: "참고 2021~" };
  const lxBase = (R, per, h) => (((R.baseline_all || {})[per] || {})[String(h)]) || {};
  /* 숨긴 과거 시험 불가 — 연구 코드와 같은 규칙(채움률 50% 미만 또는 유동성 조건 사용) */
  const lxNoHold = (R, I) => (I.cover_hold != null && I.cover_hold < 50) || (I.conds || []).some(c => c === "L" || c === "LT");
  const hv2 = a => (a || []).map(v => ok(v) ? v : "—").join("/");
  /* 탈락 사유(연구 파일의 사전 등록 문구)를 쉬운 말로 — 숫자는 그대로 옮긴다 */
  const lxWhy = s => { const t = String(s || ""); let m;
    if ((m = t.match(/^단측 p ([\d.]+|None)/))) return `비용 뺀 초과수익이 우연과 구분될 만큼 크지 않았어요(${T("pval", "p값")} ${esc(m[1] === "None" ? "계산 불가" : m[1])} — 미리 정한 기준은 0.025 미만)`;
    if (/^숨긴 구간 검증 불가/.test(t)) { const c = (t.match(/채움률 ([\d.]+)%/) || [])[1];
      return `이 조합에 필요한 자료가 2005~2011년에는 모자라(유동성 자료는 2009년부터${c ? ` · 조건 자료 채움률 ${esc(c)}%` : ""}) 숨긴 과거에서 다시 시험할 수 없었어요 — 그래서 확정할 수 없어요`; }
    if ((m = t.match(/^숨긴 구간 픽 (\d+)/))) return `숨긴 과거에서 고른 횟수가 ${esc(m[1])}번뿐이라 판단하기 일러요(기준 50번)`;
    if ((m = t.match(/^숨긴 구간 절대 적중 ([\d.]+|None)%/))) return `숨긴 과거 적중 ${esc(m[1])}% — 목표 60%에 못 미쳤어요`;
    if ((m = t.match(/^숨긴 구간 초과 적중 ([\d.]+|None)%/))) return `시장보다 나았던 비율 ${esc(m[1])}% — 기준 50%에 못 미쳤어요`;
    if ((m = t.match(/^숨긴 구간 초과수익 ([-\d.]+|None)%/))) return `비용 뺀 초과수익 ${esc(m[1])}% — 플러스가 아니었어요`;
    if ((m = t.match(/^숨긴 구간 전반\/후반 (.+?)% \(/))) return `숨긴 과거 앞·뒤 절반 적중 ${esc(m[1])}% — 한쪽이 55%에 못 미쳤어요`;
    return plain(t); };
  /* 신뢰 등급 — A·B 숨긴 과거까지 통과(픽 200+/50+) · C 워크포워드만 통과 · D 미달 · 단일 조건(비교 기준)·겹침 수 순위는 등급 없음 */
  const lxGrade = (R, x) => { const I = (R.inter || {})[x];
    if (!I || I.kind === "single") return "";
    if (x === R.champion && R.adopted) return ((I.hold || {}).n || 0) >= 200 ? "A" : "B";
    return (R.why || {})[x] && !R.why[x].length ? "C" : "D"; };
  const lxG = g => g ? `<span class="ec-q ${g === "A" ? "hi" : g === "B" ? "mid" : "lo"}" title="A·B = 숨긴 과거까지 사전 기준 통과(숨긴 과거 픽 200개 이상 / 50개 이상) · C = 워크포워드(2016~2020) 기준만 통과 · D = 워크포워드 기준 미달 · 확률이 아니에요">${g}</span>` : "";
  function lxNow(R) {
    const ids = Object.keys(R.why || {}), np = ids.filter(x => !R.why[x].length).length;
    const c = R.champion && (R.inter || {})[R.champion];
    if (!c) return `<b>조건을 겹친 조합 ${ids.length}개 가운데 ${T("wf", "워크포워드")}(2016~2020) 기준을 넘은 것이 없어요.</b> 아래 순위는 참고용이에요.`;
    const w = c.wf || {}, h = c.hold || {}, f = c.final || {}, b = lxBase(R, "hold", f.h);
    const head = `조건을 겹친 조합 ${ids.length}개 중 ${np}개가 ${T("wf", "워크포워드")}(2016~2020) 기준을 넘었어요. 1등(${T("champ", "챔피언")}) 조합: <b>${esc(c.ko)}</b> — 적중 ${fx(w.hit_abs, 1, "%")} · 비용 뺀 ${T("exc", "초과수익")} ${sg(w.exc, 2, "%")}.`;
    if (R.adopted) return `🎯 ${head} 규칙을 정할 때 ${T("hold", "숨겨 둔 과거")}(2005~2011)에서도 적중 ${fx(h.hit_abs, 1, "%")}(아무 테마나 ${fx(b.hit_abs, 1, "%")}) · 초과수익 ${sg(h.exc, 2, "%")}로 사전 기준을 모두 넘었어요. 그래도 과거 통계예요.`;
    if (lxNoHold(R, c)) return `<b>아직 60% 목표를 확정하지 못했어요.</b> ${head} 하지만 ${(R.adopt_why || []).map(lxWhy).join(" · ")}.`;
    const dd = ok(h.hit_abs) && ok(b.hit_abs) ? h.hit_abs - b.hit_abs : NaN;
    return `<b>아직 60% 목표를 확정하지 못했어요.</b> ${head} 규칙을 정할 때 ${T("hold", "숨겨 둔 과거")}(2005~2011)에서 다시 재 보니 적중 ${fx(h.hit_abs, 1, "%")}였고, 같은 기간 아무 테마나 ${f.h}거래일 들고 있었을 때(${T("base", "기준선")})는 ${fx(b.hit_abs, 1, "%")}였어요${isFinite(dd) ? ` — ${Math.abs(dd) < 3 ? "거의 같아요" : dd > 0 ? "기준선보다 높아요" : "기준선보다 낮아요"}(차이 ${sg(dd, 1, "%p")})` : ""}. 떨어진 이유: ${(R.adopt_why || []).map(lxWhy).join(" · ")}.`;
  }
  /* 조합 하나의 지금 순위(접기) — 초보자: 쉬운 목록 · 전문가: 표. 같은 행·같은 순서. */
  function lxList(d, R, mk, x, pro) {
    const L = (R.live || {})[x]; if (!L) return "";
    const I = (R.inter || {})[x] || {}, fc = L.final || I.final || null, f = fc || {}, w = I.wf || {}, h = I.hold || {}, cnt = x === "_count";
    const NC = (d.names || {}).cond || {}, nh = lxNoHold(R, I), b = lxBase(R, "hold", f.h), g = lxGrade(R, x);
    const N = k => { const z = (R.inter || {})[k]; return z ? `${esc(z.ko)} — 워크포워드 ${fx((z.wf || {}).hit_abs, 1, "%")} · 숨긴 과거 ${z.hold && !lxNoHold(R, z) ? fx(z.hold.hit_abs, 1, "%") : "시험 못 함"}` : ""; };
    const title = cnt ? `겹침 수 순위 — 조건 1개 이상 맞는 테마 ${L.n_qual || 0}개` : `${L.champion ? "🏆 " : ""}${L.ko}`;
    const subt = cnt ? `${esc((L.cset || []).map(c => NC[c] || c).join("·"))} 중 몇 개가 맞나 · 서술형 순위(검증 대상 아님)`
      : `지금 맞는 테마 ${L.n_qual || 0}개 · 예상 선행 ${f.h ? `${hzKo(f.h)}(${f.h}거래일)` : "—"} · 워크포워드 ${fx(w.hit_abs, 0, "%")} · 숨긴 과거 ${I.hold && !nh ? fx(h.hit_abs, 0, "%") : "시험 못 함"}${g ? ` · 신뢰 ${g}` : ""}`;
    const line = cnt
      ? `<div class="ec-mut ec-unit">기준 ${esc(md(R.live_date))} 종가 · 맞은 조건 수로 줄 세우고, 같으면 조건 점수 평균으로 정했어요. ${T("obs", "서술형 순위")}예요 — 2개 이상 겹친 테마를 고르는 조합과 3개 이상은 따로 시험했어요: ${[N("N2"), N("N3")].filter(Boolean).join(" / ")}.</div>`
      : `<div class="ec-mut ec-unit">기준 ${esc(md(R.live_date))} 종가 · 규칙: ${esc(cfgTxt(fc))}${fc ? "" : "(2012~2020에서 기준을 넘은 설정이 없어 이번 주 픽은 정하지 않아요)"} · 이 조합의 과거 성적: ${T("wf", "워크포워드")}(2016~2020) 적중 ${fx(w.hit_abs, 1, "%")} · ${T("hold", "숨긴 과거")}(2005~2011) ${I.hold && !nh ? `${fx(h.hit_abs, 1, "%")}(${T("base", "기준선")} ${fx(b.hit_abs, 1, "%")}) · 비용 뺀 초과수익 ${sg(h.exc, 2, "%")}` : "자료 부족으로 시험 못 함"}${g ? ` · 신뢰 ${lxG(g)}` : ""}${L.tracked ? " · 전진 기록 추적 중" : ""}</div>`;
    const body = () => {
      if (!(L.rows || []).length) return `${line}<div class="ec-note">지금은 이 조건을 동시에 만족하는 테마가 없어요 — 그래서 이번 주 픽도 없어요.</div>`;
      if (pro) return `${line}<div class="ec-scroll"><table class="ec-tbl"><thead><tr><th>순위</th><th>변화</th><th>테마 · 대표 종목</th><th>${cnt || I.kind === "count" ? "겹친 조건" : "조건 점수"}</th><th>맞은 조건(근거)</th><th>위험</th><th>이번 주 픽</th></tr></thead><tbody>${L.rows.map(r => `<tr><td class="num">${r.rank}</td><td>${mvr(r, "지난주", mk === "us" && x, R.live_date)}</td><td>${TLN(r)}${reps(r.reps)}</td><td class="num">${cnt ? `${r.n_cond}개` : I.kind === "count" ? `${Math.round(r.score / 10)}개` : ok(r.score) ? Math.round((r.score + 0.5) * 100) : "—"}</td><td class="ec-tx">${(r.why || []).map(esc).join(" · ") || "—"}</td><td class="ec-tx">${(r.risk || []).map(esc).join(" · ") || "—"}</td><td>${r.pick == null ? `<span class="ec-mut">—</span>` : r.pick ? "★" : ""}</td></tr>`).join("")}</tbody></table></div>
        <div class="ec-mut ec-unit">조건 점수 = 맞은 조건들의 테마 간 백분위 평균(0~100)${cnt || I.kind === "count" ? " · 겹침 수 순위는 맞은 개수가 먼저" : ""} · ★ = 규칙대로 이번 주 실제로 고른 테마 · 확률이 아니에요.</div>`;
      return line + ezList(L.rows, r => `${TLN(r)} ${mvr(r, "지난주", mk === "us" && x, R.live_date)}${r.pick ? ` <span class="ec-tag ob" title="이번 주 실제로 고른 테마(그 조합의 상위 몇 개·관망 규칙 적용)">★ 이번 주 픽</span>` : ""}${cnt ? ` <span class="ec-mut">${r.n_cond}개 겹침</span>` : ""}${reps(r.reps)}
        <div class="ez-why">맞은 조건: ${(r.why || []).map(plain).join(" · ") || "—"}</div>
        <div class="ez-why">내려갈 위험: ${(r.risk || []).map(plain).join(" · ") || "—"}</div>`, 10);
    };
    return sub(`lx-${mk}-${x}`, title, subt, body, false);
  }
  function lxEz(d, R, mk) {
    const others = (R.show || []).filter(x => x !== R.champion).map(x => (R.inter || {})[x]).filter(Boolean);
    const b60 = p => lxBase(R, p, 60).hit_abs;
    const oth = others.length ? `<div class="ez-sec"><b>🥈 다른 후보(워크포워드 상위)</b><ul>${others.map(x => { const w = x.wf || {}, h = x.hold || {}, b = lxBase(R, "hold", (x.final || {}).h);
        return `<li><b>${esc(x.ko)}</b> — 워크포워드 적중 ${fx(w.hit_abs, 1, "%")} → 숨긴 과거 ${x.hold && !lxNoHold(R, x) ? `${fx(h.hit_abs, 1, "%")}(기준선 ${fx(b.hit_abs, 1, "%")}) · 비용 뺀 초과수익 ${sg(h.exc, 2, "%")}` : "자료 부족으로 시험 못 함"}</li>`; }).join("")}</ul>
        <div class="ec-mut ec-unit">합격 시험은 미리 정한 대로 1등 하나만 해요 — 여러 개를 시험하면 우연히 붙는 게 섞여요. 그래서 다른 후보의 숨긴 과거 숫자는 참고예요.</div></div>` : "";
    const lists = (R.show || []).concat("_count").filter((x, i, a) => (R.live || {})[x] && a.indexOf(x) === i).map(x => DUP(`lx-${mk}-${x}`) ? dupNote(DUPC[`lx-${mk}-${x}`]) : lxList(d, R, mk, x, false)).join("");
    return ezBox(lxNow(R), `${oth}<div class="ec-h4">지금 조건이 겹친 테마 (조합별로 접혀 있어요)</div>${lists}`,
      ["★ 이번 주 픽 = 그 조합의 규칙(상위 몇 개·관망)대로 실제로 고른 테마예요.",
        `2026-12-16부터 매주 마지막 거래일 픽을 고치지 않고 기록해 만기 뒤 채점해요(전진 기록) — 진짜 ${T("oos", "표본 외")} 검증은 여기서 나와요${(d.forward || {}).n ? ` · 지금까지 ${d.forward.n}줄` : " · 아직 기록 전"}.`],
      [`아무 테마나 60거래일(약 3개월) 들고 있어도 오른 비율이 2005~2011 ${fx(b60("hold"), 1, "%")} · 2012~2020 ${fx(b60("dev"), 1, "%")}였어요 — '60%'만으로는 실력이 아니라 ${T("base", "기준선")}과 비교해야 해요.`,
        `지금 구성 종목으로 과거를 재서 ${T("surv", "생존 편향")}이 섞여 있어요 — 실제보다 좋게 나올 수 있어요.`,
        "이 연구는 사이트의 매수·매도 판정·테마 점수·전체 순위에 넣지 않았어요. 검증된 확률이 없어 확률은 표시하지 않아요."],
      "조합별 표·기준선·빼기 실험·유동성 효과·사전 등록 규칙은");
  }
  function lxPro(d, R, mk) {
    const meta = d.meta || {}, NC = (d.names || {}).cond || {}, NK = (d.names || {}).kind || {}, cost = (meta.cost_pct || {})[mk];
    const I = R.inter || {}, ids = Object.keys(I), multi = ids.filter(x => I[x].kind !== "single"), pass = multi.filter(x => (R.why || {})[x] && !R.why[x].length);
    const c = R.champion && I[R.champion], ch = (c && c.hold) || {}, cb = c ? lxBase(R, "hold", (c.final || {}).h) : {};
    const cs = ok(cost) ? cost.toFixed(2) : "—";
    const box = R.adopted && c
      ? `<div class="ec-okbox"><b>채택</b> — ${esc(c.ko)}(${esc(cfgTxt(c.final))}): 숨긴 과거(2005~2011) 적중 ${fx(ch.hit_abs, 1, "%")} · 초과 적중 ${fx(ch.hit_exc, 1, "%")} · 초과수익 ${sg(ch.exc, 2, "%")} · 단측 p ${ok(ch.p) ? ch.p : "—"} · 전후반 ${hv2(ch.halves)}%. 그래도 과거 통계이고, 깨끗한 검증은 전진 기록이에요.</div>`
      : `<div class="ec-warnbox"><b>${c ? "미채택" : "챔피언 없음"}</b> — 조합 ${multi.length}개(단일 비교 기준 ${ids.length - multi.length}개 별도 · 설정 ${esc(String(R.n_configs || "—"))}개) 중 워크포워드 기준(픽 50·절대 적중 60%·초과수익 &gt; 0·2016~18/2019~20 각 55%·고원)을 넘은 조합 ${pass.length}개${c ? `. 그중 초과수익 1위 <b>${esc(c.ko)}</b>(${esc(cfgTxt(c.final))})를 숨긴 과거에서 한 번 시험: ${lxNoHold(R, c) ? `자료 부족으로 시험 불가(채움률 ${ok(c.cover_hold) ? c.cover_hold + "%" : "—"})` : `적중 ${fx(ch.hit_abs, 1, "%")}${ch.ci ? `(95% ${ch.ci[0]}~${ch.ci[1]}%)` : ""} · 기준선 ${fx(cb.hit_abs, 1, "%")} · 초과 적중 ${fx(ch.hit_exc, 1, "%")} · 비용(${cs}%) 뺀 초과수익 ${sg(ch.exc, 2, "%")} · 단측 p ${ok(ch.p) ? ch.p : "—"} · q ${ok(ch.q) ? ch.q : "—"} · 전후반 ${hv2(ch.halves)}% · PF ${fx(ch.pf, 2)} · MDD ${sn(ch.mdd, 1, "%")}`}` : ""}.
        <div style="margin-top:6px">탈락 사유(사전 등록 문구 그대로): ${(R.adopt_why || []).map(esc).join(" · ") || "—"}</div></div>`;
    const order = ids.slice().sort((a, b) => (I[a].kind === "single") - (I[b].kind === "single") || (b === R.champion) - (a === R.champion) || (((I[b].wf || {}).exc ?? -99) - ((I[a].wf || {}).exc ?? -99)));
    const per = s => !s || !s.n ? NA("—") : `<b>${fx(s.hit_abs, 1, "%")}</b> · ${sg(s.exc, 2, "%")}<div class="ec-mut">픽 ${s.n}${nGrade(s.n)}${ok(s.p) ? ` · p ${s.p}` : ""}${ok(s.q) ? ` · q ${s.q}` : ""}${s.halves ? ` · 전후반 ${hv2(s.halves)}%` : ""}</div>`;
    const row = x => { const r = I[x], w = r.wf || {}, wy = (R.why || {})[x];
      return `<tr><td><b>${esc(r.ko)}</b>${x === R.champion ? ` <span class="ec-tag va">챔피언</span>` : ""}<div class="ec-mut">${esc(x)} · ${esc(NK[r.kind] || r.kind)}${(r.minus || []).length ? ` · 뺀 조건 ${esc(r.minus.map(k => NC[k] || k).join("·"))}` : ""}</div></td>
        <td>${esc(cfgTxt(r.final))}${r.plateau ? `<div class="ec-mut">이웃 ${r.plateau.map(p => `${p.h}일·${p.k}개 ${ok(p.hit_abs) ? p.hit_abs + "%" : "—"}`).join(" / ")} ${r.plateau_ok ? "✓ 고원" : "✗"}</div>` : ""}</td>
        <td>${w.n ? `<b>${fx(w.hit_abs, 1, "%")}</b>${w.ci ? `<span class="ec-mut"> (${w.ci[0]}~${w.ci[1]})</span>` : ""} · 초과 적중 ${fx(w.hit_exc, 1, "%")} · ${sg(w.exc, 2, "%")}<div class="ec-mut">픽 ${w.n}${nGrade(w.n)} · PF ${fx(w.pf, 2)} · MDD ${sn(w.mdd, 1, "%")} · 전후반 ${hv2(w.halves)}%${ok(w.p) ? ` · p ${w.p}` : ""}</div>` : NA("픽 없음")}</td>
        <td>${lxNoHold(R, r) ? `<span class="ec-mut">검증 불가(채움률 ${ok(r.cover_hold) ? r.cover_hold + "%" : "—"}${(r.conds || []).some(k => k === "L" || k === "LT") ? " · 유동성 2009~" : ""})</span>` : per(r.hold)}</td>
        <td>${per(r.ref)}</td>
        <td class="num">${fx(r.qual_week, 1)}개<div class="ec-mut">1개 이상 ${fx(r.qual_any, 0, "%")} · 픽 주 ${fx(w.freq, 0, "%")}</div></td>
        <td class="ec-why">${r.kind === "single" ? `<span class="ec-mut">비교 기준</span>` : !wy ? "—" : !wy.length ? `<span class="ec-tag va">워크포워드 통과</span>` : `<span class="ec-mut">${wy.map(esc).join(" · ")}</span>`}</td></tr>`; };
    const nShow = S.more["lx-" + mk] ? order.length : Math.min(12, order.length);
    const tbl = `<div class="ec-h3">조합별 결과 — 고르기 2012~2020 · 숨긴 과거 합격 시험은 1등만(나머지는 참고)</div>
      <div class="ec-scroll"><table class="ec-tbl ec-tight"><thead><tr><th>조합</th><th>최종 설정(개발 2012~2020)</th><th>워크포워드 2016~2020</th><th>숨긴 과거 2005~2011</th><th>참고 2021~</th><th>신호 빈도(주당 만족 테마)</th><th>판정</th></tr></thead><tbody>${order.slice(0, nShow).map(row).join("")}</tbody></table></div>${moreBtn("lx-" + mk, order.length, 12)}
      <div class="ec-mut ec-unit">칸 = 절대 적중(95% 구간) · 초과 적중 · 비용(${cs}%) 뺀 평균 초과수익 · 진입 = 신호 다음 거래일 종가 · p = 주간 평균 초과수익의 단측 HAC t 검정 · q = BH 보정(모든 조합의 최종 설정) · MDD = 겹치지 않게 ⌈h/5⌉주 간격 복리 · 전후반 = 워크포워드 2016~18/2019~20 · 숨긴 과거 2005~08/2009~11 · 고원 = 이웃 설정 4개 중 2개 이상 55% 이상.</div>`;
    const H = (meta.horizons || [1, 3, 5, 10, 20, 60]).map(String);
    const base = () => `<div class="ec-scroll"><table class="ec-tbl ec-tight"><thead><tr><th>기간</th>${H.map(h => `<th>${h}거래일</th>`).join("")}</tr></thead><tbody>${["hold", "dev", "ref"].map(p => `<tr><td><b>${LXP[p]}</b><div class="ec-mut">테마 ${(R.n_themes || {})[p] || "—"}개</div></td>${H.map(h => { const z = lxBase(R, p, h); return `<td>${fx(z.hit_abs, 1, "%")}<div class="ec-mut">초과 ${fx(z.hit_exc, 0, "%")} · ${sg(z.exc, 2, "%")}</div></td>`; }).join("")}</tr>`).join("")}</tbody></table></div>
      <div class="ec-mut ec-unit">기준선 = 그 기간 모든 테마·모든 주를 고르지 않고 신호 다음 거래일 종가에 사서 h거래일 들고 있었을 때 · 위 = 절대 적중, 아래 = 초과 적중 · 비용 뺀 초과수익. 고른 조합이 이 줄보다 나아야 '고르는 실력'이에요.</div>`;
    const WA = R.wf_all || {}, wa = WA.stats || {};
    const wfa = () => `<div class="ec-kv">${Object.entries(WA.sel || {}).map(([y, z]) => `${esc(y)}: ${z ? `<b>${esc((I[z[0]] || {}).ko || z[0])}</b> ${z[1]}일·${z[2]}개·${esc(abKo(z[3]))}` : "적격 없음"}`).join(" · ")}</div>
      <div class="ec-kv">이어 붙인 성적: 픽 ${wa.n || 0} · 절대 적중 ${fx(wa.hit_abs, 1, "%")}${wa.ci ? `(95% ${wa.ci[0]}~${wa.ci[1]}%)` : ""} · 초과 적중 ${fx(wa.hit_exc, 1, "%")} · 초과수익 ${sg(wa.exc, 2, "%")} · 단측 p ${ok(wa.p) ? wa.p : "—"} · PF ${fx(wa.pf, 2)} · MDD ${sn(wa.mdd, 1, "%")} · 전후반 ${hv2(wa.halves)}%</div>
      <div class="ec-mut ec-unit">해마다 그 전까지 자료로 '모든 조합 × 설정' 중 하나를 다시 고르고 그해만 시험해 이어 붙였어요 — 교집합을 찾는 절차 자체의 표본 외 성적이라 조합별 워크포워드보다 덜 낙관적이에요.</div>`;
    const AB = R.ablation || {}, sti = z => z && z.n ? `${fx(z.hit_abs, 1, "%")} · ${sg(z.exc, 2, "%")} <span class="ec-mut">(${z.n})</span>` : NA("—");
    const abl = () => `<div class="ec-scroll"><table class="ec-tbl ec-tight"><thead><tr><th>짝</th><th>둘 다(교집합)</th><th>한 조건만 ①</th><th>한 조건만 ②</th></tr></thead><tbody>${Object.keys(AB).filter(k => AB[k].both).map(k => { const z = AB[k], o = Object.keys(z).filter(q => q.indexOf("only_") === 0);
        return `<tr><td><b>${esc((I[k] || {}).ko || k)}</b></td><td>${sti(z.both)}</td>${[0, 1].map(i => `<td>${o[i] ? `<span class="ec-mut">${esc(NC[o[i].slice(5)] || o[i].slice(5))}</span><br>${sti(z[o[i]])}` : "—"}</td>`).join("")}</tr>`; }).join("")}</tbody></table></div>
      <div class="ec-mut ec-unit">개발 2012~2020 · 같은 기준 설정(${esc(cfgTxt(meta.ref_cfg))}) · 칸 = 절대 적중 · 비용 뺀 초과수익(픽). '둘 다'가 한 조건만보다 나아야 교집합이 도움이 된 거예요.</div>
      ${["N2", "N3"].filter(k => AB[k] && AB[k].without).map(k => { const z = AB[k], cw = Object.keys(z.without);
        return `<div class="ec-h4">${esc((I[k] || {}).ko || k)} — 조건 하나씩 빼 보기</div><div class="ec-scroll"><table class="ec-tbl ec-tight"><thead><tr><th>전부</th>${cw.map(q => `<th>${esc(NC[q] || q)} 빼면</th>`).join("")}</tr></thead><tbody><tr><td>${sti(z.base)}</td>${cw.map(q => `<td>${sti(z.without[q])}</td>`).join("")}</tr></tbody></table></div>
        <div class="ec-mut ec-unit">빼서 좋아진(해로운) 조건 — 2012~2020 전체로 판단: ${(z.harmful_full || []).map(q => esc(NC[q] || q)).join("·") || "없음"} · 워크포워드 해마다(그해 전 자료로 판단): ${Object.entries(z.harmful_by_year || {}).map(([y, a]) => `${esc(y)} ${(a || []).map(q => esc(NC[q] || q)).join("·") || "없음"}`).join(" / ")}. 해로운 조건을 뺀 조합은 '조건 뺀 겹침 수'로 따로 시험했어요(위 표).</div>`; }).join("")}`;
    const LG = R.liq_gain || {};
    const liq = () => Object.keys(LG).length ? `<div class="ec-scroll"><table class="ec-tbl ec-tight"><thead><tr><th>비교</th><th>개발(기준 설정): 없이 → 유동성 더함</th><th>워크포워드: 없이 → 유동성 더함</th></tr></thead><tbody>${Object.entries(LG).map(([k, z]) => { const [a, b2] = k.split("→");
        return `<tr><td><b>${esc((I[a] || {}).ko || a)}</b><br>→ <b>${esc((I[b2] || {}).ko || b2)}</b></td><td>${sti(z.base)}<br>→ ${sti(z.with)}</td><td>${sti(z.wf_base)}<br>→ ${sti(z.wf_with)}</td></tr>`; }).join("")}</tbody></table></div>
      <div class="ec-mut ec-unit">유동성 자료는 2009년부터라 숨긴 과거(2005~2011)로는 시험할 수 없어요 — 개발·워크포워드 숫자만 있어요. 칸 = 절대 적중 · 비용 뺀 초과수익(픽).</div>` : `<div class="ec-note">유동성 비교 결과가 없어요.</div>`;
    const early = () => `<div class="ec-scroll"><table class="ec-tbl ec-tight"><thead><tr><th>조합</th><th>픽 중 '아직 안 오른' 비율</th><th>그중 60거래일 뒤 시장보다 나은 비율</th><th>숨긴 과거(같은 두 비율)</th></tr></thead><tbody>${order.filter(x => I[x].kind !== "single" && (I[x].wf || {}).n).slice(0, 12).map(x => { const w = I[x].wf, h = I[x].hold || {};
        return `<tr><td><b>${esc(I[x].ko)}</b></td><td>${fx(w.early, 0, "%")}</td><td>${fx(w.early_win60, 1, "%")}</td><td>${h.n && !lxNoHold(R, I[x]) ? `${fx(h.early, 0, "%")} · ${fx(h.early_win60, 1, "%")}` : "—"}</td></tr>`; }).join("")}</tbody></table></div>
      <div class="ec-mut ec-unit">워크포워드(2016~2020) · '아직 안 오른' = 고르기 직전 60거래일 상대강도 0 이하. 오르기 전에 잡았는지 보는 표예요. 조기 발굴 조합(실물경제 강세 ∩ 경제가 주가보다 앞섬 ∩ 막 오르기 시작 ∩ 과열 아님)은 이 비율을 높이려고 만든 조합이에요.</div>`;
    const cov = () => `<div class="ec-scroll"><table class="ec-tbl ec-tight"><thead><tr><th>조건</th><th>숨긴 과거</th><th>개발</th><th>참고</th></tr></thead><tbody>${Object.entries(R.covers || {}).map(([k, v]) => `<tr><td>${esc(NC[k] || k)}</td>${["hold", "dev", "ref"].map(p => `<td class="num">${ok(v[p]) ? v[p] + "%" : "—"}</td>`).join("")}</tr>`).join("")}</tbody></table></div>
      <div class="ec-mut ec-unit">채움률 = 가격이 있는 테마-주 가운데 그 조건 자료가 있는 비율. 숨긴 과거 채움률이 50% 미만이거나 유동성 조건을 쓰는 조합은 숨긴 과거 시험을 '검증 불가'로 처리해요. 테마 수: 숨긴 과거 ${(R.n_themes || {}).hold || "—"} · 개발 ${(R.n_themes || {}).dev || "—"} · 참고 ${(R.n_themes || {}).ref || "—"}${R.econ_sub_n && Object.keys(R.econ_sub_n).length ? ` · 실물경제 하위 점수 지표 수 ${Object.entries(R.econ_sub_n).map(([k, v]) => `${esc(NC[k] || k)} ${v}`).join(" · ")}` : ""}</div>`;
    const fw = d.forward || {}, trk = Object.keys(R.live || {}).filter(k => (R.live[k] || {}).tracked);
    const method = () => `<ul class="ec-ul">${(d.prereg || []).map(x => `<li>${esc(x)}</li>`).join("")}</ul>
      <ul class="ec-ul ec-mut"><li>생존 편향: 지금 테마 구성 종목을 과거로 소급했어요. 실물경제 과거 값은 개정치예요(발표 지연은 보수적으로 적용).</li>
      <li>사전 등록 ${esc(meta.prereg_version || "")} · 계산 ${esc(meta.generated_et || "")} · 표본 ${R.first_date ? `${esc(R.first_date)}~` : ""}${esc(R.live_date || "")} 주간 ${R.n_weeks || 0}개 · 문서 ${esc(meta.prereg_doc || "")}</li>
      <li>가격 없음: ${(meta.missing_prices || []).map(esc).join(", ") || "없음"} · 실물경제 식 점검(econ-daily와 최대 차이) ${esc(String(((d.data || {}).econ_check || {}).max_abs_diff ?? "—"))}</li>
      <li>전진 기록: ${fw.n || 0}줄${fw.updated_et ? ` · 갱신 ${esc(fw.updated_et)}` : ""} · 추적 묶음 ${trk.map(k => esc(k)).join("·") || "—"}${R.forward_note ? ` · ${esc(R.forward_note)}` : ""}</li></ul>
      ${Object.keys(fw.summary || {}).length ? `<div class="ec-scroll"><table class="ec-tbl ec-tight"><thead><tr><th>시장:조합</th><th>채점된 주</th><th>픽</th><th>절대 적중</th><th>초과 적중</th><th>평균 초과수익</th><th>등급</th></tr></thead><tbody>${Object.entries(fw.summary).map(([k, v]) => `<tr><td>${esc(k)}</td><td class="num">${v.weeks}</td><td class="num">${v.n}</td><td>${fx(v.hit_abs, 1, "%")}</td><td>${fx(v.hit_exc, 1, "%")}</td><td>${sg(v.exc, 2, "%")}</td><td class="ec-mut">${esc(v.grade)}</td></tr>`).join("")}</tbody></table></div>` : `<div class="ec-mut ec-unit">아직 채점된 전진 기록이 없어요(첫 청산은 신호 후 지평만큼 지나야 해요).</div>`}`;
    const lists = (R.show || []).concat("_count").filter((x, i, a) => (R.live || {})[x] && a.indexOf(x) === i).map(x => DUP(`lx-${mk}-${x}`) ? dupNote(DUPC[`lx-${mk}-${x}`]) : lxList(d, R, mk, x, true)).join("");
    return `${box}<div class="ec-h3">지금 조건이 겹친 테마 — 조합별 TOP10 (기준 ${esc(md(R.live_date))} 종가 · 확률 아님)</div>${lists}${tbl}
      ${sub(`lx-${mk}-base`, "기준선 — 아무 테마나 들고 있었을 때", "숨긴 과거·개발·참고 × 1~60거래일", base, false)}
      ${sub(`lx-${mk}-wfa`, "교집합 찾기 절차 전체의 워크포워드", "해마다 다시 고른 조합 · 이어 붙인 성적", wfa, false)}
      ${sub(`lx-${mk}-abl`, "빼기 실험 — 교집합 vs 한 조건만 · 조건 하나씩 빼기", "개발 2012~2020 · 같은 기준 설정", abl, false)}
      ${sub(`lx-${mk}-liq`, "유동성을 더한 효과", "기술 → 기술 ∩ 유동성 · 겹침 수 → 겹침 수 ∩ 유동성", liq, false)}
      ${sub(`lx-${mk}-early`, "오르기 전에 잡았나(조기 발굴)", "픽 직전 60거래일 상대강도 ≤ 0 비율", early, false)}
      ${sub(`lx-${mk}-cov`, "조건 자료 채움률 · 테마 수", "숨긴 과거 시험 가능 여부", cov, false)}
      ${sub(`lx-${mk}-m`, "방법 · 사전 등록 · 전진 기록 · 한계", "결과를 보기 전에 고정한 규칙", method, false)}`;
  }
  /* ⑧ 안의 교집합 v2 칸 — 펼칠 때(기본 펼침) lead-intersect.json을 불러온다. */
  function lx8(mk, pro) {
    const d = S.data.lx, R = d && (d.markets || {})[mk];
    const st = !R ? "펼치면 불러와요 · 2005~2011 숨긴 과거로 다시 시험" : R.adopted ? "사전 기준 통과" : R.champion ? "60% 목표 확정 못 함" : "기준 넘은 조합 없음";
    return sub(`lx8-${mk}`, "🧩 교집합 연구 v2 — 조건이 겹친 테마만 고르면 더 잘 맞을까", `${esc(st)} · 운영 산식과 무관 · 확률 표시 안 함`, () => {
      const d2 = need("lx"); if (!d2) return wait("lx");
      const R2 = (d2.markets || {})[mk];
      if (!R2 || !R2.inter) return `<div class="ec-note">${esc((R2 || {}).status || "이 시장 결과가 아직 없어요.")}</div>`;
      return pro ? lxPro(d2, R2, mk) : lxEz(d2, R2, mk);
    }, true);
  }

  function css() {
    if (document.getElementById("ecCss")) return;
    const s = document.createElement("style");
    s.id = "ecCss";
    s.textContent = `
.ec{min-width:0}
.ec .ec-sumline{display:grid;grid-template-columns:repeat(5,minmax(0,1fr));gap:8px;margin:0 0 10px}
.ec .ec-sumline>div{background:var(--surface);border:1px solid var(--line);border-radius:10px;padding:7px 9px;min-width:0}
.ec .ec-sumline .k{display:block;font-size:10.5px;color:var(--muted);font-weight:700;margin-bottom:2px}
.ec .ec-sumline b{display:block;font-size:13px;line-height:1.35}
.ec .ec-sumline small{display:block;font-size:11px;color:var(--muted);line-height:1.45;overflow-wrap:anywhere}
.ec .ec-chg{color:var(--reason)!important}
.ec-acc{margin-top:10px;border:1px solid var(--line);border-radius:12px;background:var(--surface);box-shadow:var(--shadow)}
.ec-acc>summary{cursor:pointer;padding:11px 12px;font-size:14px;list-style:revert;line-height:1.4}
.ec-acc>summary .sub{font-size:11.5px;color:var(--muted);margin-left:6px}
.ec-acc .ec-ic{margin-right:4px}
.ec-body{padding:2px 12px 12px;min-width:0}
.ec-sub{margin-top:9px;border:1px solid var(--line);border-radius:10px;background:var(--surface2)}
.ec-sub>summary{cursor:pointer;padding:8px 10px;font-size:13px;list-style:revert}
.ec-sub>summary .sub{font-size:11px;color:var(--muted);margin-left:5px}
.ec-sbody{padding:2px 10px 10px;min-width:0}
.ec-h3{font-size:13px;font-weight:800;margin:12px 0 6px}
.ec-h4{font-size:12.5px;font-weight:800;margin:10px 0 5px;color:var(--reason)}
.ec-note{font-size:12.5px;color:var(--muted);padding:7px 2px;line-height:1.6}
.ec-na{color:var(--faint)} .ec-mut{color:var(--muted)} .ec-warn{color:var(--sell);font-weight:700}
.ec-covl{border-left:3px solid var(--line);padding-left:9px;margin:4px 0}.ec-covl b{color:var(--ink)}
.ec-cov{display:inline-block;margin-top:3px;padding:1px 7px;border-radius:999px;border:1px solid var(--line);background:var(--surface2,var(--surface));color:var(--ink);font-size:10.5px;font-weight:700;white-space:nowrap}
.ec-unit{font-size:11px;line-height:1.55;margin:4px 0}
.ec-meta,.ec-fresh{font-size:11.5px;color:var(--muted);line-height:1.6;padding:6px 9px;border:1px dashed var(--line);border-radius:9px;margin:4px 0 8px}
.ec-legend{font-size:11.5px;color:var(--muted);margin:2px 0 8px;line-height:1.8}
.ec-tag{display:inline-block;font-size:10px;font-weight:700;border-radius:6px;padding:0 5px;border:1px solid var(--line);vertical-align:1px;white-space:nowrap}
.ec-tag.ob{color:var(--buy);border-color:var(--buy)} .ec-tag.es{color:var(--sell);border-color:var(--sell)} .ec-tag.va{color:var(--down);border-color:var(--down)} .ec-tag.nv{color:var(--muted)}
.ec-q{display:inline-block;font-size:10.5px;font-weight:700;border-radius:6px;padding:0 5px;white-space:nowrap}
.ec-q.hi{background:var(--buy-soft);color:var(--buy)} .ec-q.mid{background:var(--neutral-soft);color:var(--reason)} .ec-q.lo{background:var(--sell-soft);color:var(--sell)}
.ec-cards{display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:8px}
.ec-cards-w{grid-template-columns:repeat(auto-fit,minmax(290px,1fr))}
.ec-tbl.ec-tight td{white-space:nowrap}
.ec-tbl td.num,.ec-tbl td .num{white-space:nowrap}
.ec-tbl td.ec-why{min-width:230px}   /* ⑦·⑧ 미채택 사유 — 좁은 칸에서 줄이 길게 늘어나 행 높이가 커지던 것 */
.ec-tbl.ec-wide{min-width:880px}
.ec-card{border:1px solid var(--line);border-radius:10px;padding:8px 10px;background:var(--surface2);min-width:0}
.ec-ct{font-size:12.5px;font-weight:800;margin-bottom:4px}
.ec-top{margin:0;padding-left:18px;font-size:12.5px;line-height:1.7}
.ec-top li{overflow-wrap:anywhere}
.ec-mini-n{font-size:10.5px;color:var(--muted);margin-top:3px}
.ec-link,.ec-more{background:none;border:0;color:var(--down);font:inherit;font-size:11.5px;font-weight:700;cursor:pointer;padding:4px 0}
.ec-seg{display:flex;flex-wrap:wrap;gap:4px;margin:6px 0}
.ec-btn{font:inherit;font-size:11.5px;border:1px solid var(--line);background:var(--surface);color:var(--ink);border-radius:999px;padding:3px 10px;cursor:pointer}
.ec-btn.on{background:var(--navy-soft);border-color:var(--navy-soft);font-weight:800}
.ec-scroll{overflow-x:auto;max-width:100%;-webkit-overflow-scrolling:touch}
.ec-tbl{border-collapse:collapse;width:100%;font-size:12px;min-width:520px}
.ec-tbl th{font-size:10.5px;color:var(--muted);font-weight:700;text-align:left;padding:5px 6px;border-bottom:1px solid var(--line);white-space:nowrap;vertical-align:bottom}
.ec-tbl td{padding:5px 6px;border-bottom:1px solid var(--line);vertical-align:top;line-height:1.45}
/* 표 칸은 낱말 단위로만 꺾는다 — 탭 전체의 overflow-wrap:anywhere를 물려받으면 좁은 화면에서 칸이 한 글자 폭으로 눌린다(2026-12-24). 넘치면 표만 옆으로 민다 */
.oe .ec-tbl th,.oe .ec-tbl td{overflow-wrap:break-word;word-break:keep-all}
.oe .ec-tbl td>b:first-child:not(.num){white-space:nowrap}
.oe .ec-tbl td.ec-mut{min-width:88px}.oe .ec-tbl .ec-flag{min-width:190px}.oe .ec-tbl td.ec-tx{min-width:200px}.oe .ec-src td{min-width:120px}.oe .ec-src td:nth-child(2){min-width:170px}
.ec-tbl.ec-tight{min-width:0}.ec-tbl.ec-tight td{padding:3px 5px}
.ec-tbl.ec-heat{min-width:300px;max-width:520px}
.ec-hc{text-align:center;color:var(--ink)} .ec-hna{color:var(--faint);background:repeating-linear-gradient(45deg,transparent,transparent 4px,var(--line) 4px,var(--line) 5px)}
.ec-rep{display:block;font-size:10.5px;color:var(--muted)}
.ec-flag{font-size:10.5px;color:var(--sell);margin-top:2px;line-height:1.45}
.ec-na-list{font-size:11px;color:var(--muted);margin:4px 0;line-height:1.6}
.ec-flat{color:var(--faint)}
.ec-type{display:inline-block;font-size:10.5px;border:1px solid var(--line);border-radius:6px;padding:0 5px;margin:1px 0;white-space:nowrap}
.ec-barw{display:inline-block;width:56px;height:6px;border-radius:3px;background:var(--neutral-soft);vertical-align:middle;overflow:hidden}
.ec-barf{display:block;height:100%;background:var(--down);border-radius:3px}
.ec-dv{position:relative;display:inline-block;width:64px;height:6px;background:var(--neutral-soft);border-radius:3px;vertical-align:middle;margin-right:4px}
.ec-dvf{position:absolute;top:0;height:100%;border-radius:3px;background:var(--faint)} .ec-dvf.p{background:var(--up)} .ec-dvf.n{background:var(--down)}
.ec-ul{margin:4px 0;padding-left:18px;font-size:12px;line-height:1.65}
.ec-kv{font-size:12.5px;margin:3px 0;line-height:1.6}
.ec-kvg{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:6px;margin:8px 0}
.ec-kvg>div{border:1px solid var(--line);border-radius:8px;padding:5px 8px;background:var(--surface2)}
.ec-kvg span{display:block;font-size:10.5px;color:var(--muted)}
.ec-kvg b{white-space:nowrap}
.ec-okbox,.ec-warnbox{font-size:12.5px;border-radius:10px;padding:8px 10px;margin:4px 0 8px;line-height:1.6}
.ec-okbox{background:var(--buy-soft)} .ec-warnbox{background:var(--sell-soft)}
.ec-links{display:flex;flex-wrap:wrap;gap:6px 12px;font-size:12px;margin:6px 0}
.ec-links a{color:var(--down)}
.ec-spark{vertical-align:middle;overflow:visible}
.ec-ln{fill:none;stroke:var(--down);stroke-width:1.6} .ec-dot{fill:var(--down)} .ec-zero{stroke:var(--line);stroke-width:1}
.ec-quad{width:100%;max-width:520px;height:auto;display:block;margin:4px 0}
.ec-axis{stroke:var(--faint);stroke-width:1} .ec-ax{font-size:9px;fill:var(--muted)} .ec-axl{font-size:10px;fill:var(--muted)}
.ec-ql{font-size:9.5px;fill:var(--faint);font-weight:700}
.ec-pt{fill:var(--down);fill-opacity:.75;stroke:var(--surface);stroke-width:1.5} .ec-pl{font-size:9.5px;fill:var(--ink)}
.ec-bar{fill:var(--down)} .ec-bar2{fill:var(--down);fill-opacity:.35}
.ec-mult{display:grid;grid-template-columns:repeat(auto-fill,minmax(160px,1fr));gap:8px}
.ec-mc{border:1px solid var(--line);border-radius:8px;padding:4px 6px;background:var(--surface2)}
.ec-mt{font-size:11.5px;font-weight:700}
.ec-mini{width:100%;height:auto}
.ec-foot{font-size:11px;color:var(--muted);margin:12px 2px 4px;line-height:1.6}
.ec{--lq1:#257de0;--lq2:#f47230;--lq3:#00b894}
html[data-theme="dark"] .ec{--lq1:#338ced;--lq2:#e76624;--lq3:#00a888}
.lq-mode{display:flex;align-items:center;gap:8px;flex-wrap:wrap;font-size:11px}
.lq-hero{border:1px solid var(--line);border-left:4px solid var(--faint);border-radius:10px;padding:9px 12px;margin:6px 0 8px;background:var(--surface2)}
.lq-hero.x{border-left-color:var(--buy)} .lq-hero.c{border-left-color:var(--sell)}
.lq-h1{font-size:15px;font-weight:800;line-height:1.5} .lq-h2{font-size:13px;margin-top:2px;line-height:1.6} .lq-h3{font-size:11.5px;margin-top:3px;line-height:1.55}
.lq-rg{display:inline-block;font-size:11px;font-weight:800;border-radius:6px;padding:0 6px;vertical-align:1px}
.lq-rg.x{background:var(--buy-soft);color:var(--buy)} .lq-rg.c{background:var(--sell-soft);color:var(--sell)} .lq-rg.n{background:var(--neutral-soft);color:var(--reason)}
.lq-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,380px),1fr));gap:2px 18px;align-items:start}
.lq-c{min-width:0;max-width:600px} .lq-ct{font-size:12.5px;font-weight:800;margin:10px 0 2px}
.lq-svg{display:block;width:100%;height:auto;overflow:visible}
.lq-svg .ec-ax{font-size:9.5px}
.lq-l{fill:none;stroke-width:2;stroke-linejoin:round;stroke-linecap:round}
.lq-s1{stroke:var(--lq1)} .lq-s2{stroke:var(--lq2)} .lq-s3{stroke:var(--lq3)}
.lq-d1,.lq-d2,.lq-d3{stroke:var(--surface);stroke-width:1.5} .lq-d1{fill:var(--lq1)} .lq-d2{fill:var(--lq2)} .lq-d3{fill:var(--lq3)}
.lq-g{stroke:var(--line);stroke-width:1} .lq-th{stroke:var(--faint);stroke-width:1;stroke-dasharray:3 3}
.lq-tt{font-size:9px;fill:var(--muted)} .lq-el{font-size:10px;font-weight:700;fill:var(--ink)}
.lq-bx{fill:var(--buy-soft);background:var(--buy-soft)} .lq-bc{fill:var(--sell-soft);background:var(--sell-soft)}
.lq-hv{fill:transparent} .lq-hv:hover{fill:var(--ink);fill-opacity:.07}
.lq-lg{display:flex;flex-wrap:wrap;gap:3px 12px;font-size:11px;color:var(--muted);margin:2px 0}
.lq-lg span{display:inline-flex;align-items:center;gap:5px}
.lq-k{display:inline-block;width:14px;height:3px;border-radius:2px} .lq-kb{height:10px;width:12px;border:1px solid var(--line)}
.lq-b1{background:var(--lq1)} .lq-b2{background:var(--lq2)} .lq-b3{background:var(--lq3)}
@media(max-width:520px){.lq-svg .ec-ax{font-size:11px}.lq-el{font-size:11px}.lq-tt{font-size:10.5px}.lq-h1{font-size:14px}}
@media(max-width:860px){.ec .ec-sumline{grid-template-columns:repeat(2,minmax(0,1fr))}.ec .ec-sumline>div:last-child{grid-column:span 2}}
@media(max-width:520px){.ec-acc>summary{font-size:13.5px}.ec-acc>summary .sub{display:block;margin:2px 0 0 22px}.ec-body{padding:2px 8px 10px}.ec-tbl{font-size:11.5px}}
.ec-modebar{display:flex;align-items:center;gap:6px;flex-wrap:wrap;margin:0 0 8px;font-size:11.5px}
.ec-modebar .ec-seg{margin:0}
.ec-modebar.big{padding:6px 9px;border:1px dashed var(--line);border-radius:10px;background:var(--surface);margin-bottom:10px;line-height:1.55}
.ec-ez{font-size:12px;line-height:1.65;color:var(--ink);background:var(--surface2);border-radius:8px;padding:5px 9px;margin:5px 0 8px}
.ec-term{font:inherit;color:inherit;background:none;border:0;padding:0;margin:0;cursor:help;text-decoration:underline dotted;text-underline-offset:3px;text-decoration-thickness:1px}
.ec-term:focus-visible{outline:2px solid var(--buy);outline-offset:1px;border-radius:2px}
.ec-terms{display:flex;flex-wrap:wrap;align-items:center;gap:4px 12px;margin:6px 0 10px;font-size:12.5px}
.ec-terms .ec-term{padding:2px 0}
.ec-brief{display:flex;flex-wrap:wrap;align-items:baseline;gap:2px 10px;font-size:12.5px;line-height:1.65;background:var(--surface);border:1px solid var(--line);border-left:3px solid var(--buy);border-radius:10px;padding:7px 10px;margin:2px 0 10px}
.ec-brief-h{font-weight:800;white-space:nowrap}
.ec-rkb{font-size:12px;line-height:1.6;margin:2px 0 6px;color:var(--ink)}
.ec-brief-k{display:inline-block;font-style:normal;font-weight:700;font-size:11px;color:var(--muted);border:1px solid var(--line);border-radius:6px;padding:0 4px;margin-right:2px;vertical-align:1px}
.ec-brief-n{font-size:10.5px;color:var(--muted);margin-left:auto;white-space:nowrap}
@media (max-width:560px){.ec-brief{display:block}.ec-brief-p{display:block;margin-top:2px}.ec-brief-n{display:block;margin-top:3px}}
.ec-fc-g{display:grid;grid-template-columns:repeat(auto-fit,minmax(96px,1fr));gap:6px;margin:6px 0}
.ec-fc-g>div{background:var(--surface2);border-radius:8px;padding:6px 8px}
.ec-fc-g .k{display:block;font-size:11px;color:var(--muted)} .ec-fc-g b{font-size:16px} .ec-fc-g small{display:block;font-size:10.5px;color:var(--muted);line-height:1.4}
.ec-tl{font:inherit;font-size:10.5px;line-height:1.35;font-weight:600;color:var(--muted);background:none;border:1px dotted var(--line);border-radius:999px;padding:1px 7px;margin:0 0 0 2px;cursor:pointer;white-space:nowrap;vertical-align:1px}
.ec-tl:hover{color:var(--ink);border-style:solid}
.ec-tl:focus-visible{outline:2px solid var(--buy);outline-offset:1px}
@media (pointer:coarse){.ec-tl{padding:3px 9px}}
#glTip .tl-sec{border-top:1px solid var(--line,#e5e7eb);padding:6px 0 2px;margin-top:4px}
#glTip .tl-st{font-size:12.5px;margin-bottom:2px}
#glTip .gl-badge.tl-ver{border-style:solid;color:var(--ink,#111);font-weight:700}
#glTip .tl-chips{display:flex;flex-wrap:wrap;gap:4px 10px;font-size:11.5px;margin:2px 0}
#glTip .tl-chip{white-space:nowrap}
#glTip .tl-sum{font-size:13px;font-weight:600;line-height:1.7}
#glTip .tl-grid{min-width:430px;font-size:11px}
#glTip .tl-grid th,#glTip .tl-grid td{padding:3px 4px}
#glTip .tl-grid td.tl-sig{font-weight:800;color:var(--ink,#111)}
.tl-svg .tl-ln{fill:none;stroke-width:2;stroke-linejoin:round;stroke-linecap:round}
.tl-svg path.tl-p{stroke:var(--g-px)} .tl-svg path.tl-e{stroke:var(--g-econ)} .tl-svg path.tl-l{stroke:var(--g-liq)} .tl-svg path.tl-o{stroke:var(--g-opt)}
.tl-svg .tl-dot{stroke:var(--g-ring);stroke-width:2}
.tl-svg circle.tl-p{fill:var(--g-px)} .tl-svg circle.tl-e{fill:var(--g-econ)} .tl-svg circle.tl-l{fill:var(--g-liq)} .tl-svg circle.tl-o{fill:var(--g-opt)}
#glTip .tl-kp{background:var(--g-px)} #glTip .tl-ke{background:var(--g-econ)}
#glTip .tl-kl{background:repeating-linear-gradient(90deg,var(--g-liq) 0 3px,transparent 3px 5px)}
#glTip .tl-ko{background:repeating-linear-gradient(90deg,var(--g-opt) 0 6px,transparent 6px 9px)}
.ez-now{font-size:13px;line-height:1.75;background:var(--surface);border:1px solid var(--line);border-radius:10px;padding:8px 11px;margin:2px 0 10px}
.ez-now .ez-ul{margin:4px 0 0}
.ez-list{margin:4px 0 10px;padding-left:24px}
.ez-list>li{padding:6px 0;border-bottom:1px dashed var(--line);font-size:13px;line-height:1.6}
.ez-list>li:last-child{border-bottom:0}
.ez-why{font-size:12px;color:var(--muted);line-height:1.6;margin-top:2px}
.ez-sec{font-size:12.5px;line-height:1.7;margin:8px 0;padding:7px 11px;border-radius:10px}
.ez-watch{background:var(--neutral-soft)}
.ez-risk{background:var(--sell-soft)}
.ez-sec ul{margin:2px 0 0;padding-left:18px}
.ez-more{font-size:12px;color:var(--muted);margin:8px 0 2px;line-height:1.7}
.ez-ul{margin:4px 0 6px;padding-left:18px;font-size:12.5px;line-height:1.7}
.ez-card .ez-sub{font-size:11.5px;margin:-2px 0 6px;line-height:1.5}
.ez-card .ez-list>li{font-size:12.5px;padding:4px 0}
.ez-score{white-space:nowrap}
.dk-rc{font-size:11px;white-space:nowrap}
.dk-dup{font-size:12px}
.hm-nm{all:unset;cursor:pointer;font-weight:700;border-bottom:1px dotted var(--muted)}
.hm-nm:focus-visible{outline:2px solid var(--buy)}
.tl-grp li{margin:3px 0;line-height:1.6}
.tl-acc td,.tl-acc th{font-size:11px}
.mt-tbl th,.mt-tbl td{font-size:11px;line-height:1.45;vertical-align:top}
.mt-tbl td:first-child{min-width:180px}
/* ── 옵션·경제 새 화면(.oe 안에서만) ── */
.oe{--oe-bg:#fff;--oe-surface:#f7f8fa;--oe-text-primary:#191f28;--oe-text-secondary:#6b7684;--oe-text-tertiary:#8b95a1;--oe-divider:#ecedf0;--oe-border:rgba(0,0,0,.06);--oe-positive:#22a06b;--oe-caution:#e16a52;--oe-neutral:#6b7684;--oe-rank-top:#d6eee4;--oe-rank-good:#e9f3ed;--oe-rank-text:#247453;--oe-rank-default:#f5f6f8;--oe-on:#fff;
  background:var(--oe-bg);color:var(--oe-text-primary);border-radius:16px;padding:24px 20px 20px;font-size:14px;line-height:1.6;letter-spacing:-.025em;word-break:keep-all;overflow-wrap:anywhere}
html[data-theme="dark"] .oe{--oe-bg:var(--surface);--oe-surface:var(--surface2);--oe-text-primary:var(--ink);--oe-text-secondary:var(--muted);--oe-text-tertiary:#8490a4;--oe-divider:rgba(255,255,255,.09);--oe-border:rgba(255,255,255,.08);--oe-positive:#4cc38a;--oe-caution:#f08a74;--oe-neutral:var(--muted);--oe-rank-top:#24513f;--oe-rank-good:#1d382f;--oe-rank-text:#a5e0c6;--oe-rank-default:#222b39;--oe-on:#364257}
.oe .num{font-variant-numeric:tabular-nums}
.oe button{font-family:inherit;letter-spacing:inherit}
.oe :is(button,summary,a):focus-visible{outline:2px solid var(--oe-positive);outline-offset:2px;border-radius:6px}
.oe p{margin:0}.oe .ec-mut{color:var(--oe-text-secondary)}
.oe .ec-term{text-decoration-color:var(--oe-text-tertiary)}
.oe-s{padding:28px 0 0;margin:26px 0 0;border-top:1px solid var(--oe-divider);min-width:0}
.oe-hd{display:grid;grid-template-columns:1fr auto;align-items:baseline;gap:14px 12px}
.oe-hd h2{font-size:24px;font-weight:700;line-height:1.35;margin:0}
.oe-d{font-size:12px;color:var(--oe-text-tertiary)}
.oe-hd .oe-seg{grid-column:1/-1}
.oe-seg{display:grid;grid-auto-flow:column;grid-auto-columns:1fr;gap:2px;padding:3px;border-radius:12px;background:var(--oe-surface)}
.oe-seg .ec-btn{border:0;background:none;border-radius:10px;min-height:44px;padding:0 14px;font-size:14px;font-weight:500;color:var(--oe-text-secondary);transition:background-color .15s,color .15s}
.oe-seg .ec-btn.on{background:var(--oe-on);color:var(--oe-text-primary);font-weight:600;border:0}
.oe-seg.sm{display:inline-grid}.oe-seg.sm .ec-btn{font-size:13px;padding:0 16px}
.oe-top>.oe-brief{border-top:0;margin-top:0}
/* 전문가 화면 — 데이터 개요와 터미널 */
.oe-pro{border-top:0;margin-top:0}
.oe{--ep-g:#d3d9e0;--ep-n:#3182f6}html[data-theme="dark"] .oe{--ep-g:#46536a;--ep-n:#5b9dff}
.ep-o{display:grid;grid-template-columns:1fr 1fr;gap:8px}.ep-o button{display:block;min-width:0;text-align:left;border:0;border-radius:16px;background:var(--oe-surface);color:inherit;font:inherit;letter-spacing:inherit;padding:14px 16px;cursor:pointer}
.ep-o span,.ep-o small{display:block;font-size:13px;line-height:1.45;color:var(--oe-text-secondary)}.ep-o small{font-size:12px}.ep-o b{display:block;font-size:23px;font-weight:700;line-height:1.4;letter-spacing:-.03em;white-space:nowrap}
.oe-pro .ep-o{gap:0 18px;border-top:1px solid var(--oe-divider)}.oe-pro .ep-o button{background:none;border-radius:0;padding:8px 0;min-height:44px;border-bottom:1px solid var(--oe-divider)}.oe-pro .ep-o b{font-size:18px;line-height:1.35}.oe-pro .ep-o span,.oe-pro .ep-o small{font-size:13px;line-height:1.35}
.ep-br{margin:0 0 18px}.ep-br p{font-size:15px;line-height:1.6;margin:0;color:var(--oe-text-secondary);text-wrap:pretty}.ep-br p:first-child{font-weight:650;color:var(--oe-text-primary)}
.ep-im{margin:0 0 18px}.ep-ih{display:flex;flex-wrap:wrap;align-items:baseline;gap:0 8px;margin:0 0 8px}.ep-ih b{font-size:14px;font-weight:650}.ep-ih span{font-size:12px;color:var(--oe-text-secondary)}
.ep-i2{display:grid;grid-template-columns:1fr 1fr;gap:0 20px}.ep-i2>div{min-width:0}.ep-i2 h5{font-size:12px;font-weight:600;color:var(--ep-n);margin:0 0 2px}.ep-i2>div+div h5{color:var(--oe-text-secondary)}.ep-i2 ol{list-style:none;margin:0;padding:0}.ep-i2 li{padding:6px 0;min-width:0}
.ep-i2 .t{display:flex;align-items:baseline;gap:8px}.ep-i2 b{flex:1;min-width:0;font-size:14px;font-weight:600;line-height:1.4}.ep-i2 em{font-style:normal;font-size:14px;font-weight:700}.ep-i2 small{display:block;font-size:12px;line-height:1.4;color:var(--oe-text-secondary)}.oe .ep-im>.oe-t{margin:4px 0 0}
.oe .ev,.ev,.oe-health .ev-bar{--g:var(--ep-n);--b:var(--oe-caution)}.ev .g{color:var(--g)}.ev .b{color:var(--b)}.ev .m{color:var(--oe-text-secondary)}.ev .x{color:var(--oe-text-tertiary)}
.ev-bar{display:flex;flex:1;width:100%;gap:2px;height:8px;border-radius:4px;overflow:hidden;margin:2px 0 6px}.ev-bar.ev-bar i{position:static;height:auto;border-radius:0;min-width:4px}.oe-bw .ev-bar{margin:0}.ev-bar .g{background:var(--g)}.ev-bar .b{background:var(--b)}.ev-bar .m{background:var(--ep-g)}.ev-bar .x{background:var(--oe-surface);box-shadow:inset 0 0 0 1px var(--ep-g)}
.ev-g{margin:0}.ev-g>div{display:flex;gap:12px;padding:9px 0;border-top:1px solid var(--oe-divider)}.ev-g>div:first-child{border-top:0}.ev-g dt{flex:0 0 78px;line-height:1.45}.ev-g dt b{display:block;font-size:14px;font-weight:650}.ev-g dt span{font-size:12px;color:var(--oe-text-secondary)}.ev-g dd{flex:1;min-width:0;margin:0;font-size:14px;line-height:1.6;color:var(--oe-text-primary)}.ev-g dd span{white-space:nowrap}.ev-g .x dd{color:var(--oe-text-tertiary)}
.oe .ev .ev-n,.ev .ev-n{font-size:13px;line-height:1.55;color:var(--oe-text-secondary);margin:0 0 6px}.ev h5{font-size:13px;font-weight:600;color:var(--oe-text-secondary);margin:20px 0 2px}
.ev-r{border-bottom:1px solid var(--oe-divider)}.oe .ev-r .ev-h,.ev-r .ev-h{list-style:none;display:flex;align-items:center;gap:12px;min-height:56px;padding:8px 0;margin:0}.ev-r summary.ev-h{cursor:pointer}.ev-r summary::-webkit-details-marker{display:none}.ev-h>span{flex:1;min-width:0}.ev-h b{display:block;font-size:15px;font-weight:600;line-height:1.4;color:var(--oe-text-primary)}.ev-r.x .ev-h b{color:var(--oe-text-secondary)}.ev-r small{display:block;font-size:12px;line-height:1.5;color:var(--oe-text-secondary)}.ev-r i{font-style:normal;font-weight:650}.ev .ec-tbl a,[data-ecs="ep-esrc"] a{color:inherit;text-underline-offset:2px}.ev-h em{flex:none;font-style:normal;font-size:14px;font-weight:650}.ev-r.g .ev-h em{color:var(--g)}.ev-r.b .ev-h em{color:var(--b)}.ev-r.m .ev-h em{color:var(--oe-text-secondary)}.ev-r.x .ev-h em{color:var(--oe-text-tertiary)}
.ev-h::after{content:"";flex:none;width:7px;height:7px;margin:-4px 3px 0 0}.ev-r summary.ev-h::after{border:solid var(--oe-text-tertiary);border-width:0 1.5px 1.5px 0;transform:rotate(45deg)}.ev-r[open] summary.ev-h::after{transform:rotate(-135deg);margin-top:4px}
.ev-r ul{list-style:none;margin:0 0 12px;padding:4px 14px;border-radius:12px;background:var(--oe-surface)}.ev-r li{display:flex;align-items:center;gap:12px;padding:8px 0;margin:0;color:var(--oe-text-primary)}.ev-r li>span{flex:1;min-width:0;font-size:14px;line-height:1.45}.ev-r li em{flex:none;font-style:normal;font-size:13px;font-weight:600}
.ep-sc{margin:0 0 14px;padding:12px 14px;border-radius:12px;background:var(--oe-surface);display:grid;gap:6px}.ep-sc>div{display:flex;gap:12px}.ep-sc dt{flex:0 0 76px;font-size:12px;line-height:1.5;color:var(--oe-text-secondary)}.ep-sc dd{flex:1;min-width:0;margin:0;font-size:13px;line-height:1.5}.ep-sc a{color:var(--ep-n)}
.ep-m{scroll-margin-top:12px}.oe .ep-body{padding:4px 0 28px}
.ep-h{margin:30px 0 10px}.ep-body>.ep-h:first-child{margin-top:4px}.ep-h h4{font-size:16px;font-weight:650;line-height:1.4;margin:0}.ep-h p{font-size:13px;line-height:1.55;color:var(--oe-text-secondary);margin:2px 0 0}.oe .ep-h .ec-seg{margin:10px 0 0}
.ep-k{display:flex;flex-wrap:wrap;gap:4px 14px;font-size:12px;color:var(--oe-text-secondary);margin:0 0 4px}.ep-k span{display:inline-flex;align-items:center;gap:6px}.ep-k i{width:12px;height:8px;border-radius:2px;background:var(--ep-n)}.ep-k i.g{background:var(--ep-g)}.ep-k i.ln{height:0;border-top:2px dashed var(--oe-text-primary);background:none;border-radius:0}
.ep-l{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(100%,300px),1fr));gap:0 32px;align-items:start}
.ep-r{border-bottom:1px solid var(--oe-divider);min-width:0}.ep-r>summary,div.ep-r{display:block;padding:12px 0;list-style:none}.ep-r>summary{cursor:pointer}
.ep-r .t,.ep-tk .t{display:flex;align-items:baseline;gap:12px}.ep-r b,.ep-tk b{flex:1;min-width:0;font-size:14px;font-weight:600;line-height:1.4}.ep-r em,.ep-tk em{font-style:normal;font-size:15px;font-weight:700;white-space:nowrap}
.ep-r small{display:block;font-size:12px;line-height:1.45;color:var(--oe-text-secondary)}.ep-r.sum{border-bottom:0}
.ep-r>.ec-spark{display:block;width:100%;max-width:480px;height:auto;margin-top:10px}.ep-r .ec-sbody{padding:0 0 16px}.ep-r .ec-sbody .ec-spark{width:100%;max-width:480px;height:auto}.ep-r dl{display:grid;grid-template-columns:repeat(auto-fit,minmax(130px,1fr));gap:10px 16px;margin:10px 0 0}.ep-r dt{font-size:12px;color:var(--oe-text-secondary)}.ep-r dd{margin:0;font-size:13px;line-height:1.5}
.ep-b{position:relative;display:block;height:16px;margin:7px 0 6px;container-type:inline-size}
.ep-b i{position:absolute;inset:0 auto 0 0;width:var(--b);background:var(--ep-g);-webkit-mask:var(--m) 0 50%/calc(100cqw / var(--n)) 100% repeat-x;mask:var(--m) 0 50%/calc(100cqw / var(--n)) 100% repeat-x}.ep-b i+i{width:var(--v);background:var(--ep-n)}
.ep-b::after{content:"";position:absolute;left:var(--b);top:-3px;bottom:-3px;border-left:1.5px dashed var(--oe-text-primary)}
.ep-b.sh{--m:url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 20 16'%3E%3Cpath d='M1 9h18l-3 6H4zM4 3h6v5H4zM11 5h5v3h-5z'/%3E%3C/svg%3E")}
.ep-b.bx{--m:url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 20 16' preserveAspectRatio='none'%3E%3Cpath fill-rule='evenodd' d='M1 2h18v12H1zM5.6 4.6v6.8h1.8V4.6zM12.6 4.6v6.8h1.8V4.6z'/%3E%3C/svg%3E")}
.ep-b.fa{--m:url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 20 16'%3E%3Cpath d='M2 15V6l5 4V6l5 4V1h5v14z'/%3E%3C/svg%3E")}
.ep-b.ho{--m:url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 20 16'%3E%3Cpath d='M10 1l8 6.5h-2V15H4V7.5H2z'/%3E%3C/svg%3E")}
.ep-b.bk{--m:url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 20 16' preserveAspectRatio='none'%3E%3Crect x='1' y='2' width='18' height='12' rx='2'/%3E%3C/svg%3E")}
.ep-b.cut{-webkit-mask:linear-gradient(90deg,#000 84%,transparent);mask:linear-gradient(90deg,#000 84%,transparent)}
.ep-d{position:relative;display:block;height:10px;margin:9px 0 7px;border-radius:5px;background:var(--oe-surface)}.ep-d::after{content:"";position:absolute;left:50%;top:-3px;bottom:-3px;border-left:1.5px solid var(--oe-text-tertiary)}
.ep-d i{position:absolute;top:0;bottom:0;left:50%;width:var(--w);background:var(--ep-n);border-radius:0 5px 5px 0}.ep-d i.m{left:auto;right:50%;border-radius:5px 0 0 5px}.ep-r.sum .ep-d i{background:var(--oe-text-primary)}
.ep-tks{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,300px),1fr));gap:26px 36px;margin-top:12px}.ep-tw{min-width:0}.ep-tw>.ep-r{border:0;margin-top:4px}.ep-tw .ep-r small{color:var(--ep-n)}.ep-tk{display:flex;gap:18px;align-items:center;min-width:0}.ep-tk>svg{flex:none;width:76px;height:106px}.ep-tk>div{flex:1;min-width:0}
.ep-tk p{font-size:12px;line-height:1.5;color:var(--oe-text-secondary);margin:0}.ep-tk p.v{font-size:22px;font-weight:700;line-height:1.35;color:var(--oe-text-primary)}.ep-tk p.v small{font-size:13px;font-weight:500;margin-left:4px;color:var(--oe-text-secondary)}
.ep-tk .t0{fill:var(--oe-surface)}.ep-tk .t1{fill:var(--ep-n)}.ep-tk .t2{fill:var(--ep-g);opacity:.62}.ep-tk .t3{stroke:var(--oe-text-primary);stroke-width:1.6;stroke-dasharray:4 3}
.ep-rg{display:block;width:100%;height:16px;margin-top:8px}.ep-rg .r0{fill:var(--oe-surface)}.ep-rg .r1{fill:var(--ep-g)}.ep-rg path{fill:none;vector-effect:non-scaling-stroke}.ep-rg .r2{stroke:var(--oe-text-primary);stroke-width:2;stroke-dasharray:3 2}.ep-rg .r3{stroke:var(--ep-n);stroke-width:5}
.ep-tk .ep-rl{display:flex;justify-content:space-between;gap:6px}
.ep-st{display:flex;gap:2px;height:22px;border-radius:7px;overflow:hidden;margin:4px 0 10px}.ep-st i,.ep-sl i{background:var(--ep-n);min-width:3px}.ep-st .b,.ep-sl .b{background:var(--oe-text-tertiary)}.ep-st .c,.ep-sl .c{background:var(--ep-g)}
.ep-sl{display:grid;grid-template-columns:repeat(auto-fit,minmax(104px,1fr));gap:8px 14px;margin:0}.ep-sl dt{display:flex;align-items:center;gap:6px;font-size:12px;color:var(--oe-text-secondary)}.ep-sl dt i{width:8px;height:8px;border-radius:2px;flex:none}.ep-sl dd{margin:0;font-size:15px;font-weight:650;white-space:nowrap}
.oe .fi-t{margin:4px 0 14px}.oe .fi-t .ec-btn{min-height:36px;padding:0 4px;font-size:13px;white-space:nowrap}
.fi-br{padding:14px 16px;border-radius:14px;background:var(--oe-surface);margin:0 0 6px}.fi-br p{font-size:15px;line-height:1.55;margin:0;color:var(--oe-text-primary);text-wrap:pretty}.fi-br p b{font-weight:700}.fi-br p.y{font-size:13.5px;color:var(--oe-text-secondary);margin-top:4px}
.fi-br small{display:block;font-size:12px;line-height:1.5;color:var(--oe-text-secondary);margin-top:8px;padding-top:8px;border-top:1px solid var(--oe-divider)}.fi-e{display:flex;align-items:center;font-size:12px;color:var(--oe-text-secondary);margin:0 0 4px}.fi-e b{color:var(--ep-n);font-weight:650;margin-left:6px}
.fi-l{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(100%,320px),1fr));gap:0 32px}.fi-r{display:grid;grid-template-columns:minmax(0,1fr) 66px minmax(102px,max-content);align-items:center;gap:8px;padding:12px 0;border-bottom:1px solid var(--oe-divider);min-height:62px;box-sizing:border-box}
.fi-r b{font-size:14px;font-weight:600;line-height:1.35}.fi-r small{display:block;font-size:12px;line-height:1.4;color:var(--oe-text-secondary)}.fi-r small:empty{display:none}.fi-r .v{text-align:right;white-space:nowrap}.fi-r .v b{font-size:16px;font-weight:700}.fi-r .ec-spark{width:66px;height:28px}.fi-r .ec-ln,.fi-pop .ec-ln{stroke:var(--ep-n)}.fi-r .ec-dot,.fi-pop .ec-dot{fill:var(--ep-n)}
.fi-no{font-size:12.5px;line-height:1.55;color:var(--oe-text-secondary);margin:14px 0 0}.fi-no b{color:var(--oe-text-primary);font-weight:600;margin-right:6px}
.fi-pop{margin:10px 0 6px}.fi-pop .ec-spark{display:block;width:100%;height:auto}.fi-pop .ec-ln{stroke:#3182f6}.fi-pop .ec-dot{fill:#3182f6}.fi-ax{display:flex;justify-content:space-between;font-size:12px;margin:6px 0 0;opacity:.85}.fi-ax b{display:block;font-size:13px}.fi-ax span+span{text-align:right}
.oe .fi-l+.ep-s,.oe .fi-no+.ep-s{margin-top:14px}.oe p.fi-no{margin:14px 0 0}
.ep-p{position:relative;display:block;height:8px;border-radius:4px;background:var(--ep-g);margin:10px 0 8px}.ep-p i{position:absolute;top:-3px;width:14px;height:14px;margin-left:-7px;border-radius:50%;background:var(--ep-n);border:2px solid var(--oe-bg)}
.ep-body .ec-h3,.ep-body .ec-h4{margin-top:26px}.ep-body .ec-sbody>.ec-h3:first-child,.ep-body .ec-sbody>.ec-h4:first-child{margin-top:6px}
.ep-s{font-size:12px;color:var(--oe-text-tertiary);margin:10px 0 0}.ep-no{background:var(--oe-surface);border-radius:14px;padding:16px}.ep-no b{font-size:15px;font-weight:650}.ep-no p{font-size:13px;color:var(--oe-text-secondary);margin:4px 0 0}
.ep-sa>.ep-h:first-child{margin-top:4px}.oe .ep-sa>.ec-seg{margin:10px 0 0}.ep-sat{display:flex;flex-wrap:wrap;align-items:baseline;gap:2px 10px;font-size:12.5px;color:var(--oe-text-secondary);margin:12px 0 8px}.ep-sat b{font-size:14px;font-weight:650;color:var(--oe-text-primary)}
.sx-st{display:grid;grid-template-columns:repeat(4,1fr);gap:8px;margin:4px 0 6px}.sx-st>div{background:var(--oe-surface);border-radius:14px;padding:12px 6px;text-align:center;min-width:0}.sx-st b{display:block;font-size:24px;font-weight:700;line-height:1.1;color:var(--oe-text-primary)}.sx-st span{display:block;font-size:12px;font-weight:600;color:var(--oe-text-secondary);margin-top:4px;line-height:1.3}
.sx-st>div:nth-child(1) span{color:var(--up)}.sx-st>div:nth-child(3) span{color:var(--down)}.oe .sx-as{margin:0 0 12px}
.sx-cs{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px}@media(min-width:600px){.sx-cs{grid-template-columns:repeat(3,minmax(0,1fr))}}@media(min-width:960px){.sx-cs{grid-template-columns:repeat(5,minmax(0,1fr))}}
.sx-c{font:inherit;text-align:left;background:var(--oe-surface);border:1.5px solid transparent;border-radius:14px;padding:12px;cursor:pointer;color:var(--oe-text-primary);min-width:0;display:block}.sx-c.on{border-color:var(--ep-n);background:var(--oe-bg)}
.sx-c b{display:block;font-size:15px;font-weight:650}.sx-c .ds{display:flex;flex-wrap:wrap;gap:4px;margin:8px 0 6px}.sx-c .n{display:block;font-size:12px;color:var(--oe-text-secondary);line-height:1.4}.sx-c .f{display:inline-block;font-size:11px;margin-top:6px;padding:2px 7px;border-radius:999px;background:var(--oe-divider);color:var(--oe-text-secondary)}.sx-c .f.high{color:var(--oe-text-primary);font-weight:600}
.sx-d{display:inline-block;width:10px;height:10px;border-radius:50%;background:#98a2b0;flex:none}.sx-d.up{background:var(--up)}.sx-d.dn{background:var(--down)}.sx-d.na{background:none;border:1.5px dashed var(--oe-text-tertiary)}
.sx-chip{font-size:11.5px;font-weight:600;white-space:nowrap;color:var(--oe-text-secondary)}.sx-chip.up,.sx-r em.up,.sx-m tspan.up{color:var(--up);fill:var(--up)}.sx-chip.dn,.sx-r em.dn,.sx-m tspan.dn{color:var(--down);fill:var(--down)}.sx-chip.na{color:var(--oe-text-tertiary)}
.sx-2{display:grid;gap:14px 28px;align-items:start}@media(min-width:760px){.sx-2{grid-template-columns:minmax(0,340px) minmax(0,1fr)}}
.sx-m{min-width:0}.sx-m svg{display:block;width:100%;max-width:340px;height:auto;background:var(--oe-surface);border-radius:14px;margin:0 auto}.sx-m .land{fill:var(--ep-g);opacity:.55}.sx-m .geo{font-size:10px;fill:var(--oe-text-tertiary);text-anchor:middle}.sx-m .bg{fill:var(--oe-text-tertiary);opacity:.55}
.sx-m .pt{fill:#98a2b0;stroke:var(--oe-bg);stroke-width:1.6}.sx-m .pt.up{fill:var(--up)}.sx-m .pt.dn{fill:var(--down)}.sx-m .pt.na{fill:var(--oe-bg);stroke:var(--oe-text-tertiary);stroke-dasharray:2 1.5}.sx-m .ld{stroke:var(--oe-text-tertiary);stroke-width:.6;fill:none}
.sx-m .lb{font-size:9.5px;font-weight:600;fill:var(--oe-text-primary);paint-order:stroke;stroke:var(--oe-surface);stroke-width:2.4px;stroke-linejoin:round}.sx-m .lb tspan{font-weight:700;fill:var(--oe-text-secondary)}
.sx-out{display:flex;flex-wrap:wrap;gap:4px 12px;font-size:12px;color:var(--oe-text-secondary);margin:8px 0 0}.sx-out span{display:inline-flex;align-items:center;gap:5px;color:var(--oe-text-primary)}.oe .sx-k{margin:8px 0 0}.sx-k .sx-d{width:9px;height:9px}
.sx-rs{min-width:0}.sx-r{font:inherit;display:block;width:100%;text-align:left;background:none;border:0;border-bottom:1px solid var(--oe-divider);padding:12px 10px;border-radius:12px;cursor:pointer;color:var(--oe-text-primary)}.sx-r.on{background:var(--oe-surface);border-bottom-color:transparent}
.sx-r .h{display:flex;align-items:baseline;gap:8px;justify-content:space-between}.sx-r .h b{font-size:14px;font-weight:600;line-height:1.35;min-width:0}.sx-r .v{display:block;font-size:13px;color:var(--oe-text-secondary);margin-top:2px}.sx-r .v b{color:var(--oe-text-primary);font-weight:700}.sx-r em{font-style:normal;font-weight:700}.sx-r small{display:block;font-size:11.5px;color:var(--oe-text-tertiary);margin-top:5px;line-height:1.4}
.sx-b{display:block;position:relative;height:14px;margin-top:8px}.sx-b::before{content:"";position:absolute;left:0;right:0;top:6px;height:2px;border-radius:1px;background:var(--ep-g);opacity:.7}.sx-b .t{position:absolute;top:2px;height:10px;border-radius:3px;background:var(--ep-g);opacity:.5}.sx-b .c{position:absolute;left:50%;top:0;width:1.5px;height:14px;margin-left:-.75px;background:var(--oe-text-secondary)}
.sx-b .y{position:absolute;top:3px;width:2px;height:8px;margin-left:-1px;border-radius:1px;background:var(--oe-text-tertiary)}.sx-b .d{position:absolute;top:1px;width:12px;height:12px;margin-left:-6px;border-radius:50%;background:#7b8696;box-shadow:0 0 0 2px var(--oe-bg)}.sx-r.on .sx-b .d{box-shadow:0 0 0 2px var(--oe-surface)}.sx-b .d.up{background:var(--up)}.sx-b .d.dn{background:var(--down)}
.sx-b.na{height:auto;font-size:12px;color:var(--oe-text-tertiary);line-height:1.45}.sx-b.na::before{display:none}.sx-cap{font-size:11.5px;color:var(--oe-text-tertiary);line-height:1.5;margin:8px 0 0}
.sx-lk{display:flex;flex-wrap:wrap;align-items:center;gap:6px;font-size:12.5px;color:var(--oe-text-secondary);margin:14px 0 0}.sx-lk span{background:var(--oe-surface);border-radius:999px;padding:3px 10px;color:var(--oe-text-primary);font-weight:600}.sx-lk small{font-size:11.5px;color:var(--oe-text-tertiary)}
.sx-g{display:block;width:100%;max-width:560px;height:auto}.sx-g .gr{stroke:var(--oe-divider);stroke-width:1}.sx-g .ax{font-size:9.5px;fill:var(--oe-text-tertiary)}.sx-g .bd{fill:var(--ep-g);opacity:.45}.sx-g .mn{fill:none;stroke:var(--oe-text-tertiary);stroke-width:1.2;stroke-dasharray:3 3}.sx-g .ln{fill:none;stroke:var(--ep-n);stroke-width:2;stroke-linejoin:round;stroke-linecap:round}.sx-g .dt{fill:var(--ep-n);stroke:var(--oe-bg);stroke-width:1.2}.sx-g .vl{font-size:10px;font-weight:700;fill:var(--oe-text-primary)}
.sx-tw{overflow-x:auto;-webkit-overflow-scrolling:touch}.sx-t{border-collapse:collapse;width:100%;font-size:12.5px}.sx-t th,.sx-t td{padding:8px 6px;border-bottom:1px solid var(--oe-divider);text-align:right;white-space:nowrap;font-variant-numeric:tabular-nums}.sx-t th{font-weight:600;color:var(--oe-text-secondary)}.sx-t tbody th,.sx-t td.l{text-align:left;color:var(--oe-text-primary)}.sx-t thead th:first-child{text-align:left}.sx-t thead th:nth-child(2):not(:last-child){text-align:right}.sx-t .x{color:var(--oe-text-tertiary)}
.sx-lg{color:var(--oe-text-secondary)}.sx-lg span{color:var(--oe-text-secondary)}.sx-sc{display:flex;justify-content:space-between;font-size:11px;margin:0 10px 6px}.sx-sc i{font-style:normal}
.sx-3{display:grid;grid-template-columns:minmax(0,1fr);gap:8px 32px;align-items:start}.sx-3>div{min-width:0}
@media(min-width:960px){.sx-3{grid-template-columns:minmax(0,1fr) minmax(0,1fr)}}
.sx-mo{display:block;margin-top:22px}
.oe{--sw-c:#c2410c;--sw-cb:#fdeee7;--sw-p:#1f7a54;--sw-pd:#22a06b}html[data-theme="dark"] .oe{--sw-c:#f39b86;--sw-cb:#3a2620;--sw-p:#7fd6ad;--sw-pd:#4cc38a}
.sx-d.in,.sx-b .d.in{background:var(--sw-pd)}.sx-d.up,.sx-d.dn,.sx-b .d.up,.sx-b .d.dn{background:var(--sw-c)}.sx-m .pt.in{fill:var(--sw-pd)}.sx-m .pt.up,.sx-m .pt.dn{fill:var(--sw-c)}
.sx-chip.in{color:var(--sw-p)}.sx-chip.up,.sx-chip.dn,.sx-r em.up,.sx-r em.dn,.sx-m tspan.up,.sx-m tspan.dn{color:var(--sw-c);fill:var(--sw-c)}
.sw-st>div:nth-child(1) span{color:var(--sw-p)}.sw-st>div:nth-child(2) span,.sw-st>div:nth-child(3) span{color:var(--sw-c)}.sw-st b{font-size:22px}.sw-st span{white-space:nowrap}@media(max-width:380px){.sw-st span{font-size:10.5px;letter-spacing:-.03em}}
.sw-hl{background:var(--oe-surface);border-radius:14px;padding:14px 16px;margin:4px 0 10px;border-left:4px solid var(--sw-pd)}.sw-hl b{display:block;font-size:16px;font-weight:700;color:var(--oe-text-primary);line-height:1.4}.sw-hl span{display:block;font-size:13px;color:var(--oe-text-secondary);margin-top:3px;line-height:1.5}
.sw-hl.al{background:var(--sw-cb);border-left-color:var(--sw-c)}.sw-hl.al b{color:var(--sw-c)}.sw-hl.na{border-left:4px dashed var(--oe-text-tertiary)}
.sw-mt{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:6px 14px;margin:0 0 10px}@media(min-width:640px){.sw-mt{grid-template-columns:repeat(4,minmax(0,1fr))}}.sw-mt div{min-width:0}.sw-mt dt{font-size:11.5px;color:var(--oe-text-tertiary)}.sw-mt dd{margin:1px 0 0;font-size:14px;font-weight:650;color:var(--oe-text-primary)}
.sw-cs{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px;margin-top:10px}@media(min-width:640px){.sw-cs{grid-template-columns:repeat(4,minmax(0,1fr))}}
.sw-c{font:inherit;text-align:left;background:var(--oe-surface);border:1.5px solid transparent;border-radius:14px;padding:12px;cursor:pointer;color:var(--oe-text-primary);min-width:0;display:flex;flex-direction:column;gap:0}
.sw-c.on{border-color:var(--ep-n);background:var(--oe-bg)}.sw-c.al{border-color:var(--sw-c)}.sw-c.na{border:1.5px dashed var(--oe-text-tertiary)}
.sw-c .h{display:flex;flex-wrap:wrap;align-items:baseline;justify-content:space-between;gap:2px 6px}.sw-c .h b{font-size:15px;font-weight:650}
.sw-c .v{display:flex;align-items:baseline;gap:6px;margin-top:8px;flex-wrap:wrap}.sw-c .v b{font-size:22px;font-weight:700;letter-spacing:-.02em;line-height:1.1}.sw-c .v b.x{color:var(--oe-text-tertiary)}.sw-c .v small{font-size:11.5px;color:var(--oe-text-secondary)}
.sw-g{display:block;position:relative;height:16px;margin-top:10px}.sw-g::before{content:"";position:absolute;left:0;right:0;top:7px;height:2px;border-radius:1px;background:var(--ep-g);opacity:.7}
.sw-g .t{position:absolute;top:2px;height:12px;border-radius:3px;background:var(--ep-g);opacity:.55}.sw-g .c{position:absolute;left:50%;top:0;width:1.5px;height:16px;margin-left:-.75px;background:var(--oe-text-secondary)}
.sw-g .z{position:absolute;top:5px;width:6px;height:6px;margin-left:-3px;border-radius:50%;background:var(--sw-pd);opacity:.75}.sw-g .z.up,.sw-g .z.dn{background:var(--sw-c);opacity:1;top:3px;width:10px;height:10px;margin-left:-5px;box-shadow:0 0 0 2px var(--oe-surface)}
.sw-g .m{position:absolute;top:0;width:3px;height:16px;margin-left:-1.5px;border-radius:1.5px;background:var(--oe-text-primary)}
.sw-g.na{height:auto;font-size:12px;color:var(--oe-text-tertiary);line-height:1.45}.sw-g.na::before{display:none}
.sw-ax{display:flex;justify-content:space-between;font-size:10px;color:var(--oe-text-tertiary);margin-top:2px}.sw-ax i{font-style:normal}
.sw-c .r{display:block;font-size:11.5px;color:var(--oe-text-secondary);margin-top:8px}.sw-c .r b{font-weight:500;white-space:nowrap}.sw-c .s{display:block;font-size:12.5px;line-height:1.45;margin-top:4px;color:var(--oe-text-primary)}.sw-c .go{display:block;font-size:11.5px;font-weight:600;color:var(--ep-n);margin-top:auto;padding-top:8px}
.oe .sw-nt{margin:8px 0 0}
.sw-al{border:1.5px solid var(--sw-c);border-radius:14px;padding:14px 16px;margin-top:12px}.sw-al h5{margin:0 0 6px;font-size:15px;font-weight:700;color:var(--oe-text-primary)}.sw-al h5 small{font-size:11.5px;font-weight:500;color:var(--oe-text-secondary);margin-left:4px}
.sw-dl{margin:0;padding:8px 0;border-top:1px solid var(--oe-divider)}.sw-dl>div{display:grid;grid-template-columns:104px minmax(0,1fr);gap:2px 10px;padding:4px 0}@media(max-width:420px){.sw-dl>div{grid-template-columns:1fr}}
.sw-dl dt{font-size:12.5px;font-weight:650;color:var(--oe-text-secondary)}.sw-dl dd{margin:0;font-size:13.5px;line-height:1.55;color:var(--oe-text-primary)}.sw-dl dd em{font-style:normal;font-weight:700;color:var(--sw-c)}.sw-dl dd small{display:block;font-size:11.5px;color:var(--oe-text-tertiary);margin-top:2px}
.sw-x{display:flex;flex-wrap:wrap;gap:6px}.sw-x i{font-style:normal;font-size:12px;background:var(--oe-surface);border-radius:8px;padding:5px 8px;color:var(--oe-text-secondary)}.sw-x i b{color:var(--oe-text-primary);font-weight:650}.sw-x i.no{background:none;border:1px dashed var(--oe-text-tertiary)}.sw-x i.no b{color:var(--oe-text-tertiary);font-weight:500}.sw-x i small{display:inline;font-size:10.5px;margin:0}
.sw-dt{margin-top:18px;padding-top:4px;border-top:1px solid var(--oe-divider)}
.ep-b1{background:var(--oe-surface);border-radius:14px;padding:12px 14px;margin:0 0 16px}.ep-b1 p{margin:0;font-size:13.5px;line-height:1.6;color:var(--oe-text-primary);text-wrap:pretty}.ep-b1 p+p{margin-top:6px}
.ep-b1.g>div{display:grid;grid-template-columns:auto minmax(0,1fr);gap:0 10px;align-items:baseline}.ep-b1.g>div+div{margin-top:8px}.ep-b1.g>div>b{font-size:12.5px;font-weight:700;white-space:nowrap}.ep-b1.g .u>b{color:var(--sw-p)}.ep-b1.g .d>b{color:var(--sw-c)}
.ep-b1.g p{font-weight:650}.ep-b1.g p i{font-style:normal;font-weight:500;color:var(--oe-text-secondary);font-variant-numeric:tabular-nums}.ep-b1.g p small{margin-top:1px;font-weight:400;color:var(--oe-text-secondary)}
.ep-b1 small{display:block;font-size:11.5px;color:var(--oe-text-tertiary);margin-top:6px;line-height:1.45}
.sw-ob{margin:0 0 12px;padding:11px 13px;border:1px dashed var(--oe-text-tertiary);border-radius:12px;background:var(--oe-bg)}.sw-obt{display:flex;flex-wrap:wrap;gap:6px;margin:0 0 6px}.sw-obb{display:inline-flex;align-items:center;gap:4px;padding:1px 9px;border:1px solid var(--oe-text-primary);border-radius:999px;font-size:11.5px;font-weight:700;color:var(--oe-text-primary)}.sw-obb svg{width:12px;height:12px;fill:none;stroke:currentColor;stroke-width:1.5}.sw-obb.pro{border-color:var(--oe-divider);color:var(--oe-text-secondary)}.oe .sw-obs{margin:0;font-size:13px;color:var(--oe-text-primary)}.sw-obk{margin:8px 0 0;display:grid;gap:5px}.sw-obk div{display:grid;grid-template-columns:112px minmax(0,1fr);gap:8px;font-size:12px}.sw-obk dt{font-weight:700;color:var(--oe-text-primary)}.sw-obk dd{margin:0;color:var(--oe-text-secondary)}@media(max-width:420px){.sw-obk div{grid-template-columns:minmax(0,1fr);gap:1px}}
.ep-sav{position:relative;aspect-ratio:4/3;max-width:520px;background:#000;border-radius:12px;overflow:hidden;isolation:isolate}.ep-sav img{position:absolute;inset:0;width:100%;height:100%;display:block}
.ep-sav .a,.ep-sav .b{position:absolute;inset:0;isolation:isolate}.ep-sav.chg .a::after,.ep-sav.chg .b::after{content:"";position:absolute;inset:0;mix-blend-mode:multiply}.ep-sav.chg .a::after{background:#0ff}.ep-sav.chg .b::after{background:#f00}.ep-sav.chg .b{mix-blend-mode:screen}
.ep-sav .m{position:absolute;inset:0;display:grid;place-content:center;justify-items:center;gap:6px;margin:0;padding:16px;text-align:center;font-size:13px;color:#cbd5e1}.ep-sav .m .ec-link{color:#fff}
.ep-sac{display:flex;flex-wrap:wrap;gap:2px 8px;font-size:12px;color:var(--oe-text-secondary);margin:8px 0 0}.ep-sac+.ep-sac{margin-top:2px}.ep-sac+.oe-t{margin-top:8px}.ep-sac b{font-weight:600;color:var(--oe-text-primary)}.ep-sak{margin:8px 0 0}.ep-sak i{border:1px solid var(--oe-divider)}.ep-sak i.r{background:#f00}.ep-sak i.c{background:#0ff}.ep-sak i.w{background:#bbb}
.ep-nu>.ep-h:first-child{margin-top:4px}.ep-nu+.oe-t{margin-top:30px;padding-top:18px;border-top:1px solid var(--oe-divider)}
.ep-nug{display:grid;grid-template-columns:repeat(auto-fill,minmax(18px,1fr));gap:5px 0;max-width:420px;margin:12px 0 8px}.ep-nug svg{display:block;width:14px;height:14px;margin:auto}.ep-nuk svg{flex:none;width:12px;height:12px}
.ep-nu svg.on{fill:var(--ep-n)}.ep-nu svg.lo{fill:url(#ep-nuh);stroke:var(--ep-n);stroke-width:1}.ep-nu svg.off{fill:none;stroke:var(--oe-text-tertiary);stroke-width:1.2}
.ep-nuk{display:flex;flex-wrap:wrap;gap:4px 14px;font-size:12px;color:var(--oe-text-secondary);margin:0}.ep-nuk span{display:inline-flex;align-items:center;gap:5px}.ep-nuk b{color:var(--oe-text-primary);font-weight:650}
.ep-nuv{display:grid;grid-template-columns:repeat(3,1fr);gap:8px;max-width:520px;margin:14px 0 4px}.ep-nuv>div{min-width:0;background:var(--oe-surface);border-radius:12px;padding:10px 12px}.ep-nuv span{display:block;font-size:12px;color:var(--oe-text-secondary)}.ep-nuv b{display:block;font-size:20px;font-weight:700;line-height:1.3}.ep-nuv small{display:block;font-size:11px;line-height:1.4;color:var(--oe-text-secondary)}
.ep-nul{font-size:12px;line-height:1.55;color:var(--oe-text-secondary);margin:8px 0 0}.ep-nul b{font-weight:600;color:var(--oe-text-primary);margin-right:2px}
.ep-nus{max-width:520px}.ep-nus>div{display:grid;grid-template-columns:78px 1fr 48px;align-items:center;gap:0 8px;padding:5px 0}.ep-nus .l{font-size:13px;font-weight:600;line-height:1.3}.ep-nus .l small{display:block;font-size:11px;font-weight:400;color:var(--oe-text-secondary)}
.ep-nus .k{position:relative;height:14px}.ep-nus .k i{position:absolute;left:0;top:2px;height:10px;border-radius:0 4px 4px 0;background:var(--ep-g)}.ep-nus .k u{position:absolute;top:-2px;width:3px;height:18px;margin-left:-1.5px;border-radius:2px;background:var(--ep-n);box-shadow:0 0 0 2px var(--oe-bg)}
.ep-nus .v{font-size:13px;font-weight:650;text-align:right}.ep-nus em{grid-column:2/4;font-style:normal;font-size:11px;font-weight:650;line-height:1.5}.ep-k i.nl{height:2px;border-radius:1px}
.ep-nuc{display:block;width:100%;max-width:440px;height:auto;margin-top:4px}.ep-nuc text{font-size:11px;fill:var(--oe-text-secondary)}.ep-nuc text.e{fill:var(--oe-text-primary);font-weight:650;paint-order:stroke;stroke:var(--oe-bg);stroke-width:3px}.ep-nuc line{stroke:var(--oe-divider)}.ep-nuc .b{fill:var(--ep-g);opacity:.55}
.ep-nuc polyline{fill:none;stroke-linejoin:round;stroke-linecap:round}.ep-nuc .a{stroke:var(--oe-text-tertiary);stroke-width:1.5}.ep-nuc .n{stroke:var(--ep-n);stroke-width:2}.ep-nuc circle{fill:var(--ep-n);stroke:var(--oe-bg);stroke-width:2}
.oe .oe-t .ec-btn{display:inline;border:0;background:none;padding:0;min-height:0;font:inherit;color:var(--ep-n);font-weight:600}
@media(max-width:600px){.oe .ep-body .ec-sub>summary{display:grid;grid-template-columns:1fr auto;gap:0 10px}.oe .ep-body .ec-sub>summary>b,.oe .ep-body .ec-sub>summary>.sub{grid-column:1}.oe .ep-body .ec-sub>summary::after{grid-column:2;grid-row:1/span 2}}
@media(min-width:760px){.ep-o{grid-template-columns:repeat(4,1fr)}}@media(max-width:759px){.ep-o button:last-child:nth-child(odd){grid-column:1/-1}}
/* 펼친 순간 한 번만 — 비교 기준 길이에서 지금 길이로 바뀌는 변화를 보여 준다(장식용 움직임 없음) */
@media(prefers-reduced-motion:no-preference){.ep-body.go .ep-b i+i{animation:ep-b .8s ease-out both}.ep-body.go .ep-d i{animation:ep-d .8s ease-out both}}
@keyframes ep-b{from{width:var(--b)}}@keyframes ep-d{from{width:0}}
.oe-k{display:flex;justify-content:space-between;gap:12px;font-size:13px;color:var(--oe-text-secondary)}
.oe-fq::after{content:"";position:absolute;inset:-11px -6px}.oe-fq{position:relative;display:inline-block;margin:0 0 0 4px;padding:2px 9px;border:1px solid var(--oe-divider);border-radius:999px;background:none;color:var(--oe-text-secondary);font:inherit;font-size:12px;line-height:1.5;cursor:pointer;vertical-align:1px}.oe-fq:hover{border-color:currentColor}.oe-rg{display:inline-flex;align-items:center;gap:6px;font-size:12px}.oe-rg .ec-term{text-decoration:none}
.oe-rg::before{content:"";width:6px;height:6px;border-radius:50%;background:var(--oe-neutral)}.oe-rg.p::before{background:var(--oe-positive)}.oe-rg.c::before{background:var(--oe-caution)}
.oe-brief{container-type:inline-size}.oe-hl span{display:inline-block}
.oe-hl{font-size:clamp(22px,7.1cqi,26px);font-weight:700;line-height:1.35;margin:8px 0 10px;letter-spacing:-.03em}
.oe-p{color:var(--oe-text-secondary);max-width:60ch}
.oe-obs{display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-top:16px}
.oe-ob{background:var(--oe-surface);border-radius:12px;padding:12px;min-width:0}
.oe-ob .h{display:block;font-size:12px;font-weight:600;margin-bottom:4px}.oe-ob.p .h{color:var(--oe-positive)}.oe-ob.c .h{color:var(--oe-caution)}
.oe-ob b{display:block;font-size:14px;font-weight:600;line-height:1.5}.oe-ob b.none{font-weight:400;color:var(--oe-text-secondary)}
.oe-ob small{display:block;font-size:12px;line-height:1.5;color:var(--oe-text-secondary);margin-top:4px}
.oe-h{font-size:19px;font-weight:650;line-height:1.4;margin:0 0 14px}.oe-h small{display:block;font-size:12px;font-weight:400;color:var(--oe-text-secondary);margin-top:2px}
.oe-g{display:grid;grid-template-columns:1fr 1fr;gap:22px 20px}
.oe-c{min-width:0;display:flex;flex-direction:column}
.oe-c .k{font-size:13px;color:var(--oe-text-secondary)}.oe-c .kh{display:flex;flex-wrap:wrap;align-items:baseline;justify-content:space-between;gap:0 6px}.oe .dt{font-style:normal;font-size:12px;color:var(--oe-text-tertiary);white-space:nowrap}.oe .dt.q{font-weight:600;color:var(--oe-text-secondary)}
.oe-c .v{font-size:30px;font-weight:700;line-height:1.3;min-height:40px;display:flex;align-items:baseline;gap:5px}
.oe-c .v small{font-size:13px;font-weight:400;color:var(--oe-text-tertiary)}.oe-c .v .w{font-size:22px;font-weight:650;line-height:40px}
.oe-bw{position:relative;margin:6px 0 4px;height:8px}
.oe-bw u{position:absolute;inset:2px 0;border-radius:2px;background:#888;opacity:.15}
.oe-bw i{position:absolute;top:2px;left:0;height:4px;border-radius:2px;background:var(--oe-neutral)}
.oe-bw i.d{top:0;width:8px;height:8px;border-radius:50%;margin-left:-4px}
.oe-bw i.p{background:var(--oe-positive)}.oe-bw i.c{background:var(--oe-caution)}
.oe-sp{display:flex;gap:2px;height:8px;align-items:center}.oe-sp i{position:static;height:4px}
.oe-c .s{font-size:12px;line-height:1.5;color:var(--oe-text-secondary);margin-top:auto;padding-top:2px}
.oe-c .s span{display:inline-block}.oe-c .s b{font-weight:600;color:var(--oe-text-secondary);margin-right:2px}.oe-c .s b small{font-size:11px;font-weight:400;white-space:nowrap}.oe-c .oe-bw+.s{margin-top:0}.oe-c .s b.p{color:var(--oe-positive)}.oe-c .s b.c{color:var(--oe-caution)}
.oe-env{font-size:13px;margin-top:18px!important;color:var(--oe-text-primary)}.oe-env span:first-child{color:var(--oe-text-secondary);margin-right:6px}.oe-env b{font-weight:600}
/* 접이식 줄 */
.oe .ec-sub,.oe .ec-acc{border:0;border-radius:0;background:none;box-shadow:none;margin:0}
.oe .ec-sub>summary,.oe .ec-acc>summary,.oe-m>summary{list-style:none;cursor:pointer;display:flex;align-items:center;gap:10px;min-height:48px;padding:10px 0;font-size:14px;line-height:1.45}
.oe summary::-webkit-details-marker{display:none}
.oe .ec-sub>summary::after,.oe .ec-acc>summary::after,.oe-m>summary::after{content:"";flex:none;width:7px;height:7px;margin:-3px 4px 0 auto;border:solid var(--oe-text-tertiary);border-width:0 1.75px 1.75px 0;transform:rotate(45deg);transition:transform .15s}
.oe details[open]>summary::after{transform:rotate(-135deg);margin-top:4px}
.oe .ec-sub>summary b,.oe .ec-acc>summary b{font-weight:600;flex:none;max-width:100%}
.oe .ec-sub>summary .sub,.oe .ec-acc>summary .sub{font-size:12px;color:var(--oe-text-secondary);margin:0;min-width:0}
.oe-s>.ec-sub,.oe-h2 .ec-sub{border-top:1px solid var(--oe-divider)}.oe-s>.ec-sub{margin-top:18px}
.oe-brief>.ec-sub>summary,.oe-health>.ec-sub>summary,.oe-h2 .ec-sub>summary{min-height:44px}
.oe .ec-sbody{padding:2px 0 14px}
.oe .ec-acc{border-top:1px solid var(--oe-divider)}.oe .ec-acc>summary .ec-ic{display:none}
.oe .ec-body{padding:2px 0 16px}.oe .ec-body>.ec-modebar{display:none}
.oe-m .ec-acc .ec-body{padding-bottom:20px}
.ep-up{display:flex;flex-wrap:wrap;align-items:center;gap:2px 10px;width:100%;min-height:48px;padding:10px 0;border:0;border-top:1px solid var(--oe-divider);background:none;color:inherit;font:inherit;letter-spacing:inherit;text-align:left;cursor:pointer}.ep-up b{font-weight:600}.ep-up span{font-size:12px;color:var(--ep-n)}
.oe-bk p{margin:0 0 8px;color:var(--oe-text-primary)}.oe-h4{font-size:13px;font-weight:600;margin:16px 0 6px;color:var(--oe-text-secondary)}.oe-bk>.oe-h4:first-child{margin-top:4px}
.oe-t{font-size:12px;line-height:1.6;color:var(--oe-text-secondary)!important}
.oe-n2{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,230px),1fr));gap:4px 24px;margin-bottom:8px}
.oe-ng h4{font-size:12px;font-weight:400;color:var(--oe-text-secondary);margin:4px 0 0}.oe-ng ol{list-style:none;margin:0;padding:0}
.oe-ng li{display:flex;align-items:center;gap:8px;min-height:44px}.oe-ng li i{font-style:normal;color:var(--oe-text-tertiary);width:12px;flex:none}.oe-ng li a{flex:1;min-width:0;color:inherit;text-decoration:none;font-weight:500;padding:10px 0}.oe-ng li a:hover{text-decoration:underline}.oe-ng li span{font-size:12px;color:var(--oe-text-secondary);white-space:nowrap}
.oe-dl{display:grid;grid-template-columns:7em minmax(0,1fr);gap:12px;margin:0;font-size:13px;line-height:1.6}.oe-dl dt{color:var(--oe-text-secondary)}.oe-dl dd{margin:0}.oe-chs{display:inline-flex;flex-wrap:wrap;gap:0 10px}
/* 핵심 순위 */
.oe-cards{display:grid;grid-template-columns:minmax(0,1fr);gap:0}
.oe-card{min-width:0;padding:20px 0;border-top:1px solid var(--oe-divider);display:flex;flex-direction:column}.oe-cards>.oe-card:first-child{border-top:0;padding-top:2px}
.oe-ct{display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap}.oe .ec-link{text-align:left}.oe-ct h4{font-size:16px;font-weight:650;margin:0;line-height:1.4}
.oe-b{flex:none;font-size:12px;color:var(--oe-text-secondary);border:1px dashed var(--oe-text-tertiary);border-radius:6px;padding:1px 7px;white-space:nowrap}.oe-b.ok{border:1px solid transparent;background:var(--oe-rank-top);color:var(--oe-rank-text);font-weight:600}
.oe-ct .ec-term,.oe-gh .ec-term{position:relative;font-weight:inherit;text-align:left;text-underline-offset:4px}.oe-ct .ec-term::after,.oe-gh .ec-term::after{content:"";position:absolute;inset:-11px -6px}
.oe-card>.ec-sub{margin-top:6px}.oe .oe-card>.ec-sub>summary{min-height:44px;padding:6px 0;font-size:13px;color:var(--oe-text-secondary)}.oe .oe-card>.ec-sub>summary b{font-weight:500}.oe-th{list-style:none;margin:0 0 6px;padding:0;color:var(--oe-text-secondary)}.oe-th li{display:flex;justify-content:space-between;gap:10px}
.oe-mini{margin-top:26px}.oe-mini>.oe-m,.oe-ms+.oe-mini>.oe-m{border-top:1px solid var(--oe-divider)}.oe-mini>.oe-m>summary{min-height:44px;padding:6px 0}.oe-mini>.oe-m>summary svg,.oe-mini>.oe-m>summary small{display:none}.oe-mini>.oe-m>summary b{font-size:12.5px;font-weight:500;color:var(--oe-text-secondary)}.oe .oe-meta{font-size:12px;color:var(--oe-text-secondary);margin:4px 0 6px}.oe-ab{color:var(--oe-text-primary)}.oe-ab.on{color:var(--oe-positive);font-weight:600}
.oe-l{list-style:none;margin:0;padding:0}
.oe-l li{display:grid;grid-template-columns:22px minmax(0,1fr) auto;gap:0 4px;align-items:baseline;padding:8px 0}
.oe-l .r{font-size:14px;font-weight:600;color:var(--oe-text-secondary)}.oe-l .n{font-size:14px}.oe-l .nm{font-weight:600}
.oe-l .y{grid-column:2/-1;font-size:12px;line-height:1.5;color:var(--oe-text-secondary)}.oe-l .y i{font-style:normal}.oe-l .tk{margin-right:7px;color:var(--oe-text-primary)}
.oe-i{position:relative;border:0;background:none;color:var(--oe-text-tertiary);font-size:13px;line-height:1;padding:2px 5px;cursor:pointer}.oe-i::before{content:"";position:absolute;inset:-13px -10px}
.oe-pk{font-size:12px;font-weight:600;color:var(--oe-positive);margin-left:2px;white-space:nowrap}
.oe-ch{font-size:12px;color:var(--oe-text-secondary);white-space:nowrap}.oe-ch b{font-weight:600}.oe-ch b.up{color:var(--up)}.oe-ch b.down{color:var(--down)}
.oe-more{display:block;width:100%;min-height:44px;border:0;background:var(--oe-surface);color:var(--oe-text-secondary);border-radius:10px;font-size:13px;font-weight:500;cursor:pointer;margin-top:8px}
.oe-val{margin-top:auto;padding-top:14px;font-size:12px;line-height:1.6}.oe-val p{margin-bottom:4px}
.oe-v3{display:grid;grid-template-columns:1fr 1fr 1.35fr;gap:8px;margin:2px 0 8px}.oe-v3 dt{font-size:12px;color:var(--oe-text-secondary)}.oe-v3 dd{margin:0;font-size:16px;font-weight:600;line-height:1.4}.oe-v3 small{font-size:12px;font-weight:400;color:var(--oe-text-secondary);margin-left:5px}
.oe .oe-use{font-size:12px;color:var(--oe-text-secondary);margin-top:2px}.oe .ec-link{font-size:12px;font-weight:600;color:var(--oe-text-primary);text-decoration:underline;text-decoration-color:var(--oe-text-tertiary);text-underline-offset:3px;padding:13px 0;margin:-13px 0;position:relative}
.oe .oe-gh{font-size:13px;color:var(--oe-text-secondary);margin:18px 0 10px}.oe-gh:first-of-type{margin-top:0}.oe-gh b{color:var(--oe-text-primary);font-weight:600;margin-right:4px}
/* 순위표 */
.oe-hb{display:flex;align-items:center;justify-content:space-between;margin-bottom:8px}
.oe-sc{overflow-x:auto;max-width:100%}
.oe-ht{border-collapse:separate;border-spacing:3px;width:100%;font-size:13px;font-weight:500;table-layout:fixed}
.oe-ht th{font-weight:400;padding:0}.oe-ht thead th button{all:unset;box-sizing:border-box;display:block;width:100%;text-align:center;font-size:12px;color:var(--oe-text-secondary);padding:13px 0;cursor:pointer}
.oe-ht thead th button.on{color:var(--oe-text-primary);font-weight:600}.oe-ht thead th button.on::after{content:"▾";font-size:10px;margin-left:2px}
.oe-ht .l{width:36%;text-align:left}.oe-ht thead .l button{text-align:left}
.oe-ht tbody .l{display:table-cell;font-weight:500;padding-right:4px;line-height:1.35}.oe-ht tbody .l{position:relative;padding-left:20px}.oe-ht tbody .l>i{position:absolute;left:0;font-style:normal;font-size:12px;color:var(--oe-text-tertiary)}
.oe-ht td{height:42px;text-align:center;border-radius:6px;color:var(--oe-text-secondary);background:var(--oe-rank-default);padding:0 2px}
.oe-ht td.t{background:var(--oe-rank-top);color:var(--oe-rank-text)}.oe-ht td.g{background:var(--oe-rank-good);color:var(--oe-rank-text)}.oe-ht td.z{background:none;color:var(--oe-text-tertiary)}.oe-ht td.q{font-weight:700}
.oe-ht td i{font-style:normal;font-weight:400;font-size:10px;margin-left:3px;opacity:.85}.oe-ht td small{font-size:10px;font-weight:400}
.oe-nm{all:unset;cursor:pointer;position:relative}.oe-nm::before{content:"";position:absolute;inset:-13px -8px -13px -20px}.oe-nm:hover{text-decoration:underline}.oe-nm:focus-visible{outline:2px solid var(--oe-positive)}
.oe .oe-lg{display:flex;flex-wrap:wrap;gap:6px;font-size:12px;margin:12px 0 6px}.oe-lg span{border-radius:4px;padding:1px 8px;color:var(--oe-rank-text)}.oe-lg .t{background:var(--oe-rank-top)}.oe-lg .g{background:var(--oe-rank-good)}.oe-lg .o{background:var(--oe-rank-default);color:var(--oe-text-secondary)}.oe-lg .z{color:var(--oe-text-secondary);padding:1px 0}
.oe-h2 .oe-t{margin-bottom:10px}
.oe-mv{list-style:none;margin:0 0 6px;padding:0}.oe-mv li{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:0 10px;align-items:baseline;padding:8px 0 4px}.oe-mv li b{font-weight:600}.oe-mv .ec-link{justify-self:start;grid-column:1/-1;color:var(--oe-text-secondary);font-weight:400;margin:-8px 0;padding:13px 0}
/* 상세 */
.oe-m{border-top:1px solid var(--oe-divider)}.oe-m>summary{min-height:64px;gap:12px}
.oe-m>summary svg{flex:none;width:20px;height:20px;fill:none;stroke:var(--oe-text-secondary);stroke-width:1.6;stroke-linecap:round;stroke-linejoin:round}
.oe-m>summary b{display:block;font-size:15px;font-weight:600}.oe-m>summary small{display:block;font-size:12px;color:var(--oe-text-secondary)}.oe-m>summary em{font-style:normal;font-size:12px;color:var(--oe-caution);margin-left:auto;white-space:nowrap}.oe-m>summary em+*{margin-left:0}
.oe-m>summary:has(em)::after{margin-left:0}
.oe-det .oe-m:first-child{border-top:0}.oe-core>.oe-m{margin-top:8px}
.oe-ft{margin-top:26px;padding-top:16px;border-top:1px solid var(--oe-divider);font-size:11px;line-height:1.6;color:var(--oe-text-tertiary)}.oe-ft p{margin-bottom:6px}.oe-ft .a{font-size:12px;color:var(--oe-text-secondary)}
/* 안쪽 기존 상자들의 테두리·그림자를 덜어 카드 속 카드를 없앤다 */
.oe :is(.ec-brief,.ez-now,.ec-card,.ec-kvg>div,.ec-mc,.lq-hero,.ec-meta,.ec-fresh){border:0;background:var(--oe-surface);border-radius:12px;box-shadow:none}
.oe :is(.ec-brief,.ez-now,.ec-card,.lq-hero){padding:12px}
.oe .ec-sub .ec-sub,.oe .ec-acc .ec-sub{border-top:1px solid var(--oe-divider)}
@media (min-width:600px){
 .oe{padding:28px 28px 24px}.oe-hd .oe-seg{max-width:260px}
 .oe-top{display:grid;grid-template-columns:minmax(0,1.15fr) minmax(0,1fr);gap:0 36px}.oe-top>.oe-s{border-top:0;margin-top:0}
 .oe-cards{grid-template-columns:repeat(2,minmax(0,1fr));gap:0 36px}.oe-cards>.oe-card:nth-child(2){border-top:0;padding-top:2px}.oe-cards>.oe-card:only-child,.oe-cards.tri>.oe-card:last-child{grid-column:1/-1}
 .oe-ht .l{width:32%}
}
@media (min-width:1024px){
 .oe{padding:32px 32px 28px}
 .oe-top{grid-template-columns:minmax(0,2fr) minmax(0,1.25fr);gap:0 56px}
 .oe-cards.tri{grid-template-columns:repeat(3,minmax(0,1fr));gap:0 30px}.oe-cards.tri>.oe-card,.oe-cards.tri>.oe-card:last-child{grid-column:auto;border-top:0;padding-top:2px}
 .oe-h2{display:grid;grid-template-columns:minmax(0,2fr) minmax(0,1fr);gap:0 44px}.oe-h2 .oe-lg{margin-top:46px}
 .oe-ms{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:0 28px}.oe-m{border-top:0}.oe-core>.oe-m{border-top:1px solid var(--oe-divider)}.oe-ms>.oe-m[open]{grid-column:1/-1;border-top:1px solid var(--oe-divider)}
}
@media (max-width:599px){.oe{margin:0 -14px;border-radius:0}.oe-hl{font-size:clamp(21px,6.6cqi,24px)}.oe-ht td i{display:block;margin:-3px 0 0;line-height:1.1}.oe-ht .l{width:35%}}
/* ── 결과 교차 비교·테마별 투자 시각·머리글 ── */
.oe{--xq0:#3f78d1;--xq1:#22a06b;--xq2:#8a63d2;--xq3:#e5533d;--xq0t:#2f63b8;--xq1t:#177a50;--xq2t:#7048bd;--xq3t:#c8412c;--xq-node:#f3f5f7}
html[data-theme="dark"] .oe{--xq0t:#7fabee;--xq1t:#5cc796;--xq2t:#b59bee;--xq3t:#f5907c;--xq-node:#232c3a}
.xq-q{font-size:23px;font-weight:700;line-height:1.45;letter-spacing:-.03em;margin:4px 0 10px!important}.xq-q span{display:inline-block}
.xq-c{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:8px;margin:22px 0 0;padding-bottom:22px;border-bottom:1px solid var(--oe-divider)}
.xq-c{align-items:end}.xq-c dt{font-size:13px;color:var(--oe-text-secondary)}.xq-c dd{margin:6px 0 0;font-size:25px;font-weight:700;line-height:1.25}.xq-c dd small{display:block;font-size:12px;font-weight:400;color:var(--oe-text-secondary);letter-spacing:0}.xq-c dd.w{color:var(--xq3t)}
.xq-g{display:grid;grid-template-columns:minmax(0,1fr)}
.xq-bar{display:flex;justify-content:space-between;align-items:center;gap:12px;margin:16px 0 12px}
.xq-seg{display:flex;gap:2px}.oe .xq-seg .ec-btn{border:0;background:none;border-radius:22px;min-height:44px;padding:0 18px;font-size:14px;font-weight:500;color:var(--oe-text-secondary)}.oe .xq-seg .ec-btn.on{background:var(--xq-node);color:var(--oe-text-primary);font-weight:600}
.xq-w{display:flex;align-items:center;gap:8px;min-height:44px;border:0;background:none;padding:0 2px;font-size:13px;color:var(--oe-text-primary)}.xq-w i{width:19px;height:19px;border-radius:50%;border:1.5px solid var(--oe-text-tertiary);display:grid;place-items:center}
.xq-w[aria-checked=true] i{border-color:var(--xq3);background:radial-gradient(circle,var(--xq3) 0 5px,transparent 5.5px)}
.xq-fh{display:flex;justify-content:space-between;font-size:13px;color:var(--oe-text-secondary);padding:0 4px;margin:6px 0 10px}
.xq-flow{display:grid;grid-template-columns:minmax(0,132fr) minmax(40px,120fr) minmax(0,100fr);position:relative}
.xq-a,.xq-b{position:relative}.xq-flow svg{width:100%;height:100%;display:block;overflow:visible}
.xq-flow path{fill:none;stroke-width:2;vector-effect:non-scaling-stroke;opacity:.62;transition:opacity .15s}.xq-flow path.off{opacity:.1}
.xq-flow path.d0{stroke:var(--xq0)}.xq-flow path.d1{stroke:var(--xq1)}.xq-flow path.d2{stroke:var(--xq2)}.xq-flow path.d3{stroke:var(--xq3)}
.xq-n{position:absolute;left:0;right:0;width:100%;height:40px;border:0;border-radius:8px;background:var(--xq-node);color:var(--oe-text-primary);font-size:13.5px;font-weight:500;line-height:1.25;text-align:left;padding:0 10px;transition:opacity .15s}.xq-n::after{content:"";position:absolute;inset:-5px 0}.xq-n.off{opacity:.35}
.xq-b .xq-n{height:52px;text-align:center;font-weight:700;padding:0 4px;font-size:14px}.xq-b small{margin-left:5px;font-size:12px;font-weight:500;opacity:.85}
.xq-n.d0{color:var(--xq0t);background:color-mix(in srgb,var(--xq0) 13%,var(--oe-bg))}.xq-n.d1{color:var(--xq1t);background:color-mix(in srgb,var(--xq1) 13%,var(--oe-bg))}.xq-n.d2{color:var(--xq2t);background:color-mix(in srgb,var(--xq2) 13%,var(--oe-bg))}.xq-n.d3{color:var(--xq3t);background:color-mix(in srgb,var(--xq3) 13%,var(--oe-bg))}
.xq-fh em{font-style:normal;font-size:11.5px;color:var(--oe-text-tertiary);margin-left:3px}
.xq-flow.tap .xq-b .xq-n::before{content:"";position:absolute;inset:0;border-radius:8px;border:1.5px solid currentColor;opacity:0;pointer-events:none;animation:xqtap 4s ease-out calc(var(--i)*.4s) infinite}
@keyframes xqtap{0%{opacity:0;transform:none}8%{opacity:.5}38%,100%{opacity:0;transform:scale(1.07,1.2)}}
.oe .xq-no{margin-top:14px}
.xq-lg{margin:18px 0 0;display:grid;gap:6px;font-size:12px;line-height:1.55}.xq-lg div{display:grid;grid-template-columns:70px minmax(0,1fr);gap:8px}.xq-lg dt{font-weight:600}.xq-lg dt .ec-term,.xq-bc .k .ec-term{color:inherit;font:inherit;text-align:left}.xq-lg dd{margin:0;color:var(--oe-text-secondary)}
:is(.xq-lg dt,.xq-tg em).d0{color:var(--xq0t)}:is(.xq-lg dt,.xq-tg em).d1{color:var(--xq1t)}:is(.xq-lg dt,.xq-tg em).d2{color:var(--xq2t)}:is(.xq-lg dt,.xq-tg em).d3{color:var(--xq3t)}
.xq-tg{display:flex;flex-wrap:wrap;gap:0 7px}.xq-tg em{font-style:normal;font-size:11.5px;font-weight:600;line-height:1.5;white-space:nowrap}.xq-tg em.dn{font-weight:400;color:var(--oe-text-tertiary)}
.xq-tb{width:100%;border-collapse:collapse;font-size:13px}.xq-tb th,.xq-tb td{padding:10px 3px;text-align:center;border-bottom:1px solid var(--oe-divider);font-weight:400}.xq-tb thead th{font-size:12px;color:var(--oe-text-secondary)}.xq-tb .l{text-align:left}.xq-tb thead th,.xq-tb .num{white-space:nowrap;overflow-wrap:normal;word-break:normal}.xq-tb tbody th{-webkit-hyphens:auto;hyphens:auto;font-weight:600;font-size:13.5px;line-height:1.35;padding-left:0}.xq-tb td.t{font-weight:700}.xq-tb td i{font-style:normal;color:var(--oe-text-tertiary);opacity:.6}.xq-tb td:last-child{padding-left:10px;width:76px}
.oe-sc .xq-tb+*{margin-top:8px}.xq-g1 .oe-sc+.oe-t{margin-top:10px}
.oe .xq-ft{margin-top:20px}

.xq-fold{margin-top:22px;background:var(--oe-surface);border-radius:20px}
.xq-fold>summary{list-style:none;cursor:pointer;display:flex;align-items:center;justify-content:space-between;gap:14px;padding:22px 20px}
.xq-fold>summary b{display:block;font-size:21px;font-weight:700;line-height:1.35;letter-spacing:-.03em}.xq-fold>summary .s{display:block;font-size:14px;line-height:1.5;color:var(--oe-text-secondary);margin-top:4px}
.xq-fold>summary::after{content:"";flex:none;width:9px;height:9px;margin:-4px 6px 0 0;border:solid var(--oe-text-secondary);border-width:0 2px 2px 0;transform:rotate(45deg);transition:transform .15s}.oe .xq-fold[open]>summary::after{margin-top:6px}
.oe .xq-fb{padding:0 20px 20px}.oe .xq-fp{font-size:15px;color:var(--oe-text-secondary);margin-bottom:12px}
.xq-vs{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(100%,290px),1fr));gap:10px;margin-bottom:16px}
.xq-v{min-width:0;background:var(--oe-bg);border-radius:16px;padding:18px 16px}
.xq-bn{display:flex;flex-wrap:wrap;align-items:baseline;justify-content:space-between;gap:2px 10px}.xq-bn b{font-size:18px;font-weight:700;line-height:1.35;letter-spacing:-.02em}.xq-bn .xq-tg em{font-size:13px}
.xq-b3{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:14px;margin-top:14px}
.xq-bc .k .ec-term{display:inline-block}.xq-bc .k .ec-term::first-letter{text-transform:uppercase}.xq-bc .k{display:block;font-size:13px;color:var(--oe-text-secondary)}.xq-bc b{display:block;font-size:20px;font-weight:700;line-height:1.4;letter-spacing:-.02em}.xq-bc b small{font-size:13px;font-weight:500;color:var(--oe-text-secondary);margin-left:1px}.xq-bc b.na{font-size:14px;font-weight:400;line-height:28px;color:var(--oe-text-tertiary);letter-spacing:0}
.xq-tr{height:8px;border-radius:4px;background:var(--xq-node);margin-top:6px;overflow:hidden}.xq-tr i{display:block;height:8px;border-radius:4px}.xq-tr .b0{background:var(--xq0)}.xq-tr .b1{background:var(--xq1)}.xq-tr .b2{background:var(--xq2)}.xq-tr.na{opacity:.6}
.oe-hd.xq-hd{gap:0 12px;align-items:center}.xq-hd .oe-d{display:block;margin-top:2px}.oe .xq-hd .oe-seg{grid-column:auto;padding:2px;border-radius:10px;max-width:none}
.oe .xq-hd .oe-seg .ec-btn{position:relative;min-height:30px;padding:0 11px;border-radius:8px;font-size:12.5px}.xq-hd .oe-seg .ec-btn::after{content:"";position:absolute;inset:-9px 0}
.xq-tm .ec-terms{font-size:12px;color:var(--oe-text-secondary);margin:12px 0 0;gap:0 12px}.xq-tm .ec-terms .ec-term{min-height:28px;padding:0}.xq-tm .ec-mut{color:var(--oe-text-tertiary)}
@media (min-width:600px){.xq-q span{display:inline}.xq-q{font-size:25px}.xq-n{padding:0 14px}.xq-lg{grid-template-columns:1fr 1fr;gap:6px 24px}.xq-fold>summary{padding:24px 26px}.oe .xq-fb{padding:0 26px 26px}.xq-fold>summary b{font-size:23px}}
@media (min-width:1024px){.xq-g{grid-template-columns:minmax(0,1fr) 270px;gap:0 56px}.xq-g .xq-lg{grid-template-columns:minmax(0,1fr);align-content:start;gap:22px;margin-top:104px;font-size:13.5px}.xq-g .xq-lg div{display:block}.xq-g .xq-lg dt{font-size:15px;margin-bottom:3px}.xq-tb td:last-child{width:190px}}
@media (prefers-reduced-motion:reduce){.oe *,.oe *::after{transition:none!important}.xq-flow.tap .xq-b .xq-n::before{animation:none}}`;
    document.head.appendChild(s);
  }

  /* ── 이벤트(탭 안에서만 · 옵션만기일 패널(#oxPanel) 안의 클릭은 opex.js가 처리) ── */
  function openAcc(id) { S.open[id] = true; }
  document.addEventListener("click", e => {
    const b = e.target.closest && e.target.closest("[data-ec]");
    if (!b || !b.closest("#ecTab") || b.closest("#oxPanel")) return;
    const p = b.dataset.ec.split(":"), a = p[0]; let v = p[1];
    if (a === "ol") S.ol = v;
    else if (a === "el") S.el = S.elp = v;
    else if (a === "epf") S.epf = v;
    else if (a === "eb" || a === "ed" || a === "eh" || a === "eg" || a === "es" || a === "ev" || a === "sy") S[a] = v;
    else if (a === "sx") { S.sx = S.sx === v ? null : v; S.sy = null; }      // 전문가 터미널의 비교 기준
    else if (a === "gl") S.gl = v;
    else if (a === "cl") S.cl = v;
    else if (a === "vz") S.vz = v;
    else if (a === "mk") S.mk = v;
    else if (a === "sort") S.sort = v;
    else if (a === "vm") S.vm = v;
    else if (a === "vh") S.vh = v;
    else if (a === "lm") S.lm = v;
    else if (a === "lh") S.lh = v;
    else if (a === "lt") S.lt = v;
    else if (a === "lqm") {                          // ⑦ 초보자/전문가 — 장중 모니터링 보기 방식과 같은 저장값
      S.lqm = v === "pro" ? "pro" : "easy";
      try { localStorage.setItem("id_mode", S.lqm); } catch (er) { /* 저장소 막힘 — 이번 화면에서만 */ }
      try { if (typeof ID !== "undefined" && ID) { ID.mode = S.lqm; if (typeof idModeSync === "function") idModeSync(); } } catch (er) { /* 장중 모니터링 없음 */ }
    }
    else if (a === "lqh") S.lqh = v;
    else if (a === "lqk") S.lqk = v;
    else if (a === "lqb") S.lqb = v;
    else if (a === "lqc") S.lqc = v;
    else if (a === "more") S.more[v] = !S.more[v];
    else if (a === "msort") S.msort = v;
    else if (a === "hs") S.hs = v;
    else if (a === "xv") S.xv = v;
    else if (a === "xw") { S.xw = !S.xw; S.xh = null; }
    else if (a === "xh") { S.xh = S.xh === v ? null : v; S.xt = 1; }      // 한 번 눌러 봤으면 '눌러 보기' 표시는 끈다
    else if (a === "dk") { const el = document.getElementById("dk-" + v); if (el && el.scrollIntoView) el.scrollIntoView({ behavior: "smooth", block: "center" }); return; }
    else if (a === "retry") { if (v === "sat") satRetry(); else if (S.st[v] !== "loading") { delete S.st[v]; load(v); } }
    else if (a === "ept") {                          // 개요 카드 → 관련 카테고리를 펼치고 그 자리로
      if (!S.sub["t-" + v]) S.epa = "t-" + v;
      epOne("t-" + v); S.sub["t-" + v] = true; rerender();
      setTimeout(() => { const el = document.getElementById("ec-t-" + v); if (el && el.scrollIntoView) el.scrollIntoView({ behavior: "smooth", block: "start" }); }, 30);
      return;
    }
    else if (a === "go") {
      if (v === "a4" && PRO()) { if (p[2]) { v = p[2] === "geo" ? "t-geo" : "t-meta"; epOne(v); S.sub[v] = true; } }      // 전문가 화면은 위쪽 터미널의 해당 카테고리로
      else { openAcc(v); if (OE_PAR[v]) openAcc(OE_PAR[v]); }
      if (p[2] === "ol") S.ol = p[3];
      if (p[2] === "el") { S.el = S.elp = p[3]; S.mk = "us"; }
      if (p[2] === "cl") { S.cl = p[3]; S.mk = "us"; }
      if (p[2] === "geo") S.sub.s7 = true;
      rerender();
      setTimeout(() => { const el = document.getElementById("ec-" + v); if (el && el.scrollIntoView) el.scrollIntoView({ behavior: "smooth", block: "start" }); }, 30);
      return;
    } else return;
    rerender();
  });
  document.addEventListener("click", e => {          // 펼침 상태를 클릭 순간에 먼저 기록 — 토글 이벤트 전에 자료가 도착해 다시 그려져도 펼친 것이 유지된다
    const sm = e.target && e.target.closest ? e.target.closest("#ecTab details > summary") : null;
    if (!sm || sm.closest("#oxPanel")) return;
    const d = sm.parentElement;
    if (d.matches("details[data-ecd]")) S.open[d.dataset.ecd] = !d.open;
    else if (d.matches("details[data-ecs]")) { S.sub[d.dataset.ecs] = !d.open; S.epy = d.matches(".ep-m") && !d.open ? d.getBoundingClientRect().top : null; }
  }, true);
  document.addEventListener("toggle", e => {
    const d = e.target;
    if (!d || !d.matches || !d.closest("#ecTab") || d.closest("#oxPanel")) return;
    if (d.matches("details[data-ecd]")) {
      S.open[d.dataset.ecd] = d.open;
      if (d.open && !d.querySelector(":scope > .ec-body")) rerender();    // 펼쳤는데 내용이 없을 때만 만든다(접힌 동안은 비용 0 · 처음부터 펼쳐 그린 것은 다시 안 그림)
    } else if (d.matches("details[data-ecs]")) {
      S.sub[d.dataset.ecs] = d.open;
      const id = d.dataset.ecs, one = d.open && d.matches(".ep-m"), y = S.epy != null ? S.epy : one ? d.getBoundingClientRect().top : 0, shut = one ? epOne(id) : 0, none = d.open && !d.querySelector(":scope > .ec-sbody");
      if (!d.open && d.matches(".ep-m")) { const x = d.querySelector(":scope > .ep-body"); if (x) x.remove(); }      // 접은 칸은 내용도 지운다
      if (none) S.epa = id;
      if (none || shut) rerender();
      S.epy = null;
      if (one && (none || shut)) { const el = document.getElementById("ec-" + id); if (el) window.scrollBy({ top: el.getBoundingClientRect().top - y, behavior: "instant" }); }      // 위 칸이 접혀도 누른 제목은 제자리에
    }
  }, true);

  /* ── 테마별 '선행지표 특성 ⓘ' (2026-12-16 E-5, 원호스트 허락 요청) ──
     테마 이름 옆 단추를 누르면 공통 팝업(gloss.js)에 7항목을 보여 준다. 자료는 연구 워크플로(theme-leadlag.yml)가 서버에서
     미리 계산한 backtest/theme-leadlag.json(요약)·theme-leadlag-detail.json(상세)이고, 단추를 처음 누를 때만 받는다.
     ① 일반 산업 특성(알려진 이야기 — 검증 아님)과 ②~⑤ 검증 통계(2012~2019로 정하고 2020~에서 시험)를 칸을 나눠 표시한다.
     판정·순위·실물경제 순위·원장과 무관하다(읽기 전용 연구 자료). */
  const TLC = { "지표 선행": "va", "주가 선행": "va", "양방향": "va", "동행": "va", "불명확": "nv", "자료 없음": "nv" };
  /* 테마 키만(소문자로 시작하거나 'kr:') — 금·국채 같은 안전자산 티커(대문자)와 지정학 보조 업종(g_)은 테마가 아니라 단추를 달지 않는다 */
  const tlB = (k, nm) => typeof k === "string" && /^(kr:|(?!g_)[a-z])/.test(k) ? ` <button type="button" class="ec-tl" data-glp="tl" data-glk="${esc(k)}" data-tln="${esc(nm || "")}" title="이 테마는 주가·실물경제·유동성·옵션 중 무엇이 먼저 움직였나">선행지표 특성 ⓘ</button>` : "";
  const TLN = r => `<b>${esc(r.name)}</b>${tlB(r.key, r.name)}`;
  const TLP = { k: null, n: "" };
  const tlType = t => `<span class="ec-tag ${TLC[t] || "nv"}">${esc(t || "자료 없음")}</span>`;
  const dayTxt = v => !ok(v) ? "—" : v === 0 ? "같은 때" : v > 0 ? `주가가 ${Math.abs(v)}거래일 먼저` : `실물경제가 ${Math.abs(v)}거래일 먼저`;
  const grade5 = n => !ok(n) ? "" : n >= 50 ? "표본 충분" : n >= 30 ? "방향만" : n >= 15 ? "참고" : "신뢰 불가";
  function tlGraph(g, mkt) {
    if (!g || !(g.price || []).length) return NA("그래프 자료 없음");
    const SER = [["price", "주가(시장 대비)", "tl-p", ""], ["econ", "실물경제", "tl-e", ""], ["liq", "순유동성", "tl-l", "2 3"], ["opt", "변동성 지수(높을수록 불안)", "tl-o", "6 4"]];
    const n = g.price.length, W = 320, H = 150, X = i => 8 + i * (W - 70) / Math.max(1, n - 1);
    /* 눈금은 ±3 표준점수로 고정 — 변동성 지수 급등 한 번이 다른 선을 납작하게 만들지 않게. 넘는 값은 끝에 붙여 그리고 캡션에 적는다. */
    const CL = 3, lo = -CL, hi = CL;
    const clipped = SER.some(([k]) => (g[k] || []).some(v => ok(v) && Math.abs(v) > CL));
    const Y = v => 10 + (hi - Math.max(lo, Math.min(hi, v))) / (hi - lo) * (H - 30);
    const lines = SER.map(([k, lab, cls, dash]) => {
      const a = g[k];
      if (!a || !a.some(ok)) return "";
      let d = "", pen = false, last = null;
      a.forEach((v, i) => { if (ok(v)) { d += `${pen ? "L" : "M"}${X(i).toFixed(1)},${Y(v).toFixed(1)}`; pen = true; last = [i, v]; } else pen = false; });
      return `<path d="${d}" class="tl-ln ${cls}"${dash ? ` stroke-dasharray="${dash}"` : ""}/>` + (last ? `<circle cx="${X(last[0]).toFixed(1)}" cy="${Y(last[1]).toFixed(1)}" r="3" class="tl-dot ${cls}"/>` : "");
    }).join("");
    /* 끝 이름표 — 겹치면 아래로 민다(2차 표시: 색 + 선 모양 + 이름) */
    const ends = SER.map(([k, lab]) => { const a = g[k] || []; let j = a.length - 1; while (j >= 0 && !ok(a[j])) j--; return j >= 0 ? { lab: lab.split("(")[0], y: Y(a[j]) } : null; }).filter(Boolean).sort((a, b) => a.y - b.y);
    ends.forEach((e, i) => { if (i && e.y - ends[i - 1].y < 11) e.y = ends[i - 1].y + 11; });
    const d0 = (g.d || [])[0], d1 = (g.d || [])[n - 1];
    return `<svg viewBox="0 0 ${W} ${H}" class="gl-svg tl-svg" role="img" aria-label="최근 3년 주가·실물경제·순유동성·변동성 지수 비교(표준점수)">
      <line x1="8" x2="${W - 62}" y1="${Y(0).toFixed(1)}" y2="${Y(0).toFixed(1)}" class="gl-ax"/>${lines}
      ${ends.map(e => `<text x="${W - 58}" y="${(e.y + 3.5).toFixed(1)}" class="gl-t">${esc(e.lab)}</text>`).join("")}
      <text x="8" y="${H - 4}" class="gl-t gl-tm">${esc(d0 || "")}</text><text x="${W - 62}" y="${H - 4}" text-anchor="end" class="gl-t gl-tm">${esc(d1 || "")}</text></svg>
      <div class="gl-key"><span><i class="gl-k tl-kp"></i>주가(${mkt === "kr" ? "KODEX 200" : "S&P500"} 대비)</span>${mkt === "us" ? `<span><i class="gl-k tl-ke"></i>실물경제</span>` : ""}<span><i class="gl-k tl-kl"></i>순유동성(점선)</span><span><i class="gl-k tl-ko"></i>변동성 지수(긴 점선)</span></div>
      <p class="gl-mut">최근 3년 · 2주 간격 · 넷을 같은 눈금(표준점수, 0 = 3년 평균)으로 맞췄어요${clipped ? " · ±3을 넘는 값은 위·아래 끝에 붙여 그렸어요" : ""}. 선이 같이 오르내리면 '동행', 한쪽이 먼저 꺾이면 '선행'이에요. 그림만으로 선행을 판단하지 말고 아래 검증 결과를 보세요.</p>`;
  }
  /* 지금 지표(연구 자료의 snap)를 좋은 쪽·나쁜 쪽으로 나누고, 그 테마의 검증된 선후 관계로 엇갈림을 해석한다 */
  const ivName = s => String(s.iv || "변동성 지수").replace(/^\^/, "");
  const benchName = t => t.mkt === "kr" ? "KODEX 200" : "S&P500";
  function tlSide(t) {
    const s = t.snap || {}, pos = [], neg = [];
    if (ok(s.r20)) (s.r20 >= 0 ? pos : neg).push(`주가 20일 ${s.r20 >= 0 ? "+" : ""}${s.r20}%p(${benchName(t)} 대비)`);
    if (ok(s.dd) && s.dd <= -20) neg.push(`고점 대비 ${s.dd}%`);
    if (ok(s.ez)) (s.ez >= 0 ? pos : neg).push(`실물경제 ${s.ez >= 0 ? "평소보다 좋음" : "평소보다 나쁨"}(${s.ez >= 0 ? "+" : ""}${s.ez})`);
    if (ok(s.eacc) && ok(s.ez)) (s.eacc >= 0 ? pos : neg).push(s.eacc >= 0 ? (s.ez >= 0 ? "실물경제 더 좋아지는 중" : "실물경제 나빠지는 속도 둔화") : (s.ez >= 0 ? "실물경제 개선 속도 둔화" : "실물경제 악화 진행"));
    if (ok(s.liq13)) (s.liq13 >= 0 ? pos : neg).push(`순유동성 13주 ${s.liq13 >= 0 ? "+" : ""}${s.liq13}%`);
    if (ok(s.iv_pct) && (s.iv_pct >= 80 || s.iv_pct <= 30)) (s.iv_pct >= 80 ? neg : pos).push(`${ivName(s)} ${s.iv_lvl}(역사 ${s.iv_pct}백분위${s.iv_pct >= 80 ? " — 불안 큼" : " — 차분함"})`);
    return { pos, neg };
  }
  function tlNow(t) {
    const s = t.snap || {}, et = t.econ_type, { pos, neg } = tlSide(t);
    const conflict = pos.length && neg.length;
    const pDown = ok(s.r20) && s.r20 < 0, eUp = ok(s.ez) && (s.ez > 0 || (s.eacc || 0) > 0), eDown = ok(s.ez) && s.ez < 0 && (s.eacc || 0) <= 0;
    let why;
    if (!conflict) why = pos.length ? "지표들이 대체로 같은 쪽(좋은 쪽)을 가리켜요." : neg.length ? "지표들이 대체로 같은 쪽(나쁜 쪽)을 가리켜요." : "판단할 지표가 부족해요.";
    else if (et === "주가 선행" && pDown && eUp) why = "실물경제는 아직 괜찮은데 주가가 먼저 약해졌어요. 이 테마는 과거에 주가가 실물경제보다 먼저 움직였어서, 주가 약세가 앞으로의 실물 둔화를 먼저 반영한 것일 수 있어요(참고).";
    else if (et === "주가 선행" && !pDown && eDown) why = "실물경제는 나쁜데 주가가 버티거나 오르고 있어요. 이 테마는 주가가 먼저 움직이는 편이라 '악재 선반영'일 수 있어요(참고 — 바닥 확인은 아직이에요).";
    else if (et === "지표 선행" && pDown && eUp) why = "실물경제가 먼저 좋아지는데 주가는 아직이에요. 이 테마는 과거에 실물경제가 먼저 움직였어서 주가가 뒤따라올 수 있어요(참고).";
    else if (et === "지표 선행" && !pDown && eDown) why = "주가는 괜찮은데 실물경제가 약해지고 있어요. 실물경제가 먼저 움직이는 테마라 주의가 필요해요.";
    else if (et === "양방향") why = "지표끼리 엇갈려요. 이 테마는 주가와 실물경제가 서로 앞서거니 뒤서거니 해서 한쪽만 보고 판단하기 어려워요.";
    else if (et === "자료 없음") why = "지표끼리 엇갈려요. 국장 업종은 업종별 실물경제 지표가 없어 주가·유동성·변동성만으로 봐야 해요 — 숫자 하나로 판단하지 마세요.";
    else why = "지표끼리 엇갈려요. 이 테마는 어느 쪽이 먼저 움직이는지 통계로 확인되지 않아(동행·불명확) 엇갈림을 미리 해석하기 어려워요 — 숫자 하나로 판단하지 마세요.";
    return `${pos.length ? `<div><b>좋은 쪽</b> ${pos.map(esc).join(" · ")}</div>` : ""}${neg.length ? `<div><b>나쁜 쪽</b> ${neg.map(esc).join(" · ")}</div>` : ""}<p>${why}</p>
      <p class="gl-mut">기준 ${esc(s.asof || "—")} · 주가 20일은 ${benchName(t)} 대비 상대 수익(%p) · 순유동성은 미국 전체 값(모든 테마 같음)이에요.${t.mkt === "kr" ? ` 변동성은 미국 ${esc(ivName(s))}로 대신했어요(국내 변동성 지수의 무료 과거 자료가 없어요).` : ""}</p>`;
  }
  /* ⑦ 초보자용 종합 해석 1~3문장 — 검증된 선후 관계 + 지금 상태 + 위험. 화면에서 매번 새 자료로 다시 만든다(예측 아님). */
  function tlSay(t) {
    const s = t.snap || {}, et = t.econ_type, dk = (S.data.tl || {}).drivers_ko || {}, out = [];
    const rk = s.rank_pct, low = ok(rk) && rk <= 30, high = ok(rk) && rk >= 70, up = ok(s.r20) && s.r20 > 0, dn = ok(s.r20) && s.r20 < 0;
    out.push(et === "주가 선행" ? "이 테마는 과거에 주가가 실물경제보다 먼저 움직였어요(검증)."
      : et === "지표 선행" ? "이 테마는 과거에 실물경제가 주가보다 먼저 움직였어요(검증)."
      : et === "양방향" ? "이 테마는 주가와 실물경제가 서로 앞서거니 뒤서거니 했어요(검증)."
      : et === "동행" ? "이 테마는 주가와 실물경제가 거의 같이 움직여서, 실물경제로 주가를 미리 알기는 어려워요(검증)."
      : et === "자료 없음" ? "국장 업종이라 업종별 실물경제 지표가 없어 실물경제와의 선후 관계는 잴 수 없었어요."
      : "실물경제와 주가 중 무엇이 먼저 움직이는지 통계로 확인되지 않았어요(불명확).");
    if (t.first && t.first.driver !== "econ") out[0] += ` 주가보다 가장 먼저 움직인 지표: ${dk[t.first.driver] || t.first.driver}(약 ${t.first.lag_days}거래일 앞).`;
    let now = "";
    if (et === "주가 선행" && low && up) now = `지금 실물경제는 하위권인데 주가는 최근 20일 ${benchName(t)}보다 강해요 — 악재가 먼저 반영됐을 수 있어요(참고).`;
    else if (et === "주가 선행" && high && dn) now = "지금 실물경제는 상위권인데 주가가 먼저 약해졌어요 — 앞으로의 둔화를 먼저 반영한 것일 수 있어요(참고).";
    else if (et === "지표 선행" && (s.eacc || 0) > 0 && dn) now = "실물경제가 좋아지는 중인데 주가는 아직이에요 — 과거엔 주가가 뒤따라온 편이에요(참고).";
    else if (et === "지표 선행" && (s.eacc || 0) < 0 && up) now = "주가는 강한데 실물경제가 꺾이는 중이에요 — 과거엔 주가가 뒤따라 약해진 편이라 주의가 필요해요.";
    else if (low && et !== "주가 선행") now = `실물경제가 하위권이에요. 다만 하위권이라는 사실만으로 나쁘게 보지 말고 주가 흐름(최근 20일 ${ok(s.r20) ? (s.r20 > 0 ? "+" : "") + s.r20 + "%p" : "—"})과 같이 보세요.`;
    else if (ok(s.r20)) now = `주가는 최근 20일 ${benchName(t)}보다 ${up ? "강해요" : dn ? "약해요" : "비슷해요"}${ok(s.ez) ? `, 실물경제는 평소보다 ${s.ez >= 0 ? "좋은" : "나쁜"} 편이에요` : ""}.`;
    if (now) out.push(now);
    const risk = ok(s.iv_pct) && s.iv_pct >= 80 ? `${jo(ivName(s), "이", "가")} 역사적으로 높은 편(${s.iv_pct}백분위)이라 흔들림이 클 수 있어요.`
      : ok(s.dd) && s.dd <= -30 ? `고점 대비 ${s.dd}%로 깊게 빠져 있어 바닥 확인 전에는 조심하세요.` : "";
    if (risk) out.push(risk);
    return out.slice(0, 3).join(" ");
  }
  function tlGrid(dd) {
    const L = [[1, 5], [2, 10], [4, 20], [12, 60], [24, 120], [50, 250]];
    const cell = (g, k) => { const v = g[k]; if (!v) return `<td>—</td>`; const [rho, q, n, rd, rt] = v; const sig = ok(q) && q < 0.10 && ok(rd) && ok(rt) && Math.sign(rd) === Math.sign(rt);
      return `<td class="num${sig ? " tl-sig" : ""}" title="q ${ok(q) ? q.toFixed(3) : "—"} · n ${n} · 개발 ${ok(rd) ? rd.toFixed(2) : "—"} / 시험 ${ok(rt) ? rt.toFixed(2) : "—"}">${ok(rho) ? (rho > 0 ? "+" : "") + rho.toFixed(2) : "—"}</td>`; };
    const rows = Object.entries(dd || {}).filter(([, v]) => v && v.grid).map(([dn, v]) => {
      const ko = ((S.data.tl || {}).drivers_ko || {})[dn] || dn;
      return `<tr><th rowspan="2">${esc(ko)}<div>${tlType(v.type)}</div></th><td class="ec-mut">지표→주가</td>${L.map(([w]) => cell(v.grid, "x2p:" + w)).join("")}</tr>
        <tr><td class="ec-mut">주가→지표</td>${L.map(([w]) => cell(v.grid, "p2x:" + w)).join("")}</tr>`; }).join("");
    return rows ? `<div class="ec-scroll"><table class="ec-tbl tl-grid"><thead><tr><th>지표</th><th>방향</th>${L.map(([, d]) => `<th>${d}일</th>`).join("")}</tr></thead><tbody>${rows}</tbody></table></div>
      <p class="gl-mut">칸 = 순위 상관(ρ). <b>굵은 칸</b> = BH 보정 q &lt; 0.10이면서 개발(2012~2019)·시험(2020~) 부호가 같은 칸. 지표→주가 = 지금 지표 변화가 그 뒤 주가(시장 대비)를 맞혔나, 주가→지표 = 지금 주가 변화가 그 뒤 지표를 맞혔나.</p>` : NA("시차별 표 없음");
  }
  function tlHtml(k, nm) {
    const head = t => `<div class="gl-h" data-tlpop="${esc(k)}"><b>${esc(t)} · 선행지표 특성</b><button type="button" class="gl-x" aria-label="닫기">×</button></div>`;
    const A = S.data.tl, Dd = S.data.tld;
    if (!A) return head(nm || k) + (S.st.tl === "err" ? `<p>연구 자료(backtest/theme-leadlag.json)를 불러오지 못했어요 — 첫 연구 실행 전이거나 네트워크 문제예요. 잠시 뒤 다시 눌러 보세요.</p>` : `<p>불러오는 중…</p>`);
    const th = A.themes || {};
    const key = th[k] ? k : Object.keys(th).find(x => th[x].name === nm && th[x].mkt === (S.mk || "us")) || Object.keys(th).find(x => th[x].name === nm);
    const t = key && th[key];
    if (!t) return head(nm || k) + `<p>${String(k).indexOf("kr:") === 0 ? "이 국장 업종은 관심종목이 2개 미만이라 업종 평균을 만들 수 없어 선행·후행 연구에서 빠졌어요." : "이 테마는 선행·후행 연구 대상에 없어요(대표 ETF·종목이 부족하거나 테마 구성이 달라요)."} 숫자를 억지로 만들지 않아요.</p>`;
    const d = Dd && Dd.themes && Dd.themes[key];
    const dk = A.drivers_ko || {};
    const sec = (n, title, badge, body) => `<div class="tl-sec"><div class="tl-st"><b>${n} ${title}</b> ${badge || ""}</div>${body}</div>`;
    const GEN = `<span class="gl-badge">일반 지식 · 검증 아님</span>`, VER = `<span class="gl-badge tl-ver">검증 통계</span>`, REF = `<span class="gl-badge">참고</span>`,
      HYP = `<span class="gl-badge" title="검증된 선후 관계에 지금 값을 맞춰 본 해석이에요. 그 해석이 맞는지는 따로 검증하지 않았어요.">해석 · 가설(검증 아님)</span>`;
    const genTxt = t.gen || (t.cat && (A.gen_cat || {})[t.cat]) || "이 테마에 대한 일반적인 설명은 아직 없어요.";
    const types = Object.entries(t.types || {}).map(([dn, ty]) => `<span class="tl-chip">${esc(dk[dn] || dn)} ${tlType(ty)}</span>`).join("");
    const fm = t.first;
    const first = fm ? `<p><b>${esc(dk[fm.driver] || fm.driver)}</b> — 주가(시장 대비)보다 약 <b>${fm.lag_days}거래일</b> 먼저 움직였어요.</p>`
      : `<p>검증을 통과한 '주가보다 먼저 움직인 지표'는 없어요.${t.econ_type === "주가 선행" ? " 오히려 <b>주가가 실물경제보다 먼저</b> 움직였어요." : ""}</p>`;
    const tp = d && d.turning, tpRow = (lab, v) => v && v.n ? `<li><b>${lab} ${v.n}번</b> — 평균 ${dayTxt(v.mean_days)} · 중앙 ${dayTxt(v.med_days)} · 주가가 먼저였던 비율 ${ok(v.price_first) ? v.price_first + "%" : "—"}${v.n < 10 ? ` <span class="ec-mut">(사례 ${v.n}개 — 참고)</span>` : ""}</li>` : "";
    const lagVer = d ? Object.entries(d.drivers || {}).flatMap(([dn, v]) => [["x2p", `${dk[dn] || dn} → 주가`], ["p2x", `주가 → ${dk[dn] || dn}`]].filter(([dir]) => v && v[dir]).map(([dir, lab]) => ({ lab, x: v[dir] }))) : [];
    const lagHtml = !d ? `<p class="gl-mut">상세 자료를 불러오는 중…</p>`
      : `<ul class="gl-ul">${tpRow("저점", tp && tp.trough)}${tpRow("고점", tp && tp.peak)}${!(tp && ((tp.trough || {}).n || (tp.peak || {}).n)) ? "<li>실물경제·주가 전환점 짝이 없어 시차를 못 쟀어요.</li>" : ""}
         ${lagVer.map(o => `<li>검증된 시차: <b>${esc(o.lab)}</b> 약 ${o.x.lag_days}거래일</li>`).join("")}</ul>
         <p class="gl-mut">전환점 = 주가 20%·실물경제 표준점수 0.75 이상 방향이 바뀐 곳(앞뒤 1년 안에서 짝지음). 전환점 시차는 평균·중앙값만 쟀고 통계적 유의성은 검정하지 않았어요(참고). 부호: 주가가 먼저면 “주가가 먼저”, 실물경제가 먼저면 “실물경제가 먼저”.</p>`;
    const hitHtml = !d ? `<p class="gl-mut">상세 자료를 불러오는 중…</p>`
      : lagVer.length ? `<ul class="gl-ul">${lagVer.map(o => { const h = o.x.hit || {};
          return `<li><b>${esc(o.lab)}</b>(${o.x.lag_days}거래일 뒤): ${ok(h.hit) ? `방향 적중 <b>${h.hit}%</b> · 표본 ${h.n}개(${grade5(h.n)}) · 95% 구간 ${h.lo}~${h.hi}%${h.lo > 50 ? " — <b>50%보다 위</b>" : " — 50%를 품어 우연과 구분 안 됨"}` : "적중률 산출 불가"}
            <span class="ec-mut">· 순위 상관 ${ok(o.x.rho) ? o.x.rho.toFixed(2) : "—"} · q ${ok(o.x.q) ? o.x.q.toFixed(3) : "—"}</span></li>`; }).join("")}</ul>
          <p class="gl-mut">적중률은 2020년 이후 시험 구간에서 겹치지 않게 뽑은 표본으로 쟀어요(방향은 2012~2019에서 정함).</p>`
      : `<p>검증을 통과한 관계가 없어 적중률을 내지 않아요(${T("coinc", "동행")}·${T("unclear", "불명확")}). 숫자를 억지로 만들지 않아요.</p>`;
    return head(t.name + (t.mkt === "kr" ? " (국장)" : "")) + `<p class="gl-mut">테마별 ${T("leadlag", "선행·후행")} 연구 · 연구 자료(원장 아님) · 갱신 ${esc(((A.meta || {}).generated_et) || "—")}${t.mkt === "kr" ? " · 국장은 테마별 실물경제 지표가 없어 실물경제 칸은 '자료 없음'이에요" : ""}</p>
      ${sec("①", "일반적인 산업 특성", GEN, `<p>${esc(genTxt)}</p>`)}
      ${sec("②", "과거 검증에서 가장 먼저 움직인 지표", VER, first + `<div class="tl-chips">${types}</div>`)}
      ${sec("③", "평균·중앙 선행 기간", REF, lagHtml)}
      ${sec("④", "실물경제·주가·유동성·옵션 비교 그래프", "", d ? tlGraph(d.graph, t.mkt) : `<p class="gl-mut">상세 자료를 불러오는 중…</p>`)}
      ${sec("⑤", "과거 적중률·표본 수·신뢰구간", VER, hitHtml)}
      ${sec("⑥", "지금 지표가 일치·충돌하는 이유", HYP, tlNow(t))}
      ${sec("⑦", "초보자용 종합 해석", `<span class="gl-badge">참고용 · 예측 아님</span>`, `<p class="tl-sum">${esc(tlSay(t))}</p>`)}
      ${PRO() && d ? sec("+", "시차별 표(5·10·20·60·120·250거래일)", VER, tlGrid(d.drivers)) : !PRO() ? `<p class="gl-mut">전문가 보기로 바꾸면 5·10·20·60·120·250거래일 시차별 표가 나와요.</p>` : ""}
      <p class="gl-mut">현재 구성 종목으로 과거를 잰 값이라 생존 편향이 있어요 · 옵션은 변동성 지수(VIX·VXN 등)로 대신 · 실물경제는 발표일 이후에만 써요(미래 정보 차단) · 매주 토요일 갱신. 판정·순위·원장과 무관해요.</p>`;
  }
  /* ⓘ 클릭은 gloss.js가 받아(data-glp="tl") 여기 등록한 함수를 부른다 — 열기·닫기·같은 것 다시 누르기 처리가 한 곳. */
  (window.GLP = window.GLP || {}).tl = b => {
    TLP.k = b.dataset.glk; TLP.n = b.dataset.tln || "";
    need("tl"); need("tld");
    if (window.GL) window.GL.open(b, tlHtml(TLP.k, TLP.n), "선행지표 특성");
  };
  /* 자료가 늦게 도착하면 열린 상자 내용만 바꾼다(자리 유지) */
  const tlRefresh = () => { if (TLP.k && window.GL && document.querySelector(`#glTip:not([hidden]) [data-tlpop="${CSS && CSS.escape ? CSS.escape(TLP.k) : TLP.k}"]`)) window.GL.update(tlHtml(TLP.k, TLP.n)); };

  /* 용어 풀이 팝업은 gloss.js가 맡는다(2026-12-16 E-1 — 모든 화면이 같은 상자·같은 그림을 쓴다). */
  window.ecTerm = T;
  window.ecMode = mode;

  /* 화면 연결점: index.html render()가 state.tab === "econ"일 때 부른다. */
  window.econTabHtml = function () {
    try {
      css();
      return tab();
    } catch (e) {
      return `<section class="section ec" id="ecTab"><div class="ec-note">옵션·경제 화면을 그리지 못했어요(${esc(e && e.message || e)}). 다른 탭은 그대로 쓸 수 있어요.</div></section>`;
    }
  };
})();
