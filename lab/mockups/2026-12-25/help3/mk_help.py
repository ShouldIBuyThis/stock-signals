#!/usr/bin/env python3
"""시안 전용(사이트 미반영) — 실제 help-ui.js에 '한 번에 한 항목만 펼치기'와 'STEP 영상 줄(펼친 뒤 재생할 때만 받기)'을 얹은 사본을 만든다.
   python3 lab/mockups/2026-12-25/help3/mk_help.py <출력 폴더>      (저장소 루트에서 실행 · 실제 help-ui.js는 읽기만 한다)"""
import sys, os
out = sys.argv[1]; s = open('help-ui.js', encoding='utf-8').read(); n0 = len(s.encode())

def rep(a, b):
    global s
    assert s.count(a) == 1, ('앵커가 하나가 아님', a[:50], s.count(a)); s = s.replace(a, b)

# 1) 한 번에 한 항목만: 같은 단계의 다른 줄을 닫고(닫을 때 안쪽도 같이 닫음), 누른 줄이 화면에서 밀리지 않게 스크롤을 맞춘다. STEP 영상 줄은 펼칠 때 목록(hv-list.js)만 받는다.
rep('''  document.addEventListener("toggle", e => { const d = e.target; if (d && d.open && d.getAttribute && d.getAttribute("data-hx") === "A") loadDash(); }, true);
''', '''  document.addEventListener("toggle", e => { const d = e.target; if (d && d.open && d.getAttribute && d.getAttribute("data-hx") === "A") loadDash(); }, true);
  /* 한 번에 한 항목만 펼친다 — 같은 단계에서 다른 줄을 열면 먼저 열려 있던 줄은 닫는다. 닫힐 때는 안쪽에 열어 둔 것도 같이 닫아, 다시 열면 접힌 상태로 시작한다.
     위쪽 줄이 닫히며 누른 줄이 화면 밖으로 밀리지 않게, 누른 줄의 화면 위치를 그대로 지킨다(스크롤 보정). */
  let hvP = null;
  const hvMount = () => {
    const get = () => hvP || (hvP = new Promise((ok, no) => { const sc = document.createElement("script"); sc.src = "hv-list.js?v=1"; sc.onload = ok; sc.onerror = () => { hvP = null; no(); }; document.head.appendChild(sc); }));
    get().then(() => { const el = document.getElementById("hxHv"); if (el && !el.dataset.on && window.hvList) { el.dataset.on = "1"; window.hvList(el); } }).catch(() => { });
  };
  document.addEventListener("toggle", e => {
    const d = e.target; if (!d || !d.matches || !d.matches("details")) return;
    const root = d.closest(".hx-sh"); if (!root) return;
    if (!d.open) { d.querySelectorAll("details[open]").forEach(o => { o.open = false; }); return; }
    const up = d.parentElement.closest("details"), top0 = d.getBoundingClientRect().top;
    root.querySelectorAll("details[open]").forEach(o => { if (o !== d && !o.contains(d) && o.parentElement.closest("details") === up) o.open = false; });
    const keep = () => { const dy = d.getBoundingClientRect().top - top0; if (Math.abs(dy) > 1) window.scrollBy(0, dy); };
    keep(); requestAnimationFrame(keep);
    if (d.getAttribute("data-hx") === "hv") hvMount();   /* 목록만 받는다. 재생 엔진·장면은 카드를 눌러 재생할 때 hv-list.js가 그 편만 받는다 */
  }, true);
''')

# 2) STEP 영상 줄 — 적중률 세 줄과 상세 도움말 사이(기존에 비워 둔 자리). 기본 접힘, 펼치기 전에는 아무 파일도 받지 않는다.
rep('''    if (rest.length) rows += `<p class="hx-g">상세 도움말</p>`''',
    '''    rows += `<p class="hx-g">영상으로 배우기</p>` + row("hv", `<span aria-hidden="true">▶ </span>STEP 영상`, "", "따라 하며 배우기", `<div class="hx-inner"><div id="hxHv"></div></div>`);
    if (rest.length) rows += `<p class="hx-g">상세 도움말</p>`''')

os.makedirs(out, exist_ok=True); open(os.path.join(out, 'help-ui.js'), 'w', encoding='utf-8').write(s)
print(f'help-ui.js {n0:,} → {len(s.encode()):,}바이트 (+{len(s.encode()) - n0:,})')
