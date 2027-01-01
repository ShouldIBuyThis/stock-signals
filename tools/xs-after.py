#!/usr/bin/env python3
"""손절 연구 ① — 손절된 주문 전부의 '손절 뒤'(읽기 전용, 관찰). 기준: docs/2027-01-01-exit-low52-prereg.md §3
사용: node tools/xs-cases.js all.json && python3 tools/xs-after.py all.json [--json out.json]
손절한 날 안에서 손절 뒤의 움직임은 일봉으로 알 수 없어 세지 않고, 다음 거래일부터 센다. 날이 덜 찬 주문은 그 칸에서 뺀다."""
import json
import sys

import numpy as np

H = (1, 3, 5, 10, 20)


def after(e):
    D = e["D"]; x = next(i for i, r in enumerate(D) if r[0] == e["end"]); px = [v for v in e["ev"] if v["k"] in ("stop", "late", "dump")][-1]["px"]; F = D[x + 1:x + 21]; n = len(F); o = {"t": e["t"], "n": e["n"], "kd": e["kd"], "s": e["s"], "b": e["b"], "bp": e["bp"], "end": e["end"], "px": px, "r": e["r"], "left": n}
    for h in H: o[f"r{h}"] = (F[h - 1][4] / px - 1) * 100 if n >= h else None
    hi = np.array([r[2] for r in F]); lo = np.array([r[3] for r in F]); first = lambda m: int(np.argmax(m)) + 1 if m.any() else None
    o["back"], o["t1"], o["t2"] = (first(hi >= p) if n else None for p in (e["bp"], e["t1"], e["t2"])); o["worst"] = float(min(0, lo.min() / px - 1) * 100) if n else None; o["best"] = float(max(0, hi.max() / px - 1) * 100) if n else None
    o["under"] = first(lo < px) if n else None; return o


def show(R, name):
    f = lambda v: "-" if v is None or not np.isfinite(v) else f"{v:+.2f}"
    print(f"\n[{name}] {len(R)}건 · 신호 날짜 {len({r['s'] for r in R})}일 · 손절 손익 평균 {f(np.mean([r['r'] for r in R]))}%")
    for h in H:
        v = np.array([r[f"r{h}"] for r in R if r[f"r{h}"] is not None]); print(f"  {h:>2}거래일 뒤: {len(v)}건 · 평균 {f(v.mean() if len(v) else None)}% · 가운데 {f(np.median(v) if len(v) else None)}% · 판 값보다 오름 {100*(v>0).mean() if len(v) else 0:.0f}%")
    for w in (10, 20):
        g = [r for r in R if r["left"] >= w]; q = lambda k: sum(1 for r in g if r[k] is not None and r[k] <= w); print(f"  {w}거래일이 다 지난 {len(g)}건 가운데: 산 값 회복 {q('back')} · 1차 익절가 닿음 {q('t1')} · 2차 {q('t2')} · 손절가보다 더 내려감 {q('under')}")
    w = np.array([r["worst"] for r in R if r["worst"] is not None]); b = np.array([r["best"] for r in R if r["best"] is not None])
    if len(w): print(f"  손절 뒤 더 내려간 폭(지금까지): 평균 {w.mean():.2f}% · 가운데 {np.median(w):.2f}% · 가장 깊음 {w.min():.1f}%  |  반대로 오른 폭: 가운데 {np.median(b):+.2f}% · 가장 큼 {b.max():+.1f}%")


if __name__ == "__main__":
    A = json.load(open(sys.argv[1]))["all"]; R = [after(e) for e in A if e["kind"] == "stop"]; G = {"us": "미국 주식", "kr": "한국 주식", "etf": "일반 ETF(미국)", "kretf": "일반 ETF(한국)", "lev": "레버리지 ETF"}
    show(R, "손절 전체"); [show([r for r in R if r["kd"] == k], G.get(k, k)) for k in sorted({r["kd"] for r in R})]; M = [after(e) for e in A if e["kind"] == "miss" and e["end"]]; show(M, "따로: 손절 미체결 뒤 정리") if M else None
    late = [r for r in R if r["r1"] is not None]; print("\n가장 크게 되돌아간 5건:", [(r["t"], r["end"], round(r["best"], 1)) for r in sorted(late, key=lambda r: -r["best"])[:5]]); print("손절 뒤 가장 더 내려간 5건:", [(r["t"], r["end"], round(r["worst"], 1)) for r in sorted(late, key=lambda r: r["worst"])[:5]])
    if "--json" in sys.argv: json.dump(R, open(sys.argv[sys.argv.index("--json") + 1], "w"), ensure_ascii=False)
