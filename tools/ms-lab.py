#!/usr/bin/env python3
"""최적 매도 전략 연구 — 신호 표 · 매도 모의 · 계좌 모의(읽기 전용). 기준: docs/2027-01-01-sell-prereg.md

신호·비용·지지선·매물대는 앞 연구 tools/xs-lab.py · sx-lab.py 그대로 쓴다. 반복 계산만 numba로 옮겼다.
사용: 표   python tools/ms-lab.py --build --tab a/tab.pkl b/tab.pkl --vols vol.pkl --divs div.pkl --out DIR
      시험 python tools/ms-lab.py --selftest
"""
import argparse
import importlib.util
import multiprocessing as mp
import os
import pickle
import sys
import time
import zlib

import numpy as np
import pandas as pd
from numba import njit, prange

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
_s = importlib.util.spec_from_file_location("sxl", os.path.join(ROOT, "tools/sx-lab.py"))
A = importlib.util.module_from_spec(_s); sys.modules["sxl"] = A; _s.loader.exec_module(A); L, X = A.L, A.X

STOP = ["없음", "고정 −10%", "지금 규칙(1.5배 장중)", "변동폭 3배", "지지선", "매물대(추정)", "지지선 3일"]
TAKE = ["그대로", "지금 규칙(반씩 익절)", "반 익절 뒤 본전", "추적", "추세 붕괴", "반 익절 뒤 추적"]
HOLD = [20, 60, 126, 252, 504]; REG = ["그대로", "하락장엔 안 삼", "하락장엔 짧게"]; SIZE = ["같은 금액", "손절 폭", "확신도", "둘 다"]; IDLE = ["현금", "지수"]
DRAG = {3: .031, 2: .031, 1: .117, 0: .117}; DRAWS = 10; KM = (60, 40, 80)                     # 사라진 종목 몫(연) · 신호 없는 계좌 벌 수 · 추세선 길이
UNI = ["전체", "우량", "성장", "일반 ETF", "레버리지"]; G = {}


# ══ 매도 한 건 ══ i0 = 산 날의 자리, n1 = 그 종목 마지막 자리 + 1
@njit(cache=False)
def trade(O, H, Lo, C, tv, dn, ma, i0, n1, buy, atr, tk, gap, sk, line, wait, take, a1, a2, trk, hold):
    """돌려주는 값: 반 판 값(주당, 반 몫), 반 판 자리, 마지막 판 값(남은 몫), 마지막 자리, 방법(0 기간 끝 1 손절 2 익절 3 본전 4 추적 5 추세 9 아직 보유)
    sk 0 없음 · 1 종가로 깨면 다음 시가 · 2 장중 감지 지정가 · 3 깨진 뒤 wait일 안에 못 돌아오면"""
    left, hv, hd = 1., 0., -1; go = 0; dump = False; on = be = -1; top = -1.; up = False; t1, t2 = buy + a1 * atr, buy + a2 * atr; stop = max(line - gap * atr, 1e-6)
    for d in range(n1 - i0):
        i = i0 + d
        if not tv[i]:
            if sk == 3 and be >= 0 and d - be >= wait and d < hold and go == 0: go = 1
            continue
        o, h, l, c = O[i], H[i], Lo[i], C[i]
        if go: return hv, hd, left * o, i, go
        if dump: return hv, hd, left * o, i, 1
        if d > hold: return hv, hd, left * o, i, 0
        if sk == 2:
            if on >= 0:
                if o >= stop: return hv, hd, left * o, i, 1
                if h >= stop + tk * .999: return hv, hd, left * stop, i, 1
                if d - on >= 3: dump = True
            elif o <= line:
                if o >= stop: return hv, hd, left * o, i, 1
                on = d
                if h >= stop + tk * .999: return hv, hd, left * stop, i, 1
            elif l <= line: return hv, hd, left * stop, i, 1
        if on < 0 and (take == 1 or take == 2 or take == 5):
            if left == 1. and h >= t1 + tk * .999: hv, hd, left = .5 * max(t1, o), i, .5
            if take == 1 and left == .5 and h >= t2 + tk * .999: return hv, hd, left * max(t2, o), i, 2
        if d == hold:
            if not dn[i] and not dump: return hv, hd, left * c, i, 0
            continue
        if sk == 1 and c < line: go = 1
        if sk == 3:
            if c < line:
                if be < 0: be = d
                if d - be >= wait: go = 1
            else: be = -1
        if c > top: top = c
        if go == 0:
            if take == 2 and left == .5 and c < buy: go = 3
            elif (take == 3 or (take == 5 and left == .5)) and c < top - trk * atr: go = 4
            elif take == 4:
                if c > ma[i]: up = True
                elif up: go = 5
    return hv, hd, 0., -1, 9


