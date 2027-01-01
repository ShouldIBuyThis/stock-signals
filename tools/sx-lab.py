#!/usr/bin/env python3
"""손절 추가 연구 — 사건 만들기(읽기 전용). 기준: docs/2027-01-01-stop2-prereg.md

신호·비용·손절선은 앞 연구 tools/xs-lab.py 그대로다. 새로 더한 것: 배당, 거래량 붕괴 규칙, 종목군(대리 기준), 닿은 날·깨진 날 관찰.
사용: 배당   python tools/sx-lab.py --div --tab a/tab.pkl b/tab.pkl --out DIR
      뽑기   python tools/sx-lab.py --build --tab a/tab.pkl b/tab.pkl --vols vol.pkl --divs DIR/div.pkl --out DIR
      시험   python tools/sx-lab.py --selftest
"""
import argparse
import importlib.util
import multiprocessing as mp
import os
import pickle
import sys
import time

import numpy as np
import pandas as pd

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
_s = importlib.util.spec_from_file_location("xsl", os.path.join(ROOT, "tools/xs-lab.py"))
L = importlib.util.module_from_spec(_s); sys.modules["xsl"] = L; _s.loader.exec_module(L); X = L.X

GN = ["미국 우량", "미국 성장", "한국 우량", "한국 성장", "일반 ETF", "레버리지", "그 밖"]
HS = (20, 60, 252)
TAX = {"US": .15, "KR": .154}
MAIN = ["지지선 종가", "지지선 3일", "매물대 종가", "거래량 지지선", "거래량 매물대", "두 단계", "두 단계+안전선", "반씩"]
BASE = ["지금 규칙", "손절 없음"]
# 이웃 값: 여유 폭(m) · 거래량 배수(v) · 기다림(w)
NB = {"지지선 종가": "m", "지지선 3일": "mw", "매물대 종가": "m", "거래량 지지선": "mvw", "거래량 매물대": "mvw",
      "두 단계": "mv", "두 단계+안전선": "mv", "반씩": "mw"}
NV = {"m": (("m.25", .25), ("m1", 1.)), "v": (("v1.25", 1.25), ("v2", 2.)), "w": (("w2", 2), ("w4", 4))}
SEE = [f"{a} {b}" for a in ("20일 선", "매물대", "3배") for b in ("장중", "종가", "1일", "2일", "3일")]
FAIL = {"FRCB": ("퍼스트리퍼블릭은행", 20230501), "SBNYL": ("시그니처은행 우선주", 20230312), "BIGGQ": ("빅로츠", 20240909)}
ordn = lambda d: pd.to_datetime(np.asarray(d).astype(str)).to_numpy().astype("datetime64[D]").astype(int)


