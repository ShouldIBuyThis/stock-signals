#!/usr/bin/env python3
"""꽉 찬 위젯(4×6)과, 작은 위젯의 등급별 종목 이름을 본다.  python3 full.py <저장소> <시험판.apk> <결과 폴더>
  크기마다 글자가 눌려 잘리지 않는지 · 종목 수가 맞는지 · 자료가 없거나 오래됐을 때 그렇게 적는지 · 눌렀을 때 맞는 화면으로 가는지."""
import copy, os, re, subprocess, sys, time
src = open(__file__.replace('full.py', 'drive.py'), encoding='utf8').read().split('# ── 준비')[0]
exec(compile(src, 'drive.py', 'exec'))
srv = subprocess.Popen([sys.executable, os.path.join(os.path.dirname(os.path.abspath(__file__)), 'server.py'), ROOT, OVER, LOG])
time.sleep(1)
names = dict((m.group(2).lower(), m.group(1)) for m in re.finditer(r"identifier=(\d+), name='([^']+)'", sh('cmd device_state print-states')))
FOLD = next((v for k, v in names.items() if 'closed' in k or k == 'folded'), '0')
OPEN = next((v for k, v in names.items() if k in ('opened', 'open', 'unfolded')), '2')
print(adb('install', '-r', '-g', APK, t=180).strip())
sh('settings put global hide_error_dialogs 1; settings put global window_animation_scale 0; settings put global transition_animation_scale 0; settings put global animator_duration_scale 0; settings put secure immersive_mode_confirmations confirmed; cmd uimode night no; settings put system time_12_24 24; svc power stayon true')
sh(f'appwidget grantbind --package {PK} --user 0')
DP = int((re.findall(r'(\d+)\s*$', sh('wm density').strip()) or ['420'])[0]) / 160
print('DEVICE API', sh('getprop ro.build.version.sdk').strip(), '배율', DP)
snap = lambda: json.loads(prefs().get('snap') or '{}')
ORDER = ['gold', 'strict', 'multi', 'strong']
LABEL = {'gold': '황금', 'strict': '기회', 'multi': '정밀', 'strong': '매수'}
brief = lambda s: s['t'] if re.fullmatch(r'[A-Z-]+', s['t']) else s['n']


def check(tag, S, lines=True):
    """글자가 눌려 잘렸는지, 등급 순서와 종목 수가 맞는지"""
    us = [x for x in ui() if x['t'] and x['p'] == PK]
    flat = [(x['t'][:18], round((x['b'][3] - x['b'][1]) / DP, 1)) for x in us if (x['b'][3] - x['b'][1]) / DP < 9.5 or x['b'][2] <= x['b'][0]]
    ok(tag + ' · 잘린 글자 없음', bool(us) and not flat, flat[:4])
    if lines:
        k = [x['t'] for x in us if x['id'] == 'k' and x['t'] in LABEL.values()]
        n = [x['t'].replace('\n', ' · ') for x in us if x['id'] == 'n' and x['b'][0] > 0]
        have = [LABEL[g] for g in ORDER if any(s['k'] == g for s in S['st'])]
        print('NAMES', tag, k, [y for y in n if any(brief(s) in y for s in S['st'])], flush=True)
        ok(tag + ' · 등급 순서', k == have[:len(k)] or k == have[-len(k):], (k, have))
        seen = {brief(s) for s in S['st'] if any(re.search(r'(^|· |\s)' + re.escape(brief(s)) + r'($| ·|\s)', y) for y in n) or any(x['t'] == s['n'] for x in us)}
        more = sum(int(q) for y in n for q in re.findall(r'외 (\d+)', y))
        ok(tag + ' · 보이는 종목 + 외 N = 전체', len(seen) + more == len(S['st']), f"{len(seen)} + {more} / {len(S['st'])}")
    return us


def cards():
    """누를 수 있는 칸(카드)과 줄의 위치 — check()는 글자만 돌려주므로 따로 읽는다"""
    return [x for x in ui() if x['p'] == PK and x['b'][2] > x['b'][0] and x['b'][3] > x['b'][1]]


def slack(tag):
    """신호 칸에 한 줄 넘게 빈 자리가 남지 않는지 — 남으면 높이를 실제보다 크게 재고 있다는 뜻"""
    us = cards()
    g = next((x['b'] for x in us if x['id'] == 'sig'), None)
    inn = [x['b'] for x in us if g and x['id'] in ('r', 'k', 'n', 'nm') and x['b'][1] >= g[1] and x['b'][3] <= g[3]]
    free = round((g[3] - g[1] - (max(b[3] for b in inn) - min(b[1] for b in inn))) / DP - 10) if inn else None
    log = (re.findall(r'JGFIT\s*: (.*)', sh('logcat -d -s JGFIT:I | tail -3')) or ['?'])[-1]
    print('FIT', tag, '빈 자리', free, '|', log, '' if inn else sorted({x['id'] for x in us}), flush=True)
    ok(tag + ' · 신호 칸에 한 줄 넘게 빈 자리 없음', free is not None and -2 <= free <= 26, free)


