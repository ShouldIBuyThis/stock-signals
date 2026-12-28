#!/usr/bin/env python3
"""자율 연구 ② 확인용 옛 자료 — 미국 2001-06~2006-12 신호표와 시장·업종 ETF 가격(CI 전용 · 읽기 전용 · 수익률을 계산하지 않는다).

기준: docs/2026-12-28-free-research-prereg.md §2 확인 ㉯. 종목 순서는 앞 연구와 같은 이름 해시 순위, 신호는 tools/ix-build.py 그대로.
이 기간의 실적 발표일과 주식 수는 받지 않는다(실적 때문에 신호를 막는 규칙은 적용되지 않는다).
사용: python tools/fr-old.py --out /tmp/fr [--n 3000] [--jobs 4] · --px /tmp/fr (ETF 가격만)
"""
import argparse
import importlib.util
import os
import pickle
import sys
import time
from concurrent.futures import ThreadPoolExecutor

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
import numpy as np
import pandas as pd
import yfinance as yf


def mod(n, f): sp = importlib.util.spec_from_file_location(n, os.path.join(ROOT, "tools", f)); m = importlib.util.module_from_spec(sp); sys.modules[n] = m; sp.loader.exec_module(m); return m


PX = "QQQ SPY IWM DIA QLD TQQQ SSO UPRO SMH SOXX SOXL XLK XLF XLV XLE XLI XLY XLP XLU XLB XLRE XLC SHY IEF TLT BIL GLD SCHD EWJ EWG EWU EWC EWA EWH EWT EWY ^IRX ^VXN ^VIX ^NDX ^GSPC 069500.KS 102110.KS 229200.KS 122630.KS 233740.KS 091160.KS ^KS11 ^KQ11".split()


def px(out):
    P = {}
    for t in PX:
        for k in range(3):
            try: d = yf.Ticker(t).history(start="1990-01-01", end="2026-12-25", interval="1d", auto_adjust=True)
            except Exception as e: d = None; print(t, str(e)[:80])
            if d is not None and len(d) > 200: break
            time.sleep(4)
        if d is None or not len(d): print("없음", t); continue
        d = d[(d["Close"] > 0) & (d["Open"] > 0)]; P[t] = {"day": np.array([int(i.strftime("%Y%m%d")) for i in d.index]), "O": d["Open"].to_numpy(float), "C": d["Close"].to_numpy(float), "H": d["High"].to_numpy(float), "L": d["Low"].to_numpy(float)}; print(t, len(d), P[t]["day"][0], P[t]["day"][-1]); time.sleep(.3)
    pickle.dump(P, open(os.path.join(out, "px.pkl"), "wb"), protocol=4)


def main():
    ap = argparse.ArgumentParser(); ap.add_argument("--out"); ap.add_argument("--px"); ap.add_argument("--n", type=int, default=3000); ap.add_argument("--jobs", type=int, default=4); a = ap.parse_args()
    if a.px: os.makedirs(a.px, exist_ok=True); return px(a.px)
    os.makedirs(a.out, exist_ok=True); t0 = time.time(); C = mod("sfc", "sf-collect.py"); C.START, C.END, C.D16 = "1999-06-01", "2007-01-01", "2001-06-01"; watch = {t: (n, c) for c, g in C.M.WATCHLIST.items() for t, n in g.items()}; etf = set(C.ETF_US) | set(C.ETF_KR)
    L = [x for e in ("NYQ", "NMS", "NGM", "NCM", "ASE") for x in C.listing(e)]; c = sorted({x[0]: x[1] for x in L if C.common(*x) and x[0] not in watch and x[0] not in etf and x[0] not in C.LEV}.items(), key=lambda x: C.h01(x[0])); C.sectors()
    jobs = c[:a.n] + [(t, n) for t, (n, _) in watch.items() if C.mkt(t) == "US" and t not in C.LEV]; print("후보", len(c), "→ 물어볼 종목", len(jobs), flush=True)
    def one(j):
        t, n = j; time.sleep(.15); d = C.hist(t)
        if not isinstance(d, pd.DataFrame): return t, None, "일봉 없음"
        d = d[(d["Close"] > 0) & d["Close"].notna()]
        if len(d) < 400: return t, None, "봉 부족"
        if not C.liquid(d, "US"): return t, None, "거래대금 미달"
        return t, {"t": t, "name": n, "grp": "주식", "df": d[["Open", "High", "Low", "Close", "Volume"]].astype(np.float32), "splits": [(str(i)[:10], float(x)) for i, x in d.get("Stock Splits", pd.Series(dtype=float)).items() if x and x > 0], "sh": [], "sector": C.SEC.get(t), "earn": [], "watch": watch[t][1] if t in watch else None, "lev": 1, "div": [], "role": "관심" if t in watch else "새 종목"}, None
    out, why = {}, {}
    with ThreadPoolExecutor(6) as ex:
        for k, (t, o, w) in enumerate(ex.map(one, jobs)):
            if o: out[t] = o
            else: why[w] = why.get(w, 0) + 1
            if k % 400 == 399: print(f"  {k + 1}/{len(jobs)} · 받은 것 {len(out)} · {time.time() - t0:.0f}초", flush=True)
    print("받은 종목", len(out), "· 뺀 이유", why, f"· {time.time() - t0:.0f}초", flush=True); ext = {}
    for s in ("QQQ", "SPY", "^VXN", "069500.KS"):
        d = C.hist(s)
        if not isinstance(d, pd.DataFrame) or not len(d): print("기준 없음", s, "— 이 기간 가격이 없다(미국 신호표만 만든다)"); continue
        ext[s] = d[["Open", "High", "Low", "Close", "Volume"]].astype(float); print("기준", s, len(d), str(d.index[0])[:10], str(d.index[-1])[:10])
    if not all(s in ext for s in ("QQQ", "SPY", "^VXN")): raise SystemExit("미국 기준 자료가 없어 멈춤")
    if len(out) < 150: raise SystemExit("자료가 모자라 멈춤")
    IB = mod("ixb", "ix-build.py"); IB.D0X = ("2001-06-01", "2001-03-01"); tmp = os.path.join(a.out, "_tmp"); os.makedirs(tmp, exist_ok=True)
    T = IB.run({"stocks": out, "ext": ext}, a.jobs, tmp, True)
    pickle.dump(T, open(os.path.join(a.out, "old.pkl"), "wb"), protocol=4); os.rmdir(tmp); print("파일", round(os.path.getsize(os.path.join(a.out, "old.pkl")) / 1048576), "MB ·", round(time.time() - t0), "초")


if __name__ == "__main__": main()
