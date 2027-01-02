#!/usr/bin/env python3
"""로봇 기간 만료 매도 점검(읽기 전용). 기준: docs/2027-01-02-robot-exit-prereg.md

자료는 tools/ms-lab.py가 만든 표(ms.pkl) 그대로 쓴다. 신호 산식도 로봇 규칙도 바꾸지 않는다.
사용: 시험 python tools/rx-lab.py --selftest
      계산 python tools/rx-lab.py --data DIR/ms.pkl --log backtest/robot-log.json
"""
import argparse
import base64
import gzip
import json
import os
import pickle
import sys
import time

import numpy as np
import pandas as pd
from numba import njit, prange
from scipy import stats

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
RULE = {"익절형": (.03, 10, 10), "기간형": (0., 20, 20)}                        # (익절, 기한, 연장 단위)
KIND = ["미국 개별주", "한국 개별주", "일반 ETF", "레버리지 ETF"]; WAY = ["가 추세", "나 지지선", "다 연장", "라 절반"]
PER = [(2008, 2016), (2017, 2021), (2022, 2026)]; IXC = .0012
DEF = {"ma": 20, "gap": .5, "cap": 60}


# ══ 준비: 이어 붙인 가격에서 종목마다 이동평균·RSI·변동폭 ══
def roll(x, off, w, how="mean"):
    out = np.full(len(x), np.nan)
    for a, b in zip(off[:-1], off[1:]): r = pd.Series(x[a:b]).rolling(w); out[a:b] = getattr(r, how)().to_numpy()
    return out


def prep(D):
    F, off, E = D["F"], D["off"], D["E"]; C, H, L = F["C"], F["H"], F["L"]; n = len(C); head = np.zeros(n, bool); head[off[:-1]] = True
    pc = np.r_[np.nan, C[:-1]]; pc[head] = np.nan; tr = np.fmax(H - L, np.fmax(np.abs(H - pc), np.abs(L - pc))); I = {"atr": roll(tr, off, 14), "lo20": roll(L, off, 20, "min"), "hi20": roll(H, off, 20, "max")}
    for w in (5, 15, 20, 30, 50): I[f"ma{w}"] = roll(C, off, w)
    dl = np.nan_to_num(C - pc); up, dn = pd.Series(np.maximum(dl, 0)), pd.Series(np.maximum(-dl, 0)); rs = np.full(n, np.nan)
    for a, b in zip(off[:-1], off[1:]):
        if b - a < 20: continue
        u, d = up[a:b].ewm(alpha=1 / 14, adjust=False, min_periods=14).mean().to_numpy(), dn[a:b].ewm(alpha=1 / 14, adjust=False, min_periods=14).mean().to_numpy(); rs[a:b] = 100 - 100 / (1 + u / np.maximum(d, 1e-12))
    I["hot"] = (roll(rs, off, 3, "max") >= 70); I["rsi"] = rs; f = np.zeros(n); q = E["draw"] < 0; f[E["i0"][q] - 1] = 1; I["fresh"] = roll(f, off, 5, "sum") > 0
    mk = np.zeros(n, np.int8); tm = {}; [tm.setdefault(int(t), int(m)) for t, m in zip(E["tid"], E["mk"])]
    for t, (a, b) in enumerate(zip(off[:-1], off[1:])): mk[a:b] = tm.get(t, 0)
    CI = {m: np.cumprod(D["I"][m]["ov"] * D["I"][m]["oc"]) for m in D["I"]}; CO = {m: np.r_[1., CI[m][:-1]] * D["I"][m]["ov"] for m in CI}; cix = F["cix"]; ir, r = np.zeros(n), np.nan_to_num(C / pc - 1)
    for m in CI: q = (mk == m) & (cix >= 0); k = np.flatnonzero(q); ir[k] = CI[m][cix[k]]
    pi = np.r_[np.nan, ir[:-1]]; pi[head] = np.nan
    with np.errstate(all="ignore"): x = np.where((pi > 0) & (ir > 0), ir / pi - 1, 0.)
    r = np.clip(r, -.5, .5); S = {k: roll(v, off, 250, "mean") for k, v in {"xy": x * r, "x": x, "y": r, "xx": x * x}.items()}
    with np.errstate(all="ignore"): I["beta"] = np.clip((S["xy"] - S["x"] * S["y"]) / (S["xx"] - S["x"] ** 2), 0, 6)
    I.update(mk=mk, CI=CI, CO=CO); return I


# ══ 기한 전: 익절에 닿았나 ══
@njit(cache=False)
def until(O, H, tv, i0, n1, buy, tk, tp, N):
    """(판 값, 판 자리, 기한 자리). 기한에 닿았으면 판 자리 −1. 자료가 모자라면 기한 자리 −1."""
    t = buy * (1 + tp)
    for d in range(N + 1):
        i = i0 + d
        if i >= n1: return 0., -1, -1
        if tv[i] and tp > 0 and H[i] >= t + tk * .999: return (max(O[i], t) if d else t), i, -1
    j = i0 + N
    while j < n1 and j < i0 + N + 5 and not tv[j]: j += 1
    return 0., -1, (j if j < n1 and tv[j] else -1)


