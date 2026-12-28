#!/usr/bin/env python3
"""자율 연구 ⑥ H2 — 업종·테마 안에서 신호가 퍼진 정도 × 순위 → 업종·테마 ETF. 탐색 2016~2026만. 기준: docs/2026-12-28-free-research-prereg.md §4.

가) 업종 11개: 새 종목 표본의 업종 안 강한매수 비율 × 3개월 상대강도 순위 → 업종 SPDR.
나) 사이트 테마: 테마 구성종목 가운데 최근 3거래일 강한매수 비율 × AI 종합 v2 순위(26주마다 과거만으로 다시 학습한 값) → 테마 대표 ETF.
통계는 같은 주에 켜진 것을 한 사건으로 묶는다. 사용: python tools/fr-theme.py --px px.pkl --tab tab.pkl --sig DIR(sig.pkl·env2.pkl) · --selftest
"""
import argparse
import importlib.util
import os
import pickle
import sys
import time

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
import numpy as np
import pandas as pd


def mod(n, f): sp = importlib.util.spec_from_file_location(n, os.path.join(ROOT, "tools", f)); m = importlib.util.module_from_spec(sp); sys.modules[n] = m; sp.loader.exec_module(m); return m


F, X = mod("frl", "fr-lib.py"), mod("ixl", "ix-lib.py"); LO, HI = F.EXPL; HO = (10, 20, 60)
SEC = {"Technology": "XLK", "Financial Services": "XLF", "Healthcare": "XLV", "Energy": "XLE", "Industrials": "XLI", "Consumer Cyclical": "XLY", "Consumer Defensive": "XLP", "Utilities": "XLU", "Basic Materials": "XLB", "Real Estate": "XLRE", "Communication Services": "XLC"}


def share(zs, day, sig, need):
    """날마다 (종목 수, 신호 비율 %) — 거래 조건을 채운 종목만."""
    n, k = np.zeros(len(day)), np.zeros(len(day))
    for z in zs: i = np.searchsorted(day, z["day"]); ok = (i < len(day)) & (z["liq"] | (z["watch"] is not None)); ok &= day[np.minimum(i, len(day) - 1)] == z["day"]; f = sig(z); np.add.at(n, i[ok], 1); np.add.at(k, i[ok & f], 1)
    return n, np.where(n >= need, k / np.maximum(n, 1) * 100, np.nan)


def recent(z): s = F.flags(z)["st"]; r = s.copy(); r[1:] |= s[:-1]; r[2:] |= s[:-2]; return r


def fwds(o, c, h, cost=F.C_ETF): n = len(c); r = np.full(n, np.nan); i = np.arange(n - 1 - h); r[i] = c[i + 1 + h] / o[i + 1] * (1 - cost) / (1 + cost) - 1; return r


def report(title, E, Y, day, bases):
    """E = 칸 이름 → [(날 번호, 항목 번호)]. 같은 주 = 한 사건(그 주 값의 평균)."""
    wk = np.array([pd.Timestamp(str(d)).isocalendar()[0] * 100 + pd.Timestamp(str(d)).isocalendar()[1] for d in day]); print("\n■ " + title)
    for nm, e in E.items():
        if len(e) < 5: print(f"  {nm:34s} {len(e)}건 — 표본 부족"); continue
        i, j = np.array(e).T; o = []
        for h in HO:
            v = Y[h][i, j]; w = wk[i]; q = []
            for b, B in bases.items(): x = v - (B[h][i] if B[h].ndim == 1 else B[h][i, j]); g = pd.Series(x).groupby(w).mean().dropna(); t, n, m = F.tst(g.to_numpy()); d = pd.Series(day[i]).groupby(w).first().loc[g.index].to_numpy(); a, c = g.to_numpy()[d < F.HALF], g.to_numpy()[d >= F.HALF]; q.append(f"{b} {F.pc(m, 1)}(t {t:.1f}, 앞 {F.pc(a.mean() if len(a) else np.nan, 1)}·뒤 {F.pc(c.mean() if len(c) else np.nan, 1)})")
            o.append(f"{h}일 {F.pc(float(np.nanmean(v)), 1)} 승률 {np.nanmean(v[np.isfinite(v)] > 0) * 100:.0f}% " + " ".join(q))
        print(f"  {nm:34s} {len(e)}건·{len(np.unique(wk[i]))}주 | " + " | ".join(o))


def onset(b, th, gap=10):
    o, last = [], -99
    for t in np.where(np.nan_to_num(b, nan=-1) >= th)[0]:
        if t - last > gap: o.append(t)
        last = t
    return o


