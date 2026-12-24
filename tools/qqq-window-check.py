#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
나스닥(QQQ) 전용 등급 — 같은 산식을 3년·5년 창에 그대로 적용 (읽기 전용 · 로그만)

사용자 지시(2026-12-24): "나스닥 신호는 최근 3년과 5년을 중심으로 검증. 10년 통과를 필수로 삼지 마.
동일한 산식으로 3년·5년 적중률, 기준선, 초과 적중률, 표본 수, 통계적 유의성 비교. 기존 3년 68% 재현 확인.
기존 산식과 채택 기준은 임의로 변경하지 마."

· 산식은 tools/qqq-method-lab.py(= 화면 qqqTierRule·QQQ_FACTS의 출처)와 글자 그대로 같다:
    down2 = 2일 이상 연속 하락(R7) · down3 = 3일 이상(R8) · vxn = VXN≥28 & 전일보다 하락(V2)
    bottom = 관심종목 중 20일선 위 30% 미만(B1) · bottomVxn = bottom & VXN 전일보다 하락(B6)
    multi = down3·vxn·bottomVxn 중 2개 이상(D1)
    tier1+ = down2 ∪ vxn ∪ bottom (화면에 등급이 뜨는 날 전부, C2) · tier2 = down3 ∪ vxn ∪ bottomVxn
· '오르면 적중'(0 기준) · 기준선 = 같은 창의 아무 날이나 — 기존 숫자와 같은 규칙.
· 채택 관문도 기존 그대로(+3일): ① 기준선 +5%p 이상 ② 전·후반 모두 기준선 위 ③ 표본 15건 이상.
  유의성(윌슨 95% 하한 · 이항 검정 · 자리 옮김 대조)은 **참고로 덧붙일 뿐 관문을 바꾸지 않는다.**
· 창: ORIG(기존 측정 창 재구성: 2026-08-21 기준 3년 내려받기 → 694일) · 3Y · 5Y ·
      PRE(5Y 중 ORIG 시작 전 = 산식을 고르기 전 자료) · POST(ORIG 끝난 뒤) · 10Y(참고만).
