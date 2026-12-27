#!/usr/bin/env python3
"""자산운용 로봇 재설계 연구 ⑧ 국면별 부품 → 통합 계좌 · 신호 레버리지 · 두 계좌(읽기 전용).

기준: docs/2026-12-28-asset-robot-prereg.md §3·§6·§7·§8. 부품은 ①에서만 고르고 ②는 확인만 한다. F1·F2는 여기서 열지 않는다.
사용: python tools/ar-acct.py --rot DIR(sig.pkl·env2.pkl·rot.json·lev-pick.json) --stk DIR(ev.pkl·env.json·long.pkl) --out DIR · --selftest
"""
import argparse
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


RT = mod("arr", "ar-rot.py"); L = RT.L; R = L.R; SP = RT.SP
END = L.HOLD


def etf_path(P, j, t, end, cb, cs):
    """t일 종가 판단 → t+1 시가 매수, 매수일부터 end째 날 종가 매도. 산 돈 1원 기준 하루별 [들어온 돈, 평가액]."""
    if t + end >= len(P.d): return None
    c = P.O[t + 1, j] * (1 + cb); v = P.C[t + 1:t + 1 + end, j] / c; o = [[0., float(x)] for x in v]; o[-1] = [float(v[-1] * (1 - cs)), 0.]; return o


def path_of(got): return [[float(a), float(b)] for a, b in got]


def onsets(m, gap=1):
    """켜진 첫날만(연속으로 켜진 날은 한 번)."""
    m = np.asarray(m, bool); return m & ~np.r_[False, m[:-1]]


def etf_trades(P, names, sig, hold, c, tag, order=None):
    o = []
    for j, t0 in enumerate(names):
        k = P.ix[t0]; last = -1; e = END[hold]
        for t in np.where(sig[:, j])[0]:
            if t < last: continue
            p = etf_path(P, k, t, e, c, c + L.SEC)
            if p: o.append({"t": int(t + 1), "k": t0, "path": p, "tag": tag, "o": 0. if order is None else -float(np.nan_to_num(order[t, j]))}); last = t + e
    return o


def stock_trades(s, w, hold, pos, tag):
    """앞 연구 매매표(ev.pkl)의 사건 → 계좌용 매매. 비용은 그 연구의 종목별 값."""
    e = END[hold]; o = []
    for i in np.where(w & s.buy[:, 1])[0]:
        n = min(e, int(s.last[i])); t = pos.get(int(s.di[i, 1]))
        if n < e or t is None: continue
        c = s.O[i, 1] * (1 + s.cb[i]); v = s.C[i, 1:n + 1] / c; p = [[0., float(x)] for x in v]; p[-1] = [float(v[-1] * (1 - s.cs[i, n])), 0.]
        o.append({"t": t, "k": s.t[i], "path": p, "tag": tag, "o": (-3 * int(s.gold[i, 0]) - int(s.tier[i, 0]), -float(s.hr[i]), s.hash[i])})
    return o


def segments(X, W):
    """순환매 계좌의 종목별 보유 구간 수익(비용 포함) — 손익비용."""
    P, cur, out = X["P"], {}, []
    for t in sorted(W):
        if t + 1 >= len(P.d) or t < X["t0"]: continue
        w = W[t]
        for j in list(cur):
            if w[j] <= 0: out.append((P.d[t + 1], P.O[t + 1, j] * (1 - L.C_ETF) / cur.pop(j) - 1))
        for j in np.where(w > 0)[0]: cur.setdefault(int(j), P.O[t + 1, j] * (1 + L.C_ETF))
    return out


