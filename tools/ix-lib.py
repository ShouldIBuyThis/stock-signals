#!/usr/bin/env python3
"""교집합 매매 로봇 연구 ③ 공용 계산 — 적중률(그날까지) · 비용 · 앞날 수익 · 사건 고르기 · 파는 방법 · 계좌(읽기 전용).

기준: docs/2026-12-28-intersection-robot-prereg.md §3~§6. 비용과 호가 단위는 앞 연구 rb-sim.py·pf-lib.py와 같은 값이다.
"""
import importlib.util
import math
import os
import sys

import numpy as np
import pandas as pd

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
_sp = importlib.util.spec_from_file_location("rbs", os.path.join(ROOT, "tools/rb-sim.py")); R = importlib.util.module_from_spec(_sp); sys.modules["rbs"] = R; _sp.loader.exec_module(R)
HOLD, HIT, NMIN, WIN = (3, 5, 7, 10, 20), (1, 3, 5, 7), (10, 15, 30), (1, 2, 3, 5)
SIG = ["grade", "rs", "ps", "tier", "cdl", "nup", "ndiff", "red", "org", "shape", "blk", "eh", "eb", "gp"]; J = {k: i for i, k in enumerate(SIG)}
SIZE = {"US": (10e9, 2e9), "KR": (5e12, 1e12)}
IXC = .0012                                         # 지수 ETF 한쪽 비용
IXN = {"US": ("QQQ", "SPY"), "KR": ("069500.KS", "069500.KS")}
CASH = {"US": 1e4, "KR": 1e7}


def jsround(x): return np.floor(x + .5)


def hits(z):
    """그날 종가까지 결과가 나온 것만으로 (화면 방식 {표본 하한: 가장 높은 칸 %}, 5일 고정 {표본 하한: %}, 5일 표본 수, 화면 방식에서 뽑힌 칸)."""
    s, c, n = z["sig"], z["C"].astype(float), len(z["C"]); cb = np.cumsum(z["bad"]); eh = s[:, J["eh"]].astype(int); g5 = (s[:, 0] == 5) & (s[:, J["blk"]] == 0); best = {k: np.full(n, -1.) for k in NMIN}; pick = {k: np.zeros(n, np.int16) for k in NMIN}; h5, n5 = {}, None
    for q in (1, 2, 3):                             # 강한매수 전체 · 다중신호 이상 · 강한다중
        for b, h in enumerate(HIT):
            i = np.where(g5 & (s[:, J["tier"]] >= q) & ((eh >> b) & 1 == 0))[0]; i = i[i + h < n]; i = i[(cb[i + h] - cb[i]) == 0]; r = c[i + h] / c[i] - 1
            a, w, l = (np.bincount(i[m] + h, minlength=n).cumsum() for m in (np.ones(len(i), bool), r > .01, r < -.01)); d = w + l
            with np.errstate(invalid="ignore", divide="ignore"): rt = np.where(d > 0, jsround(100. * w / np.where(d > 0, d, 1)), -1)
            for k in NMIN:
                v = np.where(a >= k, rt, -1); m = v > best[k]; best[k] = np.where(m, v, best[k]); pick[k] = np.where(m, q * 10 + h, pick[k])
                if q == 1 and h == 5: h5[k] = v
            if q == 1 and h == 5: n5 = a
    return best, h5, n5, pick


def cost(z):
    """하루마다 (사는 비용, 파는 비용). 한 번 계산해 종목에 붙여 둔다."""
    if "_c" not in z: z["_c"] = cost0(z)
    return z["_c"]


def cost0(z):
    kr, k, p, d = z["m"] == "KR", z["kind"], np.maximum(z["O"].astype(float) * z["mult"], 1e-9), z["day"]; n = len(p); a, b = SIZE[z["m"]]; cap = z["cap"]; big, mid = cap >= a, cap >= b
    if kr:
        tk = (np.full(n, 5.) if k != "주식" else R.ticks(p, np.full(n, z["t"].endswith(".KQ")), d)) / np.where(z["O"] > 0, p, 1000); sl = np.maximum(tk, .0005) + (0 if k != "주식" else np.where(mid, 0, .001)); com = .000186
        tax = np.zeros(n) if k != "주식" else np.select([d >= 20260101, d >= 20250101, d >= 20240101, d >= 20230101, d >= 20210101, d >= 20190603], [.002, .0015, .0018, .002, .0023, .0025], .003)
    else:
        sl = np.full(n, .0004) if k == "레버리지" else np.full(n, .0002) if k != "주식" else np.select([big, mid, cap > 0], [.0003, .0005, .0015], .0010); com = .001; tax = np.full(n, .0000206)
    return com + sl, com + sl + tax


