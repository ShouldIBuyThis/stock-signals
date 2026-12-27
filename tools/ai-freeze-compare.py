#!/usr/bin/env python3
"""고정 전후 대조(읽기 전용 · 로그만) — 같은 가격·같은 통계로 학습을 한 번 하고, 자동 선택과 고정 선택의 결과를 나란히 비교한다."""
import json, os, sys, importlib.util, tempfile
HERE = os.path.dirname(os.path.abspath(__file__))
sp = importlib.util.spec_from_file_location("lq", os.path.join(HERE, "liquidity-research.py")); L = importlib.util.module_from_spec(sp); sp.loader.exec_module(L)
LR, AF = L.LR, L.AF
box = {}
orig = LR.research_market
def both(M, names):
    keep = L.run_models_v2(M, LR.transformed(M))
    LR.run_models = lambda *_: keep                      # 학습은 한 번만 — 점수가 같으므로 차이는 선택에서만 나온다
    fz, LR.FREEZE = LR.FREEZE, {}
    a = orig(M, names)
    LR.FREEZE = fz
    b = orig(M, names)
    box[M["mkt"]] = (a, b)
    return b
LR.research_market = both
t = tempfile.mkdtemp()
sys.argv = ["x", "--repo", ".", "--out", t + "/o.json", "--forward-out", t + "/f.json", "--versions-out", t + "/v.json"]
L.main()
new, old = json.load(open(t + "/o.json")), json.load(open("backtest/liquidity-research.json"))
same = lambda x, y: json.dumps(L.ED.clean(x), sort_keys=True, default=str) == json.dumps(L.ED.clean(y), sort_keys=True, default=str)
print("===== 고정 전후")
for m, (a, b) in box.items():
    A, B = a[0], b[0]
    print(m, "모델별 성적 전부 같음", same(A["models"], B["models"]), "· 기준선 같음", same(A["baselines"], B["baselines"]))
    for f in A["display"]:
        print("  ", f, "자동", A["display"][f], "| 고정", B["display"][f], "| 선택표 같음", same(A["selected"][f], B["selected"][f]))
U, O = new["markets"]["us"], old["markets"]["us"]
s = lambda x: {k: x["selected"]["composite2"]["60"]["test"].get(k) for k in ("n", "hit_abs", "hit_exc", "exc", "q_bh", "h1_abs", "h2_abs")}
print("커밋된 결과", O["live_date"], s(O)); print("고정 재계산", U["live_date"], s(U))
r = lambda x: [(z["rank"], z["name"], z["picked"]) for z in x["live"]["composite2"]["rows"]]
print("순위(커밋)", r(O)); print("순위(고정)", r(U)); print("관망", O["live"]["composite2"]["abstain"], U["live"]["composite2"]["abstain"])
print("버전 기록", json.dumps(json.load(open(t + "/v.json"))["versions"][-1], ensure_ascii=False))
