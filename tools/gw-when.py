#!/usr/bin/env python3
"""고른 조합이 지금 관심종목에서 언제 켜졌나 — 빈도·가장 긴 공백·마지막으로 켜진 날(읽기 전용, 고르기에 쓰지 않음).
기준: docs/2026-12-28-gold-winrate-prereg.md §2 '관심종목은 얼마나 자주 켜지는지 세는 데만, 승률은 참고'.
python tools/gw-when.py --tab tab.pkl --picks tools/gw-picks.json"""
import argparse, importlib.util, json, os, pickle
import numpy as np, pandas as pd
sp = importlib.util.spec_from_file_location("gwlab", os.path.join(os.path.dirname(os.path.abspath(__file__)), "gw-lab.py")); L = importlib.util.module_from_spec(sp); sp.loader.exec_module(L)


def main():
    ap = argparse.ArgumentParser(); ap.add_argument("--tab", required=True); ap.add_argument("--picks", required=True); ap.add_argument("--y0", type=int, default=20220101); a = ap.parse_args(); T = pickle.load(open(a.tab, "rb"))
    D = L.Tab(T); Y = L.yahoo(); R = np.c_[D.y["net"], L.tpnet(D)].astype(np.float32); B, E = L.conds(D, T, Y); day = D.c["day"]; od = L.ordi(day); L.G.update(D=D, R=R, B=B, E=E, GR=L.group(D), od=od, per=np.ones(len(day), bool)); L.selftest(D, T, Y)
    K = {"미국 주식": (D.kind == "주식") & (D.mk == "US"), "한국 주식": (D.kind == "주식") & (D.mk == "KR"), "일반 ETF": D.kind == "일반", "레버리지": D.kind == "레버리지", "모두": D.kind != "레버리지"}; w = D.watch & (day >= a.y0); end = pd.Timestamp("2026-12-24"); months = (end.year - a.y0 // 10000) * 12 + end.month
    P = json.load(open(a.picks))["picks"]; rows = [(f"고른 것 {x['g']}", x["b"], x["cs"], x["g"], x["q"]) for x in P] + [(f"지금 황금신호 {g}", "황금신호 당일", (), g, 6) for g in ("미국 주식", "한국 주식", "일반 ETF", "레버리지")]
    for n, b, cs, g, q in rows:
        i = D.pick(L.mask(b, cs) & w & K[g]); u = np.unique(day[i]); print(f"\n■ {n}: {b} + {' + '.join(cs) or '없음'} · {L.OUT[q]}")
        if not len(i): print("  0건"); continue
        t = pd.to_datetime(u.astype(str)); m = len(set(u // 100)); r = R[i, q]; ok = np.isfinite(r); G2 = [pd.Timestamp(str(a.y0)), *t, end]; gap = np.array([(y - x).days for x, y in zip(G2, G2[1:])]); assert gap.sum() == (end - G2[0]).days; j = int(gap.argmax())
        print(f"  {len(i)}건 · {len(u)}일 · 켜진 달 {m}/{months} · 가장 긴 공백 {gap[j] / 30.4:.1f}달({G2[j]:%Y-%m-%d}~{G2[j + 1]:%Y-%m-%d}) · 관심종목 결과(참고) {int(ok.sum())}건 승률 {100 * (r[ok] > 0).mean():.0f}% 평균 {100 * r[ok].mean():.1f}% 최악 {100 * r[ok].min():.0f}%")
        print("  해마다(일/건):", " ".join(f"{y}:{len(set(u[u // 10000 == y]))}/{int((day[i] // 10000 == y).sum())}" for y in range(a.y0 // 10000, 2027)))
        for d in u[-4:]: s = [D.names[D.c['tid'][k]] for k in i if day[k] == d]; print(f"  {d}: {len(s)}종목 {', '.join(map(str, s[:6]))}{' …' if len(s) > 6 else ''}")


if __name__ == "__main__": main()
