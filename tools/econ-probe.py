#!/usr/bin/env python3
"""자료원 접속 점검(진단 전용) — CI 러너에서 후보 주소가 실제로 열리는지·형식이 무엇인지 한 줄씩 찍는다.
수집·저장은 하지 않는다. User-Agent는 일반 브라우저 문자열만 쓴다(프로젝트·개인 정보 없음)."""
import sys, time, urllib.request, urllib.error, ssl, gzip, io, json

UA = {"User-Agent": "Mozilla/5.0", "Accept": "*/*"}
C = [
  # ── 주택(인구조사국 파일·대체 경로)
  ("census_nrc_xlsx", "https://www.census.gov/construction/nrc/xls/newresconst.xlsx"),
  ("census_starts_cust", "https://www.census.gov/construction/nrc/xls/starts_cust.xlsx"),
  ("census_permits_cust", "https://www.census.gov/construction/nrc/xls/permits_cust.xlsx"),
  ("census_nrs_xlsx", "https://www.census.gov/construction/nrs/xls/newressales.xlsx"),
  ("census_sales_cust", "https://www.census.gov/construction/nrs/xls/sales_cust.xlsx"),
  ("census_cur_starts", "https://www.census.gov/econ/currentdata/export/csv?programCode=RESCONST&timeSlotType=12&startYear=2023&endYear=2026&categories[]=STARTS&dataType=TOTAL&geoLevel=US&adjusted=1&notAdjusted=0&errorData=0"),
  ("census_cur_starts2", "https://www.census.gov/econ/currentdata/export/csv?programCode=RESCONST&timeSlotType=12&startYear=2023&endYear=2026&categories=STARTS&dataType=TOTAL&geoLevel=US&adjusted=1&notAdjusted=0&errorData=0"),
  ("census_marts_cur", "https://www.census.gov/econ/currentdata/export/csv?programCode=MARTS&timeSlotType=12&startYear=2023&endYear=2026&categories[]=44X72&dataType=SM&geoLevel=US&adjusted=1&notAdjusted=0&errorData=0"),
  ("census_c30_priv", "https://www.census.gov/construction/c30/xlsx/privsatime.xlsx"),
  ("census_eits_nokey", "https://api.census.gov/data/timeseries/eits/resconst?get=cell_value,time_slot_id,category_code,data_type_code&time=from+2025"),
  ("freddie_pmms", "https://www.freddiemac.com/pmms/docs/PMMS_history.csv"),
  ("realtor_inv", "https://econdata.s3-us-west-2.amazonaws.com/Reports/Core/RDC_Inventory_Core_Metrics_Country_History.csv"),
  ("redfin_nat", "https://redfin-public-data.s3.us-west-2.amazonaws.com/redfin_market_tracker/us_national_market_tracker.tsv000.gz"),
  ("zillow_inv", "https://files.zillowstatic.com/research/public_csvs/invt_fs/Metro_invt_fs_uc_sfrcondo_sm_month.csv"),
  ("fred_houst", "https://fred.stlouisfed.org/graph/fredgraph.csv?id=HOUST"),
  # ── 에너지(EIA 공개 XLS)
  ("eia_crude_stk", "https://www.eia.gov/dnav/pet/hist_xls/WCESTUS1w.xls"),
  ("eia_crude_prod", "https://www.eia.gov/dnav/pet/hist_xls/WCRFPUS2w.xls"),
  ("eia_ng_stor", "https://www.eia.gov/dnav/ng/hist_xls/NW2_EPG0_SWO_R48_BCFw.xls"),
  ("eia_wti", "https://www.eia.gov/dnav/pet/hist_xls/RWTCd.xls"),
  ("eia_hh", "https://www.eia.gov/dnav/ng/hist_xls/RNGWHHDd.xls"),
  # ── 연준·뉴욕연은·BLS
  ("fed_g17_ip", "https://www.federalreserve.gov/releases/g17/ipdisk/ip_sa.txt"),
  ("fed_g17_cap", "https://www.federalreserve.gov/releases/g17/ipdisk/utl_sa.txt"),
  ("fed_h8_zip", "https://www.federalreserve.gov/datadownload/Output.aspx?rel=H8&filetype=zip"),
  ("nyfed_gscpi", "https://www.newyorkfed.org/medialibrary/research/interactives/gscpi/downloads/gscpi_data.xlsx"),
  ("bls_v1", "https://api.bls.gov/publicAPI/v1/timeseries/data/CES3133440001"),
  # ── 지정학·물류
  ("gpr_daily", "https://www.matteoiacoviello.com/gpr_files/data_gpr_daily_recent.xls"),
  ("gpr_monthly", "https://www.matteoiacoviello.com/gpr_files/data_gpr_export.xls"),
  ("gdelt_doc", "https://api.gdeltproject.org/api/v2/doc/doc?query=sanctions%20sourcelang:english&mode=timelinevol&format=json&timespan=1m"),
  ("portwatch_choke", "https://services9.arcgis.com/weJ1QsnbMYJlCHdG/arcgis/rest/services/Daily_Chokepoints_Data/FeatureServer/0/query?where=1%3D1&outFields=*&resultRecordCount=3&orderByFields=date+DESC&f=json"),
  ("portwatch_hub", "https://portwatch.imf.org/api/search/v1/collections/dataset/items?limit=50"),
  ("nrc_status", "https://www.nrc.gov/reading-rm/doc-collections/event-status/reactor-status/powerreactorstatusforlast365days.txt"),
  ("tsa", "https://www.tsa.gov/travel/passenger-volumes"),
  ("comtrade_prev", "https://comtradeapi.un.org/public/v1/preview/C/M/HS?reporterCode=410&period=202409&cmdCode=8542&flowCode=X&partnerCode=0"),
  # ── 채용(공개 채용 게시판 API)
  ("gh_rocketlab", "https://boards-api.greenhouse.io/v1/boards/rocketlab/jobs"),
  ("gh_joby", "https://boards-api.greenhouse.io/v1/boards/jobyaviation/jobs"),
  ("gh_coreweave", "https://boards-api.greenhouse.io/v1/boards/coreweave/jobs"),
  ("gh_oklo", "https://boards-api.greenhouse.io/v1/boards/oklo/jobs"),
  ("lever_palantir", "https://api.lever.co/v0/postings/palantir?mode=json&limit=5"),
  # ── 한국(키 필요 여부만)
  ("datagokr", "https://apis.data.go.kr/1220000/nitemtrade/getNitemtradeList?strtYymm=202501&endYymm=202501&hsSgn=8542"),
]

