#!/usr/bin/env python3
"""읽기 전용 확인(연구용 · 저장 없음): 중국 산업지역 위성 관측의 키 없는 공식 경로와 교차검증 자료.
  python tools/source-probe5.py firms     # NASA FIRMS 공개 7일 CSV(키 없음) → 지역 상자별 열원 건수·복사력
  python tools/source-probe5.py power     # NASA POWER 일별 기상(키 없음) → 권역 중심 기온·풍속·구름·강수
  python tools/source-probe5.py gibs      # NASA GIBS 야간 조명 층의 색상표와 PNG 한 장 → 밝기 단계가 수치로 환산되는지
  python tools/source-probe5.py wb        # 세계은행 GEM 중국 산업생산·수출입 월별
  python tools/source-probe5.py trade     # Eurostat Comext(키 없음) 중국·세계 상대 품목별, 미국 Census 키 없는 호출 응답
  python tools/source-probe5.py temis     # TEMIS TROPOMI 월평균 NO2 페이지의 자료 링크
요청 식별자는 urllib 기본값. 거절되면 다시 부르지 않는다. 아무것도 저장하지 않는다."""
import csv
import importlib.util
import io
import json
import re
import sys
import urllib.error
import urllib.parse
import urllib.request
from collections import Counter, defaultdict
from datetime import date, timedelta

_sp = importlib.util.spec_from_file_location("satz", __file__.replace("source-probe5.py", "sat-zones.py"))
SZ = importlib.util.module_from_spec(_sp); _sp.loader.exec_module(SZ)
KEEP = ("content-type", "content-length", "last-modified", "access-control-allow-origin", "cache-control")


def get(url, timeout=120, headers=None):
    try:
        with urllib.request.urlopen(urllib.request.Request(url, headers=headers or {}), timeout=timeout) as r:
            return r.status, {k.lower(): v for k, v in r.headers.items()}, r.read()
    except urllib.error.HTTPError as e:
        return e.code, {k.lower(): v for k, v in e.headers.items()}, e.read()[:400]
    except Exception as e:
        return None, {}, f"{type(e).__name__} {e}".encode()[:300]


def hd(h):
    return {k: h[k] for k in KEEP if k in h}


def firms():
    half = (0.06, 0.07)   # 열원 상자 반폭 ≈ 13×13km
    for d, p in (("noaa-20-viirs-c2", "J1_VIIRS_C2"), ("suomi-npp-viirs-c2", "SUOMI_VIIRS_C2"), ("noaa-21-viirs-c2", "J2_VIIRS_C2")):
        u = f"https://firms.modaps.eosdis.nasa.gov/data/active_fire/{d}/csv/{p}_Russia_Asia_7d.csv"
        st, h, b = get(u, 240)
        print(f"[firms {p}] {st} {len(b):,}바이트 {hd(h)}")
        if st != 200:
            print("  ", b[:200]); continue
        rows = list(csv.DictReader(io.StringIO(b.decode("utf-8", "replace"))))
        print("  열:", list(rows[0].keys()) if rows else None, "· 행", len(rows))
        if not rows:
            print("  ", b[:120]); continue
        cn = [r for r in rows if 18 <= float(r["latitude"]) <= 54 and 73 <= float(r["longitude"]) <= 135]
        days = sorted({r["acq_date"] for r in rows})
        print(f"  날짜 {days[0]}~{days[-1]} · 중국 범위 안 {len(cn)}건 · 주야 {dict(Counter(r.get('daynight') for r in cn))}")
        for z in SZ.ZONES:
            k, nm, _, la, lo = z[:5]
            hit = [r for r in cn if abs(float(r["latitude"]) - la) <= half[0] and abs(float(r["longitude"]) - lo) <= half[1]]
            if not hit:
                print(f"    {nm}: 0건"); continue
            byd = defaultdict(lambda: [0, 0.0])
            for r in hit:
                byd[r["acq_date"]][0] += 1; byd[r["acq_date"]][1] += float(r.get("frp") or 0)
            frp = sum(float(r.get("frp") or 0) for r in hit)
            print(f"    {nm}: {len(hit)}건 · 복사력 합 {frp:.1f}MW · 잡힌 날 {len(byd)}/{len(days)} · 야간 {sum(1 for r in hit if r.get('daynight') == 'N')}건 · "
                  + " ".join(f"{d[5:]}:{c}" for d, (c, _) in sorted(byd.items())))


