#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""나스닥(QQQ) 등급 조건을 SPY에 그대로 대 보면 통하나 — 읽기 전용 확인(로그만, 파일 안 고침).

규칙은 index.html qqqTierRule()과 같고 하나도 새로 고르지 않는다(결과 보기 전 고정):
  큰 매수 우위 = 3일 이상 연속 하락 · VXN 28 이상에서 꺾임 · 바닥권(관심종목 20일선 위 30% 미만)+VXN 하락 중 하나
  매수 우위    = 2일 연속 하락 · 바닥권
  연속 하락은 그 지수 자신의 종가로 센다. VXN·바닥권은 QQQ 카드와 같은 값을 쓴다.
합격선(기존 세 관문 그대로): 표본 15건 이상 · +3일 기준선보다 5%p 이상 높음 · 앞뒤 반쪽 모두 기준선 위.
지수는 조금이라도 오르면 승(0 기준). 배당 조정 종가. 같은 날 겹친 표본은 날짜 하나로 센다.
사용: python3 tools/spy-grade-check.py
"""
import sys
import numpy as np
import pandas as pd
import yfinance as yf
sys.path.insert(0, ".")
import main as M

UNIV = sorted({tk for d in M.WATCHLIST.values() for tk in d} - set(M.LEVERAGED))
px = yf.download(sorted(set(UNIV + ["QQQ", "SPY", "^VXN"])), period="6y", auto_adjust=True, progress=False, group_by="ticker", threads=True)
def close(tk):
    try: return px[tk]["Close"].dropna()
    except Exception: return None
base = close("SPY")
idx = base.index
vx = close("^VXN").reindex(idx).ffill()
ab = pd.DataFrame(index=idx)
for tk in UNIV:
    c = close(tk)
    if c is None or len(c) < 60: continue
    c = c.reindex(idx); ab[tk] = (c > c.rolling(20).mean()).astype(float).where(c.notna())
br = (ab.mean(axis=1) * 100).where(ab.notna().sum(axis=1) >= 20)
HS = (1, 3, 5, 10)
def frame(tk):
    c = close(tk).reindex(idx); down = (c < c.shift(1)).to_numpy(); st = np.zeros(len(c), int)
    for i in range(1, len(c)): st[i] = st[i - 1] + 1 if down[i] else 0
    d = pd.DataFrame({"c": c, "st": st, "v": vx, "vp": vx.shift(1), "br": br}, index=idx)
    for h in HS: d[f"f{h}"] = (c.shift(-h) / c - 1) * 100
    d["peak"] = (d.v >= 28) & (d.v < d.vp); d["bot"] = d.br < 30; d["bp"] = d.bot & (d.v < d.vp)
    d["a3"] = d.st >= 3; k = d.a3.astype(int) + d.peak.astype(int) + d.bp.astype(int)
    d["big"] = k >= 1; d["two"] = k >= 2; d["small"] = ~d.big & ((d.st == 2) | d.bot)
    return d.dropna(subset=["br"])
def rate(s): s = s.dropna(); return (round(float((s > 0).mean() * 100)), len(s), round(float(s.mean()), 2)) if len(s) else (None, 0, None)
for years in (3, 5):
    print(f"\n■ 최근 {years}년")
    for tk in ("QQQ", "SPY"):
        d = frame(tk); d = d[d.index >= d.index[-1] - pd.DateOffset(years=years)]
        d = d[d.f10.notna()]; mid = d.index[len(d) // 2]
        B = {h: rate(d[f"f{h}"]) for h in HS}
        B1 = {h: rate(d[d.index < mid][f"f{h}"]) for h in HS}; B2 = {h: rate(d[d.index >= mid][f"f{h}"]) for h in HS}
        print(f"{tk} {d.index[0].date()}~{d.index[-1].date()} {len(d)}일 | 기준선 " + " ".join(f"+{h}일 {B[h][0]}% {B[h][2]:+.2f}" for h in HS) + f" | 앞 {B1[3][0]}% 뒤 {B2[3][0]}% (+3일)")
        for nm, key in (("매수 우위(2일 하락·바닥권)", "small"), ("큰 매수 우위 전체", "big"), (" · 3일 이상 하락", "a3"), (" · VXN 꺾임", "peak"), (" · 바닥권+VXN 하락", "bp"), ("조건 2개 이상", "two")):
            s = d[d[key]]; a, b = s[s.index < mid], s[s.index >= mid]
            if not len(s): print(f"  {nm}: 0건"); continue
            R = {h: rate(s[f"f{h}"]) for h in HS}; ra, rb = rate(a.f3), rate(b.f3)
            runs = int((~d[key].shift(1, fill_value=False) & d[key]).sum())
            ok = R[3][1] >= 15 and R[3][0] - B[3][0] >= 5 and ra[0] is not None and rb[0] is not None and ra[0] > B1[3][0] and rb[0] > B2[3][0]
            print(f"  {nm}: {R[3][1]}건(따로 떨어진 구간 {runs}) " + " ".join(f"+{h}일 {R[h][0]}%({R[h][0]-B[h][0]:+d}) {R[h][2]:+.2f}" for h in HS) + f" | 앞 {ra[0]}%({ra[1]}) 뒤 {rb[0]}%({rb[1]}) | {'통과' if ok else '미달'}")
