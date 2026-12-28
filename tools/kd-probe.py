"""국장 단타·우량 배당주·ETF 전환 연구에 쓸 야후 자료의 범위를 잰다 (CI 전용 · 읽기만 · 저장소 파일을 만들지 않는다)."""
import sys, time, warnings; warnings.filterwarnings("ignore")
import datetime as dt, numpy as np, pandas as pd, yfinance as yf
from concurrent.futures import ThreadPoolExecutor
KST = dt.timezone(dt.timedelta(hours=9)); T0 = time.time(); E = yf.EquityQuery
def tr(f, n=3):
    for k in range(n):
        try: return f()
        except Exception as e: err = e; time.sleep(2 + 3 * k)
    return f"실패 {type(err).__name__} {str(err)[:90]}"
def hist(t, **k): return tr(lambda: yf.Ticker(t).history(auto_adjust=False, **k))
print("== 지연", dt.datetime.now(KST).strftime("%m-%d %H:%M:%S"))
for t in ["069500.KS", "122630.KS", "005930.KS", "005387.KS", "000270.KS", "247540.KQ", "028300.KQ"]:
    d = hist(t, period="1d", interval="1m")
    if isinstance(d, str) or d is None or not len(d): print("  ", t, d if isinstance(d, str) else "빈 응답"); continue
    now = pd.Timestamp.now(tz="Asia/Seoul"); print(f"   {t} 마지막 1분봉 {d.index[-1].strftime('%m-%d %H:%M')} · {(now - d.index[-1]).total_seconds() / 60:.1f}분 전 · 거래량 0인 1분봉 {np.mean(d['Volume'] == 0):.0%} · {len(d)}개")
print("== 장중봉 범위")
for t in ["005930.KS", "005387.KS", "000270.KS", "247540.KQ", "053800.KQ", "122630.KS", "233740.KS", "229200.KS"]:
    r = [t]
    for iv, p in (("1m", "7d"), ("5m", "60d"), ("15m", "60d"), ("60m", "730d")):
        d = hist(t, period=p, interval=iv); r.append(f"{iv} " + (d if isinstance(d, str) else f"{len(d)}개 {str(d.index[0])[:10]}~{str(d.index[-1])[:10]} 하루 {len(d) / max(1, len(set(d.index.date))):.0f}개 거래량0 {np.mean(d['Volume'] == 0):.0%}" if len(d) else "빈 응답"))
    print("  ", " | ".join(r))
print("== 한국 종목 목록(지금)")
for ex in ("KSC", "KOE"):
    rows = []
    for off in range(0, 4000, 250):
        q = tr(lambda: yf.screen(E("eq", ["exchange", ex]), offset=off, size=250, sortField="intradaymarketcap", sortAsc=False))
        if isinstance(q, str): print("  ", ex, off, q); break
        rows += q.get("quotes", [])
        if len(q.get("quotes", [])) < 250: break
    c = [x.get("marketCap") for x in rows]; print("  ", ex, len(rows), "· 시총 있음", sum(bool(x) for x in c), "· 종류", pd.Series([x.get("quoteType") for x in rows]).value_counts().to_dict(), "· 배당수익률 있음", sum(bool(x.get("dividendYield") or x.get("trailingAnnualDividendYield")) for x in rows))
    print("     상위", [(x["symbol"], (x.get("shortName") or "")[:14], round((x.get("marketCap") or 0) / 1e12, 1)) for x in rows[:12]]); print("     500위", [(x["symbol"], round((x.get("marketCap") or 0) / 1e12, 2)) for x in rows[495:500]])
    if ex == "KSC": print("     칸", sorted(rows[0])[:90])
