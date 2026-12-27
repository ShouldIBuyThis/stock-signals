#!/usr/bin/env python3
"""세부 시장 국면 10가지 × 로봇 15종 — docs/2026-12-28-subregime-robot-prereg.md의 정의·합격선을 그대로 계산한다(연구용 · 읽기 전용).
사용: python tools/sr-sub.py --rot DIR --stk DIR   (자료: ar-* 연구의 CI 산출물)"""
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


def mod(n, f): sp = importlib.util.spec_from_file_location(n, os.path.join(ROOT, "tools", f)); m = importlib.util.module_from_spec(sp); sys.modules[n] = m; sp.loader.exec_module(m); return m


A = mod("ara", "ar-acct.py"); RT, L, R, SP = A.RT, A.L, A.R, A.SP; LV = mod("arv", "ar-lev.py"); AF = mod("arf", "ar-final.py")
SUB = {1: "급락 후 반등", 2: "강세 초입", 3: "과열", 4: "순환매", 5: "상승 지속", 6: "횡보", 7: "회복기", 8: "일시 조정", 9: "하락 전환", 10: "약세 진행"}
PARENT = {1: (1, 2, 3), 2: (4,), 3: (4,), 4: (4,), 5: (4,), 6: (2, 3), 7: (3,), 8: (2,), 9: (1,), 10: (1,)}
BASE = dict(drop=-.05, start=20, rsi=70, flat=.08, turn=20)
NEAR = {1: [dict(drop=-.04), dict(drop=-.07)], 2: [dict(start=10), dict(start=40)], 3: [dict(rsi=65), dict(rsi=75)], 4: [], 5: [dict(start=10), dict(start=40), dict(rsi=65), dict(rsi=75)], 6: [dict(flat=.06), dict(flat=.10)], 7: [dict(flat=.06), dict(flat=.10)], 8: [dict(flat=.06), dict(flat=.10)], 9: [dict(turn=10), dict(turn=40)], 10: [dict(turn=10), dict(turn=40)]}


def sub(c, TC, drop, start, rsi, flat, turn):
    """날마다 세부 국면 번호(0 = 자료 부족). c = QQQ 종가, TC = 테마 ETF 종가 행렬. 그날 종가까지만 쓴다."""
    T = len(c); g = L.levels(c); S = pd.Series(c); r5 = S.pct_change(5).to_numpy(); ma5 = S.rolling(5).mean().to_numpy(); lo10 = S.rolling(10).min().to_numpy(); d10 = pd.Series(r5).rolling(10, min_periods=1).min().to_numpy(); q = L.rsi(c); rg = (S.rolling(40).max() / S.rolling(40).min() - 1).to_numpy(); r20 = pd.DataFrame(TC).pct_change(20, fill_method=None).to_numpy(); o = np.zeros(T, int); weak = -10 ** 6; gap = 0; run = 0; strong = None
    for t in range(T):
        # 약세가 이어진 날수(5거래일 이하로 끊긴 것은 이어진 것으로)
        if g[t] == 1: run = run + 1 + (gap if 0 < gap <= 5 and run else 0) if gap <= 5 else 1; gap = 0; weak = t; strong = None
        else: gap += 1
        if g[t] == 4 and strong is None and weak > 0: strong = t
        if g[t] == 0: continue
        if g[t] != 4 and np.isfinite(d10[t]) and d10[t] <= drop and c[t] >= lo10[t] * 1.03 and c[t] > ma5[t]: o[t] = 1
        elif g[t] == 4:
            a, b = r20[t], r20[t - 20] if t >= 20 else np.full(r20.shape[1], np.nan); k = np.isfinite(a) & np.isfinite(b); rho = np.corrcoef(pd.Series(a[k]).rank(), pd.Series(b[k]).rank())[0, 1] if k.sum() >= 10 else np.nan
            o[t] = 2 if strong is not None and t - weak <= 60 and t - strong < start else 3 if q[t] >= rsi else 4 if rho < 0 else 5
        elif g[t] in (2, 3) and rg[t] <= flat: o[t] = 6
        elif g[t] == 3: o[t] = 7
        elif g[t] == 2: o[t] = 8
        else: o[t] = 9 if run <= turn else 10
    return o, g


