#!/usr/bin/env python3
"""시장 폭 비교 연구 — 대표 지수의 '그날 실제 구성 종목'과 날마다의 20일선 위 비율(CI 전용 · 읽기 전용 · 신호 수익률은 계산하지 않는다).

구성 종목: 영어 위키백과의 옛 판(분기마다 한 장 · 판 번호와 시각을 남긴다). 어느 날의 비율이든 '그날 이전에 저장된 마지막 판'만 쓴다 → 미래 구성 종목이 섞이지 않는다.
가격: 야후 일봉(배당·분할 조정). 상장폐지돼 가격이 없는 종목은 비우고, 그날 몇 종목으로 셌는지(받은 비율)를 같이 적는다.
사용: python tools/mb-members.py <폴더> [--from 2016-12-01] [--probe]
"""
import argparse, json, os, re, sys, time
import requests

UA = {"User-Agent": "stock-signals-research/1.0 (GitHub Actions; research use)"}
API = "https://{}.wikipedia.org/w/api.php"


def rev(lang, title, day, pause=7):
    """그날 이전 마지막 판. 429면 서버가 말한 시간만큼 쉬고, 다섯 번 막히면 멈춘다."""
    P = {"action": "query", "prop": "revisions", "titles": title, "rvlimit": 1, "rvstart": day + "T00:00:00Z", "rvdir": "older", "rvprop": "ids|timestamp|content", "rvslots": "main", "format": "json", "formatversion": 2, "redirects": 1, "maxlag": 5}
    for k in range(5):
        time.sleep(pause); r = requests.get(API.format(lang), headers=UA, timeout=60, params=P)
        if r.status_code == 429 or (r.ok and (r.json().get("error") or {}).get("code") == "maxlag"):
            w = min(180, int(re.sub(r"\D", "", r.headers.get("Retry-After", "")) or 0) or 30 * (k + 1)); print("  쉼", w, "초", title, day, flush=True); time.sleep(w); continue
        r.raise_for_status(); p = r.json()["query"]["pages"][0]
        if "revisions" not in p: return None
        v = p["revisions"][0]; return v["revid"], v["timestamp"][:10], v["slots"]["main"]["content"]
    sys.exit("위키백과가 계속 쉬라고 함 — 멈춤")


TK = r"([A-Z][A-Z0-9.\-]{0,6})"
SYM = re.compile(r"\{\{\s*(?:New York Stock Exchange|NASDAQ|Nasdaq|NyseSymbol|NasdaqSymbol|NYSE|BZX link|BATS|Cboe[^|}]*|NYSE American|nasdaq)\s*\|\s*" + TK + r"\s*[|}]", re.I)
SEC = ["Communication Services", "Telecommunication", "Consumer Discretionary", "Consumer Staples", "Energy", "Financials", "Health Care", "Industrials", "Information Technology", "Materials", "Real Estate", "Utilities"]


def spx(w):
    """S&P 500 표 → {기호: 업종}"""
    a = re.split(r"==\s*(?:Selected changes|Recent changes|Changes|Recent and announced)", w)[0]; o = {}
    for row in re.split(r"\n\|-", a):
        m = SYM.search(row)
        if not m: continue
        s = next((x for x in SEC if re.search(r"\|\s*(?:\[\[)?" + x, row)), None); o[m.group(1).upper().replace(".", "-")] = "Communication Services" if s and s.startswith("Telecom") else s
    return o


def ndx(w):
    """나스닥100 구성 절 → {기호: None}. 판마다 모양이 달라 세 가지로 읽고, 95~112개일 때만 쓴다."""
    i = re.search(r"==\s*(?:Current )?[Cc]omponents\s*==", w)
    if not i: return {}
    a = w[i.end():]; a = a[:(re.search(r"\n==[^=]", a) or re.search(r"\Z", a)).start()]; best = {}
    rows = [x for x in re.split(r"\n\|-", a)]
    for f in (lambda: SYM.findall(a), lambda: re.findall(r"\(" + TK + r"\)\s*$", a, re.M),
              lambda: [m.group(1) for x in rows for m in [re.search(r"\|\|\s*" + TK + r"\s*(?:\|\||$)", x, re.M)] if m],
              lambda: [m.group(1) for x in rows for m in [re.search(r"\n\|\s*" + TK + r"\s*(?:\|\||\n|$)", "\n" + x)] if m]):
        o = {t.upper().replace(".", "-"): None for t in f()}
        if 95 <= len(o) <= 112 and abs(len(o) - 102) < abs((len(best) or 0) - 102): best = o
    return best


