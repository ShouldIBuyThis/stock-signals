#!/usr/bin/env python3
"""국면 판정 재설계 · 주의장 전용 산식 · 국면별 맞춤 산식 — 사전 등록 docs/2026-12-16-regime-formula.md (결과 보기 전 고정).

연구 자료(원장 아님). 운영 market_state()·evaluate()·원장은 바꾸지 않는다.

  python tools/regime-formula.py market --mf features.csv --out A.json --labels-out labels.json
  python tools/regime-formula.py stock  --rows rows.csv --a A.json --out backtest/regime-formula.json
"""
import argparse, json, math, os, time
import numpy as np
import pandas as pd

T0 = time.time()
SEED = 20261216
B = 2000
COST = 0.20                       # 왕복 %, 사전 등록
HS = [5, 10, 20, 60]
TOPN, MIN_ELIG = 5, 10
EVAL_START = pd.Timestamp("2016-01-01")
OOS_START = 2017
WF_FIRST, WF_END, IND_START = pd.Timestamp("2019-07-01"), pd.Timestamp("2023-12-31"), pd.Timestamp("2024-01-01")
DEV = (pd.Timestamp("2017-01-01"), pd.Timestamp("2023-12-31"))
DEV_MID = pd.Timestamp("2020-12-31")
LV = ["strong", "neutral", "caution", "weak"]
LV_KO = {"strong": "강세장", "neutral": "중립장", "caution": "주의장", "weak": "약세장"}
FEATS = ["rsi", "bb_pos", "stoch_k", "vol_ratio", "pct_from_high", "pct_from_low", "dev20", "dev60", "dev200", "ma20_slope", "ret20", "rs20",
         "atr_pct", "macd_n", "change_1d", "run3_sum", "range10", "vol3_ratio", "w_rsi", "w_ma20_pos", "m_ma6_pos", "loww"]
FEATS_KO = {"rsi": "RSI", "bb_pos": "볼린저 %B", "stoch_k": "스토캐스틱K", "vol_ratio": "거래량비", "pct_from_high": "52주 고점 대비",
            "pct_from_low": "52주 저점 대비", "dev20": "20일선 이격", "dev60": "60일선 이격", "dev200": "200일선 이격", "ma20_slope": "20일선 기울기",
            "ret20": "20일 수익", "rs20": "20일 상대강도", "atr_pct": "ATR%", "macd_n": "MACD 히스토그램/가격", "change_1d": "1일 변화",
            "run3_sum": "3일 누적", "range10": "10일 범위", "vol3_ratio": "3일 거래량비", "w_rsi": "주봉 RSI", "w_ma20_pos": "20주선 이격",
            "m_ma6_pos": "6개월선 이격", "loww": "아랫꼬리 비율"}
EXCL_KO = {"x_atr": "ATR% 그날 상위 10%", "x_far": "52주 고점 −40% 이하", "x_rsi": "RSI 75 이상", "x_drop": "1일 −5% 이하",
           "x_ext": "20일선 +15% 이상", "x_vol": "거래량비 3 이상", "x_crash": "20일 수익 −25% 이하"}
GROUPS_KO = {"trend": "추세", "vol": "변동성", "breadth": "시장 폭", "credit": "신용", "liq": "유동성", "macro": "실물경제", "opt": "옵션 대용"}


def log(*a):
    print(f"[{time.time() - T0:7.0f}s]", *a, flush=True)


def rnd(x, d=3):
    try:
        x = float(x)
        return round(x, d) if math.isfinite(x) else None
    except Exception:
        return None


def nw_t(x, lag):
    """평균의 뉴이-웨스트 t."""
    x = np.asarray(x, float)
    x = x[np.isfinite(x)]
    n = len(x)
    if n < 8:
        return None, n
    e = x - x.mean()
    s = (e @ e) / n
    for k in range(1, min(lag, n - 1) + 1):
        s += 2 * (1 - k / (lag + 1)) * (e[k:] @ e[:-k]) / n
    if s <= 0:
        return None, n
    return float(x.mean() / math.sqrt(s / n)), n


def p_two(t):
    if t is None:
        return None
    return float(math.erfc(abs(t) / math.sqrt(2)))


def bh(ps):
    ps = np.array([1.0 if p is None else p for p in ps], float)
    n = len(ps)
    o = np.argsort(ps)
    q = np.empty(n)
    run = 1.0
    for r in range(n - 1, -1, -1):
        i = o[r]
        run = min(run, ps[i] * n / (r + 1))
        q[i] = run
    return q.tolist()


# ───────────────────────────── A. 국면 ─────────────────────────────

