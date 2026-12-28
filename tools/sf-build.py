#!/usr/bin/env python3
"""강한매수 실패 연구 ② 사건 표 만들기(읽기 전용 · 야후를 부르지 않는다).

기준: docs/2026-12-27-strongbuy-fail-prereg.md. sf-collect.py가 저장한 일봉만 읽는다.
지표는 main.analyze(), 등급은 index.html evaluate()(tools/sf-eval.js)를 그대로 쓴다. 여기서는
 (1) 강한매수가 켜진 날의 조건 24개와 이웃 값 (2) 그날 알 수 있던 묶음 (3) 이후 성적 (4) 고점 신호 17개를 표로 만든다.
사용: python tools/sf-build.py --data /tmp/lab-data --out /tmp/sf-ev [--jobs 4] [--selftest]
"""
import argparse
import hashlib
import json
import os
import pickle
import subprocess
import sys
import time
from multiprocessing import Pool

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, ROOT)
import numpy as np
import pandas as pd
import main as M
import pattern_flags as PF

HZ = (1, 3, 5, 10, 20)
D0, D1 = "2016-01-01", "2026-12-24"
LIQ = {"US": 5e6, "KR": 1e9}
SIZE = {"US": (10e9, 2e9), "KR": (5e12, 1e12)}
GROW = {"Technology", "Communication Services", "Consumer Cyclical", "Healthcare"}
STAB = {"Consumer Defensive", "Utilities", "Financial Services", "Real Estate", "Industrials", "Basic Materials", "Energy"}
ECAT = {**{t: "금융" for t in "XLF KRE KBE FAS UYG DPST 091170.KS 102970.KS 140700.KS".split()},
        **{t: "원자재·금" for t in "GLD SLV GDX GDXJ SIL NUGT JNUG GDXU UGL AGQ 132030.KS".split()},
        **{t: "원자재·유가" for t in "USO UNG UCO BOIL".split()}}
CASE = "365340.KQ"                                   # 출발 사례 종목 — 모든 표본에서 뺀다
CONDS = ["K1", "K2", "K3", "K4", "K5", "V1", "V2", "V3", "B1", "B2", "B3", "R1", "R2", "R3", "S1", "S2", "S3", "M1", "M2", "M3", "M4", "P1", "P2", "P3"]
NEIGH = {"K2": ("K2a", "K2b"), "K3": ("K3a", "K3b"), "V1": ("V1a", "V1b"), "V2": ("V2a", "V2b"), "R2": ("R2a", "R2b"), "M4": ("M4a", "M4b")}
ALLC = CONDS + [x for v in NEIGH.values() for x in v]
PEAK = list(PF.PR_GROUPS)
F = M.HIST_FIELDS; IX = {k: i for i, k in enumerate(F)}


def mkt(t): return "KR" if t.endswith((".KS", ".KQ")) else "US"
def half(t): return int(hashlib.sha1(("half|sf-2026-12-27|" + t).encode()).hexdigest(), 16) % 2


def shares_ok(o):
    """분할(1.5배 이상·병합 0.67 이하)인데 주식 수가 그대로인 종목은 시가총액을 믿을 수 없다 → 크기 묶음에서만 뺀다(sf-shares.py 확인)."""
    d = pd.to_datetime([x for x, _ in o["sh"]]); v = np.array([x for _, x in o["sh"]], float)
    for s, f in o.get("splits", []):
        if s < "2015-06-01" or 0.67 < f < 1.5: continue
        k = np.array([(x - pd.Timestamp(s)).days for x in d]); b, a = v[(k > -120) & (k <= -3)], v[(k > 0) & (k <= 200)]
        if len(b) and len(a) and abs(np.log(np.median(a) / np.median(b)) / np.log(f)) <= .3: return False
    return True


