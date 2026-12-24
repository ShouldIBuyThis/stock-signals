#!/usr/bin/env python3
"""sat_zones.json 에 지도 윤곽·교차검증 요약·열원 7일 집계(모두 실제 실행 결과)를 붙인다. 시안 전용."""
import json, sys, os
SP = sys.argv[1]; p = SP + "/sx/sat_zones.json"
d = json.load(open(p, encoding="utf-8"))
d["map"] = json.load(open(SP + "/sx/geo/eastasia.json"))
x = json.load(open(SP + "/an/xcheck.json", encoding="utf-8"))
pick = [("중국 5권역 NO2", "중국 산업생산(세계은행)"), ("중국 5권역 NO2", "중국 수출(세계은행)"), ("중국 5권역 NO2", "구리 선물 전년비"),
        ("철강 4지역 ÷ 권역", "열연강판 선물 전년비"), ("철강 4지역 ÷ 권역", "철광석 선물 전년비"),
        ("철강 4지역 ÷ 권역", "철강·금속 3개월 뒤 수익률"), ("중국 5권역 NO2", "반도체 3개월 뒤 수익률"), ("중국 5권역 NO2", "2차전지·배터리 3개월 뒤 수익률")]
rows = []
for a, b in pick:
    r = next(q for q in x["rows"] if q["a"] == a and q["b"] == b)
    rows.append(dict(a=a.replace("NO2", "NO₂"), b=b, n=r["n"], r0=r["r"].get("0"), lead=r["r"].get("1"), lag=r["r"].get("-1"),
                     best=r["best"], rb=r["r"].get(str(r["best"]))))
d["xc"] = dict(rows=rows, wb_last=x["wb_last"], note="월별 전년 같은 달 대비 변화율끼리의 상관계수(−1~+1). 0.3 안팎은 약한 관계예요.")
# NASA FIRMS 무키 7일 CSV(2026-12-17~24) — 지역 상자(약 ±0.06°) 안 열 감지 건수 · 복사력 합(MW) · 잡힌 날 수. tools/source-probe5.py firms 실행 결과
d["fire"] = dict(span="2026-12-17~12-24", rows=[["탕산 첸안(서우강)", 12, 19.1, 5, 0, 0], ["상하이 바오산(바오스틸)", 6, 8.8, 2, 1, 0.8],
                                               ["탕산 차오페이뎬(서우강 징탕)", 5, 9.9, 5, 5, 6.1], ["탕산 펑난(종헝)", 3, 7.1, 2, 4, 10.8]],
                 zero="반도체·배터리·전자 조립 지역은 0~1건이에요.")
json.dump(d, open(p, "w", encoding="utf-8"), ensure_ascii=False, separators=(",", ":"))
print("저장", os.path.getsize(p), "바이트 · 지역", len(d["zones"]), "· 테마", len(d["themes"]))
