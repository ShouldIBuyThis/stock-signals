#!/usr/bin/env python3
"""단타 동적 익절 연구 ② 체결과 계좌(읽기 전용). 기준: docs/2026-12-27-daytrade-exit-prereg.md §3~§7. 비용·표본·정예 조건은 앞 연구 pf-lib 것을 그대로 부른다."""
import importlib.util
import json
import os
import pickle
import sys

import numpy as np

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


def mod(n, f):
    sp = importlib.util.spec_from_file_location(n, os.path.join(ROOT, "tools", f)); m = importlib.util.module_from_spec(sp); sys.modules[n] = m; sp.loader.exec_module(m); return m


L = mod("pfl", "pf-lib.py"); R = L.R; SUB = L.SUB
HOLDS = {"당일": 1, "1일": 2, "3일": 4, "5일": 6}              # 파는 날 번호(산 날 = 1)
P0 = dict(eps=.003, base=.05, floor=.01, vol=1.5, wick=.5, atr=1.5)
FIX = ["+3%", "+5%", "+7%", "+5% 절반"]; DYN = ["저항 앞", "저항 추적", "돌파 확인"]; SIG = ["돌파 실패", "긴 윗꼬리", "볼밴 상단", "과열 분할익절"]
STOP = ["지지선", "1.5 ATR", "−3%", "−5%"]


class Set:
    """매매표 + 저항·지지. R1·R2는 산 가격(다음 날 시가)보다 위에 있는, 신호일에 이미 알던 저항."""
    def __init__(s, D, X):
        s.D = D; p = s.p1 = D.O[:, 1]; s.atr = X[:, 5]; s.s20 = X[:, 3]; r = np.sort(np.where(X[:, :3] > p[:, None] * 1.005, X[:, :3], np.nan), axis=1)
        s.r1 = r[:, 0]; s.r2 = np.nanmin(np.where(r > s.r1[:, None] * 1.01, r, np.inf), axis=1); s.r2[~np.isfinite(s.r2)] = np.nan
        s.room = np.where(np.isfinite(s.r1), s.r1 / p - 1, np.inf); g = D.g
        with np.errstate(invalid="ignore", divide="ignore"):
            rg = D.H - D.L; s.wickr = np.where(rg > 0, (D.H - np.maximum(D.O, D.C)) / rg, 0); s.rgn = rg / s.atr[:, None]; s.bb, s.rsi, s.vr = g("bb_pos"), g("rsi"), g("vol_ratio")

    def target(s, q, r1=None, r2=None):
        """동적 1: 저항 바로 앞. 1%도 안 남은 저항은 건너뛰고, 기본 목표(+5%)보다 멀면 기본 목표."""
        r1, r2 = s.r1 if r1 is None else r1, s.r2 if r2 is None else r2; p = s.p1; a, b = r1 * (1 - q["eps"]), r2 * (1 - q["eps"]); x = np.where(a >= p * (1 + q["floor"]), a, b); f = p * (1 + q["base"]); return np.where(np.isfinite(x) & (x < f) & (x >= p * (1 + q["floor"])), x, f), x

    def stop(s, name, q):
        p = s.p1; a = p - q["atr"] * s.atr
        return {"지지선": np.where(np.isfinite(s.s20) & (s.s20 * .995 >= p * .92) & (s.s20 * .995 < p), s.s20 * .995, a), "1.5 ATR": a, "−3%": p * .97, "−5%": p * .95}[name]


