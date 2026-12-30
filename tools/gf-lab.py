#!/usr/bin/env python3
"""황금신호 정밀화 2차 — 얼마나 남기고 얼마나 좋아지나(찾기·확인 · 읽기 전용).

기준: docs/2026-12-30-gold-frontier-prereg.md. 황금신호 표·조건 57개·성적 계산은 tools/gp-events.py · tools/gp-lab.py 것을 그대로 부른다.
사용: 찾기  python tools/gf-lab.py --ev a/ev.pkl b/ev.pkl --env DIR(mkt.pkl·env2.pkl)
      확인  python tools/gf-lab.py --env DIR --confirm tools/gf-picks.json --west w/ev.pkl --japan j/ev.pkl --mkt-japan j/mkt.pkl
"""
import argparse
import base64
import gzip
import importlib.util
import json
import os
import pickle
import sys
import time

import numpy as np
import pandas as pd

HERE = os.path.dirname(os.path.abspath(__file__))
_s = importlib.util.spec_from_file_location("gplab", os.path.join(HERE, "gp-lab.py")); L = importlib.util.module_from_spec(_s); sys.modules["gplab"] = L; _s.loader.exec_module(L)
P, OUT, HOLD, GRP, HALF, NO = L.P, L.OUT, L.HOLD, L.GRP, L.HALF, "아님 "
MIRROR = [("200일선 위", "200일선 아래"), ("순유동성 증가", "순유동성 감소"), ("금리 20일 하락", "금리 20일 상승"), ("신용 좋아짐", "신용 나빠짐"), ("달러 20일 하락", "달러 20일 상승"), ("40주선 위", "40주선 아래"), ("실물 개선 테마 절반↑", "실물 개선 테마 절반 미만"), ("AI 픽 있는 주", "AI 관망 주")]
TERM = {"단타": (0, 1, 2, 5, 6, 7), "스윙": (3, 4, 8, 9)}; TIER = {"넓게": (.5, 1.01, .02), "중간": (.2, .5, .04), "좁게": (.05, .2, .06)}; NB = 1000


