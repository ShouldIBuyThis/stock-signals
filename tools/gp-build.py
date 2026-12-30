#!/usr/bin/env python3
"""황금신호 정밀도 연구 ①-2 봉인 자료로 하루 표 만들기(CI 전용 · 읽기 전용 · 수익률을 계산하지 않는다).

tools/ix-build.py를 그대로 부르고 대상일 시작만 2001-06-01로 바꾼다(tools/fr-old.py와 같은 방법). 인자는 ix-build.py와 같다.
--cut-old 를 붙이면 미래 자료 시험(--selftest)의 자르는 날을 2005-06-30으로 바꾼다(2006년에 끝나는 한국 자료용).
"""
import os
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__))); P = os.path.join(ROOT, "tools/ix-build.py"); S = open(P).read()
R = [("D0X = None ", 'D0X = ("2001-06-01", "2001-03-01") ')] + ([('"2023-06-30", 20230519', '"2005-06-30", 20050519')] if "--cut-old" in sys.argv else [])
for a, b in R: assert S.count(a) == 1, a; S = S.replace(a, b)
if __name__ == "__main__": sys.argv = [P] + [x for x in sys.argv[1:] if x != "--cut-old"]; __file__ = P; exec(compile(S, P, "exec"), globals())      # 작업자 프로세스가 work()를 __main__에서 찾는다