def sim(s, rule, end, stop=None, q=None, r1=None, r2=None, tgt=None, path=False):
    """사건 전부를 하루씩 진행. → 순수익률(못 산 것 NaN), 파는 날, (path면) 하루별 [받은 돈, 남은 평가액] — 모두 산 돈 1원 기준."""
    D, q = s.D, {**P0, **(q or {})}; n, p = D.n, s.p1; K = L.K; ok = D.buy[:, 1] & (D.last >= end); fr = np.where(ok, 1., 0.); got = np.zeros(n); day = np.zeros(n, int); pend, ph, half, brk = (np.zeros(n, bool) for _ in range(4))
    st = np.full(n, -np.inf) if stop is None else np.nan_to_num(s.stop(stop, q), nan=-np.inf); st = np.where(st > 0, st, -np.inf); R1 = s.r1 if r1 is None else r1; ords = []                      # (가격, 몫, 판 뒤 본전 손절)
    if tgt is not None: ords = [(tgt, np.ones(n), False)]
    elif rule in ("+3%", "+5%", "+7%"): ords = [(p * (1 + int(rule[1]) / 100 + q.get("d", 0)), np.ones(n), False)]
    elif rule == "+5% 절반": ords = [(p * (1.05 + q.get("d", 0)), np.full(n, .5), False)]
    elif rule == "저항 앞": ords = [(s.target(q, r1, r2)[0], np.ones(n), False)]
    elif rule == "저항 추적":
        f, x = s.target(q, r1, r2); near = f < p * (1 + q["base"]) - 1e-12; ords = [(f, np.where(near, 1., .5), True), (np.where(near | ~np.isfinite(x), np.inf, x), np.ones(n), False)]
    hit = [np.zeros(n, bool) for _ in ords]; out = np.zeros((n, K, 2)) if path else None; cost = p * (1 + D.cb)
    def sell(m, w, px, k, extra=0.):
        nonlocal got, fr
        w = np.minimum(w, fr); z = np.where(m, w * px * (1 - D.cs[:, k] - extra * D.slip), 0); got = got + z; fr = np.where(m, fr - w, fr); day[m & (fr <= 1e-12)] = k
        if path: out[:, k, 0] += z / cost
    with np.errstate(invalid="ignore"):
        for k in range(1, K):
            O, H, Lo, C = (np.nan_to_num(a[:, k]) for a in (D.O, D.H, D.L, D.C)); live = ok & (fr > 1e-12)
            if not live.any(): break
            if k > 1:
                m = live & pend & D.so[:, k]; sell(m, fr, O, k); m2 = live & ~pend & ph & D.so[:, k]; sell(m2, .5, O, k); half |= m2; ph &= ~m2; live = ok & (fr > 1e-12)
            tr = live & ~pend & (D.V[:, k] > 0); m = tr & (Lo <= st); g = m & D.so[:, k] if k > 1 else m; sell(g, fr, np.minimum(O, st), k, 1.); pend |= m & ~g; tr &= ~m; be = np.zeros(n, bool)      # 손절이 먼저
            for j, (y, w, b) in enumerate(ords):
                m = tr & ~hit[j] & (H > y * (1 + SUB)) & (fr > 1e-12); sell(m, w, np.where(m, np.maximum(O, y) if k > 1 else y, 0), k); hit[j] |= m; be |= m & b
            st = np.where(be & (fr > 1e-12), np.maximum(st, p), st); live = ok & (fr > 1e-12); late = live & (k >= end); m = late & D.sc[:, k] & ~pend; sell(m, fr, C, k); pend |= ok & late & (fr > 1e-12)          # 본전 손절은 다음 날부터
            w = live & (k < end) & ~pend
            if rule in ("돌파 실패", "돌파 확인"):
                t = H >= R1; up = t & (C > R1) & (s.vr[:, k] >= q["vol"]) if rule == "돌파 확인" else np.zeros(n, bool); new = w & up & ~brk; brk |= new; st = np.where(new, np.maximum(st, R1 * .99), st); pend |= w & t & (C < R1) & ~brk
            elif rule == "긴 윗꼬리": pend |= w & (s.wickr[:, k] >= q["wick"]) & (s.rgn[:, k] >= .8)
            elif rule == "볼밴 상단": pend |= w & (s.bb[:, k] >= 100 + q.get("bb", 0))
            elif rule == "과열 분할익절": ph |= w & ~half & ((s.rsi[:, k] >= 70 + q.get("rsi", 0)) | D.org[:, k])
            m = ok & (fr > 1e-12) & (D.last == k); sell(m, fr, C, k)                                       # 자료가 끝난 종목은 마지막 종가
            if path: out[:, k, 1] = fr * C / cost
    r = np.where(ok, got / cost - 1, np.nan); return (r, day, out) if path else (r, day)