def main():
    ap = argparse.ArgumentParser(); ap.add_argument("--px", required=True); ap.add_argument("--tab", nargs="+"); ap.add_argument("--sig"); ap.add_argument("--selftest", action="store_true"); a = ap.parse_args(); t0 = time.time(); P = pickle.load(open(a.px, "rb")); S, _ = F.load(a.tab); day = P["QQQ"]["day"]; T = len(day); inr = (day >= LO) & (day <= HI); q = P["QQQ"]; Q = {h: fwds(q["O"], q["C"], h) for h in HO}; sp = F.align(day, P["SPY"])
    # 가) 업종
    ks = [s for s in SEC if SEC[s] in P]; O, C = (np.full((T, len(ks)), np.nan) for _ in range(2))
    for j, s in enumerate(ks): p = P[SEC[s]]; i = np.searchsorted(p["day"], day); ok = (i < len(p["day"])) & (p["day"][np.minimum(i, len(p["day"]) - 1)] == day); O[ok, j], C[ok, j] = p["O"][i[ok]], p["C"][i[ok]]
    Y = {h: np.stack([fwds(O[:, j], C[:, j], h) for j in range(len(ks))], 1) for h in HO}; same = {h: np.stack([Y[h][:, j] - F.over(Y[h][:, j], day, LO, HI) for j in range(len(ks))], 1) for h in HO}; rs = np.full_like(C, np.nan); rs[63:] = C[63:] / C[:-63] - 1; rk = pd.DataFrame(rs).rank(axis=1, pct=True).to_numpy(); B = []
    for s in ks: n, b = share([z for z in S.values() if z["m"] == "US" and z["kind"] == "주식" and not z["watch"] and z["sector"] == s], day, lambda z: F.flags(z)["st"], 8); B.append(b); print(f"  업종 {s} {SEC[s]} 하루 종목 중앙 {np.median(n[inr]):.0f} · 비율 있는 날 {np.isfinite(b[inr]).mean() * 100:.0f}%")
    B = np.stack(B, 1); E = {}
    for th in (15, 25, 35):
        ev = [(t, j) for j in range(len(ks)) for t in onset(B[:, j], th) if inr[t]]; E[f"강한매수 {th}%↑ 전체"] = ev; E[f"강한매수 {th}%↑ · 3개월 강한 업종"] = [x for x in ev if rk[x] > .5]; E[f"강한매수 {th}%↑ · 3개월 약한 업종"] = [x for x in ev if rk[x] <= .5]
    report("H2 가) 업종 확산 → 업종 ETF", E, Y, day, {"같은 ETF 아무 날보다": same, "QQQ보다": Q})
    # 나) 사이트 테마 × AI 종합 v2
    RT = mod("arr", "ar-rot.py"); A = RT.load(a.sig, a.sig); cal, nm = A["cal"], A["names"]
    import re, ast
    src = open(os.path.join(ROOT, "tools", "opex-study.py"), encoding="utf-8").read(); mem = {}
    for m in re.finditer(r'T\("(\w+)", "([^"]+)", (\[[^\]]*\]), (\[[^\]]*\])', src): mem[m[1]] = (m[2], ast.literal_eval(m[3]), ast.literal_eval(m[4]))
    e1 = {k: (v if isinstance(v, str) else (v[0] if v else None)) for k, v in A["E"]["etf"].items()}; W = {n: sorted({t for k, v in e1.items() if v == n and k in mem for t in mem[k][2]}) for n in nm}; PO, PC = A["P"].O, A["P"].C; Y2 = {h: np.stack([fwds(PO[:, j], PC[:, j], h) for j in range(len(nm))], 1) for h in HO}; sm2 = {h: np.stack([Y2[h][:, j] - F.over(Y2[h][:, j], cal, LO, HI) for j in range(len(nm))], 1) for h in HO}; Q2 = {h: F.align(cal, {"day": day, "C": Q[h]}) for h in HO}; r2 = (cal >= LO) & (cal <= HI)
    ai = pd.DataFrame(A["S"]["M6"]).ffill(limit=5).to_numpy(); have = np.isfinite(ai); top = np.isfinite(ai); allr = pd.DataFrame(A["S"]["M7"]).ffill(limit=5).rank(axis=1, pct=True).to_numpy(); B2, c2 = [], []
    for n in nm: zs = [S[t] for t in W[n] if t in S]; k, b = share(zs, cal, recent, 3); B2.append(b); c2.append(len(zs))
    B2 = np.stack(B2, 1); print(f"\n  테마 ETF {len(nm)}개 · 구성종목 3개 이상 {sum(x >= 3 for x in c2)}개 · AI 상위 픽 있는 날 {have.any(1)[r2].mean() * 100:.0f}%"); E = {}
    for th in (20, 35, 50):
        ev = [(t, j) for j in range(len(nm)) for t in onset(B2[:, j], th) if r2[t]]; E[f"테마 확산 {th}%↑ 전체"] = ev; E[f"테마 확산 {th}%↑ · AI 상위 테마"] = [x for x in ev if top[x]]; E[f"테마 확산 {th}%↑ · AI 상위 아님"] = [x for x in ev if not top[x] and have[x[0]].any()]
    wk = [t for t in A["wk"] if r2[t]]; E["AI 상위 테마(신호 없이 매주)"] = [(t, j) for t in wk for j in np.where(np.isfinite(A["S"]["M6"][t]))[0]]; E["AI 상위 · 테마 확산 20%↑ 아님(매주)"] = [(t, j) for t, j in E["AI 상위 테마(신호 없이 매주)"] if not (B2[t, j] >= 20)]
    report("H2 나) 테마 확산 × AI 종합 v2 → 테마 ETF", E, Y2, cal, {"같은 ETF 아무 날보다": sm2, "QQQ보다": Q2})
    if a.selftest: t, j = next(x for x in E["테마 확산 20%↑ 전체"] if np.isfinite(Y2[20][x])); print("  [시험] 앞날 수익", abs(Y2[20][t, j] - (PC[t + 21, j] / PO[t + 1, j] * (1 - F.C_ETF) / (1 + F.C_ETF) - 1)) < 1e-12, "· 뒤를 잘라도 같은 비율", np.array_equal(share([{**z, **{k: z[k][z["day"] <= 20200630] for k in ("day", "liq", "sig")}} for z in [S[t] for t in W[nm[int(np.argmax(c2))]] if t in S]], cal, recent, 3)[1][cal <= 20200630], B2[cal <= 20200630, int(np.argmax(c2))], equal_nan=True))
    print(f"끝 {time.time() - t0:.0f}초")


if __name__ == "__main__": main()
