#!/usr/bin/env python3
"""주간 리포트 생성기 시험 — 저장소 파일을 임시 폴더에 복사해 돌린다(저장소는 건드리지 않음 · 외부 요청 없음).
   사용: (저장소 루트에서) python3 tools/test-weekly-report.py
   python3 tools/test-weekly-report.py --fixture 빈폴더  → 화면 시험(test-weekly-ui.js)이 쓸 3주치 시험 발행본을 그 폴더에만 만든다(순서를 일부러 바꾼 시험값 — 저장소에 넣지 않는다)
   보는 것: 휴장에 맞춘 발행 시각·중복·발행 30분 전까지 기다림·그 뒤 빠진 항목만 미갱신·정상 자료 보존·발행 뒤 소식·원본 변경/삭제 감지·지난주 순위 연결·60거래일 결과 한 번만 기록."""
import contextlib
import datetime as dt
import importlib.util
import io
import json
import os
import shutil
import subprocess
import sys
import tempfile

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
spec = importlib.util.spec_from_file_location("wr", os.path.join(ROOT, "tools", "weekly-report.py"))
W = importlib.util.module_from_spec(spec)
spec.loader.exec_module(W)
spec = importlib.util.spec_from_file_location("fx", os.path.join(ROOT, "tools", "weekly-fixture.py"))
FX = importlib.util.module_from_spec(spec)
spec.loader.exec_module(FX)
bad = 0


def ok(name, cond, extra=""):
    global bad
    bad += not cond
    print("통과" if cond else "실패", name, extra)


def T(s):
    return dt.datetime.fromisoformat(s + "+09:00")


def load(p):
    with open(p, encoding="utf-8") as f:
        return json.load(f)


def save(p, d):
    with open(p, "w", encoding="utf-8") as f:
        json.dump(d, f, ensure_ascii=False)


def quiet(f, *a):
    """(성공 여부, 멈춘 이유)"""
    try:
        with contextlib.redirect_stdout(io.StringIO()):
            return True, f(*a)
    except W.NotReady as e:
        return False, str(e)
    except SystemExit as e:
        return False, str(e.code)


# ── 휴장·조기 폐장 주의 마지막 거래일 ──
for sat, want in (("2027-01-02", "2026-12-31"), ("2026-11-28", "2026-11-27"), ("2026-04-04", "2026-04-02"), ("2026-12-26", "2026-12-24"), ("2026-12-19", "2026-12-18")):
    got = W.week_session(dt.date.fromisoformat(sat))
    ok(f"{sat} 발행분의 기준일", got == want, got)

# ── 휴장 일정에 맞춘 발행 시각(거래소 달력) — 기본은 토요일 09:00, 두 시장이 먼저 끝나면 앞당긴다 ──
for sat, pub, early, why in (("2026-12-19", "2026-12-19T09:00", False, "보통 주"), ("2027-01-02", "2027-01-01T09:00", True, "금요일 한미 동시 휴장(1/1)"), ("2026-12-26", "2026-12-25T09:00", True, "성탄절 · 전날 미국 단축 거래"),
                             ("2026-04-04", "2026-04-03T18:00", True, "성금요일 — 미국만 휴장, 한국장이 마지막"), ("2026-11-28", "2026-11-28T09:00", False, "추수감사절 뒤 금요일 단축 거래"), ("2026-07-04", "2026-07-03T18:00", True, "독립기념일 대체 휴장(금) · 서머타임"),
                             ("2026-05-02", "2026-05-02T09:00", False, "한국만 금요일 휴장(노동절)"), ("2026-03-14", "2026-03-14T09:00", False, "서머타임 시작 주")):
    q = W.plan(dt.date.fromisoformat(sat))
    ok(f"발행 예정 {sat} — {why}", q["pub"].isoformat()[:16] == pub and q["early"] == early, q["pub"].isoformat()[:16])
