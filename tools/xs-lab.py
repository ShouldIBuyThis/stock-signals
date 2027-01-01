#!/usr/bin/env python3
"""손절 방식 · 52주 저점 보유 · 매도 전략 연구(읽기 전용). 기준: docs/2027-01-01-exit-low52-prereg.md

신호는 tools/ix-lib.py feat()가 읽은 사이트 값 그대로, 비용·상하한가도 ix-lib 그대로다. 변동폭·호가는 tools/po-lab.py를 쓴다.
사용: 거래량  python tools/xs-lab.py --vol --tab a/tab.pkl b/tab.pkl --out DIR
      뽑기    python tools/xs-lab.py --build --tab a/tab.pkl b/tab.pkl --vols DIR/vol.pkl --out DIR
      시험    python tools/xs-lab.py --selftest
"""
import argparse
import importlib.util
import math
import multiprocessing as mp
import os
import pickle
import sys
import time

import numpy as np
import pandas as pd

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
_s = importlib.util.spec_from_file_location("pol", os.path.join(ROOT, "tools/po-lab.py")); P = importlib.util.module_from_spec(_s); sys.modules["pol"] = P; _s.loader.exec_module(P); X = P.X

GRP = ["미국 많이", "미국 덜", "한국 많이", "한국 덜", "일반 ETF", "레버리지", "작은 주식"]
PER = {"앞": (20080101, 20161231), "가운데": (20170101, 20211231), "뒤": (20220101, 20261231)}
RULE = ["S0", "S1", "S2", "S3", "S4", "S5", "S6", "S7", "S8", "S9"]; HS = (20, 60); HL = (5, 10, 20, 60, 120, 252)
GAP = {"주식": .1, "일반": .5, "레버리지": .25}; BKT = (.05, .10, .20)                # 52주 저점 위 0~5 · 5~10 · 10~20 · 20% 초과
IDX = {"US": "SPY", "KR": "069500.KS"}; RISK, CAPS = 50., (1000., 500.)             # 만 원


# ══ 손절선 ══
def zone(h, l, v, c, n=40, k=1.3):
    """매물대(추정) — 하루 거래량을 저가~고가에 고르게 나눠 쌓은 값. 평균의 k배 이상이 이어진 구간 가운데 아래 끝이 종가보다 낮은 가장 가까운 것의 아래 끝. 없으면 빈칸."""
    a, b = l.min(), h.max()
    if not (b > a > 0) or not v.sum() > 0: return np.nan
    e = np.linspace(a, b, n + 1); lo, hi = e[:-1], e[1:]; w = np.maximum(h - l, (b - a) / n * 1e-3)[:, None]
    f = (np.clip(np.minimum(hi, (l[:, None] + w)) - np.maximum(lo, l[:, None]), 0, None) / w * v[:, None]).sum(0); m = f >= k * f.mean(); s = np.flatnonzero(m & ~np.r_[False, m[:-1]]); g = lo[s]; g = g[g < c * (1 - 1e-9)]
    return float(g.max()) if len(g) else np.nan


def levels(z, i, V):
    """신호일 종가까지의 값만으로 (변동폭, 20·60·120일 저점, 스윙 저점, 매물대 아래 끝)."""
    H, L, C = (z[k].astype(float) for k in "HLC"); atr = P.levels(z)[1][i]; s = pd.Series(L); lo = [s.rolling(w).min().to_numpy()[i] for w in (20, 60, 120)]
    f = np.zeros(len(L), bool); m = L[2:-2]; f[2:-2] = (m < L[1:-3]) & (m < L[:-4]) & (m < L[3:-1]) & (m < L[4:]); sw, zn = np.full(len(i), np.nan), np.full(len(i), np.nan)
    for a, q in enumerate(i):
        j = np.flatnonzero(f[max(0, q - 119):q - 1]) + max(0, q - 119); j = j[L[j] < C[q]]             # 두 봉 뒤 확정 → q-2까지
        if len(j): sw[a] = L[j[-1]]
        if V is not None and q >= 119: zn[a] = zone(H[q - 119:q + 1], L[q - 119:q + 1], V[q - 119:q + 1], C[q])
    return atr, lo[0], lo[1], lo[2], sw, zn


