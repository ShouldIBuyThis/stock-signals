#!/usr/bin/env python3
"""국가별 신호 최적화 연구(읽기 전용 · 원장 아님). 기준: docs/2027-01-02-시장폭-한국종목-기준.md §5 · §6 (결과를 보기 전에 커밋).

신호 · 비용 · 체결 · 배당세 · 계좌는 앞 연구 도구(tools/ix-lib.py · sx-lab.py · xr-lab.py)를 그대로 부른다. 여기서는 조건을 더하고 견주기만 한다.
사용: 시험 python tools/kr-lab.py --selftest
      계산 python tools/kr-lab.py --tab a/tab.pkl b/tab.pkl --vols vol.pkl --divs div.pkl --out DIR
"""
import argparse, base64, gzip, hashlib, importlib.util, json, multiprocessing as mp, os, pickle, sys, time

import numpy as np
import pandas as pd
from scipy import stats

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
_s = importlib.util.spec_from_file_location("xrl", os.path.join(ROOT, "tools/xr-lab.py")); E = importlib.util.module_from_spec(_s); sys.modules["xrl"] = E; _s.loader.exec_module(E); X, A, L = E.X, E.A, E.L
HZ = [1, 3, 5, 7, 10, 20, 40, 60]; PK = [3, 5, 10, 20]; SIG = ["매수", "정밀", "기회", "황금"]; G = {}
GR = ["한국 지수", "코스피 대형", "코스피 중소형", "코스닥 대형", "코스닥 중소형", "미국 ETF", "미국 대형", "미국 중소형"]; KRG = range(5); MK = [0, 0, 0, 1, 1, 2, 2, 2]      # 자기 시장: 0 코스피 · 1 코스닥 · 2 미국
COST = [.14, .34, .34, .34, .34, .24, .24, .24]; Y0, CUT = 20080101, 20180101; WATCH0 = 20240226
K200 = "069500 102110 148020 105190 152100 069660 293180 310960 278530 295040 332940 294400 361580".split(); K150 = "229200 232080 270810 304770 316670 354500".split()
# 이름, 재료 열, 방향(>= 1 · < −1), 문턱, 이웃 문턱, 한국만
FL = [("자기 시장 폭 30% 미만", "br", -1, 30, (25, 35), 0), ("자기 시장 폭 50% 이상", "br", 1, 50, (45, 55), 0), ("시장 약세(20·60일선 아래)", "weak", 1, 1, (), 0), ("시장 약세 아님", "weak", -1, 1, (), 0), ("약세인데 폭 30% 이상이면 막음", "gate", -1, 30, (25, 35), 0),
      ("거래대금 하한 낮음", "val", 1, 1., (.67, 1.5), 0), ("거래대금 하한 중간", "val", 1, 2., (1.5, 3.), 0), ("거래대금 하한 높음", "val", 1, 3., (2.5, 4.), 0),
      ("거래량 0.8배 이하", "vr", -1, .8, (.7, .9), 0), ("거래량 1.5배 이상", "vr", 1, 1.5, (1.25, 1.75), 0), ("거래량 2.5배 이상", "vr", 1, 2.5, (2., 3.), 0), ("하루 변동 2.5% 미만", "sd", -1, 2.5, (2.25, 2.75), 0), ("하루 변동 4% 이상", "sd", 1, 4., (3.5, 4.5), 0),
      ("볼밴 위치 5 이하", "bb", -1, 5.0001, (2., 10.), 0), ("볼밴 위치 50 이상", "bb", 1, 50, (40, 60), 0), ("상승 캔들", "cdl", 1, 1, (), 0), ("오늘의 신호 2개 이상", "nup", 1, 2, (1, 3), 0), ("60일 고점에서 20% 넘게 내림", "hi", -1, -20, (-15, -25), 0), ("60일 고점에서 10% 안", "hi", 1, -10, (-12, -8), 0),
      ("반등 쪽 신호", "ax", 1, 1, (), 0), ("눌림 쪽 신호", "ax", -1, 0, (), 0), ("전날 VIX 25 이상", "vix", 1, 25, (22, 28), 0),
      ("원/달러 20일 2% 이상 상승", "fx20", 1, 2., (1.5, 2.5), 1), ("원/달러 20일 2% 이상 하락", "fx20", -1, -2., (-1.5, -2.5), 1), ("원/달러 5일 1.5% 이상 상승", "fx5", 1, 1.5, (1., 2.), 1), ("전날 밤 EWY 1% 이상 상승", "ewy", 1, 1., (.5, 1.5), 1), ("전날 밤 EWY 1% 이상 하락", "ewy", -1, -1., (-.5, -1.5), 1),
      ("전날 밤 SMH 1.5% 이상 상승", "smh", 1, 1.5, (1., 2.), 1), ("전날 밤 SMH 1.5% 이상 하락", "smh", -1, -1.5, (-1., -2.), 1)]
VAL = {"KR": np.log([30e8, 100e8, 500e8]), "US": np.log([20e6, 100e6, 500e6])}      # 거래대금 문턱 1·2·3을 로그로 이은 눈금
COL = ["br", "weak", "gate", "val", "vr", "sd", "bb", "cdl", "nup", "hi", "ax", "vix", "fx20", "fx5", "ewy", "smh"]


def odd(t): return int(hashlib.sha1(t.encode()).hexdigest(), 16) & 1


def scale(v, m):
    """거래대금 → 1(낮은 하한) · 2(중간) · 3(높은 하한)이 되는 눈금."""
    with np.errstate(all="ignore"): x = np.log(v); q = VAL[m]; return np.where(x <= q[1], 1 + (x - q[0]) / (q[1] - q[0]), 2 + (x - q[1]) / (q[2] - q[1]))


