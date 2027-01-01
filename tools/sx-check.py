#!/usr/bin/env python3
"""손절 추가 연구 — 독립 재계산(읽기 전용). 신호를 무작위로 골라 하루씩 반복문으로 같은 규칙을 다시 계산하고 저장된 값과 대조한다.
사용: python tools/sx-check.py --sx sx.pkl --divs div.pkl --vols vol.pkl --tab a/tab.pkl b/tab.pkl [--n 2500]"""
import argparse
import importlib.util
import math
import os
import pickle
import sys

import numpy as np

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
_s = importlib.util.spec_from_file_location("sxl", os.path.join(ROOT, "tools/sx-lab.py")); A = importlib.util.module_from_spec(_s); sys.modules["sxl"] = A; _s.loader.exec_module(A); L, X = A.L, A.X
HEAD = {"US": "SPY", "KR": "069500.KS"}


def one(z, e, hold, k, atr, l20, zn, V, gap, tk):
    """한 번의 매매를 하루씩 따라간다. (받은 돈, 마지막 판 날, 반 판 날, 반 판 돈, 시가에 팔았나)"""
    O, H, Lo, C, tv = (z[q] for q in ("O", "H", "L", "C", "tv")); n = len(C); buy = float(O[e]); lim = np.broadcast_to(X.limit(z), n)
    under = lambda v: v if np.isfinite(v) and v < buy else buy - 1.5 * atr

    def vr(i):
        w = [float(v) for v in V[max(0, i - 20):i] if v > 0] if V is not None else []; return float(V[i]) / (sum(w) / len(w)) if len(w) >= 15 else 0.
    low = zn if "매물대" in k and np.isfinite(zn) else l20; a = under(low - .5 * atr); b = None; wait, vol, half, safe = None, None, False, None
    if k in ("지지선 종가", "매물대 종가"): wait = 0
    elif k == "지지선 3일": wait = 3
    elif k.startswith("거래량"): wait, vol = 3, 1.5
    elif k != "손절 없음":
        b = min(zn - .5 * atr if np.isfinite(zn) else math.inf, buy - 3 * atr, a)
        if k == "반씩": wait, half = 3, True
        else:
            vol = 1.5
            if "안전선" in k: safe = (max(buy - 4 * atr, 2e-6), max(buy - (4 + gap) * atr, 1e-6))
    if k == "손절 없음": a = -1.
    sell, sellhalf, late, since, touched, keep, got, hd, hp = False, False, False, None, None, 1., 0., -1, 0.
    for d in range(hold + 2):
        i = e + d
        if i >= n: break
        if not tv[i]:                                          # 거래가 없는 날도 기다린 날로 센다(마지막 종가가 아직 선 아래). 팔 수는 없다
            if since is not None and wait is not None and not sell and d < hold and d - since >= wait: sell, sellhalf = True, False
            continue
        o, h, l, c = float(O[i]), float(H[i]), float(Lo[i]), float(C[i])
        if sell or late: return got + keep * o, d, hd, hp, True
        if sellhalf and keep == 1: got += .5 * o; hp = .5 * o; hd = d; keep = .5; sellhalf = False
        if d > hold: return got + keep * o, d, hd, hp, True
        if safe:
            tr, st = safe; tick = float(tk)
            if touched is not None:
                if o >= st: return got + keep * o, d, hd, hp, True
                if h >= st + tick * .999: return got + keep * st, d, hd, hp, False
                if d - touched >= 3: late = True
            elif o <= tr:
                if o >= st: return got + keep * o, d, hd, hp, True
                touched = d
                if h >= st + tick * .999: return got + keep * st, d, hd, hp, False
            elif l <= tr: return got + keep * st, d, hd, hp, False
        if d == hold:
            if not (i > 0 and c <= float(C[i - 1]) * (1 - float(lim[i]))) and not late: return got + keep * c, d, hd, hp, False
            continue
        if c < a:
            new = since is None
            if new: since = d
            if wait is not None and d - since >= wait: sell = True
            if vol is not None and new and vr(i) >= vol: sell = True
            if half and new and keep == 1 and not sell: sellhalf = True
        else: since = None
        if b is not None and c < b: sell = True
        if sell: sellhalf = False
    return None


