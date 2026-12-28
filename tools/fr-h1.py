#!/usr/bin/env python3
"""자율 연구 ③ H1 — 신호가 한꺼번에 켜진 날(확산 사건)에 시장 ETF를 사면? + H1c 가격만 본 대조 + H10 한국 ETF.

기준: docs/2026-12-28-free-research-prereg.md. 탐색(2016~2026)만 계산한다 — 확인 기간은 --confirm 을 줄 때만 연다.
사용: python tools/fr-h1.py --px px.pkl --tab tab.pkl [tab2.pkl] [--selftest] [--confirm "US|st|15|켜짐|20" --old old.pkl]
"""
import argparse
import importlib.util
import os
import pickle
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
_s = importlib.util.spec_from_file_location("frl", os.path.join(ROOT, "tools/fr-lib.py")); F = importlib.util.module_from_spec(_s); sys.modules["frl"] = F; _s.loader.exec_module(F)
import numpy as np

MK = {"US": ("QQQ", ("SPY", "QLD", "TQQQ", "SMH")), "KR": ("069500.KS", ("229200.KS", "122630.KS", "233740.KS"))}


def cells(B, day, p, t, lo, hi):
    """칸마다 {키: (사건 번호들, 초과, 비용 뒤 수익)} — 사건은 구간 안의 것만."""
    X = {h: F.fwd(p, h, t) for h in F.HOLD}; Z = {h: F.over(X[h], day, lo, hi) for h in F.HOLD}; o = {}
    for k in F.SIG:
        for th in F.TH[k]:
            for md in F.MODE:
                e = F.events(B[k], th, md); e = e[(day[e] >= lo) & (day[e] <= hi)]
                for h in F.HOLD: o[(k, th, md, h)] = (e, Z[h], X[h])
    return o


def near(k):
    q, th, md, h = k; T, H = F.TH[q], F.HOLD; a, b = T.index(th), H.index(h); return [(q, T[i], md, h) for i in (a - 1, a, a + 1) if 0 <= i < 4] + [(q, th, md, H[i]) for i in (b - 1, b + 1) if 0 <= i < 5]


def maxp(o, day, lo, hi, tv, k=1000):
    """달력을 통째로 밀어 160칸 최고 t의 분포 → 보정 p."""
    a, n = int(np.searchsorted(day, lo)), int(((day >= lo) & (day <= hi)).sum()); s = F.shifts(n, k); best = np.full(k, -9.)
    for (e, z, _) in o.values():
        if len(e) < 12: continue
        v = z[F.shifted(e[None, :], s[:, None], a, n)]; c = np.isfinite(v).sum(1); m = np.nanmean(v, 1); sd = np.nanstd(v, 1, ddof=1)
        with np.errstate(invalid="ignore", divide="ignore"): best = np.fmax(best, np.where(c >= 8, m / (sd / c ** .5), -9))
    return best


def one(o, k, day, best=None):
    e, z, x = o[k]; t, n, m = F.tst(z[e]); d = day[e]; v = x[e]; a, b = z[e][d < F.HALF], z[e][d >= F.HALF]
    return {"n": n, "초과": m, "t": t, "앞": float(np.nanmean(a)) if len(a) else np.nan, "뒤": float(np.nanmean(b)) if len(b) else np.nan, "평균": float(np.nanmean(v)) if n else np.nan, "승률": float(np.nanmean(np.where(np.isfinite(v), v > 0, np.nan))) if n else np.nan, "최악": float(np.nanmin(v)) if n else np.nan, "p": None if best is None else float((best >= t).mean())}


def line(k, r): return f"{F.SIG[k[0]]} {k[1]}%↑ {k[2]} {k[3]}일 | {r['n']}건 평균 {F.pc(r['평균'])} 승률 {r['승률'] * 100:.0f}% 최악 {F.pc(r['최악'], 1)} | 같은 해 아무 날보다 {F.pc(r['초과'])} (앞 {F.pc(r['앞'])} · 뒤 {F.pc(r['뒤'])}) t {r['t']:.2f}" + ("" if r["p"] is None else f" · 보정 p {r['p']:.3f}")


def choose(o, day):
    R = {k: one(o, k, day) for k in o}; c = []
    for k, r in R.items():
        q = [R[j] for j in near(k)]
        if r["n"] >= 12 and r["앞"] > 0 and r["뒤"] > 0 and all(x["초과"] > 0 for x in q): c.append((float(np.nanmean([x["t"] for x in q])), k))
    return R, sorted(c, reverse=True)


