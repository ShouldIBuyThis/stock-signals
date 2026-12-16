#!/usr/bin/env python3
"""테마별 선행·후행 특성 · 경기민감 역방향 선행 · 악재 선반영 바닥 발굴 — 사전 등록 docs/2026-12-16-theme-leadlag.md

원장 아님 · 실물경제 강세 순위·evaluate·매수/매도·황금신호는 건드리지 않는다. 규칙은 결과를 본 뒤 바꾸지 않는다.
출력: backtest/theme-leadlag.json(화면 요약) · backtest/theme-leadlag-detail.json(팝업 상세, 지연 로딩).
"""
import argparse, importlib.util, json, math, os, sys, time, warnings
import numpy as np, pandas as pd

warnings.filterwarnings("ignore")
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
_s = importlib.util.spec_from_file_location("lead_research", os.path.join(HERE, "lead-research.py"))
LR = importlib.util.module_from_spec(_s)
_s.loader.exec_module(LR)
ED, OX, ES = LR.ED, LR.OX, LR.ES
log = ED.log

PREREG_VER = "2026-12-16 v1"
PREREG_DOC = "docs/2026-12-16-theme-leadlag.md"
START_PX, HOUSE_START = "2010-01-01", "2000-01-01"
DEV_END = pd.Timestamp("2019-12-31")
LAGS = [1, 2, 4, 12, 24, 50]                     # 주 = 5·10·20·60·120·250거래일
HZ = [20, 60, 120, 250]
CYCL = ["homebuilder", "ai_semi", "semi_equip", "hbm", "solar", "steel", "chem", "ship"]
EXTRA_GROUPS = {"steel": {"name": "철강(연구용)", "etf": ["SLX"], "stocks": ["NUE", "STLD", "CLF", "CMC", "RS"]},
                "chem": {"name": "화학(연구용)", "etf": [], "stocks": ["DOW", "LYB", "DD", "EMN", "CE", "OLN", "WLK", "HUN"]},
                "ship": {"name": "해운(연구용)", "etf": [], "stocks": ["MATX", "KEX", "DAC", "GSL", "SBLK", "GNK", "CMRE"]}}
EXTRA_REG = [("rs_ip_steel", "철강 생산(연구용, G.17)", "G3311A2", {"steel": 1}), ("rs_ip_metal", "1차 금속 생산(연구용, G.17)", "G331", {"steel": 0.5}),
             ("rs_ip_chem", "화학 생산(연구용, G.17)", "G325", {"chem": 1}), ("rs_ip_bchem", "기초화학 생산(연구용, G.17)", "G3251", {"chem": 0.7})]
HOUSE_PX = ["ITB", "XHB", "NAIL", "DHI", "LEN", "PHM", "NVR", "TOL", "KBH"]
HB_STOCKS = ["DHI", "LEN", "PHM", "NVR", "TOL", "KBH"]
HOUSE_ECON = [("us_starts", "주택 착공"), ("us_permits", "건축 허가"), ("us_newsales", "신규주택 판매"), ("us_c30_res", "주거용 건설지출")]
DRV = ["econ", "liq", "opt", "rate", "credit", "geo"]
DRV_KO = {"econ": "실물경제", "liq": "순유동성", "opt": "옵션(변동성 지수 대용)", "rate": "금리(10년물)", "credit": "신용(HYG/IEF 대용)", "geo": "지정학(GPR)"}
COMBOS = {"A": "A", "A_D": "A D", "A_E": "A E", "A_F": "A F", "A_E_F": "A E F", "A_D_F": "A D F", "A_D_E_F": "A D E F", "A_C_F": "A C F",
          "B_E_F": "B E F", "ALL6": "A B C D E F", "A_3of5": "A +3"}
COND_KO = {"A": "실물경제 하위권(테마 하위 30%)", "B": "업종 실물 지표 역사적 저점(자기 이력 하위 10%)", "C": "금리 고점권에서 꺾임",
           "D": "악화 속도 둔화", "E": "주가 저점 방어", "F": "기술적 반등 신호"}
# 일반 산업 특성(교과서적 경기 순환 설명 — 통계 검증 결과가 아니다)
GEN_CAT = {"early": "경기 초기 반등형 — 금리·재고 사이클에 민감해 경기 바닥 무렵 주가가 먼저 움직이는 경우가 많다고 알려져 있어요.",
           "late": "경기 후반·원자재형 — 수요·가격이 실제로 오른 뒤 따라가는 경우가 많다고 알려져 있어요.",
           "growth": "성장·기술형 — 경기보다 금리·투자 심리·기술 주기의 영향이 크다고 알려져 있어요.",
           "defensive": "방어형 — 경기가 나빠도 수요가 비교적 꾸준해 경기 지표와의 연결이 약하다고 알려져 있어요.",
           "rate": "금리 민감형 — 경기보다 금리 방향의 영향을 크게 받는다고 알려져 있어요.",
           "policy": "정책·수주형 — 정부 정책·수주 발표 같은 사건의 영향이 크다고 알려져 있어요.",
           "safe": "안전자산형 — 불안·실질금리·달러의 영향을 크게 받는다고 알려져 있어요.",
           "freight": "운임·물동량형 — 운임과 공급망 압력에 따라 크게 출렁인다고 알려져 있어요."}
