#!/usr/bin/env python3
"""모의주문 연구의 '최악 −103.5%'가 어디서 왔는지 한 건씩 확인한다(읽기 전용).  python tools/po-worst.py a/po.pkl [b/po.pkl]
  손절 간격 표(tools/po-lab.py의 after)와 같은 표본·같은 난수로 다시 채점하고, −100%보다 큰 손실과 손절 지정가가 0 이하인 주문을 찾는다.
  그런 주문을 '낼 수 없는 주문'으로 빼면 표가 얼마나 달라지는지도 함께 찍는다."""
import importlib.util, os, pickle, sys
import numpy as np

s = importlib.util.spec_from_file_location("po", os.path.join(os.path.dirname(os.path.abspath(__file__)), "po-lab.py")); L = importlib.util.module_from_spec(s); s.loader.exec_module(L)
T = [pickle.load(open(f, "rb")) for f in sys.argv[1:]]; E = L.merge(T) if len(T) > 1 else T[0]
lim = E["lim"].copy(); lim[E["o"][:, 0] <= 0] = np.nan; PX, ST = L.fill(E, lim)
for g in range(4):
    for per, (a, b) in L.PER.items():
        i = np.flatnonzero((E["g"] == g) & (E["grade"] > 0) & (E["day"] >= a) & (E["day"] <= b) & (ST[:, 0] == 2))
        if len(i) > 6000: i = np.random.default_rng(3).choice(i, 6000, replace=False)
        px, atr = PX[i, 0], E["atr"][i].astype(float)
        for gp in (.1, .25, .5):
            y, how, amb, miss = L.exits(E, i, px, "E1", gp); cut = np.char.startswith(how.astype(str), "손절"); stop = px - (1.5 + gp) * atr; no = stop <= 0; ok = cut & ~no
            print(f"{L.GRP[g]} · {per} · 간격 {gp}: 체결 {len(i)} · 손절가 0 이하 {int(no.sum())}건 · -100%보다 큰 손실 {int((y < -1).sum())}건 · 손절 평균 {y[cut].mean() * 100:.2f} → 뺀 뒤 {y[ok].mean() * 100:.2f} · 최악 {y[cut].min() * 100:.1f} → {y[ok].min() * 100:.1f} · 그날 못 판 비율 {(miss[cut] > 0).mean() * 100:.2f} → {(miss[ok] > 0).mean() * 100:.2f}")
            for k in np.flatnonzero((y < -1) | (cut & no))[:6]:
                j = i[k]; print(f"    {E['names'][E['tid'][j]]} {E['day'][j]} 산 값 {px[k]:.4f} · 하루 변동폭 {atr[k]:.4f}({atr[k] / px[k] * 100:.0f}%) · 감지가 {px[k] - 1.5 * atr[k]:.4f} · 손절가 {stop[k]:.4f} · {how[k]} · 수익 {y[k] * 100:.1f}% · 비용 {E['cb'][j] * 100:.2f}/{E['cs'][j] * 100:.2f}% · 5일 저가 {np.round(E['l'][j, :5].astype(float), 3).tolist()}")
