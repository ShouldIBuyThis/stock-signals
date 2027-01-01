#!/usr/bin/env python3
"""옵션 받기 자동 복구 시험 — 가짜 응답으로만 돈다(외부 요청 없음 · 저장소는 읽기만).
   사용: (저장소 루트에서) python3 tools/test-options-recover.py
   보는 것: 429 뒤 점점 길게 기다리기·토큰 새로 받기·전부 빈 응답·0건은 실패·일부만 받은 종목은 통째로 다시·정상 자료 보존과 기준일·다음 실행의 자동 복구."""
import contextlib
import datetime as dt
import importlib.util
import io
import json
import os
import sys
import tempfile
import types

import pandas as pd

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
spec = importlib.util.spec_from_file_location("ed", os.path.join(ROOT, "tools", "econ-daily.py"))
E = importlib.util.module_from_spec(spec)
with contextlib.redirect_stdout(io.StringIO()):
    spec.loader.exec_module(E)
bad = 0


def ok(name, cond, extra=""):
    global bad
    bad += not cond
    print("통과" if cond else "실패", name, extra)


class Limit(Exception):
    pass


ASOF = pd.Timestamp("2026-12-31")
MON = [pd.Timestamp("2027-01-15")]
TK = [f"T{i:02d}" for i in range(40)]
COL = dict(strike=[100.0], openInterest=[10], volume=[5], impliedVolatility=[.3], bid=[1.0], ask=[1.1], lastPrice=[1.05], lastTradeDate=["2026-12-31"])


class Site:
    """야후 흉내. token: good(정상) · poison(토큰을 새로 받기 전까지 모든 응답이 빔 — 가정) · limit(요청마다 429). heal = 이 횟수만큼 토큰을 새로 받으면 풀린다."""

    def __init__(self, token="good", heal=1, empty=(), cut=None):
        self.token, self.heal, self.empty, self.cut = token, heal, set(empty), dict(cut or {})
        self.fresh, self.waits, self.asked, self.t = 0, [], {}, 0.0

    def make(self, t):
        S = self

        class T:
            @property
            def options(self):
                S.asked[t] = S.asked.get(t, 0) + 1
                if S.token == "limit":
                    raise Limit("Too Many Requests. Rate limited. Try after a while.")
                return () if S.token == "poison" or t in S.empty else ("2027-01-08", "2027-01-15")

            def option_chain(self, e):
                if S.cut.get(t) == e:                       # 만기 두 개 중 뒤엣것에서 한 번 막힌다
                    del S.cut[t]
                    raise Limit("HTTP 429")
                return types.SimpleNamespace(calls=pd.DataFrame(COL), puts=pd.DataFrame(COL))
        return T()

    def sleep(self, s):
        if s >= 30:
            self.waits.append(s)

    def refresh(self):
        self.fresh += 1
        if self.fresh >= self.heal:
            self.token = "good"


def fetch(S, tk=TK, **k):
    old, E.fresh_token = E.fresh_token, S.refresh
    try:
        with contextlib.redirect_stdout(io.StringIO()):
            return E.fetch_chains(tk, ASOF, MON, make=S.make, sleep=S.sleep, **k)
    finally:
        E.fresh_token = old


def why(f, *a):
    try:
        f(*a)
        return None
    except E.OptionsFail as e:
        return e


S = Site()
out, failed, _ = fetch(S)
ok("정상이면 한 번에 · 기다리지 않음", len(out) == 40 and not failed and not S.waits and S.fresh == 0)

S = Site("poison")
out, failed, _ = fetch(S)
ok("모든 종목이 빈 응답(12/31과 같은 모양) → 1분 뒤 토큰을 새로 받아 전부 복구", len(out) == 40 and not failed and S.waits == [60] and S.fresh == 1, S.waits)
ok("막힌 동안에는 일찍 멈춰 요청을 쏟지 않음", sum(S.asked.values()) <= 40 + 16, sum(S.asked.values()))

S = Site("limit", heal=3)
out, failed, _ = fetch(S)
ok("429가 이어지면 1·3·7분으로 점점 길게", len(out) == 40 and S.waits == [60, 180, 420] and S.fresh == 3, S.waits)

S = Site("limit", heal=99)
out, failed, _ = fetch(S)
e = why(E.options_ok, len(out), len(TK), failed)
ok("끝까지 막히면 네 번 다시 받은 뒤 실패", not out and len(failed) == 40 and S.waits == list(E.OPT_WAIT) and e and e.why == "limit", str(e))
S = Site("poison", heal=99)
out, failed, _ = fetch(S)
e = why(E.options_ok, len(out), len(TK), failed)
ok("빈 응답 0건도 성공이 아니라 실패", not out and e and e.why in ("empty", "limit") and e.n_ok == 0 and e.n == 40, str(e))

