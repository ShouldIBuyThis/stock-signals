#!/usr/bin/env python3
"""황금신호 정밀화 2차 — 확인에 쓸 시장 자료 묶기(읽기 전용 · 수익률은 보지 않는다). 기준: docs/2026-12-30-gold-frontier-prereg.md §8.

사용: python tools/gf-env.py --search a/ev.pkl b/ev.pkl --env b --out DIR      찾을 때 쓴 확산 표(br.pkl)와 지표(mkt.pkl·env2.pkl)를 한 곳에
      python tools/gf-env.py --japan j/ix.pkl --env DIR --out DIR2             한국 지수 자리에 닛케이를 넣은 mktj.pkl 추가
      python tools/gf-env.py --pack a/ev.pkl b/ev.pkl --env DIR --as japan.pkl --out DIR2      조각 두 개를 합쳐 같이 담기
"""
import argparse
import importlib.util
import os
import pickle
import shutil
import sys

import pandas as pd

HERE = os.path.dirname(os.path.abspath(__file__)); ap = argparse.ArgumentParser()
for k in ("--env", "--out", "--japan", "--as"): ap.add_argument(k, dest=k.strip("-") + "_")
ap.add_argument("--search", nargs=2); ap.add_argument("--pack", nargs="+"); a = ap.parse_args(); os.makedirs(a.out_, exist_ok=True); R = lambda f: pickle.load(open(f, "rb")); W = lambda o, f: pickle.dump(o, open(os.path.join(a.out_, f), "wb"), protocol=4)
_s = importlib.util.spec_from_file_location("gpev", os.path.join(HERE, "gp-events.py")); V = importlib.util.module_from_spec(_s); sys.modules["gpev"] = V; _s.loader.exec_module(V)
for f in sorted(os.listdir(a.env_)):
    if f in ("mkt.pkl", "env2.pkl", "br.pkl", "mktj.pkl", "japan.pkl", "west.pkl"): shutil.copy(os.path.join(a.env_, f), a.out_)
if a.search:
    E = V.merge([R(f) for f in a.search]); W(E["br"], "br.pkl"); print("찾을 때 신호", len(E["ev"]), "· 확산", {m: (len(b), int(b.index[0]), int(b.index[-1]), int(b["n"].median())) for m, b in E["br"].items()})
if a.japan_:
    d = R(a.japan_)["ext"]["069500.KS"]["Close"].dropna(); n = pd.Series(d.to_numpy(float), index=[int(i.strftime("%Y%m%d")) for i in d.index]); m = R(os.path.join(a.env_, "mkt.pkl")); o = m["^KS11"]
    assert n.index.is_unique and n.index.is_monotonic_increasing and type(n.index[0]) == type(o.index[0]) and 5000 < n.iloc[-1] < 200000, n.tail(2); m["^KS11"] = m["069500.KS"] = n; W(m, "mktj.pkl"); print("닛케이", len(n), n.index[0], n.index[-1], round(n.iloc[-1]), "· 그대로 둔 지표", [k for k in m if k not in ("^KS11", "069500.KS")])
if a.pack:
    E = [R(f) for f in a.pack]; E = E[0] if len(E) == 1 else V.merge(E); W(E, a.as_); V.show(E, a.as_)
print("담은 파일", {f: round(os.path.getsize(os.path.join(a.out_, f)) / 1048576, 1) for f in sorted(os.listdir(a.out_))})