def power():
    e = date.today() - timedelta(days=2); s = e - timedelta(days=40)
    pts = {"상하이·쑤저우": (31.2, 121.3), "선전·둥관": (22.75, 114.0), "허페이": (31.9, 117.1), "탕산": (39.4, 118.4), "닝더": (26.67, 119.55)}
    for nm, (la, lo) in pts.items():
        u = ("https://power.larc.nasa.gov/api/temporal/daily/point?parameters=T2M,WS10M,PRECTOTCORR,CLOUD_AMT,PS&community=AG"
             f"&longitude={lo}&latitude={la}&start={s:%Y%m%d}&end={e:%Y%m%d}&format=JSON")
        st, h, b = get(u, 120)
        if st != 200:
            print(f"[power {nm}] {st} {b[:160]}"); continue
        j = json.loads(b); P = j["properties"]["parameter"]
        dd = sorted(P["T2M"])
        ok = [d for d in dd if P["T2M"][d] > -900]
        print(f"[power {nm}] 200 {len(b):,}바이트 · {dd[0]}~{dd[-1]} · 값 있는 마지막 날 {ok[-1] if ok else None} · "
              + " | ".join(f"{d[4:]} 기온 {P['T2M'][d]} 풍속 {P['WS10M'][d]} 구름 {P['CLOUD_AMT'][d]} 비 {P['PRECTOTCORR'][d]}" for d in ok[-3:]))
    st, h, b = get("https://power.larc.nasa.gov/api/temporal/monthly/point?parameters=T2M,WS10M,CLOUD_AMT&community=AG&longitude=118.4&latitude=39.4&start=2021&end=2025&format=JSON", 120)
    print(f"[power 월별] {st} {len(b):,}바이트", (list(json.loads(b)["properties"]["parameter"]["T2M"].items())[-3:] if st == 200 else b[:160]))


def gibs():
    L = "VIIRS_NOAA20_GapFilled_BRDF_Corrected_DayNightBand_Radiance"
    cm = None
    for u in (f"https://gibs.earthdata.nasa.gov/colormaps/v1.3/{L}.xml", "https://gibs.earthdata.nasa.gov/colormaps/v1.3/VIIRS_Black_Marble.xml"):
        st, h, b = get(u, 120)
        print(f"[gibs 색상표] {st} {len(b):,}바이트 {u.rsplit('/', 1)[-1]}")
        if st == 200:
            cm = b.decode("utf-8", "replace"); break
    if cm is None:
        st, h, b = get("https://gibs.earthdata.nasa.gov/wmts/epsg4326/best/1.0.0/WMTSCapabilities.xml", 240)
        t = b.decode("utf-8", "replace") if st == 200 else ""
        m = re.search(r"<Layer>(?:(?!</Layer>).)*?<ows:Identifier>" + L + r"</ows:Identifier>.*?</Layer>", t, re.S)
        hrefs = re.findall(r'xlink:href="([^"]+)"', m.group(0)) if m else []
        print("  층 안의 링크:", hrefs[:6])
        for u in hrefs:
            if "colormap" in u and u.endswith(".xml"):
                st, h, b = get(u, 120); print(f"[gibs 색상표] {st} {len(b):,}바이트 {u}")
                if st == 200:
                    cm = b.decode("utf-8", "replace"); break
    ent = []
    if cm:
        print("  머리:", re.sub(r"\s+", " ", cm[:400]))
        for e in re.findall(r"<ColorMapEntry[^>]*>", cm):
            a = dict(re.findall(r'(\w+)="([^"]*)"', e))
            ent.append(a)
        print(f"  항목 {len(ent)}개 · 처음 {ent[:2]} · 끝 {ent[-2:]}")
        print("  범례:", re.findall(r"<Legend[^>]*>", cm)[:2], re.findall(r'<ColorMap[^>]*title="[^"]*"[^>]*>', cm)[:3])
    try:
        from PIL import Image
    except Exception as e:
        print("Pillow 없음", e); return
    res = 0.00439453125
    s, w, n, e_ = 30.3, 120.3, 31.8, 122.4
    w0 = int(w / res) * res; s0 = int(s / res) * res
    W = int(round((e_ - w0) / res)); H = int(round((n - s0) / res))
    rgb2v = {}
    for a in ent:
        v = a.get("value") or a.get("sourceValue") or ""
        nums = [float(x) for x in re.findall(r"-?\d+\.?\d*(?:[eE][-+]?\d+)?", v)]
        if a.get("rgb") and nums and a.get("transparent") != "true" and a.get("nodata") != "true":
            rgb2v[tuple(int(x) for x in a["rgb"].split(","))] = sum(nums[:2]) / len(nums[:2])
    print(f"  수치로 바꿀 수 있는 색 {len(rgb2v)}개 · 값 범위 {min(rgb2v.values()) if rgb2v else None}~{max(rgb2v.values()) if rgb2v else None}")
    for day in ("2026-12-22", "2026-12-15", "2026-11-22", "2025-12-22", "2024-12-22"):
        q = dict(SERVICE="WMS", VERSION="1.3.0", REQUEST="GetMap", LAYERS=L, CRS="EPSG:4326", BBOX=f"{s0},{w0},{s0 + H * res},{w0 + W * res}",
                 WIDTH=W, HEIGHT=H, FORMAT="image/png", TIME=day)
        st, h, b = get("https://gibs.earthdata.nasa.gov/wms/epsg4326/best/wms.cgi?" + urllib.parse.urlencode(q, safe=",:/"), 180)
        if st != 200 or not b.startswith(b"\x89PNG"):
            print(f"[gibs png {day}] {st} {len(b):,}바이트 {hd(h)} {b[:120]}"); continue
        im = Image.open(io.BytesIO(b)); mode = im.mode; px = im.convert("RGBA")
        cols = px.getcolors(maxcolors=100000) or []
        grey = sum(c for c, (r, g, bl, al) in cols if r == g == bl)
        known = sum(c for c, (r, g, bl, al) in cols if (r, g, bl) in rgb2v and al > 0)
        print(f"[gibs png {day}] 200 {len(b):,}바이트 {W}x{H} 형식 {mode} · 색 {len(cols)}종 · 회색 화소 {grey / (W * H):.0%} · 색상표에 있는 화소 {known / (W * H):.0%} · 투명 {sum(c for c, x in cols if x[3] == 0) / (W * H):.0%}")
        out = []
        for z in SZ.ZONES:
            if z[2] != "sh":
                continue
            la, lo = z[3], z[4]
            r0 = int(round((s0 + H * res - (la + 0.04)) / res)); r1 = int(round((s0 + H * res - (la - 0.04)) / res))
            c0 = int(round((lo - 0.05 - w0) / res)); c1 = int(round((lo + 0.05 - w0) / res))
            box = px.crop((c0, r0, c1, r1)); data = list(box.getdata())
            g = [p[0] for p in data if p[3] > 0]
            vals = [rgb2v[p[:3]] for p in data if p[3] > 0 and p[:3] in rgb2v]
            out.append(f"{z[1].split('(')[0]} 회색 {sum(g) / len(g):.1f}" + (f" 환산 {sum(vals) / len(vals):.2f}({len(vals)}/{len(data)})" if vals else "") if g else f"{z[1]} 자료 없음")
        print("   ", " | ".join(out))


