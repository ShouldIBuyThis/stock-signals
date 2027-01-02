#!/usr/bin/env python3
"""로봇 개선 후보 시험 원장(연구 자료 · 원장 아님 · 실제 주문 없음) — 규칙은 tools/robot-trial-rules.json에 고정.

실제 모의운영 장부(backtest/robot-forward.json)는 읽기만 한다. 결과는 backtest/robot-trial.json 한 파일에만 덧붙인다.
  ① 계좌: 로봇 1·2·4·5를 2026-12-31 장부 그대로 복사해, 파는 방법(가~라)이나 금액(마)만 바꿔 날마다 같이 굴린다.
  ② 신호: 로봇이 저장한 신호마다 지금 규칙과 바꾼 규칙 12가지를 나란히 잰다. 정한 날이 지나 끝난 값은 다시 고치지 않는다.
  ③ 대조: 같은 가격으로 실제 장부를 처음부터 다시 계산해 저장된 값과 맞는지 본다(주간 자체 점검이 읽는다).
  ④ 매도 뒤: 실제 장부에서 판 거래의 전후 주가와 그날의 지지·저항·고점 신호를 남긴다(주간 자체 점검이 읽는다).
사용(로봇 전진 기록이 끝난 뒤 CI에서):
  python tools/robot-trial.py --run /tmp/fwd --book backtest/robot-forward.json --trial backtest/robot-trial.json
  python tools/robot-trial.py --selftest
"""
import argparse
import copy
import hashlib
import importlib.util
import json
import math
import os
import pickle
import sys

import numpy as np
import pandas as pd

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


def mod(n, f): sp = importlib.util.spec_from_file_location(n, os.path.join(ROOT, "tools", f)); m = importlib.util.module_from_spec(sp); sys.modules[n] = m; sp.loader.exec_module(m); return m


A = mod("arf", "ar-forward.py"); L = A.L
RULES = os.path.join(ROOT, "tools", "robot-trial-rules.json")
RU = json.load(open(RULES, encoding="utf-8")); NOW, KINDS = RU["signals"]["now"], RU["signals"]["kind"]; VAR = list(RU["signals"]["variants"]); WAYS = list(RU["accounts"]["ways"]); EXIT = WAYS[:4]; BOTS = RU["accounts"]["robots"]; COPY = RU["copy"]
FUND, SEC, SUB, CAP, HALF_CAP = A.FUND, A.SEC, L.SUB, 60, 20
TPX = {"gold": .10, "strong": .10, "care": .05, "ai": .05, "tq": .05, "bu": .03, "qld": .10}         # '익절 바꾸기'
LISTS = ("gold", "strong", "care", "ai", "tq", "bu", "qld"); TK = {"tq": "TQQQ", "bu": "BULZ", "qld": "QLD"}
ORD = lambda M, n: M if n else 20


# ══ 지표 — 그날 종가까지의 값만. 모두 그날 종가로 나눈 비율 ══
def indicators(f):
    """시·고·저·종가 표 → 날짜마다 {m5, m20, atr, lo(20일 최저), hi(20일 최고), hot(3거래일 안 RSI 70↑), rsi}."""
    H, Lo, C = (f[x].to_numpy(float) for x in ("High", "Low", "Close")); s = pd.Series(C); r = pd.Series(L.rsi(C)); r[:14] = np.nan
    return pd.DataFrame({"m5": s.rolling(5).mean().to_numpy() / C, "m20": s.rolling(20).mean().to_numpy() / C, "atr": L.atr(H, Lo, C) / C, "lo": pd.Series(Lo).rolling(20).min().to_numpy() / C, "hi": pd.Series(H).rolling(20).max().to_numpy() / C, "hot": (r.rolling(3, min_periods=1).max() >= 70).to_numpy().astype(float), "rsi": r.to_numpy()}, index=f.index)


def aim(z):
    """기한날 종가(=1)에서 지지선과 '라'의 반등가를 정한다. buy = 산 값 ÷ 그날 종가."""
    line = z["lo"] - .5 * z["atr"]; return line, lambda buy: min([x for x in (buy, z["m20"]) if x > 1] or [1 + 1.5 * z["atr"]])


def decide(way, k, left, m, line, z, new, M):
    """기한날(k=0)부터 날마다 종가에. m = 그날 종가, line = 지지선(같은 단위). → (다음 시가에 팔 까닭 | '끝' | None, 남은 연장)"""
    if k >= CAP or (way == "라" and k >= HALF_CAP): return "끝", left
    if way == "가": return ("추세 악화" if (1 < z["m20"] and z["m5"] < z["m20"]) or (z["hot"] and 1 < z["m5"]) else None), left
    if way in "나라": return ("지지선 붕괴" if m < line else None), left
    if k % M: return None, left
    if not left: return "끝", 0
    return (None, left - 1) if m >= line and (1 > z["m5"] or new) else ("반등 기대 약함", left)