# ══ 파는 법 ══
def simx(W, L1, hold, wait=None, vol=None, L2=None, safe=None, half=False):
    """종가로 깨지면 다음 날 시가에 판다.

    wait  깨진 뒤 그만큼 기다려도 종가가 L1 위로 못 돌아오면 판다(0이면 바로)
    vol   깨진 첫날 거래량이 직전 20일 평균의 vol배 이상이면 바로 판다
    L2    종가가 더 아래 선을 깨면 바로 판다        safe  (감지가, 지정가) 장중 안전선
    half  처음 깨진 다음 날 반을 먼저 판다
    돌려주는 값: 받은 돈 합, 마지막 판 날, 반 판 날, 반 판 돈, 방법(0 기간 끝 · 1 종가 손절 · 2 안전선), 시가에 팔았나, 팔기로 한 날
    """
    o, h, l, c, tv, tk, dn, vr = (W[k] for k in ("o", "h", "l", "c", "tv", "tk", "dn", "vr")); n = len(o)
    left, got, day, how = np.ones(n), np.zeros(n), np.full(n, -1), np.zeros(n, int); opn = np.zeros(n, bool)
    hd, hp, be, gd, on = np.full(n, -1), np.zeros(n), np.full(n, -1), np.full(n, -1), np.full(n, -1)
    live, go, gh, dump = np.ones(n, bool), np.zeros(n, bool), np.zeros(n, bool), np.zeros(n, bool)

    def out(m, px, d, k, at_open):
        nonlocal got, left, live
        got = np.where(m, got + left * px, got); day[m] = d; how[m] = k; opn[m] = at_open; left = np.where(m, 0, left); live = live & ~m

    for d in range(hold + 2):
        if not live.any(): break
        T = live & tv[:, d]
        out(T & go, o[:, d], d, 1, True); out(T & dump & live, o[:, d], d, 2, True); T &= live
        if half:
            m = T & gh & (left == 1); hp = np.where(m, .5 * o[:, d], hp); got = np.where(m, got + .5 * o[:, d], got); left = np.where(m, .5, left); hd[m] = d; gh &= ~m
        if d > hold: out(T, o[:, d], d, 0, True); continue
        if safe is not None:                                   # 앞 연구 simstop과 같은 장중 지정가 손절
            tr, st = safe; w = T & (on >= 0); a = w & (o[:, d] >= st); out(a, o[:, d], d, 2, True); b = w & ~a & (h[:, d] >= st + tk * .999); out(b, st, d, 2, False); dump |= w & ~a & ~b & (d - on >= 3)
            f = T & (on < 0); g = f & (o[:, d] <= tr); a = g & (o[:, d] >= st); out(a, o[:, d], d, 2, True); r = g & ~a; on[r] = d; out(r & (h[:, d] >= st + tk * .999), st, d, 2, False); out(f & ~g & (l[:, d] <= tr), st, d, 2, False); T &= live
        if d == hold: out(T & ~dn[:, d] & ~dump, c[:, d], d, 0, False); continue
        u = T & (c[:, d] < L1); be = np.where(T & ~u, -1, be); first = u & (be < 0); be = np.where(first, d, be); s = np.zeros(n, bool)
        if wait is not None: s |= live & (be >= 0) & (d - be >= wait)
        if vol is not None: s |= first & (vr[:, d] >= vol)
        if L2 is not None: s |= T & (c[:, d] < L2)
        gd = np.where(s & ~go & live, d, gd); go |= s & live
        if half: gh |= first & live & (left == 1) & ~go
    return got, day, hd, hp, how, opn, gd


# ══ 배당 ══
def dividends(tabs, out):
    """배당락일과 '전날 종가 대비 비율'만 받는다. 수정주가와 맞는지 종목마다 대조한다."""
    import yfinance as yf
    S, *_ = L.load(tabs); names = sorted(S); R, big, chk, done = {}, [], [], set(); t0 = time.time(); todo = [names[a:a + 50] for a in range(0, len(names), 50)]
    for turn in (1, 2):
        for b in todo:
            try: D = yf.download(b, start="2004-06-01", auto_adjust=False, actions=True, progress=False, threads=8, group_by="ticker")
            except Exception as e: print("묶음 실패", type(e).__name__, str(e)[:80]); continue
            for t in b:
                try: x = (D[t] if len(b) > 1 else D).dropna(subset=["Close"])
                except Exception: continue
                if len(x) < 100: continue
                done.add(t); c, v = x["Close"].to_numpy(float), x["Dividends"].fillna(0).to_numpy(float); pc = np.r_[np.nan, c[:-1]]; j = np.flatnonzero((v > 0) & (pc > 0)); y = v[j] / pc[j]; d = np.array([int(k.strftime("%Y%m%d")) for k in x.index[j]], np.int64)
                big += [(t, int(a), round(float(q), 3)) for a, q in zip(d[y > .25], y[y > .25])]; R[t] = (d[y <= .25], y[y <= .25])
                if "Adj Close" in x and len(x) > 300:          # 우리 방식의 배당 포함 수익 = 야후 수정주가 수익인가
                    a = x["Adj Close"].to_numpy(float); q = np.zeros(len(c)); q[j] = y; mine = -np.log(1 - q[1:]).sum() + np.log(c[-1] / c[0]); chk.append(mine - np.log(a[-1] / a[0]) if a[0] > 0 else np.nan)
            time.sleep(.3)
        miss = [t for t in names if t not in done]; todo = [miss[a:a + 50] for a in range(0, len(miss), 50)]; print(f"{turn}차: 받음 {len(done)}/{len(names)} · {time.time() - t0:.0f}초", flush=True)
        if not miss: break
    F = {}
    for t in FAIL:
        x = yf.download(t, start="2018-01-01", auto_adjust=False, progress=False)
        if len(x): x.columns = [k[0] if isinstance(k, tuple) else k for k in x.columns]; F[t] = {"day": np.array([int(k.strftime("%Y%m%d")) for k in x.index]), **{k: x[n].to_numpy(float) for k, n in zip("OHLCV", ("Open", "High", "Low", "Close", "Volume"))}}
    q = np.abs(np.array(chk)); q = q[np.isfinite(q)]; print("배당 있는 종목", sum(len(v[0]) > 0 for v in R.values()), "· 25% 넘어 뺀 배당", len(big), big[:12]); print(f"수정주가와 대조: {len(q)}종목 가운데 차이 1% 안 {np.mean(q < .01):.3f} · 3% 안 {np.mean(q < .03):.3f}"); print("못 받음", len(miss), miss[:10], "· 망한 종목 사례", {t: (int(v["day"][0]), int(v["day"][-1]), len(v["day"])) for t, v in F.items()})
    pickle.dump({"div": R, "fail": F}, open(os.path.join(out, "div.pkl"), "wb"), protocol=4)