def hole(tag):
    """펼친 화면에서 신호 칸·옵션·경제 칸에 주도 테마 한 칸(약 60dp)만큼 빈 자리가 남지 않는지"""
    us = cards()
    o = {}
    for k in ('sig', 'eco'):
        g = next((x['b'] for x in us if x['id'] == k), None)
        inn = [x['b'] for x in us if g and (x['t'] or x['id'] == 'r') and x['b'][0] >= g[0] and x['b'][2] <= g[2] and x['b'][1] >= g[1] and x['b'][3] <= g[3]]
        o[k] = round((g[3] - g[1] - (max(b[3] for b in inn) - min(b[1] for b in inn))) / DP) if inn else 999
    print('HOLE', tag, o, '|', (re.findall(r'JGFIT\s*: (.*)', sh('logcat -d -s JGFIT:I | tail -3')) or ['?'])[-1], flush=True)
    ok(tag + ' · 펼친 화면 빈 자리', max(o.values()) <= 60, o)


def blocks(tag, us):
    """꽉 찬 위젯에서 자리가 모자라 빠진 칸"""
    have = ' | '.join(x['t'].replace('\n', ' ') for x in us)
    th = [S['th'][k][0] for k in ('us', 'kr') if S['th'].get(k)]
    want = {'헤드라인': [E['h'][0]], '관찰': E['up']['n'][:2] + E['dn']['n'][:2], '게이지': [g['s'] for g in E['g']], '뉴스': [E['nw']['g'][0][0]], '주도 테마': [y for x in th for y in x], 'AI': [(S['ai']['picks'] or S['ai']['top'])[0]], '로봇': ['나스닥100']}
    soft = {'설명 한 줄': [E['p'][:14]], '관찰 이유': [E['up']['w'][:8]], '맨 아래 지표': ['ec_f']}
    print('BLOCKS', tag, '· 줄인 것', [k for k, v in soft.items() if not all(y in have or any(x['id'] == y for x in us) for y in v)] + (['테마·AI·로봇 한 줄씩'] if '미국 주도' in have and '미국 주도 테마' not in have else []), flush=True)
    return [k for k, v in want.items() if not all(y in have for y in v)]


# ── 1. 작은 위젯만 있을 때는 옵션·경제를 받지 않는다 → 꽉 찬 위젯을 붙이면 스스로 받는다
fold(True)
s0 = nlog()
board('4,380,190,0;2,185,185,0;2,175,185,1')
p = wait(lambda: (lambda x: x if x.get('snap') else None)(prefs()), 120)
ok('첫 자료 받음', bool(p))
if not p:
    print('받은 요청', open(LOG).read().split('\n')[-12:] if os.path.exists(LOG) else '없음')
    print('저장된 값', {k: str(v)[:80] for k, v in prefs().items()})
    print(sh('dumpsys jobscheduler | grep -A12 "' + PK + '" | head -40'))
    print(sh('logcat -d -t 4000 | grep -iE "jigeumini|chromium|webview|AndroidRuntime|ANR|WM-" | tail -90'))
    sys.exit(1)
S = json.loads(p['snap'])
print('NET 작은 위젯만', net(s0), 'eco' in S)
ok('작은 위젯만 있으면 옵션·경제는 안 받음', not S.get('eco') and net(s0)[2] == 5, net(s0))
time.sleep(1.5)
check('중형·소형', S, False)
shot('31-small')
s1 = nlog()
board('9,380,690,0')
us = ui()
ok('옵션·경제를 기다리는 동안에도 나머지는 그림', bool(find('신호 ', us)) and any(x['id'] == 'nm' for x in us), sorted({x['t'][:20] for x in us})[:6])
shot('30-full-wait')
p = wait(lambda: (lambda x: x if '"eco"' in x.get('snap', '') and json.loads(x['snap']).get('eco') else None)(prefs()), 120)
ok('꽉 찬 위젯을 붙이면 옵션·경제까지 받음', bool(p), p and f"요청 {net(s1)} · 계산 {json.loads(p['snap'])['ms'] / 1000:.1f}초")
if not p:
    print('PREFS', {k: str(v)[:200] for k, v in prefs().items()})
    shot('30-fail')
    sys.exit(1)
S = json.loads(p['snap'])
E = S['eco']
print('@@ECO ' + json.dumps(E, ensure_ascii=False))
time.sleep(2)

