#!/usr/bin/env python3
"""로봇 다섯 개의 매매 기록을 화면용으로 뽑는다(연구용 · 읽기 전용).

전진 기록 엔진(ar-forward.py)의 하루 처리(step)를 그대로 돌리고, 지나가는 주문·체결·청산만 옆에서 적는다.
체결값·수량·손익을 여기서 새로 만들지 않는다. 근거 숫자(이동평균, 5일 수익, 변동성 지수, 국면)는 신호 날 종가까지로 잰다.
  python3 tools/rt-log.py --selftest
  python3 tools/rt-log.py --rot <sig·env2·acct 폴더> --stk <ev·env 폴더>
"""
import argparse, base64, copy, gzip, importlib.util, json, os, pickle, sys

import numpy as np

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, ROOT)


def mod(n, f): sp = importlib.util.spec_from_file_location(n, os.path.join(ROOT, "tools", f)); m = importlib.util.module_from_spec(sp); sys.modules[n] = m; sp.loader.exec_module(m); return m


R4 = lambda x, n=4: None if x is None or not np.isfinite(x) else round(float(x), n)


def tap(FW):
    """엔진의 new·step을 감싸 계좌마다 하루 기록을 모은다. 계산은 엔진 것 그대로."""
    runs, new0, step0 = [], FW.new, FW.step

    def new(no): s = new0(no); runs.append({"no": no, "days": [], "s": s}); return s

    def step(s, day, base, px, orders, cost=None):
        r = next((x for x in reversed(runs) if x["s"] is s), None); a = {(h["k"], h["d"]): h["a"] for h in s["held"]}; b, x, m = step0(s, day, base, px, orders, cost)
        if r is not None:
            for h in s["held"]: a[(h["k"], h["d"])] = h["a"]
            for z in b: a[(z["k"], day)] = z["a"]
            r["days"].append({"d": day, "eq": s["eq"], "idle": s["V"] + s["back"], "od": [{k: o[k] for k in ("side", "k", "g") if k in o} for o in orders], "buy": [dict(z) for z in b], "sell": [{**z, "a": a[(z["k"], z["d"])]} for z in x], "miss": [list(z) for z in m], "held": [(h["k"], h["g"], h["d"], h["v"], h["m"], h["n"]) for h in s["held"]] if day >= 20261101 else None})
        return b, x, m
    FW.new, FW.step = new, step; return runs


def selftest():
    FW = mod("arf", "ar-forward.py"); P = lambda o, h, l, c: (lambda k: {"o": o, "h": h, "l": l, "c": c, "raw": (10., 10. * c / o), "ok": True}); q = lambda s, st: [st(s, d, (.001, .002), P(1.01, 1.05 if d == 3 else 1.012, .99, 1.), [{"side": "buy", "k": "TQQQ", "g": "tq"}] if d == 1 else []) for d in range(1, 6)]
    a = FW.new(1); q(a, FW.step); runs = tap(FW); b = FW.new(1); q(b, FW.step); assert a == b and len(runs) == 1 and len(runs[0]["days"]) == 5, "옆에서 적는 것이 계산을 바꾸면 안 된다"
    x = [z for r in runs[0]["days"] for z in r["sell"]]; y = [z for r in runs[0]["days"] for z in r["buy"]]; assert len(x) == len(y) == 1 and abs(x[0]["a"] - 2502.5) < 1e-6 and x[0]["why"] == "익절" and runs[0]["days"][-1]["eq"] == b["eq"]; print("[시험] 옆에서 적어도 계좌가 같음 · 산 돈과 판 돈 짝맞춤 통과")


