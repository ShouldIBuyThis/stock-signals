#!/usr/bin/env python3
"""주간 브리핑 보충 자료(wx-*.json) 대조 — 만드는 도구와 따로, signals.json 종가에서 다시 계산해 같은지 본다.
   python3 tools/test-weekly-extra.py [backtest/weekly/wx-2027-01-02.json]"""
import glob, json, sys, os
from datetime import date, timedelta
os.chdir(os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
A = sys.argv[1] if len(sys.argv) > 1 else max(glob.glob("backtest/weekly/wx-*.json"), default=None)   # 안 적으면 가장 최근 것
if not A: print("보충 자료 없음 — 건너뜀"); sys.exit(0)
X = json.load(open(A, encoding="utf8")); I = json.load(open(A.replace("wx-", "wr-"), encoding="utf8")); S = json.load(open("signals.json", encoding="utf8"))
F = S.get("hist_fields") or S["stocks"][0].get("hist_fields"); D, P, C = (F.index(k) for k in ("date", "price", "change_1d"))
bad = 0
def ok(n, v, x=""):
    global bad; bad += not v; print(("통과 " if v else "실패 ") + n + ("" if v else " " + str(x)[:300]))
mon = date.fromisoformat(I["brief"]["days"][0]["d"]); nxt = date.fromisoformat(I["brief"]["days"][4]["d"]) + timedelta(1); pm = mon - timedelta(7)
H = {s["ticker"]: [(r[D], r[P], r[C]) for r in s["hist"]] for s in S["stocks"]}
# 발행 뒤에 관심종목에서 뺀 종목은 signals.json에 없다 → 그날그날 고정해 둔 기록(history/)의 종가로 똑같이 다시 잰다
gone = {r["t"] for m in ("us", "kr") for k in ("up", "down", "hold", "worse") for r in X["stocks"][m][k] or []} | {t for m in ("us", "kr") for r in X["themes"][m]["rows"] for t, _ in r["tk"]}
gone -= set(H)
if gone:
    for p in sorted(glob.glob("history/*/????-??-??.json")):
        if str(pm - timedelta(14)) <= os.path.basename(p)[:10] <= I["asof"]:
            for s in json.load(open(p, encoding="utf8"))["stocks"]:
                if s["ticker"] in gone: H.setdefault(s["ticker"], []).append((s["last_date"], s["price"], s["change_1d"]))
    print("지금은 뺀 종목:", ", ".join(f"{t}({len(H.get(t, []))}일)" for t in sorted(gone)))
def wk(t, a, b):
    h = H[t]; p = [r for r in h if r[0] < str(a)]; w = [r for r in h if str(a) <= r[0] < str(b)]
    return (w[-1][1] / p[-1][1] - 1) * 100 if p and w else None
near = lambda a, b: a is not None and b is not None and abs(a - b) < .006
for m, t in (("us", "SPY"), ("kr", "069500.KS")): ok(f"{t} 이번 주·지난주", near(wk(t, mon, nxt), X["bench"][m]["r"]) and near(wk(t, pm, mon), X["bench"][m]["p"]), X["bench"][m])
q = S.get("qqq_signal_hist") or []; ok("기준일 = 발행본", X["id"] == I["id"] and X["px"]["us"] == I["asof"], X["px"])
n = 0; e = []; cnt = []
for m in ("us", "kr"):
    K = X["stocks"][m]
    for k in ("up", "down", "hold", "worse"):
        for r in K[k] or []:
            n += 1; w = wk(r["t"], mon, nxt)
            if not near(w, r["r"]) or not near(w - wk("SPY" if m == "us" else "069500.KS", mon, nxt), r["ex"]) and abs(w - wk("SPY" if m == "us" else "069500.KS", mon, nxt) - r["ex"]) > .011 or abs(H[r["t"]][-1][1] - r["px"]) > 1e-6: e.append((r["t"], w, r["r"]))
    if [r["r"] for r in K["up"]] != sorted((r["r"] for r in K["up"]), reverse=True) or [r["r"] for r in K["down"]] != sorted(r["r"] for r in K["down"]): e.append((m, "순서"))
    bn = "SPY" if m == "us" else "069500.KS"; dn = [r[0] for r in H[bn] if str(mon) <= r[0] < str(nxt) and r[2] < 0]; bd = {r[0]: r[2] for r in H[bn]}
    ok(f"{m} 시장이 내린 날 {len(dn)}일", len(dn) == K["dn"], K["dn"])
    for r in K["worse"] or []:
        d = {x[0]: x[2] for x in H[r["t"]]}
        if not all(x in d and d[x] < bd[x] for x in dn): e.append((r["t"], "더 내림"))
    for r in K["hold"] or []:
        d = {x[0]: x[2] for x in H[r["t"]]}
        if sum(1 for x in dn if d.get(x, -1) > 0) != r["k"]: e.append((r["t"], "버팀"))
ok(f"개별주 {n}줄 — 등락·시장 대비·종가·순서", not e, e)
e = []; n = 0
for m in ("us", "kr"):
    R = X["themes"][m]["rows"]
    if [r["r"] for r in R] != sorted((r["r"] for r in R), reverse=True) or [r["rk"] for r in R] != list(range(1, len(R) + 1)): e.append((m, "순위"))
    b = wk("SPY" if m == "us" else "069500.KS", mon, nxt)
    for r in R:
        n += 1
        if len(r["tk"]) == r["k"]:            # 레버리지 상품이 없는 테마는 종가만으로 그대로 재현된다
            w = [wk(t, mon, nxt) for t, _ in r["tk"]]; a = sum(w) / len(w)
            if not near(a, r["r"]) or sum(1 for x in w if x > 0) != r["up"]: e.append((r["n"], a, r["r"]))
            cnt.append(r["n"])
        if abs(r["r"] - b - r["rs"]) > .011: e.append((r["n"], "시장 대비"))
        T = X["themes"][m]["top"]; want = None if not r["pk"] else ("new" if r["pk"] > T else "keep") if r["rk"] <= T else "fade" if r["pk"] <= T else None
        if want != r["st"]: e.append((r["n"], "구분", want, r["st"]))
ok(f"테마 {n}개 — 순위·구분·시장 대비(종가로 바로 재현 {len(cnt)}개)", not e, e)
bx = I["brief"]["week"]; e = [d["d"] for d in X["days"] if (d.get("us") is None) != (d["d"] not in {r[0] for r in H["SPY"]}) or (d.get("kr") is None) != (d["d"] not in {r[0] for r in H["069500.KS"]})]
ok("쉬는 날에는 그날 테마를 만들지 않음", not e, e)
ok("발행본 원본은 그대로(보충 자료는 따로 저장)", "themes" not in I and "wx" not in json.dumps(list(I)), list(I))
lg = X["stocks"]["us"]["lag"]; e = [r["t"] for r in (lg or {}).get("rows", []) if r["g"][0] * 2 < r["g"][1] or r["q"] >= 0 or r["ty"] >= 0]
ok("실물 강세 목록 — 지표 절반 이상 개선 · 60일 주가는 시장보다 뒤", not e, e)
print(f"실패 {bad}" if bad else "모두 통과"); sys.exit(1 if bad else 0)
