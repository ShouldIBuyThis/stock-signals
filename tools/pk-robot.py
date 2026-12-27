#!/usr/bin/env python3
"""고점판독기 재연구 ④ 로봇 청산과 연결(읽기 전용). 기준: docs/2026-12-27-peak-three-prereg.md §8.

앞 로봇 연구의 매매(ev.pkl)를 그냥 든 것과, 이익 중에 고점 신호가 켜지면 다음 날 시가에 절반·전량 판 것을 짝지어 비교한다.
사용: python tools/pk-robot.py --ev /tmp/lab-data --data /tmp/pk [--check]     (--check = 손익 없이 다른 방식으로 다시 계산해 맞춰 보기만 · --null 20 = 가짜 신호가 통과하는지)
"""
import argparse
import importlib.util
import json
import os
import pickle
import sys

import numpy as np

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


def mod(n, f):
    sp = importlib.util.spec_from_file_location(n, os.path.join(ROOT, "tools", f)); m = importlib.util.module_from_spec(sp); sys.modules[n] = m; sp.loader.exec_module(m); return m


L = mod("pfl", "pf-lib.py"); P = mod("pks", "pk-stats.py"); R = L.R; NAN = float("nan")
ENT = {"강한매수 전체": lambda s, h: np.ones(s.n, bool), "정예": lambda s, h: s.safe(h) & s.ev[0][:, 0] & s.ev[1][:, 0] & s.ev[3][:, 0], "교차3": lambda s, h: s.safe(h) & (s.x[:, 0] >= 3)}


def look(s, T):
    """사건 × 보유일 → 고점 재료 표의 줄 번호(없으면 −1)."""
    key = T["tid"].astype(np.int64) * 100000000 + T["di"]; at = {t: i for i, t in enumerate(T["t"])}; t = np.array([at.get(x, -1) for x in s.t]); q = np.where((t[:, None] >= 0) & (s.di > 0), t[:, None].astype(np.int64) * 100000000 + s.di, -1); j = np.minimum(np.searchsorted(key, q), len(key) - 1); return np.where((key[j] == q) & T["use"][j], j, -1)


def flags(s, T, S, res):
    j = look(s, T); ix = S.ix; X = T["X"]; g = lambda w: np.where(j >= 0, w[np.maximum(j, 0)], False); al = lambda co: np.logical_and.reduce([X[:, ix[b]] for b in co]); F = {"절반 · Q 20개 중 하나라도": (.5, g(np.logical_or.reduce([al(c) for _, c in P.q22()]))), "전량 · 추세 이탈": (1., g(al(("K_20", "HOT10"))))}
    for k, q in (("A", .5), ("B", 1.)):
        z = [al(o["combo"]) & S.G[o["g"]] for o in (res[k]["pass"] if res else [])]
        if z: F[f"{'절반' if q < 1 else '전량'} · {k} 통과 조합 {len(z)}개"] = (q, g(np.logical_or.reduce(z)))
    return F, j


def eff(s, hold, q):
    """이익인 날 k의 신호 → 그 뒤 처음 팔 수 있는 시가에 q만큼 판 값 − 끝까지 든 값(건 전체 기준). 보유 끝 전에 못 팔면 0."""
    base = L.trade(s, hold); pay = s.O[:, 1] * (1 + s.cb); E = np.zeros((s.n, hold)); nx = np.zeros(s.n)
    for k in range(hold - 1, 0, -1):
        with np.errstate(invalid="ignore"): sell = s.O[:, k + 1] * (1 - s.cs[:, k + 1]) / pay - 1 - base
        nx = np.where(s.so[:, k + 1], q * sell, nx); E[:, k] = nx
    with np.errstate(invalid="ignore"): win = s.C[:, :hold] > s.O[:, 1:2]
    win[:, 0] = False; return base, np.where(np.isfinite(base)[:, None], E, np.nan), win


def first(F, win, hold): f = F[:, :hold] & win; f[:, 0] = False; return np.where(f.any(1), f.argmax(1), -1)


