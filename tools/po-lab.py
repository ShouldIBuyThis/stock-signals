#!/usr/bin/env python3
"""모의주문 2단계 — 다음 거래일 지정가 연구(읽기 전용). 기준: docs/2026-12-31-paper-order-prereg.md

신호 여부는 tools/ix-lib.py feat()가 읽은 사이트 값 그대로다(다시 짜지 않는다). 비용도 ix-lib cost()를 그대로 쓴다.
사용: 뽑기  python tools/po-lab.py --tab a/tab.pkl [b/tab.pkl] --out DIR
      합치기 python tools/po-lab.py --merge a/po.pkl b/po.pkl --out DIR
      보기  python tools/po-lab.py --run a/po.pkl [b/po.pkl] --out DIR
      시험  python tools/po-lab.py --selftest
"""
import argparse
import hashlib
import importlib.util
import json
import os
import pickle
import sys
import time

import numpy as np
import pandas as pd

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
_s = importlib.util.spec_from_file_location("ixl", os.path.join(ROOT, "tools/ix-lib.py")); X = importlib.util.module_from_spec(_s); sys.modules["ixl"] = X; _s.loader.exec_module(X)

W = 25                                              # 산 날부터 담아 두는 거래일
GRADE = {4: "황금", 3: "기회", 2: "정밀", 1: "매수"}
GRP = ["미국 주식", "한국 주식", "1배 ETF", "레버리지"]
POS = ["P1 전일 종가", "P2 직전 저점", "P3 지지선 바로 위", "P4 20일선", "P5 볼린저 하단", "P6 반 걸음 아래", "P7 한 걸음 아래"]
FIX = (0, 5, 6)                                     # 거리가 정해진 자리 — 비교 상대 3을 쓴다
PER = {"고르기": (20170101, 20211231), "되짚기": (20220101, 20261231)}
HOLD = (5, 10, 20); H0 = 1                          # 자리 비교는 10거래일
SCALAR = ["g", "grade", "tid", "watch", "day", "atr", "tick", "sup20", "res20", "res60", "hb", "cb", "cs"]


def tick(z):
    """그날 실제 가격 기준 호가 단위를 표의 가격(분할 조정)으로 바꾼 값."""
    p = z["C"].astype(float) * z["mult"]
    if z["m"] == "KR": t = np.full(len(p), 5.) if z["kind"] != "주식" else X.R.ticks(p, np.full(len(p), z["t"].endswith(".KQ")), z["day"])
    else: t = np.full(len(p), .01)
    return t / z["mult"]


def levels(z):
    """신호일 종가까지의 값만 쓰는 자리 일곱과 변동폭·지지·저항. (n×7 지정가, 빈칸 = 주문하지 않음)"""
    O, H, L, C = (z[k].astype(float) for k in "OHLC"); s = pd.Series; pc = np.r_[np.nan, C[:-1]]
    tr = np.fmax(H - L, np.fmax(np.abs(H - pc), np.abs(L - pc))); atr = s(tr).rolling(14).mean().to_numpy(); ma, sd = s(C).rolling(20).mean().to_numpy(), s(C).rolling(20).std().to_numpy()
    lo5, lo20 = s(L).rolling(5).min().to_numpy(), s(L).rolling(20).min().to_numpy(); hi20, hi60 = s(H).rolling(20).max().to_numpy(), s(H).rolling(60, min_periods=60).max().to_numpy()
    p = np.c_[C, lo5, lo20 + .1 * atr, ma, ma - 2 * sd, C - .5 * atr, C - atr]; t = tick(z)[:, None]
    p = np.floor(p / t + 1e-6) * t; p[:, 0] = C      # 종가는 이미 호가에 맞는 값
    with np.errstate(invalid="ignore"):
        ok = (p <= C[:, None] * (1 + 1e-9)) & (p >= (C - 2 * atr)[:, None]) & (p > 0) & (atr[:, None] > 0); ok[:, 1:] &= p[:, 1:] < C[:, None]
        res20, res60 = np.where(hi20 > C * 1.005, hi20, np.nan), np.where(hi60 > C * 1.005, hi60, np.nan)
    return np.where(ok, p, np.nan), atr, lo20, res20, res60


