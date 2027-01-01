"""주간 리포트 생성기 — 이미 저장된 자료와 공식 주간 연구 결과만 읽어 한 주치 리포트를 만든다(외부 요청 없음 · 표준 라이브러리 + 거래소 달력).

  python tools/weekly-report.py plan  [--now …]                                            이번 주 발행 예정 시각(휴장 일정 반영)
  python tools/weekly-report.py gate  [--now 2027-01-02T08:30+09:00] [--repo .]            발행해도 되는지 확인(0 = 발행 · 3 = 자료를 더 기다림 · 4 = 할 일 없음)
  python tools/weekly-report.py take  --raw DIR [--repo .]                                  새로 계산한 주간 연구를 기준일이 맞을 때만 저장소로 옮긴다
  python tools/weekly-report.py build --raw DIR [--now …] [--repo .]                        리포트 1건 생성(이미 있으면 아무것도 안 함)
  python tools/weekly-report.py seed  [--repo .]                                            첫 발행 전 저장돼 있던 순위 기록을 한 번만 옮긴다
  python tools/weekly-report.py news  [--repo .]                                            조기 발행한 뒤 주말 사이에 나온 뉴스를 updates.json에 덧붙인다(발행본은 그대로)
  python tools/weekly-report.py check [--repo .]                                            발행본이 바뀌지 않았는지 확인

원칙
- 발행본(backtest/weekly/wr-YYYY-MM-DD.json)은 한 번 만들면 고치지 않는다. 정정은 fixes.json에 따로 적는다. 60거래일 뒤 결과는 results.json에 한 번만 적는다.
- 발행 시각: 기본은 토요일 오전 9시. 한국·미국의 그 주 거래가 먼저 끝나면 앞당긴다(plan 참고 — 거래소 달력이 휴장·조기 폐장·서머타임을 처리).
- 기준은 그 주 마지막 미국 거래일. 발행 30분 전까지는 덜 들어온 자료를 기다리고, 그 뒤에는 빠진 항목만 '미갱신'(마지막 정상 자료의 날짜)으로 적고 낸다.
- 순위·신호·점수를 새로 계산하지 않는다. 기술 = 화면의 앞설 테마 함수, 옵션·실물경제 = 저장된 순위, 유동성·AI 종합 = 공식 주간 연구.
- 없는 과거 기록은 만들지 않는다. 이전 순위를 모르면 모른다고 적는다.
"""
import argparse
import datetime as dt
import functools
import hashlib
import importlib.util
import json
import os
import shutil
import subprocess
import sys
from zoneinfo import ZoneInfo

KST = ZoneInfo("Asia/Seoul")
TYPES = ["ai", "up", "reb", "opt", "econ", "liq"]
META = {
    "ai": ("AI 종합 예측", "여러 지표를 종합했을 때 상대적으로 유망한 테마", "검증 통과", "liquidity-research.json · composite2", 60),
    "up": ("기술적 상승 주도", "지금 잘 오르고 있는 테마", "추세 순위", "signals.json 원장 · themeLeadRank", None),
    "reb": ("기술적 반등", "하락 후 다시 오르기 시작할 가능성이 있는 테마", "반등 모델", "signals.json 원장 · themeProbRank", 5),
    "opt": ("옵션 수급 선행", "옵션시장에서 먼저 긍정적인 신호가 나타나는 테마", "관찰용", "option_daily.json · strong", None),
    "econ": ("실물경제 선행", "산업은 좋아지고 있지만 주가에 덜 반영된 테마", "탐색 단계", "lead-intersect.json · X5", 60),
    "liq": ("유동성 선행", "자금 유입과 금융환경 개선의 수혜가 예상되는 테마", "탐색 단계", "liquidity-research.json · liquidity", 60),
}
SITE = "https://shouldibuythis.github.io/stock-signals/"


class NotReady(Exception):
    """이번에는 발행할 일이 없다."""


class Wait(NotReady):
    """발행할 주이지만 자료가 덜 들어왔다 — 잠시 뒤 다시 본다."""


@functools.lru_cache(None)
def tool(name):
    sp = importlib.util.spec_from_file_location(name.replace("-", "_"), os.path.join(os.path.dirname(os.path.abspath(__file__)), name + ".py"))
    m = importlib.util.module_from_spec(sp)
    sp.loader.exec_module(m)
    return m


def J(repo, name, default=None):
    p = os.path.join(repo, name)
    try:
        with open(p, encoding="utf-8") as f:
            return json.load(f)
    except (OSError, ValueError):
        return default


def g(d, *ks, default=None):
    for k in ks:
        if not isinstance(d, dict) or k not in d:
            return default
        d = d[k]
    return d if d is not None else default


def dump(p, o):
    os.makedirs(os.path.dirname(p), exist_ok=True)
    txt = json.dumps(o, ensure_ascii=False, separators=(",", ":"), allow_nan=False)
    with open(p, "w", encoding="utf-8") as f:
        f.write(txt + "\n")


def sha(p):
    with open(p, "rb") as f:
        return hashlib.sha256(f.read()).hexdigest()[:16]


# ── 주차 ──
def saturday(now):
    d = now.astimezone(KST).date()
    return d - dt.timedelta(days=(d.weekday() - 5) % 7)


def issue_id(sat):
    return "wr-" + sat.isoformat()


def label(sat):
    """발행일(토요일)이 그 달의 몇 번째 토요일인지로 부른다 — 달을 걸친 주도 하나로만 센다."""
    return f"{sat.year}년 {sat.month}월 {(sat.day - 1) // 7 + 1}주"


def sessions(a, b):
    """미국 거래일 목록(휴장·조기 폐장은 거래소 달력이 처리)."""
    import exchange_calendars as xc
    c = xc.get_calendar("XNYS", start=str(a - dt.timedelta(days=10)), end=str(b + dt.timedelta(days=10)))
    return [s.date() for s in c.sessions if a <= s.date() <= b]


def week_session(sat):
    s = sessions(sat - dt.timedelta(days=6), sat - dt.timedelta(days=1))
    return s[-1].isoformat() if s else None


def wdir(repo):
    return os.path.join(repo, "backtest", "weekly")


def issues(repo):
    d = wdir(repo)
    return sorted(f[:-5] for f in (os.listdir(d) if os.path.isdir(d) else []) if f.startswith("wr-") and f.endswith(".json"))


# ── 발행 시각 ──
@functools.lru_cache(None)
def plan(sat):
    """그 주 두 시장의 마지막 거래가 끝난 때에 맞춘 발행 시각. 미국이 마지막이면 그 마감 뒤 오전 9시, 한국이 마지막이면 그날 오후 6시. 토요일 오전 9시보다 늦어지지 않는다."""
    mon = sat - dt.timedelta(days=5)
    C, five = tool("weekly-journal").Cal(mon, sat), [mon + dt.timedelta(days=i) for i in range(5)]
    last = {m: max((d for d in five if C.on(m, d)), default=None) for m in ("us", "kr")}
    if not last["us"]:
        return None
    end = {m: C.close(m, d).astimezone(KST) for m, d in last.items() if d}
    fin = max(end, key=end.get)
    base = dt.datetime.combine(sat, dt.time(9), KST)
    pub = min(base, dt.datetime.combine(end[fin].date(), dt.time(9 if fin == "us" else 18), KST))
    L = lambda k: {m: [d.isoformat() for d in five if C.kind(m, d) == k] for m in ("us", "kr")}
    return {"pub": pub, "early": pub < base, "open": end[fin] + dt.timedelta(minutes=30), "shut": dt.datetime.combine(sat + dt.timedelta(days=2), dt.time(12), KST),
            "fin": fin, "last": {m: d and d.isoformat() for m, d in last.items()}, "off": L("closed"), "half": L("half")}


