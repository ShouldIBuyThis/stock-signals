#!/usr/bin/env python3
"""자율 연구 ④ H3~H7 — 사건 날 무엇을 사나 · 신호 순서 · 적중률 순위 · 종목군별 보유 · 어디서 벌고 잃나. 탐색 구간(2016~2026)만.

기준: docs/2026-12-28-free-research-prereg.md §4. 신호는 사이트 함수 값 그대로, 비용은 tools/ix-lib.py(종목별) 그대로.
사용: python tools/fr-h2.py --px px.pkl --tab tab.pkl [--us "x3|15|켜짐|60"] [--kr "sm|15|켜짐|5"] · --selftest
"""
import argparse
import importlib.util
import os
import pickle
import sys
import time

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
import numpy as np


def mod(n, f): sp = importlib.util.spec_from_file_location(n, os.path.join(ROOT, "tools", f)); m = importlib.util.module_from_spec(sp); sys.modules[n] = m; sp.loader.exec_module(m); return m


F, X = mod("frl", "fr-lib.py"), mod("ixl", "ix-lib.py"); X.HOLD = F.HOLD; J = F.J; H = F.HOLD; LO, HI = F.EXPL; MIX = {"US": "QQQ", "KR": "069500.KS"}; NM = {"US": "미국", "KR": "한국"}


def shrink(z):
    """그날 종가까지 결과가 난 강한매수의 5거래일 (맞음, 표본) — 사이트처럼 ±1% 안쪽은 표본에서만 센다. + (결과가 난 날, 맞음?) 목록."""
    s, c, n = z["sig"], z["C"].astype(float), len(z["C"]); i = np.where((s[:, 0] == 5) & (s[:, J["blk"]] == 0))[0]; i = i[i + 5 < n]; cb = np.cumsum(z["bad"]); i = i[cb[i + 5] == cb[i]]; r = c[i + 5] / c[i] - 1; w, l = r > .01, r < -.01
    return (*(np.bincount(i[m] + 5, minlength=n).cumsum() for m in (w, w | l)), z["day"][i[w | l] + 5], w[w | l])


def rowsof(S, only=None):
    """(시장, 종목군) 줄 목록 — 신호가 켜진 날만. 같은 날 전 종목 평균은 따로 모은다."""
    R, A, G, P = [], {}, {}, []
    for t, z in S.items():
        if z["day"][-1] < LO: continue
        g, w, ok, x = X.forward(z); d = z["day"]; f = F.flags(z); s = z["sig"]; m = z["liq"] & (d >= LO) & (d <= HI) & ok; k0 = "주식" if z["kind"] == "주식" else z["kind"]; hit, cnt, dd, ww = shrink(z); st, cd = f["st"], f["cd"]; y = X.yields(z); yr = d // 10000
        if k0 == "주식" and z["role"] == "새 종목": P.append((dd, ww))
        base = np.full((len(d), len(H)), np.nan)
        for a in np.unique(yr[m]): q = m & (yr == a); base[q] = np.nanmean(np.where(np.isfinite(w[q]), w[q], np.nan), 0) if q.sum() > 30 else np.nan
        prev = lambda v, a=1, b=3: np.any([np.r_[np.zeros(k, bool), v[:-k]] for k in range(a, b + 1)], 0)
        if k0 == "주식" and z["role"] == "새 종목":
            a = A.setdefault(z["m"], {}); idx = np.where(m)[0]
            for i in idx: v = a.setdefault(int(d[i]), [np.zeros(5), np.zeros(5), np.zeros(5), np.zeros(5)]); fin = np.isfinite(w[i]); q = 0 if not st[i] else 2; v[q][fin] += w[i][fin]; v[q + 1][fin] += 1
        cls = np.select([st & cd, cd & prev(st) & ~st, st & prev(cd) & ~cd, st & ~cd & ~prev(cd), cd & ~st & ~prev(st)], [1, 2, 3, 4, 5], 0); i = np.where(m & (cls > 0))[0]; R.append((np.full(len(i), len(R)), z, i, cls[i], d[i], w[i], w[i] - base[i], hit[i], cnt[i], z["cap"][i], y[i], s[i, J["tier"]], st[i]))
    return R, A, P