def run(rot, stk):
    FW = mod("arf", "ar-forward.py"); L = FW.L; runs = tap(FW); got = {}; m0 = FW.mod

    def m1(n, f):
        A = m0(n, f)
        if n != "aracct": return A
        ld, lab, am = A.RT.load, A.Lab, A.mod
        def load(*z, **k): got["X"] = ld(*z, **k); return got["X"]
        def Lab(*z, **k): got["B"] = lab(*z, **k); return got["B"]
        def md(a, b):
            q = am(a, b)
            if a == "pfl": D = q.Data; q.Data = lambda *z, **k: got.setdefault("ev", D(*z, **k))
            return q
        A.RT.load, A.Lab, A.mod = load, Lab, md; return A
    FW.mod = m1; FW.replay(rot, stk); X, B, ev = got["X"], got["B"], got["ev"]; Z = pickle.load(open(os.path.join(rot, "sig.pkl"), "rb")); d = B.d; pos = {int(x): i for i, x in enumerate(d)}; P, b, S = X["P"], X["b"], X["S"]["M6"]; real = {}
    vx = Z["sig"]["vxn"].reindex(d).ffill().to_numpy(float); lvl = {4: "강세", 3: "중립", 2: "주의", 1: "약세", 0: "자료 부족"}; wk = set(int(t) for t in X["wk"])

    def raw(t):                                     # 그날 실제 시가·종가(배당 되돌림 전)
        if t not in real:
            f = Z["raw"].get(t); real[t] = {} if f is None else {int(str(i)[:10].replace("-", "")): (float(o), float(c)) for i, o, c in zip(f["df"].index, f["df"]["Open"], f["df"]["Close"])}
        return real[t]
    sidx = {(t, int(a)): i for i, (t, a) in enumerate(zip(ev.t, ev.di[:, 1])) if ev.mk[i] == "US"}; pick = {1: 0, 2: 0, 4: 0, 3: 0, 5: 0}; out = {}
    for no in pick:
        r = next(x for x in runs if x["no"] == no); by = {}; T = []; M = []
        for q in r["days"]:
            t = pos[q["d"]]
            for z in q["buy"]:
                k, g = z["k"], z["g"]; s = t - 1; e = {"국면": lvl[int(B.g[s])]}; n = k; i = sidx.get((k, q["d"]))
                if g in ("ai", "bull", "care"):
                    j = P.ix[k]; top = [int(y) for y in np.argsort(-np.where(np.isfinite(S[s]), S[s], -np.inf), kind="stable")[:3] if np.isfinite(S[s][y])]; n = X["theme"][k][0] if X["theme"].get(k) else k; e.update({"종가": R4(P.C[s, j]), "5일선": R4(b["ma5"][s, j]), "20일선": R4(b["ma20"][s, j]), "50일선": R4(b["ma50"][s, j]), "5일": R4(b["r5"][s, j]), "순위": top.index(j) + 1 if j in top else None, "상위3": [[P.names[y], X["theme"][P.names[y]][0], bool(b["추세"][s, y])] for y in top]})
                elif g == "qld": e.update({"VXN": R4(vx[s], 2), "VXN어제": R4(vx[s - 1], 2), "VXN최고": R4(np.nanmax(vx[max(0, s - 20):s + 1]), 2)})
                elif i is not None: n = str(ev.E["nm"].iloc[i]); e.update({"적중": R4(ev.hr[i], 3), "적중수": int(np.nan_to_num(ev.nh[i])), "황금": bool(ev.gold[i, 0]), "강한다중": bool(ev.tier[i, 0] == 3), "캔들": bool(ev.g("up")[i, 0] > 0 or ev.g("cdl")[i, 0] > 0), "밴드": R4(ev.g("bb_pos")[i, 0], 1), "업종": str(ev.E["sector"].iloc[i])})
                p = raw(k).get(q["d"], (None,))[0] if i is None else float(ev.O[i, 1] * ev.mult[i]); by[(k, q["d"])] = {"k": k, "n": n, "g": g, "s": int(d[s]), "d": q["d"], "p": R4(p), "a": round(z["a"], 2), "e": e, "i": i}
            for z in q["sell"]:
                w = by.pop((z["k"], z["d"])); i = w.pop("i"); xp = float(ev.C[i, ev.di[i].tolist().index(q["d"])] * ev.mult[i]) if i is not None and q["d"] in ev.di[i] else (raw(z["k"]).get(q["d"], (None, None))[0 if z["why"] in ("50일선 아래",) or w["g"] == "bull" else 1] if i is None else None)
                if z["why"] == "익절": o1 = raw(z["k"]).get(q["d"]); xp = None if w["p"] is None or o1 is None else w["p"] * (1 + FW.KIND[w["g"]][3]) if q["d"] == z["d"] else max(o1[0], w["p"] * (1 + FW.KIND[w["g"]][3]))   # 상장 전 합성 구간은 실제 값이 없다 → 비워 둔다
                T.append({**w, "x": q["d"], "xp": R4(xp), "r": z["r"], "why": z["why"], "out": round(z["a"] * (1 + z["r"]), 2)})
            M += [[q["d"], *z] for z in q["miss"] if q["d"] >= 20240101]
        # 그림: 최근 매매 앞뒤 종가
        for w in T[-10:]:
            if w["k"] in P.ix and w["g"] in ("ai", "bull", "care"): c, a, z = P.C[:, P.ix[w["k"]]], pos[w["s"]] - 75, min(len(d), pos[w["x"]] + 4); f = raw(w["k"]).get(w["s"], (0, 0))[1] / c[pos[w["s"]]]; w["c"] = [[int(d[y]), R4(c[y] * f, 2)] for y in range(max(a, 0), z)]
            elif w["g"] in ("tq", "bu", "qld"): a, z = pos[w["s"]] - 25, min(len(d), pos[w["x"]] + 4); f = raw(w["k"]); w["c"] = [[int(d[y]), R4(f[int(d[y])][1], 2)] for y in range(a, z) if int(d[y]) in f]
            else: i = sidx[(w["k"], w["d"])]; w["c"] = [[int(ev.di[i, y]), R4(ev.C[i, y] * ev.mult[i], 2)] for y in range(ev.C.shape[1]) if ev.di[i, y] and ev.di[i, y] <= w["x"]]
        D = r["days"]; last = D[-1]; u = [i for i in range(len(D)) if i + 1 == len(D) or D[i + 1]["d"] // 100 != D[i]["d"] // 100]; hist = [x for x in D if 20150101 <= x["d"]]; e0 = next(x["eq"] for x in reversed(D) if x["d"] < 20150101)
        pk, dd = 0, 0
        for x in hist: pk = max(pk, x["eq"]); dd = min(dd, x["eq"] / pk - 1)
        T = [w for w in T if w["d"] >= 20150101]; k0 = FW.SEED / e0
        for w in T: w["a"], w["out"] = round(w["a"] * k0, 2), round(w["out"] * k0, 2)
        out[no] = {"이름": FW.NAME[no], "매매": T, "못산것": M[-30:], "달": [[D[i]["d"], round(D[i]["eq"] * k0, 1)] for i in u if D[i]["d"] >= 20141231], "최근": [[x["d"], round(x["eq"] * k0, 1)] for x in D[-60:]], "낙폭": R4(dd), "노는돈": round(last["idle"] * k0, 1), "보유": [[h[0], h[1], h[2], round(h[3] * k0, 1), R4(h[4]), h[5]] for h in last["held"]], "끝": round(last["eq"] * k0, 1), "판돈합": round(sum(w["out"] - w["a"] for w in T), 1)}
        assert not by or len(by) == len(last["held"]), (no, len(by), len(last["held"])); print(f"[{no}] {FW.NAME[no]}: 매매 {len(T)} · 끝 {out[no]['끝']:,} · 낙폭 {dd:.1%} · 값 없음 {sum(w['p'] is None or w['xp'] is None for w in T)} · 익절 {sum(w['why'] == '익절' for w in T)}")
    # 국면이 바뀐 날(이틀 확인), 변동성 지수와 QQQ, 가장 최근 주말의 후보
    g2 = [int(B.g[t]) if B.g[t] == B.g[t - 1] else 0 for t in range(len(d))]; cur, ch = 0, []
    for t in range(X["t0"], len(d)):
        if g2[t] and g2[t] != cur: ch.append([int(d[t]), cur, g2[t]]); cur = g2[t]
    a = pos[max(x for x in pos if x <= 20260102)]; q = raw("QQQ"); W = [t for t in sorted(wk) if t < len(d)][-8:]; C = [[int(d[t]), [[P.names[j], X["theme"][P.names[j]][0], R4(P.C[t, j]), R4(b["ma5"][t, j]), R4(b["ma20"][t, j]), R4(b["ma50"][t, j]), R4(b["r5"][t, j]), bool(b["추세"][t, j])] for j in np.argsort(-np.where(np.isfinite(S[t]), S[t], -np.inf), kind="stable")[:3] if np.isfinite(S[t][j])]] for t in W]
    o = {"로봇": out, "국면": ch, "VXN": [[int(d[t]), R4(vx[t], 2), R4(q.get(int(d[t]), (0, np.nan))[1], 2), int(B.g[t])] for t in range(a, len(d))], "주말": C, "QQQ": [[int(d[t]), R4(float(np.prod(1 + B.qr[pos[next(int(x) for x in d if x >= 20150101)]:t + 1])) * 1e4, 1)] for t in range(len(d)) if d[t] >= 20150101 and (t + 1 == len(d) or d[t + 1] // 100 != d[t] // 100 or t >= len(d) - 60)]}
    s = json.dumps(o, ensure_ascii=False, separators=(",", ":"), default=lambda x: x.item()); print("국면 바뀐 날", ch[-6:]); print("주말", json.dumps(C[-2:], ensure_ascii=False)[:600]); print(f"{len(s) // 1024}KB"); print("@@RT" + base64.b64encode(gzip.compress(s.encode())).decode() + "@@")


def main():
    a = argparse.ArgumentParser(); a.add_argument("--selftest", action="store_true"); a.add_argument("--rot"); a.add_argument("--stk"); a = a.parse_args(); selftest()
    if a.rot: run(a.rot, a.stk)


if __name__ == "__main__": main()
