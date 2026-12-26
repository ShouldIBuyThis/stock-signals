"""캔들 연구 셋(P1 · 가 순수 캔들 · 나 캔들+볼밴+RSI)을 같은 실행에서 재는 읽기 전용 도구.

계획: docs/2026-12-25-candle-final-prereg.md(우선) · candle-50-plan.md · candle-context-plan.md · 2026-12-26-candle-final-addendum.md(실행 세부, 결과 보기 전 고정)
· 캔들 모양은 candle_patterns.py, P1은 candle-p1-lab.py를 그대로 불러 쓴다(다시 짜지 않는다).
· 2022-01-01부터의 결과는 --stage final 한 번만 연다. 연 기록(backtest/candle-final-opened.json)이 있으면 다시 열지 않는다.

  --stage selftest                 가짜 가격(자료 조회 없음)
  --stage confirm                  횟수(전체 기간) + 2021년까지 성적 + 방향 고정(DIRS)
  --stage final --approved         2022년부터, 한 번만. 방향은 tools/candle-final-dirs.json
"""
import argparse, importlib.util, json, os, sys, time
import numpy as np, pandas as pd

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__))); sys.path.insert(0, ROOT)
import candle_patterns as CP


def _load(name, fn):
    s = importlib.util.spec_from_file_location(name, f"{ROOT}/tools/{fn}"); m = importlib.util.module_from_spec(s); s.loader.exec_module(m); return m


P1 = _load("p1", "candle-p1-lab.py")
CUT, WARM, HS, COST, OPENED = P1.CUT, P1.WARM, P1.HS, P1.COST, P1.OPENED
DIRS = f"{ROOT}/tools/candle-final-dirs.json"
TF = {"D": (None, 5, 0, 120), "W": ("W-FRI", 20, 5, 52), "M": ("M", 20, 21, 24)}          # 묶는 법 · 판정 기간 · 유효 거래일 · 밴드 폭 비교 봉 수
NEU = ("SPIN", "DOJI", "LL_DOJI", "DF_DOJI", "GS_DOJI", "HIGHWAVE", "HAMMER_SHAPE", "INVHAM_SHAPE")
ALT = (("모양 0.8배", dict(sc=.8)), ("모양 1.25배", dict(sc=1.25)), ("%B 10·90", dict(bb=(.1, .9))), ("%B 30·70", dict(bb=(.3, .7))), ("RSI 25·65", dict(rs=(25, 65))), ("RSI 35·75", dict(rs=(35, 75))))
PAT = {k: v for k, v in CP.PATTERNS.items() if k != "MATHOLD"}                                 # 매트 홀드는 상승 삼법형에 합쳐 50종
b_ = lambda x: np.nan_to_num(np.asarray(x, float)) > 0


def bars(df, rule):
    if rule is None: return df.assign(end=np.arange(len(df)))
    per = df.index.to_period(rule); g = df.groupby(per); pos = pd.Series(np.arange(len(df)), index=df.index)
    b = pd.DataFrame({"Open": g["Open"].first(), "High": g["High"].max(), "Low": g["Low"].min(), "Close": g["Close"].last(), "end": pos.groupby(per).max()})
    return b.iloc[:-1] if per[-1].end_time.normalize() > df.index[-1] else b                    # 끝나지 않은 주·달은 버린다


def rsi(c, n=14):
    d = np.diff(c, prepend=c[0]); e = lambda x: pd.Series(x).ewm(alpha=1 / n, adjust=False).mean().to_numpy(); u, w = e(np.clip(d, 0, None)), e(np.clip(-d, 0, None))
    return 100 - 100 / (1 + u / np.where(w == 0, np.nan, w))


