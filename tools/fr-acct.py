#!/usr/bin/env python3
"""자율 연구 ⑤ H8 — 계좌 네 가지(수익형 · 방어형 · 단기 스윙 · 적립). 기준: docs/2026-12-28-free-research-prereg.md §6.

고르기는 2016~2026-12-24, --confirm 을 줄 때만 2007~2015를 한 번 연다. 신호일 종가 확정 → 다음 거래일 시가 교체 → N거래일 뒤 종가 되돌림.
사건 = 확산 사건(고른 칸)과, 같은 횟수를 가격만 보고 고른 대조(지수 RSI·낙폭). 상장 전 TQQQ는 QQQ 하루 수익 × 3 − 비용으로 만든 합성이라 따로 적는다.
사용: python tools/fr-acct.py --px px.pkl --tab tab.pkl [--cell "x3|15|켜짐"] [--confirm] · --selftest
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


F, H1 = mod("frl", "fr-lib.py"), mod("fr1", "fr-h1.py"); C1, C3 = F.C_ETF, F.C_LEV; COST = {"QQQ": C1, "QLD": C3, "TQQQ": C3, "현금": .0002}


def legs(P, t, day):
    """(밤사이 수익, 낮 수익, 합성인가). 상장 전 레버리지는 QQQ × 배수 − (배수−1) × 단기금리 − 연 0.95%."""
    q = P["QQQ"]; on = np.r_[0, q["O"][1:] / q["C"][:-1] - 1]; dy = q["C"] / q["O"] - 1; syn = np.zeros(len(day), bool)
    if t == "QQQ": return on, dy, syn
    k = {"QLD": 2, "TQQQ": 3}[t]; rf = np.nan_to_num(F.align(day, P["^IRX"])) / 100 / 252; o = k * on - (k - 1) * rf - .0095 / 252; y = k * dy; p = P[t]; i = np.searchsorted(p["day"], day); ok = (i < len(p["day"])) & (p["day"][np.minimum(i, len(p["day"]) - 1)] == day) & (i > 0); j = i[ok]; o[ok] = p["O"][j] / p["C"][j - 1] - 1; y[ok] = p["C"][j] / p["O"][j] - 1; return o, y, ~ok


def cash(P, day): r = np.nan_to_num(F.align(day, P["^IRX"])) / 100 / 252; return r


def holdmask(e, h, n):
    """e = 신호일 번호(배열, 앞 차원 = 되풀이). → (낮에 들고 있나, 밤사이 들고 있나)."""
    e = np.atleast_2d(e); k = np.zeros((len(e), n + h + 3), np.int16); r = np.arange(len(e))[:, None]; ok = e >= 0; ee = np.where(ok, e, 0); np.add.at(k, (r, ee + 1), ok); np.add.at(k, (r, ee + 2 + h), -ok.astype(np.int16)); a = k.cumsum(1)[:, :n] > 0; b = a & np.c_[np.zeros(len(a), bool), a[:, :-1]]; return a, b


def overlay(L, base, t, w, a, b):
    """기본 계좌(밤, 낮, 바꿀 때 비용) 위에 a인 날 w만큼 t로. 날마다 비중을 맞춘다고 본다."""
    bo, by, bc = base; o, y, _ = L[t]; wb, wa = w * b, w * a; chg = np.abs(np.diff(np.c_[np.zeros(len(a)), wa], axis=1)); r = (1 + bo + wb * (o - bo)) * (1 + by + wa * (y - by)) - 1; return r - chg * (bc + COST[t])


def st(r): v = np.cumprod(1 + r, -1); pk = np.maximum.accumulate(np.concatenate([np.ones(v.shape[:-1] + (1,)), v], -1), -1)[..., 1:]; return v[..., -1] ** (252 / r.shape[-1]) - 1, (v / pk - 1).min(-1)


def taxed(d, r, start=1e7, free=2.5e6, rate=.22, once=False):
    v = b = start; y = d // 10000
    for i in range(len(r)):
        v *= 1 + r[i]
        if i == len(r) - 1 or (not once and y[i + 1] != y[i]): v -= rate * max(0., v - b - free); b = v
    return v / start


def sma_base(P, L, day, e, h, rf, use):
    """200일선 아래면 단기국채. use면 사건 뒤 h거래일은 200일선과 상관없이 QQQ."""
    c = P["QQQ"]["C"]; s = pd.Series(c).rolling(200).mean().to_numpy(); up = np.r_[False, (c >= s)[:-1]]; n = len(day)          # 어제 종가로 정해 오늘 시가에 바꾼다
    if use: up = up | holdmask(e, h, n)[0][0]
    pv = np.r_[False, up[:-1]]; o, y, _ = L["QQQ"]; r = (1 + np.where(pv, o, rf / 2)) * (1 + np.where(up, y, rf / 2)) - 1; return r - (up != pv) * (C1 + .0002), up


def dca_end(r, first, y0, y1, m=1.):
    """매달 첫 거래일 m씩 — 시작 달마다 60개월 뒤 자산."""
    g = np.cumprod(1 + r); o = []
    f = np.where(first)[0]
    for a in range(len(f) - 60): k = f[a:a + 60]; end = f[a + 60] - 1; o.append(sum(g[end] / (g[i - 1] if i else 1.) for i in k) * (1 - C1) * m)
    return np.array(o), f


def wait_dca(r, first, ev, hold, rf):
    """매달 돈의 hold 몫을 현금으로 모았다가 사건 다음 날 한꺼번에 — 시작 달마다 60개월."""
    f = np.where(first)[0]; o = []; buy = np.zeros(len(r), bool); q = ev + 1; buy[q[q < len(r)]] = True
    for a in range(len(f) - 60):
        i0, end = f[a], f[a + 60]; v = c = 0.
        for t in range(i0, end):
            if first[t]: v += (1 - hold) * (1 - C1); c += hold
            if buy[t] and c: v += c * (1 - C1); c = 0.
            v *= 1 + r[t]; c *= 1 + rf[t]
        o.append(v + c)
    return np.array(o)


def price_events(P, day, n_target, lo, hi, mode, kind):
    c = P["QQQ"]["C"]; b = 100 - F.rsi(c) if kind == "RSI" else -(c / pd.Series(c).rolling(60, min_periods=20).max().to_numpy() - 1) * 100; best = None
    for th in (np.arange(50, 85, .5) if kind == "RSI" else np.arange(2, 30, .25)):
        q = F.events(b, th, mode); q = q[(day[q] >= lo) & (day[q] <= hi)]
        if best is None or abs(len(q) - n_target) <= abs(len(best[1]) - n_target): best = (float(th), q)
    return best[0], F.events(b, best[0], mode)


def run(P, S, cell, lo, hi, tag, fixed=None):
    k, th, md = cell.split("|"); day = P["QQQ"]["day"]; n = len(day); _, B = F.breadth(S, "US", day); E = {"확산": F.events(B[k], int(th), md)}; ne = ((day[E["확산"]] >= EX[0]) & (day[E["확산"]] <= EX[1])).sum(); TH = {}
    for q in ("RSI", "낙폭"): TH[q], E[q] = price_events(P, day, ne, *EX, md, q)
    L = {t: legs(P, t, day) for t in ("QQQ", "QLD", "TQQQ")}; rf = cash(P, day); a0, a1 = int(np.searchsorted(day, lo)), int(np.searchsorted(day, hi, side="right")); W = slice(a0, a1); w = a1 - a0; q = (1 + L["QQQ"][0]) * (1 + L["QQQ"][1]) - 1; qc, qd = st(q[W]); D = day[W]; half = [slice(a0, a0 + w // 2), slice(a0 + w // 2, a1)]
    print(f"\n■ {tag} {lo}~{hi} · QQQ 보유 연 {F.pc(qc, 1)} 낙폭 {F.pc(qd, 1)} 세후 {taxed(D, q[W], once=True):.2f}배 · 합성 TQQQ 날 {int(L['TQQQ'][2][W].sum())}/{w} · 가격 대조 문턱 {TH}"); inw = {u: e[(e >= a0) & (e < a1 - 1)] for u, e in E.items()}; print("  사건:", {u: len(e) for u, e in inw.items()}); s = F.shifts(w, 1000, seed=5); out = []
    base = (L["QQQ"][0], L["QQQ"][1], C1)
    print("  [수익형] 늘 QQQ, 사건 때만 일부를 레버리지로 — 연수익(QQQ와 차이) · 낙폭 · 앞/뒤 절반 차이 · 밀기 p")
    for u in E:
        for t in ("QLD", "TQQQ"):
            for wt in (.3, .5, 1.):
                for h in (20, 40, 60):
                    if fixed and (u, t, wt, h) != fixed["수익"] and not (u != "확산" and (t, wt, h) == fixed["수익"][1:]): continue
                    a, b = holdmask(inw[u], h, n); r = overlay(L, base, t, wt, a, b)[0]; c, d = st(r[W]); hh = [st(r[x])[0] - st(q[x])[0] for x in half]; p = np.nan
                    ok = c > qc and d >= qd - .05 and min(hh) > 0; out.append(((u, t, wt, h), c, d, hh, r))
                    if ok or fixed: aa, bb = holdmask(F.shifted(inw[u][None, :], s[:, None], a0, w), h, n); p = float((st(overlay(L, base, t, wt, aa, bb)[:, W])[0] >= c).mean())
                    if ok or fixed: print(f"    {u} {t} {wt * 100:.0f}% {h}일 연 {F.pc(c, 1)} ({F.pc(c - qc, 1)}) 낙폭 {F.pc(d, 1)} 앞/뒤 {F.pc(hh[0], 1)}/{F.pc(hh[1], 1)} p {p:.3f} 세후 {taxed(D, r[W]):.2f}배 투입일 {a[0][W].mean() * 100:.0f}%")
    print("   전체 칸 요약:", " · ".join(f"{u}: QQQ보다 연수익 높음 {sum(x[1] > qc for x in out if x[0][0] == u)}/{sum(x[0][0] == u for x in out)}, 낙폭 5%p 안 {sum(x[1] > qc and x[2] >= qd - .05 for x in out if x[0][0] == u)}" for u in E))
    print("  [방어형] 200일선 아래면 단기국채 + 사건 때 먼저 재진입"); r0, up0 = sma_base(P, L, day, inw["확산"], 0, rf, False); c0, d0 = st(r0[W]); print(f"    단순 200일선 연 {F.pc(c0, 1)} 낙폭 {F.pc(d0, 1)} 세후 {taxed(D, r0[W]):.2f}배 · 바꾼 횟수 {int((np.diff(up0[W].astype(int)) != 0).sum())}")
    for u in E:
        for h in (20, 40, 60): r, up = sma_base(P, L, day, inw[u], h, rf, True); c, d = st(r[W]); hh = [st(r[x])[0] - st(r0[x])[0] for x in half]; print(f"    {u} {h}일 연 {F.pc(c, 1)} (단순 200일선보다 {F.pc(c - c0, 1)}, 앞/뒤 {F.pc(hh[0], 1)}/{F.pc(hh[1], 1)}) 낙폭 {F.pc(d, 1)} = QQQ의 {d / qd * 100:.0f}% 세후 {taxed(D, r[W]):.2f}배 {'합격선 충족' if d >= .7 * qd and c >= qc - .01 and c > c0 else ''}")
    print("  [단기 스윙] 평소 단기국채, 사건 때만 100%")
    for u in E:
        for t in ("QQQ", "QLD", "TQQQ"):
            for h in (5, 10, 20, 40):
                a, b = holdmask(inw[u], h, n); r = overlay(L, (rf / 2, rf / 2, .0002), t, 1., a, b)[0]; c, d = st(r[W]); G = np.cumprod(1 + (1 + L[t][0]) * (1 + L[t][1]) - 1); e = inw[u]; e = e[e + 1 + h < a1]; v = G[e + 1 + h] / G[e + 1] * (1 + L[t][1][e + 1]) * (1 - 2 * COST[t]) - 1; v = v if len(v) else np.array([np.nan]); print(f"    {u} {t} {h}일 {len(v)}건 평균 {F.pc(float(v.mean()), 1)} 승률 {(v > 0).mean() * 100:.0f}% 최악 {F.pc(float(v.min()), 0)} · 계좌 연 {F.pc(c, 1)} 낙폭 {F.pc(d, 1)} 투입일 {a[0][W].mean() * 100:.0f}%") if u != "낙폭" or h == 20 else None
    ym = D // 100; first = np.r_[True, ym[1:] != ym[:-1]]; dq, f = dca_end(q[W], first, lo, hi); print(f"  [적립] 매달 같은 돈 · 시작 달 {len(dq)}개(5년씩) · QQQ 적립보다 이긴 비율")
    for u in E:
        o = []
        for t, wt, h in (("QLD", .5, 60), ("QLD", 1., 60), ("TQQQ", .3, 60)): a, b = holdmask(inw[u], h, n); v = dca_end(overlay(L, base, t, wt, a, b)[0][W], first, lo, hi)[0]; o.append(f"적립+{t} {wt * 100:.0f}% {h}일 {np.mean(v > dq) * 100:.0f}% (중앙 {F.pc(float(np.median(v / dq - 1)), 1)}, 최악 {F.pc(float((v / dq - 1).min()), 1)})") if len(dq) else None
        for hd in (.3, .5): v = wait_dca(q[W], first, inw[u] - a0, hd, rf[W]) if len(dq) else np.zeros(0); o.append(f"{hd * 100:.0f}% 모았다 투입 {np.mean(v > dq) * 100:.0f}% (중앙 {F.pc(float(np.median(v / dq - 1)), 1)})") if len(dq) else None
        print("   ", u, " / ".join(o))
    return out


EX = F.EXPL


def selftest(P):
    day = P["QQQ"]["day"]; n = len(day); L = {t: legs(P, t, day) for t in ("QQQ", "QLD")}; e = np.array([n - 300]); a, b = holdmask(e, 5, n); base = (L["QQQ"][0], L["QQQ"][1], C1); r = overlay(L, base, "QLD", 1., a, b)[0]; q = P["QQQ"]; z = P["QLD"]; i = n - 299; j = int(np.searchsorted(z["day"], day[i])); want = q["O"][i] / q["C"][i - 1] * z["C"][j + 5] / z["O"][j] ; got = float(np.prod(1 + r[i:i + 6])); fee = C1 + C3; back = r[i + 6] - ((1 + base[0][i + 6]) * (1 + base[1][i + 6]) - 1); print("  [시험] 들고 있는 날", int(a[0].sum()) == 6 and int(b[0].sum()) == 5, "· 손계산(살 때 비용)", abs(got / want - (1 - fee)) < 2e-4, "· 되돌린 다음 날 비용", abs(back + fee) < 1e-12); r0 = overlay(L, base, "QLD", 0., a, b)[0]; print("  [시험] 비중 0이면 QQQ와 같음", np.allclose(r0, (1 + base[0]) * (1 + base[1]) - 1), "· 세금", abs(taxed(np.array([20200101, 20210101]), np.array([.5, 0.])) - (1.5 - .22 * .25)) < 1e-9)


def rsi_confirm(P):
    """사전 등록 §8의 R 사건 — 고정한 규칙을 확인 구간에서 한 번. 문턱 25~35는 나란히 적기만 한다."""
    day = P["QQQ"]["day"]; n = len(day); c = P["QQQ"]["C"]; b = 100 - F.rsi(c); L = {t: legs(P, t, day) for t in ("QQQ", "QLD", "TQQQ")}; rf = cash(P, day); base = (L["QQQ"][0], L["QQQ"][1], C1); q = (1 + base[0]) * (1 + base[1]) - 1
    for nm, lo, hi in (("확인 2007~2015", 20070101, 20151231), ("확인 2000~2006(QLD 합성)", 20000101, 20061231), ("탐색 2016~2026(참고)", *EX)):
        a0, a1 = int(np.searchsorted(day, lo)), int(np.searchsorted(day, hi, side="right")); W = slice(a0, a1); w = a1 - a0; qc, qd = st(q[W]); D = day[W]; half = [slice(a0, a0 + w // 2), slice(a0 + w // 2, a1)]; s = F.shifts(w, 1000, seed=5); print(f"\n■ {nm} · QQQ 연 {F.pc(qc, 1)} 낙폭 {F.pc(qd, 1)} 세후 {taxed(D, q[W], once=True):.2f}배 · QLD 합성 날 {int(L['QLD'][2][W].sum())}/{w}")
        for th in (70, 75, 72, 68, 65):
            E = F.events(b, th); e = E[(E >= a0) & (E < a1 - 1)]; a, bb = holdmask(e, 40, n); r = overlay(L, base, "QLD", .3, a, bb)[0]; x, d = st(r[W]); hh = [st(r[k])[0] - st(q[k])[0] for k in half]; sa, sb = holdmask(F.shifted(e[None, :], s[:, None], a0, w), 40, n); p = float((st(overlay(L, base, "QLD", .3, sa, sb)[:, W])[0] >= x).mean()); r1, _ = sma_base(P, L, day, e, 0, rf, False); r2, _ = sma_base(P, L, day, e, 40, rf, True); c1, d1 = st(r1[W]); c2, d2 = st(r2[W]); sw = overlay(L, (rf / 2, rf / 2, .0002), "QQQ", 1., a, bb)[0]; c3, d3 = st(sw[W]); f = {h: F.fwd(P["QQQ"], h)[e] for h in (5, 20, 40, 60)}; z = {h: F.over(F.fwd(P["QQQ"], h), day, lo, hi) for h in f}
            print(f"  RSI {100 - th} 이하 {len(e)}건 | 한 건: " + " ".join(f"{h}일 {F.pc(float(np.nanmean(f[h])), 1)} 승률 {np.mean(f[h][np.isfinite(f[h])] > 0) * 100:.0f}% 최악 {F.pc(float(np.nanmin(f[h])), 0)} 초과 {F.pc(float(np.nanmean(z[h][e])), 1)}(p {float((np.nanmean(z[h][F.shifted(e[None, :], s[:, None], a0, w)], 1) >= np.nanmean(z[h][e])).mean()):.3f})" for h in f)); print(f"     수익형 QLD 30%·40일 연 {F.pc(x, 1)} ({F.pc(x - qc, 1)}, 앞/뒤 {F.pc(hh[0], 1)}/{F.pc(hh[1], 1)}) 낙폭 {F.pc(d, 1)} p {p:.3f} 세후 {taxed(D, r[W]):.2f}배 | 방어형 연 {F.pc(c2, 1)} 낙폭 {F.pc(d2, 1)} = QQQ의 {d2 / qd * 100:.0f}% (단순 200일선 {F.pc(c1, 1)}/{F.pc(d1, 1)}) | 스윙 QQQ 40일 계좌 연 {F.pc(c3, 1)} 낙폭 {F.pc(d3, 1)}")
            if th == 70:
                print("     사건:", " ".join(f"{day[i]}:{F.pc(v, 0)}" for i, v in zip(e, f[40]))); ym = D // 100; first = np.r_[True, ym[1:] != ym[:-1]]; dq = dca_end(q[W], first, lo, hi)[0]; aa, ab = holdmask(e, 60, n); v = dca_end(overlay(L, base, "QLD", .5, aa, ab)[0][W], first, lo, hi)[0]; print(f"     적립 QQQ + QLD 50%·60일: 5년 {len(dq)}개 가운데 {np.mean(v > dq) * 100:.0f}% 이김 (중앙 {F.pc(float(np.median(v / dq - 1)), 1)}, 최악 {F.pc(float((v / dq - 1).min()), 1)})") if len(dq) else None


def main():
    ap = argparse.ArgumentParser(); ap.add_argument("--px", required=True); ap.add_argument("--tab", nargs="+"); ap.add_argument("--cell", default="x3|15|켜짐"); ap.add_argument("--confirm"); ap.add_argument("--rsi", action="store_true"); ap.add_argument("--selftest", action="store_true"); a = ap.parse_args(); t0 = time.time(); P = pickle.load(open(a.px, "rb")); S = {} if a.rsi else F.load(a.tab)[0]
    if a.selftest: selftest(P)
    if a.confirm: u, t, w, h = a.confirm.split("|"); run(P, S, a.cell, 20070101, 20151231, "확인", {"수익": (u, t, float(w), int(h))})
    elif a.rsi: rsi_confirm(P)
    else: run(P, S, a.cell, *EX, "탐색")
    print(f"끝 {time.time() - t0:.0f}초")


if __name__ == "__main__": main()
