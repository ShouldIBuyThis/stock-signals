#!/usr/bin/env python3
"""황금신호 정밀도 연구 ③ 지금 황금신호에 조건 하나·둘을 더해 찾고(찾기), 봉인 자료로 한 번 확인한다(읽기 전용).

기준: docs/2026-12-30-gold-precision-prereg.md. 황금신호 표는 tools/gp-events.py가 만든 ev.pkl.
사용: 찾기  python tools/gp-lab.py --ev a/ev.pkl b/ev.pkl --env DIR(mkt.pkl·env2.pkl) --out DIR
      확인  python tools/gp-lab.py --ev ... --env DIR --confirm tools/gp-picks.json --sets sets.json
"""
import argparse
import base64
import gzip
import hashlib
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


def mod(n, f): sp = importlib.util.spec_from_file_location(n, os.path.join(ROOT, "tools", f)); m = importlib.util.module_from_spec(sp); sys.modules[n] = m; sp.loader.exec_module(m); return m


V, W = mod("gpe", "gp-events.py"), mod("gwl", "gw-lab.py"); HOLD = (3, 5, 10, 20, 60); OUT = [f"{h}일 보유" for h in HOLD] + [f"{h}일 안 +{x * 100:.0f}% 익절" for h, x in zip(HOLD, V.TP)]
GRP = ["미국 주식", "한국 주식", "일반 ETF", "레버리지"]; TERM = {"단기": (0, 1, 2, 5, 6, 7), "중기": (3, 4, 8, 9)}; HALF = 20170101; NBOOT, NFAKE = 2000, 200
P = lambda v, d=0: "—" if v is None or v != v else f"{v * 100:.{d}f}"
SEC = {"Technology": "ai_semi semi_equip hbm ai_infra optical network software cyber quantum", "Communication Services": "bigtech", "Consumer Cyclical": "discretionary autonomous homebuilder", "Consumer Defensive": "staples", "Healthcare": "biotech healthcare obesity", "Financial Services": "financials fintech crypto", "Energy": "oil", "Industrials": "industrials defense grid robotics space drone", "Basic Materials": "copper gold silver rare_earth critical_min", "Real Estate": "reit datacenter", "Utilities": "utilities nuclear"}
LATE = {"단기 변동성 > 3개월", "VIX÷VIX3M 0.9 이하", "VVIX 상위 10%", "순유동성 증가", "순유동성 감소", "신용 좋아짐", "신용 나빠짐", "업종 실물 상위", "업종 실물 하위", "실물 개선 테마 절반↑", "실물 개선 테마 절반 미만", "업종 AI 상위", "업종 AI 하위", "AI 픽 있는 주", "AI 관망 주"}      # 2001~2006년에 자료가 없는 조건


def rank_pct(x, n=252): return pd.Series(x).rolling(n, min_periods=200).rank(pct=True).to_numpy()


def usday(E, mk, cut=None):
    """미국 거래일마다 켜진 시장·옵션·유동성 조건. cut 뒤 자료는 지우고 계산한다(시험용)."""
    M = mk if cut is None else {k: v[v.index <= cut] for k, v in mk.items()}; day = M["QQQ"].index.to_numpy(); al = lambda t: M[t].reindex(day).ffill(limit=3).to_numpy(); O = {}; lag = lambda x, k: np.r_[np.full(k, np.nan), x[:-k]]
    c, sp, vx, vi, v3, sk, vv, tn, ir, dx = (al(t) for t in ("QQQ", "SPY", "^VXN", "^VIX", "^VIX3M", "^SKEW", "^VVIX", "^TNX", "^IRX", "DX-Y.NYB")); cr = al("HYG") / al("IEF"); d = np.r_[0, np.diff(c)]; u, w = (pd.Series(np.maximum(s * d, 0)).ewm(alpha=1 / 14, adjust=False).mean().to_numpy() for s in (1, -1)); rsi = 100 - 100 / (1 + u / np.where(w > 0, w, 1e-12)); rsi[:30] = 50; qt = E["qt"]
    rv = pd.Series(np.r_[np.nan, np.diff(np.log(sp))]).rolling(20).std().to_numpy() * 252 ** .5 * 100
    with np.errstate(invalid="ignore"):
        O["VXN 25↑"], O["VXN 30↑"] = vx >= 25, vx >= 30; O["공포 꺾임"] = (pd.Series(vx).rolling(5).max().to_numpy() >= 28) & (vx < lag(vx, 1)); O["나스닥 강한매수"] = np.array([qt.get(int(x), [0, 0])[0] == 2 for x in day]); O["QQQ RSI 30 이하(5일 안)"] = W.X.roll((rsi <= 30).astype(float), 5) > 0
        O["단기 변동성 > 3개월"], O["VIX÷VIX3M 0.9 이하"] = vi > v3, vi <= .9 * v3; r = rank_pct(sk); O["SKEW 하위 20%"], O["SKEW 상위 20%"] = r <= .2, r >= .8; O["VVIX 상위 10%"] = rank_pct(vv) >= .9; O["VIX < 실제 변동성"] = vi < rv; x = W.opex(day); O["만기 주"], O["만기 다음 주"] = x[:, 0], x[:, 1]
        L = json.load(open(os.path.join(ROOT, "backtest/liquidity.json")))["weekly"]; from datetime import date, timedelta; dd = [int((date.fromisoformat(a) + timedelta(2)).strftime("%Y%m%d")) for a in L["d"]]; nl = np.array([np.nan if a is None else a for a in L["nl"]], float); g = nl - lag(nl, 13); k = np.searchsorted(dd, day, side="right") - 1; g = np.where(k >= 0, g[np.maximum(k, 0)], np.nan)      # 수요일 값 → 금요일부터
        O["순유동성 증가"], O["순유동성 감소"] = g > 0, g < 0
        for n, a in (("10년 금리", tn), ("신용", cr), ("달러", dx)): p = lag(a, 20); O[{"10년 금리": "금리 20일 하락", "신용": "신용 나빠짐", "달러": "달러 20일 하락"}[n]], O[{"10년 금리": "금리 20일 상승", "신용": "신용 좋아짐", "달러": "달러 20일 상승"}[n]] = a < p, a > p
        O["장단기 금리 역전"] = tn < ir
    return day, O