GEN = {"homebuilder": ("early", "모기지 금리가 고점을 찍고 내려올 때 착공·판매보다 주가가 먼저 바닥을 잡는 경우가 많다고 알려져 있어요."),
       "ai_semi": ("early", "반도체는 재고 사이클 업종이라 실적·생산이 바닥일 때 주가가 먼저 오르는 일이 잦다고 알려져 있어요."),
       "semi_equip": ("early", "장비는 반도체 회사들의 설비투자 계획을 따라가며, 투자 재개 신호에 주가가 먼저 반응한다고 알려져 있어요."),
       "hbm": ("early", "메모리는 가격 사이클이 커서 업황 최악 무렵 주가가 바닥을 치는 일이 많다고 알려져 있어요."),
       "solar": ("rate", "태양광은 금리·보조금 정책에 민감하고 업황 회복보다 금리 하락에 먼저 반응한다고 알려져 있어요."),
       "steel": ("late", "철강은 건설·자동차 수요와 중국 공급에 좌우되며 가격이 오른 뒤 따라가는 경우가 많다고 알려져 있어요."),
       "chem": ("late", "화학은 원료(유가)와 경기 수요 사이 마진 업종이라 경기 회복이 확인된 뒤 움직인다고 알려져 있어요."),
       "ship": ("freight", "해운은 운임이 주가를 좌우하고, 공급망 압력이 커질 때 급등하는 경우가 많다고 알려져 있어요."),
       "oil": ("late", "석유·가스는 유가를 따라가며 경기 후반에 강한 경우가 많다고 알려져 있어요."),
       "copper": ("late", "구리는 '닥터 코퍼'라 불릴 만큼 경기 기대를 반영하지만 실제 수요 확인 뒤 오르는 경우도 많다고 알려져 있어요."),
       "critical_min": ("late", "리튬 등 핵심광물은 공급 과잉·부족 사이클이 커서 가격 바닥 확인이 중요하다고 알려져 있어요."),
       "industrials": ("late", "산업재는 설비투자·수주를 따라가 경기 중후반에 강하다고 알려져 있어요."),
       "financials": ("early", "은행·카드는 금리차와 대출 수요를 따라가며 경기 바닥 무렵 먼저 오르기도 한다고 알려져 있어요."),
       "discretionary": ("early", "경기 소비재는 소비 심리에 민감해 경기 회복 초입에 먼저 반응한다고 알려져 있어요."),
       "smallcap": ("early", "소형주는 금리와 경기 회복 기대에 민감해 바닥 무렵 크게 반등하는 경우가 많다고 알려져 있어요."),
       "reit": ("rate", "리츠는 금리가 내려갈 때 강해지는 금리 민감 업종이라고 알려져 있어요."),
       "utilities": ("defensive", "유틸리티는 방어주지만 최근에는 전력 수요(데이터센터) 기대도 반영된다고 알려져 있어요."),
       "staples": ("defensive", "필수소비재는 경기와 상관없이 수요가 꾸준한 방어 업종이라고 알려져 있어요."),
       "healthcare": ("defensive", "대형 헬스케어는 경기 영향이 작은 방어 업종이라고 알려져 있어요."),
       "gold": ("safe", "금광주는 금값을 따라가며 불안·실질금리 하락 때 강하다고 알려져 있어요."),
       "silver": ("safe", "은은 금처럼 움직이면서 산업 수요 영향도 받는다고 알려져 있어요.")}
for _k in ["ai_infra", "datacenter", "optical", "network", "bigtech", "software", "quantum", "robotics", "autonomous", "humanoid", "space",
           "drone", "cyber", "crypto", "stablecoin", "fintech", "biotech", "obesity"]:
    GEN.setdefault(_k, ("growth", None))
for _k in ["nuclear", "smr", "uranium", "grid", "ess", "defense", "rare_earth"]:
    GEN.setdefault(_k, ("policy", None))

def rnd(x, d=3):
    try:
        x = float(x)
        return round(x, d) if np.isfinite(x) else None
    except Exception:
        return None

# ───────────────────────────── 자료 ─────────────────────────────
def econ_inputs2(repo, tmp, today, synth):
    """lead-research econ_inputs와 같은 지연 규칙 + 연구 전용 지표(G.17 철강·화학, GSCPI) + 원자료 보존."""
    for iid, nm, code, th in EXTRA_REG:
        if iid not in ED.REGI:
            r = ED.I(iid, nm, "fed", "지수", "yoy3", "prod", iid, th, 20, sub="연구")
            ED.REG.append(r)
            ED.REGI[iid] = r
            ED.G17[iid] = code
    if "rs_gscpi" not in ED.REGI:
        r = ED.I("rs_gscpi", "글로벌 공급망 압력(GSCPI, 연구용)", "nyfed", "지수", "lvl", "demand", "rs_gscpi", {"ship": 1}, 10, sub="연구")
        ED.REG.append(r)
        ED.REGI["rs_gscpi"] = r
    raw, st, extra = ED.collect_econ(repo, tmp, today, synth)
    if not synth:
        try:
            raw["rs_gscpi"] = ES.nyfed_gscpi()
        except Exception as e:
            log("  GSCPI 실패:", e)
    else:
        raw["rs_gscpi"] = pd.Series(np.random.default_rng(5).normal(0, 1, 200), index=pd.date_range("2008-01-01", periods=200, freq="MS"))
    house_raw = {k: raw.get(k) for k, _ in HOUSE_ECON}
    IND, Z, _ = ED.build_indicators(raw, repo, tmp, today, extra, synth)
    tday = pd.Timestamp(today)
    lag_of, rows = {}, []
    for r in ED.REG:
        i = r["id"]
        if i not in Z or Z[i] is None or not len(Z[i].dropna()):
            continue
        last = Z[i].dropna().index[-1] + pd.offsets.MonthEnd(0)
        seen = int((tday - last).days)
        lag_of[i] = max(int(r["lag"]), min(seen, 120))
        rows.append({"id": i, "used": lag_of[i], "last_obs": str(Z[i].dropna().index[-1].date())[:7]})
    return Z, lag_of, rows, house_raw

def weekly_asof(s, sd, shift_days=0):
    """주간 표본일 기준 그때 알 수 있던 값(as-of). shift_days: 관측일 뒤 사용 가능일까지."""
    if s is None or not len(s.dropna()):
        return np.full(len(sd), np.nan)
    s = s.dropna().sort_index()
    s.index = s.index + pd.Timedelta(days=shift_days)
    return s.reindex(s.index.union(sd)).ffill().reindex(sd).values.astype(float)

# ───────────────────────────── 통계 ─────────────────────────────
def rank(a):
    out = np.full(len(a), np.nan)
    ok = np.isfinite(a)
    if ok.sum() > 1:
        out[ok] = pd.Series(a[ok]).rank().values
    return out

