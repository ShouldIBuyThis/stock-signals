#!/usr/bin/env python3
"""위젯 배치 안의 이름표(id) 충돌 점검.  python3 ids.py
  위젯(w_*) 안에 줄(r_*)을 끼워 넣으면 같은 id가 먼저 나온 것에 값이 들어간다. 종류가 다르면 안드로이드가 위젯 전체를 그리지 않는다."""
import glob, os, re, sys
D = os.path.join(os.path.dirname(os.path.abspath(__file__)), '../app/src/main/res/layout/')
ids = {os.path.basename(f)[:-4]: re.findall(r'<([\w.]+)[^>]*?android:id="@\+?id/(\w+)"', open(f, encoding='utf8').read(), re.S) for f in glob.glob(D + '*.xml')}
bad = []
for w in sorted(k for k in ids if k.startswith('w_')):
    mine = [i for _, i in ids[w]]
    bad += [f'{w}: {i} 두 번' for i in sorted({i for i in mine if mine.count(i) > 1})]
    for r in sorted(k for k in ids if k.startswith('r_')):
        bad += [f'{w} ↔ {r}: {i}' for _, i in ids[r] if i in mine]
print('이름표 충돌', len(bad), *bad, sep='\n  ' if bad else ' ')
sys.exit(1 if bad else 0)
