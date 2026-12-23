"""S&P500 상승 확산도(그날 하루) — 뉴스 배너 시안용 · 정보 표시만 · 점수·원장과 무관. CI 전용(야후·위키백과).
세 숫자는 서로 다르다:  up = 오른 종목 비율(등락률 > 0) · beat = 지수보다 더 오른(덜 내린) 종목 비율 · sectors_up = 오른 업종 수 / 11
구성 종목: 위키백과 현재 구성(tools/group-breadth-lab.py와 같은 함수) · 업종: S&P 셀렉트 섹터 ETF 11개 · 지수: ^GSPC. 95% 이상 값이 있어야만 낸다.
사용: python tools/sp500-spread.py [--out 파일]"""
import argparse, importlib.util, json, os
import pandas as pd, yfinance as yf

SEC = {"XLK": "기술", "XLF": "금융", "XLV": "헬스케어", "XLY": "경기소비재", "XLC": "커뮤니케이션", "XLI": "산업재", "XLP": "필수소비재", "XLE": "에너지", "XLU": "유틸리티", "XLB": "소재", "XLRE": "부동산"}


def spread():
    sp = importlib.util.spec_from_file_location("gb", os.path.join(os.path.dirname(os.path.abspath(__file__)), "group-breadth-lab.py"))
    gb = importlib.util.module_from_spec(sp); sp.loader.exec_module(gb)
    t = next(x for x in gb.wiki_tables("List of S&P 500 companies") if {"Symbol", "GICS Sector"} <= set(map(str, x.columns)))
    syms = [gb.ysym(x) for x in t["Symbol"]]
    close = yf.download(syms + list(SEC) + ["^GSPC"], period="10d", interval="1d", auto_adjust=False, progress=False, threads=True)["Close"]
    ix = close["^GSPC"].dropna(); day, prev = ix.index[-1], ix.index[-2]
    r = close.loc[day] / close.loc[prev] - 1
    s = r[syms].dropna(); e = r[list(SEC)].dropna().sort_values(ascending=False); g = float(r["^GSPC"])
    if len(s) < .95 * len(syms) or len(e) < 11: raise RuntimeError(f"{day:%Y-%m-%d} 자료 부족: 종목 {len(s)}/{len(syms)} · 업종 {len(e)}/11")
    pc = lambda x: round(float(x) * 100, 1)
    return {"date": f"{day:%Y-%m-%d}", "index": round(g * 100, 2), "n": len(s), "members": len(syms), "up": pc((s > 0).mean()), "beat": pc((s > g).mean()),
            "sectors_up": int((e > 0).sum()), "best": [SEC[e.index[0]], round(float(e.iloc[0]) * 100, 2)], "worst": [SEC[e.index[-1]], round(float(e.iloc[-1]) * 100, 2)],
            "sectors": {SEC[k]: round(float(v) * 100, 2) for k, v in e.items()}}


if __name__ == "__main__":
    a = argparse.ArgumentParser(); a.add_argument("--out"); a = a.parse_args()
    d = spread(); print("확산도", json.dumps(d, ensure_ascii=False))
    if a.out: json.dump(d, open(a.out, "w", encoding="utf8"), ensure_ascii=False)
