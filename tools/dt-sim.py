#!/usr/bin/env python3
"""단타 동적 익절 연구 ④ 비교·판정(읽기 전용). 기준: docs/2026-12-27-daytrade-exit-prereg.md §4~§8.

사용: python tools/dt-sim.py --ev /tmp/lab-data2 --lev /tmp/dt --out /tmp/dt [--count | --null]
  --count = 사건 수만(수익률 안 봄) · --null = 달마다 부호를 아무렇게나 바꾼 자료가 합격하는 비율(수익률은 찍지 않는다)
"""
import argparse
import importlib.util
import os
import pickle
import sys
import time

import numpy as np

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sp = importlib.util.spec_from_file_location("dtl", os.path.join(ROOT, "tools/dt-lib.py")); X = importlib.util.module_from_spec(sp); sys.modules["dtl"] = X; sp.loader.exec_module(X)
L, R = X.L, X.R; MK = {"합": None, "한국": "KR", "미국": "US"}; C4 = ("①", "②", "③", "④"); NB = {"+3%": [{"d": -.01}, {"d": .01}], "저항 앞": [{"eps": .001}, {"eps": .005}, {"base": .04}, {"base": .06}], "돌파 확인": [{"vol": 1.3}, {"vol": 1.7}], "돌파 실패": [], "긴 윗꼬리": [{"wick": .4}, {"wick": .6}], "볼밴 상단": [{"bb": -5}, {"bb": 5}], "과열 분할익절": [{"rsi": -3}, {"rsi": 3}], "1.5 ATR": [{"atr": 1.}, {"atr": 2.}]}
NB["+5%"] = NB["+7%"] = NB["+5% 절반"] = NB["+3%"]; NB["저항 추적"] = NB["저항 앞"]; NB["지지선"] = NB["1.5 ATR"]; NB["−3%"] = NB["−5%"] = []


def groups(s):
    D = s.D; kd = D.kind; lev = kd == "레버리지"; ks = D.kr & (D.E["size"].to_numpy(object) == "소형") & (D.E["vol"].to_numpy(object) == "고변동") & (kd == "주식"); return {"일반": ~lev & ~ks, "레버리지": lev, "국장 고변동 소형주": ks}


def entry(s, name, end):
    D = s.D; sf = D.safe(end)
    if name == "강한매수 전체": return np.ones(D.n, bool)
    if name == "교차3": return sf & (D.x[:, 0] >= 3)
    return sf & D.ev[0][:, 0] & D.ev[1][:, 0] & D.ev[3][:, 0]


def cells(D, d, sel):
    c = {k: R.clus(d[sel & D.part[k]], D.mo[sel & D.part[k]]) for k in C4}; w = sel & ~D.part["①"]; c["합"] = R.clus(d[w], D.mo[w]); return c


def judge(c, nmin=100):
    n, m, p = c["①"]
    if n < nmin: return "표본 부족"
    if not (m > 0 and p < .05): return "①에서 탈락"
    if not all(c[k][1] > 0 for k in C4[1:]): return "다른 칸에서 뒤집힘"
    return "1차 통과" if c["합"][2] < .01 else "합친 근거 부족"


def st(p): return "" if p >= .05 else "*" if p >= .01 else "**"
def fc(c): return " ".join(f"{c[k][1] * 100:+.2f}{st(c[k][2])}" if c[k][1] == c[k][1] else "–" for k in (*C4, "합"))
def desc(D, r, day, sel):
    w = sel & np.isfinite(r); x = r[w]
    return "없음" if not len(x) else f"{len(x)}건 평균 {x.mean() * 100:+.2f}% 승률 {(x > 0).mean():.0%} 손익비 {R.pf(x):.2f} 이익 {x[x > 0].mean() * 100:+.1f} 손실 {x[x < 0].mean() * 100:+.1f} 보유 {day[w].mean():.1f}일 최저 {np.percentile(x, 5) * 100:+.1f}"


