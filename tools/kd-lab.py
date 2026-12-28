#!/usr/bin/env python3
"""국장 전용 단타 로봇 연구(읽기 전용) — 주도 테마·대장주 종가 진입 · 눌림목 · 재돌파 · 60분봉 시초가 돌파.

기준: docs/2026-12-28-kr-daytrade-robot-prereg.md. 저장소 파일은 쓰지 않는다.
사용: python tools/kd-lab.py --kr DIR(kr.pkl) --out /tmp/kd · --selftest
"""
import argparse, base64, gzip, importlib.util, json, os, pickle, sys, time
import numpy as np, pandas as pd

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__))); T0 = time.time()
def mod(n, f): sp = importlib.util.spec_from_file_location(n, os.path.join(ROOT, "tools", f)); m = importlib.util.module_from_spec(sp); sys.modules[n] = m; sp.loader.exec_module(m); return m
R = mod("rbs", "rb-sim.py"); say = lambda *a: print(*a, f"· {time.time() - T0:.0f}초", flush=True)
FEE = .000186; SPD = {"①": (20130101, 20191231), "②": (20200101, 20261224)}; SPH = {"①": (20231227, 20250630), "②": (20250701, 20261224)}
LEV = {"122630.KS", "233740.KS", "267770.KS", "243880.KS", "225040.KS", "204480.KS", "409820.KS", "123320.KS", "412570.KS", "462330.KS"}; INV = {"114800.KS", "251340.KS", "252670.KS"}
MIN = 30; GRP = ["코스피 대형주", "코스닥 중소형주", "급등 소형주", "코스피 중소형주", "일반 ETF", "레버리지 ETF"]; HD = [1, 2, 3, 5]
TX = [(20260101, .0020), (20250101, .0015), (20240101, .0018), (20230101, .0020), (20210101, .0023), (20190603, .0025), (0, .0030)]


def tax(day): d = np.asarray(day); o = np.full(d.shape, .003); [np.putmask(o, d >= a, v) for a, v in reversed(TX)]; return o
def ticks(p, kq, day, etf): return np.where(etf, np.where(np.asarray(p) < 2000, 1., 5.), R.ticks(p, kq, day))
def lag(a, n=1): return np.vstack([np.full((n, a.shape[1]), np.nan), a[:-n]])
def roll(a, n, f="mean", m=None): return getattr(pd.DataFrame(a).rolling(n, min_periods=m or n), f)().to_numpy()


class Board:
    """전 종목 일봉판(날 × 종목). 거래량 0인 날은 거래정지로 본다."""
    def __init__(s, D, upto=None):
        s.D = D; etf = list(D["etf"]); st = [t for t in D["day"] if t in D["info"]]; s.t = np.array(st + etf); s.ix = {t: j for j, t in enumerate(s.t)}; bm = D["day"]["069500.KS"]; d = bm["d"][(bm["x"][:, 4] > 0) | (bm["d"] < 20120101)]; d = d[(d >= 20120102) & (d <= (upto or 20261224))]; s.d = d; T, N = len(d), len(s.t)
        s.O, s.H, s.L, s.C, s.V, s.Q = (np.full((T, N), np.nan) for _ in range(6))
        for j, t in enumerate(s.t):
            o = D["day"][t]; i = np.searchsorted(d, o["d"]); k = (i < T) & (d[np.minimum(i, T - 1)] == o["d"]); x = o["x"][k].astype(float); i = i[k]; s.O[i, j], s.H[i, j], s.L[i, j], s.C[i, j], s.V[i, j] = x.T
            dv = np.zeros(T); [np.add.at(dv, np.searchsorted(d, a), b) for a, b in o["div"] if d[0] < a <= d[-1]]; s.Q[:, j] = dv
        halt = ~(s.V > 0); s.halt = halt; s.etf = np.array([t in set(etf) for t in s.t]); s.kq = np.array([t.endswith(".KQ") for t in s.t]); s.Cf = pd.DataFrame(np.where(halt, np.nan, s.C)).ffill(limit=60).to_numpy(); s.Of = np.where(halt, s.Cf, s.O); s.val = np.nan_to_num(s.C * s.V)
        pc = lag(s.Cf); s.dv = np.nan_to_num(np.nan_to_num(s.Q) / pc); s.ret = np.where(halt, np.nan, s.Cf / pc - 1); s.pc = pc; s.v20 = lag(roll(s.val, 20, m=10)); s.vol20 = lag(roll(np.nan_to_num(s.V), 20, m=10)); s.vr = s.val / np.where(s.v20 > 0, s.v20, np.nan)
        s.bad = np.abs(s.ret) > .305; s.bad |= np.vstack([s.bad[1:], np.zeros((1, N), bool)])                                                          # 상한 30%를 넘는 하루 변화 = 분할·감자 자료 오류로 보고 뺀다
        # 당시 시가총액: 주식 수가 있으면 그날까지 알려진 값, 없으면 가장 이른 값
        s.cap = np.full((T, N), np.nan)
        for j, t in enumerate(st):
            h = [(a, b) for a, b in D["sh"].get(t, []) if b > 0]; i0 = D["info"][t]; now = i0["cap"] / i0["px"] if i0["cap"] and i0["px"] else np.nan
            if h: a = np.array([x[0] for x in h]); b = np.array([x[1] for x in h]); n = b[np.clip(np.searchsorted(a, d, side="right") - 1, 0, len(b) - 1)]
            else: n = np.full(T, now)
            f = np.ones(T)
            for a_, r_ in D["day"][t]["spl"]:                                                                                       # 가격은 지금 기준으로 분할 조정돼 있다 → 분할 전 주식 수도 지금 기준으로
                if r_ > 0 and h and a_ > h[0][0]: f[d < a_] *= r_
            s.cap[:, j] = s.Cf[:, j] * n * f
        kp = ~s.kq & ~s.etf; rk = np.full((T, N), 9999.); c = np.where(kp, s.cap, np.nan); o = np.argsort(-np.nan_to_num(c, nan=-1), axis=1); np.put_along_axis(rk, o, np.broadcast_to(np.arange(N, dtype=float), (T, N)), 1); s.rk = rk
        hot = (s.ret >= .10) & (s.val >= 1e10) & (s.cap < 5e11) & ~s.etf; liq = s.v20 >= 3e9; g = np.full((T, N), -1); g[np.broadcast_to(kp, (T, N)) & liq] = 3; g[np.broadcast_to(s.kq & ~s.etf, (T, N)) & liq] = 1; g[(rk < 100) & kp] = 0; g[hot] = 2; g[:, s.etf] = 4; g[:, [t in LEV for t in s.t]] = 5; g[:, [t in INV for t in s.t]] = -1; s.g = g
        s.themes(D); s.kd, s.kqi = s.ix["069500.KS"], s.ix.get("229200.KS")
        # 살 때·팔 때 비용(슬리피지 포함)
        sm = np.where(s.g == 2, .003, np.where((s.g == 1) | (s.g == 3), .001, 0.)); dd = s.d[:, None]; tk = ticks(np.nan_to_num(s.Cf, nan=1e4), s.kq[None], dd, s.etf[None]) / np.nan_to_num(s.Cf, nan=1e4); s.slip = np.maximum(tk, .0005) + sm; s.tx = np.where(s.etf[None], 0., tax(dd))

    def themes(s, D):
        T, N = s.C.shape; ind = [D["ind"].get(t) if not e else None for t, e in zip(s.t, s.etf)]; U = sorted({x for x in ind if x}); s.ind = np.array([U.index(x) if x else -1 for x in ind]); K = len(U); s.th = U; big = s.v20 >= 1e9; s.tm, s.tn, s.tup, s.tvr = (np.full((T, K), np.nan) for _ in range(4)); s.top = np.zeros((T, N), bool); s.rkv = np.full((T, N), 99.); r = np.where(s.bad, np.nan, s.ret)
        for k in range(K):
            j = np.where(s.ind == k)[0]
            if len(j) < 5: continue
            b = big[:, j] & np.isfinite(r[:, j]); n = b.sum(1); v = np.where(b, s.val[:, j], -1.); o = np.argsort(-v, axis=1); rr = np.empty_like(o); np.put_along_axis(rr, o, np.broadcast_to(np.arange(len(j)), o.shape), 1); t5 = (rr < 5) & b; ok = n >= 5
            with np.errstate(invalid="ignore", divide="ignore"): m = np.where(t5, r[:, j], 0).sum(1) / np.maximum(t5.sum(1), 1); up = (b & (r[:, j] > 0)).sum(1) / np.maximum(n, 1); vv = np.where(b, s.val[:, j], 0).sum(1) / np.maximum(np.where(b, s.v20[:, j], 0).sum(1), 1)
            s.tm[ok, k], s.tn[ok, k], s.tup[ok, k], s.tvr[ok, k] = m[ok], n[ok], up[ok], vv[ok]; s.top[:, j] = t5; s.rkv[:, j] = np.where(b, rr, 99)
        x = s.tm - s.ret[:, [s.ix["069500.KS"]]]; q = np.where((s.tup >= .6) & (s.tvr >= 1.5) & np.isfinite(x), x, -np.inf); o = np.argsort(-q, axis=1)[:, :3]; s.lead = np.zeros((T, K), bool); np.put_along_axis(s.lead, o, True, 1); s.lead &= np.isfinite(q) & (x > 0); s.x = x

    def leader(s):
        """대장주 = 주도 테마 안 거래대금 1·2위 ∧ 테마 평균보다 많이 오름 ∧ +3~15% ∧ 거래대금 20일 평균 3배↑."""
        k = np.where(s.ind >= 0, s.ind, 0); ld = s.lead[:, k] & (s.ind >= 0)[None]; tm = s.tm[:, k]
        with np.errstate(invalid="ignore"): z = (s.ret >= .03) & (s.ret <= .15) & (s.vr >= 3) & (s.val >= 1e9) & ~s.bad; return z & ld & (s.rkv < 2) & (s.ret > tm), z & ~s.etf[None]

    def entries(s):
        D1, D0 = s.leader(); T, N = D1.shape; m5 = roll(s.Cf, 5); D3, D4 = np.zeros((T, N), bool), np.zeros((T, N), bool)
        for t, j in zip(*np.where(D1)):
            hi, v = s.H[t, j], s.V[t, j]; a = False; dn = 0
            for i in range(t + 1, min(t + 11, T)):
                if s.halt[i, j] or s.bad[i, j]: continue
                c = s.C[i, j]
                if 2 <= i - t <= 5 and not a and abs(c / m5[i, j] - 1) <= .02 and s.V[i, j] <= .5 * v: D3[i, j] = True; a = True
                if i - t >= 3 and dn >= 2 and c > hi and s.V[i, j] >= 1.5 * s.vol20[i, j]: D4[i, j] = True; break
                dn += c <= hi
        return {"D0": D0, "D1": D1, "D3": D3, "D4": D4}