def build(T):
    S = X.Tab.__new__(X.Tab); S.ix, S.top = T["index"], {}; bulb = {d: v[1] for d, v in T["qt"].items()}; R = {k: [] for k in SCALAR + ["lim", "o", "h", "l", "c", "tv"]}; names = []
    for t, z in T["S"].items():
        n = len(z["day"])
        if n < 90: continue
        f = S.feat(z, bulb, {}); tier, gold, el = f["tier1"], f["gold1"] > 0, f["el"]; top = np.where(gold, 4, np.clip(tier, 0, 3)).astype(int); lim, atr, sup, r20, r60 = levels(z); tk = tick(z); cb, cs = X.cost(z); bad = np.cumsum(z["bad"])
        g = 3 if z["kind"] == "레버리지" else 2 if z["kind"] != "주식" else 0 if z["m"] == "US" else 1; step = 40 if g < 2 else 10; pick = []
        for q in GRADE: i = np.flatnonzero(X.newon(top == q) & el); pick.append(np.c_[i, np.full(len(i), q)])
        i = np.arange(int(hashlib.sha1(t.encode()).hexdigest(), 16) % step, n, step); i = i[z["liq"][i]]; pick.append(np.c_[i, np.zeros(len(i), int)]); a = np.concatenate(pick); i, q = a[:, 0], a[:, 1]
        k = (i >= 60) & (i + W < n) & (z["day"][i] >= PER["고르기"][0]) & np.isfinite(atr[i]); i, q = i[k], q[k]; k = (bad[i + W] - bad[np.maximum(i - 20, 0)]) == 0; i, q = i[k], q[k]
        if not len(i): continue
        names.append(t); j = i[:, None] + 1 + np.arange(W); C0 = z["C"].astype(float)[i]; e = i + 1
        v = {"g": np.full(len(i), g), "grade": q, "tid": np.full(len(i), len(names) - 1), "watch": np.full(len(i), bool(z["watch"])), "day": z["day"][i], "atr": atr[i] / C0, "tick": tk[i] / C0, "sup20": sup[i] / C0, "res20": r20[i] / C0, "res60": r60[i] / C0, "hb": f["hb15"][i], "cb": cb[e], "cs": cs[e], "lim": lim[i] / C0[:, None], "tv": z["tv"][j]}
        v.update({a: (z[b].astype(float)[j] / C0[:, None]).astype(np.float32) for a, b in zip("ohlc", "OHLC")})
        for a in R: R[a].append(v[a])
    if not names: d = [z["day"] for z in T["S"].values() if len(z["day"])]; print("해당 신호 없음 — 종목", len(T["S"]), "기간", (int(min(x[0] for x in d)), int(max(x[-1] for x in d))) if d else None)
    if not names: return {"names": [], **{k: np.zeros(0) for k in R}}
    E = {k: np.concatenate(v) for k, v in R.items()}
    for k in SCALAR: E[k] = E[k].astype(np.int32 if k in ("g", "grade", "tid", "day") else bool if k == "watch" else np.float32)
    E["lim"] = E["lim"].astype(np.float64); E["names"] = names; return E


def merge(L):
    """표 합치기. 같은 종목이 두 표에 있으면 신호가 더 많은 쪽만 쓴다."""
    L = [E for E in L if E["names"]]                 # 신호가 하나도 없는 묶음은 건너뛴다
    n = [np.bincount(E["tid"][E["grade"] > 0], minlength=len(E["names"])) for E in L]; best = {}
    for a, E in enumerate(L):
        for b, t in enumerate(E["names"]):
            if t not in best or n[a][b] > best[t][1]: best[t] = (a, n[a][b])
    names = sorted(best); ix = {t: i for i, t in enumerate(names)}; out = {}; keep = []
    for a, E in enumerate(L): own = np.array([best[t][0] == a for t in E["names"]]); keep.append(own[E["tid"]])
    for k in L[0]:
        if k == "names": continue
        out[k] = np.concatenate([(np.array([ix[t] for t in E["names"]], np.int32)[E["tid"]] if k == "tid" else E[k])[m] for E, m in zip(L, keep)])
    out["names"] = names; return out


