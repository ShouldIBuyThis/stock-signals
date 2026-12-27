#!/usr/bin/env python3
"""자산운용 로봇 재설계 연구 ① 자료 수집(CI 전용 · 읽기 전용 · 수익률은 계산하지 않는다).

앞 연구 원본(2014-06~)에 없는 옛 구간과 다른 나라 업종 ETF를 받는다. 야후 일봉·배당·분할만 쓰고 원장·signals.json은 건드리지 않는다.
사용: python tools/ar-collect.py --out /tmp/ar [--only US,LEV]
"""
import argparse
import importlib.util
import os
import pickle
import sys
import time
from concurrent.futures import ThreadPoolExecutor

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, ROOT)


def mod(n, f):
    sp = importlib.util.spec_from_file_location(n, os.path.join(ROOT, "tools", f)); m = importlib.util.module_from_spec(sp); sys.modules[n] = m; sp.loader.exec_module(m); return m


IDX = "^NDX ^GSPC ^SOX ^VIX ^VXN ^IRX QQQ SPY IWM DIA RSP SMH SOXX FDN BIL SHV SHY IEF TLT GLD UUP".split()
JP = "1306.T 1321.T".split() + [f"{n}.T" for n in range(1617, 1634)]                                                       # TOPIX·닛케이 + TOPIX-17 업종
EU = ("EXSA.DE EXS1.DE " + " ".join(f"EXV{n}.DE" for n in range(1, 10)) + " " + " ".join(f"EXH{n}.DE" for n in range(1, 10)) + " EXI5.DE").split()   # STOXX 600 · 업종 19
CA = "XIU.TO XIC.TO XFN.TO XEG.TO XIT.TO XGD.TO XRE.TO XMA.TO XST.TO XUT.TO ZEB.TO ZUT.TO ZIN.TO".split()
FLEV = "HQU.TO HSU.TO HNU.TO HXU.TO 1570.T 1579.T 2036.T 1365.T LQQ.PA CL2.PA LVC.PA DBPG.DE 3QQQ.L QQQ3.L 3SEM.L 3USL.L".split()   # 다른 나라 레버리지
# BULZ·FNGU 상장 전 흉내용 재료 — 지금 구성종목이 아니라 상장 전에도 있던 큰 기술주 ETF·지수로만 맞춘다(종목을 뒤늦게 고르지 않는다)


def main():
    ap = argparse.ArgumentParser(); ap.add_argument("--out", required=True); ap.add_argument("--only", default=""); ap.add_argument("--start", default="1993-01-01"); ap.add_argument("--more", action="store_true"); a = ap.parse_args(); os.makedirs(a.out, exist_ok=True); t0 = time.time()
    P = mod("pfc", "pf-collect.py"); C = P.C; C.START = a.start; E = mod("ebl", "etf-bottom-lab.py"); U = E.universe()
    G = {"IDX": IDX, "US": sorted({t for t, x in U.items() if x["cls"] == "US1"} | set(C.ETF_US)), "LEV": sorted({t for t, x in U.items() if x["cls"] in ("USL", "KRL")} | set(C.LEV)), "KR": sorted({t for t, x in U.items() if x["cls"] == "KR1"} | set(C.ETF_KR)), "JP": JP, "EU": EU, "CA": CA, "FLEV": FLEV}
    if a.more:                                      # 두 번째 묶음: 빠진 테마 대표 ETF + 시장 폭(20일선 위 비율)용 미국 관심종목
        T = mod("opx", "opex-study.py").THEMES; h = {t for L in G.values() for t in L}; W = [t for g in C.M.WATCHLIST.values() for t in g if not t.endswith((".KS", ".KQ"))]; G = {"US": sorted({e for x in T for e in x["etf"]} - h), "WATCH": sorted(set(W) - set(C.LEV))}
    if a.only: G = {k: G[k] for k in a.only.split(",")}
    seen, jobs = set(), []
    for g, L in G.items():
        for t in L:
            if t not in seen: seen.add(t); jobs.append((g, t))
    out, why = {}, {}
    with ThreadPoolExecutor(3) as ex:
        for k, ((g, t), (_, o, e)) in enumerate(zip(jobs, ex.map(P.bars, [(t, False) for _, t in jobs]))):
            if o: o["g"] = g; i = C.META.get(t) or {}; o["name"] = i.get("longName") or i.get("shortName") or ""; o["base"] = (U.get(t) or {}).get("base"); o["cat"] = (U.get(t) or {}).get("cat"); o["lev"] = (U.get(t) or {}).get("lev") or C.LEV.get(t, 1); out[t] = o
            else: why[t] = str(e)[:50]
            if k % 100 == 99: print(f"  {k + 1}/{len(jobs)} · {time.time() - t0:.0f}초", flush=True)
    for g in G:
        T = [t for t in out if out[t]["g"] == g]; print(f"[{g}] 받음 {len(T)}/{len(G[g])} · " + " ".join(f"{t}:{str(out[t]['df'].index[0])[:7]}" for t in T))
    print("실패", why); bad = {t: int((~(o["df"][["Open", "High", "Low", "Close"]] > 0).all(axis=1)).sum()) for t, o in out.items()}; print("시·고·저·종가가 빈 날", {t: n for t, n in bad.items() if n})
    z = {t: int((o["df"]["Volume"] <= 0).sum()) for t, o in out.items() if t[0] != "^"}; print("거래량 0인 날(50일 넘는 것)", {t: n for t, n in z.items() if n > 50})
    j = {t: [(str(o["df"].index[i])[:10], round(float(v), 2)) for i, v in enumerate(o["df"]["Close"].pct_change().abs()) if v > (.6 if abs(o["lev"]) > 1 else .35)][:4] for t, o in out.items()}; print("하루 급변(확인용)", {t: v for t, v in j.items() if v and t[0] != "^"})
    pickle.dump(out, open(os.path.join(a.out, "etf.pkl"), "wb"), protocol=4); print("파일", round(os.path.getsize(os.path.join(a.out, "etf.pkl")) / 1048576), "MB ·", round(time.time() - t0), "초")


if __name__ == "__main__": main()
