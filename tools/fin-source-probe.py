#!/usr/bin/env python3
"""금융·산업별 펀더멘털 공식 자료 — 자동으로 받을 수 있는지 한 번 확인하는 도구(읽기 전용 · 저장·커밋 없음).

원칙: robots.txt를 먼저 읽고 막힌 경로는 부르지 않는다. 거절(401·403)이나 연락처·키 요구가 나오면 그대로 적고 다시 두드리지 않는다.
브라우저인 척하지 않고 일반 이름으로 요청한다. SEC(연락처 필요)·FRED(이전 확인에서 이 서버에 응답 없음)는 부르지 않는다.

사용: python tools/fin-source-probe.py [1|2]
"""
import io, json, re, sys, time, urllib.parse, urllib.robotparser, zipfile
import requests

UA = "research-client/1.0"
S = requests.Session(); S.headers.update({"User-Agent": UA, "Accept": "*/*"})
_rb = {}


def allowed(url):
    h = urllib.parse.urlsplit(url); base = f"{h.scheme}://{h.netloc}"
    if base not in _rb:
        rp = urllib.robotparser.RobotFileParser(); note = ""
        try:
            r = S.get(base + "/robots.txt", timeout=25); note = f"robots {r.status_code}"
            if r.status_code in (401, 403): rp.disallow_all = True
            elif r.status_code >= 400 or "<html" in r.text[:400].lower(): rp.allow_all = True
            else: rp.parse(r.text.splitlines())
        except Exception as e:
            note = "robots 연결 실패 " + type(e).__name__; rp = None
        _rb[base] = rp; print(f"[{h.netloc}] {note}")
    rp = _rb[base]
    return rp is not None and rp.can_fetch(UA, url)


def get(url, **k):
    if not allowed(url): print("  막힘(robots 또는 연결)", url[:110]); return None
    t = time.time()
    try: r = S.get(url, timeout=k.pop("timeout", 60), **k)
    except Exception as e: print("  실패", type(e).__name__, url[:110]); return None
    print(f"  {r.status_code} {len(r.content):>9,}B {time.time() - t:4.1f}s {r.headers.get('content-type', '')[:40]} {url[:120]}")
    time.sleep(0.4)
    return r


def text(html): return re.sub(r"\s+", " ", re.sub(r"<[^>]+>", " ", re.sub(r"(?s)<(script|style).*?</\1>", " ", html)))