def target(now):
    """지금 발행할 주차 — 이번 주 거래가 이미 다 끝났으면 다가오는 토요일, 아니면 지난 토요일."""
    s = saturday(now)
    n = s + dt.timedelta(days=7)
    q = plan(n)
    return n if q and now >= q["open"] else s


def next_of(sat):
    q = plan(sat)
    return {"id": issue_id(sat), "at": q["pub"].isoformat(timespec="minutes"), "early": q["early"]} if q else None


# ── 발행 조건 ──
NAME = {"px": "주가", "kr": "한국 종가", "news": "뉴스 보도량", "opt": "옵션 수급", "cross": "교차 신호표", "ai": "AI 종합 예측", "liq": "유동성 선행", "econ": "실물경제 선행", "up": "기술적 상승 주도", "reb": "기술적 반등", "lab": "모의주문 연구 사례", "brief": "시장 일지"}


def lacks(repo, q):
    """매일 갱신되는 자료 중 그 주 마지막 거래일로 아직 맞춰지지 않은 것 → {항목: (설명, 마지막 정상 자료의 날짜)}"""
    S, asof, out = J(repo, "signals.json") or {}, q["last"]["us"], {}
    us = [s for s in S.get("stocks") or [] if not str(s.get("ticker")).endswith((".KS", ".KQ", ".HK"))]
    ok = sum(1 for s in us if s.get("last_date") == asof)
    if g(S, "market", "last_date") != asof or not us or ok < 0.95 * len(us) or g(S, "market", "detail") == "조회 실패":
        out["px"] = (f"주가 {ok}/{len(us)}종목 · 나스닥 {g(S, 'market', 'last_date')} · 필요 {asof}", g(S, "market", "last_date"))
    k = next((s.get("last_date") for s in S.get("stocks") or [] if s.get("ticker") == "069500.KS"), None)
    if q["fin"] == "kr" and (k or "") < q["last"]["kr"]:
        out["kr"] = (f"한국 종가 {k} · 필요 {q['last']['kr']}", k)
    o = g(J(repo, "backtest/option_daily.json"), "meta", "session")
    if (o or "") < asof:
        out["opt"] = (f"옵션 {o} · 필요 {asof}", o)
    c = (J(repo, "backtest/cross_analysis.json") or {}).get("asof")
    if (c or "") < asof:
        out["cross"] = (f"테마 교차 {c} · 필요 {asof}", c)
    n = g(J(repo, "backtest/market_banner.json"), "news", "date")
    if (n or "") < asof:
        out["news"] = (f"뉴스 {n} · 필요 {asof}", n)
    return out


def base_day(repo, q, w, now):
    """리포트 기준일. 미국 종가가 끝내 안 들어오면(예정 시각 90분 뒤까지) 그 주에 저장된 마지막 거래일로 낸다."""
    asof = q["last"]["us"]
    if "px" not in w:
        return asof
    if now < q["pub"] + dt.timedelta(minutes=90):
        raise Wait(f"{w['px'][0]} — 기다림")
    d, mon = w["px"][1], (dt.date.fromisoformat(asof) - dt.timedelta(days=dt.date.fromisoformat(asof).weekday())).isoformat()
    if not d or d < mon:
        raise NotReady(f"이번 주 종가가 하나도 없음({d})")
    return min(d, asof)


def gate(repo, now):
    sat = target(now)
    iid, q = issue_id(sat), plan(sat)
    if iid in issues(repo):
        raise NotReady(f"{iid}은 이미 발행됨")
    if not q:
        raise NotReady("이번 주에 미국 거래일이 없음")
    if not (q["open"] <= now <= q["shut"]):
        raise NotReady(f"발행 시간이 아님({q['open']:%m-%d %H:%M}~{q['shut']:%m-%d %H:%M} 한국시간 · 예정 {q['pub']:%m-%d %H:%M})")
    w = lacks(repo, q)
    if w and now < q["pub"] - dt.timedelta(minutes=30):
        raise Wait("덜 들어온 자료: " + " / ".join(x[0] for x in w.values()))
    return iid, base_day(repo, q, w, now), w


# ── 문장 도우미 ──
def bat(s, a, b):
    """받침에 맞는 조사."""
    t = str(s).rstrip(")").split("(")[0].rstrip() if str(s).endswith(")") else str(s)
    c = ord(t[-1]) if t else 0
    if 0xAC00 <= c <= 0xD7A3:
        k = (c - 0xAC00) % 28
        return s + (a if k and not (a == "으로" and k == 8) else b)
    return s + (a if t[-1:] in "013678LMNlmnr" else b)


def won(v, d=1):
    return f"{'+' if v > 0 else '−' if v < 0 else ''}{abs(v):,.{d}f}"


E = lambda n: "{{" + n + "}}"          # 영어판: 화면이 테마 이름을 영어로 바꿔 끼운다


# ── 순위 기록 ──
def order_of(types_entry):
    return [x[0] for x in types_entry.get("order") or []]


def history(repo):
    """주차별 순위 기록 — 발행본(그대로) + 첫 발행 전 저장 기록(seed.json)."""
    out = []
    for w in (J(repo, "backtest/weekly/seed.json") or {}).get("weeks") or []:
        out.append(dict(w, src="seed"))
    for iid in issues(repo):
        I = J(repo, f"backtest/weekly/{iid}.json")
        out.append({"id": iid, "label": I["label"], "asof": I["asof"], "src": "issue", "r": {t: order_of(I["types"][t]) for t in TYPES if t in I["types"] and not I["types"][t].get("miss")}, "cut": {}})
    seen, res = set(), []
    for w in sorted(out, key=lambda w: (w["id"], w["src"] == "seed")):
        if w["id"] not in seen:
            seen.add(w["id"])
            res.append(w)
    return res


def prev_rank(week, t, k):
    """이전 순위: 숫자 = 저장된 순위 · 0 = 저장된 목록 밖 · None = 그 주 기록이 없음."""
    L = g(week, "r", t) if week else None
    if not L:
        return None
    return L.index(k) + 1 if k in L else 0


def prev_txt(week, t, p, en=False):
    cut = g(week, "cut", t)
    if p is None:
        return "no record" if en else "기록 없음"
    if p == 0:
        if cut:
            return f"outside the top {cut}" if en else f"{cut}위 밖"
        return "not on the list" if en else "목록 밖"
    return f"No. {p}" if en else f"{p}위"