def gibsimg():
    """시안용: 지역별 야간 조명 사진 한 장씩(화면과 같은 400x300 JPEG)과 NO2 지도 층이 GIBS에 있는지."""
    import base64
    import math
    L = "VIIRS_NOAA20_GapFilled_BRDF_Corrected_DayNightBand_Radiance"
    st, h, b = get(f"https://gibs.earthdata.nasa.gov/wmts/epsg4326/best/1.0.0/{L}/default/500m/all/all.xml", 120)
    m = re.search(r"<Domain>([^<]+)</Domain>", b.decode("utf-8", "replace")) if st == 200 else None
    last = m.group(1).split(",")[-1].split("/")[1] if m else None
    print(f"[gibs 관측일] {st} 마지막 {last}")
    st, h, b = get("https://gibs.earthdata.nasa.gov/wmts/epsg4326/best/1.0.0/WMTSCapabilities.xml", 300)
    t = b.decode("utf-8", "replace") if st == 200 else ""
    ids = re.findall(r"<ows:Identifier>([^<]+)</ows:Identifier>", t)
    no2 = sorted({x for x in ids if re.search(r"NO2|Nitrogen", x, re.I)})
    print(f"[gibs 층 목록] {st} {len(b):,}바이트 · 층 {len(set(ids))}개 · NO2 관련 {no2[:12]}")
    for nm in no2[:3]:
        s2, h2, b2 = get(f"https://gibs.earthdata.nasa.gov/wmts/epsg4326/best/1.0.0/{nm}/default/2km/all/all.xml", 60)
        print(f"   {nm} 날짜 범위 {s2} {re.findall(r'<Domain>([^<]+)</Domain>', b2.decode('utf-8', 'replace'))[:1]}")
    if not last:
        return
    pick = {"bs": .25, "sip": .25, "lh": .25, "hfa": .25, "cfd": .25, "qa": .25, "nd": .25}
    yago = f"{int(last[:4]) - 1}{last[4:]}"
    for z in SZ.ZONES:
        if z[0] not in pick:
            continue
        dy = pick[z[0]]; dx = dy * 4 / 3 / math.cos(z[3] * math.pi / 180)
        for d in (last, yago):
            u = (f"https://gibs.earthdata.nasa.gov/wms/epsg4326/best/wms.cgi?SERVICE=WMS&VERSION=1.3.0&REQUEST=GetMap&LAYERS={L}&CRS=EPSG:4326"
                 f"&BBOX={z[3] - dy:.3f},{z[4] - dx:.3f},{z[3] + dy:.3f},{z[4] + dx:.3f}&WIDTH=400&HEIGHT=300&FORMAT=image/jpeg&TIME={d}")
            st, h, b = get(u, 120)
            ok = st == 200 and b[:2] == b"\xff\xd8"
            print(f"[gibs 사진 {z[0]} {d}] {st} {len(b):,}바이트 {'JPEG' if ok else b[:80]}")
            if ok and len(b) > 2000:
                raw = base64.b64encode(b).decode()
                for i in range(0, len(raw), 3000):
                    print(f"B64 img_{z[0]}_{d} {i // 3000} {raw[i:i + 3000]}")


