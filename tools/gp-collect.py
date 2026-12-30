#!/usr/bin/env python3
"""황금신호 정밀도 연구 ① 봉인할 자료 수집(CI 전용 · 읽기 전용 · 수익률은 계산하지 않는다).

기준: docs/2026-12-30-gold-precision-prereg.md §2. 어떤 연구도 열지 않은 것만 받는다. 방법은 tools/ix-collect.py 그대로, 고르는 범위만 바꾼다.
  us   미국 보통주 이름 순위 3250~ 전부, 1999-06부터(2001-06~2026-12). 앞 연구가 시총 상위 모음으로 연 종목은 뺀다
  kr   한국 보통주 전부의 2001-06~2006-12만(2007년부터는 이미 열었다). 지수는 코스피(^KS11)로 대신한다
  etf  미국·한국 ETF 전체 명단에서 앞 연구가 쓴 상품을 뺀 것. 인버스·채권·커버드콜·버퍼·통화·변동성 상품은 이름으로 뺀다
사용: python tools/gp-collect.py --part us --out /tmp/gp
"""
import argparse
import hashlib
import os
import re
import sys
import time

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__))); P = os.path.join(ROOT, "tools/ix-collect.py"); S = open(P).read()
ap = argparse.ArgumentParser(); ap.add_argument("--part", required=True, choices=["us", "kr", "etf"]); ap.add_argument("--out", required=True); ap.add_argument("--few", default="0"); A = ap.parse_args()
OUTW = re.compile(r"inverse|short|bear\b|-1x|-2x|-3x|bond|treasur|t-bill|\bbill|money market|cash|munic|aggregate|duration|matur|\bterm\b|credit|loan|\bclo\b|floating|high yield|mortgage|\bmbs\b|tips\b|income|covered|premium|option|buffer|outcome|floor|barrier|hedged equity|volatil|\bvix|currenc|\bdollar|\byen\b|\beuro\b|autocall|target \d|allocation|"
                  r"인버스|곱버스|채권|국고채|국채|통안|단기|머니|금리|KOFR|SOFR|CD\b|커버드콜|회사채|은행채|금융채|전단채|특수채|종합채|크레딧|달러|엔선물|유로|위안|TDF|TRF|혼합|만기|버퍼|옵션|프리미엄|월배당|인컴|파킹", re.I)
ETFOLD = "EWJ EWG EWU EWC EWA EWH EWT EWY BIL SHY SCHD QLD".split()          # 앞 연구가 수익을 연 상품 가운데 목록 밖의 것


def mult(n):
    m = re.search(r"(\d(?:\.\d+)?)\s*x\b", n, re.I)
    return float(m.group(1)) if m and 1 < float(m.group(1)) <= 4 else 3. if re.search("ultrapro", n, re.I) else 2.


def etfs(yf, ex):
    out, off = {}, 0
    while True:
        r = None
        for k in range(4):
            try: r = yf.screen(yf.ETFQuery("eq", ["exchange", ex]), offset=off, size=250, sortField="ticker", sortAsc=True); break
            except Exception as e: err = str(e)[:100]; time.sleep(4 * (k + 1))
        if r is None: raise SystemExit(f"ETF 명단 {ex} 실패 {err}")
        L = r.get("quotes") or []; out.update({x["symbol"]: x.get("longName") or x.get("shortName") or "" for x in L if x.get("quoteType") == "ETF"}); off += len(L); time.sleep(.3)
        if not L or off >= (r.get("total") or 0): print("ETF 명단", ex, len(out)); return out


def patch(C):
    if A.part != "etf": return
    import yfinance as yf
    used = set(C.ETF_US) | set(C.ETF_KR) | set(C.LEV) | set(ETFOLD) | {t for g in C.M.WATCHLIST.values() for t in g}; h = lambda t: hashlib.sha1(("gp-2026-12-30|" + t).encode()).hexdigest(); us, kr = {}, etfs(yf, "KSC")
    for e in ("PCX", "BTS", "NGM"): us.update(etfs(yf, e))
    us = {t: n for t, n in us.items() if t not in used and n and not OUTW.search(n) and re.fullmatch(r"[A-Z]{2,5}", t)}; kr = {t: n for t, n in kr.items() if t not in used and n and not OUTW.search(n)}
    lev = lambda d: sorted((t for t in d if C.LEVWORD.search(d[t])), key=h); one = lambda d: sorted((t for t in d if not C.LEVWORD.search(d[t])), key=h); a, b, c, d = lev(us)[:350], lev(kr)[:120], one(us)[:1100], one(kr)[:500]
    print(f"안 쓴 ETF: 미국 일반 {len(one(us))}→{len(c)} · 레버리지 {len(lev(us))}→{len(a)} · 한국 일반 {len(one(kr))}→{len(d)} · 레버리지 {len(lev(kr))}→{len(b)}", flush=True)
    C.ETF_US, C.ETF_KR, C.LEV = c, d, {t: mult({**us, **kr}[t]) for t in a + b}


def start(C, hist):
    """받을 기간과 지수 대신값."""
    if A.part == "kr": C.START, C.END, C.D16 = "1999-06-01", "2007-04-10", "2001-06-01"
    else: C.START, C.D16 = "1999-06-01", "2001-06-01"
    return (lambda t: hist("^KS11" if t == "069500.KS" else t)) if A.part == "kr" else hist


R = [("C.hist = hist; watch =", "C.hist = START(C, hist); hist = C.hist; PATCH(C); watch ="), ("US0, KR0 = 1450, 1200", "US0, KR0 = 3250, 0"), ('"KR": 1e12}', '"KR": 1e18}'), ("for t in sorted(big): jobs.append(", "for t in []: jobs.append("), ("len(out) < .55 * len(jobs)", "len(out) < .08 * len(jobs)")]
if A.part != "etf": R.append(("for t in sorted((etf | set(C.LEV)) - set(role)): jobs.append(", "for t in []: jobs.append("))
for x, y in R: assert S.count(x) == 1, x; S = S.replace(x, y)
if __name__ == "__main__":
    n = {"us": ("9999", "0"), "kr": ("0", "9999"), "etf": ("0", "0")}[A.part]; sys.argv = [P, "--out", A.out, "--us", n[0], "--kr", n[1], "--few", A.few]
    exec(compile(S, P, "exec"), {"__name__": "__main__", "__file__": P, "PATCH": patch, "START": start})
