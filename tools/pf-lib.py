#!/usr/bin/env python3
"""종목 교체·복합 로봇 연구 ④ 자료 읽기 · 근거 세기 · 체결 · 계좌(읽기 전용). 기준: docs/2026-12-27-portfolio-robot-prereg.md §4·§5·§8~§10.

통계 함수와 호가 단위는 앞 연구 rb-sim.py 것을 그대로 불러 쓴다. 비용 규칙도 같다.
"""
import bisect
import importlib.util
import math
import os
import sys

import numpy as np
import pandas as pd

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
_sp = importlib.util.spec_from_file_location("rbs", os.path.join(ROOT, "tools/rb-sim.py")); R = importlib.util.module_from_spec(_sp); sys.modules["rbs"] = R; _sp.loader.exec_module(R)
K, SUB, XS = 22, .001, .001                         # 표의 길이 · 지정가는 0.1% 넘게 지나야 체결 · 교체 때 사는 쪽 추가 슬리피지
HZ = (3, 5, 7, 10, 15, 20)
EV = ["① 신호 단계", "② 모양", "③ 당일 매수세(대체값)", "④ 개별주 적중률", "⑤ 업종 흐름", "⑥ 경제·유동성"]
STAGE = {0: "강한매수", 1: "다중신호", 2: "강한다중", 3: "황금"}
GROW = {"Technology", "Communication Services", "Consumer Cyclical", "Healthcare"}
CASH0 = {"KR": 1e7, "US": 1e4}
IXN = {"KR": "069500.KS", "US": "QQQ"}


def asof(tab, strict):
    """{날짜: 값} → 그날(strict면 그 전날)까지 나온 마지막 값을 돌려주는 함수."""
    d = sorted(tab); v = [tab[x] for x in d]
    def f(x):
        i = (bisect.bisect_left if strict else bisect.bisect_right)(d, x) - 1
        return v[i] if i >= 0 else None
    return f


def econ_state(env):
    """⑥ 유동성 국면(−1·0·+1) + 실물경제 방향(13주 전보다 나아진 테마가 절반 넘으면 +1, 아니면 −1). 국장은 전날까지의 미국 값."""
    n = lambda d: int(d.replace("-", "")); lq = {n(k): v for k, v in env["liq"].items()}; ec = {n(k): 1 if v[0] > .5 else -1 for k, v in env["econ"].items()}; o = {}
    for m, st in (("US", False), ("KR", True)):
        a, b = asof(lq, st), asof(ec, st); o[m] = lambda d, a=a, b=b: None if a(d) is None or b(d) is None else a(d) + b(d)
    return o


def index_tab(ix):
    """지수 시세 → 날짜(정수)·시가·종가(빈 종가는 전날 값)·국면(200일선·60일 수익)."""
    d = sorted(ix); o = np.array([ix[x][0] for x in d], float); c = pd.Series([ix[x][1] for x in d], dtype=float).ffill().to_numpy(); o = np.where(np.isfinite(o) & (o > 0), o, c)
    ma = pd.Series(c).rolling(200, min_periods=180).mean().to_numpy(); r = np.r_[np.full(60, np.nan), c[60:] / c[:-60] - 1]
    with np.errstate(invalid="ignore"): g = np.where((c > ma) & (r > 0), 1, np.where((c < ma) & (r < 0), -1, 0))
    g = np.where(np.isfinite(ma) & np.isfinite(r), g, 0); return {"d": np.array([int(x.replace("-", "")) for x in d]), "o": o, "c": c, "g": g}