def fill(E, lim, idx=None):
    """다음 거래일 하루 지정가. (산 값, 상태) 상태 2 = 체결 · 1 = 닿았지만 불확실 · 0 = 못 삼 · -1 = 주문하지 않음."""
    s = slice(None) if idx is None else idx; o, l, tv, tk = E["o"][s, 0].astype(float), E["l"][s, 0].astype(float), E["tv"][s, 0], E["tick"][s].astype(float)
    if lim.ndim > 1: o, l, tv, tk = (x[:, None] for x in (o, l, tv, tk))
    with np.errstate(invalid="ignore"):
        op = tv & (o > 0) & (o <= lim * (1 + 1e-7)); thru = tv & ~op & (l <= lim - tk * .999); touch = tv & ~op & ~thru & (l <= lim * (1 + 1e-7))
    st = np.where(np.isnan(lim), -1, np.where(op | thru, 2, np.where(touch, 1, 0))); return np.where(op, o, np.where(thru, lim, np.nan)), st


def net(E, px, q, idx=None):
    """산 값에서 HOLD[q]거래일째 종가까지, 비용 뒤 수익."""
    s = slice(None) if idx is None else idx; c = E["c"][s, HOLD[q]].astype(float); a, b = E["cb"][s].astype(float), E["cs"][s].astype(float)
    if px.ndim > 1: c, a, b = c[:, None], a[:, None], b[:, None]
    return c / px * (1 - b) / (1 + a) - 1


def cvar(x, q=.05):
    x = np.sort(x[np.isfinite(x)]); return float(x[:max(1, int(np.ceil(len(x) * q)))].mean()) if len(x) else np.nan


def desc(x, st, day, later):
    """x = 신호마다 체결 수익(못 사면 빈칸)."""
    f = st == 2; y = x[f]; w, l = y[y > 0], y[y <= 0]; m = int((st >= 0).sum())
    return {"주문": m, "안냄": int((st < 0).sum()), "체결": int(f.sum()), "체결률": f.sum() / m if m else np.nan, "불확실": (st == 1).sum() / m if m else np.nan, "날짜": len(np.unique(day[f])), "승률": (y > 0).mean() if len(y) else np.nan, "건당": y.mean() if len(y) else np.nan, "신호당": np.nansum(np.where(f, x, 0)[st >= 0]) / m if m else np.nan,
            "손익비": w.mean() / -l.mean() if len(w) and len(l) and l.mean() < 0 else np.nan, "최악": y.min() if len(y) else np.nan, "나쁜5": cvar(y), "못산뒤": np.nanmean(later[(st == 0) | (st == 1)]) if ((st == 0) | (st == 1)).any() else np.nan}


def expect(E, i, d, pool, seed=7, n=200):
    """비교 상대 1 — 거리(변동폭의 몇 배)를 다른 신호의 것으로 바꿨을 때의 (체결 확률, 신호당 수익) 기대값."""
    r = np.random.default_rng(seed); F, Y = np.zeros(len(i)), np.zeros(len(i))
    for _ in range(n): lm = 1 - r.choice(pool, len(i)) * E["atr"][i]; px, st = fill(E, lm.astype(float), i); y = net(E, px, H0, i); f = st == 2; F += f; Y += np.where(f, y, 0)
    return F / n, Y / n


def base(E, i, d, B):
    """비교 상대 3 — 같은 날 같은 종목군 표본에 같은 거리로 건 지정가의 (체결률, 표본당 수익). 표본 5개 미만인 날은 빈칸."""
    F, Y = np.full(len(i), np.nan), np.full(len(i), np.nan); bd = E["day"][B]; o = np.argsort(bd, kind="stable"); B, bd = B[o], bd[o]; day = E["day"][i]; u, inv = np.unique(day, return_inverse=True)
    for k, x in enumerate(u):
        b = B[np.searchsorted(bd, x):np.searchsorted(bd, x, side="right")]
        if len(b) < 5: continue
        m = np.flatnonzero(inv == k); lm = 1 - np.outer(E["atr"][b].astype(float), d[m]); px, st = fill(E, lm, b); f = st == 2; y = np.where(f, net(E, px, H0, b), 0); F[m], Y[m] = f.mean(0), y.mean(0)
    return F, Y