def ez(x):
    m = x.expanding(min_periods=504).mean()
    s = x.expanding(min_periods=504).std()
    return ((x - m) / s).clip(-4, 4)


def groups(M):
    px = M["px"]
    comp = {"trend": [px / M["m20"] - 1, px / M["m60"] - 1, px / M["m200"] - 1, M["m20s"]],
            "vol": [-M["vxn"], -M["vix_ratio"]],
            "breadth": [M["pct50"], M["nhnl"]],
            "credit": [M["cr20"]],
            "liq": [M["nl13"]],
            "macro": [M["macro"]],
            "opt": [-M["vix5"], -M["vvix"]]}
    G = pd.DataFrame({g: pd.concat([ez(x) for x in xs], axis=1).mean(axis=1, skipna=True) for g, xs in comp.items()}, index=M.index)
    return G


def label_stats(M, lab):
    o = {}
    for L in LV:
        m = (lab == L)
        if m.sum() == 0:
            o[L] = {"days": 0}
            continue
        r = {"days": int(m.sum()), "episodes": int(((m != m.shift()) & m).sum())}
        for h in [1, 5, 10, 20, 60]:
            v = M.loc[m, f"f{h}"].dropna() * 100
            r[f"f{h}"] = {"mean": rnd(v.mean(), 2), "med": rnd(v.median(), 2), "up": rnd((v > 0).mean() * 100, 1), "n": int(len(v))}
        dd = M.loc[m, "mdd20"].dropna() * 100
        r["mdd20"] = rnd(dd.mean(), 2)
        r["d20"] = rnd(M.loc[m, "d20"].dropna().mean() * 100, 1)
        r["p_dd5"] = rnd((dd <= -5).mean() * 100, 1)
        r["p_dd10"] = rnd((dd <= -10).mean() * 100, 1)
        o[L] = r
    return o


def auc(p, y):
    p, y = np.asarray(p, float), np.asarray(y, float)
    pos, neg = p[y == 1], p[y == 0]
    if len(pos) == 0 or len(neg) == 0:
        return None
    r = pd.Series(np.concatenate([pos, neg])).rank().values
    return float((r[:len(pos)].sum() - len(pos) * (len(pos) + 1) / 2) / (len(pos) * len(neg)))


