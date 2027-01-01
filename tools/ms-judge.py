#!/usr/bin/env python3
"""최적 매도 전략 연구 — 조합 고르기 · 전진 방식 · 판정(읽기 전용). 기준: docs/2027-01-01-sell-prereg.md

사용: python tools/ms-judge.py --ms DIR/ms.pkl --out DIR      시험: python tools/ms-judge.py --selftest [--ms 가짜/ms.pkl]
"""
import argparse
import importlib.util
import itertools
import json
import os
import sys
import time

import numpy as np
import pandas as pd
from scipy import stats

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
_s = importlib.util.spec_from_file_location("msl", os.path.join(ROOT, "tools/ms-lab.py"))
M = importlib.util.module_from_spec(_s); sys.modules["msl"] = M; _s.loader.exec_module(M); X = M.X

RULES = [(s, t, h) for s in range(7) for t in range(6) for h in M.HOLD]; GRID = list(itertools.product(range(len(RULES)), range(3), range(4), range(2))); BASE = RULES.index((2, 1, 20)); NOW = GRID.index((BASE, 0, 0, 0))
OBJ = ["수익률형", "위험 대비형", "승률형"]; MK = ["미국", "한국"]; SPLIT = ((2013, 2019), (2020, 2026)); SWITCH = .005; MIN0, MINP = 50, 100; SEEDS = 10
num = lambda v, k=4: None if v is None or not np.isfinite(v) else round(float(v), k)


def rob(psi, est, b):
    """겹침·쏠림을 넣은 검정(코사인 가중, t 분포 b). 한쪽 p."""
    T = len(psi); s = (np.arange(T) + .5) / T; W = np.sqrt(2) * np.cos(np.pi * np.arange(1, b + 1)[:, None] * s); se = np.sqrt(((W @ psi) ** 2).mean()); return float(stats.t.sf(est / se, b)) if se > 0 else 1.


def holm(p): p = np.asarray(p, float); o = np.argsort(p); n = len(p); q = np.empty(n); q[o] = np.minimum(np.maximum.accumulate(p[o] * (n - np.arange(n))), 1); return q


def text(k): e, r, z, d = GRID[k] if isinstance(k, (int, np.integer)) else k; s, t, h = RULES[e]; return f"손절 {M.STOP[s]} · 이익 {M.TAKE[t]} · 최대 {h}일 · {M.REG[r]} · {M.SIZE[z]} · 노는 돈 {M.IDLE[d]}"


# ══ 고르기 ══ Y[조합, 순서, 해, 10] = 해마다 누적값
def score(Y, e):
    """e번째 해 말까지의 자료만으로 잰 (연복리, 연복리÷낙폭, 승률)과 자격."""
    y = Y[:, :, e].astype(float); yrs = y[..., 9].mean() / 252; n = y[..., 2].mean(1); c = (np.maximum(y[..., 0], 1e-9) ** (1 / yrs) - 1).mean(1); dd = np.abs(y[..., 1]).mean(1); g, l = y[..., 4].mean(1), y[..., 5].mean(1)
    return np.stack([c, c / np.maximum(dd, .01), y[..., 3].mean(1) / np.maximum(n, 1)]), n >= MIN0, (c > 0) & (g > l)


def choose(Y, e):
    """그때까지의 성적으로 목적마다 하나. 자격 있는 것이 없으면 지금 규칙."""
    v, ok, pos = score(Y, e); out = []
    for o in range(3):
        q = ok & pos if o == 2 else ok; out.append(int(np.argmax(np.where(q, v[o], -np.inf))) if q.any() else NOW)
    return out


def perf(eq):
    """자산 줄 하나: 연복리 · 최대 낙폭 · 비율"""
    yrs = (len(eq) - 1) / 252; c = (eq[-1] / eq[0]) ** (1 / yrs) - 1; dd = (eq / np.maximum.accumulate(eq) - 1).min(); return c, dd, c / max(-dd, .01)