# ── 일봉 매매 ─────────────────────────────────────────
class Trades:
    """(t, j) 사건. how = '종가'면 t일 종가, '시가'면 t+1일 시가에 산다. 보유 h거래일 뒤 종가."""
    def __init__(s, B, m, how, last=7):
        t, j = np.where(m); T = len(B.d); s.B, s.how = B, how; b = t if how == "종가" else t + 1; k = (b + last < T) & (B.g[t, j] >= 0); t, j, b = t[k], j[k], b[k]
        lim = (B.C[t, j] / B.pc[t, j] >= 1.295) if how == "종가" else (B.halt[b, j] | (B.Of[b, j] / B.Cf[t, j] >= 1.295)); bad = B.bad[np.minimum(b[:, None] + np.arange(0, last), T - 1), j[:, None]].any(1); s.lost = int(bad.sum()); k = ~lim & ~bad & np.isfinite(B.C[b, j]) & (B.C[b, j] > 0); s.stuck = int(lim.sum())
        s.t, s.j, s.b = t[k], j[k], b[k]; s.g = B.g[s.t, s.j]; ix = s.b[:, None] + np.arange(last + 1); J = s.j[:, None]; s.O, s.H, s.L, s.C = (np.where(B.halt[ix, J], B.Cf[ix, J], a[ix, J]) for a in (B.O, B.H, B.L, B.C)); s.halt = B.halt[ix, J]; s.pc = np.c_[B.pc[s.b, s.j], s.C[:, :-1]]; s.p = s.C[:, 0] if how == "종가" else s.O[:, 0]
        s.dvd = np.cumsum(np.c_[np.zeros(len(s.t)), np.nan_to_num(B.Q[ix[:, 1:], J])], 1); vi = B.H[s.b, s.j] >= 1.10 * B.O[s.b, s.j]; vi |= B.L[s.b, s.j] <= .90 * B.O[s.b, s.j]; s.vi = vi; s.sl = B.slip[s.t, s.j] + .003 * vi; s.cb = FEE + s.sl; s.cs = FEE + s.sl + B.tx[s.b, s.j]; s.day = B.d[s.b]; s.V = B.V[ix, J]; s.vm = B.vol20[s.t, s.j]
        # 비교: 같은 때 사서 같은 때 판 지수·같은 테마 상위 5(자기 제외)
        q = np.where(B.kq[s.j] & (B.kqi is not None) & np.isfinite(B.Cf[s.b, B.kqi if B.kqi is not None else 0]), B.kqi if B.kqi is not None else B.kd, B.kd); s.q = q; a0 = B.Cf[s.b, q] if how == "종가" else B.Of[s.b, q]; s.bq = B.Cf[ix, q[:, None]] / a0[:, None] - 1; s.bqo = B.Of[ix, q[:, None]] / a0[:, None] - 1; s.th = np.full((len(s.t), last + 1), np.nan)
        for n, (t_, j_, b_) in enumerate(zip(s.t, s.j, s.b)):
            if B.ind[j_] < 0: continue
            c = np.where(B.top[t_] & (B.ind == B.ind[j_]))[0]; c = c[c != j_]
            if len(c) >= 3: a_ = B.Cf[b_, c] if how == "종가" else B.Of[b_, c]; s.th[n] = np.nanmean(B.Cf[b_:b_ + last + 1, c] / a_, 1) - 1
        s.res = np.full(len(s.t), np.nan)
        for w in (20, 60): h = getattr(B, f"hh{w}", None); h = roll(np.where(B.halt, np.nan, B.H), w, "max", w // 2) if h is None else h; setattr(B, f"hh{w}", h); r = h[s.t, s.j]; r = np.where(r > s.p * 1.005, r, np.nan); s.res = np.fmin(s.res, r)

    def hold(s, h):
        """h거래일 뒤 종가. 하한가·거래정지면 다음 날 시가까지 미룬다(최대 이틀)."""
        n = len(s.t); k = np.full(n, h); x = s.C[:, h].copy()
        for a in (1, 2):
            if h + a >= s.C.shape[1]: break
            m = (k == h + a - 1) & (s.halt[np.arange(n), k] | (s.C[np.arange(n), k] / s.pc[np.arange(n), k] <= .705)); k[m] += 1; x[m] = s.O[m, h + a]
        return s.net(x, k, 1.), k

    def net(s, x, k, sl): n = np.arange(len(s.t)); return (x * (1 - s.cs - (sl - 1.) * s.sl) + s.dvd[n, k] * .846) / (s.p * (1 + s.cb)) - 1

    def run(s, h, tp=None, sl=None):
        """일봉 안에서 익절·손절. 같은 날 둘 다 닿으면 손절 먼저. 종가에 산 날은 다음 날부터 본다."""
        n = len(s.t); I = np.arange(n); got, day = np.full(n, np.nan), np.full(n, h); live = np.ones(n, bool); p = s.p; half = np.zeros(n, bool); part = np.zeros(n); fr = np.ones(n); s0 = 0 if s.how == "시가" else 1; lo0 = s.L[:, 0]
        tgt = np.full(n, np.inf) if tp in (None, "없음") else np.where(np.isfinite(s.res), s.res * .997, np.inf) if tp == "저항 앞" else p * (1.02 if tp == "절반 뒤 본전" else 1 + float(tp[1:-1]) / 100); st = np.full(n, -np.inf); st = p * (1 - float(sl[1:-1]) / 100) if sl and sl[0] == "−" else st; nxt = np.zeros(n, bool); br = lo0 if sl == "지지선 붕괴" else np.where(np.isfinite(s.H[:, 0]), s.H[:, 0], np.inf) * 0
        def out(m, x, k, z=1.): got[m] = part[m] + fr[m] * s.net(np.where(m, x, 1.), np.full(n, k), z)[m]; day[m] = k; live[m] = False
        for k in range(s0, h + 1):
            O, H, Lo, C = s.O[:, k], s.H[:, k], s.L[:, k], s.C[:, k]; ok = ~s.halt[:, k]; m = live & nxt & ok; out(m, O, k)
            m = live & ok & (Lo <= st) & ((k > 0) | (s.how == "시가")); out(m, np.where(k > s0 or s.how == "종가", np.minimum(O, st), st), k, 2.)
            m = live & ok & (H > tgt * 1.001); x = np.where((k > 0), np.maximum(O, tgt), tgt)
            if tp == "절반 뒤 본전": m &= ~half; part[m] += .5 * s.net(np.where(m, x, 1.), np.full(n, k), 1.)[m]; fr[m] = .5; half |= m; st = np.where(half, p, st)
            else: out(m, x, k)
            if sl == "지지선 붕괴": nxt = live & (C < lo0) & (k > 0)
            elif sl == "거래량 동반 하락": nxt = live & (C < O) & (C < s.pc[:, k]) & (s.V[:, k] >= 1.5 * s.vm) & (k > 0)
            elif sl == "돌파 실패": nxt = live & (C < p) & (k > 0)
            elif sl == "시간 손절": nxt = live & (k == 1) & (C <= p)
            elif sl == "테마 동반 약세": nxt = live & (s.th[:, k] - s.bq[:, k] <= -.02) & (k > 0)
        m = live; out(m, s.C[:, h], h); return got, day


def clus(x, day): return R.clus(np.asarray(x, float), np.asarray(day)) if len(x) > 5 else (len(x), np.nan, 1.)


def stat(r, q, th, day, sp):
    w = (day >= sp[0]) & (day <= sp[1]) & np.isfinite(r); a = r[w]; e = (r - q)[w]; f = (r - th)[w]; f = f[np.isfinite(f)]; return {"n": int(w.sum()), "날": int(len(np.unique(day[w]))), "평균": float(a.mean()) if len(a) else np.nan, "승률": float((a > 0).mean()) if len(a) else np.nan, "지수초과": float(np.nanmean(e)) if len(e) else np.nan, "테마초과": float(f.mean()) if len(f) else np.nan, "p": float(clus(e[np.isfinite(e)], day[w][np.isfinite(e)])[2]), "나쁜10%": float(np.quantile(a, .1)) if len(a) > 9 else np.nan}


def judge(C):
    """판정 칸 전체 Holm. C = {이름: {'①','②','p'}}."""
    k = sorted(C, key=lambda x: C[x]["p"]); m, o = 0., {}
    for i, x in enumerate(k): m = max(m, min(1., C[x]["p"] * (len(k) - i))); o[x] = m
    ok = lambda c: all(c[s]["n"] >= 100 and c[s]["평균"] > 0 and c[s]["지수초과"] > 0 and c[s]["테마초과"] > 0 for s in ("①", "②")); return [x for x in k if ok(C[x]) and o[x] < .05], sorted([x for x in k if ok(C[x]) and C[x]["①"]["p"] < .05], key=lambda x: C[x]["①"]["p"]), o


def cell(r, q, th, day, SP): z = {s: stat(r, q, th, day, sp) for s, sp in SP.items()}; w = np.isfinite(r) & np.isfinite(q) & (day >= SP["①"][0]); z["p"] = float(clus((r - q)[w], day[w])[2]); return z
def txt(c): return "  ".join(f"{s} {c[s]['n']:>5}건 {c[s]['평균']*100:+.2f}% 승률 {c[s]['승률']*100:.0f}% 지수 대비 {c[s]['지수초과']*100:+.2f} 테마 대비 {c[s]['테마초과']*100:+.2f}" for s in ("①", "②"))


# ── 60분봉 ────────────────────────────────────────────
class Hour:
    """(날, 종목, 7봉) 60분봉판. 봉 시각은 9시~15시. 값이 없으면 직전 값."""
    def __init__(s, D, B):
        s.B = B; h = D["h60"]; s.t = [t for t in h if t in B.ix]; s.d = B.d[B.d >= 20231227]; s.off = len(B.d) - len(s.d); T, N = len(s.d), len(s.t); s.O, s.H, s.L, s.C, s.V = (np.full((T, N, 7), np.nan) for _ in range(5)); s.j = np.array([B.ix[t] for t in s.t])
        for n, t in enumerate(s.t):
            o = h[t]; i = np.searchsorted(s.d, o["d"]); k = (i < T) & (s.d[np.minimum(i, T - 1)] == o["d"]) & (o["m"] >= 540) & (o["m"] < 960); b = np.clip((o["m"][k] - 540) // 60, 0, 6); x = o["x"][k].astype(float)
            for a, z in zip((s.O, s.H, s.L, s.C, s.V), x.T): a[i[k], n, b] = z
        # 일봉과 분할 단위가 다르면(그날 종가 비율이 0.97~1.03을 벗어남) 그날은 쓰지 않는다
        dc = B.C[s.off:][:, s.j]; last = pd.DataFrame(s.C.reshape(T * N, 7)).ffill(axis=1).to_numpy()[:, 6].reshape(T, N)
        with np.errstate(invalid="ignore", divide="ignore"): bad = ~(np.abs(last / dc - 1) < .03) | ~np.isfinite(s.C[:, :, 0]) | (np.isfinite(s.C).sum(2) < 6)
        s.ok = ~bad & ~B.bad[s.off:][:, s.j]; f = pd.DataFrame(s.C.reshape(T * N, 7)).ffill(axis=1).to_numpy().reshape(T, N, 7); s.C = f; s.V = np.nan_to_num(s.V)
        for a in (s.O, s.H, s.L): m = ~np.isfinite(a); a[m] = f[m]
        v = np.maximum(s.V, 0); tp = (s.H + s.L + s.C) / 3; cv = np.cumsum(v, 2); s.cv = cv; s.vw = np.where(cv > 0, np.cumsum(tp * v, 2) / np.where(cv > 0, cv, 1), s.C); s.val = np.cumsum(s.C * v, 2); p = np.vstack([np.full((1, N), np.nan), np.where(s.ok, dc, np.nan)[:-1]]); s.pc = pd.DataFrame(B.Cf[:, s.j]).shift(1).to_numpy()[s.off:]
        s.a10 = np.stack([lag(roll(cv[:, :, b], 10, m=5)) for b in range(7)], 2); s.g = B.g[s.off:][:, s.j]; gy = np.vstack([np.full((1, N), -1), s.g[:-1]]); small = (B.cap[s.off:][:, s.j] < 5e11); s.gy, s.small = gy, small
        k = s.t.index("069500.KS"); s.kx = s.C[:, k] / s.pc[:, [k]] - 1; s.K = k; s.Q = s.t.index("229200.KS") if "229200.KS" in s.t else k; s.r = s.C / s.pc[:, :, None] - 1
        # 분봉을 받은 종목은 '언젠가 거래대금이 터진 종목'이라 미래가 섞인다 → 그 시각까지 이미 조건을 채운 종목만 쓴다
        va = np.where(B.etf[None] | (B.val < 1e10), 0, B.val); o = np.argsort(-va, 1); rr = np.empty_like(o); np.put_along_axis(rr, o, np.broadcast_to(np.arange(va.shape[1]), o.shape), 1); qd = (va >= 1e10) & ((rr < 60) | (B.vr >= 3)); known = lag(roll(qd.astype(float), 20, "max", 1))[s.off:][:, s.j] > 0; v2 = B.v20[s.off:][:, s.j]; s.seen = known[:, :, None] | B.etf[s.j][None, :, None] | ((s.val >= 1e10) & (s.val >= 3 * v2[:, :, None]))
        # 봉마다 테마(업종) 강도 — 이 판에 있는 종목 가운데 전날까지 20일 평균 거래대금 10억↑
        ind = B.ind[s.j]; big = (B.v20[s.off:][:, s.j] >= 1e9) & s.ok; s.ind = ind; U = [u for u in np.unique(ind) if u >= 0 and (ind == u).sum() >= 5]; s.lead = np.zeros((T, N, 7), bool); s.top = np.zeros((T, N, 7), bool); X = np.full((T, len(U), 7), -np.inf)
        for u, q in enumerate(U):
            m = np.where(ind == q)[0]; bb = big[:, m]
            for b in range(7):
                v_ = np.where(bb, s.val[:, m, b], -1.); o = np.argsort(-v_, 1); rr = np.empty_like(o); np.put_along_axis(rr, o, np.broadcast_to(np.arange(len(m)), o.shape), 1); t5 = (rr < 5) & bb; n = bb.sum(1); rt = np.where(np.isfinite(s.r[:, m, b]), s.r[:, m, b], 0); tm = np.where(t5, rt, 0).sum(1) / np.maximum(t5.sum(1), 1); up = (bb & (rt > 0)).sum(1) / np.maximum(n, 1); hv = np.where(bb, s.cv[:, m, b] * s.C[:, m, b], 0).sum(1) / np.maximum(np.where(bb, np.nan_to_num(s.a10[:, m, b]) * s.C[:, m, b], 0).sum(1), 1); X[:, u, b] = np.where((n >= 5) & (up >= .6) & (hv >= 1.5), tm - s.kx[:, b], -np.inf); s.top[:, m, b] = t5
        for b in range(7):
            o = np.argsort(-X[:, :, b], 1)[:, :3]
            for i in range(3): ok = np.isfinite(X[np.arange(T), o[:, i], b]) & (X[np.arange(T), o[:, i], b] > 0); q = np.array(U)[o[:, i]]; s.lead[:, :, b] |= ok[:, None] & (ind[None] == q[:, None])

    def entries(s):
        T, N, _ = s.C.shape; g0 = s.gy.copy(); E = {}; liq = s.ok & np.isfinite(s.pc) & (g0 >= 0); a = lambda b: s.C[:, :, b]
        with np.errstate(invalid="ignore"):
            for n in ("H1", "H2", "H3"):
                m = np.zeros((T, N, 7), bool); hit = np.zeros((T, N), bool)
                for b in range(0 if n == "H3" else 1, 1 if n == "H3" else 6):
                    c = (a(b) > s.H[:, :, 0]) & (a(b - 1) <= s.H[:, :, 0]) & (a(b) > s.vw[:, :, b]) if n == "H1" else (s.r[:, :, b - 1] >= .03) & (s.L[:, :, b] <= s.vw[:, :, b] * 1.005) & (a(b) > s.vw[:, :, b]) & (a(b) > a(b - 1)) if n == "H2" else (s.r[:, :, 0] - s.kx[:, None, 0] >= .02) & (s.r[:, :, 0] >= .02) & (s.r[:, :, 0] <= .15) & (a(0) > s.vw[:, :, 0])
                    c = c & liq & ~hit & (s.val[:, :, b] >= 3e8) & s.seen[:, :, b]; m[:, :, b] = c; hit |= c
                rv = np.stack([s.cv[:, :, b] / np.where(s.a10[:, :, b] > 0, s.a10[:, :, b], np.nan) for b in range(7)], 2); E[n, "그대로"] = m; E[n, "주도 테마"] = m & s.lead; E[n, "교차 근거"] = m & s.lead & (rv >= 2) & (s.r - s.kx[:, None, :] >= .02)
        return E


HH = ["1시간", "2시간", "당일 종가", "1일", "2일", "3일", "5일"]
class HTrades:
    """60분봉 사건. fill = '실시간'(다음 봉 시가) / '지연'(다음 봉 종가). 값은 뒤로 이어 붙인 봉 배열(당일 + 5거래일)."""
    def __init__(s, X, m, fill, days=6):
        B = X.B; T = len(X.d); t, j, b = np.where(m); k = (t + days < T) & (b < 6); t, j, b = t[k], j[k], b[k]; ix = t[:, None] + np.arange(days); f = lambda a: a[ix, j[:, None]].reshape(len(t), days * 7); s.O, s.H, s.L, s.C, s.VW, s.V = (f(a) for a in (X.O, X.H, X.L, X.C, X.vw, X.V)); okd = X.ok[ix, j[:, None]].all(1); s.lost = int((~okd).sum())
        i = np.arange(len(t)); e = b + 1; p = s.O[i, e] if fill == "실시간" else s.C[i, e]; pc = X.pc[t, j]; k = okd & np.isfinite(p) & (p > 0) & (p / pc < 1.295) & np.isfinite(s.C).all(1); s.X = X; s.fill = fill; s.t, s.j, s.b, s.e, s.p = t[k], j[k], b[k], e[k], p[k]
        for n in ("O", "H", "L", "C", "VW", "V"): setattr(s, n, getattr(s, n)[k])
        g = X.gy[s.t, s.j].copy(); hot = X.small[s.t, s.j] & (X.r[s.t, s.j, s.b] >= .10) & (X.val[s.t, s.j, s.b] >= 1e10); g[hot & (g < 4)] = 2; s.g = g; bj = X.j[s.j]; s.day = X.d[s.t]; op = X.O[s.t, s.j, 0]; hh = np.maximum.accumulate(X.H[s.t, s.j], 1)[np.arange(len(s.t)), s.e]; s.vi = hh >= 1.10 * op
        tk = ticks(s.p, B.kq[bj], s.day, B.etf[bj]) / s.p; s.sl = np.maximum(tk, .0005) + np.where(g == 2, .003, np.where((g == 1) | (g == 3), .001, 0.)) + .003 * s.vi; s.cb = FEE + s.sl; s.cs = FEE + s.sl + np.where(B.etf[bj], 0., tax(s.day)); s.cost = s.cb + s.cs
        q = np.where(B.kq[bj], X.Q, X.K); s.QC = X.C[s.t[:, None] + np.arange(days), q[:, None]].reshape(len(s.t), days * 7); s.QO = X.O[s.t[:, None] + np.arange(days), q[:, None]].reshape(len(s.t), days * 7); i = np.arange(len(s.t)); s.q0 = (s.QO if fill == "실시간" else s.QC)[i, s.e]; s.T0 = np.full((len(s.t), days * 7), np.nan)
        for n in range(len(s.t)):
            if X.ind[s.j[n]] < 0: continue
            c = np.where(X.top[s.t[n], :, s.b[n]] & (X.ind == X.ind[s.j[n]]))[0]; c = c[c != s.j[n]]
            if len(c) >= 3: A = X.C[s.t[n]:s.t[n] + days, c].transpose(1, 0, 2).reshape(len(c), days * 7); a0 = (X.O if fill == "실시간" else X.C)[s.t[n], c, s.e[n]]; s.T0[n] = np.nanmean(A / a0[:, None], 0) - 1
        s.hi0 = X.H[s.t, s.j, 0]; s.lo0 = np.minimum.accumulate(X.L[s.t, s.j], 1)[i, s.b]; h = [np.fmax.accumulate(np.where(np.isfinite(z), z, -np.inf))[-1] if len(z) else np.nan for z in ()]
        r = np.full(len(s.t), np.nan)
        for w in (20, 60): hh = getattr(B, f"hh{w}", None); hh = roll(np.where(B.halt, np.nan, B.H), w, "max", w // 2) if hh is None else hh; setattr(B, f"hh{w}", hh); z = hh[X.off + s.t - 1, bj]; r = np.fmin(r, np.where(z > s.p * 1.005, z, np.nan))
        s.res = r

    def end(s, h): return {"1시간": np.minimum(s.e + (0 if s.fill == "실시간" else 1), 6), "2시간": np.minimum(s.e + (1 if s.fill == "실시간" else 2), 6), "당일 종가": np.full(len(s.t), 6)}.get(h) if h in HH[:3] else np.full(len(s.t), 6 + 7 * int(h[0]))
    def net(s, x, sl=1.): return x * (1 - s.cs - (sl - 1) * s.sl) / (s.p * (1 + s.cb)) - 1
    def hold(s, h): i = np.arange(len(s.t)); k = s.end(h); return s.net(s.C[i, k]), k
    def cmp(s, k): i = np.arange(len(s.t)); return s.QC[i, k] / s.q0 - 1, s.T0[i, k]

    def run(s, h, tp=None, sl=None):
        n = len(s.t); i = np.arange(n); end = s.end(h); got, day = np.full(n, np.nan), end.copy(); live = np.ones(n, bool); p = s.p; half = np.zeros(n, bool); part = np.zeros(n); fr = np.ones(n); nxt = np.zeros(n, bool); tgt = np.full(n, np.inf) if tp in (None, "없음") else np.where(np.isfinite(s.res), s.res * .997, np.inf) if tp == "저항 앞" else p * (1.02 if tp == "절반 뒤 본전" else 1 + float(tp[1:-1]) / 100); st = p * (1 - float(sl[1:-1]) / 100) if sl and sl[0] == "−" else np.full(n, -np.inf); vm = np.stack([s.V[i, np.maximum(s.b - a, 0)] for a in range(3)], 1).mean(1)
        def out(m, x, k, z=1.): got[m] = part[m] + fr[m] * s.net(np.where(m, x, 1.), z)[m]; day[m] = k; live[m] = False
        for k in range(int(s.e.min()), int(end.max()) + 1):
            O, H, Lo, C = s.O[:, k], s.H[:, k], s.L[:, k], s.C[:, k]; on = live & ((k >= s.e) if s.fill == "실시간" else (k > s.e)) & (k <= end); m = on & nxt; out(m, O, k); on &= live; first = k == s.e
            m = on & (Lo <= st); out(m, np.where(first, st, np.minimum(O, st)), k, 2.); on &= live; m = on & (H > tgt * 1.001); x = np.where(first, tgt, np.maximum(O, tgt))
            if tp == "절반 뒤 본전": m &= ~half; part[m] += .5 * s.net(np.where(m, x, 1.))[m]; fr[m] = .5; half |= m; st = np.where(half, p, st)
            else: out(m, x, k)
            on &= live; dn = C < O
            nxt = {"VWAP 이탈": on & (C < s.VW[:, k]), "돌파 실패": on & (C < s.hi0), "지지선 붕괴": on & (C < s.lo0), "거래량 동반 하락": on & dn & (s.V[:, k] >= 1.5 * vm), "테마 동반 약세": on & (s.T0[:, k] - (s.QC[:, k] / s.q0 - 1) <= -.02), "시간 손절": on & (k == s.e + 1 + (s.fill != "실시간")) & (C <= p)}.get(sl, np.zeros(n, bool)); m = live & (k == end); out(m, C, k)
        return got, day


# ── 5분봉(탐색) ─────────────────────────────────────────
def five(D, B):
    """최근 60일 5분봉: 시초가 30분 범위 돌파 · VWAP 눌림목 재돌파를 0·5·20분 늦게 샀을 때 5·15·30·60분 뒤 성적(비용 뒤)."""
    out = {}; bars = {}
    for t, o in D["m5"].items():
        if t not in B.ix or B.etf[B.ix[t]]: continue
        for d in np.unique(o["d"]):
            k = (o["d"] == d) & (o["m"] < 920); x = o["x"][k].astype(float); m = o["m"][k]; i = np.searchsorted(B.d, d)
            if len(x) < 60 or i >= len(B.d) or B.d[i] != d or i < 1: continue
            j = B.ix[t]; pc = B.Cf[i - 1, j]
            if not abs(x[-1, 3] / B.C[i, j] - 1) < .04 or not np.isfinite(pc) or B.g[i - 1, j] < 0: continue
            O, H, Lo, C, V = x.T; cv = np.cumsum(V); vw = np.cumsum((H + Lo + C) / 3 * V) / np.maximum(cv, 1); h0 = H[:6].max(); r = C / pc - 1; n = len(C); sm = B.cap[i - 1, j] < 5e11; cst = 2 * (FEE + max(float(ticks(np.array([C[0]]), np.array([B.kq[j]]), np.array([d]), np.array([False]))[0]) / C[0], .0005) + (.001 if B.g[i - 1, j] != 0 else 0)) + float(tax(np.array([d]))[0])
            a = np.where((np.arange(n) >= 6) & (C > h0) & (np.r_[np.inf, C[:-1]] <= h0) & (C > vw))[0]; b = np.where((np.arange(n) >= 6) & (np.r_[0, r[:-1]] >= .03) & (Lo <= vw * 1.003) & (C > vw) & (C > np.r_[np.inf, C[:-1]]))[0]
            for nm, z in (("시초가 범위 돌파", a[:1]), ("VWAP 눌림목 재돌파", b[:1])):
                for e in z:
                    for dl, q in ((0, 1), (5, 2), (20, 5)):
                        if e + q >= n: continue
                        p = O[e + q]; g = [O[min(e + q + w, n - 1)] / p - 1 - cst if e + q + w < n else np.nan for w in (1, 3, 6, 12)]; out.setdefault((nm, dl), []).append(g + [d])
    return {f"{a}|{b}": {"n": len(v), **{f"{w}분": [float(np.nanmean(np.array(v)[:, i])), float(np.nanmean(np.array(v)[:, i][np.isfinite(np.array(v)[:, i])] > 0))] for i, w in enumerate((5, 15, 30, 60))}} for (a, b), v in out.items()}


TPS = ["없음", "+1%", "+2%", "+3%", "+5%", "저항 앞", "절반 뒤 본전"]; SLF = ["−0.5%", "−1%", "−1.5%", "−2%", "−3%"]; SLD = ["돌파 실패", "지지선 붕괴", "거래량 동반 하락", "테마 동반 약세", "시간 손절"]


def study(D, out):
    B = Board(D); say("일봉판", B.C.shape, "테마", len(B.th), "· 주도 테마 하루 평균", round(float(B.lead.sum(1).mean()), 2)); E = B.entries(); res = {"테마수": len(B.th)}; J = {}; JT = {}
    how = {"D0": "종가", "D1": "종가", "D2": "시가", "D3": "종가", "D4": "종가"}; Q = {n: Trades(B, E["D1" if n == "D2" else n], h) for n, h in how.items()}; say("일봉 사건", {n: len(q.t) for n, q in Q.items()}, "· 상한가 등으로 못 산 것", {n: q.stuck for n, q in Q.items()}, "· 자료 오류로 뺀 것", {n: q.lost for n, q in Q.items()})
    allm = np.zeros_like(E["D0"]); rng = np.random.default_rng(7); ok = (B.g >= 0) & (B.g < 4) & (B.d[:, None] >= 20130101) & ~B.bad; i = np.argwhere(ok); i = i[rng.choice(len(i), min(60000, len(i)), replace=False)]; allm[i[:, 0], i[:, 1]] = True; base = Trades(B, allm, "종가")
    print("== 아무 날 아무 종목(기준) 종가 매수"); [print("  ", h, "일", txt(cell(base.hold(h)[0], base.bq[np.arange(len(base.t)), base.hold(h)[1]], base.th[np.arange(len(base.t)), base.hold(h)[1]], base.day, SPD))) for h in HD]
    print("== 일봉 진입 × 보유 (전체 종목군)"); res["일봉"] = {}; dd = lambda q, k: (q.bq[np.arange(len(q.t)), k], q.th[np.arange(len(q.t)), k])
    for n, q in Q.items():
        for h in HD:
            r, k = q.hold(h); a, b = dd(q, k); c = cell(r, a, b, q.day, SPD); res["일봉"][f"{n}|{h}|전체"] = c; print(f"  {n} {h}일 {txt(c)}")
            for g in range(6):
                w = q.g == g
                if w.sum() < MIN: continue
                c = cell(r[w], a[w], b[w], q.day[w], SPD); res["일봉"][f"{n}|{h}|{GRP[g]}"] = c
                if g < 3 and n != "D0": J[f"{n}|{h}|{GRP[g]}"] = c
    print("== 종목군별(1일·5일)")
    for n in Q:
        for h in (1, 5):
            for g in GRP[:4]:
                c = res["일봉"].get(f"{n}|{h}|{g}")
                if c: print(f"  {n} {h}일 {g:<9} {txt(c)}")
    q = Q["D1"]; res["청산일봉"] = {}; print("== D1 청산 비교(3일)")
    for tp in TPS: r, k = q.run(3, tp); a, b = dd(q, k); c = cell(r, a, b, q.day, SPD); res["청산일봉"]["익절 " + tp] = c; print(f"  익절 {tp:<9} {txt(c)}")
    for sl in SLF + SLD: r, k = q.run(3, None, sl); a, b = dd(q, k); c = cell(r, a, b, q.day, SPD); res["청산일봉"]["손절 " + sl] = c; print(f"  손절 {sl:<9} {txt(c)}")
    r0 = q.hold(3)[0]; w = q.day >= 20130101; g1 = q.O[:, 1] / q.C[:, 0] - 1; res["갭"] = {"다음날 갭 평균": float(g1[w].mean()), "−3%보다 나쁜 갭": float((g1[w] < -.03).mean()), "VI 근접": float(q.vi[w].mean()), "거래정지·하한가로 늦게 팔림": float((q.hold(3)[1][w] > 3).mean())}; print("  위험", {k: round(v, 4) for k, v in res["갭"].items()})
    say("일봉 끝"); X = Hour(D, B); say("60분봉판", X.C.shape, "쓸 수 있는 칸", round(float(X.ok.mean()), 2)); H = X.entries(); res["60분"] = {}; print("== 60분봉 진입 × 보유 (㉠ 그대로 ㉡ 주도 테마 ㉢ 교차 근거 · 실시간/지연)"); Z = {}
    for (n, v), m in H.items():
        for fl in ("실시간", "지연"):
            q = HTrades(X, m, fl); Z[n, v, fl] = q
            if fl == "지연" and v == "그대로": print(f"  {n} 뒤 5일 안에 거래정지·분봉 빠짐으로 뺀 사건 {q.lost} / {q.lost + len(q.t)}")
            if len(q.t) < MIN: print("  ", n, v, fl, len(q.t), "건 — 너무 적음"); continue
            for h in HH:
                r, k = q.hold(h); a, b = q.cmp(k); c = cell(r, a, b, q.day, SPH); res["60분"][f"{n}|{v}|{fl}|{h}|전체"] = c
                if h in ("1시간", "당일 종가", "1일", "5일"): print(f"  {n} {v:<5} {fl:<3} {h:<5} {txt(c)}")
                if v == "교차 근거" or fl == "지연":
                    for g in range(6):
                        w = q.g == g
                        if w.sum() < min(20, MIN): continue
                        c = cell(r[w], a[w], b[w], q.day[w], SPH); res["60분"][f"{n}|{v}|{fl}|{h}|{GRP[g]}"] = c
                        if v == "교차 근거" and fl == "지연" and g < 3: J[f"{n}|{h}|{GRP[g]}"] = c
        say(n, v)
    res["비용"] = {g: float(np.median(Z["H1", "그대로", "지연"].cost[Z["H1", "그대로", "지연"].g == i])) for i, g in enumerate(GRP) if (Z["H1", "그대로", "지연"].g == i).any()}; print("왕복 비용(중앙값)", {k: round(v * 100, 2) for k, v in res["비용"].items()})
    res["청산60"] = {}; print("== 60분봉 교차 근거(지연) 청산 비교 — 1일 보유")
    for n in ("H1", "H2", "H3"):
        q = Z[n, "교차 근거", "지연"]
        if len(q.t) < MIN: continue
        for lab, tp, sl in [("익절 " + x, x, None) for x in TPS] + [("손절 " + x, None, x) for x in SLF + ["VWAP 이탈"] + SLD]: r, k = q.run("1일", tp, sl); a, b = q.cmp(k); c = cell(r, a, b, q.day, SPH); res["청산60"][f"{n}|{lab}"] = c; print(f"  {n} {lab:<12} {txt(c)}")
    # ETF는 업종(테마)이 없어 '주도 테마·교차 근거'를 만들 수 없다 → '그대로'만, 판정 칸에는 넣지 않고 따로 적는다(사전 등록 §6)
    res["ETF"] = {}; print("== ETF 따로 보기(그대로 · 지연) — 판정에 넣지 않음")
    for n in ("H1", "H2", "H3"):
        q = Z[n, "그대로", "지연"]; e = np.array([B.t[x] for x in X.j[q.j]])
        for g in (4, 5):
            w = q.g == g
            if w.sum() < 20: print(f"  {n} {GRP[g]} {int(w.sum())}건 — 너무 적음"); continue
            for h in HH: r, k = q.hold(h); a, b = q.cmp(k); c = cell(r[w], a[w], b[w], q.day[w], SPH); res["ETF"][f"{n}|{GRP[g]}|{h}"] = c; print(f"  {n} {GRP[g]:<7} {h:<5} {txt(c)}")
            for lab, tp, sl in [("익절 " + x, x, None) for x in TPS] + [("손절 " + x, None, x) for x in SLF + ["VWAP 이탈"] + [z for z in SLD if z != "테마 동반 약세"]]: r, k = q.run("1일", tp, sl); a, b = q.cmp(k); c = cell(r[w], a[w], b[w], q.day[w], SPH); res["ETF"][f"{n}|{GRP[g]}|{lab}"] = c; print(f"  {n} {GRP[g]:<7} {lab:<12} {txt(c)}")
            print("   많이 나온 것", {t: int(m) for t, m in zip(*[z[:6] for z in (lambda u, m: (u[np.argsort(-m)], np.sort(m)[::-1]))(*np.unique(e[w], return_counts=True))])})
    # 15:10 판정과 실제 종가 판정이 얼마나 같은가: 60분봉 14시 봉 종가(15시 직전)로 본 대장주 조건
    dj = X.j; T = len(X.d); D1 = E["D1"][X.off:][:, dj]; r5 = X.C[:, :, 5] / X.pc - 1; v5 = X.val[:, :, 5]; vr = v5 / B.v20[X.off:][:, dj]; ld = X.lead[:, :, 5]; early = (r5 >= .03) & (r5 <= .15) & (vr >= 2.6) & ld & X.ok; both = D1 & X.ok; res["종가판정"] = {"실제": int(both.sum()), "14시까지로 찾은 것": int((both & early).sum()), "14시까지 판정 수": int(early.sum())}; print("종가 매수 판정", res["종가판정"])
    try: res["5분"] = five(D, B); print("== 5분봉(최근 60일 · 탐색)"); [print("  ", k, v) for k, v in res["5분"].items()]
    except Exception as x: print("5분봉 실패", repr(x)[:200])
    ps, fw, hp = judge(J); print("== 판정 칸", len(J), "· 통과", ps, "· 전진 관찰 후보", fw[:8]); res.update(판정칸=len(J), 통과=ps, 후보=fw, Holm={k: hp[k] for k in (ps + fw)}); best = sorted(J, key=lambda x: J[x]["①"]["p"] if J[x]["①"]["지수초과"] > 0 else 9)[:10]; print("  ①에서 가장 좋았던 10칸"); [print(f"    {x:<24} {txt(J[x])} p① {J[x]['①']['p']:.3f} Holm {hp[x]:.2f}") for x in best]; res["위"] = {x: J[x] for x in best}
    # 계좌: 후보 하나(없으면 ① p가 가장 작은 칸을 관찰용으로)
    if not (ps or fw or best): print("고를 칸 없음(시험 자료)"); return
    pk = (ps or fw or best)[0]; n, h, g = pk.split("|"); gi = GRP.index(g); q = Q[n] if n[0] == "D" else Z[n, "교차 근거", "지연"]; h_ = int(h) if n[0] == "D" else h; r, k = q.hold(h_); w = np.where(q.g == gi)[0]; res["고른 것"] = {"규칙": pk, "종류": "통과" if ps else "전진 관찰 후보" if fw else "관찰용(미통과)"}; dts = B.d if n[0] == "D" else X.d; days = np.ceil((k + 1) / 7).astype(int) - 1 if n[0] == "H" else k; b0 = q.b if n[0] == "D" else q.t; ac = book(dts, b0[w], days[w], r[w], [str(B.t[q.j[i]] if n[0] == "D" else X.t[q.j[i]]) for i in w], np.array([B.val[q.t[i], q.j[i]] if n[0] == "D" else X.val[q.t[i], q.j[i], q.b[i]] for i in w])); kx = B.Cf[-len(dts):, B.kd]; s0 = int(np.searchsorted(dts, 20130101)) if n[0] == "D" else 11; bh = kx[-1] / kx[s0] - 1; res["고른 것"].update(끝=ac["끝"], 매매=ac["n"], 승률=ac["승률"], 낙폭=ac["낙폭"], KODEX200=float(bh), 못산것=ac["못산것"]); print("== 계좌", res["고른 것"])
    nm = {t: D["info"].get(t, {}).get("name", t) for t in B.t}; res["고른 것"]["기록"] = [[*x, nm.get(x[1], x[1])] for x in ac["log"][-60:]]; res["고른 것"]["곡선"] = ac["곡선"]
    # 오늘 상태(12-24 종가): 주도 테마와 대장주
    t = len(B.d) - 1; res["오늘"] = {"d": int(B.d[t]), "주도 테마": [[B.th[k], float(B.tm[t, k]), float(B.tup[t, k]), float(B.tvr[t, k])] for k in np.argsort(-np.where(B.lead[t], B.x[t], -np.inf))[:3] if B.lead[t, k]], "대장주": [[str(B.t[j]), nm[B.t[j]], float(B.ret[t, j]), float(B.vr[t, j])] for j in np.where(E["D1"][t])[0]], "눌림목": [[str(B.t[j]), nm[B.t[j]]] for j in np.where(E["D3"][t])[0]], "재돌파": [[str(B.t[j]), nm[B.t[j]]] for j in np.where(E["D4"][t])[0]]}; print("오늘", json.dumps(res["오늘"], ensure_ascii=False)[:900])
    os.makedirs(out, exist_ok=True); json.dump(res, open(os.path.join(out, "kd.json"), "w"), ensure_ascii=False, default=float); keep = {k: v for k, v in res.items() if k not in ("일봉", "60분")}; keep["일봉"] = {k: v for k, v in res["일봉"].items()}; keep["60분"] = {k: v for k, v in res["60분"].items() if "|전체" in k or "교차 근거|지연" in k}; print("@@KD" + base64.b64encode(gzip.compress(json.dumps(keep, ensure_ascii=False, default=lambda x: round(float(x), 6)).encode())).decode() + "@@"); say("끝")


def book(d, b, k, r, t, val, seed=1e7, w=.2, mx=5):
    """날짜순 계좌: 한 종목 20%, 많아야 5종목. 같은 날은 거래대금 큰 순서."""
    o = np.lexsort((-val, b)); cash, held, log, miss, eq = seed, [], [], 0, {}
    for i in o:
        for h in sorted([h for h in held if h[0] <= b[i]]): cash += h[1]; eq[int(d[min(h[0], len(d) - 1)])] = cash + sum(x[2] for x in held if x is not h); held.remove(h)
        if len(held) >= mx or any(h[3] == t[i] for h in held): miss += 1; continue
        a = min(w * (cash + sum(h[2] for h in held)), cash)
        if a <= 0: miss += 1; continue
        cash -= a; e = int(b[i] + max(k[i], 0)); held.append((e, a * (1 + r[i]), a, t[i])); log.append([int(d[b[i]]), t[i], int(d[min(e, len(d) - 1)]), round(a), round(a * r[i])])
    for h in sorted(held): held = [x for x in held if x is not h]; cash += h[1]; eq[int(d[min(h[0], len(d) - 1)])] = cash + sum(x[2] for x in held)
    v = np.array([seed] + [eq[x] for x in sorted(eq)]); x = np.array([z[4] for z in log]); s = max(1, len(v) // 300); return {"끝": float(cash), "n": len(log), "승률": float((x > 0).mean()) if len(x) else np.nan, "낙폭": float((v / np.maximum.accumulate(v) - 1).min()), "log": log, "못산것": miss, "곡선": [[k, round(eq[k] / 1e4, 1)] for k in sorted(eq)][::s]}


def fake(T=520, N=60, s=5):
    r = np.random.default_rng(s); d = np.array([int(x.strftime("%Y%m%d")) for x in pd.bdate_range("2024-06-03", periods=T)]); day, info, ind, h60, m5 = {}, {}, {}, {}, {}; F = r.normal(0, .015, (T, 6)); M = r.normal(0, .008, T)
    for n in range(N + 2):
        t = "069500.KS" if n == N else "229200.KS" if n == N + 1 else f"{n:06d}.{'KS' if n % 2 else 'KQ'}"; q = M + (F[:, n % 6] if n < N else 0) + (r.normal(0, .02, T) if n < N else 0); c = 10000 * np.cumprod(1 + q); o = np.r_[c[0], c[:-1]] * (1 + r.normal(0, .004, T)); h = np.maximum(o, c) * 1.01; l = np.minimum(o, c) * .99; v = 4e5 * np.exp(r.normal(0, .5, T) + 12 * np.abs(q)); day[t] = {"d": d, "x": np.c_[o, h, l, c, v].astype(np.float32), "div": [(int(d[100]), 100.)], "spl": []}
        if n < N: info[t] = {"name": t, "short": t, "cap": float(c[-1] * 1e7 * (n + 1)), "px": float(c[-1]), "yld": 0}; ind[t] = f"업종{n % 6}"
        a = np.linspace(0, 1, 8); px = o[:, None] + (c - o)[:, None] * a[None] + np.c_[np.zeros(T), r.normal(0, .003, (T, 6)) * c[:, None], np.zeros(T)]; O, C = px[:, :-1], px[:, 1:]; k = d >= 20240603; V = v[:, None] * r.dirichlet(np.ones(7) * 3, T); X = np.stack([O, np.maximum(O, C) * 1.002, np.minimum(O, C) * .998, C, V], 2); h60[t] = {"d": np.repeat(d, 7), "m": np.tile(540 + 60 * np.arange(7), T), "x": X.reshape(-1, 5).astype(np.float32)}
    return {"info": info, "ind": ind, "day": day, "sh": {t: [(20150101, 1e7)] for t in info}, "etf": ["069500.KS", "229200.KS"], "h60": h60, "m5": {}}


def selftest():
    global SPD, SPH, MIN
    D = fake(); B = Board(D); E = B.entries(); c = 400; b = Board(D, int(B.d[c - 1])); e = b.entries(); assert all((E[k][:c] == e[k]).all() for k in E) and (B.g[:c] == b.g).all(); print("통과 뒤를 잘라도 일봉 신호·종목군 같음", {k: int(v.sum()) for k, v in E.items()})
    q = Trades(B, E["D0"], "종가"); r, k = q.hold(2); i = 0; w = (q.C[i, 2] * (1 - q.cs[i]) + q.dvd[i, 2] * .846) / (q.p[i] * (1 + q.cb[i])) - 1; assert abs(r[i] - w) < 1e-12 and abs(q.p[i] - B.C[q.t[i], q.j[i]]) < 1e-9; q2 = Trades(B, E["D0"], "시가"); assert abs(q2.p[0] - B.O[q2.t[0] + 1, q2.j[0]]) < 1e-9; print("통과 종가·다음 날 시가 체결 손계산", len(q.t))
    a, _ = q.run(3); f, _ = q.hold(3); m = ~q.halt.any(1) & (q.hold(3)[1] == 3); assert np.allclose(a[m], f[m]); g, dy = q.run(3, "+2%"); u = q.H[:, 1] > q.p * 1.02 * 1.001; z = q.net(np.maximum(q.O[:, 1], q.p * 1.02), np.ones(len(q.t), int), 1.); assert np.allclose(g[u], z[u]) and (dy[u] == 1).all(); print("통과 익절 손계산")
    s, dy = q.run(3, "+1%", "−1%"); u = (q.L[:, 1] <= q.p * .99); assert (dy[u] == 1).all() and (s[u] < 0).all(); print("통과 같은 날 둘 다 닿으면 손절 먼저")
    n = 0; j = q.j[n]; pe = np.where(B.top[q.t[n]] & (B.ind == B.ind[j]))[0]; assert j not in pe[pe != j]; X = Hour(D, B); H = X.entries(); D2 = dict(D); cut = int(X.d[300]); D2["h60"] = {t: {k: v[o["d"] <= cut] for k, v in o.items()} for t, o in D["h60"].items()}; B2 = Board(D2, cut); X2 = Hour(D2, B2); H2 = X2.entries(); assert all((H[k][:301] == H2[k]).all() for k in H); print("통과 뒤를 잘라도 60분봉 신호 같음", {"·".join(k): int(v.sum()) for k, v in H.items()})
    h = HTrades(X, H["H1", "그대로"], "지연"); r, k = h.hold("1일"); i = 0; assert abs(h.p[i] - X.C[h.t[i], h.j[i], h.b[i] + 1]) < 1e-9 and k[i] == 13 and abs(h.C[i, 13] - X.C[h.t[i] + 1, h.j[i], 6]) < 1e-9; a, _ = h.run("1일"); assert np.allclose(a, r); h0 = HTrades(X, H["H1", "그대로"], "실시간"); assert abs(h0.p[0] - X.O[h0.t[0], h0.j[0], h0.b[0] + 1]) < 1e-9; print("통과 60분봉 체결(실시간·지연) 손계산", len(h.t))
    al = np.zeros_like(E["D0"]); rg = np.random.default_rng(1); al[30:500][rg.random((470, B.C.shape[1])) < .3] = True; al[:, B.etf] = False; y = Trades(B, al, "종가"); x = (y.C[:, 1] / y.p - 1) - y.bq[:, 1]; assert abs(x.mean()) < .003; print("통과 아무 날 매수 초과수익 0 근처", round(float(x.mean()) * 100, 3), "%")
    ac = book(B.d, q.b, np.full(len(q.t), 3), f, [str(x) for x in q.j], np.ones(len(q.t))); assert abs(ac["끝"] - 1e7 - sum(x[4] for x in ac["log"])) < len(ac["log"]); print("통과 계좌 합", ac["n"]); MIN = 1; SPD = SPH = {"①": (20240601, 20250601), "②": (20250602, 20270101)}; study(D, "/tmp/kdt")


if __name__ == "__main__":
    ap = argparse.ArgumentParser(); [ap.add_argument(x) for x in ("--kr", "--out")]; ap.add_argument("--selftest", action="store_true"); a = ap.parse_args(); np.seterr(all="ignore"); import warnings; warnings.filterwarnings("ignore")
    selftest() if a.selftest else study(pickle.load(open(os.path.join(a.kr, "kr.pkl"), "rb")), a.out or "/tmp/kd")