# ── 2. 크기별
us = check('접은 화면 큰 칸', S)
shot('30-full')
slack('접은 화면 큰 칸')
have = ' | '.join(x['t'].replace('\n', ' ') for x in us)
ok('옵션·경제: 헤드라인·국면', E['h'][0] in have and E['rg'] in have)
ok('옵션·경제: 긍정·주의 관찰', all(x in have for x in E['up']['n'][:2] + E['dn']['n'][:2]))
ok('옵션·경제: 게이지 네 개', all(g['n'] in have and str(g['v']) in have and g['s'] in have for g in E['g']))
ok('뉴스', '평소보다 늘어난 뉴스' in have and E['nw']['g'][0][0] in have)
ok('AI·로봇·주도 테마', not blocks('접은 화면 큰 칸', us))
for i, b in enumerate(['9,380,610,0', '9,336,640,0', '9,360,480,0', '9,380,400,0', '9,300,560,0', '9,350,590,0', '9,380,760,0']):
    board(b)
    us = check(b, S)
    slack(b)
    gone = blocks(b, us)
    if int(b.split(',')[2]) >= 590:
        ok(b + ' · 빠진 칸 없음', not gone, gone)
    shot(f'32-full-{i + 1}')
s2, a = nlog(), prefs()
board('9,380,690,0')
tap(again(ui()))
q = wait(lambda: (lambda x: x if x.get('ok', 0) > a['ok'] else None)(prefs()), 40)
ok('바뀐 것 없으면 받지 않음(뉴스·환율 파일까지 6개 확인)', bool(q) and net(s2)[2:] == (6, 0), net(s2))
sh('cmd uimode night yes')
time.sleep(4)
board('9,380,690,0')
us = check('꽉 찬 위젯 다크', S)
shot('33-full-dark')
im = grab().convert('L')
lit = {}
for x in cards():
    if x['id'] in ('sig', 'eco', 'nw', 'tu', 'tk', 'ai', 'rb', 'r'):
        h = im.crop(x['b']).histogram()
        lit[f"{x['id']}@{round(x['b'][1] / DP)}"] = round(sum(h[128:]) / max(1, sum(h)), 2)
ok('꽉 찬 위젯 다크 · 모든 칸이 어두운 바탕', {'sig', 'eco', 'nw'} <= {k.split('@')[0] for k in lit} and max(lit.values()) < .3, lit)   # 밝은 점의 비율. 글자만 밝아야 한다
board('4,380,190,0;4,380,190,1;2,185,185,0;2,175,185,1')
check('중형·소형 다크', S, False)
shot('33-small-dark')
sh('cmd uimode night no')
time.sleep(2)
for i, b in enumerate(['4,380,190,0;4,380,230,0', '4,380,190,1;4,380,230,1', '4,336,140,0;4,336,150,1', '2,185,185,0;2,175,185,1', '2,160,140,0;2,160,140,1;2,185,230,0;2,175,230,1']):
    board(b)
    check(b, S, False)
    shot(f'34-small-{i + 1}')
for i, b in enumerate(['4,380,190,0', '4,380,190,1', '2,185,185,0', '2,175,185,1', '2,160,140,0', '4,336,140,1']):
    board(b)
    check(b, S)

# ── 3. 펼친 화면
ok('펼친 화면으로 바뀜', fold(False))
for i, b in enumerate(['9,650,600,0', '9,650,480,0', '9,380,620,0;4,350,185,0;2,165,185,0;2,165,185,1', '9,650,690,0']):
    board(b)
    us = check(b, S, i != 2)
    if i != 2:
        ok(b + ' · 빠진 칸 없음', not blocks(b, us), blocks(b, us))
        hole(b)
    shot(f'35-open-{i + 1}')
fold(True)

# ── 4. 시험용 값: 신호가 아주 많을 때 · 하나도 없을 때 · 옵션·경제를 못 받았을 때 · 오래된 값일 때
raw = sh(f'run-as {PK} cat shared_prefs/w.xml')
raw = raw[raw.index('<?xml'):]


def fake(f):
    r = ET.fromstring(raw)
    n = next(n for n in r.iter('string') if n.get('name') == 'snap')
    z = json.loads(n.text)
    f(z)
    n.text = json.dumps(z, ensure_ascii=False)
    put("<?xml version='1.0' encoding='utf-8' standalone='yes' ?>\n" + ET.tostring(r, encoding='unicode'))
    return z


def many(z):
    old = copy.deepcopy(z['st'])
    for g, m in (('gold', 4), ('strict', 7), ('multi', 16), ('strong', 21)):
        for i in range(m):
            t = f'{"GSMB"[ORDER.index(g)]}{chr(65 + i)}{"XYZ"[i % 3]}'
            old.append(dict(old[0], t=t, n=t + ' 홀딩스', k=g))
    z['st'] = old[::-1]
    z['n'] = {**z['n'], **{g: sum(s['k'] == g for s in old) for g in ORDER}, 'all': len(old)}
    z['eco']['h'] = ['실물경제는 뚜렷하게 좋아지는데', '나스닥 단기 추세는 약해지고 있어요.']
    z['eco']['up'] = {'n': ['우주항공·방산', '소프트웨어·클라우드'], 'w': '다섯 지표 중 3개 이상이 상위 25%'}
    z['eco']['g'][3] = dict(z['eco']['g'][3], s='높은 긴장 주의')


