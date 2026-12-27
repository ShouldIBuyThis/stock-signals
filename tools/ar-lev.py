#!/usr/bin/env python3
"""자산운용 로봇 재설계 연구 ⑤ 레버리지 전용 로봇(읽기 전용) — SOXL·NAIL·BULZ 각각 진입 × 보유 × 익절 × 손절.

기준: docs/2026-12-28-asset-robot-prereg.md §4. ①에서 하나를 고르고 ②로 한 번 확인. F1(2002~2014)은 --f1을 줄 때만 연다.
사용: python tools/ar-lev.py --sig /tmp/lab-data --out /tmp/arlev [--f1] · --selftest
"""
import argparse
import importlib.util
import json
import os
import pickle
import sys

import numpy as np
import pandas as pd

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
_s = importlib.util.spec_from_file_location("arl", os.path.join(ROOT, "tools", "ar-lib.py")); L = importlib.util.module_from_spec(_s); sys.modules["arl"] = L; _s.loader.exec_module(L)
R = L.R
MAIN, CTRL = ["SOXL", "NAIL", "BULZ"], ["TQQQ", "TECL", "LABU", "TNA", "FAS", "KORU", "GDXU", "DUSL", "UYG"]
ENT = {"A": "강한다중", "B": "황금신호", "C": "고적중 교차", "D": "테마 반등", "E": "하나라도", "N": "나스닥 강한 우위"}
MH, XH = ["당일", "1일", "2일", "3일", "5일", "7일"], ["10일", "20일"]
NEAR_TP = [["없음", "+7%", "+5%", "+3%"]]; NEAR_SL = [["없음", "−5%", "−3%", "−2%", "−1%"], ["ATR 1.5", "ATR 1", "ATR 0.5"]]


def prep(g):
    c = g["Close"].to_numpy(float); P = {k: g[n].to_numpy(float) for k, n in zip("OHLC", ("Open", "High", "Low", "Close"))}; P["atr"] = L.atr(P["H"], P["L"], P["C"]); P["ma5"] = pd.Series(c).rolling(5).mean().to_numpy(); P["d"] = g.index.to_numpy(); return P


def streak(c):
    n = np.zeros(len(c), int)
    for i in range(1, len(c)): n[i] = n[i - 1] + 1 if c[i] < c[i - 1] else 0
    return n


def entries(t, g, qt, qs):
    """날마다 참/거짓(그날 종가에 아는 것만)."""
    d = g.index.to_numpy(); c = g["Close"].to_numpy(float); x = {k: g[k].to_numpy(float) for k in ("grade", "rev", "tier", "up", "cdl", "gp", "M")}; q = np.array([(qt.get(int(i)) or (0, 0))[:2] for i in d], float); s5 = x["grade"] == 5
    hit = np.full(len(c), np.nan); f = np.r_[c[5:] / c[:-5] - 1, np.full(5, np.nan)]; ix = np.where(s5 & (np.abs(f) > .01))[0]; ok = f[ix] > 0                          # 그날까지 결과가 나온 강한매수만
    for i in np.where(s5)[0]:
        k = ix + 5 <= i
        if k.sum() >= 5: hit[i] = ok[k].mean()
    e = {"A": s5 & (x["tier"] == 3), "B": s5 & (x["gp"] > 0) & ((q[:, 1] > 0) | (x["tier"] == 3)), "C": s5 & ((x["up"] > 0) | (x["cdl"] > 0)) & (np.nan_to_num(hit) >= .6), "D": x["M"] > 0 if t in ("SOXL", "NAIL") else s5 & (x["rev"] == 5) & (pd.Series(qs).reindex(d).fillna(0).to_numpy() >= 2)}
    e["E"] = e["A"] | e["B"] | e["C"] | e["D"]; e["N"] = q[:, 0] == 2; return e


def cells(D):
    """모든 규칙의 (수익, 판 날, 까닭, 갭)."""
    return {(h, tp, sl): D.run(h, tp, sl) for h in MH + XH for tp in L.TP for sl in L.SL}