def ptest(x, y, L, dev):
    """순위 상관 + 뉴이-웨스트 t(시차 L주). 앞 반(2012~2019)·뒤 반(2020~) 상관도 함께."""
    ok = np.isfinite(x) & np.isfinite(y)
    n = int(ok.sum())
    if n < 52:
        return {"n": n}
    rx, ry = rank(np.where(ok, x, np.nan))[ok], rank(np.where(ok, y, np.nan))[ok]
    rho = float(np.corrcoef(rx, ry)[0, 1])
    b, t, p, _ = ED.ols_hac((ry - ry.mean()) / ry.std(), np.column_stack([np.ones(n), (rx - rx.mean()) / rx.std()]), lags=max(1, L))
    out = {"rho": rho, "t": float(t[1]), "p": float(p[1]), "n": n}
    for nm, m in (("dev", dev & ok), ("test", ~dev & ok)):
        if m.sum() >= 26:
            out["rho_" + nm] = float(np.corrcoef(pd.Series(x[m]).rank(), pd.Series(y[m]).rank())[0, 1])
            out["n_" + nm] = int(m.sum())
    return out

def bh_q(ps):
    ps = np.array([1.0 if (p is None or not np.isfinite(p)) else p for p in ps], float)
    n = len(ps)
    q = np.ones(n)
    if not n:
        return q
    o = np.argsort(ps)
    prev = 1.0
    for rk, i in reversed(list(enumerate(o, 1))):
        prev = min(prev, ps[i] * n / rk)
        q[i] = prev
    return q

def valid(r):
    return bool(r.get("q", 1) < 0.10 and r.get("n", 0) >= 52 and r.get("rho_dev") is not None and r.get("rho_test") is not None
                and np.sign(r["rho_dev"]) == np.sign(r["rho_test"]) != 0)

def hit_oos(x, y, L, dev):
    """앞 반 상관 부호로 방향을 정해 뒤 반의 겹치지 않는 표본(L주 간격)에서 방향 일치율 · 윌슨 95%."""
    ok = np.isfinite(x) & np.isfinite(y)
    dm = ok & dev
    if dm.sum() < 26:
        return None
    sgn = np.sign(np.corrcoef(pd.Series(x[dm]).rank(), pd.Series(y[dm]).rank())[0, 1])
    idx = np.where(ok & ~dev)[0]
    keep, last = [], -10 ** 9
    for i in idx:
        if i - last >= max(1, L):
            keep.append(i)
            last = i
    if len(keep) < 8:
        return {"n": len(keep)}
    xs, ys = x[keep] - np.nanmedian(x[dm]), y[keep]
    k = int(((np.sign(xs) * sgn) == np.sign(ys)).sum())
    lo, hi = LR.wilson(k, len(keep))
    return {"n": len(keep), "hit": rnd(k / len(keep) * 100, 1), "lo": rnd(lo * 100, 1), "hi": rnd(hi * 100, 1)}

def zigzag(a, th):
    idx = [i for i in range(len(a)) if np.isfinite(a[i])]
    if len(idx) < 10:
        return []
    pts, trend, hi, lo = [], 0, idx[0], idx[0]
    for i in idx[1:]:
        v = a[i]
        if trend == 0:
            hi = i if v > a[hi] else hi
            lo = i if v < a[lo] else lo
            if v <= a[hi] - th:
                pts.append((hi, "P")); trend, lo = -1, i
            elif v >= a[lo] + th:
                pts.append((lo, "T")); trend, hi = 1, i
        elif trend == 1:
            if v > a[hi]:
                hi = i
            elif v <= a[hi] - th:
                pts.append((hi, "P")); trend, lo = -1, i
        else:
            if v < a[lo]:
                lo = i
            elif v >= a[lo] + th:
                pts.append((lo, "T")); trend, hi = 1, i
    return pts

def tp_lags(pp, ep, win):
    """주가 전환점마다 ±win 안 가장 가까운 같은 종류 실물 전환점과의 시차(+ = 주가가 먼저)."""
    out = {"T": [], "P": []}
    for i, k in pp:
        cands = [j for j, kk in ep if kk == k and abs(j - i) <= win]
        if cands:
            j = min(cands, key=lambda j: abs(j - i))
            out[k].append(j - i)
    res = {}
    for k, v in out.items():
        res["trough" if k == "T" else "peak"] = ({"n": len(v), "mean": rnd(np.mean(v), 1), "med": rnd(np.median(v), 1),
                                                   "price_first": rnd(np.mean([x > 0 for x in v]) * 100, 0)} if v else {"n": 0})
    return res

def thin(mask_rows, step):
    keep, last = [], -10 ** 9
    for i in mask_rows:
        if i - last >= step:
            keep.append(i)
            last = i
    return keep

# ───────────────────────────── 시장별 분석 ─────────────────────────────
def drivers(mkt, M, C, nlw, gpr, mort):
    sd = pd.DatetimeIndex(M["dates"])
    shift = 1 if mkt == "kr" else 0     # 국장: 그 날짜보다 앞선 미국 값
    D = {}
    nl13 = None
    if nlw is not None:
        nl13 = (nlw / nlw.shift(13) - 1)
        D["liq_lvl"] = weekly_asof(np.log(nlw), sd, 2)
        D["liq_x"] = weekly_asof(nl13, sd, 2)
    else:
        D["liq_lvl"] = D["liq_x"] = np.full(len(sd), np.nan)
    tnx = C["^TNX"].dropna() if "^TNX" in C else None
    if tnx is not None and tnx.median() > 20:
        tnx = tnx / 10
    D["tnx"] = weekly_asof(tnx, sd, shift)
    D["tnx52"] = weekly_asof(tnx.rolling(252, min_periods=200).max() if tnx is not None else None, sd, shift)
    cr = np.log(C["HYG"] / C["IEF"]).dropna() if "HYG" in C and "IEF" in C else None
    D["cr"] = weekly_asof(cr, sd, shift)
    D["geo"] = weekly_asof(gpr.rolling(20, min_periods=10).mean() if gpr is not None else None, sd, shift)
    D["mort"] = weekly_asof(mort, sd, 1) if mort is not None else np.full(len(sd), np.nan)
    D["mort52"] = weekly_asof(mort.rolling(52, min_periods=40).max() if mort is not None else None, sd, 1) if mort is not None else np.full(len(sd), np.nan)
    ivs = {}
    for k in M["keys"]:
        iv = "^VIX" if mkt == "kr" else LR.iv_for(k)
        s = C[iv].dropna() if iv in C else None
        ivs[k] = (iv, weekly_asof(s, sd, shift))
    return D, ivs

def chg(a, k):
    out = np.full(len(a), np.nan)
    out[k:] = a[k:] - a[:-k]
    return out

def fwd(a, k):
    out = np.full(len(a), np.nan)
    out[:-k] = a[k:] - a[:-k]
    return out

