#!/usr/bin/env python3
"""강한매수 실패 연구 ③ 판정(읽기 전용). 기준은 docs/2026-12-27-strongbuy-fail-prereg.md — 여기서 숫자를 바꾸지 않는다.

사용: python tools/sf-stats.py --ev /tmp/sf-ev [--selftest] [--part fail|peak|all]
④(안 본 종목 × 2022~2026)의 조건별 성적은 ①~③을 넘은 조건만 계산한다. 나머지는 계산도 출력도 하지 않는다.
"""
import argparse
import itertools
import json
import math
import os
import sys

import numpy as np
import pandas as pd

HZ = (1, 3, 5, 10, 20)
GR = {"캔들": ["K1", "K2", "K3", "K4", "K5"], "거래량": ["V1", "V2", "V3"], "볼밴": ["B1", "B2", "B3"], "RSI": ["R1", "R2", "R3"],
      "스토캐스틱": ["S1", "S2", "S3"], "이평선": ["M1", "M2", "M3", "M4"], "점수": ["P1", "P2", "P3"]}
CONDS = [c for v in GR.values() for c in v]
NEIGH = {"K2": ("K2a", "K2b"), "K3": ("K3a", "K3b"), "V1": ("V1a", "V1b"), "V2": ("V2a", "V2b"), "R2": ("R2a", "R2b"), "M4": ("M4a", "M4b")}
PEAK = ["EXT", "RSI_HOT", "BB_WICK", "RSI_DIV", "MACD_FADE", "MACD_DEAD", "STOCH_DEAD", "FAIL_HIGH", "SHOOT", "HANG", "ESTAR", "VOL_BEAR", "VOL_STALL", "MA20_BRK", "MA60_BRK", "SUP_BRK", "STAGE3"]
SPLIT, HALF4, SEED, B = "2022-01-01", "2024-07-01", 20261227, 4000

gs = list(GR.values()); COMBO = [(c,) for c in CONDS]
COMBO += [t for a, b in itertools.combinations(gs, 2) for t in itertools.product(a, b)]
COMBO += [t for a, b, c in itertools.combinations(gs, 3) for t in itertools.product(a, b, c)]
CI = {c: i for i, c in enumerate(CONDS)}
name = lambda c: "∧".join(c)


def quad(E):
    late = (E["d"] >= SPLIT).to_numpy(); seen = E["seen"].to_numpy(bool)
    return np.where(~late, np.where(seen, 1, 2), np.where(seen, 3, 4))


def lab(r):
    """+1% 초과 = 1(성공), −1% 미만 = −1(실패), 사이 = 0(보합), 자료 없음·실적 겹침 = 9"""
    r = np.asarray(r, float); return np.where(np.isnan(r), 9, np.where(r > .01, 1, np.where(r < -.01, -1, 0)))


def mask(E, c): return np.logical_and.reduce([E[x].to_numpy(bool) for x in c])


def cmp(y, m):
    """걸린 쪽과 나머지의 실패율(보합 제외)."""
    f, s = y == -1, y == 1; a, b, c, d = int((m & f).sum()), int((m & s).sum()), int((~m & f).sum()), int((~m & s).sum())
    p = a / (a + b) if a + b else np.nan; q = c / (c + d) if c + d else np.nan
    return {"n": a + b, "fail": p, "rest": q, "diff": p - q, "det": a / (a + c) if a + c else np.nan, "exc": b / (b + d) if b + d else np.nan}


def groups(E):
    """§7 묶음 21개 — 신호일에 알 수 있던 값으로만."""
    e = lambda k, v: (E[k] == v).to_numpy(); us, kr = e("m", "US"), e("m", "KR"); o = {"미국": us, "한국": kr}
    for z in ("대형", "중형", "소형"): o[z] = e("size", z)
    for z in ("대형", "중형", "소형"): o["미국 " + z] = us & e("size", z); o["한국 " + z] = kr & e("size", z)
    for z in ("고변동", "저변동"): o[z] = e("vol", z)
    for z in ("성장주", "안정주"): o[z] = e("style", z)
    for z, k in (("개별주", "주식"), ("일반 ETF", "일반"), ("레버리지 ETF", "레버리지")): o[z] = e("kind", k)
    for z in ("상승장", "하락장", "횡보장"): o[z] = e("reg", z)
    return o


