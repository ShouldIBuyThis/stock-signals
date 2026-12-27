#!/usr/bin/env python3
"""종목 교체·복합 로봇 연구 ② 추가 자료 수집(CI 전용 · 읽기 전용 · 수익률은 계산하지 않는다).

기준: docs/2026-12-27-portfolio-robot-prereg.md §2. 앞 연구 원본(raw.pkl)에 없는 것만 받는다:
 (1) 미국 대형주(지금 시총 200억 달러↑ + 원본 안에서 한 번이라도 1,000억 달러↑였던 종목)와 ETF의 일봉·배당·분할·주식 수
 (2) 미국 종목의 발표일별 실제 EPS. 봉인한 새 종목(이름 해시 순위 650~1450)은 받지 않는다.
사용: python tools/pf-collect.py --data /tmp/lab-data --out /tmp/pf [--max 0]
"""
import argparse
import importlib.util
import json
import os
import pickle
import sys
import time
from concurrent.futures import ThreadPoolExecutor

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, ROOT)
import numpy as np
import pandas as pd
import yfinance as yf
import main as M


def mod(name, f):
    sp = importlib.util.spec_from_file_location(name, os.path.join(ROOT, "tools", f)); m = importlib.util.module_from_spec(sp); sys.modules[name] = m; sp.loader.exec_module(m); return m


C, B = mod("sfc", "sf-collect.py"), mod("sfb", "sf-build.py")


def bars(a):
    t, stock = a; time.sleep(.3); d = C.hist(t)
    if not isinstance(d, pd.DataFrame): return t, None, str(d)
    d = d[(d["Close"] > 0) & d["Close"].notna()]
    o = {"t": t, "grp": "주식" if stock else "ETF", "df": d[["Open", "High", "Low", "Close", "Volume"]].astype(float).assign(Div=d["Dividends"].astype(float) if "Dividends" in d else 0.),
         "splits": [(str(i)[:10], float(x)) for i, x in d.get("Stock Splits", pd.Series(dtype=float)).items() if x and x > 0], "sh": []}
    if stock:
        for k in range(2):
            try: s = yf.Ticker(t).get_shares_full(start="2010-01-01"); o["sh"] = [] if s is None else [(str(i)[:10], float(x)) for i, x in s.items() if x == x and x > 0]; break
            except Exception: time.sleep(3)
    return t, o, None


def eps(t):
    time.sleep(.3); err = None
    for k in range(3):
        try:
            e = yf.Ticker(t).get_earnings_dates(limit=60)
            if e is None or "Reported EPS" not in e: return t, [], None
            return t, [(M._event_date(i), M._timing_from_timestamp(i), float(v)) for i, v in e["Reported EPS"].items() if v == v and M._event_date(i)], None
        except Exception as x: err = str(x)[:60]; time.sleep(4 * (k + 1) if "Many" in err or "429" in err else 1)
    return t, [], err