def frame(b, nbw, sc=1.0, bb=(.2, .8), rs=(30, 70)):
    """시간대 하나의 모양 P · 조건 X(볼밴 위치·움직임·수축, RSI, 결합, 추세) · 묶음. 봉 t까지의 값만 쓴다"""
    o, h, l, c = (b[k].to_numpy(float) for k in ("Open", "High", "Low", "Close")); n = len(c); P = CP.detect(o, h, l, c, scale=sc); P["R3M"] = P["R3M"] | P.pop("MATHOLD")
    flat = (h - l) <= 1e-12; P = {k: v & ~flat for k, v in P.items()}; cx = CP.context(o, h, l, c); z = {k: cx["z"](k) for k in (1, 2, 3, 5)}
    s = pd.Series(c); m, sd = s.rolling(20).mean().to_numpy(), s.rolling(20).std().to_numpy(); lo, up = m - 2 * sd, m + 2 * sd
    with np.errstate(invalid="ignore", divide="ignore"): q, wd = (c - lo) / np.where(up > lo, up - lo, np.nan), (up - lo) / m
    R = rsi(c); R[:20] = np.nan; q1 = np.r_[np.nan, q[:-1]]; rk = pd.Series(wd).rolling(nbw, min_periods=nbw).rank(pct=True).to_numpy(); L, U = b_(q < bb[0]), b_(q > bb[1])
    X = {"하단 밖": b_(q < 0), "하단 0~20": b_((q >= 0) & (q < bb[0])), "가운데 20~80": b_((q >= bb[0]) & (q <= bb[1])), "상단 80~100": b_((q > bb[1]) & (q <= 1)), "상단 밖": b_(q > 1),
         "하단 재진입": b_((q1 < 0) & (q >= 0)), "상단 되밀림": b_((q1 > 1) & (q <= 1)), "밴드 수축": b_(rk <= .2),
         "RSI 30 이하": b_(R <= rs[0]), "RSI 30~50": b_((R > rs[0]) & (R <= 50)), "RSI 50~70": b_((R > 50) & (R < rs[1])), "RSI 70 이상": b_(R >= rs[1])}
    X |= {"하단쪽+RSI 30 이하": L & X["RSI 30 이하"], "하단쪽+RSI 30~50": L & X["RSI 30~50"], "상단쪽+RSI 50~70": U & X["RSI 50~70"], "상단쪽+RSI 70 이상": U & X["RSI 70 이상"]}
    X2 = {"하락 뒤": b_(z[1] <= -1), "상승 뒤": b_(z[1] >= 1)}
    nx = lambda a: np.r_[a[1:], np.nan]; hi, dn = b_(nx(c) > h), b_(nx(c) < l)                    # 다음 봉 확인: 신호는 다음 봉이 끝난 뒤로 미룬다
    X3 = {"하단쪽, 다음 봉이 고가 위": L & hi, "하단쪽, 다음 봉이 저가 아래": L & dn, "상단쪽, 다음 봉이 고가 위": U & hi, "상단쪽, 다음 봉이 저가 아래": U & dn}
    G = {k: P[k] for k in NEU}; G["ALL8"] = np.logical_or.reduce(list(G.values()))
    tr = {}
    for k, (_, nb, d, kind) in PAT.items():
        zz = z[nb if nb in z else 5]; tr[k] = P[k] & (b_(zz >= 1) if (d > 0) == (kind == "cont") and d else b_(zz <= -1))   # 상승 반전·하락 지속·중립 = 하락 뒤 / 상승 지속·하락 반전 = 상승 뒤
    bull = np.logical_or.reduce([tr[k] for k, v in PAT.items() if v[2] > 0]); bear = np.logical_or.reduce([tr[k] for k, v in PAT.items() if v[2] < 0])
    RU = np.logical_or.reduce([P[k] for k, v in PAT.items() if v[2] > 0 and v[3] == "rev"]); RD = np.logical_or.reduce([P[k] for k, v in PAT.items() if v[2] < 0 and v[3] == "rev"])
    return dict(P=P, X=X, X2=X2, X3=X3, G=G, tr=tr, bull=bull, bear=bear, RU=RU, RD=RD, L=L, U=U, o=o, h=h, l=l, c=c, end=b["end"].to_numpy(int))


