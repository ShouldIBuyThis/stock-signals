#!/usr/bin/env python3
"""고승률 황금신호 연구 ② 조합 전수 탐색과 확인(읽기 전용). 기준: docs/2026-12-28-gold-winrate-prereg.md.

사용: 찾기  python tools/gw-lab.py --tab /tmp/lab-data/tab.pkl --out /tmp/gw
      확인  python tools/gw-lab.py --tab a.pkl [b.pkl] --confirm tools/gw-picks.json --name 새종목
      시험  python tools/gw-lab.py --tab ... --selftest
"""
import argparse
import base64
import gzip
import importlib.util
import itertools
import json
import os
import pickle
import sys
import time
from datetime import date, timedelta
from multiprocessing import Pool

import numpy as np
import pandas as pd

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
_s = importlib.util.spec_from_file_location("ixl", os.path.join(ROOT, "tools/ix-lib.py")); X = importlib.util.module_from_spec(_s); sys.modules["ixl"] = X; _s.loader.exec_module(X)
X.COLS += ["rs", "ps", "bbp"]
OUT = [f"보유 {h}일" for h in X.HOLD] + ["+3% 익절·10일", "+3% 익절·20일", "+5% 익절·20일"]; TP = [(.03, 3, 10), (.03, 4, 20), (.05, 4, 20)]; FAM = {"보유형": range(5), "익절형": range(5, 8)}
TIER = [("강한매수", "tier", 1), ("다중신호↑", "tier", 2), ("강한다중", "tier", 3), ("황금신호", "gold", 1)]; WIN = [(1, "당일"), (3, "최근 3거래일"), (5, "최근 5거래일")]
GRP = ["미국 주식", "한국 주식", "일반 ETF", "레버리지", "모두"]; SPLIT = 20210101
P = lambda v, d=0: "—" if v is None or v != v else f"{v * 100:.{d}f}"


class Tab(X.Tab):
    def feat(s, z, bulb, sector):
        o = super().feat(z, bulb, sector); g = z["sig"]; o["rs"], o["ps"], o["bbp"] = g[:, X.J["rs"]], g[:, X.J["ps"]], z["bb"]; return o


def tpnet(D):
    """익절형 수익 3칸. 산 날부터 목표가를 0.1% 넘게 지나면 체결(다음 날부터는 시가가 더 높으면 시가), 아니면 기한 마지막 날 종가."""
    n = len(D.c["tid"]); o = np.full((n, len(TP)), np.nan, np.float32); st = np.flatnonzero(np.r_[True, D.c["tid"][1:] != D.c["tid"][:-1], True])
    for a, b in zip(st[:-1], st[1:]):
        z = D.S[D.names[D.c["tid"][a]]]; i = D.c["i"][a:b]; Op, H = z["O"].astype(float), z["H"].astype(float); cb, cs = X.cost(z); N = len(Op)
        for q, (x, hq, h) in enumerate(TP):
            r = D.y["net"][a:b, hq].astype(float); live = np.isfinite(r); e = i + 1
            for k in range(h + 1):
                m = np.flatnonzero(live & (e + k < N)); 
                if not len(m): break
                j = e[m] + k; t = Op[e[m]] * (1 + x); hit = (H[j] > t * 1.001) & z["tv"][j]; m, j, t = m[hit], j[hit], t[hit]
                r[m] = (np.maximum(Op[j], t) if k else t) * (1 - cs[j]) / (Op[e[m]] * (1 + cb[e[m]])) - 1; live[m] = False
            o[a:b, q] = r
    return o


def yahoo():
    import yfinance as yf
    o = {}
    for t in ("QQQ", "^VXN", "^VIX", "^VIX3M", "^TNX"):
        d = yf.Ticker(t).history(start="2005-06-01", auto_adjust=False)["Close"].dropna(); assert len(d) > 3000, t; o[t] = pd.Series(d.to_numpy(float), index=[int(i.strftime("%Y%m%d")) for i in d.index])
    return o


