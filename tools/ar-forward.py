#!/usr/bin/env python3
"""모의매매 로봇 전진 기록(연구 자료 · 원장 아님) — 고정한 규칙(tools/ar-forward-rules.json)대로 로봇 5개의 계좌를 하루씩 이어 간다.

지난 날의 줄은 고치지 않는다(덧붙이기만). 등급·지표는 index.html evaluate()와 main.analyze()를 앞 연구 도구(pf-build.py)로 그대로 부른다.
사용(야후가 되는 CI에서):
  python tools/ar-forward.py --collect /tmp/fwd            가격·실적일 받기
  python tools/ar-forward.py --run /tmp/fwd --book backtest/robot-forward.json
  python tools/ar-forward.py --replay --rot DIR --stk DIR   연구 계좌와 대조
  python tools/ar-forward.py --selftest
"""
import argparse
import datetime as dt
import importlib.util
import json
import os
import pickle
import sys
import time
from concurrent.futures import ThreadPoolExecutor
from zoneinfo import ZoneInfo

import numpy as np
import pandas as pd

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, ROOT)


def mod(n, f): sp = importlib.util.spec_from_file_location(n, os.path.join(ROOT, "tools", f)); m = importlib.util.module_from_spec(sp); sys.modules[n] = m; sp.loader.exec_module(m); return m


L = mod("arl", "ar-lib.py")
START, SEED, SEC, FUND = 20261228, 10000., L.SEC, L.C_ETF
COST = {"ETF": .0012, "주식": .0013, "레버리지": .0014}
NAME = {1: "TQQQ 단타", 2: "BULZ 단타", 3: "AI 테마 ETF", 4: "황금신호 스윙", 5: "국면 통합"}
CASH = {2}                                          # 신호가 없을 때 현금(나머지는 QQQ)
LEV = ("TQQQ", "BULZ", "QLD")
# 묶음: (비중, 한도, 보유 N거래일 = 산 날 빼고, 익절, 비용)
KIND = {"tq": (.25, 1, 3, .03, "레버리지"), "bu": (1., 1, 2, .05, "레버리지"), "ai": (1 / 3, 3, None, None, "ETF"), "gold": (.2, 5, 20, None, "주식"),
        "strong": (.2, 5, 20, None, "주식"), "bull": (1 / 3, 3, 60, None, "ETF"), "care": (.2, 5, 10, None, "ETF"), "qld": (.5, 1, 20, None, "레버리지")}
SLOT = {"strong": "s", "care": "s"}                 # 개별주와 주의장 ETF는 다섯 자리를 같이 쓴다
iso = lambda i: f"{i // 10000}-{i // 100 % 100:02d}-{i % 100:02d}"
num = lambda s: int(str(s)[:10].replace("-", ""))


# ── 계좌 엔진: 하루 한 번 ─────────────────────────────────
def new(no): return {"V": SEED, "back": 0., "held": [], "eq": SEED}
def fresh(no): return {**new(no), **({} if no in CASH else {"V": 0., "back": SEED})}        # 전진 기록의 출발: 첫날 시가에 QQQ를 산다(비교 지수와 같은 출발선)


def step(s, day, base, px, orders, cost=None):
    """s = 어제까지의 계좌, base = 노는 돈의 (밤, 낮) 수익, px(종목) = 오늘의 {on, o, h, l, c, raw} — o·h·l·c는 전날 종가를 1로 본 값. orders = 어제 종가에 정한 주문.
    → (오늘 산 것, 오늘 판 것, 못 산 것). 순서와 비용은 ar-lib.overlay()와 같다."""
    bought, sold, miss = [], [], []; tot = s["V"] + sum(h["v"] for h in s["held"]); f = s["V"] * (1 + base[0]) + s["back"] * (1 - FUND); tot = f + sum(h["v"] for h in s["held"]); s["V"], s["back"] = f, 0.
    out = {o["k"] for o in orders if o["side"] == "sell"}

    def close(h, val, why, at, later):
        g = val * (1 - h["c"] - SEC); s["V" if not later else "back"] += g * (1 if later else 1 - FUND); h["done"] = True
        sold.append({"k": h["k"], "g": h["g"], "d": h["d"], "x": day, "r": round(g / h["a"] - 1, 6), "why": why, "p": h["p"], "xp": at})
    for h in s["held"]:                             # 시가에 파는 주문(추세 이탈·60일 끝)
        if h["k"] in out: q = px(h["k"]); close(h, h["v"] * q["o"], next(o["why"] for o in orders if o["k"] == h["k"] and o["side"] == "sell"), q["raw"][0], False)
    s["held"] = [h for h in s["held"] if not h.get("done")]
    for o in [o for o in orders if o["side"] == "buy"]:
        w, n, _, _, ck = KIND[o["g"]]; sl = SLOT.get(o["g"], o["g"]); q = px(o["k"]); c = COST[ck] if cost is None else cost(o)
        if any(h["k"] == o["k"] for h in s["held"]): miss.append([o["k"], "이미 보유"]); continue
        if sum(SLOT.get(h["g"], h["g"]) == sl for h in s["held"]) >= n: miss.append([o["k"], "자리 없음"]); continue
        if not q["ok"]: miss.append([o["k"], "거래 없음"]); continue
        a = min(tot * w, s["V"] * (1 - FUND))
        if a < tot * .01: miss.append([o["k"], "남은 돈 없음"]); continue
        s["V"] -= a / (1 - FUND); s["held"].append({"k": o["k"], "g": o["g"], "d": day, "p": q["raw"][0], "a": a, "v": a / (1 + c), "m": None, "n": 0, "c": c}); bought.append({"k": o["k"], "g": o["g"], "a": round(a, 2), "p": q["raw"][0]})
    s["V"] *= 1 + base[1]
    for h in s["held"]:
        q = px(h["k"]); _, _, N, tp, _ = KIND[h["g"]]; h["n"] += 1; first = h["m"] is None; b = 1 / q["o"] if first else h["m"]; val = lambda x: h["v"] * (x / q["o"] if first else x)      # b = 전날 종가 ÷ 산 값
        if tp and q["h"] * b > (1 + tp) * (1 + L.SUB): t = (1 + tp) if first else max(q["o"] * b, 1 + tp); close(h, val(t / b), "익절", round(q["raw"][0] * t / (q["o"] * b), 4), True); continue
        h["v"], h["m"] = val(q["c"]), b * q["c"]
        if N and h["g"] != "bull" and h["n"] >= N + 1: close(h, h["v"], "기한", q["raw"][1], True)
    s["held"] = [h for h in s["held"] if not h.get("done")]; s["eq"] = s["V"] + s["back"] + sum(h["v"] for h in s["held"]); assert s["V"] > -1e-6 * s["eq"], "현금이 음수"; return bought, sold, miss


