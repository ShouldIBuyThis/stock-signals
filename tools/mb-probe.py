#!/usr/bin/env python3
"""시장 폭 비교 연구 — 자료 확인(CI 전용 · 읽기 전용 · 수익률은 계산하지 않는다).

지수 구성 종목의 '그날 공개돼 있던 목록'을 위키백과 옛 판(API · 판 번호와 시각이 남는다)으로 얻을 수 있는지, 야후에 그 종목들의 일봉이 남아 있는지만 본다.
사용: python tools/mb-probe.py
"""
import re, time
import requests, yfinance as yf

UA = {"User-Agent": "stock-signals-research/1.0 (GitHub Actions; research use)"}


def rev(lang, title, day):
    r = requests.get(f"https://{lang}.wikipedia.org/w/api.php", headers=UA, timeout=60, params={"action": "query", "prop": "revisions", "titles": title, "rvlimit": 1, "rvstart": day + "T00:00:00Z", "rvdir": "older",
                     "rvprop": "ids|timestamp|content", "rvslots": "main", "format": "json", "formatversion": 2, "redirects": 1})
    r.raise_for_status(); p = r.json()["query"]["pages"][0]
    if "revisions" not in p: return None, None, ""
    v = p["revisions"][0]; return v["revid"], v["timestamp"], v["slots"]["main"]["content"]


SYM = re.compile(r"\{\{\s*(?:New York Stock Exchange|NASDAQ|Nasdaq|NyseSymbol|NasdaqSymbol|NYSE|BZX link|BATS|Cboe[^|}]*|NYSE American)\s*\|\s*([A-Z][A-Z0-9.\-]{0,6})\s*[|}]", re.I)


def main():
    for day in ("2017-01-03", "2020-01-03", "2022-07-01", "2024-02-26", "2026-08-10", "2026-12-31"):
        i, t, w = rev("en", "List of S&P 500 companies", day); a = w.split("Selected changes")[0] if "Selected changes" in w else w.split("== Changes")[0]
        s = [x.upper() for x in SYM.findall(a)]; print("SP500", day, i, t, len(w), "기호", len(s), len(set(s)), s[:3], s[-2:]); time.sleep(1)
        if day in ("2017-01-03", "2026-12-31"): k = a.find("MMM"); print(repr(a[max(0, k - 120):k + 330]))
    for title in ("Nasdaq-100", "NASDAQ-100", "List of NASDAQ-100 companies"):
        for day in ("2017-01-03", "2020-01-03", "2022-07-01", "2024-02-26", "2026-12-31"):
            i, t, w = rev("en", title, day); k = max(w.find("== Components"), w.find("==Components"), w.find("== Current components")); print("NDX", title, day, i, t, len(w), "구성 절", k, repr(w[k:k + 260]) if k > 0 else ""); time.sleep(1)
    for title in ("코스피 200", "코스피200", "KOSPI 200", "한국종합주가지수", "코스닥 150"):
        i, t, w = rev("ko", title, "2026-12-31"); print("KO", title, i, t, len(w), "6자리 코드", len(set(re.findall(r"(?<!\d)\d{6}(?!\d)", w))), "링크", len(re.findall(r"\[\[", w)), repr(w[:200])); time.sleep(1)
        if w and len(re.findall(r"\[\[", w)) > 100:
            for day in ("2017-01-03", "2020-01-03", "2022-07-01", "2024-02-26"): i, t, x = rev("ko", title, day); print("   ", day, i, t, len(x), len(re.findall(r"\[\[", x))); time.sleep(1)
    i, t, w = rev("en", "KOSPI", "2026-12-31"); print("EN KOSPI", i, t, len(w), len(re.findall(r"\b\d{6}\b", w)))
    d = yf.download("AAPL ATVI TWTR SIVB FRC META FB CERN XLNX 005930.KS".split(), start="2017-01-01", end="2017-02-01", progress=False, auto_adjust=True)["Close"]; print(d.notna().sum().to_dict())


main()
