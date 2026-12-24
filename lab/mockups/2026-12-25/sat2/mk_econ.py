"""시안용 econ.js 만들기 — 저장소의 econ.js는 그대로 두고, 고친 사본을 지정한 폴더에 쓴다.
   python3 lab/mockups/2026-12-25/sat2/mk_econ.py <출력 폴더>
   승인되면 같은 치환을 실제 econ.js에 적용한다(치환마다 '정확히 1곳' 검사 — 원본이 달라졌으면 멈춘다)."""
import os, sys
ROOT = "/home/user/stock-signals"; HERE = os.path.dirname(os.path.abspath(__file__)); OUT = sys.argv[1]
s = open(ROOT + "/econ.js", encoding="utf-8").read(); base = len(s.encode())
ui = open(HERE + "/sx2_ui.js", encoding="utf-8").read(); css = open(HERE + "/sx2.css", encoding="utf-8").read()
def rep(a, b, n=1):
    global s
    assert s.count(a) == n, (a[:70], s.count(a)); s = s.replace(a, b)
# 1) 보정 설명은 기존 문구를 그대로 옮긴다
a = s.index('${epHead("어떻게 보정했나요", "")}'); b = s.index('${epHead("실제 산업 통계와 맞춰 본 결과"'); corr = s[a:b].rstrip()
assert ui.count("/*KEEP:corr*/") == 1; ui = ui.replace("/*KEEP:corr*/", corr)
# 2) 대시보드 함수 교체(지도·월별 추세·원본 사진 함수는 그대로)
a = s.index("  function sxDash(alt) {"); b = s.index("  function satMap() {"); old_fn = b - a; s = s[:a] + ui + s[b:]
# 3) 상태 이름 — 기호와 글자를 같이 쓴다
rep('const SXS = { up: ["평년보다 높음", "▲"], in: ["평년 범위 안", "●"], dn: ["평년보다 낮음", "▼"], na: ["판정 불가", "–"] };',
    'const SXS = { up: ["이상 증가", "▲"], in: ["범위 내", "●"], dn: ["이상 감소", "▼"], na: ["판정 불가", "–"] };')
rep('<span><i class="sx-d up"></i>평년보다 높음</span><span><i class="sx-d in"></i>범위 안</span><span><i class="sx-d dn"></i>낮음</span><span><i class="sx-d na"></i>판정 불가</span>',
    '<span><i class="sx-d in"></i>● 범위 내</span><span><i class="sx-d up"></i>▲ 이상 증가 · ▼ 이상 감소</span><span><i class="sx-d na"></i>– 판정 불가</span>')
# 4) 같은 산업 카드를 다시 누르면 상세를 접는다
rep('else if (a === "sx") { S.sx = v; S.sy = null; }', 'else if (a === "sx") { S.sx = S.sx === v ? null : v; S.sy = null; }')
# 5) 카테고리 순서: 항만 → 지정학·뉴스 → 유동성 → 소비·고용·주택 → 에너지 → 위성 → 전력·산업 → 한국 수출입 → 출처
a = s.index("  const EPC = [\n"); b = s.index("]];\n", a) + 4
ent = [x.rstrip() for x in s[a:b].split("\n")[1:] if x.strip()]
ent = [x[:-2] if x.endswith("];") else x.rstrip(",") for x in ent]
key = lambda x: x.strip().split('"')[1]
ORDER = ["ship", "geo", "liq", "life", "fuel", "sat", "ind", "trade", "meta"]
assert sorted(map(key, ent)) == sorted(ORDER), list(map(key, ent))
ent.sort(key=lambda x: ORDER.index(key(x)))
s = s[:a] + "  const EPC = [\n" + ",\n".join(ent) + "];\n" + s[b:]
rep('["sat", "위성 관측", "산업권별 대기 변화, 평년 대비, 관측 지도"', '["sat", "위성 관측", "철강·석유화학·항만·원유 산업권의 이상 변화 감지"')
# 6) 카테고리를 펼치면 맨 위에 한 줄 브리핑(실패해도 본문은 그대로 보인다)
rep('${alt ? safe(() => EPP[k](alt)) : wait("alt")}</div>` : ""}</details>`',
    '${alt ? safe(() => (() => { try { return epBr(k, alt, D); } catch (e) { return ""; } })() + EPP[k](alt)) : wait("alt")}</div>` : ""}</details>`')
# 7) 스타일(기존 위성 스타일 뒤에 붙는다)
rep('.ep-sav{position:relative;', css + '.ep-sav{position:relative;')
os.makedirs(OUT, exist_ok=True); open(OUT + "/econ.js", "w", encoding="utf-8").write(s)
n = len(s.encode()); print(f"econ.js {base:,} → {n:,}바이트 ({n - base:+,}) · 대시보드 함수 {old_fn:,} → {len(ui.encode()):,} · 스타일 +{len(css.encode()):,}")
