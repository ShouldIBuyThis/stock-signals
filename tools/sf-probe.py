#!/usr/bin/env python3
"""강한매수 실패 연구 — 자료 확보 시험(읽기 전용 · 수익률은 계산하지 않는다).

무엇을 확인하나: 야후에서 ① 한국·미국 상장 종목 명단 ② 과거 발행주식수(당시 시가총액 계산용)
③ 업종 ④ 과거 실적 발표일을 얼마나 받을 수 있는지. 결과는 로그로만 남긴다.
"""
import time
from concurrent.futures import ThreadPoolExecutor

import yfinance as yf

EQ = yf.EquityQuery


def listing(name, q, cap=99999):
    out, off, total = [], 0, None
    while off < cap:
        try:
            r = yf.screen(q, offset=off, size=250, sortField="ticker", sortAsc=True)
        except Exception as e:
            print(f"  {name} offset {off} 실패: {str(e)[:160]}"); break
        total = r.get("total", total); L = r.get("quotes") or []
        if not L: break
        out += L; off += len(L)
        if total is not None and off >= total: break
        time.sleep(0.3)
    ty = {}
    for x in out: ty[x.get("quoteType")] = ty.get(x.get("quoteType"), 0) + 1
    print(f"{name}: 전체 {total} · 받은 것 {len(out)} · 종류 {ty} · 처음 {[x.get('symbol') for x in out[:5]]} 끝 {[x.get('symbol') for x in out[-5:]]}")
    return [x["symbol"] for x in out if x.get("symbol")]


def one(t):
    o = {"t": t}
    try:
        s = yf.Ticker(t).get_shares_full(start="2010-01-01")
        o["sh"] = None if s is None or not len(s) else (len(s), str(s.index[0])[:10], str(s.index[-1])[:10])
    except Exception as e: o["sh"] = "오류 " + str(e)[:60]
    try:
        i = yf.Ticker(t).info; o["sec"] = i.get("sector"); o["ind"] = i.get("industry"); o["cap"] = i.get("marketCap"); o["n"] = i.get("sharesOutstanding")
    except Exception as e: o["sec"] = "오류 " + str(e)[:60]
    try:
        e = yf.Ticker(t).get_earnings_dates(limit=60); o["er"] = None if e is None else (len(e), str(e.index.min())[:10])
    except Exception as e: o["er"] = "오류 " + str(e)[:60]
    try:
        h = yf.Ticker(t).history(period="max", interval="1d", auto_adjust=False); o["bars"] = (len(h), str(h.index[0])[:10], round(float((h["Stock Splits"] != 0).sum())))
    except Exception as e: o["bars"] = "오류 " + str(e)[:60]
    return o


t0 = time.time()
kr = listing("한국 KSC", EQ("eq", ["exchange", "KSC"])) + listing("한국 KOE", EQ("eq", ["exchange", "KOE"]))
us = [t for x in ("NYQ", "NMS", "NGM", "NCM", "ASE") for t in listing("미국 " + x, EQ("eq", ["exchange", x]))]
print("명단에 걸린 시간", round(time.time() - t0), "초")
pick = lambda L, n: [L[int(i * len(L) / n)] for i in range(n)] if L else []
T = pick(kr, 14) + ["005930.KS", "365340.KQ"] + pick(us, 14) + ["NVDA", "KO"]
t0 = time.time()
with ThreadPoolExecutor(4) as ex:
    for o in ex.map(one, T): print(o)
print("종목 자료", len(T), "개", round(time.time() - t0), "초")
