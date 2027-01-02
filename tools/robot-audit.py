#!/usr/bin/env python3
"""모의매매 로봇 주간 자체 점검 — 저장된 기록만 읽어 backtest/weekly/ra-<날짜>.json 하나를 만든다.

읽는 것  backtest/robot-forward.json(실제 모의운영) · backtest/robot-trial.json(개선 후보 시험 원장) · 지난주 점검 결과
쓰는 것  ra-<날짜>.json 하나. 로봇 기록·시험 원장·발행본은 고치지 않는다. 과거 검증(robot-log.json)은 열지 않는다.

지키는 것
  · 규칙대로 난 손실(loss)과 시스템 오류(sys)를 나눈다. 손실은 오류로 세지 않는다.
  · 매매 평가(일찍 팔았나·팔길 잘했나)는 판 뒤 10거래일이 지난 것만, 아래 기준으로 한 번 정한다. 기준은 첫 매매가 나오기 전(2027-01-02)에 정했고
    판 날의 변동폭(ATR14)을 단위로 쓴다. 판 뒤 가격은 평가에만 쓰고 로봇 규칙에는 되돌리지 않는다.
  · 문장은 만들지 않는다. 코드와 숫자만 적고, 한국어·영어 문장은 화면(weekly-brief.js)이 붙인다.
  · 전략은 바꾸지 않는다. 개선 후보의 합격 판정은 시험 원장 도구(robot-trial.py)만 한다.

사용  python3 tools/robot-audit.py --id wr-2027-01-09            발행본 옆에 점검 결과를 만든다
      python3 tools/robot-audit.py --missing backtest/weekly     점검이 빠진 최신 발행본(발행 3일 안)
      python3 tools/robot-audit.py --selftest"""
import argparse
import datetime as dt
import hashlib
import importlib.util
import json
import os
import re
import sys
import tempfile

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
KST = dt.timezone(dt.timedelta(hours=9))
WAIT, NEAR, FAR = 10, 1., 2.                        # 판 뒤 며칠을 보나 · 반등/하락 기준(변동폭 1배) · 폭락 기준(2배)
EPS, CASH_DAY = 2.5e-5, 5e-4                        # 하루 수익 비교 오차(금액을 센트로 반올림) · 현금 하루 이자 상한
JUMP, QJUMP, GAP = .15, .12, .015                   # 하루 계좌 변화 · QQQ 변화가 이보다 크면 가격 확인 · 체결 가격과 적힌 수익률의 허용 차이
KINDS = {"gold": "stock", "strong": "stock", "care": "etf", "ai": "etf", "bull": "etf", "tq": "lev", "bu": "lev", "qld": "lev"}
TKIND = {"개별주": "stock", "일반 ETF": "etf", "레버리지 ETF": "lev"}
# 점검에서 나온 문제와 이어지는 시험 중인 방법(tools/robot-trial-rules.json의 이름)
FOCUS = {"early": ["기간 두 배", "가", "나", "다"], "rebound": ["라", "다", "기간 두 배"], "fast": ["익절 바꾸기", "절반 먼저 팔기", "기간 두 배"], "brk": ["손절 걸기", "기간 절반"], "hot": ["절반 먼저 팔기", "가"], "up": ["다", "가"]}


def mod(n, f): sp = importlib.util.spec_from_file_location(n, os.path.join(ROOT, "tools", f)); m = importlib.util.module_from_spec(sp); sys.modules[n] = m; sp.loader.exec_module(m); return m


def num(s): return int(str(s)[:10].replace("-", ""))
def iso(i): return f"{i // 10000}-{i // 100 % 100:02d}-{i % 100:02d}"
def pc(v, n=2): return None if v is None else round(v * 100 + 0., n)
def sha(o): return hashlib.sha256(json.dumps(o, ensure_ascii=False, sort_keys=True, separators=(",", ":")).encode()).hexdigest()[:16]
def read(p): return json.load(open(p, encoding="utf-8")) if p and os.path.exists(p) else None


def sessions(a, b):
    """a~b의 미국 거래일. 달력 도구가 없으면 None(그 항목은 '확인 못 함')."""
    try:
        import exchange_calendars as xc
        return [int(x.strftime("%Y%m%d")) for x in xc.get_calendar("XNYS").sessions_in_range(iso(a), iso(b))]
    except ImportError:
        return None


# ══ ① 판 매매를 어떻게 봐야 하나 ══
def verdict(t, z):
    """판 거래 t와 판 뒤 기록 z → (분류, 숫자). 판 뒤 10거래일이 안 지났으면 (None, 남은 날).
    손실 매도: early = 더 내리지 않고 산 값을 되찾음 · rebound = 5거래일 안에 변동폭 1배 반등 · saved = 변동폭 2배 넘게 더 내림 · flat
    이익 매도: fast = 더 내리지 않고 변동폭 1배 넘게 더 오름 · good = 먼저 변동폭 1배 내림 · flat"""
    n = len(z["c"]) - 1
    if n < WAIT: return None, WAIT - n
    A = z["at"].get("atr"); s = t["xp"] / z["close"] if t.get("xp") and z.get("close") else 1.                # 판 값(판 날 종가 = 1)
    if not A or not .7 < s < 1.4: return "na", None
    c, h = z["c"][1:WAIT + 1], z["h"][1:WAIT + 1]; first = lambda f, L: next((i for i, v in enumerate(L) if f(v)), 99)
    dn, up = first(lambda v: v <= s - NEAR * A, c), first(lambda v: v >= s + NEAR * A, c); e = {"up": pc(max(c) / s - 1, 1), "dn": pc(min(c) / s - 1, 1)}
    if t["r"] <= 0:
        back = first(lambda v: v >= s / (1 + t["r"]), h); return ("early" if back < 99 and back <= dn else "rebound" if up < 5 and up < dn else "saved" if min(c) <= s - FAR * A else "flat"), e
    return ("fast" if up < 99 and up < dn else "good" if dn < 99 else "flat"), e


