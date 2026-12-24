#!/usr/bin/env python3
"""읽기 전용 확인(연구용 · 저장 없음): NASA GIBS 층·날짜와 지도 한 장 요청, GDELT 브라우저 직접 호출 조건.
  python tools/source-probe4.py caps            # GIBS WMTS 목록에서 야간 조명·NO2 층과 날짜 범위
  python tools/source-probe4.py map LAYER@DATE@lat0,lon0,lat1,lon1[@jpeg|png][@b64] …   # WMS 지도 한 장(상태·형식·크기·CORS)
  python tools/source-probe4.py dom LAYER@TileMatrixSet …   # 층 하나의 날짜 범위만 묻는 요청
  python tools/source-probe4.py gdelt           # GDELT DOC 2.0 timelinevol 두 번(8초 간격) — 상태·CORS·캐시 머리말
요청 식별자는 urllib 기본값, Origin은 example.org(사이트 이름을 밖으로 보내지 않는다). 거절되면 다시 부르지 않는다."""
import base64
import json
import re
import sys
import time
import urllib.error
import urllib.parse
import urllib.request

H = {"Origin": "https://example.org", "Accept": "*/*"}
KEEP = ("access-control-allow-origin", "content-type", "content-length", "cache-control", "expires", "age", "retry-after", "last-modified", "etag", "vary")


def get(url, timeout=90):
    try:
        with urllib.request.urlopen(urllib.request.Request(url, headers=H), timeout=timeout) as r:
            return r.status, {k.lower(): v for k, v in r.headers.items()}, r.read()
    except urllib.error.HTTPError as e:
        return e.code, {k.lower(): v for k, v in e.headers.items()}, e.read()[:300]
    except Exception as e:
        return None, {}, f"{type(e).__name__} {e}".encode()[:300]


def hd(h):
    return {k: h[k] for k in KEEP if k in h}


def caps():
    for proj in ("epsg4326",):
        st, h, b = get(f"https://gibs.earthdata.nasa.gov/wmts/{proj}/best/1.0.0/WMTSCapabilities.xml", 180)
        print(f"[caps {proj}] {st} {len(b):,}바이트 {hd(h)}")
        if st != 200:
            print(b[:200])
            continue
        t = b.decode("utf-8", "replace")
        L = re.findall(r"<Layer>.*?</Layer>", t, re.S)
        print(f"  층 {len(L)}개")
        for x in L:
            i = re.search(r"<ows:Identifier>([^<]+)", x).group(1)
            if not re.search(r"DayNightBand|Black_Marble|Nitrogen|NO2|Night", i, re.I):
                continue
            ti = (re.search(r"<ows:Title[^>]*>([^<]+)", x) or [0, ""])[1]
            fm = re.findall(r"<Format>([^<]+)", x)
            tm = re.findall(r"<TileMatrixSet>([^<]+)", x)
            df = (re.search(r"<Default>([^<]+)", x) or [0, ""])[1]
            vs = re.findall(r"<Value>([^<]+)", x)
            print(f"  {i} | {ti[:70]} | {','.join(fm)} | {','.join(tm)} | 기본 {df} | 범위 {vs[0] if vs else ''} … {vs[-1] if vs else ''} ({len(vs)}구간)")


def wms(layer, date, bbox, w=400, hgt=300, fmt="image/jpeg"):
    q = dict(SERVICE="WMS", VERSION="1.3.0", REQUEST="GetMap", LAYERS=layer, CRS="EPSG:4326", BBOX=bbox, WIDTH=w, HEIGHT=hgt, FORMAT=fmt, TIME=date)
    return "https://gibs.earthdata.nasa.gov/wms/epsg4326/best/wms.cgi?" + urllib.parse.urlencode(q, safe=",:/")


def one(layer, date, bbox, fmt="jpeg", b64=False):
    u = wms(layer, date, bbox, fmt="image/" + fmt)
    st, h, b = get(u)
    ok = st == 200 and h.get("content-type", "").startswith("image/")
    print(f"[map] {layer} {date} {bbox} {fmt} → {st} {len(b):,}바이트 {hd(h)}" + ("" if ok else f" 본문 {b[:200]!r}"))
    if ok and b64:
        s = base64.b64encode(b).decode()
        for k in range(0, len(s), 3000):
            print(f"B64 {layer}|{date}|{bbox}|{fmt} {k // 3000:03d} {s[k:k + 3000]}")
    return ok


def dom(layer, tms):
    """층 하나의 날짜 범위만 묻는 가벼운 요청(DescribeDomains)이 되는지 — 주소 형식 두 가지."""
    base = "https://gibs.earthdata.nasa.gov/wmts/epsg4326/best/"
    for u in (base + f"1.0.0/{layer}/default/{tms}/all/all.xml",
              base + f"wmts.cgi?SERVICE=WMTS&VERSION=1.0.0&REQUEST=DescribeDomains&LAYER={layer}&TILEMATRIXSET={tms}",
              base + f"1.0.0/{layer}/default/{tms}/all/2026-11-01--2026-12-31.xml"):
        st, h, b = get(u, 60)
        print(f"[dom] {st} {len(b):,}바이트 {hd(h)} {u.split('/best/')[1][:110]}")
        print("   ", re.sub(r"\s+", " ", b.decode("utf-8", "replace"))[:700])
        time.sleep(1)


def gdelt():
    qs = ['(airstrike OR "missile attack" OR "military strike")', "(sanctions OR embargo)"]
    for n, q in enumerate(qs):
        if n:
            time.sleep(8)
        u = "https://api.gdeltproject.org/api/v2/doc/doc?query=" + urllib.parse.quote(q) + "&mode=timelinevol&format=json&timespan=6m"
        t0 = time.time()
        st, h, b = get(u, 60)
        msg = f"[gdelt {n + 1}] {st} {len(b):,}바이트 {time.time() - t0:.1f}초 {hd(h)}"
        try:
            j = json.loads(b)
            d = (j.get("timeline") or [{}])[0].get("data", [])
            msg += f" · 점 {len(d)}개 · 처음 {d[0]['date'][:8] if d else ''} · 마지막 {d[-1]['date'][:8] if d else ''} {d[-1]['value'] if d else ''} · 키 {list(j)[:4]}"
        except Exception:
            msg += f" · JSON 아님: {b[:160]!r}"
        print(msg)


if __name__ == "__main__":
    a = sys.argv[1:]
    if not a or a[0] == "caps":
        caps()
    elif a[0] == "map":
        for spec in a[1:]:
            p = spec.split("@")          # LAYER@DATE@bbox[@jpeg|png][@b64]
            one(p[0], p[1], p[2], p[3] if len(p) > 3 else "jpeg", len(p) > 4)
            time.sleep(1)
    elif a[0] == "dom":
        for spec in a[1:]:
            dom(*spec.split("@"))
    elif a[0] == "gdelt":
        gdelt()
