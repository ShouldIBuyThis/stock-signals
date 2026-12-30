#!/usr/bin/env python3
"""황금신호 정밀도 연구 ② 종목별 하루 표(tab.pkl) → 황금신호 첫날 표(읽기 전용). 기준: docs/2026-12-30-gold-precision-prereg.md §1·§3·§4.

황금신호 여부는 tools/ix-lib.py feat()가 읽은 사이트 값 그대로다(다시 짜지 않는다). 여기서는 새로 켜진 첫날의 결과와, 그날까지의 주봉·월봉·확산만 붙인다.
사용: python tools/gp-events.py --tab a/tab.pkl [b/tab.pkl] --out DIR [--to 20061231] [--drop-like c/tab.pkl]
      python tools/gp-events.py --merge a/ev.pkl b/ev.pkl --out DIR  ·  --market DIR(시장 지표 받아 두기)  ·  --selftest
"""
import argparse
import hashlib
import importlib.util
import os
import pickle
import sys
import time

import numpy as np
import pandas as pd

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
_s = importlib.util.spec_from_file_location("ixl", os.path.join(ROOT, "tools/ix-lib.py")); X = importlib.util.module_from_spec(_s); sys.modules["ixl"] = X; _s.loader.exec_module(X)
X.HOLD = HOLD = (3, 5, 10, 20, 60); TP = (.02, .03, .04, .06, .10); W = 61
PER = (20070101, 20170101)                          # ~2006 / 2007~2016 / 2017~
COLS = ["t", "m", "kind", "watch", "pool", "sector", "day", "i", "tier", "K", "T", "D", "hb15", "calm", "size", "rs", "ps", "bb", "wrsi", "wbb", "w40", "wup", "m10", "mrsi", "dd52"]
MKT = "QQQ SPY ^VXN ^VIX ^VIX3M ^SKEW ^VVIX ^TNX ^IRX DX-Y.NYB HYG IEF ^KS11 069500.KS".split()


def paths(z, e):
    """산 날 e부터 61거래일의 (산 값 대비 고가·저가·종가·시가, 거래일, 그날 거래가 있었나). 자료 밖은 빈칸."""
    n = len(z["day"]); j = e[:, None] + np.arange(W); out = j >= n; j = np.minimum(j, n - 1); b = z["O"].astype(float)[e][:, None]
    f = lambda k: np.where(out, np.nan, z[k].astype(float)[j] / b - 1); return f("H"), f("L"), f("C"), f("O"), np.where(out, 0, z["day"][j]), z["tv"][j] & ~out, j


def outcomes(z, i, w):
    """신호일 번호 i의 결과. w = X.forward의 비용 뒤 수익. (수익 10칸 = 기간형 5 + 목표형 5, 목표 도달 5, 보유 중 최저 5, 목표형 최저 5, 도달일 5, 종가 길, 날짜 길)"""
    e = i + 1; H, L, C, O, D, tv, j = paths(z, e); cb, cs = X.cost(z); m = len(i); net = np.full((m, 10), np.nan); hit = np.zeros((m, 5), bool); lo, lt = np.full((m, 5), np.nan), np.full((m, 5), np.nan); hd = np.full((m, 5), -1); Lt = np.where(tv, L, np.nan); mul = 2 if z["kind"] == "레버리지" else 1
    with np.errstate(invalid="ignore"): low = np.fmin.accumulate(np.where(np.isfinite(Lt), Lt, np.inf), axis=1)
    r = np.arange(m)
    for q, h in enumerate(HOLD):
        ok = np.isfinite(w[i, q]); net[ok, q] = w[i[ok], q]; x = TP[q] * mul
        with np.errstate(invalid="ignore"): up = tv[:, :h + 1] & (1 + H[:, :h + 1] > (1 + x) * 1.001)
        a = up.any(1) & ok; k = np.where(a, up.argmax(1), h); lo[ok, q] = low[ok, h]; lt[ok, q] = low[r, k][ok]; hit[:, q] = a; hd[a, q] = k[a]
        px = np.where(k > 0, np.maximum(1 + O[r, k], 1 + x), 1 + x); g = px * (1 - cs[j[r, k]]) / (1 + cb[e]) - 1; net[ok, 5 + q] = np.where(a, g, w[i, q])[ok]
    return net, hit, lo, lt, hd, C, D


def period(day, kind):
    """날마다 몇 번째 주(또는 달)인가."""
    if kind == "m": u = day // 100
    else: u = (pd.to_datetime(pd.Series(day).astype(str)).to_numpy().astype("datetime64[D]").astype(int) + 3) // 7      # 월요일 시작
    return np.unique(u, return_inverse=True)[1]


