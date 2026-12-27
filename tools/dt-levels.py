#!/usr/bin/env python3
"""단타 동적 익절 연구 ① 저항·지지·변동폭 붙이기(읽기 전용). 기준: docs/2026-12-27-daytrade-exit-prereg.md §3.

앞 연구의 매매표(ev.pkl)와 원본 일봉(raw.pkl)을 읽어, 사건마다 '신호일 종가까지' 알 수 있던 가격만 계산한다. 사이트 main.py hi_above·lo_below와 같은 식.
사용: python tools/dt-levels.py --ev /tmp/lab-data2 --raw /tmp/lab-data --out /tmp/dt [--selftest]
"""
import argparse
import importlib.util
import os
import pickle
import sys

import numpy as np
import pandas as pd

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
COL = ["R20", "R60", "R250", "S20", "S60", "ATR", "c0"]


def mod(n, f):
    sp = importlib.util.spec_from_file_location(n, os.path.join(ROOT, "tools", f)); m = importlib.util.module_from_spec(sp); sys.modules[n] = m; sp.loader.exec_module(m); return m


def levels(H, L, C):
    """날마다의 저항(종가보다 0.5% 넘게 위인 최근 n일 최고가)·지지·14일 평균 폭. 그날까지의 값만 쓴다."""
    h, l, c = pd.Series(H), pd.Series(L), pd.Series(C); o = {}
    with np.errstate(invalid="ignore"):
        for n in (20, 60, 250):
            x = h.rolling(n, min_periods=n).max().to_numpy(); o[f"R{n}"] = np.where(x > C * 1.005, x, np.nan)
        for n in (20, 60):
            x = l.rolling(n, min_periods=n).min().to_numpy(); o[f"S{n}"] = np.where(x < C * .995, x, np.nan)
    p = c.shift(1); tr = pd.concat([h - l, (h - p).abs(), (l - p).abs()], axis=1).max(axis=1); o["ATR"] = tr.rolling(14, min_periods=14).mean().to_numpy(); o["c0"] = C
    return np.stack([o[k] for k in COL], 1)


def build(T, raw, cut=None, only=None):
    B = mod("sfb", "sf-build.py"); E = T["E"]; out = np.full((len(E), len(COL)), np.nan); miss = 0
    for t, w in E.groupby("t").indices.items():
        o = raw["stocks"].get(t)
        if o is None or (only is not None and t not in only): miss += len(w); continue
        if cut is not None: o = {**o, "df": o["df"][[x.strftime("%Y-%m-%d") <= cut for x in o["df"].index]]}
        if cut is not None and len(o["df"]) < 130: miss += len(w); continue          # 자른 뒤 너무 짧은 종목(시험에서만 · 사건이 있었다면 아래 비교에서 다르다고 잡힌다)
        p = B.prep(o); d = p["d"]; X = levels(*(d[k].to_numpy(float) for k in ("High", "Low", "Close"))); at = {x: i for i, x in enumerate(p["day"])}
        for i in w:
            j = at.get(E["d"].iat[i])
            if j is None: miss += 1
            else: out[i] = X[j]
    return out, miss


def main():
    ap = argparse.ArgumentParser(); ap.add_argument("--ev", required=True); ap.add_argument("--raw", required=True); ap.add_argument("--out", required=True); ap.add_argument("--selftest", action="store_true"); a = ap.parse_args(); os.makedirs(a.out, exist_ok=True)
    T = pickle.load(open(os.path.join(a.ev, "ev.pkl"), "rb")); raw = pickle.load(open(os.path.join(a.raw, "raw.pkl"), "rb")); X, miss = build(T, raw); C0 = T["A"][:, 0, T["cols"].index("C")]
    ok = np.isfinite(X[:, 6]); bad = int((np.abs(X[ok, 6] / C0[ok] - 1) > 1e-9).sum()); print(f"사건 {len(X)} · 못 붙인 것 {miss} · 종가가 매매표와 다른 것 {bad}")
    print("있는 비율 " + " · ".join(f"{k} {np.isfinite(X[ok, i]).mean():.0%}" for i, k in enumerate(COL[:6]))); assert bad == 0 and miss < len(X) * .01
    if a.selftest:                                  # §9-1 뒤를 잘라도 같은가
        cut = "2023-06-30"; ts = sorted(T["E"]["t"].unique())[::9]; Y, _ = build(T, raw, cut=cut, only=set(ts)); w = (T["E"]["t"].isin(ts) & (T["E"]["d"] <= cut)).to_numpy(); n0 = {t: sum(x.strftime("%Y-%m-%d") <= cut for x in raw["stocks"][t]["df"].index) for t in ts if t in raw["stocks"]}; short = T["E"]["t"].map(lambda t: n0.get(t, 0) < 130).to_numpy() & w; w = w & ~short
        D = ~np.isclose(X[w], Y[w], equal_nan=True, rtol=1e-12); r = not D.any(); print(f"[시험 1] 뒤를 잘라도 같은가: {int(w.sum())}건 → {'통과' if r else '실패'} · 자른 뒤 130일이 안 돼 뺀 사건 {int(short.sum())}(종목 {T['E']['t'][short].nunique()})")
        if not r:
            q = np.flatnonzero(D.any(1)); e = T["E"][w].iloc[q]; print("다른 사건", len(q), "· 열별", dict(zip(COL, D.sum(0).tolist())), "· 종목", e["t"].value_counts().head(8).to_dict()); [print(" ", e["t"].iat[k], e["d"].iat[k], n0.get(e["t"].iat[k]), X[w][q[k]].tolist(), Y[w][q[k]].tolist()) for k in range(min(6, len(q)))]
        assert r and w.sum() > 100
    pickle.dump(X, open(os.path.join(a.out, "lev.pkl"), "wb"), protocol=4)


if __name__ == "__main__": main()
