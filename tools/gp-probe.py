#!/usr/bin/env python3
"""황금신호 정밀도 연구 ⓪ 쓸 수 있는 자료 확인(CI 전용 · 읽기 전용 · 가격과 수익률을 출력하지 않는다) — 안 쓴 ETF 명단이 있는지, 시장 지표가 몇 년도부터 있는지."""
import collections
import importlib.util
import os

import yfinance as yf

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__))); sp = importlib.util.spec_from_file_location("sfc", os.path.join(ROOT, "tools/sf-collect.py")); C = importlib.util.module_from_spec(sp); sp.loader.exec_module(C)
print("yfinance", yf.__version__, "조회 종류", [x for x in dir(yf) if "Query" in x])
for cls in [x for x in ("ETFQuery", "FundQuery", "EquityQuery") if hasattr(yf, x)]:
    Q = getattr(yf, cls)
    for e in ("PCX", "BTS", "NMS", "NGM", "KSC"):
        try: r = yf.screen(Q("eq", ["exchange", e]), size=250); L = r.get("quotes") or []; print(cls, e, "전체", r.get("total"), dict(collections.Counter(x.get("quoteType") for x in L)), [x["symbol"] for x in L[:6]])
        except Exception as x: print(cls, e, "안 됨", str(x)[:120])
for t in "QQQ ^VXN ^VIX ^VIX9D ^VIX3M ^VIX6M ^SKEW ^VVIX ^OVX ^GVZ ^TNX ^IRX ^FVX DX-Y.NYB KRW=X HYG LQD IEF TLT SMH ^GSPC ^NDX RSP SPY ^KS11 ^KQ11 069500.KS CL=F HG=F GC=F ^CPC".split():
    try: d = yf.Ticker(t).history(start="1998-01-01", auto_adjust=False)["Close"].dropna(); g = d.index.to_series().diff().dt.days.max(); print(f"{t:10s} {len(d)}일 {str(d.index[0])[:10]}~{str(d.index[-1])[:10]} 가장 긴 빈 날 {g:.0f}")
    except Exception as x: print(t, "안 됨", str(x)[:80])
