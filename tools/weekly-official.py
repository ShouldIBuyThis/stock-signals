"""주간 리포트 — 공식 주간 연구를 고치지 않고 돌리면서, 화면 파일에 안 남는 값(전체 순위·1위 점수·문턱·주별 신호)을 받아 적는다.

tools/liquidity-research.py의 main()을 그대로 실행한다(모델·학습·문턱·관망 규칙·비용 그대로 · 새 점수나 새 판정 없음).
  python tools/weekly-official.py --repo . --out DIR [--synthetic]
DIR/liquidity-research.json · liquidity-forward.json · ai-model-versions.json = 원래 도구의 출력 그대로
DIR/weekly-raw.json   = 최신 주 전체 순위(AI 종합·유동성) + 1위 점수·문턱·선정 + 발행 60거래일이 지난 리포트의 결과
DIR/ai-signals.json   = 과거 주별 신호 기록과 구분별 성과(신호 빈도 팝오버·모델 신뢰도 표용 · 과거 백테스트)
"""
import argparse
import importlib.util
import json
import math
import os
import sys

import numpy as np
import pandas as pd

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
sp = importlib.util.spec_from_file_location("liq_research", os.path.join(HERE, "liquidity-research.py"))
Q = importlib.util.module_from_spec(sp)
sp.loader.exec_module(Q)
LR = Q.LR
rnd = LR.rnd
CAP, CTX = {}, {}
_live, _fwd = Q.live_lists_v2, Q.forward_update


def cap_live(M, R_, S, cal_objs, last_models, X, reps, names, live_date, store):
    out = _live(M, R_, S, cal_objs, last_models, X, reps, names, live_date, store)
    CAP[M["mkt"]] = (M, R_, S, store, names, live_date)
    return out


def cap_fwd(path_in, results, ctx):
    CTX.update(ctx)
    return _fwd(path_in, results, ctx)


def stat(rows):
    """rows = [(주, 테마, 비용 뺀 수익, 비용 뺀 초과수익)] — 오른 비율·시장을 이긴 비율·가운데값(소수 테마가 끌어올린 평균만 보이지 않게)."""
    if not rows:
        return {"n": 0}
    R, E = np.array([r[2] for r in rows]), np.array([r[3] for r in rows])
    pr = lambda a: rnd(float((a > 0).mean() * 100), 1)
    return {"n": len(rows), "weeks": len({r[0] for r in rows}), "up": pr(R), "beat": pr(E), "mean": rnd(R.mean() * 100, 2), "med": rnd(float(np.median(R)) * 100, 2),
            "exc": rnd(E.mean() * 100, 2), "med_exc": rnd(float(np.median(E)) * 100, 2), "worst": rnd(R.min() * 100, 1)}


def nonover(rows, step):
    """보유 기간이 겹치지 않게 step주마다 하나만 남긴다(독립 표본에 가까운 수)."""
    out, last = [], -10 ** 9
    for r in sorted(rows):
        if r[0] == last or r[0] - last >= step:
            out.append(r)
            last = r[0]
    return out


def order_at(s, keys):
    idx = np.where(np.isfinite(s))[0]
    return [keys[j] for j in idx[np.argsort(-s[idx], kind="stable")]]


def weeks_of(M, R_, S, store, nm, h, q):
    """주별 1위·점수·문턱·선정 — picks_v2가 만든 선정(store)을 그대로 읽고, 문턱은 같은 규칙(직전 104주 1위 점수의 q분위)으로 옮겨 적는다."""
    sd, keys, Lh, sc = M["dates"], M["keys"], M["L"][h], S[nm][h]
    hist, wk = [], []
    for w, ch, _ in store[(nm, h, q)][0]:
        s = sc[w]
        idx = np.where(np.isfinite(s))[0]
        o = idx[np.argsort(-s[idx], kind="stable")][:3]
        top1 = float(s[o[0]])
        thr = float(np.quantile(hist[-104:], q)) if len(hist) >= 26 else None
        hist.append(top1)
        r = [[float(Lh["ret"][w, j]), float(Lh["exc"][w, j])] if np.isfinite(Lh["ret"][w, j]) else None for j in o]
        wk.append({"w": int(w), "d": str(sd[w].date()), "top": [keys[j] for j in o], "s1": rnd(top1, 5), "thr": None if thr is None else rnd(thr, 5), "sig": bool(ch), "r": r})
    return wk


