#!/usr/bin/env python3
"""자산운용 로봇 재설계 연구 ⑥ 테마 ETF 순환매(읽기 전용) — 순위 모델 8개 × 진입 확인 3가지 × 보유 6가지 × 노는 돈 2가지.

기준: docs/2026-12-28-asset-robot-prereg.md §5. 실제로 살 수 있는 대표 ETF 가격으로만 잰다.
사용: python tools/ar-rot.py --sig DIR(sig.pkl) --env DIR(env2.pkl) --out DIR [--jobs 4] · --selftest
"""
import argparse
import importlib.util
import json
import os
import pickle
import sys
import time
from multiprocessing import Pool

import numpy as np
import pandas as pd

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
_s = importlib.util.spec_from_file_location("arl", os.path.join(ROOT, "tools", "ar-lib.py")); L = importlib.util.module_from_spec(_s); sys.modules["arl"] = L; _s.loader.exec_module(L)
R = L.R
MODEL = {"M1": "상대강도", "M2": "기술 점수", "M3": "옵션 대용", "M4": "기술∩옵션", "M5": "실물경제 가속", "M6": "AI 종합 v2", "M7": "주도 점수", "M8": "합의"}
ENTRY = {"순위": "순위만", "추세": "추세 확인", "눌림": "눌림 반등 확인"}
HOLDS = ["5", "10", "20", "60", "추세유지", "순위교체"]
X = None


def roll(a, n, f="mean", m=None): return getattr(pd.DataFrame(a).rolling(n, min_periods=m or n), f)().to_numpy()


def rank01(a):
    """줄마다 0~1 순위(클수록 1). 값이 없으면 NaN."""
    return pd.DataFrame(a).rank(axis=1, pct=True).to_numpy()


def price_board(P, spy, need=260):
    """가격만 쓰는 하루별 표 — 60·120일 상대강도, 52주 고점 근접, 상승일 거래량 비율, 이동평균 조건."""
    C, V = P.C, P.V; r = np.vstack([np.full(C.shape[1], np.nan), C[1:] / C[:-1] - 1]); ok = P.age >= need; b = {}
    for n in (5, 20, 50, 200): b[f"ma{n}"] = roll(C, n)
    chg = lambda x, n: np.vstack([np.full((n,) + x.shape[1:], np.nan), x[n:] / x[:-n] - 1]) if x.ndim == 2 else np.r_[np.full(n, np.nan), x[n:] / x[:-n] - 1]
    b["r5"], b["rs60"], b["rs120"] = chg(C, 5), chg(C, 60) - chg(spy, 60)[:, None], chg(C, 120) - chg(spy, 120)[:, None]; b["hi"] = C / roll(C, 252, "max", 200); up = np.where(r > 0, V, 0.); s = roll(V, 20, "sum"); b["vol"] = np.where(s > 0, roll(up, 20, "sum") / np.where(s > 0, s, 1), np.nan)
    with np.errstate(invalid="ignore"):
        lead = (rank01(np.where(ok, b["rs60"], np.nan)) + rank01(np.where(ok, b["rs120"], np.nan)) + rank01(np.where(ok, b["hi"], np.nan)) + rank01(np.where(ok, b["vol"], np.nan))) / 4; b["M7"] = np.where(ok & (C > b["ma200"]), lead, np.nan); b["M1p"] = np.where(ok, b["rs120"], np.nan)
        b["추세"] = (C > b["ma20"]) & (C > b["ma5"]) & (b["r5"] > 0); u5 = C > b["ma5"]; two = u5 & np.vstack([np.zeros((1, C.shape[1]), bool), u5[:-1]]) & ~np.vstack([np.zeros((2, C.shape[1]), bool), u5[:-2]]); b["눌림"] = two & (roll((C < b["ma20"]).astype(float), 10, "max") > 0)
    b["순위"] = np.ones(C.shape, bool); b["ok"] = ok; return b


