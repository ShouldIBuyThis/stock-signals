#!/usr/bin/env python3
"""스윙 성과 대조군 검증(연구용 · 읽기 전용) — 로봇·신호가 산 날에 QQQ·SPY·기초 테마 1배 ETF를 함께 샀다면.

기준: docs/2026-12-28-swing-control-prereg.md. 앞 연구가 보관한 자료만 읽는다(야후·원장·화면을 건드리지 않는다).
사용: python tools/sw-ctrl.py --rot DIR(sig·env2·acct.pkl) --stk DIR(ev.pkl·env.json) · --selftest
"""
import argparse
import base64
import gzip
import importlib.util
import json
import os
import pickle
import sys
import time

import numpy as np
import pandas as pd

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, ROOT)


def mod(n, f): sp = importlib.util.spec_from_file_location(n, os.path.join(ROOT, "tools", f)); m = importlib.util.module_from_spec(sp); sys.modules[n] = m; sp.loader.exec_module(m); return m


AF = mod("arf", "ar-final.py"); A, L, R, RT, LV = AF.A, AF.L, AF.R, AF.RT, AF.LV
HZ = [1, 2, 3, 5, 7, 10, 15, 20]; CORE = [5, 7, 10]; PER = {"①": (20150101, 20201231), "②": (20210101, 20261224)}
SECT = {"Technology": "XLK", "Communication Services": "XLC", "Consumer Cyclical": "XLY", "Consumer Defensive": "XLP", "Energy": "XLE", "Financial Services": "XLF", "Healthcare": "XLV", "Industrials": "XLI", "Basic Materials": "XLB", "Real Estate": "XLRE", "Utilities": "XLU"}
C, CS = L.C_ETF, L.C_ETF + L.SEC
pc = lambda x, n=2: L.pct(x, n)


def nodiv(o): return {**o, "df": o["df"].drop(columns=[c for c in ("Div",) if c in o["df"]])}


def grab(P, j, e, n=21):
    """패널에서 산 날 시가와 산 날부터 n일치 시가·종가. j = 열 번호(하나 또는 매매마다)."""
    e = np.asarray(e, int); j = np.broadcast_to(np.asarray(j, int), e.shape); k = e[:, None] + np.arange(n); ok = k < len(P.d); k = np.minimum(k, len(P.d) - 1); o, c = P.O[k, j[:, None]].copy(), P.C[k, j[:, None]].copy(); o[~ok] = np.nan; c[~ok] = np.nan; return o[:, 0].copy(), o, c


def bask(P, ok, e, n=21):
    """그날 살 수 있는 테마 ETF를 똑같이 나눠 산 묶음(산 날 시가 = 1)."""
    e = np.asarray(e, int); O, Cc = np.full((len(e), n), np.nan), np.full((len(e), n), np.nan)
    for i, t in enumerate(e):
        j = np.where(ok[t - 1] & np.isfinite(P.O[t]) & (P.O[t] > 0))[0]
        if len(j): m = min(n, len(P.d) - t); O[i, :m] = (P.O[t:t + m, j] / P.O[t, j]).mean(1); Cc[i, :m] = (P.C[t:t + m, j] / P.O[t, j]).mean(1)
    return np.ones(len(e)), O, Cc


def hold(g, h, cb=C, cs=CS): p, _, c = g; return c[:, h] * (1 - cs) / (p * (1 + cb)) - 1


def stat(x):
    x = np.asarray(x, float); x = x[np.isfinite(x)]
    if not len(x): return {"n": 0}
    return {"n": len(x), "평균": float(x.mean()), "중앙": float(np.median(x)), "승률": float((x > 0).mean()), "손익비": float(R.pf(x)), "최악": float(x.min())}


def versus(x, y, mo, day):
    """x가 y보다 얼마나 나았나 — 평균 초과·이긴 비율·달 묶음 p·날짜 평균."""
    k = np.isfinite(x) & np.isfinite(y); z = x[k] - y[k]
    if k.sum() < 2: return {"n": int(k.sum()), "초과": float(z.mean()) if k.any() else np.nan, "이김": np.nan, "p": 1., "날초과": np.nan, "대조": np.nan}
    _, m, p = R.clus(z, mo[k]); return {"n": int(k.sum()), "초과": float(m), "이김": float((z > 0).mean()), "p": float(p), "날초과": float(pd.Series(z).groupby(day[k]).mean().mean()), "대조": float(y[k].mean())}


def curve(T, e, V):
    """열린 매매에 똑같이 나눠 넣은 계좌(없으면 현금)의 하루 수익. V[i] = 산 날부터의 하루 끝 값(산 돈 1원 기준)."""
    s, n = np.zeros(T), np.zeros(T)
    for t, v in zip(e, V):
        v = np.asarray(v, float); r = v / np.r_[1., v[:-1]] - 1; m = min(len(r), T - t); s[t:t + m] += r[:m]; n[t:t + m] += 1
    return np.where(n > 0, s / np.maximum(n, 1), 0.), n


def vals(g, h, cb=C, cs=CS):
    """고정 보유의 하루 끝 값."""
    p, _, c = g; v = pd.DataFrame(c[:, :h + 1]).ffill(axis=1).to_numpy() / (p * (1 + cb))[:, None]; v = v.copy(); v[:, -1] *= 1 - cs; return v