# ══ ① 계좌: ar-forward.step()과 같은 순서·비용, 파는 방법만 다르다 ══
def step(s, day, base, px, orders, way="지금", ind=None, new=lambda h: False, half=1.):
    """way '지금'이면 ar-forward.step()과 똑같다(시험에서 확인). half = 한 번에 사는 돈의 배율(마 = 0.5, 자리는 그만큼 늘린다)."""
    bought, sold, miss = [], [], []; f = s["V"] * (1 + base[0]) + s["back"] * (1 - FUND); tot = f + sum(h["v"] for h in s["held"]); s["V"], s["back"] = f, 0.

    def close(h, val, why, at, later, part=1.):
        g = val * part * (1 - h["c"] - SEC); s["V" if not later else "back"] += g * (1 if later else 1 - FUND); a = h["a"] * part
        sold.append({"k": h["k"], "g": h["g"], "d": h["d"], "x": day, "r": round(g / a - 1, 6), "why": why, "p": h["p"], "xp": at, **({"j": h["j"]} if h.get("j") else {}), **({"f": .5} if h.get("cut") or part < 1 else {})})
        if part < 1: h["a"] -= a; h["v"] *= 1 - part; h["cut"] = 1
        else: h["done"] = True

    def follow(h, q, k):                            # 기한날 종가부터: 방법에 따라 더 들지, 다음 시가에 팔지
        why, h["left"] = decide(way, k, h["left"], h["m"], h["line"], ind(h["k"]), new(h), 10 if A.KIND[h["g"]][3] else 20)
        if why == "끝": close(h, h["v"], "기간 끝", q["raw"][1], True)
        elif why: h["go"] = why
    for h in s["held"]:
        if h.get("go"): q = px(h["k"]); close(h, h["v"] * q["o"], h["go"], q["raw"][0], False)
    s["held"] = [h for h in s["held"] if not h.get("done")]
    for o in orders:
        w, n, _, _, ck = A.KIND[o["g"]]; n = n if n == 1 else round(n / half); w *= half; sl = A.SLOT.get(o["g"], o["g"]); q = px(o["k"]); c = A.COST[ck]
        if any(h["k"] == o["k"] for h in s["held"]): miss.append([o["k"], "이미 보유"]); continue
        if sum(A.SLOT.get(h["g"], h["g"]) == sl for h in s["held"]) >= n: miss.append([o["k"], "자리 없음"]); continue
        if not q["ok"]: miss.append([o["k"], "거래 없음"]); continue
        a = min(tot * w, s["V"] * (1 - FUND))
        if a < tot * .01: miss.append([o["k"], "남은 돈 없음"]); continue
        s["V"] -= a / (1 - FUND); s["held"].append({"k": o["k"], "g": o["g"], "d": day, "p": q["raw"][0], "a": a, "v": a / (1 + c), "m": None, "n": 0, "c": c}); bought.append({"k": o["k"], "g": o["g"], "a": round(a, 2), "p": q["raw"][0]})
    s["V"] *= 1 + base[1]
    for h in s["held"]:
        q = px(h["k"]); _, _, N, tp, _ = A.KIND[h["g"]]; h["n"] += 1; first = h["m"] is None; b = 1 / q["o"] if first else h["m"]; val = lambda x: h["v"] * (x / q["o"] if first else x)
        hit = lambda t, why: close(h, val(t / b), why, q["raw"][0] and round(q["raw"][0] * t / (q["o"] * b), 4), True)
        if tp and q["h"] * b > (1 + tp) * (1 + SUB): hit((1 + tp) if first else max(q["o"] * b, 1 + tp), "익절"); continue
        if h.get("t2") and q["h"] * b > h["t2"] * (1 + SUB): hit(max(q["o"] * b, h["t2"]), "반등가 도달"); continue
        h["v"], h["m"] = val(q["c"]), b * q["c"]; bull = h["g"] == "bull"
        if h.get("j"): h["nj"] += 1; follow(h, q, h["nj"])
        elif N and h["n"] >= (N if bull else N + 1):
            if way in ("지금", "마"):
                if bull: h["go"] = "기한"
                else: close(h, h["v"], "기한", q["raw"][1], True)
                continue
            line, t2 = aim(ind(h["k"])); h.update(j=day, nj=0, left=3, line=line * h["m"])
            if way == "라": h["t2"] = t2(1 / h["m"]) * h["m"]; close(h, h["v"], "기한(절반)", q["raw"][1], True, .5)
            follow(h, q, 0)
    s["held"] = [h for h in s["held"] if not h.get("done")]; s["eq"] = s["V"] + s["back"] + sum(h["v"] for h in s["held"]); assert s["V"] > -1e-6 * s["eq"], "현금이 음수"; return bought, sold, miss


# ══ ② 신호마다 지금 규칙과 바꾼 규칙 ══
def plan(g, v):
    """→ (사는 법, 기한, 익절, 손절?, 절반 먼저?, 기한 뒤 방법, 재는 기간)"""
    N, tp = NOW[g]; z = ["시가", N, tp, 0, 0, None]
    if v in ("하루 늦게", "지정가", "두 번 나눠 사기"): z[0] = v
    elif v == "익절 바꾸기": z[2] = TPX[g]
    elif v == "손절 걸기": z[3] = 2.
    elif v == "기간 절반": z[1] = math.ceil(N / 2)
    elif v == "기간 두 배": z[1] = 2 * N
    elif v == "절반 먼저 팔기": z[4] = 1.5
    elif v in EXIT: z[5] = v
    return z + [max(z[1], N) + {"하루 늦게": 1, "지정가": 3, "두 번 나눠 사기": 5 if N > 5 else 1}.get(v, 0) + 1 + (CAP + 1 if v in EXIT else 0)]


def trade(P, s, pl, new=lambda i: False):
    """P = {o, h, l, c: 배열, ind: 지표 배열}. 신호 날 s. → [(몫, 산 자리, 산 값, 판 자리, 판 값, 시가에 팔았나, 까닭)], 사지 못했으면 []. 자료는 s+1+재는 기간까지 있어야 한다."""
    o, h, l, c, I = P["o"], P["h"], P["l"], P["c"], P["ind"]; how, N, tp, sl, hf, way, _ = pl; e = s + 1; z = lambda i: {k: I[k][i] for k in I}
    if how == "지정가":
        lim = c[s] - .5 * I["atr"][s] * c[s]; buy = [(1., i, min(o[i], lim)) for i in range(e, e + 3) if l[i] < lim * (1 - SUB)][:1]; end = None
    elif how == "두 번 나눠 사기": g = 5 if N > 5 else 1; buy = [(.5, e, o[e]), (.5, e + g, o[e + g])]; end = e + N
    else: i = e + (how == "하루 늦게"); buy, end = [(1., i, o[i])], None
    out = []
    for f, i, p in buy:
        last = i + N if end is None else end; stop = p - sl * I["atr"][s] * c[s] if sl else 0; top = p + hf * I["atr"][s] * c[s] if hf else 0; go = None; k = i; rest = f; lim_in = how == "지정가" and p < o[i]
        while True:
            if go: out.append((rest, i, p, k, o[k], 1, go)); break
            tgt = p * (1 + tp) if tp else 0; see = not (k == i and lim_in)                    # 지정가로 산 날은 그날 고가가 산 뒤의 것인지 알 수 없어 익절을 세지 않는다
            if tp and see and h[k] > tgt * (1 + SUB): out.append((rest, i, p, k, tgt if k == i else max(o[k], tgt), 0, "익절")); break
            if top and see and rest == f and h[k] > top * (1 + SUB): out.append((f / 2, i, p, k, top if k == i else max(o[k], top), 0, "절반 익절")); rest = f / 2
            if k >= last: break
            if sl and c[k] < stop: go = "손절"
            k += 1
        if out and out[-1][1] == i and k <= last and (go or out[-1][6] == "익절"): continue
        j = last
        if way is None: out.append((rest, i, p, j, c[j], 0, "기한")); continue
        line, t2 = aim(z(j)); line *= c[j]; up = t2(p / c[j]) * c[j]; left = 3
        if way == "라": out.append((rest / 2, i, p, j, c[j], 0, "기한(절반)")); rest /= 2
        k = 0
        while True:
            why, left = decide(way, k, left, c[j + k], line, z(j + k), new(j + k), 10 if tp else 20)
            if why == "끝": out.append((rest, i, p, j + k, c[j + k], 0, "기간 끝")); break
            k += 1; q = j + k
            if why: out.append((rest, i, p, q, o[q], 1, why)); break
            if tp and h[q] > p * (1 + tp) * (1 + SUB): out.append((rest, i, p, q, max(o[q], p * (1 + tp)), 0, "익절")); break
            if way == "라" and h[q] > up * (1 + SUB): out.append((rest, i, p, q, max(o[q], up), 0, "반등가 도달")); break
    return out


def worth(legs, Q, e, T, c):
    """신호 다음 날(e) 시가의 1원이 T일 종가에 얼마가 됐나. 안 들고 있는 동안은 QQQ. → (값, 그동안 놓친 QQQ 수익, 들고 있은 날)."""
    gq = Q["c"][T] / Q["o"][e]; v = h = n = 0.; w = 0.
    for f, i, p, k, x, op, _ in legs:
        buy = Q["o"][i]; sell = Q["o"][k] if op else Q["c"][k]; v += f * (1 - FUND) / (1 + c) * x / p * (1 - c - SEC) * (1 - FUND) * (buy / Q["o"][e]) * (Q["c"][T] / sell); h += f * (sell / buy - 1); n += f * (k - i + (not op)); w += f
    return v + (1 - w) * gq, h, n


