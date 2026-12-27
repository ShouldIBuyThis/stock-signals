#!/usr/bin/env python3
"""스윙 모의투자 로봇 연구 — 도구 시험(기준 문서 §10-2~5). 수익률은 찍지 않는다.
사용: python tools/rb-selftest.py [--data trades.pkl이 있는 폴더]   (--data가 없으면 손계산 시험만)
"""
import argparse
import importlib.util
import os
import pickle
import sys

import numpy as np
import pandas as pd

_sp = importlib.util.spec_from_file_location("rbs", os.path.join(os.path.dirname(os.path.abspath(__file__)), "rb-sim.py")); B = importlib.util.module_from_spec(_sp); sys.modules["rbs"] = B; _sp.loader.exec_module(B)
COLS = ["day", "O", "H", "L", "C", "V", "grade", "rev", "pull", "rs", "ps", "tier", "up", "cdl", "red", "org", "blk", "e7", "shape", "rsi", "bb_pos", "vol_ratio", "ma5"]
DAYS = [int(x.strftime("%Y%m%d")) for x in pd.bdate_range("2024-03-04", periods=14)]


def T_of(cases):
    E, A = [], []
    for j, (m, bars, st) in enumerate(cases):       # bars = {k: (시, 고, 저, 종)} — 안 적은 날은 100 그대로
        a = np.zeros((14, len(COLS)))
        for k in range(14):
            o, h, l, c = bars.get(k, (100., 100., 100., 100.)); v = {"day": DAYS[k], "O": o, "H": h, "L": l, "C": c, "V": 1e6, "grade": 5, "rev": 5, "pull": 3, "rs": 3, "ps": 0, "tier": 1, "rsi": 50, "bb_pos": 40, "vol_ratio": 1, "ma5": 100, **st.get(k, {})}
            a[k] = [v.get(x, 0) for x in COLS]
        A.append(a); E.append({"t": f"T{j}" + (".KS" if m == "KR" else ""), "nm": f"T{j}", "m": m, "seen": True, "watch": False, "kind": "주식", "cand": False, "earn": True, "sector": None, "d": "2024-03-04", "path": "반등", "two": False, "size": "대형", "vol": "저변동", "sd60": .02, "nh": 0, "hr": np.nan, "mult": 1., "ma3": 0., "ma5": 0., "ma7": 0.})
    return {"E": pd.DataFrame(E), "A": np.array(A), "cols": COLS, "index": {}, "fresh": False, "count": {}}


def hand():
    f = lambda c: (c, c, c, c); Z = {k: f(110.) for k in range(4, 14)}
    C = [("US", {3: (101, 104, 100, 103), **Z}, {}, "H3", (3, 103.)),                                                     # 3일째 종가
         ("US", {2: (97, 98, 94, 96)}, {}, "S5", (2, 95.)),                                                                 # 장중 손절가
         ("US", {2: (90, 92, 89, 91)}, {}, "S5", (2, 90.)),                                                                 # 갭 하락이면 시가
         ("US", {1: (100, 106, 99, 104), **{k: f(110.) for k in range(2, 14)}}, {}, "P5", (7, 110., 1, 105.)),               # 절반은 목표가, 절반은 7일째
         ("US", {3: (98, 99, 97, 98)}, {2: {"red": 1}}, "D", (3, 98.)),                                                     # 위험 신호 다음 날 시가
         ("KR", {3: (70, 70, 70, 70), 4: (60, 62, 58, 61)}, {2: {"red": 1}}, "D", (4, 60.)),                                 # 하한가면 다음 날로
         ("US", {2: (99, 100, 96, 98), 7: f(105.)}, {}, "B2", (7, 105., 0, None, 2, 97.)),                                   # −3%에 추가 매수
         ("US", {2: (100, 107, 94, 101)}, {}, "M2", (2, 95.)),                                                              # 같은 날 둘 다면 손절 먼저
         ("US", {1: (100, 102, 99, 101), 2: (103, 104, 102, 103), 7: f(106.)}, {}, "Bc", (7, 106., 0, None, 2, 103.)),       # 첫날 오르면 다음 시가에 추가
         ("US", {}, {4: {"grade": 3}}, "G", (5, 100.))]                                                                     # 등급이 꺼진 다음 날
    s = B.Data(T_of([c[:3] for c in C])); ok = True
    for i, (_, _, _, r, w) in enumerate(C):
        x = B.simulate(s, B.spec(s, r)); g = (int(x["kx"][i]), round(float(x["px"][i]), 6)); y = g == w[:2]
        if len(w) > 2 and w[3] is not None: y &= (int(x["ks"][i]), round(float(x["ps"][i]), 6)) == w[2:4]
        if len(w) > 4: y &= (int(x["k2"][i]), round(float(x["p2"][i]), 6)) == w[4:6]
        ok &= y
        if not y: print("  다름", i, r, g, w)
    v = B.ret(s, B.simulate(s, B.spec(s, "H3")))[0]; h = 103 * (1 - .001 - .0003 - .0000206) / (100 * 1.0013) - 1; ok &= abs(v - h) < 1e-12
    v = B.ret(s, B.simulate(s, B.spec(s, "B2")))[6]; u = .5 / (100 * 1.0013) + .5 / (97 * 1.0013); ok &= abs(v - (u * 105 * (1 - .0013206) - 1)) < 1e-12
    v = B.ret(s, B.simulate(s, B.spec(s, "S5")))[1]; ok &= abs(v - (95 * (1 - .0013206 - .0003) / 100.13 - 1)) < 1e-12
    s2 = B.Data(T_of([("KR", {1: (130, 130, 130, 130)}, {})])); ok &= bool(s2.miss[0]) and not s2.ok[0]
    k = B.Data(T_of([("KR", {}, {})])); v = B.ret(k, B.simulate(k, B.spec(k, "H3")))[0]; ok &= abs(v - (1 - .000186 - .01 - .0018) / (1 + .000186 + .01) + 1) < 1e-12      # 100원짜리는 1호가(1원) = 1%
    print(f"[시험 3] 손으로 계산한 매매 {len(C)}가지와 비용 5가지 → {'통과' if ok else '실패'}"); return ok


