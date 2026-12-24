#!/usr/bin/env python3
"""읽기 전용(연구용 · 저장 없음): 위성 관측과 맞대 볼 월별 자료를 받아 로그에 B64 줄로만 내보낸다.
  · 세계은행 GEM 중국 산업생산·수출입(월)   · 야후 월말 종가(기존 테마 종목 · 중국 대표 기업 · 원자재 선물)
  · DBnomics(제3자 미러 · 원 출처 중국 국가통계국)에서 PMI·발전량 계열이 있는지   · TEMIS 월평균 NO2 파일 머리말
  python tools/sat-crosscheck-dump.py"""
import base64
import gzip
import io
import json
import sys
import urllib.error
import urllib.parse
import urllib.request
import warnings
import zlib

warnings.filterwarnings("ignore")
PX = {"반도체": ["005930.KS", "000660.KS", "NVDA", "TSM", "MU", "AMAT", "ASML", "INTC"],
      "2차전지·배터리": ["006400.KS", "003670.KS", "365340.KQ"],
      "철강·금속": ["010130.KS"],
      "자동차·로봇": ["204320.KS", "108490.KQ", "012330.KS"],
      "전자부품": ["009150.KS"],
      "원자재·희토류": ["MP", "UUUU"],
      "중국 대표 기업(참고)": ["600019.SS", "300750.SZ", "002594.SZ", "688981.SS", "0981.HK", "000001.SS"],
      "원자재 선물(참고)": ["HG=F", "TIO=F", "HRC=F", "CL=F"]}


def get(url, timeout=120):
    try:
        with urllib.request.urlopen(urllib.request.Request(url), timeout=timeout) as r:
            return r.status, r.read()
    except urllib.error.HTTPError as e:
        return e.code, e.read()[:300]
    except Exception as e:
        return None, f"{type(e).__name__} {e}".encode()[:300]


def b64(key, obj):
    raw = base64.b64encode(zlib.compress(json.dumps(obj, ensure_ascii=False, separators=(",", ":")).encode(), 9)).decode()
    for i in range(0, len(raw), 3000):
        print(f"B64 {key} {i // 3000} {raw[i:i + 3000]}")


def wb():
    out = {}
    for c in ("IPTOTSAKD", "IPTOTNSKD", "DXGSRMRCHNSCD", "DMGSRMRCHNSCD", "DXGSRMRCHSACD", "DMGSRMRCHSACD"):
        st, b = get(f"https://api.worldbank.org/v2/country/CHN/indicator/{c}?source=15&date=2016M01:2026M12&format=json&per_page=400")
        try:
            j = json.loads(b)
            out[c] = dict(name=j[1][0]["indicator"]["value"], updated=j[0].get("lastupdated"), v={r["date"]: r["value"] for r in j[1] if r["value"] is not None})
            print(f"[wb {c}] {st} 값 {len(out[c]['v'])}개 {min(out[c]['v'])}~{max(out[c]['v'])}")
        except Exception as e:
            print(f"[wb {c}] {st} 실패 {type(e).__name__} {b[:120]}")
    b64("wb", out)


def px():
    import yfinance as yf
    out = {}
    for th, tks in PX.items():
        for t in tks:
            try:
                d = yf.Ticker(t).history(period="6y", interval="1mo", auto_adjust=True)["Close"].dropna()
                out[t] = {x.strftime("%Y-%m"): round(float(v), 4) for x, v in d.items()}
                print(f"[px {t}] {len(out[t])}개월 {min(out[t])}~{max(out[t])}")
            except Exception as e:
                print(f"[px {t}] 실패 {type(e).__name__} {e}")
    b64("px", dict(groups=PX, m=out))


def dbn():
    for q in ("China manufacturing PMI", "China electricity production", "China output of electricity monthly"):
        st, b = get("https://api.db.nomics.world/v22/search?" + urllib.parse.urlencode({"q": q, "limit": 6}))
        try:
            j = json.loads(b)
            r = j.get("results", {}).get("docs", [])
            print(f"[dbnomics '{q}'] {st} · " + " | ".join(f"{x.get('provider_code')}/{x.get('code')} {str(x.get('name'))[:50]} ({x.get('nb_series')})" for x in r[:6]))
        except Exception as e:
            print(f"[dbnomics '{q}'] {st} 실패 {type(e).__name__} {b[:160]}")
    for path in ("NBS/M_A0B01", "NBS/M_A0B0101", "NBS/M_A030101", "NBS/M_A03010G"):
        st, b = get(f"https://api.db.nomics.world/v22/series/{path}?observations=1&limit=3")
        try:
            j = json.loads(b); docs = j.get("series", {}).get("docs", [])
            print(f"[dbnomics {path}] {st} 계열 {j.get('series', {}).get('num_found')} · " + " | ".join(f"{d.get('series_code')} {str(d.get('series_name'))[:60]} 마지막 {d.get('period', [''])[-1]}={d.get('value', [''])[-1]}" for d in docs[:3]))
        except Exception as e:
            print(f"[dbnomics {path}] {st} 실패 {type(e).__name__} {b[:160]}")


def temis():
    st, b = get("https://d1qb6yzwaaq4he.cloudfront.net/tropomi/no2/2026/10/no2_202610.asc.gz", 240)
    if st != 200:
        print("[temis 파일]", st, b[:120]); return
    t = gzip.decompress(b).decode("latin-1")
    L = t.split("\n")
    print(f"[temis 파일] {len(b):,}바이트 → {len(t):,}자 · {len(L):,}줄")
    for x in L[:12]:
        print("   |", x[:150])
    print("   | …", [len(x) for x in L[12:18]])


if __name__ == "__main__":
    for a in sys.argv[1:] or ["wb", "px", "dbn", "temis"]:
        try:
            {"wb": wb, "px": px, "dbn": dbn, "temis": temis}[a]()
        except Exception as e:
            print(f"[{a}] 실패 {type(e).__name__} {e}")
