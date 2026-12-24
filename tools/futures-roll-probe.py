#!/usr/bin/env python3
"""읽기 전용 조사(연구용 · 저장 없음): 야후 연속 선물(=F)의 하루 등락 가운데 '월물 교체'로 생긴 가격 차이를 가려낼 수 있는가.

연속 선물 종가가 그날 어느 개별 월물의 종가와 같은지 맞춰 보고, 붙어 있던 월물이 바뀐 날(교체일)에
  · 연속 선물이 보여 주는 등락률(앞 월물 종가 → 새 월물 종가)
  · 같은 월물 기준 등락률(새 월물 전일 종가 → 새 월물 종가)
을 나란히 낸다. 둘의 차이가 '교체로 생긴 가격 차이'다.
  python tools/futures-roll-probe.py [개월수=14]"""
import sys
import warnings
from datetime import date

import pandas as pd
import yfinance as yf

warnings.filterwarnings("ignore")
MC = "FGHJKMNQUVXZ"
F = {"NG=F": ("NG", "NYM", "천연가스"), "CL=F": ("CL", "NYM", "WTI"), "BZ=F": ("BZ", "NYM", "브렌트"),
     "GC=F": ("GC", "CMX", "금"), "SI=F": ("SI", "CMX", "은"), "HG=F": ("HG", "CMX", "구리")}


def hist(t, period):
    try:
        d = yf.Ticker(t).history(period=period, interval="1d", auto_adjust=False)
        s = d["Close"].dropna()
        s.index = [x.strftime("%Y-%m-%d") for x in s.index]
        return s
    except Exception:
        return pd.Series(dtype=float)


def main():
    back = int(sys.argv[1]) if len(sys.argv) > 1 else 14
    today = date.today()
    tot = []
    for cont, (root, ex, nm) in F.items():
        c = hist(cont, f"{back}mo")
        if not len(c):
            print(f"[{nm}] 연속 선물 자료 없음"); continue
        info = {}
        try:
            i = yf.Ticker(cont).info
            info = {k: i.get(k) for k in ("underlyingSymbol", "expireDate", "regularMarketPrice", "regularMarketPreviousClose", "previousClose")}
        except Exception as e:
            info = {"err": type(e).__name__}
        cons = {}
        y, m = today.year, today.month
        for k in range(-back, 5):
            yy, mm = y + (m - 1 + k) // 12, (m - 1 + k) % 12
            tk = f"{root}{MC[mm]}{yy % 100:02d}.{ex}"
            s = hist(tk, "2y")
            if len(s):
                cons[tk] = s
        print(f"[{nm} {cont}] 일봉 {len(c)}개 {c.index[0]}~{c.index[-1]} · 받은 개별 월물 {len(cons)}개 · 야후 표시 {info}")
        mp = {}
        for d, v in c.items():
            best = None
            for tk, s in cons.items():
                if d in s.index and abs(s[d] / v - 1) < 0.0006:
                    if best is None or tk < best:
                        best = tk
                    if best is not None and abs(s[d] / v - 1) < 1e-9:
                        best = tk; break
            mp[d] = best
        dd = list(c.index)
        known = sum(1 for d in dd if mp[d])
        rolls, big = [], 0
        for a, b in zip(dd, dd[1:]):
            if mp[a] and mp[b] and mp[a] != mp[b]:
                new = cons[mp[b]]
                shown = (c[b] / c[a] - 1) * 100
                same = (new[b] / new[a] - 1) * 100 if a in new.index else None
                rolls.append((b, mp[a], mp[b], shown, same))
                if same is not None and abs(shown - same) >= 1:
                    big += 1
        print(f"  월물을 맞춘 날 {known}/{len(dd)} · 교체일 {len(rolls)}번 · 그중 표시 등락과 같은 월물 등락이 1%p 이상 다른 날 {big}번")
        for b, o, n, shown, same in rolls[-14:]:
            print(f"    {b} {o}→{n} 표시 {shown:+.2f}% · 같은 월물 {'' if same is None else f'{same:+.2f}%'} · 차이 {'' if same is None else f'{shown - same:+.2f}%p'}")
        tail = dd[-6:]
        print("  최근:", " | ".join(f"{d[5:]} {c[d]:.3f} {mp[d] or '?'}" for d in tail))
        tot += [abs(sh - sa) for _, _, _, sh, sa in rolls if sa is not None]
    if tot:
        s = pd.Series(tot)
        print(f"[합계] 교체일 {len(s)}번 · 차이 절댓값 중앙 {s.median():.2f}%p · 평균 {s.mean():.2f}%p · 최대 {s.max():.2f}%p · 1%p 이상 {int((s >= 1).sum())}번 · 3%p 이상 {int((s >= 3).sum())}번")


if __name__ == "__main__":
    main()