# ══ 파는 법 ══ (행 = 신호, 열 = 산 날부터의 거래일. 값은 표의 가격 그대로)
def simstop(W, trig, stop, hold, t1=None, t2=None, half=None):
    """장중 감지 손절. (받은 값, 판 날, 방법 0 끝 1 손절 2 늦은 손절 3 미체결 뒤 정리, 못 판 날 수). 익절을 주면 반씩 판다."""
    o, h, l, c, tv, tk, dn = (W[k] for k in ("o", "h", "l", "c", "tv", "tk", "dn")); n = len(o); left, got = np.ones(n), np.zeros(n); day, how, miss, on = np.full(n, -1), np.zeros(n, int), np.zeros(n, int), np.full(n, -1); live = np.ones(n, bool); dump = np.zeros(n, bool)

    def out(m, px, d, k):
        nonlocal got, left, live
        got = np.where(m, got + left * px, got); day[m] = d; how[m] = k; left = np.where(m, 0, left); live = live & ~m
    for d in range(hold + 2):
        if not live.any(): break
        T = live & tv[:, d]; m = T & dump; out(m, o[:, d], d, 3); T &= ~m
        if d > hold: m = live & tv[:, d]; out(m, o[:, d], d, 0); continue                                # 하한가로 못 판 것은 다음 날 시가
        w = T & (on >= 0); a = w & (o[:, d] >= stop); out(a, o[:, d], d, 1); b = w & ~a & (h[:, d] >= stop + tk * .999); out(b, stop, d, 2); x = w & ~a & ~b; miss[x] += 1; dump |= x & (d - on >= 3)
        f = T & (on < 0); g = f & (o[:, d] <= trig); a = g & (o[:, d] >= stop); out(a, o[:, d], d, 1); r = g & ~a; on[r] = d; b = r & (h[:, d] >= stop + tk * .999); out(b, stop, d, 2); miss[r & ~b] += 1
        f &= ~g; s = f & (l[:, d] <= trig); out(s, stop, d, 1); f &= ~s
        if t1 is not None:
            u = f & (left == 1) & (h[:, d] >= t1 + tk * .999); got = np.where(u, got + .5 * np.maximum(t1, o[:, d]), got)
            if half is not None: half[0][u] = d; half[1][u] = .5 * np.maximum(t1, o[:, d])[u]
            left = np.where(u, .5, left); u = f & (left == .5) & (h[:, d] >= t2 + tk * .999); out(u, np.maximum(t2, o[:, d]), d, 4)
        if d == hold: m = live & tv[:, d] & ~dn[:, d] & ~dump; out(m, c[:, d], d, 0)
    return got, day, how, miss


def simclose(W, lv, hold, wait=0):
    """종가가 선 아래면 다음 날 시가. wait>0이면 그 뒤 wait거래일 안에 종가가 선 위로 돌아오면 계속 든다."""
    o, c, tv, dn = (W[k] for k in ("o", "c", "tv", "dn")); n = len(o); got, day, how = np.zeros(n), np.full(n, -1), np.zeros(n, int); live = np.ones(n, bool); be = np.full(n, -1); go = np.zeros(n, bool)
    for d in range(hold + 2):
        T = live & tv[:, d]; m = T & go; got[m] = o[m, d]; day[m] = d; how[m] = 1; live &= ~m; T &= ~m
        if d > hold: m = T; got[m] = o[m, d]; day[m] = d; live &= ~m; continue
        if d == hold: m = T & ~dn[:, d]; got[m] = c[m, d]; day[m] = d; live &= ~m; continue
        u = T & (c[:, d] < lv); be = np.where(T & ~u, -1, be); be = np.where(u & (be < 0), d, be); go = live & (be >= 0) & (d - be >= wait)
    return got, day, how


def simtrend(W, ma, hold, grace=None):
    """종가가 60일선 위로 간 뒤 다시 아래면 다음 날 시가. grace를 주면 그날까지 선 위로 못 가도 판다."""
    o, c, tv, dn = (W[k] for k in ("o", "c", "tv", "dn")); n = len(o); got, day = np.zeros(n), np.full(n, -1); live = np.ones(n, bool); up, go = np.zeros(n, bool), np.zeros(n, bool)
    for d in range(hold + 2):
        T = live & tv[:, d]; m = T & go; got[m] = o[m, d]; day[m] = d; live &= ~m; T &= ~m
        if d > hold: m = T; got[m] = o[m, d]; day[m] = d; live &= ~m; continue
        if d == hold: m = T & ~dn[:, d]; got[m] = c[m, d]; day[m] = d; live &= ~m; continue
        a = c[:, d] > ma[:, d]; go = np.where(T, ~a & (up | (grace is not None and d >= grace)), go) & live; up |= T & a
    return got, day


# ══ 종목 하나 ══
G = {}