def market(a):
    M = pd.read_csv(a.mf, index_col=0, parse_dates=True)
    M = M[~M.index.duplicated()].sort_index()
    G = groups(M)
    ng = G.notna().sum(axis=1)
    cmp_ = G.mean(axis=1, skipna=True).where(ng >= 4)
    c0 = M["c0"]
    CMP = pd.Series(np.select([cmp_ >= 0.5, cmp_ >= 0, cmp_ >= -0.5], ["strong", "neutral", "caution"], "weak"), index=M.index).where(cmp_.notna())
    up = {"weak": "caution", "caution": "neutral"}
    dn = {"strong": "neutral", "neutral": "caution"}
    OVL = c0.copy()
    OVL[(cmp_ >= 0.5) & c0.isin(list(up))] = c0[(cmp_ >= 0.5) & c0.isin(list(up))].map(up)
    OVL[(cmp_ <= -0.5) & c0.isin(list(dn))] = c0[(cmp_ <= -0.5) & c0.isin(list(dn))].map(dn)
    OVL = OVL.where(cmp_.notna() & c0.notna())
    # WFL — 매년 1월 1일 재학습(라벨이 끝난 과거만)
    from sklearn.linear_model import LogisticRegression
    X = G.fillna(0.0)
    WFL = pd.Series(index=M.index, dtype=object)
    pos = pd.Series(np.arange(len(M)), index=M.index)
    coefs = {}
    last_year = M.index[-1].year
    for Y in range(EVAL_START.year, last_year + 1):
        t0 = pd.Timestamp(f"{Y}-01-01")
        cut = pos[M.index < t0]
        if len(cut) < 300:
            continue
        end = cut.iloc[-1] - 20
        tr = (pos <= end) & (M.index >= pd.Timestamp("2012-01-01")) & M["d20"].notna() & (ng >= 4)
        if tr.sum() < 500 or M.loc[tr, "d20"].nunique() < 2:
            continue
        lr = LogisticRegression(C=1.0, max_iter=1000).fit(X[tr].values, M.loc[tr, "d20"].values.astype(int))
        ptr = lr.predict_proba(X[tr].values)[:, 1]
        qs = np.quantile(ptr, [0.25, 0.5, 0.75])
        te = (M.index >= t0) & (M.index < pd.Timestamp(f"{Y + 1}-01-01")) & (ng >= 4)
        if te.sum() == 0:
            continue
        p = lr.predict_proba(X[te].values)[:, 1]
        WFL[te] = np.select([p <= qs[0], p <= qs[1], p <= qs[2]], ["strong", "neutral", "caution"], "weak")
        coefs[str(Y)] = {g: rnd(c, 3) for g, c in zip(G.columns, lr.coef_[0])}
    S = {"C0": c0, "CMP": CMP, "OVL": OVL, "WFL": WFL}
    E = M.index >= EVAL_START
    common = E & c0.notna() & CMP.notna() & OVL.notna() & WFL.notna()
    log(f"국면안 공통 평가일 {int(common.sum())} ({M.index[common][0].date() if common.any() else '-'}~)")
    res = {"schemes": {}, "groups_ko": GROUPS_KO, "wfl_coef": coefs}
    # 표본 외 매핑: 매년 그 이전(2016~) 자료로 라벨→D20·20일 수익 추정
    oos = {k: {"y": [], "p": [], "c": [], "f": [], "fp": [], "fc": [], "yr": []} for k in S}
    for Y in range(OOS_START, last_year + 1):
        t0 = pd.Timestamp(f"{Y}-01-01")
        cut = pos[M.index < t0]
        end = cut.iloc[-1] - 20 if len(cut) else -1
        trm = common & (pos <= end) & M["d20"].notna()
        tem = common & (M.index >= t0) & (M.index < pd.Timestamp(f"{Y + 1}-01-01")) & M["d20"].notna() & M["f20"].notna()
        if trm.sum() < 200 or tem.sum() == 0:
            continue
        clim, fclim = M.loc[trm, "d20"].mean(), M.loc[trm, "f20"].mean()
        for k, lab in S.items():
            mp = M[trm].groupby(lab[trm])["d20"].mean()
            fm = M[trm].groupby(lab[trm])["f20"].mean()
            lt = lab[tem]
            oos[k]["y"] += M.loc[tem, "d20"].tolist()
            oos[k]["p"] += lt.map(mp).fillna(clim).tolist()
            oos[k]["c"] += [clim] * int(tem.sum())
            oos[k]["f"] += M.loc[tem, "f20"].tolist()
            oos[k]["fp"] += lt.map(fm).fillna(fclim).tolist()
            oos[k]["fc"] += [fclim] * int(tem.sum())
            oos[k]["yr"] += [Y] * int(tem.sum())
    for k, lab in S.items():
        o = oos[k]
        y, p, c, f, fp, fc, yr = (np.array(o[x], float) for x in ("y", "p", "c", "f", "fp", "fc", "yr"))
        r = {"by_label": label_stats(M[common], lab[common]), "days": int(common.sum())}
        if len(y):
            bs, bc = np.mean((p - y) ** 2), np.mean((c - y) ** 2)
            r["oos"] = {"n": int(len(y)), "bss": rnd(1 - bs / bc, 4), "auc": rnd(auc(p, y), 3),
                        "r2": rnd(1 - np.sum((f - fp) ** 2) / np.sum((f - fc) ** 2), 4)}
            yb = {}
            for Y in sorted(set(yr.astype(int))):
                m = yr == Y
                bcy = np.mean((c[m] - y[m]) ** 2)
                yb[str(Y)] = rnd(1 - np.mean((p[m] - y[m]) ** 2) / bcy, 4) if bcy > 0 else None
            r["oos_yearly_bss"] = yb
        d20s = [r["by_label"][L].get("d20") for L in LV]
        r["monotone_d20"] = bool(all(x is not None for x in d20s) and all(d20s[i] < d20s[i + 1] for i in range(3)))
        res["schemes"][k] = r
    c0y = res["schemes"]["C0"].get("oos_yearly_bss", {})
    for k in S:
        if k == "C0":
            continue
        r = res["schemes"][k]
        yy = r.get("oos_yearly_bss", {})
        better = sum(1 for Y, v in yy.items() if v is not None and c0y.get(Y) is not None and v > c0y[Y])
        tot = sum(1 for Y, v in yy.items() if v is not None and c0y.get(Y) is not None)
        r["years_better_than_c0"] = [better, tot]
        o, oc = r.get("oos", {}), res["schemes"]["C0"].get("oos", {})
        r["rule"] = {"(1) BSS·R² ≥ C0": bool(o.get("bss") is not None and oc.get("bss") is not None and o["bss"] >= oc["bss"] and o.get("r2") is not None and oc.get("r2") is not None and o["r2"] >= oc["r2"]),
                     "(2) 해마다 C0보다 나은 해 > 절반": bool(tot and better * 2 > tot),
                     "(3) D20 단조": r["monotone_d20"]}
        r["confusion_vs_c0"] = {f"{a_}>{b_}": int(((c0 == a_) & (S[k] == b_) & common).sum()) for a_ in LV for b_ in LV if a_ != b_ and ((c0 == a_) & (S[k] == b_) & common).sum() > 0}
    # 지금
    lastd = M.index[ng >= 4][-1] if (ng >= 4).any() else M.index[-1]
    res["now"] = {"date": str(lastd.date()), "cmp": rnd(cmp_.get(lastd), 3), "groups": {g: rnd(G.loc[lastd, g], 2) for g in G.columns},
                  "labels": {k: (None if pd.isna(S[k].get(lastd)) else S[k].get(lastd)) for k in S}}
    res["meta"] = {"eval_start": str(EVAL_START.date()), "oos_from": OOS_START, "cmp_cut": [-0.5, 0, 0.5], "coverage": {g: rnd(G.loc[E, g].notna().mean(), 3) for g in G.columns}}
    json.dump(res, open(a.out, "w"), ensure_ascii=False)
    keep = M.index >= pd.Timestamp("2015-01-01")
    lb = {"dates": [str(d.date()) for d in M.index[keep]], "schemes": ["CMP", "OVL", "WFL"]}
    for k in ("CMP", "OVL", "WFL"):
        lb[k] = [None if pd.isna(v) else v for v in S[k][keep]]
    json.dump(lb, open(a.labels_out, "w"))
    log("저장", a.out, a.labels_out)