# ── 본문 ──
def cells(heat_rows, raw):
    """교차 신호표 — 기술·옵션·실물경제는 저장된 전체 순위, 유동성·AI 종합은 공식 연구의 전체 순위. 색은 그 지표 안 백분위 4등분(화면 히트맵과 같은 기준)."""
    ro = {t: g(raw, t, "order", default=[]) for t in ("liq", "ai")}

    def cell(r, n):
        p = round(1 - (r - 1) / (n - 1), 3) if n >= 2 else None
        return [r, n, "s" if p >= 0.75 else "g" if p >= 0.5 else "m" if p >= 0.25 else "w"] if p is not None else None

    out = []
    for x in heat_rows:
        c = {}
        for k in ("tech", "opt", "econ"):
            v = x["cells"].get(k)
            c[k] = [v["r"], v["n"], v["c"]] if v and v.get("r") else None
        for k in ("liq", "ai"):
            c[k] = cell(ro[k].index(x["key"]) + 1, len(ro[k])) if x["key"] in ro[k] else None
        hit = [k for k in ("tech", "opt", "econ", "liq") if c[k] and c[k][2] == "s"]
        ps = [1 - (c[k][0] - 1) / (c[k][1] - 1) for k in ("tech", "opt", "econ", "liq") if c[k]]
        out.append({"k": x["key"], **c, "hit": hit, "avg": round(sum(ps) / len(ps), 3) if ps else 0})
    out.sort(key=lambda r: (-len(r["hit"]), -r["avg"], r["k"]))
    for r in out:
        r.pop("avg")
    return out


LAB = {"tech": ("기술", "price trend"), "opt": ("옵션", "options"), "econ": ("실물경제", "real economy"), "liq": ("유동성", "liquidity"), "ai": ("AI 종합", "AI composite")}
LV = {"strong": ("상승장", "an uptrend market"), "neutral": ("중립장", "a neutral market"), "caution": ("주의장", "a caution market"), "weak": ("하락장", "a downtrend market")}


def market_of(repo, D, S, prev_asof):
    m, k = S["market"], D["market"]
    hist = {r[0]: r[1] for r in m.get("hist") or []}
    spy, econ, liq = g(k, "opt", "spy") or {}, k.get("econ") or {}, k.get("liq") or {}
    px = {s["ticker"]: s.get("price") for s in S["stocks"]}
    return {"level": m["level"], "ko": (LV.get(m["level"]) or (m["level"],))[0], "detail": m["detail"], "price": m["price"], "ma20": m["ma20"], "ma60": m["ma60"], "ret20": m["ret20"],
            "prev": hist.get(prev_asof), "opt": g(k, "opt", "flow", "label"), "vix": spy.get("vix"), "vix_pctl": spy.get("vix_pctl"), "pcr": spy.get("pcr_oi"),
            "econ": econ.get("label"), "accel": econ.get("accel") or [], "econ_text": econ.get("text"), "liq": liq.get("word"), "liq20": g(liq, "chg", "20"),
            "liq_why": g(liq, "drivers", default=[{}])[0].get("t"), "geo": g(k, "geo", "pctl10y"), "asof": {"econ": econ.get("updated"), "liq": liq.get("asof"), "geo": g(k, "geo", "last")},
            "spy": px.get("SPY")}


def streak(H, t, k, before):
    """k가 t 유형에서 연속 1위인 주 수(이번 주 포함) — 저장된 기록이 이어진 만큼만 센다."""
    n, d = 1, dt.date.fromisoformat(before[3:])
    first = None
    for w in reversed(H):
        d -= dt.timedelta(days=7)
        if w["id"] != issue_id(d) or not g(w, "r", t) or w["r"][t][0] != k:
            break
        n, first = n + 1, w
    return n, first


def compare(T, rows, x5, x9, names, prev_issue, pw):
    """핵심 테마 비교 — 서로 다른 근거에서 하나씩. 지난 리포트와 같은 자리·같은 순위면 순위가 바뀐 다음 테마로 넘긴다."""
    old = {(c["slot"], c["k"]): c.get("r") for c in (prev_issue or {}).get("compare") or []}
    used, out = set(), []

    def add(slot, t):
        o = order_of(T[t])[:5]
        fresh_ = [k for k in o if k not in used and not (old.get((slot, k)) == o.index(k) + 1)]
        pick = (fresh_ or [k for k in o if k not in used])[:1]
        for k in pick:
            used.add(k)
            out.append({"slot": slot, "t": t, "k": k, "r": o.index(k) + 1, "p": prev_rank(pw, t, k)})

    add("ai", "ai")
    add("econ", "econ")
    # 세 번째 = 옵션·유동성·AI 상위 5개 중 지난주보다 가장 많이 오른 테마(없으면 유동성 1위)
    best = None
    for t in ("ai", "liq", "opt"):
        for i, k in enumerate(order_of(T[t])[:5], 1):
            p = prev_rank(pw, t, k)
            if k in used or p is None:
                continue
            d = (p or (g(pw, "cut", t) or len(g(pw, "r", t) or [])) + 1) - i
            if d > 0 and (best is None or d > best[0]):
                best = (d, t, k, i, p)
    if best:
        used.add(best[2])
        out.append({"slot": "move", "t": best[1], "k": best[2], "r": best[3], "p": best[4]})
    else:
        add("move", "liq")
    R = {r["k"]: r for r in rows}
    for c in out:
        c["cells"] = {k: R.get(c["k"], {}).get(k) for k in ("tech", "opt", "econ", "liq", "ai")}
        a, b = x5.get(c["k"]), x9.get(c["k"])
        c["x5"], c["x9"] = (a or {}).get("rank"), (b or {}).get("rank")
        own = next((r.get("why") for r in T[c["t"]]["rows"] if r["k"] == c["k"]), None)
        c["why"] = ((a or {}).get("why") or own or (b or {}).get("why") or [])[:2]
    return out


