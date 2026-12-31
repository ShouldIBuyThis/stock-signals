#!/usr/bin/env python3
"""모의주문 2단계 — 일봉으로 채점한 결과가 5분봉으로 봐도 같은가(읽기 전용 · CI 전용). 기준: docs/2026-12-31-paper-order-prereg.md §5

같은 신호·같은 지정가·같은 파는 법(E1, 손절 간격 0.25배)을 두 번 채점해 몇 %가 같은지만 본다. 조합을 고르는 데 쓰지 않는다.
같은 5분봉 안에서 손절과 익절이 겹치면 '판정 불가'로 둔다. 국장 5분봉은 15:00 이후가 없어 따로 적는다.
사용: python tools/po-5m.py --run a/po.pkl [b/po.pkl] --out DIR      시험: python tools/po-5m.py --selftest
"""
import argparse
import importlib.util
import json
import os
import pickle
import sys
from concurrent.futures import ThreadPoolExecutor

import numpy as np

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
_s = importlib.util.spec_from_file_location("pol", os.path.join(ROOT, "tools/po-lab.py")); P = importlib.util.module_from_spec(_s); sys.modules["pol"] = P; _s.loader.exec_module(P)
GAP, HOLD = .25, 20


def buy5(b, lim, tk):
    """첫날 5분봉에서 (산 값, 산 봉 번호, 시가에 샀는지, 닿기만 했는지)."""
    first = b[0][0]; touch = False
    for i, (d, o, h, l, c) in enumerate(b):
        if d != first: break
        if o <= lim * (1 + 1e-7): return o, i, True, touch
        if l <= lim - tk * .999: return lim, i, False, touch
        touch |= l <= lim * (1 + 1e-7)
    return None, -1, False, touch


def sell5(b, i0, px, atopen, a, tk, end):
    """po-lab sell()의 E1을 5분봉 순서대로. b = [(며칠째, 시, 고, 저, 종)]. (판 값, 끝난 방법)"""
    trig, t1, t2 = px - 1.5 * a, px + 1.5 * a, px + 3 * a; stop = trig - GAP * a; left, got, on = 1., 0., -1
    for i in range(i0, len(b)):
        d, o, h, l, c = b[i]
        if d > HOLD: break
        if on >= 0:
            if d - on > 3: return got + left * o, "손절 실패 뒤 정리"
            if o >= stop: return got + left * o, "손절"
            if h >= stop + tk: return got + left * stop, "손절(늦게)"
            continue
        up1, up2, dn = h >= t1 + tk, h >= t2 + tk, l <= trig
        if i == i0 and not atopen: up1 = up2 = False   # 산 5분봉의 고가는 사기 전일 수 있다
        if o <= trig and (i > i0 or atopen):
            if o >= stop: return got + left * o, "손절"
            on = d
            if h >= stop + tk: return got + left * stop, "손절(늦게)"
            continue
        if dn:
            if up1 if left == 1 else up2: return np.nan, "판정 불가"
            return got + left * stop, "손절"
        if left == 1 and up1: got += .5 * max(t1, o); left = .5
        if left == .5 and up2: return got + .5 * max(t2, o), "익절"
    return got + left * end, "기간 끝" if left == 1 else "반 익절 뒤 기간 끝"


def fetch(t):
    import yfinance as yf
    try: df = yf.Ticker(t).history(period="60d", interval="5m", prepost=False, auto_adjust=False)
    except Exception: return t, None
    if df is None or df.empty: return t, None
    kr = t.endswith((".KS", ".KQ")); r = []
    for ts, x in df.iterrows():
        m = ts.hour * 60 + ts.minute; v = [float(x[k]) for k in ("Open", "High", "Low", "Close")]
        if m < (900 if kr else 960) and all(np.isfinite(v)) and min(v) > 0: r.append((int(ts.strftime("%Y%m%d")), *v))
    return t, r


def one(E, i, k, days, bars):
    """신호 하나 × 자리 하나를 두 번 채점."""
    lim, tk, a = float(E["lim"][i, k]), float(E["tick"][i]), float(E["atr"][i])
    if not np.isfinite(lim): return None
    px, st = P.fill(E, np.array([lim]), np.array([i])); px, st = float(px[0]), int(st[0]); day = int(E["day"][i]); ix = {d: n for n, d in enumerate(x for x in days if x > day)}
    if len(ix) <= HOLD: return None
    b = [(ix[d], *v) for d, *v in bars if d in ix]
    if not b or b[0][0] != 0: return None
    q = np.nanmedian([max(x[2] for x in b if x[0] == n) / float(E["h"][i, n]) for n in range(3)]); b = [(d, *(y / q for y in v)) for d, *v in b]   # 신호일 종가 = 1 기준으로
    p5, i0, atopen, touch = buy5(b, lim, tk); s5 = 2 if p5 is not None else 1 if touch else 0; r = {"일봉": st, "5분": s5}
    if st == 2 and s5 == 2:
        y, how, amb, *_ = P.sell(E, i, px, "E1", GAP); z, how5 = sell5(b, i0, p5, atopen, a, tk, float(E["c"][i, HOLD])); r.update(d=y / px - 1, m=z / p5 - 1, how=how, how5=how5, amb=bool(amb))
    return r