@njit(parallel=True, cache=False)
def trades(F, ma, cs, cdv, cix, i0, n1, buy, cb, atr, tk, gap, drag, sk, line, wait, take, a1, a2, trk, hold, km):
    """신호마다 (반 판 순값, 반 판 날, 마지막 순값, 마지막 날, 방법, 자리). 순값 = 산 돈 1에 대해 비용·배당·사라진 종목 몫을 넣고 돌려받은 돈."""
    O, H, Lo, C, tv, dn = F; m = len(i0); hv, fv = np.zeros(m, np.float32), np.zeros(m, np.float32); hd, fd, pos = np.full(m, -1, np.int32), np.full(m, -1, np.int32), np.full(m, -1, np.int64); how = np.zeros(m, np.int8)
    for q in prange(m):
        a, j, b, k, w = trade(O, H, Lo, C, tv, dn, ma, i0[q], n1[q], buy[q], atr[q], tk[q], gap[q], sk, line[q], wait, take, a1, a2, trk, hold); e = i0[q]; u = buy[q] * (1 + km * cb[q]); how[q] = w
        if j >= 0: hv[q] = (a * (1 - km * cs[j]) + .5 * (cdv[j] - cdv[e])) / u * np.exp(-drag[q] * (j - e) / 252); hd[q] = cix[j]
        if k >= 0: f = .5 if j >= 0 else 1.; fv[q] = (b * (1 - km * cs[k]) + f * (cdv[k] - cdv[e])) / u * np.exp(-drag[q] * (k - e) / 252); fd[q] = cix[k]; pos[q] = k
    return hv, hd, fv, fd, how, pos


# ══ 계좌 ══
@njit(cache=False)
def account(nd, ys, first, order, ent, tid, nt, ok, w, hv, hd, fv, fd, unit, drag, P, V, v0, ov, oc, ki, eq, yr):
    """하루씩 돌린다. ys = 날마다 해 번호, first = 날마다 첫 신호 자리(order 안), yr[해] = (자산, 그때까지 최대 낙폭, 판 횟수, 이긴 수, 번 합, 잃은 합, 보유일 합, 최악, 놀던 비율 합, 날 수) 누적"""
    idle, late, prev, pk, dd = 0., 1., 1., 1., 0.; held = np.zeros(nt, np.bool_); pq = np.empty(64, np.int64); pm = np.empty(64); pf = np.empty(64); np_ = 0
    n = win = days = 0.; gain = loss = io = 0.; worst = 0.; td = 0
    for t in range(nd):
        idle *= ov[t]
        for a in range(first[t], first[t + 1]):
            q = order[a]
            if not ok[q] or held[tid[q]] or np_ >= 64: continue
            av = late + idle * (1 - ki); g = prev * w[q]
            if av < .5 * g or g <= 0: continue
            m = min(g, av); u = min(late, m); late -= u; idle -= (m - u) / (1 - ki); held[tid[q]] = True; pq[np_], pm[np_], pf[np_] = q, m, 1.; np_ += 1
        idle = max(idle, 0.) + late * (1 - ki); late = 0.; idle *= oc[t]; v = 0.; k = 0
        for a in range(np_):
            q, m, f = pq[a], pm[a], pf[a]
            if hd[q] == t and f == 1.: late += m * hv[q]; f = .5
            if fd[q] == t:
                late += m * fv[q]; held[tid[q]] = False; r = fv[q] + (hv[q] if f < 1 else 0.) - 1; n += 1; days += t - ent[q]; worst = min(worst, r)
                if r > 0: win += 1; gain += r
                else: loss -= r
                continue
            v += m * f * (P[tid[q], t] + V[tid[q], t] - v0[q]) / unit[q] * np.exp(-drag[q] * (t - ent[q]) / 252); pq[k], pm[k], pf[k] = q, m, f; k += 1
        np_ = k; prev = idle + late + v; pk = max(pk, prev); dd = min(dd, prev / pk - 1); io += (idle + late) / prev; td += 1
        if eq is not None: eq[t] = prev
        if t + 1 == nd or ys[t + 1] != ys[t]: y = yr[ys[t]]; y[0], y[1], y[2], y[3], y[4], y[5], y[6], y[7], y[8], y[9] = prev, dd, n, win, gain, loss, days, worst, io, td


