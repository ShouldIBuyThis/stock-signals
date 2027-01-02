#!/usr/bin/env python3
"""종목군 재검증 ② 가격·판정 입력 받기(야후 3년 · 원장 아님). 지표는 main.analyze() 그대로 — tools/backfill_backtest.py의 build()를 부른다.

  raw.json     지금 관심종목(도움말 승률표와 같은 자료)
  old.json     관심종목에서 뺀 종목 — 빼고 세면 성적이 좋아 보이므로 같이 센다
  krmk.json    한국 시장 국면(KODEX 200에 사이트의 시장 국면 규칙 그대로)
사용: python tools/universe-data.py <폴더> [--days 690]
"""
import argparse, importlib.util, json, os, sys

HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, os.path.dirname(HERE))
import main as M
sp = importlib.util.spec_from_file_location("bf", os.path.join(HERE, "backfill_backtest.py")); B = importlib.util.module_from_spec(sp); sp.loader.exec_module(B)


def main():
    ap = argparse.ArgumentParser(); ap.add_argument("out"); ap.add_argument("--days", type=int, default=690); A = ap.parse_args()
    os.makedirs(A.out, exist_ok=True); save = lambda n, x: json.dump(x, open(os.path.join(A.out, n), "w", encoding="utf-8"), ensure_ascii=False)
    M.PERIOD = "3y"; raw = B.build(A.days); now = M.WATCHLIST
    if len(raw["stocks"]) < 0.95 * sum(len(g) for g in now.values()):
        sys.exit(f"받은 종목 {len(raw['stocks'])}개 — 95%가 안 돼 멈춤")
    save("raw.json", raw)
    M.WATCHLIST = {"뺀 종목": {t: t for t in sorted(M.RETIRED_TICKERS)}}; old = B.build(A.days); M.WATCHLIST = now; save("old.json", old)
    M.PERIOD = "4y"; k = M.market_state("069500.KS"); save("krmk.json", k.get("hist") or [])
    print("받음", len(raw["stocks"]), "· 못 받음", raw["failed"], "| 뺀 종목", len(old["stocks"]), "· 못 받음", old["failed"], "| 한국 국면", len(k.get("hist") or []))


if __name__ == "__main__":
    main()
