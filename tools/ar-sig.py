#!/usr/bin/env python3
"""자산운용 로봇 재설계 연구 ④ 신호 만들기(읽기 전용 · 수익률은 계산하지 않는다) — 레버리지 상품의 날마다 등급·다중 단계·테마 반등 신호, 나스닥 등급, 시장 폭.

기준: docs/2026-12-28-asset-robot-prereg.md §3~§4. 등급은 index.html evaluate(), 지표는 main.analyze()를 앞 연구 pf-build.py를 통해 그대로 부른다.
사용: python tools/ar-sig.py --a /tmp/lab-data --b /tmp/lab-data2 --out /tmp/arsig [--jobs 4] [--selftest]
"""
import argparse
import importlib.util
import os
import pickle
import sys
import time

import numpy as np
import pandas as pd

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, ROOT)


def mod(n, f, sub=()):
    """tools/f를 부른다. sub = 글자 바꾸기(시작 날짜처럼 고정된 값만) — 바꿀 글자가 없으면 멈춘다."""
    p = os.path.join(ROOT, "tools", f); s = open(p).read()
    for a, b in sub: assert a in s, a; s = s.replace(a, b)
    sp = importlib.util.spec_from_file_location(n, p); m = importlib.util.module_from_spec(sp); sys.modules[n] = m; exec(compile(s, p, "exec"), m.__dict__); return m


L = mod("arl", "ar-lib.py")
BASE = {"SOXL": ("SOXX", 3), "NAIL": ("ITB", 3), "BULZ": (None, 3), "TQQQ": ("QQQ", 3), "TECL": ("XLK", 3), "LABU": ("XBI", 3), "TNA": ("IWM", 3), "FAS": ("XLF", 3), "KORU": ("EWY", 3), "GDXU": ("GDX", 3), "DUSL": ("XLI", 3), "UYG": ("XLF", 2), "QLD": ("QQQ", 2)}
FEE, FIN = .0095, .005
OUT = None


def synth(base, m, irx):
    """기초 ETF의 하루 움직임(시·고·저·종)을 배수로. 전날 종가 기준 비율에 배수를 곱하고 차입비용·보수를 뺀다."""
    c = base["Close"].to_numpy(float); pc = np.r_[np.nan, c[:-1]]; dr = ((m - 1) * (np.nan_to_num(irx) / 100 + FIN) + FEE) / 252; f = {}
    for k in ("Open", "High", "Low", "Close"): f[k] = 1 + np.clip(m * (base[k].to_numpy(float) / pc - 1), -.95, 9) - (dr if k == "Close" else 0)
    r = np.nan_to_num(f["Close"], nan=1.); lv = 100 * np.cumprod(r); pl = np.r_[100., lv[:-1]]; g = pd.DataFrame({k: f[k] * pl for k in ("Open", "High", "Low", "Close")}, index=base.index).iloc[1:]
    g["High"] = g[["Open", "High", "Low", "Close"]].max(axis=1); g["Low"] = g[["Open", "High", "Low", "Close"]].min(axis=1); g["Volume"] = (base["Close"] * base["Volume"]).to_numpy(float)[1:] / g["Close"].to_numpy(float); return g


def mix_base(F, w, idx):
    """여러 ETF를 정해진 비중으로 매일 맞춘 가상 기초지수(시·고·저·종은 전날 종가 대비 비율의 가중 평균)."""
    R = {k: sum(a * (F[t][k].reindex(idx) / F[t]["Close"].reindex(idx).shift(1) - 1) for t, a in w.items()) for k in ("Open", "High", "Low", "Close")}; c = 100 * (1 + R["Close"].fillna(0)).cumprod(); p = c.shift(1).fillna(100)
    g = pd.DataFrame({k: p * (1 + R[k].fillna(0)) for k in R}, index=idx); g["Volume"] = F["QQQ"]["Volume"].reindex(idx).to_numpy(float); return g