def want(no, s, sig):
    """오늘 종가 신호 → 다음 거래일 시가 주문. sig = {g(이틀 연속 확인한 국면, 아니면 0), g1(오늘 국면), tq, bu, gold[], strong[], care[], vxn, week, ai[](추세 확인), bull[](눌림 확인), under[](50일선 아래)}"""
    o = []; have = {h["k"] for h in s["held"]}; buy = lambda g, L_: [o.append({"side": "buy", "k": k, "g": g}) for k in L_ if k not in have]
    if no == 1 and sig["tq"]: buy("tq", ["TQQQ"])
    if no == 2 and sig["bu"]: buy("bu", ["BULZ"])
    if no == 3 and sig["week"]:
        o += [{"side": "sell", "k": h["k"], "g": "ai", "why": "50일선 아래"} for h in s["held"] if h["k"] in sig["under"]]; buy("ai", sig["ai"])
    if no == 4 and sig["g1"] == 3: buy("gold", sig["gold"])
    if no == 5:
        o += [{"side": "sell", "k": h["k"], "g": "bull", "why": "기한"} for h in s["held"] if h["g"] == "bull" and h["n"] >= KIND["bull"][2]]
        if sig["g"] == 4 and sig["week"]: buy("bull", sig["bull"])
        if sig["g"] == 3: buy("strong", sig["strong"])
        if sig["g"] == 2: buy("care", sig["care"])
        if sig["g"] == 1 and sig["vxn"]: buy("qld", ["QLD"])
    return o


def quote(P, t):
    """Panel의 t번째 날 → px(종목). 거래가 없던 날은 전날 값 그대로."""
    def f(k):
        j = P.ix[k]; pc = P.C[t - 1, j]; C = P.C[t, j]; ok = bool(P.V[t, j] > 0) and np.isfinite(P.O[t, j]) and np.isfinite(pc); r = getattr(P, "raw", {}).get(k); raw = r.get(int(P.d[t]), (None, None)) if r else (float(P.O[t, j]), float(C))
        return {"o": P.O[t, j] / pc, "h": P.H[t, j] / pc, "l": P.L[t, j] / pc, "c": C / pc, "raw": raw, "ok": ok}
    return f