def limit(z):
    if "_lm" not in z: z["_lm"] = np.broadcast_to(limit0(z), len(z["day"]))
    return z["_lm"]


def limit0(z): return np.where(z["day"] >= 20150615, .295, .145) * (2 if z["kind"] == "레버리지" else 1) if z["m"] == "KR" else np.full(len(z["day"]), 99.)


def forward(z):
    """신호일마다 (비용 전 수익, 비용 뒤 수익, 산 날 번호가 유효한가, 파는 날 번호) — 산 날 = 다음 거래일 시가, 파는 날 = 산 날 뒤 N거래일 종가."""
    O, C, n, tv = z["O"].astype(float), z["C"].astype(float), len(z["C"]), z["tv"]; pc = np.r_[np.nan, C[:-1]]; lm = limit(z); cb, cs = cost(z); bad = np.cumsum(z["bad"])
    with np.errstate(invalid="ignore"): buy = tv & (O > 0) & ~(O >= pc * (1 + lm)); dn = ~(C <= pc * (1 - lm)); do = ~(O <= pc * (1 - lm))
    e = np.arange(n) + 1; ok = np.zeros(n, bool); ok[:-1] = buy[1:]; g, w, x = (np.full((n, len(HOLD)), np.nan) for _ in range(3))
    for q, h in enumerate(HOLD):
        i = np.where(ok)[0]; i = i[i + 1 + h < n]; k = i + 1 + h; px = C[k].copy(); late = ~dn[k] & (k + 1 < n); px[late] = O[np.minimum(k + 1, n - 1)][late]; kk = np.where(late, k + 1, k); m = (bad[kk] - bad[i]) == 0; i, k, px, kk = i[m], k[m], px[m], kk[m]
        r = px / O[i + 1] - 1; g[i, q] = r; w[i, q] = (1 + r) * (1 - cs[kk]) / (1 + cb[i + 1]) - 1; x[i, q] = kk
    return g, w, ok, x


def ixret(ix, d0, d1):
    """지수를 d0 시가에 사서 d1 종가에 판 수익(왕복 비용 뒤). 그날 지수 장이 없으면 값 없음."""
    a, b = np.searchsorted(ix["day"], d0), np.searchsorted(ix["day"], d1); n = len(ix["day"]); ok = (a < n) & (b < n); a, b = np.minimum(a, n - 1), np.minimum(b, n - 1); ok &= (ix["day"][a] == d0) & (ix["day"][b] == d1)
    return np.where(ok, ix["C"][b] / ix["O"][a] * (1 - IXC) / (1 + IXC) - 1, np.nan)


def roll(a, w):
    """오늘 포함 최근 w거래일의 최댓값."""
    o = a.copy()
    for k in range(1, w): o[k:] = np.maximum(o[k:], a[:-k])
    return o


def newon(m, gap=5):
    """5거래일 넘게 꺼져 있다가 새로 맞은 날."""
    c = np.cumsum(m); p = np.r_[0, c[:-1]]; q = np.r_[np.zeros(gap + 1, c.dtype), c[:-gap - 1]][:len(m)]; return m & (p == q)


def yields(z):
    """최근 12개월 배당 ÷ 주가. 국장 연말 배당은 금액이 이듬해 봄에 정해져 석 달 늦춘 12개월을 쓴다."""
    if z["div"] is None: return np.full(len(z["day"]), np.nan)
    dd = pd.to_datetime(z["day"].astype(str)).values; o = np.zeros(len(dd)); lag = 90 if z["m"] == "KR" else 0
    for d, v in z["div"]:
        t = np.datetime64(d); o[(dd >= t + np.timedelta64(lag, "D")) & (dd < t + np.timedelta64(365 + lag, "D"))] += v
    return o / z["C"]


