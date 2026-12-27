#!/usr/bin/env python3
"""자산운용 로봇 재설계 연구 ⑦ 강세장 등급 제한으로 놓친 몫(읽기 전용) — 강한매수 조건을 채웠지만 매수관심으로 내려간 날의 이후 성적.

기준: docs/2026-12-28-asset-robot-prereg.md §7. 산식은 그대로 두고, 앞 연구 pf-build.py가 '등급 5'만 고르던 자리를 '등급 4인데 원점수 등급이 5'로 바꿔 사건만 뽑는다.
사용: python tools/ar-cap.py --data /tmp/lab-data --out /tmp/arcap [--jobs 4]
"""
import argparse
import importlib.util
import os
import pickle
import sys

import numpy as np

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


def mod(n, f, sub=()):
    p = os.path.join(ROOT, "tools", f); s = open(p).read()
    for a, b in sub: assert s.count(a) >= 1, a; s = s.replace(a, b)
    sp = importlib.util.spec_from_file_location(n, p); m = importlib.util.module_from_spec(sp); sys.modules[n] = m; exec(compile(s, p, "exec"), m.__dict__); return m


L = mod("arl", "ar-lib.py"); R = L.R


def main():
    ap = argparse.ArgumentParser(); ap.add_argument("--data", required=True); ap.add_argument("--out", required=True); ap.add_argument("--jobs", type=int, default=4); a = ap.parse_args(); tmp = os.path.join(a.out, "_tmp"); os.makedirs(tmp, exist_ok=True)
    PB = mod("pfb", "pf-build.py", [("        if g[0] != 5: continue\n", "        if not (g[0] == 4 and max(g[1], g[2]) == 5): continue\n")]); raw = pickle.load(open(os.path.join(a.data, "raw.pkl"), "rb")); raw = {"stocks": {t: o for t, o in raw["stocks"].items() if not t.endswith((".KS", ".KQ"))}, "ext": raw["ext"]}
    T = PB.run(raw, a.jobs, tmp, None); E, A = T["E"], T["A"]; ix = {k: i for i, k in enumerate(T["cols"])}; q = T["index"]["QQQ"]; d = sorted(q); dn = np.array([int(x.replace("-", "")) for x in d]); o, c = (np.array([q[x][k] for x in d], float) for k in (0, 1)); g = L.levels(c); pos = {int(x): i for i, x in enumerate(dn)}
    day = np.nan_to_num(A[:, 0, ix["day"]]).astype(int); i = np.array([pos.get(x, -1) for x in day]); lv = np.where(i >= 0, g[i], 0); O, C = A[:, 1, ix["O"]], A[:, :, ix["C"]]; watch = E["watch"].to_numpy(bool); path = E["path"].to_numpy(); mo = day // 100
    print("내려간 신호", len(E), "· 국면", {L.NAME.get(z, "자료 부족"): int((lv == z).sum()) for z in (4, 3, 2, 1, 0)}, "(강세가 아닌 것은 빅테크·전기차의 볼밴 상한)"); pickle.dump({"E": E, "A": A, "cols": T["cols"], "lv": lv}, open(os.path.join(a.out, "cap.pkl"), "wb"), protocol=4)
    cost = .0026
    for nm, w in (("전체 미국 종목", np.ones(len(E), bool)), ("관심종목", watch), ("관심종목 밖", ~watch), ("추세형(눌림목)", path == "추세"), ("반등형", path == "반등")):
        for pn, (x, y) in (("2016~2020", (20160101, 20201231)), ("2021~2026", (20210101, 20261224))):
            k = w & (lv == 4) & (day >= x) & (day <= y); s = []
            for h in (3, 5, 7, 10, 20):
                r = C[:, min(h, 21)] / O - 1 - cost; j = np.minimum(i + h, len(c) - 1); b = np.where(i + h < len(c), c[j] / o[np.minimum(i + 1, len(c) - 1)] - 1, np.nan); n, m, p = R.clus((r - b)[k], mo[k]); s.append(f"{h}일 {L.pct(np.nanmean(r[k]), 2)}(QQQ 대비 {L.pct(m, 2)} p {p:.2f}, 승률 {np.nanmean(r[k][np.isfinite(r[k])] > 0):.0%})")
            print(f"  {nm:12s} {pn} {int(k.sum()):5d}건 · " + " · ".join(s))


if __name__ == "__main__": main()
