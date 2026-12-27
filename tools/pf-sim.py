#!/usr/bin/env python3
"""종목 교체·복합 로봇 연구 ⑤ 실험 A~E(읽기 전용) — 진입 · 부분익절 · 교체 · 비중 · 종목군.

기준: docs/2026-12-27-portfolio-robot-prereg.md §6~§10·§13·§14. 자료 = pf-build.py(ev.pkl) + pf-env.py(env.json). 엔진 = pf-lib.py.
사용: python tools/pf-sim.py --data /tmp/lab-data --out /tmp/pf [--jobs 4]
      python tools/pf-sim.py --phi --data ...        근거끼리 겹치는 정도만(수익률을 계산하지 않는다)
"""
import argparse
import importlib.util
import json
import os
import pickle
import time
from multiprocessing import Pool

import numpy as np

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
_sp = importlib.util.spec_from_file_location("pfl", os.path.join(ROOT, "tools/pf-lib.py")); L = importlib.util.module_from_spec(_sp); _sp.loader.exec_module(L); R = L.R
MK = {"합": None, "한국": "KR", "미국": "US"}
TP = ["단계", "볼밴", "과열", "거래량×캔들"]
SW = ["절반", "수익만", "손실 포함", "개선폭"]
ENT = ["교차2", "교차3", "정예"]
HOLD = (7, 10, 15, 20)


def load(d, fresh=False):
    T = pickle.load(open(os.path.join(d, "ev.pkl"), "rb")); return L.Data(T, json.load(open(os.path.join(d, "env.json"))))


def entry(s, name, h):
    if name in ("교차2", "교차3"): return s.safe(h) & (s.x[:, 0] >= int(name[-1]))
    return s.safe(h) & s.ev[0][:, 0] & s.ev[1][:, 0] & s.ev[3][:, 0]                              # 정예


def cart(s):
    g = s.g; return 1 + (g("up")[:, 0] > 0) + (g("cdl")[:, 0] > 0) + (g("shape")[:, 0] == 1) + (s.C[:, 0] > g("ma20")[:, 0]) + ~s.red[:, 0] + ((s.nh >= 15) & (s.hr >= .55))


def conds(s):
    sf, x, e = s.safe(7), s.x[:, 0], s.ev[:, :, 0]; c = {"다중신호 이상": e[0], "강한다중": s.tier[:, 0] == 3, "황금·황금 후보": s.gold[:, 0], "캔들 신호": s.g("cdl")[:, 0] > 0, "② 모양": e[1], "③ 당일 매수세": e[2], "⑤ 업종 흐름": e[4], "⑥ 경제·유동성": e[5]}
    for p in (60, 70, 80):
        for n in (10, 15, 30): c[f"적중률 {p}%↑ · {n}건↑"] = (s.nh >= n) & (s.hr >= p / 100)
    for k in (2, 3, 4): c[f"안전 · 교차 {k}↑"] = sf & (x >= k)
    for p in (60, 70, 80):
        for k in (2, 3, 4): c[f"안전 · 적중률 {p}%↑ · 교차 {k}↑"] = sf & (s.nh >= 15) & (s.hr >= p / 100) & (x >= k)
    q = cart(s)
    for k in (5, 6, 7): c[f"모의구매 점검 {k}/7↑"] = q >= k
    el = entry(s, "정예", 7); c["정예"] = el; c["100%형"] = sf & e.all(0); c["정예 · 하락장 제외"] = el & (s.rg >= 0); return c


def stars(p): return "" if p >= .05 else "*" if p >= .01 else "**"


def judge(cells, nmin=100, extra=True):
    """cells = {칸: (건수, 차이, p)}, '합234' = 합친 p. → (판정, 이유)"""
    n, d, p = cells["①"]
    if n < nmin: return "표본 부족"
    if not (d > 0 and p < .05): return "①에서 탈락"
    q = [cells[k][1] for k in ("②", "③", "④")]
    if not all(v > 0 for v in q): return "다른 칸에서 뒤집힘"
    if not cells["합"][2] < .01: return "합친 근거 부족"
    return "통과" if extra else "부가 조건 미달"