# ── 시험 ─────────────────────────────────────────────
def selftest():
    P = lambda o, h, l, c, raw=(10., 10.): (lambda k: {"o": o, "h": h, "l": l, "c": c, "raw": raw, "ok": True}); s = new(1); b = [{"side": "buy", "k": "TQQQ", "g": "tq"}]; c, x = .0014, .0014 + SEC
    step(s, 1, (0., 0.), P(1.01, 1.02, 1., 1.02), b); a = 2500.; v = a / (1 + c) * 1.02 / 1.01; q = 10000 - a / (1 - FUND); assert abs(s["eq"] - (q + v)) < 1e-9 and s["held"][0]["n"] == 1
    _, sd, _ = step(s, 2, (.01, 0.), P(1., 1.05, .99, 1.), []); got = a / (1 + c) * 1.03 * (1 - x); assert sd[0]["why"] == "익절" and abs(sd[0]["r"] - (got / a - 1)) < 1e-6 and abs(s["eq"] - (q * 1.01 + got)) < 1e-9 and s["back"] > 0
    step(s, 3, (0., .02), P(1, 1, 1, 1), []); assert abs(s["eq"] - (q * 1.01 + got * (1 - FUND)) * 1.02) < 1e-9 and not s["held"]                      # 판 돈은 다음 날 시가에 QQQ로
    s = new(1); step(s, 1, (0., 0.), P(1., 1., 1., 1.), b); step(s, 2, (0., 0.), P(1.06, 1.07, 1., 1.), []); assert abs(s["eq"] - (q + a / (1 + c) * 1.06 * (1 - x))) < 1e-9        # 시가가 목표를 넘으면 시가에
    s = new(1); [step(s, d, (0., 0.), P(1., 1.001, 1., 1.), b if d == 1 else []) for d in (1, 2, 3)]; assert len(s["held"]) == 1; _, sd, _ = step(s, 4, (0., 0.), P(1., 1.001, 1., 1.), []); assert sd[0]["why"] == "기한"      # 산 날 빼고 3거래일
    s = new(4); o = [{"side": "buy", "k": f"A{i}", "g": "gold"} for i in range(7)]; bo, _, m = step(s, 1, (0., 0.), P(1., 1., 1., 1.), o); assert len(bo) == 5 and len(m) == 2 and abs(sum(z["a"] for z in bo) + s["V"] - 10000) < 20 and s["V"] < 1
    z = {"g": 3, "g1": 3, "tq": 0, "bu": 0, "gold": ["A"], "strong": ["B"], "care": ["C"], "vxn": 1, "week": 1, "ai": ["D"], "bull": ["E"], "under": ["F"]}; r = lambda no, **k: [(x["side"], x["k"]) for x in want(no, {"held": k.pop("held", [])}, {**z, **k})]
    assert r(1) == [] and r(4) == [("buy", "A")] and r(4, g1=4) == [] and r(5) == [("buy", "B")] and r(5, g=0) == [] and r(5, g=4) == [("buy", "E")] and r(5, g=4, week=0) == [] and r(5, g=2) == [("buy", "C")] and r(5, g=1) == [("buy", "QLD")] and r(3, held=[{"k": "F", "g": "ai", "n": 9}]) == [("sell", "F"), ("buy", "D")] and r(5, held=[{"k": "E", "g": "bull", "n": 60}]) == [("sell", "E"), ("buy", "B")]
    # 여러 날 장부: 한 번에 적으나 하루씩 적으나 같아야 하고, 지난 줄은 그대로, AI 픽은 토요일 뒤 시가 전에만 붙는다
    import copy
    day = np.array([20261223, 20261224, 20261228, 20261229, 20261230, 20261231, 20270104]); rng = np.random.default_rng(3); ts_ = pd.to_datetime([iso(x) for x in day]); fr = {}
    for k in ("QQQ", "TQQQ", "BULZ", "QLD", "AA", "XX"): c = 100 * np.cumprod(1 + rng.normal(0, .01, 7)); f = L.frame({"df": pd.DataFrame({"Open": c * .999, "High": c * 1.004, "Low": c * .99, "Close": c, "Volume": 1e6}, index=ts_)}); f["ro"] = c * .999; fr[k] = f
    z0 = {"g": 3, "g1": 3, "tq": 0, "bu": 0, "gold": [], "strong": [], "care": [], "vxn": 0, "up": ["XX"], "dip": [], "under": []}; sg = {int(d): {**z0, "tq": int(d == 20261224), "gold": ["AA"] if d == 20261228 else []} for d in day}; wk = lambda d: d in (20261224, 20261231); op = lambda d: pd.Timestamp(iso(int(day[list(day).index(d) + 1])) + " 14:30", tz="UTC") if d != day[-1] else pd.Timestamp("2027-01-05 14:30", tz="UTC")
    def go(cuts, pk):
        b = load("/없는/파일"); b["_cash"] = np.zeros(7); snap = []
        for n, now in cuts: update(b, sg, {k: f.iloc[:n] for k, f in fr.items()}, day[:n], wk, pd.Timestamp(now, tz="UTC"), op, pk); assert snap[:-1] == b["days"][:max(0, len(snap) - 1)]; snap = copy.deepcopy(b["days"])
        return b
    one = go([(7, "2027-01-04 23:00")], lambda d: ["XX"]); two = go([(2, "2026-12-24 23:00"), (3, "2026-12-28 23:00"), (4, "2026-12-29 23:00"), (5, "2026-12-30 23:00"), (6, "2026-12-31 23:00"), (7, "2027-01-04 23:00")], lambda d: ["XX"])
    assert [x.get("eq") for x in one["days"]] == [x.get("eq") for x in two["days"]] and one["trades"] == two["trades"] and [x["late"] for x in two["days"]] == [0] * 6 and [x["late"] for x in one["days"]] == [1] * 5 + [0]
    assert all(two["days"][1]["eq"][k] == two["days"][1]["eq"]["QQQ"] for k in "345") and two["days"][1]["eq"]["2"] == SEED if "3" not in two["days"][1]["buy"] else two["days"][1]["eq"]["4"] == two["days"][1]["eq"]["5"] == two["days"][1]["eq"]["QQQ"]      # 신호가 없는 로봇의 첫날 = 비교 지수의 첫날
    assert two["days"][0]["order"] == {"1": [{"side": "buy", "k": "TQQQ", "g": "tq"}], "3": [{"side": "buy", "k": "XX", "g": "ai"}]} and two["days"][1]["buy"]["1"][0]["k"] == "TQQQ" and two["days"][2]["buy"]["4"][0]["k"] == "AA" and abs(two["days"][1]["eq"]["QQQ"] - round(1e4 * (1 - FUND) / .999, 2)) < .02
    import tempfile
    with tempfile.TemporaryDirectory() as q: save(two, q + "/b.json"); k = load(q + "/b.json"); assert k["days"] == json.loads(json.dumps(two["days"], default=lambda x: x.item())) and [s["eq"] for s in k["acc"].values()] == [s["eq"] for s in two["acc"].values()] and list(k["acc"]) == list(two["acc"])      # 저장했다 다시 읽어도 같다
    w = go([(2, "2026-12-24 23:00")], lambda d: None); assert w["days"][0]["wait_ai"] == 1 and "3" not in w["days"][0]["order"]; update(w, sg, {k: f.iloc[:2] for k, f in fr.items()}, day[:2], wk, pd.Timestamp("2026-12-26 20:00", tz="UTC"), op, lambda d: ["XX"]); assert "wait_ai" not in w["days"][0] and w["next"]["3"][0]["k"] == "XX"
    w = go([(2, "2026-12-24 23:00")], lambda d: None); update(w, sg, {k: f.iloc[:2] for k, f in fr.items()}, day[:2], wk, pd.Timestamp("2026-12-28 15:00", tz="UTC"), op, lambda d: ["XX"]); assert w["days"][0]["wait_ai"] == 1 and not w["next"]["3"]                      # 시가가 지난 뒤에는 붙이지 않는다
    print("[시험] 하루 장부·익절·기한·자리·국면별 주문 손계산 · 여러 날 장부(한 번에 = 하루씩, 지난 줄 그대로, 늦은 기록 표시, AI 픽 붙이기) 통과")


