#!/usr/bin/env python3
"""내 보유종목 '보유 전략' 통계표(backtest/hold-table.json)를 매주 다시 만든다 — .github/workflows/hold-table.yml 전용.

무엇: 시장마다 달의 마지막 거래일에 '본전까지 N% 남은 사람'을 두고 언제 본전이 왔는지, 열 가지 대응 방법마다 계좌가 어떻게 됐는지 센다.
정의·표본 규칙·비용은 docs/2027-01-01-hold-prereg.md(연구 기준) 그대로다. 여기서는 숫자만 새 날짜까지 다시 세고, 합격 판정은 하지 않는다.
  (매주 다시 시험하면 우연히 합격하는 방법이 언젠가 나온다 → 384번 비교·통과 0은 2027-01-01 연구 결과로 화면에 고정해 둔다.)
종목 묶음 여섯: 미국 주식 · 한국 주식 · 미국 ETF · 한국 ETF · 미국 레버리지 · 한국 레버리지. 서로 섞지 않고, 표본이 모자란 칸은 비운다.
자료: 야후 일봉(무료). 원장·signals.json·산식은 읽지도 고치지도 않는다. 가격 원본은 저장하지 않고 집계한 비율만 남긴다.

사용: python tools/hold-table.py --gate                                     지금 돌려도 되는 시각인가(GITHUB_OUTPUT에 go=1/0)
      python tools/hold-table.py --out NEW.json --old backtest/hold-table.json   받기 → 계산 → 이전 표와 대조(이상하면 3으로 끝나고 파일을 만들지 않는다)
      python tools/hold-table.py --hr hr.pkl --out NEW.json                       연구 때 뽑아 둔 표본(tools/hr-lab.py 결과)으로 표만 만들기
"""
import argparse
import importlib.util
import json
import multiprocessing as mp
import os
import pickle
import sys
import time
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta, timezone

import numpy as np
import pandas as pd

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


def mod(n, f):
    s = importlib.util.spec_from_file_location(n, os.path.join(ROOT, "tools", f)); m = importlib.util.module_from_spec(s); sys.modules[n] = m; s.loader.exec_module(m); return m


RB = mod("rbs", "rb-sim.py")                                # 한국 호가 단위

CLS = ("미국 주식", "한국 주식", "미국 ETF", "한국 ETF", "미국 레버리지", "한국 레버리지"); VOL = ("낮음", "보통", "높음", "전체")
U = (.05, .10, .15, .20, .25, .35, .50, .75, 1.00)          # 본전까지 필요한 상승률
HZ = (21, 63, 126, 252, 756, 1260)                          # 회복을 세는 기간(거래일)
HS = (21, 63, 126, 252)                                     # 대응 방법을 재는 기간
US = (.10, .20, .35, .50)                                   # 계좌 본전을 세는 상승률
CASH = .5                                                   # 가진 주식 1에 쓸 수 있는 현금
WAYS = ("그대로 보유", "지지선 추가매수", "저항선 분할매도", "반등 부분손절", "반등 매도 뒤 재매수", "추가매수 + 반등 매도", "절반 축소", "추세 붕괴 매도", "전량 정리", "정리 뒤 지수")
TAX = {"US": .15, "KR": .154}; IXC = .0012; SIZE = {"US": (10e9, 2e9), "KR": (5e12, 1e12)}
IDX = {"US": "SPY", "KR": "069500.KS"}
BIG, SMALL = .031, .117                                     # 해마다 사라지는 종목 몫(연구에서 잰 값)
NMIN, MMIN, TMIN = 300, 24, 30                              # 칸을 채우는 최소 표본: 건 · 달 · 종목
US0, KR0, USN, KRN = 1450, 1200, 900, 800                   # 연구와 같은 종목 뽑기(이름 해시 순위)
POOL = {"US": 3e10, "KR": 1e12}
KST = timezone(timedelta(hours=9))


# ══ 언제 돌려도 되나 ══
def may_run(now, made, force=False, full=True):
    """(돌려도 되나, 이유). 시장 갱신과 겹치지 않는 토요일 밤 ~ 월요일 새벽(한국시간)에만. 손으로 돌릴 때도 갱신 시간대는 피한다."""
    now = now.astimezone(KST); w, h = now.weekday(), now.hour + now.minute / 60
    if force: busy = (w <= 4 and 8 <= h < 19) or (1 <= w <= 5 and 5.5 <= h < 12); return (False, "시장 갱신 시간대") if busy else (True, "손으로 실행")
    if not ((w == 5 and h >= 19) or w == 6 or (w == 0 and h < 4)): return False, "정해 둔 시간(토 19시 ~ 월 4시)이 아님"
    if made and full and (now.date() - datetime.strptime(made, "%Y-%m-%d").date()).days < 5: return False, f"이번 주 표가 이미 있음({made})"
    return True, "주간 실행"