class Lab:
    def __init__(s, X, sig, stk=None):
        s.X, s.d, s.sig = X, X["cal"], sig; T = len(s.d); s.g = X["g"]; M = X["M"]; s.first = X["P"].first; s.q = (M.on[:, 0], M.id[:, 0]); s.cash = (X["cash"], np.zeros(T)); s.qr = L.tot(*s.q); s.pos = {int(x): i for i, x in enumerate(s.d)}; s.t0 = X["t0"]
        F = {t: sig["S"][t] for t in ("TQQQ", "QLD", "SOXL", "NAIL", "BULZ")}; s.LV = L.Panel({**F, "QQQ": pd.DataFrame({"Open": M.O[:, 0], "High": M.H[:, 0], "Low": M.L[:, 0], "Close": M.C[:, 0], "Volume": 1.}, index=s.d)}, s.d); s.qld = s.LV.one("QLD")
        z = np.array([(sig["qt"].get(int(x)) or (0, 0))[:2] for x in s.d]); vx = sig["vxn"].reindex(s.d).ffill().to_numpy(float); c = M.C[:, 0]; st = np.zeros(T, int)
        for i in range(1, T): st[i] = st[i - 1] + 1 if c[i] < c[i - 1] else 0
        s.nq = {"강한 우위": z[:, 0] == 2, "나스닥 강한다중": z[:, 1] > 0, "VXN 꺾임": (vx >= 28) & (vx < np.r_[np.nan, vx[:-1]]), "3일 연속 하락": st >= 3}; s.br = sig["breadth"].reindex(s.d).to_numpy(float); s.stk = stk

    def base(s, parts, confirm=1):
        """parts = {국면: (밤, 낮, 이름)}; 없는 국면은 QQQ. 자료 부족(0)은 바로 앞 자산 유지."""
        p = {z: parts.get(z, (*s.q, "QQQ")) for z in (4, 3, 2, 1)}; on, dy, sw, use = L.splice(s.g, p, L.C_ETF, confirm); return (on, dy), sw

    def acct(s, base, trades=(), w=.2, maxpos=5, allow=None, move=0., **k):
        """2014-06부터 돌리고 기간별로 자른다. allow = 이 국면에 판단한 매매만."""
        tr = [x for x in trades if x["t"] > s.t0 and (allow is None or s.g[x["t"] - 1] in allow)]; a = s.t0; b = (base[0][a:], base[1][a:]); o = L.overlay(s.d[a:], b, [{**x, "t": x["t"] - a} for x in tr], w, maxpos, move=move, first=s.first[a:], **k); o["r"] = np.r_[np.zeros(a), o["r"]]; o["inv"] = np.r_[np.zeros(a), o["inv"]]; o["log"] = [{**x, "d": int(s.d[a + x["t"]]), "e": int(s.d[a + x["x"]])} for x in o["log"]]; return o

    def card(s, r, log=None, seg=None, sw=0., inv=None):
        """일곱 가지 평가 + 목적별 기준 + 엄격한 합격선."""
        o = {}; X = []; Mo = []
        for k, sp in SP.items():
            w = L.cut(s.d, sp); q, z = s.qr[w], s.cash[0][w]; a, b = L.stat(r[w], z), L.stat(q, z); n, m, p = L.excess(s.d[w], r[w], q); x = np.log1p(r[w]) - np.log1p(q); u, i = np.unique(s.d[w] // 100, return_inverse=True); X.append(np.bincount(i, x)); Mo.append(u); f = s.first[w].copy(); f[0] = False; sm = L.same_dd(q, z, a["낙폭"]); lg = [x["g"] / x["a"] - 1 for x in (log or []) if sp[0] <= x["d"] <= sp[1]] + [v for t, v in (seg or []) if sp[0] <= t <= sp[1]]; yr = w.sum() / 252
            D, Q = L.dca(s.d[w], r[w], f), L.dca(s.d[w], q, f); lg = np.array(lg, float); o[k] = {**a, "QQQ": b, "초과": a["연"] - b["연"], "월초과": m, "p": p, "같은낙폭": sm[0], "적립": D[1], "적립QQQ": Q[1], "넣은돈": D[0], "거래": len(lg), "한달매매": len(lg) / yr / 12 + sw / 12, "거래당": float(lg.mean()) if len(lg) else np.nan, "승률": float((lg > 0).mean()) if len(lg) else np.nan, "손익비": R.pf(lg) if len(lg) else np.nan, "투입": float(inv[w].mean()) if inv is not None else np.nan}
        pp = R.clus(np.concatenate(X), np.concatenate(Mo)); o["합p"] = pp[2]; A = [o[k] for k in SP]; dd = lambda x: x["낙폭"]
        o["목적"] = {"고수익형": all(x["연"] > x["QQQ"]["연"] and dd(x) >= dd(x["QQQ"]) - .10 and x["연/낙폭"] >= x["QQQ"]["연/낙폭"] for x in A), "낙폭 방어형": all(dd(x) >= .7 * dd(x["QQQ"]) and x["연"] >= x["같은낙폭"] for x in A), "적립형": all(x["적립"] >= x["적립QQQ"] and dd(x) >= dd(x["QQQ"]) - .02 and x["한달매매"] <= 4 for x in A), "스윙형": all(x["거래"] >= 15 and x["거래당"] > 0 and x["손익비"] >= 1.2 for x in A)}
        o["엄격"] = bool(A[0]["월초과"] > 0 and A[0]["p"] < .05 and A[1]["월초과"] > 0 and pp[1] > 0 and pp[2] < .01); return o


def show(n, o):
    b = [k for k, v in o["목적"].items() if v]; print(f"  {n}"); [print(f"     {k} 연 {L.pct(x['연'])}(QQQ {L.pct(x['QQQ']['연'])}) 낙폭 {L.pct(x['낙폭'])}({L.pct(x['QQQ']['낙폭'])}) 연/낙폭 {x['연/낙폭']:.2f}({x['QQQ']['연/낙폭']:.2f}) 샤프 {x['샤프']:.2f}({x['QQQ']['샤프']:.2f}) 월초과 {L.pct(x['월초과'], 2)} p {x['p']:.2f} · 적립 {x['적립'] / x['적립QQQ']:.2f}배 · 매매 월 {x['한달매매']:.1f} · {x['거래']}건 거래당 {L.pct(x['거래당'], 2)} 승률 {x['승률'] if x['거래'] else 0:.0%} 손익비 {x['손익비']:.2f} · 투입 {x['투입']:.0%}") for k, x in ((k, o[k]) for k in SP)]; print(f"     → 목적 충족 {b or '없음'} · 합쳐 p {o['합p']:.3f} · 엄격한 합격선 {'통과' if o['엄격'] else '미달'}")


def ts(o, k="①"): m, p = o[k]["월초과"], o[k]["p"]; return 0. if not np.isfinite(m) else float(np.sign(m) * -np.log10(max(p, 1e-12)))


def caution(X, br):
    """주의장 부품 — ETF마다 켜진 근거 수(0~4)."""
    P = X["P"]; C, b = P.C, X["b"]; T, N = C.shape; hi120 = RT.roll(C, 120, "max"); r20 = np.vstack([np.full((20, N), np.nan), C[20:] / C[:-20] - 1]); m20 = RT.roll(C, 20, "min"); m232 = np.vstack([np.full((20, N), np.nan), RT.roll(C, 232, "min")[:-20]]); m252 = RT.roll(C, 252, "min"); PF = sys.modules.get("pattern_flags") or __import__("pattern_flags"); up, bb = np.zeros((T, N), bool), np.zeros((T, N), bool)
    with np.errstate(invalid="ignore"): sell = (C <= .8 * hi120) & (m20 > m232) & (C >= 1.05 * m252) & (C > b["ma50"]) & (r20 > 0)
    for j in range(N):
        k = np.isfinite(C[:, j]); f = PF.flag_series(P.O[k, j], P.H[k, j], P.L[k, j], C[k, j], P.V[k, j], ""); up[k, j] = np.asarray(f["U_PULL"], bool); z = np.logical_or.reduce([np.asarray(v, bool) for n, v in f.items() if n.startswith("B_")]); bb[k, j] = pd.Series(z.astype(float)).rolling(3, min_periods=1).max().to_numpy() > 0
    up = RT.roll(up.astype(float), 3, "max", 1) > 0; d5 = br - np.r_[np.full(5, np.nan), br[:-5]]; lo = pd.Series(br).rolling(10, min_periods=5).min().to_numpy()
    with np.errstate(invalid="ignore"): wide = (lo < 40) & (d5 >= 10)
    n = sell.astype(int) + up + wide[:, None] + bb; ok = b["ok"]; return np.where(ok, n, 0), {"악재 선반영": sell & ok, "눌림목": up & ok, "시장 폭": np.repeat(wide[:, None], N, 1) & ok, "저점 반등": bb & ok}


def selftest():
    T = 12; z = np.zeros(T); d = np.arange(20200101, 20200113); o = L.overlay(d, (z, z), [{"t": 2, "k": "A", "path": [[0, 1.1], [1.2, 0]]}, {"t": 2, "k": "B", "path": [[0, .9], [0, .8], [.8, 0]]}], .2, 5, fund=0.); v = 10000 + 2000 * .2 - 2000 * .2; assert abs(o["eq"][-1] - v) < 1e-6 and abs(o["eq"][2] - 10000) < 1e-6 and abs(o["eq"][3] - (10000 + 400 - 400)) < 1e-6 and len(o["log"]) == 2
    f = np.zeros(T, bool); f[6] = True; o = L.overlay(d, (z, z), [{"t": 2, "k": "A", "path": [[0, 1.1], [1.2, 0]]}], .2, 5, fund=0., move=.5, first=f); assert abs(o["moved"][6] - 200) < 1e-9 and abs(o["eq"][-1] - 10200) < 1e-6 and abs(np.prod(1 + o["r"]) - 1.04) < 1e-9        # 실현이익 400의 절반이 옮겨지고, 수익률은 옮긴 돈까지 센다
    o = L.overlay(d, (z + .01, z), [], .2, 5, monthly=100., first=f); assert abs(np.prod(1 + o["r"]) - 1.01 ** T) < 2e-3
    print("[시험 2·3] 통합 계좌 장부·이익 이전 손계산 통과")


def main():
    ap = argparse.ArgumentParser(); ap.add_argument("--rot"); ap.add_argument("--stk"); ap.add_argument("--out", default="/tmp/aracct"); ap.add_argument("--selftest", action="store_true"); a = ap.parse_args(); selftest()
    if a.selftest: return
    t0 = time.time(); os.makedirs(a.out, exist_ok=True); X = RT.load(a.rot, a.rot); sig = pickle.load(open(os.path.join(a.rot, "sig.pkl"), "rb"))["sig"]; rot = json.load(open(os.path.join(a.rot, "rot.json")))["pick"]; lev = json.load(open(os.path.join(a.rot, "lev-pick.json"))); s = None
    if a.stk: PF = mod("pfl", "pf-lib.py"); T = pickle.load(open(os.path.join(a.stk, "ev.pkl"), "rb")); s = PF.Data(T, json.load(open(os.path.join(a.stk, "env.json"))))
    B = Lab(X, sig, s); OUT = {}; print(f"준비 {time.time() - t0:.0f}초")

    def add(n, base, trades=(), sw=0., seg=None, invb=None, **k):
        o = B.acct(base, trades, **k); c = B.card(o["r"], o["log"], seg, sw, o["inv"] + (invb if invb is not None else 0)); OUT[n] = {"card": c, "r": o["r"], "log": o["log"], "miss": o["miss"], "inv": o["inv"]}; return c
    yrs = (len(B.d) - B.t0) / 252; qq = add("QQQ", B.q); print("[점검] QQQ 자신과의 차이", round(qq["①"]["초과"], 12), round(qq["②"]["초과"], 12))
    # ── 종목 신호 묶음 ──
    st = {}
    if s is not None:
        us = (s.mk == "US") & (s.kind == "주식") & (s.g("grade")[:, 0] == 5); new = ~s.E["watch"].to_numpy(bool); form = (s.g("up")[:, 0] > 0) | (s.g("cdl")[:, 0] > 0); hi = (s.nh >= 5) & (s.hr >= .6); D = {"황금신호": s.gold[:, 0], "강한다중": s.tier[:, 0] == 3, "고적중 교차": form & hi, "고적중 반등": form & hi & (s.path == "반등")}; D["셋 중 하나"] = D["황금신호"] | D["강한다중"] | D["고적중 교차"]
        for n, w in D.items():
            for h, z in (("7일", 7), ("20일", 20)): st[(n, h)] = stock_trades(s, us & new & w & s.safe(z), h, B.pos, n)
        print("종목 신호(관심종목 밖) 건수", {f"{n}·{h}": len(v) for (n, h), v in st.items()})
    # ── 국면별 부품 ──
    C = {4: {}, 3: {}, 2: {}, 1: {}}; one = lambda z, on, dy, nm: B.base({z: (on, dy, nm)})
    C[4]["QLD(2배)"] = lambda: (*one(4, *B.qld, "QLD"), (), {})
    for kind in ("강세|순위", "강세|확인"):
        for r_, (_, c) in enumerate(rot[kind][:2]): C[4][f"테마 로봇 {RT.MODEL[c[0]]}·{RT.ENTRY[c[1]]}·{c[2]}·{c[3]}종목·{c[4]}"] = lambda c=c: (*one(4, *RT.sleeve(X, *c)[:2], "테마"), (), {"seg": segments(X, RT.plan(X, *c[:4])), "in_bull": True})
    for z in (3, 2, 1): C[z]["현금"] = lambda z=z: (*one(z, *B.cash, "현금"), (), {})
    for idle in ("QQQ", "현금"):
        bz = lambda z, idle=idle: B.base({} if idle == "QQQ" else {z: (*B.cash, "현금")})
        for (n, h), tr in st.items():
            if n != "고적중 반등": C[3][f"개별주 {n}·{h}·노는 돈 {idle}"] = lambda tr=tr, bz=bz: (*bz(3), tr, {"w": .2, "maxpos": 5, "allow": (3,)})
            if n in ("고적중 반등", "강한다중"): C[1][f"개별주 {n}·{h}·50%까지·노는 돈 {idle}"] = lambda tr=tr, bz=bz: (*bz(1), tr, {"w": .1, "maxpos": 5, "allow": (1,)})
        cn, ev = (caution(X, B.br) if "cn" not in C else C["cn"]); C["cn"] = (cn, ev)
        for m in (2, 3):
            for h in ("10일", "20일"): C[2][f"ETF 근거 {m}개↑·{h}·노는 돈 {idle}"] = lambda m=m, h=h, bz=bz: (*bz(2), etf_trades(X["P"], X["names"], onsets2(cn >= m), h, L.C_ETF, "ETF", cn + np.nan_to_num(X["b"]["rs60"])), {"w": .2, "maxpos": 5, "allow": (2,)})
        for n, m in B.nq.items():
            for t in ("QQQ", "QLD", "TQQQ"):
                if t == "QQQ" and idle == "QQQ": continue
                for h in ("5일", "10일", "20일"): C[1][f"{n}→{t}·{h}·50%·노는 돈 {idle}"] = lambda m=m, t=t, h=h, bz=bz: (*bz(1), etf_trades(B.LV, [t], onsets(m & (B.g == 1))[:, None], h, L.C_ETF if t == "QQQ" else L.C_LEV, n), {"w": .5, "maxpos": 1, "allow": (1,)})
    print("주의장 근거가 켜진 비율", {k: round(float(v[B.t0:].mean()), 3) for k, v in C["cn"][1].items()}, "· 2개 이상", round(float((cn[B.t0:] >= 2).mean()), 3)); C.pop("cn"); best = {}
    for z in (4, 3, 2, 1):
        rows = []
        for n, f in C[z].items():
            b, sw, tr, k = f(); seg = k.pop("seg", None); k.pop("in_bull", None); c = add(f"{L.NAME[z]}: {n}", b, tr, sw / yrs, seg, **k); rows.append((ts(c), n, c))
        rows.sort(key=lambda x: -x[0]); best[z] = rows; print(f"\n■ {L.NAME[z]}장 부품 {len(rows)}개(그 국면에만 쓰고 나머지는 QQQ) — QQQ 대비 연 초과 ①/② · 낙폭 차이 ①/②")
        for t, n, c in (rows if z == 4 else rows[:9] + rows[-2:]): print(f"   {n:42s} {L.pct(c['①']['초과'])}/{L.pct(c['②']['초과'])} (p {c['①']['p']:.2f}/{c['②']['p']:.2f}) · 낙폭 {L.pct(c['①']['낙폭'] - c['①']['QQQ']['낙폭'])}/{L.pct(c['②']['낙폭'] - c['②']['QQQ']['낙폭'])} · 거래 {c['①']['거래']}/{c['②']['거래']}")
        print("   ①에서 QQQ보다 나은 부품", sum(c["①"]["초과"] > 0 for _, _, c in rows), "· 둘 다", sum(c["①"]["초과"] > 0 and c["②"]["초과"] > 0 for _, _, c in rows), "/", len(rows))
    # ── 통합 계좌 ──
    def union(pick, confirm=1):
        parts, tr = {}, []; seg = []
        for z, n in pick.items():
            if n is None: continue
            _, _, x, k = C[z][n](); idle = "현금" if n == "현금" or "노는 돈 현금" in n and "테마" not in n else None
            if n == "QLD(2배)": parts[4] = (*B.qld, "QLD")
            elif "테마 로봇" in n: c = next(c for kd in ("강세|순위", "강세|확인") for _, c in rot[kd][:2] if f"{RT.MODEL[c[0]]}·{RT.ENTRY[c[1]]}·{c[2]}·{c[3]}종목·{c[4]}" in n); parts[4] = (*RT.sleeve(X, *c)[:2], "테마"); seg = k["seg"]
            elif idle: parts[z] = (*B.cash, "현금")
            tr += [{**q, "w": k["w"] / .2} for q in x if B.g[q["t"] - 1] in k["allow"]] if x else []
        b, sw = B.base(parts, confirm); return b, tr, sw / yrs, seg
    spec = {4: next(n for _, n, _ in best[4] if "테마 로봇" in n), 3: next((n for _, n, _ in best[3] if "개별주" in n), None), 2: next(n for _, n, _ in best[2] if "ETF" in n), 1: next(n for _, n, _ in best[1] if n != "현금")}; good = {z: (best[z][0][1] if best[z][0][0] > 0 else None) for z in best}; safe = {4: spec[4], 3: None, 2: "현금", 1: "현금"}
    print("\n■ 통합 계좌"); 
    for nm, pk in (("통합A 요청한 전략 그대로", spec), ("통합B ①에서 QQQ보다 나은 부품만", good), ("통합C 강세 테마·중립 QQQ·주의·약세 현금", safe), ("통합D 강세·중립 QQQ·주의·약세 현금", {2: "현금", 1: "현금"}), ("통합E 약세만 현금", {1: "현금"})):
        for cf in (1, 2): b, tr, sw, seg = union(pk, cf); add(f"{nm}{' · 이틀 확인' if cf == 2 else ''}", b, tr, sw, seg, w=.2, maxpos=6); show(f"{nm}{' · 이틀 확인' if cf == 2 else ''}  " + (" / ".join(f"{L.NAME[z]}={n or 'QQQ'}" for z, n in pk.items()) if cf == 1 else ""), OUT[f"{nm}{' · 이틀 확인' if cf == 2 else ''}"]["card"])
    # ── 신호 레버리지: 평소 QQQ, 신호 뒤에만 일부를 레버리지로 ──
    G = {}
    for n, m in B.nq.items():
        for t in ("QLD", "TQQQ", "SOXL"):
            for h in ("5일", "10일", "20일"):
                tr = etf_trades(B.LV, [t], onsets(m)[:, None], h, L.C_LEV, n)
                for w in (.25, .5): G[(n, t, h, w)] = add(f"신호 레버리지 {n}→{t}·{h}·{w:.0%}", B.q, tr, w=w, maxpos=1)
    H3 = ["5일", "10일", "20일"]; sc = {k: np.mean([ts(G[(k[0], k[1], H3[j], k[3])]) for j in range(3) if abs(j - H3.index(k[2])) <= 1]) for k in G}; top = sorted(G, key=lambda k: -sc[k]); print("\n■ 신호 레버리지(평소 QQQ) — ① 상위 6개와 ② 결과"); [show(f"{k[0]}→{k[1]}·{k[2]}·{k[3]:.0%}", G[k]) for k in top[:6]]; print("   ①에서 나은 것", sum(c["①"]["초과"] > 0 for c in G.values()), "· 둘 다", sum(c["①"]["초과"] > 0 and c["②"]["초과"] > 0 for c in G.values()), "/", len(G))
    LV = mod("arv", "ar-lev.py"); qs = pd.Series(LV.streak(X["M"].C[:, 0]), B.d); LT = {}; print("\n■ SOXL·NAIL·BULZ 각자 고른 규칙을 계좌에 넣으면")
    for t in LV.MAIN + ["TQQQ"]:
        for nm in ("짧게(당일~7일)", "길게(10·20일)"):
            p = lev.get(f"{t}|{nm}")
            if not p: continue
            g = sig["S"][t]; P = LV.prep(g); e = LV.entries(t, g, sig["qt"], qs)[p["진입"]]; i = np.where(e & (np.arange(len(e)) >= 260))[0]; Dl = L.Deals(P, i); h, tp, sl = p["칸"]; r, day, why, _, pt = Dl.run(h, tp, sl, path=True); k = L.chain(i, day) & np.isfinite(r); d1 = P["d"][np.minimum(i + 1, len(P["d"]) - 1)]; tr = [{"t": B.pos[int(d1[j])], "k": t, "path": path_of(pt[j, 1:day[j] + 1]), "tag": LV.ENT[p["진입"]], "why": int(why[j])} for j in np.where(k)[0] if int(d1[j]) in B.pos]; LT[(t, nm)] = tr
            for w, bs, bn in ((.25, B.q, "QQQ"), (.5, B.q, "QQQ"), (1., B.cash, "현금")): add(f"{t} {nm} {LV.ENT[p['진입']]}·{h}·익절 {tp}·손절 {sl} · {w:.0%} · 노는 돈 {bn}", bs, tr, w=w, maxpos=1); show(f"{t} {LV.ENT[p['진입']]}·{h}·익절 {tp}·손절 {sl} · {w:.0%} · 노는 돈 {bn}", OUT[f"{t} {nm} {LV.ENT[p['진입']]}·{h}·익절 {tp}·손절 {sl} · {w:.0%} · 노는 돈 {bn}"]["card"])
    # ── 두 계좌: 적립 70% + 스윙 30% ──
    core = {"QQQ": B.qr}
    if a.stk and os.path.exists(os.path.join(a.stk, "long.pkl")):
        DC = mod("pfd", "pf-dca.py"); LG = pickle.load(open(os.path.join(a.stk, "long.pkl"), "rb")); cal = mod("ars", "ar-sig.py").stamp(B.d); PX, cap, *_ = DC.quality(LG, T, cal); W = {}; N = sorted(t for t in LG["stocks"] if len(LG["stocks"][t]["df"]) >= 300 and LG["stocks"][t].get("sh")); N = [t for t in N if t in PX.names] if hasattr(PX, "names") else N; SPN = L.Panel({t: L.frame(LG["stocks"][t]) for t in N}, B.d)
        for t in np.where(B.first)[0]:
            if t < B.t0: continue
            j = DC.top(cap, np.isfinite(cap) & np.isfinite(SPN.C), t); w = np.zeros(cap.shape[1]); w[j] = 1 / max(1, len(j)); W[t - 1] = w
        on, dy, _, n10 = L.baskets(SPN, [W], [(B.cash[0], B.cash[1], False)], L.C_BIG, B.t0); core["시총 상위 10"] = L.tot(on[0], dy[0]); add("시총 상위 10 보유", (on[0], dy[0])); show("시총 상위 10 보유(달마다 다시 맞춤)", OUT["시총 상위 10 보유"]["card"]); print("     담은 종목(마지막 달)", [N[i] for i in np.where(w > 0)[0]])
    print("\n■ 두 계좌(적립 70% + 스윙 30%, 매달 300달러는 적립 쪽) — 마지막 자산 ÷ QQQ만 적립한 자산 ①/②"); two = {}
    sws = {f"개별주 {n}·{h}": (tr, .2, 5) for (n, h), tr in st.items() if n != "고적중 반등"}; sws["신호 레버리지 " + "·".join(map(str, top[0][:3]))] = (etf_trades(B.LV, [top[0][1]], onsets(B.nq[top[0][0]])[:, None], top[0][2], L.C_LEV, "lev"), 1., 1)
    for cn_, cr in core.items():
        for n, (tr, w, mp) in sws.items():
            for idle in ("현금", "QQQ"):
                row = []
                for mv in (0., .25, .5, 1.):
                    o = B.acct(B.cash if idle == "현금" else B.q, tr, w=w, maxpos=mp, move=mv); z = []
                    for k, sp in SP.items(): z.append(two_final(B, cr, tr, w, mp, idle, mv, sp))
                    row.append(z); two[f"{cn_}|{n}|{idle}|{mv}"] = z
                print(f"   {cn_:9s} + {n:22s} 노는 돈 {idle:3s} · 이전 0/25/50/100%: " + " ".join(f"{a_[0][0] / a_[0][1]:.3f}/{a_[1][0] / a_[1][1]:.3f}" for a_ in row))
    # ── 종목군별 위험 관리표 ──
    if s is not None:
        print("\n■ 종목군별 보유 × 손절(강한매수 이상, 거래당 순수익 · 본 종목 2016~2021에서 고르고 나머지로 확인)"); gr = {"일반 ETF": s.kind == "ETF", "대형 우량주(미국)": (s.mk == "US") & (s.E["size"].to_numpy() == "대형"), "레버리지": s.kind == "레버리지", "국장 소형주": (s.mk == "KR") & (s.kind == "주식") & (s.E["size"].to_numpy() == "소형")}; tb = {(h, sl): PF.trade(s, h, sl=sl) for h in (2, 4, 6, 8, 11, 16, 21) for sl in (None, .03, .05, .08, .12)}
        for n, w in gr.items():
            f = lambda c, k: tb[c][w & s.part[k] & np.isfinite(tb[c])]; sc = {c: LV.tsc(f(c, "①")) for c in tb}; c = max((c for c in tb if np.isfinite(sc[c])), key=lambda c: sc[c]); print(f"   {n}: 고른 것 {c[0] - 1}일 · 손절 {'없음' if c[1] is None else f'−{c[1]:.0%}'} | " + " ".join(f"{k} {len(f(c, k))}건 {L.pct(f(c, k).mean(), 2)} 승률 {(f(c, k) > 0).mean():.0%}" for k in s.part)); print("      보유(손절 없음) " + " ".join(f"{h - 1}일:" + "/".join(L.pct(f((h, None), k).mean()) for k in s.part) for h in (2, 4, 6, 8, 11, 16, 21))); print("      손절(고른 보유) " + " ".join(f"{'없음' if q is None else f'{q:.0%}'}:" + "/".join(L.pct(f((c[0], q), k).mean()) for k in s.part) for q in (None, .03, .05, .08, .12)))
    # ── 도구 시험 ──
    rng = np.random.default_rng(11); m0 = onsets(B.nq["강한 우위"]); hit = 0
    for _ in range(200):
        m = np.zeros(len(B.d), bool); m[rng.choice(np.arange(B.t0, len(B.d) - 25), int(m0[B.t0:].sum()), replace=False)] = True; c = B.card(B.acct(B.q, etf_trades(B.LV, ["TQQQ"], m[:, None], "10일", L.C_LEV, "r"), w=.5, maxpos=1)["r"]); hit += c["엄격"]
    print(f"\n[시험 5] 아무 날에나 레버리지로 바꾸는 로봇 200개 중 엄격한 합격선 통과 {hit}개({hit / 200:.1%})")
    print("\n■ 모든 계좌", len(OUT), "개 가운데 엄격한 합격선 통과", [n for n, o in OUT.items() if o["card"]["엄격"]])
    for p in ("고수익형", "낙폭 방어형", "적립형", "스윙형"):
        Z = [(min(ts(o["card"], k) for k in SP), n) for n, o in OUT.items() if o["card"]["목적"][p] and n != "QQQ"]; Z.sort(reverse=True); print(f"  {p} 기준을 두 기간 모두 만족: {len(Z)}개 " + " | ".join(f"{n}" for _, n in Z[:8]))
    pickle.dump({"out": {n: {"card": o["card"], "r": o["r"][B.t0:].astype(np.float32), "log": o["log"], "inv": o["inv"][B.t0:].astype(np.float32)} for n, o in OUT.items()}, "d": B.d[B.t0:], "g": B.g[B.t0:], "q": B.qr[B.t0:], "two": two, "spec": spec, "good": good, "top": top[:10]}, open(os.path.join(a.out, "acct.pkl"), "wb"), protocol=4); print(f"{time.time() - t0:.0f}초")


def onsets2(m): return m & ~np.vstack([np.zeros((1, m.shape[1]), bool), m[:-1]])


def two_final(B, cr, tr, w, mp, idle, mv, sp):
    """기간 안에서 적립 7,000 + 스윙 3,000달러로 시작 → (두 계좌 합, QQQ만 적립한 자산)."""
    k = np.where(L.cut(B.d, sp))[0]; a, b = k[0], k[-1] + 1; bs = B.cash if idle == "현금" else B.q; o = L.overlay(B.d[a:b], (bs[0][a:b], bs[1][a:b]), [{**x, "t": x["t"] - a} for x in tr if a <= x["t"] < b], w, mp, start=3000., move=mv, first=B.first[a:b]); V = 7000 * (1 - L.C_ETF); Q = 10000 * (1 - L.C_ETF)
    for t in range(a, b): m = 300. if B.first[t] and t > a else 0.; V = (V + (m + o["moved"][t - a]) * (1 - L.C_ETF)) * (1 + cr[t]); Q = (Q + m * (1 - L.C_ETF)) * (1 + B.qr[t])
    return float(V + o["eq"][-1]), float(Q)


if __name__ == "__main__": main()