print("== 주식 수·배당·재무의 과거 범위")
def one(t):
    k = yf.Ticker(t); s = tr(lambda: k.get_shares_full(start="2005-01-01")); d = hist(t, period="max"); f = tr(lambda: k.income_stmt); r = [t]
    r.append("주식 수 " + ("없음" if s is None or isinstance(s, str) or not len(s) else f"{len(s)}건 {str(s.index[0])[:10]}~{str(s.index[-1])[:10]}"))
    if isinstance(d, str) or not len(d): r.append("일봉 실패"); return " | ".join(r)
    v = d["Dividends"][d["Dividends"] > 0]; g = d["Stock Splits"][d["Stock Splits"] > 0]; r.append(f"일봉 {len(d)} {str(d.index[0])[:10]}~{str(d.index[-1])[:10]} 거래량0 {np.mean(d['Volume'] == 0):.0%}")
    y = v.groupby(v.index.year).sum(); r.append(f"배당 {len(v)}건 {str(v.index[0])[:10] if len(v) else ''} 연도별 {({int(a): round(float(b), 2) for a, b in y.items()} if len(y) else {})}"[:420]); r.append("분할 " + str([(str(a)[:10], round(float(b), 4)) for a, b in g.items()][-4:]))
    r.append("재무 " + (f if isinstance(f, str) else str([str(c)[:10] for c in f.columns]) if f is not None else "없음")); return " | ".join(r)
T = ["005930.KS", "005935.KS", "105560.KS", "055550.KS", "005380.KS", "005387.KS", "000270.KS", "033780.KS", "017670.KS", "030200.KS", "005490.KS", "015760.KS", "010950.KS", "316140.KS", "JNJ", "KO", "XOM", "VZ", "ABBV", "INTC"]
with ThreadPoolExecutor(4) as x: [print("  ", r) for r in x.map(one, T)]
print("== ETF")
def etf(t):
    d = hist(t, period="max")
    if isinstance(d, str) or not len(d): return f"{t} {d if isinstance(d, str) else '빈 응답'}"
    v = d["Dividends"][d["Dividends"] > 0]; return f"{t} {len(d)} {str(d.index[0])[:10]}~{str(d.index[-1])[:10]} 배당 {len(v)}건 {str(v.index[0])[:10] if len(v) else ''} 거래량0 {np.mean(d['Volume'] == 0):.0%}"
G = "069500.KS 278530.KS 279530.KS 161510.KS 210780.KS 211560.KS 266160.KS 270800.KS 325020.KS 322410.KS 104530.KS 251590.KS 122630.KS 233740.KS 229200.KS 114800.KS 252670.KS 091160.KS 091180.KS 379800.KS 133690.KS SCHD VYM HDV DVY SDY NOBL VIG SPY QQQ QLD TQQQ ^VXN ^IRX KRW=X ^KS200 ^KS11 ^KQ11".split()
with ThreadPoolExecutor(4) as x: [print("  ", r) for r in x.map(etf, G)]
print("== 두 종목(관심종목 추가용)")
for t, w in (("005387.KS", "현대차2우B"), ("000270.KS", "기아"), ("005380.KS", "현대차 보통주(비교)")):
    d = hist(t, period="1y"); a = hist(t, period="max"); m = tr(lambda: yf.Search(t.split(".")[0], max_results=5).quotes)
    if isinstance(d, str): print("  ", t, d); continue
    b = d[d.index.strftime("%Y%m%d") < "20261228"]; c = b["Close"]; h = b["High"].idxmax(); q = c.pct_change()
    print(f"   {t} {w} · 검색 {[(x.get('symbol'), x.get('shortname'), x.get('exchange')) for x in m][:4] if not isinstance(m, str) else m}\n      전체 {len(a)}봉 {str(a.index[0])[:10]}~ · 1년 {len(b)}봉 · 거래량0 {(b['Volume'] == 0).sum()} · 분할 {[(str(i)[:10], float(x)) for i, x in b['Stock Splits'].items() if x]} · 배당 {[(str(i)[:10], float(x)) for i, x in b['Dividends'].items() if x]}\n      마지막 {str(c.index[-1])[:10]} {c.iloc[-1]:,.0f}({q.iloc[-1]:+.2%}) · 1년 고점 {b['High'].max():,.0f}({str(h)[:10]}) · 하루 최대 {q.max():+.1%}({str(q.idxmax())[:10]}) 최소 {q.min():+.1%}({str(q.idxmin())[:10]}) · 평균 거래대금 {(c * b['Volume']).tail(60).mean() / 1e8:,.0f}억")
x = {t: hist(t, period="1y")["Close"].pct_change() for t in ("005387.KS", "005380.KS", "000270.KS", "012330.KS", "069500.KS")}; print("   하루 수익률 상관\n", pd.DataFrame(x).corr().round(2).to_string())
print("걸린 시간", round(time.time() - T0), "초")