def one(t):
    z = G["S"][t]; n = len(z["day"])
    if n < 300: return None
    f = X.Tab.feat(G["tab"][z["_t"]], z, G["bulb"][z["_t"]], {}); tier, gold = f["tier1"], f["gold1"] > 0; top = np.where(gold, 4, np.clip(tier, 0, 3)).astype(int); el = f["el"]; A, B = X.newon(top > 0) & el, X.newon(top >= 3) & el
    O, H, L, C = (z[k].astype(float) for k in "OHLC"); cb, cs = X.cost(z); cb, cs = np.broadcast_to(cb, n).astype(float), np.broadcast_to(cs, n).astype(float); bad = np.cumsum(z["bad"]); pc = np.r_[np.nan, C[:-1]]; lm = X.limit(z); tk = P.tick(z); day = z["day"]
    with np.errstate(all="ignore"): dn = C <= pc * (1 - lm); can = z["tv"] & (O > 0) & ~(O >= pc * (1 + lm)); vol = pd.Series(np.log(C / pc)).rolling(252, min_periods=200).std().to_numpy()
    lo252 = pd.Series(L).rolling(252).min().to_numpy(); pos = C / lo252 - 1; bk = np.where(np.isnan(pos), -1, np.searchsorted(BKT, np.nan_to_num(pos), side="right")); bk = np.where(pos < 0, 0, bk); bk = np.where(np.isnan(pos), -1, bk)
    ym = day // 100; med = G["med"][z["m"]]; md = np.array([med.get(int(y), np.nan) for y in ym]); kr = z["m"] == "KR"
    if z["kind"] == "주식": g = np.where(~np.isfinite(vol) | ~np.isfinite(md), -1, np.where(vol > md, 2 * kr, np.where(f["size"] >= 2, 2 * kr + 1, 6)))
    else: g = np.full(n, 5 if z["kind"] == "레버리지" else 4)
    ix = G["ix"][z["m"]]; out = {}
    # 대조군: 신호 없이 같은 위치에 있던 날 (그날·종목군·위치별 합과 수)
    q = np.flatnonzero((top == 0) & el & (bk >= 0) & (g >= 0) & (day >= 20080101)); quiet = np.cumsum(top > 0); q = q[(quiet[q] - quiet[np.maximum(q - 5, 0)]) == 0]; ctl = []
    for b, hh in enumerate((20, 252)):
        i = q[q + 1 + hh < n]; i = i[can[i + 1] & ((bad[i + 1 + hh] - bad[i]) == 0)]; r = C[i + 1 + hh] / O[i + 1] * (1 - cs[i + 1 + hh]) / (1 + cb[i + 1]) - 1; ctl.append(np.c_[day[i], g[i], bk[i], np.full(len(i), b), r])
    out["ctl"] = np.concatenate(ctl).astype(np.float64)
    i = np.flatnonzero((A | B) & (g >= 0) & (day >= 20080101)); i = i[(i >= 120) & (i + 22 < n)]; i = i[can[i + 1]]; i = i[(bad[np.minimum(i + 21, n - 1)] - bad[np.maximum(i - 20, 0)]) == 0]
    if not len(i): return t, out
    V = None
    if t in G["vol"]:
        vd, vv = G["vol"][t]; k = np.searchsorted(vd, day); k = np.minimum(k, len(vd) - 1); V = np.where(vd[k] == day, vv[k], 0).astype(float)
    atr, l20, l60, l120, sw, zn = levels(z, i, V); e = i + 1; M = 256; j = np.minimum(e[:, None] + np.arange(M), n - 1); inb = (e[:, None] + np.arange(M)) < n; buy = O[e]; r = np.arange(len(i))
    W = {"o": O[j], "h": H[j], "l": L[j], "c": C[j], "tv": z["tv"][j] & inb, "tk": tk[e], "dn": np.nan_to_num(dn[j].astype(float)).astype(bool)}; net = lambda got, d: got / buy * (1 - cs[np.minimum(e + np.maximum(d, 0), n - 1)]) / (1 + cb[e]) - 1
    full = {hh: (e + hh + 1 < n) & ((bad[np.minimum(e + hh + 1, n - 1)] - bad[i]) == 0) for hh in set(HS) | set(HL)}; D = {"day": day[i], "g": g[i], "A": A[i], "B": B[i], "grade": top[i], "bk": bk[i], "pos": pos[i], "earn": np.full(len(i), z["earn"]), "atr": atr / buy, "e": e, "nozone": np.isnan(zn), "noswing": np.isnan(sw)}
    gp = GAP[z["kind"]]
    lv = {"S1": l20, "S2": l60, "S3": l120, "S4": np.where(np.isnan(sw), l20, sw), "S5": np.where(np.isnan(zn), l20, zn)}; tr0 = buy - 1.5 * atr

    def put(name, got, d, how, miss, width, hh):
        ok = full[hh] & (d >= 0) & np.isfinite(atr) & (atr > 0); D[f"r|{name}|{hh}"] = np.where(ok, net(got, d), np.nan).astype(np.float32); D[f"w|{name}|{hh}"] = width.astype(np.float32); D[f"h|{name}|{hh}"] = how.astype(np.int8); D[f"m|{name}|{hh}"] = miss.astype(np.int8); D[f"x|{name}|{hh}"] = d.astype(np.int16)
    for hh in HS:
        def stopr(name, trig):
            trig = np.where(np.isfinite(trig) & (trig < buy), trig, tr0); st = np.maximum(trig - gp * atr, 1e-6); a = simstop(W, trig, st, hh); put(name, *a, (buy - st) / buy, hh); return trig, st
        T0 = stopr("S0", tr0); stopr("S6", buy - 3 * atr); stopr("S6a", buy - 2.5 * atr); stopr("S6b", buy - 3.5 * atr); D["s0rep"] = ~(l20 - .5 * atr < buy)
        for k, v in lv.items():
            for s, u in (("", .5), ("a", .25), ("b", 1.)): stopr(k + s, v - u * atr)
        for k, wt in (("S7", 0), ("S8", 3)):
            for s, u in (("", .5), ("a", .25), ("b", 1.)):
                x = l20 - u * atr; x = np.where(x < buy, x, tr0); got, d, how = simclose(W, x, hh, wt); put(k + s, got, d, how, np.zeros(len(i), int), (buy - x) / buy, hh)
        got, d, how = simclose(W, np.full(len(i), -1.), hh); put("S9", got, d, how, np.zeros(len(i), int), np.minimum((3 + gp) * atr / buy, 1), hh)
        if hh == 20:
            for k in ("S0", "S1", "S3", "S5", "S6"):                       # 참고: 지금의 1·2차 익절을 붙인 값
                trig = {"S0": tr0, "S6": buy - 3 * atr}.get(k, None); trig = lv[k] - .5 * atr if trig is None else trig; trig = np.where(np.isfinite(trig) & (trig < buy), trig, tr0); st = np.maximum(trig - gp * atr, 1e-6); put(k + "t", *simstop(W, trig, st, hh, buy + 1.5 * atr, buy + 3 * atr), (buy - st) / buy, hh)
    # 손절 뒤 20거래일 안에 산 값을 되찾았나(한도 20거래일 기준)
    for k in RULE[:9]:
        d, how = D[f"x|{k}|20"].astype(int), D[f"h|{k}|20"]; s = (how >= 1) & (how <= 3) & (d >= 0) & (e + d + 20 < n); bb = np.full(len(i), -1, np.int8)
        for a in np.flatnonzero(s): bb[a] = (H[e[a] + d[a] + 1:e[a] + d[a] + 21] >= buy[a]).any()
        D[f"b|{k}"] = bb
    # 오래 들고 가기
    a0 = np.searchsorted(ix["day"], day[e]); okx = (a0 < len(ix["day"])) & (ix["day"][np.minimum(a0, len(ix["day"]) - 1)] == day[e]); D["lowok"] = bk[i] >= 0
    for hh in HL:
        got, d, _ = simclose(W, np.full(len(i), -1.), hh); ok = full[hh] & (d >= 0); D[f"H|{hh}"] = np.where(ok, net(got, d), np.nan).astype(np.float32); xd = day[np.minimum(e + np.maximum(d, 0), n - 1)]; b0 = np.searchsorted(ix["day"], xd, side="right") - 1; D[f"I|{hh}"] = np.where(ok & okx, ix["C"][b0] / ix["O"][np.minimum(a0, len(ix["O"]) - 1)] * (1 - X.IXC) / (1 + X.IXC) - 1, np.nan).astype(np.float32)
        if hh in X.HOLD: fw = X.forward(z)[1][i, X.HOLD.index(hh)]; a = np.isfinite(fw) & ok; out.setdefault("same", []).append((hh, int(a.sum()), int((np.abs(fw[a] - D[f"H|{hh}"][a]) < 1e-5).sum())))
        cm = np.where(np.arange(M) <= hh, W["l"], np.inf); D[f"D|{hh}"] = np.where(ok, cm.min(1) / buy - 1, np.nan).astype(np.float32)
    ok = full[252]; x = l20 * np.nan; x = lo252[i] - .5 * atr; got, d, how = simclose(W, np.where(np.isfinite(x), x, -1.), 252); D["T|252"], D["Tx"] = np.where(ok & (d >= 0), net(got, d), np.nan).astype(np.float32), d.astype(np.int16)
    m60 = pd.Series(C).rolling(60).mean().to_numpy()[j]; got, d = simtrend(W, m60, 252); D["F|252"], D["Fx"] = np.where(ok & (d >= 0), net(got, d), np.nan).astype(np.float32), d.astype(np.int16); got, d = simtrend(W, m60, 252, 20); D["Q|252"], D["Qx"] = np.where(ok & (d >= 0), net(got, d), np.nan).astype(np.float32), d.astype(np.int16)
    t20 = np.ceil(buy * 1.2 / tk[e] - 1e-6) * tk[e]; hit = (W["h"] >= (t20 + tk[e] * .999)[:, None]) & W["tv"] & (np.arange(M) <= 252); hd = np.where(hit.any(1), hit.argmax(1), -1); pxh = np.where(hd >= 0, np.maximum(t20, W["o"][r, np.maximum(hd, 0)]), 0); hR = (D["H|252"] + 1); hP = pxh / buy * (1 - cs[np.minimum(e + np.maximum(hd, 0), n - 1)]) / (1 + cb[e]); D["P|252"] = np.where(ok, np.where(hd >= 0, .5 * hP + .5 * hR, hR) - 1, np.nan).astype(np.float32); D["Ph"] = hd.astype(np.int16)
    # 한 계좌 비교용: 자료가 끝나 못 판 것도 남긴다(판 날 -1)
    last = np.minimum(e + 253, n - 1); D["aok"] = ((bad[last] - bad[i]) == 0) & np.isfinite(atr) & (atr > 0); D["buy"], D["cb"], D["eday"] = buy, cb[e], day[e]; T9 = np.where(np.isfinite(atr), tr0, 1e-6); S9 = np.maximum(T9 - gp * np.nan_to_num(atr), 1e-6)

    def acct(name, got, d, hf=None):
        v = net(got, d) + 1; D[f"av|{name}"] = np.where(d >= 0, v, np.nan).astype(np.float32); D[f"ad|{name}"] = d.astype(np.int16)
        if hf is not None: D[f"hd|{name}"] = hf[0].astype(np.int16); D[f"hv|{name}"] = (hf[1] / buy * (1 - cs[np.minimum(e + np.maximum(hf[0], 0), n - 1)]) / (1 + cb[e])).astype(np.float32)
    got, d, _ = simclose(W, np.full(len(i), -1.), 252); acct("장기 보유", got, d); got, d, *_ = simstop(W, T9, S9, 20); acct("손절", got, d); hf = (np.full(len(i), -1), np.zeros(len(i))); got, d, *_ = simstop(W, T9, S9, 20, buy + 1.5 * np.nan_to_num(atr), buy + 3 * np.nan_to_num(atr), hf); acct("분할 익절", got, d, hf)
    got, d = simtrend(W, m60, 252, 20); acct("추세 추종", got, d); got, d, _ = simclose(W, np.full(len(i), -1.), 20); acct("현금 대기", got, d)
    spent = np.full(len(i), 1 / 3); units = (1 / 3) / (1 + cb[e]) / buy                           # 나눠 사기(−10%·−20%)
    for dr in (.1, .2):
        p = np.floor(buy * (1 - dr) / tk[e] + 1e-6) * tk[e]; hh = (W["l"] <= (p - tk[e] * .999)[:, None]) & W["tv"] & (np.arange(M) < 252); k = np.where(hh.any(1), hh.argmax(1), -1); px = np.where(k >= 0, np.minimum(p, W["o"][r, np.maximum(k, 0)]), 1); px = np.where(k == 0, p, px); units = units + np.where(k >= 0, (1 / 3) / (1 + cb[np.minimum(e + np.maximum(k, 0), n - 1)]) / px, 0); spent = spent + np.where(k >= 0, 1 / 3, 0)
    D["M|252"] = np.where(ok, units * (D["H|252"] + 1) * buy * (1 + cb[e]) + 1 - spent - 1, np.nan).astype(np.float32); D["Ms"] = spent.astype(np.float32)
    und = (W["c"] < buy[:, None]) & W["tv"] & (np.arange(M) <= 252); fu = np.where(und.any(1), und.argmax(1), -1); bkd = np.full(len(i), -1, np.int16)
    for a in np.flatnonzero(ok & (fu >= 0)):
        w = np.flatnonzero(W["c"][a, fu[a]:253] >= buy[a]); bkd[a] = w[0] if len(w) else 999
    D["dip"], D["rec"] = np.where(ok, fu, -2).astype(np.int16), bkd; D["net252ok"] = ok
    out["ev"] = D; return t, out