S = Site(empty=TK[:2])
out, failed, _ = fetch(S)
ok("몇 종목만 비면 한 번만 더 묻고 그 종목만 실패", len(out) == 38 and [x[0] for x in failed] == TK[:2] and S.waits == [60] and why(E.options_ok, 38, 40, failed) is None, S.waits)
S = Site(cut={"T05": "2027-01-15"})
out, failed, _ = fetch(S)
ok("만기를 절반만 받은 종목은 통째로 다시 받음", len(out) == 40 and len(out["T05"]) == 2 and S.asked["T05"] == 2)
e = why(E.options_ok, 19, 40, [["A", "만기 목록 실패"]])
ok("절반 미만은 실패 · 절반부터 인정", e and e.why == "few" and why(E.options_ok, 20, 40, []) is None)
S = Site("limit", heal=99)
fetch(S, budget=200)
ok("정해진 시간을 넘겨 기다리지 않음", sum(S.waits) <= 240, S.waits)

# ── 실제 yfinance의 토큰 저장소를 비우는지 ──
try:
    from yfinance.data import YfData
except ImportError:
    print("건너뜀 토큰 비우기(yfinance 없음)")
else:
    d = YfData()
    d._crumb, d._cookie = "Too Many Requests\r\n", object()
    E.fresh_token()
    ok("야후 토큰과 쿠키를 비워 다음 요청에서 새로 받음", YfData()._crumb is None and YfData()._cookie is None)

# ── 실패한 날: 정상 자료 보존 · 기준일 그대로 · 실패한 날짜 적기 ──
with tempfile.TemporaryDirectory() as tmp:
    os.makedirs(os.path.join(tmp, "backtest"))
    p = os.path.join(tmp, "backtest", "option_daily.json")
    good = {"meta": {"session": "2026-12-30", "n_ok": 159, "n_tickers": 159}, "rank": {"strong": {"rows": [{"key": "ai"}]}}, "index": {"SPY": {"pcr_oi": 1.5}}}
    json.dump(good, open(p, "w"))
    raw = open(p).read()
    k1 = E.keep_options(tmp, "2026-12-31", E.OptionsFail("limit", "x", 0, 159))
    ok("직전 정상 자료의 값과 기준일은 그대로", k1["meta"]["session"] == "2026-12-30" and k1["rank"] == good["rank"] and k1["index"] == good["index"] and open(p).read() == raw)
    ok("갱신 실패한 날과 보여 주는 자료의 날을 함께 적음", k1["meta"]["stale"] == "12.31 갱신 실패(야후 요청 한도) — 12.30 자료를 보여 줘요" and k1["meta"]["fail"]["session"] == "2026-12-31" and k1["meta"]["fail"]["tries"] == 1, k1["meta"]["stale"])
    json.dump(k1, open(p, "w"))
    k2 = E.keep_options(tmp, "2026-12-31", RuntimeError("x"))
    ok("같은 날 또 실패하면 횟수만 늘어남", k2["meta"]["fail"]["tries"] == 2 and k2["meta"]["session"] == "2026-12-30")
    k3 = E.keep_options(tmp, "2027-01-04", E.OptionsFail("few", "x", 30, 159))
    ok("다른 날은 새로 셈", k3["meta"]["fail"]["tries"] == 1 and k3["meta"]["session"] == "2026-12-30")
    os.remove(p)
    ok("보여 줄 정상 자료가 없으면 만들지 않음", E.keep_options(tmp, "2026-12-31", RuntimeError("x")) is None)

# ── 다음 실행이 스스로 다시 받는지 ──
at = dt.datetime.strptime(k1["meta"]["fail"]["at"], "%Y-%m-%dT%H:%M:%SZ").replace(tzinfo=dt.timezone.utc)
cx = {"asof": "2026-12-31"}
R = lambda opt, c, d, m: E.recover_state(opt, c, d, at + dt.timedelta(minutes=m))
ok("실패 직후에는 기다리고 1시간 뒤부터 옵션만 다시 받음", R(k1, cx, "2026-12-31", 20) == "wait" and R(k1, cx, "2026-12-31", 61) == "recover")
ok("이미 정상이면 다시 받지 않음", R({"meta": {"session": "2026-12-31"}}, cx, "2026-12-31", 90) == "")
ok("새 거래일이면 처음부터 전체 수집", R(k1, cx, "2027-01-04", 9000) == "")
ok("그날 수집이 통째로 안 된 경우도 전체 수집", R(k1, {"asof": "2026-12-30"}, "2026-12-31", 90) == "")
print("실패" if bad else "모두 통과", bad)
sys.exit(1 if bad else 0)
