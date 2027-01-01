#!/usr/bin/env python3
"""교차신호 계좌 전체 검증 보완(읽기 전용). 기준: docs/2027-01-01-cross-prereg.md — 조합은 tools/ix-picks.json 그대로, 새로 고르지 않는다.

신호 뜻·비용은 tools/ix-lib.py · ix-lab.py, 지수 배당·세금은 tools/sx-lab.py 것을 그대로 부른다.
사용: 시험 python tools/xr-lab.py --selftest [--tab a/tab.pkl b/tab.pkl]
      계산 python tools/xr-lab.py --tab a/tab.pkl b/tab.pkl --divs div.pkl --out DIR
"""
import argparse
import importlib.util
import json
import multiprocessing as mp
import os
import pickle
import sys
import time

import numpy as np
import pandas as pd
from numba import njit
from scipy import stats

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


def mod(n, f): s = importlib.util.spec_from_file_location(n, os.path.join(ROOT, "tools", f)); m = importlib.util.module_from_spec(s); sys.modules[n] = m; s.loader.exec_module(m); return m


A = mod("sxl", "sx-lab.py"); L, X = A.L, A.X; HR = [None] + [(k, r) for k in ("hb", "h5_") for r in (55, 60, 65, 70, 75, 80)]
PER = [(2008, 2016), (2017, 2021), (2022, 2026)]; PN = ["앞", "가운데", "뒤"]; SLOT = (5, 10, 20); DRAG = {3: .031, 2: .031, 1: .117, 0: .117}; SETS = 20; G = {}
KEYS = {"엄격형": None}; P = json.load(open(os.path.join(ROOT, "tools/ix-picks.json")))["picks"]
COMBO = [("국장 전체", "KR"), ("국장 대형", "KR"), ("미장 전체", "US"), ("미장 대형", "US"), ("일반 ETF", "US"), ("일반 ETF", "KR"), ("레버리지", "US"), ("레버리지", "KR"), ("엄격형", "US"), ("엄격형", "KR")]


SH = 20                                             # 엄격형 보유일. 기준 문서 §7 보충 계산은 --strict5


def hold(g): return SH if g == "엄격형" else X.HOLD[P[g]["q"]]


def near(h): return sorted({max(1, int(np.floor(h * .75 + .5))), int(np.floor(h * 1.25 + .5))} - {h})


def mask(f, g, dw=0):
    """조합 조건(ix-lab.mask와 같은 뜻). dw = 신호를 보는 기간을 한 칸 짧게(−1)·길게(+1). 그 칸이 없으면 None."""
    a, w, h, d, r, x = (3, 2, None, 0, 0, 0) if g == "엄격형" else P[g]["key"]; w += dw
    if not 0 <= w < len(X.WIN): return None
    W = X.WIN[w]; m = f["age"] <= W - 1
    with np.errstate(invalid="ignore"):
        m = m & {0: True, 1: f["T"], 2: f["K"], 3: f["D"], 4: f["C"], 5: f["C"] & f["T"]}[a]
        if g == "엄격형": m = m & (f["hb10"] >= 70)
        elif HR[h]: m = m & (f[f"{HR[h][0]}15"] >= HR[h][1])
        if d: m = m & ((f[f"tier{W}"] >= d + 1) if d < 3 else (f[f"gold{W}"] > 0))
        if r: m = m & f["calm"]
        if x: m = m & ((f["lvl"] >= 3) if x == 1 else (f["flow"] > 0))
    return m


def member(z, f, g):
    """그날 그 묶음에서 거래 가능한 종목인가."""
    if g in ("일반 ETF", "레버리지"): return f["el"] & (z["kind"] == ("일반" if g == "일반 ETF" else "레버리지"))
    if z["kind"] != "주식" or z["watch"]: return np.zeros(len(z["day"]), bool)
    return f["el"] & (f["size"] == 3) if "대형" in g else f["el"]


def nexttrue(m):
    """자리마다 그 자리부터 처음 참인 자리(없으면 길이)."""
    n = len(m); return np.minimum.accumulate(np.where(m, np.arange(n), n)[::-1])[::-1]