def clash(t, z):
    """고점 신호·지지선·추세와 실제 매매가 어긋났나(당시 알 수 있던 값만). hot·brk는 그날 종가가 판 값보다 높았을 때만 센다."""
    H, A = z["held"], z["at"]; s = t["xp"] / z["close"] if t.get("xp") and z.get("close") else 1.; o = []
    for k in ("hot", "brk"):
        i = H.get(k)
        if i is not None and i < len(H["c"]) - 1 and H["c"][i] > s: o.append(k)
    if t["why"] == "기한" and not A.get("hot") and A.get("m20") and A.get("m5") and A["m20"] < 1 and A["m5"] > A["m20"]: o.append("up")
    return o


# ══ ② 기록과 계산이 맞나 ══
def checks(F, T, R, hi, prev, cal, shas):
    """→ [{c: 항목, s: ok|err|na, n: 어긋난 수, x: [자세히]}]"""
    O = []; D = [x for x in F["days"] if x["d"] <= hi]; E = [x for x in D if x.get("eq")]; st = num(F["start"]); tr = [t for t in F["trades"] if t["x"] <= hi]; pos = {x["d"]: i for i, x in enumerate(D)}
    was = ((prev or {}).get("asof") or "")[:10]      # 지난 점검에서 이미 알린 날의 문제는 새 오류로 다시 세지 않고 건수만 남긴다

    def put(c, bad, na=False, **k):
        on = lambda x: next((v for v in (x if isinstance(x, list) else [x])[:1] if isinstance(v, str) and re.fullmatch(r"\d{4}-\d\d-\d\d", v)), "9999"); new = [x for x in bad or [] if on(x) > was]; old = len(bad or []) - len(new)
        O.append({"c": c, "s": "na" if na else "err" if new else "ok", "n": len(new), "x": new[:4], **({"old": old} if old else {}), **{a: v for a, v in k.items() if v}})
    put("day", None if cal is None else [iso(d) for d in cal if d not in pos] + [iso(x["d"]) for x in E if x["d"] not in cal], cal is None)
    put("late", [iso(x["d"]) for x in D if x["d"] >= st and x.get("late")] + [iso(x["d"]) for x in D[:-1] if x.get("wait_ai")])
    held = lambda no, d: any(str(t["no"]) == no and t["d"] <= d <= t["x"] for t in F["trades"]) or any(h["d"] <= d for h in (F["acc"].get(no) or {}).get("held") or [])
    bad = []                                        # 매매가 없는 날: 쉬는 돈이 든 것(QQQ 또는 현금)과 같이 움직여야 한다
    for p, x in zip(E, E[1:]):
        q = x["eq"]["QQQ"] / p["eq"]["QQQ"] - 1
        for no, v in x["eq"].items():
            if no == "QQQ" or held(no, x["d"]) or no in (p.get("sell") or {}): continue
            g = v / p["eq"][no] - 1
            if not (-EPS <= g <= CASH_DAY if int(no) in R.CASH else abs(g - q) <= EPS): bad.append([iso(x["d"]), int(no), pc(g, 3), pc(q, 3)])
    put("idle", bad)
    rd = (T or {}).get("redo"); put("redo", [[iso(int(d)), *max(g.items(), key=lambda a: abs(a[1]))] for d, g in rd["bad"].items()] if rd else None, not rd, rev=sum(iso(int(d)) > was for d in (rd or {}).get("rev") or {}))
    bad = []                                        # 전날 주문은 다음 거래일에 체결되거나 '못 산 것'에 까닭과 함께 남아야 한다
    for a, b in zip(D, D[1:]):
        for no, L in (a.get("order") or {}).items():
            g = lambda f: {(q["k"] if isinstance(q, dict) else q[0]) for q in (b.get(f) or {}).get(no, [])}
            bad += [[iso(b["d"]), int(no), o["k"]] for o in L if o["k"] not in (g("buy") | g("miss") if o["side"] == "buy" else g("sell"))]
    put("order", bad)
    bad = []                                        # 보유 기간과 익절 가격이 정해 둔 규칙과 같은가
    for t in tr:
        _, _, N, tp, _ = R.KIND[t["g"]]; k = pos.get(t["x"], 0) - pos.get(t["d"], 0)
        if (t["why"] == "기한" and N and k != N) or (N and k > N) or (t["why"] == "익절" and (not tp or t["xp"] < t["p"] * (1 + tp) * .99)): bad.append([iso(t["x"]), t["no"], t["k"]])
    for no, s in F["acc"].items():
        for h in s.get("held") or []:
            N = R.KIND[h["g"]][2]
            if N and h["d"] in pos and len(D) - 1 - pos[h["d"]] >= N and D[-1]["d"] == F["days"][-1]["d"] and not (h["g"] == "bull" and len(D) - 1 - pos[h["d"]] == N): bad.append([iso(D[-1]["d"]), int(no), h["k"]])
    put("hold", bad)
    bad = [[iso(x["d"]), no, pc(x["eq"][no] / p["eq"][no] - 1, 1)] for p, x in zip(E, E[1:]) for no in x["eq"] if abs(x["eq"][no] / p["eq"][no] - 1) > (QJUMP if no == "QQQ" else JUMP)]
    for t in tr:                                    # 체결 가격으로 다시 셈한 순수익률 = 적힌 수익률(분할·배당이면 어긋난다)
        c = R.COST[R.KIND[t["g"]][4]]
        if not (t.get("p") or 0) > 0 or not (t.get("xp") or 0) > 0 or abs(t["xp"] / t["p"] * (1 - c - R.SEC) / (1 + c) - 1 - t["r"]) > GAP: bad.append([iso(t["x"]), str(t["no"]), t["k"]])
    put("price", bad)
    L = {(x["d"], no, q[0]) for x in D for no, v in (x.get("sell") or {}).items() for q in v}; M = {(t["x"], str(t["no"]), t["k"]) for t in tr}; bad = [[iso(d), int(no), k] for d, no, k in sorted(L ^ M)]
    if D and D[-1]["d"] == F["days"][-1]["d"] and D[-1].get("eq"): bad += [[iso(D[-1]["d"]), int(no), "eq"] for no, s in F["acc"].items() if abs(s["eq"] - D[-1]["eq"][no]) > .011]
    put("sum", bad); put("rules", [k for k, a, b in (("fwd", F.get("rules_sha"), shas["fwd"]), ("trial", (T or {}).get("rules_sha"), shas["trial"])) if a and a != b])
    lk = (prev or {}).get("lock"); now = lock(F, T, lk["d"]) if lk else None; put("past", [k for k in ("fwd", "trial") if lk.get(k) and lk[k] != now[k]] if lk else None, not lk)
    put("trial", ["d"] if T and T["days"][-1]["d"] < D[-1]["d"] else [], not T)
    return O


