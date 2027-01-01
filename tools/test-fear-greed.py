#!/usr/bin/env python3
"""공포·탐욕 수집 시험 — 외부 요청 없이 가짜 응답으로 날짜·미갱신·보존 규칙을 확인한다. 사용: python tools/test-fear-greed.py"""
import contextlib, datetime as dt, importlib.util, io, json, os, sys, tempfile
import pandas as pd
HERE = os.path.dirname(os.path.abspath(__file__)); OUT = os.path.join(tempfile.mkdtemp(), 'fg.json'); os.environ.pop('FORCE', None); sys.argv = ['x', OUT]
spec = importlib.util.spec_from_file_location('fg', os.path.join(HERE, 'fear-greed.py')); F = importlib.util.module_from_spec(spec); spec.loader.exec_module(F)
bad = 0
def ok(n, c, x=''):
    global bad
    bad += not c; print('통과' if c else '실패', n, '' if c else x)
REAL, CALL = dt.datetime, {}
def at(t):
    """지금 시각을 t(UTC)로 세운다"""
    T = REAL.fromisoformat(t).replace(tzinfo=dt.timezone.utc)
    class N(REAL):
        @classmethod
        def now(cls, tz=None): return T.astimezone(tz)
    F.dt = type('M', (), {**{k: getattr(dt, k) for k in dir(dt) if not k.startswith('__')}, 'datetime': N})
    return T
WK = [d.date().isoformat() for d in pd.date_range('2026-09-01', '2027-01-29', freq='B')]
def feed(vals, upto, miss=(), fail=()):
    """제공처 흉내 — 평일마다 한 줄(휴장일에도 줄이 온다), 마지막 줄은 '오늘' 날짜"""
    def csv(u, storage_options=None):
        CALL['csv'] = (u, storage_options)
        if 'cnn' in fail: raise OSError('막힘')
        r = [d for d in WK if d <= upto and d not in miss]
        return pd.DataFrame({'date': r, 'value': [vals.get(d, 50.04) for d in r], 'rating': ['neutral' if d in vals else 'Neutral' for d in r]})
    def get(u):
        if 'alternative' in u:
            if 'btc' in fail: raise OSError('막힘')
            days = [(D0 - dt.timedelta(days=i)) for i in range(40)]
            return json.dumps({'data': [{'timestamp': str(int(REAL(d.year, d.month, d.day, tzinfo=dt.timezone.utc).timestamp())), 'value': '20', 'value_classification': 'Extreme Fear'} for d in days]})
        if 'ndx' in fail: raise OSError('막힘')
        r = [d for d in WK if d <= upto and d not in miss]
        return 'Nasdaq Fear "points":' + json.dumps([{'t': int(REAL.fromisoformat(d + 'T15:00:00+00:00').timestamp() * 1000), 'v': int(vals.get(d, 40))} for d in r], separators=(',', ':'))
    pd.read_csv, F.get = csv, get
def run(t, upto, vals=None, **k):
    global D0
    T = at(t); D0 = T.date(); feed(vals or {}, upto, **k); b = io.StringIO()
    try:
        with contextlib.redirect_stdout(b): F.main()
        rc = 0
    except SystemExit as e: rc = str(e.code)
    return rc, json.load(open(OUT, encoding='utf8')) if os.path.exists(OUT) else None, b.getvalue()

