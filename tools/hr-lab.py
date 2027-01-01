#!/usr/bin/env python3
"""보유 전략 연구 ① 표본 만들기(읽기 전용). 기준: docs/2027-01-01-hold-prereg.md

시장마다 달의 마지막 거래일에 '본전까지 N% 남은 사람'을 두고, 언제 본전이 왔는지와 대응 방법마다 계좌가 어떻게 됐는지를 적는다.
신호는 사이트 값 그대로(ix-lib feat), 비용·호가·상하한가는 앞 연구 그대로다.
사용: 뽑기  python tools/hr-lab.py --build --tab a/tab.pkl b/tab.pkl --vols vol.pkl --divs div.pkl --out DIR
      시험  python tools/hr-lab.py --selftest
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
_s = importlib.util.spec_from_file_location("sxl", os.path.join(ROOT, "tools/sx-lab.py")); SX = importlib.util.module_from_spec(_s); sys.modules["sxl"] = SX; _s.loader.exec_module(SX); L, X = SX.L, SX.X

U = (.05, .10, .15, .20, .25, .35, .50, .75, 1.00)          # 본전까지 필요한 상승률
HZ = (21, 63, 126, 252, 756, 1260)                          # 회복을 세는 기간(거래일)
HS = (21, 63, 126, 252)                                     # 대응 방법을 재는 기간
US = (.10, .20, .35, .50); UO = (1, 3, 5)                   # 계좌 본전 · 매물(거래량) 지표를 재는 상승률(U의 번호)
CASH = .5                                                   # 가진 주식 1에 쓸 수 있는 현금
WAYS = ("그대로 보유", "지지선 추가매수", "저항선 분할매도", "반등 부분손절", "반등 매도 뒤 재매수", "추가매수 + 반등 매도", "절반 축소", "추세 붕괴 매도", "전량 정리", "정리 뒤 지수")
FAC = ("매수 신호 5일", "황금신호 5일", "상승 캔들", "오늘의 신호", "20일선 위", "60일선 위", "200일선 위", "RSI 30 이하", "RSI 70 이상", "MACD 위", "볼린저 하단 아래", "52주 저점 5% 안")
CLS = ("미국 주식", "한국 주식", "일반 ETF", "레버리지")
TAX = {"US": .15, "KR": .154}


# ══ 회복 ══
def firstday(hi, tv, thr):
    """고가가 thr 이상인 첫날(1부터). 없으면 0. 거래가 없던 날은 세지 않는다."""
    m = (hi >= thr[:, None]) & tv; return np.where(m.any(1), m.argmax(1) + 1, 0)


# ══ 대응 방법 ══ (행 = 표본, 열 = 결정 다음 날부터의 거래일)
def account(W, C0, way, lv, ixp=None):
    """날마다 (주식 수, 현금, 그날까지 낸 비용)을 돌려준다. 주식 1주에서 시작하고 현금은 CASH × C0."""
    o, h, l, c, tv, tk, cb, cs, dv, od = (W[k] for k in ("o", "h", "l", "c", "tv", "tk", "cb", "cs", "dv", "od")); n, M = o.shape
    sh, cash, fee, add, own = np.ones(n), CASH * C0, np.zeros(n), np.zeros(n), np.ones(n); Q, K, F = np.zeros((n, M)), np.zeros((n, M)), np.zeros((n, M))
    low1, low2, hi20, hi60, hi120, atr, brk = (lv[k] for k in ("low1", "low2", "hi20", "hi60", "hi120", "atr", "brk"))
    buys, sells = [], []                                    # [지정가, 쓸 돈, 끝났나] · [지정가, 팔 주식, 끝났나]
    if way in ("지지선 추가매수", "추가매수 + 반등 매도"): buys = [[low1, CASH / 2 * C0, np.zeros(n, bool)], [low2, CASH / 2 * C0, np.zeros(n, bool)]]
    if way == "저항선 분할매도": sells = [[hi60, 1 / 3, np.zeros(n, bool)], [hi120, 1 / 3, np.zeros(n, bool)]]
    if way in ("반등 부분손절", "반등 매도 뒤 재매수"): sells = [[hi20, .5, np.zeros(n, bool)]]
    go = np.full(n, {"절반 축소": .5, "전량 정리": 1., "정리 뒤 지수": 1.}.get(way, 0.)); sold, money, bought = np.full(n, -1), np.zeros(n), np.full(n, -1); ixs = np.zeros(n); done = np.zeros(n, bool)
    for d in range(M):
        cash += sh * dv[:, d]                               # 배당락 전날까지 들고 있던 몫
        m = (go > 0) & tv[:, d] & ~od[:, d]                 # 시가에 파는 주문(하한가로 시작하면 다음 날)
        if m.any():
            q = np.where(m, np.minimum(go, sh), 0); g = q * o[:, d]; cash += g * (1 - cs[:, d]); fee += g * cs[:, d]; sh -= q; go = np.where(m, 0, go)
            if way == "정리 뒤 지수": b = g * (1 - cs[:, d]); ixs += np.where(m, b / (ixp["o"][:, d] * (1 + X.IXC)), 0); cash -= np.where(m, b, 0); fee += np.where(m, b * X.IXC / (1 + X.IXC), 0)
        for lim, q0, fin in sells:
            m = ~fin & tv[:, d] & (h[:, d] >= lim + tk * .999)
            if m.any(): px = np.maximum(lim, o[:, d]); g = np.where(m, q0 * px, 0); cash += g * (1 - cs[:, d]); fee += g * cs[:, d]; sh -= np.where(m, q0, 0); fin |= m; sold = np.where(m, d, sold); money = np.where(m, money + g * (1 - cs[:, d]), money)
        for lim, amt, fin in buys:
            m = ~fin & tv[:, d] & (l[:, d] <= lim - tk * .999) & (lim > 0)
            if m.any(): px = np.minimum(lim, o[:, d]); q = np.where(m, amt / (px * (1 + cb[:, d])), 0); cash -= np.where(m, amt, 0); fee += q * px * cb[:, d]; sh += q; add += q; fin |= m; bought = np.where(m, d, bought)
        if way == "반등 매도 뒤 재매수":
            m = (sold >= 0) & (sold < d) & ~done & tv[:, d] & (l[:, d] <= low1 - tk * .999)
            if m.any(): px = np.minimum(low1, o[:, d]); q = np.where(m, money / (px * (1 + cb[:, d])), 0); cash -= np.where(m, money, 0); fee += q * px * cb[:, d]; sh += q; done |= m
        if way == "추가매수 + 반등 매도":
            m = (add > 0) & (bought < d) & tv[:, d] & (h[:, d] >= hi20 + tk * .999)
            if m.any(): px = np.maximum(hi20, o[:, d]); g = np.where(m, add * px, 0); cash += g * (1 - cs[:, d]); fee += g * cs[:, d]; sh -= np.where(m, add, 0); add = np.where(m, 0, add)
        if way == "추세 붕괴 매도": go = np.where(tv[:, d] & (c[:, d] < brk[:, d]) & (sh > 0), sh, go)
        Q[:, d], F[:, d] = sh, fee; K[:, d] = cash + (ixs * ixp["c"][:, d] * (1 - X.IXC) if way == "정리 뒤 지수" else 0)
    return Q, K, F


def levels(z, i, V, w=(20, 60, 120)):
    """결정일 종가까지의 값만으로 정한 가격선."""
    H, Lo, C = (z[k].astype(float) for k in "HLC"); R = lambda a, k, f: getattr(pd.Series(a).rolling(k), f)().to_numpy()[i]
    atr, *_, zn = L.levels(z, i, V); a, b = R(Lo, w[1], "min"), R(Lo, w[2], "min"); b = np.where(np.isfinite(zn), np.minimum(b, zn), b); b = np.where(a - b < .5 * atr, a - 1.5 * atr, b); p, q = R(H, w[1], "max"), R(H, w[2], "max"); q = np.where(q - p < .5 * atr, p + 1.5 * atr, q)
    return {"low1": a, "low2": b, "hi20": R(H, w[0], "max"), "hi60": p, "hi120": q, "atr": atr}


# ══ 지표 ══
def factors(z, f):
    C, H, Lo = (z[k].astype(float) for k in "CHL"); s = pd.Series(C); d = s.diff(); up, dn = d.clip(lower=0).ewm(alpha=1 / 14, adjust=False).mean(), (-d).clip(lower=0).ewm(alpha=1 / 14, adjust=False).mean(); rsi = (100 - 100 / (1 + up / dn.replace(0, np.nan))).fillna(100).to_numpy()
    mac = s.ewm(span=12, adjust=False).mean() - s.ewm(span=26, adjust=False).mean(); sg = mac.ewm(span=9, adjust=False).mean(); ma = {k: s.rolling(k).mean().to_numpy() for k in (20, 60, 200)}; bl = ma[20] - 2 * s.rolling(20).std().to_numpy(); lo = pd.Series(Lo).rolling(252).min().to_numpy()
    with np.errstate(invalid="ignore"): return np.stack([f["tier5"] > 0, f["gold5"] > 0, f["K"], f["T"], C > ma[20], C > ma[60], C > ma[200], rsi <= 30, rsi >= 70, (mac > sg).to_numpy(), C < bl, C <= lo * 1.05], 1)


def overhead(z, i, V, T):
    """최근 252일 거래량 가운데 지금 가격과 본전 사이에서 거래된 몫."""
    if V is None: return np.full((len(i), T.shape[1]), np.nan)
    p = ((z["H"] + z["L"] + z["C"]) / 3).astype(float); o = np.full((len(i), T.shape[1]), np.nan)
    for a, q in enumerate(i): w = slice(q - 251, q + 1); s = V[w].sum(); m = p[w] > float(z["C"][q]); o[a] = [V[w][m & (p[w] <= t)].sum() / s if s > 0 else np.nan for t in T[a]]
    return o


# ══ 종목 하나 ══
G = {}


def one(t):
    z = G["S"][t]; day = z["day"]; n = len(day); ix = G["ix"][z["m"]]; xd = ix["day"]
    if n < 275: return None
    me = G["me"][z["m"]]; i = np.searchsorted(day, me); i = i[(i < n)]; i = i[np.isin(day[i], me)]; i = np.unique(i); bad = np.cumsum(z["bad"]); C = z["C"].astype(float)
    i = i[(i >= 251) & (day[i] >= 20080101)]; i = i[z["liq"][i] & z["tv"][i] & (bad[i] - bad[np.maximum(i - 20, 0)] == 0) & (i + 1 < n)]
    if not len(i): return None
    O, H, Lo = (z[k].astype(float) for k in "OHL"); tk = L.P.tick(z); pc = np.r_[np.nan, C[:-1]]; lm = X.limit(z); cb, cs = (np.broadcast_to(v, n).astype(float) for v in X.cost(z)); f = X.Tab.feat(G["tab"][z["_t"]], z, G["bulb"][z["_t"]], {}); C0 = C[i]; m = len(i); dead = xd[max(0, len(xd) - 11)] > day[-1]
    V = None
    if t in G["vol"]: vd, vv = G["vol"][t]; k = np.minimum(np.searchsorted(vd, day), len(vd) - 1); V = np.where(vd[k] == day, vv[k], 0).astype(float)
    with np.errstate(all="ignore"): vol = pd.Series(np.log(C / pc)).rolling(252, min_periods=200).std().to_numpy()[i]
    size = f["size"][i] if z["kind"] == "주식" else np.zeros(m); D = {"day": day[i], "cls": np.full(m, 3 if z["kind"] == "레버리지" else 2 if z["kind"] != "주식" else int(z["m"] == "KR")), "mk": np.full(m, int(z["m"] == "KR")), "vol": vol, "size": size, "dead": np.full(m, dead)}
    D["fac"] = factors(z, f)[i]; D["ok200"] = i >= 199; D["r63"] = C0 / C[i - 63] - 1; D["lvl"] = f["lvl"][i]
    # 회복 — 기간을 다 채웠나 · 그사이 오류 구간이 있나
    full = np.stack([(i + q < n) | dead for q in HZ], 1); cln = np.stack([bad[np.minimum(i + q, n - 1)] == bad[i] for q in HZ], 1); D["full"], D["clean"] = full, cln
    lb = np.searchsorted(np.flatnonzero(z["bad"]), i, side="right"); bi = np.r_[-1, np.flatnonzero(z["bad"])][lb]; top = np.array([H[max(q - 755, b + 1):q + 1].max() for q, b in zip(i, bi)]); T = C0[:, None] * (1 + np.array(U)); D["real"] = T <= top[:, None]
    M = HZ[-1]; j = i[:, None] + 1 + np.arange(M); inb = j < n; j = np.minimum(j, n - 1); hi, lo, tv = np.where(inb, H[j], -np.inf), np.where(inb, Lo[j], np.inf), z["tv"][j] & inb; D["rec"] = np.stack([firstday(hi, tv, T[:, a] + tk[i] * .999) for a in range(len(U))], 1).astype(np.int16)
    mn = np.minimum.accumulate(np.where(tv, lo, np.inf)[:, :252], 1) / C0[:, None] - 1; r = np.arange(m); D["mae"] = np.stack([mn[r, np.where((q > 0) & (q <= 252), q, 252) - 1] for q in D["rec"].T], 1).astype(np.float32); D["ovh"] = overhead(z, i, V, T[:, list(UO)]).astype(np.float32)
    l60, h60 = (getattr(pd.Series(a).rolling(60), g)().to_numpy()[i] for a, g in ((Lo, "min"), (H, "max"))); D["sup"] = firstday(-lo, tv, -l60 + tk[i] * .999).astype(np.int16); D["res"] = firstday(hi, tv, h60 + tk[i] * .999).astype(np.int16)
    # 대응 방법 — 252거래일 한 번 돌리고 기간마다 읽는다
    M = HS[-1]; j = j[:, :M]; inb = inb[:, :M]; dv = np.zeros(n); dd = G["div"].get(t, (np.zeros(0, int), np.zeros(0))); q = np.searchsorted(day, dd[0]); k = (q > 0) & (q < n); k[k] &= day[q[k]] == dd[0][k]; np.add.at(dv, q[k], dd[1][k] * C[q[k] - 1] * (1 - TAX[z["m"]]))
    with np.errstate(all="ignore"): od = np.nan_to_num((O <= pc * (1 - lm)).astype(float)).astype(bool)
    W = {"o": O[j], "h": H[j], "l": Lo[j], "c": C[j], "tv": tv[:, :M], "tk": tk[i], "cb": cb[j], "cs": cs[j], "dv": np.where(inb, dv[j], 0), "od": od[j]}
    b = np.minimum(np.searchsorted(xd, day[j], side="right") - 1, len(xd) - 1); same = xd[b] == day[j]; IX = {"o": np.where(same, ix["O"][b], ix["C"][b]), "c": ix["C"][b]}
    D["sok"] = np.stack([(i + q < n) & (bad[np.minimum(i + q, n - 1)] == bad[i]) for q in HS], 1); hq = np.array(HS) - 1; cl = pd.Series(C); D["o1"] = O[j[:, 0]] / C0; D["c1"] = np.stack([cb[j[:, 0]], cs[j[:, 0]]], 1); D["cend"] = (C[j[:, hq]] / C0[:, None]).astype(np.float64); D["csend"] = cs[j[:, hq]]; D["d0"] = W["dv"][:, 0] / C0; D["dsum"] = (np.cumsum(W["dv"], 1)[:, hq] / C0[:, None])
    for v, w in (("", (20, 60, 120)), ("|이웃", (40, 90, 180))):
        lv = levels(z, i, V, w); bk = cl.rolling(w[1]).min().shift(1).to_numpy(); lv["brk"] = np.where(inb, bk[j], -1); D["sok" + v] = D["sok"] & np.isfinite(lv["atr"])[:, None] & np.isfinite(lv["low2"])[:, None] & np.isfinite(lv["hi120"])[:, None]
        for w_ in WAYS:
            if v and w_ in ("그대로 보유", "절반 축소", "전량 정리", "정리 뒤 지수"): continue
            Q, K, F = account(W, C0, w_, lv, IX); eq = (Q * W["c"] * (1 - W["cs"]) + K) / C0[:, None]; D[f"r|{w_}{v}"] = (eq[:, hq] / (1 + CASH) - 1).astype(np.float32); D[f"q|{w_}{v}"] = (np.cumsum(Q, 1)[:, hq] / np.array(HS)).astype(np.float32); D[f"f|{w_}{v}"] = (F[:, hq] / C0[:, None]).astype(np.float32); D[f"s|{w_}{v}"] = Q[:, hq].astype(np.float32)
            if v: continue
            D[f"m|{w_}"] = (np.minimum.accumulate(eq, 1)[:, hq] / (1 + CASH) - 1).astype(np.float32); e = np.maximum.accumulate(eq, 1)[:, hq]; D[f"b|{w_}"] = np.stack([e >= 1 + u + CASH - 1e-9 for u in US], 2)
    return t, z["sector"] or "", z["watch"] is not None, D


def build(tabs, vols, divs, out, jobs=4):
    S, tab, bulb, ix = L.load(tabs); me = {m: v["day"][np.r_[np.diff(v["day"] // 100) != 0, False]].astype(int) for m, v in ix.items()}; G.update(S=S, tab=tab, bulb=bulb, ix=ix, vol=vols, div=divs, me=me); t0 = time.time(); R = []; names = sorted(S)
    print("종목", len(S), "· 거래량", sum(t in vols for t in S), "· 배당", sum(len(divs.get(t, ((),))[0]) > 0 for t in S), "· 달", {m: len(v) for m, v in me.items()}, flush=True)
    with mp.get_context("fork").Pool(jobs) as p:
        for c, a in enumerate(p.imap_unordered(one, names, chunksize=8)):
            if a is not None: R.append(a)
            if c % 500 == 0: print(" ", c, round(time.time() - t0), "초", flush=True)
    R.sort(key=lambda v: v[0]); E = {k: np.concatenate([d[3][k] for d in R]) for k in R[0][3]}; E["tid"] = np.concatenate([np.full(len(d[3]["day"]), a, np.int32) for a, d in enumerate(R)]); E["names"], E["sector"], E["watch"] = [d[0] for d in R], [d[1] for d in R], [d[2] for d in R]
    # 지수의 달 지표
    E["ix"] = {}
    for m, v in ix.items():
        c = pd.Series(v["C"].astype(float)); sd = np.log(c).diff().rolling(20).std(); k = np.searchsorted(v["day"], me[m]); E["ix"][m] = {"day": me[m], "up": (c > c.rolling(200).mean()).to_numpy()[k], "wild": (sd > sd.rolling(252).median()).to_numpy()[k], "ok": (k >= 272)}
    # 지금 관심종목의 변동성(가장 마지막 날)
    now = {}
    for t in names:
        z = S[t]
        if z["watch"] is None or len(z["day"]) < 200: continue
        c = z["C"].astype(float); now[t] = (int(z["day"][-1]), float(pd.Series(np.log(c[1:] / c[:-1])).rolling(252, min_periods=120).std().iloc[-1]), z["kind"], z["m"])
    E["now"] = now; pickle.dump(E, open(os.path.join(out, "hr.pkl"), "wb"), protocol=4); print("표본", len(E["day"]), "종목", len(R), {CLS[a]: int((E["cls"] == a).sum()) for a in range(4)}, "· 기록이 끊긴 종목 표본", int(E["dead"].sum()), "·", round(time.time() - t0), "초")


# ══ 시험 ══
def mk(rows, C0=100., **k):
    a = np.array(rows, float)[None]; n = a.shape[1]; W = {"o": a[:, :, 0], "h": a[:, :, 1], "l": a[:, :, 2], "c": a[:, :, 3], "tv": np.ones((1, n), bool), "tk": np.array([.01]), "cb": np.full((1, n), .001), "cs": np.full((1, n), .002), "dv": np.zeros((1, n)), "od": np.zeros((1, n), bool)}; W.update(k); return W


def selftest():
    bad = 0

    def ok(n, a, b, t=1e-9):
        nonlocal bad; c = np.allclose(np.asarray(a, float), np.asarray(b, float), atol=t); bad += not c; print("통과" if c else "실패", n, "" if c else (a, b))
    v = lambda *a: np.array(a, float); F = [(100, 101, 99, 100)] * 4; lv = {"low1": v(90), "low2": v(80), "hi20": v(110), "hi60": v(120), "hi120": v(130), "atr": v(2), "brk": np.full((1, 8), 85.)}; C0 = v(100)
    hi = np.array([[101, 110.005, 110.01, 120.]]); tv = np.ones((1, 4), bool); ok("한 호가 모자라면 회복 아님", firstday(hi, tv, v(110.01 - 1e-9)), [3]); tv[0, 2] = False; ok("거래정지일은 회복 아님", firstday(hi, tv, v(110.01 - 1e-9)), [4]); ok("끝까지 못 닿음", firstday(hi, tv, v(130)), [0])
    run = lambda w, rows, l=lv, **k: account(mk(rows, **k), C0, w, l, {"o": np.full((1, len(rows)), 50.), "c": np.full((1, len(rows)), 55.)}); last = lambda a: (a[0][0, -1], a[1][0, -1], a[2][0, -1])
    ok("그대로 보유", last(run("그대로 보유", F)), (1, 50, 0)); ok("지지선에 닿기만 하면 못 산다", last(run("지지선 추가매수", F + [(95, 96, 90, 95)])), (1, 50, 0))
    q = 25 / (90 * 1.001); ok("한 호가 더 내려오면 산다", last(run("지지선 추가매수", F + [(95, 96, 89.99, 95)])), (1 + q, 25, q * 90 * .001)); q2 = 25 / (70 * 1.001); ok("갭 하락이면 시가에 둘 다", last(run("지지선 추가매수", F + [(70, 72, 69, 71)])), (1 + 2 * q2, 0, 2 * q2 * 70 * .001))
    ok("반등 부분손절", last(run("반등 부분손절", F + [(108, 110.01, 107, 109)])), (.5, 50 + 55 * .998, 55 * .002)); ok("갭 상승이면 시가에", last(run("반등 부분손절", F + [(115, 116, 114, 115)])), (.5, 50 + 57.5 * .998, 57.5 * .002))
    a = run("반등 매도 뒤 재매수", F + [(108, 111, 107, 109), (95, 96, 89, 92)]); ok("판 돈으로 다시 산다", last(a), (.5 + 55 * .998 / (90 * 1.001), 50, 55 * .002 + 55 * .998 / 1.001 * .001)); ok("같은 날에는 다시 사지 않는다", last(run("반등 매도 뒤 재매수", F + [(108, 111, 89, 109)]))[:1], (.5,))
    a = run("추가매수 + 반등 매도", F + [(95, 96, 89, 95), (105, 111, 104, 110)]); ok("더 산 주식만 판다", last(a), (1, 25 + q * 110 * .998, q * .09 + q * 110 * .002)); ok("저항선 두 곳", last(run("저항선 분할매도", F + [(119, 131, 118, 130)])), (1 / 3, 50 + (40 + 130 / 3) * .998, (40 + 130 / 3) * .002))
    ok("절반 축소", last(run("절반 축소", F)), (.5, 50 + 50 * .998, .1)); od = np.zeros((1, 4), bool); od[0, 0] = True; rows = [(70, 70, 70, 70), (60, 61, 59, 60)] + F[:2]; ok("하한가 시작이면 다음 날", last(run("전량 정리", rows, od=od)), (0, 50 + 60 * .998, .12)); tv = np.ones((1, 4), bool); tv[0, 0] = False; ok("거래정지면 다음 날", last(run("전량 정리", rows, tv=tv)), (0, 50 + 60 * .998, .12))
    ok("추세 붕괴 → 다음 날 시가", last(run("추세 붕괴 매도", F + [(86, 87, 83, 84), (82, 83, 81, 82)])), (0, 50 + 82 * .998, 82 * .002)); dv = np.zeros((1, 4)); dv[0, 2] = 1.; ok("배당은 들고 있던 주식만큼", last(run("절반 축소", F, dv=dv))[1:2], (50 + 50 * .998 + .5,)); g = 100 * .998 / (50 * (1 + X.IXC)); ok("지수로 갈아타기", last(run("정리 뒤 지수", F))[:2], (0, 50 + g * 55 * (1 - X.IXC)))
    # 장부: 현금 + 주식 = 처음 + 가격 손익 - 비용 (무작위 자료)
    r = np.random.default_rng(5); n, M = 300, 120; c = 100 * np.exp(np.cumsum(r.normal(0, .03, (n, M)), 1)); o = c * np.exp(r.normal(0, .01, c.shape)); W = {"o": o, "h": np.maximum(o, c) * 1.01, "l": np.minimum(o, c) * .99, "c": c, "tv": r.random(c.shape) > .03, "tk": np.full(n, .01), "cb": np.full(c.shape, .001), "cs": np.full(c.shape, .002), "dv": np.zeros(c.shape), "od": r.random(c.shape) < .01}
    W0 = {**W, "cb": W["cb"] * 0, "cs": W["cs"] * 0}; l2 = {"low1": np.full(n, 92.), "low2": np.full(n, 85.), "hi20": np.full(n, 106.), "hi60": np.full(n, 112.), "hi120": np.full(n, 120.), "atr": np.full(n, 3.), "brk": np.full((n, M), 80.)}; c0 = np.full(n, 100.)
    for w in WAYS[:-1]:
        Q, K, _ = account(W0, c0, w, l2); mn = (K >= -1e-9).all() and (Q >= -1e-9).all(); ok(f"장부 음수 없음 {w}", mn, True); Q1, K1, F1 = account(W, c0, w, l2); ok(f"비용 뒤 계좌 ≤ 비용 앞 계좌 {w}", ((Q1 * c + K1) <= (Q * c + K) + 1e-6).mean() > .97, True)
    Q, K, F_ = account(W, c0, "저항선 분할매도", l2); ok("비용 = 판 금액 × 비율", F_[:, -1] / .002 * .998 + 50, K[:, -1], 1e-6)
    a = SX.L  # 미래 자료: 결정일 뒤를 지워도 지표와 가격선이 같다
    day = np.array([int(x.strftime("%Y%m%d")) for x in pd.bdate_range("2010-01-04", periods=900)]); C = 50 * np.exp(np.cumsum(r.normal(0, .02, 900))); z = {"t": "X", "m": "US", "kind": "주식", "day": day, "O": C * 1.001, "H": C * 1.01, "L": C * .99, "C": C, "mult": np.ones(900)}; f = {k: r.random(900) > .5 for k in ("K", "T")}; f.update(tier5=f["K"] * 1, gold5=f["T"] * 1); V = r.integers(1e5, 1e6, 900).astype(float); i = np.arange(300, 600, 7)
    cut = lambda b: {k: (x[:601] if isinstance(x, np.ndarray) else x) for k, x in b.items()}; p, q = levels(z, i, V), levels(cut(z), i, V[:601]); ok("가격선에 미래 없음", np.stack(list(p.values())), np.stack(list(q.values()))); ok("지표에 미래 없음", factors(z, f)[i], factors(cut(z), cut(f))[i]); T = C[i][:, None] * np.array([[1.1, 1.2]]); ok("매물 몫에 미래 없음", overhead(z, i, V, T), overhead(cut(z), i, V[:601], T)); print("실패", bad); return bad


if __name__ == "__main__":
    ap = argparse.ArgumentParser(); ap.add_argument("--selftest", action="store_true"); ap.add_argument("--build", action="store_true"); ap.add_argument("--tab", nargs="+"); ap.add_argument("--vols"); ap.add_argument("--divs"); ap.add_argument("--out", default="/tmp/hr"); a = ap.parse_args(); os.makedirs(a.out, exist_ok=True)
    if a.selftest: sys.exit(1 if selftest() else 0)
    if a.build: build(a.tab, pickle.load(open(a.vols, "rb")), pickle.load(open(a.divs, "rb"))["div"] if a.divs else {}, a.out)