def outcomes(repo, c):
    """발행한 리포트 중 60거래일이 지난 것만 한 번 채점한다. 진입 = 기준일 다음 거래일 종가, 청산 = 60거래일 뒤 종가, 비용 차감(공식 전진 기록과 같은 규칙)."""
    d = os.path.join(repo, "backtest", "weekly")
    try:
        done = json.load(open(os.path.join(d, "results.json"), encoding="utf-8")).get("results") or {}
    except (OSError, ValueError):
        done = {}
    out = {}
    if not c or not os.path.isdir(d):
        return out
    cal, P, B = c["cal"], c["P"], c["B"].reindex(c["cal"]).ffill()
    for fn in sorted(os.listdir(d)):
        if not (fn.startswith("wr-") and fn.endswith(".json")) or fn[:-5] in done:
            continue
        I = json.load(open(os.path.join(d, fn), encoding="utf-8"))
        after = cal[cal > pd.Timestamp(I["asof"])]
        if len(after) < 61:
            continue
        d0, d1 = after[0], after[60]
        rb, cost = float(B[d1] / B[d0] - 1), LR.COST["us"]
        o = {"entry": str(d0.date()), "exit": str(d1.date()), "bench": rnd(rb * 100, 2), "cost_pct": cost * 100, "types": {}}
        def grade(ks):
            rr = []
            for k in ks:
                if k in P and np.isfinite(P[k].get(d0, np.nan)) and np.isfinite(P[k].get(d1, np.nan)):
                    r = float(P[k][d1] / P[k][d0] - 1)
                    rr.append({"key": k, "ret": rnd((r - cost) * 100, 2), "exc": rnd((r - rb - cost) * 100, 2)})
            return rr
        for t in ("ai", "econ", "liq", "opt"):
            o["types"][t] = grade([x[0] for x in ((I.get("types") or {}).get(t) or {}).get("order") or []][:5])
        S = I.get("signal") or {}
        o["sig"], o["picks"] = bool(S.get("sig")), grade(S.get("picks") or [])
        out[fn[:-5]] = o
    return out


