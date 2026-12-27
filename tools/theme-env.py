#!/usr/bin/env python3
"""테마별 경제 환경 — 공식 통계로 테마마다 '개선·평소 수준·악화·자료 부족'을 정한다(backtest/theme_env.json).

  python tools/theme-env.py --gate                             # 새로 받을 것·다시 계산할 것이 있는지만(표준 라이브러리만)
  python tools/theme-env.py --out backtest/theme_env.json      # 필요한 자료만 받아 계산해 저장
  python tools/theme-env.py --selftest                         # 가짜 자료로 규칙 검사(외부 요청 없음)

- 표시 자료다(원장 아님). 어떤 순위·점수·신호 산식도 이 파일을 읽지 않는다. 0~100점은 만들지 않는다.
- 같은 자료를 두 번 받지 않는다.
  · 이미 모으는 지표: alternative_data.json(실물경제) · theme_side.json(같은 실행이 받은 파일에서 더 꺼낸 값) · liquidity.json(은행 대출) · fin_industry.json(금융·서비스 매출)
  · 여기서만 받는 자료: 공장 주문(M3) · 고용·물가(BLS) · 은행 대출 종류·국채 금리·소비자신용(연준)
  · 다음 발표가 나올 때가 된 자료만 받는다. 못 받으면 이전 값을 그대로 쓰고, 너무 오래되면 뺀다.
- 규칙(docs/2026-12-26-econ-score-v2-prereg.md §3 그대로)
  · 값 → 1년 전과 비교 → 자기 최근 5년과 견준 정도(z) → 비슷한 지표끼리 한 묶음 → 묶음마다 좋은 쪽·나쁜 쪽·평소
  · 근거 묶음이 3개보다 적거나 종류가 한 가지뿐이면 '자료 부족'. 중립이나 악화로 바꾸지 않는다.
  · 과거 시험에서 이 구분은 뒤 60일 주가를 가려내지 못했다 → 주가 예측으로 쓰지 않는다.
"""
import argparse, calendar, csv, datetime as dt, html, importlib.util, io, json, os, re, sys, zipfile

HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.dirname(HERE)
VER = "2026-12-27 v3"
TW = {"S": 1.0, "P": 1.0, "M": 1.0, "V": 0.7, "C": 0.7, "I": 0.5, "R": 0.5, "H": 0.3}      # 자료 종류별 비중(테마마다 정하지 않는다)
CAP, CLIP, THR, NEED, STALE = 0.40, 2.0, 0.5, 3, 400
LATE = 100                      # 다음 값이 예정보다 이만큼(일) 넘게 늦으면 그 지표는 뺀다
KEEP = ("alternative_data.json", "theme_side.json", "liquidity.json", "fin_industry.json")

