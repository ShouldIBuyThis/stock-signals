#!/usr/bin/env python3
"""원/달러 환율 자료(표시 전용 — 어떤 산식에도 쓰지 않는다).

출처: 유럽중앙은행 고시환율(하루 한 번, 유로 기준 원 ÷ 유로 기준 달러). 점검용 비교: 미국 연준 H.10.
한 번 적은 날짜의 값은 바꾸지 않는다(뒤에 새 날짜만 붙인다). 받지 못하면 파일을 그대로 두고 1로 끝낸다.
사용: python tools/fx-daily.py --out DIR [--check]
      DIR/fx.json = 최근 80평일(첫 화면) · DIR/fx-hist.json = 2010년부터 전부(과거 가격을 볼 때만 받음)
형식: {"start": 첫 평일, "v": [월~금 순서대로 1달러당 원, 고시가 없던 날은 null]}
"""
import argparse
import csv
import datetime as dt
import io
import json
import os
import re
import sys
import urllib.request
import zipfile

ZIP = "https://www.ecb.europa.eu/stats/eurofxref/eurofxref-hist.zip"; H10 = "https://www.federalreserve.gov/releases/h10/hist/dat00_ko.htm"
UA = {"User-Agent": "Mozilla/5.0 (compatible; fx-reader)"}; START = dt.date(2010, 1, 4); SRC = "유럽중앙은행 고시환율"


def get(u): return urllib.request.urlopen(urllib.request.Request(u, headers=UA), timeout=40).read()


def ecb():
    z = zipfile.ZipFile(io.BytesIO(get(ZIP))); R = list(csv.reader(io.TextIOWrapper(z.open(z.namelist()[0]), "utf-8"))); h = [x.strip() for x in R[0]]; u, k = h.index("USD"), h.index("KRW"); o = {}
    for r in R[1:]:
        try: o[dt.date.fromisoformat(r[0].strip())] = round(float(r[k]) / float(r[u]), 2)
        except ValueError: continue                      # 'N/A' = 고시 없음
    return o


def h10():
    M = {m: i + 1 for i, m in enumerate("JAN FEB MAR APR MAY JUN JUL AUG SEP OCT NOV DEC".split())}; s = get(H10).decode("utf-8", "replace")
    return {dt.date(2000 + int(y), M[m], int(d)): float(v) for d, m, y, v in re.findall(r"<th[^>]*>\s*(\d{1,2})-([A-Z]{3})-(\d{2})\s*</th>\s*<td[^>]*>\s*([\d.]+)\s*</td>", s)}


def week(a, b):
    while a <= b:
        if a.weekday() < 5: yield a
        a += dt.timedelta(1)


def pack(o, a, b): return {"src": SRC, "asof": max(d for d in o if d <= b).isoformat(), "start": a.isoformat(), "v": [o.get(d) for d in week(a, b)]}


def unpack(f):
    if not os.path.exists(f): return {}
    j = json.load(open(f, encoding="utf-8")); a = dt.date.fromisoformat(j["start"]); return {d: v for d, v in zip(week(a, a + dt.timedelta(len(j["v"]) * 2)), j["v"]) if v}


def selftest():
    """평일 배열 ↔ 날짜가 어긋나지 않는지 · 고시 없는 날은 null인지 · 이미 적은 값이 남는지."""
    D = dt.date; o = {D(2026, 12, 23): 1340.5, D(2026, 12, 24): 1341.0, D(2026, 12, 28): 1339.4, D(2026, 12, 30): 1333.4}; j = pack(o, D(2026, 12, 23), D(2026, 12, 30))
    assert j["v"] == [1340.5, 1341.0, None, 1339.4, None, 1333.4] and j["asof"] == "2026-12-30" and j["start"] == "2026-12-23", j
    import tempfile
    with tempfile.TemporaryDirectory() as d:
        f = os.path.join(d, "x.json"); json.dump(j, open(f, "w")); assert unpack(f) == o, unpack(f)
    m = {**{D(2026, 12, 30): 1.0, D(2026, 12, 31): 1330.0}, **o}; assert m[D(2026, 12, 30)] == 1333.4 and m[D(2026, 12, 31)] == 1330.0
    print("환율 도구 자체 점검 통과"); return 0


def main():
    ap = argparse.ArgumentParser(); ap.add_argument("--out", default="."); ap.add_argument("--check", action="store_true"); ap.add_argument("--selftest", action="store_true"); a = ap.parse_args()
    if a.selftest: return selftest()
    os.makedirs(a.out, exist_ok=True); f, g = (os.path.join(a.out, x) for x in ("fx.json", "fx-hist.json")); old = unpack(g)
    try: new = {d: v for d, v in ecb().items() if d >= START}
    except Exception as e: print("환율을 받지 못했어요 — 이전 자료 유지:", type(e).__name__); return 1
    bad = [d for d, v in new.items() if not 700 < v < 2500]
    if bad or len(new) < 3000: print("값이 이상해 저장하지 않아요:", len(new), bad[:3]); return 1
    o = {**new, **old}; b = max(o); days = list(week(START, b)); json.dump(pack(o, START, b), open(g, "w", encoding="utf-8"), ensure_ascii=False, separators=(",", ":")); json.dump(pack(o, days[-80], b), open(f, "w", encoding="utf-8"), ensure_ascii=False, separators=(",", ":"))
    print(f"환율 {len(o)}일 · {START}~{b} · 새 날짜 {len(set(o) - set(old))} · 달라진 값(기록 유지) {sum(old[d] != new[d] for d in old if d in new)} · {os.path.getsize(f)}/{os.path.getsize(g)}바이트 · 마지막 {o[b]}")
    if a.check:
        H = h10(); k = sorted(set(H) & set(o)); e = sorted(abs(o[d] / H[d] - 1) * 100 for d in k); w = max(k, key=lambda d: abs(o[d] / H[d] - 1)); print(f"연준 H.10과 겹친 {len(k)}일: 차이 중앙값 {e[len(e) // 2]:.2f}% · 95% {e[int(len(e) * .95)]:.2f}% · 최대 {e[-1]:.2f}% ({w} {o[w]} vs {H[w]})"); print("최근", [(str(d), o[d], H.get(d)) for d in sorted(o)[-6:]])
    return 0


if __name__ == "__main__": sys.exit(main())
