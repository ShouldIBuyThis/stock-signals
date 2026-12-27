#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""경제환경 판정 방식 비교(읽기 전용) — 사전 등록: docs/2026-12-26-health-env-prereg.md

  python tools/hc-env-lab.py --selftest          # 가짜 자료 검사(외부 요청 없음)
  python tools/hc-env-lab.py --data /tmp/lab-data  # 본 실행(CI) — hc-collect.py가 모은 파일 + 지금 쓰는 지표
지표 수집·z·묶음·상한은 econ-score-lab2.py / econ-daily.py를 불러서 쓴다(다시 짜지 않는다). 저장소에는 아무것도 쓰지 않는다.
"""
import argparse, importlib.util, json, os, sys, tempfile
import numpy as np
import pandas as pd

HERE = os.path.dirname(os.path.abspath(__file__))
_s = importlib.util.spec_from_file_location("gap", os.path.join(HERE, "econ-gap-lab.py"))
G = importlib.util.module_from_spec(_s)
_s.loader.exec_module(G)
L2, L1, ED, OX, log, sst, rnd = G.L2, G.L1, G.ED, G.OX, G.log, G.sst, G.rnd
DEV, VAL = ("2004-01-01", "2014-12-31"), ("2015-01-01", "2026-09-30")
TW = {**L2.TW, "A": 0.5}                     # A = 승인·임상 등록 건수(새로 더하는 종류). 나머지는 운영 비중 그대로
SUM12 = "sum12"                              # 건수: 최근 12개월 합의 전년 대비

# 새 지표: id: (이름, (파일, 열쇠…), 변환, 발표 지연일, 종류, 묶음)
N = {}
LINES = {}
TRUTH = {}


def ser(d):
    return pd.Series({pd.Timestamp(k): float(v) for k, v in d.items() if v is not None}, dtype=float).sort_index()


def quarterly(s):
    p = s.copy(); p.index = p.index.to_period("Q"); p = p[~p.index.duplicated(keep="last")]
    return p.reindex(pd.period_range(p.index[0], p.index[-1], freq="Q"))


def change(s, tf, how="mean"):
    """원래 값 → 전년 대비 변화(운영과 같은 변환)."""
    if tf in (L2.Q4, L2.D4):
        p = quarterly(s); t = (p / p.shift(4) - 1) * 100 if tf == L2.Q4 else p - p.shift(4)
        t.index = [pd.Timestamp(q.year, q.quarter * 3, 1) for q in t.index]
        return t.dropna(), True
    if tf == SUM12:
        m = s.asfreq("MS").fillna(0) if len(s) and (s.index.to_series().diff().dt.days.median() < 40) else s
        n = 12 if (m.index.to_series().diff().dt.days.median() < 40) else 4
        a = m.rolling(n).sum(); return ((a / a.shift(n) - 1) * 100).replace([np.inf, -np.inf], np.nan).dropna(), n == 4
    return ED.transform(ED.to_monthly(s, how), tf).dropna(), False


def zz(t, qtr, yrs=5):
    k = (4 if qtr else 12) * yrs
    return ED.rz(t, win=k, minn=12 if qtr else 24).dropna()


def avail(ids, d, T, Z, MT):
    """그날 이미 발표된 값만: {지표: (관측월, z, 변화율)}"""
    o = {}
    for i in ids:
        if i not in Z:
            continue
        m, z = ED.avail(Z[i], MT[i][3], d)
        if z is not None and (d - m).days <= L2.STALE:
            o[i] = (m, z, float(T[i].get(m, np.nan)))
    return o


def judge(line, v, MT, prule=False, need=L2.NEED):
    """rule A = 지금 산식. B1 = 같은 산식에서 '나쁜 쪽' 판정만 감소·둔화로 나눔. B2 = B1 + 가격 규칙."""
    cl = {}
    for i, sg in L2.parse(line):
        if i in v:
            _, k, c, _ = MT[i]
            b = cl.setdefault(c, {"k": k, "z": [], "g": [], "i": []})
            b["z"].append(sg * float(np.clip(v[i][1], -L2.CLIP, L2.CLIP))); b["g"].append(sg * v[i][2]); b["i"].append(i)
    if len(cl) < need or len({b["k"] for b in cl.values()}) < 2:
        return {"st": "na", "A": "na", "n": len(cl)}
    B = list(cl.values())
    z = np.array([np.mean(b["z"]) for b in B]); sh = L2.capshare([TW[b["k"]] for b in B], max(L2.CAP, 1 / len(B)))
    dr = np.where(z >= L2.THR, 1, np.where(z <= -L2.THR, -1, 0))
    a = float(sh @ dr); A = "up" if a >= 1 / 3 - 1e-9 else "down" if a <= -1 / 3 + 1e-9 else "mid"
    if prule and any(b["k"] == "S" and x == 1 for b, x in zip(B, dr)):          # 가격은 평소보다 약하지만 매출·출하가 평소보다 강하면 가격을 '평소'로 본다
        dr = np.array([0 if b["k"] == "P" and x == -1 else x for b, x in zip(B, dr)])
    net = float(sh @ dr)
    st = "up" if net >= 1 / 3 - 1e-9 else "mid"
    fall = np.array([np.nanmean(b["g"]) < 0 for b in B])
    if net <= -1 / 3 + 1e-9:
        bad = dr == -1
        st = "down" if sh[bad & fall].sum() >= sh[bad].sum() / 2 else "slow"      # 나쁜 쪽 비중의 절반 이상이 실제로 줄었을 때만 악화
    return {"st": st, "A": A, "n": len(cl), "net": net, "N1": float(sh @ z), "fall": rnd(float(sh[fall].sum()), 3),
            "b": [[b["i"], b["k"], rnd(float(s), 3), int(x), bool(f)] for b, s, x, f in zip(B, sh, dr, fall)]}


def boot(f, n, reps=1000, L=4, seed=7):
    """분기 덩어리(4분기) 재추출 — f(번호 배열) → 값."""
    r = np.random.default_rng(seed); o = []
    for _ in range(reps):
        i = (r.integers(0, n, n // L + 1)[:, None] + np.arange(L)).ravel()[:n] % n
        x = f(i)
        if x is not None and np.isfinite(x): o.append(x)
    return np.array(o)


def fit(P, col):
    """설명력. P: [분기, 테마, 상태, 연속값 N1, 실제 매출 증가율 y, 실제 매출의 5년 z]"""
    d = P[P[col] != "na"]
    neg = d[d[col] == "down"]; low = d[d[col].isin(["down", "slow"])]; up = d[d[col] == "up"]
    y0, zl = d.y < 0, d.yz <= -.5
    o = {"n": len(d), "악화": len(neg), "둔화": int((d[col] == "slow").sum()), "개선": len(up),
         "악화 중 실제 감소%": rnd((neg.y < 0).mean() * 100, 1) if len(neg) else None, "악화 중 실제 증가%": rnd((neg.y >= 0).mean() * 100, 1) if len(neg) else None,
         "감소를 악화로 잡음%": rnd((d[y0][col] == "down").mean() * 100, 1) if y0.any() else None, "감소인데 개선%": rnd((d[y0][col] == "up").mean() * 100, 1) if y0.any() else None,
         "약한 쪽 적중%": rnd((low.yz <= -.5).mean() * 100, 1) if len(low) else None, "평소 이하 기준선%": rnd(zl.mean() * 100, 1), "감소 기준선%": rnd(y0.mean() * 100, 1),
         "상태별 실제 증가율": {k: [rnd(g.y.median(), 1), len(g)] for k, g in d.groupby(col)}}
    return o


def rho(P, a="N1", b="yz"):
    q = P.dropna(subset=[a, b]); return float(sst.spearmanr(q[a], q[b])[0]) if len(q) >= 12 else None


def panel(line, y, T, Z, MT, ids=None):
    """분기 말 다음 달 끝(실제 매출이 나오기 전)에 볼 수 있던 상태 vs 그 분기 실제 매출 증가율."""
    t, _ = change(y, L2.Q4); yz = zz(t, True); R = []
    for m, g in t.items():
        if not pd.Timestamp(DEV[0]) <= m <= pd.Timestamp(VAL[1]):
            continue
        d = m + pd.offsets.MonthEnd(2)                                   # 분기가 끝나고 한 달 뒤. 실제 매출은 75일쯤 뒤에 나온다
        v = avail([i for i, _ in L2.parse(line)], d, T, Z, MT); a, b = judge(line, v, MT), judge(line, v, MT, True)
        R.append({"q": m, "d": d, "A": a["A"], "B1": a["st"], "B2": b["st"], "N1": a.get("N1"), "net": a.get("net"), "nb": a["n"], "y": g, "yz": yz.get(m, np.nan)})
    return pd.DataFrame(R)


def cut(P, per):
    return P[(P.q >= per[0]) & (P.q <= per[1])]


# ───────────────────────── 사전 등록 정의(결과를 보기 전에 고정) ─────────────────────────
Q4, D4 = L2.Q4, L2.D4
N.update({
    "rx_spend": ("처방약 지출", ("BEA", "DRXDRC"), "yoy3", 35, "S", "rx_spend"), "rx_vol": ("처방약 사용량(물가 뺀 값)", ("BEA", "DRXDRA"), "yoy3", 35, "V", "rx_vol"),
    "appr": ("FDA 신약·새 적응증 승인", ("FDA", "all"), SUM12, 15, "A", "appr"), "nme": ("FDA 신약 첫 승인", ("FDA", "nme"), SUM12, 15, "A", "nme"),
    "trial": ("산업계 2·3상 새 등록", ("CTG", "p23"), SUM12, 10, "A", "trial"), "px_bio": ("생물의약품 가격", ("BLS", "PCU325414325414"), "yoy", 20, "P", "bio_px"),
    "h_biotech": ("생명공학 연구 고용", ("BLS", "CES6054171401"), "yoy3", 40, "H", "bio_hire"),
    "dev_spend": ("의료기기 지출", ("BEA", "DTMERC"), "yoy3", 35, "S", "dev_spend"), "ip_dev": ("의료기기 생산", ("G17", "N3391"), "yoy3", 20, "V", "dev_prod"),
    "px_dev": ("수술·의료 기구 가격", ("BLS", "PCU339112339112"), "yoy", 20, "P", "dev_px"), "px_dev2": ("전자 의료기기 가격", ("BLS", "PCU334510334510"), "yoy", 20, "P", "dev_px"),
    "h_dev": ("의료기기 제조 고용", ("BLS", "CES3133910001"), "yoy3", 40, "H", "dev_hire"), "fda_dev": ("FDA 의료기기 허가", ("FDA", "dev"), SUM12, 40, "A", "dev_appr"),
    "hosp_rev": ("병원 매출", ("QSS", "622A|QREV|0"), Q4, 80, "S", "hosp_rev"), "hosp_spend": ("병원 지출", ("BEA", "DHSPRC"), "yoy3", 35, "S", "hosp_rev"),
    "amb_rev": ("외래 진료 매출", ("QSS", "621A|QREV|0"), Q4, 80, "S", "amb_rev"), "hosp_days": ("입원 일수", ("QSS", "622A|INPAT|0"), Q4, 80, "V", "hosp_use"),
    "hosp_disc": ("퇴원 환자 수", ("QSS", "622A|DISC|0"), Q4, 80, "V", "hosp_use"), "hosp_margin": ("병원 이익률", ("QSS", "margin"), D4, 80, "M", "hosp_margin"),
    "px_hosp": ("병원 가격", ("BLS", "PCU622110622110"), "yoy", 20, "P", "hosp_px"), "h_hosp": ("병원 고용", ("BLS", "CES6562200001"), "yoy3", 10, "H", "hosp_hire"),
    "ins_prem": ("건강보험료 가격", ("BLS", "PCU524114524114"), "yoy", 20, "P", "ins_px"), "ins_net": ("보험료 − 지급 보험금", ("BEA", "DMINRC"), "yoy3", 35, "M", "ins_net"),
    "med_spend": ("전체 의료비 지출(보험사에는 비용)", ("BEA", "DHLCRC"), "yoy3", 35, "C", "med_cost"),
})
LINES.update({"대형 제약": "m_vs_pharma rx_spend us_ip_pharma rx_vol p_pharma h_pharma appr", "바이오": "trial nme q_rnd px_bio h_biotech -x_y10", "의료기기·로봇수술": "m_no_inst dev_spend ip_dev px_dev px_dev2 h_dev fda_dev",
              "병원·의료서비스": "hosp_rev hosp_spend amb_rev hosp_days hosp_disc px_hosp h_hosp hosp_margin", "건강보험": "ins_prem ins_net -med_spend"})
FUND = {"대형 제약": "FPHAX", "바이오": "FBIOX", "의료기기·로봇수술": "FSMEX", "병원·의료서비스": "FSHCX", "건강보험": "FSHCX"}
TRUTH.update({"healthcare": "385", "ai_semi": "334", "ai_infra": "374", "network": "384", "optical": "384", "grid": "335", "autonomous": "376", "space": "386", "defense": "386", "staples": "311", "oil": "324", "copper": "381",
              "industrials": "333", "robotics": "333", "discretionary": "RET", "software": "513"})          # 분기 기업 재무 조사(QFR)의 같은 산업 매출
HSP = "h_hosp px_hosp"                                                                                    # 병원 매출을 설명하는 시험에는 매출 지표를 넣지 않는다


def newdata(p):
    J = lambda n: json.load(open(os.path.join(p, n + ".json")))
    Q, B, L, F, C, g = J("QSS")["s"], J("BEA")["s"], J("BLS")["s"], J("FDA"), J("CTG"), J("G17")
    r, e = ser(Q["622A|QREV|0"]), ser(Q["622A|QEXP|0"]); A = ser(F["nme"]).add(ser(F["eff"]), fill_value=0); dv = ser(F["dev"]["510k"]).add(ser(F["dev"]["pma"]), fill_value=0)
    now = pd.Timestamp(pd.Timestamp.now().year, pd.Timestamp.now().month, 1)                                # 진행 중인 달·분기의 건수는 뺀다
    X = {"margin": ((r - e) / r * 100).dropna(), "all": A[A.index < now], "nme": ser(F["nme"])[lambda x: x.index < now], "dev": dv[dv.index < now], "p23": ser(C["p23"])[lambda x: x.index < now]}
    X = {k: v[v.index >= "1980-01-01"] for k, v in X.items()}
    src = lambda a, b: X[b] if b in X else ser({"QSS": Q, "BEA": B, "BLS": L, "G17": g}[a][b])
    return {i: src(*v[1]) for i, v in N.items()}, J


def gather(data):
    tmp = tempfile.mkdtemp(prefix="hcenv"); os.makedirs(os.path.join(tmp, "economic_history"), exist_ok=True)
    asof, _ = ED.last_complete_session(ED.nyse_cal()); today = str(ED.now_et().date()); keys = [t["key"] for t in ED.THEMES]
    prod, raw, extra, xr, X = L2.collect2(False, today, tmp)
    ids = sorted({i for l in list(L2.MAP.values()) + list(LINES.values()) for i, _ in L2.parse(l) if i not in N})
    tick = sorted({t for k in keys for t in ED.TH[k]["etf"] + ED.TH[k]["stocks"]} | set(FUND.values()) | {"FSPHX", "XLV", "XBI", "IHI", "IHF", "PPH"} | set(L1.XPX.values()) | {"SPY", "^SP500TR"})
    C = ED.closes(OX.fetch_prices(tick, "2000-01-03")).loc[:asof]
    rw = dict(raw); Z0 = ED.build_indicators(rw, L1.REPO, tmp, today, dict(extra), False)[1]             # zset과 같은 호출 — 물가 반영 소매판매처럼 안에서 만들어지는 값을 rw에서 받는다
    HOW = {r["id"]: r.get("how", "mean") for r in L1.REG0}; raw = rw
    Z = {**Z0, **L1.xz(xr, C, today), **L2.z2(X)}
    miss = [i for i in ids if i not in Z]; log(f"기준일 {asof.date()} · 가격 {C.shape[1]}/{len(tick)} · 없는 지표 {miss}")
    if len(miss) > 5: sys.exit("지표가 6개 이상 빠졌다 — 계산하지 않고 멈춘다")
    tfs, T, MT, S, TF, bad = {r["id"]: r["tf"] for r in L1.XIND + L1.REG0}, {}, {}, {}, {}, []
    for i in ids:
        if i not in Z: continue
        s = X[i] if i in X else C[L1.XPX[i]].dropna() if i in L1.XPX else xr[i] if i in xr else raw.get(i)
        if s is None or not len(s.dropna()): log("  원래 값 없음:", i); continue
        TF[i] = L2.N2[i][2] if i in X else tfs[i]; MT[i] = L2.meta(i)
        T[i], q = change(s, TF[i], HOW.get(i, "mean")); S[i] = s; z = zz(T[i], q); j = pd.concat([z, Z[i]], axis=1).dropna()
        if len(j) and (j.iloc[:, 0] - j.iloc[:, 1]).abs().iloc[-120:].max() > .02: bad.append((i, rnd((j.iloc[:, 0] - j.iloc[:, 1]).abs().iloc[-120:].max(), 2)))
    log("운영 z와 다른 지표(0이어야 정상):", bad)
    ND, J = newdata(data)
    for i, s in ND.items():
        _, _, tf, lag, k, c = N[i]; T[i], q = change(s, tf); Z[i] = zz(T[i], q); MT[i] = (N[i][0], k, c, lag); S[i] = s; TF[i] = tf
    return asof, keys, C, T, Z, MT, S, TF, J


def tsic(x, f, n_boot=600):
    """시계열 순위 상관 + 6개월 덩어리 재추출 한쪽 p."""
    j = pd.concat([x, f], axis=1).dropna()
    if len(j) < 36: return {"n": len(j)}
    r = j.rank().values; c = float(np.corrcoef(r.T)[0, 1]); b = boot(lambda i: np.corrcoef(r[i].T)[0, 1], len(r), n_boot, 6)
    return {"n": len(j), "ic": rnd(c, 3), "p": rnd(float((1 + ((b - c) * np.sign(c) >= abs(c)).sum()) / (len(b) + 1)), 3)}


def fwd(s, b, ds, h):
    o = ED.fwd_excess({"x": s}, b, ds, h); return pd.Series({d: v["x"] for d, v in o.items() if "x" in v}, dtype=float)


def now(asof, keys, C, T, Z, MT, S, TF, J, Q):
    # ── 6. 지금 값
    d, D = asof, {}
    for i in sorted({i for l in list(L2.MAP.values()) + list(LINES.values()) for i, _ in L2.parse(l)}):
        if i not in Z: continue
        m, z = ED.avail(Z[i], MT[i][3], d); q = TF[i] in (Q4, D4) or i == "trial"; k = 4 if q else 12; t = T[i].loc[:m]; a = t.iloc[-5 * k:]; md = float(a.median()); sd = float((a - md).abs().median() * 1.4826)
        D[i] = {"n": MT[i][0], "k": MT[i][1], "o": f"{m:%Y-%m}", "v": rnd(float(t.iloc[-1]), 2), "z": rnd(z, 2), "med5": rnd(md, 2), "lo": rnd(md - .5 * sd, 2), "hi": rnd(md + .5 * sd, 2), "med10": rnd(float(t.iloc[-10 * k:].median()), 2) if len(t) >= 10 * k else None,
                "m1019": rnd(float(t.loc["2010":"2019"].median()), 2) if len(t.loc["2010":"2019"]) > 5 * k else None, "neg10": rnd(float((t.iloc[-10 * k:] < 0).mean() * 100), 0), "prev": rnd(float(t.iloc[-1 - (1 if q else 3)]), 2), "tf": TF[i], "new": int(i in N)}
    L1.dump("NOWI", D)
    v = avail([i for i in Z if i in MT], d, T, Z, MT); W = {k: {"B1": judge(l, v, MT), "B2": judge(l, v, MT, True)["st"]} for k, l in {**L2.MAP, **LINES}.items()}
    L1.dump("NOWT", {k: {"A": w["B1"]["A"], "B1": w["B1"]["st"], "B2": w["B2"], "net": rnd(w["B1"].get("net"), 2), "b": w["B1"].get("b")} for k, w in W.items()})
    AL = {**L2.MAP, **LINES}; ab = {"up": "U", "mid": "M", "slow": "S", "down": "D", "na": "-"}; me = [g.index[-1] for _, g in C["^SP500TR"].dropna().groupby(C["^SP500TR"].dropna().index.to_period("M"))][-61:]
    L1.dump("HIST", {"d": [f"{x:%Y-%m}" for x in me], **{k: "".join(ab[judge(l, avail([i for i, _ in L2.parse(l)], x, T, Z, MT), MT)["st"]] for x in me) for k, l in AL.items()}})
    y = {n: change(Q[c], Q4)[0].iloc[-9:].round(1).tolist() for n, c in (("의약품 매출", "385|101|0"), ("의약품 영업이익", "385|104|0"))}; log("의약품 제조업 전년 대비(최근 9분기):", y, "영업이익률", (Q["385|104|0"] / Q["385|101|0"] * 100).iloc[-9:].round(1).tolist())
    # 산업별 실제 매출(재무 조사 QFR · 서비스 조사 QSS) — 추정이 아니라 매출 통계 그 자체. 20분기와 5년 평소
    A = {}
    for k, y, e in [(k, Q[c + "|101|0"], Q.get(c + "|104|0")) for k, c in TRUTH.items()] + [("병원", ser(J("QSS")["s"]["622A|QREV|0"]), None)]:
        x = change(y, Q4)[0]; a = x.iloc[-20:]; md = float(a.median()); sd = float((a - md).abs().median() * 1.4826)
        A[k] = {"o": f"{x.index[-1]:%Y-%m}", "v": rnd(float(x.iloc[-1]), 2), "med5": rnd(md, 2), "lo": rnd(md - .5 * sd, 2), "hi": rnd(md + .5 * sd, 2), "med10": rnd(float(x.iloc[-40:].median()), 2), "h": a.round(1).tolist(), "op": change(e, Q4)[0].iloc[-1:].round(1).tolist() if e is not None else None}
    b = C["^SP500TR"].dropna(); r1 = lambda s: float((s.iloc[-1] / s.iloc[-251] - 1) * 100)
    A["fund"] = {k: [f, rnd(r1(C[f].dropna()), 1), rnd(r1(b), 1), f"{C[f].dropna().index[-1]:%Y-%m-%d}"] for k, f in {**FUND, "지금 헬스케어": "FSPHX"}.items()}
    L1.dump("ACT", A)
    extra(J)


def main(data, only_now=False, latest=False):
    asof, keys, C, T, Z, MT, S, TF, J = gather(data)
    if latest:                                                                                                                  # 화면용: 발표 지연을 넉넉히 잡지 않고 이미 나온 가장 새 값의 평소 범위(판정·검증에는 쓰지 않는다)
        D = {}
        for i in sorted({i for l in list(L2.MAP.values()) + list(LINES.values()) for i, _ in L2.parse(l)} & set(Z)):
            q = TF[i] in (Q4, D4) or i == "trial"; k = 4 if q else 12; m = Z[i].dropna().index[-1]; t = T[i].loc[:m]; x = t.iloc[-5 * k:]; md = float(x.median()); sd = float((x - md).abs().median() * 1.4826)
            D[i] = [f"{m:%Y-%m}", rnd(float(t.iloc[-1]), 2), rnd(float(Z[i].loc[m]), 2), rnd(md, 2), rnd(md - .5 * sd, 2), rnd(md + .5 * sd, 2), rnd(float(t.iloc[-10 * k:].median()), 2) if len(t) >= 10 * k else None]
        return L1.dump("LATEST", D)
    Q = {k: ser(v) for k, v in J("QFR")["s"].items() if k.endswith("|0")}
    now(asof, keys, C, T, Z, MT, S, TF, J, Q)
    if only_now: return
    # ── 1. 헬스케어 지표 하나씩: 무엇을 설명하나
    tru = {"의약품 제조업 매출": Q["385|101|0"], "의약품 제조업 영업이익률": (Q["385|104|0"] / Q["385|101|0"] * 100).dropna(), "병원 매출": ser(J("QSS")["s"]["622A|QREV|0"])}
    log("\n■ 1 지표별 설명력 — 같은 분기 실제 실적의 5년 z와 순위 상관 [앞 2004~2014, 뒤 2015~2026]")
    R1 = {}
    for i in [x for l in [L2.MAP["healthcare"]] + list(LINES.values()) for x, _ in L2.parse(l)]:
        if i in R1: continue
        R1[i] = {"nm": MT[i][0]}
        for tn, y in tru.items():
            t, _ = change(y, D4 if "률" in tn else Q4); yz = zz(t, True); o = []
            v = pd.Series({m: ED.avail(Z[i], MT[i][3], m + pd.offsets.MonthEnd(2))[1] for m in yz.index}, dtype=float)
            for a, b in (DEV, VAL):
                j = pd.concat([v, yz], axis=1).loc[a:b].dropna(); o.append([rnd(float(sst.spearmanr(j.iloc[:, 0], j.iloc[:, 1])[0]), 2) if len(j) >= 16 else None, len(j)])
            R1[i][tn] = o
        log(" ", i, R1[i])
    L1.dump("IND", R1)
    # ── 2. 판정 방식 비교 — 설명력
    log("\n■ 2 설명력 — 실제 매출(QFR)과 대조")
    P = {k: panel(L2.MAP[k], Q[c + "|101|0"], T, Z, MT) for k, c in TRUTH.items()}
    PH = panel(LINES["대형 제약"], Q["385|101|0"], T, Z, MT); out = {}
    ALL = pd.concat([d.assign(k=k) for k, d in P.items()])
    for nm, per in (("앞", DEV), ("뒤", VAL)):
        for col in ("A", "B1", "B2"):
            out[f"전체16테마|{nm}|{col}"] = fit(cut(ALL, per), col); out[f"헬스케어 지금 지표|{nm}|{col}"] = fit(cut(P["healthcare"], per), col); out[f"대형 제약 새 지표|{nm}|{col}"] = fit(cut(PH, per), col)
        a, b = cut(P["healthcare"], per).reset_index(drop=True), cut(PH, per).reset_index(drop=True)
        j = pd.DataFrame({"a": a.N1, "b": b.N1, "y": a.yz}).dropna(); rk = j.rank().values
        d = lambda i: np.corrcoef(rk[i, 1], rk[i, 2])[0, 1] - np.corrcoef(rk[i, 0], rk[i, 2])[0, 1]; full = np.arange(len(j)); bs = boot(d, len(j))
        out[f"상관 비교|{nm}"] = {"n": len(j), "지금 지표": rnd(np.corrcoef(rk[:, 0], rk[:, 2])[0, 1], 2), "새 지표": rnd(np.corrcoef(rk[:, 1], rk[:, 2])[0, 1], 2), "차이": rnd(d(full), 2), "p(차이≤0)": rnd(float((bs <= 0).mean()), 3)}
        out[f"수집률|{nm}"] = {"지금 지표": rnd((cut(P["healthcare"], per).A != "na").mean() * 100, 1), "새 지표": rnd((cut(PH, per).A != "na").mean() * 100, 1)}
        out[f"테마별 상관|{nm}"] = {k: rnd(rho(cut(d_, per)), 2) for k, d_ in P.items()}
    for k, v in out.items(): log(" ", k, v)
    L1.dump("FIT", out)
    dd = ALL[(ALL.A == "down")]; log("  악화 판정 사례(뒤 구간):", [(k, f"{q:%Y-%m}", rnd(y, 1), b1) for k, q, y, b1 in zip(dd.k, dd.q, dd.y, dd.B1) if q >= pd.Timestamp(VAL[0])][:70])
    # ── 3. 주가 — 설명력과 따로
    log("\n■ 3 주가 예측 — 판정값과 뒤 수익률(S&P500 대비) 시계열 순위 상관")
    tr = C["^SP500TR"].dropna(); me = [g.index[-1] for _, g in tr.groupby(tr.index.to_period("M"))]; me = [d for d in me if d >= pd.Timestamp(DEV[0])]
    LN = {"지금 헬스케어": (L2.MAP["healthcare"], "FSPHX"), **{k: (l, FUND[k]) for k, l in LINES.items()}}
    H, R3 = {}, {}
    for k, (l, f) in LN.items():
        ii = [i for i, _ in L2.parse(l)]; H[k] = {d: (judge(l, v, MT), judge(l, v, MT, True)) for d in me for v in [avail(ii, d, T, Z, MT)]}
        n1 = pd.Series({d: a.get("N1") for d, (a, _) in H[k].items()}, dtype=float); r = R3.setdefault(k, {"펀드": f})
        px = C[f].dropna()
        for h in (20, 60, 120):
            y = fwd(px, tr, me, h)
            for nm, per in (("앞", DEV), ("뒤", VAL)): r[f"{h}일 {nm}"] = tsic(n1.loc[per[0]:per[1]], y)
        y = fwd(px, tr, me, 60); r["상태별 뒤 60일"] = {s: [rnd(float(np.mean(x)), 1), len(x)] for s in ("up", "mid", "slow", "down") for x in [[y[d] for d, (a, _) in H[k].items() if a["st"] == s and d in y.index]] if x}
        lr = np.log(px / tr.reindex(px.index).ffill()); e = n1.dropna(); w = {}
        for nm, a, b in (("6~3개월 전", -126, -63), ("3~0개월 전", -63, 0), ("0~3개월 뒤", 0, 63), ("3~6개월 뒤", 63, 126)):
            v = {}
            for d in e.index:
                i = lr.index.searchsorted(d, side="right") - 1
                if i + a >= 0 and i + b < len(lr): v[d] = lr.iloc[i + b] - lr.iloc[i + a]
            w[nm] = tsic(e, pd.Series(v, dtype=float), 300)
        r["선행·후행"] = w; log(" ", k, r)
    L1.dump("PX", R3)
    # ── 4. 전체 테마: 나쁜 판정의 속내와 주가
    log("\n■ 4 전체 테마")
    SC = {d: {k: (judge(l, v, MT), judge(l, v, MT, True)) for k, l in L2.MAP.items()} for d in me for v in [avail(sorted({i for l in L2.MAP.values() for i, _ in L2.parse(l)}), d, T, Z, MT)]}
    er = sum(abs(L2.score(L2.MAP[k], {i: (0, z) for i, (_, z, _g) in avail([i for i, _ in L2.parse(L2.MAP[k])], me[-9], T, Z, MT).items()}).get("net", 0) - a.get("net", 0)) > 1e-9 for k, (a, _) in SC[me[-9]].items() if a["st"] != "na"); log("  지금 산식과 다른 테마(0이어야 정상):", er)
    cnt = {k: {n: {s: sum(SC[d][k][0]["st"] == s for d in me if per[0] <= str(d.date()) <= per[1]) for s in ("up", "mid", "slow", "down", "na")} for n, per in (("앞", DEV), ("뒤", VAL))} for k in L2.MAP}; L1.dump("CNT", cnt)
    spy = C["SPY"].dropna(); IXA = {k: C[min(c, key=lambda e: C[e].first_valid_index())].dropna() for k in keys for c in [[e for e in ED.TH[k]["etf"] if e in C]] if c}; IXB = {k: s.dropna() for k in keys for s in [ED.theme_index(C, k)[0]] if s is not None}
    R4 = {}
    for nm, IX, a, b in (("참고 A 2005~2016-05", IXA, "2005-01-01", "2016-05-31"), ("참고 B 2016-06~", IXB, "2016-06-01", "2026-11-30")):
        ds = [d for d in me if a <= str(d.date()) <= b]
        for h in (20, 60, 120):
            F = ED.fwd_excess(IX, spy, ds, h); g = {}
            for d, f in F.items():
                ks = [k for k in f if k in SC[d] and SC[d][k][0]["st"] != "na"]
                if len(ks) < 8: continue
                av = np.mean([f[k] for k in ks])
                for k in ks: g.setdefault(SC[d][k][0]["st"], {}).setdefault(d, []).append(f[k] - av)
            R4[f"{nm}|{h}일"] = {s: {"n": sum(map(len, x.values())), "달": len(x), "평균차": rnd(float(np.mean(sum(x.values(), []))), 2), "p": rnd(G.block_p([x.get(d, []) for d in F], 0), 3)} for s, x in g.items()}
            log(" ", nm, h, R4[f"{nm}|{h}일"])
    L1.dump("PXALL", R4)
    # ── 5. 미래 자료 시험: 그날까지의 자료만 남기고 다시 계산해도 같아야 한다
    d = me[-30]; bad = 0
    for i in T:
        t = T[i][[m + pd.offsets.MonthEnd(0) + pd.Timedelta(days=MT[i][3]) <= d for m in T[i].index]]
        if len(t) > 30 and i in N:
            z2 = zz(t, TF[i] in (Q4, D4) or i == "trial"); a, b = ED.avail(Z[i], MT[i][3], d), ED.avail(z2, MT[i][3], d); bad += a[0] != b[0] or abs(a[1] - b[1]) > 1e-9
    log("미래 자료 시험 어긋남:", bad)


def extra(J):
    """시계열이 짧아 시험할 수 없는 자료 — 지금 값만."""
    U = J("SDUD"); q = sorted({k for g in U.values() for k in g})[-14:]
    log("\n■ 6 비만치료제 — 메디케이드 처방 건수(천 건)·지출(백만달러)·건당 금액"); [log("  ", k, {g: [round(U[g][k][1] / 1e3, 1), round(U[g][k][2] / 1e6), round(U[g][k][2] / U[g][k][1]) if U[g][k][1] else None] for g in U if k in U[g]}) for k in q]
    for g, v in J("NADAC").items():
        for n, s in v.items():
            k = sorted(s); log("   약국 구입가", n[:44], [(k[0], s[k[0]]), (k[-1], s[k[-1]])])
    E = {k: ser(v) for k, v in J("EURO").items() if v}
    for k, s in E.items():
        if len(s) > 60:
            a = s.rolling(3).mean(); log("   유럽", k, f"{s.index[-1]:%Y-%m}", "전년 대비(3개월 평균)", ((a / a.shift(12) - 1) * 100).iloc[[-13, -7, -4, -1]].round(1).tolist())
    F, c = J("FDA"), J("CTG"); s = ser(F["nme"]).asfreq("MS").fillna(0).rolling(12).sum(); e = ser(F["eff"]).asfreq("MS").fillna(0).rolling(12).sum(); log("   신약 첫 승인 12개월 합", s.iloc[[-37, -25, -13, -2]].tolist(), "새 적응증", e.iloc[[-37, -25, -13, -2]].tolist(), "최근 승인", F["list"][-14:])
    p = ser(c["p23"]).rolling(4).sum(); log("   2·3상 새 등록 4분기 합", {f"{k:%Y-%m}": int(v) for k, v in p.iloc[[3, 15, 31, 47, 55, 63, 67, 71, 75]].items()}, "분기", ser(c["p23"]).iloc[-9:].astype(int).tolist())
    b = ser(J("BEDS")); a = b.rolling(4).mean(); log("   입원 병상 전년 대비", ((a / a.shift(52) - 1) * 100).iloc[[-53, -27, -1]].round(1).tolist())
    try:
        R = [x for x in J("ENR") if x.get("MONTH") == "Year" or re_num(x.get("MONTH"))]; k = lambda x: (x["YEAR"], x["MONTH"]); log("   메디케어 가입자", [(x["YEAR"], x["MONTH"], x["TOT_BENES"], x.get("MA_AND_OTH_BENES")) for x in R if x["MONTH"] in ("August", "Year")][-14:])
    except Exception as x: log("   가입자 자료 없음", str(x)[:80])
    try: log("   메디케어 파트D", [(x["Brnd_Name"], x["Year"], x["Tot_Clms"], x["Tot_Spndng"], x["Avg_Spnd_Per_Clm"]) for x in J("PARTD") if x.get("Mftr_Name") == "Overall"])
    except Exception as x: log("   파트D 자료 없음", str(x)[:80])


def re_num(m):
    return str(m) in "January February March April May June July August September October November December".split()


def selftest():
    r = np.random.default_rng(3); mt = {"a": ("매출", "S", "a", 40), "b": ("가격", "P", "b", 20), "c": ("고용", "H", "c", 10), "d": ("생산", "V", "d", 20)}; L = "a b c d"
    J_ = lambda z, g, p=False: judge(L, {k: (0, a, b) for k, a, b in zip("abcd", z, g)}, mt, p)
    assert J_([-1, -1, -1, -1], [2, 1, 1, 3])["st"] == "slow" and J_([-1, -1, -1, -1], [2, 1, 1, 3])["A"] == "down"          # 모두 늘지만 느려짐 → 둔화
    assert J_([-1, -1, -1, -1], [-2, -1, -1, -3])["st"] == "down" and J_([1, 1, 1, 1], [2, 2, 2, 2])["st"] == "up" and J_([0, 0, 0, 0], [1, 1, 1, 1])["st"] == "mid"
    assert J_([1, -2, 0, 0], [9, -3, 1, 1], True)["net"] > J_([1, -2, 0, 0], [9, -3, 1, 1])["net"]                              # 매출이 강하면 가격 약세를 빼고 본다
    assert judge("a b", {"a": (0, 1, 1), "b": (0, 1, 1)}, mt)["st"] == "na"
    ix = pd.date_range("1995-03-01", "2026-09-01", freq="QS-MAR"); g = pd.Series(r.normal(4, 6, len(ix)), index=ix); T, Z, M2 = {}, {}, {}
    for n, (sd, k) in {"a": (1, "S"), "b": (4, "P"), "c": (9, "V"), "x": (99, "S"), "y": (99, "P"), "w": (99, "V")}.items():
        T[n] = g + r.normal(0, sd, len(ix)); Z[n] = zz(T[n], True); M2[n] = (n, k, n, 20)
    y = pd.Series(100 * np.exp(np.cumsum(np.log1p(g.values / 100) / 4)), index=ix); lv = pd.Series(index=ix, dtype=float)
    for i in range(len(ix)): lv.iloc[i] = 100 if i < 4 else lv.iloc[i - 4] * (1 + g.iloc[i] / 100)
    good = panel("a b c", lv, T, Z, M2); a, b = rho(good), []
    for _ in range(12):                                                                                                         # 실제 매출과 무관한 지표 → 상관이 평균 0이어야 한다(미래 자료·정렬 실수 검사)
        for n in "xyw": T[n] = pd.Series(r.normal(4, 6, len(ix)), index=ix); Z[n] = zz(T[n], True)
        b.append(rho(panel("x y w", lv, T, Z, M2)))
    log("가짜 자료: 맞는 지표 상관", rnd(a, 2), "무관한 지표 12번 평균", rnd(float(np.mean(b)), 3), "범위", rnd(min(b), 2), rnd(max(b), 2)); assert a > .6 and abs(np.mean(b)) < .09
    f = fit(good, "B1"); assert f["악화"] and f["악화 중 실제 감소%"] > 60, f
    log("가짜 자료 시험 통과")


if __name__ == "__main__":
    a = argparse.ArgumentParser(); a.add_argument("--data", default="/tmp/lab-data"); a.add_argument("--selftest", action="store_true"); a.add_argument("--now", action="store_true"); a.add_argument("--latest", action="store_true"); a = a.parse_args()
    selftest() if a.selftest else main(a.data, a.now, a.latest)
