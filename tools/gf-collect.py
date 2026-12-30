#!/usr/bin/env python3
"""황금신호 정밀화 2차 ① 새 자료 수집(CI 전용 · 읽기 전용 · 수익률은 계산하지 않는다).

기준: docs/2026-12-30-gold-frontier-prereg.md §3·§8. 어느 연구도 연 적 없는 다른 나라 개별 보통주. 받는 방법은 tools/ix-collect.py 그대로, 명단만 바꾼다.
  west  캐나다·독일·프랑스·네덜란드·이탈리아·스페인·스위스·벨기에·핀란드 → 미국 주식 조합의 확인용. 값은 달러로 어림(정해 둔 환율)
  japan 도쿄 → 한국 주식 조합의 확인용. 엔 ×9.5 = 원, 코드 뒤에 .KS를 붙여 한국 규칙으로 읽힌다. 지수는 닛케이(^N225)
미국 거래소에도 상장된 회사는 이름으로 뺀다. 같은 회사가 여러 나라에 있으면 하나만 쓴다.
사용: python tools/gf-collect.py --part west --out /tmp/gf [--few 60]
"""
import argparse
import hashlib
import os
import re
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__))); P = os.path.join(ROOT, "tools/ix-collect.py"); S = open(P).read()
ap = argparse.ArgumentParser(); ap.add_argument("--part", required=True, choices=["west", "japan"]); ap.add_argument("--out", required=True); ap.add_argument("--few", default="0"); ap.add_argument("--top", type=int, default=99999, help="이름 해시 순 앞에서 몇 개"); A = ap.parse_args()
FX = {"USD": 1., "CAD": .75, "EUR": 1.1, "CHF": 1.1, "KRW": 1., "JPY": 9.5}
EX = {"west": ["TOR", "EBS", "PAR", "AMS", "BRU", "HEL", "MCE", "MIL", "GER"], "japan": ["JPX"]}[A.part]      # 앞에 있는 거래소가 먼저(독일 거래소에는 다른 나라 회사가 많아 맨 뒤)
CUT = set("INC INCORPORATED CORP CORPORATION CO COMPANY LTD LIMITED PLC SA AG SE NV SPA OYJ AB ASA KGAA AKTIENGESELLSCHAFT SOCIETE ANONYME HOLDING HOLDINGS GROUP GROUPE GRUPPE THE KABUSHIKI KAISHA CLASS ADR ADS COMMON STOCK SHARES ORDINARY PUBL S A N V P B C D E DE LP LLC KG CIE ET AND".split())
BAD2 = re.compile(r"preferred|vorz|\bvz\b|\brisp|savings share|partizip|participation|certificat|\bgenuss|\betc\b|\betf\b|\bucits\b|income fund|investment corporation|\breit investment|\bsplit\b", re.I)


def norm(n): return "".join(w for w in re.sub(r"[^A-Z0-9 ]+", " ", re.sub(r"[.']", "", n.upper())).split() if w not in CUT)
def h(t): return hashlib.sha1(("gf-2026-12-30|" + t).encode()).hexdigest()


def ok(C, t, n, q):
    if q != "EQUITY" or not n or C.BADNAME.search(n) or BAD2.search(n): return False
    if A.part == "japan": return bool(re.fullmatch(r"\d[0-9A-Z]{3}\.T", t))
    return bool(re.fullmatch(r"[A-Z0-9]+(-[ABCX])?\.TO", t)) if t.endswith(".TO") else bool(re.fullmatch(r"[A-Z0-9-]+\.[A-Z]{1,2}", t))


def start(C, hist):
    """기간·환율·시장 구분. 통화를 모르는 종목은 받지 않는다."""
    import pandas as pd
    C.START, C.D16 = "1999-06-01", "2001-06-01"; C.mkt = lambda t: "KR" if t.endswith((".KS", ".KQ", ".T")) else "US"

    def f(t):
        t = "^N225" if t == "069500.KS" and A.part == "japan" else t; d = hist(t)
        if not isinstance(d, pd.DataFrame): return d
        c = (C.META.get(t) or {}).get("currency"); x = FX.get(c)
        if t[0] != "^" and x is None: return f"통화 {c}"
        if x and x != 1. and t[0] != "^": d = d.copy(); d[["Open", "High", "Low", "Close"]] *= x
        return d
    return f


def jobs(C, watch):
    """명단 → 미국에도 있는 회사·겹친 회사 빼기 → 이름 해시 순."""
    import yfinance as yf
    E = yf.EquityQuery; us = {norm(n) for e in ("NYQ", "NMS", "NGM", "NCM", "ASE") for _, n, q in C.listing(e) if q == "EQUITY" and n}; got, cnt = {}, {}
    for late in (False, True):
        for ex in EX:
            if late and ex != "MIL": continue
            if ex not in LIST: LIST[ex] = C.listing(ex)
            for t, n, q in LIST[ex]:
                if (ex == "MIL" and t[0].isdigit()) != late or not ok(C, t, n, q): continue
                c = cnt.setdefault(ex, [0, 0, 0, 0]); c[0] += 1; k = norm(n)
                if not k: c[3] += 1
                elif k in us: c[1] += 1
                elif k in got: c[2] += 1
                else: got[k] = (t, n)
    print("거래소별 [보통주, 미국에도 있음, 다른 거래소와 겹침, 이름 없음]", cnt, "→", len(got), flush=True)
    for ex in EX:
        for z in C.SECTORS:
            for t in C.pick(E("and", [E("eq", ["exchange", ex]), E("eq", ["sector", z])])): C.SEC[t] = z
    J = sorted(got.values(), key=lambda x: h(x[0])); print(f"이름 해시 순 앞 {A.top}개만" if A.top < len(J) else "명단 전부"); J = J[:A.top]; print("업종 있음", f"{sum(t in C.SEC for t, _ in J) / len(J):.0%}"); return [(t, n, "주식") for t, n in J], {t: "새 종목" for t, _ in J}


def rename(out):
    if A.part == "west": return out
    o = {}
    for t, v in out.items(): k = t + ".KS" if t.endswith(".T") else t; v["t"] = k; o[k] = v
    return o


LIST = {}
a, b = S.index("    L = {\"KR\": [x for e in"), S.index("    NOE = C.M.NO_EARNINGS_TICKERS"); S = S[:a] + "    jobs, role = JOBS(C, watch)\n" + S[b:]
for x, y in [("C.hist = hist; watch =", "C.hist = START(C, hist); hist = C.hist; watch ="), ("for t in sorted((etf | set(C.LEV)) - set(role)): jobs.append(", "for t in []: jobs.append("), ("len(out) < .55 * len(jobs)", "len(out) < .05 * len(jobs)"), ('pickle.dump({"stocks": out,', 'pickle.dump({"stocks": REN(out),')]: assert S.count(x) == 1, x; S = S.replace(x, y)
if __name__ == "__main__": sys.argv = [P, "--out", A.out, "--few", A.few]; exec(compile(S, P, "exec"), {"__name__": "__main__", "__file__": P, "JOBS": jobs, "START": start, "REN": rename})
