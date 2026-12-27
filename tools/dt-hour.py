#!/usr/bin/env python3
"""단타 동적 익절 연구 ⑤ 시간봉으로 순서대로 다시 돌리기(최근 2년 · 방향 참고). 기준: 사전 등록 §3·§5·§6. 야후 60분봉은 730일까지만 준다.

사용: python tools/dt-hour.py --ev /tmp/lab-data2 --lev /tmp/dt --out /tmp/dt [--bars 저장해 둔 hour.pkl]
"""
import argparse
import importlib.util
import os
import pickle
import sys
import time
from concurrent.futures import ThreadPoolExecutor

import numpy as np

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sp = importlib.util.spec_from_file_location("dts", os.path.join(ROOT, "tools/dt-sim.py")); Z = importlib.util.module_from_spec(sp); sys.modules["dts"] = Z; sp.loader.exec_module(Z); X, R = Z.X, Z.R
RULES = ["보유", "+3%", "+5%", "+7%", "저항 앞", "장중 저항 앞", "저항 추적", "VWAP 이탈", "+5% · VWAP 이탈"]


def fetch(t):
    import yfinance as yf
    for k in range(3):
        try:
            d = yf.Ticker(t).history(period="730d", interval="60m", prepost=False, auto_adjust=False)
            if len(d): break
        except Exception: pass
        time.sleep(1 + k)
    else: return t, None
    o = {}
    for i, r in zip(d.index, d[["Open", "High", "Low", "Close", "Volume"]].to_numpy(float)):
        if np.isfinite(r[:4]).all(): o.setdefault(int(i.strftime("%Y%m%d")), []).append(tuple(r))
    return t, o


def run(days, p, rule, line, r1, r2, ih, cb, cs, slip):
    """days = [[(시,고,저,종,거래량)…]…] 산 날부터. 같은 시간봉에 손절과 목표가 같이 닿으면 손절."""
    def goal():
        if rule[0] == "+": return [[p * (1 + int(rule[1]) / 100), 1., False]]
        rs = [r1, r2]
        if rule == "장중 저항 앞": z = sorted(x for x in (ih, r1, r2) if x and x > p * 1.005); rs = [z[0], next((x for x in z if x > z[0] * 1.01), None)] if z else []
        x = next((r * .997 for r in rs if r and r * .997 >= p * 1.01), None); near = x is not None and x < p * 1.05
        if rule in ("저항 앞", "장중 저항 앞"): return [[x if near else p * 1.05, 1., False]]
        if rule == "저항 추적": return [[x if near else p * 1.05, 1. if near else .5, True]] + ([[x, 1., False]] if not near and x is not None else [])
        return []
    G, left, money, out, nl = goal(), 1., 0., False, None; vw = "VWAP" in rule
    for k, bars in enumerate(days):
        pv = vv = 0.; above = False; c1 = cs[min(k, len(cs) - 1)]
        if nl is not None: line = max(line or -1, nl); nl = None
        for j, (o, h, l, c, v) in enumerate(bars):
            first = k == 0 and j == 0
            if out: return (money + left * o * (1 - c1)) / (p * (1 + cb)) - 1
            if line is not None and l <= line: return (money + left * (line if first else min(o, line)) * (1 - c1 - slip)) / (p * (1 + cb)) - 1
            for g in G:
                if g[1] and h > g[0] * 1.001:
                    q = min(left, g[1]); money += q * (g[0] if first else max(o, g[0])) * (1 - c1); left -= q; g[1] = 0
                    if g[2]: nl = p
                    if left <= 1e-12: return money / (p * (1 + cb)) - 1
            pv += (h + l + c) / 3 * v; vv += v; w = pv / vv if vv else c
            if vw and above and c < w: out = True
            above = c >= w
        last = bars[-1][3]
        if k == len(days) - 1: return (money + left * last * (1 - c1)) / (p * (1 + cb)) - 1