def runs(m):
    e = np.flatnonzero(np.diff(np.r_[0, m.astype(int), 0])); return list(zip(e[::2], e[1::2]))


class Study:
    def __init__(s, rot, stk):
        X = RT.load(rot, rot); s.sig = pickle.load(open(os.path.join(rot, "sig.pkl"), "rb"))["sig"]; PF = A.mod("pfl", "pf-lib.py"); s.ev = PF.Data(pickle.load(open(os.path.join(stk, "ev.pkl"), "rb")), json.load(open(os.path.join(stk, "env.json")))); B = A.Lab(X, s.sig, s.ev); s.X, s.B, s.d = X, B, B.d; s.c = X["M"].C[:, 0]; T = len(s.d); s.lab, s.g = sub(s.c, X["P"].C, **BASE); assert (s.g == B.g).all()
        # 들고 있기 묶음: (밤, 낮, 이름[, QQQ 몫, 현금 몫])
        DC = mod("pfd", "pf-dca.py"); LG = pickle.load(open(os.path.join(stk, "long.pkl"), "rb")); PX, cap, *_ = DC.quality(LG, s.ev.T if hasattr(s.ev, "T") else pickle.load(open(os.path.join(stk, "ev.pkl"), "rb")), mod("ars", "ar-sig.py").stamp(B.d)); N = list(PX.names); SPN = L.Panel({t: L.frame(LG["stocks"][t]) for t in N}, B.d); W = {}
        for t in np.where(B.first)[0]:
            if t < B.t0: continue
            j = DC.top(cap, np.isfinite(cap) & np.isfinite(SPN.C), t); w = np.zeros(cap.shape[1]); w[j] = 1 / max(1, len(j)); W[t - 1] = w
        on, dy, _, _ = L.baskets(SPN, [W], [(B.cash[0], B.cash[1], False)], L.C_BIG, B.t0); s.top10 = [N[i] for i in np.where(w > 0)[0]]
        s.hold = {"현금 관망": (*B.cash, "현금"), "QLD(2배)": (*B.qld, "QLD"), "대형주 적립": (on[0], dy[0], "대형주"), "AI 테마 ETF": RT.part(RT.sleeve(X, "M6", "추세", "추세유지", 3, "QQQ"), "QQQ"), "상대강도 테마 ETF": RT.part(RT.sleeve(X, "M1", "추세", "추세유지", 3, "QQQ"), "QQQ")}
        # 신호 묶음: mask(판단일) → 매매 목록
        qs = pd.Series(LV.streak(s.c), s.d); s.trade = {}; s.pre = {}
        for n, (t, e, c, w) in {"TQQQ 단타": ("TQQQ", "A", ("3일", "+3%", "없음"), .25), "BULZ 단타": ("BULZ", "A", ("2일", "+5%", "없음"), .25), "SOXL 단타": ("SOXL", "D", ("5일", "+7%", "없음"), .25), "NAIL 단타": ("NAIL", "N", ("5일", "없음", "−5%"), .25)}.items():
            g = s.sig["S"][t]; P = LV.prep(g); m = LV.entries(t, g, s.sig["qt"], qs)[e]; i = np.where(m & (np.arange(len(m)) >= 260))[0]; r, day, why, _, pt = L.Deals(P, i).run(*c, path=True); s.pre[n] = (t, i, r, day, pt, P["d"]); s.trade[n] = (lambda k, n=n: s.lev(n, k), w, 1, L.C_LEV)
        for n, k, h, w in (("VXN 꺾임→QLD", "VXN 꺾임", "20일", .5), ("3일 연속 하락→QLD", "3일 연속 하락", "5일", .5)): s.trade[n] = (lambda m, k=k, h=h: A.etf_trades(B.LV, ["QLD"], (A.onsets(B.nq[k]) & m)[:, None], h, L.C_LEV, k), w, 1, L.C_LEV)
        z = s.ev; us = (z.mk == "US") & (z.kind == "주식") & (z.g("grade")[:, 0] == 5) & ~z.E["watch"].to_numpy(bool) & z.safe(20); form = (z.g("up")[:, 0] > 0) | (z.g("cdl")[:, 0] > 0); hi = (z.nh >= 5) & (z.hr >= .6); s.sel = {"황금신호 스윙": us & z.gold[:, 0].astype(bool), "강한다중 스윙": us & (z.tier[:, 0] == 3), "고적중 교차 스윙": us & form & hi}
        for n, w in s.sel.items(): tr = A.stock_trades(z, w, "20일", B.pos, n); s.trade[n] = (lambda m, tr=tr: [x for x in tr if m[x["t"] - 1]], .2, 5, L.C_BIG)
        cn, _ = A.caution(X, B.br); od = cn + np.nan_to_num(X["b"]["rs60"]); s.trade["ETF 근거 2개↑"] = (lambda m: A.etf_trades(X["P"], X["names"], A.onsets2(cn >= 2) & m[:, None], "10일", L.C_ETF, "ETF", od), .2, 5, L.C_ETF); s.names = list(s.hold) + list(s.trade); s.yr = {k: L.cut(s.d, sp).sum() / 252 for k, sp in SP.items()}

    def lev(s, n, m):
        t, i, r, day, pt, dd = s.pre[n]; at = np.array([s.B.pos.get(int(x), -1) for x in dd[i]]); q = np.where((at >= 0) & np.isfinite(r) & m[np.maximum(at, 0)])[0]; k = L.chain(i[q], day[q]) if len(q) else np.zeros(0, bool); o = []
        for j in q[k]:
            b = s.B.pos.get(int(dd[i[j] + 1]))
            if b is not None: o.append({"t": b, "k": t, "path": A.path_of(pt[j, 1:day[j] + 1]), "tag": n})
        return o

    def base(s, lab, parts, codes, cost=L.C_ETF): p = {z: parts.get(z, (*s.B.q, "QQQ")) for z in codes}; on, dy, sw, use = L.splice(lab, p, cost, 2); return (on, dy), sw, use

    def cell(s, lab, z, n, codes):
        """그 국면에만 로봇, 나머지는 QQQ → 성적표."""
        B, d = s.B, s.d; m = lab == z; ep = {k: sum(1 for a, _ in runs(m) if sp[0] <= d[a] <= sp[1]) for k, sp in SP.items()}
        if n in s.hold:
            b, sw, use = s.base(lab, {z: s.hold[n]}, codes); free, *_ = s.base(lab, {z: s.hold[n]}, codes, 0.); o = B.acct(b); f = B.acct(free); c = B.card(o["r"], None, None); lag = np.r_[False, m[:-1]]; x = {}
            for k, sp in SP.items():
                w = L.cut(d, sp); v = w & lag; e = [np.prod(1 + o["r"][a + 1:b_ + 1]) - np.prod(1 + B.qr[a + 1:b_ + 1]) for a, b_ in runs(m) if sp[0] <= d[a] <= sp[1] and b_ - a >= 3]; x[k] = {"국면연": L.cagr(f["r"][v]) if v.sum() > 20 else np.nan, "국면QQQ": L.cagr(B.qr[v]) if v.sum() > 20 else np.nan, "승률": float(np.mean(np.array(e) > 0)) if e else np.nan, "건수": len(e), "거래당": float(np.mean(e)) if e else np.nan, "비용": L.cagr(f["r"][w]) - L.cagr(o["r"][w]), "한해": ep[k] / s.yr[k]}
        else:
            fn, w0, mp, cst = s.trade[n]; o = B.acct(B.q, fn(m), w=w0, maxpos=mp); c = B.card(o["r"], o["log"], None, 0., o["inv"]); x = {}; lag = np.r_[False, m[:-1]]
            for k, sp in SP.items(): y = c[k]; v = L.cut(d, sp) & lag; x[k] = {"국면연": np.nan, "국면QQQ": L.cagr(B.qr[v]) if v.sum() > 20 else np.nan, "승률": y["승률"], "건수": y["거래"], "거래당": y["거래당"], "비용": y["거래"] / s.yr[k] * w0 * 2 * (cst + L.C_ETF), "한해": y["거래"] / s.yr[k]}
        for k in SP: y = c[k]; x[k].update({"초과": y["초과"], "월초과": y["월초과"], "p": y["p"], "낙폭차": y["낙폭"] - y["QQQ"]["낙폭"], "낙폭": y["낙폭"], "횟수": ep[k], "연": y["연"], "적립배": y["적립"] / y["적립QQQ"]})
        ok = all(x[k]["횟수"] >= 5 and (n in s.hold or x[k]["건수"] >= 15) for k in SP); pos = all(x[k]["월초과"] > 0 for k in SP); dd = all(x[k]["낙폭차"] >= -.02 for k in SP); return {"k": x, "p": float(c["합p"]), "표본": ok, "둘다": pos, "낙폭ok": dd, "후보0": bool(ok and pos and dd), "t": A.ts(c), "r": o["r"], "log": o["log"]}

    def table(s, lab, codes, names=None): return {(z, n): s.cell(lab, z, n, codes) for z in codes for n in (names or s.names)}

    def switch(s, lab, tab, codes):
        """①에서 고른 것만 이어 붙인 계좌."""
        pick = {}
        for z in codes:
            v = [(tab[(z, n)]["t"], n) for n in s.names if tab[(z, n)]["k"]["①"]["월초과"] > 0 and tab[(z, n)]["k"]["①"]["횟수"] >= 5 and (n in s.hold or tab[(z, n)]["k"]["①"]["건수"] >= 15)]; pick[z] = max(v)[1] if v else None
        b, *_ = s.base(lab, {z: s.hold[n] for z, n in pick.items() if n in s.hold}, codes); tr = []
        for z, n in pick.items():
            if n in s.trade: fn, w0, mp, _ = s.trade[n]; tr += [{**x, "w": w0 / .2} for x in fn(lab == z)]
        o = s.B.acct(b, tr, w=.2, maxpos=6); return pick, s.B.card(o["r"], o["log"], None, 0., o["inv"]), o


