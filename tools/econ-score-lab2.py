#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""테마별 실물경제 점수 개편 2차 연구(읽기 전용) — 사전 등록: docs/2026-12-26-econ-score-v2-prereg.md

  · 운영 산식(tools/econ-daily.py)은 불러서 쓰기만 한다. 저장소에는 아무것도 쓰지 않고 로그로만 남긴다.
  python tools/econ-score-lab2.py --probe      # 자료가 언제부터 있는지만 확인(점수·수익률 계산 없음)
  python tools/econ-score-lab2.py              # 본 실행(CI)
  python tools/econ-score-lab2.py --synthetic  # 가짜 자료로 배관만 점검(결과 의미 없음)
"""
import argparse, csv, importlib.util, io, os, re, sys, tempfile, zipfile
import numpy as np
import pandas as pd

HERE = os.path.dirname(os.path.abspath(__file__))


def load(name, fn):
    s = importlib.util.spec_from_file_location(name, os.path.join(HERE, fn))
    m = importlib.util.module_from_spec(s)
    s.loader.exec_module(m)
    return m


sys.path.insert(0, HERE)
L1 = load("lab1", "econ-score-lab.py")
FI = load("fin_industry", "fin-industry.py")
ED, ES, OX, log, sst, rnd = L1.ED, L1.ES, L1.OX, L1.log, L1.sst, L1.rnd
MONS = {m: i for i, m in enumerate("Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec".split(), 1)}


def census_zip(code):
    """인구조사국 경제지표 압축 파일(QSS·M3 같은 형식). (이름표, {(항목, 자료종류, 계절조정): Series})"""
    z = zipfile.ZipFile(io.BytesIO(FI.http(f"https://www.census.gov/econ_getzippedfile/?programCode={code}", timeout=180)))
    fn = next(n for n in z.namelist() if n.lower().endswith(".csv"))
    sec, T, rows, hdr = "", {}, [], None
    for r in csv.reader(z.read(fn).decode("utf-8", "replace").splitlines()):
        if sec == "DATA":
            if hdr is None:
                hdr = r
            elif len(r) == len(hdr):
                rows.append(r)
        elif len([x for x in r if x]) == 1 and re.fullmatch(r"[A-Z][A-Z /-]+", r[0]):
            sec = r[0]
            T[sec] = []
        elif r and sec:
            T[sec].append(r)
    ix = {h: i for i, h in enumerate(hdr)}
    cat = {r[0]: (r[1], r[2]) for r in T["CATEGORIES"] if len(r) > 2 and r[0].isdigit()}
    typ = {r[0]: (r[1], r[2]) for r in T["DATA TYPES"] if len(r) > 2 and r[0].isdigit()}
    per = {}
    for r in T["TIME PERIODS"]:
        if len(r) > 1 and r[0].isdigit():
            q, m = re.fullmatch(r"Q([1-4])\D?(\d{4})", r[1]), re.fullmatch(r"([A-Z][a-z]{2})\D?(\d{4})", r[1])
            per[r[0]] = pd.Timestamp(int(q[2]), int(q[1]) * 3, 1) if q else pd.Timestamp(int(m[2]), MONS[m[1]], 1) if m else None
    out = {}
    for r in rows:
        if ("et_idx" in ix and r[ix["et_idx"]] != "0") or r[ix["cat_idx"]] not in cat or r[ix["dt_idx"]] not in typ:
            continue
        v = r[ix["val"]].replace(",", "")
        d = per.get(r[ix["per_idx"]])
        if d is not None and re.fullmatch(r"-?\d+(\.\d+)?", v):
            out.setdefault((cat[r[ix["cat_idx"]]][0], typ[r[ix["dt_idx"]]][0], r[ix["is_adj"]]), {})[d] = float(v)
    return cat, typ, {k: pd.Series(v).sort_index() for k, v in out.items()}


BLS_TRY = {"CES5552400001": "보험 고용", "CES5552300001": "증권 고용", "CES5552200001": "신용중개 고용", "CES5051320001": "소프트웨어 출판 고용", "CES5051800001": "데이터 처리·호스팅 고용",
           "CES3133300001": "기계 제조 고용", "CES3133410001": "컴퓨터 제조 고용", "CES3133420001": "통신장비 제조 고용", "CES3133500001": "전기장비 제조 고용", "CES3232540001": "의약품 제조 고용",
           "CES1021220001": "금속 광산 고용", "CES5553100001": "부동산 고용", "CUSR0000SETE": "자동차보험료(CPI)", "CUSR0000SEHA": "월세(CPI)", "CES3133440001": "반도체 고용", "CES5552000001": "금융·보험 고용"}
BLS_PPI = {"PCU334413334413": "반도체 생산자물가", "PCU334111334111": "컴퓨터 생산자물가", "PCU335311335311": "변압기 생산자물가", "PCU335911335911": "축전지 생산자물가", "PCU333242333242": "반도체 장비 생산자물가",
           "PCU334112334112": "저장장치 생산자물가", "PCU518210518210": "데이터 처리 생산자물가", "PCU524126524126": "손해보험 생산자물가", "PCU522110522110": "은행 생산자물가", "PCU5231--5231--": "증권 생산자물가",
           "PCU3254--3254--": "의약품 생산자물가", "PCU2211--2211--": "전력 생산자물가", "PCU334210334210": "전화장비 생산자물가", "PCU3364--3364--": "항공우주 생산자물가", "PCU531120531120": "상업용 건물 임대 물가"}
FUNDS = "FSELX FSPTX FSCSX FDCPX FSDCX FSTCX FBIOX FSPHX FSAGX FSUTX FSENX FSNGX FSESX FSDAX FSHOX FRESX FDFAX FSCPX FSRPX FSAVX FCYIX FSDPX FSRBX FSPCX FSLBX FIDSX FSVLX FSRFX FSMEX FSCHX NAESX VGSIX VGHCX VGENX VGPMX SPY XLF XLK XLE XLV XLI XLP XLY XLU XLB IWM SMH IBB ^SOX ^BKX ^XAU ^NBI ^RUT ^XBD ^OSX ^IXF ^HGX".split()


# ───────────────────────── 사전 등록 정의(결과를 보기 전에 고정) ─────────────────────────
# 자료 종류별 가중치 — 테마마다 정하지 않는다. 회사의 매출·이익에 가까울수록 크다.
TW = {"S": 1.0, "P": 1.0, "M": 1.0, "V": 0.7, "C": 0.7, "I": 0.5, "R": 0.5, "H": 0.3}
KN = {"S": "매출·주문", "P": "가격", "M": "수익성", "V": "생산", "C": "부실·연체", "I": "재고", "R": "금리", "H": "고용"}
CAP, CLIP, THR, NEED, STALE = 0.40, 2.0, 0.5, 3, 400      # 한 묶음 상한 · z 한도 · 방향 판정 · 필요한 묶음 수 · 새 값이 끊긴 날수
VAR = {"cap35": dict(cap=.35), "cap50": dict(cap=.50), "thr25": dict(thr=.25), "thr75": dict(thr=.75), "same_w": dict(tw={k: 1.0 for k in TW})}
# id: (이름, 받는 곳, 변환, 발표 지연일, 종류, 묶음)
Q4, D4 = "yoy_q", "diff_q"            # 분기 자료: 전년 같은 분기 대비 증가율 · 차이
N2 = {
    "m_no_comp": ("컴퓨터 신규 주문", ("M3", "CRP", "NO"), "yoy3", 40, "S", "comp_ord"), "m_no_comm": ("통신장비 신규 주문(민간)", ("M3", "34D", "NO"), "yoy3", 40, "S", "comm_ord"),
    "m_no_eleq": ("전기장비 신규 주문", ("M3", "35C", "NO"), "yoy3", 40, "S", "eleq_ord"), "m_no_tgp": ("터빈·발전기 신규 주문", ("M3", "TGP", "NO"), "yoy3", 40, "S", "turb_ord"),
    "m_no_def": ("방산 자본재 신규 주문", ("M3", "DEF", "NO"), "yoy3", 40, "S", "def_ord"), "m_uo_def": ("방산 자본재 수주잔고", ("M3", "DEF", "UO"), "yoy3", 40, "S", "def_ord"),
    "m_no_nav": ("군용 탐지·항법 장비 신규 주문", ("M3", "34J", "NO"), "yoy3", 40, "S", "nav_ord"), "m_no_indm": ("산업용 기계 신규 주문(반도체 장비 포함)", ("M3", "33E", "NO"), "yoy3", 40, "S", "indm_ord"),
    "m_no_mtl": ("금속가공 기계 신규 주문", ("M3", "33I", "NO"), "yoy3", 40, "S", "mtl_ord"), "m_no_mat": ("물류·운반 장비 신규 주문", ("M3", "33M", "NO"), "yoy3", 40, "S", "mat_ord"),
    "m_no_con": ("건설기계 신규 주문", ("M3", "33C", "NO"), "yoy3", 40, "S", "con_ord"), "m_no_inst": ("계측·제어·의료기기 신규 주문", ("M3", "34K", "NO"), "yoy3", 40, "S", "inst_ord"),
    "m_no_nxa": ("핵심 자본재 신규 주문", ("M3", "NXA", "NO"), "yoy3", 40, "S", "capex_ord"), "m_no_anm": ("비철금속 신규 주문", ("M3", "ANM", "NO"), "yoy3", 40, "S", "nf_ord"),
    "m_no_og": ("유전·광산 기계 신규 주문", ("M3", "33D", "NO"), "yoy3", 40, "S", "og_ord"), "m_no_auto": ("자동차·부품 신규 주문", ("M3", "MVP", "NO"), "yoy3", 40, "S", "auto_ord"),
    "m_vs_batt": ("배터리 출하", ("M3", "35D", "VS"), "yoy3", 40, "S", "batt_ship"), "m_vs_stor": ("저장장치 출하", ("M3", "34B", "VS"), "yoy3", 40, "S", "stor_ship"),
    "m_vs_pharma": ("의약품 출하", ("M3", "25B", "VS"), "yoy3", 40, "S", "pharma_ship"), "m_vs_food": ("식품 출하", ("M3", "11S", "VS"), "yoy3", 40, "S", "food_ship"),
    "m_vs_cms": ("건축자재 출하", ("M3", "CMS", "VS"), "yoy3", 40, "S", "cms_ship"), "m_is_elec": ("전자제품 재고율(재고÷출하)", ("M3", "34S", "IS"), "diff12", 40, "I", "elec_inv"),
    "p_semi": ("반도체 생산자물가", ("BLS", "PCU334413334413"), "yoy", 20, "P", "semi_px"), "p_stor": ("저장장치 생산자물가", ("BLS", "PCU334112334112"), "yoy", 20, "P", "stor_px"),
    "p_trans": ("변압기 생산자물가", ("BLS", "PCU335311335311"), "yoy", 20, "P", "trans_px"), "p_tele": ("전화·통신장비 생산자물가", ("BLS", "PCU334210334210"), "yoy", 20, "P", "tele_px"),
    "p_aero": ("항공우주 생산자물가", ("BLS", "PCU3364--3364--"), "yoy", 20, "P", "aero_px"), "p_pharma": ("의약품 생산자물가", ("BLS", "PCU3254--3254--"), "yoy", 20, "P", "pharma_px"),
    "p_sequip": ("반도체 장비 생산자물가", ("BLS", "PCU333242333242"), "yoy", 20, "P", "sequip_px"), "p_data": ("데이터 처리·호스팅 생산자물가", ("BLS", "PCU518210518210"), "yoy", 20, "P", "data_px"),
    "p_elec": ("전력 생산자물가", ("BLS", "PCU2211--2211--"), "yoy", 20, "P", "elec_px"), "p_crel": ("상업용 건물 임대 물가", ("BLS", "PCU531120531120"), "yoy", 20, "P", "crel_px"),
    "p_rent": ("월세(소비자물가)", ("BLS", "CUSR0000SEHA"), "yoy", 20, "P", "rent_px"), "p_ins": ("자동차보험료(소비자물가)", ("BLS", "CUSR0000SETE"), "yoy", 20, "P", "ins_px"),
    "h_ins": ("보험 고용", ("BLS", "CES5552400001"), "yoy3", 10, "H", "ins_hire"), "h_sec": ("증권 고용", ("BLS", "CES5552300001"), "yoy3", 10, "H", "sec_hire"),
    "h_host": ("데이터 처리·호스팅 고용", ("BLS", "CES5051800001"), "yoy3", 10, "H", "host_hire"), "h_comp": ("컴퓨터 제조 고용", ("BLS", "CES3133410001"), "yoy3", 10, "H", "comp_hire"),
    "h_comm": ("통신장비 제조 고용", ("BLS", "CES3133420001"), "yoy3", 10, "H", "comm_hire"), "h_eleq": ("전기장비 제조 고용", ("BLS", "CES3133500001"), "yoy3", 10, "H", "eleq_hire"),
    "h_pharma": ("의약품 제조 고용", ("BLS", "CES3232540001"), "yoy3", 40, "H", "pharma_hire"), "h_metal": ("금속 광산 고용", ("BLS", "CES1021220001"), "yoy3", 10, "H", "metal_hire"),
    "h_re": ("부동산 고용", ("BLS", "CES5553100001"), "yoy3", 10, "H", "re_hire"),
    "q_soft": ("소프트웨어 회사 매출", ("QSS", "5112T"), Q4, 80, "S", "soft_rev"), "q_host": ("데이터 처리·호스팅 매출", ("QSS", "518T"), Q4, 80, "S", "host_rev"),
    "q_itsvc": ("컴퓨터 시스템 설계 매출", ("QSS", "5415T"), Q4, 80, "S", "itsvc_rev"), "q_ad": ("광고업 매출", ("QSS", "5418T"), Q4, 80, "S", "ad_rev"),
    "q_rnd": ("연구개발 서비스 매출", ("QSS", "5417T"), Q4, 80, "S", "rnd_rev"), "q_health": ("의료·보건 매출", ("QSS", "62A"), Q4, 80, "S", "health_rev"),
    "q_elec": ("전력회사 매출", ("QSS", "2211T"), Q4, 80, "S", "elec_rev"), "q_lease": ("부동산 임대업 매출", ("QSS", "5311T"), Q4, 80, "S", "lease_rev"),
    "q_pay": ("결제·카드망 매출", ("QSS", "5223T"), Q4, 80, "S", "pay_rev"), "q_lend": ("비은행 대출업 매출", ("QSS", "5222T"), Q4, 80, "S", "lend_rev"),
    "q_broker": ("증권 중개 매출", ("QSS", "5231T"), Q4, 80, "S", "broker_rev"), "q_exch": ("거래소 매출", ("QSS", "52321T"), Q4, 80, "S", "broker_rev"), "q_asset": ("자산운용 매출", ("QSS", "5239T"), Q4, 80, "S", "asset_rev"),
    "q_ins": ("보험사 매출", ("QSS", "5241T"), Q4, 80, "S", "ins_rev"), "q_insag": ("보험 대리점 매출", ("QSS", "5242T"), Q4, 80, "S", "ins_rev"),
    "f_roe": ("은행 ROE", ("FDIC", "roe"), D4, 90, "M", "bank_profit"), "f_roa": ("은행 ROA", ("FDIC", "roa"), D4, 90, "M", "bank_profit"), "f_nim": ("은행 순이자마진(NIM)", ("FDIC", "nim"), D4, 90, "M", "bank_margin"),
    "f_nco": ("은행 대손율", ("FDIC", "nco"), D4, 90, "C", "bank_credit"), "f_npl": ("은행 부실채권비율", ("FDIC", "npl"), D4, 90, "C", "bank_credit"),
    "f_trade": ("은행 트레이딩 수익 비중", ("FDIC", "trade_a"), D4, 90, "S", "bank_trade"), "c_roe": ("카드 전문은행 ROE", ("CARD", "roe"), D4, 90, "M", "card_profit"),
    "f_carddel": ("카드 연체율", ("FEDQ", "carddel"), D4, 75, "C", "card_credit"), "f_cardco": ("카드 대손율", ("FEDQ", "cardco"), D4, 75, "C", "card_credit"),
}
XTY2 = {**L1.XTY, "us_emp_autos": ("H", "auto_hire")}           # 기존 지표의 종류·묶음은 앞 연구에서 정한 그대로
MAP = {
    "ai_semi": "us_ip_semi m_no_comp us_c30_dc p_semi -m_is_elec us_emp_semi",
    "semi_equip": "m_no_indm us_c30_mfg us_ip_semi p_sequip us_emp_semi",
    "hbm": "p_semi m_vs_stor p_stor us_ip_semi m_no_comp -m_is_elec",
    "ai_infra": "us_c30_dc m_no_comp us_ip_comp m_no_eleq h_comp",
    "datacenter": "us_c30_dc q_host p_data us_ip_power -x_y10 h_host",
    "optical": "m_no_comm x_ip_comm us_c30_dc p_tele",
    "network": "m_no_comm x_ip_comm us_c30_dc m_no_comp h_comm",
    "bigtech": "us_ret_nonstore q_ad q_host q_soft us_ip_comp us_emp_csd",
    "software": "q_soft q_itsvc x_ip_itequip us_emp_csd",
    "cyber": "us_emp_csd",
    "nuclear": "us_ip_nuclear us_ip_power us_hh m_no_tgp us_emp_power",
    "uranium": "us_ip_nuclear us_ip_power",
    "smr": "us_ip_nuclear m_no_tgp",
    "grid": "us_c30_power m_no_eleq us_ip_eleq p_trans us_c30_dc h_eleq",
    "ess": "m_vs_batt us_c30_power us_ip_eleq us_ip_power",
    "robotics": "m_no_mat m_no_mtl m_no_inst us_ip_bizeq us_jolts_mfg",
    "autonomous": "m_no_auto us_ret_autos us_ip_autos us_emp_autos",
    "space": "m_no_nav x_ip_aero p_aero us_emp_aero",
    "defense": "m_uo_def m_no_def us_ip_def p_aero us_emp_aero",
    "drone": "us_ip_def us_emp_aero",
    "fintech": "q_pay q_lend us_ret_nonstore x_revolving -f_carddel -f_cardco -x_y2",
    "financials": "f_roe f_roa f_nim -f_nco -f_npl x_loans x_curve q_pay -f_carddel -f_cardco q_broker q_exch f_trade q_ins p_ins us_emp_fin",
    "healthcare": "q_health us_ret_health m_vs_pharma us_ip_pharma p_pharma x_emp_health",
    "biotech": "m_vs_pharma us_ip_pharma q_rnd h_pharma -x_y10",
    "obesity": "us_ip_pharma",
    "gold": "x_px_gold us_ip_gold -x_y10 h_metal",
    "silver": "x_px_silver us_ip_gold -x_y10 h_metal",
    "copper": "x_px_copper us_ip_copper m_no_anm m_no_eleq h_metal",
    "critical_min": "us_ip_copper",
    "solar": "us_c30_power us_starts us_permits -x_y10",
    "homebuilder": "us_starts us_permits us_newsales us_c30_res -us_supply -us_forsale -us_mortgage us_emp_resbuild m_vs_cms",
    "reit": "q_lease p_rent p_crel x_cre -x_y10 h_re",
    "smallcap": "us_ip_total us_retail x_ci m_no_nxa -x_y2",
    "discretionary": "us_retail us_ret_nonstore us_ret_autos us_ret_building us_ip_autos x_revolving",
    "staples": "us_ret_food x_ret_general x_ip_food m_vs_food",
    "oil": "us_wti us_hh us_ip_crude us_ip_gas us_crude_prod -us_crude_stk -us_ng_stor x_ip_drill m_no_og us_emp_oilgas",
    "industrials": "m_no_nxa m_no_con us_ip_bizeq us_c30_mfg us_ip_total us_jolts_mfg",
    "utilities": "q_elec us_ip_power p_elec us_c30_power -x_y10 us_emp_power",
}
FINMAP = {   # 금융 네 갈래(따로 보기) — 이름: (연결, 지금 지수, 1995~2004 업종 펀드)
    "은행": ("f_roe f_roa f_nim -f_nco -f_npl x_loans x_curve", ["KBE", "KRE"], ["JPM", "BAC", "WFC", "C"], "FSRBX"),
    "카드·결제": ("q_pay x_revolving us_retail us_ret_nonstore c_roe -f_carddel -f_cardco", [], ["V", "MA", "AXP"], None),
    "보험·증권": ("q_ins q_insag p_ins q_broker q_exch q_asset f_trade h_ins h_sec", ["KIE", "IAI"], ["TRV", "ALL", "PGR", "MET", "AIG", "GS", "MS", "SCHW"], "FSPCX+FSLBX"),
    "핀테크": (MAP["fintech"], ["FINX"], ["PYPL", "XYZ", "SOFI", "AFRM"], None),
}
OLD = {"ai_semi": "FSELX", "ai_infra": "FDCPX", "bigtech": "FSPTX", "software": "FSCSX", "autonomous": "FSAVX", "defense": "FSDAX", "healthcare": "FSPHX", "biotech": "FBIOX",
       "gold": "FSAGX", "homebuilder": "FSHOX", "reit": "FRESX", "smallcap": "NAESX", "discretionary": "FSCPX", "staples": "FDFAX", "oil": "FSENX", "utilities": "FSUTX",
       "financials": "FIDSX", "industrials": "XLI"}                          # 1995~2004에 실제로 살 수 있던 업종 펀드(배당 포함 가격)
PER = {"새 구간": ("1995-01-01", "2004-12-31"), "참고 A": ("2005-01-01", "2016-05-31"), "참고 B": ("2016-06-01", "2026-11-30")}
HS2 = (20, 60)


def meta(i):
    """지표의 (이름, 종류, 묶음, 발표 지연일)."""
    if i in N2:
        n, _, _, lag, k, c = N2[i]
        return n, k, c, lag
    r = next((r for r in L1.REG0 if r["id"] == i), None) or next(r for r in L1.XIND if r["id"] == i)
    return r["name"], *XTY2[i], r["lag"]


def parse(line):
    return [(t.lstrip("-"), -1 if t[0] == "-" else 1) for t in line.split()]


def capshare(w, cap):
    """묶음 비중. 한 묶음이 상한을 넘으면 상한에 묶고 나머지에 비례해 나눈다."""
    s = np.array(w, float) / sum(w)
    fix = np.zeros(len(s), bool)
    while (s > cap + 1e-12).any() and not fix.all():
        fix |= s > cap - 1e-12
        s[fix] = cap
        r = ~fix
        if r.any():
            s[r] = s[r] / s[r].sum() * (1 - cap * fix.sum())
    return s


def score(line, val, cap=CAP, thr=THR, tw=TW):
    """val: {지표: (관측월, z)} — 그날 이미 발표된 값만 들어 있다."""
    cl = {}
    for i, sg in parse(line):
        if i in val:
            _, k, c, _ = meta(i)
            cl.setdefault(c, {"k": k, "z": [], "i": []})
            cl[c]["z"].append(sg * float(np.clip(val[i][1], -CLIP, CLIP)))
            cl[c]["i"].append(i)
    kinds = {v["k"] for v in cl.values()}
    out = {"n": sum(len(v["i"]) for v in cl.values()), "ncl": len(cl), "ok": len(cl) >= NEED and len(kinds) >= 2}
    if not cl:
        return out
    cs = list(cl)
    z = np.array([np.mean(cl[c]["z"]) for c in cs])
    sh = capshare([tw[cl[c]["k"]] for c in cs], max(cap, 1 / len(cs)))
    dr = np.where(z >= thr, 1, np.where(z <= -thr, -1, 0))
    out.update(N1=float(sh @ z), N2=float(sh @ dr) + 1e-3 * float(sh @ z), net=float(sh @ dr),
               cl=[[c, cl[c]["k"], rnd(float(a), 3), rnd(float(b), 2), int(e), cl[c]["i"]] for c, a, b, e in zip(cs, sh, z, dr)])
    return out


def collect2(synth, today, tmp):
    prod, raw, extra, xr = L1.collect(synth, today, tmp)
    X, y = {}, int(today[:4])
    if synth:
        r = np.random.default_rng(11)
        for i, (_, src, tf, *_r) in N2.items():
            ix = pd.date_range("1990-03-01", today, freq="QS-MAR" if tf in (Q4, D4) else "MS")
            X[i] = pd.Series(100 * np.exp(np.cumsum(r.normal(.002, .01, len(ix)))), index=ix)
        for r_ in L1.XIND:
            ix = pd.date_range("1990-01-01", today, freq="MS")
            xr[r_["id"]] = pd.Series(100 * np.exp(np.cumsum(r.normal(.002, .01, len(ix)))), index=ix)
        for i in raw:
            if hasattr(raw[i], "index") and len(raw[i]):
                ix = pd.date_range("1990-01-01", raw[i].index[0] - pd.Timedelta(days=1), freq="MS")
                raw[i] = pd.concat([pd.Series(float(raw[i].iloc[0]) * np.exp(np.cumsum(r.normal(0, .01, len(ix)))[::-1]), index=ix), raw[i]])
        return prod, raw, extra, xr, X

    def put(s, new):
        return new if s is None else s.combine_first(new).sort_index()
    ids = [v[1][1] for v in N2.values() if v[1][0] == "BLS"]
    old = [s for s in list(ED.BLS.values()) + list(L1.XBLS.values())]
    B = {}
    for grp, wins in ((ids[:25], [(1990, 1999), (2000, 2009), (2010, 2019), (2020, y)]), (ids[25:], [(1990, 1999), (2000, 2009), (2010, 2019), (2020, y)]), (old, [(1990, 1999), (2000, 2007)])):
        for a, b in wins if grp else []:
            try:
                for k, s in ES.bls_v1(grp, a, b)[0].items():
                    B[k] = put(B.get(k), s)
            except Exception as e:
                log("  고용·물가 실패", a, type(e).__name__, str(e)[:160])
    for i, sid in ED.BLS.items():
        if i in raw and sid in B:
            raw[i] = put(raw[i], B[sid])
    if "x_emp_health" in xr:
        xr["x_emp_health"] = put(xr["x_emp_health"], B.get("CES6562000101", pd.Series(dtype=float)))
    try:
        r = ES.census_mrts(years=40)
        for k, i in (("total", "us_retail_nom"), ("nonstore", "us_ret_nonstore"), ("food_bev", "us_ret_food"), ("health", "us_ret_health"), ("autos", "us_ret_autos"), ("building", "us_ret_building")):
            raw[i] = put(raw.get(i), r[k])
        xr["x_ret_general"] = r["general"]
    except Exception as e:
        log("  소매 과거 실패", type(e).__name__, str(e)[:160])
    Z_ = {}
    for code in ("M3", "QSS"):
        try:
            Z_[code] = census_zip(code)[2]
        except Exception as e:
            log(" ", code, "실패", type(e).__name__, str(e)[:160])
    q2d = lambda q: pd.Timestamp(int(q[:4]), int(q[5]) * 3, 1)
    qs = lambda d, f: pd.Series({q2d(q): f(v) for q, v in d.items() if f(v) is not None}, dtype=float).sort_index()
    F = {}
    try:
        for tag, flt in (("FDIC", ""), ("CARD", "SPECGRP:3 AND ")):
            rows = FI.fdic_rows(flt, "19920930")
            R = FI.ratios(rows)
            A = {FI.qname(k): v.get("sum_ASSET") for k, v in rows.items()}
            for q, v in R.items():                                   # 트레이딩 수익은 자산 대비 비율로(은행 전체 크기 증가를 뺀다)
                v["trade_a"] = v["trade"] / (A[q] / 1e6) * 400 if v.get("trade") is not None and A.get(q) else None
            F[tag] = {k: qs(R, lambda v, k=k: v.get(k)) for k in ("roe", "roa", "nim", "nco", "npl", "trade_a")}
    except Exception as e:
        log("  FDIC 실패", type(e).__name__, str(e)[:160])
    try:
        F["FEDQ"] = {k: qs(v, lambda x: x) for k, v in FI.fed_series(FI.http(FI.FED, timeout=180)).items()}
    except Exception as e:
        log("  카드 연체 실패", type(e).__name__, str(e)[:160])
    for i, (_, src, *_r) in N2.items():
        s = None
        if src[0] == "BLS":
            s = B.get(src[1])
        elif src[0] == "M3" and "M3" in Z_:
            M = Z_["M3"]
            s = (M[(src[1], "TI", "1")] / M[(src[1], "VS", "1")]).dropna() if src[2] == "IS" else M.get((src[1], src[2], "1"))
        elif src[0] == "QSS" and "QSS" in Z_:
            s = Z_["QSS"].get((src[1], "QREV", "0"))
        elif src[0] in F:
            s = F[src[0]].get(src[1])
        if s is None or not len(s):
            log("  없음:", i)
        else:
            X[i] = s
    return prod, raw, extra, xr, X


def rzq(x):
    """분기 자료용 이동 z — 최근 20분기(5년), 12분기가 쌓인 뒤부터. 운영 rz와 같은 방식(중앙값·MAD)."""
    return ED.rz(x, win=20, minn=12)


def z2(X):
    Z = {}
    for i, s in X.items():
        tf = N2[i][2]
        if tf in (Q4, D4):
            p = s.copy()
            p.index = p.index.to_period("Q")
            p = p.reindex(pd.period_range(p.index[0], p.index[-1], freq="Q"))
            t = (p / p.shift(4) - 1) * 100 if tf == Q4 else p - p.shift(4)
            t.index = [pd.Timestamp(q.year, q.quarter * 3, 1) for q in t.index]
            z = rzq(t.dropna()).dropna()
        else:
            z = ED.rz(ED.transform(ED.to_monthly(s), tf)).dropna()
        if len(z):
            Z[i] = z
    return Z


def values(Z, ids, d):
    out = {}
    for i in ids:
        if i in Z:
            m, z = ED.avail(Z[i], meta(i)[3], d)
            if z is not None and (d - m).days <= STALE:
                out[i] = (m, z)
    return out


def evals(sig, fwd):
    r = ED.eval_signal(sig, fwd)
    al = [f for d in sig for k, f in fwd.get(d, {}).items() if k in sig[d]]
    r["base"] = rnd(np.mean(np.array(al) > 0) * 100, 1) if al else None
    r["nth"] = rnd(np.mean([sum(k in fwd[d] for k in sig[d]) for d in sig if d in fwd and fwd[d]]), 1) if al else None
    net, prev = [], None                                       # 달마다 TOP5가 비용을 빼고도 전체 평균을 이겼나
    for d in sorted(sig):
        ks = [k for k in sig[d] if k in fwd.get(d, {})]
        if len(ks) < 12:
            continue
        top = sorted(ks, key=lambda k: -sig[d][k])[:5]
        c = len(set(top) - set(prev)) / 5 if prev else 1
        net.append(np.mean([fwd[d][k] for k in top]) - np.mean([fwd[d][k] for k in ks]) - c * .2)
        prev = top
    if net:
        h = len(net) // 2
        r.update(win=rnd(np.mean(np.array(net) > 0) * 100, 1), net_h1=rnd(np.mean(net[:h]), 2), net_h2=rnd(np.mean(net[h:]), 2))
    return r


def cor(x, y):
    j = pd.concat([x, y], axis=1).dropna()
    return [rnd(sst.spearmanr(j.iloc[:, 0], j.iloc[:, 1])[0], 2), len(j)] if len(j) >= 24 else [None, len(j)]


def main(synth, reps):
    tmp = tempfile.mkdtemp(prefix="escore2")
    os.makedirs(os.path.join(tmp, "economic_history"), exist_ok=True)
    asof, sess = ED.last_complete_session(ED.nyse_cal())
    today = str(ED.now_et().date())
    keys = [t["key"] for t in ED.THEMES]
    ids = sorted({i for l in list(MAP.values()) + [f[0] for f in FINMAP.values()] for i, _ in parse(l)})
    for i in ids:
        meta(i)
    for l in MAP.values():                                      # 한 묶음에는 한 종류만
        k = {}
        for i, _ in parse(l):
            assert k.setdefault(meta(i)[2], meta(i)[1]) == meta(i)[1], i
    log(f"기준일 {asof.date()} · 테마 {len(keys)} · 연결 {len(MAP)} · 지표 {len(ids)}")
    prod, raw, extra, xr, X = collect2(synth, today, tmp)
    tick = sorted({t for k in keys for t in ED.TH[k]["etf"] + ED.TH[k]["stocks"]} | {t for f in FINMAP.values() for t in f[1] + f[2] + (f[3].split("+") if f[3] else [])}
                  | set(OLD.values()) | set(L1.XPX.values()) | {"SPY"})
    ss = pd.bdate_range("1994-01-03", asof) if synth else sess
    C = ED.closes(OX.fetch_prices(tick, "1994-01-03", synthetic=synth, sess=ss)).loc[:asof]
    log(f"가격 {C.shape[1]}/{len(tick)} · {C.index[0].date()}~{C.index[-1].date()} · 없음 {[t for t in tick if t not in C]}")
    Z = {**L1.zset(raw, extra, today, tmp, synth), **L1.xz(xr, C, today), **z2(X)}
    log("지표 시작월:", " ".join(f"{k}:{v.index[0]:%y%m}" for k, v in sorted(Z.items())), "· 없음", [i for i in ids if i not in Z])
    spy = C["SPY"].dropna()
    me = [g.index[-1] for _, g in spy.groupby(spy.index.to_period("M"))]
    dts = {p: [d for d in me if pd.Timestamp(a) <= d <= pd.Timestamp(b)] for p, (a, b) in PER.items()}
    alld = sum(dts.values(), []) + [asof]
    V = {d: values(Z, ids, d) for d in alld}
    M0 = L1.scores(alld, Z, L1.REG0, keys)
    SC = {d: {k: score(l, V[d]) for k, l in MAP.items()} for d in alld}
    bad = 0                                                      # 미래 자료 시험: 그날 뒤 자료를 지워도 그날 점수가 같아야 한다
    for d in (dts["새 구간"][40], dts["참고 A"][60], dts["참고 B"][-6]):
        cut = {k: v[v.index <= d] for k, v in Z.items()}
        t, m = {k: score(l, values(cut, ids, d)) for k, l in MAP.items()}, L1.scores([d], cut, L1.REG0, keys)[d]
        bad += sum(abs(t[k].get("N1", 0) - SC[d][k].get("N1", 0)) > 1e-9 for k in MAP) + sum(abs(m[k]["z"] - M0[d][k]["z"]) > 1e-9 for k in M0[d])
    log("미래 자료 시험 어긋남:", bad)
    SIG = {"M0": {d: {k: v["z"] for k, v in M0[d].items()} for d in alld}}
    for n in ("N1", "N2"):
        SIG[n] = {d: {k: v[n] for k, v in SC[d].items() if v["ok"]} for d in alld}
    for vn, kw in VAR.items():
        sv = {d: {k: score(l, V[d], **kw) for k, l in MAP.items()} for d in alld}
        for n in ("N1", "N2"):
            if (vn[:3] == "thr") == (n == "N2") or vn[:3] != "thr":
                SIG[f"{n}_{vn}"] = {d: {k: v[n] for k, v in sv[d].items() if v["ok"]} for d in alld}
    # 구간별 가격 지수: 새 구간=그때 있던 업종 펀드 · 참고 A=가장 오래된 ETF · 참고 B=운영 방식(ED.theme_index)
    U = {"새 구간": {k: C[t].dropna().loc[:PER["새 구간"][1]] for k, t in OLD.items() if t in C}, "참고 A": {}, "참고 B": {}}
    for k in keys:
        c = [e for e in ED.TH[k]["etf"] if e in C]
        if c:
            U["참고 A"][k] = C[min(c, key=lambda e: C[e].first_valid_index())].dropna()
        s, _ = ED.theme_index(C, k)
        if s is not None:
            U["참고 B"][k] = s.dropna()
    res = {"asof": str(asof.date()), "bad": bad, "per": {}, "ver": {}}
    FW = {}
    for p, ds in dts.items():
        b = spy.loc[:PER[p][1]] if p == "새 구간" else spy          # 새 구간은 수익률도 2004년 안에서 끝난다
        FW[p] = {h: {d: r for d, r in ED.fwd_excess(U[p], b, ds, h).items() if r} for h in HS2}
        R = res["per"][p] = {"dates": [str(ds[0].date()), str(ds[-1].date()), len(ds)], "themes": sorted(U[p]), "own": {}, "same": {}, "pair": {}, "shuf": {}, "var": {}}
        for h in HS2:
            f = FW[p][h]
            for m in ("M0", "N1", "N2"):
                R["own"][f"{m}@{h}"] = evals({d: SIG[m][d] for d in ds}, f)
            com = {d: [k for k in SIG["M0"][d] if k in SIG["N1"][d]] for d in ds}
            S_ = {m: {d: {k: SIG[m][d][k] for k in com[d]} for d in ds} for m in ("M0", "N1", "N2")}
            for m in S_:
                R["same"][f"{m}@{h}"] = evals(S_[m], f)
                R["shuf"][f"{m}@{h}"] = L1.shuffle_p(S_[m], f, reps)
                if m != "M0":
                    R["pair"][f"{m}@{h}"] = L1.paired(S_[m], S_["M0"], f, h)
            for m in SIG:
                if "_" in m:
                    e = ED.eval_signal({d: SIG[m][d] for d in ds}, f)
                    R["var"][f"{m}@{h}"] = [e.get("ic"), e.get("p"), e.get("top5_net")]
    # 판정(사전 등록 §6) — 새 구간만 쓴다
    R = res["per"]["새 구간"]
    ks = [f"{m}@{h}" for m in ("N1", "N2") for h in HS2]
    q = dict(zip(ks, OX.bh([R["same"][k].get("p", 1) if R["same"][k].get("p") is not None else 1 for k in ks])))
    for k in ks:
        a, b, h = R["same"][k], R["pair"][k], k.split("@")[1]
        m0, pos = R["same"][f"M0@{h}"], lambda x: x is not None and x > 0
        c = {"자체": bool(pos(a.get("ic")) and q[k] < .10 and a["n"] >= 50 and pos(a.get("ic_h1")) and pos(a.get("ic_h2"))),
             "기존보다": bool(pos(b.get("ic")) and (b.get("ic_p") or 1) < .10),
             "비용 뒤 TOP5": bool(pos(a.get("top5_net")) and a["top5_net"] > (m0.get("top5_net") or 0)),
             "섞기": bool(((R["shuf"][k] or {}).get("p") or 1) < .10),
             "민감도": all(pos(v[0]) for n, v in R["var"].items() if n.startswith(k.split("@")[0] + "_") and n.endswith("@" + h))}
        res["ver"][k] = {**c, "q": rnd(q[k], 3), "통과": all(c.values())}
    # 상태(좋아짐/보통/나빠짐)별 이후 성적 · 극단값 · 금융 네 갈래
    st = lambda v: "좋아짐" if v >= 1 / 3 else "나빠짐" if v <= -1 / 3 else "보통"
    P = lambda z: rnd(float(sst.norm.cdf(z)) * 100, 1)
    for p, ds in dts.items():
        g, ext = {}, {"M0": [0, 0], "N1": [0, 0]}
        for d in ds:
            for k, v in SC[d].items():
                f = FW[p][60].get(d, {}).get(k)
                if v["ok"] and f is not None:
                    g.setdefault(st(v["net"]), []).append(f)
                if v["ok"]:
                    ext["N1"][0] += 1
                    ext["N1"][1] += not 5 < P(v["N1"]) < 95
            for k, v in M0[d].items():
                ext["M0"][0] += 1
                ext["M0"][1] += not 5 < P(v["z"]) < 95
        res["per"][p]["state60"] = {k: [len(v), rnd(np.mean(v), 2), rnd(np.mean(np.array(v) > 0) * 100, 1)] for k, v in g.items()}
        res["per"][p]["extreme"] = {k: [n, rnd(x / n * 100, 1) if n else None] for k, (n, x) in ext.items()}
    res["fin"] = {}
    for g, (l, e, s_, old) in FINMAP.items():
        r = res["fin"][g] = {"now": score(l, V[asof])}
        ix = ED._index(C, e, s_)[0] if g != "보험·증권" else (lambda R_: (1 + R_.mean(axis=1).fillna(0)).cumprod())(pd.concat([C[t].dropna().pct_change() for t in e if t in C], axis=1))
        for p, ds in dts.items():
            if p == "새 구간":
                w = [C[t].dropna().pct_change() for t in (old.split("+") if old else []) if t in C]
                sx = (1 + pd.concat(w, axis=1).mean(axis=1).fillna(0)).cumprod().loc[:PER[p][1]] if w else None
            else:
                sx = ix
            if sx is None:
                r[p] = None
                continue
            fx = {h: ED.fwd_excess({"g": sx.dropna()}, spy.loc[:PER[p][1]] if p == "새 구간" else spy, ds, h) for h in HS2}
            sg = pd.Series({d: v["N1"] for d in ds for v in [score(l, V[d])] if v["ok"]}, dtype=float)
            m0 = pd.Series({d: M0[d]["fintech" if g == "핀테크" else "financials"]["z"] for d in ds if ("fintech" if g == "핀테크" else "financials") in M0[d]}, dtype=float)
            r[p] = {str(h): {"new": cor(sg, pd.Series({d: v.get("g", np.nan) for d, v in fx[h].items()}, dtype=float)), "old": cor(m0, pd.Series({d: v.get("g", np.nan) for d, v in fx[h].items()}, dtype=float))} for h in HS2}
    # 지금 상태 — 전체 테마
    ob = lambda i: V[asof][i][0].strftime("%Y-%m")
    now = {}
    for k in keys:
        v, a = SC[asof].get(k) or {"n": 0, "ncl": 0, "ok": False}, M0[asof].get(k)
        lnk = parse(MAP.get(k, ""))
        now[k] = {"name": ED.TH[k]["name"], "M0": P(a["z"]) if a else None, "m0n": a["n"] if a else 0, "ok": v["ok"], "ncl": v["ncl"], "n": v["n"], "link": len(lnk), "links": len({meta(i)[2] for i, _ in lnk}),
                  "N1": P(v["N1"]) if v["ok"] else None, "net": rnd(v["net"], 3) if v["ok"] else None, "state": st(v["net"]) if v["ok"] else None,
                  "cl": [[KN[c[1]], c[2], c[3], c[4], [[meta(i)[0], rnd(V[asof][i][1], 2), dict(lnk)[i], ob(i)] for i in c[5]]] for c in v.get("cl", [])],
                  "lack": [meta(i)[0] for i, _ in lnk if i not in V[asof]]}
        # 묶음끼리 얼마나 겹치나: 참고 B 기간 묶음 z의 평균 상관
        if v["ok"]:
            H = pd.DataFrame([{c[0]: c[3] for c in SC[d][k].get("cl", [])} for d in dts["참고 B"]], dtype=float).dropna(axis=1, thresh=60)
            cc = H.corr().values if H.shape[1] > 1 else np.array([[1.0]])
            now[k]["avgcorr"] = rnd(float(np.nanmean(cc[np.triu_indices(len(cc), 1)])), 2) if len(cc) > 1 else None
    res["now"] = now
    for p, R in res["per"].items():
        log(f"\n■ {p} {R['dates']} 테마 {len(R['themes'])}")
        for h in HS2:
            for m in ("M0", "N1", "N2"):
                a = R["same"][f"{m}@{h}"]
                log(f"  {h}일 {m} 같은 테마 n{a['n']} 테마{a.get('nth')} IC {a.get('ic')} ({a.get('ic_h1')}/{a.get('ic_h2')}) p {a.get('p')} TOP5순 {a.get('top5_net')} ({a.get('net_h1')}/{a.get('net_h2')}) 이긴달 {a.get('win')} 적중 {a.get('hit5')} 기준 {a.get('base')} 섞기 {(R['shuf'][f'{m}@{h}'] or {}).get('p')}")
            for m in ("N1", "N2"):
                b = R["pair"][f"{m}@{h}"]
                log(f"  {h}일 {m}−M0 IC {b.get('ic')} p {b.get('ic_p')} ({b.get('ic_h1')}/{b.get('ic_h2')}) TOP5 {b.get('top5')} p {b.get('top5_p')} · 자기 후보군 IC {R['own'][f'{m}@{h}'].get('ic')} 적중 {R['own'][f'{m}@{h}'].get('hit5')}")
        log("  상태별 60일:", R["state60"], "극단:", R["extreme"])
    log("\n판정:", res["ver"])
    for k, v in sorted(now.items(), key=lambda x: -(x[1]["M0"] or -1)):
        log(f"  {v['name']} 기존 {v['M0']}({v['m0n']}) → {v['state'] or '신뢰도 부족'} N1 {v['N1']} net {v['net']} 묶음 {v['ncl']}/{v['links']} 지표 {v['n']}/{v['link']} 상관 {v.get('avgcorr')}")
    for g, r in res["fin"].items():
        log("  금융", g, st(r["now"]["net"]) if r["now"]["ok"] else "부족", rnd(r["now"].get("net"), 2), {p: r[p] for p in dts})
    L1.dump("RES2", res)


def rng(s):
    s = s.dropna()
    return f"{s.index[0]:%Y-%m}~{s.index[-1]:%Y-%m} {len(s)}" if len(s) else "없음"


def probe(only=""):
    for code in (only.split(",") if only else ("QSS", "M3")):
        try:
            cat, typ, S = census_zip(code)
            log(f"== {code} 자료종류", [v for v in typ.values()], "계열", len(S))
            for c, n in cat.values():
                g = {}
                for (cc, t, a), s in S.items():
                    if cc == c:
                        g[f"{t}{a}"] = f"{s.index[0]:%y%m}-{s.index[-1]:%y%m}"
                keep = {k: v for k, v in g.items() if k[:-1] in ("QREV", "NO", "VS", "UO", "TI")}
                if keep:
                    log("  ", code, c, "|", n[:70], "|", " ".join(f"{k}:{v}" for k, v in sorted(keep.items())))
        except Exception as e:
            log(code, "실패", type(e).__name__, str(e)[:200])
    if only:
        return
    for nm, ids in (("BLS", BLS_TRY), ("PPI", BLS_PPI)):
        got = {}
        for a, b in ((1990, 1999), (2000, 2009), (2017, 2026)):
            try:
                r, msg = ES.bls_v1(list(ids), a, b)
                for k, s in r.items():
                    got[k] = s.combine_first(got[k]) if k in got else s
            except Exception as e:
                log(nm, a, "실패", type(e).__name__, str(e)[:160])
        for k, n in ids.items():
            log("  ", nm, k, n, rng(got[k]) if k in got else "없음")
    for k in ("wti", "henry_hub", "crude_stocks", "crude_prod", "ng_storage"):
        try:
            log("  EIA", k, rng(ES.eia_series(k)))
        except Exception as e:
            log("  EIA", k, type(e).__name__)
    try:
        ser, _ = ES.census_c30()
        log("  건설지출", {k: rng(v) for k, v in ser.items()})
        r = ES.census_mrts(years=40)
        log("  소매", {k: rng(v) for k, v in r.items()})
        log("  모기지", rng(ES.freddie_pmms()))
        fed = FI.fed_series(FI.http(FI.FED, timeout=180))
        log("  연준 카드", {k: (min(v), max(v), len(v)) for k, v in fed.items()})
        for rel in L1.DDPS:
            log("  ", rel, {k: rng(v) for k, v in L1.ddp(rel, [c for r, c in L1.XSRC.values() if r == rel]).items()})
    except Exception as e:
        log("  실패", type(e).__name__, str(e)[:200])
    px = OX.fetch_prices(FUNDS, "1990-01-01")
    for t in FUNDS:                      # 가격은 시작일·개수만 적는다(값·수익률은 찍지 않는다)
        s = px[t]["Close"].dropna() if t in px else None
        log("  가격", t, f"{s.index[0].date()}~{s.index[-1].date()} {len(s)} · 1995~2004 {int(((s.index >= '1995') & (s.index < '2005')).sum())}일" if s is not None else "없음")


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--probe", nargs="?", const="", default=None, help="자료 시작일만 확인. 값을 주면 그 인구조사국 자료만(예: M3)")
    ap.add_argument("--synthetic", action="store_true")
    ap.add_argument("--reps", type=int, default=500)
    a = ap.parse_args()
    if a.probe is not None:
        probe(a.probe)
    else:
        main(a.synthetic, a.reps)