def account(s, sel, mk, part, rs, days, maxpos=5):
    """최대 5종목·한 종목 20%·같은 업종 2종목. 판 돈은 다음 날부터 쓴다. rs = 매매별 수익 경로."""
    D = s.D; w = np.where(sel & D.part[part] & (D.mk == mk) & np.isfinite(rs[0]))[0]; ix = D.ix[mk]; a, b = D.span[part]; cal = ix["d"]; r0 = np.r_[0, ix["c"][1:] / ix["c"][:-1] - 1]; o2c = ix["c"] / ix["o"] - 1; keep = (cal // 10000 >= a) & (cal // 10000 <= b); by = {}
    for i in w: by.setdefault(int(D.di[i, 1]), []).append(i)
    cash = eq = L.CASH0[mk]; open_, r, same, inv, miss, T = [], [], [], [], 0, []; path = rs[2]; sec = D.E["sector"].to_numpy(object)
    for z in np.where(keep)[0]:
        d = int(cal[z]); old = sum(x["v"] for x in open_); new = 0.
        for i in sorted(by.get(d, []), key=lambda i: L.order_key(D, i)):
            pr = D.O[i, 1] * D.mult[i] * (1 + D.cb[i]); q = np.floor(min(eq / maxpos, cash) / pr) if pr > 0 else 0
            if len(open_) >= maxpos or q < 1 or any(x["t"] == D.t[i] for x in open_) or (sec[i] is not None and sum(x["s"] == sec[i] for x in open_) >= 2): miss += 1; continue
            c = q * pr; cash -= c; new += c; open_.append({"i": i, "t": D.t[i], "s": sec[i], "c": c, "v": c, "k": 1})
        assert cash > -1e-6 * eq; base = eq
        for x in open_:
            i = x["i"]; k = x["k"]
            while k < L.K and 0 < D.di[i, k] <= d and not x.get("done"):                                 # 지수 달력에 없는 날에 판 것도 다음 날 장부에 옮긴다
                cash += path[i, k, 0] * x["c"]; x["v"] = path[i, k, 1] * x["c"]; x["done"] = rs[1][i] == k; k += 1
            x["k"] = k
        for x in open_:
            if x.get("done"): T.append(rs[0][x["i"]])
        open_ = [x for x in open_ if not x.get("done")]; eq = cash + sum(x["v"] for x in open_); r.append(eq / base - 1); inv.append((old + new) / base); same.append((old * r0[z] + new * o2c[z]) / base)
    r, same, T = np.array(r), np.array(same), np.array(T); x = r0[keep]; g = T[T > 0].sum(); l = -T[T < 0].sum()
    return {"연": L.cagr(r, cal[keep]), "낙폭": L.mdd(r), "거래": len(T), "승률": float((T > 0).mean()) if len(T) else np.nan, "손익비": float(g / l) if l > 0 else np.nan, "비중": float(np.mean(inv)), "같은비중": L.cagr(same, cal[keep]), "지수": L.cagr(x, cal[keep]), "지수낙폭": L.mdd(x), "놓침": miss, "r": r, "d": cal[keep]}


def load(ev, lev):
    T = pickle.load(open(os.path.join(ev, "ev.pkl"), "rb")); D = L.Data(T, json.load(open(os.path.join(ev, "env.json")))); return Set(D, pickle.load(open(os.path.join(lev, "lev.pkl"), "rb")))
