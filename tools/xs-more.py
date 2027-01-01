#!/usr/bin/env python3
"""이미 계산한 xs.pkl을 읽어 세기만 한다(읽기 전용 · 판정 없음).
   ① 한국 주식의 평균 최대 하락: 거래 없는 날의 빈 저가를 빼고 다시 센다.
   ② 52주 저점 0~10% 신호에서 지금 손절(20일)이 나간 뒤, 1년 그대로 들었다면 어땠나 — 너무 빨랐던 손절과 맞았던 손절을 같이 센다.
   ③ 보기: 결과를 고르지 않고 '1년이 다 지난 것 중 가장 최근 날짜' 순서로만 뽑는다."""
import sys, pickle, json
import numpy as np
E = pickle.load(open(sys.argv[1], "rb"))["E"]; GN = ["미국 많이", "미국 덜", "한국 많이", "한국 덜", "일반 ETF", "레버리지"]; nm = E["names"]
ok = E["lowok"] & np.isfinite(E["H|252"]) & E["net252ok"]; D = E["D|252"].astype(float); H = E["H|252"].astype(float); P = lambda v: round(float(v) * 100, 1)
print("① 최대 하락 — 종목군, 자리, 건수, 빈칸, 평균, 나쁜 5% 경계")
for g, n in enumerate(GN):
    for b in range(4):
        q = ok & (E["g"] == g) & (E["bk"] == b); x = D[q]; f = np.isfinite(x)
        if q.any(): print("DD", n, b, int(q.sum()), int((~f).sum()), P(x[f].mean()), P(np.percentile(x[f], 5)))
print("② 20일 안에 지금 손절이 나간 건을 1년 그대로 들었다면 — 건수, 손절 비율, 1년 뒤 +20% 이상 / −20% 이하 / 그 사이, 평균, 가운데, 손절 안 나간 건 평균")
h = E["h|S0|20"]; st = (h >= 1) & (h <= 3) & np.isfinite(E["r|S0|20"])
for g, n in enumerate(GN):
    for lab, bs in (("0~10", (0, 1)), ("20+", (3,))):
        q = ok & (E["g"] == g) & np.isin(E["bk"], bs) & np.isfinite(E["r|S0|20"]); s = q & st
        if s.sum() > 20: print("ST", n, lab, int(q.sum()), P(s.sum() / q.sum()), "|", P((H[s] >= .2).mean()), P((H[s] <= -.2).mean()), P((abs(H[s]) < .2).mean()), "|", P(H[s].mean()), P(np.median(H[s])), "|", P(H[q & ~st].mean()), "| +50% 이상", P((H[s] >= .5).mean()), "−50% 이하", P((H[s] <= -.5).mean()))
print("③ +20%에 반을 판 경우 — +20%에 닿은 건 중 1년 뒤 +50% 이상(큰 반등을 덜 먹음) / 0% 아래(반이라도 챙김)")
X = E["P|252"].astype(float); hit = E["Ph"] >= 0
for g, n in enumerate(GN):
    q = ok & (E["g"] == g) & np.isin(E["bk"], (0, 1)); t = q & hit & np.isfinite(X)
    if t.sum() > 20: print("TP", n, int(q.sum()), "+20% 닿음", P(t.sum() / q.sum()), "| 닿은 뒤 1년 시점: +50% 이상", P((H[t] >= .5).mean()), "+20~50%", P(((H[t] >= .2) & (H[t] < .5)).mean()), "+20% 아래로 되돌림", P((H[t] < .2).mean()), "그중 손실", P((H[t] < 0).mean()), "| 평균: 반 익절", P(X[t].mean()), "그대로", P(H[t].mean()))
print("④ 보기(가장 최근 날짜부터, 종목 안 겹치게, 황금·기회, 0~10%, 손절이 나간 것)")
gold = E["B"]; q = ok & st & np.isin(E["bk"], (0, 1)) & (E["g"] < 6) & gold
for lab, w in (("너무 빨랐던 손절(1년 +20% 이상)", H >= .2), ("맞았던 손절(1년 −20% 이하)", H <= -.2)):
    seen, out = set(), []
    for a in sorted(np.flatnonzero(q & w), key=lambda a: (-int(E["day"][a]), nm[E["tid"][a]])):
        t = nm[E["tid"][a]]
        if t in seen: continue
        seen.add(t); out.append((t, int(E["eday"][a]), P(E["r|S0|20"][a]), P(H[a]), P(D[a])))
        if len(out) == 8: break
    print("EX", lab, json.dumps(out, ensure_ascii=False))
