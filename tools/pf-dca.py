#!/usr/bin/env python3
"""종목 교체·복합 로봇 연구 ⑥ 실험 F(적립식)·G(복합 계좌) + 레버리지 일일 재설정 효과(읽기 전용).

기준: docs/2026-12-27-portfolio-robot-prereg.md §11~§14. 자료 = pf-collect.py(long.pkl: 배당 포함) + pf-build.py(ev.pkl) + pf-env.py(env.json) + pf-sim.py(res.pkl).
사용: python tools/pf-dca.py --data /tmp/lab-data --out /tmp/pf      시험: python tools/pf-dca.py --selftest
"""
import argparse
import importlib.util
import json
import os
import pickle
import sys

import numpy as np
import pandas as pd

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
def mod(n, f): sp = importlib.util.spec_from_file_location(n, os.path.join(ROOT, "tools", f)); m = importlib.util.module_from_spec(sp); sys.modules[n] = m; sp.loader.exec_module(m); return m
L = mod("pfl", "pf-lib.py"); R = L.R
SPAN = {"앞(2016~2021)": (2016, 2021), "뒤(2022~2026)": (2022, 2026)}
C_US, C_ETF, C_KR = .001 + .0003, .001 + .0002, .000186 + .0005          # 사는 쪽 비용(대형주·미국 ETF·KODEX200)
BUNDLE = ["SPY", "QQQ", "GLD", "IEF"]
TYPES = {"안정형": (50, 20, 10, 0, 20), "균형형": (40, 20, 25, 0, 15), "성장형": (30, 25, 35, 5, 5), "공격형": (20, 20, 45, 10, 5)}
FEED = ["현금으로 쌓기", "적립 계좌로 옮기기", "다음 스윙에 재투자"]
n8 = lambda x: int(x.strftime("%Y%m%d"))