class Data:
    def __init__(s, T, env, keep=None):
        E, A = T["E"], T["A"]
        if keep is not None: E, A = E[keep].reset_index(drop=True), A[keep]
        ix = {k: i for i, k in enumerate(T["cols"])}; g = lambda k: A[:, :, ix[k]]; s.T, s.E, s.A, s.n, s.g = T, E, A, len(E), g; n = s.n
        s.day, s.O, s.H, s.L, s.C, s.V = (g(k) for k in ("day", "O", "H", "L", "C", "V")); s.di = np.nan_to_num(s.day).astype(int); s.kr = (E["m"] == "KR").to_numpy(); s.mk = E["m"].to_numpy(); s.t = E["t"].to_numpy(); s.mo = s.di[:, 0] // 100; s.yr = s.di[:, 0] // 10000
        kd = E["kind"].to_numpy(); etf = kd != "주식"; s.kind = kd; pc = np.c_[np.full(n, np.nan), s.C[:, :-1]]
        lim = np.where(s.kr[:, None], np.where(s.day >= 20150615, .295, .145) * np.where(kd == "레버리지", 2, 1)[:, None], 99.)
        with np.errstate(invalid="ignore"):
            tr = (s.V > 0) & (s.O > 0); s.buy = tr & ~(s.O >= pc * (1 + lim)); s.so = tr & ~(s.O <= pc * (1 - lim)); s.sc = tr & ~(s.C <= pc * (1 - lim))
        s.last = np.where(np.isfinite(s.C), np.arange(K), 0).max(1)
        # 비용(앞 연구 §4와 같음)
        sz = E["size"].to_numpy(); s.mult = E["mult"].to_numpy(float); px = s.O[:, 1] * s.mult; small = (~etf) & ~np.isin(sz, ["대형", "중형"]); kq = E["t"].str.endswith(".KQ").to_numpy(); p0 = np.where(np.isfinite(px) & (px > 0), px, 1000)
        tk = np.where(etf & s.kr, 5., R.ticks(p0, kq, np.nan_to_num(s.day[:, 1]))) / p0; us = np.select([kd == "레버리지", etf, sz == "대형", sz == "중형", sz == "소형"], [.0004, .0002, .0003, .0005, .0015], .0010)
        s.slip = np.where(s.kr, np.maximum(tk, .0005) + np.where(small, .001, 0), us); s.com = np.where(s.kr, .000186, .001); d = s.day
        t = np.select([d >= 20260101, d >= 20250101, d >= 20240101, d >= 20230101, d >= 20210101, d >= 20190603], [.002, .0015, .0018, .002, .0023, .0025], .003); s.tax = np.where(s.kr[:, None], np.where(etf[:, None], 0, t), .0000206)
        s.cb = s.com + s.slip; s.cs = s.cb[:, None] + s.tax
        # §5 서로 다른 근거 — 신호일과 그 뒤 날마다
        gr, tier, bb = g("grade"), g("tier"), g("bb_pos"); ec = econ_state(env); s.econ = ec; bulb = {d_: v[1] for d_, v in T["qt"].items()}; s.qt = T["qt"]
        u, inv = np.unique(s.di, return_inverse=True); inv = inv.reshape(s.di.shape); e6 = {m: np.array([1 if x and (ec[m](x) or 0) >= 1 else 0 for x in u]) for m in ("US", "KR")}; s.e6v = {m: np.array([np.nan if not x or ec[m](x) is None else ec[m](x) for x in u], float)[inv] for m in ("US", "KR")}
        bu = np.array([bulb.get(x, 0) for x in u])[inv]; fl = np.zeros((n, K)); fk = np.zeros((n, K), bool)
        for (m, z), w in E.groupby(["m", "sector"]).indices.items():
            tb = T["sector"].get(m, {}).get(z, {}); v = np.array([tb.get(x, -1) for x in u], int); q = v[inv[w]]; fl[w] = q == 1; fk[w] = q >= 0
        s.flow_known = fk
        with np.errstate(invalid="ignore", divide="ignore"):
            clv = (s.C - s.L) / (s.H - s.L); form = (g("up") > 0) | (g("cdl") > 0) | (bb <= 10); s.gold = (gr == 5) & np.where(s.kr[:, None], (g("gp") > 0) | (bb <= 10), (g("gp") > 0) & ((bu > 0) | (tier == 3)))
            press = (g("vol_ratio") >= 1.2) & (clv >= .6)
        s.nh, s.hr = E["nh"].to_numpy(float), np.nan_to_num(E["hr"].to_numpy(float)); hit = (s.nh >= 15) & (s.hr >= .6)
        raw = np.where(s.gold, 3, np.where(tier == 3, 2, np.where(tier == 2, 1, 0))); s.stage, s.tier = np.zeros((n, K), int), np.zeros((n, K), int); cs, ct, age = np.zeros(n, int), np.zeros(n, int), np.full(n, 99)
        for k in range(K):                          # 마지막 강한매수 뒤 3거래일까지는 그때 단계(사이트 교차 규칙), 그 뒤는 0
            on = gr[:, k] == 5; age = np.where(on, 0, age + 1); cs = np.where(on, raw[:, k], np.where(age <= 3, cs, 0)); ct = np.where(on, np.nan_to_num(tier[:, k]).astype(int), np.where(age <= 3, ct, 0)); s.stage[:, k], s.tier[:, k] = cs, ct
        s.ev = np.stack([s.tier >= 2, form, press, np.repeat(hit[:, None], K, 1), fl > 0, np.where(s.kr[:, None], e6["KR"][inv], e6["US"][inv]) > 0]); s.groups = [[i] for i in range(6)]
        s.red, s.org, s.er = g("red") > 0, g("org") > 0, np.nan_to_num(g("er")[:, 0]).astype(int); s.score = np.where(E["path"] == "반등", g("rs")[:, 0], g("ps")[:, 0]); s.path = E["path"].to_numpy(); s.count()
        # 표본
        seen = E["seen"].to_numpy(bool); a, b = (s.yr >= 2016) & (s.yr <= 2021), s.yr >= 2022; s.fresh = bool(T.get("fresh"))
        s.part = {"F1": b & ~E["cand"].to_numpy(bool), "F2": s.yr <= 2015} if s.fresh else {"①": seen & a, "②": ~seen & a, "③": seen & b, "④": ~seen & b}
        s.span = {"F1": (2022, 2026), "F2": (2007, 2015), "①": (2016, 2021), "②": (2016, 2021), "③": (2022, 2026), "④": (2022, 2026)}
        s.ix = {m: index_tab(T["index"][IXN[m]]) for m in ("KR", "US")}; s.rg = np.zeros(n, int)
        for m in ("KR", "US"):
            q = dict(zip(s.ix[m]["d"].tolist(), s.ix[m]["g"].tolist())); w = s.mk == m; s.rg[w] = [q.get(x, 0) for x in s.di[w, 0]]
        s.rows, s.hash = {}, np.array([R.h01(a + str(b)) for a, b in zip(s.t, s.di[:, 0])]) if n else np.zeros(0)

    def count(s): s.x = sum(np.any(s.ev[g], axis=0).astype(int) for g in s.groups)      # 교차 개수 = 켜진 근거 수(합친 짝은 하나)

    def phi(s, w):
        """근거끼리 함께 켜지는 정도. 0.5 이상이면 하나로 합친다(수익률을 보기 전에 정한다)."""
        A = np.stack([e[w, 0].astype(float) for e in s.ev]); C = np.corrcoef(A); g = [[i] for i in range(6)]
        for i in range(6):
            for j in range(i + 1, 6):
                if C[i, j] >= .5:
                    a = next(x for x in g if i in x); b = next(x for x in g if j in x)
                    if a is not b: a += b; g.remove(b)
        return C, g

    def safe(s, h):
        q = next((i for i, z in enumerate(HZ) if z >= h), 5); return ((s.er >> q) & 1 == 0) & ~s.red[:, 0] & ~s.org[:, 0]

    def row(s, i):
        """계좌 모의용: 사건 하나의 값들을 파이썬 목록으로(한 번만 꺼내 둔다)."""
        r = s.rows.get(i)
        if r is None:
            f = lambda a: a[i].tolist(); w = s.last[i]
            r = s.rows[i] = {"d": f(s.di), "O": f(s.O), "H": f(s.H), "L": f(s.L), "C": f(s.C), "V": f(s.V), "buy": bool(s.buy[i, 1]), "so": f(s.so), "sc": f(s.sc), "cs": f(s.cs), "cb": float(s.cb[i]), "slip": float(s.slip[i]), "st": f(s.stage), "x": f(s.x), "t": s.t[i], "z": s.E["sector"].iat[i] if isinstance(s.E["sector"].iat[i], str) else None, "last": int(w), "mult": float(s.mult[i])}
        return r


