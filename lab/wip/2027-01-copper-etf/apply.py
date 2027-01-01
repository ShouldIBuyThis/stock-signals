"""CPER·COPX·COPJ 추가. 사용: python cu3.py <폴더> [설명 파일]"""
import os, sys
R = sys.argv[1]
NOTE = open(sys.argv[2], encoding="utf-8").read() if len(sys.argv) > 2 else '    # CPER·COPX·COPJ: 2027-01-02 사용자 요청 — 구리 ETF 세 종(레버리지 아님).\n'
def edit(path, pairs):
    p = os.path.join(R, path); s = open(p, encoding="utf-8").read()
    for a, b in pairs:
        assert s.count(a) == 1, (path, s.count(a), a)
        s = s.replace(a, b)
    open(p, "w", encoding="utf-8").write(s); print("고침", path)
edit("main.py", [
    ('    "원자재·구리":   {"SCCO":"서던코퍼", "FCX":"프리포트맥모란"},\n',
     NOTE + '    "원자재·구리":   {"SCCO":"서던코퍼", "FCX":"프리포트맥모란",\n                      "CPER":"구리 원자재 ETF", "COPX":"구리 광산 ETF", "COPJ":"중소형 구리 광산 ETF"},\n'),
    ('"SCHD", "SPY", "DRAM", "AIPO",\n', '"SCHD", "SPY", "DRAM", "AIPO",\n    "CPER", "COPX", "COPJ",\n')])
edit("index.html", [('FCX:"프리포트맥모란",', 'FCX:"프리포트맥모란", CPER:"구리 원자재 ETF", COPX:"구리 광산 ETF", COPJ:"중소형 구리 광산 ETF",'),
    ('FCX:"원자재·구리",', 'FCX:"원자재·구리", CPER:"원자재·구리", COPX:"원자재·구리", COPJ:"원자재·구리",')])
edit("i18n-en.js", [("'프리포트맥모란': 'Freeport-McMoRan',", "'프리포트맥모란': 'Freeport-McMoRan', '구리 원자재 ETF': 'Copper ETF', '구리 광산 ETF': 'Copper Miners ETF', '중소형 구리 광산 ETF': 'Junior Copper Miners ETF',")])
edit("ai-data.js", [("|FCX=Freeport McMoRan/Freeport/프리포트 맥모란/프리포트|", "|FCX=Freeport McMoRan/Freeport/프리포트 맥모란/프리포트|CPER=Copper ETF/구리etf/구리값/구리시세/구리원자재|COPX=Copper Miners ETF/구리광산etf/구리광산|COPJ=Junior Copper Miners ETF/중소형구리/중소형구리광산/구리주니어|")])
edit("weekly.js", [('"원자재·금": "gold", "금융"', '"원자재·금": "gold", "원자재·구리": "copper", "금융"')])
edit("tools/opex-study.py", [('"원자재·금": "gold", "원자재·유가": "oil",', '"원자재·금": "gold", "원자재·구리": "copper", "원자재·유가": "oil",')])
