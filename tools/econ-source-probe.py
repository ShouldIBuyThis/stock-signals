#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""실물경제 새 자료처 호출 시험(읽기 전용 · 연구용) — 주소당 1번, 거절되면 그 기관은 멈춘다. 저장소에는 아무것도 쓰지 않는다.

  python tools/econ-source-probe.py --have   # 지금 쓰는 지표마다 확보된 과거 길이
  python tools/econ-source-probe.py --new    # 새 후보 주소(키 없음)의 응답·과거 길이
웹페이지는 robots.txt를 먼저 읽고, 금지면 부르지 않는다. 공식 API와 공식 내려받기 주소는 안내된 방식으로만 부른다.
"""
import argparse, concurrent.futures as cf, io, json, re, sys, time, urllib.error, urllib.parse, urllib.request, urllib.robotparser, zipfile

UA = "Mozilla/5.0 (compatible; public-data-check)"
DEAD, OUT = {}, []


def get(url, data=None, cap=90_000_000, to=50):
    h = urllib.parse.urlsplit(url).netloc
    if h in DEAD:
        raise RuntimeError(f"건너뜀(앞에서 {DEAD[h]})")
    q = urllib.request.Request(url, data=json.dumps(data).encode() if data is not None else None,
                               headers={"User-Agent": UA, "Accept": "*/*", **({"Content-Type": "application/json"} if data is not None else {})})
    try:
        with urllib.request.urlopen(q, timeout=to) as r:
            return r.status, r.headers.get_content_type(), r.read(cap), r.geturl()
    except urllib.error.HTTPError as e:
        if e.code in (401, 403, 429):
            DEAD[h] = f"거절 {e.code}"
        raise RuntimeError(f"HTTP {e.code} {e.read(160)[:160]!r}")


def page(url):
    """웹페이지: robots.txt 먼저."""
    u = urllib.parse.urlsplit(url)
    rp = urllib.robotparser.RobotFileParser()
    try:
        rp.parse(get(f"{u.scheme}://{u.netloc}/robots.txt")[2].decode("utf-8", "replace").splitlines())
    except RuntimeError as e:
        if "HTTP 404" not in str(e):
            raise RuntimeError(f"robots 확인 못 함 → 부르지 않음 ({e})")
        rp.parse([])
    if not rp.can_fetch(UA, url):
        raise RuntimeError("robots.txt가 막음 → 부르지 않음")
    return get(url)[2].decode("utf-8", "replace")


J = lambda b: json.loads(b)
span = lambda a: f"{min(a)}~{max(a)} ({len(set(a))}개)" if a else "없음"
links = lambda t, pat: list(dict.fromkeys(re.findall(r'href="([^"]+(?:%s)[^"]*)"' % pat, t, re.I)))


def census(prog, want):
    s, t, b, _ = get(f"https://www.census.gov/econ_getzippedfile/?programCode={prog}")
    z = zipfile.ZipFile(io.BytesIO(b))
    r = [f"{s} {len(b) // 1024}KB {z.namelist()[:3]}"]
    x = max(z.namelist(), key=lambda n: z.getinfo(n).file_size)
    L = z.read(x).decode("utf-8", "replace").splitlines()
    for w in want:
        r += [f"  {w}: " + " | ".join(l[:110] for l in L[:4000] if re.search(w, l))[:420]]
    yr = re.findall(r"\b(?:Q[1-4]|[1-4]Q)[ -]?((?:19|20)\d\d)\b", "\n".join(L[:6000]))
    r += [f"  분기 연도 {span(yr)}"]
    return "\n".join(r)


def bls():
    ids = ["PCU524114524114", "PCU325414325414", "PCU3391--3391--", "PCU622110622110", "CES6562200001", "CES6054171401", "CES6054171101", "CES3133910001", "CUSR0000SEMF01", "PCU622---622---"]
    d = J(get("https://api.bls.gov/publicAPI/v2/timeseries/data/", {"seriesid": ids, "startyear": "2017", "endyear": "2026"})[2])
    return d["status"] + "\n  " + "\n  ".join(f"{s['seriesID']} {span([x['year'] + '-' + x['period'][1:] for x in s['data']])}" for s in d["Results"]["series"]) + f"\n  메시지 {d.get('message')}"[:500]


def eia860m():
    t = page("https://www.eia.gov/electricity/data/eia860m/")
    l = links(t, r"\.xlsx"); r = [f"파일 {len(l)}개 {l[0] if l else ''} … {l[-1] if l else ''}"]
    import openpyxl
    ok = 0
    for u in l[:3] + l[-1:]:
        s, ty, b, _ = get(urllib.parse.urljoin("https://www.eia.gov/electricity/data/eia860m/", u))
        if b[:2] != b"PK":          # 아직 안 올라온 달은 안내 페이지가 온다
            r.append(f"  {u[-44:]} 엑셀 아님 {ty} {b[:60]!r}"); continue
        if u != l[-1] and ok: continue
        ok += 1
        wb = openpyxl.load_workbook(io.BytesIO(b), read_only=True)
        n = {}
        for sh in wb.sheetnames[:2]:
            for row in wb[sh].iter_rows(values_only=True):
                for c in row:
                    if isinstance(c, str) and c in ("Solar Photovoltaic", "Batteries", "Nuclear"):
                        n[f"{sh}/{c}"] = n.get(f"{sh}/{c}", 0) + 1
        r.append(f"  {u[-44:]} {len(b) // 1024}KB {wb.sheetnames[:4]} {n}")
    return "\n".join(r)


def imf():
    t = page("https://www.imf.org/en/research/commodity-prices")
    l = links(t, r"\.xls|external-data"); r = [f"엑셀 링크 {l[:4]}"]
    if l:
        s, ty, b, u = get(urllib.parse.urljoin("https://www.imf.org/", l[0]))
        import openpyxl
        wb = openpyxl.load_workbook(io.BytesIO(b), read_only=True); R = list(wb[wb.sheetnames[0]].iter_rows(values_only=True))
        for j in range(len(R[0])):
            hd = " ".join(str(R[i][j]) for i in range(min(4, len(R))) if R[i][j])
            if re.search(r"uran|lithi|cobalt|rare", hd, re.I):
                v = [str(q[0]) for q in R[4:] if isinstance(q[j], (int, float))]
                r.append(f"  {hd[:90]} {v[0] if v else '-'}~{v[-1] if v else '-'} ({len(v)})")
    return "\n".join(r)


def eia_u():
    t = page("https://www.eia.gov/uranium/production/quarterly/"); l = links(t, r"tbl1\.xls"); r = [f"링크 {l[:3]}"]
    if l:
        try:
            b = get(urllib.parse.urljoin("https://www.eia.gov/uranium/production/quarterly/", l[0]))[2]
        except RuntimeError as e:
            return r[0] + f" · 파일 {str(e)[:60]}"
        import pandas as pd
        d = pd.read_excel(io.BytesIO(b), header=None); r.append(f"  {d.shape} 첫 줄 {d.iloc[3:6].astype(str).values.tolist()} 끝 {d.iloc[-6:-2].astype(str).values.tolist()}"[:900])
    return "\n".join(r)


def medicaid():
    u = "https://data.medicaid.gov/api/1/datastore/query/2957a7f9-9a15-453e-9afd-3bbdcbac8fd3/0?limit=5&conditions[0][property]=product_name&conditions[0][value]=WEGOVY%25&conditions[0][operator]=like"
    d = J(get(u)[2]); return f"건수 {d.get('count')} 칸 {list(d['results'][0])[:14] if d.get('results') else '-'} 예 {d['results'][:1]}"[:900]


def dk(tb, var, pat):
    d = J(get(f"https://api.statbank.dk/v1/tableinfo/{tb}?lang=en")[2]); r = [f"{d.get('text')} 갱신 {d.get('updated')}"]
    for v in d["variables"]:
        w = [f"{x['id']}={x['text']}" for x in v["values"] if re.search(pat, x["text"], re.I)]
        if w: r.append(f"  {v['id']}: {w[:4]}")
        if v.get("time"): r.append(f"  기간 {v['values'][0]['id']}~{v['values'][-1]['id']} ({len(v['values'])})")
    return "\n".join(r)


def ctg():
    v = J(get("https://clinicaltrials.gov/api/v2/version")[2]); r = [str(v)]
    for a, b in (("2025-11-01", "2025-11-30"), ("2016-11-01", "2016-11-30")):
        q = urllib.parse.quote(f"AREA[StudyFirstPostDate]RANGE[{a},{b}] AND AREA[LeadSponsorClass]INDUSTRY AND AREA[Phase](PHASE2 OR PHASE3)")
        r.append(f"  산업계 2·3상 새 등록 {a[:7]}: {J(get(f'https://clinicaltrials.gov/api/v2/studies?filter.advanced={q}&countTotal=true&pageSize=1&fields=NCTId')[2]).get('totalCount')}"); time.sleep(1)
    return "\n".join(r)


def fda():
    d = J(get("https://api.fda.gov/download.json")[2])["results"]["drug"]["drugsfda"]; r = [f"승인 이력 {d['export_date']} {d['total_records']}건 {[p['size_mb'] for p in d['partitions']]}MB"]
    z = zipfile.ZipFile(io.BytesIO(get(d["partitions"][0]["file"])[2])); R = J(z.read(z.namelist()[0]))["results"]
    n = {}
    for a in R:
        for s in a.get("submissions") or []:
            if s.get("submission_type") == "ORIG" and s.get("submission_status") == "AP" and (s.get("submission_class_code") == "TYPE 1" or a["application_number"].startswith("BLA")):
                y = (s.get("submission_status_date") or "")[:4]; n[y] = n.get(y, 0) + 1
    r.append("  신물질·생물의약품 첫 승인(연도별) " + str({k: n[k] for k in sorted(n)[-13:]}) + f" 첫해 {min(k for k in n if k)}")
    k = J(get("https://api.fda.gov/device/510k.json?search=decision_date:[20160101+TO+20261130]&count=decision_date")[2])["results"]
    r.append(f"  의료기기 510(k) 날짜 {span([x['time'] for x in k])}")
    return "\n".join(r)


def cms():
    D = J(get("https://data.cms.gov/data.json")[2])["dataset"]; r = [f"목록 {len(D)}개"]
    for nm in ("Medicare Monthly Enrollment", "Medicare Quarterly Part D Spending by Drug"):
        for d in D:
            if d["title"].strip() == nm:
                r.append(f"  {nm}: 갱신 {d.get('modified')} 기간 {d.get('temporal')} 주기 {d.get('accrualPeriodicity')} 판 {len(d.get('distribution', []))} 이용조건 {d.get('license')}")
    return "\n".join(r)


def mts():
    f = "https://api.fiscaldata.treasury.gov/services/api/fiscal_service/v1/accounting/mts/mts_table_5?"
    a = J(get(f + "sort=record_date&page[size]=1")[2])["data"][0]["record_date"]; b = J(get(f + "filter=record_date:eq:2026-11-30&page[size]=500")[2])["data"]
    return f"첫 기록 {a} · 2026-11 줄 {len(b)} · " + str([x["classification_desc"] for x in b if re.search("medicare|medicaid|health insurance", x["classification_desc"], re.I)][:6])


def usa():
    d = J(get("https://api.usaspending.gov/api/v2/search/spending_over_time/", {"group": "month", "filters": {"psc_codes": ["1550"], "time_period": [{"start_date": "2007-10-01", "end_date": "2026-09-30"}], "award_type_codes": ["A", "B", "C", "D"]}})[2])["results"]
    v = [(x["time_period"]["fiscal_year"], x["time_period"]["month"], round(x["aggregated_amount"] / 1e6, 1)) for x in d]
    y = {}
    for a, _, c in v: y[a] = round(y.get(a, 0) + c)
    return f"무인기(1550) {len(v)}개월, 회계연도별 백만달러 {y} · 최근 6개월 {v[-6:]}"


def statcan():
    u = J(get("https://www150.statcan.gc.ca/t1/wds/rest/getFullTableDownloadCSV/16100019/en")[2])["object"]
    z = zipfile.ZipFile(io.BytesIO(get(u)[2])); L = z.read([n for n in z.namelist() if "Meta" not in n][0]).decode("utf-8-sig").splitlines()
    w = [l for l in L if "ranium" in l]; v = sorted({l.split(",")[0].strip(chr(34)) for l in w}); return f"우라늄 {len(w)}줄 {v[0]}~{v[-1]} ({len(v)}개월) 끝 {w[-1][:200]}"


def bea():
    b = get("https://apps.bea.gov/national/Release/TXT/NipaDataM.txt")[2].decode("latin1").splitlines(); m = {}
    for l in b[1:]:
        c, p = l.split(",")[:2]
        if c in ("DPHCRC", "DHSPRC", "DHINRC", "DPHMRC", "DDRXRC"): m.setdefault(c, []).append(p.strip('"'))
    return f"{len(b)}줄 " + str({k: span(v) for k, v in m.items()})


def cdc():
    d = J(get("https://data.cdc.gov/resource/ua7e-t2fy.json?jurisdiction=USA&$select=min(weekendingdate),max(weekendingdate),count(*)".replace(" ", "%20"))[2]); return str(d)[:300]


def nih():
    return str(J(get("https://api.reporter.nih.gov/v2/projects/search", {"criteria": {"award_notice_date": {"from_date": "2026-11-01", "to_date": "2026-11-30"}}, "include_fields": ["AwardAmount"], "limit": 1})[2]).get("meta"))[:300]


def kobc():
    t = page("https://www.kobc.or.kr/ebz/shippinginfo/timeseries/gridList.do?mId=0304000000"); return f"{len(t)}자 날짜 {span(re.findall(r'20[12][0-9][-.][01][0-9][-.][0-3][0-9]', t))} 내려받기 {re.findall(r'(?:action|href)=.([^ >]*(?:xcel|down)[^ >]*)', t, re.I)[:4]}"


def dgk():
    r = []
    for i, k in (("15101609/openapi.do", "관세청 품목별 수출입"), ("15131881/fileData.do", "KOBC")):
        t = re.sub(r"\s+", " ", re.sub(r"<[^>]+>", " ", page(f"https://www.data.go.kr/data/{i}"))); r.append(k + ": " + " / ".join(t[m.start() - 10:m.start() + 90] for m in list(re.finditer(r"이용허락범위|일일 ?트래픽|업데이트 주기|수정일", t))[:5])); time.sleep(1)
    return "\n  ".join(r)[:1400]


def ecos():
    r, b = [], "https://ecos.bok.or.kr/api/"
    for c in ("901Y032", "901Y038", "512Y007", "301Y014", "901Y073", "901Y124"):
        d = J(get(f"{b}StatisticItemList/sample/json/kr/1/10/{c}")[2]); R = (d.get("StatisticItemList") or {}).get("row") or []
        r.append(f"  {c} " + (f"{R[0]['STAT_NAME'][:40]} 항목 {d['StatisticItemList']['list_total_count']} · {R[0]['ITEM_NAME']} {R[0]['CYCLE']} {R[0]['START_TIME']}~{R[0]['END_TIME']} ({R[0]['DATA_CNT']})" if R else str(d)[:160])); time.sleep(.5)
    for c, i in (("403Y001", "30911AA"), ("402Y014", "30911AA")):
        d = J(get(f"{b}StatisticSearch/sample/json/kr/1/10/{c}/M/202601/202611/{i}")[2]); R = (d.get("StatisticSearch") or {}).get("row") or []
        r.append(f"  {c}/{i} " + (f"{R[0]['STAT_NAME'][:30]} {R[0]['ITEM_NAME1']} {[(x['TIME'], x['DATA_VALUE']) for x in R][-3:]}" if R else str(d)[:160])); time.sleep(.5)
    return "sample 키(공식 시험용)\n" + "\n".join(r)


def comext():
    u = "https://ec.europa.eu/eurostat/api/comext/dissemination/statistics/1.0/data/ds-045409?format=JSON&lang=en&freq=M&reporter=EU27_2020&partner=KR&flow=1&indicators=VALUE_IN_EUROS&sinceTimePeriod=2010-01&product=3002&product=8504&product=8542"
    d = J(get(u, to=80)[2]); return f"값 {len(d['value'])} 기간 {span(list(d['dimension']['time']['category']['index']))} 품목 {list(d['dimension']['product']['category']['index'])}"


def oecd():
    s, t, b, _ = get("https://sdmx.oecd.org/public/rest/data/OECD.SDD.STES,DSD_STES@DF_INDSERV/KOR.M.PRVM.IX.C.Y._Z._Z.N?startPeriod=2016-01&format=csvfile"); L = b.decode().splitlines(); return f"{s} {len(L)}줄 {L[1][:200] if len(L) > 1 else L[:1]}"


def fdakr():
    d = J(get('https://api.fda.gov/drug/drugsfda.json?search=sponsor_name:%22CELLTRION%22&limit=10')[2]); return f"미국 승인 신청 {d['meta']['results']['total']}건"


NEW = {"인구조사국 QFR(의약품 매출·이익)": lambda: census("QFR", ["harmaceutical"]), "인구조사국 QSS(병원·외래·재택)": lambda: census("QSS", [r"\b622\b|622T", "6214", "6216"]), "노동통계국 새 계열": bls, "EIA-860M(태양광·배터리·원전 설비)": eia860m, "IMF 원자재 월 가격": imf,
       "EIA 우라늄 분기 생산": eia_u, "메디케이드 약별 지출": medicaid, "덴마크 의약품 생산": lambda: dk("IPOP2021", "", "harma"), "덴마크 수출(SITC)": lambda: dk("SITC2R4M", "", "medicin|pharma"), "ClinicalTrials.gov": ctg, "미국 FDA": fda,
       "메디케어": cms, "재무부 월간 수지": mts, "국방 드론 계약": usa, "캐나다 우라늄": statcan, "미국 상무부 처방약 지출": bea, "질병통제센터 병상": cdc, "국립보건원 연구비": nih, "한국해양진흥공사 운임": kobc,
       "공공데이터포털 이용조건": dgk, "한국은행 ECOS": ecos, "EU의 한국산 수입": comext, "OECD 한국 생산": oecd, "셀트리온 미국 승인": fdakr}


def one(k):
    t = time.time()
    try:
        r = NEW[k]()
    except Exception as e:
        r = f"실패 {type(e).__name__}: {str(e)[:260]}"
    return f"■ {k} ({time.time() - t:.0f}초)\n{r}"


def have():
    import importlib.util, os, tempfile
    s = importlib.util.spec_from_file_location("gap", os.path.join(os.path.dirname(os.path.abspath(__file__)), "econ-gap-lab.py")); G = importlib.util.module_from_spec(s); s.loader.exec_module(G)
    L2, L1, ED = G.L2, G.L1, G.ED; tmp = tempfile.mkdtemp(prefix="probe"); os.makedirs(os.path.join(tmp, "economic_history"), exist_ok=True)
    today = str(ED.now_et().date()); ids = sorted({i for l in L2.MAP.values() for i, _ in L2.parse(l)})
    prod, raw, extra, xr, X = L2.collect2(False, today, tmp); o = {}
    for i in ids:
        q = X[i] if i in X else xr[i] if i in xr else raw.get(i)
        if q is None or not len(q): o[i] = None; continue
        q = q.dropna(); o[i] = [f"{q.index[0]:%Y-%m}", f"{q.index[-1]:%Y-%m}", int(len(q))]
    print("HAVE", json.dumps(o, ensure_ascii=False))


if __name__ == "__main__":
    a = argparse.ArgumentParser(); a.add_argument("--have", action="store_true"); a.add_argument("--new", action="store_true"); a.add_argument("--only"); a = a.parse_args()
    if a.new:
        ks = [k for k in NEW if not a.only or re.search(a.only, k)]
        with cf.ThreadPoolExecutor(6) as ex:
            for r in ex.map(one, ks): print(r, flush=True)
    if a.have: have()