class Book:
    """전진 방식으로 이어 붙인 성적. 조합별 날마다 자산은 한 번만 만들고 다시 쓴다."""
    def __init__(s, K, km=1.): s.K, s.km, s.mem = K, km, {}; y = K.I["day"] // 10000; s.y = y; s.first = {int(a): int(np.searchsorted(y, a)) for a in np.unique(y)}; s.idx = np.cumprod(K.I["ov"] * K.I["oc"])

    def get(s, k):
        key = k if not isinstance(k, dict) else json.dumps(k, sort_keys=True)
        if key not in s.mem:
            if isinstance(k, dict): R, r, z, d = k["R"], k["r"], k["z"], k["d"]
            else: e, r, z, d = GRID[k]; R = M.rule(*RULES[e])
            s.mem[key] = s.K.one(R, r, z, d, s.km)
        return s.mem[key]

    def path(s, picks):
        """{해: 조합} → 순서마다 이어 붙인 자산(첫 해 앞날부터)과 해마다 거래 셈."""
        ys = sorted(picks); i0 = s.first[ys[0]] - 1; n = s.K.nd - i0; S = len(s.K.orders); out = np.ones((S, n)); cnt = {}; lev = np.ones(S); prev = None
        for y in ys:
            eq, yr = s.get(picks[y]); a = s.first[y]; b = s.first.get(y + 1, s.K.nd)
            if prev is not None and picks[y] != prev: lev = lev * (1 - SWITCH * s.km)
            seg = eq[:, a:b] / eq[:, a - 1:a]; out[:, a - i0:b - i0] = lev[:, None] * seg; lev = out[:, b - i0 - 1].copy(); j = y - s.K.y0; cnt[y] = np.c_[yr[:, j, 2:7] - yr[:, j - 1, 2:7], yr[:, j, 8:10] - yr[:, j - 1, 8:10], yr[:, j, 7]]; prev = picks[y]
        return i0, out, cnt

    def part(s, i0, out, cnt, a, b):
        """기간 하나의 성적(순서 가운데값)."""
        p, q = s.first[a] - 1, (s.first.get(b + 1, s.K.nd)) - 1; P = np.array([perf(e[p - i0:q - i0 + 1]) for e in out]); c = np.sum([cnt[y] for y in range(a, b + 1)], 0); ix = perf(s.idx[p:q + 1]); m = np.median; nn = np.maximum(c[:, 0], 1)
        win = c[:, 1] / nn; lo = np.maximum(c[:, 0] - c[:, 1], 1e-9); ag, al = c[:, 2] / np.maximum(c[:, 1], 1e-9), c[:, 3] / lo
        return {"c": m(P[:, 0]), "dd": m(P[:, 1]), "k": m(P[:, 2]), "n": m(c[:, 0]), "win": m(win), "wl": m(ag / np.maximum(al, 1e-9)), "days": m(c[:, 4] / nn), "idle": m(c[:, 5] / c[:, 6]), "worst": min(cnt[y][:, 7].min() for y in range(a, b + 1)), "ic": ix[0], "idd": ix[1], "ik": ix[2], "cs": [float(v) for v in np.quantile(P[:, 0], (0, 1))]}


