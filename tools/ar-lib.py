#!/usr/bin/env python3
"""자산운용 로봇 재설계 연구 ③ 공통 엔진(읽기 전용) — 가격판·국면·한 종목 체결·ETF 묶음·통합 계좌·성적표.

기준: docs/2026-12-28-asset-robot-prereg.md. 통계(달 묶음 t검정)는 앞 연구 rb-sim.py 것을 그대로 부른다.
날짜 규칙: 모든 판단은 t일 종가까지의 값, 실행은 t+1일 시가. 하루 수익은 밤(전날 종가→시가)과 낮(시가→종가)으로 나눠 든다.
"""
import importlib.util
import os
import sys

import numpy as np
import pandas as pd

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


def mod(n, f):
    sp = importlib.util.spec_from_file_location(n, os.path.join(ROOT, "tools", f)); m = importlib.util.module_from_spec(sp); sys.modules[n] = m; sp.loader.exec_module(m); return m


R = mod("rbs", "rb-sim.py")
SUB = .001                                          # 지정가는 0.1% 넘게 지나야 체결
C_ETF, C_LEV, C_BIG, SEC = .0012, .0014, .0013, .0000206
SPAN = {"①": (20150101, 20201231), "②": (20210101, 20261224), "F1": (20020101, 20141231)}
KM = 22                                             # 산 날 1 … 20거래일 보유 21
HOLD = {"당일": 1, "1일": 2, "2일": 3, "3일": 4, "5일": 6, "7일": 8, "10일": 11, "20일": 21}
TP = ["없음", "+7%", "+5%", "+3%", "저항 앞", "절반 추적"]
SL = ["없음", "−5%", "−3%", "−2%", "−1%", "ATR 1.5", "ATR 1", "ATR 0.5"]


def n8(x): return x.year * 10000 + x.month * 100 + x.day


def frame(o):
    """야후 일봉 → 날짜 정수 색인, 배당까지 되돌려 맞춘 시·고·저·종가."""
    f = o["df"]; f = f[~f.index.duplicated()].sort_index(); f = f[(f[["Open", "High", "Low", "Close"]] > 0).all(axis=1)]; c = f["Close"].to_numpy(float); d = np.nan_to_num(f["Div"].to_numpy(float)) if "Div" in f else np.zeros(len(f))
    k = np.ones(len(c)); k[1:] = 1 - np.clip(d[1:] / c[:-1], 0, .5); a = np.r_[np.cumprod(k[::-1])[::-1][1:], 1.]                                    # 그날 뒤 배당락을 모두 뺀 배수
    g = pd.DataFrame({x: f[x].to_numpy(float) * a for x in ("Open", "High", "Low", "Close")}, index=[n8(x) for x in f.index]); g["Volume"] = f["Volume"].to_numpy(float); g["raw"] = c; return g


def clean(g, big=.6):
    """하루 만에 두 배·반토막이 났다가 곧바로 되돌아온 자료 오류(분할 누락)를 앞뒤로 이어 붙여 고친다. 되돌아오지 않는 급변은 분할로 보고 앞쪽을 맞춘다."""
    c = g["Close"].to_numpy(float).copy(); r = c[1:] / c[:-1]; k = np.where((r > 1 / (1 - big + .1)) | (r < 1 - big + .1))[0]; m = np.ones(len(c))
    for i in k: m[:i + 1] *= r[i]
    out = g.copy()
    for x in ("Open", "High", "Low", "Close"): out[x] = g[x].to_numpy(float) * m
    return out, len(k)