def boot(f, x, F, Y, day, n=2000, seed=11):
    """날짜 묶음으로 다시 뽑아 (체결 1건당 평균 차이, 한쪽 p)."""
    k = np.isfinite(F); f, x, F, Y, day = f[k], x[k], F[k], Y[k], day[k]
    if not len(day) or not f.sum() or not F.sum(): return np.nan, np.nan
    u, v = np.unique(day, return_inverse=True); A = np.stack([np.bincount(v, z, len(u)) for z in (np.where(f, x, 0), f.astype(float), Y, F)]); g = lambda s: s[0] / np.maximum(s[1], 1e-9) - s[2] / np.maximum(s[3], 1e-9)
    r = np.random.default_rng(seed); w = r.multinomial(len(u), np.full(len(u), 1 / len(u)), n); return float(g(A.sum(1))), float((g(A @ w.T) <= 0).mean())


def holm(p):
    p = np.array(p, float); o = np.argsort(np.where(np.isnan(p), 2, p)); m = int(np.isfinite(p).sum()); q = np.full(len(p), np.nan); c = 0.
    for r, j in enumerate(o[:m]): c = max(c, min(1, (m - r) * p[j])); q[j] = c
    return q


def positions(E, only=None):
    """1번 비교. 신호 × 종목군 × 기간 × 자리 전부."""
    out = []; lim = E["lim"]; op = np.where(E["tv"][:, 0] & (E["o"][:, 0] > 0), E["o"][:, 0].astype(float), np.nan); later = net(E, op, H0); L = lim.copy(); L[E["o"][:, 0] <= 0] = np.nan
    PX, ST = fill(E, L); d = (1 - L) / E["atr"][:, None].astype(float); Z = E["tid"]
    for g in range(4):
        for q in GRADE:
            for per, (a, b) in PER.items():
                m = (E["g"] == g) & (E["day"] >= a) & (E["day"] <= b); s = np.flatnonzero(m & (E["grade"] == q) & np.isfinite(later)); B = np.flatnonzero(m & (E["grade"] == 0) & np.isfinite(later))
                if len(s) < 30: continue
                y0 = later[s]; row = {"종목군": GRP[g], "신호": GRADE[q], "기간": per, "신호수": len(s), "시가": {"승률": float((y0 > 0).mean()), "건당": float(y0.mean()), "나쁜5": cvar(y0), "날짜": len(np.unique(E["day"][s])), "종목": len(np.unique(Z[s]))}, "자리": []}; P = []
                for k in range(7):
                    if only is not None and k not in only: continue
                    st, px = ST[s, k], PX[s, k]; y = net(E, px, H0, s); w = st >= 0; r = {"자리": POS[k], **desc(y, st, E["day"][s], later[s])}; r["시가같은신호"] = float(later[s][w].mean()) if w.any() else np.nan; r["시가나쁜5"] = cvar(later[s][w]); r["다른보유"] = [float(np.nanmean(np.where(st == 2, net(E, px, h, s), np.nan))) if (st == 2).any() else np.nan for h in (0, 2)]
                    i = s[w]
                    if w.sum() >= 30:
                        F, Y = base(E, i, d[i, k], B) if k in FIX else expect(E, i, d[i, k], d[i, k]); r["상대"], r["p"] = boot(st[w] == 2, y[w], F, Y, E["day"][i])
                    else: r["상대"], r["p"] = np.nan, np.nan
                    P.append(r["p"]); row["자리"].append(r)
                for r, h in zip(row["자리"], holm(P)): r["holm"] = float(h)
                out.append(row)
    return out


def verdict(rows):
    """합격선(§9) — 고르기 기간에서 하나를 고르고 되짚기 기간에서 같은 자리만 본다."""
    T = {(r["종목군"], r["신호"], r["기간"]): r for r in rows}; V = []
    def why(x, first):
        w = []
        if x["체결"] < 100 or x["날짜"] < 40: w.append("표본 부족")
        if not x["건당"] > 0: w.append("비용 뒤 손실")
        if not (x["holm"] < .05 if first else x["상대"] > 0): w.append("같은 거리의 다른 가격보다 낫지 않음")
        if not x["신호당"] >= x["시가같은신호"]: w.append("신호당 수익이 시가 매수보다 낮음")
        if not x["나쁜5"] >= x["시가나쁜5"]: w.append("큰 손실이 시가 매수보다 나쁨")
        return w
    for g in GRP:
        for q in GRADE.values():
            a, b = T.get((g, q, "고르기")), T.get((g, q, "되짚기"))
            if not a or not b: V.append({"종목군": g, "신호": q, "결과": "표본 부족", "상세": []}); continue
            D = [(x["자리"], why(x, True), why(y, False), x, y) for x, y in zip(a["자리"], b["자리"])]; ok = [t for t in D if not t[1]]; best = max(ok, key=lambda t: t[3]["신호당"]) if ok else None
            V.append({"종목군": g, "신호": q, "고른 자리": best[0] if best else None, "결과": "통과" if best and not best[2] else ("되짚기 미통과: " + " · ".join(best[2]) if best else "고르기 미통과"), "상세": [{"자리": t[0], "고르기": t[1], "되짚기": t[2]} for t in D]})
    return V


