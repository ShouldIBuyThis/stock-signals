#!/usr/bin/env python3
"""보유 전략 연구 ② 회복 비율표 · 지표 판정 · 대응 방법 판정(읽기 전용). 기준: docs/2027-01-01-hold-prereg.md

사용: python tools/hr-judge.py --hr DIR/hr.pkl --out DIR      시험: python tools/hr-judge.py --selftest
"""
import argparse
import importlib.util
import json
import os
import pickle
import sys
import warnings

import numpy as np
import pandas as pd
from scipy import stats

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
_s = importlib.util.spec_from_file_location("hrl", os.path.join(ROOT, "tools/hr-lab.py")); R = importlib.util.module_from_spec(_s); sys.modules["hrl"] = R; _s.loader.exec_module(R)
U, HZ, HS, WAYS, CLS, CASH = R.U, R.HZ, R.HS, R.WAYS, R.CLS, R.CASH
PER = R.L.PER; PN = list(PER); VN = ("낮음", "보통", "높음"); B = 20000
BIG, SMALL = .031, .117                                     # 사라진 종목 몫(앞 연구에서 잰 값, 연)
FN = R.FAC + ("위에 쌓인 거래량 많음", "지수 200일선 위", "시장 변동성 높음", "업종 상위", "종목 상승세 상위"); GR = ("미국 주식", "한국 주식", "ETF")
JUDGE = WAYS[1:-1]; num = lambda v, k=4: None if v is None or not np.isfinite(v) else round(float(v), k)


def boot(x, block, two, reps=B, seed=3):
    """달 차례로 늘어선 값(빈 달은 nan)의 평균에 대한 달 묶음 재추출 p."""
    x = np.asarray(x, float); T = len(x); ok = np.isfinite(x)
    if ok.sum() < 12: return 1.
    r = np.random.default_rng(seed); k = int(np.ceil(T / block)); v, w = np.where(ok, x, 0.), ok.astype(float); cv, cw = (np.r_[0, np.cumsum(np.r_[a, a])] for a in (v, w)); s = r.integers(0, T, (reps, k)); ln = np.full(k, block); ln[-1] = T - block * (k - 1)
    a, b = ((c[s + ln] - c[s]).sum(1) for c in (cv, cw)); m = x[ok].mean(); d = a / np.maximum(b, 1) - m; p1 = float((1 + ((np.abs(d) >= abs(m)) if two else (d >= m)).sum()) / (reps + 1))
    p2 = rob(np.where(ok, x - m, 0) / ok.sum(), abs(m) if two else m, block); return max(p1, min(1., p2 * (2 if two else 1)))


def rob(psi, est, block):
    """겹치는 창 때문에 달끼리 닮은 것을 넣은 검정(코사인 가중, t 분포). 묶음이 적을 때 재추출이 우연을 너무 쉽게 넘기는 것을 막는다."""
    T = len(psi); b = max(3, int(T / block / 3)); s = (np.arange(T) + .5) / T; W = np.sqrt(2) * np.cos(np.pi * np.arange(1, b + 1)[:, None] * s); se = np.sqrt(((W @ psi) ** 2).mean()); return float(stats.t.sf(est / se, b)) if se > 0 else 1.


def holm(p):
    p = np.asarray(p, float); o = np.argsort(p); n = len(p); q = np.empty(n); q[o] = np.minimum(np.maximum.accumulate(p[o] * (n - np.arange(n))), 1); return q