rc, J, _ = run('2026-12-31T22:17:00', '2026-12-31', {'2026-12-31': 41.2, '2026-12-30': 47}); I = J['items']
ok('장 마감 뒤 — 그날 값·그날 날짜·정상', rc == 0 and I['cnn']['v'] == 41.2 and I['cnn']['d'] == '2026-12-31' and I['cnn']['ok'] and I['cnn']['d1'] == 47 and I['ndx']['d'] == '2026-12-31' and I['ndx']['ok'], I)
ok('제공처 안내서에 적힌 호출 그대로', CALL['csv'] == ('https://feargreedflow.com/api/fear-greed/csv', {'User-Agent': 'pandas'}), CALL)
ok('이름이 표준이 아니면 점수 구간으로', I['cnn']['name'] == 'Fear', I['cnn'])
ok('날짜별 값 — 12/21부터 · 성탄절 휴장 줄은 없음', min(J['cnn_days']) == '2026-12-21' and '2026-12-25' not in J['cnn_days'] and '2026-12-24' in J['cnn_days'] and len(J['cnn_days']) == 8, sorted(J['cnn_days']))
rc, J, o = run('2026-12-31T23:30:00', '2026-12-31'); ok('3시간 안에는 다시 부르지 않음', '건너뜀' in o, o)
rc, J, _ = run('2027-01-01T15:40:00', '2027-01-01', {'2026-12-31': 41.2, '2027-01-01': 41.2}); ok('새해 휴장일 — 기준일은 12/31 그대로 · 정상', J['items']['cnn']['d'] == '2026-12-31' and J['items']['cnn']['ok'] and '2027-01-01' not in J['cnn_days'], J['items']['cnn'])
rc, J, _ = run('2027-01-04T16:00:00', '2027-01-04', {'2027-01-04': 30}); ok('장중 — 오늘 줄은 쓰지 않음', J['items']['cnn']['d'] == '2026-12-31' and J['items']['ndx']['d'] == '2026-12-31', J['items'])
rc, J, _ = run('2027-01-04T22:17:00', '2027-01-04', miss=('2027-01-04',)); c = J['items']['cnn']; ok('마감됐는데 그날 값이 없으면 미갱신', c['d'] == '2026-12-31' and c['ok'] is False and J['items']['ndx']['ok'] is False and J['items']['btc']['ok'], J['items'])
rc, J, o = run('2027-01-04T22:40:00', '2027-01-04', {'2027-01-04': 33}); ok('미갱신이면 3시간 안이라도 다시 받음', J['items']['cnn']['v'] == 33 and J['items']['cnn']['ok'], o)
rc, J, _ = run('2027-01-05T22:17:00', '2027-01-05', {'2026-12-21': 99, '2027-01-04': 35}, fail=('ndx',)); I = J['items']; ok('한 곳이 실패하면 그 항목만 미갱신 · 마지막 값과 날짜 유지', I['ndx']['ok'] is False and I['ndx']['d'] == '2027-01-04' and I['cnn']['ok'] and I['cnn']['d'] == '2027-01-05', I)
ok('일주일 지난 날은 그대로 · 최근 날은 정정 반영', J['cnn_days']['2026-12-21'][0] != 99 and J['cnn_days']['2027-01-04'][0] == 35, J['cnn_days'])
rc, J2, _ = run('2027-01-06T22:17:00', '2027-01-06', fail=('cnn',)); ok('CNN이 막히면 마지막 값 · 날짜별 값도 보존', J2['items']['cnn']['ok'] is False and J2['items']['cnn']['d'] == '2027-01-05' and J2['cnn_days'] == J['cnn_days'], J2['items'])
rc, J3, _ = run('2027-01-07T22:17:00', '2027-01-07', fail=('cnn', 'ndx', 'btc')); ok('모두 실패하면 파일을 바꾸지 않음', rc != 0 and J3 == J2, rc)
rc, J4, _ = run('2026-11-27T18:20:00', '2026-11-27', {'2026-11-27': 44}); ok('지난 시각으로 돌려도 더 오래된 값으로 바꾸지 않음', J4['items']['cnn']['d'] == '2027-01-05', J4['items']['cnn'])
os.remove(OUT); rc, J5, _ = run('2026-11-27T18:20:00', '2026-11-27', {'2026-11-27': 44}); ok('조기 폐장일(13시 마감) — 마감 15분 뒤면 그날 값', J5['items']['cnn']['d'] == '2026-11-27' and J5['items']['cnn']['v'] == 44, J5['items']['cnn'])
print(f'실패 {bad}' if bad else '모두 통과'); sys.exit(1 if bad else 0)
