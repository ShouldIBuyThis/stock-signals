#!/usr/bin/env python3
"""자료원 구조 점검(진단 전용) — CI 러너에서 파일을 받아 시트·열 구조만 요약해 찍는다. 저장하지 않는다.
User-Agent는 일반 브라우저 문자열만 쓴다(프로젝트·개인 정보 없음)."""
import io, json, re, time, zipfile, urllib.request
import pandas as pd

UA = {"User-Agent": "Mozilla/5.0", "Accept": "*/*"}
def get(u, t=40):
    return urllib.request.urlopen(urllib.request.Request(u, headers=UA), timeout=t).read()
def cut(v, n=14):
    s = "" if v is None or (isinstance(v, float) and pd.isna(v)) else str(v)
    return " ".join(s.split())[:n]
def xl(name, url, rows=9, cols=9, engine=None):
    try:
        b = get(url)
        books = pd.read_excel(io.BytesIO(b), sheet_name=None, header=None, engine=engine)
        print(f"== {name}: 시트 {[(k, v.shape) for k, v in books.items()]}")
        for k, v in list(books.items())[:3]:
            print(f"  [{k}]")
            for i in list(range(min(rows, len(v)))) + list(range(max(rows, len(v) - 2), len(v))):
                print("   ", i, "|".join(cut(x) for x in v.iloc[i, :cols].tolist()))
    except Exception as e:
        print(f"== {name}: ERR {type(e).__name__} {str(e)[:120]}")