def before(s, day, lag=0):
    """day보다 앞선 마지막 값(그 날짜 값은 쓰지 않는다). lag = 거기서 몇 거래일 더 앞."""
    k = np.searchsorted(s[0], day, side="left") - 1 - lag; return np.where(k >= 0, s[1][np.maximum(k, 0)], np.nan)


def keep(ev, f, thr=None):
    """조건에 맞는가(1) · 아닌가(0) · 자료 없음(−1)."""
    _, c, d, t, _, _ = f; x = ev[c]; t = t if thr is None else thr
    with np.errstate(invalid="ignore"): k = x >= t if d > 0 else x < t if c not in ("fx20", "ewy", "smh", "hi") else x <= t
    return np.where(np.isfinite(x), k, -1).astype(np.int8)


# ══ 자료 ══
def outside(tabs, out):
    """환율 · EWY · SMH · VIX · 코스닥지수(야후 일봉 종가)."""
    import yfinance as yf
    o = {}
    for k in ("KRW=X", "EWY", "SMH", "^VIX", "^KQ11"):
        d = yf.download(k, start="2006-06-01", auto_adjust=False, progress=False, threads=False); c = d["Close"]; c = (c.iloc[:, 0] if getattr(c, "ndim", 1) > 1 else c).dropna(); o[k] = (np.array([int(x.strftime("%Y%m%d")) for x in c.index]), c.to_numpy(float)); print(k, len(c), o[k][0][0], o[k][0][-1])
    pickle.dump(o, open(os.path.join(out, "ext.pkl"), "wb"))


def breadth():
    """그날 거래 가능한 주식 가운데 20일 평균선 위 비율(%) — 시장마다."""
    R = []
    for q in range(3):
        D, U = {}, {}
        for t, z in G["S"].items():
            if z["kind"] != "주식" or (2 if z["m"] == "US" else 1 if t.endswith(".KQ") else 0) != q: continue
            w = z["liq"] & np.isfinite(z["ma20"]); d = z["day"][w]; u = (z["C"] > z["ma20"])[w]
            for a, b in zip(d.tolist(), u.tolist()): D[a] = D.get(a, 0) + 1; U[a] = U.get(a, 0) + b
        k = np.array(sorted(x for x in D if D[x] >= 50)); R.append((k, np.array([100. * U[x] / D[x] for x in k]), np.array([D[x] for x in k])))
    return R


def same(s, day):
    """그날 값(없으면 빈칸)."""
    k = np.minimum(np.searchsorted(s[0], day), len(s[0]) - 1); return np.where(s[0][k] == day, s[1][k], np.nan)


def weak(c):
    a, b = (pd.Series(c).rolling(n).mean().to_numpy() for n in (20, 60)); return np.where(np.isfinite(b), (c < a) & (c < b), np.nan).astype(float)


def mkt(t, z): return 2 if z["m"] == "US" else 1 if t.endswith(".KQ") or t[:6] in K150 else 0


def group(t, z, size):
    n = len(size)
    if z["m"] == "US": return np.full(n, 5) if z["kind"] == "일반" else np.where(size == 3, 6, np.where(size >= 1, 7, -1)) if z["kind"] == "주식" else np.full(n, -1)
    if z["kind"] != "주식": return np.full(n, 0 if t[:6] in K200 + K150 else -1)
    return np.where(size >= 2, 3, np.where(size == 1, 4, -1)) if t.endswith(".KQ") else np.where(size == 3, 1, np.where(size >= 1, 2, -1))


def feats(t, z, f):
    """신호일 종가까지 알 수 있던 재료."""
    day, C, n, m = z["day"].astype(int), z["C"].astype(float), len(z["day"]), mkt(t, z); o = {}; x = G["ext"]; V = np.zeros(n)
    if t in G["vol"]: vd, vv = G["vol"][t]; k = np.minimum(np.searchsorted(vd, day), len(vd) - 1); V = np.where(vd[k] == day, vv[k], 0).astype(float)
    V[V <= 0] = np.nan; r = np.r_[np.nan, C[1:] / C[:-1] - 1]; P = pd.Series
    o["br"] = same(G["br"][m], day); o["weak"] = same(G["wk"][m], day); o["gate"] = np.where(o["weak"] == 1, o["br"], np.where(o["weak"] == 0, 0., np.nan))
    o["val"] = scale(P(C * V).rolling(20, min_periods=15).mean().to_numpy(), z["m"]); o["vr"] = V / P(V).rolling(20, min_periods=15).mean().to_numpy(); o["sd"] = P(r).rolling(60, min_periods=40).std().to_numpy() * 100
    s = z["sig"]; J = X.J; o["bb"] = z["bb"].astype(float); o["cdl"] = (s[:, J["cdl"]] > 0).astype(float); o["nup"] = s[:, J["nup"]].astype(float); o["hi"] = (C / z["hi60"] - 1) * 100; o["ax"] = np.where(s[:, J["rs"]] > s[:, J["ps"]], 1., np.where(s[:, J["rs"]] < s[:, J["ps"]], -1., np.nan))
    o["vix"] = before(x["^VIX"], day); c = lambda k, a: (before(x[k], day) / before(x[k], day, a) - 1) * 100
    for a, b, h in (("fx20", "KRW=X", 20), ("fx5", "KRW=X", 5), ("ewy", "EWY", 1), ("smh", "SMH", 1)): o[a] = c(b, h) if z["m"] == "KR" else np.full(n, np.nan)
    return o


