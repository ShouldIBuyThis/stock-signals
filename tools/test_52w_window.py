"""52주 고·저 창 시험 — 받은 봉 수(251봉·360봉)와 상관없이 같은 값이어야 한다. 네트워크 없음.
python3 tools/test_52w_window.py
python3 tools/test_52w_window.py --live   CI 전용: 야후 1년치(정상 경로)와 날짜범위 520일치(대체 경로)를 관심종목 전부 비교"""
import io, contextlib, sys
from pathlib import Path
import numpy as np, pandas as pd
sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
import main

if '--live' in sys.argv:
    import yfinance as yf
    n = same = fixed = 0; diff = []; T = main._fetch_daily
    keep = main._refetch_if_gaps
    for t in [tk for items in main.WATCHLIST.values() for tk in items]:
        try:
            y = yf.Ticker(t).history(period='1y', interval='1d', auto_adjust=False).dropna(subset=['Close', 'High', 'Low'])
            g = yf.Ticker(t).history(start=pd.Timestamp.now() - pd.Timedelta(days=520), interval='1d', auto_adjust=False).dropna(subset=['Close', 'High', 'Low'])
            if len(y) < 60 or y.index[-1] != g.index[-1]: continue
            main._refetch_if_gaps = lambda d, t: (d, [])
            r = []
            for f in (y, g):
                main._fetch_daily = lambda *a, _f=f, **k: _f.copy()
                with contextlib.redirect_stdout(io.StringIO()): r.append(main.analyze(t, t, 'x')['high_52w'])
            nd = 0 if t.endswith(('.KS', '.KQ')) else 2
            old = round(float(y['High'].max()), nd); n += 1; same += abs(r[0] - old) < .02; fixed += abs(r[1] - old) < .02
            if abs(r[0] - old) >= .02 or abs(r[1] - old) >= .02: diff.append((t, old, r, len(y), len(g), str(y.index[0])[:10]))
        except Exception as e: diff.append((t, repr(e)[:80]))
    print(f'실자료 {n}종목 · 정상 경로에서 예전 값과 같음 {same} · 대체 경로가 정상 값과 같음 {fixed} · 다름 {diff[:12]}')
    sys.exit(0)

days = pd.bdate_range(end='2026-12-22', periods=360, tz='America/New_York')
rng = np.random.default_rng(7)
c = 100 * np.exp(np.cumsum(rng.normal(0, .015, 360)))
df = pd.DataFrame({'Open': c * .995, 'High': c * 1.01, 'Low': c * .99, 'Close': c, 'Volume': rng.integers(1e6, 3e6, 360).astype(float)}, index=days)
df.iloc[40, df.columns.get_loc('High')] = 900.0     # 1년보다 오래된 고점·저점
df.iloc[41, df.columns.get_loc('Low')] = 1.0
year = df[df.index > days[-1] - pd.DateOffset(years=1)]


def run(frame):
    main._fetch_daily = lambda t, *a, **k: frame.copy()
    main.drop_unclosed = lambda d, t: d
    main._refetch_if_gaps = lambda d, t: (d, [])
    with contextlib.redirect_stdout(io.StringIO()):
        return main.analyze('ZZZZ', '시험', '시험')


a, b = run(year), run(df)
bad = [k for k in ('high_52w', 'low_52w', 'pct_from_high', 'pct_from_low', 'price') if a[k] != b[k]]
print(f"1년치 {len(year)}봉 고점 {a['high_52w']} 저점 {a['low_52w']} · 17개월치 {len(df)}봉 고점 {b['high_52w']} 저점 {b['low_52w']}")
want = round(float(year['High'].max()), 2)
assert not bad and a['high_52w'] == want < 900, f'불일치 {bad}'
print('통과')