def beta(x, q, i):
    a = max(1, i - 249); r, m = x[a:i + 1] / x[a - 1:i] - 1, q[a:i + 1] / q[a - 1:i] - 1; k = np.isfinite(r) & np.isfinite(m); r, m = np.clip(r[k], -.5, .5), m[k]; return float(np.clip(np.cov(r, m)[0, 1] / m.var(ddof=1), 0, 6)) if k.sum() >= 60 else 1.


def names(row):
    """장부 한 줄 → 신호 목록. 레버리지는 켜짐(0/1)을 종목 이름으로."""
    s = row["sig"]; return {g: ([TK[g]] if s["vxn" if g == "qld" else g] else []) if g in TK else list(s.get(g) or []) for g in LISTS}


def fresh_signals(rows, i):
    """i번째 줄에서 전날 없던 신호. 같은 날 같은 종목은 한 번만(먼저 적힌 종류)."""
    a, b = names(rows[i]), names(rows[i - 1]) if i else {g: [] for g in LISTS}; out, seen = [], set()
    for g in LISTS:
        k = [t for t in a[g] if t not in (b[g] if g != "ai" else [])][:10]
        out += [(g, t) for t in k if t not in seen]; seen |= set(k)
    return out


# ══ 판정 — 규칙 파일의 judge ══
def ptest(x, b):
    """묶음(한 주·한 달)마다 더해 잰 한쪽 p. 묶음이 2개보다 적으면 1."""
    from scipy import stats
    x = np.asarray(x, float); u = sorted(set(b)); G = len(u)
    if G < 2 or len(x) < 2: return 1.
    m = x.mean(); s = np.array([(x[[q == g for q in b]] - m).sum() for g in u]); se = math.sqrt((s ** 2).sum() * G / (G - 1)) / len(x); return float(stats.t.sf(m / se, G - 1)) if se > 0 else float(m <= 0)


def block(d, T): return d // 100 if T > 10 else tuple(pd.Timestamp(A.iso(d)).isocalendar()[:2])


def pairs(tr, kind, v, since=0):
    """끝난 짝 [신호 날, 지금과의 차이, 시장 몫을 뺀 차이, 묶음]. 짧은 것과 긴 것이 섞이면 모두 긴 쪽(한 달)으로 묶는다."""
    Z = [x for x in tr["sig"] if KINDS[x["g"]] == kind and v in x["v"] and x["d"] > since]; T = max((plan(x["g"], v)[6] for x in Z), default=0)
    return [(x["d"], x["v"][v][0] - x["v"][v][1], x["v"][v][2], block(x["d"], T)) for x in Z]


def measure(z):
    d = [q[1] for q in z]; n = len(z); g = len({q[3] for q in z}); c = [q[2] for q in z]; h = n // 2; return {"n": n, "b": g, "m": round(float(np.mean(d)), 6) if n else None, "a": round(float(np.mean(c)), 6) if n else None, "p": round(ptest(c, [q[3] for q in z]), 5) if n > 1 else None, "h": [round(float(np.mean(d[:h])), 6), round(float(np.mean(d[h:])), 6)] if n > 1 else None}


def acct_ok(tr, way, kind, fwd):
    """그 종류를 사는 로봇의 시험 계좌가 수익률·낙폭 모두 지금 로봇보다 나쁘지 않은가."""
    no = {"개별주": (4, 5), "일반 ETF": (5,), "레버리지 ETF": (1, 2)}[kind]; dd = lambda e: float((np.array(e) / np.maximum.accumulate(e) - 1).min())
    for n in no:
        a, b = [r["eq"][f"{n}{way}"] for r in tr["days"] if "eq" in r], [fwd[r["d"]][str(n)] for r in tr["days"] if "eq" in r]
        if a[-1] < b[-1] or dd(a) < dd(b): return False
    return True