def trade(z, i, h, dv, tx, km=1.):
    """신호일 i → (산 자리, 판 자리, 넣은 돈 1원이 돌려주는 돈). 아직 안 끝났으면 판 자리 −1. 못 사거나 자료 오류면 뺀다."""
    O, C = z["O"].astype(float), z["C"].astype(float); n = len(C); i = np.asarray(i, int); i = i[i + 1 < n]; e = i + 1; lm = X.limit(z); cb, cs = (np.broadcast_to(v, n) for v in X.cost(z)); tv = z["tv"].astype(bool); pc = np.r_[np.nan, C[:-1]]; bad = np.cumsum(z["bad"])
    with np.errstate(invalid="ignore"): ok = tv[e] & (O[e] > 0) & ~(O[e] >= C[i] * (1 + lm[e])); dn = C <= pc * (1 - lm)
    i, e = i[ok], e[ok]; nt = np.r_[nexttrue(tv & (O > 0)), n]; k = nt[np.minimum(e + h, n)]; live = k >= n; k0 = np.minimum(k, n - 1); d = dn[k0] & ~live; k2 = nt[np.minimum(k0 + 1, n)]; live |= d & (k2 >= n); k1 = np.where(d, np.minimum(k2, n - 1), k0); px = np.where(d, O[k1], C[k1])
    last = np.where(live, n - 1, k1); good = bad[last] == bad[i]; u = O[e] * (1 + km * cb[e]); v = (px * (1 - km * cs[k1]) + dv[k1] - dv[e]) / u; return i[good], e[good], np.where(live, -1, k1)[good], np.where(live, np.nan, v)[good], u[good]


@njit(cache=False)
def account(nd, first, ent, ext, val, unit, drag, tid, nt, slots, Pm, Vm, v0, ov, oc, ki, eq):
    """하루씩 돌린다. 산 날 시가에 사고 판 돈은 다음 날부터. ov = 전날 종가→시가, oc = 시가→종가(지수 계좌가 아니면 1)."""
    idle, late, prev = 0., 1., 1.; held = np.zeros(nt, np.bool_); q_ = np.empty(slots, np.int64); m_ = np.empty(slots); k = 0; n = np.zeros(nd, np.int64); miss = 0; io = 0.; took = np.zeros(len(ent), np.bool_)
    for t in range(nd):
        idle *= ov[t]
        for a in range(first[t], first[t + 1]):
            if held[tid[a]]: continue
            if k >= slots: miss += 1; continue
            av = late + idle * (1 - ki); g = prev / slots
            if av < .5 * g: miss += 1; continue
            m = min(g, av); u = min(late, m); late -= u; idle -= (m - u) / (1 - ki); q_[k], m_[k] = a, m; k += 1; held[tid[a]] = True; took[a] = True
        idle = max(idle, 0.) + late * (1 - ki); late = 0.; idle *= oc[t]; v = 0.; j = 0
        for b in range(k):
            a, m = q_[b], m_[b]; w = np.exp(-drag[a] * (t - ent[a]) / 252)
            if ext[a] == t: late += m * val[a] * w; held[tid[a]] = False; n[t] += 1; continue
            v += m * (Pm[tid[a], t] + Vm[tid[a], t] - v0[a]) / unit[a] * w; q_[j], m_[j] = a, m; j += 1
        k = j; prev = idle + late + v; eq[t] = prev; io += (idle + late) / prev
    return n, miss, io / nd, took


# ══ 표 만들기 ══
def one(t):
    """종목 하나 → 묶음마다 (거래 가능한 날, 변형마다 새로 맞은 날, 적중률)."""
    z = G["S"][t]; f = X.Tab.feat(G["tab"][z["_t"]], z, G["bulb"][z["_t"]], G["sector"]); o = {}
    for g, mk in COMBO:
        if z["m"] != mk: continue
        b = member(z, f, g)
        if not b.any(): continue
        o[g] = (b, {w: None if (m := mask(f, g, w)) is None else np.flatnonzero(pick(m & b)) for w in (-1, 0, 1)}, f["hb10"])
    return t, o, f["size"].astype(np.int8)


def pick(m):
    """새로 맞은 첫날 — ix-lib.Tab.pick과 같다(바로 앞에 맞은 날과 5거래일 넘게 떨어짐)."""
    i = np.flatnonzero(m); o = np.zeros(len(m), bool)
    if len(i): o[i[np.r_[True, np.diff(i) > 5]]] = True
    return o