def prep(o):
    """종목 하나의 배열 — 전부 그날까지의 값. raw = 분할 전 실제 가격(시가총액·최저가 기준용)."""
    d = o["df"]; d = d[~d.index.duplicated()].sort_index()
    d = M.drop_invalid_price_rows(d.copy(), o["t"]); m = mkt(o["t"])
    day = np.array([x.strftime("%Y-%m-%d") for x in d.index]); c = d["Close"].to_numpy(float); v = d["Volume"].to_numpy(float); n = len(c)
    mult = np.ones(n)
    for s, f in o.get("splits", []): mult[day < s] *= f
    raw = c * mult; tv = pd.Series(c * v).rolling(60, min_periods=60).median().to_numpy()
    r1 = np.r_[np.nan, c[1:] / c[:-1] - 1]
    vol = pd.Series(np.log1p(np.clip(r1, -.95, 5))).rolling(60, min_periods=60).std().to_numpy()
    bad = (np.abs(r1) > .31) if m == "KR" else np.zeros(n, bool)          # 국장 하루 제한폭 ±30%를 넘는 값 = 자료 오류
    liq = (tv >= LIQ[m]) & (raw >= (1000 if m == "KR" else 1)) & (day >= D0) & (day <= D1)
    cap = np.full(n, np.nan)
    if o["grp"] == "주식" and o.get("sh") and shares_ok(o):
        sd = np.array([x for x, _ in o["sh"]]); sv = np.array([x for _, x in o["sh"]], float); q = np.argsort(sd, kind="stable"); sd, sv = sd[q], sv[q]
        k = np.searchsorted(sd, day, side="right") - 1; ok = k >= 0; cap[ok] = raw[ok] * sv[k[ok]]
    cb = np.cumsum(bad); fwd = {}
    for h in HZ:
        x = np.full(n, np.nan); x[:n - h] = c[h:] / c[:-h] - 1; e = np.zeros(n, bool); e[:n - h] = (cb[h:] - cb[:-h]) > 0; x[e] = np.nan; fwd[h] = x
    return {"d": d, "day": day, "c": c, "vol": vol, "bad": bad, "liq": liq, "cap": cap, "fwd": fwd, "m": m}


def cross(P):
    """같은 날·같은 시장의 변동성 중앙값과 5일 평균 수익(±50%에서 자름)."""
    out = {}
    for m in ("US", "KR"):
        A = [(p["day"][p["liq"]], p["vol"][p["liq"]], np.clip(p["fwd"][5][p["liq"]], -.5, .5)) for p in P.values() if p["m"] == m and p["liq"].any()]
        if not A: out[m] = ({}, {}); continue
        x = pd.DataFrame({"d": np.concatenate([a[0] for a in A]), "v": np.concatenate([a[1] for a in A]), "r": np.concatenate([a[2] for a in A])}); g = x.groupby("d")
        out[m] = (g["v"].median().to_dict(), g["r"].mean().to_dict())
    return out


def regime(df):
    c = df["Close"]; s = c.rolling(200).mean(); up = s > s.shift(20); dn = s < s.shift(20); o = {}
    for i, x, a, u, w in zip(c.index, c, s, up, dn):
        if a == a: o[i.strftime("%Y-%m-%d")] = "상승장" if x > a and u else "하락장" if x < a and w else "횡보장"
    return o


def patch(df):
    M._fetch_daily = lambda t, **k: df
    M.drop_unclosed = lambda d, t: d; M.drop_invalid_price_rows = lambda d, t: d; M._refetch_if_gaps = lambda d, t: (d, [])
    M.restore_52w_blocks = lambda t, b, lev=1, fetch=None: b


def rows_of(o, d, start, S):
    """main.analyze()로 만든 하루 한 줄 지표 + 그날의 시장 입력(국장은 전 미국 거래일 값)."""
    patch(d); M.HIST_DAYS = len(d) - start
    cat = o.get("watch") or ECAT.get(o["t"]) or ("금융" if o.get("sector") == "Financial Services" else "기타")
    r = M.analyze(o["t"], o.get("name") or o["t"], cat); h = r["hist"]
    if mkt(o["t"]) == "KR":
        for x in h:
            q = M.us_value_before(S["qmap"], x[0])
            if x[IX["ret20"]] is not None and q and q[1] is not None: x[IX["rs20"]] = M.safe(float(x[IX["ret20"]]) - float(q[1]))
    M.attach_historical_rs20([r], S["mkt"]); M.attach_historical_market([r], S["mkt"], S["vxn"])
    return r, h, cat


