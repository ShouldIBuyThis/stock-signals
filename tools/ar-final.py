#!/usr/bin/env python3
"""자산운용 로봇 재설계 연구 ⑨ 최종 확인(읽기 전용) — 고정한 후보 5개의 옛 구간(F1) 한 번 + 세금 + 화면용 기록.

기준: docs/2026-12-28-asset-robot-prereg.md §12. F1은 로봇 1·2만, --f1을 줄 때 한 번 연다.
사용: python tools/ar-final.py --rot DIR(sig·env2·rot·lev-pick·acct.pkl) [--stk DIR] [--f1] · --selftest
"""
import argparse
import base64
import gzip
import importlib.util
import json
import os
import pickle
import sys

import numpy as np
import pandas as pd

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, ROOT)
_s = importlib.util.spec_from_file_location("ara", os.path.join(ROOT, "tools", "ar-acct.py")); A = importlib.util.module_from_spec(_s); sys.modules["ara"] = A; _s.loader.exec_module(A)
L, R, RT = A.L, A.R, A.RT
LV = A.mod("arv", "ar-lev.py")
F1 = {"①": L.SPAN["①"], "②": L.SPAN["②"], "F1": L.SPAN["F1"]}
LEV = {1: ("TQQQ", "A", ("3일", "+3%", "없음"), .25, "QQQ"), 2: ("BULZ", "A", ("2일", "+5%", "없음"), 1., "현금")}
WHY = {1: "기간 끝", 2: "목표가 도달", 3: "손절", 4: "추세 이탈"}


def taxed(d, r, start=1e8 / 1400, free=2.5e6 / 1400, rate=.22, once=False):
    """세금을 뺀 마지막 자산(배수). once = 끝에 한 번만 판다, 아니면 해마다 이익을 모두 실현한 것으로 본다(같은 해 안에서만 손익을 합침)."""
    v = base = start; y = d // 10000
    for t in range(len(r)):
        v *= 1 + r[t]
        if t == len(r) - 1 or (not once and y[t + 1] != y[t]): v -= rate * max(0., v - base - free); base = v
    return v / start


def holm(p):
    o = np.argsort(p); q = np.ones(len(p)); m = 0.
    for i, j in enumerate(o): m = max(m, min(1., (len(p) - i) * p[j])); q[j] = m
    return q


def lev_trades(t, g, sig, qs, n, c, lo=0):
    """규칙 하나의 매매 전부 — 날짜·값·까닭까지."""
    P = LV.prep(g); e = LV.entries(t, g, sig["qt"], qs)[n]; i = np.where(e & (np.arange(len(e)) >= 260) & (P["d"] >= lo))[0]; D = L.Deals(P, i); r, day, why, _, pt = D.run(*c, path=True); k = L.chain(i, day) & np.isfinite(r)
    return [{"i": int(i[j] + 1), "d": int(P["d"][i[j] + 1]), "x": int(P["d"][i[j] + day[j]]), "p": float(D.p[j]), "r": float(r[j]), "why": int(why[j]), "path": A.path_of(pt[j, 1:day[j] + 1]), "syn": bool(g["syn"].iloc[i[j] + 1])} for j in np.where(k)[0]], P


def rows(d, r, q, cash, sp, first, lg):
    w = L.cut(d, sp); a, b = L.stat(r[w], cash[w]), L.stat(q[w], cash[w]); n, m, p = L.excess(d[w], r[w], q[w]); f = first[w].copy(); f[0] = False; D, Q = L.dca(d[w], r[w], f), L.dca(d[w], q[w], f); lg = np.array(lg, float); sm = L.same_dd(q[w], cash[w], a["낙폭"])
    return {"연": a["연"], "QQQ": b["연"], "낙폭": a["낙폭"], "QQQ낙폭": b["낙폭"], "샤프": a["샤프"], "QQQ샤프": b["샤프"], "월초과": m, "p": p, "적립배": D[1] / Q[1], "같은낙폭": sm[0], "건수": len(lg), "거래당": float(lg.mean()) if len(lg) else None, "승률": float((lg > 0).mean()) if len(lg) else None, "손익비": float(R.pf(lg)) if len(lg) else None, "최악": float(lg.min()) if len(lg) else None, "년": round(float(w.sum() / 252), 1)}


