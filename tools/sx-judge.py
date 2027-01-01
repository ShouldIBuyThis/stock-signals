#!/usr/bin/env python3
"""손절 추가 연구 — 합격 판정 · 닿은 날 관찰 · 계좌 비교 · 빠진 자료 점검(읽기 전용). 기준: docs/2027-01-01-stop2-prereg.md
사용: python tools/sx-judge.py --sx DIR/sx.pkl --divs DIR/div.pkl --tab a/tab.pkl b/tab.pkl --out DIR     시험: python tools/sx-judge.py --selftest"""
import argparse
import importlib.util
import io
import json
import math
import multiprocessing as mp
import os
import pickle
import re
import sys
import time
import zipfile

import numpy as np
import pandas as pd

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


def _mod(n, p): s = importlib.util.spec_from_file_location(n, os.path.join(ROOT, p)); m = importlib.util.module_from_spec(s); sys.modules[n] = m; s.loader.exec_module(m); return m


J = _mod("xsj", "tools/xs-judge.py"); A = _mod("sxl", "tools/sx-lab.py"); L, X = A.L, A.X
PN, GN, HS, ALL = list(L.PER), A.GN[:6], A.HS, A.BASE + A.MAIN; VOL = {"거래량 지지선", "거래량 매물대", "두 단계", "두 단계+안전선"}; LAG = {20: 1, 60: 3, 252: 12}
num = lambda v, k=4: None if v is None or not np.isfinite(v) else round(float(v), k)
base_of = lambda hh: "손절 없음" if hh == 252 else "지금 규칙"


def val(E, k, hh, div=True): r = E[f"r|{k}|{hh}"].astype(float); return r + E[f"y|{k}|{hh}"].astype(float) if div else r


def mult(a, b):
    """앞 기간에서 잰 나쁜 5% 평균을 기준(b)과 같게 만드는 배수. 늘리지는 않는다."""
    x, y = J.tail(a), J.tail(b); return float(min(1, y / x)) if x < 0 and y < 0 else 1.


# ══ 판정 ══
def rules(E, bias):
    day, g = E["day"], E["g"]; P = J.per(day); ym = day // 100; rows = []; M = {}; names = ALL + A.SEE
    for hh in HS:
        bk = base_of(hh); AM = {}
        def money(k): return AM.setdefault(k, J.amount(E[f"w|{k}|{hh}"], g))
        for gi, gn in enumerate(GN):
            for k in names:
                v = val(E, k, hh); q0 = (g == gi) & np.isfinite(v) & np.isfinite(val(E, bk, hh)); q0 &= E["vok"] if k.split("|")[0] in VOL else True; b = val(E, bk, hh) * money(bk); raw = v * money(k); f = q0 & P[0]; mu = 1. if k == bk else mult(raw[f], b[f]); M[gn, hh, k] = mu; m = raw * mu; x = E[f"x|{k}|{hh}"].astype(float); w0 = val(E, k, hh, False); b0 = val(E, bk, hh, False) * money(bk); d = E[f"d|{k}|{hh}"]; o = {"g": gn, "H": hh, "k": k, "mult": round(mu, 3), "per": {}}
                for pn, pm in zip(PN, P):
                    q = q0 & pm; n = int(q.sum()); z = {"n": n, "d": int(len(np.unique(day[q])))}
                    if n:
                        ix = q & np.isfinite(x); z.update(mean=num(v[q].mean()), med=num(np.median(v[q])), win=num((v[q] > 0).mean()), es=num(J.tail(v[q])), worst=num(v[q].min()), y=num((v - w0)[q].mean(), 5), hold=num(d[q].mean(), 1), stop=num((E[f"k|{k}|{hh}"][q] >= 1).mean()), amt=num((money(k) * mu)[q].mean(), 1), won=num(m[q].mean(), 3), wones=num(J.tail(m[q]), 2), bes=num(J.tail(b[q]), 2), bmean=num(val(E, bk, hh)[q].mean()), ix=num(x[ix].mean()), ex=num((v - x)[ix].mean()), exwon=num(((v - x) * money(k) * mu)[ix].mean(), 3), ex0=num(((w0 - E[f"x0|{k}|{hh}"]) * money(k) * mu)[ix].mean(), 3), diff0=num((w0 * money(k) * mu - b0)[q].mean(), 3))
                        s = bias.get(gn); z["exadj"] = num(((v - x - s * d / 252) * money(k) * mu)[ix].mean(), 3) if s is not None else None; e = (v - x)[ix].mean(); z["flip"] = num(100 * e / (.9 + v[ix].mean()), 2) if gn.startswith("한국") else None
                    z["diff"], z["p"] = (num(c, 5) if i == 0 else c for i, c in enumerate(J.mt((m - b)[q], ym[q], LAG[hh]))); o["per"][pn] = z
                if k in A.MAIN:
                    nb = []
                    for s in A.NB[k]:
                        for t, _ in A.NV[s]: u = val(E, f"{k}|{t}", hh); r = u * J.amount(E[f"w|{k}|{t}|{hh}"], g); y = q0 & np.isfinite(r); c = r * mult(r[y & P[0]], b[y & P[0]]) - b; nb.append([t] + [num(c[y & P[a]].mean(), 3) if (y & P[a]).any() else None for a in (1, 2)])
                    o["nb"] = nb
                rows.append(o)
    T = [o for o in rows if o["k"] in A.MAIN]; h = J.holm([o["per"]["가운데"]["p"] if o["per"]["가운데"]["n"] >= 100 else np.nan for o in T]); nn = lambda v: -1e9 if v is None else v
    for o, hp in zip(T, h):
        p = o["per"]; o["holm"] = num(hp); c = {}; late = ("가운데", "뒤")
        c["표본"] = all(p[a]["n"] >= 100 and p[a]["d"] >= 40 for a in PN); c["기준보다"] = bool(c["표본"] and np.isfinite(hp) and hp < .05 and all(nn(p[a]["diff"]) > 0 for a in late))
        c["나쁜5%"] = all(nn(p[a].get("wones")) >= 1.1 * (p[a].get("bes") or 0) for a in late); c["지수보다"] = all(nn(p[a].get("exwon")) > 0 for a in late); c["이웃"] = all(nn(v) > 0 for r in o["nb"] for v in r[1:])
        c["사라진종목"] = True if "ETF" in o["g"] or o["g"] == "레버리지" else all(nn(p[a].get("flip")) >= 1 for a in late) if o["g"].startswith("한국") else all(nn(p[a].get("exadj")) > 0 for a in late); o["c"] = c; o["pass"] = all(c.values())
    for o in rows:
        for z in o["per"].values(): z["p"] = num(z["p"], 5)
    return rows, M


