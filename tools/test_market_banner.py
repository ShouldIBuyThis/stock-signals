#!/usr/bin/env python3
"""tools/market-banner.py 회귀 시험(네트워크 없음) — 한 부분이 실패해도 이전 자료·이전 날짜를 지키는지, 이미 받은 거래일을 다시 받지 않는지"""
import datetime as dt, importlib.util, json, os, tempfile, types
H = os.path.dirname(os.path.abspath(__file__))
sp = importlib.util.spec_from_file_location("mb", os.path.join(H, "market-banner.py")); M = importlib.util.module_from_spec(sp); sp.loader.exec_module(M)
calls = []
item = lambda n: {"id": "a", "name": n, "x": 2.0, "n": 40, "usual": 20.0, "outlets": 30, "title": "t", "url": "https://e.com/a", "score": 1}
class News:
    RULE_HASH = "r1"
    def __init__(s, bad=False): s.bad = bad
    def build(s, end, hist):
        calls.append(("news", str(end), len(hist)))
        if s.bad: raise RuntimeError("받기 실패")
        return {"rules": "r1", "hist": {**hist, str(end): {}}, "top": {"g": [], "m": [item(str(end)), {**item("나쁜 주소"), "url": "javascript:1"}]}}
class Spread:
    def __init__(s, day, bad=False): s.day, s.bad = day, bad
    def spread(s, session):
        calls.append(("spread", s.day))
        if s.bad: raise RuntimeError("야후 실패")
        return dict(date=s.day, index=.1, n=500, members=503, up=50., beat=50., sectors_up=5, best=["에너지", 1.2], worst=["기술", -1.])
alt = lambda d: {"geo": {"state": {"gpr": {"pctl10y": 84.0, "last": d}, "prices": {"CL=F": {"d20": 1.0, "last": d}, "GC=F": {"d20": None, "last": d}, "DX-Y.NYB": {"d20": -.5, "last": "2026-12-21"}}}}}
at = lambda s: dt.datetime.fromisoformat(s + "+00:00")
def ok(n, c): print("통과" if c else "실패", n); assert c, n
with tempfile.TemporaryDirectory() as D:
    J = lambda f="market_banner.json": json.load(open(os.path.join(D, f), encoding="utf8"))
    json.dump(alt("2026-12-22"), open(os.path.join(D, "alternative_data.json"), "w"))
    M.update(D, "2026-12-22", at("2026-12-22T22:30:00"), News(), Spread("2026-12-22")); a = J()
    ok("네 부분 모두 저장", set(a) == {"news", "gpr", "px", "spread"} and a["news"]["date"] == a["spread"]["date"] == "2026-12-22")
    ok("없는 시세는 빼고 날짜는 각자", a["px"] == {"date": "2026-12-22", "rows": [["WTI", 1.0, "2026-12-22"], ["달러지수", -.5, "2026-12-21"]]})
    ok("http 주소가 아닌 기사는 뺀다", [r["name"] for r in a["news"]["m"]] == ["2026-12-22"] and "score" not in a["news"]["m"][0])
    ok("1위 업종 영어 이름", a["spread"]["best"] == ["에너지", 1.2, "Energy"])
    calls.clear(); M.update(D, "2026-12-22", at("2026-12-23T07:15:00"), News(), Spread("2026-12-22")); ok("같은 거래일은 다시 받지 않는다", not calls and J() == a)
    calls.clear(); M.update(D, "2026-12-23", at("2026-12-23T21:50:00"), News(), Spread("2026-12-23")); b = J()
    ok("22:05 UTC 전에는 뉴스를 미룬다", calls == [("spread", "2026-12-23")] and b["news"] == a["news"] and b["spread"]["date"] == "2026-12-23")
    M.update(D, "2026-12-23", at("2026-12-23T22:30:00"), News(bad=True), Spread("2026-12-23")); ok("뉴스 실패 → 이전 뉴스와 그 날짜 유지", J()["news"] == a["news"] and len(J("news_counts.json")["hist"]) == 1)
    calls.clear(); M.update(D, "2026-12-23", at("2026-12-23T22:40:00"), News(), Spread("2026-12-23")); ok("다음 실행이 뉴스만 채운다", calls == [("news", "2026-12-23", 1)] and J()["news"]["date"] == "2026-12-23")
    c = J(); os.remove(os.path.join(D, "alternative_data.json")); M.update(D, "2026-12-24", at("2026-12-24T22:30:00"), News(), Spread("", bad=True)); e = J()
    ok("확산도·긴장도 실패 → 그 부분만 이전 자료", e["spread"] == c["spread"] and e["gpr"] == c["gpr"] and e["px"] == c["px"] and e["news"]["date"] == "2026-12-24")
print("모두 통과")