class Set:
    """같은 규칙으로 산 매매 묶음 + 대조군 셋(QQQ·SPY·테마)."""
    def __init__(s, name, e, own, q, spy, th, cb, cs, cal, g, x=None, at=None, r=None, V=None, k=None, reg=None):
        s.name, s.e, s.own, s.q, s.spy, s.th, s.cb, s.cs, s.cal, s.k = name, np.asarray(e, int), own, q, spy, th, cb, cs, cal, k; s.day = cal[s.e]; s.mo = s.day // 100; s.g = g[s.e - 1]; s.x, s.at, s.r, s.V = x, at, r, V

    def own_h(s, h): return hold(s.own, h, s.cb, s.cs)

    def fixed(s, w=None):
        w = np.ones(len(s.e), bool) if w is None else w; o = {}
        for h in HZ:
            x = s.own_h(h); C3 = {"QQQ": hold(s.q, h), "SPY": hold(s.spy, h), "테마": hold(s.th, h)}; o[h] = {}
            for kn, sp in {**PER, "합": (20150101, 20261224)}.items(): z = w & (s.day >= sp[0]) & (s.day <= sp[1]); o[h][kn] = {**stat(x[z]), **{c: versus(x[z], y[z], s.mo[z], s.day[z]) for c, y in C3.items()}}
        return o

    def score(s, w=None, ctrl="QQQ"):
        """5·7·10일 초과의 평균 — 주된 검사."""
        w = np.ones(len(s.e), bool) if w is None else w; y = s.q if ctrl == "QQQ" else s.th; Z = np.stack([s.own_h(h) - hold(y, h) for h in CORE], 1); z = Z.mean(1); o = {}
        for kn, sp in {**PER, "합": (20150101, 20261224)}.items(): k = w & (s.day >= sp[0]) & (s.day <= sp[1]) & np.isfinite(z); a = R.clus(z[k], s.mo[k]) if k.sum() > 1 else (int(k.sum()), np.nan, 1.); o[kn] = {"n": int(k.sum()), "초과": float(a[1]), "p": float(a[2]), "각": [float(np.nanmean(Z[k, i])) if k.any() else np.nan for i in range(3)]}
        return o


def verdict(o, hp):
    a, b, c = o["①"], o["②"], o["합"]
    if a["n"] < 1 or b["n"] < 1: return "표본 부족"
    if a["초과"] > 0 and b["초과"] > 0: return "지수보다 나았음" if min(a["n"], b["n"]) >= 30 and min(c["각"]) > 0 and hp < .05 else "나은 방향"
    return "지수보다 낮음" if a["초과"] < 0 and b["초과"] < 0 else "차이 없음"


def dd(r, d, sp): w = L.cut(d, sp); return L.mdd(r[w])


def split4(s, w, h, base):
    """거래 수익 = 아무 날 QQQ + 날짜 고르기 + 테마 고르기 + 종목 고르기."""
    x, q, th = s.own_h(h), hold(s.q, h), hold(s.th, h); o = {}
    for kn, sp in PER.items():
        k = w & (s.day >= sp[0]) & (s.day <= sp[1]) & np.isfinite(x) & np.isfinite(q) & np.isfinite(th)
        if k.sum() < 5: continue
        b = base[h][kn]; o[kn] = {"n": int(k.sum()), "거래": float(x[k].mean()), "시장": b, "날짜": float(q[k].mean() - b), "테마": float((th[k] - q[k]).mean()), "종목": float((x[k] - th[k]).mean())}
    return o


def selftest():
    d = np.arange(20200101, 20200131); T = len(d); rng = np.random.default_rng(3); f = {}
    for t in ("QQQ", "SPY", "X"): c = 100 * np.cumprod(1 + rng.normal(0, .02, T)); o = np.r_[100, c[:-1]] * (1 + rng.normal(0, .005, T)); f[t] = pd.DataFrame({"Open": o, "High": np.maximum(o, c), "Low": np.minimum(o, c), "Close": c, "Volume": 1.}, index=d)
    P = L.Panel(f, d); e = np.array([1, 4]); g = grab(P, 2, e); a = f["X"]
    for h in (1, 5): z = hold(g, h, .001, .002); w = [a["Close"].iloc[i + h] * .998 / (a["Open"].iloc[i] * 1.001) - 1 for i in e]; assert np.allclose(z, w)
    q = grab(P, 0, e); assert np.allclose(hold(q, 5) - hold(grab(P, "QQQ" and 0, e), 5), 0); v = vals(g, 5, .001, .002); assert np.allclose(v[:, -1] - 1, hold(g, 5, .001, .002)); r, n = curve(T, e[:1], v[:1]); assert abs(np.prod(1 + r) - v[0, -1]) < 1e-12 and n.sum() == 6
    ok = np.ones((T, 3), bool); b = bask(P, ok, e); assert np.allclose(b[2][0, 3], np.mean([f[t]["Close"].iloc[4] / f[t]["Open"].iloc[1] for t in f])); k = grab(P, 0, [T - 3]); assert np.isnan(k[2][0, 5]) and np.isfinite(k[2][0, 2])
    x = np.array([.1, -.05, .2]); assert stat(x)["손익비"] == R.pf(x) and abs(versus(x, x, np.array([1, 2, 3]), np.array([1, 2, 3]))["초과"]) < 1e-15; print("[시험 1·3] 고정 보유·비용·묶음·열린 계좌 손계산 통과 · QQQ끼리 초과 0")


