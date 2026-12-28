#!/usr/bin/env python3
"""자율 연구 ① 신호 확산도 세기 — 하루에 몇 %의 종목에서 신호가 켜졌는지만 센다(읽기 전용 · 수익률을 계산하지 않는다).

사전 등록 전에 쓰는 도구다. 가격은 거래대금 조건(liq)에만 이미 반영돼 있고, 이 파일은 앞날 수익을 읽지 않는다.
사용: python tools/fr-count.py /tmp/lab-data/tab.pkl [/tmp/lab-data2/tab.pkl]
"""
import collections
import pickle
import sys

import numpy as np

J = {k: i for i, k in enumerate("grade rs ps tier cdl nup ndiff red org shape blk eh eb gp".split())}
KEYS = ("st", "mt", "sm", "cd", "up", "x3")


def flags(z):
    s = z["sig"]; n = len(s); st = (s[:, J["grade"]] == 5) & (s[:, J["blk"]] == 0); t = np.where(st, s[:, J["tier"]], 0); r = st.copy()
    for k in (1, 2): r[k:] |= st[:-k]
    cd, up = s[:, J["cdl"]] > 0, s[:, J["nup"]] > 0
    return {"st": st, "mt": t >= 2, "sm": t == 3, "cd": cd, "up": up, "x3": r & (cd | up)}


def breadth(S, m, pick):
    """날짜마다 (거래 조건을 채운 주식 수, 신호별 켜진 수)."""
    N = collections.Counter(); H = {k: collections.Counter() for k in KEYS}
    for z in S.values():
        if z["m"] != m or z["kind"] != "주식" or not pick(z): continue
        f = flags(z); q = z["liq"]; N.update(z["day"][q].tolist())
        for k in KEYS: H[k].update(z["day"][q & f[k]].tolist())
    d = np.array(sorted(N)); n = np.array([N[x] for x in d]); return d, n, {k: np.array([H[k][x] for x in d]) for k in KEYS}


def events(day, on, gap):
    o, last = [], -999
    for i in np.flatnonzero(on):
        if i - last > gap: o.append(int(day[i]))
        last = i
    return o


for p in sys.argv[1:]:
    T = pickle.load(open(p, "rb")); S = T["S"]; print("\n=====", p, "종목", len(S), "| fresh", T.get("fresh"), "| 지수", {k: (int(v["day"][0]), int(v["day"][-1])) for k, v in T["index"].items()})
    c = collections.Counter((z["m"], z["kind"], str(z["role"]), bool(z["watch"])) for z in S.values()); print("\n".join(f"  {k} {v}" for k, v in sorted(c.items(), key=str)))
    print("  기간", min(int(z["day"][0]) for z in S.values()), max(int(z["day"][-1]) for z in S.values()), "| ETF", sorted(t for t, z in S.items() if z["kind"] != "주식")[:80])
    for m in ("US", "KR"):
        d, n, H = breadth(S, m, lambda z: not z["watch"])
        if not len(d): continue
        y = d // 10000; ok = n >= 100; print(f"\n -- {m} 관심종목 제외 주식 | 하루 종목 수(연 중앙)", {int(a): int(np.median(n[y == a])) for a in np.unique(y)})
        for k in KEYS:
            s = H[k][ok] / n[ok] * 100; dd = d[ok]
            if not len(s): continue
            print(f"  {k}: 비율% 중앙 {np.median(s):.2f} 90/95/98/99백분위 {np.round(np.percentile(s, (90, 95, 98, 99)), 1).tolist()} 최대 {s.max():.1f}")
            for th in (3, 5, 8, 10, 15, 20, 30):
                e = events(dd, s >= th, 10)
                if e: print(f"     {th:>2}% 이상 {int((s >= th).sum()):>4}일 · 사건 {len(e):>3} · 해별 {dict(collections.Counter(x // 10000 for x in e))}" + (f" · {e}" if len(e) <= 14 else ""))
