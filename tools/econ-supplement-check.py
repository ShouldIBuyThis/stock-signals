#!/usr/bin/env python3
"""누락분 보완 점검 2(읽기 전용) — 기술 순위 재현 차이의 원인과 공식 발표일 확인. 저장소 파일을 바꾸지 않는다."""
import importlib.util, io, itertools, json, os, re, sys, tempfile, urllib.request
import numpy as np, pandas as pd
HERE = os.path.dirname(os.path.abspath(__file__)); REPO = os.path.dirname(HERE)
sp = importlib.util.spec_from_file_location("econ_daily", os.path.join(HERE, "econ-daily.py")); ED = importlib.util.module_from_spec(sp); sp.loader.exec_module(ED)
ES, OX = ED.ES, ED.OX
CX = ED.jload(os.path.join(REPO, "backtest", "cross_analysis.json"), {}); O = {r["key"]: r for r in CX["rows"]}; DAY = pd.Timestamp(CX["asof"])

# ── 1) 발표일: 파일 안의 발표일(EIA) · 서버가 알려 주는 파일 갱신 시각 ──
for nm, u in (("원유 재고", "pet/hist_xls/WCESTUS1w.xls"), ("원유 생산", "pet/hist_xls/WCRFPUS2w.xls"), ("가스 저장", "ng/hist_xls/NW2_EPG0_SWO_R48_BCFw.xls"), ("WTI", "pet/hist_xls/RWTCd.xls"), ("헨리허브", "ng/hist_xls/RNGWHHDd.xls")):
    try:
        c = pd.read_excel(io.BytesIO(ES.http("https://www.eia.gov/dnav/" + u)), sheet_name="Contents", header=None, engine="xlrd")
        cells = [str(x) for x in c.values.ravel() if str(x) != "nan"]
        i = {k: next((cells[j + 1] for j, x in enumerate(cells[:-1]) if x.lower().startswith(k)), None) for k in ("release date", "next release")}
        print("EIA", nm, i, [x for x in cells if re.search(r"20(26|27)", x)][:5], flush=True)
    except Exception as e: print("EIA", nm, type(e).__name__, str(e)[:90])
src = open(os.path.join(HERE, "econ_sources.py"), encoding="utf-8").read()
for u in sorted(set(re.findall(r'"(https://(?:www\.census\.gov|www\.federalreserve\.gov|www\.freddiemac\.com|www\.matteoiacoviello\.com|www\.newyorkfed\.org|econdata[^"]*)[^"{}\\]*)"', src))):
    try:
        with urllib.request.urlopen(urllib.request.Request(u, method="HEAD", headers={"User-Agent": "Mozilla/5.0"}), timeout=15) as r: print("갱신", u[-60:], r.headers.get("Last-Modified"), flush=True)
    except Exception as e: print("갱신", u[-60:], type(e).__name__, str(e)[:60])
try:
    t = re.sub(r"<[^>]+>|\s+", " ", ES.http("https://www.census.gov/retail/sales.html").decode("utf-8", "ignore")); print("소매판매 속보:", [m for m in re.findall(r"[^.]{0,80}(?:November|October) 2026[^.]{0,140}", t)][:5])
except Exception as e: print("소매판매 속보", type(e).__name__, str(e)[:90])

# ── 2) 기술 순위: 저장본(12-23 17시대 ET 수집) vs 지금 같은 날짜 종가 ──
us = {t["key"]: [x for x in t["stocks"] if not ED.is_kr(x)] for t in ED.THEMES}; tk = sorted({x for v in us.values() for x in v} | {"SPY", "SLV", "GLD", "GDX", "FXY"})
px = OX.fetch_prices(tk, "2026-08-01", synthetic=False, sess=None); C = ED.closes({t: d.loc[:DAY] for t, d in px.items()})
F = {}
for t in tk:
    if t not in C: continue
    s = C[t].dropna()
    if len(s) > 26: F[t] = dict(d=s.index[-1], p=s.iloc[-1], r=(s.iloc[-1] / s.iloc[-21] - 1) * 100, up=bool(s.iloc[-1] > s.rolling(20).mean().iloc[-1]), r1=(s.iloc[-2] / s.iloc[-22] - 1) * 100, up1=bool(s.iloc[-2] > s.rolling(20).mean().iloc[-2]), n=len(s))
print("12-23 봉이 없는 종목", [t for t in tk if t not in F or F[t]["d"] != DAY], "봉 수 분포", pd.Series([v["n"] for v in F.values()]).value_counts().to_dict())
def old(k):
    m = re.search(r"20일 ([+-][\d.]+)% · 20일선 위 (\d+)%", " ".join(O[k]["why"])); return (float(m.group(1)), int(m.group(2))) if m else None
same = part = 0
for k, v in us.items():
    m = [x for x in v if x in F]; o = old(k)
    if not o or len(m) < 3: continue
    a = (round(float(np.mean([F[x]["r"] for x in m])), 1), round(float(np.mean([F[x]["up"] for x in m])) * 100))
    if abs(a[0] - o[0]) <= .1 and abs(a[1] - o[1]) <= 1: same += 1; continue
    hit = None
    for n in range(1, min(4, len(m) - 2)):                       # 그때 12-23 봉이 비어 빠졌던 종목이 있었나
        for c in itertools.combinations(m, n):
            r = [x for x in m if x not in c]
            if abs(np.mean([F[x]["r"] for x in r]) - o[0]) <= .06 and abs(np.mean([F[x]["up"] for x in r]) * 100 - o[1]) <= 1: hit = c; break
        if hit: break
    b = (round(float(np.mean([F[x]["r1"] for x in m])), 1), round(float(np.mean([F[x]["up1"] for x in m])) * 100))
    part += bool(hit); print("  ", k, "저장", o, O[k]["tech"], "지금", a, "하루 전(12-22)", b, "| 빼면 맞는 종목", hit, "/", len(m))
print("같음", same, "· 몇 종목 빼면 맞음", part)
print("SLV·GLD·GDX·FXY 20일", {t: (round(F[t]["r"], 2), round(F[t]["r1"], 2)) for t in ("SPY", "SLV", "GLD", "GDX", "FXY") if t in F})
