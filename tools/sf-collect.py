#!/usr/bin/env python3
"""강한매수 실패 연구 ① 자료 수집(CI 전용 · 읽기 전용 · 수익률은 계산하지 않는다).

기준: docs/2026-12-27-strongbuy-fail-prereg.md. 야후 일봉·주식 수·업종·실적 발표일을 받아 --out 폴더에 저장한다.
다음 단계(sf-build.py)는 이 폴더만 읽는다 — 야후를 다시 부르지 않는다. 원장·signals.json은 건드리지 않는다.
사용: python tools/sf-collect.py --out /tmp/sf-data [--us 700 --kr 600]
"""
import argparse
import hashlib
import json
import os
import pickle
import re
import sys
import time
from concurrent.futures import ThreadPoolExecutor

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, ROOT)
import numpy as np
import pandas as pd
import yfinance as yf
import main as M

D16 = "2016-01-01"
START, END = "2014-06-01", "2026-12-25"        # END는 포함하지 않는다 → 마지막 봉 12-24
LIQ = {"US": 5e6, "KR": 1e9}

# 상품 묶음 — 결과를 보기 전에 고정. 인버스는 방향이 반대라 넣지 않는다.
ETF_US = """SPY IWM DIA XLK XLF XLE XLV XLI XLP XLY XLU XLB XLRE XLC SMH SOXX IBB XBI KRE KBE XHB ITB XRT XOP OIH XME GDX GDXJ SIL
EEM EFA FXI EWZ EWJ INDA EWT EWY VGK TLT IEF HYG LQD SLV GLD USO UNG DBA VNQ ARKK TAN ICLN LIT URA COPX JETS ITA PPA KWEB HACK CIBR SKYY IGV
BOTZ MTUM QUAL SCHD VUG VTV IWF IWD IWO MDY RSP""".split()
ETF_KR = """069500.KS 102110.KS 229200.KS 091160.KS 091170.KS 091180.KS 091220.KS 091230.KS 117460.KS 117680.KS 117700.KS 102960.KS 102970.KS 139220.KS 139230.KS
139250.KS 139260.KS 139270.KS 140700.KS 140710.KS 143860.KS 157490.KS 227540.KS 228790.KS 228800.KS 228810.KS 244580.KS 266360.KS 266370.KS 266390.KS 266410.KS
305720.KS 305540.KS 364970.KS 364980.KS 381170.KS 381180.KS 133690.KS 360750.KS 379800.KS 379810.KS 132030.KS 099140.KS 192090.KS 241180.KS 195930.KS""".split()
LEV = {**{t: 3 for t in """TQQQ SOXL UPRO SPXL UDOW TNA URTY MIDU TECL FAS LABU DFEN NAIL DPST CURE RETL DRN YINN EDC EURL KORU TPOR UTSL WANT PILL HIBL WEBL DUSL
FNGU BULZ GDXU TMF""".split()},
       **{t: 2 for t in """QLD SSO DDM UWM MVV ROM UYG DIG UCC UPW UYM RXL USD AGQ UGL UCO BOIL NUGT JNUG ERX GUSH BRZU INDL CHAU CWEB UBT
122630.KS 233740.KS 123320.KS 267770.KS 243880.KS 225040.KS 204480.KS 409820.KS""".split()}}
LEVWORD = re.compile(r"lever|2x|3x|ultra|bull|레버리지|\b2X|\b3X", re.I)
BADNAME = re.compile(r"warrant|\bright(s)?\b|\bunit(s)?\b|preferred|depositary shares? representing|acquisition corp|acquisition company|acquisition limited|acquisition inc|"
                     r"\bspac\b|special purpose|스팩|기업인수|\bnotes?\b|debenture|\bfund\b|\btrust units|closed.end|\betn\b", re.I)


def mkt(t): return "KR" if t.endswith((".KS", ".KQ")) else "US"
def h01(t): return hashlib.sha1(("sf-2026-12-27|" + t).encode()).hexdigest()


