#!/usr/bin/env python3
"""앱 안 '업데이트' 단추를 끝까지 눌러 본다.  python3 renew.py <저장소> <시험판.apk> <결과 폴더> <다음 버전.apk> <서명이 다른.apk>
  새 버전이 없으면 안 보이는지 · 원본과 다른 파일과 서명이 다른 파일은 설치하지 않는지 · 설치 창에서 '업데이트'를 누르면
  위젯과 받은 자료가 그대로인 채 새 버전으로 바뀌는지."""
import hashlib, os, re, shutil, subprocess, sys, time
__file__ = __file__.replace('renew.py', 'full.py')
NEXT, FAKE = sys.argv[4:6]
src = open(__file__, encoding='utf8').read().split('def check(tag')[0]
exec(compile(src, 'full.py', 'exec'))
D = OVER + '/dist'
os.makedirs(D, exist_ok=True)
code = lambda: int((re.findall(r'versionCode=(\d+)', sh(f'dumpsys package {PK}')) or ['0'])[0])
said = lambda: next((x['t'] for x in ui() if x['id'] == 'up_s'), '')


def offer(apk, code, sha=None):
    """시험 서버에 새 버전 알림과 파일을 놓는다"""
    b = open(apk, 'rb').read()
    shutil.copy(apk, D + '/new.apk')
    json.dump(dict(code=code, name=f'시험 {code}', file='new.apk', size=len(b), sha256=sha or hashlib.sha256(b).hexdigest(), note='붙인 위젯은 그대로 있어요'), open(D + '/latest.json', 'w'), ensure_ascii=False)


def app():
    sh(f'am force-stop {PK}')
    sh(f'am start -W -n {PK}/kr.jigeumini.widget.MainActivity')
    time.sleep(3)


def press():
    b = wait(lambda: next((x for x in ui() if x['id'] == 'up_go'), None), 20)
    if b:
        tap(b)
    return bool(b)


fold(False)
board('8,350,400,0;8,350,400,1')
ok('자료 받음', bool(wait(lambda: snap().get('st'), 90)))
won = {s['t']: s.get('w') for s in snap()['st']}
v0 = code()

offer(APK, v0)
app()
us = ui()
ok('새 버전이 없으면 단추가 없음', not any(x['id'] == 'up_go' for x in us))
sh('input swipe 500 1500 500 300 300; input swipe 500 1500 500 300 300')
time.sleep(1)
print('VER', next((x['t'] for x in ui() if x['id'] == 'ver'), None))

offer(NEXT, v0 + 1, '0' * 64)
app()
ok('새 버전 알림이 보임', bool(find('새 버전 시험', ui())))
shot('50-app-new')
sh(f'appops set {PK} REQUEST_INSTALL_PACKAGES deny')
ok('단추 누름', press())
time.sleep(3)
top = (re.findall(r'topResumedActivity=.*?(\S+/\S+)', sh('dumpsys activity activities')) or [''])[0]
ok('처음 한 번은 허용 화면으로', 'settings' in top.lower(), top)
shot('51-allow')
b = next((x for x in ui() if re.match('Allow from this source|이 출처|이 소스', x['t'])), None)   # 사람처럼 스위치를 켜고 뒤로 돌아온다
ok('허용 스위치', bool(b))
if b:
    tap(b)
time.sleep(1.5)
sh('input keyevent KEYCODE_BACK')
time.sleep(3)
ok('허용하고 돌아오면 업데이트 단추가 그대로', press())
ok('지문이 다른 파일은 설치 안 함', bool(wait(lambda: '원본과 달라요' in said(), 30)) and code() == v0, said())

offer(FAKE, v0 + 1)
app()
press()
ok('서명이 다른 파일은 설치 안 함', bool(wait(lambda: '서명이 달라' in said(), 30)) and code() == v0, said())

offer(NEXT, v0 + 1)
app()
press()
b = wait(lambda: next((x for x in ui() if x['p'] != PK and x['t'] in ('Update', 'UPDATE', '업데이트', 'Install', 'INSTALL', '설치')), None), 40)
shot('52-install')
ok('안드로이드 설치 창이 뜸', bool(b), b and b['t'])
if b:
    tap(b)
ok('새 버전으로 바뀜', bool(wait(lambda: code() == v0 + 1, 60)), code())
time.sleep(4)
ok('받아 둔 자료가 그대로', {s['t']: s.get('w') for s in snap().get('st', [])} == won and any(won.values()), won)
board('1,380,690,0')   # 원화가 줄마다 보이는 신호 위젯
us = [x for x in ui() if x['p'] == PK]
seen = [s['n'] for s in snap()['st'] if any(x['t'] == s['n'] for x in us)]
want = [s['w'] for s in snap()['st'] if s['n'] in seen and s.get('w')]
ok('업데이트 뒤 위젯이 그려짐 · 보이는 미국 종목의 원화가 저장된 값과 같음', len(seen) >= 8 and len(want) >= 3 and all(any(x['t'] == w for x in us) for w in want), (len(seen), want))
shot('53-after')
srv.kill()
print('RESULT', 'BAD ' + ' / '.join(bad) if bad else 'ALL OK', flush=True)
sys.exit(1 if bad else 0)