def tsc(x):
    x = x[np.isfinite(x)]; return x.mean() / (x.std(ddof=1) / len(x) ** .5) if len(x) > 2 and x.std() > 0 else np.nan


def near(h, tp, sl, H):
    o = [(h, tp, sl)]; i = H.index(h); o += [(H[j], tp, sl) for j in (i - 1, i + 1) if 0 <= j < len(H)]
    for G in NEAR_TP:
        if tp in G: i = G.index(tp); o += [(h, G[j], sl) for j in (i - 1, i + 1) if 0 <= j < len(G)]
    for G in NEAR_SL:
        if sl in G: i = G.index(sl); o += [(h, tp, G[j]) for j in (i - 1, i + 1) if 0 <= j < len(G)]
    return o


def measure(r, k): x = r[k]; x = x[np.isfinite(x)]; return {"n": len(x), "평균": float(x.mean()) if len(x) else np.nan, "승률": float((x > 0).mean()) if len(x) else np.nan, "손익비": R.pf(x) if len(x) else np.nan, "최악": float(x.min()) if len(x) else np.nan}


def study(t, g, qt, qs, spans):
    P = prep(g); d = P["d"]; e = entries(t, g, qt, qs); lo, hi = min(a for a, _ in spans.values()), max(b for _, b in spans.values()); w = (d >= lo) & (d <= hi) & (np.arange(len(d)) >= 260); days = np.where(w)[0]; D = L.Deals(P, days); Z = cells(D); mo = d[days] // 100; pos = {x: i for i, x in enumerate(days)}
    S = {k: (d[days] >= a) & (d[days] <= b) for k, (a, b) in spans.items()}; base = {(c, k): float(np.nanmean(Z[c][0][S[k]])) if S[k].any() else np.nan for c in Z for k in S}; out = {}
    for n in ENT:
        i = np.where(e[n][days])[0]; T = {}
        for c in Z: k = np.zeros(len(days), bool); j = i[L.chain(days[i], Z[c][1][i])] if len(i) else i; k[j] = True; T[c] = k
        out[n] = {"days": {k: int((e[n][days] & S[k]).sum()) for k in S}, "sel": T}
    return {"D": D, "Z": Z, "S": S, "mo": mo, "base": base, "ent": out, "days": days, "d": d, "syn": g["syn"].to_numpy(bool)[days], "P": P, "e": e}


def choose(s, H, k="①", nmin=15):
    """①에서 하나 — 이웃과 평균한 t값이 가장 큰 칸."""
    best = None
    for n in ENT:
        T = s["ent"][n]["sel"]; sc = {}
        for c in s["Z"]:
            if c[0] in H: x = s["Z"][c][0][T[c] & s["S"][k]]; x = x[np.isfinite(x)]; sc[c] = tsc(x) if len(x) >= nmin else np.nan
        for c in sc:
            if not np.isfinite(sc[c]): continue
            v = [sc[q] for q in near(*c, H) if q in sc and np.isfinite(sc[q])]; v = float(np.mean(v))
            if best is None or v > best[0]: best = (v, n, c)
    return best


def judge(s, n, c, k):
    r, day, why, gap = s["Z"][c]; q = s["ent"][n]["sel"][c] & s["S"][k]; m = measure(r, q); m["아무 날"] = s["base"][(c, k)]; x = r - m["아무 날"]; m["초과"] = m["평균"] - m["아무 날"]; m["p"] = R.clus(x[q], s["mo"][q])[2] if m["n"] > 2 else 1.; m["합성"] = float(s["syn"][q].mean()) if m["n"] else 0.
    st = q & (why == 3); D = s["D"]; end = L.HOLD[c[0]]; px = D.C[np.arange(len(q)), np.minimum(end, L.KM - 1)] * (1 - D.cs) / (D.p * (1 + D.cb)) - 1; m["손절"] = int(st.sum()); m["손절 뒤 회복"] = float((px[st] > r[st]).mean()) if st.any() else np.nan; m["놓친 수익"] = float((px[st] - r[st]).mean()) if st.any() else np.nan; m["갭 손해"] = float(gap[st].mean()) if st.any() else np.nan; m["당일 손절"] = float((day[st] == 1).mean()) if st.any() else np.nan; m["들고 있는 날"] = float(day[q].mean()) if m["n"] else np.nan; return m