@njit(parallel=True, cache=False)
def grid(nd, ys, ny, first, orders, ent, tid, nt, up, oks, ws, HV, HD, FV, FD, ex, rg, sz, idl, rule, unit, drag, P, V, v0, ov, oc, ki):
    """조합마다 · 순서마다 계좌를 돌려 해마다 누적값만 남긴다. oks[국면], ws[금액][매도법], rule = 지금 규칙의 매도법 번호"""
    K, S = len(ex), len(orders); out = np.zeros((K, S, ny, 10), np.float32); one = np.ones(nd); m = len(ent)
    for k in prange(K):
        e, r, z = ex[k], rg[k], sz[k]; hv, hd, fv, fd, w = HV[e], HD[e], FV[e], FD[e], ws[z, e]
        if r == 2:
            hv, hd, fv, fd, w = hv.copy(), hd.copy(), fv.copy(), fd.copy(), w.copy()
            for q in range(m):
                if not up[q]: hv[q], hd[q], fv[q], fd[q], w[q] = HV[rule, q], HD[rule, q], FV[rule, q], FD[rule, q], ws[z, rule, q]
        yr = np.zeros((ny, 10)); d = idl[k]
        for s in range(S):
            account(nd, ys, first, orders[s], ent, tid, nt, oks[r], w, hv, hd, fv, fd, unit, drag, P, V, v0, ov if d else one, oc if d else one, ki if d else 0., None, yr); out[k, s] = yr
    return out


# ══ 선 ══
def line(E, s, m=None):
    """손절선과 손절 폭. 선이 산 값 위이거나 없으면 산 값 − 1.5배."""
    buy, atr = E["buy"], E["atr"]; zl = np.where(np.isfinite(E["zn"]), E["zn"], E["l20"])
    if s == 0: return np.full(len(buy), -1.), 3 * atr / buy
    a = [None, buy * (1 - (m or .1)), buy - (m or 1.5) * atr, buy - (m or 3.) * atr, E["l20"] - (.5 if m is None else m) * atr, zl - (.5 if m is None else m) * atr, E["l20"] - (.5 if m is None else m) * atr][s]; a = np.where(np.isfinite(a) & (a < buy), a, buy - 1.5 * atr)
    return a, (buy - (np.maximum(a - E["gap"] * atr, 1e-6) if s == 2 else a)) / buy


def weight(E, wd, z):
    b = np.minimum(.01 / np.maximum(wd, 1e-3), .2); g = np.where(E["grade"] >= 3, 1.5, .75); w = [np.full(len(wd), .1), b, .1 * g, np.minimum(b * g, .2)][z]
    return np.where(E["g"] == 5, .5, 1.) * w


def rule(s, t, h, m=None, wait=3, a1=1.5, a2=3., trk=3., ma=60): return {"s": s, "t": t, "h": h, "m": m, "wait": wait, "a1": a1, "a2": a2, "trk": trk, "ma": ma}


def run(D, E, R, km=1.):
    """매도법 R을 신호 표 E 전체에 적용."""
    ln, wd = line(E, R["s"], R["m"]); F = D["F"]
    return trades((F["O"], F["H"], F["L"], F["C"], F["tv"], F["dn"]), F["ma"][KM.index(R["ma"])], F["cs"], F["cdv"], F["cix"], E["i0"], E["n1"], E["buy"], E["cb"], E["atr"], E["tk"], E["gap"], E["drag"], [0, 1, 2, 1, 1, 1, 3][R["s"]], ln, R["wait"], R["t"], R["a1"], R["a2"], R["trk"], R["h"], km), wd


# ══ 종목 하나 ══
def first(t):
    """신호 자리와 신호 없는 자리, 그날의 종목군."""
    z = G["S"][t]; n = len(z["day"])
    if n < 300: return None
    mk = z["m"]; f = X.Tab.feat(G["tab"][z["_t"]], z, G["bulb"][z["_t"]], {}); tier, gold = f["tier1"], f["gold1"] > 0; top = np.where(gold, 4, np.clip(tier, 0, 3)).astype(int); day = z["day"]; O, C = z["O"].astype(float), z["C"].astype(float); pc = np.r_[np.nan, C[:-1]]; lm = X.limit(z); bad = np.cumsum(z["bad"])
    with np.errstate(all="ignore"): can = z["tv"] & (O > 0) & ~(O >= pc * (1 + lm))
    g = A.group(z, f, G["med"][mk], G["div"].get(t, (np.zeros(0, int), np.zeros(0)))); size = f["size"].astype(int) if z["kind"] == "주식" else np.full(n, 3); g = np.where((g == 6) & (size < 2), 7, g); el = f["el"]
    use = np.zeros(n, bool); i = np.arange(120, n - 1); last = np.minimum(i + 506, n - 1); q = can[i + 1] & (day[i] >= 20080101) & (bad[last] == bad[np.maximum(i - 20, 0)]) & (g[i] != 7); use[i[q]] = True
    seen = np.cumsum(top > 0); calm = (top == 0) & el & ((seen - seen[np.maximum(np.arange(n) - 5, 0)]) == 0); return t, np.flatnonzero(use & el & X.newon(top > 0)), np.flatnonzero(use & calm), g.astype(np.int8), size.astype(np.int8), top.astype(np.int8)


