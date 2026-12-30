#!/usr/bin/env python3
"""황금신호 정밀도 연구 ④ 이미 연 자료에서 보유기간·파는 방법마다 하루 승률이 가장 높은 조합을 찍는다(보고용 · 고르기에 쓰지 않음).

사용: python tools/gp-best.py --ev a/ev.pkl b/ev.pkl --env DIR(mkt.pkl·env2.pkl)
표본: 신호 50건↑ · 신호일 20일↑ · 앞뒤 기간에 각각 신호일 8일↑.
"""
import argparse
import importlib.util
import os
import pickle
import sys

import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
sp = importlib.util.spec_from_file_location("gplab", os.path.join(HERE, "gp-lab.py")); L = importlib.util.module_from_spec(sp); sys.modules["gplab"] = L; sp.loader.exec_module(L)

if __name__ == "__main__":
    ap = argparse.ArgumentParser(); ap.add_argument("--ev", nargs="+", required=True); ap.add_argument("--env", required=True); a = ap.parse_args()
    E = [pickle.load(open(f, "rb")) for f in a.ev]; E = E[0] if len(E) == 1 else L.V.merge(E); mk, env = (pickle.load(open(os.path.join(a.env, f), "rb")) for f in ("mkt.pkl", "env2.pkl")); C = L.conds(E, mk, env); GR = L.group(E)
    for g in L.GRP:
        s = L.Set(E, C, GR[g]); cs, o, _ = s.grid(); print(f"\n━━ {g}")
        for q in range(10):
            x = {k: v[:, q] for k, v in o.items()}
            with np.errstate(invalid="ignore"): m = (x["n"] >= 50) & (x["nd"] >= 20) & (x["nd1"] >= 8) & (x["nd2"] >= 8)
            m[0] = False; j = np.flatnonzero(m); j = j[np.lexsort((-x["avg"][j], -np.round(np.minimum(x["win"][j], x["dwin"][j]), 4)))[0]]; f = s.full(s.mask(cs[j]), q, False)
            print(f"@{g}|{L.OUT[q]}|황금 {100 * x['win'][0]:.0f}/{100 * x['dwin'][0]:.0f} {100 * x['avg'][0]:+.1f}|{' + '.join(cs[j])}|{f['n']}건 {f['nd']}일 {f['ne']}번|{100 * f['win']:.0f}/{100 * f['dwin']:.0f}|도달 {100 * f['reach']:.0f}|평균 {100 * f['avg']:+.1f}|질 때 {100 * f['lose']:.1f}|앞뒤 {100 * f['dw1']:.0f}/{100 * f['dw2']:.0f}")
