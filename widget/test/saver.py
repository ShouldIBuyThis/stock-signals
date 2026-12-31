#!/usr/bin/env python3
"""절전모드에서 바탕화면 위젯의 새로고침이 되는지 본다.  python3 saver.py <저장소> <시험판.apk> <결과 폴더>
  앱이 뒤에 있을 때 안드로이드가 인터넷을 막는 상황(절전모드 · '제한됨')과 풀어 둔 상황('제한 없음')을 차례로 만든다."""
import re, subprocess, sys, time, os
src = open(__file__.replace('saver.py', 'drive.py'), encoding='utf8').read().split('# ── 준비')[0]
exec(compile(src, 'drive.py', 'exec'))
srv = subprocess.Popen([sys.executable, os.path.join(os.path.dirname(os.path.abspath(__file__)), 'server.py'), ROOT, OVER, LOG])
time.sleep(1)
st = sh('cmd device_state print-states')
names = dict((m.group(2).lower(), m.group(1)) for m in re.finditer(r"identifier=(\d+), name='([^']+)'", st))
FOLD = next((v for k, v in names.items() if 'closed' in k or k == 'folded'), '0')
OPEN = next((v for k, v in names.items() if k in ('opened', 'open', 'unfolded')), '2')
sh('settings put global hide_error_dialogs 1; settings put global window_animation_scale 0; settings put global transition_animation_scale 0; cmd uimode night yes; settings put system time_12_24 24; settings put system screen_off_timeout 1800000')
print(adb('install', '-r', '-g', APK, t=180).strip())
print('DEVICE API', sh('getprop ro.build.version.sdk').strip())
fold(True)
APP = 'kr.jigeumini.widget'
sh(f'am start -W -n {PK}/{APP}.MainActivity')
p = wait(lambda: (lambda x: x if x.get('snap') else None)(prefs()), 120)
ok('첫 자료 받음', bool(p))


def home():
    sh('input keyevent KEYCODE_HOME')
    time.sleep(3)
    for _ in range(4):
        if again(ui()) or find('새로고침', ui()):
            return True
        sh('input swipe 900 1200 150 1200 200')
        time.sleep(2)
    return False


sh(f'am start -W -n {PK}/{APP}.MainActivity')
time.sleep(2)
tap(find('리스트형', ui()))
b = wait(lambda: next((x for x in ui() if x['t'].lower() in ('add to home screen', 'add automatically', 'add')), None), 15)
b and tap(b)
time.sleep(4)
ok('바탕화면에 위젯', home())
uid = (re.findall(r'(?:userId|appId)=(\d+)', sh(f'dumpsys package {PK}')) or ['?'])[0]


def press(tag, want, sec=60, n=None):
    """새로고침을 누르고 성공·실패가 적힐 때까지 기다린다. want: True = 새로 받아야 함, False = 실패로 알려야 함, None = 기록만"""
    home()
    a = prefs()
    print('BLOCK', tag, '|', re.sub(r'\s+', ' ', ' '.join(re.findall(rf'(?:UID|uid)[= ]{uid}[^\n]*', sh('dumpsys netpolicy'))[:2]))[:260], flush=True)
    t = time.time()
    tap(n or find('새로고침', ui()))
    r = wait(lambda: (lambda x: x if max(x.get('ok', 0), x.get('fail', 0)) > max(a.get('ok', 0), a.get('fail', 0)) else None)(prefs()), sec, 1) or {}
    good = r.get('ok', 0) > a.get('ok', 0)
    print('PRESS', tag, '→', '새로 받음' if good else '실패: ' + str(r.get('why')) if r else '응답 없음', f'{time.time() - t:.0f}초', flush=True)
    if want is not None:
        ok(tag, bool(r) and good == want, '' if good else r.get('why'))
    time.sleep(2)
    shot('s-' + re.sub(r'\W+', '-', tag))
    return good


OLD = '--old' in sys.argv      # 고치기 전 앱: 결과를 기록만 한다
save = lambda on: (sh('dumpsys battery unplug; dumpsys battery set level 23; cmd power set-mode 1') if on else sh('cmd power set-mode 0; dumpsys battery reset'), time.sleep(12))
HELD = '--held' in sys.argv    # 막혔을 때의 안내 문구만 본다
if not HELD:
  press('평소', True)