def around(t, rx, n=220, k=4):
    for m in list(re.finditer(rx, t, re.I))[:k]: print("    …", t[max(0, m.start() - n // 3): m.end() + n].strip())


def links(html, rx): return sorted(set(x for x in re.findall(r'href="([^"]+)"', html) if re.search(rx, x, re.I)))


def stage1():
    print("== FDIC BankFind"); A = "https://api.fdic.gov/banks"
    r = get(A + "/docs/swagger.yaml")
    if r is not None and r.ok: around(r.text, r"agg_by|api_key", 160, 4)
    for f in ("risview_properties.yaml", "financial_properties.yaml"):
        r = get(A + "/docs/" + f)
        if r is not None and r.ok:
            names = re.findall(r"^\s{2,8}([A-Z0-9]{2,14}):\s*$", r.text, re.M); print("    항목 수", len(names))
            want = "ASSET NETINC EQTOT EQ NIM NIMY ROA ROE EEFFR NCLNLS NCLNLSR LNLSGR ELNATR NTLNLS NTLNLSR IDT1CER RBCT1CER RBCT1C RBCRWAJ RWAJ RWAJT RBC1RWAJ NONII NONIX INTINC EINTEXP TRADE NOIJ ERNAST".split()
            print("    있음", [x for x in want if x in names], "없음", [x for x in want if x not in names])
            for m in re.finditer(r"^\s{2,8}([A-Z0-9]{2,14}):\s*\n(?:.*\n){0,4}?\s+(?:title|description): *(.*(?:trading|investment bank|underwrit|brokerage|interchange|credit card).*)$", r.text, re.M | re.I): print("     ", m.group(1), m.group(2)[:100])
            break
    q = dict(filters="REPDTE:20260930", fields="REPDTE,NAME,ASSET,NETINC,ROA,ROE,NIMY,EEFFR,NCLNLSR,IDT1CER,RBCRWAJ", limit=2, sort_by="ASSET", sort_order="DESC", format="json")
    r = get(A + "/financials", params=q)
    if r is not None and r.ok: print("   ", r.text[:900])
    q = dict(filters="REPDTE:[20250331 TO 20260930]", agg_by="REPDTE", agg_sum_fields="ASSET,NETINC,EQTOT,NIM,NONII,NONIX,ELNATR,NCLNLS,LNLSGR", agg_limit=10, limit=0, format="json")
    r = get(A + "/financials", params=q)
    if r is not None and r.ok: print("   ", r.text[:900])
    r = get(A + "/summary", params=dict(limit=2, sort_by="YEAR", sort_order="DESC", format="json"))
    if r is not None and r.ok: print("   ", r.text[:500])
    print("== FDIC QBP 시계열")
    r = get("https://www.fdic.gov/quarterly-banking-profile")
    if r is not None and r.ok: print("   ", links(r.text, r"time-series|\.xlsx?|\.zip|\.csv")[:14])
    print("== FFIEC"); r = get("https://cdr.ffiec.gov/public/HelpFiles/PWSInfo.htm")
    if r is not None and r.ok: around(text(r.text), r"account|token|register", 200, 4)
    r = get("https://cdr.ffiec.gov/public/PWS/DownloadBulkData.aspx")
    if r is not None and r.ok: around(text(r.text), r"bulk data", 200, 2)
    print("== Census")
    r = get("https://www.census.gov/econ_datasets/")
    if r is not None and r.ok: print("   ", links(r.text, r"zip|QFR|QSS")[:20])
    for c in ("QSS", "QFR"):
        r = get(f"https://www.census.gov/econ_getzippedfile/?programCode={c}")
        if r is not None and r.ok and r.content[:2] == b"PK":
            z = zipfile.ZipFile(io.BytesIO(r.content)); print("   ", [(i.filename, i.file_size) for i in z.infolist()])
            t = z.read(z.namelist()[0]).decode("utf-8", "replace"); L = t.splitlines()
            i = next((k for k, x in enumerate(L) if x.strip().upper().startswith("DATA")), None); print("    줄", len(L), "자료 시작", i)
            head = L[: i or 60]
            for x in head:
                if c == "QSS" and re.search(r",\"?5[24]", x) or c == "QFR" and re.search(r"total manuf|semicond|aerospace|petroleum|electronic|information|profession|pharma|motor|machinery|return|income|ratio|percent|equity", x, re.I): print("     ", x[:150])
            print("     끝", L[-1][:120])
        elif r is not None: print("   ", text(r.text)[:200])
    print("== 한국 — 키 없이 부르면 무엇을 요구하나")
    r = get("https://fisis.fss.or.kr/page/api-guide.jsp")
    if r is not None and r.ok:
        r.encoding = r.apparent_encoding or "utf-8"; t = text(r.text); around(t, r"인증키|일일|제한|이용약관|출처", 200, 6)
        print("   ", links(r.text, r"api|openapi")[:20])
    r = get("https://fisis.fss.or.kr/openapi/statisticsListSearch.json?lrgDiv=A&smlDiv=A&lang=kr")
    if r is not None: r.encoding = "utf-8"; print("   ", r.text[:300])
    r = get("https://opendart.fss.or.kr/api/company.json?corp_code=00126380")
    if r is not None: r.encoding = "utf-8"; print("   ", r.text[:300])
    r = get("https://opendart.fss.or.kr/guide/detail.do?apiGrpCd=DS003&apiId=2019020")
    if r is not None and r.ok: r.encoding = "utf-8"; around(text(r.text), r"2015|금융업|제공", 180, 6)
    print("== OCC 트레이딩 수익")
    r = get("https://www.occ.gov/publications-and-resources/publications/quarterly-report-on-bank-trading-and-derivatives-activities/files/q2-2026-derivatives-quarterly.html")
    if r is not None and r.ok: print("   ", links(r.text, r"\.xml|\.xlsx?|\.csv|\.pdf")[:10]); around(text(r.text), r"trading revenue of|XML", 220, 3)
    print("== NAIC 이용 조건(본문은 받지 않음)")
    for u in ("https://content.naic.org/terms-use", "https://content.naic.org/terms-of-use", "https://content.naic.org/copyright-permission"):
        r = get(u)
        if r is not None and r.ok: around(text(r.text), r"reproduc|permission|non-?commercial|automated|scrap|robot", 260, 8); break
    print("== FINRA · Nareit 이용 조건")
    for u in ("https://www.finra.org/terms-of-use", "https://www.reit.com/terms-use", "https://www.reit.com/data-research/reit-market-data/nareit-t-tracker-quarterly-operating-performance-series"):
        r = get(u)
        if r is not None and r.ok: around(text(r.text), r"reproduc|permission|non-?commercial|automated|scrap|robot", 240, 5); print("   ", links(r.text, r"\.xlsx?|\.csv")[:8])
    r = get("https://www.finra.org/rules-guidance/key-topics/margin-accounts/margin-statistics")
    if r is not None and r.ok: print("   ", links(r.text, r"\.xlsx?|\.csv")[:5])
    print("== 다른 산업 — 국방 계약(USAspending)")
    r = get("https://api.usaspending.gov/api/v2/references/toptier_agencies/")
    if r is not None and r.ok: print("   ", r.text[:200])


if __name__ == "__main__":
    stage1()
