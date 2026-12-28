#!/usr/bin/env python3
"""로봇 모의매매 기록에 '산 날 근거'를 붙인다(읽기 전용 · 새 매매도 새 산식도 없음).

매매 목록(tools/rt-why.json)은 이미 끝난 연구의 계좌 기록이다. 여기서는 그 매매의 신호일에 사이트 산식이 무엇을 보였는지만 찾는다.
- 신호표: 교집합 연구의 하루 표(tab.pkl · tools/ix-build.py) — 등급·다중 단계·캔들 신호·오늘의 신호·캔들 모양·그날까지의 적중률
- 사건표: 자산운용 연구의 사건표(ev.pkl · tools/pf-build.py) — 개별주 교집합 로봇이 실제로 센 근거 여섯 개
원장 기록이 아니라 '지금 산식을 그날까지의 자료에만 돌린 값'이다. 찾지 못한 것은 비워 둔다.
사용: python tools/rt-why.py --tab /tmp/lab-data2/tab.pkl --ev /tmp/lab-data
"""
import argparse
import base64
import gzip
import importlib.util
import json
import os
import pickle
import sys

import numpy as np

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


def mod(n, f): sp = importlib.util.spec_from_file_location(n, os.path.join(ROOT, "tools", f)); m = importlib.util.module_from_spec(sp); sys.modules[n] = m; sp.loader.exec_module(m); return m


def cell(z, X, i, k=10):
    """그날(i)까지의 화면 방식 적중률: 가장 높은 칸 → [%, 그 칸의 표본 수, 신호 단계, 거래일]."""
    s, C, cb = z["sig"], z["C"].astype(float), np.cumsum(z["bad"]); eh = s[:, X.J["eh"]].astype(int); best = None
    for q in (1, 2, 3):
        for b, h in enumerate(X.HIT):
            j = np.where((s[:i + 1, 0] == 5) & (s[:i + 1, X.J["blk"]] == 0) & (s[:i + 1, X.J["tier"]] >= q) & ((eh[:i + 1] >> b) & 1 == 0))[0]; j = j[j + h <= i]; j = j[cb[j + h] == cb[j]]
            if len(j) < k: continue
            r = C[j + h] / C[j] - 1; w, l = int((r > .01).sum()), int((r < -.01).sum())
            if w + l and (best is None or X.jsround(100 * w / (w + l)) > best[0]): best = [int(X.jsround(100 * w / (w + l))), len(j), q, h]
    return best


def main():
    a = argparse.ArgumentParser(); a.add_argument("--tab", required=True); a.add_argument("--ev", required=True); a = a.parse_args(); np.seterr(all="ignore")
    X = mod("ixl", "ix-lib.py"); T = pickle.load(open(a.tab, "rb")); S = T["S"]; IN = json.load(open(os.path.join(ROOT, "tools/rt-why.json"))); P = mod("pfs", "pf-sim.py"); ev = P.load(a.ev); at = {(t, int(d)): i for i, (t, d) in enumerate(zip(ev.t, ev.di[:, 1]))}; out = {}; hb = {}; qd = np.array(sorted(T["qt"]))
    for b, L in IN.items():
        R = []; miss = 0
        for t, s, d, x in L:
            z = S.get(t); o = {}; i = at.get((t, d))
            if z is not None:
                k = int(np.searchsorted(z["day"], d))
                if 0 < k < len(z["day"]) and z["day"][k] == d:
                    j = k - 1; g = z["sig"][j]; c = z["code"].get(j, ("", "", "")); m = float(z["mult"][k]); e = int(np.searchsorted(z["day"], x)); assert not s or int(z["day"][j]) == s, (b, t, s, int(z["day"][j]))
                    if t not in hb: hb[t] = X.hits(z)[0][10]
                    h = cell(z, X, j); assert (h[0] if h else -1) == int(hb[t][j]), ("적중률 두 계산", t, d, h, int(hb[t][j]))
                    o = {"n": e - k, "s": int(z["day"][j]), "g": int(g[0]), "q": int(g[X.J["tier"]]), "c": c[0], "u": c[1], "m": c[2], "h": h, "p": round(float(z["O"][k]) * m, 4), "xp": round(float(z["C"][e]) * float(z["mult"][e]), 4) if e < len(z["day"]) and z["day"][e] == x else None}
            if i is not None and b in ("x2", "x3", "r4", "r5"): o["v"] = int(sum(int(ev.ev[n][i, 0]) << n for n in range(6))); o["au"] = int(ev.gold[i, 0]); o["hr"] = [round(float(ev.hr[i]) * 100), int(np.nan_to_num(ev.nh[i]))]; o["bb"] = round(float(ev.g("bb_pos")[i, 0]), 1)
            if b in ("e2", "x1", "r5", "r1", "r2"):
                k = int(np.searchsorted(qd, d)) - 1
                if k >= 0: o["nq"] = [int(v) for v in T["qt"][int(qd[k])][:2]]
            miss += not o; R.append(o)
        out[b] = R; print(b, len(R), "못 찾은 것", miss, json.dumps(R[-1], ensure_ascii=False)[:260])
    s = json.dumps(out, ensure_ascii=False, separators=(",", ":")); print(len(s) // 1024, "KB"); print("@@WHY" + base64.b64encode(gzip.compress(s.encode(), 9)).decode() + "@@")


if __name__ == "__main__": main()
