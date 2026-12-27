#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""테마별 공식 실물 자료 모음(관찰용). backtest/theme_watch.json 하나만 만든다.

  python tools/theme-watch.py --out backtest/theme_watch.json     # CI(theme-watch.yml · 주 1회)
  python tools/theme-watch.py --selftest                          # 네트워크 없이 계산만 시험

- 관찰용이다. 테마 경제 환경 판정(theme-env.py)·AI 종합 분석·순위·점수·매수 신호는 이 파일을 읽지 않는다. 앞으로도 별도 승인 없이 연결하지 않는다.
- 항목마다 출처·관측 기간·발표일·갱신 주기·이번에 받았는지(ok)·마지막으로 받은 날(got)을 적는다.
- 못 받으면 지난번 값을 그대로 두고 ok=false로 적는다. 추정값으로 채우지 않는다. 한 번도 못 받았으면 값 없이 '자료 부족'(na)이다.
- 발표일을 자료에서 확인하지 못하면 비워 둔다(화면에는 '확인 안 됨').
상태(st): shrink 실제 감소(1년 전보다 줄었음) · slow 성장 둔화(늘었지만 평소보다 느림) · mid 평소 수준 · fast 성장 가속 · na 자료 부족(평소와 비교할 기간이 모자람)
평소 = 최근 5년(60개월 · 20분기) 증가율의 가운데 값 ± 흩어진 정도(중앙절대편차)의 절반. 기존 theme-env.py와 같은 폭이다.
"""
import argparse, concurrent.futures as cf, csv, datetime as dt, importlib.util, io, json, os, re, statistics as sta, time, zipfile

HERE = os.path.dirname(os.path.abspath(__file__))
NOW = dt.date.today()


def mod(n, f):
    s = importlib.util.spec_from_file_location(n, os.path.join(HERE, f)); m = importlib.util.module_from_spec(s); s.loader.exec_module(m); return m


# 출처: 기관, 자료 이름, 주소, 갱신 주기
SRC = {
    "eu": ("유럽연합 통계국(Eurostat)", "제품별 무역 통계(EU 27개국과 그 밖의 나라 사이)", "https://ec.europa.eu/eurostat/web/international-trade-in-goods/database", "매달"),
    "eup": ("유럽연합 통계국(Eurostat)", "업종별 공장 생산 지수", "https://ec.europa.eu/eurostat/web/short-term-business-statistics", "매달"),
    "eus": ("유럽연합 통계국(Eurostat)", "서비스업 매출 지수(EU 27개국)", "https://ec.europa.eu/eurostat/web/short-term-business-statistics", "매달"),
    "eia8": ("미국 에너지정보청(EIA)", "발전소 등록 자료(EIA-860M)", "https://www.eia.gov/electricity/data/eia860m/", "매달"),
    "eia6": ("미국 에너지정보청(EIA)", "전력 판매 자료(EIA-861M)", "https://www.eia.gov/electricity/data/eia861m/", "매달"),
    "usa": ("미국 재무부 USAspending", "연방정부 계약 기록", "https://www.usaspending.gov/", "매일(국방부는 약 90일 늦게 공개)"),
    "cpuc": ("캘리포니아 공공사업위원회(CPUC)", "로보택시 분기 운행 보고", "https://www.cpuc.ca.gov/regulatory-services/licensing/transportation-licensing-and-analysis-branch/autonomous-vehicle-programs/quarterly-reporting", "분기"),
    "nsf": ("미국 국립과학재단(NSF)", "연구 과제 선정 기록", "https://www.nsf.gov/awardsearch/", "매일"),
    "twse": ("대만증권거래소", "상장사 월매출 공시", "https://openapi.twse.com.tw/", "매달"),
    "qfr": ("미국 인구조사국", "분기 기업 재무 조사(QFR)", "https://www.census.gov/econ/qfr/", "분기"),
    "qss": ("미국 인구조사국", "분기 서비스업 조사(QSS)", "https://www.census.gov/services/", "분기"),
    "bea": ("미국 경제분석국(BEA)", "개인소비지출", "https://www.bea.gov/data/consumer-spending/main", "매달"),
    "bls": ("미국 노동통계국(BLS)", "생산자물가", "https://www.bls.gov/ppi/", "매달"),
    "g17": ("미국 연방준비제도", "산업생산(G.17)", "https://www.federalreserve.gov/releases/g17/", "매달"),
    "fda": ("미국 식품의약국(FDA)", "의약품·의료기기 허가 기록", "https://open.fda.gov/", "매주"),
    "ctg": ("미국 국립보건원(NIH)", "임상시험 등록(ClinicalTrials.gov)", "https://clinicaltrials.gov/", "매일"),
    "mcd": ("미국 메디케어·메디케이드 센터(CMS)", "메디케이드 처방 기록", "https://www.medicaid.gov/medicaid/prescription-drugs/state-drug-utilization-data", "분기"),
}
# 항목: (이름, 출처, 셈, 단위, [테마], 헬스케어 세부 산업, 한 줄 설명)
#   셈 m3 = 최근 3개월 평균을 1년 전 같은 3개월과 비교 · m12 = 최근 12개월 합을 그 전 12개월과 비교 · q = 1년 전 같은 분기와 비교 · m1 = 1년 전 같은 달과 비교
W = {
    "eu_mem": ("메모리 반도체 수입", "eu", "m3", "유로", ["hbm"], "", "메모리 칩 전체예요. HBM만 따로 세지 않아요"),
    "tw_dram": ("대만 D램 회사 매출(난야·윈본드)", "twse", "m1", "대만달러", ["hbm"], "", "범용 D램 회사예요. HBM은 만들지 않아요"),
    "eu_gpu": ("그래픽카드·연산 장치 수입", "eu", "m3", "유로", ["ai_semi"], "", "AI 서버용 그래픽카드가 들어 있는 품목이에요"),
    "tw_tsmc": ("TSMC 매출", "twse", "m1", "대만달러", ["ai_semi"], "", "AI 칩을 대신 만드는 회사의 매출이에요"),
    "eu_cpu": ("연산용 반도체 수입", "eu", "m3", "유로", ["ai_semi"], "", "중앙처리장치와 AI 칩이 함께 들어 있어요"),
    "eu_srv": ("서버·컴퓨터 본체 수입", "eu", "m3", "유로", ["ai_infra"], "", "서버가 들어 있는 품목이에요"),
    "tw_srv": ("대만 서버 회사 매출(콴타·위윈·위스트론)", "twse", "m1", "대만달러", ["ai_infra", "datacenter"], "", "AI 서버를 조립하는 회사들이에요"),
    "eu_fib": ("광섬유 케이블 수입", "eu", "m3", "유로", ["optical"], "", "광케이블 자체예요. 광모듈은 따로 세지 않아요"),
    "eu_net": ("통신·네트워크 장비 수입", "eu", "m3", "유로", ["network", "optical"], "", "라우터·스위치·광모듈이 함께 들어 있어요"),
    "tw_net": ("대만 네트워크 장비 회사 매출(액톤)", "twse", "m1", "대만달러", ["network"], "", "데이터센터용 스위치를 만드는 회사예요"),
    "eu_seq": ("반도체 장비 수출입", "eu", "m3", "유로", ["semi_equip"], "", "EU가 사고판 반도체 제조장비예요. 노광장비 수출이 들어 있어요"),
    "eu_wfr": ("반도체 웨이퍼 수입", "eu", "m3", "유로", ["semi_equip"], "", "칩 공장이 쓰는 재료예요. 장비 자체는 아니에요"),
    "eu_trf": ("변압기·고압 배전반 수입", "eu", "m3", "유로", ["grid"], "", "전력망 장비 자체예요"),
    "tw_trf": ("대만 변압기 회사 매출(포춘 일렉트릭)", "twse", "m1", "대만달러", ["grid"], "", "미국에 변압기를 파는 회사예요"),
    "eia_batt": ("새로 켜진 배터리 저장장치 용량(미국)", "eia8", "m12", "MW", ["ess"], "", "발전소에 붙는 ESS를 그대로 센 값이에요"),
    "eu_batt": ("리튬이온 배터리 수입", "eu", "m3", "유로", ["ess"], "", "전기차용이 함께 들어 있어요"),
    "eia_solar": ("새로 켜진 태양광 발전소 용량(미국)", "eia8", "m12", "MW", ["solar"], "", "대형 태양광 발전소를 그대로 센 값이에요"),
    "eu_rob": ("산업용 로봇 수출입", "eu", "m3", "유로", ["robotics"], "", "EU가 사고판 산업용 로봇 팔 금액이에요"),
    "waymo": ("웨이모 로보택시 운행 횟수(캘리포니아)", "cpuc", "m3", "회", ["autonomous"], "", "운전자 없이 손님을 태운 횟수예요"),
    "eu_uran": ("우라늄 수입", "eu", "m12", "유로", ["uranium"], "", "천연·농축 우라늄 금액이에요"),
    "eu_rx": ("원자로 부품 수입", "eu", "m12", "유로", ["nuclear", "smr"], "", "원전 부품 금액이에요. SMR만 따로 세지 않아요"),
    "eu_li": ("리튬 화합물 수입", "eu", "m3", "유로", ["critical_min"], "", "배터리에 쓰는 탄산리튬·수산화리튬이에요. 값이 섞여 있어요"),
    "eu_cu": ("정련 구리 수입", "eu", "m3", "유로", ["copper"], "", "구리 자체예요. 구리값이 섞여 있어요"),
    "eu_sw": ("소프트웨어·IT 서비스 회사 매출(EU)", "eus", "m3", "지수", ["software"], "", "소프트웨어 개발과 IT 서비스 회사의 실제 매출이에요"),
    "eu_dat": ("데이터 처리·정보 서비스 회사 매출(EU)", "eus", "m3", "지수", ["datacenter"], "", "호스팅·데이터 처리·포털 회사의 실제 매출이에요"),
    "us_dod": ("미국 국방부 계약", "usa", "m12", "달러", ["defense"], "", "군인 급여·연금이 빠진, 회사와 맺은 계약이에요"),
    "us_space": ("미국 정부 우주 발사체·우주선 계약", "usa", "m12", "달러", ["space"], "", "민간 위성 사업은 빠져 있어요"),
    "eu_sat": ("우주선·위성·발사체 수출", "eu", "m12", "유로", ["space"], "", "EU가 다른 나라에 판 금액이에요. 몇 건에 크게 출렁여요"),
    "us_uas": ("미국 정부 드론 구매", "usa", "m12", "달러", ["drone"], "", "정부가 산 드론이에요"),
    "eu_uas": ("드론 수입", "eu", "m3", "유로", ["drone"], "", "0.25~25kg 드론이에요"),
    "us_cyb": ("미국 정부 정보보안 계약", "usa", "m12", "달러", ["cyber"], "", "정부 계약만이에요. 기업 구독 매출은 빠져 있어요"),
    "us_qnt": ("미국 정부 양자 관련 계약", "usa", "m12", "달러", ["quantum"], "", "계약 설명에 양자컴퓨팅·양자정보가 적힌 것만이에요. 금액이 작아 크게 출렁여요"),
    "eu_mag": ("희토류 영구자석 수입", "eu", "m3", "유로", ["rare_earth"], "", "모터에 쓰는 자석이에요"),
    "eia_sale": ("전력 판매액(미국)", "eia6", "m3", "달러", ["utilities"], "", "전력회사가 전기를 팔아 받은 돈이에요"),
    "eia_vol": ("전력 판매량(미국)", "eia6", "m3", "MWh", ["utilities"], "", "실제로 팔린 전기의 양이에요"),
    "qfr_ph": ("의약품 회사 매출", "qfr", "q", "달러", ["healthcare"], "pharma", "미국 의약품 제조 회사 전체의 실제 매출이에요"),
    "qfr_op": ("의약품 회사 영업이익", "qfr", "q", "달러", ["healthcare"], "pharma", "미국 의약품 제조 회사 전체의 실제 이익이에요"),
    "bea_rxs": ("처방약 지출", "bea", "m3", "달러", ["healthcare"], "pharma", "미국 사람들이 처방약에 쓴 돈이에요"),
    "bea_rxv": ("처방약 사용량", "bea", "m3", "달러(물가 뺌)", ["healthcare"], "pharma", "값 변화를 뺀 실제 사용량이에요"),
    "qss_hr": ("병원 매출", "qss", "q", "달러", ["healthcare"], "hosp", "미국 병원 전체의 실제 매출이에요"),
    "qss_hd": ("입원 일수", "qss", "q", "일", ["healthcare"], "hosp", "환자가 병원에 머문 날의 합이에요"),
    "qss_ar": ("외래 진료 매출", "qss", "q", "달러", ["healthcare"], "hosp", "의원·외래 진료의 실제 매출이에요"),
    "bea_dev": ("의료기기 지출", "bea", "m3", "달러", ["healthcare"], "dev", "개인이 산 의료기기예요. 병원이 산 로봇은 빠져 있어요"),
    "g17_dev": ("의료기기 생산", "g17", "m3", "지수", ["healthcare"], "dev", "미국 공장의 생산량이에요"),
    "eu_dev": ("의료기기 수입", "eu", "m3", "유로", ["healthcare"], "dev", "수술 기구·의료기기 금액이에요"),
    "fda_dev": ("의료기기 허가", "fda", "m12", "건", ["healthcare"], "dev", "FDA가 새로 허가한 의료기기 수예요"),
    "bls_ins": ("건강보험료 가격", "bls", "m3", "지수", ["healthcare"], "ins", "보험사가 받는 보험료 값이에요"),
    "bea_ins": ("보험료에서 보험금을 뺀 금액", "bea", "m3", "달러", ["healthcare"], "ins", "건강보험사에 남는 돈이에요"),
    "eu_mab": ("항체 의약품 수입", "eu", "m3", "유로", ["biotech"], "bio", "바이오 의약품 자체예요"),
    "fda_nme": ("신약 첫 승인", "fda", "m12", "건", ["biotech"], "bio", "FDA가 처음 승인한 신물질·생물의약품 수예요"),
    "ctg_p23": ("회사가 새로 시작한 2·3상 임상시험", "ctg", "q", "건", ["biotech"], "bio", "신약 개발의 뒷단계 임상 수예요"),
    "eu_glp": ("호르몬 의약품 수입", "eu", "m3", "유로", ["obesity"], "glp", "인슐린을 뺀 호르몬 약이에요. 비만약만 따로 세지 않아요"),
    "mcd_zep": ("젭바운드 처방(메디케이드)", "mcd", "q", "건", ["obesity"], "glp", "릴리의 비만약이에요"),
    "mcd_weg": ("위고비 처방(메디케이드)", "mcd", "q", "건", ["obesity"], "glp", "노보 노디스크의 비만약이에요"),
    # 3차 추가(docs/2026-12-27-theme-direct3-result.md): 최근 60개월(20분기)에 빈 칸이 없는 것만
    "eu_mem_kr": ("한국산 메모리 반도체 수입(EU)", "eu", "m3", "유로", ["hbm"], "", "EU가 한국에서 산 메모리 칩이에요. HBM만 따로 세지 않아요"),
    "nl_seq": ("네덜란드의 한국·대만행 반도체 장비 수출", "eu", "m3", "유로", ["semi_equip"], "", "노광장비가 들어 있는 품목이에요. 몇 대에 크게 출렁여요"),
    "eu_acc": ("컴퓨터 부품·가속기 보드 수입", "eu", "m3", "유로", ["ai_infra"], "", "AI 서버용 보드와 일반 컴퓨터 부품이 함께 들어 있어요"),
    "tw_cool": ("대만 서버 냉각·전원 회사 매출(AVC·델타)", "twse", "m1", "대만달러", ["ai_infra", "datacenter"], "", "AI 서버의 냉각 장치와 전원 장치를 만드는 회사예요"),
    "eu_fibr": ("광섬유 수입", "eu", "m3", "유로", ["optical"], "", "광케이블을 만드는 재료예요"),
    "tw_opt": ("대만 광부품 회사 매출(5개사)", "twse", "m1", "대만달러", ["optical"], "", "광모듈에 들어가는 레이저·칩을 만드는 회사예요"),
    "eu_trfp": ("변압기·전동기 공장 생산(EU)", "eup", "m3", "지수", ["grid"], "", "값이 아니라 생산한 양이에요. 전동기가 함께 들어 있어요"),
    "eu_hv": ("고압 전선 수입", "eu", "m3", "유로", ["grid"], "", "1,000볼트가 넘는 전선이에요"),
    "eu_fuel": ("원전 연료 수출입", "eu", "m12", "유로", ["nuclear", "smr", "uranium"], "", "EU가 사고판 원전용 핵연료예요. SMR만 따로 세지 않아요"),
    "eu_lift": ("운반·하역 기계 공장 생산(EU)", "eup", "m3", "지수", ["robotics"], "", "물류 자동화 기계와 크레인이 함께 들어 있어요. 로봇만 따로 세지 않아요"),
    "tw_rob": ("대만 로봇 부품 회사 매출(하이윈·에어텍)", "twse", "m1", "대만달러", ["robotics"], "", "로봇이 움직이는 데 쓰는 부품을 만드는 회사예요"),
    "eu_lidar": ("레이더·거리 측정기 수입", "eu", "m3", "유로", ["autonomous"], "", "라이다가 들어 있는 품목이에요. 자동차용만 따로 세지 않아요"),
    "us_cyb2": ("미국 정부 사이버보안 계약(설명 기준)", "usa", "m12", "달러", ["cyber"], "", "계약 설명에 사이버보안이 적힌 것이에요. 기업 구독 매출은 빠져 있어요"),
    "nsf_qnt": ("미국 양자컴퓨팅 새 연구 과제", "nsf", "q", "건", ["quantum"], "", "정부가 지원하는 연구 과제 수예요. 기업 매출이 아니에요"),
    "ctg_p1": ("회사가 새로 등록한 1상 임상시험", "ctg", "q", "건", ["biotech"], "bio", "신약 개발의 첫 단계 임상 수예요"),
    "dk_php": ("덴마크 의약품 공장 생산", "eup", "m3", "지수", ["obesity"], "glp", "위고비를 만드는 노보 노디스크가 있는 나라예요. 다른 약도 들어 있어요"),
    "eu_medp": ("의료용 전자기기 공장 생산(EU)", "eup", "m3", "지수", ["healthcare"], "dev", "영상 진단기 같은 전자 의료기기의 생산량이에요"),
}
EU = {"eu_mem": "m854232", "eu_gpu": "m847180", "eu_srv": "m847150", "eu_fib": "m854470", "eu_net": "m851762", "eu_seq": "m848620 x848620", "eu_trf": "m850421 m850422 m850423 m853720", "eu_batt": "m850760",
      "eu_rob": "m847950 m842870 x847950 x842870", "eu_uran": "m284420 m284410", "eu_uas": "m880622 m880623", "eu_mag": "m850511", "eu_dev": "m901890", "eu_mab": "m300215",
      "eu_cpu": "m854231", "eu_wfr": "m381800", "eu_rx": "m840140", "eu_li": "m283691 m282520", "eu_cu": "m740311", "eu_sat": "x880260", "eu_glp": "m300439"}
# 나라를 정해 받는 무역 [(보고국, 상대국, 1 수입 / 2 수출, 품목)] — 더해서 쓴다
_E, _X = "EU27_2020", "EXT_EU27_2020"
EUX = {"eu_mem_kr": [(_E, "KR", 1, "854232")], "nl_seq": [("NL", "KR", 2, "848620"), ("NL", "TW", 2, "848620")], "eu_acc": [(_E, _X, 1, "847330")], "eu_fibr": [(_E, _X, 1, "900110")], "eu_hv": [(_E, _X, 1, "854460")],
       "eu_fuel": [(_E, _X, 1, "840130"), (_E, _X, 2, "840130")], "eu_lidar": [(_E, _X, 1, "852610"), (_E, _X, 1, "901510")]}
EUP = {"eu_trfp": (_E, "C2711"), "eu_lift": (_E, "C2822"), "eu_medp": (_E, "C266"), "dk_php": ("DK", "C21")}      # 공장 생산 지수(업종)
TWS = {"tw_cool": ("3017", "2308"), "tw_opt": ("2455", "3450", "3081", "4979", "3363"), "tw_rob": ("2049", "1590"), "tw_dram": ("2408", "2344"), "tw_tsmc": ("2330",), "tw_srv": ("2382", "6669", "3231"), "tw_net": ("2345",), "tw_trf": ("1519",)}
USQ = {"us_dod": "dod", "us_space": "space", "us_uas": "uas", "us_cyb": "cyb", "us_qnt": "qnt"}


# ── 계산 ──────────────────────────────────────────────────────────────
def shift(d, n):
    y, m = int(d[:4]), int(d[5:7]) + n; y += (m - 1) // 12; return f"{y}-{(m - 1) % 12 + 1:02d}-01"


def growth(s, tf):
    """{관측월: 값} → {관측월: 전년 대비 %}. 빈 달이 있으면 그 달은 셈하지 않는다(채우지 않는다)."""
    n = {"m3": 3, "m12": 12}.get(tf, 1); o = {}
    for d in sorted(s):
        a = [s.get(shift(d, -i)) for i in range(n)]; b = [s.get(shift(d, -i - 12)) for i in range(n)]
        if None in a or None in b or sum(b) <= 0: continue
        o[d] = (sum(a) / sum(b) - 1) * 100
    return o


def judge(g, q):
    """평소와 비교. q=분기 자료. 비교 기간이 3년(36개월·12분기)보다 짧으면 자료 부족."""
    k = sorted(g)
    if not k: return None
    v = g[k[-1]]; a = [g[d] for d in k[-(20 if q else 60):]]; o = {"o": k[-1][:7], "v": round(v, 1), "c": len(a), "h": [round(g[d], 1) for d in k[-24:]]}
    if len(a) < (12 if q else 36): o["st"] = "na"; return o
    md = sta.median(a); sd = sta.median([abs(x - md) for x in a]) * 1.4826
    o.update(md=round(md, 1), lo=round(md - .5 * sd, 1), hi=round(md + .5 * sd, 1))
    o["st"] = "shrink" if v < 0 else "slow" if v < md - .5 * sd else "fast" if v > md + .5 * sd else "mid"
    return o


def census(b):
    """인구조사국 경제지표 압축 파일(QSS·QFR). (업종 이름표, 자료 이름표, {(업종, 자료, 계절조정): {관측월: 값}}). 오차 자료 줄은 뺀다."""
    z = zipfile.ZipFile(io.BytesIO(b)); sec, T, rows, hdr = "", {}, [], None
    for r in csv.reader(z.read(next(n for n in z.namelist() if n.lower().endswith(".csv"))).decode("utf-8", "replace").splitlines()):
        if sec == "DATA":
            if hdr is None: hdr = r
            elif len(r) == len(hdr): rows.append(r)
        elif len([x for x in r if x]) == 1 and re.fullmatch(r"[A-Z][A-Z /-]+", r[0]): sec = r[0]; T[sec] = []
        elif r and sec: T[sec].append(r)
    ix = {h: i for i, h in enumerate(hdr)}; tab = lambda k: {r[0]: (r[1], r[2]) for r in T[k] if len(r) > 2 and r[0].isdigit()}; cat, typ, per, o = tab("CATEGORIES"), tab("DATA TYPES"), {}, {}
    for r in T["TIME PERIODS"]:
        q = len(r) > 1 and re.fullmatch(r"Q([1-4])\D?(\d{4})", r[1])
        if q: per[r[0]] = f"{q[2]}-{int(q[1]) * 3:02d}-01"
    for r in rows:
        if ("et_idx" in ix and r[ix["et_idx"]] != "0") or r[ix["cat_idx"]] not in cat or r[ix["dt_idx"]] not in typ: continue
        v, d = r[ix["val"]].replace(",", ""), per.get(r[ix["per_idx"]])
        if d and re.fullmatch(r"-?\d+(\.\d+)?", v): o.setdefault((cat[r[ix["cat_idx"]]][0], typ[r[ix["dt_idx"]]][0], r[ix["is_adj"]]), {})[d] = float(v)
    return cat, typ, o


# ── 받기 ──────────────────────────────────────────────────────────────
def load(out):
    p = os.path.join(out, "x"); T, H = mod("td", "theme-direct.py"), mod("hc", "hc-collect.py"); T.OUT = H.OUT = out; T.NOW = NOW; H.Y = NOW.year
    J = lambda n: json.load(open(os.path.join(out, n + ".json")))
    get, page = T.get, T.page
    S, REL, ERR, RAW = {}, {}, {}, {}

    def eu():
        T.comext(); D = J("COMEXT"); REL["eu"] = D.pop("_upd", None)
        for i, ks in EU.items():
            P = [D.get(k, {}) for k in ks.split()]
            if i in ("eu_rob", "eu_uas") or len(P) == 1: S[i] = {d: sum(p[d] for p in P if d in p) for d in sorted({d for p in P for d in p})}      # 2022년에 품목이 갈라졌거나 새로 생긴 것
            else: S[i] = {d: sum(p[d] for p in P) for d in sorted(set.intersection(*[set(p) for p in P]))}

    def eus():
        T.eusvc(); D = J("EUSVC"); REL["eus"] = D.pop("_upd", None); S["eu_sw"], S["eu_dat"] = D["M|J62|CA"], D["M|J63|CA"]

    def jst(u):
        j = json.loads(get(u, to=120)[2]); ti = j["dimension"]["time"]["category"]["index"]; return {t + "-01": j["value"][str(k)] for t, k in ti.items() if j["value"].get(str(k)) is not None}, str(j.get("updated"))[:10]

    def eux():
        for i, L in EUX.items():
            try: P = [jst(f"https://ec.europa.eu/eurostat/api/comext/dissemination/statistics/1.0/data/ds-045409?format=JSON&lang=en&freq=M&reporter={a}&partner={b}&flow={c}&indicators=VALUE_IN_EUROS&product={p}&sinceTimePeriod={NOW.year - 9}-01")[0] for a, b, c, p in L]; S[i] = {t: sum(p[t] for p in P) for t in sorted(set.intersection(*[set(p) for p in P]))}
            except Exception as e: ERR[i] = f"{type(e).__name__} {str(e)[:80]}"

    def eup():
        for i, (g, n) in EUP.items():
            for ad in ("CA", "SCA", "NSA"):
                try: v, up = jst(f"https://ec.europa.eu/eurostat/api/dissemination/statistics/1.0/data/sts_inpr_m?format=JSON&lang=en&freq=M&nace_r2={n}&s_adj={ad}&unit=I21&geo={g}&sinceTimePeriod={NOW.year - 9}")
                except Exception as e: ERR[i] = f"{type(e).__name__} {str(e)[:80]}"; continue
                if v: S[i] = v; REL["eup"] = up; break

    def nsf():
        o = {}
        for y in range(NOW.year - 7, NOW.year + 1):
            for k in range(4):
                a, b = dt.date(y, k * 3 + 1, 1), dt.date(y, k * 3 + 3, (31, 30, 30, 31)[k])
                if b >= NOW: continue
                o[f"{y}-{k * 3 + 3:02d}-01"] = int(json.loads(get(f"https://api.nsf.gov/services/v1/awards.json?keyword=%22quantum+computing%22&dateStart={a:%m/%d/%Y}&dateEnd={b:%m/%d/%Y}&printFields=id&rpp=1")[2])["response"]["metadata"]["totalCount"]); time.sleep(.35)
        S["nsf_qnt"] = o; REL["nsf"] = NOW.isoformat()

    def eia8():
        T.eia860(); D = J("EIA860"); REL["eia8"] = httpdate(D.get("_mod")); end = max(D["Operating|solar"])
        for i, k in (("eia_batt", "Operating|batt"), ("eia_solar", "Operating|solar")):
            s = D[k]; d = "2010-01-01"; o = {}
            while d <= end: o[d] = s.get(d, 0.0); d = shift(d, 1)                 # 등록 원장이라 그달 새 발전소가 없으면 0이 맞다
            S[i] = o

    def eia6():
        R = T.eia861(); D = J("EIA861_MonthlyStates"); h = [" ".join(str(r[j]) for r in D["head"]) for j in range(len(D["head"][0]))]
        m = re.search(r"sales_revenue\.xlsx [\d,]+바이트 · 갱신 ([^·]+)", R); REL["eia6"] = httpdate(m and m.group(1).strip())
        L = [i for i, x in enumerate(D["head"][0]) if "TOTAL" in str(x).upper()]; j0 = L[-1] if L else len(h) - 4
        rv = next(j for j in range(j0, len(h)) if "evenue" in h[j]); sl = next(j for j in range(j0, len(h)) if "ales" in h[j]); a, b, n = {}, {}, {}
        for r in D["rows"]:
            try: d = f"{int(float(r[0]))}-{int(float(r[1])):02d}-01"; x, y = float(r[rv]), float(r[sl])
            except (TypeError, ValueError): continue
            a[d] = a.get(d, 0) + x; b[d] = b.get(d, 0) + y; n[d] = n.get(d, 0) + 1
        ok = {d for d in n if n[d] >= 50}; S["eia_sale"] = {d: v * 1000 for d, v in a.items() if d in ok}; S["eia_vol"] = {d: v for d, v in b.items() if d in ok}

    def usa():
        T.misc(); D = J("USA"); cut = shift(NOW.strftime("%Y-%m-01"), -4)
        for i, k in USQ.items():
            if k in D: S[i] = {d: v for d, v in D[k].items() if d <= (cut if k in ("dod", "space", "uas", "qnt") else shift(cut, 2))}
            else: ERR[i] = "계약 기록 응답 없음"
        try:                                                                 # 설명에 cybersecurity가 적힌 계약. 국방부 몫이 늦게 공개돼 최근 석 달은 뺀다
            v = {}
            for x in json.loads(get("https://api.usaspending.gov/api/v2/search/spending_over_time/", {"group": "month", "filters": {"keywords": ["cybersecurity"], "award_type_codes": ["A", "B", "C", "D"], "time_period": [{"start_date": f"{NOW.year - 9}-10-01", "end_date": NOW.isoformat()}]}}, to=120)[2])["results"]:
                fy, m = int(x["time_period"]["fiscal_year"]), int(x["time_period"]["month"]); v[f"{fy - 1 if m <= 3 else fy}-{(m + 8) % 12 + 1:02d}-01"] = float(x["aggregated_amount"])
            S["us_cyb2"] = {d: a for d, a in v.items() if d <= cut}
        except Exception as e: ERR["us_cyb2"] = f"{type(e).__name__} {str(e)[:80]}"
        REL["usa"] = NOW.isoformat()

    def twse():
        R = list(csv.DictReader(io.StringIO(get("https://mopsfin.twse.com.tw/opendata/t187ap05_L.csv")[2].decode("utf-8-sig", "replace"))))
        ym = R[0]["資料年月"]; d = f"{int(ym[:-2]) + 1911}-{ym[-2:]}-01"; od = R[0]["出表日期"]; REL["twse"] = f"{int(od[:-4]) + 1911}-{od[-4:-2]}-{od[-2:]}"; by = {r["公司代號"].strip(): r for r in R}
        try: by.update({r["公司代號"].strip(): r for r in csv.DictReader(io.StringIO(get("https://mopsfin.twse.com.tw/opendata/t187ap05_O.csv")[2].decode("utf-8-sig", "replace"))) if r["資料年月"] == ym})      # 장외 시장. 같은 달 자료만
        except Exception as e: print("  대만 장외", type(e).__name__, str(e)[:80])
        for i, cs in TWS.items():
            try: RAW[i] = {d: sum(float(by[c]["營業收入-當月營收"]) for c in cs) * 1000, shift(d, -12): sum(float(by[c]["營業收入-去年當月營收"]) for c in cs) * 1000}
            except Exception as e: ERR[i] = f"{type(e).__name__} {str(e)[:60]}"

    def cpuc():
        h = page(SRC["cpuc"][2]); L = [a for a in re.findall(r'href="([^"]+\.zip[^"]*)"', h) if re.search(r"(?i)waymo", a) and not re.search(r"(?i)pilot|drivered", a.split("/")[-1])]; o = {}; have = RAW.get("_waymo", {}); miss = []
        for a in dict.fromkeys(L):
            u = a if a.startswith("http") else "https://www.cpuc.ca.gov" + a
            try:
                z = zipfile.ZipFile(io.BytesIO(get(u, cap=1_500_000_000, to=240)[2]))
                for i in z.infolist():
                    if re.search(r"(?i)AV_Month(-Level|ly_Level|_Level)?_Part", i.filename) and i.filename.lower().endswith(".csv") and not re.search(r"(?i)tract|drivered", i.filename):
                        for r in csv.DictReader(io.StringIO(z.read(i).decode("utf-8-sig", "replace"))):
                            try: d = f"{int(r['Year'])}-{int(r['Month']):02d}-01"; v = float(str(r["TotalTrips"]).replace(",", ""))
                            except (KeyError, TypeError, ValueError): continue
                            o[d] = max(o.get(d, 0), v)
            except Exception as e: miss.append(f"{u.split('/')[-1][:50]} {str(e)[:50]}")
        print("  웨이모", len(L), "파일", miss[:4], {k: int(v) for k, v in sorted(o.items())})
        if not o: raise RuntimeError("월별 운행 횟수를 찾지 못함")
        S["waymo"] = o

    def cens():
        zp = lambda c: census(get(f"https://www.census.gov/econ_getzippedfile/?programCode={c}", cap=400_000_000, to=180)[2])
        c, t, Q = zp("QSS")
        for i, k in (("qss_hr", ("622A", "QREV")), ("qss_hd", ("622A", "INPAT")), ("qss_ar", ("621A", "QREV"))):
            m = [s for (a, b, *x), s in Q.items() if a == k[0] and b == k[1] and "yes" not in x and "1" not in x]
            if m: S[i] = max(m, key=len)
            else: ERR[i] = "QSS 계열 없음"
        c, t, Q = zp("QFR"); ph = [a for a, b in c.values() if re.search(r"(?i)pharmaceutical", b)]; print("  QFR 의약품", ph, [(a, b[:40]) for a, b in t.values()][:14])
        for i, pat in (("qfr_ph", r"(?i)^net sales, receipts"), ("qfr_op", r"(?i)^income \(loss\) from operations")):
            tp = [a for a, b in t.values() if re.search(pat, b.strip())]; m = [s for (a, b, *_), s in Q.items() if a in ph and b in tp]; print("   ", i, tp, [len(x) for x in m])
            if m: S[i] = max(m, key=len)
            else: ERR[i] = "QFR 계열 없음"

    def bea():
        H.bea(); D = J("BEA")["s"]
        for i, k in (("bea_rxs", "DRXDRC"), ("bea_rxv", "DRXDRA"), ("bea_dev", "DTMERC"), ("bea_ins", "DMINRC")):
            if k in D: S[i] = D[k]
            else: ERR[i] = f"{k} 계열 없음"

    def bls():
        ES = mod("es", "econ_sources.py"); o, _ = ES.bls_v1(["PCU524114524114"], NOW.year - 9, NOW.year); S["bls_ins"] = {f"{d:%Y-%m}-01": float(v) for d, v in o["PCU524114524114"].dropna().items()}

    def g17():
        H.g17(); S["g17_dev"] = J("G17")["N3391"]

    def fda():
        H.fda(); D = J("FDA"); REL["fda"] = D["export"]; last = shift(D["export"][:7] + "-01", -1); fill = lambda s: {d: float(s.get(d, 0)) for d in rng("2010-01-01", last)}
        S["fda_nme"] = fill(D["nme"]); dv = D["dev"]; S["fda_dev"] = fill({k: dv.get("510k", {}).get(k, 0) + dv.get("pma", {}).get(k, 0) for k in {**dv.get("510k", {}), **dv.get("pma", {})}})
        if D["dev"].get("err"): S.pop("fda_dev"); ERR["fda_dev"] = "일부 해를 못 받음"

    def ctg():
        S["ctg_p23"], S["ctg_p1"] = ctgq("PHASE2 OR PHASE3"), ctgq("PHASE1"); REL["ctg"] = NOW.isoformat()

    def ctgq(ph):
        b = "https://clinicaltrials.gov/api/v2/studies?countTotal=true&pageSize=1&fields=NCTId&filter.advanced="; o = {}
        for y in range(NOW.year - 7, NOW.year + 1):
            for k in range(4):
                a, e = f"{y}-{k * 3 + 1:02d}-01", f"{y}-{k * 3 + 3:02d}-{(31, 30, 30, 31)[k]}"
                if e >= NOW.isoformat(): continue
                o[f"{y}-{k * 3 + 3:02d}-01"] = H.J(get(b + H.q(f"AREA[StudyFirstPostDate]RANGE[{a},{e}] AND AREA[LeadSponsorClass]INDUSTRY AND AREA[Phase]({ph})"))[2])["totalCount"]; time.sleep(.35)
        return o

    def mcd():
        I = H.mcat("State Drug Utilization Data"); ys = {int(m[1]): v for t, v in I.items() for m in [re.search(r"State Drug Utilization Data (20\d\d)$", t.strip())] if m}
        for i, g in (("mcd_zep", "ZEPBOUND"), ("mcd_weg", "WEGOVY")):
            o = {}
            for y in range(NOW.year - 6, NOW.year + 1):
                if y not in ys: continue
                for r in H.dk(ys[y], [("state", "XX", "="), ("product_name", g + "%", "like")], ["product_name", "quarter", "number_of_prescriptions", "utilization_type"]).get("results", []):
                    try: d = f"{y}-{int(float(r['quarter'])) * 3:02d}-01"; o[d] = o.get(d, 0) + float(r["number_of_prescriptions"])
                    except (TypeError, ValueError): pass
                time.sleep(.25)
            S[i] = o

    def cal():
        """발표일: 인구조사국·노동통계국 공식 일정표, 연준 발표문. 오늘까지 나온 것 중 가장 새 것."""
        mm = {m: n for n, m in enumerate("January February March April May June July August September October November December".split(), 1)}
        dd = lambda m, d, y: dt.date(int(y), mm[m], int(d)).isoformat()
        for y in (NOW.year, NOW.year - 1):
            try: x = T.txt(page(f"https://www.census.gov/economic-indicators/calendar-listview-{y}.html"))
            except Exception as e: print("  일정표", y, str(e)[:80]); continue
            for k, pat in (("qfr", r"Quarterly Financial Report--Manufacturing"), ("qss", r"Quarterly Services Survey|Quarterly Services")):
                c = [dd(*m) for m in re.findall(pat + r".{0,90}?([A-Z][a-z]+) (\d{1,2}), (20\d\d)", x) if m[0] in mm]; c = [q for q in c if q <= NOW.isoformat()]
                if c and k not in REL: REL[k] = max(c)
        # 분기 서비스업 조사는 별도 일정표(속보·본보고), 소비지출은 경제분석국 자료 쪽의 '이번 발표' 날짜
        any_ = lambda x: [q for q in (dd(*m) for m in re.findall(r"([A-Z][a-z]+) (\d{1,2}), (20\d\d)", x) if m[0] in mm) if q <= NOW.isoformat()]
        for k, u, pat in (("qss", "https://www.census.gov/services/release_schedule.html", r"Quarterly Services Report 20.*"), ("bea", SRC["bea"][2], r"Current release:(?:&nbsp;|\s)*[A-Z][a-z]+ \d{1,2}, 20\d\d")):
            try:
                x = T.txt(page(u)); m = re.search(pat, x, re.S); c = any_(m.group(0)) if m else []; print("  발표일", k, c[-3:], (m.group(0) if m else x)[:160].replace("\n", " "))
                if c: REL[k] = max(c)
            except Exception as e: print("  발표일", k, str(e)[:80])
        for y, m in ((NOW.year, NOW.month), ((NOW.replace(day=1) - dt.timedelta(1)).year, (NOW.replace(day=1) - dt.timedelta(1)).month)):
            try: x = T.txt(page(f"https://www.bls.gov/schedule/{y}/{m:02d}_sched_list.htm"))
            except Exception as e: print("  일정표 노동통계국", str(e)[:80]); continue
            c = [dd(*q) for q in re.findall(r"([A-Z][a-z]+) (\d{2}), (20\d\d) \d\d:\d\d [AP]M Producer Price Index", x) if q[0] in mm]; c = [q for q in c if q <= NOW.isoformat()]
            if c and "bls" not in REL: REL["bls"] = max(c)
        try:
            x = T.txt(get("https://www.federalreserve.gov/releases/g17/current/default.htm")[2].decode("utf-8", "replace")); m = re.search(r"(?i)release date:?\s*([A-Z][a-z]+) (\d{1,2}), (20\d\d)", x); REL["g17"] = dd(*m.groups()) if m else None
        except Exception as e: print("  발표일 연준", str(e)[:80])

    def rng(a, b):
        while a <= b: yield a; a = shift(a, 1)

    def httpdate(x):
        try: return dt.datetime.strptime(x[5:16], "%d %b %Y").date().isoformat()
        except Exception: return None

    JB = {"eu": eu, "eux": eux, "eup": eup, "nsf": nsf, "eus": eus, "eia8": eia8, "eia6": eia6, "usa": usa, "twse": twse, "cpuc": cpuc, "qss": cens, "bea": bea, "bls": bls, "g17": g17, "fda": fda, "ctg": ctg, "mcd": mcd, "cal": cal}

    def run(k):
        t = time.time()
        try: JB[k](); return f"{k} 완료 {time.time() - t:.0f}초"
        except Exception as e: ERR["#" + k] = f"{type(e).__name__} {str(e)[:120]}"; return f"{k} 실패 {ERR['#' + k]} {time.time() - t:.0f}초"
    with cf.ThreadPoolExecutor(7) as ex:
        for r in ex.map(run, JB): print(" ", r, flush=True)
    return S, REL, ERR, RAW


# ── 묶기 ──────────────────────────────────────────────────────────────
def build(S, REL, ERR, RAW, old):
    P, raw, today = (old or {}).get("i", {}), dict((old or {}).get("raw", {})), NOW.isoformat(); I = {}
    for i, v in RAW.items():                                                   # 최신 달만 주는 자료는 우리가 받은 달을 쌓는다. 이미 있는 달은 고치지 않는다
        raw[i] = {**v, **raw.get(i, {})}; S[i] = raw[i]
    for i, (nm, s, tf, u, th, hc, say) in W.items():
        b = {"n": nm, "s": s, "t": tf, "u": u, "th": th, "say": say, **({"hc": hc} if hc else {})}; j = judge(growth(S[i], tf), tf == "q") if S.get(i) else None; p = P.get(i, {})
        if j: j["a"] = float(f"{S[i][j['o'] + '-01']:.4g}"); I[i] = {**b, **j, "ok": True, "got": today, "r": REL.get(s) or (p.get("r") if p.get("o") == j["o"] else None)}
        else: I[i] = {**{k: p[k] for k in ("o", "v", "c", "h", "md", "lo", "hi", "st", "a", "got", "r") if k in p}, **b, "ok": False, "err": ERR.get(i) or ERR.get("#" + {"qfr": "qss"}.get(s, s)) or "계산할 자료 없음"}; I[i].setdefault("st", "na")
    return {"meta": {"ver": "2026-12-27", "gen": today, "use": "관찰용 — 테마 판정·순위·점수·매수 신호에 쓰지 않음", "ok": sum(x["ok"] for x in I.values()), "all": len(I)},
            "src": {k: list(v) for k, v in SRC.items()}, "i": I, "raw": raw}


def selftest():
    s = {shift("2015-01-01", k): 100 * 1.01 ** k for k in range(130)}; g = growth(s, "m3"); j = judge(g, False); assert abs(j["v"] - (1.01 ** 12 - 1) * 100) < .1 and j["st"] == "mid", j
    a = dict(s); [a.update({d: a[d] * .5}) for d in sorted(a)[-3:]]; assert judge(growth(a, "m3"), False)["st"] == "shrink"
    a = dict(s); [a.update({d: a[d] * .97}) for d in sorted(a)[-3:]]; assert judge(growth(a, "m3"), False)["st"] == "slow"
    a = dict(s); [a.update({d: a[d] * 1.2}) for d in sorted(a)[-3:]]; assert judge(growth(a, "m3"), False)["st"] == "fast"
    a = dict(s); a.pop(sorted(a)[-2]); assert sorted(a)[-1] not in growth(a, "m3"), "빈 달을 채워 셈함"
    assert judge(growth({k: s[k] for k in sorted(s)[:30]}, "m3"), False)["st"] == "na"
    o = build({"eu_mem": s}, {"eu": "2026-12-16"}, {"#eia8": "HTTPError"}, {"tw_tsmc": {"2026-11-01": 2.0, "2025-11-01": 1.0}}, {"i": {"eia_batt": {"v": 5.0, "st": "mid", "o": "2026-09", "got": "2026-12-01"}}, "raw": {"tw_tsmc": {"2025-11-01": 1.6}}})
    I = o["i"]; assert I["eu_mem"]["n"] == W["eu_mem"][0] and I["eu_mem"]["c"] == 60, "이름이 덮임"; assert I["eu_mem"]["ok"] and I["eu_mem"]["r"] == "2026-12-16"; assert not I["eia_batt"]["ok"] and I["eia_batt"]["v"] == 5.0 and I["eia_batt"]["got"] == "2026-12-01" and I["eia_batt"]["err"] == "HTTPError"
    assert I["tw_tsmc"]["v"] == 25.0 and I["tw_tsmc"]["st"] == "na", I["tw_tsmc"]; assert "v" not in I["waymo"] and I["waymo"]["st"] == "na"
    b = io.BytesIO(); z = zipfile.ZipFile(b, "w"); z.writestr("Q-mf.csv", "CATEGORIES\ncat_idx,cat_code,cat_desc,cat_indent\n1,622A,Hospitals,0\n\nDATA TYPES\ndt_idx,dt_code,dt_desc,dt_unit\n1,QREV,Revenue,M\n\nTIME PERIODS\nper_idx,per_name\n1,Q3-2026\n\nDATA\nper_idx,cat_idx,dt_idx,et_idx,geo_idx,is_adj,val\n1,1,1,0,1,0,477800\n1,1,1,1,1,0,9.9\n"); z.close()
    assert census(b.getvalue())[2] == {("622A", "QREV", "0"): {"2026-09-01": 477800.0}}, census(b.getvalue())
    assert set(EU) | set(EUX) | set(EUP) | set(TWS) | set(USQ) <= set(W) and all(w[1] in SRC for w in W.values()); print("자체 시험 통과 — 상태 5가지·빈 달·지난 값 보존·받은 달 안 고침")


if __name__ == "__main__":
    a = argparse.ArgumentParser(); a.add_argument("--out", default="/tmp/theme_watch.json"); a.add_argument("--tmp", default="/tmp/tw"); a.add_argument("--selftest", action="store_true"); a.add_argument("--print", action="store_true"); a = a.parse_args()
    if a.selftest: selftest(); raise SystemExit
    os.makedirs(a.tmp, exist_ok=True); old = json.load(open(a.out)) if os.path.exists(a.out) else None
    D = build(*load(a.tmp), old); m = D["meta"]; print(f"받은 항목 {m['ok']}/{m['all']}"); [print("  못 받음", k, v["err"]) for k, v in D["i"].items() if not v["ok"]]
    if m["ok"] < len(W) // 2: print("절반도 못 받아 파일을 바꾸지 않는다"); raise SystemExit(1)
    with open(a.out, "w") as f: json.dump(D, f, ensure_ascii=False, separators=(",", ":"))
    if a.print: print("JSON " + json.dumps(D, ensure_ascii=False, separators=(",", ":")))
