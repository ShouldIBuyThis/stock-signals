#!/usr/bin/env python3
"""시안 전용 — 떼어 낸 실제 화면 조각(board.html)과 추출 CSS(site.css 원본)를 받아 hv-s01.js · site.css · index.html을 만든다.
   python3 build-scene.py <조각이 있는 폴더> <출력 폴더>"""
import json, sys, re
SP, D = sys.argv[1], sys.argv[2]
html = open(SP + '/board.html', encoding='utf-8').read()
html = re.sub(r' title="[^"]*"', '', html)            # 누름 안내 풍선말은 영상에서 쓰지 않는다
JS = r'''/* STEP 01 매수 신호 읽기 — 장면 파일(시안 v2). 화면 조각은 2026-12-24 실제 '오늘의 신호' 화면에서 네 종목만 떼어 낸 것(수치 그대로).
   '오늘의 신호' 화면이 개편되면 이 파일의 html과 steps의 선택자만 바꾼다 — 엔진(hv-player.js)은 그대로. */
(function () {
  "use strict";
  var J = "[data-tk=JPM]", A = "[data-tk=AMAT]";
  (window.hvScenes = window.hvScenes || {})[1] = {
    tag: "예시 화면 · 2026-12-24 실제 화면값(일부 종목)",
    end: "색 → 검증 표시 → 평소와 비교·표본 → 매매 참고 순서로 봐요. 과거 통계이고 수익을 보장하지 않아요.",
    html: @@HTML@@,
    // i단계의 화면 상태(after = 누른 뒤). 되감기·건너뛰기를 해도 같은 상태가 나오게 매번 전부 정한다.
    set: function (p, i, after) {
      p.querySelector(J).open = (i === 2 && after) || i === 3 || i === 4;
      p.querySelector(A).open = i === 5 && after;
    },
    steps: [
      { t: "신호 찾기", d: 7000, f: ".sb-gh", hl: ".sb-gh", cap: "첫 화면 ‘오늘의 신호’에서 초록색 ‘반등 신호’ 묶음을 찾아요. 초록·파랑은 매수 쪽, 주황·빨강은 매도 쪽 신호예요." },
      { t: "검증 표시", d: 7500, f: ".sb-legend", hl: ".sb-legend", cap: "색보다 먼저 검증 표시를 봐요. ‘검증’은 과거 성적이 평소보다 나았던 신호, ‘평소 수준’은 평소와 비슷했던 신호예요." },
      { t: "종목 선택", d: 7500, f: J + " summary", hl: J + " summary", tap: J + " summary", f2: J, hl2: J, cap: "‘JPM 반등 강한매수’ 줄을 눌러 카드를 펼쳐요." },
      { t: "수치 확인", d: 9000, f: J + " .sb-nums", hl: J + " .sb-nums", z: 1.1, cap: "‘평소와 비교’를 봐요. 평소 적중 42%인데 이 신호는 59%였어요. 표본은 762건, 검증 완료예요." },
      { t: "해석", d: 8000, f: J + " .sb-act", hl: J + " .sb-act", z: 1.1, cap: "‘매매 참고’가 ‘매수 검토’예요. 사라는 뜻이 아니라, 과거 성적이 평소보다 나았다는 참고 표시예요." },
      { t: "비교", d: 9000, f: A + " summary", hl: A + " summary", tap: A + " summary", f2: A, hl2: A, cap: "같은 초록 묶음의 AMAT는 평소 상승 54%, 이 신호 53%로 평소 수준이라 ‘관망’이에요. 색이 같아도 수치가 다르면 판단이 달라져요." }
    ]
  };
})();
'''
open(D + '/hv-s01.js', 'w', encoding='utf-8').write(JS.replace('@@HTML@@', json.dumps(html, ensure_ascii=False)))
# site.css는 이제 재생되는 다섯 편(01·02·04·06·07)이 쓰는 규칙을 함께 담는다. 여기서 STEP 01 규칙만으로 덮어쓰면 다른 편이 깨지므로 --site-css를 줬을 때만 쓴다.
if '--site-css' in sys.argv:
    css = open(SP + '/site.css', encoding='utf-8').read()
    open(D + '/site.css', 'w', encoding='utf-8').write('/* 시안 전용 — 실제 사이트 index.html에서 이 화면 조각이 쓰는 규칙만 자동으로 뽑은 사본(실제 반영 때는 필요 없다) */\n' + css)
else:
    print('site.css는 그대로 뒀어요(다섯 편 공용). STEP 01 규칙만으로 다시 쓰려면 --site-css')
PAGE = r'''<!DOCTYPE html>
<html lang="ko" data-theme="light">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>도움말 STEP 영상 시안 v2 — 목록 + STEP 01·02·04·06·07</title>
<meta name="claude:search" content="주식 신호 사이트 도움말에 넣을 STEP 영상 시안 v2. 일곱 개의 카드 목록에서 STEP 01 카드를 누르면 실제 화면 조각 위에서 흰 장갑 커서가 누를 곳을 짚고 자막이 단계별로 설명하는 재생 화면이 열린다. 밝은·다크 모드 전환 단추가 있고, 튜토리얼·가이드 영상 프로토타입이라고도 부를 수 있다.">
<link rel="stylesheet" href="site.css">
<style>
body{margin:0;background:var(--bg);color:var(--ink);font-family:var(--font);-webkit-font-smoothing:antialiased}
.mk{max-width:1100px;margin:0 auto;padding:20px 16px 48px}
.mk-h{display:flex;align-items:flex-end;justify-content:space-between;gap:12px;margin:0 0 14px}
.mk-h h1{margin:0;font-size:19px;font-weight:800;letter-spacing:-.01em}.mk-h p{margin:3px 0 0;font-size:13px;color:var(--muted)}
.mk-th{flex:none;height:34px;padding:0 12px;border:1px solid var(--line);border-radius:999px;background:var(--surface);color:var(--ink);font:inherit;font-size:13px;font-weight:600;cursor:pointer}
.mk-n{margin:18px 0 0;font-size:12px;line-height:1.6;color:var(--muted)}
</style>
</head>
<body>
<main class="mk">
  <div class="mk-h"><div><h1>STEP BY STEP 영상</h1><p>카드를 누르면 재생돼요 · 한 편에 1분 안쪽</p></div><button type="button" class="mk-th" id="th">다크 모드</button></div>
  <div id="hv"></div>
  <p class="mk-n">시안 v2 — STEP 01·02·04·06·07이 재생돼요. 03(AI 비서)·05(전문가 모드·위성)는 준비 중이에요. 화면 속 수치는 2026-12-24 실제 화면값이에요.</p>
</main>
<script src="hv-list.js"></script>
<script>
hvList(document.getElementById("hv"));
document.getElementById("th").onclick=function(){var d=document.documentElement,k=d.dataset.theme==="dark";d.dataset.theme=k?"light":"dark";this.textContent=k?"다크 모드":"밝은 모드"};
</script>
</body>
</html>
'''
open(D + '/index.html', 'w', encoding='utf-8').write(PAGE)
