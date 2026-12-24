#!/usr/bin/env python3
"""공포·탐욕 게이지 자료 — 비트코인·CNN·나스닥 (화면 표시 전용, 원장·신호·순위와 무관).
출력 backtest/fear_greed.json 하나(1KB 미만). 최신 값과 전일·1주·1개월 전 값만 두고, 과거 전체는 저장하지 않는다.
  cnn 미국 증시(CNN 지수)  feargreedflow.com 무료 공개 JSON — "Use it for anything, commercial included"(출처 링크 권장)
  btc 비트코인             api.alternative.me 공식 무료 API — 상업적 이용 가능, 표시 바로 옆에 출처 필수
  ndx 나스닥               fgscore.com 공개 페이지의 자체 추정값 — robots.txt가 막은 /api/ 는 쓰지 않는다. 재사용 조건은 적혀 있지 않다
한 곳이 실패하면 그 항목만 마지막 정상 값을 ok=false로 남긴다. 다른 지수로 바꿔 채우지 않는다. 하루 2~3번만 부른다(.github/workflows/fear-greed.yml)."""
import json, os, re, sys, urllib.request, datetime as dt
from zoneinfo import ZoneInfo
OUT = sys.argv[1] if len(sys.argv) > 1 else 'backtest/fear_greed.json'
NAMES = ['Extreme Fear', 'Fear', 'Neutral', 'Greed', 'Extreme Greed']
BAND = lambda v: NAMES[(v >= 25) + (v >= 45) + (v >= 55) + (v >= 75)]      # CNN 원값·FGScore 정수 공통 구간
D = dt.date.fromisoformat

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

def cnn():
    j = json.loads(get('https://feargreedflow.com/api/fear-greed'))
    if len(j['dates']) != len(j['values']) or len(j['dates']) < 30: raise ValueError('자료 모양이 다름')
    rows, asof = dict(zip(j['dates'], j['values'])), dt.datetime.fromisoformat(j['asOf'])
    et = asof.astimezone(ZoneInfo('America/New_York')).date().isoformat()      # 뉴욕 저녁에는 UTC 다음 날짜로 같은 값이 한 줄 더 온다
    r = item({k: v for k, v in rows.items() if k <= et}, max(k for k in rows if k <= et), D(j['dates'][-1]))
    return {**r, 'v': j['values'][-1], 'name': BAND(j['values'][-1]), 'at': asof.strftime('%Y-%m-%dT%H:%MZ')}

def btc():
    a = json.loads(get('https://api.alternative.me/fng/?limit=40'))['data']
    day = lambda x: dt.datetime.fromtimestamp(int(x['timestamp']), dt.timezone.utc).date().isoformat()
    rows = {day(x): int(x['value']) for x in a}; last = max(rows)
    return item(rows, last, D(last), {day(x): x['value_classification'] for x in a})

def ndx():
    s = get('https://fgscore.com/en/markets/nasdaq').replace('\\"', '"')
    m = re.search(r'"points":(\[\{"t":\d+,"v":\d+\}(?:,\{"t":\d+,"v":\d+\})*\])', s)
    if not m or 'Nasdaq Fear' not in s: raise ValueError('페이지 모양이 바뀜')
    rows = {dt.datetime.fromtimestamp(p['t'] / 1000, ZoneInfo('America/New_York')).date().isoformat(): p['v'] for p in json.loads(m[1])}; last = max(rows)
    return item(rows, last, D(last))

def main():
    try: J = json.load(open(OUT, encoding='utf8')); old = J['items']
    except Exception: J, old = {}, {}
    items, now = {}, dt.datetime.now(dt.timezone.utc)
    if J.get('made') and os.environ.get('FORCE') != '1' and now - dt.datetime.fromisoformat(J['made'].replace('Z', '+00:00')) < dt.timedelta(hours=3) and all(x['ok'] for x in old.values()) and len(old) == 3:
        print('3시간 안에 이미 받음 — 건너뜀'); return
    for k, f in (('btc', btc), ('cnn', cnn), ('ndx', ndx)):
        try:
            r = f()
            if (now.date() - D(r['d'])).days > 7: raise ValueError(f"오래된 자료 {r['d']}")
            items[k] = r
        except Exception as e:
            print(f'::warning::{k} 수집 실패 — {type(e).__name__}: {e}')
            if k in old: items[k] = {**old[k], 'ok': False}
    if not items: sys.exit('세 곳 모두 실패 — 파일을 바꾸지 않음')
    if items == old: print('값이 그대로 — 파일을 바꾸지 않음'); return
    t = OUT + '.tmp'
    with open(t, 'w', encoding='utf8') as fh: json.dump({'made': now.strftime('%Y-%m-%dT%H:%MZ'), 'items': items}, fh, ensure_ascii=False, separators=(',', ':'))
    os.replace(t, OUT); print(json.dumps(items, ensure_ascii=False))

if __name__ == '__main__': main()
