#!/usr/bin/env python3
"""ETF 시장 전환형 로봇 3종 연구(읽기 전용) — 스위치봇(SCHD↔QLD) · 반등이(TQQQ) · 균형이.

기준: docs/2026-12-28-etf-switch-robot-prereg.md. 판단은 그날 종가까지, 실행은 다음 거래일 시가. 저장소 파일은 쓰지 않는다.
사용: python tools/es-switch.py --rot DIR(sig.pkl,env2.pkl) --us DIR(us.pkl) --out /tmp/es · --selftest
"""
import argparse, base64, gzip, importlib.util, json, os, pickle, sys
import numpy as np, pandas as pd

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
def mod(n, f): sp = importlib.util.spec_from_file_location(n, os.path.join(ROOT, "tools", f)); m = importlib.util.module_from_spec(sp); sys.modules[n] = m; sp.loader.exec_module(m); return m
L = mod("arl", "ar-lib.py"); R = L.R
SPAN = {"①": (20120101, 20181231), "②": (20190101, 20261224)}; SYN = (20060703, 20111231)
AS = ["SCHD", "QLD", "TQQQ", "QQQ"]; FEE = {"SCHD": L.C_ETF, "QLD": L.C_LEV, "TQQQ": L.C_LEV, "QQQ": L.C_ETF}; SEED = 1e7; FREE = 2.5e6; TAX = .22
TECH = set("ai_semi semi_equip hbm ai_infra datacenter optical network bigtech software quantum cyber robotics autonomous humanoid".split()); DEF = set("healthcare financials staples utilities reit".split())
RULE = ["추세", "상대강도", "주도 테마", "핵심 순위", "다수결", "비례"]; STEP = [.25, .5, .75, 1.]
ENT = ["강한다중", "강한다중+회복", "VXN 꺾임+5일선", "VXN 꺾임+시장 폭", "근거 2개↑", "근거 3개↑", "공포 지속"]; HD = [1, 3, 5, 7, 10, 20]; EX = ["없음", "+3%", "+5%", "+7%", "저항 절반", "추세 훼손"]; WT = [.05, .1, .2, .3]


# ── 계좌 ─────────────────────────────────────────────
def account(P, cash, t0, t1, first, target, trades=(), w=0., idle=None, tax=False, seed=SEED, fee=1., note=None):
    """target(t, 지금 비중) → t일 시가에 맞출 {자산: 비중} 또는 None(그대로). trades = TQQQ 매매(살 때 기본 자산에서 비례로 뺀다). 빈 돈은 idle(없으면 단기국채 이자).
    tax면 해마다 실현이익 250만 원 넘는 몫의 22%를 이듬해 첫 거래일에 낸다."""
    J = {a: P.ix[a] for a in AS if a in P.ix}; v = {a: 0. for a in J}; b = {a: 0. for a in J}; c = float(seed); n = t1 - t0; eq, sh, log = np.zeros(n), np.zeros((n, len(AS) + 1)), []; real, cost, pend, held, back = 0., 0., 0., None, 0.; by = {x["t"]: x for x in trades}
    def sell(a, x, t, why):
        nonlocal c, real, cost
        x = min(x, v[a]);
        if x <= 1: return 0.
        f = (FEE[a] * fee + (L.SEC if fee else 0)) * x; k = x / v[a]; g = x - f - b[a] * k; real += g; cost += f; b[a] *= 1 - k; v[a] -= x; c += x - f; log.append((t, a, "매도", x, P.O[t, J[a]], g, why)); return x - f
    def buy(a, x, t, why):
        nonlocal c, cost
        x = min(x, c)
        if x <= 1: return
        f = FEE[a] * fee * x / (1 + FEE[a] * fee); v[a] += x - f; b[a] += x; c -= x; cost += f; log.append((t, a, "매수", x, P.O[t, J[a]], None, why))
    for i, t in enumerate(range(t0, t1)):
        if i:
            for a in J: v[a] *= 1 + P.on[t, J[a]]
            c *= 1 + cash[t]
            if tax and pend and P.d[t] // 10000 != P.d[t - 1] // 10000: pass
        if i and P.d[t] // 10000 != P.d[t - 1] // 10000:
            if tax and real > FREE:
                y = (real - FREE) * TAX
                if c < y:
                    s0 = sum(v.values()); [sell(a, (y - c) * v[a] / s0 * 1.004, t, "세금 낼 돈") for a in J if v[a] > 0]
                c -= min(y, c); pend += y
            real = 0.
        hv = held["v"] if held else 0.
        tot = sum(v.values()) + c + hv; tg = target(t, {a: v[a] / max(tot - hv, 1) for a in J}); why = note(t) if note else ""
        if tg is not None:
            m = tot - hv
            for a in J:
                d = tg.get(a, 0.) * m - v[a]
                if d < -.002 * m: sell(a, -d, t, why)
            for a in sorted(J, key=lambda a: -tg.get(a, 0.)):
                d = tg.get(a, 0.) * m - v[a]
                if d > .002 * m: buy(a, d, t, why)
        elif back > 1 and (idle or any(v.values())):                                        # 판 돈은 기본 자산으로 되돌린다
            s0 = sum(v.values()); x = min(back, c)
            if s0 > 1: [buy(a, x * v[a] / s0, t, "판 돈 되돌리기") for a in list(J) if v[a] > 0]
        back = 0.
        x = by.get(t)
        if x and held is None and w:
            a0 = w * tot; need = a0 - c; s0 = sum(v.values())
            if need > 0 and s0 > 0: [sell(a, need * v[a] / s0 * 1.0015, t, "TQQQ 살 돈") for a in list(J) if v[a] > 0]
            a0 = min(a0, c); c -= a0; held = {"x": x, "a": a0, "v": a0, "k": 0, "g": 0.}; cost += a0 * L.C_LEV * fee; log.append((t, "TQQQ", "매수", a0, P.O[t, J["TQQQ"]], None, x["tag"]))
        for a in J: v[a] *= 1 + P.id[t, J[a]]
        if held:
            q = held["x"]["path"][held["k"]]; g = q[0] * held["a"]; c += g; back += g; held["g"] += g; held["v"] = q[1] * held["a"]; held["k"] += 1
            if held["k"] >= len(held["x"]["path"]): r0 = held["g"] - held["a"]; real += r0; cost += held["a"] * L.C_LEV * fee; log.append((t, "TQQQ", "매도", held["g"], held["x"]["out"], r0, held["x"]["why"])); held = None
        hv = held["v"] if held else 0.; eq[i] = sum(v.values()) + c + hv; sh[i] = [v.get(a, 0.) / eq[i] for a in AS] + [hv / eq[i]]
        assert c > -1e-3 * eq[i], "현금 음수"
    if tax: eq[-1] -= max(0., real + sum(v[a] * (1 - FEE[a]) - b[a] for a in J) - FREE) * TAX                       # 끝에 모두 팔았다고 보고 세금
    r = np.r_[eq[0] / seed - 1, eq[1:] / eq[:-1] - 1]; return {"eq": eq, "r": r, "sh": sh, "log": log, "cost": cost, "tax": pend}