def month_med(S):
    """시장마다 {달: 직전 달 마지막 거래일의 252일 변동성 가운데값}(주식만)."""
    R = {"US": {}, "KR": {}}
    for z in S.values():
        if z["kind"] != "주식" or len(z["day"]) < 260: continue
        C = z["C"].astype(float); v = pd.Series(np.log(C / np.r_[np.nan, C[:-1]])).rolling(252, min_periods=200).std().to_numpy(); y = z["day"] // 100; last = np.r_[y[1:] != y[:-1], False] & z["liq"] & np.isfinite(v)
        for a, b in zip(y[last], v[last]): R[z["m"]].setdefault(int(a), []).append(b)
    nx = lambda y: y + 1 if y % 100 < 12 else y + 89
    return {m: {nx(y): float(np.median(v)) for y, v in r.items() if len(v) >= 30} for m, r in R.items()}


def load(tabs):
    """표 여러 개 → 종목마다 하나(거래 가능한 날이 많은 쪽). 관심종목 표시는 어느 표에서든 관심이면 관심."""
    S, tab, bulb, ix = {}, [], [], {}
    for a, p in enumerate(tabs):
        T = pickle.load(open(p, "rb")); s = X.Tab.__new__(X.Tab); s.ix, s.top = T["index"], {}; tab.append(s); bulb.append({d: v[1] for d, v in T["qt"].items()})
        for m, k in IDX.items():
            if k in T["index"] and (m not in ix or len(T["index"][k]["day"]) > len(ix[m]["day"])): ix[m] = T["index"][k]
        for t, z in T["S"].items():
            z["_t"] = a
            if t not in S or int(z["liq"].sum()) > int(S[t]["liq"].sum()): S[t] = z
    return S, tab, bulb, ix