_S = {}
def init(path):
    global _S; _S = pickle.load(open(path, "rb"))
    _S["node"] = subprocess.Popen(["node", "--max-old-space-size=3000", "tools/sf-eval.js", _S["ctx"]], cwd=ROOT, stdin=subprocess.PIPE, stdout=subprocess.PIPE, text=True, bufsize=1)
    sys.stdout = open(os.devnull, "w")


def feats(h, o_, hi, lo, c, off, i, ev):
    """신호일 i(전체 봉 번호)의 조건 — 그날 종가까지 확정된 값만."""
    x, p = h[i - off], h[i - off - 1]; g = lambda k, r=x: r[IX[k]]
    ge = lambda a, b: a is not None and b is not None and a >= b; lt = lambda a, b: a is not None and b is not None and a < b; le = lambda a, b: a is not None and b is not None and a <= b
    rg = hi[i] - lo[i]; ok = rg > 0; bd = (o_[i] - c[i]) / rg if ok else 0.; uw = (hi[i] - max(o_[i], c[i])) / rg if ok else 0.; cl = (c[i] - lo[i]) / rg if ok else 1.
    vr, bb, bp, rs, rp, k, d = g("vol_ratio"), g("bb_pos"), g("bb_pos", p), g("rsi"), g("rsi", p), g("stoch_k"), g("stoch_d")
    kd = [(h[i - off - j][IX["stoch_k"]], h[i - off - j][IX["stoch_d"]]) for j in range(4) if i - off - j >= 0]
    up = lambda a, b: None not in a and None not in b and a[0] > a[1] and b[0] <= b[1]
    dr = None if rs is None or rp is None else rs - rp; ms = g("ma20_slope"); gr, pv = ev[3], ev[6]
    q = {"K1": c[i] < o_[i], "K2": bd >= .6, "K2a": bd >= .5, "K2b": bd >= .7, "K3": uw >= .5, "K3a": uw >= .4, "K3b": uw >= .6, "K4": ok and cl <= .25, "K5": c[i] > o_[i],
         "V1": lt(vr, .7), "V1a": lt(vr, .6), "V1b": lt(vr, .8), "V2": ge(vr, 1.5), "V2a": ge(vr, 1.3), "V2b": ge(vr, 1.7), "V3": ge(vr, 1.5) and c[i] < c[i - 1],
         "B1": lt(bb, 0), "B2": ge(bb, 0) and any(lt(h[i - off - j][IX["bb_pos"]], 0) for j in (1, 2, 3) if i - off - j >= 0), "B3": lt(bb, bp),
         "R1": dr is not None and dr < 0, "R2": dr is not None and dr <= -3, "R2a": dr is not None and dr <= -2, "R2b": dr is not None and dr <= -4, "R3": dr is not None and dr >= 3,
         "S1": any(up(kd[j], kd[j + 1]) for j in range(min(3, len(kd) - 1))), "S2": len(kd) > 1 and None not in kd[0] and None not in kd[1] and kd[0][0] < kd[0][1] and kd[1][0] >= kd[1][1], "S3": lt(k, d),
         "M1": lt(g("price"), g("ma5")), "M2": lt(g("price"), g("ma20")), "M3": lt(g("ma5"), g("ma5", p)), "M4": le(ms, -3), "M4a": le(ms, -2), "M4b": le(ms, -4),
         "P1": lt(gr, pv), "P2": le(ev[4], 0), "P3": lt(gr, pv) and ev[5] is not None and ev[5] < 5}
    return [bool(q[z]) for z in ALLC]


