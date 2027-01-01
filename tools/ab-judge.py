#!/usr/bin/env python3
"""공격형 추가매수 연구 ② 판정(읽기 전용). 기준: docs/2027-01-01-addbuy-prereg.md §5

때를 고른 몫 = 방법 − 처음부터 같은 비중.  종목을 고른 몫 = 방법 − 같은 돈을 지수에 − 사라진 종목 몫(더 산 비중만큼).
사용: python tools/ab-judge.py --ab DIR/ab.pkl --out DIR      시험: python tools/ab-judge.py --selftest
"""
import argparse
import importlib.util
import json
import os
import pickle
import sys
import warnings

import numpy as np
import pandas as pd

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


def mod(n, f): s = importlib.util.spec_from_file_location(n, os.path.join(ROOT, "tools", f)); m = importlib.util.module_from_spec(s); sys.modules[n] = m; s.loader.exec_module(m); return m


J = mod("hrj", "hr-judge.py"); A = mod("abl", "ab-lab.py")
CLS, HS, CASH, PER, num, boot, holm, cvar = A.CLS, A.HS, A.CASH, J.PER, J.num, J.boot, J.holm, J.cvar; NO = "안 넣기"
WAYS = [f"{w}·{x}" for w in A.BUY for x in A.OUT]; DD = ("20~40%", "40% 이상"); SP = ((0, 108), (108, 168), (168, None))
tags = lambda k: ["|이웃1"] + (["|이웃2"] if k.endswith("반등 정리") else [])


