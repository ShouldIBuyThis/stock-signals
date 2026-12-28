#!/usr/bin/env python3
"""고승률 황금신호 연구 ① 마지막 확인용 새 종목 수집(CI 전용 · 읽기 전용 · 수익률은 계산하지 않는다).

어떤 연구도 받은 적 없는 이름 순위(미국 2350~, 한국 2000~)를 앞 연구 tools/ix-collect.py와 똑같은 방법으로 받는다.
바꾸는 것은 순위 시작점과, 이미 가진 시총 상위 모음·ETF를 다시 받지 않는 것뿐이다.
사용: python tools/gw-collect.py --out /tmp/gw --us 900 --kr 440
"""
import os
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__))); P = os.path.join(ROOT, "tools/ix-collect.py"); S = open(P).read()
for a, b in (("US0, KR0 = 1450, 1200", "US0, KR0 = 2350, 2000"), ('POOL = {"US": 3e10, "KR": 1e12}', 'POOL = {"US": 1e16, "KR": 1e18}'),
             ("for t in sorted((etf | set(C.LEV)) - set(role)): jobs.append(", "for t in []: jobs.append("), ("len(out) < .55 * len(jobs)", "len(out) < .4 * len(jobs)")):
    assert S.count(a) == 1, a; S = S.replace(a, b)
if __name__ == "__main__": exec(compile(S, P, "exec"), {"__name__": "__main__", "__file__": P})