# ══ 자료 받기 ══
def again(ts, get, tries=3, wait=20):
    """일봉을 못 받은 관심종목만 잠시 쉬었다 하나씩 다시 받는다. 한 번 실패로 화면에서 통계가 사라지지 않게 한다. {종목: 기록}"""
    got = {}
    for k in range(tries):
        left = [t for t in ts if t not in got]
        if not left: break
        time.sleep(wait * (k + 1))
        for t in left:
            o = get(t)
            if o: got[t] = o
    return got


def collect(few=0):
    """연구와 같은 규칙으로 종목을 고르고 일봉·배당·분할·주식 수를 받는다. {종목: 기록}, {시장: 지수}"""
    C = mod("sfc", "sf-collect.py"); import yfinance as yf; E = yf.EquityQuery; C.START, C.D16, C.END = "2005-06-01", "2007-01-01", (datetime.now(KST) + timedelta(days=1)).strftime("%Y-%m-%d")
    t0 = time.time(); watch = {t for g in C.M.WATCHLIST.values() for t in g}; etf = set(C.ETF_US) | set(C.ETF_KR); EX = {"US": ("NYQ", "NMS", "NGM", "NCM", "ASE"), "KR": ("KSC", "KOE")}; jobs, role = [], {}
    shell = set()
    for ex in EX["US"]: shell |= C.pick(E("and", [E("eq", ["exchange", ex]), E("eq", ["industry", "Shell Companies"])]))
    for m, k0, n in (("US", US0, USN), ("KR", KR0, KRN)):
        nm = {x[0]: x[1] for ex in EX[m] for x in C.listing(ex) if C.common(*x) and x[0] not in shell}; c = sorted((t for t in nm if t not in watch and t not in etf and t not in C.LEV), key=C.h01); big = set()
        for ex in EX[m]: big |= C.pick(E("and", [E("eq", ["exchange", ex]), E("gt", ["intradaymarketcap", POOL[m]])])) if ex != "NCM" else set()
        big &= set(nm); new = [t for t in c[k0:k0 + n] if t not in big]; print(f"{m}: 보통주 {len(c)} · 뽑은 종목 {len(new)} · 시총 상위 {len(big)}", flush=True)
        for t in new: jobs.append((t, "주식")); role[t] = "표본"
        for t in sorted(big): jobs.append((t, "주식")); role[t] = "상위"
    for t in sorted(watch - set(role)): jobs.append((t, "레버리지" if t in C.LEV else "일반" if t in C.M.NO_EARNINGS_TICKERS else "주식")); role[t] = "관심"
    for t in sorted((etf | set(C.LEV)) - set(role)): jobs.append((t, "레버리지" if t in C.LEV else "일반")); role[t] = "상품"
    if few: jobs = [j for k, j in enumerate(jobs) if k % max(1, len(jobs) // few) == 0 or j[0] in watch]

    def one_(a):
        t, grp = a; time.sleep(.3); m = C.mkt(t); d = C.hist(t)
        if not isinstance(d, pd.DataFrame): return t, None, "일봉 없음"
        d = d[(d["Close"] > 0) & d["Close"].notna()]
        if len(d) < 150 or not C.liquid(d, m): return t, None, "거래 부족"
        if grp != "주식" and t not in watch:                # 상품 이름 대조 — 목록과 어긋나면 뺀다
            i = C.META.get(t) or {}; n = i.get("longName") or i.get("shortName") or ""
            if i.get("instrumentType") != "ETF" or (grp == "레버리지") != bool(C.LEVWORD.search(n)): return t, None, "이름 불일치"
        o = {"t": t, "grp": grp, "role": role[t], "watch": t in watch, "df": d[["Open", "High", "Low", "Close", "Volume"]].astype(np.float32), "splits": [(str(i)[:10], float(x)) for i, x in d["Stock Splits"].items() if x and x > 0] if "Stock Splits" in d else [], "sh": []}
        if "Dividends" in d: c, v = d["Close"].to_numpy(float), d["Dividends"].fillna(0).to_numpy(float); pc = np.r_[np.nan, c[:-1]]; j = np.flatnonzero((v > 0) & (pc > 0)); y = v[j] / pc[j]; o["div"] = (np.array([int(k.strftime("%Y%m%d")) for k in d.index[j]], np.int64)[y <= .25], y[y <= .25])
        if grp == "주식":
            try: s = C.yf.Ticker(t).get_shares_full(start="2005-01-01"); o["sh"] = [] if s is None else [(str(i)[:10], float(x)) for i, x in s.items() if x == x and x > 0]
            except Exception: pass                          # 주식 수가 없으면 크기 '모름' → 작은 종목 쪽 비율로 낮춘다
        return t, o, None
    ix = {}
    for m, s in IDX.items():
        d = C.hist(s)
        if not isinstance(d, pd.DataFrame): raise SystemExit(f"지수 {s}을 받지 못함: {d}")
        d = d.dropna(subset=["Close"]); ix[m] = {"day": np.array([int(k.strftime("%Y%m%d")) for k in d.index]), "O": d["Open"].to_numpy(float), "C": d["Close"].to_numpy(float)}
    out, why = {}, {}
    with ThreadPoolExecutor(4) as ex:
        for k, (t, o, w) in enumerate(ex.map(one_, jobs)):
            if o: out[t] = o
            else: why.setdefault(w, []).append(t)
            if k % 400 == 399: print(f"  {k + 1}/{len(jobs)} · 받은 것 {len(out)} · {time.time() - t0:.0f}초", flush=True)
    lost = [t for t in why.get("일봉 없음", []) if t in watch]
    if lost:
        G = dict(jobs); got = again(lost, lambda t: one_((t, G[t]))[1]); out.update(got); why["일봉 없음"] = [t for t in why["일봉 없음"] if t not in got]; print("관심종목 다시 받기:", " ".join(lost), "→ 받음", " ".join(got) or "없음", flush=True)
    print("받은 종목", len(out), "· 못 쓴 종목", {k: len(v) for k, v in why.items()}, f"· {time.time() - t0:.0f}초", flush=True)
    if not few and len(out) < .55 * len(jobs): raise SystemExit("자료가 모자라 멈춤")
    return out, ix


def arrays(o, B):
    """받은 일봉 → 계산용 배열. 거래 가능한 날·오류 구간·시가총액은 tools/sf-build.py prep() 그대로."""
    B.D0, B.D1 = ("2007-01-01" if o["role"] in ("표본", "상품") else "2016-01-01"), "2099-12-31"; p = B.prep({**o, "df": o["df"].astype(float)}); w = np.flatnonzero(p["liq"])
    if not len(w): return None
    d, n = p["d"], len(p["day"]); ml = np.ones(n)
    for s, f in o["splits"]: ml[p["day"] < s] *= f
    k = slice(max(int(w[0]) - 10, 30), n); f = lambda a: np.asarray(a, np.float32)[k]; V = d["Volume"].to_numpy(float)
    return {"t": o["t"], "m": p["m"], "kind": o["grp"], "watch": o["watch"], "day": np.array([int(x.replace("-", "")) for x in p["day"][k]], np.int32), "O": f(d["Open"]), "H": f(d["High"]), "L": f(d["Low"]), "C": f(p["c"]), "V": V[k], "tv": (V > 0)[k], "liq": p["liq"][k], "bad": p["bad"][k], "cap": f(p["cap"]), "mult": f(ml), "div": o.get("div")}


# ══ 비용 · 호가 · 가격선 ══
def cost0(z):
    kr, k, p, d = z["m"] == "KR", z["kind"], np.maximum(z["O"].astype(float) * z["mult"], 1e-9), z["day"]; n = len(p); a, b = SIZE[z["m"]]; cap = z["cap"]; big, mid = cap >= a, cap >= b
    if kr:
        tk = (np.full(n, 5.) if k != "주식" else RB.ticks(p, np.full(n, z["t"].endswith(".KQ")), d)) / np.where(z["O"] > 0, p, 1000); sl = np.maximum(tk, .0005) + (0 if k != "주식" else np.where(mid, 0, .001)); com = .000186
        tax = np.zeros(n) if k != "주식" else np.select([d >= 20260101, d >= 20250101, d >= 20240101, d >= 20230101, d >= 20210101, d >= 20190603], [.002, .0015, .0018, .002, .0023, .0025], .003)
    else:
        sl = np.full(n, .0004) if k == "레버리지" else np.full(n, .0002) if k != "주식" else np.select([big, mid, cap > 0], [.0003, .0005, .0015], .0010); com = .001; tax = np.full(n, .0000206)
    return com + sl, com + sl + tax


def limit0(z): return np.where(z["day"] >= 20150615, .295, .145) * (2 if z["kind"] == "레버리지" else 1) if z["m"] == "KR" else np.full(len(z["day"]), 99.)


def tick(z):
    """그날 실제 가격 기준 호가 단위를 표의 가격(분할 조정)으로 바꾼 값."""
    p = z["C"].astype(float) * z["mult"]
    if z["m"] == "KR": t = np.full(len(p), 5.) if z["kind"] != "주식" else RB.ticks(p, np.full(len(p), z["t"].endswith(".KQ")), z["day"])
    else: t = np.full(len(p), .01)
    return t / z["mult"]


def zone(h, l, v, c, n=40, k=1.3):
    """매물대(추정) — 하루 거래량을 저가~고가에 고르게 나눠 쌓은 값. 평균의 k배 이상이 이어진 구간 가운데 아래 끝이 종가보다 낮은 가장 가까운 것의 아래 끝. 없으면 빈칸."""
    a, b = l.min(), h.max()
    if not (b > a > 0) or not v.sum() > 0: return np.nan
    e = np.linspace(a, b, n + 1); lo, hi = e[:-1], e[1:]; w = np.maximum(h - l, (b - a) / n * 1e-3)[:, None]
    f = (np.clip(np.minimum(hi, (l[:, None] + w)) - np.maximum(lo, l[:, None]), 0, None) / w * v[:, None]).sum(0); m = f >= k * f.mean(); s = np.flatnonzero(m & ~np.r_[False, m[:-1]]); g = lo[s]; g = g[g < c * (1 - 1e-9)]
    return float(g.max()) if len(g) else np.nan

def swings(z, i, V):
    """(14일 변동폭, 매물대 아래 끝) — 결정일 종가까지의 값만."""
    H, L, C = (z[k].astype(float) for k in "HLC"); pc = np.r_[np.nan, C[:-1]]; atr = pd.Series(np.fmax(H - L, np.fmax(np.abs(H - pc), np.abs(L - pc)))).rolling(14).mean().to_numpy()[i]; zn = np.full(len(i), np.nan)
    for a, q in enumerate(i):
        if V is not None and q >= 119: zn[a] = zone(H[q - 119:q + 1], L[q - 119:q + 1], V[q - 119:q + 1], C[q])
    return atr, zn


def levels(z, i, V, w=(20, 60, 120)):
    """결정일 종가까지의 값만으로 정한 가격선."""
    H, Lo, C = (z[k].astype(float) for k in "HLC"); R = lambda a, k, f: getattr(pd.Series(a).rolling(k), f)().to_numpy()[i]
    atr, zn = swings(z, i, V); a, b = R(Lo, w[1], "min"), R(Lo, w[2], "min"); b = np.where(np.isfinite(zn), np.minimum(b, zn), b); b = np.where(a - b < .5 * atr, a - 1.5 * atr, b); p, q = R(H, w[1], "max"), R(H, w[2], "max"); q = np.where(q - p < .5 * atr, p + 1.5 * atr, q)
    return {"low1": a, "low2": b, "hi20": R(H, w[0], "max"), "hi60": p, "hi120": q, "atr": atr}


# ══ 회복 · 대응 방법 ══ (행 = 표본, 열 = 결정 다음 날부터의 거래일)
def firstday(hi, tv, thr):
    """고가가 thr 이상인 첫날(1부터). 없으면 0. 거래가 없던 날은 세지 않는다."""
    m = (hi >= thr[:, None]) & tv; return np.where(m.any(1), m.argmax(1) + 1, 0)


def account(W, C0, way, lv, ixp=None):
    """날마다 (주식 수, 현금, 그날까지 낸 비용)을 돌려준다. 주식 1주에서 시작하고 현금은 CASH × C0."""
    o, h, l, c, tv, tk, cb, cs, dv, od = (W[k] for k in ("o", "h", "l", "c", "tv", "tk", "cb", "cs", "dv", "od")); n, M = o.shape
    sh, cash, fee, add, own = np.ones(n), CASH * C0, np.zeros(n), np.zeros(n), np.ones(n); Q, K, F = np.zeros((n, M)), np.zeros((n, M)), np.zeros((n, M))
    low1, low2, hi20, hi60, hi120, atr, brk = (lv[k] for k in ("low1", "low2", "hi20", "hi60", "hi120", "atr", "brk"))
    buys, sells = [], []                                    # [지정가, 쓸 돈, 끝났나] · [지정가, 팔 주식, 끝났나]
    if way in ("지지선 추가매수", "추가매수 + 반등 매도"): buys = [[low1, CASH / 2 * C0, np.zeros(n, bool)], [low2, CASH / 2 * C0, np.zeros(n, bool)]]
    if way == "저항선 분할매도": sells = [[hi60, 1 / 3, np.zeros(n, bool)], [hi120, 1 / 3, np.zeros(n, bool)]]
    if way in ("반등 부분손절", "반등 매도 뒤 재매수"): sells = [[hi20, .5, np.zeros(n, bool)]]
    go = np.full(n, {"절반 축소": .5, "전량 정리": 1., "정리 뒤 지수": 1.}.get(way, 0.)); sold, money, bought = np.full(n, -1), np.zeros(n), np.full(n, -1); ixs = np.zeros(n); done = np.zeros(n, bool)
    for d in range(M):
        cash += sh * dv[:, d]                               # 배당락 전날까지 들고 있던 몫
        m = (go > 0) & tv[:, d] & ~od[:, d]                 # 시가에 파는 주문(하한가로 시작하면 다음 날)
        if m.any():
            q = np.where(m, np.minimum(go, sh), 0); g = q * o[:, d]; cash += g * (1 - cs[:, d]); fee += g * cs[:, d]; sh -= q; go = np.where(m, 0, go)
            if way == "정리 뒤 지수": b = g * (1 - cs[:, d]); ixs += np.where(m, b / (ixp["o"][:, d] * (1 + IXC)), 0); cash -= np.where(m, b, 0); fee += np.where(m, b * IXC / (1 + IXC), 0)
        for lim, q0, fin in sells:
            m = ~fin & tv[:, d] & (h[:, d] >= lim + tk * .999)
            if m.any(): px = np.maximum(lim, o[:, d]); g = np.where(m, q0 * px, 0); cash += g * (1 - cs[:, d]); fee += g * cs[:, d]; sh -= np.where(m, q0, 0); fin |= m; sold = np.where(m, d, sold); money = np.where(m, money + g * (1 - cs[:, d]), money)
        for lim, amt, fin in buys:
            m = ~fin & tv[:, d] & (l[:, d] <= lim - tk * .999) & (lim > 0)
            if m.any(): px = np.minimum(lim, o[:, d]); q = np.where(m, amt / (px * (1 + cb[:, d])), 0); cash -= np.where(m, amt, 0); fee += q * px * cb[:, d]; sh += q; add += q; fin |= m; bought = np.where(m, d, bought)
        if way == "반등 매도 뒤 재매수":
            m = (sold >= 0) & (sold < d) & ~done & tv[:, d] & (l[:, d] <= low1 - tk * .999)
            if m.any(): px = np.minimum(low1, o[:, d]); q = np.where(m, money / (px * (1 + cb[:, d])), 0); cash -= np.where(m, money, 0); fee += q * px * cb[:, d]; sh += q; done |= m
        if way == "추가매수 + 반등 매도":
            m = (add > 0) & (bought < d) & tv[:, d] & (h[:, d] >= hi20 + tk * .999)
            if m.any(): px = np.maximum(hi20, o[:, d]); g = np.where(m, add * px, 0); cash += g * (1 - cs[:, d]); fee += g * cs[:, d]; sh -= np.where(m, add, 0); add = np.where(m, 0, add)
        if way == "추세 붕괴 매도": go = np.where(tv[:, d] & (c[:, d] < brk[:, d]) & (sh > 0), sh, go)
        Q[:, d], F[:, d] = sh, fee; K[:, d] = cash + (ixs * ixp["c"][:, d] * (1 - IXC) if way == "정리 뒤 지수" else 0)
    return Q, K, F


# ══ 종목 하나 → 표본 ══
G = {}


def one(a):
    z = G["S"][a]; day = z["day"]; n = len(day); ix = G["ix"][z["m"]]; xd = ix["day"]
    if n < 275: return None
    me = G["me"][z["m"]]; i = np.searchsorted(day, me); i = i[i < n]; i = np.unique(i[np.isin(day[i], me)]); bad = np.cumsum(z["bad"]); C = z["C"].astype(float)
    i = i[(i >= 251) & (day[i] >= 20080101)]; i = i[z["liq"][i] & z["tv"][i] & (bad[i] - bad[np.maximum(i - 20, 0)] == 0) & (i + 1 < n)]
    if not len(i): return None
    O, H, Lo = (z[k].astype(float) for k in "OHL"); tk = tick(z); pc = np.r_[np.nan, C[:-1]]; lm = np.broadcast_to(limit0(z), n); cb, cs = (np.broadcast_to(v, n).astype(float) for v in cost0(z)); C0 = C[i]; m = len(i); dead = xd[max(0, len(xd) - 11)] > day[-1]; kr = int(z["m"] == "KR"); a, b = SIZE[z["m"]]
    with np.errstate(all="ignore"): vol = pd.Series(np.log(C / pc)).rolling(252, min_periods=200).std().to_numpy()[i]; size = np.where(z["cap"][i] >= b, 2, 0) if z["kind"] == "주식" else np.zeros(m)
    D = {"day": day[i], "cls": np.full(m, 3 if z["kind"] == "레버리지" else 2 if z["kind"] != "주식" else kr), "mk": np.full(m, kr), "vol": vol, "size": size}
    # 회복 — 기간을 다 채웠나 · 그사이 오류 구간이 있나
    D["full"] = np.stack([(i + q < n) | dead for q in HZ], 1); D["clean"] = np.stack([bad[np.minimum(i + q, n - 1)] == bad[i] for q in HZ], 1)
    lb = np.searchsorted(np.flatnonzero(z["bad"]), i, side="right"); bi = np.r_[-1, np.flatnonzero(z["bad"])][lb]; top = np.array([H[max(q - 755, b_ + 1):q + 1].max() for q, b_ in zip(i, bi)]); T = C0[:, None] * (1 + np.array(U)); D["real"] = T <= top[:, None]      # 최근 3년 안에 실제로 있던 가격만
    M = HZ[-1]; j = i[:, None] + 1 + np.arange(M); inb = j < n; j = np.minimum(j, n - 1); hi, lo, tv = np.where(inb, H[j], -np.inf), np.where(inb, Lo[j], np.inf), z["tv"][j] & inb; D["rec"] = np.stack([firstday(hi, tv, T[:, a] + tk[i] * .999) for a in range(len(U))], 1).astype(np.int16)
    mn = np.minimum.accumulate(np.where(tv, lo, np.inf)[:, :252], 1) / C0[:, None] - 1; r = np.arange(m); D["mae"] = np.stack([mn[r, np.where((q > 0) & (q <= 252), q, 252) - 1] for q in D["rec"].T], 1).astype(np.float32)
    l60, h60 = (getattr(pd.Series(a).rolling(60), g)().to_numpy()[i] for a, g in ((Lo, "min"), (H, "max"))); D["sup"] = firstday(-lo, tv, -l60 + tk[i] * .999).astype(np.int16); D["res"] = firstday(hi, tv, h60 + tk[i] * .999).astype(np.int16)
    # 대응 방법 — 252거래일 한 번 돌리고 기간마다 읽는다
    M = HS[-1]; j = j[:, :M]; inb = inb[:, :M]; dv = np.zeros(n); dd = z["div"] or (np.zeros(0, int), np.zeros(0)); q = np.searchsorted(day, dd[0]); k = (q > 0) & (q < n); k[k] &= day[q[k]] == dd[0][k]; np.add.at(dv, q[k], dd[1][k] * C[q[k] - 1] * (1 - TAX[z["m"]]))
    with np.errstate(all="ignore"): od = np.nan_to_num((O <= pc * (1 - lm)).astype(float)).astype(bool)
    W = {"o": O[j], "h": H[j], "l": Lo[j], "c": C[j], "tv": tv[:, :M], "tk": tk[i], "cb": cb[j], "cs": cs[j], "dv": np.where(inb, dv[j], 0), "od": od[j]}
    b = np.minimum(np.searchsorted(xd, day[j], side="right") - 1, len(xd) - 1); IX = {"o": np.where(xd[b] == day[j], ix["O"][b], ix["C"][b]), "c": ix["C"][b]}; hq = np.array(HS) - 1
    lv = levels(z, i, z["V"]); bk = pd.Series(C).rolling(60).min().shift(1).to_numpy(); lv["brk"] = np.where(inb, bk[j], -1); D["sok"] = np.stack([(i + q < n) & (bad[np.minimum(i + q, n - 1)] == bad[i]) for q in HS], 1) & (np.isfinite(lv["atr"]) & np.isfinite(lv["low2"]) & np.isfinite(lv["hi120"]))[:, None]
    for w in WAYS:
        Q, K, _ = account(W, C0, w, lv, IX); eq = (Q * W["c"] * (1 - W["cs"]) + K) / C0[:, None]; e = np.maximum.accumulate(eq, 1)[:, hq]
        D[f"r|{w}"] = (eq[:, hq] / (1 + CASH) - 1).astype(np.float32); D[f"b|{w}"] = np.stack([e >= 1 + u + CASH - 1e-9 for u in US], 2)
    return z["t"], D


def build(S, ix, jobs=4):
    me = {m: v["day"][np.r_[np.diff(v["day"] // 100) != 0, False]].astype(int) for m, v in ix.items()}; G.update(S=S, ix=ix, me=me); R, t0 = [], time.time()
    with mp.get_context("fork").Pool(jobs) as p: R = [a for a in p.imap_unordered(one, range(len(S)), chunksize=8) if a is not None]
    R.sort(key=lambda v: v[0]); E = {k: np.concatenate([d[k] for _, d in R]) for k in R[0][1]}; E["tid"] = np.concatenate([np.full(len(d["day"]), a, np.int32) for a, (_, d) in enumerate(R)]); E["names"] = [t for t, _ in R]; E["ix"], E["now"] = {}, {}
    for m, v in ix.items(): c = pd.Series(v["C"].astype(float)); k = np.searchsorted(v["day"], me[m]); E["ix"][m] = {"day": me[m], "up": (c > c.rolling(200).mean()).to_numpy()[k], "ok": k >= 272}
    for z in S:                                             # 지금 관심종목의 변동성(가장 마지막 날)
        if z["watch"] and len(z["day"]) >= 200: c = z["C"].astype(float); E["now"][z["t"]] = (int(z["day"][-1]), float(pd.Series(np.log(c[1:] / c[:-1])).rolling(252, min_periods=120).std().iloc[-1]), z["kind"], z["m"])
    print("표본", len(E["day"]), "· 종목", len(R), f"· {time.time() - t0:.0f}초", flush=True); return E


# ══ 표본 → 표 ══
def group(cls, mk): return np.where(cls < 2, cls, 2 + (cls - 2) * 2 + mk)                        # 종류 넷 × 시장 → 묶음 여섯(섞지 않는다)
def cvar(x): k = max(1, int(np.ceil(len(x) * .05))); return float(np.sort(x)[:k].mean())
def rd(v, k=4): return None if v is None or not np.isfinite(v) else round(float(v), k)


def table(E, made):
    ym = E["day"] // 100; mi = (ym // 100 - 2008) * 12 + ym % 100 - 1; N = int(mi.max()) + 1; last = int(ym.max()); g6 = group(E["cls"], E["mk"]); g = pd.DataFrame({"k": ym * 10 + g6, "v": E["vol"]}).groupby("k").v; rk, cnt = g.rank(pct=True).to_numpy(), g.transform("count").to_numpy()
    ter = np.where(np.isfinite(E["vol"]) & (cnt >= 9), np.clip(np.ceil(rk * 3 - 1e-9) - 1, 0, 2), -1).astype(int); lose = np.where(E["cls"] >= 2, 0., np.where(E["size"] >= 2, BIG, SMALL)); up = np.full(len(ym), np.nan); cut = []
    for m, k in (("US", 0), ("KR", 1)): x = E["ix"][m]; q = {int(a) // 100: float(b) for a, b, c in zip(x["day"], x["up"], x["ok"]) if c}; s = E["mk"] == k; up[s] = [q.get(int(a), np.nan) for a in ym[s]]
    for c in range(6): v = E["vol"][(ym == last) & (g6 == c)]; v = v[np.isfinite(v)]; cut.append([rd(np.quantile(v, q)) for q in (1 / 3, 2 / 3)] if len(v) >= 9 else None)
    uni = lambda a, i: len(np.unique(a[i])); big = lambda i: len(i) >= NMIN and uni(ym, i) >= MMIN and uni(E["tid"], i) >= TMIN; T, W = {}, {}
    for c in range(6):
        for v in range(4 if c >= 2 else 3):                     # 상품 묶음은 종목 수가 적어 '전체'(3)도 함께 센다 — 같은 묶음 안에서만
            b = (g6 == c) & ((ter == v) | (v == 3))
            for a, u in enumerate(U):
                i = np.flatnonzero(b & E["real"][:, a]); rec = E["rec"][i, a]; rows, mx = [], 0
                for q, h in enumerate(HZ):
                    k = E["full"][i, q] & E["clean"][i, q]; j = i[k]; x = (rec[k] > 0) & (rec[k] <= h); d = {"h": h, "n": len(j), "m": uni(ym, j), "t": uni(E["tid"], j)}; rows.append(d)
                    if not big(j): continue
                    raw, mx = rd(x.mean()), max(mx, rd((x * (1 - lose[j]) ** (h / 252)).mean())); d.update(lo=mx, hi=max(mx, raw), day=[rd(rec[k][x].mean(), 1), rd(np.median(rec[k][x]), 1)] if x.sum() >= 30 else None)      # 낮춘 값은 더 긴 기간이 더 짧은 기간보다 작을 수 없다
                    if h in (63, 252): s, r = E["sup"][j], E["res"][j]; d.update(sup=rd(((s > 0) & (s <= h)).mean()), res=rd(((r > 0) & (r <= h)).mean()))
                    if h == 252: y = E["mae"][j, a]; d["mae"] = [rd(np.median(y)), rd(np.quantile(y, .25))]
                if any("lo" in d for d in rows): T[f"{c}|{v}|{round(u * 100)}"] = rows
            for h, H in enumerate(HS):
                i = np.flatnonzero(b & E["sok"][:, h]); w_ = {}
                if not big(i): continue
                cm = np.bincount(mi[i], minlength=N); mm = lambda x, s: float(np.mean((np.bincount(mi[i][s], x[s], N) / np.maximum(np.bincount(mi[i][s], minlength=N), 1))[np.bincount(mi[i][s], minlength=N) > 0])); al = np.ones(len(i), bool)
                for w in WAYS:
                    r = E["r|" + w][i, h].astype(float); d = {"n": len(i), "mean": rd(mm(r, al)), "med": rd(np.median(r)), "bad": rd(cvar(r)), "rec": []}
                    for a, u in enumerate(US): k = i[E["real"][i, U.index(u)]]; d["rec"].append(rd((E["b|" + w][k, h, a] * (1 - lose[k]) ** (H / 252)).mean(), 3) if len(k) >= NMIN else None)
                    d["reg"] = [rd(mm(r, s)) if s.sum() >= 100 else None for s in (up[i] == 1, up[i] == 0)]; w_[w] = d
                W[f"{c}|{v}|{H}"] = w_
    now = {}
    for t, (d, v, kd, m) in sorted(E["now"].items()): c = int(group(np.array(3 if kd == "레버리지" else 2 if kd != "주식" else int(m == "KR")), int(m == "KR"))); now[t] = [c, int(np.searchsorted(cut[c], v)) if cut[c] and np.isfinite(v) else None, rd(v, 5), d]
    cn = [[int((g6 == c).sum()), uni(E["tid"], g6 == c)] for c in range(6)]
    return {"v": 2, "made": made, "asof": last, "day": max([d for d, *_ in E["now"].values()] or [0]), "n": len(ym), "tickers": len(E["names"]), "cls": list(CLS), "vol": list(VOL), "cnt": cn, "cut": cut, "U": U, "HZ": HZ, "T": T, "W": W, "now": now}


# ══ 이전 표와 대조 — 이상하면 새 표를 버린다 ══
def guard(new, old, watch=None):
    """문제 목록(비면 통과). 같은 규칙으로 한 주치만 늘어난 표라면 조금씩만 달라야 한다."""
    P = []; say = lambda c, s: None if c else P.append(s); num = lambda d, k: [x for x in (d.get(k) if isinstance(d.get(k), list) else [d.get(k)]) if x is not None]
    say(new["cls"] == list(CLS) and list(new["U"]) == list(U) and list(new["HZ"]) == list(HZ), "틀이 다름"); say(200801 <= new["asof"] <= int(datetime.now(KST).strftime("%Y%m")), f"기준 달 {new['asof']}"); say(all(any(k.startswith(f"{c}|") for k in new["T"]) and any(k.startswith(f"{c}|") for k in new["W"]) for c in (0, 1)), "주식 묶음이 비었음")
    for k, rows in new["T"].items():
        x = [d for d in rows if d.get("lo") is not None]; say(all(0 <= d["lo"] <= d["hi"] <= 1 and d["n"] >= NMIN and d["m"] >= MMIN and d["t"] >= TMIN for d in x), f"회복표 범위 {k}"); say(all(a["lo"] <= b["lo"] + 1e-9 for a, b in zip(x, x[1:])), f"회복표 차례 {k}")
    for k, w in new["W"].items(): say(set(w) == set(WAYS) and all(d["n"] >= NMIN and -1 <= d["bad"] <= d["mean"] <= 3 for d in w.values()), f"방법표 범위 {k}")
    if watch: say(len(set(new["now"]) & set(watch)) >= .8 * len(watch), f"관심종목 {len(set(new['now']) & set(watch))}/{len(watch)}")
    if not old: return P
    say(new["asof"] >= old["asof"], "기준 달이 뒤로 감"); say(new["made"] >= old.get("made", ""), "만든 날이 뒤로 감"); say(.85 * old["n"] <= new["n"] <= 1.2 * old["n"] and .85 * old["tickers"] <= new["tickers"] <= 1.2 * old["tickers"], f"표본 {old['n']}건·{old['tickers']}종목 → {new['n']}건·{new['tickers']}종목")
    for c in range(6):
        for k in "TW": a, b = (sum(x.startswith(f"{c}|") for x in z[k]) for z in (old, new)); say(b >= .8 * a, f"{CLS[c]} 칸 {k} {a} → {b}")
    a = [abs(x["hi"] - y["hi"]) for k in set(new["T"]) & set(old["T"]) for x, y in zip(new["T"][k], old["T"][k]) if x.get("hi") is not None and y.get("hi") is not None]; b = [abs(new["W"][k][w][f] - old["W"][k][w][f]) for k in set(new["W"]) & set(old["W"]) for w in WAYS for f in ("mean", "med")]
    for n_, d in (("회복 비율", a), ("방법 수익", b)):
        if d: say(np.median(d) <= .015 and max(d) <= .08, f"{n_} 차이 가운데 {np.median(d) * 100:.1f}%p · 가장 큰 {max(d) * 100:.1f}%p")
    for t in set(new["now"]) & set(old["now"]): say(new["now"][t][0] == old["now"][t][0], f"{t} 종류가 바뀜")
    return P


def save(J, path):
    s = json.dumps(J, ensure_ascii=False, separators=(",", ":"), default=lambda o: o.item() if hasattr(o, "item") else str(o)); tmp = path + ".tmp"; open(tmp, "w", encoding="utf-8").write(s); os.replace(tmp, path); return len(s.encode())


def main():
    ap = argparse.ArgumentParser(); ap.add_argument("--gate", action="store_true"); ap.add_argument("--force", action="store_true"); ap.add_argument("--out"); ap.add_argument("--old", default=os.path.join(ROOT, "backtest/hold-table.json")); ap.add_argument("--hr"); ap.add_argument("--few", type=int, default=0); ap.add_argument("--jobs", type=int, default=4); a = ap.parse_args()
    old = json.load(open(a.old, encoding="utf-8")) if os.path.exists(a.old) else None; now = datetime.now(KST)
    if a.gate:
        go, why = may_run(now, (old or {}).get("made"), a.force, bool((old or {}).get("cnt"))); print("실행" if go else "건너뜀", "·", why)
        if os.environ.get("GITHUB_OUTPUT"): open(os.environ["GITHUB_OUTPUT"], "a").write(f"go={int(go)}\n")
        return 0
    if a.hr: E, watch = pickle.load(open(a.hr, "rb")), None
    else:
        raw, ix = collect(a.few); B = mod("sfb", "sf-build.py"); watch = {t for g in B.M.WATCHLIST.values() for t in g}; S = []
        for t in sorted(raw):
            try: z = arrays(raw[t], B)
            except Exception as e: print("건너뜀", t, type(e).__name__, str(e)[:80]); continue
            if z: S.append(z)
        raw.clear(); E = build(S, ix, a.jobs)
    J = table(E, now.strftime("%Y-%m-%d")); print("묶음(건·종목)", dict(zip(CLS, J["cnt"])), "· 회복 칸", len(J["T"]), "· 방법 칸", len(J["W"]), "· 관심종목", len(J["now"]), "· 기준", J["asof"], J["day"]); P = guard(J, old, watch)
    if P and not a.few: print(f"::error::새 표가 이상해 버리고 이전 표를 그대로 둔다({len(P)}가지): " + " / ".join(P[:12])); return 3
    print(f"{a.out} {save(J, a.out) // 1024}KB"); return 0


if __name__ == "__main__": sys.exit(main())
