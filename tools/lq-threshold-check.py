#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""AI 종합 분석(v2)의 '고르는 문턱'이 왜 바뀌었는지 확인(읽기 전용). 모델·가중치·선택 규칙은 손대지 않고, 고르기 직전의 문턱별 성적만 찍는다.
  python tools/lq-threshold-check.py --repo . --markets us --out /tmp/o.json
"""
import importlib.util, os, sys

HERE = os.path.dirname(os.path.abspath(__file__))
s = importlib.util.spec_from_file_location("lq", os.path.join(HERE, "liquidity-research.py")); Q = importlib.util.module_from_spec(s); s.loader.exec_module(Q)
_f = Q.LR.research_market


def wrap(M, names):
    R = _f(M, names); st = R[-1]; K = ("n", "hit_abs", "exc", "hit_exc", "p", "h1_abs", "h2_abs")
    for (nm, h, q), (_, mv, mt) in st.items():
        if h == 60 and nm in ("ENS2", "GBM_ALL2", "LOGIT_ALL2", "COMP2_F"):
            print("SEL", nm, "상위", "전부" if q is None else f"{(1 - q) * 100:.0f}%", "| 검증", {k: mv.get(k) for k in K[:3]}, "| 시험", {k: mt.get(k) for k in K}, flush=True)
    return R


Q.LR.research_market = wrap
Q.main()
