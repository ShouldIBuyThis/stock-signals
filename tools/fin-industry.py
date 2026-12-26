#!/usr/bin/env python3
"""금융산업·수익성 — 공식 분기 통계를 받아 화면용 요약(backtest/fin_industry.json)을 만든다.

  python tools/fin-industry.py --out backtest/fin_industry.json        # 받아서 저장(값이 그대로면 쓰지 않음)
  python tools/fin-industry.py --print --compare backtest/fin_industry.json   # 저장 없이 지금 파일과 비교만
  python tools/fin-industry.py --selftest                              # 가짜 자료로 계산 검사(외부 요청 없음)

- 출처(모두 키 없음): FDIC BankFind(은행 합계) · 연준 은행 대출 연체·상각률 · 미국 인구조사국 분기 서비스업 조사(QSS).
- robots.txt를 먼저 읽고 막힌 경로는 부르지 않는다. 거절되면 다시 부르지 않고 이전 파일을 그대로 둔다.
- 표시 자료다(원장 아님). 테마 점수·순위·신호 산식에는 쓰지 않는다. 값이 없으면 null로 두고 채우지 않는다.
- 세 출처에 모두 있는 가장 최근 분기를 기준 분기로 쓴다(한 곳만 먼저 나온 분기는 기다린다).
- 계산할 때 틀리기 쉬운 곳
  · FDIC 손익은 그해 누계다. 누계끼리 빼면 합병된 은행의 이익이 사라져 분기 전용 항목(이름 끝 Q)을 쓴다.
  · 간편 자본규제(CBLR) 은행은 위험가중자산을 신고하지 않는다. 자본비율은 신고한 은행만 분자·분모를 합한다.
"""
import argparse
import csv
import datetime as dt
import io
import json
import os
import re
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
import urllib.robotparser
import xml.etree.ElementTree as ET
import zipfile

KEEP = 24                                   # 화면이 쓰는 분기 수(6년)
UA = "research-client/1.0"
FDIC = "https://api.fdic.gov/banks/financials"
FED = "https://www.federalreserve.gov/releases/chgdel/data/FRB_CHGDEL_xml.zip"
QSS = "https://www.census.gov/econ_getzippedfile/?programCode=QSS"
SUMS = ["ASSET", "EQTOT", "ERNAST", "NCLNLS", "LNLSGR", "LNCRCD", "NETINCQ", "NIMQ", "NONIIQ", "NONIXQ", "NTLNLSQ", "IGLTRDQ"]
FED_S = {"carddel": "STFBQDCC%STFBAILCC_XEOP_MA.Q", "cardco": "STFBQCCC%STFBAILCC_MA.Q"}
QSS_S = {"5223T": "pay", "5222T": "lend", "5231T": "broker", "5239T": "asset", "52321T": "exch", "5241T": "ins", "5242T": "insag"}
QSS_X = {"5112T": "soft", "518T": "host", "5415T": "itsvc", "5418T": "ad", "5417T": "rnd", "62A": "health", "2211T": "elec", "5311T": "lease"}      # 같은 파일에서 더 꺼내는 업종 매출 — '테마별 경제 환경'(tools/theme-env.py) 전용
KEYS = ["roe", "roa", "nim", "eff", "npl", "nco", "cet1", "trade", "cardloan", "bis", "croe", "carddel", "cardco"] + list(QSS_S.values())
RANGE = {"roe": (-40, 40), "roa": (-4, 4), "nim": (.5, 8), "eff": (30, 110), "npl": (0, 12), "nco": (0, 8), "cet1": (4, 30), "bis": (6, 35), "carddel": (0, 15), "cardco": (0, 20)}
_rb = {}


class Refused(Exception):
    pass