def group(z, f, med, dv):
    """신호일에 알 수 있던 값으로 나눈 대리 종목군."""
    day, C = z["day"], z["C"].astype(float); n = len(day)
    if z["kind"] != "주식": return np.full(n, 5 if z["kind"] == "레버리지" else 4)
    kr = z["m"] == "KR"; pc = np.r_[np.nan, C[:-1]]
    with np.errstate(all="ignore"): vol = pd.Series(np.log(C / pc)).rolling(252, min_periods=200).std().to_numpy()
    md = np.array([med.get(int(y), np.nan) for y in day // 100]); x = ordn(day); d, y = dv; j = np.searchsorted(day, d); k = (j > 0) & (j < n); k[k] &= day[j[k]] == d[k]; j, y = j[k], y[k]
    kn = x[j] + (90 if kr else 0); cs = np.r_[0, np.cumsum(y * C[j - 1])]; S = lambda a, b: cs[np.searchsorted(kn, b, side="right")] - cs[np.searchsorted(kn, a, side="right")]; sl = 60 if kr else 0
    pay = np.ones(n, bool)
    for q in range(3): pay &= S(x - 365 * (q + 1) - sl, x - 365 * q) > 0
    ttm = S(x - 365, x) / C; ok = np.isfinite(vol) & np.isfinite(md)
    return np.where(ok & (f["size"] == 3) & (vol <= md) & pay, 2 * kr, np.where(ok & (f["size"] >= 2) & (vol > md) & (ttm < .01), 2 * kr + 1, 6))


# ══ 종목 하나 ══
G = {}


def paths(z, e, M, V):
    O, H, Lo, C = (z[k].astype(float) for k in "OHLC"); n = len(C); tv = z["tv"]; pc = np.r_[np.nan, C[:-1]]; lm = X.limit(z); j = np.minimum(e[:, None] + np.arange(M), n - 1); inb = (e[:, None] + np.arange(M)) < n
    with np.errstate(all="ignore"): dn = np.nan_to_num((C <= pc * (1 - lm)).astype(float)).astype(bool)
    if V is None: vr = np.full(n, np.nan)
    else:
        a = pd.Series(np.where(V > 0, V, np.nan)).shift(1).rolling(20, min_periods=15).mean().to_numpy()
        with np.errstate(all="ignore"): vr = V / a
    tk = L.P.tick(z); return {"o": O[j], "h": H[j], "l": Lo[j], "c": C[j], "tv": tv[j] & inb, "tk": tk[e], "dn": dn[j], "vr": np.nan_to_num(vr[j], nan=0.)}, j, inb, np.isfinite(vr)


def rules(W, buy, atr, l20, zn, gp, holds, call, full=True):
    """방식마다 call(이름, 보유 한도, simx 꼴 결과, 손절 폭)을 부른다."""
    t0 = buy - 1.5 * atr; zl = np.where(np.isfinite(zn), zn, l20); fix = lambda v: np.where(np.isfinite(v) & (v < buy), v, t0)
    touch = lambda tr, hh: (lambda a: (a[0], a[1], np.full(len(buy), -1), np.zeros(len(buy)), np.where((a[2] >= 1) & (a[2] <= 3), 1, 0), np.isin(a[2], (1, 3)) & False, np.full(len(buy), -1)))(L.simstop(W, tr, np.maximum(tr - gp * atr, 1e-6), hh))
    tw = lambda tr: (buy - np.maximum(tr - gp * atr, 1e-6)) / buy

    def two(m): a = fix(l20 - m * atr); b = np.where(np.isfinite(zn), zn - m * atr, np.inf); return a, np.minimum(np.minimum(b, buy - 3 * atr), a)
    sf = (np.maximum(buy - 4 * atr, 2e-6), np.maximum(buy - (4 + gp) * atr, 1e-6))

    def one(k, hh, m=.5, v=1.5, w=3):
        a = fix((zl if "매물대" in k else l20) - m * atr); wd = (buy - a) / buy
        if k in ("지지선 종가", "매물대 종가"): return simx(W, a, hh, 0), wd
        if k == "지지선 3일": return simx(W, a, hh, w), wd
        if k.startswith("거래량"): return simx(W, a, hh, w, v), wd
        a, b = two(m); wd = (buy - (a + b) / 2) / buy
        if k == "반씩": return simx(W, a, hh, w, None, b, None, True), wd
        return simx(W, a, hh, None, v, b, sf if "안전선" in k else None), wd
    for hh in holds:
        call("지금 규칙", hh, touch(t0, hh), tw(t0)); call("손절 없음", hh, simx(W, np.full(len(buy), -1.), hh), np.minimum((3 + gp) * atr / buy, 1))
        for k in MAIN:
            call(k, hh, *one(k, hh))
            if full:
                for q in NB[k]:
                    for s, x in NV[q]: call(f"{k}|{s}", hh, *one(k, hh, **{q: x}))
        if full:
            for nm, ln in (("20일 선", l20 - .5 * atr), ("매물대", zl - .5 * atr), ("3배", buy - 3 * atr)):
                a = fix(ln); call(nm + " 장중", hh, touch(a, hh), tw(a))
                for s, w in (("종가", 0), ("1일", 1), ("2일", 2), ("3일", 3)): call(f"{nm} {s}", hh, simx(W, a, hh, w), (buy - a) / buy)


def one(t):
    z = G["S"][t]; n = len(z["day"])
    if n < 300: return None
    f = X.Tab.feat(G["tab"][z["_t"]], z, G["bulb"][z["_t"]], {}); tier, gold = f["tier1"], f["gold1"] > 0; top = np.where(gold, 4, np.clip(tier, 0, 3)).astype(int); A = X.newon(top > 0) & f["el"]; day = z["day"]; O, H, Lo, C = (z[k].astype(float) for k in "OHLC"); cb, cs = X.cost(z); cb, cs = (np.broadcast_to(v, n).astype(float) for v in (cb, cs)); bad = np.cumsum(z["bad"]); pc = np.r_[np.nan, C[:-1]]; lm = X.limit(z); mk = z["m"]
    with np.errstate(all="ignore"): can = z["tv"] & (O > 0) & ~(O >= pc * (1 + lm))
    dv = G["div"].get(t, (np.zeros(0, int), np.zeros(0))); g = group(z, f, G["med"][mk], dv)
    i = np.flatnonzero(A & (day >= 20080101)); i = i[(i >= 120) & (i + 22 < n)]; i = i[can[i + 1]]; i = i[(bad[np.minimum(i + 21, n - 1)] - bad[np.maximum(i - 20, 0)]) == 0]
    if not len(i): return None
    V = None
    if t in G["vol"]:
        vd, vv = G["vol"][t]; k = np.minimum(np.searchsorted(vd, day), len(vd) - 1); V = np.where(vd[k] == day, vv[k], 0).astype(float)
    atr, l20, _, _, _, zn = L.levels(z, i, V); q = np.isfinite(atr) & (atr > 0); i, atr, l20, zn = i[q], atr[q], l20[q], zn[q]
    if not len(i): return None
    e = i + 1; M = 256; W, j, inb, vok = paths(z, e, M, V); buy = O[e]; r = np.arange(len(i)); gp = L.GAP[z["kind"]]; ix = G["ix"][mk]; tx = 1 - TAX[mk]
    full = {hh: (e + hh + 1 < n) & ((bad[np.minimum(e + hh + 1, n - 1)] - bad[i]) == 0) for hh in HS}
    # 배당: 산 날 다음부터의 배당락을 쌓은 값(주당)
    dd = np.zeros(n); q = np.searchsorted(day, dv[0]); k = (q > 0) & (q < n); k[k] &= day[q[k]] == dv[0][k]; np.add.at(dd, q[k], dv[1][k] * C[q[k] - 1]); cdv = np.cumsum(np.where(inb & (np.arange(M) > 0), dd[j], 0), 1)
    a0 = np.searchsorted(ix["day"], day[e]); okx = (a0 < len(ix["day"])); a0 = np.minimum(a0, len(ix["day"]) - 1); okx &= ix["day"][a0] == day[e]; icd = G["icd"][mk]
    D = {"day": day[i], "eday": day[e], "g": g[i], "grade": top[i], "e": e, "buy": buy, "cb": cb[e], "atr": atr / buy, "l20": l20 / buy, "zn": zn / buy, "vok": vok[i], "cap": z["cap"][i] if np.ndim(z["cap"]) else np.full(len(i), np.nan)}

    def put(name, hh, a, wd):
        got, d, hd, hp, how, opn, gd = a; ok = full[hh] & (d >= 0); s = np.minimum(e + np.maximum(d, 0), n - 1); s2 = np.minimum(e + np.maximum(hd, 0), n - 1)
        v = ((got - hp) * (1 - cs[s]) + hp * (1 - cs[s2])) / buy / (1 + cb[e]) - 1; y = (np.where(hd >= 0, .5, 1) * cdv[r, np.maximum(d, 0)] + np.where(hd >= 0, .5, 0) * cdv[r, np.maximum(hd, 0)]) * tx / buy / (1 + cb[e])
        D[f"r|{name}|{hh}"] = np.where(ok, v, np.nan).astype(np.float32); D[f"y|{name}|{hh}"] = np.where(ok, y, np.nan).astype(np.float32); D[f"w|{name}|{hh}"] = wd.astype(np.float32)
        if "|" in name: return
        b = np.searchsorted(ix["day"], day[s], side="right") - 1; ip = np.where(opn & (ix["day"][b] == day[s]), ix["O"][b], ix["C"][b]); iw = ix["O"][a0] * (1 + X.IXC) / (1 - X.IXC)
        D[f"x|{name}|{hh}"] = np.where(ok & okx, (ip + (icd[b] - icd[a0]) * tx) / iw - 1, np.nan).astype(np.float32); D[f"x0|{name}|{hh}"] = np.where(ok & okx, ip / iw - 1, np.nan).astype(np.float32)
        D[f"a|{name}|{hh}"] = np.where((d >= 0) & ((bad[s] - bad[i]) == 0), 1 + v + y, np.nan).astype(np.float32)          # 계좌용: 기간을 다 못 채운 최근 신호도 남긴다
        D[f"q|{name}|{hh}"] = np.where(ok & (gd >= 0) & (how == 1), W["o"][r, np.maximum(d, 0)] / W["c"][r, np.maximum(gd, 0)] - 1, np.nan).astype(np.float32); D[f"d|{name}|{hh}"] = d.astype(np.int16); D[f"k|{name}|{hh}"] = how.astype(np.int8); D[f"g|{name}|{hh}"] = gd.astype(np.int16)
        if name == "반씩": D[f"hd|{name}|{hh}"] = hd.astype(np.int16); D[f"hv|{name}|{hh}"] = (hp * (1 - cs[s2]) / buy / (1 + cb[e])).astype(np.float32)
    rules(W, buy, atr, l20, zn, gp, HS, put); T = np.arange(M)[None]
    halt = (~W["tv"]) & inb; D["halt60"] = halt[:, 1:61].sum(1).astype(np.int16); D["halt252"] = halt[:, 1:253].sum(1).astype(np.int16); last = np.minimum(e + 253, n - 1); D["aok"] = (bad[last] - bad[i]) == 0
    # 닿은 날 · 깨진 날 (산 뒤 60거래일 안 처음)
    R = []; zl = np.where(np.isfinite(zn), zn, np.nan); full81 = (e + 82 < n) & ((bad[np.minimum(e + 82, n - 1)] - bad[i]) == 0)
    for li, v in enumerate((l20 - .5 * atr, zl - .5 * atr)):
        q = full81 & okx & np.isfinite(v) & (v < buy); hit = (W["l"] < v[:, None]) & W["tv"] & (T < 60) & q[:, None]; d = np.where(hit.any(1), hit.argmax(1), -1); m = np.flatnonzero(d >= 0)
        if not len(m): continue
        dm, lv, a = d[m], v[m], e[m] + d[m]; c, tv = W["c"], W["tv"]; br = c[m, dm] < lv; above = np.stack([(c[m, dm + k] >= lv) & tv[m, dm + k] for k in (1, 2, 3)], 1); rec = np.stack([above[:, :k].any(1) for k in (1, 2, 3)], 1); blw = np.stack([(c[m, dm + k] < lv) & tv[m, dm + k] for k in (1, 2, 3)], 1).any(1); b = np.searchsorted(ix["day"], day[a]); b = np.minimum(b, len(ix["day"]) - 22); same = ix["day"][b] == day[a]; good = W["tv"][m, dm + 1]
        F = [C[a + 1 + k - 1] / O[a + 1] - 1 for k in (1, 3, 5, 10, 20)]; I = [ix["C"][np.minimum(b + k, len(ix["C"]) - 1)] / ix["O"][np.minimum(b + 1, len(ix["O"]) - 1)] - 1 for k in (1, 3, 5, 10, 20)]
        K = good & same; R.append(np.c_[day[a], g[i[m]], np.full(len(m), li), br, np.where(vok[a], W["vr"][m, dm], np.nan), ix["C"][b] / ix["C"][np.maximum(b - 1, 0)] - 1, rec, blw, (lv - c[m, dm]) / atr[m], np.stack(F, 1), np.stack(I, 1)][K])
    return t, D, np.concatenate(R).astype(np.float64) if R else None


def idxdiv(ix, div):
    """지수 ETF의 배당을 지수 값 단위로 쌓은 것."""
    R = {}
    for m, k in L.IDX.items():
        z = ix[m]; C = z["C"].astype(float); d, y = div[k]; a = np.zeros(len(C)); q = np.searchsorted(z["day"], d); g = (q > 0) & (q < len(C)); g[g] &= z["day"][q[g]] == d[g]; np.add.at(a, q[g], y[g] * C[q[g] - 1]); R[m] = np.cumsum(a)
    return R


def build(tabs, vols, divs, out, jobs=4):
    S, tab, bulb, ix = L.load(tabs); G.update(S=S, tab=tab, bulb=bulb, ix=ix, med=L.month_med(S), vol=vols, div=divs["div"], icd=idxdiv(ix, divs["div"])); t0 = time.time(); R, B = [], []; names = sorted(S)
    print("종목", len(S), "· 배당 있음", sum(len(G["div"].get(t, ((),))[0]) > 0 for t in S), "· 지수 배당", {m: int((np.diff(v) > 0).sum()) for m, v in G["icd"].items()}, flush=True)
    with mp.get_context("fork").Pool(jobs) as p:
        for c, a in enumerate(p.imap_unordered(one, names, chunksize=8)):
            if a is None: continue
            R.append((a[0], a[1]))
            if a[2] is not None: B.append(a[2])
            if c % 800 == 0: print(" ", c, round(time.time() - t0), "초", flush=True)
    R.sort(key=lambda v: v[0]); E = {k: np.concatenate([d[k] for _, d in R]) for k in R[0][1]}; E["tid"] = np.concatenate([np.full(len(d["day"]), a, np.int32) for a, (_, d) in enumerate(R)]); E["names"] = [t for t, _ in R]
    pickle.dump({"E": E, "B": np.concatenate(B)}, open(os.path.join(out, "sx.pkl"), "wb"), protocol=4); print("신호", len(E["day"]), "종목", len(R), {GN[a]: int((E["g"] == a).sum()) for a in range(7)}, "· 걸린 날", sum(len(b) for b in B), round(time.time() - t0), "초")
    same(E["names"])
    for t in ("SPY", "069500.KS"):                             # 지수를 지수로 견주면 비용 차이만 남아야 한다
        if t in E["names"]:
            q = E["tid"] == E["names"].index(t)
            for hh in HS: d = (E[f"r|손절 없음|{hh}"] + E[f"y|손절 없음|{hh}"] - E[f"x|손절 없음|{hh}"])[q]; d = d[np.isfinite(d)]; print("  지수끼리 차이", t, hh, len(d), np.round([d.min(), d.max()], 4) if len(d) else "")


def same(names, k=90):
    """앞 연구 도구와 겹치는 방식은 배당을 빼면 같은 값이어야 한다."""
    L.G.update(S=G["S"], tab=G["tab"], bulb=G["bulb"], ix=G["ix"], med=G["med"], vol=G["vol"]); M = {"지금 규칙": "S0", "20일 선 장중": "S1", "매물대 장중": "S5", "3배 장중": "S6", "지지선 종가": "S7", "지지선 3일": "S8", "손절 없음": "S9"}; c = {a: [0, 0, 0.] for a in M}
    for t in names[::max(1, len(names) // k)]:
        a, b = L.one(t), one(t)
        if a is None or b is None or "ev" not in a[1]: continue
        a, b = a[1]["ev"], b[1]; u, v = (pd.Series(np.arange(len(x["day"])), index=x["day"]) for x in (a, b)); d = u.index.intersection(v.index); i, j = u[d].to_numpy(), v[d].to_numpy()
        for p, q in M.items():
            for hh in (20, 60):
                x, y = a[f"r|{q}|{hh}"][i], b[f"r|{p}|{hh}"][j]; w = np.isfinite(x) & np.isfinite(y); c[p][0] += int(w.sum()); c[p][1] += int((np.abs(x[w] - y[w]) < 1e-5).sum()); c[p][2] = max(c[p][2], float(np.abs(x[w] - y[w]).max(initial=0)))
    print("앞 연구와 같은 값", {p: f"{v[1]}/{v[0]} (가장 큰 차이 {v[2]:.1e})" for p, v in c.items()}, flush=True)


# ══ 시험 ══
def selftest():
    bad = 0

    def ok(n, a, b, t=1e-9):
        nonlocal bad; c = np.allclose(a, b, atol=t); bad += not c; print("통과" if c else "실패", n, "" if c else (a, b))
    F = [(100, 101, 99, 100)] * 10; lo = lambda c: (c + 1, c + 2, c - 1, c); v = lambda *a: np.array(a, float)

    def mk(rows, vr=None): W = L.mk(rows); W["vr"] = np.ones_like(W["o"]); W["vr"][0, :len(vr or [])] = vr or []; return W
    s = lambda a: (a[0][0], a[1][0], a[4][0])
    ok("장중만 닿음 → 계속 보유", s(simx(mk([F[0], (100, 101, 90, 96)] + F), v(95), 5, 0)), (100, 5, 0)); ok("종가로 깨짐 → 다음 날 시가", s(simx(mk([F[0], lo(94), (93, 95, 92, 94)] + F), v(95), 5, 0)), (93, 2, 1))
    for w, rows, want in ((1, [F[0], lo(94), lo(96)], (100, 6, 0)), (1, [F[0], lo(94), lo(94), (91, 92, 90, 91)], (91, 3, 1)), (2, [F[0], lo(94), lo(94), lo(96)], (100, 6, 0)), (3, [F[0]] + [lo(94)] * 3 + [lo(96)], (100, 6, 0)), (3, [F[0]] + [lo(94)] * 4 + [(90, 96, 90, 96)], (90, 5, 1))): ok(f"{w}일 기다림 · 이탈 {sum(r[3] < 95 for r in rows[1:])}일", s(simx(mk(rows + F), v(95), 6, w)), want)
    ok("거래량 붙은 붕괴 → 기다리지 않음", s(simx(mk([F[0], lo(94), (92, 97, 91, 96)] + F, [1, 1.6]), v(95), 6, 3, 1.5)), (92, 2, 1)); ok("거래량 적은 붕괴 → 기다려서 회복", s(simx(mk([F[0], lo(94), (92, 97, 91, 96)] + F, [1, 1.4]), v(95), 6, 3, 1.5)), (100, 6, 0)); ok("깨진 첫날 거래량만 본다", s(simx(mk([F[0], lo(94), lo(94), lo(96)] + F, [1, 1, 3]), v(95), 6, 3, 1.5)), (100, 6, 0))
    ok("두 단계: 거래량 없는 이탈은 버팀", s(simx(mk([F[0]] + [lo(94)] * 5 + F), v(95), 6, None, 1.5, v(90))), (100, 6, 0)); ok("두 단계: 아래 선을 깨면 팖", s(simx(mk([F[0], lo(94), lo(89), (88, 89, 87, 88)] + F), v(95), 6, None, 1.5, v(90))), (88, 3, 1))
    sf = (v(85), v(84)); ok("안전선 장중 도달 → 지정가", s(simx(mk([F[0], (92, 93, 84.5, 91)] + F), v(95), 6, None, 1.5, v(90), sf)), (84, 1, 2)); ok("안전선 아래로 갭 → 회복하면 지정가", s(simx(mk([F[0], (80, 82, 79, 81), (83, 86, 82, 85)] + F), v(75), 6, None, 1.5, v(70), sf)), (84, 2, 2))
    a = simx(mk([F[0], lo(94), (93, 97, 92, 96)] + F), v(95), 6, 3, None, v(90), None, True); ok("반 팔고 회복 → 나머지는 끝까지", (a[0][0], a[1][0], a[2][0], a[3][0]), (.5 * 93 + 50, 6, 2, 46.5)); a = simx(mk([F[0]] + [lo(94)] * 4 + [(88, 89, 87, 88)] + F), v(95), 7, 3, None, v(80), None, True); ok("반 팔고 못 돌아옴 → 나머지 정리", (a[0][0], a[1][0], a[2][0]), (.5 * 95 + 44, 5, 2)); a = simx(mk([F[0], lo(85), (84, 86, 83, 85)] + F), v(95), 7, 3, None, v(90), None, True); ok("첫날 아래 선까지 깨면 한 번에", (a[0][0], a[1][0], a[2][0]), (84, 2, -1))
    w = mk([F[0], lo(94), lo(80), lo(80), (70, 71, 69, 70)] + F); w["tv"][0, 2:4] = False; a = simx(w, v(95), 7, 0); ok("팔기로 한 날 거래정지 → 재개된 날 시가", (a[0][0], a[1][0], a[6][0]), (70, 4, 1))
    r = np.random.default_rng(2); n = 400; c = 100 * np.exp(np.cumsum(r.normal(0, .03, (n, 90)), 1)); o = c * np.exp(r.normal(0, .01, c.shape)); W = {"o": o, "h": np.maximum(o, c) * 1.01, "l": np.minimum(o, c) * .99, "c": c, "tv": r.random(c.shape) > .03, "tk": np.full(n, .01), "dn": r.random(c.shape) < .01, "vr": r.lognormal(0, .5, c.shape)}; b = o[:, 0]
    for nm, q in (("바로", 0), ("3일", 3)): a, g = simx(W, b * .94, 60, q), L.simclose(W, b * .94, 60, q); ok(f"앞 연구 함수와 같음({nm})", np.r_[a[0], a[1]], np.r_[g[0], g[1]])
    a, g = simx(W, np.full(n, -1.), 60), L.simclose(W, np.full(n, -1.), 60); ok("앞 연구 함수와 같음(손절 없음)", np.r_[a[0], a[1]], np.r_[g[0], g[1]]); a, g = simx(W, np.full(n, -1.), 60, safe=(b * .9, b * .89)), L.simstop(W, b * .9, b * .89, 60); ok("안전선만 = 앞 연구 장중 손절", np.r_[a[0], a[1]], np.r_[g[0], g[1]])
    # 배당 · 종목군 · 미래 자료
    day = np.array([int(x.strftime("%Y%m%d")) for x in pd.bdate_range("2010-01-04", periods=1600)]); C = 100 * np.exp(np.cumsum(r.normal(0, .01, 1600))); z = {"t": "X", "m": "US", "kind": "주식", "day": day, "O": C, "H": C * 1.01, "L": C * .99, "C": C}; med = {int(y): .02 for y in np.unique(day // 100)}; ex = day[60::63]; f = {"size": np.full(1600, 3)}; g = group(z, f, med, (ex, np.full(len(ex), .005))); ok("3년 배당·큰 회사·잔잔함 → 우량", np.mean(g[1000:] == 0), 1); first = int(np.argmax(g == 0)); ok("첫 배당 730일 뒤부터 '3년 해마다'가 찬다", ordn(day[first:first + 1])[0] - ordn(ex[:1])[0] in range(730, 735), True); ok("그 전에는 우량이 아님", (g[300:first] == 0).any(), False); ok("배당 없고 흔들리면 성장", np.mean(group(z, f, {k: .005 for k in med}, (np.zeros(0, int), np.zeros(0)))[300:] == 1), 1)
    a = group(z, f, med, (ex[ex <= day[1200]], np.full((ex <= day[1200]).sum(), .005))); ok("그날 뒤의 배당을 지워도 그날 구분은 같음", a[:1201], g[:1201]); ok("한국은 배당을 석 달 뒤에야 안다", group({**z, "m": "KR"}, f, med, (ex[:1], np.array([.05])))[60:120].max() <= 6, True); print("실패", bad); return bad


if __name__ == "__main__":
    ap = argparse.ArgumentParser(); ap.add_argument("--selftest", action="store_true"); ap.add_argument("--div", action="store_true"); ap.add_argument("--build", action="store_true"); ap.add_argument("--tab", nargs="+"); ap.add_argument("--vols"); ap.add_argument("--divs"); ap.add_argument("--out", default="/tmp/sx"); a = ap.parse_args(); os.makedirs(a.out, exist_ok=True)
    if a.selftest: sys.exit(1 if selftest() else 0)
    if a.div: dividends(a.tab, a.out)
    if a.build: build(a.tab, pickle.load(open(a.vols, "rb")), pickle.load(open(a.divs, "rb")), a.out)
