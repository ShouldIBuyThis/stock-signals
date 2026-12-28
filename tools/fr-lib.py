"""자율 연구 공용 — 확산도 · 사건 · 앞날 수익 · 달력 밀기. 기준: docs/2026-12-28-free-research-prereg.md (읽기 전용)."""
import pickle

import numpy as np
import pandas as pd

J = {k: i for i, k in enumerate("grade rs ps tier cdl nup ndiff red org shape blk eh eb gp".split())}
SIG = {"st": "강한매수", "sm": "강한다중", "cd": "캔들", "x3": "교차"}; TH = {"st": (10, 15, 20, 30), "sm": (5, 8, 10, 15), "cd": (5, 8, 10, 15), "x3": (5, 8, 10, 15)}
MODE = ("켜짐", "꺾임"); HOLD = (5, 10, 20, 40, 60); C_ETF, C_LEV = .0012, .0014; GAP = 10; NMIN = 40
LEV = {"QLD", "TQQQ", "SSO", "UPRO", "SOXL", "122630.KS", "233740.KS"}; EXPL = (20160101, 20261224); HALF = 20210101


def load(fs):
    S, T0 = {}, None
    for f in fs: T = pickle.load(open(f, "rb")); T0 = T0 or T; S.update(T["S"])
    return S, T0


def flags(z):
    s = z["sig"]; st = (s[:, J["grade"]] == 5) & (s[:, J["blk"]] == 0); r = st.copy()
    for k in (1, 2): r[k:] |= st[:-k]
    cd, up = s[:, J["cdl"]] > 0, s[:, J["nup"]] > 0
    return {"st": st, "sm": st & (s[:, J["tier"]] == 3), "cd": cd, "x3": r & (cd | up)}


def breadth(S, m, day, keep=lambda z: z["role"] == "새 종목"):
    """달력 day에 맞춘 (종목 수, 신호별 비율 %). 거래 조건을 채운 표본 주식만."""
    n = np.zeros(len(day)); H = {k: np.zeros(len(day)) for k in SIG}
    for z in S.values():
        if z["m"] != m or z["kind"] != "주식" or z["watch"] or not keep(z): continue
        i = np.searchsorted(day, z["day"]); ok = z["liq"] & (i < len(day)); ok &= day[np.minimum(i, len(day) - 1)] == z["day"]; n[i[ok]] += 1; f = flags(z)
        for k in SIG: q = ok & f[k]; H[k][i[q]] += 1
    with np.errstate(invalid="ignore", divide="ignore"): return n, {k: np.where(n >= NMIN, v / np.maximum(n, 1) * 100, np.nan) for k, v in H.items()}


def events(b, th, mode="켜짐"):
    """사건마다 신호가 확정된 날 번호 하나. 10거래일 넘게 문턱 아래였다가 넘은 것이 새 사건."""
    on = np.nan_to_num(b, nan=-1) >= th; o, last, peak, wait = [], -99, 0., False
    for i in range(len(b)):
        if on[i]:
            if i - last > GAP: peak, wait = 0., True; o += [i] if mode == "켜짐" else []
            last = i
        if wait and mode == "꺾임" and b[i] == b[i]:
            if peak > 0 and b[i] <= peak / 2: o.append(i); wait = False
            peak = max(peak, b[i])
        if i - last > GAP: wait = False
    return np.array(o, int)


def fwd(p, h, t=""):
    """다음 거래일 시가에 사서 산 날 뒤 h거래일 종가에 판 수익(비용 뒤)."""
    c = C_LEV if t in LEV else C_ETF; n = len(p["C"]); r = np.full(n, np.nan); i = np.arange(n - 1 - h); r[i] = p["C"][i + 1 + h] / p["O"][i + 1] * (1 - c) / (1 + c) - 1; return r


def over(r, day, lo, hi):
    """같은 해 아무 날에나 샀을 때의 평균을 뺀 값(구간 안의 날만)."""
    x = np.full(len(r), np.nan); y = day // 10000
    for a in np.unique(y): m = (y == a) & (day >= lo) & (day <= hi) & np.isfinite(r); x[m] = r[m] - r[m].mean() if m.any() else np.nan
    return x


def tst(v): v = v[np.isfinite(v)]; return (float(v.mean() / (v.std(ddof=1) / len(v) ** .5)) if len(v) >= 8 and v.std() > 0 else np.nan), len(v), (float(v.mean()) if len(v) else np.nan)


def shifts(n, k=1000, lo=60, seed=7): return np.random.default_rng(seed).integers(lo, max(lo + 1, n - lo), k)


def shifted(e, s, a, n): return (e - a + s) % n + a


def rsi(c, n=14):
    d = np.r_[0, np.diff(c)]; u = pd.Series(np.maximum(d, 0)).ewm(alpha=1 / n, adjust=False).mean(); v = pd.Series(np.maximum(-d, 0)).ewm(alpha=1 / n, adjust=False).mean(); return (100 - 100 / (1 + u / v.replace(0, 1e-12))).to_numpy()


def align(day, p, k="C"):
    """다른 달력의 값을 day에 맞춤 — 그날까지 나온 마지막 값만."""
    i = np.searchsorted(p["day"], day, side="right") - 1; return np.where(i >= 0, p[k][np.maximum(i, 0)], np.nan)


def pc(x, n=2): return "–" if x is None or not np.isfinite(x) else f"{x * 100:+.{n}f}%"
