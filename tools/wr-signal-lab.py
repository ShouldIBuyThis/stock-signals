"""AI 종합 분석 v2(고정)의 주별 신호 기록을 그대로 꺼내는 읽기 전용 도구.

tools/liquidity-research.py의 main()을 고치지 않고 돌린 뒤, 그 안에서 만들어진 점수·선정 결과(store)를 받아 적는다.
모델·문턱·관망 규칙·비용은 원래 도구 그대로다. 새 점수나 새 판정을 만들지 않는다.
  python tools/wr-signal-lab.py --out DIR [--synthetic]
내보내는 것: DIR/ai-weeks.json(주별 1위·문턱·선정·60거래일 결과), DIR/fams.json(유형별 1위·상위3 참고 성적), DIR/full.json(가장 최근 두 주 전체 순위)
"""
import argparse, importlib.util, json, math, os, sys
import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
sp = importlib.util.spec_from_file_location("liq_research", os.path.join(HERE, "liquidity-research.py"))
Q = importlib.util.module_from_spec(sp)
sp.loader.exec_module(Q)
LR = Q.LR
rnd = LR.rnd
CAP = {}
_live = Q.live_lists_v2


def cap_live(M, R_, S, cal_objs, last_models, X, reps, names, live_date, store):
    out = _live(M, R_, S, cal_objs, last_models, X, reps, names, live_date, store)
    CAP[M["mkt"]] = (M, R_, S, store, names, live_date)
    return out


Q.live_lists_v2 = cap_live