def second(a):
    """고른 자리의 값과 그 종목의 가격 묶음."""
    t, i, g, size, top, draw = a; z = G["S"][t]; n = len(z["day"]); mk = z["m"]; day = z["day"]; O, H, Lo, C = (z[k].astype(float) for k in "OHLC"); pc = np.r_[np.nan, C[:-1]]; lm = X.limit(z); cb, cs = (np.broadcast_to(v, n).astype(float) for v in X.cost(z)); V = None
    with np.errstate(all="ignore"): dn = np.nan_to_num((C <= pc * (1 - lm)).astype(float)).astype(bool)
    if t in G["vol"]: vd, vv = G["vol"][t]; k = np.minimum(np.searchsorted(vd, day), len(vd) - 1); V = np.where(vd[k] == day, vv[k], 0).astype(float)
    atr, l20, _, _, _, zn = L.levels(z, i, V); q = np.isfinite(atr) & (atr > 0); i, atr, l20, zn, draw = i[q], atr[q], l20[q], zn[q], draw[q]
    if not len(i): return None
    dv = G["div"].get(t, (np.zeros(0, int), np.zeros(0))); dd = np.zeros(n); q = np.searchsorted(day, dv[0]); k = (q > 0) & (q < n); k[k] &= day[q[k]] == dv[0][k]; np.add.at(dd, q[k], dv[1][k] * C[q[k] - 1] * (1 - A.TAX[mk])); cal = G["cal"][mk]; e = i + 1; s = pd.Series(C)
    F = {"O": O, "H": H, "L": Lo, "C": C, "tv": z["tv"].astype(bool), "dn": dn, "cs": cs, "cdv": np.cumsum(dd), "cix": (np.searchsorted(cal, day, side="right") - 1).astype(np.int32), "day": day.astype(np.int32), **{f"ma{w}": s.rolling(w).mean().fillna(np.inf).to_numpy() for w in KM}}
    ok = np.isin(day[e], cal); B = {"e": e, "day": day[i], "ent": F["cix"][e], "g": g[i], "size": size[i], "grade": top[i], "draw": draw, "buy": O[e], "cb": cb[e], "atr": atr, "l20": l20, "zn": zn, "tk": L.P.tick(z)[e], "gap": np.full(len(i), L.GAP[z["kind"]]), "drag": np.array([DRAG[int(v)] for v in size[i]]) * (z["kind"] == "주식")}
    return t, int(mk == "KR"), F, {k: v[ok] for k, v in B.items()}


