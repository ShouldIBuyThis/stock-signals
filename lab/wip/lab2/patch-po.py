#!/usr/bin/env python3
"""수동 모의주문 목록: 매수 대기·보유 중·거래 완료 구분, 평가금액, 가격 막대, 수정. 채점 규칙(score·result·feed)은 건드리지 않는다."""
import sys
S = '/tmp/claude-0/-home-user-stock-signals/44897d7e-d377-5521-a287-9de9da5feee5/scratchpad'
s = open(S + '/wt-pz/paper-ui.js').read()


def sub(a, b):
    global s
    if s.count(a) != 1: sys.exit(f'자리 {s.count(a)}곳 — {a[:90]}')
    s = s.replace(a, b)


sub("  const HOST = new Set(); let OP = null, OLD = false;", "  const HOST = new Set(); let OP = null, OLD = false, LT = null;")
a = s.index("    const sum = !S.length ? \"\""); b = s.index("      ${pickHtml()}<div style=", a)
s = s[:a] + """    const G = { wait: on.filter(x => x.r.st === "wait"), hold: on.filter(x => x.r.st !== "wait"), done: done }, NM = { wait: "매수 대기", hold: "보유 중", done: "거래 완료" }; if (!LT || (!G[LT].length && S.length)) LT = ["hold", "wait", "done"].find(k => G[k].length) || "wait";
    const w = G.hold.filter(x => x.r.buy != null && (x.o.kr || x.o.fx)), fx = o => (o.kr ? 1 : o.fx), val = w.reduce((m, x) => m + (x.r.in + x.r.left * x.r.lastC) * fx(x.o), 0), paid = w.reduce((m, x) => m + x.r.buy * x.o.q * fx(x.o), 0), pr = paid ? (val / paid - 1) * 100 : 0, L = G[LT], show = LT === "done" && !OLD ? L.slice(0, 8) : L;
    const head = w.length ? `<div class="po-va"><small>보유 중인 주문의 지금 평가금액</small><b>${won(val)}</b><span class="${ud(pr)}">${pc(pr)} <small>(${val >= paid ? "+" : "−"}${won(Math.abs(val - paid))})</small></span></div>` : "";
    return `${head}${S.length ? `<div class="po-sg" role="tablist" aria-label="주문 상태">${Object.keys(G).map(k => `<button type="button" role="tab" data-po-tb="${k}" aria-selected="${k === LT}">${NM[k]}<i>${G[k].length}</i></button>`).join("")}</div>${last ? `<p class="po-s" style="margin:10px 0 0">${md(last)} 결과 · 산 주문 ${T.b} · 못 산 주문 ${T.n} · 익절 ${T.t} · 손절·정리 ${T.x}</p>` : ""}${show.map(row).join("")}${L.length > show.length ? `<div class="po-bs"><button type="button" class="po-bt" data-po-old>${L.length - show.length}건 더 보기</button></div>` : ""}` : `<p class="po-e">저장한 모의주문이 없어요.<br>종목 카드 아래 '모의주문 해보기'를 눌러 만들어 보세요.</p>`}
""" + s[b:]
# 한 줄에 가격 막대: 손절 — 매수 — 익절 사이 지금 가격
sub("<p>${say(o, r)}</p></button>${on ?", "${track(o, r)}<p>${say(o, r)}</p></button>${on ?")
sub("  function row(a) {", """  function track(o, r) {
    if (!open(r)) return ""; const s = stock(o.t), c = r.lastC || (o.bars.length ? o.bars[o.bars.length - 1][4] : s && s.price) || o.px, lo = Math.min(o.trig, c), hi = Math.max(o.t2, c), x = v => (v - lo) / (hi - lo || 1) * 100, b = x(o.buy), n = x(c), own = r.st !== "wait", m = (v, k, t) => `<i class="${k}" style="left:${x(v).toFixed(1)}%"></i>${t ? `<span class="${x(v) < 8 ? "l" : x(v) > 92 ? "r" : ""}" style="left:${x(v).toFixed(1)}%">${t}</span>` : ""}`;
    return `<div class="po-tk" role="img" aria-label="손절 감지 ${$p(o, o.trig)}, 매수 ${$p(o, o.buy)}, 지금 ${$p(o, c)}, 2차 익절 ${$p(o, o.t2)}"><u>${own ? `<em class="${c >= o.buy ? "up" : "dn"}" style="left:${Math.min(b, n).toFixed(1)}%;width:${Math.abs(n - b).toFixed(1)}%"></em>` : ""}${m(o.trig, "x", "손절")}${m(o.buy, "b", "매수")}${m(o.t1, "t", "")}${m(o.t2, "t", "익절")}</u><strong class="${n < 14 ? "l" : n > 86 ? "r" : ""}" style="left:${n.toFixed(1)}%">지금 ${$p(o, c)}</strong><q style="left:${n.toFixed(1)}%"></q></div>`;
  }
  function row(a) {""")
