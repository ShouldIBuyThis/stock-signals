"""국장 실적 예정일이 '확정'인지 '야후 추정'인지 구분값(isEarningsDateEstimate)이 오는지 확인(읽기 전용 · 저장 없음)."""
import json, warnings
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta, timezone
warnings.filterwarnings("ignore")
import yfinance as yf
K = timezone(timedelta(hours=9)); d = json.load(open("signals.json", encoding="utf-8"))
kr = [(s["ticker"], s.get("name") or "") for s in d["stocks"] if s["ticker"].endswith((".KS", ".KQ"))]
def one(x):
    for n in range(3):
        try:
            r = yf.Ticker(x[0])._quote._fetch(modules=["calendarEvents"]); return x, ((r or {}).get("quoteSummary", {}).get("result") or [{}])[0].get("calendarEvents", {}).get("earnings", {}), ""
        except Exception as e: er = f"{type(e).__name__} {str(e)[:80]}"
    return x, {}, er
f = lambda v: datetime.fromtimestamp(v["raw"] if isinstance(v, dict) else v, K).strftime("%Y-%m-%d %H:%M")
print("yfinance", yf.__version__)
with ThreadPoolExecutor(4) as ex:
    for (t, n), e, er in ex.map(one, kr): print("@", t, n, "|", ",".join(f(v) for v in (e.get("earningsDate") or [])) or "-", "| 추정", e.get("isEarningsDateEstimate"), "| 콜", ",".join(f(v) for v in (e.get("earningsCallDate") or [])) or "-", er)
