"""ETF 저점 연구 도구 시험 — 미래 자료 없음(신호일에서 잘라도 특징이 같다) · 결과 정의 · 진행 중인 달 제외 (인터넷·원본 불필요)"""
import os, sys
import numpy as np, pandas as pd
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import etf_bottom_stats as S

rng = np.random.default_rng(3); ix = pd.bdate_range("2012-01-02", "2026-12-22"); n = len(ix)
c = 60 * np.exp(np.cumsum(rng.normal(-0.0002, 0.025, n))); o = c * np.exp(rng.normal(0, .008, n)); h = np.maximum(o, c) * (1 + abs(rng.normal(0, .008, n))); l = np.minimum(o, c) * (1 - abs(rng.normal(0, .008, n)))
v = np.exp(rng.normal(15, .4, n) + np.repeat(rng.normal(0, .5, n // 21 + 1), 21)[:n]); d = pd.DataFrame({"Open": o, "High": h, "Low": l, "Close": c, "Adj Close": c, "Volume": v}, index=ix)
u = dict(cls="US1", lev=1, fam="X"); x = S.T("X", d, u, []); F = x.monthly()
assert x.partial and F.date.iloc[-1] == "2026-11-30", "진행 중인 12월은 빠져야 한다"
OUTC = {f"f{k}" for k in S.H} | {"mx", "mn", "mx252", "hold", "t10"}; feats = [k for k in F.columns if k not in OUTC]; bad = 0
for k in range(5, len(F), 9):
    r = F.iloc[k]; G = S.T("X", d.iloc[: r.i + 1], u, []).monthly().iloc[-1]; assert G.date == r.date
    for q in feats:
        a, b = r[q], G[q]; same = bool(pd.isna(a) and pd.isna(b)) or a == b or (not isinstance(a, str) and not isinstance(b, str) and not pd.isna(a) and not pd.isna(b) and abs(a - b) <= 1e-9 * max(1, abs(a)))
        if not same: bad += 1; print("미래 자료 의심", r.date, q, a, b)
assert bad == 0
i = int(F.i.iloc[60]); assert abs(F.f126.iloc[60] - (c[i + 126] / c[i] - 1)) < 1e-12 and abs(F.mn.iloc[60] - (c[i + 1:i + 127].min() / c[i] - 1)) < 1e-9 and abs(F.mx252.iloc[60] - (c[i + 1:i + 253].max() / c[i] - 1)) < 1e-9
assert F.hold.iloc[60] == float(c[i + 1:i + 127].min() >= c[i - 251:i + 1].min() * .99999); assert np.isnan(F.f126.iloc[-1])
sp = d.copy(); k = 2000; sp.iloc[:k, 5] = sp.iloc[:k, 5] / 10; y = S.T("X", sp, u, [(str(ix[k].date()), 0.1)]); assert y.bad[k:k + 252].all() and not y.bad[k - 1], "분할 배수만큼 튄 거래대금은 12개월 제외"
q = np.array(["적삼병"]); a = np.array([10, 11, 12.]); w = S.candles(np.array([10, 11, 12.]), np.array([11.1, 12.1, 13.1]), np.array([9.9, 10.9, 11.9]), np.array([11, 12, 13.])); assert w[2] == "적삼병"
assert S.bh([.001, .02, .9, .8]).tolist() == [True, True, False, False]
print(f"통과 — 월 {len(F)}개 · 특징 {len(feats)}개 · 자른 자료와 모두 같음")
