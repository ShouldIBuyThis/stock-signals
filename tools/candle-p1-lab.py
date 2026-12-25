"""캔들 우선 검증(P1) — 볼밴 하단 + RSI 30 이하 + 급락 + 팽이형 (읽기 전용 · 실행은 별도 승인)

사전 등록: docs/2026-12-25-candle-final-prereg.md
· 판정식은 63%(217건)가 나온 tools/candle-context-lab.py의 features()를 그대로 불러 쓴다(다시 짜지 않는다).
· 새 자료만: 11-06 연구에 없던 한국 53종목 + 관심종목에 없는 S&P 500 종목.
· 최종 평가 기간(2022-01-01부터)은 두 캔들 연구가 함께 한 번만 연다. 연 기록(OPENED)이 있으면 다시 열지 않는다.

  python tools/candle-p1-lab.py --stage selftest            가짜 가격으로 도구만 시험(자료 조회 없음)
  python tools/candle-p1-lab.py --stage count               신호 횟수만. 수익률은 계산하지 않는다
  python tools/candle-p1-lab.py --stage confirm             확인 기간(2021년까지)
  python tools/candle-p1-lab.py --stage final --approved    최종 평가 기간(한 번만)
"""
import argparse, importlib.util, json, os, sys
import numpy as np, pandas as pd

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
CUT, H, HS, COOL, WARM = "2022-01-01", 10, (1, 2, 3, 5, 7, 10, 20, 40, 60), 5, 260
OPENED, KR_LIST = f"{ROOT}/backtest/candle-final-opened.json", f"{ROOT}/tools/candle-p1-kr53.json"
COST = {"KR": 0.30, "US": 0.10}


def _load(name, fn):
    s = importlib.util.spec_from_file_location(name, f"{ROOT}/tools/{fn}"); m = importlib.util.module_from_spec(s); s.loader.exec_module(m); return m


def masks(o, h, l, c, F):
    """P1 = 같은 자리 + 팽이형 · 지표 단독 = 같은 자리에서 팽이형이 아닌 날(서로 겹치지 않는다)"""
    K, Z, R, T, *_ = F(o, h, l, c)
    place = (Z["OUT_LO"] | Z["REENTRY"] | Z["NEAR_LO"]) & (np.nan_to_num(R, nan=100) <= 30) & T["급락"]
    return place & K["SPIN"], place & ~K["SPIN"]


def cooled(mask):
    out, last = [], -10 ** 9
    for i in np.nonzero(mask)[0]:
        if i - last >= COOL: out.append(i); last = i
    return out


def rows_of(t, mk, df, F, lo, hi, reg, count_only):
    o, h, l, c = (df[k].to_numpy(float) for k in ("Open", "High", "Low", "Close"))
    N, d = len(c), np.array([str(x)[:10] for x in df.index]); P, B = masks(o, h, l, c, F)
    span = (np.arange(N) >= WARM) & (d >= lo) & (d < hi)
    ev = [(k, i) for k, m in (("P1", P), ("지표 단독", B)) for i in cooled(m & span)]
    if count_only: return [(k, t, mk, d[i]) for k, i in ev], None
    o1 = np.r_[o[1:], np.nan]; fw = {}
    for n in HS: f = np.full(N, np.nan); f[:-n] = (c[n:] / o1[:-n] - 1) * 100; fw[n] = f          # 다음 거래일 시가 → n거래일 뒤 종가
    # 최종 기간 결과가 확인 기간에 새지 않게: 끝나는 날이 구간 밖이면 뺀다
    for n in HS: e = np.r_[d[n:], np.array(["9999"] * n)]; fw[n] = np.where(e < hi, fw[n], np.nan)
    out = [(k, t, mk, d[i], reg.get(d[i], ""), *[fw[n][i] for n in HS]) for k, i in ev]
    f = fw[H][span]; g = np.array([reg.get(x, "") for x in d[span]])
    base = {(mk, r): ((f[g == r] > 1).sum(), (f[g == r] < -1).sum()) for r in set(g)}
    return out, base


def rate(x):
    x = x[~np.isnan(x)]; w, lo = (x > 1).sum(), (x < -1).sum()          # 보합 ±1% 제외(기존 연구와 같음)
    return (w / (w + lo) if w + lo else np.nan), int(w + lo), len(x)