# ══ 기한 뒤 ══
@njit(cache=False)
def after(O, H, C, tv, ma, m5, hot, fresh, j, n1, way, tgt, line, t2, M, cap, ctl):
    """기한날(j) 종가 뒤의 매도. way 0 추세 1 지지선 2 연장 3 절반(나머지 몫만) 4 대조군(ctl일 뒤 종가).
    (판 값, 자리, 시가인가, 까닭) — 까닭 1 익절 2 추세 3 지지선 4 연장 안 함 5 반등가 6 기간 끝. 자료가 먼저 끝나면 자리 −1."""
    go = 0; left = 3
    for k in range(cap + 1):
        i = j + k
        if i >= n1: return 0., -1, 0, 0
        if not tv[i]: continue
        if k:
            if go: return O[i], i, 1, go
            if tgt > 0 and H[i] >= tgt: return max(O[i], tgt), i, 0, 1
            if way == 3 and H[i] >= t2: return max(O[i], t2), i, 0, 5
            if k >= cap or (way == 3 and k >= 20) or (way == 4 and k >= ctl): return C[i], i, 0, 6
        if way == 0:
            if (C[i] < ma[i] and m5[i] < ma[i]) or (hot[i] and C[i] < m5[i]): go = 2
        elif way == 1 or way == 3:
            if C[i] < line: go = 3
        elif way == 2 and k % M == 0:
            if left == 0: return C[i], i, 0, 6
            if C[i] >= line and (C[i] > m5[i] or fresh[i]): left -= 1
            else: go = 4
    return C[j + cap], j + cap, 0, 6


@njit(parallel=True, cache=False)
def run_until(O, H, tv, i0, n1, buy, tk, tp, N):
    m = len(i0); p, a, b = np.zeros(m), np.full(m, -1, np.int64), np.full(m, -1, np.int64)
    for q in prange(m): p[q], a[q], b[q] = until(O, H, tv, i0[q], n1[q], buy[q], tk[q], tp, N[q])
    return p, a, b


@njit(parallel=True, cache=False)
def run_after(O, H, C, tv, ma, m5, hot, fresh, j, n1, way, tgt, line, t2, M, cap, ctl):
    m = len(j); p, i, o, w = np.zeros(m), np.full(m, -1, np.int64), np.zeros(m, np.int8), np.zeros(m, np.int8)
    for q in prange(m): p[q], i[q], o[q], w[q] = after(O, H, C, tv, ma, m5, hot, fresh, j[q], n1[q], way, tgt[q], line[q], t2[q], M, cap, ctl)
    return p, i, o, w


def grow(I, mk, a, T):
    """a일 시가에 지수로 옮겨 T일 종가까지. a > T면 1."""
    out = np.ones(len(a))
    for m in I["CI"]: q = (mk == m) & (a <= T); out[q] = I["CI"][m][T[q]] / I["CO"][m][a[q]]
    return out


class Cell:
    """한 칸(파는 규칙 × 종류)의 기한에 닿은 거래."""
    def __init__(s, D, I, rule, kind, N=None):
        E, F = D["E"], D["F"]; g = E["g"]; q = (E["draw"] < 0) & {0: (E["mk"] == 0) & ~np.isin(g, (4, 5)), 1: (E["mk"] == 1) & ~np.isin(g, (4, 5)), 2: g == 4, 3: g == 5}[kind]; e = {k: v[q] for k, v in E.items()}; tp, n, M = RULE[rule]; n = 60 if rule == "기간형" and kind == 2 else n; s.N = N or n; s.M = M; s.tp = tp
        _, hit, j = run_until(F["O"], F["H"], F["tv"], e["i0"].astype(np.int64), e["n1"].astype(np.int64), e["buy"], e["tk"], tp, np.full(len(g[q]), s.N, np.int64)); s.all, s.hit = len(j), int((hit >= 0).sum()); k = (j >= 0) & (j + 91 < e["n1"])
        with np.errstate(all="ignore"): k &= np.isfinite(I["ma30"][j]) & np.isfinite(I["atr"][j]) & np.isfinite(I["beta"][j]) & ~F["dn"][j]
        s.e = {a: v[k] for a, v in e.items()}; s.j = j[k]; s.D, s.I, s.F = D, I, F; s.day = F["day"][s.j]; s.mk = s.e["mk"].astype(int); s.beta = I["beta"][s.j]; s.pnl = F["C"][s.j] / s.e["buy"] - 1

    def legs(s, way, ctl=0, **k):
        v = {**DEF, **k}; I, F, j, e = s.I, s.F, s.j, s.e; C = F["C"][j]; a = I["atr"][j]; line = I["lo20"][j] - v["gap"] * a; m = I["ma20"][j]; b = e["buy"]; x = np.where(b > C, b, np.inf); y = np.where(m > C, m, np.inf); t2 = np.minimum(x, y); t2 = np.where(np.isfinite(t2), t2, C + 1.5 * a) + e["tk"] * .999; tg = np.where(s.tp > 0, b * (1 + s.tp) + e["tk"] * .999, 0.)
        return run_after(F["O"], F["H"], F["C"], F["tv"], I[f"ma{v['ma']}"], I["ma5"], I["hot"], I["fresh"], j, e["n1"].astype(np.int64), way, tg, line, t2, s.M, v["cap"], ctl)

    def value(s, leg, f, cap=60, km=1.):
        """기한날 종가 1원 가운데 f를 leg대로 팔고 지수로 옮긴 값, 지수에 안 있던 동안의 지수 수익."""
        p, i, at, _ = leg; F, I, j = s.F, s.I, s.j; C = F["C"][j]; T = F["cix"][j + cap].astype(np.int64); a = F["cix"][i].astype(np.int64) + (at == 0); pos = (p + F["cdv"][i] - F["cdv"][j]) / C * np.exp(-s.e["drag"] * (i - j) / 252) * (1 - km * F["cs"][i]); g = grow(I, s.mk, a, T); free = a > T
        a0 = F["cix"][j].astype(np.int64) + 1; held = grow(I, s.mk, a0, T) / g - 1; return f * pos * np.where(free, 1, (1 - km * IXC) * g), f * held

    def diff(s, way, km=1., ctl=None, **k):
        """지금 규칙과의 차이, 베타 몫을 뺀 차이, 더 든 날수, 까닭."""
        cap = k.get("cap", 60); now = (s.F["C"][s.j], s.j, np.zeros(len(s.j), np.int8), None); b, _ = s.value(now, 1., cap, km); leg = s.legs(way if ctl is None else 4, ctl or 0, **k); half = way == 3; f = .5 if half else 1.; v, h = s.value(leg, f, cap, km)
        if half: v = v + s.value(now, .5, cap, km)[0]
        d = v - b; return d, d - (s.beta - 1) * h, leg[1] - s.j, leg[3], v, b


