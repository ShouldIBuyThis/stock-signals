#!/usr/bin/env python3
"""황금신호 정밀화 2차 시험 — 값에 배수를 곱해도(엔→원 환산) 등급·신호가 그대로인가(읽기 전용 · 수익률을 계산하지 않는다).

기준: docs/2026-12-30-gold-frontier-prereg.md §7. 하루 표는 tools/ix-build.py run() 그대로. 사용: python tools/gf-scale.py --raw /tmp/lab-data/ix.pkl
"""
import os
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__))); P = os.path.join(ROOT, "tools/ix-build.py"); S = open(P).read(); A = sys.argv[sys.argv.index("--raw") + 1]
for a, b in [("D0X = None ", 'D0X = ("2001-06-01", "2001-03-01") '), ('if __name__ == "__main__": main()', "")]: assert S.count(a) == 1, a; S = S.replace(a, b)
if __name__ == "__main__":
    __file__ = P; exec(compile(S, P, "exec"), globals()); import tempfile
    raw = pickle.load(open(A, "rb")); T = tempfile.mkdtemp(); N = sorted((t for t, o in raw["stocks"].items() if o["role"] == "새 종목"), key=lambda t: hashlib.sha1(t.encode()).hexdigest())[:40]; W = [t for t, o in raw["stocks"].items() if o.get("watch") and B.mkt(t) == "US"]; x = run(raw, 4, T, True, only=set(N + W))
    for t in N: raw["stocks"][t]["df"] = raw["stocks"][t]["df"].copy(); raw["stocks"][t]["df"][["Open", "High", "Low", "Close"]] *= 10
    y = run(raw, 4, T, True, only=set(N + W)); n = bad = g = 0; F = {}
    for t in x["S"]:
        u, v = x["S"][t], y["S"].get(t)
        if v is None: continue
        d, i, j = np.intersect1d(u["day"][u["liq"]], v["day"], return_indices=True); i = np.flatnonzero(u["liq"])[i]; q = u["sig"][i] != v["sig"][j]; n += len(d); bad += int(q.any(1).sum()); g += int((q[:, [0, 3, 13]]).any(1).sum())
        for k in np.flatnonzero(q.any(0)): F[SIG[k]] = F.get(SIG[k], 0) + int(q[:, k].sum())
    print(f"[시험] 값에 ×10: 종목 {len(x['S'])} · 비교한 날 {n:,} · 하나라도 다른 날 {bad} ({bad / max(n, 1):.3%}) · 등급·다중·매수 신호가 다른 날 {g} ({g / max(n, 1):.3%}) · 항목별 {F}"); sys.exit(0 if n > 1000 and g / n < .002 else 1)