def lock(F, T, d):
    """d일까지의 지난 줄 지문 — 다음 주 점검이 '지난 기록이 그대로인가'를 본다."""
    return {"d": d, "fwd": sha([[x for x in F["days"] if x["d"] <= d], [t for t in F["trades"] if t["x"] <= d]]), "trial": sha([[x for x in T["days"] if x["d"] <= d], [t for t in T["trades"] if t["x"] <= d]]) if T and T["days"][0]["d"] <= d else None}


# ══ ③ 로봇끼리 견주기 ══
def bot(no, F, E, W, base, tr, wk, R):
    eq = [F["seed"]] + [x["eq"][no] for x in E]; q = [F["seed"]] + [x["eq"]["QQQ"] for x in E]; pk, dd, low, rec = eq[0], 0., 0, 0
    for v in eq[1:]:
        low = 0 if v >= pk else low + 1; rec = max(rec, low); pk = max(pk, v); dd = min(dd, v / pk - 1)
    X = [t for t in tr if str(t["no"]) == no]; w, l = [t["r"] for t in X if t["r"] > 0], [t["r"] for t in X if t["r"] <= 0]; av = lambda L: sum(L) / len(L) if L else None; f = lambda a: W[-1]["eq"][a] / (base["eq"][a] if base else F["seed"]) - 1
    amt = {(no, b["k"], x["d"]): b["a"] for x in E for b in (x.get("buy") or {}).get(no, [])}; cost = sum(a * (R.COST[R.KIND[next(b["g"] for x in E if x["d"] == d for b in x["buy"][no] if b["k"] == k)][4]]) for (_, k, d), a in amt.items()) + sum(amt.get((no, t["k"], t["d"]), 0) * (1 + t["r"]) * (R.COST[R.KIND[t["g"]][4]] + R.SEC) for t in X)
    return {"no": int(no), "n": F["names"][no], "r": pc(f(no)), "x": pc(f(no) - f("QQQ")), "t": sum(str(t["no"]) == no for t in wk), "all": pc(eq[-1] / eq[0] - 1), "allx": pc(eq[-1] / eq[0] - q[-1] / q[0]), "dd": pc(dd), "low": low, "rec": rec, "T": len(X), "W": len(w), "aw": pc(av(w)), "al": pc(av(l)), "pf": round(av(w) / -av(l), 2) if w and l and av(l) else None, "cost": round(cost, 2), "idle": "cash" if int(no) in R.CASH else "qqq", "hold": len((F["acc"].get(no) or {}).get("held") or [])}


def group(tr, key):
    o = {}
    for t in tr: z = o.setdefault(key(t), [0, 0, 0.]); z[0] += 1; z[1] += t["r"] > 0; z[2] += t["r"]
    return {k: [n, w, pc(s / n)] for k, (n, w, s) in o.items() if k}


def trial(T, F, RU, prev):
    """시험 원장 요약 — 판정은 하지 않고 적힌 것만 옮긴다."""
    V = list(RU["signals"]["variants"]); W = list(RU["accounts"]["ways"]); o = {"start": RU["start"], "nv": len(V), "nw": len(W), "nm": len(set(V) | set(W)), "days": 0, "sig": 0, "done": 0, "new": 0, "need": 30, "rows": [], "acc": [], "stage": []}
    E = [x for x in (T or {}).get("days", []) if x.get("eq")]
    if not E: return o
    o.update(days=len(E), sig=len(T["sig"]), done=sum(len(x["v"]) for x in T["sig"]), lost=sum("lost" in x for x in T["sig"])); o["new"] = o["done"] - ((prev or {}).get("trial") or {}).get("done", 0); kind = {g: TKIND[k] for g, k in RU["signals"]["kind"].items()}
    for k in ("stock", "etf", "lev"):
        for v in V:
            z = [x["v"][v] for x in T["sig"] if kind[x["g"]] == k and v in x["v"]]
            if z: o["rows"].append([k, v, len(z), pc(sum(a[0] - a[1] for a in z) / len(z)), pc(sum(a[2] for a in z) / len(z))])
    fw = {x["d"]: x["eq"] for x in F["days"] if x.get("eq")}
    for no in RU["accounts"]["robots"]: s = T["seed"][str(no)]; o["acc"].append([no, pc(fw[E[-1]["d"]][str(no)] / s - 1), *[pc(E[-1]["eq"][f"{no}{w}"] / s - 1) for w in W]])
    o["stage"] = [[TKIND.get(x["kind"], "bot"), x["v"], x["to"], x["d"]] for x in T["stage"]]; o["pass"] = sum(x["to"] == "통과" for x in T["stage"]); return o


