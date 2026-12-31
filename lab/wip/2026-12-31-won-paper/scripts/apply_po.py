#!/usr/bin/env python3
"""모의주문 BETA 시안의 연결부. apply.py(원화 병기) 다음에 돌린다."""
import subprocess, sys
R = "/tmp/claude-0/-home-user-stock-signals/44897d7e-d377-5521-a287-9de9da5feee5/scratchpad/wt-kw/"; F = {}; bad = []
HEAD = {"tools/build-site.py", "tools/check-inline-js.py", ".github/workflows/site-check.yml", "help-ui.js"}
def get(f):
    if f not in F: F[f] = subprocess.run(["git", "-C", R, "show", "HEAD:" + f], capture_output=True, check=True).stdout.decode() if f in HEAD else open(R + f, encoding="utf-8").read()
    return F[f]
def rep(f, a, b, n=1):
    c = get(f).count(a)
    if c != n: bad.append((f, c, n, a[:90])); return
    F[f] = F[f].replace(a, b)
I, C, B = "index.html", "cart-ui.js", "robot-ui.js"
if "poOpen" in get(I): sys.exit("이미 붙어 있음 — apply.py부터 다시")
rep(I, "  x:'<path d=\"M6.5 6.5l11 11M17.5 6.5l-11 11\"/>',", "  aim:'<circle cx=\"12\" cy=\"12\" r=\"8.8\"/><circle cx=\"12\" cy=\"12\" r=\"4.6\"/><path d=\"M12 12v.1\" stroke-width=\"2.6\"/>',\n  x:'<path d=\"M6.5 6.5l11 11M17.5 6.5l-11 11\"/>',")
rep(I, "${detail}${cxExpand(open)}\n  </div>`;", "${detail}${poRow(cxExpand(open), poBtn(s))}\n  </div>`;", 2)
rep(I, """  const act = btn.dataset.act;
  if (act==="own"){""", """  const act = btn.dataset.act;
  if (act==="po"){ poOpen(tk); return; }
  if (act==="own"){""")
rep(I, "/* 카드별 '전체보기' — 처음 누를 때만", """/* 모의주문 BETA — 과녁 아이콘·장바구니·로봇 탭이 모두 paper-ui.js 하나를 쓴다. 누를 때(또는 알림을 켠 주문이 있을 때)만 받는다. 실제 주문이 아니고 신호·순위에는 쓰지 않는다. */
let poJs = null;
const poBtn = s => window.__LANG === "en" || s._benchmark || !["USD","KRW"].includes(s.currency) ? "" : `<button data-act="po" class="po-a" title="모의주문 만들기" aria-label="모의주문 만들기">${cxI("aim")}<span>모의주문</span></button>`;
function poLoad(){
  if (window.PAPER) return Promise.resolve();
  if (!poJs) poJs = new Promise((ok, no) => { const sc = document.createElement("script"); sc.src = "paper-ui.js?v=1"; sc.async = true;
    sc.onload = () => window.PAPER ? ok() : no(new Error("paper-ui")); sc.onerror = () => { poJs = null; sc.remove(); no(new Error("paper-ui")); }; document.head.appendChild(sc); });
  return poJs;
}
/* '자세히 보기'와 겹치지 않게 세 칸으로 나눈다(가운데 글자 자리는 그대로) */
const poRow = (x, b) => b ? `<div class="po-x">${x}${b}</div>` : x;
const poRun = f => poLoad().then(f).catch(e => { console.error(e); toast("모의주문을 불러오지 못했어요. 잠시 뒤 다시 눌러 주세요"); });
const poOpen = (t, pre) => poRun(() => window.PAPER.open(t, pre)), poList = () => poRun(() => window.PAPER.list());
const poCount = () => { try { return JSON.parse(localStorage.getItem("ss-paper")).o.filter(o => !o.hid).length; } catch(e){ return 0; } };
/* 알림을 켠 주문에 새 결과가 있으면 아래쪽에 한 줄로 알린다(이 기기 안에서만 채점) */
let poSaid = false;
function poNews(){
  if (poSaid || window.__LANG === "en") return; let raw = ""; try { raw = localStorage.getItem("ss-paper") || ""; } catch(e){} if (!raw.includes('"al":{')) return; poSaid = true;
  poLoad().then(() => { const n = window.PAPER.news(); if (!n.length || window.PAPER.isOpen()) return;
    const b = document.createElement("div"); b.className = "po-nw"; b.setAttribute("role", "status"); b.innerHTML = `<span>모의주문 결과가 ${n.length}건 나왔어요</span><button type="button" data-a>결과 보기</button><button type="button" data-b aria-label="닫기">${cxI("x")}</button>`;
    b.addEventListener("click", e => { if (e.target.closest("[data-a]")) poList(); if (e.target.closest("button")) b.remove(); }); document.body.appendChild(b);
  }).catch(() => {});
}
/* 카드별 '전체보기' — 처음 누를 때만""")
rep(C, """<div class="cu-out">${outHtml(s)}</div><div class="cu-g tall" data-g="plan"></div>""", """<div class="cu-out">${outHtml(s)}</div>${window.__LANG === "en" || !["USD", "KRW"].includes(s.currency) ? "" : `<div class="cu-po"><button type="button" data-cu-po>이 값으로 모의주문</button><button type="button" data-cu-pol>저장한 주문 <span data-pocnt>${poCount()}</span>건</button></div>`}<div class="cu-g tall" data-g="plan"></div>""")
rep(C, """    if ((b = q("data-cu-fill"))) {""", """    if (q("data-cu-po")) { const c = calc(mine().find(z => z.ticker === CU.tk)); poOpen(CU.tk, c.e || c.t || c.x || c.q ? { buy: c.e, t1: c.t, trig: c.x, qty: c.q } : null); return; } if (q("data-cu-pol")) { poList(); return; }
    if ((b = q("data-cu-fill"))) {""")