def build(tabs, vols, out, jobs=4):
    sm = {}; S, tab, bulb, ix = load(tabs); G.update(S=S, tab=tab, bulb=bulb, ix=ix, med=month_med(S), vol=vols); print("종목", len(S), "거래량 있음", sum(t in vols for t in S), {m: (int(v["day"][0]), int(v["day"][-1])) for m, v in ix.items()}, flush=True); names = sorted(S); R, K = [], []; t0 = time.time()
    with mp.get_context("fork").Pool(jobs) as p:
        for c, a in enumerate(p.imap_unordered(one, names, chunksize=8)):
            if a is None: continue
            K.append(a[1]["ctl"])
            for hh, u, v in a[1].get("same", []): q = sm.setdefault(hh, [0, 0]); q[0] += u; q[1] += v
            if "ev" in a[1]: a[1]["ev"]["t"] = a[0]; R.append(a[1]["ev"])
            if c % 500 == 0: print(" ", c, round(time.time() - t0), "초", flush=True)
    R.sort(key=lambda d: d["t"]); nm = [d.pop("t") for d in R]; E = {k: np.concatenate([d[k] for d in R]) for k in R[0]}; E["tid"] = np.concatenate([np.full(len(d["day"]), a, np.int32) for a, d in enumerate(R)]); E["names"] = nm
    C = pd.DataFrame(np.concatenate(K), columns=["day", "g", "bk", "h", "r"]).groupby(["day", "g", "bk", "h"]).r.agg(["sum", "count"]).reset_index(); pickle.dump({"E": E, "ctl": C}, open(os.path.join(out, "xs.pkl"), "wb"), protocol=4)
    print("앞 연구의 보유 수익과 같은 비율", {k: f"{v[1]}/{v[0]} = {v[1] / max(1, v[0]):.4f}" for k, v in sorted(sm.items())}); print("신호", len(E["day"]), "종목", len(nm), {GRP[a]: int((E["g"] == a).sum()) for a in range(7)}, round(time.time() - t0), "초")


