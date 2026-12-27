#!/usr/bin/env python3
"""자산운용 로봇 재설계 연구 — 도구 시험 7: 오르내릴 확률이 똑같은 가격(하루 안 390번 움직임 + 밤사이 갭)에서는 어떤 익절·손절 규칙도 돈을 벌지 못해야 한다."""
import importlib.util
import os
import sys

import numpy as np
import pandas as pd

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
_s = importlib.util.spec_from_file_location("arl", os.path.join(ROOT, "tools", "ar-lib.py")); L = importlib.util.module_from_spec(_s); sys.modules["arl"] = L; _s.loader.exec_module(L)
rng = np.random.default_rng(5); T, S, day = 9000, 390, .045; res = {}
for rep in range(4):
    gap = np.exp(rng.normal(0, .02, T) - .0002); st = np.exp(rng.normal(0, day / S ** .5, (T, S)) - day ** 2 / S / 2); path = np.cumprod(st, 1); r = gap * path[:, -1]; c = 100 * np.cumprod(r); pc = np.r_[100, c[:-1]]; o = pc * gap; P = {"O": o, "C": c, "H": o * np.maximum(1, path.max(1)), "L": o * np.minimum(1, path.min(1))}
    P["atr"] = L.atr(P["H"], P["L"], P["C"]); P["ma5"] = pd.Series(c).rolling(5).mean().to_numpy(); D = L.Deals(P, np.arange(260, T - 30), 0, 0, 0)
    for h in ("당일", "3일", "7일"):
        for tp in L.TP:
            for sl in L.SL: res.setdefault((h, tp, sl), []).append(np.nanmean(D.run(h, tp, sl)[0]))
m = {k: np.mean(v) for k, v in res.items()}; w = max(m, key=lambda k: m[k]); v = np.array(list(m.values()))
print(f"[시험 7] 공정한 가격에서 규칙 {len(m)}개의 거래당 평균: 가장 높은 것 {w} {m[w]:+.3%} · 가운데 {np.median(v):+.3%} · 가장 낮은 것 {v.min():+.3%}"); print("   손절별(7일·익절 없음)", {s: f"{m[('7일', '없음', s)]:+.3%}" for s in L.SL}); print("   당일", {s: f"{m[('당일', '없음', s)]:+.3%}" for s in L.SL})
