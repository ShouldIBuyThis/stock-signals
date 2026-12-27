#!/usr/bin/env python3
"""고점판독기 재연구 ① 날마다의 재료와 뒤 결과(읽기 전용). 기준: docs/2026-12-27-peak-three-prereg.md §2~§5.

앞 연구가 저장한 일봉(raw.pkl)만 읽는다 — 야후를 다시 부르지 않는다. 신호 정의는 pattern_flags(combo_blocks·peak_reader_flags)를 그대로 부른다.
사용: python tools/pk-build.py --raw /tmp/lab-data --env /tmp/lab-data2/env.json --out /tmp/pk [--jobs 4] [--selftest]
"""
import argparse
import importlib.util
import json
import os
import pickle
import sys
import time
from multiprocessing import Pool

import numpy as np
import pandas as pd

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, ROOT)
import pattern_flags as PF


def mod(n, f):
    sp = importlib.util.spec_from_file_location(n, os.path.join(ROOT, "tools", f)); m = importlib.util.module_from_spec(sp); sys.modules[n] = m; sp.loader.exec_module(m); return m


B = mod("sfb", "sf-build.py"); R = mod("rbs", "rb-sim.py")
CBK = ["P_NEAR", "P_RT5", "P_H60", "O_BB", "O_BBX", "O_RSI", "O_EXT", "C_W", "C_SHOOT", "C_ESTAR", "C_BEAR", "C_FB", "I_RSID", "I_MACD", "I_STO", "I_VST", "I_VDN", "K_5", "K_20", "K_SUP"]
NEW = ["O_BBRE", "V_BEAR", "V16", "V250", "EXT200", "K_60", "S_R3", "L_FAIL", "W_RSI", "W_BB", "M_RSI", "M_BB", "X_T", "X_RS", "X_HOT", "E_DIV", "HOT10"]
BASE = ["BA", "BB", "BC"]
BLK = CBK + NEW + BASE
OUT = ["r5", "r10", "r20", "w10", "c20", "w60", "w120", "r120", "rt", "vol"]
KIND = {"주식": 0, "일반": 1, "레버리지": 2}; SIZE = {None: 0, "대형": 1, "중형": 2, "소형": 3}; HV = {None: 0, "고변동": 1, "저변동": 2}


def rmax(a, k): return pd.Series(np.asarray(a, float)).rolling(k, min_periods=1).max().to_numpy() > .5
def sh(a, k=1): return np.r_[np.full(k, np.nan), np.asarray(a, float)[:-k]]


def higher(day, c, how):
    """주봉·월봉 — 그날이 든 주(달)는 아직 끝나지 않았으므로 **직전에 끝난** 주(달)의 값만 준다."""
    ix = pd.DatetimeIndex(day); q = ix.isocalendar(); key = (q["year"].to_numpy() * 100 + q["week"].to_numpy()) if how == "W" else ix.year.to_numpy() * 100 + ix.month.to_numpy()
    first = np.r_[True, key[1:] != key[:-1]]; g = np.cumsum(first) - 1; end = np.r_[np.flatnonzero(first)[1:] - 1, len(c) - 1]; w = c[end]; s = pd.Series(w)
    rs = PF._rsi(w, 14) if len(w) > 15 else np.full(len(w), np.nan); up = (s.rolling(20).mean() + 2 * s.rolling(20).std(ddof=0)).to_numpy()
    with np.errstate(invalid="ignore"): a, b = np.nan_to_num(rs, nan=0) >= 75, w > up
    p = g - 1; ok = p >= 0; return ok & a[p], ok & b[p]


def sectors(P, st):
    """업종(시장별) 날마다: 20일선 위 비율의 5일 변화 · 5일 수익 · 1년 수익, 그리고 시장 평균. 5종목 미만은 값 없음."""
    weak, hot = {}, {}
    for m in ("US", "KR"):
        f = []
        for t, p in P.items():
            z = st[t].get("sector"); w = p["liq"]
            if p["m"] != m or st[t]["grp"] != "주식" or not z or not w.any(): continue
            c = pd.Series(p["c"]); f.append(pd.DataFrame({"d": p["day"][w], "z": z, "u": (c > c.rolling(20).mean()).to_numpy(float)[w], "r": np.clip((c / c.shift(5) - 1).to_numpy()[w], -.5, .5), "y": np.clip((c / c.shift(250) - 1).to_numpy()[w], -.9, 3)}))
        if not f: continue
        x = pd.concat(f); mk = x.groupby("d")[["r", "y"]].mean(); g = x.groupby(["z", "d"]).agg(n=("u", "size"), u=("u", "mean"), r=("r", "mean"), y=("y", "mean"))
        for z in g.index.get_level_values(0).unique():
            q = g.loc[z].reindex(mk.index); ok = (q["n"] >= 5) & (q["n"].shift(5) >= 5)
            weak[m, z] = set(q.index[ok & (q["u"] - q["u"].shift(5) <= -.10) & (q["r"] < mk["r"])]); hot[m, z] = set(q.index[(q["n"] >= 5) & (q["y"] - mk["y"] >= .20)])
    return weak, hot