sub("""<button type="button" class="po-bt" data-po-cancel="${o.id}">주문 취소</button>` : ""}""", """<button type="button" class="po-bt" data-po-edit="${o.id}">수정</button><button type="button" class="po-bt" data-po-cancel="${o.id}">주문 취소</button>` : open(r) ? `<button type="button" class="po-bt" data-po-new="${E(o.t)}">나눠서 더 사기</button>` : ""}""")
# 수정: 같은 값으로 주문 창을 열고, 저장하면 이전 주문은 '취소함'으로 남긴다(기록은 지우지 않는다)
sub("    shell(); table().then(() => { if (F && F.t === t) paint(); }); paint();", "    if (pre && pre.ed) Object.assign(F, { ed: pre.ed, src: null, mode: \"me\", stop: String(pre.stop), t2: String(pre.t2), valid: pre.valid, hold: pre.hold });\n    shell(); table().then(() => { if (F && F.t === t) paint(); }); paint();")
sub("    toast(\"모의주문을 저장했어요\"); F = null;", "    const od = F.ed && load().o.find(x => x.id === F.ed), ch = od && !od.x && result(od).st === \"wait\"; if (ch) { od.x = new Date(now + 9 * 36e5).toISOString().slice(0, 10); put(); } LT = \"wait\";\n    toast(ch ? \"주문을 고쳤어요. 이전 주문은 취소로 남겼어요\" : \"모의주문을 저장했어요\"); F = null;")
sub("    if ((b = q(\"[data-po-cancel]\"))) {", "    if ((b = q(\"[data-po-tb]\"))) { LT = b.dataset.poTb; OP = null; const h = b.closest(\"[data-po-list],.po\"); refresh(); const n = h && h.querySelector(`[data-po-tb=\"${LT}\"]`); if (n) n.focus({ preventScroll: true }); return; }\n    if ((b = q(\"[data-po-edit]\"))) { const o = load().o.find(x => x.id === b.dataset.poEdit); if (o && result(o).st === \"wait\") start(o.t, { buy: o.buy, trig: o.trig, t1: o.t1, qty: o.q, stop: o.stop, t2: o.t2, valid: o.valid, hold: o.hold, ed: o.id }); return; }\n    if ((b = q(\"[data-po-cancel]\"))) {")
sub(".po-sum{margin:0;", """.po-va{padding:4px 0 14px}.po-va>small{display:block;font-size:13px;color:var(--muted)}.po-va>b{font-size:25px;font-weight:700;letter-spacing:-.03em;font-variant-numeric:tabular-nums}.po-va>span{margin-left:8px;font-size:15.5px;font-weight:600;white-space:nowrap}.po-va>span small{font-weight:500}
.po-sg{display:flex;gap:2px;padding:3px;border-radius:12px;background:var(--surface2)}.po-sg button{flex:1;min-height:42px;border:0;border-radius:10px;background:none;color:var(--muted);font:inherit;font-size:14.5px;letter-spacing:-.03em;white-space:nowrap;cursor:pointer}.po-sg i{margin-left:4px;font-style:normal;font-variant-numeric:tabular-nums}.po-sg button[aria-selected=true]{background:var(--surface);color:var(--ink);font-weight:600;box-shadow:0 1px 3px rgba(20,40,80,.12)}
.po-tk{grid-column:1/-1;position:relative;height:62px;margin:2px 0 4px}.po-tk u{position:absolute;left:0;right:0;top:31px;height:6px;border-radius:3px;background:var(--surface2);text-decoration:none}.po-tk u em{position:absolute;top:0;height:6px;border-radius:3px;background:var(--po-r);opacity:.75}.po-tk u em.dn{background:var(--po-u)}.po-tk u i{position:absolute;top:-3px;width:2px;height:12px;margin-left:-1px;border-radius:1px;background:var(--muted)}.po-tk u i.x{background:var(--po-u)}.po-tk u i.t{background:var(--po-r)}.po-tk u i.b{background:var(--ink)}.po-tk u span{position:absolute;top:11px;transform:translateX(-50%);font-size:12.5px;line-height:16px;color:var(--muted);white-space:nowrap}.po-tk strong{position:absolute;top:2px;transform:translateX(-50%);font-size:13px;font-weight:600;line-height:18px;white-space:nowrap;font-variant-numeric:tabular-nums}.po-tk .l{transform:none}.po-tk .r{transform:translateX(-100%)}.po-tk q{position:absolute;top:28px;width:12px;height:12px;margin-left:-6px;border-radius:50%;background:var(--ink);box-shadow:0 0 0 2.5px var(--surface);quotes:none}.po-tk q::before,.po-tk q::after{content:none}
.po-sum{margin:0;""")
sub('.po-sum{margin:0;', '.po-tl time{white-space:nowrap}.po-tl small{font-size:1em}.po-sum{margin:0;')
open(S + '/wt-lab/paper-ui.js', 'w').write(s)
print('모의주문 목록 고침 완료')
