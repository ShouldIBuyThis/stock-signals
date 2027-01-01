#!/usr/bin/env python3
"""공포·탐욕 게이지 자료 — 비트코인·CNN·나스닥 (화면 표시 전용, 원장·신호·순위와 무관).
출력 backtest/fear_greed.json 하나. 사이트 첫 화면·옵션·경제·주간 브리핑과 갤럭시·아이폰 위젯이 모두 이 파일만 읽는다.
  items     최신 값과 전일·1주·1개월 전 값
  cnn_days  주간 브리핑용 날짜별 CNN 값(2026-12-21부터). 일주일이 지난 날은 다시 고치지 않는다
  btc 비트코인             api.alternative.me 공식 무료 API — 상업적 이용 가능, 표시 바로 옆에 출처 필수
  ndx 나스닥               fgscore.com 공개 페이지의 자체 추정값 — robots.txt가 막은 /api/ 는 쓰지 않는다. 재사용 조건은 적혀 있지 않다
  cnn 미국 증시(CNN 지수)  feargreedflow.com 공개 CSV(키 없음 · 상업적 이용 가능 · robots 허용). 제공처 안내서에 적힌 pandas 호출 그대로 받는다(2027-01-01)
날짜 d는 그 값이 실제로 확정된 날이다. 미국 두 지수는 장이 끝난 거래일의 값만 쓴다 — 장중·휴장일에 붙어 오는 '오늘' 줄은 전날 값이라 버린다.
ok=false는 미갱신이다: 수집이 실패했거나, 마지막으로 끝난 거래일의 값이 아직 없을 때. 마지막 정상 값을 그 날짜와 함께 남기고, 다른 지수로 채우지 않는다.
하루 2~3번만 부른다(.github/workflows/fear-greed.yml)."""
import json, os, re, sys, urllib.request, datetime as dt
from zoneinfo import ZoneInfo
OUT = sys.argv[1] if len(sys.argv) > 1 else 'backtest/fear_greed.json'
NAMES = ['Extreme Fear', 'Fear', 'Neutral', 'Greed', 'Extreme Greed']
BAND = lambda v: NAMES[(v >= 25) + (v >= 45) + (v >= 55) + (v >= 75)]      # CNN 원값·FGScore 정수 공통 구간
D = dt.date.fromisoformat
FROM = '2026-12-21'      # 첫 주간 브리핑(12/28~1/1)과 그 전주부터

def get(u):
    with urllib.request.urlopen(urllib.request.Request(u, headers={'User-Agent': 'Mozilla/5.0'}), timeout=30) as r:
        return r.read().decode('utf8')

def item(rows, last, base, names=None):
    """rows {날짜: 값} · last 현재 값 날짜 · base 1주·1개월을 거꾸로 세는 날짜. 비교 값은 그 날짜 이전의 가장 가까운 관측(7일 넘게 비면 없음)."""
    def at(d):
        k = max((x for x in rows if x <= d.isoformat()), default=None)
        return rows[k] if k and (d - D(k)).days <= 7 else None
    prev = max((x for x in rows if x < last), default=None)
    mon = (base.replace(day=1) - dt.timedelta(days=1)); mon = mon.replace(day=min(base.day, mon.day))
    v = rows[last]
    if not all(isinstance(x, (int, float)) and 0 <= x <= 100 for x in rows.values()): raise ValueError('범위 밖 값')
    return {'v': v, 'name': (names or {}).get(last) or BAND(v), 'd': last, 'd1': rows.get(prev), 'w1': at(base - dt.timedelta(days=7)), 'm1': at(mon), 'ok': True}

def done(now):
    """뉴욕 거래소에서 이미 끝난 거래일(마감 15분 뒤부터). 휴장·조기 폐장·서머타임은 거래소 달력이 처리한다."""
    import exchange_calendars as xc
    a = now.date() - dt.timedelta(days=60)
    c = xc.get_calendar('XNYS', start=a.isoformat(), end=(now.date() + dt.timedelta(days=5)).isoformat())
    return [s.date().isoformat() for s in c.sessions if c.closes[s].to_pydatetime() + dt.timedelta(minutes=15) <= now]

def shut(rows, days, names=None):
    """끝난 거래일의 값만 남긴다. 가장 최근 거래일 값이 아직 없으면 ok=false(미갱신)."""
    rows = {k: v for k, v in rows.items() if k in days}
    if not rows: raise ValueError('끝난 거래일의 값이 없음')
    last = max(rows); r = item(rows, last, D(last), names); r['ok'] = last == days[-1]
    return r