def tf(z, i, kind, nbb, nma):
    """그날까지의 주봉(월봉): RSI14, 볼밴 위치(%), 이동평균 위인가, 이번 봉이 양봉인가. 진행 중인 봉은 오늘 종가로 닫힌 것으로 본다."""
    C, O, day = z["C"].astype(float), z["O"].astype(float), z["day"]; w = period(day, kind); last = np.r_[w[1:] != w[:-1], True]; first = np.r_[True, w[1:] != w[:-1]]; c = C[last]; o = O[first]; d = np.r_[0., np.diff(c)]; U = pd.Series(np.maximum(d, 0)).ewm(alpha=1 / 14, adjust=False).mean().to_numpy(); V = pd.Series(np.maximum(-d, 0)).ewm(alpha=1 / 14, adjust=False).mean().to_numpy()
    p = w[i]; x = C[i]; nan = np.full(len(i), np.nan); rsi, bb, ma = nan.copy(), nan.copy(), nan.copy(); need = 30 if kind == "w" else 24
    k = p >= need; q = p[k] - 1; dl = x[k] - c[q]; u, v = (13 * U[q] + np.maximum(dl, 0)) / 14, (13 * V[q] + np.maximum(-dl, 0)) / 14; rsi[k] = 100 - 100 / (1 + u / np.where(v > 0, v, 1e-12))
    s1, s2 = np.r_[0, np.cumsum(c)], np.r_[0, np.cumsum(c * c)]
    for n, what in ((nbb, 0), (nma, 1)):
        k = p >= n - 1; q = p[k]; a = s1[q] - s1[q - n + 1] + x[k]; mu = a / n
        if what: ma[k] = x[k] / mu - 1
        else: sd = np.sqrt(np.maximum((s2[q] - s2[q - n + 1] + x[k] ** 2) / n - mu ** 2, 1e-18)); bb[k] = (x[k] - mu + 2 * sd) / (4 * sd) * 100
    return rsi, bb, ma, x / o[p] - 1


def dd52(z): h = pd.Series(z["H"].astype(float)).rolling(252, min_periods=200).max().to_numpy(); return z["C"] / h - 1


def breadth(z, st3):
    """확산을 셀 때 쓰는 하루 값 — 52주 신고가권·신저가권·20일선 위·200일선 위·강한다중."""
    C = pd.Series(z["C"].astype(float)); hi = pd.Series(z["H"].astype(float)).rolling(252, min_periods=200).max().to_numpy(); lo = pd.Series(z["L"].astype(float)).rolling(252, min_periods=200).min().to_numpy(); m2 = C.rolling(200).mean().to_numpy(); c = C.to_numpy()
    with np.errstate(invalid="ignore"): return np.c_[np.ones(len(c)), np.isfinite(hi), c >= hi * .99, c <= lo * 1.01, np.isfinite(z["ma20"]), c > z["ma20"], np.isfinite(m2), c > m2, st3]


BR = ["n", "n52", "hi", "lo", "n20", "a20", "n200", "a200", "st3"]


