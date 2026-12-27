#!/usr/bin/env python3
"""자산운용 로봇 재설계 연구 ② 테마 모델 점수(CI 전용 · 읽기 전용) — 옵션·경제 핵심 순위와 AI 종합 v2가 주마다 매긴 점수를 그대로 꺼낸다.

기준: docs/2026-12-28-asset-robot-prereg.md §3. 계산은 tools/liquidity-research.py(고정된 AI v2)와 lead-research.py를 불러 쓴다. 저장소 파일은 쓰지 않는다.
사용: python tools/ar-env.py --out /tmp/arenv   (scikit-learn 1.9.1 필요)
"""
import argparse
import importlib.util
import json
import os
import pickle
import sys

import numpy as np

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, ROOT)
KEEP = ["T_rs20", "T_rs60", "T_rs120", "T_rsacc", "T_ma200", "T_breadth", "O_ivhv", "O_vrp_x", "O_term_x", "E_z", "E_acc"]


def main():
    ap = argparse.ArgumentParser(); ap.add_argument("--out", required=True); ap.add_argument("--synthetic", action="store_true"); a = ap.parse_args(); os.makedirs(a.out, exist_ok=True)
    sp = importlib.util.spec_from_file_location("lqr", os.path.join(ROOT, "tools/liquidity-research.py")); R = importlib.util.module_from_spec(sp); sys.modules["lqr"] = R; sp.loader.exec_module(R)
    got = {}; f0, p0 = R.research_v2, R.liquidity_panel; LR = R.LR

    def study(M, names):
        r = f0(M, names)
        if M["mkt"] == "us":
            S, X = r[1], r[4]; q = json.load(open(os.path.join(ROOT, "tools/ai-freeze.json")))["display"]; sd = M["dates"]
            got.update(dates=[str(d.date()) for d in sd], keys=list(M["keys"]), F={k: np.asarray(M["F"][k], float) for k in KEEP if k in M["F"]}, regime=np.asarray(M["regime"]))
            got["S"] = {k: np.asarray(LR.fixed_score(X, k), float) for k in ("MOM", "TECH_F", "OPT_F", "ECON_F")}; got["S"]["ENS2"] = np.asarray(S[q["model"]][q["h"]], float)
            got["ai"] = {str(sd[w].date()): [M["keys"][j] for j in c] for w, c, _ in R.picks_v2(S[q["model"]][q["h"]], M["L"][q["h"]], sd, q["q"])}; got["freeze"] = q
        return r

    def panel(repo):
        r = p0(repo)
        if r[0] is not None: got["liq"] = {str(i.date()): int(v) for i, v in r[0]["reg"].items() if v == v}
        return r
    R.research_v2, R.liquidity_panel = study, panel; t = os.path.join(a.out, "_env"); os.makedirs(t, exist_ok=True); keep = sys.stdout
    sys.argv = ["liquidity-research.py", "--repo", ROOT, "--out", t + "/r.json", "--forward-out", t + "/f.json", "--versions-out", t + "/v.json", "--markets", "us"] + (["--synthetic"] if a.synthetic else [])
    R.main(); sys.stdout = keep
    got["etf"] = {x["key"]: x["etf"] for x in R.ED.THEMES}; got["name"] = {x["key"]: x["name"] for x in R.ED.THEMES}
    for k in ("r", "f", "v"):
        if os.path.exists(f"{t}/{k}.json"): os.remove(f"{t}/{k}.json")
    os.rmdir(t); pickle.dump(got, open(os.path.join(a.out, "env2.pkl"), "wb"), protocol=4)
    print("주", len(got["dates"]), got["dates"][0], got["dates"][-1], "· 테마", len(got["keys"])); [print(" ", k, "값 있는 첫 주", got["dates"][int(np.argmax(np.isfinite(v).any(1)))], "· 채움", round(float(np.isfinite(v).mean()), 2)) for k, v in {**got["F"], **got["S"]}.items()]
    print("AI 픽 있는 주", sum(bool(x) for x in got["ai"].values()), "/", len(got["ai"]), "· 유동성", len(got.get("liq", {})))


if __name__ == "__main__": main()