def volumes(tabs, out):
    """일별 거래량만 새로 받는다(야후 · 분할 반영). 50종목씩, 실패한 묶음은 한 번만 더."""
    import yfinance as yf
    S, *_ = load(tabs); names = sorted(S); R, todo = {}, [names[a:a + 50] for a in range(0, len(names), 50)]; t0 = time.time()
    for turn in (1, 2):
        back = []
        for b in todo:
            try: d = yf.download(b, start="2006-12-01", auto_adjust=False, progress=False, threads=8, group_by="ticker")
            except Exception as e: print("묶음 실패", type(e).__name__, str(e)[:80]); back.append(b); continue
            for t in b:
                try: v = (d[t] if len(b) > 1 else d)["Volume"].dropna()
                except Exception: v = []
                if len(v) > 100: R[t] = (np.array([int(x.strftime("%Y%m%d")) for x in v.index], np.int32), v.to_numpy(np.float64))
            time.sleep(.5)
        miss = [t for t in names if t not in R]; todo = [miss[a:a + 50] for a in range(0, len(miss), 50)]; print(f"{turn}차: 받음 {len(R)}/{len(names)} · {time.time() - t0:.0f}초", flush=True)
        if not miss: break
    pickle.dump(R, open(os.path.join(out, "vol.pkl"), "wb"), protocol=4); print("못 받음", len(miss), miss[:20])