def show(b, want):
    board(b)
    return wait(lambda: find(want, ui()), 40) or (board(b), time.sleep(3))


Z = fake(many)
for i, b in enumerate(['9,380,690,0', '9,336,560,0', '4,380,190,0;4,380,190,1', '2,185,185,0;2,175,185,1']):
    show(b, 'GAX')
    check('신호 많음 ' + b, Z, ';' not in b)
    shot(f'36-many-{i + 1}')
for b in ('4,380,190,0', '4,380,190,1', '2,185,185,0', '2,175,185,1'):
    show(b, 'GAX')
    check('신호 많음 ' + b, Z)


def nil(z):
    z['st'] = []
    z['n'] = {**z['n'], **{g: 0 for g in ORDER}, 'all': 0}
    z.pop('eco')


fake(nil)
show('9,380,560,0', '지금 켜진 신호가 없어요')
us = ui()
ok('신호가 없으면 없다고 적음', bool(find('지금 켜진 신호가 없어요', us)))
ok('옵션·경제를 못 받았으면 그렇게 적음', bool(find('옵션·경제 요약을', us)))
shot('37-none')
Z = fake(lambda z: (z.update(ecoOld=True), z['eco'].update(nw=None)))
show('9,380,690,0', '이전 자료')
ok('오래된 옵션·경제는 이전 자료로 적음', bool(find('이전 자료', ui())))
check('뉴스 없음', Z)
shot('38-old')
put(raw)
board('9,380,690,0')
wait(lambda: find(E['rg'], ui()), 30)

# ── 5. 눌러서 이동
W = '9,380,690,0'
go('full-econ', lambda u: next((x for x in u if x['id'] == 'ec_h'), None), ['오늘의 시장 브리핑', E['h'][0]], W, 90)
go('full-news', lambda u: next((x for x in u if x['id'] == 'nw_t'), None), ['오늘의 시장 브리핑', E['h'][0]], W, 90)
go('full-signals', lambda u: next((x for x in u if x['id'] == 'big'), None), ['시그널 브리핑'], W)
robot = lambda u: next((x for x in u if x['id'] == 'rb_t'), None) or find('로봇 운영', u)   # 자리에 따라 칸으로도, 한 줄로도 나온다
go('full-robot', robot, ['모의매매 로봇', '모의투자'], W, 90)
go('full-robot-card', robot, ['모의매매 로봇', '모의투자'], '9,380,760,0', 90)
# 꽉 찬 위젯을 작게 줄여도 빈 화면이 되지 않는다
board('9,336,300,0')
us = check('꽉 찬 위젯을 작게', S, False)
ok('꽉 찬 위젯을 작게 줄여도 신호가 나옴', any(str(len(S['st'])) in x['t'] for x in us), [x['t'][:16] for x in us][:8])
shot('38-shrunk')
go('small-names', lambda u: next((x for x in u if x['id'] == 'n'), None), ['시그널 브리핑'], '2,185,185,0')

# ── 6. 실제 바탕화면에 붙이기
sh(f'am start -W -n {PK}/kr.jigeumini.widget.MainActivity')
time.sleep(2)
shot('39-app')
tap(wait(lambda: find('붙이기', ui(), 0, True), 20))
b = wait(lambda: next((x for x in ui() if x['t'].lower() in ('add to home screen', 'add automatically', 'add')), None), 15)
shot('39-pin')
ok('꽉 찬 위젯 붙이기', bool(b), sh('logcat -d -t 600 | grep -iE "AddItem|pinItem|PinRequest|WidgetsModel" | tail -6')[-700:] if not b else '')
if b:
    tap(b)
time.sleep(4)
sh('input keyevent KEYCODE_HOME')
time.sleep(3)
for _ in range(4):
    if next((x for x in ui() if x['id'] == 'ec_h'), None):
        break
    sh('input swipe 900 1200 150 1200 200')
    time.sleep(2)
us = ui()
ok('바탕화면의 꽉 찬 위젯', any(x['id'] == 'ec_h' for x in us), [x['b'] for x in us if x['id'] == 'eco'])
shot('39-home')
c = sh('logcat -d -b crash | head -40').strip()
ok('앱 멈춤 없음', 'jigeumini' not in c, c[:900] if 'jigeumini' in c else '')
print('RESULT', 'ALL OK' if not bad else 'BAD ' + ' / '.join(bad), f'{time.time() - t0:.0f}초')
srv.kill()
sys.exit(1 if bad else 0)
