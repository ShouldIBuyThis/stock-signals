#!/usr/bin/env python3
"""손절 방식 · 52주 저점 · 매도 전략 — 합격 판정과 한 계좌 비교(읽기 전용). 기준: docs/2027-01-01-exit-low52-prereg.md §4~§6, §9~§10
사용: python tools/xs-judge.py --xs DIR/xs.pkl --tab a/tab.pkl b/tab.pkl --out DIR     시험: python tools/xs-judge.py --selftest"""
import argparse
import importlib.util
import json
import math
import multiprocessing as mp
import os
import pickle
import sys
import time

import numpy as np
import pandas as pd

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
_s = importlib.util.spec_from_file_location("xsl", os.path.join(ROOT, "tools/xs-lab.py")); L = importlib.util.module_from_spec(_s); sys.modules["xsl"] = L; _s.loader.exec_module(L); X = L.X
G6, PN = L.GRP[:6], list(L.PER); NB = {k: (k + "a", k + "b") for k in L.RULE[1:9]}; STR = ["장기 보유", "손절", "분할 익절", "추세 추종", "현금 대기"]


def per(day): return [(day >= a) & (day <= b) for a, b in L.PER.values()]


def mt(x, ym, lag):
    """월별로 묶고 lag달까지의 연관을 넣은 평균과 한쪽 p(평균 > 0)."""
    ok = np.isfinite(x); x, ym = x[ok].astype(float), ym[ok]; n = len(x)
    if n < 2: return (float(x.mean()) if n else np.nan), np.nan
    m = ym // 100 * 12 + ym % 100; m = m - m.min(); mu = x.mean(); e = np.bincount(m, x - mu); G = len(np.unique(m)); v = (e ** 2).sum()
    for k in range(1, min(lag, len(e) - 1) + 1): v += 2 * (1 - k / (lag + 1)) * (e[k:] * e[:-k]).sum()
    if v <= 0: return float(mu), np.nan
    return float(mu), float(.5 * math.erfc(mu / (math.sqrt(v * G / max(G - 1, 1)) / n) / math.sqrt(2)))


def holm(p):
    """Holm 보정 p. 값이 없는 칸(표본 부족)도 개수에 넣는다."""
    o = sorted(range(len(p)), key=lambda i: (not np.isfinite(p[i]), p[i])); q, m = [np.nan] * len(p), 0
    for r, i in enumerate(o):
        if np.isfinite(p[i]): m = max(m, min(1, (len(p) - r) * p[i])); q[i] = m
    return q


def tail(x): x = np.sort(x[np.isfinite(x)]); return float(x[:max(1, int(round(len(x) * .05)))].mean()) if len(x) else np.nan


def amount(w, g): return np.minimum(L.RISK / np.maximum(w, 1e-4), np.where(g == 5, L.CAPS[1], L.CAPS[0]))