def holm(p): return AF.holm(np.asarray(p, float))


def main():
    ap = argparse.ArgumentParser(); ap.add_argument("--rot"); ap.add_argument("--stk"); a = ap.parse_args(); t0 = time.time(); S = Study(a.rot, a.stk); d, lab, g, B = S.d, S.lab, S.g, S.B; C = list(SUB); f0 = B.t0; print(f"준비 {time.time() - t0:.0f}초 · 날 {len(d)} ({d[0]}~{d[-1]})"); pc = L.pct; OUT = {}
    # ── 도구 시험 ──
    bad = 0
    for cut in (1500, 2600, 3300, len(d) - 40): l2, _ = sub(S.c[:cut], S.X["P"].C[:cut], **BASE); bad += int((l2 != lab[:cut]).sum())
    print("[시험 1] 뒤를 잘라도 국면 이름표가 달라진 날", bad); assert bad == 0; assert ((lab == 0) == (g == 0)).all() and all(g[t] in PARENT[lab[t]] for t in range(len(d)) if lab[t]); print("[시험 2] 날마다 국면 하나 · 4단계와 어긋남 0")
    z = B.acct(S.base(lab, {}, C)[0]); print("[시험 3] QQQ만 넣은 계좌의 초과", float(np.abs(z["r"][f0:] - B.qr[f0:]).max()))
    # ── 국면 빈도와 QQQ ──
    print("\n■ 국면 빈도 · 그 국면 다음 날의 QQQ"); lag = np.r_[0, lab[:-1]]; OUT["freq"] = {}
    for q in C:
        row = {}
        for k, sp in SP.items(): w = L.cut(d, sp); m = w & (lag == q); e = [b - a_ for a_, b in runs(lab == q) if sp[0] <= d[a_] <= sp[1]]; row[k] = {"날": int(m.sum()), "비율": float(m.sum() / w.sum()), "횟수": len(e), "평균길이": float(np.mean(e)) if e else 0, "QQQ연": L.cagr(B.qr[m]) if m.sum() > 20 else np.nan, "QQQ합": float(np.log1p(B.qr[m]).sum() / np.log1p(B.qr[w]).sum()), "낙폭": L.mdd(B.qr[m])}
        OUT["freq"][SUB[q]] = row; print(f"  {SUB[q]:8s} " + " | ".join(f"{k} {v['날']}일({v['비율']:.0%}) {v['횟수']}번·평균 {v['평균길이']:.1f}일 QQQ 연 {pc(v['QQQ연'])} 몫 {v['QQQ합']:.0%} 낙폭 {pc(v['낙폭'])}" for k, v in row.items()))
    OUT["today"] = {"d": int(d[-1]), "sub": SUB[int(lab[-1])], "last": [[int(x), SUB.get(int(y), "–"), int(v)] for x, y, v in zip(d[-25:], lab[-25:], g[-25:])], "top10": S.top10}; print("  최근", OUT["today"]["sub"], [(x % 10000, y) for x, y, _ in OUT["today"]["last"][-10:]])
    # ── 150칸 ──
    tab = S.table(lab, C); print(f"\n150칸 계산 {time.time() - t0:.0f}초"); K = list(tab); h = dict(zip(K, holm([tab[k]["p"] if tab[k]["둘다"] else 1. for k in K])))
    for k in K: v = tab[k]; v["holm"] = float(h[k]); v["검증"] = bool(v["후보0"] and v["holm"] < .05); v["후보"] = False
    for (q, n) in [k for k in K if tab[k]["후보0"]]:
        nb = []
        for e in NEAR[q]: l2, _ = sub(S.c, S.X["P"].C, **{**BASE, **e}); c = S.cell(l2, q, n, C); nb.append((e, c["둘다"], c["k"]["①"]["초과"], c["k"]["②"]["초과"]))
        tab[(q, n)]["이웃"] = [[str(e), bool(b), x, y] for e, b, x, y in nb]; tab[(q, n)]["후보"] = all(b for _, b, _, _ in nb)
    for q in C:
        print(f"\n■ {SUB[q]}"); rs = sorted(S.names, key=lambda n: -min(tab[(q, n)]["k"]["①"]["월초과"], tab[(q, n)]["k"]["②"]["월초과"]))
        for n in rs:
            v = tab[(q, n)]; x, y = v["k"]["①"], v["k"]["②"]; print(f"   {n:12s} 연 초과 {pc(x['초과'])}/{pc(y['초과'])} · 낙폭 차 {pc(x['낙폭차'])}/{pc(y['낙폭차'])} · {x['건수']}/{y['건수']}건 건당 {pc(x['거래당'], 2)}/{pc(y['거래당'], 2)} 승률 {x['승률']:.0%}/{y['승률']:.0%} · 국면 안 연 {pc(x['국면연'], 0)}/{pc(y['국면연'], 0)}(QQQ {pc(x['국면QQQ'], 0)}/{pc(y['국면QQQ'], 0)}) 비용 {x['비용']:.2%}/{y['비용']:.2%} p {v['p']:.3f} Holm {v['holm']:.2f}" + (" ★검증" if v["검증"] else " ◆후보" if v["후보"] else " ·이웃 불안정" if v["후보0"] else "") + (" " + str([(a_, b_) for a_, b_, _, _ in v.get("이웃", [])]) if v["후보0"] else ""))
    print("\n■ 검증됨", [(SUB[q], n) for q, n in K if tab[(q, n)]["검증"]], "\n■ 연구 후보", [(SUB[q], n) for q, n in K if tab[(q, n)]["후보"]], "\n  두 기간 모두 플러스", sum(v["둘다"] for v in tab.values()), "/ 150 · ①만", sum(v["k"]["①"]["월초과"] > 0 for v in tab.values()), "· ②만", sum(v["k"]["②"]["월초과"] > 0 for v in tab.values()))
    # ── 로봇마다 전체 기간 ──
    print("\n■ 로봇마다 국면을 가리지 않고 늘 돌렸을 때"); one = np.ones(len(d), int); OUT["all"] = {}
    for n in S.names: v = S.cell(np.where(lab > 0, 1, 0), 1, n, [1]); OUT["all"][n] = {k: {q: x for q, x in y.items()} for k, y in v["k"].items()} | {"p": v["p"]}; x, y = v["k"]["①"], v["k"]["②"]; print(f"   {n:12s} 연 {pc(x['연'])}/{pc(y['연'])} 초과 {pc(x['초과'])}/{pc(y['초과'])} 낙폭 {pc(x['낙폭'])}/{pc(y['낙폭'])} {x['건수']}/{y['건수']}건 승률 {x['승률']:.0%}/{y['승률']:.0%} p {v['p']:.2f}")
    # ── 갈아타기 계좌 ──
    print("\n■ 국면마다 ①에서 고른 로봇으로 갈아타는 계좌"); OUT["switch"] = {}
    t4 = S.table(g, [4, 3, 2, 1])
    for nm, l_, t_, cs in (("세부 10국면", lab, tab, C), ("기존 4국면", g, t4, [4, 3, 2, 1])):
        pk, c, o = S.switch(l_, t_, cs); OUT["switch"][nm] = {"pick": {(SUB if cs is C else L.NAME)[z]: n for z, n in pk.items()}, **{k: {q: c[k][q] for q in ("연", "낙폭", "초과", "월초과", "p", "승률", "거래", "거래당")} | {"QQQ": c[k]["QQQ"]["연"], "QQQ낙폭": c[k]["QQQ"]["낙폭"], "적립배": c[k]["적립"] / c[k]["적립QQQ"]} for k in SP}}; print("  ", nm, OUT["switch"][nm]["pick"]); print("     " + " | ".join(f"{k} 연 {pc(c[k]['연'])}(QQQ {pc(c[k]['QQQ']['연'])}) 낙폭 {pc(c[k]['낙폭'])}({pc(c[k]['QQQ']['낙폭'])}) p {c[k]['p']:.2f} 적립 {c[k]['적립'] / c[k]['적립QQQ']:.2f}배" for k in SP))
    # ── 가짜 국면 ──
    E = {}
    for n in S.names: r = S.cell(np.where(lab > 0, 1, 0), 1, n, [1])["r"]; E[n] = np.log1p(r) - np.log1p(B.qr)
    E = np.stack([E[n] for n in S.names]); w1, w2 = L.cut(d, SP["①"]), L.cut(d, SP["②"])
    def quick(lb):
        lg_ = np.r_[0, lb[:-1]]; o1 = o2 = 0.
        for q in np.unique(lb[lb > 0]):
            m = w1 & (lg_ == q); x = E[:, m]
            if m.sum() < 25: continue
            t_ = x.mean(1) / (x.std(1) + 1e-12) * m.sum() ** .5; j = int(np.argmax(t_))
            if t_[j] <= 0: continue
            o1 += x[j].sum(); o2 += E[j][w2 & (lg_ == q)].sum()
        return o1 / S.yr["①"], o2 / S.yr["②"]
    rng = np.random.default_rng(28); real, real4 = quick(lab), quick(g); f = []; body = lab[f0:]
    for _ in range(300): k = int(rng.integers(250, len(body) - 250)); l2 = lab.copy(); l2[f0:] = np.roll(body, k); f.append(quick(l2))
    f = np.array(f); OUT["fake"] = {"real": real, "real4": real4, "mean": f.mean(0).tolist(), "p95": np.percentile(f, 95, axis=0).tolist(), "rank2": float((f[:, 1] >= real[1]).mean()), "rank2_4": float((f[:, 1] >= real4[1]).mean())}; print(f"\n■ 가짜 국면 300개 — ②의 연 초과: 진짜 세부 {pc(real[1])} · 진짜 4단계 {pc(real4[1])} · 가짜 평균 {pc(f[:, 1].mean())} 상위 5% {pc(np.percentile(f[:, 1], 95))} · 가짜가 진짜 이상인 비율 {OUT['fake']['rank2']:.0%} / {OUT['fake']['rank2_4']:.0%} (①: 진짜 {pc(real[0])} 가짜 평균 {pc(f[:, 0].mean())})")
    cn = ps = 0
    for _ in range(12):
        l2 = lab.copy(); l2[f0:] = np.roll(body, int(rng.integers(250, len(body) - 250))); t2 = S.table(l2, C); hh = holm([v["p"] if v["둘다"] else 1. for v in t2.values()]); cn += sum(v["후보0"] for v in t2.values()); ps += sum(v["후보0"] and x < .05 for v, x in zip(t2.values(), hh))
    OUT["null"] = {"후보율": cn / 1800, "검증율": ps / 1800, "진짜후보0": sum(v["후보0"] for v in tab.values()) / 150}; print(f"[시험 4] 가짜 국면 12벌 1,800칸 가운데 후보 조건(이웃 제외) {cn}칸({cn / 1800:.1%}) · 검증됨 {ps}칸 — 진짜는 {OUT['null']['진짜후보0']:.1%}")
    # ── 국면이 바뀌었을 때 들고 있던 것 ──
    print("\n■ 들고 있는 동안 약세로 바뀐 스윙 매매 — 유지 / 다음 날 전부 정리 후 QQQ / 현금"); zv = S.ev; qO, qC = S.X["M"].O[:, 0], S.X["M"].C[:, 0]; OUT["exit"] = {}
    for n, w in S.sel.items():
        rows = []
        for i in np.where(w & zv.buy[:, 1])[0]:
            t = B.pos.get(int(zv.di[i, 1])); last = 21
            if t is None or int(zv.last[i]) < last or t + last >= len(d) or t <= f0 or g[t - 1] == 1: continue
            j = next((k for k in range(1, last - 1) if g[t + k - 1] == 1), None)
            if j is None: continue
            o1 = zv.O[i, j + 1] * (1 - zv.cs[i, j + 1]); keep = zv.C[i, last] * (1 - zv.cs[i, last]) / o1 - 1; b0 = t + j; qq = qC[t + last - 1] / qO[b0] * (1 - L.C_ETF) - 1; rows.append((int(d[b0]), keep, qq, float(o1 / (zv.O[i, 1] * (1 + zv.cb[i])) - 1)))
        o = {}
        for k, sp in SP.items():
            x = np.array([r[:4] for r in rows if sp[0] <= r[0] <= sp[1]], float)
            if len(x) < 10: o[k] = {"건수": len(x)}; continue
            u, m, p = R.clus(x[:, 1] - x[:, 2], (x[:, 0] // 100).astype(int)); _, m2, p2 = R.clus(x[:, 1], (x[:, 0] // 100).astype(int)); o[k] = {"건수": len(x), "그때까지": float(x[:, 3].mean()), "유지": float(x[:, 1].mean()), "QQQ로": float(x[:, 2].mean()), "차이": m, "p": p, "현금대비p": p2, "유지가 나은 비율": float((x[:, 1] > x[:, 2]).mean())}
        OUT["exit"][n] = o; print(f"   {n:9s} " + " | ".join(f"{k} {v['건수']}건" + (f" 그때까지 {pc(v['그때까지'], 2)} · 유지하면 남은 기간 {pc(v['유지'], 2)} · QQQ로 옮기면 {pc(v['QQQ로'], 2)} · 차이 {pc(v['차이'], 2)} p {v['p']:.2f} (현금 대비 p {v['현금대비p']:.2f})" if "유지" in v else "") for k, v in o.items()))
    OUT["cells"] = [{"국면": SUB[q], "로봇": n, **{k: v[k] for k in ("p", "holm", "표본", "둘다", "낙폭ok", "후보0", "후보", "검증")}, "이웃": v.get("이웃"), "①": v["k"]["①"], "②": v["k"]["②"]} for (q, n), v in tab.items()]; OUT["cells4"] = [{"국면": L.NAME[q], "로봇": n, "p": v["p"], "후보0": v["후보0"], "①": v["k"]["①"], "②": v["k"]["②"]} for (q, n), v in t4.items()]
    def cl(x): return {str(k): cl(v) for k, v in x.items()} if isinstance(x, dict) else [cl(v) for v in x] if isinstance(x, (list, tuple)) else (None if isinstance(x, (float, np.floating)) and not np.isfinite(x) else round(float(x), 5) if isinstance(x, (float, np.floating)) else int(x) if isinstance(x, np.integer) else bool(x) if isinstance(x, np.bool_) else x)
    OUT["labels"] = [[int(x), int(y)] for x, y in zip(d[f0:], lab[f0:])]; print(f"끝 {time.time() - t0:.0f}초"); print("@@F@@" + base64.b64encode(gzip.compress(json.dumps(cl(OUT), ensure_ascii=False).encode(), 9)).decode() + "@@")


if __name__ == "__main__": main()