def main():
    ap = argparse.ArgumentParser(); ap.add_argument("--ev", required=True); ap.add_argument("--lev", required=True); ap.add_argument("--out", required=True); ap.add_argument("--bars"); a = ap.parse_args(); S = X.load(a.ev, a.lev); D = S.D; t0 = time.time()
    pool = (Z.entry(S, "정예", 6) | Z.entry(S, "정예", 1) | Z.entry(S, "교차3", 6)) & (D.di[:, 1] >= 20250106); ts = sorted(set(D.t[pool])); print("시간봉이 필요한 사건", int(pool.sum()), "· 종목", len(ts))
    if a.bars: B = pickle.load(open(a.bars, "rb"))
    else:
        with ThreadPoolExecutor(4) as ex: B = dict(ex.map(fetch, ts))
        pickle.dump(B, open(os.path.join(a.out, "hour.pkl"), "wb"), protocol=4)
    print("받은 종목", sum(v is not None for v in B.values()), f"· {time.time() - t0:.0f}초"); res = {(r, h, s): np.full(D.n, np.nan) for r in RULES for h in X.HOLDS for s in (None, "지지선")}; why = {"시간봉 없음": 0, "시가 다름": 0}; stops = S.stop("지지선", X.P0)
    for i in np.where(pool)[0]:
        b = B.get(D.t[i]); ds = [int(x) for x in D.di[i, 1:7]]
        if not b or ds[0] not in b: why["시간봉 없음"] += 1; continue
        p = S.p1[i]; o0 = b[ds[0]][0][0]
        if not D.buy[i, 1] or abs(o0 / p - 1) > .015: why["시가 다름"] += 1; continue
        f = p / o0; prev = [x for x in sorted(b) if x < ds[0]][-5:]; ih = max(h for x in prev for _, h, _, _, _ in b[x]) * f if len(prev) == 5 else None; days = [[(q[0] * f, q[1] * f, q[2] * f, q[3] * f, q[4]) for q in b[x]] for x in ds if x in b]; n1 = lambda x: float(x) if x == x and x < 1e17 else None
        for h, end in X.HOLDS.items():
            if any(x not in b for x in ds[:end]) or D.last[i] < end: continue
            for r in RULES:
                for s in (None, "지지선"): res[r, h, s][i] = run(days[:end], p, r, float(stops[i]) if s else None, n1(S.r1[i]), n1(S.r2[i]), ih, float(D.cb[i]), D.cs[i, 1:].tolist(), float(D.slip[i]))
    print("뺀 사건", why); G = Z.groups(S)
    for en in ("정예", "교차3"):
        for mn, m in Z.MK.items():
            for h, end in X.HOLDS.items():
                sel = pool & Z.entry(S, en, end) & ~G["레버리지"] & (np.ones(D.n, bool) if m is None else D.mk == m); b = res["보유", h, None]; line = []
                for r in RULES:
                    for s in (None, "지지선"):
                        x = res[r, h, s][sel]; q = np.isfinite(x)
                        if q.sum() < 10 or (r == "보유" and s is None): continue
                        c = R.clus(x - b[sel], D.mo[sel]); line.append(f"{r}{'+지지선 손절' if s else ''} {c[1] * 100:+.2f}{Z.st(c[2])}")
                x = b[sel]; x = x[np.isfinite(x)]
                if len(x) >= 10: print(f"- {en} {mn} {h}: {len(x)}건 보유 {x.mean() * 100:+.2f}% 승률 {(x > 0).mean():.0%} | 보유 대비 " + " · ".join(line))
    print("\n일봉 계산이 얼마나 불리했나(같은 사건, 시간봉 − 일봉)")
    for r in ("보유", "+3%", "+5%", "저항 앞", "저항 추적"):
        for s in (None, "지지선"):
            q = []
            for h, end in X.HOLDS.items(): x = res[r, h, s] - X.sim(S, r, end, stop=s)[0]; x = x[pool & np.isfinite(x)]; q.append(f"{h} {x.mean() * 100:+.2f}%p({len(x)})" if len(x) else f"{h} –")
            print(f"  {r}{' + 지지선 손절' if s else ''}: " + " · ".join(q))


if __name__ == "__main__": main()