COLS = ["tid", "i", "day", "ym", "yr", "age", "K", "T", "D", "C", "calm", "lvl", "flow", "cap", "size", "top", "yld", "h5n"] + [f"tier{w}" for w in WIN] + [f"gold{w}" for w in WIN] + [f"hb{k}" for k in NMIN] + [f"h5_{k}" for k in NMIN]


class Tab:
    """종목별 배열 → 최근 5거래일 안에 강한매수가 있던 날만 모은 표. 수익 행렬의 열은 보유 3·5·7·10·20거래일."""
    def __init__(s, T, keep=None, rows_since=0):
        s.S = {t: z for t, z in T["S"].items() if keep is None or keep(z)}; s.ix = T["index"]; s.names = list(s.S); s.meta = pd.DataFrame([{k: s.S[t][k] for k in ("t", "nm", "m", "kind", "watch", "role", "sector", "earn")} for t in s.names]); s.fresh = T["fresh"]; bulb = {d: v[1] for d, v in T["qt"].items()}; s.pre = {}; acc = {}
        for t in s.names:                            # 1차: 앞날 수익과 같은 날 평균
            z = s.S[t]; g, w, ok, x = forward(z); s.pre[t] = (g, w, x); m = z["liq"] & ok; key = (z["m"], z["kind"]); a = acc.setdefault(key, {})
            if z["watch"] and z["kind"] == "주식": continue
            for q in range(len(HOLD)):
                v = m & np.isfinite(g[:, q]); a.setdefault(q, []).append((z["day"][v], np.clip(g[v, q], -.5, .5)))
        s.avg = {}
        for key, a in acc.items():
            for q, L in a.items(): d = np.concatenate([x for x, _ in L]); v = np.concatenate([y for _, y in L]); u, inv = np.unique(d, return_inverse=True); s.avg[key + (q,)] = (u, np.bincount(inv, v) / np.bincount(inv))
        s.top = s.ranks(); rec = {k: [] for k in COLS}; Y = {k: [] for k in ("net", "ix", "ix2", "mk", "same")}; code = []; s.years = {}
        for tid, t in enumerate(s.names):
            z = s.S[t]; f = s.feat(z, bulb, T["sector"]); m = f["el"] & (f["age"] <= 4); i = np.where(m)[0]; y = z["day"] // 10000; k = (z["m"], z["kind"], bool(z["watch"]), z["role"])
            for a, b in zip(*np.unique(y[z["liq"]], return_counts=True)): s.years[k + (int(a),)] = s.years.get(k + (int(a),), 0) + b / 252
            if not len(i): continue
            for c in COLS: rec[c].append(np.full(len(i), tid) if c == "tid" else i if c == "i" else f[c][i])
            for c, v in s.outcome(z, t, i).items(): Y[c].append(v)
            code += [z["code"].get(int(j), ("", "", "")) for j in i]
        s.c = {c: np.concatenate(v).astype(np.int32 if c in ("tid", "i", "day", "ym", "yr") else np.float32) for c, v in rec.items()}; s.y = {k: np.concatenate(v).astype(np.float32) for k, v in Y.items()}; s.code = np.array(code, dtype=object); s.kind, s.mk = s.meta["kind"].to_numpy()[s.c["tid"]], s.meta["m"].to_numpy()[s.c["tid"]]; s.watch = s.meta["watch"].notna().to_numpy()[s.c["tid"]]; s.role = s.meta["role"].to_numpy()[s.c["tid"]]

    def ranks(s):
        """달마다 지난달 마지막 거래일 시가총액 순위(시장별)."""
        o = {}
        for m in ("US", "KR"):
            f = {}
            for t in s.names:
                z = s.S[t]
                if z["m"] != m or z["kind"] != "주식": continue
                ym = z["day"] // 100; last = np.r_[ym[1:] != ym[:-1], True]; v = z["cap"][last]; ok = np.isfinite(v); f[t] = dict(zip(ym[last][ok].tolist(), v[ok].tolist()))
            x = pd.DataFrame(f); x = x.sort_index(); r = x.rank(axis=1, ascending=False)
            for t in r: q = r[t].shift(1).dropna(); o[t] = {int(a): float(b) for a, b in q.items() if b <= 50}
        return o

    def feat(s, z, bulb, sector):
        g = z["sig"]; n = len(g); q = lambda k: g[:, J[k]]; day = z["day"]; blk = q("blk") > 0; st = (q("grade") == 5) & ~blk; tier = np.where(st, q("tier"), 0); bu = np.array([bulb.get(int(d), 0) for d in day]) > 0
        with np.errstate(invalid="ignore"): gold = st & (((q("gp") > 0) | (z["bb"] <= 10)) if z["m"] == "KR" else ((q("gp") > 0) & (bu | (tier == 3))))
        j = np.where(st, np.arange(n), -99); last = np.maximum.accumulate(j); age = np.arange(n) - last; hb, h5, n5, pk = hits(z); s.lastpick = pk; ix = s.ix[IXN[z["m"]][0]]; k = np.searchsorted(ix["day"], day, side="right") - 1; lv = np.where(k >= 0, ix["lvl"][np.maximum(k, 0)], 0)
        tb = sector.get(z["m"], {}).get(z["sector"], {}) if z["sector"] else {}; fl = np.array([tb.get(int(d), 0) for d in day], float); bad = np.cumsum(z["bad"]); clean = bad == np.r_[np.zeros(20, bad.dtype), bad[:-20]][:n]; cap = z["cap"]; a, b = SIZE[z["m"]]; tp = s.top.get(z["t"], {}); ym = day // 100
        with np.errstate(invalid="ignore"): size = np.where(cap >= a, 3, np.where(cap >= b, 2, np.where(cap > 0, 1, 0)))
        o = {"day": day, "ym": ym, "yr": day // 10000, "age": age, "K": q("cdl") > 0, "T": q("nup") > 0, "D": (q("cdl") > 0) & (q("ndiff") > 0), "C": q("shape") == 1, "calm": (q("red") == 0) & (q("org") == 0), "lvl": lv, "flow": fl, "cap": cap, "size": size, "top": np.array([tp.get(int(d), 99) for d in ym]), "yld": yields(z), "h5n": n5, "el": z["liq"] & ~blk & clean, "st": st}
        for w in WIN: o[f"tier{w}"], o[f"gold{w}"] = roll(tier, w), roll(gold.astype(float), w)
        for k in NMIN: o[f"hb{k}"], o[f"h5_{k}"] = hb[k], h5[k]
        return o

    def outcome(s, z, t, i):
        """신호일 번호들의 수익 5종 — 비용 뒤 · 지수 초과 둘 · 같은 날 시장 평균 초과 · 같은 종목 같은 해 아무 날 초과."""
        g, w, x = s.pre[t]; day, eb = z["day"], z["sig"][:, J["eb"]].astype(int); y = day // 10000; m = z["liq"]; o = {k: np.full((len(i), len(HOLD)), np.nan) for k in ("net", "ix", "ix2", "mk", "same")}
        for q in range(len(HOLD)):
            ok = np.isfinite(g[i, q]) & ((eb[i] >> q) & 1 == 0); j = i[ok]
            if not len(j): continue
            d0, d1 = day[j + 1], day[x[j, q].astype(int)]; a, b = (ixret(s.ix[k], d0, d1) for k in IXN[z["m"]]); o["net"][ok, q] = w[j, q]; o["ix"][ok, q] = w[j, q] - a; o["ix2"][ok, q] = w[j, q] - b
            u = s.avg.get((z["m"], z["kind"], q)); 
            if u is not None: k = np.minimum(np.searchsorted(u[0], day[j]), len(u[0]) - 1); o["mk"][ok, q] = np.where(u[0][k] == day[j], g[j, q] - u[1][k], np.nan)
            v = m & np.isfinite(g[:, q]); yy = y[v]; sm = np.bincount(yy, g[v, q], 2100); ct = np.bincount(yy, minlength=2100); o["same"][ok, q] = g[j, q] - (sm / np.maximum(ct, 1))[y[j]]
        return o

    def pick(s, m):
        """조건이 맞는 줄 가운데 새로 맞은 첫날만."""
        i = np.flatnonzero(m); 
        if not len(i): return i
        t, k = s.c["tid"][i], s.c["i"][i]; return i[np.r_[True, (t[1:] != t[:-1]) | (k[1:] - k[:-1] > 5)]]


def mstat(x, ym):
    """평균과 달 단위로 묶은 t."""
    ok = np.isfinite(x); x, ym = x[ok].astype(float), ym[ok]; n = len(x)
    if n < 2: return (float(x.mean()) if n else np.nan), np.nan, n
    u, k = np.unique(ym, return_inverse=True); mu = x.mean(); e = np.bincount(k, x - mu); G = len(u); se = math.sqrt((e ** 2).sum() * G / max(G - 1, 1)) / n; return float(mu), float(mu / se) if se > 0 else np.nan, n


def pval(t, one=True):
    if t != t: return np.nan
    p = .5 * math.erfc(t / math.sqrt(2)); return p if one else 2 * min(p, 1 - p)


def pf(x): x = x[np.isfinite(x)]; a, b = x[x > 0].sum(), -x[x < 0].sum(); return float(a / b) if b > 0 else np.nan


def summ(D, i, q):
    """사건 묶음의 성적(보유 칸 q)."""
    net = D.y["net"][i, q]; ok = np.isfinite(net); i = i[ok]; net = net[ok]; ym = D.c["ym"][i]; o = {"n": int(ok.sum())}
    if not len(i): return o
    o["avg"], o["t_avg"], _ = mstat(net, ym); o["med"] = float(np.median(net)); o["win"] = float((net > 0).mean()); o["pf"] = pf(net); o["worst"] = float(net.min()); o["days"] = int(len(np.unique(D.c["day"][i]))); o["tick"] = int(len(np.unique(D.c["tid"][i])))
    for k in ("ix", "ix2", "mk", "same"): o[k], o["t_" + k], _ = mstat(D.y[k][i, q], ym)
    v = D.y["ix"][i, q]; v = v[np.isfinite(v)]; o["beat"] = float((v > 0).mean()) if len(v) else np.nan; return o


# ── 파는 방법 ─────────────────────────────────────────────────────────
def trade(z, i, h, mode="기간"):
    """신호일 i 다음 날 시가에 사서 mode대로 판 기록 [(날 번호, 값, 몫, 이유)], 비용 뒤 수익. 못 사거나 자료가 모자라면 None."""
    O, H, C = (z[k].astype(float) if z[k].dtype != np.float64 else z[k] for k in ("O", "H", "C")); n = len(C); e = i + 1; lm = limit(z); cb, cs = cost(z)
    if e + h >= n or not z["tv"][e] or not O[e] > 0 or O[e] >= C[i] * (1 + lm[e]): return None
    b, out, left = O[e], [], 1.; tps = [b * 1.03, b * 1.05, b * 1.07] if mode == "단계" else [float(z["hi60"][i])] if mode == "저항선" and z["hi60"][i] >= b * 1.02 else []; part = 1 / 3 if mode == "단계" else .5; end = None
    for k in range(e, min(n, e + max(h, 60) + 2)):
        if not z["tv"][k]: continue
        while tps and H[k] > tps[0] * 1.001: y = tps.pop(0); f = left if mode == "단계" and not tps else part; out.append((k, max(O[k], y) if k > e else y, f, "익절")); left -= f
        if left <= 1e-9: end = k; break
        if k >= e + h:
            stay = mode == "추세" and k < e + 60 and C[k] > z["ma20"][k]
            if not stay:
                if mode == "추세" and k > e + h and k < e + 60 and k + 1 < n: out.append((k + 1, O[k + 1], left, "20일선 이탈")); end = k + 1; break
                dn = C[k] <= C[k - 1] * (1 - lm[k])
                if dn and k + 1 < n: out.append((k + 1, O[k + 1], left, "하한가 뒤")); end = k + 1; break
                out.append((k, C[k], left, "기간 끝")); end = k; break
    if end is None: return None
    if z["bad"][i + 1:end + 1].any(): return None
    return out, sum(f * p * (1 - cs[k]) for k, p, f, _ in out) / (b * (1 + cb[e])) - 1


# ── 계좌 ─────────────────────────────────────────────────────────────
def account(D, i, h, mode="기간", m="US", y0=2016, y1=2026, slots=5, order="hb10"):
    """사건들을 실제 돈으로 굴린다. 시가에 사고, 판 돈은 다음 날부터 쓴다. 하루에 여럿이면 적중률 → 해시 순."""
    ix = D.ix[IXN[m][0]]; ix2 = D.ix[IXN[m][1]]; w = np.where((ix["day"] // 10000 >= y0) & (ix["day"] // 10000 <= y1))[0]; cal = ix["day"][w]; by = {}; base = cash = CASH[m]; pos, eq, inv, done = [], [], [], []; late = 0.
    for r in i:
        z = D.S[D.names[D.c["tid"][r]]]; k = int(D.c["i"][r]); 
        if k + 1 >= len(z["day"]): continue
        t = trade(z, k, h, mode)
        if t is not None: by.setdefault(int(z["day"][k + 1]), []).append((-float(D.c[order][r]), R.h01(z["t"] + str(int(z["day"][k]))), r, z, k, t))
    miss = 0
    for d in cal:
        d = int(d); cash += late; late = 0.; e0 = eq[-1] if eq else base; held = {p["z"]["t"] for p in pos}
        for _, _, r, z, k, (out, net) in sorted(by.get(d, []), key=lambda a: a[:2]):
            if len(pos) >= slots or z["t"] in held: miss += 1; continue
            e = k + 1; u = float(z["mult"][e]); px = float(z["O"][e]); cb = float(cost(z)[0][e]); q = math.floor(min(e0 / slots, cash) / (px * u * (1 + cb)) + 1e-9) * u
            if q <= 0: miss += 1; continue
            c = q * px * (1 + cb); cash -= c; pos.append({"z": z, "r": r, "q": q, "left": 1., "out": list(out), "cost": c, "got": 0., "e": e, "k": e, "cs": cost(z)[1]}); held.add(z["t"])
        v = 0.
        for p in pos:
            z = p["z"]
            while p["k"] + 1 < len(z["day"]) and z["day"][p["k"] + 1] <= d: p["k"] += 1
            while p["out"] and p["out"][0][0] <= p["k"]: k, px, f, why = p["out"].pop(0); g = p["q"] * f * px * (1 - p["cs"][k]); p["got"] += g; late += g; p["left"] -= f; p["x"] = int(z["day"][k])
            v += p["q"] * max(p["left"], 0.) * float(z["C"][p["k"]])
        done += [p for p in pos if not p["out"]]; pos = [p for p in pos if p["out"]]; e = cash + late + v; eq.append(e); inv.append(v / e if e > 0 else 0)
    eq, inv = np.array(eq), np.array(inv); r = eq / np.r_[base, eq[:-1]] - 1; c = ix["C"][w]; f = np.r_[c[0] / ix["O"][w][0] - 1, c[1:] / c[:-1] - 1]; c2 = ix2["C"][w]; f2 = np.r_[c2[0] / ix2["O"][w][0] - 1, c2[1:] / c2[:-1] - 1]; same = np.r_[0, inv[:-1]] * f; pl = np.array([p["got"] - p["cost"] for p in done]); rt = np.array([p["got"] / p["cost"] - 1 for p in done]); Y = len(cal) / 252
    mdd = lambda a: float((np.cumprod(1 + a) / np.maximum.accumulate(np.r_[1., np.cumprod(1 + a)])[1:] - 1).min()); tot = lambda a: float(np.prod(1 + a) - 1)
    return {"누적": tot(r), "연": (1 + tot(r)) ** (1 / Y) - 1, "낙폭": mdd(r), "거래": len(done), "연거래": len(done) / Y, "승률": float((rt > 0).mean()) if len(rt) else np.nan, "평균": float(rt.mean()) if len(rt) else np.nan, "손익비": pf(pl), "활용률": float(inv.mean()), "지수": tot(f), "지수2": tot(f2), "지수낙폭": mdd(f), "같은비중": tot(same), "못삼": miss, "장부": float(eq[-1] - base - pl.sum() - sum(p["got"] + p["q"] * p["left"] * float(p["z"]["C"][p["k"]]) - p["cost"] for p in pos)) if len(eq) else 0., "eq": eq, "cal": cal, "done": done, "r": r, "f": f}