q = W.plan(dt.date(2027, 1, 2))
ok("서머타임: 여름은 05:30, 겨울은 06:30부터 자료를 봄", W.plan(dt.date(2026, 7, 11))["open"].isoformat()[:16] == "2026-07-11T05:30" and q["open"].isoformat()[:16] == "2027-01-01T06:30")
ok("조기 폐장이면 그만큼 일찍 자료를 봄", W.plan(dt.date(2026, 11, 28))["open"].isoformat()[:16] == "2026-11-28T03:30")
ok("휴장·단축 거래를 발행본에 적을 수 있음", q["off"] == {"us": ["2027-01-01"], "kr": ["2026-12-31", "2027-01-01"]} and W.plan(dt.date(2026, 11, 28))["half"]["us"] == ["2026-11-27"])
for t, want in (("2026-12-31T23:00", "2026-12-26"), ("2027-01-01T06:29", "2026-12-26"), ("2027-01-01T06:30", "2027-01-02"), ("2027-01-02T09:00", "2027-01-02"), ("2027-01-05T09:00", "2027-01-02"), ("2026-12-18T20:00", "2026-12-12")):
    ok(f"{t}에 볼 주차", W.target(T(t)).isoformat() == want, W.target(T(t)).isoformat())
ok("토·일·월요일은 같은 주차", len({W.issue_id(W.saturday(T(x))) for x in ("2027-01-02T09:00", "2027-01-03T09:10", "2027-01-04T07:40")}) == 1)