def main():
    ap = argparse.ArgumentParser(); ap.add_argument("--data", required=True); ap.add_argument("--out", required=True); ap.add_argument("--max", type=int, default=0); ap.add_argument("--add", default=""); a = ap.parse_args(); os.makedirs(a.out, exist_ok=True); t0 = time.time()
    if a.add:                                       # 빠진 ETF만 보태기(배당 포함 일봉)
        L = pickle.load(open(os.path.join(a.data, "long.pkl"), "rb")); w = [t for t in a.add.split(",") if t not in L["etf"]]
        for t in w:
            _, o, e = bars((t, False))
            if not o: raise SystemExit(f"{t} 자료 없음 {e}")
            L["etf"][t] = o; print("보탬", t, len(o["df"]), str(o["df"].index[0])[:10], str(o["df"].index[-1])[:10], "배당", int(o["df"]["Div"].gt(0).sum()))
        pickle.dump(L, open(os.path.join(a.out, "long.pkl"), "wb"), protocol=4); return
    raw = pickle.load(open(os.path.join(a.data, "raw.pkl"), "rb"))["stocks"]; us = sorted(t for t, o in raw.items() if C.mkt(t) == "US" and o["grp"] == "주식"); past = []
    for t in us:
        p = B.prep(raw[t])
        if np.nanmax(np.r_[p["cap"], 0]) >= 1e11: past.append(t)
    L = [x for e in ("NYQ", "NMS", "NGM", "NCM", "ASE") for x in C.listing(e)]; watch = {t for g in M.WATCHLIST.values() for t in g}; etf = set(C.ETF_US) | set(C.ETF_KR)
    c = sorted((t for t in {x[0]: 1 for x in L if C.common(*x)} if t not in watch and t not in etf and t not in C.LEV), key=C.h01); seal = set(c[650:1450]); C.sectors()
    E = yf.EquityQuery; big = set()
    for e in ("NYQ", "NMS", "NGM", "ASE"): big |= C.pick(E("and", [E("eq", ["exchange", e]), E("gt", ["intradaymarketcap", 2e10])]))
    ok = {t for t in big if (t in set(c) or t in watch) and t not in C.SHELL}; S = sorted((ok | set(past)) - seal)
    env = os.path.join(a.out, "env.json"); th = {x for v in json.load(open(env))["etf"].values() for x in v} if os.path.exists(env) else set()
    F = sorted(etf | set(C.LEV) | th); print(f"보통주 후보 {len(c)} · 봉인 {len(seal)} · 지금 200억$↑ {len(big)} → 보통주 {len(ok)} · 과거 1,000억$↑(원본) {len(past)} → 받을 대형주 {len(S)}(봉인이라 뺀 대형주 {len((ok | set(past)) & seal)}) · ETF {len(F)}", flush=True)
    if a.max: S, F, us = S[:a.max], F[:a.max], us[:a.max]
    out, why = {}, {}
    with ThreadPoolExecutor(3) as ex:
        for k, (t, o, w) in enumerate(ex.map(bars, [(t, True) for t in S] + [(t, False) for t in F])):
            if o: out[t] = o
            else: why[t] = w
            if k % 200 == 199: print(f"  일봉 {k + 1} · {time.time() - t0:.0f}초", flush=True)
        T = sorted(set(us) | set(S)); P, bad = {}, {}
        for k, (t, e, w) in enumerate(ex.map(eps, T)):
            P[t] = e
            if w: bad[t] = w
            if k % 200 == 199: print(f"  EPS {k + 1} · {time.time() - t0:.0f}초", flush=True)
    n = [len(v) for v in P.values()]; f = sorted(v[-1][0] if v[0][0] > v[-1][0] else v[0][0] for v in P.values() if v); print("일봉", len(out), "· 실패", dict(list(why.items())[:20]))
    print(f"EPS 종목 {sum(x > 0 for x in n)}/{len(T)} · 분기 수 중앙 {np.median(n):.0f} · 가장 이른 발표일 사분위 {[f[int(len(f) * q)] for q in (0, .25, .5, .75)] if f else None} · 오류 {len(bad)} {list(bad.items())[:3]}")
    print("배당 있는 종목", sum(o["df"]["Div"].gt(0).any() for o in out.values()), "· 주식 수 있는 대형주", sum(bool(out[t]["sh"]) for t in S if t in out), "/", len(S))
    if not a.max and (sum(x > 0 for x in n) < .7 * len(T) or len(out) < .9 * (len(S) + len(F))): raise SystemExit("자료가 모자라 멈춤")
    pickle.dump({"stocks": {t: out[t] for t in S if t in out}, "etf": {t: out[t] for t in F if t in out}, "eps": P, "seal_n": len(seal)}, open(os.path.join(a.out, "long.pkl"), "wb"), protocol=4)
    print("걸린 시간", round(time.time() - t0), "초 · 파일", round(os.path.getsize(os.path.join(a.out, "long.pkl")) / 1048576), "MB")


if __name__ == "__main__": main()
