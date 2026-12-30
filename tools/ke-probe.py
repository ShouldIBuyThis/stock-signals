"""국장 관심종목의 실적 발표일을 야후에서 얼마나 받을 수 있는지 확인(읽기 전용 · 저장 없음).
   종목마다 앞으로의 예정일(calendar)과 지난 발표일(get_earnings_dates)을 찍는다."""
import json, sys, warnings
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta, timezone
warnings.filterwarnings("ignore")
import pandas as pd, yfinance as yf
KST = timezone(timedelta(hours=9)); today = datetime.now(KST).date()
d = json.load(open("signals.json", encoding="utf-8"))
kr = [(s["ticker"], s.get("name") or "") for s in d["stocks"] if s["ticker"].endswith((".KS", ".KQ"))]
def one(x):
    tk, nm = x; o = {"tk": tk, "nm": nm, "cal": [], "past": [], "err": ""}
    t = yf.Ticker(tk)
    try:
        c = t.get_calendar() if hasattr(t, "get_calendar") else t.calendar
        o["cal"] = [str(v) for v in ((c or {}).get("Earnings Date") or [])]
    except Exception as e: o["err"] += " cal:" + type(e).__name__
    try:
        df = t.get_earnings_dates(limit=12)
        if df is not None and len(df):
            o["past"] = [(str(i.tz_convert("Asia/Seoul"))[:16] if getattr(i, "tzinfo", None) else str(i)[:16], None if pd.isna(r.get("Reported EPS")) else float(r.get("Reported EPS")), str(r.get("Event Type") or "")) for i, r in df.iterrows()]
    except Exception as e: o["err"] += " dates:" + type(e).__name__ + str(e)[:60]
    try: o["qt"] = (t.get_info() or {}).get("quoteType")
    except Exception as e: o["qt"] = "?" + type(e).__name__
    return o
with ThreadPoolExecutor(4) as ex: R = list(ex.map(one, kr))
print("오늘", today, "국장 종목", len(kr))
for o in sorted(R, key=lambda o: o["cal"] or ["z"]):
    print("@", o["tk"], o["nm"], "|", o.get("qt"), "| 예정", ",".join(o["cal"]) or "-", "| 지난", " ".join(f"{a}{'' if e is None else '*'}" for a, e, _ in o["past"][:6]) or "-", "|", o["err"])
f = [o for o in R if any(v >= str(today) for v in o["cal"])]
print("앞으로 예정일 있음", len(f), "· 지난 발표일 있음", sum(1 for o in R if o["past"]), "· 둘 다 없음", sum(1 for o in R if not o["cal"] and not o["past"]))
try:
    c = yf.Calendars(start=today - timedelta(days=60), end=today + timedelta(days=45)); n = 0; hit = []; off = 0
    while off < 6000:
        df = c.get_earnings_calendar(filter_most_active=False, limit=100, offset=off, force=True)
        if df is None or df.empty: break
        n += len(df); hit += [(str(i), str(r.get("Event Start Date"))[:16], str(r.get("Timing"))) for i, r in df.iterrows() if str(i).endswith((".KS", ".KQ"))]
        if len(df) < 100: break
        off += 100
    print("전체 캘린더", n, "행 · 국장", len(hit), hit[:12])
except Exception as e: print("전체 캘린더 실패", type(e).__name__, str(e)[:200])