def analyze_market(mkt, M, C, nlw, gpr, mort, names):
    sd = pd.DatetimeIndex(M["dates"])
    keys = M["keys"]
    cal = M["cal"]
    pos = cal.get_indexer(sd)
    B = pd.Series(C[M["bench"]]).reindex(cal).ffill(limit=3)
    lp, lb = np.log(M["P"].values[pos]), np.log(B.values[pos])
    dev = sd <= DEV_END
    D, ivs = drivers(mkt, M, C, nlw, gpr, mort)
    F = M["F"]
    ez = F.get("E_z") if mkt == "us" else None
    # SPY 국면(상승·하락·회복)
    ma = B.rolling(200, min_periods=200).mean()
    sl = ma - ma.shift(20)
    ph = np.where((B > ma) & (sl > 0), "up", np.where((B < ma) & (sl < 0), "down", np.where((B > ma) & (sl <= 0), "recovery", "other")))[pos]
    tests = []
    per = {}
    for j, k in enumerate(keys):
        xr = lp[:, j] - lb
        xp13 = chg(xr, 13)
        X = {"econ": (chg(ez[:, j], 13), ez[:, j]) if ez is not None else (None, None),
             "liq": (D["liq_x"], D["liq_lvl"]), "opt": (chg(ivs[k][1], 4), ivs[k][1]), "rate": (chg(D["tnx"], 4), D["tnx"]),
             "credit": (chg(D["cr"], 4), D["cr"]), "geo": (chg(D["geo"], 4), D["geo"])}
        per[k] = {"x": X, "xr": xr}
        for dname, (xchg, xlvl) in X.items():
            if xchg is None or np.isfinite(xchg).sum() < 52:
                continue
            for L in LAGS:
                tests.append((k, dname, "x2p", L, ptest(xchg, fwd(xr, L), L, dev)))
                tests.append((k, dname, "p2x", L, ptest(xp13, fwd(xlvl, L), L, dev)))
            for K in (4, 13):
                tests.append((k, dname, f"co{K}", K, ptest(chg(xr, K), chg(xlvl, K), K, dev)))
    # BH: (지표, 방향)별로 테마·시차 전체
    fam = {}
    for i, t in enumerate(tests):
        fam.setdefault((t[1], t[2] if not t[2].startswith("co") else "co"), []).append(i)
    for _, ii in fam.items():
        qs = bh_q([tests[i][4].get("p") for i in ii])
        for i, q in zip(ii, qs):
            tests[i][4]["q"] = float(q)
    out = {}
    for j, k in enumerate(keys):
        rows = [t for t in tests if t[0] == k]
        prof = {"name": names.get(k, k), "how": M["how"].get(k), "drivers": {}}
        best = None
        for dname in DRV:
            dr = [t for t in rows if t[1] == dname]
            if not dr:
                prof["drivers"][dname] = {"status": "자료 없음"}
                continue
            def pick(direc):
                cand = [t for t in dr if t[2] == direc and valid(t[4])]
                if not cand:
                    return None
                t = max(cand, key=lambda t: (t[3], abs(t[4].get("t", 0))))
                return t
            a, b_ = pick("x2p"), pick("p2x")
            co = [t for t in dr if t[2].startswith("co") and valid(t[4])]
            typ = ("양방향" if a and b_ else "지표 선행" if a else "주가 선행" if b_ else "동행" if co else "불명확")
            d = {"type": typ, "grid": {f"{t[2]}:{t[3]}": [rnd(t[4].get("rho"), 3), rnd(t[4].get("q"), 3), t[4].get("n"),
                                                          rnd(t[4].get("rho_dev"), 3), rnd(t[4].get("rho_test"), 3)] for t in dr}}
            xc, xl = per[k]["x"][dname]
            if a:
                d["x2p"] = {"lag_days": a[3] * 5, "rho": rnd(a[4]["rho"], 3), "q": rnd(a[4]["q"], 4), "n": a[4]["n"],
                            "hit": hit_oos(xc, fwd(per[k]["xr"], a[3]), a[3], dev)}
                if best is None or a[3] > best[1]:
                    best = (dname, a[3])
            if b_:
                d["p2x"] = {"lag_days": b_[3] * 5, "rho": rnd(b_[4]["rho"], 3), "q": rnd(b_[4]["q"], 4), "n": b_[4]["n"],
                            "hit": hit_oos(chg(per[k]["xr"], 13), fwd(xl, b_[3]), b_[3], dev)}
            prof["drivers"][dname] = d
        prof["first_mover"] = {"driver": best[0], "lag_days": best[1] * 5} if best else None
        # 실물 ↔ 주가 전환점 시차(주가 20% · 실물 z 0.75)
        if ez is not None and np.isfinite(ez[:, j]).sum() > 104:
            pp = zigzag(lp[:, j], math.log(1.2))
            ep = zigzag(ez[:, j], 0.75)
            tl = tp_lags(pp, ep, 52)
            for v in tl.values():
                for kk in ("mean", "med"):
                    if v.get(kk) is not None:
                        v[kk + "_days"] = rnd(v[kk] * 5, 0)
            prof["turning"] = tl
        # 국면별 12주 상관(실물·유동성)
        phs = {}
        for dname in ("econ", "liq"):
            xc, xl = per[k]["x"][dname]
            if xc is None:
                continue
            for p_ in ("up", "down", "recovery"):
                m = ph == p_
                r1 = ptest(np.where(m, xc, np.nan), np.where(m, fwd(per[k]["xr"], 12), np.nan), 12, dev)
                r2 = ptest(np.where(m, chg(per[k]["xr"], 13), np.nan), np.where(m, fwd(xl, 12), np.nan), 12, dev)
                phs[f"{dname}:{p_}"] = {"x2p": rnd(r1.get("rho"), 3), "p2x": rnd(r2.get("rho"), 3), "n": r1.get("n", 0)}
        prof["phases"] = phs
        out[k] = prof
    return out, ph, D, ivs, lp, lb, dev

