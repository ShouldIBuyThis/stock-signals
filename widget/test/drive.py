#!/usr/bin/env python3
"""가상 기기에서 위젯을 실제로 눌러 보며 확인한다. (lab-quick에서 실행 · 저장소 파일은 바꾸지 않음)
  python3 drive.py <저장소> <시험판.apk> <결과 폴더>
  사이트 대신 server.py가 저장소의 같은 파일을 내보내므로 자료 변경·수신 실패를 마음대로 만들 수 있다."""
import io, json, os, re, subprocess, sys, time, xml.etree.ElementTree as ET
from PIL import Image
ROOT, APK, OUT = sys.argv[1:4]
PK, OVER, LOG = 'kr.jigeumini.widget.check', OUT + '/over', OUT + '/server.log'
os.makedirs(OVER + '/backtest', exist_ok=True)
bad, t0 = [], time.time()


def adb(*a, raw=False, t=60):
    try:
        r = subprocess.run(['adb', *a], capture_output=True, timeout=t)
    except subprocess.TimeoutExpired:
        return b'' if raw else ''
    return r.stdout if raw else (r.stdout + r.stderr).decode('utf8', 'replace')


sh = lambda c, t=60: adb('shell', c, t=t)


def ok(name, cond, info=''):
    print(('OK  ' if cond else 'BAD ') + name + (' · ' + str(info) if info != '' else ''), flush=True)
    if not cond:
        bad.append(name)


def grab():
    """지금 화면. 안드로이드 17 가상 기기는 기기 안에서 화면을 찍으면 그림 장치가 멈춰서 바깥에서 찍는다"""
    for _ in range(4):
        if int(re.sub(r'\D', '', sh('getprop ro.build.version.sdk')) or 0) >= 37:
            d = f'{OUT}/cap/{time.time():.0f}'
            os.makedirs(d, exist_ok=True)
            m = adb('emu', 'screenrecord', 'screenshot', d)
            time.sleep(1)
            f = [os.path.join(d, x) for x in os.listdir(d)]
            b = open(f[0], 'rb').read() if f else b''
            if not b:
                print('CAP', m.strip()[:200], flush=True)
        else:
            b = adb('exec-out', 'screencap', '-p', raw=True)
        i = b.find(b'\x89PNG')
        if i >= 0 and len(b) > 5000:
            return Image.open(io.BytesIO(b[i:])).convert('RGB')
        time.sleep(3)
    return Image.new('RGB', (100, 100))


def shot(n, crop=None):
    if int(re.sub(r'\D', '', sh('getprop ro.build.version.sdk')) or 0) >= 37:
        ui()   # 가린 창이 있으면 닫는다
    im = grab()
    if im.width < 200:
        return ok('화면 찍기 ' + n, False)
    if crop:
        im = im.crop(crop)
    im.save(f'{OUT}/{n}.webp', quality=80)
    print('SHOT', n, im.size, flush=True)