def alpha(B, i0, out, a=2013, b=2026):
    """지수와 같이 움직인 몫을 뺀 월 초과수익과 p(순서 가운데값)."""
    p, q = B.first[a] - 1, B.first.get(b + 1, B.K.nd) - 1; d = B.K.I["day"][p:q + 1]; e = np.r_[0, np.flatnonzero(np.diff(d[1:] // 100) != 0) + 1, len(d) - 1]; x = np.diff(np.log(B.idx[p:q + 1][e])); R = []
    for s in out:
        y = np.diff(np.log(s[p - i0:q - i0 + 1][e])); x_, y_ = np.expm1(x), np.expm1(y); v = x_ - x_.mean(); be = (v @ y_) / (v @ v); al = y_.mean() - be * x_.mean(); r = y_ - al - be * x_; h = r * (1 - x_.mean() * v / (v @ v) * len(x_)) / len(x_); R.append((al * 12, be, rob(h, al, max(3, len(x_) // 9))))
    return [float(v) for v in np.median(R, 0)]


def ruin(eq, n=2000, H=2520, k=60):
    r = np.diff(np.log(eq)); g = np.random.default_rng(11); c = np.r_[0, np.cumsum(np.r_[r, r[:k]])]; s = g.integers(0, len(r), (n, H // k)); lo = np.zeros(n); v = np.zeros(n)
    for a in range(H // k):
        w = c[s[:, a, None] + np.arange(0, k + 1, 5)] - c[s[:, a]][:, None]; lo = np.minimum(lo, v + w.min(1)); v += w[:, -1]
    return float((lo <= np.log(.5)).mean()), float((lo <= np.log(.2)).mean())


def near(k):
    """이웃 값들. 조합에 있는 것만."""
    e, r, z, d = GRID[k]; s, t, h = RULES[e]; kw = []; j = M.HOLD.index(h); V = []
    if s == 1: kw += [{"m": .08}, {"m": .12}]
    if s == 2: kw += [{"m": 1.}, {"m": 2.}]
    if s == 3: kw += [{"m": 2.5}, {"m": 3.5}]
    if s in (4, 5, 6): kw += [{"m": .25}, {"m": 1.}]
    if s == 6: kw += [{"wait": 2}, {"wait": 4}]
    if t == 1: kw += [{"a1": 1., "a2": 2.5}, {"a1": 2., "a2": 3.5}]
    if t in (2, 5): kw += [{"a1": 1.}, {"a1": 2.}]
    if t in (3, 5): kw += [{"trk": 2.5}, {"trk": 3.5}]
    if t == 4: kw += [{"ma": 40}, {"ma": 80}]
    for w in kw: V.append({"R": M.rule(s, t, h, **w), "r": r, "z": z, "d": d})
    for q in (j - 1, j + 1):
        if 0 <= q < len(M.HOLD): V.append({"R": M.rule(s, t, M.HOLD[q]), "r": r, "z": z, "d": d})
    return V


def better(o, v, now):
    """합격선 2: 지수보다(승률형은 지금 규칙보다 5%p + 비율이 지수 이상)."""
    return bool(v["c"] > v["ic"] if o == 0 else v["k"] > v["ik"] if o == 1 else v["win"] >= now["win"] + .05 and v["k"] >= v["ik"])


key = ("c", "k", "win")


# ══ 묶음 하나 ══
def universe(D, mk, u, log=print, draws=M.DRAWS):
    t0 = time.time(); E = M.pick(D, mk, u); J = {"mk": mk, "u": u, "n": len(E["day"])}
    ex, rg, sz, idl = map(list, zip(*GRID)); rules = [M.rule(*r) for r in RULES]; K = M.Desk(D, mk, E, SEEDS); Y = K.grid(rules, ex, rg, sz, idl, BASE); B, B2 = Book(K), Book(K, 2.); ly = K.y0 + K.ny - 1; YS = range(2013, ly + 1); picks = [{} for _ in OBJ]
    for y in YS:
        for o, k in enumerate(choose(Y, y - 1 - K.y0)): picks[o][y] = k
    fix = choose(Y, 2021 - K.y0); nowp = B.path({y: NOW for y in YS}); now = [B.part(*nowp, *s) for s in SPLIT]; J["now"] = [*now, B.part(*nowp, 2013, ly)]; J["now22"] = n22 = B.part(*nowp, 2022, ly); nowp2 = B2.path({y: NOW for y in YS}); now2 = [B2.part(*nowp2, *s) for s in SPLIT]; J["obj"] = []
    for o in range(3):
        P = B.path(picks[o]); V = [B.part(*P, *s) for s in SPLIT]; W = B.part(*P, 2013, ly); P2 = B2.path(picks[o]); V2 = [B2.part(*P2, *s) for s in SPLIT]; al = alpha(B, P[0], P[1], 2013, ly); F = B.path({y: fix[o] for y in YS}); f22 = B.part(*F, 2022, ly); nb = []
        for w in near(fix[o]): nb.append(B.part(*B.path({y: w for y in range(2022, ly + 1)}), 2022, ly))
        med = P[1][np.argsort(P[1][:, -1])[len(P[1]) // 2]]; d = B.K.I["day"][P[0]:]; roll = med[252:] / med[:-252] - 1; me = np.r_[np.flatnonzero(np.diff(d // 100) != 0), len(d) - 1]
        ck = {"횟수": all(v["n"] >= MINP for v in V), "지수": all(better(o, v, n) for v, n in zip(V, now)), "지금 규칙": all(v[key[o]] > n[key[o]] for v, n in zip(V, now)), "비용 두 배": all(better(o, v, n) for v, n in zip(V2, now2)), "고정형·이웃": better(o, f22, n22) and all(better(o, v, n22) for v in nb)}
        J["obj"].append({"picks": {int(y): int(k) for y, k in picks[o].items()}, "V": V, "W": W, "V2": V2, "alpha": al, "fix": int(fix[o]), "f22": f22, "near": nb, "ruin": ruin(med), "y1": float(roll.min()), "ck": ck, "line": [int(d[i]) // 100 for i in me], "eq": [round(float(v), 4) for v in med[me]]})
    i0 = nowp[0]; ix = B.idx[i0:] / B.idx[i0]; nm = nowp[1][np.argsort(nowp[1][:, -1])[SEEDS // 2]]; J["idx"] = {"eq": [round(float(v), 4) for v in ix[me]], "ruin": ruin(ix), "y1": float((ix[252:] / ix[:-252] - 1).min()), "now": [round(float(v), 4) for v in nm[me]], "nowruin": ruin(nm), "nowy1": float((nm[252:] / nm[:-252] - 1).min())}
    J["fac"] = factor(Y, K); J["best"] = top(Y, K); t1 = time.time(); J["fake"] = []
    # 신호 없는 계좌: 같은 절차
    r = np.random.default_rng(29 + mk * 10 + u)
    for c in range(draws):
        Q = M.pick(D, mk, u, c)
        if len(Q["day"]) < 200: continue
        Q["grade"] = r.choice(E["grade"], len(Q["day"])); K2 = M.Desk(D, mk, Q, SEEDS); Z = K2.grid(rules, ex, rg, sz, idl, BASE); b = Book(K2); row = []
        for o in range(3): W = b.part(*b.path({y: choose(Z, y - 1 - K2.y0)[o] for y in YS}), 2013, ly); row.append({k: num(W[k]) for k in ("c", "k", "win", "n", "dd")})
        v, ok, _ = score(Z, K2.ny - 1); J["fake"].append({"n": len(Q["day"]), "obj": row, "now": num(v[0][NOW]), "med": num(np.median(v[0]))})
    for o, q in enumerate(J["obj"]): q["ck"]["신호 없는 계좌"] = len(J["fake"]) > 0 and all(q["W"][key[o]] > f["obj"][o][key[o]] for f in J["fake"])
    J["sec"] = [round(t1 - t0), round(time.time() - t1)]; log(f"  {MK[mk]} {M.UNI[u]} 신호 {len(E['day'])} · {J['sec']}초", flush=True); J["_"] = (B, E, fix); return J


def factor(Y, K):
    """다른 것은 그대로 두고 하나만 바꿨을 때의 연복리(앞 2013~19 · 뒤 2020~)와 낙폭 차이의 평균, 나아진 조합 비율."""
    a, b, c = 2012 - K.y0, 2019 - K.y0, K.ny - 1; e = Y[..., 0].astype(float); d = Y[..., 9].astype(float); y = lambda p, q: (np.maximum(e[:, :, q] / e[:, :, p], 1e-9) ** (252 / (d[:, :, q] - d[:, :, p])) - 1).mean(1); v = np.stack([y(a, b), y(b, c), Y[:, :, c, 1].mean(1), Y[:, :, c, 3].mean(1) / np.maximum(Y[:, :, c, 2].mean(1), 1)]).reshape(4, 7, 6, 5, 3, 4, 2); out = {}
    for ax, (nm, L, b0) in enumerate((("손절", M.STOP, 2), ("이익", M.TAKE, 1), ("보유 한도", M.HOLD, 0), ("국면", M.REG, 0), ("금액", M.SIZE, 0), ("노는 돈", M.IDLE, 0)), 1):
        w = np.moveaxis(v, ax, 1); w = w.reshape(4, w.shape[1], -1); q = w - w[:, b0:b0 + 1]; out[nm] = {str(l): [*(num(x) for x in q[:, i].mean(1)), num((q[0, i] > 0).mean(), 3), num((q[1, i] > 0).mean(), 3)] for i, l in enumerate(L)}
    return out


def top(Y, K):
    """참고: 전 기간을 다 보고 고른 1등(실제로는 미리 알 수 없는 값)과 그 조합들의 분포."""
    v, ok, pos = score(Y, K.ny - 1); return {"k": choose(Y, K.ny - 1), "c": [num(x) for x in np.quantile(v[0], (0, .25, .5, .75, 1))], "v": [num(np.max(np.where(ok & (pos if o == 2 else True), v[o], -np.inf))) for o in range(3)]}


# ══ 종류별 보유 기간 ══
def horizons(D):
    E = D["E"]; out = []; H = (5, 10, 20, 60, 126, 252, 504); real = E["draw"] < 0
    for mk in (0, 1):
        I = D["I"][mk]; cl = np.cumprod(I["ov"] * I["oc"]); op = cl / I["oc"]
        for g in range(7):
            i = np.flatnonzero(real & (E["mk"] == mk) & (E["g"] == g))
            if len(i) < 100: continue
            e = {k: v[i] for k, v in E.items()}; row = {"mk": mk, "g": M.A.GN[g], "n": len(i), "h": {}}
            for h in H:
                (_, _, fv, fd, _, _), _ = M.run(D, e, M.rule(0, 0, h)); q = fd >= 0; x = fv[q] - cl[fd[q]] / op[e["ent"][q]] * (1 - M.X.IXC) ** 2; ab = fv[q] - 1; ym = e["day"][q] // 100; t = (ym // 100 - 2008) * 12 + ym % 100 - 1; p = []
                for a, b in ((0, 107), (108, 167), (168, 999)):
                    z = (t >= a) & (t <= b)
                    if z.sum() < 30: p.append(None); continue
                    w = pd.Series(x[z]).groupby(t[z]).mean().reindex(range(int(t[z].min()), int(t[z].max()) + 1)); o = w.notna(); m = w.mean(); pv = rob(np.where(o, w - m, 0) / o.sum(), abs(m), max(3, int(len(w) / max(1, h / 21) / 3))); p.append([int(z.sum()), num(m), num(min(1, 2 * pv)), num(ab[z].mean()), num((ab[z] > 0).mean(), 3)])
                row["h"][h] = p
            out.append(row)
    return out


# ══ 사례 ══
def cases(D, res):
    """지금 규칙으로 손절된 신호 중 산 뒤 252거래일이 지난 가장 최근 것. 비자 · 미국 성장주 · 한국 주식."""
    E, F, off, nm = D["E"], D["F"], D["off"], D["names"]; out = []; real = E["draw"] < 0
    for lab, q in (("비자", (np.array(nm)[E["tid"]] == "V")), ("미국 성장주", (E["mk"] == 0) & (E["g"] == 1)), ("한국 주식", (E["mk"] == 1) & np.isin(E["g"], (2, 3)))):
        i = np.flatnonzero(real & q & (E["i0"] + 252 < E["n1"]))
        if not len(i): continue
        e = {k: v[i] for k, v in E.items()}; (hv, hd, fv, fd, how, pos), _ = M.run(D, e, M.rule(2, 1, 20)); z = np.flatnonzero(how == 1)
        if not len(z): continue
        z = z[np.lexsort((np.array(nm)[e["tid"][z]], -e["day"][z]))]; z = z[0]; a = i[z]; o = {k: v[a:a + 1] for k, v in E.items()}; t = int(E["tid"][a]); u = 1 if int(E["g"][a]) in (0, 2) else 2 if int(E["g"][a]) in (1, 3) else 0; r = next((v for v in res if v["mk"] == int(E["mk"][a]) and v["u"] == u), None); W = [("지금 규칙", NOW)] + ([(OBJ[j], r["obj"][j]["fix"]) for j in range(3)] if r else []); X_ = []
        for name, k in W:
            ex, rg, _, _ = GRID[k]; R = M.rule(2, 1, 20) if rg == 2 and not o["up"][0] else M.rule(*RULES[ex]); (v1, d1, v2, d2, h2, p2), _ = M.run(D, o, R); ln, _ = M.line(o, R["s"], R["m"]); cal = D["I"][int(E["mk"][a])]["day"]; x = lambda d: int(cal[d]) if d >= 0 else None
            X_.append({"name": name, "k": int(k), "skip": bool(rg == 1 and not o["up"][0]), "line": num(ln[0], 4) if R["s"] else None, "half": x(d1[0]), "out": x(d2[0]), "how": int(h2[0]), "ret": num(v1[0] + v2[0] - 1) if d2[0] >= 0 else None, "last": num(F["C"][off[t + 1] - 1] / o["buy"][0] - 1)})
        b = int(E["i0"][a]); last = max([b + 60] + [int(np.searchsorted(F["day"][off[t]:off[t + 1]], w["out"] or 99999999, side="right")) + off[t] + 20 for w in X_]); s0, s1 = max(off[t], b - 60), min(off[t + 1], last, b + 540); out.append({"lab": lab, "t": nm[t], "mk": int(E["mk"][a]), "day": int(E["day"][a]), "buy": num(E["buy"][a]), "grade": int(E["grade"][a]), "g": M.A.GN[int(E["g"][a])], "up": bool(E["up"][a]), "exits": X_, "bars": [[int(F["day"][j]), *(num(F[c][j], 3) for c in "OHLC")] for j in range(s0, s1)]})
    return out


def main(path, out, only=None):
    D = M.load(path); R = []; t0 = time.time()
    for mk in (0, 1):
        for u in range(5):
            if only and f"{mk}{u}" not in only: continue
            n = len(M.pick(D, mk, u)["day"])
            if n < 300: print("  신호가 적어 넘어감", MK[mk], M.UNI[u], n); continue
            R.append(universe(D, mk, u))
    P = [(a, o) for a in range(len(R)) for o in range(3)]; q = holm([R[a]["obj"][o]["alpha"][2] for a, o in P]); ok = []
    f = lambda v: f"{v * 100:+.1f}%"
    for (a, o), p in zip(P, q):
        v = R[a]["obj"][o]; v["holm"] = float(p); v["ck"]["초과수익"] = bool(p < .05 and v["alpha"][0] > 0); v["pass"] = all(v["ck"].values()); ok.append(v["pass"])
    print("\n지수·지금 규칙(2013~)"); [print(f"  {MK[r['mk']]} {M.UNI[r['u']]}: 지수 연 {f(r['now'][2]['ic'])} 낙폭 {f(r['now'][2]['idd'])} · 지금 규칙 연 {f(r['now'][2]['c'])} 낙폭 {f(r['now'][2]['dd'])} 승률 {r['now'][2]['win'] * 100:.0f}% 놀던 돈 {r['now'][2]['idle'] * 100:.0f}%") for r in R]
    print("\n전진 방식 2013~ (연복리 / 지수 대비 / 낙폭 / 승률 / 손익비 / 횟수 | 앞·뒤 지수 대비 | 초과 p→보정 | 신호 없는 계좌 최고)")
    for r in R:
        for o in range(3): v = r["obj"][o]; w = v["W"]; print(f"  {MK[r['mk']]} {M.UNI[r['u']]:5s} {OBJ[o]:6s} {f(w['c'])} / {f(w['c'] - w['ic'])} / {f(w['dd'])} / {w['win'] * 100:.0f}% / {w['wl']:.2f} / {w['n']:.0f} | {f(v['V'][0]['c'] - v['V'][0]['ic'])} {f(v['V'][1]['c'] - v['V'][1]['ic'])} | {v['alpha'][2]:.3f}→{v['holm']:.2f} | {f(max([x['obj'][o]['c'] for x in r['fake']] or [np.nan]))} | {'합격' if v['pass'] else '미통과: ' + ', '.join(k for k, b in v['ck'].items() if not b)}")
    print("\n고정형(2008~2021에 고름 → 2022~)")
    for r in R:
        for o in range(3): v = r["obj"][o]; w = v["f22"]; print(f"  {MK[r['mk']]} {M.UNI[r['u']]} {OBJ[o]}: {text(v['fix'])} → 연 {f(w['c'])} (지수 {f(w['ic'])}) 낙폭 {f(w['dd'])} 승률 {w['win'] * 100:.0f}%")
    hz = horizons(D); cs = cases(D, R)
    for r in R: r.pop("_")
    json.dump({"uni": R, "hz": hz, "case": cs, "rules": RULES, "last": int(D["I"][0]["day"][-1])}, open(os.path.join(out, "ms.json"), "w"), ensure_ascii=False, separators=(",", ":"), default=lambda v: v.item() if hasattr(v, "item") else list(v)); print("\n합격", sum(ok), "/", len(ok), "·", round(time.time() - t0), "초"); return sum(ok)


def selftest(path=None):
    bad = 0

    def ok(n, c):
        nonlocal bad; bad += not c; print("통과" if c else "실패", n)
    ok("조합 수 5,040", len(GRID) == 5040 and len(RULES) == 210); ok("지금 규칙 번호", text(NOW) == "손절 지금 규칙(1.5배 장중) · 이익 지금 규칙(반씩 익절) · 최대 20일 · 그대로 · 같은 금액 · 노는 돈 현금"); ok("Holm", np.allclose(holm([.01, .04, .03]), [.03, .06, .06]))
    r = np.random.default_rng(1); Y = np.zeros((len(GRID), 2, 6, 10)); Y[..., 0] = np.exp(np.cumsum(r.normal(.05, .1, Y.shape[:3]), 2)); Y[..., 1] = -.2; Y[..., 2] = 100; Y[..., 3] = r.integers(30, 70, Y.shape[:3]); Y[..., 4] = 5; Y[..., 5] = 4; Y[..., 9] = 252 * np.arange(1, 7); a = choose(Y, 3); Z = Y.copy(); Z[:, :, 4:] = r.random(Z[:, :, 4:].shape) * 9; ok("뒤의 해를 바꿔도 고르는 것이 같음", choose(Z, 3) == a and choose(Z, 5) != choose(Y, 5)); Y[..., 2] = 10; ok("횟수가 모자라면 지금 규칙", choose(Y, 3) == [NOW] * 3)
    p = [rob(v - v.mean(), v.sum(), 18) for v in (r.normal(0, 1, (4000, 168)))]; ok(f"우연일 때 p<0.05 비율 {np.mean(np.array(p) < .05):.3f}", .035 < np.mean(np.array(p) < .05) < .065); x = np.exp(np.cumsum(np.r_[0, r.normal(-.002, .03, 3000)])); ok("반토막·파산 확률은 0~1이고 파산이 더 작음", 0 <= ruin(x)[1] <= ruin(x)[0] <= 1)
    if path:
        D = M.load(path); E = M.pick(D, 0, 0); K = M.Desk(D, 0, E, 3); B = Book(K); ks = [NOW, 1234, 4000, 2222]; rules = [M.rule(*q) for q in RULES]; g = [GRID[k] for k in ks]; Y = K.grid(rules, *[[v[j] for v in g] for j in range(4)], BASE); ok("묶음 계산과 하나씩 계산이 같음", all(np.allclose(Y[a], B.get(k)[1], rtol=2e-4, atol=2e-4) for a, k in enumerate(ks)))
        d0 = 20180629; c = int(np.searchsorted(K.I["day"], d0)); D2 = {**D, "F": {k: v.copy() for k, v in D["F"].items()}}; f = D2["F"]; z = f["day"] > d0
        for k in "OHLC": f[k][z] *= np.exp(r.normal(0, .2, z.sum()))
        E2 = {k: v.copy() for k, v in E.items()}; q = E["day"] < d0; same = True
        for k in ks: a = M.Desk(D2, 0, {k_: v[q] for k_, v in E2.items()}, 1); b = M.Desk(D, 0, {k_: v[q] for k_, v in E.items()}, 1); e, r_, s_, d_ = GRID[k]; same &= np.allclose(a.one(rules[e], r_, s_, d_)[0][:, :c - 1], b.one(rules[e], r_, s_, d_)[0][:, :c - 1])
        ok("뒤의 가격을 바꿔도 그날까지의 계좌가 같음", same); P = B.path({y: NOW for y in range(2013, 2027)}); e = B.get(NOW)[0]; a = B.first[2013] - 1; ok("한 조합만 이어 붙이면 원래 계좌와 같음", np.allclose(P[1], e[:, a:] / e[:, a:a + 1])); al = alpha(B, a, np.stack([B.idx[a:]] * 2)); ok("지수 자신은 초과수익 0 · 같이 움직임 1", abs(al[0]) < 1e-9 and abs(al[1] - 1) < 1e-9)
        W = B.part(*P, 2013, 2026); n = sum(float(np.median(v[:, 0])) for v in P[2].values()); ok("거래 횟수 셈", abs(W["n"] - n) <= 14); ok("이웃 조합", all(len(near(k)) >= 1 for k in range(0, 5040, 97)))
    print("실패", bad); return bad


if __name__ == "__main__":
    ap = argparse.ArgumentParser(); ap.add_argument("--selftest", action="store_true"); ap.add_argument("--ms"); ap.add_argument("--out", default="/tmp/ms"); ap.add_argument("--only", nargs="*"); a = ap.parse_args()
    if a.selftest: sys.exit(1 if selftest(a.ms) else 0)
    main(a.ms, a.out, a.only)
