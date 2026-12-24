"""2차 확인(읽기 전용): EIA 5개 계열 · 유럽통계청 한국발 수입 20품목 · 산업부 월간 발표 품목표. 결과는 로그에만 압축해 찍는다."""
import base64, gzip, io, json, re, sys, time, zipfile, urllib.request
sys.path.insert(0, "tools")
import pandas as pd, econ_sources as ES
def get(u, t=60):                                          # 프로그램 기본 이름 그대로 · 재시도 없음
    with urllib.request.urlopen(urllib.request.Request(u), timeout=t) as r: return r.read()
OUT = {}
ES.http = lambda u, **k: get(u)
for k in ES.EIA:
    try:
        s = ES.eia_series(k); OUT["eia_" + k] = {str(d.date()): round(float(v), 4) for d, v in s[s.index >= "2012-01-01"].items()}
        print("EIA", k, len(s), "마지막", s.index[-1].date(), float(s.iloc[-1]))
    except Exception as e: print("EIA", k, "실패", type(e).__name__, str(e)[:120])
    time.sleep(2)
HS = ["8542","8541","8532","8507","8703","8708","8504","8544","8401","2710","72","3002","8901","93","3304","1902","2103","2106","9001"]
def comext(flow, codes):
    u = "https://ec.europa.eu/eurostat/api/comext/dissemination/statistics/1.0/data/ds-045409?format=JSON&lang=en&freq=M&reporter=EU27_2020&partner=KR&flow=%d&indicators=VALUE_IN_EUROS&sinceTimePeriod=2019-01" % flow + "".join("&product=" + c for c in codes)
    j = json.loads(get(u)); pi = j["dimension"]["product"]["category"]["index"]; ti = j["dimension"]["time"]["category"]["index"]; n = len(ti)
    print("Comext", flow, "갱신", j["updated"], "값", len(j["value"]))
    return {c: {t: j["value"].get(str(pi[c] * n + ti[t])) for t in ti if j["value"].get(str(pi[c] * n + ti[t])) is not None} for c in codes if c in pi}
for nm, f, c in (("eu_from_kr", 1, HS), ("eu_to_kr", 2, ["8486"])):
    try: OUT[nm] = comext(f, c); print(nm, {k: (max(v) if v else None, len(v)) for k, v in OUT[nm].items()})
    except Exception as e: print(nm, "실패", type(e).__name__, str(e)[:200])
B = "https://www.motir.go.kr"
try:
    h = get(B + "/kor/article/ATCL3f49a5a8c/172476/view").decode("utf-8", "replace")
    pol = re.findall(r'href="([^"]+)"[^>]*>\s*저작권\s*정책', h); print("저작권 정책 주소", pol[:2])
    if pol:
        t = re.sub(r"\s+", " ", re.sub(r"<(script|style)[\s\S]*?</\1>|<[^>]+>", " ", get(B + pol[0] if pol[0].startswith("/") else pol[0]).decode("utf-8", "replace")))
        for m in list(re.finditer("공공누리|자유이용|저작물", t))[:6]: print("  …", t[max(0, m.start()-120):m.start()+240])
    a = re.search(r'href="(/attach/down/[^"]+)"[^>]*>[^<]*\.hwpx', h).group(1)
    z = zipfile.ZipFile(io.BytesIO(get(B + a))); secs = sorted(n for n in z.namelist() if re.search(r"section\d+\.xml$", n)); print("hwpx", secs)
    tabs = []
    for n in secs:
        x = z.read(n).decode("utf-8", "replace")
        for tb in re.findall(r"<hp:tbl[\s\S]*?</hp:tbl>", x):
            rows = [[re.sub(r"\s+", " ", "".join(re.findall(r"<hp:t(?:\s[^>]*)?>([^<]*)", c))).strip() for c in re.findall(r"<hp:tc[\s\S]*?</hp:tc>", r)] for r in re.findall(r"<hp:tr[\s\S]*?</hp:tr>", tb)]
            if sum(1 for r in rows for c in r if "반도체" in c) and len(rows) >= 4: tabs.append(rows)
    print("반도체가 든 표", len(tabs), [(len(r), max(map(len, r))) for r in tabs]); OUT["motir"] = tabs[:14]
except Exception as e: print("산업부 실패", type(e).__name__, str(e)[:200])
s = base64.b64encode(gzip.compress(json.dumps(OUT, ensure_ascii=False, separators=(",", ":")).encode(), 9)).decode()
for i in range(0, len(s), 4000): print("@@" + s[i:i+4000])
