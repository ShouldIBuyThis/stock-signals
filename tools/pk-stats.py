#!/usr/bin/env python3
"""고점판독기 재연구 ② 판정(읽기 전용). 기준: docs/2026-12-27-peak-three-prereg.md §2~§7.

사용: python tools/pk-stats.py --data /tmp/pk --out /tmp/pk [--count | --null 20]
  --count = 사건 수만 · --null = 신호를 시간축에서 아무렇게나 민 가짜로 같은 절차를 돌려 통과 수만 센다(수익률은 찍지 않는다)
"""
import argparse
import importlib.util
import itertools
import json
import math
import os
import pickle
import sys
import time

import numpy as np

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sp = importlib.util.spec_from_file_location("rbs", os.path.join(ROOT, "tools/rb-sim.py")); R = importlib.util.module_from_spec(sp); sys.modules["rbs"] = R; sp.loader.exec_module(R)
C4 = ("①", "②", "③", "④"); GAP = {"A": 10, "B": 20, "C": 60}; BASE = {"A": "BA", "B": "BB", "C": "BC"}; TITLE = {"A": "단기 부분익절", "B": "상승 추세 붕괴", "C": "고점·버블 붕괴"}
NM = {"O_RSI": "RSI 75↑", "I_RSID": "RSI 다이버전스", "O_BBX": "볼밴 상단 밖", "O_BBRE": "볼밴 상단 재진입", "I_STO": "스토캐스틱 데드", "C_W": "윗꼬리 50%↑", "C_SHOOT": "유성형", "C_ESTAR": "석별형", "C_BEAR": "장대음봉", "C_FB": "52주 고가 돌파 실패",
      "I_VST": "폭증 뒤 정체", "V_BEAR": "대량 음봉", "V16": "5일 거래량 1.6배↑", "I_VDN": "거래량 감소", "V250": "거래대금 1년 평균 1.5배↑", "O_EXT": "이격 25%↑", "EXT200": "200일선 이격 60%↑", "K_5": "5일선·전일 저가 이탈", "K_20": "20일선 첫 이탈", "K_60": "60일선 첫 이탈",
      "S_R3": "저항 3% 앞", "P_RT5": "52주 고가 터치", "L_FAIL": "전 고점 돌파 실패", "K_SUP": "지지선 붕괴", "W_RSI": "주봉 RSI 75↑", "W_BB": "주봉 볼밴 밖", "M_RSI": "월봉 RSI 75↑", "M_BB": "월봉 볼밴 밖", "X_T": "업종 약화", "X_RS": "지수보다 약함", "X_HOT": "업종 1년 과열", "E_DIV": "경제와 괴리",
      "I_MACD": "MACD 약화", "HOT10": "10일 안 과열", "P_H60": "60일 고가 3% 안", "P_NEAR": "52주 고가 5% 안"}
FAM = {"A": [["O_RSI", "I_RSID"], ["O_BBX", "O_BBRE"], ["I_STO"], ["C_W", "C_SHOOT", "C_ESTAR", "C_BEAR", "C_FB"], ["I_VST", "V_BEAR", "V16", "I_VDN"], ["O_EXT"], ["S_R3", "P_RT5"], ["W_RSI", "W_BB"], ["X_T", "X_RS"]],
       "B": [["K_5", "K_20", "K_60", "K_SUP"], ["I_RSID"], ["I_MACD"], ["I_STO"], ["C_BEAR", "C_ESTAR"], ["V_BEAR", "V16"], ["HOT10"], ["W_RSI"], ["X_T", "X_RS"], ["E_DIV"]],
       "C": [["W_RSI", "W_BB"], ["M_RSI", "M_BB"], ["O_EXT", "EXT200"], ["V250", "I_VST"], ["I_RSID"], ["C_FB", "L_FAIL"], ["K_20", "K_60", "K_SUP"], ["X_T", "X_HOT"], ["E_DIV"]]}


def combos(k):
    F = FAM[k]; pick = lambda fs: itertools.product(*fs)
    if k == "B": return [c for n in (1, 2) for fs in itertools.combinations(F[1:], n) for c in pick([F[0], *fs])]
    return [c for n in (2, 3) for fs in itertools.combinations(F, n) for c in pick(fs)]


