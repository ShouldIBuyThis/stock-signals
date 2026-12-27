#!/usr/bin/env python3
"""스윙 모의투자 로봇 연구 — 독립 재계산(읽기 전용).
rb-sim.py의 체결 함수를 쓰지 않고, 기준 문서의 규칙을 매매 한 건씩 날짜 순서로 따라가며 다시 계산해 대조한다.
계좌도 날짜를 하루씩 넘기며 따로 다시 굴려 본다(3·5·7일 보유 × 전부/골라서 × 한국/미국).
사용: python tools/rb-check.py --data /tmp/lab-data [--n 4000] [--acc]
"""
import argparse
import importlib.util
import math
import os
import pickle
import random
import sys

_sp = importlib.util.spec_from_file_location("rbs", os.path.join(os.path.dirname(os.path.abspath(__file__)), "rb-sim.py")); B = importlib.util.module_from_spec(_sp); sys.modules["rbs"] = B; _sp.loader.exec_module(B)


def tick(p, day, kq):
    if day >= 20230125: tb = [(2e3, 1), (5e3, 5), (2e4, 10), (5e4, 50), (2e5, 100), (5e5, 500)]
    else: tb = [(1e3, 1), (5e3, 5), (1e4, 10), (5e4, 50), (1e5, 100), (5e5, 100 if kq else 500)]
    for a, b in tb:
        if p < a: return b
    return 100 if kq and day < 20230125 else 1000


def tax(day):
    for a, v in ((20260101, .20), (20250101, .15), (20240101, .18), (20230101, .20), (20210101, .23), (20190603, .25)):
        if day >= a: return v / 100
    return .003


def one(e, d, robot):
    """e = 매매 정보, d = 날짜별 dict 목록(0 = 신호일). 돌려주는 것: 비용 뒤 수익률, 최대 상승, 최대 하락."""
    kr, etf = e["m"] == "KR", e["kind"] != "주식"; last = max(k for k in range(14) if d[k]["C"] == d[k]["C"])
    if last < 7: return None
    def wall(k): w = .295 if d[k]["day"] >= 20150615 else .145; return (w * (2 if e["kind"] == "레버리지" else 1)) if kr else 99
    def trade(k): return d[k]["V"] > 0 and d[k]["O"] > 0
    def up_lock(k): return d[k]["O"] >= d[k - 1]["C"] * (1 + wall(k))
    def dn_lock(k, x): return d[k][x] <= d[k - 1]["C"] * (1 - wall(k))
    if not trade(1) or up_lock(1): return None
    P = d[1]["O"]; real = P * e["mult"]; small = not etf and e["size"] not in ("대형", "중형")
    if kr: slip = max((5 if etf else tick(real, d[1]["day"], e["t"].endswith(".KQ"))) / real, .0005) + (.001 if small else 0); com = .000186
    else: slip = .0004 if e["kind"] == "레버리지" else .0002 if etf else {"대형": .0003, "중형": .0005, "소형": .0015}.get(e["size"], .001); com = .001
    fee = lambda k: com + slip + ((0 if etf else tax(d[k]["day"])) if kr else .0000206); s5 = e["sd60"] * math.sqrt(5)
    def shape_bad(k): x = d[k]; return x["red"] > 0 or (x["shape"] == 3 and x["vol_ratio"] >= 1.5 and x["C"] < d[k - 1]["C"])
    def hot(k): x = d[k]; return x["rsi"] >= 70 or x["bb_pos"] > 100 or x["org"] > 0
    hold = int(robot[1]) if robot[0] == "H" else 7; out = {"G": lambda k: d[k]["grade"] <= 3, "D": shape_bad, "M1": shape_bad}.get(robot); goal = P * (1 + (.05 if robot in ("P5", "M1", "M2") else s5)) if robot in ("P5", "M1", "M2", "Pv") else None
    stop = P * (1 - (.05 if robot in ("S5", "M2") else 1.5 * s5)) if robot in ("S5", "Sv", "M2") else None; split = robot in ("B2", "M1", "Bc")
    shares = (.5 if split else 1.) / (P * (1 + com + slip)); spent = .5 if split else 1.; got = 0.; second = half = False; sell_next = half_next = False; hi = lo = P
    for k in range(1, last + 1):
        x = d[k]
        if k > 1:
            if x["O"] > 0: hi, lo = max(hi, x["O"]), min(lo, x["O"])
            if sell_next and trade(k) and not dn_lock(k, "O"): return got + shares * x["O"] * (1 - fee(k)) - spent, hi / P - 1, lo / P - 1
            if half_next and not half and trade(k) and not dn_lock(k, "O"): got += shares / 2 * x["O"] * (1 - fee(k)); shares /= 2; half = True; half_next = False
            if robot == "Bc" and k == 2 and not sell_next and trade(2) and not up_lock(2) and d[1]["C"] > P: shares += .5 / (x["O"] * (1 + com + slip)); spent += .5
        if x["V"] > 0 and not sell_next:
            hit = False
            if stop is not None and x["L"] <= stop:
                hit = True
                if k == 1 or (trade(k) and not dn_lock(k, "O")): f = min(x["O"], stop); return got + shares * f * (1 - fee(k) - slip) - spent, hi / P - 1, min(lo, f) / P - 1
                sell_next = True
            bought = False
            if not hit and robot in ("B2", "M1") and k <= 3 and not second and not half and x["L"] < P * .97 * .999: f = min(x["O"], P * .97); shares += .5 / (f * (1 + com + slip)); spent += .5; second = bought = True
            if not hit and goal is not None and not bought and not half and x["H"] > goal * 1.001: f = goal if k == 1 else max(x["O"], goal); got += shares / 2 * f * (1 - fee(k)); shares /= 2; half = True
        hi, lo = max(hi, x["H"]), min(lo, x["L"])
        if k == hold and not sell_next:
            if trade(k) and not dn_lock(k, "C"): return got + shares * x["C"] * (1 - fee(k)) - spent, hi / P - 1, lo / P - 1
            sell_next = True
        elif k < hold:
            if out and out(k): sell_next = True
            if robot == "O" and hot(k) and not half: half_next = True
        if k == last: return got + shares * x["C"] * (1 - fee(k)) - spent, hi / P - 1, lo / P - 1