def http(url, params=None, timeout=90):
    if params:
        url += "?" + urllib.parse.urlencode(params)
    h = urllib.parse.urlsplit(url)
    base = f"{h.scheme}://{h.netloc}"
    if base not in _rb:
        rp = urllib.robotparser.RobotFileParser()
        try:
            with urllib.request.urlopen(urllib.request.Request(base + "/robots.txt", headers={"User-Agent": UA}), timeout=30) as r:
                t = r.read().decode("utf-8", "replace")
            if "<html" in t[:600].lower():
                rp.allow_all = True         # 규칙 파일이 없어 안내 쪽지가 온 경우
            else:
                rp.parse(t.splitlines())
        except urllib.error.HTTPError as e:
            if e.code in (401, 403) or e.code >= 500:
                rp.disallow_all = True
            else:
                rp.allow_all = True
        _rb[base] = rp
    if not _rb[base].can_fetch(UA, url):
        raise Refused("robots " + base)
    with urllib.request.urlopen(urllib.request.Request(url, headers={"User-Agent": UA, "Accept": "*/*"}), timeout=timeout) as r:
        b = r.read()
    time.sleep(.4)
    return b


def qname(d):
    return f"{d[:4]}Q{int(d[4:6]) // 3}"


def prev(q, n=1):
    i = int(q[:4]) * 4 + int(q[5:]) - 1 - n
    return f"{i // 4}Q{i % 4 + 1}"


def div(a, b, m):
    return None if a is None or not b else round(a / b * m, 3)


# ── FDIC ────────────────────────────────────────────────
def fdic_rows(flt, start):
    def agg(f, fields):
        j = json.loads(http(FDIC, {"filters": f + f"REPDTE:[{start} TO 20991231]", "agg_by": "REPDTE", "agg_sum_fields": ",".join(fields), "agg_limit": "400", "limit": "0"}))
        return {str(x["REPDTE"]): x for x in (d.get("data", d) for d in j.get("data", []))}
    rows = {}
    for i in range(0, len(SUMS), 9):
        for k, x in agg(flt, SUMS[i:i + 9]).items():
            rows.setdefault(k, {}).update(x)
    for k, x in agg(flt + "RWAJT:[1 TO *] AND ", ["RBCT1C", "RWAJT", "RBC"]).items():
        if k in rows:
            rows[k].update(c1=x.get("sum_RBCT1C"), rw=x.get("sum_RWAJT"), tc=x.get("sum_RBC"))
    return rows


def ratios(rows):
    """분기 손익은 1년 기준(×4), 분모는 앞 분기 말과 이번 분기 말의 평균. 앞 분기가 없으면 null."""
    Q = {qname(k): v for k, v in rows.items()}
    out = {}
    for q, d in Q.items():
        p = Q.get(prev(q), {})
        g = lambda f: d.get("sum_" + f)

        def avg(f):
            a, b = g(f), p.get("sum_" + f)
            return None if a is None or b is None else (a + b) / 2
        inc = None if g("NIMQ") is None or g("NONIIQ") is None else g("NIMQ") + g("NONIIQ")
        out[q] = dict(n=d.get("count"), roe=div(g("NETINCQ"), avg("EQTOT"), 400), roa=div(g("NETINCQ"), avg("ASSET"), 400), nim=div(g("NIMQ"), avg("ERNAST"), 400),
                      eff=div(g("NONIXQ"), inc, 100), npl=div(g("NCLNLS"), g("LNLSGR"), 100), nco=div(g("NTLNLSQ"), avg("LNLSGR"), 400),
                      cet1=div(d.get("c1"), d.get("rw"), 100), bis=div(d.get("tc"), d.get("rw"), 100), trade=div(g("IGLTRDQ"), 1e6, 1), tra=div(g("IGLTRDQ"), g("ASSET"), 400), cardloan=div(g("LNCRCD"), 1e6, 1))
    return out


def whole(R):
    """은행 보고서가 덜 모인 분기는 뺀다 — 앞 분기보다 은행 수가 5% 넘게 적으면 아직 다 안 들어온 것으로 본다."""
    q = max(R)
    p = R.get(prev(q))
    if p and (R[q]["n"] or 0) < p["n"] * .95:
        print(f"  {q}: 은행 {R[q]['n']}곳(앞 분기 {p['n']}곳) — 아직 덜 모여 쓰지 않음")
        R = {k: v for k, v in R.items() if k != q}
    return R


# ── 연준 · 인구조사국 ─────────────────────────────────────
def fed_series(blob):
    want = {v: k for k, v in FED_S.items()}
    out = {}
    z = zipfile.ZipFile(io.BytesIO(blob))
    for _, e in ET.iterparse(z.open("CHGDEL_data.xml")):
        if e.tag.endswith("}Series"):
            k = want.get(e.get("SERIES_NAME"))
            if k:
                out[k] = {}
                for x in e:
                    if x.tag.endswith("}Obs") and x.get("OBS_VALUE") not in (None, "ND", "NA", ""):
                        t = x.get("TIME_PERIOD")
                        out[k][f"{t[:4]}Q{int(t[5:7]) // 3}"] = float(x.get("OBS_VALUE"))
            e.clear()
    return out