def q22():
    H = json.load(open(os.path.join(ROOT, "backtest/peak-highlights.json"), encoding="utf-8"))["highlights"]; return [(i, tuple(h["combo"])) for i, h in enumerate(H) if "X_BR" not in h["combo"]]


class Pk:
    def __init__(s, T):
        s.T = T; s.ix = {k: i for i, k in enumerate(T["blk"])}; Y = {k: T["Y"][:, i].astype(float) for i, k in enumerate(T["out"])}; tid, di = T["tid"], T["di"]; s.tid, s.di = tid, di; s.mo, s.yr = di // 100, di // 10000; kd, kr, seen = T["kind"][tid], (T["m"] == "KR")[tid], T["seen"][tid]; s.kr = kr; s.kd = kd
        a, b = (s.yr >= 2016) & (s.yr <= 2021), s.yr >= 2022; s.part = np.select([seen & a, ~seen & a, seen & b, ~seen & b], [1, 2, 3, 4], 0).astype(np.int8)
        if T.get("fresh"): s.part = np.select([(s.yr >= 2007) & (s.yr <= 2015), b & ~T["cand"][tid]], [1, 3], 0).astype(np.int8)   # 봉인한 새 종목(pf-final.py): 1 = F2, 3 = F1
        stock = kd == 0; sz, hv = T["size"], T["hv"]; ok = T["use"] & (s.part > 0)
        G = {"전체": kd < 2}
        for n, w in (("한국", kr), ("미국", ~kr)):
            z = w & stock; G[n + " 전체"] = w & (kd < 2); G[n + " 대형"] = z & (sz == 1); G[n + " 중소형"] = z & (sz >= 2); G[n + " 고변동"] = z & (hv == 1); G[n + " 저변동"] = z & (hv == 2)
        G["일반 ETF"] = kd == 1; G["레버리지 ETF"] = kd == 2; s.G = G; s.C = {}; drop = np.select([kd == 1, kd == 2], [-.15, -.50], -.30)
        for k in "ABC":
            base = ok & T["X"][:, s.ix[BASE[k]]]; r = np.flatnonzero(base); c = {"rows": r, "tid": tid[r], "pos": r, "mo": s.mo[r], "yr": s.yr[r], "part": s.part[r], "X": T["X"][r]}; c["G"] = {n: g[r] for n, g in G.items()}
            w = r[(s.part[r] == 1)]; v = Y["vol"][r]; key = np.zeros(len(r), int)
            for q, m in enumerate((False, True)):
                e = np.nanquantile(Y["vol"][w[kr[w] == m]], [1 / 3, 2 / 3]) if (kr[w] == m).any() else [0, 1]; z = kr[r] == m; key[z] = q * 100 + kd[r][z] * 10 + np.searchsorted(e, np.nan_to_num(v[z]))
            c["key"] = key
            if k == "A":
                c["x"] = .5 * (-Y["r10"][r] - Y["rt"][r]); c["x5"], c["x20"] = (.5 * (-Y[f][r] - Y["rt"][r]) for f in ("r5", "r20")); c["dd"] = .5 * np.maximum(0, -Y["w10"][r]); c["dd"][~np.isfinite(Y["w10"][r])] = np.nan; F = ("x", "dd")
            elif k == "B": z = Y["c20"][r]; c["y"] = np.where(np.isfinite(z), z < 0, np.nan); F = ("y",)
            else:
                z, z6 = Y["w120"][r], Y["w60"][r]; c["y"] = np.where(np.isfinite(z), z <= drop[r], np.nan); c["y6"] = np.where(np.isfinite(z6), z6 <= drop[r], np.nan); c["r120"] = Y["r120"][r]; F = ("y", "y6")
            for f in F: c[f + "_c"] = s.ctrl(c[f], key, c["mo"], c["yr"])
            if k == "A":                            # 같은 종목·같은 칸의 '대상인 날' 평균 — 신호가 종목만 고른 것인지 때를 고른 것인지 가린다(§6 추가)
                _, w = np.unique(tid[r].astype(np.int64) * 10 + s.part[r], return_inverse=True)
                for f in F: z = np.isfinite(c[f]); c[f + "_s"] = np.bincount(w, np.where(z, c[f], 0))[w] / np.maximum(np.bincount(w, z)[w], 1)
            s.C[k] = c

    @staticmethod
    def ctrl(x, key, mo, yr):
        """같은 시장·종류·변동성 3분위의 같은 달 평균(20개 미만이면 같은 해)."""
        ok = np.isfinite(x)
        def mean(t): _, i = np.unique(key.astype(np.int64) * 1000000 + t, return_inverse=True); n = np.bincount(i, ok); return n[i], np.bincount(i, np.where(ok, x, 0))[i] / np.maximum(n[i], 1)
        n, a = mean(mo); _, b = mean(yr); return np.where(n >= 20, a, b)

    def fire(s, k, combo, X=None):
        """조합이 켜진 첫날 — 같은 종목에서 GAP거래일 안에 이미 켜졌으면 세지 않는다."""
        c = s.C[k]; X = c["X"] if X is None else X; m = X[:, s.ix[combo[0]]].copy()
        for b in combo[1:]: m &= X[:, s.ix[b]]
        i = np.flatnonzero(m)
        if not len(i): return i
        p, t = c["pos"][i], c["tid"][i]; return i[np.r_[True, (t[1:] != t[:-1]) | (p[1:] - p[:-1] > GAP[k])]]

    def shifted(s, k, rng):
        """가짜 신호 — 종목마다 '대상인 날'들 안에서 신호 표를 아무 만큼이나 돌린다(대상인 날과 뒤 수익률은 그대로)."""
        c = s.C[k]; X = c["X"]; o = np.arange(len(X)); t = c["tid"]; b = np.r_[0, np.flatnonzero(t[1:] != t[:-1]) + 1, len(t)]
        for u, v in zip(b[:-1], b[1:]):
            if v - u > 1: o[u:v] = u + (np.arange(v - u) + rng.integers(1, v - u)) % (v - u)
        return X[o]


