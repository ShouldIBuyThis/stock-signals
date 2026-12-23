"""ETF 장기 저점권 매집 흔적 — 특징·결과·통계 (docs/2026-12-23-etf-bottom-accumulation.md 정의 그대로 · etf-bottom-lab.py run이 부른다)"""
import json, os, pickle, sys, time, warnings
import numpy as np, pandas as pd
warnings.filterwarnings("ignore")
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
H = [5, 10, 20, 21, 40, 60, 63, 120, 126, 252]
PER = [("탐색", 0, 201612), ("검증", 201701, 202112), ("시험", 202201, 999912)]
LOWDD = {1: -0.20, 2: -0.35, 3: -0.50}
BULLC = ["망치형", "역망치형", "잠자리형", "상승장악형", "관통형", "샛별형", "샛별십자형", "적삼병"]
CAND = ["망치형", "역망치형", "도지", "십자형", "잠자리형", "팽이형", "상승장악형", "관통형", "샛별형", "샛별십자형", "적삼병"]
sh = lambda x, k=1: np.r_[np.full(k, np.nan), x[:-k]] if len(x) > k else np.full(len(x), np.nan)
S_ = pd.Series


def rsi(x, n=14):
    d = np.diff(x, prepend=np.nan); up = S_(np.where(d > 0, d, 0.0)).ewm(alpha=1 / n, adjust=False).mean(); dn = S_(np.where(d < 0, -d, 0.0)).ewm(alpha=1 / n, adjust=False).mean()
    r = np.array(100 - 100 / (1 + up / dn.replace(0, np.nan))); r[:n] = np.nan; return r


def candles(o, h, l, c):
    """봉마다 이름 하나 — index.html todayShape()와 같은 문턱·순서(구역에 따른 이름만 빼고) + 잠자리·샛별십자."""
    n = len(c); rg = h - l; ok = rg > 0; R = np.where(ok, rg, 1); up = np.where(ok, (h - np.maximum(o, c)) / R, 0); lo = np.where(ok, (np.minimum(o, c) - l) / R, 0); bd = np.where(ok, np.abs(c - o) / R, 0)
    bull, bear = c > o, c < o; tr = np.maximum(rg, np.maximum(np.abs(h - sh(c)), np.abs(l - sh(c)))); atr = S_(tr).rolling(14).mean().to_numpy(); mid = (o + c) / 2; top, bot = np.maximum(o, c), np.minimum(o, c); out = [None] * n
    for i in range(2, n):
        if not ok[i]: continue
        q, p, t = i - 2, i - 1, i
        if bear[q] and bd[q] >= .6 and bd[p] <= .3 and top[p] <= c[q] * 1.005 and bull[t] and c[t] > mid[q]: out[i] = "샛별십자형" if bd[p] <= .1 else "샛별형"
        elif all(bull[k] and bd[k] >= .5 for k in (q, p, t)) and c[p] > c[q] and c[t] > c[p] and o[p] >= o[q] and o[t] >= o[p]: out[i] = "적삼병"
        elif bear[p] and bull[t] and o[t] <= c[p] and c[t] >= o[p] and c[t] - o[t] > o[p] - c[p]: out[i] = "상승장악형"
        elif bear[p] and bd[p] >= .5 and bull[t] and o[t] < c[p] and mid[p] < c[t] < o[p]: out[i] = "관통형"
        elif bd[t] <= .1 and lo[t] >= .6 and up[t] <= .1: out[i] = "잠자리형"
        elif bd[t] <= .1 and up[t] >= .3 and lo[t] >= .3 and atr[t] == atr[t] and rg[t] >= 1.3 * atr[t]: out[i] = "십자형"
        elif lo[t] >= .6 and bd[t] <= .3 and up[t] <= .15: out[i] = "망치형"
        elif up[t] >= .6 and bd[t] <= .3 and lo[t] <= .15: out[i] = "역망치형"
        elif bd[t] <= .1: out[i] = "도지"
        elif bd[t] <= .3 and up[t] >= .2 and lo[t] >= .2: out[i] = "팽이형"
    return np.array(out, dtype=object)


def tf_ind(o, h, l, c):
    """월봉·주봉 공통 지표"""
    s = S_(c); r = rsi(c); m = s.ewm(span=12, adjust=False).mean() - s.ewm(span=26, adjust=False).mean(); hist = np.array(m - m.ewm(span=9, adjust=False).mean()); hist[:34] = np.nan
    hh, ll = S_(h).rolling(14).max(), S_(l).rolling(14).min(); K = ((s - ll) / (hh - ll) * 100).rolling(3).mean(); D = K.rolling(3).mean(); K, D = K.to_numpy(), D.to_numpy()
    ma, sd = s.rolling(20).mean().to_numpy(), s.rolling(20).std().to_numpy(); lob = ma - 2 * sd
    return dict(rsi=r, hist=hist, gc=(hist > 0) & (sh(hist) <= 0), K=K, sgc=(K > D) & (sh(K) <= sh(D)) & (sh(K) <= 30), bbre=(c > lob) & (sh(c) <= sh(lob)), ma20=ma, lob=lob)


def anyrec(x, k): return S_(np.asarray(x, float)).rolling(k, min_periods=1).max().to_numpy() > 0