def listing(ex):
    out, off, total = [], 0, None
    while True:
        r = None
        for k in range(4):
            try: r = yf.screen(yf.EquityQuery("eq", ["exchange", ex]), offset=off, size=250, sortField="ticker", sortAsc=True); break
            except Exception as e: err = str(e)[:120]; time.sleep(4 * (k + 1))
        if r is None: raise SystemExit(f"명단 {ex} offset {off} 실패: {err}")
        total = r.get("total", total); L = r.get("quotes") or []
        if not L: break
        out += [(x["symbol"], x.get("longName") or x.get("shortName") or "", x.get("quoteType")) for x in L if x.get("symbol")]
        off += len(L)
        if total is not None and off >= total: break
        time.sleep(0.3)
    print(f"명단 {ex}: {len(out)}/{total}")
    return out


def pick(q):
    """종목 찾기 화면의 조건 검색 — 맞는 종목 코드만."""
    out, off = set(), 0
    while True:
        r = None
        for k in range(4):
            try: r = yf.screen(q, offset=off, size=250, sortField="ticker", sortAsc=True); break
            except Exception as e: err = str(e)[:120]; time.sleep(4 * (k + 1))
        if r is None: raise SystemExit(f"업종 명단 실패: {err}")
        L = r.get("quotes") or []; out |= {x["symbol"] for x in L if x.get("symbol")}; off += len(L); time.sleep(0.3)
        if not L or off >= (r.get("total") or 0): return out


SECTORS = ["Basic Materials", "Communication Services", "Consumer Cyclical", "Consumer Defensive", "Energy", "Financial Services", "Healthcare", "Industrials", "Real Estate", "Technology", "Utilities"]
SEC, SHELL = {}, set()


def sectors():
    """업종은 종목마다 따로 묻지 않고 업종별 명단으로 한 번에 받는다(종목별 요청은 야후가 401로 거절했다)."""
    E = yf.EquityQuery
    for ex in ("KSC", "KOE", "NYQ", "NMS", "NGM", "NCM", "ASE"):
        for z in SECTORS:
            for t in pick(E("and", [E("eq", ["exchange", ex]), E("eq", ["sector", z])])): SEC[t] = z
        if ex[0] != "K": SHELL.update(pick(E("and", [E("eq", ["exchange", ex]), E("eq", ["industry", "Shell Companies"])])))
    print("업종 받음", len(SEC), "· 스팩", len(SHELL))


def common(sym, name, qt):
    """보통주만. 우선주·신주인수권·유닛·스팩·펀드는 뺀다(이름과 코드 규칙)."""
    if qt != "EQUITY" or not name or BADNAME.search(name): return False
    if mkt(sym) == "KR":
        code = sym[:6]
        return bool(re.fullmatch(r"\d{5}0|\d{4}[A-Z]0", code))          # 끝자리 0 = 보통주
    if re.search(r"-(P|W|U|R|WT|UN|RI)", sym) or "." in sym: return False
    return not (len(sym) == 5 and sym[-1] in "WRUPONMLZ" and "-" not in sym)


META, WATCH = {}, {t for g in M.WATCHLIST.values() for t in g}


def hist(t):
    """야후 일봉(분할 반영 · 배당 미조정). 한도 응답이면 기다렸다 최대 4번만 다시."""
    err = None
    for k in range(4):
        try:
            k_ = yf.Ticker(t); d = k_.history(start=START, end=END, interval="1d", auto_adjust=False)
            if d is not None and len(d): META[t] = k_.get_history_metadata() or {}; return d
            err = "빈 응답"
        except Exception as e: err = str(e)[:100]
        time.sleep(3 * (k + 1) ** 2 if "Many" in str(err) or "429" in str(err) else 1 + k)
        if err == "빈 응답" and k >= 1: break
    return err


def liquid(d, m):
    tv = (d["Close"] * d["Volume"]).rolling(60, min_periods=60).median()
    return bool((tv[tv.index >= pd.Timestamp(D16, tz=tv.index.tz)] >= LIQ[m]).any())