def wil(h, n, z=1.645): p = h / n; d = 1 + z * z / n; return (p + z * z / (2 * n) - z * math.sqrt(p * (1 - p) / n + z * z / (4 * n * n))) / d
def share(t, y): return (np.bincount(t).max() / len(t), np.unique(y, return_counts=True)[1].max() / len(y)) if len(t) else (1., 1.)


def cell(c, k, i, parts):
    """한 표본 묶음의 요약."""
    j = i[np.isin(c["part"][i], parts)]
    if k == "A":
        j = j[np.isfinite(c["x"][j]) & np.isfinite(c["dd"][j])]; n, m, p = R.clus(c["x"][j], c["mo"][j]); _, a, pa = R.clus(c["x"][j] - c["x_c"][j], c["mo"][j]); _, d, pd_ = R.clus(c["dd"][j] - c["dd_c"][j], c["mo"][j]); _, b, pb = R.clus(c["x"][j] - c["x_s"][j], c["mo"][j]); _, e, pe = R.clus(c["dd"][j] - c["dd_s"][j], c["mo"][j]); return {"own": b, "pown": pb, "ddown": e, "pddown": pe, "n": n, "m": m, "p": p, "adj": a, "padj": pa, "dd": d, "pdd": pd_, "x5": np.nanmean(c["x5"][j]) if n else np.nan, "x20": np.nanmean(c["x20"][j]) if n else np.nan, "sh": share(c["tid"][j], c["yr"][j])}
    j = j[np.isfinite(c["y"][j])]; n = len(j); h = int(c["y"][j].sum()); r = {"n": n, "h": h, "hit": h / n if n else np.nan, "c": float(c["y_c"][j].mean()) if n else np.nan, "wl": wil(h, n) if n else 0., "sh": share(c["tid"][j], c["yr"][j])}
    if k == "C": z = j[np.isfinite(c["y6"][j])]; r["d6"] = float((c["y6"][z] - c["y6_c"][z]).mean()) if len(z) else np.nan
    return r


