#!/usr/bin/env python3
"""시장 국면 분류 재검증 연구 — 사전 등록: docs/2026-12-16-regime-research.md (결과 보기 전 고정)

원장 아님 · 운영 market_state()(main.py)·evaluate()(index.html)는 건드리지 않는다.
대조군 C0(현행) · ICHI(main.py 일목) · R1(4단계 유지·추세 보강) · S1(주의장 4분할)을 2012~ QQQ로 비교하고,
기존 매수 신호 비교용 날짜별 라벨을 --labels-out으로 내보낸다(tools/regime-signals.js가 읽는다).
"""
import argparse, importlib.util, json, os, sys, time, warnings
import numpy as np, pandas as pd

warnings.filterwarnings("ignore")
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
sys.path.insert(0, os.path.dirname(HERE))
_s = importlib.util.spec_from_file_location("lead_research", os.path.join(HERE, "lead-research.py"))
LR = importlib.util.module_from_spec(_s)
_s.loader.exec_module(LR)
ED, OX = LR.ED, LR.OX
log = ED.log

PREREG_VER = "2026-12-16 v1 + 사후수정 §4-1(BH 표본기준)"
START = "2009-06-01"
SAMPLE_START = pd.Timestamp("2012-01-01")
DEV_END = pd.Timestamp("2019-12-31")
HS = [1, 3, 5, 10, 20, 60]
D20_TH = -0.07
FEAR_VXN = 25.0                 # 운영 evaluate() vxnFear 문턱 그대로(새 상수 아님)
B = 2000
SECTOR = ["XLB", "XLE", "XLF", "XLI", "XLK", "XLP", "XLU", "XLV", "XLY", "XLRE", "XLC"]
VOLS = ["^VIX", "^VXN", "^VIX3M", "^VVIX", "^SKEW"]
OTHER = ["SPY", "RSP", "IWM", "HYG", "IEF"]
ACTIVITY = {"prod", "sales", "hire", "capex", "demand"}
SCHEMES = ["C0", "ICHI", "R1", "S1"]
LBL_KO = {"strong": "강세장", "neutral": "중립장", "caution": "주의장", "weak": "약세장",
          "c_fear": "주의·공포형", "c_recover": "주의·회복형", "c_pullback": "주의·일시조정형", "c_turn": "주의·하락전환형"}
S1_TRADE = {"c_pullback": "neutral", "c_recover": "neutral", "c_fear": "caution", "c_turn": "caution"}
FEATS_KO = {
    "ma200_up": "200일선 위·200일선 상승(장기 추세 유지)", "ma60_up": "60일선 상승(중기 추세)", "ma20_dn": "20일선 하락(단기 기울기)",
    "align": "20≥60≥120일선 정배열", "dev_deep": "20일선 대비 −3% 이하(이격 깊음)", "fast_drop": "5일 −3% 이하(하락 속도)",
    "dd10": "52주 고점 대비 −10% 이하", "vxn25": "VXN 25 이상(공포)", "vix_back": "VIX/VIX3M ≥ 1(기간구조 역전 — 감마 대용)",
    "vix_jump": "VIX 5일 +25% 이상", "brd_weak": "ETF 50일선 위 비율 40% 미만(시장 폭 약함)", "nhnl_neg": "52주 신저가가 신고가보다 많음",
    "ichi_below": "일목 구름 아래", "ichi_in": "일목 구름 안", "macro_down": "실물경제 개선 속도 < 0(발표 시점 기준)",
    "nl_down": "순유동성 13주 감소", "credit_dn": "HYG/IEF 20일 −1% 이하(신용 약화 대용)", "skew_hi": "SKEW 140 이상(꼬리 위험 헤지 수요)",
    "vvix_hi": "VVIX 100 이상(변동성의 변동성)"}
FEATS = list(FEATS_KO)

def rnd(x, d=3):
    try:
        if x is None or not np.isfinite(float(x)):
            return None
        return round(float(x), d)
    except Exception:
        return None

def import_main():
    import main as M     # 운영 일목 함수 그대로 쓰기 위해(재구현 금지)
    return M