class T:
    """한 ETF — 일별 위치·결과 배열과 월말 특징"""
    def __init__(s, t, d, u, splits):
        s.t, s.u = t, u; s.dt = d.index; o, h, l, c, a, v = (d[k].to_numpy(float) for k in ("Open", "High", "Low", "Close", "Adj Close", "Volume"))
        h, l = np.maximum(h, np.maximum(o, c)), np.minimum(l, np.minimum(o, c)); s.o, s.h, s.l, s.c, s.a, s.v = o, h, l, c, a, np.nan_to_num(v); s.val = s.c * s.v; n = s.n = len(c); s.kr = t.endswith(".KS")
        R = lambda x, k, f, mp: getattr(S_(x).rolling(k, min_periods=mp), f)().to_numpy()
        s.lo52, s.hi52 = R(l, 252, "min", 252), R(h, 252, "max", 252); s.hi3, s.hi5 = R(h, 756, "max", 504), R(h, 1260, "max", 1000)
        s.d52, s.dd1, s.dd3, s.dd5 = c / s.lo52 - 1, c / s.hi52 - 1, c / s.hi3 - 1, c / s.hi5 - 1; s.pos = (c - s.lo52) / (s.hi52 - s.lo52)
        s.vmed = R(s.val, 252, "median", 252); s.liq = s.vmed >= (1e9 if s.kr else 3e6)
        s.f = {k: np.r_[a[k:] / a[:-k] - 1, np.full(k, np.nan)] if n > k else np.full(n, np.nan) for k in H}
        fw = lambda k, f: np.r_[getattr(S_(a[::-1]).rolling(k), f)().to_numpy()[::-1][1:], np.nan]
        s.mx, s.mn = fw(126, "max") / a - 1, fw(126, "min") / a - 1; s.mx252 = fw(252, "max") / a - 1
        s.hold = np.where(np.isfinite(s.mn), a * (1 + s.mn) >= R(a, 252, "min", 252) * 0.99999, np.nan)
        s.bad = np.zeros(n, bool)                                                   # 분할 배수만큼 거래대금이 튄 구간
        s.spnote = []
        for ds, r in splits:
            i = s.dt.searchsorted(pd.Timestamp(ds))
            if 25 < i < n - 5 and (r >= 1.5 or r <= 0.67):
                q = np.log(max(np.median(s.val[i:i + 20]), 1) / max(np.median(s.val[i - 20:i]), 1))
                if abs(abs(q) - abs(np.log(r))) < max(0.35, 0.3 * abs(np.log(r))) and abs(q) > np.log(1.8): s.bad[i:i + 252] = True; s.spnote.append((ds, r, round(float(np.exp(q)), 2)))
        ym = s.dt.year * 100 + s.dt.month; e = np.r_[np.flatnonzero(np.diff(ym)), n - 1]; st = np.r_[0, e[:-1] + 1]; s.ym_all = np.asarray(ym)
        s.partial = (s.dt[-1] + pd.offsets.BDay(1)).month == s.dt[-1].month; s.st_all, s.e_all = st, e
        if s.partial: e, st = e[:-1], st[:-1]
        s.e, s.st, s.ym = e, st, np.asarray(ym)[e]
        wk = np.asarray(s.dt.to_period("W-FRI").asi8); s.we = np.r_[np.flatnonzero(np.diff(wk)), n - 1]; s.ws = np.r_[0, s.we[:-1] + 1]
        if (s.dt[-1] + pd.offsets.BDay(1)).to_period("W-FRI") == s.dt[-1].to_period("W-FRI"): s.we, s.ws = s.we[:-1], s.ws[:-1]          # 덜 끝난 주는 쓰지 않는다
        g = lambda x, ss, ee, f: np.array([f(x[i:j + 1]) for i, j in zip(ss, ee)])
        s.M = dict(o=o[st], h=g(h, st, e, np.max), l=g(l, st, e, np.min), c=c[e], v=g(s.val, st, e, np.mean), q=g(s.v, st, e, np.mean), a=a[e]); s.W = dict(o=o[s.ws], h=g(h, s.ws, s.we, np.max), l=g(l, s.ws, s.we, np.min), c=c[s.we])
        s.wi, s.mi = tf_ind(*(s.W[k] for k in "ohlc")), tf_ind(*(s.M[k] for k in "ohlc")); s.wc, s.mcn = candles(*(s.W[k] for k in "ohlc")), candles(*(s.M[k] for k in "ohlc"))

    def monthly(s):
        """월말 특징 표 — 조건은 1/0/NaN(자료 부족)"""
        M, e, st, n = s.M, s.e, s.st, len(s.e); o, h, l, c, v, q = (M[k] for k in "ohlcvq"); F = dict(t=np.full(n, s.t, object), ym=s.ym, i=e); C = {}
        R = lambda x, k, f, m=None: getattr(S_(x).rolling(k, min_periods=m or k), f)().to_numpy()
        for nm, x in (("V", v), ("Q", q)):
            for a in (1, 2, 3, 6):
                ra = R(x, a, "mean")
                for b in (6, 12, 20): F[f"{nm}R{a}_{b}"] = ra / np.where(sh(R(x, b, "mean"), a) > 0, sh(R(x, b, "mean"), a), np.nan)
        vr = F["VR1_12"]; m1, m3 = c / sh(c) - 1, c / sh(c, 3) - 1; rg = np.where(h > l, h - l, np.nan); lw = (np.minimum(o, c) - l) / rg; cp = (c - l) / rg; F.update(ret1=m1, ret3=m3)
        f3 = lambda x, bad=None: np.where(np.isfinite(x if bad is None else bad), 0, np.nan)
        def put(k, cond, *need): z = np.asarray(cond, float); [z.__setitem__(~np.isfinite(y), np.nan) for y in need]; C[k] = z
        put("SURGE", vr >= 1.5, vr); put("SURGE12", vr >= 1.2, vr); put("SURGE2", vr >= 2, vr); put("SURGE3", vr >= 3, vr); sg = vr >= 1.5
        put("S_GREEN", sg & (c > o), vr); put("S_RED", sg & (c < o), vr); put("S_WICK", sg & (lw >= .4), vr); put("S_ABS", sg & (cp >= .5), vr); put("DRY", vr <= .7, vr); put("DRY6", vr <= .6, vr); put("DRY8", vr <= .8, vr)
        rs = np.zeros(n); 
        for k in range(18, n):
            w = vr[k - 6:k]; hi = [j for j in range(0, 4) if w[j] >= 1.5]; rs[k] = vr[k] >= 1.3 and any(np.nanmin(w[j + 1:]) <= 1.0 for j in hi if j + 1 < 6)
        put("RESURGE", rs > 0, vr, sh(vr, 6))
        lo52m = s.lo52[e]; newlo = l <= S_(l).rolling(12, min_periods=12).min().to_numpy() * 1.0000001; nn = 1 - anyrec(newlo, 3); r3 = R(h, 3, "max") / R(l, 3, "min") - 1; r6p = sh(R(h, 6, "max") / R(l, 6, "min") - 1, 3)
        put("NONEW", nn > 0, sh(c, 14)); put("QUIET", (r3 <= .6 * r6p) & (F["VR3_12"] >= 1.2) & (nn > 0), F["VR3_12"], r6p)
        l2, l4 = R(l, 2, "min"), sh(R(l, 4, "min"), 2); put("HL", l2 > l4, l4); keep = l2 >= l4 * .98
        # 일봉으로 계산하는 수급 대용
        dc = np.r_[0, np.diff(s.c)]; val = s.val; clv = np.where(s.h > s.l, ((s.c - s.l) - (s.h - s.c)) / np.where(s.h > s.l, s.h - s.l, 1), 0); sv = R(val, 63, "sum"); cmf = R(clv * val, 63, "sum") / np.where(sv > 0, sv, np.nan); obv = np.cumsum(np.sign(dc) * val)
        pp = lambda x: (x - R(x, 126, "min")) / np.where(R(x, 126, "max") > R(x, 126, "min"), R(x, 126, "max") - R(x, 126, "min"), np.nan); pc, po = pp(s.c)[e], pp(obv)[e]; r63 = (s.c / sh(s.c, 63) - 1)[e]; cm, cm0 = cmf[e], sh(cmf, 63)[e]
        put("OBVUP", (pc <= .25) & (po >= .5), pc, po); put("CMFPOS", (r63 < 0) & (cm > 0), cm, r63); put("CMFIMP", (r63 < 0) & (cm - cm0 >= .10), cm, cm0); F["cmf"] = cm
        ups = np.array([(val[i:j + 1][dc[i:j + 1] > 0]).sum() / max(val[i:j + 1][dc[i:j + 1] != 0].sum(), 1) for i, j in zip(st, e)]); F["upshare"] = ups; put("UPVOL", (m1 <= .03) & (ups >= .55), m1)
        sd = np.full(n, np.nan)
        for k, i in enumerate(e):
            if i < 90: continue
            x, y = slice(i - 20, i + 1), slice(i - 83, i - 20); dx, dy = dc[x] < 0, dc[y] < 0
            if dx.sum() >= 3 and dy.sum() >= 8: sd[k] = val[x][dx].mean() <= .8 * val[y][dy].mean() and s.l[x].min() >= s.l[y].min() * .98
            else: sd[k] = 0
        C["SELLDRY"] = sd
        acc = (vr >= 1.2).astype(float) + np.nan_to_num(C["UPVOL"]) + np.nan_to_num(C["OBVUP"]) + np.maximum(np.nan_to_num(C["CMFPOS"]), np.nan_to_num(C["CMFIMP"])) + np.nan_to_num(sd) + keep; acc[~np.isfinite(vr)] = np.nan; F["acc"] = acc
        for k in (2, 3, 4, 5): put(f"ACC{k}", acc >= k, acc)
        # 구조·이평
        sl, slp = c / sh(c, 3) - 1, sh(c, 3) / sh(c, 6) - 1; put("SLOW", (slp < 0) & (sl > slp), slp)
        db = np.zeros(n)
        for j in range(14, n):
            a0 = j - 8; i1 = a0 + int(np.argmin(l[a0:j - 2])); i2 = j - 2 + int(np.argmin(l[j - 2:j + 1])); mid = h[i1 + 1:i2].max() if i2 > i1 + 1 else 0; db[j] = abs(l[i2] / l[i1] - 1) <= .03 and mid >= l[i1] * 1.1 and c[j] >= l[i2] * 1.03
        put("DBOT", db > 0, sh(c, 14))
        for k, w in (("MA6", 6), ("MA12", 12)): ma = R(c, w, "mean"); put(k, (c > ma) & anyrec(sh(np.nan_to_num(c <= ma) * 1.0), 3), ma)
        d200 = R(s.c, 200, "mean")[e]; put("A200", c > d200, d200); F["dist200"] = c / d200 - 1; F["slope200"] = (R(s.c, 200, "mean") / sh(R(s.c, 200, "mean"), 63) - 1)[e]
        for w in (6, 12, 20, 60): F[f"dma{w}"] = c / R(c, w, "mean") - 1
        d600 = R(s.c, 600, "mean")[e]; F["dist120w"] = c / d600 - 1; put("SLOPEUP", F["slope200"] > 0, F["slope200"])
        # 월봉 지표
        I = s.mi; r = I["rsi"]; F["rsi"] = r
        for k in (30, 35, 40): put(f"RSI{k}", r <= k, r)
        rm = sh(S_(r).rolling(5).min().to_numpy()); put("RSIDIV", (c <= R(c, 6, "min") * 1.02) & (r > rm), rm); hi_ = I["hist"]; put("MACDSHR", (hi_ < 0) & (hi_ > sh(hi_)) & (sh(hi_) > sh(hi_, 2)), sh(hi_, 2)); put("MACDGC", anyrec(I["gc"], 2), hi_)
        put("STOOS", I["K"] <= 20, I["K"]); put("STOGC", I["sgc"], sh(I["K"], 3)); put("BBRE", I["bbre"], sh(I["lob"]))
        # 주봉(월말까지 끝난 마지막 주) — 최근 4주 안
        j = np.searchsorted(s.we, e, side="right") - 1; W, wi = s.W, s.wi; wok = wi["hist"][j]
        put("W_RSI30", anyrec(wi["rsi"] <= 30, 4)[j], wok); put("W_MACDGC", anyrec(wi["gc"], 4)[j], wok); put("W_STOGC", anyrec(wi["sgc"], 4)[j], wok); put("W_BBRE", anyrec(wi["bbre"], 4)[j], wok)
        put("W_MA20", ((W["c"] > wi["ma20"]) & anyrec(sh(np.nan_to_num(W["c"] <= wi["ma20"]) * 1.0), 4))[j], wok); kj = (S_(W["h"]).rolling(26).max() + S_(W["l"]).rolling(26).min()).to_numpy() / 2; put("W_ICHI", (W["c"] > kj)[j], kj[j]); w40 = S_(W["c"]).rolling(40).mean().to_numpy(); put("W40", (W["c"] > w40)[j], w40[j])
        for k in CAND: put("MC_" + k, s.mcn == k, sh(c, 14)); put("WC_" + k, (s.wc[j] == k), sh(c, 14))
        put("MC_반등", np.isin(s.mcn.astype(str), BULLC), sh(c, 14)); put("WC_반등", np.isin(s.wc[j].astype(str), BULLC), sh(c, 14)); F["mc"] = s.mcn; F["wc"] = s.wc[j]
        for k in ("d52", "dd1", "dd3", "dd5", "pos", "liq", "bad", "mx", "mn", "mx252", "hold"): F[k] = getattr(s, k)[e]
        for k in H: F[f"f{k}"] = s.f[k][e]
        a = s.a; t10 = np.full(n, np.nan)
        for k, i in enumerate(e):
            w = a[i + 1:i + 253] / a[i] - 1; z = np.flatnonzero(w >= .10); t10[k] = z[0] + 1 if len(z) else (999 if len(w) == 252 else np.nan)
        F["t10"] = t10; F["date"] = np.array([str(x.date()) for x in s.dt[e]], object); D = pd.DataFrame({**F, **{"c_" + k: x for k, x in C.items()}}); D = D[np.arange(n) >= 24]; return D