def stat(rows):
    """rows = [(주, 테마, 비용 뺀 수익, 비용 뺀 초과수익)]"""
    if not rows:
        return {"n": 0}
    R, E = np.array([r[2] for r in rows]), np.array([r[3] for r in rows])
    w = sorted({r[0] for r in rows})
    cut = w[len(w) // 2]
    h1, h2 = R[[r[0] < cut for r in rows]], R[[r[0] >= cut for r in rows]]
    pr = lambda a: rnd(float((a > 0).mean() * 100), 1) if len(a) else None
    return {"n": len(rows), "weeks": len(w), "up": pr(R), "beat": pr(E), "mean": rnd(R.mean() * 100, 2), "exc": rnd(E.mean() * 100, 2),
            "med_exc": rnd(float(np.median(E)) * 100, 2), "worst": rnd(R.min() * 100, 1), "half": [pr(h1), pr(h2)]}


def nonover(rows, step):
    """겹치지 않게 step주마다 하나만 남긴다(독립 표본에 가까운 수)."""
    out, last = [], -10 ** 9
    for r in sorted(rows):
        if r[0] == last or r[0] - last >= step:
            out.append(r)
            last = r[0]
    return out


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--out", required=True)
    ap.add_argument("--synthetic", action="store_true")
    a = ap.parse_args()
    os.makedirs(a.out, exist_ok=True)
    tmp = os.path.join(a.out, "tmp")
    os.makedirs(tmp, exist_ok=True)
    sys.argv = ["liquidity-research.py", "--repo", os.path.dirname(HERE), "--markets", "us", "--out", os.path.join(tmp, "r.json"),
                "--forward-out", os.path.join(tmp, "f.json"), "--versions-out", os.path.join(tmp, "v.json")] + (["--synthetic"] if a.synthetic else [])
    Q.main()
    M, R_, S, store, names, live = CAP["us"]
    sd, keys = M["dates"], M["keys"]
    d = R_["display"]["composite2"]
    h, nm, q = d["h"], d["model"], d["q"]
    Lh, sc = M["L"][h], S[nm][h]
    test0, val0 = np.datetime64(LR.TEST_START), np.datetime64(LR.VAL_START)
    hist, wk = [], []
    for w, ch, nv in store[(nm, h, q)][0]:
        s = sc[w]
        idx = np.where(np.isfinite(s))[0]
        o = idx[np.argsort(-s[idx], kind="stable")][:3]
        top1 = float(s[o[0]])
        thr = float(np.quantile(hist[-104:], q)) if len(hist) >= 26 else None
        hist.append(top1)
        f = lambda j: None if not np.isfinite(Lh["ret"][w, j]) else [rnd(Lh["ret"][w, j] * 100, 2), rnd(Lh["exc"][w, j] * 100, 2)]
        wk.append({"d": str(sd[w].date()), "top": [keys[j] for j in o], "s1": rnd(top1, 5), "thr": None if thr is None else rnd(thr, 5),
                   "sig": bool(ch), "r": [f(j) for j in o], "w": int(w)})
    rowsOf = lambda W, k: [(x["w"], x["top"][i], x["r"][i][0] / 100, x["r"][i][1] / 100) for x in W for i in range(k) if x["r"][i]]
    T = [x for x in wk if np.datetime64(x["d"]) >= test0]
    V = [x for x in wk if val0 <= np.datetime64(x["d"]) < test0]
    step = math.ceil(h / 5)
    out = {"model": nm, "h": h, "q": q, "cost_pct": LR.COST["us"] * 100, "test_from": str(LR.TEST_START.date()), "live": str(live.date()),
           "note": "2021년 이후 결과는 모델을 고를 때 이미 본 자료다. 새 독립 검증이 아니다.",
           "test": {"signal": stat(rowsOf([x for x in T if x["sig"]], 3)), "signal_top1": stat(rowsOf([x for x in T if x["sig"]], 1)),
                    "rest_top1": stat(rowsOf([x for x in T if not x["sig"]], 1)), "rest_top3": stat(rowsOf([x for x in T if not x["sig"]], 3)),
                    "all_top1": stat(rowsOf(T, 1)), "all_top3": stat(rowsOf(T, 3)),
                    "signal_nonoverlap": stat(nonover(rowsOf([x for x in T if x["sig"]], 3), step)),
                    "all_top1_nonoverlap": stat(nonover(rowsOf(T, 1), step))},
           "val": {"signal": stat(rowsOf([x for x in V if x["sig"]], 3)), "all_top1": stat(rowsOf(V, 1)), "rest_top1": stat(rowsOf([x for x in V if not x["sig"]], 1))},
           "base": R_["baselines"][str(h)], "years": {}, "weeks": [{k: v for k, v in x.items() if k != "w"} for x in wk]}
    for y in range(2021, 2028):
        W = [x for x in T if x["d"].startswith(str(y))]
        if W:
            out["years"][str(y)] = {"weeks": len(W), "sig": sum(x["sig"] for x in W), "signal": stat(rowsOf([x for x in W if x["sig"]], 3)),
                                    "top1": stat(rowsOf(W, 1))}
    json.dump(LR.ED.clean(out), open(os.path.join(a.out, "ai-weeks.json"), "w"), ensure_ascii=False)
    # 유형별 참고 — 문턱 없이 매주 1위·상위 3개를 골랐다면(이미 본 구간)
    fam = {}
    for m in ("MOM", "TECH_F", "OPT_F", "ECON_F", "LIQ_F", "LOGIT_L", "COMP2_F", "ENS2"):
        if m not in S:
            continue
        fam[m] = {}
        for hh in (20, 60):
            L2, s2 = M["L"][hh], S[m][hh]
            r1, r3 = [], []
            for w in range(len(sd)):
                if sd[w] < LR.TEST_START:
                    continue
                s = s2[w]
                idx = np.where(np.isfinite(s))[0]
                if len(idx) < 5:
                    continue
                o = idx[np.argsort(-s[idx], kind="stable")][:3]
                for i, j in enumerate(o):
                    if np.isfinite(L2["ret"][w, j]):
                        r = (w, keys[j], float(L2["ret"][w, j]), float(L2["exc"][w, j]))
                        r3.append(r)
                        if i == 0:
                            r1.append(r)
            fam[m][str(hh)] = {"top1": stat(r1), "top3": stat(r3)}
    json.dump(LR.ED.clean({"fam": fam, "base": {k: R_["baselines"][k]["test"] for k in ("20", "60")}}), open(os.path.join(a.out, "fams.json"), "w"), ensure_ascii=False)
    full = {}
    for fm in ("composite2", "liquidity"):
        dd = R_["display"][fm]
        s2 = S[dd["model"]][dd["h"]]
        for w in (len(sd) - 2, len(sd) - 1):
            idx = np.where(np.isfinite(s2[w]))[0]
            full.setdefault(fm, {})[str(sd[w].date())] = [keys[j] for j in idx[np.argsort(-s2[w][idx], kind="stable")]]
    json.dump(full, open(os.path.join(a.out, "full.json"), "w"), ensure_ascii=False)
    sig = [x["d"] for x in T if x["sig"]]
    print("@@SUM", json.dumps({k: out[k] for k in ("model", "h", "q", "cost_pct", "live", "test", "val", "base", "years")}, ensure_ascii=False))
    print("@@FAM", json.dumps({"fam": fam}, ensure_ascii=False, default=str))
    print("@@FULL", json.dumps(full, ensure_ascii=False))
    print("@@SIG", ",".join(sig))
    for i in range(0, len(T), 60):
        print("@@WK", json.dumps([[x["d"], x["top"], x["s1"], x["thr"], int(x["sig"]), x["r"]] for x in T[i:i + 60]], ensure_ascii=False))


if __name__ == "__main__":
    main()
