#!/usr/bin/env python3
"""설치용과 같은 코드(release)로 실제 사이트를 한 번만 읽어 확인한다.  python3 live.py <저장소> <서명한.apk> <결과 폴더>
  release는 속을 들여다볼 수 없으므로 화면에 보이는 글자로만 확인한다."""
import re, sys, time
src = open(__file__.replace('live.py', 'drive.py'), encoding='utf8').read().split('# ── 준비')[0]
exec(compile(src, 'drive.py', 'exec'))
PK = 'kr.jigeumini.widget'
FOLD, OPEN = '0', '2'
st = sh('cmd device_state print-states')
names = dict((m.group(2).lower(), m.group(1)) for m in re.finditer(r"identifier=(\d+), name='([^']+)'", st))
FOLD = next((v for k, v in names.items() if 'closed' in k or k == 'folded'), '0')
OPEN = next((v for k, v in names.items() if k in ('opened', 'open', 'unfolded')), '2')
sh('settings put global hide_error_dialogs 1; settings put global window_animation_scale 0; settings put global transition_animation_scale 0; cmd uimode night no; settings put system time_12_24 24; svc power stayon true')
print(adb('install', '-r', APK, t=180).strip())
fold(True)
t1 = time.time()
sh(f'am start -W -n {PK}/.MainActivity')
r = wait(lambda: find('마지막 정상 확인', ui()), 90, 1)
ok('실제 사이트에서 첫 자료 받음', bool(r), r and r['t'].replace('\n', ' '))
print(f'{time.time() - t1:.0f}초')
shot('20-app-live')


def pin(k, label):
    sh(f'am start -W -n {PK}/.MainActivity')
    time.sleep(2)
    n = button('대형 4×4' if label == '큰 숫자' else '중형 4×2' if k == 0 else '소형 2×2', label)
    if not n:
        return ok('붙이기 단추', False, label)
    tap(n)
    b = wait(lambda: next((x for x in ui() if x['t'].lower() in ('add to home screen', 'add automatically', 'add')), None), 15)
    b and tap(b)
    ok(f'바탕화면에 추가: {label}{k}', bool(b))
    time.sleep(3)


pin(0, '큰 숫자')
sh('input keyevent KEYCODE_HOME')
time.sleep(3)
for _ in range(3):   # 위젯이 붙은 쪽으로 넘긴다
    if find('종목 신호', ui()) or next((x for x in ui() if x['id'] == 'nm'), None):
        break
    sh('input swipe 900 1200 150 1200 200')
    time.sleep(2)
shot('21-home-live')
us = ui()
print('TEXTS', [x['t'] for x in us if x['t'] and x['p'] != 'com.android.systemui'])
n = next((x for x in us if x['id'] == 'nm'), None)
if n:
    tap(n)
    time.sleep(6)
    r = wait(lambda: next((x for x in ui() if n['t'] in (x['t'] + x['d']) and x['p'] == PK and x['id'] != 'nm'), None), 60, 2)
    ok('실제 사이트에서 종목 화면으로 이동', bool(r), n['t'])
    shot('22-go-live')
print('CRASH', sh('logcat -d -b crash | tail -20').strip()[:900])
print('RESULT', 'ALL OK' if not bad else 'BAD ' + ' / '.join(bad))
sys.exit(1 if bad else 0)
