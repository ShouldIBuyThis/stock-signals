#!/usr/bin/env python3
"""시장 폭 비교 연구 A′ — 관심종목의 더 앞 기간(2017-07 ~ 2024-04) 가격·판정 입력(읽기 전용 · 수익률을 계산하지 않는다).

지표는 main.analyze() 그대로(tools/universe-data.py와 같은 길), 기간만 10년. A 자료와 겹치지 않게 2024-04-12 뒤는 잘라 낸다.
기준: docs/2027-01-02-시장폭-한국종목-기준.md. 사용: python tools/mb-old.py <폴더>
"""
import importlib.util, json, os, sys

HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, os.path.dirname(HERE))
import main as M
sp = importlib.util.spec_from_file_location("bf", os.path.join(HERE, "backfill_backtest.py")); B = importlib.util.module_from_spec(sp); sp.loader.exec_module(B)
END = "2024-04-12"


def main(out):
    os.makedirs(out, exist_ok=True); M.PERIOD = "10y"; raw = B.build(2400); di = M.HIST_FIELDS.index("date"); n = 0
    for s in raw["stocks"]: s["hist"] = [h for h in s.get("hist") or [] if h and str(h[di]) <= END]; n += len(s["hist"])
    raw["stocks"] = [s for s in raw["stocks"] if len(s["hist"]) >= 60]; q = raw.get("qqq_card") or {}; q["hist"] = [h for h in q.get("hist") or [] if h and str(h[di]) <= END]
    d = [str(h[di]) for s in raw["stocks"] for h in s["hist"]]; json.dump(raw, open(os.path.join(out, "raw-old.json"), "w", encoding="utf-8"), ensure_ascii=False)
    print("종목", len(raw["stocks"]), "· 한국", sum(M.is_kr_ticker(s["ticker"]) for s in raw["stocks"]), "· 행", n, "·", min(d), "~", max(d), "· 크기", round(os.path.getsize(os.path.join(out, "raw-old.json")) / 1048576), "MB · VXN", len((raw.get("macro") or {}).get("vxn") or {}))


if __name__ == "__main__":
    main(sys.argv[1])
