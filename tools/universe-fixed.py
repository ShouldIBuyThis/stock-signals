#!/usr/bin/env python3
"""종목군 재검증 — 그동안 화면에 쓰인 '고정 검증 결과'를 그대로 모아 보존한다(다시 계산하지 않음 · 한 번만 만든다).

  old   9/3에 만든 개별주 적중률(backtest/ticker-record.json · 표본 ticker-record-samples.json) — 87종목 · 189거래일
  hist  도움말 승률표(backtest/validation-3y.json)가 저장소에 남긴 날짜별 기록 — 종목 수가 늘기 전후 값
출력: backtest/universe/fixed.json (이미 있으면 멈춘다)
"""
import json, os, subprocess, sys

OUT = "backtest/universe/fixed.json"
if os.path.exists(OUT):
    sys.exit("이미 있음 — 고정 기록은 다시 만들지 않는다")
R, S = json.load(open("backtest/ticker-record.json")), json.load(open("backtest/ticker-record-samples.json"))


def st(v):
    u, d = sum(x > 1 for x in v), sum(x < -1 for x in v)
    return [len(v), round(u / (u + d) * 100, 1) if u + d else None, round(sum(v) / len(v), 2) if v else None]


K, tab = {"strong": "strong", "multi": "multi", "strict": "strict"}, {}
for k in K:
    rows = [x for x in S["samples"] if x["k"] == k]
    tab[k] = {h: st([x["r"][h] for x in rows if x["r"].get(h) is not None]) for h in ("1", "3", "5", "7")}
# 표본이 화면에 쓰인 기록과 같은 것인지 — 종목별 건수·적중률을 전부 맞춰 본다
bad, near = 0, 0  # bad 건수가 다름 · near 적중률만 다름(표본 파일이 소수 둘째 자리 반올림이라 ±1% 경계에서 갈린다)
for t, rec in R["records"].items():
    if t == "QQQ":
        continue  # 표본 파일에는 QQQ가 없다(매수신호 13건 · 종목별 기록에만 있다)
    for k in K:
        for h, c in ((h, c) for h, c in (rec.get(k) or {}).items() if isinstance(c, dict)):
            v = [x["r"][h] for x in S["samples"] if x["k"] == k and x["t"] == t and x["r"].get(h) is not None]
            a = st(v)
            if c.get("n") and a[0] != c["n"]:
                bad += 1
            elif c.get("n") and c.get("rate") is not None and (a[1] is None or abs(a[1] - c["rate"]) > 0.51):
                near += 1
hist, seen = [], set()
for ln in subprocess.run(["git", "log", "--format=%H", "--", "backtest/validation-3y.json"], capture_output=True, text=True).stdout.split():
    try:
        d = json.loads(subprocess.run(["git", "show", f"{ln}:backtest/validation-3y.json"], capture_output=True, text=True).stdout)
    except ValueError:
        continue
    if d["generated"] in seen:
        continue
    seen.add(d["generated"]); T = d["table"]
    hist.append({"made": d["generated"][:10], "from": d["from"], "to": d["to"], "days": d["days"], "tickers": d["tickers"],
                 "s": {k: {h: [T[j][h]["n"], T[j][h]["rate"], T[j][h]["avg"]] for h in ("1", "3", "5")} for k, j in (("base", "baseline"), ("strong", "strongBuy"), ("multi", "multi"), ("strict", "strict"))}})
hist.sort(key=lambda x: x["made"])
o = {"v": 1, "old": {"made": R["built_at"][:10], "window": R["window"], "tickers": len(R["records"]), "names": sorted(R["records"]), "s": tab, "mismatch": [bad, near]}, "hist": hist}
json.dump(o, open(OUT, "w", encoding="utf-8"), ensure_ascii=False, separators=(",", ":"))
print("불일치", bad, near, tab); [print(h["made"], h["tickers"], h["s"]["strong"], h["s"]["multi"]["3"]) for h in hist]