def fetch_qqq_raw(synth, sess):
    """운영과 같은 비수정 종가(auto_adjust=False) — 국면 판정용. 수정 종가는 수익률용."""
    if synth:
        px = OX.fetch_prices(["QQQ"], START, synthetic=True, sess=sess)["QQQ"]
        px["Adj Close"] = px["Close"]
        return px
    import yfinance as yf
    for att in range(4):
        try:
            df = yf.download("QQQ", start=START, auto_adjust=False, progress=False, threads=False)
            if isinstance(df.columns, pd.MultiIndex):
                df.columns = df.columns.get_level_values(0)
            df.index = pd.DatetimeIndex(df.index).tz_localize(None).normalize() if getattr(df.index, "tz", None) else pd.DatetimeIndex(df.index).normalize()
            if len(df) > 2000:
                return df.dropna(subset=["Close"])
        except Exception as e:
            log("  QQQ 재시도", att + 1, e)
        time.sleep(5 * (att + 1))
    raise RuntimeError("QQQ 비수정 종가 수집 실패")

def episodes(mask):
    """연속 True 구간 번호(3거래일 이내 끊김은 같은 구간). False 행은 -1."""
    ep, cur, gap, out = -1, -1, 99, []
    for v in mask:
        if v:
            if gap > 3:
                ep += 1
            cur, gap = ep, 0
            out.append(cur)
        else:
            gap += 1
            out.append(-1)
    return np.array(out)

def runs(lbl):
    n, prev = {}, None
    for v in lbl:
        if v != prev and v is not None:
            n[v] = n.get(v, 0) + 1
        prev = v
    return n