def run(E, div, vol, S, ix, n):
    q = np.sort(np.random.default_rng(11).choice(len(E["day"]), min(n, len(E["day"])), replace=False)); R = {}; bad = []; lo20 = [0, 0]
    for j in q:
        t = E["names"][E["tid"][j]]; z = S[t]; e = int(E["e"][j]); buy = float(z["O"][e]); atr, l20, zn = (float(E[k][j]) * buy for k in ("atr", "l20", "zn")); tk = np.broadcast_to(L.P.tick(z), len(z["C"]))[e]; V = None
        if t in vol:
            vd, vv = vol[t]; m = np.searchsorted(vd, z["day"]); m = np.minimum(m, len(vd) - 1); V = np.where(vd[m] == z["day"], vv[m], 0)
        lo20[0] += 1; lo20[1] += abs(float(np.min(z["L"][e - 20:e])) - l20) / l20 < 1e-4
        cb, cs = (np.broadcast_to(v, len(z["C"])) for v in X.cost(z)); I = ix[z["m"]]; tax = 1 - A.TAX[z["m"]]; d0, y0 = div.get(t, ((), ())); di, yi = div.get(HEAD[z["m"]], ((), ())); gap = L.GAP[z["kind"]]; day = z["day"]

        def cash(D, Y, dd, CC, d1, d2, w=1.):
            s = 0.
            for d, y in zip(D, Y):
                if d1 < d <= d2:
                    i = int(np.searchsorted(dd, d))
                    if i < len(dd) and dd[i] == d: s += w * y * float(CC[i - 1])
            return s * tax
        for hh in A.HS:
            for k in ["손절 없음"] + A.MAIN:
                v, y = float(E[f"r|{k}|{hh}"][j]), float(E[f"y|{k}|{hh}"][j])
                if not np.isfinite(v): continue
                o = one(z, e, hh, k, atr, l20, zn, V, gap, tk); c = R.setdefault(k, [0, 0, 0, 0, 0]); c[0] += 1
                if o is None: bad.append((t, int(E["day"][j]), k, hh, "안 팔림")); continue
                got, d, hd, hp, opn = o; rr = ((got - hp) * (1 - cs[e + d]) + (hp * (1 - cs[e + hd]) if hd >= 0 else 0)) / buy / (1 + cb[e]) - 1; w = .5 if hd >= 0 else 1.; yy = cash(d0, y0, day, z["C"], day[e], day[e + d], w) + (cash(d0, y0, day, z["C"], day[e], day[e + hd], .5) if hd >= 0 else 0); yy = yy / buy / (1 + cb[e]); g1, g2, g3 = abs(rr - v) < 2e-4 * (1 + abs(v)), abs(yy - y) < 2e-4, d == int(E[f"d|{k}|{hh}"][j]); c[1] += g1; c[2] += g2; c[3] += g3
                if not (g1 and g2 and g3): bad.append((t, int(E["day"][j]), k, hh, round(v, 4), round(rr, 4), round(y, 4), round(yy, 4), int(E[f"d|{k}|{hh}"][j]), d))
                x = float(E[f"x|{k}|{hh}"][j]); i0, i1 = np.searchsorted(I["day"], day[e]), np.searchsorted(I["day"], day[e + d], side="right") - 1
                if np.isfinite(x): p = float(I["O"][i1] if opn and I["day"][i1] == day[e + d] else I["C"][i1]); xx = (p + cash(di, yi, I["day"], I["C"], day[e], day[e + d])) / (float(I["O"][i0]) * (1 + X.IXC) / (1 - X.IXC)) - 1; c[4] += abs(xx - x) < 3e-4
                else: c[4] += 1
    print("다시 계산한 신호", len(q), "· 20일 저점 일치", lo20); print("방식: [건수, 수익, 배당, 판 날, 지수]", R); print("어긋남", len(bad), bad[:12]); return len(bad) <= .002 * sum(v[0] for v in R.values())


def again(E, reps=2000):
    """판정 숫자를 다른 방법으로 다시: 금액은 표로 새로 계산하고, p는 달 묶음을 통째로 다시 뽑아 잰다."""
    day = E["day"].astype(int); ym = day // 10000 * 12 + day // 100 % 100; g = E["g"]; r = np.random.default_rng(5); out = []; cut = ((20080101, 20161231), (20170101, 20211231), (20220101, 20261231))
    worst = lambda x: float(np.sort(x)[:max(1, int(np.ceil(len(x) * .05)))].mean())
    for hh, lag in ((20, 1), (60, 3), (252, 12)):
        bk = "손절 없음" if hh == 252 else "지금 규칙"
        for gi in range(6):
            cap = 500. if gi == 5 else 1000.; f = lambda k: (E[f"r|{k}|{hh}"].astype(float) + E[f"y|{k}|{hh}"]) * np.minimum(cap, 50 / E[f"w|{k}|{hh}"].astype(float))
            for k in A.MAIN:
                m, b = f(k), f(bk); q = (g == gi) & np.isfinite(m) & np.isfinite(b)
                if k.startswith(("거래량", "두 단계")): q &= E["vok"]
                p0 = q & (day <= cut[0][1]) & (day >= cut[0][0]); mu = min(1., worst(b[p0]) / worst(m[p0])); o = [A.GN[gi], hh, k, round(mu, 3)]
                for lo, hi in cut[1:]:
                    z = q & (day >= lo) & (day <= hi); d = m[z] * mu - b[z]; i = ym[z] - ym[z].min(); S1, N1 = np.bincount(i, d), np.bincount(i); T = len(S1); L0 = lag + 1; c = np.cumsum(np.r_[0, S1, S1[:L0]]), np.cumsum(np.r_[0, N1, N1[:L0]]); st = r.integers(0, T, (reps, -(-T // L0))); ss, nn = ((v[st + L0] - v[st]).sum(1) for v in c); o += [round(float(d.mean()), 3), round(float(((ss / np.maximum(nn, 1)) <= 0).mean()), 4)]
                out.append(o)
    return out


if __name__ == "__main__":
    ap = argparse.ArgumentParser(); [ap.add_argument(f"--{k}") for k in ("sx", "divs", "vols")]; ap.add_argument("--tab", nargs="+"); ap.add_argument("--n", type=int, default=2500); a = ap.parse_args()
    import json; S, _, _, ix = L.load(a.tab); E = pickle.load(open(a.sx, "rb"))["E"]; C = json.dumps(again(E), ensure_ascii=False); [print("C2:" + C[i:i + 3000]) for i in range(0, len(C), 3000)]; ok = run(E, pickle.load(open(a.divs, "rb"))["div"], pickle.load(open(a.vols, "rb")), S, ix, a.n); print("독립 재계산", "통과" if ok else "불일치"); sys.exit(0 if ok else 1)