def qss_series(blob, names=QSS_S):
    """분기 매출(QREV) · 계절조정 전 · 십억 달러. 비공개·미집계 표시는 null."""
    L = zipfile.ZipFile(io.BytesIO(blob)).read("QSS-mf.csv").decode("utf-8", "replace").splitlines()
    sec, T, rows, hdr = "", {}, [], None
    for r in csv.reader(L):
        if sec == "DATA":
            if hdr is None:
                hdr = r
            elif len(r) == len(hdr):
                rows.append(dict(zip(hdr, r)))
        elif len([x for x in r if x]) == 1 and re.fullmatch(r"[A-Z][A-Z /-]+", r[0]):
            sec = r[0]
            T[sec] = []
        elif r and sec:
            T[sec].append(r)
    cat = {r[0]: names[r[1]] for r in T["CATEGORIES"] if len(r) > 2 and r[0].isdigit() and r[1] in names}
    typ = {r[0] for r in T["DATA TYPES"] if len(r) > 1 and r[1] == "QREV"}
    per = {r[0]: r[1] for r in T["TIME PERIODS"] if len(r) > 1 and r[0].isdigit()}
    out = {k: {} for k in cat.values()}
    for r in rows:
        if r["cat_idx"] in cat and r["dt_idx"] in typ and r["is_adj"] == "0" and r["et_idx"] == "0":
            m = re.fullmatch(r"Q([1-4])\D?(\d{4})", per[r["per_idx"]])
            if m:
                v = r["val"].replace(",", "")
                out[cat[r["cat_idx"]]][f"{m[2]}Q{m[1]}"] = float(v) / 1000 if re.fullmatch(r"\d+(\.\d+)?", v) else None
    return out


# ── 합치기 · 검사 ───────────────────────────────────────
def build(allr, cardr, fed, qss, today, more=None):
    S = {k: {q: v[k] for q, v in allr.items()} for k in ("roe", "roa", "nim", "eff", "npl", "nco", "cet1", "bis", "trade", "cardloan")}
    S["croe"] = {q: v["roe"] for q, v in cardr.items()}
    S.update(fed)
    S.update(qss)
    lack = [k for k in KEYS if not S.get(k)]
    if lack:
        raise ValueError("항목 없음 " + ",".join(lack))
    last = lambda k: max(q for q, v in S[k].items() if v is not None)
    asof = min(last(k) for k in ("roe", "croe", "carddel", "cardco", "ins", "broker", "pay"))
    qs = [prev(asof, i) for i in range(KEEP - 1, -1, -1)]
    s = {k: [[q, S[k].get(q)] for q in qs] for k in KEYS}
    for k, (a, b) in RANGE.items():
        for q, v in s[k]:
            if v is not None and not a <= v <= b:
                raise ValueError(f"{k} {q} 값이 범위를 벗어남 {v}")
    for k in ("roe", "nim", "nco", "cet1", "bis", "carddel", "ins"):
        if sum(v is None for _, v in s[k]) > 2:
            raise ValueError(k + " 빈 분기가 많음")
    M = dict(more or {}, tra={q: v.get("tra") for q, v in allr.items()})
    x = {k: [[q, v.get(q)] for q in qs] for k, v in M.items() if any(v.get(q) is not None for q in qs)}      # 없어도 되는 값 — 비어 있으면 빼기만 한다
    return {"meta": {"asof": asof, "banks": allr[asof]["n"], "cards": cardr[asof]["n"], "collected": today}, "s": s, "x": x}


def collect(today):
    start = f"{int(today[:4]) - KEEP // 4 - 2}0101"
    allr, cardr = whole(ratios(fdic_rows("", start))), ratios(fdic_rows("SPECGRP:3 AND ", start))
    print("  FDIC", max(allr), "은행", allr[max(allr)]["n"], "카드 전문", cardr[max(cardr)]["n"])
    fed = fed_series(http(FED))
    print("  연준", {k: max(v) for k, v in fed.items()})
    blob = http(QSS)
    qss, more = qss_series(blob), qss_series(blob, QSS_X)
    print("  인구조사국", {k: max(q for q, x in v.items() if x is not None) for k, v in qss.items()})
    return build(allr, cardr, fed, qss, today, more)


