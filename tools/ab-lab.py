#!/usr/bin/env python3
"""공격형 추가매수 연구 ① 표본과 계좌(읽기 전용). 기준: docs/2027-01-01-addbuy-prereg.md

달의 마지막 거래일에 52주 고점보다 20% 이상 낮은 종목을 1만큼 들고 있고 현금이 1만큼 더 있다. 그 현금을 언제 넣느냐에 따라 계좌가 어떻게 됐는지,
처음부터 같은 비중이었을 때와 같은 돈을 지수에 넣었을 때를 함께 적는다. 신호는 사이트 값 그대로(ix-lib feat), 비용·호가·상하한가·배당은 앞 연구 그대로다.
사용: 뽑기  python tools/ab-lab.py --build --tab a/tab.pkl b/tab.pkl --vols vol.pkl --divs div.pkl --out DIR      시험  python tools/ab-lab.py --selftest
"""
import argparse
import importlib.util
import multiprocessing as mp
import os
import pickle
import sys
import time

import numpy as np
import pandas as pd

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
_s = importlib.util.spec_from_file_location("hrl", os.path.join(ROOT, "tools/hr-lab.py")); R = importlib.util.module_from_spec(_s); sys.modules["hrl"] = R; _s.loader.exec_module(R); SX, L, X = R.SX, R.L, R.X

CASH = 1.; HS = (126, 252); CLS, TAX = R.CLS, R.TAX; MINDD = .20; GAP = 5
# 이름: (기본, 이웃) — 나눠 사는 몫과 조건
BUY = {"바로 전부": ((1,), (.5, .5)), "내려갈 때마다": ((3, 6, 9), (2, 4, 6)), "반등 확인": ((20, 60), (30, 90)), "신호 추가": (3, 2), "급락 뒤 반등": (2., 1.5), "매달 나눠": (6, 3)}
OUT = {"끝까지": None, "반등 정리": 1.5}; OUT2 = 1.