class Panel:
    """기준 달력(QQQ 거래일) 위의 시가·종가 행렬 + 밤·낮 수익. 거래 없는 날은 전날 종가를 잇는다."""
    def __init__(s, frames, cal):
        s.d = np.asarray(cal); s.names = list(frames); s.ix = {t: j for j, t in enumerate(s.names)}; T, N = len(s.d), len(s.names); s.O, s.H, s.L, s.C, s.V = (np.full((T, N), np.nan) for _ in range(5)); s.age = np.zeros((T, N), int)
        for j, t in enumerate(s.names):
            f = frames[t].reindex(s.d); c = f["Close"].ffill().to_numpy(float); s.C[:, j] = c; o = f["Open"].to_numpy(float); pc = np.r_[np.nan, c[:-1]]; s.O[:, j] = np.where(np.isfinite(o), o, pc)
            for a, b in ((s.H, "High"), (s.L, "Low")): x = f[b].to_numpy(float); a[:, j] = np.where(np.isfinite(x), x, c)
            s.V[:, j] = np.nan_to_num(f["Volume"].to_numpy(float)); s.age[:, j] = np.cumsum(np.isfinite(f["Close"].to_numpy(float)))
        with np.errstate(invalid="ignore", divide="ignore"): s.on = np.vstack([np.zeros(N), s.O[1:] / s.C[:-1] - 1]); s.id = s.C / s.O - 1
        s.on[~np.isfinite(s.on)] = 0; s.id[~np.isfinite(s.id)] = 0; s.first = np.r_[True, s.d[1:] // 100 != s.d[:-1] // 100]

    def one(s, t): j = s.ix[t]; return s.on[:, j].copy(), s.id[:, j].copy()


def levels(c):
    """사이트 국면 판정(main.market_state의 judge)과 같은 식 — 4 강세 · 3 중립 · 2 주의 · 1 약세 · 0 자료 부족."""
    a, b = pd.Series(c).rolling(20).mean().to_numpy(), pd.Series(c).rolling(60).mean().to_numpy(); up = a > np.r_[np.full(5, np.nan), a[:-5]]
    with np.errstate(invalid="ignore"): g = np.where((c >= a) & (a >= b) & up, 4, np.where((c < a) & (c < b), 1, np.where(c < a, 2, 3)))
    return np.where(np.isfinite(b), g, 0)


NAME = {4: "강세", 3: "중립", 2: "주의", 1: "약세"}


def rsi(c, n=14):
    d = pd.Series(c).diff(); u, w = d.clip(lower=0).ewm(alpha=1 / n, adjust=False).mean(), (-d.clip(upper=0)).ewm(alpha=1 / n, adjust=False).mean(); return (100 - 100 / (1 + u / w)).to_numpy()


def atr(H, L, C, n=14):
    p = np.r_[np.nan, C[:-1]]; return pd.Series(np.nanmax(np.stack([H - L, np.abs(H - p), np.abs(L - p)]), axis=0)).rolling(n, min_periods=n).mean().to_numpy()


def cash_rate(irx):
    """^IRX(연 %, 13주) → 하루 이자. 연 0.3%p를 빼고 0 밑으로는 안 내려간다."""
    return np.maximum(np.nan_to_num(irx) / 100 - .003, 0) / 252


# ── 한 종목 체결 ─────────────────────────────────────────────
class Deals:
    """한 종목의 신호일 묶음. e = 신호일 번호(종가 신호 → 다음 날 시가 매수)."""
    def __init__(s, P, e, cb=C_LEV, cs=C_LEV + SEC, slip=.0004):
        n = len(P["C"]); e = np.asarray(e, int); s.e = e; s.cb, s.cs, s.slip = cb, cs, slip; ix = np.minimum(e[:, None] + np.arange(KM), n - 1); s.ok = e + KM - 1 < n
        s.O, s.H, s.L, s.C = (P[k][ix] for k in "OHLC"); s.p = s.O[:, 1]; s.atr = P["atr"][e]; h = pd.Series(P["H"]); s.ma5 = P["ma5"][ix]
        r = np.stack([h.rolling(w, min_periods=w).max().to_numpy()[e] for w in (20, 60, 250)], 1); r = np.where(r > s.p[:, None] * 1.005, r, np.nan); s.res = np.where(np.isfinite(r).any(1), np.nanmin(np.where(np.isfinite(r), r, np.inf), 1), np.nan)

    def run(s, hold, tp="없음", sl="없음", path=False):
        """→ 순수익, 판 날 번호, 까닭(1 기한 2 익절 3 손절 4 추적), 갭 손해, (path면) 하루별 [들어온 돈, 남은 평가액] — 산 돈 1원 기준."""
        n, p, end = len(s.e), s.p, HOLD[hold] if isinstance(hold, str) else hold; stp = {"없음": np.full(n, -np.inf), "ATR 1.5": p - 1.5 * s.atr, "ATR 1": p - s.atr, "ATR 0.5": p - .5 * s.atr}.get(sl); stp = p * (1 - int(sl[1:-1]) / 100) if stp is None else np.nan_to_num(stp, nan=-np.inf)
        half = tp == "절반 추적"; tgt = {"없음": np.full(n, np.inf), "저항 앞": np.where(np.isfinite(s.res), s.res * .997, np.inf), "절반 추적": p * 1.05}.get(tp); tgt = p * (1 + int(tp[1:-1]) / 100) if tgt is None else tgt; tgt = np.where(tgt > p * 1.005, tgt, np.inf)
        fr, got, day, why, gap, cost = np.ones(n), np.zeros(n), np.zeros(n, int), np.zeros(n, int), np.zeros(n), p * (1 + s.cb); hit = np.zeros(n, bool); pend = np.zeros(n, bool); out = np.zeros((n, KM, 2)) if path else None
        def sell(m, w, px, k, z, extra=0.):
            nonlocal got, fr
            w = np.minimum(w, fr); v = np.where(m, w * px * (1 - s.cs - extra * s.slip), 0); got = got + v; fr = np.where(m, fr - w, fr); f = m & (fr <= 1e-12); day[f] = k; why[f] = z
            if path: out[:, k, 0] += v / cost
        for k in range(1, KM):
            O, H, L, C = s.O[:, k], s.H[:, k], s.L[:, k], s.C[:, k]; live = fr > 1e-12
            if not live.any(): break
            if k > 1: m = live & pend; sell(m, fr, O, k, 4); live = fr > 1e-12                    # 5일선 이탈 → 다음 날 시가
            m = live & (L <= stp); x = np.where(k > 1, np.minimum(O, stp), stp); gap = np.where(m & np.isfinite(stp), x / stp - 1, gap); sell(m, fr, np.where(m, x, 0), k, 3, 1.); live = fr > 1e-12
            m = live & ~hit & (H > tgt * (1 + SUB)); sell(m, np.full(n, .5) if half else fr, np.where(m, np.maximum(O, tgt) if k > 1 else tgt, 0), k, 2); hit |= m; live = fr > 1e-12
            if half: stp = np.where(hit & live, np.maximum(stp, p), stp); pend = live & hit & (C < s.ma5[:, k]); lim = np.where(hit, KM - 1, end)
            else: lim = end
            m = live & (k >= lim); sell(m, fr, C, k, 1); pend &= fr > 1e-12
            if path: out[:, k, 1] = fr * C / cost
        r = np.where(s.ok, got / cost - 1, np.nan); return (r, day, why, gap, out) if path else (r, day, why, gap)


def chain(e, day):
    """겹치지 않게: 앞 매매가 끝난 날 이후의 신호만 받는다(끝난 날 종가 신호부터 가능)."""
    k, last = np.zeros(len(e), bool), -1
    for i in np.argsort(e, kind="stable"):
        if e[i] >= last: k[i] = True; last = e[i] + day[i]
    return k


# ── ETF 묶음 ────────────────────────────────────────────────
def basket(P, W, idle, cost=C_ETF):
    """W = {t(판단일): 목표 비중 벡터}. 다음 날 시가에 맞춘다. 남는 몫은 idle(밤, 낮) 자산. → 밤·낮 수익, 하루별 투자 비중, 매매 수."""
    T, N = P.O.shape; w = np.zeros(N); z = 1.; on, dy, inv, n = np.zeros(T), np.zeros(T), np.zeros(T), 0
    for t in range(T):
        a = w * (1 + P.on[t]); b = z * (1 + idle[0][t]); v = a.sum() + b; on[t] = v / (w.sum() + z) - 1; w, z = a / v, b / v; tgt = W.get(t - 1)
        if tgt is not None:
            q = np.abs(tgt - w); f = q.sum() + (abs((1 - tgt.sum()) - z) if idle[2] else 0); n += int((q > .005).sum()); w, z = tgt.copy(), 1 - tgt.sum(); k = 1 - f * cost
        else: k = 1.
        a = w * (1 + P.id[t]); b = z * (1 + idle[1][t]); v = a.sum() + b; dy[t] = v * k - 1; w, z = a / v, b / v; inv[t] = w.sum()
    return on, dy, inv, n


def baskets(P, Ws, idles, cost=C_ETF, t0=0):
    """basket을 여러 계좌에 한꺼번에(계산은 같음). idles = 계좌별 (밤, 낮, 비용 여부). → (계좌, 날) 밤·낮·투자 비중, 계좌별 매매 수."""
    A, (T, N) = len(Ws), P.O.shape; w, z, on, dy, inv, n = np.zeros((A, N)), np.ones(A), np.zeros((A, T)), np.zeros((A, T)), np.zeros((A, T)), np.zeros(A, int); io, ic, fee = np.stack([i[0] for i in idles]), np.stack([i[1] for i in idles]), np.array([bool(i[2]) for i in idles]); by = {}
    for k, W in enumerate(Ws):
        for t, v in W.items(): by.setdefault(t, []).append((k, v))
    for t in range(t0, T):
        a = w * (1 + P.on[t]); b = z * (1 + io[:, t]); v = a.sum(1) + b; on[:, t] = v / (w.sum(1) + z) - 1; w, z = a / v[:, None], b / v; m = np.ones(A)
        if t - 1 in by and t - 1 >= t0:
            i = np.array([k for k, _ in by[t - 1]]); tg = np.stack([v for _, v in by[t - 1]]); q = np.abs(tg - w[i]); r = 1 - tg.sum(1); f = q.sum(1) + np.where(fee[i], np.abs(r - z[i]), 0); n[i] += (q > .005).sum(1); w[i], z[i] = tg, r; m[i] = 1 - f * cost
        a = w * (1 + P.id[t]); b = z * (1 + ic[:, t]); v = a.sum(1) + b; dy[:, t] = v * m - 1; w, z = a / v[:, None], b / v; inv[:, t] = w.sum(1)
    return on, dy, inv, n


def shares(p, t):
    """부품이 t일에 들고 있는 몫 → (QQQ, 현금, 그 밖의 위험 자산). 적어 두지 않았으면 이름으로 안다."""
    if len(p) > 3: q, c = float(p[3][t]), float(p[4][t]); return q, c, max(0., 1 - q - c)
    return {"QQQ": (1., 0., 0.), "현금": (0., 1., 0.)}.get(p[2], (0., 0., 1.))


def turn(a, b):
    """a에서 b로 갈아탈 때 실제로 사고파는 몫(자산 1원당). 이미 들고 있는 QQQ와 현금은 매매가 아니다."""
    return abs(a[0] - b[0]) + a[2] + b[2]


def splice(g, parts, cost=C_ETF, confirm=1):
    """국면마다 다른 기본 자산. g = 하루별 국면, parts = {국면: (밤, 낮, 이름[, QQQ 몫, 현금 몫])}. 전날 종가 국면으로 오늘 시가에 바꾼다. confirm=2면 이틀 연속 같을 때만. 비용은 실제로 바뀌는 몫에만."""
    T = len(g); on, dy, sw = np.zeros(T), np.zeros(T), 0; cur = None; use = np.zeros(T, int)
    for t in range(T):
        old = cur
        if t and g[t - 1] in parts and (confirm == 1 or cur is None or (t > 1 and g[t - 2] == g[t - 1])): cur = g[t - 1]
        if old is not None: on[t] = parts[old][0][t]
        if cur is not None: dy[t] = parts[cur][1][t]; use[t] = cur
        if old is not None and cur != old and parts[cur][2] != parts[old][2]: f = turn(shares(parts[old], t - 1), shares(parts[cur], t)); sw += f > .01; dy[t] = (1 + dy[t]) * (1 - f * cost) - 1
    return on, dy, sw, use


# ── 통합 계좌: 기본 자산 + 신호 매매 ─────────────────────────────
def overlay(d, base, trades, w, maxpos, fund=C_ETF, keep=None, start=10000., monthly=0., move=0., move_to=None, first=None):
    """base = (밤, 낮). trades = [{"t": 매수일 번호, "k": 이름, "path": [[들어온 돈, 평가액]…], "w": 비중 배수, "o": 순서}]. 한 건에 자산의 w, 최대 maxpos건.
    살 돈은 기본 자산에서 빼고(비용 fund), 판 돈은 다음 날 시가에 기본 자산으로 돌아간다. move = 달마다 실현이익의 몇 %를 옮기는가."""
    T = len(d); by = {}
    for x in trades: by.setdefault(x["t"], []).append(x)
    V, back, held, out = float(start), 0., [], []; eq, r, inv, moved, log, miss, real, late = np.zeros(T), np.zeros(T), np.zeros(T), np.zeros(T), [], 0, 0., 0.
    for t in range(T):
        prev = V + back + sum(h["v"] for h in held); add = monthly if monthly and first is not None and first[t] and t else 0.
        V *= 1 + base[0][t]; V += back * (1 - fund) + add * (1 - fund); back = 0.
        if move and first is not None and first[t] and t: x = min(max(real, 0.) * move, V * .9); V -= x; moved[t] = x; real = 0.
        tot = V + sum(h["v"] for h in held)
        for x in sorted(by.get(t, []), key=lambda x: x.get("o", 0)):
            if len(held) >= maxpos or any(h["x"]["k"] == x["k"] for h in held): miss += 1; continue
            a = min(tot * w * x.get("w", 1.), V * (1 - fund))
            if a < tot * .01: miss += 1; continue
            V -= a / (1 - fund); held.append({"x": x, "a": a, "v": a, "n": 0, "g": 0.})
        V *= 1 + base[1][t]
        for h in held:
            pt = h["x"]["path"]; k = h["n"]; g = pt[k][0] * h["a"]; back += g; h["g"] += g; h["v"] = pt[k][1] * h["a"]; h["n"] += 1
            if h["v"] <= 1e-9 * h["a"] or h["n"] >= len(pt):
                if h["v"] > 1e-9 * h["a"]: back += h["v"]; h["g"] += h["v"]; h["v"] = 0.
                h["done"] = True; real += h["g"] - h["a"]; log.append({**{q: v for q, v in h["x"].items() if q != "path"}, "a": h["a"], "g": h["g"], "x": t})
        held = [h for h in held if not h.get("done")]; q = sum(h["v"] for h in held); eq[t] = V + back + q; r[t] = (eq[t] + moved[t]) / (prev + add) - 1; inv[t] = q / eq[t]; assert V > -1e-6 * eq[t], "현금이 음수"
    return {"eq": eq, "r": r, "inv": inv, "moved": moved, "log": log, "miss": miss, "open": held}


def tot(on, dy): return (1 + on) * (1 + dy) - 1


# ── 성적표 ──────────────────────────────────────────────────
def cut(d, sp): return (d >= sp[0]) & (d <= sp[1])


def mdd(r): v = np.cumprod(1 + r); return float((v / np.maximum.accumulate(np.r_[1., v])[1:] - 1).min()) if len(r) else 0.


def cagr(r): return float(np.prod(1 + r) ** (252 / max(len(r), 126)) - 1)


def stat(r, rf=None):
    x = r - (rf if rf is not None else 0); s = x.std(); a, m = cagr(r), mdd(r); return {"연": a, "낙폭": m, "연/낙폭": a / -m if m < 0 else np.nan, "샤프": float(x.mean() / s * 252 ** .5) if s > 0 else np.nan, "변동": float(r.std() * 252 ** .5)}


def excess(d, r, q):
    """달마다 로그 수익 차이 → (달 수, 달 평균, p)."""
    x = np.log1p(r) - np.log1p(q); m = d // 100; u, i = np.unique(m, return_inverse=True); v = np.bincount(i, x); return R.clus(v, u)


def same_dd(q, cash, dd):
    """낙폭이 dd가 되도록 QQQ와 현금을 섞은 계좌의 연 수익(비중 0~1.0, 그보다 깊으면 100%)."""
    lo, hi = 0., 1.
    if mdd(q) >= dd: return cagr(q), 1.
    for _ in range(40):
        a = (lo + hi) / 2; lo, hi = (a, hi) if mdd(a * q + (1 - a) * cash) > dd else (lo, a)
    return cagr(lo * q + (1 - lo) * cash), lo


def dca(d, r, first, start=10000., m=300., cost=C_ETF):
    """처음 start + 매달 첫 거래일 m. → 넣은 돈, 마지막 자산, 돈 기준 연 수익."""
    V, put, fl = 0., 0., []
    for t in range(len(r)):
        a = start if t == 0 else m if first[t] else 0.
        if a: V += a * (1 - cost); put += a; fl.append((len(r) - t, a))
        V *= 1 + r[t]
    lo, hi = -.9, 3.
    for _ in range(70):
        x = (lo + hi) / 2; v = sum(a * (1 + x) ** (k / 252) for k, a in fl); lo, hi = (x, hi) if v < V else (lo, x)
    return put, V, (lo + hi) / 2




def pct(x, n=1): return "–" if x is None or not np.isfinite(x) else f"{x * 100:+.{n}f}%"