def sell(E, i, px, ex, gap, hold=20):
    """2·3번 비교. 산 신호 하나를 봉 순서대로 판다. (수익, 끝난 방법, 순서 모름, 손절 미체결 일수, 판 날)"""
    a, o, h, l, c, tv, tk = float(E["atr"][i]), *(E[k][i].astype(float) for k in "ohlc"), E["tv"][i], float(E["tick"][i]); s20, r20, r60 = (float(E[k][i]) for k in ("sup20", "res20", "res60"))
    trig = px - 1.5 * a if ex in ("E1", "E2") else s20 - .5 * a
    if trig >= px: trig = px - 1.5 * a               # 지지선이 산 값 위인 경우(갭 하락으로 싸게 산 날)
    t1, t2 = px + 1.5 * a, px + 3 * a
    if ex in ("E2", "E4"):
        t1 = r20 if r20 == r20 and r20 >= px + a else t1; t2 = r60 if r60 == r60 and r60 > t1 else max(t2, t1 + a)
    stop = trig - gap * a; left, got, amb, miss, on = 1., 0., False, 0, -1; gapday = o[0] <= px * (1 + 1e-7)
    for d in range(hold + 1):
        if not tv[d]: continue
        if on >= 0:                                 # 감지가를 지났고 손절 지정가가 걸려 있는 상태
            if o[d] >= stop: return got + left * o[d], "손절", amb, miss, d
            if h[d] >= stop + tk: return got + left * stop, "손절(늦게)", amb, miss, d
            miss += 1
            if d - on >= 3 and d + 1 < W: return got + left * o[d + 1], "손절 실패 뒤 정리", amb, miss, d + 1
            continue
        up1, up2, dn = h[d] >= t1 + tk, h[d] >= t2 + tk, l[d] <= trig
        if d == 0 and not gapday: up1 = up2 = False   # 산 날의 고가는 사기 전일 수 있다
        if o[d] <= trig and (d > 0 or gapday):
            if o[d] >= stop: return got + left * o[d], "손절", amb, miss, d
            on = d
            if h[d] >= stop + tk: return got + left * stop, "손절(늦게)", amb, miss, d
            miss += 1; continue
        if dn:
            amb |= (up1 if left == 1 else up2); return got + left * stop, "손절", amb, miss, d
        if left == 1 and up1: got += .5 * max(t1, o[d]); left = .5
        if left == .5 and up2: return got + .5 * max(t2, o[d]), "익절", amb, miss, d
    return got + left * c[hold], "기간 끝" if left == 1 else "반 익절 뒤 기간 끝", amb, miss, hold


def exits(E, i, px, ex, gap):
    r = [sell(E, a, b, ex, gap) for a, b in zip(i, px)]; v = np.array([x[0] for x in r]); y = v / px * (1 - E["cs"][i].astype(float)) / (1 + E["cb"][i].astype(float)) - 1; return y, np.array([x[1] for x in r]), np.array([x[2] for x in r]), np.array([x[3] for x in r])


