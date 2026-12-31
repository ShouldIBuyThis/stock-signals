#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""경제 일정의 발표 시각이 믿을 만한가 — 읽기 전용 확인(로그만). main.py가 이미 받는 표(yfinance 경제 캘린더) 그대로 본다."""
import sys, json
from datetime import date, timedelta
sys.path.insert(0, ".")
import main as M
import yfinance as yf
import pandas as pd
print("yfinance", yf.__version__)
cal = yf.Calendars()
t = date.today(); out = []; off = 0
while True:
    d = cal.get_economic_events_calendar(start=t - timedelta(days=16), end=t + timedelta(days=21), limit=100, offset=off, force=True)
    if d is None or d.empty: break
    if off == 0: print("열", list(d.columns), d.dtypes.to_dict())
    for ev, r in d.iterrows():
        low = str(ev).lower(); lab = next((k for k, w in M.MAJOR_EVENT_KEYS.items() if any(x in low for x in w)), None)
        reg = str(r.get("Region") or "")
        if not lab or (reg and reg.upper() not in ("US", "USA")): continue
        ts = pd.Timestamp(r.get("Event Time")); ny = ts.tz_convert("America/New_York") if ts.tzinfo else None
        out.append([lab, str(ev), str(r.get("Event Time")), str(ny), M._event_date(r.get("Event Time")), str(r.get("For")), str(r.get("Actual")), str(r.get("Expected"))])
    if len(d) < 100: break
    off += 100
for x in sorted(out, key=lambda z: z[2]): print("EV", json.dumps(x, ensure_ascii=False))
print("합계", len(out))