def stk(R, key):
    c = [r for r in R if key(r[1])]; return {k: np.concatenate([r[j] for r in c]) for k, j in (("cls", 3), ("day", 4), ("w", 5), ("x", 6), ("hit", 7), ("cnt", 8), ("cap", 9), ("yld", 10), ("tier", 11), ("st", 12))} if c else None


def show(v, ym): m, t, n = X.mstat(v, ym); return f"{F.pc(m)} (t {t:.1f}, {n})"


def halves(v, d): a, b = v[d < F.HALF], v[d >= F.HALF]; return f"앞 {F.pc(float(np.nanmean(a)) if np.isfinite(a).any() else np.nan)} · 뒤 {F.pc(float(np.nanmean(b)) if np.isfinite(b).any() else np.nan)}"


def h3(S, P, m, day, ev, A, name):
    """사건마다 바구니 하나 — 같은 비중, 종목별 비용 뒤. 시장 ETF와 짝지어 비교."""
    ix = {h: F.fwd(P[MIX[m]], h, MIX[m]) for h in H}; K = ["시총 상위 10", "시총 상위 30", "시총 상위 50", "신호 켜진 종목", "신호 없는 종목", "적중률 상위 5"]; O = {k: np.full((len(ev), len(H)), np.nan) for k in K}; N = {k: [] for k in K}; Z = [(z, X.forward(z)[1], *shrink(z)[:2], F.flags(z)["st"]) for z in S.values() if z["m"] == m and z["kind"] == "주식"]
    for a, e in enumerate(ev):
        D = day[e]; c = []
        for z, w, hit, cnt, st in Z:
            i = int(np.searchsorted(z["day"], D))
            if i < len(z["day"]) and z["day"][i] == D and z["liq"][i]: c.append((z["cap"][i], st[i], (hit[i] + 10) / (cnt[i] + 20), w[i], z["role"] == "새 종목"))
        if len(c) < 20: continue
        cap = np.array([x[0] for x in c], float); st = np.array([x[1] for x in c]); hr = np.array([x[2] for x in c]); w = np.array([x[3] for x in c]); new = np.array([x[4] for x in c]); o = np.argsort(-np.nan_to_num(cap)); have = np.isfinite(cap).sum(); si = np.where(st)[0]; T = {"신호 켜진 종목": np.where(st & new)[0], "신호 없는 종목": np.where(~st & new)[0], "적중률 상위 5": si[np.argsort(-hr[si])][:5]}
        for q in (10, 30, 50): T[f"시총 상위 {q}"] = o[:q] if have >= 3 * q else o[:0]
        for k, i in T.items():
            if len(i) >= 3: O[k][a] = np.nanmean(w[i], 0); N[k].append(len(i))
    print(f"\n■ H3 {NM[m]} · {name} {len(ev)}건에 무엇을 사나(사건마다 한 바구니 · 괄호 = 시장 ETF와의 차이, t)"); I = np.stack([ix[h][ev] for h in H], 1); print("  시장 ETF        ", " ".join(f"{h}일 {F.pc(float(np.nanmean(I[:, j])), 1)}" for j, h in enumerate(H)))
    for k in K: print(f"  {k:9s} 평균 {np.mean(N[k]) if N[k] else 0:.0f}종목 ", " ".join(f"{h}일 {F.pc(float(np.nanmean(O[k][:, j])) if np.isfinite(O[k][:, j]).any() else np.nan, 1)}({F.pc(F.tst(O[k][:, j] - I[:, j])[2], 1)}, {F.tst(O[k][:, j] - I[:, j])[0]:.1f})" for j, h in enumerate(H)))