def account(W, IX, C0, way, v, out=None):
    """날마다의 (주식 수, 현금, 낸 비용)과 '같은 돈을 지수에' 계좌의 (지수 몫, 현금, 비용). v = 사는 규칙 값, out = 정리 폭(평소 한 달 변동의 몇 배)."""
    o, h, l, c, tv, tk, cb, cs, dv, ou = (W[k] for k in ("o", "h", "l", "c", "tv", "tk", "cb", "cs", "dv", "ou")); n, M = o.shape; io, ic, idv, xc = IX["o"], IX["c"], IX["dv"], IX["cost"]; im = (io + ic) / 2
    add, cash, fee, paid = np.zeros(n), CASH * C0, np.zeros(n), np.zeros(n); xs, xk, xf = np.zeros(n), CASH * C0, np.zeros(n); stop = np.zeros(n, bool); last = np.full(n, -99); Q, K, F, XQ, XK, XF = (np.zeros((n, M)) for _ in range(6)); N = (np.zeros(n, int), np.zeros(n, int))
    lim, part, due = [], None, np.zeros(n)                  # 지정가들 · 한 번에 쓸 돈 · 시가에 쓸 돈(밀린 것 포함)
    if way == "바로 전부": due = C0 * CASH * v[0]
    if way == "내려갈 때마다": lim = [[C0 - k * W["atr"], CASH * C0 / len(v), np.zeros(n, bool)] for k in v]
    if way == "반등 확인": ma = [[W["ma"][k], np.zeros(n, bool)] for k in v]; part = CASH * C0 / 2
    if way in ("신호 추가", "매달 나눠"): part = CASH * C0 / v
    if way == "급락 뒤 반등": part = CASH * C0 / 2
    cnt = np.zeros(n, int)
    for d in range(M):
        got = add * dv[:, d]; cash = cash + dv[:, d] + got; xk = xk + dv[:, d] + xs * idv[:, d]       # 배당락 전날까지 들고 있던 몫(처음 1주는 두 계좌 모두)
        # 시가에 사는 주문: 전날 종가까지의 값으로 정한다
        if way == "바로 전부" and d == 1 and len(v) > 1: due = due + C0 * CASH * v[1]
        if way == "반등 확인":
            for s in ma: e = ~s[1] & s[0][:, d]; due = due + np.where(e, part, 0); s[1] |= e
        if way == "매달 나눠" and d % 21 == 0 and d // 21 < v: due = due + part
        if way in ("신호 추가", "급락 뒤 반등"):
            lot = v if way == "신호 추가" else 2; e = W["st"][:, d] if way == "신호 추가" else W["cr"][v][:, d]; e = e & (cnt < lot) & (d - last >= GAP) & (due == 0) & ~stop; due = np.where(e, part, due); cnt += e
        m = (due > 0) & tv[:, d] & ~ou[:, d] & ~stop
        if m.any():
            a = np.where(m, due, 0); q = a / (o[:, d] * (1 + cb[:, d])); add += q; paid += q * o[:, d]; cash = cash - a; fee += q * o[:, d] * cb[:, d]; u = a / (io[:, d] * (1 + xc)); xs += u; xk = xk - a; xf += u * io[:, d] * xc; due = np.where(m, 0, due); last = np.where(m, d, last); N[0][m] += 1
        for z in lim:
            m = ~z[2] & tv[:, d] & (l[:, d] <= z[0] - tk * .999) & (z[0] > 0) & ~stop
            if m.any(): px = np.minimum(z[0], o[:, d]); a = np.where(m, z[1], 0); q = np.where(m, a / (px * (1 + cb[:, d])), 0); add += q; paid += q * px; cash = cash - a; fee += q * px * cb[:, d]; u = a / (im[:, d] * (1 + xc)); xs += u; xk = xk - a; xf += u * im[:, d] * xc; z[2] |= m; last = np.where(m, d, last); N[0][m] += 1
        if out is not None:                                 # 더 산 몫만 모두 판다
            with np.errstate(all="ignore"): t = np.where(add > 0, paid / add, np.inf) * (1 + out * W["mv"])
            m = (add > 0) & (last < d) & tv[:, d] & (h[:, d] >= t + tk * .999)
            if m.any(): px = np.maximum(t, o[:, d]); g = np.where(m, add * np.where(m, px, 0), 0); cash = cash + g * (1 - cs[:, d]); fee += g * cs[:, d]; add = np.where(m, 0, add); gx = np.where(m, xs * im[:, d], 0); xk = xk + gx * (1 - xc); xf += gx * xc; xs = np.where(m, 0, xs); stop |= m; due = np.where(m, 0, due); N[1][m] += 1
        Q[:, d], K[:, d], F[:, d], XQ[:, d], XK[:, d], XF[:, d] = add, cash, fee, xs, xk, xf
    return Q, K, F, XQ, XK, XF, N


def control(D, i, h, q, mult=1.):
    """처음부터 평균 비중 q(처음 1주 포함)로 들고 가만히 있는 계좌. 다음 날 시가에 비중을 맞춘다."""
    a = D["cend"][i, h]; cs = D["csend"][i, h] * mult; o = D["o1"][i]; cb1, cs1 = D["c1"][i, 0] * mult, D["c1"][i, 1] * mult; d0 = D["d0"][i]
    g = q * (a * (1 - cs) + D["dsum"][i, h] - d0) + d0; return (g + np.where(q < 1, (1 - q) * o * (1 - cs1), -(q - 1) * o * (1 + cb1)) + CASH) / (1 + CASH) - 1