class Panel:
    """같은 달력 위의 시가·종가·배당 행렬. 빈 날은 종가를 이어 쓰고 시가는 그날 거래가 없으면 NaN."""
    def __init__(s, src, names, cal):
        s.d = np.array([n8(x) for x in cal]); s.names = names; T, N = len(cal), len(names); s.O, s.C, s.D = np.full((T, N), np.nan), np.full((T, N), np.nan), np.zeros((T, N)); s.ix = {t: j for j, t in enumerate(names)}; di = pd.DatetimeIndex([x.tz_localize(None).normalize() for x in cal])
        for j, t in enumerate(names):
            f = src[t]["df"]; f = f[~f.index.duplicated()].copy(); f.index = [x.tz_localize(None).normalize() for x in f.index]; f = f.reindex(di); s.C[:, j] = f["Close"].ffill(); o = f["Open"].to_numpy(float); s.O[:, j] = np.where(o > 0, o, np.nan); s.D[:, j] = np.nan_to_num(f["Div"].to_numpy(float))
        with np.errstate(invalid="ignore", divide="ignore"): s.g = np.nan_to_num(s.D / s.C)
        s.first = np.r_[True, s.d[1:] // 100 != s.d[:-1] // 100]


def run(P, y, plan, contrib=1000., start=0., cost=C_US):
    """적립 계좌 하나. plan(t) → 그날 시가에 할 일 [(종목 번호, 금액)] — 현금 안에서만 산다. 배당은 배당락일 종가에 다시 투자."""
    w = np.where((P.d // 10000 >= y[0]) & (P.d // 10000 <= y[1]))[0]; q = np.zeros(len(P.names)); cash, V, r, inv, put, flow = start, start, [], [], 0., []; n = 0
    for k, t in enumerate(w):
        add = contrib if P.first[t] else 0.; cash += add; base = V + add; flow.append((k, add + (start if k == 0 else 0)))
        for j, a in plan(t, cash, bool(P.first[t])):
            a = min(a, cash)
            if a <= 1e-9 or not np.isfinite(P.O[t, j]): continue
            q[j] += a / (P.O[t, j] * (1 + cost)); cash -= a; put += a; n += 1
        q *= 1 + P.g[t]; h = float(np.nansum(np.where(q > 0, q * P.C[t], 0))); V = cash + h; r.append(V / base - 1 if base > 0 else 0.); inv.append(h / V if V > 0 else 0.)
    return {"d": P.d[w], "r": np.array(r), "inv": np.array(inv), "V": V, "in": sum(a for _, a in flow), "flow": flow, "n": n, "q": q}


def irr(a):
    """돈이 들어간 시점을 따진 연 수익률."""
    T = len(a["d"]); f = [(T - k, x) for k, x in a["flow"] if x > 0]; lo, hi = -.9, 3.
    for _ in range(80):
        m = (lo + hi) / 2; v = sum(x * (1 + m) ** (k / 252) for k, x in f); lo, hi = (m, hi) if v < a["V"] else (lo, m)
    return (lo + hi) / 2


def tab(a): return {"넣은 돈": a["in"], "마지막 자산": a["V"], "돈 기준 연": irr(a), "연": L.cagr(a["r"], a["d"]), "낙폭": L.mdd(a["r"]), "비중": float(a["inv"].mean()), "매수": a["n"]}


def versus(A, B):
    """두 기간의 월 수익 차이(A − B). 합격선: 두 기간 모두 > 0, 합쳐 p < 0.01, 최대 낙폭 악화 2%p 이내."""
    c, x, m = {}, [], []
    for k in A:
        u, v = L.monthly(A[k]["d"], np.log1p(A[k]["r"]) - np.log1p(B[k]["r"])); c[k] = R.clus(v, u); x.append(v); m.append(u)
    c["합"] = R.clus(np.concatenate(x), np.concatenate(m)); ok = all(c[k][1] > 0 for k in A) and c["합"][2] < .01 and all(L.mdd(A[k]["r"]) >= L.mdd(B[k]["r"]) - .02 for k in A); return c, "통과" if ok else "기준 미달"


# ── 우량주 ──────────────────────────────────────────────────────────────
def quality(LG, EV, cal):
    """날마다 '전날까지' 자료로 본 자격. 돌려주는 값: 패널, 시총, 자격 표, 눌림목 표."""
    BD = mod("pfb", "pf-build.py"); B = BD.B; P = {}
    for t, o in LG["stocks"].items():
        o = {**o, "name": t, "lev": 1}
        if len(o["df"]) < 300 or not o.get("sh"): continue
        p = B.prep({**o, "df": o["df"][["Open", "High", "Low", "Close", "Volume"]]})
        if np.nanmax(np.r_[p["cap"], 0]) >= 1e11: P[t] = p
    N = sorted(P); X = Panel(LG["stocks"], N, cal); T = len(cal); cap, el, dip = np.full((T, len(N)), np.nan), np.zeros((T, len(N)), bool), np.zeros((T, len(N)), bool); di = {x.strftime("%Y-%m-%d"): i for i, x in enumerate(cal)}; vm = EV["vmed"]["US"]; why = {}
    for j, t in enumerate(N):
        p, o = P[t], LG["stocks"][t]; day = p["day"]; c = p["c"]; v = p["d"]["Volume"].to_numpy(float); tv = pd.Series(c * v).rolling(60, min_periods=60).median().to_numpy(); s4, a8, nq = BD.eps_state(LG["eps"].get(t) or [], None, day)
        sd = np.array([x for x, _ in o["sh"]]); sv = np.array([x for _, x in o["sh"]], float); q = np.argsort(sd, kind="stable"); sd, sv = sd[q], sv[q]; ml = lambda d: np.prod([f for s, f in o.get("splits", []) if d < s] or [1.])
        adj = np.array([x * ml(d) for d, x in zip(sd, sv)]); at = lambda ds: np.where((k := np.searchsorted(sd, ds, side="right") - 1) >= 0, adj[np.maximum(k, 0)], np.nan); old = np.array([f"{int(d[:4]) - 3}{d[4:]}" for d in day]); gr = at(day) / at(old) - 1
        med = np.array([vm.get(d, np.nan) for d in day]); S = pd.Series(c); hi = S.rolling(60, min_periods=60).max().to_numpy(); ma = S.rolling(200, min_periods=200).mean().to_numpy(); ps = set(EV["psig"].get(t) or [])
        with np.errstate(invalid="ignore"): e = (p["cap"] >= 1e11) & (a8 == 1) & (p["vol"] <= med) & (tv >= 1e8) & (gr <= .10); f = np.array([d in ps for d in day]) | ((c <= .9 * hi) & (c > ma))
        k = np.array([di.get(d, -1) for d in day]); w = k >= 0; cap[k[w], j] = p["cap"][w]; el[k[w], j] = e[w]; dip[k[w], j] = f[w]
        why[t] = [int(np.nansum(z)) for z in (p["cap"] >= 1e11, e)]
    return X, cap, el, dip, why


def top(cap, ok, t, n=10):
    """t일 아침에 아는 값(전날 종가)으로 시총 상위 n개."""
    if t == 0: return []
    c = np.where(ok[t - 1] & np.isfinite(cap[t - 1]), cap[t - 1], -1); j = np.argsort(-c, kind="stable")[:n]; return [int(i) for i in j if c[i] > 0]


def plan_top(cap, ok, frac=1.):
    def f(t, cash, first):
        if not first: return []
        j = top(cap, ok, t); a = 1000. * frac if frac < 1 else cash; return [(i, a / len(j)) for i in j]
    return f


def plan_dip(cap, el, dip):
    last = {}
    def f(t, cash, first):
        o = []
        if first: j = top(cap, el, t); o = [(i, 700. / len(j)) for i in j]
        left = cash - sum(a for _, a in o)
        for i in top(cap, el, t):
            if t and dip[t - 1, i] and t - last.get(i, -99) >= 20 and left > 1: o.append((i, left / 2)); left /= 2; last[i] = t
        return o
    return f


# ── 지수 추가 적립 ─────────────────────────────────────────────────────
def boost(P, j, y, sig, mult, cost, unit, rnd=None):
    """매달 70%는 그대로, 30%는 대기금. sig = 신호 난 날 번호들(다음 거래일 시가 매수, 10거래일에 한 번). rnd = 같은 횟수를 아무 날에나(500번)."""
    w = np.where((P.d // 10000 >= y[0]) & (P.d // 10000 <= y[1]))[0]; S = set(sig); buy, last = [], -99
    for t in w:
        if t - 1 in S and t - last >= 10: buy.append(t); last = t
    M = 1 if rnd is None else 500; hit = np.zeros((len(w), M), bool); pos = {t: k for k, t in enumerate(w)}
    if rnd is None:
        for t in buy: hit[pos[t], 0] = True
    else:
        for m in range(M): hit[rnd.choice(len(w), len(buy), replace=False), m] = True
    q, cash, V = np.zeros(M), np.zeros(M), np.zeros(M); r, inv, ex = np.zeros((len(w), M)), np.zeros((len(w), M)), np.zeros(M)
    for k, t in enumerate(w):
        add = unit if P.first[t] else 0.; base = V + add; cash = cash + add; a = np.full(M, .7 * add); e = np.where(hit[k], np.minimum(mult * .7 * unit, cash - a), 0); a = a + e; ex += e; o = P.O[t, j] if np.isfinite(P.O[t, j]) else P.C[t, j]; q = q + a / (o * (1 + cost)); cash = cash - a; q = q * (1 + P.g[t, j]); h = q * P.C[t, j]; V = cash + h; r[k] = np.where(base > 0, V / np.maximum(base, 1e-9) - 1, 0); inv[k] = h / np.maximum(V, 1e-9)
    n = int(P.first[w].sum()); return {"d": P.d[w], "r": r[:, 0], "inv": inv[:, 0], "V": float(V[0]) if rnd is None else V, "in": unit * n, "flow": [(k, unit) for k, t in enumerate(w) if P.first[t]], "n": len(buy), "extra": float(ex[0])}


def leverage(E):
    """레버리지 ETF의 실제 수익 − 기초 ETF 수익 × 배수(가격 기준, 배당 제외)."""
    o = []
    for a, b, m in (("TQQQ", "QQQ", 3), ("UPRO", "SPY", 3), ("SOXL", "SOXX", 3), ("TNA", "IWM", 3), ("FAS", "XLF", 3), ("QLD", "QQQ", 2), ("SSO", "SPY", 2), ("122630.KS", "069500.KS", 2), ("233740.KS", "229200.KS", 2)):
        if a not in E or b not in E: continue
        f = pd.DataFrame({"a": E[a]["df"]["Close"], "b": E[b]["df"]["Close"]}).dropna(); f = f[f.index.year >= 2016]
        for h in (1, 3, 5, 20, 60):
            x, y = f["a"].pct_change(h), f["b"].pct_change(h); d = (x - m * y).dropna(); v = f["b"].pct_change().rolling(20).std().reindex(d.index); hi = v > v.median(); side = y.reindex(d.index).abs() < y.std() / 4
            o.append({"상품": a, "기초": b, "배수": m, "일": h, "차이": float(d.mean()), "변동 클 때": float(d[hi].mean()), "제자리일 때": float(d[side].mean()), "가장 나쁜 5%": float(d.quantile(.05))})
    return o


# ── G 복합 ─────────────────────────────────────────────────────────────
def mix(ws, feed, st, cal, idx, first, cash0, unit, fee):
    """자리마다 하루 수익률 흐름(st)을 곱해 굴린다. ws = (ETF, 우량주, 스윙, 레버리지, 현금) %."""
    w = np.array(ws) / 100; v = cash0 * w; v[:2] *= 1 - fee; pr = v[2]; r, same = [], []; V = cash0; inv0 = 0.
    for k in range(len(cal)):
        if first[k] and k: a = unit * w; a[:2] *= 1 - fee; v = v + a; pr += a[2]; base = V + unit
        else: base = V
        g = np.array([st["etf"][k], st["q"][k], st["s"][k], st["l"][k], 0.]); v = v * (1 + g); V = v.sum(); e = (v[0] + v[1] + v[2] * st["si"][k] + v[3] * st["li"][k]) / V; r.append(V / base - 1); same.append(((inv0 + e) / 2 if k else e) * idx[k]); inv0 = e
        if k + 1 == len(cal) or first[k + 1]:            # 달의 마지막 날: 스윙이 원금을 넘은 만큼
            x = max(0., v[2] - pr)
            if feed == FEED[0]: v[2] -= x; v[4] += x
            elif feed == FEED[1]: z = w[:2] / w[:2].sum(); v[2] -= x; v[:2] += x * z * (1 - fee)
    return np.array(r), np.array(same), V, v


def main():
    ap = argparse.ArgumentParser(); ap.add_argument("--data"); ap.add_argument("--out"); ap.add_argument("--selftest", action="store_true"); a = ap.parse_args()
    if a.selftest: return selftest()
    ld = lambda f: pickle.load(open(os.path.join(a.data, f), "rb")); LG, EV, RES = ld("long.pkl"), ld("ev.pkl"), ld("res.pkl"); env = json.load(open(os.path.join(a.data, "env.json"))); E = LG["etf"]; out = {}
    cal = [x for x in E["SPY"]["df"].index if x.year >= 2014]; th = {k: next((x for x in v if x in E), None) for k, v in env["etf"].items()}; names = sorted(set(BUNDLE) | {x for x in th.values() if x}); P = Panel(E, names, cal); one = lambda t: (lambda k, c, f: [(P.ix[t], c)] if f else [])
    both = lambda f, **k: {n: f(y, **k) for n, y in SPAN.items()}; idx = {t: both(lambda y, t=t: run(P, y, one(t), cost=C_ETF)) for t in ("SPY", "QQQ")}; F = []
    def show(name, A, ref, more=""):
        c, j = versus(A, idx[ref] if isinstance(ref, str) else ref); T = {k: tab(v) for k, v in A.items()}; F.append({"로봇": name, "표": T, "비교": c, "판정": j, "기준": ref if isinstance(ref, str) else "평소 적립"}); print(f"{name} | " + " / ".join(f"{k[:1]} 자산{z['마지막 자산']:.0f}(넣은 {z['넣은 돈']:.0f}) 돈기준연{z['돈 기준 연'] * 100:+.1f} 연{z['연'] * 100:+.1f} 낙{z['낙폭'] * 100:.0f} 비중{z['비중'] * 100:.0f}" for k, z in T.items()) + f" | 월 차이 " + " ".join(f"{k[:1]}{v[1] * 100:+.3f}%p(p{v[2]:.3f})" for k, v in c.items()) + f" → {j} {more}"); return A
    print("[F 적립식] 매달 1,000달러"); [show(f"{t} 적립", idx[t], "SPY") for t in idx]
    B4 = show("일반 ETF 묶음(SPY·QQQ·GLD·IEF)", both(lambda y: run(P, y, lambda t, c, f: [(P.ix[x], c / 4) for x in BUNDLE] if f else [], cost=C_ETF)), "SPY")
    wk = sorted(env["ai"]); num = [int(x.replace("-", "")) for x in wk]
    def ai(t, c, f):
        if not f: return []
        k = np.searchsorted(num, P.d[t]) - 1; p = [th[x] for x in (env["ai"][wk[k]] if k >= 0 else []) if th.get(x)][:3]; p = p or ["SPY"]; return [(P.ix[x], c / len(p)) for x in p]
    show("AI 종합 v2 상위 3개 테마(참고)", both(lambda y: run(P, y, ai, cost=C_ETF)), "SPY")
    X, cap, el, dip, why = quality(LG, EV, cal); every = np.isfinite(cap); print("우량주 후보", len(X.names), "· 자격이 있는 종목 수(해마다 첫날)", {int(X.d[t] // 10000): int(el[t - 1].sum()) for t in range(1, len(X.d)) if X.d[t] // 10000 != X.d[t - 1] // 10000})
    Q = show("우량주 적립(흑자·저변동·주식 수)", both(lambda y: run(X, y, plan_top(cap, el))), "SPY"); Z = show("시총만 큰 10종목 적립", both(lambda y: run(X, y, plan_top(cap, every))), "SPY"); QD = show("우량주 적립 + 눌림목 추가", both(lambda y: run(X, y, plan_dip(cap, el, dip))), "SPY")
    show("(비교) 우량주 분류 − 시총만", Q, Z); show("(비교) 눌림목 추가 − 우량주 적립", QD, Q); out["picks"] = {int(X.d[t]): [X.names[i] for i in top(cap, el, t)] for t in range(len(X.d)) if X.first[t] and X.d[t] >= 20160101 and str(X.d[t])[4:6] == "01"}; print("해마다 1월 우량주 10종목", out["picks"])
    # 지수 추가 적립
    print("[F 지수 추가 적립] 매달 70% 적립 + 30% 대기금"); e6 = L.econ_state(env); qt = EV["qt"]; dn = {int(x): i for i, x in enumerate(P.d)}; g = lambda f: [dn[d] for d, v in qt.items() if d in dn and f(d, v)]; SG = {"나스닥 강한다중": g(lambda d, v: v[1] == 1), "나스닥 강한 매수 우위": g(lambda d, v: v[0] == 2), "나스닥 강한 매수 우위 ∧ 경제·유동성 우호": g(lambda d, v: v[0] == 2 and (e6["US"](d) or 0) >= 1)}
    kc = [x for x in E["069500.KS"]["df"].index if x.year >= 2014]; PK = Panel(E, ["069500.KS"], kc); ev = EV["E"]; ti = EV["cols"].index("tier"); w = np.where((ev["t"] == "069500.KS").to_numpy() & (EV["A"][:, 0, ti] >= 2))[0]; dk = {int(x): i for i, x in enumerate(PK.d)}; ks = [dk[int(ev["d"].iat[i].replace("-", ""))] for i in w if int(ev["d"].iat[i].replace("-", "")) in dk]
    full = {"QQQ": idx["QQQ"], "KODEX200": both(lambda y: run(PK, y, lambda t, c, f: [(0, c)] if f else [], contrib=3e5, cost=C_KR))}; idx["KODEX200"] = full["KODEX200"]; show("KODEX200 적립", full["KODEX200"], "KODEX200"); BO = []
    for nm, sg, pp, j, ref, c, u in [(k, v, P, P.ix["QQQ"], "QQQ", C_ETF, 1000.) for k, v in SG.items()] + [("KODEX200 다중신호 이상", ks, PK, 0, "KODEX200", C_KR, 3e5)]:
        for mult, lab in ((.5, "1.5배"), (1., "2배"), (2., "3배")):
            A = both(lambda y: boost(pp, j, y, sg, mult, c, u)); rk = {}
            for n, y in SPAN.items(): v = boost(pp, j, y, sg, mult, c, u, rnd=np.random.default_rng(7))["V"]; rk[n] = float((v < A[n]["V"]).mean() + (v == A[n]["V"]).mean() / 2)
            cc, q = versus(A, full[ref]); ok = q == "통과" and all(x >= .95 for x in rk.values()) and sum(A[n]["n"] for n in A) >= 15; T = {k: {**tab(v), "추가 횟수": v["n"], "추가 금액": v["extra"]} for k, v in A.items()}; BO.append({"신호": nm, "배수": lab, "표": T, "비교": cc, "아무 날 500번 중": rk, "판정": "통과" if ok else "기준 미달"})
            print(f"{nm} {lab} | " + " / ".join(f"{k[:1]} 자산{z['마지막 자산']:.0f} vs 전액적립 {full[ref][k]['V']:.0f} 돈기준연{z['돈 기준 연'] * 100:+.1f}(전액 {irr(full[ref][k]) * 100:+.1f}) 낙{z['낙폭'] * 100:.0f}(전액 {L.mdd(full[ref][k]['r']) * 100:.0f}) 추가{z['추가 횟수']}회 상위{(1 - rk[k]) * 100:.0f}%" for k, z in T.items()) + f" | 월 차이 " + " ".join(f"{k[:1]}{v[1] * 100:+.3f}%p(p{v[2]:.3f})" for k, v in cc.items()) + f" → {BO[-1]['판정']}")
    LV = leverage(E); print("[레버리지 일일 재설정] 실제 − 기초×배수"); [print(f"{z['상품']}({z['기초']}×{z['배수']}) {z['일']}일 평균{z['차이'] * 100:+.2f}%p 변동클때{z['변동 클 때'] * 100:+.2f} 제자리{z['제자리일 때'] * 100:+.2f} 나쁜5%{z['가장 나쁜 5%'] * 100:+.2f}") for z in LV]
    # G 복합
    print("[G 복합 계좌]"); acc = RES["acc"]; G = []
    for mk in ("US", "KR"):
        c1 = [o for o in acc if o["kind"] == "C" and o["mk"] == mk and not o.get("lag") and o["칸"]["①"]["거래"] >= 50]; sw = max(c1, key=lambda o: np.mean(o["칸"]["①"]["초과"])); lv = max((o for o in acc if o["kind"] == "E" and o["name"].startswith("레버리지") and o["mk"] == mk), key=lambda o: np.mean(o["칸"]["①"]["초과"]) if o["칸"]["①"]["거래"] else -9); nm = f"{sw['ent']} · {sw['hold']}일{' · 단계 익절' if sw['tp'] else ''} · {'현금 조절' if sw.get('control') else '교체 ' + sw['swap'] if sw['swap'] else '유지'}"; print(mk, "①에서 고른 스윙:", nm, "· 레버리지:", lv["name"])
        for part, y in (("②", "앞(2016~2021)"), ("④", "뒤(2022~2026)")):
            d, r, inv, _ = sw["칸"][part]["daily"]; ld_, lr, li, _ = lv["칸"][part]["daily"]; d = np.array(d); al = lambda dd, x: pd.Series(x, index=dd).reindex(d).fillna(0).to_numpy()
            if mk == "US": et, qu, ix_ = B4[y], Q[y], idx["QQQ"][y]; cash0, unit, fee = 1e4, 300., C_ETF
            else: et = qu = ix_ = full["KODEX200"][y]; cash0, unit, fee = 1e7, 3e5, C_KR
            st = {"etf": al(et["d"], et["r"]), "q": al(qu["d"], qu["r"]), "s": np.array(r), "si": np.array(inv), "l": al(np.array(ld_), lr), "li": al(np.array(ld_), li)}; ir = al(ix_["d"], ix_["r"]); fi = np.r_[True, d[1:] // 100 != d[:-1] // 100]
            for ty, ws in {**TYPES, "(비교) 지수만 적립": None}.items():
                for fd in (FEED if ws else ["-"]):
                    if ws: rr, sm, V, v = mix(ws, fd, st, d, ir, fi, cash0, unit, fee)
                    else: rr, sm, V, v = mix((100, 0, 0, 0, 0), "-", {**st, "etf": ir}, d, ir, fi, cash0, unit, fee)
                    u, x = L.monthly(d, rr - sm); G.append({"시장": mk, "칸": part, "유형": ty, "수익금": fd, "자산": V, "넣은 돈": cash0 + unit * (fi.sum() - 1), "연": L.cagr(rr, d), "낙폭": L.mdd(rr), "지수낙폭": L.mdd(ir), "같은비중": L.cagr(sm, d), "초과": x.tolist(), "달": u.tolist(), "스윙": nm, "레버리지": lv["name"], "자리": v.tolist(), "곡선": np.cumprod(1 + rr)[::5].round(4).tolist(), "날": d[::5].tolist()})
        for ty in TYPES:
            for fd in FEED:
                q = [z for z in G if (z["시장"], z["유형"], z["수익금"]) == (mk, ty, fd)]; m = [R.clus(np.array(z["초과"]), np.array(z["달"])) for z in q]; p = R.clus(np.concatenate([z["초과"] for z in q]), np.concatenate([z["달"] for z in q])); ok = all(x[1] > 0 for x in m) and p[2] < .01 and all(z["낙폭"] > z["지수낙폭"] for z in q)
                for z in q: z["판정"] = "통과" if ok else "기준 미달"
                print(f"{mk} {ty} · {fd} | " + " / ".join(f"{z['칸']} 자산{z['자산']:.0f}(넣은 {z['넣은 돈']:.0f}) 연{z['연'] * 100:+.1f} 낙{z['낙폭'] * 100:.0f} 같은비중지수{z['같은비중'] * 100:+.1f}" for z in q) + f" | 월 차이 {m[0][1] * 100:+.3f}/{m[1][1] * 100:+.3f}%p 합p{p[2]:.3f} → {q[0]['판정']}")
        for z in G:
            if z["시장"] == mk and z["유형"].startswith("(비교)"): print(f"{mk} 지수만 적립 {z['칸']} 자산{z['자산']:.0f} 연{z['연'] * 100:+.1f} 낙{z['낙폭'] * 100:.0f}")
    print("\n통과:", [z["로봇"] for z in F if z["판정"] == "통과" and not z["로봇"].startswith("(비교)")], [z["신호"] + z["배수"] for z in BO if z["판정"] == "통과"], sorted({z["시장"] + z["유형"] + z["수익금"] for z in G if z.get("판정") == "통과"}))
    if a.out: os.makedirs(a.out, exist_ok=True); pickle.dump({"F": F, "boost": BO, "lev": LV, "G": G, "picks": out["picks"]}, open(os.path.join(a.out, "dca.pkl"), "wb"), protocol=4)


def selftest():
    cal = list(pd.bdate_range("2016-01-01", "2016-03-31")); f = pd.DataFrame({"Open": 10., "Close": 10., "Div": 0.}, index=cal); g = f.copy(); g["Close"] = np.linspace(10, 20, len(cal)); g["Open"] = g["Close"]; h = f.copy(); h.iloc[30, 2] = 1.; P = Panel({"A": {"df": f}, "B": {"df": g}, "C": {"df": h}}, ["A", "B", "C"], cal); bad = []
    def ok(n, c, m=""): print(("  ✅ " if c else "  ❌ ") + n, m); bad.extend([] if c else [n])
    y = (2016, 2016); one = lambda j: (lambda t, c, fi: [(j, c)] if fi else []); a = run(P, y, one(0), cost=0.); ok("가격이 그대로면 자산 = 넣은 돈", abs(a["V"] - 3000) < 1e-6 and a["in"] == 3000)
    a = run(P, y, one(1), cost=.01); e = sum(1000 / (P.O[t, 1] * 1.01) for t in np.where(P.first)[0]) * 20; ok("적립 손계산", abs(a["V"] - e) < 1e-6, f"{a['V']:.2f}"); a = run(P, y, one(2), cost=0.); n = (P.first[:31]).sum(); ok("배당 재투자", abs(a["V"] - (n * 1000 * 1.1 + (3 - n) * 1000)) < 1e-6, f"{a['V']:.1f}")
    b = boost(P, 1, y, [4, 6, 30], 1., 0., 1000.); ts = [5, 31]; q = 0.; c = 0.
    for t in range(len(cal)):
        if P.first[t]: q += 700 / P.O[t, 1]; c += 300
        if t in ts: x = min(700, c); q += x / P.O[t, 1]; c -= x
    ok("추가 적립(10일 안 두 번째 신호 무시·대기금 한도)", abs(b["V"] - (q * 20 + c)) < 1e-6 and b["n"] == 2, f"{b['V']:.2f}"); b = boost(P, 0, y, [4], 1., 0., 1000., rnd=np.random.default_rng(1)); ok("아무 날 500번(가격 그대로 → 전부 같은 자산)", np.allclose(b["V"], 3000))
    z = np.zeros(len(cal)); s = z.copy(); s[3] = .1; fi = np.r_[True, np.array([x.month for x in cal])[1:] != np.array([x.month for x in cal])[:-1]]; st = {"etf": z, "q": z, "s": s, "si": z + 1, "l": z, "li": z}
    r = {k: mix((40, 20, 30, 0, 10), k, st, cal, z, fi, 1e4, 0., 0.) for k in FEED}; ok("수익금 처리: 총자산은 같고 자리만 다르다", all(abs(v[2] - 10300) < 1e-6 for v in r.values()) and abs(r[FEED[0]][3][4] - 1300) < 1e-6 and abs(r[FEED[1]][3][0] - 4200) < 1e-6 and abs(r[FEED[2]][3][2] - 3300) < 1e-6)
    print("시험 결과:", "모두 통과" if not bad else bad); sys.exit(1 if bad else 0)


if __name__ == "__main__": main()
