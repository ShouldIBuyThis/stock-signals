#!/usr/bin/env python3
"""차등 자금 배분 연구 — 정액 vs 신호마다 다른 금액(읽기 전용). 기준: docs/2026-12-31-allocation-prereg.md

신호·적중률·비용은 tools/ix-lib.py가 읽은 사이트 값 그대로다. 변동폭과 호가 단위는 tools/po-lab.py를 쓴다. 기존 로봇의 파일은 읽지도 쓰지도 않는다.
사용: 실행 python tools/al-lab.py --tab a/tab.pkl b/tab.pkl [--uni 40 --shuf 200]
      시험 python tools/al-lab.py --selftest

금액 단위는 모두 만 원. 문서에 없는 세부는 결과를 보기 전에 여기서 이렇게 정했다.
- 분할: 익절되면 남은 추가 매수 주문은 거둔다. 지정가는 한 호가 더 내려가야(올라가야) 체결된 것으로 본다. 익절 기준 평균가는 같은 돈 반씩 산 평균이다.
- 산 뒤 22거래일이 자료에 없으면 그 신호는 모든 규칙에서 똑같이 뺀다. 계좌는 마지막 매매가 끝날 때까지 돌린다.
- 과거 성과 비례(A4)는 관심종목이 아닌 전체 종목에서 신호일보다 앞선 날짜에 끝난 매매만 쓴다.
"""
import argparse
import hashlib
import importlib.util
import json
import multiprocessing as mp
import os
import pickle
import sys
import time

import numpy as np

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
_s = importlib.util.spec_from_file_location("pol", os.path.join(ROOT, "tools/po-lab.py")); P = importlib.util.module_from_spec(_s); sys.modules["pol"] = P; _s.loader.exec_module(P); X = P.X

SEED, FX, DAYS = 5000., 1333.4, 22
CELL = np.array([0., 200, 400, 700, 1000]); LO, HI = 200., 1000.
ARM = ["A1 등급만", "A2 등급+조건", "A3 엄격", "A4 과거 성과 비례", "A5 위험 똑같이"]; MET = ["단순", "분할"]; PER = P.PER
SECCAP, LEVCAP, RISK = 1500., 1000., 50.
NM = 11                                             # 정액 500 · 규칙 다섯 · 같은 평균 정액 다섯


def weak(ix):
    """지수가 200일선 아래이고 60일 수익이 마이너스인 날."""
    c = np.asarray(ix["C"], float); s = np.r_[0, np.cumsum(c)]; n = len(c); o = np.zeros(n, bool); k = np.arange(199, n); o[k] = (c[k] < (s[k + 1] - s[k - 199]) / 200) & (c[k] < c[k - 60]); return o


def split(o, h, l, tv, a, tk):
    """분할매매를 첫 매수가 = 1로 놓고 하루씩 따라간다. (추가 매수 날·값, 익절 날·값) 없으면 -1·빈칸."""
    n = len(a); L = np.floor((1 - a) / tk + 1e-6) * tk; can = L > 0; add, tp = np.full(n, -1), np.full(n, -1); ap, pp = np.full(n, np.nan), np.full(n, np.nan)
    for d in range(20):
        new = np.zeros(n, bool)
        if d < 5:
            w = (add < 0) & (tp < 0) & can & tv[:, d]; op = w & (d > 0) & (o[:, d] > 0) & (o[:, d] <= L); th = w & ~op & (l[:, d] <= L - tk * .999); new = op | th; ap = np.where(op, o[:, d], np.where(th, L, ap)); add[new] = d
        avg = np.where(add >= 0, 2 / (1 + 1 / np.where(add >= 0, ap, 1)), 1.); T = np.ceil((avg + 1.5 * a) / tk - 1e-6) * tk; w = (tp < 0) & ~new & tv[:, d]; op = w & (d > 0) & (o[:, d] >= T); th = w & ~op & (h[:, d] >= T + tk * .999); pp = np.where(op, o[:, d], np.where(th, T, pp)); tp[op | th] = d
    return add, ap, tp, pp