# ── 과거로 돌려 연구 계좌와 대조 ────────────────────────────
def replay(rot, stk):
    A = mod("aracct", "ar-acct.py"); F_ = mod("arfin", "ar-final.py"); RT = A.RT; Z = pickle.load(open(os.path.join(rot, "sig.pkl"), "rb")); sig, raw = Z["sig"], Z["raw"]; X = RT.load(rot, rot); PF = A.mod("pfl", "pf-lib.py"); ev = PF.Data(pickle.load(open(os.path.join(stk, "ev.pkl"), "rb")), json.load(open(os.path.join(stk, "env.json")))); B = A.Lab(X, sig, ev); acct = pickle.load(open(os.path.join(rot, "acct.pkl"), "rb")); d = B.d; T = len(d); a0 = X["t0"]
    q0 = L.frame(raw["QQQ"]); qs = pd.Series(F_.LV.streak(q0["raw"].to_numpy(float)), q0.index); w = L.cut(d, (20150101, 20261224)); qq, cash = B.q, B.cash; sm = lambda r: " ".join(f"{k} 연 {L.pct(L.cagr(r[L.cut(d, sp)]))} 낙폭 {L.pct(L.mdd(r[L.cut(d, sp)]))}" for k, sp in A.SP.items())

    def drive(no, make, px, cost=None, t0=a0):
        s = new(no); r = np.zeros(T); od = []; lg = []
        for t in range(t0, T): p = s["eq"]; b, x, _ = step(s, int(d[t]), ((cash if no in CASH else qq)[0][t], (cash if no in CASH else qq)[1][t]), px(t), od, cost); lg += x; r[t] = s["eq"] / p - 1; od = make(t, s)
        return r, lg
    for no, (t, n, c, wt, idle) in F_.LEV.items():      # 로봇 1·2: 같은 매매가 나와야 한다
        g = sig["S"][t]; TR, P = F_.lev_trades(t, g, sig, qs, n, c); tr = [{"t": B.pos[q["d"]], "k": t, "path": q["path"]} for q in TR if q["d"] in B.pos and B.pos[q["d"]] > a0]; o = L.overlay(d[a0:], (qq[0][a0:], qq[1][a0:]) if idle == "QQQ" else (cash[0][a0:], cash[1][a0:]), [{**x, "t": x["t"] - a0} for x in tr], wt, 1, first=B.first[a0:])
        e = pd.Series(F_.LV.entries(t, g, sig["qt"], qs)[n], g.index).reindex(d).fillna(False).to_numpy(bool); PN = L.Panel({t: g}, d); key = "tq" if no == 1 else "bu"; z = {"g": 0, "g1": 0, "tq": 0, "bu": 0, "week": 0}
        r, lg = drive(no, lambda i, s: want(no, s, {**z, key: e[i]}), lambda i: quote(PN, i)); print(f"[대조 {no}] {NAME[no]}: 매매 {len(lg)}/{len(o['log'])} · 하루 수익 최대 차이 {np.abs(r[a0:] - o['r']).max():.1e} · {sm(r)}")
    # 로봇 4: 연구와 같은 신호·종목별 비용이면 같은 계좌
    us = (ev.mk == "US") & (ev.kind == "주식") & (ev.g("grade")[:, 0] == 5) & ~ev.E["watch"].to_numpy(bool) & ev.safe(20) & ev.buy[:, 1] & (ev.last >= 21); hold = {}
    pri = lambda i: (-3 * int(ev.gold[i, 0]) - int(ev.tier[i, 0]), -float(ev.hr[i]), ev.hash[i])

    def stock_px(t):
        def f(k):
            i, j0 = hold[k]; m = t - j0; pc = ev.C[i, m - 1]; O = ev.O[i, m] if ev.O[i, m] > 0 else pc; C = ev.C[i, m] if ev.C[i, m] > 0 else pc; return {"o": O / pc, "h": max(O, C) / pc, "l": min(O, C) / pc, "c": C / pc, "raw": (O, C), "ok": True}
        return f
    by = {}
    for i in np.where(us)[0]:
        t = B.pos.get(int(ev.di[i, 0]))
        if t is not None and B.pos.get(int(ev.di[i, 1])) == t + 1: by.setdefault(t, []).append(i)

    def stock_orders(no, mask, ok):
        def f(t, s):
            c = sorted((i for i in by.get(t, []) if mask[i]), key=pri) if ok(t) else []; have = {h["k"] for h in s["held"]}; o = []
            for i in c:
                k = ev.t[i]
                if k in have: continue
                hold[k] = (i, t); o.append({"side": "buy", "k": k, "g": "gold" if no == 4 else "strong", "i": i})
            return o
        return f
    qc = {}
    def cost(o): return float(ev.cb[o["i"]]) if "i" in o else COST[KIND[o["g"]][4]]
    ref = lambda n: (pd.Series(acct["out"][n]["r"].astype(float), acct["d"]).reindex(d).fillna(0).to_numpy(), acct["out"][n]["log"]); same = set(acct["d"].tolist()) <= set(d.tolist())
    gold = stock_orders(4, ev.gold[:, 0], lambda t: B.g[t] == 3); r, lg = drive(4, gold, stock_px, cost); r4, l4 = ref("중립: 개별주 황금신호·20일·노는 돈 QQQ"); print(f"[대조 4] {NAME[4]}: 달력 같음 {same} · 매매 {len(lg)}/{len(l4)} · 하루 수익 최대 차이 {np.abs(r - r4)[a0:].max():.1e} · {sm(r)}"); hold.clear(); r, _ = drive(4, gold, stock_px); print(f"        고정 비용(0.13%)이면 {sm(r)}"); hold.clear()
    # 로봇 3·5: 실제로 따라 하는 방식(자리마다 한 번 사고 되맞추지 않음)과 연구의 평균 계좌 비교
    Pn, b, S6 = X["P"], X["b"], X["S"]["M6"]; nm = X["names"]; wk = set(int(t) for t in X["wk"]); top = {t: [int(j) for j in np.argsort(-np.where(np.isfinite(S6[t]), S6[t], -np.inf), kind="stable")[:3] if np.isfinite(S6[t][j])] for t in wk}; ai = lambda t, e: [nm[j] for j in top.get(t, []) if b[e][t, j]]; under = lambda t: [nm[j] for j in np.where(~(Pn.C[t] > b["ma50"][t]))[0]]
    z = {"g": 0, "g1": 0, "tq": 0, "bu": 0}; r, lg = drive(3, lambda t, s: want(3, s, {**z, "week": t in wk, "ai": ai(t, "추세"), "under": under(t)}), lambda t: quote(Pn, t)); y = RT.sleeve(X, "M6", "추세", "추세유지", 3, "QQQ"); print(f"[대조 3] {NAME[3]}: 기록 방식 {sm(r)} · 매매 {len(lg)}\n        연구 방식 {sm(L.tot(y[0], y[1]))}")
    cn, _ = A.caution(X, B.br); on = A.onsets2(cn >= 3); od = cn + np.nan_to_num(b["rs60"]); vx = A.onsets(B.nq["VXN 꺾임"] & (B.g == 1)); st = stock_orders(5, ev.tier[:, 0] == 3, lambda t: t > 0 and B.g[t] == 3 and B.g[t - 1] == 3); etf = set(nm)

    def make5(t, s):
        g = int(B.g[t]) if B.g[t] == B.g[t - 1] else 0; o = want(5, s, {**z, "g": g, "g1": int(B.g[t]), "week": t in wk, "bull": ai(t, "눌림"), "care": [nm[j] for j in sorted(np.where(on[t])[0], key=lambda j: -od[t, j])], "vxn": vx[t], "strong": []}); return o + st(t, s)

    def px5(t):
        f, g, h = quote(Pn, t), quote(B.LV, t), stock_px(t); return lambda k: g(k) if k == "QLD" else f(k) if k in etf and k not in hold else h(k)
    r, lg = drive(5, make5, px5, cost); r5, l5 = ref("통합A 요청한 전략 그대로 · 이틀 확인"); print(f"[대조 5] {NAME[5]}: 기록 방식 {sm(r)} · 매매 {len(lg)} {pd.Series([x['g'] for x in lg]).value_counts().to_dict()}\n        연구 방식 {sm(r5)} · 매매 {len(l5)} · QQQ {sm(B.qr)}")
    dv = [t for t in range(a0, T) if B.g[t] == 2]; W = [t for t in wk if t >= a0 and B.g[t] == 4]; print("        연구 매매 종류", pd.Series([str(x.get("tag")) if isinstance(x, dict) else str(x)[:40] for x in l5]).value_counts().head(6).to_dict(), "· 주의장", len(dv), "일, 그 안의 ETF 근거 3개↑ 시작", int(on[dv].sum()), "(이틀 확인 뒤", int(sum(on[t].sum() for t in dv if B.g[t - 1] == 2)), ") · 강세 주말", len(W), "픽", sum(len(top.get(t, [])) for t in W), "눌림 확인", sum(len(ai(t, "눌림")) for t in W))
    u = sorted(set(ev.t[(ev.mk == 'US') & (ev.kind == '주식') & ~ev.E['watch'].to_numpy(bool)].tolist())); print("@@U@@" + " ".join(u) + "@@"); print("연구 종목(관심종목 밖 미국 주식)", len(u))