def purse(T, rows, days, kr, n, cal):
    """n일 고정 보유 계좌를 하루씩 — 상자(현금), 내일 쓸 돈, 들고 있는 종목 목록만으로. 돌려주는 것: 끝 자산 배수, 거래 수."""
    box = start = 1e7 if kr else 1e4; later = 0.; total = start; hold, sold = [], 0; queue = {}
    for i in sorted(rows, key=lambda i: (-days[i]["cross"], -days[i]["score"], days[i]["hash"])): queue.setdefault(days[i]["d"][1]["day"], []).append(i)
    for D in cal:
        box += later; later = 0.; seats = 5 - len(hold)
        for i in queue.get(D, []):
            q = days[i]
            if any(h["t"] == q["t"] for h in hold) or seats <= 0: continue
            cost = q["d"][1]["O"] * (1 + q["fee_buy"]); lot = q["mult"]; m = math.floor(min(total / 5, box) / (cost * lot) + 1e-9) * lot
            if m <= 0: continue
            box -= m * cost; seats -= 1; hold.append({"t": q["t"], "q": q, "m": m, "k": 1, "p": 0., "wait": False})
        keep = []
        for h in hold:
            q, gone = h["q"], False; d = q["d"]
            while h["k"] < 14 and d[h["k"]]["C"] == d[h["k"]]["C"] and d[h["k"]]["day"] <= D and not gone:
                k = h["k"]; x, y = d[k], d[k - 1]; w = q["wall"](x["day"]); can = x["V"] > 0 and x["O"] > 0; price = None
                if h["wait"] and can and x["O"] > y["C"] * (1 - w): price = x["O"]
                elif k == n and not h["wait"]:
                    if can and x["C"] > y["C"] * (1 - w): price = x["C"]
                    else: h["wait"] = True
                if price is None and k == q["last"]: price = x["C"]
                if price is not None: later += h["m"] * price * (1 - q["fee_sell"](x["day"])); gone = True; sold += 1
                h["p"] = x["C"]; h["k"] += 1
            if not gone: keep.append(h)
        hold = keep; total = box + later + sum(h["m"] * h["p"] for h in hold)
    return total / start, sold


