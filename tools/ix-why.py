#!/usr/bin/env python3
"""교집합 매매 로봇 연구 ⑥ 넘은 칸이 어디서 벌었는지 풀어 보기(설명용 · 읽기 전용 · 고르거나 합격선을 바꾸는 데 쓰지 않는다).

미사용 자료 판정을 넘은 조합이 몇 달에 몰려 있는지, 그 달을 빼면 어떤지, 달마다 한 표씩 주면 어떤지, 돈이 다섯 칸뿐일 때 실제로 살 수 있던 것은 어떤지 본다.
사용: python tools/ix-why.py --tab A/tab.pkl --tab2 B/tab.pkl
"""
import argparse
import importlib.util
import json
import os
import pickle
import sys

import numpy as np

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


def mod(n, f): sp = importlib.util.spec_from_file_location(n, os.path.join(ROOT, "tools", f)); m = importlib.util.module_from_spec(sp); sys.modules[n] = m; sp.loader.exec_module(m); return m


L = mod("ixlab", "ix-lab.py"); X = L.X
P = lambda x: "  —  " if x != x else f"{100 * x:+.2f}"


def show(nm, r, x, ym, day):
    """x = 지수보다 더 번 몫(D.y['ix']는 이미 지수를 뺀 값이다). 지수 가격이 빠진 날은 지수 비교에서만 뺀다."""
    n = len(r); k = np.isfinite(x); w = (r > 0).mean(); m = r.mean(); x, ym, day = x[k], ym[k], day[k]
    if not len(x): return
    s = f"  {nm:<26s} {n:>5d}건 승률 {100 * w:.0f} 평균 {P(m)} 지수보다 {P(x.mean())}{'' if k.all() else f'(지수 가격 없음 {int((~k).sum())}건)'}"; mo = [x[ym == k].mean() for k in np.unique(ym)]; dy = [x[day == k].mean() for k in np.unique(day)]
    print(s + f" · 달마다 한 표({len(mo)}달) {P(np.mean(mo))}, 지수를 이긴 달 {100 * np.mean(np.array(mo) > 0):.0f}% · 날마다 한 표({len(dy)}일) {P(np.mean(dy))}")


def main():
    ap = argparse.ArgumentParser(); ap.add_argument("--tab", required=True); ap.add_argument("--tab2"); a = ap.parse_args(); T = pickle.load(open(a.tab, "rb"))
    if a.tab2: T["S"].update(pickle.load(open(a.tab2, "rb"))["S"])
    D = X.Tab(T); G = L.groups(D); c = D.c; pk = json.load(open(os.path.join(ROOT, "tools/ix-picks.json")))["picks"]; strict = (c["age"] <= 2) & (c["D"] > 0) & (c["hb10"] >= 70)
    for g, m, q in [("국장 전체", None, pk["국장 전체"]["q"]), ("미장 전체", None, pk["미장 전체"]["q"]), ("국장 전체", strict, X.HOLD.index(5))]:
        i = D.pick((L.mask(D, tuple(pk[g]["key"])) if m is None else m) & G[g]); r = D.y["net"][i, q]; ok = np.isfinite(r); i = i[ok]; r = r[ok]; x = D.y["ix"][i, q]; same = r - x; ym = c["ym"][i]; yr = c["yr"][i]; day = c["day"][i]
        print(f"\n■ {g} {'고른 조합' if m is None else '네 조건 엄격형'} · {X.HOLD[q]}거래일"); show("전체", r, x, ym, day)
        for nm, k in (("㉮ 2016~2026", yr >= 2016), ("㉯ 2007~2015", yr < 2016)):
            if not k.any(): continue
            show(nm, r[k], x[k], ym[k], day[k]); u, n = np.unique(ym[k], return_counts=True); o = np.argsort(-n)[:6]
            print("     많은 달", " · ".join(f"{u[j]} {n[j]}건 {P(r[k][ym[k] == u[j]].mean())}/{P(np.nanmean(np.r_[x[k][ym[k] == u[j]], np.nan]) if np.isfinite(x[k][ym[k] == u[j]]).any() else np.nan)}" for j in o))
            for w in (1, 3, 5): z = k & ~np.isin(ym, u[np.argsort(-n)[:w]]); show(f"  가장 많은 {w}달 빼고", r[z], x[z], ym[z], day[z])
            by = {v: np.nansum(x[k][ym[k] == v]) for v in u}; b3 = sorted(by, key=by.get)[-3:]; z = k & ~np.isin(ym, b3); show("  가장 많이 번 3달 빼고", r[z], x[z], ym[z], day[z])
        print("     해마다", " · ".join(f"{y} {int((yr == y).sum())}건 {P(np.nanmean(x[yr == y]) if np.isfinite(x[yr == y]).any() else np.nan)}" for y in np.unique(yr)))
        # 하루에 여러 종목이 뜬 날과 하나만 뜬 날
        nd = {d: int((day == d).sum()) for d in np.unique(day)}; k = np.array([nd[d] for d in day])
        for nm, z in (("그날 1~2종목", k <= 2), ("그날 3~9종목", (k > 2) & (k < 10)), ("그날 10종목 이상", k >= 10)):
            if z.any(): show(nm, r[z], x[z], ym[z], day[z])
        av = np.nanmean(x); print(f"     상장폐지로 못 본 매매가 −90%였다면, 이득이 0이 되는 비율 {100 * av / (av + .9 + np.nanmean(same)):.1f}%")
        for lo, hi in ((60, 70), (70, 80), (80, 101)):
            z = (c["hb15"][i] >= lo) & (c["hb15"][i] < hi)
            if z.sum() >= 30: show(f"적중률 {lo}~{min(hi, 100)}%", r[z], x[z], ym[z], day[z])


if __name__ == "__main__": main()
