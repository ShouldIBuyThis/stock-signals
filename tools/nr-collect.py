#!/usr/bin/env python3
"""국장 단타 · 우량 배당주 연구 ① 자료 수집(CI 전용 · 읽기 전용 · 수익률은 계산하지 않는다).

야후 공개 자료만 쓴다. 원장·signals.json은 건드리지 않는다. 마지막 봉은 2026-12-24.
사용: python tools/nr-collect.py --part kr|us --out /tmp/nr [--max 0]
  kr: 코스피·코스닥 전 종목(우선주 포함) 일봉·배당·분할 + 업종 + 큰 종목 주식 수 + 국장 ETF + 60분봉(2년)·5분봉(60일)
  us: 지금 시총 50억 달러 이상 + 배당 ETF 일봉·배당·분할(2003~) + 업종 + 주식 수
"""
import argparse, os, pickle, re, sys, time, warnings
from concurrent.futures import ThreadPoolExecutor
warnings.filterwarnings("ignore")
import numpy as np, pandas as pd, yfinance as yf
from yfinance.const import EQUITY_SCREENER_EQ_MAP as MAP

E, START, END, T0 = yf.EquityQuery, "2003-01-01", "2026-12-25", time.time()
KR_ETF = """069500 229200 122630 233740 114800 251340 252670 102110 091160 091170 091180 091220 091230 117460 117680 117700 102960 102970 139220 139230 139250 139260 139270 140700 140710 143860 157490
227540 228790 228800 228810 244580 266360 266370 266390 266410 305720 305540 364970 364980 381170 381180 279530 161510 210780 211560 266160 270800 325020 322410 104530 251590 278530 133690 379800
123320 267770 243880 225040 204480 409820 232080 278240 243890 412570 462330 449450 463250 471990 487240 466920 445290 455850 396500 442320 434730 0080G0""".split()
US_ETF = "SCHD VYM HDV DVY SDY NOBL VIG SPY QQQ QLD TQQQ XLF XLP XLU XLV XLE XLK XLI IWD IWF VTV VUG RSP DIA SMH BIL SHV".split() + ["^VXN", "^IRX", "^NDX", "^GSPC", "KRW=X", "^KS11", "^KQ11"]
BAD = re.compile(r"warrant|\bright|\bunit|acquisition|\bspac\b|스팩|기업인수|\bnote|debenture|\bfund\b|\betn\b|\betf\b|reit.*warrant|special purpose|SPAC", re.I)
say = lambda *a: print(*a, f"· {time.time() - T0:.0f}초", flush=True)


def tr(f, n=4):
    for k in range(n):
        try: return f()
        except Exception as e: err = str(e)[:100]; time.sleep(8 * (k + 1) if "Many" in err or "429" in err else 1.5 + 2 * k)
    return err


def screen(q):
    out, off = [], 0
    while True:
        r = tr(lambda: yf.screen(q, offset=off, size=250, sortField="ticker", sortAsc=True)); time.sleep(.25)
        if isinstance(r, str): raise SystemExit(f"명단 실패 {r}")
        L = r.get("quotes") or []; out += L; off += len(L)
        if not L or off >= (r.get("total") or 0): return out


def industries(ex):
    """업종은 종목마다 묻지 않고 업종별 명단으로 받는다. 지금 분류뿐이라 과거에도 같다고 본다(한계로 적는다)."""
    g = MAP["industry"]; g = sorted({x for v in g.values() for x in v}) if isinstance(g, dict) else sorted(g); o = {}
    for z in g:
        r = tr(lambda: screen(E("and", [E("or", [E("eq", ["exchange", e]) for e in ex]), E("eq", ["industry", z])])))
        if isinstance(r, str): say("업종 실패", z, r); continue
        for x in r: o[x["symbol"]] = z
    return o


def daily(t, start=START):
    d = tr(lambda: yf.Ticker(t).history(start=start, end=END, interval="1d", auto_adjust=False)); time.sleep(.15)
    if not isinstance(d, pd.DataFrame) or not len(d): return t, None
    d = d[(d["Close"] > 0) & d["Close"].notna()]
    if len(d) < 60: return t, None
    i = d.index; f = d[["Open", "High", "Low", "Close", "Volume"]].to_numpy(np.float64).astype(np.float32)
    dv, sp = d.get("Dividends"), d.get("Stock Splits")
    return t, {"d": (i.year * 10000 + i.month * 100 + i.day).to_numpy(np.int32), "x": f, "div": [(int(a.strftime("%Y%m%d")), float(v)) for a, v in dv.items() if v > 0] if dv is not None else [], "spl": [(int(a.strftime("%Y%m%d")), float(v)) for a, v in sp.items() if v > 0] if sp is not None else []}


def shares(t):
    s = tr(lambda: yf.Ticker(t).get_shares_full(start="2005-01-01"), 2); time.sleep(.15)
    return t, [] if s is None or isinstance(s, str) else [(int(a.strftime("%Y%m%d")), float(v)) for a, v in s.items() if v == v and v > 0]


def intra(a):
    t, iv, p = a; d = tr(lambda: yf.Ticker(t).history(period=p, interval=iv, auto_adjust=False, prepost=False), 3); time.sleep(.15)
    if not isinstance(d, pd.DataFrame) or not len(d): return t, iv, None
    d = d[d["Close"].notna() & (d["Close"] > 0)]; i = d.index.tz_convert("Asia/Seoul"); k = i.strftime("%Y%m%d").astype(int) <= 20261224
    return t, iv, {"d": i.strftime("%Y%m%d").astype(np.int32).to_numpy()[k], "m": (i.hour * 60 + i.minute).to_numpy(np.int16)[k], "x": d[["Open", "High", "Low", "Close", "Volume"]].to_numpy(np.float64).astype(np.float32)[k]}