def screen(M, C, D, ph, lp, lb, dev, prof):
    """악재 선반영·경기 바닥 발굴 조건 A~F와 조합(미장)."""
    sd = pd.DatetimeIndex(M["dates"])
    keys, cal = M["keys"], M["cal"]
    pos = cal.get_indexer(sd)
    W, J = len(sd), len(keys)
    F = M["F"]
    ez, eacc = F["E_z"], F["E_acc"]
    pr = LR.pct_rank_rows(ez)
    own = np.full((W, J), np.nan)
    for j in range(J):
        s = pd.Series(ez[:, j])
        own[:, j] = s.expanding(min_periods=104).apply(lambda a: (a[-1] >= a).mean() if np.isfinite(a[-1]) else np.nan, raw=True).values
    P = M["P"]
    Pv = P.values
    lo252 = P.rolling(252, min_periods=200).min().values
    lo_prev = P.shift(20).rolling(232, min_periods=180).min().values
    lo20 = P.rolling(20, min_periods=15).min().values
    ma50 = P.rolling(50, min_periods=50).mean().values
    r20 = (P / P.shift(20) - 1).values
    fin = np.isfinite
    A = fin(pr) & (np.nan_to_num(pr, nan=9) <= -0.2)
    Bc = fin(own) & (np.nan_to_num(own, nan=9) <= 0.10)
    rateC = fin(D["tnx"]) & fin(D["tnx52"]) & ((D["tnx52"] - D["tnx"]) <= 0.30) & (np.nan_to_num(chg(D["tnx"], 4), nan=9) <= 0)
    mortC = fin(D["mort"]) & fin(D["mort52"]) & ((D["mort52"] - D["mort"]) <= 0.30) & (np.nan_to_num(chg(D["mort"], 4), nan=9) <= 0)
    Cc = np.repeat(rateC[:, None], J, axis=1)
    if "homebuilder" in keys:
        Cc[:, keys.index("homebuilder")] = mortC
    eacc13 = np.vstack([np.full((13, J), np.nan), eacc[:-13]])
    Dc = fin(ez) & (np.nan_to_num(ez, nan=9) < 0) & fin(eacc) & fin(eacc13) & (np.nan_to_num(eacc, nan=-9) > np.nan_to_num(eacc13, nan=9))
    Ec = fin(lo20[pos]) & fin(lo_prev[pos]) & (lo20[pos] > lo_prev[pos]) & (Pv[pos] >= 1.05 * lo252[pos])
    Fc = fin(ma50[pos]) & (Pv[pos] > ma50[pos]) & (np.nan_to_num(r20[pos], nan=-1) > 0)
    cond = {"A": A, "B": Bc, "C": Cc, "D": Dc, "E": Ec, "F": Fc}
    nBF = Bc.astype(int) + Cc.astype(int) + Dc.astype(int) + Ec.astype(int) + Fc.astype(int)
    combos = {}
    for nm, spec_ in COMBOS.items():
        if spec_ == "A +3":
            combos[nm] = A & (nBF >= 3)
        else:
            m = np.ones((W, J), bool)
            for c in spec_.split():
                m &= cond[c]
            combos[nm] = m
    # 60거래일 최대낙폭(다음 날 종가 진입)
    n = len(cal)
    mdd = np.full((W, J), np.nan)
    for wi, p0 in enumerate(pos):
        e0, e1 = p0 + 1, p0 + 61
        if e1 < n:
            seg = Pv[e0 + 1:e1 + 1]
            mdd[wi] = np.nanmin(seg, axis=0) / Pv[e0] - 1
    hasE = fin(ez)
    res = {"cond_ko": COND_KO, "combos": {}, "baseline": {}}
    for h in HZ:
        exc = M["L"][h]["exc"]
        step = max(1, math.ceil(h / 5))
        for nm, m in list(combos.items()) + [("_base", hasE)]:
            wk = np.array([np.nanmean(np.where(m[w] & fin(exc[w]), exc[w], np.nan)) if (m[w] & fin(exc[w])).any() else np.nan for w in range(W)])
            idx = thin(np.where(fin(wk))[0], step)
            if len(idx) < 5:
                r = {"n_weeks": len(idx)}
            else:
                v = wk[idx]
                mem = np.concatenate([exc[w][m[w] & fin(exc[w])] for w in idx])
                dd = np.concatenate([mdd[w][m[w] & fin(mdd[w])] for w in idx]) if h == 60 else np.array([])
                t, p1 = LR.hac_t(v, 0)
                dv, ts = [i for i in idx if dev[i]], [i for i in idx if not dev[i]]
                lo, hi = LR.wilson(int((mem > 0).sum()), len(mem))
                r = {"n_weeks": len(idx), "n_obs": int(len(mem)), "mean": rnd(v.mean() * 100, 2), "win": rnd((mem > 0).mean() * 100, 1),
                     "win_lo": rnd(lo * 100, 1), "win_hi": rnd(hi * 100, 1), "t": rnd(t, 2), "p": rnd(p1, 4),
                     "dev_mean": rnd(np.nanmean(wk[dv]) * 100, 2) if dv else None, "test_mean": rnd(np.nanmean(wk[ts]) * 100, 2) if ts else None,
                     "n_dev": len(dv), "n_test": len(ts)}
                if h == 60 and len(dd):
                    r["mdd60"] = rnd(dd.mean() * 100, 2)
                    r["p_dd10"] = rnd((dd <= -0.10).mean() * 100, 1)
            if nm == "_base":
                res["baseline"][h] = r
            else:
                res["combos"].setdefault(nm, {"conds": COMBOS[nm]})[h] = r
    qs = bh_q([res["combos"][nm].get(60, {}).get("p") for nm in COMBOS])
    base_dd = res["baseline"].get(60, {}).get("p_dd10")
    for nm, q in zip(COMBOS, qs):
        r = res["combos"][nm].get(60, {})
        r["q"] = rnd(q, 4)
        r["pass"] = bool(q < 0.10 and (r.get("dev_mean") or -1) > 0 and (r.get("test_mean") or -1) > 0 and (r.get("win") or 0) >= 55
                         and r.get("n_weeks", 0) >= 30 and (base_dd is None or (r.get("p_dd10") is not None and r["p_dd10"] <= base_dd)))
    passed = [nm for nm in COMBOS if res["combos"][nm].get(60, {}).get("pass")]
    res["passed"] = passed
    # 경기민감 풀링: 실물 하위권(A)에서 경기민감 vs 그 외
    cy = np.array([k in CYCL for k in keys])
    pool = {}
    for grp, gm in (("cyclical", cy), ("other", ~cy)):
        for h in HZ:
            exc = M["L"][h]["exc"]
            step = max(1, math.ceil(h / 5))
            mm = A & gm[None, :]
            wk = np.array([np.nanmean(np.where(mm[w] & fin(exc[w]), exc[w], np.nan)) if (mm[w] & fin(exc[w])).any() else np.nan for w in range(W)])
            idx = thin(np.where(fin(wk))[0], step)
            if len(idx) >= 5:
                v = wk[idx]
                mem = np.concatenate([exc[w][mm[w] & fin(exc[w])] for w in idx])
                t, p1 = LR.hac_t(v, 0)
                pool[f"{grp}:{h}"] = {"n_weeks": len(idx), "mean": rnd(v.mean() * 100, 2), "win": rnd((mem > 0).mean() * 100, 1), "t": rnd(t, 2), "p": rnd(p1, 4)}
    res["cyclical_pool"] = pool
    # 지금(마지막 주) TOP10 — 기존 실물경제 순위는 그대로 두고 따로
    w = W - 1
    rows = []
    for j, k in enumerate(keys):
        if not A[w, j]:
            continue
        rows.append({"key": k, "name": prof.get(k, {}).get("name", k), "n_bf": int(nBF[w, j]),
                     "flags": {c: bool(cond[c][w, j]) for c in "ABCDEF"}, "ez": rnd(ez[w, j], 2), "eacc": rnd(eacc[w, j], 2),
                     "rank_pct": rnd((pr[w, j] + 0.5) * 100, 0), "own_pct": rnd(own[w, j] * 100, 0) if fin(own[w, j]) else None,
                     "r20": rnd(r20[pos[w], j] * 100, 1), "lead": (prof.get(k, {}).get("drivers", {}).get("econ") or {}).get("type")})
    rows.sort(key=lambda r: (-r["n_bf"], -(r["eacc"] if r["eacc"] is not None else -9)))
    res["top10"] = rows[:10]
    res["top10_status"] = "검증 통과 조합 있음" if passed else "연구 후보(검증 미통과·참고용)"
    res["asof"] = str(sd[w].date())
    return res, cond