def control(s, E, win, k1, hold):
    """같은 시장·같은 보유일에 이익이지만 신호가 없던 사건의 같은 달 평균(20건 미만이면 같은 해)."""
    out = np.full(s.n, np.nan)
    for m in ("KR", "US"):
        for k in range(1, hold):
            w = (s.mk == m) & win[:, k] & np.isfinite(E[:, k]); me = np.flatnonzero((s.mk == m) & (k1 == k) & np.isfinite(E[:, k])); c = w & ((k1 < 0) | (k1 > k))
            for i in me:
                z = c & (s.mo == s.mo[i])
                if z.sum() < 20: z = c & (s.yr == s.yr[i])
                if z.any(): out[i] = E[z, k].mean()
    return out


def slow(s, i, hold, f, q):
    """한 건을 하루씩 — 검산용."""
    if not s.buy[i, 1] or s.last[i] < hold: return NAN, NAN
    o = s.O[i, 1]; pay = o * (1 + s.cb[i]); K = s.O.shape[1]
    def run(sig):
        left, got, pend = 1., 0., False
        for k in range(1, K):
            if k > 1 and s.so[i, k] and (pend == "끝" or (pend and k <= hold)): z = left if pend == "끝" else min(q, left); got += z * s.O[i, k] * (1 - s.cs[i, k]); left -= z; pend = None
            if left <= 1e-12: break
            if k >= hold:
                if s.sc[i, k]: got += left * s.C[i, k] * (1 - s.cs[i, k]); left = 0.; break
                pend = "끝"
            elif sig and pend is False and f[i, k] and s.C[i, k] > o: pend = True
            if k == s.last[i]: got += left * s.C[i, k] * (1 - s.cs[i, k]); left = 0.; break
        return got / pay - 1
    a, b = run(False), run(True); return a, b - a


def judge(s, F, show=True):
    """모든 칸의 판정. → (칸 목록, 통과 수)"""
    rows, C = [], {}
    for nm, (q, fl) in F.items():
        for h in (10, 20): base, E, win = eff(s, h, q); k1 = first(fl, win, h); C[nm, h] = (base, k1, np.where(k1 > 0, E[np.arange(s.n), np.maximum(k1, 0)], np.nan), control(s, E, win, k1, h))
    for en, ef in ENT.items():
        for nm in F:
            for m in (None, "KR", "US"):
                r = {"진입": en, "신호": nm, "시장": m or "합"}
                for h in (10, 20):
                    base, k1, d, c = C[nm, h]; w = ef(s, h) & (k1 > 0) & np.isfinite(base) & (np.ones(s.n, bool) if m is None else s.mk == m); r[h] = {k: R.clus(d[w & p], s.mo[w & p]) for k, p in s.part.items()}; w2 = w & ~s.part["①"] & (s.yr >= 2016); r[h]["합"] = R.clus(d[w2], s.mo[w2]); r[h]["대조"] = R.clus(d[w2] - c[w2], s.mo[w2]); r[h]["그냥"] = float(np.nanmean(base[w2])) if w2.any() else NAN; t, y = s.t[w2], s.yr[w2]; r[h]["쏠림"] = (np.unique(t, return_counts=True)[1].max() / len(t), np.unique(y, return_counts=True)[1].max() / len(y)) if len(t) else (1, 1)
                rows.append(r)
    J = [(i, h) for i, r in enumerate(rows) for h in (10, 20) if r[h]["①"][0] >= 100 and r[h]["①"][1] > 0 and r[h]["①"][2] < .05]; hp = dict(zip(J, P.holm(np.array([max(rows[i][h]["합"][2], rows[i][h]["대조"][2]) for i, h in J])))) if J else {}
    for i, r in enumerate(rows):
        for h in (10, 20):
            z = r[h]; f = []
            if (i, h) not in hp: f.append("①")
            else:
                if not all(z[k][0] and z[k][1] > 0 for k in ("②", "③", "④")): f.append("칸마다 수익")
                if not (z["합"][1] > 0 and hp[i, h] < .05): f.append("여러 번 시험한 몫(Holm)")
                if not (z["대조"][1] > 0 and z["대조"][2] < .05): f.append("신호 없는 이익 매도보다")
                if not r[30 - h]["합"][1] > 0: f.append("다른 보유 기간")
                if z["쏠림"][0] > .2 or z["쏠림"][1] > .4: f.append("쏠림")
            r[h]["fail"] = f; c = " / ".join(f"{z[k][1] * 100:+.2f}({z[k][0]})" for k in ("①", "②", "③", "④"))
            if show: print(f"{'✅' if not f else ' ·'} {r['진입']} · {r['신호']} · {r['시장']} · {h}일: 짝 차이 {c} · 합 {z['합'][1] * 100:+.2f}%p(p {z['합'][2]:.3f}) · 신호 없는 이익 매도 대비 {z['대조'][1] * 100:+.2f}(p {z['대조'][2]:.3f}) · 그냥 들었을 때 {z['그냥'] * 100:+.2f}% · 못 넘음: {', '.join(f) or '없음'}")
    return rows, sum(not r[h]["fail"] for r in rows for h in (10, 20))