def work(t):
    S = _S; o = S["stocks"][t]; p = S["P"][t]; m = p["m"]; d = p["d"]; day, c, liq = p["day"], p["c"], p["liq"]; w = np.where(liq)[0]
    if not len(w): return t, None, None, None, "대상일 없음"
    start = max(int(w[0]) - 10, 30)
    try: r, h, cat = rows_of(o, d, start, S)
    except Exception as e: return t, None, None, None, "지표 " + str(e)[:80]
    n = len(day); off = n - len(h)
    if [x[0] for x in h] != list(day[off:]): return t, None, None, None, "날짜 어긋남"
    vb, va = set(), set()
    for ed, tm in o.get("earn") or []:
        b, a, _, _ = M._earnings_windows({"date": ed, "timing": tm}); vb |= set(b); va |= set(a)
    nd = S["node"]; nd.stdin.write(json.dumps({"ticker": t, "category": cat, "_kr": m == "KR", "_hist": h, "validation_blocked_dates": sorted(vb), "validation_affected_dates": sorted(va), "lev": o["lev"], "all": bool(S.get("all"))}, ensure_ascii=False) + "\n"); nd.stdin.flush()
    R = json.loads(nd.stdout.readline())
    if "err" in R: return t, None, None, None, "등급 " + R["err"][:80]
    O, Hi, Lo = (d[k].to_numpy(float) for k in ("Open", "High", "Low")); cb = np.cumsum(p["bad"]); med, avg = S["X"][m]; reg = S["reg"][m]
    stock = o["grp"] == "주식"; sec = o.get("sector"); style = None if not stock else "성장주" if sec in GROW else "안정주" if sec in STAB else None
    def grp(i):
        z = p["cap"][i]; a, b = SIZE[m]; sz = None if not z == z else "대형" if z >= a else "중형" if z >= b else "소형"; mv = med.get(day[i])
        return sz, None if mv is None or p["vol"][i] != p["vol"][i] else "고변동" if p["vol"][i] > mv else "저변동", style, reg.get(day[i])
    base = {"t": t, "m": m, "seen": bool(o.get("watch")) or half(t) == 1, "watch": bool(o.get("watch")), "kind": o["grp"], "cand": t in S["cand"], "earn": bool(o.get("earn"))}
    ev, last, skip = [], {}, {"실적": 0, "자료": 0, "거래대금": 0, "겹침": 0}
    for e in R["ev"]:
        i = e[0] + off; path = "반등" if e[1] else "추세"
        if day[i] < D0: continue
        if not liq[i]: skip["거래대금"] += 1; continue
        if e[8]: skip["실적"] += 1; continue
        if i < off + 1 or cb[i] - cb[max(0, i - 20)] > 0: skip["자료"] += 1; continue
        if path in last and i - last[path] <= 5: skip["겹침"] += 1; continue
        last[path] = i; sz, vo, st, rg = grp(i); q = {**base, "d": day[i], "path": path, "size": sz, "vol": vo, "style": st, "reg": rg, "rev": e[3], "pull": e[4], "prev": e[6], "mavg": avg.get(day[i])}
        for h_, tc in zip(HZ, e[9]): x = p["fwd"][h_][i]; q[f"r{h_}"] = np.nan if tc else x; q[f"o{h_}"] = np.nan if tc or not x == x or not O[i + 1] > 0 else c[i + h_] / O[i + 1] - 1
        q["x"] = feats(h, O, Hi, Lo, c, off, i, e); ev.append(q)
    # 고점 신호(§8) — 급등 국면(RUN)인 날만. 정의는 pattern_flags.peak_reader_flags 그대로.
    fl = PF.peak_reader_flags(O, Hi, Lo, c, d["Volume"].to_numpy(float), lev=o["lev"], ticker=t); pk = []
    for i in np.where(np.asarray(fl["RUN"], bool) & liq)[0]:
        if i < 121 or cb[i] - cb[max(0, i - 60)] > 0: continue
        x = p["fwd"][20][i]
        if x == x: sz, vo, st, rg = grp(i); pk.append((t, m, base["seen"], base["kind"], base["cand"], day[i], int(i), sz, vo, st, rg, x) + tuple(bool(fl[k][i]) for k in PEAK))
    return t, ev, pk, (skip, R["g"] if S.get("all") else None), None