# ───────────────────────────── B·C. 종목 선정 ─────────────────────────────

def prep(rows):
    D = pd.read_csv(rows, dtype={"tk": str, "lvl": str})
    D["date"] = pd.to_datetime(D["date"])
    D = D[D["lvl"].isin(LV)].copy()
    for h in HS:
        r = D[f"r{h}"]
        D[f"ex{h}"] = r - D.groupby("date")[f"r{h}"].transform("mean")
        D[f"n{h}"] = r - COST
    dates = np.sort(D["date"].unique())
    D["dpos"] = np.searchsorted(dates, D["date"].values)
    D["month"] = D["date"].dt.to_period("M").astype(str)
    D["x_atr"] = D.groupby("date")["atr_pct"].rank(pct=True) >= 0.9
    D["x_far"] = D["pct_from_high"] <= -40
    D["x_rsi"] = D["rsi"] >= 75
    D["x_drop"] = D["change_1d"] <= -5
    D["x_ext"] = D["dev20"] >= 15
    D["x_vol"] = D["vol_ratio"] >= 3
    D["x_crash"] = D["ret20"] <= -25
    return D, dates


def daily_ic(S, f, tgt="ex20"):
    x = S[["date", f, tgt]].dropna()
    if x.empty:
        return pd.Series(dtype=float)
    x = x[x.groupby("date")[f].transform("count") >= 8]
    if x.empty:
        return pd.Series(dtype=float)
    # 날짜별 순위 상관(스피어만) = 순위끼리의 피어슨 상관 — 날짜마다 apply하면 느려서 합으로 계산(같은 값)
    k = x["date"]
    a_ = x.groupby("date")[f].rank()
    b_ = x.groupby("date")[tgt].rank()
    a_ = a_ - a_.groupby(k).transform("mean")
    b_ = b_ - b_.groupby(k).transform("mean")
    num = (a_ * b_).groupby(k).sum()
    den = np.sqrt((a_ * a_).groupby(k).sum() * (b_ * b_).groupby(k).sum())
    return (num / den.where(den > 0)).dropna()


def ic_table(S):
    o = {}
    for f in FEATS:
        ic = daily_ic(S, f)
        t, n = nw_t(ic.values, 20)
        o[f] = {"ic": rnd(ic.mean(), 4) if len(ic) else None, "t": rnd(t, 2), "days": int(n), "p": p_two(t)}
    q = bh([o[f]["p"] for f in FEATS])
    for f, qq in zip(FEATS, q):
        o[f]["q"] = rnd(qq, 4)
    return o