class Part:
    """한 갈래·한 묶음의 ①~④. ④는 self.final(c)를 부를 때만 계산된다."""

    def __init__(s, E, y):
        ok = (y == 1) | (y == -1); s.E = E[ok].reset_index(drop=True); s.y = y[ok]; s.q = quad(s.E); s.X = s.E[CONDS].to_numpy(bool)

    def sel1(s, rows=None):
        """① 후보 — 실패율 차이 8%p↑ · 60건 · 30종목 · 30일 · 차이 큰 순 20개. 사건이 똑같으면 조건 수가 적은 것만."""
        i = s.q == 1; X = s.X[i]; f = s.y[i] == -1; E = s.E[i]; N, F = len(f), int(f.sum())
        if N < 120: return None
        out = []; t, d = E["t"].to_numpy(), E["d"].to_numpy(); seen = set()
        for c in COMBO:
            m = X[:, CI[c[0]]]
            for z in c[1:]: m = m & X[:, CI[z]]
            n = int(m.sum())
            if n < 60 or N - n < 1: continue
            a = int((m & f).sum()); df = a / n - (F - a) / (N - n)
            if df < .08 or len(set(t[m])) < 30 or len(set(d[m])) < 30: continue
            k = m.tobytes()
            if k in seen: continue
            seen.add(k); out.append((df, c))
        out.sort(key=lambda z: (-z[0], len(z[1]), z[1])); s.n1 = len(out); return [c for _, c in out[:20]]

    def at(s, c, k):
        i = s.q == k if np.isscalar(k) else np.isin(s.q, k); return cmp(s.y[i], mask(s.E[i], c))

    def mid(s, c):
        a, b = s.at(c, 2), s.at(c, 3); return a, b, a["diff"] >= .04 and b["diff"] >= .04

    def final(s, c, rng):
        i = s.q == 4; E, y = s.E[i], s.y[i]; m = mask(E, c); r = cmp(y, m); h = E[m]; n = r["n"]; r["why"] = w = []
        nt, nd = h["t"].nunique(), h["d"].nunique(); r.update(tk=nt, days=nd)
        if n < 50 or nt < 20 or nd < 20: w.append("표본")
        if n and (h["t"].value_counts().iloc[0] / n > .10 or h["d"].str[:4].value_counts().iloc[0] / n > .40): w.append("편중")
        if not (r["fail"] >= .5 and r["diff"] >= .05): w.append("실패율")
        x = (np.clip(h["r5"], -.5, .5) - h["mavg"]).mean(); r["vs_mkt"] = x
        if not x < 0: w.append("시장 대비")
        if not (r["exc"] > 0 and r["det"] / r["exc"] >= 1.3 and r["exc"] <= .30): w.append("탐지/제외")
        nb = []
        for j, z in enumerate(c):
            for alt in NEIGH.get(z, ()): nb.append(cmp(y, mask(E, c[:j] + (alt,) + c[j + 1:]))["diff"])
        late = (E["d"] >= HALF4).to_numpy(); hv = [cmp(y[late == z], m[late == z])["diff"] for z in (False, True)]; r["halves"] = hv; r["neigh"] = nb
        if not all(v > 0 for v in nb + hv): w.append("이웃·앞뒤")
        k = ~E["cand"].to_numpy(bool); r["ex_cand"] = cmp(y[k], m[k])["diff"]
        if not r["ex_cand"] > 0: w.append("캔들 연구 종목 제외")
        mo = pd.factorize(E["d"].str[:7])[0]; M = mo.max() + 1 if len(mo) else 0; f = y == -1
        if M < 2 or not 0 < n < len(y): r["p"] = 1.; return r
        T = np.stack([np.bincount(mo, weights=v.astype(float), minlength=M) for v in (m & f, m, ~m & f, ~m)], 1)
        W = rng.multinomial(M, np.full(M, 1 / M), size=B) @ T
        with np.errstate(all="ignore"): dd = W[:, 0] / W[:, 1] - W[:, 2] / W[:, 3]
        dd = np.where(np.isfinite(dd), dd, 0); r["p"] = float((1 + (dd <= 0).sum()) / (B + 1)); r["ci"] = [float(v) for v in np.percentile(dd, [5, 95])]
        return r


def bh(p, q=.10):
    p = np.asarray(p, float); n = len(p); o = np.argsort(p); k = np.where(p[o] <= q * np.arange(1, n + 1) / n)[0]; z = np.zeros(n, bool)
    if len(k): z[o[:k[-1] + 1]] = True
    return z