def stops(E):
    """② 손절 방식 비교."""
    day, g = E["day"], E["g"]; P = per(day); ym = day // 100; A = E["A"]; rows = []; num = lambda v: None if v is None or not np.isfinite(v) else round(float(v), 4)
    for hh in L.HS:
        R = {k: E[f"r|{k}|{hh}"].astype(float) for k in L.RULE + [x for v in NB.values() for x in v]}; M = {k: R[k] * amount(E[f"w|{k}|{hh}"], g) for k in R}
        for gi, gn in enumerate(G6):
            base = A & (g == gi) & np.isfinite(R["S0"]) & np.isfinite(R["S9"])
            for k in L.RULE:
                o = {"g": gn, "H": hh, "k": k, "per": {}}
                for pn, pm in zip(PN, P):
                    q = base & pm & np.isfinite(R[k]); r, m = R[k][q], M[k][q]; hw, ms, x, bb = E[f"h|{k}|{hh}"][q], E[f"m|{k}|{hh}"][q], E[f"x|{k}|{hh}"][q], E[f"b|{k}"][q] if k != "S9" else np.zeros(0)
                    st = (hw >= 1) & (hw <= 3); o["per"][pn] = {"n": int(q.sum()), "d": int(len(np.unique(day[q]))), "mean": num(r.mean() if len(r) else None), "med": num(np.median(r) if len(r) else None), "win": num((r > 0).mean() if len(r) else None), "es": num(tail(r)), "worst": num(r.min() if len(r) else None), "stop": num(st.mean() if len(r) else None), "miss": num(((ms > 0) & st).sum() / max(1, st.sum())), "missr": num(r[st & (ms > 0)].mean() if (st & (ms > 0)).any() else None), "back": num((bb[bb >= 0] == 1).mean() if (bb >= 0).any() else None), "nb": int((bb >= 0).sum()), "hold": num(x.mean() if len(x) else None), "won": num(m.mean() if len(m) else None), "wones": num(tail(m)), "amt": num(amount(E[f"w|{k}|{hh}"], g)[q].mean() if len(r) else None)}
                    o["per"][pn]["diff"], o["per"][pn]["p"] = mt((M[k] - M["S0"])[q], ym[q], 1 if hh == 20 else 3)
                rows.append(o)
    T = [o for o in rows if o["k"] != "S0"]; q = holm([o["per"]["가운데"]["p"] if o["per"]["가운데"]["n"] >= 100 else np.nan for o in T])
    for o, h in zip(T, q):
        p = o["per"]; s0 = next(x for x in rows if x["g"] == o["g"] and x["H"] == o["H"] and x["k"] == "S0")["per"]; s9 = next(x for x in rows if x["g"] == o["g"] and x["H"] == o["H"] and x["k"] == "S9")["per"]; o["holm"] = num(h); c = {}
        c["표본"] = all(p[a]["n"] >= 100 and p[a]["d"] >= 40 for a in PN); c["지금보다"] = bool(np.isfinite(h) and h < .05 and all((p[a]["diff"] or 0) > 0 for a in PN)) if c["표본"] else False
        nn = lambda v: -1e9 if v is None else v; c["나쁜5%"] = all(nn(p[a]["wones"]) >= nn(s0[a]["wones"]) for a in PN); c["손절없음과"] = o["k"] == "S9" or all(nn(p[a]["won"]) >= nn(s9[a]["won"]) for a in PN) or all(nn(p[a]["wones"]) >= .8 * nn(s9[a]["wones"]) for a in PN); c["비용뒤+"] = all(nn(p[a]["won"]) > 0 for a in PN)
        if o["k"] == "S9": c["이웃"] = True
        else:
            hh, gi = o["H"], G6.index(o["g"]); ok = True
            for kk in NB[o["k"]]:
                m = E[f"r|{kk}|{hh}"].astype(float) * amount(E[f"w|{kk}|{hh}"], g) - E[f"r|S0|{hh}"].astype(float) * amount(E[f"w|S0|{hh}"], g)
                for a in (1, 2): v = m[A & (g == gi) & P[a] & np.isfinite(m)]; ok &= bool(len(v) and v.mean() > 0)
            c["이웃"] = ok
        o["c"] = c; o["pass"] = all(c.values())
    return rows