def line(m): return f"{m['n']:3d}건 승률 {m['승률']:.0%} 평균 {L.pct(m['평균'], 2)} (아무 날 {L.pct(m['아무 날'], 2)} · 초과 {L.pct(m['초과'], 2)} p {m['p']:.3f}) 손익비 {m['손익비']:.2f} 최악 {L.pct(m['최악'])} · 손절 {m['손절']}건(회복 {m['손절 뒤 회복'] if m['손절'] else 0:.0%}, 놓침 {L.pct(m['놓친 수익'])}, 갭 {L.pct(m['갭 손해'], 2)}, 당일 {m['당일 손절'] if m['손절'] else 0:.0%}) 합성 {m['합성']:.0%}"


def tables(t, s, ks):
    """진입별 대표 칸(익절·손절 없음)과 익절·손절을 하나씩 바꾼 표."""
    print(f"  [{t}] 익절·손절 없이 — 진입 × 보유 (건수 / 평균 − 아무 날)")
    for n in ENT:
        o = []
        for k in ks: o.append(k + " " + " ".join(f"{h}:{(m := measure(s['Z'][(h, '없음', '없음')][0], s['ent'][n]['sel'][(h, '없음', '없음')] & s['S'][k]))['n']}/{L.pct(m['평균'] - s['base'][((h, '없음', '없음'), k)])}" for h in MH + XH))
        print(f"    {n} {ENT[n]:8s} " + " | ".join(o))


def sweep(s, n, c, ks):
    h, tp, sl = c; g = lambda q: " / ".join(L.pct(measure(s["Z"][q][0], s["ent"][n]["sel"][q] & s["S"][k])["평균"]) for k in ks)
    print("     보유 " + " ".join(f"{x}:{g((x, tp, sl))}" for x in MH + XH)); print("     익절 " + " ".join(f"{x}:{g((h, x, sl))}" for x in L.TP)); print("     손절 " + " ".join(f"{x}:{g((h, tp, x))}" for x in L.SL))


