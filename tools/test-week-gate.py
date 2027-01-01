#!/usr/bin/env python3
"""주간 모델 실행 차례 시험 — 휴장 주(목요일이 마지막)·조기 폐장·주중·중복·자료 없음. 네트워크 없음."""
import datetime as dt
import importlib.util
import json
import os
import tempfile

import exchange_calendars as xc

sp = importlib.util.spec_from_file_location("wg", os.path.join(os.path.dirname(os.path.abspath(__file__)), "week-gate.py"))
G = importlib.util.module_from_spec(sp)
sp.loader.exec_module(G)
C = xc.get_calendar("XNYS", start="2026-10-01", end="2027-12-31")
bad = 0


def ok(n, a, b):
    global bad
    bad += a != b
    print("통과" if a == b else "실패", n, "" if a == b else f"{a} ≠ {b}")


def at(s):
    return G.due(dt.datetime.fromisoformat(s).replace(tzinfo=G.NY), C)


ok("금요일이 휴장인 주 — 목요일 마감 뒤", at("2026-12-31T17:30"), "2026-12-31")
ok("그 목요일 장중에는 아직 아님", at("2026-12-31T15:00"), None)
ok("크리스마스 주 — 목요일 조기 폐장 뒤", at("2026-12-24T13:30"), "2026-12-24")
ok("조기 폐장 직후 20분은 기다림", at("2026-12-24T13:10"), None)
ok("성금요일 주 — 목요일 마감 뒤", at("2027-03-25T17:30"), "2027-03-25")
ok("보통 주 — 금요일 마감 뒤", at("2027-01-08T17:30"), "2027-01-08")
ok("추수감사절 다음 날(금 조기 폐장) 뒤", at("2026-11-27T14:00"), "2026-11-27")
ok("추수감사절 전날은 아님", at("2026-11-25T18:00"), None)
ok("주중은 아님", at("2026-12-30T18:00"), None)
ok("주말에는 지난 금요일", at("2027-01-09T12:00"), "2027-01-08")
ok("월요일 장 시작 전에도 지난 금요일", at("2027-01-11T09:00"), "2027-01-08")
ok("월요일 마감 뒤에는 아님", at("2027-01-11T17:30"), None)
ok("월요일이 휴장이어도 지난 금요일", at("2027-01-18T12:00"), "2027-01-15")
with tempfile.TemporaryDirectory() as t:
    p = os.path.join(t, "a.json")
    json.dump({"markets": {"us": {"live_date": "2026-12-24"}}}, open(p, "w"))
    ok("저장된 기준일 읽기", G.have(p), "2026-12-24")
    ok("파일이 없으면 빈 값", G.have(p + "x"), "")
print(f"실패 {bad}" if bad else "모두 통과")
raise SystemExit(1 if bad else 0)