def low52(E, ctl):
    """③ 52주 저점 부근 신호의 20·252거래일 보유(판정) + 모든 보유 기간(관찰)."""
    day, g, bk = E["day"], E["g"], E["bk"]; P = per(day); ym = day // 100; yr = day // 10000; num = lambda v: None if v is None or not np.isfinite(v) else round(float(v), 4); rows, obs = [], []; C = {}
    for hi in (0, 1):
        q = ctl[ctl.h == hi]; C[hi] = dict(zip(zip(q.day.astype(int), q.g.astype(int), q.bk.astype(int)), q["sum"] / q["count"]))
    key = list(zip(day.tolist(), g.tolist(), bk.tolist())); cv = {hh: np.array([C[i].get(k, np.nan) for k in key]) for i, hh in enumerate((20, 252))}
    for hh in L.HL:
        r, ix, dd = (E[f"{a}|{hh}"].astype(float) for a in "HID"); x = r - ix
        for sg, sm in (("전체", E["A"]), ("황금·기회", E["B"])):
            for gi, gn in enumerate(G6):
                for b in range(4):
                    o = {"g": gn, "sig": sg, "b": b, "H": hh, "per": {}}; base = sm & (g == gi) & (bk == b) & np.isfinite(x)
                    for pn, pm in zip(PN, P):
                        q = base & pm; a = x[q]; o["per"][pn] = z = {"n": int(q.sum()), "d": int(len(np.unique(day[q]))), "ret": num(r[q].mean() if q.any() else None), "med": num(np.median(r[q]) if q.any() else None), "win": num((r[q] > 0).mean() if q.any() else None), "ix": num(ix[q].mean() if q.any() else None), "ex": num(a.mean() if q.any() else None), "beat": num((a > 0).mean() if q.any() else None), "es": num(tail(r[q])), "dd": num(dd[q].mean() if q.any() else None)}
                        z["p"] = mt(a, ym[q], {5: 1, 10: 1, 20: 1, 60: 3, 120: 6, 252: 12}[hh])[1]
                        if hh in cv: c = (r - cv[hh])[q]; c = c[np.isfinite(c)]; z["cn"], z["ctl"] = len(c), num(c.mean() if len(c) else None)
                    if hh in (20, 252) and b < 3:
                        a, y = x[base], yr[base]; u = np.unique(y); best = max(u, key=lambda k: a[y == k].sum()) if len(u) else None; o["nobest"] = num(a[y != best].mean() if len(u) > 1 else None); o["best"] = int(best) if best is not None else None; rows.append(o)
                    else: obs.append(o)
    q = holm([o["per"]["가운데"]["p"] if o["per"]["가운데"]["n"] >= 100 else np.nan for o in rows]); nn = lambda v: -1e9 if v is None else v
    for o, h in zip(rows, q):
        p = o["per"]; e = next(x for x in rows if x["g"] == "일반 ETF" and (x["sig"], x["b"], x["H"]) == (o["sig"], o["b"], o["H"]))["per"]; o["holm"] = num(h); c = {}; c["표본"] = all(p[a]["n"] >= 100 and p[a]["d"] >= 40 for a in PN); c["지수보다"] = bool(np.isfinite(h) and h < .05 and all(nn(p[a]["ex"]) > 0 for a in PN)); c["신호몫"] = all(nn(p[a]["ctl"]) > 0 for a in ("가운데", "뒤")); c["비용뒤+"] = all(nn(p[a]["ret"]) > 0 and nn(p[a]["med"]) > 0 for a in PN); c["한해빼도"] = nn(o["nobest"]) > 0
        if o["g"] in G6[:4]:
            n = sum(e[a]["n"] for a in ("가운데", "뒤")); v = sum(e[a]["n"] * (e[a]["ex"] or 0) for a in ("가운데", "뒤")) / max(1, n); o["etf"] = "확인 못 함" if n < 100 else "같은 방향" if v > 0 else "반대"; c["ETF"] = o["etf"] != "반대"
        o["c"] = c; o["pass"] = all(c.values())
    # 회복·파는 법·나눠 사기(관찰)
    ex = []; ok = E["net252ok"] & E["A"]
    for gi, gn in enumerate(G6):
        for b in range(4):
            q = ok & (g == gi) & (bk == b); n = int(q.sum())
            if n < 30: continue
            dip, rec = E["dip"][q], E["rec"][q]; d = dip >= 0; back = d & (rec >= 0) & (rec < 999); o = {"g": gn, "b": b, "n": n, "dip": num(d.mean()), "rec": num(back.sum() / max(1, d.sum())), "rdays": num(np.median(rec[back]) if back.any() else None), "never": num((d & (rec == 999)).sum() / n), "dd": num(E["D|252"][q].mean()), "ddw": num(np.percentile(E["D|252"][q], 5))}
            for k, nm in (("H", "그대로"), ("T", "저점 이탈 매도"), ("P", "+20%에 반 익절"), ("F", "60일선 추세 추종"), ("M", "셋으로 나눠 사기")): v = E[f"{k}|252"][q].astype(float); o[nm] = {"mean": num(np.nanmean(v)), "med": num(np.nanmedian(v)), "win": num((v > 0).mean()), "es": num(tail(v)), "worst": num(np.nanmin(v))}
            o["spent"] = num(E["Ms"][q].mean()); o["ix"] = num(np.nanmean(E["I|252"][q])); ex.append(o)
    er = [{"g": gn, "b": b, "H": hh, "earn": bool(w), "n": int(q.sum()), "ex": num(np.nanmean((E[f"H|{hh}"] - E[f"I|{hh}"])[q]))} for gi, gn in enumerate(G6[:4]) for b in range(3) for hh in (20, 252) for w in (1, 0) for q in [E["A"] & (g == gi) & (bk == b) & (E["earn"] == bool(w)) & np.isfinite(E[f"H|{hh}"] - E[f"I|{hh}"])] if q.sum() >= 15]
    return rows, obs, ex, er


# ══ ④ 한 계좌 ══
W = {}