# ══ ④ 모으기 ══
def audit(issue, F, T, R, RU, prev=None, notes=(), cal=None, shas=None, now=None):
    a, b = (num(x) for x in issue["week"]); D = [x for x in F["days"] if x["d"] <= b]; E = [x for x in D if x.get("eq")]; W = [x for x in E if x["d"] >= a]; now = now or dt.datetime.now(KST); o = {"v": 1, "id": issue["id"], "week": issue["week"], "made_at": now.strftime("%Y-%m-%dT%H:%M+09:00"), "start": F["start"]}
    if not W: return {**o, "none": 1}
    base = next((x for x in reversed(E) if x["d"] < W[0]["d"]), None); pos = {x["d"]: i for i, x in enumerate(D)}; tr = [t for t in F["trades"] if t["x"] <= b]; wk = [t for t in tr if t["x"] >= a]; P = (T or {}).get("post") or {}; key = lambda t: f"{t['no']}|{t['k']}|{t['d']}"
    cal = cal(num(F["start"]), b) if cal else None
    C = checks(F, T, R, b, prev, cal, shas or {"fwd": F.get("rules_sha"), "trial": (T or {}).get("rules_sha")}); was = {x["c"] for x in (prev or {}).get("sys", []) if x["s"] == "err"}
    for x in C:
        if x["c"] in was and x["s"] == "ok" and not x.get("old"): x["fixed"] = 1
        if x["s"] == "err": x["act"] = "auto" if (x["c"] == "day" and all(num(d) > D[-1]["d"] for d in x["x"])) or x["c"] == "trial" else "look"      # 끝에서 빠진 날은 다음 자동 기록이 이어 적는다. 나머지는 사람이 본다
    row = lambda t, **k: {"no": t["no"], "k": t["k"], "g": t["g"], "kd": KINDS[t["g"]], "d": iso(t["d"]), "x": iso(t["x"]), "r": pc(t["r"]), "why": t["why"], "h": pos[t["x"]] - pos[t["d"]], **k}
    cls = {k: [] for k in ("early", "rebound", "saved", "fast", "good", "flat", "na")}; wait = 0
    for t in tr:                                    # 이번 주에 판 뒤 10거래일이 찬 매매
        z = P.get(key(t)); i = pos[t["x"]] + WAIT
        if i >= len(D): wait += 1; continue
        if D[i]["d"] < a: continue
        v, e = verdict(t, z) if z else ("na", None)
        if v is None: wait += 1; continue
        cls[v].append(row(t, **(e or {})))
    due = [row(t) for t in wk if t["why"] == "기한"]; cl = [row(t, c=c) for t in wk if key(t) in P for c in [clash(t, P[key(t)])] if c]; loss = [t["r"] for t in wk if t["r"] <= 0]
    bots = [bot(no, F, E, W, base, tr, wk, R) for no in sorted((k for k in W[-1]["eq"] if k != "QQQ"), key=int)]; top = max(x["r"] for x in bots); win = [x["no"] for x in bots if top - x["r"] < .01]
    miss = [[iso(x["d"]), int(no), m[0], m[1]] for x in W for no, L in (x.get("miss") or {}).items() for m in L]; reg = {x["d"]: (x.get("sig") or {}).get("g1") for x in D}; err = [x["c"] for x in C if x["s"] == "err"]; bad = [k for k in ("early", "rebound", "fast") if cls[k]] + sorted({c for x in cl for c in x["c"]}); t_ = trial(T, F, RU, prev)
    hi = max(wk, key=lambda t: t["r"], default=None); lo = min(wk, key=lambda t: t["r"], default=None)
    plan = [["fix", c] for c in err][:1] + ([["start", t_["start"], t_["nv"], t_["nw"]]] if not t_["days"] else [["cand", *x[:2]] for x in t_["stage"] if x[2] == "후보" and not any(y[:2] == x[:2] and y[2] != "후보" for y in t_["stage"])][:1]) + ([["focus", bad[0], [v for v in FOCUS[bad[0]]][:3]]] if bad else [])
    if t_["days"] and not any(p[0] == "cand" for p in plan): far = max(t_["rows"], key=lambda r: r[2], default=None); plan.append(["pair", *(far[:3] if far else [None, None, 0]), 30])
    if wait: plan.append(["after", wait])
    ld = max((x["d"] for x in D[:-1]), default=None)
    o.update(asof=iso(E[-1]["d"]), days=len(E), best={"no": win, "r": top, "t": sum(x["t"] for x in bots if x["no"] in win)}, qqq=pc(W[-1]["eq"]["QQQ"] / (base["eq"]["QQQ"] if base else F["seed"]) - 1), bots=bots, n=len(wk), w=sum(t["r"] > 0 for t in wk), good=row(hi) if hi and hi["r"] > 0 else None, bad=row(lo) if lo and lo["r"] <= 0 else None,
             loss={"n": len(loss), "avg": pc(sum(loss) / len(loss)) if loss else None}, cls={k: {"n": len(v), "L": v[:3]} for k, v in cls.items()}, due={"n": len(due), "w": sum(x["r"] > 0 for x in due), "L": sorted(due, key=lambda x: x["r"])[:3]}, clash={"n": len(cl), "L": cl[:3]}, wait=wait, miss={"n": len(miss), "L": miss[:3]}, kind=group(tr, lambda t: KINDS[t["g"]]), reg=group(tr, lambda t: reg.get(D[max(0, pos[t["d"]] - 1)]["d"])),
             sys=C, err=len(err), fixed=sum("fixed" in x for x in C), notes=[n for n in notes if ((prev or {}).get("made_at") or "")[:10] < n["d"] <= now.strftime("%Y-%m-%d")], trial=t_, plan=plan[:3], ok=int(not err and not bad), lock=lock(F, T, ld) if ld else None); return o


def previous(W, iid):
    L = sorted(f for f in os.listdir(W) if re.fullmatch(r"ra-\d{4}-\d\d-\d\d\.json", f) and f[3:13] < iid[3:]); return read(os.path.join(W, L[-1])) if L else None


def missing(W, now=None, days=3):
    """가장 최근 발행본에 점검이 없고 발행한 지 3일 안이면 그 번호."""
    L = sorted(f for f in os.listdir(W) if re.fullmatch(r"wr-\d{4}-\d\d-\d\d\.json", f)); now = now or dt.datetime.now(dt.timezone.utc)
    if not L or os.path.exists(os.path.join(W, "ra-" + L[-1][3:])): return ""
    I = read(os.path.join(W, L[-1])); return I["id"] if dt.timedelta() <= now - dt.datetime.fromisoformat(I["publish_at"]) <= dt.timedelta(days=days) else ""


def quality(last, old):
    """신호 품질 · 종목 추가 확인(기준: docs/2027-01-02-종목군-품질점검-기준.md). 예전 모양의 결과에는 없다."""
    q = last.get("q")
    if not q: return {}
    same = old and old.get("c") == last.get("c")   # 세는 방법이 바뀐 주에는 지난주와 견주지 않는다
    s = {k: [*last["s"][k]["5"], old["s"][k]["5"][1] if same and old["s"][k]["5"] else None, *q["s"][k][:3], q["s"][k][5]] for k in ("strong", "multi", "strict", "gold", "cross") if last["s"][k]["5"]}
    return {"base": last["s"]["base"]["5"][1], "s": s, "code": q["code"], "new": {k: q["add"][k] for k in ("t", "same", "all", "low", "few", "code")} if q["add"] else None, **({} if same or not old else {"re": 1, "was": None})}