def own(E, mk, m, cut=None):
    """그 시장 지수의 국면과 확산(같은 날 종가까지)."""
    q = lambda t: mk[t] if cut is None else mk[t][mk[t].index <= cut]
    f = lambda s: (s / s.rolling(200).mean() - 1, s / s.rolling(252).max() - 1)
    if m == "US": a, b = f(q("SPY"))
    else:                                            # KODEX200은 상장 초기에 빈 구간이 있어, 최근 252일이 400일(달력) 안에 차 있을 때만 쓰고 아니면 코스피
        s = q("069500.KS"); a, b = f(q("^KS11")); x, y = f(s); t = pd.to_datetime(s.index.astype(str)); ok = np.r_[np.zeros(252, bool), (t[252:] - t[:-252]).days <= 400]; ok = pd.Series(ok, s.index); x, y = x[ok], y[ok]; a, b = x.combine_first(a), y.combine_first(b)
    o = {"200일선 위": a > 0, "200일선 아래": a < 0, "지수 고점 −10%↓": b <= -.1, "지수 고점 −20%↓": b <= -.2}
    z = E["br"].get(m)
    if z is not None:
        z = z if cut is None else z[z.index <= cut]; z = z[z["n"] >= 40]; r = lambda k, n: (z[k] / z[n]).where(z[n] >= 40); hi, lo, a2, a20 = r("hi", "n52"), r("lo", "n52"), r("a20", "n20"), r("a200", "n200"); pk = lo.rolling(5).max(); yr = lambda v: v.rolling(252, min_periods=200).rank(pct=True); many = yr(lo) >= .9; o.update({"신고가 많음": yr(hi) >= .8, "신저가 많음": many, "신저가 줄어듦": (many.astype(float).rolling(5).max() > 0) & (lo <= pk / 2), "20일선 위 20% 이하": a2 <= .2, "20일선 위 늘어남": a2 - a2.shift(5) >= .1, "200일선 위 30% 이하": a20 <= .3, "강한다중 8%↑": z["st3"] / z["n"] >= .08})
    return o


def theme(env, cut=None):
    """주마다 업종의 실물경제·AI v2 순위(상위 1/3 = 1, 하위 1/3 = −1)와 시장 단위 두 가지."""
    ds = np.array([int(d.replace("-", "")) for d in env["dates"]]); k = ds <= (cut or 99999999); ds = ds[k]; key = env["keys"]; R = {}
    for n in ("ECON_F", "ENS2"):
        s = pd.DataFrame(np.asarray(env["S"][n], float)[k], columns=key); r = s.rank(axis=1, pct=True).where(s.notna().sum(axis=1).ge(10), axis=0); z = pd.DataFrame({a: r[[x for x in b.split() if x in key]].mean(axis=1) for a, b in SEC.items()}); q = z.rank(axis=1, pct=True); R[n] = {a: np.where(q[a] > 2 / 3, 1, np.where(q[a] <= 1 / 3, -1, 0)) for a in SEC}
    e = np.asarray(env["F"]["E_acc"], float)[k]; n = np.isfinite(e).sum(1); sh = np.where(n >= 10, (np.nan_to_num(e) > 0).sum(1) / np.maximum(n, 1), np.nan); ai = np.array([-1 if not np.isfinite(np.asarray(env["S"]["ENS2"], float)[k][i]).any() else int(bool(env["ai"].get(env["dates"][i]))) for i in range(len(ds))]); return ds, R, sh, ai