def many(f, jobs, n=4, tag=""):
    out = []
    with ThreadPoolExecutor(n) as ex:
        for k, r in enumerate(ex.map(f, jobs)):
            out.append(r)
            if k % 400 == 399: say(f"  {tag} {k + 1}/{len(jobs)}")
    return out


def turnover(o): x = o["x"].astype(float); return x[:, 3] * x[:, 4]


def main():
    ap = argparse.ArgumentParser(); ap.add_argument("--part", required=True); ap.add_argument("--out", required=True); ap.add_argument("--max", type=int, default=0); a = ap.parse_args(); os.makedirs(a.out, exist_ok=True); kr = a.part == "kr"
    ex = ["KSC", "KOE"] if kr else ["NYQ", "NMS", "NGM"]; Q = [E("eq", ["exchange", e]) for e in ex]
    L = [x for q in Q for x in screen(q if kr else E("and", [q, E("gt", ["intradaymarketcap", 5e9])]))]; info = {}
    for x in L:
        n = x.get("longName") or x.get("shortName") or ""
        if x.get("quoteType") != "EQUITY" or BAD.search(n) or BAD.search(x.get("shortName") or ""): continue
        if not kr and re.search(r"-(P|W|U|R|WT|UN|RI)|\.", x["symbol"]) and x["symbol"] not in ("BRK-B",): continue
        info[x["symbol"]] = {"name": n, "short": x.get("shortName") or "", "cap": x.get("marketCap"), "px": x.get("regularMarketPrice"), "yld": x.get("dividendYield")}
    say(a.part, "명단", len(L), "→ 쓸 종목", len(info)); ind = industries(ex); say("업종 있음", sum(t in ind for t in info), "/", len(info), "· 업종 수", len(set(ind.values())))
    T = sorted(info)[: a.max or None]; ETF = [t + ".KS" for t in KR_ETF] if kr else US_ETF
    D = {t: o for t, o in many(daily, T + ETF, 4, "일봉") if o}; say("일봉 받음", len(D), "/", len(T) + len(ETF), "· 실패 ETF", [t for t in ETF if t not in D]); first = pd.Series([o["d"][0] // 10000 for o in D.values()]).value_counts().sort_index(); print("  첫 해", first.to_dict())
    # 주식 수: 어느 해 말에든 (그날 값 × 지금 주식 수) 어림 시총이 그 시장 상위였던 종목만 — 지금 큰 종목만 고르지 않는다
    big = set(); n = 450 if kr else 700
    for y in range(2004, 2027):
        v = []
        for t in T:
            o, i = D.get(t), info[t]
            if not o or not i["cap"] or not i["px"]: continue
            k = np.searchsorted(o["d"], y * 10000 + 1231, side="right") - 1
            if k >= 0 and o["d"][k] // 10000 == y: v.append((float(o["x"][k, 3]) * i["cap"] / i["px"], t))
        big |= {t for _, t in sorted(v, reverse=True)[:n]}
    S = dict(many(shares, sorted(big), 4, "주식 수")); say("주식 수 대상", len(big), "· 받음", sum(bool(v) for v in S.values())); z = sorted(v[0][0] for v in S.values() if v); print("  시작 사분위", [z[int(len(z) * q)] for q in (0, .25, .5, .75)] if z else None)
    out = {"info": info, "ind": ind, "day": D, "sh": S, "etf": [t for t in ETF if t in D]}
    if kr:
        # 분봉 대상: 2024년 뒤 어느 날이든 거래대금 상위 60위 안이었거나, 거래대금 100억↑이면서 20일 평균의 3배였던 종목(그날 자료로 정해지는 조건)
        rows = [(t, o["d"][j], v[j], v[j] / m[j] if m[j] > 0 else 0) for t, o in D.items() if t in info for v in [turnover(o)] for m in [pd.Series(v).shift(1).rolling(20, min_periods=10).mean().to_numpy()] for j in np.where((o["d"] >= 20231227) & (v >= 1e10))[0]]
        R = pd.DataFrame(rows, columns=["t", "d", "v", "r"]); R["k"] = R.groupby("d")["v"].rank(ascending=False); W = R[(R.k <= 60) | (R.r >= 3)]; h = W.t.value_counts(); T60 = sorted(set(h.index[h >= 1])); T5 = sorted(set(W[W.d >= 20261001].t)); say("60분봉 대상", len(T60), "· 5분봉 대상", len(T5))
        X = T60 + out["etf"]; r = many(intra, [(t, "60m", "730d") for t in X] + [(t, "5m", "60d") for t in T5 + out["etf"]], 4, "분봉"); out["h60"] = {t: o for t, v, o in r if v == "60m" and o}; out["m5"] = {t: o for t, v, o in r if v == "5m" and o}; say("60분봉", len(out["h60"]), "· 5분봉", len(out["m5"]))
    p = os.path.join(a.out, f"{a.part}.pkl"); pickle.dump(out, open(p, "wb"), protocol=4); say("파일", round(os.path.getsize(p) / 1048576), "MB")
    if len(D) < .85 * len(T): raise SystemExit("일봉이 모자라 멈춤")


if __name__ == "__main__": main()