def marks(z, f):
    """날마다 종가로 정한 표시들: 선 위 · 급락 뒤 전날 고가 돌파."""
    C, H = z["C"].astype(float), z["H"].astype(float); s = pd.Series(C); up = {k: (s > s.rolling(k).mean()).to_numpy() for k in (20, 60, 30, 90)}; r = np.log(s).diff(); r5 = np.log(s).diff(5); sg = r.rolling(60, min_periods=60).std().shift(5) * np.sqrt(5); brk = C > np.r_[np.inf, H[:-1]]; cr = {}
    for k in (2., 1.5): e = (r5 < -k * sg).to_numpy(); j = np.r_[-99, np.maximum.accumulate(np.where(e, np.arange(len(C)), -99))[:-1]]; cr[k] = brk & (np.arange(len(C)) - j <= 20)
    return up, cr


G = {}


def one(t):
    z = G["S"][t]; day = z["day"]; n = len(day); ix = G["ix"][z["m"]]; xd = ix["day"]
    if n < 275: return None
    me = G["me"][z["m"]]; i = np.searchsorted(day, me); i = i[i < n]; i = np.unique(i[np.isin(day[i], me)]); bad = np.cumsum(z["bad"]); C = z["C"].astype(float); i = i[(i >= 251) & (day[i] >= 20080101)]; i = i[z["liq"][i] & z["tv"][i] & (bad[i] - bad[np.maximum(i - 20, 0)] == 0) & (i + 1 < n)]
    top = pd.Series(C).rolling(252).max().to_numpy(); i = i[bad[i] - bad[i - 251] == 0]; i = i[C[i] <= top[i] * (1 - MINDD)]
    if not len(i): return None
    O, H, Lo = (z[k].astype(float) for k in "OHL"); tk = L.P.tick(z); pc = np.r_[np.nan, C[:-1]]; lm = X.limit(z); cb, cs = (np.broadcast_to(v, n).astype(float) for v in X.cost(z)); f = X.Tab.feat(G["tab"][z["_t"]], z, G["bulb"][z["_t"]], {}); C0 = C[i]; m = len(i)
    with np.errstate(all="ignore"): vol = pd.Series(np.log(C / pc)).rolling(252, min_periods=200).std().to_numpy()[i]; od = np.nan_to_num((O >= pc * (1 + lm)).astype(float)).astype(bool)
    atr = L.levels(z, i, None)[0]; up, cr = marks(z, f); M = HS[-1]; j = i[:, None] + 1 + np.arange(M); inb = j < n; p = np.minimum(j, n - 1); before = np.minimum(j - 1, n - 1); dv = np.zeros(n); dd = G["div"].get(t, (np.zeros(0, int), np.zeros(0))); q = np.searchsorted(day, dd[0]); k = (q > 0) & (q < n); k[k] &= day[q[k]] == dd[0][k]; np.add.at(dv, q[k], dd[1][k] * C[q[k] - 1] * (1 - TAX[z["m"]]))
    W = {"o": O[p], "h": H[p], "l": Lo[p], "c": C[p], "tv": z["tv"][p] & inb, "tk": tk[i], "cb": cb[p], "cs": cs[p], "dv": np.where(inb, dv[p], 0), "ou": od[p], "atr": atr, "mv": vol * np.sqrt(21), "ma": {k: v[before] for k, v in up.items()}, "cr": {k: v[before] for k, v in cr.items()}, "st": f["st"][before]}
    b = np.minimum(np.searchsorted(xd, day[p], side="right") - 1, len(xd) - 1); same = xd[b] == day[p]; cum = G["icd"][z["m"]] * (1 - TAX[z["m"]]); b0 = np.searchsorted(xd, day[i], side="right") - 1; prev = np.concatenate([b0[:, None], b[:, :-1]], 1); IX = {"o": np.where(same, ix["O"][b], ix["C"][b]).astype(float), "c": ix["C"][b].astype(float), "dv": cum[b] - cum[prev], "cost": X.IXC}
    hq = np.array(HS) - 1; sc = lambda a: (a[:, hq] / C0[:, None]).astype(np.float32); D = {"day": day[i], "cls": np.full(m, 3 if z["kind"] == "레버리지" else 2 if z["kind"] != "주식" else int(z["m"] == "KR")), "mk": np.full(m, int(z["m"] == "KR")), "vol": vol, "size": f["size"][i] if z["kind"] == "주식" else np.zeros(m), "dd": 1 - C0 / top[i]}
    D["sok"] = np.stack([(i + h < n) & (bad[np.minimum(i + h, n - 1)] == bad[i]) for h in HS], 1) & np.isfinite(atr)[:, None] & np.isfinite(vol)[:, None]; D["o1"] = O[p[:, 0]] / C0; D["c1"] = np.stack([cb[p[:, 0]], cs[p[:, 0]]], 1); D["cend"] = (C[p[:, hq]] / C0[:, None]); D["csend"] = cs[p[:, hq]]; D["d0"] = W["dv"][:, 0] / C0; D["dsum"] = np.cumsum(W["dv"], 1)[:, hq] / C0[:, None]
    for w, (a, a2) in BUY.items():
        for x, e in OUT.items():
            for tag, v, e_ in [("", a, e), ("|이웃1", a2, e)] + ([("|이웃2", a, OUT2)] if e else []):
                Q, K, F, XQ, XK, XF, N = account(W, IX, C0, w, v, e_); key = f"{w}·{x}{tag}"; eq = ((1 + Q) * W["c"] * (1 - W["cs"]) + K) / C0[:, None]; xq = (W["c"] * (1 - W["cs"]) + XQ * IX["c"] * (1 - X.IXC) + XK) / C0[:, None]; r_ = lambda e: (e[:, hq] / (1 + CASH) - 1).astype(np.float32)
                D["r|" + key], D["x|" + key] = r_(eq), r_(xq); D["q|" + key] = (np.cumsum(Q, 1)[:, hq] / np.array(HS)).astype(np.float32); D["f|" + key] = sc(F + (1 + Q) * W["c"] * W["cs"]); D["g|" + key] = sc(XF + W["c"] * W["cs"] + XQ * IX["c"] * X.IXC)
                if tag: continue
                D["n|" + key] = np.stack(N, 1).astype(np.int8); D["b|" + key] = np.maximum.accumulate(eq, 1)[:, hq] >= 1.2 + CASH - 1e-9; D["m|" + key] = r_(np.minimum.accumulate(eq, 1))
    Q0 = np.cumsum(W["dv"], 1); eq = (W["c"] * (1 - W["cs"]) + Q0 + CASH * C0[:, None]) / C0[:, None]; D["r|안 넣기"] = (eq[:, hq] / (1 + CASH) - 1).astype(np.float32); D["b|안 넣기"] = np.maximum.accumulate(eq, 1)[:, hq] >= 1.2 + CASH - 1e-9
    return t, D