def compare(new, old):
    bad = 0
    for k in KEYS:
        a, b = dict(map(tuple, new["s"][k])), dict(map(tuple, old["s"].get(k, [])))
        both = [q for q in a if q in b]
        d = [(q, b[q], a[q]) for q in both if (a[q] is None) != (b[q] is None) or a[q] is not None and abs(a[q] - b[q]) > .0015]
        bad += len(d)
        print(f"  {k:9}{len(both)}분기 비교 · 다름 {len(d)} {d[:3]} · 최신 {new['s'][k][-1]}")
    print("기준 분기", old["meta"]["asof"], "→", new["meta"]["asof"], "· 다른 값", bad)
    return bad


def selftest():
    rows = {}
    for i, d in enumerate(("20250331", "20250630", "20250930")):
        rows[d] = {"count": 100, **{"sum_" + f: 1000.0 for f in SUMS}, "sum_NETINCQ": 25 + i, "sum_NIMQ": 60, "sum_NONIIQ": 40, "sum_NONIXQ": 55, "sum_EQTOT": 900 + 100 * i, "c1": 13, "tc": 15, "rw": 100}
    R = ratios(rows)
    assert R["2025Q1"]["roe"] is None and R["2025Q2"]["roe"] == round(26 / 950 * 400, 3) and R["2025Q3"]["eff"] == 55.0
    assert R["2025Q3"]["cet1"] == 13.0 and R["2025Q3"]["bis"] == 15.0
    assert prev("2025Q1") == "2024Q4" and prev("2025Q3", 23) == "2019Q4" and qname("20251231") == "2025Q4"
    R["2025Q3"]["n"] = 90
    assert max(whole(R)) == "2025Q2"
    qs = [prev("2025Q3", i) for i in range(30)]
    base = {q: dict(n=100, roe=12., roa=1.2, nim=3.3, eff=56., npl=.9, nco=.6, cet1=14., bis=15., trade=10., cardloan=1000.) for q in qs}
    fed = {k: {q: 3. for q in qs} for k in FED_S}
    sales = {k: {q: 50. for q in qs[1:]} for k in QSS_S.values()}
    d = build(base, base, fed, sales, "2025-12-25")
    assert d["meta"]["asof"] == "2025Q2" and all(len(v) == KEEP and v[-1][0] == "2025Q2" for v in d["s"].values()), "한 곳만 먼저 나온 분기는 기다린다"
    try:
        build({**base, "2025Q2": {**base["2025Q2"], "roe": 99.}}, base, fed, sales, "2025-12-25")
        raise SystemExit("범위 검사 실패")
    except ValueError:
        pass
    print("자체 시험 통과")


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--out")
    ap.add_argument("--compare")
    ap.add_argument("--print", action="store_true")
    ap.add_argument("--selftest", action="store_true")
    a = ap.parse_args()
    if a.selftest:
        return selftest()
    try:
        d = collect(dt.datetime.now(dt.timezone.utc).strftime("%Y-%m-%d"))
    except Exception as e:
        print(f"::warning::금융산업 자료를 받지 못해 이전 파일을 그대로 둠 — {type(e).__name__} {str(e)[:160]}")
        return sys.exit(1) if a.print else None
    if a.compare:
        compare(d, json.load(open(a.compare, encoding="utf-8")))
    if a.out:
        old = json.load(open(a.out, encoding="utf-8")) if os.path.exists(a.out) else None
        if old and old["meta"]["asof"] > d["meta"]["asof"]:
            print("지금 파일이 더 최신 — 쓰지 않음")
        elif old and old["s"] == d["s"] and old.get("x") == d["x"]:
            print("바뀐 값 없음 — 쓰지 않음")
        else:
            with open(a.out, "w", encoding="utf-8") as f:
                json.dump(d, f, ensure_ascii=False, separators=(",", ":"))
            print("저장", a.out, os.path.getsize(a.out), "바이트", d["meta"])


if __name__ == "__main__":
    main()