def weeks(d):
    """주 마지막 거래일 번호. 마지막 주는 자료가 금요일까지 있을 때만."""
    t = pd.DatetimeIndex([pd.Timestamp(year=x // 10000, month=x // 100 % 100, day=x % 100) for x in d]); k = t.isocalendar(); y = (k["year"] * 100 + k["week"]).to_numpy(); return np.where(np.r_[y[1:] != y[:-1], False])[0]


def load(sig, env, cut=None):
    raw = pickle.load(open(os.path.join(sig, "sig.pkl"), "rb"))["raw"]; E = pickle.load(open(os.path.join(env, "env2.pkl"), "rb")); one = lambda x: x if isinstance(x, str) else (x[0] if x else None)
    etf = {k: one(v) for k, v in E["etf"].items()}; F = {}; keys = [k for k in E["keys"] if etf.get(k) in raw]
    for t in {etf[k] for k in keys} | {"QQQ", "SPY", "QLD", "TQQQ", "SOXX"}: F[t] = L.clean(L.frame(raw[t]))[0]
    if cut: F = {t: f[f.index <= cut] for t, f in F.items()}
    irx = L.frame(raw["^IRX"])["Close"]; cal = F["QQQ"].index.to_numpy(); names = sorted({etf[k] for k in keys}); P = L.Panel({t: F[t] for t in names}, cal); M = L.Panel({t: F[t] for t in ("QQQ", "SPY", "QLD", "TQQQ")}, cal)
    b = price_board(P, M.C[:, 1]); wk = weeks(cal); pos = {int(x.replace("-", "")): i for i, x in enumerate(E["dates"])}; T, N = P.C.shape; S = {m: np.full((T, N), np.nan) for m in MODEL}; col = [P.ix[etf[k]] for k in keys]; ki = [E["keys"].index(k) for k in keys]
    ai = {int(k.replace("-", "")): v for k, v in E["ai"].items()}; yw = lambda x: tuple(pd.Timestamp(str(x)).isocalendar())[:2]; ew = {yw(x): i for x, i in pos.items()}; aw = {yw(x): v for x, v in ai.items()}
    for t in wk:
        i = ew.get(yw(cal[t]))
        if i is None or pd.Timestamp(E["dates"][i]) > pd.Timestamp(str(cal[t])): continue               # 그 주의 점수 날짜가 판단일보다 뒤면 쓰지 않는다
        def put(m, v):
            for j, x in zip(col, v):
                if np.isfinite(x) and b["ok"][t, j]: S[m][t, j] = np.nanmax([S[m][t, j], x])                # 같은 ETF를 대표로 쓰는 테마가 둘이면 높은 쪽
        g = {k: E["S"][k][i][ki] for k in ("MOM", "TECH_F", "OPT_F")}; put("M1", g["MOM"]); put("M2", g["TECH_F"]); put("M3", g["OPT_F"]); a, o = (np.where(np.isfinite(v), pd.Series(v).rank(pct=True), np.nan) for v in (g["TECH_F"], g["OPT_F"]))
        put("M4", np.where((a > 2 / 3) & (o > 2 / 3), (a + o) / 2, np.nan)); e = E["F"]["E_acc"][i][ki]; put("M5", np.where(e > 0, e, np.nan)); p = aw.get(yw(cal[t]))
        if p: put("M6", np.array([E["S"]["ENS2"][i][E["keys"].index(k)] if k in p else np.nan for k in keys]))
    S["M7"] = b["M7"]; th = lambda x: np.nan_to_num(rank01(x)) > 2 / 3; cnt = sum(th(S[m]).astype(float) for m in ("M2", "M3", "M5", "M6", "M7")); S["M8"] = np.where((cnt >= 2) & b["ok"], cnt + np.nan_to_num(b["M7"]), np.nan)
    qq = M.C[:, 0]; cash = L.cash_rate(irx.reindex(cal).ffill().to_numpy(float)); return {"P": P, "M": M, "S": S, "b": b, "wk": wk, "g": L.levels(qq), "cash": cash, "names": names, "theme": {n: [E["name"][k] for k in keys if etf[k] == n] for n in names}, "first": {m: int(cal[np.argmax(np.isfinite(S[m]).any(1))]) for m in S}, "cal": cal, "E": E, "t0": int(np.searchsorted(cal, 20140601))}


def plan(X, m, en, hold, K, off=0, S=None, only=None):
    """{판단일: 목표 비중}. only = 이 국면(전날 종가)일 때만 새로 산다."""
    s = X["S"][m] if S is None else S; b, wk = X["b"], X["wk"]; N = s.shape[1]; W = {}; cur = []
    def order(t): v = np.where(np.isfinite(s[t]), s[t], -np.inf); j = np.argsort(-v, kind="stable"); return [int(i) for i in j if np.isfinite(v[i])]
    def vec(c): w = np.zeros(N); w[c] = 1 / K; return w
    if hold.isdigit():
        k = int(hold) // 5
        for q, t in enumerate(wk):
            if q % k != off: continue
            c = [j for j in order(t)[:K] if b[en][t, j]]; W[t] = vec(c)
        return W
    for t in wk:
        o = order(t); keep = [j for j in cur if (X["P"].C[t, j] > b["ma50"][t, j] if hold == "추세유지" else j in o[:2 * K])]; new = keep + [j for j in o[:K] if j not in keep and b[en][t, j]][:K - len(keep)]
        if set(new) != set(cur): W[t] = vec(new); cur = new
    return W


def sleeves(X, cfgs):
    """시작 주를 바꾼 계좌들의 평균 → 설정마다 (밤·낮 수익, 투자 비중, 매매 수, 계좌별 하루 수익). cfgs = [(모델, 진입, 보유, 종목 수, 노는 돈, 점수표)]"""
    I = {"QQQ": (X["M"].on[:, 0], X["M"].id[:, 0], True), "현금": (X["cash"], np.zeros(len(X["cal"])), False)}; Ws, ids, own = [], [], []
    for q, (m, en, h, K, i, S) in enumerate(cfgs):
        for off in range(int(h) // 5 if h.isdigit() else 1): Ws.append({t: w for t, w in plan(X, m, en, h, K, off, S).items() if t >= X["t0"]}); ids.append(I[i]); own.append(q)
    on, dy, inv, n = L.baskets(X["P"], Ws, ids, t0=X["t0"]); own = np.array(own); out = []
    for q in range(len(cfgs)): k = own == q; out.append((on[k].mean(0), dy[k].mean(0), inv[k].mean(0), float(n[k].mean()), (1 + on[k]) * (1 + dy[k]) - 1))
    return out


def sleeve(X, m, en, hold, K=3, idle="QQQ", S=None): return sleeves(X, [(m, en, hold, K, idle, S)])[0]


def bullonly(X, on, dy, inv=None, idle="QQQ"):
    """전날 종가가 강세 판정일 때만 테마, 나머지는 QQQ. 바꾸는 날 시가에 '실제로 바뀌는 몫'만큼만 비용(테마 몫 + 줄거나 느는 QQQ 몫)."""
    s = np.r_[0, X["g"][:-1]] == 4; o = np.r_[False, s[:-1]]; qo, qd = X["M"].on[:, 0], X["M"].id[:, 0]; w = np.ones(len(s)) if inv is None else np.where(s, inv, np.r_[0, inv[:-1]]); f = 2 * w if idle == "QQQ" else 1 + w; return np.where(o, on, qo), (1 + np.where(s, dy, qd)) * np.where(s != o, 1 - f * L.C_ETF, 1.) - 1


def part(z, idle): """순환매 계좌 → 국면 부품(몫까지)."""; return z[0], z[1], "테마", (1 - z[2] if idle == "QQQ" else np.zeros(len(z[2]))), (np.zeros(len(z[2])) if idle == "QQQ" else 1 - z[2])


def score(X, on, dy, sp, bull=False, inv=None, idle="QQQ"):
    d, q = X["cal"], L.tot(X["M"].on[:, 0], X["M"].id[:, 0]); k = L.cut(d, sp); r = L.tot(*(bullonly(X, on, dy, inv, idle) if bull else (on, dy)))
    n, m, p = L.excess(d[k], r[k], q[k]); s = L.stat(r[k], X["cash"][k]); t = L.stat(q[k], X["cash"][k]); return {"연": s["연"], "낙폭": s["낙폭"], "샤프": s["샤프"], "초과": s["연"] - t["연"], "월초과": m, "p": p, "QQQ": t["연"], "QQQ낙폭": t["낙폭"]}


def job(cs):
    d = X["cal"]; res = []
    for c, (on, dy, inv, n, A) in zip(cs, sleeves(X, [(*c, None) for c in cs])):
        o = {"c": c, "inv": {k: float(inv[L.cut(d, sp)].mean()) for k, sp in SP.items()}, "n": n / (len(d) - X["t0"]) * 252}
        for k, sp in SP.items(): o[k] = score(X, on, dy, sp); o[k + "강세"] = score(X, on, dy, sp, True, inv, c[4]); w = L.cut(d, sp); z = [L.cagr(a[w]) for a in A]; o[k]["흩어짐"] = [min(z), max(z)]
        res.append(o)
    return res


def rnd(seeds):
    """아무 테마나 고르는 로봇 — 같은 엔진, 같은 비용."""
    C = []
    for s in seeds: g = np.random.default_rng(s); S = np.where(X["b"]["ok"], g.random(X["P"].C.shape), np.nan); C += [(None, "순위", h, 3, "QQQ", S) for h in ("5", "20", "60")]
    o = []
    for z in sleeves(X, C): o.append([score(X, z[0], z[1], SP[k], b, z[2])["월초과"] for k in SP for b in (False, True)] + [score(X, z[0], z[1], SP[k], True, z[2])["p"] for k in SP])
    return [o[i:i + 3] for i in range(0, len(o), 3)]


SP = {k: L.SPAN[k] for k in ("①", "②")}


def init(x):
    global X
    X = x


def tval(o): m, p = o["월초과"], o["p"]; return 0. if not np.isfinite(m) else np.sign(m) * -np.log10(max(p, 1e-12))


def selftest():
    cal = np.array([L.n8(x) for x in pd.bdate_range("2020-01-01", periods=30)]); f = lambda c, o=None: pd.DataFrame({"Open": o if o is not None else np.r_[c[0], c[:-1]], "High": c, "Low": c, "Close": c, "Volume": 1.}, index=cal).astype(float)
    a = np.full(30, 100.); a[11:] = 110; b = np.full(30, 100.); P = L.Panel({"A": f(a), "B": f(b)}, cal); on, dy, inv, n = L.basket(P, {9: np.array([.5, 0.]), 15: np.array([0., .5])}, (np.zeros(30), np.zeros(30), False), .001); v = np.prod(1 + L.tot(on, dy))
    e = (1 - .5 * .001) * (.5 * 1.1 + .5); w = .55 / 1.05; e *= 1 - (w + .5) * .001; assert abs(v - e) < 1e-9, (v, e); assert n == 3
    g = np.array([0] * 5 + [4] * 10 + [1] * 15); p = {4: (np.full(30, .01), np.zeros(30), "a"), 1: (np.zeros(30), np.full(30, .02), "b")}; on, dy, sw, use = L.splice(g, p, 0.); assert sw == 1 and abs(on[6] - 0.01) < 1e-12 + .01 and abs(on[15] - .01) < 1e-12 and abs(dy[15]) < 1e-12 and abs(on[16] - .01) < 1e-12 + .01, (on, dy)
    assert use[15] == 4 and use[16] == 1 and abs(dy[16] - .02) < 1e-12 and on[17] == 0                       # 15일 종가에 약세 판정 → 16일 밤은 옛 자산, 시가부터 새 자산
    Y = {"g": g, "M": type("M", (), {"on": np.full((30, 1), .003), "id": np.full((30, 1), .004)})()}; o1, d1 = bullonly(Y, np.full(30, .01), np.full(30, .02)); o2, d2, _, _ = L.splice(np.where(g == 0, 1, g), {4: (np.full(30, .01), np.full(30, .02), "t"), 1: (np.full(30, .003), np.full(30, .004), "q")}); assert np.abs(o1[2:] - o2[2:]).max() < 1e-12 and np.abs(d1[2:] - d2[2:]).max() < 1e-12
    v = np.linspace(0, 1, 30); Q = (np.full(30, .003), np.full(30, .004), "QQQ"); N = np.where(g == 0, 1, g)
    for i in ("QQQ", "현금"): o1, d1 = bullonly(Y, np.full(30, .01), np.full(30, .02), v, i); o2, d2, _, _ = L.splice(N, {4: part((np.full(30, .01), np.full(30, .02), v), i), 1: Q}); assert max(np.abs(o1[2:] - o2[2:]).max(), np.abs(d1[2:] - d2[2:]).max()) < 1e-12
    o1, d1 = bullonly(Y, Q[0], Q[1], np.zeros(30)); assert np.abs((1 + d1) - 1.004).max() < 1e-12                      # QQQ만 들고 있던 계좌는 국면이 바뀌어도 비용이 없다
    c = L.splice(N, {4: Q, 1: (np.zeros(30), np.zeros(30), "현금")}); assert abs(c[1][16] - ((1 - L.C_ETF) - 1)) < 1e-12                  # QQQ → 현금은 파는 비용 한 번
    r = np.random.default_rng(0); Ws = [{int(t): r.dirichlet([1, 1, 1])[:2] for t in r.choice(28, 6, replace=False)} for _ in range(9)]; ids = [(r.normal(0, .01, 30), r.normal(0, .01, 30), bool(i % 2)) for i in range(9)]; Z = L.baskets(P, Ws, ids)
    for i in range(9): z = L.basket(P, Ws[i], ids[i]); assert max(np.abs(Z[k][i] - z[k]).max() for k in range(3)) < 1e-12 and Z[3][i] == z[3]
    print("[시험 3] 묶음 비용·국면 교체 손계산 통과")


def main():
    global X
    ap = argparse.ArgumentParser(); ap.add_argument("--sig"); ap.add_argument("--env"); ap.add_argument("--out", default="/tmp/arrot"); ap.add_argument("--jobs", type=int, default=4); ap.add_argument("--selftest", action="store_true"); a = ap.parse_args(); selftest()
    if a.selftest: return
    t0 = time.time(); os.makedirs(a.out, exist_ok=True); X = load(a.sig, a.env); d = X["cal"]; print("테마 ETF", len(X["names"]), "· 점수 첫 날", X["first"]); Y = load(a.sig, a.env, 20210630); w = [t for t in Y["wk"] if Y["cal"][t] <= 20210601]; df = {m: int((np.nan_to_num(X["S"][m][w], nan=-9) != np.nan_to_num(Y["S"][m][w], nan=-9)).sum()) for m in MODEL}; print("[시험 1] 뒤를 잘라도 순위가 같은가 — 다른 칸", df, "통과" if not any(df.values()) else "실패")
    g = np.r_[0, X["g"][:-1]]; q = L.tot(X["M"].on[:, 0], X["M"].id[:, 0])
    for k, sp in SP.items(): w = L.cut(d, sp); print(f"[QQQ {k}] 연 {L.pct(L.cagr(q[w]))} 낙폭 {L.pct(L.mdd(q[w]))} · 국면별 날/연환산/몫 " + " ".join(f"{L.NAME[z]} {np.mean(g[w] == z):.0%}/{L.pct(np.log1p(q[w])[g[w] == z].mean() * 252)}/{np.log1p(q[w])[g[w] == z].sum() / np.log1p(q[w]).sum():.0%}" for z in (4, 3, 2, 1)))
    C = [(m, en, h, K, i) for m in MODEL for en in ENTRY for h in HOLDS for K in (1, 3, 5) for i in ("QQQ", "현금")]
    with Pool(a.jobs, initializer=init, initargs=(X,)) as po: Z = {o["c"]: o for x in po.imap_unordered(job, [C[i::24] for i in range(24)], 1) for o in x}; U = [u for x in po.map(rnd, [range(i, i + 10) for i in range(0, 200, 10)], 1) for u in x]
    print(f"계좌 {len(Z)}개 · {time.time() - t0:.0f}초")
    for bull in ("강세", ""):
        print(f"\n■ {'강세장에서만 테마(나머지는 QQQ)' if bull else '항상 테마'} — 연 수익의 QQQ 대비 초과 ①/② (3종목 · 노는 돈 QQQ)")
        for m in MODEL:
            for en in ENTRY: print(f"  {MODEL[m]:9s} {ENTRY[en]:9s} " + " ".join(f"{h}:{L.pct(Z[(m, en, h, 3, 'QQQ')]['①' + bull]['초과'])}/{L.pct(Z[(m, en, h, 3, 'QQQ')]['②' + bull]['초과'])}" for h in HOLDS))
    A = np.array(U, float); print("\n[아무 테마나 3개] 월 초과(①·①강세·②·②강세) 평균", {h: np.round(A[:, i, :4].mean(0) * 100, 3).tolist() for i, h in enumerate(("5", "20", "60"))}, "95%선", {h: np.round(np.percentile(A[:, i, :4], 95, 0) * 100, 3).tolist() for i, h in enumerate(("5", "20", "60"))}); print("[시험 5] 아무 규칙이 두 기간 모두 QQQ를 이기고 합쳐 유의한 비율", round(float(np.mean((A[:, :, 1] > 0) & (A[:, :, 3] > 0) & (A[:, :, 4] < .05) & (A[:, :, 5] < .05))), 4))
    out = {}
    for bull in ("강세", ""):                       # 고르기: ①에서만, 이웃(종목 수·보유)과 평균
        for en in ("순위", "확인"):
            best = []
            for (m, e, h, K, i), o in Z.items():
                if K != 3 or (en == "순위") != (e == "순위"): continue
                nb = [(m, e, h, 1, i), (m, e, h, 5, i), (m, e, h, 3, i)] + ([(m, e, HOLDS[j], 3, i) for j in (HOLDS.index(h) - 1, HOLDS.index(h) + 1) if 0 <= j < 4] if h.isdigit() else []); best.append((float(np.mean([tval(Z[c]["①" + bull]) for c in nb])), (m, e, h, K, i), [Z[c]["②" + bull]["초과"] for c in nb]))
            best.sort(key=lambda x: -x[0]); print(f"\n▶ {'강세장 전용' if bull else '항상'} · {'순위만' if en == '순위' else '기술적 확인까지'} — ① 상위 5개와 ② 결과")
            for s, c, nb in best[:5]:
                o = Z[c]; u, v = o["①" + bull], o["②" + bull]; print(f"   {MODEL[c[0]]}·{ENTRY[c[1]]}·{c[2]}·{c[3]}종목·노는 돈 {c[4]} | ① 연 {L.pct(u['연'])}(초과 {L.pct(u['초과'])}, p {u['p']:.2f}) 낙폭 {L.pct(u['낙폭'])} 샤프 {u['샤프']:.2f} → ② 연 {L.pct(v['연'])}(초과 {L.pct(v['초과'])}, p {v['p']:.2f}) 낙폭 {L.pct(v['낙폭'])} 샤프 {v['샤프']:.2f} · 투자 {o['inv']['①']:.0%}/{o['inv']['②']:.0%} · 한 해 {o['n']:.0f}회 · ② 이웃 초과 " + " ".join(L.pct(x) for x in nb))
            out[("강세" if bull else "항상") + "|" + en] = [[s, list(c)] for s, c, _ in best[:5]]
    b2 = sum(o["①강세"]["초과"] > 0 for o in Z.values()), sum(o["②강세"]["초과"] > 0 for o in Z.values()), sum(o["①강세"]["초과"] > 0 and o["②강세"]["초과"] > 0 for o in Z.values()); print("\n강세 전용 계좌 가운데 QQQ보다 나은 수 ①/②/둘 다", b2, "/", len(Z))
    json.dump({"pick": out, "cells": [{**{k: v for k, v in o.items() if k != "c"}, "c": list(o["c"])} for o in Z.values()]}, open(os.path.join(a.out, "rot.json"), "w"), ensure_ascii=False, default=float); print(f"{time.time() - t0:.0f}초")


if __name__ == "__main__": main()
