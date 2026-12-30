"""국장 실적 예정일 수집·보류 시험 — 네트워크 없이 가짜 응답으로 확인한다. python tools/test-kr-earnings.py"""
import copy, os, sys
from datetime import datetime
sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))
import main as M
bad = 0; n = 0
def ok(name, c, d=""):
    global bad, n; n += 1
    if not c: bad += 1
    print("통과" if c else "실패", name, "" if c else d)
T = lambda s: datetime.strptime(s, "%Y-%m-%d %H:%M").replace(tzinfo=M._KST)
R = {"005930.KS": {"dates": ["2027-01-27"], "est": True}, "000660.KS": {"dates": ["2027-01-28"], "est": False}, "005380.KS": {"dates": ["2027-01-26"], "est": True},
     "053800.KQ": {"dates": [], "est": True}, "035420.KS": {"dates": ["2026-11-02"], "est": True}, "105560.KS": {"dates": ["2027-02-05"], "est": True}, "042700.KS": None}
seen = []
def get(t): seen.append(t); return R[t]
W = ["005930.KS", "005935.KS", "000660.KS", "005387.KS", "053800.KQ", "035420.KS", "105560.KS", "042700.KS", "069500.KS", "NVDA", "QQQ"]
out, fail, st = M.fetch_kr_earnings(T("2026-12-30 16:10"), W, get)
ok("미국 종목·국장 ETF는 조회하지 않음", not {"NVDA", "QQQ", "069500.KS"} & set(seen), seen)
ok("우선주는 같은 회사 보통주 날짜를 쓴다(한 번만 조회)", out["005935.KS"]["date"] == "2027-01-27" and out["005387.KS"]["date"] == "2027-01-26" and seen.count("005930.KS") == 1)
ok("추정/확정 구분", out["005930.KS"]["estimated"] is True and out["000660.KS"]["estimated"] is False)
ok("날짜가 없거나 지난 분기뿐이면 만들지 않음", "053800.KQ" not in out and "035420.KS" not in out)
ok("조회 실패는 자료 없음과 따로 센다", fail == ["042700.KS"] and st == {"eligible": 8, "matched": 5, "confirmed": 1, "estimated": 4, "missing": 2, "failed": 1}, (fail, st))
ok("검증용 제외 날짜는 넣지 않음", all("blocked_signal_dates" not in e and "affected_close_dates" not in e for e in out.values()))
ok("보류 창 = 전날·당일·다음 날", out["005930.KS"]["hold_dates"] == ["2027-01-26", "2027-01-27", "2027-01-28"] and out["005930.KS"]["release_session"] == "2027-01-29", out["005930.KS"])
h = out["105560.KS"]; ok("설 연휴를 건너뜀", all(M._KR_CAL.is_session(x) for x in h["hold_dates"] + [h["release_session"]]) and h["hold_dates"][2] > "2027-02-08", h)
def rows(at, ev=out):
    r = [{"ticker": t, "last_date": "2027-01-28"} for t in ("005930.KS", "053800.KQ")]; M.attach_earnings_holds(r, copy.deepcopy(ev), T(at)); return r
for at, want in [("2027-01-25 15:30", False), ("2027-01-25 15:31", True), ("2027-01-27 10:00", True), ("2027-01-28 15:30", True), ("2027-01-28 16:10", False), ("2026-12-30 16:10", False)]:
    r = rows(at); ok(f"{at} 보류 {want}", r[0]["earnings_hold"] is want and r[1]["earnings_hold"] is False and r[1]["earnings"] is None, r[0])
r = rows("2027-01-27 10:00")[0]; ok("이유에 예상일이라고 적음 · 다시 보는 날", "예상일 2027-01-27" in r["earnings_hold_reason"] and r["earnings_release_date"] == "2027-01-29" and r["earnings_release_open_kst"] == "2027-01-29 09:00 KST", r)
z = rows("2027-01-29 16:10"); M.freeze_validation_earnings_dates(z, {"005930.KS": {"validation_blocked_dates": ["2026-01-02"], "validation_affected_dates": []}})
ok("검증 제외 날짜는 그대로(국장 예정일이 섞이지 않음)", z[0]["validation_blocked_dates"] == ["2026-01-02"] and z[0]["validation_affected_dates"] == [], z[0])
us = {"NVDA": {"date": "2027-01-27", "timing": "AMC"}}; u = [{"ticker": "NVDA", "last_date": "2027-01-28"}]; M.attach_earnings_holds(u, us, T("2027-01-27 23:40")); M.freeze_validation_earnings_dates(u, {})
ok("미장 보류·검증 제외는 예전 그대로", u[0]["earnings_hold"] and u[0]["earnings_hold_date"] == "2027-01-26" and u[0]["earnings_release_date"] == "2027-01-29" and u[0]["validation_blocked_dates"] == ["2027-01-26", "2027-01-27", "2027-01-28"], u[0])
print(f"{n}가지 확인 · 실패 {bad}"); sys.exit(1 if bad else 0)
