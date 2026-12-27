#!/usr/bin/env python3
"""종목 교체·복합 로봇 연구 — 독립 재계산(읽기 전용). 본 도구(pf-lib·pf-sim)의 함수를 쓰지 않고 매매표에서 처음부터 다시 센다.

확인하는 것: ① 근거 여섯 개와 교차 개수 ② 7·20일 보유와 단계 익절 수익 ③ 계좌(유지·교체 네 가지·단계 익절)의 마지막 자산·거래 수·교체 수
사용: python tools/pf-check.py --data /tmp/lab-data     (ev.pkl · env.json · res.pkl)
"""
import argparse
import hashlib
import importlib.util
import json
import math
import os
import pickle
from collections import defaultdict

import numpy as np

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
KOSDAQ_OLD = [(1000, 1), (5000, 5), (10000, 10), (50000, 50)]


def tick(p, day, kq):
    if day >= 20230125: T = [(2000, 1), (5000, 5), (20000, 10), (50000, 50), (200000, 100), (500000, 500), (9e18, 1000)]
    elif kq: T = KOSDAQ_OLD + [(9e18, 100)]
    else: T = [(1000, 1), (5000, 5), (10000, 10), (50000, 50), (100000, 100), (500000, 500), (9e18, 1000)]
    return next(v for q, v in T if p < q)


def last_le(ds, vs, d, strict):
    v = None
    lo, hi = 0, len(ds)
    while lo < hi:
        m = (lo + hi) // 2
        if ds[m] < d or (ds[m] == d and not strict): lo = m + 1
        else: hi = m
    return vs[lo - 1] if lo else v


class Ev:
    __slots__ = ("t", "m", "z", "d", "b", "st", "x", "cb", "slip", "sell", "u", "last", "buy", "so", "sc", "safe", "hr", "nh", "sc0", "h", "ev", "rows", "part", "elite")