def one(a):
    t, name, grp = a; time.sleep(0.4)
    if t in SHELL: return t, None, "스팩"
    m = mkt(t); d = hist(t)
    if not isinstance(d, pd.DataFrame): return t, None, f"일봉 {d}"
    d = d[(d["Close"] > 0) & d["Close"].notna()]
    if len(d) < 150: return t, None, "봉 부족"
    if not liquid(d, m): return t, None, "거래대금 미달"
    o = {"t": t, "name": name, "grp": grp, "df": d[["Open", "High", "Low", "Close", "Volume"]].astype(float), "splits": [(str(i)[:10], float(x)) for i, x in d.get("Stock Splits", pd.Series(dtype=float)).items() if x and x > 0]}
    tk = yf.Ticker(t)
    if grp == "주식":
        try:
            s = tk.get_shares_full(start="2005-01-01" if D16 < "2016" else "2010-01-01")
            o["sh"] = [] if s is None else [(str(i)[:10], float(x)) for i, x in s.items() if x == x and x > 0]
        except Exception as e: o["sh"] = []; o["sh_err"] = str(e)[:60]
        o["sector"] = SEC.get(t)
        o["earn"] = []
        if t not in M.NO_EARNINGS_TICKERS and (m == "US" or t in WATCH):   # 새 한국 종목은 발표일 자료가 없다(394종목 확인) → 묻지 않는다
            try:
                e = tk.get_earnings_dates(limit=100 if D16 < "2016" else 60)
                for ix in ([] if e is None else e.index):
                    ed = M._event_date(ix)
                    if ed and ("2006-01-01" if D16 < "2016" else "2015-12-01") <= ed <= "2027-01-31": o["earn"].append((ed, M._timing_from_timestamp(ix)))
            except Exception as e: o["earn_err"] = str(e)[:60]
    return t, o, None