def money(s, idx):
    n, bad = 0, 0
    for mk, ix in idx.items():
        if not s.mk[mk].any(): continue
        for r in B.BASE + B.ROBOT:
            f = B.simulate(s, B.spec(s, r)); o = B.account(s, f, s.mk[mk], ix, 2016, 2026, log=True); n += 1; f0 = 1e7 if mk == "KR" else 1e4; tot = f0 + sum(x[10] for x in o["log"])
            bad += abs(tot - o["end"] * f0) > .02 * len(o["log"]) + 1 and o["check"] is not None
    print(f"[시험 2] 계좌 {n}개: 현금이 음수가 된 적 없음 · 자산 변화 = 거래별 손익 합 · 안 맞는 계좌 {bad} → {'통과' if not bad else '실패'}"); return not bad


def base_of(s, m):
    R = {r: B.ret(s, B.simulate(s, B.spec(s, r))) for r in B.BASE}; q = m & s.part["①"] & s.ok; b = max(B.BASE, key=lambda r: np.nanmean(R[r][q])); return R[b]


def rand(s, k=200):
    """아무 정보 없이 파는 로봇. 하루 15%로 청산하거나 절반을 파는 것을 섞는다."""
    m = s.mk["합"]; b = base_of(s, m); n1 = n2 = 0
    for j in range(k):
        g = np.random.default_rng(1000 + j); z = np.zeros((s.n, B.KMAX), bool); z[:, 1:7] = g.random((s.n, 6)) < .15; o = {"hold": 7, ("out" if j % 2 else "half"): z}; r = B.judge(s, b, B.ret(s, B.simulate(s, o)), m); n1 += r["s1"]; n2 += r["s2"]
    ok = n2 <= .01 * k; print(f"[시험 4] 무작위로 파는 로봇 {k}개 중 ① 통과 {n1} · ①~④ 통과 {n2} → {'통과' if ok else '실패'} (기준 1% 이하)"); return ok


def plant(T):
    """위험 신호가 뜬 뒤 값을 3% 더 떨어뜨린 가짜 자료에서 '위험 신호 청산'과 그 변화를 찾아내는가."""
    s = B.Data(T); D = s.cond["교차|위험 신호 뜸"][:, 1:4]; first = np.where(D.any(1), D.argmax(1) + 1, 99); A = T["A"].copy(); k = np.arange(B.KMAX)[None, :]; w = k > (first[:, None] + 1)
    for c in (1, 2, 3, 4): A[:, :, c] = np.where(w, A[:, :, c] * .97, A[:, :, c])
    q = first < 99; ii = np.where(q)[0]; A[ii, first[ii] + 1, 4] *= .97; A[ii, first[ii] + 1, 3] = np.minimum(A[ii, first[ii] + 1, 3], A[ii, first[ii] + 1, 4])
    s = B.Data({**T, "A": A}); m = s.mk["합"]; r = B.judge(s, base_of(s, m), B.ret(s, B.simulate(s, B.spec(s, "D"))), m); ch = [x["key"] for x in B.changes(s) if x["s2"] and x["key"][0] == "교차|위험 신호 뜸" and x["key"][3] == "합"]
    ok = r["s2"] and any(x[1] == 1 and x[2] == "전체" for x in ch); print(f"[시험 5] 심은 효과(매매 {int(q.sum())}건에 3%): 로봇 찾음 {r['s2']} · 변화 찾음 {len(ch)}칸 → {'통과' if ok else '실패'}"); return ok


def main():
    ap = argparse.ArgumentParser(); ap.add_argument("--data"); ap.add_argument("--only", default="2345"); a = ap.parse_args(); r = [hand()] if "3" in a.only else []
    if a.data:
        T = pickle.load(open(os.path.join(a.data, "trades.pkl"), "rb")); s = B.Data(T)
        if "2" in a.only: r.append(money(s, {"KR": T["index"]["069500.KS"], "US": T["index"]["QQQ"]}))
        if "4" in a.only: r.append(rand(s))
        if "5" in a.only: r.append(plant(T))
    sys.exit(0 if all(r) else 1)


if __name__ == "__main__": main()
