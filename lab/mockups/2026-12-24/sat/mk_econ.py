import re, sys
SP = sys.argv[1]; s = open("/home/user/stock-signals/econ.js", encoding="utf-8").read()
ui = open(SP + "/sx/sx_ui.js", encoding="utf-8").read(); css = open(SP + "/sx/sx.css", encoding="utf-8").read()
def rep(a, b, n=1):
    global s
    assert s.count(a) == n, (a[:60], s.count(a)); s = s.replace(a, b)
rep('const FILES = { sum: "econ_summary.json", ', 'const FILES = { sum: "econ_summary.json", sz: "sat_zones.json", ')
rep('nuc: d => d && d.meta && d.meta.asof && d.us', 'sz: d => d && d.meta && d.zones && Array.isArray(d.themes) && d.map,\n                  nuc: d => d && d.meta && d.meta.asof && d.us')
rep('  function satMap() {', ui + '  function satMap() {')
m = re.search(r"    sat\(alt\) \{.*?\n    \},\n(?=    fuel\(alt\) \{)", s, re.S); assert m
s = s[:m.start()] + "    sat(alt) { return sxDash(alt); },\n" + s[m.end():]
rep('|| a === "es" || a === "ev") S[a] = v;', '|| a === "es" || a === "ev" || a === "sy") S[a] = v;\n    else if (a === "sx") { S.sx = v; S.sy = null; }')
rep('["sat", "위성 관측", "산업단지 야간 조명, 공장 열원, 야적장 면적"', '["sat", "위성 관측", "산업권별 대기 변화, 평년 대비, 관측 지도"')
rep('.ep-sav{position:relative;', css + '.sx-mo{display:block;margin-top:22px}\n.ep-sav{position:relative;')
open(SP + "/sx/econ.js", "w", encoding="utf-8").write(s); print("econ.js", len(s.encode()), "바이트 (+%d)" % (len(s.encode()) - len(open('/home/user/stock-signals/econ.js','rb').read())))