# ───────────────────────────── 특징 ─────────────────────────────
def build(qraw, C, pit, lag_of, nlw, M, synth):
    idx = qraw.index[qraw.index >= pd.Timestamp(START)]
    c = qraw["Close"].astype(float)
    hi, lo = qraw["High"].astype(float), qraw["Low"].astype(float)
    adj = qraw["Adj Close"].astype(float) if "Adj Close" in qraw else c
    m20, m60, m120, m200 = (c.rolling(w).mean() for w in (20, 60, 120, 200))
    F = pd.DataFrame(index=idx)
    rising20 = m20 > m20.shift(5)
    strong = (c >= m20) & (m20 >= m60) & rising20
    weak = (c < m20) & (c < m60)
    caution = (c < m20) & ~weak
    ok = m60.notna() & m20.shift(5).notna()
    C0 = pd.Series(np.select([strong, weak, caution], ["strong", "weak", "caution"], "neutral"), index=c.index).where(ok)
    # 일목 — main.py 함수 그대로
    conv, base, sa, sb = M.ichimoku(hi, lo)
    top, bot = np.maximum(sa, sb), np.minimum(sa, sb)
    pos = pd.Series(np.where(c > top, "above", np.where(c < bot, "below", "in")), index=c.index).where(sa.notna() & sb.notna())
    tk = np.where(conv > base, "bull", np.where(conv < base, "bear", "flat"))
    cl = np.where(sa > sb, "bull", "bear")
    ich = pd.Series(np.where((pos == "above") & (tk == "bull") & (cl == "bull"), "strong",
                    np.where(pos == "below", "weak", np.where(pos == "in", "caution", "neutral"))), index=c.index).where(pos.notna() & conv.notna() & base.notna())
    # 대조: 벡터 일목이 main.ichimoku_state와 같은지 표본 점검
    chk = {"n": 0, "mismatch": 0}
    for j in range(len(c) - 1, max(len(c) - 400, 80), -7):
        st = M.ichimoku_state(float(c.iloc[j]), float(conv.iloc[j]), float(base.iloc[j]), float(sa.iloc[j]), float(sb.iloc[j]))
        chk["n"] += 1
        chk["mismatch"] += int(st["level"] != ich.iloc[j])
    U = (c >= m200) & (m200 > m200.shift(20)) & (m60 > m60.shift(10))
    R1 = C0.copy()
    R1[(C0 == "caution") & U] = "neutral"
    R1[(C0 == "weak") & U] = "caution"
    vx = {k: C[k].reindex(c.index).ffill(limit=3) if k in C else pd.Series(np.nan, index=c.index) for k in VOLS}
    vxn, vix, vix3, vvix, skew = vx["^VXN"], vx["^VIX"], vx["^VIX3M"], vx["^VVIX"], vx["^SKEW"]
    fear = (vxn >= FEAR_VXN) | ((vix / vix3) >= 1.0)
    recent_weak = (C0 == "weak").astype(float).shift(1).rolling(10, min_periods=1).max() > 0
    S1 = C0.copy()
    cm = C0 == "caution"
    S1[cm] = np.select([fear[cm], recent_weak[cm], U[cm]], ["c_fear", "c_recover", "c_pullback"], "c_turn")
    # 시장 폭 — ETF 바구니
    etfs = [t for t in C.columns if t in BREADTH_SET]
    E = C[etfs].reindex(c.index).ffill(limit=3)
    valid = E.notna() & (E.notna().cumsum() >= 252)
    a50 = (E > E.rolling(50, min_periods=50).mean()) & valid
    pct50 = a50.sum(1) / valid.sum(1).replace(0, np.nan)
    nh = ((E >= E.rolling(252, min_periods=252).max()) & valid).sum(1)
    nl_ = ((E <= E.rolling(252, min_periods=252).min()) & valid).sum(1)
    nhnl = (nh - nl_) / valid.sum(1).replace(0, np.nan)
    # 실물경제 개선 속도(발표 시점 기준)
    macro = pd.Series(np.nan, index=c.index)
    if pit is not None:
        ids = [r for r in pit.ind if r[0].get("mkt", "us") == "us" and r[0].get("kind") in ACTIVITY]
        days = c.index[c.index >= SAMPLE_START - pd.Timedelta(days=10)]
        for d in days[::1]:
            d64, p64 = np.datetime64(d), np.datetime64(d - pd.Timedelta(days=91))
            ds = []
            for r, av, months, z in ids:
                i1 = np.searchsorted(av, d64, side="right") - 1
                i0 = np.searchsorted(av, p64, side="right") - 1
                if i1 < 0 or i0 < 0 or i1 == i0:
                    continue
                if (d64 - months[i1]) / np.timedelta64(1, "D") > 550:
                    continue
                if np.isfinite(z[i1]) and np.isfinite(z[i0]):
                    ds.append(z[i1] - z[i0])
            if len(ds) >= 5:
                macro[d] = float(np.mean(ds))
    # 순유동성 13주(수요일 자료 → 금요일 종가부터)
    nl13 = pd.Series(np.nan, index=c.index)
    if nlw is not None and len(nlw) > 20:
        ch = (nlw / nlw.shift(13) - 1)
        av = ch.copy()
        av.index = ch.index + pd.Timedelta(days=2)
        av = av.dropna()
        nl13 = av.reindex(av.index.union(c.index)).ffill().reindex(c.index)
    hyg, ief = (C[k].reindex(c.index).ffill(limit=3) if k in C else pd.Series(np.nan, index=c.index) for k in ("HYG", "IEF"))
    cr = hyg / ief
    def b(x, m):
        return x.astype(float).where(m)
    F["c0"], F["ichi"], F["r1"], F["s1"] = C0, ich, R1, S1
    F["U"] = U.astype(float).where(m200.notna())
    F["ma200_up"] = b((c >= m200) & (m200 > m200.shift(20)), m200.shift(20).notna())
    F["ma60_up"] = b(m60 > m60.shift(10), m60.shift(10).notna())
    F["ma20_dn"] = b(m20 < m20.shift(5), m20.shift(5).notna())
    F["align"] = b((m20 >= m60) & (m60 >= m120), m120.notna())
    F["dev_deep"] = b(c / m20 - 1 <= -0.03, m20.notna())
    F["fast_drop"] = b(c / c.shift(5) - 1 <= -0.03, c.shift(5).notna())
    F["dd10"] = b(c / c.rolling(252, min_periods=200).max() - 1 <= -0.10, c.rolling(252, min_periods=200).max().notna())
    F["vxn25"] = b(vxn >= FEAR_VXN, vxn.notna())
    F["vix_back"] = b(vix / vix3 >= 1.0, vix.notna() & vix3.notna())
    F["vix_jump"] = b(vix / vix.shift(5) - 1 >= 0.25, vix.shift(5).notna())
    F["brd_weak"] = b(pct50 < 0.40, pct50.notna())
    F["nhnl_neg"] = b(nhnl < 0, nhnl.notna())
    F["ichi_below"] = b(pos == "below", pos.notna())
    F["ichi_in"] = b(pos == "in", pos.notna())
    F["macro_down"] = b(macro < 0, macro.notna())
    F["nl_down"] = b(nl13 < 0, nl13.notna())
    F["credit_dn"] = b(cr / cr.shift(20) - 1 <= -0.01, cr.shift(20).notna())
    F["skew_hi"] = b(skew >= 140, skew.notna())
    F["vvix_hi"] = b(vvix >= 100, vvix.notna())
    # 연속값(현재 상태 표시·해설용)
    F["px"], F["m20"], F["m60"], F["m200"] = c, m20, m60, m200
    F["vxn"], F["vix"], F["vix_ratio"], F["pct50"], F["nhnl"], F["macro"], F["nl13"] = vxn, vix, vix / vix3, pct50, nhnl, macro, nl13
    # 2026-12-16 국면 재설계 연구(docs/2026-12-16-regime-formula.md)용 연속값 — 위 검정에는 쓰지 않는다
    F["m120"], F["m20s"], F["cr20"] = m120, m20 / m20.shift(5) - 1, cr / cr.shift(20) - 1
    F["vix5"], F["vvix"], F["skew"] = vix / vix.shift(5) - 1, vvix, skew
    # 라벨(수정 종가)
    for h in HS:
        F[f"f{h}"] = adj.shift(-h) / adj - 1
    path = pd.concat([adj.shift(-k) for k in range(1, 21)], axis=1)
    F["mdd20"] = (path.min(axis=1) / adj - 1).where(adj.shift(-20).notna())
    F["d20"] = (F["mdd20"] <= D20_TH).astype(float).where(F["mdd20"].notna())
    back = pd.concat([(c.shift(-k) > m20.shift(-k)) for k in range(1, 11)], axis=1).any(axis=1)
    F["qr10"] = (back & (F["d20"] == 0)).astype(float).where(F["d20"].notna() & c.shift(-10).notna())
    wk = pd.concat([(C0.shift(-k) == "weak") for k in range(1, 11)], axis=1).any(axis=1)
    F["to_weak10"] = wk.astype(float).where(c.shift(-10).notna())
    return F, {"ichi_check": chk, "breadth_etfs": len(etfs)}

