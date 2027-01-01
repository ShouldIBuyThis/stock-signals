#!/usr/bin/env python3
"""손절 추가 연구 — 자료를 받을 수 있는지만 본다(수익률 계산 없음, 읽기 전용)."""
import io, re, time, urllib.request, zipfile, warnings
import pandas as pd
warnings.filterwarnings("ignore")
UA = {"User-Agent": "Mozilla/5.0 (research; read-only)"}
def get(u, n=None, t=40):
    try:
        with urllib.request.urlopen(urllib.request.Request(u, headers=UA), timeout=t) as r: return r.status, r.read(n) if n else r.read()
    except Exception as e: return str(e)[:120], b""
def text(b): return re.sub(r"\s+", " ", re.sub(r"<[^>]+>", " ", re.sub(r"(?s)<(script|style).*?</\1>", " ", b.decode("latin-1")))).strip()
B = "https://mba.tuck.dartmouth.edu/pages/faculty/ken.french/"
print("== French robots", *[repr(x)[:200] for x in get("https://mba.tuck.dartmouth.edu/robots.txt")])
for p in ("data_library.html", "Data_Library/det_100_port_sz_mom_daily.html", "Data_Library/changes_crsp.html", "Data_Library/det_49_ind_port.html"):
    s, b = get(B + p); t = text(b); print("==", p, s, len(b)); [print("   ", t[max(0, m.start() - 160):m.end() + 260]) for m in list(re.finditer(r"(?i)delist|copyright|permission|terms of use|cite", t))[:5]]
for f in ("25_Portfolios_ME_Prior_12_2_Daily_CSV.zip", "Portfolios_Formed_on_ME_Daily_CSV.zip", "49_Industry_Portfolios_daily_CSV.zip", "Portfolios_Formed_on_VAR_CSV.zip"):
    s, b = get(B + "ftp/" + f); print("==", f, s, len(b))
    if b:
        z = zipfile.ZipFile(io.BytesIO(b)); x = z.read(z.namelist()[0]).decode("latin-1").splitlines(); print("   ", x[:14], "…", x[-3:]); print("   표", [l.strip() for l in x if re.search(r"(?i)weighted|number of|average", l)][:8])
print("== 상장폐지 목록(GitHub 공개 CSV) 찾기")
s, b = get("https://api.github.com/search/repositories?q=quotelinks+delisted"); print(s, b[:900])
import yfinance as yf
D = "SIVBQ FRCB SBNY BBBYQ YELLQ WEWKQ RADCQ SUNEQ GTATQ LEHMQ WAMUQ SHLDQ JCPNQ CHKAQ HTZGQ LKCOY NKLAQ FSRNQ PRTYQ TUPBQ BIGGQ SAVEQ EXPRQ RIDEQ PTRAQ DNAQ LAZRQ CNKQ SPWRQ ENDPQ MNKKQ FTRCQ WLLQ DNRCQ OASPQ HK CBLAQ GNCIQ PIR TLRDQ SIVB SBNYL TWTR ATVI VMW SGEN CTXS XLNX 068270.KS 003620.KS 215600.KQ 950130.KQ 005620.KS 009410.KS 117930.KS 053870.KQ".split()
ok = {}
for k in range(0, len(D), 20):
    x = yf.download(D[k:k + 20], start="2000-01-01", auto_adjust=False, actions=True, progress=False, group_by="ticker", threads=True)
    for t in D[k:k + 20]:
        try: y = x[t].dropna(subset=["Close"]); ok[t] = (len(y), str(y.index[0])[:10], str(y.index[-1])[:10], round(float(y.Close.iloc[-1]), 4), round(float(y.Close.max()), 2)) if len(y) else None
        except Exception: ok[t] = None
print("== 야후에 남아 있는 망한·사라진 종목"); [print("  ", t, v) for t, v in ok.items() if v]; print("   없음:", " ".join(t for t, v in ok.items() if not v))
t0 = time.time(); q = "AAPL KO JNJ XOM O SPY QQQ TLT SOXL TQQQ NVDA TSLA 005930.KS 069500.KS 122630.KS 105560.KS 000660.KS 035420.KS 360750.KS 247540.KQ".split(); x = yf.download(q, start="2005-01-01", auto_adjust=False, actions=True, progress=False, group_by="ticker", threads=True)
print("== 배당", round(time.time() - t0, 1), "초"); [print("  ", t, len(x[t].dropna(subset=["Close"])), "배당", int((x[t]["Dividends"] > 0).sum()), "분할", int((x[t]["Stock Splits"] > 0).sum()), list(x[t]["Dividends"][x[t]["Dividends"] > 0].tail(2).round(3))) for t in q]