def summary(I, H, pw, names, ko):
    """자동 요약 — 저장된 값으로만 문장을 만든다. t = 한국어, e = 영어(테마 이름은 화면에서 영어로 바꿔 끼움)."""
    T, m, out = I["types"], I["market"], []
    wk = "지난주" if pw and pw["id"] == issue_id(dt.date.fromisoformat(I["id"][3:]) - dt.timedelta(days=7)) else (f"직전 기록({pw['label']})" if pw else None)
    wke = "last week" if wk == "지난주" else "the previous record"
    N = lambda k: names.get(k, k)
    add = lambda k, h, he, t, e: out.append({"k": k, "h": h, "he": he, "t": t, "e": e})
    ai, md = order_of(T["ai"]), lambda d: f"{int(d[5:7])}월 {int(d[8:])}일"

    def gone(k, h, he, d):
        """이번 주에 갱신되지 않은 자료 — 옛 순위를 이번 주 결과처럼 쓰지 않는다."""
        add(k, h, he, "이번 주 자료가 갱신되지 않았어요." + (f" 마지막 자료는 {md(d)} 기준이에요." if d else ""), "Not updated this week." + (f" The last data is from {d[5:7]}/{d[8:]}." if d else ""))
    P = lambda t, k: prev_rank(pw, t, k)
    mv = lambda t, k, r: (lambda p: f"({wk} {prev_txt(pw, t, p)})" if p is not None and p != r else "")(P(t, k))
    mve = lambda t, k, r: (lambda p: f" ({wke}: {prev_txt(pw, t, p, True)})" if p is not None and p != r else "")(P(t, k))
    # 1 시장
    pv = LV.get(m["prev"]) if m.get("prev") else None
    ch = "" if not pv or not wk else f" {bat(pv[0], '이', '가')} 이어졌어요." if m["prev"] == m["level"] else f" {wk}에는 {pv[0]}이었어요."
    che = "" if not pv or not wk else " It was the same last week." if m["prev"] == m["level"] else f" Last week it was {pv[1]}."
    above = lambda a, b: "위" if a >= b else "아래"
    ab = lambda a, b: "above" if a >= b else "below"
    add("market", "미국 증시", "US market",
        f"이번 주 미국 증시는 {m['ko']}이에요. 나스닥100(QQQ) 종가가 20일 평균보다 {above(m['price'], m['ma20'])}, 60일 평균보다 {above(m['price'], m['ma60'])}에 있어요.{ch}",
        f"The US market is {LV.get(m['level'], ('', m['level']))[1]}. The Nasdaq-100 (QQQ) closed {ab(m['price'], m['ma20'])} its 20-day average and {ab(m['price'], m['ma60'])} its 60-day average.{che}")
    # 2 기술
    u, r = order_of(T["up"]), order_of(T["reb"])
    gone("tech", "기술 지표", "Price trend", T["up"].get("stale")) if not u or not r else add("tech", "기술 지표", "Price trend",
        f"상승 흐름은 {bat(N(u[0]), '이', '가')} 가장 강해요{mv('up', u[0], 1)}. 반등 쪽에서는 {bat(N(r[0]), '이', '가')} 맨 앞이에요{mv('reb', r[0], 1)}.",
        f"{E(N(u[0]))} has the strongest uptrend{mve('up', u[0], 1)}. {E(N(r[0]))} leads the rebound list{mve('reb', r[0], 1)}.")
    # 3 옵션
    o = order_of(T["opt"])
    # 높고 낮음의 기준은 화면의 VIX 칸과 같다(최근 1년 백분위 20 이하 = 낮은 편, 80 이상 = 높은 편)
    vq = m.get("vix_pctl")
    lv = None if vq is None else ("낮은 편이에요", "low") if vq <= 20 else ("높은 편이에요", "high") if vq >= 80 else ("보통 수준이에요", "around normal")
    vx = f" 변동성 지수(VIX)는 {m['vix']:.1f}로 최근 1년 중 {lv[0]}." if m.get("vix") is not None and lv else ""
    vxe = f" The VIX is {m['vix']:.1f}, {lv[1]} for the past year." if vx else ""
    gone("opt", "옵션 수급", "Options flow", T["opt"].get("stale")) if not o else add("opt", "옵션 수급", "Options flow",
        f"옵션시장 분위기는 '{str(m['opt']).split('(')[0]}'이에요. 테마 중에서는 {bat(N(o[0]), '이', '가')} 가장 좋아요{mv('opt', o[0], 1)}.{vx}",
        f"The options mood is '{E(str(m['opt']).split('(')[0])}'. {E(N(o[0]))} looks best among themes{mve('opt', o[0], 1)}.{vxe}")
    # 4 실물경제
    ac = m["accel"][:3]
    add("econ", "실물경제", "Real economy",
        f"실물경제 지표는 '{m['econ']}'예요." + (f" {', '.join(ac)} 쪽 지표가 좋아지고 있어요." if ac else ""),
        f"Real-economy data reads '{E(str(m['econ']))}'." + (f" Data is improving for {', '.join(E(a) for a in ac)}." if ac else ""))
    # 5 유동성
    q = m.get("liq20")
    add("liq", "유동성", "Liquidity",
        ("시중에 도는 돈(순유동성)은 뚜렷한 방향이 없어요." if m["liq"] == "뚜렷한 방향 없음" else f"시중에 도는 돈(순유동성)은 '{m['liq']}' 상태예요.") + (f" 최근 20거래일 동안 {abs(round(q * 10)):,}억 달러 {'늘었' if q >= 0 else '줄었'}어요." if q is not None else ""),
        f"Net liquidity reads '{E(str(m['liq']))}'." + (f" It {'rose' if q >= 0 else 'fell'} by ${abs(q):,.1f}B over the past 20 trading days." if q is not None else ""))
    # 6 가장 높은 순위 유지
    keep = next(((i, k) for i, k in enumerate(ai[:10], 1) if P("ai", k) == i), None)
    if not ai:
        gone("keep", "AI 종합 예측", "AI composite", T["ai"].get("stale"))
    elif not pw or not g(pw, "r", "ai"):
        add("keep", "순위 유지", "Held its rank", "비교할 지난주 기록이 없어요. 다음 리포트부터 보여 드려요.", "There is no earlier record to compare with yet.")
    elif keep:
        add("keep", "순위 유지", "Held its rank", f"{bat(N(keep[1]), '이', '가')} {wk}에 이어 AI 종합 예측 {keep[0]}위를 지켰어요. 자리를 지킨 테마 중 가장 높아요.",
            f"{E(N(keep[1]))} held No. {keep[0]} in the AI composite, the highest rank that did not change.")
    else:
        add("keep", "순위 유지", "Held its rank", f"AI 종합 예측 상위 10개 중 {wk}와 같은 자리를 지킨 테마는 없어요.", "No theme in the AI top 10 kept the same rank.")
    # 7 연속 1위
    n, first = streak(H, "ai", ai[0], I["id"]) if ai else (0, None)
    if ai:
        add("streak", "연속 1위", "Weeks at No. 1",
            f"{bat(N(ai[0]), '이', '가')} 저장된 기록으로 {n}주 연속 1위예요({first['label']}부터)." if n > 1 else f"{bat(N(ai[0]), '이', '가')} 이번 주 새로 1위에 올랐어요." if (P("ai", ai[0]) or 1) > 1 or P("ai", ai[0]) == 0 else f"이번 주 1위는 {bat(N(ai[0]), '이에', '예')}요.",
            f"{E(N(ai[0]))} has been No. 1 for {n} weeks in a row in our records." if n > 1 else f"{E(N(ai[0]))} is No. 1 this week.")
    # 8·9 최대 상승·하락(AI 종합 예측)
    if ai and g(pw, "r", "ai"):
        cut = g(pw, "cut", "ai") or len(pw["r"]["ai"])
        up = [((P("ai", k) or cut + 1) - i, k, i, P("ai", k)) for i, k in enumerate(ai[:10], 1)]
        up = max((x for x in up if x[0] > 0), key=lambda x: (x[0], -x[2]), default=None)
        dn = [(ai.index(k) + 1 - i, k, ai.index(k) + 1, i) for i, k in enumerate(pw["r"]["ai"][:10], 1) if k in ai]
        dn = max((x for x in dn if x[0] > 0), key=lambda x: (x[0], -x[3]), default=None)
        add("rise", "가장 많이 오른 테마", "Biggest riser",
            f"AI 종합 예측에서 {bat(N(up[1]), '이', '가')} {prev_txt(pw, 'ai', up[3])}에서 {up[2]}위로 가장 많이 올랐어요." if up else f"{wk}보다 순위가 오른 테마가 없어요.",
            f"In the AI ranking, {E(N(up[1]))} rose the most: {prev_txt(pw, 'ai', up[3], True)} to No. {up[2]}." if up else "No theme moved up.")
        add("fall", "가장 많이 내린 테마", "Biggest faller",
            f"AI 종합 예측에서 {bat(N(dn[1]), '은', '는')} {dn[3]}위에서 {dn[2]}위로 가장 많이 내려갔어요." if dn else f"{wk}보다 순위가 내린 테마가 없어요.",
            f"In the AI ranking, {E(N(dn[1]))} fell the most: No. {dn[3]} to No. {dn[2]}." if dn else "No theme moved down.")
        new = [k for k in ai[:5] if (P("ai", k) or 99) > 5]
        off = [k for k in pw["r"]["ai"][:5] if k and k not in ai[:5]]
        add("new", "새로 들어온 테마", "New in the top 5", f"{bat(', '.join(N(k) for k in new), '이', '가')} AI 종합 예측 상위 5개에 새로 들어왔어요." if new else "AI 종합 예측 상위 5개에 새로 들어온 테마는 없어요.",
            f"{', '.join(E(N(k)) for k in new)} entered the AI top 5." if new else "No new theme entered the top 5.")
        add("off", "빠진 테마", "Left the top 5", f"{bat(', '.join(N(k) for k in off), '이', '가')} AI 종합 예측 상위 5개에서 빠졌어요." if off else "AI 종합 예측 상위 5개에서 빠진 테마는 없어요.",
            f"{', '.join(E(N(k)) for k in off)} left the AI top 5." if off else "No theme left the top 5.")
    # 12 복수 지표
    top = [r for r in I["cross"] if len(r["hit"]) >= 2]
    b3 = [r for r in top if len(r["hit"]) == len(top[0]["hit"])][:3] if top else []
    gone("multi", "여러 지표가 함께 좋은 테마", "Strong on several measures", (I.get("miss") or {}).get("cross")) if not I["cross"] else add("multi", "여러 지표가 함께 좋은 테마", "Strong on several measures",
        (" · ".join(f"{N(r['k'])}({'·'.join(LAB[h][0] for h in r['hit'])})" for r in b3) + f" — {len(b3[0]['hit'])}개 지표에서 함께 상위 25%예요. AI 종합은 이 지표들을 이미 쓰기 때문에 따로 세지 않았어요.") if b3 else "이번 주에는 두 개 이상 지표가 함께 상위 25%인 테마가 없어요.",
        ("; ".join(f"{E(N(r['k']))} ({', '.join(LAB[h][1] for h in r['hit'])})" for r in b3) + f" {'are' if len(b3) > 1 else 'is'} in the top 25% on {len(b3[0]['hit'])} measures at once. The AI composite already uses these, so it is not counted again.") if b3 else "No theme is in the top 25% on two or more measures.")
    # 13 AI 예측 vs 정식 신호
    s = I["signal"]
    if s.get("na") or not ai:
        gone("signal", "AI 예측과 정식 신호", "AI rank vs. official signal", T["ai"].get("stale"))
    elif s["sig"]:
        add("signal", "AI 예측과 정식 신호", "AI rank vs. official signal", f"이번 주에는 매수 조건이 충족돼 {', '.join(N(k) for k in s['picks'])}에 정식 신호가 나왔어요. 순위 전체가 신호라는 뜻은 아니에요.",
            f"The buy condition was met this week: {', '.join(E(N(k)) for k in s['picks'])}. The full ranking is not a signal.")
    else:
        gap = f" 1위 점수 {s['s1']:.3f}이 기준 {s['thr']:.3f}에 못 미쳤어요." if s.get("s1") is not None and s.get("thr") is not None else ""
        gape = f" The No. 1 score of {s['s1']:.3f} is below the {s['thr']:.3f} threshold." if gap else ""
        add("signal", "AI 예측과 정식 신호", "AI rank vs. official signal", f"{bat(N(ai[0]), '이', '가')} 순위로는 1위지만 정식 투자 신호는 아니에요.{gap} 매수 조건이 충족되는 때를 계속 추적하고 있어요.",
            f"{E(N(ai[0]))} ranks No. 1 but is not an official signal.{gape} We keep tracking when the condition is met.")
    # 14 관찰 포인트
    ec = order_of(T["econ"])
    pt, pe = [], []
    if ec:
        pt.append(f"산업은 좋은데 주가가 덜 오른 {bat(N(ec[0]), '이', '가')} 움직이기 시작하는지")
        pe.append(f"whether {E(N(ec[0]))}, where the industry is strong but the price lags, starts to move")
    if m["level"] != "strong":
        pt.append("나스닥100이 60일 평균 위로 올라서는지" if m["price"] < m["ma60"] else "나스닥100의 20일 평균선이 다시 오르는지")
        pe.append("whether the Nasdaq-100 climbs back above its 60-day average" if m["price"] < m["ma60"] else "whether the Nasdaq-100's 20-day average turns up again")
    else:
        pt.append("나스닥100이 20일 평균 위를 지키는지")
        pe.append("whether the Nasdaq-100 stays above its 20-day average")
    add("watch", "다음 주에 볼 것", "What to watch", f"{' · '.join(pt)} 지켜보면 좋아요.", f"Watch {' and '.join(pe)}.")
    return out