def ui():
    for _ in range(7):
        sh('rm -f /sdcard/u.xml; uiautomator dump /sdcard/u.xml', 40)
        s = sh('cat /sdcard/u.xml')
        i = s.find('<?xml')
        if i >= 0:
            try:
                r = ET.fromstring(s[i:].strip())
            except ET.ParseError:
                continue
            o = []
            for n in r.iter('node'):
                b = [int(x) for x in re.findall(r'-?\d+', n.get('bounds', ''))]
                o.append(dict(t=n.get('text', ''), d=n.get('content-desc', ''), id=n.get('resource-id', '').split('/')[-1], b=b, p=n.get('package', '')))
            x = next((n for n in o if n['t'] == 'Close app'), None)
            if x:   # 가상 기기의 다른 앱(전화 등)이 멈췄다는 창이 가리면 닫고 다시 본다
                t = next((n['t'] for n in o if 'stopping' in n['t'] or 'stopped' in n['t']), '')
                print('DIALOG', t, flush=True)
                if '지금이니' in t:
                    bad.append('앱 멈춤: ' + t)
                sh('input tap %d %d' % ((x['b'][0] + x['b'][2]) // 2, (x['b'][1] + x['b'][3]) // 2))
                time.sleep(1)
                continue
            return o
        time.sleep(1)
    return []


def find(s, us=None, k=0, exact=False):
    m = [n for n in (us if us is not None else ui()) if (n['t'] == s or n['d'] == s if exact else s in n['t'] or s in n['d'])]
    return m[k] if len(m) > k else None


def button(name, label, n=6):
    """앱의 위젯 목록에서 그 위젯 이름 아래 단추. 화면 아래에 있으면 사람처럼 밀어서 찾는다(아래쪽 손짓 막대에 걸친 것은 더 민다)"""
    w, h = map(int, re.findall(r'(\d+)x(\d+)', sh('wm size'))[-1])
    dp = int(re.findall(r'\d+', sh('wm density'))[-1]) / 160
    for _ in range(n):
        us = ui()
        t = next((x['b'] for x in us if x['t'] == name), None)
        b = sorted((x for x in us if t and x['t'] == label and x['b'][1] >= t[3]), key=lambda x: x['b'][1])[:1]
        if b and b[0]['b'][1] - t[3] < 90 * dp and b[0]['b'][3] < h - 40 * dp:
            return b[0]
        sh(f'input swipe {w // 2} {h * 7 // 10} {w // 2} {h * 4 // 10} 600')
        time.sleep(1)
    return None


def again(us):
    """새로고침 단추. 안드로이드 17은 처음에 화면 맨 위에 안내 말풍선을 띄워 첫 위젯의 단추를 가리므로 그 아래 것을 고른다"""
    return next((x for x in us or [] if '새로고침' in x['t'] + x['d'] and x['b'][1] > 330), None) or find('새로고침', us)


def look(why):
    """누를 것이 안 보일 때 무엇이 앞에 있는지 남긴다"""
    us = ui() or []
    print('LOOK', why, '|', (re.findall(r'topResumedActivity=(.*)', sh('dumpsys activity activities')) or ['?'])[0][:120], '|', re.findall(r'mCurrentFocus=(.*)', sh('dumpsys window displays'))[:1], '|', sorted({x['p'] for x in us}), [x['t'] for x in us if x['t']][:12], flush=True)
    print(sh('logcat -d -b crash | grep -E "Process:|Exception|Error" | tail -12').strip()[:1500], flush=True)


SYS = []


def system(tag):
    """가상 기기의 시스템이 중간에 다시 시작됐는지 남긴다 — 앱 문제와 시험 환경 문제를 가르기 위한 기록"""
    p = sh('pidof system_server').strip()
    if SYS and SYS[-1] != p:
        print('SYSTEM 다시 시작됨', tag, SYS[-1], '→', p, '|', sh('dumpsys dropbox | grep -iE "system_server|SYSTEM_RESTART|anr|watchdog|crash" | tail -8').strip()[:900], flush=True)
        print(sh('for t in system_server_watchdog system_server_crash system_server_anr; do dumpsys dropbox --print $t 2>/dev/null | grep -vE "^$" | head -25 | cut -c1-200; done').strip()[:4000], flush=True)
        print(sh('dumpsys dropbox --print system_server_lowmem 2>/dev/null | grep -vE "^$" | head -45 | cut -c1-160').strip()[:5000], flush=True)
    SYS.append(p)
    free = re.findall(r'(MemTotal|MemAvailable|SwapFree):\s+(\d+)', sh('cat /proc/meminfo'))
    use = lambda n: (re.findall(r'TOTAL PSS:\s+(\d+)', sh('dumpsys meminfo ' + n, 40)) or ['0'])[0]
    print('MEM', tag, ' '.join(f'{k} {int(v) // 1024}MB' for k, v in free), '| 이 앱', int(use(PK)) // 1024, '| 시스템', int(use('system')) // 1024, '| 시스템 화면', int(use('com.android.systemui')) // 1024, flush=True)
    return p


def steady(t=300):
    """시스템이 다시 시작된 직후에는 화면 읽기 도구도 바탕화면도 준비되지 않는다 — 같은 시스템이 이어지고 화면을 읽을 수 있을 때까지 기다린다"""
    e, last, n = time.time() + t, '', 0
    while time.time() < e:
        p = sh('pidof system_server').strip()
        n = n + 1 if p and p == last and sh('getprop sys.boot_completed').strip() == '1' and ui() else 0
        last = p
        if n >= 3:
            sh('input keyevent KEYCODE_WAKEUP; wm dismiss-keyguard')
            return True
        time.sleep(4)
    return False


def redo(name, f, n=4):
    """f를 한 번 한다. 도중에 가상 기기의 시스템이 다시 시작됐을 때만(기록을 남기고) 다시 한다 — 앱이 틀린 것은 그대로 실패로 둔다"""
    for _ in range(n):
        p = system(name)
        r = f()
        if sh('pidof system_server').strip() == p:
            break
        system(name + ' 도중')
        print('REDO', name, steady(), flush=True)
    return r


def tap(n):
    if not n:
        look('누를 곳 없음')
        grab().save(OUT + '/99-look.webp', quality=80)
    x, y = (n['b'][0] + n['b'][2]) // 2, (n['b'][1] + n['b'][3]) // 2
    sh(f'input tap {x} {y}')


def prefs():
    s = sh(f'run-as {PK} cat shared_prefs/w.xml')
    try:
        r = ET.fromstring(s[s.index('<?xml'):])
    except (ValueError, ET.ParseError):
        return {}
    return {n.get('name'): (n.text if n.tag == 'string' else int(n.get('value')) if n.tag in ('long', 'int') else n.get('value') == 'true') for n in r}


def wait(f, t=90, step=1.5):
    e = time.time() + t
    while time.time() < e:
        v = f()
        if v:
            return v
        time.sleep(step)
    return None


def net(start):
    L = open(LOG).read().splitlines()[start:] if os.path.exists(LOG) else []
    return len(L), sum(int(x.split()[2]) for x in L), sum(x.startswith('HEAD') for x in L), sum(x.startswith('GET') for x in L)


nlog = lambda: len(open(LOG).read().splitlines()) if os.path.exists(LOG) else 0
now = lambda: int(sh('date +%s%3N').strip()[:13])


def board(s):
    sh(f'am start -W -n {PK}/kr.jigeumini.widget.HostActivity --es set "{s}"')
    time.sleep(2.5)


def fold(on):
    """접기·펼치기 신호와 함께 화면 크기도 실제로 바꾼다(가상 기기는 화면이 하나라 신호만으로는 크기가 그대로다)"""
    sh('cmd device_state state ' + (FOLD if on else OPEN))
    sh('wm size 1080x2520' if on else 'wm size reset')
    time.sleep(6)
    sh('input keyevent KEYCODE_WAKEUP; wm dismiss-keyguard')
    time.sleep(1)
    cur = re.findall(r'cur=(\d+)x(\d+)', sh('dumpsys window displays'))
    print('SCREEN', 'fold' if on else 'open', cur[:1], flush=True)
    return bool(cur) and (int(cur[0][0]) == 1080) == on


def ink(n):
    """그 글자의 가장 진한 점(0~255) — 흐리게 표시됐는지 본다"""
    return grab().convert('L').crop(n['b']).getextrema()[0]


def put(xml):
    """저장된 값을 시험용으로 바꾼다(시험판 앱에서만 된다). 앱이 떠 있으면 덮어쓰므로 먼저 끝낸다."""
    sh('input keyevent KEYCODE_HOME')
    time.sleep(1.5)
    sh(f"run-as {PK} sh -c 'kill -9 $(pidof {PK})'")
    open('/tmp/w.xml', 'w', encoding='utf8').write(xml)
    adb('push', '/tmp/w.xml', '/data/local/tmp/w.xml')
    sh(f"chmod 644 /data/local/tmp/w.xml; run-as {PK} cp /data/local/tmp/w.xml shared_prefs/w.xml")


def go(name, target, want, big='8,380,430,0;4,380,190,0', wait_s=60):
    ok('이동: ' + name, *redo('이동 ' + name, lambda: go1(target, want, big, wait_s)))
    shot('08-go-' + name)


def go1(target, want, big, wait_s):
    board(big)
    n = wait(lambda: target(ui()), 30)
    if not n:
        look('누를 곳 없음')
        return False, '누를 곳 없음'
    tap(n)
    top = lambda: (re.findall(r'topResumedActivity=.*?/(\S+)', sh('dumpsys activity activities')) or [''])[0]
    a = wait(lambda: 'SiteActivity' in top(), 10)
    r = wait(lambda: next((x for w in want for x in [find(w, ui())] if x and x['b'][3] - x['b'][1] > 4), None), wait_s, 1)
    time.sleep(2.5)
    r = next((x for w in want for x in [find(w, ui())] if x and x['b'][3] - x['b'][1] > 4), None)
    H = int(re.findall(r'cur=\d+x(\d+)', sh('dumpsys window displays'))[0])
    return bool(a) and bool(r) and r['b'][1] < H * .75, r and f"'{(r['t'] or r['d'])[:24]}' 위치 {r['b'][1]}/{H}"


# ── 준비
srv = subprocess.Popen([sys.executable, os.path.join(os.path.dirname(os.path.abspath(__file__)), 'server.py'), ROOT, OVER, LOG])
time.sleep(1)
print('DEVICE', sh('getprop ro.build.version.release').strip(), 'API', sh('getprop ro.build.version.sdk').strip(), sh('wm size').strip().replace('\n', ' '), sh('wm density').strip())
st = sh('cmd device_state print-states')
print(st)
names = dict((m.group(2).lower(), m.group(1)) for m in re.finditer(r"identifier=(\d+), name='([^']+)'", st))
FOLD = next((v for k, v in names.items() if 'closed' in k or k == 'folded'), '0')
OPEN = next((v for k, v in names.items() if k in ('opened', 'open', 'unfolded')), '2')
print(adb('install', '-r', '-g', APK, t=180).strip())
sh(f'pm grant {PK} android.permission.ACCESS_LOCAL_NETWORK')   # 안드로이드 17: 시험 서버가 내부망 주소
sh('settings put global hide_error_dialogs 1; settings put global window_animation_scale 0; settings put global transition_animation_scale 0; settings put global animator_duration_scale 0; settings put secure immersive_mode_confirmations confirmed; cmd uimode night no; settings put system time_12_24 24; svc power stayon true')
sh('cmd uimode night yes; sleep 2; cmd uimode night no')   # 위 설정(오류 창 숨기기)은 화면 설정이 한 번 바뀌어야 적용된다
print(sh(f'appwidget grantbind --package {PK} --user 0').strip())
print('WEBVIEW', re.sub(r'\s+', ' ', sh('dumpsys webviewupdate | grep "Current WebView"')).strip())
ALL = '8,350,400,0;8,350,400,1;4,350,185,0;4,350,185,1;2,165,185,0;2,165,185,1'

system('1')
# ── 1. 첫 설치: 자료를 받는 중 → 받은 뒤
fold(False)
s0 = nlog()
board(ALL)
shot('01-first-loading')
p = wait(lambda: (lambda x: x if x.get('snap') else None)(prefs()), 120)
ok('첫 자료 받음', bool(p), p and f"{(p['ok'] - p['busy']) / 1000:.1f}초 · 사이트 계산 {json.loads(p['snap'])['ms'] / 1000:.1f}초")
if not p:
    print('PREFS', prefs())
    print(sh('logcat -d -t 400 | grep -iE "jigeumini|chromium|AndroidRuntime|JobScheduler" | tail -80'))
    shot('01-fail')
    srv.kill()
    sys.exit(1)
n = net(s0)
print('NET first', n)
print('@@SNAP ' + p['snap'])
time.sleep(2)
shot('02-open-light')
us = ui()
S = json.loads(p['snap'])
ok('대형: 신호 수', bool(find(str(S['n']['all']), us, exact=True)))
ok('리스트형: 제목', bool(find(f"{S['n']['all']}종목에서 신호가 켜졌어요", us)))
ok('첫 종목 이름·현재가', bool(find(S['st'][0]['n'], us)) and bool(find(S['st'][0]['p'], us)))
rows = [x['t'] for x in us if x['id'] in ('nm', 'pr', 'ch', 'kd')]
print('ROWS', rows)
print('TEXTS', [x['t'] for x in us if x['t']])

# --second = 새로 켠 기기에서 접은 화면·이동·붙이기·예약만 본다(가상 기기 메모리가 모자라 한 번에 끝까지 못 갈 때 둘로 나눔)
if '--second' in sys.argv:
    ok('접은 화면으로 바뀜', fold(True))
else:
    system('2')
    # ── 2. 바뀐 것이 없을 때의 수동 새로고침 — 표시만 물어보고 끝
    s1, before = nlog(), p['ok']
    tap(again(us))
    p2 = wait(lambda: (lambda x: x if x.get('ok', 0) > before else None)(prefs()), 40)
    n = net(s1)
    ok('바뀐 것 없으면 받지 않음', bool(p2) and n[3] == 0 and n[2] == 4, f'요청 {n}')
    if not p2:
        look('새로고침 뒤 응답 없음')
        print('PREFS', {k: v for k, v in prefs().items() if k != 'snap'}, re.findall(r'JOB #\S+/(\d+)', sh('dumpsys jobscheduler ' + PK)), sh('dumpsys jobscheduler ' + PK + ' | grep -iE "unsatisfied|quota|bucket" | head -8'))

    system('3')
    # ── 3. 인터넷·사이트 장애 — 이전 자료 유지 + 실패 표시
    open(OVER + '/DOWN', 'w').close()
    tap(again(ui()))
    p3 = wait(lambda: (lambda x: x if x.get('fail', 0) > x.get('ok', 0) else None)(prefs()), 60)
    time.sleep(1.5)
    ok('실패해도 이전 자료 유지', bool(p3) and p3['snap'] == p['snap'], p3 and p3.get('why'))
    us = ui()
    ok('실패 표시', bool(find('갱신 실패 · 이전 자료', us)) and bool(find('눌러서 다시 받기', us)))
    ok('실패 때도 종목 보임', bool(find(S['st'][0]['n'], us)))
    shot('03-fail-light')
    faint = ink(find(S['st'][0]['n'], us))
    print('JOBS', re.findall(r'JOB #\S+/(\d+)', sh('dumpsys jobscheduler ' + PK)))

    system('4')
    # ── 4. 다시 연결 + 자료 변경(시험용 값: 실제 픽 3개 선정 · 로봇 보유 중) — '다시 받기' 줄을 눌러 받기
    e = json.load(open(ROOT + '/backtest/econ_dash.json'))
    for c in e['core']:
        if c.get('title', '').startswith('AI 종합'):
            c['abstain'] = False
            for i, r in enumerate(c['rows']):
                r['pick'] = i < 3
            c.setdefault('live', {}).update({'from': '2026-12-18', 'weeks': 3, 'rest': 2, 'last': {'signal': '2026-12-31', 'picks': [{'name': r['name'], 'ret': 1.0} for r in c['rows'][:3]], 'n': 4, 'h': 60, 'done': False, 'ret': 1.23}})
    json.dump(e, open(OVER + '/backtest/econ_dash.json', 'w'), ensure_ascii=False)
    f = json.load(open(ROOT + '/backtest/robot-forward.json'))
    for i in list(f['acc'])[:2]:
        f['acc'][i]['held'] = [{'t': 'X'}]
    json.dump(f, open(OVER + '/backtest/robot-forward.json', 'w'), ensure_ascii=False)
    os.remove(OVER + '/DOWN')
    tap(find('눌러서 다시 받기', us))
    p4 = wait(lambda: (lambda x: x if x.get('ok', 0) > p3['fail'] else None)(prefs()), 90)
    ok('다시 받기로 새 자료 받음', bool(p4) and p4['snap'] != p['snap'])
    time.sleep(2)
    us = ui()
    ok('이번 주 픽 표시', bool(find('이번 주 픽 · ', us)))
    ok('최근 실제 픽 선정일·수익률·경과일', bool(find('최근 실제 픽 12.31', us)) and bool(find('+1.23% · 4거래일', us)))
    ok('로봇 보유 중 표시', bool(find('2개 보유 중', us)))
    shot('04-pick-test')
    n1 = ink(find(S['st'][0]['n'], us))
    ok('이전 자료는 흐리게, 새 자료를 받으면 다시 진하게', faint > n1 + 40, f'{faint} → {n1}')
    for x in ('econ_dash.json', 'robot-forward.json'):
        os.remove(f'{OVER}/backtest/{x}')

    system('5')
    # ── 5. 일부 자료만 실패(로봇 기록) — 그 칸만 이전 자료
    json.dump({}, open(OVER + '/backtest/robot-forward.json', 'w'))
    os.makedirs(OVER + '/backtest', exist_ok=True)
    tap(again(ui()))
    p5 = wait(lambda: (lambda x: x if x.get('read', 0) > p4['read'] else None)(prefs()), 90)
    print('PART', p5 and {k: json.loads(p5['snap']).get(k) for k in ('rbOld', 'aiOld')}, p5 and json.dumps(json.loads(p5['snap'])['rb'], ensure_ascii=False)[:300])
    us = ui()
    q5 = p5 and json.loads(p5['snap'])
    ok('로봇 기록만 못 받으면 그 칸은 이전 값 + 이전 자료 표시', bool(q5) and q5.get('rbOld') is True and q5['rb'] == json.loads(p4['snap'])['rb'] and not q5.get('aiOld') and bool(find('이전 자료', us, exact=True)))
    time.sleep(1.5)
    shot('05-part')
    os.remove(OVER + '/backtest/robot-forward.json')
    tap(again(ui()))
    p6 = wait(lambda: (lambda x: x if x.get('read', 0) > (p5 or p4)['read'] else None)(prefs()), 90)
    ok('원래 자료로 복귀', bool(p6) and {k: v for k, v in json.loads(p6['snap']).items() if k != 'ms'} == {k: v for k, v in S.items() if k != 'ms'})

    system('6')
    # ── 6. 다크 모드 — 다시 받지 않고 색만 바뀐다
    s6 = nlog()
    sh('cmd uimode night yes')
    time.sleep(4)
    shot('06-open-dark')
    ok('다크 전환에 통신 없음', nlog() == s6)
    sh('cmd uimode night no')
    time.sleep(2)

    system('7')
    # ── 7. 접은 화면 크기
    ok('접은 화면으로 바뀜', fold(True))
    for i, s in enumerate(['8,380,430,0;4,380,190,0', '8,380,430,1;4,380,190,1', '8,336,366,0;4,336,165,0;2,160,165,0;2,160,165,1', '8,336,366,1;4,336,140,0;2,150,135,0;2,150,135,1']):
        board(s)
        shot(f'07-fold-{i + 1}')
    sh('cmd uimode night yes')
    time.sleep(3)
    board('8,380,430,0;4,380,190,0')
    shot('07-fold-dark')
    sh('cmd uimode night no')
    time.sleep(2)

    system('7-2')
    # ── 7-2. 좁은 칸(펼친 바탕화면의 4×4가 이 폭) + 긴 이름·네 종류 신호가 한꺼번에 있을 때 — 잘리는 글자가 없어야 한다
    NARROW = ['8,289,387,0;4,289,212,0', '8,289,387,1;4,289,212,1', '8,300,310,0;4,300,140,0', '8,320,400,0;4,320,165,0']
    for i, s in enumerate(NARROW):
        board(s)
        shot(f'13-narrow-{i + 1}')
    raw = sh(f'run-as {PK} cat shared_prefs/w.xml')
    raw = raw[raw.index('<?xml'):]
    r = ET.fromstring(raw)
    node = next(n for n in r.iter('string') if n.get('name') == 'snap')
    z = json.loads(node.text)
    z['n'].update(strict=3, all=z['n']['all'] + 3)
    z['st'][0]['n'] = '크라우드스트라이크 홀딩스'
    z['ai'].update(top=['AI 인프라(서버·냉각)', '소프트웨어·클라우드', '금융(은행·카드)'], last={'signal': '2026-12-31', 'picks': ['AI 인프라(서버·냉각)', '소프트웨어·클라우드', '바이오'], 'n': 14, 'ret': -11.23, 'done': False})
    z['th']['kr'][0] = ['반도체 소재·부품', '+12.55%']
    node.text = json.dumps(z, ensure_ascii=False)
    put("<?xml version='1.0' encoding='utf-8' standalone='yes' ?>\n" + ET.tostring(r, encoding='unicode'))
    for i, s in enumerate(['8,289,387,0;4,289,212,0', '8,289,387,1;4,289,212,1', '8,350,420,0;4,350,190,0', '8,350,420,1;4,350,190,1', '2,165,185,0;2,165,185,1']):
        board(s)
        if i == 0:
            ok('시험용 긴 값이 화면에 나옴', bool(redo('긴 값', lambda: wait(lambda: find('AI 인프라(서버·냉각)', ui()), 60) or board(s))))
        shot(f'14-long-{i + 1}')
    put(raw)
    board('8,380,430,0;4,380,190,0')
    ok('시험용 값을 되돌림', {k: v for k, v in json.loads(prefs()['snap']).items() if k != 'ms'} == {k: v for k, v in S.items() if k != 'ms'})

system('8')
# ── 8. 눌러서 이동
sh('logcat -c')
go('stock', lambda u: find(S['st'][0]['n'], u), [S['st'][0]['n']])
go('signals', lambda u: next((x for x in u if x['id'] == 'big'), None), ['시그널 브리핑'])
go('brief', lambda u: next((x for x in u if x['id'] == 'say'), None), ['마켓 브리핑', S['say'][:12]])
go('ai', lambda u: find('AI 종합분석 v2', u), ['AI 종합 분석'])
go('robot', lambda u: find('모의 로봇', u), ['모의매매 로봇', '모의투자'])
go('theme', lambda u: find('미국 주도 테마', u) or find('미국', u, exact=True), ['테마 흐름', '미국 테마', '상승 '])
system('끝')
print('CRASH', sh('logcat -d -b crash | tail -30').strip()[:1500])

system('9')
# ── 9. 실제 바탕화면에 붙이기 (앱 → 붙이기 → 추가)
def pin(k, label):
    sh(f'am start -W -n {PK}/kr.jigeumini.widget.MainActivity')
    time.sleep(2)
    if k == 0:
        shot('09-app')
    n = button(('대형 4×4' if label == '큰 숫자' else '중형 4×2' if k == 0 else '소형 2×2') if label != '리스트형' else '중형 4×2', label)
    if not n:
        return ok('붙이기 단추', False, label)
    tap(n)
    b = wait(lambda: next((x for t in ('Add to home screen', 'Add automatically', '홈 화면에 추가', 'ADD', 'Add') for x in [find(t, ui(), exact=(t in ('ADD', 'Add')))] if x), None), 15)
    if k == 0:
        shot('09-pin-dialog')
    if b:
        tap(b)
    ok('바탕화면에 추가: ' + label + str(k), bool(b))
    time.sleep(3)


launcher = sh('cmd package resolve-activity --brief -c android.intent.category.HOME -a android.intent.action.MAIN').strip().split('\n')[-1]
print('LAUNCHER', launcher)
pin(0, '큰 숫자')
sh('input keyevent KEYCODE_HOME')
time.sleep(3)
shot('10-home-fold')
pin(0, '조각 타일')
pin(1, '조각 타일')
pin(1, '리스트형')
sh('input keyevent KEYCODE_HOME')
time.sleep(3)
shot('10-home-fold2')
sh('input swipe 900 1000 100 1000 200')
time.sleep(2)
shot('10-home-fold3')
mine = lambda: len(re.findall(r'host=HostId\{[^}]*launcher[^}]*\} provider=ProviderId\{[^}]*jigeumini', re.sub(r'\s+', ' ', sh('dumpsys appwidget'))))
k1 = mine()
ok('펼친 화면으로 바뀜', fold(False))
ok('접었다 펴도 바탕화면 위젯 유지', mine() == k1 and k1 > 0, f'{k1} → {mine()}')
sh('input keyevent KEYCODE_HOME')
time.sleep(3)
shot('11-home-open')
sh('input swipe 1700 900 200 900 200')
time.sleep(2)
shot('11-home-open2')
sh('cmd uimode night yes')
time.sleep(4)
shot('12-home-open-dark')
sh('cmd uimode night no')
w = sh('dumpsys appwidget')
print('PLACED', [re.sub(r'\s+', ' ', x)[:260] for x in re.findall(r'(\[\d+\] id=\d+[\s\S]{0,700}?)(?=\n  \[|\Z)', w) if 'jigeumini' in x][:14])

system('10')
# ── 10. 예약: 앱을 닫아도 남고, 다시 켜도 남는다
sh(f'am kill {PK}')
j = sh('dumpsys jobscheduler ' + PK)
print('JOB', re.sub(r'\s+', ' ', ' | '.join(x.strip() for x in j.splitlines() if re.search(r'JOB #|PERIODIC|Minimum latency|Required constraints|battery|Backoff|Expedited', x)))[:900])
a = prefs()
s10 = nlog()
print(sh(f'cmd jobscheduler run -f {PK} 1').strip())
b = wait(lambda: (lambda x: x if x.get('ok', 0) > a.get('ok', 0) else None)(prefs()), 40)
ok('자동 갱신 작업 실행', bool(b), f'요청 {net(s10)}')
a = prefs()
print(sh(f'cmd jobscheduler run -f {PK} 2').strip())
b = wait(lambda: (lambda x: x if x.get('ok', 0) > a.get('ok', 0) else None)(prefs()), 40)
time.sleep(2)
j = sh('dumpsys jobscheduler ' + PK)
ok('정해진 시각 작업 실행 뒤 다음 예약', bool(b) and '2' in re.findall(r'JOB #\S+/(\d+)', j), re.findall(r'JOB #\S+/(\d+)', j))
if '--reboot' in sys.argv:
    adb('reboot')
    time.sleep(15)
    adb('wait-for-device', t=180)
    wait(lambda: sh('getprop sys.boot_completed').strip() == '1', 240, 3)
    time.sleep(20)
    sh('input keyevent KEYCODE_WAKEUP; wm dismiss-keyguard; input keyevent KEYCODE_HOME')
    time.sleep(8)
    j = re.findall(r'JOB #\S+/(\d+)', sh('dumpsys jobscheduler ' + PK))
    ok('다시 켠 뒤에도 예약 유지', '1' in j and '2' in j, j)
    shot('13-after-reboot')

system('11')
# ── 11. 모두 떼면 예약도 사라진다
print('RESULT', 'ALL OK' if not bad else 'BAD ' + ' / '.join(bad), f'{time.time() - t0:.0f}초')
srv.kill()
sys.exit(1 if bad else 0)
