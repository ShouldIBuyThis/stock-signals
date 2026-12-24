#!/usr/bin/env python3
"""중국 주요 산업지역의 위성 관측값을 '지역 상자 통계'로만 뽑는 연구 도구(읽기 전용 · 원본 영상은 저장하지 않는다).

  python tools/sat-zones.py no2 2026-11-01 2026-12-15 [--out 파일] [--threads 6]
      Sentinel-5P TROPOMI 대류권 NO2 (유럽우주국·코페르니쿠스 공식 L2, AWS 공개 저장소 meeo-s5p의 격자화 COG,
      키·계정 없음). 하루에 중국 상공을 지나는 궤도 2~3개에서 지역 창만 범위 요청으로 읽고,
      품질값(qa_value) 75 이상 화소만 평균한다. 단위 µmol/m². 처리기 판(버전)을 날짜마다 같이 적는다.
  python tools/sat-zones.py zones          # 지역 목록(좌표·출처 등급)만 출력

수치는 관측값의 상자 평균일 뿐이다 — 생산량이 아니고, 계절·기상·처리기 판에 따라 달라진다.
감사 문구: Contains modified Copernicus Sentinel data.
"""
import json
import re
import sys
import time
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from datetime import date, timedelta

S3 = "https://meeo-s5p.s3.eu-central-1.amazonaws.com/"
# (키, 이름, 권역, 위도, 경도, 좌표 등급, 산업, 관련 테마)
#   등급: 정확=공장·단지 좌표가 출처에 있음 / 기준점=근처 확인 지점(단지 자체 좌표 아님) / 대조=주거·상업 중심
ZONES = [
    ("bs", "상하이 바오산(바오스틸)", "sh", 31.416, 121.440, "정확", "철강", "철강"),
    ("zj", "상하이 장장(SMIC·화훙)", "sh", 31.190, 121.588, "정확", "반도체", "반도체"),
    ("lg", "상하이 린강(테슬라)", "sh", 30.870, 121.769, "정확", "전기차", "자동차·2차전지"),
    ("ys", "상하이 양산항", "sh", 30.626, 122.065, "정확", "컨테이너 항만", "해운"),
    ("sip", "쑤저우 공업원구", "sh", 31.324, 120.723, "정확", "반도체 후공정·전자", "반도체·전자"),
    ("ks", "쿤산", "sh", 31.322, 120.985, "기준점", "노트북·PCB", "전자"),
    ("xh", "상하이 쉬후이(대조)", "sh", 31.189, 121.437, "대조", "주거·상업", ""),
    ("lh", "선전 룽화(폭스콘)", "sz", 22.659, 114.047, "정확", "전자 조립", "전자"),
    ("ps", "선전 핑산(BYD)", "sz", 22.688, 114.348, "기준점", "전기차·배터리", "자동차·2차전지"),
    ("ssl", "둥관 쑹산호(화웨이)", "sz", 22.888, 113.888, "정확", "통신·전자", "전자"),
    ("ca", "둥관 창안(OPPO·vivo)", "sz", 22.815, 113.802, "정확", "휴대폰", "전자"),
    ("ft", "선전 푸톈(대조)", "sz", 22.5225, 114.056, "대조", "주거·상업", ""),
    ("hfa", "허페이 공항경제구(CXMT)", "hf", 31.987, 116.977, "기준점", "D램", "반도체"),
    ("hfs", "허페이 수산(대조)", "hf", 31.851, 117.261, "대조", "주거·상업", ""),
    ("cfd", "탕산 차오페이뎬(서우강 징탕)", "ts", 38.954, 118.503, "정확", "철강", "철강"),
    ("fn", "탕산 펑난(종헝)", "ts", 39.223, 118.094, "정확", "철강", "철강"),
    ("qa", "탕산 첸안(서우강)", "ts", 39.977, 118.559, "정확", "철강", "철강"),
    ("lt", "탕산 러팅(대조)", "ts", 39.433, 118.917, "대조", "농촌·군 소재지", ""),
    ("nd", "닝더(CATL)", "nd", 26.673, 119.579, "기준점", "배터리", "2차전지"),
    # ── 한국·대만·닝보·로테르담·퍼미안(2차 추가 · 좌표는 공장·항만의 대략 위치인 '기준점') ──
    ("us", "울산(조선·자동차·석유화학)", "ks", 35.50, 129.38, "기준점", "조선·자동차·석유화학", "조선"),
    ("gj", "거제(한화오션·삼성중공업)", "ks", 34.885, 128.66, "기준점", "조선", "조선"),
    ("ph", "포항(포스코)", "ks", 36.005, 129.395, "기준점", "철강", "철강"),
    ("bsn", "부산 신항", "ks", 35.075, 128.80, "기준점", "컨테이너 항만", "해운"),
    ("ysg", "여수·광양(석유화학·제철)", "ky", 34.88, 127.70, "기준점", "석유화학·철강", "석유화학"),
    ("pt", "평택(삼성)", "km", 37.02, 127.06, "기준점", "반도체", "반도체"),
    ("hs", "화성·기흥(삼성)", "km", 37.22, 127.07, "기준점", "반도체", "반도체"),
    ("ic", "이천(SK하이닉스)", "km", 37.25, 127.49, "기준점", "반도체", "반도체"),
    ("hc", "대만 신주 과학단지", "tn", 24.78, 121.00, "기준점", "반도체", "반도체"),
    ("tnn", "대만 타이난 과학단지", "tsn", 23.10, 120.28, "기준점", "반도체", "반도체"),
    ("nb", "닝보 전하이·베이룬", "nb", 29.95, 121.76, "기준점", "석유화학·항만", "석유화학"),
    ("rt", "로테르담 항만", "rt", 51.93, 4.25, "기준점", "항만·정유", "해운"),
    ("pm", "미국 퍼미안 분지", "pm", 31.85, -102.90, "기준점", "셰일 유전", "원유"),
]
REGIONS = {  # 한 번에 읽는 창(남, 서, 북, 동) — 지역 상자와 권역 배경을 모두 포함. 여섯째·일곱째 값이 있으면 그 권역의 궤도 시작 시각 창(UTC)
    "ks": ("한국 동남(울산·포항·거제·부산)", 34.5, 128.2, 36.4, 129.8),
    "ky": ("여수·광양", 34.4, 127.1, 35.4, 128.2),
    "km": ("경기 남부(평택·화성·이천)", 36.6, 126.5, 37.7, 127.9),
    "tn": ("대만 북부", 24.3, 120.5, 25.3, 121.7),
    "tsn": ("대만 남부", 22.6, 119.9, 23.6, 120.8),
    "nb": ("닝보", 29.3, 121.0, 30.4, 122.4),
    "rt": ("로테르담", 51.3, 3.2, 52.5, 5.4, "0930", "1330"),
    "pm": ("퍼미안", 31.0, -104.2, 32.8, -101.5, "1730", "2100"),
    "sh": ("상하이·쑤저우", 30.3, 120.3, 31.8, 122.4),
    "sz": ("선전·둥관", 22.3, 113.4, 23.3, 114.7),
    "hf": ("허페이", 31.5, 116.6, 32.3, 117.6),
    "ts": ("탕산", 38.6, 117.7, 40.3, 119.3),
    "nd": ("닝더", 26.3, 119.2, 27.0, 120.0),
}
HALF = (0.10, 0.12)   # NO2 지역 상자 반폭(위도, 경도) ≈ 22×21km — TROPOMI 화소(5.5×3.5km) 수십 개
QA_MIN = 75           # 대류권 NO2 권고 기준(qa_value ≥ 0.75)
UTC_FROM, UTC_TO = "0200", "0715"   # 궤도 시작 시각(UTC) 후보 — 중국 동부 통과는 현지 13:30 무렵
SETS = {"cn": ("sh", "sz", "hf", "ts", "nd"), "ext": ("ks", "ky", "km", "tn", "tsn", "nb", "rt", "pm")}
USE = None                          # None = 모든 권역. main()이 --set 으로 좁힌다


