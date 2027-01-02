#!/usr/bin/env python3
"""주간 브리핑 위젯과 지난 판 위에 덮어쓰기.  python3 brief.py <저장소> <지난 판.apk> <결과 폴더> <새 판.apk>
  ① 지난 판에서 붙인 위젯과 받은 자료가 새 판으로 바꿔도 그대로인지 ② 크기마다 글과 그림이 나오는지 ③ 화면 모드가 바뀌면 앱이 다시 그리지 않아도 색이 바뀌는지
  ④ 누르면 그 주의 브리핑이 바로 열리는지 ⑤ 새 호가 나오면 바뀌고, 못 받으면 이전 것을 남기고 표시하는지 ⑥ 이 위젯만 붙였을 때 큰 사이트 파일을 받지 않는지"""
import copy, os, re, subprocess, sys, time
NEW = sys.argv[4]
__file__ = __file__.replace('brief.py', 'full.py')
src = open(__file__, encoding='utf8').read().split('def check(tag')[0]
exec(compile(src, 'full.py', 'exec'))
code = lambda: int((re.findall(r'versionCode=(\d+)', sh(f'dumpsys package {PK}')) or ['0'])[0])
mine = lambda: [x for x in ui() if x['p'] == PK]
texts = lambda us: ' | '.join(x['t'].replace('\n', ' ') for x in us if x['t'])
WK = os.path.join(ROOT, 'backtest/weekly')
IX = json.load(open(WK + '/index.json', encoding='utf8'))
ID = max(i['id'] for i in IX['issues'])


def kept():
    """시스템이 기억하는 이 앱의 위젯 번호와 종류"""
    s = sh('dumpsys appwidget')
    return sorted(set(re.findall(r'\[AppWidgetId id=(\d+)[^\n]*?\}?\s*[\s\S]{0,400}?provider=\S*?\{[^}]*?' + re.escape(PK) + r'/kr\.jigeumini\.widget\.(W\d)', s))) or sorted(set(re.findall(r'id=(\d+)[\s\S]{0,300}?widget\.(W\d)', s)))


def data():
    s = sh(f'run-as {PK} cat files/brief.json')
    try:
        return json.loads(s[s.index('{'):])
    except ValueError:
        return {}


def run(job=1):
    print('RUN', sh(f'cmd jobscheduler run -f {PK} {job}').strip()[:120], flush=True)


# ── 1. 지난 판 → 새 판
fold(True)
v0 = code()
board('9,380,430,0;1,380,230,0')
ok('지난 판에서 자료 받음', bool(wait(lambda: snap().get('st'), 120)), f'버전 {v0}')
s0, w0 = snap(), kept()
shot('60-before')
print(adb('install', '-r', '-g', NEW, t=180).strip())
time.sleep(4)
s1, w1 = snap(), kept()
ok('덮어쓰기: 새 판으로 바뀜', code() > v0, f'{v0} → {code()}')
ok('덮어쓰기: 붙인 위젯이 그대로', bool(w0) and w0 == w1, f'{w0} → {w1}')
ok('덮어쓰기: 받은 자료가 그대로', s0 == s1)
ok('새 위젯이 목록에 들어감', '.W7' in sh('dumpsys appwidget'))
sh(f'pm grant {PK} android.permission.ACCESS_LOCAL_NETWORK')
print(sh(f'appwidget grantbind --package {PK} --user 0').strip())

# ── 2. 처음 붙이기
n0 = nlog()
board('7,350,660,0')
J = wait(lambda: (lambda x: x if x.get('c') else None)(data()), 90)
ok('주간 브리핑을 받음', bool(J) and J['id'].endswith(ID[3:]), J and J.get('id'))
if not J:
    print('PREFS', {k: v for k, v in prefs().items() if k != 'snap'})
    print(sh('logcat -d -t 500 | grep -iE "jigeumini|chromium|AndroidRuntime|JobScheduler" | tail -60'))
    shot('61-fail')
    srv.kill()
    sys.exit(1)
time.sleep(4)
H = J['c']['hero']
us = mine()
ok('첫 칸: 이번 주 결론', bool(find(H['h'], us)), texts(us)[:160])
shot('61-long-light')


def through(tag, want, pics, n=14, save=False):
    """목록을 끝까지 밀며 모든 칸의 제목과 그림이 한 번씩 나오는지"""
    seen, im, same, k = set(), set(), 0, 0
    for _ in range(n):
        us = mine()
        now = {x['t'] for x in us if x['t']}
        im |= {x['d'] for x in us if x['d'].endswith('그래프') and x['b'][3] - x['b'][1] > 20 * DP}
        same = 0 if now - seen else same + 1
        seen |= now
        g = next((x['b'] for x in us if x['id'] == 'bl'), None)
        if same >= 2 or not g:
            break
        x, h = (g[0] + g[2]) // 2, g[3] - g[1]
        sh(f'input swipe {x} {g[3] - h // 8} {x} {g[1] + h // 6} 900')
        time.sleep(1)
        k += 1
        if save and same == 0:
            shot(f'{save}-{k}')
    miss = [w for w in want if w not in seen]
    ok(tag + ' · 끝까지 밀면 모든 칸', not miss, f'{len(want) - len(miss)}/{len(want)} {miss}')
    ok(tag + ' · 그림', len(im) >= pics, sorted(im))
    ok(tag + ' · 빈 값 없음', not any(re.search(r'undefined|NaN|null', s) for s in seen))
    ok(tag + ' · 글자에 별표가 남지 않음', not any('**' in s for s in seen))


one = [J['c'][k].get('h', '') for k in J['one']]
one = [h for h in one if h]
through('긴 위젯', one, max(3, len(one) - 3), save='61-long')