def universe(U, ix, a):
    """종목군 재검증(tools/universe-check.js) 요약 — 이미 센 결과를 옮겨 적기만 한다. 로봇 점검 판정에는 쓰지 않는다. 없거나 모양이 다르면 그 줄만 빠진다."""
    try:
        last = ix[-1]; h = last["s"]["strong"]["5"]; assert U["sets"]["all"]["s"]["strong"]["5"][:2] == h[:2]; old = next((x for x in reversed(ix[:-1]) if num(x["id"][:10]) < a), None); m = dt.datetime.fromisoformat(U["made"].replace("Z", "+00:00")).astimezone(KST)
        return {"d": m.strftime("%Y-%m-%d"), "tk": U["tickers"], "n": h[0], "hit": h[1], "net": h[2], "low": last["low"], "out": last["out"], "add": sorted({t for x in ix if num(x["id"][:10]) >= a for t in x["added"]})[:12], "was": [old["tickers"], *old["s"]["strong"]["5"][:2]] if old else None, **quality(last, old)}
    except (AssertionError, KeyError, IndexError, TypeError, ValueError): return None


def check(o):
    """저장하기 전에 모양을 본다."""
    assert o["v"] == 1 and re.fullmatch(r"wr-\d{4}-\d\d-\d\d", o["id"]); assert "NaN" not in json.dumps(o) and "Infinity" not in json.dumps(o)
    if o.get("none"): return
    assert len(o["bots"]) >= 1 and len(o["sys"]) == 11 and {x["s"] for x in o["sys"]} <= {"ok", "err", "na"} and o["err"] == sum(x["s"] == "err" for x in o["sys"]); assert not o["ok"] or not o["err"]; assert o["w"] <= o["n"] == sum(b["t"] for b in o["bots"])


def make(repo, iid, out=None):
    W = os.path.join(repo, "backtest", "weekly"); g = lambda p: os.path.join(repo, p); issue = read(os.path.join(W, iid + ".json")); F = read(g("backtest/robot-forward.json")); T = read(g("backtest/robot-trial.json")); assert issue and F and F.get("days"), "발행본이나 로봇 기록이 없다"
    f = lambda p: hashlib.sha256(open(g(p), "rb").read()).hexdigest()[:16]; o = audit(issue, F, T, mod("arfwd", "ar-forward.py"), read(g("tools/robot-trial-rules.json")), previous(W, iid), read(g("tools/robot-audit-notes.json")) or [], sessions, {"fwd": f("tools/ar-forward-rules.json"), "trial": f("tools/robot-trial-rules.json")}); u = None if o.get("none") else universe(read(g("backtest/universe-check.json")), read(g("backtest/universe/index.json")) or [], num(issue["week"][0])); o.update({"uni": u} if u else {}); check(o)
    out = out or os.path.join(W, "ra-" + iid[3:] + ".json"); t = json.dumps(o, ensure_ascii=False, separators=(",", ":")) + "\n"; open(out + ".tmp", "w", encoding="utf-8").write(t); os.replace(out + ".tmp", out)
    print(f"로봇 자체 점검 {iid}: {'이상 없음' if o.get('ok') else '확인할 것 있음'} · 기록 {o.get('days', 0)}일 · 이번 주 매매 {o.get('n', 0)} · 오류 {o.get('err', 0)} · 시험 {(o.get('trial') or {}).get('days', 0)}일 · {len(t.encode())}바이트"); [print("  오류", x["c"], x["x"]) for x in o.get("sys", []) if x["s"] == "err"]