def h4(D, A, P, m, B, day):
    C = {1: "같은 날", 2: "강한매수 → 1~3일 뒤 캔들", 3: "캔들 → 1~3일 뒤 강한매수", 4: "강한매수만", 5: "캔들만"}; b = B["st"][np.minimum(np.searchsorted(day, D["day"]), len(day) - 1)]; ym = D["day"] // 100; al = np.array([[(v[0][j] + v[2][j]) / max(v[1][j] + v[3][j], 1) for j in range(5)] for v in (A[m][int(x)] if int(x) in A[m] else [np.full(5, np.nan)] * 4 for x in D["day"])]); print(f"\n■ H4 {NM[m]} · 순서(같은 날 표본 종목 전체 평균보다 · 달 단위 t)")
    for nm, q in (("여러 종목이 한꺼번에(강한매수 10%↑)", b >= 10), ("홀로(5% 미만)", b < 5)):
        print("  " + nm)
        for c in C: k = q & (D["cls"] == c); print(f"   {C[c]:22s} {int(k.sum()):6d}건 ", " / ".join(f"{H[j]}일 {F.pc(float(np.nanmean(D['w'][k, j])) if k.any() else np.nan, 1)} · 차이 {show(D['w'][k, j] - al[k, j], ym[k]) if k.sum() > 20 else '표본 부족'}" for j in (0, 2, 4)))


def h5(D, PP, m):
    dd = np.concatenate([a for a, _ in PP]); ww = np.concatenate([b for _, b in PP]); o = np.argsort(dd, kind="stable"); dd, cw = dd[o], np.r_[0, np.cumsum(ww[o])]; i = np.searchsorted(dd, D["day"], side="right"); g = np.where(i > 200, cw[i] / np.maximum(i, 1), .5); sr = (D["hit"] + 20 * g) / (D["cnt"] + 20); raw = np.where(D["cnt"] >= 10, D["hit"] / np.maximum(D["cnt"], 1), np.nan); s = D["st"].astype(bool); print(f"\n■ H5 {NM[m]} · 적중률을 순위로(하루 강한매수 8종목 이상인 날 · 상위 5 − 그날 신호 전체) · 시장 평균 적중률 {np.nanmean(g[s]) * 100:.0f}%")
    for nm, v in (("당긴 적중률", sr), ("그냥 적중률(10건↑)", raw), ("표본 수만", D["cnt"].astype(float))):
        L = {j: [] for j in range(5)}; Y = []
        for x in np.unique(D["day"][s]):
            k = np.where(s & (D["day"] == x) & np.isfinite(v))[0]
            if len(k) < 8: continue
            q = k[np.argsort(-v[k], kind="stable")][:5]; Y.append(x); al = np.where(s & (D["day"] == x))[0]; [L[j].append(np.nanmean(D["w"][q, j]) - np.nanmean(D["w"][al, j])) for j in L]
        Y = np.array(Y); print(f"  {nm:14s} {len(Y)}일 ", " / ".join(f"{H[j]}일 {show(np.array(L[j]), Y // 100)} {halves(np.array(L[j]), Y)}" for j in (0, 2, 4)))
    e = np.quantile(sr[s], [0, .2, .4, .6, .8, 1]); print("  당긴 적중률 구간별 5거래일 승률·평균:", " / ".join(f"{e[a] * 100:.0f}~{e[a + 1] * 100:.0f}% → {np.nanmean(D['w'][k, 0] > 0) * 100:.0f}%·{F.pc(float(np.nanmean(D['w'][k, 0])))}" for a in range(5) for k in [s & (sr >= e[a]) & (sr <= e[a + 1]) & np.isfinite(D["w"][:, 0])]))