def brief(repo, sat, asof, S, now, late, miss):
    B = tool("weekly-journal").build(repo, sat, asof, S, now.astimezone(dt.timezone.utc))
    last = next(d for d in B["days"] if d["d"] == asof)
    # 이번 주 마지막 거래일의 자료가 덜 들어왔으면 기다리고, 발행 30분 전부터는 빠진 칸만 '미갱신'으로 적는다
    no = [k for k in ("news", "opt") if not last.get(k)]
    if not last["px"].get("SPY") or (no and not late):
        raise Wait(f"시장 일지 {asof} 자료가 아직 덜 들어옴 {sorted(last.get('at') or {})}")
    for k in no:
        miss.setdefault(k, max((d["d"] for d in B["days"] if d.get(k)), default=None))
    try:
        B["lab"] = json.loads(subprocess.run(["node", os.path.join(os.path.dirname(os.path.abspath(__file__)), "weekly-cases.js"), "--asof", asof, "--signals", os.path.abspath(os.path.join(repo, "signals.json"))], capture_output=True, text=True, check=True).stdout)
    except (subprocess.CalledProcessError, OSError, ValueError) as e:
        print(f"::warning::모의주문 연구 사례를 만들지 못함 — 이 칸만 비움: {str(getattr(e, 'stderr', '') or e)[-300:]}")
        miss["lab"], B["lab"] = None, None
    return B


def research(repo, rawdir, q):
    """이번 주 연구 원자료 — 기준일이 이번 주 마지막 거래일일 때만 쓴다."""
    raw = J(rawdir, "weekly-raw.json") if rawdir else None
    if not raw or raw.get("asof") != q["last"]["us"] or not g(raw, "ai", "order") or not g(raw, "liq", "order") or g(raw, "ai", "thr") is None:
        print(f"::warning::AI 종합·유동성 연구가 이번 주 것이 아님(기준 {g(raw, 'asof')} · 필요 {q['last']['us']}) — 미갱신으로 적음")
        return None
    return raw


def take(repo, rawdir, now):
    """새로 계산한 연구 파일을 저장소로 — 기준일이 이번 주 마지막 거래일인 것만. 실패했거나 옛날 것이면 저장소의 정상 자료를 그대로 둔다."""
    need, done = plan(target(now))["last"]["us"], []
    for main_, fs in (("liquidity-research", ("liquidity-research", "liquidity-forward", "ai-model-versions")), ("lead-intersect", ("lead-intersect", "lead-intersect-forward"))):
        d = g(J(rawdir, main_ + ".json"), "markets", "us", "live_date")
        if d != need or any(J(rawdir, f + ".json") is None for f in fs):
            print(f"::warning::{main_} 연구를 새로 계산하지 못함(기준 {d} · 필요 {need}) — 저장된 자료를 그대로 둠")
            continue
        for f in fs:
            shutil.copyfile(os.path.join(rawdir, f + ".json"), os.path.join(repo, "backtest", f + ".json"))
        done.append(main_)
    print("새 연구 반영:", done or "없음")
    return done


