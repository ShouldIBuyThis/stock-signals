#!/usr/bin/env python3
"""새 관심종목이 사이트에서 받게 될 자료를 미리 만들어 본다(CI 전용 · 읽기 전용 · 원장과 signals.json을 쓰지 않는다).
사용: python tools/tk-trial.py --repo <새 종목이 든 저장소 폴더> 005387.KS 000270.KS"""
import argparse, base64, gzip, json, os, sys, time
ap = argparse.ArgumentParser(); ap.add_argument("--repo", required=True); ap.add_argument("tickers", nargs="+"); a = ap.parse_args(); os.chdir(a.repo); sys.path.insert(0, a.repo)
import main as M
from datetime import datetime
prev = json.load(open("signals.json", encoding="utf-8")); mk = prev["market"]; nm = {t: (n, c) for c, g in M.WATCHLIST.items() for t, n in g.items()}; out = []
for t in a.tickers:
    r = M.analyze(t, *nm[t]); lv, wk, rt = M.market_inputs_for(t, mk["level"], mk.get("ret20")); r.update(market_level=lv, market_weak=wk, market_ret20=rt)
    if M.is_kr_ticker(t):  # 국장 행은 main.py처럼 그 날짜 전 마지막 미국 거래일 값을 쓴다(아니면 원장 검증에서 어긋난다)
        q = M.us_value_before(M.market_hist_map(mk), r.get("last_date")); r["market_ret20"] = q[1] if q else None
    F = prev["hist_fields"]; iv, idt = F.index("market_vxn"), F.index("date")  # VXN은 같은 시장 기존 종목의 날짜별 값을 그대로 쓴다
    vx = {h[idt]: h[iv] for s in prev["stocks"] if M.is_kr_ticker(s["ticker"]) == M.is_kr_ticker(t) for h in s["hist"] if len(h) > iv and h[iv] is not None}
    r["market_vxn"] = vx.get(r.get("last_date"))
    for h in r.get("hist") or []:
        h.extend([None] * (iv + 1 - len(h))); h[iv] = vx.get(h[idt]) if h[iv] is None else h[iv]
    out.append(r)
    print(t, nm[t], "마지막 날", r.get("last_date"), "종가", r.get("price"), "· 과거 행", len(r.get("hist") or []), "· 칸", len(r), "· 비어 있는 칸", [k for k, v in r.items() if v is None][:20])
try:
    e, ev, st = M.fetch_event_calendars(datetime.now(M._KST), a.tickers + ["005935.KS", "105560.KS"]); print("실적 일정", {t: e.get(t) for t in a.tickers + ["005935.KS", "105560.KS"]}); M.attach_earnings_holds(out, e, datetime.now(M._KST)); print("보류", {r["ticker"]: (r.get("earnings"), r.get("earnings_hold")) for r in out})
except Exception as x: print("실적 일정 실패", str(x)[:120])
try: M.attach_historical_market(out, mk)
except Exception as x: print("과거 시장값", str(x)[:120])
print("@@TK" + base64.b64encode(gzip.compress(json.dumps(out, ensure_ascii=False).encode())).decode() + "@@")