class Lab:
    def __init__(s, S): s.S, s.D, s.memo = S, S.D, {}
    def r(s, rule, end, stop=None, **q):
        k = (rule, end, stop, tuple(sorted(q.items())))
        if k not in s.memo: s.memo[k] = X.sim(s.S, rule, end, stop=stop, q=q)
        return s.memo[k]


def finish(lab, rule, stop, end, sel, base, c, acc):
    """1차 통과한 것만: 비용 뒤 평균 · 이웃 값 · 계좌 낙폭."""
    D = lab.D; w = sel & ~D.part["①"]; r = lab.r(rule, end, stop)[0]; bad = []
    if not all(np.nanmean(r[sel & D.part[k]]) > 0 for k in C4[1:]): bad.append("비용 뒤 손실 칸")
    for q in NB.get(stop or rule, []):
        if not np.nanmean((lab.r(rule, end, stop, **q)[0] - base)[w]) > 0: bad.append(f"이웃 값 {q}")
    a, b = acc(rule, stop), acc("보유", None)
    if a is not None and a < b - 1e-9: bad.append(f"낙폭 {a:.1%} < {b:.1%}")
    return "통과" if not bad else "부가 조건 미달: " + ", ".join(bad)


def main():
    ap = argparse.ArgumentParser(); ap.add_argument("--ev", required=True); ap.add_argument("--lev", required=True); ap.add_argument("--out"); ap.add_argument("--count", action="store_true"); ap.add_argument("--null", action="store_true"); a = ap.parse_args(); t0 = time.time(); S = X.load(a.ev, a.lev); D = S.D; G = groups(S); lab = Lab(S); H = X.HOLDS
    print("사건", D.n, "· 정예 건수(5일 보유 기준) " + " / ".join(f"{g} " + " ".join(f"{mn}:" + "·".join(str(int((entry(S, '정예', 6) & w & D.part[k] & (True if m is None else D.mk == m)).sum())) for k in C4) for mn, m in MK.items()) for g, w in G.items()))
    e = entry(S, "정예", 6) & G["일반"]; fin = np.isfinite(S.room); print(f"정예·일반: 위에 저항 있음 {fin[e].mean():.0%} · 남은 폭 가운데 값 {np.median(S.room[e & fin]):.1%} · 5% 안 {(S.room[e] < .05).mean():.0%} · 다음 저항 있음 {np.isfinite(S.r2[e]).mean():.0%}")
    if a.count: return
    RULES = X.FIX + X.DYN + X.SIG; day1 = X.FIX + ["저항 앞", "저항 추적"]
    if a.null:                                      # §9-5 짝 차이의 부호를 달마다 아무렇게나 바꾼다 → 진짜 효과가 없는 자료
        g = np.random.default_rng(27); tot = hit = 0; sel = e; mo = D.mo; u, iv = np.unique(mo, return_inverse=True)
        for hn, end in H.items():
            for rule in (day1 if end == 1 else RULES):
                d = lab.r(rule, end)[0] - lab.r("보유", end)[0]; d = d - np.nanmean(d[sel])
                for _ in range(200): c = cells(D, d * g.choice([-1., 1.], len(u))[iv], sel); tot += 1; hit += judge(c) == "1차 통과"
        print(f"[시험 5] 효과가 없는 자료 {tot}벌 중 1차 합격 {hit}벌({hit / tot:.2%}) → {'통과' if hit / tot <= .01 else '실패'}"); assert hit / tot <= .01; return
    out = {"짝": [], "손절": [], "거르기": [], "계좌": [], "수준": []}
    print("\n칸 = ① ② ③ ④ ②③④합 · 단위 %p · *5% **1%")
    for gn, gw in G.items():
        for mn, m in MK.items():
            if gn == "국장 고변동 소형주" and mn != "합": continue
            mm = gw & (np.ones(D.n, bool) if m is None else D.mk == m); print(f"\n## {gn} · {mn}")
            for hn, end in H.items():
                sel = entry(S, "정예", end) & mm; base, bd = lab.r("보유", end); mem = {}
                def acc(rule, stop):
                    if m is None: return None
                    k = (rule, stop)
                    if k not in mem: rs = X.sim(S, rule, end, stop=stop, path=True); mem[k] = float(np.mean([X.account(S, sel, m, q, rs, end)["낙폭"] for q in C4[1:]]))
                    return mem[k]
                def acc2(rule, stop):
                    if m is not None: return acc(rule, stop)
                    rs = X.sim(S, rule, end, stop=stop, path=True); return float(np.mean([X.account(S, sel, z, q, rs, end)["낙폭"] for q in C4[1:] for z in ("KR", "US")]))
                print(f"- {hn} | 보유: {desc(D, base, bd, sel)}"); f5 = lab.r("+5%", end)[0]; out["수준"].append((gn, mn, hn, "보유", desc(D, base, bd, sel)))
                for rule in (day1 if end == 1 else RULES):
                    r, dd = lab.r(rule, end); c = cells(D, r - base, sel); v = judge(c); v = finish(lab, rule, None, end, sel, base, c, acc2) if v == "1차 통과" else v; row = {"군": gn, "시장": mn, "보유": hn, "규칙": rule, "보유 대비": c, "판정": v}; x = ""
                    if rule in X.DYN + X.SIG: c5 = cells(D, r - f5, sel); row["+5% 대비"] = c5; v5 = judge(c5); row["판정5"] = v5; x = f" | +5% 대비 {fc(c5)} [{v5}]"
                    out["짝"].append(row); out["수준"].append((gn, mn, hn, rule, desc(D, r, dd, sel))); print(f"  {rule}: {fc(c)} [{v}]{x} | {desc(D, r, dd, sel)}")
                for rule in ("보유", "+5%", "저항 추적"):
                    b = lab.r(rule, end)[0]
                    for sn in X.STOP:
                        r, dd = lab.r(rule, end, sn); c = cells(D, r - b, sel); v = judge(c); v = finish(lab, rule, sn, end, sel, b, c, acc2) if v == "1차 통과" else v; out["손절"].append({"군": gn, "시장": mn, "보유": hn, "규칙": rule, "손절": sn, "칸": c, "판정": v}); print(f"  손절 {sn} · {rule}: {fc(c)} [{v}] | {desc(D, r, dd, sel)}")
                if gn != "일반": continue
                sd = 1 - S.stop("지지선", X.P0) / S.p1; rr = S.room / np.where(sd > 0, sd, np.nan)
                for nm, val, cut, alt in (("남은 폭 2%", S.room, .02, (.015, .025)), ("남은 폭 3%", S.room, .03, (.02, .04)), ("남은 폭 5%", S.room, .05, (.04, .06)), ("폭÷손절 1.5", rr, 1.5, (1.2, 1.8))):
                    g = val >= cut; c = {k: R.two(f5[sel & D.part[k]], g[sel & D.part[k]], D.mo[sel & D.part[k]]) for k in C4}; w = sel & ~D.part["①"]; c["합"] = R.two(f5[w], g[w], D.mo[w]); n0 = int((sel & D.part["①"] & ~g & np.isfinite(f5)).sum()); v = judge(c) if n0 >= 30 else "거른 쪽 표본 부족"; lo = float(np.nanmean(f5[w & ~g])) if (w & ~g).any() else np.nan
                    if v == "1차 통과": v = "통과" if lo < 0 and all(R.two(f5[w], (val >= z)[w], D.mo[w])[1] > 0 for z in alt) else "부가 조건 미달"
                    out["거르기"].append({"시장": mn, "보유": hn, "조건": nm, "칸": c, "거른 쪽": (int((sel & ~g).sum()), lo), "판정": v}); print(f"  거르기 {nm}: {fc(c)} [{v}] · 거른 {int((sel & ~g).sum())}건(②③④ 평균 {lo * 100:+.2f}%) 남긴 {int((sel & g).sum())}건")
    # 저항선이라서 나은가 — 남은 폭을 다른 사건 것과 섞는다
    print("\n## 가짜 저항선 200번 (정예·일반, ②③④, +5% 대비 짝 차이)"); g = np.random.default_rng(28); key = np.where(D.kr, 0, 1) * 10 + (D.yr >= 2022)
    for hn, end in H.items():
        sel = entry(S, "정예", end) & G["일반"]; w = sel & ~D.part["①"]; f5 = lab.r("+5%", end)[0]
        for rule in ("저항 앞", "저항 추적") + (() if end == 1 else ("돌파 실패", "돌파 확인")):
            real = float(np.nanmean((lab.r(rule, end)[0] - f5)[w])); fk = []
            for _ in range(200):
                q = np.arange(D.n)
                for z in np.unique(key): v = np.where(sel & (key == z))[0]; q[v] = g.permutation(v)
                fk.append(float(np.nanmean((X.sim(S, rule, end, r1=S.r1[q] / S.p1[q] * S.p1, r2=S.r2[q] / S.p1[q] * S.p1)[0] - f5)[w])))
            fk = np.array(fk); out["짝"].append({"가짜": rule, "보유": hn, "진짜": real, "순위": float((fk < real).mean()), "가운데": float(np.median(fk))}); print(f"  {hn} {rule}: 진짜 {real * 100:+.2f}%p · 가짜 가운데 {np.median(fk) * 100:+.2f} · 가짜보다 나은 비율 {(fk < real).mean():.0%}", flush=True)
    print("\n## 참고 — 더 넓은 표본에서도 같은 방향인가 (일반, 합, 보유 대비)")
    for en in ("교차3", "강한매수 전체"):
        for hn, end in H.items():
            sel = entry(S, en, end) & G["일반"]; b = lab.r("보유", end)[0]; print(f"- {en} {hn} 보유 {np.nanmean(b[sel]) * 100:+.2f}% · " + " · ".join(f"{q} {fc(cells(D, lab.r(q, end)[0] - b, sel)).split()[-1]}" for q in (day1 if end == 1 else RULES)))
    print("\n## 계좌 (정예·일반 · 연수익/최대 낙폭/거래/승률/손익비/활용률 | 같은 비중 지수 | 지수)")
    for m in ("KR", "US"):
        for hn, end in H.items():
            sel = entry(S, "정예", end) & G["일반"]
            for rule, sn in [("보유", None), ("+3%", None), ("+5%", None), ("+7%", None), ("저항 앞", None), ("저항 추적", None), ("+5%", "지지선"), ("저항 추적", "지지선"), ("저항 추적", "1.5 ATR")] + ([] if end == 1 else [("돌파 확인", None), ("돌파 실패", None), ("볼밴 상단", None), ("과열 분할익절", None)]):
                rs = X.sim(S, rule, end, stop=sn, path=True); z = []
                for q in C4: x = X.account(S, sel, m, q, rs, end); out["계좌"].append({"시장": m, "보유": hn, "규칙": rule, "손절": sn, "칸": q, **{k: v for k, v in x.items()}}); z.append(f"{q} {x['연'] * 100:+.1f}/{x['낙폭'] * 100:.0f}/{x['거래']}/{x['승률']:.0%}/{x['손익비']:.2f}/{x['비중']:.0%}|{x['같은비중'] * 100:+.1f}|{x['지수'] * 100:+.1f}" if x["거래"] else f"{q} 거래 0")
                print(f"  {m} {hn} {rule}{' + ' + sn if sn else ''}: " + "  ".join(z))
    p = [x for x in out["짝"] + out["손절"] + out["거르기"] if x.get("판정") == "통과"]; print(f"\n판정 {sum('판정' in x for x in out['짝'] + out['손절'] + out['거르기'])}칸 · 통과 {len(p)}", [{k: v for k, v in x.items() if isinstance(v, str)} for x in p], f"· {time.time() - t0:.0f}초")
    if a.out: pickle.dump(out, open(os.path.join(a.out, "dtres.pkl"), "wb"), protocol=4)


if __name__ == "__main__": main()
