#!/usr/bin/env python3
"""한국 황금신호 추가 검증(읽기 전용 · 원장 아님). 기준: docs/2027-01-02-한국황금신호-추가검증-기준.md (결과를 보기 전에 커밋).

신호 · 비용 · 체결 · 계좌는 앞 연구 도구(tools/kr-lab.py)를 그대로 부른다. 여기서는 조건을 겹쳐 보고 견주기만 한다.
사용: python tools/kg-lab.py --selftest
      python tools/kg-lab.py --tab a/tab.pkl b/tab.pkl --vols vol.pkl --divs div.pkl --out DIR
"""
import argparse, importlib.util, itertools, json, multiprocessing as mp, os, pickle, sys, time

import numpy as np
import pandas as pd
from scipy import stats

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
_s = importlib.util.spec_from_file_location("krl", os.path.join(ROOT, "tools/kr-lab.py")); K = importlib.util.module_from_spec(_s); sys.modules["krl"] = K; _s.loader.exec_module(K)
E, X, G = K.E, K.X, K.G
HZ = [1, 3, 5, 7, 10, 20, 40]; PK = [3, 5, 10, 20]; CUT, WATCH0, COST = K.CUT, K.WATCH0, .34; SIG = K.SIG
GN = ["코스피 대형", "코스피 중소형", "코스닥 대형", "코스닥 중소형"]; ALL = "한국 주식 전체"
# 재료: 이름, 자료, 방향, 문턱, 이웃 문턱
AT = [("상승 신호", "gp", 1, 1, ()), ("전날 나스닥 시장 조건", "bulb", 1, 1, ()), ("자기 시장 폭 30% 미만", "br", -1, 30, (25, 35)), ("자기 시장 폭 20% 미만", "br", -1, 20, (15, 25)), ("자기 시장 약세", "weak", 1, 1, ()),
      ("전날 VIX 25 이상", "vix", 1, 25, (22, 28)), ("전날 밤 EWY −1% 이하", "ewy", -1, -1., (-.5, -1.5)), ("60일 고점에서 −20% 이하", "hi", -1, -20, (-15, -25)), ("볼밴 5 이하", "bb", -1, 5., (2., 10.)),
      ("거래대금 100억 이상", "won", 1, 100., (70., 200.)), ("거래량 2.5배 미만", "vr", -1, 2.5, (2., 3.)), ("기회신호", "tier3", 1, 1, ())]
COMBO = [c for n in (1, 2, 3) for c in itertools.combinations(range(len(AT)), n) if not {2, 3} <= set(c)]
FIX = {"H1 미국과 같게": "gp & (bulb | t3)", "H2 시장 조건만": "g0 & (bulb | t3)", "H3 한국 시장 폭, 미국식": "gp & (br30 | t3)", "H4 한국 시장 폭만": "g0 & (br30 | t3)", "H5 둘 다": "g0 & bulb & br30"}


def atom(F, j, thr=None):
    _, c, d, t, _ = AT[j]; x = F[c]; t = t if thr is None else thr
    with np.errstate(invalid="ignore"): return (x >= t) if d > 0 else (x < t) if c in ("br", "vr") else (x <= t)


