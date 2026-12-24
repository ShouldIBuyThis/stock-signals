"""무료 공식 자료원이 GitHub 실행 서버에서 열리는지 한 번씩만 확인한다(읽기 전용 · 저장·커밋 없음).
정직한 기본 클라이언트 이름으로 주소마다 1회 — 거절되면 거절된 대로 적고 다시 시도하지 않는다."""
import re, sys, json, time, urllib.request, urllib.error
from concurrent.futures import ThreadPoolExecutor
ORIGIN = "https://example.org"
Q = {
 "eia_robots": "https://www.eia.gov/robots.txt",
 "eia_xls": "https://www.eia.gov/dnav/pet/hist_xls/WCESTUS1w.xls",
 "eia_wpsr_csv": "https://ir.eia.gov/wpsr/table1.csv",
 "eia_ir": "https://ir.eia.gov/",
 "eia_api_nokey": "https://api.eia.gov/v2/petroleum/stoc/wstk/",
 "nrc_robots": "https://www.nrc.gov/robots.txt",
 "nrc_365": "https://www.nrc.gov/documents-reports/document-collections/events-reports-associated-with/power-reactor-status-reports/PowerReactorStatusForLast365Days.txt",
 "ngs_repo": "https://raw.githubusercontent.com/datasets/us-natural-gas-storage/main/README.md",
 "dbnomics": "https://api.db.nomics.world/v22/providers",
 "comext_ic": "https://ec.europa.eu/eurostat/api/comext/dissemination/statistics/1.0/data/ds-045409?format=JSON&lang=en&freq=M&reporter=EU27_2020&partner=KR&product=8542&flow=1&indicators=VALUE_IN_EUROS&sinceTimePeriod=2026-01",
 "motir_robots": "https://www.motir.go.kr/robots.txt",
 "motir_nov": "https://www.motir.go.kr/kor/article/ATCL3f49a5a8c/172476/view",
 "datago": "https://www.data.go.kr/data/15100475/openapi.do",
 "customs_nokey": "https://apis.data.go.kr/1220000/Itemtrade/getItemtradeList?strtYymm=202610&endYymm=202610&hsSgn=8542",
 "gdelt": "https://api.gdeltproject.org/api/v2/doc/doc?query=%22Strait%20of%20Hormuz%22&mode=timelinevol&format=json&timespan=1m",
}
def one(kv):
    k, u = kv
    t = time.time()
    rq = urllib.request.Request(u, headers={"Accept": "*/*", "Origin": ORIGIN})      # User-Agent는 파이썬 기본값 그대로
    try:
        r = urllib.request.urlopen(rq, timeout=40); code, h, b = r.status, r.headers, r.read(6_000_000)
    except urllib.error.HTTPError as e:
        code, h, b = e.code, e.headers, e.read(4000)
    except Exception as e:
        return k, f"연결 실패 {type(e).__name__}: {str(e)[:120]}", b""
    return k, f"{code} · {len(b):,}B · {time.time()-t:.1f}s · CORS={h.get('Access-Control-Allow-Origin')} · {h.get('Content-Type')} · 수정 {h.get('Last-Modified')} · {h.get('Server')} {h.get('cf-mitigated') or ''}", b
with ThreadPoolExecutor(6) as ex: R = {k: (s, b) for k, s, b in ex.map(one, Q.items())}
txt = lambda k: R[k][1].decode("utf-8", "replace")
strip = lambda s: re.sub(r"\s+", " ", re.sub(r"<(script|style)[\s\S]*?</\1>|<[^>]+>", " ", s))
for k in Q: print(f"[{k}] {R[k][0]}")
def show(k, n=700, f=lambda s: s):
    print(f"\n--- {k}\n" + f(txt(k))[:n])
for k in ("eia_robots", "nrc_robots", "motir_robots"): show(k, 900)
show("eia_wpsr_csv", 1500); show("eia_ir", 1500, strip); show("eia_api_nokey", 400); show("customs_nokey", 400); show("gdelt", 300); show("comext_ic", 1600)
show("ngs_repo", 1500)
try:
    P = json.loads(txt("dbnomics"))["providers"]["docs"]; print("\n--- dbnomics", len(P), [p["code"] for p in P if re.search("EIA|Korea|JODI|energy|customs|Eurostat", json.dumps(p), re.I)])
except Exception as e: print("dbnomics", e)
m = strip(txt("motir_nov")); print("\n--- motir", len(m), "공공누리:", [m[max(0, i.start()-80):i.start()+160] for i in re.finditer("공공누리|출처표시|저작권", m)][:4]); i = m.find("20대"); print(m[max(0, i-200):i+1500]); print(re.findall(r'href="([^"]*attach[^"]*)"[^>]*>([^<]{0,80})', txt("motir_nov"))[:8])
g = strip(txt("datago"))
for w in ("이용허락범위", "심의유형", "신청가능 트래픽", "비용부과", "자동승인", "업데이트 주기"):
    j = g.find(w); print(" datago", w, "→", g[j:j+110] if j >= 0 else "없음")