# ══ 시험 ══
def selftest():
    import copy
    R = mod("arfwd", "ar-forward.py"); RU = read(os.path.join(ROOT, "tools", "robot-trial-rules.json")); n = 0; I = {"id": "wr-2027-01-09", "week": ["2027-01-04", "2027-01-08"]}; NOW = dt.datetime(2027, 1, 9, 9, tzinfo=KST)

    def ok(c, m):
        nonlocal n
        n += 1; assert c, m
    days = [20261228, 20261229, 20261230, 20261231, 20270104, 20270105, 20270106, 20270107, 20270108]; q = [10000.]
    for g in (.002, -.004, .01, .003, -.02, .005, .004, -.001, .006): q.append(round(q[-1] * (1 + g), 2))
    q = q[1:]; cash = [round(10000 * (1 + 1e-4 * i), 2) for i in range(1, 10)]
    F0 = {"start": "2026-12-28", "seed": 10000., "rules_sha": "a", "names": {str(k): v for k, v in R.NAME.items()}, "acc": {}, "days": [{"d": 20261224, "sig": {"g1": 3}, "order": {}, "late": 0}] + [{"d": d, "eq": {"1": v, "2": c, "3": v, "4": v, "5": v, "QQQ": v}, "buy": {}, "sell": {}, "miss": {}, "sig": {"g1": 3}, "order": {}, "late": 0} for d, v, c in zip(days, q, cash)], "trades": []}
    acc = lambda F: F["acc"].update({no: {"held": [], "eq": F["days"][-1]["eq"][no]} for no in "12345"}); acc(F0); cal = lambda a, b: [d for d in days if a <= d <= b]; go = lambda F, T=None, p=None, **k: audit(I, F, T, R, RU, p, k.pop("notes", ()), k.pop("cal", cal), None, NOW); st = lambda o: {x["c"]: x["s"] for x in o["sys"]}
    o = go(F0); check(o); ok(o["ok"] == 1 and o["n"] == 0 and o["good"] is None and o["bad"] is None, "매매가 없고 기록이 맞으면 이상 없음"); ok(st(o)["idle"] == "ok" and st(o)["day"] == "ok" and st(o)["redo"] == "na", st(o)); ok(o["plan"][0][0] == "start", o["plan"])
    ok(o["qqq"] == pc(q[-1] / q[3] - 1) and o["bots"][0]["r"] == o["qqq"] and o["bots"][0]["x"] == 0, "그 주 수익률은 지난주 마지막 값부터"); ok(o["best"]["no"] == ([1, 3, 4, 5] if q[-1] / q[3] > cash[-1] / cash[3] else [2]), o["best"])
    ok(o["bots"][0]["dd"] == pc(min(v / max([10000.] + q[:i + 1]) - 1 for i, v in enumerate(q))), "최대 낙폭은 시작 금액부터"); ok(o["bots"][1]["low"] == 0, "현금 로봇은 줄곧 최고점")
    # 기록 오류는 하나씩 심어 보고 그 항목만 걸리는지 본다
    def plant(c, f, T=None, p=None): F = copy.deepcopy(F0); f(F); e = [x["c"] for x in go(F, T, p)["sys"] if x["s"] == "err"]; ok(c in e and len(e) <= 2, (c, e))
    plant("idle", lambda F: (F["days"][6]["eq"].update({"3": 9000.}))); plant("idle", lambda F: F["days"][6]["eq"].update({"2": 10100.})); plant("day", lambda F: F["days"].pop(7)); plant("late", lambda F: F["days"][6].update(late=1)); plant("order", lambda F: F["days"][6].update(order={"1": [{"side": "buy", "k": "TQQQ", "g": "tq"}]})); plant("sum", lambda F: F["days"][6].update(sell={"1": [["TQQQ", .03, "익절"]]})); plant("sum", lambda F: F["acc"]["1"].update(eq=1.)); plant("price", lambda F: [x["eq"].update({k: v * .5 for k, v in x["eq"].items()}) for x in F["days"][6:]] + [acc(F)])
    F = copy.deepcopy(F0); F["days"].pop(); acc(F); o = go(F); x = next(x for x in o["sys"] if x["c"] == "day"); ok(x["s"] == "err" and x["act"] == "auto" and o["plan"][0] == ["fix", "day"] and o["ok"] == 0, "끝에서 빠진 날은 다음 기록이 이어 적는다")
    o2 = go(F0, None, {**o, "made_at": "2027-01-02T09:00+09:00"}, notes=[{"d": "2027-01-02", "ko": "앞"}, {"d": "2027-01-05", "ko": "뒤"}]); ok(next(x for x in o2["sys"] if x["c"] == "day").get("fixed") == 1 and o2["fixed"] == 1 and [z["ko"] for z in o2["notes"]] == ["뒤"], "지난주 오류가 나았으면 수정으로 적는다"); ok(st(o2)["past"] == "ok", "지난 줄이 그대로면 통과")
    F = copy.deepcopy(F0); F["days"][2]["eq"]["4"] += 1; ok("past" in [x["c"] for x in go(F, None, o)["sys"] if x["s"] == "err"], "지난 줄이 바뀌면 걸린다"); ok(st(go(F0, None, None, cal=lambda a, b: None))["day"] == "na", "달력이 없으면 확인 못 함")
    # 매매: 1번이 12-29에 사서 기한(3거래일)에, 4번은 보유 기간이 어긋난 기록
    c = R.COST["레버리지"]; net = lambda a, b: b / a * (1 - c - R.SEC) / (1 + c) - 1
    def trade(F, x, xp, why, no=1):
        r = net(50, xp); F["trades"].append({"no": no, "k": "TQQQ", "g": "tq", "d": 20261229, "x": x, "r": r, "why": why, "p": 50., "xp": xp}); i = {y["d"]: y for y in F["days"]}; i[20261228]["order"] = {str(no): [{"side": "buy", "k": "TQQQ", "g": "tq"}]}; i[20261229]["buy"] = {str(no): [{"k": "TQQQ", "g": "tq", "a": 2500., "p": 50.}]}; i[x]["sell"] = {str(no): [["TQQQ", r, why]]}; return F
    F = trade(copy.deepcopy(F0), 20270104, 46., "기한"); o = go(F); check(o); ok(o["n"] == 1 and o["due"]["n"] == 1 and o["loss"]["n"] == 1 and o["bad"]["k"] == "TQQQ" and o["good"] is None and o["err"] == 0, [x for x in o["sys"] if x["s"] == "err"]); ok(o["bots"][0]["T"] == 1 and o["bots"][0]["cost"] > 6 and o["kind"] == {"lev": [1, 0, o["bad"]["r"]]} and o["wait"] == 1 and o["plan"][-1] == ["after", 1], o["plan"]); ok(o["ok"] == 1, "규칙대로 난 손실은 오류가 아니다")
    ok("hold" in [x["c"] for x in go(trade(copy.deepcopy(F0), 20270105, 46., "기한"))["sys"] if x["s"] == "err"], "보유 기간이 규칙과 다르면 걸린다"); ok("hold" in [x["c"] for x in go(trade(copy.deepcopy(F0), 20261231, 50.5, "익절"))["sys"] if x["s"] == "err"], "목표가보다 낮은 익절은 걸린다")
    F = trade(copy.deepcopy(F0), 20270104, 46., "기한"); F["trades"][0]["r"] = .05; ok("price" in [x["c"] for x in go(F)["sys"] if x["s"] == "err"], "가격과 수익률이 다르면 걸린다")
    # 판 뒤 평가(변동폭 4%) — 경계와 순서
    Z = lambda c, h=None, **k: {"close": 100., "c": [1.] + c + [c[-1]] * (10 - len(c)), "h": [1.] + (h or c) + [(h or c)[-1]] * (10 - len(c)), "at": {"atr": .04, "m5": 1.01, "m20": .98, "hot": 0., **k}, "held": {"c": [1.1, 1.05, 1.], "hot": None, "brk": None}}; lo = {"r": -.05, "xp": 100., "why": "기한"}; hi = {"r": .03, "xp": 100., "why": "익절"}
    ok(verdict(lo, Z([1.01, 1.03, 1.06]))[0] == "early", "산 값 회복"); ok(verdict(lo, Z([.95, 1.06]))[0] == "flat", "먼저 내린 뒤 오른 것은 일찍 판 것이 아니다"); ok(verdict(lo, Z([1.041, 1.0]))[0] == "rebound", "반등"); ok(verdict(lo, Z([.97, .91]))[0] == "saved", "추가 폭락 피함"); ok(verdict(lo, Z([.97, .93]))[0] == "flat", "조금 내림"); ok(verdict(hi, Z([1.02, 1.05]))[0] == "fast" and verdict(hi, Z([1.02, 1.05]))[1]["up"] == 5., "빠른 익절"); ok(verdict(hi, Z([.95, 1.05]))[0] == "good", "먼저 내림"); ok(verdict(lo, {**Z([1.]), "c": [1.] * 8})[1] == 3, "아직 사흘 남음"); ok(verdict(lo, {**Z([1.]), "at": {}})[0] == "na", "변동폭이 없으면 평가하지 않는다")
    ok(clash(lo, Z([1.])) == ["up"], "오름세인데 기한이라 팔았다"); z = Z([1.], hot=1.); z["held"].update(hot=0, brk=1); ok(clash(lo, z) == ["hot", "brk"], "고점 신호와 지지선이 먼저 알렸다"); z["held"]["c"] = [.9, .95, 1.]; ok(clash(lo, z) == [], "먼저 알렸어도 더 비싸게 팔았으면 어긋남이 아니다")
    # 시험 원장 요약
    T = {"rules_sha": None, "seed": {k: 10000. for k in "1245"}, "redo": {"d": days[-1], "max": .01, "bad": {}}, "days": [{"d": 20261231, "n": 0}] + [{"d": d, "eq": {f"{a}{w}": 10100. for a in "1245" for w in "가나다라마"}} for d in days[4:]], "trades": [], "sig": [{"d": 20270104, "k": "AA", "g": "gold", "v": {"기간 절반": [.02, .01, .005, "기한", 3.]}}], "post": {}, "stage": [{"d": 20270108, "kind": "개별주", "v": "손절 걸기", "to": "후보"}]}
    o = go(F0, T); ok(o["trial"]["days"] == 5 and o["trial"]["rows"] == [["stock", "기간 절반", 1, 1., .5]] and o["trial"]["new"] == 1 and len(o["trial"]["acc"]) == 4 and o["trial"]["acc"][0][2] == 1. and st(o)["redo"] == "ok" and st(o)["trial"] == "ok" and o["plan"][0] == ["cand", "stock", "손절 걸기"], o["trial"]); T["redo"]["bad"] = {"20270105": {"1": 3.2}}; ok("redo" in [x["c"] for x in go(F0, T)["sys"] if x["s"] == "err"], "다시 계산한 값이 다르면 걸린다"); g = next(x for x in go(F0, T, {"asof": "2027-01-04", "sys": [{"c": "redo", "s": "err"}], "trial": {}})["sys"] if x["c"] == "redo"); ok(g["s"] == "err" and "old" not in g, g); g = next(x for x in go(F0, T, {"asof": "2027-01-05", "sys": [{"c": "redo", "s": "err"}], "trial": {}})["sys"] if x["c"] == "redo"); ok(g["s"] == "ok" and g["old"] == 1 and "fixed" not in g, ("이미 알린 날은 새 오류로 다시 세지 않고, 고쳤다고도 적지 않는다", g)); T["redo"] = {"d": days[-1], "max": 0., "bad": {}, "rev": {"20270106": {"1": 1.1}}}; g = next(x for x in go(F0, T)["sys"] if x["c"] == "redo"); ok(g["s"] == "ok" and g["rev"] == 1, ("나중에 고쳐진 가격은 오류가 아니다", g)); T["days"].pop(); ok(next(x for x in go(F0, T)["sys"] if x["c"] == "trial")["act"] == "auto", "시험 원장이 늦으면 다음 기록이 잇는다")
    ok(audit({"id": "wr-2026-12-26", "week": ["2026-12-21", "2026-12-25"]}, F0, None, R, RU, cal=cal, now=NOW).get("none") == 1, "기록이 없던 주")
    X = lambda d, tk, h, add=(): {"id": d, "tickers": tk, "low": 3, "out": 0, "added": list(add), "s": {"strong": {"5": [h * 10, h, 2.]}}}; U = {"made": "2027-01-08T22:40:00Z", "tickers": 12, "sets": {"all": {"s": {"strong": {"5": [610, 61, 9.]}}}}}; ix = [X("2027-01-02", 10, 60), X("2027-01-05", 11, 62, ["NEW1"]), X("2027-01-09", 12, 61, ["NEW2"])]
    ok(universe(U, ix, 20270104) == {"d": "2027-01-09", "tk": 12, "n": 610, "hit": 61, "net": 2., "low": 3, "out": 0, "add": ["NEW1", "NEW2"], "was": [10, 600, 60]}, ("종목군 재검증 요약은 지난주 결과와 견준다", universe(U, ix, 20270104))); ok(universe(None, [], 1) is None and universe(U, ix[:2], 20270104) is None, "자료가 없거나 서로 맞지 않으면 그 줄만 뺀다")
    Q = {"s": {k: [80, 55., 51., -.2, -3., "weak" if k == "gold" else "ok"] for k in ("strong", "multi", "strict", "gold", "cross")}, "code": ["weak:gold", "shift"], "add": {"since": "2027-01-02", "t": ["NEW1"], "same": {"strong": 98.2, "multi": 99., "strict": 97.}, "all": [[610, 61, 2.], [600, 61.2, 2.1]], "low": [], "few": ["NEW1"], "code": ["shift"]}}; full = lambda x, **k: {**x, **k, "s": {n: x["s"]["strong"] for n in ("base", "strong", "multi", "strict", "gold", "cross")}}; iq = [full(ix[0], c=2), ix[1], full(ix[2], c=2, q=Q)]; z = universe(U, iq, 20270104)
    ok(z["s"]["gold"] == [610, 61, 2., 60, 80, 55., 51., "weak"] and z["base"] == 61 and z["code"] == ["weak:gold", "shift"] and z["new"]["same"]["strong"] == 98.2 and z["was"] == [10, 600, 60] and "re" not in z, ("신호 품질과 새 종목 확인을 그대로 옮긴다", z)); iq[0].pop("c"); z = universe(U, iq, 20270104); ok(z["re"] == 1 and z["was"] is None and z["s"]["gold"][3] is None, ("세는 방법이 바뀐 주에는 지난주와 견주지 않는다", z)); iq[2]["q"] = {**Q, "add": None}; ok(universe(U, iq, 20270104)["new"] is None, "새 종목이 없는 주")
    print(f"[시험] {n}개 통과 — 정상/오류 심기 · 손실과 오류 구분 · 판 뒤 평가 · 신호와 어긋난 매매 · 시험 원장 요약")


