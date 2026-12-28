#!/usr/bin/env python3
"""우량 배당주 복리형 로봇 연구(읽기 전용) — 기본 적립 · 신호 추가 적립 · 일부 익절 재적립 · 배당락 매매 · 삭감 교체.

기준: docs/2026-12-28-dividend-robot-prereg.md. 저장소 파일은 쓰지 않는다. 신호는 pf-build.py(= main.analyze + index.html evaluate)를 그대로 부른다.
사용: python tools/dv-lab.py --mkt us --own DIR(us.pkl) --aux DIR(sig.pkl) --out /tmp/dv
      python tools/dv-lab.py --mkt kr --own DIR(kr.pkl) --aux DIR(us.pkl) --out /tmp/dv      · --selftest
"""
import argparse, base64, gzip, importlib.util, json, os, pickle, sys, time
import numpy as np, pandas as pd

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__))); sys.path.insert(0, ROOT); T0 = time.time()
def mod(n, f): sp = importlib.util.spec_from_file_location(n, os.path.join(ROOT, "tools", f)); m = importlib.util.module_from_spec(sp); sys.modules[n] = m; sp.loader.exec_module(m); return m
R = mod("rbs", "rb-sim.py"); say = lambda *a: print(*a, f"· {time.time() - T0:.0f}초", flush=True)
TX = [(20260101, .0020), (20250101, .0015), (20240101, .0018), (20230101, .0020), (20210101, .0023), (20190603, .0025), (0, .0030)]
P1, P2 = (20120102, 20181231), (20190101, 20261224); STARTS = {"5년": 20220101, "10년": 20170101, "15년": 20120102}
CORE, SELLQ, REC, TRG = [.5, .6, .7, .8, .9], [.1, .2, .3, .5], ["같은 종목 눌림목", "다른 배당주", "다음 적립에 합산"], ["+3%", "+5%", "+7%", "+10%", "60일 고가 앞", "볼린저 상단", "과열+고점 근처"]
SG = ["황금신호", "강한다중", "고적중 교차", "셋 중 하나"]; NM = {}
ordn = lambda d: (np.asarray(d) // 10000 * 372 + np.asarray(d) // 100 % 100 * 31 + np.asarray(d) % 100)
def dt(d): return pd.to_datetime(np.asarray(d).astype(str)).to_numpy().astype("datetime64[D]").astype(int)
def roll(a, n, f="mean", m=None): return getattr(pd.DataFrame(a).rolling(n, min_periods=m or n), f)().to_numpy()
def lag(a, n=1): return np.vstack([np.full((n, a.shape[1]), np.nan), a[:-n]])


class Mk:
    """한 시장의 일봉판 + 그때 알 수 있던 배당·시총·업종 순위."""
    def __init__(s, D, kr, upto=20261224):
        s.kr, s.D = kr, D; b = D["day"]["069500.KS" if kr else "SPY"]; d = b["d"][(b["x"][:, 4] > 0) & (b["d"] >= 20090101) & (b["d"] <= upto)]; s.d, s.o = d, dt(d); s.t = [t for t in D["day"] if t in D["info"] and (t in D["ind"] or kr and t[:5] + "0" + t[6:] in D["ind"])] + [t for t in D["etf"] if t[0] != "^" and "=" not in t]; s.ix = {t: j for j, t in enumerate(s.t)}; T, N = len(d), len(s.t); s.etf = np.array([t in set(D["etf"]) for t in s.t])
        s.O, s.H, s.L, s.C, s.V, s.cap = (np.full((T, N), np.nan) for _ in range(6)); s.Q = np.zeros((T, N)); s.fixed = 0; s.ev = {}
        for j, t in enumerate(s.t):
            o = D["day"][t]; x = o["x"].astype(float).copy(); od = o["d"]; g = x[:, 4] > 0; a0 = int(np.argmax(g)) if g.any() else len(g); x, od = x[a0:], od[a0:]
            if len(od) < 60: s.ev[t] = (np.zeros(0, int), np.zeros(1)); continue
            div = [(a, v) for a, v in o["div"] if a >= od[0] and a <= upto]; raw = x[:, 3].copy(); q = D["sh"].get(t) or []
            if q and not s.etf[j]:                  # 당시 시가총액 = 그날까지 알려진 주식 수 × 분할 전 가격
                a, v = np.array([z[0] for z in q]), np.array([z[1] for z in q]); n = v[np.clip(np.searchsorted(a, od, side="right") - 1, 0, len(v) - 1)]; f = np.ones(len(od))
                for z, r in o["spl"]:
                    if r > 0 and z > a[0]: f[od < z] *= r
                cp = pd.Series(raw * f * n).rolling(20, min_periods=1).median().to_numpy()
            else: i = D["info"].get(t) or {}; cp = raw * (i["cap"] / i["px"]) if i.get("cap") and i.get("px") else np.full(len(od), np.nan)
            if kr:                                   # 하루 제한폭을 넘는 변화(분할·감자·인적분할 자료 끊김)는 그날 수익 0으로 이어 붙인다
                r = np.r_[0, x[1:, 3] / x[:-1, 3] - 1]
                for i in np.where(np.abs(r) > np.where(od >= 20150615, .305, .155))[0]:
                    k = x[i, 3] / x[i - 1, 3]; x[:i, :4] *= k; x[:i, 4] /= k; div = [(a, v * k if a < od[i] else v) for a, v in div]; s.fixed += od[i] >= 20120101
            i = np.searchsorted(d, od); k = (i < T) & (d[np.minimum(i, T - 1)] == od); s.O[i[k], j], s.H[i[k], j], s.L[i[k], j], s.C[i[k], j], s.V[i[k], j] = x[k].T; s.cap[i[k], j] = cp[k]
            for a, v in div:
                z = np.searchsorted(d, a)
                if d[0] <= a <= d[-1] and z < T: s.Q[z, j] += v
            kn = [(dt([a])[0] + 45 if a // 100 % 100 != 12 else dt([(a // 10000 + 1) * 10000 + 401])[0]) if kr else dt([a])[0] for a, _ in div]; o_ = np.argsort(kn, kind="stable"); s.ev[t] = (np.array(kn, int)[o_], np.r_[0, np.cumsum(np.array([v for _, v in div], float)[o_])])
        s.on = s.V > 0; s.on &= np.isfinite(s.O) & np.isfinite(s.C); s.C = pd.DataFrame(np.where(s.on, s.C, np.nan)).ffill().to_numpy(); s.cap = pd.DataFrame(s.cap).ffill().to_numpy(); s.val = np.nan_to_num(s.C * s.V)
        for a in (s.O, s.H, s.L): a[~s.on] = np.nan
        c, dd = np.nan_to_num(s.C, nan=1e4), s.d[:, None]
        if kr: kq = np.array([t.endswith(".KQ") for t in s.t]); tk = np.where(s.etf, np.where(c < 2000, 1., 5.), R.ticks(c, kq[None], dd)) / c; tx = np.full(T, .003); [np.putmask(tx, s.d >= a, v) for a, v in reversed(TX)]; s.cb = .000186 + np.maximum(tk, .0005); s.cs = s.cb + np.where(s.etf, 0., tx[:, None])
        else: s.cb = np.where(s.etf, .0012, .0013) * np.ones((T, 1)); s.cs = s.cb + .0000206
        m5 = pd.DataFrame(s.C); s.ma20 = m5.rolling(20).mean().to_numpy(); sd = m5.rolling(20).std(ddof=0).to_numpy(); s.bbu = s.ma20 + 2 * sd; s.hh = lag(pd.DataFrame(s.H).rolling(60, min_periods=30).max().to_numpy()); u = m5.diff(); a_ = 1 / 14; up, dn = u.clip(lower=0).ewm(alpha=a_, adjust=False, min_periods=14).mean(), (-u.clip(upper=0)).ewm(alpha=a_, adjust=False, min_periods=14).mean(); s.rsi = (100 - 100 / (1 + up / dn.where(dn > 0))).to_numpy(); s.hh0 = pd.DataFrame(s.H).rolling(60, min_periods=30).max().to_numpy()
        s.first = np.array([int(np.argmax(np.isfinite(s.C[:, j]))) if np.isfinite(s.C[:, j]).any() else T for j in range(N)]); s.mon = np.r_[True, s.d[1:] // 100 != s.d[:-1] // 100]; s.qtr = s.mon & np.isin(s.d // 100 % 100, (1, 4, 7, 10)); s.yr = np.r_[True, s.d[1:] // 10000 != s.d[:-1] // 10000]; s.base = [t[:5] + "0" + t[6:] if kr and t not in set(D["etf"]) else t for t in s.t]; s.pref = np.array([a != b for a, b in zip(s.t, s.base)]); s.X = None

    def sumd(s, t, a, b): k, c = s.ev[t]; return c[np.searchsorted(k, b, side="right")] - c[np.searchsorted(k, a, side="right")]
    def ttm(s, t, x): a = s.sumd(t, x - 365, x); return max(a, s.sumd(t, x - 425, x - 60)) if s.kr else a      # 국장은 배당 기준일이 옮겨지면 두 달쯤 비어 보인다 → 두 달 전 값과 큰 쪽
    def facts(s, t, x): y = s.ttm(t, x); return y, all(s.sumd(t, x - 365 * (j + 1) - 60 * s.kr, x - 365 * j) > 0 for j in range(5)), y >= .8 * s.ttm(t, x - 365), y >= .999 * s.ttm(t, x - 1096)

    def rank(s, i, com=False):
        """i일 시가에 쓸 수 있는 표(i−1일 종가까지): 업종 시총 1~3위 회사마다 (종목, 회사 시총, 수익률, 건전한가)."""
        k, x = i - 1, s.o[i - 1]; g = {}
        for j, t in enumerate(s.t):
            if s.etf[j] or s.pref[j] or not np.isfinite(s.cap[k, j]) or i - 1 < s.first[j]: continue
            g.setdefault(s.D["ind"].get(t), []).append((s.cap[k, j], j))
        g.pop(None, None); out = []
        for z, v in g.items():
            for c, j in ([w for w in s.uniq(sorted(v, reverse=True))][:3]):
                if c < (1e12 if s.kr else 1e10): continue
                best = None
                for q in [j] + ([] if com or not s.kr else s.prefs.get(s.t[j], [])):
                    if k - 250 < s.first[q] or not s.on[max(0, k - 60):k + 1, q].mean() > .9 or s.val[k - 59:k + 1, q].mean() < (5e8 if s.kr else 5e6): continue
                    y, a, b, e = s.facts(s.t[q], x); yl = y / s.C[k, q]; r1 = s.C[k, q] / s.C[k - 250, q] - 1; w = (q, c, yl, bool(a and b and e and r1 > -.25))
                    if best is None or yl > best[2]: best = w
                if best: out.append(best)
        return sorted(out, key=lambda w: -w[1])
    def uniq(s, v):
        """같은 회사의 다른 주식(GOOG·GOOGL)은 하나로 센다."""
        seen = set()
        for c, j in v:
            n = "".join(ch for ch in (s.D["info"][s.t[j]]["name"] or s.t[j]).lower() if ch.isalpha())[:14] if not s.kr else s.t[j]
            if n not in seen: seen.add(n); yield c, j

    def build(s, ylds=(.03, .04, .05)):
        s.prefs = {}; [s.prefs.setdefault(b, []).append(j) for j, b in enumerate(s.base) if s.pref[j]]; s.qi = [i for i in np.where(s.qtr)[0] if s.d[i] >= 20120101 and i > 300]; s.tab = {i: s.rank(i) for i in s.qi}; s.tg = {}
        def mk(tab, y, ok=True):
            m = np.zeros((len(s.d), len(s.t)), bool)
            for a, i in enumerate(s.qi): e = s.qi[a + 1] if a + 1 < len(s.qi) else len(s.d); m[i:e, [w[0] for w in tab[i] if w[2] >= y and w[3] == ok][:10]] = True
            return m
        for y in ylds: s.tg[f"{y*100:.0f}%"] = mk(s.tab, y)
        s.tg["착시"] = mk(s.tab, ylds[0], False)
        if s.kr: s.tabc = {i: s.rank(i, True) for i in s.qi}; s.tg["보통주만"] = mk(s.tabc, ylds[0])
        s.yl = {i: {w[0]: w[2] for w in s.tab[i]} for i in s.qi}; T, N = len(s.d), len(s.t); s.cut = np.zeros((T, N), bool); s.bst = np.full((T, 2), -1); nm = np.where(np.any([m.any(0) for m in s.tg.values()], 0))[0]
        for j in nm:
            v = np.array([s.ttm(s.t[j], x) < .8 * s.ttm(s.t[j], x - 365) for x in s.o]); s.cut[1:, j] = v[1:] & ~v[:-1]
        for a, i in enumerate(s.qi):
            e = s.qi[a + 1] if a + 1 < len(s.qi) else T; w = [j for j in np.where(s.tg["3%"][i])[0]]; w = sorted(w, key=lambda j: -s.yl[i][j])[:2]; s.bst[i:e, :len(w)] = w
        return nm


def cells(kind):
    """계좌 묶음. 열: 장기 비중, 파는 신호(0 없음·1~7), 파는 몫, 판 돈 처리, 모으는 비율, 신호 번호, 배당락(0·1·2), 삭감 교체."""
    if kind == "C": return [f"장기 {c*100:.0f}% · {TRG[g]} · {q*100:.0f}% 익절 · {REC[r]}" for c in CORE for g in range(7) for q in SELLQ for r in range(3)], np.array([(c, g + 1, q, r, 0, -1, 0, 0) for c in CORE for g in range(7) for q in SELLQ for r in range(3)], float)
    return ["A 기본 적립"] + [f"B {x} 추가 적립" for x in SG] + ["D 배당락 전날 팔고 당일 종가 재매수", "D 배당락 전날 팔고 5일 뒤 재매수", "E 배당 삭감 교체"], np.array([(1, 0, 0, 2, 0, -1, 0, 0)] + [(1, 0, 0, 2, .2, k, 0, 0) for k in range(4)] + [(1, 0, 0, 2, 0, -1, 1, 0), (1, 0, 0, 2, 0, -1, 2, 0), (1, 0, 0, 2, 0, -1, 0, 1)], float)


def sim(M, tg, Z, sp, add, sig=None, own=None, usx=None, log=None, W=None):
    """여러 계좌를 한꺼번에 하루씩 굴린다. tg = 날마다 대상(날 × 종목) · own = 계좌마다 한 종목(번호). 소수점 매수를 가정한다."""
    kr = M.kr; us = (not kr) if usx is None else usx; W = np.arange(len(M.t)) if W is None else W; B, N = len(Z), len(W); c_, trg, q_, rec, rs, sg, ex, cut = (Z[:, i] for i in range(8)); trg, rec, sg, ex = trg.astype(int), rec.astype(int), sg.astype(int), ex.astype(int); s0 = int(np.searchsorted(M.d, sp[0])); s1 = int(np.searchsorted(M.d, sp[1], side="right")) - 1; T = s1 - s0 + 1
    f = lambda a: a[:, W]; O, H, L, C, Q, on, cb, cs, ma, bbu, hh, hh0, rsi = map(f, (M.O, M.H, M.L, M.C, M.Q, M.on, M.cb, M.cs, M.ma20, M.bbu, M.hh, M.hh0, M.rsi)); C0 = np.nan_to_num(C); Tg = None if tg is None else tg[:, W]; cutm = M.cut[:, W] if ex is not None and hasattr(M, "cut") else None; pos = {j: k for k, j in enumerate(W)}; bst = np.vectorize(lambda x: pos.get(x, -1))(M.bst) if hasattr(M, "bst") else None
    core, sw, cost, ear, earp, nb, nbw, ns = (np.zeros((B, N)) for _ in range(8)); lm = np.full((B, N), -1); pool, resv, owed, ry, real, fees, dvr = (np.zeros(B) for _ in range(7)); que, due = {}, {}; V, cash, DV, idx = np.zeros((T, B)), np.zeros((T, B)), np.zeros((T, B)), np.ones((T, B)); put = 0.; lim = 1800. if not kr else 2.5e6; dtx = .15 if us else .154; I = np.arange(B); any7 = (trg > 5).any(); lvl = np.array([0, .03, .05, .07, .10, 0, 0, 0])[trg][:, None]; dates = M.d
    J = lambda t, k, j, w, p, sh, am, g, left, y: log.append([int(dates[t]), M.t[W[j]], w, float(p), float(sh), float(am), float(g), float(left), y]) if log is not None and k == 0 and am > 0 else None
    def buy(t, am, px, cf, why=""):
        nonlocal core, sw, cost, fees
        k = cb[t]; sh = np.where(px > 0, am / (np.where(px > 0, px, 1) * (1 + k)), 0); core += sh * cf; sw += sh * (1 - cf); cost += am; fees += (am * k / (1 + k)).sum(1)
        if log is not None: [J(t, 0, j, "매수", px[j], sh[0, j], am[0, j], 0, core[0, j] + sw[0, j], why) for j in np.where(am[0] > 0)[0]]
    def sell(t, a, b, px, why=""):
        """a = 장기에서, b = 스윙에서 파는 주식 수. 돌려주는 값 = 받은 돈."""
        nonlocal core, sw, cost, ry, real, fees
        tot = core + sw; x = a + b; av = np.where(tot > 0, cost / np.where(tot > 0, tot, 1), 0); p = np.nan_to_num(px); g = x * p; pr = g * (1 - cs[t]); gn = pr - x * av; cost -= x * av; core -= a; sw -= b; ry += gn.sum(1); real += gn.sum(1); fees += (g * cs[t]).sum(1)
        if log is not None: [J(t, 0, j, "매도", np.broadcast_to(p, x.shape)[0, j], x[0, j], pr[0, j], gn[0, j], core[0, j] + sw[0, j], why) for j in np.where(x[0] > 0)[0]]
        return pr
    def spread(t, am, w):
        """돈 am(계좌)을 오늘 살 수 있는 대상 w에 똑같이 나눈 표. 살 것이 없으면 0."""
        m = w & on[t]; n = m.sum(-1, keepdims=True); return np.where(m, am[:, None] / np.maximum(n, 1), 0) if m.ndim == 2 else np.where(m[None], am[:, None] / max(int(m.sum()), 1), 0)
    pv = np.zeros(B)
    for k in range(T):
        t = s0 + k; ok = on[t]; new = 0.
        if Q[t].any(): g = (core + sw) @ Q[t] * (1 - dtx); a = M.d[t]; p = (min(int(np.searchsorted(M.d, (a // 10000 + 1) * 10000 + 420)), 10 ** 9) if a // 100 % 100 == 12 else int(np.searchsorted(M.o, M.o[t] + 45))) if kr and usx is not True else int(np.searchsorted(M.o, M.o[t] + 21)); que[p] = que.get(p, 0) + g; DV[k] += g; dvr += g
        if t in que: pool += que.pop(t)
        if M.yr[t] and k and us: owed += .22 * np.maximum(ry - lim, 0); ry = np.zeros(B)
        av0 = np.where(core + sw > 0, cost / np.where(core + sw > 0, core + sw, 1), np.inf)
        # 전날 종가에 정한 주문을 시가에
        if ns.any():
            m = (ns > 0) & ok; x = np.where(m, np.minimum(ns, core + sw), 0); full = cut[:, None] > 0; pr = sell(t, np.where(full, np.minimum(core, x), 0), np.where(full, np.maximum(x - core, 0), np.minimum(x, sw)), O[t], "신호 익절"); ns = np.where(m, 0, ns)
            if (cut > 0).any(): z = np.where(cut > 0, pr.sum(1), 0); w = Tg[t] & ~cutm[max(0, t - 1)]; am = spread(t, z, w); pool += z - am.sum(1); buy(t, am, np.nan_to_num(O[t]), c_[:, None], "배당 삭감 교체"); pr = np.where(cut[:, None] > 0, 0, pr)
            route = pr
        else: route = 0
        if nb.any(): m = (nb > 0) & ok; am = np.where(m, nb, 0); buy(t, am, np.nan_to_num(O[t]), c_[:, None], "추가 매수"); nb = nb - am
        if nbw.any(): m = (nbw > 0) & ok; am = np.where(m, nbw, 0); buy(t, am, np.nan_to_num(O[t]), 0., "눌림목 재매수"); nbw = nbw - am
        if M.mon[t]:
            new = add; put += add; pool = pool + add; pay = np.minimum(owed, pool); pool -= pay; owed -= pay; r = pool * rs; resv += r; pool -= r
            w = np.zeros((B, N), bool) if own is not None else Tg[t]
            if own is not None: w[I, own] = True
            am = spread(t, pool, w); buy(t, am, np.nan_to_num(O[t]), c_[:, None], "정기 적립"); pool = pool - am.sum(1)
        # 지정가 익절(전날까지의 평단·고가로 정한 값)
        if (trg > 0).any():
            mo = M.d[t] // 100; can = (lm != mo) & (sw > 0) & ok; tgp = np.where((trg <= 4)[:, None], av0 * (1 + lvl), np.where((hh[t] * .997 > av0 * 1.005), hh[t] * .997, np.inf)); hit = can & ((trg > 0) & (trg <= 5))[:, None] & (np.nan_to_num(H[t]) > tgp * 1.001)
            if hit.any(): px = np.where(hit, np.maximum(np.nan_to_num(O[t]), tgp), 0); b = np.where(hit, sw * q_[:, None], 0); pr = sell(t, np.zeros_like(b), b, px, "지정가 익절"); lm = np.where(hit, mo, lm); route = route + pr; earp = np.where(hit, px, earp)
        if not np.isscalar(route) and np.any(route):
            r0, r1, r2 = (rec == 0)[:, None], rec == 1, rec == 2; ear += np.where(r0, route, 0); pool += np.where(r2, route.sum(1), 0)
            if r1.any():
                b1, b2 = (bst[t] if own is None else (-1, -1)); x = np.where(r1[:, None], route, 0)
                if b1 < 0: pool += x.sum(1)
                else:
                    y = x[:, b1].copy() if b2 >= 0 else 0; nb[:, b1] += x.sum(1) - y
                    if b2 >= 0: nb[:, b2] += y
        # 종가: 배당락 매매 · 내일 주문
        if (ex > 0).any():
            if t in due: am = due.pop(t); buy(t, am, C0[t], c_[:, None], "배당락 뒤 재매수"); ear -= am
            if t + 1 < len(M.d) and Q[t + 1].any():
                m = (ex > 0)[:, None] & (Q[t + 1] > 0) & ok
                if m.any():
                    pr = sell(t, np.where(m, core, 0), np.where(m, sw, 0), C[t], "배당락 전날 매도"); ear += pr
                    for e, a in ((1, 1), (2, 6)):
                        z = np.where((ex == e)[:, None], pr, 0); u = min(t + a, s1)
                        if z.any(): due[u] = due.get(u, 0) + z
        if t < s1:
            if (rec == 0).any() and ear.any() and (ex == 0).any(): m = (ear > 0) & ok & (ex == 0)[:, None] & ((C0[t] <= earp * .95) | (np.nan_to_num(L[t], nan=np.inf) <= np.nan_to_num(ma[t - 1])) ); nbw += np.where(m, ear, 0); ear = np.where(m, 0, ear)
            if any7:
                mo = M.d[t] // 100; av = np.where(core + sw > 0, cost / np.where(core + sw > 0, core + sw, 1), np.inf); z = np.where((trg == 6)[:, None], C[t] > bbu[t], (rsi[t] >= 70) & (C[t] >= .97 * hh0[t])); m = (trg > 5)[:, None] & z & ok & (sw > 0) & (lm != mo) & (C[t] > av * 1.005); ns = np.where(m, sw * q_[:, None], ns); lm = np.where(m, mo, lm); earp = np.where(m, C[t], earp)
            if (cut > 0).any() and cutm[t].any(): ns = np.where((cut > 0)[:, None] & cutm[t], core + sw, ns)
            if sig is not None and (rs > 0).any():
                for a in range(4):
                    w = sig[a][t][W] & Tg[t]; b = (sg == a) & (rs > 0)
                    if w.any() and b.any(): z = np.where(b, resv * .5, 0); resv -= z; nb += np.where(w[None], z[:, None] / w.sum(), 0)
        eq = (core + sw) @ C0[t]; hold = pool + resv + ear.sum(1) + nb.sum(1) + nbw.sum(1); v = eq + hold + sum(que.values()) - owed; V[k] = v; cash[k] = (v - eq) / np.maximum(v, 1); idx[k] = idx[k - 1] * v / (pv + new) if k and (pv + new).all() else 1.; pv = v
    t = s1; un = (core + sw) * C0[t] * (1 - cs[t]) - cost; net = V[-1] - ((core + sw) * C0[t] * cs[t]).sum(1) - (.22 * np.maximum(ry + un.sum(1) - lim, 0) if us else 0); y1 = int(np.searchsorted(M.o, M.o[s1] - 365)) - s0; mo = np.r_[M.mon[s0 + 1:s1 + 1], True]; return {"V": V, "idx": idx, "넣은 돈": put, "총자산": V[-1], "세후": net, "배당 합계": dvr, "최근 배당": DV[max(0, y1):].sum(0), "실현": real, "비용": fees, "낙폭": (idx / np.maximum.accumulate(idx, 0) - 1).min(0), "현금": cash[25:].mean(0) if T > 30 else cash.mean(0), "sh": core + sw, "sw": sw, "cost": cost, "m": np.diff(np.log(np.vstack([np.ones(B), idx[mo]])), axis=0), "d": M.d[s0:s1 + 1], "mo": mo, "DV": DV, "ear": ear, "resv": resv, "pool": pool}


def pval(a, b):
    x = a - b; s = x.std(ddof=1) / np.sqrt(len(x)); from math import erfc
    return float(erfc(abs(x.mean() / s) / 2 ** .5)) if s > 0 else 1.
def line(r, i, a=None): u = 1e4 if r["넣은 돈"] > 3e6 else 1; return f"세후 {r['세후'][i]/u:>10,.0f} 배당/년 {r['최근 배당'][i]/u:>8,.0f} 배당합 {r['배당 합계'][i]/u:>8,.0f} 실현 {r['실현'][i]/u:>8,.0f} 비용 {r['비용'][i]/u:>6,.0f} 낙폭 {r['낙폭'][i]*100:>5.1f}% 현금 {r['현금'][i]*100:>4.1f}%" + (f" A 대비 세후 {(r['세후'][i]/a['세후'][0]-1)*100:+.2f}% 배당 {(r['최근 배당'][i]/max(a['최근 배당'][0],1e-9)-1)*100:+.2f}%" if a else "")


def signals(M, nm, D, aux, jobs, tmp):
    """대상이 된 적 있는 종목의 강한매수 사건 → 황금 · 강한다중 · 고적중 교차(날 × 종목). 실적 발표일 자료는 없어 실적 앞뒤 제외는 못 한다."""
    B = mod("sfb0", "sf-build.py"); PB = mod("pfb", "pf-build.py"); PB.B.D0, PB.B.D1 = "2011-06-01", "2026-12-24"; os.makedirs(tmp, exist_ok=True); st = {}
    def fr(o): return pd.DataFrame(o["x"].astype(float), index=pd.DatetimeIndex(pd.to_datetime(o["d"].astype(str))), columns=["Open", "High", "Low", "Close", "Volume"])
    u = D if not M.kr else aux["us"]
    for j in nm:
        t = M.t[j]; o = D["day"][t]; d = fr(o); d = d[(d["Volume"] > 0).cumsum() > 0]; d = d[d.index >= "2009-06-01"]; k = 1.
        if not M.kr: c = d["Close"]; k = 10. ** max(0, int(np.ceil(np.log10(20 / float(c.min()))))) if c.min() < 5 else 1.; d[["Open", "High", "Low", "Close"]] *= k; d["Volume"] /= k
        st[t] = {"t": t, "df": d, "name": D["info"][t]["name"], "grp": "주식", "sector": None, "watch": None, "lev": 1, "earn": [], "sh": [], "splits": []}
    ext = {"QQQ": fr(u["day"]["QQQ"]), "^VXN": fr(u["day"]["^VXN"]).assign(Volume=1.)}; ext["069500.KS"] = fr(D["day"]["069500.KS"]) if M.kr else ext["QQQ"]; ext = {k: v[v.index >= "2007-01-01"] for k, v in ext.items()}
    T = PB.run({"stocks": st, "ext": ext}, jobs, tmp); E, A, C = T["E"], T["A"], {k: i for i, k in enumerate(T["cols"])}; cx = lambda k: np.nan_to_num(A[:, 0, C[k]]); di = cx("day").astype(int); qt = aux.get("qt") or {}; bb = A[:, 0, C["bb_pos"]]; ok = ~(cx("red") > 0) & ~(cx("org") > 0); tier = cx("tier"); bu = np.array([(qt.get(int(x)) or (0, 0))[1] for x in di]) > 0; gold = (cx("gp") > 0) | (bb <= 10) if M.kr else (cx("gp") > 0) & (bu | (tier == 3)); hi = ((cx("up") > 0) | (cx("cdl") > 0)) & (E["nh"].to_numpy() >= 15) & (E["hr"].fillna(0).to_numpy() >= .6); S = [np.zeros((len(M.d), len(M.t)), bool) for _ in range(5)]
    for t, d, g, x, h, o_ in zip(E["t"], di, gold, tier == 3, hi, ok):
        i = int(np.searchsorted(M.d, d)); j = M.ix[t]
        if i >= len(M.d) or M.d[i] != d: continue
        S[4][i, j] = True
        if o_: S[0][i, j] |= g; S[1][i, j] |= x; S[2][i, j] |= h; S[3][i, j] |= g or x or h
    say("신호 — 강한매수", int(S[4].sum()), {n: int(x.sum()) for n, x in zip(SG, S)}, "· 나스닥 등급 날수", len(qt)); return S


def swing(M, S, tg, bench):
    """세 신호 다음 날 시가에 산 스윙: 5·7·10·20거래일 뒤 비용 뒤 수익과 같은 날 산 지수 대비."""
    out = {}
    for n, s in list(zip(SG, S[:4])) + [("강한매수 전체", S[4])]:
        t, j = np.where(s & tg); k = (t + 21 < len(M.d)); t, j = t[k], j[k]; k = M.on[t + 1, j]; t, j = t[k], j[k]
        for h in (5, 7, 10, 20):
            if len(t) < 5: out[f"{n}|{h}"] = {"n": len(t)}; continue
            e = t + 1; p = M.O[e, j]; dv = np.array([M.Q[a + 1:a + h + 1, b].sum() for a, b in zip(e, j)]); r = (M.C[e + h, j] * (1 - M.cs[e, j]) + dv * .85) / (p * (1 + M.cb[e, j])) - 1; z = {"n": len(t), "평균": float(r.mean()), "승률": float((r > 0).mean())}
            for b in bench: q = M.C[e + h, M.ix[b]] / M.O[e, M.ix[b]] - 1; x = r - q; w = np.isfinite(x); z[b] = [float(np.nanmean(x)), float((x[w] > 0).mean()) if w.any() else np.nan, float(R.clus(x[w], M.d[e][w])[2]) if w.sum() > 9 else np.nan]
            a = M.d[e] < 20190101; z["앞뒤"] = [float(r[a].mean()) if a.any() else np.nan, float(r[~a].mean()) if (~a).any() else np.nan]; out[f"{n}|{h}"] = z
    return out


def study(mk, D, aux, out, jobs=4, few=False):
    M = Mk(D, mk == "kr"); nm = M.build(); nx = lambda j: (NM.get(M.t[j]) or (D["info"].get(M.t[j]) or {}).get("name") or M.t[j]); say(mk, M.C.shape, "· 자료 끊김 이어 붙임", M.fixed, "· 대상이 된 적 있는 종목", len(nm)); add = 1e6 if M.kr else 700.; res = {"시장": mk, "종목수": {k: [int(v[i].sum()) for i in M.qi[::4]] for k, v in M.tg.items()}}; print("  해마다 1분기 대상 수", res["종목수"]); cur = lambda k: [nx(j) for j in np.where(M.tg[k][-1])[0]]; print("  지금 대상 3%", cur("3%")); print("  2012 처음 대상", [nx(j) for j in np.where(M.tg["3%"][M.qi[0]])[0]]); print("  지금 착시", cur("착시"))
    S = signals(M, nm, D, aux, jobs, os.path.join(out, "_tmp")) if aux.get("sig", True) else [np.zeros((len(M.d), len(M.t)), bool) for _ in range(5)]
    # 건전 vs 착시
    q = {"건전": [], "착시": []}
    for i in M.qi:
        for j, c, y, h in M.tab[i]:
            if y < .03: continue
            z = [M.o[i]];
            for n in (250, 750):
                e = i + n; z += [M.C[e, j] / M.C[i, j] - 1 + M.Q[i + 1:e + 1, j].sum() / M.C[i, j] if e < len(M.d) else np.nan, M.C[e, M.ix["069500.KS" if M.kr else "SPY"]] / M.C[i, M.ix["069500.KS" if M.kr else "SPY"]] - 1 if e < len(M.d) else np.nan]
            z.append(float(M.ttm(M.t[j], M.o[i] + 425) < .8 * M.ttm(M.t[j], M.o[i])) if M.o[i] + 425 <= M.o[-1] else np.nan); q["건전" if h else "착시"].append(z)
    res["착시"] = {k: {"n": len(v), "1년": float(np.nanmean([z[1] for z in v])), "3년": float(np.nanmean([z[3] for z in v])), "1년 지수": float(np.nanmean([z[2] for z in v])), "3년 지수": float(np.nanmean([z[4] for z in v])), "삭감": float(np.nanmean([z[5] for z in v]))} for k, v in q.items() if v}; print("== 건전한 고배당 vs 착시", {k: {a: round(b, 3) for a, b in v.items()} for k, v in res["착시"].items()})
    W = np.where(np.any([v.any(0) for v in M.tg.values()], 0))[0]; na, ZA = cells("A"); nc, ZC = cells("C"); run = lambda Z, sp, k="3%", **kw: sim(M, M.tg[k], Z, sp, add, sig=S, W=W, **kw); one = np.array([[1, 0, 0, 2, 0, -1, 0, 0]], float); cr = {}; bk = ["069500.KS", "161510.KS", "279530.KS"] if M.kr else ["SCHD", "VYM", "SPY", "QQQ"]
    for n, sp in (("①", P1), ("②", P2)): cr[n] = (run(ZA, sp), run(ZC, sp)); say("계좌", n)
    qk = None
    if M.kr:                                        # QQQ 원화: 전날 미국 종가 × 전날 환율
        u = aux["us"]["day"]; a, b = u["QQQ"], u["KRW=X"]; K = Mk.__new__(Mk); K.__dict__.update(M.__dict__); g = lambda o, c=3: pd.Series(o["x"][:, c].astype(float), o["d"]).reindex(np.union1d(o["d"], M.d)).ffill().shift(1).reindex(M.d).to_numpy(); fx = g(b); p = g(a) * fx; one_ = lambda v: v[:, None]; K.t, K.ix = ["QQQ"], {"QQQ": 0}; K.O = K.H = K.L = K.C = one_(p); K.on = np.isfinite(K.C); Q = np.zeros(len(M.d))
        for x, v in a["div"]:
            z = int(np.searchsorted(M.d, x, side="right"))
            if x > M.d[0] and z < len(M.d): Q[z] += v * fx[z]
        K.Q = one_(Q); K.cb = np.full((len(M.d), 1), .0012); K.cs = K.cb + .00002; K.ma20 = K.bbu = K.hh = K.hh0 = K.rsi = K.C; K.cut = np.zeros((len(M.d), 1), bool); K.bst = np.full((len(M.d), 2), -1); qk = lambda sp: sim(K, None, one, sp, add, own=np.array([0]), usx=True)
    bench = lambda sp: {**{b: sim(M, None, one, sp, add, own=np.array([0]), W=np.array([M.ix[b]])) for b in bk if M.d[max(0, M.first[M.ix[b]])] <= sp[0] + 400 and M.first[M.ix[b]] <= np.searchsorted(M.d, sp[0]) + 5}, **({"QQQ(원화)": qk(sp)} if qk else {})}
    res["표"] = {}; J = {}
    for n in ("①", "②"):
        A, C = cr[n]; print(f"== {n} A·B·D·E (넣은 돈 {A['넣은 돈']/(1e4 if M.kr else 1):,.0f}{'만 원' if M.kr else '달러'})"); [print(f"  {x:<22} {line(A, i, A)} p {pval(A['m'][:, i], A['m'][:, 0]):.2f}") for i, x in enumerate(na)]; res["표"][n] = {x: {k: float(A[k][i]) for k in ("세후", "최근 배당", "배당 합계", "실현", "비용", "낙폭", "현금")} | {"p": pval(A["m"][:, i], A["m"][:, 0])} for i, x in enumerate(na)}; res["표"][n]["넣은 돈"] = A["넣은 돈"]
        for b, r in bench((P1 if n == "①" else P2)).items(): print(f"  대조 {b:<18} {line(r, 0, A)}"); res["표"][n]["대조 " + b] = {k: float(r[k][0]) for k in ("세후", "최근 배당", "배당 합계", "낙폭")}
        for k in M.tg:
            if k != "3%": r = run(one, P1 if n == "①" else P2, k); print(f"  대상 {k:<18} {line(r, 0, A)}"); res["표"][n]["대상 " + k] = {x: float(r[x][0]) for x in ("세후", "최근 배당", "낙폭")}
    (A1, C1), (A2, C2) = cr["①"], cr["②"]; w = {n: (C["세후"] > A["세후"][0], C["최근 배당"] > A["최근 배당"][0]) for n, (A, C) in cr.items()}; i = int(np.argmax(C1["세후"])); p = pval(C2["m"][:, i], A2["m"][:, 0]); both = float((w["①"][0] & w["②"][0]).mean()); bd = float((w["①"][1] & w["②"][1]).mean()); ok = bool(w["①"][0][i] and w["②"][0][i] and w["①"][1][i] and w["②"][1][i] and both >= .5 and p < .05)
    print(f"== C 420칸: 세후 자산이 두 기간 모두 A보다 많은 칸 {both*100:.0f}% (① {w['①'][0].mean()*100:.0f}% ② {w['②'][0].mean()*100:.0f}%) · 배당 {bd*100:.0f}% (① {w['①'][1].mean()*100:.0f}% ② {w['②'][1].mean()*100:.0f}%)"); print("  고른 칸", nc[i]); print("   ①", line(C1, i, A1)); print("   ②", line(C2, i, A2), f"p {p:.3f}", "→", "일부 익절이 더 나음" if ok else "단순 적립이 더 낫거나 같음"); bestd = int(np.argmax(C1["최근 배당"])); res["C"] = {"두 기간 모두": both, "①": float(w["①"][0].mean()), "②": float(w["②"][0].mean()), "배당 두 기간": bd, "고른 칸": nc[i], "p": p, "통과": ok, "값": {n: {k: float(C[k][i]) for k in ("세후", "최근 배당", "배당 합계", "실현", "비용", "낙폭", "현금")} for n, (A, C) in cr.items()}}
    for lab, ax, names in (("파는 신호", 1, TRG), ("장기 비중", 0, CORE), ("파는 몫", 2, SELLQ), ("판 돈", 3, REC)):
        g = {}
        for v, x in enumerate(names):
            m = ZC[:, ax] == (v + 1 if ax == 1 else v if ax == 3 else x); g[str(x)] = [round(float((C["세후"][m] / A["세후"][0] - 1).mean() * 100), 2) for A, C in cr.values()] + [round(float((C["최근 배당"][m] / A["최근 배당"][0] - 1).mean() * 100), 2) for A, C in cr.values()]
        res["C"][lab] = g; print("  ", lab, "[세후① 세후② 배당① 배당②] A 대비 %", g)
    # 5·10·15년: A · B(셋 중 하나) · 고른 C · E + 대조군
    ZB = np.vstack([ZA[[0, 1, 2, 3, 4, 7]], ZC[[i]]]); nb = [na[k] for k in (0, 1, 2, 3, 4, 7)] + ["C " + nc[i]]; res["해"] = {}
    for y, s in STARTS.items():
        r = run(ZB, (s, 20261224)); res["해"][y] = {"넣은 돈": r["넣은 돈"], **{x: {k: float(r[k][a]) for k in ("세후", "총자산", "최근 배당", "배당 합계", "실현", "비용", "낙폭", "현금")} | {"주식 가치": float((r["sh"][a] * np.nan_to_num(M.C[-1, W])).sum()), "더 많은 종목": [int((r["sh"][a] > r["sh"][0] * 1.0001).sum()), int((r["sh"][0] > 0).sum())]} for a, x in enumerate(nb)}}; print(f"== {y} (넣은 돈 {r['넣은 돈']/(1e4 if M.kr else 1):,.0f})"); [print(f"  {x[:46]:<46} {line(r, a, r)} 주식이 더 많은 종목 {res['해'][y][x]['더 많은 종목']}") for a, x in enumerate(nb)]
        for b, z in bench((s, 20261224)).items(): print(f"  대조 {b:<40} {line(z, 0, r)}"); res["해"][y]["대조 " + b] = {k: float(z[k][0]) for k in ("세후", "총자산", "최근 배당", "배당 합계", "낙폭", "비용")}; res.setdefault("곡선", {}).setdefault(y, {})[b] = [round(float(v)) for v in z["V"][z["mo"], 0]]
        res["곡선"][y]["달"] = [int(v) for v in r["d"][r["mo"]]]; res["곡선"][y]["A"] = [round(float(v)) for v in r["V"][r["mo"], 0]]; res["곡선"][y]["C"] = [round(float(v)) for v in r["V"][r["mo"], -1]]; res["곡선"][y]["B"] = [round(float(v)) for v in r["V"][r["mo"], 4]]; yy = r["d"] // 10000; res["곡선"][y]["배당"] = {str(v): [round(float(r["DV"][yy == v, a].sum())) for a in (0, 4, -1)] for v in np.unique(yy)}
    say("해별"); res["스윙"] = swing(M, S, M.tg["3%"], ["069500.KS", "161510.KS"] if M.kr else ["SPY", "QQQ", "SCHD"]); print("== 스윙(신호 다음 날 시가 → n거래일 뒤 종가)"); [print("  ", k, {a: (np.round(b, 4).tolist() if isinstance(b, list) else round(b, 4)) for a, b in v.items()}) for k, v in res["스윙"].items()]
    # 종목마다: 한 종목만 적립할 때 고른 익절이 적립보다 나았나
    cn = [j for j in nm if sum(M.tg["3%"][x, j] for x in M.qi) >= 8 and M.first[j] < 760]
    if len(cn) >= 9:
        w_ = np.array(cn); a = sim(M, None, np.repeat(one, len(cn), 0), STARTS_SP, add, own=np.arange(len(cn)), W=w_); z = ZC[[i]].copy(); z[0, 3] = min(z[0, 3], 2) if z[0, 3] != 1 else 2; c = sim(M, None, np.repeat(z, len(cn), 0), STARTS_SP, add, own=np.arange(len(cn)), W=w_); g = c["세후"] / a["세후"] - 1; s0 = np.searchsorted(M.d, 20120102); y0 = lambda j: max(s0, M.first[j]); feat = {"주가 연 수익률": [(M.C[-1, j] / M.C[y0(j), j]) ** (252 / (len(M.d) - y0(j))) - 1 for j in cn], "변동성": [np.nanstd(np.diff(np.log(M.C[y0(j):, j]))) * 252 ** .5 for j in cn], "배당 늘어난 속도(연)": [(M.ttm(M.t[j], M.o[-1]) / max(M.ttm(M.t[j], M.o[s0 + 250]), 1e-9)) ** (1 / 14) - 1 for j in cn]}; res["종목별"] = {"n": len(cn), "익절이 나은 종목": int((g > 0).sum()), "차이 가운데값": float(np.median(g))}
        for k, v in feat.items(): o = np.argsort(v); h = len(o) // 3; res["종목별"][k] = [[float(np.median(np.array(v)[x])), float(np.median(g[x])), float((g[x] > 0).mean())] for x in (o[:h], o[h:-h], o[-h:])]
        o = np.argsort(g); res["종목별"]["적립이 유리"] = [[nx(cn[x]), round(float(g[x]), 3), round(float(feat["주가 연 수익률"][x]), 3)] for x in o[:8]]; res["종목별"]["익절이 유리"] = [[nx(cn[x]), round(float(g[x]), 3), round(float(feat["주가 연 수익률"][x]), 3)] for x in o[::-1][:8]]; print("== 종목별", json.dumps(res["종목별"], ensure_ascii=False)[:1500])
    # 오늘 + 매매 기록(고른 C · 최근 5년 계좌)
    t = len(M.d) - 1; x = M.o[t]; pick = sorted(set(np.where(M.tg["3%"][t])[0]) | {M.ix[z] for z in ("105560.KS", "005935.KS", "005387.KS", "000270.KS") if z in M.ix}, key=lambda j: -np.nan_to_num(M.cap[t, M.ix.get(M.base[j], j)])); res["오늘"] = []
    for j in pick: f = M.facts(M.t[j], x); s_ = [n for n, z in zip(SG[:3], S) if z[t - 2:t + 1, j].any()]; res["오늘"].append({"t": M.t[j], "n": nx(j), "대상": bool(M.tg["3%"][t, j]), "종가": float(M.C[t, j]), "수익률": float(f[0] / M.C[t, j]), "5년 연속": bool(f[1]), "80%": bool(f[2]), "3년 전보다": bool(f[3]), "1년": float(M.C[t, j] / M.C[t - 250, j] - 1) if np.isfinite(M.C[t - 250, j]) else None, "RSI": float(M.rsi[t, j]), "60일 고가까지": float(M.C[t, j] / M.hh0[t, j] - 1), "볼린저 상단": bool(M.C[t, j] > M.bbu[t, j]), "20일선까지": float(M.C[t, j] / M.ma20[t, j] - 1), "신호": s_, "업종": D["ind"].get(M.base[j])})
    print("== 오늘"); [print("  ", json.dumps(v, ensure_ascii=False, default=lambda q: round(float(q), 4))[:330]) for v in res["오늘"]]
    lg = []; r = run(ZC[[i]], (20220101, 20261224), log=lg); res["기록"] = [[*v, NM.get(v[1]) or (D["info"].get(v[1]) or {}).get("name") or v[1]] for v in lg[-400:]]; res["보유"] = [[M.t[W[k]], nx(W[k]), float(r["sh"][0, k]), float(r["sw"][0, k]), float(r["cost"][0, k]), float(M.C[-1, W[k]])] for k in np.where(r["sh"][0] > 0)[0]]; res["대기"] = [[M.t[W[k]], float(r["ear"][0, k])] for k in np.where(r["ear"][0] > 1)[0]]
    os.makedirs(out, exist_ok=True); s = json.dumps(res, ensure_ascii=False, default=lambda v: round(float(v), 6)); open(os.path.join(out, f"dv-{mk}.json"), "w").write(s); print("@@DV" + base64.b64encode(gzip.compress(s.encode())).decode() + "@@"); say("끝"); return res
STARTS_SP = (20120102, 20261224)


def fake(kr, s=3, N=36):
    r = np.random.default_rng(s); d = np.array([int(x.strftime("%Y%m%d")) for x in pd.bdate_range("2004-01-01", "2026-12-24")]); T = len(d); day, info, ind, sh = {}, {}, {}, {}; mk_ = r.normal(.0003, .009, T); e = ["069500.KS", "161510.KS", "279530.KS"] if kr else ["SCHD", "VYM", "SPY", "QQQ"]
    for n in range(N + len(e)):
        t = e[n - N] if n >= N else (f"{100 + n:05d}0.KS" if kr else "S" + chr(65 + n // 26) + chr(65 + n % 26)); q = mk_ + (r.normal(0, .012, T) if n < N else 0); c = (20000 if kr else 50) * np.cumprod(1 + q); o = np.r_[c[0], c[:-1]] * (1 + r.normal(0, .003, T)); h, l = np.maximum(o, c) * 1.006, np.minimum(o, c) * .994; dv = []
        for y in range(2004, 2027):
            for m in ((12,) if kr else (3, 6, 9, 12)):
                k = int(np.searchsorted(d, y * 10000 + m * 100 + 20)); g = .045 if n % 3 else .01
                if k < T: dv.append((int(d[k]), float(c[k] * g / (1 if kr else 4) if n % 7 or y % 5 else 0.0001)))
        day[t] = {"d": d, "x": np.c_[o, h, l, c, np.full(T, 1e6 * (1 if kr else 5))].astype(np.float32), "div": dv, "spl": []}
        if n < N: info[t] = {"name": "회사" + "".join(chr(97 + int(z)) for z in str(1000 + n)), "short": t, "cap": float(c[-1] * 1e9 * (1 + n % 9)), "px": float(c[-1]), "yld": 0}; ind[t] = f"업종{n % 9}"; sh[t] = [(20040101, 1e9 * (1 + n % 9))]
    if not kr: day["^VXN"] = {**day["SPY"], "div": []}
    day["KRW=X"] = {"d": d, "x": np.full((T, 5), 1200, np.float32), "div": [], "spl": []}; return {"info": info, "ind": ind, "day": day, "sh": sh, "etf": e + ([] if kr else ["^VXN"])}


def selftest():
    for kr in (True, False):
        D = fake(kr); M = Mk(D, kr); nm = M.build(); cut = 20200630; M2 = Mk(D, kr, cut); M2.build(); k = len(M2.d); assert all((M.tg[y][:k] == M2.tg[y]).all() for y in M.tg) and (M.cut[:k][:, M2.cut.any(0)] == M2.cut[:, M2.cut.any(0)]).all() and M.tg["3%"].any(); print("통과 뒤를 잘라도 종목군 같음", M.tg["3%"][-1].sum(), "종목")
        add = 1e6 if kr else 700.; na, ZA = cells("A"); nc, ZC = cells("C"); z0 = ZC[:7 * 12:12].copy(); z0[:, 2] = 0; r = sim(M, M.tg["3%"], np.vstack([ZA[:1], z0]), P2, add); assert np.allclose(r["세후"][1:], r["세후"][0], rtol=1e-10); print("통과 파는 몫 0%면 적립과 같음")
        S = [np.random.default_rng(k).random(M.C.shape) < .004 for k in range(4)] + [None]; Z = np.vstack([ZA, ZC]); r = sim(M, M.tg["3%"], Z, P2, add, sig=S); eq = (r["sh"] * np.nan_to_num(M.C[-1])).sum(1); un = eq - r["cost"].sum(1); led = r["넣은 돈"] + r["배당 합계"] + r["실현"] + un; tax = led - r["총자산"]; assert (np.abs(tax) < 1e-6 * led).all() if kr else (tax > -1e-6 * led).all(); print("통과 넣은 돈 + 배당 + 실현 + 평가 = 자산", "" if kr else f"(차이 = 낸 세금 최대 {tax.max():.0f}달러)"); assert (r["sh"] > -1e-9).all() and (r["pool"] > -1e-6).all() and (r["ear"] > -1e-3).all(); print("통과 음수 주식·현금 없음")
        # 손계산: 한 종목만 · 첫 해 배당과 세금
        j = nm[0]; W = np.array([j]); one = ZA[:1]; sp = (20130102, 20140630); a = sim(M, None, one, sp, add, own=np.array([0]), W=W); i0, i1 = np.searchsorted(M.d, sp[0]), np.searchsorted(M.d, sp[1], side="right") - 1; sh = pool = dv = 0.; q = []
        for t in range(i0, i1 + 1):
            if M.Q[t, j]: g = sh * M.Q[t, j] * (.846 if kr else .85); dv += g; x = M.d[t]; q.append((int(np.searchsorted(M.d, (x // 10000 + 1) * 10000 + 420)) if kr else int(np.searchsorted(M.o, M.o[t] + 21)), g))
            pool += sum(g for u, g in q if u == t)
            if M.mon[t]: pool += add; sh += pool / (M.O[t, j] * (1 + M.cb[t, j])); pool = 0
        assert abs(a["sh"][0, 0] / sh - 1) < 1e-9 and abs(a["배당 합계"][0] / dv - 1) < 1e-9; print("통과 적립·배당 손계산")
        lg = []; b = sim(M, None, ZC[[0]], (20130102, 20261224), add, own=np.array([0]), W=W, log=lg); s = [x for x in lg if x[2] == "매도"]; assert s and all(x[6] > 0 for x in s) and abs(sum(x[6] for x in lg) - b["실현"][0]) < 1e-6 * abs(b["실현"][0]) and len({x[0] // 100 for x in s}) == len(s); print("통과 익절은 한 달 한 번 · 실현이익 합", len(s), "번")
        if not kr: y = {}; [y.__setitem__(x[0] // 10000, y.get(x[0] // 10000, 0) + x[6]) for x in lg]; c = sim(M, None, ZC[[0]], (20130102, 20261224), add, own=np.array([0]), W=W); eq = (c["sh"] * np.nan_to_num(M.C[-1, W])).sum(); led = c["넣은 돈"] + c["배당 합계"][0] + c["실현"][0] + eq - c["cost"].sum(); due = sum(.22 * max(v - 1800, 0) for k, v in y.items() if k < 2026); assert abs(led - c["총자산"][0] - due) < 1e-6 * led; print("통과 세금 손계산", round(due), "달러")
        e = sim(M, M.tg["3%"], ZA[[5]], P2, add); assert e["배당 합계"][0] < 1e-9 + .0 * 1 or e["배당 합계"][0] < .02 * r["배당 합계"][0]; print("통과 배당락 전날 팔면 배당을 받지 않음")
        study("kr" if kr else "us", D, {"us": fake(False), "sig": False}, "/tmp/dvt")


if __name__ == "__main__":
    ap = argparse.ArgumentParser(); [ap.add_argument(x) for x in ("--mkt", "--own", "--aux", "--out")]; ap.add_argument("--jobs", type=int, default=4); ap.add_argument("--selftest", action="store_true"); a = ap.parse_args(); np.seterr(all="ignore"); import warnings; warnings.filterwarnings("ignore")
    if a.selftest: selftest(); sys.exit()
    ld = lambda p, f: pickle.load(open(os.path.join(p, f), "rb")); NM.update({"105560.KS": "KB금융", "005935.KS": "삼성전자우", "005387.KS": "현대차2우B", "000270.KS": "기아"})
    aux = {"us": ld(a.aux, "us.pkl")} if a.mkt == "kr" else {"qt": ld(a.aux, "sig.pkl")["sig"]["qt"]}; study(a.mkt, ld(a.own, a.mkt + ".pkl"), aux, a.out or "/tmp/dv", a.jobs)