# 절전모드가 아니어도, 앱이 뒤에 오래 있으면 안드로이드가 그 앱의 인터넷을 막는다
if not HELD:
  home()
  sh(f'am make-uid-idle {PK}')
  time.sleep(75)
  press('앱이 뒤에 오래 있은 뒤', None if OLD else True)
  save(True)
  print('SAVER', sh('dumpsys power | grep -m2 -iE "mIsPowerSaveMode|low_power|batterySaver"').strip()[:200], sh('settings get global low_power').strip())
  press('절전모드', None if OLD else True)
  sh(f'cmd deviceidle whitelist +{PK}')
  time.sleep(6)
  press('절전모드 + 배터리 제한 없음', True)
  sh(f'cmd deviceidle whitelist -{PK}')
  time.sleep(6)
  # 앱을 열어서 받기
  sh(f'am start -W -n {PK}/{APP}.MainActivity')
  time.sleep(3)
  a = prefs()
  tap(next((x for x in ui() if x['id'] == 'go_now'), None))
  r = wait(lambda: prefs().get('ok', 0) > a.get('ok', 0), 60, 1)
  ok('절전모드 + 앱을 열어서 받기', bool(r), '' if r else prefs().get('why'))
  shot('s-app')
if HELD:
  save(True)
if not OLD:
    if not HELD:
        sh('input keyevent KEYCODE_HOME')
        sh(f'cmd appops set {PK} RUN_ANY_IN_BACKGROUND ignore')
        time.sleep(12)
        press('절전모드 + 앱 배터리 제한됨', True)
        sh(f'cmd appops set {PK} RUN_ANY_IN_BACKGROUND allow')
    # 그래도 막혔을 때의 안내: '급한 작업'까지 거절된 상태를 저장값으로 만들어 문구와 누르기를 본다
    sh('input keyevent KEYCODE_HOME')
    time.sleep(3)
    sh(f'am kill {PK}')
    time.sleep(2)
    s = sh(f'run-as {PK} cat shared_prefs/w.xml')
    x = ET.fromstring(s[s.index('<?xml'):])
    for n in list(x):
        if n.get('name') in ('fail', 'why', 'block'):
            x.remove(n)
    at = next(int(n.get('value')) for n in x if n.get('name') == 'ok') + 1000
    ET.SubElement(x, 'long', name='fail', value=str(at))
    ET.SubElement(x, 'string', name='why').text = '뒤에서 받지 못함'
    ET.SubElement(x, 'string', name='block').text = '절전모드'
    open(OUT + '/w.xml', 'w', encoding='utf8').write("<?xml version='1.0' encoding='utf-8' standalone='yes' ?>\n" + ET.tostring(x, encoding='unicode'))
    adb('push', OUT + '/w.xml', '/data/local/tmp/w.xml')
    print('PUT', sh(f'chmod 644 /data/local/tmp/w.xml; run-as {PK} cp /data/local/tmp/w.xml shared_prefs/w.xml; echo $?').strip())
    sh(f'am start -W -n {PK}/{APP}.MainActivity')
    time.sleep(3)
    for _ in range(8):      # '붙인 위젯 모양'은 앱 화면 맨 아래에 있다
        us = ui()
        n = next((x for x in us if x['t'].startswith('✓') and '리스트형' in x['t']), None)
        if n and n['b'][3] < max(x['b'][3] for x in us if x['b']) * .93:      # 맨 아래 제스처 줄에 걸린 단추는 누르지 않는다
            break
        sh('input swipe 500 1700 500 700 500')
        time.sleep(1.5)
    ok('붙인 위젯 모양 단추', bool(n))
    tap(n)   # 붙인 위젯을 다시 그린다
    time.sleep(2)
    home()
    n = find('앱에서 받기', ui())
    ok('막힌 까닭 표시', bool(n), n and n['t'])
    shot('s-held')
    a = prefs()
    if n:
        tap(n)
        r = wait(lambda: prefs().get('ok', 0) > a.get('ok', 0), 60, 1)
        ok('안내를 누르면 앱에서 받음', bool(r), '' if r else prefs().get('why'))
        home()
        ok('받은 뒤 안내 사라짐', not find('앱에서 받기', ui()) and not find('갱신 실패', ui()))
        shot('s-after')
save(False)
if HELD:
    srv.kill()
    print('RESULT', 'ALL OK' if not bad else 'BAD ' + ' / '.join(bad))
    sys.exit(1 if bad else 0)
sh('svc wifi disable; svc data disable')
time.sleep(8)
press('인터넷 끊김', False, 40)
sh('svc wifi enable; svc data enable')
time.sleep(15)
press('다시 연결', None if OLD else True)
c = sh('logcat -d -b crash | head -40').strip()
ok('앱 멈춤 없음', 'jigeumini' not in c, c[:900] if 'jigeumini' in c else '')
srv.kill()
print('RESULT', 'ALL OK' if not bad else 'BAD ' + ' / '.join(bad))
sys.exit(1 if bad else 0)
