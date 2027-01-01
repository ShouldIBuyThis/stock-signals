#!/usr/bin/env python3
"""보유 전략 표 두 개를 견줘 어디가 얼마나 다른지 보고, 새 표를 로그로 내보낸다(읽기 전용)."""
import base64, gzip, json, sys
import numpy as np
a, b = (json.load(open(p, encoding="utf-8")) for p in sys.argv[1:3]); D = []
for k in set(a["T"]) & set(b["T"]):
    for i, (x, y) in enumerate(zip(a["T"][k], b["T"][k])):
        if x.get("hi") is not None and y.get("hi") is not None: D.append((abs(x["hi"] - y["hi"]), k, i, [x[q] for q in ("lo", "hi", "n", "m", "t")], [y[q] for q in ("lo", "hi", "n", "m", "t")]))
D.sort(key=lambda d: -d[0]); v = np.array([d[0] for d in D]); print("회복 칸 비교", len(v), "· 가운데", np.round(np.median(v) * 100, 2), "· 8%p 넘는 칸", int((v > .08).sum()), "· 5%p 넘는 칸", int((v > .05).sum()))
for d in D[:14]: print(" ", round(d[0] * 100, 1), d[1], d[2], d[3], "→", d[4])
W = sorted(((abs(a["W"][k][w][f] - b["W"][k][w][f]), k, w, f, a["W"][k][w]["n"], b["W"][k][w]["n"]) for k in set(a["W"]) & set(b["W"]) for w in a["W"][k] if w in b["W"][k] for f in ("mean", "med")), reverse=True); print("방법 칸 비교", len(W), W[:4])
print("지금 값 · 이전에만", sorted(set(a["now"]) - set(b["now"]))[:20], "· 새로", len(set(b["now"]) - set(a["now"])), "· 종류 바뀜", [t for t in set(a["now"]) & set(b["now"]) if a["now"][t][0] != b["now"][t][0]])
s = base64.b64encode(gzip.compress(open(sys.argv[2], "rb").read(), 9)).decode(); print("크기", len(s)); [print("HT|" + s[i:i + 4000]) for i in range(0, len(s), 4000)]