def build(tabs, vols, divs, out, jobs=4):
    S, tab, bulb, ix = L.load(tabs); t0 = time.time(); cal = {m: v["day"][v["day"] >= 20080101].astype(int) for m, v in ix.items()}; G.update(S=S, tab=tab, bulb=bulb, ix=ix, med=L.month_med(S), vol=vols, div=divs["div"], cal=cal); names = sorted(S); print("종목", len(S), flush=True)
    with mp.get_context("fork").Pool(jobs) as p: R = [a for a in p.imap_unordered(first, names, chunksize=8) if a is not None]
    R.sort(key=lambda a: a[0]); key = lambda a, i: (S[a[0]]["day"][i].astype(np.int64) * 10 + a[3][i]) * 2 + (S[a[0]]["m"] == "KR"); ns, nq = (pd.Series(np.concatenate([key(a, a[j]) for a in R])).value_counts() for j in (1, 2)); rate = (ns / nq.reindex(ns.index)).clip(upper=1 / DRAWS).fillna(0); J = []; print("신호", int(ns.sum()), "· 신호 없는 자리", int(nq.sum()), round(time.time() - t0), "초", flush=True)
    for a in R:
        r = np.random.default_rng(zlib.crc32(a[0].encode())); pr = rate.reindex(key(a, a[2])).fillna(0).to_numpy(); u = r.random(len(pr))
        with np.errstate(all="ignore"): d = np.where(pr > 0, np.floor(u / pr), 99)
        q = d < DRAWS; i = np.r_[a[1], a[2][q]]; J.append((a[0], i, a[3], a[4], a[5], np.r_[np.full(len(a[1]), -1), d[q]].astype(np.int8)))
    J = [j for j in J if len(j[1])]
    with mp.get_context("fork").Pool(jobs) as p: Q = [a for a in p.imap(second, J, chunksize=8) if a is not None]
    F = {k: np.concatenate([a[2][k] for a in Q]) for k in Q[0][2]}; n = np.array([len(a[2]["O"]) for a in Q]); off = np.r_[0, np.cumsum(n)]; E = {k: np.concatenate([a[3][k] for a in Q]) for k in Q[0][3]}; m = [len(a[3]["e"]) for a in Q]; E["tid"] = np.repeat(np.arange(len(Q)), m).astype(np.int32); E["mk"] = np.repeat([a[1] for a in Q], m); E["i0"] = off[E["tid"]] + E["e"]; E["n1"] = off[E["tid"] + 1]
    I = {}; icd = A.idxdiv(ix, divs["div"])
    for a, mk in enumerate(("US", "KR")):
        z = ix[mk]; c, o, d, tx = z["C"].astype(float), z["O"].astype(float), z["day"].astype(int), 1 - A.TAX[mk]; s = int(np.flatnonzero(d >= 20080101)[0]); dv = np.diff(np.r_[0, icd[mk]]) * tx; pc = np.r_[c[0], c[:-1]]; up = (pd.Series(c) > pd.Series(c).rolling(200).mean()).to_numpy(); ov = (o + dv) / pc; ov[s] = 1.; I[a] = {"day": d[s:], "ov": ov[s:], "oc": (c / o)[s:], "up": up, "all": d}
        q = E["mk"] == a; E.setdefault("up", np.zeros(len(q), bool))[q] = up[np.searchsorted(d, E["day"][q], side="right") - 1]
    pickle.dump({"E": E, "F": F, "off": off, "names": [a[0] for a in Q], "I": I}, open(os.path.join(out, "ms.pkl"), "wb"), protocol=4)
    print("표", len(E["day"]), "· 신호", int((E["draw"] < 0).sum()), "· 신호 없는 벌마다", np.bincount(E["draw"][E["draw"] >= 0], minlength=DRAWS).tolist(), "종목", len(Q), round(time.time() - t0), "초", flush=True)
    for a, mk in enumerate(("미국", "한국")): print(" ", mk, {k: int(((E["mk"] == a) & (E["g"] == j) & (E["draw"] < 0)).sum()) for j, k in enumerate(A.GN) if ((E["mk"] == a) & (E["g"] == j)).any()})


def load(path):
    D = pickle.load(open(path, "rb")); D["F"]["ma"] = np.stack([D["F"].pop(f"ma{w}") for w in KM]); return D


def pick(D, mk, u, draw=-1):
    """묶음 하나의 신호 표. 산 날 차례."""
    E = D["E"]; g = E["g"]; q = (E["mk"] == mk) & (E["draw"] == draw) & {0: np.isin(g, (0, 1, 2, 3, 4, 6)), 1: np.isin(g, (0, 2)), 2: np.isin(g, (1, 3)), 3: g == 4, 4: g == 5}[u]; i = np.flatnonzero(q); i = i[np.argsort(E["ent"][i], kind="stable")]; return {k: v[i] for k, v in E.items()}


