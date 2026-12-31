/* 모의매매 로봇(실험실) 연결 — 도움말의 '모의매매 로봇' 줄과 AI 비서의 '모의매매 로봇' 화면. 이 파일만 처음에 받고, 화면·기록은 펼칠 때 받는다.
   · 사이트의 산식·신호·순위·원장에는 쓰지 않는다. 오늘 조건은 이미 있는 함수의 결과를 robot-guide.js의 collect()로 읽기만 한다.
   · 과거 매매는 backtest/robot-log.json(모의매매 엔진 기록)에 있는 값만 보여 준다. 살지 말지는 고정 규칙(RobotGuide.check)이 정하고, Gemini는 그 결과를 설명만 한다.
   · 화면은 섀도 영역에 그린다 — 사이트의 다른 화면과 모양 규칙이 섞이지 않는다. 자막·기록이 한국어뿐이라 영어 화면에는 넣지 않는다. */
(() => {
  "use strict";
  if (window.__robotUi || window.__LANG === "en") return;
  const V = "?v=2", RAW = "https://raw.githubusercontent.com/ShouldIBuyThis/stock-signals/main/", E = t => { const i = document.createElement("i"); i.textContent = t; return i.innerHTML; };
  const LOG = "backtest/robot-log.json", GUIDE = "backtest/robot-guide.json", CROSS = "backtest/robot-cross.json", DASH = "backtest/econ_dash.json";
  const kit = window.__aiKit, P = document.getElementById("aiPanel"), narrow = () => !matchMedia("(min-width:1024px)").matches;
  const say = t => { if (typeof toast === "function") toast(t); };
  const keep = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) || d; } catch (e) { return d; } }, save = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { } };
  const fol = keep("rb-follow", {}), put = keep("rb-put", {});

  /* ── 받기 ── */
  let CSS = "", sheet = null, guideP = null, allP = null, Q = null, X = null;
  const js = (u, has) => has() ? Promise.resolve() : new Promise((ok, no) => { const s = document.createElement("script"); s.src = u + V; s.onload = () => (has() ? ok() : no(new Error(u))); s.onerror = () => { s.remove(); no(new Error(u)); }; document.head.appendChild(s); });
  const get = (u, o) => fetch(u, o).then(r => { if (!r.ok) throw new Error(u); return r; }), json = u => get(u + V).then(r => r.text()).then(t => JSON.parse(typeof SN === "function" ? SN(t) : t));
  const guide = () => guideP || (guideP = js("robot-guide.js", () => typeof RobotGuide !== "undefined").catch(e => { guideP = null; throw e; }));
  /* 경제 요약은 첫 화면이 받아 둔 것을 쓰고, 없으면 같은 순서(저장소 최신 → 사이트)로 받는다 */
  const dash = () => { const M = window.__muKit; if (M && M.MU.eco) return Promise.resolve(M.MU.eco); return get(RAW + DASH, { cache: "no-cache" }).then(r => r.json()).catch(() => get(DASH, { cache: "no-cache" }).then(r => r.json())).catch(() => null); };
  /* 사이트의 지금 값. 읽지 못하면 null — 값을 지어내지 않는다 */
  function live(d) { try { const M = window.__muKit; if (!M.MU.rec) M.xState(allStocks().find(s => !s._benchmark)); return RobotGuide.collect(d); } catch (e) { if (window.console) console.error("robot-ui", e); return null; } }
  function all() {
    return allP || (allP = Promise.all([guide().then(() => Promise.all([js("robot-cross.js", () => typeof RobotCross !== "undefined"), js("robot-log.js", () => typeof RobotLog !== "undefined")])), get("robot-ui.css" + V).then(r => r.text()), json(LOG), json(GUIDE), json(CROSS), dash(), typeof loadFxHist === "function" ? Promise.all([fxP, loadFxHist()]).catch(() => 0) : 0]).then(a => {
      CSS = a[1]; Q = { D: a[2], G: a[3], C: a[4] }; RobotGuide.until(Q.D.asof); X = live(a[5]); Q.old = !X; if (!X) X = Q.G.X; return Q;
    }).catch(e => { allP = null; throw e; }));
  }

  /* ── 그리는 자리 ── */
  const dark = () => document.documentElement.dataset.theme === "dark", tone = h => { const t = h.shadowRoot && h.shadowRoot.querySelector(".th"); if (t) t.classList.toggle("dk", dark()); };
  const ANS = new Map(); let seq = 0;
  function dress(h, cls) {
    const r = h.shadowRoot || h.attachShadow({ mode: "open" }); r.innerHTML = `<div class="th rw"><div class="${cls}"></div></div>`;
    if (CSS) { try { if (!sheet) { sheet = new CSSStyleSheet(); sheet.replaceSync(CSS); } r.adoptedStyleSheets = [sheet]; } catch (e) { const s = document.createElement("style"); s.textContent = CSS; r.prepend(s); } }
    tone(h); return r.querySelector(".th").firstChild;
  }
  customElements.define("rb-box", class extends HTMLElement {
    connectedCallback() { tone(this); const a = ANS.get(this.dataset.a); if (a && !this.shadowRoot) { dress(this, "an").innerHTML = a(); this.shadowRoot.addEventListener("click", answerClick); } }
  });
  const L = [];   /* 로봇 화면 둘: 도움말 · AI 비서 */
  new MutationObserver(() => { document.querySelectorAll("rb-box").forEach(tone); L.forEach(v => tone(v.host)); }).observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });

  function mount(host, o) {
    if (host._on) return; host._on = true;
    const wait = dress(host, "an"); wait.innerHTML = '<p style="padding:14px 0;color:#7d8896">매매 기록을 불러오고 있어요.</p>';
    all().then(q => {
      const el = dress(host, ""); if (q.old) host.shadowRoot.querySelector(".th").insertAdjacentHTML("afterbegin", `<p class="ld">사이트의 오늘 값을 읽지 못해 ${Math.floor(q.G.X.asof / 100) % 100}월 ${q.G.X.asof % 100}일 값을 보여드려요.</p>`);
      const v = RobotLog.mount(el, q.D, { guide: q.G, cross: q.C, X, img: "robot-img/", follow: fol, put, toast: say, onAsk: ask, onJump: jump, onFollow: follow, onPut: () => save("rb-put", put), onEtf: etf, onView: o.view, top: o.top }); v.host = host; L.push(v);
    }).catch(e => { if (window.console) console.error("robot-ui", e); host._on = false; const w = dress(host, "ld"); w.style.cssText = "padding:14px 0;color:#7d8896"; w.innerHTML = '기록을 불러오지 못했어요.<button type="button">다시 불러오기</button>'; w.querySelector("button").onclick = () => mount(host, o); });
  }

  /* ── '모의매매봇 | 나의 모의주문' 탭: 로봇 화면은 그대로 두고 위에 한 줄만 더한다 ── */
  function tabs(box, lab) {
    const bar = document.createElement("div"), pan = document.createElement("div"); bar.className = "rb-t"; bar.setAttribute("role", "tablist"); pan.hidden = true;
    bar.innerHTML = '<button type="button" role="tab" data-t="log" aria-selected="true">모의매매봇</button><button type="button" role="tab" data-t="po" aria-selected="false">나의 모의주문</button>';
    const pick = k => { bar.querySelectorAll("button").forEach(b => b.setAttribute("aria-selected", b.dataset.t === k)); lab.hidden = k === "po"; pan.hidden = k !== "po"; alShow(); if (k === "po") poRun(() => window.PAPER.mount(pan)); };
    bar.addEventListener("click", e => { const b = e.target.closest("[data-t]"); if (b) pick(b.dataset.t); }); box.append(bar, lab, pan); return { pick, bar };
  }

  /* ── 도움말 ── */
  let lab = null, box = null;
  const headH = () => { const h = document.querySelector("header"); if (!h) return 0; const p = getComputedStyle(h).position; return p === "sticky" || p === "fixed" ? h.getBoundingClientRect().height : 0; };
  function help(el) {
    if (el.firstChild) return; pageCss(); if (!lab) { lab = document.createElement("rb-box"); lab.className = "rb-lab"; box = document.createElement("div"); tabs(box, lab); } el.appendChild(box); alloc(); lab.style.setProperty("--rl-top", headH() + "px");
    const now = L.find(v => v.host === lab); if (now) { into(now.S.view); return; }
    mount(lab, { view: into, top: () => window.scrollBy(0, lab.closest("details").getBoundingClientRect().top - headH() - 10) });
  }
  /* 자금 배분 비교: 목록 아래 접힌 한 줄. 펼칠 때만 화면과 자료를 받는다 */
  const ALLOC = "backtest/alloc_study.json"; let al = null;
  function alloc() {
    if (al) { lab.after(al); return; }
    al = document.createElement("rb-box"); lab.after(al); al.style.display = "block"; const b = dress(al, "rl"); b.innerHTML = '<style>.al1{margin-top:12px}.al1 svg{width:16px;height:16px;flex:none;fill:none;stroke:var(--sub);stroke-width:1.8}.al1 .hd[aria-expanded=true] svg{transform:rotate(180deg)}</style><section class="card al1"><button type="button" class="hd" aria-expanded="false"><span><b>자금 배분 비교</b><small>정액과 차등 · 과거 시험</small></span><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3 6l5 5 5-5"/></svg></button></section><div hidden></div>'; paint(al);
    const h = b.querySelector(".hd"), box = b.lastChild; let got = null;
    h.onclick = () => { const o = h.getAttribute("aria-expanded") !== "true"; h.setAttribute("aria-expanded", o); box.hidden = !o; if (!o || got) return; box.innerHTML = '<p class="s" style="padding:14px 2px">불러오고 있어요.</p>';
      got = Promise.all([js("alloc-ui.js", () => !!window.AllocUI), json(ALLOC)]).then(a => { box.innerHTML = ""; const d = document.createElement("div"); box.appendChild(d); AllocUI.mount(d, a[1], t => { const s = allStocks().find(x => x.ticker === t); return s ? s.name || t : t; }); }).catch(e => { if (window.console) console.error("alloc", e); got = null; h.setAttribute("aria-expanded", false); box.hidden = true; say("자금 배분 자료를 불러오지 못했어요."); }); };
  }
  /* 섀도 영역에 로봇 화면의 모양 규칙을 입힌다(로봇 기록보다 먼저 펼쳐도 모양이 같다) */
  const paint = h => get("robot-ui.css" + V).then(r => r.text()).then(t => { const s = document.createElement("style"); s.textContent = t; h.shadowRoot.prepend(s); }).catch(() => 0);
  /* 로봇 하나를 볼 때는 도움말의 다른 줄을 잠깐 가린다(목록으로 돌아오면 그대로) */
  let onList = true; const alShow = () => { if (al) al.style.display = onList && !lab.hidden ? "block" : "none"; };
  const into = v => { const s = lab.closest(".hx-wrap"); if (s) s.classList.toggle("rb-in", v !== "list"); onList = v === "list"; alShow(); };

  /* ── 사이트 안 이동 ── */
  const shut = () => { if (kit && kit.AI.open && narrow()) kit.close(); if (document.body.classList.contains("cu-on")) toggleCartPanel(false); };
  function jump(k) { shut(); Promise.resolve(RobotGuide.jump(k)).then(ok => { if (!ok) say("그 화면을 아직 불러오지 못했어요. 잠시 뒤 다시 눌러 주세요."); }, () => say("그 화면을 열지 못했어요.")); }
  function etf(t) { if (allStocks().some(s => s.ticker === t)) { shut(); gotoStock(t); } else say(`${t}는 사이트에 종목 카드가 없어요.`); }

  /* ── AI 비서 ── */
  let row, back, chip, air, view, ctx = null, cash = 5e6;
  const paras = a => a.map((x, i) => `<p${i ? "" : ' class="ai-t"'}>${E(x)}</p>`).join(""), rb = () => RobotGuide, NOW = () => Q.D.now24;
  const chips = b => { const g = kit.GM.ready() && !gem(b) ? [["ez", "AI가 쉽게 설명해 주세요"]] : []; return `<div class="gd-q">${rb().chips().concat(g).map(c => `<button type="button" data-gq="${c[0]}" data-b="${b.id}">${c[1]}</button>`).join("")}</div>`; };
  /* 저장해 둔 Gemini 답은 같은 날 같은 판단일 때만 보여 준다 */
  function gem(b) { const g = Q.G.gem && Q.G.gem[b.id]; if (!g) return ""; const a = rb().check(b.id, X, NOW()), z = rb().check(b.id, Q.G.X, NOW()), s = v => JSON.stringify([v.asof, v.at || "", v.head, v.c, v.hit]); return s(a) === s(z) ? note(g, `${a.at || `${Math.floor(a.asof / 100) % 100}/${a.asof % 100}`} 종가로 실제로 받은 답`) : ""; }
  const note = (g, s) => `<div class="gd-m"><p>Gemini 설명${s ? ` <small>${E(s)}</small>` : ""}</p>${g.map(t => `<p>${E(t)}</p>`).join("")}</div>`;
  function post(q, html) { pageCss(); if (!kit.AI.open) kit.open(); robots(false); const id = String(++seq); ANS.set(id, html); const a = kit.push(q, () => `<div class="ai-a"><rb-box data-a="${id}"></rb-box></div>`); return a.querySelector("rb-box"); }
  const setCtx = b => { ctx = b; if (!chip) return; chip.hidden = !b; if (b) chip.firstChild.textContent = `${b.name} 따라하는 중`; };
  const robotOf = id => L[0] && L[0].B[id];
  function ask0(q, a) { post(q, () => paras(a)); } function ask(q, a) { if (kit) ask0(q, a); }
  function follow(b, on) {
    save("rb-follow", fol); if (on === false) { if (ctx && ctx.id === b.id) setCtx(null); return; } if (!kit) return;
    setCtx(b); post(`${b.name}, 오늘 따라 해 볼래요`, () => rb().follow(b, X, NOW(), cash) + gem(b) + chips(b));
  }
  function talk(t, k, b) {
    const last = L[0].answer("last", b)[1], easy = k === "ez", a = rb().reply(easy ? "why" : k || rb().kind(t), b, X, NOW(), cash, last), box = post(t, () => paras(a) + '<div class="gm"></div>' + chips(b));
    if ((easy || !k) && kit.GM.ready() && !kit.mine(t)) explain(t, b, a, box);
  }
  /* 직접 적은 질문만 Gemini로 보낸다. 넘기는 것은 규칙 결과뿐이고, 사실에 없는 숫자·종목·권유가 든 문장은 버린다. 실패하면 위의 규칙 답이 그대로 남는다 */
  function explain(t, b, a, box) {
    const k = rb().check(b.id, X, NOW()), f = ["[질문의 답]", ...a.map(x => "- " + x), ...rb().facts(b, k, cash, false)], g = box.shadowRoot.querySelector(".gm"); g.innerHTML = '<div class="gd-m"><p>Gemini가 설명을 쓰고 있어요</p></div>';
    kit.send("", { q: t, facts: f.join("\n"), lang: "ko" }, 27000).then(r => {
      const T = r.answerable === false ? [] : [r.lead, ...(r.points || []).map(p => p.text)].filter(Boolean).flatMap(x => String(x).split(/(?<=[.!?])\s+/)), ok = rb().vet(T, f, allStocks().map(s => s.name).filter(n => n && n.length > 2)); g.innerHTML = ok.length ? note(ok) : "";
    }).catch(() => { g.innerHTML = ""; });
  }
  function answerClick(e) {
    const q = s => e.target.closest(s); let x;
    if (x = q("[data-gq]")) { const b = robotOf(x.dataset.b); if (b) talk(x.textContent, x.dataset.gq, b); }
    else if (x = q("[data-gc]")) { cash = +x.dataset.gc; const f = x.closest("[data-gf]"), r = this; f.outerHTML = rb().follow(robotOf(f.dataset.gf), X, NOW(), cash); const n = r.querySelector(`[data-gc="${cash}"]`); if (n) n.focus({ preventScroll: true }); }
  }
  /* 적은 질문: 따라 하는 로봇이 있고, 다른 종목 이야기가 아니며, 규칙으로 답할 수 있는 말일 때만 여기서 답한다. 나머지는 기존 비서로 간다 */
  function typed(t) {
    if (!kit || !Q) return false; robots(false); if (!ctx || !rb().kind(t)) return false;
    const hit = rb().check(ctx.id, X, NOW()).hit.map(h => h[1]); if (kit.namesIn(t).some(s => !hit.includes(s.ticker))) return false; talk(t, null, ctx); return true;
  }
  const robots = on => { if (!P || !view) return; P.classList.toggle("rb-on", !!on); P.querySelector(".ai-h h2").textContent = on ? "모의매매 로봇" : "AI 비서"; };

  function pageCss() {
    if (document.getElementById("rbCss")) return; const s = document.createElement("style"); s.id = "rbCss";
    s.textContent = `rb-box{display:block}rb-box[hidden]{display:none}.rb-t{display:flex;gap:2px;margin:2px 0 14px;padding:3px;border-radius:12px;background:var(--surface2)}.rb-t button{flex:1;min-height:40px;border:0;border-radius:10px;background:none;color:var(--muted);font:inherit;font-size:14.5px;font-weight:600;letter-spacing:-.02em;cursor:pointer}.rb-t button[aria-selected=true]{background:var(--surface);color:var(--cx-ac);box-shadow:0 1px 3px rgba(20,40,80,.12)}html[data-theme=dark] .rb-t button[aria-selected=true]{background:var(--cx-soft)}.rb-in .rb-t{display:none}.rb-in .hx-sh>:not([data-hx=robot]),.rb-in [data-hx=robot]>summary,.rb-in>:not(.hx-sh){display:none!important}.rb-in [data-hx=robot]{border:0}
.rb-m,.gd-c{--ac:#3565b0;--soft:#eef4fc;--ln:#dfe7f2;--mt:#566170}html[data-theme="dark"] :is(.rb-m,.gd-c){--ac:#a9d4ff;--soft:#22304a;--ln:#33435e;--mt:#b3bfd0}
.ai-p .rb-m{flex:none;display:flex;align-items:center;gap:9px;margin:0 16px 10px;padding:6px 14px;min-height:52px;border:1px solid var(--ln);border-radius:15px;background:var(--soft);text-align:left;font-size:14px;width:calc(100% - 32px);line-height:1.4}.rb-m svg{width:20px;height:20px;color:var(--ac);flex:none}.rb-m b{font-weight:600;color:var(--ac);display:block}.rb-m span span{color:var(--mt);font-size:13.5px}.rb-m i{margin-left:auto;font-style:normal;color:var(--ac);font-weight:600;flex:none}
.gd-c{flex:none;display:flex;align-items:center;gap:8px;margin:0 16px 8px;padding:4px 6px 4px 14px;min-height:44px;border-radius:13px;background:var(--soft);color:var(--ac);font-size:14px;font-weight:600}.gd-c[hidden]{display:none}.ai-p .gd-c button{margin-left:auto;border:0;background:none;min-height:40px;padding:0 10px;color:var(--mt);font-weight:400}
.rb-v{display:none;flex:1;min-height:0;overflow:auto;overscroll-behavior:contain;padding:12px 16px 20px}.rb-on .rb-v{display:block}.ai-p .rb-bk{display:none;margin:0 2px 0 -12px}.ai-p.rb-on .rb-bk{display:grid}.ai-p.rb-on .ai-h h2{margin-left:0}
.ai-p.rb-on :is(.ai-l,.ai-c,.ai-k,.rb-m,[data-ai-new],[data-ai-set]){display:none}`; document.head.appendChild(s);
  }
  if (kit && P) {
    const IC = d => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`, btn = (c, d, h) => { const b = document.createElement("button"); b.type = "button"; b.className = c; b.dataset[d] = ""; b.innerHTML = h; return b; };
    pageCss();
    row = btn("rb-m", "robots", IC('<rect x="5" y="8" width="14" height="11" rx="3.5"/><path d="M12 8V4.5M9.5 13v1.5M14.5 13v1.5M2.8 12.5v3M21.2 12.5v3"/><circle cx="12" cy="3.6" r="1"/>') + "<span><b>모의매매봇</b><span>사이트 기능으로 모의로 사고팔아 봐요</span></span><i>투자 일지</i>");
    back = btn("rb-bk", "rbHome", IC('<path d="M15 5l-7 7 7 7"/>')); back.setAttribute("aria-label", "AI 비서로 돌아가기");
    chip = document.createElement("div"); chip.className = "gd-c"; chip.hidden = true; chip.innerHTML = '<span></span><button type="button" data-gx>그만하기</button>';
    view = document.createElement("div"); view.className = "rb-v"; air = document.createElement("rb-box"); tabs(view, air);
    P.querySelector(".ai-h").after(row); P.querySelector(".ai-h").prepend(back); P.querySelector(".ai-l").after(view); P.querySelector(".ai-f").before(chip);
    P.addEventListener("click", e => {
      const q = s => e.target.closest(s);
      if (q("[data-robots]")) { robots(true); view.scrollTop = 0; mount(air, { view: v => view.classList.toggle("rb-in", v !== "list"), top: () => { view.scrollTop = 0; } }); }
      else if (q("[data-rb-home]") || q("[data-ai-x]")) robots(false);
      else if (q("[data-gx]")) { if (ctx) { fol[ctx.id] = false; save("rb-follow", fol); } setCtx(null); L.forEach(v => { if (v.S.view === "bot") v.draw(); }); }
    });
    /* 창을 처음 열 때 오늘 한 줄: 지금 시장에 맞는 국면 통합 로봇의 규칙 확인 결과. 확인하지 못하면 기본 문구 그대로 둔다 */
    let warm = false; new MutationObserver(() => {
      if (P.hidden || warm) return; warm = true;
      setTimeout(() => guide().then(() => { const z = X || live(null); if (!z) return; const k = RobotGuide.check("r5", z, [0, 0]), t = { buy: `국면 통합 로봇 조건을 채운 종목이 ${k.hit.length}개 있어요`, wait: "오늘은 새로 사지 않고 지켜봐요" }[k.st]; if (t) row.querySelector("span span").textContent = t; }).catch(() => { }), 400);
    }).observe(P, { attributes: true, attributeFilter: ["hidden"] });
  }
  window.__robotUi = { help, ask: typed };
})();