def selftest():
    d = np.array([20200102, 20201231, 20210104, 20211231]); r = np.array([.1, 0., .1, -.2]); s = 1000.
    v = 1100 - .22 * (100 - 10); v2 = v * 1.1 * .8; assert abs(taxed(d, r, s, 10.) * s - v2) < 1e-9; e = 1000 * 1.1 * 1.1 * .8; assert abs(taxed(d, r, s, 10., once=True) * s - e) < 1e-9 and abs(taxed(d, np.array([.1, 0, .1, 0.]), s, 10., once=True) * s - (1210 - .22 * 200)) < 1e-9
    assert np.allclose(holm(np.array([.01, .04, .03])), [.03, .06, .06]); print("[시험] 세금·Holm 손계산 통과")


def main():
    ap = argparse.ArgumentParser(); ap.add_argument("--rot"); ap.add_argument("--stk"); ap.add_argument("--f1", action="store_true"); ap.add_argument("--selftest", action="store_true"); a = ap.parse_args(); selftest()
    if a.selftest: return
    Z = pickle.load(open(os.path.join(a.rot, "sig.pkl"), "rb")); sig, raw = Z["sig"], Z["raw"]; acct = pickle.load(open(os.path.join(a.rot, "acct.pkl"), "rb")); q0 = L.frame(raw["QQQ"]); qs = pd.Series(LV.streak(q0["raw"].to_numpy(float)), q0.index); Q = L.clean(q0)[0]; cal = Q.index.to_numpy(); irx = L.frame(raw["^IRX"])["Close"]; cash = L.cash_rate(irx.reindex(cal).ffill().to_numpy(float)) if True else None
    PQ = L.Panel({"QQQ": Q}, cal); qq = PQ.one("QQQ"); qr = L.tot(*qq); pos = {int(x): i for i, x in enumerate(cal)}; out = {"robots": {}}; ps = {}
    spans = F1 if a.f1 else {k: F1[k] for k in ("①", "②")}
    for no, (t, n, c, w, idle) in LEV.items():
        g = sig["S"][t]; s = LV.study(t, g, sig["qt"], qs, spans); T, P = lev_trades(t, g, sig, qs, n, c); first_ok = int(P["d"][260]); print(f"\n■ 로봇 {no}: {t} {LV.ENT[n]} · {c[0]} · 익절 {c[1]} · 손절 {c[2]} (자료 시작 {int(P['d'][0])}, 신호 가능 {first_ok})")
        for k in spans: m = LV.judge(s, n, c, k); print(f"   {k} {LV.line(m)}")
        H = LV.MH; nb = [x for x in LV.near(*c, H) if x != c]
        for x in nb + [(c[0], "없음", "없음")]: print("     이웃", "·".join(x), " ".join(f"{k}: {(m := LV.judge(s, n, x, k))['n']}건 {L.pct(m['평균'], 2)}(초과 {L.pct(m['초과'], 2)})" for k in spans))
        x = np.concatenate([(s["Z"][c][0] - s["base"][(c, k)])[s["ent"][n]["sel"][c] & s["S"][k]] for k in spans]); mo = np.concatenate([s["mo"][s["ent"][n]["sel"][c] & s["S"][k]] for k in spans]); ok = np.isfinite(x); pt = R.clus(x[ok], mo[ok]); print(f"   거래 기준(아무 날 대비) 세 기간 합쳐 {int(ok.sum())}건 초과 {L.pct(pt[1], 2)} p {pt[2]:.4f}")
        tr = [{"t": pos[q["d"]], "k": t, "path": q["path"]} for q in T if q["d"] in pos]; base = qq if idle == "QQQ" else (cash, np.zeros(len(cal))); o = L.overlay(cal, base, tr, w, 1, first=PQ.first); st = {}
        for k, sp in spans.items():
            sp = (max(sp[0], first_ok), sp[1]); lg = [q["r"] for q in T if sp[0] <= q["d"] <= sp[1]]; st[k] = rows(cal, o["r"], qr, cash, sp, PQ.first, lg); v = st[k]; print(f"   계좌 {k}({v['년']}년) 연 {L.pct(v['연'])}(QQQ {L.pct(v['QQQ'])}) 낙폭 {L.pct(v['낙폭'])}({L.pct(v['QQQ낙폭'])}) 샤프 {v['샤프']:.2f}({v['QQQ샤프']:.2f}) 월초과 {L.pct(v['월초과'], 2)} p {v['p']:.2f} 적립 {v['적립배']:.2f}배 같은 낙폭 QQQ+현금 {L.pct(v['같은낙폭'])}")
        by = {}
        for q in T: by.setdefault(q["d"] // 10000, []).append(q["r"])
        print("   해마다", " ".join(f"{y}:{len(v)}건 {L.pct(np.mean(v))}" for y, v in sorted(by.items()))); wk = L.cut(cal, (max(20020101 if a.f1 else 20150101, first_ok), 20261224)); e = L.excess(cal[wk], o["r"][wk], qr[wk]); ps[no] = (e[1], e[2]); print(f"   계좌 전 기간 월초과 {L.pct(e[1], 2)} p {e[2]:.3f}")
        w15 = cal >= 20150101; out["robots"][no] = {"stat": st, "trades": [{k: q[k] for k in ("d", "x", "p", "r", "why")} for q in T if q["d"] >= 20230101], "r": o["r"][w15], "last": {k: float(g[k].iloc[-1]) for k in ("grade", "rev", "pull", "tier", "up", "cdl", "gp", "Close")} | {"d": int(g.index[-1])}}
    # ── 로봇 3: AI 종합 v2 테마 ETF ──
    X = RT.load(a.rot, a.rot); B = A.Lab(X, sig); z = RT.sleeve(X, "M6", "추세", "추세유지", 3, "QQQ"); W = RT.plan(X, "M6", "추세", "추세유지", 3); r3 = L.tot(z[0], z[1]); seg = A.segments(X, W); card = B.card(r3, seg=seg, inv=z[2]); A.show("로봇 3: AI 종합 v2 상위 3 · 추세 확인 · 추세유지 · 빈 자리 QQQ", card); d = B.d; ok = d >= 20150101
    out["robots"][3] = {"stat": {k: rows(d, r3, B.qr, B.cash[0], sp, B.first, [v for x, v in seg if sp[0] <= x <= sp[1]]) for k, sp in A.SP.items()}, "r": r3[ok]}; e = L.excess(d[ok], r3[ok], B.qr[ok]); ps[3] = (e[1], e[2]); Pn = X["P"]; cur, log = {}, []
    for t in sorted(W):
        if t < X["t0"]: continue
        w = W[t]; nx = t + 1 < len(d)
        for j in list(cur):
            if w[j] <= 0 and nx: q = cur.pop(j); log.append({"k": X["names"][j], "d": q[0], "x": int(d[t + 1]), "p": q[1], "xp": float(Pn.O[t + 1, j]), "r": float(Pn.O[t + 1, j] * (1 - L.C_ETF) / (q[1] * (1 + L.C_ETF)) - 1), "why": 4})
        for j in np.where(w > 0)[0]:
            if int(j) not in cur: cur[int(j)] = (int(d[t + 1]), float(Pn.O[t + 1, j])) if nx else (0, None)
    out["robots"][3]["trades"] = [x for x in log if x["d"] >= 20230101]; out["robots"][3]["hold"] = [{"k": X["names"][j], "d": q[0], "p": q[1], "c": float(Pn.C[-1, j])} for j, q in cur.items()]
    wt = [t for t in X["wk"] if np.isfinite(X["S"]["M6"][t]).any()]; t = wt[-1]; s6 = X["S"]["M6"][t]; j = np.argsort(-np.where(np.isfinite(s6), s6, -np.inf))[:10]; F = RT.plan(X, "M6", "추세", "추세유지", 3) ; fresh = {u: v for u, v in RT.plan({**X, "wk": [t]}, "M6", "추세", "추세유지", 3).items()}; now = [X["names"][int(i)] for i in np.where(next(iter(fresh.values())) > 0)[0]] if fresh else []
    print("   마지막 판단일", int(d[t]), "상위", [(X["names"][int(i)], round(float(s6[i]), 3)) for i in j], "· 새로 시작하면 살 것", now, "· 이어 온 계좌가 들고 있는 것", [x["k"] for x in out["robots"][3]["hold"]]); out["robots"][3]["rank"] = {"d": int(d[t]), "top": [X["names"][int(i)] for i in j], "new": now}
    # ── 로봇 4·5: 앞 단계 계좌 그대로 ──
    nm = {4: "중립: 개별주 황금신호·20일·노는 돈 QQQ", 5: "통합A 요청한 전략 그대로 · 이틀 확인"}; px = {}
    if a.stk:
        PF = A.mod("pfl", "pf-lib.py"); s = PF.Data(pickle.load(open(os.path.join(a.stk, "ev.pkl"), "rb")), json.load(open(os.path.join(a.stk, "env.json")))); px = {(str(s.t[i]), int(s.di[i, 1])): (float(s.O[i, 1]), float(s.C[i, 20])) for i in range(len(s.t)) if s.buy[i, 1]}
    dd = acct["d"]; qa = acct["q"]; fa = np.r_[False, dd[1:] // 100 != dd[:-1] // 100]; ca = pd.Series(cash, cal).reindex(dd).to_numpy()
    for no, n in nm.items():
        o = acct["out"][n]; r = o["r"].astype(float); lg = o["log"]; stt = {k: rows(dd, r, qa, ca, sp, fa, [x["g"] / x["a"] - 1 for x in lg if sp[0] <= x["d"] <= sp[1]]) for k, sp in A.SP.items()}; k15 = dd >= 20150101; e = L.excess(dd[k15], r[k15], qa[k15]); ps[no] = (e[1], e[2]); print(f"\n■ 로봇 {no}: {n}"); [print(f"   {k} 연 {L.pct(v['연'])}(QQQ {L.pct(v['QQQ'])}) 낙폭 {L.pct(v['낙폭'])}({L.pct(v['QQQ낙폭'])}) {v['건수']}건 거래당 {L.pct(v['거래당'], 2)} 승률 {v['승률']:.0%} 최악 {L.pct(v['최악'])}") for k, v in stt.items()]
        out["robots"][no] = {"stat": stt, "r": r[k15], "trades": [{"k": x["k"], "d": x["d"], "x": x["e"], "p": px.get((x["k"], x["d"]), (None,))[0], "r": x["g"] / x["a"] - 1, "why": 1, "tag": str(x.get("tag"))} for x in lg if x["d"] >= 20230101]}
    # ── 세금·Holm·화면 자료 ──
    d15 = cal[cal >= 20150101]; q15 = qr[cal >= 20150101]; print("\n■ 2015~2026 이어서: 마지막 자산 배수(세전 / 세후) · QQQ", round(float(np.prod(1 + q15)), 2), "/", round(taxed(d15, q15, once=True), 2)); K = sorted(ps); h = holm(np.array([ps[k][1] if ps[k][0] > 0 else 1. for k in K])); out["tax"] = {"QQQ": [float(np.prod(1 + q15)), taxed(d15, q15, once=True)]}
    for k, v in zip(K, h):
        r = out["robots"][k]["r"]; assert len(r) == len(d15), (k, len(r), len(d15)); out["tax"][k] = [float(np.prod(1 + r)), taxed(d15, r)]; print(f"   로봇 {k}: {out['tax'][k][0]:.2f} / {out['tax'][k][1]:.2f} · 전 기간 월초과 {L.pct(ps[k][0], 2)} p {ps[k][1]:.3f} · Holm {v:.3f}"); out["robots"][k]["p"] = [ps[k][0], ps[k][1], float(v)]
    m = np.r_[np.where(d15[1:] // 100 != d15[:-1] // 100)[0], len(d15) - 1]; out["curve"] = {"d": d15[m].tolist(), "QQQ": np.round(np.cumprod(1 + q15)[m], 4).tolist(), **{str(k): np.round(np.cumprod(1 + out["robots"][k].pop("r"))[m], 4).tolist() for k in K}}
    print("@@F@@" + base64.b64encode(gzip.compress(json.dumps(out, ensure_ascii=False, default=lambda x: x.item() if hasattr(x, "item") else str(x)).encode(), 9)).decode() + "@@")


if __name__ == "__main__": main()