def probe(name, url):
    t0 = time.time()
    try:
        req = urllib.request.Request(url, headers=UA)
        with urllib.request.urlopen(req, timeout=25) as r:
            b = r.read(400000); code = r.status; ct = r.headers.get("Content-Type", "")
    except urllib.error.HTTPError as e:
        b = e.read(300) if hasattr(e, "read") else b""; code = e.code; ct = e.headers.get("Content-Type", "") if e.headers else ""
    except Exception as e:
        print(f"{name:20s} ERR  {type(e).__name__}: {str(e)[:90]}  {time.time()-t0:.1f}s", flush=True); return
    head = b[:4]
    kind = "xlsx/zip" if head[:2] == b"PK" else "xls(ole)" if head == b"\xd0\xcf\x11\xe0" else "gzip" if head[:2] == b"\x1f\x8b" else "text"
    txt = ""
    if kind == "gzip":
        try: txt = gzip.decompress(b).decode("utf-8", "replace")[:140]
        except Exception: txt = "(gzip 일부)"
    elif kind == "text":
        txt = b[:160].decode("utf-8", "replace")
    txt = " ".join(txt.split())[:140]
    print(f"{name:20s} {code} {kind:8s} {len(b):7d}B {time.time()-t0:4.1f}s {ct[:30]:30s} | {txt}", flush=True)

if __name__ == "__main__":
    for n, u in C:
        probe(n, u)