def run(raw, jobs, tmp, cut=None, keep_all=False, only=None):
    """raw = sf-collect 결과. cut을 주면 그 날짜 뒤 자료를 전부 잘라 낸 뒤 처음부터 다시 만든다(미래 자료 시험)."""
    st = {t: o for t, o in raw["stocks"].items() if t != CASE and (only is None or t in only)}; ext = raw["ext"]
    cutf = (lambda d: d) if cut is None else (lambda d: d[[x.strftime("%Y-%m-%d") <= cut for x in d.index]])
    t0 = time.time(); P = {}
    for t, o in st.items():
        o = {**o, "df": cutf(o["df"])}
        if len(o["df"]) >= 150: P[t] = prep(o)
    X = cross(P); q = cutf(ext["QQQ"]); vx = {i.strftime("%Y-%m-%d"): round(float(v), 4) for i, v in cutf(ext["^VXN"])["Close"].items() if v == v}
    f0 = (M._fetch_daily, M.drop_unclosed, M.drop_invalid_price_rows, M._refetch_if_gaps, M.restore_52w_blocks); patch(q); M.HIST_DAYS = len(q) - 70
    mk = M.market_state("QQQ"); card = M.prepare_qqq_card(M.analyze("QQQ", "나스닥100 ETF", "시장 기준"), [], False)
    M._fetch_daily, M.drop_unclosed, M.drop_invalid_price_rows, M._refetch_if_gaps, M.restore_52w_blocks = f0
    slim = []                                        # 시장폭 = 미국 관심종목이 20일선 위인 비율(화면과 같은 함수가 센다)
    for t, p in P.items():
        if st[t].get("watch") and p["m"] == "US":
            ma = pd.Series(p["c"]).rolling(20).mean(); slim.append({"ticker": t, "_hist": [[a, round(float(b), 2), None, None, None, None if x != x else round(float(x), 2)] for a, b, x in zip(p["day"], p["c"], ma) if a >= "2015-11-01"]})
    ctx = os.path.join(tmp, "ctx.json"); json.dump({"hist_fields": F, "stocks": slim, "qqq_card": {"hist": card["hist"]}, "market": {}}, open(ctx, "w"), ensure_ascii=False)
    cand = set(json.load(open(os.path.join(ROOT, "tools/candle-final-dirs.json")))["us"]) | set(json.load(open(os.path.join(ROOT, "tools/candle-p1-kr53.json")))["tickers"])
    S = {"stocks": {t: {k: v for k, v in o.items() if k != "df"} for t, o in st.items() if t in P}, "P": P, "X": X, "reg": {"US": regime(q), "KR": regime(cutf(ext["069500.KS"]))}, "mkt": mk, "qmap": M.market_hist_map(mk), "vxn": vx, "ctx": ctx, "cand": cand, "all": keep_all}
    pth = os.path.join(tmp, "S.pkl"); pickle.dump(S, open(pth, "wb"), protocol=4); print(f"준비 {time.time() - t0:.0f}초 · 종목 {len(P)} · 나스닥 국면 {len(mk['hist'])}일", flush=True)
    ev, pk, why, sk, G = [], [], {}, {}, {}
    order = sorted(P, key=lambda t: -int(P[t]["liq"].sum()))
    with Pool(jobs, initializer=init, initargs=(pth,)) as pool:
        for k, (t, e, p, z, err) in enumerate(pool.imap_unordered(work, order)):
            if err: why.setdefault(err, []).append(t); continue
            ev += e; pk += p
            for a, b in z[0].items(): sk[a] = sk.get(a, 0) + b
            if z[1] is not None: G[t] = z[1]
            if k % 100 == 99: print(f"  {k + 1}/{len(order)} · 사건 {len(ev)} · {time.time() - t0:.0f}초", flush=True)
    E = pd.DataFrame(ev); K = pd.DataFrame(pk, columns=["t", "m", "seen", "kind", "cand", "d", "i", "size", "vol", "style", "reg", "r20"] + PEAK)
    if len(E): E = E.sort_values(["d", "t", "path"], kind="stable").reset_index(drop=True); A = np.array(E.pop("x").tolist(), bool); E[ALLC] = A
    print("주식 수를 못 믿어 크기 묶음에서만 뺀 종목", sorted(t for t, o in raw["stocks"].items() if o["grp"] == "주식" and o.get("sh") and not shares_ok(o)))
    print("제외", sk, "· 못 만든 종목", {a: (len(b), b[:4]) for a, b in why.items()}); return E, K.sort_values(["d", "t"], kind="stable").reset_index(drop=True), G


def same(a, b, cols):
    bad = {}
    for c in cols:
        x, y = a[c], b[c]; eq = (x == y) | (x.isna() & y.isna()) if x.dtype != float else np.isclose(x.astype(float), y.astype(float), atol=1e-9, equal_nan=True)
        if not np.all(eq): bad[c] = int((~np.asarray(eq)).sum())
    return bad