def after(E, V):
    """통과한 자리에서만 파는 법 넷, 손절 간격 셋."""
    L = E["lim"].copy(); L[E["o"][:, 0] <= 0] = np.nan; PX, ST = fill(E, L); out = {"파는법": [], "손절간격": []}; ok = [v for v in V if v["결과"] == "통과"]
    for v in ok:
        g, q, k = GRP.index(v["종목군"]), {b: a for a, b in GRADE.items()}[v["신호"]], POS.index(v["고른 자리"])
        for per, (a, b) in PER.items():
            m = (E["g"] == g) & (E["grade"] == q) & (E["day"] >= a) & (E["day"] <= b); n = int((m & (ST[:, k] >= 0)).sum()); i = np.flatnonzero(m & (ST[:, k] == 2)); y0 = net(E, PX[i, k], H0, i); out["파는법"].append({"종목군": v["종목군"], "신호": v["신호"], "기간": per, "방법": "10거래일 보유", "신호당": y0.sum() / n, "승률": (y0 > 0).mean(), "나쁜5": cvar(y0), "최악": y0.min()})
            for ex in ("E1", "E2", "E3", "E4"): y, how, amb, _ = exits(E, i, PX[i, k], ex, .25); out["파는법"].append({"종목군": v["종목군"], "신호": v["신호"], "기간": per, "방법": ex, "신호당": y.sum() / n, "승률": (y > 0).mean(), "나쁜5": cvar(y), "최악": y.min(), "순서모름": amb.mean(), "끝": {h: int((how == h).sum()) for h in np.unique(how)}})
    todo = [(GRP.index(v["종목군"]), {b: a for a, b in GRADE.items()}[v["신호"]], POS.index(v["고른 자리"])) for v in ok] or [(g, None, 0) for g in range(4)]
    for g, q, k in todo:
        for per, (a, b) in PER.items():
            m = (E["g"] == g) & ((E["grade"] == q) if q else (E["grade"] > 0)) & (E["day"] >= a) & (E["day"] <= b) & (ST[:, k] == 2); i = np.flatnonzero(m)
            if len(i) > 6000: i = np.random.default_rng(3).choice(i, 6000, replace=False)
            for gp in (.1, .25, .5):
                y, how, amb, miss = exits(E, i, PX[i, k], "E1", gp); s = np.char.startswith(how.astype(str), "손절"); out["손절간격"].append({"종목군": GRP[g], "신호": GRADE.get(q, "전체"), "자리": POS[k], "기간": per, "간격": gp, "체결": len(i), "손절": int(s.sum()), "그날못팖": float((miss[s] > 0).mean()) if s.any() else np.nan, "3일못팖": float((how[s] == "손절 실패 뒤 정리").mean()) if s.any() else np.nan, "손절평균": float(y[s].mean()) if s.any() else np.nan, "손절최악": float(y[s].min()) if s.any() else np.nan})
    return out


def show(R):
    p = lambda v, d=1: "—" if v is None or v != v else f"{v * 100:.{d}f}"
    for r in R["rows"]:
        s = r["시가"]; print(f"\n■ {r['종목군']} · {r['신호']}신호 · {r['기간']} — 신호 {r['신호수']} (날짜 {s['날짜']} · 종목 {s['종목']}) | 시가 매수: 승률 {p(s['승률'], 0)} 건당 {p(s['건당'], 2)} 나쁜5% {p(s['나쁜5'])}")
        for x in r["자리"]: print(f"  {x['자리']:<10} 주문 {x['주문']:>5} 체결 {p(x['체결률'], 0):>3}% 불확실 {p(x['불확실'])} | 승률 {p(x['승률'], 0)} 건당 {p(x['건당'], 2):>6} 신호당 {p(x['신호당'], 2):>6} (시가 {p(x['시가같은신호'], 2)}) | 나쁜5 {p(x['나쁜5'])} (시가 {p(x['시가나쁜5'])}) 최악 {p(x['최악'], 0)} | 못산뒤 {p(x['못산뒤'], 2)} | 상대 {p(x['상대'], 2)} p {x['p']:.3f} holm {x['holm']:.3f}")
    print("\n━━ 판정"); [print(f"{v['종목군']} · {v['신호']}: {v['결과']}" + (f" [{v['고른 자리']}]" if v.get("고른 자리") else "")) for v in R["verdict"]]
    for k in ("파는법", "손절간격"):
        print("\n━━", k); [print("  " + " · ".join(f"{a} {p(b) if isinstance(b, float) and a != '간격' else b}" for a, b in x.items())) for x in R["after"][k]]