def prep(E):
    ym = E["day"] // 100; E["ym"] = ym; E["mi"] = (ym // 100 - 2008) * 12 + ym % 100 - 1; E["per"] = np.select([(E["day"] >= a) & (E["day"] <= b) for a, b in PER.values()], [0, 1, 2], -1); E["lose"] = np.where(E["cls"] >= 2, 0., np.where(E["size"] >= 2, J.BIG, J.SMALL))
    d = pd.DataFrame({"k": ym * 10 + E["cls"], "v": E["vol"]}).groupby("k").v; E["hot"] = (d.rank(pct=True).to_numpy() > 2 / 3) & (d.transform("count").to_numpy() >= 9); up = np.full(len(ym), np.nan)
    for m, k in (("US", 0), ("KR", 1)): x = E["ix"][m]; q = {int(a) // 100: float(b) for a, b, o in zip(x["day"], x["up"], x["ok"]) if o}; i = E["mk"] == k; up[i] = [q.get(int(a), np.nan) for a in ym[i]]
    E["up"] = up; return E


def mm(E, x, i, N): n = np.bincount(E["mi"][i], minlength=N); return np.bincount(E["mi"][i], x, N) / np.where(n > 0, n, np.nan)


def pm(s): return [float(np.nanmean(s[a:b])) if np.isfinite(s[a:b]).any() else np.nan for a, b in SP]


def shares(E, i, h, key, N, fee=1.):
    """(때를 고른 몫, 종목을 고른 몫)의 달 평균 차례와 기간마다의 평균 비중."""
    when, what, qs = np.full(N, np.nan), np.full(N, np.nan), []
    for p in range(3):
        j = i[E["per"][i] == p]; q = float(E["q|" + key][j, h].mean()) if len(j) else np.nan; qs.append(q)
        if not len(j): continue
        r = E["r|" + key][j, h].astype(float) - (fee - 1) * E["f|" + key][j, h] / (1 + CASH); x = E["x|" + key][j, h].astype(float) - (fee - 1) * E["g|" + key][j, h] / (1 + CASH); gone = E["lose"][j] * HS[h] / 252 * E["q|" + key][j, h] / (1 + CASH)
        for s, d in ((when, r - A.control(E, j, h, 1 + q, fee)), (what, r - x - gone)): v = mm(E, d, j, N); m = np.isfinite(v); s[m] = v[m]
    return when, what, qs


def judge(E):
    N = int(E["mi"].max()) + 1; out, P = {}, []; pos = lambda a: all(np.isfinite(x) and x > 0 for x in a)
    with warnings.catch_warnings():
        warnings.simplefilter("ignore")
        for c in range(4):
            for v in range(2):
                for h, H in enumerate(HS):
                    i = np.flatnonzero((E["cls"] == c) & ((E["dd"] >= .4) == bool(v)) & E["sok"][:, h]); per = E["per"][i]; n3 = [int((per == p).sum()) for p in range(3)]; m3 = [len(np.unique(E["ym"][i[per == p]])) for p in range(3)]; key = f"{CLS[c]}|{DD[v]}|{H}"; rows = {}; out[key] = {"n": len(i), "n3": n3, "m3": m3, "t": len(np.unique(E["tid"][i])), "w": rows}
                    for w in [NO] + WAYS:
                        d = {}
                        if len(i):
                            r = E["r|" + w][i, h].astype(float); s = mm(E, r, i, N); d = {"mean": num(np.nanmean(s)), "per": [num(x) for x in pm(s)], "med": num(np.median(r)), "bad": num(cvar(r)), "win": num((r > 0).mean()), "half": num((r <= -.5).mean()), "back": num(E["b|" + w][i, h].mean()), "backadj": num((E["b|" + w][i, h] * (1 - E["lose"][i]) ** (H / 252)).mean())}
                            d["reg"] = [num(np.nanmean(mm(E, r[x], i[x], N))) if x.sum() >= 100 else None for x in (E["up"][i] == 1, E["up"][i] == 0, E["hot"][i])]
                        if w != NO:
                            d["p"] = 1.
                            if min(n3) >= 1:
                                a, b, q = shares(E, i, h, w, N); d["when"], d["what"] = [num(x, 5) for x in pm(a)], [num(x, 5) for x in pm(b)]; d["q"] = num(E["q|" + w][i, h].mean(), 3); d["ix"] = num(np.nanmean(mm(E, E["x|" + w][i, h].astype(float), i, N))); d["p2"] = [boot(x[108:], H // 21 + 1, False) for x in (a, b)]; d["p"] = max(d["p2"]); nb = [pm(x) for t in tags(w) for x in shares(E, i, h, w + t, N)[:2]]; fe = [pm(x) for x in shares(E, i, h, w, N, 2.)[:2]]; d["nb"], d["fee"] = [[num(y, 5) for y in x] for x in nb], [[num(y, 5) for y in x] for x in fe]
                                d["badp"] = [[num(cvar(E["r|" + w][j, h].astype(float))), num(cvar(A.control(E, j, h, 1 + q[p])))] for p in range(3) for j in [i[per == p]]]; d["hotw"] = [num(np.nanmean(x)) for k in [i[E["hot"][i]]] for x in shares(E, k, h, w, N)[:2]] if E["hot"][i].sum() >= 300 else None; d["act"] = [num((E["n|" + w][i] > 0).mean(0)[x]) for x in (0, 1)]
                                d["ok"] = {"표본": min(n3) >= 300 and min(m3) >= 24, "때": pos(pm(a)), "종목": pos(pm(b)), "이웃 값": all(map(pos, nb)), "비용 두 배": all(map(pos, fe)), "나쁜 5%": all(x is not None and y is not None and x >= y for x, y in d["badp"])}
                            P.append((d, key, w))
                        rows[w] = d
    for (d, key, w), q in zip(P, holm([d["p"] for d, *_ in P])): d["holm"] = num(q); d["p"] = num(d["p"], 5); o = d.pop("ok", {"표본": False}); o["우연 아님"] = bool(q < .05); d["miss"] = [k for k, x in o.items() if not x]; d["pass"] = not d["miss"] and "when" in d
    return out, P


def main(path, out):
    E = prep(pickle.load(open(path, "rb"))); W, P = judge(E); pc = lambda v: "  –  " if v is None else f"{v * 100:5.1f}"; T = {}
    for d, k, w in P:
        t = T.setdefault(w, {"때": 0, "종목": 0, "때와 종목": 0, "통과": 0, "계산": 0}); t["계산"] += "when" in d; a, b = ("when" in d and x not in d["miss"] for x in ("때", "종목")); t["때"] += a; t["종목"] += b; t["때와 종목"] += a and b; t["통과"] += d["pass"]
    R = {"기준": "docs/2027-01-01-addbuy-prereg.md", "n": len(E["day"]), "tickers": len(E["names"]), "last": int(E["ym"].max()), "tests": len(P), "pass": [[k, w] for d, k, w in P if d["pass"]], "tally": T, "cells": W}
    json.dump(R, open(os.path.join(out, "ab.json"), "w"), ensure_ascii=False, separators=(",", ":"), default=lambda o: o.item() if hasattr(o, "item") else str(o)); print("표본", R["n"], "종목", R["tickers"], "· 묶음", len(P), "· 합격", len(R["pass"]), R["pass"])
    for w, t in T.items(): print(f"  {w:<14}", t)
    for k, c in W.items():
        b = c["w"][NO]; print(f"\n{k} · {c['n']}건 {c['t']}종목 {c['n3']} {c['m3']}달 · 안 넣기 평균 {pc(b.get('mean'))} 가운데 {pc(b.get('med'))} 나쁜5% {pc(b.get('bad'))} 본전 {pc(b.get('back'))}")
        for w in WAYS:
            d = c["w"][w]
            if "when" in d: print(f"   {w:<14} 평균 {pc(d['mean'])} 지수에 {pc(d['ix'])} 가운데 {pc(d['med'])} 나쁜5% {pc(d['bad'])} 반토막 {pc(d['half'])} 본전 {pc(d['back'])} 비중 {d['q']} | 때 {' '.join(map(pc, d['when']))} 종목 {' '.join(map(pc, d['what']))} | p {d['p']} 보정 {d['holm']} | {','.join(d['miss']) or '합격'}")


def selftest():
    bad = 0; r = np.random.default_rng(5)

    def ok(n, c): nonlocal bad; bad += not c; print("통과" if c else "실패", n)

    def fake(edge=0., same=0.):
        """달마다 20종목. 방법의 수익 = 같은 비중 계좌 + edge, 지수에 넣은 계좌는 그보다 same만큼 낮다."""
        M = 227; n = M * 20; mi = np.repeat(np.arange(M), 20); day = ((2008 + mi // 12) * 100 + mi % 12 + 1) * 100 + 28; E = {"day": day, "cls": np.zeros(n, int), "mk": np.zeros(n, int), "vol": r.random(n), "size": np.full(n, 3), "dd": np.full(n, .3), "sok": np.ones((n, 2), bool), "o1": np.ones(n), "c1": np.full((n, 2), .001), "csend": np.full((n, 2), .001), "d0": np.zeros(n), "dsum": np.zeros((n, 2)), "tid": np.arange(n) % 20, "names": list(range(20)), "ix": {m: {"day": np.unique(day), "up": np.ones(M, bool), "ok": np.ones(M, bool)} for m in ("US", "KR")}}; E["cend"] = 1 + r.normal(.05, .2, (n, 2)); i = np.arange(n); base = np.stack([A.control(E, i, h, 1.5) for h in (0, 1)], 1)
        for w in WAYS:
            for t in [""] + tags(w): e = r.normal(0, .02, (n, 2)); E["q|" + w + t] = np.full((n, 2), .5); E["r|" + w + t] = base + edge + e; E["x|" + w + t] = base + edge + e - same; E["f|" + w + t] = E["g|" + w + t] = np.full((n, 2), .002)
            E["n|" + w] = np.ones((n, 2), int); E["b|" + w] = np.zeros((n, 2), bool)
        E["r|" + NO] = base; E["b|" + NO] = np.zeros((n, 2), bool); return prep(E)
    k = "미국 주식|20~40%|126"; W, P = judge(fake(.03, .05)); d = W[k]["w"][WAYS[0]]; ok("묶음 192개", len(P) == 192); ok("두 몫이 뚜렷하면 합격", d["pass"]); ok("때를 고른 몫 = 넣은 값", abs(d["when"][0] - .03) < .003); ok("종목을 고른 몫 = 넣은 값 − 사라진 종목 몫", abs(d["what"][0] - (.05 - .031 * .5 * .5 / 2)) < 1e-4); ok("자료 없는 묶음은 불합격", not W["한국 주식|40% 이상|252"]["w"][WAYS[0]]["pass"])
    d = judge(fake(.03, 0.))[0][k]["w"][WAYS[0]]; ok("지수와 같으면 종목 몫에서 떨어진다", not d["pass"] and "종목" in d["miss"]); d = judge(fake(0., .05))[0][k]["w"]; ok("때를 고른 몫이 없으면 떨어진다", not any(d[w]["pass"] for w in WAYS)); d = judge(fake(.03, .05))[0][k]["w"][WAYS[0]]; ok("비용 두 배가 더 낮다", d["fee"][1][0] <= d["what"][0] + 1e-9)
    E = fake(.03, .05); E["r|" + WAYS[0]][E["per"] == 2] -= .06; ok("한 기간이라도 지면 떨어진다", not judge(E)[0][k]["w"][WAYS[0]]["pass"]); E = fake(.03, .05); E["r|" + WAYS[0] + "|이웃1"] -= .05; d = judge(E)[0][k]["w"][WAYS[0]]; ok("이웃 값이 지면 떨어진다", d["miss"] == ["이웃 값"]); print("실패", bad); return bad


if __name__ == "__main__":
    ap = argparse.ArgumentParser(); ap.add_argument("--selftest", action="store_true"); ap.add_argument("--ab"); ap.add_argument("--out", default="/tmp/ab"); a = ap.parse_args()
    if a.selftest: sys.exit(1 if selftest() else 0)
    main(a.ab, a.out)