def loadall(tabs, divs):
    S, tab, bulb, ix = L.load(tabs); sec = {}
    for p in tabs:
        for m, d in (pickle.load(open(p, "rb")).get("sector") or {}).items():
            for k, v in d.items():
                if len(v) > len(sec.setdefault(m, {}).get(k, {})): sec[m][k] = v
    for s in tab: s.top = {}
    G.update(S=S, tab=tab, bulb=bulb, ix=ix, sector=sec, div=divs); print("종목", len(S), "· 배당", sum(len(divs.get(t, ((),))[0]) > 0 for t in S), "· 업종 흐름", {m: len(v) for m, v in sec.items()}, flush=True)


def frame(mk):
    """지수 달력과 지수 배당 포함 움직임."""
    z = G["ix"][mk]; c, o, d, tx = z["C"].astype(float), z["O"].astype(float), z["day"].astype(int), 1 - A.TAX[mk]; s = int(np.flatnonzero(d >= 20080101)[0]); dv = np.diff(np.r_[0, A.idxdiv(G["ix"], G["div"])[mk]]) * tx; ov = (o + dv) / np.r_[c[0], c[:-1]]; ov[s] = 1.; return d[s:], ov[s:], (c / o)[s:]


def divcum(z, mk):
    n = len(z["day"]); a = np.zeros(n); d = G["div"].get(z["t"]); C = z["C"].astype(float)
    if d is not None and len(d[0]): q = np.searchsorted(z["day"], d[0]); k = (q > 0) & (q < n); k[k] &= z["day"][q[k]] == d[0][k]; np.add.at(a, q[k], d[1][k] * C[q[k] - 1])
    return np.cumsum(a) * (1 - A.TAX[mk])


class Desk:
    """한 묶음의 종목 가격판."""
    def __init__(s, g, mk, R, cal):
        s.g, s.mk, s.cal = g, mk, cal; s.R = [(t, o[g], sz) for t, o, sz in R if g in o and G["S"][t]["m"] == mk]; s.names = [r[0] for r in s.R]; s.nd = len(cal); s.dv = [divcum(G["S"][t], mk) for t in s.names]; s.cix = [np.searchsorted(cal, G["S"][t]["day"], side="right") - 1 for t in s.names]
        s.el = np.zeros((len(s.names), s.nd), bool)
        for a, (t, (b, _, _), _) in enumerate(s.R): j = np.flatnonzero(b & (G["S"][t]["day"] >= cal[0])); j = j[cal[s.cix[a][j]] == G["S"][t]["day"][j]]; s.el[a, s.cix[a][j]] = True
        s.P = s.V = None

    def panel(s, use):
        """쓴 종목만 지수 달력에 맞춘 종가·누적 배당."""
        s.pos = np.full(len(s.names), -1); s.pos[use] = np.arange(len(use)); s.P, s.V = np.zeros((max(1, len(use)), s.nd)), np.zeros((max(1, len(use)), s.nd)); g = np.arange(s.nd)
        for a, u in enumerate(use): C = G["S"][s.names[u]]["C"].astype(float); j = np.maximum(np.searchsorted(s.cix[u], g, side="right") - 1, 0); s.P[a], s.V[a] = C[j], s.dv[u][j]

    def signals(s, dw=0):
        """(종목 자리, 신호 자리, 순서값) — 적중률 높은 순, 같으면 해시."""
        o = []
        for a, (t, (b, v, hb), _) in enumerate(s.R):
            if v[dw] is None: return None
            z = G["S"][t]; i = v[dw]; i = i[z["day"][i] >= s.cal[0]]; o += [(a, int(k), -float(hb[k]), X.R.h01(t + str(int(z["day"][k])))) for k in i]
        return o

    def rand(s, ev, r):
        """신호마다 같은 날 거래 가능한 다른 종목 하나. 같은 날에는 서로 다른 종목."""
        o = []; by = {}
        for a, k, _, _ in ev: by.setdefault(int(s.cix[a][k]), []).append(a)
        for d, own in by.items():
            c = np.flatnonzero(s.el[:, d]); c = c[~np.isin(c, own)]
            for a in r.permutation(c)[:len(own)]: k = int(np.searchsorted(s.cix[a], d, side="right") - 1); o.append((int(a), k, r.random(), 0.))
        return o

    def book(s, ev, h, km=1.):
        """신호 묶음 → 계좌가 읽는 표."""
        by = {}; T = []
        for a, k, p, q in ev: by.setdefault(a, []).append((k, p, q))
        for a, L_ in by.items():
            t = s.names[a]; z = G["S"][t]; i = np.array([x[0] for x in L_]); pr = {x[0]: x[1:] for x in L_}; i0, e, x, v, u = trade(z, i, h, s.dv[a], None, km); sz = s.R[a][2]; c = s.cix[a]
            for j in range(len(i0)): T.append((c[e[j]], pr[i0[j]][0], pr[i0[j]][1], a, c[x[j]] if x[j] >= 0 else -1, v[j], u[j], DRAG[int(sz[i0[j]])] if z["kind"] == "주식" else 0., s.dv[a][e[j]], z["day"][i0[j]]))
        T.sort(key=lambda r: r[:3]); q = np.array([r[:9] for r in T], float).reshape(-1, 9); ent = q[:, 0].astype(np.int64); return {"ent": ent, "first": np.searchsorted(ent, np.arange(s.nd + 1)), "a": q[:, 3].astype(np.int64), "ext": q[:, 4].astype(np.int64), "val": np.nan_to_num(q[:, 5]), "unit": q[:, 6], "drag": q[:, 7], "v0": q[:, 8], "day": np.array([r[9] for r in T], int)}

    def run(s, B, slots, ix=None, km=1.):
        one_ = np.ones(s.nd); eq = np.zeros(s.nd); ov, oc = ix or (one_, one_); n, miss, io, took = account(s.nd, B["first"], B["ent"], B["ext"], B["val"], B["unit"], B["drag"], s.pos[B["a"]], len(s.P), slots, s.P, s.V, B["v0"], ov, oc, X.IXC * km if ix else 0., eq); return eq, n, miss, io, took