BREADTH_SET = set()

# ───────────────────────────── 통계 ─────────────────────────────
def boot_diff(y, f, ep, rng):
    """C0 주의장 날: f=1 평균 − f=0 평균. 연속 구간 단위 군집 부트스트랩."""
    m = np.isfinite(y) & np.isfinite(f) & (ep >= 0)
    y, f, ep = y[m], f[m], ep[m]
    if len(y) == 0:
        return None
    ue, inv = np.unique(ep, return_inverse=True)
    E = len(ue)
    S1 = np.bincount(inv, weights=y * (f == 1), minlength=E)
    N1 = np.bincount(inv, weights=(f == 1).astype(float), minlength=E)
    S0 = np.bincount(inv, weights=y * (f == 0), minlength=E)
    N0 = np.bincount(inv, weights=(f == 0).astype(float), minlength=E)
    n1, n0 = N1.sum(), N0.sum()
    e1, e0 = int((N1 > 0).sum()), int((N0 > 0).sum())
    if n1 < 1 or n0 < 1:
        return {"n1": int(n1), "n0": int(n0), "e1": e1, "e0": e0}
    d = S1.sum() / n1 - S0.sum() / n0
    W = rng.multinomial(E, np.full(E, 1.0 / E), size=B).astype(float)
    with np.errstate(invalid="ignore", divide="ignore"):
        bd = (W @ S1) / (W @ N1) - (W @ S0) / (W @ N0)
    bd = bd[np.isfinite(bd)]
    p = float(min(1.0, 2 * min((bd <= 0).mean(), (bd >= 0).mean()))) if len(bd) else None
    return {"m1": S1.sum() / n1, "m0": S0.sum() / n0, "diff": d, "lo": float(np.percentile(bd, 2.5)) if len(bd) else None,
            "hi": float(np.percentile(bd, 97.5)) if len(bd) else None, "p": p, "n1": int(n1), "n0": int(n0), "e1": e1, "e0": e0}

def bh(ps):
    ps = np.array([1.0 if p is None else p for p in ps], float)
    n = len(ps)
    if not n:
        return []
    o = np.argsort(ps)
    q = np.empty(n)
    prev = 1.0
    for rank, i in reversed(list(enumerate(o, 1))):
        prev = min(prev, ps[i] * n / rank)
        q[i] = prev
    return q.tolist()

def _big(a):
    return a.get("n1", 0) >= 30 and a.get("n0", 0) >= 30 and a.get("e1", 0) >= 5 and a.get("e0", 0) >= 5

