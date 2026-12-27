#!/usr/bin/env python3
"""고점판독기 재연구 ③ 다른 방식으로 다시 계산(읽기 전용) — 뒤 결과·주봉/월봉·첫날 세기·대조군을 줄 단위 반복문으로 다시 구해 맞춰 본다.

그리고 일부러 심은 효과를 도구가 찾아내는지(심으면 통과, 안 심으면 0)도 본다. 수익률은 찍지 않는다.
사용: python tools/pk-check.py --raw /tmp/lab-data --data /tmp/pk
"""
import argparse
import importlib.util
import os
import pickle
import sys

import numpy as np
import pandas as pd

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


def mod(n, f):
    sp = importlib.util.spec_from_file_location(n, os.path.join(ROOT, "tools", f)); m = importlib.util.module_from_spec(sp); sys.modules[n] = m; sp.loader.exec_module(m); return m


def main():
    ap = argparse.ArgumentParser(); ap.add_argument("--raw", required=True); ap.add_argument("--data", required=True); a = ap.parse_args(); K = mod("pks", "pk-stats.py"); PB = mod("pkb", "pk-build.py")
    raw = pickle.load(open(os.path.join(a.raw, "raw.pkl"), "rb"))["stocks"]; T = pickle.load(open(os.path.join(a.data, "pk.pkl"), "rb")); g = np.random.default_rng(1); ix = {k: i for i, k in enumerate(T["blk"])}; io = {k: i for i, k in enumerate(T["out"])}; n = bad = wk = wb = 0
    for ti in g.choice(len(T["t"]), min(60, len(T["t"])), replace=False):
        t = T["t"][ti]; p = PB.B.prep(raw[t]); C, O = p["c"].tolist(), p["d"]["Open"].tolist(); day = [int(x.replace("-", "")) for x in p["day"]]; at = {x: i for i, x in enumerate(day)}; rows = np.flatnonzero((T["tid"] == ti) & T["use"]); br = p["bad"].tolist(); dts = pd.DatetimeIndex(p["day"])
        for r in g.choice(rows, min(25, len(rows)), replace=False) if len(rows) else []:
            i = at[int(T["di"][r])]; y = T["Y"][r]; N = len(C)
            def after(h, base, low=False):
                if i + h >= N or any(br[i + 1:i + h + 1]) or not base > 0: return float("nan")
                return (min(C[i + 1:i + h + 1]) if low else C[i + h]) / base - 1
            o1 = O[i + 1] if i + 1 < N else float("nan"); w = [after(5, o1), after(10, o1), after(20, o1), after(10, o1, True), after(20, C[i]), after(60, C[i], True), after(120, C[i], True), after(120, o1)]
            for u, v in zip(w, y[:8]): n += 1; bad += not (np.isclose(u, v, rtol=1e-4, atol=1e-6) or (u != u and v != v))
            s = pd.Series(C[:i + 1], index=dts[:i + 1])
            for how, kr, kb in (("W", "W_RSI", "W_BB"), ("M", "M_RSI", "M_BB")):                     # 직전에 끝난 주·달만
                lab = s.index.to_period("W-SUN" if how == "W" else "M"); z = s.groupby(lab).last(); z = z[z.index < lab[-1]]
                if len(z) < 40: continue
                wk += 2; m = z.rolling(20).mean().iloc[-1] + 2 * z.rolling(20).std(ddof=0).iloc[-1]; wb += bool(z.iloc[-1] > m) != bool(T["X"][r, ix[kb]]); full = pd.Series(C, index=dts); q = PB.PF._rsi(full.groupby(full.index.to_period("W-SUN" if how == "W" else "M")).last().to_numpy(), 14)[len(z) - 1]; wb += bool(q >= 75) != bool(T["X"][r, ix[kr]])
    print(f"뒤 결과 다시 계산: {n:,}개 중 다른 것 {bad} · 주봉·월봉 {wk:,}개 중 다른 것 {wb}"); assert bad == 0 and wb == 0
    S = K.Pk(T); e = 0; m = 0
    for k in "ABC":
        c = S.C[k]; L = K.combos(k)
        for z in g.choice(len(L), 25, replace=False):
            co = L[z]; got = S.fire(k, co).tolist(); lit = np.logical_and.reduce([c["X"][:, ix[b]] for b in co]); last = {}; want = []
            for i in np.flatnonzero(lit).tolist():
                t, p = int(c["tid"][i]), int(c["pos"][i])
                if t not in last or p - last[t] > K.GAP[k]: want.append(i)
                last[t] = p
            e += got != want; m += 1
        f = "x" if k == "A" else "y"; df = pd.DataFrame({"key": c["key"], "mo": c["mo"], "yr": c["yr"], "x": c[f]}); a1, n1, a2 = df.groupby(["key", "mo"])["x"].transform("mean"), df.groupby(["key", "mo"])["x"].transform("count"), df.groupby(["key", "yr"])["x"].transform("mean"); w = np.where(n1 >= 20, a1, a2); ok = np.isfinite(df["x"].to_numpy()); e += not np.allclose(w[ok], c[f + "_c"][ok]); m += 1
    print(f"첫날 세기·대조군 다시 계산: {m}개 중 다른 것 {e}"); assert e == 0
    c = S.C["A"]; i = S.fire("A", ("O_BBX", "C_W")); x0 = c["x"].copy(), c["x5"].copy(), c["x20"].copy(); r0 = [o for o in K.study(S, "A")["pass"] if set(o["combo"]) == {"O_BBX", "C_W"}]                                    # 심은 효과 찾기
    for f in ("x", "x5", "x20"): c[f] = c[f].copy(); c[f][i] = np.abs(c[f][i]) + .01
    r1 = [o for o in K.study(S, "A")["pass"] if set(o["combo"]) == {"O_BBX", "C_W"}]; c["x"], c["x5"], c["x20"] = x0; print(f"심은 효과: 심기 전 통과 {len(r0)}묶음 → 심은 뒤 {len(r1)}묶음"); assert len(r1) > len(r0)


if __name__ == "__main__": main()