# ══ 재는 값 ══
def rob(psi, est, b): T = len(psi); s = (np.arange(T) + .5) / T; W = np.sqrt(2) * np.cos(np.pi * np.arange(1, b + 1)[:, None] * s); se = np.sqrt(((W @ psi) ** 2).mean()); return float(stats.t.sf(est / se, b)) if se > 0 else 1.


def holm(p): p = np.asarray(p, float); o = np.argsort(p); n = len(p); q = np.empty(n); q[o] = np.minimum(np.maximum.accumulate(p[o] * (n - np.arange(n))), 1); return q


def span(eq, cal, a, b): y = cal // 10000; w = np.flatnonzero((y >= a) & (y <= b)); s = eq[w[0] - 1] if w[0] else 1.; return float((eq[w[-1]] / s) ** (252 / len(w)) - 1)


def mdd(eq): e = np.r_[1., eq]; return float((e / np.maximum.accumulate(e) - 1).min())


def alpha(eq, ix, cal):
    m = cal // 100; e = np.r_[m[1:] != m[:-1], True]; y, x = (np.diff(np.r_[1., v[e]]) / np.r_[1., v[e]][:-1] for v in (eq, ix)); v = x - x.mean(); be = (v @ y) / (v @ v); al = y.mean() - be * x.mean(); r = y - al - be * x; h = r * (1 - x.mean() * v / (v @ v) * len(x)) / len(x); return al * 12, be, rob(h, al, max(3, len(x) // 9))