def learn(S):
    tab = ic_table(S)
    ok = [f for f in FEATS if tab[f]["t"] is not None and abs(tab[f]["t"]) >= 2]
    sel = sorted(ok, key=lambda f: -abs(tab[f]["t"]))[:5]
    feats = [{"f": f, "sign": 1 if tab[f]["ic"] > 0 else -1, "ic": tab[f]["ic"], "t": tab[f]["t"]} for f in sel]
    excl = []
    for x in EXCL_KO:
        m = S[x] & S["ex20"].notna()
        if m.sum() < 30:
            continue
        dm = (S[m].groupby("date")["ex20"].mean() - S[S["ex20"].notna()].groupby("date")["ex20"].mean()).dropna()
        t, n = nw_t(dm.values, 20)
        mean_ex = S.loc[m, "ex20"].mean()
        if t is not None and mean_ex <= -1.0 and t <= -2:
            excl.append({"x": x, "mean_ex20": rnd(mean_ex, 2), "t": rnd(t, 2), "n": int(m.sum())})
    # 교집합: 상위 8개 지표의 '그날 상위 1/3' 쌍
    top8 = sorted([f for f in FEATS if tab[f]["t"] is not None], key=lambda f: -abs(tab[f]["t"]))[:8]
    pairs = []
    if len(top8) >= 2:
        hi = {f: (S.groupby("date")[f].rank(pct=True) >= 2 / 3) if (tab[f]["ic"] or 0) > 0 else (S.groupby("date")[f].rank(pct=True) <= 1 / 3) for f in top8}
        allm = S[S["ex20"].notna()].groupby("date")["ex20"].mean()
        for i in range(len(top8)):
            for j in range(i + 1, len(top8)):
                m = hi[top8[i]] & hi[top8[j]] & S["ex20"].notna()
                if m.sum() < 30:
                    pairs.append({"a": top8[i], "b": top8[j], "n": int(m.sum()), "p": None})
                    continue
                dm = (S[m].groupby("date")["ex20"].mean() - allm).dropna()
                t, n = nw_t(dm.values, 20)
                pairs.append({"a": top8[i], "b": top8[j], "n": int(m.sum()), "mean_ex20": rnd(S.loc[m, "ex20"].mean(), 2), "t": rnd(t, 2), "p": p_two(t)})
        q = bh([p["p"] for p in pairs])
        for p, qq in zip(pairs, q):
            p["q"] = rnd(qq, 4)
            p["pass"] = bool(p["p"] is not None and qq < 0.10 and (p.get("mean_ex20") or 0) > 0)
    return {"feats": feats, "excl": excl, "pairs": [p for p in pairs if p.get("pass")], "pairs_tested": len(pairs),
            "ic": {f: {k: tab[f][k] for k in ("ic", "t", "q")} for f in FEATS}, "top8": top8}


def apply(F, S):
    """F: learn() 결과, S: 적용할 행. 상위 5개 선정 행과 교집합 선정 행을 돌려준다."""
    if not F["feats"]:
        return S.iloc[0:0], S.iloc[0:0]
    E = S.copy()
    for e in F["excl"]:
        E = E[~E[e["x"]]]
    E = E[E.groupby("date")["date"].transform("count") >= MIN_ELIG]
    if E.empty:
        return E, E
    sc = 0
    for f in F["feats"]:
        r = E.groupby("date")[f["f"]].rank(pct=True)
        sc = sc + (r if f["sign"] > 0 else 1 - r).fillna(0.5)
    E = E.assign(score=sc / len(F["feats"]))
    pick = E.sort_values(["date", "score"], ascending=[True, False]).groupby("date").head(TOPN)
    pr = S.iloc[0:0]
    if F["pairs"]:
        m = pd.Series(False, index=S.index)
        for p in F["pairs"]:
            ra, rb = S.groupby("date")[p["a"]].rank(pct=True), S.groupby("date")[p["b"]].rank(pct=True)
            ca = ra >= 2 / 3 if (F["ic"][p["a"]]["ic"] or 0) > 0 else ra <= 1 / 3
            cb = rb >= 2 / 3 if (F["ic"][p["b"]]["ic"] or 0) > 0 else rb <= 1 / 3
            m |= ca & cb
        pr = S[m]
    return pick, pr


def stats(X):
    o = {"n_days": int(X["date"].nunique()) if len(X) else 0}
    for h in HS:
        v = X[f"n{h}"].dropna()
        if len(v) == 0:
            o[str(h)] = {"n": 0}
            continue
        r = X.loc[v.index, f"r{h}"]
        ex = X.loc[v.index, f"ex{h}"] - COST
        dd = X.loc[v.index, f"dd{h}"]
        w, l = (r > 1).sum(), (r < -1).sum()
        o[str(h)] = {"n": int(len(v)), "win": rnd((v > 0).mean() * 100, 1), "win_site": rnd(w / (w + l) * 100, 1) if (w + l) else None,
                     "mean": rnd(v.mean(), 2), "med": rnd(v.median(), 2), "ex": rnd(ex.mean(), 2), "loss": rnd((v < 0).mean() * 100, 1),
                     "loss10": rnd((v <= -10).mean() * 100, 1), "mdd": rnd(dd.mean(), 2), "mdd_p10": rnd(dd.quantile(0.10), 2)}
    return o