def sim(a):
    """(전략, 씨앗) → 날마다 자산(시작 1). 산 날 시가에 사고, 판 날 값으로 돌려받고, 나머지는 종가로 평가."""
    k, seed = a; D = W; r = np.random.default_rng(seed); nd = D["nd"]; cash, pos, eq, idle, nt = 1., [], np.ones(nd), np.zeros(nd), 0; av, ad, hd, hv = D["av"][k], D["xd"][k], D["hd"].get(k), D["hv"].get(k); prev = 1.; held = set(); late = 0.
    for t in range(nd):
        cash += late; late = 0.; c = D["by"][t]
        if len(c) and not (k == "현금 대기" and not D["bull"][t]):
            for q in r.permutation(c):
                if len(pos) >= 10 or cash <= 1e-9: break
                if D["tid"][q] in held: continue
                m = min(prev * .1, cash); cash -= m; pos.append([q, m, False]); held.add(D["tid"][q]); nt += 1
        keep = []; v = 0.
        for p in pos:
            q, m, h = p
            if hd is not None and not h and hd[q] == t: late += m * hv[q]; p[2] = h = True
            if ad[q] == t: late += m * (av[q] - (hv[q] if h else 0)); held.discard(D["tid"][q]); continue
            px = D["C"][t, D["tid"][q]]; v += m * (.5 if h else 1) * px / D["buy"][q]; keep.append(p)
        pos = keep; eq[t] = cash + late + v; idle[t] = (cash + late) / eq[t]; prev = eq[t]
    return k, seed, eq, float(idle.mean()), nt


def perf(eq, day, a, b):
    i = np.flatnonzero((day >= a) & (day <= b)); s = eq[max(i[0] - 1, 0)]; x = eq[i] / s; y = len(i) / 252; c = x[-1] ** (1 / y) - 1; d = float((x / np.maximum.accumulate(np.r_[1, x])[1:] - 1).min()); return float(c), d, float(c / -d) if d < 0 else np.nan