def combo(a):
    g, mk = a; cal, ov, oc = G["fr"][mk]; D = Desk(g, mk, G["R"], cal); ixq = np.cumprod(ov * oc); ev = D.signals(); h = hold(g); o = {"g": g, "mk": mk, "n": len(ev), "stocks": int(D.el.any(1).sum()), "acc": []}; r = np.random.default_rng(11); RD = [D.rand(ev, r) for _ in range(SETS)]; NB = [("보유 " + str(x), ev, x) for x in near(h)] + [(n, D.signals(w), h) for w, n in ((-1, "신호 기간 짧게"), (1, "신호 기간 길게"))]; NB = [x for x in NB if x[1] is not None]
    use = np.unique([x[0] for E in [ev] + RD + [x[1] for x in NB] for x in E]).astype(int); D.panel(use); B, B2 = D.book(ev, h), D.book(ev, h, 2.); BN = [(n, D.book(E, k)) for n, E, k in NB]; BR = [D.book(E, h) for E in RD]; ip = [span(ixq, cal, *p) for p in PER]; o["ix"] = {"per": ip, "cagr": span(ixq, cal, 2008, 2026), "mdd": mdd(ixq)}
    m = B["day"] // 100; u, c = np.unique(m, return_counts=True); top = u[np.argsort(-c, kind="stable")[:3]]; o["busy"] = [[int(x), int(c[list(u).index(x)])] for x in top]; bd = set(top.tolist()); BX = D.book([x for x in ev if int(G["S"][D.names[x[0]]]["day"][x[1]]) // 100 not in bd], h); q = B["ext"] >= 0; net = B["val"][q] - 1; o["trade"] = {"n": int(q.sum()), "win": float((net > 0).mean()) if q.any() else None, "avg": float(net.mean()) if q.any() else None}
    yr = cal // 10000
    for sl in SLOT:
        for idx in (0, 1):
            I = (ov, oc) if idx else None; eq, n, miss, io, took = D.run(B, sl, I); per = lambda e: [span(e, cal, *p) for p in PER]; al, be, pv = alpha(eq, ixq, cal); rd = [span(D.run(b, sl, I)[0], cal, 2008, 2026) for b in BR]; nb = {k: per(D.run(b, sl, I)[0]) for k, b in BN}; k = took & (B["ext"] >= 0); w = B["val"][k] - 1; lo = -w[w <= 0].sum()
            o["acc"].append({"slots": sl, "idle": idx, "per": per(eq), "sold": [int(n[(yr >= p[0]) & (yr <= p[1])].sum()) for p in PER], "cagr": span(eq, cal, 2008, 2026), "mdd": mdd(eq), "alpha": al, "beta": be, "p": pv, "cost2": per(D.run(B2, sl, I, 2.)[0]), "near": nb, "rand": sorted(rd), "miss": int(miss), "idle_share": io, "win": float((w > 0).mean()) if len(w) else None, "pf": float(w[w > 0].sum() / lo) if lo > 0 else None, "nobusy": per(D.run(BX, sl, I)[0]), "min": float(eq.min())})
    return o


def judge(R):
    F = [(o, a) for o in R for a in o["acc"]]; hp = holm([a["p"] for _, a in F])
    for (o, a), q in zip(F, hp):
        ix = o["ix"]; up = lambda v: all(x > y for x, y in zip(v, ix["per"])); a["holm"] = float(q)
        a["ok"] = [min(a["sold"]) >= 30, up(a["per"]), a["alpha"] > 0 and q < .05, a["cagr"] / max(abs(a["mdd"]), 1e-9) >= ix["cagr"] / abs(ix["mdd"]), up(a["cost2"]), all(up(v) for v in a["near"].values()), sum(x < a["cagr"] for x in a["rand"]) >= 19]
    return F


def show(R):
    P1 = lambda v: f"{v * 100:+.1f}"; F = judge(R); print(f"\n합격 {sum(all(a['ok']) for _, a in F)}/{len(F)} · 기준마다 넘은 수", np.sum([a["ok"] for _, a in F], 0).tolist())
    for o in R:
        t = o["trade"]; print(f"\n■ {o['g']} {o['mk']} · 종목 {o['stocks']} · 신호 {o['n']} · 한 건 {t['n']}건 승률 {P1(t['win'] or 0)} 평균 {P1(t['avg'] or 0)} · 지수 {[P1(x) for x in o['ix']['per']]} 전체 {P1(o['ix']['cagr'])} 낙폭 {P1(o['ix']['mdd'])} · 몰린 달 {o['busy']}")
        for a in o["acc"]: print(f"  {a['slots']:>2d}종목·{'지수' if a['idle'] else '현금'} 기간 {[P1(x) for x in a['per']]} 전체 {P1(a['cagr'])} 낙폭 {P1(a['mdd'])} α {P1(a['alpha'])} p {a['p']:.3f} 판 수 {a['sold']} 놓침 {a['miss']} 놀던 돈 {a['idle_share']:.2f} 비용2 {[P1(x) for x in a['cost2']]} 아무 종목 {P1(a['rand'][0])}~{P1(a['rand'][-1])} 몰린 달 뺌 {[P1(x) for x in a['nobusy']]} 기준 {''.join('O' if x else '·' for x in a['ok'])}")


