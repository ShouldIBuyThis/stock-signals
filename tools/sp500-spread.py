"""S&P500 상승 확산도(그날 하루) — 첫 화면 뉴스 배너 · 정보 표시만 · 점수·원장과 무관. CI 전용(야후·위키백과).
세 숫자는 서로 다르다:  up = 오른 종목 비율(등락률 > 0) · beat = 지수보다 더 오른(덜 내린) 종목 비율 · sectors_up = 오른 업종 수 / 11
구성 종목: 위키백과 현재 구성(tools/group-breadth-lab.py와 같은 함수) · 업종: S&P 셀렉트 섹터 ETF 11개 · 지수: ^GSPC. 95% 이상 값이 있어야만 낸다.
사용: python tools/sp500-spread.py [--out 파일]"""
import argparse, concurrent.futures as cf, datetime as dt, importlib.util, json, os, time
from zoneinfo import ZoneInfo
import pandas as pd, yfinance as yf

NY = ZoneInfo("America/New_York")
SEC = {"XLK": "기술", "XLF": "금융", "XLV": "헬스케어", "XLY": "경기소비재", "XLC": "커뮤니케이션", "XLI": "산업재", "XLP": "필수소비재", "XLE": "에너지", "XLU": "유틸리티", "XLB": "소재", "XLRE": "부동산"}


def spread():
    sp = importlib.util.spec_from_file_location("gb", os.path.join(os.path.dirname(os.path.abspath(__file__)), "group-breadth-lab.py"))
    gb = importlib.util.module_from_spec(sp); sp.loader.exec_module(gb)
    t = next(x for x in gb.wiki_tables("List of S&P 500 companies") if {"Symbol", "GICS Sector"} <= set(map(str, x.columns)))
    syms = [gb.ysym(x) for x in t["Symbol"]]
    want = syms + list(SEC) + ["^GSPC"]

    def one(k):
        # 야후 일봉은 마감 8시간 뒤에도 최신 행이 비어 있을 때가 있다(2026-12-22: 503개 중 1개만 있음) → 같은 응답의 정규장 확정값(regularMarketPrice)을 그날 종가로 쓴다
        for i in range(2):
            try:
                t = yf.Ticker(k); c = t.history(period="7d", interval="1d", auto_adjust=False)["Close"].dropna(); m = t.history_metadata
                at = m["regularMarketTime"]; at = at.tz_convert(NY) if hasattr(at, "tz_convert") else dt.datetime.fromtimestamp(at, NY)      # yfinance가 Timestamp로 바꿔 주기도 한다
                old = {f"{d:%Y-%m-%d}": float(v) for d, v in c.items() if f"{d:%Y-%m-%d}" < f"{at:%Y-%m-%d}"}
                return k, (f"{at:%Y-%m-%d}", at.strftime("%H:%M"), float(m["regularMarketPrice"]), max(old), old[max(old)])
            except Exception as e: err = type(e).__name__; time.sleep(1.5)
        return k, err
    with cf.ThreadPoolExecutor(8) as ex: q = dict(ex.map(one, want))
    g0 = q["^GSPC"]
    if isinstance(g0, str): raise RuntimeError(f"지수 조회 실패 {g0}")
    day, hm, prev = g0[0], g0[1], g0[3]
    if hm < "13:00" or (day == f"{dt.datetime.now(NY):%Y-%m-%d}" and dt.datetime.now(NY).hour < 16): raise RuntimeError(f"장이 끝나지 않음 {day} {hm}")
    r = pd.Series({k: v[2] / v[4] - 1 for k, v in q.items() if not isinstance(v, str) and v[0] == day and v[3] == prev})      # 지수와 날짜·전 거래일이 같은 것만
    s = r.reindex(syms).dropna(); e = r.reindex(list(SEC)).dropna().sort_values(ascending=False); g = float(r["^GSPC"])
    if len(s) < .95 * len(syms) or len(e) < 11: raise RuntimeError(f"{day} 자료 부족: 종목 {len(s)}/{len(syms)} · 업종 {len(e)}/11")
    pc = lambda x: round(float(x) * 100, 1)
    return {"date": day, "index": round(g * 100, 2), "n": len(s), "members": len(syms), "up": pc((s > 0).mean()), "beat": pc((s > g).mean()),
            "sectors_up": int((e > 0).sum()), "best": [SEC[e.index[0]], round(float(e.iloc[0]) * 100, 2)], "worst": [SEC[e.index[-1]], round(float(e.iloc[-1]) * 100, 2)],
            "sectors": {SEC[k]: round(float(v) * 100, 2) for k, v in e.items()}}


if __name__ == "__main__":
    a = argparse.ArgumentParser(); a.add_argument("--out"); a = a.parse_args()
    d = spread(); print("확산도", json.dumps(d, ensure_ascii=False))
    if a.out: json.dump(d, open(a.out, "w", encoding="utf8"), ensure_ascii=False)
