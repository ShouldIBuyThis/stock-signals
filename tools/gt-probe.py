"""읽기 전용 확인: GPR 월간 공개본(과거 버전)이 어느 달부터 있고, 사건 전 공개본의 값이 얼마였는지."""
import io, urllib.request, urllib.error, datetime as D
from concurrent.futures import ThreadPoolExecutor
import pandas as pd
UA = {'User-Agent': 'Mozilla/5.0 (research script)'}; B = 'https://www.matteoiacoviello.com/gpr_archive_files/'
def get(n, m='GET'):
    try:
        r = urllib.request.urlopen(urllib.request.Request(B + n, headers=UA, method=m), timeout=30); return r.read() if m == 'GET' else r.status
    except urllib.error.HTTPError as e: return None if m == 'GET' else e.code
    except Exception as e: return None if m == 'GET' else str(e)[:40]
ms = [f'{y}{m:02d}' for y in range(2018, 2027) for m in range(1, 13)]
with ThreadPoolExecutor(3) as ex: st = dict(zip(ms, ex.map(lambda k: get(f'data_gpr_export_{k}.xls', 'HEAD'), ms)))
ok = [k for k in ms if st[k] == 200]; print('월간 보관', len(ok), ok[:3], ok[-3:], '빠진 달', [k for k in ms if ok and ok[0] <= k <= ok[-1] and st[k] != 200], {v for v in st.values()})
ds = [(D.date(2026, 12, 31) - D.timedelta(days=i)) for i in range(75)]
with ThreadPoolExecutor(3) as ex: print('일간 보관', [str(d) for d, s in zip(ds, ex.map(lambda d: get(f'data_gpr_daily_recent_{d:%Y%m%d}.xls', 'HEAD'), ds)) if s == 200])
def read(b):
    df = pd.read_excel(io.BytesIO(b), sheet_name=0, engine='xlrd'); c = next(x for x in df.columns if str(x).lower() == 'month'); return pd.Series(pd.to_numeric(df['GPR'], errors='coerce').values, index=pd.to_datetime(df[c], errors='coerce')).dropna().sort_index()
def pct(s, end=None):
    s = s if end is None else s[s.index <= end]; h = s[s.index > s.index[-1] - pd.DateOffset(years=10)]; return round(float((h < s.iloc[-1]).mean() * 100)), round(float(s.iloc[-1]), 1), str(s.index[-1].date())[:7], len(h)
cur = read(urllib.request.urlopen(urllib.request.Request('https://www.matteoiacoviello.com/gpr_files/data_gpr_export.xls', headers=UA), timeout=40).read())
for e in ('2020-01-03', '2022-02-24', '2023-10-07', '2024-04-13', '2024-10-01', '2025-06-13', '2026-01-03', '2026-02-28', '2026-12-28'):
    a = [k for k in ok if k <= e[:7].replace('-', '')]                    # 같은 달 공개본은 매달 1일쯤 나온다 → 1~3일 사건은 앞 달 것도 같이 본다
    for k in a[-2:]:
        b = get(f'data_gpr_export_{k}.xls'); s = read(b); p = pct(s); print(e, '공개본', k, p, '지금 파일로 같은 달까지', pct(cur, s.index[-1]))