def judge(E, base, rng, B=4000):
    """질문 둘: 평소보다 나은가 · 같은 지표만 썼을 때보다 나은가. 같은 달은 한 묶음으로 다시 뽑는다."""
    E = E.copy(); E["m"] = E.date.str[:7]; E["b"] = [base[(a, r)][0] / max(1, sum(base[(a, r)])) for a, r in zip(E.mk, E.reg)]
    E["w"], E["lo"] = (E[f"r{H}"] > 1) * 1.0, (E[f"r{H}"] < -1) * 1.0; E["s"] = E.w + E.lo; E["bs"] = E.b * E.s
    p = E[E.k == "P1"].groupby("m")[["w", "s", "bs"]].sum(); q = E[E.k != "P1"].groupby("m")[["w", "s"]].sum()
    M = sorted(set(p.index) | set(q.index)); p, q = p.reindex(M).fillna(0).to_numpy(), q.reindex(M).fillna(0).to_numpy()
    def st(i): a, b = p[i].sum(0), q[i].sum(0); return a[0] / max(a[1], 1), a[0] / max(a[1], 1) - a[2] / max(a[1], 1), a[0] / max(a[1], 1) - b[0] / max(b[1], 1)
    o = np.array(st(np.arange(len(M)))); S = np.array([st(rng.integers(0, len(M), len(M))) for _ in range(B)])
    ci = np.percentile(S, [2.5, 97.5], axis=0); pv = [(1 + (S[:, j] <= 0).sum()) / (B + 1) for j in (1, 2)]
    a, b = sorted(pv); holm = {a: min(1, 2 * a), b: max(min(1, 2 * a), b)}
    return {"hit": o[0], "hit_ci": ci[:, 0], "vs_base": o[1], "vs_base_ci": ci[:, 1], "p_base": pv[0], "vs_ind": o[2], "vs_ind_ci": ci[:, 2], "p_ind": pv[1], "holm": [holm[x] for x in pv], "n": int(E[E.k == "P1"].s.sum())}


def passed(J, by):
    return bool(J["n"] >= 50 and J["hit"] >= .55 and J["vs_base"] >= .03 and J["vs_ind"] >= .03 and max(J["holm"]) < .05
                and all(v["n"] >= 50 and v["vs_base"] > 0 and v["vs_ind"] > 0 for v in by.values()))


def table(E):
    for mk in ("전체", *sorted(set(E.mk))):
        X = E if mk == "전체" else E[E.mk == mk]
        for k in ("P1", "지표 단독"):
            Y = X[X.k == k]; print(f"  {mk:<4}{k:<7}", " ".join(f"{n}일 {rate(Y[f'r{n}'].to_numpy())[0] * 100:.0f}%({rate(Y[f'r{n}'].to_numpy())[1]})" for n in HS), f"| {H}일 평균 {Y[f'r{H}'].mean():+.1f}% 중앙 {Y[f'r{H}'].median():+.1f}%")


def fake(rng, n=2600, vol=.03):
    r = rng.standard_t(4, n) * vol / 1.4; c = 100 * np.exp(np.cumsum(r)); o = np.r_[100, c[:-1]] * np.exp(rng.normal(0, vol / 4, n))
    hi = np.maximum(o, c) * np.exp(np.abs(rng.normal(0, vol / 2.5, n))); lo = np.minimum(o, c) * np.exp(-np.abs(rng.normal(0, vol / 2.5, n)))
    return pd.DataFrame({"Open": o, "High": hi, "Low": lo, "Close": c}, index=pd.bdate_range("2016-12-26", periods=n))


def selftest(F):
    rng, bad = np.random.default_rng(7), 0
    def ok(n, c, x=""):
        nonlocal bad; bad += not c; print("통과" if c else "실패", n, x)
    D = {f"T{i}": fake(rng) for i in range(120)}
    a = D["T0"]; v = [a[k].to_numpy(float) for k in ("Open", "High", "Low", "Close")]; P, B = masks(*v, F)
    ok("P1과 지표 단독은 겹치지 않음", not (P & B).any())
    cut = all(np.array_equal(masks(*[x[:n] for x in v], F)[j], (P, B)[j][:n]) for n in (700, 1200, 1900) for j in (0, 1)); ok("뒤 자료를 잘라도 신호가 같음(미래 자료 없음)", cut)
    E, base = gather(D, {t: "US" if i % 2 else "KR" for i, t in enumerate(D)}, F, {}, "0000", CUT)
    d1 = E[E.k == "P1"]; ok("확인 기간에 2022년 이후 신호 없음", (d1.date < CUT).all(), f"{len(d1)}건")
    tail = E[E.date >= "2021-12-20"]; ok("결과가 2022년으로 넘어가는 신호는 결과를 비움", tail[f"r{H}"].isna().all(), f"{len(tail)}건")
    J = judge(E, base, rng, 1500); by = {m: judge(E[E.mk == m], base, rng, 400) for m in ("KR", "US")}; ok("무작위 가격에서는 통과하지 않음", not passed(J, by), f"적중 {J['hit'] * 100:.0f}% · {J['n']}건 · Holm {max(J['holm']):.2f}")
    G = E.copy(); m = (G.k == "P1") & (rng.random(len(G)) < .5); G.loc[m, f"r{H}"] = 5.0; J2 = judge(G, base, rng, 1500); ok("일부러 좋은 결과를 넣으면 알아챔", J2["vs_ind"] > .1 and max(J2["holm"]) < .05, f"+{J2['vs_ind'] * 100:.0f}%p")
    C, _ = gather(D, {t: "US" for t in D}, F, {}, "0000", "9999", True); ok("횟수 단계는 수익률을 담지 않음", list(C.columns) == ["k", "t", "mk", "date"])
    print("실패", bad) if bad else print("모두 통과"); return bad


