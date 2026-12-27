#!/usr/bin/env python3
"""종목 교체·복합 로봇 연구 ⓪ 시장 자료(CI 전용 · 읽기 전용) — 날짜별 유동성 국면 · 실물경제 방향 · AI 종합 v2 주간 순위.

기준: docs/2026-12-27-portfolio-robot-prereg.md §2·§5. 계산은 tools/liquidity-research.py(고정된 AI v2 정의)를 그대로 불러 쓰고,
중간 값(주간 표본일 · ENS2 60일 점수 · 관망 여부 · 실물경제 고정가중 점수)만 꺼낸다. 저장소 파일은 쓰지 않는다.
사용: python tools/pf-env.py --out /tmp/pf   (scikit-learn 1.9.1 필요)
"""
import argparse
import importlib.util
import json
import os
import sys

import numpy as np

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, ROOT)


def main():
    ap = argparse.ArgumentParser(); ap.add_argument("--out", required=True); ap.add_argument("--synthetic", action="store_true"); a = ap.parse_args(); os.makedirs(a.out, exist_ok=True)
    sp = importlib.util.spec_from_file_location("lqr", os.path.join(ROOT, "tools/liquidity-research.py")); R = importlib.util.module_from_spec(sp); sys.modules["lqr"] = R; sp.loader.exec_module(R)
    got = {}; f0, p0 = R.research_v2, R.liquidity_panel

    def study(M, names):
        r = f0(M, names)
        if M["mkt"] == "us":
            S = r[1]; sd = M["dates"]; q = json.load(open(os.path.join(ROOT, "tools/ai-freeze.json")))["display"]
            pk = R.picks_v2(S[q["model"]][q["h"]], M["L"][q["h"]], sd, q["q"]); E, Z = M["F"]["E_acc"], M["F"]["E_z"]; K = list(M["keys"])   # E_acc = 실물경제 점수의 13주 변화(테마별 원값)
            got["ai"] = {str(sd[w].date()): [K[j] for j in c] for w, c, _ in pk}                                        # 빈 목록 = 관망
            got["econ"] = {str(sd[w].date()): [round(float(np.mean(E[w][np.isfinite(E[w])] > 0)), 4), int(np.isfinite(E[w]).sum())] for w in range(len(sd)) if np.isfinite(E[w]).sum() >= 10}
            got["econ_raw"] = {str(sd[w].date()): round(float(np.mean(Z[w][np.isfinite(Z[w])] > 0)), 4) for w in range(len(sd)) if np.isfinite(Z[w]).sum() >= 10}
        return r

    def panel(repo):
        r = p0(repo)
        if r[0] is not None: got["liq"] = {str(i.date()): int(v) for i, v in r[0]["reg"].items() if v == v}
        return r
    R.research_v2, R.liquidity_panel = study, panel
    t = os.path.join(a.out, "_env"); os.makedirs(t, exist_ok=True)
    sys.argv = ["liquidity-research.py", "--repo", ROOT, "--out", t + "/r.json", "--forward-out", t + "/f.json", "--versions-out", t + "/v.json", "--markets", "us"] + (["--synthetic"] if a.synthetic else [])
    R.main()
    got["etf"] = {x["key"]: x["etf"] for x in R.ED.THEMES}; got["name"] = {x["key"]: x["name"] for x in R.ED.THEMES}
    for k in ("r", "f", "v"):
        if os.path.exists(f"{t}/{k}.json"): os.remove(f"{t}/{k}.json")
    os.rmdir(t); json.dump(got, open(os.path.join(a.out, "env.json"), "w"), ensure_ascii=False)
    for k in ("liq", "econ", "econ_raw", "ai"): d = sorted(got.get(k, {})); print("자료", k, len(d), d[:1], d[-1:])
    v = list(got["liq"].values()); print("유동성 국면 −1·0·+1", [v.count(x) for x in (-1, 0, 1)]); e = [x[0] for x in got["econ"].values()]
    print("실물경제가 13주 전보다 나아진 테마 비율 사분위", [round(float(x), 3) for x in np.quantile(e, [0, .25, .5, .75, 1])], "· 평년보다 높은 테마 비율", [round(float(x), 3) for x in np.quantile(list(got["econ_raw"].values()) or [0], [0, .25, .5, .75, 1])])
    print("AI 픽 있는 주", sum(bool(x) for x in got["ai"].values()), "/", len(got["ai"]))


if __name__ == "__main__": main()