# ── 시험 ──
def toy(rows, atr=.02, tk=.0001, sup=.95, r20=np.nan, r60=np.nan):
    """손으로 만든 봉. rows = [(시가, 고가, 저가, 종가), …] 나머지는 마지막 종가로 채운다."""
    a = np.array(rows, float); f = np.repeat(a[-1:, 3:], 4, 1); a = np.r_[a, np.repeat(f, W - len(a), 0)]; E = {k: a[None, :, j].astype(np.float32) for j, k in enumerate("ohlc")}
    E.update(tv=np.ones((1, W), bool), atr=np.array([atr]), tick=np.array([tk]), sup20=np.array([sup]), res20=np.array([r20]), res60=np.array([r60]), cb=np.zeros(1), cs=np.zeros(1)); return E


def selftest():
    n = 0
    def ck(name, a, b):
        nonlocal n; ok = a == b if isinstance(b, (str, int, bool)) else abs(a - b) < 1e-5; n += not ok; print("✅" if ok else "❌", name, "" if ok else f"{a} ≠ {b}")
    F = lambda E, x: tuple(v[0] for v in fill(E, np.array([x])))
    ck("시가가 지정가 아래면 시가에 산다", F(toy([(.97, 1, .96, .98)]), .98)[0], .97); ck("한 호가 더 내려가야 산다", F(toy([(1, 1.01, .97, .99)]), .98)[1], 2); ck("딱 닿기만 하면 불확실", F(toy([(1, 1.01, .98, .99)]), .98)[1], 1); ck("안 닿으면 못 산다", F(toy([(1, 1.01, .985, .99)]), .98)[1], 0); ck("빈 지정가는 주문하지 않음", F(toy([(1, 1.01, .9, .99)]), np.nan)[1], -1)
    s = lambda rows, px=1., ex="E1", gp=.25, **k: sell(toy(rows, **k), 0, px, ex, gp)      # 변동폭 .02 → 감지 .97, 손절 지정가 .965, 익절 1.03/1.06
    r = s([(1.01, 1.05, .995, 1.0), (1, 1.01, .99, 1)]); ck("산 날의 고가는 익절로 세지 않는다", r[1], "기간 끝")
    r = s([(1.01, 1.02, .96, .97)]); ck("산 날 손절은 순서가 확실하다", r[0], .965)
    r = s([(1.0, 1.01, .99, 1), (1, 1.04, .96, 1)]); ck("같은 날 겹치면 손절", r[1], "손절"); ck("순서 모름으로 센다", bool(r[2]), True)
    r = s([(1.0, 1.01, .99, 1), (1, 1.04, .99, 1.03), (1.03, 1.07, 1.02, 1.06)]); ck("1차·2차 익절 반씩", r[0], .5 * 1.03 + .5 * 1.06)
    r = s([(1.0, 1.01, .99, 1), (1.05, 1.052, 1.0, 1.01), (1, 1, .96, .97)]); ck("갭 상승이면 시가에 1차, 나머지 손절", r[0], .5 * 1.05 + .5 * .965)
    r = s([(1.0, 1.01, .99, 1), (.90, .92, .88, .91), (.91, .97, .90, .96)]); ck("갭 하락 손절 미체결 → 다음 날 돌아와 판다", r[0], .965); ck("  방법", r[1], "손절(늦게)"); ck("  못 판 날 1", int(r[3]), 1)
    r = s([(1.0, 1.01, .99, 1), (.90, .92, .88, .91), (.9, .91, .88, .9), (.89, .9, .87, .88), (.88, .9, .86, .87), (.85, .86, .84, .85)]); ck("3거래일 못 팔면 다음 시가", r[0], .85); ck("  방법", r[1], "손절 실패 뒤 정리")
    r = s([(1.0, 1.01, .99, 1), (.968, .97, .95, .96)]); ck("감지가 아래·지정가 위에서 시작하면 시가에 손절", r[0], .968)
    r = s([(1.0, 1.01, .99, 1), (1, 1.08, .99, 1.07)], ex="E2", r20=1.05, r60=1.07); ck("저항선 익절", r[0], .5 * 1.05 + .5 * 1.07); r = s([(1.0, 1.01, .99, 1), (1, 1.035, .99, 1.03)], ex="E2", r20=1.01, r60=1.02); ck("저항이 너무 가까우면 변동폭 익절", r[1], "반 익절 뒤 기간 끝")
    ck("Holm", list(np.round(holm([.01, .04, np.nan, .03]), 3)[[0, 1, 3]]) == [.03, .06, .06], True)
    # 미래 자료: 신호일 뒤 값을 모두 바꿔도 자리가 같아야 한다
    g = np.random.default_rng(1); m = 400; c = 100 * np.exp(np.cumsum(g.normal(0, .02, m))); o = c * (1 + g.normal(0, .005, m)); z = {"O": o, "H": np.maximum(o, c) * 1.01, "L": np.minimum(o, c) * .99, "C": c, "mult": np.ones(m), "m": "US", "kind": "주식", "t": "X", "day": np.arange(m)}; A = levels(z); y = {k: (v.copy() if isinstance(v, np.ndarray) else v) for k, v in z.items()}
    for k in "OHLC": y[k][300:] *= 3
    B = levels(y); ck("뒤 자료를 바꿔도 자리·변동폭·지지·저항이 같다", all(np.array_equal(a[:300], b[:300], equal_nan=True) for a, b in zip(A, B)), True); ck("지정가는 종가보다 높지 않다", bool(np.nanmax(A[0] / c[:, None]) <= 1 + 1e-9), True)
    # 무작위 걷기(하루 40칸 — 칸이 굵으면 지정가를 건너뛴 만큼 손해로 잡힌다): 우위 0 근처, 비교 상대와의 차이도 유의하지 않아야 한다
    N, K, sg = 6000, 40, .02 / 40 ** .5; E = {}; q = g.normal(0, sg, (N, W * K)); w = np.exp(np.cumsum(q - sg * sg / 2, 1)).reshape(N, W, K); pr = np.concatenate([np.ones((N, 1)), w[:, :-1, -1]], 1); E["o"], E["h"], E["l"], E["c"] = pr, np.maximum(pr, w.max(2)), np.minimum(pr, w.min(2)), w[:, :, -1]
    E.update(tv=np.ones((N, W), bool), atr=np.full(N, .03), tick=np.full(N, .0001), cb=np.zeros(N), cs=np.zeros(N), day=20180000 + g.integers(0, 300, N)); d = g.uniform(0, 1.5, N); px, st = fill(E, 1 - d * .03); y = net(E, px, H0); a, b = expect(E, np.arange(N), d, d); df, pv = boot(st == 2, y, a, b, E["day"]); print(f"   무작위 {N}건: 체결 {np.mean(st == 2) * 100:.0f}% · 건당 {np.nanmean(y) * 100:+.2f}% · 상대 차이 {df * 100:+.2f}% p {pv:.2f}"); ck("무작위 신호의 건당 수익이 0 근처", bool(abs(np.nanmean(y)) < .005), True); ck("무작위에서 우위로 판정하지 않음", bool(pv > .05), True)
    print("모두 통과" if not n else f"실패 {n}"); return n