class Desk:
    """묶음 하나를 여러 조합으로 돌리는 자리."""
    def __init__(s, D, mk, E, seeds):
        s.D, s.E, s.I = D, E, D["I"][mk]; s.nd = len(s.I["day"]); F, off = D["F"], D["off"]; s.ut, s.ti = np.unique(E["tid"], return_inverse=True); P = np.zeros((len(s.ut), s.nd), np.float32); V = np.zeros_like(P); g = np.arange(s.nd)
        for a, t in enumerate(s.ut):
            c = F["cix"][off[t]:off[t + 1]]; j = np.searchsorted(c, g, side="right") - 1; b = j >= 0; j = np.maximum(j, 0) + off[t]; P[a] = np.where(b, F["C"][j], 0); V[a] = np.where(b, F["cdv"][j], 0)
        s.P, s.V = P, V; s.v0 = F["cdv"][E["i0"]]; s.ent = E["ent"].astype(np.int64); s.first = np.searchsorted(s.ent, np.arange(s.nd + 1)); r = np.random.default_rng(7); s.orders = np.stack([np.lexsort((r.random(len(s.ent)), s.ent)) for _ in range(seeds)]).astype(np.int64); y = s.I["day"] // 10000; s.ys = (y - y[0]).astype(np.int64); s.ny = int(s.ys[-1]) + 1; s.y0 = int(y[0]); s.ok = np.stack([np.ones(len(s.ent), bool), E["up"], np.ones(len(s.ent), bool)])

    def unit(s, km): return s.E["buy"] * (1 + km * s.E["cb"])

    def grid(s, rules, ex, rg, sz, idl, base, km=1.):
        m = len(s.ent); HV, FV = np.zeros((len(rules), m), np.float32), np.zeros((len(rules), m), np.float32); HD, FD = np.zeros((len(rules), m), np.int32), np.zeros((len(rules), m), np.int32); W = np.zeros((4, len(rules), m), np.float32)
        for a, R in enumerate(rules):
            (HV[a], HD[a], FV[a], FD[a], _, _), wd = run(s.D, s.E, R, km)
            for z in range(4): W[z, a] = weight(s.E, wd, z)
        return grid(s.nd, s.ys, s.ny, s.first, s.orders, s.ent, s.ti.astype(np.int64), len(s.ut), s.E["up"], s.ok, W, HV, HD, FV, FD, np.array(ex), np.array(rg), np.array(sz), np.array(idl), base, s.unit(km), s.E["drag"], s.P, s.V, s.v0, s.I["ov"], s.I["oc"], X.IXC * km)

    def one(s, R, rg, z, idl, km=1.):
        """한 조합의 날마다 자산과 해마다 누적값(순서마다)."""
        (hv, hd, fv, fd, _, _), wd = run(s.D, s.E, R, km); w = weight(s.E, wd, z); hv, hd, fv, fd = hv.copy(), hd.copy(), fv.copy(), fd.copy()
        if rg == 2: (a, b, c, d, _, _), wr = run(s.D, s.E, rule(2, 1, 20), km); q = ~s.E["up"]; hv[q], hd[q], fv[q], fd[q], w[q] = a[q], b[q], c[q], d[q], weight(s.E, wr, z)[q]
        S = len(s.orders); eq, yr = np.zeros((S, s.nd)), np.zeros((S, s.ny, 10)); u = np.ones(s.nd)
        for a in range(S): account(s.nd, s.ys, s.first, s.orders[a], s.ent, s.ti.astype(np.int64), len(s.ut), s.ok[rg], w.astype(np.float32), hv, hd, fv, fd, s.unit(km), s.E["drag"], s.P, s.V, s.v0, s.I["ov"] if idl else u, s.I["oc"] if idl else u, X.IXC * km if idl else 0., eq[a], yr[a])
        return eq, yr


# ══ 시험 ══
def toy(rows, **k):
    a = np.array(rows, float); n = len(a); F = {"O": a[:, 0], "H": a[:, 1], "L": a[:, 2], "C": a[:, 3], "tv": np.ones(n, bool), "dn": np.zeros(n, bool), "ma": np.full((3, n), np.inf), "cs": np.zeros(n), "cdv": np.zeros(n), "cix": np.arange(n, dtype=np.int32)}; F.update(k); return F