def known(E, mk, env, cut=None):
    """조건마다 그날 자료가 있어 켜짐·꺼짐을 말할 수 있었나. '아님' 조건은 여기서 참인 신호에만 켠다."""
    e = E["ev"]; day, kr = e["day"].to_numpy(), (e["m"] == "KR").to_numpy(); n = len(e); K = {}; fin = np.isfinite
    M = mk if cut is None else {k: v[v.index <= cut] for k, v in mk.items()}; ud = M["QQQ"].index.to_numpy(); al = lambda t: M[t].reindex(ud).ffill(limit=3).to_numpy(); lag = lambda x, k: np.r_[np.full(k, np.nan), x[:-k]]; c, sp, vx, vi, v3, sk, vv, tn, ir, dx = (al(t) for t in ("QQQ", "SPY", "^VXN", "^VIX", "^VIX3M", "^SKEW", "^VVIX", "^TNX", "^IRX", "DX-Y.NYB")); cr = al("HYG") / al("IEF"); roll = lambda x, k: fin(pd.Series(x).rolling(k).max().to_numpy())
    rv = fin(pd.Series(np.r_[np.nan, np.diff(np.log(sp))]).rolling(20).std().to_numpy()); lq = json.load(open(os.path.join(L.ROOT, "backtest/liquidity.json")))["weekly"]; dd = (pd.to_datetime(pd.Series(lq["d"])) + pd.Timedelta(days=2)).dt.strftime("%Y%m%d").astype(int).to_numpy(); nl = np.array([np.nan if a is None else a for a in lq["nl"]], float); g = nl - lag(nl, 13); k = np.searchsorted(dd, ud, side="right") - 1; g = np.where(k >= 0, g[np.maximum(k, 0)], np.nan); al1 = np.ones(len(ud), bool); a1 = np.arange(len(ud)) >= 35
    U = {"VXN 25↑": fin(vx), "VXN 30↑": fin(vx), "공포 꺾임": roll(vx, 5) & fin(lag(vx, 1)), "나스닥 강한매수": np.array([int(x) in E["qt"] for x in ud]), "QQQ RSI 30 이하(5일 안)": roll(c, 5) & a1, "단기 변동성 > 3개월": fin(vi) & fin(v3), "VIX÷VIX3M 0.9 이하": fin(vi) & fin(v3), "SKEW 하위 20%": fin(L.rank_pct(sk)), "SKEW 상위 20%": fin(L.rank_pct(sk)), "VVIX 상위 10%": fin(L.rank_pct(vv)), "VIX < 실제 변동성": fin(vi) & rv, "만기 주": al1, "만기 다음 주": al1, "순유동성 증가": fin(g), "금리 20일 하락": fin(tn) & fin(lag(tn, 20)), "신용 좋아짐": fin(cr) & fin(lag(cr, 20)), "달러 20일 하락": fin(dx) & fin(lag(dx, 20)), "장단기 금리 역전": fin(tn) & fin(ir)}
    u = np.where(kr, np.searchsorted(ud, day, side="left") - 1, np.searchsorted(ud, day, side="right") - 1)
    for k, v in U.items(): K[k] = v[np.maximum(u, 0)] & (u >= 0)
    # 그 시장의 지수·확산: gp-lab own()이 빈 값을 거짓으로 바꾸기 전의 값이 있었는가
    q = lambda t: M[t]
    for nm in ("200일선 위", "지수 고점 −10%↓", "지수 고점 −20%↓", "신고가 많음", "신저가 많음", "신저가 줄어듦", "20일선 위 20% 이하", "20일선 위 늘어남", "200일선 위 30% 이하", "강한다중 8%↑"): K[nm] = np.zeros(n, bool)
    for m, s in (("US", ~kr), ("KR", kr)):
        if not s.any(): continue
        f = lambda x: (x.rolling(200).mean().notna(), x.rolling(252).max().notna()); D = {}
        a, b = f(q("SPY" if m == "US" else "^KS11"))
        if m == "KR": x, y = f(q("069500.KS")); ix = a.index.union(x.index); a, b = (v.reindex(ix, fill_value=False) | w.reindex(ix, fill_value=False) for v, w in ((a, x), (b, y)))
        D["200일선 위"] = a; D["지수 고점 −10%↓"] = D["지수 고점 −20%↓"] = b; z = E["br"].get(m)
        if z is not None:
            z = z if cut is None else z[z.index <= cut]; z = z[z["n"] >= 40]; r = lambda k, n: (z[k] / z[n]).where(z[n] >= 40); yr = lambda v: v.rolling(252, min_periods=200).rank(pct=True); hi, lo, a2, a20 = r("hi", "n52"), r("lo", "n52"), r("a20", "n20"), r("a200", "n200")
            D.update({"신고가 많음": yr(hi).notna(), "신저가 많음": yr(lo).notna(), "신저가 줄어듦": yr(lo).notna() & lo.rolling(5).max().notna(), "20일선 위 20% 이하": a2.notna(), "20일선 위 늘어남": (a2 - a2.shift(5)).notna(), "200일선 위 30% 이하": a20.notna(), "강한다중 8%↑": z["n"] >= 40})
        for nm, v in D.items(): i = np.searchsorted(v.index.to_numpy(), day[s], side="right") - 1; ix = v.index.to_numpy()[np.maximum(i, 0)]; K[nm][s] = v.to_numpy(bool)[np.maximum(i, 0)] & (i >= 0) & (ix == day[s])
    ds = np.array([int(d.replace("-", "")) for d in env["dates"]]); kk = ds <= (cut or 99999999); ds = ds[kk]; w = np.where(kr, np.searchsorted(ds, day, side="left") - 1, np.searchsorted(ds, day, side="right") - 1); g = np.maximum(w, 0); T = lambda d: pd.to_datetime(pd.Series(d).astype(str)).to_numpy(); fresh = (w >= 0) & ((T(day) - T(ds[g])) <= np.timedelta64(10, "D")); sec = e["sector"].to_numpy(); key = env["keys"]
    for nm, a, b in (("ECON_F", "업종 실물 상위", "업종 실물 하위"), ("ENS2", "업종 AI 상위", "업종 AI 하위")):
        s = pd.DataFrame(np.asarray(env["S"][nm], float)[kk], columns=key); ok = s.notna().sum(axis=1).ge(10).to_numpy(); Z = {x: ok & s[[c for c in y.split() if c in key]].notna().any(axis=1).to_numpy() for x, y in L.SEC.items()}; v = np.array([bool(Z[x][j]) if x in Z else False for x, j in zip(sec, g)]) & fresh; K[a] = K[b] = v
    ea = np.asarray(env["F"]["E_acc"], float)[kk]; K["실물 개선 테마 절반↑"] = fresh & (np.isfinite(ea).sum(1) >= 10)[g]; ai = np.isfinite(np.asarray(env["S"]["ENS2"], float)[kk]).any(axis=1); K["AI 픽 있는 주"] = fresh & ai[g]
    f = lambda k: np.isfinite(e[k].to_numpy(float))
    for nm, k in (("주봉 RSI 35 이하", "wrsi"), ("주봉 볼밴 하단", "wbb"), ("40주선 위", "w40"), ("이번 주 양봉", "wup"), ("10개월선 위", "m10"), ("월봉 RSI 40 이하", "mrsi"), ("월봉 RSI 55 이상", "mrsi"), ("52주 고점 −40%↓", "dd52"), ("적중률 70%↑", "hb15"), ("위험 신호 없음", "calm"), ("강한다중", "tier"), ("서로 다른 신호 둘", "D"), ("반등 갈래", "rs"), ("눌림 갈래", "ps")): K[nm] = f(k)
    K["대형주"] = e["size"].to_numpy(float) > 0
    for a, b in MIRROR: K[b] = K[a]
    return K