def accounts(T, s, F):
    """rb-sim의 계좌와 끝 자산·거래 수 대조"""
    import hashlib
    E = T["E"].to_dict("records"); cols = T["cols"]; idx = B.ixf(T["index"]); bad = 0
    for m in ("KR", "US"):
        kr = m == "KR"; cal = [int(x.replace("-", "")) for x in sorted(idx[m]) if "2016" <= x[:4] <= "2026"]; days = {}
        for i, e in enumerate(E):
            if e["m"] != m or not "2016" <= e["d"][:4] <= "2026": continue
            d = [dict(zip(cols, x)) for x in T["A"][i].tolist()]
            if one(e, d, "H7") is None: continue
            etf = e["kind"] != "주식"; z = d[0]; mult = e["mult"]; real = d[1]["O"] * mult; small = not etf and e["size"] not in ("대형", "중형")
            if kr: slip = max((5 if etf else tick(real, d[1]["day"], e["t"].endswith(".KQ"))) / real, .0005) + (.001 if small else 0); com = .000186
            else: slip = .0004 if e["kind"] == "레버리지" else .0002 if etf else {"대형": .0003, "중형": .0005, "소형": .0015}.get(e["size"], .001); com = .001
            days[i] = {"t": e["t"], "d": d, "mult": mult, "fee_buy": com + slip, "last": max(k for k in range(14) if d[k]["C"] == d[k]["C"]), "hash": hashlib.sha1((e["t"] + e["d"]).encode()).hexdigest()[:12],
                       "fee_sell": (lambda D, c=com + slip, f=etf: c + ((0 if f else tax(D)) if kr else .0000206)), "wall": (lambda D, l=2 if e["kind"] == "레버리지" else 1: (.295 if D >= 20150615 else .145) * l if kr else 99),
                       "cross": int(z["tier"] == 3) + int(z["up"] > 0) + int(z["cdl"] > 0) + int(bool(e["two"])), "score": z["rs"] if e["path"] == "반등" else z["ps"], "calm": z["red"] == 0 and z["org"] == 0, "own": e["nh"] >= 10 and e["hr"] == e["hr"] and e["hr"] >= .6}
        for en in ("E0", "E3"):
            rows = [i for i, q in days.items() if en == "E0" or (q["own"] and q["cross"] >= 2 and q["calm"])]
            for n in (3, 5, 7):
                a, c = purse(T, rows, days, kr, n, cal); b = B.account(s, F[f"H{n}"], s.ent[en] & s.mk[m], idx[m], 2016, 2026); ok = abs(a / b["end"] - 1) < 1e-6 and c == b["n"]; bad += not ok
                if not ok: print("   계좌 다름", m, en, n, round(a, 6), round(b["end"], 6), c, b["n"])
    print(f"독립 재계산: 계좌 12개 · 다른 계좌 {bad} → {'통과' if not bad else '실패'}"); return bad


def main():
    ap = argparse.ArgumentParser(); ap.add_argument("--data", required=True); ap.add_argument("--n", type=int, default=4000); ap.add_argument("--acc", action="store_true"); a = ap.parse_args(); T = pickle.load(open(os.path.join(a.data, "trades.pkl"), "rb")); s = B.Data(T); E = T["E"].to_dict("records"); cols = T["cols"]
    rb = B.BASE + B.ROBOT; F = {r: B.simulate(s, B.spec(s, r)) for r in rb}; R = {r: B.ret(s, F[r]) for r in rb}; pick = random.Random(7).sample(range(s.n), min(a.n, s.n)); bad, n = {}, 0
    for i in pick:
        d = [dict(zip(cols, x)) for x in T["A"][i].tolist()]
        for r in rb:
            w = one(E[i], d, r); n += 1; g = R[r][i]
            if w is None: ok = g != g
            else: ok = g == g and abs(w[0] - g) < 1e-9 and abs(w[1] - F[r]["mfe"][i]) < 1e-9 and abs(w[2] - F[r]["mae"][i]) < 1e-9
            if not ok: bad.setdefault(r, []).append((E[i]["t"], E[i]["d"], w, float(g)))
    print(f"독립 재계산: 매매 {len(pick)}건 × 로봇 {len(rb)}개 = {n}칸 · 다른 칸 {sum(len(v) for v in bad.values())} → {'통과' if not bad else '실패'}")
    for r, v in bad.items(): print("  ", r, len(v), v[:2])
    nb = accounts(T, s, F) if a.acc else 0
    sys.exit(0 if not bad and not nb else 1)


if __name__ == "__main__": main()