def prep(E):
    ym = E["day"] // 100; E["ym"] = ym; E["mi"] = (ym // 100 - 2008) * 12 + ym % 100 - 1; d = pd.DataFrame({"k": ym * 10 + E["cls"], "v": E["vol"]}); g = d.groupby("k").v; rk, n = g.rank(pct=True).to_numpy(), g.transform("count").to_numpy()
    E["ter"] = np.where(np.isfinite(E["vol"]) & (n >= 9), np.clip(np.ceil(rk * 3 - 1e-9) - 1, 0, 2), -1).astype(int); E["per"] = np.select([(E["day"] >= a) & (E["day"] <= b) for a, b in PER.values()], [0, 1, 2], -1)
    E["lose"] = np.where(E["cls"] >= 2, 0., np.where(E["size"] >= 2, BIG, SMALL)); last = ym.max(); E["cut"] = {CLS[c]: [float(np.nanquantile(E["vol"][(ym == last) & (E["cls"] == c)], q)) for q in (1 / 3, 2 / 3)] for c in range(4) if ((ym == last) & (E["cls"] == c)).sum() >= 9}; E["last"] = int(last)
    r = pd.DataFrame({"k": ym * 10 + E["cls"], "r": E["r63"]}).groupby("k").r.rank(pct=True).to_numpy(); E["mom"] = np.where(np.isfinite(r), r > 2 / 3, np.nan); sec = np.array(E["sector"], object)[E["tid"]]; D = pd.DataFrame({"ym": ym, "mk": E["mk"], "s": sec, "r": E["r63"]})[(E["cls"] < 2) & (sec != "")]
    a = D.groupby(["ym", "mk", "s"]).r.agg(["mean", "count"]); a = a[a["count"] >= 3]; a["rk"] = a.groupby(level=[0, 1])["mean"].rank(pct=True); E["sec"] = np.full(len(ym), np.nan)
    if len(D): v = a["rk"].reindex(pd.MultiIndex.from_frame(D[["ym", "mk", "s"]])).to_numpy(); E["sec"][D.index] = np.where(np.isfinite(v), v > 2 / 3, np.nan)
    up, wild = np.full(len(ym), np.nan), np.full(len(ym), np.nan)
    for m, k in (("US", 0), ("KR", 1)):
        x = E["ix"][m]; q = {int(a) // 100: (float(b), float(c)) for a, b, c, o in zip(x["day"], x["up"], x["wild"], x["ok"]) if o}; i = E["mk"] == k; z = np.array([q.get(int(a), (np.nan, np.nan)) for a in ym[i]]).reshape(-1, 2); up[i], wild[i] = z[:, 0], z[:, 1]
    E["up"], E["wild"] = up, wild; return E


# ══ 회복 비율표 ══
def table(E):
    out = {}; n_bad = 0
    for c in range(4):
        for v in (0, 1, 2, 3):
            b = (E["cls"] == c) & ((E["ter"] == v) if v < 3 else (E["ter"] >= 0))
            for a, u in enumerate(U):
                i = np.flatnonzero(b & E["real"][:, a]); rec = E["rec"][i, a]; cell = {"r": []}
                for q, h in enumerate(HZ):
                    f = E["full"][i, q]; k = f & E["clean"][i, q]; n_bad += int((f & ~k).sum()) if v == 3 else 0; j = i[k]; x = (rec[k] > 0) & (rec[k] <= h); mo = len(np.unique(E["ym"][j])); tk = len(np.unique(E["tid"][j])); ok = len(j) >= 300 and mo >= 24 and tk >= 30; w = (1 - E["lose"][j]) ** (h / 252)
                    d = {"h": h, "n": len(j), "m": mo, "t": tk, "ok": ok}
                    if ok: d.update(raw=num(x.mean()), adj=num((x * w).mean()), per=[num(x[E["per"][j] == p].mean()) if (E["per"][j] == p).sum() >= 100 else None for p in range(3)], day=[num(rec[k][x].mean(), 1), num(np.median(rec[k][x]), 1)] if x.sum() >= 30 else None)
                    if ok and h in (63, 252): s, r = E["sup"][j], E["res"][j]; d.update(sup=num(((s > 0) & (s <= h)).mean()), res=num(((r > 0) & (r <= h)).mean()))
                    if ok and h == 252: y = E["mae"][j, a]; d.update(mae=[num(np.median(y)), num(np.quantile(y, .25))])
                    cell["r"].append(d)
                out[f"{CLS[c]}|{VN[v] if v < 3 else '전체'}|{round(u * 100)}"] = cell["r"]
    return out, n_bad


# ══ 지표 ══
def fac(E, f, a):
    if f < len(R.FAC): x = E["fac"][:, f].astype(float); return np.where(E["ok200"], x, np.nan) if "200" in FN[f] else x
    n = FN[f]
    if n == "위에 쌓인 거래량 많음": o = E["ovh"][:, R.UO.index(a)].astype(float); md = pd.DataFrame({"k": E["ym"] * 100 + E["cls"] * 10 + E["ter"], "v": o}).groupby("k").v.transform("median").to_numpy(); return np.where(np.isfinite(o), o > md, np.nan)
    return E[{"지수 200일선 위": "up", "시장 변동성 높음": "wild", "업종 상위": "sec", "종목 상승세 상위": "mom"}[n]]


def monthly(E, g, x, a, q, N):
    """달마다 (켜진 쪽 회복 비율 - 꺼진 쪽). 같은 종류·같은 변동성 안에서 견준 뒤 무게를 두어 합친다."""
    h = HZ[q]; i = np.flatnonzero(g & E["real"][:, a] & E["full"][:, q] & E["clean"][:, q] & np.isfinite(x) & (E["ter"] >= 0)); y = ((E["rec"][i, a] > 0) & (E["rec"][i, a] <= h)).astype(float); on = x[i] > 0; c = E["mi"][i] * 12 + E["cls"][i] * 3 + E["ter"][i]; L = N * 12; f = lambda m, w=None: np.bincount(c[m], None if w is None else w[m], L)
    a1, a0, s1, s0 = f(on), f(~on), f(on, y), f(~on, y); ok = (a1 >= 5) & (a0 >= 5)
    with np.errstate(all="ignore"): d = np.where(ok, s1 / a1 - s0 / a0, 0); w = np.where(ok, 2 / (1 / a1 + 1 / a0), 0); ws = w.reshape(N, 12).sum(1); return np.where(ws > 0, (d * w).reshape(N, 12).sum(1) / ws, np.nan), int(len(i)), num(y[on].mean()) if on.any() else None, num(y[~on].mean()) if (~on).any() else None


def market(E, g, x, a, q, N):
    """지수 지표: 달(과 시장)마다 회복 비율을 내고, 시장 평균을 뺀 뒤 켜진 달과 꺼진 달을 견준다."""
    h = HZ[q]; i = np.flatnonzero(g & E["real"][:, a] & E["full"][:, q] & E["clean"][:, q] & np.isfinite(x) & (E["ter"] >= 0)); y = ((E["rec"][i, a] > 0) & (E["rec"][i, a] <= h)).astype(float); c = E["mi"][i] * 2 + E["mk"][i]; n, s, o = np.bincount(c, minlength=N * 2), np.bincount(c, y, N * 2), np.bincount(c, x[i], N * 2)
    with np.errstate(all="ignore"): r = np.where(n >= 20, s / n, np.nan).reshape(N, 2); f = np.where(n >= 20, o / n, np.nan).reshape(N, 2) > .5
    with warnings.catch_warnings(): warnings.simplefilter("ignore"); return r - np.nanmean(r, 0), np.where(np.isfinite(r), f, False), np.isfinite(r), int(len(i)), num(y[x[i] > 0].mean()) if (x[i] > 0).any() else None, num(y[x[i] <= 0].mean()) if (x[i] <= 0).any() else None


def mboot(r, f, ok, block, reps=B, seed=3):
    T = len(r); v = np.where(ok, r, 0); q = np.random.default_rng(seed); k = int(np.ceil(T / block)); s = q.integers(0, T, (reps, k)); ln = np.full(k, block); ln[-1] = T - block * (k - 1); cu = lambda z: np.r_[0, np.cumsum(np.r_[z, z])]; A = [cu(z) for z in ((v * f).sum(1), (f & ok).sum(1).astype(float), (v * ~f).sum(1), (~f & ok).sum(1).astype(float))]; S = [(c[s + ln] - c[s]).sum(1) for c in A]; T0 = [c[T] for c in A]
    if min(T0[1], T0[3]) < 6: return 1.
    m = T0[0] / T0[1] - T0[2] / T0[3]; good = (S[1] > 0) & (S[3] > 0); d = S[0][good] / S[1][good] - S[2][good] / S[3][good] - m; psi = ((v - T0[0] / T0[1]) * (f & ok)).sum(1) / T0[1] - ((v - T0[2] / T0[3]) * (~f & ok)).sum(1) / T0[3]; return max(float((1 + (np.abs(d) >= abs(m)).sum() + (~good).sum()) / (reps + 1)), min(1., 2 * rob(psi, abs(m), block)))


def factors(E):
    N = int(E["mi"].max()) + 1; G = [E["cls"] == 0, E["cls"] == 1, E["cls"] >= 2]; P = [(0, 108), (108, 168), (168, N)]; out = []
    for gi, g in enumerate(G):
        for h in (63, 252):
            q = HZ.index(h)
            for f, nm in enumerate(FN):
                row = {"g": GR[gi], "h": h, "f": nm}; V = []
                for a in (3, 1, 5):
                    x = fac(E, f, a)
                    if nm in ("지수 200일선 위", "시장 변동성 높음"):
                        r, o, k, n, y1, y0 = market(E, g, x, a, q, N); df = lambda p: (r[p[0]:p[1]][o[p[0]:p[1]] & k[p[0]:p[1]]].mean() - r[p[0]:p[1]][~o[p[0]:p[1]] & k[p[0]:p[1]]].mean()) if (o[p[0]:p[1]] & k[p[0]:p[1]]).sum() >= 3 and (~o[p[0]:p[1]] & k[p[0]:p[1]]).sum() >= 3 else np.nan; d = [df(p) for p in P]; al = df((0, N)); p = mboot(r[108:], o[108:], k[108:], h // 21 + 1) if a == 3 else None
                    else:
                        m, n, y1, y0 = monthly(E, g, x, a, q, N)
                        with warnings.catch_warnings(): warnings.simplefilter("ignore"); d = [np.nanmean(m[s:e]) if np.isfinite(m[s:e]).sum() >= 12 else np.nan for s, e in P]; al = np.nanmean(m) if np.isfinite(m).any() else np.nan
                        p = boot(m[108:], h // 21 + 1, True) if a == 3 else None
                    V.append((d, al, p, n, y1, y0))
                d, al, p, n, y1, y0 = V[0]; sg = np.sign(d); row.update(n=n, on=y1, off=y0, per=[num(v) for v in d], diff=num(al), p=p, same=bool(np.isfinite(d).all() and abs(sg.sum()) == 3), near=bool(all(np.isfinite(v[1]) and np.sign(v[1]) == np.sign(al) for v in V[1:])), nb=[num(v[1]) for v in V[1:]], big=bool(np.isfinite(al) and abs(al) >= .03)); out.append(row)
    for r, q in zip(out, holm([r["p"] for r in out])): r["holm"] = num(q); r["p"] = num(r["p"], 5); r["pass"] = bool(r["same"] and r["near"] and r["big"] and q < .05)
    return out


# ══ 대응 방법 ══
def cvar(x): k = max(1, int(np.ceil(len(x) * .05))); return float(np.sort(x)[:k].mean())


def control(E, i, h, q, mult=1.):
    """처음부터 평균 비중 q만큼만 들고 가만히 있는 계좌의 수익. 다음 날 시가에 비중을 바꾸므로 그날 배당락 몫(d0)은 비중과 상관없이 한 주치를 받는다."""
    a = E["cend"][i, h]; cs = E["csend"][i, h] * mult; o = E["o1"][i]; cb1, cs1 = E["c1"][i, 0] * mult, E["c1"][i, 1] * mult; d0 = E["d0"][i]; g = q * (a * (1 - cs) + E["dsum"][i, h] - d0) + d0; return (g + np.where(q < 1, (1 - q) * o * (1 - cs1), -(q - 1) * o * (1 + cb1)) + CASH) / (1 + CASH) - 1


def ways(E):
    N = int(E["mi"].max()) + 1; out, P = {}, []; mm = lambda x, i: np.bincount(E["mi"][i], x, N) / np.where(np.bincount(E["mi"][i], minlength=N) > 0, np.bincount(E["mi"][i], minlength=N), np.nan)
    def alpha(i, h, key, fee=False):
        """기간마다 그 묶음의 평균 비중으로 맞춘 '방법의 몫' — 달 평균의 차례."""
        s = np.full(N, np.nan); qs = []
        for p in range(3):
            j = i[E["per"][i] == p]; q = float(np.nanmean(E["q|" + key][j, h])) if len(j) else np.nan; qs.append(q)
            if not len(j): continue
            r = E["r|" + key][j, h].astype(float); c = control(E, j, h, q, 2. if fee else 1.)
            if fee: r = r - (E["f|" + key][j, h] + E["s|" + key][j, h] * E["cend"][j, h] * E["csend"][j, h]) / (1 + CASH)
            d = mm(r - c, j); s = np.where(np.isfinite(d), d, s)
        return s, qs
    pm = lambda s: [float(np.nanmean(s[a:b])) if np.isfinite(s[a:b]).any() else np.nan for a, b in ((0, 108), (108, 168), (168, N))]
    with warnings.catch_warnings():
        warnings.simplefilter("ignore")
        for c in range(4):
            for v in (0, 1, 2, 3):
                b = (E["cls"] == c) & ((E["ter"] == v) if v < 3 else (E["ter"] >= 0))
                for h, H in enumerate(HS):
                    i = np.flatnonzero(b & E["sok"][:, h] & E["sok|이웃"][:, h]); per = E["per"][i]; n = [int((per == p).sum()) for p in range(3)]; mo = [len(np.unique(E["ym"][i[per == p]])) for p in range(3)]; rows = {}
                    if min(n) < 1: continue
                    for w in WAYS:
                        r = E["r|" + w][i, h].astype(float); d = {"n": len(i), "m": len(np.unique(E["ym"][i])), "mean": num(np.nanmean(mm(r, i))), "per": [num(x) for x in pm(mm(r, i))], "med": num(np.median(r)), "medp": [num(np.median(r[per == p])) for p in range(3)], "bad": num(cvar(r)), "badp": [num(cvar(r[per == p])) for p in range(3)], "low": num(np.median(E["m|" + w][i, h])), "q": num(np.mean(E["q|" + w][i, h]), 3), "win": num((r > 0).mean()), "adj": num(np.nanmean(mm(r, i)) - (E["lose"][i] * H / 252 * E["q|" + w][i, h]).mean() / (1 + CASH))}
                        d["rec"] = [num((E["b|" + w][k, h, a] * (1 - E["lose"][k]) ** (H / 252)).mean()) if len(k) >= 300 else None for a, k in enumerate(i[E["real"][i, U.index(u)]] for u in R.US)]; k = i[E["real"][i, U.index(.20)]]; d["rec0"] = num(E["b|" + w][k, h, 1].mean()) if len(k) else None
                        d["reg"] = [num(np.nanmean(mm(r[x], i[x]))) if x.sum() >= 100 else None for x in (E["up"][i] == 1, E["up"][i] == 0)]
                        if w in JUDGE:
                            s, qs = alpha(i, h, w); d["al"] = [num(x, 5) for x in pm(s)]; d["nb"] = [num(x, 5) for x in pm(alpha(i, h, w + "|이웃")[0])] if "r|" + w + "|이웃" in E else d["al"]; d["fee"] = [num(x, 5) for x in pm(alpha(i, h, w, True)[0])]; d["p"] = boot(s[108:], H // 21 + 1, False); d["n3"], d["m3"] = n, mo
                            if v < 3: P.append((d, f"{CLS[c]}|{VN[v]}|{H}", w))
                        rows[w] = d
                    out[f"{CLS[c]}|{VN[v] if v < 3 else '전체'}|{H}"] = rows
    pos = lambda a: all(x is not None and x > 0 for x in a); tally = {}
    for (d, key, w), q in zip(P, holm([d["p"] for d, *_ in P])):
        B0 = out[key][WAYS[0]]; d["holm"] = num(q); c = {"표본": min(d["n3"]) >= 300 and min(d["m3"]) >= 24, "방법의 몫": pos(d["al"]), "우연 아님": q < .05, "이웃 값": pos(d["nb"]), "비용 두 배": pos(d["fee"])}; ge = lambda a, b: all(x >= y for x, y in zip(a, b))
        g = {"수익": {"평균": ge(d["per"], B0["per"]), "회복": d["rec0"] is not None and d["rec0"] >= B0["rec0"] - .01}, "정리": {"가운데값": ge(d["medp"], B0["medp"]), "나쁜 5%": ge(d["badp"], B0["badp"])}, "방어": {"나쁜 5%": all(x >= .8 * y for x, y in zip(d["badp"], B0["badp"]))}}
        d["miss"] = [k for k, x in c.items() if not x]; d["goal"] = {k: [a for a, x in z.items() if not x] for k, z in g.items()}; d["pass"] = [k for k, z in d["goal"].items() if not z and not d["miss"]]
        for k, x in c.items(): tally.setdefault(w, {}).setdefault(k, 0); tally[w][k] += bool(x)
        for k, z in d["goal"].items(): tally[w].setdefault("목표 " + k, 0); tally[w]["목표 " + k] += not z
        tally[w].setdefault("통과", 0); tally[w]["통과"] += bool(d["pass"])
    for rows in out.values():
        for d in rows.values():
            if "p" in d: d["p"] = num(d["p"], 5)
    return out, tally, len(P)


def main(path, out):
    E = prep(pickle.load(open(path, "rb"))); T, nb = table(E); F = factors(E); Wy, tally, n = ways(E); now = {t: {"day": d, "vol": num(v, 5), "cls": (k := 3 if kd == "레버리지" else 2 if kd != "주식" else int(m == "KR")), "ter": int(np.searchsorted(E["cut"][CLS[k]], v)) if CLS[k] in E["cut"] and np.isfinite(v) else None} for t, (d, v, kd, m) in E["now"].items()}
    J = {"기준": "docs/2027-01-01-hold-prereg.md", "last": E["last"], "n": len(E["day"]), "tickers": len(E["names"]), "cls": {CLS[c]: {"n": int((E["cls"] == c).sum()), "t": len(np.unique(E["tid"][E["cls"] == c])), "small": num((E["size"][E["cls"] == c] < 2).mean())} for c in range(4)}, "bad": nb, "dead": int(E["dead"].sum()), "cut": E["cut"], "U": U, "HZ": HZ, "HS": HS, "table": T, "factors": F, "ways": Wy, "tally": tally, "tests": n, "now": now}
    json.dump(J, open(os.path.join(out, "hr.json"), "w"), ensure_ascii=False, separators=(",", ":"), default=lambda o: o.item() if hasattr(o, "item") else str(o))
    print("표본", J["n"], "종목", J["tickers"], J["cls"], "· 오류 구간으로 뺀 기간", nb, "· 끊긴 표본", J["dead"]); pc = lambda v: "  – " if v is None else f"{v * 100:5.1f}"
    for c in CLS:
        for v in VN: print(c, v, "20% 물림 → 회복(낮춘 값 / 원래)", " ".join(f"{d['h']}일 {pc(d.get('adj'))}/{pc(d.get('raw'))}" for d in T[f"{c}|{v}|20"]), "표본", T[f"{c}|{v}|20"][3]["n"])
    print("지표 합격", sum(r["pass"] for r in F), "/", len(F))
    for r in sorted(F, key=lambda r: r["holm"])[:24]: print("  ", r["g"], r["h"], r["f"], "차이", r["diff"], r["per"], "보정 p", r["holm"], "이웃", r["nb"], "합격" if r["pass"] else "")
    print("방법 판정", n, {w: t for w, t in tally.items()})
    for k, rows in Wy.items():
        for w, d in rows.items():
            if d.get("pass"): print("통과", k, w, d["pass"], d["al"], d["holm"])
    for k in [f"{c}|{v}|252" for c in CLS for v in VN]:
        if k in Wy: print(k); [print("   ", f"{w:<12}", "평균", pc(d["mean"]), "가운데", pc(d["med"]), "나쁜5%", pc(d["bad"]), "비중", d["q"], "회복(20%)", pc(d["rec"][1]), "몫", [pc(x) for x in d.get("al", [])], "보정 p", d.get("holm"), ",".join(d.get("miss", []))) for w, d in Wy[k].items()]


def selftest():
    bad = 0

    def ok(n, c): nonlocal bad; bad += not c; print("통과" if c else "실패", n)
    r = np.random.default_rng(1); ok("묶음 재추출: 확실한 차이", boot(r.normal(1, .5, 100), 4, False) < .001); p = np.array([boot(r.normal(0, 1, 100), 4, False, 1000, k) for k in range(300)]); ok(f"묶음 재추출: 차이 없음 → 5% 안팎({(p < .05).mean():.3f})", .02 < (p < .05).mean() < .11)
    for L in (4, 13): e = r.normal(size=(3000, 119 + L)); c = np.cumsum(e, 1); q = c[:, L:] - c[:, :-L]; w = np.array([rob((x - x.mean()) / 119, x.mean(), L) for x in q]); ok(f"창이 겹쳐도 가짜 합격이 안 는다(묶음 {L}: 5% → {(w < .05).mean():.3f}, 1% → {(w < .01).mean():.3f})", (w < .05).mean() < .07 and (w < .01).mean() < .018)
    ok("빈 달은 세지 않는다", abs(boot(np.r_[r.normal(1, .1, 40), np.full(10, np.nan)], 3, True)) < .001); ok("Holm 손계산", np.allclose(holm([.01, .04, .03]), [.03, .06, .06])); ok("나쁜 5%", abs(cvar(np.arange(100.)) - 2) < 1e-9)
    E = {"cend": np.array([[1.2]]), "csend": np.array([[.002]]), "o1": np.array([1.01]), "c1": np.array([[.001, .002]]), "dsum": np.array([[.01]]), "d0": np.array([.004])}; ok("비중 1은 그대로 보유와 같다", np.allclose(control(E, np.array([0]), 0, 1.), (1.2 * .998 + .01 + .5) / 1.5 - 1)); ok("비중 0.5", np.allclose(control(E, np.array([0]), 0, .5), (.5 * (1.2 * .998 + .006) + .004 + .5 * 1.01 * .998 + .5) / 1.5 - 1)); ok("비중 1.2", np.allclose(control(E, np.array([0]), 0, 1.2), (1.2 * (1.2 * .998 + .006) + .004 - .2 * 1.01 * 1.001 + .5) / 1.5 - 1)); n, M = 40, 21; c = 100 * np.exp(np.cumsum(r.normal(0, .03, (n, M)), 1)); o = c * 1.001; dv = np.zeros((n, M)); dv[:, 0] = .7; dv[:, 9] = .4; W = {"o": o, "h": c * 1.01, "l": c * .99, "c": c, "tv": np.ones((n, M), bool), "tk": np.full(n, .01), "cb": np.full((n, M), .001), "cs": np.full((n, M), .002), "dv": dv, "od": np.zeros((n, M), bool)}; C0 = np.full(n, 100.)
    lv = {k: np.full(n, x) for k, x in (("low1", 1.), ("low2", .5), ("hi20", 1e6), ("hi60", 1e6), ("hi120", 1e6), ("atr", 3.))}; lv["brk"] = np.full((n, M), 1.); E = {"cend": c[:, -1:] / 100, "csend": W["cs"][:, -1:], "o1": o[:, 0] / 100, "c1": np.stack([W["cb"][:, 0], W["cs"][:, 0]], 1), "dsum": dv.sum(1, keepdims=True) / 100, "d0": dv[:, 0] / 100}
    for w, q in (("그대로 보유", 1.), ("절반 축소", .5), ("전량 정리", 0.)): Q, K, _ = R.account(W, C0, w, lv); ok(f"다음 날 배당락이 있어도 비교 계좌와 같다: {w}", np.allclose((Q[:, -1] * c[:, -1] * (1 - .002) + K[:, -1]) / 150 - 1, control(E, np.arange(n), 0, q)))
    print("실패", bad); return bad


if __name__ == "__main__":
    ap = argparse.ArgumentParser(); ap.add_argument("--selftest", action="store_true"); ap.add_argument("--hr"); ap.add_argument("--out", default="/tmp/hr"); a = ap.parse_args()
    if a.selftest: sys.exit(1 if selftest() else 0)
    main(a.hr, a.out)
