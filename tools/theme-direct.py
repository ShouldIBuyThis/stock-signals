#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""테마별 '직접 지표' 수집(관찰용 · CI 전용). 테마 경제 환경 판정·순위·점수·신호 산식은 이 도구도, 이 도구의 결과도 읽지 않는다.

  python tools/theme-direct.py --out /tmp/td                 # 전부 받아 /tmp/td/*.json, 화면에는 기간과 개수만
  python tools/theme-direct.py --out /tmp/td --only 'EIA|FT'
- 값이 아니라 기간·개수만 찍는다(비교 시험의 사전 등록 전에 결과를 보지 않으려고). --show를 주면 최근 값도 찍는다.
- 주소마다 실패해도 계속 간다. 웹 페이지는 robots.txt를 먼저 보고, 거절(403·429)은 다시 시도하지 않는다.
- 못 받으면 못 받았다고 적는다. 추정값으로 채우지 않는다.
"""
import argparse, collections, concurrent.futures as cf, datetime as dt, importlib.util, io, json, os, re, time

HERE = os.path.dirname(os.path.abspath(__file__))


def mod(n, f):
    s = importlib.util.spec_from_file_location(n, os.path.join(HERE, f)); m = importlib.util.module_from_spec(s); s.loader.exec_module(m); return m


PR = mod("probe", "econ-source-probe.py")
get, page = PR.get, PR.page
OUT, SHOW = "/tmp/td", False
NOW = dt.date.today()


def save(n, o):
    with open(f"{OUT}/{n}.json", "w") as f: json.dump(o, f, ensure_ascii=False)


def cov(d):
    k = sorted(d)
    return "없음" if not k else f"{k[0]}~{k[-1]} {len(k)}개" + (f" 최근 {d[k[-1]]:,.4g}" if SHOW else "")


def months(y0, y1):
    return [f"{y}-{m:02d}" for y in range(y0, y1 + 1) for m in range(1, 13) if dt.date(y, m, 1) <= NOW]


# ── 1. EU가 전 세계에서 사 온 제품별 금액(HS 6자리, 매달) — 제품 자체를 센 값. 지역은 EU 27개국
HS = {"854231": "연산용 반도체(프로세서)", "854232": "메모리 반도체", "847150": "서버·컴퓨터 본체", "847180": "그래픽카드 등 컴퓨터 부품 장치", "847170": "저장장치", "851762": "통신·네트워크 장비",
      "854470": "광섬유 케이블", "850421": "소형 변압기", "850422": "중형 변압기", "850423": "대형 변압기", "853720": "고압 배전반", "870380": "전기차", "870360": "충전식 하이브리드차", "847950": "산업용 로봇(2021년까지 전체)", "842870": "산업용 로봇(2022년부터)",
      "850760": "리튬이온 배터리", "854143": "태양광 모듈", "854140": "태양광 등 광소자(2021년까지)", "284420": "농축 우라늄", "284410": "천연 우라늄", "848620": "반도체 제조장비", "848640": "반도체 후공정 장비",
      "293719": "펩타이드 호르몬 원료", "300439": "호르몬 의약품", "300490": "기타 의약품", "300215": "항체 의약품", "300241": "백신", "901890": "의료기기", "902214": "의료 영상장비", "880240": "대형 항공기", "850511": "금속 영구자석(희토류)", "280530": "희토류 금속", "284690": "희토류 화합물",
      "880622": "드론 0.25~7kg", "880623": "드론 7~25kg", "903082": "반도체 검사장비", "850131": "소형 모터",
      "283691": "탄산리튬", "282520": "수산화리튬", "740311": "정련 구리", "880260": "우주선·위성·발사체", "840110": "원자로", "840140": "원자로 부품", "381800": "반도체 웨이퍼"}


def comext():
    r, D = [], {}
    for fl, nm in ((1, "수입"), (2, "수출")):
        ks = list(HS)
        for i in range(0, len(ks), 9):
            part = ks[i:i + 9]
            u = ("https://ec.europa.eu/eurostat/api/comext/dissemination/statistics/1.0/data/ds-045409?format=JSON&lang=en&freq=M&reporter=EU27_2020&partner=EXT_EU27_2020"
                 f"&flow={fl}&indicators=VALUE_IN_EUROS&sinceTimePeriod=2010-01" + "".join(f"&product={c}" for c in part))
            try: j = json.loads(get(u, to=120)[2])
            except Exception as e: r.append(f"  {nm} {part[0]}… 실패 {type(e).__name__} {str(e)[:160]}"); continue
            ids, sz = j["id"], j["size"]; pi, ti = (j["dimension"][k]["category"]["index"] for k in ("product", "time"))
            for c in part:
                if c not in pi: r.append(f"  {nm} {c} {HS[c]} 없음"); continue
                v = {t + "-01": j["value"].get(str(pi[c] * len(ti) + n)) for t, n in ti.items()}
                v = {k: x for k, x in v.items() if x is not None}; D[f"{'m' if fl == 1 else 'x'}{c}"] = v
                r.append(f"  {nm} {c} {HS[c]} {cov(v)}")
            D["_upd"] = str(j.get("updated"))[:10]
    save("COMEXT", D); return "\n".join(r)


# ── 2. 미국 무역통계 보도자료 부속표(매달 최신 파일) — 최종 용도별 수입·수출
def ft900():
    r = []
    for u in ("https://www.census.gov/foreign-trade/Press-Release/current_press_release/exh8.xlsx", "https://www.census.gov/foreign-trade/Press-Release/2024pr/06/exh8.xlsx", "https://www.census.gov/foreign-trade/Press-Release/2016pr/06/exh8.xls",
              "https://www.census.gov/foreign-trade/Press-Release/2024pr/06/ft900xlsx/exh8.xlsx", "https://www.census.gov/foreign-trade/Press-Release/ft900/ft900_2610.xlsx", "https://www.census.gov/foreign-trade/statistics/historical/index.html"):
        try:
            s, t, b, _ = get(u); r.append(f"  {u.split('gov/')[1]} {s} {t} {len(b)}바이트")
            if t and "html" not in t:
                import pandas as pd
                d = pd.read_excel(io.BytesIO(b), header=None, engine=None if u.endswith("x") else "xlrd")
                r.append("    " + " / ".join(str(x)[:40] for x in d[0].dropna().tolist()[:14]))
        except Exception as e: r.append(f"  {u.split('gov/')[1]} 실패 {type(e).__name__} {str(e)[:120]}")
    return "\n".join(r)


# ── 3. 미국 에너지정보청 — 발전소 등록 자료(배터리·태양광·원전 용량이 켜진 달), 전력 판매, 우라늄
def plain(u, to=120):
    import urllib.request, sys
    q = urllib.request.Request(u, headers={"User-Agent": "Python-urllib/%d.%d" % sys.version_info[:2]})
    with urllib.request.urlopen(q, timeout=to) as f: return f.read(), f.headers.get("Last-Modified")


def eia860():
    import pandas as pd
    mn = "january february march april may june july august september october november december".split()
    for back in range(0, 5):
        m = (NOW.replace(day=1) - dt.timedelta(days=31 * back)).replace(day=1)
        for base in ("https://www.eia.gov/electricity/data/eia860m/xls/", "https://www.eia.gov/electricity/data/eia860m/archive/xls/"):
            u = f"{base}{mn[m.month - 1]}_generator{m.year}.xlsx"
            try: b, lm = plain(u)
            except Exception as e: err = f"{type(e).__name__} {str(e)[:80]}"; continue
            if b[:2] != b"PK": continue
            x = pd.ExcelFile(io.BytesIO(b)); D, r = {"_file": u.split("/")[-1], "_mod": lm}, [f"  {u} {len(b):,}바이트 · 갱신 {lm} · 시트 {x.sheet_names}"]
            for sh in ("Operating", "Planned", "Retired"):
                raw = x.parse(sh, header=None, nrows=6); h = next(i for i in range(6) if any("Technology" == str(c).strip() for c in raw.iloc[i]))
                d = x.parse(sh, header=h); d.columns = [str(c).strip() for c in d.columns]
                r.append(f"    {sh} {len(d)}행 · 열 {[c for c in d.columns if re.search('Year|Month|Capacity|Status', c)][:14]}")
                cap = next(c for c in d.columns if "Nameplate Capacity" in c); yc = next((c for c in d.columns if re.search("Operating Year|Planned Operation Year|Planned Operating Year", c)), None); mc = next((c for c in d.columns if re.search("Operating Month|Planned Operation Month|Planned Operating Month", c)), None)
                d[cap] = pd.to_numeric(d[cap], errors="coerce")
                for tech, key in (("Batteries", "batt"), ("Solar Photovoltaic", "solar"), ("Nuclear", "nuc"), ("Onshore Wind Turbine", "wind"), ("Natural Gas Fired Combined Cycle", "gascc"), ("Natural Gas Fired Combustion Turbine", "gasct")):
                    g = d[d["Technology"] == tech].dropna(subset=[cap]);
                    if yc and mc:
                        g = g[pd.to_numeric(g[yc], errors="coerce").notna() & pd.to_numeric(g[mc], errors="coerce").notna()]
                        s = g.groupby(g[yc].astype(int).astype(str) + "-" + g[mc].astype(int).astype(str).str.zfill(2) + "-01")[cap].sum()
                        D[f"{sh}|{key}"] = {k: float(v) for k, v in s.items() if k >= "2000"}
                        r.append(f"      {tech} {cov(D[f'{sh}|{key}'])}")
            save("EIA860", D); return "\n".join(r)
    return "  실패 " + err


def eia861():
    import pandas as pd
    r, D = [], {}
    for u in ("https://www.eia.gov/electricity/data/eia861m/xls/sales_revenue.xlsx", "https://www.eia.gov/electricity/data/state/sales_revenue.xlsx"):
        try: b, lm = plain(u)
        except Exception as e: r.append(f"  {u} 실패 {type(e).__name__} {str(e)[:80]}"); continue
        x = pd.ExcelFile(io.BytesIO(b)); r.append(f"  {u} {len(b):,}바이트 · 갱신 {lm} · 시트 {x.sheet_names}")
        for sh in x.sheet_names[:3]:
            d = x.parse(sh, header=None); r.append(f"    {sh} {d.shape} " + " | ".join(str(v)[:18] for v in d.iloc[2].tolist()[:20]))
            if "US" in sh.upper() or "Monthly" in sh:
                d = d.iloc[3:]
                g = d[d[0].apply(lambda v: str(v).split(".")[0].isdigit())]
                save("EIA861_" + re.sub(r"\W", "", sh), {"head": [[str(v) for v in x.parse(sh, header=None).iloc[i].tolist()] for i in range(3)], "rows": [[None if v != v else v for v in q] for q in g.values.tolist()][:60000]})
        break
    for u in ("https://www.eia.gov/uranium/production/quarterly/excel/qupd.xls", "https://www.eia.gov/uranium/production/quarterly/excel/qupdtable1.xls", "https://www.eia.gov/uranium/marketing/excel/umartableS1.xls", "https://www.eia.gov/electricity/monthly/xls/table_6_07_b.xlsx"):
        try: b, lm = plain(u, 40); r.append(f"  {u.split('gov/')[1]} {len(b):,}바이트 갱신 {lm} {b[:2]}")
        except Exception as e: r.append(f"  {u.split('gov/')[1]} 실패 {type(e).__name__} {str(e)[:80]}")
    return "\n".join(r)


# ── 4. 대만증권거래소 공시 — 상장사 월매출(다음 달 10일까지 의무 공시)
TW = {"2330": "TSMC", "2382": "콴타", "6669": "위윈", "3231": "위스트론", "2317": "폭스콘", "2345": "액톤", "2408": "난야(D램)", "2344": "윈본드(D램)", "2337": "매크로닉스", "1519": "포춘 일렉트릭(변압기)", "1503": "스린(변압기)", "1513": "중싱(중전기)", "2308": "델타(전원·냉각)", "3017": "AVC(냉각)", "2049": "하이윈(로봇 부품)", "1590": "에어텍(자동화)", "4958": "ZDT(기판)", "3037": "유니마이크론(기판)", "3711": "ASE(후공정)"}


def twse():
    r = []
    try: r.append(f"  최신월 공개자료 t187ap05_L {len(get('https://mopsfin.twse.com.tw/opendata/t187ap05_L.csv')[2]):,}바이트")
    except Exception as e: r.append(f"  최신월 실패 {type(e).__name__} {str(e)[:100]}")
    for u in ("https://mopsov.twse.com.tw/nas/t21/sii/t21sc03_113_10_0.html", "https://mops.twse.com.tw/nas/t21/sii/t21sc03_113_10_0.html"):
        try: b = page(u); b = b if isinstance(b, (bytes, str)) else b[2]; r.append(f"  지난 달 표 {u.split('/')[2]} 받음 {len(b):,}")
        except Exception as e: r.append(f"  지난 달 표 {u.split('/')[2]} 실패 {type(e).__name__} {str(e)[:160]}")
    try:
        j = json.loads(get("https://data.gov.tw/api/v2/rest/dataset/18419")[2]); r.append("  정부 공개자료 18419 " + json.dumps(j, ensure_ascii=False)[:400])
    except Exception as e: r.append(f"  정부 공개자료 실패 {type(e).__name__} {str(e)[:100]}")
    return "\n".join(r)


# ── 5. 로봇·장비: 일본 경제산업성 생산동태통계, 일본 재무성 주요 품목 무역
def japan():
    r = []
    for u in ("https://www.meti.go.jp/statistics/tyo/seidou/result/ichiran/08_seidou.html", "https://www.meti.go.jp/statistics/tyo/seidou/result/ichiran/resourceData/08_kikai.html"):
        try:
            b = page(u); b = b if isinstance(b, (bytes, str)) else b[2]; h = b.decode("utf-8", "replace") if isinstance(b, bytes) else b
            L = re.findall(r'href="([^"]+\.(?:xlsx?|csv|zip))"', h); r.append(f"  {u} {len(h):,}자 · 파일 {len(L)}개 {L[:8]}")
        except Exception as e: r.append(f"  {u} 실패 {type(e).__name__} {str(e)[:120]}")
    for u in ("https://www.customs.go.jp/toukei/suii/html/data/d62ca001.csv", "https://www.customs.go.jp/toukei/suii/html/data/d42ca001.csv", "https://www.customs.go.jp/toukei/suii/html/data/d61ca001.csv"):
        try:
            b = get(u)[2]; t = b.decode("cp932", "replace"); L = t.splitlines(); r.append(f"  {u.split('/')[-1]} {len(b):,}바이트 {len(L)}줄 | " + " ¦ ".join(x[:170] for x in L[:4])); open(f"{OUT}/{u.split('/')[-1]}", "wb").write(b)
        except Exception as e: r.append(f"  {u.split('/')[-1]} 실패 {type(e).__name__} {str(e)[:120]}")
    return "\n".join(r)


# ── 6. 자율주행: 캘리포니아 로보택시 운행 보고, 미국 도로교통안전국 자율주행 사고 신고
def auto():
    r = []
    u = "https://www.cpuc.ca.gov/regulatory-services/licensing/transportation-licensing-and-analysis-branch/autonomous-vehicle-programs/quarterly-reporting"
    try:
        b = page(u); b = b if isinstance(b, (bytes, str)) else b[2]; h = b.decode("utf-8", "replace") if isinstance(b, bytes) else b
        L = re.findall(r'href="([^"]+)"[^>]*>([^<]{3,90})', h); L = [(a, t.strip()) for a, t in L if re.search(r"\.(zip|csv|xlsx?)|media/", a, re.I)]
        r.append(f"  캘리포니아 공공사업위원회 {len(h):,}자 · 파일 {len(L)}개"); r += [f"    {t} → {a[:150]}" for a, t in L[:14]]
    except Exception as e: r.append(f"  캘리포니아 실패 {type(e).__name__} {str(e)[:160]}")
    for u in ("https://static.nhtsa.gov/odi/ffdd/sgo-2021-01/SGO-2021-01_Incident_Reports_ADS.csv",):
        try: b = get(u)[2]; t = b.decode("utf-8", "replace").splitlines(); r.append(f"  도로교통안전국 자율주행 사고 신고 {len(b):,}바이트 {len(t)}줄 | {t[0][:300]}"); open(f"{OUT}/sgo.csv", "wb").write(b)
        except Exception as e: r.append(f"  도로교통안전국 실패 {type(e).__name__} {str(e)[:120]}")
    return "\n".join(r)


# ── 7. 우주·보안·양자·드론
def misc():
    r = []
    try:
        j = json.loads(get("https://www.cisa.gov/sites/default/files/feeds/known_exploited_vulnerabilities.json")[2]); c = collections.Counter(v["dateAdded"][:7] + "-01" for v in j["vulnerabilities"]); save("KEV", c); r.append(f"  사이버보안국 악용 취약점 목록 {cov(c)}")
    except Exception as e: r.append(f"  사이버보안국 실패 {type(e).__name__} {str(e)[:120]}")
    for u in ("https://www.faa.gov/data_research/commercial_space_data/launches", "https://www.faa.gov/data_research/commercial_space_data/licenses"):
        try:
            b = page(u); b = b if isinstance(b, (bytes, str)) else b[2]; h = b.decode("utf-8", "replace") if isinstance(b, bytes) else b
            dts = re.findall(r"(?:19|20)\d\d-\d\d-\d\d|\d{1,2}/\d{1,2}/(?:19|20)\d\d", h); r.append(f"  연방항공청 {u.split('/')[-1]} {len(h):,}자 · 날짜 {len(dts)}개 {dts[:3]}")
        except Exception as e: r.append(f"  연방항공청 {u.split('/')[-1]} 실패 {type(e).__name__} {str(e)[:120]}")
    U = "https://api.usaspending.gov/api/v2/search/spending_over_time/"
    Q = {"dod": ("국방부 계약", {"agencies": [{"type": "awarding", "tier": "toptier", "name": "Department of Defense"}]}), "uas": ("드론 구매(품목 1550)", {"psc_codes": ["1550"]}),
         "space": ("우주 발사체·우주선 구매(품목 1810·AR)", {"psc_codes": ["1810", "1820", "1830", "V126", "AR11", "AR12", "AR13"]}), "nasa": ("항공우주국 계약", {"agencies": [{"type": "awarding", "tier": "toptier", "name": "National Aeronautics and Space Administration"}]}),
         "cyb": ("보안 서비스 계약(품목 DJ01·DJ10)", {"psc_codes": ["DJ01", "DJ10"]}), "qnt": ("양자 관련 계약(낱말)", {"keywords": ["quantum computing", "quantum information"]}), "robot": ("로봇 관련 계약(낱말)", {"keywords": ["robotic", "robotics"]})}
    D = {}
    for k, (nm, f) in Q.items():
        try:
            j = json.loads(get(U, {"group": "month", "filters": {**f, "award_type_codes": ["A", "B", "C", "D"], "time_period": [{"start_date": "2011-10-01", "end_date": NOW.isoformat()}]}}, to=120)[2])
            v = {}
            for x in j["results"]:
                fy, m = int(x["time_period"]["fiscal_year"]), int(x["time_period"]["month"]); mm = (m + 8) % 12 + 1; v[f"{fy - 1 if m <= 3 else fy}-{mm:02d}-01"] = float(x["aggregated_amount"])
            D[k] = v; r.append(f"  연방 계약 {nm} {cov(v)}")
        except Exception as e: r.append(f"  연방 계약 {nm} 실패 {type(e).__name__} {str(e)[:160]}")
    save("USA", D); return "\n".join(r)


# ── 8. 뜻 확인: 지금 쓰는 통계가 무엇을 세는지(공식 정의), 새 출처의 표 모양
def txt(h): return re.sub(r"\s+", " ", re.sub(r"<[^>]+>", " ", re.sub(r"(?is)<(script|style).*?</\1>", " ", h)))


def defs():
    r = []
    try:
        cat = mod("lab2", "econ-score-lab2.py").census_zip("M3")[0]; r.append("  M3 분류 " + " / ".join(f"{a}={b}" for a, b in cat.values() if a in ("34B", "CRP", "34A", "35C", "35D", "33E", "33I", "33M", "MVP", "34J", "34D", "34K", "33C", "33H", "TGP", "35A", "35B", "25B", "33D", "36Z", "34C")))
    except Exception as e: r.append(f"  M3 분류 실패 {type(e).__name__} {str(e)[:120]}")
    for u, pat in (("https://www.census.gov/construction/c30/definitions.html", r"(?i).{0,60}\bPower\b.{0,420}"), ("https://www.census.gov/naics/?input=334112&year=2022&details=334112", r"(?i).{0,40}334112.{0,700}"), ("https://www.census.gov/naics/?input=335999&year=2022&details=335311", r"(?i).{0,40}335311.{0,500}"),
                   ("https://www.census.gov/naics/?input=541810&year=2022&details=541810", r"(?i).{0,40}541810.{0,400}"), ("https://www.motir.go.kr/kor/article/ATCL3f49a5a8c/172476/view", r".{0,80}메모리.{0,200}"), ("https://www.jara.jp/e/data/index.html", r"(?i).{0,80}quarter.{0,160}"),
                   ("https://www.itstat.go.kr/", r".{0,40}수출.{0,120}"), ("https://www.seaj.or.jp/english/statistics/index.html", r"(?i).{0,60}billing.{0,160}")):
        try:
            h = page(u); t = txt(h); m = list(dict.fromkeys(re.findall(pat, t)))[:4]; r.append(f"  ▷ {u} {len(t):,}자"); r += ["     " + x.strip()[:700] for x in m]
            L = [a for a in re.findall(r'href="([^"]+\.(?:pdf|xlsx?|csv|hwpx?|zip))', h, re.I)][:6]; r += ["     파일 " + " ".join(x[:130] for x in L)] if L else []
        except Exception as e: r.append(f"  ▷ {u} 실패 {type(e).__name__} {str(e)[:140]}")
    return "\n".join(r)


def shapes():
    import pandas as pd, zipfile
    r = []
    b = get("https://www.census.gov/foreign-trade/Press-Release/current_press_release/exh8.xlsx")[2]; x = pd.ExcelFile(io.BytesIO(b)); r.append(f"  무역통계 부속표 8 시트 {x.sheet_names}")
    for sh in x.sheet_names[:3]:
        d = x.parse(sh, header=None); r.append(f"    {sh} {d.shape}"); r += ["      " + " | ".join(str(v)[:22] for v in d.iloc[i].tolist()[:12]) for i in range(0, 9)]
        r += ["      " + " | ".join(str(v)[:26] for v in q[:1]) for q in d.values.tolist() if re.search("omputer|emiconduct|elecom|enerat|lectric app|harmac|uclear|edicin|utomotive|ndustrial mach", str(q[0]))][:24]
    c = get("https://mopsfin.twse.com.tw/opendata/t187ap05_L.csv")[2].decode("utf-8-sig", "replace").splitlines(); r.append("  대만 월매출 " + c[0][:300]); r += ["    " + l[:200] for l in c[1:] if any(f',"{k}",' in l or f",{k}," in l for k in ("2330", "1519"))][:3]
    base = "https://www.cpuc.ca.gov/-/media/cpuc-website/divisions/consumer-protection-and-enforcement-division/documents/tlab/av-programs/"
    for f in ("waymo-deployment-2026q3.zip", "waymo-dep-dec-2024--public_2.zip"):
        try:
            z = zipfile.ZipFile(io.BytesIO(get(base + f)[2])); r.append(f"  로보택시 {f} " + " / ".join(f"{i.filename[-60:]}({i.file_size:,})" for i in z.infolist()[:14]))
            for i in z.infolist():
                if re.search(r"(?i)month|vmt|summary|aggreg|trip", i.filename) and i.filename.lower().endswith(".csv") and i.file_size < 3e8:
                    L = z.read(i).decode("utf-8", "replace").splitlines(); r += [f"     {i.filename[-60:]} {len(L)}줄", "       " + L[0][:600]] + ["       " + l[:300] for l in L[1:3]]
        except Exception as e: r.append(f"  로보택시 {f} 실패 {type(e).__name__} {str(e)[:140]}")
    import csv, collections as co
    t = get("https://static.nhtsa.gov/odi/ffdd/sgo-2021-01/SGO-2021-01_Incident_Reports_ADS.csv")[2].decode("utf-8", "replace"); R = list(csv.DictReader(io.StringIO(t)))
    c = co.defaultdict(set)
    for q in R: c[q.get("Incident Date", "")].add(q.get("Same Incident ID") or q.get("Report ID"))
    r.append(f"  자율주행 사고 신고 {len(R)}건 · 달 {len(c)} 예 {list(c)[:3]}"); save("SGO", {k: len(v) for k, v in c.items()})
    return "\n".join(r)


def eusvc():
    """EU 서비스업 매출 지수(물가 안 뺌). J62 = 소프트웨어 개발·IT 서비스, J631 = 데이터 처리·호스팅. 달 자료가 없으면 분기 자료."""
    r, D = [], {}
    for ds, fq in (("sts_setu_m", "M"), ("sts_setu_q", "Q")):
        for n in ("J62", "J63", "J631", "J582"):
            for ad in ("NSA", "CA", "SCA"):
                u = f"https://ec.europa.eu/eurostat/api/dissemination/statistics/1.0/data/{ds}?format=JSON&lang=en&freq={fq}&indic_bt=NETTUR&nace_r2={n}&s_adj={ad}&unit=I21&geo=EU27_2020&sinceTimePeriod=2010"
                try: j = json.loads(get(u, to=90)[2]); ti = j["dimension"]["time"]["category"]["index"]; v = {t: j["value"][str(k)] for t, k in ti.items() if str(k) in j["value"]}
                except Exception as e: r.append(f"  {ds} {n} {ad} 실패 {type(e).__name__} {str(e)[:120]}"); continue
                v = {(t if fq == "M" else f"{t[:4]}-{int(t[-1]) * 3:02d}") + "-01": x for t, x in v.items()}
                r.append(f"  {ds} {n} {ad} {cov(v)} · 갱신 {str(j.get('updated'))[:10]}")
                if v: D[f"{fq}|{n}|{ad}"] = v; D["_upd"] = str(j.get("updated"))[:10]
    save("EUSVC", D); return "\n".join(r)


# ── 9. 3차 후보(사전 등록 docs/2026-12-27-theme-direct3-prereg.md) — 나라별 무역, 업종별 공장 생산, 회사 월매출, 과제·임상·고용
XT = {  # 이름: [(보고국, 상대국, 1 수입 / 2 수출, 품목)] — 더해서 쓴다
    "eu_mem_kr": [("EU27_2020", "KR", 1, "854232")], "nl_seq": [("NL", "KR", 2, "848620"), ("NL", "TW", 2, "848620")], "eu_acc": [("EU27_2020", "EXT_EU27_2020", 1, "847330")],
    "eu_fibr": [("EU27_2020", "EXT_EU27_2020", 1, "900110")], "eu_hv": [("EU27_2020", "EXT_EU27_2020", 1, "854460")], "eu_fuel": [("EU27_2020", "EXT_EU27_2020", 1, "840130"), ("EU27_2020", "EXT_EU27_2020", 2, "840130")],
    "eu_lidar": [("EU27_2020", "EXT_EU27_2020", 1, "852610"), ("EU27_2020", "EXT_EU27_2020", 1, "901510")], "ie_pep": [("IE", "US", 2, "293719")], "dk_glp": [("DK", "US", 2, "300439")]}
XP = {"eu_fibp": ("EU27_2020", "C2731"), "eu_trfp": ("EU27_2020", "C2711"), "eu_lift": ("EU27_2020", "C2822"), "eu_medp": ("EU27_2020", "C266"), "dk_php": ("DK", "C21")}      # 산업생산 지수(물량)
XW = {"tw_cool": ("3017", "2308"), "tw_opt": ("2455", "3450", "3081", "4979", "3363"), "tw_rob": ("2049", "1590")}


def gap(d, q=False):
    """최근 60개월(분기는 20분기)에 비어 있는 칸 수. 끝은 그 자료의 마지막 관측월."""
    k = sorted(d)
    if not k: return None
    y, m, n = int(k[-1][:4]), int(k[-1][5:7]), 0
    for _ in range(20 if q else 60):
        n += f"{y}-{m:02d}-01" not in d; m -= 3 if q else 1
        if m < 1: y, m = y - 1, m + 12
    return n


def third():
    r, D = [], {}
    def put(i, d, q=False): D[i] = d; r.append(f"  {i} {cov(d)} · 최근 구간 빈 칸 {gap(d, q)}")
    for i, L in XT.items():
        P = []
        for rp, pt, fl, c in L:
            u = f"https://ec.europa.eu/eurostat/api/comext/dissemination/statistics/1.0/data/ds-045409?format=JSON&lang=en&freq=M&reporter={rp}&partner={pt}&flow={fl}&indicators=VALUE_IN_EUROS&product={c}&sinceTimePeriod=2010-01"
            try: j = json.loads(get(u, to=120)[2]); ti = j["dimension"]["time"]["category"]["index"]; P.append({t + "-01": j["value"][str(k)] for t, k in ti.items() if j["value"].get(str(k)) is not None})
            except Exception as e: r.append(f"  {i} {rp} {pt} {c} 실패 {type(e).__name__} {str(e)[:140]}")
        if len(P) == len(L): put(i, {t: sum(p[t] for p in P) for t in sorted(set.intersection(*[set(p) for p in P]))})
    for i, (g, n) in XP.items():
        for ad in ("CA", "SCA", "NSA"):
            u = f"https://ec.europa.eu/eurostat/api/dissemination/statistics/1.0/data/sts_inpr_m?format=JSON&lang=en&freq=M&nace_r2={n}&s_adj={ad}&unit=I21&geo={g}&sinceTimePeriod=2009"
            try: j = json.loads(get(u, to=90)[2]); ti = j["dimension"]["time"]["category"]["index"]; v = {t + "-01": j["value"][str(k)] for t, k in ti.items() if str(k) in j["value"]}
            except Exception as e: r.append(f"  {i} {n} {ad} 실패 {type(e).__name__} {str(e)[:120]}"); continue
            if v: put(i, v); D["_upd_p"] = str(j.get("updated"))[:10]; break
            r.append(f"  {i} {n} {ad} 값 없음")
    import csv
    R = {}
    for nm, u in (("상장", "https://mopsfin.twse.com.tw/opendata/t187ap05_L.csv"), ("장외", "https://mopsfin.twse.com.tw/opendata/t187ap05_O.csv")):
        try: X = list(csv.DictReader(io.StringIO(get(u)[2].decode("utf-8-sig", "replace")))); R.update({x["公司代號"].strip(): x for x in X}); r.append(f"  대만 {nm} {len(X)}개사 {X[0]['資料年月']}")
        except Exception as e: r.append(f"  대만 {nm} 실패 {type(e).__name__} {str(e)[:120]}")
    for i, cs in XW.items(): r.append(f"  {i} 있음 {[c for c in cs if c in R]} 없음 {[c for c in cs if c not in R]}"); D["_" + i] = {c: R[c] for c in cs if c in R}
    try:
        j = json.loads(get("https://api.usaspending.gov/api/v2/search/spending_over_time/", {"group": "month", "filters": {"keywords": ["cybersecurity"], "award_type_codes": ["A", "B", "C", "D"], "time_period": [{"start_date": "2011-10-01", "end_date": NOW.isoformat()}]}}, to=120)[2]); v = {}
        for x in j["results"]:
            fy, m = int(x["time_period"]["fiscal_year"]), int(x["time_period"]["month"]); mm = (m + 8) % 12 + 1; v[f"{fy - 1 if m <= 3 else fy}-{mm:02d}-01"] = float(x["aggregated_amount"])
        put("us_cyb2", v)
    except Exception as e: r.append(f"  us_cyb2 실패 {type(e).__name__} {str(e)[:140]}")
    def quarters(i, y0, f):
        o = {}
        for y in range(y0, NOW.year + 1):
            for k in range(4):
                a, b = dt.date(y, k * 3 + 1, 1), dt.date(y, k * 3 + 3, (31, 30, 30, 31)[k])
                if b >= NOW: continue
                try: o[f"{y}-{k * 3 + 3:02d}-01"] = f(a, b)
                except Exception as e: r.append(f"  {i} {y} {k + 1}분기 실패 {type(e).__name__} {str(e)[:100]}"); return put(i, o, True)
                time.sleep(.35)
        put(i, o, True)
    quarters("nsf_qnt", 2012, lambda a, b: int(json.loads(get(f"https://api.nsf.gov/services/v1/awards.json?keyword=%22quantum+computing%22&dateStart={a:%m/%d/%Y}&dateEnd={b:%m/%d/%Y}&printFields=id&rpp=1")[2])["response"]["metadata"]["totalCount"]))
    quarters("ctg_p1", 2012, lambda a, b: json.loads(get(f"https://clinicaltrials.gov/api/v2/studies?countTotal=true&pageSize=1&fields=NCTId&filter.advanced=AREA%5BStudyFirstPostDate%5DRANGE%5B{a}%2C{b}%5D%20AND%20AREA%5BLeadSponsorClass%5DINDUSTRY%20AND%20AREA%5BPhase%5DPHASE1")[2])["totalCount"])
    try:
        o, _ = mod("es", "econ_sources.py").bls_v1(["CES6054171401"], 2009, NOW.year); put("bls_bio", {f"{d:%Y-%m}-01": float(v) for d, v in o["CES6054171401"].dropna().items()})
    except Exception as e: r.append(f"  bls_bio 실패 {type(e).__name__} {str(e)[:140]}")
    save("THIRD", D); return "\n".join(r)


JOBS = {"COMEXT": comext, "FT900": ft900, "EIA860": eia860, "EIA861": eia861, "TWSE": twse, "JAPAN": japan, "AUTO": auto, "MISC": misc, "DEFS": defs, "SHAPES": shapes, "EUSVC": eusvc, "THIRD": third}


def one(k):
    t = time.time()
    try: r = JOBS[k]()
    except Exception as e: r = f"  실패 {type(e).__name__}: {str(e)[:260]}"
    return f"■ {k} ({time.time() - t:.0f}초)\n{r}"


if __name__ == "__main__":
    a = argparse.ArgumentParser(); a.add_argument("--out", default=OUT); a.add_argument("--only", default=""); a.add_argument("--show", action="store_true"); a = a.parse_args(); OUT, SHOW = a.out, a.show; os.makedirs(OUT, exist_ok=True)
    with cf.ThreadPoolExecutor(8) as ex:
        for r in ex.map(one, [k for k in JOBS if not a.only or re.search(a.only, k)]): print(r, flush=True)