def card(d, r, q, z):
    """기간 성적(지수 q, 단기금리 z와 비교)."""
    a, b = L.stat(r, z), L.stat(q, z); n, m, p = L.excess(d, r, q); k = lambda x, w: float(np.prod(1 + x[-w:]) - 1); _, i = np.unique(d // 100, return_inverse=True); y = np.bincount(i, np.log1p(r)) - np.bincount(i, np.log1p(q)); return {**a, "QQQ연": b["연"], "QQQ낙폭": b["낙폭"], "초과": a["연"] - b["연"], "월초과": m, "p": p, "이긴달": float((y > 0).mean()), "최근": {str(w): (k(r, w), k(r, w) - k(q, w)) for w in (5, 10, 20)}}


# ── 신호 ─────────────────────────────────────────────
def roll3(x): return pd.Series(np.asarray(x, float)).rolling(3, min_periods=1).max().to_numpy() > 0


def signals(P, F, vx, br, strong, ai, wk):
    """모두 그날 종가까지. → 스위치 표(날 × 4, nan = 자료 없음), 반등이 진입 7가지."""
    T = len(P.d); q = P.C[:, P.ix["QQQ"]]; ma = lambda x, n: pd.Series(x).rolling(n).mean().to_numpy(); V = np.full((T, 4), np.nan)
    with np.errstate(invalid="ignore"):
        m = ma(q, 200); V[:, 0] = np.where(np.isfinite(m), q > m, np.nan); s = q / P.C[:, P.ix["SCHD"]]; m = ma(s, 60); V[:, 1] = np.where(np.isfinite(m), s > m, np.nan); r = lambda t: F.C[:, F.ix[t]] / np.r_[np.full(20, np.nan), F.C[:-20, F.ix[t]]] - 1
        a, b = np.nanmean([r(t) for t in ("XLK", "SMH")], 0), np.nanmean([r(t) for t in ("XLF", "XLP", "XLU", "XLV")], 0); V[:, 2] = np.where(np.isfinite(a) & np.isfinite(b), a > b, np.nan)
        for t, x in ai.items(): V[t, 3] = np.nan if x is None else x
        pv = np.r_[np.nan, vx[:-1]]; A = strong; Vx = (vx >= 28) & (vx < pv); n = np.zeros(T, int)
        for i in range(1, T): n[i] = n[i - 1] + 1 if q[i] < q[i - 1] else 0
        D = n >= 3; lo = pd.Series(br).rolling(5, min_periods=1).min().to_numpy(); B = (lo < 30) & (br - np.r_[np.nan, br[:-1]] >= 5); m5 = ma(q, 5); C = (q > m5) & (np.r_[np.nan, q[:-1]] <= np.r_[np.nan, m5[:-1]])
        a3, v3, d3, b3, c3 = (roll3(x) for x in (A, Vx, D, B, C)); fear = (vx >= 28) | (br < 30) | a3; k = a3 * 1 + v3 + d3 + b3 + c3; up = v3 | b3 | c3
    E = {"강한다중": A, "강한다중+회복": a3 & up, "VXN 꺾임+5일선": v3 & c3 & fear, "VXN 꺾임+시장 폭": v3 & b3 & fear, "근거 2개↑": (k >= 2) & fear, "근거 3개↑": (k >= 3) & fear, "공포 지속": fear & ~up}
    return V, {n: np.asarray(x, bool) for n, x in E.items()}, {"강한다중": a3, "VXN 꺾임": v3, "3일 연속 하락": d3, "시장 폭 회복": b3, "5일선 회복": c3, "공포": fear, "반등 시작": fear & up}


def aim(rule, v, old):
    """표 → QLD 목표 비중(0~1). 판단할 자료가 없으면 그대로."""
    if rule in RULE[:4]: x = v[RULE.index(rule)]; return old if not np.isfinite(x) else float(x)
    k = v[np.isfinite(v)]
    if len(k) < 3: return old
    s = k.mean()
    if rule == "비례": return float(s)
    return 1. if s >= (.75 if len(k) == 4 else .6) else 0. if s <= (.25 if len(k) == 4 else .34) else old


def switcher(V, wk, rule, step, lo=0., hi=1.):
    """주 마지막 거래일에 판단 → 다음 날 시가. 한 번에 step씩만 옮긴다."""
    W = set(int(x) for x in wk); st = {"want": .5, "cur": .5, "go": False}
    def f(t, now):
        if not st["go"]: st["go"] = True; st["want"] = aim(rule, V[t - 1], .5); st["cur"] = lo + (hi - lo) * .5; return {"QLD": st["cur"], "SCHD": 1 - st["cur"]}
        if t - 1 not in W: return None
        st["want"] = aim(rule, V[t - 1], st["want"]); g = lo + (hi - lo) * st["want"]; x = now.get("QLD", 0.); z = now.get("QLD", 0.) + now.get("SCHD", 0.); x = x / z if z > 0 else .5
        if abs(g - x) < .02: return None
        x = x + np.clip(g - x, -step, step); return {"QLD": x, "SCHD": 1 - x}
    return f


def fixed(ws, q=None):
    """처음에 사고 들고 있기. q = 분기 첫날 번호 모음이면 그날 다시 맞춘다."""
    st = {"go": False}
    def f(t, now):
        if not st["go"]: st["go"] = True; return dict(ws)
        return dict(ws) if q is not None and t in q else None
    return f


# ── TQQQ 매매 ───────────────────────────────────────────
def deals(P, e, h, x, t1):
    """e일 종가 신호 → 다음 날 시가 매수. 산 돈 1원 기준 하루별 [들어온 돈, 평가액]. 겹치면 앞 매매가 끝난 뒤만. 자료 끝을 넘으면 뺀다."""
    j, q = P.ix["TQQQ"], P.ix["QQQ"]; O, H, Lo, C = P.O[:, j], P.H[:, j], P.L[:, j], P.C[:, j]; hi20 = pd.Series(P.H[:, q]).rolling(20).max().to_numpy(); cb, cs = L.C_LEV, L.C_LEV + L.SEC; out, last = [], -1
    for t in np.where(e)[0]:
        if t < last or t + 1 + h >= t1: continue
        b = t + 1; p = O[b]; k = p * (1 + cb); tp = p * (1 + {"+3%": .03, "+5%": .05, "+7%": .07}[x]) if x[0] == "+" else np.inf; hf = np.inf
        if x == "저항 절반": g = hi20[t] * .997 / P.O[b, q] - 1; hf = p * (1 + 3 * g) if g > .0017 else np.inf
        fr, path, got, why, px, i, brk = 1., [], 0., "보유 기간 끝", np.nan, b, False
        while True:
            g = 0.
            if brk: g = fr * O[i] * (1 - cs) / k; px, fr, why = O[i], 0., "산 날 저가 아래로 마감"
            elif H[i] > tp * (1 + L.SUB): z = max(tp, O[i]) if i > b else tp; g = fr * z * (1 - cs) / k; px, fr, why = z, 0., "목표가 " + x
            elif fr == 1. and H[i] > hf * (1 + L.SUB): z = max(hf, O[i]) if i > b else hf; g = .5 * z * (1 - cs) / k; fr = .5; why = "절반은 저항에서, 나머지는 기간 끝"
            if fr and i - b == h: g += fr * C[i] * (1 - cs) / k; px, fr = C[i], 0.
            path.append([float(g), float(fr * C[i] / k)]); got += g
            if fr <= 0: break
            brk = x == "추세 훼손" and C[i] < Lo[b]; i += 1
        z = P.O[b, q]; qq = (P.O[i, q] if brk or why.startswith("산 날") else P.C[i, q]) / z * (1 - 2 * L.C_ETF) - 1; tt = C[i] / p * (1 - 2 * L.C_LEV) - 1; out.append({"t": b, "x": i, "sig": int(t), "r": got - 1, "q": float(qq), "hold": float(tt), "path": path, "why": why, "out": float(px), "tag": "", "d": int(P.d[b]), "e": int(P.d[i])}); last = i
    return out


def tstat(x): x = np.asarray(x); return float(x.mean() / (x.std(ddof=1) / len(x) ** .5)) if len(x) > 2 and x.std() > 0 else np.nan


def tset(D, sp):
    y = [z for z in D if sp[0] <= z["d"] <= sp[1]]; r, q, h = (np.array([z[k] for z in y]) for k in ("r", "q", "hold")); return {"n": len(y), "r": float(r.mean()) if len(y) else np.nan, "win": float((r > 0).mean()) if len(y) else np.nan, "ex": float((r - q).mean()) if len(y) else np.nan, "beat": float((r > q).mean()) if len(y) else np.nan, "t": tstat(r - q), "hold": float(h.mean()) if len(y) else np.nan, "worst": float(r.min()) if len(y) else np.nan}


# ── 자료 ─────────────────────────────────────────────
def load(rot, us):
    S = pickle.load(open(os.path.join(rot, "sig.pkl"), "rb")); raw, sig = S["raw"], S["sig"]; E = pickle.load(open(os.path.join(rot, "env2.pkl"), "rb")); U = pickle.load(open(os.path.join(us, "us.pkl"), "rb"))["day"]
    def fr(t):
        if t in raw and t not in ("DVY", "SMH"): return L.clean(L.frame(raw[t]))[0]
        o = U[t]; f = pd.DataFrame(o["x"].astype(float), columns=["Open", "High", "Low", "Close", "Volume"], index=pd.to_datetime([str(x) for x in o["d"]])); f["Div"] = pd.Series({pd.Timestamp(str(a)): b for a, b in o["div"]}).reindex(f.index).fillna(0.); return L.clean(L.frame({"df": f}))[0]
    F = {t: fr(t) for t in ("QQQ", "SCHD", "DVY", "QLD", "TQQQ", "XLK", "SMH", "XLF", "XLP", "XLU", "XLV")}; cal = F["QQQ"].index.to_numpy(); cal = cal[(cal >= 20040101) & (cal <= 20261224)]; irx = L.frame(raw["^IRX"])["Close"].reindex(cal).ffill().to_numpy(float); cash = L.cash_rate(irx)
    P = L.Panel({t: F[t] for t in ("SCHD", "QLD", "TQQQ", "QQQ")}, cal); X = L.Panel({t: F[t] for t in ("XLK", "SMH", "XLF", "XLP", "XLU", "XLV")}, cal)
    # 합성판: SCHD 자리에 실제 DVY, 상장 전 TQQQ는 QQQ 하루 수익 3배 − 보수·빌린 돈 이자
    Y = L.Panel({"SCHD": F["DVY"], "QLD": F["QLD"], "TQQQ": F["TQQQ"], "QQQ": F["QQQ"]}, cal); q, j = Y.ix["QQQ"], Y.ix["TQQQ"]; k = int(np.searchsorted(cal, int(F["TQQQ"].index[0])))
    fee = .0095 / 252 + 2 * np.nan_to_num(irx) / 100 / 252; c = 100.
    for t in range(1, k + 1):
        o = c * (1 + 3 * Y.on[t, q]); lv = lambda A: o * (1 + 3 * (A[t, q] / Y.O[t, q] - 1)); h, l, z = lv(Y.H), lv(Y.L), lv(Y.C) * (1 - fee[t])
        if t < k: Y.O[t, j], Y.H[t, j], Y.L[t, j], Y.C[t, j] = o, h, l, z; Y.on[t, j], Y.id[t, j] = o / c - 1, z / o - 1; c = z
    if k: s = Y.C[k - 1, j] / (Y.O[k, j] / (1 + 3 * Y.on[k, q])); Y.O[k:, j] *= s; Y.H[k:, j] *= s; Y.L[k:, j] *= s; Y.C[k:, j] *= s; Y.on[k, j] = 3 * Y.on[k, q]
    vx = sig["vxn"]; vx = vx.reindex(cal).ffill().to_numpy(float); br = sig["breadth"].reindex(cal).to_numpy(float); strong = np.array([bool((sig["qt"].get(int(x)) or (0, 0))[1] > 0) for x in cal]); wk = mod("arr", "ar-rot.py").weeks(cal)
    yw = lambda x: tuple(pd.Timestamp(str(x)).isocalendar())[:2]; ew = {yw(int(x.replace("-", ""))): i for i, x in enumerate(E["dates"])}; K = E["keys"]; Z = np.asarray(E["S"]["ENS2"], float); ai = {}
    for t in wk:
        i = ew.get(yw(int(cal[t])))
        if i is None or int(E["dates"][i].replace("-", "")) > cal[t] or np.isfinite(Z[i]).sum() < 20: ai[int(t)] = None; continue
        o = np.argsort(-np.where(np.isfinite(Z[i]), Z[i], -np.inf))[:10]; a, b = sum(K[x] in TECH for x in o), sum(K[x] in DEF for x in o); ai[int(t)] = None if a == b else float(a > b)
    first = P.first; return {"P": P, "Y": Y, "X": X, "cash": cash, "vx": vx, "br": br, "strong": strong, "ai": ai, "wk": wk, "first": first, "real": {t: int(F[t].index[0]) for t in ("SCHD", "QLD", "TQQQ", "DVY")}}


def study(D, out):
    P, d, cash, first = D["P"], D["P"].d, D["cash"], D["first"]; V, E, G = signals(P, D["X"], D["vx"], D["br"], D["strong"], D["ai"], D["wk"]); at = lambda x, s="left": int(np.searchsorted(d, x, side=s)); q3 = set(np.where(first & np.isin(d // 100 % 100, (1, 4, 7, 10)))[0])
    qr = L.tot(P.on[:, P.ix["QQQ"]], P.id[:, P.ix["QQQ"]]); rng = {k: (at(sp[0]), at(sp[1], "right")) for k, sp in SPAN.items()}; res = {"실제 시작": D["real"]}
    def both(mk, **k): return {s: (lambda o: {**card(d[a:b], o["r"], np.r_[P.C[a, P.ix["QQQ"]] / P.O[a, P.ix["QQQ"]] - 1, qr[a + 1:b]], cash[a:b]), "끝": float(o["eq"][-1]), "비용": o["cost"], "매매": len(o["log"]), "o": o})(account(P, cash, a, b, first, mk(), **k)) for s, (a, b) in rng.items()}
    slim = lambda c: {s: {k: v for k, v in x.items() if k != "o"} for s, x in c.items()}
    base = {"QQQ": lambda: fixed({"QQQ": 1.}), "SCHD": lambda: fixed({"SCHD": 1.}), "QLD": lambda: fixed({"QLD": 1.}), "TQQQ": lambda: fixed({"TQQQ": 1.}), "SCHD·QLD 반반": lambda: fixed({"SCHD": .5, "QLD": .5}, q3)}; B = {n: both(f) for n, f in base.items()}; BT = {n: both(f, tax=True) for n, f in base.items()}; res["대조군"] = {n: {**slim(c), "세후": {s: BT[n][s]["끝"] for s in SPAN}} for n, c in B.items()}
    line = lambda n, c: print(f"  {n:<26}" + "  ".join(f"{s} 연 {c[s]['연']*100:6.1f}% 낙폭 {c[s]['낙폭']*100:6.1f}% 연/낙폭 {c[s]['연/낙폭']:.2f} QQQ 대비 {c[s]['초과']*100:+5.1f}%p p {c[s]['p']:.2f} 매매 {c[s]['매매']:>4} 비용 {c[s]['비용']/1e4:5.0f}만" for s in SPAN))
    print("== 대조군"); [line(n, c) for n, c in B.items()]
    # ① 스위치봇
    SW = {(r, s): both(lambda r=r, s=s: switcher(V, D["wk"], r, s)) for r in RULE for s in STEP}; print("== 스위치봇 24칸"); [line(f"{r} · {int(s*100)}%씩", c) for (r, s), c in SW.items()]; pk = max(SW, key=lambda k: SW[k]["①"]["연/낙폭"]); res["스위치봇"] = {"칸": {f"{r}|{s}": slim(c) for (r, s), c in SW.items()}, "선택": f"{pk[0]}|{pk[1]}"}
    k2 = lambda T, f: float(np.mean([f(c) for c in T.values()])); bb = B["SCHD·QLD 반반"]; ok = lambda c: c["②"]["초과"] > 0 and c["②"]["낙폭"] >= c["②"]["QQQ낙폭"] - .10 and c["②"]["연/낙폭"] > bb["②"]["연/낙폭"]
    print("  ①에서 고른 규칙:", pk, "연구 후보" if ok(SW[pk]) else "후보 아님", "· QQQ를 두 기간 모두 이긴 칸", f"{k2(SW, lambda c: all(c[s]['초과'] > 0 for s in SPAN))*100:.0f}%", "· 반반보다 연/낙폭 좋은 칸(두 기간)", f"{k2(SW, lambda c: all(c[s]['연/낙폭'] > bb[s]['연/낙폭'] for s in SPAN))*100:.0f}%")
    # ② 반등이
    T = {}
    for en in ENT:
        for h in HD:
            for x in EX: z = deals(P, E[en], h, x, len(d)); T[en, h, x] = (z, {s: tset(z, sp) for s, sp in SPAN.items()})
    print("== 반등이 252칸 — 진입별(보유 5일 · 익절 없음)")
    for en in ENT: c = T[en, 5, "없음"][1]; print(f"  {en:<14}" + "  ".join(f"{s} {c[s]['n']:>3}건 {c[s]['r']*100:+.2f}% 승률 {c[s]['win']*100:.0f}% QQQ 대비 {c[s]['ex']*100:+.2f}%p 이긴 비율 {c[s]['beat']*100:.0f}% t {c[s]['t']:.1f}" for s in SPAN))
    cand = {k: v for k, v in T.items() if v[1]["①"]["n"] >= 20 and k[0] != "공포 지속"}; rk = max(cand, key=lambda k: np.nan_to_num(cand[k][1]["①"]["t"], nan=-9)); c = T[rk][1]; print("  ①에서 고른 규칙:", rk, {s: {a: round(b, 4) for a, b in c[s].items()} for s in SPAN})
    print("  보유 기간별(고른 진입 · 고른 청산)", {h: [round(T[rk[0], h, rk[2]][1][s]["ex"] * 100, 2) for s in SPAN] for h in HD}); print("  청산별(고른 진입 · 고른 보유)", {x: [(round(T[rk[0], rk[1], x][1][s]["r"] * 100, 2), round(T[rk[0], rk[1], x][1][s]["win"] * 100)) for s in SPAN] for x in EX})
    rok = all(c[s]["ex"] > 0 for s in SPAN) and c["②"]["n"] >= 15; print("  칸 전체: 두 기간 모두 QQQ보다 나은 칸", f"{np.mean([all(v[1][s]['n'] and v[1][s]['ex'] > 0 for s in SPAN) for v in T.values()])*100:.0f}%", "·", "연구 후보" if rok else "후보 아님")
    why = lambda t: " · ".join(n for n in ("강한다중", "VXN 꺾임", "3일 연속 하락", "시장 폭 회복", "5일선 회복") if G[n][t]); tr = [{**z, "tag": why(z["sig"])} for z in T[rk][0]]
    RB = {(w, i): both(lambda i=i: fixed({"QQQ": 1.} if i else {}), trades=tr, w=w) for w in WT for i in (0, 1)}; print("== 반등이 계좌"); [line(f"{int(w*100)}% · 나머지 {'QQQ' if i else '국채'}", c) for (w, i), c in RB.items()]
    res["반등이"] = {"칸": {"|".join(map(str, k)): v[1] for k, v in T.items()}, "선택": list(rk), "후보": rok, "계좌": {f"{w}|{i}": slim(c) for (w, i), c in RB.items()}}
    # ③ 균형이
    BL = {(b, w): both((lambda: fixed({"SCHD": .5, "QLD": .5}, q3)) if b == "반반" else (lambda: switcher(V, D["wk"], pk[0], pk[1], 0., .5)), trades=tr, w=w) for b in ("반반", "전환") for w in WT}; print("== 균형이 8칸"); [line(f"{b} + TQQQ {int(w*100)}%", c) for (b, w), c in BL.items()]; bk = max(BL, key=lambda k: BL[k]["①"]["연/낙폭"]); print("  ①에서 고른 규칙:", bk, "연구 후보" if ok(BL[bk]) else "후보 아님", "· QQQ를 두 기간 모두 이긴 칸", f"{k2(BL, lambda c: all(c[s]['초과'] > 0 for s in SPAN))*100:.0f}%"); res["균형이"] = {"칸": {f"{b}|{w}": slim(c) for (b, w), c in BL.items()}, "선택": f"{bk[0]}|{bk[1]}"}
    rw = max(WT, key=lambda w: RB[w, 0]["①"]["연/낙폭"]); res["반등이"]["비중"] = rw
    mk = {"스위치봇": (lambda: switcher(V, D["wk"], *pk), {}), "반등이": (lambda: fixed({}), {"trades": tr, "w": rw}), "균형이": ((lambda: fixed({"SCHD": .5, "QLD": .5}, q3)) if bk[0] == "반반" else (lambda: switcher(V, D["wk"], pk[0], pk[1], 0., .5)), {"trades": tr, "w": bk[1]})}
    ps = {}; print("== 고른 세 로봇(1,000만 원)")
    for n, (f, k) in mk.items():
        o, t = both(f, **k), both(f, tax=True, **k); a, b = rng["①"][0], rng["②"][1]; w = account(P, cash, a, b, first, f(), **k); wt = account(P, cash, a, b, first, f(), tax=True, **k); y = card(d[a:b], w["r"], np.r_[P.C[a, P.ix["QQQ"]] / P.O[a, P.ix["QQQ"]] - 1, qr[a + 1:b]], cash[a:b]); ps[n] = o["②"]["p"]; m = [x[5] for x in w["log"] if x[2] == "매도" and x[5] is not None]
        line(n, o); print(f"     세후 끝 금액 ① {t['①']['끝']/1e4:.0f}만 ② {t['②']['끝']/1e4:.0f}만 · 이긴 달 {o['②']['이긴달']*100:.0f}% · 판 매매 승률 {np.mean(np.array(m) > 0)*100:.0f}% ({len(m)}번) · 최근 5/10/20일 " + " ".join(f"{v[0]*100:+.1f}%({v[1]*100:+.1f})" for v in o["②"]["최근"].values()))
        res[n]["고른 것"] = {"기간별": slim(o), "세후": {s: t[s]["끝"] for s in SPAN}, "전체": {**y, "끝": float(w["eq"][-1]), "세후": float(wt["eq"][-1]), "비용": w["cost"], "매도승률": float(np.mean(np.array(m) > 0)) if m else None, "매도": len(m)}}
        # 화면용: 주마다 자산 + 최근 매매
        i = np.r_[np.arange(0, b - a, 5), b - a - 1]; res[n]["곡선"] = {"d": d[a:b][i].tolist(), "v": np.round(w["eq"][i] / 1e4, 1).tolist()}; res[n]["기록"] = [[int(d[x[0]]), x[1], x[2], round(x[3]), round(float(x[4]), 2), None if x[5] is None else round(x[5]), x[6]] for x in w["log"][-160:]]; res[n]["지금"] = dict(zip(AS + ["TQQQ 단타"], np.round(w["sh"][-1], 4).tolist()))
    # 화면용(결과에는 영향 없음): 세금을 해마다 낸 계좌의 매매 전부 + 바꾼 까닭(20일 수익 평균: 기술 / 배당·방어)
    F = D["X"]; g20 = lambda t: F.C[:, F.ix[t]] / np.r_[np.full(20, np.nan), F.C[:-20, F.ix[t]]] - 1; ga, gb = np.nanmean([g20(t) for t in ("XLK", "SMH")], 0), np.nanmean([g20(t) for t in ("XLF", "XLP", "XLU", "XLV")], 0); a, b = rng["①"][0], rng["②"][1]; i = np.r_[np.arange(0, b - a, 5), b - a - 1]
    for n, (f, k) in mk.items():
        wt = account(P, cash, a, b, first, f(), tax=True, note=None if n == "반등이" else (lambda t: f"{ga[t - 1]:.4f}|{gb[t - 1]:.4f}"), **k); assert abs(wt["eq"][-1] - res[n]["고른 것"]["전체"]["세후"]) < 1
        res[n]["세후"] = {"기록": [[int(d[x[0]]), x[1], x[2], round(x[3]), round(float(x[4]), 2), None if x[5] is None else round(x[5]), x[6]] for x in wt["log"]], "곡선": np.round(wt["eq"][i] / 1e4, 1).tolist(), "지금": dict(zip(AS + ["TQQQ 단타"], np.round(wt["sh"][-1], 4).tolist())), "낸 세금": wt["tax"], "값": {x: round(float(P.C[b - 1, P.ix[x]]), 2) for x in AS}, "20일": [round(float(ga[int(D["wk"][-1])]), 4), round(float(gb[int(D["wk"][-1])]), 4)]}
    z = sorted(ps, key=ps.get); adj = {}; m = 0.
    for i, n in enumerate(z): m = max(m, min(1., ps[n] * (3 - i))); adj[n] = m
    print("  Holm p", {n: round(v, 3) for n, v in adj.items()}); res["Holm"] = adj; a, b = rng["①"][0], rng["②"][1]; i = np.r_[np.arange(0, b - a, 5), b - a - 1]
    for n in ("QQQ", "SCHD", "QLD", "SCHD·QLD 반반"): w = account(P, cash, a, b, first, base[n]()); wt = account(P, cash, a, b, first, base[n](), tax=True); res["대조군"][n]["곡선"] = np.round(w["eq"][i] / 1e4, 1).tolist(); res["대조군"][n]["전체"] = {"끝": float(w["eq"][-1]), "세후": float(wt["eq"][-1])}; print(f"  {n:<14} 전체 끝 {w['eq'][-1]/1e4:,.0f}만 세후 {wt['eq'][-1]/1e4:,.0f}만")
    [print(f"  {n:<14} 전체 끝 {res[n]['고른 것']['전체']['끝']/1e4:,.0f}만 세후 {res[n]['고른 것']['전체']['세후']/1e4:,.0f}만 비용 {res[n]['고른 것']['전체']['비용']/1e4:,.0f}만") for n in mk]
    # 상장 전 합성 구간(따로)
    Y = D["Y"]; V2, E2, G2 = signals(Y, D["X"], D["vx"], D["br"], D["strong"], {}, D["wk"]); a, b = at(SYN[0]), at(SYN[1], "right"); q2 = np.r_[Y.C[a, 3] / Y.O[a, 3] - 1, L.tot(Y.on[:, 3], Y.id[:, 3])[a + 1:b]]; t2 = [{**z, "tag": ""} for z in deals(Y, E2[rk[0]], rk[1], rk[2], b)]; pr = pk[0] if pk[0] != "핵심 순위" else "다수결"
    sy = {"스위치봇": (lambda: switcher(V2, D["wk"], pr, pk[1]), {}), "반등이": (lambda: fixed({}), {"trades": t2, "w": rw}), "균형이": ((lambda: fixed({"SCHD": .5, "QLD": .5}, q3)) if bk[0] == "반반" else (lambda: switcher(V2, D["wk"], pr, pk[1], 0., .5)), {"trades": t2, "w": bk[1]}), "SCHD 자리(DVY)": (lambda: fixed({"SCHD": 1.}), {}), "QLD": (lambda: fixed({"QLD": 1.}), {}), "반반": (lambda: fixed({"SCHD": .5, "QLD": .5}, q3), {})}; res["합성"] = {}; print("== 상장 전 구간 2006-07~2011-12 (SCHD 자리 DVY · TQQQ 일부 합성)")
    for n, (f, k) in sy.items(): o = account(Y, cash, a, b, first, f(), **k); c = card(d[a:b], o["r"], q2, cash[a:b]); res["합성"][n] = c; print(f"  {n:<16} 연 {c['연']*100:.1f}% 낙폭 {c['낙폭']*100:.1f}% QQQ {c['QQQ연']*100:.1f}% / {c['QQQ낙폭']*100:.1f}%")
    z = tset(t2, SYN); res["합성"]["반등이 매매"] = z; print("  반등이 매매", {k: round(v, 4) for k, v in z.items()})
    t = len(d) - 1; res["오늘"] = {"d": int(d[t]), "표": [None if not np.isfinite(x) else int(x) for x in V[int(D["wk"][-1])]], "표날": int(d[int(D["wk"][-1])]), "VXN": float(D["vx"][t]), "시장 폭": float(D["br"][t]), "근거": {k: bool(v[t]) for k, v in G.items()}}; print("오늘", res["오늘"])
    os.makedirs(out, exist_ok=True); json.dump(res, open(os.path.join(out, "es.json"), "w"), ensure_ascii=False, default=float); print("@@ES" + base64.b64encode(gzip.compress(json.dumps(res, ensure_ascii=False, default=float).encode())).decode() + "@@"); return res


def fake(T=900, s=3):
    r = np.random.default_rng(s); cal = np.array([int(x.strftime("%Y%m%d")) for x in pd.bdate_range("2012-01-02", periods=T)]); q = r.normal(.0005, .012, (T, 2)); f = {}
    def mk(k, z=0.): on = k * q[:, 0] * .4 + z; dy = k * q[:, 1]; o = np.cumprod(np.r_[1., (1 + dy[:-1]) * (1 + on[1:])]) * 100; c = o * (1 + dy); return pd.DataFrame({"Open": o, "High": np.maximum(o, c) * 1.004, "Low": np.minimum(o, c) * .996, "Close": c, "Volume": 1.}, index=cal)
    f = {"SCHD": mk(.5), "QLD": mk(2), "TQQQ": mk(3), "QQQ": mk(1)}; X = {t: mk(1 + .1 * i, 1e-4 * i) for i, t in enumerate(("XLK", "SMH", "XLF", "XLP", "XLU", "XLV"))}; return cal, L.Panel(f, cal), L.Panel(X, cal), 20 + 12 * r.random(T), 100 * r.random(T), r.random(T) < .05


def selftest():
    cal, P, X, vx, br, st = fake(); T = len(cal); wk = np.arange(4, T, 5); ai = {int(t): float(t % 2) for t in wk}; cash = np.full(T, .0001); V, E, G = signals(P, X, vx, br, st, ai, wk); c = 700
    P2 = L.Panel({t: pd.DataFrame({"Open": P.O[:c, j], "High": P.H[:c, j], "Low": P.L[:c, j], "Close": P.C[:c, j], "Volume": 1.}, index=cal[:c]) for t, j in P.ix.items()}, cal[:c]); X2 = L.Panel({t: pd.DataFrame({"Open": X.O[:c, j], "High": X.H[:c, j], "Low": X.L[:c, j], "Close": X.C[:c, j], "Volume": 1.}, index=cal[:c]) for t, j in X.ix.items()}, cal[:c])
    V2, E2, _ = signals(P2, X2, vx[:c], br[:c], st[:c], {t: v for t, v in ai.items() if t < c}, wk[wk < c]); assert np.array_equal(V[:c], V2, equal_nan=True) and all((E[k][:c] == E2[k]).all() for k in E); print("통과 뒤를 잘라도 신호 같음")
    a = account(P, cash, 300, T, P.first, fixed({"QLD": 1.}), fee=0.); j = P.ix["QLD"]; assert abs(a["eq"][-1] / SEED - P.C[-1, j] / P.O[300, j]) < 1e-9; print("통과 QLD만 들면 단순 보유와 같음")
    a = account(P, cash, 300, 310, P.first, fixed({"QLD": 1.})); assert abs(a["eq"][-1] / SEED - P.C[309, j] / P.O[300, j] / (1 + L.C_LEV)) < 1e-9; print("통과 산 비용 손계산")
    D = deals(P, E["근거 2개↑"], 5, "+3%", T); z = D[0]; k = P.ix["TQQQ"]; p = P.O[z["t"], k]; hit = [i for i in range(z["t"], z["t"] + 6) if P.H[i, k] > p * 1.03 * 1.001]; x = (max(p * 1.03, P.O[hit[0], k]) if hit and hit[0] > z["t"] else p * 1.03) if hit else P.C[z["t"] + 5, k]; assert abs(z["r"] - (x * (1 - L.C_LEV - L.SEC) / (p * (1 + L.C_LEV)) - 1)) < 1e-9 and all(b["sig"] >= a_["x"] for a_, b in zip(D, D[1:])); print("통과 TQQQ 매매 손계산 · 겹침 없음")
    tr = [{**z, "tag": "x"} for z in deals(P, E["근거 2개↑"], 3, "저항 절반", T)]; o = account(P, cash, 300, T, P.first, switcher(V, wk, "다수결", .5), trades=tr, w=.2); assert np.isfinite(o["eq"]).all() and (o["sh"].sum(1) <= 1 + 1e-9).all() and o["sh"][:, 4].max() < .35; n = account(P, cash, 300, T, P.first, switcher(V, wk, "다수결", .5), trades=tr, w=0.); m = account(P, cash, 300, T, P.first, switcher(V, wk, "다수결", .5)); assert np.allclose(n["eq"], m["eq"]); print("통과 장부 · 비중 0이면 기본과 같음")
    b = account(P, cash, 300, T, P.first, fixed({"SCHD": .5, "QLD": .5}, set(range(300, T, 60))), tax=True); f = account(P, cash, 300, T, P.first, fixed({"SCHD": .5, "QLD": .5}, set(range(300, T, 60)))); assert b["eq"][-1] <= f["eq"][-1] + 1e-6; y = account(P, cash, 300, T, P.first, fixed({"QQQ": 1.}), tax=True); g = account(P, cash, 300, T, P.first, fixed({"QQQ": 1.})); e = g["eq"][-1]; assert abs(y["eq"][-1] - (e - max(0, e * (1 - L.C_ETF) - SEED - FREE) * TAX)) < 1; print("통과 세금 손계산")
    w = np.where(np.diff(o["sh"][:, 1]) != 0)[0]; print("통과 전체", len(o["log"]), "건")


if __name__ == "__main__":
    ap = argparse.ArgumentParser(); [ap.add_argument(x) for x in ("--rot", "--us", "--out")]; ap.add_argument("--selftest", action="store_true"); a = ap.parse_args()
    selftest() if a.selftest else study(load(a.rot, a.us), a.out or "/tmp/es")