def judge(E, y, paths=("반등", "추세"), group=True):
    """공통 → 묶음별. 돌려주는 값: 단계별 표와 최종 통과 목록."""
    rng = np.random.default_rng(SEED); jobs = []; log = []; parts = {}
    for path in paths:
        i = (E["path"] == path).to_numpy(); e, v = E[i].reset_index(drop=True), y[i]; G = {"전체": np.ones(len(e), bool)}
        if group: G.update(groups(e))
        for g, k in G.items():
            P = Part(e[k].reset_index(drop=True), v[k]); parts[path, g] = P; c1 = P.sel1(); nq = [int((P.q == z).sum()) for z in (1, 2, 3, 4)]
            if c1 is None: log.append({"path": path, "g": g, "nq": nq, "cand": None}); continue
            ok = []
            for c in c1:
                a, b, z = P.mid(c)
                if z: ok.append(c)
            log.append({"path": path, "g": g, "nq": nq, "over": P.n1, "cand": len(c1), "mid": len(ok), "list": [(name(c), P.at(c, 1)["diff"], P.at(c, 2)["diff"], P.at(c, 3)["diff"]) for c in c1]})
            jobs += [(path, g, c) for c in ok]
    res = [{"path": a, "g": g, "c": name(c), **{f"d{k}": parts[a, g].at(c, k)["diff"] for k in (1, 2, 3)}, **parts[a, g].final(c, rng)} for a, g, c in jobs]
    if res:
        for r, z in zip(res, bh([r["p"] for r in res])):
            if not z: r["why"].append("다중 비교")
    for r in res: r["pass"] = not r["why"]
    return res, log, parts


# ── 고점 위험(§8) — 반등 실패와 따로 ────────────────────────────────────────────
def wilson(k, n, z=1.2816):
    if not n: return np.nan
    p = k / n; return (p + z * z / 2 / n - z * math.sqrt(p * (1 - p) / n + z * z / 4 / n / n)) / (1 + z * z / n)


def peak(K):
    K = K.reset_index(drop=True); q = quad(K); dn = (K["r20"] < 0).to_numpy(); G = {"전체": np.ones(len(K), bool), **groups(K)}; out = []; D = {}
    for s in PEAK:                                   # 사건 = 같은 종목에서 5거래일 안에 다시 켜진 날은 뺀다
        k = np.zeros(len(K), bool); z = K[K[s]]
        for _, x in z.groupby("t")["i"]:
            last = -99
            for a, v in zip(x.index, x.to_numpy()):
                if v - last > 5: k[a] = True; last = v
        D[s] = k
    for g, m in G.items():
        for s in PEAK:
            r = {"g": g, "s": s}; on, off = m & D[s], m & ~K[s].to_numpy(bool)
            for z in (1, 2, 3): a, b = on & (q == z), off & (q == z); r[f"n{z}"] = int(a.sum()); r[f"d{z}"] = dn[a].mean() - dn[b].mean() if a.any() and b.any() else np.nan
            r["open"] = all(r[f"n{z}"] >= 10 and r[f"d{z}"] > 0 for z in (1, 2, 3))
            if r["open"]:
                a, b = on & (q == 4), off & (q == 4); n = int(a.sum()); h = K[a]; r.update(n=n, down=dn[a].mean() if n else np.nan, base=dn[b].mean() if b.any() else np.nan, lo=wilson(int(dn[a].sum()), n))
                r["pass"] = bool(n >= 30 and r["down"] >= .65 and r["lo"] >= .55 and r["down"] - r["base"] >= .15 and h["t"].value_counts().iloc[0] / n <= .20 and h["d"].str[:4].value_counts().iloc[0] / n <= .40)
            out.append(r)
    return out


# ── 출력 ─────────────────────────────────────────────────────────────────────
pc = lambda v: "–" if v is None or v != v else f"{v * 100:.1f}"


