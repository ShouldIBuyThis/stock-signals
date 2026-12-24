#!/usr/bin/env python3
"""원장 연속성 관문(main.ledger_continuity_gate) 시험 — 네트워크 없이 돈다.

① 2026-12-23 사고 재현: 백업해 둔 잘못된 카드 값(전 종목의 12-22 봉이 빠진 계산)은 막혀야 한다.
② 같은 날 다시 확정한 행과 지금 원장의 모든 거래일은 통과해야 한다(오탐 0).
③ 임시 휴장·무거래 ETF·분할·오래된 누락·몇 종목 누락·원장 빈 날의 처리.
실행: python tools/test-ledger-gate.py [--strict]   (실패하면 종료 코드 1 · --strict는 실제 원장 재생도 합격 조건)
"""
import json, os, sys, copy, collections
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, ROOT); os.chdir(ROOT)
os.environ.setdefault("RUN_SCOPE", "us")
import main as M

F = M.HIST_FIELDS; iD, iP, iC = F.index("date"), F.index("price"), F.index("change_1d")
bad = []
def G(rows, prev):
    return M.ledger_continuity_gate(rows, prev, "all")
def ok(name, cond, extra=""):
    print(("통과 " if cond else "실패 ") + name + (" · " + extra if extra else ""))
    if not cond: bad.append(name)

def hrow(d, p, c):
    h = [None] * (iC + 1); h[iD], h[iP], h[iC] = d, p, c; return h
def ledger(tk, days, p0=100.0, step=1.0):   # 하루 +1%씩 오르는 원장
    hist, p = [], p0
    for i, d in enumerate(days):
        q = round(p * (1 + step / 100), 4) if i else p
        hist.append(hrow(d, q, round((q / p - 1) * 100, 2) if i else 0.0)); p = q
    return {"ticker": tk, "last_date": days[-1], "hist": hist}
def fresh(prev, day, chg, gaps=None):
    p = prev["hist"][-1][iP] * (1 + chg / 100)
    r = {"ticker": prev["ticker"], "last_date": day, "price": round(p, 4), "change_1d": chg}
    if gaps: r["_bar_gaps"] = list(gaps)
    return r

US = ["2026-12-16", "2026-12-17", "2026-12-18", "2026-12-21", "2026-12-22"]   # 미국 거래일
tks = [f"T{i:02d}" for i in range(20)]
prev = {t: ledger(t, US) for t in tks}
g = G([fresh(prev[t], "2026-12-23", 0.5) for t in tks], prev)
ok("정상 응답은 통과", not g["abort"] and not g["carry"] and not g["warn"], str(g))

# 전 종목의 12-22 봉이 빠짐: 등락률이 이틀치(12-21 종가 기준)로 잡힌다
rows = []
for t in tks:
    p21, p22 = prev[t]["hist"][-2][iP], prev[t]["hist"][-1][iP]; p23 = p22 * 1.005
    rows.append({"ticker": t, "last_date": "2026-12-23", "price": round(p23, 4),
                 "change_1d": round((p23 / p21 - 1) * 100, 2), "_bar_gaps": ["2026-12-22"]})
g = G(rows, prev)
ok("전 종목 직전 봉 누락 → 기록 중단(날짜·값 둘 다)", len(g["abort"]) == 2 and not g["carry"], " / ".join(g["abort"])[:150])
g = G([{k: v for k, v in r.items() if k != "_bar_gaps"} for r in rows], prev)
ok("날짜 흔적이 없어도 값 검사가 막음", len(g["abort"]) == 1, g["abort"][0][:90] if g["abort"] else "")

# 임시 휴장: 달력에는 거래일인데 원장에도 그날 행이 없다
prev_h = {t: ledger(t, [d for d in US if d != "2026-12-22"]) for t in tks}
g = G([fresh(prev_h[t], "2026-12-23", 0.5, ["2026-12-22"]) for t in tks], prev_h)
ok("원장에도 없는 날(임시 휴장)은 막지 않음", not g["abort"] and not g["carry"])
ok("그때 원장 빈 거래일은 경고로 알림", any("빈 거래일" in w for w in g["warn"]), (g["warn"] or [""])[0][:70])
ok("그날이 응답에도 없으면 '가릴 수 없음'을 따로 알림", any("가릴 수 없음" in w for w in g["warn"]))

rows = [fresh(prev[t], "2026-12-23", 0.5, ["2026-12-22"] if t in ("T03", "T07") else None) for t in tks]
g = G(rows, prev)
ok("두 종목만 누락 → 그 종목만 직전 값 유지", not g["abort"] and sorted(g["carry"]) == ["T03", "T07"])
for r in rows:   # 봉이 빠진 두 종목은 등락률도 어긋난다 — 직전 값으로 돌리므로 값 경고에는 다시 나오지 않아야 한다
    if r["ticker"] in ("T03", "T07"): r["change_1d"] = 1.5