def scale(c):
    """신호 계산용 가격 단위. 분할을 되돌린 옛 가격이 몇 센트가 되면 '1달러 미만 제외' 거름망과 소수점 반올림에 걸리므로, 가장 낮은 종가가 20달러가 되게 10의 거듭제곱을 곱한다(등락률·거래대금은 그대로)."""
    return 10. ** max(0, int(np.ceil(np.log10(20 / float(c.min())))))


class Tee:
    def __init__(s, f): s.f, s.last = f, ""
    def readline(s): s.last = s.f.readline(); return s.last


def grab(t):
    """pf-build의 종목 계산을 그대로 돌리고, 그 안에서 나온 날마다의 등급 줄을 파일로 남긴다."""
    PB = sys.modules["pfb"]; nd = PB._S["node"]
    if not isinstance(nd.stdout, Tee): nd.stdout = Tee(nd.stdout)
    nd.stdout.last = ""; r = PB.work0(t)
    if nd.stdout.last: open(os.path.join(OUT, "g_" + t + ".json"), "w").write(nd.stdout.last)
    return r


def series(A, B, log=print):
    """상장 전 합성 + 실제를 이어 붙인 레버리지 가격."""
    F = {t: L.frame(o) for t, o in {**B, **A}.items() if t in {"QQQ", "SOXX", "FDN", "ITB", "XLK", "XBI", "IWM", "XLF", "EWY", "GDX", "XLI", "^IRX"} | set(BASE)}
    for t in [x for x in F if x[0] != "^"]: F[t], k = L.clean(F[t], .7 if t in BASE else .6); log(f"  {t}: 자료 이음 {k}곳") if k else None
    cal = F["QQQ"].index; irx = F["^IRX"]["Close"].reindex(cal).ffill().to_numpy(float); S, info = {}, {}
    b = F["BULZ"]; idx = b.index[1:].intersection(cal); X = np.stack([(F[t]["Close"] / F[t]["Close"].shift(1) - 1).reindex(idx).to_numpy() for t in ("QQQ", "SOXX", "FDN")], 1); y = (b["Close"] / b["Close"].shift(1) - 1).reindex(idx).to_numpy() / 3
    ok = np.isfinite(X).all(1) & np.isfinite(y); w = np.linalg.lstsq(X[ok], y[ok], rcond=None)[0]; info["BULZ비중"] = dict(zip(("QQQ", "SOXX", "FDN"), np.round(w, 3).tolist()))
    for t, (u, m) in BASE.items():
        a = F[t]; q = mix_base(F, info["BULZ비중"], F["FDN"].index.intersection(F["SOXX"].index)) if u is None else F[u]; q = q[q.index.isin(cal)]; s = synth(q, m, pd.Series(irx, cal).reindex(q.index).to_numpy()); j = s.index.intersection(a.index)[1:]
        ra, rs = (z["Close"].reindex(j) / z["Close"].reindex(j).shift(1) - 1 for z in (a, s)); k = ra.notna() & rs.notna(); yr = len(j) / 252; info[t] = {"상장": int(a.index[0]), "합성 시작": int(s.index[0]), "상관": round(float(np.corrcoef(ra[k], rs[k])[0, 1]), 4), "연 차이": round(float(np.prod(1 + rs[k]) ** (1 / yr) - np.prod(1 + ra[k]) ** (1 / yr)), 4)}
        h = s[s.index < a.index[0]]
        if len(h): z = (a["Open"].iloc[0] / a["Close"].iloc[0]) ; f = a["Close"].iloc[0] / s["Close"].reindex([a.index[0]]).iloc[0] if a.index[0] in s.index else a["Open"].iloc[0] / h["Close"].iloc[-1]; h = h.copy(); h[["Open", "High", "Low", "Close"]] *= f; h["Volume"] /= f
        g = pd.concat([h[["Open", "High", "Low", "Close", "Volume"]], a[["Open", "High", "Low", "Close", "Volume"]]]); g["syn"] = g.index < a.index[0]; S[t] = g
    return S, F, info