def _list(day):
    pre = f"COGT/OFFL/L2__NO2___/{day:%Y/%m/%d}/"
    out, tok = [], ""
    for _ in range(4):
        u = S3 + "?list-type=2&max-keys=1000&prefix=" + pre + (("&continuation-token=" + urllib.request.quote(tok, safe="")) if tok else "")
        t = urllib.request.urlopen(u, timeout=60).read().decode()
        out += re.findall(r"<Key>([^<]+)</Key>", t)
        m = re.search(r"<NextContinuationToken>([^<]+)", t)
        if not m:
            break
        tok = m.group(1)
    return out


def no2_day(day):
    import numpy as np
    import rasterio
    from rasterio.windows import from_bounds
    res = {"v": "", "z": {}, "r": {}, "orb": 0}
    acc = {}
    try:
        keys = _list(day)
    except Exception as e:
        return {"err": f"{type(e).__name__}"}
    cols = [k for k in keys if k.endswith("_PRODUCT_nitrogendioxide_tropospheric_column_4326.tif")]
    env = dict(GDAL_DISABLE_READDIR_ON_OPEN="EMPTY_DIR", CPL_VSIL_CURL_ALLOWED_EXTENSIONS=".tif",
               GDAL_HTTP_MAX_RETRY="3", GDAL_HTTP_RETRY_DELAY="2", GDAL_HTTP_TIMEOUT="60")
    with rasterio.Env(**env):
        for kn in cols:
            nm = kn.split("/")[-1]
            hhmm = nm[29:33]
            regs = [(rk, rv) for rk, rv in REGIONS.items() if (USE is None or rk in USE)
                    and (rv[5] if len(rv) > 5 else UTC_FROM) <= hhmm <= (rv[6] if len(rv) > 6 else UTC_TO)]
            if not regs:
                continue
            kq = kn.replace("_PRODUCT_nitrogendioxide_tropospheric_column_4326.tif", "_PRODUCT_qa_value_4326.tif")
            if kq not in keys:
                continue
            m = re.search(r"_(\d{2})_(\d{6})_\d{8}T\d{6}_PRODUCT", nm)
            try:
                with rasterio.open("/vsicurl/" + S3 + kn) as a, rasterio.open("/vsicurl/" + S3 + kq) as q:
                    used = False
                    for rk, rv in regs:
                        s, w, n, e = rv[1:5]
                        win = from_bounds(w, s, e, n, a.transform).round_offsets().round_lengths()
                        x = a.read(1, window=win)
                        y = q.read(1, window=from_bounds(w, s, e, n, q.transform).round_offsets().round_lengths())
                        h, wd = min(x.shape[0], y.shape[0]), min(x.shape[1], y.shape[1])
                        x, y = x[:h, :wd].astype("float64"), y[:h, :wd]
                        good = (x != a.nodata) & np.isfinite(x) & (y >= QA_MIN) & (y <= 100)
                        if not good.any():
                            continue
                        used = True
                        tr = a.window_transform(win)
                        lat0, lon0, dy, dx = tr.f, tr.c, tr.e, tr.a     # 좌상단, 화소 크기(dy<0)
                        t = acc.setdefault(("r", rk), [0, 0.0]); t[0] += int(good.sum()); t[1] += float(x[good].sum())
                        for zk, _, zr, la, lo, *_ in ZONES:
                            if zr != rk:
                                continue
                            r0 = max(0, int(round((la + HALF[0] - lat0) / dy))); r1 = min(h, int(round((la - HALF[0] - lat0) / dy)))
                            c0 = max(0, int(round((lo - HALF[1] - lon0) / dx))); c1 = min(wd, int(round((lo + HALF[1] - lon0) / dx)))
                            g = good[r0:r1, c0:c1]
                            t = acc.setdefault(("z", zk), [0, 0.0, 0]); t[2] = max(t[2], g.size)
                            if g.any():
                                t[0] += int(g.sum()); t[1] += float(x[r0:r1, c0:c1][g].sum())
                    if used:
                        res["orb"] += 1
                        if m:
                            res["v"] = m.group(2)
            except Exception as e:
                res.setdefault("warn", []).append(f"{hhmm} {type(e).__name__}")
    for (kind, k), t in acc.items():
        if t[0]:
            res[kind][k] = [t[0], round(t[1] / t[0] * 1e6, 2)] + ([t[2]] if kind == "z" else [])
    return res