def econ_down(env):
    """실물경제 방향이 나빠진 날인지 — 13주 전보다 나아진 테마가 절반 이하. 주간 값을 그 날짜부터 쓴다(국장은 전날까지의 값)."""
    k = sorted(env["econ"]); v = np.array([env["econ"][x][0] <= .5 for x in k]); K = np.array(k)
    def f(day, kr): j = np.searchsorted(K, day, side="left" if kr else "right") - 1; return np.where(j >= 0, v[np.maximum(j, 0)], False)
    return f


_S = {}
def init(path):
    global _S; _S = pickle.load(open(path, "rb")); _S["ec"] = econ_down(_S["env"])


def fwd_min(c, h):
    """다음 날부터 h거래일 안의 최저 종가. 기간이 다 차지 않으면 값 없음."""
    n = len(c); x = np.full(n, np.nan)
    if n > h: x[:n - h] = np.lib.stride_tricks.sliding_window_view(c[1:], h).min(1)
    return x


def work(t):
    S = _S; o, p = S["st"][t], S["P"][t]; d = p["d"]; day, c, m = p["day"], p["c"], p["m"]; n = len(c); lev = max(o.get("lev") or 1, 1); kr = m == "KR"
    if n < 300: return None
    O, H, Lo, V = (d[k].to_numpy(float) for k in ("Open", "High", "Low", "Volume"))
    fl = PF.peak_reader_flags(O, H, Lo, c, V, lev=lev, ticker=t); q = PF.combo_blocks(O, H, Lo, c, V, lev=lev, ticker=t); s = pd.Series(c); v = pd.Series(V); ix = S["ix"][m].reindex(d.index).ffill()
    with np.errstate(invalid="ignore", divide="ignore"):
        ma20, sd = s.rolling(20).mean().to_numpy(), s.rolling(20).std(ddof=0).to_numpy(); up = ma20 + 2 * sd; out = c > up; ma60, ma200 = s.rolling(60).mean().to_numpy(), s.rolling(200).mean().to_numpy(); tv = pd.Series(c * V)
        q["O_BBRE"] = ~out & (rmax(np.nan_to_num(sh(out.astype(float))), 3)); q["V_BEAR"] = rmax(fl["VOL_BEAR"], 3); q["V16"] = (v.rolling(5).sum() / (5 * v.shift(5).rolling(20).mean())).to_numpy() >= 1.6
        q["V250"] = (tv.rolling(60).mean() / tv.rolling(250).mean()).to_numpy() >= 1.5; q["EXT200"] = (c / ma200 - 1) / lev >= .6; q["K_60"] = np.asarray(fl["MA60_BRK"], bool); q["L_FAIL"] = rmax(fl["FAIL_HIGH"], 3)
        r20, r60 = (pd.Series(H).rolling(k, min_periods=k).max().to_numpy() for k in (20, 60)); near = lambda r: (r > c * 1.005) & (r <= c * 1.03); q["S_R3"] = near(r20) | near(r60)
        q["W_RSI"], q["W_BB"] = higher(d.index, c, "W"); q["M_RSI"], q["M_BB"] = higher(d.index, c, "M")
        z = (m, o.get("sector")); q["X_T"], q["X_HOT"] = (np.array([x in T.get(z, ()) for x in day], bool) for T in (S["weak"], S["hot"])); g = lambda x, k: x / x.shift(k) - 1; iv = pd.Series(ix.to_numpy(float))
        q["X_RS"] = ((g(s, 5) < g(iv, 5)) & (g(s, 10) < g(iv, 10))).to_numpy(); q["E_DIV"] = (g(s, 250) - g(iv, 250) >= .5).to_numpy() & S["ec"](day, kr); q["HOT10"] = rmax(np.asarray(fl["EXT"], bool) | np.asarray(fl["RSI_HOT"], bool), 10)
        k = 3. if o["grp"] == "레버리지" else 1.4 if o["grp"] == "일반" else 2.; lo, hi = s.rolling(250, min_periods=250).min().to_numpy(), pd.Series(H).rolling(250, min_periods=250).max().to_numpy()
        q["BA"] = q["P_H60"]; q["BB"] = rmax(q["P_H60"], 10) & (ma60 > sh(ma60, 20)); q["BC"] = (c >= lo * k) & (c >= hi * .8)
        cb = np.cumsum(p["bad"]); clean = np.r_[np.zeros(250, bool), cb[250:] - cb[:-250] == 0]; use = p["liq"] & clean & (np.arange(n) >= 251)
        o1 = np.r_[O[1:], np.nan]; o1 = np.where(o1 > 0, o1, np.nan); badf = lambda h: np.r_[cb[h:] - cb[:-h] > 0, np.ones(h, bool)]; ret = lambda h, base: np.where(badf(h), np.nan, np.r_[c[h:], np.full(h, np.nan)] / base - 1)
        dn = lambda h, base: np.where(badf(h), np.nan, fwd_min(c, h) / base - 1); mult = np.ones(n)
        for a, f in o.get("splits", []): mult[day < a] *= f
        cap, (sa, sb) = p["cap"], B.SIZE[m]; stock = o["grp"] == "주식"; size = np.where(~np.isfinite(cap) | (not stock), 0, np.where(cap >= sa, 1, np.where(cap >= sb, 2, 3))); mv = np.array([S["med"][m].get(x, np.nan) for x in day]); hv = np.where(np.isfinite(mv) & np.isfinite(p["vol"]), np.where(p["vol"] > mv, 1, 2), 0)
        di = np.array([int(x.replace("-", "")) for x in day]); px = np.where(c * mult > 0, c * mult, 1.); tk = np.where(stock, R.ticks(px, t.endswith(".KQ"), di), 5.) / px; small = stock & ~np.isin(size, (1, 2))
        slip = np.maximum(tk, .0005) + np.where(small, .001, 0) if kr else np.full(n, .0004 if o["grp"] == "레버리지" else .0002) if not stock else np.select([size == 1, size == 2, size == 3], [.0003, .0005, .0015], .0010)
        tax = np.select([di >= 20260101, di >= 20250101, di >= 20240101, di >= 20230101, di >= 20210101, di >= 20190603], [.002, .0015, .0018, .002, .0023, .0025], .003) if kr and stock else np.full(n, 0. if kr else .0000206)
        rt = 2 * ((.000186 if kr else .001) + slip) + tax
    X = np.stack([np.asarray(q[k], bool) for k in BLK], 1); Y = np.stack([ret(5, o1), ret(10, o1), ret(20, o1), dn(10, o1), ret(20, c), dn(60, c), dn(120, c), ret(120, o1), rt, p["vol"]], 1).astype(np.float32); w = np.arange(n) >= 251 - 60
    return t, m, KIND[o["grp"]], bool(o.get("watch")) or B.half(t) == 1, di[w].astype(np.int32), use[w], X[w], Y[w], size[w].astype(np.int8), hv[w].astype(np.int8)