def cells(df, only=None, **alt):
    """{칸: (사건, 같은 조건·캔들 없음, 캔들만·조건 없음, 판정 기간)} — 전부 일봉 날짜 배열. 값이 True인 날 장이 끝나야 알 수 있고, 다음 거래일 시가에 산다"""
    N = len(df); F = {t: frame(bars(df, v[0]), v[3], **alt) for t, v in TF.items()}; C = {}
    def day(t, m, lag=0):                                                                       # 봉 → 그 봉이 끝난 날(lag=1이면 다음 봉이 끝난 날)
        e = F[t]["end"]; i = np.nonzero(m)[0] + lag; i = i[i < len(e)]; r = np.zeros(N, bool); r[e[i]] = True; return r
    def live(t, m):                                                                             # 확정된 날부터 유효 거래일 동안 켜 둔다
        r = day(t, m)
        if t == "D": return r
        s = pd.Series(r.astype(float)).rolling(TF[t][2] + 1, min_periods=1).max().to_numpy() > 0; return s
    want = lambda k: only is None or k in only
    for t, (_, hz, _, _) in TF.items():
        f = F[t]
        for k in PAT:
            for nm, m in (("모양만", f["P"][k]), ("추세", f["tr"][k])):
                if want(("가", t, k, nm)): C[("가", t, k, nm)] = (day(t, m), None, None, hz)
        for k, g in f["G"].items():
            solo = day(t, g)
            for grp, lag in ((f["X"], 0), (f["X2"], 0), (f["X3"], 1)):
                for x, m in grp.items():
                    if want(("나", t, k, x)): C[("나", t, k, x)] = (day(t, g & m, lag), day(t, m & ~g, lag), solo, hz)
    for k in ("RU", "RD"):
        for x, m in F["D"]["X"].items():
            if want(("나", "D", k, x)): g = F["D"][k]; C[("나", "D", k, x)] = (g & m, m & ~g, g, 5)
    a8 = {t: F[t]["G"]["ALL8"] for t in TF}
    for sd, nm in (("L", "하단쪽"), ("U", "상단쪽")):
        for ts in (("D", "W"), ("D", "M"), ("W", "M"), ("D", "W", "M")):
            key = ("나", "교차", "+".join(ts), nm)
            if not want(key): continue
            fast = ts[0]; mk = lambda w: np.logical_and.reduce([day(fast, w(fast))] + [live(t, w(t)) for t in ts[1:]])
            ev, ind, solo = mk(lambda t: a8[t] & F[t][sd]), mk(lambda t: F[t][sd]), mk(lambda t: a8[t]); C[key] = (ev, ind & ~ev, solo, 20 if fast == "W" else 5)
    U_ = {t: live(t, F[t]["bull"]) for t in TF}; new = {t: day(t, F[t]["bull"]) for t in TF}; cnt = sum(U_[t].astype(int) for t in TF); any_ = new["D"] | new["W"] | new["M"]
    B = {"하나 이상": (any_, 5), "둘 이상": (any_ & (cnt >= 2), 5), "셋 모두": (any_ & (cnt >= 3), 5), "월+주": (new["W"] & U_["M"], 20), "월+일": (new["D"] & U_["M"], 5), "주+일": (new["D"] & U_["W"], 5), "월 상승+일 하락(눌림목)": (F["D"]["bear"] & U_["M"], 5)}
    D, W, M = F["D"], F["W"], F["M"]; nxt = lambda a: np.r_[False, a[:-1]]; white = lambda f: f["c"] > f["o"]; h20 = pd.Series(D["h"]).rolling(20).max().shift(1).to_numpy()
    lowt = b_((np.minimum(M["o"], M["c"]) - M["l"]) >= .5 * (M["h"] - M["l"])) & (M["h"] > M["l"])
    B |= {"월 망치형+주 상승 장악형": (day("W", W["P"]["ENG_BULL"]) & live("M", M["tr"]["HAMMER_SHAPE"]), 20), "주 샛별형+일 상승 장악형": (D["P"]["ENG_BULL"] & live("W", W["P"]["MSTAR"]), 5),
          "월 상승 장악형+주 적삼병": (day("W", W["P"]["3WS"]) & live("M", M["P"]["ENG_BULL"]), 20), "주 망치형+일 관통형": (D["P"]["PIERCE"] & live("W", W["tr"]["HAMMER_SHAPE"]), 5),
          "월 긴 아래꼬리+주 집게바닥": (day("W", W["P"]["TWZ_BOT"]) & live("M", lowt), 20), "주 상승 장악형+일 상승 세 내부형": (D["P"]["3IN_UP"] & live("W", W["P"]["ENG_BULL"]), 5),
          "일 샛별형+다음 장대양봉": (nxt(D["P"]["MSTAR"]) & D["P"]["LONG_W"], 5), "주 상승 삼법형+일 상승 돌파": (white(D) & b_(D["c"] > h20) & live("W", W["P"]["R3M"]), 5),
          "일 집게바닥+상승 장악형": ((D["P"]["TWZ_BOT"] & D["P"]["ENG_BULL"]) | (nxt(D["P"]["TWZ_BOT"]) & D["P"]["ENG_BULL"]), 5), "일 망치형+다음 봉 양봉": (nxt(D["tr"]["HAMMER_SHAPE"]) & white(D), 5)}
    for k, (m, hz) in B.items():
        if want(("가", "결합", k, "")): C[("가", "결합", k, "")] = (m, None, None, hz)
    return C