rep(I, ".s-tools button.cart.on{color:var(--buy)}", """.s-tools button.cart.on{color:var(--buy)}
.cx .po-x{display:grid;grid-template-columns:minmax(0,44px) minmax(max-content,1fr) 44px;align-items:center}.cx .po-x .expand{grid-column:2}.cx .cx-tl+.cx-pg+.po-x{border-top:1px solid var(--line);margin-top:8px}@media (min-width:600px){.cx .po-x{grid-template-columns:minmax(0,96px) minmax(max-content,1fr) auto}}
.cx .po-a{justify-self:end;display:inline-flex;align-items:center;justify-content:center;gap:4px;min-width:44px;height:40px;padding:0 9px;border:0;border-radius:11px;background:none;color:var(--cx-ac);font:inherit;font-size:12.5px;font-weight:600;letter-spacing:-.02em;cursor:pointer}.cx .po-a .cx-i{width:22px;height:22px}.cx .po-a:active{background:var(--cx-soft)}@media (max-width:599px){.cx .po-a span{display:none}}
.po-nw{position:fixed;left:50%;bottom:calc(84px + env(safe-area-inset-bottom));z-index:57;transform:translateX(-50%);display:flex;align-items:center;gap:4px;max-width:calc(100% - 32px);padding:4px 4px 4px 16px;border-radius:15px;background:var(--surface);color:var(--ink);box-shadow:0 6px 24px rgba(20,40,80,.2);font-size:14px;letter-spacing:-.02em}.po-nw span{white-space:nowrap}.po-nw button{min-width:40px;min-height:44px;padding:0 8px;border:0;background:none;color:var(--cx-ac);font:inherit;font-weight:700;white-space:nowrap;cursor:pointer}.po-nw button[data-b]{display:grid;place-items:center;color:var(--muted)}.po-nw svg{width:18px;height:18px}""")
rep(C, ".cu-fs{display:grid;", ".cu-po{display:flex;gap:8px;margin:12px 0 4px}.cu-po button{flex:1;min-width:0;min-height:44px;border:1px solid var(--mu-dv);border-radius:12px;background:none;color:var(--mu-t1);font:inherit;font-size:14px;font-weight:600;cursor:pointer}.cu-po button:first-child{border-color:transparent;background:var(--mu-sf);color:var(--mu-blue)}.cu-fs{display:grid;")
rep(I, """if (typeof console !== "undefined") console.error(e); }
  if (!silent) toast(`최신 데이터""", """if (typeof console !== "undefined") console.error(e); }
  setTimeout(poNews, 1200);
  if (!silent) toast(`최신 데이터""")
