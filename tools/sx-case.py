#!/usr/bin/env python3
"""손절 추가 연구 — 그림에 쓸 실제 사례 고르기(읽기 전용). 보기 좋은 것을 고르지 않는다.
관심종목의 2022~2026 신호를 네 가지로 나누고, 각각 '선에 걸린 다음 날 시가부터 20거래일 수익'이 그 갈래의 가운데값에 가장 가까운 것을 시장마다 하나씩 뽑는다.
사용: python tools/sx-case.py --sx sx.pkl --vols vol.pkl --tab a/tab.pkl b/tab.pkl"""
import argparse
import importlib.util
import json
import os
import pickle
import sys

import numpy as np

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
_s = importlib.util.spec_from_file_location("sxl", os.path.join(ROOT, "tools/sx-lab.py")); A = importlib.util.module_from_spec(_s); sys.modules["sxl"] = A; _s.loader.exec_module(A); L = A.L
KIND = ("장중만 닿음", "종가로 깨졌다 3일 안 회복", "거래량 없이 깨지고 못 돌아옴", "거래량 붙어 깨지고 못 돌아옴")

ap = argparse.ArgumentParser(); [ap.add_argument(f"--{k}") for k in ("sx", "vols")]; ap.add_argument("--tab", nargs="+"); a = ap.parse_args()
W = {}
for v in json.load(open(os.path.join(ROOT, "signals.json"))).values():
    if isinstance(v, list): W.update({x["ticker"]: x.get("name") for x in v if isinstance(x, dict) and "ticker" in x})
E = pickle.load(open(a.sx, "rb"))["E"]; vol = pickle.load(open(a.vols, "rb")); S, _, _, _ = L.load(a.tab); rows = []
for j in np.flatnonzero((E["day"] >= 20220101) & (E["g"] < 6)):
    t = E["names"][E["tid"][j]]
    if t not in W or t not in vol: continue
    z = S[t]; e = int(E["e"][j]); n = len(z["C"]); buy = float(z["O"][e]); atr, l20, zn = (float(E[k][j]) * buy for k in ("atr", "l20", "zn")); ln = l20 - .5 * atr
    if not ln < buy: continue
    hit = np.flatnonzero(z["tv"][e:min(e + 60, n)] & (z["L"][e:min(e + 60, n)] <= ln))
    if not len(hit): continue
    d = e + int(hit[0])
    if d + 21 >= n: continue
    vd, vv = vol[t]; i = int(np.searchsorted(vd, z["day"][d])); pv = vv[max(0, i - 20):i]; pv = pv[pv > 0]
    if i >= len(vd) or vd[i] != z["day"][d] or len(pv) < 15: continue
    vr = float(vv[i] / pv.mean()); br = z["C"][d] < ln; back = bool((z["C"][d + 1:d + 4] >= ln).any()); k = 0 if not br else 1 if back else 3 if vr >= 1.5 else 2; rows.append((k, z["m"], j, t, e, d, vr, float(z["C"][d + 20] / z["O"][d + 1] - 1), ln, zn, atr, buy))
for k, nm in enumerate(KIND):
    for m in ("US", "KR"):
        R = [r for r in rows if r[0] == k and r[1] == m]
        if not R: print("CASE:" + json.dumps({"kind": nm, "m": m, "n": 0}, ensure_ascii=False)); continue
        med = float(np.median([r[7] for r in R])); _, _, j, t, e, d, vr, f, ln, zn, atr, buy = min(R, key=lambda r: (abs(r[7] - med), r[5])); z = S[t]; n = len(z["C"]); lo, hi = max(0, e - 22), min(n, d + 26); res = {}
        for q in ("지금 규칙", "지지선 종가", "지지선 3일", "거래량 지지선", "손절 없음"): x = int(E[f"d|{q}|60"][j]); res[q] = [round(float(E[f"r|{q}|60"][j]), 4), int(z["day"][e + x]) if x >= 0 else None]
        print("CASE:" + json.dumps({"kind": nm, "m": m, "n": len(R), "med": round(med, 4), "up": round(float(np.mean([r[7] > 0 for r in R])), 3), "t": t, "name": W[t], "g": A.GN[E["g"][j]], "buyday": int(z["day"][e]), "buy": round(buy, 4), "hit": int(z["day"][d]), "vr": round(vr, 2), "f20": round(f, 4), "line": round(ln, 4), "now": round(buy - 1.5 * atr, 4), "zone": None if not np.isfinite(zn) else round(zn - .5 * atr, 4), "res": res, "bars": [[int(z["day"][i])] + [round(float(z[q][i]), 4) for q in "OHLC"] for i in range(lo, hi)]}, ensure_ascii=False))
print("관심종목 신호", len(rows), "· 갈래별", [sum(r[0] == k for r in rows) for k in range(4)])