def textbook(key): return 0 if key[0] == "나" else 1 if key[1] == "결합" else PAT[key[2]][2]         # 0 = 확인 기간에서 방향을 정한다


def cool(m, n):
    out, last = [], -10 ** 9
    for i in np.nonzero(m)[0]:
        if i - last >= n: out.append(i); last = i
    return np.array(out, int)


def run(D, mk, reg, lo, hi, count_only=False, only=None, **alt):
    """칸마다 달별 합계만 남긴다. A[칸] = [사건, 비교군(캔들 없음), 캔들만] × 달 × 시장 × 국면 × (상승, 하락, 전체, 합)"""
    mons = [str(p) for p in pd.period_range("2005-01", "2027-12", freq="M")]; mi = {m: i for i, m in enumerate(mons)}; A, V, N0 = {}, {}, {}; base = np.zeros((len(HS), 2, 2, 4))
    for t, df in D.items():
        if df is None or len(df) < WARM + 80: continue
        o, c = df["Open"].to_numpy(float), df["Close"].to_numpy(float); n = len(c); d = np.array([str(x)[:10] for x in df.index]); k = 0 if mk[t] == "KR" else 1
        span = (np.arange(n) >= WARM) & (d >= lo) & (d < hi); C = cells(df, only, **alt)
        if count_only:
            for key, (ev, _, _, hz) in C.items(): i = cool(ev & span, hz); x = N0.setdefault(key, np.zeros((2, 2), int)); x[0, k] += (d[i] < CUT).sum(); x[1, k] += (d[i] >= CUT).sum()
            continue
        o1 = np.r_[o[1:], np.nan]; g = np.array([1 if reg.get(mk[t], {}).get(x) == "up" else 0 for x in d]); mo = np.array([mi[x[:7]] for x in d]); fw = {}
        for j, h in enumerate(HS):
            f = np.full(n, np.nan); f[:-h] = (c[h:] / o1[:-h] - 1) * 100; f = np.where(np.r_[d[h:], np.array(["9999"] * h)] < hi, f, np.nan); f = np.where(np.abs(f) > 300, np.nan, f); fw[h] = f
            for r in (0, 1): y = f[span & (g == r)]; y = y[~np.isnan(y)]; base[j, k, r] += ((y > 1).sum(), (y < -1).sum(), len(y), y.sum())
        def add(a, idx, f):
            y = f[idx]; u = ~np.isnan(y); idx, y = idx[u], y[u]
            for q, v in enumerate((y > 1, y < -1, np.ones(len(y)), y)): np.add.at(a, (mo[idx], k, g[idx], q), v)
        for key, (ev, ind, solo, hz) in C.items():
            a = A.setdefault(key, np.zeros((3, len(mons), 2, 2, 4), np.float32)); i = cool(ev & span, hz); add(a[0], i, fw[hz])
            if ind is not None: add(a[1], np.nonzero(ind & span)[0], fw[hz]); add(a[2], np.nonzero(solo & span)[0], fw[hz])
            if len(i): V.setdefault(key, []).append(np.column_stack([np.full(len(i), k), *[fw[h][i] for h in HS]]).astype(np.float32))
    return (N0, None, None) if count_only else (A, base, {k: np.vstack(v) for k, v in V.items()})


HZ = lambda key: 20 if key[1] in ("W", "M") or key[2] in ("W+M", "월+주") or key[2].startswith("월 ") and "+주" in key[2] else 5