def controls(day, p, vx, cell, o, lo, hi):
    """신호 없이 가격만으로 같은 횟수(±1)만큼 산 대조 3종."""
    e, _, _ = o[cell]; h = cell[3]; x = F.fwd(p, h); z = F.over(x, day, lo, hi); c = p["C"]; hi60 = np.maximum.accumulate(c); import pandas as pd; dd = -(c / pd.Series(c).rolling(60, min_periods=20).max().to_numpy() - 1) * 100; out = {}
    for nm, b, g in (("지수 60일 고점 대비 낙폭", dd, np.arange(2, 30, .25)), ("VXN", vx, np.arange(15, 70, .5)), ("지수 RSI(낮을수록)", 100 - F.rsi(c), np.arange(50, 85, .5))):
        best = None
        for th in g:
            q = F.events(b, th, cell[2]); q = q[(day[q] >= lo) & (day[q] <= hi)]
            if best is None or abs(len(q) - len(e)) <= abs(len(best[1]) - len(e)): best = (th, q)
        th, q = best; t, n, m = F.tst(z[q]); same = sum(any(abs(int(i) - int(j)) <= 10 for j in e) for i in q); out[nm] = f"{nm} 문턱 {th:g} | {n}건 평균 {F.pc(float(np.nanmean(x[q])))} 초과 {F.pc(m)} t {t:.2f} | 확산 사건과 겹침 {same}건"
    # 낙폭·변동성이 같을 때 확산도가 더 말해 주는 것 — 60거래일 덩어리로 다시 뽑아 오차를 잰다
    return out, dd