# ══ 시험 ══
def selftest(tabs):
    bad = 0

    def ok(n, c, *v):
        nonlocal bad; c = bool(c); bad += not c; print("통과" if c else "실패", n, *(() if c else v))
    n = 12; base = dict(t="T", m="US", kind="일반", watch=None, day=np.arange(20200101, 20200101 + n), mult=np.ones(n), cap=np.full(n, np.nan), bad=np.zeros(n, bool)); mk = lambda O, C, **k: {**base, "O": np.array(O, float), "C": np.array(C, float), "tv": np.ones(n, bool), "_c": (np.zeros(n), np.zeros(n)), "_lm": np.full(n, 99.), **k}; z = mk([100] * n, np.arange(100, 100 + n)); zr = np.zeros(n); f = lambda z, i, h, d=zr: [v.tolist() for v in trade(z, [i], h, d, None)]
    a = f(z, 2, 3); ok("다음 시가에 사서 3거래일 뒤 종가", a[1] == [3] and a[2] == [6] and np.isclose(a[3][0], 1.06), a); tv = np.ones(n, bool); tv[6] = False; a = f({**z, "tv": tv}, 2, 3); ok("파는 날 거래정지면 다음 거래일", a[2] == [7] and np.isclose(a[3][0], 1.07), a); tv = np.ones(n, bool); tv[3] = False; ok("사는 날 거래정지면 안 산다", f({**z, "tv": tv}, 2, 3)[1] == [])
    C = np.full(n, 100.); C[6] = 70.; O = np.full(n, 100.); O[7] = 65.; a = f(mk(O, C, _lm=np.full(n, .295)), 2, 3); ok("하한가면 다음 날 시가", a[2] == [7] and np.isclose(a[3][0], .65), a); O = np.full(n, 100.); O[3] = 130.; ok("상한가로 시작하면 못 산다", f(mk(O, np.full(n, 100.), _lm=np.full(n, .295)), 2, 3)[1] == []); d = zr.copy(); d[5:] = 2.; a = f(z, 2, 3, d); ok("들고 있는 동안의 배당", np.isclose(a[3][0], 1.08), a); ok("끝나지 않은 거래는 −1", f(z, 9, 5)[2] == [-1]); b = np.zeros(n, bool); b[5] = True; ok("자료 오류가 낀 거래는 뺀다", f({**z, "bad": b}, 2, 3)[1] == [])

    def acc(rows, nd=8, slots=2, ov=None, oc=None, ki=0., P_=None):
        q = np.array(rows, float).reshape(-1, 5); e = np.zeros(nd); u = np.ones(nd); ent = q[:, 0].astype(np.int64); r = account(nd, np.searchsorted(ent, np.arange(nd + 1)), ent, q[:, 1].astype(np.int64), q[:, 2], np.full(len(q), 100.), q[:, 4], q[:, 3].astype(np.int64), 5, slots, np.full((5, nd), 100.) if P_ is None else P_, np.zeros((5, nd)), np.zeros(len(q)), u if ov is None else ov, u if oc is None else oc, ki, e); return e, r
    e, r = acc([(1, 3, 1.1, 0, 0), (1, 3, 1.2, 1, 0), (1, 3, 9., 2, 0)]); ok("자리 둘이면 셋째는 못 산다", np.isclose(e[-1], 1.15) and r[1] == 1, e, r[1]); e, r = acc([(1, 3, 1.1, 0, 0), (2, 4, 9., 0, 0)]); ok("들고 있는 종목은 다시 안 산다", np.isclose(e[-1], 1.05), e); e, r = acc([(1, 3, 1.1, 0, 0), (1, 3, 1., 1, 0), (3, 5, 1.2, 2, 0), (4, 6, 1.2, 3, 0)]); ok("판 돈은 다음 날부터", np.isclose(e[-1], 1.05 + .2 * .525) and r[1] == 1, e, r[1])
    g = np.random.default_rng(3); ov, oc = 1 + g.normal(0, .01, 300), 1 + g.normal(0, .01, 300); ov[0] = 1.; e, r = acc([(299, -1, 1., 0, 0)][:0], 300, 2, ov, oc); ok("신호가 없으면 지수와 같다", np.allclose(e, np.cumprod(ov * oc))); e, r = acc([(1, 3, 1., 0, 0)], 8, 2, np.ones(8), np.ones(8), .01); ok("지수로 옮길 때마다 비용", np.isclose(e[1], .985) and np.isclose(e[-1], .98005), e)
    ov = np.ones(300); ix = np.cumprod(oc); rows = [(t, t + 5, float(ix[t + 5] / (ix[t] / oc[t])), t % 5, 0) for t in range(5, 290, 7)]; Pm = np.tile(ix, (5, 1)); ent = np.array([r[0] for r in rows]); e = np.zeros(300); q = np.array(rows, float); account(300, np.searchsorted(ent, np.arange(301)), ent.astype(np.int64), q[:, 1].astype(np.int64), q[:, 2], ix[ent] / oc[ent], np.zeros(len(q)), q[:, 3].astype(np.int64), 5, 2, Pm, np.zeros((5, 300)), np.zeros(len(q)), ov, oc, 0., e); ok("지수와 똑같이 움직이는 종목이면 지수와 같다", np.allclose(e, ix), e[-1] / ix[-1]); e, r = acc([(1, 6, 1., 0, .1)]); ok("사라진 종목 몫", np.isclose(e[-1], .5 + .5 * np.exp(-.1 * 5 / 252)), e[-1]); ok("Holm", np.allclose(holm([.01, .04, .03]), [.03, .06, .06])); p = [rob(v - v.mean(), v.sum(), 18) for v in g.normal(0, 1, (4000, 168))]; ok("우연일 때 p<0.05가 약 5%", .035 < np.mean(np.array(p) < .05) < .065)
    if tabs:
        loadall(tabs, {}); D = mod("ixb", "ix-lab.py"); names = sorted(G["S"]); g = np.random.default_rng(5); cut = miss = hit = 0
        for t in g.choice(names, 120, replace=False):
            z = G["S"][t]; n = len(z["day"])
            if n < 400: continue
            f = X.Tab.feat(G["tab"][z["_t"]], z, G["bulb"][z["_t"]], G["sector"]); c = int(g.integers(300, n - 5)); y = {k: (v[:c] if isinstance(v, np.ndarray) and len(v) == n else v) for k, v in z.items() if k not in ("_c", "_lm")}; f2 = X.Tab.feat(G["tab"][z["_t"]], y, G["bulb"][z["_t"]], G["sector"]); T = type("T", (), {"c": {k: v for k, v in f.items()}}); cut += 1
            for q, mk_ in COMBO:
                if z["m"] != mk_: continue
                m = mask(f, q); miss += not np.array_equal(pick(m & member(z, f, q))[:c], pick(mask(f2, q) & member(y, f2, q))); m2 = (f["age"] <= 2) & (f["D"] > 0) & (f["hb10"] >= 70) if q == "엄격형" else D.mask(T, tuple(P[q]["key"])); hit += not np.array_equal(m, np.asarray(m2, bool))
        ok(f"뒤 자료를 지워도 매수 결정이 같다({cut}종목)", cut > 60 and miss == 0, miss); ok("조합 조건이 앞 연구 도구와 같다", hit == 0, hit)
    print("실패", bad); return bad