def boot_diff(A, Bx, h=20, rng=None):
    """월 군집 부트스트랩 — (A 비용 뒤 초과 평균) − (B …) 95% 구간."""
    ka, kb = f"ex{h}", f"ex{h}"
    a = A[["month", ka]].dropna()
    b = Bx[["month", kb]].dropna()
    if len(a) < 10 or len(b) < 10:
        return None
    months = sorted(set(a["month"]) | set(b["month"]))
    ga = a.groupby("month")[ka].agg(["sum", "count"]).reindex(months).fillna(0).values
    gb = b.groupby("month")[kb].agg(["sum", "count"]).reindex(months).fillna(0).values
    idx = rng.integers(0, len(months), size=(B, len(months)))
    sa, ca = ga[idx, 0].sum(1), ga[idx, 1].sum(1)
    sb, cb = gb[idx, 0].sum(1), gb[idx, 1].sum(1)
    ok = (ca > 0) & (cb > 0)
    d = sa[ok] / ca[ok] - sb[ok] / cb[ok]
    est = a[ka].mean() - b[kb].mean()
    return {"diff": rnd(est, 2), "lo": rnd(np.quantile(d, 0.025), 2), "hi": rnd(np.quantile(d, 0.975), 2), "months": len(months)}


def walk(D, dates, setmask, rng):
    """setmask: 학습·적용할 행(예: 주의장). 워크포워드 + 독립 검증 선정 결과와 매 시점 산식."""
    refits = pd.date_range(WF_FIRST, WF_END, freq="6MS")
    picks, prs, forms = [], [], []
    for k, t in enumerate(refits):
        t_end = refits[k + 1] if k + 1 < len(refits) else IND_START
        cp = np.searchsorted(dates, np.datetime64(t))
        tr = D[setmask & (D["dpos"] <= cp - 21) & (D["date"] >= DEV[0])]
        te = D[setmask & (D["date"] >= t) & (D["date"] < t_end)]
        F = learn(tr) if len(tr) >= 200 else {"feats": [], "excl": [], "pairs": [], "ic": {}, "top8": [], "pairs_tested": 0}
        forms.append({"refit": str(t.date()), "train_rows": int(len(tr)), "feats": F["feats"], "excl": [e["x"] for e in F["excl"]],
                      "pairs": [f'{p["a"]}∧{p["b"]}' for p in F["pairs"]]})
        if len(te):
            p, pr = apply(F, te)
            picks.append(p)
            prs.append(pr)
    cp = np.searchsorted(dates, np.datetime64(IND_START))
    tr = D[setmask & (D["dpos"] <= cp - 21) & (D["date"] >= DEV[0])]
    FI = learn(tr) if len(tr) >= 200 else {"feats": [], "excl": [], "pairs": [], "ic": {}, "top8": [], "pairs_tested": 0}
    ti = D[setmask & (D["date"] >= IND_START)]
    pi, pri = apply(FI, ti) if len(ti) else (ti, ti)
    cat = lambda xs: pd.concat(xs) if xs else D.iloc[0:0]
    return {"wf_pick": cat(picks), "wf_pair": cat(prs), "ind_pick": pi, "ind_pair": pri, "forms": forms,
            "frozen": {"train_rows": int(len(tr)), "feats": FI["feats"], "excl": FI["excl"], "pairs": FI["pairs"], "pairs_tested": FI["pairs_tested"]}}


def compare_block(D, setmask, W, rng, label):
    out = {}
    for per, lo, hi, pk, pp in (("independent", IND_START, pd.Timestamp("2100-01-01"), "ind_pick", "ind_pair"),
                                ("walkforward", WF_FIRST, IND_START, "wf_pick", "wf_pair")):
        base = D[setmask & (D["date"] >= lo) & (D["date"] < hi)]
        strong = base[base["g"] == 5]
        buy4 = base[base["g"] >= 4]
        new = W[pk]
        r = {"universe": stats(base), "ops_strong": stats(strong), "ops_buy4": stats(buy4), "new": stats(new),
             "new_pairs": stats(W[pp]) if len(W[pp]) else {"n_days": 0},
             "diff_new_vs_strong": {str(h): boot_diff(new, strong, h, rng) for h in HS},
             "diff_new_vs_buy4": {str(h): boot_diff(new, buy4, h, rng) for h in HS},
             "diff_new_vs_universe": {str(h): boot_diff(new, base, h, rng) for h in HS},
             "days": int(base["date"].nunique())}
        out[per] = r
    log(f"  {label}: 독립 선정 {len(W['ind_pick'])} · 워크포워드 {len(W['wf_pick'])}")
    return out