# 출처: (기관, 영어, 자료, 영어, 발표 주기, 영어, 주소, 무료 이용 한도, 영어)
SRC = {
    "m3": ("미국 인구조사국", "US Census Bureau", "공장 주문·출하·재고(M3)", "Factory orders and shipments (M3)", "매달, 약 5주 뒤", "Monthly, about 5 weeks later", "https://www.census.gov/manufacturing/m3/", "무료, 키 없음", "Free, no key"),
    "bls": ("미국 노동통계국", "US Bureau of Labor Statistics", "고용·생산자물가·소비자물가", "Jobs, producer and consumer prices", "매달, 1~3주 뒤", "Monthly, 1 to 3 weeks later", "https://www.bls.gov/developers/", "무료, 키 없이 하루 25번(여기서는 하루 1번 이하)", "Free, 25 calls a day without a key (we use 1 at most)"),
    "h8": ("미국 연준", "Federal Reserve", "은행 대출(H.8)", "Bank loans (H.8)", "매주 금요일", "Weekly, Friday", "https://www.federalreserve.gov/releases/h8/", "무료, 키 없음", "Free, no key"),
    "h15": ("미국 연준", "Federal Reserve", "국채 금리(H.15)", "Treasury yields (H.15)", "매 영업일", "Every business day", "https://www.federalreserve.gov/releases/h15/", "무료, 키 없음", "Free, no key"),
    "g19": ("미국 연준", "Federal Reserve", "소비자신용(G.19)", "Consumer credit (G.19)", "매달, 약 5주 뒤", "Monthly, about 5 weeks later", "https://www.federalreserve.gov/releases/g19/", "무료, 키 없음", "Free, no key"),
    "g17": ("미국 연준", "Federal Reserve", "산업생산(G.17)", "Industrial production (G.17)", "매달 중순", "Monthly, mid-month", "https://www.federalreserve.gov/releases/g17/", "무료, 키 없음", "Free, no key"),
    "chg": ("미국 연준", "Federal Reserve", "대출 연체·대손율", "Loan delinquency and charge-offs", "분기, 약 7~10주 뒤", "Quarterly, 7 to 10 weeks later", "https://www.federalreserve.gov/releases/chargeoff/", "무료, 키 없음", "Free, no key"),
    "fdic": ("미국 예금보험공사", "FDIC", "은행 분기 실적", "Bank quarterly results", "분기, 약 8주 뒤", "Quarterly, about 8 weeks later", "https://banks.data.fdic.gov/", "무료, 키 없음", "Free, no key"),
    "qss": ("미국 인구조사국", "US Census Bureau", "서비스업 분기 매출(QSS)", "Quarterly services revenue (QSS)", "분기, 약 10주 뒤", "Quarterly, about 10 weeks later", "https://www.census.gov/services/qss/", "무료, 키 없음", "Free, no key"),
    "cen": ("미국 인구조사국", "US Census Bureau", "소매판매·주택·건설지출", "Retail sales, housing, construction", "매달, 2~5주 뒤", "Monthly, 2 to 5 weeks later", "https://www.census.gov/economic-indicators/", "무료, 키 없음", "Free, no key"),
    "eia": ("미국 에너지정보청", "US EIA", "원유·가스 재고와 가격", "Oil and gas stocks and prices", "매주", "Weekly", "https://www.eia.gov/", "무료, 키 없음", "Free, no key"),
    "fre": ("프레디맥", "Freddie Mac", "30년 주택담보대출 금리", "30-year mortgage rate", "매주 목요일", "Weekly, Thursday", "https://www.freddiemac.com/pmms", "무료, 키 없음", "Free, no key"),
    "px": ("야후 파이낸스", "Yahoo Finance", "금·은·구리 선물 가격", "Gold, silver and copper futures", "매 거래일", "Every trading day", "https://finance.yahoo.com/", "공식 통계가 아닌 시장 가격", "Market price, not an official statistic"),
}
# 지표: 이름, 영어, 종류, 묶음, 발표 지연일, 변환, 출처, 받는 곳(None이면 이미 모으는 자료)
#   종류 S 매출·주문 P 가격 M 수익성 V 생산 C 연체·부실 I 재고 R 금리 H 고용
N = {
    "m_no_comp": ("컴퓨터 신규 주문", "New computer orders", "S", "comp_ord", 40, "yoy3", "m3", ("CRP", "NO")),
    "m_no_comm": ("통신장비 신규 주문", "New telecom equipment orders", "S", "comm_ord", 40, "yoy3", "m3", ("34D", "NO")),
    "m_no_eleq": ("전기장비 신규 주문", "New electrical equipment orders", "S", "eleq_ord", 40, "yoy3", "m3", ("35C", "NO")),
    "m_no_tgp": ("터빈·발전기 신규 주문", "New turbine and generator orders", "S", "turb_ord", 40, "yoy3", "m3", ("TGP", "NO")),
    "m_no_def": ("방산 장비 신규 주문", "New defense equipment orders", "S", "def_ord", 40, "yoy3", "m3", ("DEF", "NO")),
    "m_uo_def": ("방산 장비 수주잔고", "Defense order backlog", "S", "def_ord", 40, "yoy3", "m3", ("DEF", "UO")),
    "m_no_nav": ("군용 탐지·항법 장비 신규 주문", "New military navigation orders", "S", "nav_ord", 40, "yoy3", "m3", ("34J", "NO")),
    "m_no_indm": ("산업용 기계 신규 주문(반도체 장비 포함)", "New industrial machinery orders (incl. chip tools)", "S", "indm_ord", 40, "yoy3", "m3", ("33E", "NO")),
    "m_no_mtl": ("금속가공 기계 신규 주문", "New metalworking machinery orders", "S", "mtl_ord", 40, "yoy3", "m3", ("33I", "NO")),
    "m_no_mat": ("물류·운반 장비 신규 주문", "New material-handling orders", "S", "mat_ord", 40, "yoy3", "m3", ("33M", "NO")),
    "m_no_con": ("건설기계 신규 주문", "New construction machinery orders", "S", "con_ord", 40, "yoy3", "m3", ("33C", "NO")),
    "m_no_inst": ("계측·제어·의료기기 신규 주문", "New instrument and medical device orders", "S", "inst_ord", 40, "yoy3", "m3", ("34K", "NO")),
    "m_no_nxa": ("기업 설비 신규 주문", "New core capital goods orders", "S", "capex_ord", 40, "yoy3", "m3", ("NXA", "NO")),
    "m_no_anm": ("비철금속 신규 주문", "New nonferrous metal orders", "S", "nf_ord", 40, "yoy3", "m3", ("ANM", "NO")),
    "m_no_og": ("유전·광산 기계 신규 주문", "New oilfield and mining machinery orders", "S", "og_ord", 40, "yoy3", "m3", ("33D", "NO")),
    "m_no_auto": ("자동차·부품 신규 주문", "New auto and parts orders", "S", "auto_ord", 40, "yoy3", "m3", ("MVP", "NO")),
    "m_vs_batt": ("배터리 출하", "Battery shipments", "S", "batt_ship", 40, "yoy3", "m3", ("35D", "VS")),
    "m_vs_stor": ("저장장치 출하", "Data storage shipments", "S", "stor_ship", 40, "yoy3", "m3", ("34B", "VS")),
    "m_vs_pharma": ("의약품 출하", "Drug shipments", "S", "pharma_ship", 40, "yoy3", "m3", ("25B", "VS")),
    "m_vs_food": ("식품 출하", "Food shipments", "S", "food_ship", 40, "yoy3", "m3", ("11S", "VS")),
    "m_vs_cms": ("건축자재 출하", "Building material shipments", "S", "cms_ship", 40, "yoy3", "m3", ("CMS", "VS")),
    "m_is_elec": ("전자제품 재고 비율", "Electronics inventory ratio", "I", "elec_inv", 40, "diff12", "m3", ("34S", "IS")),
    "p_semi": ("반도체 가격", "Chip prices", "P", "semi_px", 20, "yoy", "bls", "PCU334413334413"),
    "p_stor": ("저장장치 가격", "Data storage prices", "P", "stor_px", 20, "yoy", "bls", "PCU334112334112"),
    "p_trans": ("변압기 가격", "Transformer prices", "P", "trans_px", 20, "yoy", "bls", "PCU335311335311"),
    "p_tele": ("통신장비 가격", "Telecom equipment prices", "P", "tele_px", 20, "yoy", "bls", "PCU334210334210"),
    "p_aero": ("항공우주 제품 가격", "Aerospace prices", "P", "aero_px", 20, "yoy", "bls", "PCU3364--3364--"),
    "p_pharma": ("의약품 가격", "Drug prices", "P", "pharma_px", 20, "yoy", "bls", "PCU3254--3254--"),
    "p_sequip": ("반도체 장비 가격", "Chip equipment prices", "P", "sequip_px", 20, "yoy", "bls", "PCU333242333242"),
    "p_data": ("데이터 처리·호스팅 가격", "Data processing and hosting prices", "P", "data_px", 20, "yoy", "bls", "PCU518210518210"),
    "p_elec": ("전력 도매 가격", "Power producer prices", "P", "elec_px", 20, "yoy", "bls", "PCU2211--2211--"),
    "p_crel": ("상업용 건물 임대료", "Commercial rents", "P", "crel_px", 20, "yoy", "bls", "PCU531120531120"),
    "p_rent": ("주택 월세", "Residential rent", "P", "rent_px", 20, "yoy", "bls", "CUSR0000SEHA"),
    "p_ins": ("자동차보험료", "Auto insurance prices", "P", "ins_px", 20, "yoy", "bls", "CUSR0000SETE"),
    "h_ins": ("보험 고용", "Insurance jobs", "H", "ins_hire", 10, "yoy3", "bls", "CES5552400001"),
    "h_sec": ("증권 고용", "Securities jobs", "H", "sec_hire", 10, "yoy3", "bls", "CES5552300001"),
    "h_host": ("데이터 처리·호스팅 고용", "Data processing and hosting jobs", "H", "host_hire", 10, "yoy3", "bls", "CES5051800001"),
    "h_comp": ("컴퓨터 제조 고용", "Computer manufacturing jobs", "H", "comp_hire", 10, "yoy3", "bls", "CES3133410001"),
    "h_comm": ("통신장비 제조 고용", "Telecom equipment jobs", "H", "comm_hire", 10, "yoy3", "bls", "CES3133420001"),
    "h_eleq": ("전기장비 제조 고용", "Electrical equipment jobs", "H", "eleq_hire", 10, "yoy3", "bls", "CES3133500001"),
    "h_pharma": ("의약품 제조 고용", "Drug manufacturing jobs", "H", "pharma_hire", 40, "yoy3", "bls", "CES3232540001"),
    "h_metal": ("금속 광산 고용", "Metal mining jobs", "H", "metal_hire", 10, "yoy3", "bls", "CES1021220001"),
    "h_re": ("부동산 고용", "Real estate jobs", "H", "re_hire", 10, "yoy3", "bls", "CES5553100001"),
    "x_emp_health": ("의료 고용", "Health care jobs", "H", "health_hire", 10, "yoy3", "bls", "CES6562000101"),
    "x_ci": ("기업 대출", "Business loans", "S", "ci", 14, "yoy3", "h8", "B1023NCBAM"),
    "x_cre": ("상업용 부동산 대출", "Commercial real estate loans", "S", "cre", 14, "yoy3", "h8", "B3219NCBAM"),
    "x_revolving": ("카드 등 소비자신용", "Revolving consumer credit", "S", "revolving", 40, "yoy3", "g19", "DTCTLR.M"),
    "x_y10": ("국채 10년 금리", "10-year Treasury yield", "R", "rates", 1, "diff3", "h15", "RIFLGFCY10_N.B"),
    "x_y2": ("국채 2년 금리", "2-year Treasury yield", "R", "rates2", 1, "diff3", "h15", "RIFLGFCY02_N.B"),
    "x_curve": ("장단기 금리차(10년−3개월)", "Yield curve (10-year minus 3-month)", "R", "curve", 1, "diff3", "h15", None),
    "x_loans": ("은행 대출 전체", "Total bank loans", "S", "loans", 14, "yoy3", "h8", None),
    "x_ip_comm": ("통신장비 생산", "Telecom equipment output", "V", "comm_prod", 20, "yoy3", "g17", None),
    "x_ip_aero": ("항공우주 장비 생산", "Aerospace output", "V", "aero_prod", 20, "yoy3", "g17", None),
    "x_ip_food": ("식음료 생산", "Food and drink output", "V", "food_prod", 20, "yoy3", "g17", None),
    "x_ip_drill": ("유정·가스정 시추", "Oil and gas drilling", "V", "drill", 20, "yoy3", "g17", None),
    "x_ip_itequip": ("정보처리장비 생산", "IT equipment output", "V", "it_equip", 20, "yoy3", "g17", None),
    "x_ret_general": ("종합소매 판매", "General merchandise sales", "S", "retail_general", 20, "yoy3", "cen", None),
    "x_px_gold": ("금 가격", "Gold price", "P", "gold_px", 1, "yoy", "px", None),
    "x_px_silver": ("은 가격", "Silver price", "P", "silver_px", 1, "yoy", "px", None),
    "x_px_copper": ("구리 가격", "Copper price", "P", "copper_px", 1, "yoy", "px", None),
    "q_soft": ("소프트웨어 회사 매출", "Software company revenue", "S", "soft_rev", 80, "yoy_q", "qss", None),
    "q_host": ("데이터 처리·호스팅 매출", "Data processing and hosting revenue", "S", "host_rev", 80, "yoy_q", "qss", None),
    "q_itsvc": ("컴퓨터 시스템 설계 매출", "IT services revenue", "S", "itsvc_rev", 80, "yoy_q", "qss", None),
    "q_ad": ("광고업 매출", "Advertising revenue", "S", "ad_rev", 80, "yoy_q", "qss", None),
    "q_rnd": ("연구개발 서비스 매출", "R&D services revenue", "S", "rnd_rev", 80, "yoy_q", "qss", None),
    "q_health": ("의료·보건 매출", "Health care revenue", "S", "health_rev", 80, "yoy_q", "qss", None),
    "q_elec": ("전력회사 매출", "Power utility revenue", "S", "elec_rev", 80, "yoy_q", "qss", None),
    "q_lease": ("부동산 임대업 매출", "Real estate leasing revenue", "S", "lease_rev", 80, "yoy_q", "qss", None),
    "q_pay": ("결제·카드망 매출", "Payment network revenue", "S", "pay_rev", 80, "yoy_q", "qss", "pay"),
    "q_lend": ("비은행 대출업 매출", "Nonbank lender revenue", "S", "lend_rev", 80, "yoy_q", "qss", "lend"),
    "q_broker": ("증권 중개 매출", "Brokerage revenue", "S", "broker_rev", 80, "yoy_q", "qss", "broker"),
    "q_exch": ("거래소 매출", "Exchange revenue", "S", "broker_rev", 80, "yoy_q", "qss", "exch"),
    "q_asset": ("자산운용 매출", "Asset management revenue", "S", "asset_rev", 80, "yoy_q", "qss", "asset"),
    "q_ins": ("보험사 매출", "Insurer revenue", "S", "ins_rev", 80, "yoy_q", "qss", "ins"),
    "q_insag": ("보험 대리점 매출", "Insurance agency revenue", "S", "ins_rev", 80, "yoy_q", "qss", "insag"),
    "f_roe": ("은행 자기자본이익률(ROE)", "Bank ROE", "M", "bank_profit", 90, "diff_q", "fdic", "roe"),
    "f_roa": ("은행 총자산이익률(ROA)", "Bank ROA", "M", "bank_profit", 90, "diff_q", "fdic", "roa"),
    "f_nim": ("은행 순이자마진(NIM)", "Bank net interest margin", "M", "bank_margin", 90, "diff_q", "fdic", "nim"),
    "f_nco": ("은행 대손율", "Bank charge-off rate", "C", "bank_credit", 90, "diff_q", "fdic", "nco"),
    "f_npl": ("은행 부실채권 비율", "Bank bad-loan ratio", "C", "bank_credit", 90, "diff_q", "fdic", "npl"),
    "f_trade": ("은행 트레이딩 수익 비중", "Bank trading income share", "S", "bank_trade", 90, "diff_q", "fdic", None),
    "c_roe": ("카드 전문은행 ROE", "Card bank ROE", "M", "card_profit", 90, "diff_q", "fdic", "croe"),
    "f_carddel": ("카드 연체율", "Card delinquency rate", "C", "card_credit", 75, "diff_q", "chg", "carddel"),
    "f_cardco": ("카드 대손율", "Card charge-off rate", "C", "card_credit", 75, "diff_q", "chg", "cardco"),
}
# 이미 모으는 실물경제 지표(alternative_data.json) — 값·z는 그 파일 것을 그대로 쓴다: 이름, 영어, 종류, 묶음, 출처
U = {
    "us_c30_dc": ("데이터센터 건설지출", "Data center construction", "S", "dc_capex", "cen"), "us_c30_mfg": ("공장 건설지출", "Factory construction", "S", "mfg_capex", "cen"),
    "us_c30_power": ("전력 시설 건설지출", "Power facility construction", "S", "power_capex", "cen"), "us_c30_res": ("주택 건설지출", "Home construction spending", "S", "housing_act", "cen"),
    "us_starts": ("주택 착공", "Housing starts", "S", "housing_act", "cen"), "us_permits": ("주택 건축 허가", "Building permits", "S", "housing_act", "cen"), "us_newsales": ("신규주택 판매", "New home sales", "S", "housing_act", "cen"),
    "us_supply": ("신규주택 재고 개월수", "New home months of supply", "I", "housing_inv", "cen"), "us_forsale": ("신규주택 판매 대기 재고", "New homes for sale", "I", "housing_inv", "cen"),
    "us_mortgage": ("30년 주택담보대출 금리", "30-year mortgage rate", "R", "rates", "fre"), "us_emp_resbuild": ("주택 건축 고용", "Home building jobs", "H", "housing_hire", "bls"),
    "us_ip_semi": ("반도체 생산", "Chip output", "V", "semi_prod", "g17"), "us_ip_comp": ("컴퓨터 생산", "Computer output", "V", "hw_prod", "g17"), "us_ip_def": ("방산·우주 장비 생산", "Defense and space output", "V", "def_prod", "g17"),
    "us_ip_autos": ("자동차 생산", "Auto output", "V", "auto_prod", "g17"), "us_ip_power": ("발전량", "Power generation", "V", "power_dem", "g17"), "us_ip_nuclear": ("원자력 발전량", "Nuclear generation", "V", "nuc_prod", "g17"),
    "us_ip_crude": ("원유 생산 지수", "Crude output index", "V", "oil_prod", "g17"), "us_ip_gas": ("천연가스 생산", "Natural gas output", "V", "oil_prod", "g17"), "us_crude_prod": ("원유 생산", "Crude output", "V", "oil_prod", "eia"),
    "us_ip_gold": ("금·은 광산 생산", "Gold and silver mine output", "V", "metal_prod", "g17"), "us_ip_copper": ("구리·니켈·아연 광산 생산", "Copper, nickel and zinc mine output", "V", "metal_prod2", "g17"),
    "us_ip_pharma": ("의약품 생산", "Drug output", "V", "pharma_prod", "g17"), "us_ip_bizeq": ("기업 설비 생산", "Business equipment output", "V", "bizeq", "g17"), "us_ip_eleq": ("전기장비 생산", "Electrical equipment output", "V", "elec_eq", "g17"),
    "us_ip_total": ("산업생산 전체", "Total industrial output", "V", "macro", "g17"), "us_crude_stk": ("원유 재고", "Crude stocks", "I", "oil_inv", "eia"), "us_ng_stor": ("천연가스 저장량", "Natural gas storage", "I", "oil_inv", "eia"),
    "us_wti": ("WTI 유가", "WTI oil price", "P", "oil_px", "eia"), "us_hh": ("천연가스 가격", "Natural gas price", "P", "gas_px", "eia"),
    "us_retail": ("소매판매(물가 반영)", "Real retail sales", "S", "retail", "cen"), "us_ret_nonstore": ("온라인 소매판매", "Online retail sales", "S", "retail_online", "cen"), "us_ret_food": ("식음료 소매판매", "Food and drink sales", "S", "retail_staples", "cen"),
    "us_ret_health": ("건강용품 소매판매", "Health store sales", "S", "retail_health", "cen"), "us_ret_autos": ("자동차 판매액", "Auto dealer sales", "S", "retail_autos", "cen"), "us_ret_building": ("건자재 판매", "Building material sales", "S", "retail_home", "cen"),
    "us_emp_semi": ("반도체 제조 고용", "Chip manufacturing jobs", "H", "semi_hire", "bls"), "us_emp_aero": ("항공우주 제조 고용", "Aerospace jobs", "H", "def_hire", "bls"), "us_emp_power": ("전력 고용", "Power utility jobs", "H", "power_hire", "bls"),
    "us_emp_oilgas": ("석유·가스 채굴 고용", "Oil and gas extraction jobs", "H", "oil_hire", "bls"), "us_emp_csd": ("컴퓨터 시스템 설계 고용", "IT services jobs", "H", "sw_hire", "bls"), "us_emp_autos": ("자동차 제조 고용", "Auto manufacturing jobs", "H", "auto_hire", "bls"),
    "us_emp_fin": ("금융·보험 고용", "Finance and insurance jobs", "H", "fin_hire", "bls"), "us_jolts_mfg": ("제조업 구인", "Manufacturing job openings", "H", "mfg_hire", "bls"),
}
# 테마 → 지표. 앞의 −는 '높을수록 불리'(금리·재고·연체). 비중은 적지 않는다(TW가 정한다).
MAP = {
    "ai_semi": "us_ip_semi m_no_comp us_c30_dc p_semi -m_is_elec us_emp_semi",
    "hbm": "p_semi m_vs_stor p_stor us_ip_semi m_no_comp -m_is_elec",
    "semi_equip": "m_no_indm us_c30_mfg us_ip_semi p_sequip us_emp_semi",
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
NONE = ("quantum", "humanoid", "crypto", "stablecoin", "rare_earth")          # 이 산업만 따로 센 공식 통계가 없는 테마
FIN = {     # 금융은 넷으로 나눠서도 본다
    "bank": ("은행", "Banks", "f_roe f_roa f_nim -f_nco -f_npl x_loans x_curve"),
    "card": ("카드·결제", "Cards and payments", "q_pay x_revolving us_retail us_ret_nonstore c_roe -f_carddel -f_cardco"),
    "ins": ("보험·증권", "Insurance and brokers", "q_ins q_insag p_ins q_broker q_exch q_asset f_trade h_ins h_sec"),
    "fintech": ("핀테크", "Fintech", None),
}
FIN["fintech"] = FIN["fintech"][:2] + (MAP["fintech"],)
G17X = {"x_ip_comm": "G3342", "x_ip_aero": "G3364T9", "x_ip_food": "G311A2", "x_ip_drill": "N213111", "x_ip_itequip": "B52120"}
PXX = {"x_px_gold": "GC=F", "x_px_silver": "SI=F", "x_px_copper": "HG=F"}
QX = {"q_soft": "soft", "q_host": "host", "q_itsvc": "itsvc", "q_ad": "ad", "q_rnd": "rnd", "q_health": "health", "q_elec": "elec", "q_lease": "lease", "f_trade": "tra"}      # fin_industry.json의 x
DDP = {"h8": ("H8", "a01d1f4a5a65d77bcc3a3a97b8fbc03a"), "h15": ("H15", "bf17364827e38702b42a58cf8eaa3f78"), "g19": ("G19", "696245eb361e0a8bc89b8e5b01cc971b")}
WAIT = {"m3": 32, "h8": 5, "g19": 35, "h15": 1}       # 그달이 끝나고 이만큼(일) 지나면 새 값이 나왔는지 본다. BLS는 종류마다 다르다(아래)
bls_wait = lambda i: 33 if i == "h_pharma" else 3 if i[0] in "hx" else 9


def load(name, fn):
    s = importlib.util.spec_from_file_location(name, os.path.join(HERE, fn))
    m = importlib.util.module_from_spec(s)
    s.loader.exec_module(m)
    return m


def jload(p):
    try:
        with open(p, encoding="utf-8") as f:
            return json.load(f)
    except Exception:
        return None


def mend(o, n=0):
    """관측 시점('2026-10' 또는 '2026Q3')에서 n번째 다음 기간의 마지막 날."""
    q = "Q" in o
    m = int(o[:4]) * 12 + (int(o[5]) * 3 if q else int(o[5:7])) - 1 + n * (3 if q else 1)
    return dt.date(m // 12, m % 12 + 1, calendar.monthrange(m // 12, m % 12 + 1)[1])


# ───────── 무엇을 받을지 ─────────
def stamp(base):
    """다시 계산할지 정하는 입력 표식 — 앞 단계 자료의 갱신일."""
    J = {f: jload(os.path.join(base, f)) or {} for f in KEEP}
    return {"alt": (J[KEEP[0]].get("meta") or {}).get("generated_et"), "side": J[KEEP[1]].get("updated"),
            "liq": (J[KEEP[2]].get("obs") or {}).get("bank"), "fin": [(J[KEEP[3]].get("meta") or {}).get(k) for k in ("asof", "collected")]}


def due(old, today):
    """받을 출처: 처음이거나, 다음 기간 발표가 나왔을 때가 된 것. 한두 계열만 늦는 출처는 이레에 한 번만 다시 본다(같은 파일을 날마다 받지 않는다)."""
    ind, out = (old or {}).get("ind") or {}, []
    for s in ("m3", "bls", "h8", "h15", "g19"):
        ids = [i for i, v in N.items() if v[6] == s and (v[7] or i == "x_curve")]
        if any(i not in ind or not ind[i].get("o") or not ind[i].get("b") for i in ids):
            new, lead, late = [i for i in ids if not (ind.get(i) or {}).get("b")], True, True
        else:
            new, top = [], max(ind[i]["o"] for i in ids)
            late = [i for i in ids if today >= mend(ind[i]["o"], 1) + dt.timedelta(days=WAIT.get(s) or bls_wait(i))]
            lead = any(ind[i]["o"] == top for i in late)
        got = (((old or {}).get("src") or {}).get(s) or {}).get("got")
        if new or late and (lead and (not got or got < today.isoformat()) or not got or today - dt.date.fromisoformat(got) >= dt.timedelta(days=7)):
            out.append(s)
    return out


# ───────── 발표일 ─────────
#   표시 전용. 새 관측이 들어온 날 그 통계의 '오늘까지 나온 가장 새 발표일'을 붙이고 관측이 바뀔 때까지 그대로 둔다. 공식 일정표에서 못 찾으면 비워 둔다.
MONTHS = "January February March April May June July August September October November December".split()
CENSUS = {"m3": r"Full Report - Manufacturers.{0,14}Shipments, Inventories,? and Orders", "c30": r"Construction Spending", "ret": r"Advance Monthly Sales for Retail and Food Services",
          "starts": r"New Residential Construction", "sales": r"New Residential Sales", "qss": r"Quarterly Services Survey"}
LABOR = {"emp": "Employment Situation", "cpi": "Consumer Price Index", "ppi": "Producer Price Index", "jolts": "Job Openings and Labor Turnover Survey"}


def rkey(i, s):
    """지표가 실리는 발표문. 날마다·주마다 나오는 자료와 발표일을 확인할 수 없는 자료는 None."""
    if s == "bls":
        return "jolts" if "jolts" in i else "cpi" if i in ("p_rent", "p_ins") else "ppi" if i.startswith("p_") else "emp"
    if s == "cen":
        return "c30" if "_c30_" in i else "sales" if i in ("us_newsales", "us_supply", "us_forsale") else "ret" if "ret" in i else "starts"
    return s if s in ("m3", "qss", "g17") else None


def plain(b):
    t = b.decode("utf-8", "replace") if isinstance(b, bytes) else b
    return re.sub(r"\s+", " ", html.unescape(re.sub(r"<[^>]+>", " ", re.sub(r"(?is)<(script|style).*?</\1>", " ", t))))


def day(m, d, y):
    return dt.date(int(y), MONTHS.index(m) + 1, int(d)) if m in MONTHS else None


def read_census(x):
    """'발표 이름 … December 3, 2026 10:00 AM October 2026' — 이름 뒤 첫 날짜."""
    return {k: {day(*m) for m in re.findall(p + r".{0,90}?([A-Z][a-z]+) (\d{1,2}), (20\d\d) \d", x)} for k, p in CENSUS.items()}


def read_labor(x):
    """'December 04, 2026 08:30 AM Employment Situation for November 2026' — 이름 앞의 날짜."""
    return {k: {day(*m) for m in re.findall(r"([A-Z][a-z]+) (\d{1,2}), (20\d\d) \d\d:\d\d [AP]M " + p + r"\b", x)} for k, p in LABOR.items()}


def releases(keys, today, http):
    """{발표문: 오늘까지 나온 가장 새 발표일}. 못 읽은 것은 뺀다(추정해서 채우지 않는다)."""
    first, L, got = today.replace(day=1), [], {}
    if keys & set(CENSUS):
        L += [(f"https://www.census.gov/economic-indicators/calendar-listview-{y}.html", read_census) for y in sorted({today.year, (first - dt.timedelta(1)).year})]
    if keys & set(LABOR):
        L += [(f"https://www.bls.gov/schedule/{d.year}/{d.month:02d}_sched_list.htm", read_labor) for d in (first, first - dt.timedelta(1))]
    if "g17" in keys:
        L.append(("https://www.federalreserve.gov/releases/g17/current/default.htm", lambda x: {"g17": {day(*m) for m in re.findall(r"(?i:release date):?\s*([A-Z][a-z]+) (\d{1,2}), (20\d\d)", x)}}))
    for u, f in L:
        try:
            for k, v in f(plain(http(u))).items():
                got.setdefault(k, set()).update(d for d in v if d and d <= today)
        except Exception as e:
            print("  발표일을 읽지 못함", u, type(e).__name__, str(e)[:80])
    return {k: str(max(v)) for k, v in got.items() if v}


# ───────── 받기 ─────────
def m3(FI):
    import pandas as pd
    MON = {m: i for i, m in enumerate("Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec".split(), 1)}
    z = zipfile.ZipFile(io.BytesIO(FI.http("https://www.census.gov/econ_getzippedfile/?programCode=M3", timeout=180)))
    fn = next(n for n in z.namelist() if n.lower().endswith(".csv"))
    sec, T, rows, hdr = "", {}, [], None
    for r in csv.reader(z.read(fn).decode("utf-8", "replace").splitlines()):
        if sec == "DATA":
            if hdr is None:
                hdr = r
            elif len(r) == len(hdr):
                rows.append(dict(zip(hdr, r)))
        elif len([x for x in r if x]) == 1 and re.fullmatch(r"[A-Z][A-Z /-]+", r[0]):
            sec = r[0]
            T[sec] = []
        elif r and sec:
            T[sec].append(r)
    cat = {r[0]: r[1] for r in T["CATEGORIES"] if len(r) > 2 and r[0].isdigit()}
    typ = {r[0]: r[1] for r in T["DATA TYPES"] if len(r) > 2 and r[0].isdigit()}
    per = {}
    for r in T["TIME PERIODS"]:
        m = re.fullmatch(r"([A-Z][a-z]{2})\D?(\d{4})", r[1]) if len(r) > 1 else None
        if m:
            per[r[0]] = pd.Timestamp(int(m[2]), MON[m[1]], 1)
    want = {c for v in N.values() if v[6] == "m3" for c in ((v[7][0], v[7][1]), (v[7][0], "TI"), (v[7][0], "VS"))}
    S = {}
    for r in rows:
        k = (cat.get(r["cat_idx"]), typ.get(r["dt_idx"]))
        v = r["val"].replace(",", "")
        if k in want and r["is_adj"] == "1" and r.get("et_idx", "0") == "0" and r["per_idx"] in per and re.fullmatch(r"-?\d+(\.\d+)?", v):
            S.setdefault(k, {})[per[r["per_idx"]]] = float(v)
    S = {k: pd.Series(v).sort_index() for k, v in S.items()}
    out = {}
    for i, v in N.items():
        if v[6] == "m3":
            c, t = v[7]
            s = (S[(c, "TI")] / S[(c, "VS")]).dropna() if t == "IS" and (c, "TI") in S and (c, "VS") in S else S.get((c, t))
            if s is not None:
                out[i] = s
    return out


def bls(ES, today):
    ids = {v[7]: i for i, v in N.items() if v[6] == "bls"}
    if len(ids) > 25:
        raise ValueError("한 번에 25개까지만 물을 수 있다")
    S, msg = ES.bls_v1(sorted(ids), today.year - 9, today.year)
    if msg:
        print("  BLS 안내:", msg[:160])
    return {ids[k]: s for k, s in S.items() if k in ids}


def ddp(LQ, key, today):
    import pandas as pd
    rel, h = DDP[key]
    ids = {v[7]: i for i, v in N.items() if v[6] == key and v[7]}
    want = dict(ids, **({"RIFLGFCM03_N.B": "_m3"} if key == "h15" else {}))
    t = LQ.get(f"{LQ.DDP}/Output.aspx?rel={rel}&series={h}&lastobs=&from=01/01/{today.year - 9}&to=12/31/{today.year}&filetype=csv&label=include&layout=seriescolumn&type=package", timeout=120).text
    rows = list(csv.reader(io.StringIO(t.lstrip("\ufeff"))))
    code, out = rows[5][1:], {}
    for c, i in want.items():
        if c in code:
            j, d = code.index(c) + 1, {}
            for r in rows[6:]:
                try:
                    d[pd.Timestamp(r[0])] = float(r[j])
                except Exception:
                    pass
            out[i] = pd.Series(d).sort_index()
    if key == "h15" and "_m3" in out and "x_y10" in out:
        out["x_curve"] = (out["x_y10"] - out.pop("_m3")).dropna()
    out.pop("_m3", None)
    return out


# ───────── 계산 ─────────
def obs_row(ED, i, s, today):
    """지표 하나의 최신 관측·변화·z. 진행 중인 달은 뺀다."""
    import pandas as pd
    v = N[i]
    if v[5] in ("yoy_q", "diff_q"):
        p = s.dropna()
        p = p.reindex(pd.period_range(p.index[0], p.index[-1], freq="Q"))
        t = ((p / p.shift(4) - 1) * 100 if v[5] == "yoy_q" else p - p.shift(4)).dropna()
        z = ED.rz(t, win=20, minn=12).dropna()
        o = f"{t.index[-1].year}Q{t.index[-1].quarter}" if len(t) else None
    else:
        m = ED.to_monthly(s)
        if len(m) and m.index[-1] >= pd.Timestamp(today.year, today.month, 1):
            m = m.iloc[:-1]
        t = ED.transform(m, v[5]).dropna()
        z = ED.rz(t).dropna()
        o = t.index[-1].strftime("%Y-%m") if len(t) else None
    if not len(z) or z.index[-1] != t.index[-1]:
        return None
    return {"o": o, "v": round(float(t.iloc[-1]), 2), "z": round(float(z.iloc[-1]), 2), "b": ED.usual(t, *((20, 12) if v[5] in ("yoy_q", "diff_q") else ()))}


def usable(r, i, today):
    """쓸 수 있는 관측인가. 다음 발표가 예정보다 LATE일 넘게 늦으면 뺀다."""
    if not r or r.get("z") is None or not r.get("o"):
        return False
    lag = N[i][4] if i in N else r.get("lag", 40)
    return today <= mend(r["o"], 1) + dt.timedelta(days=lag + LATE) and (today - mend(r["o"]).replace(day=1)).days <= STALE


def capshare(w, cap):
    s, fix = [x / sum(w) for x in w], [False] * len(w)
    while any(x > cap + 1e-12 for x in s) and not all(fix):
        fix = [f or x > cap - 1e-12 for f, x in zip(fix, s)]
        s = [cap if f else x for f, x in zip(fix, s)]
        rest = sum(x for f, x in zip(fix, s) if not f)
        if rest:
            s = [x if f else x / rest * (1 - cap * sum(fix)) for f, x in zip(fix, s)]
    return s


def state(line, val):
    """테마 하나의 상태. cl = [좋은 쪽 1·나쁜 쪽 −1, [지표…]] — 평소와 다른 묶음만, 영향이 큰 순서."""
    meta = lambda i: (N[i][2], N[i][3]) if i in N else (U[i][2], U[i][3])
    its = [(t.lstrip("-"), -1 if t[0] == "-" else 1) for t in line.split()]
    cl, lack = {}, [i for i, _ in its if i not in val]
    for i, sg in its:
        if i in val:
            k, c = meta(i)
            cl.setdefault(c, {"k": k, "x": []})["x"].append((i, sg * max(-CLIP, min(CLIP, val[i]))))
    r = {"n": len(cl), "of": len({meta(i)[1] for i, _ in its}), "st": "na", "cl": []}
    if lack:
        r["lack"] = lack
    if len(cl) < NEED or len({v["k"] for v in cl.values()}) < 2:
        return r
    z = [sum(x for _, x in v["x"]) / len(v["x"]) for v in cl.values()]
    sh = capshare([TW[v["k"]] for v in cl.values()], max(CAP, 1 / len(cl)))
    dr = [1 if x >= THR else -1 if x <= -THR else 0 for x in z]
    net = sum(a * b for a, b in zip(sh, dr))
    r["st"] = "up" if net >= 1 / 3 - 1e-9 else "down" if net <= -1 / 3 + 1e-9 else "mid"
    r["good"], r["bad"] = dr.count(1), dr.count(-1)
    pick = sorted(((s * abs(a), d, v) for s, a, d, v in zip(sh, z, dr, cl.values()) if d), key=lambda t: -t[0])
    r["cl"] = [[d, [i for i, x in sorted(v["x"], key=lambda y: -d * y[1]) if d * x >= THR]] for _, d, v in pick]
    return r


def build(base, got, old, fail, today, ED, rel=None):
    import pandas as pd
    A, SD, LQJ, FJ = (jload(os.path.join(base, f)) or {} for f in KEEP)
    prev, ind = (old or {}).get("ind") or {}, {}
    ser = lambda rows: pd.Series({(pd.Period(a, "Q") if "Q" in a else pd.Timestamp(a + ("-01" if len(a) == 7 else ""))): b for a, b in rows if b is not None}, dtype=float).sort_index()
    raw = dict(got)
    for i, rows in (SD.get("s") or {}).items():
        if i in N:
            raw[i] = ser(rows)
    W = LQJ.get("weekly") or {}
    if W.get("loans"):
        raw["x_loans"] = ser(list(zip(W["d"], W["loans"])))
    for i, v in N.items():
        if v[6] in ("qss", "fdic", "chg"):
            rows = (FJ.get("s") or {}).get(v[7]) if v[7] else (FJ.get("x") or {}).get(QX[i])
            if rows:
                raw[i] = ser(rows)
    for i in N:
        r = None
        if i in raw and len(raw[i].dropna()):
            try:
                r = obs_row(ED, i, raw[i], today)
            except Exception as e:
                print("  계산 실패", i, type(e).__name__, str(e)[:120])
        p = prev.get(i)
        if r is None or (p and p.get("o") and r["o"] < p["o"]):
            r = {k: p[k] for k in ("o", "v", "z", "b") if k in p} if p and p.get("o") else {}        # 못 받았으면 앞서 받은 값 그대로
        ind[i] = r
    for i in U:
        x = (A.get("indicators") or {}).get(i) or {}
        ok = x.get("z") is not None and x.get("zobs") == x.get("tobs")
        ind[i] = {"o": x["zobs"], "v": x["tval"], "z": x["z"], "t": x.get("tf"), "b": x.get("usual") or ((prev.get(i) or {}).get("b") if (prev.get(i) or {}).get("o") == x["zobs"] else None)} if ok else {}
        if ok and x.get("release_est"):
            ind[i]["lag"] = (dt.date.fromisoformat(x["release_est"]) - mend(x["obs"])).days
    val = {i: r["z"] for i, r in ind.items() if usable(r, i, today)}
    out = {}
    for i, r in ind.items():
        ko, en, k = (N[i] if i in N else U[i])[:3]
        s, lag = (N[i][6], N[i][4]) if i in N else (U[i][4], r.get("lag", 40))
        q = {"n": [ko, en], "k": k, "s": s, "t": N[i][5] if i in N else r.get("t")}
        if r.get("o"):
            q.update(o=r["o"], v=r["v"], z=r["z"], x=str(mend(r["o"], 1) + dt.timedelta(days=lag)))
            p, k = prev.get(i) or {}, rkey(i, s)
            d = p["r"] if p.get("r") and p.get("o") == r["o"] else (rel or {}).get(k)       # 발표일: 관측이 그대로면 앞서 적은 날, 새 관측이면 일정표의 가장 새 날
            b, pb = r.get("b"), p.get("b") or []
            b = b + pb[3:] if b and len(b) == 3 and p.get("o") == r["o"] else b               # 10년 값은 긴 이력이 있을 때만 — 관측이 그대로면 앞서 잰 값을 둔다
            q.update({a: c for a, c in (("b", b), ("r", d)) if c})
        if i not in val:
            q["off"] = "late" if r.get("o") else "none"                                       # 발표 지연 · 값 없음
        out[i] = q
    th = {k: state(l, val) for k, l in MAP.items()}
    th.update({k: {"n": 0, "of": 0, "st": "na", "cl": []} for k in NONE})
    yr = SD.get("yr") or {**((old or {}).get("meta") or {}).get("yr", {}), "th": {k: v["yr"] for k, v in ((old or {}).get("th") or {}).items() if v.get("yr")}}       # S&P500 대비 수익률 차이(표시 전용)
    for k in th:
        th[k]["nm"] = ED.TH[k]["name"]
        if yr.get("to") and k in yr["th"]:
            th[k]["yr"] = yr["th"][k]
    fin = {k: dict(state(l, val), nm=[ko, en]) for k, (ko, en, l) in FIN.items()}
    used = {t.lstrip("-") for l in list(MAP.values()) + [v[2] for v in FIN.values()] for t in l.split()}
    src = {}
    for s, v in SRC.items():
        os_ = [out[i]["o"] for i in used if out[i]["s"] == s and out[i].get("o")]
        src[s] = {"org": [v[0], v[1]], "nm": [v[2], v[3]], "cad": [v[4], v[5]], "url": v[6], "lim": [v[7], v[8]], "n": sum(out[i]["s"] == s for i in used), "last": max(os_) if os_ else None}
        if s in fail:
            src[s]["fail"] = fail[s]
        p = ((old or {}).get("src") or {}).get(s) or {}
        got_ = s in ("m3", "bls", "h8", "h15", "g19")
        src[s]["got"] = str(today) if not got_ or (s not in fail and any(i in got for i in N if N[i][6] == s)) else p.get("got")
    return {"meta": {"ver": VER, "updated": str(today), "in": stamp(base), "need": NEED, **({"yr": {a: yr[a] for a in ("from", "to", "n", "spy")}} if yr.get("to") else {}),
                     "note": ["관련 공식 통계가 최근 5년 평소와 다른지 본 거예요. 주가 예측이 아니에요.", "Shows whether related official statistics differ from their usual 5-year range. Not a price forecast."],
                     "test": ["과거 시험(1995~2004년, 2005년~지금)에서 이 구분은 뒤 60일 주가를 가려내지 못했어요. 순위나 신호 산식에는 넣지 않아요.", "In tests on 1995-2004 and 2005 to now, these states did not separate the next 60 days of returns. They feed no ranking or signal."]},
            "src": src, "ind": {i: out[i] for i in sorted(used)}, "th": th, "fin": fin}


def collect(base, old, today, only=None):
    LQ, ES, FI = load("liquidity", "liquidity.py"), load("econ_sources", "econ_sources.py"), load("fin_industry", "fin-industry.py")
    got, fail = {}, {}
    for s in due(old, today) if only is None else only:
        try:
            r = m3(FI) if s == "m3" else bls(ES, today) if s == "bls" else ddp(LQ, s, today)
            miss = [i for i, v in N.items() if v[6] == s and (v[7] or i == "x_curve") and i not in r]
            print(f"  {s}: {len(r)}개" + (f" · 없음 {miss}" if miss else ""))
            got.update(r)
        except Exception as e:
            fail[s] = f"{type(e).__name__} {str(e)[:120]}"
            print(f"::warning::{s} 자료를 받지 못해 앞서 받은 값을 씀 — {fail[s]}")
    if not (jload(os.path.join(base, KEEP[1])) or {}).get("s"):       # 매일 실행이 아직 만들지 않았을 때 한 번만
        got.update(seed(ES))
    return got, fail


def seed(ES):
    """theme_side.json이 아직 없을 때만: 산업생산 5개·종합소매·금속 가격을 직접 받는다."""
    out = {}
    for name, fn in (("G.17", lambda: {i: ES.fed_g17(sorted(G17X.values()))[0].get(c) for i, c in G17X.items()}),
                     ("소매", lambda: {"x_ret_general": ES.census_mrts().get("general")}), ("금속 가격", metals)):
        try:
            r = {k: v for k, v in fn().items() if v is not None and len(v)}
            print(f"  처음 한 번 {name}: {sorted(r)}")
            out.update(r)
        except Exception as e:
            print(f"  처음 한 번 {name} 실패 {type(e).__name__} {str(e)[:120]}")
    return out


def metals():
    import yfinance as yf
    d = yf.download(list(PXX.values()), start=f"{dt.date.today().year - 9}-01-01", auto_adjust=False, progress=False)["Close"]
    d.index = d.index.tz_localize(None) if d.index.tz is not None else d.index
    return {i: d[t].dropna() for i, t in PXX.items() if t in d}


def side(raw, C, today):
    """매일 실행(econ-daily.py)이 이미 받은 파일에서 더 꺼낸 값 → theme_side.json. 새 요청은 없다. 달마다 한 값, 최근 9년."""
    import pandas as pd
    cur, out = pd.Timestamp(today[:7] + "-01"), {}
    ser = dict(raw)
    for i, t in PXX.items():
        if C is not None and t in C:
            ser[i] = C[t].dropna()
    for i, s in ser.items():
        if s is None or not len(s):
            continue
        m = s.dropna().groupby(s.dropna().index.to_period("M")).mean()
        m = m[(m.index.to_timestamp() < cur) & (m.index >= pd.Period(f"{int(today[:4]) - 9}-01", "M"))]
        out[i] = [[str(p), round(float(v), 4)] for p, v in m.items()]
    return {"updated": today, "s": out}


def selftest():
    T = dt.date(2026, 12, 26)
    assert mend("2026Q3") == dt.date(2026, 9, 30) and mend("2026Q4", 1) == dt.date(2027, 3, 31) and mend("2026-12", 1) == dt.date(2027, 1, 31)
    ids = {t.lstrip("-") for l in list(MAP.values()) + [v[2] for v in FIN.values()] for t in l.split()}
    assert ids == set(N) | set(U), (ids ^ (set(N) | set(U)))
    assert all(v[6] in SRC for v in N.values()) and all(v[4] in SRC for v in U.values())
    for l in MAP.values():                                                  # 한 묶음에는 한 종류만
        k = {}
        for t in l.split():
            v = (N.get(t.lstrip("-")) or U.get(t.lstrip("-")))
            assert k.setdefault(v[3], v[2]) == v[2], t
    assert state(MAP["drone"], {i: 2 for i in ids})["st"] == "na", "근거 2개면 자료 부족"
    assert state(MAP["ai_semi"], {})["st"] == "na" and state(MAP["ai_semi"], {})["n"] == 0
    up = state(MAP["ai_semi"], {i: (-1 if i == "m_is_elec" else 1) for i in ids})
    assert up["st"] == "up" and up["good"] == 6 and up["bad"] == 0
    mid = state(MAP["ai_semi"], {i: 0.1 for i in ids})
    assert mid["st"] == "mid" and mid["cl"] == [], "평소 수준인 지표는 원인에 넣지 않는다"
    assert state(MAP["utilities"], {i: (1.5 if i == "x_y10" else -1) for i in ids})["st"] == "down"
    s = capshare([1, 1, .3], .4)
    assert abs(sum(s) - 1) < 1e-9 and max(s) <= .4 + 1e-9
    assert usable({"o": "2026-10", "z": 1}, "m_no_comp", T) and not usable({"o": "2026-05", "z": 1}, "m_no_comp", T), "늦은 자료는 뺀다"
    assert usable({"o": "2026Q3", "z": 1}, "f_roe", T) and not usable({"o": "2026Q1", "z": 1}, "f_roe", dt.date(2027, 1, 20))
    one = {"ind": {i: {"o": "2026-11", "z": 1, "v": 1, "b": [0, 0, 0]} for i in N}}
    assert due({}, T) == ["m3", "bls", "h8", "h15", "g19"] and due(one, T) == [], "다음 발표 전에는 다시 받지 않는다"
    assert "h15" in due(one, dt.date(2027, 1, 2)) and "m3" not in due(one, dt.date(2027, 1, 20)) and "m3" in due(one, dt.date(2027, 2, 3))
    cen = "Construction Spending (Construction Put in Place) December 1, 2026 10:00 AM October 2026 A202612011000 Full Report - Manufacturers' Shipments, Inventories and Orders December 3, 2026 10:00 AM October 2026 A2 Advance Report on Durable Goods--Manufacturers' Shipments, Inventories, and Orders December 23, 2026 8:30 AM Quarterly Services Survey December 10, 2026 10:00 AM Third Quarter 2026 New Residential Construction (Building Permits, Housing Starts, and Housing Completions) December 17, 2026 8:30 AM New Residential Sales December 23, 2026 10:00 AM Advance Monthly Sales for Retail and Food Services December 16, 2026 8:30 AM November 2026 Advance Monthly Sales for Retail and Food Services January 15, 2027 8:30 AM"
    lab = "Tuesday, December 01, 2026 10:00 AM Job Openings and Labor Turnover Survey for October 2026 Friday, December 04, 2026 08:30 AM Employment Situation for November 2026 Thursday, December 10, 2026 08:30 AM Consumer Price Index for November 2026 Tuesday, December 15, 2026 08:30 AM Producer Price Index for November 2026"
    page = lambda u: (cen if "census" in u else lab if "bls" in u else "Release Date: December 16, 2026").encode()
    assert releases({"m3", "emp", "g17"}, T, page) == {"m3": "2026-12-03", "c30": "2026-12-01", "ret": "2026-12-16", "starts": "2026-12-17", "sales": "2026-12-23", "qss": "2026-12-10", "emp": "2026-12-04", "cpi": "2026-12-10", "ppi": "2026-12-15", "jolts": "2026-12-01", "g17": "2026-12-16"}, "아직 안 나온 발표는 세지 않는다"
    assert releases({"m3"}, T, lambda u: b"") == {} and rkey("h_pharma", "bls") == "emp" and rkey("x_ret_general", "cen") == "ret" and rkey("us_mortgage", "fre") is None
    print("자체 시험 통과 · 테마", len(MAP) + len(NONE), "· 지표", len(ids), "(새로 받는", sum(bool(v[7]) and v[6] in ("m3", "bls", "h8", "h15", "g19") for v in N.values()), "개)")


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--out", default=os.path.join(REPO, "backtest", "theme_env.json"))
    ap.add_argument("--base", default=os.path.join(REPO, "backtest"))
    ap.add_argument("--gate", action="store_true")
    ap.add_argument("--selftest", action="store_true")
    ap.add_argument("--print", action="store_true", help="결과를 요약해서 찍기")
    a = ap.parse_args()
    if a.selftest:
        return selftest()
    today = dt.datetime.now(dt.timezone.utc).date()
    old = jload(a.out)
    d, same = due(old, today), bool(old) and old["meta"]["in"] == stamp(a.base) and old["meta"]["ver"] == VER
    if a.gate:
        print(f"run={0 if same and not d else 1}")
        print(f"받을 자료 {d or '없음'} · 앞 단계 자료 {'그대로' if same else '바뀜'}", file=sys.stderr)
        return
    ED = load("econ_daily", "econ-daily.py")
    got, fail = collect(a.base, old, today)
    new = build(a.base, got, old, fail, today, ED)
    want = {rkey(i, x["s"]) for i, x in new["ind"].items() if x.get("o") and not x.get("r")} - {None}
    if want:                                                                                       # 새 관측이 있을 때만 일정표를 본다
        rel = releases(want, today, load("fin_industry", "fin-industry.py").http)
        print("  발표일", rel, "· 못 찾음", sorted(want - set(rel)))
        new = build(a.base, got, old, fail, today, ED, rel)
    ok = sum(v["st"] != "na" for v in new["th"].values())
    if old and ok < sum(v["st"] != "na" for v in old["th"].values()) - 8:
        print(f"::warning::상태를 낼 수 있는 테마가 갑자기 {ok}개로 줄어 이전 파일을 그대로 둠")
        return
    cnt = {s: sum(v["st"] == s for v in new["th"].values()) for s in ("up", "mid", "down", "na")}
    print("상태", cnt, "· 쓰지 못한 지표", [i for i, v in new["ind"].items() if v.get("off")])
    if a.print:
        nm = lambda i: new["ind"][i]["n"][0]
        for k, v in list(new["th"].items()) + [("금융:" + k, v) for k, v in new["fin"].items()]:
            print(f"  {k:14}{v['st']:5}{v['n']}/{v['of']} " + " / ".join(("+" if d > 0 else "-") + ",".join(f"{nm(i)}({new['ind'][i]['v']}, z{new['ind'][i]['z']}, {new['ind'][i]['o']})" for i in x) for d, x in v["cl"]))
    with open(a.out, "w", encoding="utf-8") as f:
        json.dump(new, f, ensure_ascii=False, separators=(",", ":"))
    print("저장", a.out, os.path.getsize(a.out), "바이트")


if __name__ == "__main__":
    main()