# ───────────────────────────── 주택 심층(월간) ─────────────────────────────
def housing(hpx, mort, house_raw, synth):
    out = {"note": "지그재그 전환점(가격 25%·금리 0.75%p·실물 15%) 사례 — 사이클 수가 적어 '참고' 등급(통계적 유의성 판단 불가)."}
    mc = {}
    for t in HOUSE_PX:
        if t in hpx:
            mc[t] = hpx[t].resample("ME").last()
    R = pd.concat({t: mc[t].pct_change() for t in HB_STOCKS if t in mc}, axis=1)
    if R.shape[1] >= 2:
        hb = (1 + R.mean(axis=1, skipna=True).fillna(0)).cumprod()
        hb = hb[R.notna().sum(axis=1) >= 2]
        mc["주택주6"] = hb
    mm = mort.resample("ME").mean() if mort is not None and len(mort) else None
    econ = {}
    for k, nm in HOUSE_ECON:
        s = house_raw.get(k)
        if s is None or not len(s.dropna()):
            continue
        s = s.dropna()
        s.index = pd.DatetimeIndex(s.index) + pd.offsets.MonthEnd(0)
        econ[nm] = s.resample("ME").mean().rolling(3, min_periods=3).mean()
    idx = pd.date_range(HOUSE_START, pd.Timestamp.today(), freq="ME")
    def zz(s, th, logv=True):
        a = s.reindex(idx).values.astype(float)
        a = np.log(a) if logv else a
        return [(idx[i], k) for i, k in zigzag(a, th)]
    m_pts = zz(mm, 0.75, False) if mm is not None else []
    p_pts = {t: zz(s, math.log(1.25)) for t, s in mc.items()}
    e_pts = {nm: zz(s, math.log(1.15)) for nm, s in econ.items()}
    months = lambda a, b: (b.year - a.year) * 12 + (b.month - a.month)
    cases = []
    for d, k in m_pts:
        if k != "P":
            continue
        row = {"mort_peak": str(d.date())[:7], "mort": rnd(mm.get(d), 2)}
        for t, pts in p_pts.items():
            tr = [x for x, kk in pts if kk == "T" and -12 <= months(d, x) <= 24]
            if tr:
                row[t] = months(d, min(tr, key=lambda x: abs(months(d, x))))
        cases.append(row)
    lag_pe = {}
    ref = "주택주6" if "주택주6" in p_pts else ("ITB" if "ITB" in p_pts else None)
    if ref:
        for d, k in p_pts[ref]:
            if k != "T":
                continue
            for nm, pts in e_pts.items():
                tr = [x for x, kk in pts if kk == "T" and -12 <= months(d, x) <= 36]
                if tr:
                    lag_pe.setdefault(nm, []).append({"price_trough": str(d.date())[:7], "lag_m": months(d, min(tr, key=lambda x: abs(months(d, x))))})
    summ = {}
    for t in list(p_pts):
        v = [c[t] for c in cases if t in c]
        if v:
            summ[f"금리 고점→{t} 저점"] = {"n": len(v), "mean_m": rnd(np.mean(v), 1), "med_m": rnd(np.median(v), 1)}
    for nm, v in lag_pe.items():
        x = [r["lag_m"] for r in v]
        summ[f"{ref} 저점→{nm} 저점"] = {"n": len(x), "mean_m": rnd(np.mean(x), 1), "med_m": rnd(np.median(x), 1)}
    # 월간 시차 상관: 모기지 3개월 변화 → 주택주 L개월 수익 · 주택주 6개월 수익 → 착공 L개월 변화
    cc = {}
    if ref and mm is not None:
        p = np.log(mc[ref].reindex(idx))
        mr = mm.reindex(idx)
        dev = idx <= pd.Timestamp("2012-12-31")
        for L in (1, 3, 6, 12):
            cc[f"금리→주가:{L}"] = {k: rnd(v, 3) for k, v in ptest(chg(mr.values, 3), fwd(p.values, L), L, dev).items() if k in ("rho", "q", "p", "n", "rho_dev", "rho_test")}
            if "주택 착공" in econ:
                st_ = np.log(econ["주택 착공"].reindex(idx)).values
                cc[f"주가→착공:{L}"] = {k: rnd(v, 3) for k, v in ptest(chg(p.values, 6), fwd(st_, L), L, dev).items() if k in ("rho", "q", "p", "n", "rho_dev", "rho_test")}
    out.update({"mort_peaks": cases, "price_to_econ": lag_pe, "summary": summ, "monthly_corr": cc,
                "series_used": {"price": list(p_pts), "econ": list(e_pts), "mortgage": mm is not None}})
    return out