def first(k, a):
    """① 고르기 — 넘은 유형 목록."""
    if k == "A": return [t for t, ok in (("수익형", a["n"] >= 100 and a["m"] > 0 and a["p"] < .05), ("낙폭형", a["n"] >= 100 and a["m"] >= 0 and a["dd"] > 0 and a["pdd"] < .05)) if ok]
    return ["적중"] if a["n"] >= 30 and a["hit"] >= .65 and a["hit"] - a["c"] >= .10 else []


def final(k, how, cs, pool):
    """②③④와 합친 값의 확인(Holm은 밖에서). → 못 넘은 기준 목록."""
    f = []
    if pool["n"] < (100 if k == "A" else 30): f.append("표본")
    if pool["sh"][0] > .20: f.append("한 종목 쏠림")
    if pool["sh"][1] > .40: f.append("한 해 쏠림")
    if k == "A":
        if not all(c["n"] and (c["m"] > 0 if how == "수익형" else c["m"] >= 0) for c in cs): f.append("칸마다 수익")
        if how == "수익형":
            if not (pool["adj"] > 0 and pool["padj"] < .05): f.append("대조군보다")
            if not pool["own"] > 0: f.append("같은 종목 다른 날보다")
            if not (pool["x5"] > 0 and pool["x20"] > 0): f.append("5·20일 이웃")
        else:
            if not all(c["n"] and c["dd"] > 0 for c in cs): f.append("칸마다 낙폭")
            if not pool["ddown"] > 0: f.append("같은 종목 다른 날보다")
        return f
    if not pool["n"] or pool["hit"] < .65: f.append("적중 65%")
    if pool["wl"] < .55: f.append("하한 55%")
    if not pool["n"] or pool["hit"] - pool["c"] < .15: f.append("대조군 +15%p")
    if not all(c["n"] and c["hit"] > c["c"] for c in cs): f.append("칸마다 대조군보다")
    if k == "C" and not pool["d6"] > 0: f.append("60일 이웃")
    return f


def worst(how, p):
    """여러 번 시험한 몫을 잴 p — 겨뤄야 하는 상대(그냥 보유·대조군·같은 종목 다른 날) 가운데 가장 나쁜 값(§6 추가)."""
    return max(p["p"], p["padj"], p["pown"]) if how == "수익형" else max(p["pdd"], p["pddown"])


def holm(ps):
    o = np.argsort(ps); m = len(ps); q = np.empty(m); r = 0.
    for i, j in enumerate(o): r = max(r, min(1., ps[j] * (m - i))); q[j] = r
    return q


def study(S, k, X=None):
    """개념 하나의 전체 절차 — ①에서 고른 칸만 ②③④를 연다."""
    c = S.C[k]; op, tot, enough = [], 0, 0
    for co in combos(k):
        i = S.fire(k, co, X)
        for g, w in c["G"].items():
            j = i[w[i]]; tot += 1; n1 = int((c["part"][j] == 1).sum())
            if n1 < (100 if k == "A" else 30): continue
            enough += 1; a = cell(c, k, j, (1,))
            for how in first(k, a): op.append({"combo": co, "g": g, "how": how, "one": a, "j": j})
    for o in op: o["cs"] = [cell(c, k, o["j"], (q,)) for q in (2, 3, 4)]; o["pool"] = cell(c, k, o["j"], (2, 3, 4)); o["fail"] = final(k, o["how"], o["cs"], o["pool"]); del o["j"]
    if k == "A" and op:
        for o, q in zip(op, holm(np.array([worst(o["how"], o["pool"]) for o in op]))):
            o["holm"] = q; good = o["pool"]["m"] > 0 if o["how"] == "수익형" else o["pool"]["dd"] > 0
            if not (good and q < .05): o["fail"].append("여러 번 시험한 몫(Holm)")
    return {"tot": tot, "enough": enough, "open": op, "pass": [o for o in op if not o["fail"]]}


