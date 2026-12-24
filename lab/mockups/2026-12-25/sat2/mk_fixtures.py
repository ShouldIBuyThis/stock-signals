"""시안용 위성 자료 만들기 — 저장소의 일별 기록과 판정 함수(tools/sat-zones-build.py compute)를 그대로 써서
   '그날까지의 자료만으로' 다시 계산한다(값을 지어내지 않는다). 출력은 지정한 폴더(저장소 밖).
   python3 lab/mockups/2026-12-25/sat2/mk_fixtures.py <출력 폴더>
   today  = 지금 자료(2026-12-15까지) + 갱신일·과거 이탈 빈도 두 칸만 추가
   a1·a2  = 실제 과거 이상 발생일(2026-11-03 감소형 · 2025-10-21 증가형)
   miss   = 시험 자료: 퍼미안·로테르담의 최근 100일 관측을 지운 것(자료 누락 화면 확인용 · 실제 상황 아님)"""
import importlib.util, json, os, sys
from datetime import date, timedelta
ROOT = "/home/user/stock-signals"; OUT = sys.argv[1]; os.makedirs(OUT, exist_ok=True)
sp = importlib.util.spec_from_file_location("b", ROOT + "/tools/sat-zones-build.py"); B = importlib.util.module_from_spec(sp); sp.loader.exec_module(B)
SZ = B._sz(); zones = [dict(zip(("key", "name", "region", "lat", "lon", "grade", "industry", "theme"), z)) for z in SZ.ZONES]; regname = {k: v[0] for k, v in SZ.REGIONS.items()}
D = B.read_daily(); days = sorted(D); cur = json.load(open(ROOT + "/backtest/sat_zones.json", encoding="utf-8"))
U = sorted({z for t in cur["themes"] if t["key"] in ("steel", "chem", "port", "oil") for z in t["zones"]})
at = lambda e, Dx=None: B.compute({t: v for t, v in (Dx or D).items() if t <= e}, zones, regname)
# 과거 이탈 빈도: 2025-01-07부터 주마다 그날까지의 자료로 다시 판정
W, d = [], date(2025, 1, 7)
while d.isoformat() <= days[-1]:
    Z = at(d.isoformat())["zones"]; W.append((d.isoformat(), [Z[k]["st"] for k in U])); d += timedelta(days=7)
def chk(e):
    w = [x for x in W if x[0] <= e]; j = sum(1 for _, s in w for x in s if x != "na"); o = sum(1 for _, s in w for x in s if x in ("up", "dn"))
    return dict(since=w[0][0], weeks=len(w), judged=j, out=o) if w and j else None
def put(name, e, run, Dx=None, fire=False, note=None):
    doc = at(e, Dx); doc["map"] = cur["map"]; doc["xc"] = cur["xc"]
    if fire and cur.get("fire"): doc["fire"] = cur["fire"]
    c = chk(e); doc["meta"]["run"] = run
    if c: doc["meta"]["chk"] = {"from": c["since"], "judged": c["judged"], "out": c["out"], "weeks": c["weeks"]}
    if note: doc["meta"]["fixture"] = note
    json.dump(doc, open(f"{OUT}/{name}.json", "w", encoding="utf-8"), ensure_ascii=False, separators=(",", ":"))
    st = {k: doc["zones"][k]["st"] for k in U}; hot = [(k, doc["zones"][k]["st"], doc["zones"][k]["pct"]) for k in U if st[k] in ("up", "dn")]
    print(name, e, "이상", hot, "불가", [k for k in U if st[k] == "na"], "chk", doc["meta"].get("chk"), os.path.getsize(f"{OUT}/{name}.json"))
    return doc
t = put("today", days[-1], "2026-12-24", fire=True)
t = json.loads(json.dumps(t)); JF = ("st", "pct", "T", "R", "raw", "norm", "rawpct", "n", "valid", "pri", "w7", "w30")      # 판정에 쓰는 칸은 모두 같아야 한다
same = all(t["zones"][k][f] == cur["zones"][k][f] for k in cur["zones"] for f in JF) and t["themes"] == cur["themes"]
mon = sum(1 for k in cur["zones"] for x, y in zip(t["zones"][k]["mon"], cur["zones"][k]["mon"]) if x != y)      # 월별 그래프 값의 소수 셋째 자리 반올림 차이만 허용
print("today == 현재 사이트 자료(판정 칸 전부):", same, "· 월별 값 반올림 차이", mon, "칸"); assert same and mon <= 4
put("a1", "2026-11-03", "2026-11-12"); put("a2", "2025-10-21", "2025-10-30")
cut = set(days[-100:]); Dm = {x: (dict(v, z={k: q for k, q in (v.get("z") or {}).items() if k not in ("pm", "rt")}) if x in cut else v) for x, v in D.items()}
put("miss", days[-1], "2026-12-01", Dx=Dm, fire=True, note="시험 자료 — 퍼미안·로테르담의 최근 100일 관측을 지움")