def sample(path, broken=0):
    """화면 시험용 가상 점검 한 건(매매·판 뒤 평가·어긋난 매매·시험 원장이 모두 있는 주). 실제 기록이 아니며 임시 폴더에만 쓴다."""
    assert os.path.abspath(path).startswith(os.path.realpath(tempfile.gettempdir())), "임시 폴더에만 쓴다"
    R = mod("arfwd", "ar-forward.py"); RU = read(os.path.join(ROOT, "tools", "robot-trial-rules.json")); S = [20261228, 20261229, 20261230, 20261231, 20270104, 20270105, 20270106, 20270107, 20270108, 20270111, 20270112, 20270113, 20270114, 20270115]
    g = [.002, -.004, .01, .003, -.02, .005, .004, -.001, .006, .003, -.008, .004, .007, -.002]; q, c, v = [10000.], [10000.], {k: [10000.] for k in "1345"}
    for i, x in enumerate(g): q.append(round(q[-1] * (1 + x), 2)); c.append(round(c[-1] * (1.0001 if i not in (1, 3, 10, 11) else 1.021), 2)); [v[k].append(round(v[k][-1] * (1 + x - (.004 if k == "1" and i in (1, 2, 3, 8, 9) else 0)), 2)) for k in v]
    F = {"start": "2026-12-28", "seed": 10000., "rules_sha": "a", "names": {str(k): n for k, n in R.NAME.items()}, "days": [{"d": 20261224, "sig": {"g1": 3}, "order": {}, "late": 0}] + [{"d": d, "eq": {"1": v["1"][i + 1], "2": c[i + 1], "3": v["3"][i + 1], "4": v["4"][i + 1], "5": v["5"][i + 1], "QQQ": q[i + 1]}, "buy": {}, "sell": {}, "miss": {}, "sig": {"g1": 2 if i < 6 else 3}, "order": {}, "late": 0} for i, d in enumerate(S)], "trades": []}; at = {x["d"]: x for x in F["days"]}; post = {}

    def trade(no, k, g_, b, x, xp, why, c_=None, h_=None, **z):
        cost = R.COST["레버리지"]; r = xp / 50 * (1 - cost - R.SEC) / (1 + cost) - 1; i = [y["d"] for y in F["days"]].index(b); F["trades"].append({"no": no, "k": k, "g": g_, "d": b, "x": x, "r": r, "why": why, "p": 50., "xp": xp}); F["days"][i - 1]["order"].setdefault(str(no), []).append({"side": "buy", "k": k, "g": g_}); at[b]["buy"].setdefault(str(no), []).append({"k": k, "g": g_, "a": 2500., "p": 50.}); at[x]["sell"].setdefault(str(no), []).append([k, r, why])
        n = len([d for d in S if d > x]); C_ = [1.] + (c_ or [1.]) + [(c_ or [1.])[-1]] * 20; post[f"{no}|{k}|{b}"] = {"x": x, "why": why, "r": r, "close": xp, "held": {"c": [1.1, 1.06, 1.], "h": [], "l": [], "hot": None, "brk": None, **z.get("held", {})}, "at": {"atr": .05, "m5": 1., "m20": 1.04, "hot": 0., **z.get("at", {})}, "c": C_[:n + 1], "h": C_[:n + 1]}
    trade(1, "TQQQ", "tq", 20261228, 20261231, 47.1, "기한", [1.02, 1.08, 1.1]); trade(2, "BULZ", "bu", 20261229, 20261231, 52.7, "익절", [1.02, 1.03, 1.09, 1.12]); trade(1, "TQQQ", "tq", 20270108, 20270113, 46.2, "기한", held={"brk": 0}, at={"m5": 1.03, "m20": .97}); trade(2, "BULZ", "bu", 20270111, 20270112, 52.6, "익절"); at[20270112]["order"]["4"] = [{"side": "buy", "k": "NVDA", "g": "gold"}]; at[20270113]["miss"]["4"] = [["NVDA", "오늘 거래 없음"]]
    F["acc"] = {k: {"held": [], "eq": F["days"][-1]["eq"][k]} for k in "12345"}; w = dict(zip("가나다라마", (-31., 18., 42.5, 7., -12.)))
    sig = [{"d": S[4 + i % 7], "k": f"T{i}", "g": ["gold", "care", "tq", "strong", "bu"][i % 5], "v": {n: [round(.01 + .004 * ((i * (j + 2)) % 7 - 3), 4), .01, .001, "기한", 3.] for j, n in enumerate(RU["signals"]["variants"]) if j < 9 or i % 5 in (2, 4)}} for i in range(23)]
    T = {"rules_sha": None, "start": RU["start"], "copy": 20261231, "seed": {k: F["days"][4]["eq"][k] for k in "1245"}, "redo": {"d": S[-1], "max": .01, "bad": {}}, "days": [{"d": 20261231, "n": 0}] + [{"d": d, "eq": {f"{a}{n}": round(at[d]["eq"][a] + x * i / 9 * (2 if a == "1" else 1), 2) for a in "1245" for n, x in w.items()}} for i, d in enumerate(S[4:])], "trades": [], "sig": sig, "post": post, "stage": [{"d": 20270115, "kind": "레버리지 ETF", "v": "기간 두 배", "to": "후보"}]}
    if broken: at[20270106]["eq"]["3"] += 40
    o = audit({"id": "wr-2027-01-16", "week": ["2027-01-11", "2027-01-15"]}, F, T, R, RU, None, [{"d": "2027-01-12", "ko": "시험용 수정 기록이에요.", "en": "A sample fix."}], lambda a, b: [d for d in S if a <= d <= b], None, dt.datetime(2027, 1, 16, 8, 40, tzinfo=KST)); check(o)
    json.dump(o, open(path, "w", encoding="utf-8"), ensure_ascii=False, separators=(",", ":")); return o, F, T


def main():
    ap = argparse.ArgumentParser(); ap.add_argument("--repo", default=ROOT); ap.add_argument("--id"); ap.add_argument("--out"); ap.add_argument("--missing"); ap.add_argument("--selftest", action="store_true"); ap.add_argument("--sample"); ap.add_argument("--broken", type=int, default=0); a = ap.parse_args()
    if a.missing: return print(missing(a.missing))
    if a.selftest: return selftest()
    if a.sample: o, F, T = sample(a.sample, a.broken); return [json.dump(x, open(a.sample + y, "w", encoding="utf-8"), ensure_ascii=False, default=float) for x, y in ((F, ".forward"), (T, ".trial"))] and print(o["err"], [x["c"] for x in o["sys"] if x["s"] == "err"])
    assert a.id, "--id 가 필요하다"; make(a.repo, a.id, a.out)


if __name__ == "__main__": main()
