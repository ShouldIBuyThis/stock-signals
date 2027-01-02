#!/usr/bin/env python3
"""종목군 재검증 ① 관심종목을 성격별로 나눈다 — 기준은 docs/2027-01-02-종목군-재검증-기준.md에 먼저 적고, 신호 성과는 보지 않는다.

  레버리지 ETF · 일반 ETF · 중소형주 · 성장주 · 우량주 (서로 겹치지 않음) + 고변동성(주식에만 따로 붙는 표시, 겹침)
한 번 정한 분류는 backtest/universe/groups.json에 남기고 바꾸지 않는다. 새로 들어온 종목만 꼬리에 더한다(성과를 본 뒤 옮기지 못하게).

사용: python tools/universe-groups.py --out backtest/universe/groups.json          (새 종목만 채움)
      python tools/universe-groups.py --probe                                      (자료가 받아지는지만 본다)
"""
import argparse, json, os, sys, time
from concurrent.futures import ThreadPoolExecutor

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
import main as M

CAP = {"us": 10e9, "kr": 5e12}      # 이보다 작으면 중소형주 — 미국 100억 달러 · 한국 5조 원
GROW = 15.0                          # 연 매출이 이만큼(%) 넘게 늘었으면 성장주
VOL = 4.0                            # 하루 등락의 표준편차가 이 이상(%)이면 고변동성
FIN = {"금융", "은행·증권·보험"}                # 매출 증가율이 이자율에 좌우되는 금융주는 크기로만 나눈다
OLDLEV = {"CURE": 3, "ETHU": 2, "RXL": 2}    # 관심종목에서 뺀 배수 상품
START = "2024-02-21"                 # 분류 기준일 = 지금까지 3년 검증의 첫날(validation-3y.json). 그 뒤 상장한 종목은 첫 거래일


def one(x):
    import yfinance as yf
    tk, cat = x; kr, o = M.is_kr_ticker(tk), {"t": tk}
    if tk in M.LEVERAGED or tk in OLDLEV:
        return dict(o, g="lev")
    T = yf.Ticker(tk)
    for k in range(3):
        try:
            f = T.fast_info; o["qt"] = f["quoteType"]; o["cap"] = float(f["marketCap"] or 0) or None; o["px"] = float(f["lastPrice"]); break
        except Exception as e:
            o["err"] = f"{type(e).__name__}"; time.sleep(1 + k)
    for k in range(2):
        try:
            h = T.history(start="2023-06-01", auto_adjust=False)["Close"].dropna(); break
        except Exception:
            h = None; time.sleep(1 + k)
    if h is not None and len(h) > 30:
        h.index = h.index.tz_localize(None); a = h[h.index >= START]; o["d0"] = str(a.index[0])[:10]; o["p0"] = round(float(a.iloc[0]), 4)
        r = a.pct_change().dropna() * 100; o["vol"] = round(float(r.std()), 2); o["n"] = len(a)
        if o.get("cap"):
            o["cap0"] = o["cap"] * float(a.iloc[0]) / float(h.iloc[-1])      # 지금 시가총액을 그때 주가로 되돌린 어림값(주식 수 변화는 모름)
    elif o.get("cap"):
        o["cap0"] = o["cap"]                                                       # 막 상장해 일봉이 모자란 종목은 지금 시가총액
    if tk in M.NO_EARNINGS_TICKERS or o.get("qt") == "ETF":
        return dict(o, g="etf")
    for k in range(2):
        try:
            q = T.income_stmt; s = q.loc["Total Revenue"].dropna().sort_index(); o["rev"] = [[str(i)[:10], float(v)] for i, v in s.items()]; break
        except Exception as e:
            o["rerr"] = type(e).__name__; time.sleep(1 + k)
    R = [x for x in o.get("rev") or [] if x[1] > 0]
    # 기준일 무렵에 알 수 있던 해: 기준일 90일 전까지 끝난 회계연도. 그런 해가 두 개 없으면 가장 오래된 두 해
    lim = time.strftime("%Y-%m-%d", time.gmtime(time.mktime(time.strptime(o.get("d0") or START, "%Y-%m-%d")) - 90 * 86400))
    A = [x for x in R if x[0] <= lim]; P = A[-2:] if len(A) >= 2 else R[:2]
    if len(P) == 2:
        o["gr"] = round((P[1][1] / P[0][1] - 1) * 100, 1); o["gy"] = P[1][0]; o["late"] = len(A) < 2
    c = o.get("cap0")
    o["g"] = None if not c else "small" if c < CAP["kr" if kr else "us"] else "grow" if cat not in FIN and (o.get("gr") or 0) >= GROW else "blue"
    return o


def main():
    ap = argparse.ArgumentParser(); ap.add_argument("--out"); ap.add_argument("--probe", action="store_true"); A = ap.parse_args()
    watch = [(t, c) for c, g in M.WATCHLIST.items() for t in g] + [(t, "뺀 종목") for t in sorted(M.RETIRED_TICKERS)]
    old = json.load(open(A.out, encoding="utf-8")) if A.out and os.path.exists(A.out) else {"v": 1, "start": START, "cap": CAP, "grow": GROW, "vol": VOL, "t": {}}
    todo = [x for x in watch if x[0] not in old["t"]]
    with ThreadPoolExecutor(4) as ex:
        rows = list(ex.map(one, todo))
    for o in rows:
        print("G:" + json.dumps({k: v for k, v in o.items() if k != "rev"}, ensure_ascii=False))
        if o.get("g"):
            old["t"][o["t"]] = {"g": o["g"], "hv": 1 if o["g"] not in ("lev", "etf") and (o.get("vol") or 0) >= VOL else 0, "at": time.strftime("%Y-%m-%d"),
                                **{k: o[k] for k in ("d0", "vol", "gr", "gy") if k in o}, **({"cap0": round(o["cap0"] / 1e8) / 10} if o.get("cap0") else {})}
    print("모름", [o["t"] for o in rows if not o.get("g")])
    if A.out and not A.probe:
        os.makedirs(os.path.dirname(A.out), exist_ok=True); json.dump(old, open(A.out, "w", encoding="utf-8"), ensure_ascii=False, separators=(",", ":"))


if __name__ == "__main__":
    main()