# ── A 진입 ──────────────────────────────────────────────────────────────
def expA(s):
    gross, net = L.trade(s, 7, cost=False), L.trade(s, 7); base = (s.er >> 2) & 1 == 0; ex = gross - s.E["ma7"].to_numpy(float); C = conds(s); out = []; cd = s.g("shape")
    single = {L.EV[i]: s.ev[i][:, 0] for i in range(6)}; good = []
    def one(name, g):
        for mn, m in MK.items():
            mm = base & (np.ones(s.n, bool) if m is None else s.mk == m); c, ok = {}, True; w234 = np.zeros(s.n, bool)
            for k, w in s.part.items():
                z = w & mm; c[k] = R.two(ex[z], g[z], s.mo[z]); q = net[z & g]; q = q[np.isfinite(q)]; c[k + "비용뒤"] = (len(q), float(q.mean()) if len(q) else np.nan, float((q > 0).mean()) if len(q) else np.nan, R.pf(q) if len(q) else np.nan)
                if k != "①": w234 |= z; ok &= c[k + "비용뒤"][1] > 0
            c["합"] = R.two(ex[w234], g[w234], s.mo[w234]); z = mm & g; t = s.t[z & np.isfinite(net)]; top = np.unique(t, return_counts=True)[1].max() / len(t) if len(t) else np.nan
            out.append({"조건": name, "시장": mn, "칸": c, "한 종목 비중": float(top), "판정": judge(c, extra=ok)})
    for k, g in single.items():
        z = s.part["①"] & base; n, d, p = R.two(ex[z], g[z], s.mo[z])
        if n >= 100 and d > 0 and p < .05: good.append(k)
    for k, g in C.items(): one(k, g)
    if len(good) >= 2: one("핵심 교집합형(" + "+".join(x[0] for x in good) + ")", s.safe(7) & np.all([single[k] for k in good], 0))
    one("(비교) 교차 근거 없는 강한매수", s.x[:, 0] == 0)
    return {"표": out, "①에서 살아남은 근거": good}


# ── B 부분익절 ──────────────────────────────────────────────────────────
def expB(s):
    out, lv = [], []
    for h in HOLD:
        b = L.trade(s, h); g0 = L.trade(s, h, cost=False) - s.E[f"ma{h}"].to_numpy(float); alt = {m: L.trade(s, h, m) for m in TP}
        for e in ENT:
            sel = entry(s, e, h)
            for mn, m in MK.items():
                z0 = sel & (np.ones(s.n, bool) if m is None else s.mk == m); row = {"보유": h, "진입": e, "시장": mn}
                for k, w in s.part.items():
                    q = b[z0 & w]; x = g0[z0 & w]; ok = np.isfinite(q); q = q[ok]; _, xm, xp = R.clus(x, s.mo[z0 & w]); row[k] = (len(q), float(q.mean()) if len(q) else np.nan, float((q > 0).mean()) if len(q) else np.nan, R.pf(q) if len(q) else np.nan, xm, xp)
                lv.append(row)
                for t in TP:
                    d = alt[t] - b; c = {}; w234 = z0 & ~s.part["①"]
                    for k, w in s.part.items(): c[k] = R.clus(d[z0 & w], s.mo[z0 & w])
                    c["합"] = R.clus(d[w234], s.mo[w234]); z = z0 & s.part["①"]; pfu = (R.pf(alt[t][z]) or 0) > (R.pf(b[z]) or 0); out.append({"익절": t, "보유": h, "진입": e, "시장": mn, "칸": c, "판정": judge(c, extra=bool(pfu))})
    return {"짝 비교": out, "보유 기간": lv}


# ── C·D·E 계좌 ─────────────────────────────────────────────────────────
S = None
def _init(d, groups):
    global S; S = load(d); S.groups = groups; S.count()


SEG = {"미국 대형 성장주": ("US", dict(hold=20, tp=True, swap="개선폭", dip=.03)), "미국 중소형주": ("US", dict(hold=7, sl=.08, how="10%")), "국장 대형주": ("KR", dict(hold=10, tp=True)), "국장 중소형·고변동": ("KR", dict(hold=3, sl=.05, how="10%")),
       **{f"레버리지 {n} · {'미국' if m == 'US' else '한국'}": (m, dict(hold=h, sl=.06, how="10%")) for m in ("US", "KR") for n, h in (("산 날 종가", 1), ("1거래일 뒤", 2), ("3거래일 뒤", 4), ("5거래일 뒤", 6))}}