def events(t, z, S, bulb, wk):
    n = len(z["day"])
    if n < 90: return None
    f = S.feat(z, bulb, {}); top = np.where(f["gold1"] > 0, 4, np.clip(f["tier1"], 0, 3)).astype(int); O, H, L, C = (z[k].astype(float) for k in "OHLC"); atr, tk = P.levels(z)[1], P.tick(z); cb, cs = X.cost(z); bad = np.cumsum(z["bad"]); _, w, ok, x = X.forward(z)
    i = np.flatnonzero(f["st"] & np.isfinite(w[:, 3])); q = x[i, 3].astype(int); cnt = np.bincount(q, minlength=n).cumsum(); sm = np.bincount(q, w[i, 3], minlength=n).cumsum()     # 그날까지 끝난 강한매수 10거래일 매매
    pick = [np.c_[j, np.full(len(j), g)] for g in P.GRADE for j in [np.flatnonzero(X.newon(top == g) & f["el"])]]; a = np.concatenate(pick); i, q = a[:, 0], a[:, 1]
    k = (i >= 60) & (i + DAYS < n); i, q = i[k], q[k]; k = ok[i] & np.isfinite(atr[i]) & (atr[i] > 0) & ((bad[i + DAYS] - bad[np.maximum(i - 20, 0)]) == 0); i, q = i[k], q[k]
    if not len(i): return None
    e = i + 1; j = e[:, None] + np.arange(DAYS); Oe = O[e][:, None]; o, h, l, c = (v[j] / Oe for v in (O, H, L, C)); pc = np.r_[np.nan, C[:-1]]
    with np.errstate(invalid="ignore"): dn = C <= pc * (1 - X.limit(z))
    r = np.arange(len(i)); D = {}
    for m, hd in enumerate((10, 20)):                # 정한 날 종가에 판다. 하한가로 끝나면 다음 날 시가
        late = dn[j[:, hd]]; xi = hd + late; D[f"xi{m}"], D[f"xp{m}"], D[f"xc{m}"] = xi, np.where(late, o[:, hd + 1], c[:, hd]), cs[j[r, xi]]
    D["add"], D["ap"], D["tp"], D["pp"] = split(o, h, l, z["tv"][j], atr[i] / Oe[:, 0], tk[i] / Oe[:, 0]); D["tc"] = cs[j[r, np.maximum(D["tp"], 0)]]; b = 1 + cb[e]
    ix = S.ix[X.IXN[z["m"]][0]]; kk = np.searchsorted(ix["day"], z["day"][i], side="right") - 1; h5 = f["h5_15"][i]; smp = (h5 >= 0) & (cnt[i] >= 15); g = 3 if z["kind"] == "레버리지" else 2 if z["kind"] != "주식" else 0 if z["m"] == "US" else 1
    D["r0"] = D["xp0"] * (1 - D["xc0"]) / b - 1; s1 = .5 / b; s2 = np.where(D["add"] >= 0, .5 / b / np.where(D["add"] >= 0, D["ap"], 1), 0); sh = s1 + s2; hv = np.where(D["tp"] >= 0, sh / 2, 0)
    D["r1"] = hv * np.nan_to_num(D["pp"]) * (1 - D["tc"]) + (sh - hv) * D["xp1"] * (1 - D["xc1"]) - .5 - .5 * (D["add"] >= 0)
    D.update(g=np.full(len(i), g), us=np.full(len(i), z["m"] == "US"), grade=q, day=z["day"][i], buy=z["day"][e], hit=np.where(smp, h5, -1), past=np.where(smp, sm[i] / np.maximum(cnt[i], 1), np.nan), smp=smp, cross=f["K"][i] | f["T"][i], weak=np.where(kk >= 0, wk[z["m"]][np.maximum(kk, 0)], False), risk=2 * atr[i] / C[i], P=O[e] * z["mult"][e] * (FX if z["m"] == "US" else 1) / 1e4, b=b, win=z["day"][j], c=c)
    assert np.allclose(D["r0"], w[i, 3], atol=1e-6), "단순 매매 수익이 공용 함수와 다르다"
    return D


def build(tabs):
    """표 여러 개 → 신호 한 표. 같은 종목이 두 표에 있으면 신호가 많은 쪽을 쓴다. 한 표에서라도 관심종목이면 관심종목이다."""
    best, watch, meta = {}, set(), {}
    for T in tabs:
        S = X.Tab.__new__(X.Tab); S.ix, S.top = T["index"], {}; bulb = {d: v[1] for d, v in T["qt"].items()}; wk = {m: weak(T["index"][X.IXN[m][0]]) for m in X.IXN}
        for t, z in T["S"].items():
            if z["watch"]: watch.add(t)
            D = events(t, z, S, bulb, wk)
            if D is not None and (t not in best or len(D["day"]) > len(best[t]["day"])): best[t] = D; meta[t] = z["sector"] or ""
    names = sorted(best); sec = sorted(set(meta.values()) - {""}); E = {k: np.concatenate([best[t][k] for t in names]) for k in next(iter(best.values()))}; n = [len(best[t]["day"]) for t in names]
    E["tid"] = np.repeat(np.arange(len(names)), n); E["sec"] = np.repeat([sec.index(meta[t]) if meta[t] else -1 for t in names], n); E["key"] = np.repeat([int(hashlib.sha1(t.encode()).hexdigest()[:12], 16) for t in names], n)
    N = {"names": names, "g": np.array([best[t]["g"][0] for t in names]), "watch": np.array([t in watch for t in names]), "nsec": len(sec)}; N["ew"] = N["watch"][E["tid"]]; return E, N


def amounts(E, pool):
    """규칙 다섯의 금액(만 원, 한도 전 쏠림 제외). (신호 수 × 5) — A4는 매매법마다 달라 (단순, 분할) 두 벌."""
    n = len(E["day"]); a1 = CELL[E["grade"]]; up = E["smp"] & (E["hit"] >= 60) & (E["past"] > 0); down = E["smp"] & ((E["hit"] < 50) | (E["past"] <= 0)); lev = E["g"] == 3
    a2 = CELL[np.clip(E["grade"] + up.astype(int) - down + E["cross"] - E["weak"], 0, 4)]; top = np.where(E["smp"], HI, 400.); top = np.minimum(np.where(lev, 400., top), RISK / E["risk"]); a2 = np.minimum(a2, top); a2 = np.where(a2 >= LO, a2, 0); a3 = np.where(E["smp"] & ~down & E["cross"], a2, 0)
    a5 = np.clip(RISK / E["risk"], 0, HI); a5 = np.where(a5 >= LO, a5, 0); out = []
    for m in range(2):
        a4 = np.zeros(n); end = E["win"][np.arange(n), E[f"xi{m}"]]
        for g in range(4):
            for q in P.GRADE:
                i = np.flatnonzero((E["g"] == g) & (E["grade"] == q)); p = i[pool[i]]
                if not len(p): continue
                p = p[np.argsort(end[p], kind="stable")]; r = E[f"r{m}"][p]; k = np.searchsorted(end[p], E["day"][i], side="left"); s, s2 = np.r_[0, np.cumsum(r)], np.r_[0, np.cumsum(r * r)]; c = np.maximum(k, 1); mu = s[k] / c; v = s2[k] / c - mu * mu; a4[i] = np.where((k >= 100) & (v > 0), .5 * mu / np.where(v > 0, v, 1) * SEED, 0)
        a4 = np.minimum(a4, HI); a4 = np.where(a4 >= LO, a4, 0); out.append(np.c_[a1, a2, a3, a4, a5])
    return out


