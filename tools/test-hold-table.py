#!/usr/bin/env python3
"""보유 전략 통계 주간 갱신(tools/hold-table.py) 시험 — 통신 없이. 시각 제한 · 이상한 새 표 거르기 · 묶음을 섞지 않기 · 커밋 대상 한 파일.
사용: (저장소 루트에서) python3 tools/test-hold-table.py"""
import copy
import importlib.util
import json
import os
import pickle
import re
import subprocess
import sys
import tempfile
from datetime import datetime

import numpy as np

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__))); s = importlib.util.spec_from_file_location("ht", os.path.join(ROOT, "tools/hold-table.py")); H = importlib.util.module_from_spec(s); sys.modules["ht"] = H; s.loader.exec_module(H)
n = bad = 0


def ok(t, c, x=""):
    global n, bad
    n += 1; bad += not c; print("  ok " if c else "FAIL ", t, "" if c else x)


# ── 돌려도 되는 시각 ── 2027-01-03 = 일요일
at = lambda d, h, m=0: datetime(2027, 1, d, h, m, tzinfo=H.KST); run = lambda *a, **k: H.may_run(*a, **k)[0]
ok("일요일 03:17 · 12:43에 돈다", run(at(3, 3, 17), "2026-12-27") and run(at(3, 12, 43), "2026-12-27"))
ok("예약이 늦어도 월요일 04시 전이면 돈다", run(at(4, 3, 59), "2026-12-27")); ok("그 뒤로는 안 돈다(월~토 낮)", not any(run(at(d, h), "2026-12-01") for d in range(4, 9) for h in range(4, 24)) and not run(at(9, 7, 15), "2026-12-01"))
ok("같은 주의 표가 있으면 다시 만들지 않는다", not run(at(3, 12, 43), "2027-01-03")); ok("묶음이 덜 찬 첫 표는 바로 새로 만든다", run(at(3, 3, 17), "2027-01-01", full=False))
ok("손으로 돌려도 국장·미장 갱신 시간대는 피한다", not run(at(4, 16, 10), None, force=True) and not run(at(5, 7, 15), None, force=True) and not run(at(9, 7, 15), None, force=True) and run(at(3, 15), None, force=True) and run(at(4, 21), None, force=True))

# ── 일봉을 못 받은 관심종목 다시 받기 ──
hit = []; fake_get = lambda t: (hit.append(t), {"A": {"t": "A"}, "B": {"t": "B"} if hit.count("B") >= 2 else None}.get(t))[1]
got = H.again(["A", "B", "C"], fake_get, wait=0); ok("못 받은 관심종목은 다시 받고, 받은 종목은 또 받지 않는다", sorted(got) == ["A", "B"] and hit.count("A") == 1 and hit.count("B") == 2, str(hit))
ok("끝내 못 받은 종목은 지어내지 않는다(3번까지)", "C" not in got and hit.count("C") == 3); ok("빠진 종목이 없으면 받지 않는다", H.again([], fake_get, wait=0) == {} and len(hit) == 6)

# ── 지어낸 표본으로 표 만들기(숫자는 시험용 · 어디에도 저장하지 않는다) ──
def fake(seed=1, big=30, lev=40, etf=40, months=60):
    r = np.random.default_rng(seed); D = [y * 10000 + m * 100 + 28 for y in range(2026, 2007, -1) for m in range(12, 0, -1)][:months]; R = []
    for c, mk, k in ((0, 0, 60), (1, 1, 60), (2, 0, etf), (2, 1, 35), (3, 0, lev), (3, 1, 8)): R += [(c, mk)] * k
    N = len(R) * len(D); day = np.tile(np.array(D), len(R)); tid = np.repeat(np.arange(len(R)), len(D)); cls = np.repeat([c for c, _ in R], len(D)); mk = np.repeat([m for _, m in R], len(D)); E = {"day": day, "tid": tid, "cls": cls, "mk": mk, "vol": r.uniform(.005, .06, N), "size": r.integers(0, 3, N), "real": np.ones((N, len(H.U)), bool), "full": np.ones((N, len(H.HZ)), bool), "clean": np.ones((N, len(H.HZ)), bool), "sok": np.ones((N, len(H.HS)), bool)}
    sp = np.where(cls == 3, .2, 1.)[:, None]; E["rec"] = np.maximum(1, r.exponential(1, (N, len(H.U))) * np.array(H.U) * 900 * sp).astype(int); E["rec"][E["rec"] > 1260] = 0; E["sup"] = r.integers(0, 400, N); E["res"] = r.integers(0, 400, N); E["mae"] = -r.uniform(0, .6, (N, len(H.U)))
    for w in H.WAYS: E["r|" + w] = r.normal(.03, .1, (N, len(H.HS))) + (cls == 3)[:, None] * .5; E["b|" + w] = r.random((N, len(H.HS), len(H.US))) < .3
    E["ix"] = {m: {"day": np.array(D), "up": np.array([i % 2 for i in range(len(D))]), "ok": np.ones(len(D), bool)} for m in ("US", "KR")}; E["names"] = [str(i) for i in range(len(R))]; E["now"] = {"AAA": (20261228, .02, "주식", "US"), "BBB.KS": (20261228, .02, "일반", "KR"), "CCC": (20261228, .03, "레버리지", "US")}; return E