def seg_sel(s, name, hold):
    k, z, cap = s.kind, s.E["size"].to_numpy(), s.E["cap"].to_numpy(float); st = k == "주식"; sf = s.safe(hold); x = s.x[:, 0]; g = s.g
    if name == "미국 대형 성장주": return sf & st & (z == "대형") & s.E["sector"].isin(L.GROW).to_numpy() & (s.E["eps4"].to_numpy(float) > 0) & (x >= 2)
    if name == "미국 중소형주": return sf & st & np.isin(z, ["중형", "소형"]) & (x >= 3)
    if name == "국장 대형주": return sf & st & (z == "대형") & (s.gold[:, 0] | ((g("pull")[:, 0] == 5) & (s.C[:, 0] > g("ma60")[:, 0]) & (s.E["dh20"].to_numpy(float) <= -.05)))
    if name == "국장 중소형·고변동": return sf & st & (np.isin(z, ["중형", "소형"]) | (s.E["vol"].to_numpy() == "고변동")) & (x >= 3)
    return sf & (k == "레버리지") & (x >= 2)


def job(a):
    kind, mk, kw = a["kind"], a["mk"], {k: v for k, v in a.items() if k in ("hold", "tp", "swap", "how", "sl", "dip", "control", "lag")}; h = kw["hold"]; sel = seg_sel(S, a["name"], h) if kind == "E" else entry(S, a["ent"], h); o = {**a, "칸": {}}
    for k in S.part:
        r = L.account(S, sel, mk, k, **kw); g = L.swap_gain(S, r) if kw.get("swap") and not kw.get("lag") else np.zeros((0, 4)); m, d = L.monthly(r["d"], r["r"] - r["same"]); _, rr = L.monthly(r["d"], np.log1p(r["r"])); y, yr = np.unique(r["d"] // 10000, return_inverse=True)
        n, gm, gp = R.clus(g[:, 1], g[:, 0]); o["칸"][k] = {**L.summ(r), "달": m.tolist(), "초과": d.tolist(), "월": rr.tolist(), "해": {int(b): float(np.prod(1 + r["r"][yr == i]) - 1) for i, b in enumerate(y)}, "교체이득": (n, gm, gp, float(g[:, 2].mean()) if n else np.nan, float(g[:, 3].mean()) if n else np.nan)}
        if a.get("keep"): o["칸"][k]["daily"] = (r["d"].tolist(), r["r"].tolist(), r["inv"].tolist(), r["same"].tolist())
    return o


def pool3(o, key="초과", base=None, parts=("②", "③", "④")):
    x, m = [], []
    for k in parts:
        v = np.array(o["칸"][k][key]) - (np.array(base["칸"][k][key]) if base else 0); x.append(v); m.append(np.array(o["칸"][k]["달"]))
    return R.clus(np.concatenate(x), np.concatenate(m))


def cells(o, key="초과", base=None):
    c = {}
    for k in o["칸"]: v = np.array(o["칸"][k][key]) - (np.array(base["칸"][k][key]) if base else 0); c[k] = R.clus(v, np.array(o["칸"][k]["달"]))
    c["합"] = pool3(o, key, base); return c


def judge_acc(o):
    """계좌 합격선: ① 거래 50회↑ ∧ 월 초과(같은 비중 지수) > 0 (p<.05), ②③④ 모두 > 0 ∧ 합쳐 p<.01, 연 수익 > 0 ∧ 최대 낙폭이 지수보다 작음."""
    c = cells(o); q = [o["칸"][k] for k in ("②", "③", "④")]; j = judge({**c, "①": (o["칸"]["①"]["거래"], *c["①"][1:])}, 50, all(z["연"] > 0 and z["낙폭"] > z["지수낙폭"] for z in q)); return c, j


def judge_swap(o, base, late):
    c = cells(o, "월", base); g = o["칸"]["①"]["교체이득"]; ok = late is not None and np.sign(pool3(late, "월", base)[1]) == np.sign(c["합"][1]); return c, judge({**c, "①": (o["칸"]["①"]["교체"], *c["①"][1:])}, 30, bool(ok and g[1] > 0))


def expD(s):
    """투자한 돈 1원당 수익: 가중 평균 − 단순 평균(달 단위 묶음)."""
    out = []
    for e in ("교차2", "교차3"):
        for h in (7, 20):
            r = L.trade(s, h); sel = entry(s, e, h) & np.isfinite(r)
            for mn, m in (("한국", "KR"), ("미국", "US")):
                for how in ("신호별", "종합", "변동성", "종합×변동성"):
                    W = L.weights(s, how); c = {}
                    def f(z):
                        x, w, mo = r[z], W[z], s.mo[z]; n = len(x)
                        if n < 10: return n, np.nan, 1.
                        a, b = (w * x).sum() / w.sum(), x.mean(); u = w * (x - a) / w.sum() - (x - b) / n; _, i = np.unique(mo, return_inverse=True); q = np.bincount(i, u); M = len(q); se = np.sqrt((q ** 2).sum() * M / max(1, M - 1)); return n, float(a - b), R.tp((a - b) / se, M - 1) if se > 0 and M > 2 else 1.
                    z0 = sel & (s.mk == m)
                    for k, w in s.part.items(): c[k] = f(z0 & w)
                    c["합"] = f(z0 & ~s.part["①"]); out.append({"진입": e, "보유": h, "시장": mn, "비중": how, "칸": c})
    return out


def jobs_list():
    J = []
    for mk in ("KR", "US"):
        for e in ENT:
            for h in HOLD:
                for tp in (False, True):
                    J.append(dict(kind="C", mk=mk, ent=e, hold=h, tp=tp, swap=None, keep=True))
                    for sw in SW: J += [dict(kind="C", mk=mk, ent=e, hold=h, tp=tp, swap=sw, keep=True), dict(kind="C", mk=mk, ent=e, hold=h, tp=tp, swap=sw, lag=1)]
                J.append(dict(kind="C", mk=mk, ent=e, hold=h, tp=False, swap=None, control=True, keep=True))
        for e in ("교차2", "교차3"):
            for h in (7, 20):
                for how in ("신호별", "종합", "변동성", "종합×변동성"): J.append(dict(kind="D", mk=mk, ent=e, hold=h, how=how))
    for n, (mk, kw) in SEG.items(): J.append(dict(kind="E", mk=mk, name=n, keep=True, **kw))
    return J


def cut_tab(s):
    """국면·시총·변동성별 성적(보고용, 판정에 쓰지 않음). 7일·20일 보유, 교차2·교차3."""
    out = []; z = s.E["size"].fillna("모름").to_numpy(); v = s.E["vol"].fillna("모름").to_numpy(); rg = np.array(["횡보장", "상승장", "하락장"])[s.rg]; p = s.kind
    for h in (7, 20):
        r = L.trade(s, h); x = L.trade(s, h, cost=False) - s.E[f"ma{h}"].to_numpy(float)
        for e in ("교차2", "교차3"):
            sel = entry(s, e, h)
            for m in ("KR", "US"):
                for nm, a, vals in (("국면", rg, ("상승장", "횡보장", "하락장")), ("시총", z, ("대형", "중형", "소형", "모름")), ("변동성", v, ("고변동", "저변동")), ("종류", p, ("주식", "ETF", "일반", "레버리지"))):
                    for q in vals:
                        w = sel & (s.mk == m) & (a == q) & np.isfinite(r)
                        if w.sum() < 15: continue
                        a1, a2 = w & (s.yr <= 2021), w & (s.yr >= 2022); out.append({"보유": h, "진입": e, "시장": m, "나눔": nm, "값": q, "n": int(w.sum()), "평균": float(r[w].mean()), "승률": float((r[w] > 0).mean()), "초과": float(np.nanmean(x[w])), "앞": float(np.nanmean(x[a1])) if a1.any() else np.nan, "뒤": float(np.nanmean(x[a2])) if a2.any() else np.nan})
    return out


def overlap(s):
    base = (s.er >> 2) & 1 == 0; C, g = s.phi(base); s.groups = g; s.count(); print("근거끼리 함께 켜지는 정도(φ) · 사건", int(base.sum()))
    for i in range(6): print("  ", L.EV[i], " ".join(f"{C[i, j]:+.2f}" for j in range(6)), f"· 켜진 비율 {s.ev[i][base, 0].mean():.2f}")
    print("하나로 합친 짝:", [[L.EV[i][0] for i in x] for x in g if len(x) > 1] or "없음"); x = s.x[:, 0]
    for k in s.part: w = base & s.part[k]; print("  ", k, "사건", int(w.sum()), "· 교차 0~6개", np.bincount(x[w], minlength=7).tolist(), "· 안전", int((w & s.safe(7)).sum()), "· 정예", int((w & entry(s, "정예", 7)).sum()), "· 업종 자료 있음", round(float(s.flow_known[w, 0].mean()), 2), "· ⑥ 자료 있음", round(float(np.mean([np.isfinite(s.e6v[m][w & (s.mk == m), 0]).mean() for m in ("KR", "US") if (w & (s.mk == m)).any()])), 2))
    return g


def f3(c): return f"{c[1] * 100:+.2f}%p({c[0]}{stars(c[2])})" if c[1] == c[1] else f"-({c[0]})"


def main():
    ap = argparse.ArgumentParser(); ap.add_argument("--data", required=True); ap.add_argument("--out"); ap.add_argument("--jobs", type=int, default=4); ap.add_argument("--phi", action="store_true"); a = ap.parse_args(); t0 = time.time()
    s = load(a.data); print("사건", s.n, {k: int(w.sum()) for k, w in s.part.items()}, flush=True); g = overlap(s)
    if a.phi: return
    A = expA(s); print(f"\n[A 진입] {time.time() - t0:.0f}초 · ①에서 살아남은 근거 {A['①에서 살아남은 근거']}")
    for o in A["표"]:
        c = o["칸"]; print(f"{o['조건']} | {o['시장']} | " + " · ".join(k + f3(c[k]) for k in ("①", "②", "③", "④")) + f" | 합 p{c['합'][2]:.3f} | 비용뒤 " + "/".join(f"{c[k + '비용뒤'][1] * 100:+.2f}" for k in ("①", "②", "③", "④")) + f" | 승률 " + "/".join(f"{c[k + '비용뒤'][2] * 100:.0f}" for k in ("①", "②", "③", "④")) + f" | {o['판정']}")
    B = expB(s); print(f"\n[B 부분익절] {time.time() - t0:.0f}초 · 판정", {q: sum(o["판정"] == q for o in B["짝 비교"]) for q in {o["판정"] for o in B["짝 비교"]}})
    for o in B["짝 비교"]:
        if o["시장"] == "합" or o["판정"] == "통과": c = o["칸"]; print(f"{o['익절']} {o['보유']}일 {o['진입']} {o['시장']} | " + " · ".join(k + f3(c[k]) for k in ("①", "②", "③", "④")) + f" | 합 p{c['합'][2]:.3f} | {o['판정']}")
    print("[보유 기간]")
    for r in B["보유 기간"]: print(f"{r['보유']}일 {r['진입']} {r['시장']} | " + " · ".join(f"{k} n{r[k][0]} 평균{r[k][1] * 100:+.2f} 승{r[k][2] * 100:.0f} PF{r[k][3]:.2f} 초과{r[k][4] * 100:+.2f}{stars(r[k][5])}" for k in ("①", "②", "③", "④")))
    D = expD(s); cut = cut_tab(s); J = jobs_list(); print(f"\n[계좌] {len(J)}개 × 4칸 …", flush=True)
    with Pool(a.jobs, initializer=_init, initargs=(a.data, g)) as p: res = p.map(job, J, chunksize=4)
    print(f"계좌 끝 {time.time() - t0:.0f}초"); key = lambda o: (o["mk"], o.get("ent"), o["hold"], o.get("tp", False)); base = {key(o): o for o in res if o["kind"] == "C" and not o["swap"] and not o.get("control")}; late = {(*key(o), o["swap"]): o for o in res if o.get("lag")}
    def line(o): return " / ".join(f"{k} 연{z['연'] * 100:+.1f} 낙{z['낙폭'] * 100:.0f} 거래{z['거래']} 승{z['승률'] * 100:.0f} PF{z['손익비']:.2f} 비중{z['비중'] * 100:.0f} 같은비중지수{z['같은비중'] * 100:+.1f}" for k, z in o["칸"].items())
    print("[C 계좌]")
    for o in res:
        if o["kind"] == "C" and not o.get("lag"):
            c, j = judge_acc(o); o["계좌판정"] = j; o["계좌칸"] = c; n = f"{o['mk']} {o['ent']} {o['hold']}일{' 단계익절' if o['tp'] else ''} {'현금조절' if o.get('control') else o['swap'] or '유지'}"
            if o["swap"]: q, w = judge_swap(o, base[key(o)], late.get((*key(o), o["swap"]))); o["교체칸"], o["교체판정"] = q, w
            if o.get("control"): o["교체칸"] = cells(o, "월", base[key(o)]); o["교체판정"] = judge({**o["교체칸"], "①": (o["칸"]["①"]["거래"], *o["교체칸"]["①"][1:])}, 50)
            print(f"{n} | {line(o)} | 지수 대비 월 " + " ".join(k + f3(c[k]) for k in ("①", "②", "③", "④")) + f" 합p{c['합'][2]:.3f} → {j}" + (f" | 유지 대비 월 " + " ".join(k + f3(o['교체칸'][k]) for k in ("①", "②", "③", "④")) + f" · 1회당 " + " ".join(f"{k}{z['교체이득'][1] * 100:+.2f}%p({z['교체이득'][0]})" for k, z in o["칸"].items()) + f" → {o['교체판정']}" if "교체판정" in o else ""))
    print("[D 비중]")
    acc = {(o["mk"], o["ent"], o["hold"], o["how"]): o for o in res if o["kind"] == "D"}
    for d in D:
        m = "KR" if d["시장"] == "한국" else "US"; o = acc[(m, d["진입"], d["보유"], d["비중"])]; b = base[(m, d["진입"], d["보유"], False)]; ok = all(o["칸"][k]["낙폭"] - b["칸"][k]["낙폭"] >= -.02 for k in ("②", "③", "④")); d["판정"] = judge(d["칸"], extra=ok); d["계좌"] = {k: {q: v for q, v in z.items() if q not in ("달", "초과", "월")} for k, z in o["칸"].items()}
        print(f"{d['시장']} {d['진입']} {d['보유']}일 {d['비중']} | 1원당 " + " · ".join(k + f3(d["칸"][k]) for k in ("①", "②", "③", "④")) + f" 합p{d['칸']['합'][2]:.3f} | 계좌 연(고정→) " + " ".join(f"{k}{b['칸'][k]['연'] * 100:+.1f}→{o['칸'][k]['연'] * 100:+.1f}(낙{b['칸'][k]['낙폭'] * 100:.0f}→{o['칸'][k]['낙폭'] * 100:.0f}, 비중{b['칸'][k]['비중'] * 100:.0f}→{o['칸'][k]['비중'] * 100:.0f})" for k in ("①", "②", "③", "④")) + f" | {d['판정']}")
    print("[E 종목군]")
    for o in res:
        if o["kind"] == "E": c, j = judge_acc(o); o["계좌판정"], o["계좌칸"] = j, c; print(f"{o['name']} | {line(o)} | 지수 대비 월 " + " ".join(k + f3(c[k]) for k in ("①", "②", "③", "④")) + f" 합p{c['합'][2]:.3f} → {j}")
    print("[국면·시총·변동성]")
    for c in cut: print(f"{c['시장']} {c['보유']}일 {c['진입']} {c['나눔']} {c['값']} n{c['n']} 평균{c['평균'] * 100:+.2f} 승{c['승률'] * 100:.0f} 시장초과{c['초과'] * 100:+.2f} (앞{c['앞'] * 100:+.2f}/뒤{c['뒤'] * 100:+.2f})")
    ps = [o for o in A["표"] + B["짝 비교"] + D if o["판정"] == "통과"] + [o for o in res if "통과" in (o.get("계좌판정"), o.get("교체판정"))]; print("\n①~④를 모두 넘은 것:", len(ps))
    if a.out: os.makedirs(a.out, exist_ok=True); pickle.dump({"A": A, "B": B, "D": D, "acc": res, "cut": cut, "groups": g, "index": s.T["index"]}, open(os.path.join(a.out, "res.pkl"), "wb"), protocol=4)
    print(f"끝 {time.time() - t0:.0f}초")


if __name__ == "__main__": main()