def run(raw, env, jobs, tmp, cut=None, only=None):
    st = {t: o for t, o in raw["stocks"].items() if t != B.CASE and (only is None or t in only)}; cutf = (lambda d: d) if cut is None else (lambda d: d[[x.strftime("%Y-%m-%d") <= cut for x in d.index]]); t0 = time.time(); P = {}
    for t, o in st.items():
        o = {**o, "df": cutf(o["df"])}
        if len(o["df"]) >= 300: P[t] = B.prep(o)
    med = {m: v[0] for m, v in B.cross(P).items()}; weak, hot = sectors(P, st); ext = raw["ext"]; S = {"st": {t: {k: v for k, v in st[t].items() if k != "df"} for t in P}, "P": P, "med": med, "weak": weak, "hot": hot, "env": env, "ix": {"US": cutf(ext["QQQ"])["Close"], "KR": cutf(ext["069500.KS"])["Close"]}}
    pth = os.path.join(tmp, "_pk.pkl"); pickle.dump(S, open(pth, "wb"), protocol=4); print(f"준비 {time.time() - t0:.0f}초 · 종목 {len(P)} · 업종 {len(weak)}", flush=True); G = []
    with Pool(jobs, initializer=init, initargs=(pth,)) as pool: G = [x for x in pool.imap(work, sorted(P), chunksize=8) if x]
    os.remove(pth); T = {"t": np.array([g[0] for g in G]), "m": np.array([g[1] for g in G]), "kind": np.array([g[2] for g in G], np.int8), "seen": np.array([g[3] for g in G])}; T["tid"] = np.repeat(np.arange(len(G)), [len(g[4]) for g in G]).astype(np.int32)
    for i, k in ((4, "di"), (5, "use"), (6, "X"), (7, "Y"), (8, "size"), (9, "hv")): T[k] = np.concatenate([g[i] for g in G])
    T["blk"], T["out"] = BLK, OUT; print(f"날 {len(T['di']):,} · 쓸 수 있는 날 {int(T['use'].sum()):,} · {time.time() - t0:.0f}초", flush=True); return T