def bh_two(rows_all):
    """사후 수정(2026-12-16, 결과를 본 뒤 — docs §4-1): 표본 1~12일 조합의 부트스트랩 p=0(퇴화)이 BH 순위를 앞에서
    차지해 다른 검정의 q를 낮춘다. 사전 등록대로 전체 BH(q_prereg)와 표본 기준(각 칸 30일·5구간)을 채운 검정만의
    BH(q_elig)를 둘 다 내고, 통과는 둘 다 0.10 미만일 때만 인정한다(더 보수적인 쪽)."""
    q_all = bh([a.get("p") for a in rows_all])
    elig = [i for i, a in enumerate(rows_all) if _big(a)]
    q_e = bh([rows_all[i].get("p") for i in elig])
    qe = [None] * len(rows_all)
    for i, q in zip(elig, q_e):
        qe[i] = q
    return q_all, qe, len(elig)

def split_tests(F, rng):
    cm = (F["c0"] == "caution") & (F.index >= SAMPLE_START)
    D = F[cm]
    ep = episodes(cm.values)[cm.values]
    dev = (D.index <= DEV_END)
    out = {}
    for f in FEATS:
        fv = D[f].values.astype(float)
        row = {"ko": FEATS_KO[f], "coverage": rnd(np.isfinite(fv).mean(), 3)}
        for ycol in ("f5", "f20", "f60", "mdd20", "d20"):
            y = D[ycol].values.astype(float)
            r = boot_diff(y, fv, ep, rng)
            rd = boot_diff(y[dev], fv[dev], ep[dev], rng)
            rt = boot_diff(y[~dev], fv[~dev], ep[~dev], rng)
            row[ycol] = {"all": cl(r), "dev": cl(rd, True), "test": cl(rt, True)}
        out[f] = row
    n_elig = {}
    for ycol in ("f20", "d20"):
        qs, qe, n_elig[ycol] = bh_two([out[f][ycol]["all"] for f in FEATS])
        for f, q, q2 in zip(FEATS, qs, qe):
            a, dv, ts = out[f][ycol]["all"], out[f][ycol]["dev"], out[f][ycol]["test"]
            a["q"] = rnd(q, 4)
            a["q_elig"] = rnd(q2, 4) if q2 is not None else None
            same = dv.get("diff") is not None and ts.get("diff") is not None and np.sign(dv["diff"]) == np.sign(ts["diff"]) != 0
            a["pass_prereg"] = bool(q < 0.10 and same and _big(a))
            a["pass"] = bool(a["pass_prereg"] and q2 is not None and q2 < 0.10)
            a["halves_same"] = bool(same)
    return out, {"days": int(cm.sum()), "episodes": int(ep.max() + 1) if len(ep) else 0,
                 "dev_days": int(dev.sum()), "test_days": int((~dev).sum()), "eligible_tests": n_elig}

def cl(r, light=False):
    if not r:
        return {}
    keys = ("diff", "n1", "n0", "e1", "e0") if light else ("m1", "m0", "diff", "lo", "hi", "p", "n1", "n0", "e1", "e0")
    return {k: (rnd(r[k], 5) if isinstance(r.get(k), float) else r.get(k)) for k in keys if k in r}

def pair_tests(F, rng):
    cm = (F["c0"] == "caution") & (F.index >= SAMPLE_START)
    D = F[cm]
    ep = episodes(cm.values)[cm.values]
    dev = (D.index <= DEV_END)
    res = []
    for i, f in enumerate(FEATS):
        for g in FEATS[i + 1:]:
            a, b_ = D[f].values.astype(float), D[g].values.astype(float)
            both = np.where(np.isfinite(a) & np.isfinite(b_), ((a == 1) & (b_ == 1)).astype(float), np.nan)
            row = {"f": f, "g": g}
            for ycol in ("f20", "d20"):
                y = D[ycol].values.astype(float)
                r = boot_diff(y, both, ep, rng)
                rd = boot_diff(y[dev], both[dev], ep[dev], rng)
                rt = boot_diff(y[~dev], both[~dev], ep[~dev], rng)
                row[ycol] = {"all": cl(r), "dev": cl(rd, True), "test": cl(rt, True)}
            res.append(row)
    n_elig = {}
    for ycol in ("f20", "d20"):
        qs, qe, n_elig[ycol] = bh_two([r[ycol]["all"] for r in res])
        for r, q, q2 in zip(res, qs, qe):
            a, dv, ts = r[ycol]["all"], r[ycol]["dev"], r[ycol]["test"]
            a["q"] = rnd(q, 4)
            a["q_elig"] = rnd(q2, 4) if q2 is not None else None
            same = dv.get("diff") is not None and ts.get("diff") is not None and np.sign(dv["diff"]) == np.sign(ts["diff"]) != 0
            a["pass_prereg"] = bool(q < 0.10 and same and _big(a))
            a["pass"] = bool(a["pass_prereg"] and q2 is not None and q2 < 0.10)
    key = lambda r: -abs((r["d20"]["all"].get("diff") or 0) / max(1e-9, (r["d20"]["all"].get("hi") or 1) - (r["d20"]["all"].get("lo") or 0)))
    keep = [r for r in res if any(r[y]["all"].get(k) for y in ("f20", "d20") for k in ("pass", "pass_prereg"))]
    top = sorted([r for r in res if _big(r["d20"]["all"])], key=key)[:12]   # 표본 기준을 채운 조합 중에서만
    seen, out = set(), []
    for r in keep + top:
        k = (r["f"], r["g"])
        if k not in seen:
            seen.add(k)
            out.append(r)
    return {"n_pairs": len(res), "eligible_tests": n_elig,
            "n_pass_f20": sum(r["f20"]["all"].get("pass", False) for r in res),
            "n_pass_d20": sum(r["d20"]["all"].get("pass", False) for r in res),
            "n_pass_prereg_f20": sum(r["f20"]["all"].get("pass_prereg", False) for r in res),
            "n_pass_prereg_d20": sum(r["d20"]["all"].get("pass_prereg", False) for r in res), "rows": out[:30]}