def selftest(raw, jobs, tmp):
    """§9-1 미래 자료 유입 · §9-4 원장 등급 대조. 수익률은 찍지 않는다."""
    W = [t for t, o in raw["stocks"].items() if o.get("watch")]; new = [t for t, o in raw["stocks"].items() if not o.get("watch")]
    pick = sorted(new, key=lambda t: hashlib.sha1(t.encode()).hexdigest())[:24] + sorted(W, key=lambda t: hashlib.sha1(t.encode()).hexdigest())[:16]
    uw = {t for t in W if mkt(t) == "US"}; res = []; cut = "2023-06-30"
    A, KA, _ = run(raw, jobs, tmp, only=set(pick) | uw); B, KB, _ = run(raw, jobs, tmp, cut=cut, only=set(pick) | uw)
    lim = "2023-05-25"; a, b = (x[x["d"] <= lim].reset_index(drop=True) for x in (A, B)); cols = ["t", "d", "path", "size", "vol", "style", "reg", "rev", "pull", "prev", "mavg"] + [f"r{h}" for h in HZ] + ALLC
    ok = len(a) == len(b) and (a["t"] + a["d"] + a["path"]).equals(b["t"] + b["d"] + b["path"]); bad = same(a, b, cols) if ok else "사건 목록이 다름"
    res.append(ok and not bad); print(f"[시험 1] 뒤를 잘라도 앞이 같은가: 전체판 {len(a)}건 · 자른 판 {len(b)}건 · 다른 칸 {bad} → {'통과' if res[-1] else '실패'}")
    a, b = (x[x["d"] <= lim].reset_index(drop=True) for x in (KA, KB)); ok = len(a) == len(b); bad = same(a, b, list(a.columns.drop("i"))) if ok else "날 수가 다름"
    res.append(ok and not bad); print(f"[시험 1b] 고점 쪽: {len(a)}일 / {len(b)}일 · 다른 칸 {bad} → {'통과' if res[-1] else '실패'}")
    led = json.loads(subprocess.run(["node", "--max-old-space-size=4000", "tools/sf-ledger.js", "signals.json"], cwd=ROOT, capture_output=True, text=True, check=True).stdout)
    _, _, G = run({**raw, "stocks": {t: o for t, o in raw["stocks"].items() if o.get("watch")}}, jobs, tmp, keep_all=True)
    n = s = b5 = s5 = 0; diff = {}
    for t, g in G.items():
        L = led.get(t) or {}
        for d, gr, *_ in g:
            if d in L: n += 1; q = L[d] == gr; s += q; hit = L[d] == 5 or gr == 5; b5 += hit; s5 += hit and q; diff[t] = diff.get(t, 0) + (not q)
    top = sorted(((v, t) for t, v in diff.items() if v), reverse=True)[:8]
    res.append(n > 0 and s / n >= .95); print(f"[시험 4] 원장 등급과 같은가: {s}/{n} = {s / max(n, 1):.1%} · 강한매수 날만 {s5}/{b5} · 많이 다른 종목 {top} → {'통과' if res[-1] else '실패'} (기준 95%)")
    return all(res)


def main():
    ap = argparse.ArgumentParser(); ap.add_argument("--data", required=True); ap.add_argument("--out", required=True); ap.add_argument("--jobs", type=int, default=4); ap.add_argument("--selftest", action="store_true"); a = ap.parse_args()
    os.makedirs(a.out, exist_ok=True); tmp = os.path.join(a.out, "_tmp"); os.makedirs(tmp, exist_ok=True); raw = pickle.load(open(os.path.join(a.data, "raw.pkl"), "rb"))
    if a.selftest: sys.exit(0 if selftest(raw, a.jobs, tmp) else 1)
    E, K, _ = run(raw, a.jobs, tmp); E.to_pickle(os.path.join(a.out, "events.pkl")); K.to_pickle(os.path.join(a.out, "peak.pkl"))
    for f in ("S.pkl", "ctx.json"): os.remove(os.path.join(tmp, f))
    os.rmdir(tmp)
    print("강한매수 사건", len(E), E.groupby(["m", "path"]).size().to_dict(), "· 고점 급등 국면 날", len(K)); print("해마다", E.groupby(E["d"].str[:4]).size().to_dict())


if __name__ == "__main__": main()
