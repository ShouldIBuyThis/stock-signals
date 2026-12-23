"""S&P500 상승 확산도(그날 하루) — 첫 화면 뉴스 배너 · 정보 표시만 · 점수·원장과 무관. CI 전용(야후·위키백과).
세 숫자는 서로 다르다:  up = 오른 종목 비율(등락률 > 0) · beat = 지수보다 더 오른(덜 내린) 종목 비율 · sectors_up = 오른 업종 수 / 11
구성 종목: 위키백과 현재 구성(tools/group-breadth-lab.py와 같은 함수) · 업종: S&P 셀렉트 섹터 ETF 11개 · 지수: S&P500. 95% 이상 값이 있어야만 낸다.
사용: python tools/sp500-spread.py --session 2026-12-22 [--out 파일]  (session = 이미 마감한 미국 거래일)"""
import argparse, concurrent.futures as cf, datetime as dt, importlib.util, json, os, time
from zoneinfo import ZoneInfo
import pandas as pd, yfinance as yf

NY = ZoneInfo("America/New_York")
IDX = ("^GSPC", "^SPX")      # 같은 S&P500 지수의 두 기호. 야후가 ^GSPC만 하루 늦게 줄 때가 있다(2026-12-23 실측: ^GSPC 12-21 · ^SPX 12-22 종가 7318.07)
SEC = {"XLK": "기술", "XLF": "금융", "XLV": "헬스케어", "XLY": "경기소비재", "XLC": "커뮤니케이션", "XLI": "산업재", "XLP": "필수소비재", "XLE": "에너지", "XLU": "유틸리티", "XLB": "소재", "XLRE": "부동산"}


def spread(session):
    sp = importlib.util.spec_from_file_location("gb", os.path.join(os.path.dirname(os.path.abspath(__file__)), "group-breadth-lab.py"))
    gb = importlib.util.module_from_spec(sp); sp.loader.exec_module(gb)
    t = next(x for x in gb.wiki_tables("List of S&P 500 companies") if {"Symbol", "GICS Sector"} <= set(map(str, x.columns)))
    syms = [gb.ysym(x) for x in t["Symbol"]]
    want = syms + list(SEC) + list(IDX)

    def one(k):
        # 야후는 같은 시각에도 하루 늦은 응답을 섞어 준다 → 아래에서 늦은 것만 다시 묻는다.
        # 일봉 최신 행은 마감 8시간 뒤에도 비어 있을 때가 있다(12-22: 503개 중 1개만 있음) → 정규장 확정값(regularMarketPrice)을 먼저 쓰고, 그 날짜가 늦으면 일봉의 그날 종가를 쓴다
        try:
            t = yf.Ticker(k); c = t.history(period="7d", interval="1d", auto_adjust=False)["Close"].dropna(); m = t.history_metadata
            at = m["regularMarketTime"]; at = at.tz_convert(NY) if hasattr(at, "tz_convert") else dt.datetime.fromtimestamp(at, NY)      # yfinance가 Timestamp로 바꿔 주기도 한다
            c = {f"{d:%Y-%m-%d}": float(v) for d, v in c.items()}; old = {d: v for d, v in c.items() if d < session}
            v = float(m["regularMarketPrice"]) if f"{at:%Y-%m-%d}" == session and f"{at:%H:%M}" >= "13:00" else c.get(session)
            return k, (v, max(old), old[max(old)]) if v and old else f"{at:%m-%d %H:%M}"
        except Exception as e: return k, type(e).__name__
    now = dt.datetime.now(NY)
    if session > f"{now:%Y-%m-%d}" or (session == f"{now:%Y-%m-%d}" and now.hour < 13): raise RuntimeError(f"장이 끝나지 않음 {session}")
    q = {}
    for i in range(4):      # 한 바퀴 약 10초 · 늦은 것만 최대 4바퀴
        late = [k for k in want if isinstance(q.get(k, ""), str) and not (k in IDX and any(isinstance(q.get(x), tuple) for x in IDX))]      # 지수는 둘 중 하나면 된다
        if not late: break
        if i: time.sleep(5 * i)
        with cf.ThreadPoolExecutor(8) as ex: q.update(ex.map(one, late))
    late = {k: v for k, v in q.items() if isinstance(v, str)}
    if late: print(f"확산도: {session} 값이 없는 종목 {len(late)}개", dict(list(late.items())[:5]))
    ix = next((k for k in IDX if k not in late), None)
    if not ix: raise RuntimeError(f"{session} 지수 값 없음({late[IDX[0]]}) · 종목 {len(set(syms) - set(late))}/{len(syms)}개는 받음")
    prev = q[ix][1]
    r = pd.Series({k: v[0] / v[2] - 1 for k, v in q.items() if k not in late and v[1] == prev})      # 전 거래일이 지수와 같은 것만
    s = r.reindex(syms).dropna(); e = r.reindex(list(SEC)).dropna().sort_values(ascending=False); g = float(r[ix])
    if len(s) < .95 * len(syms) or len(e) < 11: raise RuntimeError(f"{session} 자료 부족: 종목 {len(s)}/{len(syms)} · 업종 {len(e)}/11")
    pc = lambda x: round(float(x) * 100, 1)
    return {"date": session, "index": round(g * 100, 2), "n": len(s), "members": len(syms), "up": pc((s > 0).mean()), "beat": pc((s > g).mean()),
            "sectors_up": int((e > 0).sum()), "best": [SEC[e.index[0]], round(float(e.iloc[0]) * 100, 2)], "worst": [SEC[e.index[-1]], round(float(e.iloc[-1]) * 100, 2)],
            "sectors": {SEC[k]: round(float(v) * 100, 2) for k, v in e.items()}}


if __name__ == "__main__":
    a = argparse.ArgumentParser(); a.add_argument("--session", required=True); a.add_argument("--out"); a = a.parse_args()
    d = spread(a.session); print("확산도", json.dumps(d, ensure_ascii=False))
    if a.out: json.dump(d, open(a.out, "w", encoding="utf8"), ensure_ascii=False)