def signals(z, bulb):
    s = z["sig"]; J = X.J; st = (s[:, 0] == 5) & (s[:, J["blk"]] == 0); tier = np.where(st, s[:, J["tier"]], 0); bu = np.array([bulb.get(int(d), 0) for d in z["day"]]) > 0
    with np.errstate(invalid="ignore"): gold = st & (((s[:, J["gp"]] > 0) | (z["bb"] <= 10)) if z["m"] == "KR" else ((s[:, J["gp"]] > 0) & (bu | (tier == 3))))
    return [X.newon(m) for m in (st, tier >= 2, tier == 3, gold)]


def one(ts):
    """종목 묶음 → (새로 켜진 신호 표, 아무 날 집계[묶음·해시·달·보유·(맞음,틀림,합,수)])."""
    ev = []; B = np.zeros((len(GR), 2, 12 * 19, len(HZ), 4))
    for t in ts:
        z = G["S"][t]; n = len(z["day"]); day = z["day"].astype(int); f = X.Tab.feat(G["tab"][z["_t"]], z, G["bulb"][z["_t"]], G["sector"]); g = group(t, z, f["size"]); el = f["el"] & (g >= 0) & (day >= Y0)
        if not el.any(): continue
        C = z["C"].astype(float); bad = np.cumsum(z["bad"]); R = np.full((n, len(HZ)), np.nan)
        for q, h in enumerate(HZ):
            if n > h: v = (C[h:] / C[:-h] - 1) * 100; R[:-h, q] = np.where(bad[h:] == bad[:-h], v, np.nan)
        w = bool(z["watch"]) and z["kind"] == "주식"; i = np.flatnonzero(el); od = odd(t); ym = (day // 10000 - 2008) * 12 + day // 100 % 100 - 1
        if 1:
            for q in range(len(HZ)):
                j = i[np.isfinite(R[i, q]) & ~((day[i] < CUT) & w & (od == 1))]; r = R[j, q]      # 관심종목은 고르는 조각 ①에만 넣지 않는다(기준 문서 §5)
                for c, v in enumerate((r > 1, r < -1, r, np.ones(len(j)))): np.add.at(B, (g[j], od, ym[j], q, c), v)
        S4 = signals(z, G["bulb"][z["_t"]]); m = np.any(S4, 0) & el; k = np.flatnonzero(m)
        if not len(k): continue
        F = feats(t, z, f); mq = mkt(t, z); ic = G["ic"][mq]; lo = np.array([(C[a:a + 6].min() / C[a] - 1) * 100 for a in k]); med = G["med"][z["m"]]; dv = G["div"].get(t, (np.zeros(0, int), np.zeros(0))); gp = A.group(z, f, med, dv) if z["kind"] == "주식" else np.full(n, 9)
        d = {"t": np.full(len(k), t, object), "i": k, "day": day[k], "ym": ym[k], "g": g[k], "odd": np.full(len(k), od), "w": np.full(len(k), w), "size": f["size"][k], "lo5": lo, "grow": (gp == (3 if z["m"] == "KR" else 1))[k]}
        for a, v in zip(SIG, S4): d[a] = v[k]
        for a in COL: d[a] = F[a][k]
        for q, h in enumerate(HZ): d[f"r{h}"] = R[k, q]; e = np.minimum(k + h, n - 1); d[f"x{h}"] = np.where(k + h < n, (same(ic, day[e]) / same(ic, day[k]) - 1) * 100, np.nan)
        ev.append(pd.DataFrame(d))
    return (pd.concat(ev) if ev else None), B


# ══ 재는 값 ══
def met(r, x, cost, day):
    ok = np.isfinite(r); r, day = r[ok], day[ok]; x = x[ok]
    if not len(r): return None
    u, d = (r > 1).sum(), (r < -1).sum(); w, l = r[r > 0], -r[r < 0]; e = r - cost - x; e = e[np.isfinite(e)]
    return [int(len(r)), int(len(np.unique(day))), round(100 * u / max(1, u + d), 1), round(r.mean() - cost, 2), round(w.mean() / l.mean(), 2) if len(w) and len(l) else None, round(e.mean(), 2) if len(e) else None]


def diff(r, k, ym):
    """고른 신호 평균 − 같은 신호 전체 평균, 달로 묶은 t. k = 1 고름 · 0 아님(자료 없는 줄은 미리 뺀다)."""
    n, m = len(r), k.sum()
    if m < 5 or n == m: return 0., 0.
    a, b = r.mean(), r[k].mean(); psi = k * (r - b) / m - (r - a) / n; _, j = np.unique(ym, return_inverse=True); s = np.bincount(j, psi); q = len(s); se = np.sqrt((s ** 2).sum() * q / max(q - 1, 1)); return float(b - a), float((b - a) / se) if se > 0 else 0.


def hitr(r): u, d = (r > 1).sum(), (r < -1).sum(); return 100 * u / (u + d) if u + d else np.nan


PART = {"①": lambda e: (e.odd == 1) & (e.day < CUT), "②": lambda e: (e.odd == 0) & (e.day < CUT), "③": lambda e: (e.odd == 1) & (e.day >= CUT), "④": lambda e: (e.odd == 0) & (e.day >= CUT)}


def use(e, g): return e if g == 0 else e[~(e.w & (e.odd == 1) & (e.day < CUT))]      # 관심종목은 ①에만 넣지 않는다


def part(e, g, p):
    """지수 묶음은 종목이 적어 기간으로만 나눈다(① 앞 기간, 확인은 뒤 기간 하나)."""
    if g == 0: return ((e.day < CUT) if p == "①" else (e.day >= CUT) if p == "③" else np.zeros(len(e), bool)).to_numpy() if p in "①③" else np.zeros(len(e), bool)
    return PART[p](e).to_numpy()


def table(ev):
    """묶음 × 신호 × 보유 × 조각 — 신호 그대로의 성적."""
    T = {}
    for g in range(len(GR)):
        for s in SIG:
            e = ev[(ev.g == g) & ev[s]]; a = use(e, g); cells = {p: a[part(a, g, p)] for p in PART}; cells["②③④"] = a[~part(a, g, "①")]; cells["관심종목 3년"] = e[(e.w | (g == 0)) & (e.day >= WATCH0)]
            T[f"{GR[g]}|{s}"] = {p: {h: met(c[f"r{h}"].to_numpy(), c[f"x{h}"].to_numpy(), COST[g], c.day.to_numpy()) for h in HZ} for p, c in cells.items()}
    return T


def basetab(B):
    """묶음마다 아무 날 평균: 조각 → 보유 → [적중률, 비용 뺀 평균]."""
    T = {}; c = 120
    for g in range(len(GR)):
        q = {"①": B[g, 1, :c].sum(0), "②": B[g, 0, :c].sum(0), "③": B[g, 1, c:].sum(0), "④": B[g, 0, c:].sum(0)}
        if g == 0: q = {"①": B[g, :, :c].sum((0, 1)), "③": B[g, :, c:].sum((0, 1))}
        q["②③④"] = sum(v for k, v in q.items() if k != "①"); T[GR[g]] = {p: {h: [round(100 * v[j, 0] / max(1, v[j, 0] + v[j, 1]), 1), round(v[j, 2] / max(1, v[j, 3]) - COST[g], 2), int(v[j, 3])] for j, h in enumerate(HZ)} for p, v in q.items()}
    return T


def scan(ev):
    """묶음 × 신호 × 조건 × 보유 — ①에서의 차이·t, ②③④에서의 차이. 고르기는 ①만 본다."""
    O = []
    for g in range(len(GR)):
        for s in SIG:
            e = ev[(ev.g == g) & ev[s]]; a = use(e, g); P = {p: part(a, g, p) for p in PART}; P["②③④"] = ~P["①"]; ym = a.ym.to_numpy(); day = a.day.to_numpy()
            for j, f in enumerate(FL):
                if f[5] and g not in KRG: continue
                k = keep(a, f)
                for h in PK:
                    r = a[f"r{h}"].to_numpy(); ok = np.isfinite(r) & (k >= 0); o = {"g": g, "s": s, "f": j, "h": h}
                    for p in ("①", "②", "③", "④", "②③④"):
                        q = ok & P[p]; kk = k[q] == 1; rr = r[q]; d, t = diff(rr, kk, ym[q]); o[p] = [int(len(np.unique(day[q][kk]))), round(float(hitr(rr[kk])), 1), round(float(hitr(rr)), 1), round(float(rr[kk].mean() - COST[g]), 3) if kk.any() else None, round(float(rr.mean() - COST[g]), 3) if len(rr) else None, round(t, 2), int(kk.sum())]
                    O.append(o)
    return O


def pool(ev):
    """나라 전체로 모아 조건마다 얼마나 달라지나(②③④ · 설명용) — [남은 건수, 날, 적중률, 전체 적중률, 남은 평균, 전체 평균, 빠진 신호 적중률, 빠진 평균, 차이, t, 2017까지 차이, 2018부터 차이]."""
    O = {}
    for n, gs in (("한국", [1, 2, 3, 4]), ("미국", [6, 7]), ("한국 지수", [0])):
        for s in SIG:
            e = ev[ev.g.isin(gs) & ev[s]]; a = e[e.day >= CUT] if gs == [0] else e[~((e.odd == 1) & (e.day < CUT))]; c = COST[gs[0]]; ym = a.ym.to_numpy(); day = a.day.to_numpy()
            for h in HZ: O[f"{n}|{s}|전체|{h}"] = met(a[f"r{h}"].to_numpy(), a[f"x{h}"].to_numpy(), c, day)
            for f in FL:
                if f[5] and n == "미국": continue
                k = keep(a, f)
                for h in (5, 20):
                    r = a[f"r{h}"].to_numpy(); ok = np.isfinite(r) & (k >= 0); rr, kk, d = r[ok], k[ok] == 1, day[ok]
                    if kk.sum() < 5 or (~kk).sum() < 5: continue
                    v, t = diff(rr, kk, ym[ok]); w = [diff(rr[q], kk[q], ym[ok][q])[0] for q in (d < CUT, d >= CUT)]; O[f"{n}|{s}|{f[0]}|{h}"] = [int(kk.sum()), int(len(np.unique(d[kk]))), round(float(hitr(rr[kk])), 1), round(float(hitr(rr)), 1), round(float(rr[kk].mean() - c), 2), round(float(rr.mean() - c), 2), round(float(hitr(rr[~kk])), 1), round(float(rr[~kk].mean() - c), 2), round(v, 2), round(t, 2), round(w[0], 2), round(w[1], 2)]
    return O


def choose(O):
    R = {}
    for o in O:
        q = o["①"]
        if q[0] < 60 or not (q[3] or 0) > 0 or not q[5] > 0: continue
        if o["g"] not in R or q[5] > R[o["g"]]["①"][5]: R[o["g"]] = o
    return [R[g] for g in sorted(R)]


def judge(ev, BT, picks):
    out = []
    for o in picks:
        g, s, h, f = o["g"], o["s"], o["h"], FL[o["f"]]; e = ev[(ev.g == g) & ev[s]]; a = use(e, g); v = a[~part(a, g, "①")]; ps = ["③"] if g == 0 else ["②", "③", "④"]; c = [None] * 7
        c[0] = all(o[p][0] >= 50 for p in ps); c[1] = all(o[p][1] >= o[p][2] + 2 and o[p][3] is not None and o[p][3] > o[p][4] and o[p][3] > 0 for p in ps)
        def dd(x, thr=None, hh=h): k = keep(x, f, thr); r = x[f"r{hh}"].to_numpy(); q = np.isfinite(r) & (k >= 0); return (*diff(r[q], k[q] == 1, x.ym.to_numpy()[q]), r[q][k[q] == 0], r[q][k[q] == 1], x.ym.to_numpy()[q])
        d, t, gone, _, ym = dd(v); nq = len(np.unique(ym)); p = float(stats.t.sf(t, max(nq - 1, 1))); pb = min(1., p * len(picks)); c[2] = d > 0 and pb < .05; base = BT[GR[g]]["②③④"][h][1]; gn = float(gone.mean() - COST[g]) if len(gone) else np.nan; c[3] = gn < base
        i = HZ.index(h); nb = [(f"문턱 {x}", dd(v, x)[0]) for x in f[4]] + [(f"보유 {HZ[j]}일", dd(v, None, HZ[j])[0]) for j in (i - 1, i + 1)]; c[4] = all(x[1] > 0 for x in nb); w = e[(e.w | (g == 0)) & (e.day >= WATCH0)]; dw = dd(w) if len(w) > 5 else (0., 0., [], [], []); c[5] = dw[0] > 0
        out.append({"g": GR[g], "s": s, "f": f[0], "h": h, "cells": {p: o[p] for p in ("①", "②", "③", "④", "②③④")}, "d": round(d, 3), "t": round(t, 2), "p": p, "pb": pb, "gone": round(gn, 2), "base": base, "near": [(n, round(x, 3)) for n, x in nb], "watch": [round(dw[0], 2), len(dw[2]) + len(dw[3])], "ok": [None if x is None else bool(x) for x in c]})
    return out


def besthold(T):
    """묶음 · 신호마다 ①에서 비용 뺀 하루 평균이 가장 큰 보유 기간."""
    R = {}
    for k, v in T.items():
        q = {h: v["①"][h] for h in HZ if v["①"][h] and v["①"][h][1] >= 30}
        if q: R[k] = max(q, key=lambda h: q[h][3] / h)
    return R


# ══ 계좌 ══
def deskof(names, mk, cal):
    return E.Desk("x", mk, [(t, {"x": (np.zeros(len(G["S"][t]["day"]), bool), {0: np.zeros(0, int)}, None)}, None) for t in names], cal)


def book(D, ev, km):
    """(종목 자리, 신호 자리, 보유일, 크기) → 계좌가 읽는 표. xr-lab.Desk.book과 같되 보유일이 신호마다 다를 수 있다."""
    by, T = {}, []
    for a, i, h, sz in ev: by.setdefault((a, h), {})[i] = sz
    for (a, h), L_ in by.items():
        z = G["S"][D.names[a]]; i0, e, x, v, u = E.trade(z, np.array(sorted(L_)), h, D.dv[a], None, km); c = D.cix[a]
        for j in range(len(i0)): T.append((c[e[j]], a, c[x[j]] if x[j] >= 0 else -1, v[j], u[j], E.DRAG[int(L_[i0[j]])] if z["kind"] == "주식" else 0., D.dv[a][e[j]]))
    return np.array(T, float).reshape(-1, 7)


def run(D, T, seed, slots=10):
    r = np.random.default_rng(seed).random(len(T)); q = T[np.lexsort((r, T[:, 0]))]; ent = q[:, 0].astype(np.int64); one_ = np.ones(D.nd); eq = np.zeros(D.nd)
    n, miss, io, took = E.account(D.nd, np.searchsorted(ent, np.arange(D.nd + 1)), ent, q[:, 2].astype(np.int64), np.nan_to_num(q[:, 3]), q[:, 4], q[:, 5], D.pos[q[:, 1].astype(int)], len(D.P), slots, D.P, D.V, q[:, 6], one_, one_, 0., eq); return eq, miss, io, took & (q[:, 2] >= 0), q[:, 3] - 1


UNI = [(GR[g], "KR" if g in KRG else "US", [g]) for g in range(len(GR))] + [("한국 주식 전체", "KR", [1, 2, 3, 4]), ("미국 주식 전체", "US", [6, 7])]


def acct(a):
    u, ev, holds, rule, nowatch = a; name, mk, gs = u; cal, ov, oc = G["fr"][mk]; ix = np.cumprod(ov * oc); sub = ev[ev.g.isin(gs) & (ev.g.eq(0) | ~ev.w | (not nowatch))]; names = sorted(sub.t.unique()); pos = {t: j for j, t in enumerate(names)}; D = deskof(names, mk, cal); D.panel(np.arange(len(names)))
    b = sub[sub["매수"]]; mkv = lambda e, h: [(pos[t], int(i), int(h(g) if callable(h) else h), sz) for t, i, g, sz in zip(e.t, e.i, e.g, e["size"])]; V = {"공통 5일": mkv(b, 5), "공통 20일": mkv(b, 20), f"나라별 보유 {holds[name]}일": mkv(b, holds[name])}
    rs = [r for r in rule if r["g"] in gs]
    if rs:
        o = []
        for g in gs:
            q = [r for r in rs if r["g"] == g]
            if q: r = q[0]; e = sub[(sub.g == g) & sub[r["s"]]]; e = e[keep(e, FL[r["f"]]) == 1]; o += mkv(e, r["h"])
            else: o += mkv(b[b.g == g], holds[name])
        V["나라별 조건"] = o
    per = [(2008, 2017), (2018, 2026)]; res = {"u": name + (" · 관심종목 뺌" if nowatch else ""), "ix": [[round(100 * E.span(ix, cal, *p), 2) for p in per], round(100 * E.mdd(ix), 1)], "v": {}}
    if name.startswith("코스닥"): k = same(G["ext"]["^KQ11"], cal); k = pd.Series(k).ffill().bfill().to_numpy(); res["kq"] = [[round(100 * E.span(k / k[0], cal, *p), 2) for p in per], round(100 * E.mdd(k / k[0]), 1)]
    for k, e in V.items():
        o = {"n": len(e)}
        for km, tag in ((1., ""), (2., "2")):
            T = book(D, e, km); R = [run(D, T, s) for s in range(20)]; c = np.array([[E.span(r[0], cal, *p) for p in per] + [E.mdd(r[0])] for r in R]) * 100; md = np.median(c, 0); o["cagr" + tag] = [round(x, 2) for x in md[:2]]; o["mdd" + tag] = round(md[2], 1)
            if not tag: w = np.concatenate([r[4][r[3]] for r in R]) * 100; o.update(sold=int(np.median([r[3].sum() for r in R])), miss=int(np.median([r[1] for r in R])), idle=round(float(np.median([r[2] for r in R])), 2), win=round(float((w > 0).mean() * 100), 1) if len(w) else None, avg=round(float(w.mean()), 2) if len(w) else None, lo=[round(x, 2) for x in np.percentile(c[:, :2], 10, 0)], hi=[round(x, 2) for x in np.percentile(c[:, :2], 90, 0)])
        res["v"][k] = o
    cm = [res["v"]["공통 5일"], res["v"]["공통 20일"]]
    for k, o in res["v"].items():
        if k.startswith("공통"): continue
        o["ok"] = [all(o["cagr"][i] > max(c["cagr"][i] for c in cm) for i in (0, 1)), o["mdd"] >= max(c["mdd"] for c in cm) - 3, all(o["cagr2"][i] > max(c["cagr2"][i] for c in cm) for i in (0, 1))]; o["ix"] = all(o["cagr"][i] > res["ix"][0][i] for i in (0, 1))
    return res


def clean(o): return {str(k): clean(v) for k, v in o.items()} if isinstance(o, dict) else [clean(v) for v in o] if isinstance(o, (list, tuple)) else (None if o != o else float(o)) if isinstance(o, (float, np.floating)) else int(o) if isinstance(o, np.integer) else bool(o) if isinstance(o, np.bool_) else o


def main():
    ap = argparse.ArgumentParser(); ap.add_argument("--selftest", action="store_true"); ap.add_argument("--tab", nargs="+"); ap.add_argument("--vols"); ap.add_argument("--divs"); ap.add_argument("--ext"); ap.add_argument("--out", default="."); ap.add_argument("--jobs", type=int, default=4); a = ap.parse_args(); t0 = time.time(); say = lambda *x: print(f"[{time.time() - t0:.0f}초]", *x, flush=True)
    if a.selftest: sys.exit(selftest())
    E.loadall(a.tab, pickle.load(open(a.divs, "rb"))["div"]); G.update(E.G); G["vol"] = pickle.load(open(a.vols, "rb")); G["med"] = L.month_med(G["S"])
    if not a.ext: outside(a.tab, a.out)
    G["ext"] = pickle.load(open(a.ext or os.path.join(a.out, "ext.pkl"), "rb")); ix = {0: ("KR", "069500.KS"), 2: ("US", "SPY")}; W = {}
    for q in (0, 2):
        z = next((s.ix[ix[q][1]] for s in G["tab"] if ix[q][1] in s.ix and len(s.ix[ix[q][1]]["day"]) == max(len(k.ix[ix[q][1]]["day"]) for k in G["tab"] if ix[q][1] in k.ix)), None); W[q] = (z["day"].astype(int), z["C"].astype(float))
    W[1] = G["ext"]["^KQ11"]; G["ic"] = W; G["wk"] = {q: (d, weak(c)) for q, (d, c) in W.items()}; G["br"] = breadth(); say("시장 폭", [(len(b[0]), int(b[2].min()), int(b[2].max()), f"30% 미만 {100 * (b[1] < 30).mean():.0f}%") for b in G["br"]])
    print("한국 지수 ETF", [(t, z["nm"]) for t, z in G["S"].items() if z["m"] == "KR" and z["kind"] == "일반" and t[:6] in K200 + K150]); print("그 밖의 한국 ETF", [z["nm"] for t, z in G["S"].items() if z["m"] == "KR" and z["kind"] == "일반" and t[:6] not in K200 + K150][:60])
    N = sorted(G["S"]); ch = [N[i::64] for i in range(64)]
    with mp.get_context("fork").Pool(a.jobs) as p: R = p.map(one, ch, chunksize=1)
    ev = pd.concat([r[0] for r in R if r[0] is not None], ignore_index=True); B = sum(r[1] for r in R); say("신호", len(ev), "· 관심", int(ev.w.sum()), "· 묶음", ev.g.value_counts().sort_index().tolist(), "· 이웃 해시", ev.odd.mean().round(2))
    T, BT = table(ev), basetab(B); say("표")
    for g in range(len(GR)):
        b = BT[GR[g]]["②③④"]; print(f"■ {GR[g]} 아무 날(②③④) " + " ".join(f"{h}일 {b[h][0]}%/{b[h][1]}" for h in HZ))
        for s in SIG:
            for p in ("①", "②③④", "관심종목 3년"): print(f"  {s} {p} " + " ".join(f"{h}일 {m[0]}건·{m[1]}일 {m[2]}% {m[3]:+} 초과{m[5]}" if (m := T[f'{GR[g]}|{s}'][p][h]) else f"{h}일 —" for h in (1, 3, 5, 10, 20, 60)))
    O = scan(ev); say("조건", len(O)); picks = choose(O); Jd = judge(ev, BT, picks)
    for j in Jd: print("고름", j["g"], j["s"], j["f"], j["h"], "일 |", j["cells"], "| 차이", j["d"], "t", j["t"], "보정 p", round(j["pb"], 4), "| 빠진 신호", j["gone"], "아무 날", j["base"], "| 이웃", j["near"], "| 관심", j["watch"], "|", ["○" if x else "×" for x in j["ok"][:6]])
    PO = pool(ev); fx = []
    for s in SIG:
        for h in HZ: print("전체", s, h, "한국", PO[f"한국|{s}|전체|{h}"], "미국", PO[f"미국|{s}|전체|{h}"])
        for f in FL:
            for h in (5, 20):
                kv, uv = PO.get(f"한국|{s}|{f[0]}|{h}"), PO.get(f"미국|{s}|{f[0]}|{h}"); print("조건", s, f[0], h, "| 한국", kv, "| 미국", uv); fx += [(kv[8], uv[8], kv[2] - kv[3], uv[2] - uv[3])] if kv and uv else []
    fx = np.array(fx); print("조건 효과의 한국·미국 상관: 평균", np.corrcoef(fx[:, 0], fx[:, 1])[0, 1].round(2), "적중률", np.corrcoef(fx[:, 2], fx[:, 3])[0, 1].round(2), "방향 일치", round(float((np.sign(fx[:, 0]) == np.sign(fx[:, 1])).mean() * 100), 1), "%", len(fx))
    bh = besthold(T); print("①의 가장 좋은 보유", bh); H = {GR[g]: bh.get(f"{GR[g]}|매수", 5) for g in range(len(GR))}
    for n, gs in (("한국 주식 전체", [1, 2, 3, 4]), ("미국 주식 전체", [6, 7])):
        e = ev[ev.g.isin(gs) & ~ev.w & ev["매수"] & (ev.odd == 1) & (ev.day < CUT)]; H[n] = max(HZ, key=lambda h: (np.nanmean(e[f"r{h}"]) - COST[gs[0]]) / h)
    eff = {}
    for o in O: eff[(o["g"], o["s"], o["f"], o["h"])] = o["②③④"]
    G["fr"] = {m: E.frame(m) for m in ("US", "KR")}; slim = ev[["t", "i", "g", "w", "size", *SIG, *COL]]; say("계좌 시작", H)
    with mp.get_context("fork").Pool(a.jobs) as p: AC = p.map(acct, [(u, slim, H, picks, q) for q in (False, True) for u in UNI], chunksize=1)
    for r in clean(AC):
        print(f"● {r['u']} 지수 {r['ix']} {r.get('kq', '')}")
        for k, o in r["v"].items(): print(f"   {k}: {o['cagr']} (10~90% {o['lo']}~{o['hi']}) 낙폭 {o['mdd']} 비용2배 {o['cagr2']} 판 {o['sold']} 놓침 {o['miss']} 노는 돈 {o['idle']} 승률 {o['win']} 평균 {o['avg']} {o.get('ok', '')} 지수보다 {o.get('ix', '')}")
    sub = {}
    for n, m in (("고변동", lambda e: e.sd >= 4), ("보통 변동", lambda e: e.sd < 4), ("성장 대리", lambda e: e.grow)):
        for k, gs in (("한국", [1, 2, 3, 4]), ("미국", [6, 7])):
            for s in SIG: e = ev[ev.g.isin(gs) & ev[s] & ~((ev.odd == 1) & (ev.day < CUT))]; e = e[m(e)]; sub[f"{k} {n}|{s}"] = {h: met(e[f"r{h}"].to_numpy(), e[f"x{h}"].to_numpy(), COST[gs[0]], e.day.to_numpy()) for h in HZ}
    for k, v in sub.items(): print("  ", k, clean(v[5]), clean(v[20]))
    yr = {f"{GR[g]}|{s}": {int(y): met(e.r5.to_numpy(), e.x5.to_numpy(), COST[g], e.day.to_numpy()) for y, e in ev[(ev.g == g) & ev[s]].groupby(ev.day // 10000)} for g in range(len(GR)) for s in ("매수", "황금")}
    res = clean({"table": T, "base": BT, "scan": [[o["g"], SIG.index(o["s"]), o["f"], o["h"], o["①"], o["②③④"]] for o in O], "filters": [f[0] for f in FL], "groups": GR, "picks": Jd, "pool": PO, "holds": bh, "H": H, "acct": AC, "sub": sub, "year": yr}); s = json.dumps(res, ensure_ascii=False, separators=(",", ":")); open(os.path.join(a.out, "kr.json"), "w").write(s)
    b = base64.b64encode(gzip.compress(s.encode(), 9)).decode()
    for i in range(0, len(b), 6000): print("@@kr " + b[i:i + 6000])
    say("끝", len(s) // 1024, "KB")


# ══ 시험 ══
def selftest():
    bad = 0

    def ok(n, c, *v):
        nonlocal bad; c = bool(c); bad += not c; print("통과" if c else "실패", n, *(() if c else v))
    s = (np.array([20200101, 20200103, 20200106]), np.array([1., 2., 4.])); ok("같은 날 값은 쓰지 않는다", np.array_equal(before(s, np.array([20200101, 20200103, 20200104, 20200106, 20200110])), [np.nan, 1, 2, 2, 4], equal_nan=True)); ok("거기서 하루 더 앞", np.array_equal(before(s, np.array([20200106, 20200110]), 1), [1, 2]))
    ok("거래대금 눈금", np.allclose(scale(np.array([30e8, 100e8, 500e8]), "KR"), [1, 2, 3]) and np.allclose(scale(np.array([20e6, 100e6, 500e6]), "US"), [1, 2, 3])); n = 400; r = np.random.default_rng(1)
    day = np.array([int(x.strftime("%Y%m%d")) for x in pd.bdate_range("2019-01-01", periods=n)]); C = 100 * np.exp(np.cumsum(r.normal(0, .02, n))); sig = np.zeros((n, len(X.SIG)), np.float32); on = r.random(n) < .2; sig[on, 0] = 5; sig[on, X.J["tier"]] = r.integers(1, 4, on.sum()); sig[:, X.J["rs"]] = r.random(n); sig[:, X.J["ps"]] = r.random(n)
    z = {"t": "T.KQ", "m": "KR", "kind": "주식", "day": day, "C": C, "ma20": pd.Series(C).rolling(20).mean().to_numpy(), "hi60": pd.Series(C).rolling(60, min_periods=20).max().to_numpy(), "bb": r.random(n).astype(np.float32) * 100, "sig": sig, "bad": np.zeros(n, bool), "liq": np.ones(n, bool)}
    e = {k: (day, 100 * np.exp(np.cumsum(r.normal(0, .01, n)))) for k in ("KRW=X", "EWY", "SMH", "^VIX", "^KQ11")}; G.update(ext=e, vol={"T.KQ": (day, r.integers(1000, 9000, n).astype(float))}, br=[(day, r.random(n) * 100, None)] * 3, wk={q: (day, weak(C)) for q in range(3)}, S={"T.KQ": z}); F = feats("T.KQ", z, None); c = 300
    y = {k: (v[:c] if isinstance(v, np.ndarray) else v) for k, v in z.items()}; G["ext"] = {k: (d[:c], v[:c]) for k, (d, v) in e.items()}; G["vol"] = {"T.KQ": tuple(v[:c] for v in G["vol"]["T.KQ"])}; G["br"] = [(a[:c], b[:c], None) for a, b, _ in G["br"]]; G["wk"] = {q: (day[:c], weak(C[:c])) for q in range(3)}; F2 = feats("T.KQ", y, None)
    ok("뒤 자료를 지워도 재료가 같다", all(np.allclose(F[k][:c], F2[k], equal_nan=True) for k in COL), [k for k in COL if not np.allclose(F[k][:c], F2[k], equal_nan=True)]); s4 = signals(z, {}); s5 = signals(y, {}); ok("뒤 자료를 지워도 신호가 같다", all(np.array_equal(a[:c], b) for a, b in zip(s4, s5))); ok("기회는 매수 안에 있다(켜진 첫날 기준은 따로)", s4[0].sum() > 0)
    d = pd.DataFrame({"br": [20., 30., np.nan], "hi": [-25., -20., -5.], "bb": [5., 5.1, 1.], "ax": [1., -1., np.nan]}); ok("조건 방향", keep(d, FL[0]).tolist() == [1, 0, -1] and keep(d, FL[17]).tolist() == [1, 1, 0] and keep(d, FL[18]).tolist() == [0, 0, 1] and keep(d, FL[13]).tolist() == [1, 0, 1] and keep(d, FL[19]).tolist() == [1, 0, -1] and keep(d, FL[20]).tolist() == [0, 1, -1], [keep(d, FL[q]).tolist() for q in (0, 17, 18, 13, 19, 20)])
    t = []
    for q in range(400): m = np.repeat(np.arange(40), 10); x = r.normal(0, 1, 400) + np.repeat(r.normal(0, .5, 40), 10); t.append(diff(x, r.random(400) < .4, m)[1])
    ok("조건이 아무 뜻 없으면 t가 1 안팎", .8 < np.std(t) < 1.25 and abs(np.mean(t)) < .2, np.std(t), np.mean(t)); x = r.normal(0, 1, 400); k = r.random(400) < .5; x[k] += 1; ok("차이가 있으면 잡는다", diff(x, k, np.repeat(np.arange(40), 10))[1] > 5)
    nd = 60; cal = day[:nd]; P = {}
    for j in range(14): c_ = 100 * np.exp(np.cumsum(r.normal(0, .02, nd))); P[f"N{j}"] = {"t": f"N{j}", "m": "US", "kind": "주식", "watch": None, "day": cal, "O": c_, "C": c_, "tv": np.ones(nd, bool), "bad": np.zeros(nd, bool), "_c": (np.full(nd, .001), np.full(nd, .001)), "_lm": np.full(nd, 99.)}
    G["S"] = P; E.G.update(S=P, div={}); D = deskof(sorted(P), "US", cal); D.panel(np.arange(14)); ev = [(j, int(i), 5, 3) for j in range(14) for i in r.choice(50, 4, replace=False)]; T = book(D, ev, 1.); eq, miss, io, took, v = run(D, T, 0); ok("계좌가 0보다 크고 이어진다", len(eq) == nd and (eq > .5).all() and np.isfinite(eq).all())
    D.R = [(t, None, np.full(nd, 3)) for t in D.names]; B2 = E.Desk.book(D, [(a, i, 0., 0.) for a, i, _, _ in ev], 5); ok("표가 앞 연구 도구와 같다", len(T) == len(B2["ent"]) and np.isclose(np.sort(np.nan_to_num(T[:, 3])), np.sort(B2["val"])).all() and np.isclose(np.sort(T[:, 4]), np.sort(B2["unit"])).all(), len(T), len(B2["ent"]))
    one_ = run(D, T, 0)[0]; ok("같은 순서면 같은 결과", np.array_equal(one_, eq)); print("실패", bad); return 1 if bad else 0


if __name__ == "__main__": main()
