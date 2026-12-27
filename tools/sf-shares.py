#!/usr/bin/env python3
"""강한매수 실패 연구 — 분할 때 주식 수 자료가 어떻게 바뀌는지만 본다(수익률·신호는 계산하지 않는다).

r = log(분할 뒤 주식 수 중앙값 / 분할 전 중앙값) / log(분할 배수). 1이면 그날 공시된 수치 그대로, 0이면 안 바뀜(이미 소급 반영됐거나 늦게 바뀜).
사용: python -I tools/sf-shares.py --data /tmp/lab-data
"""
import argparse
import os
import pickle
import numpy as np
import pandas as pd


def main():
    ap = argparse.ArgumentParser(); ap.add_argument("--data", required=True); a = ap.parse_args()
    raw = pickle.load(open(os.path.join(a.data, "raw.pkl"), "rb")); rows = []
    for t, o in raw["stocks"].items():
        if o["grp"] != "주식" or not o.get("sh"): continue
        d = pd.to_datetime([x for x, _ in o["sh"]]); v = np.array([x for _, x in o["sh"]], float)
        for s, f in o["splits"]:
            if s < "2015-06-01" or not (f >= 1.2 or f <= .84): continue
            k = np.array([(x - pd.Timestamp(s)).days for x in d]); w = lambda lo, hi: v[(k > lo) & (k <= hi)]
            b = w(-120, -3); q = {"0~30일": w(0, 30), "30~90일": w(30, 90), "90~200일": w(90, 200), "200~400일": w(200, 400)}
            if not len(b): continue
            z = {n: (np.log(np.median(x) / np.median(b)) / np.log(f) if len(x) else np.nan) for n, x in q.items()}
            rows.append({"t": t, "m": "KR" if t.endswith((".KS", ".KQ")) else "US", "s": s, "f": f, **z})
    R = pd.DataFrame(rows); print("분할", len(R), R.groupby("m").size().to_dict(), "· 병합(배수<1)", int((R.f < 1).sum()))
    C = ["0~30일", "30~90일", "90~200일", "200~400일"]
    for m, g in [("전체", R), *R.groupby("m"), ("쪼갬 US", R[(R.m == "US") & (R.f > 1)]), ("병합 US", R[(R.m == "US") & (R.f < 1)]), ("쪼갬 KR", R[(R.m == "KR") & (R.f > 1)]), ("병합 KR", R[(R.m == "KR") & (R.f < 1)])]:
        for c in C:
            x = g[c].dropna()
            if len(x): print(f"{m:8} {c:9} n={len(x):3} · 1 근처(.7~1.3) {((x > .7) & (x < 1.3)).mean():.0%} · 0 근처(±.3) {(x.abs() <= .3).mean():.0%} · 그 밖 {((x.abs() > .3) & ((x <= .7) | (x >= 1.3))).mean():.0%}")
    z = R[(R["90~200일"].abs() <= .3)]; print("90~200일 뒤에도 안 바뀐 것", len(z)); print(z.head(40).round(2).to_string(index=False))
    z = R[(R["90~200일"].abs() > .3) & ((R["90~200일"] <= .7) | (R["90~200일"] >= 1.3))]; print("중간값", len(z)); print(z.head(25).round(2).to_string(index=False))


if __name__ == "__main__": main()