def build(T, to=None, only=None):
    S = X.Tab.__new__(X.Tab); S.ix, S.top = T["index"], {}; bulb = {d: v[1] for d, v in T["qt"].items()}; R = {k: [] for k in COLS}; A = {k: [] for k in ("net", "hit", "lo", "lt", "hd", "pc", "pd")}; B = {"US": [], "KR": []}; base, names = {}, {}
    for t, z in T["S"].items():
        if only is not None and t not in only: continue
        f = S.feat(z, bulb, {}); g, w, ok, _ = X.forward(z); day = z["day"]; pool = str(z["role"]).startswith("상위"); names[t] = (int(day[0]), int(z["liq"].sum()))
        if z["kind"] == "주식" and not z["watch"] and not pool: b = breadth(z, f["tier1"] == 3); k = z["liq"]; B[z["m"]].append(np.c_[day[k], b[k]])
        a = np.flatnonzero(z["liq"] & ok)[::5]; a = a[day[a] <= (to or 99999999)]
        if len(a):
            n = outcomes(z, a, w); net, hit = n[0], n[1]; p = np.searchsorted(PER, day[a], side="right"); v = np.zeros((3, 10, 4))
            for q in range(3): u = p == q; y = net[u]; v[q, :, 0], v[q, :, 1], v[q, :, 2] = np.isfinite(y).sum(0), (y > 0).sum(0), np.nansum(y, 0); v[q, 5:, 3] = hit[u].sum(0)
            base[t] = v
        on = (f["gold1"] > 0) & f["el"]; i = np.flatnonzero(X.newon(on)); i = i[ok[i] & (day[i] <= (to or 99999999))]
        if not len(i): continue
        for k, v in zip(A, outcomes(z, i, w)): A[k].append(v.astype({"hit": bool, "hd": np.int8, "pd": np.int32}.get(k, np.float32)))
        wr, wb, wm, wu = tf(z, i, "w", 20, 40); mr, _, mm, _ = tf(z, i, "m", 20, 10); V = {"t": t, "m": z["m"], "kind": z["kind"], "watch": bool(z["watch"]), "pool": pool, "sector": z["sector"] or "", "day": day[i], "i": i, "tier": f["tier1"][i], "K": f["K"][i], "T": f["T"][i], "D": f["D"][i], "hb15": f["hb15"][i], "calm": f["calm"][i], "size": f["size"][i], "rs": z["sig"][i, X.J["rs"]], "ps": z["sig"][i, X.J["ps"]], "bb": z["bb"][i], "wrsi": wr, "wbb": wb, "w40": wm, "wup": wu, "m10": mm, "mrsi": mr, "dd52": dd52(z)[i]}
        for k in COLS: v = V[k]; R[k].append(np.full(len(i), v, dtype=object if isinstance(v, str) else None) if np.ndim(v) == 0 else v)
    ev = pd.DataFrame({k: np.concatenate(v) for k, v in R.items()}); br = {}
    for m, L in B.items():
        if L: x = np.concatenate(L); u, k = np.unique(x[:, 0].astype(int), return_inverse=True); br[m] = pd.DataFrame({c: np.bincount(k, x[:, 1 + j]) for j, c in enumerate(BR)}, index=u)
    return {"ev": ev, **{k: np.concatenate(v) for k, v in A.items()}, "br": br, "qt": T["qt"], "base": base, "names": names, "ix": T["index"]}


ARR = ("net", "hit", "lo", "lt", "hd", "pc", "pd")


def merge(L):
    """표 합치기. 같은 종목이 두 표에 있으면 거래 조건을 채운 날이 더 많은 쪽만 쓴다. 확산은 종목이 서로 달라 더한다."""
    best = {}
    for k, E in enumerate(L):
        for t, (_, n) in E["names"].items():
            if t not in best or n > best[t][1]: best[t] = (k, n)
    o = {"ev": [], **{k: [] for k in ARR}, "br": {}, "qt": {}, "base": {}, "names": {}, "ix": {}}; dup = 0
    for k, E in enumerate(L):
        m = E["ev"]["t"].map(lambda t: best[t][0] == k).to_numpy(bool); dup += int((~m).sum()); o["ev"].append(E["ev"][m])
        for a in ARR: o[a].append(E[a][m])
        for c, b in E["br"].items(): o["br"][c] = b if c not in o["br"] else o["br"][c].add(b, fill_value=0)
        for t in E["names"]:
            if best[t][0] == k: o["names"][t] = E["names"][t]; o["base"].update({t: E["base"][t]} if t in E["base"] else {})
        same = [E["qt"][d] == o["qt"][d] for d in E["qt"] if d in o["qt"]]; print(f"  나스닥 등급이 겹치는 날 {len(same)} · 같음 {np.mean(same) * 100 if same else 100:.1f}%"); o["qt"] = {**E["qt"], **o["qt"]} if len(o["qt"]) >= len(E["qt"]) else {**o["qt"], **E["qt"]}
        for s, v in E["ix"].items():
            if s not in o["ix"] or len(v["day"]) > len(o["ix"][s]["day"]): o["ix"][s] = v
    o["ev"] = pd.concat(o["ev"], ignore_index=True); o.update({a: np.concatenate(o[a]) for a in ARR}); s = np.lexsort((o["ev"]["t"].to_numpy(str), o["ev"]["day"])); o["ev"] = o["ev"].iloc[s].reset_index(drop=True); o.update({a: o[a][s] for a in ARR}); print(f"합침: 종목 {len(best)} · 신호 {len(s)} · 두 표에 겹쳐 뺀 신호 {dup}"); return o


def slim(L):
    """여러 표에서 주식이 아닌 상품의 날짜·종가만."""
    o = {}
    for f in L:
        T = pickle.load(open(f, "rb")); T = T.get("S", T)
        for t, z in T.items():
            if z["kind"] != "주식" and (t not in o or len(z["day"]) > len(o[t]["day"])): o[t] = {k: z[k] for k in ("t", "m", "kind", "day", "C")}
        del T
    return {"S": o}