def label_stats(F, col, mask):
    D = F[mask & F[col].notna()]
    out = {}
    for L, g in D.groupby(col):
        r = {"days": int(len(g)), "share": rnd(len(g) / max(1, len(D)), 4)}
        for h in HS:
            y = g[f"f{h}"].dropna()
            r[f"f{h}"] = {"mean": rnd(y.mean() * 100, 3), "med": rnd(y.median() * 100, 3), "up": rnd((y > 0).mean() * 100, 1), "n": int(len(y))}
        m = g["mdd20"].dropna()
        r["mdd20"] = rnd(m.mean() * 100, 3)
        r["p_dd5"] = rnd((m <= -0.05).mean() * 100, 1)
        r["p_dd10"] = rnd((m <= -0.10).mean() * 100, 1)
        r["d20"] = rnd(g["d20"].dropna().mean() * 100, 1)
        r["qr10"] = rnd(g["qr10"].dropna().mean() * 100, 1)
        r["to_weak10"] = rnd(g["to_weak10"].dropna().mean() * 100, 1)
        r["q05_f20"] = rnd(g["f20"].dropna().quantile(0.05) * 100, 3) if g["f20"].notna().sum() > 20 else None
        out[L] = r
    return out

def auc(p, y):
    p, y = np.asarray(p, float), np.asarray(y, float)
    pos, neg = p[y == 1], p[y == 0]
    if len(pos) == 0 or len(neg) == 0:
        return None
    r = pd.Series(np.concatenate([pos, neg])).rank().values
    return float((r[:len(pos)].sum() - len(pos) * (len(pos) + 1) / 2) / (len(pos) * len(neg)))

def oos(F, col, fit, ev):
    """fit 구간 국면별 평균 → ev 구간 예측. D20 브라이어 기술점수·AUC, 20일 수익률 R²."""
    A, Bv = F[fit & F[col].notna()], F[ev & F[col].notna()]
    out = {}
    for y, kind in (("d20", "bin"), ("f20", "cont")):
        a, b_ = A[[col, y]].dropna(), Bv[[col, y]].dropna()
        if len(a) < 100 or len(b_) < 100:
            continue
        clim = a[y].mean()
        means = a.groupby(col)[y].mean()
        cnt = a.groupby(col)[y].count()
        means = means.where(cnt >= 30, clim)
        pred = b_[col].map(means).fillna(clim).values
        yt = b_[y].values
        sse, sse0 = float(((yt - pred) ** 2).sum()), float(((yt - clim) ** 2).sum())
        if kind == "bin":
            out["d20_bss"] = rnd(1 - sse / sse0, 4)
            out["d20_auc"] = rnd(auc(pred, yt), 4)
        else:
            out["f20_r2"] = rnd(1 - sse / sse0, 4)
    return out

def yearly(F, schemes, fitmask_for):
    """연도별 D20 브라이어 기술점수 — 그 해가 아닌 다른 기간(2012~2019 ↔ 2020~)에서 맞춘 국면 평균으로."""
    rows = []
    for y in sorted(set(F.index.year)):
        if y < 2012:
            continue
        ev = (F.index.year == y) & F["d20"].notna().values
        if ev.sum() < 60:
            continue
        r = {"year": int(y)}
        for s in schemes:
            o = oos(F, s, fitmask_for(y), ev)
            r[s] = o.get("d20_bss")
        rows.append(r)
    return rows