def track(repo, c):
    """저장된 주차별 순위의 '지금까지' 성과. 확정 결과가 아니라 진행 상황이라 발행본·results.json과 나눠 track.json에만 적고 매주 새로 계산한다.
    규칙은 확정 채점과 같다: 기준일 다음 거래일 종가에 산 것으로 보고, 비용을 뺀 테마 수익과 SPY 대비 초과. 60거래일이 되면 그날 종가에서 멈춘다."""
    d = os.path.join(repo, "backtest", "weekly")
    try:
        W = json.load(open(os.path.join(d, "ranks.json"), encoding="utf-8")).get("weeks") or []
        F = json.load(open(os.path.join(repo, "backtest", "liquidity-forward.json"), encoding="utf-8")).get("entries") or []
    except (OSError, ValueError):
        return {}
    if not c:
        return {}
    pick = {e["signal"]: e.get("picks") or [] for e in F if e.get("mkt") == "us" and e.get("fam") == "composite2"}
    cal, P, B, cost = c["cal"], c["P"], c["B"].reindex(c["cal"]).ffill(), LR.COST["us"]
    out = {}
    for w in W:
        after = cal[cal > pd.Timestamp(w["asof"])]
        T = {t: [k for k in (w["r"].get(t) or [])[:5]] for t in ("ai", "econ", "liq", "opt")}
        if len(after) < 2 or not any(T.values()):
            continue
        n = min(60, len(after) - 1)
        d0, d1 = after[0], after[n]
        rb = float(B[d1] / B[d0] - 1)

        def one(k):
            if not k or k not in P or not np.isfinite(P[k].get(d0, np.nan)) or not np.isfinite(P[k].get(d1, np.nan)):
                return None
            r = float(P[k][d1] / P[k][d0] - 1)
            return {"key": k, "ret": rnd((r - cost) * 100, 2), "exc": rnd((r - rb - cost) * 100, 2)}
        out[w["id"]] = {"asof": w["asof"], "entry": str(d0.date()), "last": str(d1.date()), "n": n, "h": 60, "bench": rnd(rb * 100, 2), "cost_pct": cost * 100,
                        "sig": bool(pick.get(w["asof"])), "logged": w["asof"] in pick, "picks": [x for x in map(one, pick.get(w["asof"]) or []) if x], "types": {t: [one(k) for k in ks] for t, ks in T.items() if ks}}
    return out


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--repo", default=".")
    ap.add_argument("--out", required=True)
    ap.add_argument("--synthetic", action="store_true")
    a = ap.parse_args()
    repo = os.path.abspath(a.repo)
    os.makedirs(a.out, exist_ok=True)
    P = lambda n: os.path.join(a.out, n)
    Q.live_lists_v2, Q.forward_update = cap_live, cap_fwd
    sys.argv = ["liquidity-research.py", "--repo", repo, "--out", P("liquidity-research.json"), "--forward-out", P("liquidity-forward.json"),
                "--versions-out", P("ai-model-versions.json")] + (["--synthetic"] if a.synthetic else [])
    Q.main()
    M, R_, S, store, names, live = CAP["us"]
    sd, keys = M["dates"], M["keys"]
    raw = {"asof": str(live.date()), "names": {k: names.get(k, k) for k in keys}, "synthetic": a.synthetic}
    for fam, t in (("composite2", "ai"), ("liquidity", "liq")):
        d = R_["display"][fam]
        w = int(np.where(sd == live)[0][0])
        raw[t] = {"model": d["model"], "h": d["h"], "q": d["q"], "adopted": bool(d["adopted"]), "order": order_at(S[d["model"]][d["h"]][w], keys),
                  "score": {keys[j]: round(float(v), 5) for j, v in enumerate(S[d["model"]][d["h"]][w]) if np.isfinite(v)}}
    d = R_["display"]["composite2"]
    h, nm, q = d["h"], d["model"], d["q"]
    W = weeks_of(M, R_, S, store, nm, h, q)
    cur = next((x for x in W if x["d"] == raw["asof"]), None)
    if cur:
        raw["ai"].update(s1=cur["s1"], thr=cur["thr"], sig=cur["sig"], picks=cur["top"] if cur["sig"] else [])
    raw["results"] = outcomes(repo, CTX.get("us"))
    raw["track"] = track(repo, CTX.get("us"))
    json.dump(LR.ED.clean(raw), open(P("weekly-raw.json"), "w"), ensure_ascii=False)
    # 과거 기록(백테스트) — 신호 빈도와 구분별 성과
    test0 = np.datetime64(LR.TEST_START)
    T = [x for x in W if np.datetime64(x["d"]) >= test0]
    rows = lambda A, k: [(x["w"], x["top"][i], x["r"][i][0], x["r"][i][1]) for x in A for i in range(k) if x["r"][i]]
    on, off, step = [x for x in T if x["sig"]], [x for x in T if not x["sig"]], math.ceil(h / 5)
    base = (R_["baselines"][str(h)] or {}).get("test") or {}
    sig = {"note": "AI 종합 분석 v2의 과거 주별 신호(백테스트). 2021년 이후는 모델을 고를 때 이미 본 자료라 새 독립 검증이 아니다. 실제 운영 신호는 liquidity-forward.json만 센다.",
           "model": nm, "h": h, "q": q, "cost_pct": LR.COST["us"] * 100, "asof": raw["asof"], "from": T[0]["d"] if T else None,
           "weeks": [[x["d"], int(x["sig"]), x["s1"], x["thr"]] for x in T],
           "perf": {"signal": stat(rows(on, 3)), "signal_top1": stat(rows(on, 1)), "top1": stat(rows(T, 1)), "rest_top1": stat(rows(off, 1)), "rest_top3": stat(rows(off, 3)),
                    "signal_nonoverlap": stat(nonover(rows(on, 3), step)), "top1_nonoverlap": stat(nonover(rows(T, 1), step))},
           "base": {"up": base.get("all_hit_abs"), "beat": base.get("all_hit_exc"), "exc": base.get("all_exc")}}
    json.dump(LR.ED.clean(sig), open(P("ai-signals.json"), "w"), ensure_ascii=False)
    print(f"주간 원자료: 기준 {raw['asof']} · AI {len(raw['ai']['order'])}개 · 유동성 {len(raw['liq']['order'])}개 · 신호 {raw['ai'].get('sig')} · 채점 {len(raw['results'])}건")


if __name__ == "__main__":
    main()