def alike(T, old):
    """이미 쓴 상품(또는 먼저 고른 새 상품)과 일간 수익 상관이 0.99를 넘는 새 상품 이름."""
    r = lambda z: pd.Series(np.diff(np.log(np.maximum(z["C"].astype(float), 1e-9))), index=z["day"][1:]); K = {"US": {}, "KR": {}}; out = []
    for z in old["S"].values():
        if z["kind"] != "주식": K[z["m"]][z["t"]] = r(z)
    M = {m: pd.DataFrame(v) for m, v in K.items()}
    for t in sorted(T["S"], key=lambda t: hashlib.sha1(("gp-2026-12-30|" + t).encode()).hexdigest()):
        z = T["S"][t]; s = r(z); c = M[z["m"]].corrwith(s) if M[z["m"]].shape[1] else pd.Series(dtype=float); n = M[z["m"]].reindex(s.index).notna().sum(); c = c[n.reindex(c.index) >= 60]
        if len(c) and c.max() >= .99: out.append(t)
        else: M[z["m"]] = pd.concat([M[z["m"]], s.rename(t)], axis=1)
    return set(out)


def market(out):
    import yfinance as yf
    o = {}
    for t in MKT:
        for k in range(3):
            d = yf.Ticker(t).history(start="1998-01-01", end="2026-12-30", auto_adjust=False)["Close"].dropna()
            if len(d) > 2000: break
            time.sleep(5)
        assert len(d) > 2000, t; o[t] = pd.Series(d.to_numpy(float), index=[int(i.strftime("%Y%m%d")) for i in d.index]); print(t, len(d), o[t].index[0], o[t].index[-1])
    os.makedirs(out, exist_ok=True); pickle.dump(o, open(os.path.join(out, "mkt.pkl"), "wb"), protocol=4)


