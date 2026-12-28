#!/usr/bin/env python3
"""자율 연구 ⑦ H11 비중 신호등(기준 ÷ VXN) · H12 AI 테마 로봇의 노는 돈. 기준: docs/2026-12-28-free-research-prereg.md §9.

사용: python tools/fr-vol.py --px px.pkl [--rot DIR(sig·env2.pkl)] · --selftest
"""
import argparse
import importlib.util
import os
import pickle
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
import numpy as np
import pandas as pd


def mod(n, f): sp = importlib.util.spec_from_file_location(n, os.path.join(ROOT, "tools", f)); m = importlib.util.module_from_spec(sp); sys.modules[n] = m; sp.loader.exec_module(m); return m


F, A = mod("frl", "fr-lib.py"), mod("fra", "fr-acct.py"); C1, C3 = F.C_ETF, F.C_LEV
PER = (("탐색 2016~2026", *F.EXPL), ("확인 2007~2015", 20070101, 20151231), ("확인 2001-06~2006(QLD 합성)", 20010601, 20061231))


def weekend(day): w = np.array([pd.Timestamp(str(d)).isocalendar()[0] * 100 + pd.Timestamp(str(d)).isocalendar()[1] for d in day]); return np.r_[w[1:] != w[:-1], False]      # 마지막 날은 다음 주를 모르니 바꾸지 않는다


def weights(vx, wk, T, cap, full=None):
    """주말 종가로 정한 비중을 다음 거래일 시가부터. 10%p 안쪽 차이는 그대로 둔다. vx = (되풀이, 날)."""
    vx = np.atleast_2d(vx); w = np.zeros(vx.shape); cur = np.full(len(vx), np.nan); tgt = np.clip(T / vx, 0, cap)
    for t in range(vx.shape[1]):
        w[:, t] = np.nan_to_num(cur)                      # t일 낮의 비중 = 어제까지 정한 것
        if wk[t] or (np.isnan(cur) & np.isfinite(tgt[:, t])).any(): x = tgt[:, t]; ch = np.isfinite(x) & (np.isnan(cur) | (np.abs(x - np.nan_to_num(cur)) > .1)) & (wk[t] | np.isnan(cur)); cur = np.where(ch, x, cur)
    return w if full is None else np.where(full, np.maximum(w, 1.), w)


def account(L, rf, w):
    """비중 w(낮) → 하루 수익. 100%까지는 QQQ, 넘는 몫은 QQQ를 QLD로 바꿔 채운다. 나머지는 단기국채."""
    p = np.c_[w[:, :1] * 0, w[:, :-1]]; qo, qy, _ = L["QQQ"]; lo, ly, _ = L["QLD"]; f = lambda x: (np.where(x > 1, 2 - x, x), np.maximum(x - 1, 0)); (a, b), (c, d) = f(p), f(w); r = (1 + a * qo + b * lo + (1 - a - b) * rf / 2) * (1 + c * qy + d * ly + (1 - c - d) * rf / 2) - 1; return r - np.abs(c - a) * C1 - np.abs(d - b) * C3