def stat(key, a, base, dr, W):
    """dr: +1 오른 비율 · −1 내린 비율. 차이 셋(평소·캔들 없는 같은 조건·캔들만)과 달 묶음 재추출 p"""
    b = base[HS.index(HZ(key))]; br = (b[..., 0] / np.maximum(b[..., 0] + b[..., 1], 1)); br = br if dr > 0 else 1 - br; bm = b[..., 3] / np.maximum(b[..., 2], 1); q = 0 if dr > 0 else 1
    e = a[0]; s = e[..., 0] + e[..., 1]; X = np.column_stack([e[..., q].sum((1, 2)), s.sum((1, 2)), (s * br).sum((1, 2)), *[v for j in (1, 2) for v in (a[j][..., q].sum((1, 2)), a[j][..., :2].sum((1, 2, 3)))]]).astype(float)
    def f(Y): r = lambda i, j: Y[..., i] / np.maximum(Y[..., j], 1e-9); h = r(0, 1); return np.stack([h, h - r(2, 1), h - r(3, 4), h - r(5, 6)], -1)
    p0 = f(X.sum(0)); S = f(W @ X); pv = (1 + (S <= 0).sum(0)) / (len(W) + 1); n = e[..., 2].sum((0, 2)); out = dict(n=int(s.sum()), nk=int(s[:, 0].sum()), nu=int(s[:, 1].sum()), hit=p0[0], ci=np.percentile(S[:, 0], [2.5, 97.5]), db=p0[1], di=p0[2], ds=p0[3], pb=pv[1], pi=pv[2])
    for k, m in enumerate(("k", "u")):
        y = e[:, k].sum(0); w = (y[:, 0] + y[:, 1]); out["d" + m] = (y[:, q].sum() - (w * br[k]).sum()) / w.sum() if w.sum() else np.nan
    mean = e[..., 3].sum((0, 2)); exp = (e[..., 2].sum(0) * bm).sum(1); cost = np.array([COST["KR"], COST["US"]]) * n; out["adv"] = float((dr * (mean - exp) - cost).sum() / max(n.sum(), 1)); out["mean"] = float(mean.sum() / max(n.sum(), 1)); return out


def weights(nm, idx, rng, B=4000):
    W = np.zeros((B, nm), np.float32); W[:, idx] = rng.multinomial(len(idx), np.ones(len(idx)) / len(idx), B); return W


def used(A): return np.nonzero(sum(a[0][..., 2].sum((1, 2)) for a in A.values()) > 0)[0]


def bh(p, q=.10):
    k = sorted(p, key=p.get); c = [i for i, x in enumerate(k) if p[x] <= q * (i + 1) / len(k)]; return set(k[:max(c) + 1]) if c else set()


def judge(key, s, c0, bhs):
    """통과 조건(부록 §4). c0 = 확인 기간 성적"""
    why = []
    if s["hit"] < .55: why.append("55% 미만")
    if s["db"] < .03: why.append("평소보다 +3%p 미만")
    if key[0] == "나" and s["ds"] < .03: why.append("캔들만보다 +3%p 미만")
    if key[0] == "나" and s["di"] < .03: why.append("같은 지표만보다 +3%p 미만")
    if s["nk"] < 15 or s["nu"] < 15: why.append("한 시장 15건 미만")
    if not (s["dk"] > 0 and s["du"] > 0): why.append("한국·미국 방향 다름")
    if c0 is None or c0["n"] < 15 or c0["db"] <= 0: why.append("확인 기간과 방향 다름")
    if key not in bhs: why.append("우연 보정 미통과")
    if s["adv"] <= 0: why.append("비용 빼면 이득 없음")
    return why


def confirm(D, mk, reg, rng):
    A, base, _ = run(D, mk, reg, "0000", CUT); W = weights(next(iter(A.values())).shape[1], used(A), rng, 400); R, dirs = {}, {}
    for k, a in A.items():
        d = textbook(k); u = stat(k, a, base, 1, W); dirs[k] = d or (1 if u["db"] >= 0 else -1); R[k] = u if dirs[k] > 0 else stat(k, a, base, -1, W)
    return R, dirs


def final(D, mk, reg, dirs, C0, N0, rng, B=4000):
    A, base, V = run(D, mk, reg, CUT, "9999"); W = weights(next(iter(A.values())).shape[1], used(A), rng, B); S = {}
    for k, a in A.items():
        if N0[k][1].sum() >= 50: S[k] = stat(k, a, base, dirs[k], W)
    return A, base, V, {k: s for k, s in S.items() if s["n"] >= 50}


name = lambda k: " ".join(["가" if k[0] == "가" else "나", {"D": "일봉", "W": "주봉", "M": "월봉"}.get(k[1], k[1]), PAT[k[2]][0] if k[2] in PAT else {"ALL8": "중립 8종 묶음", "RU": "상승 반전 묶음", "RD": "하락 반전 묶음"}.get(k[2], k[2]), k[3]]).strip()
line = lambda k, s, d: f"{name(k)} | {'오름' if d > 0 else '내림'} {s['hit'] * 100:.1f}% ({s['ci'][0] * 100:.0f}~{s['ci'][1] * 100:.0f}) {s['n']}건(한 {s['nk']}·미 {s['nu']}) 평소{s['db'] * 100:+.1f}" + (f" 지표만{s['di'] * 100:+.1f} 캔들만{s['ds'] * 100:+.1f}" if k[0] == '나' else '') + f" 한{s['dk'] * 100:+.1f} 미{s['du'] * 100:+.1f} p{s['pb']:.3f}" + (f"/{s['pi']:.3f}" if k[0] == '나' else '') + f" 비용 뒤{s['adv']:+.2f}"