def load1(t):
    """종목 하나의 재료 · 신호 네 가지(켜짐 상태) · 수익률 · 묶음."""
    z = G["S"][t]; n = len(z["day"]); day = z["day"].astype(int); f = X.Tab.feat(G["tab"][z["_t"]], z, G["bulb"][z["_t"]], G["sector"]); g = K.group(t, z, f["size"]) - 1; el = f["el"] & (g >= 0) & (g < 4) & (day >= K.Y0); w = bool(z["watch"])
    if w: el &= day < WATCH0
    s = z["sig"]; J = X.J; C = z["C"].astype(float); F = K.feats(t, z, f); st = (s[:, 0] == 5) & (s[:, J["blk"]] == 0); tier = np.where(st, s[:, J["tier"]], 0); F["gp"] = (s[:, J["gp"]] > 0).astype(float); F["tier3"] = (tier == 3).astype(float); F["bulb"] = K.before(G["bd"][z["_t"]], day)
    V = np.zeros(n)
    if t in G["vol"]: vd, vv = G["vol"][t]; k = np.minimum(np.searchsorted(vd, day), len(vd) - 1); V = np.where(vd[k] == day, vv[k], 0).astype(float)
    V[V <= 0] = np.nan; F["won"] = pd.Series(C * V).rolling(20, min_periods=15).mean().to_numpy() / 1e8
    with np.errstate(invalid="ignore"): g0 = st & ((F["gp"] > 0) | (F["bb"] <= 10))
    bad = np.cumsum(z["bad"]); R = np.full((n, len(HZ)), np.nan)
    for q, h in enumerate(HZ):
        if n > h: R[:-h, q] = np.where(bad[h:] == bad[:-h], (C[h:] / C[:-h] - 1) * 100, np.nan)
    return {"t": t, "n": n, "day": day, "g": g, "el": el, "w": w, "odd": K.odd(t), "F": F, "S": [st, tier >= 2, tier == 3, g0], "st": st, "R": R, "size": f["size"], "q": K.mkt(t, z), "ym": (day // 10000 - 2008) * 12 + day // 100 % 100 - 1}


def fixmask(d, k, nb=None):
    """가. 그대로 재는 조건. nb = 시장 폭 문턱을 바꿔 볼 때."""
    F = d["F"]; br = F["br"]
    with np.errstate(invalid="ignore"): e = {"gp": d["st"] & (F["gp"] > 0), "g0": d["S"][3], "bulb": F["bulb"] > 0, "t3": F["tier3"] > 0, "br30": br < (nb or 30)}
    return eval(FIX[k], {}, e)


def names(): return [t for t, z in sorted(G["S"].items()) if z["m"] == "KR" and z["kind"] == "주식"]


# ══ 고르기: 조각 ①만 ══
def scan1(ts):
    A = np.zeros((len(COMBO), 4, 4, len(PK), 120, 4), np.float32); D = np.zeros((len(COMBO), 4, 4, 3660), bool)
    for t in ts:
        if not K.odd(t): continue
        d = load1(t); el = d["el"] & (d["day"] < CUT)
        if not el.any(): continue
        M = [atom(d["F"], j) for j in range(len(AT))]; ix = [HZ.index(h) for h in PK]; dn = (pd.to_datetime(d["day"].astype(str)) - pd.Timestamp("2008-01-01")).days.to_numpy()
        for a, c in enumerate(COMBO):
            m = np.logical_and.reduce([M[j] for j in c])
            if not m.any(): continue
            for s in range(4):
                k = np.flatnonzero(X.newon(m & d["S"][s]) & el)
                if not len(k): continue
                D[a, s, d["g"][k], dn[k]] = True
                for q, h in enumerate(ix):
                    r = d["R"][k, h]; o = np.isfinite(r); kk, r = k[o], r[o]
                    for c_, v in enumerate((r > 1, r < -1, r, np.ones(len(r)))): np.add.at(A[a, s, :, q, :, c_], (d["g"][kk], d["ym"][kk]), v)
    return A, D


def lower(u, n):
    """달 단위로 묶은 적중률의 아래쪽 90% 한계."""
    U, N = u.sum(), n.sum()
    if N < 10: return 0.
    p = U / N; q = n > 0; m = q.sum(); e = (u[q] - p * n[q]) / N; se = np.sqrt((e ** 2).sum() * m / max(m - 1, 1)); return p - stats.t.ppf(.9, max(m - 1, 1)) * max(se, np.sqrt(p * (1 - p) / N))


def pick(A, D, B):
    """묶음마다 ㉠ 적중률 아래쪽 한계 ㉡ 같은 신호 전체보다 나은 t. B = 신호 그대로의 달별 집계."""
    out = []
    for name, gs, ss in [(ALL, [0, 1, 2, 3], [3])] + [(GN[g], [g], [3]) for g in range(4)] + [(GN[1], [1], [0, 1, 2])]:
        best = [None, None]
        for a, c in enumerate(COMBO):
            for s in ss:
                nd = int(D[a, s][gs].any(0).sum())
                if nd < 40: continue
                for q, h in enumerate(PK):
                    x = A[a, s][gs][:, q].sum(0).astype(float); b = B[s][gs][:, q].sum(0); N = x[:, 3].sum()
                    if (x[:, 3] > 0).sum() < 10 or N < 1 or x[:, 2].sum() / N - COST <= 0: continue
                    lo = lower(x[:, 0], x[:, 0] + x[:, 1]); ma, mb = x[:, 2].sum() / N, b[:, 2].sum() / b[:, 3].sum(); psi = (x[:, 2] - ma * x[:, 3]) / N - (b[:, 2] - mb * b[:, 3]) / b[:, 3].sum(); m = (b[:, 3] > 0).sum(); t = (ma - mb) / max(np.sqrt((psi ** 2).sum() * m / max(m - 1, 1)), 1e-9)
                    for i, v in enumerate((lo, t)):
                        if best[i] is None or v > best[i][0]: best[i] = (v, {"u": name, "gs": gs, "s": s, "c": c, "h": h, "first": [int(N), nd, round(100 * x[:, 0].sum() / max(1, x[:, 0].sum() + x[:, 1].sum()), 1), round(ma - COST, 2)]})
        for i, b in enumerate(best):
            if b and not any(o["u"] == name and o["s"] == b[1]["s"] and o["c"] == b[1]["c"] and o["h"] == b[1]["h"] for o in out): out.append({**b[1], "by": "적중률" if i == 0 else "수익"})
    return out


def base1(ts):
    """①에서 신호 그대로의 달별 집계."""
    B = np.zeros((4, 4, len(PK), 120, 4))
    for t in ts:
        if not K.odd(t): continue
        d = load1(t); el = d["el"] & (d["day"] < CUT)
        for s in range(4):
            k = np.flatnonzero(X.newon(d["S"][s]) & el)
            for q, h in enumerate(PK):
                r = d["R"][k, HZ.index(h)]; o = np.isfinite(r); kk, r = k[o], r[o]
                for c_, v in enumerate((r > 1, r < -1, r, np.ones(len(r)))): np.add.at(B[s, :, q, :, c_], (d["g"][kk], d["ym"][kk]), v)
    return B


# ══ 확인 ══
def cand(d, o, nb=None):
    """후보의 켜짐 상태. nb = (재료 번호, 문턱)."""
    if "fix" in o: return fixmask(d, o["fix"], nb[1] if nb else None)
    return d["S"][o["s"]] & np.logical_and.reduce([atom(d["F"], j, nb[1] if nb and nb[0] == j else None) for j in o["c"]])


def rows(d, m, tag, old=False):
    k = np.flatnonzero(X.newon(m) & (d["elw"] if old else d["el"]))
    if not len(k): return None
    o = {"tag": np.full(len(k), tag, object), "t": np.full(len(k), d["t"], object), "i": k, "day": d["day"][k], "ym": d["ym"][k], "g": d["g"][k], "odd": np.full(len(k), d["odd"]), "w": np.full(len(k), old), "size": d["size"][k]}; ic = G["ic"][d["q"]]
    for q, h in enumerate(HZ): e = np.minimum(k + h, d["n"] - 1); o[f"r{h}"] = d["R"][k, q]; o[f"x{h}"] = np.where(k + h < d["n"], (K.same(ic, d["day"][e]) / K.same(ic, d["day"][k]) - 1) * 100, np.nan)
    return pd.DataFrame(o)


def check1(a):
    ts, C = a; ev = []; B = np.zeros((4, 2, 2, len(HZ), 4))
    for t in ts:
        d = load1(t); z = G["S"][t]
        if d["w"]: f = X.Tab.feat(G["tab"][z["_t"]], z, G["bulb"][z["_t"]], G["sector"]); d["elw"] = f["el"] & (d["g"] >= 0) & (d["g"] < 4) & (d["day"] >= WATCH0)
        i = np.flatnonzero(d["el"])
        for q in range(len(HZ)):
            r = d["R"][i, q]; j = np.isfinite(r); ii, r = i[j], r[j]
            for c_, v in enumerate((r > 1, r < -1, r, np.ones(len(r)))): np.add.at(B, (d["g"][ii], d["odd"], (d["day"][ii] >= CUT).astype(int), q, c_), v)
        for old in ((False, True) if d["w"] else (False,)):
            ev += [rows(d, d["S"][s], "S" + str(s), old) for s in range(4)]
            for n, o in enumerate(C):
                ev.append(rows(d, cand(d, o), "C" + str(n), old))
                if not old: ev += [rows(d, cand(d, o, nb), f"N{n}|{lab}") for lab, nb in near(o)]
    ev = [e for e in ev if e is not None]; return pd.concat(ev, ignore_index=True) if ev else None, B


def near(o):
    if "fix" in o: return [(f"시장 폭 {x}", (0, x)) for x in (25, 35)] if "br30" in FIX[o["fix"]] else []
    return [(f"{AT[j][0]} → {x:g}", (j, x)) for j in o["c"] for x in AT[j][4]]


PARTS = {"①": lambda e: (e.odd == 1) & (e.day < CUT), "②": lambda e: (e.odd == 0) & (e.day < CUT), "③": lambda e: (e.odd == 1) & (e.day >= CUT), "④": lambda e: (e.odd == 0) & (e.day >= CUT), "②③④": lambda e: ~((e.odd == 1) & (e.day < CUT))}


def met(e, h):
    """[건수, 서로 다른 날, 적중률, 비용 뺀 평균, 손익비, 지수 초과]"""
    r = e[f"r{h}"].to_numpy(float); return K.met(r, e[f"x{h}"].to_numpy(float), COST, e.day.to_numpy()) if len(e) else None


def hitdiff(a, b, h):
    """적중률 차이(%p)와 달로 묶은 한쪽 p."""
    def mon(e): r = e[f"r{h}"].to_numpy(float); ym = e.ym.to_numpy(); u = np.bincount(ym[r > 1], minlength=240).astype(float); return u, u + np.bincount(ym[r < -1], minlength=240)
    (u1, n1), (u0, n0) = mon(a), mon(b)
    if n1.sum() < 5 or n0.sum() < 5: return 0., 1.
    p1, p0 = u1.sum() / n1.sum(), u0.sum() / n0.sum(); psi = (u1 - p1 * n1) / n1.sum() - (u0 - p0 * n0) / n0.sum(); m = ((n1 > 0) | (n0 > 0)).sum(); se = np.sqrt((psi ** 2).sum() * m / max(m - 1, 1)); df = max((n1 > 0).sum() - 1, 1)
    return float((p1 - p0) * 100), float(stats.t.sf((p1 - p0) / se, df)) if se > 0 else 1.


def anyday(B, gs, p, h):
    c = {"①": [(1, 0)], "②": [(0, 0)], "③": [(1, 1)], "④": [(0, 1)], "②③④": [(0, 0), (1, 1), (0, 1)]}[p]; v = sum(B[g, a, b, HZ.index(h)] for g in gs for a, b in c); return [round(100 * v[0] / max(1, v[0] + v[1]), 1), round(v[2] / max(1, v[3]) - COST, 2)]


# ══ 계좌 ══
def acct(a):
    """같은 자리에서 지금 황금신호와 후보를 나란히: 두 기간 연수익 · 낙폭 · 비용 두 배."""
    lab, gs, h, e0, e1 = a; cal, ov, oc = G["fr"]; ix = np.cumprod(ov * oc); nm = sorted(set(e0.t) | set(e1.t)); pos = {t: j for j, t in enumerate(nm)}; D = K.deskof(nm, "KR", cal); D.panel(np.arange(len(nm))); per = [(2008, 2017), (2018, 2026)]; res = {"lab": lab, "h": h, "ix": [[round(100 * E.span(ix, cal, *p), 2) for p in per], round(100 * E.mdd(ix), 1)]}
    for k, e in (("지금", e0), ("후보", e1)):
        o = {"n": len(e)}; L = [(pos[t], int(i), h, int(s)) for t, i, s in zip(e.t, e.i, e["size"])]
        for km, tag in ((1., ""), (2., "2")):
            T = K.book(D, L, km); R = [K.run(D, T, s) for s in range(20)]; c = np.median(np.array([[E.span(r[0], cal, *p) for p in per] + [E.mdd(r[0])] for r in R]) * 100, 0); o["cagr" + tag] = [round(x, 2) for x in c[:2]]; o["mdd" + tag] = round(c[2], 1)
            if not tag: w = np.concatenate([r[4][r[3]] for r in R]) * 100; o.update(sold=int(np.median([r[3].sum() for r in R])), idle=round(float(np.median([r[2] for r in R])), 2), win=round(float((w > 0).mean() * 100), 1) if len(w) else None, avg=round(float(w.mean()), 2) if len(w) else None)
        res[k] = o
    b, c = res["지금"], res["후보"]; res["ok"] = all(c["cagr"][i] > max(b["cagr"][i], 0) and c["cagr2"][i] > b["cagr2"][i] for i in (0, 1)) and c["mdd"] >= b["mdd"]; res["ix_ok"] = all(c["cagr"][i] > res["ix"][0][i] for i in (0, 1)); return res


def title(o): return o["fix"] if "fix" in o else SIG[o["s"]] + " + " + " + ".join(AT[j][0] for j in o["c"])


def main():
    ap = argparse.ArgumentParser(); ap.add_argument("--selftest", action="store_true"); ap.add_argument("--tab", nargs="+"); ap.add_argument("--vols"); ap.add_argument("--divs"); ap.add_argument("--ext"); ap.add_argument("--out", default="."); ap.add_argument("--jobs", type=int, default=4); a = ap.parse_args(); t0 = time.time(); say = lambda *x: print(f"[{time.time() - t0:.0f}초]", *x, flush=True)
    if a.selftest: sys.exit(selftest())
    E.loadall(a.tab, pickle.load(open(a.divs, "rb"))["div"]); G.update(E.G); G["vol"] = pickle.load(open(a.vols, "rb")); G["med"] = K.L.month_med(G["S"])
    if not a.ext: K.outside(a.tab, a.out)
    G["ext"] = pickle.load(open(a.ext or os.path.join(a.out, "ext.pkl"), "rb")); W = {}
    for q, n in ((0, "069500.KS"), (2, "SPY")): z = max((k.ix[n] for k in G["tab"] if n in k.ix), key=lambda z: len(z["day"])); W[q] = (z["day"].astype(int), z["C"].astype(float))
    W[1] = G["ext"]["^KQ11"]; G["ic"] = W; G["wk"] = {q: (d, K.weak(c)) for q, (d, c) in W.items()}; G["br"] = K.breadth(); G["bd"] = []
    for b in G["bulb"]: k = np.array(sorted(b), dtype=int); v = np.array([float(b[x] > 0) for x in k]); G["bd"].append((k, v)); print("나스닥 시장 조건", k[0], k[-1], len(k), f"켜진 날 {100 * v.mean():.1f}%")
    N = names(); say("종목", len(N)); ch = [N[i::a.jobs * 4] for i in range(a.jobs * 4)]; fork = mp.get_context("fork")
    with fork.Pool(a.jobs) as p:
        A = D = None
        for x, y in p.imap_unordered(scan1, ch): A, D = (x, y) if A is None else (A + x, D | y)
        B = sum(p.map(base1, ch))
    C = pick(A, D, B); say("고름", len(C)); del A, D
    for o in C: print("  ", o["u"], "·", title(o), o["h"], "일 · 기준", o["by"], "· ①", o["first"])
    L = [{"fix": k, "u": ALL, "gs": [0, 1, 2, 3], "h": 5, "s": 3} for k in FIX] + C
    with fork.Pool(a.jobs) as p: R = p.map(check1, [(c, L) for c in ch], chunksize=1)
    ev = pd.concat([r[0] for r in R if r[0] is not None], ignore_index=True); B = sum(r[1] for r in R); say("신호", len(ev)); G["fr"] = E.frame("KR"); out = []; jobs = []; by = {k: v for k, v in ev.groupby("tag")}; none = ev.iloc[:0]; nC = len(L)
    print("\n■ 가. 그대로 잰 다섯 조건 [건수, 날, 적중률, 비용 뺀 평균, 손익비, 지수 초과]")
    for u, gs in [(ALL, [0, 1, 2, 3])] + [(GN[g], [g]) for g in range(4)]:
        for h in PK: print(f"  {u} {h}일 아무 날 " + " ".join(f"{p} {anyday(B, gs, p, h)}" for p in PARTS))
        for k, tag in [("G0 지금", "S3")] + [(k, f"C{i}") for i, k in enumerate(FIX)]:
            e = by.get(tag, none); e = e[e.g.isin(gs)]; v = e[~e.w]
            for h in PK: print(f"  {u} · {k} {h}일 | " + " ".join(f"{p} {met(v[f(v)], h)}" for p, f in PARTS.items()) + f" | 3년 관심 {met(e[e.w], h)}")
    print("\n■ 해마다(5일) — 한국 주식 전체")
    for k, tag in [("G0", "S3")] + [(k, f"C{i}") for i, k in enumerate(FIX)]: e = by.get(tag, none); e = e[~e.w]; print("  ", k, {int(y): (lambda m: m and m[:4])(met(x, 5)) for y, x in e.groupby(e.day // 10000)})
    for n, o in enumerate(L):
        gs, h = o["gs"], o["h"]; f = lambda e: e[e.g.isin(gs)]; e1, e0 = f(by.get(f"C{n}", none)), f(by["S3"]); es = f(by["S" + str(o["s"])]); v1, v0 = e1[~e1.w], e0[~e0.w]; M1 = {p: met(v1[q(v1)], h) for p, q in PARTS.items()}; M0 = {p: met(v0[q(v0)], h) for p, q in PARTS.items()}; AD = {p: anyday(B, gs, p, h) for p in PARTS}; P3 = ("②", "③", "④"); al = "②③④"; c = {}
        full = all(M1[p] for p in (*P3, al)); c["표본"] = full and all(M1[p][1] >= 30 for p in P3) and M1[al][1] >= 120
        c["적중률"] = full and all(M1[p][2] >= max(M0[p][2], AD[p][0]) + 2 for p in P3) and M1[al][2] >= 60; c["평균"] = full and all(M1[p][3] > max(M0[p][3], 0) for p in P3) and M1[al][3] - COST > 0
        dh, p_ = hitdiff(v1[PARTS[al](v1)], v0[PARTS[al](v0)], h); c["검정"] = dh > 0 and min(1, p_ * nC) < .05; i = HZ.index(h); nb = []
        for hh in (HZ[i - 1], HZ[i + 1]): x, y = met(v1[PARTS[al](v1)], hh), met(v0[PARTS[al](v0)], hh); nb.append((f"{hh}일", x and x[2], y and y[2]))
        for lab, _ in near(o): x = f(by.get(f"N{n}|{lab}", none)); x = met(x[PARTS[al](x)], h); nb.append((lab, x and x[2], M0[al][2]))
        c["이웃"] = all(x is not None and x > y for _, x, y in nb); w1, w0 = met(e1[e1.w], h), met(e0[e0.w], h); c["관심 3년"] = bool(w1 and w0 and w1[2] > w0[2]); c["지수 초과"] = full and (M1[al][5] or 0) > 0
        out.append({"n": n, "u": o["u"], "title": title(o), "h": h, "by": o.get("by", "그대로"), "M1": M1, "M0": M0, "AD": AD, "MS": met(es[~es.w & PARTS[al](es)], h), "dh": round(dh, 2), "p": p_, "pb": min(1, p_ * nC), "nb": nb, "w": [w1, w0], "ok": c}); jobs.append((n, gs, h, v0[["t", "i", "size"]], v1[["t", "i", "size"]]))
    for u, gs in [(GN[g], [g]) for g in range(4)]:
        for i, k in enumerate(FIX): e1, e0 = by.get(f"C{i}", none), by["S3"]; e1, e0 = (e[e.g.isin(gs) & ~e.w] for e in (e1, e0)); jobs.append((f"{u} · {k}", gs, 5, e0[["t", "i", "size"]], e1[["t", "i", "size"]]))
    with fork.Pool(a.jobs) as p: AC = p.map(acct, jobs, chunksize=1)
    say("계좌"); print("\n■ 판정")
    for o, r in zip(out, AC):
        o["ok"]["계좌"] = bool(r["ok"]); o["acct"] = r; print(f"● {o['u']} · {o['title']} · {o['h']}일 · {o['by']}"); print("   후보", o["M1"]); print("   지금", o["M0"]); print("   아무 날", o["AD"], "· 같은 신호 전체", o["MS"]); print(f"   적중률 차이 {o['dh']:+}%p p {o['p']:.4f} 보정 {o['pb']:.3f} · 이웃 {o['nb']} · 3년 관심 {o['w']}"); print(f"   계좌 지금 {r['지금']} | 후보 {r['후보']} | KODEX200 {r['ix']} 지수보다 {r['ix_ok']}"); print("   ", {k: "○" if v else "×" for k, v in o["ok"].items()}, "→", "통과" if all(o["ok"].values()) else "탈락")
    print("\n■ 묶음별 계좌(5일)")
    for r in AC[len(out):]: print("  ", r["lab"], "지금", r["지금"]["cagr"], r["지금"]["mdd"], "| 후보", r["후보"]["cagr"], r["후보"]["mdd"], "판", r["후보"]["sold"], "승률", r["후보"]["win"], "| 지수", r["ix"], "○" if r["ok"] else "×")
    json.dump(K.clean({"out": out, "acct": AC[len(out):]}), open(os.path.join(a.out, "kg.json"), "w"), ensure_ascii=False); say("끝 · 통과", sum(all(o["ok"].values()) for o in out), "/", len(out))


def selftest():
    bad = 0

    def ok(n, c, *v):
        nonlocal bad; c = bool(c); bad += not c; print("통과" if c else "실패", n, *(() if c else v))
    ok("조건 조합 수", len(COMBO) == 12 + 66 - 1 + 220 - 10 and len(set(COMBO)) == len(COMBO), len(COMBO)); r = np.random.default_rng(3); n = 900
    day = np.array([int(x.strftime("%Y%m%d")) for x in pd.bdate_range("2015-06-01", periods=n)]); C = 100 * np.exp(np.cumsum(r.normal(0, .02, n))); sig = np.zeros((n, len(X.SIG)), np.float32); on = r.random(n) < .2; sig[on, 0] = 5; sig[on, X.J["tier"]] = r.integers(1, 4, on.sum()); sig[:, X.J["gp"]] = r.random(n) < .5
    z = {"t": "T.KQ", "m": "KR", "kind": "주식", "watch": None, "_t": 0, "day": day, "C": C, "ma20": C, "hi60": pd.Series(C).rolling(60, min_periods=1).max().to_numpy(), "bb": r.random(n).astype(np.float32) * 100, "sig": sig, "bad": np.zeros(n, bool), "liq": np.ones(n, bool)}
    e = {k: (day, 100 * np.exp(np.cumsum(r.normal(0, .01, n)))) for k in ("KRW=X", "EWY", "SMH", "^VIX", "^KQ11")}; G.update(S={"T.KQ": z}, tab=[None], sector={}, bulb=[{}], ext=e, vol={"T.KQ": (day, r.integers(1000, 9000, n).astype(float))}, br=[(day, r.random(n) * 100, None)] * 3, wk={q: (day, K.weak(C)) for q in range(3)}, bd=[(day, (r.random(n) < .3).astype(float))], med={"KR": 0}, ic={q: (day, C) for q in range(3)})
    old = X.Tab.feat; X.Tab.feat = lambda s, z, b, c: {"el": np.ones(len(z["day"]), bool), "size": np.full(len(z["day"]), 1)}
    try:
        d = load1("T.KQ"); d2 = None; c = 600; G["S"] = {"T.KQ": {k: (v[:c] if isinstance(v, np.ndarray) else v) for k, v in z.items()}}; d2 = load1("T.KQ"); ok("뒤 자료를 지워도 재료와 신호가 같다", all(np.allclose(d["F"][AT[j][1]][:c], d2["F"][AT[j][1]], equal_nan=True) for j in range(12)) and all(np.array_equal(a[:c], b) for a, b in zip(d["S"], d2["S"])))
        ok("전날 나스닥 값을 쓴다(같은 날짜 값은 안 씀)", np.array_equal(d["F"]["bulb"][1:], G["bd"][0][1][:-1])); ok("지금 황금신호", np.array_equal(d["S"][3], (sig[:, 0] == 5) & ((sig[:, X.J["gp"]] > 0) | (z["bb"] <= 10)))); m = fixmask(d, "H1 미국과 같게"); ok("미국식 조건", np.array_equal(m, (sig[:, 0] == 5) & (sig[:, X.J["gp"]] > 0) & ((d["F"]["bulb"] > 0) | (sig[:, X.J["tier"]] == 3))))
        ok("H5는 H2와 H4 안에 있다", not (fixmask(d, "H5 둘 다") & ~fixmask(d, "H2 시장 조건만")).any() and not (fixmask(d, "H5 둘 다") & ~fixmask(d, "H4 한국 시장 폭만")).any()); ok("수익률은 h거래일 뒤 종가", np.isclose(d["R"][10, 2], (C[15] / C[10] - 1) * 100))
        ok("조건 겹치기", np.array_equal(cand(d, {"s": 0, "c": (0, 2)}), d["S"][0] & (d["F"]["gp"] > 0) & (d["F"]["br"] < 30))); ok("이웃 문턱", np.array_equal(cand(d, {"s": 0, "c": (0, 2)}, (2, 35)), d["S"][0] & (d["F"]["gp"] > 0) & (d["F"]["br"] < 35)))
    finally: X.Tab.feat = old
    P = []
    for _ in range(300):
        ym = np.repeat(np.arange(60), 20); s = np.repeat(r.normal(0, .6, 60), 20); e = pd.DataFrame({"r5": r.normal(0, 3, 1200) + s, "ym": ym}); k = r.random(1200) < .2; P.append(hitdiff(e[k], e, 5)[1])
    ok("아무 뜻 없는 조건은 p가 고르게 퍼진다", .03 < np.mean(np.array(P) < .1) < .18, np.mean(np.array(P) < .1)); e["r5"] = np.where(k, 4., e.r5); ok("뚜렷한 차이는 잡는다", hitdiff(e[k], e, 5)[1] < .001)
    u = np.array([5., 6, 7]); ok("적중률 아래쪽 한계는 적중률보다 낮다", lower(u, np.array([10., 10, 10])) < .6); print("실패", bad); return 1 if bad else 0


if __name__ == "__main__": main()