def h6(R):
    big = lambda D: D["cap"] >= 1e10; G = [("미국 대형주", stk(R, lambda z: z["m"] == "US" and z["kind"] == "주식"), lambda D: D["cap"] >= 1e10), ("미국 중소형주", stk(R, lambda z: z["m"] == "US" and z["kind"] == "주식"), lambda D: ~(D["cap"] >= 1e10)), ("한국 주식", stk(R, lambda z: z["m"] == "KR" and z["kind"] == "주식"), lambda D: D["day"] > 0), ("고배당(4%↑)", stk(R, lambda z: z["kind"] == "주식"), lambda D: D["yld"] >= .04), ("일반 ETF", stk(R, lambda z: z["kind"] == "일반"), lambda D: D["day"] > 0), ("레버리지 ETF", stk(R, lambda z: z["kind"] == "레버리지"), lambda D: D["day"] > 0)]
    print("\n■ H6 종목군별 보유(강한매수 · 같은 종목 같은 해 아무 날보다 · 앞 절반에서 고르고 뒤 절반에서 확인 · 달 단위 t)")
    for nm, D, f in G:
        if D is None: continue
        k = f(D) & D["st"].astype(bool); a, b = k & (D["day"] < F.HALF), k & (D["day"] >= F.HALF); ym = D["day"] // 100; u = [X.mstat(D["x"][a, j], ym[a]) for j in range(5)]; j = int(np.nanargmax([x[1] for x in u])); print(f"  {nm:8s} 앞 " + " ".join(f"{H[q]}일 {F.pc(u[q][0], 1)}({u[q][1]:.1f})" for q in range(5)) + f" → {H[j]}일 선택 | 뒤 {show(D['x'][b, j], ym[b])} 실제 {F.pc(float(np.nanmean(D['w'][b, j])))} 승률 {np.nanmean(D['w'][b, j] > 0) * 100:.0f}%  [뒤 전체 " + " ".join(f"{H[q]}일 {F.pc(X.mstat(D['x'][b, q], ym[b])[0], 1)}" for q in range(5)) + "]")


def h7(S, P, m, B, day):
    import pandas as pd
    p = P[MIX[m]]; c = p["C"]; s = pd.Series(c); a2, a6, a20 = (s.rolling(w).mean().to_numpy() for w in (200, 60, 20)); up = a20 > np.r_[np.full(5, np.nan), a20[:-5]]; lv = np.where((c >= a20) & (a20 >= a6) & up, 4, np.where((c < a20) & (c < a6), 1, np.where(c < a20, 2, 3))); dd = c / s.rolling(252, min_periods=60).max().to_numpy() - 1; vx = F.align(day, P["^VXN"]); e = F.events(B["st"], 15, "켜짐"); e = e[(day[e] >= LO) & (day[e] <= HI)]; gap = np.r_[999, np.diff(e)]; HH = []
    for i in e:
        q = {}
        for z in S.values():
            if z["m"] == m and z["kind"] == "주식" and z["sector"]:
                k = int(np.searchsorted(z["day"], day[i]))
                if k < len(z["day"]) and z["day"][k] == day[i] and z["liq"][k] and z["sig"][k, 0] == 5 and z["sig"][k, J["blk"]] == 0: q[z["sector"]] = q.get(z["sector"], 0) + 1
        v = np.array(list(q.values()), float); HH.append(((v / v.sum()) ** 2).sum() if len(v) else np.nan)
    HH = np.array(HH); print(f"\n■ H7 {NM[m]} · 강한매수 15%↑ 켜진 사건 {len(e)}건을 나눠 보기(시장 ETF · 고르는 데 쓰지 않음)"); Y = {h: F.fwd(p, h, MIX[m])[e] for h in (5, 20, 60)}; Z = {h: F.over(F.fwd(p, h, MIX[m]), day, LO, HI)[e] for h in (5, 20, 60)}
    for nm, k in [("국면 강세·중립", lv[e] >= 3), ("국면 주의", lv[e] == 2), ("국면 약세", lv[e] == 1), ("200일선 위", c[e] >= a2[e]), ("200일선 아래", c[e] < a2[e]), ("VXN 25 미만", vx[e] < 25), ("VXN 25~35", (vx[e] >= 25) & (vx[e] < 35)), ("VXN 35↑", vx[e] >= 35), ("1년 고점 대비 −10% 이내", dd[e] > -.1), ("−10~−20%", (dd[e] <= -.1) & (dd[e] > -.2)), ("−20% 아래", dd[e] <= -.2), ("한 업종에 쏠림(위 절반)", HH >= np.nanmedian(HH)), ("여러 업종(아래 절반)", HH < np.nanmedian(HH)), ("60거래일 안 첫 사건", gap > 60), ("60거래일 안 또 켜짐", gap <= 60)]:
        print(f"  {nm:18s} {int(k.sum()):3d}건 " + " / ".join(f"{h}일 {F.pc(float(np.nanmean(Y[h][k])) if np.isfinite(Y[h][k]).any() else np.nan, 1)} 승률 {np.nanmean(np.where(np.isfinite(Y[h][k]), Y[h][k] > 0, np.nan)) * 100 if np.isfinite(Y[h][k]).any() else float('nan'):.0f}% (초과 {F.pc(float(np.nanmean(Z[h][k])) if np.isfinite(Z[h][k]).any() else np.nan, 1)}) 최악 {F.pc(float(np.nanmin(Y[h][k])) if np.isfinite(Y[h][k]).any() else np.nan, 0)}" for h in (5, 20, 60)))