def build(T, env, merged):
    E, A, C = T["E"], T["A"], {k: i for i, k in enumerate(T["cols"])}; q = lambda d: int(d.replace("-", "")); L = sorted((q(k), v) for k, v in env["liq"].items()); X = sorted((q(k), 1 if v[0] > .5 else -1) for k, v in env["econ"].items()); LD, LV, XD, XV = [a for a, _ in L], [b for _, b in L], [a for a, _ in X], [b for _, b in X]; memo = {}
    def six(m, d):
        if (m, d) not in memo: a, b = last_le(LD, LV, d, m == "KR"), last_le(XD, XV, d, m == "KR"); memo[(m, d)] = a is not None and b is not None and a + b >= 1
        return memo[(m, d)]
    out = []; HZ = [3, 5, 7, 10, 15, 20]
    for r, a in zip(E.itertuples(index=False), A):
        e = Ev(); e.t, e.m, e.z = r.t, r.m, r.sector if isinstance(r.sector, str) else None; e.rows = a; n = int(np.isfinite(a[:, C["C"]]).nonzero()[0].max()); e.last = n; e.d = [int(x) if x == x else 0 for x in a[:, 0]]; stock = r.kind == "주식"; kr = r.m == "KR"
        e.b = a[:, 1:6].tolist(); e.u = float(r.mult); p0 = e.b[1][0] * e.u if n >= 1 and e.b[1][0] == e.b[1][0] and e.b[1][0] > 0 else 1000; small = stock and r.size not in ("대형", "중형")
        if kr: e.slip = max((5 if not stock else tick(p0, e.d[1] if n else 0, r.t.endswith(".KQ"))) / p0, .0005) + (.001 if small else 0); com = .000186
        else: e.slip = .0004 if r.kind == "레버리지" else .0002 if not stock else {"대형": .0003, "중형": .0005, "소형": .0015}.get(r.size, .001); com = .001
        e.cb = com + e.slip
        def tax(d):
            if not kr: return .0000206
            if not stock: return 0.
            for y, v in ((20260101, .002), (20250101, .0015), (20240101, .0018), (20230101, .002), (20210101, .0023), (20190603, .0025)):
                if d >= y: return v
            return .003
        e.sell = [e.cb + tax(d) for d in e.d]; e.so, e.sc = [False] * 22, [False] * 22; e.buy = False
        for k in range(1, n + 1):
            o, h, l, c, v = e.b[k]; pc = e.b[k - 1][3]; lim = 99 if not kr else (.295 if e.d[k] >= 20150615 else .145) * (2 if r.kind == "레버리지" else 1); tr = v > 0 and o > 0; e.so[k] = tr and not o <= pc * (1 - lim); e.sc[k] = tr and not c <= pc * (1 - lim)
            if k == 1: e.buy = tr and not o >= pc * (1 + lim)
        e.nh, e.hr = r.nh, r.hr if r.hr == r.hr else 0.; hit = e.nh >= 15 and e.hr >= .6; e.st, e.x = [], []; sec = T["sector"].get(r.m, {}).get(e.z, {}) if e.z else {}; held = (0, 0, 99)
        for k in range(22):
            g = a[k] if k <= n else None
            if g is None: held = (held[0], held[1], held[2] + 1)
            else:
                bb = g[C["bb_pos"]]; ti = g[C["tier"]]; low = bb == bb and bb <= 10; gp = g[C["gp"]] > 0
                gold = (gp or low) if kr else gp and ((T["qt"].get(e.d[k]) or [0, 0])[1] > 0 or ti == 3)
                if g[C["grade"]] == 5: held = (3 if gold else 2 if ti == 3 else 1 if ti == 2 else 0, ti, 0)
                else: held = (held[0], held[1], held[2] + 1)
            if held[2] > 3: held = (0, 0, held[2])
            e.st.append(int(held[0]))
            if g is None: f = [held[1] >= 2, False, False, hit, False, False]
            else:
                o, h, l, c, v = e.b[k]; f = [held[1] >= 2, g[C["up"]] > 0 or g[C["cdl"]] > 0 or low, g[C["vol_ratio"]] >= 1.2 and h > l and (c - l) / (h - l) >= .6, hit, bool(sec.get(e.d[k], False)), six(r.m, e.d[k])]
            if k == 0: e.ev = f; e.elite = f[0] and f[1] and f[3]
            e.x.append(sum(any(f[i] for i in grp) for grp in merged))
        er = int(a[0, C["er"]]); clean = not a[0, C["red"]] > 0 and not a[0, C["org"]] > 0; e.safe = {h: clean and not (er >> i) & 1 for i, h in enumerate(HZ)}
        e.sc0 = a[0, C["rs"]] if r.path == "반등" else a[0, C["ps"]]; e.h = int(hashlib.sha1((e.t + str(e.d[0])).encode()).hexdigest()[:12], 16) / 16 ** 12; y = e.d[0] // 10000; e.part = ("①" if r.seen else "②") if y <= 2021 else ("③" if r.seen else "④"); out.append(e)
    return out


def single(e, hold, steps):
    if not e.buy or e.last < hold: return math.nan
    p = e.b[1][0]; left = 1.; got = 0.; tg = [1.03, 1.05, 1.07] if steps else []; late = False
    for k in range(1, 22):
        if k > e.last: break
        o, h, l, c, v = e.b[k]
        if late and e.so[k]: got += left * o * (1 - e.sell[k]); left = 0; break
        if not late and v > 0:
            while tg and h > p * tg[0] * 1.001:
                y = p * tg.pop(0); q = left if not tg else 1 / 3; got += q * (max(o, y) if k > 1 else y) * (1 - e.sell[k]); left -= q
            if left < 1e-9: break
        if k >= hold and not late:
            if e.sc[k]: got += left * c * (1 - e.sell[k]); left = 0; break
            late = True
        if k == e.last: got += left * c * (1 - e.sell[k]); left = 0
    return got / (p * (1 + e.cb)) - 1


