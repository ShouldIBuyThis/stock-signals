#!/usr/bin/env python3
"""자료원 접속 점검(진단 전용) — CI 러너에서 후보 주소가 실제로 열리는지·형식이 무엇인지 한 줄씩 찍는다.
수집·저장은 하지 않는다. User-Agent는 일반 브라우저 문자열만 쓴다(프로젝트·개인 정보 없음)."""
import sys, time, urllib.request, urllib.error, ssl, gzip, io, json

UA = {"User-Agent": "Mozilla/5.0", "Accept": "*/*"}
C = [
  ("pw_hub_titles", "https://portwatch.imf.org/api/search/v1/collections/dataset/items?limit=50"),
  ("pw_dl_choke", "https://portwatch.imf.org/api/download/v1/items/42132aa4e2fc4d41bdaf9a445f688931/csv?layers=0"),
  ("hub_dl_choke", "https://hub.arcgis.com/api/download/v1/items/42132aa4e2fc4d41bdaf9a445f688931/csv?redirect=false&layers=0"),
  ("eia_elec_t11", "https://www.eia.gov/electricity/monthly/xls/table_1_01.xlsx"),
  ("eia_elec_t51", "https://www.eia.gov/electricity/monthly/xls/table_5_01.xlsx"),
  ("census_mrts", "https://www.census.gov/retail/mrts/www/mrtssales92-present.xlsx"),
  ("census_marts_hist", "https://www.census.gov/retail/marts/www/adv_table1.xlsx"),
  ("census_m3_hist", "https://www.census.gov/manufacturing/m3/historical_data/naics/naicsasa.xlsx"),
  ("gdelt_doc2", "https://api.gdeltproject.org/api/v2/doc/doc?query=sanctions%20sourcelang:english&mode=timelinevol&format=json&timespan=3m"),
  ("comtrade_multi", "https://comtradeapi.un.org/public/v1/preview/C/M/HS?reporterCode=410&period=202501,202502,202503&cmdCode=8542,8703,8507&flowCode=X&partnerCode=0"),
  ("gh_astspace", "https://boards-api.greenhouse.io/v1/boards/astspacemobile/jobs"),
  ("gh_ionq", "https://boards-api.greenhouse.io/v1/boards/ionq/jobs"),
  ("gh_archer", "https://boards-api.greenhouse.io/v1/boards/archer56/jobs"),
  ("gh_planet", "https://boards-api.greenhouse.io/v1/boards/planetlabs/jobs"),
  ("gh_intuitivemachines", "https://boards-api.greenhouse.io/v1/boards/intuitivemachines/jobs"),
  ("gh_fluence", "https://boards-api.greenhouse.io/v1/boards/fluenceenergy/jobs"),
  ("gh_cloudflare", "https://boards-api.greenhouse.io/v1/boards/cloudflare/jobs"),
  ("gh_datadog", "https://boards-api.greenhouse.io/v1/boards/datadog/jobs"),
  ("gh_mongodb", "https://boards-api.greenhouse.io/v1/boards/mongodb/jobs"),
  ("gh_robinhood", "https://boards-api.greenhouse.io/v1/boards/robinhood/jobs"),
  ("gh_coinbase", "https://boards-api.greenhouse.io/v1/boards/coinbase/jobs"),
  ("gh_sofi", "https://boards-api.greenhouse.io/v1/boards/sofi/jobs"),
  ("gh_affirm", "https://boards-api.greenhouse.io/v1/boards/affirm/jobs"),
  ("gh_toast", "https://boards-api.greenhouse.io/v1/boards/toast/jobs"),
  ("gh_asteralabs", "https://boards-api.greenhouse.io/v1/boards/asteralabs/jobs"),
  ("gh_rigetti", "https://boards-api.greenhouse.io/v1/boards/rigetti/jobs"),
  ("gh_nuscale", "https://boards-api.greenhouse.io/v1/boards/nuscale/jobs"),
  ("gh_eos", "https://boards-api.greenhouse.io/v1/boards/eosenergystorage/jobs"),
  ("lever_joby", "https://api.lever.co/v0/postings/jobyaviation?mode=json&limit=3"),
  ("lever_kratos", "https://api.lever.co/v0/postings/kratosdefense?mode=json&limit=3"),
  ("ashby_rigetti", "https://api.ashbyhq.com/posting-api/job-board/rigetti"),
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
        if n.startswith("gdelt"): time.sleep(6)
    # 포트워치 데이터셋 제목·식별자(다운로드 주소 확인용)
    try:
        r = urllib.request.urlopen(urllib.request.Request(C[0][1], headers=UA), timeout=25).read()
        for f in json.loads(r).get("features", []):
            p = f.get("properties", {}); print("PW", f.get("id"), "|", (p.get("title") or "")[:70], "|", (p.get("url") or "")[:90])
    except Exception as e:
        print("PW ERR", e)
