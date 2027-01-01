#!/usr/bin/env python3
"""주간 모델(AI 종합 분석 v2)을 지금 계산할 차례인지 본다 — 계산 규칙은 건드리지 않는다.

매일 미장 자료 갱신 뒤에 불려, 아래 둘을 모두 채울 때만 run=1을 적는다.
  ① 방금 끝난 미국 거래일이 그 주의 마지막 거래일이다(보통 금요일 · 금요일이 휴장이면 목요일).
  ② 저장된 결과의 기준일이 그 거래일보다 오래됐다(같은 주를 두 번 계산하지 않는다).
주중에는 늘 run=0이다 — 이 모델은 그 주 마지막 거래일 종가로만 계산한다.
  python tools/week-gate.py backtest/liquidity-research.json
"""
import datetime as dt
import json
import os
import sys
from zoneinfo import ZoneInfo

import exchange_calendars as xc
import pandas as pd

NY = ZoneInfo("America/New_York")


def due(now, cal=None):
    """마감 20분이 지난 마지막 미국 거래일이 그 주의 마지막 거래일이면 그 날짜, 아니면 None."""
    now = now.astimezone(NY)
    cal = cal or xc.get_calendar("XNYS", start=str(now.date() - dt.timedelta(days=30)), end=str(now.date() + dt.timedelta(days=30)))
    ss = [pd.Timestamp(s).tz_localize(None) if pd.Timestamp(s).tz is not None else pd.Timestamp(s) for s in cal.sessions]
    done = [s for s in ss if s.date() < now.date() or (s.date() == now.date() and now >= cal.session_close(s).tz_convert(NY) + pd.Timedelta(minutes=20))]
    nxt = [s for s in ss if s > done[-1]]
    return str(done[-1].date()) if nxt[0].to_period("W-FRI") != done[-1].to_period("W-FRI") else None


def have(path):
    try:
        with open(path, encoding="utf-8") as f:
            return json.load(f)["markets"]["us"]["live_date"][:10]
    except Exception:
        return ""


if __name__ == "__main__":
    d, h = due(dt.datetime.now(NY)), have(sys.argv[1])
    run = bool(d) and h < d
    print(f"그 주 마지막 거래일 {d or '아직 아님'} · 저장된 기준일 {h or '없음'} · 계산 {'함' if run else '안 함'}")
    if os.environ.get("GITHUB_OUTPUT"):
        with open(os.environ["GITHUB_OUTPUT"], "a") as f:
            f.write(f"run={'1' if run else '0'}\n")