# ══ 닿은 날 · 깨진 날 ══
def two(x, h, ym, lag=1):
    """h인 쪽 평균 − 아닌 쪽 평균과, 그 차이가 0보다 작다는 한쪽 p(월별 묶음)."""
    q = np.isfinite(x); x, h, ym = x[q], h[q], ym[q]; n = len(x); k = h.mean() if n else 0
    if n < 20 or not 0 < k < 1: return np.nan, np.nan
    d = x[h].mean() - x[~h].mean(); i = np.where(h, (x - x[h].mean()) / k, -(x - x[~h].mean()) / (1 - k)); m = ym // 100 * 12 + ym % 100; e = np.bincount((m - m.min()).astype(int), i); v = (e ** 2).sum() + sum(2 * (1 - j / (lag + 1)) * (e[j:] * e[:-j]).sum() for j in range(1, lag + 1)); v = max(v, (e ** 2).sum() * .1); se = math.sqrt(v) / n
    return float(d), float(.5 * math.erfc(-d / se / math.sqrt(2)))


def touch(B):
    day, g, li, br, vr, im, r1, r2, r3, blw, dep = B[:, :11].T; F, I = B[:, 11:16], B[:, 16:21]; X5 = F - I; day = day.astype(int); ym = day // 100; P = [(day >= a) & (day <= b) for a, b in L.PER.values()]; out = []; st = lambda q: {"n": int(q.sum()), "rec": [num(r[q].mean()) for r in (r1, r2, r3)], "ret": [num(v) for v in F[q].mean(0)], "ex": [num(v) for v in X5[q].mean(0)], "up": num((F[q, 4] > 0).mean()), "es": num(J.tail(F[q, 4]))} if q.sum() >= 15 else {"n": int(q.sum())}
    for gi, gn in enumerate(GN):
        for a, nm in enumerate(("20일 선", "매물대")):
            q = (g == gi) & (li == a); o = {"g": gn, "line": nm, "장중만": st(q & (br == 0)), "종가 붕괴": st(q & (br == 1)), "per": {pn: {"장중만": st(q & (br == 0) & p), "종가 붕괴": st(q & (br == 1) & p)} for pn, p in zip(PN, P)}}; b = q & (br == 1); o["vol"] = {n: st(b & (vr >= lo) & (vr < hi)) for n, lo, hi in (("1배 미만", 0, 1), ("1~1.5", 1, 1.5), ("1.5~2.5", 1.5, 2.5), ("2.5배 이상", 2.5, 1e9))}; o["시장 급락일"] = st(b & (im <= -.01)); o["그 밖의 날"] = st(b & (im > -.01))
            # 깨진 뒤 N일 안에 돌아왔는지로 나눈 그 뒤(다음 날 시가가 아니라 N일 뒤부터가 아니므로 관찰만)
            o["돌아옴"] = {"3일 안": st(b & (r3 == 1)), "못 돌아옴": st(b & (r3 == 0))}; out.append(o)
    T = []
    for gi, gn in enumerate(GN):
        q = (g == gi) & (li == 0) & (br == 1) & np.isfinite(vr); o = {"g": gn, "per": {}}
        for pn, p in zip(PN, P): z = q & p; d, pv = two(X5[z, 4], vr[z] >= 1.5, ym[z]); o["per"][pn] = {"hi": int((vr[z] >= 1.5).sum()), "lo": int((vr[z] < 1.5).sum()), "diff": num(d), "p": pv}
        T.append(o)
    for o, h in zip(T, J.holm([o["per"]["가운데"]["p"] for o in T])): o["holm"] = num(h); o["pass"] = bool(np.isfinite(h) and h < .05 and all((o["per"][a]["diff"] or 1) < 0 for a in PN))
    for o in T:
        for z in o["per"].values(): z["p"] = num(z["p"], 5)
    return {"rows": out, "test": T}