def selftest():
    bad = 0

    def ok(n, a, b, t=1e-9):
        nonlocal bad; c = np.allclose(a, b, atol=t); bad += not c; print("통과" if c else "실패", n, "" if c else (a, b))
    N = (100, 101, 99, 100); lo = lambda c: (c + 1, c + 2, c - 1, c)

    def tr(rows, sk=0, ln=-1., take=0, hold=5, wait=3, trk=3., **k): F = toy(rows, **k); a = trade(F["O"], F["H"], F["L"], F["C"], F["tv"], F["dn"], F["ma"][0], 0, len(rows), 100., 2., .01, .5, sk, ln, wait, take, 1.5, 3., trk, hold); return tuple(float(v) for v in a)
    ok("끝까지 보유", tr([N] * 9), (0, -1, 100, 5, 0)); ok("종가로 깨면 다음 시가", tr([N, lo(94), (93, 95, 92, 94)] + [N] * 7, 1, 95.), (0, -1, 93, 2, 1)); ok("장중만 닿으면 보유", tr([N, (100, 101, 90, 96)] + [N] * 7, 1, 95.), (0, -1, 100, 5, 0))
    ok("반 익절 뒤 나머지 2차 익절", tr([N, (100, 104, 99, 103), (105, 107, 104, 106)] + [N] * 7, 2, 90., 1), (51.5, 1, 53, 2, 2)); ok("반 익절 뒤 본전 아래 마감 → 다음 시가", tr([N, (100, 104, 99, 103), (102, 103, 98, 99), (98, 99, 97, 98)] + [N] * 7, 0, -1., 2, 8), (51.5, 1, 49, 3, 3))
    ok("반 익절 전에는 본전 규칙이 없음", tr([N, lo(97), lo(96)] + [N] * 7, 0, -1., 2), (0, -1, 100, 5, 0)); ok("추적: 최고 종가 110에서 6 넘게 내리면", tr([N, lo(110), lo(105), lo(103.9), (102, 103, 101, 102)] + [N] * 7, 0, -1., 3, 9), (0, -1, 102, 4, 4)); ok("추적: 딱 6이면 보유", tr([N, lo(110), lo(104)] + [lo(105)] * 8, 0, -1., 3, 5), (0, -1, 105, 5, 0))
    ok("반 익절 뒤 추적: 반 팔기 전에는 안 걸림", tr([(100, 101, 99, 100), lo(93), lo(92)] + [lo(95)] * 8, 0, -1., 5, 5), (0, -1, 95, 5, 0)); ok("추세 붕괴", tr([lo(98), lo(102), lo(98), (97, 98, 96, 97)] + [N] * 7, 0, -1., 4, 8, ma=np.full((3, 11), 100.)), (0, -1, 97, 3, 5))
    tv = np.ones(11, bool); tv[2:4] = False; ok("팔기로 한 날 거래정지 → 재개된 날 시가", tr([N, lo(94), lo(80), lo(80), (70, 71, 69, 70)] + [N] * 6, 1, 95., 0, 7, tv=tv), (0, -1, 70, 4, 1)); dn = np.zeros(9, bool); dn[5] = True; ok("마지막 날 하한가 → 다음 시가", tr([N] * 6 + [(88, 89, 87, 88)] + [N] * 2, dn=dn), (0, -1, 88, 6, 0)); ok("자료가 먼저 끝나면 아직 보유", tr([N] * 4)[3:], (-1, 9))
    # 앞 연구 도구와 겹치는 매도법은 같은 값
    r = np.random.default_rng(4); m, M = 600, 70; c = 100 * np.exp(np.cumsum(r.normal(0, .03, (m, M)), 1)); o = c * np.exp(r.normal(0, .01, c.shape)); W = {"o": o, "h": np.maximum(o, c) * 1.01, "l": np.minimum(o, c) * .99, "c": c, "tv": r.random(c.shape) > .03, "tk": np.full(m, .01), "dn": r.random(c.shape) < .01, "vr": np.ones_like(c)}; W["tv"][:, 0] = True; b = o[:, 0]; at = b * .03; ma = np.cumsum(c, 1) / np.arange(1, M + 1)
    F = toy(np.zeros((1, 4))); F.update(O=o.ravel(), H=W["h"].ravel(), L=W["l"].ravel(), C=c.ravel(), tv=W["tv"].ravel(), dn=W["dn"].ravel(), ma=np.stack([ma.ravel()] * 3), cs=np.zeros(m * M), cdv=np.zeros(m * M), cix=np.tile(np.arange(M, dtype=np.int32), m)); E = {"i0": np.arange(m) * M, "n1": (np.arange(m) + 1) * M, "buy": b, "cb": np.zeros(m), "atr": at, "tk": W["tk"], "gap": np.full(m, .1), "drag": np.zeros(m), "l20": b * .95, "zn": np.full(m, np.nan), "g": np.zeros(m, int), "grade": np.ones(m, int)}; D = {"F": F}
    def cmp(nm, R, got, day): (hv, hd, fv, fd, _, _), _ = run(D, E, R); q = day >= 0; ok(f"앞 연구와 같음 · {nm}", np.r_[(hv + fv)[q], fd[q]], np.r_[(got / b)[q], day[q]], 1e-4)
    a = L.simstop(W, b - 1.5 * at, b - 1.6 * at, 20, b + 1.5 * at, b + 3 * at); cmp("지금 규칙", rule(2, 1, 20), a[0], a[1]); a = L.simclose(W, np.full(m, -1.), 60); cmp("손절 없음", rule(0, 0, 60), a[0], a[1]); ln, _ = line(E, 4); a = L.simclose(W, ln, 60); cmp("지지선 종가", rule(4, 0, 60), a[0], a[1]); a = L.simclose(W, line(E, 6)[0], 60, 3); cmp("지지선 3일", rule(6, 0, 60), a[0], a[1]); a = L.simtrend(W, ma, 60); cmp("추세 붕괴", rule(0, 4, 60), a[0], a[1])
    cdv = np.zeros(M); cdv[3:] = 2.; (h_, _, f_, _, _, _), _ = run({"F": {**F, "cdv": np.tile(cdv, m)}}, E, rule(0, 0, 60)); (_, _, g_, k_, _, _), _ = run(D, E, rule(0, 0, 60)); q = k_ >= 3; ok("배당락 몫이 더해짐", (f_ - g_)[q], (2 / b)[q], 1e-4)
    # 계좌 장부
    nd = 40; day = np.arange(nd); ys = (day >= 20).astype(np.int64); P = np.full((2, nd), 10., np.float32); P[0, 5:] = 12; V = np.zeros_like(P); z = lambda *v: np.array(v, np.float32); i_ = lambda *v: np.array(v, np.int64); ent = i_(2, 2, 6); fst = np.searchsorted(ent, np.arange(nd + 1)); eq = np.zeros(nd); yr = np.zeros((2, 10)); one = np.ones(nd); U = np.ones(3, bool)
    acc = lambda w, hv, hd, fv, fd, ov=one, oc=one, ki=0., ok_=U, drag=np.zeros(3): (account(nd, ys, fst, i_(0, 1, 2), ent, i_(0, 1, 0), 2, ok_, w, hv, hd, fv, fd, np.full(3, 10.), drag, P, V, np.zeros(3), ov, oc, ki, eq, yr), eq.copy(), yr.copy())[1:]
    q, y = acc(z(.5, .5, .5), z(0, 0, 0), i_(-1, -1, -1).astype(np.int32), z(1.2, .9, 1.), i_(8, 9, 12).astype(np.int32)); ok("장부: 산 뒤 오른 날", q[5], .5 * 1.2 + .5); ok("장부: 둘 다 판 뒤", q[10], .6 + .45); ok("장부: 들고 있는 종목은 다시 안 삼", y[1, 2], 2); ok("장부: 승·번 합·잃은 합", y[1, 3:6], (1, .2, .1), 1e-6)
    q, y = acc(z(.5, .8, .5), z(.6, 0, 0), i_(5, -1, -1).astype(np.int32), z(.5, .9, 1.), i_(8, 9, 12).astype(np.int32)); ok("장부: 반 팔고 나머지 평가", q[5], .5 * .6 + .5 * .5 * 1.2 + .5); ok("장부: 돈이 절반 넘게 있으면 있는 만큼", q[10], .55 + .45)
    ov = np.exp(r.normal(0, .01, nd)); oc = np.exp(r.normal(0, .01, nd)); ov[0] = 1; q, y = acc(z(0, 0, 0), z(0, 0, 0), i_(-1, -1, -1).astype(np.int32), z(0, 0, 0), i_(-1, -1, -1).astype(np.int32), ov, oc, .001); ok("노는 돈만 있으면 지수와 같음", q, np.cumprod(ov * oc) * .999); dr = np.array([.0, .252, 0]); q, _ = acc(z(0, 1, 0), z(0, 0, 0), i_(-1, -1, -1).astype(np.int32), z(0, 0, 0), i_(-1, -1, -1).astype(np.int32), drag=dr); ok("사라진 종목 몫이 날마다 빠짐", q[12], np.exp(-.001 * 10), 1e-6)
    ok("같은 금액·확신도·손절 폭", [weight({"g": np.array([0, 5]), "grade": np.array([4, 1])}, np.array([.05, .02]), a) for a in range(4)], [[.1, .05], [.2, .1], [.15, .0375], [.2, .075]]); print("실패", bad); return bad


if __name__ == "__main__":
    ap = argparse.ArgumentParser(); [ap.add_argument(x, action="store_true") for x in ("--selftest", "--build")]; ap.add_argument("--tab", nargs="+"); ap.add_argument("--vols"); ap.add_argument("--divs"); ap.add_argument("--out", default="/tmp/ms"); a = ap.parse_args(); os.makedirs(a.out, exist_ok=True)
    if a.selftest: sys.exit(1 if selftest() else 0)
    if a.build: build(a.tab, pickle.load(open(a.vols, "rb")), pickle.load(open(a.divs, "rb")), a.out)