def main():
    ap = argparse.ArgumentParser(); ap.add_argument("--px", required=True); ap.add_argument("--tab", nargs="+"); ap.add_argument("--us", default="x3|15|켜짐|60"); ap.add_argument("--kr", default="sm|15|켜짐|5"); ap.add_argument("--selftest", action="store_true"); a = ap.parse_args(); t0 = time.time(); P = pickle.load(open(a.px, "rb")); S, _ = F.load(a.tab); print("종목", len(S), f"· {time.time() - t0:.0f}초", flush=True)
    if a.selftest:
        z = next(v for v in S.values() if v["m"] == "US" and v["kind"] == "주식" and v["liq"].sum() > 1500); w = X.forward(z)[1]; cb, cs = X.cost(z); i = int(np.where(z["liq"])[0][300]); e = z["C"][i + 6] * (1 - cs[i + 6]) / (z["O"][i + 1] * (1 + cb[i + 1])) - 1; h, n = shrink(z)[:2]; s = np.where((z["sig"][:i - 4, 0] == 5) & (z["sig"][:i - 4, J["blk"]] == 0))[0]; r = z["C"][s + 5].astype(float) / z["C"][s] - 1; print("  [시험] 앞날 수익 손계산", abs(w[i, 0] - e) < 1e-6, "· 적중률 손계산", int(h[i]) == int((r > .01).sum()), int(n[i]) == int((abs(r) > .01).sum()))
    R, A, PP = rowsof(S); print(f"줄 모음 {time.time() - t0:.0f}초", flush=True)
    for m, cell in (("US", a.us), ("KR", a.kr)):
        k, th, md, h = cell.split("|"); day = P[MIX[m]]["day"]; n, B = F.breadth(S, m, day)
        for kk, tt, mm in ((k, int(th), md), ("st", 15, "켜짐")): e = F.events(B[kk], tt, mm); e = e[(day[e] >= LO) & (day[e] <= HI)]; h3(S, P, m, day, e, A, f"{F.SIG[kk]} {tt}%↑ {mm}")
        D = stk(R, lambda z: z["m"] == m and z["kind"] == "주식" and z["role"] == "새 종목"); h4(D, A, P, m, B, day); h5(D, [p for p in PP], m) if m == "US" else h5(D, PP, m); h7(S, P, m, B, day); print(f"  ({time.time() - t0:.0f}초)", flush=True)
    h6(R); print(f"끝 {time.time() - t0:.0f}초")


if __name__ == "__main__": main()
