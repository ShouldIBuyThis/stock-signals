#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""헬스케어 세부 산업 공식 자료 수집 시험(읽기 전용 · CI 전용). 저장소에는 아무것도 쓰지 않는다.

  python tools/hc-collect.py --out /tmp/hc          # 전부
  python tools/hc-collect.py --out /tmp/hc --only 'FDA|QFR'
주소마다 실패해도 계속 간다. 웹 페이지는 robots.txt를 먼저 보고, 거절(403·429)은 다시 시도하지 않는다.
시계열은 기간과 개수만 찍는다(비교 시험의 사전 등록 전에 결과를 보지 않으려고).
"""
import argparse, collections, concurrent.futures as cf, importlib.util, io, json, os, re, time, urllib.parse, zipfile

HERE = os.path.dirname(os.path.abspath(__file__))


def mod(n, f):
    s = importlib.util.spec_from_file_location(n, os.path.join(HERE, f)); m = importlib.util.module_from_spec(s); s.loader.exec_module(m); return m


PR = mod("probe", "econ-source-probe.py")
get, page, J = PR.get, PR.page, PR.J
OUT, Y = "/tmp/hc", 2026
q = urllib.parse.quote


def save(n, o):
    json.dump(o, open(os.path.join(OUT, n + ".json"), "w"), ensure_ascii=False)


def ser(s):
    return {f"{d:%Y-%m-%d}": float(v) for d, v in s.dropna().items()}


def cov(d):
    k = sorted(d); return f"{k[0]}~{k[-1]} ({len(k)})" if k else "없음"


def census():
    L2 = mod("lab2", "econ-score-lab2.py"); r = []
    for c in ("QFR", "QSS", "M3"):
        try:
            cat, typ, S = L2.census_zip(c)
        except Exception as e:
            r.append(f"  {c} 실패 {type(e).__name__} {str(e)[:120]}"); continue
        save(c, {"cat": cat, "typ": typ, "s": {"|".join(k): ser(v) for k, v in S.items()}})
        r.append(f"  {c} 계열 {len(S)} · 자료종류 {[f'{a}={b[:34]}' for a, b in typ.values()][:40]}")
        if c != "M3":
            r.append("   항목 " + " / ".join(f"{a}={b[:44]}" for a, b in cat.values()))
            want = "385" if c == "QFR" else r"62|5241|5417"
            r += [f"   {'|'.join(k)} {cov(ser(v))}" for k, v in S.items() if re.match(want, k[0])][:60]
    return "\n".join(r)


def bea():
    R = get("https://apps.bea.gov/national/Release/TXT/SeriesRegister.txt")[2].decode("latin1").splitlines()
    pat = r"harmaceutical|rescription|herapeutic|ospital|ealth insurance|ealth care|hysician|ursing home|ental services"
    import csv
    nm = {}
    for l in csv.reader(R[1:]):
        if len(l) > 4 and re.search(pat, l[1]): nm[l[0]] = [l[1], l[2], l[3], l[4][:60]]
    D = {}
    for l in csv.reader(io.StringIO(get("https://apps.bea.gov/national/Release/TXT/NipaDataM.txt")[2].decode("latin1"))):
        if l and l[0] in nm:
            p = l[1]; D.setdefault(l[0], {})[f"{p[:4]}-{p[5:7]}-01"] = float(l[2].replace(",", ""))
    save("BEA", {"n": {k: nm[k] for k in D}, "s": D})
    return "\n".join(f"  {k} {nm[k][:3]} {cov(v)}" for k, v in sorted(D.items()))


BL = {"PCU325412325412": "의약품 완제 가격", "PCU325414325414": "생물의약품 가격", "PCU339112339112": "수술·의료 기구 가격", "PCU339113339113": "수술용품 가격", "PCU334510334510": "전자 의료기기 가격",
      "PCU622110622110": "병원 가격", "PCU6211--6211--": "의원 가격", "PCU524114524114": "건강보험료 가격", "CUSR0000SEMF01": "처방약 소비자물가", "CUSR0000SEMD": "병원 소비자물가", "CUSR0000SEME": "건강보험 소비자물가",
      "CES6562200001": "병원 고용", "CES6562100001": "외래 고용", "CES6562300001": "요양 고용", "CES3133910001": "의료기기 제조 고용", "CES3232540001": "의약품 제조 고용", "CES6054171401": "생명공학 연구 고용", "CES6054171001": "연구개발 고용", "CES5552411401": "건강보험사 고용", "CES6562110001": "의원 고용", "CES6562160001": "재택 의료 고용"}


def bls():
    ES = mod("es", "econ_sources.py"); B, m = {}, set()
    for a, b in ((1997, 2006), (2007, 2016), (2017, Y)):
        o, g = ES.bls_v1(list(BL), a, b); m.add(g[:200])
        for k, s in o.items(): B.setdefault(k, {}).update(ser(s))
        time.sleep(1)
    save("BLS", {"n": BL, "s": B})
    return "\n".join(f"  {k} {BL[k]} {cov(B.get(k, {}))}" for k in BL)


def g17():
    t = get("https://www.federalreserve.gov/releases/g17/ipdisk/ip_sa.txt")[2].decode("latin1"); S = {}
    for l in t.splitlines():
        w = re.findall(r'"[^"]*"|\S+', l)
        i = 1 if w and ":" in w[0] else 0
        if len(w) > i + 2 and re.search(r"3254|3391|3345|B5121|B51214|B521", w[i]) and re.fullmatch(r"\d{4}", w[i + 1]):
            for m, v in enumerate(w[i + 2:i + 14], 1):
                try: S.setdefault(w[i].strip('"'), {})[f"{w[i + 1]}-{m:02d}-01"] = float(v)
                except ValueError: pass
    save("G17", S); return "\n".join(f"  {k} {cov(v)}" for k, v in S.items())


def fda():
    d = J(get("https://api.fda.gov/download.json")[2])["results"]["drug"]["drugsfda"]
    z = zipfile.ZipFile(io.BytesIO(get(d["partitions"][0]["file"], to=180)[2])); R = J(z.read(z.namelist()[0]))["results"]
    nme, eff, L = collections.Counter(), collections.Counter(), []
    for a in R:
        for s in a.get("submissions") or []:
            if s.get("submission_status") != "AP" or not s.get("submission_status_date"): continue
            dt = s["submission_status_date"]; m = f"{dt[:4]}-{dt[4:6]}-01"
            if s.get("submission_type") == "ORIG" and (s.get("submission_class_code") == "TYPE 1" or a["application_number"].startswith("BLA")):
                nme[m] += 1; L.append([dt, a["application_number"], a.get("sponsor_name"), ((a.get("products") or [{}])[0]).get("brand_name"), s.get("submission_class_code")])
            if s.get("submission_type") == "SUPPL" and s.get("submission_class_code") == "EFFICACY" and a["application_number"][:3] in ("NDA", "BLA"): eff[m] += 1
    K = {}
    for u, f in (("510k", "decision_date"), ("pma", "decision_date")):
        for y in range(2008, Y + 1):
            try:
                x = J(get(f"https://api.fda.gov/device/{u}.json?search={f}:[{y}0101+TO+{y}1231]&count={f}")[2])["results"]
                for r in x: K.setdefault(u, collections.Counter())[f"{r['time'][:4]}-{r['time'][4:6]}-01"] += r["count"]
            except Exception as e: K.setdefault("err", []).append(f"{u}{y} {str(e)[:50]}")
            time.sleep(.3)
    try:
        sh = J(get("https://api.fda.gov/drug/shortages.json?search=generic_name:(semaglutide+OR+tirzepatide+OR+liraglutide)&limit=50")[2])["results"]
        sh = sorted({(x.get("generic_name", "")[:30], x.get("status"), x.get("initial_posting_date"), x.get("update_date")) for x in sh})
    except Exception as e: sh = str(e)[:100]
    save("FDA", {"export": d["export_date"], "nme": nme, "eff": eff, "list": sorted(L)[-90:], "dev": K, "short": sh})
    return f"  자료일 {d['export_date']} · 신물질·생물의약품 첫 승인 {cov(nme)} · 새 적응증(효능 추가) {cov(eff)} · 의료기기 {[(k, cov(v)) for k, v in K.items() if k != 'err']} {K.get('err', '')}\n  공급 부족 목록 {sh}"


def ctg():
    S = {"p23": {}, "p1": {}, "glp1": {}}
    b = "https://clinicaltrials.gov/api/v2/studies?countTotal=true&pageSize=1&fields=NCTId&filter.advanced="
    for y in range(2008, Y + 1):
        for k in range(4):
            a, e = f"{y}-{k * 3 + 1:02d}-01", f"{y}-{k * 3 + 3:02d}-{(31, 30, 30, 31)[k]}"
            if a > "2026-10-01": continue
            for n, ph in (("p23", "PHASE2 OR PHASE3"),) + ((("p1", "PHASE1"),) if y >= 2014 else ()):
                S[n][f"{y}-{k * 3 + 3:02d}-01"] = J(get(b + q(f"AREA[StudyFirstPostDate]RANGE[{a},{e}] AND AREA[LeadSponsorClass]INDUSTRY AND AREA[Phase]({ph})"))[2])["totalCount"]; time.sleep(.35)
        if y >= 2014:
            S["glp1"][str(y)] = J(get(b + q(f"AREA[StudyFirstPostDate]RANGE[{y}-01-01,{y}-12-31] AND AREA[LeadSponsorClass]INDUSTRY AND AREA[InterventionName](semaglutide OR tirzepatide OR retatrutide OR orforglipron OR liraglutide OR cagrilintide OR survodutide OR maridebart)"))[2])["totalCount"]
    save("CTG", S); return f"  2·3상 {cov(S['p23'])} · 1상 {cov(S['p1'])} · GLP-1 계열 {S['glp1']}"


GLP = ("OZEMPIC", "WEGOVY", "RYBELSUS", "MOUNJARO", "ZEPBOUND", "SAXENDA", "FOUNDAYO")


def mcat(txt):
    I = {}
    for p in range(1, 4):
        d = J(get(f"https://data.medicaid.gov/api/1/search?fulltext={q(txt)}&page-size=100&page={p}")[2]); R = d.get("results") or {}
        R = list(R.values()) if isinstance(R, dict) else R
        for x in R: I[x.get("title", "")] = x.get("identifier")
        if len(R) < 100: break
    return I


def dk(i, conds, props, lim=2000):
    u = f"https://data.medicaid.gov/api/1/datastore/query/{i}/0?limit={lim}" + "".join(f"&properties[{n}]={p}" for n, p in enumerate(props))
    for n, (p, v, o) in enumerate(conds): u += f"&conditions[{n}][property]={p}&conditions[{n}][value]={q(v)}&conditions[{n}][operator]={q(o)}"
    return J(get(u, to=90)[2])


def sdud():
    I = mcat("State Drug Utilization Data"); ys = {int(m[1]): v for t, v in I.items() for m in [re.search(r"State Drug Utilization Data (20\d\d)$", t.strip())] if m}; S, er = {}, []
    P = ["product_name", "quarter", "units_reimbursed", "number_of_prescriptions", "total_amount_reimbursed", "utilization_type"]
    for y in range(2018, Y + 1):
        for g in GLP:
            if y not in ys: er.append(f"{y} 파일 없음"); break
            try:
                for r in dk(ys[y], [("state", "XX", "="), ("product_name", g[:10] + "%", "like")], P).get("results", []):
                    k = f"{y}Q{int(float(r['quarter']))}"; a = S.setdefault(g, {}).setdefault(k, [0, 0, 0])
                    for n, c in enumerate(P[2:5]):
                        try: a[n] += float(r[c] or 0)
                        except ValueError: pass
            except Exception as e: er.append(f"{y}{g} {str(e)[:60]}")
            time.sleep(.25)
    save("SDUD", S); return f"  해마다 파일 {sorted(ys)} 오류 {er[:6]}\n" + "\n".join(f"  {g} {cov(v)}" for g, v in S.items())


def nadac():
    I = mcat("NADAC National Average Drug Acquisition Cost"); ys = {int(m[1]): v for t, v in I.items() for m in [re.search(r"NADAC.*?(20\d\d)$", t.strip())] if m}; S, er = {}, []
    for y in range(2021, Y + 1):
        for g in GLP[:5]:
            if y not in ys: er.append(f"{y} 파일 없음"); break
            try:
                for r in dk(ys[y], [("ndc_description", g + "%", "like")], ["ndc_description", "nadac_per_unit", "effective_date", "as_of_date"], 8000).get("results", []):
                    S.setdefault(g, {}).setdefault(r["ndc_description"], {})[r["effective_date"]] = float(r["nadac_per_unit"])
            except Exception as e: er.append(f"{y}{g} {str(e)[:70]}")
            time.sleep(.25)
    save("NADAC", S); return f"  해마다 {sorted(ys)} 이름 {list(I)[:4]} 오류 {er[:5]}\n" + "\n".join(f"  {g} 품목 {len(v)} {cov({d: 1 for x in v.values() for d in x})}" for g, v in S.items())


def cms():
    D = J(get("https://data.cms.gov/data.json", to=120)[2])["dataset"]; r, o = [f"  목록 {len(D)}"], {}
    T = {re.sub(r" : \d{4}-\d\d-\d\d$", "", d["title"].strip()): d for d in sorted(D, key=lambda d: d["title"])}          # 제목 끝에 관측월이 붙는다 → 가장 새 판
    for nm in T:
        if re.search(r"Medicare Monthly Enrollment|Part [BD] Spending by Drug|Medical Loss", nm):
            ds = T[nm].get("distribution") or []; api = [x for x in ds if x.get("format") == "API"]
            r.append(f"  {nm} 갱신 {T[nm].get('modified')} 기간 {T[nm].get('temporal')} API {len(api)} 판 {[x.get('title', '')[-24:] for x in ds][:6]}")
    try:
        u = next(x["accessURL"] for x in T["Medicare Monthly Enrollment"]["distribution"] if x.get("format") == "API"); E, off = [], 0
        while True:
            x = J(get(f"{u}?filter[BENE_GEO_LVL]=National&size=1000&offset={off}", to=90)[2]); E += x; off += 1000
            if len(x) < 1000 or off > 5000: break
        save("ENR", E); r.append(f"  가입자 전국 {len(E)}줄 칸 {list(E[0])[:14] if E else '-'} 연도 {sorted({x.get('YEAR') for x in E})}")
    except Exception as e: r.append(f"  가입자 실패 {str(e)[:120]}")
    try:
        u = next(x["accessURL"] for x in T["Medicare Quarterly Part D Spending by Drug"]["distribution"] if x.get("format") == "API"); P = []
        for g in ("Ozempic", "Wegovy", "Mounjaro", "Zepbound", "Rybelsus"): P += J(get(f"{u}?filter[Brnd_Name]={g}&size=100")[2]); time.sleep(.3)
        save("PARTD", P); r.append(f"  파트D 분기 {len(P)}줄 칸 {list(P[0]) if P else '-'} 기간 {sorted({str(x.get('Year')) for x in P})}")
    except Exception as e: r.append(f"  파트D 실패 {str(e)[:120]}")
    return "\n".join(r)


def euro():
    S = {}; b = "https://ec.europa.eu/eurostat/api/dissemination/statistics/1.0/data/sts_inpr_m?format=JSON&lang=en&nace_r2=C21&s_adj=SCA&sinceTimePeriod=2000-01&geo="
    r = []
    for g in ("DK", "IE", "EU27_2020"):
        try:
            d = J(get(b + g, to=80)[2]); un = d["dimension"]["unit"]["category"]["index"]; tm = d["dimension"]["time"]["category"]["index"]; n = len(tm); L = {}
            for u, i in un.items():
                v = {t: d["value"].get(str(i * n + j)) for t, j in tm.items()}; L[u] = {f"{t}-01": x for t, x in v.items() if x is not None}
            u = max((x for x in L if x.startswith("I")), key=lambda x: (len(L[x]), x)); S["ip_" + g] = L[u]; r.append(f"  의약품 생산 {g} {u} {cov(L[u])}")
        except Exception as e: r.append(f"  생산 {g} 실패 {str(e)[:120]}")
        time.sleep(1)
    c = "https://ec.europa.eu/eurostat/api/comext/dissemination/statistics/1.0/data/ds-045409?format=JSON&lang=en&freq=M&partner=US&flow=2&indicators=VALUE_IN_EUROS&indicators=QUANTITY_IN_100KG&sinceTimePeriod=2012-01"
    for g in ("DK", "IE", "EU27_2020"):
        for p in ("3004", "2937", "9018"):
            try:
                d = J(get(f"{c}&reporter={g}&product={p}", to=90)[2]); I = d["dimension"]["indicators"]["category"]["index"]; tm = d["dimension"]["time"]["category"]["index"]; n = len(tm)
                for k, i in I.items(): S[f"x_{g}_{p}_{k[:3]}"] = {f"{t}-01": d["value"][str(i * n + j)] for t, j in tm.items() if str(i * n + j) in d["value"]}
                r.append(f"  미국행 수출 {g} {p} " + cov(S[f"x_{g}_{p}_VAL"]))
            except Exception as e: r.append(f"  수출 {g} {p} 실패 {str(e)[:120]}")
            time.sleep(1)
    save("EURO", S); return "\n".join(r)


def cdc():
    d = J(get("https://data.cdc.gov/resource/ua7e-t2fy.json?jurisdiction=USA&$select=weekendingdate,numinptbeds,numinptbedsocc&$order=weekendingdate&$limit=2000".replace(" ", "%20"))[2])
    S = {x["weekendingdate"][:10]: float(x["numinptbedsocc"]) for x in d if x.get("numinptbedsocc")}; save("BEDS", S); return "  입원 병상 사용 " + cov(S)


CO = {"대형 제약": "LLY NVO JNJ MRK PFE ABBV BMY AZN NVS GSK SNY AMGN", "바이오": "VRTX REGN GILD BIIB MRNA ALNY INCY ARGX BMRN", "의료기기·로봇수술": "ISRG MDT SYK BSX ABT EW ZBH GEHC", "병원·의료서비스": "HCA THC UHS CYH DVA ENSG",
      "건강보험": "UNH ELV CI HUM CNC CVS MOH", "국내 제약·바이오": "207940.KS 068270.KS 000100.KS 128940.KS 196170.KQ", "전력망": "ETN HUBB PWR GEV NVT 267260.KS 010120.KS 298040.KS", "AI 인프라": "NVDA DELL SMCI VRT ANET",
      "클라우드 투자": "MSFT GOOGL AMZN META ORCL", "원전": "CEG VST CCJ LEU BWXT OKLO SMR", "광통신": "COHR LITE CIEN GLW AAOI", "사이버보안": "CRWD PANW ZS FTNT NET S", "양자컴퓨터": "IONQ RGTI QBTS QUBT"}


def firms():
    import yfinance as yf, pandas as pd
    def one(t):
        o = {}
        for a in range(2):
            try:
                k = yf.Ticker(t); s = k.quarterly_income_stmt; c = k.quarterly_cashflow
                for n, d, l in (("rev", s, "Total Revenue"), ("op", s, "Operating Income"), ("rd", s, "Research And Development"), ("cx", c, "Capital Expenditure")):
                    if d is not None and l in d.index: o[n] = {f"{x:%Y-%m-%d}": float(v) for x, v in d.loc[l].dropna().items()}
                if o: break
            except Exception as e: o = {"err": str(e)[:60]}
            time.sleep(2)
        return t, o
    T = [t for v in CO.values() for t in v.split()]
    with cf.ThreadPoolExecutor(3) as ex: R = dict(ex.map(one, T))
    save("FIRMS", {"g": CO, "d": R}); r = []
    def yo(d):
        ks = sorted(d or {}); L = ks[-1] if ks else None; p = [k for k in ks if L and 350 <= (pd.Timestamp(L) - pd.Timestamp(k)).days <= 380]
        return (L, None if not p or d[p[0]] == 0 else round((d[L] / d[p[0]] - 1) * 100, 1) if d[p[0]] > 0 else "전년 적자") if L else (None, None)
    for g, v in CO.items():
        r.append(f"  [{g}] " + " · ".join(f"{t} {yo(R[t].get('rev'))[0]} 매출 {yo(R[t].get('rev'))[1]} 영업이익 {yo(R[t].get('op'))[1]}" + (f" 설비투자 {yo({k: -x for k, x in R[t].get('cx', {}).items()})[1]}" if g == "클라우드 투자" else "") for t in v.split()))
    return "\n".join(r)


def other():
    r = []
    for psc, nm in (("DJ01", "정보보안 서비스(정부 계약)"), ("D310", "정보보안(옛 분류)")):
        try:
            d = J(get("https://api.usaspending.gov/api/v2/search/spending_over_time/", {"group": "fiscal_year", "filters": {"psc_codes": [psc], "time_period": [{"start_date": "2012-10-01", "end_date": "2026-09-30"}], "award_type_codes": ["A", "B", "C", "D"]}}, to=90)[2])["results"]
            r.append(f"  {nm} 백만달러 " + str({x['time_period']['fiscal_year']: round(x['aggregated_amount'] / 1e6) for x in d}))
        except Exception as e: r.append(f"  {nm} 실패 {str(e)[:100]}")
    try:
        d = {x["time_period"]["fiscal_year"]: round(x["aggregated_amount"] / 1e6) for x in J(get("https://api.usaspending.gov/api/v2/search/spending_over_time/", {"group": "fiscal_year", "filters": {"keywords": ["quantum computing", "quantum computer"], "time_period": [{"start_date": "2012-10-01", "end_date": "2026-09-30"}], "award_type_codes": ["A", "B", "C", "D"]}}, to=90)[2])["results"]}
        r.append(f"  양자컴퓨터 정부 계약 백만달러 {d}")
    except Exception as e: r.append(f"  양자 계약 실패 {str(e)[:100]}")
    for y in (2016, 2020, 2024, 2025, 2026):
        try:
            d = J(get(f"https://api.nsf.gov/services/v1/awards.json?keyword=%22quantum+computing%22&dateStart=01/01/{y}&dateEnd=12/31/{y}&printFields=id&rpp=1")[2])["response"]; r.append(f"  과학재단 양자컴퓨팅 과제 {y}: {d.get('metadata', {}).get('totalCount')}")
        except Exception as e: r.append(f"  과학재단 {y} 실패 {str(e)[:80]}"); break
    try:
        W = {"2330": "TSMC", "2382": "콴타(서버)", "6669": "위윈(서버)", "2317": "폭스콘", "3231": "위스트론", "2308": "델타(전원)", "2345": "액톤(네트워크)", "1519": "포춘(변압기)", "1503": "시린(변압기)", "4958": "ZDT", "3017": "AVC(냉각)"}
        d = J(get("https://openapi.twse.com.tw/v1/opendata/t187ap05_L", to=60)[2]); r.append(f"  대만 거래소 월매출 {len(d)}개사 칸 {list(d[0])}")
        for x in d:
            if x.get("公司代號") in W: r.append(f"   {W[x['公司代號']]} {x.get('資料年月')} 전년 대비 {x.get('營業收入-去年同月增減(%)')} 누적 {x.get('累計營業收入-前期比較增減(%)')}")
    except Exception as e: r.append(f"  대만 월매출 실패 {str(e)[:120]}")
    return "\n".join(r)


def pages():
    r = []
    for u in ("https://investor.lilly.com/financial-information/financial-results", "https://www.novonordisk.com/investors/financial-results.html", "https://isrg.intuitive.com/financial-information/quarterly-results", "https://www.fda.gov/drugs/novel-drug-approvals-fda/novel-drug-approvals-2026",
              "https://www.cms.gov/marketplace/resources/data/medical-loss-ratio-data-systems-resources", "https://nvca.org/pitchbook-nvca-venture-monitor/", "https://www.khidi.or.kr/board?menuId=MENU01435", "https://www.khiss.go.kr/", "https://opendart.fss.or.kr/guide/main.do?apiGrpCd=DS003",
              "https://nedrug.mfds.go.kr/searchClinic", "https://www.data.go.kr/data/15095677/openapi.do", "https://www.data.go.kr/tcs/dss/selectDataSetList.do?keyword=" + q("임상시험"), "https://kosis.kr/index/index.do", "https://www.trass.or.kr/"):
        try:
            t = page(u); x = re.sub(r"\s+", " ", re.sub(r"(?s)<script.*?</script>|<style.*?</style>|<[^>]+>", " ", t)); f = re.findall(r'href="([^"]+\.(?:xlsx?|csv|zip|json))"', t)
            r.append(f"  열림 {u[:80]} {len(t)}자 파일링크 {len(f)} {f[:2]} | {x[:110]}")
        except Exception as e: r.append(f"  막힘 {u[:80]} {str(e)[:120]}")
        time.sleep(.5)
    return "\n".join(r)


def dates():
    """실제 발표일: 파일 머리말·발표 일정표에서 읽는다."""
    r = []
    for c, zn in (("M3", "M3-mf"), ("QSS", "QSS-mf"), ("QFR", "QFR-mf"), ("MRTS", "MRTS-mf"), ("VIP", "VIP-mf")):
        try:
            z = zipfile.ZipFile(io.BytesIO(get(f"https://www.census.gov/econ_getzippedfile/?programCode={c}", to=120)[2])); n = z.namelist()[0]; x = z.open(n).read().decode("latin1"); r.append(f"  {c} {n} {re.findall(r'(?i)(?:data )?updated[^,;]{0,60}', x)[:2]} {[l for l in x.splitlines()[-6:] if l.strip()][-2:]}")
        except Exception as e: r.append(f"  {c} 실패 {str(e)[:120]}")
    for u in ("https://www.census.gov/economic-indicators/calendar-listview-2026.html", "https://www.census.gov/econ/qfr/release_schedule.html", "https://www.census.gov/services/release_schedule.html", "https://www.bls.gov/schedule/2026/12_sched_list.htm"):
        try:
            x = re.sub(r"\s+", " ", re.sub(r"(?s)<script.*?</script>|<style.*?</style>|<[^>]+>", " ", page(u))); h = [m.group(0) for m in re.finditer(r"(?i).{0,70}(?:December|November) \d{1,2}, 2026.{0,90}", x)]; r.append(f"  {u} {len(x)}자 {h[:40]}")
        except Exception as e: r.append(f"  막힘 {u} {str(e)[:120]}")
    for u in ("https://apps.bea.gov/national/Release/TXT/NipaDataM.txt", "https://www.federalreserve.gov/releases/g17/current/default.htm"):
        try:
            c, h, b = get(u, to=90)[:3]; x = b[:6000].decode("latin1"); r.append(f"  {u} 받은 형식 {str(h)[:300]} {re.findall(r'(?i)release date[^<]{0,60}', x)[:2]}")
        except Exception as e: r.append(f"  막힘 {u} {str(e)[:120]}")
    return "\n".join(r)


def novo():
    """노보 노디스크가 공개한 분기 실적 엑셀 — 제품별 매출이 있는지."""
    import openpyxl
    r = []; t = page("https://www.novonordisk.com/investors/financial-results.html"); f = sorted(set(re.findall(r'href="([^"]+financial-workbook\.xlsx)"', t))); r.append(f"  파일 {len(f)} {[x.split('/')[-1] for x in f]}")
    b = get("https://www.novonordisk.com" + next(x for x in f if "Q3-2026" in x), to=90)[2]; wb = openpyxl.load_workbook(io.BytesIO(b), read_only=True, data_only=True); r.append(f"  시트 {wb.sheetnames}")
    for ws in wb.worksheets:
        for i, row in enumerate(ws.iter_rows(values_only=True)):
            v = [x for x in row if x is not None]
            if i > 250: break
            if v and re.search(r"(?i)ozempic|wegovy|rybelsus|GLP-1|obesity|total sales|operating profit|Q3 20|2026", str(v[0])) and len(v) > 2: r.append(f"   {ws.title[:16]} | {[x if isinstance(x, str) else round(x, 1) if isinstance(x, (int, float)) else str(x)[:10] for x in v][:14]}")
    return "\n".join(r[:90])


JOBS = {"발표일": dates, "노보 실적 파일": novo, "Census QFR·QSS·M3": census, "BEA": bea, "BLS": bls, "G17": g17, "FDA": fda, "ClinicalTrials": ctg, "Medicaid 약별 지출": sdud, "NADAC 약값": nadac, "CMS": cms, "Eurostat": euro, "CDC": cdc, "회사 분기 실적(야후)": firms, "다른 테마": other, "웹 페이지 조건": pages}


def one(k):
    t = time.time()
    try: r = JOBS[k]()
    except Exception as e: r = f"  실패 {type(e).__name__}: {str(e)[:260]}"
    return f"■ {k} ({time.time() - t:.0f}초)\n{r}"


if __name__ == "__main__":
    a = argparse.ArgumentParser(); a.add_argument("--out", default=OUT); a.add_argument("--only", default=""); a = a.parse_args(); OUT = a.out; os.makedirs(OUT, exist_ok=True)
    with cf.ThreadPoolExecutor(8) as ex:
        for r in ex.map(one, [k for k in JOBS if not a.only or re.search(a.only, k)]): print(r, flush=True)