def show(E, name):
    """건수만 찍는다 — 수익은 찍지 않는다(봉인 자료에서도 쓰기 때문)."""
    e = E["ev"]; print(f"{name}: 종목 {len(E['names'])} · 황금신호 첫날 {len(e)}건 · {e['day'].min()}~{e['day'].max()}"); g = e.assign(yr=e["day"] // 10000, g=e["m"] + " " + e["kind"] + np.where(e["watch"], "(관심)", np.where(e["pool"], "(상위)", "")))
    for k, v in g.groupby("g"): print(f"  {k}: {len(v)}건 · {v['t'].nunique()}종목 · 신호일 {v['day'].nunique()}일 · 60일 결과까지 있는 것 {int(np.isfinite(E['net'][v.index, 4]).sum())} · 해마다 {v.groupby('yr').size().to_dict()}")
    for m, b in E["br"].items(): print(f"  확산 {m}: {len(b)}일 · 하루 종목 수 가운데 {int(b['n'].median())} · 40종목 이상인 날 {int((b['n'] >= 40).sum())}")


def selftest():
    rng = np.random.default_rng(3); day = np.array([int(x.strftime("%Y%m%d")) for x in pd.bdate_range("2012-01-02", periods=1500)], np.int32); n = len(day); C = 50 * np.exp(np.cumsum(rng.normal(0, .02, n))); O = C * np.exp(rng.normal(0, .005, n)); H, L = np.maximum(O, C) * 1.01, np.minimum(O, C) * .99
    z = {"t": "T", "m": "US", "kind": "주식", "watch": None, "role": "표본", "sector": None, "day": day, "O": O, "H": H, "L": L, "C": C, "tv": np.ones(n, bool), "liq": np.ones(n, bool), "bad": np.zeros(n, bool), "cap": np.full(n, 1e9), "mult": np.ones(n), "ma20": pd.Series(C).rolling(20).mean().to_numpy(), "bb": np.full(n, 50.), "div": None}
    i = np.array([400, 777, 1300, 1480]); a = {k: tf(z, i, k, 20, m) for k, m in (("w", 40), ("m", 10))}
    for q, r in enumerate(i):                        # 그날까지만 잘라 처음부터 다시 만든 주봉·월봉과 같은가
        for k, m, need in (("w", 40, 30), ("m", 10, 24)):
            s = pd.DataFrame({"o": O[:r + 1], "c": C[:r + 1]}, index=pd.to_datetime([str(d) for d in day[:r + 1]])); b = s.resample("W-FRI" if k == "w" else "ME").agg({"o": "first", "c": "last"}).dropna(); c = b["c"]; d = c.diff().fillna(0); u, v = d.clip(lower=0).ewm(alpha=1 / 14, adjust=False).mean().iloc[-1], (-d).clip(lower=0).ewm(alpha=1 / 14, adjust=False).mean().iloc[-1]; mu, sd = c.tail(20).mean(), c.tail(20).std(ddof=0)
            want = (100 - 100 / (1 + u / v), (c.iloc[-1] - mu + 2 * sd) / (4 * sd) * 100, c.iloc[-1] / c.tail(m).mean() - 1, c.iloc[-1] / b["o"].iloc[-1] - 1); got = [x[q] for x in a[k]]
            for p, (x, y) in enumerate(zip(want, got)): assert abs(x - y) < 1e-6 * max(1, abs(x)) or (y != y and len(b) < (need + 1, 20, m, 0)[p]), (k, r, p, x, y)
    z2 = {k: (v[:40].copy() if isinstance(v, np.ndarray) else v) for k, v in z.items()}; z2["O"][:] = 10.; z2["C"][:] = 9.9; z2["H"][:] = 10.1; z2["L"][:] = 9.8; z2["H"][3], z2["O"][3], z2["L"][2], z2["L"][3], z2["C"][6] = 10.6, 10.5, 9.0, 9.7, 9.5; z2.pop("_c", None); z2.pop("_lm", None)
    g, w, ok, _ = X.forward(z2); net, hit, lo, lt, hd, pc, pdx = outcomes(z2, np.array([0, 4]), w); cb, cs = X.cost(z2)      # 0일 신호 → 1일 시가 10에 매수, 3일(=산 날 뒤 2일)에 시가 10.5로 +2%·+3%·+4% 도달
    assert hit[0].tolist() == [True, True, True, False, False] and hd[0].tolist() == [2, 2, 2, -1, -1] and abs(net[0, 5] - (10.5 * (1 - cs[3]) / (10 * (1 + cb[1])) - 1)) < 1e-9 and abs(net[0, 0] - (9.9 * (1 - cs[4]) / (10 * (1 + cb[1])) - 1)) < 1e-9 and abs(lt[0, 0] + .1) < 1e-9 and not hit[1].any() and net[1, 5] == net[1, 0], (hit, hd, net[0])
    assert np.isnan(net[0, 4]) and np.isnan(net[0, 9]) and abs(lo[1, 0] + .02) < 1e-9      # 60일치 자료가 없으면 결과도 없다
    z3 = {**z, "sig": np.zeros((n, len(X.SIG)))}; b = breadth(z3, np.zeros(n)); r = 900; assert b[r, 2] == (C[r] >= H[r - 251:r + 1].max() * .99) and b[r, 3] == (C[r] <= L[r - 251:r + 1].min() * 1.01) and b[r, 7] == (C[r] > C[r - 199:r + 1].mean()) and b[150, 1] == 0
    print("[시험] 주봉·월봉 다시 만들기 · 청산·목표 도달·낙폭 손계산 · 확산 손계산 통과")


def main():
    ap = argparse.ArgumentParser(); ap.add_argument("--tab", nargs="+"); ap.add_argument("--merge", nargs="+"); ap.add_argument("--market"); ap.add_argument("--out"); ap.add_argument("--to", type=int); ap.add_argument("--drop-like", nargs="+"); ap.add_argument("--slim", nargs="+", help="이미 쓴 상품의 종가만 뽑아 둔다(닮은 상품 거르기용)"); ap.add_argument("--selftest", action="store_true"); ap.add_argument("--name", default=""); a = ap.parse_args(); t0 = time.time()
    if a.selftest: selftest()
    if a.market: market(a.market)
    if a.slim: S = slim(a.slim); os.makedirs(a.out, exist_ok=True); pickle.dump(S, open(os.path.join(a.out, "slim.pkl"), "wb"), protocol=4); print("이미 쓴 상품", len(S["S"])); return
    if a.tab:
        L = []
        for f in a.tab:
            T = pickle.load(open(f, "rb")); T = T if "S" in T else {**T, "S": T}
            if a.drop_like: d = alike(T, slim(a.drop_like)); print(f"이미 쓴 상품과 같은 움직임이라 뺀 상품 {len(d)} / {len(T['S'])}"); T["S"] = {t: z for t, z in T["S"].items() if t not in d}
            L.append(build(T, a.to)); del T
        E = L[0] if len(L) == 1 else merge(L)
    elif a.merge: E = merge([pickle.load(open(f, "rb")) for f in a.merge])
    else: return
    show(E, a.name); os.makedirs(a.out, exist_ok=True); p = os.path.join(a.out, "ev.pkl"); pickle.dump(E, open(p, "wb"), protocol=4); print(f"파일 {os.path.getsize(p) / 1048576:.1f}MB · {time.time() - t0:.0f}초")


if __name__ == "__main__": main()