# ── 3. 크기
board('7,350,420,0')
time.sleep(2)
shot('62-big-light')
through('대형', [b.get('h', '') for b in J['big'] if b.get('h')] + [J['c'][k]['h'] for k in J['rest'] if J['c'][k].get('h')], 3)
board('7,350,190,0;7,165,185,0;7,165,240,0')
time.sleep(2)
us = mine()
ok('중형·소형: 그림과 결론', len([x for x in us if x['d'] == '주간 브리핑 그래프' and x['b'][3] - x['b'][1] > 40 * DP]) == 3, texts(us)[:200])
shot('63-small-light')
a = grab()
ok('위젯 오류 없음', not any('add widget' in x['t'] for x in us), sh('logcat -d | grep -iE "AppWidgetHostView|ActionException|InflateException" | tail -6')[:600])
sh('logcat -c; cmd uimode night yes')
time.sleep(4)
b = grab()
ok('어두운 화면: 앱이 다시 그리지 않아도 바뀜', sum(a.convert('L').histogram()[200:]) > 2 * sum(b.convert('L').histogram()[200:]))
shot('63-small-dark')
board('7,350,660,0')
time.sleep(3)
shot('61-long-dark')
sh('cmd uimode night no')
ok('펼친 화면으로 바뀜', fold(False))
board('7,660,700,0')
time.sleep(3)
us = mine()
shot('64-wide-light')
d = [[J['c'][k].get('h', '') for k in c] for c in J['duo']]
ok('펼친 화면: 두 줄', all(any(find(h, us) for h in c if h) for c in d), texts(us)[:200])
print('CRASH', sh('logcat -d -b crash | grep -E "Process:|Exception|Error" | tail -8').strip()[:900], flush=True)
ok('명령이 너무 크다는 오류 없음', not re.search(r'TransactionTooLarge|exceeds maximum bitmap|RemoteViews.*(Exception|too large)', sh('logcat -d')))

# ── 4. 누르면 그 주의 브리핑으로
fold(True)
n1 = nlog()
run()
time.sleep(8)
L = open(LOG).read().splitlines()[n1:]
ok('이 위젯만 있으면 작은 목록만 확인', 0 < len(L) <= 2 and not any('signals.json' in x or 'index.html' in x for x in L), L)
label = next((i.get('label') for i in IX['issues'] if i['id'] == ID), '')
go('weekly', lambda us: find(H['h'], us), ['지금이니 주간 브리핑', H['h'], label], big='7,350,660,0', wait_s=60)
us = ui()
print('SITE', texts([x for x in us if x['p'] == PK])[:400])

# ── 5. 새 호 · 일부 자료 없음 · 수신 실패 · 지난 호 표시
NX = 'wr-2027-02-06'
os.makedirs(OVER + '/backtest/weekly', exist_ok=True)
for k in ('wr', 'wx'):   # 먼저 해설(wv) 없이 올라온 경우: 지난 호를 그대로 둔다
    w = json.load(open(f'{WK}/{k}-{ID[3:]}.json', encoding='utf8'))
    w['id'] = k + '-' + NX[3:] if str(w.get('id', '')).startswith('w') else w.get('id')
    json.dump(w, open(f'{OVER}/backtest/weekly/{k}-{NX[3:]}.json', 'w', encoding='utf8'), ensure_ascii=False)
x = copy.deepcopy(IX)
x['issues'] = x['issues'] + [dict(x['issues'][-1], id=NX, sha='0' * 16)]
json.dump(x, open(OVER + '/backtest/weekly/index.json', 'w', encoding='utf8'), ensure_ascii=False)
sh('input keyevent KEYCODE_HOME')
board('7,350,660,0')
run()
ok('해설이 아직 없으면 지난 호를 그대로', bool(wait(lambda: prefs().get('bfail', 0) > prefs().get('bok', 0), 90)) and data() == J and bool(find(H['h'], mine())))
json.dump(json.load(open(f'{WK}/wv-{ID[3:]}.json', encoding='utf8')), open(f'{OVER}/backtest/weekly/wv-{NX[3:]}.json', 'w', encoding='utf8'), ensure_ascii=False)
run()
q = wait(lambda: (lambda d: d if d.get('id', '').endswith(NX[3:]) else None)(data()), 60)
ok('새 호가 나오면 바뀜', bool(q))
time.sleep(3)
ok('점검 자료가 아직 없어도 나머지는 나옴', bool(q) and bool(find(q['c']['hero']['h'], mine())), q and q['one'])
shot('65-new')
open(OVER + '/DOWN', 'w').close()
run()
p = wait(lambda: (lambda p: p if p.get('bfail', 0) > p.get('bok', 0) else None)(prefs()), 90)
time.sleep(2)
ok('못 받아도 이전 것을 그대로', bool(p) and data() == q and bool(find(q['c']['hero']['h'], mine())))
os.remove(OVER + '/DOWN')
x['next'] = dict(x.get('next') or {}, at='2026-12-31T09:00+09:00')
json.dump(x, open(OVER + '/backtest/weekly/index.json', 'w', encoding='utf8'), ensure_ascii=False)
run()
ok('다음 호가 늦으면 이전 자료라고 표시', bool(wait(lambda: find('이전 자료', mine()), 40)))
shot('65-old')

# ── 6. 앱에서 붙이기
sh(f'am start -W -n {PK}/kr.jigeumini.widget.MainActivity')
time.sleep(3)
ok('앱 목록에 주간 브리핑 붙이기', bool(button('주간 브리핑', '붙이기')))
shot('66-app')
srv.kill()
print('BAD', len(bad), bad)
sys.exit(1 if bad else 0)
