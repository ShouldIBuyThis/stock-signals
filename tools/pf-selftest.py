#!/usr/bin/env python3
"""종목 교체·복합 로봇 연구 — 도구 시험(§15). 실제 수익률을 열기 전에 통과해야 한다.

사용: python tools/pf-selftest.py                      손계산 · 장부 · 심어 둔 효과(가짜 자료)
      python tools/pf-selftest.py --data /tmp/lab-data 아무렇게나 갈아타는 로봇 200개가 합격선을 넘는 비율(값은 비율만 찍는다)
미래 자료 시험은 pf-build.py --selftest 가 한다.
"""
import argparse
import importlib.util
import json
import os
import sys

import numpy as np
import pandas as pd

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
def mod(n, f): sp = importlib.util.spec_from_file_location(n, os.path.join(ROOT, "tools", f)); m = importlib.util.module_from_spec(sp); sys.modules[n] = m; sp.loader.exec_module(m); return m
P = mod("pfs", "pf-sim.py"); L, R = P.L, P.R
COL = ["day", "O", "H", "L", "C", "V", "grade", "rev", "pull", "rs", "ps", "tier", "up", "cdl", "red", "org", "blk", "er", "gp", "shape", "rsi", "bb_pos", "vol_ratio", "ma20", "ma60"]; IX = {k: i for i, k in enumerate(COL)}
FAIL = []
def ok(n, c, more=""): print(("  ✅ " if c else "  ❌ ") + n + (" · " + str(more) if more != "" else "")); FAIL.extend([] if c else [n])


def fake(paths, days, ix=None, m="US", sec=None, seen=True):
    """paths = [(종목, 신호일 번호, 시고저종 목록(신호일부터), {칸: 값})]"""
    A, E = [], []
    for t, i, bars, kw in paths:
        x = np.full((L.K, len(COL)), np.nan)
        for k, b in enumerate(bars[:L.K]):
            if i + k >= len(days): break
            x[k, :6] = (days[i + k], *b, 1e6); x[k, 6:] = 0; x[k, IX["rsi"]] = 50; x[k, IX["bb_pos"]] = 50; x[k, IX["vol_ratio"]] = 1; x[k, IX["ma20"]] = x[k, IX["ma60"]] = b[3]
        x[0, IX["grade"]] = x[0, IX["rev"]] = 5; x[0, IX["tier"]] = 1
        for q, v in kw.items():
            if q in IX: (x.__setitem__((slice(0, len(v)), IX[q]), v) if isinstance(v, list) else x.__setitem__((0, IX[q]), v))
        A.append(x); E.append({"t": t, "nm": t, "m": m, "seen": seen, "watch": False, "kind": kw.get("kind", "주식"), "cand": True, "earn": True, "sector": kw.get("sector", sec), "lev": 1, "d": str(days[i]), "path": "반등", "two": False, "cap": 5e10, "size": "대형", "vol": "저변동", "sd60": .02, "vmed": .02, "nh": kw.get("nh", 20), "hr": kw.get("hr", .7), "mult": 1., "dh20": 0., "eps4": 1., "eps8": 1., **{f"ma{h}": 0. for h in (7, 10, 15, 20)}})
    ix = ix if ix is not None else {str(d)[:4] + "-" + str(d)[4:6] + "-" + str(d)[6:]: (100., 100.) for d in days}; E = pd.DataFrame(E); E["d"] = [d[:4] + "-" + d[4:6] + "-" + d[6:] for d in E["d"]]
    T = {"E": E, "A": np.array(A), "cols": COL, "index": {"QQQ": ix, "069500.KS": ix}, "fresh": False, "sector": {"US": {}, "KR": {}}, "qt": {}}
    return L.Data(T, {"liq": {"2010-01-01": 1}, "econ": {"2010-01-01": [.6, 30]}})


def flat(p, n=22): return [(p, p, p, p)] * n
DAYS = [int(x.strftime("%Y%m%d")) for x in pd.bdate_range("2016-01-04", "2021-12-31")]