def fixed22(S):
    """기존 Q 조합 20개 — 고르기 없이 네 칸 모두."""
    out = []
    for k in "ABC":
        c = S.C[k]; rows = []
        for q, co in q22():
            i = S.fire(k, co)
            for g, w in c["G"].items():
                j = i[w[i]]; p = cell(c, k, j, (1, 2, 3, 4)); cs = [cell(c, k, j, (z,)) for z in (1, 2, 3, 4)]; hows = ("수익형", "낙폭형") if k == "A" else ("적중",)
                for how in hows: rows.append({"k": k, "q": q, "combo": co, "g": g, "how": how, "pool": p, "cs": cs, "fail": final(k, how, cs, p)})
        if k == "A":
            z = [r for r in rows if r["pool"]["n"] >= 100]
            for r, h in zip(z, holm(np.array([worst(r["how"], r["pool"]) for r in z])) if z else []):
                r["holm"] = h; good = r["pool"]["m"] > 0 if r["how"] == "수익형" else r["pool"]["dd"] > 0
                if not (good and h < .05): r["fail"].append("여러 번 시험한 몫(Holm)")
        out += rows
    return out


def overlap(S):
    """조합끼리 겹치는 정도(φ) — 0.5 이상은 한 묶음."""
    c = S.C["A"]; T = S.T; ok = T["use"] & (S.part > 0); X = T["X"][ok]; L = q22(); M = np.stack([np.logical_and.reduce([X[:, S.ix[b]] for b in co]) for _, co in L]).astype(np.float32); m = M.mean(1); cov = M @ M.T / M.shape[1] - np.outer(m, m); sd = np.sqrt(np.maximum(np.diag(cov), 1e-12)); f = cov / np.outer(sd, sd); g = list(range(len(L)))
    for a in range(len(L)):
        for b in range(a):
            if f[a, b] >= .5: x, y = g[a], g[b]; g = [min(x, y) if z in (x, y) else z for z in g]
    return L, f, g, M.sum(1).astype(int)


def name(c): return " ∩ ".join(NM.get(b, b) for b in c)
def pc(x, d=1): return "-" if x != x else f"{100 * x:+.{d}f}"


def line(k, o):
    p = o["pool"]
    if k == "A": return f"[{o['g']}] {name(o['combo'])} ({o['how']}) · {p['n']}건 · 절반 매도 효과 {pc(p['m'], 2)}%p(대조 대비 {pc(p['adj'], 2)}, p {p['p']:.3f}) · 같은 종목 다른 날 대비 {pc(p['own'], 2)}(p {p['pown']:.3f}) · 낙폭 감소 대조 대비 {pc(p['dd'], 2)}%p(p {p['pdd']:.3f}) · 같은 종목 대비 {pc(p['ddown'], 2)}(p {p['pddown']:.3f}) · 칸 {'/'.join(pc(c['m'], 2) for c in o['cs'])} · 보정 p {o.get('holm', float('nan')):.3f} · 못 넘음: {', '.join(o['fail']) or '없음'}"
    return f"[{o['g']}] {name(o['combo'])} · {p['n']}건 · 적중 {100 * p['hit']:.1f}% · 대조 {100 * p['c']:.1f}% · 하한 {100 * p['wl']:.0f}% · 칸 {'/'.join('%.0f(%d)' % (100 * c['hit'], c['n']) if c['n'] else '-' for c in o['cs'])} · 못 넘음: {', '.join(o['fail']) or '없음'}"


