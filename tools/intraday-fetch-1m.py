"""장중 1분봉 최근 약 28일 수집 (지연 비교 연구용 · CI 전용 — 이 환경은 야후가 막혀 있다).

docs/2026-12-17-intraday-v3.md §1. 야후 1분봉은 최근 30일 안에서 한 번에 7일까지만 준다 → 7일씩 4번.
출력: {ticker: {"bars": [[ts, o, h, l, c, v, gmtoffset], ...]}}  (intraday-fetch.py와 같은 형식 · 정규장 봉만)
사용: python tools/intraday-fetch-1m.py --stages /tmp/stages.json --out /tmp/m1.json
"""
import argparse, json, math, datetime as dt
import yfinance as yf

ap = argparse.ArgumentParser()
ap.add_argument("--stages", required=True, help="intraday-v3-lab.js --select-only 출력(2차 표본 종목만 받는다)")
ap.add_argument("--out", required=True)
a = ap.parse_args()
st = json.load(open(a.stages))
tickers = [t for mk in ("us", "kr") for t, _ in st["s2"][mk]]
end0 = dt.datetime.utcnow().date() + dt.timedelta(days=1)
out, miss = {}, []
for t in tickers:
    bars = {}
    for k in range(4):
        e = end0 - dt.timedelta(days=7 * k); s = e - dt.timedelta(days=7)
        try:
            df = yf.Ticker(t).history(start=s.isoformat(), end=e.isoformat(), interval="1m", prepost=False, auto_adjust=False)
        except Exception:
            continue
        if df is None or df.empty:
            continue
        for ts, r in df.iterrows():
            o, h, l, c, v = (float(r[x]) for x in ("Open", "High", "Low", "Close", "Volume"))
            if any(math.isnan(x) for x in (o, h, l, c)):
                continue
            off = int(ts.utcoffset().total_seconds())
            sec = int(ts.timestamp())
            m = ((sec + off) % 86400) // 60
            if m >= (900 if t.endswith((".KS", ".KQ")) else 960):
                continue
            bars[sec] = [sec, o, h, l, c, 0 if math.isnan(v) else int(v), off]
    if bars:
        out[t] = {"bars": [bars[k] for k in sorted(bars)]}
    else:
        miss.append(t)
json.dump(out, open(a.out, "w"))
print(f"1분봉 {len(out)}종목 · 봉 {sum(len(v['bars']) for v in out.values())}개 · 실패 {len(miss)} {miss[:10]}")
