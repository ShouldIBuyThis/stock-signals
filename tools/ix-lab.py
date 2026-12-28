#!/usr/bin/env python3
"""교집합 매매 로봇 연구 ④ 실험 A~G와 판정(읽기 전용). 기준: docs/2026-12-28-intersection-robot-prereg.md.

사용: python tools/ix-lab.py --tab /tmp/lab-data/tab.pkl [--tab2 …] --set 탐색|미사용 --out /tmp/ix [--part ABCDEFG] [--picks tools/ix-picks.json]
      탐색 자료에서 고른 칸은 tools/ix-picks.json에 고정하고, 미사용 자료에서는 그 파일에 있는 칸만 연다.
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

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
_sp = importlib.util.spec_from_file_location("ixl", os.path.join(ROOT, "tools/ix-lib.py")); X = importlib.util.module_from_spec(_sp); sys.modules["ixl"] = X; _sp.loader.exec_module(X)
HOLD, WIN, NMIN = X.HOLD, X.WIN, X.NMIN
FORMS = {"엄격형": lambda c: c["D"] > 0, "화면 그대로형": lambda c: (c["K"] > 0) & (c["T"] > 0), "캔들 모양형": lambda c: (c["C"] > 0) & (c["T"] > 0)}
SHAPE = ["없음", "오늘의 신호", "캔들", "서로 다른 둘", "상승 모양", "모양+오늘의 신호"]; ADD = ["없음", "다중↑", "강한다중", "황금"]; CTX = ["상관없음", "국면 중립↑", "업종 흐름"]; CALM = ["상관없음", "위험 없음"]; HR = [None] + [(k, r) for k in ("hb", "h5_") for r in (55, 60, 65, 70, 75, 80)]
P1 = lambda v: "  —  " if v is None or v != v else f"{v * 100:+.2f}"
P0 = lambda v: "—" if v is None or v != v else f"{v * 100:.0f}"


def groups(D):
    c, k, m = D.c, D.kind, D.mk; st = k == "주식"; w = D.watch; pool = np.array([str(r).startswith("상위") for r in D.role]); o = {}
    for a, b in (("US", "미장"), ("KR", "국장")):
        z = (m == a) & st; own = z & ~w & (~pool if D.fresh else True)
        o[b + " 전체"] = own; o[b + " 대형"] = own & (c["size"] == 3); o[b + " 중소형"] = own & (c["size"] < 3) & (c["size"] > 0); o[b + " 고배당"] = z & (pool | ~w) & (c["yld"] >= .03) if D.fresh else np.zeros(len(z), bool)
        o[b + " 일반 ETF"] = (m == a) & (k == "일반"); o[b + " 레버리지"] = (m == a) & (k == "레버리지"); o[b + " 관심종목(참고)"] = z & w
        for n in (10, 30, 50): o[f"{b} 시총 {n}위"] = z & (c["top"] <= n)
    o["일반 ETF"] = k == "일반"; o["레버리지"] = k == "레버리지"
    if D.fresh:                                     # 등록 §2·§10: ETF·레버리지의 미사용 자료는 2015년까지, 한국 2015년 이전 시총은 어림값이라 크기 묶음에서 뺀다
        for g in o:
            if "ETF" in g or "레버리지" in g: o[g] = o[g] & (c["yr"] <= 2015)
            if g.startswith("국장") and any(x in g for x in ("대형", "중소형", "시총")): o[g] = o[g] & (c["yr"] >= 2016)
    return o


def period(D, yr): return {"탐색": yr >= 2016} if not D.fresh else {"㉮": yr >= 2016, "㉯": yr <= 2015}


def tyears(D, g, y0=0, y1=9999):
    """그 묶음의 '종목 × 해' — 매매 기회(종목 100개 기준 한 해 몇 번)를 셀 때 쓴다. 크기 묶음은 전체 비율로 어림하지 않고 그 묶음에 있던 날만 센다."""
    t = 0.
    for (m, k, w, r, y), v in D.years.items():
        if not y0 <= y <= y1: continue
        a = "미장" if m == "US" else "국장"; pool = str(r).startswith("상위")
        if g == a + " 전체": ok = k == "주식" and not w and not (D.fresh and pool)
        elif g in ("일반 ETF", "레버리지"): ok = k == ("일반" if g == "일반 ETF" else "레버리지")
        else: ok = False
        t += v if ok else 0
    return t


def line(nm, s, extra=""):
    if s.get("n", 0) == 0: return f"  {nm:<34s} 0건"
    return f"  {nm:<34s} {s['n']:>5d}건({s['tick']}종목) 승률 {P0(s['win'])} 평균 {P1(s['avg'])} 손익비 {s['pf']:.2f} | 지수보다 {P1(s['ix'])}(p {X.pval(s['t_ix']):.3f}) 둘째 {P1(s['ix2'])} 시장평균보다 {P1(s['mk'])} 같은 종목 아무 날보다 {P1(s['same'])}(p {X.pval(s['t_same']):.3f}){extra}"


def partA(D, G, out):
    print("\n■ A. 네 조건 모두 동시에 (최근 3거래일 강한매수 ∧ 캔들 ∧ 오늘의 신호 ∧ 적중률 70%↑)"); c = D.c; s3 = c["age"] <= 2; per = period(D, c["yr"]); R = out["A"] = {}
    for pn, pm in per.items():
        for g, gm in G.items():
            if g in ("일반 ETF", "레버리지"): continue
            for fn, ff in FORMS.items():
                fm = ff(c)
                for hk, hn in (("hb", "화면 방식"), ("h5_", "5일 고정")):
                    for n in NMIN:
                        i = D.pick(s3 & fm & (c[f"{hk}{n}"] >= 70) & gm & pm); R["|".join((pn, g, fn, hn, str(n)))] = [X.summ(D, i, q) for q in range(5)]
    for pn in per:
        for m in ("미장", "국장"):
            print(f" [{pn} · {m} · 엄격형 · 화면 방식 70%↑] 보유 3/5/7/10/20거래일")
            for n in NMIN:
                for q, h in enumerate(HOLD): print(line(f"{m} 전체 표본 {n}건↑ {h}거래일", R[f"{pn}|{m} 전체|엄격형|화면 방식|{n}"][q]))
            for fn in FORMS:
                for hn in ("화면 방식", "5일 고정"): print(line(f"{fn} · {hn} · 10건↑ · 5거래일", R[f"{pn}|{m} 전체|{fn}|{hn}|10"][1]))
            for g in G:
                if g.startswith(m) and not g.endswith("전체"): print(line(f"{g} · 엄격형 10건↑ · 5거래일", R[f"{pn}|{g}|엄격형|화면 방식|10"][1]))
    return R


def partB(D, out):
    """조건 개수 — 강한매수 없는 조합도 있어 모든 날에서 센다."""
    print("\n■ B. 많이 맞을수록 좋은가 (주식 · 관심종목 제외 · 5거래일 · 재료: 매수 이력 S · 캔들 K · 오늘의 신호 T · 적중률 R)"); acc = {}; combos = [(a, b, d, r) for a in (0, 1) for b in (0, 1) for d in (0, 1) for r in (0, 1) if a + b + d + r]; bulb = {}
    for t in D.names:
        z = D.S[t]
        if z["kind"] != "주식" or z["watch"] or (D.fresh and z["role"].startswith("상위")): continue
        f = D.feat(z, bulb, {}); hr = f["hb10"] >= 70; S3 = f["age"] <= 2; el = f["el"]
        for a, b, d, r in combos:
            m = el.copy()
            if a: m &= S3
            if b and d: m &= f["D"]
            elif b: m &= f["K"]
            elif d: m &= f["T"]
            if r: m &= hr
            i = np.where(X.newon(m))[0]; i = i[i < len(m) - 1]
            if len(i):
                y = D.outcome(z, t, i)
                for pn, pm in period(D, f["yr"][i]).items():
                    if pm.any(): acc.setdefault((pn, z["m"], a + b + d + r, "S" * a + "K" * b + "T" * d + "R" * r), []).append((f["ym"][i][pm], *(y[k][pm, 1] for k in ("net", "ix", "ix2", "mk", "same"))))
    R = out["B"] = {}
    for key in sorted(acc, key=lambda k: (k[0], k[1], k[2], k[3])):
        v = [np.concatenate(x) for x in zip(*acc[key])]; e = {"n": int(np.isfinite(v[1]).sum()), "win": float((v[1][np.isfinite(v[1])] > 0).mean()), **{k: X.mstat(v[j + 1], v[0])[:2] for j, k in enumerate(("net", "ix", "ix2", "mk", "same"))}}; R["|".join(map(str, key))] = e
        print(f"  {key[0]} {key[1]} {key[2]}개 {key[3]:<5s} {e['n']:>7d}건 승률 {P0(e['win'])} 평균 {P1(e['net'][0])} 지수보다 {P1(e['ix'][0])}/{P1(e['ix2'][0])} 시장평균보다 {P1(e['mk'][0])}(t {e['mk'][1]:.1f}) 같은 종목보다 {P1(e['same'][0])}(t {e['same'][1]:.1f})")


def mask(D, k):
    """격자 칸 (신호, 시점, 적중률, 추가, 위험, 주변) → 맞는 줄."""
    c = D.c; a, w, h, d, r, x = k; W = WIN[w]; m = c["age"] <= W - 1
    m = m & {0: True, 1: c["T"] > 0, 2: c["K"] > 0, 3: c["D"] > 0, 4: c["C"] > 0, 5: (c["C"] > 0) & (c["T"] > 0)}[a]
    if HR[h]: m = m & (c[f"{HR[h][0]}15"] >= HR[h][1])
    if d: m = m & ((c[f"tier{W}"] >= d + 1) if d < 3 else (c[f"gold{W}"] > 0))
    if r: m = m & (c["calm"] > 0)
    if x: m = m & ((c["lvl"] >= 3) if x == 1 else (c["flow"] > 0))
    return m


def cname(k, q): return f"{SHAPE[k[0]]} · 최근 {WIN[k[1]]}거래일 · 적중률 {'상관없음' if not HR[k[2]] else ('화면' if HR[k[2]][0] == 'hb' else '5일') + str(HR[k[2]][1]) + '%↑'} · 추가 {ADD[k[3]]} · {CALM[k[4]]} · {CTX[k[5]]} · {HOLD[q]}거래일"


SLOT = ["국장 전체", "국장 대형", "미장 전체", "미장 대형", "일반 ETF", "레버리지"]


def grid(D, G, g, kr):
    """한 묶음의 모든 칸 → 표(건수·평균)와 달별 합."""
    base = np.flatnonzero(G[g] & (D.c["yr"] >= 2016)); E = X.Tab.__new__(X.Tab); E.c = {k: v[base] for k, v in D.c.items()}; E.y = {k: v[base] for k, v in D.y.items()}; half = (E.c["yr"] >= 2022).astype(int); u, mi = np.unique(E.c["ym"], return_inverse=True); keys = []; rec = []; MS = []
    Ys = np.stack([E.y[k] for k in ("net", "ix", "ix2", "same")]).astype(float); V = np.isfinite(Ys[1]) & np.isfinite(Ys[0]); Ys = np.where(V[None], np.nan_to_num(Ys), 0.)
    sub = [[mask(E, (a, w, 0, 0, 0, 0)) for w in range(4)] for a in range(6)]; hm = [np.ones(len(base), bool)] + [E.c[f"{h[0]}15"] >= h[1] for h in HR[1:]]; am = [[np.ones(len(base), bool), E.c[f"tier{W}"] >= 2, E.c[f"tier{W}"] >= 3, E.c[f"gold{W}"] > 0] for W in WIN]; rm = [np.ones(len(base), bool), E.c["calm"] > 0]; xm = [np.ones(len(base), bool), E.c["lvl"] >= 3, E.c["flow"] > 0]
    for a in range(6):
        for w in range(4):
            for d in range(4):
                m1 = sub[a][w] & am[w][d]
                for r in range(2):
                    for x in range(3):
                        if x == 2 and g in ("일반 ETF", "레버리지"): continue
                        m2 = np.flatnonzero(m1 & rm[r] & xm[x])
                        if len(m2) < 60: continue
                        t_, k_ = E.c["tid"][m2], E.c["i"][m2]
                        for h in range(13):
                            s = hm[h][m2]; i = m2[s]
                            if len(i) < 60: continue
                            tt, kk = t_[s], k_[s]; i = i[np.r_[True, (tt[1:] != tt[:-1]) | (kk[1:] - kk[:-1] > 5)]]; hf = half[i]; v = V[i]; y = Ys[:, i]; n = np.stack([v[hf == j].sum(0) for j in (0, 1)]); q = np.stack([y[:, hf == j].sum(1) for j in (0, 1)]); keys.append((a, w, h, d, r, x)); rec.append((n, q))
                            MS.append(np.stack([np.bincount(mi[i], y[1, :, p], len(u)) for p in range(5)]))
    N = np.array([r[0] for r in rec]); Q = np.array([r[1] for r in rec]); return keys, N, Q, np.array(MS, np.float32), [np.bincount(mi[np.flatnonzero(np.ones(len(base), bool))], minlength=len(u))]


def partC(D, G, out, seed=7, nsim=2000, quiet=False, slots=SLOT):
    R = out["C"] = {}; picks = {}
    for g in slots:
        keys, N, Q, MS, _ = grid(D, G, g, g.startswith("국장")); ty = tyears(D, g if not g.endswith("대형") else g.replace("대형", "전체"), 2016)
        if g.endswith("대형"):      # 대형주가 표본에서 차지하는 종목·해만 센다
            sz = D.meta; m = "US" if g.startswith("미장") else "KR"; ty = sum(float((D.S[t]["liq"] & (D.S[t]["cap"] >= X.SIZE[m][0]) & (D.S[t]["day"] >= 20160101)).sum()) / 252 for t in D.names if D.S[t]["m"] == m and D.S[t]["kind"] == "주식" and not D.S[t]["watch"])
        if not keys: R[g] = None; print(f"\n■ C. {g}: 칸 없음"); continue
        tot = N.sum(1); mean = np.where(N[:, :, None] > 0, Q / np.maximum(N[:, :, None], 1), np.nan); mu = Q[:, :, 1].sum(1) / np.maximum(tot, 1)                     # mean[칸, 반쪽, 지표, 보유]
        with np.errstate(invalid="ignore", divide="ignore"): t = MS.sum(2) / np.sqrt((MS.astype(float) ** 2).sum(2))
        freq = tot / ty * 100; ok = (N >= 30).all(1) & (freq >= 12); good = ok & (mean > 0).all((1, 2)); at = {k: j for j, k in enumerate(keys)}; flat = np.zeros_like(good)
        for j, q in zip(*np.where(good)):
            k = keys[j]; nb = [(at.get((k[0], w, *k[2:])), q) for w in (k[1] - 1, k[1] + 1) if 0 <= w < 4] + [(j, p) for p in (q - 1, q + 1) if 0 <= p < 5]
            if k[2]: lo = 1 if k[2] <= 6 else 7; nb += [(at.get((k[0], k[1], h, *k[3:])), q) for h in (k[2] - 1, k[2] + 1) if lo <= h < lo + 6]
            flat[j, q] = all(b is None or mu[b, p] > 0 for b, p in nb)
        T = np.where(flat, t, -np.inf); rng = np.random.default_rng(seed); M = MS[ok]; sd = np.sqrt((M.astype(float) ** 2).sum(1)); mx = []
        for b in range(0, nsim, 250): e = rng.choice(np.array([-1, 1], np.float32), (min(250, nsim - b), MS.shape[2])); mx.append((M @ e.T / sd[:, None]).max(0) if len(M) else np.zeros(len(e)))
        mx = np.concatenate(mx); R[g] = {"cells": len(keys) * 5, "elig": int(ok.sum()), "good": int(good.sum()), "flat": int(flat.sum()), "tyears": ty}
        if not quiet: print(f"\n■ C. {g} — 시험한 칸 {len(keys) * 5} · 건수·기회 조건 {ok.sum()} · 두 반쪽 모두 플러스 {good.sum()} · 이웃까지 플러스 {flat.sum()} · 종목×해 {ty:.0f} · 우연 최댓값 t 중앙 {np.median(mx):.2f}")
        order = np.argsort(-T, None)[:8]; top = []
        for o in order:
            j, q = np.unravel_index(o, T.shape)
            if not np.isfinite(T[j, q]): break
            d = {"key": list(map(int, keys[j])), "q": int(q), "name": cname(keys[j], q), "n": N[j, :, q].tolist(), "freq": float(freq[j, q]), "t": float(t[j, q]), "chance": float((mx >= t[j, q]).mean()), "net": mean[j, :, 0, q].tolist(), "ix": mean[j, :, 1, q].tolist(), "ix2": mean[j, :, 2, q].tolist(), "same": mean[j, :, 3, q].tolist()}; top.append(d)
            if not quiet: print(f"  {len(top)}. {d['name']} | {d['n']}건 · 100종목당 한 해 {d['freq']:.0f}번 · 비용 뒤 {P1(d['net'][0])}/{P1(d['net'][1])} · 지수보다 {P1(d['ix'][0])}/{P1(d['ix'][1])} · 둘째 지수보다 {P1(d['ix2'][0])}/{P1(d['ix2'][1])} · 같은 종목보다 {P1(d['same'][0])}/{P1(d['same'][1])} · t {d['t']:.2f} · 우연 {d['chance']:.3f}")
        if top: picks[g] = top[0]
        elif not quiet: print("  고를 칸 없음")
        R[g]["top"] = top
        # 축마다 한 칸 옆 비교(설명용): 다른 축을 모두 '없음'으로 두고 5·10거래일
        if not quiet:
            for nm, fix in (("신호", [(a, 2, 0, 0, 0, 0) for a in range(6)]), ("시점", [(1, w, 0, 0, 0, 0) for w in range(4)]), ("적중률(화면)", [(1, 2, h, 0, 0, 0) for h in range(0, 7)]), ("적중률(5일)", [(1, 2, h, 0, 0, 0) for h in (0, *range(7, 13))]), ("추가", [(1, 2, 0, d, 0, 0) for d in range(4)]), ("위험", [(1, 2, 0, 0, r, 0) for r in range(2)]), ("주변", [(1, 2, 0, 0, 0, x) for x in range(3)])):
                L = []
                for k in fix:
                    j = at.get(k); lab = {"신호": SHAPE[k[0]], "시점": f"{WIN[k[1]]}일", "추가": ADD[k[3]], "위험": CALM[k[4]], "주변": CTX[k[5]]}.get(nm, "없음" if not HR[k[2]] else f"{HR[k[2]][1]}%")
                    if j is not None: R[g].setdefault("axis", {}).setdefault(nm, {})[lab] = {"n": tot[j].tolist(), "ix": mu[j].tolist(), "net": (Q[j, :, 0].sum(0) / np.maximum(tot[j], 1)).tolist(), "same": (Q[j, :, 3].sum(0) / np.maximum(tot[j], 1)).tolist()}; L.append(f"{lab} {tot[j, 1]}건 {P1(mu[j, 1])}/{P1(mu[j, 3])}")
                print(f"   {nm}(오늘의 신호·3일 기준, 지수보다 5일/10일): " + " · ".join(L))
    return picks


def partD(D, G, out):
    print("\n■ D. 신호 종류별 (최근 3거래일 강한매수 안 · 5거래일 · 30건 이상 · 관심종목 제외)"); c = D.c; R = out["D"] = {}
    for g in ("미장 전체", "국장 전체"):
        b = np.flatnonzero((c["age"] <= 2) & G[g]); by = {}
        for j in b:
            k, u, sh = D.code[j]
            if k: by.setdefault("캔들 " + k, []).append(j)
            for x in u.split("|"):
                if x: by.setdefault("오늘 " + x, []).append(j)
            if sh and c["C"][j] > 0: by.setdefault("모양 " + sh, []).append(j)
        L = []
        for k, v in by.items():
            m = np.zeros(len(c["i"]), bool); m[v] = True; s = X.summ(D, D.pick(m), 1)
            if s.get("n", 0) >= 30: L.append((s["mk"], k, s)); R[g + "|" + k] = s
        print(f" [{g}] {len(L)}종류"); [print(line(k, s)) for _, k, s in sorted(L, key=lambda a: -a[0])]


def cell_rows(D, G, g, key, pm=True): return D.pick(mask(D, tuple(key)) & G[g] & pm)


def partE(D, G, cells, out):
    print("\n■ E. 파는 방법 — 같은 매매끼리 비교(기간 보유와의 차이)"); R = out["E"] = {}
    for nm, i, h in cells:
        q = HOLD.index(h); i = i[np.isfinite(D.y["net"][i, q])]; base, alt = [], {k: [] for k in ("단계", "저항선", "추세")}; ym = []
        for r in i:
            z, k = D.S[D.names[D.c["tid"][r]]], int(D.c["i"][r]); a = X.trade(z, k, h); b = {m: X.trade(z, k, h, m) for m in alt}
            if a is None or any(v is None for v in b.values()): continue
            base.append(a[1]); ym.append(D.c["ym"][r]); [alt[m].append(b[m][1]) for m in alt]
        if len(base) < 2: continue
        base, ym = np.array(base), np.array(ym); hf = ym >= 202201; R[nm] = {"n": len(base), "기간": [float(base.mean()), float((base > 0).mean())]}; print(f"  {nm}: {len(base)}건 · 기간 보유 {P1(base.mean())} 승률 {P0((base > 0).mean())} 손익비 {X.pf(base):.2f}")
        for m, v in alt.items(): v = np.array(v); d, t, _ = X.mstat(v - base, ym); e = [float((v - base)[hf == j].mean()) if (hf == j).any() else np.nan for j in (False, True)]; R[nm][m] = [float(v.mean()), float((v > 0).mean()), d, X.pval(t, False), *e, X.pf(v)]; print(f"     {m:<4s} {P1(v.mean())} 승률 {P0((v > 0).mean())} 손익비 {X.pf(v):.2f} · 차이 {P1(d)} (앞 {P1(e[0])} 뒤 {P1(e[1])}) p {X.pval(t, False):.3f}")


def partF(D, cells, out, spans):
    print("\n■ F. 계좌 (최대 5종목 20%씩 · 빚 없음)"); R = out["F"] = {}
    for nm, i, h, m in cells:
        for y0, y1 in spans:
            a = X.account(D, i, h, "기간", m, y0, y1); R[f"{nm}|{y0}-{y1}"] = {k: v for k, v in a.items() if k not in ("eq", "cal", "done", "r", "f")}; assert abs(a["장부"]) < 1e-6 * X.CASH[m] * max(1, a["누적"] + 1) + 1e-3, ("장부", a["장부"])
            if a["거래"]: print(f"  {nm} {y0}~{y1}: 누적 {P0(a['누적'])}% (연 {P1(a['연'])}) 낙폭 {P0(a['낙폭'])} · {a['거래']}건 승률 {P0(a['승률'])} 평균 {P1(a['평균'])} 손익비 {a['손익비']:.2f} · 자금 활용 {P0(a['활용률'])}% · 지수 {P0(a['지수'])}%/{P0(a['지수2'])}% (낙폭 {P0(a['지수낙폭'])}) · 같은 비중 지수 {P0(a['같은비중'])}% · 못 산 신호 {a['못삼']}")


def partG(D, G, cells, out):
    print("\n■ G. 어울리는 자리 (설명용)"); c = D.c; R = out["G"] = {}; th = {}
    for t in D.names:                               # 테마별 대표주 = 그 달 테마 안 시총 1위(관심종목 · 참고)
        z = D.S[t]
        if z["watch"] and z["kind"] == "주식":
            ym = z["day"] // 100; last = np.r_[ym[1:] != ym[:-1], True]
            for a, b in zip(ym[last].tolist(), z["cap"][last].tolist()):
                if b == b and b > th.get((z["m"], z["watch"], a), (0, ""))[0]: th[(z["m"], z["watch"], a)] = (b, t)
    prev = lambda y: y - 1 if y % 100 > 1 else y - 89; rep = np.array([bool(w) and th.get((m, D.meta["watch"][i], prev(int(y))), (0, ""))[1] == D.names[i] for w, m, i, y in zip(D.watch, D.mk, c["tid"], c["ym"])]) if len(D.watch) else np.zeros(0, bool)
    for nm, key, h, m in cells:
        q = HOLD.index(h); a = "미장" if m == "US" else "국장"; k0 = mask(D, tuple(key)) if key else (c["age"] <= 2) & (c["D"] > 0) & (c["hb10"] >= 70); st = (D.mk == m) & (D.kind == "주식"); T = {f"국면 {['', '약세', '주의', '중립', '강세'][l]}": G[a + " 전체"] & (c["lvl"] == l) for l in (4, 3, 2, 1)}; T.update({"업종 흐름 좋음": G[a + " 전체"] & (c["flow"] > 0), "업종 흐름 나쁨": G[a + " 전체"] & (c["flow"] <= 0), "대형": G[a + " 대형"], "중소형": G[a + " 중소형"], "고배당": G[a + " 고배당"], "시총 10위": G[a + " 시총 10위"], "시총 30위": G[a + " 시총 30위"], "시총 50위": G[a + " 시총 50위"], "관심종목(참고)": st & D.watch, "테마 대표주(참고)": st & rep}); print(f" [{nm}]")
        for g, gm in T.items(): s = X.summ(D, D.pick(k0 & gm), q); R[nm + "|" + g] = s; print(line(g, s)) if s.get("n") else None


def verdict(D, i, q, per):
    v = {}
    for pn, pm in per.items(): v[pn] = X.summ(D, D_pick(i, pm), q)
    return v


def D_pick(i, pm): return i[pm[i]]


def shift(D, rng):
    """시험용: 종목마다 신호를 아무 만큼 밀어 우연한 신호로 만든다(수익은 그대로)."""
    E = X.Tab.__new__(X.Tab); E.__dict__.update(D.__dict__); E.y = dict(D.y); E.c = dict(D.c); t = D.c["tid"]; n = len(t); st = np.flatnonzero(np.r_[True, t[1:] != t[:-1]]); ln = np.diff(np.r_[st, n]); sh = np.array([rng.integers(0, k) for k in ln]); pos = np.arange(n) - np.repeat(st, ln); j = np.repeat(st, ln) + (pos + np.repeat(sh, ln)) % np.repeat(ln, ln)
    for k in D.y: E.y[k] = D.y[k][j]
    return E


def main():
    ap = argparse.ArgumentParser(); ap.add_argument("--tab", required=True); ap.add_argument("--tab2"); ap.add_argument("--out", required=True); ap.add_argument("--part", default="ABCDEFG"); ap.add_argument("--picks", default=os.path.join(ROOT, "tools/ix-picks.json")); ap.add_argument("--check", action="store_true"); a = ap.parse_args(); t0 = time.time(); os.makedirs(a.out, exist_ok=True)
    T = pickle.load(open(a.tab, "rb"))
    if a.tab2: Z = pickle.load(open(a.tab2, "rb")); T["S"].update(Z["S"])
    D = X.Tab(T); G = groups(D); c = D.c; print(f"종목 {len(D.names)} · 줄 {len(c['i'])} · {time.time() - t0:.0f}초 · 미사용 자료 {D.fresh}", flush=True); out = {"fresh": D.fresh}; per = period(D, c["yr"])
    if a.check: return check(D, G)
    if "A" in a.part: partA(D, G, out)
    if "B" in a.part: partB(D, out)
    if not D.fresh:
        picks = partC(D, G, out) if "C" in a.part else {}; out["picks"] = picks; print("\n고른 칸", json.dumps(picks, ensure_ascii=False)); P = picks
    else: P = json.load(open(a.picks))["picks"]
    if "D" in a.part: partD(D, G, out)
    cells = []; strict = (c["age"] <= 2) & (c["D"] > 0) & (c["hb10"] >= 70)
    for m, b in (("US", "미장"), ("KR", "국장")): cells.append((f"엄격형 {b}", D.pick(strict & G[b + " 전체"]), 5, m, None))
    for g, p in P.items():
        ms = ["US" if g.startswith("미장") else "KR"] if g[0] in "미국" else ["US", "KR"]
        for m in ms: cells.append((f"고른 칸 {g}" + ("" if len(ms) == 1 else f" {m}"), D.pick(mask(D, tuple(p["key"])) & G[g] & (D.mk == m)), HOLD[p["q"]], m, p["key"]))
    if D.fresh:
        print("\n■ 미사용 자료 판정"); V = out["판정"] = {}; ps = []
        for g, p in [("엄격형 미장", None), ("엄격형 국장", None), *P.items()]:
            gm = G[g.replace("엄격형 ", "") + " 전체"] if p is None else G[g]; i = D.pick((strict if p is None else mask(D, tuple(p["key"]))) & gm); q = 1 if p is None else p["q"]; pp = {k: v for k, v in per.items() if (gm & v).any()}; v = {pn: X.summ(D, i[pm[i]], q) for pn, pm in pp.items()}; al = X.summ(D, i, q); need = ["㉯"] if g in ("일반 ETF", "레버리지") else ["㉮", "㉯"]; ok = all(x in v for x in need) and all(s.get("n", 0) >= 30 and s["avg"] > 0 and s["ix"] > 0 and s["ix2"] > 0 and s["same"] > 0 for s in v.values()); pv = X.pval(al.get("t_ix", np.nan)); V[g] = {"parts": v, "all": al, "ok": bool(ok), "p": pv}; ps.append((g, pv, p is not None))
            print(f"  {g} {'(' + p['name'] + ')' if p else ''}"); [print(line("   " + pn, s)) for pn, s in v.items()]; print(line("   합", al), "→ 네 가지 모두 플러스" if ok else "→ 못 넘음")
        q = sorted([x for x in ps if x[2]], key=lambda x: x[1] if x[1] == x[1] else 9); r = 0.
        for k, (g, pv, _) in enumerate(q): r = max(r, min(1, pv * (len(q) - k))); V[g]["holm"] = r
        for g, v in V.items(): v["pass"] = bool(v["ok"] and v.get("holm", v["p"]) < .05); print(f"  판정 {g}: p {v['p']:.4f} · 보정 {v.get('holm', v['p']):.4f} → {'통과' if v['pass'] else '통과 못 함'}")
    if "E" in a.part: partE(D, G, [(n, i, h) for n, i, h, m, k in cells], out)
    if "F" in a.part: partF(D, [(n, i, h, m) for n, i, h, m, k in cells], out, [(2016, 2026)] if not D.fresh else [(2016, 2026), (2007, 2015)])
    if "G" in a.part: partG(D, G, [(n, k, h, m) for n, i, h, m, k in cells if "ETF" not in n and "레버" not in n], out)
    f = lambda o: None if isinstance(o, float) and o != o else round(o, 6) if isinstance(o, float) else o; clean = lambda o: {str(k): clean(v) for k, v in o.items()} if isinstance(o, dict) else [clean(v) for v in o] if isinstance(o, (list, tuple)) else f(float(o)) if isinstance(o, (np.floating, float)) else int(o) if isinstance(o, (np.integer,)) else bool(o) if isinstance(o, np.bool_) else o
    s = json.dumps(clean(out), ensure_ascii=False); open(os.path.join(a.out, "lab.json"), "w").write(s); z = base64.b64encode(gzip.compress(s.encode(), 9)).decode(); print(f"\n{time.time() - t0:.0f}초 · 결과 {len(z)}자"); print("@@IX" + z + "@@")


def check(D, G):
    """§9 도구 시험 2~6."""
    ok = []; c = D.c
    # 3. 손으로 만든 가격
    n = 90; d = np.array([20240101 + i for i in range(n)]); O = np.full(n, 100.); C = np.full(n, 100.); H = np.full(n, 100.5); L = np.full(n, 99.5); z = {"t": "X", "m": "US", "kind": "일반", "day": d, "O": O, "H": H, "L": L, "C": C, "tv": np.ones(n, bool), "bad": np.zeros(n, bool), "mult": np.ones(n), "cap": np.full(n, np.nan), "ma20": np.full(n, 99.), "hi60": np.full(n, 104.)}
    H[13] = 106; C[16] = 108; f = (1 - .0012 - .0000206) / 1.0012; a = X.trade(z, 10, 5); b = X.trade(z, 10, 5, "단계"); r = X.trade(z, 10, 5, "저항선"); z["ma20"][30:] = 101; e = X.trade(z, 10, 5, "추세")
    t3 = [a[0] == [(16, 108., 1., "기간 끝")] and abs(a[1] - (1.08 * f - 1)) < 1e-9, [(x[0], round(x[1], 6)) for x in b[0]] == [(13, 103.), (13, 105.), (16, 108.)] or [(x[0], round(x[1], 6)) for x in b[0]] == [(13, 103.), (13, 105.), (16, 107.)], [(x[0], x[1], x[2]) for x in r[0]] == [(13, 104., .5), (16, 108., .5)], [(x[0], x[3]) for x in e[0]] == [(31, "20일선 이탈")]]; ok.append(all(t3)); print("[시험 3] 손계산과 같은가", t3, a, b, r, e)
    # 적중률 손계산: 한 종목을 골라 느린 방법으로 다시 센다
    bad = tot = 0; rng = np.random.default_rng(1)
    for t in rng.choice(D.names, 25, replace=False):
        z = D.S[t]; hb, h5, n5, pk = X.hits(z); s = z["sig"]; C_ = z["C"].astype(float); cb = np.cumsum(z["bad"])
        for i in rng.integers(300, len(C_), 6) if len(C_) > 320 else []:
            for N in (10, 15, 30):
                best = -1
                for q in (1, 2, 3):
                    for b_, h in enumerate(X.HIT):
                        w = l = m = 0
                        for j in range(i - h + 1):
                            if s[j, 0] == 5 and s[j, 10] == 0 and s[j, 3] >= q and not (int(s[j, 11]) >> b_) & 1 and cb[j + h] == cb[j]: r_ = C_[j + h] / C_[j] - 1; m += 1; w += r_ > .01; l += r_ < -.01
                        if m >= N and w + l: best = max(best, int(np.floor(100 * w / (w + l) + .5)))
                tot += 1; bad += best != int(hb[N][i])
    ok.append(bad == 0); print(f"[시험 적중률] 느린 방법과 비교 {tot}칸 · 다름 {bad}")
    # 4. 우연한 신호: 종목마다 신호를 민 뒤 고르고, 다른 반쪽 종목에서 확인해 넘는 비율
    odd = (c["tid"] % 2 == 1); hit = sel = 0; A = {g: m & ~odd for g, m in G.items()}; Bm = {g: m & odd for g, m in G.items()}
    for k in range(12):
        E = shift(D, np.random.default_rng(100 + k)); o = {}; P = partC(E, A, o, nsim=0 or 250, quiet=True, slots=["미장 전체", "국장 전체"])
        for g, p in P.items(): sel += 1; s = X.summ(E, E.pick(mask(E, tuple(p["key"])) & Bm[g]), p["q"]); hit += bool(s.get("n", 0) >= 30 and s["avg"] > 0 and s["ix"] > 0 and s["ix2"] > 0 and s["same"] > 0 and X.pval(s["t_ix"]) < .05)
    print(f"[시험 4] 우연한 신호: 고른 칸 {sel} · 확인까지 넘은 것 {hit}"); ok.append(hit <= 2)
    # 5. 심어 둔 효과: 사례가 충분한 칸 하나에만 3%p를 더하면, 고른 칸의 사례가 주로 그 칸에서 나오는가
    E = X.Tab.__new__(X.Tab); E.__dict__.update(D.__dict__); key = (1, 2, 3, 0, 0, 0); m = mask(D, key); E.y = {k: np.where(m[:, None], v + .03, v).astype(np.float32) for k, v in D.y.items()}; P = partC(E, G, {}, nsim=250, quiet=True, slots=["미장 전체"]); p = P.get("미장 전체"); i = E.pick(mask(E, tuple(p["key"])) & G["미장 전체"]) if p else np.zeros(0, int); sh = float(m[i].mean()) if len(i) else 0.; base = float(m[G["미장 전체"]].mean()); print(f"[시험 5] 심어 둔 칸 {cname(key, 1)} → 찾은 칸 {p and p['name']} · 심은 사례 비율 {sh:.0%}(전체에서는 {base:.0%}) · 우연 {p and p['chance']}"); ok.append(sh >= .6)
    # 6. 장부
    i = D.pick((c["age"] <= 0) & (c["T"] > 0) & G["미장 전체"]); a = X.account(D, i, 5, "단계", "US"); ok.append(abs(a["장부"]) < 1); print("[시험 6] 장부 차이", a["장부"], "거래", a["거래"]); q = np.isfinite(D.y["net"][i, 1]); u = i[q][:400]; df = [abs(X.trade(D.S[D.names[c["tid"][r]]], int(c["i"][r]), 5)[1] - D.y["net"][r, 1]) for r in u if X.trade(D.S[D.names[c["tid"][r]]], int(c["i"][r]), 5)]; ok.append(max(df) < 1e-5); print("[시험 7] 두 가지 계산이 같은가 — 최대 차이", max(df), len(df))
    # 2. 화면과 비교: 마지막 날 관심종목
    try:
        S = json.load(open(os.environ.get("IX_SCREEN", "/tmp/ix-screen.json"))); dif = n = 0
        for t, v in S.items():
            z = D.S.get(t)
            if z is None or int(z["day"][-1]) != v["d"]: continue
            s = z["sig"][-1]; n += 1; e = [s[0] == v["grade"], (s[4] > 0) == v["cdl"], (s[5] > 0) == v["up"]]; dif += not all(e)
            if not all(e): print("   다름", t, s[:7].tolist(), v)
        print(f"[시험 2] 화면 함수와 비교 {n}종목 · 다름 {dif}"); ok.append(n > 50 and dif <= n * .03)
    except FileNotFoundError: print("[시험 2] 건너뜀(화면 값 없음)")
    print("도구 시험", "모두 통과" if all(ok) else f"실패 {ok}"); sys.exit(0 if all(ok) else 1)


if __name__ == "__main__": main()