def book(evs, ix, mk, part, hold, steps, swap):
    y0, y1 = (2016, 2021) if part in "①②" else (2022, 2026); cal = [int(d.replace("-", "")) for d in sorted(ix)]; cal = [d for d in cal if y0 <= d // 10000 <= y1]; by = defaultdict(list); cash = start = 1e7 if mk == "KR" else 1e4
    for e in evs: by[e.d[0]].append(e)
    for v in by.values(): v.sort(key=lambda e: (-e.st[0], -e.x[0], -e.hr if e.nh >= 15 else 0, -e.sc0, e.h))
    own, orders, done, sw, eqp = [], [], 0, 0, start            # own = dict(e,k,q,q0,tg,late,half,unit,mark,p)
    for di, d in enumerate(cal):
        later = 0.
        for w in own:
            e = w["e"]
            while w["k"] <= e.last and e.d[w["k"]] < d: w["k"] += 1
            w["today"] = w["k"] <= e.last and e.d[w["k"]] == d
            if w["today"] and w["late"] and e.so[w["k"]]: later += w["q"] * e.b[w["k"]][0] * (1 - e.sell[w["k"]]); w["q"] = 0
        for o in orders:
            e, old = o["e"], o["old"]; money = 0.; extra = 0.
            if old is not None:
                oe, k = old["e"], old["k"]
                if not (old["today"] and oe.so[k]): old["half"] = o["was"][0]; old["unit"] = o["was"][1]; old["lock"] = False; continue
                q = old["q"] if swap != "절반" else math.floor(old["q"] / 2 / oe.u + 1e-9) * oe.u; money = q * oe.b[k][0] * (1 - oe.sell[k]); old["q"] -= q; old["lock"] = False; extra = .001
            cash += money
            if not e.buy or e.d[1] != d: continue
            want = min(.2 * eqp * o["unit"], .25 * eqp, cash); c = e.b[1][0] * e.u * (1 + e.cb + extra); m = math.floor(want / c + 1e-9)
            if m <= 0: continue
            cash -= m * c; own.append({"e": e, "k": 1, "q": m * e.u, "q0": m * e.u, "tg": [1.03, 1.05, 1.07] if steps else [], "late": False, "half": False, "unit": o["unit"], "mark": 0, "p": e.b[1][0], "today": True, "lock": False}); sw += old is not None
        orders = []
        for w in own:
            if w["q"] <= 1e-9 or not w["today"]: continue
            e, k = w["e"], w["k"]; o, h, l, c, v = e.b[k]; r = 1 - e.sell[k]
            if v > 0 and not w["late"]:
                while w["tg"] and h > w["p"] * w["tg"][0] * 1.001:
                    y = w["p"] * w["tg"].pop(0); q = w["q"] if not w["tg"] else min(w["q"], math.floor(w["q0"] / 3 / e.u + 1e-9) * e.u); later += q * (max(o, y) if k > 1 else y) * r; w["q"] -= q
                    if w["q"] <= 1e-9: break
            if w["q"] > 1e-9 and k >= hold and not w["late"]:
                if e.sc[k]: later += w["q"] * c * r; w["q"] = 0
                else: w["late"] = True
            if w["q"] > 1e-9 and k == e.last: later += w["q"] * c * r; w["q"] = 0
            w["mark"] = c; w["k"] += 1 if w["q"] > 1e-9 else 0
        done += sum(w["q"] <= 1e-9 for w in own); own = [w for w in own if w["q"] > 1e-9]; cash += later; eqp = cash + sum(w["q"] * w["mark"] for w in own)
        if di + 1 >= len(cal) or d not in by: continue
        keep = [w for w in own if not w["late"]]; names = {w["e"].t for w in own}; room = 5 - sum(w["unit"] for w in keep); sec = defaultdict(int)
        for w in keep: sec[w["e"].z] += 1
        for e in by[d]:
            if e.t in names: continue
            if room >= 1 - 1e-9:
                if e.z and sec[e.z] >= 2: continue
                orders.append({"e": e, "old": None, "unit": 1.}); room -= 1; names.add(e.t); sec[e.z] += 1; continue
            if not swap: continue
            cand = []
            for w in keep:
                if w["lock"] or w["half"] or w["k"] > hold: continue
                if e.z and sec[e.z] - (1 if w["e"].z == e.z and swap != "절반" else 0) >= 2: continue
                j = w["k"] - 1; now = (w["e"].st[j], w["e"].x[j]); me = (e.st[0], e.x[0]); up = w["mark"] > w["p"]
                good = (me[0] > now[0] and me[1] >= now[1]) or me[1] >= now[1] + 2 if swap == "개선폭" else me > now and (up or swap == "손실 포함")
                if swap == "절반" and w["q"] / w["e"].u < 2: good = False
                if good: cand.append((now, len(cand), w))
            if not cand: continue
            w = min(cand, key=lambda c: (c[0], c[1]))[2]; was = (w["half"], w["unit"]); w["lock"] = True; u = w["unit"] / 2 if swap == "절반" else w["unit"]
            if swap == "절반": w["half"] = True; w["unit"] = u
            else: sec[w["e"].z] -= 1
            orders.append({"e": e, "old": w, "unit": u, "was": was}); names.add(e.t); sec[e.z] += 1
    return eqp / start - 1, done, sw


def main():
    ap = argparse.ArgumentParser(); ap.add_argument("--data", required=True); a = ap.parse_args(); ld = lambda f: pickle.load(open(os.path.join(a.data, f), "rb")); T, RES = ld("ev.pkl"), ld("res.pkl"); env = json.load(open(os.path.join(a.data, "env.json"))); evs = build(T, env, RES["groups"]); print("사건", len(evs), "· 합친 근거", RES["groups"])
    sp = importlib.util.spec_from_file_location("pfl", os.path.join(ROOT, "tools/pf-lib.py")); L = importlib.util.module_from_spec(sp); sp.loader.exec_module(L); s = L.Data(T, env); s.groups = RES["groups"]; s.count()       # 비교 대상(본 도구의 값)
    fin = np.isfinite(s.C); X = np.array([e.x for e in evs]); St = np.array([e.st for e in evs]); print("교차 개수 다른 칸", int(((X != s.x) & fin).sum()), "· 단계 다른 칸", int(((St != s.stage) & fin).sum()), "/", int(fin.sum()))
    for h, tp in ((7, None), (20, None), (7, "단계"), (15, "단계")): u = np.array([single(e, h, bool(tp)) for e in evs]); v = L.trade(s, h, tp); print(f"{h}일 {tp or '고정'} 다른 건 {int((np.abs(np.nan_to_num(u, nan=-9) - np.nan_to_num(v, nan=-9)) > 1e-9).sum())} / {len(u)}")
    bad = n = 0; IX = {"KR": T["index"]["069500.KS"], "US": T["index"]["QQQ"]}
    for o in RES["acc"]:
        if o["kind"] != "C" or o.get("lag") or o.get("control") or o["hold"] not in (7, 20): continue
        need = {"교차2": 2, "교차3": 3}.get(o["ent"])
        for part, z in o["칸"].items():
            q = [e for e in evs if e.m == o["mk"] and e.part == part and e.safe[o["hold"]] and (e.x[0] >= need if need else e.elite)]; r = book(q, IX[o["mk"]], o["mk"], part, o["hold"], o["tp"], o["swap"]); n += 1; same = abs(r[0] - z["누적"]) < 1e-6 and r[1] == z["거래"] and r[2] == z["교체"]; bad += not same
            if not same and bad <= 8: print("  다름", o["mk"], o["ent"], o["hold"], o["tp"], o["swap"], part, r, z["누적"], z["거래"], z["교체"])
    print(f"계좌 {n}개 중 다른 계좌 {bad}")


if __name__ == "__main__": main()