def main():
    ap = argparse.ArgumentParser(); ap.add_argument("--tab", nargs="+"); ap.add_argument("--merge", nargs="+"); ap.add_argument("--run", nargs="+"); ap.add_argument("--out", default="/tmp/po"); ap.add_argument("--selftest", action="store_true"); a = ap.parse_args(); t0 = time.time(); rd = lambda f: pickle.load(open(f, "rb"))
    if a.selftest: sys.exit(1 if selftest() else 0)
    os.makedirs(a.out, exist_ok=True)
    if a.run:
        L = [rd(f) for f in a.run]; E = merge(L) if len(L) > 1 else L[0]; rows = positions(E); V = verdict(rows); R = {"rows": rows, "verdict": V, "after": after(E, V)}; show(R); json.dump(R, open(os.path.join(a.out, "po.json"), "w"), ensure_ascii=False, default=float); print(f"{time.time() - t0:.0f}초"); return
    L = [rd(f) for f in a.merge] if a.merge else [build(rd(f)) for f in a.tab]; print("묶음별 종목", [len(E["names"]) for E in L]); E = merge(L) if len(L) > 1 else L[0]; f = os.path.join(a.out, "po.pkl"); pickle.dump(E, open(f, "wb"), protocol=4)
    c = {f"{GRP[g]}·{GRADE.get(q, '표본')}": int(((E["g"] == g) & (E["grade"] == q)).sum()) for g in range(4) for q in (4, 3, 2, 1, 0)}; print("종목", len(E["names"]), c, f"{os.path.getsize(f) / 1048576:.0f}MB {time.time() - t0:.0f}초")


if __name__ == "__main__": main()
