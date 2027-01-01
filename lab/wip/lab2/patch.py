#!/usr/bin/env python3
"""실험실 시안: 배포판 파일에 작은 고침만 얹는다(여러 번 돌려도 같다). 기록·산식·규칙 문장은 건드리지 않는다."""
import subprocess, sys
S = '/tmp/claude-0/-home-user-stock-signals/44897d7e-d377-5521-a287-9de9da5feee5/scratchpad'; W = S + '/wt-lab'
base = lambda f: subprocess.run(['git', '-C', W, 'show', 'HEAD:' + f], capture_output=True, text=True, check=True).stdout


def sub(s, L, f):
    for a, b in L:
        if s.count(a) != 1: sys.exit(f'{f}: 자리 {s.count(a)}곳 — {a[:80]}')
        s = s.replace(a, b)
    return s


# 1) 로봇 기록: 한 로봇의 한 부분만 그리는 방식을 더한다. 기존 그리기 함수는 그대로 부른다
f = 'robot-log.js'; s = base(f)
i = s.index("      CH.cv = {"); j = s.index("}] };", i) + 5; cv = s[i:j].strip()
s = sub(s, [
    ("    function draw(top) { if (opt.onView)", "    function draw(top) { if (opt.part) { el.innerHTML = VIEW[opt.part.k](B[S.bot]); charts(); return; } if (opt.onView)"),
    ("    const at = (a, q) => { let j = 0;", """    /* 실험실 카드에서 부르는 조각. 내용은 모두 위의 기존 함수가 만든다 */
    const curve = b => { const kr = b.id === 'dkr' || b.id === 'kd' || b.id === 'x3', w = kr ? '(원화)' : ''; """ + cv + """ return fig('cv', '계좌 전체 자산', `${b.name} 자산 흐름`); };
    const VIEW = {
      how: b => b.id === 'x4' ? X4.part('how', GX, opt.cross, S) : `<div data-how="${b.id}"><div>${how(b)}</div></div>${G ? `<div class="ad">${G.today(b, GX, S, GO)}${G.use(b, S, GO)}</div>` : ''}`,
      per: b => b.id === 'x4' ? X4.part('per', GX, opt.cross, S) : b.pr ? perTab(b) : dca(b) + perf(b),
      time: b => { if (b.id === 'x4') return X4.part('time', GX, opt.cross, S); const T = { time: ['매매 일지', time], hold: ['보유종목', hold], wait: ['대기 주문', wait] }; return `${curve(b)}<div class="sg tabs" role="tablist">${Object.keys(T).map(k => `<button type="button" role="tab" data-tab="${k}" aria-selected="${S.tab === k}">${T[k][0]}</button>`).join('')}</div><div role="tabpanel">${T[S.tab][1](b)}</div>`; },
      num: b => b.id === 'x4' ? X4.part('num', GX, opt.cross, S) : (b.pr && b.pr.wr ? fold('why', `승률 ${b.win}%는 어떻게 나왔나요?`, why(b)) : '') + (b.pr ? fold('pf', '지수를 꾸준히 이겼나요?', perf(b)) : ''),
      ask: b => `<div class="qs">${(b.id === 'x4' ? [['last', '최근 매매를 설명해 주세요']] : asks(b)).map(a => `<button type="button" data-ask="${a[0]}">${esc(a[1])}</button>`).join('')}</div>`,
      contest: () => contest(), perf: b => perf(b), dca: b => dca(b)
    };
    const at = (a, q) => { let j = 0;"""),
    ("    const go = id => { Object.assign(S,", "    const go = id => { if (opt.part) return (opt.onBot || (() => {}))(id); Object.assign(S,"),
    ("    draw(); return { S, draw, B, answer, open: go, one, tot };", "    if (opt.part) { S.view = 'part'; S.bot = opt.part.b; }\n    draw(); return { S, draw, B, answer, open: go, one, tot, nowOf, av, how: id => RULE[id], stat: STAT, short: SHORT };"),
], f)
open(f'{W}/{f}', 'w').write(s)

# 2) 네 신호 로봇 → 교차신호 로봇: 이름과 조각 내보내기만
f = 'robot-cross.js'; s = base(f)
s = sub(s, [
    ("name: '네 신호 로봇'", "name: '교차신호 로봇'"),
    ("  const last = C => {", """  /* 실험실 카드에서 부르는 조각 */
  const part = (k, X, C, S) => {
    if (k === 'time') return past(C, S).replace('<h3>모의매매 기록</h3>', '');
    if (k === 'per') return tab(C.res) + `<p class="s">${esc(C.note)}</p>`;
    if (k === 'num') return fold(S, 'tip', '이렇게 연습해 보세요', `<ul class="gd-u">${C.use.map(x => `<li>${esc(x)}</li>`).join('')}</ul>`);
    const T = today(X); return `<ol class="st">${[['고르기', G.P.x4.rule + ' 사요. 적중률은 10건 이상인 것만 써요.'], ['사기', '다음 거래일 시가에 한 종목 20%씩, 최대 5개를 사요.'], ['팔기', '산 날 뒤 5거래일째 종가에 팔아요. 익절·손절 주문은 없어요.']].map((x, i) => `<li data-i="${i + 1}"><b>${x[0]}</b><span>${esc(x[1])}</span></li>`).join('')}</ol>` + (T.length ? '' : '<p class="s">최근 3거래일 안에 매수신호가 켜진 종목이 없어요.</p>');
  };
  const last = C => {"""),
    ("  return { b, init, view, last, click, today, four };", "  return { b, init, view, last, click, today, four, part, tab, step, dots, HOW };"),
], f)
open(f'{W}/{f}', 'w').write(s)