def conds(E, mk, env, cut=None):
    """조건 57개 + 거울이 아닌 것의 '아님'."""
    C = L.conds(E, mk, env, cut); K = known(E, mk, env, cut); assert set(K) == set(C), set(K) ^ set(C); mir = {x for p in MIRROR for x in p}; bad = {k: int((C[k][1] & ~K[k]).sum()) for k in C}; assert not any(bad.values()), {k: v for k, v in bad.items() if v}
    return {**C, **{NO + k: (v[0], K[k] & ~v[1]) for k, v in C.items() if k not in mir}}


def more(s, m, q):
    """앞·뒤 신호 평균, 큰 사건을 뺀 하루 평균."""
    i = np.flatnonzero(m & np.isfinite(s.R[:, q])); r = s.R[i, q]; d = s.day[i]; u, k = np.unique(d, return_inverse=True); dm = np.bincount(k, r) / np.bincount(k); ev = np.r_[0, np.cumsum(np.diff(L.ordi(u)) > 14)]; top = np.bincount(ev[k]).argmax(); la = d >= HALF; av = lambda x: float(x.mean()) if len(x) else np.nan
    return {"a1": av(r[~la]), "a2": av(r[la]), "da1": av(dm[u < HALF]), "da2": av(dm[u >= HALF]), "da_wo": av(dm[ev != top])}


def judge(f, x, g, gx, add):
    """기준 ②~⑤. f·x = 그 조합, g·gx = 같은 파는 방법의 황금신호 전체. 못 넘은 이유 목록을 돌려준다."""
    no = []
    if not (f["win"] >= g["win"] + add - 1e-9 and f["dwin"] >= g["dwin"] + add - 1e-9 and f["dw1"] >= g["dw1"] and f["dw2"] >= g["dw2"]): no.append("승률")
    if not (f["avg"] > 0 and f["avg"] > g["avg"] and f["davg"] > g["davg"] and all(x[k] > 0 and x[k] > gx[k] for k in ("a1", "a2", "da1", "da2"))): no.append("기대수익")
    if not (f["pf"] > g["pf"] and f["lose"] >= g["lose"] - .003): no.append("손실")
    if not (f["w_wo"] > g["win"] and f["d_wo"] > g["dwin"] and f["a_wo"] > 0 and f["a_wo"] > g["avg"] and x["da_wo"] > g["davg"]): no.append("쏠림")
    return no


def show(f, g=None): return L.line(f) + (f" | 유지율 {P(f['n'] / g['n'])}%" if g else "")


