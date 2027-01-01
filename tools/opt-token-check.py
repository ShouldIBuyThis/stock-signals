#!/usr/bin/env python3
"""옵션 받기 자동 복구를 실제 야후 응답으로 확인(읽기 전용 · 세 종목만 · 저장 없음). 작업 브랜치 전용 점검 도구.
   12/31 사고처럼 토큰 자리에 오류 문구를 넣어 빈 응답을 재현한 뒤, 실제 복구 함수가 토큰을 새로 받아 정상 자료를 받아 오는지 본다."""
import importlib.util
import os
import sys

import pandas as pd

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
spec = importlib.util.spec_from_file_location("ed", os.path.join(ROOT, "tools", "econ-daily.py"))
E = importlib.util.module_from_spec(spec)
spec.loader.exec_module(E)
import yfinance as yf
from yfinance.data import YfData

T, asof = ["SPY", "AAPL", "NVDA"], pd.Timestamp("2026-12-31")
print("yfinance", yf.__version__)
d = YfData()
n0 = {t: len(yf.Ticker(t).options) for t in T}
c0 = d._crumb
print("정상 토큰:", "있음" if c0 else "없음", "· 만기 수", n0)
d._crumb = "Too Many Requests\r\n"
bad = {t: len(yf.Ticker(t).options) for t in T}
print("오염된 토큰: 만기 수", bad, "→ 12/31과 같은 빈 응답" if not any(bad.values()) else "→ 빈 응답이 재현되지 않음")
d._crumb = "Too Many Requests\r\n"
out, failed, _ = E.fetch_chains(T, asof, [pd.Timestamp("2027-01-15")])
c1 = d._crumb
print("복구 뒤:", {t: [len(out[t]), sum(len(c) + len(p) for c, p in out[t].values())] for t in out}, "· 실패", failed)
print("토큰 새로 받음:", bool(c1) and "Too Many" not in str(c1))
sys.exit(0 if len(out) == len(T) and not failed and c1 and "Too Many" not in str(c1) else 1)
