#!/usr/bin/env python3
"""봉인한 새 종목으로 하는 최종 확인(읽기 전용 · 한 번만). ①~④를 모두 넘은 항목만 연다.

기준: docs/2026-12-27-portfolio-robot-prereg.md §18. 자료 = pf-build.py --fresh(ev.pkl) + 봉인한 원본 일봉(raw.pkl).
사용: python tools/pf-final.py --ev /tmp/fx --raw /tmp/lab-data --env /tmp/lab-data2/env.json --out /tmp/fx [--count]
      --count = 건수만(수익률을 계산해 보여 주지 않는다)
"""
import argparse
import importlib.util
import json
import os
import pickle
import sys

import numpy as np

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


def mod(n, f):
    sp = importlib.util.spec_from_file_location(n, os.path.join(ROOT, "tools", f)); m = importlib.util.module_from_spec(sp); sys.modules[n] = m; sp.loader.exec_module(m); return m


COMBO, GROUP = ("O_BBX", "V16", "O_EXT"), "한국 중소형"


def gold(ev, env):
    """항목 1 — 강한매수 가운데 황금·황금 후보가 나머지 강한매수보다 7거래일 뒤 나은가(한·미 합). 계산은 pf-sim.py의 expA와 같은 줄."""
    P = mod("pfs", "pf-sim.py"); L, R = P.L, P.R; s = L.Data(pickle.load(open(ev, "rb")), json.load(open(env))); assert s.fresh
    base = (s.er >> 2) & 1 == 0; g = P.conds(s)["황금·황금 후보"]
    return s, base, g, L, R


def main():
    ap = argparse.ArgumentParser(); ap.add_argument("--ev", required=True); ap.add_argument("--raw", required=True); ap.add_argument("--env", required=True); ap.add_argument("--out", required=True); ap.add_argument("--jobs", type=int, default=os.cpu_count()); ap.add_argument("--count", action="store_true"); a = ap.parse_args()
    s, base, g, L, R = gold(os.path.join(a.ev, "ev.pkl"), a.env); n = {k: (int((w & base & g).sum()), int((w & base & ~g).sum())) for k, w in s.part.items()}
    # 항목 2 — 국장 중소형 절반 매도 조합
    pth = os.path.join(a.out, "pkf.pkl"); raw = pickle.load(open(os.path.join(a.raw, "raw.pkl"), "rb"))
    if not os.path.exists(pth):
        B = mod("pkb", "pk-build.py"); B.B.D0 = "2007-01-01"; T = B.run(raw, json.load(open(a.env)), a.jobs, a.out); w = np.array([bool(raw["stocks"][t].get("watch")) for t in T["t"]]); T["use"] = T["use"] & ~w[T["tid"]]
        cand = set(json.load(open(os.path.join(ROOT, "tools/candle-final-dirs.json")))["us"]) | set(json.load(open(os.path.join(ROOT, "tools/candle-p1-kr53.json")))["tickers"]); T["cand"], T["fresh"] = np.array([t in cand for t in T["t"]]), True; pickle.dump(T, open(pth, "wb"), protocol=4)
    K = mod("pks", "pk-stats.py"); S = K.Pk(pickle.load(open(pth, "rb"))); c = S.C["A"]; i = S.fire("A", COMBO); i = i[c["G"][GROUP][i]]; cells = {"F1": (3,), "F2": (1,)}
    print("항목 1 황금·황금 후보(한·미 합) 건수(황금/나머지)", n, "· 종목", {k: len(set(s.t[w & base & g])) for k, w in s.part.items()}); print("항목 2", GROUP, "· 볼밴 상단 밖 ∩ 5일 거래량 1.6배↑ ∩ 이격 25%↑ 건수", {k: int(np.isin(c["part"][i], p).sum()) for k, p in cells.items()}, "· 대상인 날", {k: int((np.isin(c["part"], p) & c["G"][GROUP]).sum()) for k, p in cells.items()})
    if a.count: return
    ex = L.trade(s, 7, cost=False) - s.E["ma7"].to_numpy(float); net = L.trade(s, 7); r1 = {}
    for k in ("F1", "F2", "합"):
        z = base & (s.part["F1"] | s.part["F2"] if k == "합" else s.part[k]); q = net[z & g]; q = q[np.isfinite(q)]; r1[k] = R.two(ex[z], g[z], s.mo[z]) + (float(q.mean()) if len(q) else np.nan, float((q > 0).mean()) if len(q) else np.nan, R.pf(q) if len(q) else np.nan)
    r2 = {k: K.cell(c, "A", i, p) for k, p in {**cells, "합": (1, 3)}.items()}; p = K.holm(np.array([r1["합"][2], K.worst("낙폭형", r2["합"])]))
    f1 = [x for x, ok in (("F1·F2 모두 > 0", r1["F1"][1] > 0 and r1["F2"][1] > 0), ("Holm p < 0.05", p[0] < .05), ("비용 뒤 평균 > 0", r1["F1"][3] > 0 and r1["F2"][3] > 0)) if not ok]
    v = [r2["F1"], r2["F2"]]; f2 = [x for x, ok in (("두 칸 30건", all(q["n"] >= 30 for q in v)), ("두 칸 수익 차이 0 이상", all(q["m"] >= 0 for q in v)), ("두 칸 낙폭 감소", all(q["dd"] > 0 for q in v)), ("같은 종목 다른 날보다", r2["합"]["ddown"] > 0), ("Holm p < 0.05", p[1] < .05)) if not ok]
    print("\n[항목 1] 황금·황금 후보 vs 나머지 강한매수 · 7거래일 · 시장 평균을 뺀 차이"); [print(f"  {k}: {q[0]}건 · 차이 {100 * q[1]:+.2f}%p(p {q[2]:.3f}) · 비용 뒤 {100 * q[3]:+.2f}% · 승률 {q[4]:.0%} · 손익비 {q[5]:.2f}") for k, q in r1.items()]; print(f"  보정 p {p[0]:.3f} → {'최종 통과' if not f1 else '못 넘음: ' + ', '.join(f1)}")
    print("\n[항목 2]", GROUP, "절반 매도(낙폭형) · 10거래일"); [print(f"  {k}: {q['n']}건 · 절반 매도 효과 {100 * q['m']:+.2f}%p(p {q['p']:.3f}) · 낙폭 감소 대조 대비 {100 * q['dd']:+.2f}%p(p {q['pdd']:.3f}) · 같은 종목 다른 날 대비 {100 * q['ddown']:+.2f}(p {q['pddown']:.3f})") for k, q in r2.items()]; print(f"  보정 p {p[1]:.3f} → {'최종 통과' if not f2 else '못 넘음: ' + ', '.join(f2)}")
    pickle.dump({"황금": r1, "절반": r2, "p": p.tolist(), "못 넘음": [f1, f2]}, open(os.path.join(a.out, "final.pkl"), "wb"), protocol=4)


if __name__ == "__main__": main()