def conds(E, mk, env, cut=None):
    """신호마다 켜졌는지: 이름 → (묶음, bool)."""
    e = E["ev"]; day, kr = e["day"].to_numpy(), (e["m"] == "KR").to_numpy(); n = len(e); C = {}
    ud, O = usday(E, mk, cut); u = np.where(kr, np.searchsorted(ud, day, side="left") - 1, np.searchsorted(ud, day, side="right") - 1); ok = u >= 0; A = {m: own(E, mk, m, cut) for m in ("US", "KR")}
    def mine(k):
        o = np.zeros(n, bool)
        for m, s in (("US", ~kr), ("KR", kr)):
            v = A[m].get(k)
            if v is not None: i = np.searchsorted(v.index.to_numpy(), day[s], side="right") - 1; g = (i >= 0) & (v.index.to_numpy()[np.maximum(i, 0)] == day[s]); o[s] = v.to_numpy(bool)[np.maximum(i, 0)] & g
        return o
    put = lambda c, k, v: C.__setitem__(k, (c, np.asarray(v, bool))); us = lambda k: np.asarray(O[k], bool)[np.maximum(u, 0)] & ok
    for k in ("200일선 위", "200일선 아래", "지수 고점 −10%↓", "지수 고점 −20%↓"): put("시장 국면", k, mine(k))
    for k in ("VXN 25↑", "VXN 30↑", "공포 꺾임", "나스닥 강한매수", "QQQ RSI 30 이하(5일 안)"): put("시장 국면", k, us(k))
    for k in ("단기 변동성 > 3개월", "VIX÷VIX3M 0.9 이하", "SKEW 하위 20%", "SKEW 상위 20%", "VVIX 상위 10%", "VIX < 실제 변동성", "만기 주", "만기 다음 주"): put("옵션 수급", k, us(k))
    for k in ("순유동성 증가", "순유동성 감소", "금리 20일 하락", "금리 20일 상승", "신용 좋아짐", "신용 나빠짐", "달러 20일 하락", "달러 20일 상승", "장단기 금리 역전"): put("유동성", k, us(k))
    ds, R, sh, ai = theme(env, cut); w = np.where(kr, np.searchsorted(ds, day, side="left") - 1, np.searchsorted(ds, day, side="right") - 1); g = np.maximum(w, 0); T = lambda d: pd.to_datetime(pd.Series(d).astype(str)).to_numpy(); fresh = (w >= 0) & ((T(day) - T(ds[g])) <= np.timedelta64(10, "D")); sec = e["sector"].to_numpy()
    sc = {k: np.array([R[k][s][j] if s in R[k] else 0 for s, j in zip(sec, g)]) * fresh for k in R}
    put("실물경제", "업종 실물 상위", sc["ECON_F"] == 1); put("실물경제", "업종 실물 하위", sc["ECON_F"] == -1); put("실물경제", "실물 개선 테마 절반↑", fresh & (np.nan_to_num(sh, nan=-1)[g] >= .5)); put("실물경제", "실물 개선 테마 절반 미만", fresh & np.isfinite(sh[g]) & (np.nan_to_num(sh, nan=9)[g] < .5))
    put("AI 테마 순위", "업종 AI 상위", sc["ENS2"] == 1); put("AI 테마 순위", "업종 AI 하위", sc["ENS2"] == -1); put("AI 테마 순위", "AI 픽 있는 주", fresh & (ai[g] == 1)); put("AI 테마 순위", "AI 관망 주", fresh & (ai[g] == 0))
    for k in ("신고가 많음", "신저가 많음", "신저가 줄어듦", "20일선 위 20% 이하", "20일선 위 늘어남", "200일선 위 30% 이하", "강한다중 8%↑"): put("신고가 확산", k, mine(k))
    f = lambda k: e[k].to_numpy(float)
    with np.errstate(invalid="ignore"):
        for k, v in (("주봉 RSI 35 이하", f("wrsi") <= 35), ("주봉 볼밴 하단", f("wbb") <= 10), ("40주선 위", f("w40") > 0), ("40주선 아래", f("w40") < 0), ("이번 주 양봉", f("wup") > 0), ("10개월선 위", f("m10") > 0), ("월봉 RSI 40 이하", f("mrsi") <= 40), ("월봉 RSI 55 이상", f("mrsi") >= 55), ("52주 고점 −40%↓", f("dd52") <= -.4)): put("주봉·월봉", k, v)
        for k, v in (("적중률 70%↑", f("hb15") >= 70), ("위험 신호 없음", f("calm") > 0), ("대형주", f("size") == 3), ("강한다중", f("tier") == 3), ("서로 다른 신호 둘", f("D") > 0), ("반등 갈래", f("rs") >= 2), ("눌림 갈래", f("ps") >= 1.5)): put("종목 자체", k, v)
    assert len(C) == 57, len(C); return C


def conds_br(E, mk, env, br, cut=None):
    """확인용: 2007년부터의 시장 확산은 찾을 때 쓴 시장 표(br)를 그대로 쓴다(새 종목 표에는 2007년 뒤 한국 주식이 없다). 그 전 날짜는 그 자료의 표."""
    b = {m: v if cut is None else v[v.index <= cut] for m, v in br.items()}; new = (E["ev"]["day"] >= 20070101).to_numpy(); A, B = conds(E, mk, env, cut), conds({**E, "br": b}, mk, env, cut); return {k: (A[k][0], np.where(new, B[k][1], A[k][1])) for k in A}


def group(E): e = E["ev"]; st = (e["kind"] == "주식") & ~e["watch"] & ~e["pool"]; return {"미국 주식": (st & (e["m"] == "US")).to_numpy(), "한국 주식": (st & (e["m"] == "KR")).to_numpy(), "일반 ETF": (e["kind"] == "일반").to_numpy(), "레버리지": (e["kind"] == "레버리지").to_numpy()}


def ordi(d): return pd.to_datetime(pd.Series(d).astype(str)).to_numpy().astype("datetime64[D]").astype(int)