# ══ 시험 ══
def mk(rows, tk=.01):
    a = np.array(rows, float)[None]; n = a.shape[1]; return {"o": a[:, :, 0], "h": a[:, :, 1], "l": a[:, :, 2], "c": a[:, :, 3], "tv": np.ones((1, n), bool), "tk": np.array([tk]), "dn": np.zeros((1, n), bool)}


def selftest():
    bad = 0

    def ok(n, a, b):
        nonlocal bad; c = np.allclose(a, b, atol=1e-9); bad += not c; print("통과" if c else "실패", n, "" if c else (a, b))
    F = [(100, 101, 99, 100)] * 8; v = lambda *a: np.array(a, float); s = lambda r, hold=3, **k: simstop(mk(r), v(95), v(94), hold, **k)
    a = s(F); ok("끝까지 보유 → 마지막 종가", (a[0][0], a[1][0], a[2][0]), (100, 3, 0))
    a = s([(100, 101, 94.5, 96)] + F); ok("산 날 장중 감지 → 손절 지정가", (a[0][0], a[1][0], a[2][0]), (94, 0, 1))
    a = s([F[0], (94.5, 96, 94, 95)] + F); ok("감지가 아래·지정가 위에서 시작 → 시가", (a[0][0], a[1][0], a[2][0]), (94.5, 1, 1))
    a = s([F[0], (90, 95, 89, 92)] + F); ok("지정가 아래 시작 뒤 그날 회복 → 지정가(늦음)", (a[0][0], a[1][0], a[2][0], a[3][0]), (94, 1, 2, 0))
    a = s([F[0], (90, 92, 88, 91), (91, 93, 90, 92), (95, 96, 94, 95)] + F); ok("이틀 못 팔고 셋째 날 시가", (a[0][0], a[1][0], a[2][0], a[3][0]), (95, 3, 1, 2))
    a = s([F[0], (90, 92, 88, 91), (91, 93, 90, 92), (91, 93, 90, 92), (91, 93, 90, 92), (80, 85, 79, 84)] + F, 6); ok("사흘 넘게 못 팔면 다음 시가에 정리", (a[0][0], a[1][0], a[2][0], a[3][0]), (80, 5, 3, 4))
    a = simstop(mk([F[0], (100, 104, 94, 100)] + F), v(95), v(94), 3, v(103), v(106)); ok("같은 날 손절·익절 겹침 → 손절", (a[0][0], a[2][0]), (94, 1))
    a = simstop(mk([F[0], (100, 104, 99, 103), (105, 107, 104, 106)] + F), v(95), v(94), 3, v(103), v(106)); ok("반 익절 뒤 2차 익절", (a[0][0], a[2][0]), (.5 * 103 + .5 * 106, 4))
    g, d, h = simclose(mk([F[0], (100, 101, 90, 94), (93, 95, 92, 94)] + F), v(95), 5); ok("종가 이탈 → 다음 날 시가", (g[0], d[0], h[0]), (93, 2, 1))
    g, d, h = simclose(mk([F[0], (100, 101, 90, 96)] + F), v(95), 3); ok("장중만 이탈하고 종가 회복 → 계속 보유", (g[0], d[0], h[0]), (100, 3, 0))
    g, d, h = simclose(mk([F[0], (100, 101, 90, 94), (94, 97, 93, 96)] + F), v(95), 5, 3); ok("사흘 안에 선 위 회복 → 계속 보유", (g[0], d[0], h[0]), (100, 5, 0))
    g, d, h = simclose(mk([F[0]] + [(94, 95, 93, 94)] * 4 + [(92, 93, 91, 92)] + F), v(95), 8, 3); ok("사흘 안에 회복 못 함 → 다음 날 시가", (g[0], d[0], h[0]), (92, 5, 1))
    g, d = simtrend(mk([(100, 101, 99, 98), (98, 103, 98, 102), (102, 103, 97, 98), (97, 98, 96, 97)] + F), np.full((1, 12), 100.), 6); ok("60일선 위로 갔다가 아래 → 다음 날 시가", (g[0], d[0]), (97, 3))
    g, d = simtrend(mk([(98, 99, 97, 98)] * 8), np.full((1, 8), 100.), 6, 2); ok("정한 날까지 선 위로 못 가면 정리", (g[0], d[0]), (98, 3))
    w = mk(F); w["dn"][0, 3] = True; w["o"][0, 4] = 88; a = simstop(w, v(50), v(49), 3); ok("하한가로 끝나면 다음 날 시가", (a[0][0], a[1][0]), (88, 4))
    h, l = np.r_[np.full(60, 101.), np.full(60, 121.)], np.r_[np.full(60, 99.), np.full(60, 119.)]; vv = np.ones(120); ok("매물대: 종가 120이면 위쪽 무리의 아래 끝 근처", zone(h, l, vv, 120.5) > 117, True); ok("매물대: 종가 110이면 아래쪽 무리", abs(zone(h, l, vv, 110.) - 99) < .6, True)
    # 미래 자료: 신호일 뒤를 바꿔도 손절선이 같다
    r = np.random.default_rng(1); n = 700; C = 100 * np.exp(np.cumsum(r.normal(0, .02, n))); z = {"t": "X", "m": "US", "kind": "주식", "day": np.arange(n) + 20150101, "O": C * 1.001, "H": C * 1.02, "L": C * .98, "C": C, "mult": np.ones(n)}; V = r.integers(1e5, 1e6, n).astype(float); i = np.arange(130, 640, 7); a = levels(z, i, V); same = True
    for q in (200, 340, 557):
        y = {k: (v.copy() if isinstance(v, np.ndarray) else v) for k, v in z.items()}; V2 = V.copy()
        for k in "OHLC": y[k][q + 1:] *= r.uniform(.3, 3)
        V2[q + 1:] *= 7; b = levels(y, np.array([q]), V2); j = np.flatnonzero(i == q)
        b0 = levels(z, np.array([q]), V); same &= all(np.allclose(u, w, equal_nan=True) for u, w in zip(b, b0)); del j
    ok("신호일 뒤 값을 바꿔도 손절선이 같음", same, True); ok("변동폭·저점은 모두 계산됨", np.isfinite(np.array(a[:4])).all(), True); sw, zo = [], []
    for q in i:                                          # 스윙 저점·매물대를 다른 방식(하루씩·칸씩)으로 다시 계산
        L, H, c = z["L"], z["H"], z["C"][q]; g = [L[k] for k in range(q - 119, q - 1) if L[k] < min(L[k - 2], L[k - 1], L[k + 1], L[k + 2]) and L[k] < c]; sw.append(g[-1] if g else np.nan)
        lo, hi = L[q - 119:q + 1].min(), H[q - 119:q + 1].max(); st = (hi - lo) / 40; f = [0.] * 40
        for k in range(q - 119, q + 1):
            for b in range(40): f[b] += V[k] * max(0, min(H[k], lo + st * (b + 1)) - max(L[k], lo + st * b)) / (H[k] - L[k])
        m = [x >= 1.3 * sum(f) / 40 for x in f]; e = [lo + st * b for b in range(40) if m[b] and (b == 0 or not m[b - 1]) and lo + st * b < c * (1 - 1e-9)]; zo.append(max(e) if e else np.nan)
    ok("스윙 저점 = 따로 계산한 값", np.nan_to_num(a[4], nan=-1), np.nan_to_num(sw, nan=-1)); ok("매물대 = 따로 계산한 값", np.nan_to_num(a[5], nan=-1), np.nan_to_num(zo, nan=-1)); w = mk([(100, 101, 99, 102), (100, 101, 99, 98), (97, 98, 96, 97), (95, 96, 94, 95)] + F); w["tv"][0, 2] = False; g, d = simtrend(w, np.full((1, 12), 100.), 6); ok("팔려던 날 거래가 없으면 그다음 날 시가", (g[0], d[0]), (95, 3)); print("실패", bad); return bad


if __name__ == "__main__":
    ap = argparse.ArgumentParser(); [ap.add_argument(x, action="store_true") for x in ("--selftest", "--vol", "--build")]; ap.add_argument("--tab", nargs="+"); ap.add_argument("--vols"); ap.add_argument("--out", default="/tmp/xs"); a = ap.parse_args(); os.makedirs(a.out, exist_ok=True)
    if a.selftest: sys.exit(1 if selftest() else 0)
    if a.vol: volumes(a.tab, a.out)
    if a.build: build(a.tab, pickle.load(open(a.vols, "rb")) if a.vols else {}, a.out)