def compare(F):
    base = F.index >= SAMPLE_START
    dev, test = base & (F.index <= DEV_END), base & (F.index > DEV_END)
    cols = {"C0": "c0", "ICHI": "ichi", "R1": "r1", "S1": "s1"}
    out = {}
    for s, col in cols.items():
        out[s] = {"all": label_stats(F, col, base), "dev": label_stats(F, col, dev), "test": label_stats(F, col, test),
                  "oos_dev_to_test": oos(F, col, dev, test), "oos_test_to_dev": oos(F, col, test, dev),
                  "episodes": runs([v for v in F.loc[base, col].tolist() if isinstance(v, str)])}
    yrs = yearly(F.rename(columns={v: k for k, v in cols.items()}), list(cols),
                 lambda y: (F.index >= SAMPLE_START) & ((F.index > DEV_END) if y <= 2019 else (F.index <= DEV_END)))
    for s in cols:
        if s == "C0":
            continue
        w = [r for r in yrs if r.get(s) is not None and r.get("C0") is not None]
        out[s]["years_better_than_c0"] = f"{sum(1 for r in w if r[s] > r['C0'])}/{len(w)}"
    # 혼동표 C0 × 비교안(일수)
    conf = {}
    for s in ("ICHI", "R1", "S1"):
        t = pd.crosstab(F.loc[base, "c0"], F.loc[base, cols[s]])
        conf[s] = {str(i): {str(j): int(t.loc[i, j]) for j in t.columns if t.loc[i, j]} for i in t.index}
    # S1 하락전환형 정밀도·재현율(주의장 안)
    cmask = base & (F["c0"] == "caution").values & F["d20"].notna().values
    Dc = F[cmask]
    s1pr = {}
    if len(Dc):
        base_rate = Dc["d20"].mean()
        for L in ("c_turn", "c_pullback", "c_fear", "c_recover"):
            g = Dc[Dc["s1"] == L]
            s1pr[L] = {"days": int(len(g)), "d20": rnd(g["d20"].mean() * 100, 1) if len(g) else None,
                       "recall_d20": rnd(g["d20"].sum() / max(1, Dc["d20"].sum()) * 100, 1)}
        s1pr["caution_all_d20"] = rnd(base_rate * 100, 1)
    return out, yrs, conf, s1pr

def now_state(F):
    last = F.dropna(subset=["c0"]).index[-1]
    r = F.loc[last]
    g = lambda k, d=2: rnd(r.get(k), d)
    return {"date": str(last.date()), "c0": r["c0"], "ichi": r["ichi"], "r1": r["r1"], "s1": r["s1"],
            "px": g("px"), "m20": g("m20"), "m60": g("m60"), "m200": g("m200"), "vxn": g("vxn"), "vix": g("vix"),
            "vix_ratio": g("vix_ratio", 3), "pct50": g("pct50", 3), "nhnl": g("nhnl", 3), "macro": g("macro", 3), "nl13": g("nl13", 4),
            "U": None if pd.isna(r.get("U")) else bool(r.get("U")),
            "flags": {f: (None if pd.isna(r.get(f)) else bool(r.get(f))) for f in FEATS}}