def wb():
    for c in ("IPTOTSAKD", "IPTOTNSKD", "DXGSRMRCHNSCD", "DMGSRMRCHNSCD", "DXGSRMRCHSACD"):
        st, h, b = get(f"https://api.worldbank.org/v2/country/CHN/indicator/{c}?source=15&date=2019M01:2026M12&format=json&per_page=200", 120)
        if st != 200:
            print(f"[wb {c}] {st} {b[:160]}"); continue
        try:
            j = json.loads(b); meta, rows = j[0], j[1] or []
            v = [(r["date"], r["value"]) for r in rows if r["value"] is not None]
            print(f"[wb {c}] 200 · {rows[0]['indicator']['value'][:70] if rows else ''} · 갱신 {meta.get('lastupdated')} · 값 {len(v)}개 · 최근 {v[:4]}")
        except Exception as e:
            print(f"[wb {c}] 해석 실패 {type(e).__name__} {b[:200]}")


def trade():
    base = "https://ec.europa.eu/eurostat/api/comext/dissemination/statistics/1.0/data/ds-045409?format=JSON&lang=en&freq=M&reporter=EU27_2020"
    for partner in ("CN", "WORLD", "EXT_EU27_2020", "US"):
        for flow in (1, 2):
            u = base + f"&partner={partner}&flow={flow}&indicators=VALUE_IN_EUROS&sinceTimePeriod=2025-06&product=8542&product=8507&product=7208&product=8703"
            st, h, b = get(u, 120)
            if st != 200:
                print(f"[comext {partner} flow{flow}] {st} {b[:200]}"); continue
            j = json.loads(b); pi = j["dimension"]["product"]["category"]["index"]; ti = j["dimension"]["time"]["category"]["index"]
            tl = sorted(ti, key=ti.get)
            o = {c: [(t, j["value"].get(str(pi[c] * len(ti) + ti[t]))) for t in tl[-3:]] for c in pi}
            print(f"[comext {partner} {'EU 수입' if flow == 1 else 'EU 수출'}] 200 갱신 {str(j.get('updated'))[:10]} · {tl[0]}~{tl[-1]} · " + json.dumps(o, ensure_ascii=False)[:420])
    for u in ("https://api.census.gov/data/timeseries/intltrade/imports/hs?get=CTY_CODE,CTY_NAME,I_COMMODITY,GEN_VAL_MO&COMM_LVL=HS4&I_COMMODITY=8542&CTY_CODE=5700&time=2026-06",
              "https://api.census.gov/data/timeseries/intltrade/imports/hs/variables.json"):
        st, h, b = get(u, 90)
        print(f"[census 키 없이] {st} {len(b):,}바이트 {hd(h)} {b[:220]}")


def temis():
    for u in ("https://www.temis.nl/airpollution/no2col/no2month_tropomi.php?Region=5&Year=2026&Month=10",
              "https://www.temis.nl/airpollution/no2col/no2month_tropomi.php"):
        st, h, b = get(u, 120)
        t = b.decode("utf-8", "replace") if st == 200 else ""
        hr = [x for x in re.findall(r'href="([^"]+)"', t) if re.search(r"\.(nc|grd|asc|tif|zip|gz)(\b|$)", x)]
        print(f"[temis] {st} {len(b):,}바이트 · 자료 링크 {len(hr)}개 {hr[:6]}")
        if st == 200:
            print("  ", re.sub(r"\s+", " ", re.sub(r"<[^>]+>", " ", t))[200:700])
        for x in hr[:1]:
            full = urllib.parse.urljoin(u, x)
            s2, h2, b2 = get(full, 180)
            print(f"  첫 파일 {s2} {len(b2):,}바이트 {hd(h2)} {full}")


if __name__ == "__main__":
    for a in sys.argv[1:] or ["firms"]:
        try:
            {"firms": firms, "power": power, "gibs": gibs, "gibsimg": gibsimg, "wb": wb, "trade": trade, "temis": temis}[a]()
        except Exception as e:
            print(f"[{a}] 실패 {type(e).__name__} {e}")