# ── 사건 단위 체결(실험 A·B) ───────────────────────────────────────────
def half_flag(s, mode, v=None):
    g = s.g
    with np.errstate(invalid="ignore"):
        if mode == "볼밴": return g("bb_pos") >= (v or 100)
        if mode == "과열": return (g("rsi") >= (v or 70)) | s.org
        if mode == "거래량×캔들": return (g("vol_ratio") >= (v or 1.5)) & np.isin(g("shape"), [2, 3])
    return None


def trade(s, hold, mode=None, v=None, sl=None, cost=True):
    """모든 사건을 한꺼번에 하루씩 진행 → 배정한 돈 전체 기준 순수익률(못 산 것·자료가 끝까지 없는 것은 NaN)."""
    n = s.n; ok = s.buy[:, 1] & (s.last >= hold); z = 1. if cost else 0.; p1 = s.O[:, 1]; fr = np.where(ok, 1., 0.); got = np.zeros(n); pend, ph, done = np.zeros(n, bool), np.zeros(n, bool), np.zeros(n, bool)
    tps = [x + (v or 0) for x in (.03, .05, .07)] if mode == "단계" else []; hit = np.zeros((len(tps), n), bool); hf = half_flag(s, mode, v); day = np.zeros(n, int)
    def sell(m, q, px, k, extra=0.):
        nonlocal got, fr
        q = np.minimum(q, fr); got = got + np.where(m, q * px * (1 - (s.cs[:, k] + extra * s.slip) * z), 0); fr = np.where(m, fr - q, fr); day[m & (fr <= 1e-12)] = k
    with np.errstate(invalid="ignore"):
        for k in range(1, K):
            O, H, L, C = s.O[:, k], s.H[:, k], s.L[:, k], s.C[:, k]; live = ok & (fr > 1e-12)
            if not live.any(): break
            if k > 1:
                m = live & pend & s.so[:, k]; sell(m, fr, np.nan_to_num(O), k); m2 = live & ~pend & ph & s.so[:, k]; sell(m2, .5, np.nan_to_num(O), k); done |= m2; ph &= ~m2; live = ok & (fr > 1e-12)
            tr = live & ~pend & (s.V[:, k] > 0)
            if sl is not None:
                st = p1 * (1 - sl); m = tr & (L <= st); g = m & s.so[:, k] if k > 1 else m; sell(g, fr, np.nan_to_num(np.minimum(O, st)), k, 1.); pend |= m & ~g; tr &= ~m
            for j, q in enumerate(tps):
                y = p1 * (1 + q); m = tr & ~hit[j] & (H > y * (1 + SUB)) & (fr > 1e-12); sell(m, np.where(m, 1 / 3 if j < 2 else 1., 0), np.nan_to_num(np.maximum(O, y) if k > 1 else y), k); hit[j] |= m
            live = ok & (fr > 1e-12)
            if k >= hold: m = live & s.sc[:, k] & ~pend; sell(m, fr, np.nan_to_num(C), k); pend |= ok & (fr > 1e-12)
            elif hf is not None: ph |= live & hf[:, k] & ~done
            m = ok & (fr > 1e-12) & (s.last == k); sell(m, fr, np.nan_to_num(C), k)
    s.exit_day = day; return np.where(ok, got / (p1 * (1 + s.cb * z)) - 1, np.nan)