g = G(rows, prev)
ok("직전 값으로 돌린 종목은 값 경고에 다시 나오지 않음", sorted(g["carry"]) == ["T03", "T07"] and not g["warn"], str(g["warn"])[:80])
rows = [fresh(prev[t], "2026-12-23", 0.5, ["2026-12-16"] if t == "T03" else None) for t in tks]
g = G(rows, prev)
ok("오래된 누락(직전 3거래일 밖)은 막지 않음", not g["abort"] and not g["carry"])
rows = [fresh(prev[t], "2026-12-23", 0.5) for t in tks]; rows[4]["change_1d"] = -49.8   # 분할 같은 한 종목
g = G(rows, prev)
ok("한 종목만 값이 다르면 경고만", not g["abort"] and not g["carry"] and len(g["warn"]) == 1, g["warn"][0][:80] if g["warn"] else "")
rows = [fresh(prev[t], "2026-12-23", 0.5) for t in tks]
rows[0]["data_status"] = "carried_after_fetch_error"; rows[0]["_bar_gaps"] = ["2026-12-22"]
ok("이미 직전 값 유지 중인 행은 건드리지 않음", not G(rows, prev)["carry"])
new = [fresh(prev[t], "2026-12-23", 0.5) for t in tks] + [{"ticker": "NEW1", "last_date": "2026-12-23", "price": 10, "change_1d": 3.0, "_bar_gaps": ["2026-12-22"]}]
g = G(new, prev)
ok("원장이 없는 새 종목은 대상 아님", not g["abort"] and not g["carry"])

# 국장 달력(12-25 휴장): 12-28 행의 직전 거래일은 12-24
KR = ["2026-12-21", "2026-12-22", "2026-12-23", "2026-12-24"]
kt = [f"{100000 + i}.KS" for i in range(12)]; pk = {t: ledger(t, KR) for t in kt}
g = G([fresh(pk[t], "2026-12-28", -0.4) for t in kt], pk)
ok("국장은 국장 달력으로 직전 거래일을 찾음", not g["abort"] and not g["warn"], str(g["warn"])[:80])

g = M.ledger_continuity_gate(rows + [fresh(pk[t], "2026-12-28", -0.4, ["2026-12-24"]) for t in kt], {**prev, **pk}, "us")
ok("미장만 받는 실행은 국장 행을 보지 않음", not g["abort"] and not g["carry"], str(g)[:80])
M.LEDGER_GATE = False
ok("BAR_GAP_GATE=off 면 아무것도 안 함", G(rows, prev) == {"abort": [], "carry": {}, "warn": []})
M.LEDGER_GATE = True

# ── 실제 자료 ──
d = json.load(open("signals.json")); stocks = d["stocks"]; HF = d["hist_fields"]
jD, jP, jC = HF.index("date"), HF.index("price"), HF.index("change_1d")
bk = "backup/2026-12-24-us-1223-pre-resnap/signals-us-2026-12-23.json"
if os.path.exists(bk):
    B = json.load(open(bk))["rows"]
    cut = {s["ticker"]: {"ticker": s["ticker"], "hist": [h for h in s["hist"] if h[jD] <= "2026-12-22"]} for s in stocks}
    faulty = [{"ticker": t, "last_date": "2026-12-23", "price": v["top"]["price"], "change_1d": v["top"]["change_1d"]} for t, v in B.items()]
    g = G(faulty, cut)
    ok("12-23 사고 행(백업) → 기록 중단", bool(g["abort"]), g["abort"][0][:110] if g["abort"] else "")
    good = [{"ticker": s["ticker"], "last_date": "2026-12-23", "price": h[jP], "change_1d": h[jC]}
            for s in stocks if s["ticker"] in B for h in s["hist"] if h[jD] == "2026-12-23"]
    g = G(good, cut)
    ok(f"12-23 다시 확정한 행 {len(good)}개 → 통과", not g["abort"] and not g["carry"], str(g["warn"])[:90])
else:
    print("건너뜀 12-23 백업 파일이 이 브랜치에 없음(작업 브랜치에만 있음)")

days = collections.defaultdict(list)
for s in stocks:
    for h in s["hist"]:
        if len(h) > jC and h[jP] and h[jC] is not None:
            days[("kr" if M.is_kr_ticker(s["ticker"]) else "us", h[jD])].append((s, h))
ab, wn = [], 0
for (mk, day), items in sorted(days.items()):
    rows = [{"ticker": s["ticker"], "last_date": day, "price": h[jP], "change_1d": h[jC]} for s, h in items]
    pv = {s["ticker"]: {"ticker": s["ticker"], "hist": [x for x in s["hist"] if x[jD] < day]} for s, h in items}
    g = G(rows, pv)
    if g["abort"]: ab.append((mk, day, g["abort"][0][:70]))
    wn += sum(1 for w in g["warn"] if "등락률" in w)
# 실제 원장 재생은 --strict 일 때만 합격 조건이다(평소 CI에서는 알리기만 한다 — 원장은 매일 바뀐다).
if "--strict" in sys.argv:
    ok(f"지금 원장의 시장·거래일 {len(days)}개 재생 → 기록 중단 0", not ab, f"값 경고 {wn}일 · 중단 {ab[:2]}")
else:
    print(f"{'참고' if not ab else '주의'} 지금 원장의 시장·거래일 {len(days)}개 재생 → 기록 중단 {len(ab)} · 값 경고 {wn}일 {ab[:2] if ab else ''}")

print("모두 통과" if not bad else f"실패 {len(bad)}건: {bad}")
sys.exit(1 if bad else 0)