def btc():
    a = json.loads(get('https://api.alternative.me/fng/?limit=40'))['data']
    day = lambda x: dt.datetime.fromtimestamp(int(x['timestamp']), dt.timezone.utc).date().isoformat()
    rows = {day(x): int(x['value']) for x in a}; last = max(rows)
    return item(rows, last, D(last), {day(x): x['value_classification'] for x in a})

def cnn(days):
    import pandas as pd
    f = pd.read_csv('https://feargreedflow.com/api/fear-greed/csv', storage_options={'User-Agent': 'pandas'})
    if list(f.columns[:3]) != ['date', 'value', 'rating'] or len(f) < 30: raise ValueError('자료 모양이 바뀜')
    rows, names = {}, {}
    for d, v, n in zip(f['date'].astype(str), f['value'], f['rating'].astype(str)):
        if not re.fullmatch(r'\d{4}-\d\d-\d\d', d) or not 0 <= float(v) <= 100: raise ValueError(f'이상한 줄 {d} {v}')
        rows[d] = round(float(v), 1); names[d] = n if n in NAMES else BAND(float(v))
    return shut(rows, days, names), {d: [rows[d], names[d]] for d in rows if d in days and d >= FROM}

def ndx(days):
    s = get('https://fgscore.com/en/markets/nasdaq').replace('\\"', '"')
    m = re.search(r'"points":(\[\{"t":\d+,"v":\d+\}(?:,\{"t":\d+,"v":\d+\})*\])', s)
    if not m or 'Nasdaq Fear' not in s: raise ValueError('페이지 모양이 바뀜')
    rows = {dt.datetime.fromtimestamp(p['t'] / 1000, ZoneInfo('America/New_York')).date().isoformat(): p['v'] for p in json.loads(m[1])}
    return shut(rows, days)

def keep(old, new, today):
    """날짜별 CNN 값 — 일주일이 지난 날은 처음 저장한 값을 그대로 둔다."""
    lock = (today - dt.timedelta(days=7)).isoformat()
    return dict(sorted({**new, **{d: v for d, v in old.items() if d < lock or d not in new}}.items()))

def main():
    try: J = json.load(open(OUT, encoding='utf8')); old = J['items']
    except Exception: J, old = {}, {}
    items, now = {}, dt.datetime.now(dt.timezone.utc)
    if J.get('made') and os.environ.get('FORCE') != '1' and now - dt.datetime.fromisoformat(J['made'].replace('Z', '+00:00')) < dt.timedelta(hours=3) and all(old.get(k, {}).get('ok') for k in ('btc', 'cnn', 'ndx')):
        print('3시간 안에 이미 받음 — 건너뜀'); return
    try: days = done(now)
    except Exception as e: days = None; print(f'::warning::거래소 달력 실패 — {type(e).__name__}: {e}')
    hist = dict(J.get('cnn_days') or {}); got = 0
    for k, f in (('btc', btc), ('cnn', lambda: cnn(days)), ('ndx', lambda: ndx(days))):
        try:
            if k != 'btc' and not days: raise ValueError('거래일을 확인하지 못함')
            r = f()
            if k == 'cnn': r, new = r; hist = keep(hist, new, now.date())
            if (now.date() - D(r['d'])).days > 7: raise ValueError(f"오래된 자료 {r['d']}")
            items[k] = r; got += 1
        except Exception as e:
            print(f'::warning::{k} 수집 실패 — {type(e).__name__}: {e}')
            if k in old: items[k] = {**old[k], 'ok': False}
        if k in items and k in old and old[k]['d'] > items[k]['d']: items[k] = {**old[k], 'ok': False}      # 더 오래된 값으로 되돌리지 않는다
    if not got: sys.exit('모두 실패 — 파일을 바꾸지 않음')
    if items == old and hist == (J.get('cnn_days') or {}): print('값이 그대로 — 파일을 바꾸지 않음'); return
    t = OUT + '.tmp'
    with open(t, 'w', encoding='utf8') as fh: json.dump({'made': now.strftime('%Y-%m-%dT%H:%MZ'), 'items': items, 'cnn_days': hist}, fh, ensure_ascii=False, separators=(',', ':'))
    os.replace(t, OUT); print(json.dumps(items, ensure_ascii=False))

if __name__ == '__main__': main()