def run(files, out, cap=350):
    E = P.merge([pickle.load(open(f, "rb")) for f in files]); last = {g: int(E["day"][(E["g"] == g) & (E["grade"] > 0)].max()) for g in range(4)}; print("신호 마지막 날", last)
    probe = {t: sorted({d for d, *_ in (fetch(t)[1] or [])}) for t in ("SPY", "005930.KS")}; print("5분봉 기간", {t: (v[0], v[-1], len(v)) if v else None for t, v in probe.items()}); rng = np.random.default_rng(5); R = {}
    for g in range(4):
        days = probe["005930.KS" if g == 1 else "SPY"]
        if not days: continue
        s = np.flatnonzero((E["g"] == g) & (E["grade"] > 0) & (E["day"] >= days[0])); names = sorted({E["names"][E["tid"][i]] for i in s}); names = [names[j] for j in sorted(rng.permutation(len(names))[:cap])]
        with ThreadPoolExecutor(4) as ex: B = dict(ex.map(fetch, names))
        print(P.GRP[g], "신호", len(s), "종목", len(names), "5분봉 받음", sum(v is not None for v in B.values()), flush=True)
        for k in (0, 5, 6): R[(g, k)] = [r for i in s if B.get(E["names"][E["tid"][i]]) for r in [one(E, i, k, sorted({d for d, *_ in B[E["names"][E["tid"][i]]]}) if g > 1 else days, B[E["names"][E["tid"][i]]])] if r]
    os.makedirs(out, exist_ok=True); rep = []
    side = lambda h: "손절" if h.startswith("손절") else "익절" if h == "익절" else h
    for (g, k), v in R.items():
        if not v: continue
        n = len(v); same = sum(x["일봉"] == x["5분"] for x in v); f = [x for x in v if "how" in x]; bad = sum(x["how5"] == "판정 불가" for x in f); ok = [x for x in f if x["how5"] != "판정 불가"]; eq = sum(side(x["how"]) == side(x["how5"]) for x in ok); d, m = np.array([x["d"] for x in ok]), np.array([x["m"] for x in ok])
        amb = [x for x in ok if x["amb"]]; r = {"종목군": P.GRP[g], "자리": P.POS[k], "주문": n, "샀는지 일치": same / n, "둘 다 산 것": len(f), "판정 불가": bad / len(f) if f else None, "끝난 방법 일치": eq / len(ok) if ok else None, "건당 일봉": float(d.mean()) if len(ok) else None, "건당 5분": float(m.mean()) if len(ok) else None, "순서 모름 신호": len(amb), "그중 5분봉이 익절 먼저": sum(x["m"] > x["d"] + 1e-6 for x in amb), "다른 것": {}}
        for x in ok:
            if side(x["how"]) != side(x["how5"]): z = side(x["how"]) + " → " + side(x["how5"]); r["다른 것"][z] = r["다른 것"].get(z, 0) + 1
        rep.append(r); print(" · ".join(f"{a} {b * 100:.2f}%" if isinstance(b, float) else f"{a} {b}" for a, b in r.items()))
    json.dump(rep, open(os.path.join(out, "po5m.json"), "w"), ensure_ascii=False)


def selftest():
    """하루에 봉이 하나뿐이면 일봉 채점과 똑같아야 한다."""
    n = 0; r = np.random.default_rng(1); done = 0
    for _ in range(4000):
        o = [1.0]; rows = []
        for _ in range(P.W): a = o[-1]; b = a * np.exp(r.normal(0, .02)); rows.append((a, max(a, b) * (1 + abs(r.normal(0, .008))), min(a, b) * (1 - abs(r.normal(0, .008))), b)); o.append(b * np.exp(r.normal(0, .012)))
        E = P.toy(rows, atr=.03); lim = 1 - r.choice([0, .015, .03]); px, st = P.fill(E, np.array([lim])); b = [(d, *(float(E[k][0, d]) for k in "ohlc")) for d in range(P.W)]; p5, i0, at, touch = buy5(b, lim, 1e-4)
        n += (2 if p5 is not None else 1 if touch else 0) != int(st[0])
        if st[0] != 2 or p5 is None: continue
        y, how, amb, *_ = P.sell(E, 0, float(px[0]), "E1", GAP); z, h5 = sell5(b, i0, p5, at, .03, 1e-4, float(E["c"][0, HOLD])); done += 1
        if h5 == "판정 불가": n += not amb
        elif h5 == "손절 실패 뒤 정리" or how == "손절 실패 뒤 정리": n += h5 != how or abs(y - z) > 1e-6
        else: n += h5 != how or abs(y - z) > 1e-6
    b = [(0, 1.01, 1.02, .995, 1.), (0, 1., 1.05, .999, 1.04), (0, 1.04, 1.045, .95, .96)]; p, i, at, _ = buy5(b, 1., 1e-4); y, h = sell5(b, i, p, at, .02, 1e-4, 1.); n += h != "손절" or abs(y - (.5 * 1.03 + .5 * .965)) > 1e-9    # 산 뒤 오른 다음 내려감 → 반 익절 뒤 손절
    b = [(0, 1.01, 1.05, 1.005, 1.01), (0, 1.01, 1.012, .99, 1.)]; p, i, at, _ = buy5(b, 1., 1e-4); n += i != 1; b.append((0, 1., 1.04, .96, 1.)); n += sell5(b, i, p, at, .02, 1e-4, 1.)[1] != "판정 불가"
    print("모두 통과" if not n else f"틀림 {n}", "· 견준 거래", done); return n


if __name__ == "__main__":
    ap = argparse.ArgumentParser(); ap.add_argument("--run", nargs="*"); ap.add_argument("--out"); ap.add_argument("--selftest", action="store_true"); a = ap.parse_args()
    if a.selftest: sys.exit(1 if selftest() else 0)
    run(a.run, a.out)