# ───────────────────────────── 화면용 해석 ─────────────────────────────
def now_text(k, prof, snap, top_status, mkt="us"):
    d = prof.get("drivers", {})
    e = (d.get("econ") or {}).get("type") or ("자료 없음" if mkt == "kr" else None)   # 화면 econ_type과 같은 규칙
    fm = prof.get("first_mover")
    rk, eacc, r20 = snap.get("rank_pct"), snap.get("eacc"), snap.get("r20")
    low = rk is not None and rk <= 30
    s = []
    if e == "주가 선행":
        s.append("이 테마는 과거에 주가가 실물경제보다 먼저 움직였어요(검증)." + (" 실물경제가 하위권이어도 그것만으로 나쁘게 볼 필요는 없어요." if low else ""))
    elif e == "지표 선행":
        s.append("이 테마는 과거에 실물경제가 주가보다 먼저 움직였어요(검증)." + (" 지금 실물경제가 개선 중이라 주가가 따라올 수 있어요(참고)." if (eacc or 0) > 0 else " 지금 실물경제가 약해지는 중이라 주의가 필요해요." if (eacc or 0) < 0 else ""))
    elif e == "양방향":
        s.append("주가와 실물경제가 서로 앞서거니 뒤서거니 해요(양방향).")
    elif e == "동행":
        s.append("주가와 실물경제가 같이 움직이는 편이라 실물경제만으로 미리 알기 어려워요(동행).")
    elif e == "자료 없음":     # 국장 업종 — 업종별 실물경제 지표가 없다(불명확과 구분)
        s.append("국장 업종은 업종별 실물경제 지표가 없어 실물경제와의 선후 관계는 잴 수 없었어요.")
    else:
        s.append("실물경제와 주가 사이의 선행 관계가 통계로 확인되지 않았어요(불명확) — 실물경제 순위만으로 판단하지 마세요.")
    if fm and fm["driver"] != "econ":   # 조사(이었/였)를 이름 끝 글자에 맞추지 않아도 되게 '이름: …' 꼴로 쓴다
        s.append(f"과거 검증에서 주가보다 가장 먼저 움직인 지표: {DRV_KO[fm['driver']]}(약 {fm['lag_days']}거래일 앞).")
    if low and r20 is not None:
        s.append("지금 실물경제는 하위권인데 주가는 최근 20일 " + ("오르는 중이에요 — 악재가 먼저 반영됐을 수 있어요(참고)." if r20 > 0 else "내리는 중이에요 — 아직 바닥 확인 전이에요."))
    return " ".join(s[:3])