def orders_ok(tech, asof, t):
    return bool(g(tech, "dates", asof, t))


def build(repo, rawdir, now):
    sat = target(now)
    iid, q = issue_id(sat), plan(sat)
    if iid in issues(repo):
        print(f"{iid}은 이미 발행됨 — 아무것도 바꾸지 않음")
        return None
    w = lacks(repo, q)
    asof = base_day(repo, q, w, now)
    late = now >= q["pub"] - dt.timedelta(minutes=30)
    if w and not late:
        raise Wait("덜 들어온 자료: " + " / ".join(x[0] for x in w.values()))
    miss = {k: v[1] for k, v in w.items()}                             # {빠진 항목: 마지막 정상 자료의 날짜}
    raw = research(repo, rawdir, q)
    D, S, O = J(repo, "backtest/econ_dash.json"), J(repo, "signals.json"), J(repo, "backtest/option_daily.json")
    X = g(J(repo, "backtest/lead-intersect.json"), "markets", "us") or {}
    H = g(D, "heat", "us") or {}
    if (g(H, "asof", "cross") or "") < asof:
        miss["cross"] = g(H, "asof", "cross")
    hist = history(repo)
    past = [w for w in hist if w["id"] < iid]
    pw = past[-1] if past else None
    last = [i for i in issues(repo) if i < iid]
    prev_issue = J(repo, f"backtest/weekly/{last[-1]}.json") if last else None
    try:
        tech = json.loads(subprocess.run(["node", os.path.join(os.path.dirname(os.path.abspath(__file__)), "weekly-tech.js"), "--dates", asof], capture_output=True, text=True, check=True, cwd=repo).stdout)
        if tech["session"] < asof or not g(tech, "dates", asof, "up") or not g(tech, "dates", asof, "reb"):
            raise ValueError("기술 순위를 낼 수 있는 테마가 모자람")
    except (subprocess.CalledProcessError, OSError, ValueError, KeyError) as e:
        print(f"::warning::기술 순위를 만들지 못함 — 미갱신으로 적음: {str(getattr(e, 'stderr', '') or e)[-300:]}")
        tech = {"dates": {asof: {"up": [], "reb": []}}, "last": {}, "reps": {}}
    strong = {r["key"]: r for r in g(O, "rank", "strong", "rows") or []}
    x5 = {r["key"]: r for r in g(X, "live", "X5", "rows") or []}
    x9 = {r["key"]: r for r in g(X, "live", "X9", "rows") or []}
    LU = g(J(repo, "backtest/liquidity-research.json"), "markets", "us") or {}
    LQ, HR = LU.get("live") or {}, H.get("rows") or []
    lq = {t: {r["key"]: r for r in g(LQ, f, "rows") or []} for t, f in (("ai", "composite2"), ("liq", "liquidity"))}
    names = {k: v.get("name") or k for d in (strong, x5, lq["liq"], lq["ai"]) for k, v in d.items()}
    names.update(g(raw, "names") or {})
    names.update({x["key"]: x["name"] for x in HR})
    reps = {x["key"]: x["reps"] for x in HR}
    orders = {"ai": g(raw, "ai", "order") or list(lq["ai"]), "liq": g(raw, "liq", "order") or list(lq["liq"]), "opt": [k for k, _ in sorted(strong.items(), key=lambda z: z[1]["rank"])],
              "econ": [k for k, _ in sorted(x5.items(), key=lambda z: z[1]["rank"])], "up": tech["dates"][asof]["up"], "reb": tech["dates"][asof]["reb"]}
    # 유형별 자료의 기준일 — 이번 주 것이 아니면 순위를 그 날짜의 '마지막 정상 자료'로만 싣고, 주차별 기록·채점에는 넣지 않는다
    day = {"ai": raw["asof"] if raw else LU.get("live_date"), "opt": g(O, "meta", "session"), "econ": X.get("live_date"), "up": asof if orders_ok(tech, asof, "up") else None, "reb": asof if orders_ok(tech, asof, "reb") else None}
    day["liq"] = day["ai"]
    for t in ("ai", "liq"):
        if raw and next(iter(lq[t]), None) != orders[t][0]:
            raise NotReady("화면용 순위와 원자료 1위가 다름")
    # 순위를 매긴 점수 — 테마끼리 견주는 값이지 수익률·확률이 아니다
    score = {"ai": g(raw, "ai", "score") or {}, "liq": g(raw, "liq", "score") or {}, "opt": {k: v.get("val") for k, v in strong.items()}, "econ": {k: v.get("score") for k, v in x5.items()},
             "up": {x["n"]: x["v"] for x in g(tech, "last", "up") or []}, "reb": {x["n"]: x["v"] for x in g(tech, "last", "reb") or []}}
    detail = {t: {x["n"]: x for x in g(tech, "last", t) or []} for t in ("up", "reb")}
    T = {}
    for t in TYPES:
        nm, desc, st, src, h = META[t]
        rows, bad = [], not orders[t] or (day[t] or "") < asof
        if bad:
            miss[t] = day[t]
        for i, k in enumerate(orders[t][:5], 1):
            r = {"k": k, "r": i, "p": None if bad else prev_rank(pw, t, k), "reps": (tech["reps"].get(k) if t in ("up", "reb") else reps.get(k)) or []}
            if t in ("up", "reb"):
                r["v"] = detail[t][k]["v"]
            elif t == "opt":
                r["why"] = (strong[k].get("why") or [])[:2]
            elif t == "econ":
                r["why"] = (x5[k].get("why") or [])[:2]
            else:
                r["why"] = (lq[t].get(k, {}).get("why") or [])[:2]
            rows.append(r)
        T[t] = {"name": nm, "desc": desc, "status": st, "src": src, "h": h, "n": 0 if bad else len(orders[t]), "rows": rows, "order": [] if bad else [[k, prev_rank(pw, t, k)] for k in orders[t]],
                "score": {} if bad else {k: score[t][k] for k in orders[t] if score[t].get(k) is not None}, **({"miss": True, "stale": day[t]} if bad else {})}
    fz = J(repo, "tools/ai-freeze.json") or {}
    F = [e for e in (J(repo, "backtest/liquidity-forward.json") or {}).get("entries") or [] if e.get("mkt") == "us" and e.get("fam") == "composite2"]
    sig = {"model": "AI 종합 분석(v2)", "version": fz.get("version"), "h": g(raw, "ai", "h") or 60, "rule": fz.get("rest_rule"), "s1": g(raw, "ai", "s1"), "thr": g(raw, "ai", "thr"), "sig": bool(g(raw, "ai", "sig")),
           "picks": g(raw, "ai", "picks") or [], "live": {"from": min((e["signal"] for e in F), default=None), "weeks": len({e["signal"] for e in F}), "n": sum(1 for e in F if e.get("picks")),
                                                               "last": next(({"asof": e["signal"], "picks": e["picks"]} for e in sorted(F, key=lambda e: e["signal"], reverse=True) if e.get("picks")), None)}}
    # 실제 운영 전의 마지막 신호 — 과거 검증(백테스트)에서 나온 것이라 실제 픽과 나눠 적는다
    if not raw:
        sig["na"] = True
    sig["test_last"] = next((w[0] for w in reversed(((J(rawdir, "ai-signals.json") if raw else None) or J(repo, "backtest/weekly/ai-signals.json") or {}).get("weeks") or []) if w[1] and not (sig["live"]["from"] and w[0] >= sig["live"]["from"])), None)
    cx = [] if "cross" in miss else cells(HR, raw)
    pub = max(now.astimezone(KST), q["pub"])
    px = {s["ticker"]: s.get("price") for s in S["stocks"]}
    used = sorted({x for t in TYPES for r in T[t]["rows"] for x in r["reps"]})
    I = {"v": 1, "id": iid, "label": label(sat), "publish_at": pub.isoformat(timespec="minutes"), "made_at": now.astimezone(KST).isoformat(timespec="minutes"), "asof": asof,
         "sched": {"plan": q["pub"].isoformat(timespec="minutes"), "early": q["early"], "last": q["last"], "off": q["off"], "half": q["half"]}, "miss": miss,
         "week": [(sat - dt.timedelta(days=5)).isoformat(), asof], "prev": {"id": pw["id"], "label": pw["label"], "asof": pw["asof"], "src": pw["src"], "cut": pw.get("cut") or {}} if pw else None,
         "market": market_of(repo, D, S, pw["asof"] if pw else None), "types": T, "signal": sig, "cross": cx, "names": names, "reps": {k: v for k, v in reps.items() if v},
         "base": {"date": asof, "bench": {"SPY": px.get("SPY"), "QQQ": S["market"]["price"]}, "px": {x: px[x] for x in used if px.get(x) is not None},
                  "rule": "평가는 기준일 다음 거래일 종가에서 60거래일 뒤 종가까지, 거래비용을 뺀 테마 수익률과 SPY 대비 초과수익률로 한다. 60거래일이 지난 뒤 results.json에 한 번만 적는다."}}
    I["compare"] = compare(T, cx, x5, x9, names, prev_issue, pw)
    I["summary"] = summary(I, past, pw, names, LV)
    ai = order_of(T["ai"])
    p1 = prev_rank(pw, "ai", ai[0]) if ai else None
    I["head"] = {"t": "AI 종합 예측은 이번 주 미갱신", "e": "The AI composite was not updated this week"} if not ai else {"t": f"{names[ai[0]]} 1위" + (" 유지" if p1 == 1 else "") + f" · 정식 신호 {'있음' if sig['sig'] else '없음'}",
                 "e": f"{E(names[ai[0]])} {'stays' if p1 == 1 else 'is'} No. 1 · {'official signal on' if sig['sig'] else 'no official signal'}"}
    # 주간 브리핑 — 월~금 시장 일지 · 다음 주 일정 · 로봇의 이번 주(전진 기록만) · 모의주문 연구 사례(지난 가격으로 시험)
    try:
        I["brief"] = brief(repo, sat, asof, S, now, late, miss)
    except NotReady:
        raise
    except Exception as e:                                              # 일지를 못 만들어도 순위 리포트는 낸다(발행 30분 전부터)
        if not late:
            raise Wait(f"시장 일지를 만들지 못함: {type(e).__name__} {e}")
        print(f"::warning::시장 일지를 만들지 못함 — 순위만 냄: {type(e).__name__} {e}")
        miss["brief"] = None
    dump(os.path.join(wdir(repo), iid + ".json"), I)
    res = J(repo, "backtest/weekly/results.json") or {"note": "발행 60거래일 뒤에 한 번만 적는 실제 결과. 발행본은 고치지 않는다.", "results": {}}
    for k, v in (g(raw, "results") or {}).items():
        res["results"].setdefault(k, v)
    dump(os.path.join(wdir(repo), "results.json"), res)
    # 진행 상황(확정 아님) — 발행본과 results.json은 건드리지 않고 매주 새로 적는다(연구가 실패한 주에는 지난 값을 그대로 둔다)
    if raw:
        dump(os.path.join(wdir(repo), "track.json"), {"note": "저장된 주차별 순위의 지금까지 성과(진행 중 · 확정 아님). 60거래일이 지난 발행본의 확정 결과는 results.json.", "asof": asof, "weeks": raw.get("track") or {}})
    sigs = J(rawdir, "ai-signals.json") if raw else None
    if sigs:
        dump(os.path.join(wdir(repo), "ai-signals.json"), sigs)
    index(repo)
    print(f"발행: {iid} · {I['label']} · 기준 {asof} · {pub:%m-%d %H:%M}{' 조기 발행' if q['early'] else ''} · {I['head']['t']} · 미갱신 {[NAME[k] for k in miss] or '없음'}")
    return I