def quarters(a, b):
    y, m = int(a[:4]), int(a[5:7]); o = []
    while True:
        d = f"{y}-{m:02d}-01"
        if d > b: return o
        o.append(d); m += 1
        if m > 12: y, m = y + 1, 1


def main():
    ap = argparse.ArgumentParser(); ap.add_argument("out"); ap.add_argument("--from", dest="a", default="2016-12-01"); ap.add_argument("--to", dest="b", default="2027-01-01"); ap.add_argument("--probe", action="store_true"); ap.add_argument("--step", type=int, default=3); A = ap.parse_args()
    os.makedirs(A.out, exist_ok=True); D = quarters(A.a, A.b)[::A.step]; M = {"SPX": [], "NDX": []}
    for d in D:                                                            # 지수 정기 변경(3·6·9·12월 셋째 금요일)이 반영된 뒤의 판을 잡도록 분기 초하루
        for k, title, f in (("SPX", "List of S&P 500 companies", spx), ("NDX", "Nasdaq-100", ndx)):
            r = rev("en", title, d); o = f(r[2]) if r else {}; ok = (495 <= len(o) <= 510) if k == "SPX" else len(o) > 0
            if not ok and r and k == "NDX": i = r[2].find("omponents=="); print("   못 읽음", d, r[0], repr(r[2][i:i + 420]))
            print(k, d, r and r[:2], len(o), "업종 없음", sum(v is None for v in o.values()) if k == "SPX" else "", "" if ok else "← 안 씀", flush=True)
            if ok: M[k].append({"day": d, "rev": r[0], "ts": r[1], "m": o})
    json.dump(M, open(os.path.join(A.out, "members.json"), "w")); print("판", {k: len(v) for k, v in M.items()}, "종목 합집합", {k: len({t for x in v for t in x["m"]}) for k, v in M.items()})
    for title in ("코스피 200", "코스피200", "한국종합주가지수", "코스닥 150"):      # 한국은 과거 시점 목록이 있는지만 본다
        r = rev("ko", title, "2026-12-31"); print("KO", title, r and (r[0], r[1], len(r[2]), "6자리 코드", len(set(re.findall(r"(?<!\d)\d{6}(?!\d)", r[2]))), "링크", r[2].count("[[")), flush=True)
    if A.probe: return
    import pandas as pd, yfinance as yf
    U = sorted({t for v in M.values() for x in v for t in x["m"]}); C = []
    for i in range(0, len(U), 60):
        for k in range(3):
            try: z = yf.download(U[i:i + 60], start="2016-10-01", progress=False, auto_adjust=True, threads=4)["Close"]; break
            except Exception as e: print("  다시", i, type(e).__name__); time.sleep(20)
        C.append(z); time.sleep(2)
    P = pd.concat(C, axis=1); P = P.loc[:, ~P.columns.duplicated()].dropna(how="all", axis=1); P.index = [str(x)[:10] for x in P.index]; G = P.rolling(20, min_periods=20).mean()
    P = P.round(4); P.to_csv(os.path.join(A.out, "close.csv.gz"), compression="gzip"); print("가격", P.shape, "없는 종목", len(U) - P.shape[1], [t for t in U if t not in P.columns][:60])
    B = {}
    for k, v in M.items():
        o = {}; days = [d for d in P.index if d >= v[0]["day"]]
        for d in days:
            x = [q for q in v if q["ts"] <= d and q["day"] <= d][-1]["m"]; T = [t for t in x if t in P.columns and pd.notna(P.at[d, t]) and pd.notna(G.at[d, t])]; up = [t for t in T if P.at[d, t] > G.at[d, t]]; r = [len(x), len(T), len(up)]
            if k == "SPX":
                s = {}; [s.setdefault(x[t], [0, 0]) for t in T if x[t]]
                for t in T:
                    if x[t]: s[x[t]][0] += 1; s[x[t]][1] += P.at[d, t] > G.at[d, t]
                z = [b / a for a, b in s.values() if a >= 5]; r.append(round(100 * sum(z) / len(z), 2) if z else None)     # 업종 11개를 똑같은 무게로
            o[d] = r
        B[k] = o
        for y in range(2017, 2027): q = [a for d, a in o.items() if d[:4] == str(y)]; print(k, y, len(q), "가격 있는 비율", round(100 * sum(a[1] for a in q) / max(1, sum(a[0] for a in q)), 1), "30 미만 날", sum(100 * a[2] / max(1, a[1]) < 30 for a in q))
    json.dump(B, open(os.path.join(A.out, "breadth.json"), "w"), separators=(",", ":"), default=int)


if __name__ == "__main__":
    main()