def gather(D, mk, F, reg, lo, hi, count_only=False):
    R, base = [], {}
    for t, df in D.items():
        if df is None or len(df) < WARM + 80: continue
        r, b = rows_of(t, mk[t], df, F, lo, hi, reg.get(mk[t], {}), count_only); R += r
        for k, (w, l) in (b or {}).items(): x = base.get(k, (0, 0)); base[k] = (x[0] + w, x[1] + l)
    return pd.DataFrame(R, columns=["k", "t", "mk", "date"] + ([] if count_only else ["reg"] + [f"r{n}" for n in HS])), base


def main():
    ap = argparse.ArgumentParser(); ap.add_argument("--stage", required=True, choices=["selftest", "count", "confirm", "final"]); ap.add_argument("--approved", action="store_true"); a = ap.parse_args()
    cc = _load("cc", "candle-context-lab.py") if a.stage != "selftest" else None
    if a.stage == "selftest":
        try: F = _load("cc", "candle-context-lab.py").features
        except Exception:                     # 야후 라이브러리가 없는 곳: 판정 함수만 떼어 쓴다(글자 그대로)
            src = open(f"{ROOT}/tools/candle-context-lab.py", encoding="utf-8").read(); ns = {"np": np, "pd": pd}; exec(src[src.index("def rsi("):src.index("# 사전 등록 가설")], ns); F = ns["features"]
        return selftest(F)
    if a.stage == "final":
        if not a.approved: sys.exit("최종 평가는 승인 뒤 --approved로만 연다")
        if os.path.exists(OPENED): sys.exit("최종 평가 기간은 이미 열었다. 다시 열지 않는다")
    kr = json.load(open(KR_LIST, encoding="utf-8"))["tickers"]; have = set(cc.ss.watchlist())
    gb = _load("gb", "group-breadth-lab.py"); tb = next(x for x in gb.wiki_tables("List of S&P 500 companies") if {"Symbol", "GICS Sector"} <= set(map(str, x.columns)))
    us = sorted({gb.ysym(x) for x in tb["Symbol"]} - have); mk = {**{t: "KR" for t in kr}, **{t: "US" for t in us}}
    print(f"한국 {len(kr)} · S&P 500 추가 {len(us)}"); print("S&P 명단:", " ".join(us))
    reg = {}
    for m, ix in (("US", "QQQ"), ("KR", "069500.KS")): q = cc.tr.fetch(ix)["Close"]; s = q.rolling(200).mean(); reg[m] = {str(d)[:10]: "up" if x >= y else "down" for d, x, y in zip(q.index, q, s) if y == y}
    D = {t: cc.tr.fetch(t) for t in mk}; lo, hi = ("0000", CUT) if a.stage == "confirm" else (CUT, "9999") if a.stage == "final" else ("0000", "9999")
    E, base = gather(D, mk, cc.features, reg, lo, hi, a.stage == "count")
    if a.stage == "count":
        E["구간"] = np.where(E.date < CUT, "확인", "최종"); print(E.groupby(["mk", "구간", "k"]).agg(건수=("t", "size"), 종목=("t", "nunique"), 서로다른날=("date", "nunique")).to_string()); return 0
    rng = np.random.default_rng(20261225); J = judge(E, base, rng); by = {m: judge(E[E.mk == m], base, rng) for m in ("KR", "US")}; table(E)
    for n, x in (("전체", J), *by.items()): print(n, {k: (np.round(v, 4).tolist() if hasattr(v, "__len__") else round(float(v), 4)) for k, v in x.items()})
    for m in ("KR", "US"): print(m, "비용 뺀 평균", round(E[(E.mk == m) & (E.k == "P1")][f"r{H}"].mean() - COST[m], 2))
    print("P1 단독 기준 통과" if passed(J, by) else "P1 미통과", "— 두 연구 전체의 다중검정 보정은 통합 표에서 따로 확인")
    if a.stage == "final": json.dump({"opened": str(pd.Timestamp.utcnow())[:16], "by": "candle-p1-lab"}, open(OPENED, "w"))
    return 0


if __name__ == "__main__":
    sys.exit(main())