if __name__ == "__main__":
    xl("nrc", "https://www.census.gov/construction/nrc/xls/newresconst.xlsx", rows=14)
    xl("starts_cust", "https://www.census.gov/construction/nrc/xls/starts_cust.xlsx", rows=10, cols=12)
    xl("permits_cust", "https://www.census.gov/construction/nrc/xls/permits_cust.xlsx", rows=10, cols=12)
    xl("nrs", "https://www.census.gov/construction/nrs/xls/newressales.xlsx", rows=14)
    xl("c30", "https://www.census.gov/construction/c30/xlsx/privsatime.xlsx", rows=8, cols=24)
    xl("mrts", "https://www.census.gov/retail/mrts/www/mrtssales92-present.xlsx", rows=8, cols=8)
    xl("eia_crude", "https://www.eia.gov/dnav/pet/hist_xls/WCESTUS1w.xls", rows=5, cols=4)
    xl("eia_elec_t11", "https://www.eia.gov/electricity/monthly/xls/table_1_01.xlsx", rows=8, cols=14)
    xl("gscpi", "https://www.newyorkfed.org/medialibrary/research/interactives/gscpi/downloads/gscpi_data.xlsx", rows=6, cols=6)
    xl("gpr_daily", "https://www.matteoiacoviello.com/gpr_files/data_gpr_daily_recent.xls", rows=4, cols=10)
    xl("gpr_monthly", "https://www.matteoiacoviello.com/gpr_files/data_gpr_export.xls", rows=3, cols=12)
    try:
        t = get("https://www.federalreserve.gov/releases/g17/ipdisk/ip_sa.txt").decode("latin-1")
        names = {}
        for m in re.finditer(r'^"([^"]+)"\s+"([^"]+)"\s+(\d{4})', t, re.M):
            names[m.group(2)] = m.group(1)
        print("== g17 계열 수", len(names), "마지막 연도", max(re.findall(r'^"[^"]+"\s+"[^"]+"\s+(\d{4})', t, re.M)))
        for k, v in names.items():
            if re.search(r"semicond|electric|computer|aerospace|motor veh|business equip|crude|natural gas|mining|ship|defense|pharma|construction|household appl", v, re.I):
                print("   ", k, "|", v[:80])
        line = [l for l in t.splitlines() if '"B50001"' in l][-1]; print("   마지막 줄:", line[:160])
    except Exception as e:
        print("== g17 ERR", e)
    try:
        z = zipfile.ZipFile(io.BytesIO(get("https://www.federalreserve.gov/datadownload/Output.aspx?rel=H8&filetype=zip")))
        print("== h8 zip", [(i.filename, i.file_size) for i in z.infolist()][:8])
        f = [i for i in z.namelist() if i.lower().endswith(".csv")]
        if f:
            lines = z.read(f[0]).decode("utf-8", "replace").splitlines()
            for l in lines[:6]: print("   ", l[:200])
            print("    …", lines[-1][:160], "| 열 수", len(lines[0].split(",")))
    except Exception as e:
        print("== h8 ERR", e)
    for nm, u in [("realtor", "https://econdata.s3-us-west-2.amazonaws.com/Reports/Core/RDC_Inventory_Core_Metrics_Country_History.csv")]:
        try:
            d = pd.read_csv(io.BytesIO(get(u))); print(f"== {nm}", d.shape, list(d.columns)[:14]); print("   ", d.iloc[0].tolist()[:8]); print("   ", d.iloc[-1].tolist()[:8])
        except Exception as e:
            print(f"== {nm} ERR", e)
    try:
        h = get("https://www.tsa.gov/travel/passenger-volumes").decode("utf-8", "replace")
        tb = pd.read_html(io.StringIO(h)); print("== tsa 표", len(tb), tb[0].shape, tb[0].columns.tolist()[:4]); print(tb[0].head(3).to_string()[:300])
    except Exception as e:
        print("== tsa ERR", e)
    try:
        j = json.loads(get("https://comtradeapi.un.org/public/v1/preview/C/M/HS?reporterCode=410&period=202509&cmdCode=8542,8703,8507,3304&flowCode=X&partnerCode=0"))
        print("== comtrade 여러 품목", j.get("count"), [(r.get("cmdCode"), r.get("primaryValue"), r.get("netWgt"), r.get("qty"), r.get("qtyUnitAbbr")) for r in j.get("data", [])][:6])
        print("   키:", list(j["data"][0].keys())[:40] if j.get("data") else j)
        j2 = json.loads(get("https://comtradeapi.un.org/public/v1/preview/C/M/HS?reporterCode=410&period=202511&cmdCode=8542&flowCode=X&partnerCode=0"))
        print("   최신 2025-11:", j2.get("count"), j2.get("error"))
    except Exception as e:
        print("== comtrade ERR", e)
    for nm, iid in [("pw_choke", "3da2b9ca97684916b75c4013f95d18ab"), ("pw_ports", "83b1bbc7b3354c5fb1f40673bb8f852e")]:
        for base in ("https://portwatch.imf.org/api/download/v1/items/%s/csv?layers=0", "https://hub.arcgis.com/api/download/v1/items/%s/csv?redirect=false&layers=0"):
            u = base % iid
            try:
                b = get(u, 60); print(f"== {nm} {u[:40]} {len(b)}B |", b[:240].decode("utf-8", "replace").replace("\n", " ⏎ "))
            except Exception as e:
                print(f"== {nm} {u[:40]} ERR {str(e)[:100]}")
    try:
        u = "https://services9.arcgis.com/weJ1QsnbMYJlCHdG/arcgis/rest/services/Daily_Chokepoints_Data/FeatureServer/0/query?where=1%3D1&outFields=*&resultRecordCount=2&orderByFields=date+DESC&f=json"
        print("== pw_fs", get(u)[:300])
    except Exception as e:
        print("== pw_fs ERR", e)
    time.sleep(6)
    try:
        j = json.loads(get("https://api.gdeltproject.org/api/v2/doc/doc?query=%22export%20controls%22%20sourcelang:english&mode=timelinevol&format=json&timespan=6m"))
        s = j["timeline"][0]; print("== gdelt", s.get("series"), len(s["data"]), s["data"][:2], s["data"][-1])
    except Exception as e:
        print("== gdelt ERR", e)