def order(E, i): return i[np.lexsort((E["key"][i], -np.where(E["smp"][i], E["hit"][i], -1), -E["grade"][i], E["buy"][i]))]


def sim(E, ev, amt, cap, m, nsec, main=NM):
    """계좌 여러 개를 한꺼번에. amt (계좌 × 신호) · cap 쏠림 한도를 쓰는 계좌. 판 돈은 다음 날부터 쓴다."""
    S, N = amt.shape; win = E["win"][ev]; U = np.unique(win); ui = np.searchsorted(U, win); D = len(U) + 2; cash = np.full(S, SEED); credit, flow, val = (np.zeros((D, S)) for _ in range(3)); held = {}; use = np.zeros((nsec + 1, S)); rel = {}; cur = -1; low = SEED; fr = 1. if m == 0 else .5; pnl = np.full((main, N), np.nan); paid = np.zeros((main, N)); anycap = cap.any()
    G = {k: E[k][ev] for k in ("tid", "sec", "g", "P", "b", "c", "add", "ap", "tp", "pp", "tc", f"xi{m}", f"xp{m}", f"xc{m}")}
    for k in range(N):
        e = ui[k, 0]
        while cur < e:
            cur += 1; cash += credit[cur]
            for s, v in rel.pop(cur, ()): use[s] -= v
        a = np.minimum(amt[:, k], cash); sec = [s for s in ((G["sec"][k],) if G["sec"][k] >= 0 else ()) + ((nsec,) if G["g"][k] == 3 else ())]
        if anycap:
            for s in sec: a = np.where(cap, np.minimum(a, (LEVCAP if s == nsec else SECCAP) - use[s]), a)
        hd = held.get(G["tid"][k]); ok = a >= LO - 1e-9
        if hd is not None: ok &= hd < e
        H = a * fr; px = G["P"][k] * G["b"][k]; s1 = np.floor(H / px + 1e-9); ok &= s1 >= 1
        if not ok.any(): continue
        s1 = s1 * ok; out = s1 * px; cash -= out; flow[e] -= out; p, rest, gain, spent = G["P"][k], s1, -out, out.copy(); c, u = G["c"][k], ui[k]; x = int(G[f"xi{m}"][k]); ux = u[x]; idx = np.searchsorted(u, np.arange(e, ux), side="right") - 1; rt = c[idx] * p; ut = e
        if m:
            R = H * ok; cash -= R; ad, tp = int(G["add"][k]), int(G["tp"][k])
            if ad >= 0:
                q = G["ap"][k] * px; s2 = np.floor(R / q + 1e-9); o2 = s2 * q; ua = u[ad]; val[e:ua] += np.multiply.outer(rt[:ua - e], rest); ut = ua; rest = rest + s2; flow[ua] -= o2; credit[ua + 1] += R - o2; gain = gain - o2; spent += o2
            else: credit[u[tp if 0 <= tp < 5 else 4] + 1] += R
            if tp >= 0:
                q = np.floor(rest / 2); y = q * p * G["pp"][k] * (1 - G["tc"][k]); up = u[tp]; val[ut:up] += np.multiply.outer(rt[ut - e:up - e], rest); ut = up; rest = rest - q; flow[up] += y; credit[up + 1] += y; gain = gain + y
        val[ut:ux] += np.multiply.outer(rt[ut - e:], rest); y = rest * p * G[f"xp{m}"][k] * (1 - G[f"xc{m}"][k]); flow[ux] += y; credit[ux + 1] += y; gain = gain + y
        if hd is None: hd = held[G["tid"][k]] = np.full(S, -1)
        hd[ok] = ux; low = min(low, cash.min())
        if anycap:
            for s in sec: v = np.where(cap & ok, a, 0); use[s] += v; rel.setdefault(ux + 1, []).append((s, v))
        o = ok[:main]; pnl[:main, k][o] = gain[:main][o]; paid[:main, k][o] = spent[:main][o]
    assert low > -1e-6, f"현금이 마이너스가 됐다 {low}"
    eq = SEED + np.cumsum(flow[:-1], 0) + val[:-1]; pk = np.maximum(np.maximum.accumulate(eq, 0), SEED); R = {"ret": eq[-1] / SEED - 1, "mdd": (1 - eq / pk).max(0), "cash": 1 - (val[:-1, :main] / eq[:, :main]).mean(0), "eq": eq[:, :main], "U": U, "pnl": np.nansum(pnl, 1)}
    w, n = pnl > 0, np.isfinite(pnl).sum(1); y = np.nan_to_num(pnl); g, l = np.where(y > 0, y, 0).sum(1), -np.where(y < 0, y, 0).sum(1); nw, nl = w.sum(1), (y < 0).sum(1)
    with np.errstate(invalid="ignore", divide="ignore"): R.update(n=n, win=nw / n, pf=g / l, rr=(g / nw) / (l / nl), worst=y.min(1), avg=paid.sum(1) / n)
    return R


def curve(R, months):
    """달 마지막 날 자산 ÷ 시드. 마지막 칸은 모든 매매가 끝난 뒤다."""
    ym = R["U"] // 100; k = np.searchsorted(ym, months, side="right") - 1; return np.where(k[:, None] >= 0, R["eq"][np.maximum(k, 0)] / SEED, 1.)


def mixed(R, q, k):
    """참고용: 정액 계좌의 일부를 처음부터 현금으로 떼어 평균 현금 비중을 규칙 q와 똑같이 맞췄을 때의 수익·낙폭. k가 없으면 같은 평균 정액."""
    k = q + 5 if k is None else k; w = min(1., (1 - R["cash"][q]) / max(1 - R["cash"][k], 1e-9)); e = SEED * (1 - w) + w * R["eq"][:, k]; pk = np.maximum(np.maximum.accumulate(e), SEED); return float(e[-1] / SEED - 1), float((1 - e / pk).max())


