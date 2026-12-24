#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
수집 실패 항목 대체 경로 시험 (읽기 전용 · 로그만)

사용자 지시(2026-12-24): 미국 원전 출력·뉴스 보도량·위성 관측 등 기존 수집 실패 항목 전체에 대해
공식 대체 제공처와 브라우저 직접 호출 가능성을 실제로 시험한다. 접근 제한을 우회하지 않는다.

· 주소마다 **한 번만** 부른다(재시도 없음). 거절(403·429)은 그대로 적고 넘어간다.
· 보내는 이름은 파이썬 표준 이름 그대로다. Origin은 일반 예시 주소(example.org)만 써서
  다른 사이트의 브라우저가 부를 수 있는지(CORS 응답 머리말)만 확인한다.
· 아무 파일도 저장·수정하지 않는다. 받은 내용은 요약만 찍는다.

사용: python tools/source-probe3.py [--only nrc,eia,nchain,wnuc,gdelt,nasa,census]
"""
import sys, re, json, io, time, zipfile, html, argparse
import urllib.request, urllib.error

ap = argparse.ArgumentParser()
ap.add_argument("--only", default="")
ap.add_argument("--extra", default="", help="추가로 볼 주소(쉼표) — text 방식으로 본다")
args = ap.parse_args()
ONLY = set(x for x in args.only.split(",") if x)
H = {"User-Agent": "Python-urllib/%d.%d" % sys.version_info[:2], "Origin": "https://example.org", "Accept": "*/*"}
_last = {}
_deny = {}


def get(url, timeout=50, maxbytes=None):
    host = url.split("/")[2]
    if _deny.get(host, 0) >= 2:                      # 같은 곳이 두 번 연달아 거절하면 더 부르지 않는다
        return (None, {"error": "앞서 두 번 거절당해 더 부르지 않음"}, b"", url, 0.0)
    w = 1.2 - (time.time() - _last.get(host, 0))
    if w > 0:
        time.sleep(w)
    t0 = time.time()
    try:
        with urllib.request.urlopen(urllib.request.Request(url, headers=H), timeout=timeout) as r:
            body = r.read(maxbytes) if maxbytes else r.read()
            out = (r.status, {k.lower(): v for k, v in r.headers.items()}, body, r.geturl())
    except urllib.error.HTTPError as e:
        try:
            b = e.read(3000)
        except Exception:
            b = b""
        out = (e.code, {k.lower(): v for k, v in (e.headers or {}).items()}, b, url)
    except Exception as e:
        out = (None, {"error": f"{type(e).__name__}: {str(e)[:120]}"}, b"", url)
    _last[host] = time.time()
    _deny[host] = _deny.get(host, 0) + 1 if out[0] in (401, 403, 429) else 0
    return out + (time.time() - t0,)


def head(label, url, st, hd, body, final, dt):
    print(f"\n● {label}\n  {url}")
    if st is None:
        print(f"  → 연결 실패: {hd.get('error')}"); return False
    red = f" → {final}" if final != url else ""
    print(f"  → HTTP {st}{red} · {hd.get('content-type', '?')} · {len(body):,}바이트 · {dt:.1f}초"
          f" · 수정일 {hd.get('last-modified', '없음')}")
    print(f"  CORS allow-origin: {hd.get('access-control-allow-origin', '없음')}"
          f" · cache-control: {hd.get('cache-control', '없음')} · server: {hd.get('server', '?')}")
    for k in ("x-ratelimit-limit", "x-ratelimit-remaining", "retry-after", "x-robots-tag"):
        if k in hd:
            print(f"  {k}: {hd[k]}")
    return st == 200


def text_of(body):
    s = body.decode("utf-8", "replace")
    s = re.sub(r"(?is)<(script|style|noscript)[^>]*>.*?</\1>", " ", s)
    s = re.sub(r"(?i)<br\s*/?>|</(p|div|li|h\d|tr|td|th|section|article|dd|dt)>", "\n", s)
    s = html.unescape(re.sub(r"<[^>]+>", " ", s))
    return [re.sub(r"\s+", " ", l).strip() for l in s.split("\n") if l.strip()]


def show_text(body, pat, limit=22, width=300):
    rx = re.compile(pat, re.I)
    n = 0
    for l in text_of(body):
        if rx.search(l) and len(l) > 12:
            print("    │ " + l[:width]); n += 1
            if n >= limit:
                break
    if not n:
        print("    │ (해당 문구 없음)")


def show_links(body, pat, limit=40):
    s = body.decode("utf-8", "replace")
    found = []
    for m in re.finditer(r"""(?:href|src)\s*=\s*["']([^"'#]+)["']|["'`]((?:https?:)?/[^"'`\s<>]{3,200})["'`]""", s):
        u = m.group(1) or m.group(2)
        if re.search(pat, u, re.I) and u not in found:
            found.append(u)
    for u in found[:limit]:
        print("    ↳ " + u[:220])
    if not found:
        print("    ↳ (해당 링크 없음)")
    return found


def show_json(body, limit=700):
    try:
        j = json.loads(body.decode("utf-8", "replace"))
    except Exception as e:
        print(f"    │ JSON 아님: {type(e).__name__} · 앞부분: {body[:200]!r}"); return None
    if isinstance(j, dict):
        print(f"    │ 객체 · 키 {list(j.keys())[:25]}")
        for k, v in list(j.items())[:25]:
            if isinstance(v, list):
                print(f"    │   {k}: 목록 {len(v)}개 · 첫 항목 {json.dumps(v[0], ensure_ascii=False)[:limit] if v else '-'}")
            elif isinstance(v, dict):
                print(f"    │   {k}: 객체 키 {list(v.keys())[:20]} · {json.dumps(v, ensure_ascii=False)[:300]}")
            else:
                print(f"    │   {k}: {json.dumps(v, ensure_ascii=False)[:200]}")
    elif isinstance(j, list):
        print(f"    │ 목록 {len(j)}개 · 첫 항목 {json.dumps(j[0], ensure_ascii=False)[:limit] if j else '-'}")
    return j


def page(label, url, text_pat=None, link_pat=None, js=False, lines=0, maxbytes=None):
    st, hd, body, final, dt = get(url, maxbytes=maxbytes)
    ok = head(label, url, st, hd, body, final, dt)
    if not ok:
        if body:
            print("    │ 응답 본문 앞부분: " + re.sub(r"\s+", " ", body[:260].decode("utf-8", "replace")))
        return None
    if js:
        show_json(body)
    if lines:
        for l in body.decode("utf-8", "replace").splitlines()[:lines]:
            print("    │ " + l[:220])
    if text_pat:
        show_text(body, text_pat)
    if link_pat:
        show_links(body, link_pat)
    return body


def want(g):
    return not ONLY or g in ONLY


def nrc_summary(body):
    rows = [l.split("|") for l in body.decode("utf-8", "replace").splitlines()[1:] if l.count("|") >= 2]
    by = {}
    for r in rows:
        try:
            p = float(r[2])
        except Exception:
            continue
        d = r[0].strip().split(" ")[0]
        m = re.match(r"(\d{1,2})/(\d{1,2})/(\d{4})", d)
        key = f"{m.group(3)}-{int(m.group(1)):02d}-{int(m.group(2)):02d}" if m else d[:10]
        by.setdefault(key, []).append(p)
    ds = sorted(by)
    if not ds:
        print("    │ 줄을 읽지 못함"); return
    last = by[ds[-1]]
    print(f"    │ 날짜 {len(ds)}일 · {ds[0]} ~ {ds[-1]} · 마지막 날 {len(last)}기 · 평균 출력 {sum(last) / len(last):.1f}%"
          f" · 0% {sum(1 for x in last if x == 0)}기 · 100% {sum(1 for x in last if x >= 100)}기")
    wk = {}
    for d in ds:
        wk.setdefault(d[:7], []).append(sum(by[d]) / len(by[d]))
    print("    │ 월별 평균 출력: " + " · ".join(f"{k} {sum(v) / len(v):.1f}" for k, v in sorted(wk.items())[-14:]))


# ───────────────────────────── 1. NRC 공식 원자료 ─────────────────────────────
if want("nrc"):
    print("\n━━━━━━ 1. 미국 원자력규제위원회(NRC) 공식 일일 원자로 출력 ━━━━━━")
    page("NRC robots.txt", "https://www.nrc.gov/robots.txt", lines=40)
    NEW = "https://www.nrc.gov/documents-reports/document-collections/events-reports-associated-with/power-reactor-status-reports"
    OLD = "https://www.nrc.gov/reading-rm/doc-collections/event-status/reactor-status"
    b = page("NRC 최근 365일 원자료(새 주소 = 지금 수집기가 쓰는 주소)", NEW + "/PowerReactorStatusForLast365Days.txt", lines=3)
    if b:
        nrc_summary(b)
    b = page("NRC 최근 365일 원자료(옛 주소)", OLD + "/PowerReactorStatusForLast365Days.txt", lines=3)
    if b:
        nrc_summary(b)
    b = page("NRC 2026년 연도별 원자료(옛 주소)", OLD + "/2026/2026powerstatus.txt", lines=3)
    if b:
        nrc_summary(b)
    b = page("NRC 2025년 연도별 원자료(옛 주소)", OLD + "/2025/2025powerstatus.txt", lines=2)
    if b:
        nrc_summary(b)
    page("NRC 원전 출력 보고 안내 쪽", NEW, text_pat=r"raw data|text file|data dictionary|updated|a\.m\.|each day|last 365", link_pat=r"\.txt|dictionary|power-reactor-status-reports/\d{4}$")
    page("NRC 2026년 쪽", NEW + "/2026", link_pat=r"\.txt|powerstatus")
    page("NRC 저작권·이용 안내", "https://www.nrc.gov/site-help/copyright", text_pat=r"public domain|copyright|permission|reproduc|automated|robot|scrap")
    page("data.gov 등록 정보(NRC 원전 출력)", "https://catalog.data.gov/api/3/action/package_show?id=u-s-nuclear-power-reactor-plant-status", js=True)

# ───────────────────────────── 2. EIA 원전 정지 현황 ─────────────────────────────
if want("eia"):
    print("\n━━━━━━ 2. 미국 에너지정보청(EIA) Status of Nuclear Outages ━━━━━━")
    b = page("EIA 원전 정지 현황 쪽", "https://www.eia.gov/nuclear/outages/",
             text_pat=r"download|updated|weekend|holiday|2007|source|percent|capacity", link_pat=r"outage|\.json|\.csv|\.xls|api\.eia|/v2/|bulk")
    page("EIA 저작권·재사용 안내", "https://www.eia.gov/about/copyrights_reuse.php", text_pat=r"public domain|copyright|credit|acknowledg|source:|automated|robot|quoted|cited")
    page("EIA API v2 — 키 없이 부르면", "https://api.eia.gov/v2/nuclear-outages/us-nuclear-outages/data/?frequency=daily&data[0]=capacity&data[1]=outage&data[2]=percentOutage&sort[0][column]=period&sort[0][direction]=desc&length=3", js=True)
    mb = page("EIA 대량 내려받기 목록(키 없음)", "https://www.eia.gov/opendata/bulk/manifest.txt")
    nuc = None
    if mb:
        try:
            man = json.loads(mb.decode("utf-8", "replace"))
            ds = man.get("dataset", man)
            print("    │ 목록 항목: " + ", ".join(sorted(ds.keys()))[:400])
            for k, v in ds.items():
                if "NUC" in k.upper() or "nuclear" in json.dumps(v).lower():
                    nuc = v
                    print(f"    │ ★ {k}: {json.dumps(v, ensure_ascii=False)[:500]}")
        except Exception as e:
            print(f"    │ 목록 해석 실패: {type(e).__name__} {str(e)[:100]} · 앞부분 {mb[:200]!r}")
    url = (nuc or {}).get("accessURL") or "https://www.eia.gov/opendata/bulk/NUC_STATUS.zip"
    st, hd, body, final, dt = get(url, timeout=120)
    if head("EIA 원전 정지 대량 파일(NUC_STATUS)", url, st, hd, body, final, dt):
        try:
            z = zipfile.ZipFile(io.BytesIO(body))
            nm = z.namelist()[0]
            raw = z.read(nm).decode("utf-8", "replace").splitlines()
            print(f"    │ 압축 안 파일 {z.namelist()} · {len(raw):,}줄")
            ser = [json.loads(l) for l in raw if l.startswith("{")]
            withd = [s for s in ser if s.get("data")]
            print(f"    │ 시계열 {len(withd):,}개 · 예: " + " / ".join(f"{s.get('series_id')}={s.get('name', '')[:60]}" for s in withd[:4]))
            us = [s for s in withd if re.search(r"\.US\.|United States|U\.S\.", (s.get("series_id", "") + " " + s.get("name", "")))]
            for s in us[:8]:
                d = s["data"]
                dd = sorted(d, key=lambda x: str(x[0]))
                print(f"    │ ★ {s.get('series_id')} | {s.get('name')} | 단위 {s.get('units')} | {s.get('f')} | {dd[0][0]} ~ {dd[-1][0]} · {len(dd):,}점"
                      f" · 마지막 3개 {dd[-3:]} · 갱신 {s.get('last_updated')}")
            cats = [json.loads(l) for l in raw if l.startswith("{") and '"category_id"' in l][:3]
            for c in cats:
                print(f"    │ 분류: {json.dumps(c, ensure_ascii=False)[:200]}")
            # 계절 평균이 가능한지: 미국 전체 정지 비율(%) 시계열로 같은 주의 지난 5년 평균을 한 줄로
            pct = next((s for s in us if re.search(r"percent|PCT", s.get("series_id", "") + s.get("name", ""), re.I)), None)
            if pct:
                dd = {str(a): b for a, b in pct["data"] if b is not None}
                last = max(dd)
                mmdd = last[4:8]
                yrs = sorted({k[:4] for k in dd})
                same = [(y, dd.get(y + mmdd)) for y in yrs[-7:]]
                print(f"    │ 같은 날짜({mmdd})의 연도별 정지 비율: {same}")
        except Exception as e:
            print(f"    │ 파일 해석 실패: {type(e).__name__} {str(e)[:160]}")

# ───────────────────────────── 3. NuclearChain ─────────────────────────────
if want("nchain"):
    print("\n━━━━━━ 3. NuclearChain (제3자) ━━━━━━")
    page("robots.txt", "https://nuclearchain.net/robots.txt", lines=25)
    b = page("자료 안내 쪽", "https://nuclearchain.net/data/",
             text_pat=r"licen|CC BY|attribut|credit|free|reuse|api|json|csv|NRC|cache|daily|refresh|rate|commercial|terms|source",
             link_pat=r"\.json|\.csv|/api/|terms|licen|about|privacy|github")
    j = page("미국 일일 출력 JSON", "https://nuclearchain.net/api/status.json", js=True)
    page("이용 조건 쪽(있으면)", "https://nuclearchain.net/terms/", text_pat=r"licen|attribut|automat|scrap|redistribut|commercial|api|rate|warrant")
    page("소개 쪽(있으면)", "https://nuclearchain.net/about/", text_pat=r"licen|source|NRC|IAEA|PRIS|contact|operated|built by|data")

# ───────────────────────────── 4. WhereNuc ─────────────────────────────
if want("wnuc"):
    print("\n━━━━━━ 4. WhereNuc (제3자) ━━━━━━")
    page("robots.txt", "https://wherenuc.com/robots.txt", lines=25)
    page("첫 쪽", "https://wherenuc.com/", text_pat=r"api|json|licen|source|NRC|PRIS|GeoNuclearData|open data|download|terms",
         link_pat=r"/api|\.json|terms|licen|about|data|github|faq|privacy")
    page("자주 묻는 질문", "https://wherenuc.com/faq", text_pat=r"api|json|licen|source|NRC|PRIS|GeoNuclearData|updated|daily|reuse|free")
    page("미국 원전 한 곳(NRC 상태 표시 방식)", "https://wherenuc.com/site/comanche-peak",
         text_pat=r"NRC|power|status|%|updated|source", link_pat=r"/api|\.json|nrc")
    page("API 주소 추정 1", "https://wherenuc.com/api", js=True)
    page("API 주소 추정 2", "https://wherenuc.com/api/status.json", js=True)

# ───────────────────────────── 5. GDELT ─────────────────────────────
if want("gdelt"):
    print("\n━━━━━━ 5. GDELT 뉴스 보도량 (요청 1회만) ━━━━━━")
    page("GDELT DOC API 한 번(대만 해협 · 1개월)", "https://api.gdeltproject.org/api/v2/doc/doc?query=%22taiwan%20strait%22&mode=timelinevol&format=json&timespan=1m", js=True)
    page("GDELT 이용 조건", "https://www.gdeltproject.org/about.html", text_pat=r"terms of use|unlimited|redistribut|citation|cite|commercial|verbatim|link back|open")
    page("GDELT DOC API 안내", "https://blog.gdeltproject.org/gdelt-doc-2-0-api-debuts/", text_pat=r"rate|limit|cors|iframe|embed|callback|jsonp|timespan|15 minutes|per second|bulk")
    page("GDELT 요청 한도 안내", "https://blog.gdeltproject.org/ultra-high-volume-api-users-and-rate-limiting/", text_pat=r"rate|limit|second|429|bulk|bigquery|contact|ip")

# ───────────────────────────── 6. NASA 위성 ─────────────────────────────
if want("nasa"):
    print("\n━━━━━━ 6. NASA 위성 관측 (GIBS 그림 타일 · FIRMS 열원) ━━━━━━")
    st, hd, body, final, dt = get("https://gibs.earthdata.nasa.gov/wmts/epsg4326/best/1.0.0/WMTSCapabilities.xml", timeout=120)
    tile = None
    if head("GIBS WMTS 목록(키 없음)", "https://gibs.earthdata.nasa.gov/wmts/epsg4326/best/1.0.0/WMTSCapabilities.xml", st, hd, body, final, dt):
        s = body.decode("utf-8", "replace")
        layers = re.findall(r"(?s)<Layer>(.*?)</Layer>", s)
        print(f"    │ 층 {len(layers)}개")
        n = 0
        for L in layers:
            idm = re.search(r"<ows:Identifier>([^<]+)</ows:Identifier>", L)
            if not idm:
                continue
            lid = idm.group(1)
            if not re.search(r"DayNightBand|Black_Marble|Night_Lights|Nighttime|Thermal_Anomalies_375m_(Day|Night|All)$|Nitrogen_Dioxide", lid, re.I):
                continue
            dfl = re.search(r"<Default>([^<]+)</Default>", L)
            vals = re.findall(r"<Value>([^<]+)</Value>", L)
            tms = re.search(r"<TileMatrixSet>([^<]+)</TileMatrixSet>", L)
            fmt = re.search(r"<Format>([^<]+)</Format>", L)
            print(f"    │ {lid} | 기본 날짜 {dfl.group(1) if dfl else '-'} | 기간 {(vals[0][:24] + ' … ' + vals[-1][-30:]) if vals else '-'} | {tms.group(1) if tms else '-'} | {fmt.group(1) if fmt else '-'}")
            n += 1
            if tile is None and "DayNightBand" in lid and dfl and tms and fmt:
                ext = "png" if "png" in fmt.group(1) else "jpg"
                tile = f"https://gibs.earthdata.nasa.gov/wmts/epsg4326/best/{lid}/default/{dfl.group(1)}/{tms.group(1)}/1/0/1.{ext}"
            if n >= 30:
                break
    if tile:
        st, hd, body, final, dt = get(tile)
        head("GIBS 야간 조명 타일 한 장", tile, st, hd, body, final, dt)
    page("GIBS 접근 안내", "https://nasa-gibs.github.io/gibs-api-docs/access-basics/", text_pat=r"api key|no key|cors|bulk|rate|acknowledg|free|open|register|login")
    page("GIBS 안내 첫 쪽", "https://nasa-gibs.github.io/gibs-api-docs/", text_pat=r"acknowledg|we acknowledge|free|open|key|citation|contact|bulk")
    page("FIRMS 최근 열원 내려받기 쪽", "https://firms.modaps.eosdis.nasa.gov/active_fire/", text_pat=r"register|map_key|24h|48h|7d|csv|citation|disclaimer|updated", link_pat=r"\.csv|active_fire/.+(24h|7d)")
    st, hd, body, final, dt = get("https://firms.modaps.eosdis.nasa.gov/data/active_fire/suomi-npp-viirs-c2/csv/SUOMI_VIIRS_C2_Global_24h.csv", timeout=120)
    if head("FIRMS 전 세계 24시간 열원 CSV(키 없음)", "https://firms.modaps.eosdis.nasa.gov/data/active_fire/suomi-npp-viirs-c2/csv/SUOMI_VIIRS_C2_Global_24h.csv", st, hd, body, final, dt):
        ls = body.decode("utf-8", "replace").splitlines()
        print(f"    │ 머리줄: {ls[0][:200]} · {len(ls) - 1:,}줄")
        if len(ls) > 2:
            cols = ls[0].split(",")
            if "acq_date" in cols:
                i = cols.index("acq_date")
                ds = sorted({l.split(",")[i] for l in ls[1:] if l.count(",") >= i})
                print(f"    │ 관측일 {ds[0]} ~ {ds[-1]} · type 칸 {'있음' if 'type' in cols else '없음(실시간 자료에는 설비·산불 구분 없음)'}")
    page("NASA 지구자료 이용 안내", "https://www.earthdata.nasa.gov/engage/open-data-services-software-policies/data-use-guidance", text_pat=r"freely|open|without restriction|acknowledg|cite|citation|public domain|redistribut")

# ───────────────────────────── 7. 인구조사국(소매 속보 · 한국 상대 무역) ─────────────────────────────
if want("census"):
    print("\n━━━━━━ 7. 미국 인구조사국 — 11월 소매 속보 · 한국 상대 수입 ━━━━━━")
    st, hd, body, final, dt = get("https://www.census.gov/retail/mrts/www/mrtssales92-present.xlsx", timeout=120)
    if head("월간 소매판매 이력 파일(지금 수집기가 쓰는 파일)", "https://www.census.gov/retail/mrts/www/mrtssales92-present.xlsx", st, hd, body, final, dt):
        try:
            import pandas as pd
            bk = pd.read_excel(io.BytesIO(body), sheet_name=None, header=None)
            ys = sorted([k for k in bk if re.fullmatch(r"\d{4}", str(k).strip())], reverse=True)
            df = bk[ys[0]]
            for i in range(8):
                row = [str(x) for x in df.iloc[i].tolist() if str(x) != "nan"]
                if any(re.match(r"[A-Za-z]{3}\.? \d{4}", x) for x in row):
                    print(f"    │ 시트 {ys[0]} 머리줄: {row[:16]}")
        except Exception as e:
            print(f"    │ 해석 실패(openpyxl 필요): {type(e).__name__} {str(e)[:120]}")
    page("소매 속보 최신 파일", "https://www.census.gov/retail/marts/www/marts_current.xlsx", maxbytes=200)
    page("소매 속보 시계열 API(키 없이)", "https://api.census.gov/data/timeseries/eits/marts?get=cell_value,time_slot_id,error_data,category_code,seasonally_adj,data_type_code&time=2026-11&category_code=44X72&seasonally_adj=yes", js=True)
    page("한국 상대 수입 API(키 없이 · 반도체 HS8542)", "https://api.census.gov/data/timeseries/intltrade/imports/hs?get=CTY_NAME,I_COMMODITY,GEN_VAL_MO&time=2026-10&CTY_CODE=5800&COMM_LVL=HS4&I_COMMODITY=8542", js=True)


# ═════════════ 2차 시험 (2026-12-24) — 1차에서 남은 것만 ═════════════
def raw_lines(body, pat, limit=25, width=260):
    rx = re.compile(pat, re.I)
    n = 0
    for l in body.decode("utf-8", "replace").splitlines():
        if rx.search(l):
            l = re.sub(r"(api_key=|apiKey['\"]?\s*[:=]\s*['\"]?)[A-Za-z0-9]{12,}", r"\1***", l.strip())
            print("    ┆ " + l[:width]); n += 1
            if n >= limit:
                break
    if not n:
        print("    ┆ (해당 줄 없음)")


if "eia2" in ONLY:
    print("\n━━━━━━ 2-b. EIA 원전 정지 — 대량 파일(NUC_STATUS)과 화면이 쓰는 주소 ━━━━━━")
    st, hd, body, final, dt = get("https://www.eia.gov/nuclear/outages/")
    if head("EIA 원전 정지 현황 쪽(자료 주소 찾기)", "https://www.eia.gov/nuclear/outages/", st, hd, body, final, dt):
        raw_lines(body, r"api\.eia|/v2/|\.json|\.csv|\.xls|data-main|download|outages/(js|data|app)|require\(\[|baseUrl")
    st, hd, mb, final, dt = get("https://www.eia.gov/opendata/bulk/manifest.txt")
    url = "https://www.eia.gov/opendata/bulk/NUC_STATUS.zip"
    if st == 200:
        ds = json.loads(mb.decode("utf-8", "replace")).get("dataset", {})
        e = ds.get("NUC_STATUS") or {}
        print("\n● 대량 목록의 NUC_STATUS 항목\n    │ " + json.dumps(e, ensure_ascii=False)[:900])
        url = e.get("accessURL") or url
    st, hd, body, final, dt = get(url, timeout=180)
    if head("EIA 원전 정지 대량 파일", url, st, hd, body, final, dt):
        z = zipfile.ZipFile(io.BytesIO(body))
        raw = z.read(z.namelist()[0]).decode("utf-8", "replace").splitlines()
        ser = []
        for l in raw:
            if l.startswith("{") and '"series_id"' in l:
                try:
                    ser.append(json.loads(l))
                except Exception:
                    pass
        print(f"    │ 압축 안 {z.namelist()} · 풀면 {sum(len(x) for x in raw):,}자 · 시계열 {len(ser):,}개")
        kinds = {}
        for s_ in ser:
            parts = s_["series_id"].split(".")
            kinds.setdefault((parts[1] if len(parts) > 1 else "?", parts[-1]), []).append(s_)
        for k, v in sorted(kinds.items()):
            ex = v[0]
            print(f"    │ 종류 {k[0]}·{k[1]}: {len(v)}개 · 예 {ex['series_id']} = {ex.get('name', '')[:90]} [{ex.get('units')}]")
        us = [s_ for s_ in ser if ".US." in s_["series_id"] or re.search(r"United States|U\.S\. ", s_.get("name", ""))]
        byid = {}
        for s_ in us:
            dd = sorted([(str(a), b) for a, b in s_["data"]], key=lambda x: x[0])
            byid[s_["series_id"]] = dict(dd)
            print(f"    │ ★ {s_['series_id']} | {s_.get('name')} | {s_.get('units')} | {dd[0][0]} ~ {dd[-1][0]} · {len(dd):,}점 · 마지막 {dd[-4:]} · 갱신 {s_.get('last_updated')}")
        pct = next((v for k, v in byid.items() if re.search(r"PCT|PERCENT", k, re.I)), None)
        if pct is None:
            cap = next((v for k, v in byid.items() if re.search(r"CAP", k, re.I)), None)
            out = next((v for k, v in byid.items() if re.search(r"OUT", k, re.I)), None)
            if cap and out:
                pct = {d: (out[d] / cap[d] * 100 if cap.get(d) else None) for d in out if isinstance(out[d], (int, float)) and isinstance(cap.get(d), (int, float))}
        if pct:
            ds_ = sorted(d for d, v in pct.items() if isinstance(v, (int, float)))
            last = ds_[-1]
            print(f"    │ 미국 전체 정지 비율: {ds_[0]} ~ {last} · {len(ds_):,}일 · 마지막 7일 " + " ".join(f"{d[4:]}:{pct[d]:.1f}" for d in ds_[-7:]))
            import datetime as _dt
            def wk(d):
                return _dt.date(int(d[:4]), int(d[4:6]), int(d[6:8])).isocalendar()[1]
            w = wk(last)
            line = []
            for y in sorted({d[:4] for d in ds_})[-8:]:
                vals = [pct[d] for d in ds_ if d[:4] == y and wk(d) == w]
                if vals:
                    line.append(f"{y}:{sum(vals) / len(vals):.1f}")
            print(f"    │ 같은 주({w}주차)의 연도별 평균 정지 비율(%): " + " ".join(line))
            mon = {}
            for d in ds_:
                if "2021" <= d[:4] <= "2025":
                    mon.setdefault(d[4:6], []).append(pct[d])
            print("    │ 달별 5년(2021~25) 평균 정지 비율(%): " + " ".join(f"{m}월 {sum(v) / len(v):.1f}" for m, v in sorted(mon.items())))
        units = [s_ for s_ in ser if re.search(r"\.D$", s_["series_id"]) and s_ not in us]
        if units:
            lastd = max(str(a) for s_ in units[:50] for a, b in s_["data"][:3])
            print(f"    │ 발전소·호기별 시계열 {len(units):,}개 · 예 {units[0]['series_id']} / {units[len(units) // 2]['series_id']} · 최근 날짜 {lastd}")

if "fema" in ONLY:
    print("\n━━━━━━ 1-b. 정부 기관이 다시 싣는 NRC 원전 출력 (FEMA·PNNL 지도 서비스) ━━━━━━")
    F = "https://gis.fema.gov/arcgis/rest/services/Partner/Nuclear_Plant_Power_Reactor_Status/FeatureServer"
    page("FEMA 서비스 정보", F + "?f=pjson", js=True)
    page("FEMA 층 0 정보", F + "/0?f=pjson", js=True)
    page("FEMA 층 0 건수", F + "/0/query?where=1%3D1&returnCountOnly=true&f=json", js=True)
    page("FEMA 층 0 표본 3건", F + "/0/query?where=1%3D1&outFields=*&returnGeometry=false&resultRecordCount=3&f=json", js=True)
    page("PNNL 원자로 정지 지도 서비스 정보", "https://eedgis.pnnl.gov/arcgis/rest/services/Hosted/Reator_Shutdown_Map/FeatureServer?f=pjson", js=True)

if "firms2" in ONLY:
    print("\n━━━━━━ 6-b. FIRMS 열원 CSV — NOAA-20·21 ━━━━━━")
    for nm, u in (("NOAA-20", "https://firms.modaps.eosdis.nasa.gov/data/active_fire/noaa-20-viirs-c2/csv/J1_VIIRS_C2_Global_24h.csv"),
                  ("NOAA-21", "https://firms.modaps.eosdis.nasa.gov/data/active_fire/noaa-21-viirs-c2/csv/J2_VIIRS_C2_Global_24h.csv")):
        st, hd, body, final, dt = get(u, timeout=120)
        if head(f"FIRMS 전 세계 24시간 열원({nm})", u, st, hd, body, final, dt):
            ls = body.decode("utf-8", "replace").splitlines()
            cols = ls[0].split(",")
            i = cols.index("acq_date") if "acq_date" in cols else None
            ds_ = sorted({l.split(",")[i] for l in ls[1:]}) if i is not None and len(ls) > 1 else []
            print(f"    │ 머리줄 {ls[0][:160]} · {len(ls) - 1:,}줄 · 관측일 {ds_[0] if ds_ else '-'} ~ {ds_[-1] if ds_ else '-'} · type 칸 {'있음' if 'type' in cols else '없음'}")

if "census2" in ONLY:
    print("\n━━━━━━ 7-b. 인구조사국 소매판매 — 지금 수집기 그대로(11월 속보가 파일에 있는지) ━━━━━━")
    sys.path.insert(0, "tools")
    import pandas as pd
    import econ_sources as ES
    try:
        rawb = ES.http("https://www.census.gov/retail/mrts/www/mrtssales92-present.xlsx")
        bk = pd.read_excel(io.BytesIO(rawb), sheet_name=None, header=None)
        ys = sorted([k for k in bk if re.fullmatch(r"\d{4}", str(k).strip())], reverse=True)
        df = bk[ys[0]]
        print(f"    │ 파일 {len(rawb):,}바이트 · 시트 {list(bk.keys())[:6]}")
        for i in range(8):
            row = [str(x) for x in df.iloc[i].tolist() if str(x) != "nan"]
            if row:
                print(f"    │ {ys[0]} 시트 {i}행: {row[:18]}")
        adj = next((i for i in range(len(df)) if str(df.iloc[i, 1]).strip().upper().startswith("ADJUSTED")), None)
        if adj is not None:
            for i in range(adj, adj + 3):
                print(f"    │ 계절조정 구역 {i}행: {[str(x)[:14] for x in df.iloc[i].tolist()][:18]}")
        out = ES.census_mrts()
        for k, v in list(out.items())[:6]:
            print(f"    │ 수집기 결과 {k}: 마지막 관측 {str(v.index[-1])[:10]} = {v.iloc[-1]}")
    except Exception as e:
        print(f"    │ 실패: {type(e).__name__} {str(e)[:200]}")


if "nuc3" in ONLY:
    print("\n━━━━━━ 2-c. EIA 원전 정지 — 화면용 요약이 얼마나 작아지는지(호기별 상태·계절 띠) ━━━━━━")
    import datetime as _dt
    st, hd, body, final, dt = get("https://www.eia.gov/opendata/bulk/NUC_STATUS.zip", timeout=180)
    if st == 200:
        z = zipfile.ZipFile(io.BytesIO(body))
        ser = {}
        for l in z.read(z.namelist()[0]).decode("utf-8", "replace").splitlines():
            if l.startswith("{") and '"series_id"' in l:
                try:
                    o = json.loads(l); ser[o["series_id"]] = o
                except Exception:
                    pass
        usp = ser["NUC_STATUS.OUT_PCT.US.D"]
        print("    │ 미국 계열의 딸린 정보: " + json.dumps({k: usp.get(k) for k in ("source", "copyright", "f", "units", "geography", "last_updated")}, ensure_ascii=False))
        pct = {str(a): b for a, b in usp["data"] if isinstance(b, (int, float))}
        days = sorted(pct)
        last = days[-1]
        print("    │ 최근 90일 정지 비율(%): " + " ".join(f"{pct[d]:.1f}" for d in days[-90:]))
        def D(d):
            return _dt.date(int(d[:4]), int(d[4:6]), int(d[6:8]))
        wk = {}
        for d in days:
            if "2021" <= d[:4] <= "2025":
                wk.setdefault(D(d).isocalendar()[1], []).append(pct[d])
        band = {w: (round(sum(v) / len(v), 1), round(min(v), 1), round(max(v), 1)) for w, v in sorted(wk.items())}
        print("    │ 주차별 5년(2021~25) 평균/최저/최고: " + " ".join(f"{w}:{a}/{lo}/{hi}" for w, (a, lo, hi) in band.items()))
        md = last[4:]
        same = [pct[y + md] for y in ("2021", "2022", "2023", "2024", "2025") if y + md in pct]
        print(f"    │ 같은 날짜({md}) 5년 값: {same} · 평균 {sum(same) / len(same):.2f}% · 오늘 {pct[last]:.2f}%")
        sea = {"겨울(12~2월)": ("12", "01", "02"), "봄(3~5월)": ("03", "04", "05"), "여름(6~8월)": ("06", "07", "08"), "가을(9~11월)": ("09", "10", "11")}
        for nm, ms in sea.items():
            v = [pct[d] for d in days if "2021" <= d[:4] <= "2025" and d[4:6] in ms]
            print(f"    │ {nm} 5년 평균 정지 {sum(v) / len(v):.1f}% → 가동 {100 - sum(v) / len(v):.1f}%")
        yr = {}
        for d in days:
            yr.setdefault(d[:4], []).append(pct[d])
        print("    │ 연도별 평균 정지 비율: " + " ".join(f"{y}:{sum(v) / len(v):.1f}" for y, v in sorted(yr.items())))
        full = part = on = 0
        outs, parts = [], []
        capsum = 0
        for sid, o in ser.items():
            m = re.match(r"NUC_STATUS\.OUT_PCT\.(\d+-\w+)\.D$", sid)
            if not m:
                continue
            dd = {str(a): b for a, b in o["data"]}
            if last not in dd or not isinstance(dd[last], (int, float)):
                continue
            cap = {str(a): b for a, b in ser.get(f"NUC_STATUS.CAP.{m.group(1)}.D", {}).get("data", [])}.get(last)
            if not isinstance(cap, (int, float)) or cap <= 0:
                continue
            capsum += cap
            nm = re.sub(r"^Nuclear generating capacity percent outage for generator (\S+) at (.+), daily$", r"\2 \1", o.get("name", sid))
            if dd[last] >= 99.9:
                full += 1; outs.append(f"{nm}({cap:.0f}MW)")
            elif dd[last] > 0:
                part += 1; parts.append(f"{nm} {dd[last]:.0f}%")
            else:
                on += 1
        print(f"    │ {last} 가동 중인 호기 {full + part + on}기(설비 합 {capsum:,.0f}MW): 정상 출력 {on} · 출력 낮춤 {part} · 완전 정지 {full}")
        print("    │ 완전 정지: " + ", ".join(outs[:20]))
        print("    │ 출력 낮춤: " + ", ".join(parts[:20]))
        summ = {"asof": last, "updated": usp.get("last_updated"), "cap_mw": ser["NUC_STATUS.CAP.US.D"]["data"][0][1] if str(ser["NUC_STATUS.CAP.US.D"]["data"][0][0]) == last else None,
                "out_pct_90d": [pct[d] for d in days[-90:]], "week_band_5y": [list(band[w]) for w in sorted(band)],
                "units": {"on": on, "reduced": part, "off": full}, "off_names": outs}
        js = json.dumps(summ, ensure_ascii=False, separators=(",", ":"))
        import gzip
        print(f"    │ 화면용 요약 크기: {len(js.encode()):,}바이트 (gzip {len(gzip.compress(js.encode())):,}바이트) — 원 파일 {len(body):,}바이트")
    P = "https://eedgis.pnnl.gov/arcgis/rest/services/Hosted/Reator_Shutdown_Map/FeatureServer"
    page("PNNL 층 0 정보(칸·갱신 시각)", P + "/0?f=pjson", js=True)
    page("PNNL 층 0 표본 2건", P + "/0/query?where=1%3D1&outFields=*&returnGeometry=false&resultRecordCount=2&f=json", js=True)

for u in [x for x in args.extra.split(",") if x]:
    page("추가 주소", u, text_pat=r"licen|terms|api|json|source|updated|free|attribut|rate|cors", link_pat=r"\.json|\.csv|/api|terms|licen")

print("\n※ 주소마다 한 번만 불렀다. 거절된 주소는 다시 부르지 않았다. 저장·수정한 파일 없음.")