def main():
    ap = argparse.ArgumentParser(); ap.add_argument("--selftest", action="store_true"); ap.add_argument("--strict5", action="store_true"); ap.add_argument("--tab", nargs="+"); ap.add_argument("--divs"); ap.add_argument("--out"); ap.add_argument("--jobs", type=int, default=4); a = ap.parse_args(); t0 = time.time(); global SH, COMBO
    if a.strict5: SH = 5; COMBO = [x for x in COMBO if x[0] == "엄격형"]
    if a.selftest: sys.exit(1 if selftest(a.tab) else 0)
    loadall(a.tab, pickle.load(open(a.divs, "rb"))["div"])
    with mp.get_context("fork").Pool(a.jobs) as p: G["R"] = [x for x in p.imap(one, sorted(G["S"]), chunksize=8) if x[1]]
    G["fr"] = {m: frame(m) for m in ("US", "KR")}; print("표", len(G["R"]), round(time.time() - t0), "초", flush=True)
    with mp.get_context("fork").Pool(a.jobs) as p: R = p.map(combo, COMBO, chunksize=1)
    show(R); f = lambda o: {k: f(v) for k, v in o.items()} if isinstance(o, dict) else [f(v) for v in o] if isinstance(o, (list, tuple)) else round(float(o), 5) if isinstance(o, (float, np.floating)) else int(o) if isinstance(o, np.integer) else bool(o) if isinstance(o, np.bool_) else o
    json.dump(f(R), open(os.path.join(a.out, "xr.json"), "w"), ensure_ascii=False, separators=(",", ":")); print(round(time.time() - t0), "초")


if __name__ == "__main__": main()
