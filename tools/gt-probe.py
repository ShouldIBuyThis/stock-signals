"""읽기 전용 확인: 지정학 위험지수(GPR) 과거 공개본이 공식 사이트에 언제부터 있는지."""
import re, urllib.request, datetime as D, time
UA = {'User-Agent': 'Mozilla/5.0 (research script)'}
B = 'https://www.matteoiacoviello.com/'
def head(u):
    try:
        r = urllib.request.urlopen(urllib.request.Request(u, headers=UA, method='HEAD'), timeout=20); return r.status, r.headers.get('Content-Length'), r.headers.get('Last-Modified')
    except urllib.error.HTTPError as e: return e.code, None, None
    except Exception as e: return str(e)[:60], None, None
h = urllib.request.urlopen(urllib.request.Request(B + 'gpr.htm', headers=UA), timeout=40).read().decode('latin1')
i = h.find('monthly-vintages'); print(re.sub(r'\s+', ' ', re.sub(r'<[^>]+>', ' ', h[i - 200:i + 2500]))[:1500])
print('현재 파일', head(B + 'gpr_files/data_gpr_daily_recent.xls'))
def find(day, back):                                                   # day 이전(그날 포함) 가장 가까운 공개본
    for k in range(back):
        d = day - D.timedelta(days=k)
        for ext in ('xls',):
            u = f'{B}gpr_archive_files/data_gpr_daily_recent_{d:%Y%m%d}.{ext}'; s = head(u); time.sleep(.15)
            if s[0] == 200: return d, s
            if s[0] != 404: print('?', u, s)
    return None, None
for y in range(2018, 2027):
    for m in (3, 9):
        d = D.date(y, m, 28); print('보관', d, *find(d, 32))
for e in ('2020-01-02', '2022-02-23', '2023-10-06', '2024-04-12', '2024-09-30', '2025-06-12', '2026-01-02', '2026-02-27', '2026-12-27'):
    print('사건 전', e, *find(D.date.fromisoformat(e), 40))