def main():
    ap = argparse.ArgumentParser(); ap.add_argument("--rot"); ap.add_argument("--stk"); ap.add_argument("--selftest", action="store_true"); a = ap.parse_args(); selftest()
    if a.selftest: return
    t0 = time.time(); Z = pickle.load(open(os.path.join(a.rot, "sig.pkl"), "rb")); sig, raw = Z["sig"], Z["raw"]; X = RT.load(a.rot, a.rot); B = A.Lab(X, sig); acct = pickle.load(open(os.path.join(a.rot, "acct.pkl"), "rb")); d, G, pos = B.d, B.g, B.pos; T = len(d); OUT = {}
    PF = mod("pfl", "pf-lib.py"); s = PF.Data(pickle.load(open(os.path.join(a.stk, "ev.pkl"), "rb")), json.load(open(os.path.join(a.stk, "env.json"))))
    TH = mod("opx", "opex-study.py").THEMES; need = [t for t in dict.fromkeys(X["names"] + list(SECT.values()) + [e for x in TH for e in x["etf"]] + ["SPY", "QQQ", "SOXX", "ITB"]) if t in raw]; miss = sorted(set(SECT.values()) - set(need)); FR = {t: L.clean(L.frame(raw[t]))[0] for t in need}; P = L.Panel(FR, d); N = L.Panel({t: L.clean(L.frame(nodiv(raw[t])))[0] for t in need}, d); print(f"준비 {time.time() - t0:.0f}초 · ETF {len(need)}개 · 업종 ETF 빠진 것 {miss}")
    # ── 종목 → 테마 ETF, 주도 점수 ──
    uni = [t for t in dict.fromkeys(X["names"] + list(SECT.values())) if t in need]; U = L.Panel({t: FR[t] for t in uni}, d); bd = RT.price_board(U, P.C[:, P.ix["SPY"]]); m7 = RT.rank01(bd["M7"]); lead = {f: np.nan_to_num(m7) > f for f in (2 / 3, .75, .5)}
    cutp = L.Panel({t: FR[t][FR[t].index <= 20220630] for t in uni}, d[d <= 20220630]); b2 = RT.price_board(cutp, P.C[:len(cutp.d), P.ix["SPY"]]); assert np.allclose(RT.rank01(b2["M7"]), m7[:len(cutp.d)], equal_nan=True); print("[시험 5] 뒤를 잘라도 주도 점수 순위가 같음")
    first = {}
    for x in TH:
        for t in x["names"] if "names" in x else x["stocks"]: first.setdefault(t, [e for e in x["etf"] if e in need]) if [e for e in x["etf"] if e in need] else None
    age = {t: P.age[:, P.ix[t]] for t in need}
    def theme(t, z, e):
        for c in first.get(t, []) + ([SECT[z]] if z in SECT and SECT[z] in need else []):
            if age[c][e - 1] >= 260: return c
        return "SPY"
    iQ, iS = P.ix["QQQ"], P.ix["SPY"]; ctr = lambda Pn, e: (grab(Pn, iQ, e), grab(Pn, iS, e))
    # ── 아무 날 QQQ(배당 뺀 값·넣은 값) ──
    lo = int(np.searchsorted(d, 20150101)); alle = np.arange(lo, T); pdv = lambda e, sp: (d[e] >= sp[0]) & (d[e] <= sp[1]); anyN = {h: {k: float(np.nanmean(hold(grab(N, iQ, alle), h)[pdv(alle, sp)])) for k, sp in PER.items()} for h in HZ}
    OUT["아무 날 QQQ"] = anyN; print("아무 날 QQQ(비용 뒤)", {h: [pc(v) for v in anyN[h].values()] for h in CORE})
    # ── 개별주 사건 ──
    sec = s.E["sector"].to_numpy(object); en = np.array([pos.get(int(x), -1) for x in s.di[:, 1]]); us = (s.mk == "US") & (s.kind == "주식") & (s.g("grade")[:, 0] == 5) & s.buy[:, 1] & s.safe(20) & (en > 260); us &= (s.di[:, 1] >= 20150101); watch = s.E["watch"].to_numpy(bool); I = np.where(us)[0]; print("미국 강한매수 사건", len(I), "· 관심종목", int(watch[I].sum()))
    tk = np.array([theme(s.t[i], sec[i], en[i]) for i in I]); tj = np.array([P.ix[t] for t in tk]); uj = np.array([U.ix.get(t, -1) for t in tk]); ow = (s.O[I, 1].copy(), s.O[I, 1:22].copy(), pd.DataFrame(s.C[I, 1:22]).ffill(axis=1).to_numpy().copy()); far = s.last[I][:, None] < np.arange(1, 22); ow[2][far] = np.nan
    S = Set("개별주", en[I], ow, *ctr(N, en[I]), grab(N, tj, en[I]), s.cb[I], None, d, G, k=s.t[I]); S.cs = None; csm = s.cs[I]
    S.own_h = lambda h: ow[2][:, h] * (1 - csm[:, h + 1]) / (ow[0] * (1 + s.cb[I])) - 1
    form = (s.g("up")[I, 0] > 0) | (s.g("cdl")[I, 0] > 0); ld = lambda f: np.where(uj >= 0, lead[f][en[I] - 1, np.maximum(uj, 0)], False); L3 = ld(2 / 3); W0 = ~watch[I]
    SG = {"강한매수 전체": np.ones(len(I), bool), "황금신호": s.gold[I, 0].astype(bool), "강한다중": s.tier[I, 0] == 3, "고적중 교차": form & (s.nh[I] >= 5) & (s.hr[I] >= .6), "주도 테마 일치": L3}
    print("신호별 건수(관심종목 밖)", {k: int((v & W0).sum()) for k, v in SG.items()}, "· 테마 ETF", pd.Series(tk[W0]).value_counts().head(24).to_dict())
    # ── 로봇 매매 ──
    RB = {}; q0 = L.frame(raw["QQQ"]); qs = pd.Series(LV.streak(q0["raw"].to_numpy(float)), q0.index); AR = mod("ars", "ar-sig.py"); FF = {t: L.clean(L.frame(raw[t]))[0] for t in ("QQQ", "SOXX", "FDN")}; mix = AR.mix_base(FF, sig["info"]["BULZ비중"], FF["FDN"].index.intersection(FF["SOXX"].index)); MX = L.Panel({"MIX": mix}, d); under = {"TQQQ": (P, iQ), "BULZ": (MX, 0), "SOXL": (P, P.ix["SOXX"]), "NAIL": (P, P.ix["ITB"])}; rule = {"TQQQ": ("A", ("3일", "+3%", "없음")), "BULZ": ("A", ("2일", "+5%", "없음")), "SOXL": ("D", ("5일", "+7%", "없음")), "NAIL": ("N", ("5일", "없음", "−5%"))}
    for t, (n, c) in rule.items():
        tr, _ = AF.lev_trades(t, sig["S"][t], sig, qs, n, c, 20150101); tr = [q for q in tr if 20150101 <= q["d"] <= 20261224 and q["d"] in pos]; e = np.array([pos[q["d"]] for q in tr]); Pn, j = under[t]
        RB[f"{t} 단타"] = Set(t, e, grab(B.LV, B.LV.ix[t], e), *ctr(P, e), grab(Pn, j, e), L.C_LEV, L.C_LEV + L.SEC, d, G, x=np.array([pos[q["x"]] for q in tr]), at=np.array(["C" if q["why"] == 1 else "M" for q in tr]), r=np.array([q["r"] for q in tr]), V=[np.cumsum([y[0] for y in q["path"]]) + np.array([y[1] for y in q["path"]]) for q in tr], k=np.array([t] * len(tr)))
    XP = X["P"]; okT = X["b"]["ok"]; Wp = RT.plan(X, "M6", "추세", "추세유지", 3); cur, lg = {}, []
    for t in sorted(Wp):
        if t < X["t0"] or t + 1 >= T: continue
        w = Wp[t]
        for j in list(cur):
            if w[j] <= 0: lg.append((cur.pop(j), t + 1, j))
        for j in np.where(w > 0)[0]: cur.setdefault(int(j), t + 1)
    lg = sorted(x for x in lg if d[x[0]] >= 20150101); e = np.array([x[0] for x in lg]); xx = np.array([x[1] for x in lg]); jj = np.array([x[2] for x in lg]); rr = XP.O[xx, jj] * (1 - C) / (XP.O[e, jj] * (1 + C)) - 1
    RB["AI 테마 ETF"] = Set("AI", e, grab(XP, jj, e), *ctr(P, e), bask(XP, okT, e), C, CS, d, G, x=xx, at=np.array(["O"] * len(e)), r=rr, V=[np.r_[XP.C[a_:b_, j] / (XP.O[a_, j] * (1 + C)), 1 + r_] for a_, b_, j, r_ in zip(e, xx, jj, rr)], k=np.array([X["names"][j] for j in jj]))
    evix = {(str(s.t[i]), int(s.di[i, 1])): i for i in np.where(s.mk == "US")[0]}
    for nm, n in (("황금신호 스윙", "중립: 개별주 황금신호·20일·노는 돈 QQQ"), ("국면 통합", "통합A 요청한 전략 그대로 · 이틀 확인")):
        lo_ = [x for x in acct["out"][n]["log"] if 20150101 <= x["d"] <= 20261224]; m = len(lo_); e = np.array([pos[x["d"]] for x in lo_]); xx = np.array([pos[x["e"]] for x in lo_]); O0, Oo, Cc, cb, cs, V, th0, thO, thC = np.zeros(m), np.full((m, 21), np.nan), np.full((m, 21), np.nan), np.zeros(m), np.zeros((m, 21)), [], np.zeros(m), np.full((m, 21), np.nan), np.full((m, 21), np.nan); kd = []
        for i, x in enumerate(lo_):
            k, t = x["k"], e[i]
            if k in B.LV.ix: Pn, j, c = B.LV, B.LV.ix[k], L.C_LEV; g1, g2 = grab(Pn, j, [t]), grab(P, iQ, [t]); cb[i], cs[i] = c, c + L.SEC; kd.append("QLD")
            elif k in XP.ix: g1, g2 = grab(XP, XP.ix[k], [t]), bask(XP, okT, [t]); cb[i], cs[i] = C, CS; kd.append("ETF")
            else: z = evix[(k, x["d"])]; g1 = (s.O[[z], 1], s.O[[z], 1:22], pd.DataFrame(s.C[[z], 1:22]).ffill(axis=1).to_numpy()); g2 = grab(N, P.ix[theme(k, sec[z], t)], [t]); cb[i], cs[i] = s.cb[z], s.cs[z, 1:22]; kd.append("개별주")
            O0[i], Oo[i], Cc[i] = g1[0][0], g1[1][0], g1[2][0]; th0[i], thO[i], thC[i] = g2[0][0], g2[1][0], g2[2][0]; ln = xx[i] - t; v = Cc[i, :ln + 1] / (O0[i] * (1 + cb[i])); v = v.copy(); v[-1] *= 1 - cs[i, ln]; V.append(v)
        r = np.array([x["g"] / x["a"] - 1 for x in lo_]); bad = np.abs(np.array([v[-1] - 1 for v in V]) - r) > 1e-6; print(f"[시험 4] {nm}: 다시 만든 수익이 계좌 기록과 다른 매매 {int(bad.sum())}/{m} · 종류 {pd.Series(kd).value_counts().to_dict()}")
        z = Set(nm, e, (O0, Oo, Cc), *ctr(N, e), (th0, thO, thC), cb, None, d, G, x=xx, at=np.array(["C"] * m), r=r, V=V, k=np.array([x["k"] for x in lo_])); z.own_h = (lambda h, Cc=Cc, cs=cs, O0=O0, cb=cb: Cc[:, h] * (1 - cs[:, h]) / (O0 * (1 + cb)) - 1); z.kd = np.array(kd); RB[nm] = z
    print("[시험 4] 로봇 매매 수·거래당", {k: (len(v.e), pc(v.r.mean()), f"{(v.r > 0).mean():.0%}") for k, v in RB.items()})
    order = ["AI 테마 ETF", "국면 통합", "황금신호 스윙", "TQQQ 단타", "BULZ 단타", "SOXL 단타", "NAIL 단타"]
    # ── 주된 검사 12개 ──
    main_ = {k: RB[k].score() for k in order} | {k: S.score(v & W0) for k, v in SG.items()}; thm = {k: RB[k].score(ctrl="테마") for k in order} | {k: S.score(v & W0, "테마") for k, v in SG.items()}; K = list(main_); hp = dict(zip(K, AF.holm(np.array([main_[k]["합"]["p"] if main_[k]["합"]["초과"] > 0 else 1. for k in K])))); ht = dict(zip(K, AF.holm(np.array([thm[k]["합"]["p"] if thm[k]["합"]["초과"] > 0 else 1. for k in K])))); OUT["주된"] = {}
    print("\n■ 주된 검사 12개 — 5·7·10일 고정 보유의 QQQ 초과(평균) · 테마 ETF 초과")
    for k in K: o, t = main_[k], thm[k]; vd, vt = verdict(o, hp[k]), verdict(t, ht[k]).replace("지수", "테마"); OUT["주된"][k] = {"QQQ": o, "테마": t, "holm": float(hp[k]), "holm테마": float(ht[k]), "판정": vd, "판정테마": vt}; print(f"   {k:10s} {o['①']['n']}/{o['②']['n']}건 QQQ 대비 {pc(o['①']['초과'])}/{pc(o['②']['초과'])} (5·7·10일 {' '.join(pc(v) for v in o['합']['각'])}) p {o['합']['p']:.3f} 보정 {hp[k]:.3f} → {vd} | 테마 대비 {pc(t['①']['초과'])}/{pc(t['②']['초과'])} 보정 {ht[k]:.3f} → {vt}")
    # ── 고정 보유 전체 표 ──
    OUT["고정"] = {k: RB[k].fixed() for k in order} | {k: S.fixed(v & W0) for k, v in SG.items()}; print("\n■ 고정 보유 — 합친 기간: 평균(중앙값) 승률 손익비 | QQQ 평균 · 초과 · QQQ를 이긴 비율 · 날짜 평균 초과 | SPY 초과 | 테마 초과")
    for k in K:
        print(f"  {k}")
        for h in HZ: v = OUT["고정"][k][h]["합"]; q = v.get("QQQ"); print(f"    {h:2d}일 {v['n']}건 {pc(v['평균'])}({pc(v['중앙'])}) 승률 {v['승률']:.0%} 손익비 {v['손익비']:.2f} 최악 {pc(v['최악'], 0)} | QQQ {pc(q['대조'])} 초과 {pc(q['초과'])} 이김 {q['이김']:.0%} p {q['p']:.2f} 날 {pc(q['날초과'])} | SPY {pc(v['SPY']['초과'])} | 테마 {pc(v['테마']['초과'])} p {v['테마']['p']:.2f}")
    # ── 같은 시점 청산 ──
    print("\n■ 같은 시점 청산(로봇의 원래 규칙) — 로봇 / QQQ / SPY / 테마 1배 · 장중에 판 매매의 대조군은 그날 종가(괄호: 그날 시가)"); OUT["같은시점"] = {}
    for k in order:
        z = RB[k]; n = len(z.e); thP = {"TQQQ 단타": under["TQQQ"], "BULZ 단타": under["BULZ"], "SOXL 단타": under["SOXL"], "NAIL 단타": under["NAIL"]}.get(k); Pn = P if k in thP_keys(order) else N; res = {}
        def leg(Pq, j, mode):
            o = np.zeros(n)
            for i in range(n): a_ = z.at[i]; px = Pq.O[z.x[i], j] if a_ == "O" or (a_ == "M" and mode == "O") else Pq.C[z.x[i], j]; o[i] = px * (1 - CS) / (Pq.O[z.e[i], j] * (1 + C)) - 1
            return o
        def legt(mode):
            if thP: return leg(thP[0], thP[1], mode)
            if k == "AI 테마 ETF":
                o = np.zeros(n)
                for i in range(n): j = np.where(okT[z.e[i] - 1] & np.isfinite(XP.O[z.e[i]]))[0]; o[i] = (XP.O[z.x[i], j] / XP.O[z.e[i], j]).mean() * (1 - CS) / (1 + C) - 1
                return o
            ln = z.x - z.e; return z.th[2][np.arange(n), ln] * (1 - CS) / (z.th[0] * (1 + C)) - 1
        legs = {c: {m: f(m) for m in ("C", "O")} for c, f in (("QQQ", lambda m: leg(Pn, iQ, m)), ("SPY", lambda m: leg(Pn, iS, m)), ("테마", legt))}
        for kn, sp in {**PER, "합": (20150101, 20261224)}.items(): w = (z.day >= sp[0]) & (z.day <= sp[1]); res[kn] = {**stat(z.r[w]), "보유": float((z.x - z.e)[w].mean()), **{c: {**versus(z.r[w], legs[c]["C"][w], z.mo[w], z.day[w]), "시가초과": float(np.nanmean(z.r[w] - legs[c]["O"][w])), "대조승률": float((legs[c]["C"][w] > 0).mean())} for c in legs}}
        # 열린 계좌 낙폭(로봇 규칙): 대조군은 같은 날 사서 같은 날 판 QQQ
        Vq = []
        for i in range(n): p_ = Pn.O[z.e[i], iQ] * (1 + C); v = Pn.C[z.e[i]:z.x[i] + 1, iQ] / p_; v = v.copy(); v[-1] = 1 + legs["QQQ"]["C"][i]; Vq.append(v)
        c1, n1 = curve(T, z.e, z.V); c2, _ = curve(T, z.e, Vq); res["낙폭"] = {kn: [dd(c1, d, sp), dd(c2, d, sp)] for kn, sp in PER.items()}; res["열린날"] = float((n1[lo:] > 0).mean()); OUT["같은시점"][k] = res; v = res["합"]; q = v["QQQ"]
        print(f"   {k:9s} {v['n']}건 평균 보유 {v['보유']:.1f}일 · {pc(v['평균'])}(중앙 {pc(v['중앙'])}) 승률 {v['승률']:.0%} 손익비 {v['손익비']:.2f} 최악 {pc(v['최악'], 0)} | QQQ {pc(q['대조'])}(승률 {q['대조승률']:.0%}) 초과 {pc(q['초과'])}[{pc(q['시가초과'])}] 이김 {q['이김']:.0%} p {q['p']:.2f} · 기간별 {pc(res['①']['QQQ']['초과'])}/{pc(res['②']['QQQ']['초과'])} | SPY {pc(v['SPY']['초과'])} | 테마 {pc(v['테마']['대조'])} 초과 {pc(v['테마']['초과'])} p {v['테마']['p']:.2f} 기간별 {pc(res['①']['테마']['초과'])}/{pc(res['②']['테마']['초과'])} | 낙폭 {' · '.join(f'{pc(x, 0)} vs QQQ {pc(y, 0)}' for x, y in res['낙폭'].values())} · 매매가 열린 날 {res['열린날']:.0%}")
    # ── 신호 묶음의 열린 계좌 낙폭(7일) ──
    OUT["신호낙폭"] = {}; own_v = lambda h: vals(ow, h, s.cb[I], csm[:, h + 1]); vs, vq = own_v(7), vals(S.q, 7); print("\n■ 신호마다 7일씩 똑같이 나눠 산 계좌의 낙폭(①/②) · QQQ 대조")
    for k, v in SG.items(): w = np.where(v & W0 & np.isfinite(vs[:, -1]) & np.isfinite(vq[:, -1]))[0]; c1, n1 = curve(T, S.e[w], vs[w]); c2, _ = curve(T, S.e[w], vq[w]); OUT["신호낙폭"][k] = {kn: [dd(c1, d, sp), dd(c2, d, sp)] for kn, sp in PER.items()}; print(f"   {k:9s}", " ".join(f"{pc(x, 0)} vs {pc(y, 0)}" for x, y in OUT["신호낙폭"][k].values()), f"· 매매가 열린 날 {(n1[lo:] > 0).mean():.0%}")
    # ── 개별주 네 몫 ──
    print("\n■ 개별주 수익 나누기: 거래 = 시장(아무 날) + 날짜 고르기 + 테마 고르기 + 종목 고르기"); OUT["네몫"] = {}
    for k, v in SG.items():
        for h in CORE:
            o = split4(S, v & W0, h, anyN); OUT["네몫"][f"{k}|{h}"] = o
            for kn, y in o.items(): assert abs(y["시장"] + y["날짜"] + y["테마"] + y["종목"] - y["거래"]) < 1e-9
            print(f"   {k:9s} {h:2d}일 " + " | ".join(f"{kn} {pc(y['거래'])} = {pc(y['시장'])} {pc(y['날짜'])} {pc(y['테마'])} {pc(y['종목'])}" for kn, y in o.items()))
    # ── 레버리지 2×2 ──
    print("\n■ 레버리지 나누기(고정 보유) — 1배 아무 날 / 1배 신호일 / 레버리지 아무 날 / 레버리지 신호일 · 신호 선정(1배) p"); OUT["레버리지"] = {}
    for t in rule:
        z = RB[f"{t} 단타"]; Pn, j = under[t]; g1, gL = grab(Pn, j, alle), grab(B.LV, B.LV.ix[t], alle)
        for h in HZ:
            a1, aL, s1, sL = hold(g1, h), hold(gL, h, L.C_LEV, L.C_LEV + L.SEC), hold(z.th, h), z.own_h(h); o = {}
            for kn, sp in PER.items(): w, wa = (z.day >= sp[0]) & (z.day <= sp[1]), pdv(alle, sp); b1, bL = np.nanmean(a1[wa]), np.nanmean(aL[wa]); o[kn] = {"n": int(w.sum()), "1배아무": float(b1), "1배신호": float(np.nanmean(s1[w])), "레버아무": float(bL), "레버신호": float(np.nanmean(sL[w]))}
            e1 = np.concatenate([s1[(z.day >= sp[0]) & (z.day <= sp[1])] - o[kn]["1배아무"] for kn, sp in PER.items()]); eL = np.concatenate([sL[(z.day >= sp[0]) & (z.day <= sp[1])] - o[kn]["레버아무"] for kn, sp in PER.items()]); mo = np.concatenate([z.mo[(z.day >= sp[0]) & (z.day <= sp[1])] for kn, sp in PER.items()]); k1, kL = np.isfinite(e1), np.isfinite(eL); o["p1"], o["pL"] = float(R.clus(e1[k1], mo[k1])[2]), float(R.clus(eL[kL], mo[kL])[2]); OUT["레버리지"][f"{t}|{h}"] = o
            if h in (2, 3, 5, 7, 10): print(f"   {t:4s} {h:2d}일 " + " | ".join(f"{kn} {o[kn]['n']}건 {pc(o[kn]['1배아무'])} {pc(o[kn]['1배신호'])} {pc(o[kn]['레버아무'])} {pc(o[kn]['레버신호'])}" for kn in PER) + f" · p {o['p1']:.3f} / 레버 p {o['pL']:.3f}")
    # ── 교차 분석 ──
    gd = pd.Series(L.levels(q0["raw"].to_numpy(float)), q0.index).reindex(d).fillna(0).to_numpy(int)[S.e - 1]; same = float((gd[W0] == S.g[W0]).mean()); print(f"\n국면은 사이트 판정(배당을 빼지 않은 값)을 쓴다 — 계좌 연구의 국면(배당 포함)과 같은 날 비율 {same:.1%} · 건수 { {L.NAME[z]: int((W0 & (gd == z)).sum()) for z in L.NAME} }"); big = (s.E["size"].to_numpy(object)[I] == "대형"); cells = {}
    for z, zn in L.NAME.items():
        for k, v in SG.items(): cells[f"{zn} · {k}"] = v & W0 & (gd == z)
        for k in ("강한매수 전체", "황금신호", "강한다중", "고적중 교차"):
            for on, m in (("주도 테마", L3), ("그 밖 테마", ~L3)): cells[f"{zn} · {k} · {on}"] = SG[k] & W0 & (gd == z) & m
    for t in sorted(set(tk)): cells[f"테마 {t}"] = W0 & (tk == t)
    for k, v in SG.items(): cells[f"대형주 · {k}"] = v & W0 & big; cells[f"그 밖 주식 · {k}"] = v & W0 & ~big
    Zq = np.stack([S.own_h(h) - hold(S.q, h) for h in CORE], 1); Zt = np.stack([S.own_h(h) - hold(S.th, h) for h in CORE], 1); fin = np.isfinite(Zq).all(1); pr = {kn: (S.day >= sp[0]) & (S.day <= sp[1]) for kn, sp in PER.items()}; um, mi = np.unique(S.mo, return_inverse=True); OUT["교차"] = {}; big6, keys = [], []
    for k, w in cells.items():
        w = w & fin; o = {"n": [int((w & pr[x]).sum()) for x in PER], "QQQ": [[float(Zq[w & pr[x], i].mean()) if (w & pr[x]).any() else None for i in range(3)] for x in PER], "테마": [float(np.nanmean(Zt[w & pr[x]])) if (w & pr[x]).any() else None for x in PER], "거래": [float(S.own_h(7)[w & pr[x]].mean()) if (w & pr[x]).any() else None for x in PER], "승률": [float((S.own_h(7)[w & pr[x]] > 0).mean()) if (w & pr[x]).any() else None for x in PER]}; o["표본"] = min(o["n"]) >= 30
        if o["표본"]: o["p"] = float(R.clus(Zq[w].mean(1), S.mo[w])[2]); six = [v for x in o["QQQ"] for v in x]; o["여섯"] = min(six) > 0; o["테마합"] = float(np.nanmean(Zt[w])); o["전진"] = bool(o["여섯"] and o["테마합"] > 0); o["나쁜쪽"] = float(min(np.mean(o["QQQ"][0]), np.mean(o["QQQ"][1]))); keys.append(k); big6.append(np.stack([np.bincount(mi[w & pr[x]], Zq[w & pr[x], i], len(um)) for x in PER for i in range(3)]))
        OUT["교차"][k] = o
    M6 = np.stack(big6); rng = np.random.default_rng(17); sg = rng.choice([-1., 1.], (500, len(um))); null = ((M6 @ sg.T) > 0).all(1).sum(0); real = [k for k in keys if OUT["교차"][k]["여섯"]]; OUT["우연"] = {"칸": len(keys), "진짜": len(real), "가짜평균": float(null.mean()), "가짜상위5%": float(np.quantile(null, .95)), "비율": float((null >= len(real)).mean())}
    print(f"\n■ 교차 {len(cells)}칸 가운데 표본이 되는 {len(keys)}칸 — 여섯 값이 모두 QQQ보다 나은 칸 {len(real)}개 · 부호를 뒤섞으면 평균 {null.mean():.1f}개(상위 5% {np.quantile(null, .95):.0f}개, 진짜 이상 {(null >= len(real)).mean():.0%})")
    for k in sorted(keys, key=lambda k: -OUT["교차"][k]["나쁜쪽"]): o = OUT["교차"][k]; print(f"   {'★' if o['전진'] else ' '} {k:26s} {o['n'][0]}/{o['n'][1]}건 QQQ 초과 {' '.join(pc(v) for v in o['QQQ'][0])} / {' '.join(pc(v) for v in o['QQQ'][1])} · 테마 초과 {pc(o['테마'][0])}/{pc(o['테마'][1])} · 7일 거래 {pc(o['거래'][0])}/{pc(o['거래'][1])} 승률 {o['승률'][0]:.0%}/{o['승률'][1]:.0%} p {o['p']:.3f}")
    print("   표본 부족", [(k, OUT["교차"][k]["n"]) for k in cells if not OUT["교차"][k]["표본"]]); fw = sorted([k for k in keys if OUT["교차"][k]["전진"]], key=lambda k: -OUT["교차"][k]["나쁜쪽"])[:3]; OUT["전진대상"] = fw; print("■ 전진 확인 대상(최대 3)", fw)
    print("\n■ 주도 테마 기준을 바꿔도 같은가(QQQ 초과 5·7·10일 평균 ①/②)", {n: [pc(S.score(ld(f) & W0)[x]["초과"]) for x in PER] for n, f in (("상위 1/4", .75), ("상위 1/3", 2 / 3), ("상위 1/2", .5))}); print("■ 로봇의 국면별 매매(원래 규칙, 건수·평균·QQQ 고정 7일 초과)", {k: {L.NAME[z]: (int((RB[k].g == z).sum()), pc(RB[k].r[RB[k].g == z].mean()), pc(np.nanmean((RB[k].own_h(7) - hold(RB[k].q, 7))[RB[k].g == z]))) for z in L.NAME if (RB[k].g == z).any()} for k in order})
    z = RB["국면 통합"]; print("■ 국면 통합의 종류별", {k: (int((z.kd == k).sum()), pc(z.r[z.kd == k].mean())) for k in set(z.kd)})
    ref = {k: S.score(v & ~W0) for k, v in SG.items()}; OUT["관심종목참고"] = ref; print("■ 참고: 관심종목(뒤늦게 고른 종목이라 부풀려짐) QQQ 초과 ①/②", {k: (o["①"]["n"], pc(o["①"]["초과"]), o["②"]["n"], pc(o["②"]["초과"])) for k, o in ref.items()})
    # ── 한국 참고 ──
    kx = s.ix["KR"]; kp = {int(x): i for i, x in enumerate(kx["d"])}; kr = (s.mk == "KR") & (s.kind == "주식") & (s.g("grade")[:, 0] == 5) & s.buy[:, 1] & s.safe(20) & ~watch; J = np.array([i for i in np.where(kr)[0] if int(s.di[i, 1]) in kp]); ke = np.array([kp[int(s.di[i, 1])] for i in J]); kd7 = s.di[J, 1]; kf = (s.g("up")[J, 0] > 0) | (s.g("cdl")[J, 0] > 0); KS = {"강한매수 전체": np.ones(len(J), bool), "황금신호": s.gold[J, 0].astype(bool), "강한다중": s.tier[J, 0] == 3, "고적중 교차": kf & (s.nh[J] >= 5) & (s.hr[J] >= .6)}; OUT["한국"] = {}; print("\n■ 참고: 한국(관심종목 밖) — KODEX 200 대비 초과 5·7·10일 ①/②")
    ck = .0007; KC = pd.DataFrame(s.C[J, 1:22]).ffill(axis=1).to_numpy()
    for k, v in KS.items():
        o = {}
        for h in CORE: x = np.where(s.last[J] >= h + 1, KC[:, h] * (1 - s.cs[J, h + 1]) / (s.O[J, 1] * (1 + s.cb[J])) - 1, np.nan); f = ke + h; y = np.where(f < len(kx["d"]), kx["c"][np.minimum(f, len(kx["d"]) - 1)] * (1 - ck) / (kx["o"][ke] * (1 + ck)) - 1, np.nan); o[h] = {kn: {**stat(x[v & (kd7 >= sp[0]) & (kd7 <= sp[1])]), "지수": versus(x[(w := v & (kd7 >= sp[0]) & (kd7 <= sp[1]))], y[w], kd7[w] // 100, kd7[w])} for kn, sp in PER.items()}
        OUT["한국"][k] = o; print(f"   {k:9s} " + " | ".join(f"{h}일 {o[h]['①']['n']}/{o[h]['②']['n']}건 {pc(o[h]['①']['지수']['초과'])}/{pc(o[h]['②']['지수']['초과'])}" for h in CORE))
    # ── 장기 계좌(앞 연구) ──
    print("\n■ 장기 계좌(따로 평가) — 연 수익 · QQQ · 더한 몫 · 스윙에 들어간 돈"); OUT["계좌"] = {}
    z3 = RT.sleeve(X, "M6", "추세", "추세유지", 3, "QQQ"); acc = {"AI 테마 ETF": (L.tot(z3[0], z3[1]), z3[2])}
    for t, w, bs in (("TQQQ", .25, B.q), ("BULZ", 1., B.cash)): z = RB[f"{t} 단타"]; tr, _ = AF.lev_trades(t, sig["S"][t], sig, qs, *rule[t]); o = L.overlay(d, bs, [{"t": pos[q["d"]], "k": t, "path": q["path"]} for q in tr if q["d"] in pos], w, 1, first=B.first); acc[f"{t} 단타"] = (o["r"], o["inv"])
    for nm, n in (("황금신호 스윙", "중립: 개별주 황금신호·20일·노는 돈 QQQ"), ("국면 통합", "통합A 요청한 전략 그대로 · 이틀 확인")): o = acct["out"][n]; r, i = np.zeros(T), np.zeros(T); at = np.array([pos[int(x)] for x in acct["d"]]); r[at], i[at] = o["r"], o["inv"]; acc[nm] = (r, i)
    for k in order[:5]: r, i = acc[k]; OUT["계좌"][k] = {kn: {"연": L.cagr(r[(w := L.cut(d, sp))]), "QQQ": L.cagr(B.qr[w]), "낙폭": L.mdd(r[w]), "QQQ낙폭": L.mdd(B.qr[w]), "투입": float(i[w].mean())} for kn, sp in PER.items()}; print(f"   {k:9s} " + " | ".join(f"{kn} 연 {pc(v['연'], 1)} QQQ {pc(v['QQQ'], 1)} 더한 몫 {pc(v['연'] - v['QQQ'], 1)} 투입 {v['투입']:.0%}" for kn, v in OUT["계좌"][k].items()))
    w15 = d >= 20150101; OUT["배수"] = {k: float(np.prod(1 + acc[k][0][w15])) for k in acc} | {"QQQ": float(np.prod(1 + B.qr[w15]))}; print("   2015년부터 이어서(세전 배수)", {k: round(v, 2) for k, v in OUT["배수"].items()})
    clean = lambda x: {str(k): clean(v) for k, v in x.items()} if isinstance(x, dict) else [clean(v) for v in x] if isinstance(x, (list, tuple)) else (round(float(x), 6) if np.isfinite(x) else None) if isinstance(x, (float, np.floating)) else x.item() if hasattr(x, "item") else x
    print(f"\n끝 {time.time() - t0:.0f}초"); print("@@F@@" + base64.b64encode(gzip.compress(json.dumps(clean(OUT), ensure_ascii=False).encode(), 9)).decode() + "@@")


def thP_keys(o): return ("AI 테마 ETF", "TQQQ 단타", "BULZ 단타", "SOXL 단타", "NAIL 단타")      # 배당을 넣은 쪽(ETF·레버리지)


if __name__ == "__main__": main()