# ── 발행 뒤 소식 ──
def news_days(repo, now):
    """조기 발행본이 다루지 못한 주말까지의 날짜 중 하루치(한국시간 다음 날 07:00까지)가 끝났고 아직 적지 않은 날."""
    L = issues(repo)
    I = J(repo, f"backtest/weekly/{L[-1]}.json") if L else None
    if not I or not g(I, "sched", "early"):
        return None, []
    have = {x["d"] for x in g(J(repo, "backtest/weekly/updates.json"), "items", I["id"]) or []}
    d, sat, out = dt.date.fromisoformat(g(I, "sched", "last", "us") or I["asof"]), dt.date.fromisoformat(I["id"][3:]), []
    if now > dt.datetime.combine(sat + dt.timedelta(days=5), dt.time(12), KST):
        return I["id"], []
    while d < sat + dt.timedelta(days=1):
        d += dt.timedelta(days=1)
        if d.isoformat() not in have and now >= dt.datetime.combine(d, dt.time(22, 30), dt.timezone.utc):
            out.append(d)
    return I["id"], out


def post_news(repo, now, NT=None):
    """발행본은 그대로 두고 updates.json에만 덧붙인다. 이미 적은 날은 고치지 않는다. 세는 방법은 첫 화면 뉴스 배너와 같다."""
    iid, days = news_days(repo, now)
    if not days:
        raise NotReady("덧붙일 발행 뒤 소식이 없음")
    NT = NT or tool("news-top3")
    C = J(repo, "backtest/news_counts.json") or {}
    if C.get("rules") != NT.RULE_HASH:
        raise NotReady("뉴스 집계 기준이 저장된 것과 다름 — 배너가 다시 센 뒤에 적음")
    p = os.path.join(wdir(repo), "updates.json")
    U = J(repo, "backtest/weekly/updates.json") or {"v": 1, "note": "조기 발행한 뒤 그 주말까지 나온 뉴스. 발행본에는 넣지 않고 여기에만 덧붙인다.", "items": {}}
    hist, n = dict(C["hist"]), 0
    for d in days:
        try:
            r = NT.build(d, hist)
        except Exception as e:
            print(f"::warning::{d} 뉴스를 세지 못함 — 다음에 다시 봄: {type(e).__name__} {e}")
            break
        hist = r["hist"]
        U["items"].setdefault(iid, []).append({"d": d.isoformat(), "at": now.astimezone(KST).isoformat(timespec="minutes"), **{t: [{"n": x["name"], "x": x["x"], "c": x["n"], "u": x["usual"], "t": x["title"], "url": x["url"]} for x in r["top"][t]] for t in ("g", "m")}})
        n += 1
    if not n:
        raise NotReady("발행 뒤 소식을 세지 못함")
    dump(p, U)
    print(f"발행 뒤 소식: {iid} · {[x['d'] for x in U['items'][iid]][-n:]}")
    return n