def judge_b(C):
    def ok(per):
        r = C[per]
        s, n = r["ops_strong"].get("20", {}), r["new"].get("20", {})
        d = r["diff_new_vs_strong"].get("20") or {}
        c1 = bool(n.get("win") is not None and s.get("win") is not None and n["win"] >= s["win"] and d.get("lo") is not None and d["lo"] > 0)
        c2 = bool(n.get("loss") is not None and s.get("loss") is not None and n["loss"] - s["loss"] <= 2 and (n.get("mdd") or 0) - (s.get("mdd") or 0) >= -2)
        c4 = all(((r["diff_new_vs_strong"].get(str(h)) or {}).get("diff") or 0) > 0 for h in HS)
        return {"(1) 20일 승률 ≥ 운영 강한매수 ∧ 초과 차이 하한 > 0": c1, "(2) 손실률·낙폭 악화 2%p 이하": c2, "(4) 5·10·20·60일 같은 방향": c4}
    i, w = ok("independent"), ok("walkforward")
    c3 = (C["independent"]["new"].get("20", {}).get("n") or 0) >= 30
    return {"independent": i, "walkforward": w, "(3) 독립 기간 30건 이상": c3,
            "candidate": bool(all(i.values()) and all(w.values()) and c3)}


def stock(a):
    rng = np.random.default_rng(SEED)
    D, dates = prep(a.rows)
    log(f"행 {len(D)} · 종목 {D['tk'].nunique()} · {D['date'].min().date()}~{D['date'].max().date()}")
    res = {"meta": {"prereg_doc": "docs/2026-12-16-regime-formula.md", "cost_pct": COST, "horizons": HS, "topn": TOPN, "bootstrap": B,
                    "wf": [str(WF_FIRST.date()), str(WF_END.date())], "independent_from": str(IND_START.date()),
                    "rows": int(len(D)), "tickers": int(D["tk"].nunique()), "window": [str(D["date"].min().date()), str(D["date"].max().date())],
                    "days_by_level": {L: int(D.loc[D["lvl"] == L, "date"].nunique()) for L in LV},
                    "note": "소급 백테스트(원장 아님) · 현재 관심종목 미국 종목 · 생존 편향 · 신호 당일 종가 진입 · 왕복 0.20% 차감 · 운영 evaluate()는 2025~2026 자료로 다듬어져 독립 기간에서 유리할 수 있음"},
           "feats_ko": FEATS_KO, "excl_ko": EXCL_KO, "lv_ko": LV_KO}
    # A의 매매 효과(산식 고정·국면만 바꿈) — 공통 창 2016~
    if a.a and os.path.exists(a.a):
        res["A"] = json.load(open(a.a))
    trade = {}
    alts = [c[2:] for c in D.columns if c.startswith("g_")]
    mid = dates[len(dates) // 2]
    for sc in ["C0"] + alts:
        g = D["g"] if sc == "C0" else D[f"g_{sc}"]
        o = {}
        for nm, m in (("strong", g == 5), ("buy4", g >= 4)):
            X = D[m.fillna(False)]
            o[nm] = {"all": stats(X), "first": stats(X[X["date"] < mid]), "second": stats(X[X["date"] >= mid])}
        if sc != "C0":
            s0, s1 = D["g"] == 5, (g == 5).fillna(False)
            o["removed"] = stats(D[s0 & ~s1])
            o["added"] = stats(D[~s0 & s1])
            o["kept"] = stats(D[s0 & s1])
        trade[sc] = o
    res["A_trade"] = {"halves_split": str(pd.Timestamp(mid).date()), "schemes": trade}
    # 사전 등록 §3 개선 판정 (4)(5) — 매수 이상(강한매수+매수관심) 전체 합계로 본다(국면별로 나눠 보면 이동 착시가 생긴다)
    def ge(x, y, h="20"):
        a_, b_ = x.get(h, {}), y.get(h, {})
        return bool(a_.get("win") is not None and b_.get("win") is not None and a_.get("ex") is not None and b_.get("ex") is not None
                    and a_["win"] >= b_["win"] and a_["ex"] >= b_["ex"])
    fin = {}
    for sc in alts:
        t0, t1 = trade["C0"]["buy4"], trade[sc]["buy4"]
        r1 = ((res.get("A") or {}).get("schemes", {}).get(sc) or {}).get("rule", {})
        r = dict(r1)
        r["(4) 매수 이상 합계 20일 승률·초과 앞 반·뒤 반 모두 C0 이상"] = ge(t1["first"], t0["first"]) and ge(t1["second"], t0["second"])
        r["(5) 이동 착시 아님(전체 합계 20일 승률·초과 C0 이상)"] = ge(t1["all"], t0["all"])
        fin[sc] = {"rule": r, "candidate": bool(r and all(r.values()))}
    res["A_final"] = fin
    log("A 매매 효과 완료")
    # B — 주의장 전용
    cm = D["lvl"] == "caution"
    WB = walk(D, dates, cm, rng)
    CB = compare_block(D, cm, WB, rng, "주의장")
    res["B"] = {"compare": CB, "judge": judge_b(CB), "frozen": WB["frozen"], "refits": WB["forms"]}
    # C — 국면별 + 학습된 공통
    dev = (D["date"] >= DEV[0]) & (D["date"] <= DEV[1])
    icr = {}
    for L in LV:
        S = D[dev & (D["lvl"] == L)]
        a1, a2 = ic_table(S[S["date"] <= DEV_MID]), ic_table(S[S["date"] > DEV_MID])
        t = ic_table(S)
        for f in FEATS:
            t[f]["same_sign_halves"] = bool(a1[f]["ic"] is not None and a2[f]["ic"] is not None and np.sign(a1[f]["ic"]) == np.sign(a2[f]["ic"]) != 0)
            t[f]["valid"] = bool(t[f]["q"] is not None and t[f]["q"] < 0.10 and t[f]["same_sign_halves"])
            t[f].pop("p", None)
        icr[L] = {"rows": int(len(S)), "days": int(S["date"].nunique()), "ic": t}
    res["C_ic"] = icr
    log("C 국면별 지표 유효성 완료")
    Wl = {L: walk(D, dates, D["lvl"] == L, rng) for L in LV}
    Wp = walk(D, dates, pd.Series(True, index=D.index), rng)
    C = {}
    for per, pk, lo, hi in (("independent", "ind_pick", IND_START, pd.Timestamp("2100-01-01")), ("walkforward", "wf_pick", WF_FIRST, IND_START)):
        base = D[(D["date"] >= lo) & (D["date"] < hi)]
        sw = pd.concat([Wl[L][pk] for L in LV])
        po = Wp[pk]
        r = {"total": {"regime_switch": stats(sw), "pooled_learned": stats(po), "ops_strong": stats(base[base["g"] == 5]),
                       "ops_buy4": stats(base[base["g"] >= 4]), "universe": stats(base)},
             "diff_switch_vs_pooled": {str(h): boot_diff(sw, po, h, rng) for h in HS},
             "diff_switch_vs_strong": {str(h): boot_diff(sw, base[base["g"] == 5], h, rng) for h in HS},
             "by_level": {}}
        for L in LV:
            bL = base[base["lvl"] == L]
            r["by_level"][L] = {"days": int(bL["date"].nunique()), "regime_formula": stats(Wl[L][pk]), "pooled_learned": stats(po[po["lvl"] == L]),
                                "ops_strong": stats(bL[bL["g"] == 5]), "universe": stats(bL)}
        C[per] = r
    def jc(per):
        r = C[per]
        d = r["diff_switch_vs_pooled"].get("20") or {}
        s, p = r["total"]["regime_switch"].get("20", {}), r["total"]["pooled_learned"].get("20", {})
        return {"20일 초과 차이 하한 > 0": bool(d.get("lo") is not None and d["lo"] > 0),
                "손실률 악화 2%p 이하": bool(s.get("loss") is not None and p.get("loss") is not None and s["loss"] - p["loss"] <= 2)}
    jI, jW = jc("independent"), jc("walkforward")
    res["C"] = {"compare": C, "judge": {"independent": jI, "walkforward": jW, "candidate": bool(all(jI.values()) and all(jW.values()))},
                "frozen": {L: Wl[L]["frozen"] for L in LV}, "frozen_pooled": Wp["frozen"]}
    log("C 완료")
    def clean(o):
        if isinstance(o, dict):
            return {str(k): clean(v) for k, v in o.items()}
        if isinstance(o, (list, tuple)):
            return [clean(v) for v in o]
        if isinstance(o, (np.floating, float)):
            return rnd(o, 4)
        if isinstance(o, (np.integer,)):
            return int(o)
        if isinstance(o, np.bool_):
            return bool(o)
        return o
    json.dump(clean(res), open(a.out, "w"), ensure_ascii=False, separators=(",", ":"))
    log(f"저장 {a.out} · {os.path.getsize(a.out) / 1024:.0f}KB")


def main():
    ap = argparse.ArgumentParser()
    sp = ap.add_subparsers(dest="cmd", required=True)
    m = sp.add_parser("market")
    m.add_argument("--mf", required=True)
    m.add_argument("--out", required=True)
    m.add_argument("--labels-out", required=True)
    s = sp.add_parser("stock")
    s.add_argument("--rows", required=True)
    s.add_argument("--a", default=None)
    s.add_argument("--out", required=True)
    a = ap.parse_args()
    market(a) if a.cmd == "market" else stock(a)


if __name__ == "__main__":
    main()