# ══ 계좌 ══
W = {}


def sim(a):
    """(방식, 보유 한도, 씨앗) → 날마다 자산(처음 1)과 평균 투자 비중, 산 횟수."""
    k, hh, seed = a; D = W; K = D["K"][k, hh]; r = np.random.default_rng(seed); nd = D["nd"]; cash, late, prev, pos, held, eq, inv, nt = 1., 0., 1., [], set(), np.ones(nd), 0., 0; av, ad, w, hd, hv = K["av"], K["ad"], K["w"], K.get("hd"), K.get("hv"); mu, cap, C, V, tid, buy, v0 = K["mult"], D["cap"], D["C"], D["V"], D["tid"], D["buy"], D["v0"]
    for t in range(nd):
        cash += late; late = 0.; c = D["by"][t]
        if len(c):
            for q in (r.permutation(c) if len(c) > 1 else c):
                if cash < prev * .001: break
                if tid[q] in held or not K["ok"][q]: continue
                m = min(prev * min(.01 / max(w[q], 1e-4), cap) * mu, cash); cash -= m; pos.append([q, m, 1.]); held.add(tid[q]); nt += 1
        keep, v = [], 0.
        for p in pos:
            q, m, f = p
            if hd is not None and f == 1. and hd[q] == t: late += m * hv[q]; p[2] = f = .5
            if ad[q] == t: late += m * (av[q] - (hv[q] if f < 1 else 0)); held.discard(tid[q]); continue
            v += m * f * (C[t, tid[q]] + V[t, tid[q]] - v0[q]) / buy[q]; keep.append(p)
        pos = keep; prev = eq[t] = cash + late + v; inv += v / prev if prev > 0 else 0
    return k, hh, seed, eq, inv / nd, nt


def perf(x):
    """연 수익률 · 최대 낙폭 · 그 고점을 되찾는 데 걸린 거래일(못 찾으면 -1)."""
    x = np.r_[1., x]; n = len(x) - 1; pk = np.maximum.accumulate(x); dd = x / pk - 1; b = int(dd.argmin()); a = int(np.flatnonzero(x[:b + 1] == pk[b])[-1]); u = np.flatnonzero(x[b:] >= pk[b]); c = x[-1] ** (252 / n) - 1 if x[-1] > 0 else -1.
    return float(c), float(dd[b]), int(b + u[0] - a) if len(u) else -1