def main():
    ap = argparse.ArgumentParser(); ap.add_argument("--ev", required=True); ap.add_argument("--data", required=True); ap.add_argument("--check", action="store_true"); ap.add_argument("--null", type=int, default=0); a = ap.parse_args()
    s = L.Data(pickle.load(open(os.path.join(a.ev, "ev.pkl"), "rb")), json.load(open(os.path.join(a.ev, "env.json")))); T = pickle.load(open(os.path.join(a.data, "pk.pkl"), "rb")); S = P.Pk(T); f = os.path.join(a.data, "pkres.pkl"); res = pickle.load(open(f, "rb")) if os.path.exists(f) else None; F, j = flags(s, T, S, res)
    print(f"매매 {s.n:,}건 · 고점 재료와 이어진 날 {(j[:, 1:11] >= 0).mean():.1%} · 신호 {list(F)}")
    if a.check:
        g = np.random.default_rng(5); bad = n = 0
        for nm, (q, fl) in F.items():
            for h in (10, 20):
                base, E, win = eff(s, h, q); k1 = first(fl, win, h); pick = np.r_[g.choice(s.n, min(400, s.n), replace=False), g.choice(np.flatnonzero(k1 > 0), min(400, int((k1 > 0).sum())), replace=False)] if (k1 > 0).any() else g.choice(s.n, min(400, s.n), replace=False)
                for i in pick:
                    x, d = slow(s, i, h, fl, q); y = 0. if k1[i] < 0 or not np.isfinite(base[i]) else E[i, k1[i]]; n += 1; bad += not ((x != x and base[i] != base[i]) or (abs(x - base[i]) < 1e-9 and abs(d - y) < 1e-9))
        print(f"한 건씩 다시 계산: {n:,}건 중 다른 것 {bad}"); assert bad == 0; return
    if a.null:                                      # 가짜 신호: 같은 시장 안에서 매매끼리 신호 줄을 바꿔 끼운다
        g = np.random.default_rng(20261227); z = []
        for k in range(a.null):
            o = np.arange(s.n)
            for m in ("KR", "US"): w = np.flatnonzero(s.mk == m); o[w] = g.permutation(w)
            z.append(judge(s, {nm: (q, fl[o]) for nm, (q, fl) in F.items()}, False)[1])
        bad = sum(x > 0 for x in z); print(f"가짜 신호 {a.null}회 중 하나라도 통과한 회차 {bad} (1 이하라야 결과를 연다)"); assert bad <= max(1, a.null // 20); return
    rows, n = judge(s, F); pickle.dump(rows, open(os.path.join(a.data, "pkrobot.pkl"), "wb"), protocol=4); print("통과", n, "/", 2 * len(rows))


if __name__ == "__main__": main()