def selftest():
    n = 60; o = np.full(n, 100.); P = {"O": o.copy(), "H": o + 1, "L": o - 1, "C": o.copy()}; P["atr"] = np.full(n, 4.); P["ma5"] = np.full(n, 90.); e = 20
    P["O"][23], P["H"][23], P["L"][23], P["C"][23] = 92, 93, 90, 91                          # 갭 손절: 21일 매수 100 → 23일 시가 92
    D = L.Deals(P, [e], 0, 0, 0); r, day, why, gap = D.run("7일", "없음", "−5%"); assert abs(r[0] + .08) < 1e-9 and day[0] == 3 and why[0] == 3 and abs(gap[0] - (92 / 95 - 1)) < 1e-9
    r, day, why, _ = D.run("7일", "없음", "ATR 1"); assert abs(r[0] + .08) < 1e-9; r, *_ = D.run("1일", "없음", "−5%"); assert abs(r[0]) < 1e-9
    Q = {k: v.copy() for k, v in P.items()}; Q["O"][:], Q["H"][:], Q["L"][:], Q["C"][:] = 100, 100.5, 99.5, 100; Q["H"][5] = 106; Q["H"][22] = 106; Q["C"][22] = 105; Q["C"][23:26] = 107; Q["O"][23:27] = 106; Q["H"][23:27] = 108; Q["L"][23:27] = 105; Q["ma5"][:] = 104; Q["C"][25] = 103; Q["L"][25] = 102; Q["O"][26] = 102.5
    D = L.Deals(Q, [e], 0, 0, 0); assert abs(D.res[0] - 106) < 1e-9; r, day, why, _ = D.run("7일", "저항 앞"); assert abs(r[0] - (106 * .997 / 100 - 1)) < 1e-9 and day[0] == 2                                # 저항 106 → 105.68에 익절
    r, day, why, _, pt = D.run("7일", "절반 추적", path=True); assert abs(r[0] - (.5 * .05 + .5 * .025)) < 1e-9 and day[0] == 6 and why[0] == 4, (r, day, why); assert abs(pt[0, :, 0].sum() - 1 - r[0]) < 1e-9 and abs(pt[0, 1, 1] - 1.) < 1e-9
    assert L.chain(np.array([1, 2, 5]), np.array([3, 1, 1])).tolist() == [True, False, True]
    # 앞 연구 체결 엔진과 대조(무작위 가격 · 손절·고정 익절 · 비용 0)
    DT = L.mod("dtl", "dt-lib.py"); rng = np.random.default_rng(3); bad = 0; c = 100 * np.cumprod(1 + rng.normal(0, .03, 900)); op = np.r_[100, c[:-1]] * (1 + rng.normal(0, .01, 900)); P = {"O": op, "C": c, "H": np.maximum(op, c) * (1 + abs(rng.normal(0, .01, 900))), "L": np.minimum(op, c) * (1 - abs(rng.normal(0, .01, 900)))}; P["atr"] = L.atr(P["H"], P["L"], P["C"]); P["ma5"] = pd.Series(c).rolling(5).mean().to_numpy(); ev = np.arange(260, 860, 7); D = L.Deals(P, ev, 0, 0, 0)
    for h in ("당일", "1일", "3일", "5일"):
        for tp, tv in (("없음", None), ("+3%", .03), ("+5%", .05)):
            for sl, sv in (("없음", None), ("−3%", .03), ("−5%", .05)):
                r = D.run(h, tp, sl)[0]
                for i, x in enumerate(ev): bad += abs(r[i] - plain(DT, P, x, L.HOLD[h], tv, sv)) > 1e-9
    # 앞 연구 dt-lib.sim을 같은 가격·같은 비용으로 직접 불러 비교
    m = len(ev); ix = ev[:, None] + np.arange(L.KM); S = type("S", (), {})(); G = type("D", (), {})(); G.n, G.buy, G.last, G.cb, G.cs, G.slip = m, np.ones((m, L.KM), bool), np.full(m, L.KM), np.full(m, .001), np.full((m, L.KM), .0012), np.full(m, .0004)
    G.O, G.H, G.L, G.C = (P[z][ix] for z in "OHLC"); G.V, G.so, G.sc = np.ones((m, L.KM)), np.ones((m, L.KM), bool), np.ones((m, L.KM), bool); S.D, S.p1, S.r1 = G, G.O[:, 1], np.full(m, np.nan); S.stop = lambda z, q: S.p1 * (1 - z); D2 = L.Deals(P, ev, .001, .0012, .0004); diff = 0; keep = DT.L.K; DT.L.K = L.KM
    for h in ("당일", "1일", "3일", "5일"):
        for tp in ("없음", "+3%", "+5%", "+7%"):
            for sl, sv in (("없음", None), ("−3%", .03), ("−5%", .05)): diff += int((np.abs(D2.run(h, tp, sl)[0] - DT.sim(S, tp, L.HOLD[h], sv)[0]) > 1e-9).sum())
    DT.L.K = keep; print("[시험 3·4] 손계산 4가지 통과 · 한 건씩 다시 쓴 계산과 다른 칸", bad, "· 앞 연구 체결 엔진(dt-lib)과 다른 칸", diff); assert bad == 0 and diff == 0


def plain(DT, P, e, end, tp, sl):
    """같은 규칙을 한 건씩 단순하게 다시 쓴 것(벡터 계산 검산용). 지정가 여유는 dt-lib.SUB."""
    p = P["O"][e + 1]
    for k in range(1, end + 1):
        o, h, l, c = (P[z][e + k] for z in "OHLC")
        if sl and l <= p * (1 - sl): return (min(o, p * (1 - sl)) if k > 1 else p * (1 - sl)) / p - 1
        if tp and h > p * (1 + tp) * (1 + DT.SUB): return (max(o, p * (1 + tp)) if k > 1 else p * (1 + tp)) / p - 1
    return c / p - 1