def hand():
    cb, cs = .001 + .0003, .001 + .0003 + .0000206; near = lambda a, b, e=1e-9: abs(a - b) < e
    up = [(100, 100, 100, 100), (100, 102, 99, 101), (101, 104, 100, 103), (103, 106, 102, 105), (105, 108, 104, 107)] + flat(107, 17); s = fake([("A", 10, up, {})], DAYS)
    ok("3·5·7% 단계 익절", near(L.trade(s, 7, "단계")[0], (103 + 105 + 107) / 3 * (1 - cs) / (100 * (1 + cb)) - 1), f"{L.trade(s, 7, '단계')[0]:.5f}")
    ok("고정 7일 = 7일째 종가", near(L.trade(s, 7)[0], 107 * (1 - cs) / (100 * (1 + cb)) - 1))
    g = [(100, 100, 100, 100), (100, 101, 99, 100), (110, 112, 109, 111)] + flat(111, 19); s = fake([("A", 10, g, {})], DAYS); ok("갭 상승이면 시가에 세 번 다 체결", near(L.trade(s, 7, "단계")[0], 110 * (1 - cs) / (100 * (1 + cb)) - 1))
    dn = [(100, 100, 100, 100), (100, 101, 91, 92)] + flat(92, 20); s = fake([("A", 10, dn, {})], DAYS); ok("−8% 손절(슬리피지 한 번 더)", near(L.trade(s, 7, None, sl=.08)[0], 92 * (1 - cs - .0003) / (100 * (1 + cb)) - 1))
    b = [0] * 22; b[3] = 101; v = [(100,) * 4] * 4 + [(108,) * 4] + [(104,) * 4] * 17; s = fake([("A", 10, v, {"bb_pos": b})], DAYS); ok("볼밴 상단 마감 → 다음 시가 절반", near(L.trade(s, 7, "볼밴")[0], (108 + 104) / 2 * (1 - cs) / (100 * (1 + cb)) - 1))
    # 교체: 다섯 자리가 찬 뒤 더 강한 새 신호
    q = lambda k, p, **kw: (k, 10, [(100,) * 4] * 2 + [(p,) * 4] * 20, kw); five = [q("P1", 103), q("P2", 98, tier=2), q("P3", 104, tier=2), q("P4", 105, tier=2), q("P5", 106, tier=2)]; new = ("N", 12, [(50,) * 4] * 2 + [(55,) * 4] * 20, {"tier": 3, "up": 1, "gp": 1, "sector": "Z"}); s = fake(five + [new], DAYS); sel = np.ones(s.n, bool)
    a0, a1 = L.account(s, sel, "US", "①"), L.account(s, sel, "US", "①", swap="수익만"); ok("유지형은 자리가 없으면 놓친다", a0["miss"]["자리"] == 1 and not a0["swaps"]); z = a1["swaps"][0]; T = {t["r"]["t"]: t for t in a1["trades"]}
    ok("가장 약한 수익 종목(P1)을 다음 날 시가에 팔고 같은 날 새 종목", s.t[z["old"]] == "P1" and T["P1"]["out"][0][0] == DAYS[13] and T["P1"]["out"][0][1] == 103 and T["N"]["r"]["d"][1] == DAYS[13], z["d"])
    ok("교체 매수에 슬리피지 0.10%p 추가", near(T["N"]["cost"], T["N"]["q0"] * 50 * (1 + cb + .001), 1e-6)); G = L.swap_gain(s, a1)[0]; ok("교체 이득 = 새 종목 − 계속 보유(같은 날까지)", near(G[1], 55 * (1 - cs) / (50 * (1 + cb + .001)) - 1 - 0.), f"{G[1]:.4f}")
    a2 = L.account(s, sel, "US", "①", swap="절반"); T2 = {t["r"]["t"]: t for t in a2["trades"]}; ok("절반 교체: P1은 두 번에 나눠 팔고 새 종목은 절반 크기", len(T2["P1"]["out"]) == 2 and abs(T2["N"]["cost"] / T["N"]["cost"] - .5) < .02, [x[3] for x in T2["P1"]["out"]])
    s3 = fake([q("P1", 97)] + five[1:] + [new], DAYS); a3, a4 = (L.account(s3, np.ones(6, bool), "US", "①", swap=w) for w in ("수익만", "손실 포함")); ok("손실 중이면 '수익만'은 P1을 두고 다른 수익 종목, '손실 포함'은 P1 교체", s3.t[a3["swaps"][0]["old"]] == "P3" and s3.t[a4["swaps"][0]["old"]] == "P1", (s3.t[a3["swaps"][0]["old"]], s3.t[a4["swaps"][0]["old"]]))
    lg = L.account(s, sel, "US", "①", swap="수익만", lag=1); T5 = {t["r"]["t"]: t for t in lg["trades"]}; ok("하루 늦게 사기", T5["N"]["r"]["d"][1] == DAYS[14], T5["N"]["r"]["d"][1])
    bad = [list(x) for x in five]; s4 = fake([tuple(x) for x in bad] + [new], DAYS); s4.V[0, 3] = 0; s4.so[0, 3] = False; a5 = L.account(s4, np.ones(6, bool), "US", "①", swap="수익만"); T6 = {t["r"]["t"]: t for t in a5["trades"]}; ok("기존 종목을 못 팔면 교체 취소·원래 계획대로 보유", "N" not in T6 and T6["P1"]["out"][-1][3] == "기간 끝" and a5["swaps"][0].get("void"), T6["P1"]["out"])
    six = [q(f"Q{i}", 100, sector="Tech") for i in range(4)]; s5 = fake(six, DAYS); ok("같은 업종 최대 2종목", L.account(s5, np.ones(4, bool), "US", "①")["miss"]["업종 한도"] == 2)
    dp = [(100,) * 4, (100, 101, 96, 98)] + flat(98, 20); s6 = fake([("A", 10, dp, {})], DAYS); t = L.account(s6, np.ones(1, bool), "US", "①", dip=.03)["trades"][0]; ok("눌림 추가 매수 −3%", near(t["cost"], t["q0"] / 2 * 100 * (1 + cb) + t["q0"] / 2 * 97 * (1 + cb), 60) and t["q0"] > 15, t["q0"])