_G = {}


def job(a):
    u, per, m = a; E, N, A, flat, uni, shuf = (_G[k] for k in ("E", "N", "A", "flat", "uni", "shuf")); d0, d1 = PER[per]; pickd = np.zeros(len(N["names"]), bool); pickd[uni[u]] = True; ev = order(E, np.flatnonzero(pickd[E["tid"]] & (E["day"] >= d0) & (E["day"] <= d1))); B = A[m][ev].T; n = len(ev)
    rg = np.random.default_rng([_G["seed"], u, list(PER).index(per), m]); rows = [np.full((1, n), 500.), B, np.repeat(flat[m][:, None], n, 1)]
    for q in range(5): rows.append(np.stack([B[q][rg.permutation(n)] for _ in range(shuf)]) if shuf else np.zeros((0, n)))
    amt = np.concatenate(rows); cap = np.zeros(len(amt), bool); cap[[2, 3]] = True; cap[NM + shuf:NM + 3 * shuf] = True; R = sim(E, ev, amt, cap, m, N["nsec"]); mo = np.array([y * 100 + k for y in range(d0 // 10000, d1 // 10000 + 1) for k in range(1, 13)] + [(d1 // 10000 + 1) * 100 + 1]); o = {k: np.asarray(R[k])[:NM].tolist() for k in ("ret", "mdd", "cash", "n", "win", "pf", "rr", "worst", "avg")}
    o["mix"] = [[mixed(R, 1 + q, k) for q in range(5)] for k in (0, None)]; o["sr"], o["sm"] = R["ret"][NM:].reshape(5, shuf), R["mdd"][NM:].reshape(5, shuf); o["cv"] = curve(R, mo); o["ev"] = n; return a, o


def perwon(E, A, i, seed=5, n=2000):
    """계좌 제한 없이 모든 신호에 넣었을 때 금액 가중 평균 − 단순 평균, 날짜 묶음 다시 뽑기."""
    u, inv = np.unique(E["day"][i], return_inverse=True); b = lambda v: np.bincount(inv, v, len(u)); rg = np.random.default_rng(seed); W = rg.multinomial(len(u), np.full(len(u), 1 / len(u)), n).astype(float); out = []
    for m in range(2):
        r = E[f"r{m}"][i]; sr, sn = b(r), b(np.ones(len(i)))
        for q in range(5):
            a = A[m][i, q]; sa, sar = b(a), b(a * r); f = lambda w: (w @ sar) / np.maximum(w @ sa, 1e-9) - (w @ sr) / (w @ sn); d = f(np.ones(len(u))); x = f(W); out.append((float(d), float((1 + (x <= 0).sum()) / (n + 1)), float((a > 0).mean())))
    return out


def study(E, N, nu=40, shuf=200, procs=4, seed=20261231):
    pool = ~N["ew"]; A = amounts(E, pool); rg = np.random.default_rng(seed); cnt = [int((N["watch"] & (N["g"] == g)).sum()) for g in range(4)]; can = [np.flatnonzero(~N["watch"] & (N["g"] == g)) for g in range(4)]; assert all(len(c) >= k for c, k in zip(can, cnt)), ("뽑을 종목이 모자란다", cnt, [len(c) for c in can])
    uni = [np.concatenate([rg.choice(c, k, replace=False) for c, k in zip(can, cnt)]) for _ in range(nu)]; d0, d1 = PER["고르기"]; sel = np.concatenate([np.flatnonzero(np.isin(E["tid"], u) & (E["day"] >= d0) & (E["day"] <= d1)) for u in uni]); mean = lambda a: float(a[a > 0].mean()) if (a > 0).any() else 500.; flat = [np.array([max(LO, round(mean(A[m][sel, q]) / 50) * 50) for q in range(5)]) for m in range(2)]
    _G.update(E=E, N=N, A=A, flat=flat, uni=uni, shuf=shuf, seed=seed); J = [(u, p, m) for u in range(nu) for p in PER for m in range(2)]
    if procs > 1:
        with mp.get_context("fork").Pool(procs) as po: L = dict(po.imap_unordered(job, J, chunksize=2))
    else: L = dict(map(job, J))
    R = {"watch": cnt, "pool": [len(c) for c in can], "flat": [f.tolist() for f in flat], "sum": {}, "curve": {}, "test": [], "ref": {}}; md = lambda v: float(np.nanmedian(v)) if np.isfinite(np.asarray(v, float)).any() else float("nan")
    for m in range(2):
        for p in PER:
            o = [L[(u, p, m)] for u in range(nu)]; R["sum"][f"{MET[m]}|{p}"] = {k: [round(md([x[k][q] for x in o]), 4) for q in range(NM)] for k in ("ret", "mdd", "cash", "n", "win", "pf", "rr", "avg")} | {"worst": [round(min(x["worst"][q] for x in o), 1) for q in range(NM)], "ev": md([x["ev"] for x in o]), "lo": [round(float(np.percentile([x["ret"][q] for x in o], 10)), 4) for q in range(NM)], "hi": [round(float(np.percentile([x["ret"][q] for x in o], 90)), 4) for q in range(NM)], "beat500": [round(float(np.mean([x["ret"][q] > x["ret"][0] for x in o])), 3) for q in range(NM)]}
            R["curve"][f"{MET[m]}|{p}"] = np.round(np.median([x["cv"][:, :6] for x in o], 0), 4).T.tolist()
    pw = {p: perwon(E, A, np.flatnonzero(pool & (E["day"] >= a) & (E["day"] <= b))) for p, (a, b) in PER.items()}; pw["전체"] = perwon(E, A, np.flatnonzero(pool & (E["day"] >= PER["고르기"][0])))
    for m in range(2):
        for q in range(5):
            t = {"arm": ARM[q], "met": MET[m], "flat": flat[m][q], "use": round(pw["전체"][m * 5 + q][2], 3)}; g, k, ok1, ok2 = 1 + q, 6 + q, True, True
            for p in PER:
                o = [L[(u, p, m)] for u in range(nu)]; r, rf, d, df = (np.array([x[a][b] for x in o]) for a, b in (("ret", g), ("ret", k), ("mdd", g), ("mdd", k))); t[p] = {"ret": md(r), "flat": md(rf), "beat": float((r > rf).mean()), "mdd": md(d), "fmdd": md(df), "won": pw[p][m * 5 + q][0]}; v = t[p]; ok1 &= v["ret"] > v["flat"] and v["beat"] >= .6 and v["mdd"] <= v["fmdd"] + .02 and v["won"] > 0; ok2 &= v["mdd"] <= v["fmdd"] - .03 and v["ret"] >= v["flat"] - .02
            if shuf:
                ob = lambda key, j: np.mean([L[(u, p, m)][key][j] for u in range(nu) for p in PER]); sh = lambda key: np.mean([L[(u, p, m)][key][q] for u in range(nu) for p in PER], 0); a, b = ob("ret", g), sh("sr"); c, e = ob("mdd", g), sh("sm"); t["pr"], t["pm"] = float((1 + (b >= a - 1e-12).sum()) / (shuf + 1)), float((1 + (e <= c + 1e-12).sum()) / (shuf + 1)); t["sh"] = [float(a), float(b.mean()), float(c), float(e.mean())]
            else: t["pr"] = t["pm"] = 1.
            t["pw"] = pw["전체"][m * 5 + q][:2]; t["ok1"], t["ok2"] = bool(ok1 and t["pw"][1] < .05), bool(ok2); R["test"].append(t)
    for k in ("pr", "pm"):
        for t, h in zip(R["test"], P.holm([t[k] for t in R["test"]])): t["h" + k] = float(h)
    for t in R["test"]: t["수익 개선"], t["위험 개선"] = t["ok1"] and t["hpr"] < .05, t["ok2"] and t["hpm"] < .05
    # 참고: 지금 관심종목 · 한국만 · 미국만 · 황금신호만 (판정에 쓰지 않는다)
    w = np.flatnonzero(N["watch"])
    for p, (a, b) in PER.items():
        for m in range(2):
            t = (E["day"] >= a) & (E["day"] <= b); run = lambda s: (lambda ev: sim(E, order(E, ev), np.concatenate([np.full((1, len(ev)), 500.), A[m][order(E, ev)].T]), np.array([0, 0, 1, 1, 0, 0], bool), m, N["nsec"], 6))(np.flatnonzero(s)); z = {"관심종목": [run(t & N["ew"])]}
            for nm, f in (("한국만", ~E["us"]), ("미국만", E["us"]), ("황금만", E["grade"] == 4)): z[nm] = [run(t & f & np.isin(E["tid"], u)) for u in uni]
            R["ref"][f"{MET[m]}|{p}"] = {nm: {k: [round(md([x[k][q] for x in v]), 4) for q in range(6)] for k in ("ret", "mdd", "n", "cash", "win")} for nm, v in z.items()}
    R["mix"] = {}
    for m in range(2):
        for p in PER:
            o = [L[(u, p, m)] for u in range(nu)]
            for a, nm in enumerate(("정액 500", "같은 평균 정액")): x = np.array([v["mix"][a] for v in o]); r, d = np.array([v["ret"][1:6] for v in o]), np.array([v["mdd"][1:6] for v in o]); R["mix"][f"{MET[m]}|{p}|{nm}"] = {"ret": np.median(x[:, :, 0], 0).round(4).tolist(), "mdd": np.median(x[:, :, 1], 0).round(4).tolist(), "rbeat": (r > x[:, :, 0]).mean(0).round(3).tolist(), "dbeat": (d < x[:, :, 1]).mean(0).round(3).tolist()}
    return R, A


def show(R, E, N, A):
    pc = lambda v: f"{v * 100:+.1f}"; print("관심종목 구성(미국 주식·한국 주식·1배 ETF·레버리지)", R["watch"], "· 뽑을 수 있는 종목", R["pool"]); pool = ~N["ew"]
    print("신호 수", {f"{P.GRP[g]}·{P.GRADE[q]}": int((pool & (E["g"] == g) & (E["grade"] == q)).sum()) for g in range(4) for q in (4, 3, 2, 1)}); print("표본 15건 이상", f"{E['smp'][pool].mean() * 100:.0f}%", "· 교차", f"{E['cross'][pool].mean() * 100:.0f}%", "· 약한 시장", f"{E['weak'][pool].mean() * 100:.0f}%")
    for q in range(5): print(ARM[q], "투자한 비율", [f"{(A[m][pool, q] > 0).mean() * 100:.0f}%" for m in range(2)], "신호별 평균 금액(황금·기회·정밀·매수)", [round(float(A[0][pool & (E["grade"] == k), q].mean())) for k in (4, 3, 2, 1)], "같은 평균 정액", [int(R["flat"][m][q]) for m in range(2)])
    lab = ["정액 500"] + ARM + [f"정액(={a[:2]} 평균)" for a in ARM]
    for k, s in R["sum"].items():
        print(f"\n== {k} · 신호 가운데값 {s['ev']:.0f}건 (40묶음 가운데값)"); print("규칙 | 수익률 | 하위10~상위10% | 낙폭 | 승률 | 손익비 | 이익÷손실 | 현금 | 거래 | 건당 산 돈 | 한 건 최대 손실(만) | 정액500 이긴 묶음")
        for q in range(NM): print(lab[q], "|", pc(s["ret"][q]), "|", pc(s["lo"][q]) + "~" + pc(s["hi"][q]), "|", f"{s['mdd'][q] * 100:.1f} | {s['win'][q] * 100:.1f} | {s['rr'][q]:.2f} | {s['pf'][q]:.2f} | {s['cash'][q] * 100:.0f}% | {s['n'][q]:.0f} | {s['avg'][q]:.0f} | {s['worst'][q]:.0f} | {s['beat500'][q] * 100:.0f}%")
    print("\n== 판정 (같은 평균 정액 · 섞기 · 1원당)")
    for t in R["test"]:
        print(t["met"], t["arm"], f"| 정액 {t['flat']:.0f}", *(f"| {p}: 수익 {pc(t[p]['ret'])} vs {pc(t[p]['flat'])} 이긴 {t[p]['beat'] * 100:.0f}% 낙폭 {t[p]['mdd'] * 100:.1f} vs {t[p]['fmdd'] * 100:.1f} 1원당 {t[p]['won'] * 100:+.3f}%p" for p in PER), f"| 1원당 합 {t['pw'][0] * 100:+.3f}%p p {t['pw'][1]:.4f} | 섞기 수익 p {t['pr']:.4f}→{t['hpr']:.3f} 낙폭 p {t['pm']:.4f}→{t['hpm']:.3f}", "| 섞기 평균", [round(v * 100, 1) for v in t.get("sh", [])], "| 수익 개선", "통과" if t["수익 개선"] else "미통과", "· 위험 개선", "통과" if t["위험 개선"] else "미통과")
    print("\n== 참고(판정에 쓰지 않음) 정액500·A1~A5")
    for k, v in R["ref"].items():
        for nm, s in v.items(): print(k, nm, "수익", [pc(x) for x in s["ret"]], "낙폭", [round(x * 100, 1) for x in s["mdd"]], "거래", [int(x) for x in s["n"]], "현금", [round(x * 100) for x in s["cash"]])
    print("\n== 참고: 정액 계좌에서 현금을 떼어 평균 현금 비중을 똑같이 맞추면 (A1~A5)")
    for k, v in R["mix"].items(): print(k, "수익", [pc(x) for x in v["ret"]], "낙폭", [round(x * 100, 1) for x in v["mdd"]], "규칙이 수익에서 이긴 묶음", [f"{x * 100:.0f}%" for x in v["rbeat"]], "낙폭이 더 작은 묶음", [f"{x * 100:.0f}%" for x in v["dbeat"]])
    i = np.flatnonzero(N["ew"]); i = i[np.argsort(E["buy"][i], kind="stable")][-14:]; print("EX<<" + json.dumps([{"t": N["names"][E["tid"][k]], "d": int(E["day"][k]), "g": P.GRADE[E["grade"][k]], "h": round(float(E["hit"][k]), 1), "past": None if not E["smp"][k] else round(float(E["past"][k]) * 100, 2), "x": bool(E["cross"][k]), "w": bool(E["weak"][k]), "risk": round(float(E["risk"][k]) * 100, 1), "lev": bool(E["g"][k] == 3), "a": A[0][k].round().tolist(), "r": round(float(E["r0"][k]) * 100, 2)} for k in i], ensure_ascii=False, separators=(",", ":")) + ">>")
    print("JSON<<" + json.dumps({k: R[k] for k in ("sum", "curve", "flat", "watch", "mix", "ref")}, ensure_ascii=False, separators=(",", ":")) + ">>")


# ── 시험 ──
def fake(nn=(40, 30, 14, 14), days=1700, seed=3, edge=0.):
    """무작위 걷기 + 무작위 신호. 신호에는 앞날 정보가 없다(edge를 주면 황금신호에만 준다)."""
    rg = np.random.default_rng(seed); dd = np.array([int(str(d).replace("-", "")) for d in np.arange("2016-06-01", "2026-12-24", dtype="datetime64[D]") if np.is_busday(d)]); dd = dd[-days:]; S, k = {}, 0
    def ohlc(sg, dr): c = 50 * np.exp(np.cumsum(rg.normal(0, sg, days) - sg * sg / 2 + dr)); o = np.r_[c[0], c[:-1]] * np.exp(rg.normal(0, sg / 4, days)); return o, np.maximum(o, c) * (1 + rg.random(days) * sg), np.minimum(o, c) * (1 - rg.random(days) * sg), c
    for g, n in enumerate(nn):
        for a in range(n):
            t = f"F{k}"; k += 1; m = "KR" if g == 1 or (g > 1 and a % 3 == 0) else "US"; sig = np.zeros((days, 14), np.float32); on = rg.random(days) < .03; sig[:, X.J["grade"]] = np.where(on, 5, 3); sig[:, X.J["tier"]] = rg.integers(1, 4, days); sig[:, X.J["gp"]] = rg.random(days) < .3; sig[:, X.J["cdl"]] = rg.random(days) < .2; sig[:, X.J["nup"]] = rg.random(days) < .2; gold = on & (sig[:, X.J["gp"]] > 0) & ((sig[:, X.J["tier"]] == 3) | (m == "KR")); dr = np.zeros(days)
            for h in range(2, 11): dr[h:] += edge * gold[:-h]
            o, h, l, c = ohlc((.02, .025, .01, .03)[g], dr); px = 1000. if m == "KR" else 1.; f = lambda v: (v * px).astype(np.float32)
            S[t] = {"t": t + (".KS" if m == "KR" else ""), "nm": t, "m": m, "kind": ("주식", "주식", "일반", "레버리지")[g], "watch": "x" if a < n // 4 else None, "role": "x", "sector": f"s{a % 5}" if g < 2 else None, "earn": False, "div": None, "day": dd.astype(np.int32), "O": f(o), "H": f(h), "L": f(l), "C": f(c), "tv": np.ones(days, bool), "liq": np.ones(days, bool), "bad": np.zeros(days, bool), "cap": np.full(days, 1e13 if m == "KR" else 5e10, np.float32), "mult": np.ones(days, np.float32), "ma20": f(c), "hi60": f(h), "bb": np.full(days, 50, np.float32), "sig": sig, "code": {}}
    ix = {}
    for q in ("QQQ", "SPY", "069500.KS"): o, h, l, c = ohlc(.012, 0); ix[q] = {"day": dd, "O": o, "C": c, "lvl": np.zeros(days, int)}
    return {"S": S, "index": ix, "qt": {}, "sector": {}, "fresh": False}


def slow(E, ev, amt, cap, m, nsec):
    """같은 계좌를 하루씩, 주머니 하나씩 세는 느린 계산 — sim()과 따로 짰다."""
    U = sorted({int(d) for k in ev for d in E["win"][k]}); cash, wait, pos, eqs, sold = SEED, {}, [], [], 0; by = {}
    for n, k in enumerate(ev): by.setdefault(int(E["buy"][k]), []).append((n, k))
    for t, d in enumerate(U):
        cash += wait.pop(t, 0)
        for n, k in by.get(d, []):
            if any(q["tid"] == E["tid"][k] for q in pos): continue
            a = min(amt[n], cash)
            if cap and E["sec"][k] >= 0: a = min(a, SECCAP - sum(q["a"] for q in pos if q["sec"] == E["sec"][k]))
            if cap and E["g"][k] == 3: a = min(a, LEVCAP - sum(q["a"] for q in pos if q["g"] == 3))
            if a < LO - 1e-9: continue
            h = a / 2 if m else a; sh = int(h / (E["P"][k] * E["b"][k]) + 1e-9)
            if sh < 1: continue
            cash -= sh * E["P"][k] * E["b"][k] + (h if m else 0); pos.append({"tid": E["tid"][k], "sec": E["sec"][k], "g": E["g"][k], "a": a, "h": h if m else 0, "sh": sh, "k": k}); sold += 1
        keep, v = [], 0.
        for q in pos:
            k = q["k"]; w = E["win"][k]; own = np.flatnonzero(w == d); y = int(own[0]) if len(own) else None; done = False
            if y is not None:
                if m and y == E["add"][k]: s2 = int(q["h"] / (E["P"][k] * E["b"][k] * E["ap"][k]) + 1e-9); back = q["h"] - s2 * E["P"][k] * E["b"][k] * E["ap"][k]; q["sh"] += s2; q["h"] = 0; wait[t + 1] = wait.get(t + 1, 0) + back
                if m and y == E["tp"][k]: c = q["sh"] // 2; q["sh"] -= c; wait[t + 1] = wait.get(t + 1, 0) + c * E["P"][k] * E["pp"][k] * (1 - E["tc"][k]) + q["h"]; q["h"] = 0
                if m and y == 4 and q["h"]: wait[t + 1] = wait.get(t + 1, 0) + q["h"]; q["h"] = 0
                if y == E[f"xi{m}"][k]: wait[t + 1] = wait.get(t + 1, 0) + q["sh"] * E["P"][k] * E[f"xp{m}"][k] * (1 - E[f"xc{m}"][k]); done = True
                q["last"] = E["c"][k][y]
            if not done: keep.append(q); v += q["sh"] * E["P"][k] * q["last"] + q["h"]
        pos = keep; eqs.append(cash + sum(wait.values()) + v)
    e = np.array(eqs); pk = np.maximum(np.maximum.accumulate(e), SEED); return e[-1] / SEED - 1, float((1 - e / pk).max()), sold


def selftest():
    bad = 0
    def ck(name, ok, note=""):
        nonlocal bad; bad += not ok; print("✅" if ok else "❌", name, note)
    def sp(rows, a=.02, tk=.0001):                  # 손으로 만든 봉: (시가, 고가, 저가)
        r = np.array(rows, float); r = np.r_[r, np.repeat([[1., 1.005, .995]], DAYS - len(r), 0)]; v = split(r[None, :, 0], r[None, :, 1], r[None, :, 2], np.ones((1, DAYS), bool), np.array([a]), np.array([tk])); return [float(np.round(x[0], 5)) for x in v]
    r = sp([(1, 1.01, .97)]); ck("변동폭 1배 아래(.98)에서 추가로 산다", r[:2] == [0., .98], r); r = sp([(1, 1.01, .98)]); ck("딱 닿기만 하면 안 산 것", r[0] == -1, r); r = sp([(1, 1.01, .99), (.96, .99, .95)]); ck("더 낮게 시작하면 시가에 산다", r[:2] == [1., .96], r)
    r = sp([(1, 1.01, .99)] * 5 + [(1, 1.01, .9)]); ck("5거래일이 지나면 안 산다", r[0] == -1, r); r = sp([(1, 1.04, .99)]); ck("산 값보다 1.5배 오르면(1.03) 반 판다", r[2:] == [0., 1.03], r); r = sp([(1, 1.05, .97), (1, 1.01, .99)]); ck("같은 날 겹치면 추가 매수만", r[0] == 0 and r[2] != 0, r)
    r = sp([(1, 1.01, .97), (1, 1.021, .99)]); av = 2 / (1 + 1 / .98); ck("추가 매수 뒤에는 평균가 기준으로 익절", r[2] == 1 and abs(r[3] - (av + .03)) < 2e-4, r); r = sp([(1, 1.04, .99), (.97, .98, .9)]); ck("익절되면 추가 매수 주문은 거둔다", r[0] == -1 and r[2] == 0, r); r = sp([(1, 1.01, .01)], a=1.2); ck("지정가가 0 이하면 주문하지 않는다", r[0] == -1, r)
    # 금액표 손계산
    e = lambda **k: {**dict(g=np.array([0]), grade=np.array([4]), smp=np.array([True]), hit=np.array([55.]), past=np.array([.01]), cross=np.array([False]), weak=np.array([False]), risk=np.array([.02]), day=np.array([20200101]), win=np.full((1, DAYS), 20200201), xi0=np.array([10]), xi1=np.array([20]), r0=np.zeros(1), r1=np.zeros(1)), **{a: np.array([b]) for a, b in k.items()}}; am = lambda **k: amounts(e(**k), np.ones(1, bool))[0][0].tolist()
    ck("황금 · 조건 보통", am() == [1000, 1000, 0, 0, 1000], am()); ck("매수 + 적중률 60·교차 → 두 칸 위", am(grade=1, hit=62., cross=True)[:3] == [200, 700, 700]); ck("매수 + 적중률 45 → 투자 안 함", am(grade=1, hit=45.)[:3] == [200, 0, 0]); ck("표본 부족 → 400까지", am(smp=False, cross=True)[1:3] == [400, 0]); ck("레버리지 → 400까지", am(g=3, cross=True)[1:3] == [400, 400]); ck("변동폭 2배 10% → 500까지", am(risk=.1)[1] == 500 and am(risk=.1)[4] == 500); ck("변동폭 2배 30% → 200 미만이라 투자 안 함", am(risk=.3)[1] == 0 and am(risk=.3)[4] == 0); ck("약한 시장 → 한 칸 아래", am(weak=True)[1] == 700)
    T = fake(); E, N = build([T]); A = amounts(E, ~N["ew"]); print(f"   가짜 표: 종목 {len(N['names'])} · 신호 {len(E['day'])}건")
    # 뒤 자료를 잘라도 앞 신호의 값이 같다
    cut = 1200; Z = {**T, "S": {t: {k: (v[:cut] if isinstance(v, np.ndarray) else v) for k, v in z.items() if k not in ("_c", "_lm")} for t, z in T["S"].items()}}; E2, N2 = build([Z]); D = int(T["S"]["F0"]["day"][cut - 30]); key = lambda E, N, v: {(N["names"][a], int(b), int(c)): tuple(np.round(np.nan_to_num(np.atleast_1d(x), nan=-9), 5)) for a, b, c, x in zip(E["tid"], E["day"], E["grade"], v) if b < D}
    F = lambda E: np.c_[E["hit"], E["past"], E["cross"], E["weak"], E["risk"], E["P"], E["add"], E["tp"]]; a, b = key(E, N, F(E)), key(E2, N2, F(E2)); ck("뒤 자료를 잘라도 앞 신호의 판단 값이 같다", a == b and len(a) > 100, len(a)); A2 = amounts(E2, ~N2["ew"]); a, b = key(E, N, np.c_[A[0], A[1]]), key(E2, N2, np.c_[A2[0], A2[1]]); ck("뒤 자료를 잘라도 앞 신호의 금액이 같다(과거 성과 비례 포함)", a == b)
    # 느린 계산과 대조
    ev = order(E, np.flatnonzero(np.isin(E["tid"], np.arange(0, len(N["names"]), 2)) & (E["day"] >= 20220101)))
    for m in range(2):
        am2 = np.concatenate([np.full((1, len(ev)), 500.), A[m][ev].T]); cap = np.array([0, 0, 1, 1, 0, 0], bool); R = sim(E, ev, am2, cap, m, N["nsec"], 6); W = [slow(E, ev, am2[q], cap[q], m, N["nsec"]) for q in range(6)]; ck(f"{MET[m]}: 따로 짠 느린 계산과 수익·낙폭·거래 수가 같다", all(abs(R["ret"][q] - W[q][0]) < 1e-9 and abs(R["mdd"][q] - W[q][1]) < 1e-9 and R["n"][q] == W[q][2] for q in range(6)), [(round(R["ret"][q], 4), int(R["n"][q])) for q in range(6)]); ck(f"{MET[m]}: 매매별 손익을 더하면 계좌 변화와 같다", np.allclose(R["pnl"], R["ret"] * SEED, atol=1e-6))
    # 우위가 없는 자료에서 통과하지 않고, 황금에만 우위를 심으면 찾아낸다
    R, _ = study(E, N, nu=8, shuf=100, procs=4); ck("무작위 신호에서 통과한 규칙이 없다", not any(t["수익 개선"] or t["위험 개선"] for t in R["test"]), [round(t["pr"], 2) for t in R["test"]]); E, N = build([fake(edge=.008, seed=4)]); R, _ = study(E, N, nu=8, shuf=100, procs=4); t = R["test"][0]; ck("황금에 우위를 심으면 등급별 금액이 섞기보다 낫다", t["pr"] < .02 and t["pw"][0] > 0, (round(t["pr"], 3), round(t["pw"][0], 4)))
    print("모두 통과" if not bad else f"실패 {bad}"); return bad


def main():
    ap = argparse.ArgumentParser(); ap.add_argument("--tab", nargs="+"); ap.add_argument("--uni", type=int, default=40); ap.add_argument("--shuf", type=int, default=200); ap.add_argument("--seed", type=int, default=20261231); ap.add_argument("--selftest", action="store_true"); a = ap.parse_args(); t0 = time.time()
    if a.selftest: sys.exit(1 if selftest() else 0)
    E, N = build([pickle.load(open(f, "rb")) for f in a.tab]); print("종목", len(N["names"]), "신호", len(E["day"]), f"{time.time() - t0:.0f}초", flush=True); R, A = study(E, N, a.uni, a.shuf, os.cpu_count() or 4, a.seed); show(R, E, N, A); print(f"{time.time() - t0:.0f}초")


if __name__ == "__main__": main()
