"""xs-lab의 N일 보유 수익이 ix-lib forward()와 다른 건을 이유별로 센다(읽기 전용 확인)."""
import importlib.util, os, sys
from collections import Counter
import numpy as np
R = os.path.dirname(os.path.dirname(os.path.abspath(__file__))); s = importlib.util.spec_from_file_location("xsl", os.path.join(R, "tools/xs-lab.py")); L = importlib.util.module_from_spec(s); sys.modules["xsl"] = L; s.loader.exec_module(L); X = L.X


def chk(t):
    z = L.G["S"][t]; a = L.one(t); cnt, rest = Counter(), []
    if not a or "ev" not in a[1]: return cnt, rest
    D = a[1]["ev"]; C, O = z["C"].astype(float), z["O"].astype(float); pc = np.r_[np.nan, C[:-1]]; lm = X.limit(z); fw = X.forward(z)[1]; e = D["e"]
    with np.errstate(all="ignore"): dn = C <= pc * (1 - lm); od = O <= pc * (1 - lm)
    for hh in (5, 10, 20):
        f = fw[e - 1, X.HOLD.index(hh)]; g = D[f"H|{hh}"]; k = e + hh
        for j in np.flatnonzero(np.isfinite(f) & np.isfinite(g)):
            if abs(f[j] - g[j]) < 1e-5: cnt["같음"] += 1; continue
            w = "팔 날 거래 없음" if not z["tv"][k[j]] else "하한가로 끝나고 다음 날도 못 팖" if dn[k[j]] and (not z["tv"][k[j] + 1] or od[k[j] + 1]) else "하한가 뒤 다음 날 시가" if dn[k[j]] else "그 밖"
            cnt[z["m"] + " " + w] += 1
            if w in ("그 밖", "하한가 뒤 다음 날 시가"): rest.append((t, int(z["day"][e[j]]), hh, round(float(f[j]), 5), round(float(g[j]), 5), w, float(O[e[j]])))
    return cnt, rest


if __name__ == "__main__":
    S, tab, bulb, ix = L.load(sys.argv[1:]); L.G.update(S=S, tab=tab, bulb=bulb, ix=ix, med=L.month_med(S), vol={}); N, Q = Counter(), []
    with L.mp.get_context("fork").Pool(4) as p:
        for c, r in p.imap_unordered(chk, sorted(S), chunksize=8): N += c; Q += r
    print("비교 결과", dict(N)); print("따로 볼 것", len(Q), sorted(Q)[:14])