def rand(n=1500, seed=1, plant=0.):
    """무작위 가격 + (선택) 심어 둔 효과: 단계가 높은 종목일수록 뒤가 좋고, 그 단계가 화면에 계속 켜져 있다."""
    g = np.random.default_rng(seed); P_ = []
    for i in range(n):
        t0 = int(g.integers(5, len(DAYS) - 40)); st = int(g.integers(1, 4)); k = 30; mu = plant * (st - 1) / 7; r = g.normal(mu, .02, k); c = 50 * np.exp(np.cumsum(r)); o = np.r_[50, c[:-1]] * np.exp(g.normal(0, .004, k)); h, l = np.maximum(o, c) * np.exp(abs(g.normal(0, .006, k))), np.minimum(o, c) * np.exp(-abs(g.normal(0, .006, k)))
        P_.append((f"T{i % 300}", t0, list(zip(o, h, l, c)), {"tier": [st] * 22 if plant else st, "grade": [5] * 22 if plant else 5, "up": int(g.random() < .5), "sector": f"S{i % 9}", "nh": 20, "hr": .7}))
    P_.sort(key=lambda x: x[1]); d = DAYS; c = 100 * np.exp(np.cumsum(g.normal(0, .01, len(d)))); f = lambda x: str(x)[:4] + "-" + str(x)[4:6] + "-" + str(x)[6:]
    return fake(P_, d, {f(x): (float(c[i - 1] if i else c[0]), float(c[i])) for i, x in enumerate(d)})


def ledger():
    s = rand(1500); sel = np.ones(s.n, bool); worst = 0.; low = 1e9; cap = 0.
    for kw in ({}, {"tp": True}, {"swap": "절반"}, {"swap": "수익만", "tp": True}, {"swap": "손실 포함"}, {"swap": "개선폭", "dip": .03}, {"sl": .05, "how": "10%"}, {"control": True}, {"how": "종합×변동성"}, {"swap": "손실 포함", "lag": 1}):
        a = L.account(s, sel, "US", "①", **kw); e = a["eq"][-1]; v = a["base"] + sum(t["got"] - t["cost"] for t in a["trades"]) + sum(t["got"] - t["cost"] + t["q"] * t["mark"] for t in a["open"]); worst = max(worst, abs(e - v) / a["base"]); low = min(low, float((1 - a["inv"]).min())); cap = max(cap, float(a["inv"].max()))
    ok("자산 변화 = 거래 손익 합(10가지 설정)", worst < 1e-9, f"가장 큰 차이 {worst:.1e}"); ok("현금이 음수가 되지 않는다", low >= -1e-9, f"가장 적은 현금 비율 {low:.4f}")


def plant():
    x, y = rand(2500, 3, 1e-12), rand(2500, 3, .06); g = []
    for s in (x, y): a = L.account(s, np.ones(s.n, bool), "US", "①", swap="손실 포함"); z = L.swap_gain(s, a); g.append((len(z), z[:, 1].mean(), R.clus(z[:, 1], z[:, 0])[2]))
    ok("심어 둔 교체 이득을 찾는다", g[1][1] > .02 and g[1][2] < .01, f"없을 때 {g[0][1] * 100:+.2f}%p p{g[0][2]:.2f} · 심었을 때 {g[1][1] * 100:+.2f}%p p{g[1][2]:.4f}")


def noise(d):
    """실제 자료에서 아무렇게나 갈아타는 로봇 200개 — 교체 합격선(①→②③④)을 넘는 비율이 1% 이하인가. 성적은 찍지 않는다."""
    s = P.load(d); base, n, hit, one = {}, 0, 0, 0
    for r in range(200):
        g = np.random.default_rng(r); mk = ("KR", "US")[r % 2]; e = P.ENT[r % 3]; h = P.HOLD[r % 4]; sel = P.entry(s, e, h); o, b = {"칸": {}}, {"칸": {}}
        for k in s.part:
            if (mk, e, h, k) not in base: a = L.account(s, sel, mk, k, hold=h); base[(mk, e, h, k)] = L.monthly(a["d"], np.log1p(a["r"]))
            a = L.account(s, sel, mk, k, hold=h, swap="무작위", rng=g); m, v = L.monthly(a["d"], np.log1p(a["r"])); o["칸"][k] = {"월": v, "달": m, "교체": len(a["swaps"])}; b["칸"][k] = {"월": base[(mk, e, h, k)][1], "달": m}
        c = P.cells(o, "월", b); n += 1; j = P.judge({**c, "①": (o["칸"]["①"]["교체"], *c["①"][1:])}, 30); hit += j == "통과"; one += j not in ("표본 부족", "①에서 탈락")
    ok("아무렇게나 교체한 로봇의 거짓 통과 1% 이하", hit / n <= .01, f"{hit}/{n} · ①만 넘은 것 {one}")


if __name__ == "__main__":
    ap = argparse.ArgumentParser(); ap.add_argument("--data"); a = ap.parse_args(); hand(); ledger(); plant()
    if a.data: noise(a.data)
    print("시험 결과:", "모두 통과" if not FAIL else f"실패 {FAIL}"); sys.exit(1 if FAIL else 0)