def opex(days):
    """날짜마다 (월 만기 주, 만기 다음 주, 분기 만기 주). 만기 = 그달 셋째 금요일."""
    o = np.zeros((len(days), 3), bool)
    for k, d in enumerate(days):
        t = date(d // 10000, d // 100 % 100, d % 100)
        for w, j in ((t, 0), (t - timedelta(7), 1)):
            f = w + timedelta(4 - w.weekday())
            if 15 <= f.day <= 21: o[k, j] = True; o[k, 2] |= j == 0 and f.month % 3 == 0
    return o


def market(D, T, Y, cut=None):
    """미국 거래일 달력의 시장·옵션·경제 조건. cut = 그 뒤 자료를 지우고 계산(시험용)."""
    q = Y["QQQ"] if cut is None else Y["QQQ"][Y["QQQ"].index <= cut]; day = q.index.to_numpy(); al = lambda t: Y[t].reindex(day).ffill(limit=3).to_numpy(); c = q.to_numpy(); vx, vi, v3, tn = (al(t) for t in ("^VXN", "^VIX", "^VIX3M", "^TNX")); O = {}
    d = np.r_[0, np.diff(c)]; u = pd.Series(np.maximum(d, 0)).ewm(alpha=1 / 14, adjust=False).mean(); w = pd.Series(np.maximum(-d, 0)).ewm(alpha=1 / 14, adjust=False).mean(); rsi = (100 - 100 / (1 + u / w.replace(0, 1e-12))).to_numpy(); rsi[:30] = 50; qt = T["qt"]
    with np.errstate(invalid="ignore"):
        O["나스닥 강한매수"] = np.array([qt.get(int(x), [0, 0])[0] == 5 for x in day]); O["나스닥 강한다중"] = np.array([qt.get(int(x), [0, 0])[1] > 0 for x in day]); O["QQQ RSI 30 이하(5일 안)"] = X.roll((rsi <= 30).astype(float), 5) > 0
        O["VXN 25↑"], O["VXN 30↑"] = vx >= 25, vx >= 30; O["VXN 꺾임"] = (pd.Series(vx).rolling(5).max().to_numpy() >= 28) & (vx < np.r_[np.nan, vx[:-1]]); O["단기 변동성 > 3개월"] = vi > v3
        O["10년 금리 하락(20일)"], O["10년 금리 상승(20일)"] = tn < np.r_[np.full(20, np.nan), tn[:-20]], tn > np.r_[np.full(20, np.nan), tn[:-20]]
        L = json.load(open(os.path.join(ROOT, "backtest/liquidity.json")))["weekly"]; dd = [int((date.fromisoformat(x) + timedelta(2)).strftime("%Y%m%d")) for x in L["d"]]; nl = np.array([np.nan if x is None else x for x in L["nl"]], float); g = nl - np.r_[np.full(13, np.nan), nl[:-13]]; k = np.searchsorted(dd, day, side="right") - 1; g = np.where(k >= 0, g[np.maximum(k, 0)], np.nan)      # 수요일 값은 목요일 장 뒤 발표 → 금요일부터
        O["순유동성 13주 증가"], O["순유동성 13주 감소"] = g > 0, g < 0
    x = opex(day); O["만기 주"], O["만기 다음 주"], O["분기 만기 주"] = x.T; return day, O


def spread(D):
    """같은 시장 표본 주식 가운데 교차·강한다중 비율(%). 최근 5거래일 안에 강한매수가 없던 종목은 0으로 센다."""
    r = {}
    for m in ("US", "KR"):
        n, a, b = {}, {}, {}
        for z in D.S.values():
            if z["m"] != m or z["kind"] != "주식" or z["watch"]: continue
            for d in z["day"][z["liq"]]: n[d] = n.get(d, 0) + 1
        w = (D.mk == m) & (D.kind == "주식") & ~D.watch; cr = w & (D.c["tier3"] >= 1) & ((D.c["K"] > 0) | (D.c["T"] > 0)); st = w & (D.c["tier1"] == 3)
        for d in D.c["day"][cr]: a[d] = a.get(d, 0) + 1
        for d in D.c["day"][st]: b[d] = b.get(d, 0) + 1
        r[m] = {d: (100 * a.get(d, 0) / k, 100 * b.get(d, 0) / k) if k >= 40 else (np.nan, np.nan) for d, k in n.items()}
    return r


def conds(D, T, Y, cut=None):
    """줄마다 켜졌는지. (바탕 12, 더할 조건 이름 → bool)"""
    c, kr = D.c, D.mk == "KR"; B = {}
    for n, k, v in TIER:
        for w, wn in WIN: B[f"{n} {wn}"] = c[f"{k}{w}"] >= v
    f = lambda k, v: c[k] >= v
    E = {"캔들": f("K", 1), "오늘의 신호": f("T", 1), "서로 다른 둘": f("D", 1), "상승 캔들 모양": f("C", 1), "적중률 60%↑": f("hb15", 60), "적중률 70%↑": f("hb15", 70), "적중률 80%↑": f("hb15", 80), "위험 신호 없음": f("calm", 1), "반등 갈래": f("rs", 2), "눌림 갈래": f("ps", 1.5), "볼밴 하단": c["bbp"] <= 10, "업종 흐름 좋음": c["flow"] == 1, "대형주": f("size", 3),
         "지수 약세": c["lvl"] == 1, "지수 주의 이하": (c["lvl"] >= 1) & (c["lvl"] <= 2), "지수 중립 이상": f("lvl", 3), "지수 강세": f("lvl", 4)}
    day, O = market(D, T, Y, cut); u = np.searchsorted(day, c["day"], side="right") - 1; u = np.where(kr, np.searchsorted(day, c["day"], side="left") - 1, u); ok = u >= 0      # 한국은 그날보다 앞선 미국 장
    for k, v in O.items(): E[k] = np.asarray(v, bool)[np.maximum(u, 0)] & ok
    sp = spread(D); bz = np.array([sp[m].get(d, (np.nan, np.nan)) for m, d in zip(D.mk, c["day"])], float)
    with np.errstate(invalid="ignore"): E["교차 종목 10%↑"], E["교차 종목 15%↑"], E["강한다중 종목 8%↑"] = bz[:, 0] >= 10, bz[:, 0] >= 15, bz[:, 1] >= 8
    return B, {k: np.asarray(v, bool) for k, v in E.items()}


def group(D):
    k, st = D.kind, (D.kind == "주식") & ~D.watch; pool = np.array([str(r).startswith("상위") for r in D.role]); st &= ~pool; o = {"미국 주식": st & (D.mk == "US"), "한국 주식": st & (D.mk == "KR"), "일반 ETF": k == "일반", "레버리지": k == "레버리지"}; o["모두"] = st | (k == "일반"); return o


def ordi(day): return pd.to_datetime(pd.Series(day).astype(str)).to_numpy().astype("datetime64[D]").astype(int)


def stat(D, R, i, q, od, base=None):
    """새로 맞은 첫날 번호 i의 성적 — 신호·하루·사건 단위."""
    r = R[i, q]; ok = np.isfinite(r); i, r = i[ok], r[ok]
    if not len(i): return {"n": 0, "nd": 0, "ne": 0}
    d = od[i]; u, k = np.unique(d, return_inverse=True); m = np.bincount(k, r) / np.bincount(k); e = np.r_[0, np.cumsum(np.diff(u) > 14)]; em = np.bincount(e, m) / np.bincount(e); h = u >= HALF; eh = np.unique(e[h]).size; lo, hi = m[~h], m[h]
    o = {"n": len(i), "win": float((r > 0).mean()), "avg": float(r.mean()), "med": float(np.median(r)), "worst": float(r.min()), "lose": float(r[r <= 0].mean()) if (r <= 0).any() else 0., "nd": len(u), "dwin": float((m > 0).mean()), "davg": float(m.mean()), "ne": len(em), "ewin": float((em > 0).mean()), "eavg": float(em.mean()), "nd1": len(lo), "nd2": len(hi), "dwin1": float((lo > 0).mean()) if len(lo) else np.nan, "dwin2": float((hi > 0).mean()) if len(hi) else np.nan, "ne1": len(em) - eh, "ne2": eh, "tick": len(np.unique(D.c["tid"][i]))}
    if base is not None: b = base[D.c["tid"][i], q]; o["bwin"] = float(np.nanmean(b[:, 0])); o["bavg"] = float(np.nanmean(b[:, 1]))
    return o


HALF = int(ordi([SPLIT])[0])


def wil(w, n, z=1.645): return (w + z * z / 2 / n - z * ((w * (1 - w) + z * z / 4 / n) / n) ** .5) / (1 + z * z / n)


def anyday(D, lo, hi):
    """종목마다 아무 날에나 샀을 때의 (승률, 평균) — 결과 8칸. 같은 기간·같은 비용·같은 익절 규칙."""
    o = np.full((len(D.names), len(OUT), 2), np.nan)
    for tid, t in enumerate(D.names):
        z = D.S[t]; g, w, x = D.pre[t]; i = np.flatnonzero(z["liq"] & (z["day"] >= lo) & (z["day"] <= hi)); i = i[::3]      # 사흘에 하루만 세도 비율은 같다
        if len(i) < 30: continue
        F = type("F", (), {})(); F.c = {"tid": np.full(len(i), tid), "i": i}; F.names = D.names; F.S = D.S; F.y = {"net": w[i]}; r = np.c_[w[i], tpnet(F)]
        with np.errstate(invalid="ignore"): v = np.isfinite(r); n = v.sum(0); o[tid, :, 0] = np.where(n > 20, (r > 0).sum(0) / np.maximum(n, 1), np.nan); o[tid, :, 1] = np.where(n > 20, np.nansum(r, 0) / np.maximum(n, 1), np.nan)
    return o


G = {}


def scan(job):
    """바탕 하나 × 묶음 하나의 모든 조합 — 줄 단위로 먼저 거르고(승률 80%↑·30줄↑), 남은 것만 첫날·하루·사건 단위로 다시 센다."""
    bn, gn = job; D, R, B, E, GR, od = (G[k] for k in ("D", "R", "B", "E", "GR", "od")); rows = np.flatnonzero(B[bn] & GR[gn])
    if len(rows) < 30: return job, 0, []
    pk = lambda m: np.packbits(m); names = [k for k in E if E[k][rows].sum() >= 30]; M = {k: pk(E[k][rows]) for k in names}; F = [np.isfinite(R[rows, q]) for q in range(len(OUT))]; V = [pk(f) for f in F]; W = [pk(f & (np.nan_to_num(R[rows, q], nan=-1) > 0)) for q, f in enumerate(F)]; pc = lambda a: int(np.bitwise_count(a).sum()); full = pk(np.ones(len(rows), bool)); out, seen, tot = [], set(), 0
    def look(cs, m):
        nonlocal tot
        q = [k for k in range(len(OUT)) if (n := pc(m & V[k])) >= 30 and pc(m & W[k]) >= .8 * n]; tot += len(OUT)
        if not q: return
        h = m.tobytes(); 
        if h in seen: return
        seen.add(h); on = np.unpackbits(m, count=len(rows)).astype(bool); mk = np.zeros(len(GR[gn]), bool); mk[rows[on]] = True; i = D.pick(mk)
        for k in q:
            s = stat(D, R, i, k, od)
            if s["nd"] >= 12 and s["win"] >= .8 and s["dwin"] >= .8: out.append((bn, cs, gn, k, s))
    look((), full)
    for a, x in enumerate(names):
        ma = M[x]; look((x,), ma)
        for b in range(a + 1, len(names)):
            mb = ma & M[names[b]]
            if pc(mb) < 30: continue
            look((x, names[b]), mb)
            for c in range(b + 1, len(names)):
                mc = mb & M[names[c]]
                if pc(mc) >= 30: look((x, names[b], names[c]), mc)
    return job, tot, out


def mask(bn, cs, g=None):
    m = G["B"][bn].copy()
    for x in cs: m &= G["E"][x]
    return m if g is None else m & G["GR"][g]


def freq(bn, cs, gn, y0=20220101):
    """지금 관심종목에서 한 해 몇 번(신호), 며칠(날) 켜지나 — 최근 5년. 수익은 보지 않는다."""
    D = G["D"]; k = D.kind; w = D.watch & (D.c["day"] >= y0); g = {"미국 주식": (k == "주식") & (D.mk == "US"), "한국 주식": (k == "주식") & (D.mk == "KR"), "일반 ETF": k == "일반", "레버리지": k == "레버리지", "모두": k != "레버리지"}[gn]; i = D.pick(mask(bn, cs) & w & g); y = (HI_D - pd.Timestamp(str(y0))).days / 365.25; return len(i) / y, len(np.unique(D.c["day"][i])) / y


HI_D = pd.Timestamp("2026-12-24")


def line(s, base=True):
    if not s.get("n"): return "0건"
    return f"신호 {s['n']}건 {P(s['win'])}% · 하루 {s['nd']}일 {P(s['dwin'])}% · 사건 {s['ne']}번 {P(s['ewin'])}% | 평균 {P(s['avg'], 1)}% 중앙 {P(s['med'], 1)} 질 때 {P(s['lose'], 1)} 최악 {P(s['worst'], 1)} | 앞 {s['nd1']}일 {P(s['dwin1'])} 뒤 {s['nd2']}일 {P(s['dwin2'])}" + (f" | 아무 날 승률 {P(s['bwin'])} 평균 {P(s['bavg'], 1)}" if "bwin" in s else "")


REF = [("네 조건 엄격형", "강한매수 최근 3거래일", ("서로 다른 둘", "적중률 70%↑")), ("국장 조합", "강한다중 최근 5거래일", ("캔들", "적중률 60%↑")), ("레버리지 조합", "강한매수 최근 3거래일", ("적중률 70%↑",)), ("지금 황금신호", "황금신호 당일", ())]


def refs(base):
    D, R, od = G["D"], G["R"], G["od"]; o = {}; print("\n■ 지금 황금신호와 교집합 로봇 규칙(참고)")
    for n, b, cs in REF:
        for g in GRP + ["관심종목(참고)"]:
            if (n == "국장 조합" and g != "한국 주식") or (n == "레버리지 조합" and g != "레버리지"): continue
            gm = G["GR"][g] if g in G["GR"] else D.watch; i = D.pick(mask(b, cs) & gm & G["per"])
            for q in range(len(OUT)):
                s = stat(D, R, i, q, od, base); o[f"{n}|{g}|{q}"] = s
                if q in (0, 1, 3, 4, 6): print(f"  {n} · {g} · {OUT[q]}: {line(s)}")
    return o


def explore(a, base):
    t0 = time.time(); jobs = [(b, g) for g in GRP for b in G["B"]]; tot, L = 0, []
    with Pool(a.jobs) as p:
        for j, n, o in p.imap_unordered(scan, jobs): tot += n; L += o
    ok85 = [x for x in L if x[4]["win"] >= .85 and x[4]["dwin"] >= .85]; print(f"\n■ 훑은 칸 {tot:,} · 80%↑(신호일 12일↑) {len(L):,} · 85%↑ {len(ok85):,} · 90%↑ {sum(x[4]['win'] >= .9 and x[4]['dwin'] >= .9 for x in L):,} · {time.time() - t0:.0f}초"); by = {(x[0], x[1], x[2], x[3]): x[4] for x in L}; picks = []; D, R, od = G["D"], G["R"], G["od"]
    for g in GRP:
        for fam, qs in FAM.items():
            Z = [x for x in ok85 if x[2] == g and x[3] in qs]; C = [x for x in Z if x[4]["nd"] >= 20 and min(x[4]["nd1"], x[4]["nd2"]) >= 8 and x[4]["ne"] >= 8 and min(x[4]["ne1"], x[4]["ne2"]) >= 3 and min(x[4]["dwin1"], x[4]["dwin2"]) >= .75 and x[4]["avg"] > 0]; keep = []
            C.sort(key=lambda x: (-round(wil(x[4]["dwin"], x[4]["nd"]), 4), len(x[1]), -x[4]["avg"])); why = [0, 0]
            for x in C:
                loo = [stat(D, R, D.pick(mask(x[0], tuple(c for c in x[1] if c != y), g)), x[3], od) for y in x[1]]
                if any(s["dwin"] < .7 for s in loo): why[0] += 1; continue
                f = freq(x[0], x[1], g)
                if f[0] < (12 if g == "모두" else 6): why[1] += 1; continue
                keep.append((x, f, [round(s["dwin"], 3) for s in loo]))
                if len(keep) >= 5: break
            print(f"\n[{g} · {fam}] 85%↑ {len(Z):,}칸 → 표본·반쪽 기준 통과 {len(C):,}칸 (절벽 {why[0]} · 너무 드묾 {why[1]} 뺌)")
            for k, (x, f, l) in enumerate(keep): print(f"  {'★' if not k else ' '} {x[0]} + {' + '.join(x[1]) or '없음'} · {OUT[x[3]]} | {line(x[4])} | 관심종목 한 해 {f[0]:.0f}건 {f[1]:.0f}일 | 하나씩 빼면 {l}")
            if keep: x, f, l = keep[0]; picks.append({"g": g, "fam": fam, "b": x[0], "cs": list(x[1]), "q": x[3], "found": x[4], "freq": f, "loo": l})
            for x in sorted(Z, key=lambda x: (-x[4]["dwin"], -x[4]["nd"]))[:2]: print(f"    (참고: 승률만 보면) {x[0]} + {' + '.join(x[1])} · {OUT[x[3]]} | {line(x[4])}")
    rng = np.random.default_rng(7); sm = []
    for g in GRP:
        for fam, qs in FAM.items():
            Z = [x for x in ok85 if x[2] == g and x[3] in qs]; Z = [Z[k] for k in rng.permutation(len(Z))[:300]]; sm += [[x[0], list(x[1]), g, x[3], round(x[4]["dwin"], 3), round(x[4]["win"], 3), x[4]["nd"]] for x in Z]
    # 승률 80%↑ 칸이 앞 절반에서 85%↑였을 때 뒤 절반에서는 — 찾기 자료 안에서 미리 보는 '줄어드는 정도'
    H = [x[4] for x in L if x[4]["nd1"] >= 8 and x[4]["nd2"] >= 8 and x[4]["dwin1"] >= .85]; print(f"\n앞(2016~2020)에서 하루 승률 85%↑인 칸 {len(H):,} → 뒤(2021~2026) 하루 승률 가운데 값 {P(np.median([s['dwin2'] for s in H])) if H else '—'}% (단, 합쳐서 80%↑인 칸만 모은 것이라 실제보다 높다)")
    return picks, sm, tot, len(ok85)


def confirm(a, base):
    J = json.load(open(a.confirm)); D, R, od = G["D"], G["R"], G["od"]; o = {"picks": [], "shrink": {}}
    for x in J["picks"]:
        for per, pm in PER.items():
            if x["g"] in ("일반 ETF", "레버리지") and per == "㉮": continue      # 상품은 2015년까지만 확인 자료다
            i = D.pick(mask(x["b"], x["cs"], x["g"]) & pm); s = stat(D, R, i, x["q"], od, base[per]); o["picks"].append({"g": x["g"], "fam": x["fam"], "per": per, "s": s}); print(f"[{x['g']} · {x['fam']} · {per}] {x['b']} + {' + '.join(x['cs'])} · {OUT[x['q']]}\n    찾을 때 신호 {P(x['found']['win'])}% 하루 {P(x['found']['dwin'])}% → {line(s)}")
            if x["g"] == "모두":
                for h in GRP[:3]:
                    if h == "일반 ETF" and per == "㉮": continue
                    print(f"      그중 {h}: {line(stat(D, R, D.pick(mask(x['b'], x['cs'], h) & pm), x['q'], od))}")
    for g in GRP:
        for fam, qs in FAM.items():
            for per, pm in PER.items():
                if g in ("일반 ETF", "레버리지") and per == "㉮": continue
                v = []
                for b, cs, gg, q, dw, w, nd in J["sample"]:
                    if gg != g or q not in qs: continue
                    s = stat(D, R, D.pick(mask(b, cs, g) & pm), q, od, base[per])
                    if s["nd"] >= 8: v.append((dw, s["dwin"], s["win"], s["bwin"], s["avg"], s["bavg"]))
                if len(v) >= 10: v = np.array(v); e = o["shrink"][f"{g}|{fam}|{per}"] = [len(v), *np.nanmedian(v, 0).tolist(), float((v[:, 1] >= .85).mean()), float(((v[:, 1] >= .85) & (v[:, 2] >= .85)).mean())]; print(f"85%↑였던 칸들 {g} · {fam} · {per}: {e[0]}칸 · 찾을 때 하루 승률 {P(e[1])}% → {P(e[2])}% (신호 {P(e[3])}% · 아무 날 {P(e[4])}%) 평균 {P(e[5], 1)}% (아무 날 {P(e[6], 1)}%) · 하루 85%를 지킨 칸 {P(e[7])}%")
    return o


PER = {}


def selftest(D, T, Y):
    """미래 자료 · 익절 손계산 · 만기 주 · 세는 법."""
    z = {"m": "US", "kind": "레버리지", "t": "T", "O": np.array([10., 10, 10, 10.5, 10, 10] + [10.] * 20), "H": np.array([10., 10.2, 10.2, 10.6, 10, 10] + [10.] * 20), "C": np.full(26, 9.9), "tv": np.ones(26, bool), "mult": np.ones(26), "day": np.arange(26), "cap": np.zeros(26)}; F = type("F", (), {})(); F.c = {"tid": np.array([0, 0]), "i": np.array([0, 3])}; F.names = ["T"]; F.S = {"T": z}; F.y = {"net": np.array([[.0, .0, .0, -.011, -.012]] * 2)}; r = tpnet(F); cb, cs = X.cost(z)
    assert abs(r[0, 0] - (10.5 * (1 - cs[3]) / (10 * (1 + cb[1])) - 1)) < 1e-6 and abs(r[1, 0] + .011) < 1e-6 and abs(r[1, 2] + .012) < 1e-6, r      # 사흘째 시가 10.5가 목표 10.3보다 높아 시가 체결 / 못 닿으면 기한 종가
    x = opex([20261218, 20261214, 20261221, 20261211, 20261120, 20260918]); assert x[0].tolist() == [True, False, True] and x[1, 0] and x[2].tolist() == [False, True, False] and not x[3].any() and x[4].tolist() == [True, False, False] and x[5, 2], x
    d1, a = market(D, T, Y); d2, b = market(D, T, Y, 20250630); n = len(d2); assert all(np.array_equal(np.asarray(a[k])[:n], np.asarray(b[k])) for k in a), "뒤 자료가 앞 날짜를 바꿨다"
    R = np.array([[.1], [-.05], [-.2], [.3]]); D2 = type("F", (), {})(); D2.c = {"tid": np.arange(4)}; s = stat(D2, R, np.arange(4), 0, np.array([100, 100, 101, 200])); assert s["nd"] == 3 and abs(s["dwin"] - 2 / 3) < 1e-9 and s["ne"] == 2 and abs(s["ewin"] - .5) < 1e-9, s      # (+2.5%, −20%) 한 사건 → 짐, +30% → 이김
    k = D.pick(mask("강한매수 최근 5거래일", ("캔들",))); t, i = D.c["tid"][k], D.c["i"][k]; assert not ((t[1:] == t[:-1]) & (i[1:] - i[:-1] <= 5)).any()
    print("[시험] 익절 손계산 · 만기 주 · 뒤 자료를 잘라도 같음 · 신호/하루/사건 세기 · 첫날만 세기 통과")


def main():
    ap = argparse.ArgumentParser(); ap.add_argument("--tab", nargs="+", required=True); ap.add_argument("--out"); ap.add_argument("--confirm"); ap.add_argument("--name", default=""); ap.add_argument("--selftest", action="store_true"); ap.add_argument("--jobs", type=int, default=4); a = ap.parse_args(); t0 = time.time(); T = pickle.load(open(a.tab[0], "rb"))
    for f in a.tab[1:]: Z = pickle.load(open(f, "rb")); assert not set(T["S"]) & set(Z["S"]); T["S"].update(Z["S"]); [T["sector"].setdefault(m, {}).setdefault(k, v) for m, s in Z["sector"].items() for k, v in s.items()]
    D = Tab(T); Y = yahoo(); R = np.c_[D.y["net"], tpnet(D)].astype(np.float32); B, E = conds(D, T, Y); fresh = bool(D.fresh); day = D.c["day"]; G.update(D=D, R=R, B=B, E=E, GR=group(D), od=ordi(day), per=np.ones(len(day), bool)); print(f"{a.name} 종목 {len(D.names)} · 줄 {len(day):,} · 바탕 {len(B)} · 더할 조건 {len(E)} · {day.min()}~{day.max()} · 확인용 {fresh} · {time.time() - t0:.0f}초")
    print("조건이 켜진 비율(%)", {k: round(100 * float(v.mean()), 1) for k, v in E.items()}); selftest(D, T, Y)
    if a.selftest: return
    if a.confirm:
        assert fresh, "확인은 새 종목 자료로만"; PER.update({"㉮": day >= 20160101, "㉯": day < 20160101}); base = {"㉮": anyday(D, 20160101, 20991231), "㉯": anyday(D, 0, 20151231)}; o = confirm(a, base); o["ref"] = {}
        for per, pm in PER.items(): print(f"\n── {per}"); G["per"] = pm; o["ref"][per] = refs(base[per])
    else:
        assert not fresh, "찾기는 앞 연구 자료로만"; G["per"] = day >= 20160101; base = anyday(D, 20160101, 20991231); pk, sm, tot, n85 = explore(a, base); D0 = G["D"]
        for x in pk: x["found"] = stat(D0, R, D0.pick(mask(x["b"], x["cs"], x["g"])), x["q"], G["od"], base); print("고른 것", x["g"], x["fam"], x["b"], x["cs"], OUT[x["q"]], line(x["found"]))
        o = {"picks": pk, "sample": sm, "cells": tot, "n85": n85, "ref": refs(base)}
    s = json.dumps(o, ensure_ascii=False, default=lambda v: v.item() if hasattr(v, "item") else str(v), separators=(",", ":")); print(f"\n걸린 시간 {time.time() - t0:.0f}초"); print("@@GW" + base64.b64encode(gzip.compress(s.encode())).decode() + "@@")
    if a.out: os.makedirs(a.out, exist_ok=True); open(os.path.join(a.out, "gw.json"), "w").write(s)


if __name__ == "__main__": main()