# ── 자료 받기 ───────────────────────────────────────────
def etf_map():
    T = mod("opx", "opex-study.py").THEMES; return {x["key"]: x["etf"][0] for x in T if x["etf"]}


def closed_day():
    """마지막으로 장이 끝난 미국 거래일과 그다음 거래일의 시가 시각."""
    import exchange_calendars as xc
    c = xc.get_calendar("XNYS", start="2024-01-01", end=(pd.Timestamp.now() + pd.Timedelta(days=300)).strftime("%Y-%m-%d")); now = pd.Timestamp.now(tz="UTC"); s = c.schedule; done = s[s["close"] + pd.Timedelta(minutes=20) <= now]; last = done.index[-1]; nx = s.index[s.index > last][0]
    return num(last.strftime("%Y-%m-%d")), num(nx.strftime("%Y-%m-%d")), s.loc[nx, "open"], c


def collect(out, few=0):
    C = mod("sfc", "sf-collect.py"); M = C.M; import yfinance as yf
    t0 = time.time(); os.makedirs(out, exist_ok=True); last, *_ = closed_day(); C.END = (pd.Timestamp(iso(last)) + pd.Timedelta(days=1)).strftime("%Y-%m-%d"); uni = json.load(open(os.path.join(ROOT, "tools/ar-forward-universe.json")))["us"]; watch = {t: (n if isinstance(n, str) else t, c) for c, g in M.WATCHLIST.items() for t, n in g.items() if C.mkt(t) == "US"}
    etf = sorted(set(etf_map().values()) - set(watch)); jobs = [(t, "주식") for t in uni if t not in watch] + [(t, "레버리지" if t in C.LEV else "일반" if t in M.NO_EARNINGS_TICKERS else "주식") for t in watch] + [(t, "일반") for t in etf] + [(t, "레버리지") for t in LEV if t not in watch]
    if few: jobs = jobs[:few] + [j for j in jobs[few:] if j[1] != "주식" or j[0] in watch]

    def one(j):
        t, grp = j; time.sleep(.25); d = C.hist(t)
        if not isinstance(d, pd.DataFrame): return t, None, str(d)
        d = d[(d["Close"] > 0) & d["Close"].notna()]; o = {"t": t, "name": watch.get(t, (t,))[0], "grp": grp, "sh": [], "sector": None, "earn": [], "watch": watch[t][1] if t in watch else None, "lev": C.LEV.get(t, 1), "df": d[["Open", "High", "Low", "Close", "Volume"]].astype(float).assign(Div=d["Dividends"].astype(float) if "Dividends" in d else 0.), "splits": [(str(i)[:10], float(x)) for i, x in d.get("Stock Splits", pd.Series(dtype=float)).items() if x and x > 0]}
        if grp == "주식" and t not in M.NO_EARNINGS_TICKERS:
            for k in range(3):
                try: e = yf.Ticker(t).get_earnings_dates(limit=60); o["earn"] = [(M._event_date(i), M._timing_from_timestamp(i)) for i in ([] if e is None else e.index) if M._event_date(i)]; break
                except Exception as x: o["earn_err"] = str(x)[:60]; time.sleep(4 * (k + 1) if "Many" in str(x) or "429" in str(x) else 1)
        return t, o, None
    ext = {}
    for t in ("QQQ", "SPY", "^VXN", "^IRX"):
        d = C.hist(t)
        if not isinstance(d, pd.DataFrame): raise SystemExit(f"기준 자료 {t} 실패: {d}")
        ext[t] = d[["Open", "High", "Low", "Close", "Volume"]].astype(float).assign(Div=d["Dividends"].astype(float) if "Dividends" in d else 0.)
    if num(ext["QQQ"].index[-1]) != last: raise SystemExit(f"QQQ 마지막 날 {ext['QQQ'].index[-1]} ≠ 마지막 거래일 {last} — 자료가 아직 없다. 기록하지 않고 멈춤")
    S, why = {}, {}
    with ThreadPoolExecutor(4) as ex:
        for k, (t, o, w) in enumerate(ex.map(one, jobs)):
            if o: S[t] = o
            else: why[t] = w
            if k % 200 == 199: print(f"  {k + 1}/{len(jobs)} · {time.time() - t0:.0f}초", flush=True)
    old = [t for t, o in S.items() if num(o["df"].index[-1]) != last]; st = [o for o in S.values() if o["grp"] == "주식"]; print(f"받음 {len(S)}/{len(jobs)} · 실패 {len(why)} {list(why.items())[:5]} · 마지막 날이 다른 종목 {len(old)} {old[:8]} · 실적일 있음 {sum(bool(o['earn']) for o in st)}/{len(st)} · {time.time() - t0:.0f}초")
    miss = [t for t in (*LEV, *etf_map().values()) if t not in S or t in old]
    if miss or len(S) < .9 * len(jobs): raise SystemExit(f"자료가 모자라 멈춤(기록하지 않음): {miss}")
    pickle.dump({"stocks": S, "ext": ext, "last": last}, open(os.path.join(out, "fwd.pkl"), "wb"), protocol=4)


