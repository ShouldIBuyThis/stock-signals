#!/usr/bin/env python3
"""단타 동적 익절 연구 — 독립 재계산(읽기 전용). dt-lib의 체결 함수를 쓰지 않고 사건 하나씩 순서대로 다시 계산해 맞춰 본다."""
import argparse
import importlib.util
import os
import sys

import numpy as np

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sp = importlib.util.spec_from_file_location("dts", os.path.join(ROOT, "tools/dt-sim.py")); Z = importlib.util.module_from_spec(sp); sys.modules["dts"] = Z; sp.loader.exec_module(Z); X = Z.X


def walk(s, i, rule, end, stop):
    D = s.D; o, h, l, c, v = (a[i].tolist() for a in (D.O, D.H, D.L, D.C, D.V)); last = int(D.last[i]); p = o[1] if len(o) > 1 else None
    if not D.buy[i, 1] or last < end: return None
    vr, bb, rsi, org = s.vr[i], s.bb[i], s.rsi[i], D.org[i]; atr, s20 = s.atr[i], s.s20[i]; res = sorted({float(x) for x in s.raw[i, :3] if x == x and x > p * 1.005}); r1 = res[0] if res else None; r2 = next((x for x in res if x > r1 * 1.01), None) if res else None
    line = None
    if stop == "−3%": line = p * .97
    elif stop == "−5%": line = p * .95
    elif stop: line = p - 1.5 * atr
    if stop == "지지선" and s20 == s20 and p * .92 <= s20 * .995 < p: line = s20 * .995
    if line is not None and not line > 0: line = None
    goal = []
    if rule[0] == "+": goal = [[p * (1 + int(rule[1]) / 100), .5 if "절반" in rule else 1., False]]
    if rule in ("저항 앞", "저항 추적"):
        x = next((r * .997 for r in (r1, r2) if r is not None and r * .997 >= p * 1.01), None); near = x is not None and x < p * 1.05
        goal = [[x if near else p * 1.05, 1. if near or rule == "저항 앞" else .5, rule == "저항 추적"]] + ([[x, 1., False]] if rule == "저항 추적" and not near and x is not None else [])
    left, money, out, halfnext, didhalf, broke = 1., 0., False, False, False, False
    sell = lambda q, px, k, e=0.: q * px * (1 - D.cs[i, k] - e * D.slip[i])
    for k in range(1, last + 1):
        if k > 1 and D.so[i, k]:
            if out: return (money + sell(left, o[k], k)) / (p * (1 + D.cb[i])) - 1, k
            if halfnext: money += sell(.5, o[k], k); left -= .5; halfnext, didhalf = False, True
        lift = False
        if not out and v[k] > 0:
            if line is not None and l[k] <= line:
                if k == 1 or D.so[i, k]: return (money + sell(left, min(o[k], line), k, 1.)) / (p * (1 + D.cb[i])) - 1, k
                out = True
            else:
                for g in goal:
                    if g[1] and h[k] > g[0] * 1.001:
                        q = min(left, g[1]); money += sell(q, max(o[k], g[0]) if k > 1 else g[0], k); left -= q; lift |= g[2]; g[1] = 0
                    if left <= 1e-12: return money / (p * (1 + D.cb[i])) - 1, k
        if lift: line = max(line or -1, p)
        if k >= end:
            if D.sc[i, k] and not out: return (money + sell(left, c[k], k)) / (p * (1 + D.cb[i])) - 1, k
            out = True
        elif not out:
            if rule in ("돌파 실패", "돌파 확인") and r1 and h[k] >= r1:
                if rule == "돌파 확인" and c[k] > r1 and vr[k] >= 1.5 and not broke: broke = True; line = max(line or -1, r1 * .99)
                if c[k] < r1 and not broke: out = True
            rg = h[k] - l[k]
            if rule == "긴 윗꼬리" and rg > 0 and (h[k] - max(o[k], c[k])) / rg >= .5 and rg / atr >= .8: out = True
            if rule == "볼밴 상단" and bb[k] >= 100: out = True
            if rule == "과열 분할익절" and not didhalf and (rsi[k] >= 70 or org[k]): halfnext = True
        if k == last: return (money + sell(left, c[k], k)) / (p * (1 + D.cb[i])) - 1, k


def main():
    ap = argparse.ArgumentParser(); ap.add_argument("--ev", required=True); ap.add_argument("--lev", required=True); a = ap.parse_args(); s = X.load(a.ev, a.lev); import pickle
    s.raw = pickle.load(open(os.path.join(a.lev, "lev.pkl"), "rb")); D = s.D; w = np.where(Z.entry(s, "교차3", 6) | Z.entry(s, "정예", 6))[0]; g = np.random.default_rng(1); w = g.choice(w, min(700, len(w)), replace=False); bad = n = 0
    for rule in ["보유"] + X.FIX + X.DYN + X.SIG:
        for stop in [None] + (X.STOP if rule in ("보유", "+5%", "저항 추적") else []):
            for end in X.HOLDS.values():
                r, d = X.sim(s, rule, end, stop=stop)
                for i in w:
                    q = walk(s, i, rule, end, stop); n += 1
                    if (q is None) != (r[i] != r[i]) or (q is not None and (abs(q[0] - r[i]) > 1e-10 or q[1] != d[i])):
                        bad += 1
                        if bad <= 5: print("다름", D.t[i], D.di[i, 0], rule, stop, end, q, r[i], d[i])
    print(f"독립 재계산 {n}건 · 다른 것 {bad} → {'통과' if not bad else '실패'}"); assert not bad


if __name__ == "__main__": main()