def main():
    ap = argparse.ArgumentParser(); ap.add_argument("--data", required=True); ap.add_argument("--out", default=""); ap.add_argument("--count", action="store_true"); ap.add_argument("--null", type=int, default=0); a = ap.parse_args(); t0 = time.time(); S = Pk(pickle.load(open(os.path.join(a.data, "pk.pkl"), "rb")))
    if a.count:
        for k in "ABC":
            c = S.C[k]; print(f"{TITLE[k]}: 대상인 날 {len(c['rows']):,} · 조합 {len(combos(k))} × 묶음 {len(c['G'])} · 칸별 날 {[int((c['part'] == q).sum()) for q in (1, 2, 3, 4)]}"); n = [int((c["part"][S.fire(k, co)] == 1).sum()) for co in combos(k)]; print("   ① 사건 수(전체) 사분위", [int(np.quantile(n, q)) for q in (0, .25, .5, .75, 1)])
        L, f, g, n = overlap(S); print("Q 20개 켜진 날", dict(zip([q for q, _ in L], n.tolist())), "· 겹침 0.5↑로 묶으면", len(set(g)), "묶음", {x: [L[i][0] for i in range(len(L)) if g[i] == x] for x in sorted(set(g))}); return
    if a.null:
        rng = np.random.default_rng(20261227); z = []
        for r in range(a.null): res = {k: study(S, k, S.shifted(k, rng)) for k in "ABC"}; z.append([len(res[k]["pass"]) for k in "ABC"]); [print("    거짓 통과", o["g"], o["how"], len(o["combo"]), "겹") for k in "ABC" for o in res[k]["pass"][:3]]; print(f"  가짜 {r + 1}: 연 칸 {[len(res[k]['open']) for k in 'ABC']} · 통과 {z[-1]} · {time.time() - t0:.0f}초", flush=True)
        bad = sum(any(x) for x in z); print(f"가짜 신호 {a.null}회 중 하나라도 통과한 회차 {bad} (1 이하라야 결과를 연다)"); assert bad <= max(1, a.null // 20); return
    out = {}
    for k in "ABC":
        c = S.C[k]; print(f"\n━━ {k}. {TITLE[k]} ━━ 평소(대상인 날 전체)")
        for g, w in c["G"].items():
            i = np.flatnonzero(w)
            if k == "A": print(f"  {g}: 날 {len(i):,} · 절반 매도 효과 10일 {pc(np.nanmean(c['x'][i]), 2)}%p · 5일 {pc(np.nanmean(c['x5'][i]), 2)} · 20일 {pc(np.nanmean(c['x20'][i]), 2)}")
            else: print(f"  {g}: 날 {len(i):,} · 적중 {100 * np.nanmean(c['y'][i]):.1f}%" + (f" · 120일 평균 {pc(np.nanmean(c['r120'][i]))}%" if k == "C" else ""))
        r = study(S, k); out[k] = r; print(f"시험한 칸 {r['tot']:,} · 표본이 되는 칸 {r['enough']:,} · ①을 넘어 연 칸 {len(r['open'])} · 통과 {len(r['pass'])}")
        for o in r["pass"]: print("  ✅", line(k, o))
        key = (lambda o: (len(o["fail"]), -o["pool"]["m"] if o["pool"]["m"] == o["pool"]["m"] else 9)) if k == "A" else (lambda o: (len(o["fail"]), -(o["pool"]["hit"] - o["pool"]["c"]) if o["pool"]["n"] else 9))
        for o in sorted([o for o in r["open"] if o["fail"]], key=key)[:12]: print("  ·", line(k, o))
        w = {}
        for o in r["open"]:
            for f in o["fail"]: w[f] = w.get(f, 0) + 1
        print("  못 넘은 이유", w)
    F = fixed22(S); out["Q"] = F; print("\n━━ 기존 Q 조합 20개 ━━")
    for k in "ABC":
        z = [r for r in F if r["k"] == k]; nmin = 100 if k == "A" else 30; print(f"{k}. {TITLE[k]}: 칸 {len(z)} · 표본 되는 칸 {sum(r['pool']['n'] >= nmin for r in z)} · 통과 {sum(not r['fail'] for r in z)}")
        for r in z:
            if not r["fail"]: print("  ✅", line(k, r))
        for r in z:
            if r["g"] in ("전체", "한국 전체", "미국 전체") and r["how"] in ("수익형", "적중"): print(f"  Q{r['q']}", line(k, r))
    L, f, g, n = overlap(S); out["overlap"] = {"q": [q for q, _ in L], "phi": f, "group": g, "days": n}
    if a.out: pickle.dump(out, open(os.path.join(a.out, "pkres.pkl"), "wb"), protocol=4)
    print(f"걸린 시간 {time.time() - t0:.0f}초")


if __name__ == "__main__": main()
