#!/usr/bin/env python3
"""비교 시안용 화면 — 대·중·소 × 라이트·다크 × 접은·펼친 화면을 가상 기기에서 그대로 찍는다.  python3 gallery.py <저장소> <시험판.apk> <결과 폴더>
  찍기만 하지 않고, 찍은 화면마다 잘린 글자가 없는지·색 방식이 바뀌었는지 같이 본다."""
import sys
me = __file__
__file__ = me.replace('gallery.py', 'focus.py')
exec(compile(open(__file__, encoding='utf8').read().split('fold(True)\n# ── 처음 받기')[0], 'focus.py', 'exec'))
SET = {True: {'a': '8,380,430,0;4,380,190,0;2,185,185,0;2,185,185,1', 'b': '1,380,690,0', 'c': '3,380,520,0;1,380,230,0', 'd': '5,380,600,0'},
       False: {'a': '8,325,430,0;1,325,430,0;4,325,190,0;2,158,185,0;2,157,185,1', 'b': '3,325,480,0;5,325,480,0'}}
fold(True)
board('1,380,430,0;3,380,430,0')
ok('첫 자료 받음', bool(wait(lambda: snap().get('st'), 120)))
board('3,380,430,0;5,380,430,0')
ok('옵션·경제와 실적 일정 받음', bool(wait(lambda: snap().get('eco') and (snap().get('cal') or {}).get('ok'), 120)))
for close in (True, False):
    if not close:
        ok('펼친 화면으로 바뀜', fold(False))
    for night in ('no', 'yes'):
        sh('cmd uimode night ' + night)
        time.sleep(2)
        for k, b in SET[close].items():
            board(b)
            time.sleep(1.5)
            tag = f"{'fold' if close else 'open'}-{'dark' if night == 'yes' else 'light'}-{k}"
            us = mine()
            x = [(u['t'][:18], u['b']) for u in us if u['t'] and u['b'][2] <= u['b'][0]]
            ok(tag + ' · 화면이 비지 않고 폭이 없는 글자 없음', len([u for u in us if u['t']]) > 8 and not x, x[:3])
            shot('g-' + tag)
sh('cmd uimode night no')
c = sh('logcat -d -b crash | head -40')
ok('앱 멈춤 없음', 'jigeumini' not in c, c[:600] if 'jigeumini' in c else '')
print('RESULT', 'ALL OK' if not bad else 'BAD ' + ' / '.join(bad), f'{time.time() - t0:.0f}초')
srv.kill()
sys.exit(1 if bad else 0)