def ruin(R, seed, n, H=2520, k=60):
    """하루 수익률을 60거래일 덩어리로 다시 뽑아 10년 동안 반토막·파산(처음의 50%·20%)이 된 횟수."""
    r = np.random.default_rng(seed); s = r.integers(0, len(R) - k + 1, (n, H // k)); i = (s[:, :, None] + np.arange(k)).reshape(n, -1); m = np.cumprod(1 + R[i], 1).min(1); return int((m <= .5).sum()), int((m <= .2).sum())


def account(E, S, ix, icd, M, div, seeds=50, jobs=4):
    out = {}; names = E["names"]; pp = {"전체": (20080101, 20261231), **L.PER}
    for mk in L.IDX:
        z = ix[mk]; s = np.flatnonzero(z["day"] >= 20080101)[0]; cal = z["day"][s:]; nd = len(cal); tx = 1 - A.TAX[mk]; zc = z["C"].astype(float); dv = np.diff(np.r_[0, icd[mk]]) * tx; tr = np.r_[zc[s] / float(z["O"][s]) * (1 - X.IXC), (zc[s + 1:] + dv[s + 1:]) / zc[s:-1]]; bh = np.cumprod(tr)
        PI = {a: perf(np.cumprod(tr[(cal >= u) & (cal <= v)])) for a, (u, v) in pp.items()}; ir = ruin(tr[1:] - 1, 7, 2000); out[mk] = {"지수": {"per": {a: [num(v[0]), num(v[1]), v[2]] for a, v in PI.items()}, "ruin": [ir[0] / 2000, ir[1] / 2000], "low": num(bh.min())}, "day": cal[::21].tolist(), "ix": np.round(bh[::21], 4).tolist(), "g": {}}
        mm = np.array([S[t]["m"] == mk for t in names])
        for gi, gn in enumerate(GN):
            q = np.flatnonzero((E["g"] == gi) & E["aok"] & mm[E["tid"]]); e = np.searchsorted(cal, E["eday"][q]); y = e < nd; y &= cal[np.minimum(e, nd - 1)] == E["eday"][q]; q, e = q[y], e[y]
            if len(q) < 100: continue
            ut, ti = np.unique(E["tid"][q], return_inverse=True); C = np.full((nd, len(ut)), np.nan, np.float32); V = np.zeros((nd, len(ut)), np.float32); dd = []
            for a, t in enumerate(ut):
                u = S[names[t]]; j = np.searchsorted(u["day"], cal, side="right") - 1; C[:, a] = np.where(j >= 0, u["C"][np.maximum(j, 0)], np.nan); dd.append(u["day"]); x, r = div.get(names[t], (np.zeros(0, int), np.zeros(0))); c = np.zeros(len(u["day"])); i = np.searchsorted(u["day"], x); k = (i > 0) & (i < len(c)); k[k] &= u["day"][i[k]] == x[k]; np.add.at(c, i[k], r[k] * u["C"][i[k] - 1].astype(float)); c = np.cumsum(c) * tx; V[:, a] = np.where(j >= 0, c[np.maximum(j, 0)], 0)

            def cald(off): o = np.full(len(q), -9); b = np.flatnonzero(off >= 0); o[b] = [min(np.searchsorted(cal, dd[ti[a]][E["e"][q[a]] + off[a]]), nd - 1) for a in b]; return o
            by = [[] for _ in range(nd)]
            for a, t in enumerate(e): by[t].append(a)
            K = {}
            for hh in HS:
                for k in ALL:
                    d = E[f"d|{k}|{hh}"][q].astype(int); av = E[f"a|{k}|{hh}"][q].astype(float); o = {"av": av, "ad": cald(np.where(np.isfinite(av), d, -1)), "w": E[f"w|{k}|{hh}"][q].astype(float), "mult": M[gn, hh, k], "ok": E["vok"][q] if k in VOL else np.ones(len(q), bool)}
                    if k == "반씩": o["hd"], o["hv"] = cald(E[f"hd|{k}|{hh}"][q].astype(int)), E[f"hv|{k}|{hh}"][q].astype(float)
                    K[k, hh] = o
            buy = E["buy"][q] * (1 + E["cb"][q]); W.clear(); W.update(nd=nd, by=[np.array(b, int) for b in by], K=K, C=C, V=V, tid=ti, buy=buy, v0=V[e, ti].astype(float), cap=.1 if gi == 5 else .2)
            with mp.get_context("fork").Pool(jobs) as p: rr = p.map(sim, [(k, hh, i) for hh in HS for k in ALL for i in range(seeds)], chunksize=10)
            R = {}
            for hh in HS:
                for k in ALL:
                    T = [x for x in rr if x[0] == k and x[1] == hh]; Q = {a: [perf(x[3][(cal >= u) & (cal <= v)] / (x[3][np.flatnonzero(cal >= u)[0] - 1] if cal[0] < u else 1.)) for x in T] for a, (u, v) in pp.items()}; ra = lambda v: v[0] / -v[1] if v[1] < 0 else np.nan
                    win = [all(ra(Q[a][i]) > ra(PI[a]) for a in PN) and sum(Q[a][i][0] > PI[a][0] for a in PN) >= 2 for i in range(len(T))]; rn = np.array([ruin(np.diff(x[3]) / x[3][:-1], 100 + x[2], 2000 // seeds) for x in T]).sum(0) / (2000 // seeds * seeds); md = int(np.argsort([x[3][-1] for x in T])[len(T) // 2]); rec = [v[2] for v in Q["전체"]]
                    R[f"{k}|{hh}"] = {"per": {a: [num(np.median([v[0] for v in Q[a]])), num(np.median([v[1] for v in Q[a]]))] for a in pp}, "range": [num(min(v[0] for v in Q["전체"])), num(max(v[0] for v in Q["전체"]))], "rec": num(np.median([v for v in rec if v >= 0]), 0) if any(v >= 0 for v in rec) else None, "unrec": num(np.mean([v < 0 for v in rec]), 2), "half": num(np.mean([x[3].min() <= .5 for x in T]), 2), "bust": num(np.mean([x[3].min() <= .2 for x in T]), 2), "ruin": [num(v) for v in rn], "inv": num(np.mean([x[4] for x in T]), 3), "n": int(np.median([x[5] for x in T])), "win": int(sum(win)), "pass": bool(sum(win) >= .9 * len(T) and rn[0] <= ir[0] / 2000), "end": num(np.median([x[3][-1] for x in T]), 3), "curve": np.round(T[md][3][::21], 4).tolist()}
            out[mk]["g"][gn] = {"n": len(q), "r": R}
    return out


# ══ 사라진 종목 몫(미국) ══
def frread(txt, title):
    """French 자료실 CSV에서 제목 아래 월별 표 하나만 읽는다."""
    ln = txt.splitlines(); pat = re.compile(re.sub(r"\\?\s+", r"\\s+", re.sub(r"weight\b", "weight(ed)?", title.lower())))      # 같은 표를 Weight·Weighted 두 가지로 적는다
    a = next((i for i, s in enumerate(ln) if pat.search(s.lower())), None)
    if a is None: raise ValueError("표 제목 없음 — 파일의 제목 줄: " + " | ".join(s.strip()[:60] for s in ln if "--" in s or "Returns" in s)[:600])
    h = next(i for i in range(a + 1, len(ln)) if ln[i].startswith(",")); col = [c.strip() for c in ln[h].split(",")[1:]]; D = {}
    for s in ln[h + 1:]:
        p = [c.strip() for c in s.split(",")]
        if len(p[0]) != 6 or not p[0].isdigit(): break
        D[int(p[0])] = [float(c) for c in p[1:len(col) + 1]]
    return pd.DataFrame.from_dict(D, orient="index", columns=col)


def get(name):
    """한 번 내려받아 메모리에서만 쓴다(저장·공개하지 않는다)."""
    import urllib.request
    r = urllib.request.Request(f"https://mba.tuck.dartmouth.edu/pages/faculty/ken.french/ftp/{name}_CSV.zip", headers={"User-Agent": "Mozilla/5.0 research"}); z = zipfile.ZipFile(io.BytesIO(urllib.request.urlopen(r, timeout=60).read())); return z.read(z.namelist()[0]).decode("latin-1")


def survivor(S, div, bp, ew):
    """우리 표의 미국 주식(같은 비중)과 상장폐지까지 든 CRSP 같은 크기 묶음(같은 비중)의 월 수익률 차이."""
    R, K = {}, {}
    for t, z in S.items():
        if z["m"] != "US" or z["kind"] != "주식" or len(z["day"]) < 60: continue
        day, C = z["day"], z["C"].astype(float); x, y = div.get(t, (np.zeros(0, int), np.zeros(0))); f = np.zeros(len(C)); i = np.searchsorted(day, x); k = (i > 0) & (i < len(C)); k[k] &= day[i[k]] == x[k]; np.add.at(f, i[k], y[k]); g = np.cumsum(np.log1p(np.clip(f, 0, .5))); tri = C * np.exp(g); m = day // 100; e = np.flatnonzero(np.r_[m[1:] != m[:-1], True]); v = tri[e]; mm = m[e]; cap = np.broadcast_to(z["cap"], len(C))[e]
        for a in range(1, len(e)):
            ymn = int(mm[a]); june = (ymn // 100 - (ymn % 100 < 7)) * 100 + 6; b = np.searchsorted(mm, june)
            if b >= len(mm) or mm[b] != june or june not in bp.index or not cap[b] > 0 or ymn not in ew.index or ymn < 200801: continue
            lo, hi = bp.loc[june]; c = cap[b] / 1e6; s = 0 if c <= lo else 1 if c <= hi else 2; R.setdefault((ymn, s), []).append(v[a] / v[a - 1] - 1); K.setdefault((june, s), set()).add(t)
    out = {}
    for s, nm, col in ((2, "큰", "Hi 30"), (1, "중간", "Med 40"), (0, "작은", "Lo 30")):
        u = pd.Series({k[0]: np.mean(v) for k, v in R.items() if k[1] == s and len(v) >= 10}, dtype=float).sort_index()
        if len(u) < 12: out[nm] = {"months": len(u), "diff": 0.}; continue
        c = ew[col].reindex(u.index) / 100; d = u - c; o = {"months": len(d), "ours": num(u.mean() * 12), "crsp": num(c.mean() * 12), "diff": num(d.mean() * 12), "se": num(d.std() / math.sqrt(len(d)) * 12), "n": int(np.median([len(v) for k, v in K.items() if k[1] == s])), "corr": num(np.corrcoef(u, c)[0, 1])}
        o["per"] = {p: num(d[(d.index >= a // 100) & (d.index <= b // 100)].mean() * 12) for p, (a, b) in L.PER.items()}; out[nm] = o
    return out


# ══ 거래정지 · 망한 종목 ══
def halts(E):
    out = []
    for gi, gn in enumerate(GN):
        q = E["g"] == gi; n = int(q.sum()); o = {"g": gn, "n": n, "h1": int((E["halt252"][q] >= 1).sum()), "h5": int((E["halt252"][q] >= 5).sum())}
        for k in ("지지선 종가", "지지선 3일", "매물대 종가"):
            gd, d, v, w = (E[f"{a}|{k}|60"][q].astype(float) for a in "gdrw"); s = (gd >= 0) & np.isfinite(v); lt = s & (d - gd > 1); gap = E[f"q|{k}|60"][q].astype(float); o[k] = {"sell": int(s.sum()), "late": int(lt.sum()), "never": int(((gd >= 0) & (d < 0)).sum()), "gap": num(np.nanmean(gap[s])) if s.any() else None, "gaplate": num(np.nanmean(gap[lt])) if lt.any() else None, "gapworst": num(np.nanmin(gap[s])) if s.any() else None}
        for hh in (60, 252): v = E[f"r|손절 없음|{hh}"][q].astype(float); u = int((E[f"d|손절 없음|{hh}"][q] < 0).sum()); o[f"unsold{hh}"] = u; o[f"zero{hh}"] = num((np.nansum(v) - u) / max(1, np.isfinite(v).sum() + u)); o[f"mean{hh}"] = num(np.nanmean(v))
        out.append(o)
    return out


def dead(F):
    """실제로 망한 종목을 마지막 2년 동안 20거래일마다 샀다면."""
    out = {}
    for t, (nm, day0) in A.FAIL.items():
        if t not in F: continue
        f = F[t]; n = len(f["day"]); z = {"t": t, "m": "US", "kind": "주식", "day": f["day"].astype(int), "mult": np.ones(n), "cap": np.zeros(n), "tv": f["V"] > 0, **{k: f[k] for k in "OHLC"}}; b = int(np.searchsorted(z["day"], day0)); i = np.arange(max(130, b - 504), b - 1, 20); i = i[i + 2 < n]
        if not len(i): continue
        V = f["V"]; atr, l20, *_, zn = L.levels(z, i, V); q = np.isfinite(atr) & (atr > 0); i, atr, l20, zn = i[q], atr[q], l20[q], zn[q]; e = i + 1; P, j, inb, vok = A.paths(z, e, 256, V); buy = P["o"][:, 0]; cb, cs = (np.broadcast_to(v, n).astype(float) for v in X.cost(z)); o = {"name": nm, "fail": day0, "n": len(i), "from": int(z["day"][i[0]]), "p0": num(buy[0], 2), "p1": num(z["C"][min(b + 20, n - 1)], 3), "r": {}}; last = np.minimum(e + 255, n - 1)

        def put(k, hh, a, w): got, d = a[0], a[1]; v = np.where(d >= 0, got, z["C"][last]); r = v / buy * (1 - cs[0]) / (1 + cb[0]) - 1; o["r"][f"{k}|{hh}"] = [num(r.mean()), num(r.min()), num((r <= -.5).mean(), 3)]
        A.rules(P, buy, atr, l20, zn, L.GAP["주식"], (60, 252), put, False); out[t] = o
    return out


# ══ 시험 ══
def selftest():
    bad = 0

    def ok(n, a, b, t=1e-9):
        nonlocal bad; c = np.allclose(a, b, atol=t); bad += not c; print("통과" if c else "실패", n, "" if c else (a, b))
    ok("배수: 나쁜 5%가 두 배면 절반만 산다", mult(np.r_[np.full(5, -2.), np.ones(95)], np.r_[np.full(5, -1.), np.ones(95)]), .5); ok("배수: 덜 잃는 쪽은 늘리지 않는다", mult(np.full(20, -1.), np.full(20, -2.)), 1)
    r = np.random.default_rng(5); ym = np.repeat([201701 + 100 * (i // 12) + i % 12 for i in range(60)], 30); z = [two(r.normal(0, 1, 1800) + np.repeat(r.normal(0, .4, 60), 30), r.random(1800) < .3, ym)[1] < .05 for _ in range(500)]; ok(f"거래량 시험: 차이가 없을 때 p<.05 {np.mean(z):.3f}", .02 < np.mean(z) < .09, True); h = r.random(1800) < .3; d, p = two(r.normal(0, 1, 1800) - .5 * h, h, ym); ok("거래량 시험: 진짜로 낮으면 잡는다", (abs(d + .5) < .15, p < 1e-4), (True, True))
    c, m, k = perf(np.array([1.2, .9, .6, .9, 1.2, 1.5])); ok("최대 낙폭·회복 거래일", (m, k), (-.5, 4)); ok("아직 회복 못 함", perf(np.array([1.2, .6, .7]))[2], -1); c, m, k = perf(np.cumprod(np.full(252, 1.1 ** (1 / 252)))); ok("연 수익률", c, .1); ok("파산 확률: 매일 −1%면 모두, 0%면 없음", ruin(np.full(300, -.01), 1, 20) + ruin(np.zeros(300), 1, 20), (20, 20, 0, 0))
    # 계좌 장부: 두 종목, 배당, 반 매도
    C = np.array([[100, 50], [110, 50], [120, 50], [120, 40], [120, 40]], float); V = np.zeros((5, 2)); V[2:, 0] = 2; K = {("가", 20): {"av": np.array([1.22, .8]), "ad": np.array([3, 3]), "w": np.array([.1, .05]), "mult": 1., "ok": np.ones(2, bool)}, ("나", 20): {"av": np.array([1.1, .8]), "ad": np.array([3, -9]), "w": np.array([.1, .1]), "mult": .5, "ok": np.array([True, False]), "hd": np.array([1, -9]), "hv": np.array([.55, 0.])}}
    W.clear(); W.update(nd=5, by=[np.array([0]), np.array([1]), *[np.array([], int)] * 3], K=K, C=C, V=V, tid=np.array([0, 1]), buy=np.array([100., 50.]), v0=np.zeros(2), cap=.2); _, _, _, eq, inv, nt = sim(("가", 20, 0)); ok("계좌 장부(1%/10%=10%, 둘째는 한도 20%, 배당 포함)", eq, [1, 1.01, 1.022, 1.022 + .2 * 1. * -.2, 1.022 - .04]); ok("산 횟수", nt, 2); _, _, _, eq, inv, nt = sim(("나", 20, 0)); ok("반 매도·배수·거래량 없는 신호 제외", eq, [1, 1.005, 1 + .05 * (.55 + .5 * 1.22 - 1), 1.005, 1.005]); ok("  산 횟수", nt, 1)
    t = "x\n  Value Weight Returns -- Monthly\n,Lo 30,Med 40,Hi 30\n202001,  1.0, 2.0,3.0\n\n  Equal Weight Returns -- Monthly\n,Lo 30,Med 40,Hi 30\n202001,4,5,6\n202002,7,8,9\n\nannual\n2020,1,1,1\n"; f = frread(t, "Equal Weight Returns -- Monthly"); ok("자료 읽기: 같은 비중 월별 표만", f.to_numpy(), [[4, 5, 6], [7, 8, 9]])
    day = np.array([int(x.strftime("%Y%m%d")) for x in pd.bdate_range("2018-01-01", "2020-12-31")]); S = {f"T{i}": {"m": "US", "kind": "주식", "day": day, "C": 100 * np.exp(np.cumsum(r.normal(0, .01, len(day)))), "cap": np.full(len(day), 5e9)} for i in range(40)}; S["BIG"] = {**S["T0"], "cap": np.full(len(day), 9e11)}; bp = pd.DataFrame({"lo": [1000.] * 3, "hi": [8000.] * 3}, index=[201806, 201906, 202006]); ours = {}
    for k in range(40): z = S[f"T{k}"]; mm = day // 100; e = np.flatnonzero(np.r_[mm[1:] != mm[:-1], True]); ours[k] = pd.Series(z["C"][e][1:] / z["C"][e][:-1] - 1, index=mm[e][1:])
    u = pd.DataFrame(ours).mean(axis=1); ew = pd.DataFrame({"Lo 30": u * 0, "Med 40": (u - .01) * 100, "Hi 30": u * 0}); o = survivor(S, {}, bp, ew); ok("사라진 종목 몫: 달마다 1% 차이를 넣으면 연 12%", (o["중간"]["diff"], o["중간"]["n"]), (.12, 40), 1e-4); print("실패", bad); return bad


if __name__ == "__main__":
    ap = argparse.ArgumentParser(); ap.add_argument("--selftest", action="store_true"); ap.add_argument("--sx"); ap.add_argument("--divs"); ap.add_argument("--tab", nargs="+"); ap.add_argument("--out", default="/tmp/sx"); ap.add_argument("--noacct", action="store_true"); a = ap.parse_args()
    if a.selftest: sys.exit(1 if selftest() else 0)
    t0 = time.time(); Z = pickle.load(open(a.sx, "rb")); E, B = Z["E"], Z["B"]; dv = pickle.load(open(a.divs, "rb")); S, _, _, ix = L.load(a.tab); icd = A.idxdiv(ix, dv["div"]); R = {}
    q = frread(get("Portfolios_Formed_on_ME"), "Equal Weight Returns -- Monthly"); b = {}
    for s in get("ME_Breakpoints").splitlines():
        p = [c.strip() for c in s.split(",") if c.strip()]                                 # 달, (회사 수), 5%·10%…100% 기준선 20개
        if len(p) > 20 and len(p[0]) == 6 and p[0].isdigit(): v = [float(c) for c in p[-20:]]; assert v == sorted(v); b[int(p[0])] = (v[5], v[13])
    R["bias"] = survivor(S, dv["div"], pd.DataFrame.from_dict(b, orient="index", columns=["lo", "hi"]), q); print("사라진 종목 몫", R["bias"], f"{time.time() - t0:.0f}초", flush=True)
    bias = {"미국 우량": max(0, R["bias"]["큰"]["diff"]), "미국 성장": max(0, R["bias"]["중간"]["diff"])}
    R["rows"], M = rules(E, bias); R["touch"] = touch(B); R["halts"] = halts(E); R["dead"] = dead(dv["fail"]); R["cnt"] = {"g": {A.GN[i]: int((E["g"] == i).sum()) for i in range(7)}, "names": len(E["names"]), "nozone": num(np.isnan(E["zn"]).mean()), "novol": num((~E["vok"]).mean())}; print("판정", f"{time.time() - t0:.0f}초", flush=True)
    if not a.noacct: R["acct"] = account(E, S, ix, icd, M, dv["div"])
    json.dump(R, open(os.path.join(a.out, "sx.json"), "w"), ensure_ascii=False, separators=(",", ":"), default=lambda v: v.item()); T = [o for o in R["rows"] if o["k"] in A.MAIN]; print("판정 칸", len(T), "· 통과", [(o["g"], o["H"], o["k"]) for o in T if o["pass"]], "· 기준별 통과 수", {c: sum(o["c"][c] for o in T) for c in T[0]["c"]}); print("거래량 시험", [(o["g"], o["per"]["가운데"]["diff"], o["holm"], o["pass"]) for o in R["touch"]["test"]]); print("로봇 후보", [(m, g, k) for m, v in R.get("acct", {}).items() for g, w in v["g"].items() for k, o in w["r"].items() if o["pass"]], f"{time.time() - t0:.0f}초")