def build(tabs, vols, divs, out, jobs=4):
    S, tab, bulb, ix = L.load(tabs); me = {m: v["day"][np.r_[np.diff(v["day"] // 100) != 0, False]].astype(int) for m, v in ix.items()}; G.update(S=S, tab=tab, bulb=bulb, ix=ix, div=divs, icd=SX.idxdiv(ix, divs), me=me); t0 = time.time(); A = []; names = sorted(S); print("종목", len(S), "· 배당", sum(len(divs.get(t, ((),))[0]) > 0 for t in S), "· 지수 배당", {m: int((np.diff(v) > 0).sum()) for m, v in G["icd"].items()}, flush=True)
    with mp.get_context("fork").Pool(jobs) as p:
        for c, a in enumerate(p.imap_unordered(one, names, chunksize=8)):
            if a is not None: A.append(a)
            if c % 500 == 0: print(" ", c, round(time.time() - t0), "초", flush=True)
    A.sort(key=lambda v: v[0]); E = {k: np.concatenate([d[k] for _, d in A]) for k in A[0][1]}; E["tid"] = np.concatenate([np.full(len(d["day"]), a, np.int32) for a, (_, d) in enumerate(A)]); E["names"] = [t for t, _ in A]; E["ix"] = {}
    for m, v in ix.items(): c = pd.Series(v["C"].astype(float)); k = np.searchsorted(v["day"], me[m]); E["ix"][m] = {"day": me[m], "up": (c > c.rolling(200).mean()).to_numpy()[k], "ok": k >= 199}
    pickle.dump(E, open(os.path.join(out, "ab.pkl"), "wb"), protocol=4); print("표본", len(E["day"]), "종목", len(A), {CLS[a]: int((E["cls"] == a).sum()) for a in range(4)}, "· 낙폭 40% 이상", int((E["dd"] >= .4).sum()), "·", round(time.time() - t0), "초")
    for t in ("SPY", "069500.KS"):                          # 지수를 더 산 것과 같은 돈을 지수에 넣은 것은 비용 차이만 남아야 한다
        if t in E["names"]: q = (E["tid"] == E["names"].index(t)) & E["sok"][:, 1]; d = (E["r|바로 전부·끝까지"] - E["x|바로 전부·끝까지"])[q, 1]; print("  지수끼리 차이", t, len(d), np.round([d.min(), d.max()], 4) if len(d) else "")


# ══ 시험 ══
def mk(rows, C0=100., **k):
    a = np.array(rows, float)[None]; n = a.shape[1]; W = {"o": a[:, :, 0], "h": a[:, :, 1], "l": a[:, :, 2], "c": a[:, :, 3], "tv": np.ones((1, n), bool), "tk": np.array([.01]), "cb": np.full((1, n), .001), "cs": np.full((1, n), .002), "dv": np.zeros((1, n)), "ou": np.zeros((1, n), bool), "atr": np.array([2.]), "mv": np.array([.1])}
    no = lambda: np.zeros((1, n), bool); W.update(ma={x: no() for x in (20, 60, 30, 90)}, cr={2.: no(), 1.5: no()}, st=no()); W.update(k); IX = {"o": np.full((1, n), 50.), "c": np.full((1, n), 55.), "dv": np.zeros((1, n)), "cost": .0012}; return W, IX, np.array([C0])


def selftest():
    bad = 0

    def ok(n, a, b, t=1e-9):
        nonlocal bad; c = np.allclose(np.asarray(a, float), np.asarray(b, float), atol=t); bad += not c; print("통과" if c else "실패", n, "" if c else (a, b))
    F = [(100, 101, 99, 100)] * 4; on = lambda n, *d: np.isin(np.arange(n), d)[None]; end = lambda a: (a[0][0, -1], a[1][0, -1], a[2][0, -1]); run = lambda w, v, rows, out=None, **k: account(*mk(rows, **k), w, v, out); q = 100 / (100 * 1.001)
    a = run("바로 전부", (1,), F); ok("바로 전부", end(a), (q, 0, q * .1)); u = 100 / (50 * 1.0012); ok("같은 돈을 지수에", (a[3][0, -1], a[4][0, -1], a[5][0, -1]), (u, 0, u * 50 * .0012)); ok("이틀에 반씩", run("바로 전부", (.5, .5), F)[0][0], [q / 2, q, q, q])
    ok("상한가 시작이면 다음 날", run("바로 전부", (1,), F, ou=on(4, 0))[0][0], [0, q, q, q]); ok("거래정지면 다음 날", run("바로 전부", (1,), F, tv=~on(4, 0, 1))[0][0], [0, 0, q, q])
    w = [(95, 96, 94, 95), (94, 95, 93.995, 94.5), (94, 95, 93.99, 94.5), (80, 81, 79, 80)]; a = run("내려갈 때마다", (3, 6, 9), w); p = 100 / 3; q1, q2 = p / (94 * 1.001), p / (80 * 1.001); ok("지정가는 한 호가 더 내려와야 · 갭 하락은 시가에", a[0][0], [0, 0, q1, q1 + 2 * q2]); ok("지정가 체결일의 지수는 시가·종가 평균", a[3][0, 2], p / (52.5 * 1.0012)); ok("못 산 돈은 현금", run("내려갈 때마다", (3, 6, 9), F)[1][0, -1], 100)
    ok("반등 확인: 두 선 따로", run("반등 확인", (20, 60), F, ma={20: on(4, 1, 2), 60: on(4, 3), 30: on(4), 90: on(4)})[0][0], [0, q / 2, q / 2, q]); ok("반등 확인: 같은 날이면 함께", run("반등 확인", (20, 60), F, ma={20: on(4, 0), 60: on(4, 0), 30: on(4), 90: on(4)})[0][0, 0], q)
    G12 = [(100, 101, 99, 100)] * 14; ok("신호 추가: 5거래일 간격 · 세 번까지", run("신호 추가", 3, G12, st=np.ones((1, 14), bool))[0][0], np.r_[[q / 3] * 5, [q * 2 / 3] * 5, [q] * 4]); ok("급락 뒤 반등: 두 번까지", run("급락 뒤 반등", 2., G12, cr={2.: np.ones((1, 14), bool), 1.5: on(14)})[0][0], np.r_[[q / 2] * 5, [q] * 9])
    ok("밀린 주문은 하나만", run("신호 추가", 3, G12, st=np.ones((1, 14), bool), tv=~on(14, 0, 1))[0][0][[1, 2, 6, 7]], [0, q / 3, q / 3, q * 2 / 3]); b = run("매달 나눠", 6, [(100, 101, 99, 100)] * 130)[0][0]; ok("매달 나눠", b[[0, 20, 21, 104, 105, 129]], q * np.array([1, 1, 2, 5, 6, 6]) / 6)
    up = F[:2] + [(110, 115.01, 109, 112), (100, 101, 99, 100)]; a = run("바로 전부", (1,), up, 1.5); ok("반등 정리: 산 값 +15%에 더 산 몫만", end(a), (0, q * 115 * .998, q * .1 + q * 115 * .002)); ok("반등 정리 때 지수도 판다", (a[3][0, -1], a[4][0, -1]), (0, u * 52.5 * .9988)); ok("한 호가 모자라면 안 판다", run("바로 전부", (1,), F[:2] + [(110, 115.005, 109, 112)], 1.5)[0][0, -1], q); ok("산 날에는 팔지 않는다", run("바로 전부", (1,), [(100, 130, 99, 100)] + F, 1.5)[0][0, -1], q)
    ok("판 뒤에는 더 사지 않는다", run("매달 나눠", 6, up + [(100, 101, 99, 100)] * 40, 1.5)[0][0, -1], 0); dv = np.zeros((1, 4)); dv[0, 2] = 1.; a = run("바로 전부", (1,), F, dv=dv); ok("배당은 들고 있던 만큼", a[1][0, -1], 1 + q); ok("지수 계좌는 처음 1주 배당만", a[4][0, -1], 1)
    # 무작위 자료: 장부 · 비용 · 지수와 같은 종목 · 아무것도 안 사면 0
    r = np.random.default_rng(7); n, M = 200, 252; c = 100 * np.exp(np.cumsum(r.normal(0, .03, (n, M)), 1)); o = c * np.exp(r.normal(0, .01, c.shape)); z = lambda p: r.random((n, M)) < p; W = {"o": o, "h": np.maximum(o, c) * 1.01, "l": np.minimum(o, c) * .99, "c": c, "tv": ~z(.02), "tk": np.full(n, .01), "cb": np.full((n, M), .001), "cs": np.full((n, M), .002), "dv": z(.01) * .5, "ou": z(.01), "atr": np.full(n, 3.), "mv": np.full(n, .14), "ma": {k: z(.05) for k in (20, 60, 30, 90)}, "cr": {k: z(.03) for k in (2., 1.5)}, "st": z(.05)}
    C0 = np.full(n, 100.); IX = {"o": o, "c": c, "dv": W["dv"], "cost": .001}; W0 = {**W, "cb": W["cb"] * 0, "cs": W["cs"] * 0}; I0 = {**IX, "cost": 0.}
    for w, (a, _) in BUY.items():
        for x, e in OUT.items():
            A, B0 = account(W, IX, C0, w, a, e), account(W0, I0, C0, w, a, e); low = min(A[1].min(), A[0].min(), A[4].min(), A[3].min(), B0[1].min()); ok(f"장부 음수 없음 {w}·{x}", low >= -1e-9, True); ok(f"비용 뒤 ≤ 비용 앞 {w}·{x}", ((A[0][:, -1] * c[:, -1] + A[1][:, -1]).mean() <= (B0[0][:, -1] * c[:, -1] + B0[1][:, -1]).mean()), True)
            if x == "끝까지" and w != "내려갈 때마다": ok(f"지수와 같은 종목이면 고른 몫 0 {w}", B0[0] * c + B0[1], B0[3] * c + B0[4], 1e-7)
    A = account(W0, I0, C0, "바로 전부", (1,)); D = {"cend": c[:, -1:] / 100, "csend": np.zeros((n, 1)), "o1": o[:, 0] / 100, "c1": np.zeros((n, 2)), "dsum": W["dv"].sum(1, keepdims=True) / 100, "d0": W["dv"][:, 0] / 100}; g = W["tv"][:, 0] & ~W["ou"][:, 0]; qx = 1 + A[0][:, -1]; ok("첫날 전부 사면 같은 비중 계좌와 같다", (((1 + A[0][:, -1]) * c[:, -1] + A[1][:, -1]) / 200 - 1)[g], control(D, np.arange(n), 0, qx)[g]); N0 = account({**W, "st": W["st"] & False}, IX, C0, "신호 추가", 3); ok("안 사면 고른 몫 0", N0[1], N0[4]); ok("안 사면 때를 고른 몫 0", (c[:, -1] * .998 + N0[1][:, -1]) / 200 - 1, control({**D, "csend": np.full((n, 1), .002), "c1": np.full((n, 2), .001)}, np.arange(n), 0, 1.))
    # 미래 자료: 결정일 뒤를 지워도 표시가 같다
    k = 900; C = 50 * np.exp(np.cumsum(r.normal(0, .02, k))); s = {"C": C, "H": C * 1.01, "L": C * .99, "O": C}; a, b = marks(s, None), marks({x: v[:600] for x, v in s.items()}, None); ok("선·급락 표시에 미래 없음", [a[0][q][:600].sum() - b[0][q].sum() + (a[0][q][:600] != b[0][q]).sum() for q in a[0]] + [(a[1][q][:600] != b[1][q]).sum() for q in a[1]], [0] * 6)
    C = np.r_[np.linspace(100, 101, 80) + np.tile([0, .5], 40), [98, 92, 86, 80, 76, 75, 78, 80]]; m = marks({"C": C, "H": C + .5, "L": C - .5, "O": C}, None)[1][2.]; ok("급락 뒤 전날 고가를 넘은 날", np.flatnonzero(m), [86, 87]); print("실패", bad); return bad


if __name__ == "__main__":
    ap = argparse.ArgumentParser(); ap.add_argument("--selftest", action="store_true"); ap.add_argument("--build", action="store_true"); ap.add_argument("--tab", nargs="+"); ap.add_argument("--vols"); ap.add_argument("--divs"); ap.add_argument("--out", default="/tmp/ab"); ap.add_argument("--jobs", type=int, default=4); a = ap.parse_args(); os.makedirs(a.out, exist_ok=True)
    if a.selftest: sys.exit(1 if selftest() else 0)
    if a.build: build(a.tab, None, pickle.load(open(a.divs, "rb"))["div"], a.out, a.jobs)