def stamp(i): return pd.DatetimeIndex([pd.Timestamp(year=x // 10000, month=x // 100 % 100, day=x % 100) for x in i])


def build(A, B, out, jobs, cut=None):
    global OUT
    OUT = os.path.join(out, "_g"); os.makedirs(OUT, exist_ok=True); [os.remove(os.path.join(OUT, f)) for f in os.listdir(OUT) if f.startswith("g_")]; t0 = time.time()
    PB = mod("pfb", "pf-build.py", [('B.D0 = "2007-01-01"', 'B.D0 = "2001-06-01"'), ('"2006-11-01" if fresh', '"2001-01-01" if fresh')]); PB.work0 = PB.work; PB.work = grab
    S, F, info = series(A, B); st = {}; W = PB.B.M.WATCHLIST; lab = {t: (c, n if isinstance(n, str) else t) for c, g in W.items() for t, n in (g.items() if isinstance(g, dict) else ((x, x) for x in g))}
    for t, g in S.items():
        d = g[["Open", "High", "Low", "Close", "Volume"]].copy(); d.index = stamp(d.index); k = scale(d["Close"]); d[["Open", "High", "Low", "Close"]] *= k; d["Volume"] /= k; st[t] = {"t": t, "grp": "레버리지", "df": d, "splits": [], "name": t, "sector": None, "watch": None, "lev": BASE[t][1], "earn": [], "sh": []}
    for t, o in B.items():
        if o["g"] != "WATCH" or t in st: continue
        d = o["df"][["Open", "High", "Low", "Close", "Volume"]].copy(); d.index = pd.DatetimeIndex([x.tz_localize(None).normalize() for x in d.index]); d = d[(d > 0).all(axis=1) & (d.index >= "2000-06-01")]
        if len(d) >= 150: st[t] = {"t": t, "grp": "ETF", "df": d, "splits": [], "name": t, "sector": None, "watch": lab.get(t, ("기타", t))[0], "lev": 1, "earn": [], "sh": []}
    ext = {}
    for t in ("QQQ", "^VXN"): d = A[t]["df"][["Open", "High", "Low", "Close", "Volume"]].copy(); d.index = pd.DatetimeIndex([x.tz_localize(None).normalize() for x in d.index]); ext[t] = d[(d["Close"] > 0) & (d.index >= ("1999-03-10" if t == "QQQ" else "2001-01-01"))]
    ext["069500.KS"] = ext["QQQ"]; T = PB.run({"stocks": st, "ext": ext}, jobs, OUT, None, cut=cut, fresh=True); PF = PB.B.PF if hasattr(PB.B, "PF") else sys.modules["pattern_flags"]
    import json
    G = {}; cn = None if cut is None else int(cut.replace("-", ""))
    for t, g in S.items():
        g = g if cn is None else g[g.index <= cn]; f = os.path.join(OUT, "g_" + t + ".json"); assert os.path.exists(f), t; j = json.loads(open(f).read()); d = np.array([int(x.replace("-", "")) for x in j["d"]]); z = np.array([[float(v) if not isinstance(v, str) else 0. for v in r] for r in j["g"]]); q = pd.DataFrame(z[:, [0, 1, 2, 5, 6, 7, 8, 9, 13]], index=d, columns=["grade", "rev", "pull", "tier", "up", "cdl", "red", "org", "gp"]).reindex(g.index).fillna(0)
        nm = t if t in ("SOXL", "NAIL") else ""; fl = PF.flag_series(*(g[k].to_numpy(float) for k in ("Open", "High", "Low", "Close", "Volume")), nm); q["M"] = np.logical_or.reduce([np.asarray(fl[k], bool) for k in ("M_SEMI", "M_HOUSE", "R5_SEMI") if k in fl] or [np.zeros(len(g), bool)])
        q["B"] = np.logical_or.reduce([np.asarray(v, bool) for k, v in fl.items() if k.startswith("B_")]); G[t] = pd.concat([g, q], axis=1)
    [os.remove(os.path.join(OUT, f)) for f in os.listdir(OUT)]; os.rmdir(OUT)
    # 시장 폭 = 미국 관심종목 가운데 20일선 위 비율(사이트 breadthByDate와 같은 뜻 · 여기서는 판단용 값만)
    cal = F["QQQ"].index; ab, n = np.zeros(len(cal)), np.zeros(len(cal))
    for t, o in st.items():
        if o["watch"] is None: continue
        c = pd.Series(o["df"]["Close"].to_numpy(float), [L.n8(x) for x in o["df"].index]); a = (c > c.rolling(20).mean()).where(c.rolling(20).mean().notna()).reindex(cal); ab += np.nan_to_num(a.to_numpy(float)); n += a.notna().to_numpy()
    br = pd.Series(np.where(n >= 20, ab / np.maximum(n, 1) * 100, np.nan), cal); vx = pd.Series({L.n8(i): float(v) for i, v in ext["^VXN"]["Close"].items()}).reindex(cal)
    print(f"신호 {time.time() - t0:.0f}초"); return {"S": G, "qt": T["qt"], "breadth": br, "vxn": vx, "info": info, "lev_count": {t: int((G[t]["grade"] == 5).sum()) for t in G}}


def main():
    ap = argparse.ArgumentParser(); ap.add_argument("--a", required=True); ap.add_argument("--b", required=True); ap.add_argument("--out", required=True); ap.add_argument("--jobs", type=int, default=4); ap.add_argument("--selftest", action="store_true"); a = ap.parse_args(); os.makedirs(a.out, exist_ok=True)
    A, B = (pickle.load(open(os.path.join(x, "etf.pkl"), "rb")) for x in (a.a, a.b)); T = build(A, B, a.out, a.jobs)
    print("합성 점검", T["info"]); print("강한매수인 날", T["lev_count"]); Q = T["qt"]; print("나스닥 등급 날", len(Q), "· 강한 우위", sum(v[0] == 2 for v in Q.values()), "· 강한다중", sum(v[1] for v in Q.values())); print("시장 폭 첫 날", T["breadth"].first_valid_index(), "· 전체 신호 수", {t: {k: int((g[k] > 0).sum()) for k in ("tier", "gp", "M", "B")} for t, g in T["S"].items()})
    late = {t: int(g.index[(g["grade"] > 0).to_numpy()][0]) for t, g in T["S"].items() if (g["grade"] > 0).any()}; print("등급이 처음 나온 날", late, "· 가격 자료 첫 날", {t: int(g.index[0]) for t, g in T["S"].items()}); assert all(v < 20140101 for v in late.values()) and late["TQQQ"] < 20020101 and late["BULZ"] < 20070101, "등급이 늦게 시작하는 상품이 있다"
    if a.selftest:                                  # §9-1 뒤를 잘라도 앞이 같은가
        cut = "2022-06-30"; Z = build(A, B, a.out, a.jobs, cut=cut); lim = 20220515; bad = []
        for t in T["S"]:
            x, y = (z["S"][t] for z in (T, Z)); x, y = x[x.index <= lim], y[y.index <= lim]; k = ["grade", "rev", "tier", "up", "cdl", "gp", "M", "B"]; m = int((x[k].astype(float).to_numpy() != y[k].astype(float).to_numpy()).sum()) if len(x) == len(y) else -1
            if m: bad.append((t, m))
        q = all(T["qt"].get(k) == v for k, v in Z["qt"].items() if k <= lim); b = np.allclose(T["breadth"][T["breadth"].index <= lim], Z["breadth"][Z["breadth"].index <= lim], equal_nan=True)
        print(f"[시험 1] 뒤를 잘라도 신호가 같은가: 다른 상품 {bad} · 나스닥 등급 {q} · 시장 폭 {b} → {'통과' if not bad and q and b else '실패'}")
    P = {}
    for o in (B, A):
        for t, x in o.items():
            if x["g"] in ("IDX", "US", "JP", "EU", "CA", "FLEV") or t in BASE: P[t] = x
    pickle.dump({"sig": T, "raw": P}, open(os.path.join(a.out, "sig.pkl"), "wb"), protocol=4); print("파일", round(os.path.getsize(os.path.join(a.out, "sig.pkl")) / 1048576), "MB")


if __name__ == "__main__": main()