# ── 신호 ─────────────────────────────────────────────
def grab(t):
    """pf-build의 종목 계산 그대로 + 레버리지 상품은 날마다의 등급 줄을 남긴다(ar-sig.py와 같은 방식)."""
    PB = sys.modules["pfb"]
    if t not in LEV: return PB.work0(t)
    S = sys.modules["ars"]; nd = PB._S["node"]
    if not isinstance(nd.stdout, S.Tee): nd.stdout = S.Tee(nd.stdout)
    nd.stdout.last = ""; r = PB.work0(t); open(os.path.join(PB.GDIR, "g_" + t + ".json"), "w").write(nd.stdout.last); return r


def signals(D, since, jobs, tmp):
    """since 날짜부터 날마다의 신호. AI 픽은 여기서 붙이지 않는다."""
    S = mod("ars", "ar-sig.py"); PB = mod("pfb", "pf-build.py"); PB.B.D1 = iso(D["last"]); PB.GDIR = tmp; PB.work0 = PB.work; PB.work = grab; os.makedirs(tmp, exist_ok=True); st = {}
    for t, o in D["stocks"].items():
        if t in LEV: d = o["df"].copy(); k = S.scale(d["Close"]); d[["Open", "High", "Low", "Close"]] *= k; d["Volume"] /= k; o = {**o, "df": d, "splits": []}
        st[t] = {**o, "df": o["df"][["Open", "High", "Low", "Close", "Volume"]]}
    ext = {k: D["ext"][k][["Open", "High", "Low", "Close", "Volume"]] for k in ("QQQ", "^VXN")}; ext["069500.KS"] = ext["QQQ"]; T = PB.run({"stocks": st, "ext": ext}, jobs, tmp); E, A, C = T["E"], T["A"], {k: i for i, k in enumerate(T["cols"])}; PF = mod("pfl", "pf-lib.py"); tier3 = {}
    for t in ("TQQQ", "BULZ"): j = json.load(open(os.path.join(tmp, "g_" + t + ".json"))); tier3[t] = {num(d): bool(g[0] == 5 and g[5] == 3) for d, g in zip(j["d"], j["g"])}
    q = D["ext"]["QQQ"]; day = np.array([num(x) for x in q.index]); g = L.levels(q["Close"].to_numpy(float)); vx = pd.Series({num(i): float(v) for i, v in ext["^VXN"]["Close"].items()}).reindex(day).ffill().to_numpy(); trn = (vx >= 28) & (vx < np.r_[np.nan, vx[:-1]]) & (g == 1); on = trn & ~np.r_[False, trn[:-1]]
    ab, n = np.zeros(len(day)), np.zeros(len(day))
    for t, o in st.items():                         # 시장 폭 = 미국 관심종목 가운데 20일선 위 비율(ar-sig.py와 같음)
        if o["watch"] is None: continue
        c = pd.Series(o["df"]["Close"].to_numpy(float), [num(x) for x in o["df"].index]); c = c[~c.index.duplicated()]; m = c.rolling(20).mean(); a = (c > m).where(m.notna()).reindex(day).astype(float); ab += np.nan_to_num(a.to_numpy()); n += a.notna().to_numpy()
    br = np.where(n >= 20, ab / np.maximum(n, 1) * 100, np.nan); A_ = mod("aracct", "ar-acct.py"); RT = A_.RT; em = etf_map(); names = sorted(set(em.values())); F = {t: L.clean(L.frame(D["stocks"][t] if t in D["stocks"] else {"df": D["ext"][t]}))[0] for t in names + ["SPY"] if t in D["stocks"] or t in D["ext"]}; P = L.Panel({t: F[t] for t in names}, day); b = RT.price_board(P, L.Panel({"SPY": F["SPY"]}, day).C[:, 0]); cn, _ = A_.caution({"P": P, "b": b}, br); care = A_.onsets2(cn >= 3); od = cn + np.nan_to_num(b["rs60"])
    qt = T["qt"]; cx = lambda k: A[:, 0, C[k]]; hz = PF.HZ.index(20); e = E.assign(di=cx("day").astype(int), tier=np.nan_to_num(cx("tier")), gp=np.nan_to_num(cx("gp")), ok=((np.nan_to_num(cx("er")).astype(int) >> hz) & 1 == 0) & ~(cx("red") > 0) & ~(cx("org") > 0)); e = e[(e["m"] == "US") & (e["kind"] == "주식") & e["ok"]]; e["gold"] = (e["gp"] > 0) & ((e["di"].map(lambda x: (qt.get(x) or (0, 0))[1]) > 0) | (e["tier"] == 3)); e["hash"] = [PF.R.h01(t + str(d)) for t, d in zip(e["t"], e["di"])]; e["o1"] = -3 * e["gold"].astype(int) - e["tier"]; e["o2"] = -e["hr"].fillna(0); out = {}
    for i in np.where(day >= since)[0]:
        x = e[e["di"] == day[i]].sort_values(["o1", "o2", "hash"]); d = int(day[i])
        out[d] = {"g": int(g[i]) if g[i] == g[i - 1] else 0, "g1": int(g[i]), "tq": int(tier3["TQQQ"].get(d, 0)), "bu": int(tier3["BULZ"].get(d, 0)), "gold": x["t"][x["gold"]].tolist(), "strong": x["t"][x["tier"] == 3].tolist(), "care": [names[j] for j in sorted(np.where(care[i])[0], key=lambda j: -od[i, j])], "vxn": int(on[i]), "up": [names[j] for j in np.where(b["추세"][i] & b["ok"][i])[0]], "dip": [names[j] for j in np.where(b["눌림"][i] & b["ok"][i])[0]], "under": [names[j] for j in np.where(~(P.C[i] > b["ma50"][i]))[0]], "n": int(len(E[(E["m"] == "US") & (cx("day") == d)]))}
    return out, F, day