def report(tag, S, dirs, C0, extra=None):
    p = {k: s["pb"] if k[0] == "가" else max(s["pb"], s["pi"]) for k, s in S.items()} | (extra or {}); bhs = bh(p); why = {k: judge(k, s, C0.get(k), bhs) for k, s in S.items()}; ok = [k for k in S if not why[k]]
    print(f"\n[{tag}] 시험 {len(p)}칸 · 우연 보정 통과 {len(bhs)} · 전부 통과 {len(ok)}")
    for g in ("가", "나"):
        K = [k for k in S if k[0] == g]
        if K: h = np.array([S[k]["hit"] for k in K]) * 100; db = np.array([S[k]["db"] for k in K]) * 100; print(f"  {g}: {len(K)}칸 | 적중률 50 미만 {(h < 50).sum()} · 50~55 {((h >= 50) & (h < 55)).sum()} · 55~60 {((h >= 55) & (h < 60)).sum()} · 60~65 {((h >= 60) & (h < 65)).sum()} · 65 이상 {(h >= 65).sum()} | 평소 대비 중앙 {np.median(db):+.1f}%p, +3%p 이상 {(db >= 3).sum()}칸" + (f" | 같은 지표만보다 +3%p 이상 {sum(S[k]['di'] >= .03 for k in K)}칸, 중앙 {np.median([S[k]['di'] for k in K]) * 100:+.1f}%p" if g == "나" else ""))
    for k in sorted(S, key=lambda k: (len(why[k]), -S[k]["db"]))[:40]: print("  ", line(k, S[k], dirs[k]), "|", ", ".join(why[k]) or "통과")
    return ok, why


def fake(rng, n=2600):
    return P1.fake(rng, n)


def selftest():
    rng, bad = np.random.default_rng(11), 0
    def ok(n, c, x=""):
        nonlocal bad; bad += not c; print("통과" if c else "실패", n, x, flush=True)
    D = {f"T{i}": fake(rng) for i in range(60)}; mk = {t: "US" if i % 2 else "KR" for i, t in enumerate(D)}; reg = {m: {str(d)[:10]: "up" if i % 400 < 250 else "down" for i, d in enumerate(D["T0"].index)} for m in ("KR", "US")}
    C = cells(D["T0"]); g = {x: sum(k[0] == x for k in C) for x in ("가", "나")}; ok("칸 수: 가 317(기존 신호 겹침 24칸 제외) · 나 634", g == {"가": 317, "나": 634}, g)
    ok("판정 기간이 칸 정의와 같음", all(v[3] == HZ(k) for k, v in C.items()), [k for k, v in C.items() if v[3] != HZ(k)][:3]); ok("비교군과 사건이 겹치지 않음", all(v[1] is None or not (v[0] & v[1]).any() for v in C.values()))
    for n in (900, 1477, 2003):
        X = cells(D["T0"].iloc[:n]); e = [k for k in C if not np.array_equal(C[k][0][:n], X[k][0]) or (C[k][1] is not None and not np.array_equal(C[k][1][:n], X[k][1]))]; ok(f"{n}일에서 자료를 잘라도 신호가 같음", not e, e[:3])
    cc = open(f"{ROOT}/tools/candle-context-lab.py", encoding="utf-8").read(); ns = {"np": np, "pd": pd}; exec(cc[cc.index("def rsi("):cc.index("# 사전 등록 가설")], ns); d0 = D["T1"]; v = [d0[k].to_numpy(float) for k in ("Open", "High", "Low", "Close")]; Z = ns["features"](*v)[1]; f = frame(bars(d0, None), 120)
    ok("볼밴 하단 밖·상단 밖이 기존 연구와 같음", np.array_equal(f["X"]["하단 밖"][20:], np.asarray(Z["OUT_LO"])[20:]) and np.array_equal(f["X"]["상단 밖"][20:], np.asarray(Z["OUT_UP"])[20:])); ok("RSI가 기존 연구와 같음", np.allclose(rsi(v[3])[20:], ns["rsi"](v[3])[20:], equal_nan=True))
    w = bars(d0, "W-FRI"); i = 50; e = int(w["end"].iloc[i]); s = int(w["end"].iloc[i - 1]) + 1; ok("주봉 = 그 주 일봉", w["High"].iloc[i] == d0["High"].iloc[s:e + 1].max() and w["Open"].iloc[i] == d0["Open"].iloc[s] and w["Close"].iloc[i] == d0["Close"].iloc[e])
    N0, *_ = run(D, mk, reg, "0000", "9999", True); C0, dirs = confirm(D, mk, reg, rng); A, base, V, S = final(D, mk, reg, dirs, C0, N0, rng, 800); o1, _ = report("무작위", S, dirs, C0); ok("무작위 가격에서 통과 0", len(o1) == 0, [name(k) for k in o1])
    key = ("나", "D", "SPIN", "하단 0~20"); E = {}
    for t, df in D.items():                                                                     # 하단 팽이형 다음 5일만 4% 밀어 올린다
        ev = np.nonzero(cells(df, {key})[key][0])[0]; r = np.zeros(len(df)); [r.__setitem__(slice(i + 1, i + 6), .008) for i in ev]; m = np.exp(np.cumsum(r)); m0 = np.r_[1, m[:-1]]; E[t] = df.assign(Open=df["Open"] * m0, High=df["High"] * m, Low=df["Low"] * m0, Close=df["Close"] * m)
    N1, *_ = run(E, mk, reg, "0000", "9999", True); C1, d1 = confirm(E, mk, reg, rng); *_, S1 = final(E, mk, reg, d1, C1, N1, rng, 800); a = {k: s["pb"] if k[0] == "가" else max(s["pb"], s["pi"]) for k, s in S1.items()}; ok("일부러 넣은 효과는 찾아냄", not judge(key, S1[key], C1[key], bh(a)), line(key, S1[key], d1[key]))
    print("실패", bad) if bad else print("모두 통과"); return bad