def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--repo", default=".")
    ap.add_argument("--out", default=None)
    ap.add_argument("--labels-out", default=None)
    ap.add_argument("--features-out", default=None, help="날짜별 연속 특징 CSV(국면 재설계 연구용)")
    ap.add_argument("--synthetic", action="store_true")
    a = ap.parse_args()
    repo = os.path.abspath(a.repo)
    out_path = a.out or os.path.join(repo, "backtest", "regime-research.json")
    t0 = time.time()
    today = str(ED.now_et().date())
    sess = pd.bdate_range(START, today)
    tmp = os.path.join(os.environ.get("RUNNER_TEMP", "/tmp"), "regime-research")
    os.makedirs(tmp, exist_ok=True)
    M = import_main()
    theme_etfs = sorted({e for t in ED.THEMES for e in t.get("etf", [])})
    BREADTH_SET.update(SECTOR + theme_etfs)
    tick = sorted(set(VOLS + OTHER + SECTOR + theme_etfs))
    log(f"가격: QQQ(비수정) + {len(tick)}종목")
    qraw = fetch_qqq_raw(a.synthetic, sess)
    px = OX.fetch_prices(tick, START, synthetic=a.synthetic, sess=sess)
    C = LR.frames_to(px, "Close")
    if not a.synthetic:
        qraw = qraw[qraw.index.isin(LR.drop_partial(qraw[["Close"]].rename(columns={"Close": "QQQ"}), "XNYS", "America/New_York").index)]
    miss = [t for t in tick if t not in C]
    pit, lag_rows, chk = None, [], {}
    try:
        Z, lag_of, lag_rows, chk = LR.econ_inputs(repo, tmp, today, a.synthetic)
        pit = LR.EconPIT(Z, lag_of)     # pit.ind 원소의 첫 칸이 REG dict(kind·mkt 포함)
    except Exception as e:
        log("  실물경제 실패:", e)
        chk = {"error": str(e)[:200]}
        lag_of = {}
    nlw = None
    try:
        L = json.load(open(os.path.join(repo, "backtest", "liquidity.json"), encoding="utf-8"))
        w = L.get("weekly") or {}
        nlw = pd.Series(pd.to_numeric(w.get("nl"), errors="coerce"), index=pd.to_datetime(w.get("d"))).dropna().sort_index()
        log(f"  순유동성 주간 {len(nlw)}개 {nlw.index[0].date()}~{nlw.index[-1].date()}")
    except Exception as e:
        log("  순유동성 실패:", e)
    F, info = build(qraw, C, pit, lag_of, nlw, M, a.synthetic)
    rng = np.random.default_rng(20261216)
    log("주의장 단독 분할 검정…")
    single, cinfo = split_tests(F, rng)
    log("교집합 검정…")
    pairs = pair_tests(F, rng)
    log("국면 비교…")
    comp, yrs, conf, s1pr = compare(F)
    cov = {f: rnd(F.loc[F.index >= SAMPLE_START, f].notna().mean(), 3) for f in FEATS}
    res = {"meta": {"generated_et": ED.now_et().strftime("%Y-%m-%d %H:%M ET"), "prereg_version": PREREG_VER, "synthetic": a.synthetic,
                    "prereg_doc": "docs/2026-12-16-regime-research.md", "sample_start": str(SAMPLE_START.date()),
                    "dev": ["2012-01-01", str(DEV_END.date())], "test_start": "2020-01-01", "last": str(F.dropna(subset=["c0"]).index[-1].date()),
                    "horizons": HS, "d20_threshold_pct": D20_TH * 100, "fear_vxn": FEAR_VXN, "bootstrap": B,
                    "missing_prices": miss, "breadth_etfs": info["breadth_etfs"], "ichi_check": info["ichi_check"],
                    "note": "연구 자료(원장 아님). 운영 국면 판정·evaluate는 바꾸지 않았다. 옵션 감마 노출(GEX) 과거 이력은 무료 공식 자료가 없어 변동성 기간구조·VIX 급등·VVIX·SKEW 대용치로만 본다."},
           "labels_ko": LBL_KO, "features_ko": FEATS_KO, "coverage": cov,
           "econ": {"lags": lag_rows[:60], "check": chk},
           "caution": cinfo, "single": single, "pairs": pairs,
           "schemes": comp, "yearly_d20_bss": yrs, "confusion": conf, "s1_precision": s1pr, "now": now_state(F)}
    if a.labels_out:
        Lb = F.loc[F.index >= pd.Timestamp("2015-01-01"), ["c0", "ichi", "r1", "s1"]].dropna()
        json.dump({"dates": [str(d.date()) for d in Lb.index], "C0": Lb["c0"].tolist(), "ICHI": Lb["ichi"].tolist(),
                   "R1": Lb["r1"].tolist(), "S1": Lb["s1"].tolist(), "S1_trade": S1_TRADE}, open(a.labels_out, "w"))
        log(f"라벨 {len(Lb)}일 → {a.labels_out}")
    if a.features_out:
        cols = ["c0", "px", "m20", "m60", "m120", "m200", "m20s", "vxn", "vix", "vix_ratio", "vix5", "vvix", "skew", "pct50", "nhnl",
                "cr20", "nl13", "macro"] + [f"f{h}" for h in HS] + ["mdd20", "d20"]
        F[cols].to_csv(a.features_out, index_label="date", float_format="%.6g")
        log(f"특징 {len(F)}일 → {a.features_out}")
    ED.jsave(out_path, ED.clean(res))
    log(f"저장 {out_path} · {os.path.getsize(out_path) / 1024:.0f}KB · {time.time() - t0:.0f}s")

if __name__ == "__main__":
    main()
