#!/usr/bin/env python3
"""단타 동적 익절 연구 ③ 도구 시험 — 손으로 만든 봉에서 체결이 손계산과 같은가(수익률 자료를 읽지 않는다). 기준: 사전 등록 §9-2·3."""
import importlib.util
import os
import sys
import types

import numpy as np

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sp = importlib.util.spec_from_file_location("dtl", os.path.join(ROOT, "tools/dt-lib.py")); X = importlib.util.module_from_spec(sp); sys.modules["dtl"] = X; sp.loader.exec_module(X)


def one(bars, res=(np.nan, np.nan, np.nan), s20=np.nan, atr=2., vr=None, bb=None, rsi=None, cb=.001, cs=.002, slip=.0005, so=None):
    """bars[0] = 신호일. 나머지는 산 날부터. 비용은 읽기 쉬운 값으로 둔다."""
    K = X.L.K; D = types.SimpleNamespace(); b = np.full((K, 5), np.nan); b[:len(bars)] = bars; D.n = 1; D.O, D.H, D.L, D.C, D.V = (b[:, j][None] for j in range(5)); D.last = np.array([len(bars) - 1]); D.buy = np.ones((1, K), bool); D.sc = np.ones((1, K), bool); D.so = np.ones((1, K), bool)
    for k in so or []: D.so[0, k] = False
    D.cb = np.array([cb]); D.cs = np.full((1, K), cs); D.slip = np.array([slip]); D.org = np.zeros((1, K), bool); f = lambda v, d: np.array([(list(v or []) + [d] * K)[:K]], float); g = {"bb_pos": f(bb, 50), "rsi": f(rsi, 50), "vol_ratio": f(vr, 1)}; D.g = lambda k: g[k]
    return X.Set(D, np.array([[*res, s20, np.nan, atr, bars[0][3]]], float))


def main():
    z = lambda px, extra=0.: px * (1 - .002 - extra) / (100 * 1.001) - 1; B0 = (99, 100, 98, 99.5, 1); T = []
    up = [B0, (100, 102, 99, 101, 1), (101, 106, 100, 105.5, 1), (106, 112, 105, 111, 1), (111, 113, 104, 105, 1), (105, 106, 99, 100, 1), (100, 101, 95, 96, 1)]
    def t(name, got, want, day=None, d=None): T.append((name, abs(got - want) < 1e-12 and (day is None or day == d), got, want))
    def run(s, rule, end, **k): r, d = X.sim(s, rule, end, **k); return r[0], d[0]
    s = one(up); r, d = run(s, "보유", 1); t("당일 보유 = 산 날 종가", r, z(101), d, 1); r, d = run(s, "보유", 6); t("5일 보유 = 여섯째 날 종가", r, z(96), d, 6)
    r, d = run(s, "+5%", 6); t("+5% 지정가 = 둘째 날 105", r, z(105), d, 2); r, d = run(s, "+3%", 6); t("+3% = 둘째 날 103", r, z(103), d, 2)
    r, _ = run(s, "+5% 절반", 6); t("절반 105 + 절반 96", r, (.5 * 105 + .5 * 96) * .998 / 100.1 - 1)
    q = [B0, (100, 105.05, 99, 104, 1), (108, 109, 107, 108, 1), (1, 1, 1, 1, 1)]; r, d = run(one(q), "+5%", 2); t("닿기만 하면(105.05 < 105.105) 안 팔림 → 다음 날 시가가 위면 시가 108", r, z(108), d, 2)
    s = one(up, (103, 111, np.nan)); r, d = run(s, "저항 앞", 6); t("저항 103 앞 = 102.691", r, z(103 * .997), d, 2)
    r, d = run(one(up, (100.8, 104, np.nan)), "저항 앞", 6); t("1%도 안 남은 저항은 건너뛰고 104 앞", r, z(104 * .997), d, 2)
    r, d = run(one(up, (111, np.nan, np.nan)), "저항 앞", 6); t("저항이 멀면 +5%", r, z(105), d, 2)
    r, d = run(one(up, (111, np.nan, np.nan)), "저항 추적", 6); t("절반 105 + 절반 110.667", r, (.5 * 105 + .5 * 111 * .997) * .998 / 100.1 - 1, d, 3)
    r, d = run(one(up, (140, np.nan, np.nan)), "저항 추적", 6); t("절반 105 + 본전 손절 100(다섯째 날)", r, (.5 * 105 * .998 + .5 * 100 * (.998 - .0005)) / 100.1 - 1, d, 5)
    r, d = run(one(up, (104, np.nan, np.nan), vr=[1, 1, 2, 1, 1, 1, 1]), "돌파 확인", 6); t("거래량 돌파 뒤 104×0.99 = 102.96 손절", r, z(102.96, .0005), d, 5)
    r, d = run(one(up, (107, np.nan, np.nan), vr=[1] * 7), "돌파 확인", 6); t("거래량 없는 돌파 뒤 아래 마감(4일째) → 다음 날 시가 105", r, z(105), d, 5)
    r, d = run(one(up, (105.8, np.nan, np.nan)), "돌파 실패", 6); t("넘었다가 아래 마감(105.5) → 다음 날 시가 106", r, z(106), d, 3)
    w = [B0, (100, 106, 99.5, 101, 1), (101.5, 102, 98, 99, 1), (99, 100, 98, 99, 1)]; r, d = run(one(w), "긴 윗꼬리", 3); t("긴 윗꼬리 → 다음 날 시가 101.5", r, z(101.5), d, 2)
    r, d = run(one(w, bb=[50, 101]), "볼밴 상단", 3); t("%B 101 마감 → 다음 날 시가", r, z(101.5), d, 2); r, d = run(one(w, rsi=[50, 71]), "과열 분할익절", 3); t("RSI 71 → 다음 날 시가 절반", r, (.5 * 101.5 + .5 * 99) * .998 / 100.1 - 1)
    both = [B0, (100, 106, 96, 104, 1), (104, 105, 103, 104, 1)]; r, d = run(one(both), "+5%", 2, stop="−3%"); t("같은 봉에 목표와 손절 → 손절 97", r, z(97, .0005), d, 1)
    gap = [B0, (100, 101, 99, 100, 1), (94, 95, 93, 94, 1), (95, 96, 94, 95, 1)]; r, d = run(one(gap), "보유", 3, stop="−3%"); t("갭하락 손절은 시가 94", r, z(94, .0005), d, 2); r, d = run(one(gap, so=[2]), "보유", 3, stop="−3%"); t("하한가로 못 팔면 다음 날 시가 95", r, z(95), d, 3)
    r, d = run(one(gap, s20=98), "보유", 3, stop="지지선"); t("지지 98 × 0.995 = 97.51 아래로 갭 → 94", r, z(94, .0005), d, 2); r, d = run(one([B0, (100, 101, 96.5, 98, 1), (98, 99, 97, 98, 1)], s20=80, atr=2.), "보유", 2, stop="지지선"); t("지지가 8% 넘게 멀면 1.5 ATR = 97", r, z(97, .0005), d, 1)
    s = one(up); r, d, p = X.sim(s, "+5% 절반", 6, path=True); t("경로 합 = 수익률", p[0, :, 0].sum() - 1, r[0]); 
    for n, ok, g, w in T: print(("통과 " if ok else "실패 ") + n + ("" if ok else f" · {g:.6f} ≠ {w:.6f}"))
    print(f"[시험 2·3] {sum(x[1] for x in T)}/{len(T)}"); assert all(x[1] for x in T)


if __name__ == "__main__": main()