# ── 비중(실험 D) ───────────────────────────────────────────────────────
def weights(s, how):
    x, st, tr = s.x[:, 0], s.stage[:, 0], s.tier[:, 0]; vm = s.E["vmed"].to_numpy(float) / s.E["sd60"].to_numpy(float); vm = np.where(np.isfinite(vm), vm, 1.)
    sig = np.select([s.gold[:, 0], tr == 3, tr == 2], [.25, .20, .15], .10); mix = np.minimum(.25, .10 + .04 * np.maximum(0, x - 2) + np.where((s.nh >= 15) & (s.hr >= .7), .05, 0)); vol = np.clip(.20 * vm, .05, .25)
    return {"고정": np.full(s.n, .20), "신호별": sig, "종합": mix, "변동성": vol, "종합×변동성": np.clip(mix * vm, .05, .25), "10%": np.full(s.n, .10)}[how]


# ── 계좌 ───────────────────────────────────────────────────────────────
def order_key(s, i, jit=None): return (-s.stage[i, 0], -s.x[i, 0], -s.hr[i] if s.nh[i] >= 15 else 0, -s.score[i], s.hash[i] if jit is None else jit[i])


def account(s, sel, mk, part, hold=7, tp=False, swap=None, how="고정", maxpos=5, sl=None, dip=None, control=False, lag=0, jit=None, cash0=None, log=False, rng=None, zcap=2):
    """실제 돈으로 한 계좌를 굴린다. 하루 = 시가(파는 주문 → 사는 주문) → 장중(손절 → 지정가) → 종가(기간 끝) → 내일 주문 결정."""
    y0, y1 = s.span[part]; X = s.ix[mk]; w = np.where((X["d"] // 10000 >= y0) & (X["d"] // 10000 <= y1))[0]; D, IO, IC, G = X["d"][w].tolist(), X["o"][w], X["c"][w], X["g"][w].tolist(); base = cash0 or CASH0[mk]; cash, late = base, 0.
    I = np.where(sel & s.part[part] & (s.mk == mk))[0]; W = weights(s, how); by = {}
    for i in I: by.setdefault(int(s.di[i, 0]), []).append(int(i))
    for d in by: by[d].sort(key=lambda i: order_key(s, i, jit))
    pos, buyq, eq, inv, fast, trades, swaps = [], [], [], [], [], [], []; miss = {"자리": 0, "보유 중": 0, "한 주 미만·현금 부족": 0, "못 삼": 0, "업종 한도": 0, "현금 조절": 0}; fee, E0 = 0., base; ecf = s.econ[mk]
    def sell(p, q, px, k, why, extra=0., to=None):
        nonlocal cash, late, fee
        r = p["r"]; q = min(q, p["q"]); c = r["cs"][k] + extra * r["slip"]; v = q * px * (1 - c); fee += q * px * c; p["q"] -= q; p["got"] += v
        if to is None: late += v
        else: to["money"] += v
        p["out"].append((r["d"][k], px, q, why))
        if p["q"] <= 1e-9 and not p["done"]: p["done"] = True; cash += p["dip"]; p["dip"] = 0.
    def enter(o, d, eqo):
        nonlocal cash, fee
        i = o["i"]; r = s.row(i)
        if not r["buy"] or r["d"][1] != d: miss["못 삼"] += 1; cash += o["money"]; return
        cb = r["cb"] + (XS if o["old"] is not None else 0); want = min(W[i] * eqo * o["unit"], .25 * eqo)
        if control: want = min(want, max(0., o["cap"] * eqo - sum(p["q"] * p.get("mark", p["p1"]) for p in pos)))
        have = cash + o["money"]; amt = min(want, have); u = r["mult"]; px = r["O"][1]; a1 = amt * (.5 if dip else 1.); q = math.floor(a1 / (px * u * (1 + cb)) + 1e-9) * u; cash = have
        if q <= 0: miss["한 주 미만·현금 부족"] += 1; return
        c = q * px * (1 + cb); cash -= c; fee += q * px * cb; rest = min(cash, amt - c) if dip else 0.; cash -= rest
        pos.append({"i": i, "r": r, "k": 1, "q": q, "q0": q, "cost": c, "got": 0., "p1": px, "dip": rest, "tp": 0, "pend": None, "out": [], "done": False, "new": True, "half": False, "unit": o["unit"], "cb": cb, "sw": o["old"]})
        if o["old"] is not None: swaps[o["old"]]["new"] = i
    for n_, d in enumerate(D):
        # 시가: 어제 정한 매도 → 매수
        for p in pos:
            r = p["r"]
            while p["k"] <= r["last"] and r["d"][p["k"]] < d: p["k"] += 1          # 지수 달력에 없는 날은 건너뛴다
            p["on"] = p["k"] <= r["last"] and r["d"][p["k"]] == d
            if p["on"] and p["pend"] and r["so"][p["k"]]:
                kind, to = p["pend"]; p["pend"] = None; sell(p, math.floor(p["q"] / 2 / r["mult"] + 1e-9) * r["mult"] if kind == "절반" else p["q"], r["O"][p["k"]], p["k"], "교체" if to else "지연", 0., to if to and not lag else None)
                if to: swaps[to["old"]]["px"] = r["O"][p["k"]]; swaps[to["old"]]["k"] = p["k"]; to["ready"] = True
        eqo = eq[-1] if eq else base; nq = []
        for o in buyq:
            if o["old"] is not None and not o.get("ready"):      # 기존 종목을 못 팔았으면 교체 취소 — 원래 계획대로 계속 든다
                swaps[o["old"]]["void"] = True
                for p in pos:
                    if p["pend"] and p["pend"][1] is o: p["pend"] = None; p["half"] = False; p["unit"] = o["back"]
                continue
            if o["old"] is not None and lag and not o.get("wait"): o["wait"] = True; nq.append(o); continue
            enter(o, d, eqo) if not lag or o["old"] is None else enter_late(s, o, d, eqo, enter)
        buyq = nq; fast.append((cash, sum(p["q"] * (p["r"]["O"][p["k"]] if p.get("on", True) and p["r"]["O"][p["k"]] == p["r"]["O"][p["k"]] else p["mark"]) for p in pos if p["q"] > 0)))
        # 장중 · 종가
        for p in pos:
            r, k = p["r"], p["k"]
            if p["new"]: p["on"] = True
            if p["done"] or not p["on"]: continue
            O, H, L, C = r["O"][k], r["H"][k], r["L"][k], r["C"][k]
            if r["V"][k] > 0 and not (p["pend"] and p["pend"][1] is None):
                if sl and L <= p["p1"] * (1 - sl):
                    if k == 1 or r["so"][k]: sell(p, p["q"], min(O, p["p1"] * (1 - sl)), k, "손절", 1.)
                    else: p["pend"] = ("전부", None)
                if dip and p["dip"] > 0 and not p["done"] and k <= 3 and L < p["p1"] * (1 - dip) * (1 - SUB):
                    px = min(O, p["p1"] * (1 - dip)) if k > 1 else p["p1"] * (1 - dip); q = math.floor(p["dip"] / (px * r["mult"] * (1 + r["cb"])) + 1e-9) * r["mult"]; c = q * px * (1 + r["cb"]); fee += q * px * r["cb"]; p["q"] += q; p["q0"] += q; p["cost"] += c; cash += p["dip"] - c; p["dip"] = 0.
                while tp and p["tp"] < 3 and not p["done"]:
                    y = p["p1"] * (1 + (.03, .05, .07)[p["tp"]])
                    if not H > y * (1 + SUB): break
                    p["tp"] += 1; q = p["q"] if p["tp"] == 3 else math.floor(p["q0"] / 3 / r["mult"] + 1e-9) * r["mult"]
                    if q > 0: sell(p, q, max(O, y) if k > 1 else y, k, "단계 익절")
            if dip and p["dip"] > 0 and k >= 3: cash += p["dip"]; p["dip"] = 0.
            if not p["done"] and k >= hold and not p["pend"]:
                if r["sc"][k]: sell(p, p["q"], C, k, "기간 끝")
                else: p["pend"] = ("전부", None)
            if not p["done"] and k == r["last"]: sell(p, p["q"], C, k, "자료 끝")
            p["mark"] = C; p["new"] = False; p["k"] += 0 if p["done"] else 1
        for p in pos:
            if p["done"]: trades.append(p)
        pos = [p for p in pos if not p["done"]]; v = sum(p["q"] * p["mark"] + p["dip"] for p in pos); e = cash + late + v + sum(o["money"] for o in buyq); eq.append(e); inv.append(sum(p["q"] * p["mark"] for p in pos) / e); avail = cash + late; cash, late = avail, 0.
        # 내일 주문
        L_ = by.get(d)
        if not L_ or n_ + 1 >= len(D): continue
        held = {p["r"]["t"] for p in pos} | {s.t[o["i"]] for o in buyq}; stay = [p for p in pos if not p["pend"]]; free = maxpos - sum(p["unit"] for p in stay) - sum(o["unit"] for o in buyq); zs = {}
        for p in stay: zs[p["r"]["z"]] = zs.get(p["r"]["z"], 0) + 1
        g = G[n_]; cap = 1.
        if control: ec = ecf(d); cap = {1: 1., 0: .7, -1: .4}[g] * (.7 if ec is None or ec <= 0 else 1.)
        for i in L_:
            r = s.row(i); z = r["z"]
            if r["t"] in held: miss["보유 중"] += 1; continue
            if control and (not s.ev[4][i, 0] or sum(p["q"] * p["mark"] for p in pos) + sum(W[o["i"]] * e for o in buyq) >= cap * e - 1e-9): miss["현금 조절"] += 1; continue
            if free >= 1 - 1e-9:
                if z is not None and zs.get(z, 0) >= zcap: miss["업종 한도"] += 1; continue
                buyq.append({"i": i, "money": 0., "old": None, "unit": 1., "cap": cap}); free -= 1; held.add(r["t"]); zs[z] = zs.get(z, 0) + 1; continue
            if not swap: miss["자리"] += 1; continue
            me = (r["st"][0], r["x"][0]); best = None
            for p in stay:
                if p["pend"] or p["half"] or p["k"] > hold or (z is not None and zs.get(z, 0) - (p["r"]["z"] == z and swap != "절반") >= zcap): continue
                now = (p["r"]["st"][p["k"] - 1], p["r"]["x"][p["k"] - 1]); u = p["mark"] / p["p1"] - 1
                if swap == "무작위": ok = rng.random() < .3
                elif swap == "개선폭": ok = (me[0] > now[0] and me[1] >= now[1]) or me[1] >= now[1] + 2
                else: ok = me > now and (swap == "손실 포함" or u > 0)
                if swap == "절반" and p["q"] / p["r"]["mult"] < 2: ok = False
                if ok and (best is None or now < best[0]): best = (now, p, u)
            if best is None: miss["자리"] += 1; continue
            _, p, u = best; o = {"i": i, "money": 0., "old": len(swaps), "unit": p["unit"] / 2 if swap == "절반" else p["unit"], "back": p["unit"], "cap": cap}; swaps.append({"d": d, "old": p["i"], "new": None, "u": u, "now": best[0], "me": me}); p["pend"] = ("절반" if swap == "절반" else "전부", o); buyq.append(o); held.add(r["t"])
            if swap == "절반": p["half"] = True; p["unit"] /= 2
            else: zs[p["r"]["z"]] = zs.get(p["r"]["z"], 1) - 1
            zs[z] = zs.get(z, 0) + 1
    ie = np.r_[0., inv]; f = np.array([b / (a + b) if a + b > 0 else 0. for a, b in fast]); pc = np.r_[IC[0], IC[:-1]]; on = IO / pc - 1; on[0] = 0; ir = IC / pc - 1; ir[0] = IC[0] / IO[0] - 1; same = (1 + ie[:-1] * on) * (1 + f * (IC / IO - 1)) - 1; eq = np.array(eq); rr = eq / np.r_[base, eq[:-1]] - 1
    o = {"d": np.array(D), "r": rr, "same": same, "ix": ir, "inv": np.array(inv), "eq": eq, "trades": trades, "open": pos, "swaps": swaps, "miss": miss, "fee": fee, "base": base, "mk": mk, "hold": hold}
    return o


def enter_late(s, o, d, eqo, enter):
    """하루 늦게 사는 비교용: 신호 다음다음 거래일 시가에 산다(표의 둘째 날 값을 진입일로)."""
    i = o["i"]; r = s.row(i); q = s.rows.get((i, "late"))
    if q is None: q = s.rows[(i, "late")] = {**r, **{k: [r[k][0]] + r[k][2:] + [float("nan") if k not in ("d", "so", "sc", "st", "x") else 0] for k in ("d", "O", "H", "L", "C", "V", "so", "sc", "cs", "st", "x")}, "last": r["last"] - 1, "buy": bool(s.buy[i, 2])}
    s.rows[i] = q
    try: enter(o, d, eqo)
    finally: s.rows[i] = r


def mdd(r): v = np.cumprod(1 + r); return float((v / np.maximum.accumulate(np.r_[1., v])[1:] - 1).min()) if len(r) else 0.


def cagr(r, d): y = max(len(r) / 252, .5); return float(np.prod(1 + r) ** (1 / y) - 1)


def summ(a):
    """계좌 성적표."""
    r, x = a["r"], a["ix"]; p = np.array([(t["got"] - t["cost"]) / t["cost"] for t in a["trades"]]); money = np.array([t["got"] - t["cost"] for t in a["trades"]]); k = r.std() / x.std() if x.std() > 0 else 0
    return {"누적": float(np.prod(1 + r) - 1), "연": cagr(r, a["d"]), "낙폭": mdd(r), "거래": len(p), "승률": float((p > 0).mean()) if len(p) else np.nan, "손익비": R.pf(money) if len(p) else np.nan, "비중": float(a["inv"].mean()), "지수": cagr(x, a["d"]), "지수낙폭": mdd(x),
            "같은비중": cagr(a["same"], a["d"]), "같은위험": cagr(k * x, a["d"]), "교체": sum(1 for z in a["swaps"] if z["new"] is not None), "비용": a["fee"] / a["base"], "놓침": a["miss"]}


def monthly(d, x): m = d // 100; u, i = np.unique(m, return_inverse=True); return u, np.bincount(i, x)


def swap_gain(s, a):
    """교체 1회의 실질 이득 = 새 종목 수익(사고파는 비용 포함) − 기존 종목을 원래 끝나는 날까지 들었을 때의 수익. 같은 날짜 구간으로 잰다."""
    out = []
    for z in a["swaps"]:
        if z["new"] is None or "px" not in z: continue
        o, n = s.row(z["old"]), s.row(z["new"]); k = min(a["hold"], o["last"]); end = o["d"][k]; j = max((q for q in range(1, n["last"] + 1) if n["d"][q] <= end), default=0)
        if not j or z["k"] > k: continue
        rn = n["C"][j] * (1 - n["cs"][j]) / (n["O"][1] * (1 + n["cb"] + XS)) - 1; ro = o["C"][k] / z["px"] - 1; out.append((z["d"] // 100, rn - ro, rn, ro))
    return np.array(out, float).reshape(-1, 4)