def main():
    ap = argparse.ArgumentParser(); ap.add_argument("--raw", required=True); ap.add_argument("--env", required=True); ap.add_argument("--out", required=True); ap.add_argument("--jobs", type=int, default=os.cpu_count()); ap.add_argument("--selftest", action="store_true"); a = ap.parse_args(); os.makedirs(a.out, exist_ok=True)
    raw = pickle.load(open(os.path.join(a.raw, "raw.pkl"), "rb")); env = json.load(open(a.env))
    if a.selftest:                                  # 뒤를 잘라도 재료가 같은가(같은 종목 묶음으로 두 번 — 업종·변동성 중앙값도 그 묶음 안에서)
        cut = "2023-06-30"; ci = int(cut.replace("-", "")); nb = lambda t: sum(x.strftime("%Y-%m-%d") <= cut for x in raw["stocks"][t]["df"].index)
        def same(only):                             # 어느 칸이 다른지까지 센다
            A, C = run(raw, env, a.jobs, a.out, only=only), run(raw, env, a.jobs, a.out, cut=cut, only=only); ta, D, n, bad = {x: i for i, x in enumerate(A["t"])}, {}, 0, 0
            for i, t in enumerate(C["t"]):
                w, z = (A["tid"] == ta[t]) & (A["di"] <= ci), C["tid"] == i; n += int(z.sum()); assert np.array_equal(A["di"][w], C["di"][z]); f = {k: int((A["X"][w, j] != C["X"][z, j]).sum()) for j, k in enumerate(BLK)} | {k: int((A[k][w] != C[k][z]).sum()) for k in ("use", "size", "hv")}
                f = {k: v for k, v in f.items() if v}; bad += bool(f)
                for k, v in f.items(): D[k] = D.get(k, 0) + v
            return len(C["t"]), n, bad, D
        S0 = set(sorted(raw["stocks"])[::6]); S1 = {t for t in S0 if nb(t) >= 300}; r0, r1 = same(S0), same(S1)   # S1 = 자른 날에도 봉이 300개 이상인 종목만(두 번 모두 같은 종목이 업종 평균에 들어간다)
        print(f"뒤를 자른 자료와 같은가: ① 묶음 그대로 {len(S0)}종목 중 비교 {r0[0]}종목 {r0[1]:,}날 · 다른 종목 {r0[2]} · 다른 칸 {r0[3]}\n② 두 번 모두 같은 종목이 들어갈 때 {r1[0]}종목 {r1[1]:,}날 · 다른 종목 {r1[2]} · 다른 칸 {r1[3]}")
        assert r1[2] == 0 and set(r0[3]) <= {"X_T", "X_HOT", "hv"}; return   # ①에서 달라도 되는 것은 '묶음 평균'으로 정하는 칸뿐(나중에 상장한 종목이 평균에 들어가고 빠지는 차이)
    T = run(raw, env, a.jobs, a.out); pickle.dump(T, open(os.path.join(a.out, "pk.pkl"), "wb"), protocol=4); u = T["use"]; print("재료가 켜진 비율(쓸 수 있는 날) " + " · ".join(f"{k} {T['X'][u, i].mean():.2%}" for i, k in enumerate(BLK)))
    print("파일", round(os.path.getsize(os.path.join(a.out, "pk.pkl")) / 1048576), "MB · 종목", {k: int((T["kind"] == v).sum()) for k, v in KIND.items()}, {m: int((T["m"] == m).sum()) for m in ("US", "KR")})


if __name__ == "__main__": main()