# ── 장부 ─────────────────────────────────────────────
def ai_picks(d):
    """그 주 마지막 거래일의 AI 종합 v2 픽(주간 연구가 토요일에 고정해 둔 줄). 아직 없으면 None."""
    for x in json.load(open(os.path.join(ROOT, "backtest/liquidity-forward.json")))["entries"]:
        if x["mkt"] == "us" and x["fam"] == "composite2" and x["signal"] == iso(d): em = etf_map(); return list(dict.fromkeys(em[k] for k in x["picks"][:3] if k in em))
    return None


def orders(bk, z, ai):
    z = {**z, "ai": [t for t in ai or [] if t in z["up"]], "bull": [t for t in ai or [] if t in z["dip"]]}; return {no: want(no, bk["acc"][no], z) for no in bk["acc"]}


def update(bk, sig, frames, day, week, now, open_at, picks=ai_picks):
    """장부를 마지막으로 끝난 거래일까지 하루씩 이어 붙인다. week(d) = 그 주의 마지막 거래일인가. 이미 적은 날은 건드리지 않는다."""
    days = [int(d) for d in day if d >= START]; have = {x["d"] for x in bk["days"]}; first = int(day[day < START][-1]); P = L.Panel(frames, day); P.raw = {t: {int(a): (round(float(o), 4), round(float(c), 4)) for a, o, c in zip(f.index, f["ro"], f["raw"])} for t, f in frames.items()}; ix = {int(d): i for i, d in enumerate(day)}; add = 0

    def decide(d, row):
        z = {**sig[d], "week": int(week(d))}; p = picks(d) if z["week"] else []; row["sig"] = {k: z[k] for k in ("g", "g1", "tq", "bu", "gold", "strong", "care", "vxn", "week")}; row["sig"]["ai"] = p; o = orders(bk, z, p); row["order"] = {str(k): [{q: x[q] for q in ("side", "k", "g", "why") if q in x} for x in v] for k, v in o.items() if v}; row["at"] = now.strftime("%Y-%m-%dT%H:%MZ"); row["late"] = int(now >= open_at(d))
        if z["week"] and p is None: row["wait_ai"] = 1
        bk["next"] = {str(k): v for k, v in o.items()}
    if not bk["days"]: row = {"d": first}; decide(first, row); bk["days"].append(row); have.add(first); add += 1
    for d in days:
        if d in have: continue
        i = ix[d]; q = quote(P, i); base = (float(P.on[i, P.ix["QQQ"]]), float(P.id[i, P.ix["QQQ"]])); row = {"d": d, "eq": {}, "buy": {}, "sell": {}, "miss": {}}; rf = float(bk["_cash"][i]); go = bk["qqq"]["on"]; base = (base[0] * go, base[1]); rf *= go
        for no, s in bk["acc"].items():
            b, x, m = step(s, d, (rf, 0.) if no in CASH else base, q, bk["next"].get(str(no), [])); row["eq"][str(no)] = round(s["eq"], 2); bk["trades"] += [{"no": no, **t} for t in x]
            for k, v in (("buy", b), ("sell", [[t["k"], t["r"], t["why"]] for t in x]), ("miss", m)):
                if v: row[k][str(no)] = v
        z = bk["qqq"]; z["v"] = z["v"] * (1 + base[0]) * (1 + base[1]) if z["on"] else SEED * (1 - FUND) * (1 + base[1]); z["on"] = 1; row["eq"]["QQQ"] = round(z["v"], 2); decide(d, row); bk["days"].append(row); add += 1
    r = bk["days"][-1]
    if r.get("wait_ai") and now < open_at(r["d"]) and picks(r["d"]) is not None: decide(r["d"], r); r.pop("wait_ai", None); add += 1      # 토요일에 나온 AI 픽을 월요일 시가 전에 붙인다
    return add


def load(path):
    if os.path.exists(path): b = json.load(open(path)); b["acc"] = {int(k): v for k, v in b["acc"].items()}; return b
    import hashlib
    return {"note": "모의매매 로봇 전진 기록(연구 자료 · 원장 아님 · 실제 주문 없음). 규칙은 tools/ar-forward-rules.json에 2026-12-28 미국 장 시작 전에 고정. 지난 날의 줄은 고치지 않는다.", "rules_sha": hashlib.sha256(open(os.path.join(ROOT, "tools/ar-forward-rules.json"), "rb").read()).hexdigest()[:16], "start": iso(START), "seed": SEED, "names": {str(k): v for k, v in NAME.items()}, "acc": {no: fresh(no) for no in NAME}, "qqq": {"v": SEED, "on": 0}, "next": {}, "days": [], "trades": []}


