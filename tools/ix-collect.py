#!/usr/bin/env python3
"""교집합 매매 로봇 연구 ① 자료 수집(CI 전용 · 읽기 전용 · 수익률은 계산하지 않는다).

기준: docs/2026-12-28-intersection-robot-prereg.md §2. 앞 연구가 한 번도 받지 않은 새 종목(이름 해시 순위 미국 1450~, 한국 1200~)과
시가총액 상위 종목 모음(당시 상위 10·30·50위를 세기 위한 것), ETF·레버리지를 2005-06부터 받는다. 배당을 함께 저장한다.
수집 방법·거름·종목 순서는 앞 연구 tools/sf-collect.py 것을 그대로 부른다.
사용: python tools/ix-collect.py --out /tmp/ix [--us 900 --kr 800] [--few 0]
"""
import argparse
import importlib.util
import os
import pickle
import sys
import time
from concurrent.futures import ThreadPoolExecutor

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
_sp = importlib.util.spec_from_file_location("sfc", os.path.join(ROOT, "tools/sf-collect.py")); C = importlib.util.module_from_spec(_sp); sys.modules["sfc"] = C; _sp.loader.exec_module(C)
import numpy as np
import pandas as pd
import yfinance as yf

US0, KR0 = 1450, 1200                               # 앞 연구가 받았거나 봉인한 순위의 바로 다음부터
POOL = {"US": 3e10, "KR": 1e12}                     # 지금 시가총액 300억 달러 / 1조 원 이상
DIV = {}


def main():
    ap = argparse.ArgumentParser(); ap.add_argument("--out", required=True); ap.add_argument("--us", type=int, default=900); ap.add_argument("--kr", type=int, default=800); ap.add_argument("--few", type=int, default=0); a = ap.parse_args()
    os.makedirs(a.out, exist_ok=True); t0 = time.time(); C.START, C.D16 = "2005-06-01", "2007-01-01"; h0 = C.hist
    def hist(t):
        d = h0(t)
        if isinstance(d, pd.DataFrame) and "Dividends" in d: v = d["Dividends"]; DIV[t] = [(i.strftime("%Y-%m-%d"), float(x)) for i, x in v[v > 0].items()]
        return d
    C.hist = hist; watch = {t: (n, c) for c, g in C.M.WATCHLIST.items() for t, n in g.items()}; etf = set(C.ETF_US) | set(C.ETF_KR)
    L = {"KR": [x for e in ("KSC", "KOE") for x in C.listing(e)], "US": [x for e in ("NYQ", "NMS", "NGM", "NCM", "ASE") for x in C.listing(e)]}; C.sectors(); E = yf.EquityQuery
    jobs, role = [], {}
    for m, n, k0, ex in (("US", a.us, US0, ("NYQ", "NMS", "NGM", "ASE")), ("KR", a.kr, KR0, ("KSC", "KOE"))):
        c = sorted({x[0]: x[1] for x in L[m] if C.common(*x) and x[0] not in watch and x[0] not in etf and x[0] not in C.LEV}.items(), key=lambda x: C.h01(x[0])); nm = {x[0]: x[1] for x in L[m] if C.common(*x)}; big = set()
        for e in ex: big |= C.pick(E("and", [E("eq", ["exchange", e]), E("gt", ["intradaymarketcap", POOL[m]])]))
        big = {t for t in big if t in nm and t not in C.SHELL}; new = [x for x in c[k0:k0 + n] if x[0] not in big]
        print(f"{m}: 보통주 후보 {len(c)} · 새 종목 순위 {k0}~{k0 + n} → {len(new)}개 · 시총 상위 모음 {len(big)}개", flush=True)
        for t, x in new: jobs.append((t, x, "주식")); role[t] = "새 종목"
        for t in sorted(big): jobs.append((t, nm[t], "주식")); role[t] = "상위"
    NOE = C.M.NO_EARNINGS_TICKERS
    for t, (n, c) in watch.items():
        if t in role: role[t] += "+관심"; continue
        g = "레버리지" if t in C.LEV else "일반" if t in NOE else "주식"; jobs.append((t, n, g)); role[t] = "관심"
    for t in sorted((etf | set(C.LEV)) - set(role)): jobs.append((t, "", "레버리지" if t in C.LEV else "일반")); role[t] = "상품"
    if a.few: jobs = [j for k, j in enumerate(jobs) if k % max(1, len(jobs) // a.few) == 0]
    ext = {}
    for s in ("QQQ", "SPY", "^VXN", "069500.KS"):
        d = hist(s)
        if not isinstance(d, pd.DataFrame): raise SystemExit(f"기준 자료 {s} 실패: {d}")
        ext[s] = d[["Open", "High", "Low", "Close", "Volume"]].astype(float); print("기준", s, len(d), str(d.index[0])[:10], str(d.index[-1])[:10])
    out, why = {}, {}
    with ThreadPoolExecutor(4) as ex:
        for k, (t, o, w) in enumerate(ex.map(C.one, jobs)):
            if o: out[t] = o
            else: why.setdefault(w if not str(w).startswith("일봉") else "일봉 없음", []).append(t)
            if k % 200 == 199: print(f"  {k + 1}/{len(jobs)} · 받은 것 {len(out)} · {time.time() - t0:.0f}초", flush=True)
    for t in [t for t, o in out.items() if o["grp"] != "주식" and t not in watch]:      # 상품 이름 대조 — 앞 연구와 같은 거름
        i = C.META.get(t) or {}; n, q = i.get("longName") or i.get("shortName") or "", i.get("instrumentType"); out[t]["name"] = n
        if q != "ETF" or (out[t]["grp"] == "레버리지") != bool(C.LEVWORD.search(n)): print(f"  상품 이름 불일치로 뺌: {t} {n}"); del out[t]
    for t, o in out.items(): o["watch"] = watch[t][1] if t in watch else None; o["lev"] = C.LEV.get(t, 1); o["div"] = DIV.get(t, []); o["role"] = role[t]; o["df"] = o["df"].astype(np.float32)
    pickle.dump({"stocks": out, "ext": ext}, open(os.path.join(a.out, "ix.pkl"), "wb"), protocol=4); c = {}
    for o in out.values(): k = (C.mkt(o["t"]), o["grp"], o["role"]); c[k] = c.get(k, 0) + 1
    print("받은 종목", len(out)); [print("  ", k, v) for k, v in sorted(c.items())]; print("뺀 이유", {k: len(v) for k, v in why.items()}); print("관심종목 중 빠진 것", [(t, w) for w, v in why.items() for t in v if t in watch])
    print("걸린 시간", round(time.time() - t0), "초 · 파일", round(os.path.getsize(os.path.join(a.out, 'ix.pkl')) / 1048576), "MB")
    if not a.few and len(out) < .55 * len(jobs): raise SystemExit("자료가 모자라 멈춤")


if __name__ == "__main__": main()