# 3) 연결: 2탭 → 3탭. 목록·자동 탭은 lab-ui.js가 그린다
f = 'robot-ui.js'; s = base(f)
a = s.index("  /* ── '모의매매봇 | 나의 모의주문' 탭"); b = s.index("  /* ── 도움말 ── */"); s = s[:a] + """  /* ── 모의투자 실험실: 로봇 목록 | 수동 모의주문 | 자동 모의매매. 화면은 lab-ui.js ── */
  const ALLOC = "backtest/alloc_study.json", FWD = "backtest/robot-forward.json", LABS = [];
  let fwdP = null; const fwd = () => fwdP || (fwdP = get(RAW + FWD, { cache: "no-cache" }).then(r => r.json()).catch(() => get(FWD).then(r => r.json())).catch(() => null));
  /* 목록·자동 화면이 함께 쓰는 로봇 기록 도구 하나 */
  let core = null; const kern = () => { if (!core) { const d = document.createElement("div"); core = RobotLog.mount(d, Q.D, opts({ part: { b: "r1", k: "perf" } })); core.host = document.createElement("rb-box"); L.push(core); } return core; };
  const opts = o => Object.assign({ guide: Q.G, cross: Q.C, X, img: "robot-img/", follow: fol, put, toast: say, onAsk: ask, onJump: jump, onFollow: follow, onPut: () => save("rb-put", put), onEtf: etf }, o);
  function tabs(box) {
    const bar = document.createElement("div"); bar.className = "rb-t"; bar.setAttribute("role", "tablist"); bar.setAttribute("aria-label", "모의투자 실험실");
    bar.innerHTML = '<button type="button" role="tab" data-t="bots" aria-selected="true"><span>로봇 목록</span></button><button type="button" role="tab" data-t="hand" aria-selected="false"><i class="m">수동</i><span>모의주문</span></button><button type="button" role="tab" data-t="auto" aria-selected="false"><i class="a">자동</i><span>모의매매</span></button>';
    const P3 = {}; box.append(bar); ["bots", "hand", "auto"].forEach((k, i) => { const e = document.createElement(k === "hand" ? "div" : "rb-box"); e.hidden = i > 0; e.setAttribute("role", "tabpanel"); P3[k] = e; box.append(e); });
    const v = { bot: null, pick(k, bot) { bar.querySelectorAll("button").forEach(b => b.setAttribute("aria-selected", b.dataset.t === k)); Object.keys(P3).forEach(x => { P3[x].hidden = x !== k; }); if (k === "hand") poRun(() => window.PAPER.mount(P3.hand)); else show(k, bot); } };
    const show = (k, bot) => { const h = P3[k]; if (h._v) { if (k === "auto" && bot) h._v.choose(bot); return; } if (h._on) return; h._on = true; const w = dress(h, "an"); w.innerHTML = '<p style="padding:14px 0;color:#7d8896">매매 기록을 불러오고 있어요.</p>';
      Promise.all([all(), js("lab-ui.js", () => !!window.LabUI), fwd()]).then(a => { const el = dress(h, "rl lb"); if (Q.old) h.shadowRoot.querySelector(".th").insertAdjacentHTML("afterbegin", `<p class="ld">사이트의 오늘 값을 읽지 못해 ${Math.floor(Q.G.X.asof / 100) % 100}월 ${Q.G.X.asof % 100}일 값을 보여드려요.</p>`);
        const c = { D: Q.D, C: Q.C, X, F: a[2], core: kern(), log: (root, part) => RobotLog.mount(root, Q.D, opts({ part, onBot: id => v.pick("bots") || P3.bots._v.open(id) })), alloc: d => Promise.all([js("alloc-ui.js", () => !!window.AllocUI), json(ALLOC)]).then(z => AllocUI.mount(d, z[1], t => { const s = allStocks().find(x => x.ticker === t); return s ? s.name || t : t; })), toast: say, tab: v.pick, follow: id => { const b = kern().B[id]; fol[id] = true; follow(b); }, fx: () => { const f = typeof fxAt === "function" ? fxAt() : null; return f && f.r ? f.r : null; }, name: t => { const s = allStocks().find(x => x.ticker === t); return s ? s.name || t : t; } };
        h._v = LabUI[k](el, c); if (k === "auto" && bot) h._v.choose(bot); }).catch(e => { if (window.console) console.error("lab", e); h._on = false; const d = dress(h, "ld"); d.style.cssText = "padding:14px 0;color:#7d8896"; d.innerHTML = '기록을 불러오지 못했어요.<button type="button">다시 불러오기</button>'; d.querySelector("button").onclick = () => show(k, bot); }); };
    bar.addEventListener("click", e => { const b = e.target.closest("[data-t]"); if (b) v.pick(b.dataset.t); }); LABS.push(v); v.show = show; return v;
  }

""" + s[b:]
a = s.index("  let lab = null, box = null;"); b = s.index("  /* ── 사이트 안 이동 ── */"); s = s[:a] + """  let box = null;
  const headH = () => { const h = document.querySelector("header"); if (!h) return 0; const p = getComputedStyle(h).position; return p === "sticky" || p === "fixed" ? h.getBoundingClientRect().height : 0; };
  function help(el) {
    if (el.firstChild) return; pageCss(); if (!box) { box = document.createElement("div"); box.className = "rb-lab"; box._v = tabs(box); } el.appendChild(box); box.style.setProperty("--rl-top", headH() + "px"); box._v.show("bots"); quiet();
  }
  /* 실험실을 내려 읽는 동안 떠 있는 버튼이 글을 가리지 않게 잠깐 비킨다. 위로 올리면 바로 돌아온다 */
  let qOn = 0; function quiet() { if (qOn) return; qOn = 1; let y = scrollY, dn = false; addEventListener("scroll", () => { const d = scrollY - y; if (Math.abs(d) < 8) return; y = scrollY; const r = box && box.isConnected && box.getClientRects().length ? box.getBoundingClientRect() : null, t = !!r && d > 0 && r.top < innerHeight * .5 && r.bottom > innerHeight * .9; if (t !== dn) { dn = t; document.documentElement.classList.toggle("lab-rd", t); } }, { passive: true }); }

""" + s[b:]
# 옛 2탭 전용 조각은 더 쓰지 않는다
a = s.index("  function mount(host, o) {"); b = s.index("  /* ── 모의투자 실험실:"); s = s[:a] + s[b:]
s = sub(s, [
    (".rb-t{display:flex;gap:2px;margin:2px 0 14px;padding:3px;border-radius:12px;background:var(--surface2)}", ".rb-t{display:flex;gap:2px;margin:2px 0 14px;padding:3px;border-radius:12px;background:var(--surface2)}.rb-t i{flex:none;margin-right:5px;padding:1px 6px;border-radius:6px;font-style:normal;font-size:12px;font-weight:600;line-height:1.5}.rb-t i.m{background:#e9ecf0;color:#4d5866}.rb-t i.a{background:#e1f3e4;color:#3d5f47}html[data-theme=dark] .rb-t i.m{background:#39434f;color:#d3dae3}html[data-theme=dark] .rb-t i.a{background:#2c4435;color:#c4dfcc}@media (max-width:400px){.rb-t i{margin-right:4px;padding:1px 4px}}html.lab-rd .ai-tip{display:none!important}html.lab-rd .fab-ai,html.lab-rd #fabTop,html.lab-rd #fabWeek{transform:translateY(160px);transition:transform .2s}.rb-lab{padding-bottom:84px}"),
    (".rb-t button{flex:1;min-height:40px;", ".rb-t button{flex:1;display:flex;align-items:center;justify-content:center;white-space:nowrap;padding:0 4px;min-height:42px;"),
    (".rb-in .rb-t{display:none}.rb-in .hx-sh>:not([data-hx=robot]),.rb-in [data-hx=robot]>summary,.rb-in>:not(.hx-sh){display:none!important}.rb-in [data-hx=robot]{border:0}", ""),
    ("<b>모의매매봇</b><span>사이트 기능으로 모의로 사고팔아 봐요</span>", "<b>모의투자 실험실</b><span>로봇을 보고 모의로 사고팔아 봐요</span>"),
    ('"모의매매 로봇" : "AI 비서"', '"모의투자 실험실" : "AI 비서"'),
    ('view = document.createElement("div"); view.className = "rb-v"; air = document.createElement("rb-box"); tabs(view, air);', 'view = document.createElement("div"); view.className = "rb-v"; air = tabs(view);'),
    ('mount(air, { view: v => view.classList.toggle("rb-in", v !== "list"), top: () => { view.scrollTop = 0; } });', 'air.show("bots");'),
    ("L.forEach(v => { if (v.S.view === \"bot\") v.draw(); }); ", ""),
], f)
open(f'{W}/{f}', 'w').write(s)

# 4) 도움말 줄 이름
f = 'help-ui.js'; s = base(f)
s = sub(s, [('row("robot", "모의매매봇 · 나의 모의주문", "", "자동 매매 기록과 내가 만든 모의주문 결과를 봐요"', 'row("robot", "모의투자 실험실", "", "로봇 매매 기록을 보고 모의로 사고팔아 봐요"')], f)
open(f'{W}/{f}', 'w').write(s)
# 5) 원화 작은 글씨 10.5px → 12px
f = 'robot-ui.css'; s = base(f)
s = sub(s, [('.rl svg text.kw{font-size:10.5px', '.rl svg text.kw{letter-spacing:-.05em;font-size:12px')], f)
open(f'{W}/{f}', 'w').write(s)
print('고침 5개 완료')