⚠ 아무 파일도 안 고친다. CI에서만 돈다(야후). breadth 모집단은 지금 관심종목이라 생존 편향이 있다.
"""
import sys, math, json
import numpy as np
import pandas as pd
import yfinance as yf

sys.path.insert(0, ".")
import main as M

UNIV = sorted({tk for d in M.WATCHLIST.values() for tk in d} - set(M.LEVERAGED))
NEED = ["QQQ", "^VXN"]
px = yf.download(sorted(set(UNIV + NEED)), period="10y", auto_adjust=True,
                 progress=False, group_by="ticker", threads=True)


def close_of(tk):
    try:
        return px[tk]["Close"].dropna()
    except Exception:
        return None


q = close_of("QQQ")
if q is None or len(q) < 1000:
    print("[ERROR] QQQ를 못 받았다"); sys.exit(1)
df = pd.DataFrame({"c": q.values.astype(float)}, index=q.index)
df["chg"] = df.c.pct_change() * 100
df["down1"] = df.chg < 0
df["down2"] = df.down1 & df.down1.shift(1)
df["down3"] = df.down2 & df.down1.shift(2)
vx = close_of("^VXN")
df["vxn"] = vx.reindex(df.index).ffill() if vx is not None else np.nan
df["vxnPrev"] = df.vxn.shift(1)
above = {}
for tk in UNIV:
    c = close_of(tk)
    if c is None or len(c) < 60:
        continue
    c = c.reindex(df.index)
    above[tk] = (c > c.rolling(20).mean()).astype(float).where(c.notna())
above = pd.DataFrame(above, index=df.index)
df["br"] = above.mean(axis=1) * 100
df["brN"] = above.notna().sum(axis=1)
HS = (1, 3, 5, 10)
for h in HS:
    df[f"f{h}"] = (df.c.shift(-h) / df.c - 1) * 100
df["ma50"] = df.c.rolling(50).mean()
# 랩(qqq-method-lab.py)과 같은 RSI(와일더 14일) — 랩이 3년·5년 모두 세 관문을 넘겼다고 낸 방법(R1·B11·N14)을 같은 잣대로 재기 위한 참고 축.
_d = df.c.diff()
_g = _d.clip(lower=0).ewm(alpha=1 / 14, min_periods=14).mean()
_l = (-_d.clip(upper=0)).ewm(alpha=1 / 14, min_periods=14).mean()
df["rsi"] = 100 - 100 / (1 + _g / _l)
df["chg1"] = df.c.pct_change() * 100
df["brPrev"] = df.br.shift(1)
df["d"] = [str(x.date()) for x in df.index]
ALL = df.dropna(subset=["ma50", "br", "f10"]).copy()
ALL = ALL[ALL.brN >= 20].copy()
last_bar = df.d.iloc[-1]
print(f"■ 나스닥 전용 등급 — 창별 재검증 · 마지막 일봉 {last_bar} · breadth 모집단 {above.shape[1]}종목")
print(f"  쓸 수 있는 날 {len(ALL)}일 · {ALL.d.min()} ~ {ALL.d.max()} (끝 10일은 +10일 결과가 없어 빠진다)")

peak = (ALL.vxn >= 28) & (ALL.vxn < ALL.vxnPrev)
bvx = (ALL.br < 30) & (ALL.vxn < ALL.vxnPrev)
SIG = {
    "down2 2일+ 연속 하락": ALL.down2,
    "down3 3일+ 연속 하락": ALL.down3,
    "vxn VXN28+ 꺾임": peak,
    "bottom 바닥권(20일선 위 30%↓)": ALL.br < 30,
    "bottomVxn 바닥권+VXN 꺾임": bvx,
    "multi 강한 축 2개+": (ALL.down3.astype(int) + peak.astype(int) + bvx.astype(int)) >= 2,
    "tier1+ 등급 뜬 날 전부": ALL.down2 | peak | (ALL.br < 30),
    "tier2 강한 매수 우위 전부": ALL.down3 | peak | bvx,
    # ↓ 지금 등급에 쓰지 않는 참고 축(랩 정의 그대로)
    "refRsi35 (참고)RSI 35 이하": ALL.rsi <= 35,
    "refExit (참고)바닥권 탈출 첫날": (ALL.br >= 30) & (ALL.brPrev < 30),
    "refExitUp (참고)탈출 첫날+양봉": (ALL.br >= 30) & (ALL.brPrev < 30) & (ALL.chg1 > 0),
}
SIG = {k: v.fillna(False).astype(bool) for k, v in SIG.items()}


def wilson_lb(p, n, z=1.96):
    if not n:
        return None
    d = 1 + z * z / n
    return (p + z * z / (2 * n) - z * math.sqrt(p * (1 - p) / n + z * z / (4 * n * n))) / d


def binom_p(k, n, p0):
    """한쪽 이항 검정: 진짜 확률이 p0일 때 n번 중 k번 이상 맞을 확률(표본이 서로 독립이라고 볼 때)."""
    if not n:
        return None
    lp0, lq0 = math.log(max(p0, 1e-12)), math.log(max(1 - p0, 1e-12))
    return float(min(1.0, sum(math.exp(math.lgamma(n + 1) - math.lgamma(i + 1) - math.lgamma(n - i + 1) + i * lp0 + (n - i) * lq0)
                              for i in range(k, n + 1))))


def shift_p(win, mask, h, B=4000, seed=7):
    """자리 옮김 대조: 신호 날짜 묶음을 창 안에서 통째로 밀어(뭉침은 그대로) 같은 적중률이 우연히 나올 확률."""
    y = (win[f"f{h}"].values > 0).astype(float)
    m = mask.values.astype(bool)
    n = len(y)
    if m.sum() < 5 or n < 100:
        return None
    real = y[m].mean()
    rng = np.random.default_rng(seed)
    ks = rng.integers(20, n - 20, size=B)
    ge = sum(1 for k in ks if y[np.roll(m, k)].mean() >= real - 1e-12)
    return (ge + 1) / (B + 1)


def episodes(mask):
    m = mask.values.astype(bool)
    return int((m & ~np.roll(m, 1)).sum()) if m.any() else 0


def stat(sub, h):
    a = sub[f"f{h}"].dropna()
    n = len(a)
    k = int((a > 0).sum())
    return n, k, (k / n * 100 if n else None), (float(a.mean()) if n else None)


def r0(x):
    return None if x is None else int(round(x))


def window(name, lo, hi, note=""):
    W = ALL[(ALL.d >= lo) & (ALL.d <= hi)]
    if len(W) < 60:
        print(f"\n── {name}: 날짜 {lo}~{hi} · {len(W)}일 — 너무 짧아 건너뜀"); return None
    mid = W.d.iloc[len(W) // 2]
    base = {h: stat(W, h) for h in HS}
    F, Bk = W[W.d < mid], W[W.d >= mid]
    bF, bB = stat(F, 3), stat(Bk, 3)
    print(f"\n── {name} · {W.d.min()} ~ {W.d.max()} · {len(W)}거래일 · 반쪽 기준 {mid} {note}")
    print("  기준선(아무 날이나): " + " · ".join(f"+{h}일 {base[h][2]:.1f}%" for h in HS)
          + f" | +3일 전반 {bF[2]:.1f}% · 후반 {bB[2]:.1f}%")
    out = {"window": name, "from": W.d.min(), "to": W.d.max(), "days": len(W),
           "base": {h: round(base[h][2], 1) for h in HS}, "sig": {}}
    for key, mask_all in SIG.items():
        m = mask_all.reindex(W.index)
        sub = W[m]
        n3, k3, r3, a3 = stat(sub, 3)
        if n3 == 0:
            print(f"  {key:<28} 표본 0건"); continue
        rs = {h: stat(sub, h) for h in HS}
        f3, b3 = stat(F[m.reindex(F.index)], 3), stat(Bk[m.reindex(Bk.index)], 3)
        p0 = base[3][2] / 100
        wl = wilson_lb(r3 / 100, n3)
        pb = binom_p(k3, n3, p0)
        ps = shift_p(W, m, 3)
        # 기존 세 관문(+3일, 랩과 같이 반올림한 정수 %로 비교)
        g1 = r0(r3) - r0(base[3][2]) >= 5
        g2 = (f3[0] >= 5 and b3[0] >= 5 and r0(f3[2]) > r0(base[3][2]) and r0(b3[2]) > r0(base[3][2]))
        g3 = n3 >= 15
        gates = ("①" if g1 else "✗①") + ("②" if g2 else "✗②") + ("③" if g3 else "✗③")
        half = (f"전반 {f3[2]:.0f}%({f3[0]})" if f3[0] else "전반 —") + " · " + (f"후반 {b3[2]:.0f}%({b3[0]})" if b3[0] else "후반 —")
        print(f"  {key:<28} n{n3:>4}(묶음 {episodes(m):>3}) "
              + " ".join(f"+{h}일 {rs[h][2]:5.1f}%" for h in HS)
              + f" | +3일 초과 {r3 - base[3][2]:+5.1f}%p 평균 {a3:+.2f}% (기준 {base[3][3]:+.2f}%)"
              + f" | {half} | 윌슨하한 {wl * 100:4.1f}% 이항p {pb:.3f} 자리옮김p {('%.3f' % ps) if ps is not None else '—'} | 관문 {gates}")
        out["sig"][key.split()[0]] = {"n": n3, "ep": episodes(m), "r": {h: round(rs[h][2], 1) for h in HS},
                                      "ex3": round(r3 - base[3][2], 1), "avg3": round(a3, 2),
                                      "half3": [None if not f3[0] else round(f3[2], 1), f3[0], None if not b3[0] else round(b3[2], 1), b3[0]],
                                      "wilson": round(wl * 100, 1), "p_binom": round(pb, 4), "p_shift": None if ps is None else round(ps, 4),
                                      "gates": [bool(g1), bool(g2), bool(g3)]}
    return out


dates = list(df.d)
last_ok = ALL.d.max()


def back(years, ref=None):
    t = pd.Timestamp(ref or last_bar) - pd.DateOffset(years=years)
    return str(t.date())


# 기존 측정 창 재구성: 2026-08-21(금) 기준 3년 내려받기 → 50봉 준비 구간 뒤부터, 끝 10봉 제외
REF = "2026-08-21"
i0 = next(i for i, d in enumerate(dates) if d >= back(3, REF))
iR = max(i for i, d in enumerate(dates) if d <= REF)
ORIG_LO, ORIG_HI = dates[i0 + 49], dates[iR - 10]
# 지금 랩을 --years 3 으로 돌렸을 때의 창(교차 확인용)
j0 = next(i for i, d in enumerate(dates) if d >= back(3))
LAB3_LO = dates[j0 + 49]

res = []
res.append(window("ORIG 기존 측정 창 재구성", ORIG_LO, ORIG_HI, "· QQQ_FACTS: 694일 · 기준 58/61/61/64 · down2 122건 68%"))
res.append(window("LAB3 지금 랩(3년)과 같은 창", LAB3_LO, last_ok, "· 랩 출력과 숫자가 같아야 함"))
res.append(window("3Y 최근 3년(달력)", back(3), last_ok))
res.append(window("5Y 최근 5년(달력)", back(5), last_ok))
res.append(window("PRE 산식 고르기 전(5년 창 중 ORIG 이전)", back(5), dates[i0 + 48], "· 표본 밖"))
res.append(window("POST 산식 고른 뒤(ORIG 이후)", dates[iR - 9], last_ok, "· 표본 밖"))
res = [r for r in res if r]

# 표본 밖 합계: PRE와 POST를 이어 붙여 한 번 더(기준선도 그 날들만)
OOS = ALL[((ALL.d >= back(5)) & (ALL.d < ORIG_LO)) | (ALL.d > ORIG_HI)]
print(f"\n── OOS 표본 밖 합계(PRE+POST) · {len(OOS)}거래일")
b3 = stat(OOS, 3)
print(f"  기준선 +3일 {b3[2]:.1f}% (평균 {b3[3]:+.2f}%)")
oos = {}
for key, mask_all in SIG.items():
    sub = OOS[mask_all.reindex(OOS.index)]
    n, k, r, a = stat(sub, 3)
    if not n:
        continue
    wl, pb = wilson_lb(r / 100, n), binom_p(k, n, b3[2] / 100)
    print(f"  {key:<28} n{n:>4} +3일 {r:5.1f}% 초과 {r - b3[2]:+5.1f}%p 평균 {a:+.2f}% | 윌슨하한 {wl * 100:4.1f}% 이항p {pb:.3f}")
    oos[key.split()[0]] = {"n": n, "r3": round(r, 1), "ex3": round(r - b3[2], 1), "wilson": round(wl * 100, 1), "p_binom": round(pb, 4)}
res.append({"window": "OOS", "days": len(OOS), "base3": round(b3[2], 1), "sig": oos})
r10 = window("10Y 약 10년(참고만 — 통과 조건 아님)", "0000", last_ok)
if r10:
    res.append(r10)

# 연도별 +3일(국면 의존 확인) — down2·tier1+만
print("\n── 연도별 +3일: 기준선 / down2 / tier1+ (괄호는 표본)")
ALL["y"] = ALL.d.str[:4]
for y, g in ALL.groupby("y"):
    b = stat(g, 3)
    cells = []
    for key in ("down2 2일+ 연속 하락", "tier1+ 등급 뜬 날 전부"):
        s = stat(g[SIG[key].reindex(g.index)], 3)
        cells.append(f"{s[2]:.0f}%({s[0]}) {s[2] - b[2]:+.0f}%p" if s[0] else "—")
    print(f"  {y}: 기준 {b[2]:.0f}%({b[0]}) | down2 {cells[0]} | tier1+ {cells[1]}")


# ── 지평별(+1·+3·+5·+10일) 유의성 — 화면 표가 네 지평을 다 보여 주므로 같은 잣대로 전부 잰다.
#    칸이 8신호×4지평=32개라 그중 하나가 우연히 좋아 보일 수 있다(다중비교) → 보정 문턱 0.05/32≈0.0016도 같이 적는다.
def hz(name, W):
    if len(W) < 60:
        return
    mid = W.d.iloc[len(W) // 2]
    F, Bk = W[W.d < mid], W[W.d >= mid]
    print(f"\n── 지평별 · {name} · {W.d.min()} ~ {W.d.max()} · {len(W)}일")
    print("  기준선: " + " · ".join(f"+{h}일 {stat(W, h)[2]:.1f}%" for h in HS))
    for key, mask_all in SIG.items():
        m = mask_all.reindex(W.index)
        sub = W[m]
        cells = []
        for h in HS:
            n, k, r, a = stat(sub, h)
            if n < 5:
                cells.append(f"+{h}일 —"); continue
            b = stat(W, h)[2]
            f_, b_ = stat(F[m.reindex(F.index)], h), stat(Bk[m.reindex(Bk.index)], h)
            ps = shift_p(W, m, h, B=2000) if len(W) >= 100 else None
            cells.append(f"+{h}일 {r:.1f}%({r - b:+.1f}) 하한{wilson_lb(r / 100, n) * 100:.1f} p{binom_p(k, n, b / 100):.3f}/{('%.3f' % ps) if ps is not None else '—'}"
                         f" 반{'' if not f_[0] else '%.0f' % f_[2]}:{'' if not b_[0] else '%.0f' % b_[2]}")
        print(f"  {key.split()[0]:<10} n{len(sub):>4} | " + " | ".join(cells))


hz("3Y", ALL[(ALL.d >= back(3)) & (ALL.d <= last_ok)])
hz("5Y", ALL[(ALL.d >= back(5)) & (ALL.d <= last_ok)])
hz("PRE 표본 밖(산식 고르기 전)", ALL[(ALL.d >= back(5)) & (ALL.d < ORIG_LO)])
hz("OOS 표본 밖 합계", OOS)
hz("ORIG", ALL[(ALL.d >= ORIG_LO) & (ALL.d <= ORIG_HI)])
hz("10Y(참고)", ALL)
print("\n── 연도별 +1일: 기준선 / down2 / down3 (괄호는 표본)")
for y, g in ALL.groupby("y"):
    b = stat(g, 1)
    cells = []
    for key in ("down2 2일+ 연속 하락", "down3 3일+ 연속 하락"):
        s_ = stat(g[SIG[key].reindex(g.index)], 1)
        cells.append(f"{s_[2]:.0f}%({s_[0]}) {s_[2] - b[2]:+.0f}%p" if s_[0] else "—")
    print(f"  {y}: 기준 {b[2]:.0f}%({b[0]}) | down2 {cells[0]} | down3 {cells[1]}")
print("  ※ 칸 읽는 법: 적중률(기준선 대비 %p) 하한=윌슨 95% 하한 p=이항/자리옮김 반=전반:후반 적중률")

print("\nJSON " + json.dumps(res, ensure_ascii=False))
print("\n※ 유의성 읽는 법: 윌슨하한이 기준선보다 높고 p가 0.05 미만이면 우연으로 보기 어렵다.")
print("  이항p는 표본이 서로 독립이라고 가정해 낙관적이다(연속 하락일은 뭉쳐 나온다) — 자리옮김p를 같이 본다.")
print("  이 도구는 읽기 전용이다. 화면 반영은 사용자 승인 후에만.")