def save(bk, path):
    o = {k: v for k, v in bk.items() if k[0] != "_"}; o["acc"] = {str(k): v for k, v in bk["acc"].items()}; j = lambda v: json.dumps(v, ensure_ascii=False, separators=(",", ":"), default=lambda x: x.item()); t = "{\n" + ",\n".join(f"{j(k)}:" + ("[\n" + ",\n".join(j(x) for x in v) + "\n]" if k in ("days", "trades") and v else j(v)) for k, v in o.items()) + "\n}\n"; json.loads(t); open(path + ".tmp", "w").write(t); os.replace(path + ".tmp", path)


def run(src, path, jobs, start=0, few=0):
    global START
    D = pickle.load(open(os.path.join(src, "fwd.pkl"), "rb"))
    if start: assert os.path.abspath(path) != os.path.join(ROOT, "backtest", "robot-forward.json"), "시험은 실제 장부에 쓰지 않는다"; START = start
    if few: D["stocks"] = {t: o for t, o in D["stocks"].items() if o["watch"] is not None or o["grp"] != "주식" or t in LEV}      # 시험용: 관심종목만
    last, nx, _, cal = closed_day(); assert D["last"] == last, "받은 자료의 날짜가 마지막 거래일과 다르다"; bk = load(path); import hashlib
    assert bk["rules_sha"] == hashlib.sha256(open(os.path.join(ROOT, "tools/ar-forward-rules.json"), "rb").read()).hexdigest()[:16], "규칙 파일이 바뀌었다 — 기록을 멈춤"
    old = json.dumps(bk["days"], ensure_ascii=False); n0 = len(bk["days"]); since = bk["days"][-1]["d"] if bk["days"] else max(num(x) for x in D["ext"]["QQQ"].index if num(x) < START); t0 = time.time(); sig, F, day = signals(D, since, jobs, os.path.join(src, "_g")); ss = cal.sessions; key = np.array([num(x.strftime("%Y-%m-%d")) for x in ss]); after = lambda d: ss[int(np.searchsorted(key, d)) + 1]; week = lambda d: after(d).isocalendar()[:2] != pd.Timestamp(iso(d)).isocalendar()[:2]; open_at = lambda d: cal.schedule.loc[after(d), "open"]
    need = {h["k"] for s in bk["acc"].values() for h in s["held"]} | {o["k"] for v in bk["next"].values() for o in v} | {t for z in sig.values() for t in z["gold"] + z["strong"]} | set(LEV); fr = {}
    for t in need | {"QQQ"} | set(F): fr[t] = L.frame(D["stocks"][t] if t in D["stocks"] else {"df": D["ext"][t]})
    for t, f in fr.items(): x = (D["stocks"][t]["df"] if t in D["stocks"] else D["ext"][t]); x = pd.Series(x["Open"].to_numpy(float), [num(i) for i in x.index]); f["ro"] = x[~x.index.duplicated()].reindex(f.index)
    irx = pd.Series({num(i): float(v) for i, v in D["ext"]["^IRX"]["Close"].items()}).reindex(day).ffill().to_numpy(); bk["_cash"] = L.cash_rate(irx); now = pd.Timestamp.now(tz="UTC"); add = update(bk, sig, fr, day, week, now, open_at)
    keep = json.loads(old); same = all(a == b for a, b in zip(keep[:-1], bk["days"])); assert same, "지난 날의 줄이 바뀌었다 — 저장하지 않음"
    save(bk, path); r = bk["days"][-1]; print(f"새로 적은 것 {add} · 날 {n0} → {len(bk['days'])} · 신호 계산 {time.time() - t0:.0f}초 · 마지막 거래일 {iso(last)} · 다음 시가 {iso(nx)}"); print("신호", json.dumps({k: v for k, v in r["sig"].items()}, ensure_ascii=False)[:900], "· 살펴본 강한매수", sig[last]["n"]); print("주문", json.dumps(r.get("order"), ensure_ascii=False)[:900], "· 늦음", r["late"], "· AI 픽 기다림", r.get("wait_ai", 0)); print("자산", r.get("eq"))


def gate(path):
    """할 일이 있으면 1 — 끝난 거래일이 아직 없거나, 토요일에 나온 AI 픽을 다음 시가 전에 붙여야 할 때."""
    last, _, op, _ = closed_day(); bk = load(path); r = bk["days"][-1] if bk["days"] else {"d": 0}; w = bool(r.get("wait_ai")) and pd.Timestamp.now(tz="UTC") < op and ai_picks(r["d"]) is not None; print(f"run={int(r['d'] < last or w)}"); print(f"마지막 거래일 {iso(last)} · 장부의 마지막 날 {r['d']} · AI 픽 붙이기 {int(w)}", file=sys.stderr)


def main():
    ap = argparse.ArgumentParser(); ap.add_argument("--collect"); ap.add_argument("--run"); ap.add_argument("--book", default=os.path.join(ROOT, "backtest/robot-forward.json")); ap.add_argument("--replay", action="store_true"); ap.add_argument("--rot"); ap.add_argument("--stk"); ap.add_argument("--jobs", type=int, default=4); ap.add_argument("--few", type=int, default=0); ap.add_argument("--selftest", action="store_true"); ap.add_argument("--gate", action="store_true"); ap.add_argument("--start", type=int, default=0); a = ap.parse_args()
    if a.gate: return gate(a.book)
    selftest()
    if a.replay: replay(a.rot, a.stk)
    if a.collect: collect(a.collect, a.few)
    if a.run: run(a.run, a.book, a.jobs, a.start, a.few)


if __name__ == "__main__": main()
