#!/usr/bin/env python3
"""우량 배당주 적립 후보를 왜 골랐는지 확인(연구용 · 읽기 전용). dv-lab.py의 판을 그대로 쓴다.
  python3 tools/dv-why.py --own <kr.pkl·us.pkl 폴더> --mkt kr|us
이번 분기 첫 거래일(실제로 고른 날)과 마지막 종가(다시 고른다면) 두 시점의 순서·조건을 찍는다."""
import argparse, glob, importlib.util, json, os, pickle, sys
import numpy as np
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__))); sys.path.insert(0, ROOT)
sp = importlib.util.spec_from_file_location("dv", os.path.join(ROOT, "tools", "dv-lab.py")); DV = importlib.util.module_from_spec(sp); sys.modules["dv"] = DV; sp.loader.exec_module(DV)
a = argparse.ArgumentParser(); a.add_argument("--own"); a.add_argument("--mkt"); a = a.parse_args(); np.seterr(all="ignore"); kr = a.mkt == "kr"
D = pickle.load(open(glob.glob(os.path.join(a.own, "**", a.mkt + ".pkl"), recursive=True)[0], "rb")); M = DV.Mk(D, kr); M.build(); nm = lambda j: (D["info"].get(M.t[j]) or D["info"].get(M.base[j]) or {}).get("name") or M.t[j]
for lab, i in (("이번 분기에 고른 날", M.qi[-1]), ("마지막 종가로 다시 고르면", len(M.d))):
    L = M.rank(i); k = i - 1; ok = [w for w in L if w[2] >= .03 and w[3]][:10]; print("==", lab, int(M.d[k]), "종가까지 · 대상", [(M.t[w[0]], nm(w[0]), round(w[2] * 100, 1)) for w in ok])
    for t in (("105560.KS", "005935.KS", "005387.KS", "005389.KS", "000270.KS") if kr else ()):
        j = M.ix[t]; f = M.facts(t, M.o[k]); com = M.ix[M.base[j]]; same = [w for w in L if M.base[w[0]] == M.base[j]]; ind = D["ind"].get(M.base[j]); g = sorted([(M.cap[k, q], M.t[q]) for q in range(len(M.t)) if not M.etf[q] and not M.pref[q] and D["ind"].get(M.t[q]) == ind and np.isfinite(M.cap[k, q])], reverse=True)
        print("  ", t, nm(j), json.dumps({"업종": ind, "업종 순위": [z[1] for z in g].index(M.t[com]) + 1, "배당수익률": round(float(f[0] / M.C[k, j]) * 100, 2), "최근 12개월 배당": float(f[0]), "그 전": float(M.ttm(t, M.o[k] - 365)), "5년 연속": bool(f[1]), "80%": bool(f[2]), "3년 전보다": bool(f[3]), "1년": round(float(M.C[k, j] / M.C[k - 250, j] - 1), 3), "이 회사에서 뽑힌 주식": [M.t[w[0]] for w in same], "거래대금 억": round(float(M.val[k - 59:k + 1, j].mean() / 1e8), 1)}, ensure_ascii=False))
