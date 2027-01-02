#!/usr/bin/env python3
"""주간 브리핑 자료 시험 — 시장 일지 · 다음 주 일정 · 로봇 전진 기록(저장소 파일은 건드리지 않는다).
사용: python3 tools/test-weekly-journal.py"""
import datetime as dt, importlib.util, json, os, re, shutil, subprocess, sys, tempfile

HERE = os.path.dirname(os.path.abspath(__file__))
sp = importlib.util.spec_from_file_location("fx", os.path.join(HERE, "weekly-fixture.py"))
FX = importlib.util.module_from_spec(sp)
sp.loader.exec_module(FX)
bad = 0


def ok(name, cond, extra=""):
    global bad
    bad += not cond
    print("통과" if cond else "실패", name, extra if not cond else "")


D = dt.date.fromisoformat
tmp = tempfile.mkdtemp(prefix="wj-test-")
box = lambda n: os.path.join(tmp, n)
try:
    # ── 평범한 한 주(월~금 모두 개장) ──
    B, J, S, now = FX.make(box("a"), D("2027-01-16"))
    d = B["days"]
    ok("월~금 다섯 줄 · 요일", [x["w"] for x in d] == list("월화수목금") and [x["d"] for x in d] == [f"2027-01-{n}" for n in range(11, 16)])
    ok("모든 거래일에 지수·뉴스·VIX·긴장도·옵션·유동성", all(x["px"]["SPY"] and x["px"]["QQQ"] and x["px"]["KOSPI"] and x["news"] and x["vix"] and x["gpr"] and x["opt"] and x["liq"] for x in d), str([sorted(x) for x in d][:1]))
    ok("뉴스는 첫 화면과 같은 차례(배수가 더 커도 순서를 바꾸지 않음)", all(x["news"][0]["n"].endswith("-1") and x["news"][1]["x"] > x["news"][0]["x"] for x in d))
    ok("기사 제목·주소·건수·평소 건수·언론사 수 보존", all({"n", "x", "c", "u", "m", "t", "url"} <= set(x["news"][0]) and x["news"][0]["url"].startswith("https://") for x in d))
    ok("등락률은 전 거래일 종가 대비", all(abs(x["px"]["SPY"][0] - round((q[1] / p[1] - 1) * 100, 2)) < .011 for x, p, q in ((x, next(b for a, b in zip(S["stocks"][0]["hist"][1:], S["stocks"][0]["hist"]) if a[0] == x["d"]), next(a for a in S["stocks"][0]["hist"] if a[0] == x["d"])) for x in d)))
    ok("변화는 전 거래일 저장본과의 차이", all(abs(x["dvix"] - .7) < .011 and x["dndx"] == -3 for x in d))
    ok("새로 들어온 실물지표만 한 번 적음(그대로인 지표 제외)", sum(len(x["econ"]) for x in d) == 1 or [e["id"] for x in d for e in x["econ"]] == ["a"], str([len(x["econ"]) for x in d]))
    ok("이벤트는 그날에만 · 한국시간", [x["ev"] for x in d if x["ev"]] == [[{"t": "CPI", "at": "2027-01-12T22:30", "n": 1}]])
    n = B["next"]
    ok("다음 주: 이벤트·실적·휴장", {e["t"] for x in n["days"] for e in x["ev"]} == {"FOMC"} and [e["k"] for x in n["days"] for e in x["er"]] == ["NVDA"] and next(x for x in n["days"] if x["d"] == "2027-01-18")["us"] == "closed", json.dumps(n, ensure_ascii=False)[:300])
    txt = " ".join(x["say"][k] for x in d for k in "ke") + B["week"]["say"]["k"] + B["week"]["say"]["e"]
    ok("요약 문장에 원인으로 잇는 말 없음", not re.search(r"때문|탓|덕분|영향|으로 인해|because|due to|driven|after news", txt), txt[:200])
    ok("요약은 한두 문장", all(1 <= x["say"]["k"].count("요.") <= 2 for x in d))
    w = B["week"]
    ok("주간 등락률 = 지난주 마지막 종가 → 이번 주 마지막 종가", w["SPY"]["a"] == "2027-01-08" and w["SPY"]["b"] == "2027-01-15" and w["d0"]["d"] == "2027-01-08")

    # ── 로봇: 전진 기록만 ──
    r = B["robot"]
    ok("거래 2건 · 이익 1 · 손실 1 · 평균", (r["n"], r["w"], r["l"], r["avg"]) == (2, 1, 1, 1.07), str((r["n"], r["w"], r["l"], r["avg"])))
    ok("판 까닭별 건수 = 기록", r["by"] == {"기한": 1, "익절": 1}, str(r.get("by")))
    ok("로봇 이름은 고정한 규칙 파일에서 · 옛 신호 이름은 지금 이름으로", [x["n"] for x in r["robots"]] == ["시험 로봇 하나", "시험 로봇 넷"] and J.rules(box("a"))["1"]["buy"] == "기회신호")
    a, b = r["cases"]
    ok("익절 사례: 신호일·산 날·판 날·가격·수량·투자금·수익률·손익", (a["k"], a["s"], a["d"], a["x"], a["p"], a["xp"], a["a"], a["q"], a["r"], a["pl"], a["gr"], a["h"]) == ("NVDA", "2027-01-07", "2027-01-08", "2027-01-12", 100, 106.5, 3000, 30.0, 6.32, 189.6, 6.5, 2), str(a)[:400])
    ok("손실 사례도 하나 · 판 까닭 그대로", (b["k"], b["r"], b["why"], b["h"]) == ("AMD", -4.18, "기한", 3), str(b)[:300])
    ok("신호 이름과 판단 근거", a["g"][0] == "황금신호" and "황금신호" in a["buy"] and b["g"][0] == "기회신호")
    ok("캔들은 신호 전 10봉부터 판 날까지 실제 일봉", a["b"][-1][0] == a["x"] and a["b"][0][0] < a["s"] and a["b"] == [x for x in S["stocks"][2]["ohlc60"] if a["b"][0][0] <= x[0] <= a["x"]])
    ok("미체결·진행 중", r["nm"] == 1 and r["miss"][0]["k"] == "MU" and r["no"] == 1 and r["open"][0]["k"] == "AVGO" and r["open"][0]["r"] == 1.5)
    with open(os.path.join(box("a"), "backtest", "robot-log.json"), "w") as f:
        f.write(json.dumps({"trades": [{"no": 4, "r": 9.9}] * 50}))
    r2 = J.build(box("a"), D("2027-01-16"), "2027-01-15", S, now)["robot"]
    ok("과거 검증 기록이 옆에 있어도 전진 기록만 읽음", r2 == r and "robot-log" not in re.sub(r'""".*?"""', "", open(os.path.join(HERE, "weekly-journal.py"), encoding="utf-8").read(), flags=re.S))
    B0 = FX.make(box("z"), D("2027-01-16"), trades=False)[0]["robot"]
    ok("거래가 없으면 0건 그대로(다른 기록으로 채우지 않음)", (B0["n"], B0["cases"], B0["miss"], B0["open"], B0["avg"]) == (0, [], [], [], None))

    # ── 휴장과 미갱신 ──
    B, J, S, now = FX.make(box("b"), D("2027-01-02"))
    d = {x["d"]: x for x in B["days"]}
    ok("12-31 한국 휴장 · 미국 개장, 1-1 둘 다 휴장", (d["2026-12-31"]["us"], d["2026-12-31"]["kr"], d["2027-01-01"]["us"], d["2027-01-01"]["kr"]) == ("open", "closed", "closed", "closed"))
    ok("휴장일에는 숫자를 만들지 않음", not any(d["2027-01-01"]["px"].values()) and not d["2027-01-01"].get("news") and "쉬는 날" in d["2027-01-01"]["say"]["k"])
    B = FX.make(box("c"), D("2027-01-16"), skip=(D("2027-01-13"),), late=(D("2027-01-14"),))[0]
    d = {x["d"]: x for x in B["days"]}
    ok("저장이 없던 날은 비워 둠(전날 값으로 채우지 않음)", d["2027-01-13"]["us"] == "open" and not d["2027-01-13"].get("news") and not d["2027-01-13"].get("vix") and not d["2027-01-13"].get("gpr"))
    ok("파일 안 날짜가 다른 날 것이면 쓰지 않음", not d["2027-01-14"].get("news") and not d["2027-01-14"].get("vix") and d["2027-01-14"].get("ndx") is None)
    ok("지수는 원장에서 와서 그대로", d["2027-01-13"]["px"]["SPY"] is not None)
    # 발행 시각보다 뒤에 저장된 것은 못 본다
    early = dt.datetime(2027, 1, 14, 12, tzinfo=dt.timezone.utc)
    B = FX.make(box("e"), D("2027-01-16"), now=early)[0]
    ok("앞날 자료 유입 없음(만드는 시각 이후 저장본·종가 제외)", all(not x.get("news") and not x["px"]["SPY"] for x in B["days"] if x["d"] >= "2027-01-14") and B["week"]["SPY"]["b"] == "2027-01-13")
    # 미국만 쉬는 금요일: 한국 종가는 들어간다
    B = FX.make(box("g"), D("2026-04-04"))[0]
    d = {x["d"]: x for x in B["days"]}
    ok("미국만 휴장인 금요일 — 한국은 기록", d["2026-04-03"]["us"] == "closed" and d["2026-04-03"]["kr"] == "open" and d["2026-04-03"]["px"]["KOSPI"] and B["week"]["KOSPI"]["b"] == "2026-04-03" and B["week"]["SPY"]["b"] == "2026-04-02")

    # ── 모의주문 연구 사례(실제 원장 · 화면의 채점기 그대로) ──
    run = lambda *a: json.loads(subprocess.run(["node", os.path.join(HERE, "weekly-cases.js"), *a], capture_output=True, text=True, check=True).stdout)
    asof = json.load(open(os.path.join(HERE, "..", "signals.json"), encoding="utf-8"))["market"]["last_date"]
    c = run("--asof", asof)
    ok("연구 사례: 전체 건수 = 갈래 합 · 체결 건수", c["n"] == sum(c["by"].values()) and 0 < c["filled"] <= c["done"] <= c["n"] and c["win"] <= c["filled"], str({k: v for k, v in c.items() if k != "cases"}))
    ok("갈래마다 하나 · 미체결·손절도 포함", {"none", "stop", "part"} <= set(c["cases"]) <= {"fill", "none", "part", "stop", "miss"})
    ok("사례의 사고판 값이 그날 실제 일봉 안에 있음", all(any(b[0] == e["d"] and b[3] - 1e-6 <= e["px"] <= b[2] + 1e-6 for b in x["bars"]) for x in c["cases"].values() for e in x["ev"] if e.get("px") and e["k"] != "end"))
    ok("미체결 사례는 산 값·수익률이 없음", c["cases"]["none"]["r"] is None and not c["cases"]["none"]["ev"])
    c2 = run("--asof", c["cases"]["stop"]["end"])
    ok("기준일 이후 일봉은 쓰지 않음", all(b[0] <= c["cases"]["stop"]["end"] for x in c2["cases"].values() for b in x["bars"]) and c2["n"] <= c["n"])
finally:
    shutil.rmtree(tmp)
print("실패" if bad else "모두 통과", bad)
sys.exit(1 if bad else 0)
