#!/usr/bin/env python3
"""새로고침을 누른 뒤 받는 도중에 일어나는 일들.  python3 taps.py <저장소> <시험판.apk> <결과 폴더> [--old]
  한 번 더 누르기 · 여러 번 누르기 · 자동 확인과 겹치기 · 화면 끄기 · 앱을 열어 누르기 · 첫 연결 실패 · 시스템이 멈춤 · 도중에 앱이 꺼지기.
  받고 있는 동안 '새 자료를 못 받았어요'가 잠깐이라도 나오면 안 되고, 끝에는 받은 상태여야 한다."""
import os, re, subprocess, sys, time
src = open(__file__.replace('taps.py', 'drive.py'), encoding='utf8').read().split('# ── 준비')[0]
exec(compile(src, 'drive.py', 'exec'))
OLD, APP = '--old' in sys.argv, 'kr.jigeumini.widget'     # --old: 고치기 전 앱. 결과를 기록만 한다
srv = subprocess.Popen([sys.executable, os.path.join(os.path.dirname(os.path.abspath(__file__)), 'server.py'), ROOT, OVER, LOG])
time.sleep(1)
names = dict((m.group(2).lower(), m.group(1)) for m in re.finditer(r"identifier=(\d+), name='([^']+)'", sh('cmd device_state print-states')))
FOLD = next((v for k, v in names.items() if 'closed' in k or k == 'folded'), '0')
OPEN = next((v for k, v in names.items() if k in ('opened', 'open', 'unfolded')), '2')
sh('settings put global hide_error_dialogs 1; settings put global window_animation_scale 0; settings put global transition_animation_scale 0; settings put system screen_off_timeout 1800000')
print(adb('install', '-r', '-g', APK, t=180).strip())
print('DEVICE API', sh('getprop ro.build.version.sdk').strip())
fold(True)
sh(f'am start -W -n {PK}/{APP}.MainActivity')
ok('첫 자료 받음', bool(wait(lambda: prefs().get('snap'), 120)))
sh(f'am start -W -n {PK}/{APP}.MainActivity')
time.sleep(2)
tap(find('리스트형', ui()))
b = wait(lambda: next((x for x in ui() if x['t'].lower() in ('add to home screen', 'add automatically', 'add')), None), 15)
b and tap(b)
time.sleep(4)


def home():
    sh('input keyevent KEYCODE_HOME')
    time.sleep(2)
    for _ in range(4):
        n = again(ui())
        if n:
            return n
        sh('input swipe 900 1200 150 1200 200')
        time.sleep(2)


def fresh(sec):
    """사이트 자료가 바뀐 것처럼 만들고(안 바뀌었으면 확인만 하고 끝난다) 요청마다 sec초 늦게 답하게 한다"""
    open(OVER + '/index.html', 'w', encoding='utf8').write(open(ROOT + '/index.html', encoding='utf8').read() + f'\n<!-- {time.time()} -->')
    open(OVER + '/SLOW', 'w').write(str(sec))


def run(tag, taps, slow=1.5, extra=None, sec=75, at=None):
    """taps: 누르는 시각(초). 끝날 때까지 상태를 적으며, 받는 도중에 '실패'로 바뀐 적이 있는지 본다"""
    n = at or home()
    fresh(slow)
    a, t, todo, seen, last, end = prefs(), time.time(), list(taps), [], None, None
    x, y = (n['b'][0] + n['b'][2]) // 2, (n['b'][1] + n['b'][3]) // 2
    ex = list(extra or [])
    while time.time() - t < sec:
        s = time.time() - t
        if todo and s >= todo[0]:
            todo.pop(0)
            sh(f'input tap {x} {y}')
        if ex and s >= ex[0][0]:
            ex.pop(0)[1]()
        p = prefs()
        st = '받음' if p.get('ok', 0) > max(a.get('ok', 0), p.get('fail', 0)) else '실패(' + str(p.get('why')) + ')' if p.get('fail', 0) > max(a.get('fail', 0), p.get('busy', 0)) else '확인 중' if p.get('busy', 0) > max(p.get('ok', 0), p.get('fail', 0)) else '그대로'
        if st != last:
            seen.append((round(s, 1), st))
            last = st
        if st == '받음' and not todo and not ex:
            end = s
            break
        time.sleep(.15)
    os.remove(OVER + '/SLOW')
    print('RUN', tag, '|', ' → '.join(f'{q}초 {w}' for q, w in seen), flush=True)
    good = bool(end) and not any('실패' in w for _, w in seen)
    if not OLD:
        ok(tag, good, seen[-1][1] if seen else '')
    time.sleep(2)
    shot('t-' + re.sub(r'\W+', '-', tag))
    if last != '받음':
        time.sleep(8)
    return good


run('한 번 누르기', [0])
run('받는 도중 한 번 더', [0, 3])
run('빠르게 두 번', [0, .5])
run('1초마다 여섯 번', [0, 1, 2, 3, 4, 5])
run('자동 확인 중에 누르기', [2.5], extra=[(.2, lambda: sh(f'cmd jobscheduler run -f {PK} 1'))])
run('누르고 화면 끄기', [0], extra=[(1.5, lambda: sh('input keyevent KEYCODE_SLEEP')), (14, lambda: sh('input keyevent KEYCODE_WAKEUP; wm dismiss-keyguard'))])
run('누르고 다른 앱 열기', [0], extra=[(1.5, lambda: sh('am start -a android.settings.SETTINGS'))])
run('아주 느린 인터넷', [0], slow=4, sec=100)
run('누르고 앱도 열기', [0], extra=[(2, lambda: sh(f'am start -n {PK}/{APP}.MainActivity')), (3.5, lambda: tap(next((x for x in ui() if x['id'] == 'go_now'), None)))])
home()
down = lambda on: open(OVER + '/DOWN', 'w').close() if on else os.remove(OVER + '/DOWN')
down(True)
run('처음 몇 초 연결이 안 됨', [0], slow=.2, extra=[(4, lambda: down(False))])
# 시스템이 작업을 시간 초과로 멈추는 경우 — 이어서 한 번 더 받아야 한다
run('시스템이 도중에 멈춤', [0], extra=[(4, lambda: print('STOP', sh(f'cmd jobscheduler timeout {PK} 3').strip()[:120]))], sec=100)
pid = lambda: sh(f'pidof {PK}').strip()
run('도중에 앱이 꺼짐', [0], extra=[(4, lambda: print('KILL', pid(), sh(f'run-as {PK} kill -9 {pid()}').strip()[:80], '→', pid() or '꺼짐'))], sec=120)
c = sh('logcat -d -b crash | tail -20').strip()
ok('앱 멈춤 없음', 'jigeumini' not in c, c[-600:] if 'jigeumini' in c else '')
srv.kill()
print('RESULT', 'ALL OK' if not bad else 'BAD ' + ' / '.join(bad))
sys.exit(1 if bad else 0)