def main():
    ap = argparse.ArgumentParser(); ap.add_argument("--px", required=True); ap.add_argument("--rot"); ap.add_argument("--selftest", action="store_true"); a = ap.parse_args(); P = pickle.load(open(a.px, "rb")); day = P["QQQ"]["day"]; n = len(day); c = P["QQQ"]["C"]; vx = F.align(day, P["^VXN"]); wk = weekend(day); L = {t: A.legs(P, t, day) for t in ("QQQ", "QLD")}; rf = A.cash(P, day); q = (1 + L["QQQ"][0]) * (1 + L["QQQ"][1]) - 1; ev = F.events(100 - F.rsi(c), 70)
    if a.selftest:
        w = weights(np.full(n, 20.), wk, 20, 1.)[0]; r = account(L, rf, w[None])[0]; print("  [시험] 비중 100%면 QQQ", np.allclose(r[5:], q[5:])); k = int(np.searchsorted(day, 20200630)); v2 = vx.copy(); v2[k + 1:] = 99; print("  [시험] 뒤를 바꿔도 앞 비중 같음", np.array_equal(weights(vx, wk, 20, 1.)[0][:k + 2], weights(v2, wk, 20, 1.)[0][:k + 2])); w = weights(vx, wk, 25, 1.5)[0]; i = int(np.searchsorted(day, 20200302)); print("  [시험] 2020-03 비중", " ".join(f"{day[j]}:{vx[j]:.0f}→{w[j]:.2f}" for j in range(i - 10, i + 12, 5)))
    G = [("방어형", T, 1.) for T in (15, 20, 25)] + [("수익형", T, cp) for cp in (1.5, 2.) for T in (20, 25, 30)]; full = A.holdmask(ev, 40, n)[0]
    for nm, lo, hi in PER:
        a0, a1 = int(np.searchsorted(day, lo)), int(np.searchsorted(day, hi, side="right")); W = slice(a0, a1); m = a1 - a0; D = day[W]; qc, qd = A.st(q[W]); H = [slice(a0, a0 + m // 2), slice(a0 + m // 2, a1)]; print(f"\n■ {nm} · QQQ 연 {F.pc(qc, 1)} 낙폭 {F.pc(qd, 1)} 연/낙폭 {qc / -qd:.2f} 세후 {A.taxed(D, q[W], once=True):.2f}배"); s = F.shifts(m, 300, seed=9); vs = np.repeat(vx[None], 300, 0); idx = (np.arange(m)[None] - s[:, None]) % m + a0; vs[:, W] = vx[idx]
        for kind, T, cp in G:
            for tag, fl in (("", None),) + ((("+R 사건 100%", full),) if kind == "방어형" else ()):
                w = weights(vx, wk, T, cp, fl); r = account(L, rf, w)[0]; x, d = A.st(r[W]); hh = [A.st(r[h])[0] - A.st(q[h])[0] for h in H]; avg = float(w[0][W].mean()); mix = avg * q + (1 - avg) * rf if avg <= 1 else q; mc, md = A.st(mix[W]); ok = (d >= .7 * qd and x >= qc - .01) if kind == "방어형" else (x > qc and d >= qd - .05 and min(hh) > 0); rs = account(L, rf, weights(vs, wk, T, cp, fl))[:, W]; sc, sd = A.st(rs); p = float((sc / -sd >= x / -d).mean()); print(f"  {kind}{tag} {T}/VXN 최대 {cp * 100:.0f}% | 연 {F.pc(x, 1)} ({F.pc(x - qc, 1)}, 앞/뒤 {F.pc(hh[0], 1)}/{F.pc(hh[1], 1)}) 낙폭 {F.pc(d, 1)} = QQQ의 {d / qd * 100:.0f}% 연/낙폭 {x / -d:.2f} · 평균 비중 {avg * 100:.0f}%(늘 그 비중이면 연 {F.pc(mc, 1)} 낙폭 {F.pc(md, 1)}) · 밀기 p(연/낙폭) {p:.3f} · 바꾼 날 {int((np.abs(np.diff(w[0][W])) > 1e-9).sum())} 세후 {A.taxed(D, r[W]):.2f}배 {'★합격선' if ok else ''}")
    print("\n■ 대조 · 늘 같은 비중(평균 비중 그대로, 매주 맞춤)과 비교 — 결과를 본 뒤 더한 표, 고르는 데 쓰지 않음")
    for T, cp in ((25, 1.5), (30, 1.5), (35, 1.5), (30, 2.), (35, 2.)):
        for nm, lo, hi in PER:
            a0, a1 = int(np.searchsorted(day, lo)), int(np.searchsorted(day, hi, side="right")); W = slice(a0, a1); w = weights(vx, wk, T, cp); r = account(L, rf, w)[0][W]; av = float(w[0][W].mean()); k = account(L, rf, np.full((1, n), av))[0][W]; x, d = A.st(r); kc, kd = A.st(k); qc, qd = A.st(q[W]); sh = lambda z: (z.mean() - rf[W].mean()) / z.std() * 252 ** .5; dm = F.shifts(a1 - a0, 300, seed=9); idx = (np.arange(a1 - a0)[None] - dm[:, None]) % (a1 - a0) + a0; vs = np.repeat(vx[None], 300, 0); vs[:, W] = vx[idx]; p = float((A.st(account(L, rf, weights(vs, wk, T, cp))[:, W])[0] >= x).mean())
            print(f"  {T}/VXN 최대 {cp * 100:.0f}% {nm[:15]:15s} 연 {F.pc(x, 1)} 낙폭 {F.pc(d, 1)} 샤프 {sh(r):.2f} | 늘 {av * 100:.0f}% 연 {F.pc(kc, 1)} 낙폭 {F.pc(kd, 1)} 샤프 {sh(k):.2f} | QQQ {F.pc(qc, 1)}/{F.pc(qd, 1)} 샤프 {sh(q[W]):.2f} · 연수익 밀기 p {p:.3f}")
    w = weights(vx, wk, 30, 1.5); r = account(L, rf, w)[0]; y = day // 10000; k = np.full((1, n), float(w[0][day >= 20160101].mean())); kr = account(L, rf, k)[0]; print("  해마다 30/VXN(150%) − QQQ:", " ".join(f"{u}:{F.pc(np.prod(1 + r[y == u]) - np.prod(1 + q[y == u]), 0)}" for u in range(2002, 2027))); print("  해마다 30/VXN(150%) − 늘 같은 비중:", " ".join(f"{u}:{F.pc(np.prod(1 + r[y == u]) - np.prod(1 + kr[y == u]), 0)}" for u in range(2002, 2027)))
    print("  지금: 마지막 날", int(day[-1]), "VXN", round(float(vx[-1]), 1), "· 30/VXN 비중", round(float(np.clip(30 / vx[-1], 0, 1.5)), 2), "· QQQ RSI", round(float(F.rsi(c)[-1]), 1), "· 200일선 위", bool(c[-1] > c[-200:].mean()), "· 1년 고점에서", F.pc(c[-1] / c[-252:].max() - 1, 1)); print("  R 사건 날짜:", " ".join(str(int(day[i])) for i in ev))
    if a.rot:
        RT = mod("rt", "ar-rot.py"); X = RT.load(a.rot, a.rot); on_, dy_, inv, *_ = RT.sleeve(X, "M6", "추세", "추세유지", 3, "QQQ"); d = np.asarray(X["cal"]); r = (1 + on_) * (1 + dy_) - 1; j = np.minimum(np.searchsorted(day, d), n - 1); ok = day[j] == d; h1, h2 = (x[0][j] & ok for x in A.holdmask(ev, 40, n)); idle = np.clip(1 - inv, 0, 1); pi = np.r_[0, idle[:-1]]
        x = r + idle * h1 * (L["QLD"][1][j] - L["QQQ"][1][j]) + pi * h2 * (L["QLD"][0][j] - L["QQQ"][0][j]) - np.abs(np.diff(np.r_[0, idle * h1])) * (C1 + C3); print(f"\n■ H12 AI 종합 v2 테마 ETF 로봇(규칙 그대로) · 노는 돈만 R 사건 뒤 40일 QLD · 날짜 맞음 {ok.mean() * 100:.0f}%")
        for nm, lo, hi in (("① 2015~2020", 20150101, 20201231), ("② 2021~2026", 20210101, 20261224)): m = (d >= lo) & (d <= hi); a1, b1 = A.st(r[m]); a2, b2 = A.st(x[m]); qa, qb = A.st(q[j][m]); print(f"   {nm} 그대로 연 {F.pc(a1, 1)} 낙폭 {F.pc(b1, 1)} → 개선형 {F.pc(a2, 1)} 낙폭 {F.pc(b2, 1)} (QQQ {F.pc(qa, 1)}/{F.pc(qb, 1)}) · 노는 돈 평균 {idle[m].mean() * 100:.0f}% · R 구간 노는 돈 {idle[m & h1].mean() * 100:.0f}% · R 구간 날 {int((m & h1).sum())}")


if __name__ == "__main__": main()
