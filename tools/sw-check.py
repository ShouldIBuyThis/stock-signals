#!/usr/bin/env python3
"""sw-ctrl.py 검산 — 같은 자료를 다른 방식(매매 하나씩, 표를 직접 찾아서)으로 다시 계산해 저장된 결과와 비교한다(연구용 · 읽기 전용)."""
import argparse, importlib.util, json, os, pickle, sys
import numpy as np, pandas as pd
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__))); sys.path.insert(0, ROOT)


def mod(n, f): sp = importlib.util.spec_from_file_location(n, os.path.join(ROOT, "tools", f)); m = importlib.util.module_from_spec(sp); sys.modules[n] = m; sp.loader.exec_module(m); return m


a = argparse.ArgumentParser(); a.add_argument("--rot"); a.add_argument("--stk"); a = a.parse_args(); raw = pickle.load(open(os.path.join(a.rot, "sig.pkl"), "rb")); sig, raw = raw["sig"], raw["raw"]
ev = pickle.load(open(os.path.join(a.stk, "ev.pkl"), "rb")); PF = mod("pfl", "pf-lib.py"); s = PF.Data(ev, json.load(open(os.path.join(a.stk, "env.json"))))


def px(t, div):
    """야후 원본 표 → 날짜별 시가·종가. div면 배당만큼 앞 가격을 내린다(직접 계산)."""
    d = raw[t]["df"].copy(); d.index = [int(str(x)[:10].replace("-", "")) for x in d.index]; o, c = d["Open"].to_numpy(float), d["Close"].to_numpy(float); v = d["Div"].fillna(0).to_numpy(float) if "Div" in d else np.zeros(len(d)); f = np.ones(len(d))
    if div:
        for i in range(len(d) - 1, 0, -1): f[i - 1] = f[i] * (1 - v[i] / c[i - 1])
    return {k: (x, y) for k, x, y in zip(d.index, o * f, c * f)}, list(d.index)


print("QQQ 표 열", list(raw["QQQ"]["df"].columns), {k: v for k, v in raw["QQQ"].items() if k != "df"} if len(raw["QQQ"]) < 8 else "")
q, qd = px("QQQ", False); qi = {x: i for i, x in enumerate(qd)}; cq = pd.Series([q[x][1] for x in qd]); m20, m60 = cq.rolling(20).mean(), cq.rolling(60).mean(); reg = {}
for i, x in enumerate(qd):
    if i < 65: continue
    c, u, w = cq[i], m20[i], m60[i]; reg[x] = "강세" if c >= u and u >= w and u > m20[i - 5] else "약세" if c < u and c < w else "주의" if c < u else "중립"
days = pd.Series([reg[x] for x in qd if x in reg and 20150101 <= x <= 20261224]).value_counts().to_dict(); out = {}; cnt = {}
G = s.g("grade"); W = s.E["watch"].to_numpy(bool); safe = s.safe(20); g = s.gold[:, 0]
for i in range(len(s.t)):
    if s.mk[i] != "US" or s.kind[i] != "주식" or G[i, 0] != 5 or W[i] or not safe[i] or not s.buy[i, 1]: continue
    d1 = int(s.di[i, 1])
    if d1 < 20150101 or d1 not in qi: continue
    k = qi[d1]; r = reg[qd[k - 1]]; cnt[r] = cnt.get(r, 0) + 1; z = []
    for h in (5, 7, 10):
        if k + h >= len(qd) or s.last[i] < h + 1: z = None; break
        c = s.C[i, h + 1]; j = h + 1
        while not c == c: j -= 1; c = s.C[i, j]
        z.append((c * (1 - s.cs[i, h + 1]) / (s.O[i, 1] * (1 + s.cb[i])) - 1) - (q[qd[k + h]][1] * (1 - .0012 - .0000206) / (q[d1][0] * 1.0012) - 1))
    if z is None: continue
    p = 0 if d1 < 20210101 else 1
    for n, ok in (("강한매수 전체", True), ("황금신호", bool(g[i])), ("강한다중", s.tier[i, 0] == 3)):
        if ok: out.setdefault(n, ([], []))[p].append(np.mean(z))
for n, v in out.items(): print(f"[검산] {n}: {len(v[0])}/{len(v[1])}건 QQQ 초과(5·7·10일 평균) {np.mean(v[0]) * 100:+.2f}%/{np.mean(v[1]) * 100:+.2f}%")
print("[검산] 국면별 강한매수 건수", cnt, "· 국면별 거래일", days)
for t, u in (("TQQQ", "QQQ"), ("SOXL", "SOXX"), ("NAIL", "ITB")):
    b, bd = px(u, True); r = {h: [b[bd[i + h]][1] * (1 - .0012 - .0000206) / (b[x][0] * 1.0012) - 1 for i, x in enumerate(bd) if 20150101 <= x <= 20201231 and i + h < len(bd)] for h in (5, 7)}; print(f"[검산] {u} 아무 날(2015~2020) 5·7일", [f"{np.mean(v) * 100:+.2f}%" for v in r.values()])