def main():
    ap = argparse.ArgumentParser(); ap.add_argument("--stage", required=True, choices=["selftest", "confirm", "final"]); ap.add_argument("--approved", action="store_true"); a = ap.parse_args(); T0 = time.time()
    if a.stage == "selftest": return selftest()
    if a.stage == "final":
        if not a.approved: sys.exit("최종 평가는 --approved로만 연다")
        if os.path.exists(OPENED): sys.exit("최종 평가 기간은 이미 열었다. 다시 열지 않는다")
    cc = _load("cc", "candle-context-lab.py"); kr = json.load(open(P1.KR_LIST, encoding="utf-8"))["tickers"]; J = json.load(open(DIRS, encoding="utf-8")) if a.stage == "final" else None
    if J: us = J["us"]                                                                           # 최종은 확인 단계에서 고정한 명단만 쓴다
    else:
        gb = _load("gb", "group-breadth-lab.py"); tb = next(x for x in gb.wiki_tables("List of S&P 500 companies") if {"Symbol", "GICS Sector"} <= set(map(str, x.columns))); us = sorted({gb.ysym(x) for x in tb["Symbol"]} - set(cc.ss.watchlist()))
    mk = {**{t: "KR" for t in kr}, **{t: "US" for t in us}}; reg = {}
    for m, ix in (("US", "QQQ"), ("KR", "069500.KS")): q = cc.tr.fetch(ix)["Close"]; s = q.rolling(200).mean(); reg[m] = {str(d)[:10]: "up" if x >= y else "down" for d, x, y in zip(q.index, q, s) if y == y}
    from concurrent.futures import ThreadPoolExecutor
    with ThreadPoolExecutor(4) as ex: D = dict(zip(mk, ex.map(cc.tr.fetch, mk)))
    n = {m: sum(D[t] is not None and len(D[t]) >= WARM + 80 for t in mk if mk[t] == m) for m in ("KR", "US")}; ln = [x for x in D.values() if x is not None and len(x)]; print(f"자료: 한국 {n['KR']}/{len(kr)} · S&P 500 추가 {n['US']}/{len(us)} · {min(str(x.index[0])[:10] for x in ln)} ~ {max(str(x.index[-1])[:10] for x in ln)} · {time.time() - T0:.0f}초", flush=True)
    rng = np.random.default_rng(20261226); N0, *_ = run(D, mk, reg, "0000", "9999", True); R0, dirs = confirm(D, mk, reg, rng); ks = lambda k: "|".join(k)
    big = {k for k in N0 if N0[k][1].sum() >= 50}; print("최종 기간 50건 이상인 칸:", {g: f"{sum(k[0] == g for k in big)}/{sum(k[0] == g for k in N0)}" for g in ("가", "나")})
    e1, b1 = P1.gather(D, mk, cc.features, reg, "0000", "9999", True); e1["구간"] = np.where(e1.date < CUT, "확인", "최종"); print("P1 횟수\n", e1.groupby(["mk", "구간", "k"]).size().to_string())
    if a.stage == "confirm":
        C, cb = P1.gather(D, mk, cc.features, reg, "0000", CUT); print("\nP1 확인 기간(2021년까지)"); P1.table(C); report("확인 기간(2021년까지) — 참고. 통과 판정 아님", {k: s for k, s in R0.items() if s["n"] >= 50}, dirs, R0)
        print("DIRS " + json.dumps({"made": str(pd.Timestamp.now("UTC"))[:16], "us": us, "down": sorted(ks(k) for k in dirs if dirs[k] < 0 and not textbook(k)), "n": len(dirs)}, ensure_ascii=False, separators=(",", ":"))); print(f"끝 {time.time() - T0:.0f}초"); return 0
    down = set(J["down"]); fix = {k: textbook(k) or (-1 if ks(k) in down else 1) for k in dirs}; print("확인 단계에서 고정한 방향과 지금 자료로 다시 정한 방향이 다른 칸:", sum(fix[k] != dirs[k] for k in dirs))
    print("OPENED " + json.dumps({"opened": str(pd.Timestamp.now("UTC"))[:16], "by": "candle-final-lab", "from": CUT}), flush=True)
    E, eb = P1.gather(D, mk, cc.features, reg, CUT, "9999"); PJ = P1.judge(E, eb, rng); by = {m: P1.judge(E[E.mk == m], eb, rng) for m in ("KR", "US")}; print("\nP1 최종"); P1.table(E)
    for x, y in (("전체", PJ), *by.items()): print("P1", x, {k: (np.round(v, 4).tolist() if hasattr(v, "__len__") else round(float(v), 4)) for k, v in y.items()})
    for m in ("KR", "US"): z = E[(E.mk == m) & (E.k == "P1")][f"r{P1.H}"]; print("P1", m, "비용 뺀 평균", round(z.mean() - COST[m], 2), "건", int(z.notna().sum()))
    print("P1 단독 기준", "통과" if P1.passed(PJ, by) else "미통과")
    A, base, V, S = final(D, mk, reg, fix, R0, N0, rng); pk = ("P1", "", "", ""); ok, why = report("최종 평가(2022년부터, 한 번)", S, fix, R0, {pk: max(PJ["p_base"], PJ["p_ind"])})
    print("평소 오른 비율", {f"{h}일": [f"{base[j, k, :, 0].sum() / base[j, k, :, :2].sum() * 100:.1f}%" for k in (0, 1)] for j, h in enumerate(HS)}, "(한국, 미국)")
    for nm, alt in ALT if ok else ():                                                            # 통과한 칸만 기준을 흔들어 본다
        A2, b2, _ = run(D, mk, reg, CUT, "9999", only=set(ok), **alt); W = weights(next(iter(A2.values())).shape[1], used(A2), rng, 400); [print("이웃", nm, line(k, stat(k, x, b2, fix[k], W), fix[k])) for k, x in A2.items()]
    med = {k: [round(float(np.nanmedian(V[k][:, 1 + j])), 2) for j in range(len(HS))] for k in S}
    print("ALLCELLS " + json.dumps([[ks(k), fix[k], s["n"], s["nk"], s["nu"], *[round(s[x] * 100, 1) for x in ("hit", "db", "di", "ds", "dk", "du")], round(s["pb"], 4), round(s["pi"], 4), round(s["mean"], 2), round(s["adv"], 2), round(R0[k]["hit"] * 100, 1), round(R0[k]["db"] * 100, 1), R0[k]["n"], med[k][HS.index(HZ(k))]] for k, s in S.items()], ensure_ascii=False, separators=(",", ":")))
    print("HORIZON " + json.dumps({ks(k): [[round(float((x > 1).sum() / max(1, ((x > 1) | (x < -1)).sum()) * 100), 1), int(((x > 1) | (x < -1)).sum())] for x in V[k][:, 1:].T] for k in sorted(S, key=lambda k: -S[k]["db"])[:60]}, ensure_ascii=False, separators=(",", ":")))
    print("SMALL " + json.dumps({g: sum(k[0] == g for k in N0) - sum(k[0] == g for k in S) for g in ("가", "나")}, ensure_ascii=False)); print(f"끝 {time.time() - T0:.0f}초"); return 0


if __name__ == "__main__":
    sys.exit(main())
