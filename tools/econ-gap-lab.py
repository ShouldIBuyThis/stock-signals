#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""실물경제와 주가의 괴리 시험(읽기 전용) — 사전 등록: docs/2026-12-26-econ-gap-prereg.md

  지표 수집·상태 산식·평가는 econ-score-lab2.py와 econ-daily.py를 불러서 쓴다(다시 짜지 않는다). 저장소에는 아무것도 쓰지 않는다.
  python tools/econ-gap-lab.py --selftest   # 가짜 자료: 관계 없으면 통과 0, 심은 효과는 찾기
  python tools/econ-gap-lab.py              # 본 실행(CI)
  python tools/econ-gap-lab.py --now        # 지금 값만(5년 기준값·경계·주가 변화)
"""
import argparse, importlib.util, os, tempfile
import numpy as np
import pandas as pd

HERE = os.path.dirname(os.path.abspath(__file__))
_s = importlib.util.spec_from_file_location("lab2", os.path.join(HERE, "econ-score-lab2.py"))
L2 = importlib.util.module_from_spec(_s)
_s.loader.exec_module(L2)
L1, ED, OX, log, sst, rnd = L2.L1, L2.ED, L2.OX, L2.log, L2.sst, L2.rnd
HS, TH = (20, 60, 120), .5
CELL = {"A 미반영": ("up", -1, 1), "B 선반영": ("up", 1, -1), "C 역괴리": ("down", 1, -1), "D 동반 약세": ("down", -1, 0)}   # (경제, 주가 쪽, 예상)
st = lambda v: "up" if v >= 1 / 3 - 1e-9 else "down" if v <= -1 / 3 + 1e-9 else "mid"


def pz(ix, spy):
    """주가 z — 경제 지표와 같은 변환(3개월 평균 전년 대비 → 5년 z). 달의 마지막 날에는 그달 평균이 이미 확정돼 있다."""
    j = pd.concat([ix, spy], axis=1).dropna()
    m = ED.to_monthly(j.iloc[:, 0] / j.iloc[:, 1])
    return ED.rz(ED.transform(m, "yoy3")).dropna() if len(m) > 40 else pd.Series(dtype=float)


def pct(v):
    ks = sorted(v, key=lambda k: v[k])
    return {k: i / max(len(ks) - 1, 1) for i, k in enumerate(ks)}


def ret(s, d, h):
    s = s.loc[:d]
    return (s.iloc[-1] / s.iloc[-1 - h] - 1) * 100 if len(s) > h else None


def signals(SC, PZ, R60, ds):
    S = {m: {} for m in ("E", "M", "G1", "G2")}
    for d in ds:
        mk = pd.Timestamp(d.year, d.month, 1)
        e = {k: v["N1"] for k, v in SC[d].items() if v["ok"]}
        p = {k: float(s[mk]) for k, s in PZ.items() if mk in s.index}
        r = R60.get(d, {})
        ks = [k for k in e if k in p and r.get(k) is not None]
        if len(ks) < 12:
            continue
        ep, rp = pct({k: e[k] for k in ks}), pct({k: r[k] for k in ks})
        S["E"][d], S["M"][d] = {k: e[k] for k in ks}, {k: -p[k] for k in ks}
        S["G1"][d], S["G2"][d] = {k: e[k] - p[k] for k in ks}, {k: ep[k] - rp[k] for k in ks}
    return S


def block_p(by, sign, reps=2000, L=6, seed=5):
    """달별 평균을 6개월 덩어리로 다시 뽑아 '차이 0'에 견준 한쪽 p."""
    x = np.array([np.sum(v) for v in by])
    n = np.array([len(v) for v in by], float)
    if n.sum() == 0:
        return None
    m, rng, T = x.sum() / n.sum(), np.random.default_rng(seed), len(x)
    o = []
    for _ in range(reps):
        i = (rng.integers(0, T, T // L + 1)[:, None] + np.arange(L)).ravel()[:T] % T
        if n[i].sum():
            o.append(x[i].sum() / n[i].sum() - m)
    o = np.array(o)
    return float((1 + ((sign or 1) * o >= abs(m) if sign == 0 else sign * o >= sign * m).sum()) / (len(o) + 1))


def cells(SC, PZ, fwd, ds):
    out = {}
    for c, (es, ps, sg) in CELL.items():
        by, hit, base, raw = [], [], [], []
        for d in ds:
            f, mk, row = fwd.get(d), pd.Timestamp(d.year, d.month, 1), []
            if f:
                ks = [k for k, v in SC[d].items() if v["ok"] and k in f and k in PZ and mk in PZ[k].index]
                if len(ks) >= 8:
                    av = np.mean([f[k] for k in ks])
                    for k in ks:
                        if st(SC[d][k]["net"]) == es and ps * PZ[k][mk] >= TH:
                            row.append(f[k] - av)
                            raw.append(f[k])
                            hit.append((sg or 1) * f[k] > 0)
                            base.append(np.mean([(sg or 1) * f[j] > 0 for j in ks]))
            by.append(row)
        n = sum(map(len, by))
        r = {"n": n, "months": sum(bool(b) for b in by)}
        if n >= 10:
            h = len(by) // 2
            a, b = sum(by[:h], []), sum(by[h:], [])
            r.update(ex=rnd(np.mean(sum(by, [])), 2), raw=rnd(np.mean(raw), 2), h1=rnd(np.mean(a), 2) if a else None, h2=rnd(np.mean(b), 2) if b else None,
                     hit=rnd(np.mean(hit) * 100, 1), base=rnd(np.mean(base) * 100, 1), p=rnd(block_p(by, sg), 4))
        out[c] = r
    return out


def leadlag(SC, IX, spy, ds, seed=3):
    """경제 z의 최근 3개월 변화 vs 테마의 시장 대비 3개월 수익(네 창). 테마별 상관의 평균과 6개월 덩어리 95% 구간."""
    W = {"6~3개월 전": (-126, -63), "3~0개월 전(동행)": (-63, 0), "0~3개월 뒤(선행)": (0, 63), "3~6개월 뒤": (63, 126)}
    A = {w: {} for w in W}
    b = spy.dropna()
    for k, s in IX.items():
        e = pd.Series({d: SC[d][k]["N1"] for d in ds if SC[d].get(k, {}).get("ok")}, dtype=float)
        if len(e) < 40:
            continue
        de, r = e - e.shift(3), np.log(s.reindex(b.index).ffill() / b)
        for w, (a, z) in W.items():
            v = {}
            for d in de.dropna().index:
                i = b.index.searchsorted(d, side="right") - 1
                if i + a >= 0 and i + z < len(b) and b.index[i + a] >= s.index[0]:
                    v[d] = r.iloc[i + z] - r.iloc[i + a]
            A[w][k] = pd.concat([de, pd.Series(v, dtype=float)], axis=1).dropna()
    rng, out = np.random.default_rng(seed), {}
    for w, T in A.items():
        T = {k: t for k, t in T.items() if len(t) >= 36}
        if len(T) < 8:
            continue
        f = lambda sel: np.nanmean([sst.spearmanr(t.iloc[:, 0], t.iloc[:, 1])[0] if sel is None else np.corrcoef(R[k][sel[sel < len(t)]].T)[0, 1] for k, t in T.items()])
        R = {k: t.rank().values for k, t in T.items()}
        n = max(map(len, T.values()))
        bs = [f((rng.integers(0, n, n // 6 + 1)[:, None] + np.arange(6)).ravel()[:n] % n) for _ in range(400)]
        out[w] = [rnd(f(None), 3), rnd(np.percentile(bs, 2.5), 3), rnd(np.percentile(bs, 97.5), 3), len(T)]
    return out


def period(SC, PZ, IX, spy, ds, reps, cut=None):
    b = spy.loc[:cut] if cut else spy
    IX = {k: s.loc[:cut] if cut else s for k, s in IX.items()}
    R60 = {d: {k: ret(s, d, 60) - ret(b, d, 60) for k, s in IX.items() if ret(s, d, 60) is not None} for d in ds if ret(b, d, 60) is not None}
    S = signals(SC, PZ, R60, ds)
    o = {"dates": [str(ds[0].date()), str(ds[-1].date())], "used": len(S["E"]), "themes": len(IX), "rank": {}, "vsE": {}, "vsM": {}, "shuf": {}, "cell": {}}
    for h in HS:
        f = {d: r for d, r in ED.fwd_excess(IX, b, ds, h).items() if r}
        for m in S:
            o["rank"][f"{m}@{h}"] = L2.evals(S[m], f)
            if m[0] == "G":
                o["vsE"][f"{m}@{h}"], o["vsM"][f"{m}@{h}"] = L1.paired(S[m], S["E"], f, h), L1.paired(S[m], S["M"], f, h)
                o["shuf"][f"{m}@{h}"] = L1.shuffle_p(S[m], f, reps)
        for c, r in cells(SC, PZ, f, ds).items():
            o["cell"][f"{c}@{h}"] = r
    o["lead"] = leadlag(SC, IX, b, ds)
    return o


def psign(IX, spy, ds):
    """§9 화면 구분: 60·120·250거래일 모두 시장보다 높으면 +1, 모두 낮으면 −1, 섞이면 0. 그달 마지막 거래일까지의 값만 쓴다."""
    o = {}
    for k, s in IX.items():
        v = {}
        for d in ds:
            r = [(ret(s, d, h), ret(spy, d, h)) for h in (60, 120, 250)]
            if all(x is not None and y is not None for x, y in r):
                e = [x - y for x, y in r]
                v[pd.Timestamp(d.year, d.month, 1)] = 1.0 if min(e) > 0 else -1.0 if max(e) < 0 else 0.0
        o[k] = pd.Series(v, dtype=float)
    return o


def signcells(SC, IX, spy, ds, cut=None):
    b, IX = (spy.loc[:cut] if cut else spy), {k: s.loc[:cut] if cut else s for k, s in IX.items()}
    PS = psign(IX, b, ds)
    return {f"{c}@{h}": r for h in HS for c, r in cells(SC, PS, {d: r for d, r in ED.fwd_excess(IX, b, ds, h).items() if r}, ds).items()}


def judge_cells(*R):
    ks = [f"{c}@{h}" for c, v in CELL.items() if v[2] for h in HS]
    q, V = dict(zip(ks, OX.bh([R[0][k].get("p") or 1 for k in ks]))), {}
    for k in ks:
        a, sg = R[0][k], CELL[k.split("@")[0]][2]
        ok = lambda x: x is not None and sg * x > 0
        c = {"표본": a["n"] >= 50 and a["months"] >= 24, "차이": bool(ok(a.get("ex")) and q[k] < .1 and ok(a.get("h1")) and ok(a.get("h2"))),
             "적중률": bool(a.get("hit") and a["hit"] >= 55 and a["hit"] - a["base"] >= 3), "참고 구간": all(ok(r[k].get("ex")) for r in R[1:])}
        V[k] = {**c, "q": rnd(q[k], 3), "통과": all(c.values())}
    return V


def judge(P):
    """사전 등록 §4. P: {구간: period()} — 첫 구간만 판정, 나머지는 방향 확인."""
    J, *ref = P.values()
    pos, V = (lambda x: x is not None and x > 0), {}
    ks = [f"{m}@{h}" for m in ("G1", "G2") for h in HS]
    q = dict(zip(ks, OX.bh([J["rank"][k].get("p") if J["rank"][k].get("p") is not None else 1 for k in ks])))
    for k in ks:
        a, e, m = J["rank"][k], J["vsE"][k], J["vsM"][k]
        c = {"IC": bool(pos(a.get("ic")) and q[k] < .1 and a["n"] >= 50 and pos(a.get("ic_h1")) and pos(a.get("ic_h2"))),
             "기존보다": all(pos(x.get("ic")) and (x.get("ic_p") if x.get("ic_p") is not None else 1) < .1 for x in (e, m)),
             "비용 뒤": pos(a.get("top5_net")), "섞기": ((J["shuf"][k] or {}).get("p") or 1) < .1,
             "참고 구간": all(pos(r["rank"][k].get("ic")) for r in ref)}
        V[k] = {**c, "q": rnd(q[k], 3), "통과": all(c.values())}
    V.update(judge_cells(J["cell"], *[r["cell"] for r in ref]))
    return V


def show(P, V):
    for p, o in P.items():
        log(f"\n■ {p} {o['dates']} 쓴 달 {o['used']} 테마 {o['themes']}")
        for k, a in o["rank"].items():
            e, m = o["vsE"].get(k, {}), o["vsM"].get(k, {})
            log(f"  {k} n{a['n']} IC {a.get('ic')} ({a.get('ic_h1')}/{a.get('ic_h2')}) p {a.get('p')} TOP5순 {a.get('top5_net')} 적중 {a.get('hit5')} 기준 {a.get('base')}"
                + (f" · E보다 {e.get('ic')} p{e.get('ic_p')} · M보다 {m.get('ic')} p{m.get('ic_p')} · 섞기 {(o['shuf'][k] or {}).get('p')}" if e else ""))
        for k, r in o["cell"].items():
            log(f"  {k} {r}")
        log("  선행·동행", o["lead"])
    log("\n판정")
    for k, v in V.items():
        log(" ", k, v)
    log("통과:", [k for k, v in V.items() if v["통과"]] or "없음")


def selftest():
    rng, names = np.random.default_rng(1), [f"t{i}" for i in range(20)]
    ix = pd.bdate_range("1990-01-01", "2004-12-31")
    me = [g.index[-1] for _, g in pd.Series(0, index=ix).groupby(ix.to_period("M"))][70:]
    n_ok, seen, sg = [], None, []
    for plant in (0, 0, 0, 1):
        ec = {k: pd.Series(rng.normal(0, 1, len(ix) // 21 + 2)).rolling(6, min_periods=1).mean() * 2.2 for k in names}
        spy = pd.Series(100 * np.exp(np.cumsum(rng.normal(.0003, .008, len(ix)))), index=ix)
        IX = {}
        for k in names:
            r, e = rng.normal(.0003, .012, len(ix)), ec[k].values[np.arange(len(ix)) // 21]
            if plant:                                                   # 경제가 좋은데 1년 동안 덜 오른 테마가 뒤에 더 오르게 심는다
                for i in range(252, len(ix)):
                    r[i] += .0011 * np.clip(e[i - 1] - 4 * (r[i - 252:i].sum() - .08), -2, 2)
            IX[k] = pd.Series(100 * np.exp(np.cumsum(r)), index=ix)
        SC = {d: {k: {"ok": True, "N1": float(ec[k].iloc[ix.get_loc(d) // 21]), "net": float(np.clip(ec[k].iloc[ix.get_loc(d) // 21], -1, 1))} for k in names} for d in me}
        PZ = {k: pz(s, spy) for k, s in IX.items()}
        cut = {k: pz(s.loc[:me[50]], spy.loc[:me[50]]) for k, s in IX.items()}
        mk = pd.Timestamp(me[50].year, me[50].month, 1)
        assert all(abs(cut[k][mk] - PZ[k][mk]) < 1e-9 for k in names), "미래 자료가 섞임"
        o = period(SC, PZ, IX, spy, me, 100)
        V = judge({"a": o, "b": o, "c": o})
        n_ok.append(sum(v["통과"] for v in V.values()))
        seen = o
        full, part = psign(IX, spy, me), psign({k: s.loc[:me[50]] for k, s in IX.items()}, spy.loc[:me[50]], me[:51])
        assert all(full[k][mk] == part[k][mk] for k in names), "부호 구분에 미래 자료가 섞임"
        sg.append(signcells(SC, IX, spy, me))
    # 실제 판정처럼 서로 다른 세 자료로 본다(판정 1 + 방향 확인 2). 심은 효과는 같은 규칙이 세 구간에 모두 있는 경우
    ns = [sum(v["통과"] for v in judge_cells(sg[i], sg[(i + 1) % 3], sg[(i + 2) % 3]).values()) for i in range(3)] + [sum(v["통과"] for v in judge_cells(sg[3], sg[3], sg[3]).values())]
    log("세 기간 부호 통과 수(관계 없음 3번, 심은 효과 1번):", ns, sg[3]["A 미반영@60"])
    assert sum(x > 0 for x in ns[:3]) <= 1 and ns[3] >= 1, ns          # 20·60·120일은 같은 사건이라 겹쳐 통과한다 → 자료 묶음 수로 센다
    log("통과 수(관계 없음 3번, 심은 효과 1번):", n_ok, "· 심은 효과 G1@60", seen["rank"]["G1@60"].get("ic"), seen["cell"]["A 미반영@60"])
    assert sum(n_ok[:3]) <= 1 and n_ok[3] >= 3
    log("가짜 자료 시험 통과")


def base_now(i, s, tf, Z, qtr):
    """지표 하나의 최신 변화율·최근 5년 중앙값·흔들림 폭·±0.5 경계."""
    if qtr:
        p = s.copy()
        p.index = p.index.to_period("Q")
        p = p.reindex(pd.period_range(p.index[0], p.index[-1], freq="Q"))
        t, w = ((p / p.shift(4) - 1) * 100 if tf == L2.Q4 else p - p.shift(4)).dropna(), 20
        t.index = [pd.Timestamp(q.year, q.quarter * 3, 1) for q in t.index]
    else:
        t, w = ED.transform(ED.to_monthly(s), tf).dropna(), 60
    t = t.loc[:Z[i].index[-1]]
    a = t.iloc[-w:].values
    med = float(np.median(a))
    sd = float(np.median(np.abs(a - med)) * 1.4826)
    return {"o": f"{t.index[-1]:%Y-%m}", "v": rnd(a[-1], 2), "med": rnd(med, 2), "sd": rnd(sd, 2), "lo": rnd(med - TH * sd, 2), "hi": rnd(med + TH * sd, 2), "n": len(a), "from": f"{t.index[-len(a)]:%Y-%m}",
            "z": rnd(float(np.clip((a[-1] - med) / sd, -3, 3)) if sd > 1e-9 else 0, 2), "zop": rnd(Z[i].iloc[-1], 2)}


def main(reps, now, sign=False):
    tmp = tempfile.mkdtemp(prefix="egap")
    os.makedirs(os.path.join(tmp, "economic_history"), exist_ok=True)
    asof, _ = ED.last_complete_session(ED.nyse_cal())
    today, keys = str(ED.now_et().date()), [t["key"] for t in ED.THEMES]
    ids = sorted({i for l in L2.MAP.values() for i, _ in L2.parse(l)})
    prod, raw, extra, xr, X = L2.collect2(False, today, tmp)
    tick = sorted({t for k in keys for t in ED.TH[k]["etf"] + ED.TH[k]["stocks"]} | set(L2.OLD.values()) | set(L1.XPX.values()) | {"SPY", "^SP500TR"})
    C = ED.closes(OX.fetch_prices(tick, "1988-01-04")).loc[:asof]
    log(f"기준일 {asof.date()} · 가격 {C.shape[1]}/{len(tick)} · 없음 {[t for t in tick if t not in C]}")
    Z = {**L1.zset(raw, extra, today, tmp, False), **L1.xz(xr, C, today), **L2.z2(X)}
    log("없는 지표", [i for i in ids if i not in Z])
    if len([i for i in ids if i not in Z]) > 5: sys.exit("지표가 6개 이상 빠졌다 — 결과를 계산하지 않고 멈춘다(openpyxl·xlrd 설치 확인)")
    spy, tr = C["SPY"].dropna(), C["^SP500TR"].dropna()
    IXB = {k: s.dropna() for k in keys for s in [ED.theme_index(C, k)[0]] if s is not None}
    PZB = {k: pz(s, spy) for k, s in IXB.items()}
    V0 = L2.values(Z, ids, asof)
    # ── 지금 값
    tfs = {r["id"]: r["tf"] for r in L1.XIND + L1.REG0}
    N = {}
    for i in ids:
        try:
            qtr = i in X and L2.N2[i][2] in (L2.Q4, L2.D4)
            s = X[i] if i in X else C[L1.XPX[i]].dropna() if i in L1.XPX else xr[i] if i in xr else raw[i]
            N[i] = {"nm": L2.meta(i)[0], "k": L2.meta(i)[1], **base_now(i, s, L2.N2[i][2] if i in X else tfs[i], Z, qtr)}
        except Exception as e:
            N[i] = {"nm": L2.meta(i)[0], "err": f"{type(e).__name__} {str(e)[:60]}", "zop": rnd(Z[i].iloc[-1], 2) if i in Z else None}
    T, mk = {}, None
    for k in keys:
        if k not in IXB:
            continue
        s, v = IXB[k], L2.score(L2.MAP[k], V0) if k in L2.MAP else {"ok": False}
        j = pd.concat([s, spy], axis=1).dropna()
        m = ED.to_monthly(j.iloc[:, 0] / j.iloc[:, 1])
        m = m.iloc[:-1] if m.index[-1] >= pd.Timestamp(asof.year, asof.month, 1) else m                    # 진행 중인 달은 뺀다
        t = ED.transform(m, "yoy3").dropna()
        a = t.iloc[-60:].values
        med = float(np.median(a)) if len(a) else None
        sd = float(np.median(np.abs(a - med)) * 1.4826) if len(a) else None
        T[k] = {"nm": ED.TH[k]["name"], "st": st(v["net"]) if v["ok"] else "na", "N1": rnd(v.get("N1"), 2) if v["ok"] else None, "net": rnd(v.get("net"), 2) if v["ok"] else None,
                "pm": f"{t.index[-1]:%Y-%m}" if len(t) else None, "pv": rnd(a[-1], 1) if len(a) else None, "pmed": rnd(med, 1), "psd": rnd(sd, 1), "pz": rnd(PZB[k].get(t.index[-1]), 2) if len(t) else None, "pn": len(a),
                "ab": [rnd(ret(s, asof, h), 1) for h in (20, 60, 120, 250)], "rs": [rnd(ret(s, asof, h) - ret(spy, asof, h), 1) if ret(s, asof, h) is not None else None for h in (20, 60, 120, 250)]}
    L1.dump("NOWIND", N)
    L1.dump("NOWTH", {"asof": str(asof.date()), "spy": [rnd(ret(spy, asof, h), 1) for h in (20, 60, 120, 250)], "th": T})
    if now:
        return
    # ── 시험
    me = [g.index[-1] for _, g in tr.groupby(tr.index.to_period("M"))]
    dts = {p: [d for d in me if pd.Timestamp(a) <= d <= pd.Timestamp(b)] for p, (a, b) in L2.PER.items()}
    SC = {d: {k: L2.score(l, v) for k, l in L2.MAP.items()} for ds in dts.values() for d in ds for v in [L2.values(Z, ids, d)]}
    IXO = {k: C[t].dropna() for k, t in L2.OLD.items() if t in C}
    IXA = {k: C[min(c, key=lambda e: C[e].first_valid_index())].dropna() for k in keys for c in [[e for e in ED.TH[k]["etf"] if e in C]] if c}
    PZO, PZA = {k: pz(s, tr) for k, s in IXO.items()}, {k: pz(s, tr) for k, s in IXA.items()}
    bad = 0
    for d in (dts["새 구간"][40], dts["참고 A"][60], dts["참고 B"][-9]):
        v = L2.values({k: z[z.index <= d] for k, z in Z.items()}, ids, d)
        bad += sum(abs(L2.score(l, v).get("N1", 0) - SC[d][k].get("N1", 0)) > 1e-9 for k, l in L2.MAP.items())
        for src, full, b in ((IXO, PZO, tr), (IXA, PZA, tr), (IXB, PZB, spy)):
            for k, s in src.items():
                q, m1 = pz(s.loc[:d], b.loc[:d]), pd.Timestamp(d.year, d.month, 1)
                bad += (m1 in q.index) != (m1 in full[k].index) or (m1 in q.index and abs(q[m1] - full[k][m1]) > 1e-9)
    log("미래 자료 시험 어긋남:", int(bad))
    if sign:
        R = [signcells(SC, IXO, tr, dts["새 구간"], L2.PER["새 구간"][1]), signcells(SC, IXA, tr, dts["참고 A"]), signcells(SC, IXB, spy, dts["참고 B"])]
        for n, r in zip(("새 구간", "참고 A", "참고 B"), R):
            log("■ 세 기간 부호 ·", n)
            for k, x in r.items():
                log("  ", k, x)
        for k, x in judge_cells(*R).items():
            log("  판정", k, x)
        return
    P = {"새 구간": period(SC, PZO, IXO, tr, dts["새 구간"], reps, L2.PER["새 구간"][1]), "참고 A": period(SC, PZA, IXA, tr, dts["참고 A"], reps), "참고 B": period(SC, PZB, IXB, tr, dts["참고 B"], reps)}
    V = judge(P)
    show(P, V)
    L1.dump("GAPRES", {"bad": int(bad), "P": P, "V": V})


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--selftest", action="store_true")
    ap.add_argument("--now", action="store_true")
    ap.add_argument("--sign", action="store_true")
    ap.add_argument("--reps", type=int, default=500)
    a = ap.parse_args()
    selftest() if a.selftest else main(a.reps, a.now, a.sign)