def rob(psi, est, b):
    """겹침·쏠림을 넣은 검정(코사인 가중, t 분포 b). 한쪽 p."""
    T = len(psi); s = (np.arange(T) + .5) / T; W = np.sqrt(2) * np.cos(np.pi * np.arange(1, b + 1)[:, None] * s); se = np.sqrt(((W @ psi) ** 2).mean()); return float(stats.t.sf(est / se, b)) if se > 0 else 1.


def holm(p): p = np.asarray(p, float); o = np.argsort(p); n = len(p); q = np.empty(n); q[o] = np.minimum(np.maximum.accumulate(p[o] * (n - np.arange(n))), 1); return q


def pval(x, day):
    """달마다 묶은 영향값으로 검정."""
    m = pd.factorize(day // 100, sort=True)[0]; mu = x.mean(); psi = np.bincount(m, x - mu) / len(x); return rob(psi, mu, max(4, len(psi) // 12)) if len(psi) >= 24 else 1.


def per(x, day): y = day // 10000; return [float(x[(y >= a) & (y <= b)].mean()) if ((y >= a) & (y <= b)).any() else np.nan for a, b in PER]


NEAR = {0: [dict(ma=15), dict(ma=30), dict(cap=40), dict(cap=90)], 1: [dict(gap=.25), dict(gap=1.), dict(cap=40), dict(cap=90)], 2: [dict(gap=.25), dict(gap=1.)], 3: [dict(gap=.25), dict(gap=1.)]}


def study(D, I, log=print):
    R = []
    for rule in RULE:
        for kind in range(4):
            c = Cell(D, I, rule, kind); n = [int(((c.day // 10000 >= a) & (c.day // 10000 <= b)).sum()) for a, b in PER]; log(f"\n## {rule} · {KIND[kind]} · 산 것 {c.all} · 기한 전 익절 {c.hit} · 판정에 쓴 기한 도달 {len(c.j)} {n} · 기한날 손익 평균 {c.pnl.mean() * 100:.2f}% · 손실 {np.mean(c.pnl < 0) * 100:.0f}%")
            if len(c.j) < 30: continue
            for w in range(4):
                d, al, ex, why, v, b = c.diff(w); K = max(1, int(round(ex.mean()))); u = c.diff(w, ctl=K)[0]; z = {"rule": rule, "kind": KIND[kind], "way": WAY[w], "n": n, "mean": d.mean(), "per": per(d, c.day), "ctl": u.mean(), "ctlper": per(u, c.day), "a": al.mean(), "p": pval(al, c.day), "days": ex.mean(), "K": K, "cost2": per(c.diff(w, km=2.)[0], c.day), "why": np.bincount(why, minlength=7).tolist()}
                lo = lambda x: float(np.sort(x)[:max(1, len(x) // 20)].mean()); z["near"] = [float(c.diff(w, **k)[0].mean()) for k in NEAR[w]] + [float(Cell(D, I, rule, kind, N=max(2, int(c.N * f))).diff(w)[0].mean()) for f in (.5, 1.5)]; z["better"] = float(np.mean(d > 0)); z["med"] = float(np.median(d)); z["lowb"], z["lowv"] = lo(b - 1), lo(v - 1); q = c.pnl < 0; z["loss"] = [int(q.sum()), float(d[q].mean())]; R.append(z)
    for z, p in zip(R, holm([z["p"] for z in R])): z["ph"] = float(p)
    for z in R:
        P, U = np.array(z["per"]), np.array(z["ctlper"]); z["ok"] = [bool(min(z["n"]) >= 50), bool((P > 0).all()), bool(z["a"] > 0 and z["ph"] < .05), bool((P > U).sum() >= 2 and z["mean"] > z["ctl"]), bool(min(z["near"]) > 0), bool((np.array(z["cost2"]) > 0).all())]
        f = lambda a: "/".join(f"{x * 100:+.2f}" for x in a); log(f"{z['rule']} {z['kind']} {z['way']}: {z['mean'] * 100:+.2f}%p ({f(z['per'])}) · 대조 {z['ctl'] * 100:+.2f} · 베타 뺀 {z['a'] * 100:+.2f} p {z['p']:.3f}/{z['ph']:.2f} · 나은 비율 {z['better'] * 100:.0f}% · 가운데 {z['med'] * 100:+.2f} · 나쁜5% {z['lowb'] * 100:.1f}→{z['lowv'] * 100:.1f} · {z['days']:.0f}일 · 이웃 {f(z['near'])} · 기준 {''.join('O' if o else 'X' for o in z['ok'])}")
    return R


# ══ 로봇 계좌 ══
LEVC, STK, ETF, SEC = .0014, .0013, .0012, .00003
BOT = {"x1": ("TQQQ 교집합", {"*": (.25, 1, 10, .03, LEVC)}, True), "r1": ("TQQQ 단타", {"*": (.25, 1, 3, .03, LEVC)}, True), "r2": ("BULZ 단타", {"*": (1., 1, 2, .05, LEVC)}, False), "e2": ("반등이", {"*": (.05, 1, 20, .03, LEVC)}, False),
       "r4": ("황금신호 스윙", {"*": (.2, 5, 20, 0., STK)}, True), "r5": ("국면 통합", {"strong": (.2, 5, 20, 0., STK), "qld": (.5, 1, 20, 0., LEVC), "bull": (1 / 3, 3, 60, 0., ETF), "care": (.2, 5, 10, 0., ETF)}, True)}


def entries(log):
    """로봇 기록의 매수: {로봇: [(날, 종목, 묶음)]}"""
    B = {b["id"]: b for b in log["bots"]}; R = {}
    for i in BOT:
        b = B[i]
        if b.get("T"): R[i] = [(t["d"], t["t"], t["g"]) for t in b["T"]]
        else: R[i] = [(x["d"], l[1]["t"], "*") for x in b["days"] for l in x["legs"] if l[0] == "f" and l[1]["k"] == "buy"]
    return R


def track(D, I, t, day, N, tp, M, way, cal=None):
    """매수 하나의 파는 길: [(몫, 값, 자리, 시가인가)], 기한에 닿았나. way −1 = 지금 규칙. 자료가 먼저 끝나면 마지막은 자리 −1."""
    F = D["F"]; a, b = D["off"][t], D["off"][t + 1]; i0 = a + int(np.searchsorted(F["day"][a:b], day))
    if i0 >= b or F["day"][i0] != day: return None
    buy = F["O"][i0]; p, i, j = until(F["O"], F["H"], F["tv"], i0, b, buy, 0., tp, N)
    if i >= 0: return i0, buy, [(1., p, i, 0)], -1, "익절"
    if j < 0: return i0, buy, [(1., 0., -1, 0)], -1, "보유 중"
    if way < 0: return i0, buy, [(1., F["C"][j], j, 0)], j, "기간 만료"
    at, C = I["atr"][j], F["C"][j]; line = I["lo20"][j] - .5 * at; c = [x for x in (buy, I["ma20"][j]) if x > C]; t2 = min(c) if c else C + 1.5 * at
    p, i, o, w = after(F["O"], F["H"], F["C"], F["tv"], I["ma20"], I["ma5"], I["hot"], I["fresh"], j, b, way, buy * (1 + tp) if tp else 0., line, t2, M, 60, 0); nm = ["보유 중", "익절", "추세 악화", "지지선 붕괴", "반등 조건 없음", "반등가 도달", "기간 끝"][w]
    return (i0, buy, [(.5, C, j, 0), (.5, p, i, o)], j, nm) if way == 3 else (i0, buy, [(1., p, i, o)], j, nm)


def account(D, I, bot, ent, way, qq, t0):
    """로봇 계좌를 하루씩. 돌려주는 값: 날, 자산, 끝난 거래."""
    F = D["F"]; name, kinds, idleq = BOT[bot]; nm = {t: a for a, t in enumerate(D["names"])}; by = {}; lost = 0
    for d, t, g in ent:
        if t not in nm: lost += 1; continue
        by.setdefault(d, []).append((t, g))
    day, ov, oc = qq; s = int(np.searchsorted(day, t0)); V, back, eq, held, log = 1., 0., [], [], []; prev = 1.
    for d, o, c in zip(day[s:], ov[s:], oc[s:]):
        V = V * (o if idleq else 1.) + back * ((1 - ETF) if idleq else 1.); back = 0.; fee = ETF if idleq else 0.
        for h in held:
            for l in h["legs"]:
                if l[2] >= 0 and F["day"][l[2]] == d and l[3]: g = h["v"] * l[0] * l[1] / h["buy"] * (1 - h["c"] - SEC); V += g * (1 - fee); h["left"] -= l[0]; h["got"] += g
        for t, g in by.get(int(d), []):
            w, n, N, tp, cost = kinds.get(g, kinds.get("*"))
            live = [h for h in held if h["left"] > 1e-9]
            if any(h["t"] == t for h in live) or sum(h["g"] == g for h in live) >= n: continue
            r = track(D, I, nm[t], d, N, tp, 20 if not tp else 10, way)
            if r is None: lost += 1; continue
            a = min(prev * w, V * (1 - fee))
            if a < prev * .01: continue
            V -= a / (1 - fee); held.append({"t": t, "g": g, "a": a, "v": a / (1 + cost), "buy": r[1], "legs": r[2], "left": 1., "got": 0., "c": cost, "i0": r[0], "j": r[3], "why": r[4], "d": int(d)})
        V *= c if idleq else 1.; val = 0.
        for h in held:
            if h["left"] <= 1e-9: continue
            for l in h["legs"]:
                if l[2] >= 0 and F["day"][l[2]] == d and not l[3]: g = h["v"] * l[0] * l[1] / h["buy"] * (1 - h["c"] - SEC); back += g; h["left"] -= l[0]; h["got"] += g
            if h["left"] <= 1e-9: h["x"] = int(d); log.append(h); continue
            a, b = D["off"][nm[h["t"]]], D["off"][nm[h["t"]] + 1]; k = a + int(np.searchsorted(F["day"][a:b], d, side="right")) - 1; val += h["v"] * h["left"] * F["C"][max(k, a)] / h["buy"]
        for h in held:
            if h["left"] <= 1e-9 and "x" not in h: h["x"] = int(d); log.append(h)
        held = [h for h in held if h["left"] > 1e-9]; prev = V + back + val; eq.append(prev)
    return day[s:], np.array(eq), log, lost


def perf(day, eq, a=0, b=99999999):
    q = (day >= a) & (day <= b); e = eq[q]
    if len(e) < 60: return None
    e0 = eq[np.flatnonzero(q)[0] - 1] if q.argmax() > 0 else 1.; x = np.r_[e0, e] / e0; yr = len(e) / 252; pk = np.maximum.accumulate(x); return {"ret": float(x[-1] - 1), "cagr": float(x[-1] ** (1 / yr) - 1), "mdd": float((x / pk - 1).min())}


def robots(D, I, log_json, Q, log=print):
    ent = entries(log_json); F = D["F"]; C, O, dy = Q["C"].astype(float), Q["O"].astype(float), Q["day"].astype(int); pc = np.r_[C[0], C[:-1]]; qq = (dy, O / pc, C / O); out = {}       # 지수 표에는 배당이 따로 없다(모든 방법에 똑같이 빠진다)
    for i in BOT:
        E0 = [e for e in ent[i] if i != "r2" or e[0] >= 20210901]; t0 = min(e[0] for e in E0); R = {}
        for w in (-1, 0, 1, 2, 3):
            d, eq, lg, lost = account(D, I, i, E0, w, qq, t0); r = np.array([h["got"] / h["a"] - 1 for h in lg]) if lg else np.zeros(1); mid = 20210101; R["지금" if w < 0 else WAY[w]] = {"all": perf(d, eq), "앞": perf(d, eq, 0, mid), "뒤": perf(d, eq, mid + 1), "n": len(lg), "win": float(np.mean(r > 0)), "pl": float(r[r > 0].mean() / -r[r <= 0].mean()) if (r > 0).any() and (r <= 0).any() else None, "worst": float(r.min()), "avg": float(r.mean()), "due": sum(h["j"] >= 0 for h in lg), "lost": lost}
            if i == "x1" and w < 0: out["_x1"] = [(h["d"], h["x"], h["why"], round(h["got"] / h["a"] - 1, 4)) for h in lg]
        k = np.searchsorted(dy, t0); ix = np.cumprod(qq[1][k:] * qq[2][k:]); R["QQQ"] = {"all": perf(dy[k:], ix), "앞": perf(dy[k:], ix, 0, 20210101), "뒤": perf(dy[k:], ix, 20210102)}; out[i] = R; log(f"\n## {BOT[i][0]} · 매수 기록 {len(E0)} · 시작 {t0}")
        for k, z in R.items():
            g = lambda x: "-" if x is None else f"연 {x['cagr'] * 100:5.1f}% 낙폭 {x['mdd'] * 100:4.0f}% 비 {x['cagr'] / max(-x['mdd'], 1e-9):.2f}"; log(f"{k:7s} {g(z['all'])} | 앞 {g(z['앞'])} | 뒤 {g(z['뒤'])}" + (f" | {z['n']}건 승률 {z['win'] * 100:.0f}% 손익비 {z['pl'] or 0:.2f} 최악 {z['worst'] * 100:.0f}% 평균 {z['avg'] * 100:+.2f}% 기한 {z['due']} 못 찾음 {z['lost']}" if "n" in z else ""))
    return out, ent, qq


# ══ 로봇끼리 바꿔 보기 · 매도 뒤 ══
CROSS = {"3일+3%": (3, .03), "2일+5%": (2, .05), "10일+3%": (10, .03), "20일+3%": (20, .03), "20일": (20, 0.), "60일": (60, 0.), "50일선": (252, 0.)}


def cross(D, I, ent, qq, log=print):
    F, nm = D["F"], {t: a for a, t in enumerate(D["names"])}; dy = qq[0]; QC = np.cumprod(qq[1] * qq[2]); QO = np.r_[1., QC[:-1]] * qq[1]; wk = pd.to_datetime(F["day"].astype(str)).isocalendar() if False else None; R = {}
    for i, es in ent.items():
        for nmx, (N, tp) in CROSS.items():
            r, x, h = [], [], []
            for d, t, g in es:
                if t not in nm: continue
                cost = {"strong": STK, "gold": STK, "bull": ETF, "care": ETF}.get(g, LEVC); a, b = D["off"][nm[t]], D["off"][nm[t] + 1]; i0 = a + int(np.searchsorted(F["day"][a:b], d))
                if i0 >= b or F["day"][i0] != d: continue
                buy = F["O"][i0]
                if nmx == "50일선":
                    k = np.arange(i0, min(i0 + 252, b - 1)); w = pd.to_datetime(F["day"][k].astype(str)).isocalendar().week.to_numpy(); w1 = pd.to_datetime(F["day"][k + 1].astype(str)).isocalendar().week.to_numpy(); z = np.flatnonzero((w != w1) & (F["C"][k] < I["ma50"][k]))
                    if len(z): p, e, at = F["O"][k[z[0]] + 1], k[z[0]] + 1, 1
                    elif i0 + 252 < b: p, e, at = F["C"][i0 + 251], i0 + 251, 0
                    else: continue
                else:
                    p, e, j = until(F["O"], F["H"], F["tv"], i0, b, buy, 0., tp, N); at = 0
                    if e < 0:
                        if j < 0: continue
                        p, e = F["C"][j], j
                v = (p + F["cdv"][e] - F["cdv"][i0]) / buy * (1 - cost - SEC) / (1 + cost) - 1; q0, q1 = np.searchsorted(dy, d), np.searchsorted(dy, F["day"][e]); y = (QO[q1] if at else QC[q1]) / QO[q0] - 1; r.append(v); x.append(v - y); h.append(e - i0)
            if r: r, x = np.array(r), np.array(x); R.setdefault(i, {})[nmx] = [len(r), round(float(np.mean(r > 0)), 3), round(float(r.mean()), 4), round(float(x.mean()), 4), round(float(r.min()), 3), round(float(np.mean(h)), 1)]
        log(f"[교차] {BOT[i][0]}: " + " · ".join(f"{k} {v[0]}건 {v[1] * 100:.0f}% {v[2] * 100:+.2f}% (QQQ보다 {v[3] * 100:+.2f})" for k, v in R.get(i, {}).items()))
    return R


def later(D, I, ent, log=print):
    """기한에 판 뒤 주가와 목표 도달."""
    F, nm = D["F"], {t: a for a, t in enumerate(D["names"])}; R = {}
    for i, es in ent.items():
        rows = []
        for d, t, g in es:
            w, n, N, tp, cost = BOT[i][1].get(g, BOT[i][1].get("*"))
            if t not in nm: continue
            r = track(D, I, nm[t], d, N, tp, 10, -1)
            if r is None or r[3] < 0: continue
            j, b = r[3], D["off"][nm[t] + 1]; c = F["C"][j]; f = lambda k: round(float(F["C"][j + k] / c - 1), 4) if j + k < b else None; u = next((k for k in range(1, 61) if j + k < b and F["H"][j + k] >= r[1] * (1 + tp)), None); m = min(j + 21, b); rows.append([int(d), int(F["day"][j]), t, round(float(c / r[1] - 1), 4), f(5), f(10), f(20), f(60), u, round(float(F["L"][j + 1:m].min() / c - 1), 4) if m > j + 1 else None, round(float(F["H"][j + 1:m].max() / c - 1), 4) if m > j + 1 else None])
        R[i] = rows; v = lambda k: np.array([x[k] for x in rows if x[k] is not None], float); log(f"[매도 뒤] {BOT[i][0]} 기한 {len(rows)}건 · " + " · ".join(f"{h}일 {v(k).mean() * 100:+.1f}% (오름 {np.mean(v(k) > 0) * 100:.0f}%)" for h, k in ((5, 4), (10, 5), (20, 6), (60, 7)) if len(v(k))) + f" · 산 값(목표) 회복 60일 안 {sum(x[8] is not None for x in rows)}")
    return R


def case(D, I, t, buys, N, tp, since=20260901):
    F = D["F"]; a = D["names"].index(t); s, b = D["off"][a], D["off"][a + 1]; k = s + int(np.searchsorted(F["day"][s:b], since)); g = lambda x: [None if not np.isfinite(v) else round(float(v), 3) for v in x[k:b]]; R = {"t": t, "day": F["day"][k:b].tolist(), **{x: g(F[x]) for x in "OHLC"}, **{m: g(I[m]) for m in ("ma5", "ma20", "ma50", "rsi", "atr", "lo20", "hi20")}, "fresh": [int(v) for v in I["fresh"][k:b]], "hot": [int(v) for v in I["hot"][k:b]], "buys": []}
    for d in buys:
        z = {"d": d}
        for w in (-1, 0, 1, 2, 3):
            r = track(D, I, a, d, N, tp, 10, w); z["지금" if w < 0 else WAY[w]] = None if r is None else {"buy": round(float(r[1]), 3), "why": r[4], "legs": [[f, round(float(p), 3), int(F["day"][i]) if i >= 0 else None, int(o)] for f, p, i, o in r[2]]}
        R["buys"].append(z)
    return R


# ══ 시험 ══
def toy(rows, pad=0):
    a = np.array(rows, float); return a[:, 0], a[:, 1], a[:, 3], np.ones(len(a), bool)


def selftest():
    bad = 0

    def ok(n, a, b, t=1e-9):
        nonlocal bad; c = np.allclose(np.array(a, float), np.array(b, float), atol=t, equal_nan=True); bad += not c; print("통과" if c else "실패", n, "" if c else (a, b))
    N = (100, 101, 99, 100); O, H, C, tv = toy([N] * 15); ok("기한: 산 날 빼고 10거래일째", until(O, H, tv, 0, 15, 100., .01, .03, 10), (0, -1, 10)); H2 = H.copy(); H2[4] = 103.5; ok("익절: 지정가", until(O, H2, tv, 0, 15, 100., .01, .03, 10), (103, 4, -1)); H2[4] = 103.; ok("익절: 딱 닿기만 하면 체결 아님", until(O, H2, tv, 0, 15, 100., .01, .03, 10), (0, -1, 10)); O2 = O.copy(); O2[4] = 105; H2[4] = 106; ok("익절: 시가가 위면 시가", until(O2, H2, tv, 0, 15, 100., .01, .03, 10), (105, 4, -1)); ok("자료가 모자라면 판정 안 함", until(O, H, tv, 0, 9, 100., .01, .03, 10), (0, -1, -1))
    m = 30; z = np.zeros(m, bool); hi = np.full(m, 90.); lo = np.full(m, 110.); O, H, C, tv = toy([N] * m); O = O + np.arange(m) * .01
    go = lambda way, ma=hi, m5=hi, hot=z, fresh=z, tgt=0., line=50., t2=999., M=10, cap=20, ctl=0, c=C, h=H: after(O, h, c, tv, ma, m5, hot, fresh, 2, m, way, tgt, line, t2, M, cap, ctl)
    ok("가: 이미 추세 아래면 다음 시가", go(0, lo, np.full(m, 109.)), (O[3], 3, 1, 2)); ok("가: 종가만 아래면 보유 → 상한 종가", go(0, lo, np.full(m, 111.)), (100, 22, 0, 6)); h_ = z.copy(); h_[5] = True; ok("가: 과열 뒤 5일선 이탈", go(0, hi, np.where(np.arange(m) == 5, 101, 90.), h_), (O[6], 6, 1, 2)); c = C.copy(); c[7] = 49; ok("나: 지지선 아래 마감 → 다음 시가", go(1, c=c), (O[8], 8, 1, 3)); ok("나: 안 깨지면 상한", go(1), (100, 22, 0, 6))
    ok("다: 조건이 없으면 바로", go(2, m5=lo), (O[3], 3, 1, 4)); f = z.copy(); f[2] = True; ok("다: 신호가 새로 켜져 있으면 한 번 연장", go(2, m5=lo, fresh=f), (O[13], 13, 1, 4)); ok("다: 세 번까지", go(2, M=5), (100, 17, 0, 6)); ok("라: 반등가", go(3, t2=100.5), (100.5, 3, 0, 5)); ok("라: 20일 한도", go(3, cap=25), (100, 22, 0, 6)); ok("대조군", go(4, ctl=7), (100, 9, 0, 6)); ok("지정가는 계속", go(1, tgt=100.9), (100.9, 3, 0, 1)); ok("자료 끝", after(O, H, C, tv, hi, hi, z, z, 20, 30, 1, 0., 50., 999., 10, 20, 0), (0, -1, 0, 0))
    # 작은 표로 값 계산을 손으로 맞춘다: 지수는 하루 1%씩(밤 0), 종목은 그대로
    n = 420; day = np.array([int(x.strftime("%Y%m%d")) for x in pd.bdate_range("2015-01-02", periods=n)]); px = 100 + np.sin(np.arange(n)) * .5; F = {"O": px.copy(), "H": px + .2, "L": px - .2, "C": px.copy(), "tv": np.ones(n, bool), "dn": np.zeros(n, bool), "cs": np.zeros(n), "cdv": np.zeros(n), "cix": np.arange(n, dtype=np.int32), "day": day.astype(np.int32)}; e = np.array([301]); E = {"draw": np.array([-1]), "g": np.array([5]), "mk": np.array([0]), "tid": np.array([0]), "i0": e, "n1": np.array([n]), "buy": px[e], "tk": np.array([.01]), "drag": np.zeros(1), "day": day[e - 1]}
    D = {"F": F, "off": np.array([0, n]), "E": E, "names": ["AA"], "I": {0: {"ov": np.ones(n), "oc": np.full(n, 1.01)}}}; I = prep(D); c = Cell(D, I, "익절형", 3); d, al, ex, why, v, b = c.diff(1); ok("기한 자리", c.j, [311]); g = 1.01 ** 60; ok("지금 규칙: 지수로 60일", b, [(1 - IXC) * g]); ok("나: 끝까지 들면 종목 값만", v, [px[371] / px[311]]); ok("라: 절반은 지금 규칙", c.diff(3)[4] - .5 * b, c.value(c.legs(3), .5)[0]); ok("비용 두 배", c.diff(1, km=2.)[5], [(1 - 2 * IXC) * g]); ok("베타 몫", al - d, -(c.beta - 1) * (g - 1), 1e-9)
    cut = {**D, "F": {k: v.copy() for k, v in F.items()}}; cut["F"]["C"][330:] *= 3; cut["F"]["H"][330:] *= 3; I2 = prep(cut); ok("뒤 자료를 바꿔도 기한날 값은 그대로", [I2[k][311] for k in ("ma20", "atr", "lo20", "beta", "rsi")], [I[k][311] for k in ("ma20", "atr", "lo20", "beta", "rsi")])
    # 계좌: 지수가 그대로면 거래 손익만 남는다
    qq = (day, np.ones(n), np.ones(n)); BOT["zz"] = ("시험", {"*": (.25, 1, 10, .03, 0.)}, True); d_, eq, lg, lost = account(D, I, "zz", [(int(day[301]), "AA", "*"), (int(day[305]), "AA", "*")], -1, qq, int(day[300])); r = px[311] / px[301] * (1 - SEC); ok("계좌: 한 건만 사고 겹친 것은 건너뜀", [len(lg), lost, lg[0]["x"]], [1, 0, day[311]]); ok("계좌: 판 뒤 자산", eq[-1], (1 - .25 / (1 - ETF)) + .25 * r * (1 - ETF), 1e-9); del BOT["zz"]
    print("실패", bad); return bad


def main():
    ap = argparse.ArgumentParser(); ap.add_argument("--selftest", action="store_true"); ap.add_argument("--data"); ap.add_argument("--tab"); ap.add_argument("--log", default=os.path.join(ROOT, "backtest/robot-log.json")); a = ap.parse_args()
    if a.selftest: sys.exit(1 if selftest() else 0)
    t0 = time.time(); D = pickle.load(open(a.data, "rb")); D["E"] = {k: np.asarray(v) for k, v in D["E"].items()}; D["F"] = {k: np.ascontiguousarray(v) for k, v in D["F"].items() if not k.startswith("ma")}; np.seterr(all="ignore"); I = prep(D); print("준비", round(time.time() - t0), "초 · 종목", len(D["names"]), "· 신호", int((D["E"]["draw"] < 0).sum()), "· 마지막 날", int(D["F"]["day"].max()), flush=True)
    R = study(D, I); print("계산", round(time.time() - t0), "초", flush=True); lj = json.load(open(a.log)); Q = pickle.load(open(a.tab, "rb"))["index"]["QQQ"]; A, ent, qq = robots(D, I, lj, Q); X = cross(D, I, ent, qq); Z = later(D, I, ent); d11 = [d for d, x, w, r in A["_x1"] if w == "기간 만료"]; cs = case(D, I, "TQQQ", [d for d in d11 if d >= 20261001], 10, .03); k = np.searchsorted(Q["day"], 20260901); m = {f"ma{w}": pd.Series(Q["C"].astype(float)).rolling(w).mean().to_numpy() for w in (5, 20, 50)}; qc = {"day": Q["day"][k:].astype(int).tolist(), **{x: np.round({**{y: Q[y] for y in "OHLC"}, **m}[x][k:].astype(float), 3).tolist() for x in ("O", "H", "L", "C", "ma5", "ma20", "ma50")}}
    for d in d11: print("[기한]", d, [(k, (v["why"], v["legs"][-1][2], round((sum(f * p for f, p, *_ in v["legs"]) / v["buy"] - 1) * 100, 1))) if v else None for k, v in case(D, I, "TQQQ", [d], 10, .03)["buys"][0].items() if k != "d"])
    ok = [f"{z['rule']} {z['kind']} {z['way']}" for z in R if all(z["ok"])]; print("\n1~6 합격", len(ok), ok); s = json.dumps({"study": R, "robots": {k: v for k, v in A.items()}, "cross": X, "later": Z, "case": cs, "qqq": qc}, ensure_ascii=False, separators=(",", ":"), default=float); print("B64:" + base64.b64encode(gzip.compress(s.encode(), 9)).decode()); print("끝", round(time.time() - t0), "초")


if __name__ == "__main__": main()