def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--repo", default=".")
    ap.add_argument("--out", default=None)
    ap.add_argument("--detail-out", default=None)
    ap.add_argument("--synthetic", action="store_true")
    ap.add_argument("--markets", default="us,kr")
    a = ap.parse_args()
    repo = os.path.abspath(a.repo)
    out_path = a.out or os.path.join(repo, "backtest", "theme-leadlag.json")
    det_path = a.detail_out or os.path.join(repo, "backtest", "theme-leadlag-detail.json")
    synth = a.synthetic
    t0 = time.time()
    today = str(ED.now_et().date())
    tmp = os.path.join(os.environ.get("RUNNER_TEMP", "/tmp"), "theme-leadlag")
    os.makedirs(tmp, exist_ok=True)
    LR.HORIZONS = HZ                     # build_market 라벨 기간(20·60·120·250거래일)
    us_groups = {t["key"]: {"name": t["name"], "etf": t["etf"], "stocks": t["stocks"]} for t in ED.THEMES}
    us_groups.update(EXTRA_GROUPS)
    kr_g = ED.kr_universe(repo)
    kr_use = {f"kr:{c}": {"name": c, "etf": [], "stocks": v} for c, v in kr_g.items() if len(v) >= 2}
    names = {k: g["name"] for k, g in {**us_groups, **kr_use}.items()}
    mk = [m.strip() for m in a.markets.split(",") if m.strip()]
    us_t = sorted({x for g in us_groups.values() for x in g["etf"] + g["stocks"]} | set(LR.VOLIDX) | {"SPY", "QQQ", "HYG", "IEF", "^TNX"})
    kr_t = sorted({x for g in kr_use.values() for x in g["stocks"]} | {"069500.KS"})
    sess = pd.bdate_range(START_PX, today)
    log(f"가격: 미장 {len(us_t)} · 국장 {len(kr_t)}")
    px_us = OX.fetch_prices(us_t, START_PX, synthetic=synth, sess=sess)
    Cus, Vus = LR.frames_to(px_us, "Close"), LR.frames_to(px_us, "Volume")
    hpx_raw = OX.fetch_prices(HOUSE_PX, HOUSE_START, synthetic=synth, sess=pd.bdate_range(HOUSE_START, today))
    hpx = {t: f["Close"].dropna() for t, f in hpx_raw.items()}
    if not synth:
        Cus = LR.drop_partial(Cus, "XNYS", "America/New_York")
        Vus = Vus.reindex(Cus.index)
    Ckr = Vkr = None
    if "kr" in mk:
        px_kr = OX.fetch_prices(kr_t, START_PX, synthetic=synth, sess=sess)
        Ckr, Vkr = LR.frames_to(px_kr, "Close"), LR.frames_to(px_kr, "Volume")
        if not synth:
            Ckr = LR.drop_partial(Ckr, "XKRX", "Asia/Seoul")
            Vkr = Vkr.reindex(Ckr.index)
    gpr = None
    try:
        gpr = ES.gpr_daily().get("GPRD") if not synth else pd.Series(np.random.default_rng(2).gamma(2, 50, len(sess)), index=sess)
    except Exception as e:
        log("  GPR 실패:", e)
    mort = None
    try:
        mort = ES.freddie_pmms() if not synth else pd.Series(4 + np.cumsum(np.random.default_rng(3).normal(0, .05, 1400)), index=pd.date_range(HOUSE_START, periods=1400, freq="W-THU"))
    except Exception as e:
        log("  모기지 금리 실패:", e)
    nlw = None
    try:
        Lq = json.load(open(os.path.join(repo, "backtest", "liquidity.json"), encoding="utf-8"))
        w = Lq.get("weekly") or {}
        nlw = pd.Series(pd.to_numeric(w.get("nl"), errors="coerce"), index=pd.to_datetime(w.get("d"))).dropna().sort_index()
    except Exception as e:
        log("  순유동성 실패:", e)
    Z, lag_of, lag_rows, house_raw = econ_inputs2(repo, tmp, today, synth)
    pit = LR.EconPIT(Z, lag_of)
    ivs = {n: Cus[n].dropna() for n in LR.VOLIDX if n in Cus and Cus[n].notna().sum() > 300}
    res = {"meta": {"generated_et": ED.now_et().strftime("%Y-%m-%d %H:%M ET"), "prereg_version": PREREG_VER, "prereg_doc": PREREG_DOC,
                    "synthetic": synth, "lags_days": [L * 5 for L in LAGS], "horizons": HZ, "dev": ["2012", "2019"], "test_start": "2020",
                    "note": "연구 자료(원장 아님) · 현재 구성 종목 소급(생존 편향) · 옵션은 변동성 지수 대용 · 일반 산업 특성은 검증 결과가 아님"},
           "drivers_ko": DRV_KO, "gen_cat": GEN_CAT, "themes": {}, "econ_lags": lag_rows[:80]}
    detail = {"meta": res["meta"], "themes": {}}
    for m in mk:
        try:
            if m == "us":
                Mx = LR.build_market("us", Cus, Vus, us_groups, ivs, gpr, pit, Cus["SPY"].dropna().index[-1])
                C = Cus
            else:
                if Ckr is None or "069500.KS" not in Ckr:
                    continue
                gk = gpr.copy() if gpr is not None else None
                Mx = LR.build_market("kr", Ckr, Vkr, kr_use, {}, gk, None, Ckr["069500.KS"].dropna().index[-1])
                C = {**{c: Ckr[c] for c in Ckr.columns}, **{c: Cus[c] for c in ("^TNX", "HYG", "IEF", "^VIX") if c in Cus}}   # 미국 지표는 자기 날짜 그대로(하루 뒤 사용)
            prof, ph, D, ivd, lp, lb, dev = analyze_market(m, Mx, C, nlw, gpr, mort if m == "us" else None, names)
            if m == "us":
                scr, cond = screen(Mx, C, D, ph, lp, lb, dev, prof)
                res["screen"] = scr
            sd = pd.DatetimeIndex(Mx["dates"])
            Fx = Mx["F"]
            ez = Fx.get("E_z") if m == "us" else None
            prk = LR.pct_rank_rows(ez) if ez is not None else None
            for j, k in enumerate(Mx["keys"]):
                w = len(sd) - 1
                snap = {"asof": str(sd[w].date()), "r20": rnd(Fx["T_rs20"][w, j] * 100, 1) if "T_rs20" in Fx else None,
                        "dd": rnd(Fx["T_dd"][w, j] * 100, 1) if "T_dd" in Fx else None,
                        "ez": rnd(ez[w, j], 2) if (m == "us" and ez is not None) else None,
                        "eacc": rnd(Fx["E_acc"][w, j], 2) if (m == "us" and "E_acc" in Fx) else None,
                        "rank_pct": rnd((prk[w, j] + 0.5) * 100, 0) if (prk is not None and np.isfinite(prk[w, j])) else None,
                        "liq13": rnd(D["liq_x"][w] * 100, 2), "iv": ivd[k][0], "iv_lvl": rnd(ivd[k][1][w], 1),
                        "iv_pct": rnd((pd.Series(ivd[k][1]).rank(pct=True).values[w]) * 100, 0) if np.isfinite(ivd[k][1][w]) else None}
                cat, gtxt = GEN.get(k, ("growth" if m == "us" else None, None))
                if m == "kr":
                    cat, gtxt = None, None
                p = prof[k]
                ec = (p["drivers"].get("econ") or {})
                res["themes"][k] = {"name": p["name"], "mkt": m, "cat": cat, "gen": gtxt, "econ_type": ec.get("type") or ("자료 없음" if m == "kr" else "불명확"),
                                    "types": {dn: (p["drivers"].get(dn) or {}).get("type") or (p["drivers"].get(dn) or {}).get("status") for dn in DRV},
                                    "first": p.get("first_mover"), "verified": any((p["drivers"].get(dn) or {}).get("type") in ("지표 선행", "주가 선행", "양방향") for dn in DRV),
                                    "snap": snap, "text": now_text(k, p, snap, None, m)}
                # 상세: 비교 그래프용 2주 간격 3년 정규화 시계열
                tail = slice(max(0, len(sd) - 156), len(sd), 2)
                def ser(a):
                    v = np.asarray(a, float)[tail]
                    if not np.isfinite(v).any():
                        return None
                    mu, sdv = np.nanmean(v), np.nanstd(v)
                    return [rnd((x - mu) / sdv, 2) if (np.isfinite(x) and sdv > 0) else None for x in v]
                gr = {"d": [str(x.date()) for x in sd[tail]], "price": ser(lp[:, j] - lb),
                      "econ": ser(ez[:, j]) if (m == "us" and ez is not None) else None, "liq": ser(D["liq_lvl"]), "opt": ser(ivd[k][1])}
                detail["themes"][k] = {**p, "graph": gr}
            log(f"[{m}] 완료 · 테마 {len(Mx['keys'])} · {time.time() - t0:.0f}s")
        except Exception as e:
            import traceback
            traceback.print_exc()
            res.setdefault("errors", {})[m] = str(e)[:300]
    try:
        res["housing"] = housing(hpx, mort, house_raw, synth)
    except Exception as e:
        import traceback
        traceback.print_exc()
        res["housing"] = {"status": f"실패: {str(e)[:200]}"}
    ED.jsave(out_path, ED.clean(res))
    ED.jsave(det_path, ED.clean(detail))
    log(f"저장 {out_path} {os.path.getsize(out_path) / 1024:.0f}KB · {det_path} {os.path.getsize(det_path) / 1024:.0f}KB · {time.time() - t0:.0f}s")

if __name__ == "__main__":
    main()