class Set:
    """한 묶음(종목군 × 기간)의 신호들. 줄은 날짜 순."""
    def __init__(s, E, C, m):
        s.i = np.flatnonzero(m); e = E["ev"]; s.day = e["day"].to_numpy()[s.i]; s.t = e["t"].to_numpy(str)[s.i]; s.R = E["net"][s.i].astype(float); s.E = E; s.C = {k: v[1][s.i] for k, v in C.items()}; s.names = list(C); s.u, s.f, s.k = np.unique(s.day, return_index=True, return_inverse=True); s.od = ordi(s.u); s.ym = np.unique(s.u // 100, return_index=True)[1]

    def mask(s, cs):
        m = np.ones(len(s.i), bool)
        for c in cs: m &= s.C[c]
        return m

    def grid(s, R=None):
        """모든 조합 × 결과 10칸을 한꺼번에: 신호·신호일·승률·평균·앞뒤·황금신호 전체보다 나은 정도의 t."""
        R = s.R if R is None else R; n = len(s.i); X = np.array([s.C[c] for c in s.names]); a, b = np.triu_indices(len(s.names), 1); M = np.concatenate([np.ones((1, n), bool), X, X[a] & X[b]]).astype(np.float32); cs = [()] + [(c,) for c in s.names] + [(s.names[i], s.names[j]) for i, j in zip(a, b)]; o = {k: np.full((len(M), 10), np.nan) for k in ("n", "win", "avg", "nd", "dwin", "davg", "nd1", "nd2", "dw1", "dw2", "da1", "da2", "t")}; psi = []; late = s.u >= HALF
        with np.errstate(invalid="ignore", divide="ignore"):
            for q in range(10):
                v = np.isfinite(R[:, q]); r = np.where(v, R[:, q], 0).astype(np.float32); c = M @ v.astype(np.float32); o["n"][:, q] = c; o["win"][:, q] = M @ (r > 0).astype(np.float32) / c; o["avg"][:, q] = M @ r / c
                dc = np.add.reduceat(M * v, s.f, axis=1); dm = np.add.reduceat(M * r, s.f, axis=1) / dc; on = dc > 0; z = np.where(on, dm, 0); nd = on.sum(1); o["nd"][:, q] = nd; o["dwin"][:, q] = ((dm > 0) & on).sum(1) / nd; mu = o["davg"][:, q] = z.sum(1) / nd
                for h, w in (("1", ~late), ("2", late)): k = on[:, w].sum(1); o["nd" + h][:, q] = k; o["dw" + h][:, q] = ((dm > 0) & on)[:, w].sum(1) / k; o["da" + h][:, q] = z[:, w].sum(1) / k
                p = np.add.reduceat(np.where(on, z - mu[:, None], 0), s.ym, axis=1) / nd[:, None]; p = p - p[:1]; G = p.shape[1]; se = np.sqrt((p ** 2).sum(1) * G / max(G - 1, 1)); o["t"][:, q] = np.where((nd >= 12) & (se > 0), (mu - mu[0]) / se, np.nan); psi.append(np.where((nd >= 12)[:, None] & (se > 0)[:, None], p / se[:, None], 0).astype(np.float32))
        return cs, o, psi

    def full(s, m, q, base=True):
        """한 조합의 자세한 성적."""
        h = q % 5; tp = q >= 5; m = m & np.isfinite(s.R[:, q]); i = np.flatnonzero(m); o = {"n": len(i), "nd": 0, "ne": 0}
        if not len(i): return o
        r = s.R[i, q]; u, k = np.unique(s.day[i], return_inverse=True); dm = np.bincount(k, r) / np.bincount(k); od = ordi(u); ev = np.r_[0, np.cumsum(np.diff(od) > 14)]; em = np.bincount(ev, dm) / np.bincount(ev); w, l = r[r > 0], r[r <= 0]; ek = ev[k]; cnt = np.bincount(ek); top = cnt.argmax(); rest = ek != top; z = s.E; g = s.i[i]; hit = z["hit"][g, h]; lt = z["lt"][g, h][hit]; tk = pd.Series(s.t[i]).value_counts(); la = u >= HALF
        o.update(nd=len(u), ne=len(em), nm=len(np.unique(u // 100)), tick=len(tk), win=float((r > 0).mean()), dwin=float((dm > 0).mean()), ewin=float((em > 0).mean()), reach=float(hit.mean()), avg=float(r.mean()), davg=float(dm.mean()), eavg=float(em.mean()), med=float(np.median(r)), pay=float(w.mean() / -l.mean()) if len(w) and len(l) else np.nan, pf=float(w.sum() / -l.sum()) if len(l) and l.sum() < 0 else 99., lose=float(l.mean()) if len(l) else 0., worst=float(r.min()),
                 mae=float(np.nanmean(z["lt" if tp else "lo"][g, h])), pre=float(np.median(lt)) if len(lt) else np.nan, pre10=float(np.quantile(lt, .1)) if len(lt) else np.nan, topev=float(cnt.max() / cnt.sum()), topevday=int(u[ev == top][0]), toptk=float(tk.iloc[0] / len(i)), toptkn=str(tk.index[0]), w_wo=float((r[rest] > 0).mean()) if rest.any() else np.nan, d_wo=float((dm[ev != top] > 0).mean()) if (ev != top).any() else np.nan, a_wo=float(r[rest].mean()) if rest.any() else np.nan,
                 nd1=int((~la).sum()), nd2=int(la.sum()), dw1=float((dm[~la] > 0).mean()) if (~la).any() else np.nan, dw2=float((dm[la] > 0).mean()) if la.any() else np.nan, ne1=int(len(np.unique(ev[~la]))), ne2=int(len(np.unique(ev[la]))), evs=[[int(u[ev == x][0]), int(cnt[x]), round(float(em[x]), 4)] for x in range(len(em))][:200])
        die = 1 - .96 ** (HOLD[h] / 252); o["avg_s"], o["win_s"] = (1 - die) * o["avg"] - .5 * die, (1 - die) * o["win"]
        if base:
            p = np.searchsorted(V.PER, s.day[i], side="right"); B = np.array([z["base"].get(t, np.zeros((3, 10, 4)))[x, q] for t, x in zip(s.t[i], p)]); ok = B[:, 0] >= 20
            if ok.any(): o["bwin"], o["bavg"] = float((B[ok, 1] / B[ok, 0]).mean()), float((B[ok, 2] / B[ok, 0]).mean())
            o["mdd"], o["tot"], o["took"] = account(s, i, q)
        return o


def account(s, i, q, slots=5):
    """5자리 모의 계좌(남는 돈은 현금). 날마다 종가로 값을 매긴 최대 낙폭 · 누적 수익 · 실제로 산 건수."""
    E, h = s.E, HOLD[q % 5]; g = s.i[i]; D, C = E["pd"][g], E["pc"][g]; k = np.where((q >= 5) & E["hit"][g, q % 5], E["hd"][g, q % 5], h).astype(int); r = s.R[i, q]; tt = s.t[i].tolist(); hs = [hashlib.sha1((t + str(d)).encode()).hexdigest() for t, d in zip(tt, s.day[i])]; by = {}
    for x in range(len(i)): by.setdefault(int(D[x, 0]), []).append(x)
    cal = np.unique(np.concatenate([D[x, :k[x] + 1] for x in range(len(i))])); cal = cal[cal > 0]; cash, pos, eq, last, took = 1., [], [], 1., 0
    for d in cal:
        for x in sorted(by.get(int(d), []), key=lambda x: hs[x]):
            if len(pos) >= slots or any(tt[p[0]] == tt[x] for p in pos): continue
            a = min(last / slots, cash); cash -= a; pos.append([x, a, 0]); took += 1
        v, out = 0., []
        for p in pos:
            x, a, _ = p
            while p[2] < k[x] and D[x, p[2] + 1] and D[x, p[2] + 1] <= d: p[2] += 1
            if p[2] >= k[x]: cash += a * (1 + r[x]); out.append(p)
            else: v += a * (1 + C[x, p[2]])
        pos = [p for p in pos if p not in out]; last = cash + v; eq.append(last)
    eq = np.r_[1., eq]; return float((eq / np.maximum.accumulate(eq) - 1).min()), float(eq[-1] - 1), took


def wil(p, n, z=1.96): return (p + z * z / 2 / n - z * ((p * (1 - p) + z * z / 4 / n) / n) ** .5) / (1 + z * z / n) if n else 0


def pre(o, q):
    """A형의 빠른 거름(표본·승률·수익). 황금신호 전체(0번)는 뺀다."""
    x = {k: v[:, q] for k, v in o.items()}
    with np.errstate(invalid="ignore"): m = (x["n"] >= 50) & (x["nd"] >= 20) & (x["nd1"] >= 8) & (x["nd2"] >= 8) & (x["win"] >= .85) & (x["dwin"] >= .85) & (x["dw1"] >= .75) & (x["dw2"] >= .75) & (x["avg"] > 0) & (x["da1"] > x["da1"][0]) & (x["da2"] > x["da2"][0])
    m[0] = False; return np.flatnonzero(m)


def gateA(s, cs, o, j, q, idx, G0, why=None):
    """A형 자세한 조건 → 통과면 성적, 아니면 None. idx = 조합 → 줄 번호."""
    f = s.full(s.mask(cs[j]), q, False); no = lambda w: (why is not None and why.__setitem__(w, why.get(w, 0) + 1), None)[1]
    if f["ne"] < 10 or f["ne1"] < 3 or f["ne2"] < 3: return no("사건 수")
    if f["pf"] < 2 or f["lose"] < G0[q]["lose"]: return no("손실 크기")
    if not (f["w_wo"] >= .8 and f["d_wo"] >= .8) or f["topev"] > .4 or f["toptk"] > .15: return no("쏠림")
    c = cs[j]; loo = [float(o["dwin"][idx[tuple(x for x in c if x != y)], q]) for y in c]
    if min(loo) < .7: return no("절벽(조건)")
    nb = [p for p in (q - 1, q + 1) if p >= 0 and p < 10 and p // 5 == q // 5]
    if any(not o["davg"][j, p] > o["davg"][0, p] for p in nb): return no("절벽(기간)")
    f["loo"] = loo; return f


def fake(job):
    """조건과 결과의 짝을 어긋나게 한 자료에서 85%↑ 칸과 A형 통과 칸 수."""
    s, G0, sh = SH[job[0]]; R = np.roll(s.R, sh[job[1]], axis=0); keep = s.R; s.R = R; cs, o, _ = s.grid(R); idx = {c: k for k, c in enumerate(cs)}; g0 = {q: s.full(np.ones(len(s.i), bool), q, False) for q in range(10)}
    with np.errstate(invalid="ignore"): a = int(((o["win"] >= .85) & (o["dwin"] >= .85) & (o["n"] >= 50) & (o["nd"] >= 20)).sum())
    b = sum(gateA(s, cs, o, j, q, idx, g0) is not None for q in range(10) for j in pre(o, q)); s.R = keep; return job[0], a, b


SH = {}


def line(f):
    if not f.get("n"): return "0건"
    return f"신호 {f['n']}건 {P(f['win'])}% · 하루 {f['nd']}일 {P(f['dwin'])}% · 사건 {f['ne']}번 {P(f['ewin'])}% | 목표 도달 {P(f['reach'])}% | 평균 {P(f['avg'], 1)} 하루 평균 {P(f['davg'], 1)} 손익비 {f['pay']:.2f} 총이익÷손실 {f['pf']:.1f} 질 때 {P(f['lose'], 1)} 최악 {P(f['worst'], 1)} | 앞 {P(f['dw1'])} 뒤 {P(f['dw2'])} | 큰 사건 {f['topevday']} 비중 {P(f['topev'])}% 빼면 {P(f['w_wo'])}/{P(f['d_wo'])}% | 최다 종목 {f['toptkn']} {P(f['toptk'])}%" + (f" | 계좌 낙폭 {P(f['mdd'])}% 누적 {P(f['tot'])}% ({f['took']}건) | 아무 날 {P(f.get('bwin'))}% {P(f.get('bavg'), 1)}" if "mdd" in f else "")


def freq(E, C, g, cs):
    e = E["ev"]; k = {"미국 주식": (e["kind"] == "주식") & (e["m"] == "US"), "한국 주식": (e["kind"] == "주식") & (e["m"] == "KR"), "일반 ETF": e["kind"] == "일반", "레버리지": e["kind"] == "레버리지"}[g]; m = (k & e["watch"] & (e["day"] >= 20220101)).to_numpy(bool).copy()
    for c in cs: m &= C[c][1]
    return float(m.sum() / 5), float(e["day"].to_numpy()[m].size and np.unique(e["day"].to_numpy()[m]).size / 5)


def explore(E, C, jobs):
    GR = group(E); out = {"gold": {}, "one": {}, "picks": [], "B": [], "sample": [], "count": {}}; rng = np.random.default_rng(11); S = {}
    for g in GRP:
        t0 = time.time(); s = S[g] = Set(E, C, GR[g]); cs, o, psi = s.grid(); idx = {c: k for k, c in enumerate(cs)}; al = np.ones(len(s.i), bool); G0 = {q: s.full(al, q) for q in range(10)}; out["gold"][g] = G0; print(f"\n━━ {g}: 신호 {len(s.i):,}건 · 신호일 {len(s.u)}일 · {s.day.min()}~{s.day.max()}")
        for q in range(10): print(f"  [지금 황금신호] {OUT[q]}: {line(G0[q])}")
        psi_ = np.concatenate(psi); T = np.concatenate([o["t"][:, q] for q in range(10)]); ep = rng.choice([-1., 1.], (psi_.shape[1], NBOOT)).astype(np.float32); mx = np.full(NBOOT, -9.)
        for a in range(0, len(psi_), 4000): mx = np.maximum(mx, (psi_[a:a + 4000] @ ep).max(0))
        padj = lambda t: float((mx >= t).mean()) if t == t else np.nan
        with np.errstate(invalid="ignore"): n85 = int(((o["win"] >= .85) & (o["dwin"] >= .85) & (o["n"] >= 50) & (o["nd"] >= 20)).sum()); cells = int((o["n"] >= 50).sum())
        out["one"][g] = {c[0]: [[int(o["n"][k, q]), int(o["nd"][k, q]), *(round(float(o[x][k, q]), 4) for x in ("win", "dwin", "avg", "davg", "t"))] for q in range(10)] for c, k in idx.items() if len(c) == 1}; why, L = {}, []
        for q in range(10):
            for j in pre(o, q):
                f = gateA(s, cs, o, j, q, idx, G0, why)
                if f: L.append((j, q, f))
        out["count"][g] = {"cells": cells, "n85": n85, "A": len(L), "why": why, "best_t": float(np.nanmax(T)), "best_p": padj(np.nanmax(T))}; print(f"  표본 50건↑인 칸 {cells:,} · 승률 85%↑(신호일 20일↑) {n85} · 빠른 거름 뒤 떨어진 이유 {why} · A형 {len(L)}칸 · 가장 큰 t {np.nanmax(T):.2f}(보정 p {padj(np.nanmax(T)):.3f}) · {time.time() - t0:.0f}초")
        for term, qs in TERM.items():
            Z = sorted((x for x in L if x[1] in qs), key=lambda x: (-round(wil(x[2]["ewin"], x[2]["ne"]), 4), len(cs[x[0]]), -x[2]["avg"]))
            for r, (j, q, f) in enumerate(Z[:5]):
                f = {**s.full(s.mask(cs[j]), q), "loo": f["loo"], "t": float(o["t"][j, q]), "p": padj(o["t"][j, q]), "freq": freq(E, C, g, cs[j])}; print(f"  {'★A' if not r else '  '} [{term}] 황금신호 + {' + '.join(cs[j])} · {OUT[q]} | {line(f)} | t {f['t']:.1f} 보정 p {f['p']:.3f} | 관심종목 한 해 {f['freq'][0]:.1f}건 {f['freq'][1]:.1f}일")
                if not r: out["picks"].append({"g": g, "term": term, "type": "A", "cs": list(cs[j]), "q": q, "found": f, "gold": G0[q]})
            if Z: continue
            K = []
            for q in qs:
                x = {k: v[:, q] for k, v in o.items()}
                with np.errstate(invalid="ignore"): m = np.flatnonzero((x["n"] >= 50) & (x["nd"] >= 20) & (x["nd1"] >= 8) & (x["nd2"] >= 8) & (x["avg"] > 0) & (x["da1"] > x["da1"][0]) & (x["da2"] > x["da2"][0]) & (x["dwin"] >= x["dwin"][0] + .1))
                K += [(j, q) for j in m if j]
            K.sort(key=lambda a: -o["t"][a[0], a[1]]); got = 0
            for j, q in K:
                f = s.full(s.mask(cs[j]), q)
                if f["ne"] < 10 or f["ne1"] < 3 or f["ne2"] < 3 or not (f["w_wo"] >= G0[q]["win"] and f["d_wo"] >= G0[q]["dwin"]) or f["topev"] > .4 or f["toptk"] > .15: continue
                f.update(t=float(o["t"][j, q]), p=padj(o["t"][j, q]), freq=freq(E, C, g, cs[j])); got += 1; print(f"  {' B' if got == 1 else '  '} [{term}] 황금신호 + {' + '.join(cs[j])} · {OUT[q]} | {line(f)} | t {f['t']:.1f} 보정 p {f['p']:.3f} | 관심종목 한 해 {f['freq'][0]:.1f}건 {f['freq'][1]:.1f}일")
                if got == 1: out["picks"].append({"g": g, "term": term, "type": "B", "cs": list(cs[j]), "q": q, "found": f, "gold": G0[q]})
                if got >= 4: break
            if not got: print(f"  [{term}] A형·B형 후보 없음")
        with np.errstate(invalid="ignore"): c = np.argwhere((o["win"] >= .8) & (o["dwin"] >= .8) & (o["n"] >= 50) & (o["nd"] >= 20))
        for j, q in c[rng.permutation(len(c))[:150]]: out["sample"].append([g, list(cs[j]), int(q), round(float(o["win"][j, q]), 4), round(float(o["dwin"][j, q]), 4), round(float(o["avg"][j, q]), 4)])
        n = len(s.i); SH[g] = (s, None, rng.integers(int(n * .1), int(n * .9), NFAKE))
    with Pool(jobs) as p: F = p.map(fake, [(g, k) for g in GRP for k in range(NFAKE)], chunksize=5)
    print("\n━━ 짝을 어긋나게 한 가짜 자료(200번)")
    for g in GRP: a = np.array([x[1] for x in F if x[0] == g]); b = np.array([x[2] for x in F if x[0] == g]); out["count"][g].update(fake85=[float(np.median(a)), float(np.quantile(a, .95)), float(a.mean())], fakeA=[float(np.median(b)), float(np.quantile(b, .95)), float((b >= max(out["count"][g]["A"], 1)).mean())]); print(f"  {g}: 85%↑ 칸 — 실제 {out['count'][g]['n85']} / 가짜 가운데 {np.median(a):.0f} · 상위 5% {np.quantile(a, .95):.0f} | A형 — 실제 {out['count'][g]['A']} / 가짜 가운데 {np.median(b):.0f} · 상위 5% {np.quantile(b, .95):.0f} · 실제만큼 나온 비율 {out['count'][g]['fakeA'][2] * 100:.0f}%")
    return out


def tstat(s, m, q):
    """하루 평균이 그 묶음의 황금신호 전체보다 나은 정도(달 묶음)."""
    def day(m): m = m & np.isfinite(s.R[:, q]); i = np.flatnonzero(m); c = np.bincount(s.k[i], minlength=len(s.u)); return np.bincount(s.k[i], s.R[i, q], minlength=len(s.u)) / np.maximum(c, 1), c > 0
    a, on = day(m); b, ob = day(np.ones(len(s.i), bool))
    if on.sum() < 3: return np.nan, np.nan
    ma, mb = a[on].mean(), b[ob].mean(); p = np.where(on, a - ma, 0) / on.sum() - np.where(ob, b - mb, 0) / ob.sum(); p = np.add.reduceat(p, s.ym); G = len(p); se = np.sqrt((p ** 2).sum() * G / max(G - 1, 1)); t = (ma - mb) / se; ep = np.random.default_rng(5).choice([-1., 1.], (20000, G)); return float(t), float(((ep @ (p / se)) >= t).mean())


def confirm(E, C, J, sets):
    """봉인 자료 — 한 번만. sets = 이름 → (종목군, 줄 거름, 필요한 신호일, 사건)."""
    out = {"rows": [], "gold": {}, "shrink": {}}; GR = group(E); day = E["ev"]["day"].to_numpy(); S = {}
    for k, (g, lo, hi, nd, ne) in sets.items():
        s = S[k] = Set(E, C, GR[g] & (day >= lo) & (day <= hi)); print(f"\n━━ {k}: 신호 {len(s.i):,}건 · 신호일 {len(s.u)}일" + (f" · {s.day.min()}~{s.day.max()}" if len(s.i) else ""))
        if len(s.i): out["gold"][k] = {q: s.full(np.ones(len(s.i), bool), q) for q in range(10)}; [print(f"  [지금 황금신호] {OUT[q]}: {line(out['gold'][k][q])}") for q in range(10)]
    for x in J["picks"]:
        for k, (g, lo, hi, nd, ne) in sets.items():
            if g != x["g"] or not len(S[k].i): continue
            if hi < 20070101 and set(x["cs"]) & LATE: out["rows"].append({"set": k, **{a: x[a] for a in ("g", "term", "type", "cs", "q")}, "s": None, "note": "이 시기에 자료가 없는 조건"}); print(f"\n[{k} · {x['term']} {x['type']}형] {' + '.join(x['cs'])} → 이 시기에 자료가 없는 조건이라 확인할 수 없음"); continue
            s = S[k]; q = x["q"]; m = s.mask(x["cs"]); f = s.full(m, q); t, p = tstat(s, m, q); G = out["gold"][k][q]; r = {"set": k, **{a: x[a] for a in ("g", "term", "type", "cs", "q")}, "s": f, "t": t, "p": p, "need": [nd, ne], "few": f["nd"] < nd or f["ne"] < ne}
            if f["n"]: r["chk"] = {"승률 85%(신호·하루)": f["win"] >= .85 and f["dwin"] >= .85, "평균 > 0 · 황금신호 전체보다 높음": f["avg"] > 0 and f["avg"] > G["avg"], "총이익÷총손실 1.5↑": f["pf"] >= 1.5, "질 때 손실이 더 크지 않음": f["lose"] >= G["lose"], "큰 사건 빼도 80%↑": f["w_wo"] >= .8 and f["d_wo"] >= .8}
            out["rows"].append(r)
    ps = sorted((r["p"], i) for i, r in enumerate(out["rows"]) if r.get("p") is not None and r["p"] == r["p"]); hi = 0.
    for k, (p, i) in enumerate(ps): hi = max(hi, min(1., p * (len(ps) - k))); out["rows"][i]["holm"] = hi
    for r in out["rows"]:
        if not r["s"] or not r["s"]["n"]: continue
        r["chk"]["나은 정도 보정 p < .05"] = r.get("holm", 1.) < .05; r["ok"] = not r["few"] and all(r["chk"].values()); x = next(x for x in J["picks"] if x["g"] == r["g"] and x["term"] == r["term"]); print(f"\n[{r['set']} · {r['term']} {r['type']}형] 황금신호 + {' + '.join(r['cs'])} · {OUT[r['q']]}\n  찾을 때 {line(x['found'])}\n  확인    {line(r['s'])}\n  t {r['t']:.2f} p {r['p']:.4f} 보정 {r.get('holm', np.nan):.4f} · {'표본 부족 → 판정 보류' if r['few'] else '합격' if r['ok'] else '불합격'} · 못 넘은 것 {[k for k, v in r['chk'].items() if not v]}")
    for k, (g, lo, hi, nd, ne) in sets.items():
        if not len(S[k].i): continue
        v = []
        for gg, cs, q, w, dw, av in J["sample"]:
            if gg != g or (hi < 20070101 and set(cs) & LATE): continue
            f = S[k].full(S[k].mask(cs), q, False)
            if f["nd"] >= 8: v.append((w, dw, av, f["win"], f["dwin"], f["avg"], out["gold"][k][q]["win"], out["gold"][k][q]["avg"], f["win"] >= .85 and f["dwin"] >= .85))
        if len(v) >= 10: v = np.array(v, float); out["shrink"][k] = [len(v), *np.median(v[:, :8], 0).tolist(), float(v[:, 8].mean())]; print(f"\n찾을 때 80%↑였던 칸 {k}: {len(v)}칸 · 신호 승률 {P(np.median(v[:, 0]))}→{P(np.median(v[:, 3]))}% · 하루 {P(np.median(v[:, 1]))}→{P(np.median(v[:, 4]))}% · 평균 {P(np.median(v[:, 2]), 1)}→{P(np.median(v[:, 5]), 1)}% (황금신호 전체 {P(np.median(v[:, 6]))}% {P(np.median(v[:, 7]), 1)}%) · 85%를 지킨 칸 {P(v[:, 8].mean())}%")
    return out


def selftest(E, mk, env, C, conds=conds):
    """뒤 자료를 잘라도 앞 조건이 같은가 · 한꺼번에 센 값과 하나씩 센 값이 같은가."""
    cut = 20230630 if E["ev"]["day"].max() > 20240101 else 20050630; B = {**E, "br": {m: b[b.index <= cut] for m, b in E["br"].items()}}; D = conds(B, mk, env, cut); k = (E["ev"]["day"] <= cut).to_numpy(); bad = [n for n in C if not np.array_equal(C[n][1][k], D[n][1][k])]; assert not bad, bad
    g = max(GRP, key=lambda g: group(E)[g].sum()); s = Set(E, C, group(E)[g]); cs, o, _ = s.grid(); rng = np.random.default_rng(1)
    for j in rng.integers(0, len(cs), 40):
        for q in (0, 4, 7):
            f = s.full(s.mask(cs[j]), q, False)
            if not f["n"]: continue
            assert f["n"] == o["n"][j, q] and f["nd"] == o["nd"][j, q] and abs(f["win"] - o["win"][j, q]) < 1e-5 and abs(f["dwin"] - o["dwin"][j, q]) < 1e-5 and abs(f["davg"] - o["davg"][j, q]) < 1e-5, (cs[j], q)
            if f["nd"] >= 12 and j: t, _ = tstat(s, s.mask(cs[j]), q); assert abs(t - o["t"][j, q]) < 1e-2 * max(1, abs(t)), (t, o["t"][j, q])
    print(f"[시험] {cut} 뒤 자료를 잘라도 조건 57개가 같음(신호 {int(k.sum()):,}건) · 한꺼번에 센 값 = 하나씩 센 값 통과")


def main():
    ap = argparse.ArgumentParser(); ap.add_argument("--ev", nargs="+", required=True); ap.add_argument("--env", required=True); ap.add_argument("--out"); ap.add_argument("--confirm"); ap.add_argument("--sets"); ap.add_argument("--jobs", type=int, default=4); ap.add_argument("--only-test", action="store_true"); ap.add_argument("--br", action="store_true", help="env의 br.pkl(찾을 때 쓴 시장 확산 표)을 2007년부터 쓴다"); a = ap.parse_args(); t0 = time.time()
    E = [pickle.load(open(f, "rb")) for f in a.ev]; E = E[0] if len(E) == 1 else V.merge(E); mk = pickle.load(open(os.path.join(a.env, "mkt.pkl"), "rb")); env = pickle.load(open(os.path.join(a.env, "env2.pkl"), "rb")); cf = conds
    if a.br: br = pickle.load(open(os.path.join(a.env, "br.pkl"), "rb")); cf = lambda E, mk, env, cut=None: conds_br(E, mk, env, br, cut)
    C = cf(E, mk, env); GR = group(E); print(f"신호 {len(E['ev']):,} · 조건 {len(C)} · {time.time() - t0:.0f}초")
    print("조건이 켜진 비율(%) " + " | ".join(f"{g}: " + ", ".join(f"{k} {100 * v[1][GR[g]].mean():.0f}" for k, v in C.items()) for g in GRP if GR[g].any())); selftest(E, mk, env, C, cf)
    if a.br: P0 = conds(E, mk, env); new = (E["ev"]["day"] >= 20070101).to_numpy() & (E["ev"]["m"] == "US").to_numpy(); print("미국 확산 조건이 새 종목 표와 같은 비율(%) " + ", ".join(f"{k} {100 * (P0[k][1] == C[k][1])[new].mean():.0f}" for k in C if C[k][0] == "신고가 확산"))
    if a.only_test: return
    if a.confirm: o = confirm(E, C, json.load(open(a.confirm)), json.load(open(a.sets)))
    else: o = explore(E, C, a.jobs)
    s = json.dumps(o, ensure_ascii=False, default=lambda v: v.item() if hasattr(v, "item") else str(v), separators=(",", ":")); print(f"\n걸린 시간 {time.time() - t0:.0f}초"); b = base64.b64encode(gzip.compress(s.encode())).decode(); print("\n".join("@@GP" + b[k:k + 8000] for k in range(0, len(b), 8000)))
    if a.out: os.makedirs(a.out, exist_ok=True); open(os.path.join(a.out, "gp.json"), "w").write(s)


if __name__ == "__main__": main()