def explore(E, C):
    GR = L.group(E); out = {"gold": {}, "slots": [], "near": []}; rng = np.random.default_rng(12)
    for g in GRP:
        t0 = time.time(); s = L.Set(E, C, GR[g]); cs, o, psi = s.grid(); al = np.ones(len(s.i), bool); G0 = {q: s.full(al, q) for q in range(10)}; GX = {q: more(s, al, q) for q in range(10)}; fr0 = L.freq(E, C, g, ()); out["gold"][g] = {"q": G0, "freq": fr0}; print(f"\n━━ {g}: 황금신호 {len(s.i):,}건 · {len(s.u)}일 · 관심종목 한 해 {fr0[0]:.1f}건 {fr0[1]:.1f}일 · 조합 {len(cs):,}")
        for q in range(10): print(f"  [전체] {OUT[q]}: {show(G0[q])}")
        ep = rng.choice([-1., 1.], (psi[0].shape[1], NB)).astype(np.float32)
        for term, qs in TERM.items():
            for tier, (lo, hi, add) in TIER.items():
                cell, mx, why, tot = [], np.full(NB, -9.), {}, 0
                for q in qs:
                    x = {k: v[:, q] for k, v in o.items()}; r = x["n"] / x["n"][0]
                    with np.errstate(invalid="ignore"):
                        sam = (x["n"] >= 100) & (x["nd"] >= 40) & (x["nd1"] >= 15) & (x["nd2"] >= 15) & (r >= lo) & (r < hi); sam[0] = False; nb = [p for p in qs if p != q and p // 5 == q // 5]; near = np.any([o["davg"][:, p] > o["davg"][0, p] for p in nb], axis=0)
                        ok = sam & (x["win"] >= x["win"][0] + add - 1e-6) & (x["dwin"] >= x["dwin"][0] + add - 1e-6) & (x["dw1"] >= x["dw1"][0] - 1e-6) & (x["dw2"] >= x["dw2"][0] - 1e-6) & (x["avg"] > 0) & (x["avg"] > x["avg"][0]) & (x["davg"] > x["davg"][0]) & (x["da1"] > x["da1"][0]) & (x["da2"] > x["da2"][0]) & near
                    j = np.flatnonzero(sam); tot += len(j); [mx.__setitem__(slice(None), np.maximum(mx, (psi[q][j[a:a + 4000]] @ ep).max(0))) for a in range(0, len(j), 4000)]; cell += [(float(x["t"][k]), int(k), q) for k in np.flatnonzero(ok)]
                cell.sort(reverse=True); got, first = [], None
                for t, k, q in cell:
                    m = s.mask(cs[k]); f = s.full(m, q, False); no = judge(f, more(s, m, q), G0[q], GX[q], add)
                    if no: why[no[0]] = why.get(no[0], 0) + 1; continue
                    got.append((t, k, q))
                    if len(got) == 1: first = (t, k, q, m)
                pad = lambda t: float((mx >= t).mean()); r = {"g": g, "term": term, "tier": tier, "cells": tot, "fast": len(cell), "pass": len(got), "why": why}; print(f"\n  ■ {term} · {tier}: 표본을 채운 칸 {tot:,} → 승률·수익이 모두 나은 칸 {len(cell)} → 손실·쏠림까지 {len(got)} · 떨어진 이유 {why}")
                if first:
                    t, k, q, m = first; f = s.full(m, q); f.update(more(s, m, q), t=t, p=pad(t), keep=f["n"] / G0[q]["n"], freq=L.freq(E, C, g, cs[k])); r.update(cs=list(cs[k]), q=q, found=f); print(f"    ★ 황금신호 + {' + '.join(cs[k])} · {OUT[q]} | {show(f, G0[q])} | t {t:.2f} 보정 p {f['p']:.3f} | 관심종목 한 해 {f['freq'][0]:.1f}건 {f['freq'][1]:.1f}일")
                    for h in (x for x in qs if x != q and x // 5 == q // 5): z = s.full(m, h, False); print(f"      이웃 {OUT[h]}: {P(z['win'])}/{P(z['dwin'])}% {P(z['avg'], 1)} (전체 {P(G0[h]['win'])}/{P(G0[h]['dwin'])}% {P(G0[h]['avg'], 1)})")
                    for t, k, q in got[1:6]: f = s.full(s.mask(cs[k]), q, False); print(f"       · {' + '.join(cs[k])} · {OUT[q]}: {f['n']}건 유지 {P(f['n'] / G0[q]['n'])}% 승률 {P(f['win'])}/{P(f['dwin'])}% 평균 {P(f['avg'], 1)}/{P(f['davg'], 1)} t {t:.2f}")
                else: print("    후보 없음")
                out["slots"].append(r)
        print(f"  ({time.time() - t0:.0f}초)"); del psi, o
    return out


def confirm(picks, sets):
    """새 자료 — 한 번만. sets = 종목군 → (이름, E, mk, env)."""
    out = {"gold": {}, "rows": []}; S = {}
    for g, (name, E, mk, env) in sets.items():
        C = conds(E, mk, env); s = L.Set(E, C, L.group(E)[g]); S[g] = s; al = np.ones(len(s.i), bool); out["gold"][name] = {q: s.full(al, q) for q in range(10)}; print(f"\n━━ {name}: 황금신호 {len(s.i):,}건 · {len(s.u)}일 · {len(set(s.t))}종목 · {s.day.min()}~{s.day.max()}")
        for q in range(10): print(f"  [전체] {OUT[q]}: {show(out['gold'][name][q])}")
    for x in picks:
        if x["g"] not in sets: out["rows"].append({**{k: x[k] for k in ("g", "term", "tier", "cs", "q")}, "note": "새 자료 없음 — 전진 기록으로만"}); continue
        s, name = S[x["g"]], sets[x["g"]][0]; q = x["q"]; m = s.mask(x["cs"]); f, G = s.full(m, q), out["gold"][name][q]; t, p = L.tstat(s, m, q); r = {"set": name, **{k: x[k] for k in ("g", "term", "tier", "cs", "q")}, "s": f, "t": t, "p": p, "few": f["nd"] < 40 or f["ne"] < 10}
        if f["n"]: f.update(more(s, m, q)); r["keep"] = f["n"] / G["n"]; r["chk"] = {"승률(신호·하루)": f["win"] > G["win"] and f["dwin"] > G["dwin"], "기대수익": f["avg"] > 0 and f["avg"] > G["avg"], "총이익÷총손실": f["pf"] > G["pf"]}
        out["rows"].append(r)
    for g in sets:
        ps = sorted((r["p"], i) for i, r in enumerate(out["rows"]) if r["g"] == g and r.get("p") is not None and r["p"] == r["p"]); hi = 0.
        for k, (p, i) in enumerate(ps): hi = max(hi, min(1., p * (len(ps) - k))); out["rows"][i]["holm"] = hi
    for r in out["rows"]:
        if "note" in r or not r["s"]["n"]: continue
        r["chk"]["보정 p < .05"] = r.get("holm", 1.) < .05; r["ok"] = not r["few"] and all(r["chk"].values()); x = next(x for x in picks if all(x[k] == r[k] for k in ("g", "term", "tier"))); G = out["gold"][r["set"]][r["q"]]
        print(f"\n[{r['set']} · {r['term']} · {r['tier']}] 황금신호 + {' + '.join(r['cs'])} · {OUT[r['q']]}\n  찾을 때 유지율 {P(x['found']['keep'])}% 승률 {P(x['found']['win'])}/{P(x['found']['dwin'])}% 평균 {P(x['found']['avg'], 1)}/{P(x['found']['davg'], 1)}% 총이익÷손실 {x['found']['pf']:.1f}\n  확인    유지율 {P(r['keep'])}% {L.line(r['s'])}\n  새 자료 전체 {L.line(G)}\n  t {r['t']:.2f} p {r['p']:.4f} 보정 {r.get('holm', np.nan):.4f} · {'표본 부족 → 판정 보류' if r['few'] else '합격' if r['ok'] else '불합격'} · 못 넘은 것 {[k for k, v in r['chk'].items() if not v]}")
    return out


def selftest(E, mk, env, C):
    """뒤를 잘라도 조건이 같은가 · '아님'이 자료 없는 날에 꺼지는가 · 한꺼번에 센 값 = 하나씩 센 값."""
    cut = 20230630; B = {**E, "br": {m: b[b.index <= cut] for m, b in E["br"].items()}}; D = conds(B, mk, env, cut); k = (E["ev"]["day"] <= cut).to_numpy(); bad = [n for n in C if not np.array_equal(C[n][1][k], D[n][1][k])]; assert not bad, bad
    d = E["ev"]["day"].to_numpy(); v3 = int(mk["^VIX3M"].index[0]); vv = int(mk["^VVIX"].index[0]); a = C[NO + "단기 변동성 > 3개월"][1][d < v3]; b = C[NO + "VVIX 상위 10%"][1][d < vv]; assert not a.any() and not b.any(), (v3, vv); y = {n: 100 * (C[n][1] | C[NO + n][1]).mean() for n in C if NO + n in C}
    print("조건을 말할 수 있는 신호의 비율(%) — 100 미만만: " + ", ".join(f"{n} {v:.0f}" for n, v in y.items() if v < 99.5)); assert all(not (C[n][1] & C[NO + n][1]).any() for n in y)
    for a, b in MIRROR: assert not (C[a][1] & C[b][1]).any(), (a, b)
    GR = L.group(E); g = max(GRP, key=lambda g: GR[g].sum()); s = L.Set(E, C, GR[g] & (E["ev"]["day"] % 3 == 0).to_numpy()); cs, o, _ = s.grid(); rng = np.random.default_rng(1)
    for j in rng.integers(1, len(cs), 40):
        for q in (0, 4, 7):
            f = s.full(s.mask(cs[j]), q, False)
            if not f["n"]: continue
            assert f["n"] == o["n"][j, q] and f["nd"] == o["nd"][j, q] and abs(f["win"] - o["win"][j, q]) < 1e-5 and abs(f["dwin"] - o["dwin"][j, q]) < 1e-5 and abs(f["davg"] - o["davg"][j, q]) < 1e-5, (cs[j], q); x = more(s, s.mask(cs[j]), q)
            if f["nd1"] and f["nd2"]: assert abs(x["da1"] - o["da1"][j, q]) < 1e-5 and abs(x["da2"] - o["da2"][j, q]) < 1e-5
            if f["nd"] >= 12: t, _ = L.tstat(s, s.mask(cs[j]), q); assert abs(t - o["t"][j, q]) < 1e-2 * max(1, abs(t)), (t, o["t"][j, q])
    print(f"[시험] {cut} 뒤를 잘라도 조건 {len(C)}개가 같음 · '아님'은 자료 없는 날에 꺼짐 · 한꺼번에 센 값 = 하나씩 센 값 통과")


def main():
    ap = argparse.ArgumentParser(); ap.add_argument("--ev", nargs="+"); ap.add_argument("--env", required=True); ap.add_argument("--confirm"); ap.add_argument("--west"); ap.add_argument("--japan"); ap.add_argument("--mkt-japan"); ap.add_argument("--br", help="찾을 때 쓴 시장 확산 표(br.pkl)"); a = ap.parse_args(); t0 = time.time(); R = lambda f: pickle.load(open(f, "rb")); mk, env = R(os.path.join(a.env, "mkt.pkl")), R(os.path.join(a.env, "env2.pkl"))
    if a.confirm:
        sets = {}
        if a.west: E = R(a.west); b = R(a.br)["US"]; E["br"] = {**E["br"], "US": b}; sets["미국 주식"] = ("서구", E, mk, env)      # 시장 조건은 미국 것 그대로(확산도 찾을 때 쓴 미국 표)
        if a.japan: sets["한국 주식"] = ("일본", R(a.japan), R(a.mkt_japan), env)
        o = confirm(json.load(open(a.confirm))["picks"], sets)
    else: E = [R(f) for f in a.ev]; E = E[0] if len(E) == 1 else L.V.merge(E); C = conds(E, mk, env); print(f"신호 {len(E['ev']):,} · 조건 {len(C)} · {time.time() - t0:.0f}초"); selftest(E, mk, env, C); o = explore(E, C)
    s = json.dumps(o, ensure_ascii=False, default=lambda v: v.item() if hasattr(v, "item") else str(v), separators=(",", ":")); print(f"\n걸린 시간 {time.time() - t0:.0f}초"); b = base64.b64encode(gzip.compress(s.encode())).decode(); print("\n".join("@@GF" + b[k:k + 8000] for k in range(0, len(b), 8000)))


if __name__ == "__main__": main()