def main():
    a = sys.argv[1:]
    if not a or a[0] == "zones":
        for z in ZONES:
            print(*z, sep=" | ")
        return
    if a[0] == "no2":
        d0, d1 = date.fromisoformat(a[1]), date.fromisoformat(a[2])
        out = a[a.index("--out") + 1] if "--out" in a else ""
        th = int(a[a.index("--threads") + 1]) if "--threads" in a else 6
        global USE
        if "--set" in a:
            USE = set(SETS[a[a.index("--set") + 1]])
        days = [d0 + timedelta(days=i) for i in range((d1 - d0).days + 1)]
        t0, got = time.time(), {}
        with ThreadPoolExecutor(max_workers=th) as ex:
            for i, (d, r) in enumerate(zip(days, ex.map(no2_day, days))):
                got[d.isoformat()] = r
                if (i + 1) % 60 == 0 or i + 1 == len(days):
                    ok = sum(1 for v in got.values() if v.get("z"))
                    print(f"  {i + 1}/{len(days)}일 · 값 있는 날 {ok} · {time.time() - t0:.0f}초", flush=True)
        doc = {"source": "Sentinel-5P TROPOMI L2 NO2 (OFFL) · meeo-s5p COG · qa>=75 · µmol/m2", "half_box_deg": HALF,
               "zones": [dict(zip(("key", "name", "region", "lat", "lon", "grade", "industry", "theme"), z)) for z in ZONES if USE is None or z[2] in USE],
               "regions": {k: v[0] for k, v in REGIONS.items() if USE is None or k in USE}, "days": got}
        if out:
            json.dump(doc, open(out, "w", encoding="utf-8"), ensure_ascii=False, separators=(",", ":"))
            print("저장", out)
        err = sum(1 for v in got.values() if v.get("err")); ok = sum(1 for v in got.values() if v.get("z"))
        print(f"NO2 {d0}~{d1}: {len(days)}일 중 값 있는 날 {ok} · 목록 실패 {err}")
        last = [d for d in sorted(got) if got[d].get("z")][-3:]
        for d in last:
            print(" ", d, "판", got[d]["v"], {k: v[:2] for k, v in list(got[d]["z"].items())[:6]})


if __name__ == "__main__":
    main()