def table(E, path, qs=(1, 2, 3), conds=None):
    """조건별 1·3·5·10·20일 성적 — 설명용. ④는 넣지 않는다."""
    e = E[(E["path"] == path).to_numpy() & np.isin(quad(E), qs)]; o = []
    for c in conds or [(z,) for z in CONDS]:
        m = mask(e, c); r = {"c": name(c), "all": int(m.sum())}
        for h in HZ: z = cmp(lab(e[f"r{h}"]), m); r[h] = [z["n"], z["fail"], z["rest"], float(e[f"r{h}"][m].mean()), cmp(lab(e[f"o{h}"]), m)["fail"]]
        z = cmp(lab(e["r5"]), m); r["det"], r["exc"] = z["det"], z["exc"]; o.append(r)
    return o


def show(E, res, log):
    q = quad(E); print("\n[기본] 갈래·칸별 강한매수 5일 실패율(보합 제외)")
    for p in ("반등", "추세"):
        for z in (1, 2, 3, 4):
            i = (E["path"] == p).to_numpy() & (q == z); y = lab(E["r5"][i]); n = int(((y == 1) | (y == -1)).sum()); print(f"  {p} {z}칸 사건 {int(i.sum())} · 판정 {n} · 실패 {pc((y == -1).sum() / max(n, 1))}% · 종목 {E['t'][i].nunique()}")
    for h in HZ:
        y = lab(E[f"r{h}"][(E["path"] == "반등")]); n = ((y == 1) | (y == -1)).sum(); print(f"  반등 전체 {h}일: 판정 {n} · 실패 {pc((y == -1).sum() / max(n, 1))}%")
    for p in ("반등", "추세"):
        print(f"\n[조건별 · {p} · ①②③ 합침] 조건 | 사건 | 실패율 1/3/5/10/20일 | 나머지 5일 | 탐지율 | 성공 제외율 | 5일 평균 | 다음날 시가 매수 5일 실패율")
        ex = [("K1", "R1", "P1"), ("V1", "R1", "P1"), ("K2", "V1", "P1"), ("K4", "B3", "P3"), ("V1", "S1", "M4"), ("K2", "R1", "M4")] if p == "반등" else []
        for r in table(E, p) + (table(E, p, conds=ex) if ex else []): print(f"  {r['c']} | {r['all']} | {'/'.join(pc(r[h][1]) for h in HZ)} | {pc(r[5][2])} | {pc(r['det'])} | {pc(r['exc'])} | {pc(r[5][3])} | {pc(r[5][4])}")
    e = E[(E["path"] == "반등").to_numpy() & (q != 4)].reset_index(drop=True); y = lab(e["r5"]); G = groups(e)
    print("\n[같은 조건, 묶음별 실패율 차이(걸린 쪽 − 나머지, %p) · 반등 · ①②③ · 걸린 쪽·나머지 중 한쪽이 30건 미만이면 ·]"); print("  묶음 | 기본 실패율 | " + " ".join(CONDS))
    for g, k in {"전체": np.ones(len(e), bool), **G}.items():
        v = []; yy = y[k]; n = ((yy == 1) | (yy == -1)).sum()
        for c in CONDS: z = cmp(yy, e[c].to_numpy(bool)[k]); v.append("·" if min(z["n"], n - z["n"]) < 30 else f"{z['diff'] * 100:+.0f}")
        print(f"  {g} | {pc((yy == -1).sum() / max(n, 1))} ({n}) | " + " ".join(v))
    print("\n[고르기] 갈래 묶음 | ①②③④ 판정 수 | ①에서 8%p↑ | 후보 | ②③ 통과")
    for r in log: print(f"  {r['path']} {r['g']} | {'/'.join(map(str, r['nq']))} | " + ("표본 부족" if r["cand"] is None else f"{r['over']} | {r['cand']} | {r['mid']}"))
    for r in log:
        if r["g"] == "전체" and r["cand"]: print(f"  {r['path']} 전체 후보(①/②/③ 차이): " + ", ".join(f"{a} {pc(b)}/{pc(c)}/{pc(d)}" for a, b, c, d in r["list"]))
    print(f"\n[최종 ④] 연 조건 {len(res)}개 · 통과 {sum(r['pass'] for r in res)}개")
    for r in sorted(res, key=lambda z: (not z["pass"], len(z["why"]), z["p"])): print(f"  {'통과' if r['pass'] else '탈락'} {r['path']} {r['g']} {r['c']} | {r['n']}건 {r['tk']}종목 {r['days']}일 | 실패 {pc(r['fail'])} vs {pc(r['rest'])} | ①②③ {pc(r['d1'])}/{pc(r['d2'])}/{pc(r['d3'])} | 탐지 {pc(r['det'])} 제외 {pc(r['exc'])} | 시장 대비 {pc(r['vs_mkt'])} | p {r['p']:.4f} | {'·'.join(r['why'])}")