def judge(tr, fwd):
    """주 마지막 거래일에만. 새로 정해진 것을 tr['stage']에 덧붙인다(지난 줄은 고치지 않는다)."""
    d = tr["days"][-1]["d"]; n = sum("eq" in x for x in tr["days"]); S = tr["stage"]; add = []; last = {}
    for x in S: last[(x["kind"], x["v"])] = x
    idx = {x["d"]: i for i, x in enumerate(tr["days"])}
    for kind in sorted(set(KINDS.values())):
        for v in VAR:
            p = last.get((kind, v))
            if v in EXIT:
                if p or n < 252: continue
                z = measure(pairs(tr, kind, v))
                if z["n"] < 30 or z["b"] < 8: continue
                ok = z["m"] > 0 and z["a"] > 0 and z["p"] < .05 / 12 and acct_ok(tr, v, kind, fwd); add.append({"d": d, "kind": kind, "v": v, "to": "통과" if ok else "탈락", **z}); continue
            if p is None:
                z = measure(pairs(tr, kind, v))
                if z["n"] >= 30 and z["b"] >= 8 and z["m"] > 0 and z["a"] > 0 and z["p"] < .05 and min(z["h"]) > 0: add.append({"d": d, "kind": kind, "v": v, "to": "후보", **z})
            elif p["to"] == "후보" and len(tr["days"]) - 1 - idx.get(p["d"], 0) >= 126:
                z = measure(pairs(tr, kind, v, p["d"]))
                if z["n"] < 30 or z["b"] < 8: continue
                k = len({x["v"] for x in S if x["kind"] == kind and x["to"] == "후보"}); ok = z["m"] > 0 and z["a"] > 0 and z["p"] < .05 / k; add.append({"d": d, "kind": kind, "v": v, "to": "통과" if ok else "탈락", **z})
    if n >= 252:
        for no in BOTS:
            if ("로봇", f"{no}마") in last: continue
            R = [r for r in tr["days"] if "eq" in r]; a, b = (np.array([10000.] + e) for e in ([r["eq"][f"{no}마"] for r in R], [fwd[r["d"]][str(no)] for r in R])); a[0] = b[0] = tr["seed"][str(no)]; q = a[1:] / a[:-1] - b[1:] / b[:-1]; f = lambda e: (e[-1] / e[0] - 1) / max(1e-9, -float((e / np.maximum.accumulate(e) - 1).min())); pv = ptest(q, [r["d"] // 100 for r in R]); add.append({"d": d, "kind": "로봇", "v": f"{no}마", "to": "통과" if f(a) > f(b) and q.mean() > 0 and pv < .05 / 4 else "탈락", "n": len(q), "m": round(float(q.mean()), 8), "p": round(pv, 5)})
    S += add; return add


# ══ 장부 ══
def sha(p): return hashlib.sha256(open(p, "rb").read()).hexdigest()[:16]


def load(path, bk):
    if os.path.exists(path): return json.load(open(path, encoding="utf-8"))
    row = next(x for x in bk["days"] if x["d"] == COPY); eq = row["eq"]; assert not any(x["d"] <= COPY for x in bk["trades"]) and all(not x.get("buy") for x in bk["days"] if x["d"] <= COPY), "복사하는 날까지 산 것이 있으면 이 방식으로 시작할 수 없다"
    acc = {f"{no}{w}": {"V": eq[str(no)], "back": 0., "held": [], "eq": eq[str(no)]} for no in BOTS for w in WAYS}
    return {"note": "로봇 개선 후보 시험 원장(연구 자료 · 원장 아님 · 실제 주문 없음). 실제 모의운영 장부(robot-forward.json)와 다른 기록이다. 지난 날의 줄은 고치지 않는다.", "rules_sha": sha(RULES), "start": RU["start"], "copy": COPY, "seed": {str(no): eq[str(no)] for no in BOTS}, "acc": acc, "redo": None, "days": [], "trades": [], "sig": [], "post": {}, "stage": []}


def save(tr, path):
    j = lambda v: json.dumps(v, ensure_ascii=False, separators=(",", ":"), default=lambda x: x.item()); t = "{\n" + ",\n".join(f"{j(k)}:" + ("[\n" + ",\n".join(j(x) for x in v) + "\n]" if k in ("days", "trades", "sig", "stage") and v else "{\n" + ",\n".join(f"{j(a)}:{j(b)}" for a, b in v.items()) + "\n}" if k in ("acc", "post") and v else j(v)) for k, v in tr.items()) + "\n}\n"; json.loads(t); open(path + ".tmp", "w", encoding="utf-8").write(t); os.replace(path + ".tmp", path)


def board(frames, day):
    """종목 → 기준 달력에 맞춘 시·고·저·종가와 지표(거래 없는 날은 전날 종가)."""
    memo = {}

    def f(k):
        if k in memo: return memo[k]
        if k not in frames: memo[k] = None; return None
        g = frames[k]; I = indicators(g).reindex(day).ffill(); g = g.reindex(day); c = g["Close"].ffill().to_numpy(float); pc = np.r_[np.nan, c[:-1]]; x = lambda n, z: np.where(np.isfinite(g[n].to_numpy(float)), g[n].to_numpy(float), z)
        memo[k] = {"o": x("Open", pc), "h": x("High", c), "l": x("Low", c), "c": c, "on": np.isfinite(g["Close"].to_numpy(float)), "ind": {n: I[n].to_numpy(float) for n in I}, "raw": (g["ro"].to_numpy(float), g["raw"].to_numpy(float)) if "ro" in g else None}; return memo[k]
    return f


def flat(q, P):
    """자료가 끊긴 종목은 값이 그대로라고 보고 새로 사지 않는다."""
    return lambda k: q(k) if k in P.ix else {"o": 1., "h": 1., "l": 1., "c": 1., "raw": (None, None), "ok": False}


def recheck(tr, bk, P, day, cash, fresh):
    """실제 장부의 새 날을 전날 장부 상태에서 다시 계산해 적힌 잔고와 견준다. 장부는 고치지 않는다.
    같은 실행에서 받은 가격이면 2센트 넘는 차이는 모두 계산 오류(bad). 나중에 이어 적는 날은 야후가 그사이 가격을 고쳤을 수 있어 잔고의 0.1% 안이면 원자료 수정(rev)으로 따로 적는다.
    (2026-12-28 QQQ 시가가 기록 뒤 676.04 → 676.19달러로 바뀐 실제 사례)"""
    ix = {int(d): i for i, d in enumerate(day)}; rows = bk["days"]; z = tr.get("redo") or {"d": COPY, "max": 0., "bad": {}, "rev": {}}; k = tr.get("chk")
    if not k: eq = next(x for x in rows if x["d"] == COPY)["eq"]; k = {"d": COPY, "acc": {no: {"V": eq[no], "back": 0., "held": [], "eq": eq[no]} for no in bk["names"]}}
    acc = copy.deepcopy(k["acc"])
    for y, row in zip(rows, rows[1:]):
        d = row["d"]
        if d <= k["d"]: continue
        i = ix[d]; q = flat(A.quote(P, i), P); b = (float(P.on[i, P.ix["QQQ"]]), float(P.id[i, P.ix["QQQ"]])); od = y.get("order") or {}; same = fresh(row)
        for no, s in acc.items():
            v = row["eq"][no]; A.step(s, d, (float(cash[i]), 0.) if int(no) in A.CASH else b, q, od.get(no, [])); g = round(float(s["eq"] - v), 2)
            if abs(g) <= .02: z["max"] = max(z["max"], abs(g)); continue
            rev = not same and abs(g) <= .001 * v; z["rev" if rev else "bad"].setdefault(str(d), {})[no] = g
            if not rev: z["max"] = max(z["max"], abs(g)); continue
            u = v / s["eq"]; s.update(V=s["V"] * u, back=s["back"] * u, held=[{**h, "a": h["a"] * u, "v": h["v"] * u} for h in s["held"]])
        z["d"] = d
    tr["redo"] = z; tr["chk"] = {"d": rows[-1]["d"], "acc": copy.deepcopy(bk["acc"])}


def update(tr, bk, frames, day, cash, lost=(), fresh=lambda row: True):
    """실제 장부에 적힌 날까지 하루씩 이어 붙인다."""
    ix = {int(d): i for i, d in enumerate(day)}; P = L.Panel(frames, day); P.raw = {t: {int(a): (round(float(o), 4), round(float(c), 4)) for a, o, c in zip(f.index, f["ro"], f["raw"])} for t, f in frames.items()}; B = board(frames, day); rows = bk["days"]; pos = {r["d"]: i for i, r in enumerate(rows)}; have = {r["d"] for r in tr["days"]}; add = 0
    recheck(tr, bk, P, day, cash, fresh)
    on_list = lambda g, k, i: any(k in names(rows[x])[{"bull": "ai"}.get(g, g)] and k not in names(rows[x - 1])[{"bull": "ai"}.get(g, g)] for x in range(max(1, i - 4), i + 1))
    for n, row in enumerate(rows):
        d = row["d"]
        if d < COPY or d in have: continue
        i = ix[d]; new = {"d": d}
        if d > COPY:                                # 복사한 날은 신호만 읽는다
            q = flat(A.quote(P, i), P); b = (float(P.on[i, P.ix["QQQ"]]), float(P.id[i, P.ix["QQQ"]])); rf = float(cash[i]); y = rows[n - 1]; ind = lambda k: {a: v[i] for a, v in B(k)["ind"].items()} if B(k) else dict.fromkeys(("m5", "m20", "atr", "lo", "hi", "hot", "rsi"), math.nan); new.update(eq={}); hist = {"buy": {}, "sell": {}, "miss": {}}
            sg = {**y["sig"], "ai": [], "under": [], "bull": [o["k"] for o in (y.get("order") or {}).get("5", []) if o["g"] == "bull" and o["side"] == "buy"]}
            for key, s in tr["acc"].items():
                no, way = int(key[0]), key[1:]; od = [o for o in A.want(no, {"held": [{**h, "n": 0} for h in s["held"]]}, sg) if o["side"] == "buy"]; x, y_, m = step(s, d, (rf, 0.) if no in A.CASH else b, q, od, way, ind, lambda h: on_list(h["g"], h["k"], n), .5 if way == "마" else 1.); new["eq"][key] = round(s["eq"], 2); tr["trades"] += [{"a": key, **t} for t in y_]
                for a, v in (("buy", [t["k"] for t in x]), ("sell", [[t["k"], t["r"], t["why"]] for t in y_]), ("miss", m)):
                    if v: hist[a][key] = v
            new.update({a: v for a, v in hist.items() if v})
        sigs = fresh_signals(rows, n); tr["sig"] += [{"d": d, "k": k, "g": g, "z": row["sig"]["g1"], "v": {}} for g, k in sigs]; new["n"] = len(sigs); tr["days"].append(new); add += 1
        if row["sig"].get("week"): settle(tr, B, ix, day, rows, lost); judge(tr, {r["d"]: r["eq"] for r in rows if "eq" in r})
    settle(tr, B, ix, day, rows, lost); after_sale(tr, bk, B, ix, day); return add


def settle(tr, B, ix, day, rows, lost):
    """재는 기간이 끝난 짝만 값을 적는다. 이미 적은 값은 건드리지 않는다. 마지막으로 적힌 날(tr)까지만 본다."""
    end = ix[tr["days"][-1]["d"]]; Q = B("QQQ"); cost = {"gold": "주식", "strong": "주식", "care": "ETF", "ai": "ETF"}; pos = {r["d"]: i for i, r in enumerate(rows)}
    for x in tr["sig"]:
        if len(x["v"]) == len(VAR) or x.get("lost"): continue
        p = B(x["k"]); s = ix[x["d"]]
        if p is None or not np.isfinite(p["c"][s]): x["lost"] = tr["days"][-1]["d"] if x["k"] in lost or p is None else 0; x.pop("lost") if not x["lost"] else None; continue
        if not p["on"][max(s, end - 9):end + 1].any(): x["lost"] = int(day[end]); continue          # 10거래일 넘게 거래가 없다(상장폐지·수집 끊김) — 남은 비교는 하지 않고 건수만 센다
        g = x["g"]; c = A.COST[cost.get(g, "레버리지")]; x.setdefault("b", round(beta(p["c"], Q["c"], s), 3)); new = lambda i: on_list(rows, pos, int(day[i]), g, x["k"])
        for v in VAR:
            pl = plan(g, v); T = s + 1 + pl[6]
            if v in x["v"] or T > end: continue
            a, b = trade(p, s, pl, new), trade(p, s, plan(g, None), new); (va, ha, na), (vb, hb, _) = worth(a, Q, s + 1, T, c), worth(b, Q, s + 1, T, c); x["v"][v] = [round(va - 1, 6), round(vb - 1, 6), round(va - vb - (x["b"] - 1) * (ha - hb), 6), a[-1][6] if a else "안 삼", round(na, 1)]


def on_list(rows, pos, d, g, k):
    i = pos.get(d); return i is not None and any(k in names(rows[x])[g] and k not in names(rows[x - 1])[g] for x in range(max(1, i - 4), i + 1))


def broke(p, b, x):
    """들고 있는 동안(산 날 b ~ 판 날 x) 고점 신호가 처음 켜진 날과, 종가가 전날까지의 20거래일 최저가 아래로 처음 내려간 날(산 날 = 0, 없으면 None)."""
    I, c = p["ind"], p["c"]; lo = I["lo"] * c; one = lambda f: next((i - b for i in range(b, x + 1) if f(i)), None); return {"hot": one(lambda i: I["hot"][i] == 1), "brk": one(lambda i: i > 0 and c[i] < lo[i - 1])}


def after_sale(tr, bk, B, ix, day):
    """실제 장부에서 판 거래의 산 날부터 판 뒤 60거래일까지(판 값 = 1). 판 날의 지지·저항·고점 신호는 처음 적을 때 고정한다."""
    end = ix[tr["days"][-1]["d"]]
    for t in bk["trades"]:
        key = f"{t['no']}|{t['k']}|{t['d']}"; p = B(t["k"]); z = tr["post"].get(key)
        if p is None or t["x"] not in ix or (z and len(z["c"]) >= 61): continue
        b, x = ix[t["d"]], ix[t["x"]]
        if x > end: continue
        u = p["c"][x]; R = lambda a: [round(float(v), 4) for v in a / u]; I = p["ind"]
        if z is None: z = tr["post"][key] = {"x": t["x"], "why": t["why"], "r": t["r"], "close": round(float(p["raw"][1][x]), 4) if p["raw"] else None, "held": {"c": R(p["c"][b:x + 1]), "h": R(p["h"][b:x + 1]), "l": R(p["l"][b:x + 1]), **broke(p, b, x)}, "at": {k: round(float(I[k][x]), 4) for k in I if np.isfinite(I[k][x])}}
        e = min(end, x + 60) + 1; z.update(c=R(p["c"][x:e]), h=R(p["h"][x:e]), l=R(p["l"][x:e]))


def run(src, book, path, auto=False):
    """auto = 시험용: 실제 장부가 아닌 곳에서, 처음 사기 전날을 복사하는 날로 잡는다."""
    global COPY
    D = pickle.load(open(os.path.join(src, "fwd.pkl"), "rb")); bk = json.load(open(book, encoding="utf-8"))
    if auto: assert os.path.abspath(path) != os.path.join(ROOT, "backtest", "robot-trial.json"); COPY = [x["d"] for x in bk["days"] if "eq" in x and not any(y.get("buy") for y in bk["days"] if y["d"] <= x["d"])][-1]
    tr = load(path, bk); assert tr["rules_sha"] == sha(RULES), "시험 규칙 파일이 바뀌었다 — 기록을 멈춤"; old = copy.deepcopy({k: tr[k] for k in ("days", "trades", "stage", "sig")})
    day = np.array([A.num(x) for x in D["ext"]["QQQ"].index]); need = {"QQQ", *A.LEV} | {x["k"] for x in tr["sig"]} | {t["k"] for t in bk["trades"]} | {h["k"] for s in list(tr["acc"].values()) + list(bk["acc"].values()) for h in s["held"]} | {k for r in bk["days"] for g in names(r).values() for k in g} | {o["k"] for r in bk["days"] for v in (r.get("order") or {}).values() for o in v}; fr = {}
    for t in need:
        if t not in D["stocks"] and t not in D["ext"]: continue
        x = D["stocks"][t]["df"] if t in D["stocks"] else D["ext"][t]; f = L.frame({"df": x}); o = pd.Series(x["Open"].to_numpy(float), [A.num(i) for i in x.index]); f["ro"] = o[~o.index.duplicated()].reindex(f.index); fr[t] = f
    irx = pd.Series({A.num(i): float(v) for i, v in D["ext"]["^IRX"]["Close"].items()}).reindex(day).ffill().to_numpy(); now = pd.Timestamp.now(tz="UTC"); add = update(tr, bk, fr, day, L.cash_rate(irx), {t for t in need if t not in fr}, lambda row: auto or now - pd.Timestamp(row["at"]) <= pd.Timedelta(hours=3))
    for k in ("days", "trades", "stage"): assert json.dumps(tr[k][:len(old[k])], default=float) == json.dumps(old[k], default=float), f"지난 줄이 바뀌었다({k}) — 저장하지 않음"
    for a, b in zip(old["sig"], tr["sig"]): assert all(json.dumps(b["v"][v]) == json.dumps(z) for v, z in a["v"].items()), "끝난 비교가 바뀌었다 — 저장하지 않음"
    save(tr, path); done = sum(len(x["v"]) for x in tr["sig"]); print(f"시험 원장: 새로 적은 날 {add} · 모두 {len(tr['days'])} · 마지막 {A.iso(tr['days'][-1]['d'])} · 신호 {len(tr['sig'])} · 끝난 비교 {done} · 자료 끊김 {sum('lost' in x for x in tr['sig'])} · 판정 {len(tr['stage'])} · 실제 장부 다시 계산 차이 최대 ${tr['redo']['max']} (어긋난 날 {len(tr['redo']['bad'])} · 나중에 고쳐진 가격 {len(tr['redo']['rev'])}) · {os.path.getsize(path) / 1024:.0f}KB"); print("계좌", json.dumps(tr["days"][-1].get("eq"), ensure_ascii=False))


# ══ 시험 ══
def selftest():
    rng = np.random.default_rng(7); n = 0

    def ok(c, m):
        nonlocal n
        assert c, m; n += 1
    # ㉮ '지금'이면 실제 로봇 계좌와 한 푼도 다르지 않다
    for no, g, ks in ((1, "tq", ["TQQQ"]), (2, "bu", ["BULZ"]), (4, "gold", list("ABCDEFG")), (5, "strong", list("ABCDEFG")), (5, "qld", ["QLD"]), (5, "care", list("ABC"))):
        for way in ("지금",):
            a, b = A.new(no), A.new(no)
            for d in range(1, 200):
                z = {k: (lambda o, c: {"o": o, "h": max(o, c) * (1 + abs(rng.normal(0, .02))), "l": min(o, c) * .99, "c": c, "raw": (10 * o, 10 * c), "ok": rng.random() > .02})(1 + rng.normal(0, .02), 1 + rng.normal(0, .03)) for k in ks}; od = [{"side": "buy", "k": k, "g": g} for k in ks if rng.random() < .15]; base = (rng.normal(0, .01), rng.normal(0, .01)); x = A.step(a, d, base, lambda k: z[k], od); y = step(b, d, base, lambda k: z[k], od, way); assert x[1] == y[1] and x[0] == y[0] and x[2] == y[2] and abs(a["eq"] - b["eq"]) < 1e-8, (no, d)
            ok(True, "")
    a, b = A.new(5), A.new(5); n0 = 0
    for d in range(1, 300):                         # 강세 ETF(60거래일 끝, 다음 시가)
        z = {k: (lambda o, c: {"o": o, "h": max(o, c), "l": min(o, c), "c": c, "raw": (o, c), "ok": True})(1 + rng.normal(0, .01), 1 + rng.normal(0, .01)) for k in "ABC"}; od = [{"side": "buy", "k": k, "g": "bull"} for k in "ABC" if rng.random() < .05]; se = [{"side": "sell", "k": h["k"], "g": "bull", "why": "기한"} for h in a["held"] if h["n"] >= 60]; x = A.step(a, d, (0., 0.), lambda k: z[k], se + od); y = step(b, d, (0., 0.), lambda k: z[k], od); n0 += len(x[1]); assert x[1] == y[1] and abs(a["eq"] - b["eq"]) < 1e-8
    ok(n0 > 3, "강세 ETF")
    # ㉯ 기한 뒤 방법 — 손으로 계산한 값
    q = lambda o, h, l, c: (lambda k: {"o": o, "h": h, "l": l, "c": c, "raw": (o, c), "ok": True}); Z = {"m5": 1.02, "m20": 1.05, "atr": .04, "lo": .97, "hi": 1.1, "hot": 0., "rsi": 40.}
    def go(way, tail, z=Z, new=False):
        s = A.new(1); out = []; path = [q(1, 1, 1, .9), q(1, 1, 1, 1), q(1, 1, 1, 1), q(1, 1, 1, 1)] + tail
        for d, p in enumerate(path, 1): out += step(s, d, (0., 0.), p, [{"side": "buy", "k": "TQQQ", "g": "tq"}] if d == 1 else [], way, lambda k: z(d) if callable(z) else z, lambda h: new)[1]
        return s, out
    c = .0014; r1 = lambda x: round(x / (1 + c) * (1 - c - SEC) - 1, 6)
    s, o = go("가", [q(.9, 1, 1, 1)]); ok([x["why"] for x in o] == ["추세 악화"] and o[0]["r"] == r1(.9 * .9) and o[0]["x"] == 5 and o[0]["j"] == 4, o)                     # 20일선 아래·5일선도 아래 → 다음 시가
    s, o = go("가", [q(1, 1, 1, 1), q(1, 1, 1, 1)], {**Z, "m20": .9, "m5": .95}); ok(o == [] and s["held"][0]["j"] == 4, o)
    s, o = go("나", [q(1, 1, 1, .94), q(.5, 1, 1, 1)]); ok([x["why"] for x in o] == ["지지선 붕괴"] and o[0]["r"] == r1(.9 * .94 * .5) and o[0]["x"] == 6, o)                  # 지지선 = .97 − .02 = .95
    s, o = go("나", [q(1, 1, 1, .96)] * 1); ok(o == [], o)
    s, o = go("나", [q(1, 1.2, 1, 1)]); ok(o[0]["why"] == "익절" and abs(o[0]["r"] - r1(1.03)) < 2e-6, o)                                                                     # 익절 지정가는 기한 뒤에도
    s, o = go("다", [q(1, 1, 1, 1)]); ok(o[0]["why"] == "반등 기대 약함" and o[0]["x"] == 5, o)
    s, o = go("다", [q(1, 1, 1, 1)] * 45, new=True); ok(o[0]["why"] == "기간 끝" and o[0]["x"] == 4 + 30, o)                                                                  # 10거래일씩 세 번
    s, o = go("라", [q(1, 1.04, 1, 1), q(1, 1.07, 1, 1)]); ok([x["why"] for x in o] == ["기한(절반)", "반등가 도달"] and o[0]["r"] == r1(.9) and abs(o[1]["r"] - r1(.9 * 1.05)) < 2e-6 and all(x["f"] == .5 for x in o), o)       # 산 값(1/.9=1.11)과 20일선(1.05) 중 가까운 쪽
    s, o = go("라", [q(1, 1, 1, 1)] * 25); ok(o[-1]["why"] == "기간 끝" and o[-1]["x"] == 24 and s["held"] == [], o)
    s, o = go("가", [q(1, 1, 1, 1)] * 70, {**Z, "m20": .9, "m5": .95}); ok(o[-1]["why"] == "기간 끝" and o[-1]["x"] == 64, o)
    s = A.new(4); x = step(s, 1, (0., 0.), q(1, 1, 1, 1), [{"side": "buy", "k": f"A{i}", "g": "gold"} for i in range(12)], "마", half=.5); ok(len(x[0]) == 10 and abs(x[0][0]["a"] - 1000) < 1e-6 and len(x[2]) == 2, "마")
    # ㉰ 신호 한 건 = 계좌 한 건(같은 가격이면 같은 수익·같은 날·같은 까닭)
    for g, no in (("tq", 1), ("gold", 4), ("qld", 5)):
        for rep in range(25):
            T = 200; r = rng.normal(0, .03, T); cl = 50 * np.cumprod(1 + r); op = np.r_[50, cl[:-1]] * (1 + rng.normal(0, .01, T)); hi = np.maximum(op, cl) * (1 + abs(rng.normal(0, .01, T))); lo = np.minimum(op, cl) * (1 - abs(rng.normal(0, .01, T))); day = np.arange(T); f = pd.DataFrame({"Open": op, "High": hi, "Low": lo, "Close": cl, "Volume": 1.}, index=day); f["ro"], f["raw"] = op, cl; B = board({"X": f}, day)("X"); k = TK.get(g, "X"); nw = rng.random(T) < .1
            for way in EXIT:
                s = A.new(no); o = []
                for d in range(61, T): o += step(s, d, (0., 0.), lambda _: {"o": op[d] / cl[d - 1], "h": hi[d] / cl[d - 1], "l": lo[d] / cl[d - 1], "c": cl[d] / cl[d - 1], "raw": (op[d], cl[d]), "ok": True}, [{"side": "buy", "k": k, "g": g}] if d == 61 else [], way, lambda _: {a: v[d] for a, v in B["ind"].items()}, lambda h: bool(nw[d]))[1]
                t = trade(B, 60, plan(g, way), lambda i: bool(nw[i])); c = A.COST[A.KIND[g][4]]; assert len(t) == len(o) and all(a[6] == b["why"] and a[3] == b["x"] and abs(a[4] / a[2] / (1 + c) * (1 - c - SEC) - 1 - b["r"]) < 2e-6 for a, b in zip(t, o)), (g, way, t, o)
        ok(True, "")
    # ㉱ 사는 법과 값 재기
    T = 90; f = pd.DataFrame({"Open": 100., "High": 101., "Low": 99., "Close": 100., "Volume": 1.}, index=np.arange(T)); f["ro"], f["raw"] = f["Open"], f["Close"]; f.loc[32, "Low"] = 98.; f.loc[40, "High"] = 120.; f.loc[45:, ["Open", "High", "Low", "Close"]] = 90.; B = board({"X": f}, np.arange(T))("X"); tr = lambda v, g="gold": trade(B, 30, plan(g, v)); b = tr(None)
    ok(b == [(1., 31, 100., 51, 90., 0, "기한")], b); ok(tr("하루 늦게")[0][1:4] == (32, 100., 52), ""); x = tr("지정가"); ok(x[0][1] == 32 and abs(x[0][2] - 99.) < 1e-9 and x[0][3] == 52, x); x = tr("두 번 나눠 사기"); ok([y[:2] for y in x] == [(.5, 31), (.5, 36)] and {y[3] for y in x} == {51}, x); x = tr("익절 바꾸기"); ok(x[0][3:] == (40, 110.00000000000001, 0, "익절"), x); x = tr("손절 걸기"); ok(x[0][3:] == (46, 90., 1, "손절"), x); ok(tr("기간 절반")[0][3] == 41 and tr("기간 두 배")[0][3] == 71, ""); x = tr("절반 먼저 팔기"); ok(len(x) == 2 and x[0][0] == .5 and x[0][3] == 40 and x[0][6] == "절반 익절" and x[1][0] == .5 and x[1][6] == "기한", x)
    Q = {"o": np.linspace(1, 2, T), "c": np.linspace(1, 2, T) * 1.01}; v, h, d = worth(b, Q, 31, 52, .0013); e = (1 - FUND) / 1.0013 * .9 * (1 - .0013 - SEC) * (1 - FUND) * Q["c"][52] / Q["c"][51]; ok(abs(v - e) < 1e-12 and abs(h - (Q["c"][51] / Q["o"][31] - 1)) < 1e-12 and d == 21, (v, e)); ok(abs(worth([], Q, 31, 52, .0013)[0] - Q["c"][52] / Q["o"][31]) < 1e-12, "안 사면 QQQ")
    # ㉲ 미래 자료를 바꿔도 끝난 값과 지난 날은 그대로 · 장부 다시 계산 · 저장
    day = np.array([int(x.strftime("%Y%m%d")) for x in pd.bdate_range("2026-06-01", "2027-09-30")]); T = len(day); fr = {}
    for k in ("QQQ", "TQQQ", "BULZ", "QLD", *[f"S{i}" for i in range(12)], "E1", "E2"):
        c = 100 * np.cumprod(1 + rng.normal(.0005, .02, T)); o = np.r_[100, c[:-1]] * (1 + rng.normal(0, .005, T)); f = pd.DataFrame({"Open": o, "High": np.maximum(o, c) * 1.006, "Low": np.minimum(o, c) * .994, "Close": c, "Volume": 1e6}, index=day); f["raw"], f["ro"] = c, o; fr[k] = f
    st = list(day).index(20261228); cash = np.full(T, .0001); sig = {}; wk = lambda d: d == day[-1] or pd.Timestamp(A.iso(int(day[list(day).index(d) + 1]))).isocalendar()[1] != pd.Timestamp(A.iso(int(d))).isocalendar()[1]
    for i, d in enumerate(day): q = i > st + 3; sig[int(d)] = {"g": 3, "g1": 3, "tq": int(q and rng.random() < .1), "bu": int(q and rng.random() < .1), "gold": [f"S{j}" for j in range(6) if q and rng.random() < .05], "strong": [f"S{j}" for j in range(6, 12) if q and rng.random() < .05], "care": ["E1"] if q and rng.random() < .03 else [], "vxn": 0, "up": [], "dip": [], "under": []}
    def book(m): b = {"note": "", "rules_sha": "", "start": "", "seed": 1e4, "names": {str(k): v for k, v in A.NAME.items()}, "acc": {x: A.fresh(x) for x in A.NAME}, "qqq": {"v": 1e4, "on": 0}, "next": {}, "days": [], "trades": [], "_cash": cash}; A.update(b, sig, {k: f.iloc[:m] for k, f in fr.items()}, day[:m], wk, pd.Timestamp("2026-12-01", tz="UTC"), lambda d: pd.Timestamp("2099-01-01", tz="UTC"), lambda d: ["E2"] if d % 3 == 0 and d > 20261231 else []); return json.loads(json.dumps({k: v for k, v in b.items() if k != "_cash"}, default=lambda x: x.item()))
    m1, m2 = st + 90, st + 180; b1, b2 = book(m1), book(m2); t1 = load("/없는/파일", b1); update(t1, b1, {k: f.iloc[:m1] for k, f in fr.items()}, day[:m1], cash); k1 = json.loads(json.dumps(t1, default=lambda x: x.item())); t2 = load("/없는/파일", b2); update(t2, b2, {k: f.iloc[:m2] for k, f in fr.items()}, day[:m2], cash); k2 = json.loads(json.dumps(t2, default=lambda x: x.item()))
    ok(k1["days"] == k2["days"][:len(k1["days"])] and k1["trades"] == k2["trades"][:len(k1["trades"])], "앞날을 더 알아도 지난 날은 같다"); ok(all(y["v"][v] == z for x, y in zip(k1["sig"], k2["sig"]) for v, z in x["v"].items()) and sum(len(x["v"]) for x in k1["sig"]) > 50, "끝난 비교는 그대로"); update(t1, b2, {k: f.iloc[:m2] for k, f in fr.items()}, day[:m2], cash); k3 = json.loads(json.dumps(t1, default=lambda x: x.item())); ok(all(k3[x] == k2[x] for x in ("days", "trades", "sig", "stage", "post", "acc")), "이어 적기 = 한 번에 적기")
    ok(k2["redo"]["max"] <= .02 and not k2["redo"]["bad"], k2["redo"]["max"]); b3 = copy.deepcopy(b2); b3["days"][20]["eq"]["4"] += 5; t = load("/없는/파일", b3); update(t, b3, {k: f.iloc[:m2] for k, f in fr.items()}, day[:m2], cash); ok(list(t["redo"]["bad"]) == [str(b3["days"][20]["d"])], "고친 장부를 잡아낸다"); ok(not k3["redo"]["bad"] and not k3["redo"]["rev"] and k3["chk"]["d"] == b2["days"][-1]["d"], "이어서 확인해도 같다")
    c8 = str(day[st + 8]); g0 = {k: f.iloc[:m2].copy() for k, f in fr.items()}; g0["QQQ"].loc[int(c8):, ["Open", "High", "Low", "Close", "ro", "raw"]] *= 1.0003; t = load("/없는/파일", b2); update(t, b2, g0, day[:m2], cash, fresh=lambda row: False); R_ = t["redo"]; ok(not R_["bad"] and min(R_["rev"]) == c8 and max(abs(v) for v in R_["rev"][c8].values()) > 2 and all(abs(v) < .1 for d, g in R_["rev"].items() if d != c8 for v in g.values()), ("나중에 고쳐진 가격은 오류로 세지 않고 따로 적는다", R_))
    t = load("/없는/파일", b2); update(t, b2, g0, day[:m2], cash); ok(c8 in t["redo"]["bad"] and not t["redo"]["rev"], "같은 실행에서 어긋나면 오류"); g0["QQQ"].loc[int(c8):, ["Open", "High", "Low", "Close", "ro", "raw"]] *= 1.02; t = load("/없는/파일", b2); update(t, b2, g0, day[:m2], cash, fresh=lambda row: False); ok(c8 in t["redo"]["bad"], "크게 어긋나면 늦게 적은 날도 오류")
    ok(len(k2["trades"]) > 20 and {x["a"][1:] for x in k2["trades"]} == set(WAYS) and len(b2["trades"]) > 20 and len(k2["post"]) == len(b2["trades"]), "거래"); z = k2["post"][next(iter(k2["post"]))]; ok(z["c"][0] == 1. and len(z["c"]) <= 61 and "lo" in z["at"] and {"hot", "brk"} <= set(z["held"]), z); ok(all(v["held"]["brk"] is None or v["held"]["c"][v["held"]["brk"]] < min([min(v["held"]["l"][:v["held"]["brk"]])] if v["held"]["brk"] else [9.]) + 1e-3 for v in k2["post"].values()), "지지선을 처음 깬 날의 종가는 그때까지 들고 있던 동안의 저가보다 낮다")
    fx = {k: f.iloc[:m2] for k, f in fr.items()}; fx["S1"] = fx["S1"].iloc[:m2 - 60]; t = load("/없는/파일", b2); update(t, b2, fx, day[:m2], cash); ok(any(x.get("lost") for x in t["sig"] if x["k"] == "S1"), "자료 끊김")
    import tempfile
    with tempfile.TemporaryDirectory() as q: save(t2, q + "/t.json"); ok(json.load(open(q + "/t.json")) == k2, "저장")
    # ㉳ 판정: 진짜 차이가 있으면 후보 → 새 신호로만 확인, 없으면 거의 안 나온다
    def fake(mu, seed, days=520):
        g = np.random.default_rng(seed); dd = [int(x.strftime("%Y%m%d")) for x in pd.bdate_range("2026-12-31", periods=days)]; T_ = {"days": [], "sig": [], "stage": [], "seed": {str(k): 1e4 for k in BOTS}}; fwd = {}
        for i, d in enumerate(dd):
            T_["days"].append({"d": d, **({"eq": {f"{b}{w}": 1e4 for b in BOTS for w in WAYS}} if i else {})}); fwd[d] = {str(b): 1e4 for b in BOTS}
            if i % 4 == 0: e = g.normal(mu, .05); T_["sig"].append({"d": d, "k": "S", "g": "gold", "z": 3, "v": {"손절 걸기": [e, 0., e, "", 1]}})
            if i % 5 == 4: judge(T_, fwd)
        return T_["stage"]
    S = fake(.03, 1); ok([x["to"] for x in S if x["v"] == "손절 걸기"] == ["후보", "통과"] and S[0]["d"] < S[1]["d"], S); zero = [fake(0., i + 10, 400) for i in range(30)]; ok(sum(any(x["to"] == "통과" for x in s) for s in zero) <= 1, "차이가 없으면 통과하지 않는다")
    M = {"sig": [{"d": 20260105 + 100 * (j // 4) + j % 4 * 7, "g": "tq" if j % 2 else "qld", "v": {"기간 절반": [.02 + j % 3 * .01, .01, .01 + j % 3 * .01]}} for j in range(36)]}; z = measure(pairs(M, "레버리지 ETF", "기간 절반")); ok(z["n"] == 36 and z["b"] == 9 and z["p"] < .05, z); ok(measure([q for q in pairs({"sig": [x for x in M["sig"] if x["g"] == "tq"]}, "레버리지 ETF", "기간 절반")])["b"] == 18, "짧은 것만이면 한 주씩 묶는다"); print(f"[시험] {n}개 통과 — 지금 규칙 = 실제 로봇 계좌 · 기한 뒤 방법 손계산 · 신호 한 건 = 계좌 한 건 · 사는 법 · 앞날 자료 · 이어 적기 · 장부 다시 계산 · 판정")


def main():
    ap = argparse.ArgumentParser(); ap.add_argument("--run"); ap.add_argument("--book", default=os.path.join(ROOT, "backtest/robot-forward.json")); ap.add_argument("--trial", default=os.path.join(ROOT, "backtest/robot-trial.json")); ap.add_argument("--auto", action="store_true"); ap.add_argument("--selftest", action="store_true"); a = ap.parse_args()
    selftest()
    if a.run: run(a.run, a.book, a.trial, a.auto)


if __name__ == "__main__": main()