# 로봇 화면 — 기존 화면 위에 탭 한 줄만 더한다
rep(B, """  /* ── 도움말 ── */
  let lab = null;""", """  /* ── '로봇 일지 | 모의주문 BETA' 탭: 로봇 화면은 그대로 두고 위에 한 줄만 더한다 ── */
  function tabs(box, lab) {
    const bar = document.createElement("div"), pan = document.createElement("div"); bar.className = "rb-t"; bar.setAttribute("role", "tablist"); pan.hidden = true;
    bar.innerHTML = '<button type="button" role="tab" data-t="log" aria-selected="true">로봇 일지</button><button type="button" role="tab" data-t="po" aria-selected="false">모의주문 BETA</button>';
    const pick = k => { bar.querySelectorAll("button").forEach(b => b.setAttribute("aria-selected", b.dataset.t === k)); lab.hidden = k === "po"; pan.hidden = k !== "po"; if (k === "po") poRun(() => window.PAPER.mount(pan)); };
    bar.addEventListener("click", e => { const b = e.target.closest("[data-t]"); if (b) pick(b.dataset.t); }); box.append(bar, lab, pan); return { pick, bar };
  }

  /* ── 도움말 ── */
  let lab = null, box = null;""")
rep(B, """lab.className = "rb-lab"; } el.appendChild(lab);""", """lab.className = "rb-lab"; box = document.createElement("div"); tabs(box, lab); } el.appendChild(box);""")
rep(B, """air = document.createElement("rb-box"); view.appendChild(air);""", """air = document.createElement("rb-box"); tabs(view, air);""")
rep(B, "mount(air, { top: () => { view.scrollTop = 0; } });", """mount(air, { view: v => view.classList.toggle("rb-in", v !== "list"), top: () => { view.scrollTop = 0; } });""")
rep(B, "`rb-box{display:block}.rb-in .hx-sh", "`rb-box{display:block}rb-box[hidden]{display:none}.rb-t{display:flex;gap:2px;margin:2px 0 14px;padding:3px;border-radius:12px;background:var(--surface2)}.rb-t button{flex:1;min-height:40px;border:0;border-radius:10px;background:none;color:var(--muted);font:inherit;font-size:14.5px;font-weight:600;letter-spacing:-.02em;cursor:pointer}.rb-t button[aria-selected=true]{background:var(--surface);color:var(--cx-ac);box-shadow:0 1px 3px rgba(20,40,80,.12)}html[data-theme=dark] .rb-t button[aria-selected=true]{background:var(--cx-soft)}.rb-in .rb-t{display:none}.rb-in .hx-sh")
for f, a in (("tools/build-site.py", '"full-ui.js", '), ("tools/check-inline-js.py", '"full-ui.js", ')): rep(f, a, a + '"paper-ui.js", ', get(f).count(a))
rep(".github/workflows/site-check.yml", "          BROWSER=webkit node tools/test-press.js\n", "          BROWSER=webkit node tools/test-press.js\n          node tools/test-paper-ui.js\n          BROWSER=webkit node tools/test-paper-ui.js\n")
rep(".github/workflows/site-check.yml", "      - 'full-ui.js'\n", "      - 'full-ui.js'\n      - 'paper-ui.js'\n", get(".github/workflows/site-check.yml").count("      - 'full-ui.js'\n"))
if bad:
    for b in bad: print("❌", b)
    sys.exit(1)
for f, s in F.items(): open(R + f, "w", encoding="utf-8").write(s)
print("붙임", list(F))