def selftest(E):
    """§9-2·3 — 실제 사건의 조건·날짜 구조에 가짜 성적을 붙인다. 진짜 성적은 읽지 않는다."""
    E = E.copy(); mo, da = pd.factorize(E["d"].str[:7])[0], pd.factorize(E["d"])[0]; bad = 0; tot = 0
    def fake(rng, sh=0.):
        r = rng.normal(0, .02, mo.max() + 1)[mo] + rng.normal(0, .02, da.max() + 1)[da] + rng.normal(.003, .06, len(E)) - sh; E["r5"] = r; E["mavg"] = .002; return lab(r)
    for k in range(10):
        res, _, _ = judge(E, fake(np.random.default_rng(k)), paths=("반등",)); a = [r for r in res if r["pass"]]; bad += bool(a); tot += len(a)
    print(f"[시험 2] 무작위 성적 10번: 최종 통과가 하나라도 나온 번 {bad} · 통과 합계 {tot} → {'통과' if bad <= 2 else '실패'} (기준 2번 이하)")
    e = E[E["path"] == "반등"]; pairs = [c for c in COMBO if len(c) == 2]; c = min(pairs, key=lambda z: (abs(mask(e, z).mean() - .12), z)); hit = 0
    for k in range(5):
        m = mask(E, c); rng = np.random.default_rng(100 + k); y = fake(rng, np.where(m, .035, 0.)); res, _, _ = judge(E, y, paths=("반등",), group=False); ok = False
        for r in res:
            if r["pass"]: x = mask(E, tuple(r["c"].split("∧"))); ok |= (x & m).sum() / x.sum() >= .5
        hit += ok
    print(f"[시험 3] 심은 조건 {name(c)}(사건의 {pc(mask(e, c).mean())}%) 5번 중 {hit}번 찾음 → {'통과' if hit >= 4 else '실패'} (기준 4번 이상)")
    return bad <= 2 and hit >= 4


def clean(o):
    if isinstance(o, dict): return {str(k): clean(v) for k, v in o.items()}
    if isinstance(o, (list, tuple)): return [clean(v) for v in o]
    if isinstance(o, (float, np.floating)): return None if o != o else round(float(o), 4)
    return o.item() if isinstance(o, np.generic) else o


def main():
    ap = argparse.ArgumentParser(); ap.add_argument("--ev", required=True); ap.add_argument("--selftest", action="store_true"); ap.add_argument("--part", default="all"); a = ap.parse_args()
    E = pd.read_pickle(os.path.join(a.ev, "events.pkl"))
    if a.selftest: sys.exit(0 if selftest(E) else 1)
    if a.part in ("all", "fail"):
        print("조건", len(COMBO), "개 · 실적 발표일 자료가 없는 종목의 사건:", E[~E["earn"]].groupby("m").size().to_dict(), "/ 전체", E.groupby("m").size().to_dict())
        res, log, _ = judge(E, lab(E["r5"])); show(E, res, log)
        json.dump(clean({"final": res, "select": log, "table": {p: table(E, p) for p in ("반등", "추세")}}), open(os.path.join(a.ev, "fail.json"), "w"), ensure_ascii=False)
    if a.part in ("all", "peak"):
        P = peak(pd.read_pickle(os.path.join(a.ev, "peak.pkl"))); op = [r for r in P if r["open"]]; print(f"\n[고점 위험 · 따로] 묶음×신호 {len(P)}칸 · ①②③ 모두 평소보다 나쁜 칸 {len(op)} · 최종 통과 {sum(r['pass'] for r in op)}")
        for r in sorted(op, key=lambda z: (not z["pass"], -(z["down"] if z["down"] == z["down"] else 0)))[:40]: print(f"  {'통과' if r['pass'] else '탈락'} {r['g']} {r['s']} | ④ {r['n']}건 하락 {pc(r['down'])} vs 평소 {pc(r['base'])} · 하한 {pc(r['lo'])} | ①②③ {pc(r['d1'])}/{pc(r['d2'])}/{pc(r['d3'])}")
        json.dump(clean(P), open(os.path.join(a.ev, "peak.json"), "w"), ensure_ascii=False)


if __name__ == "__main__": main()
