#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""위성 NO₂ × 실물경제 교차 백테스트 — 연구 전용(원장·사이트 파일은 읽기만 하고, 파일을 쓰지 않는다).

사전 등록: docs/2026-12-25-sat-cross-prereg.md
  python tools/sat-cross-lab.py --selftest     # 판정 재현 · 미래 자료 차단 · 통계 함수 · 가짜 가격으로 끝까지 돌려 보기
  python tools/sat-cross-lab.py --coverage     # 위성 판정 가능 기간만(가격 없이)
  python tools/sat-cross-lab.py --job main     # CI: 모델 A·B·C + 업황 예측력(야후·PortWatch 필요)
  python tools/sat-cross-lab.py --job ef       # CI: 기존 복합 모형(E) 픽 + 위성 필터(F)
  python tools/sat-cross-lab.py --all          # 위 둘을 차례로
위성 판정은 tools/sat-zones-build.py의 compute()를 그대로 부른다(1차). 다른 창·문턱(연구 후보)은 variant()가 같은 식을
일반화한 것이고, 자체 시험에서 (90일 · 3개 해 · 2σ)일 때 compute()와 값이 같은지 확인한다.
"""
import argparse
import base64
import importlib.util
import json
import math
import os
import statistics
import subprocess
import sys
import time
import zlib
from bisect import bisect_left, bisect_right
from datetime import date, timedelta

HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.dirname(HERE)


def load(name, fn):
    sp = importlib.util.spec_from_file_location(name, os.path.join(HERE, fn))
    m = importlib.util.module_from_spec(sp)
    sp.loader.exec_module(m)
    return m


B = load("sat_zones_build", "sat-zones-build.py")
LAG = B.LAG_DAYS
IND = {k: zs for k, nm, zs, fit in B.THEMES if k in ("steel", "chem", "port", "oil")}
INAME = {"steel": "철강", "chem": "석유화학", "port": "해운·항만", "oil": "원유 생산"}
CN6 = ["bs", "cfd", "fn", "qa", "nb", "ys"]                       # F2b: 중국 지역(철강 4 · 닝보 · 양산)
VARS = {"S1": (90, 15, 1, "2s"), "S2": (30, 8, 1, "2s"), "S3": (7, 3, 1, "2s"),
        "S4": (90, 15, 1, 10.0), "S5": (90, 15, 1, 15.0), "S6": (90, 15, 1, 20.0),
        "N30": (30, 8, 1, 15.0), "N7": (7, 3, 1, 15.0)}          # N30·N7은 수치(부호형)에만 쓴다
GSRC = {"G90": "S5", "G30": "N30", "G7": "N7"}                    # 부호형: 문턱 없이 산업 수치의 부호
STATE_VARS = ["S0", "S1", "S2", "S3", "S4", "S5", "S6"]
ALL_VARS = STATE_VARS + list(GSRC)
HZ = [5, 10, 20, 60]
COST = {"us": 0.0015, "kr": 0.0035}
TARGET = {"steel": ("010130.KS", "^KS11", "kr"), "chem": ("096770.KS", "^KS11", "kr"),
          "port": ("011200.KS", "^KS11", "kr"), "oil": ("XLE", "SPY", "us")}
REF = {"steel": [("SLX", "SPY", "us"), ("005490.KS", "^KS11", "kr")],
       "chem": [("011170.KS", "^KS11", "kr"), ("051910.KS", "^KS11", "kr")],
       "port": [("SHIP4", "SPY", "us")], "oil": [("XOP", "SPY", "us"), ("USO", "SPY", "us")]}
SHIP4 = ["ZIM", "MATX", "DAC", "GSL"]
TICKS = sorted({"HRC=F", "TIO=F", "HG=F", "BZ=F", "CL=F", "BDRY", "^KS11", "SPY", *SHIP4}
               | {t for t, _, _ in TARGET.values()} | {t for v in REF.values() for t, _, _ in v if t != "SHIP4"})
EA3 = ["Malacca Strait", "Taiwan Strait", "Korea Strait"]
RED2 = ["Suez Canal", "Bab el-Mandeb Strait"]
PW_LAG, EIA_LAG = 10, 7
TYPES = [  # 키, 산업, 이름, 위성 지역, 위성 다리(up/dn/notup), 기대 방향
    ("steel_rec", "steel", "수요 회복형(축소형)", IND["steel"], "up", 1),
    ("steel_glut", "steel", "공급 과잉형(축소형)", IND["steel"], "up", -1),
    ("chem_dis", "chem", "경쟁국 공급 차질형(축소형)", ["nb"], "dn", 1),
    ("chem_glut", "chem", "공급 과잉형(축소형)", ["nb"], "up", -1),
    ("port_dem", "port", "수요 확대형", IND["port"], "up", 1),
    ("port_dis", "port", "항로 차질형", IND["port"], "notup", 1),
    ("oil_exp", "oil", "생산 확대형", ["pm"], "up", -1),
    ("oil_dis", "oil", "공급 차질형", ["pm"], "dn", 1)]
PANEL_START = date(2019, 6, 7)
SAT_START = date(2022, 12, 2)                                     # 지난 해 1개가 생기는 첫 금요일
TRAIN_END = "2024-12-31"


def log(*a):
    print(*a, flush=True)


def dump(key, obj):
    raw = base64.b64encode(zlib.compress(json.dumps(obj, ensure_ascii=False, separators=(",", ":")).encode(), 9)).decode()
    for i in range(0, len(raw), 3000):
        print(f"B64 {key} {i // 3000} {raw[i:i + 3000]}", flush=True)


def rn(x, nd=1):
    return None if x is None or (isinstance(x, float) and not math.isfinite(x)) else round(float(x), nd)


# ───────────────────────── 통계 ─────────────────────────
def wilson(k, n, z=1.96):
    if not n:
        return [None, None]
    p = k / n
    d = 1 + z * z / n
    c = (p + z * z / (2 * n)) / d
    hw = z * math.sqrt(p * (1 - p) / n + z * z / (4 * n * n)) / d
    return [round(max(0.0, c - hw) * 100, 1), round(min(1.0, c + hw) * 100, 1)]


def two_prop(k1, n1, k2, n2):
    """두 비율 차이(정규 근사). 어느 한쪽이 5건 미만이면 검정하지 않는다."""
    if min(n1, n2) < 5:
        return None
    p1, p2 = k1 / n1, k2 / n2
    d = p1 - p2
    se = math.sqrt(p1 * (1 - p1) / n1 + p2 * (1 - p2) / n2)
    pp = (k1 + k2) / (n1 + n2)
    se0 = math.sqrt(pp * (1 - pp) * (1 / n1 + 1 / n2))
    p = math.erfc(abs(d / se0) / math.sqrt(2)) if se0 > 0 else 1.0
    return dict(diff=round(d * 100, 1), lo=round((d - 1.96 * se) * 100, 1), hi=round((d + 1.96 * se) * 100, 1), p=round(p, 4))


def bh(ps):
    m = len(ps)
    q, prev = [None] * m, 1.0
    order = sorted(range(m), key=lambda i: ps[i])
    for rank in range(m, 0, -1):
        i = order[rank - 1]
        prev = min(prev, ps[i] * m / rank)
        q[i] = round(prev, 4)
    return q


def spearman(x, y):
    n = len(x)
    if n < 8:
        return None, None
    try:
        from scipy import stats
        r, p = stats.spearmanr(x, y)
        return (None, None) if not math.isfinite(r) else (round(float(r), 3), round(float(p), 4))
    except ImportError:
        def rk(v):
            o = sorted(range(n), key=lambda i: v[i])
            r = [0.0] * n
            i = 0
            while i < n:
                j = i
                while j + 1 < n and v[o[j + 1]] == v[o[i]]:
                    j += 1
                for k in range(i, j + 1):
                    r[o[k]] = (i + j) / 2 + 1
                i = j + 1
            return r
        a, b = rk(x), rk(y)
        ma, mb = sum(a) / n, sum(b) / n
        sa = math.sqrt(sum((u - ma) ** 2 for u in a))
        sb = math.sqrt(sum((u - mb) ** 2 for u in b))
        if sa == 0 or sb == 0:
            return None, None
        r = sum((u - ma) * (v - mb) for u, v in zip(a, b)) / (sa * sb)
        t = r * math.sqrt((n - 2) / max(1e-12, 1 - r * r))
        return round(r, 3), round(math.erfc(abs(t) / math.sqrt(2)), 4)


def grade(n):
    return "사용 가능" if n >= 50 else "방향만" if n >= 30 else "참고" if n >= 15 else "신뢰 불가"


# ───────────────────────── 위성 판정(주 단위 · walk-forward) ─────────────────────────
def zones_def():
    SZ = B._sz()
    zones = [dict(zip(("key", "name", "region", "lat", "lon", "grade", "industry", "theme"), z)) for z in SZ.ZONES]
    return zones, {k: v[0] for k, v in SZ.REGIONS.items()}


def pairs(D, zones):
    """compute() 안의 pair()와 같은 유효일 조건. 날짜순 목록으로 둔다."""
    days, P = sorted(D), {}
    for z in zones:
        ts, zv, rv = [], [], []
        for t in days:
            a, r = (D[t].get("z") or {}).get(z["key"]), (D[t].get("r") or {}).get(z["region"])
            if a and r and a[0] >= B.MIN_PX and a[0] >= B.MIN_SHARE * a[2] and r[0] >= B.REG_PX:
                ts.append(t); zv.append(a[1]); rv.append(r[1])
        P[z["key"]] = (ts, zv, rv)
    return P


def _win(p, e, n):
    ts, zv, rv = p
    a = (date.fromisoformat(e) - timedelta(days=n - 1)).isoformat()
    i, j = bisect_left(ts, a), bisect_right(ts, e)
    if j <= i:
        return None, 0
    return sum(zv[i:j]) / sum(rv[i:j]), j - i


def _back(e, y):
    d = date.fromisoformat(e)
    try:
        return d.replace(year=d.year - y).isoformat()
    except ValueError:
        return d.replace(year=d.year - y, day=28).isoformat()


def variant(P, zones, e, win=90, need=15, kmin=3, thr="2s"):
    """compute()의 판정식을 창 길이 · 필요한 지난 해 수 · 문턱만 바꿀 수 있게 한 것. e 이후 자료는 읽지 않는다."""
    rows, devs = [], []
    for z in zones:
        p = P[z["key"]]
        R, n = _win(p, e, win)
        pri = []
        for y in (1, 2, 3, 4):
            r_, n_ = _win(p, _back(e, y), win)
            if r_ is not None and n_ >= need:
                pri.append(r_)
        if len(pri) >= 2:
            m = sum(pri) / len(pri)
            devs += [(math.log(x / m), len(pri)) for x in pri]
        rows.append((z["key"], R, n, pri))
    ss = sum(d * d for d, _ in devs)
    dof = sum((k - 1) / k for _, k in devs)
    sig = math.sqrt(ss / dof) if dof > 0 else None
    Z = {}
    for key, R, n, pri in rows:
        k = len(pri)
        st, pct, T = "na", None, None
        if R is not None and n >= need and k >= kmin and (sig or thr != "2s"):
            norm = sum(pri) / k
            pct = (R / norm - 1) * 100
            T = (math.exp(2 * sig * math.sqrt(1 + 1 / k)) - 1) * 100 if thr == "2s" else float(thr)
            st = "up" if pct > T else "dn" if pct < -T / (1 + T / 100) else "in"
        Z[key] = (st, pct, T)
    return Z, sig


def fridays(a, b):
    d = a + timedelta(days=(4 - a.weekday()) % 7)
    while d <= b:
        yield d
        d += timedelta(days=7)


def sat_weekly(D, zones, regname, start=SAT_START, end=None):
    """금요일마다 그날까지의 기록만으로 판정한다. 반환: {e: {변형: {지역: (상태, 수치, 문턱)}}}"""
    days = sorted(D)
    last = date.fromisoformat(days[-1]) if end is None else end
    P = pairs(D, zones)
    out = {}
    for e in fridays(start, last):
        es = e.isoformat()
        doc = B.compute({t: v for t, v in D.items() if t <= es}, zones, regname)
        rec = {"S0": {k: (v["st"], v["pct"], v["T"]) for k, v in doc["zones"].items()}}
        for nm, (w, need, kmin, thr) in VARS.items():
            rec[nm] = variant(P, zones, es, w, need, kmin, thr)[0]
        out[es] = rec
    return out


def ind_of(Z, keys):
    js = [Z[k] for k in keys if Z[k][0] != "na"]
    if not js:
        return "na", None
    up, dn = any(s[0] == "up" for s in js), any(s[0] == "dn" for s in js)
    return ("mix" if up and dn else "up" if up else "dn" if dn else "in"), sum(s[1] for s in js) / len(js)


def leg(rec, var, keys, want):
    """위성 다리: True/False, 판정 불가면 None."""
    if rec is None:
        return None
    st, pct = ind_of(rec[GSRC.get(var, var)], keys)
    if st == "na":
        return None
    if var in GSRC:
        return pct > 0 if want == "up" else pct < 0 if want == "dn" else pct <= 0
    return st == "up" if want == "up" else st == "dn" if want == "dn" else st in ("in", "dn")


def coverage(SW):
    out = {}
    for var in STATE_VARS:
        for ind, keys in IND.items():
            sts = [(e, ind_of(SW[e][var], keys)[0]) for e in sorted(SW)]
            j = [x for x in sts if x[1] != "na"]
            c = {}
            for _, s in j:
                c[s] = c.get(s, 0) + 1
            out[f"{var}|{ind}"] = dict(first=j[0][0] if j else None, last=j[-1][0] if j else None, weeks=len(j), states=c)
    return out


# ───────────────────────── 가격 · 실물 지표(기준일에 알 수 있던 값만) ─────────────────────────
class Px:
    def __init__(self, series):
        self.s = {k: v.dropna() for k, v in series.items() if v is not None and len(v.dropna())}

    def m(self, t, a, n=60, stale=10):
        """a(포함) 이전 마지막 종가 기준 n거래일 변화율."""
        s = self.s.get(t)
        if s is None:
            return None
        j = int(s.index.searchsorted(a, side="right")) - 1
        if j - n < 0 or (a - s.index[j]).days > stale:
            return None
        return float(s.iloc[j] / s.iloc[j - n] - 1)

    def fwd(self, t, a, h, bench=None):
        """a 다음 거래일 종가 → h거래일 뒤 종가. 끝까지 없으면 None."""
        s = self.s.get(t)
        if s is None:
            return None
        i = int(s.index.searchsorted(a, side="right"))
        if i + h > len(s) - 1 or (s.index[i] - a).days > 10:
            return None
        d0, d1 = s.index[i], s.index[i + h]
        r, br = float(s.iloc[i + h] / s.iloc[i] - 1), None
        if bench:
            b = self.s.get(bench)
            if b is None:
                return None
            b0, b1 = b.asof(d0), b.asof(d1)
            if not (b0 == b0 and b1 == b1):
                return None
            br = float(b1 / b0 - 1)
        return i, r, br, d0, d1


def known_chg(s, a, lag, k, stale=28):
    """관측일 + lag ≤ a 인 마지막 값의 k개 전 대비 변화율."""
    import pandas as pd
    if s is None or not len(s):
        return None
    j = int(s.index.searchsorted(a - pd.Timedelta(days=lag), side="right")) - 1
    if j - k < 0 or (a - s.index[j]).days > lag + stale:
        return None
    return float(s.iloc[j] / s.iloc[j - k] - 1)


def yoy28(s, a, lag):
    """a − lag 까지의 28일 합 ÷ 364일 전 같은 28일 합 − 1."""
    import pandas as pd
    if s is None or not len(s):
        return None
    d = a - pd.Timedelta(days=lag)
    cur = s[(s.index > d - pd.Timedelta(days=28)) & (s.index <= d)]
    d2 = d - pd.Timedelta(days=364)
    prv = s[(s.index > d2 - pd.Timedelta(days=28)) & (s.index <= d2)]
    if len(cur) < 24 or len(prv) < 24 or prv.sum() <= 0:
        return None
    return float(cur.sum() / prv.sum() - 1)


def eia_local(fid):
    import pandas as pd
    p = os.path.join(REPO, "backtest", "economic_history", fid + ".json")
    if not os.path.exists(p):
        return None
    obs = json.load(open(p, encoding="utf-8")).get("obs") or {}
    return pd.Series({pd.Timestamp(k): float(v[0]) for k, v in obs.items() if v and v[0] is not None}).sort_index()


def fetch_prices(ticks, synthetic=False):
    import numpy as np
    import pandas as pd
    if synthetic:
        idx = pd.bdate_range("2018-01-02", "2026-12-23")
        rng = np.random.default_rng(3)
        return {t: pd.Series(50 * np.exp(np.cumsum(rng.normal(0.0003, 0.02, len(idx)))), index=idx) for t in ticks}
    import yfinance as yf
    out = {}
    for att in range(3):
        need = [t for t in ticks if t not in out]
        if not need:
            break
        try:
            df = yf.download(need, start="2018-01-01", auto_adjust=True, group_by="ticker", threads=True, progress=False)
        except Exception as e:
            log("  가격 다시 받기", att + 1, str(e)[:80])
            time.sleep(5 * (att + 1))
            continue
        for t in need:
            try:
                sub = df[t] if isinstance(df.columns, pd.MultiIndex) else df
                c = sub["Close"].dropna()
                if len(c) > 30:
                    c.index = pd.to_datetime(c.index).tz_localize(None) if getattr(c.index, "tz", None) is not None else pd.to_datetime(c.index)
                    out[t] = c.astype(float)
            except Exception:
                pass
        time.sleep(3)
    return out


def fetch_portwatch(synthetic=False):
    import numpy as np
    import pandas as pd
    if synthetic:
        idx = pd.date_range("2019-01-01", "2026-12-15")
        rng = np.random.default_rng(5)
        return {nm: pd.DataFrame({"n_total": rng.poisson(60, len(idx)).astype(float), "n_container": rng.poisson(20, len(idx)).astype(float)}, index=idx)
                for nm in EA3 + RED2}
    sys.path.insert(0, HERE)
    import econ_sources as ES
    return ES.portwatch_chokepoints(since="2019-01-01")


def build_inputs(synthetic=False):
    import pandas as pd
    info = {"fail": []}
    ser = fetch_prices(TICKS, synthetic)
    info["fail"] += [t for t in TICKS if t not in ser]
    mem = [ser[t].pct_change() for t in SHIP4 if t in ser]
    if len(mem) >= 2:
        R = pd.concat(mem, axis=1)
        r = R.mean(axis=1, skipna=True)[R.notna().sum(axis=1) >= 2]
        ser["SHIP4"] = (1 + r.fillna(0)).cumprod()
    for fid, key in (("us_wti", "WTI_EIA"),):
        s = eia_local(fid)
        if s is not None:
            ser[key] = s
    eia = {"prod": eia_local("us_crude_prod"), "stk": eia_local("us_crude_stk")}
    pw = {}
    try:
        raw = fetch_portwatch(synthetic)
        for nm, cols, col in (("ea_cont", EA3, "n_container"), ("red_total", RED2, "n_total")):
            got = [raw[c][col] for c in cols if c in raw and col in raw[c]]
            if len(got) == len(cols):
                v = pd.concat(got, axis=1).sum(axis=1, min_count=len(cols)).dropna().sort_index()
                ix = pd.to_datetime(v.index)
                v.index = (ix.tz_localize(None) if getattr(ix, "tz", None) is not None else ix).normalize()
                pw[nm] = v[~v.index.duplicated(keep="last")]
            else:
                info["fail"].append("PortWatch:" + nm)
    except Exception as e:
        info["fail"].append("PortWatch(" + type(e).__name__ + ")")
    info["cover"] = {k: [str(v.index[0].date()), str(v.index[-1].date()), int(len(v))] for k, v in list(ser.items()) + list(pw.items())
                     + [(k, v) for k, v in eia.items() if v is not None]}
    return Px(ser), eia, pw, info


def bconds(px, eia, pw, a):
    """실물 단독 조건 8종 — True/False, 재료가 없으면 None."""
    def both(x, y, f):
        return None if x is None or y is None else bool(f(x, y))
    hrc, tio, bz, bdry = px.m("HRC=F", a), px.m("TIO=F", a), px.m("BZ=F", a), px.m("BDRY", a)
    ea, red = yoy28(pw.get("ea_cont"), a, PW_LAG), yoy28(pw.get("red_total"), a, PW_LAG)
    p13, s13 = known_chg(eia.get("prod"), a, EIA_LAG, 13), known_chg(eia.get("stk"), a, EIA_LAG, 13)
    p4, s4 = known_chg(eia.get("prod"), a, EIA_LAG, 4), known_chg(eia.get("stk"), a, EIA_LAG, 4)
    return {"steel_rec": both(hrc, tio, lambda x, y: x > 0 and y > 0), "steel_glut": None if hrc is None else hrc < 0,
            "chem_dis": None if bz is None else bz <= 0, "chem_glut": None if bz is None else bz > 0,
            "port_dem": both(ea, bdry, lambda x, y: x > 0 and y > 0), "port_dis": both(red, bdry, lambda x, y: x < -0.20 and y > 0),
            "oil_exp": both(p13, s13, lambda x, y: x > 0 and y > 0), "oil_dis": both(p4, s4, lambda x, y: x < 0 and y < 0)}


# ───────────────────────── 성과 집계 ─────────────────────────
def summ(recs, h):
    """recs: [(진입 위치, 비용 뺀 수익률, 초과수익 또는 None, 주 번호)] → 원표본·독립 표본 통계."""
    recs = sorted(recs)
    n = len(recs)
    if not n:
        return {"n": 0, "ni": 0}
    ind, lastp = [], -10 ** 9
    for r in recs:
        if r[0] - lastp >= h:
            ind.append(r)
            lastp = r[0]
    ws = sorted(r[3] for r in recs)
    R = [r[1] for r in recs]
    E = [r[2] for r in recs if r[2] is not None]
    Ri = [r[1] for r in ind]
    Ei = [r[2] for r in ind if r[2] is not None]
    k, ke = sum(x > 0 for x in Ri), sum(x > 0 for x in Ei)
    return dict(n=n, ev=1 + sum(1 for i in range(1, len(ws)) if ws[i] - ws[i - 1] > 1), ni=len(ind), k=k, ke=ke, nei=len(Ei),
                up=rn(sum(x > 0 for x in R) / n * 100), exc=rn(sum(x > 0 for x in E) / len(E) * 100) if E else None,
                up_i=rn(k / len(Ri) * 100), exc_i=rn(ke / len(Ei) * 100) if Ei else None,
                mean=rn(statistics.mean(R) * 100, 2), med=rn(statistics.median(R) * 100, 2), worst=rn(min(R) * 100, 1),
                mean_exc=rn(statistics.mean(E) * 100, 2) if E else None, ci=wilson(k, len(Ri)), grade=grade(len(ind)))


def cmp2(sa, sb):
    if not sa.get("ni") or not sb.get("ni"):
        return None, None
    return two_prop(sa["k"], sa["ni"], sb["k"], sb["ni"]), (two_prop(sa["ke"], sa["nei"], sb["ke"], sb["nei"]) if sa.get("nei") and sb.get("nei") else None)


def run_main(synthetic=False, quiet=False):
    import pandas as pd
    say = (lambda *a: None) if quiet else log
    D = B.read_daily()
    zones, regname = zones_def()
    t0 = time.time()
    SW = sat_weekly(D, zones, regname)
    cov = coverage(SW)
    say(f"위성 주간 판정 {len(SW)}주({min(SW)}~{max(SW)}) · {time.time() - t0:.0f}s")
    px, eia, pw, info = build_inputs(synthetic)
    say("가격·실물 자료:", {k: v[:2] for k, v in info["cover"].items()}, "· 실패", info["fail"])
    weeks = []
    for wi, e in enumerate(fridays(PANEL_START, date.fromisoformat(max(SW)))):
        a = pd.Timestamp(e + timedelta(days=LAG))
        weeks.append(dict(wi=wi, e=e.isoformat(), a=a, sat=SW.get(e.isoformat()), b=bconds(px, eia, pw, a)))
    live = date.fromisoformat(weeks[-1]["e"])
    y3, y5 = (live.replace(year=live.year - 3)).isoformat(), (live.replace(year=live.year - 5)).isoformat()
    fcache = {}

    def F(w, tgt, h):
        key = (w["wi"], tgt[0], h)
        if key not in fcache:
            x = px.fwd(tgt[0], w["a"], h, tgt[1])
            fcache[key] = None if x is None else (x[0], x[1] - COST[tgt[2]], x[1] - COST[tgt[2]] - x[2], w["wi"], str(x[3].date()), str(x[4].date()))
        return fcache[key]

    def recs(ws, tgt, h, lo=None, hi=None, train=None):
        out = []
        for w in ws:
            if (lo and w["e"] < lo) or (hi and w["e"] > hi):
                continue
            r = F(w, tgt, h)
            if r is None:
                continue
            if train is True and r[5] > TRAIN_END:
                continue
            if train is False and r[4] <= TRAIN_END:
                continue
            out.append(r[:4])
        return out

    def pack(sa, sb, exp):
        c, ce = cmp2(sa, sb)
        return dict(set=sa, rest=sb, cmp=c, cmp_exc=ce, exp=exp)

    A, Bt, C, tests = [], [], [], []
    # ── 모델 A: 위성 단독 ──
    for ind, keys in IND.items():
        tg = [("1차", TARGET[ind])] + [("참고", t) for t in REF[ind]]
        for var in ALL_VARS:
            for st in ("up", "dn"):
                on = [w for w in weeks if leg(w["sat"], var, keys, st) is True]
                off = [w for w in weeks if leg(w["sat"], var, keys, st) is False]
                for kind, tgt in tg:
                    if kind == "참고" and var not in ("S0", "S5", "G90"):
                        continue
                    for h in HZ:
                        row = dict(model="A", ind=ind, var=var, st=st, tgt=tgt[0], kind=kind, h=h, **pack(summ(recs(on, tgt, h), h), summ(recs(off, tgt, h), h), 0))
                        A.append(row)
                        if kind == "1차":
                            tests.append(("1차" if var == "S0" else "연구", row))
    # ── 모델 B: 실물 단독(위성과 무관한 창 포함) · 모델 C: 교차 ──
    for tk, ind, nm, keys, want, exp in TYPES:
        tg = [("1차", TARGET[ind])] + [("참고", t) for t in REF[ind]]
        bon = [w for w in weeks if w["b"][tk] is True]
        boff = [w for w in weeks if w["b"][tk] is False]
        s0j = {w["wi"] for w in weeks if leg(w["sat"], "S0", keys, want) is not None}
        for kind, tgt in tg:
            for wn, lo, flt in (("전체(2019-06~)", None, None), ("최근 5년", y5, None), ("최근 3년", y3, None),
                                ("위성 기록 구간(2022-12~)", SAT_START.isoformat(), None), ("1차 판정 구간", None, s0j)):
                if kind == "참고" and wn not in ("최근 5년", "위성 기록 구간(2022-12~)"):
                    continue
                f = (lambda ws: [w for w in ws if w["wi"] in flt]) if flt is not None else (lambda ws: ws)
                for h in HZ:
                    row = dict(model="B", type=tk, name=nm, ind=ind, win=wn, tgt=tgt[0], kind=kind, h=h,
                               **pack(summ(recs(f(bon), tgt, h, lo), h), summ(recs(f(boff), tgt, h, lo), h), exp))
                    Bt.append(row)
                    if kind == "1차" and wn == "1차 판정 구간":
                        tests.append(("1차", row))
            for var in ALL_VARS:
                if kind == "참고" and var not in ("S0", "S5", "G90"):
                    continue
                con = [w for w in bon if leg(w["sat"], var, keys, want) is True]
                bonly = [w for w in bon if leg(w["sat"], var, keys, want) is False]
                js = sorted(w["e"] for w in con + bonly)
                mid = js[len(js) // 2] if js else None
                for h in HZ:
                    row = dict(model="C", type=tk, name=nm, ind=ind, var=var, tgt=tgt[0], kind=kind, h=h, first=js[0] if js else None,
                               **pack(summ(recs(con, tgt, h), h), summ(recs(bonly, tgt, h), h), exp))
                    if kind == "1차":
                        sub = {}
                        for lab, kw in (("앞 절반", dict(hi=mid)), ("뒤 절반", dict(lo=mid)), ("최근 3년", dict(lo=y3)),
                                        ("학습(~2024)", dict(train=True)), ("검증(2025~)", dict(train=False))):
                            if lab == "앞 절반" and mid:
                                a_, b_ = summ(recs([w for w in con if w["e"] < mid], tgt, h), h), summ(recs([w for w in bonly if w["e"] < mid], tgt, h), h)
                            else:
                                a_, b_ = summ(recs(con, tgt, h, **kw), h), summ(recs(bonly, tgt, h, **kw), h)
                            sub[lab] = dict(ni=[a_.get("ni", 0), b_.get("ni", 0)], up=[a_.get("up_i"), b_.get("up_i")], cmp=cmp2(a_, b_)[0])
                        row["sub"] = sub
                        tests.append(("1차" if var == "S0" else "연구", row))
                    C.append(row)
    # 다중 비교: 묶음별 BH
    fam = {}
    for f_, row in tests:
        fam.setdefault(f_, []).append(row)
    multi = {}
    for f_, rows in fam.items():
        ok = [r for r in rows if r["cmp"]]
        for r, q in zip(ok, bh([r["cmp"]["p"] for r in ok]) if ok else []):
            r["q"] = q
        multi[f_] = dict(tests=len(rows), testable=len(ok), p05=sum(1 for r in ok if r["cmp"]["p"] < 0.05),
                         q10=sum(1 for r in ok if r.get("q") is not None and r["q"] < 0.10), bonf=rn(0.05 / len(rows), 5) if rows else None)
    # 연구 후보: 학습 구간에서 고른 정의의 검증 구간 성적
    pick = []
    for tk, ind, nm, keys, want, exp in TYPES:
        for h in HZ:
            cands = [r for r in C if r["type"] == tk and r["h"] == h and r["kind"] == "1차" and r["var"] != "S0"]
            best = None
            for r in cands:
                c = r["sub"]["학습(~2024)"]["cmp"]
                if c and (best is None or exp * c["diff"] > exp * best["sub"]["학습(~2024)"]["cmp"]["diff"]):
                    best = r
            pick.append(dict(type=tk, h=h, exp=exp, var=best["var"] if best else None,
                             train=best["sub"]["학습(~2024)"] if best else None, test=best["sub"]["검증(2025~)"] if best else None))
    # ── 업황 예측력 ──
    biz = []
    eprod = eia.get("prod")

    def outcome(kind, w, h):
        a = w["a"]
        if kind[0] == "px":
            x = px.fwd(kind[1], a, h)
            return None if x is None else x[1]
        if kind[0] == "pw":
            u, v = yoy28(pw.get("ea_cont"), a + pd.Timedelta(days=28), 0), yoy28(pw.get("ea_cont"), a, 0)
            return None if u is None or v is None else u - v
        if kind[0] == "eia" and eprod is not None:
            j = int(eprod.index.searchsorted(a, side="right")) - 1
            return None if j < 0 or j + h > len(eprod) - 1 else float(eprod.iloc[j + h] / eprod.iloc[j] - 1)
        return None
    OUTC = {"steel": [("열연강판 선물 20일", ("px", "HRC=F"), 20, 4), ("열연강판 선물 60일", ("px", "HRC=F"), 60, 12),
                      ("철광석 선물 20일", ("px", "TIO=F"), 20, 4), ("철광석 선물 60일", ("px", "TIO=F"), 60, 12)],
            "port": [("동아시아 3해협 컨테이너선 통과(28일 전년비 변화)", ("pw",), 0, 4), ("건화물 운임 ETF 20일", ("px", "BDRY"), 20, 4),
                     ("건화물 운임 ETF 60일", ("px", "BDRY"), 60, 12)],
            "oil": [("미국 원유 생산 4주 변화", ("eia",), 4, 4), ("미국 원유 생산 13주 변화", ("eia",), 13, 13),
                    ("WTI 현물 20일", ("px", "WTI_EIA"), 20, 4), ("WTI 현물 60일", ("px", "WTI_EIA"), 60, 12)]}
    for ind, outs in OUTC.items():
        for sv in ("S0", "S5", "N30", "N7"):
            for nm, kind, h, step in outs:
                xs = []
                for w in weeks:
                    if w["sat"] is None:
                        continue
                    st, pct = ind_of(w["sat"][sv], IND[ind])
                    if st == "na":
                        continue
                    y = outcome(kind, w, h)
                    if y is not None:
                        xs.append((w["wi"], pct, y))
                thin, lastw = [], -10 ** 9
                for wi, x, y in xs:
                    if wi - lastw >= step:
                        thin.append((x, y))
                        lastw = wi
                r, p = spearman([x for x, _ in thin], [y for _, y in thin])
                nz = [(x, y) for x, y in thin if x != 0 and y != 0]
                k = sum(1 for x, y in nz if (x > 0) == (y > 0))
                biz.append(dict(ind=ind, sat={"S0": "90일(1차 규칙)", "S5": "90일(지난 해 1개 이상)", "N30": "30일", "N7": "7일"}[sv], out=nm,
                                n=len(xs), ni=len(thin), rho=r, p=p, agree=rn(k / len(nz) * 100) if nz else None, ci=wilson(k, len(nz)), grade=grade(len(thin))))
    okb = [r for r in biz if r["p"] is not None]
    for r, q in zip(okb, bh([r["p"] for r in okb]) if okb else []):
        r["q"] = q
    multi["업황"] = dict(tests=len(biz), testable=len(okb), p05=sum(1 for r in okb if r["p"] < 0.05), q10=sum(1 for r in okb if r["q"] < 0.10))
    bfreq = {tk: dict(on=sum(1 for w in weeks if w["b"][tk] is True), off=sum(1 for w in weeks if w["b"][tk] is False),
                      na=sum(1 for w in weeks if w["b"][tk] is None),
                      first=next((w["e"] for w in weeks if w["b"][tk] is not None), None)) for tk, *_ in TYPES}
    return dict(meta=dict(weeks=len(weeks), first=weeks[0]["e"], last=weeks[-1]["e"], y3=y3, y5=y5, lag=LAG, cost=COST, synthetic=synthetic,
                          sat_days=len(D), sat_first=min(D), sat_last=max(D)),
                cover=info["cover"], fail=info["fail"], coverage=cov, bfreq=bfreq, A=A, B=Bt, C=C, multi=multi, pick=pick, biz=biz)


def brief(res):
    log(f"\n=== 요약 · 주 {res['meta']['weeks']}({res['meta']['first']}~{res['meta']['last']}) · 실패 {res['fail']}")
    for k, v in res["coverage"].items():
        if k.split("|")[0] in ("S0", "S1", "S5"):
            log(f"  판정 {k}: {v['first']}~{v['last']} · {v['weeks']}주 · {v['states']}")
    log("  실물 조건 빈도:", json.dumps(res["bfreq"], ensure_ascii=False))
    log("  다중 비교:", json.dumps(res["multi"], ensure_ascii=False))
    for r in res["C"]:
        if r["kind"] == "1차" and r["var"] in ("S0", "S5", "G90") and r["h"] in (20, 60):
            s, o = r["set"], r["rest"]
            log(f"  C {r['type']:10s} {r['var']:3s} h{r['h']:2d} 교차 {s.get('n', 0)}/{s.get('ni', 0)}건 {s.get('up_i')}% · 실물만 {o.get('n', 0)}/{o.get('ni', 0)}건 {o.get('up_i')}% · {r['cmp']}")


# ───────────────────────── 기존 복합 모형(E) + 위성 필터(F) ─────────────────────────
def grp(picks):
    """picks: [(주 번호, 수익률, 초과수익)] → 픽 단위와 12주 간격 독립 주 단위."""
    n = len(picks)
    if not n:
        return {"n": 0}
    R, E = [p[1] for p in picks], [p[2] for p in picks]
    wk = sorted({p[0] for p in picks})
    iw, lastw = set(), -10 ** 9
    for w in wk:
        if w - lastw >= 12:
            iw.add(w)
            lastw = w
    Ri = [p[1] for p in picks if p[0] in iw]
    k, ki = sum(x > 0 for x in R), sum(x > 0 for x in Ri)
    return dict(n=n, weeks=len(wk), k=k, hit=rn(k / n * 100), hit_exc=rn(sum(x > 0 for x in E) / n * 100), mean=rn(statistics.mean(R) * 100, 2),
                med=rn(statistics.median(R) * 100, 2), worst=rn(min(R) * 100, 1), ci_naive=wilson(k, n),
                iw=len(iw), ni=len(Ri), ki=ki, hit_i=rn(ki / len(Ri) * 100) if Ri else None, ci_i=wilson(ki, len(Ri)), grade=grade(len(iw)))


def sat_asof(SW, es_sorted, s):
    """신호일 s에 알 수 있던 가장 최근 위성 판정(관측 마감 e + 공개 지연 ≤ s)."""
    lim = (s - timedelta(days=LAG)).isoformat()
    j = bisect_right(es_sorted, lim) - 1
    return (es_sorted[j], SW[es_sorted[j]]) if j >= 0 else (None, None)


def f_tables(picks, SW):
    """picks: [(주 번호, 신호일 date, 테마 키, 수익률, 초과수익)]"""
    es = sorted(SW)
    rows = []
    for w, s, key, r, x in picks:
        e, rec = sat_asof(SW, es, s)
        if rec is None:
            continue
        assert date.fromisoformat(e) + timedelta(days=LAG) <= s, "미래 위성 자료 참조"
        st0 = [ind_of(rec["S0"], keys)[0] for keys in IND.values()]
        f2a = None if all(x_ == "na" for x_ in st0) else ("dn" not in st0 and "mix" not in st0)
        cn = [rec["S5"][k][1] for k in CN6 if rec["S5"][k][1] is not None]
        f2b = None if len(cn) < 3 else (sum(cn) / len(cn) >= 0)
        rows.append(dict(w=w, s=s.isoformat(), e=e, key=key, r=r, x=x, f2a=f2a, f2b=f2b))
    out = {"sat_period": grp([(p["w"], p["r"], p["x"]) for p in rows]),
           "sat_first": rows[0]["s"] if rows else None, "sat_last": rows[-1]["s"] if rows else None}
    f1 = [p for p in rows if p["key"] in ("oil", "copper", "industrials")]
    out["F1"] = dict(n=len(f1), keys=sorted({p["key"] for p in f1}), stat=grp([(p["w"], p["r"], p["x"]) for p in f1]))
    for nm in ("f2a", "f2b"):
        j = [p for p in rows if p[nm] is not None]
        keep, drop = [p for p in j if p[nm]], [p for p in j if not p[nm]]
        gk, gd, ga = (grp([(p["w"], p["r"], p["x"]) for p in g]) for g in (keep, drop, j))
        out[nm.upper()] = dict(judged=ga, keep=gk, drop=gd, first=j[0]["s"] if j else None,
                               naive=two_prop(gk["k"], gk["n"], gd["k"], gd["n"]) if gk.get("n") and gd.get("n") else None,
                               indep=two_prop(gk["ki"], gk["ni"], gd["ki"], gd["ni"]) if gk.get("ni") and gd.get("ni") else None,
                               vs_e=None if not gk.get("n") else rn(gk["hit"] - ga["hit"]))
    out["rows"] = [[p["s"], p["key"], rn(p["r"] * 100, 2), rn(p["x"] * 100, 2), p["f2a"], p["f2b"]] for p in rows]
    return out


def job_ef():
    import pandas as pd
    TU = load("theme_unify_lab", "theme-unify-lab.py")
    seen, cap, load0 = [], {}, TU.load

    def load1(name, fn):
        m = load0(name, fn)
        if fn == "liquidity-research.py":
            LR, f0 = m.LR, m.LR.metrics

            def metrics(pk, Lh, sd, M, wmask, h):
                r = f0(pk, Lh, sd, M, wmask, h)
                if h == 60 and r.get("_rows"):
                    seen.append((r.get("n"), r.get("hit_abs"), r.get("weeks"), list(r["_rows"]), sd, list(M["keys"])))
                return r
            LR.metrics = metrics
        return m
    TU.load = load1
    TU.dump = lambda key, obj: cap.setdefault("out", obj)
    ns = argparse.Namespace(cls="old", repo=REPO, synthetic=False, allow_drift=False, lookahead=False, asof=None, no_eia=False, job="liq")
    tmp = os.path.join(os.environ.get("RUNNER_TEMP", "/tmp"), "sat-cross-ef")
    os.makedirs(tmp, exist_ok=True)
    TU.job_liq(ns, tmp)
    fx = ((cap.get("out") or {}).get("fixed") or {}).get("composite2") or {}
    t = (fx.get("win") or {}).get("test") or {}
    hit = [x for x in seen if x[0] == t.get("n") and x[1] == t.get("hit_abs") and x[2] == t.get("weeks")]
    if fx.get("h") != 60 or not hit:
        dump("ef", dict(error="기존 설정 고정 행의 픽을 찾지 못함", fixed={k: fx.get(k) for k in ("h", "model", "q")}, test_n=t.get("n"), seen=len(seen)))
        raise SystemExit("E 픽을 찾지 못했다")
    n, ha, wk, rows, sd, keys = hit[0]
    picks = sorted((int(w), pd.Timestamp(sd[int(w)]).date(), keys[int(j)], float(r), float(x)) for w, j, r, x in rows)
    zones, regname = zones_def()
    SW = sat_weekly(B.read_daily(), zones, regname)
    res = f_tables(picks, SW)
    res["E_full"] = dict(model=fx.get("model"), h=fx.get("h"), q=fx.get("q"), live=cap["out"].get("live"),
                         **{k: t.get(k) for k in ("n", "weeks", "sig_weeks", "hit_abs", "hit_exc", "base", "lift", "lift_p", "mean", "exc")},
                         first=picks[0][1].isoformat(), last=picks[-1][1].isoformat(), all=grp([(p[0], p[3], p[4]) for p in picks]))
    log("\n=== E/F 요약")
    log("  E 전체(시험 구간):", json.dumps({k: res["E_full"][k] for k in ("n", "hit_abs", "hit_exc", "base", "first", "last")}, ensure_ascii=False))
    log("  E 위성 구간:", json.dumps(res["sat_period"], ensure_ascii=False))
    for k in ("F1", "F2A", "F2B"):
        log(f"  {k}:", json.dumps({a: b for a, b in res[k].items()}, ensure_ascii=False)[:900])
    dump("ef", res)


# ───────────────────────── 자체 시험 ─────────────────────────
def selftest():
    import numpy as np
    import pandas as pd
    assert IND == {"steel": ["bs", "cfd", "fn", "qa", "ph", "ysg"], "chem": ["ysg", "us", "nb"], "port": ["ys", "bsn", "nb", "rt"], "oil": ["pm"]}, IND
    assert LAG == 12
    D = B.read_daily()
    zones, regname = zones_def()
    P = pairs(D, zones)
    # 1) 연구 후보 계산식이 (90일 · 3개 해 · 2σ)일 때 기존 판정과 같다
    chk = 0
    for es in ("2024-12-27", "2025-01-31", "2025-06-27", "2025-11-28", "2026-03-27", "2026-08-28", "2026-12-11", max(D)):
        doc = B.compute({t: v for t, v in D.items() if t <= es}, zones, regname)["zones"]
        Z, _ = variant(P, zones, es, 90, 15, 3, "2s")
        for k, v in doc.items():
            st, pct, T = Z[k]
            assert st == v["st"], (es, k, st, v["st"])
            assert (pct is None and v["pct"] is None) or round(pct, 1) == v["pct"], (es, k, pct, v["pct"])
            assert (T is None and v["T"] is None) or round(T, 1) == v["T"], (es, k)
            chk += 1
    # 2) 미래 자료 차단: 기준일 뒤의 기록을 전부 바꿔도 기준일까지의 판정은 그대로
    cut = "2025-09-26"
    D2 = {t: (v if t <= cut else dict(v, z={k: [a[0], a[1] * 3.0, a[2]] for k, a in (v.get("z") or {}).items()})) for t, v in D.items()}
    a1 = sat_weekly(D, zones, regname, start=date(2025, 6, 6), end=date.fromisoformat(cut))
    a2 = sat_weekly(D2, zones, regname, start=date(2025, 6, 6), end=date.fromisoformat(cut))
    assert a1 == a2 and len(a1) >= 16, "미래 위성 기록이 과거 판정을 바꿨다"
    b2 = sat_weekly(D2, zones, regname, start=date(2026, 3, 6), end=date(2026, 3, 27))
    b1 = sat_weekly(D, zones, regname, start=date(2026, 3, 6), end=date(2026, 3, 27))
    assert b1 != b2, "바꾼 뒤 구간은 달라져야 시험이 의미가 있다"
    # 3) 가격: 신호는 기준일까지만, 성과는 기준일 다음 거래일부터
    idx = pd.bdate_range("2024-01-01", periods=300)
    s = pd.Series(np.arange(100.0, 400.0), index=idx)
    px = Px({"X": s, "BM": s * 2})
    a = idx[100]
    assert abs(px.m("X", a) - (s.iloc[100] / s.iloc[40] - 1)) < 1e-12
    i, r, br, d0, d1 = px.fwd("X", a, 5, "BM")
    assert i == 101 and d0 == idx[101] and d1 == idx[106] and abs(r - (s.iloc[106] / s.iloc[101] - 1)) < 1e-12 and abs(r - br) < 1e-12
    s2 = s.copy()
    s2.iloc[101:] = 9999.0
    assert Px({"X": s2}).m("X", a) == px.m("X", a), "신호가 기준일 뒤 가격을 읽었다"
    assert px.fwd("X", idx[296], 5) is None, "끝까지 채워지지 않은 표본은 뺀다"
    # 4) 실물 지표: 공개 시차 안의 값만
    w = pd.Series(np.arange(1.0, 61.0), index=pd.date_range("2025-01-03", periods=60, freq="7D"))
    a = pd.Timestamp("2025-06-20")
    w2 = w.copy()
    w2[w2.index > a - pd.Timedelta(days=EIA_LAG)] = 1e9
    assert known_chg(w, a, EIA_LAG, 4) == known_chg(w2, a, EIA_LAG, 4) and known_chg(w, a, EIA_LAG, 4) is not None
    dd = pd.Series(10.0, index=pd.date_range("2023-01-01", "2025-12-31"))
    d2 = dd.copy()
    d2[d2.index > a - pd.Timedelta(days=PW_LAG)] = 1e9
    assert yoy28(dd, a, PW_LAG) == yoy28(d2, a, PW_LAG) == 0.0
    # 5) 통계 · 독립 표본
    assert wilson(5, 10) == [23.7, 76.3] and wilson(0, 0) == [None, None]
    assert two_prop(3, 4, 5, 9) is None and two_prop(8, 10, 2, 10)["p"] < 0.01
    assert bh([0.01, 0.04, 0.03, 0.5]) == [0.04, 0.0533, 0.0533, 0.5]
    sm = summ([(i, 0.01 if i % 2 else -0.01, 0.0, i) for i in range(10)], 5)
    assert sm["n"] == 10 and sm["ni"] == 2 and sm["ev"] == 1
    assert grade(50) == "사용 가능" and grade(14) == "신뢰 불가"
    # 6) 위성 다리 · 기존 모형 결합 쪽 시점
    SW = sat_weekly(D, zones, regname, start=date(2026, 10, 2))
    es = sorted(SW)
    e, rec = sat_asof(SW, es, date(2026, 11, 20))
    assert e == "2026-11-06", e                     # 11-13 마감분은 11-25에야 알 수 있다
    assert sat_asof(SW, es, date(2026, 10, 13)) == (None, None)
    assert leg(None, "S0", IND["oil"], "up") is None and leg(rec, "G90", IND["steel"], "up") in (True, False)
    ft = f_tables([(1, date(2026, 11, 20), "oil", 0.05, 0.01), (2, date(2026, 11, 27), "ai_semi", -0.02, -0.03)], SW)
    assert ft["sat_period"]["n"] == 2 and ft["F1"]["n"] == 1
    # 7) 가짜 가격으로 끝까지(숫자는 버린다) — 구조만 확인
    res = run_main(synthetic=True, quiet=True)
    assert res["multi"]["1차"]["tests"] == 96, res["multi"]["1차"]
    assert len(res["biz"]) == 44 and all(r["h"] in HZ for r in res["C"])
    json.dumps(res)
    print(f"자체 시험 통과 · 기존 판정 재현 {chk}건 · 미래 자료 차단(위성·가격·실물) · 1차 시험 96개 · 가짜 가격 완주")


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--selftest", action="store_true")
    ap.add_argument("--coverage", action="store_true")
    ap.add_argument("--job", choices=["main", "ef"])
    ap.add_argument("--all", action="store_true")
    ap.add_argument("--synthetic", action="store_true", help="가짜 가격으로 흐름만 확인(결과로 쓰지 않는다)")
    a = ap.parse_args()
    if a.selftest:
        return selftest()
    if a.coverage:
        zones, regname = zones_def()
        for k, v in coverage(sat_weekly(B.read_daily(), zones, regname)).items():
            print(k, v)
        return
    if a.all:
        rc = 0
        for job in ("main", "ef"):
            log(f"\n########## {job} 시작 ##########")
            rc |= subprocess.call([sys.executable, os.path.abspath(__file__), "--job", job])
        sys.exit(rc)
    if a.job == "main":
        res = run_main(a.synthetic)
        brief(res)
        dump("main" + ("_synthetic" if a.synthetic else ""), res)
    elif a.job == "ef":
        job_ef()
    else:
        ap.print_help()


if __name__ == "__main__":
    main()
