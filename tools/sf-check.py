#!/usr/bin/env python3
"""강한매수 실패 연구 — 핵심 숫자를 sf-stats.py와 다른 코드로 다시 세어 대조하고, 공통 조건을 묶음마다 잰다(이미 ④를 연 조건만).

사용: python tools/sf-check.py --ev /tmp/lab-data
"""
import argparse
import os
import pandas as pd

ap = argparse.ArgumentParser(); ap.add_argument("--ev", required=True); a = ap.parse_args()
E = pd.read_pickle(os.path.join(a.ev, "events.pkl")); K = pd.read_pickle(os.path.join(a.ev, "peak.pkl"))
E["late"] = E["d"] >= "2022-01-01"; K["late"] = K["d"] >= "2022-01-01"
E["y"] = E["r5"].map(lambda r: None if r != r else 1 if r < -.01 else 0 if r > .01 else None)      # 1 = 실패


def rate(x): x = [v for v in x if v is not None and v == v]; return (len(x), 100 * sum(x) / len(x) if x else float("nan"))


def line(name, e, conds):
    hit = e; miss_idx = set(e.index)
    for c in conds: hit = hit[hit[c]]
    miss = e[~e.index.isin(hit.index)]; n, f = rate(hit["y"]); m, g = rate(miss["y"])
    print(f"  {name:28} 걸린 {n:5}건 {f:5.1f}% · 나머지 {m:6}건 {g:5.1f}% · 차이 {f - g:+.1f}" if n and m else f"  {name} 자료 없음"); return n, f, g


R, T = E[E["path"] == "반등"], E[E["path"] == "추세"]; final = lambda e: e[~e["seen"] & e["late"]]
print("[대조] ①②③ 합침 · 반등"); q = R[R["seen"] | ~R["late"]]
for c in (["K1"], ["K2"], ["K5"], ["V1"], ["B1"], ["S3"], ["M1"], ["P1"], ["P3"], ["V1", "R1", "P1"]): line("∧".join(c), q, c)
print("[대조] ④ · 반등")
line("개별주 K5∧V2∧B3", final(R[R["kind"] == "주식"]), ["K5", "V2", "B3"]); line("횡보장 K3∧S3", final(R[R["reg"] == "횡보장"]), ["K3", "S3"])
z = final(R[(R["m"] == "KR") & (R["size"] == "소형")]); line("한국 소형 K4∧P1", z, ["K4", "P1"]); line("한국 V1∧P3", final(R[R["m"] == "KR"]), ["V1", "P3"])
print("[공통 조건을 묶음마다 · ④] 30건 미만은 표본 부족")
G = {"전체": lambda e: e, "미국": lambda e: e[e["m"] == "US"], "한국": lambda e: e[e["m"] == "KR"], **{s: (lambda e, s=s: e[e["size"] == s]) for s in ("대형", "중형", "소형")},
     **{s: (lambda e, s=s: e[e["vol"] == s]) for s in E["vol"].dropna().unique()}, **{s: (lambda e, s=s: e[e["style"] == s]) for s in E["style"].dropna().unique()},
     **{s: (lambda e, s=s: e[e["kind"] == s]) for s in E["kind"].unique()}, **{s: (lambda e, s=s: e[e["reg"] == s]) for s in E["reg"].dropna().unique()}}
for nm, e, c in (("반등 K5∧B1∧S1", R, ["K5", "B1", "S1"]), ("추세 V1∧S2∧M1", T, ["V1", "S2", "M1"])):
    print(" ", nm)
    for g, f in G.items(): line(g, final(f(e)), c)
print("[대조] 고점 ④ · 20일 뒤 하락")
F = K[~K["seen"] & K["late"]]
for g, f in (("전체", F), ("하락장", F[F["reg"] == "하락장"])):
    on = f[f["EXT"]].sort_values(["t", "i"]); keep = []; last = {}
    for ix, t, i in zip(on.index, on["t"], on["i"]):
        if i - last.get(t, -99) > 5: keep.append(ix); last[t] = i
    on = f.loc[keep]; off = f[~f["EXT"]]; print(f"  {g} EXT {len(on)}건 하락 {100 * (on['r20'] < 0).mean():.1f}% · 평소 {100 * (off['r20'] < 0).mean():.1f}%")
print("[표본] 종목", E["t"].nunique(), "· 날", E["d"].nunique(), "· ④ 반등 종목", final(R)["t"].nunique(), "· 성일하이텍 포함", (E["t"] == "365340.KQ").any(), "· 구분값", {c: E[c].dropna().unique().tolist() for c in ("size", "vol", "style", "kind", "reg")})
print("[기간별] 이미 ④를 연 조건 · 실패율(걸린/나머지) 1·3·5·10·20일 · 괄호는 다음날 시가에 산 5일")
f1 = lambda r: None if r != r else 1 if r < -.01 else 0 if r > .01 else None
KS = lambda e: e[(e["m"] == "KR") & (e["size"] == "소형")]
for nm, f, c in (("한국 소형 K4∧P1", KS, ["K4", "P1"]), ("한국 소형 K4∧R1∧P1", KS, ["K4", "R1", "P1"]), ("한국 소형 K1∧P3", KS, ["K1", "P3"]),
                 ("개별주 K5∧V2∧B3", G["주식"], ["K5", "V2", "B3"]), ("횡보장 K3∧S3", G["횡보장"], ["K3", "S3"])):
    for part, e in (("①②③", f(R[R["seen"] | ~R["late"]])), ("④", f(final(R)))):
        h = e
        for x in c: h = h[h[x]]
        o = e[~e.index.isin(h.index)]
        print(f"  {nm} {part} 전체 {len(h)}건 {h['t'].nunique()}종목 |", " · ".join(f"{rate(h[f'r{k}'].map(f1))[1]:.1f}/{rate(o[f'r{k}'].map(f1))[1]:.1f}" for k in (1, 3, 5, 10, 20)), f"| ({rate(h['o5'].map(f1))[1]:.1f}/{rate(o['o5'].map(f1))[1]:.1f}) | 연도 {h['d'].str[:4].value_counts().sort_index().to_dict()}")