def main():
    ap = argparse.ArgumentParser(); ap.add_argument("--sig"); ap.add_argument("--out", default="/tmp/arlev"); ap.add_argument("--f1", action="store_true"); ap.add_argument("--selftest", action="store_true"); a = ap.parse_args()
    if a.selftest: return selftest()
    selftest(); os.makedirs(a.out, exist_ok=True); X = pickle.load(open(os.path.join(a.sig, "sig.pkl"), "rb"))["sig"]; q = X["S"]["TQQQ"]; Q = pickle.load(open(os.path.join(a.sig, "sig.pkl"), "rb"))["raw"]["QQQ"]; qf = L.frame(Q); qs = pd.Series(streak(qf["raw"].to_numpy(float)), qf.index)
    print("합성 점검", json.dumps(X["info"], ensure_ascii=False)); sp = {k: L.SPAN[k] for k in ("①", "②")}; ks = list(sp); pick = {}
    for t in MAIN + CTRL:
        s = study(t, X["S"][t], X["qt"], qs, sp); r = X["S"][t]["Close"]; print(f"\n■ {t} · 신호일 " + " ".join(f"{ENT[n]} {s['ent'][n]['days']['①']}/{s['ent'][n]['days']['②']}" for n in ENT)); tables(t, s, ks)
        for nm, H in (("짧게(당일~7일)", MH), ("길게(10·20일)", XH)):
            b = choose(s, H)
            if b is None: print(f"  ▶ {nm}: ①에 15건 이상인 진입이 없음"); continue
            _, n, c = b; m = {k: judge(s, n, c, k) for k in ks}; pick[f"{t}|{nm}"] = {"진입": n, "칸": c, "점수": b[0], **{k: {z: (None if isinstance(v, float) and not np.isfinite(v) else v) for z, v in m[k].items()} for k in ks}}
            print(f"  ▶ {nm} ①에서 고른 것: {ENT[n]} · {c[0]} · 익절 {c[1]} · 손절 {c[2]} (이웃 평균 t {b[0]:.2f})"); [print(f"     {k} {line(m[k])}") for k in ks]; sweep(s, n, c, ks)
        # 고른 진입이 달라져도 볼 수 있게: 진입별 최선(짧게)과 그 ② 성적
        for n in ENT:
            o = {**s, "ent": {n: s["ent"][n]}}; b = choose1(o, n, MH)
            if b: c = b[2]; u, v = judge(s, n, c, "①"), judge(s, n, c, "②"); print(f"     · {ENT[n]:8s} ① 최선 {c[0]}·{c[1]}·{c[2]}: {u['n']}건 {L.pct(u['평균'], 2)}(초과 {L.pct(u['초과'], 2)}) → ② {v['n']}건 {L.pct(v['평균'], 2)}(초과 {L.pct(v['초과'], 2)}, p {v['p']:.2f})")
    json.dump(pick, open(os.path.join(a.out, "lev-pick.json"), "w"), ensure_ascii=False, indent=1, default=lambda x: x.item() if hasattr(x, "item") else str(x))


def choose1(s, n, H):
    best = None; T = s["ent"][n]["sel"]; sc = {}
    for c in s["Z"]:
        if c[0] in H: x = s["Z"][c][0][T[c] & s["S"]["①"]]; x = x[np.isfinite(x)]; sc[c] = tsc(x) if len(x) >= 15 else np.nan
    for c in sc:
        if np.isfinite(sc[c]):
            v = float(np.mean([sc[q] for q in near(*c, H) if np.isfinite(sc.get(q, np.nan))]))
            if best is None or v > best[0]: best = (v, n, c)
    return best


if __name__ == "__main__": main()
