"""시안용 — 정해 둔 사례의 신호일 기준 손절선(신호일까지의 자료만)과 일봉을 뽑는다(읽기 전용). 쓰는 법: xs-case.py vol.pkl 표… -- 티커:신호일 …"""
import importlib.util, json, os, pickle, sys
import numpy as np
R = os.path.dirname(os.path.dirname(os.path.abspath(__file__))); s = importlib.util.spec_from_file_location("xsl", os.path.join(R, "tools/xs-lab.py")); L = importlib.util.module_from_spec(s); sys.modules["xsl"] = L; s.loader.exec_module(L)
a = sys.argv[1:]; k = a.index("--"); V = pickle.load(open(a[0], "rb")); S, *_ = L.load(a[1:k])
for c in a[k + 1:]:
    t, d = c.split(":"); z = S.get(t)
    if z is None: print("없음", t); continue
    i = int(np.searchsorted(z["day"], int(d)))
    if z["day"][min(i, len(z["day"]) - 1)] != int(d): print("날짜 없음", c); continue
    v = V.get(t)
    if v is not None: m = dict(zip(v[0].tolist(), v[1].tolist())); v = np.array([m.get(int(x), 0.) for x in z["day"]])
    lv = L.levels(z, np.array([i]), v); q = range(max(0, i - 119), min(len(z["day"]), i + 50))
    print("CASE", json.dumps({"t": t, "s": int(d), "lv": [None if not np.isfinite(x[0]) else round(float(x[0]), 4) for x in lv], "b": [[int(z["day"][j])] + [round(float(z[c][j]), 4) for c in "OHLC"] + [None if v is None else int(v[j])] for j in q]}, ensure_ascii=False))