def index(repo):
    """목록·주차별 순위 파일을 발행본에서 다시 만든다. 이미 목록에 있던 발행본의 내용이 바뀌었으면 멈춘다."""
    old = {x["id"]: x for x in (J(repo, "backtest/weekly/index.json") or {}).get("issues") or []}
    L = []
    for iid in issues(repo):
        p = os.path.join(wdir(repo), iid + ".json")
        I, h = J(repo, f"backtest/weekly/{iid}.json"), sha(p)
        if iid in old and old[iid]["sha"] != h:
            sys.exit(f"::error::발행본 {iid}의 내용이 바뀌었음(원본 불변 규칙) — 멈춤")
        L.append({"id": iid, "label": I["label"], "publish_at": I["publish_at"], "asof": I["asof"], "head": I["head"], "top": order_of(I["types"]["ai"])[:3], "sha": h})
    gone = set(old) - {x["id"] for x in L}
    if gone:
        sys.exit(f"::error::발행본이 사라짐 {sorted(gone)} — 멈춤")
    N = next_of(dt.date.fromisoformat(L[-1]["id"][3:]) + dt.timedelta(days=7)) if L else None      # 다음 발행 예정 시각(휴장 일정 반영)
    dump(os.path.join(wdir(repo), "index.json"), {"v": 1, "issues": L, **({"next": N} if N else {})})
    names = {}
    for iid in issues(repo)[-1:]:
        names = J(repo, f"backtest/weekly/{iid}.json")["names"]
    names = dict((J(repo, "backtest/weekly/seed.json") or {}).get("names") or {}, **names)
    dump(os.path.join(wdir(repo), "ranks.json"), {"v": 1, "types": {t: META[t][0] for t in TYPES}, "names": names, "weeks": history(repo)})


def seed(repo):
    """첫 발행 전 기록 — 저장소에 실제로 남아 있던 순위만 옮긴다(한 번만).
    AI 종합·유동성·실물경제 선행 = econ_dash.json 카드(12-24)와 그 카드에 적힌 전주 순위(12-18) · 상위 10개까지만 저장돼 있었다.
    옵션 = econ_rank_history.json에 매일 저장된 전체 순위 · 기술 = signals.json 원장(60거래일)을 화면과 같은 함수로 날짜별 계산."""
    p = os.path.join(wdir(repo), "seed.json")
    if os.path.exists(p):
        sys.exit("seed.json이 이미 있음 — 바꾸지 않음")
    D, HS = J(repo, "backtest/econ_dash.json"), J(repo, "backtest/econ_rank_history.json")
    C = {c["id"]: c for c in D["core"] + D["sub"]}
    asof = C["c3"]["asof"]
    d0 = dt.date.fromisoformat(asof)
    s0 = d0 + dt.timedelta(days=(5 - d0.weekday()) % 7)
    F = json.loads(subprocess.run(["node", "tools/weekly-tech.js"], capture_output=True, text=True, check=True, cwd=repo).stdout)
    W, names = [], {x["key"]: x["name"] for x in g(D, "heat", "us", "rows")}
    sat = s0
    while True:
        se = week_session(sat)
        if not se or se < F["first"]:
            break
        W.append((sat, se))
        sat -= dt.timedelta(days=7)
    T = json.loads(subprocess.run(["node", "tools/weekly-tech.js", "--dates", ",".join(s for _, s in reversed(W))], capture_output=True, text=True, check=True, cwd=repo).stdout)
    weeks = []
    for i, (sat, se) in enumerate(W):
        r, cut = {}, {}
        for t, cid in (("ai", "c3"), ("econ", "c1"), ("liq", "s1")):
            rows = C[cid]["rows"]
            if i == 0:
                r[t] = [x["key"] for x in rows]
                if t != "econ":
                    cut[t] = 10
            elif i == 1:
                # 12-24 카드가 적어 둔 전주 순위 — 빈 자리는 모르는 것이라 비워 둔다
                P = {x["prev"]: x["key"] for x in rows if isinstance(x.get("prev"), int)}
                r[t] = [P.get(n) for n in range(1, max(P) + 1)]
                cut[t] = max(P)
        o = g(HS, "opt", se, "strong")
        if o:
            r["opt"] = o
        for t in ("up", "reb"):
            if g(T, "dates", se, t):
                r[t] = T["dates"][se][t]
        weeks.append({"id": issue_id(sat), "label": label(sat), "asof": se, "r": r, "cut": cut})
    dump(p, {"v": 1, "note": "주간 리포트 첫 발행 전에 저장돼 있던 순위 기록. 발행본이 아니다. 비어 있는 자리는 기록이 없어서 모르는 순위다.",
             "src": {"ai": "econ_dash.json 카드(12-24)와 그 카드의 전주 순위", "econ": "econ_dash.json 카드(12-24)와 그 카드의 전주 순위", "liq": "econ_dash.json 카드(12-24)와 그 카드의 전주 순위",
                     "opt": "econ_rank_history.json 일일 저장분", "up": "signals.json 원장 · 화면과 같은 함수", "reb": "signals.json 원장 · 화면과 같은 함수"},
             "names": names, "weeks": weeks[::-1]})
    index(repo)
    print("저장 기록:", [(w["id"], sorted(w["r"])) for w in weeks[::-1]])


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("cmd", choices=["plan", "gate", "take", "build", "news", "seed", "check", "index"])
    ap.add_argument("--repo", default=".")
    ap.add_argument("--raw")
    ap.add_argument("--now")
    a = ap.parse_args()
    repo = os.path.abspath(a.repo)
    now = dt.datetime.fromisoformat(a.now) if a.now else dt.datetime.now(KST)

    def put(**k):
        if os.environ.get("GITHUB_OUTPUT"):
            with open(os.environ["GITHUB_OUTPUT"], "a") as f:
                f.write("".join(f"{x}={v}\n" for x, v in k.items()))
    try:
        if a.cmd == "plan":
            for s in (saturday(now), saturday(now) + dt.timedelta(days=7)):
                q = plan(s)
                print(issue_id(s), "미국 거래일 없음" if not q else f"발행 {q['pub']:%Y-%m-%d %H:%M}{' (조기)' if q['early'] else ''} · 마지막 거래일 미국 {q['last']['us']} · 한국 {q['last']['kr']} · 휴장 {q['off']} · 단축 {q['half']}")
        elif a.cmd == "gate":
            if news_days(repo, now)[1]:
                put(news=1)
            iid, asof, w = gate(repo, now)
            print(f"발행 준비됨: {iid} · 기준 {asof}" + (f" · 미갱신 {', '.join(NAME[k] for k in w)}" if w else ""))
            put(go=1, id=iid, asof=asof)
        elif a.cmd == "take":
            take(repo, a.raw, now)
        elif a.cmd == "news":
            post_news(repo, now)
        elif a.cmd == "build":
            build(repo, a.raw, now)
        elif a.cmd == "seed":
            seed(repo)
        elif a.cmd == "index":
            index(repo)
        else:
            old = (J(repo, "backtest/weekly/index.json") or {}).get("issues") or []
            bad = [x["id"] for x in old if not os.path.exists(os.path.join(wdir(repo), x["id"] + ".json")) or sha(os.path.join(wdir(repo), x["id"] + ".json")) != x["sha"]]
            if bad:
                sys.exit(f"::error::발행본이 바뀜 {bad}")
            print(f"발행본 {len(old)}건 원본 그대로")
    except Wait as e:
        print(f"기다림: {e}")
        sys.exit(3)
    except NotReady as e:
        print(f"발행 안 함: {e}")
        sys.exit(4)


if __name__ == "__main__":
    main()