def main():
    ap = argparse.ArgumentParser(); ap.add_argument("--out", required=True); ap.add_argument("--us", type=int, default=700); ap.add_argument("--kr", type=int, default=600)
    ap.add_argument("--fresh", action="store_true", help="앞 연구가 받은 이름 다음 순서의 새 종목만(스윙 로봇 최종 검증용 · 2005-06부터)"); a = ap.parse_args()
    global START, D16
    if a.fresh: START, D16 = "2005-06-01", "2007-01-01"
    os.makedirs(a.out, exist_ok=True); t0 = time.time()
    watch = {t: (n, c) for c, g in M.WATCHLIST.items() for t, n in g.items()}
    etf = set(ETF_US) | set(ETF_KR); names = {}
    L = {"KR": [x for e in ("KSC", "KOE") for x in listing(e)], "US": [x for e in ("NYQ", "NMS", "NGM", "NCM", "ASE") for x in listing(e)]}
    jobs = []
    for m, n in (("US", a.us), ("KR", a.kr)):
        c = sorted({x[0]: x[1] for x in L[m] if common(*x)}.items()); c = [x for x in c if x[0] not in watch and x[0] not in etf and x[0] not in LEV]
        c.sort(key=lambda x: h01(x[0])); print(f"{m}: 보통주 후보 {len(c)} → 이름 해시 앞 {n}개"); k0 = {"US": 700, "KR": 600}[m] if a.fresh else 0; jobs += [(t, nm, "주식") for t, nm in c[k0:k0 + n]]
    W_ETF = {t for t in watch if t in M.NO_EARNINGS_TICKERS and t not in LEV}
    for t, (n, c) in watch.items():      # 새 종목 모음에서도 미국 관심종목은 시장폭 계산에만 쓴다
        jobs.append((t, n, "레버리지" if t in LEV else "일반" if t in W_ETF else "주식"))
    if a.fresh: jobs = [j for j in jobs if j[0] not in watch or mkt(j[0]) == "US"]
    else: jobs += [(t, "", "일반") for t in sorted(etf - set(watch))] + [(t, "", "레버리지") for t in sorted(set(LEV) - set(watch))]
    sectors()
    for m in ("US", "KR"):
        q = [t for t, _, g in jobs if g == "주식" and mkt(t) == m]; z = sum(t in SEC for t in q) / max(len(q), 1); print(f"{m} 업종 있음 {z:.0%}")
        if z < .7: raise SystemExit("업종 자료가 모자라 멈춤")
    ext = {}
    for s in ("QQQ", "^VXN", "069500.KS"):
        d = hist(s)
        if not isinstance(d, pd.DataFrame): raise SystemExit(f"기준 자료 {s} 실패: {d}")
        ext[s] = d[["Open", "High", "Low", "Close", "Volume"]].astype(float); print("기준", s, len(d), str(d.index[0])[:10], str(d.index[-1])[:10])
    out, why = {}, {}
    with ThreadPoolExecutor(3) as ex:
        for k, (t, o, w) in enumerate(ex.map(one, jobs)):
            if o: out[t] = o
            else: why.setdefault(w if not str(w).startswith("일봉") else "일봉 없음", []).append(t)
            if k % 200 == 199: print(f"  {k + 1}/{len(jobs)} · 받은 것 {len(out)} · {time.time() - t0:.0f}초", flush=True)
    # 레버리지·일반 이름 대조 — 목록과 이름이 어긋나면 뺀다(잘못 적은 코드 방지)
    chk = [t for t, o in out.items() if o["grp"] != "주식" and t not in watch]
    for t in chk:
        i = META.get(t) or {}; n, q = i.get("longName") or i.get("shortName") or "", i.get("instrumentType")
        out[t]["name"] = n; lev = bool(LEVWORD.search(n))
        if q != "ETF" or (out[t]["grp"] == "레버리지") != lev: print(f"  상품 이름 불일치로 뺌: {t} [{out[t]['grp']}] {n} {q}"); del out[t]
    for t, o in out.items(): o["watch"] = watch[t][1] if t in watch else None; o["lev"] = LEV.get(t, 1)
    pickle.dump({"stocks": out, "ext": ext}, open(os.path.join(a.out, "raw.pkl"), "wb"), protocol=4)
    c = {}
    for o in out.values(): k = (mkt(o["t"]), o["grp"], "관심" if o["watch"] else "새 종목"); c[k] = c.get(k, 0) + 1
    st = [o for o in out.values() if o["grp"] == "주식"]
    print("받은 종목", len(out), c); print("뺀 이유", {k: len(v) for k, v in why.items()}); print("관심종목 중 빠진 것", [(t, w) for w, v in why.items() for t in v if t in watch])
    for m in ("US", "KR"):
        S = [o for o in st if mkt(o["t"]) == m]; f = [o["sh"][0][0] for o in S if o.get("sh")]
        print(m, "주식", len(S), "· 주식 수 있음", len(f), "· 시작 중앙", sorted(f)[len(f) // 2] if f else None, "· 업종 있음", sum(bool(o.get("sector")) for o in S), "· 실적일 있음", sum(bool(o.get("earn")) for o in S))
    # 주식 수가 분할 전 수치 그대로인지(시가총액 계산용): 분할 전후 60일 중앙값의 비
    r = []
    for o in st:
        for d, f in o["splits"]:
            if d < "2016-01-01" or not (f >= 1.5 or f <= 0.67) or not o.get("sh"): continue
            x = np.array([(pd.Timestamp(i) - pd.Timestamp(d)).days for i, _ in o["sh"]]); y = np.array([v for _, v in o["sh"]]); b, c2 = y[(x < 0) & (x > -90)], y[(x > 5) & (x < 90)]
            if len(b) and len(c2): r.append(np.median(c2) / np.median(b) / f)
    if r: r = np.array(r); print(f"분할 {len(r)}건: 주식 수도 같은 배수로 바뀜 {np.mean(abs(np.log(r)) < .3):.0%} (= 당시 수치 그대로 제공)")
    print("걸린 시간", round(time.time() - t0), "초 · 파일", round(os.path.getsize(os.path.join(a.out, 'raw.pkl')) / 1048576), "MB")


if __name__ == "__main__": main()
