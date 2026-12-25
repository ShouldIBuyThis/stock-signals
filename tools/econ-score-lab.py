#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""테마별 실물경제 점수 타당성 재검토(읽기 전용 실험) — 사전 등록: docs/2026-12-25-econ-score-prereg.md

  · 운영 산식(tools/econ-daily.py)을 고치지 않고 불러서 쓴다. 후보는 지표 → 테마 연결표만 갈아 끼우고 같은 함수로 점수를 낸다.
  · 저장소에는 아무것도 쓰지 않는다. 결과는 stdout 요약 + 'B64 <키> <번호> <자료>' 줄뿐이다.

  python tools/econ-score-lab.py              # CI
  python tools/econ-score-lab.py --synthetic  # 합성 자료로 배관 점검(결과 의미 없음)
"""
import argparse, base64, csv, importlib.util, io, json, math, os, sys, tempfile, zlib
import numpy as np
import pandas as pd

HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.dirname(HERE)


def load(name, fn):
    spec = importlib.util.spec_from_file_location(name, os.path.join(HERE, fn))
    m = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(m)
    return m


sys.path.insert(0, HERE)
ED = load("econ_daily", "econ-daily.py")
LQ = load("liquidity", "liquidity.py")
OX, ES, sst, rnd = ED.OX, ED.ES, ED.sst, ED.rnd
REG0 = list(ED.REG)
HS = [1, 3, 5, 10, 20, 60]
MAIN0, HID0, HID1, LAST = pd.Timestamp("2016-06-01"), pd.Timestamp("2011-01-01"), pd.Timestamp("2016-05-31"), pd.Timestamp("2026-11-30")


def log(*a):
    print(*a, flush=True)


def dump(key, obj):
    raw = base64.b64encode(zlib.compress(json.dumps(obj, ensure_ascii=False, default=str).encode("utf-8"), 9)).decode()
    for i in range(0, len(raw), 6000):
        print(f"B64 {key} {i // 6000} {raw[i:i + 6000]}", flush=True)
    print(f"B64END {key} {math.ceil(len(raw) / 6000)}", flush=True)


# ───────────────────────── 새 자료(공식) ─────────────────────────
DDPS = {"H8": "a01d1f4a5a65d77bcc3a3a97b8fbc03a", "H15": "bf17364827e38702b42a58cf8eaa3f78", "G19": "696245eb361e0a8bc89b8e5b01cc971b"}
XSRC = {"x_loans": ("H8", "B1020NCBAM"), "x_ci": ("H8", "B1023NCBAM"), "x_cre": ("H8", "B3219NCBAM"), "x_cards": ("H8", "B1247NCBAM"),
        "x_autoloan": ("H8", "B1243NCBAM"), "x_revolving": ("G19", "DTCTLR.M"),
        "_y3m": ("H15", "RIFLGFCM03_N.B"), "_y2": ("H15", "RIFLGFCY02_N.B"), "_y10": ("H15", "RIFLGFCY10_N.B")}
XG17 = {"x_ip_comm": "G3342", "x_ip_mach": "G333", "x_ip_aero": "G3364T9", "x_ip_food": "G311A2", "x_ip_drill": "N213111", "x_ip_itequip": "B52120"}
XPX = {"x_px_gold": "GC=F", "x_px_silver": "SI=F", "x_px_copper": "HG=F"}
XBLS = {"x_emp_health": "CES6562000101"}

# 자료 종류별 고정 가중치(테마마다 정하지 않는다)
TW = {"S": 1.0, "P": 1.0, "V": 0.7, "I": 0.5, "R": 0.5, "H": 0.3}
TNAME = {"S": "매출·수요", "P": "제품 가격", "V": "생산·물량", "I": "재고", "R": "금리·자금비용", "H": "고용"}
X = lambda i, n, tf, lag: {"id": i, "name": n, "tf": tf, "lag": lag}
XIND = [X("x_loans", "은행 대출 전체(H.8)", "yoy3", 14), X("x_ci", "기업 대출(H.8)", "yoy3", 14), X("x_cre", "상업용 부동산 대출(H.8)", "yoy3", 14),
        X("x_cards", "카드 대출(H.8)", "yoy3", 14), X("x_autoloan", "자동차 대출(H.8)", "yoy3", 14), X("x_revolving", "리볼빙 소비자신용(G.19)", "yoy3", 40),
        X("x_curve", "장단기 금리차(10년−3개월)", "diff3", 1), X("x_y10", "국채 10년 금리", "diff3", 1), X("x_y2", "국채 2년 금리", "diff3", 1),
        X("x_ip_comm", "통신장비 생산", "yoy3", 20), X("x_ip_mach", "기계 생산", "yoy3", 20), X("x_ip_aero", "항공우주 장비 생산", "yoy3", 20),
        X("x_ip_food", "식음료 생산", "yoy3", 20), X("x_ip_drill", "유정·가스정 시추", "yoy3", 20), X("x_ip_itequip", "정보처리장비 생산", "yoy3", 20),
        X("x_px_gold", "금 가격", "yoy", 1), X("x_px_silver", "은 가격", "yoy", 1), X("x_px_copper", "구리 가격", "yoy", 1),
        X("x_emp_health", "의료 고용", "yoy3", 10), X("x_ret_general", "종합소매 판매", "yoy3", 20)]
# 지표의 종류와 묶음(비슷한 지표는 한 묶음으로 세어 겹쳐 세지 않는다)
XTY = {"us_starts": ("S", "housing_act"), "us_permits": ("S", "housing_act"), "us_newsales": ("S", "housing_act"), "us_c30_res": ("S", "housing_act"),
       "us_supply": ("I", "housing_inv"), "us_forsale": ("I", "housing_inv"), "us_mortgage": ("R", "rates"), "us_emp_resbuild": ("H", "housing_hire"),
       "us_c30_dc": ("S", "dc_capex"), "us_c30_mfg": ("S", "mfg_capex"), "us_c30_power": ("S", "power_capex"),
       "us_ip_semi": ("V", "semi_prod"), "us_ip_comp": ("V", "hw_prod"), "us_ip_def": ("V", "def_prod"), "us_ip_autos": ("V", "auto_prod"),
       "us_ip_power": ("V", "power_dem"), "us_ip_nuclear": ("V", "nuc_prod"), "us_ip_crude": ("V", "oil_prod"), "us_ip_gas": ("V", "oil_prod"),
       "us_crude_prod": ("V", "oil_prod"), "us_ip_gold": ("V", "metal_prod"), "us_ip_copper": ("V", "metal_prod2"), "us_ip_pharma": ("V", "pharma_prod"),
       "us_ip_bizeq": ("V", "bizeq"), "us_ip_eleq": ("V", "elec_eq"), "us_ip_total": ("V", "macro"),
       "us_crude_stk": ("I", "oil_inv"), "us_ng_stor": ("I", "oil_inv"), "us_wti": ("P", "oil_px"), "us_hh": ("P", "gas_px"),
       "us_retail": ("S", "retail"), "us_ret_nonstore": ("S", "retail_online"), "us_ret_food": ("S", "retail_staples"), "us_ret_health": ("S", "retail_health"),
       "us_ret_autos": ("S", "retail_autos"), "us_ret_building": ("S", "retail_home"),
       "us_emp_semi": ("H", "semi_hire"), "us_emp_aero": ("H", "def_hire"), "us_emp_power": ("H", "power_hire"), "us_emp_oilgas": ("H", "oil_hire"),
       "us_emp_csd": ("H", "sw_hire"), "us_emp_fin": ("H", "fin_hire"), "us_jolts_mfg": ("H", "mfg_hire"),
       "x_loans": ("S", "loans"), "x_ci": ("S", "ci"), "x_cre": ("S", "cre"), "x_autoloan": ("S", "autoloan"), "x_revolving": ("S", "revolving"),
       "x_curve": ("R", "curve"), "x_y10": ("R", "rates"), "x_y2": ("R", "rates2"), "x_ip_comm": ("V", "comm_prod"), "x_ip_mach": ("V", "mach_prod"),
       "x_ip_aero": ("V", "aero_prod"), "x_ip_food": ("V", "food_prod"), "x_ip_drill": ("V", "drill"), "x_ip_itequip": ("V", "it_equip"),
       "x_px_gold": ("P", "gold_px"), "x_px_silver": ("P", "silver_px"), "x_px_copper": ("P", "copper_px"), "x_emp_health": ("H", "health_hire"),
       "x_ret_general": ("S", "retail_general")}
# C3 연결표 — 부호만 적는다(− = 높을수록 불리). 가중치는 TW가 정한다.
XTH = {
    "ai_semi": "us_ip_semi us_c30_dc us_ip_comp us_emp_semi",
    "semi_equip": "us_c30_mfg us_ip_semi x_ip_mach us_emp_semi",
    "hbm": "us_ip_semi us_ip_comp us_c30_dc",
    "ai_infra": "us_c30_dc us_ip_comp us_ip_eleq",
    "datacenter": "us_c30_dc us_ip_power -x_y10",
    "optical": "x_ip_comm us_c30_dc us_ip_comp",
    "network": "x_ip_comm us_c30_dc us_ip_comp x_ip_itequip",
    "bigtech": "us_ret_nonstore us_ip_comp us_emp_csd",
    "software": "us_emp_csd x_ip_itequip",
    "nuclear": "us_ip_nuclear us_ip_power us_hh us_emp_power",
    "uranium": "us_ip_nuclear us_ip_power",
    "grid": "us_c30_power us_c30_dc us_ip_eleq us_ip_power us_emp_power",
    "ess": "us_c30_power us_ip_eleq us_ip_power",
    "robotics": "us_ip_bizeq x_ip_mach us_c30_mfg us_jolts_mfg",
    "autonomous": "us_ip_autos us_ret_autos x_autoloan",
    "space": "x_ip_aero x_ip_comm us_emp_aero",
    "defense": "us_ip_def x_ip_aero us_emp_aero",
    "drone": "us_ip_def x_ip_aero us_emp_aero",
    "cyber": "us_emp_csd x_ip_itequip",
    "fintech": "us_retail us_ret_nonstore x_revolving -x_y2",
    "financials": "x_loans x_revolving x_curve us_emp_fin",
    "healthcare": "us_ip_pharma us_ret_health x_emp_health",
    "biotech": "us_ip_pharma -x_y10",
    "gold": "x_px_gold us_ip_gold -x_y10",
    "silver": "x_px_silver us_ip_gold -x_y10",
    "copper": "x_px_copper us_ip_copper us_ip_eleq",
    "solar": "us_c30_power us_starts us_permits -x_y10",
    "homebuilder": "us_starts us_permits us_newsales us_c30_res -us_supply -us_forsale -us_mortgage us_emp_resbuild",
    "reit": "x_cre us_retail -x_y10",
    "smallcap": "us_ip_total us_retail x_ci",
    "discretionary": "us_retail us_ret_nonstore us_ret_autos us_ret_building us_ip_autos",
    "staples": "us_ret_food x_ret_general x_ip_food",
    "oil": "us_wti us_hh us_ip_crude us_ip_gas us_crude_prod -us_crude_stk -us_ng_stor x_ip_drill us_emp_oilgas",
    "industrials": "us_ip_bizeq x_ip_mach us_c30_mfg us_ip_total us_jolts_mfg",
    "utilities": "us_ip_power us_c30_power -x_y10 us_emp_power",
}
FIN = {"은행": (["KBE", "KRE"], ["JPM", "BAC", "WFC", "C"]), "증권": (["IAI"], ["GS", "MS", "SCHW"]), "카드·결제망": ([], ["V", "MA", "AXP"]),
       "보험": (["KIE"], ["TRV", "ALL", "PGR", "MET", "AIG"]), "핀테크": (["FINX"], ["PYPL", "XYZ"])}
FIN_IND = ["us_emp_fin", "us_ip_total", "us_retail", "us_ret_nonstore", "x_loans", "x_cards", "x_revolving", "x_curve", "x_y2", "us_mortgage"]


def x_reg():
    """C3 규칙 적용: 묶음 3개 이상 + 종류 2가지 이상 + 다른 테마와 다른 구성. 통과한 테마만 연결한다."""
    lag = {r["id"]: r["lag"] for r in REG0} | {r["id"]: r["lag"] for r in XIND}
    nm = {r["id"]: r["name"] for r in REG0} | {r["id"]: r["name"] for r in XIND}
    th, info, seen = {}, {}, {}
    for k, line in XTH.items():
        its = [(t.lstrip("-"), -1 if t[0] == "-" else 1) for t in line.split()]
        cl, ty = {XTY[i][1] for i, _ in its}, {XTY[i][0] for i, _ in its}
        sig = tuple(sorted(its))
        why = "" if len(cl) >= 3 and len(ty) >= 2 else f"근거 묶음 {len(cl)}개·종류 {len(ty)}가지(3개·2가지 필요)"
        if not why and sig in seen:
            why = f"'{ED.TH[seen[sig]]['name']}'와 구성이 같음"
        seen.setdefault(sig, k)
        info[k] = {"name": ED.TH[k]["name"], "ind": [[nm[i], TNAME[XTY[i][0]], round(s * TW[XTY[i][0]], 2)] for i, s in its], "excluded": why}
        if why:
            continue
        for i, s in its:
            th.setdefault(i, {})[k] = s * TW[XTY[i][0]]
    reg = [{"id": i, "cl": XTY[i][1], "th": t, "lag": lag[i], "kind": XTY[i][0]} for i, t in th.items()]
    return reg, info


def ddp(rel, want):
    url = f"{LQ.DDP}/Output.aspx?rel={rel}&series={DDPS[rel]}&lastobs=&from=&to=&filetype=csv&label=include&layout=seriescolumn&type=package"
    rows = list(csv.reader(io.StringIO(LQ.get(url, timeout=240).text.lstrip("\ufeff"))))
    code = rows[5][1:]
    out = {}
    for w in want:
        if w not in code:
            log(f"  {rel} 계열 {w} 없음")
            continue
        j = code.index(w) + 1
        d = {}
        for r in rows[6:]:
            try:
                d[pd.Timestamp(r[0])] = float(r[j])
            except Exception:
                pass
        out[w] = pd.Series(d).sort_index()
    return out


def collect(synth, today, tmp):
    """운영 수집 함수 + 더 긴 과거(고용·물가·소매) + 새 공식 자료."""
    raw, st, extra = ED.collect_econ(REPO, tmp, today, synth)
    for k, v in st.items():
        if v["fail"]:
            log(f"  수집 실패 {k}: {v['fail'][:3]}")
    prod = {k: (v.copy() if hasattr(v, "copy") else v) for k, v in raw.items()}
    xr, y = {}, int(today[:4])
    if not synth:
        try:
            old, msg = ES.bls_v1(list(ED.BLS.values()) + list(XBLS.values()), y - 19, y - 10)
            new, _ = ES.bls_v1(list(XBLS.values()), y - 9, y)
            for iid, sid in ED.BLS.items():
                if iid in raw and sid in old:
                    raw[iid] = raw[iid].combine_first(old[sid])
            for iid, sid in XBLS.items():
                if sid in new:
                    xr[iid] = new[sid].combine_first(old[sid]) if sid in old else new[sid]
        except Exception as e:
            log("  BLS 과거 실패", type(e).__name__, str(e)[:160])
        try:
            r = ES.census_mrts(years=30)
            for k, iid in (("total", "us_retail_nom"), ("nonstore", "us_ret_nonstore"), ("food_bev", "us_ret_food"), ("health", "us_ret_health"),
                           ("autos", "us_ret_autos"), ("building", "us_ret_building")):
                if k in r and iid in raw:
                    raw[iid] = raw[iid].combine_first(r[k])
            xr["x_ret_general"] = r.get("general")
        except Exception as e:
            log("  소매 과거 실패", type(e).__name__, str(e)[:160])
    for rel in DDPS:
        try:
            got = ddp(rel, [c for r, c in XSRC.values() if r == rel])
            for iid, (r, c) in XSRC.items():
                if r == rel and c in got:
                    xr[iid] = got[c]
        except Exception as e:
            log(f"  {rel} 실패", type(e).__name__, str(e)[:160])
    try:
        ser, _ = ES.fed_g17(sorted(XG17.values()))
        for iid, c in XG17.items():
            if c in ser:
                xr[iid] = ser[c]
    except Exception as e:
        log("  G.17 추가 실패", type(e).__name__, str(e)[:160])
    if "_y10" in xr:
        xr["x_y10"], xr["x_y2"] = xr["_y10"], xr["_y2"]
        xr["x_curve"] = (xr["_y10"] - xr["_y3m"]).dropna()
    return prod, raw, extra, {k: v for k, v in xr.items() if k[0] != "_" and v is not None}


def zset(raw, extra, today, tmp, synth):
    r = dict(raw)
    return ED.build_indicators(r, REPO, tmp, today, dict(extra), synth)[1]


def xz(xr, C, today):
    Z, cur = {}, pd.Timestamp(today[:7] + "-01")
    xr = dict(xr)
    for iid, t in XPX.items():
        if t in C:
            xr[iid] = C[t].dropna()
    for r in XIND:
        s = xr.get(r["id"])
        if s is None or len(s) < 40:
            log(f"  새 지표 없음: {r['id']}")
            continue
        m = ED.to_monthly(s)
        if ED.native_daily(s) and m.index[-1] >= cur:
            m = m.iloc[:-1]
        z = ED.rz(ED.transform(m, r["tf"])).dropna()
        if len(z):
            Z[r["id"]] = z
    return Z


def scores(dates, Z, reg, keys):
    """운영 함수 theme_scores_at을 그대로 부른다. 연결표(REG)만 잠시 바꾼다."""
    ED.REG = reg
    try:
        return {d: {k: v for k, v in ED.theme_scores_at(d, Z, keys).items() if v and v.get("z") is not None and v.get("wsum", 0) >= 0.5} for d in dates}
    finally:
        ED.REG = REG0


def n_cluster(reg, v, key):
    cl = {r["id"]: r["cl"] for r in reg}
    return len({cl[i] for i in v["contrib"]})


def paired(a, b, fwd, h, cost=20):
    """같은 달·같은 테마에서 a − b. IC 차이와 TOP5 순수익 차이."""
    dic, dt, pa, pb = [], [], None, None
    for d in sorted(set(a) & set(b) & set(fwd)):
        ks = [k for k in a[d] if k in b[d] and k in fwd[d]]
        if len(ks) < 12:
            continue
        fr = np.array([fwd[d][k] for k in ks])
        x, y = np.array([a[d][k] for k in ks]), np.array([b[d][k] for k in ks])
        dic.append(sst.spearmanr(x, fr)[0] - sst.spearmanr(y, fr)[0])
        ta, tb = [ks[i] for i in np.argsort(-x)[:5]], [ks[i] for i in np.argsort(-y)[:5]]
        ca = len(set(ta) - set(pa)) / 5 if pa else 1
        cb = len(set(tb) - set(pb)) / 5 if pb else 1
        dt.append(np.mean([fwd[d][k] for k in ta]) - np.mean([fwd[d][k] for k in tb]) - (ca - cb) * cost / 100)
        pa, pb = ta, tb
    n = len(dic)
    if n < 12:
        return {"n": n}
    out = {"n": n}
    for nm, v in (("ic", dic), ("top5", dt)):
        v = np.nan_to_num(np.array(v))
        tt = ED.ols_hac(v, np.ones((n, 1)), lags=3)
        out[nm] = rnd(v.mean(), 4)
        out[nm + "_t"], out[nm + "_p"] = rnd(tt[1][0], 2), rnd(tt[2][0], 4)
        out[nm + "_h1"], out[nm + "_h2"] = rnd(v[:n // 2].mean(), 4), rnd(v[n // 2:].mean(), 4)
    return out


def own_top5(sig, fwd, base):
    """각 모델이 자기 후보군에서 고른 TOP5 − 그달 전체 테마 평균(후보군이 다른 모델도 같은 잣대)."""
    v = []
    for d in sorted(sig):
        ks = [k for k in sig[d] if k in fwd.get(d, {})]
        if len(ks) < 8 or not fwd.get(d):
            continue
        o = sorted(ks, key=lambda k: -sig[d][k])[:5]
        v.append(np.mean([fwd[d][k] for k in o]) - np.mean([fwd[d][k] for k in base if k in fwd[d]]))
    return {"n": len(v), "avg": rnd(np.mean(v), 2) if v else None, "win": rnd(np.mean(np.array(v) > 0) * 100, 1) if v else None}


def shuffle_p(sig, fwd, reps=500, seed=7):
    """테마 이름표를 섞은 가짜 연결표 — 실제 평균 IC보다 높게 나온 비율."""
    rng = np.random.default_rng(seed)
    keys = sorted({k for d in sig for k in sig[d]})
    ds = [d for d in sorted(sig) if d in fwd and sum(k in fwd[d] for k in sig[d]) >= 12]
    if not ds or len(keys) < 12:
        return None
    S = np.array([[sig[d].get(k, np.nan) for k in keys] for d in ds])
    F = np.array([[fwd[d].get(k, np.nan) for k in keys] for d in ds])

    def ic(A):
        o = []
        for a, f in zip(A, F):
            m = np.isfinite(a) & np.isfinite(f)
            if m.sum() >= 12:
                x, y = sst.rankdata(a[m]), sst.rankdata(f[m])
                o.append(np.corrcoef(x, y)[0, 1])
        return np.nanmean(o)
    real = ic(S)
    sim = [ic(S[:, rng.permutation(len(keys))]) for _ in range(reps)]
    return {"ic": rnd(real, 4), "p": rnd((1 + sum(s >= real for s in sim)) / (reps + 1), 4)}


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--synthetic", action="store_true")
    ap.add_argument("--reps", type=int, default=500)
    a = ap.parse_args()
    synth, tmp = a.synthetic, tempfile.mkdtemp(prefix="escore")
    os.makedirs(os.path.join(tmp, "economic_history"), exist_ok=True)
    cal = ED.nyse_cal()
    asof, sess = ED.last_complete_session(cal)
    today = str(ED.now_et().date())
    XR, info = x_reg()
    keys = [k for k in ED.TH if any(r["th"].get(k) for r in REG0) or k in XTH]
    log(f"기준일 {asof.date()} · 테마 {len(keys)} · C3 채점 {sum(not v['excluded'] for v in info.values())} · 제외 {[v['name'] for v in info.values() if v['excluded']]}")
    prod, raw, extra, xr = collect(synth, today, tmp)
    tick = sorted({t for k in keys for t in ED.TH[k]["etf"] + ED.TH[k]["stocks"]} | {t for e, s in FIN.values() for t in e + s} | set(XPX.values()) | {"SPY"})
    ss = sess[(sess >= pd.Timestamp("2008-01-01")) & (sess <= asof)]
    C = ED.closes(OX.fetch_prices(tick, "2008-01-01", synthetic=synth, sess=ss)).loc[:asof]
    log(f"가격 {C.shape[1]}/{len(tick)}종목 · {C.index[0].date()}~{C.index[-1].date()}")
    Zp = zset(prod, extra, today, tmp, synth)
    Z0 = zset(raw, extra, today, tmp, synth)
    ZX = {**Z0, **xz(xr, C, today)}
    log("지표 시작월:", {k: v.index[0].strftime("%Y-%m") for k, v in ZX.items()})
    spy = C["SPY"].dropna()
    me = [g.index[-1] for _, g in spy.groupby(spy.index.to_period("M"))]
    me = [d for d in me if HID0 <= d <= LAST]
    alld = me + [asof]
    full = {"M0p": scores(alld, Zp, REG0, keys), "M0": scores(alld, Z0, REG0, keys), "C3": scores(alld, ZX, XR, keys)}
    # 미래 자료 시험: 그날 이후 자료를 지워도 그날 점수가 같아야 한다
    bad = 0
    for d in [me[len(me) // 3], me[len(me) // 2], me[-6]]:
        cut = {k: v[v.index <= d] for k, v in ZX.items()}
        for reg, nm in ((REG0, "M0"), (XR, "C3")):
            t = scores([d], cut, reg, keys)[d]
            bad += sum(abs(t[k]["z"] - full[nm][d][k]["z"]) > 1e-9 for k in full[nm][d])
    log("미래 자료 시험 어긋남:", bad)
    shr = lambda src, lam: {d: {k: v["z"] * v["wsum"] / (v["wsum"] + lam) for k, v in full[src][d].items()} for d in alld}
    raw_ = lambda src: {d: {k: v["z"] for k, v in full[src][d].items()} for d in alld}
    SIG = {"M0p": raw_("M0p"), "M0": raw_("M0"), "C1": shr("M0", 1), "C1_l05": shr("M0", .5), "C1_l2": shr("M0", 2),
           "C2": {d: {k: v["z"] for k, v in full["M0"][d].items() if n_cluster(REG0, v, k) >= 2} for d in alld},
           "C3": raw_("C3"), "C4": shr("C3", 1), "C4_l05": shr("C3", .5), "C4_l2": shr("C3", 2)}
    U, how = {}, {}
    for k in keys:
        s, h = ED.theme_index(C, k)
        if s is not None:
            U[k], how[k] = s.dropna(), h
    E = {}
    for k in keys:                                      # 숨긴 기간은 그때 가장 오래된 ETF만(현재 종목을 소급하지 않는다)
        c = [e for e in ED.TH[k]["etf"] if e in C and C[e].first_valid_index() is not None]
        if c:
            E[k] = C[min(c, key=lambda e: C[e].first_valid_index())].dropna()
    main_d, hid_d = [d for d in me if d >= MAIN0], [d for d in me if d <= HID1]
    FM = {h: ED.fwd_excess(U, spy, main_d, h) for h in HS}
    FH = {h: ED.fwd_excess(E, spy, hid_d, h) for h in HS}
    res = {"asof": str(asof.date()), "main": [str(main_d[0].date()), str(main_d[-1].date()), len(main_d)], "models": {}, "hidden": {}, "paired": {}, "paired_hidden": {},
           "own": {}, "shuffle": {}, "lookahead_bad": bad, "how": how, "info": info}
    sub = lambda s, ds: {d: s[d] for d in ds}
    ps = []
    for m, s in SIG.items():
        res["models"][m] = {str(h): ED.eval_signal(sub(s, main_d), FM[h]) for h in HS}
        res["hidden"][m] = {str(h): ED.eval_signal(sub(s, hid_d), FH[h]) for h in HS}
        res["own"][m] = {str(h): own_top5(sub(s, main_d), FM[h], list(U)) for h in (20, 60)}
        if m not in ("M0", "M0p"):
            res["paired"][m] = {str(h): paired(sub(s, main_d), sub(SIG["M0"], main_d), FM[h], h) for h in HS}
            res["paired_hidden"][m] = {str(h): paired(sub(s, hid_d), sub(SIG["M0"], hid_d), FH[h], h) for h in HS}
        if m in ("M0", "C1", "C2", "C3", "C4"):
            res["shuffle"][m] = {str(h): shuffle_p(sub(s, main_d), FM[h], a.reps) for h in (20, 60)}
            ps += [(m, str(h), res["models"][m][str(h)].get("p")) for h in HS]
    for (m, h, _), q in zip(ps, OX.bh([p for *_, p in ps])):
        res["models"][m][h]["q"] = rnd(q, 3)
    # 판정(사전 등록 §4)
    ver = {}
    for m in ("C1", "C2", "C3", "C4"):
        for h in ("20", "60"):
            r, p, hd, h0 = res["models"][m][h], res["paired"][m][h], res["hidden"][m][h], res["hidden"]["M0"][h]
            c1 = (r.get("ic") or -1) > 0 and (r.get("q") or 1) < .10 and r["n"] >= 50 and (r.get("ic_h1") or 0) > 0 and (r.get("ic_h2") or 0) > 0
            c2 = (p.get("ic") or -1) > 0 and (p.get("ic_p") or 1) < .10
            c3 = hd.get("ic") is not None and hd["ic"] > 0 and hd["ic"] > (h0.get("ic") if h0.get("ic") is not None else -9)
            c4 = True if m in ("C2", "C3") else all((res["models"][f"{m}_l{x}"][h].get("ic") or -1) > 0 for x in ("05", "2"))
            c5 = ((res["shuffle"].get(m, {}).get(h) or {}).get("p") or 1) < .10
            ver[f"{m}@{h}"] = {"자체": bool(c1), "기존보다": bool(c2), "숨긴기간": bool(c3), "민감도": bool(c4), "섞기": bool(c5), "통과": bool(c1 and c2 and c3 and c4 and c5)}
    res["verdict"] = ver
    # 지금 점수 비교 + 기여 지표
    nm = {r["id"]: r["name"] for r in REG0} | {r["id"]: r["name"] for r in XIND}
    P = lambda z: rnd(float(sst.norm.cdf(z)) * 100, 1)
    ex = {h: {k: rnd(((U[k].iloc[-1] / U[k].iloc[-1 - h]) / (spy.iloc[-1] / spy.iloc[-1 - h]) - 1) * 100, 1) if len(U[k]) > h else None for k in U} for h in (20, 60, 250)}
    now = {}
    for k in keys:
        v0, v3 = full["M0"][asof].get(k), full["C3"][asof].get(k)
        now[k] = {"name": ED.TH[k]["name"], "M0": P(v0["z"]) if v0 else None, "n": v0["n"] if v0 else 0, "ncl": n_cluster(REG0, v0, k) if v0 else 0,
                  "C1": P(SIG["C1"][asof][k]) if v0 else None, "C3": P(v3["z"]) if v3 else None, "C4": P(SIG["C4"][asof][k]) if v3 else None,
                  "m0_contrib": sorted([[nm[i], rnd(c, 2)] for i, c in v0["contrib"].items()], key=lambda x: -abs(x[1])) if v0 else [],
                  "c3_contrib": sorted([[nm[i], rnd(c, 2)] for i, c in v3["contrib"].items()], key=lambda x: -abs(x[1])) if v3 else [],
                  "ex20": ex[20].get(k), "ex60": ex[60].get(k), "ex250": ex[250].get(k), "idx": how.get(k)}
    res["now"] = now
    # 극단 점수: 유효 묶음 수별
    buck = {}
    for d in main_d:
        for k, v in full["M0"][d].items():
            b = buck.setdefault("1" if n_cluster(REG0, v, k) == 1 else "2" if n_cluster(REG0, v, k) == 2 else "3+", {"n": 0, "hi": [], "lo": [], "nx": 0})
            s, f = P(v["z"]), FM[60].get(d, {}).get(k)
            b["n"] += 1
            if s >= 95 or s <= 5:
                b["nx"] += 1
                if f is not None:
                    b["hi" if s >= 95 else "lo"].append(f)
    res["extreme"] = {k: {"n": b["n"], "share": rnd(b["nx"] / b["n"] * 100, 1), "hi_n": len(b["hi"]), "hi60": rnd(np.mean(b["hi"]), 2) if b["hi"] else None,
                          "hi_win": rnd(np.mean(np.array(b["hi"]) > 0) * 100, 1) if b["hi"] else None,
                          "lo_n": len(b["lo"]), "lo60": rnd(np.mean(b["lo"]), 2) if b["lo"] else None,
                          "lo_win": rnd(np.mean(np.array(b["lo"]) > 0) * 100, 1) if b["lo"] else None} for k, b in buck.items()}
    # 점수와 지난 12개월 실제 수익률이 같이 움직였나(테마별)
    def trail(s, d, h=250):
        a_, b_ = s.loc[:d], spy.loc[:d]
        return ((a_.iloc[-1] / a_.iloc[-1 - h]) / (b_.iloc[-1] / b_.iloc[-1 - h]) - 1) * 100 if len(a_) > h and len(b_) > h else np.nan
    TR = {k: pd.Series({d: trail(U[k], d) for d in main_d}) for k in U}
    F60 = {k: pd.Series({d: FM[60].get(d, {}).get(k, np.nan) for d in main_d}) for k in U}

    def cor(x, y):
        j = pd.concat([x, y], axis=1).dropna()
        return (rnd(sst.spearmanr(j.iloc[:, 0], j.iloc[:, 1])[0], 2), len(j)) if len(j) >= 30 else (None, len(j))
    co = {}
    for k in U:
        co[k] = {}
        for m in ("M0", "C3"):
            s = pd.Series({d: SIG[m][d].get(k, np.nan) for d in main_d}, dtype=float)
            co[k][m] = {"now12m": cor(s, TR[k]), "fwd60": cor(s, F60[k])}
    res["comove"] = co
    div = []
    for d in main_d:
        for k, v in full["M0"][d].items():
            s, f = P(v["z"]), FM[60].get(d, {}).get(k)
            if f is not None and ((s >= 80 and f <= -15) or (s <= 20 and f >= 15)):
                div.append([str(d.date()), ED.TH[k]["name"], s, rnd(f, 1), v["n"]])
    res["diverge_n"] = len(div)
    res["diverge"] = sorted(div, key=lambda x: -abs(x[3]))[:40]
    # 금융 나눠 보기
    lagx = {r["id"]: r["lag"] for r in REG0} | {r["id"]: r["lag"] for r in XIND}
    fin = {}
    for g, (e, s) in FIN.items():
        ix, h = ED._index(C, e, s)
        if ix is None:
            continue
        ix = ix.dropna()
        tr = pd.Series({d: trail(ix, d) for d in main_d})
        fw = pd.Series({d: r.get(g, np.nan) for d, r in ED.fwd_excess({g: ix}, spy, main_d, 60).items()}, dtype=float)
        fin[g] = {"idx": h, "ex": {str(q): rnd(((ix.iloc[-1] / ix.iloc[-1 - q]) / (spy.iloc[-1] / spy.iloc[-1 - q]) - 1) * 100, 1) for q in (60, 250)}, "ind": {}}
        for i in FIN_IND:
            if i not in ZX:
                continue
            zs = pd.Series({d: ED.avail(ZX[i], lagx[i], d)[1] for d in main_d}, dtype=float)
            fin[g]["ind"][nm[i]] = {"now12m": cor(zs, tr), "fwd60": cor(zs, fw), "z": rnd(ED.avail(ZX[i], lagx[i], asof)[1], 2)}
    res["fin"] = fin
    res["x_now"] = {nm[i]: [rnd(z.iloc[-1], 2), z.index[-1].strftime("%Y-%m"), z.index[0].strftime("%Y-%m")] for i, z in ZX.items()}
    dump("escore", res)
    for m in ("M0p", "M0", "C1", "C2", "C3", "C4"):
        for h in ("20", "60"):
            r, hd, p = res["models"][m][h], res["hidden"][m][h], res["paired"].get(m, {}).get(h, {})
            log(f"{m:4} {h:>2}일 IC {r.get('ic')} (전 {r.get('ic_h1')} 후 {r.get('ic_h2')}) p {r.get('p')} q {r.get('q')} TOP5 {r.get('top5_net')} 적중 {r.get('hit5')} n {r['n']}"
                f" | 숨김 IC {hd.get('ic')} n {hd.get('n')} | 짝 {p.get('ic')} p {p.get('ic_p')}")
    log("판정:", json.dumps(ver, ensure_ascii=False))


if __name__ == "__main__":
    main()
