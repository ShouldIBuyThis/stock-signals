#!/usr/bin/env python3
"""자율 연구 검산 — C 사건(미국 새 종목 교차 15%↑ 켜짐 → QQQ 60거래일)을 다른 방법으로 다시 계산한다(읽기 전용).

① 밀기 확률을 뽑지 않고 모든 이동을 다 해 본다 ② 사건 하나씩 빼 본다 ③ 같은 횟수를 QQQ RSI로 고른 대조와 견준다
④ 2001-06~2006 계좌 칸(고정한 규칙 그대로, QLD는 합성).
"""
import argparse, importlib.util, os, pickle, sys

import numpy as np

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


def mod(n, f): sp = importlib.util.spec_from_file_location(n, os.path.join(ROOT, "tools", f)); m = importlib.util.module_from_spec(sp); sys.modules[n] = m; sp.loader.exec_module(m); return m


def main():
    ap = argparse.ArgumentParser(); ap.add_argument("--px", required=True); ap.add_argument("--tab", required=True); ap.add_argument("--old", required=True); ap.add_argument("--acct", default="확산|QLD|0.3|40"); a = ap.parse_args()
    F = mod("frl", "fr-lib.py"); A = mod("fra", "fr-acct.py"); P = pickle.load(open(a.px, "rb")); p = P["QQQ"]; day = p["day"]; H = 60; x = F.fwd(p, H, "QQQ"); rsi = 100 - F.rsi(p["C"]); N, D, W = [], [], []
    for nm, f, lo, hi in (("2007~2015", a.tab, 20070101, 20151231), ("2001-06~2006", a.old, 20010601, 20061231)):
        S = F.load([f])[0]; n, B = F.breadth(S, "US", day); z = F.over(x, day, lo, hi); e = F.events(B["x3"], 15, "켜짐"); e = e[(day[e] >= lo) & (day[e] <= hi)]; b, w = int(np.searchsorted(day, lo)), int(((day >= lo) & (day <= hi)).sum()); v = z[e]; m = float(np.nanmean(v))
        full = z[(e[None, :] - b + np.arange(w)[:, None]) % w + b]; q = np.nanmean(full, 1); far = np.arange(w); far = (far >= 60) & (far <= w - 60)
        print(f"■ {nm} · 날 {w} · 종목 수 중앙 {np.median(n[b:b + w]):.0f} · 사건 {len(e)} · 초과 {m * 100:+.2f}% · 모든 이동 p {float((q[far] >= m).mean()):.4f} · 이동 평균의 흩어짐 {np.nanstd(q[far]) * 100:.2f}%p · 이동 가운데 최고 {np.nanmax(q[far]) * 100:+.2f}%")
        print("  하나씩 빼면:", " ".join(f"{day[i]}:{np.nanmean(np.delete(v, k)) * 100:+.1f}%" for k, i in enumerate(e)))
        best = min((abs(int(((day[u] >= lo) & (day[u] <= hi)).sum()) - len(e)), th) for th in np.arange(50, 85, .5) for u in [F.events(rsi, th, "켜짐")]); u = F.events(rsi, best[1], "켜짐"); u = u[(day[u] >= lo) & (day[u] <= hi)]; print(f"  대조(QQQ RSI {100 - best[1]:.1f} 이하) {len(u)}건 초과 {np.nanmean(z[u]) * 100:+.2f}%")
        N.append(np.nansum(full[far], 1)); D.append(np.isfinite(full[far]).sum(1)); W.append((np.nansum(v), np.isfinite(v).sum()))
        if lo < 20070101: old = S
        else: g = F.events(B["x3"], 15, "켜짐"); ne = int(((day[g] >= F.EXPL[0]) & (day[g] <= F.EXPL[1])).sum())
    m = (W[0][0] + W[1][0]) / (W[0][1] + W[1][1]); q = (N[0][:, None] + N[1][None, :]) / (D[0][:, None] + D[1][None, :]); print(f"■ 합침 {W[0][1] + W[1][1]}건 초과 {m * 100:+.2f}% · 두 구간 이동을 모두 짝지은 {q.size:,}가지 가운데 p {float((q >= m).mean()):.5f} · 흩어짐 {q.std() * 100:.2f}%p")
    u, t, w, h = a.acct.split("|"); pe = A.price_events; print("대조 횟수 기준(탐색 2016~2026의 C 사건 수)", ne); A.price_events = lambda P, day, k, *r: pe(P, day, ne, *r); A.run(P, old, "x3|15|켜짐", 20010601, 20061231, "확인 ㉯", {"수익": (u, t, float(w), int(h))})


if __name__ == "__main__": main()