def flows(Z, X, log):
    """월별 실제 순유입률(%) — N-PORT(발행+재투자−환매) 우선, 없으면 ProShares 순자산/수익률로 역산. 반환 {t: DataFrame(index ym; nf, na, pub, src)}"""
    out = {}; NP = Z.get("NP"); val = []
    if NP is not None and len(NP):
        D = NP.copy(); num = lambda k: pd.to_numeric(D[k], errors="coerce"); rd = pd.to_datetime(D["REPORT_DATE"], errors="coerce", format="mixed"); fd = pd.to_datetime(D["FILING_DATE"], errors="coerce", format="mixed")
        D["_r"], D["_f"], D["_na"] = rd, fd, num("NET_ASSETS")
        for k in (1, 2, 3): D[f"_m{k}"] = num(f"SALES_FLOW_MON{k}").fillna(0) + num(f"REINVESTMENT_FLOW_MON{k}").fillna(0) - num(f"REDEMPTION_FLOW_MON{k}").fillna(0); D[f"_ok{k}"] = num(f"SALES_FLOW_MON{k}").notna() | num(f"REDEMPTION_FLOW_MON{k}").notna()
        D = D.dropna(subset=["_r", "_na"]).sort_values(["t", "_r", "_f"]).drop_duplicates(["t", "_r"], keep="last"); rc = [c for c in D.columns if "RETURN" in c.upper()]; ck = {1: [], 2: [], 3: []}
        for t, g in D.groupby("t"):
            if t not in X: continue
            x = X[t]; mr = dict(zip(x.ym, x.M["a"] / np.r_[np.nan, x.M["a"][:-1]] - 1)); rec = {}
            for _, r in g.iterrows():
                p = pd.Period(r._r, "M"); na = r._na
                for k in (3, 2, 1):
                    m = p - (3 - k); y = m.year * 100 + m.month; ret = mr.get(y)
                    if ret is None or not np.isfinite(ret) or not r[f"_ok{k}"]: break
                    prev = (na - r[f"_m{k}"]) / (1 + ret)
                    if prev <= 0: break
                    rec[y] = (100 * r[f"_m{k}"] / prev, na, r._f, "N"); na = prev
                    for c in rc:
                        if c.upper().endswith(str(k)) and pd.notna(pd.to_numeric(r[c], errors="coerce")): ck[k].append((float(r[c]), 100 * ret))
                pq = (p - 3).year * 100 + (p - 3).month
                if pq in rec: val.append(abs(na / rec[pq][1] - 1))
            if rec: out[t] = pd.DataFrame.from_dict(rec, orient="index", columns=["nf", "na", "pub", "src"]).sort_index()
        log("N-PORT 월 순서 확인(신고 월수익률과 야후 상관):", {k: round(float(np.corrcoef(np.array(v).T)[0, 1]), 3) if len(v) > 20 else None for k, v in ck.items()}, "· 역산한 전 분기 순자산 오차 중앙값", f"{np.median(val):.1%}" if val else "-")
    ps = 0; cmp_ = []
    for t, d in (Z.get("PS") or {}).items():
        try:
            dc = next(c for c in d.columns if c.strip().lower() == "date"); ac = next(c for c in d.columns if "assets" in c.lower()); s = pd.Series(pd.to_numeric(d[ac], errors="coerce").values, index=pd.to_datetime(d[dc], errors="coerce")).dropna().sort_index(); s = s[s > 0]; x = X[t]
            m = s.groupby(s.index.year * 100 + s.index.month).last(); mr = dict(zip(x.ym, x.M["a"] / np.r_[np.nan, x.M["a"][:-1]] - 1)); rec = {}; ys = list(m.index)
            for a, b in zip(ys, ys[1:]):
                if b in mr and np.isfinite(mr[b]): rec[b] = (100 * (m[b] / m[a] / (1 + mr[b]) - 1), m[b], pd.Timestamp(b // 100, b % 100, 1) + pd.offsets.MonthEnd(0) + pd.Timedelta(days=1), "P")
            P_ = pd.DataFrame.from_dict(rec, orient="index", columns=["nf", "na", "pub", "src"])
            if t in out: ov = P_.index.intersection(out[t].index); cmp_ += list(zip(P_.nf[ov], out[t].nf[ov])); P_ = pd.concat([P_[~P_.index.isin(out[t].index)], out[t]]).sort_index()
            out[t] = P_; ps += 1
        except Exception as e: log("ProShares 해석 실패", t, str(e)[:80])
    if len(cmp_) > 20: z = np.array(cmp_); log(f"ProShares와 N-PORT 월 순유입률 상관 {np.corrcoef(z.T)[0, 1]:.2f} (겹치는 {len(z)}달) · 차이 중앙값 {np.median(abs(z[:, 0] - z[:, 1])):.1f}%p")
    log(f"실제 자금 유입 자료 {len(out)}개 ETF(ProShares {ps}) · {sum(len(v) for v in out.values())}달"); return out


class Pool:
    """한 비교 집단(저점 LOW 안) — 조건별 통계와 6개월 덩어리 재표집"""
    def __init__(s, E, base, seed=11, B=1000):
        s.E = E[base].reset_index(drop=True); E = s.E; s.w = np.where(np.isfinite(E.f126), E.f126 > 0, np.nan); s.w3 = np.where(np.isfinite(E.f63), E.f63 > 0, np.nan); s.ym = E.ym.to_numpy(); s.mon = np.array([y // 100 * 12 + y % 100 for y in s.ym]); s.m0 = s.mon.min(); s.nm = s.mon.max() - s.m0 + 1
        s.cl = E.cls.astype("category").cat.codes.to_numpy(); s.per = np.select([s.ym <= 201612, s.ym <= 202112], [0, 1], 2); s.g = s.cl * 3 + s.per; s.G = s.g.max() + 1; rng = np.random.default_rng(seed); W = np.zeros((B, s.nm))
        mper = np.array([0 if (m + s.m0 - 1) // 12 <= 2016 else 1 if (m + s.m0 - 1) // 12 <= 2021 else 2 for m in range(s.nm)])
        for p in range(3):
            I = np.flatnonzero(mper == p)
            if not len(I): continue
            k = int(np.ceil(len(I) / 6))
            for b in range(B):
                for x in rng.integers(0, len(I), k): W[b, I[(x + np.arange(6)) % len(I)]] += 1
        s.W = W
        s.bidx = {}
    def _agg(s, m, w):      # (달 × 묶음) 합
        A = np.zeros((s.nm, s.G)); N = np.zeros((s.nm, s.G)); ok = m & np.isfinite(w); np.add.at(A, (s.mon[ok] - s.m0, s.g[ok]), w[ok]); np.add.at(N, (s.mon[ok] - s.m0, s.g[ok]), 1); return A, N
    def dedup(s, m, gap=3):
        out = np.zeros(len(m), bool); last = {}; t = s.E.t.to_numpy()
        for i in np.flatnonzero(m):
            if s.mon[i] - last.get(t[i], -99) >= gap: out[i] = True; last[t[i]] = s.mon[i]
        return out
    def ev(s, cond, full=False, boot=True):
        E = s.E; x = np.asarray(cond, float); av = np.isfinite(x); S = s.dedup(x == 1); r = {}
        w = s.w; ok = S & np.isfinite(w); n = int(ok.sum())
        if n < 8: return None
        Ab, Nb = s._agg(av, w); As, Ns = s._agg(S, w); rate = Ab.sum(0) / np.maximum(Nb.sum(0), 1); ex = rate[s.g]
        r["n"] = n; r["win"] = float(w[ok].mean()); r["base"] = float(ex[ok].mean()); r["d"] = r["win"] - r["base"]; r["mon"] = int(len(set(s.mon[ok]))); fam = E.fam[ok].value_counts(); r["fam"] = int(len(fam)); r["top"] = float(fam.iloc[0] / n); r["topf"] = fam.index[0]
        Ab3, Nb3 = s._agg(av, s.w3); ex3 = (Ab3.sum(0) / np.maximum(Nb3.sum(0), 1))[s.g]; o3 = S & np.isfinite(s.w3); r["win3"] = float(s.w3[o3].mean()); r["d3"] = r["win3"] - float(ex3[o3].mean())
        r["p"] = []
        for p in range(3): q = ok & (s.per == p); r["p"].append([int(q.sum()), float(w[q].mean()) if q.any() else None, float(w[q].mean() - ex[q].mean()) if q.any() else None, int(len(set(s.mon[q])))])
        C0 = av & (x == 0) & np.isfinite(w); K = s.mon * 100 + s.cl; kk, inv = np.unique(K, return_inverse=True); cs = np.bincount(inv[C0], w[C0], len(kk)); cn = np.bincount(inv[C0], minlength=len(kk)); q = ok & (cn[inv] >= 3); r["sm"] = float((w[q] - cs[inv[q]] / cn[inv[q]]).mean()) if q.sum() >= 8 else None; r["smn"] = int(q.sum())
        r["med"] = float(E.f126[ok].median()); r["mean"] = float(E.f126[ok].mean()); r["mdd"] = float(E.mn[ok].median()); bo = av & np.isfinite(w); r["bmdd"] = float(np.mean([E.mn[bo & (s.g == g)].median() for g in s.g[ok]])) if full else float(sum((ok & (s.g == g)).sum() * E.mn[bo & (s.g == g)].median() for g in np.unique(s.g[ok])) / n)
        if boot:
            rb = (s.W @ Ab) / np.maximum(s.W @ Nb, 1); dn = (s.W @ Ns); num = (s.W @ As).sum(1) - (dn * rb).sum(1); den = dn.sum(1); z = np.where(den > 0, num / np.maximum(den, 1), np.nan); z = z[np.isfinite(z)]; r["pv"] = float(((z <= 0).sum() + 1) / (len(z) + 1)); r["ci"] = [float(np.percentile(z, 5)), float(np.percentile(z, 95))]
        if full: r["full"] = summ(E[S], E)
        r["S"] = S; return r


def summ(D, E=None):
    """한 묶음의 전체 지표"""
    r = {"n": int(len(D)), "mon": int(D.ym.nunique()), "fam": int(D.fam.nunique())}
    for k in H:
        x = D[f"f{k}"].dropna(); e = D.get(f"x{k}")
        r[str(k)] = [int(len(x)), float((x > 0).mean()) if len(x) else None, float(x.mean()) if len(x) else None, float(x.median()) if len(x) else None] + ([float(e.dropna().median()) if e is not None and e.notna().any() else None, float((e.dropna() > 0).mean()) if e is not None and e.notna().any() else None])
    m = D.dropna(subset=["mx"]); r["reach"] = {str(k): float((m.mx >= k / 100).mean()) for k in (5, 10, 20, 30, 50)} if len(m) else {}; r["reach252"] = {str(k): float((D.mx252.dropna() >= k / 100).mean()) for k in (20, 50, 100)} if D.mx252.notna().any() else {}
    x = D.f126.dropna(); r["payoff"] = float(x[x > 0].mean() / -x[x <= 0].mean()) if (x > 0).any() and (x <= 0).any() else None; r["mdd"] = float(m.mn.median()) if len(m) else None; r["hold"] = float(m.hold.mean()) if len(m) else None; r["turn"] = float(((m.f126 > 0) & (m.hold > 0)).mean()) if len(m) else None
    t = D.t10.dropna(); r["t10"] = float(t.median()) if len(t) else None; return r


def bh(p, q=.10):
    p = np.array(p); o = np.argsort(p); m = len(p); th = q * np.arange(1, m + 1) / m; k = np.flatnonzero(p[o] <= th); out = np.zeros(m, bool)
    if len(k): out[o[:k[-1] + 1]] = True
    return out


# ══════════════ 실행 ══════════════
VOLS = ["SURGE", "SURGE2", "RSURGE", "S_GREEN", "S_RED", "S_WICK", "S_ABS", "DRY", "RESURGE", "QUIET", "OBVUP", "CMFPOS", "CMFIMP", "UPVOL", "SELLDRY", "ACC3", "ACC4"]
P1 = ["SURGE", "RSURGE", "S_ABS", "S_WICK", "RESURGE", "QUIET", "OBVUP", "CMFPOS", "CMFIMP", "UPVOL", "SELLDRY", "ACC3"]      # 조합용 12개(고정)
P2 = ["NONEW", "HL", "DBOT", "SLOW", "MA6", "MA12", "A200", "W40", "RSI30", "RSI35", "RSI40", "RSIDIV", "MACDSHR", "MACDGC", "STOOS", "STOGC", "BBRE", "W_RSI30", "W_MACDGC", "W_STOGC", "W_BBRE", "W_MA20",
      "W_ICHI", "MC_반등", "WC_반등", "TNXDN", "LIQUP", "VIX25", "SPYUP"]
NM = dict(SURGE="거래대금 1.5배↑", SURGE12="거래대금 1.2배↑", SURGE2="거래대금 2배↑", SURGE3="거래대금 3배↑", RSURGE="다른 ETF보다 1.5배↑ 급증", S_GREEN="급증 양봉", S_RED="급증 음봉", S_WICK="급증+긴 아랫꼬리", S_ABS="급증+위쪽 마감", DRY="거래 고갈(0.7배↓)",
          RESURGE="급증→감소→재증가", QUIET="조용한 박스+거래 증가", OBVUP="OBV 버팀", CMFPOS="하락 중 CMF 플러스", CMFIMP="하락 중 CMF 개선", UPVOL="오른 날 거래 우세", SELLDRY="매도 압력 둔화", ACC2="매집 흔적 2개↑", ACC3="매집 흔적 3개↑", ACC4="매집 흔적 4개↑", ACC5="매집 흔적 5개↑",
          NONEW="3개월 신저가 없음", HL="저점 높임", DBOT="쌍바닥", SLOW="하락 둔화", MA6="6개월선 회복", MA12="12개월선 회복", A200="200일선 위", W40="40주선 위", RSI30="월 RSI 30↓", RSI35="월 RSI 35↓", RSI40="월 RSI 40↓", RSIDIV="월 RSI 상승 다이버전스", MACDSHR="월 MACD 음수 축소",
          MACDGC="월 MACD 골든", STOOS="월 스토캐스틱 과매도", STOGC="월 스토캐스틱 골든", BBRE="월 볼밴 하단 재진입", W_RSI30="주 RSI 30↓", W_MACDGC="주 MACD 골든", W_STOGC="주 스토캐스틱 골든", W_BBRE="주 볼밴 하단 재진입", W_MA20="20주선 회복", W_ICHI="주 일목 기준선 위",
          TNXDN="10년 금리 3개월 하락", LIQUP="순유동성 증가", VIX25="VIX 25↑", SPYUP="S&P500 200일선 위", SLOPEUP="200일선 상승", NF1="그달 순유입 5%↑", NF3="3개월 순유입 10%↑", OUT3="3개월 순유출 5%↑", RNF3="공개된 분기 순유입 10%↑", ROUT3="공개된 분기 순유출 5%↑",
          PMMSDN="모기지 금리 하락", STUP="착공 개선", PEUP="허가 개선", SOUP="신규주택 판매 개선", **{"MC_반등": "월봉 반등 캔들", "WC_반등": "주봉 반등 캔들"}, **{"MC_" + k: "월봉 " + k for k in CAND}, **{"WC_" + k: "주봉 " + k for k in CAND})
NEI = dict(SURGE=["SURGE12", "SURGE2"], SURGE2=["SURGE", "SURGE3"], ACC3=["ACC2", "ACC4"], ACC4=["ACC3", "ACC5"], DRY=["DRY6", "DRY8"], RSI35=["RSI30", "RSI40"], RSURGE=["RSURGE12", "RSURGE2"])


def rnd(x):
    if isinstance(x, dict): return {str(k): rnd(v) for k, v in x.items() if k != "S"}
    if isinstance(x, (list, tuple, np.ndarray)): return [rnd(v) for v in x]
    if isinstance(x, (np.integer,)): return int(x)
    if isinstance(x, (float, np.floating)): return None if not np.isfinite(x) else round(float(x), 4)
    if isinstance(x, (np.bool_,)): return bool(x)
    return x


def run(dst, U, args):
    t0 = time.time(); log = lambda *a: print(*a, flush=True); Z = pickle.load(open(os.path.join(dst, "etf.pkl"), "rb")); P = Z["P"]; OUT = {}
    X = {t: T(t, P[t], U[t], Z["SP"].get(t, [])) for t in U if t in P and len(P[t]) >= 600}; spn = {t: x.spnote for t, x in X.items() if x.spnote}
    log(f"ETF {len(X)}개 · {time.time() - t0:.0f}초 · 분할 전후 거래대금이 배수만큼 튄 의심 {spn}"); FL = flows(Z, X, log)
    E = pd.concat([x.monthly() for x in X.values()], ignore_index=True); E["cls"] = E.t.map(lambda t: U[t]["cls"]); E["lev"] = E.t.map(lambda t: abs(U[t]["lev"])); E["fam"] = E.t.map(lambda t: U[t]["fam"])
    # 같은 달·분류 중앙값 대비 급증
    med = E[E.liq].groupby(["cls", "ym"]).VR1_12.median(); cnt = E[E.liq].groupby(["cls", "ym"]).VR1_12.count(); med = med[cnt >= 5]; mm = pd.Series(list(zip(E.cls, E.ym))).map(med).to_numpy(float); E["rvr"] = E.VR1_12 / mm
    for k, th in (("RSURGE12", 1.2), ("RSURGE", 1.5), ("RSURGE2", 2.0)): E["c_" + k] = np.where(np.isfinite(E.rvr), E.rvr >= th, np.nan)
    # 기초(또는 시장) 대비 초과
    def ser(t): return pd.Series(X[t].a, index=X[t].dt)
    BASE = {t: (U[t].get("base") or ("069500.KS" if t.endswith(".KS") else "SPY")) for t in X}; cache = {}
    def bret(t, i, k):
        b = BASE[t]; b = b if b in X else ("069500.KS" if t.endswith(".KS") else "SPY")
        if (t, b) not in cache: cache[(t, b)] = ser(b).reindex(X[t].dt, method="ffill").to_numpy()
        z = cache[(t, b)]; return z[i + k] / z[i] - 1 if i + k < len(z) else np.nan
    for k in (21, 63, 126, 252): E[f"x{k}"] = [f - bret(t, i, k) if np.isfinite(f) else np.nan for t, i, f in zip(E.t, E.i, E[f"f{k}"])]
    bd = {(t, y): d for t, y, d in zip(E.t, E.ym, E.dd3)}; E["bdd3"] = [bd.get((BASE[t], y), np.nan) if U[t]["cls"] in ("USL", "KRL") else np.nan for t, y in zip(E.t, E.ym)]
    # 거시(그날까지 공개된 값)
    dts = pd.to_datetime(E.date); at = lambda s, d: s.reindex(d, method="ffill").to_numpy(float); D_ = pd.DatetimeIndex(dts); tnx, vix = P["^TNX"]["Close"], P["^VIX"]["Close"]; spy = X["SPY"]
    E["c_TNXDN"] = (at(tnx, D_) - at(tnx, D_ - pd.Timedelta(days=91)) <= -.30) * 1.0; E["c_VIX25"] = (at(vix, D_) >= 25) * 1.0; s2 = pd.Series(spy.c, index=spy.dt); E["c_SPYUP"] = (at(s2, D_) > at(s2.rolling(200).mean(), D_)) * 1.0
    try:
        L = json.load(open(os.path.join(ROOT, "backtest/liquidity.json")))["weekly"]; nl = pd.Series(L["nl"], index=pd.to_datetime(L["d"])).dropna().astype(float); g = at(nl, D_ - pd.Timedelta(days=2)); g0 = at(nl, D_ - pd.Timedelta(days=93)); E["c_LIQUP"] = np.where(np.isfinite(g) & np.isfinite(g0), g > g0, np.nan)
    except Exception as e: log("유동성 실패", e); E["c_LIQUP"] = np.nan
    MA = Z["MA"]; home = E.fam == "HOME"
    if "pmms" in MA: E["c_PMMSDN"] = np.where(home, at(MA["pmms"], D_) < at(MA["pmms"], D_ - pd.Timedelta(days=91)), np.nan)
    for k, nm in (("starts", "STUP"), ("permits", "PEUP"), ("sold", "SOUP")):
        if k in MA:
            s = MA[k].astype(float); y = s.rolling(3).mean(); y = y / y.shift(12) - 1; d1 = D_.to_period("M").to_timestamp(); a1, a4 = at(y, d1 - pd.DateOffset(months=1)), at(y, d1 - pd.DateOffset(months=4)); E["c_" + nm] = np.where(home & np.isfinite(a1) & np.isfinite(a4), a1 > a4, np.nan)
    # 실제 자금 유입
    nf, nf3, rt = np.full(len(E), np.nan), np.full(len(E), np.nan), np.full(len(E), np.nan)
    for t, ix in E.groupby("t").indices.items():
        if t not in FL: continue
        f = FL[t]; d = f.nf.to_dict(); pb = f.pub.to_dict(); prev = lambda y, k: (lambda m: m // 12 * 100 + m % 12 + 1)(y // 100 * 12 + y % 100 - 1 - k)
        for r in ix:
            y = int(E.ym.iat[r]); z = [d.get(prev(y, k)) for k in range(3)]
            if z[0] is not None: nf[r] = z[0]
            if None not in z: nf3[r] = 100 * (np.prod([1 + q / 100 for q in z]) - 1)
            now = dts.iat[r]
            for k in range(0, 9):                                # 신호일에 이미 공개된 가장 최근 3개월 묶음
                w = [prev(y, k + j) for j in range(3)]
                if all(q in d and pb[q] <= now for q in w): rt[r] = 100 * (np.prod([1 + d[q] / 100 for q in w]) - 1); break
    E["nf"], E["nf3"], E["rt3"] = nf, nf3, rt; cc = lambda x, f: np.where(np.isfinite(x), f(x), np.nan)
    E["c_NF1"], E["c_NF3"], E["c_OUT3"], E["c_RNF3"], E["c_ROUT3"] = cc(nf, lambda x: x >= 5), cc(nf3, lambda x: x >= 10), cc(nf3, lambda x: x <= -5), cc(rt, lambda x: x >= 10), cc(rt, lambda x: x <= -5)
    ok = E.liq & ~E.bad & np.isfinite(E.d52) & np.isfinite(E.dd3); thr = E.lev.map(LOWDD).fillna(-.2); E["low"] = ok & (E.d52 <= .20) & (E.dd3 <= thr); low10 = ok & (E.d52 <= .10) & (E.dd3 <= thr); low30 = ok & (E.d52 <= .30) & (E.dd3 <= thr)
    us = E.cls.isin(["US1", "USL"]); kr = E.cls.isin(["KR1", "KRL"]); log(f"월 표본 {len(E)} · 유효 {int(ok.sum())} · 저점 LOW {int(E.low.sum())} (미국 {int((E.low & us).sum())} · 한국 {int((E.low & kr).sum())}) · {time.time() - t0:.0f}초")
    OUT["meta"] = dict(n=len(E), etf=E.groupby("cls").t.nunique().to_dict(), low=E[E.low].groupby("cls").size().to_dict(), lowmon=E[E.low].groupby("cls").ym.nunique().to_dict(), span=[int(E.ym.min()), int(E.ym.max())], split=spn, flow_etf=len(FL))
    # ① 기준선: 아무 달 vs 저점
    OUT["basic"] = {}
    for c in ("US1", "USL", "KR1", "KRL", "INV"):
        for nm, m in (("전체", ok), ("저점", E.low)):
            for p, a, b in PER + [("합계", 0, 999912)]:
                q = m & (E.cls == c) & (E.ym >= a) & (E.ym <= b)
                if q.sum() >= 15: OUT["basic"][f"{c}|{nm}|{p}"] = summ(E[q])
    # ② 위치 격자
    G = {}; b52 = [(-1, .05), (.05, .10), (.10, .20), (.20, 9)]; bdd = [(-.2, 1), (-.3, -.2), (-.4, -.3), (-.5, -.4), (-.6, -.5), (-.7, -.6), (-.8, -.7), (-2, -.8)]
    for c in ("US1", "USL", "KR1"):
        for col in ("dd3", "dd1", "dd5"):
            for i, (a, b) in enumerate(b52):
                for j, (x, y) in enumerate(bdd):
                    q = ok & (E.cls == c) & (E.d52 > a) & (E.d52 <= b) & (E[col] > x) & (E[col] <= y); w = E.f126[q].dropna(); w3 = E.f63[q].dropna()
                    if len(w) >= 10: G[f"{c}|{col}|{i}|{j}"] = [len(w), int(E.ym[q].nunique()), float((w > 0).mean()), float(w.median()), float((w3 > 0).mean()), float(E.mn[q].median())]
    OUT["grid"] = G
    q0 = E.low & (E.cls == "USL") & np.isfinite(E.bdd3); OUT["basedd"] = {f"{a}~{b}": summ(E[q0 & (E.bdd3 > b) & (E.bdd3 <= a)]) for a, b in ((0, -.15), (-.15, -.25), (-.25, -.40), (-.40, -1)) if (q0 & (E.bdd3 > b) & (E.bdd3 <= a)).sum() >= 10}
    for k in ("slope200", "dma12", "dma60", "dist120w"):      # 이평 위치·기울기 3분위(분류 안)
        z = E[E.low & us].copy(); z["q"] = z.groupby("cls")[k].transform(lambda s: pd.qcut(s.rank(method="first"), 3, labels=False) if s.notna().sum() > 30 else np.nan); OUT.setdefault("matert", {})[k] = [summ(z[z.q == v]) for v in (0, 1, 2)]
    # ③ 조건 전수(미국)
    PU = Pool(E, E.low & us); P10, P30 = Pool(E, low10 & us, B=1), Pool(E, low30 & us, B=1); C = lambda p, k: p.E["c_" + k].to_numpy(float) if "c_" + k in p.E else np.full(len(p.E), np.nan)
    single = [k[2:] for k in E.columns if k.startswith("c_")]; R = {}
    def judge(key, r, fdr):
        f = []; p = r["p"]; c1 = all(x[0] >= 15 and x[3] >= 5 and x[2] >= 0 for x in p); c2 = p[2][0] >= 15 and p[2][1] >= .55 and p[2][2] >= .03; c3 = r["sm"] is not None and r["sm"] >= 0; c4 = all(x is not None and x >= 0 for x in r["nei"]); c5 = r["top"] <= .25; c7 = r["mdd"] >= r["bmdd"] - .03
        r["crit"] = [c1, c2, c3, c4, c5, fdr, c7]; r["mark"] = "통과" if all(r["crit"]) else "탈락" if p[2][0] >= 8 and p[2][2] is not None and p[2][2] <= 0 else "방향만" if all(x[2] is None or x[2] >= 0 for x in p) and p[2][0] >= 8 else "보류"
    def one(ks):
        a = lambda p, kk: np.logical_and.reduce([C(p, k) == 1 for k in kk]) * 1.0 + np.where(np.logical_or.reduce([~np.isfinite(C(p, k)) for k in kk]), np.nan, 0)
        r = PU.ev(a(PU, ks))
        if r is None: return None
        ne = []
        for p in (P10, P30): z = p.ev(a(p, ks), boot=False); ne.append(None if z is None else z["d"])
        for i, k in enumerate(ks):
            for k2 in NEI.get(k, []): z = PU.ev(a(PU, [*ks[:i], k2, *ks[i + 1:]]), boot=False); ne.append(None if z is None else z["d"])
        ne = [x for x in ne if x is not None] or [None]; r["nei"] = ne; r["win_nei"] = None; return r
    for k in single: r = one([k]); R[k] = r if r else R.get(k)
    for a in P1:
        for b in P2: R[a + "+" + b] = one([a, b])
    R = {k: v for k, v in R.items() if v}; ks = list(R); fd = bh([R[k]["pv"] for k in ks]); [judge(k, R[k], bool(x)) for k, x in zip(ks, fd)]
    from collections import Counter
    log(f"조건 {len(ks)}개(단일 {sum('+' not in k for k in ks)}) · {time.time() - t0:.0f}초 · 판정 {dict(Counter(R[k]['mark'] for k in ks))} · FDR 통과 {int(fd.sum())} · p<0.05 {sum(R[k]['pv'] < .05 for k in ks)}(우연 기대 {.05 * len(ks):.0f})"); OUT["cond"] = {k: {kk: v for kk, v in R[k].items() if kk not in ("S", "full")} for k in ks}
    # 거래량 배율 격자
    VG = {}
    for nm in ("V", "Q"):
        for a in (1, 2, 3, 6):
            for b in (6, 12, 20):
                x = PU.E[f"{nm}R{a}_{b}"].to_numpy(float)
                for th in (1.2, 1.5, 2.0, 3.0):
                    r = PU.ev(np.where(np.isfinite(x), x >= th, np.nan), boot=False)
                    if r: VG[f"{nm}|{a}|{b}|{th}"] = [r["n"], r["mon"], r["win"], r["d"], r["d3"], [q[2] for q in r["p"]], r["sm"]]
    OUT["vgrid"] = VG
    # ④ 용량 반응 · 분류별 · 연도별 · 국면별
    OUT["dose"] = {c: [dict(k=k, **summ(E[E.low & m & (E.acc == k)])) for k in range(7) if (E.low & m & (E.acc == k)).sum() >= 8] for c, m in (("US", us), ("US1", E.cls == "US1"), ("USL", E.cls == "USL"), ("KR", kr))}
    sub = {}; pools = dict(US1=E.low & (E.cls == "US1"), USL=E.low & (E.cls == "USL"), KR=E.low & kr)
    for c, m in pools.items():
        if m.sum() < 40: continue
        p = Pool(E, m, B=400)
        for k in single: r = p.ev(C(p, k)); sub[f"{c}|{k}"] = {kk: r[kk] for kk in ("n", "mon", "win", "d", "d3", "sm", "pv", "p", "med", "mdd")} if r else None
    OUT["sub"] = {k: v for k, v in sub.items() if v}
    z = PU.E; OUT["year"] = {}; OUT["regime"] = {}
    for k in ("SURGE", "RSURGE", "ACC3", "S_WICK", "RESURGE", "SELLDRY", "UPVOL"):
        if k not in R: continue
        S = R[k]["S"]; d = z[S]; OUT["year"][k] = {int(y): [int(g.f126.notna().sum()), float((g.f126.dropna() > 0).mean()) if g.f126.notna().any() else None] for y, g in d.groupby(d.ym // 100)}; OUT["regime"][k] = {nm: [int(q.f126.notna().sum()), float((q.f126.dropna() > 0).mean()), float((w.f126.dropna() > 0).mean())] for nm, q, w in (("S&P500 200일선 위", d[d.c_SPYUP == 1], z[z.c_SPYUP == 1]), ("아래", d[d.c_SPYUP == 0], z[z.c_SPYUP == 0])) if q.f126.notna().sum() >= 8}
    OUT["year"]["기준"] = {int(y): [int(g.f126.notna().sum()), float((g.f126.dropna() > 0).mean()) if g.f126.notna().any() else None] for y, g in z.groupby(z.ym // 100)}
    # 상위 20 · 전체 지표
    rank = {"통과": 0, "방향만": 1, "보류": 2, "탈락": 3}; big = [k for k in ks if R[k]["n"] >= 30 and R[k]["mon"] >= 10]; top = sorted(big, key=lambda k: (rank[R[k]["mark"]], -(R[k]["p"][2][2] or -9) if R[k]["p"][2][0] >= 15 else 9, -R[k]["d"]))[:20]; tv = [k for k in big if R[k]["p"][0][0] + R[k]["p"][1][0] >= 30]
    dtv = lambda k: sum(x[0] * x[2] for x in R[k]["p"][:2] if x[0]) / sum(x[0] for x in R[k]["p"][:2] if x[0]); best = max(tv, key=dtv); OUT["top"] = top; OUT["best_tv"] = best; keep = list(dict.fromkeys(top + [best] + VOLS + ["NF1", "NF3", "OUT3", "RNF3", "ROUT3"])); OUT["full"] = {k: summ(z[R[k]["S"]]) for k in keep if k in R}
    ev = lambda d: [[r.t, int(r.ym), r.date, *[rnd(r[c]) for c in ("f21", "f63", "f126", "f252", "mn", "mx", "hold", "d52", "dd3", "VR1_12", "acc", "nf")]] for _, r in d.iterrows()]; OUT["events"] = {k: ev(z[R[k]["S"]]) for k in list(dict.fromkeys(top[:5] + [best, "SURGE", "ACC4", "RESURGE", "S_WICK", "S_ABS", "NF3"])) if k in R}
    # 월봉 캔들 × 구역(저점 조건 없이 52주 범위 3등분)
    CZ = {}
    for c in CAND + ["반등"]:
        for pre in ("MC_", "WC_"):
            for zn, a, b in (("하단", -1, 1 / 3), ("중단", 1 / 3, 2 / 3), ("상단", 2 / 3, 9)):
                m = ok & us & (E.pos > a) & (E.pos <= b); d, w = E[m & (E["c_" + pre + c] == 1)], E[m]
                if d.f126.notna().sum() >= 15: br = w.groupby("cls").f126.apply(lambda s: (s.dropna() > 0).mean()); CZ[f"{pre}{c}|{zn}"] = [int(d.f126.notna().sum()), int(d.ym.nunique()), float((d.f126.dropna() > 0).mean()), float(d[d.f126.notna()].cls.map(br).mean()), float((d.f63.dropna() > 0).mean())]
    OUT["candle_zone"] = CZ
    # ⑤ 거래량이 정말 매집이었나 — 실제 순유입과 대조
    q = us & E.liq & ~E.bad & np.isfinite(E.nf); F1 = {}
    for zn, m in (("전체", q), ("저점", q & E.low)):
        d = E[m]; F1[zn] = dict(n=len(d), corr_vr=float(d.nf.clip(-60, 60).corr(np.log(d.VR1_12), method="spearman")), corr_ret=float(d.nf.clip(-60, 60).corr(d.ret1, method="spearman")), base=[float((d.nf > 0).mean()), float(d.nf.median())])
        for k in VOLS + ["NONEW", "HL", "MC_반등", "RSI30"]:
            g = d[d["c_" + k] == 1].nf
            if len(g) >= 10: F1[zn][k] = [int(len(g)), float((g > 0).mean()), float(g.median()), float((g >= 5).mean())]
        for c in ("US1", "USL"): g = d[(d.cls == c)]; F1[zn][c] = [int(len(g)), float((g.nf > 0).mean()), float(g.nf.median()), float(g.nf.clip(-60, 60).corr(np.log(g.VR1_12), method="spearman")), float(g.nf.clip(-60, 60).corr(g.ret1, method="spearman"))]
    OUT["flowproxy"] = F1; OUT["flowdose"] = {}
    for col in ("nf3", "rt3"):
        for c in ("US1", "USL"): OUT["flowdose"][f"{col}|{c}"] = [dict(a=a, b=b, **summ(E[m])) for a, b in ((-999, -10), (-10, -3), (-3, 3), (3, 10), (10, 30), (30, 9999)) for m in [E.low & (E.cls == c) & (E[col] > a) & (E[col] <= b)] if m.sum() >= 10]
    # ⑤-2 바닥 해부(사후 설명 · 문서 §11)
    AN = {c: {} for c in ("US1", "USL")}; need = {1: .20, 2: .35, 3: .50}; keys = VOLS + ["NONEW", "HL", "DBOT", "SLOW", "RSI30", "RSI35", "RSIDIV", "MACDSHR", "STOGC", "BBRE", "MA6", "MC_반등", "WC_반등", "W_STOGC", "W_MACDGC", "VIX25", "NF1", "NF3", "OUT3"]; TB = []; cnt_ = {}
    for t, g in E[us].groupby("t"):
        x = X[t]; ml = x.M["l"]; off = len(ml) - len(g); lo_, i0 = g.low.to_numpy(), np.arange(len(g)) + off; dd = (g.dd3 <= LOWDD[abs(U[t]["lev"])]).to_numpy() & g.liq.to_numpy() & ~g.bad.to_numpy(); mxx = g.mx252.to_numpy(); A = {k: g["c_" + k].to_numpy(float) for k in keys if "c_" + k in g}; c = U[t]["cls"]
        for r in range(len(g) - 2):
            m = i0[r]
            if not dd[r] or m < 12 or m + 12 >= len(ml): continue
            tb = ml[m] <= ml[m - 12:m + 13].min() * 1.0000001 and np.isfinite(mxx[r]) and mxx[r] >= need[abs(U[t]["lev"])]
            if not tb and not lo_[r]: continue
            cnt_.setdefault(c, [0, 0])[0 if tb else 1] += 1
            if tb: TB.append([t, int(g.ym.iat[r]), rnd(g.dd3.iat[r]), rnd(mxx[r]), rnd(g.VR1_12.iat[r]), rnd(g.nf.iat[r]), rnd(np.nansum(g.nf.to_numpy()[r:r + 3]) if np.isfinite(g.nf.to_numpy()[r:r + 3]).all() else np.nan), "|".join(k for k in keys if k in A and np.nanmax(np.r_[A[k][r:r + 3], 0]) == 1)])
            for k, v in A.items():
                w = v[r:r + 3]
                if np.isfinite(w).any(): q = AN[c].setdefault(k, [0, 0, 0, 0]); q[0 if tb else 2] += int(np.nanmax(w) == 1); q[1 if tb else 3] += 1
    OUT["anatomy"] = dict(cnt=cnt_, tab=AN, bottoms=TB)
    # ⑥ 진행 중인 달
    PM = {}; cur = {}
    for t, x in X.items():
        if U[t]["cls"] not in ("US1", "USL"): continue
        st, e, ym = x.st_all, x.e_all, x.ym_all[x.e_all]; cv = np.r_[0, np.cumsum(x.val)]
        for K in (10, 16):
            z_ = np.array([cv[min(a + K, b + 1)] - cv[a] for a, b in zip(st, e)]); L_ = e - st + 1
            for m in range(24, len(e)):
                i = st[m] + K - 1; last = m == len(e) - 1 and x.partial
                if L_[m] < K or i >= x.n: continue
                r = z_[m] / np.mean(z_[m - 12:m])
                if last: cur.setdefault(t, {})[K] = r; continue
                if not (x.liq[i] and not x.bad[i] and x.d52[i] <= .20 and x.dd3[i] <= LOWDD[abs(U[t]["lev"])]): continue
                mv = x.M["v"]; fin = mv[m] / np.mean(mv[m - 12:m]) if m < len(mv) else np.nan; PM.setdefault(K, []).append((r, fin, x.f[63][i], x.f[126][i], ym[m]))
    OUT["partial"] = {}
    for K, v in PM.items():
        d = pd.DataFrame(v, columns=["r", "fin", "f63", "f126", "ym"]).dropna(subset=["fin"]); w = lambda g: [int(len(g)), int(g.ym.nunique()), float((g.f63.dropna() > 0).mean()), float((g.f126.dropna() > 0).mean())] if len(g) >= 8 else [int(len(g))]; a = d[d.r >= 1.5]
        OUT["partial"][K] = dict(signals=int(len(a)), kept=float((a.fin >= 1.5).mean()) if len(a) else None, late=int(((d.r < 1.5) & (d.fin >= 1.5)).sum()), all=w(d), pre=w(a), keep=w(a[a.fin >= 1.5]), fade=w(a[a.fin < 1.5]))
    OUT["cur_partial"] = {t: cur.get(t) for t in ("NAIL", "ITB", "XHB", "SOXL", "TQQQ", "LABU", "FAS", "UYG")}
    # ⑦ 네 묶음 비교(강한매수 자료가 있는 기간 · 미국)
    def at_days(rows, extra=None):
        D = []
        for t, i in rows:
            x = X[t]; w = x.a[i + 1:i + 253] / x.a[i] - 1; z_ = np.flatnonzero(w >= .10); D.append(dict(t=t, i=i, date=str(x.dt[i].date()), ym=int(x.ym_all[i]), cls=U[t]["cls"], fam=U[t]["fam"], mx=x.mx[i], mn=x.mn[i], mx252=x.mx252[i], hold=x.hold[i], t10=z_[0] + 1 if len(z_) else (999 if len(w) == 252 else np.nan), low=bool(x.d52[i] <= .2 and x.dd3[i] <= LOWDD[abs(U[t]["lev"])]), **{f"f{k}": x.f[k][i] for k in H}, **{f"x{k}": x.f[k][i] - bret(t, i, k) if np.isfinite(x.f[k][i]) else np.nan for k in (21, 63, 126, 252)}))
        return pd.DataFrame(D)
    sbp = os.path.join(dst, "sb.json")
    if os.path.exists(sbp):
        SB = pd.DataFrame(json.load(open(sbp)), columns=["t", "d", "ph", "sb", "rev", "gr"]); SB = SB[SB.t.isin(X)]; y0 = int(SB.d.min()[:4]) * 100 + int(SB.d.min()[5:7]) + 1; sbd = {}; rows, rows_all = [], []
        for t, g in SB[SB.sb == 1].groupby("t"):
            x = X[t]; ii = np.sort(x.dt.get_indexer(pd.to_datetime(g.d))); ii = ii[ii >= 0]; ii = ii[x.liq[ii] & ~x.bad[ii]]; sbd[t] = ii; last = -99
            for i in ii:
                if i - last >= 10: rows.append((t, i)); last = i
        g1 = at_days(rows); base_all = E[ok & us & (E.ym >= y0)]; base_low = E[E.low & us & (E.ym >= y0)]
        def exp(D, B):
            pr = lambda y: 0 if y <= 201612 else 1 if y <= 202112 else 2; b = B.dropna(subset=["f126"]).groupby(["cls", B.ym.map(pr)]).agg(w1=("f21", lambda s: (s > 0).mean()), w3=("f63", lambda s: (s > 0).mean()), w6=("f126", lambda s: (s > 0).mean())); r = D.dropna(subset=["f126"]); k = [(c, pr(y)) for c, y in zip(r.cls, r.ym)]; k = [q for q in k if q in b.index]; return [float(b.loc[k][c].mean()) for c in ("w1", "w3", "w6")] if k else None
        def grp(D): return dict(**summ(D), all=exp(D, base_all), lowb=exp(D, base_low), per=[[int(q.f126.notna().sum()), float((q.f126.dropna() > 0).mean()) if q.f126.notna().any() else None, float((q.f63.dropna() > 0).mean()) if q.f63.notna().any() else None] for _, a, b in PER for q in [D[(D.ym >= a) & (D.ym <= b)]]], lev={c: [int((D.cls == c).sum()), float((D[D.cls == c].f126.dropna() > 0).mean()) if D[D.cls == c].f126.notna().any() else None] for c in ("US1", "USL")}, top=[str(D.fam.value_counts().index[0]), float(D.fam.value_counts(normalize=True).iloc[0])] if len(D) else None)
        CMP = {"G1 강한매수 단독": grp(g1), "G1L 저점에서 뜬 강한매수": grp(g1[g1.low])}; EV = {"G1L": g1[g1.low]}
        for nm, k in (("거래대금 급증", "SURGE"), ("매집 흔적 3개↑", "ACC3"), ("탐색+검증 1위 " + "+".join(NM.get(q, q) for q in best.split("+")), best)):
            if k not in R: continue
            d = z[R[k]["S"] & (z.ym >= y0).to_numpy()]; CMP[f"G2 월봉 단독 · {nm}"] = grp(d); r3, r4 = [], []
            for t, i in zip(d.t, d.i):
                x = X[t]; j0 = np.searchsorted(x.we, i, side="right"); hit = next((j for j in range(j0, min(j0 + 4, len(x.we))) if x.we[j] <= i + 21 and (x.wc[j] in BULLC or x.wi["sgc"][j])), None)
                if hit is not None: r3.append((t, int(x.we[hit])))
                s_ = sbd.get(t, np.array([], int)); s_ = s_[(s_ >= i) & (s_ <= i + 20)]
                if len(s_): r4.append((t, int(s_[0])))
            for lab, rr in (("G3 월봉∩주봉", r3), ("G4 저점수급∩강한매수", r4)):
                if len(rr) >= 5: D = at_days(rr); CMP[f"{lab} · {nm}"] = grp(D); EV[f"{lab}|{k}"] = D
        CMP["기준 아무 달"] = grp(base_all); CMP["기준 저점 LOW"] = grp(base_low); OUT["cmp"] = CMP; OUT["cmp_from"] = y0; OUT["cmp_ev"] = {k: [[r.t, r.date, *[rnd(r[c]) for c in ("f21", "f63", "f126", "mn")]] for _, r in d.iterrows()] for k, d in EV.items() if len(d) <= 400}
        n1 = SB[(SB.t.isin(["NAIL", "ITB"])) & (SB.sb == 1) & (SB.d >= "2025-01-01")]; OUT["nail_sb"] = n1[["t", "d", "rev"]].values.tolist()
    # ⑧ NAIL 지금 상태와 비슷한 과거
    keyc = ["d52", "dd1", "dd3", "dd5", "pos", "VR1_12", "VR1_6", "VR1_20", "VR2_12", "VR3_12", "VR6_12", "QR1_12", "QR3_12", "QR6_12", "rvr", "rsi", "cmf", "upshare", "ret1", "ret3", "dist200", "slope200", "dma6", "dma12", "dma20", "dma60", "dist120w", "acc", "nf", "nf3", "mc", "wc", "bdd3"]; OUT["state"] = {}
    for t in ("NAIL", "ITB", "XHB", "SOXL", "TQQQ", "LABU", "FAS", "UYG"):
        if t not in X: continue
        d = E[E.t == t].iloc[-1]; OUT["state"][t] = dict(date=d.date, low=bool(d.low), on=[k for k in single if d["c_" + k] == 1], **{k: rnd(d[k]) if not isinstance(d[k], str) else d[k] for k in keyc})
        if X[t].partial:
            y = T(t, P[t], U[t], Z["SP"].get(t, [])); s_, e_ = y.st_all, y.e_all; y.partial = False; y.st, y.e, y.ym = s_, e_, y.ym_all[e_]; g = lambda v, f: np.array([f(v[i:j + 1]) for i, j in zip(s_, e_)]); y.M = dict(o=y.o[s_], h=g(y.h, np.max), l=g(y.l, np.min), c=y.c[e_], v=g(y.val, np.mean), q=g(y.v, np.mean), a=y.a[e_]); y.mi = tf_ind(*(y.M[k] for k in "ohlc")); y.mcn = candles(*(y.M[k] for k in "ohlc")); d = y.monthly().iloc[-1]
            OUT["state"][t]["now"] = dict(date=d.date, days=int(e_[-1] - s_[-1] + 1), on=[k[2:] for k in d.index if k.startswith("c_") and d[k] == 1], **{k: rnd(d[k]) if not isinstance(d[k], str) else d[k] for k in keyc if k in d.index})
    cols = ["d52", "dd3", "VR1_12", "VR3_12", "rsi", "cmf", "ret3", "dist200", "slope200"]; L3 = E[(E.cls == "USL") & (E.lev == 3) & E.liq & ~E.bad].dropna(subset=cols).copy(); rk = L3[cols].rank(pct=True); 
    if (L3.t == "NAIL").any():
        n0 = L3[L3.t == "NAIL"].index[-1]; L3["dist"] = np.sqrt(((rk - rk.loc[n0]) ** 2).mean(axis=1)); sim, seen = [], []
        for ix, r in L3.dropna(subset=["f126"]).sort_values("dist").iterrows():
            mo = r.ym // 100 * 12 + r.ym % 100
            if any(f == r.fam and abs(mo - m) < 6 for f, m in seen): continue
            seen.append((r.fam, mo)); sim.append(r)
            if len(sim) == 30: break
        sim = pd.DataFrame(sim); OUT["similar"] = dict(of=str(L3.loc[n0].date), s20=summ(sim.head(20)), s30=summ(sim), base=summ(L3), list=[[r.t, int(r.ym), *[rnd(r[c]) for c in ["dist", "f21", "f63", "f126", "f252", "mn", "mx"] + cols]] for _, r in sim.head(20).iterrows()])
    nl_ = E[(E.t == "NAIL")]; OUT["nail_hist"] = [[int(r.ym), bool(r.low), rnd(r.acc), *[rnd(r[c]) for c in ("d52", "dd3", "VR1_12", "QR1_12", "VR3_12", "rsi", "cmf", "nf", "f21", "f63", "f126", "mn")], "|".join(k for k in ("SURGE", "S_WICK", "S_ABS", "RESURGE", "OBVUP", "CMFPOS", "CMFIMP", "UPVOL", "SELLDRY", "HL", "DBOT", "MC_반등", "W_STOGC") if r["c_" + k] == 1)] for _, r in nl_.iterrows()]
    OUT["flow_recent"] = {t: [[int(y), rnd(r.nf), rnd(r.na / 1e6), r.src] for y, r in FL[t].iterrows()] for t in ("NAIL", "ITB", "SOXL", "TQQQ", "LABU", "FAS", "UYG") if t in FL}; OUT["inf"] = Z.get("INF")
    OUT["bars"] = {t: [[int(y), *[float(f"{v:.5g}") for v in (a, b, c_, d_)], round(w / 1e6, 2)] for y, a, b, c_, d_, w in zip(X[t].ym_all[X[t].e_all], *[[f(getattr(X[t], k)[i:j + 1]) for i, j in zip(X[t].st_all, X[t].e_all)] for k, f in (("o", lambda v: v[0]), ("h", np.max), ("l", np.min), ("c", lambda v: v[-1]), ("val", np.mean))])] for t in ("NAIL", "ITB", "XHB", "SOXL", "TQQQ", "LABU", "FAS", "UYG") if t in X}
    OUT["home"] = {k: OUT["cond"].get(k) for k in ("PMMSDN", "STUP", "PEUP", "SOUP")}
    hm = E[ok & (E.fam == "HOME")]; OUT["home_all"] = {k: {nm: [int(g.f126.notna().sum()), int(g.ym.nunique()), float((g.f126.dropna() > 0).mean()), float(g.f126.median())] for nm, g in (("켜짐", hm[hm["c_" + k] == 1]), ("꺼짐", hm[hm["c_" + k] == 0])) if g.f126.notna().sum() >= 8} for k in ("PMMSDN", "STUP", "PEUP", "SOUP", "TNXDN", "SURGE", "ACC3") if "c_" + k in hm}
    # 요약 출력
    pc = lambda v: "-" if v is None or v != v else f"{100 * v:.0f}"
    b = OUT["basic"]; log("\n[기준] 6개월 상승%(표본)", {k: f"{pc(v['126'][1])}({v['126'][0]}) 3개월 {pc(v['63'][1])} 중앙 {pc(v['126'][3])}" for k, v in b.items() if "합계" in k})
    log("\n[상위 20] 조건 | n·달 | 6M 상승(기준) Δ | 탐색/검증/시험 상승(Δ)n | 같은달Δ | p | 낙폭 | 판정")
    for k in top: r = R[k]; log("·", "+".join(NM.get(q, q) for q in k.split("+")), f"| {r['n']}·{r['mon']} | {pc(r['win'])}({pc(r['base'])}) {100 * r['d']:+.0f} |", " / ".join(f"{pc(x[1])}({'-' if x[2] is None else format(100 * x[2], '+.0f')}){x[0]}" for x in r["p"]), f"| {'-' if r['sm'] is None else format(100 * r['sm'], '+.0f')} | {r['pv']:.3f} | {pc(r['mdd'])} | {r['mark']} {''.join('O' if q else 'x' for q in r['crit'])}")
    log("\n[거래량·수급 단독]")
    for k in VOLS + ["NF1", "NF3", "OUT3", "RNF3", "ROUT3"]:
        if k in R: r = R[k]; log("·", NM.get(k, k), f"| {r['n']}·{r['mon']} | {pc(r['win'])}({pc(r['base'])}) {100 * r['d']:+.0f} · 3M Δ{100 * r['d3']:+.0f} |", " / ".join(f"{pc(x[1])}({'-' if x[2] is None else format(100 * x[2], '+.0f')}){x[0]}" for x in r["p"]), f"| {'-' if r['sm'] is None else format(100 * r['sm'], '+.0f')} | {r['pv']:.3f} | {r['mark']}")
    log("\n[탐색+검증 1위]", best, "·", {k: [v["n"], pc(v["21"][1]), pc(v["63"][1]), pc(v["126"][1]), pc(v["mdd"])] for k, v in OUT.get("cmp", {}).items()}); log(f"총 {time.time() - t0:.0f}초")
    js = json.dumps(rnd(OUT), ensure_ascii=False, separators=(",", ":")); open("/tmp/etf-out.json", "w").write(js); log(f"@@LEN {len(js)}")
    for i in range(0, len(js), 6000): print("@@J " + js[i:i + 6000])