J = H.table(fake(), "2027-01-03")
ok("여섯 묶음 이름과 형식 2판", J["v"] == 2 and J["cls"] == list(H.CLS) and J["made"] == "2027-01-03" and J["asof"] == 202612); ok("관심종목은 종류 × 시장 묶음으로", [J["now"][t][0] for t in ("AAA", "BBB.KS", "CCC")] == [0, 3, 4], J["now"])
ok("레버리지 성적이 일반 ETF 칸에 섞이지 않는다", all(J["W"][f"4|3|{h}"]["그대로 보유"]["mean"] > .45 and J["W"][f"2|3|{h}"]["그대로 보유"]["mean"] < .1 for h in H.HS)); ok("종목이 모자란 묶음(한국 레버리지 8종목)은 비운다", not any(k.startswith("5|") for z in "TW" for k in J[z]))
ok("개별주에는 '전체' 칸을 만들지 않는다", not any(re.match(r"[01]\|3\|", k) for z in "TW" for k in J[z])); ok("합격 판정을 넣지 않는다", not re.search(r'"(pass|goal|miss|F)"', json.dumps(J, default=str)))

# ── 이전 표와 대조 ──
ok("다음 주에 다시 만든 표는 통과", not H.guard(J, J) and not H.guard(H.table(fake(months=60), "2027-01-10"), J), H.guard(J, J))
def broke(f):
    x = copy.deepcopy(J); f(x); return bool(H.guard(x, J, ["AAA", "BBB.KS", "CCC"]))
def half(x):
    for w in x["W"].values():
        for d in w.values(): d["mean"] += .1
def drop(x): x["T"] = {k: v for k, v in x["T"].items() if not k.startswith("1|")}
def inv(x): next(iter(x["T"].values()))[-1].update(lo=.0, hi=.0)
ok("이상하면 거른다: 성적이 통째로 달라짐", broke(half)); ok("이상하면 거른다: 한국 주식이 빠짐", broke(drop)); ok("이상하면 거른다: 긴 기간이 더 낮음", broke(inv)); ok("이상하면 거른다: 표본이 크게 줄어듦", broke(lambda x: x.update(n=x["n"] // 2)))
ok("이상하면 거른다: 기준 달이 뒤로 감", broke(lambda x: x.update(asof=202601))); ok("이상하면 거른다: 종목 종류가 바뀜", broke(lambda x: x["now"]["CCC"].__setitem__(0, 2))); ok("이상하면 거른다: 관심종목 대부분이 빠짐", broke(lambda x: x.update(now={})))

# ── 실제 실행: 이상한 표면 3으로 끝나고 새 파일을 만들지 않는다 · 이전 파일은 그대로 ──
with tempfile.TemporaryDirectory() as d:
    hr, old, new = (os.path.join(d, x) for x in ("hr.pkl", "old.json", "new.json")); pickle.dump(fake(), open(hr, "wb")); H.save(dict(J, made="2026-12-27"), old); o = open(old, "rb").read(); go = lambda: subprocess.run([sys.executable, "-W", "ignore", os.path.join(ROOT, "tools/hold-table.py"), "--hr", hr, "--old", old, "--out", new], capture_output=True, text=True)
    a = go(); ok("정상: 새 표를 만든다", a.returncode == 0 and json.load(open(new, encoding="utf-8"))["v"] == 2 and open(old, "rb").read() == o, a.stdout[-300:] + a.stderr[-300:]); os.remove(new); pickle.dump(fake(months=30), open(hr, "wb")); a = go(); ok("표본이 반으로 줄면: 3으로 끝나고 파일 없음 · 이전 표 그대로", a.returncode == 3 and not os.path.exists(new) and open(old, "rb").read() == o, a.stdout[-300:] + a.stderr[-300:])

# ── 저장소의 표 · 워크플로 ──
T = json.load(open(os.path.join(ROOT, "backtest/hold-table.json"), encoding="utf-8")); ok("지금 저장된 표도 같은 형식", T["v"] == 2 and T["cls"] == list(H.CLS) and re.match(r"20\d\d-\d\d-\d\d$", T["made"]) and all(0 <= int(k.split("|")[0]) < 6 for z in "TW" for k in T[z]))
Y = open(os.path.join(ROOT, ".github/workflows/hold-table.yml"), encoding="utf-8").read(); ok("워크플로는 표 하나만 올리고 배포를 부르지 않는다", re.findall(r"git add (.*)", Y) == ["backtest/hold-table.json"] and "deploy-pages" not in Y and "timeout-minutes" in Y and "signals.json" not in "\n".join(x for x in Y.splitlines() if not x.lstrip().startswith("#")))
print(f"{n}개 중 실패 {bad}"); sys.exit(1 if bad else 0)