def account(E, S, ix, out, seeds=50, jobs=4):
    R = {}
    for m in L.IDX:
        z = ix[m]; s = np.flatnonzero(z["day"] >= 20080101)[0]; cal = z["day"][s:]; nd = len(cal); nm = E["names"]; us = np.array([S[t]["m"] == m and S[t]["kind"] != "레버리지" for t in nm]); q = np.flatnonzero(E["A"] & E["aok"] & us[E["tid"]]); e = np.searchsorted(cal, E["eday"][q]); ok = (e < nd); ok &= cal[np.minimum(e, nd - 1)] == E["eday"][q]; q, e = q[ok], e[ok]; C = np.full((nd, len(nm)), np.nan, np.float32); idx = {}
        for t in np.unique(E["tid"][q]):
            y = S[nm[t]]; j = np.searchsorted(y["day"], cal, side="right") - 1; C[:, t] = np.where(j >= 0, y["C"][np.maximum(j, 0)], np.nan); idx[t] = y["day"]
        def cald(off):                                    # 산 날부터 off거래일째(종목 기준) → 지수 달력의 날 번호
            o = np.full(len(q), -9); b = np.flatnonzero(off >= 0)
            for a in b: y = idx[E["tid"][q[a]]]; o[a] = min(np.searchsorted(cal, y[E["e"][q[a]] + off[a]]), nd - 1)
            return o
        ma = pd.Series(z["C"]).rolling(200).mean().to_numpy(); bull = np.r_[False, (z["C"] > ma)[:-1]][s:]; by = [[] for _ in range(nd)]
        for a, t in enumerate(e): by[t].append(a)
        W.clear(); W.update(nd=nd, by=[np.array(b, int) for b in by], bull=bull, tid=E["tid"][q], buy=E["buy"][q] * (1 + E["cb"][q]), C=C, av={k: E[f"av|{k}"][q].astype(float) for k in STR}, xd={k: cald(E[f"ad|{k}"][q].astype(int)) for k in STR}, hd={"분할 익절": cald(E["hd|분할 익절"][q].astype(int))}, hv={"분할 익절": E["hv|분할 익절"][q].astype(float)})
        with mp.get_context("fork").Pool(jobs) as p: rr = p.map(sim, [(k, i) for k in STR for i in range(seeds)], chunksize=5)
        bh = z["C"][s:] / z["O"][s] * (1 - X.IXC); pp = {"전체": (20080101, 20261231), **L.PER}; I = {a: perf(bh, cal, *v) for a, v in pp.items()}; o = {"n": len(q), "days": [int(cal[0]), int(cal[-1])], "지수 단순 보유": {a: [round(x, 4) for x in v] for a, v in I.items()}, "curve": {"day": cal[::21].tolist(), "지수 단순 보유": np.round(bh[::21], 4).tolist()}}
        for k in STR:
            T = [x for x in rr if x[0] == k]; V = {a: np.array([perf(x[2], cal, *v) for x in T]) for a, v in pp.items()}; win = [all(V[a][i, 2] > I[a][2] for a in PN) and sum(V[a][i, 0] > I[a][0] for a in PN) >= 2 for i in range(seeds)]; md = int(np.argsort([x[2][-1] for x in T])[seeds // 2]); o[k] = {**{a: {"cagr": [round(float(f(V[a][:, 0])), 4) for f in (np.median, np.min, np.max)], "mdd": [round(float(f(V[a][:, 1])), 4) for f in (np.median, np.min, np.max)], "ratio": round(float(np.median(V[a][:, 2])), 3)} for a in pp}, "idle": round(float(np.mean([x[3] for x in T])), 3), "trades": int(np.median([x[4] for x in T])), "win": int(sum(win)), "pass": sum(win) >= 45}; o["curve"][k] = np.round(T[md][2][::21], 4).tolist()
        R[m] = o
    return R


def selftest():
    bad = 0

    def ok(n, a, b, t=1e-9):
        nonlocal bad; c = np.allclose(a, b, atol=t); bad += not c; print("통과" if c else "실패", n, "" if c else (a, b))
    ok("Holm 손계산", holm([.01, .04, .03]), [.03, .06, .06]); ok("Holm 빈 칸도 셈", holm([.01, np.nan])[0], .02); ok("나쁜 5% = 100건 중 5건 평균", tail(np.arange(100.)), 2); ok("같은 위험: 손절 폭 10% → 500만 원", amount(np.array([.1, .01, .01]), np.array([0, 0, 5])), [500, 1000, 500])
    r = np.random.default_rng(3); ym = np.repeat([202001 + i for i in range(12)], 40); z = np.mean([mt(r.normal(0, 1, 480) + np.repeat(r.normal(0, .5, 12), 40), ym, 1)[1] < .05 for _ in range(600)]); ok(f"아무 차이 없을 때 p<.05 비율 {z:.3f} (달마다 쏠린 가짜 자료)", z < .13, True)
    # 계좌 손계산: 이틀 간격 두 종목, 값 100→110에 팖
    C = np.array([[100, 50], [105, 50], [110, 50], [110, 60], [110, 60]], float); W.clear(); W.update(nd=5, by=[np.array([0]), np.array([1]), np.array([], int), np.array([], int), np.array([], int)], bull=np.ones(5, bool), tid=np.array([0, 1]), buy=np.array([100., 50.]), C=C, av={"손절": np.array([1.1, 1.2])}, xd={"손절": np.array([2, 3])}, hd={}, hv={}); _, _, eq, idle, nt = sim(("손절", 0)); m1 = 1.005 * .1 if False else .1; ok("계좌 손계산", eq, [1, 1.005, 1.01, 1.01 + .2 * m1, 1.01 + .2 * m1], 1e-9) ; ok("매매 수", nt, 2)
    W.update(hd={"분할 익절": np.array([1, -9])}, hv={"분할 익절": np.array([.55, 0])}, av={"분할 익절": np.array([1.05, 1.])}, xd={"분할 익절": np.array([2, -9])}); eq = sim(("분할 익절", 0))[2]; ok("반 익절 뒤 나머지 판 값", eq[2], 1 - .2 + .1 * 1.05 + .1, 1e-3); c, d, q = perf(np.r_[1, 1.1, .99, 1.2], np.array([20080102, 20080103, 20080104, 20080107]), 20080101, 20081231); ok("가장 깊은 하락 −10%", d, -.1); print("실패", bad); return bad


if __name__ == "__main__":
    ap = argparse.ArgumentParser(); ap.add_argument("--selftest", action="store_true"); ap.add_argument("--xs"); ap.add_argument("--tab", nargs="+"); ap.add_argument("--out", default="/tmp/xs"); a = ap.parse_args()
    if a.selftest: sys.exit(1 if selftest() else 0)
    Z = pickle.load(open(a.xs, "rb")); E = Z["E"]; t0 = time.time(); R = {"stops": stops(E)}; R["low"], R["lowobs"], R["lowex"], R["lowearn"] = low52(E, Z["ctl"]); R["repl"] = {"S0로 바뀐 비율(20일선이 산 값보다 위)": float(E["s0rep"].mean()), "매물대 없음": float(E["nozone"].mean()), "스윙 저점 없음": float(E["noswing"].mean()), "작은 주식(판정 제외)": int((E["g"] == 6).sum())}; print("판정", round(time.time() - t0), "초", flush=True)
    if a.tab: S, *_, ix = L.load(a.tab); R["acct"] = account(E, S, ix, a.out)
    json.dump(R, open(os.path.join(a.out, "xs.json"), "w"), ensure_ascii=False, separators=(",", ":"), default=lambda v: v.item())
    print("통과:", [(o["g"], o["H"], o["k"]) for o in R["stops"] if o.get("pass")], [(o["g"], o["sig"], o["b"], o["H"]) for o in R["low"] if o["pass"]], {m: [k for k in STR if v[k]["pass"]] for m, v in R.get("acct", {}).items()}); print(R["repl"], round(time.time() - t0), "초")