def partial(day, z, b, dd, vx, lo, hi, k=500):
    m = (day >= lo) & (day <= hi) & np.isfinite(z) & np.isfinite(b) & np.isfinite(dd) & np.isfinite(vx); import pandas as pd
    r = lambda v: pd.Series(v[m]).rank(pct=True).to_numpy() - .5; X = np.c_[np.ones(m.sum()), r(b), r(dd), r(vx)]; y = z[m]; w = np.linalg.lstsq(X, y, rcond=None)[0]; g = np.random.default_rng(3); n = len(y); L = 60; B = []
    for _ in range(k): i = (g.integers(0, n, n // L + 1)[:, None] + np.arange(L)[None, :]).ravel()[:n] % n; B.append(np.linalg.lstsq(X[i], y[i], rcond=None)[0])
    s = np.std(B, 0); return [(a, float(w[j]), float(w[j] / s[j])) for j, a in ((1, "확산도"), (2, "낙폭"), (3, "VXN"))]


def main():
    ap = argparse.ArgumentParser(); ap.add_argument("--px", required=True); ap.add_argument("--tab", nargs="+"); ap.add_argument("--old"); ap.add_argument("--confirm", nargs="*"); ap.add_argument("--selftest", action="store_true"); a = ap.parse_args()
    P = pickle.load(open(a.px, "rb")); S, _ = F.load(a.tab)
    if a.confirm is not None: return confirm(a, P, S)
    lo, hi = F.EXPL
    for m in ("US", "KR"):
        t0, more = MK[m]; p = P[t0]; day = p["day"]; n, B = F.breadth(S, m, day); vx = F.align(day, P["^VXN"]); print(f"\n■ {m} 확산 사건 → {t0} · 탐색 {lo}~{hi} · 하루 종목 수 중앙 {np.median(n[day >= lo]):.0f}")
        if a.selftest: selftest(S, m, p, n, B)
        o = cells(B, day, p, t0, lo, hi); best = maxp(o, day, lo, hi, None); R, C = choose(o, day); pos = [r["초과"] > 0 for r in R.values() if r["n"] >= 12]; print(f"  12건↑ 칸 {len(pos)} · 초과가 플러스인 칸 {np.mean(pos) * 100:.0f}% · 밀기에서 최고 t 95% {np.percentile(best, 95):.2f}")
        for md in F.MODE:
            for k in F.SIG: print(f"  [{F.SIG[k]} · {md}] " + " / ".join(f"{th}%: " + " ".join(f"{h}일 {F.pc(R[(k, th, md, h)]['초과'], 1)}" for h in F.HOLD) + f" ({R[(k, th, md, 20)]['n']}건)" for th in F.TH[k]))
        print("  -- 이웃까지 좋은 칸(상위 6)"); [print(f"   이웃 t {s:.2f} | " + line(k, one(o, k, day, best))) for s, k in C[:6]]; top = max((k for k in R if R[k]["n"] >= 12), key=lambda k: R[k]["t"]); print("  -- 가장 높은 t(참고)", line(top, one(o, top, day, best)))
        if not C: print("  후보 없음"); continue
        k = C[0][1]; c, dd = controls(day, p, vx, k, o, lo, hi); print("  -- 고른 칸과 같은 횟수를 가격만 보고 샀다면"); [print("   ", v) for v in c.values()]
        print("  -- 같은 낙폭·VXN에서 확산도의 몫(순위 0→1일 때 초과수익 변화, t):", " · ".join(f"{q} {F.pc(w)} (t {t:.1f})" for q, w, t in partial(day, o[k][1], B[k[0]], dd, vx, lo, hi)))
        e = o[k][0]; print("  -- 사건마다(신호일 · 확산도 · 수익):", " ".join(f"{day[i]}:{B[k[0]][i]:.0f}%:{F.pc(o[k][2][i], 1)}" for i in e))
        for t in more:
            if t not in P: continue
            q = P[t]; j = np.searchsorted(q["day"], day[e]); j = j[(j < len(q["day"]))]; j = j[np.isin(q["day"][j], day[e])]; print(f"  [{t}] " + " ".join(f"{h}일 {F.pc(float(np.nanmean(F.fwd(q, h, t)[j])), 1)}(초과 {F.pc(F.tst(F.over(F.fwd(q, h, t), q['day'], lo, hi)[j])[2], 1)}, 최악 {F.pc(float(np.nanmin(F.fwd(q, h, t)[j])), 0)})" for h in F.HOLD) + f" · {len(j)}건")
        if m == "US":
            print("  -- H10 미국 사건 → 다음 한국 거래일 시가")
            for t in ("069500.KS", "229200.KS", "122630.KS"):
                q = P[t]; j = np.unique(np.searchsorted(q["day"], day[e], side="right") - 1); print(f"   [{t}] " + " ".join(f"{h}일 {F.pc(float(np.nanmean(F.fwd(q, h, t)[j])), 1)}(초과 {F.pc(F.tst(F.over(F.fwd(q, h, t), q['day'], lo, hi)[j])[2], 1)} t {F.tst(F.over(F.fwd(q, h, t), q['day'], lo, hi)[j])[0]:.1f})" for h in (5, 10, 20)) + f" · {len(j)}건")


def confirm(a, P, S):
    """고른 칸 하나로 확인 구간을 연다 — "US|st|15|켜짐|20" 꼴."""
    for c in a.confirm:
        m, k, th, md, h = c.split("|"); cell = (k, int(th), md, int(h)); t0 = MK[m][0]; p = P[t0]; day = p["day"]; W = [("㉮ 2007~2015", S, 20070101, 20151231)]
        if m == "US" and a.old: W.append(("㉯ 2001-06~2006", F.load([a.old])[0], 20010601, 20061231))
        tot, sh = [], []
        for nm, Q, lo, hi in W:
            n, B = F.breadth(Q, m, day); o = cells(B, day, p, t0, lo, hi); r = one(o, cell, day); e, z, x = o[cell]; print(f"\n■ {m} 확인 {nm} · 하루 종목 수 중앙 {np.median(n[(day >= lo) & (day <= hi)]):.0f} · {t0}\n  " + line(cell, r)); print("  사건:", " ".join(f"{day[i]}:{B[k][i]:.0f}%:{F.pc(x[i], 1)}" for i in e)); b, w = int(np.searchsorted(day, lo)), int(((day >= lo) & (day <= hi)).sum()); s = F.shifts(w, 5000, seed=11 + len(tot)); tot.append(z[e]); sh.append(z[F.shifted(e[None, :], s[:, None], b, w)] if len(e) else np.zeros((5000, 0)))
            print("  이웃:", " / ".join(f"{q[1]}%·{q[3]}일 {F.pc(one(o, q, day)['초과'], 1)}({one(o, q, day)['n']})" for q in near(cell)))
        v = np.concatenate(tot); q = np.nanmean(np.concatenate(sh, 1), 1); print(f"  합친 초과 {F.pc(float(np.nanmean(v)))} · {np.isfinite(v).sum()}건 · 이동 p {float((q >= np.nanmean(v)).mean()):.4f}")


def selftest(S, m, p, n, B):
    """뒤를 잘라도 앞이 같은가 · 손계산 · 가짜 달력에서 보정 p가 고른가."""
    day = p["day"]; cut = 20200630; Q = {t: {**z, **{k: z[k][z["day"] <= cut] for k in ("day", "liq", "sig")}} for t, z in S.items()}; n2, B2 = F.breadth(Q, m, day); u = day <= cut; same = all(np.array_equal(B[k][u], B2[k][u], equal_nan=True) for k in B); ev = all(np.array_equal(F.events(B[k], th, md)[day[F.events(B[k], th, md)] <= cut], F.events(np.where(u, B[k], np.nan), th, md)) for k in F.SIG for th in F.TH[k] for md in F.MODE)
    i = np.searchsorted(day, (20160302, 20181226, 20200323, 20220620, 20250407), side="right") - 1; bad = sum(abs(F.fwd(p, h)[j] - (p["C"][j + 1 + h] * (1 - .0012) / (p["O"][j + 1] * (1 + .0012)) - 1)) > 1e-12 for j in i for h in (5, 20)); g = np.random.default_rng(1); lo, hi = F.EXPL; a, w = int(np.searchsorted(day, lo)), int(((day >= lo) & (day <= hi)).sum()); ps = []
    for r in range(40): s = int(g.integers(60, w - 60)); f = {k: np.where((day >= lo) & (day <= hi), np.nan, np.nan) for k in B}; [f[k].__setitem__(slice(a, a + w), np.roll(B[k][a:a + w], s)) for k in B]; o = cells(f, day, p, "", lo, hi); b = maxp(o, day, lo, hi, None, 150); ps.append(float((b >= max(F.tst(z[e])[0] for e, z, _ in o.values() if len(e) >= 12)).mean()))
    print(f"  [시험] 뒤를 잘라도 확산도 같음 {same} · 사건 같음 {ev} · 손계산 어긋남 {bad} · 가짜 달력 40번 중 보정 p<.05 {sum(x < .05 for x in ps)}번 · p 중앙 {np.median(ps):.2f}")


if __name__ == "__main__": main()