tmp = tempfile.mkdtemp(prefix="wr-test-")
try:
    repo = os.path.join(tmp, "repo")
    shutil.copytree(ROOT, repo, ignore=shutil.ignore_patterns(".git", "node_modules", "history", "lab", "docs", "robot-img", "*.mp3", "_site", "capture-fixtures"))
    P = lambda *x: os.path.join(repo, *x)
    for f in os.listdir(P("backtest", "weekly")):          # 이미 발행분이 있어도 시험은 첫 발행 전 상태에서 시작한다
        if f.startswith("wr-") or f in ("index.json", "ranks.json", "results.json"):
            os.remove(P("backtest", "weekly", f))
    asof = load(P("signals.json"))["market"]["last_date"]
    # 시장 일지·로봇·연구 사례는 test-weekly-journal.py가 따로 시험한다. 여기서는 시험용 저장소에서 만든 것을 끼워 발행 절차만 본다
    real_brief, real_plan, memo = W.brief, W.plan, {}

    def fake_brief(_, sat, *a):
        if memo.get("break"):
            raise ValueError("시험: 일지 오류")
        if sat not in memo:
            memo[sat] = FX.make(os.path.join(tmp, f"git-{sat}"), sat)[0]
        memo.setdefault("lab", json.loads(subprocess.run(["node", os.path.join(ROOT, "tools", "weekly-cases.js"), "--asof", asof], capture_output=True, text=True, check=True).stdout))
        return json.loads(json.dumps(dict(memo[sat], lab=memo["lab"])))

    W.brief = fake_brief
    W.plan = lambda sat: dict(real_plan(sat), last={"us": asof, "kr": real_plan(sat)["last"]["kr"]})     # 저장소에 있는 자료의 날짜를 그 주 마지막 거래일로 본다
    base = {}

    def patch(name, f):
        d = load(P(name))
        f(d)
        save(P(name), d)
        base[name] = d

    s = load(P("signals.json"))
    for x in s["stocks"]:
        if not str(x["ticker"]).endswith((".KS", ".KQ", ".HK")) and x.get("last_date") != asof:
            x["last_date"] = asof
    save(P("signals.json"), s)
    patch("backtest/option_daily.json", lambda d: d["meta"].update(session=asof))
    patch("backtest/cross_analysis.json", lambda d: d.update(asof=asof))
    patch("backtest/market_banner.json", lambda d: d["news"].update(date=asof))
    patch("backtest/lead-intersect.json", lambda d: d["markets"]["us"].update(live_date=asof))
    patch("backtest/econ_dash.json", lambda d: d["heat"]["us"]["asof"].update(cross=asof))
    L = load(P("backtest/liquidity-research.json"))["markets"]["us"]
    names = {t["key"]: t["name"] for t in L["themes"]}
    order = lambda fam: (lambda a: a + [k for k in names if k not in a])([r["key"] for r in L["live"][fam]["rows"]])
    raw = {"asof": asof, "names": names, "synthetic": True, "ai": {"model": "ENS2", "h": 60, "q": 0.7, "order": order("composite2"), "s1": 0.5, "thr": 0.6, "sig": False, "picks": [], "score": {k: round(.5 - i / 100, 5) for i, k in enumerate(order("composite2"))}},
           "liq": {"model": "X", "h": 60, "q": 0.7, "order": order("liquidity")}, "results": {}}
    rawdir = os.path.join(tmp, "raw")
    os.makedirs(rawdir)
    put = lambda d: save(os.path.join(rawdir, "weekly-raw.json"), d)
    put(raw)
    files = lambda: W.issues(repo)
    now, early = T("2027-01-01T08:30"), T("2027-01-01T08:29")          # 발행 예정 09:00 — 30분 전부터는 기다리지 않는다

    if "--fixture" in sys.argv:
        o = raw["ai"]["order"]
        shutil.copy(P("backtest", "weekly", "ai-signals.json"), rawdir)
        G = lambda ks, a: [{"key": k, "ret": round(a - i * 1.3, 2), "exc": round(a - i * 1.3 - .8, 2)} for i, k in enumerate(ks)]   # 시험용 숫자
        one = lambda n, a, **k: dict({"asof": "x", "entry": "2026-12-21", "last": "2027-01-15", "n": n, "h": 60, "bench": .8, "cost_pct": .15, "sig": False, "logged": True, "picks": [], "types": {"ai": G(o[:5], a), "liq": G(raw["liq"]["order"][:5], a - 1)}}, **k)
        TRK = {"wr-2026-12-19": one(18, 3.4), "wr-2026-12-26": one(14, -2.1), "wr-2027-01-02": one(9, 1.2), "wr-2027-01-09": one(4, .6, sig=True, picks=G(o[:3], .6))}
        res = {"wr-2027-01-02": {"entry": "2027-01-04", "exit": "2027-03-31", "bench": 2.5, "cost_pct": .15, "types": {"ai": G(o[:5], 7.7)}, "sig": False, "picks": []}}
        for t, od in (("2027-01-01T08:30", o), ("2027-01-09T08:30", o[:1] + o[2:6] + o[1:2] + o[6:]), ("2027-01-16T08:30", o[:1] + o[5:8] + o[1:5] + o[8:])):
            put(dict(raw, ai=dict(raw["ai"], order=od), track=TRK, results=res if t > "2027-01-10" else {}))
            r, why = quiet(W.build, repo, rawdir, T(t))
            if not r:
                sys.exit(f"시험 발행본을 못 만듦: {why}")
        shutil.copytree(P("backtest", "weekly"), sys.argv[sys.argv.index("--fixture") + 1], dirs_exist_ok=True)
        sys.exit(0)

    # ── 발행 시간 ──
    for t, want in (("2026-12-31T09:00", False), ("2027-01-01T06:29", False), ("2027-01-01T06:30", True), ("2027-01-02T09:00", True), ("2027-01-04T12:00", True), ("2027-01-04T12:01", False), ("2027-01-06T09:00", False), ("2027-01-08T09:00", False), ("2027-01-09T06:30", True)):
        r, why = quiet(W.gate, repo, T(t))
        ok(f"발행 조건 {t}", r == want, "" if r else why)

    # ── 덜 들어온 자료: 30분 전까지는 기다리고, 그 뒤에는 그 항목만 '미갱신'으로 적고 낸다 ──
    W_DIR = P("backtest", "weekly")

    def reset():
        for f in os.listdir(W_DIR):
            if f.startswith("wr-") or f in ("index.json", "ranks.json", "results.json", "track.json", "updates.json"):
                os.remove(os.path.join(W_DIR, f))

    def with_old(name, change, f):
        d0 = load(P(name)) if name else None
        if name:
            d = json.loads(json.dumps(d0))
            change(d)
            save(P(name), d)
        try:
            return f()
        finally:
            if name:
                save(P(name), d0)

    def missing(label, name, change, keys, wait=True, day=None):
        r, why = with_old(name, change, lambda: quiet(W.gate, repo, early))
        if wait:
            ok(f"기다림 — {label}", not r and "덜 들어온" in str(why), str(why)[:110])
        r, I = with_old(name, change, lambda: quiet(W.build, repo, rawdir, now))
        good = r and set(I["miss"]) == set(keys) and files() == ["wr-2027-01-02"]
        ok(f"발행 — {label}: 그 항목만 미갱신", good, I["miss"] if r else str(I)[:160])
        if r:
            for t in W.TYPES:
                x = I["types"][t]
                if t in keys:
                    ok(f"  {label}: 옛 순위는 날짜와 함께 싣고 이번 주 기록에는 안 넣음", x["miss"] and x["order"] == [] and x["n"] == 0 and x["stale"] == day and t not in W.history(repo)[-1]["r"], x["stale"])
                else:
                    ok(f"  {label}: {t} 순위는 그대로", len(x["order"]) == x["n"] >= 5 and "miss" not in x) if t == "ai" else None
            ok(f"  {label}: 문장에 빈 값이 없음", all(z["t"] and z["e"] and "None" not in z["t"] + z["e"] for z in I["summary"]) and I["head"]["t"], [z["k"] for z in I["summary"]] if any(not z["t"] for z in I["summary"]) else "")
        reset()
        return I if r else None

    old = "2020-01-02"
    missing("옵션 수급", "backtest/option_daily.json", lambda d: d["meta"].update(session=old), ["opt"], day=old)
    missing("교차 자료", "backtest/cross_analysis.json", lambda d: d.update(asof=old), ["cross"])
    missing("교차 신호표", "backtest/econ_dash.json", lambda d: d["heat"]["us"]["asof"].update(cross=old), ["cross"], wait=False)
    missing("뉴스", "backtest/market_banner.json", lambda d: d["news"].update(date=old), ["news"])
    missing("실물경제 연구", "backtest/lead-intersect.json", lambda d: d["markets"]["us"].update(live_date=old), ["econ"], wait=False, day=old)
    lq0 = load(P("backtest/liquidity-research.json"))
    save(P("backtest/liquidity-research.json"), dict(lq0, markets=dict(lq0["markets"], us=dict(lq0["markets"]["us"], live_date=old))))
    for label, d in (("AI 연구 기준일이 다름", dict(raw, asof=old)), ("AI 순위가 비어 있음", dict(raw, ai=dict(raw["ai"], order=[]))), ("신호 기준값이 없음", dict(raw, ai=dict(raw["ai"], thr=None))), ("연구 결과 파일이 없음", None)):
        put(d) if d else os.remove(os.path.join(rawdir, "weekly-raw.json"))
        I = missing(label, None, None, ["ai", "liq"], wait=False, day=old)
        ok(f"  {label}: 신호를 지어내지 않음", I and I["signal"]["na"] and not I["signal"]["sig"] and I["signal"]["s1"] is None and "미갱신" in I["head"]["t"])
    save(P("backtest/liquidity-research.json"), lq0)
    put(dict(raw, ai=dict(raw["ai"], order=raw["ai"]["order"][1:] + raw["ai"]["order"][:1])))
    r, why = quiet(W.build, repo, rawdir, now)
    ok("미발행 — 화면 순위와 1위가 다르면 값이 틀린 것이라 멈춤", not r and not files(), why)
    put(raw)
    memo["break"] = 1
    missing("시장 일지", None, None, ["brief"], wait=False)
    memo.pop("break")

    # ── 미국 종가는 예정 시각 90분 뒤까지 기다리고, 끝내 안 오면 그 주에 저장된 마지막 거래일로 낸다 ──
    for label, ch in (("주가가 옛날 것", lambda d: d["market"].update(last_date=old)), ("종목 10%가 덜 들어옴", lambda d: [x.update(last_date=old) for x in d["stocks"][::8]]), ("시장 국면 조회 실패", lambda d: d["market"].update(detail="조회 실패"))):
        r, why = with_old("signals.json", ch, lambda: quiet(W.gate, repo, T("2027-01-01T10:29")))
        ok(f"기다림 — {label}", not r and "기다림" in str(why), str(why)[:110])
    r, why = with_old("signals.json", lambda d: d["market"].update(last_date=old), lambda: quiet(W.gate, repo, T("2027-01-01T10:31")))
    ok("그 주 종가가 하나도 없으면 발행하지 않음", not r and "하나도 없음" in str(why), str(why)[:110])
    r, g3 = with_old("signals.json", lambda d: [x.update(last_date=old) for x in d["stocks"][::8]], lambda: quiet(W.gate, repo, T("2027-01-01T10:31")))
    ok("일부 종목만 빠졌으면 90분 뒤 '주가 미갱신'으로 표시하고 진행", r and g3[1] == asof and set(g3[2]) == {"px"}, "" if r else g3)

    # ── 연구 파일은 기준일이 맞을 때만 저장소로 옮긴다(정상 자료 보존) ──
    RS = ("liquidity-research", "liquidity-forward", "ai-model-versions", "lead-intersect", "lead-intersect-forward")
    raw2 = os.path.join(tmp, "raw2")
    os.makedirs(raw2)
    was = {f: open(P("backtest", f + ".json"), "rb").read() for f in RS}
    for f in RS:
        d = load(P("backtest", f + ".json"))
        if "markets" in d:
            d["markets"]["us"]["live_date"] = asof if f == "lead-intersect" else old
        save(os.path.join(raw2, f + ".json"), dict(d, mark=1))
    r, done = quiet(W.take, repo, raw2, now)
    ok("기준일이 맞는 연구만 옮기고 나머지는 원래 파일 그대로", done == ["lead-intersect"] and all(open(P("backtest", f + ".json"), "rb").read() == was[f] for f in RS[:3]) and load(P("backtest/lead-intersect.json"))["mark"] == 1, done)
    for f in RS:
        open(P("backtest", f + ".json"), "wb").write(was[f])
    r, done = quiet(W.take, repo, os.path.join(tmp, "nothing"), now)
    ok("연구가 통째로 실패해도 원래 파일 그대로", r and done == [] and all(open(P("backtest", f + ".json"), "rb").read() == was[f] for f in RS))

    # ── 마지막 거래일의 시장 일지가 덜 들어왔으면 기다린다 ──
    sat = dt.date(2027, 1, 16)
    S2 = FX.make(os.path.join(tmp, "late"), sat, skip=(dt.date(2027, 1, 15),))[2]
    shutil.copy(P("signals.json"), os.path.join(tmp, "late", "signals.json"))
    ms = {}
    go = lambda t, late: quiet(real_brief, os.path.join(tmp, "late"), sat, "2027-01-15", S2, T(t), late, ms)
    r, why = go("2027-01-16T07:40", False)
    ok("08:30 전에는 뉴스·옵션 자료를 기다림", not r and "덜 들어옴" in str(why), str(why)[:120])
    r, B = go("2027-01-16T08:31", True)
    ok("08:30부터는 없는 자료를 비워 둔 채 제시간에 냄", r and B["days"][-1]["px"]["SPY"] and not B["days"][-1].get("news") and B["lab"]["n"] > 0, "" if r else str(B)[:200])

    ok("일지에서 빠진 뉴스·옵션도 마지막 날짜와 함께 미갱신으로 적음", set(ms) == {"news", "opt"} and all(v == "2027-01-14" for v in ms.values()), ms)

    # ── 정상 발행 ──
    r, I = quiet(W.build, repo, rawdir, now)
    ok("정상 자료면 1건 발행", r and files() == ["wr-2027-01-02"], "" if r else I)
    ok("조기 발행: 금요일 09:00 · 조기 발행 표시 · 빠진 항목 없음", I["publish_at"] == "2027-01-01T09:00+09:00" and I["sched"]["early"] is True and I["miss"] == {}, I["publish_at"])
    ok("유형 6개 · 유형마다 TOP 5 · 전체 순위 저장", set(I["types"]) == set(W.TYPES) and all(len(t["rows"]) == 5 and len(t["order"]) == t["n"] >= 5 for t in I["types"].values()))
    dn = lambda t: [I["types"][t]["score"].get(k) for k, _ in I["types"][t]["order"]]
    ok("테마별 분석 점수도 저장 · 점수 순서 = 순위", all(dn(t) and None not in dn(t) and dn(t) == sorted(dn(t), reverse=True) for t in ("ai", "opt", "econ", "up", "reb")), str({t: len(I["types"][t]["score"]) for t in W.TYPES}))
    ok("AI 순위는 원자료 그대로", [k for k, _ in I["types"]["ai"]["order"]] == raw["ai"]["order"])
    ok("요약 14항목 · 한국어와 영어", len(I["summary"]) == 14 and all(x["t"] and x["e"] for x in I["summary"]))
    ok("신호 없음이면 고른 테마도 없음", I["signal"]["sig"] is False and I["signal"]["picks"] == [])
    ok("시장 일지 · 다음 주 일정 · 로봇 전진 기록 · 연구 사례가 한 발행본에", set(I["brief"]) == {"days", "week", "next", "evok", "robot", "lab"} and isinstance(I["brief"]["evok"], bool) and len(I["brief"]["days"]) == 5)
    f1 = P("backtest", "weekly", "wr-2027-01-02.json")
    b1 = open(f1, "rb").read()
    idx = load(P("backtest/weekly/index.json"))["issues"]
    ok("목록에 다음 발행 예정 시각을 적음", load(P("backtest/weekly/index.json"))["next"] == {"id": "wr-2027-01-09", "at": "2027-01-09T09:00+09:00", "early": False})
    ok("목록 1건 · 순위 파일에 이번 주 추가", len(idx) == 1 and load(P("backtest/weekly/ranks.json"))["weeks"][-1]["id"] == "wr-2027-01-02")

    # ── 같은 주는 한 번만 ──
    put(dict(raw, ai=dict(raw["ai"], s1=0.9, sig=True)))
    quiet(W.build, repo, rawdir, T("2027-01-03T09:10"))
    ok("같은 주에 다시 돌려도 원본 그대로", open(f1, "rb").read() == b1 and len(files()) == 1)
    for t in ("2027-01-01T10:10", "2027-01-02T09:00", "2027-01-03T09:10"):
        r, why = quiet(W.gate, repo, T(t))
        ok(f"조기 발행한 주는 {t}에 다시 발행하지 않음", not r and "이미 발행됨" in str(why), why)

    # ── 조기 발행 뒤 나온 소식 — 원본은 그대로, 하루치가 끝난 날만 한 번씩 ──
    class NT:
        RULE_HASH = load(P("backtest/news_counts.json"))["rules"]
        calls = []

        @staticmethod
        def build(d, hist):
            NT.calls.append(d.isoformat())
            if d.isoformat() == "2099-01-01":
                raise RuntimeError
            one = {"name": "시험 뉴스", "x": 2.0, "n": 50, "usual": 25.0, "title": "Test", "url": "https://example.org/a"}
            return {"top": {"g": [one], "m": [one, one]}, "hist": dict(hist, **{d.isoformat(): {}})}
    W.plan = lambda s: real_plan(s)
    I0 = load(f1)
    last_us = dt.date.fromisoformat(I0["sched"]["last"]["us"])
    nd = lambda t: [str(x) for x in W.news_days(repo, T(t))[1]]
    first = (last_us + dt.timedelta(days=1)).isoformat()
    ok("하루치가 끝나기 전에는 적지 않음", nd("2026-12-31T08:00") == [] or nd("2026-12-31T08:00")[0] == first)
    r, n1 = quiet(W.post_news, repo, T("2027-01-02T08:10"), NT)
    U1 = load(P("backtest/weekly/updates.json"))["items"]["wr-2027-01-02"]
    ok("1/1 하루치까지 덧붙임", r and U1[-1]["d"] == "2027-01-01" and U1[0]["d"] == first and len(U1[-1]["m"]) == 2, [x["d"] for x in U1])
    r, _ = quiet(W.post_news, repo, T("2027-01-04T08:10"), NT)
    U2 = load(P("backtest/weekly/updates.json"))["items"]["wr-2027-01-02"]
    ok("다음에는 새 날짜만 덧붙이고 앞서 적은 것은 그대로 · 일요일까지만", U2[: len(U1)] == U1 and [x["d"] for x in U2[len(U1):]] == ["2027-01-02", "2027-01-03"], [x["d"] for x in U2])
    r, why = quiet(W.post_news, repo, T("2027-01-04T16:40"), NT)
    ok("더 덧붙일 것이 없으면 아무것도 안 함", not r, why)
    ok("발행본 원본은 그대로", open(f1, "rb").read() == b1)
    W.plan = lambda sat: dict(real_plan(sat), last={"us": asof, "kr": real_plan(sat)["last"]["kr"]})

    # ── 다음 주: 지난주 순위 연결 + 60거래일 결과는 한 번만 ──
    o2 = raw["ai"]["order"]
    r1 = {"entry": "x", "exit": "y", "bench": 1.0, "cost_pct": 0.15, "types": {}}
    put(dict(raw, results={"wr-2027-01-02": r1}))
    r, I2 = quiet(W.build, repo, rawdir, T("2027-01-09T08:30"))
    ok("다음 주 발행 · 지난주는 앞 발행본", r and I2["prev"]["id"] == "wr-2027-01-02", "" if r else I2)
    ok("보통 주는 토요일 09:00 · 조기 발행 아님", I2["publish_at"] == "2027-01-09T09:00+09:00" and I2["sched"]["early"] is False and W.news_days(repo, T("2027-01-11T08:00"))[1] == [], I2["publish_at"])
    ok("지난주 순위가 앞 발행본과 같음", all(p == [k for k, _ in I["types"][t]["order"]].index(k2) + 1 for t in W.TYPES for k2, p in I2["types"][t]["order"] if p is not None) and [p for _, p in I2["types"]["ai"]["order"][:3]] == [1, 2, 3])
    put(dict(raw, results={"wr-2027-01-02": dict(r1, bench=99.0)}))
    quiet(W.build, repo, rawdir, T("2027-01-16T08:30"))
    ok("이미 적은 결과는 바뀌지 않음", load(P("backtest/weekly/results.json"))["results"]["wr-2027-01-02"]["bench"] == 1.0 and len(files()) == 3)
    ok("앞 발행본 파일도 그대로", open(f1, "rb").read() == b1)
    put(dict(raw, track={"wr-2027-01-02": {"n": 9}}))
    I4 = quiet(W.build, repo, rawdir, T("2027-01-23T08:30"))[1]
    tk = load(P("backtest/weekly/track.json"))
    ok("진행 성과는 track.json에만 적고 확정 결과·발행본은 그대로", tk["weeks"] == {"wr-2027-01-02": {"n": 9}} and "확정 아님" in tk["note"] and load(P("backtest/weekly/results.json"))["results"]["wr-2027-01-02"]["bench"] == 1.0 and open(f1, "rb").read() == b1)
    ok("실제 픽과 과거 검증 신호를 나눠 적음", I4["signal"]["live"]["last"] is None and "test_last" in I4["signal"])
    ok("관련 종목은 교차표 자료 그대로", bool(I4["reps"]) and all(I4["reps"][x["key"]] == x["reps"] for x in load(P("backtest/econ_dash.json"))["heat"]["us"]["rows"] if x["reps"]))

    # ── 원본 변경·삭제 감지 ──
    def chk():
        argv, sys.argv = sys.argv, ["x", "check", "--repo", repo]
        try:
            return quiet(W.main)
        finally:
            sys.argv = argv

    ok("점검: 원본 그대로면 통과", chk()[0])
    save(f1, dict(json.loads(b1), label="바꿈"))
    ok("점검: 발행본이 바뀌면 멈춤", not chk()[0], chk()[1])
    ok("목록 다시 만들기도 멈춤", not quiet(W.index, repo)[0])
    os.remove(f1)
    ok("점검: 발행본이 사라지면 멈춤", not chk()[0])
    ok("목록 다시 만들기도 멈춤(삭제)", not quiet(W.index, repo)[0])
finally:
    shutil.rmtree(tmp)
print("실패" if bad else "모두 통과", bad)
sys.exit(1 if bad else 0)
