#!/usr/bin/env python3
"""주간 브리핑의 '월~금 시장 일지' · '다음 주 일정' · '모의매매 로봇의 이번 주' 자료를 만든다(읽기 전용).

왜 이렇게 하나
  · 날마다 새로 모으지 않는다. 기존 일일 작업(미장 갱신 → 옵션·경제 → 뉴스 배너)이 매일 main에 남긴 파일을
    저장소 기록(git)에서 그날 것 그대로 꺼낸다. 그래서 나중에 고쳐진 값이 아니라 '그날 우리가 본 값'이다.
  · 파일 안에 적힌 날짜가 그날과 다르면 쓰지 않는다 → 화면에는 '미갱신'. 값을 추정해 채우지 않는다.
  · 휴장(거래소 달력)과 미갱신을 나눈다. 뉴스와 지수는 나란히 적을 뿐 원인으로 잇지 않는다.
  · 로봇은 backtest/robot-forward.json(실제 전진 모의운영)만 읽는다. 과거 검증(robot-log.json)은 열지 않는다.

사용: weekly-report.py build가 부른다. 확인용: python3 tools/weekly-journal.py --sat 2027-01-02 [--ref origin/main]"""
import argparse, datetime as dt, json, os, subprocess, sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
UTC, KST = dt.timezone.utc, dt.timezone(dt.timedelta(hours=9))
FILES = {"news": "backtest/market_banner.json", "opt": "backtest/option_daily.json", "econ": "backtest/alternative_data.json", "env": "backtest/theme_env.json",
         "fg": "backtest/fear_greed.json", "liq": "backtest/liquidity.json"}
PX = {"SPY": "SPY", "KOSPI": "069500.KS"}                    # 한국은 KODEX 200(코스피200을 따라가는 ETF · 저장 키 이름만 KOSPI), S&P500은 SPY, 나스닥100은 QQQ 종가
DAYS = "월화수목금토일"
FLOW = {"안정": ["안정", "Calm"], "중립": ["보통", "Neutral"], "불안": ["불안", "Uneasy"]}


def g(d, *ks, default=None):
    for k in ks:
        d = d.get(k) if isinstance(d, dict) else (d[k] if isinstance(d, list) and isinstance(k, int) and -len(d) <= k < len(d) else None)
        if d is None:
            return default
    return d


def num(v, n=2):
    return round(float(v), n) if isinstance(v, (int, float)) and v == v else None


class Git:
    """그날 저장된 파일 — 같은 커밋·파일은 한 번만 읽는다."""
    def __init__(self, repo, ref):
        self.repo, self.ref, self.memo = repo, ref, {}

    def run(self, *a):
        r = subprocess.run(["git", "-C", self.repo, *a], capture_output=True, text=True)
        if r.returncode:
            raise RuntimeError(f"git {' '.join(a[:3])}: {r.stderr.strip()[:200]}")
        return r.stdout

    def commits(self, path, t0, t1):
        """[t0, t1) 사이에 그 파일을 저장한 커밋(최신 먼저)."""
        out = self.run("log", f"--since={t0.isoformat()}", f"--until={t1.isoformat()}", "--format=%H %cI", self.ref, "--", path).split("\n")
        L = [(h, dt.datetime.fromisoformat(t).astimezone(UTC)) for h, t in (x.split() for x in out if x.strip())]
        return sorted([x for x in L if t0 <= x[1] < t1], key=lambda x: x[1], reverse=True)

    def show(self, h, path):
        if (h, path) not in self.memo:
            self.memo[h, path] = json.loads(self.run("show", f"{h}:{path}"))
        return self.memo[h, path]

    def pick(self, path, t0, t1, ok):
        """그 사이에 저장된 것 가운데, 파일이 스스로 그날 것이라고 적은 가장 새 것."""
        for h, t in self.commits(path, t0, t1):
            d = self.show(h, path)
            if ok(d):
                return d, t
        return None, None


class Cal:
    """거래소 달력 — 휴장·조기 폐장·개장과 폐장 시각."""
    def __init__(self, a, b):
        import exchange_calendars as xc
        import pandas as pd
        lo, hi = a - dt.timedelta(days=20), b + dt.timedelta(days=20)
        self.c = {m: xc.get_calendar(n, start=pd.Timestamp(lo), end=pd.Timestamp(hi)) for m, n in (("us", "XNYS"), ("kr", "XKRX"))}
        self.S = {m: {s.date(): (c.opens[s].to_pydatetime(), c.closes[s].to_pydatetime()) for s in c.sessions} for m, c in self.c.items()}
        self.early = {m: {x.date() for x in c.early_closes} for m, c in self.c.items()}

    def on(self, m, d):
        return d in self.S[m]

    def kind(self, m, d):
        return "closed" if not self.on(m, d) else "half" if d in self.early[m] else "open"

    def close(self, m, d):
        return self.S[m][d][1]

    def nxt(self, m, d):
        return min(x for x in self.S[m] if x > d)

    def prv(self, m, d):
        return max(x for x in self.S[m] if x < d)


# ── 하루치 ─────────────────────────────────────────────
def closes(sig, end):
    """원장 종가 {지수: {날짜: 값}} — signals.json의 hist와 QQQ 기록. 발행 시점의 원장이므로 이미 확정된 날만 있다."""
    P = {"QQQ": {r["date"]: r["price"] for r in sig.get("qqq_signal_hist") or [] if r.get("price")}}
    by = {s["ticker"]: s for s in sig["stocks"]}
    for k, t in PX.items():
        P[k] = {r[0]: r[1] for r in g(by, t, "hist", default=[]) if r[1]}
    return {k: {d: v for d, v in x.items() if d <= end[k]} for k, x in P.items()}


def chg(P, k, d):
    """전 거래일 종가 대비 등락률(%)과 그날 종가. 그날 종가가 없으면 None."""
    x = P[k]
    if d not in x:
        return None
    b = max((q for q in x if q < d), default=None)
    return [num((x[d] / x[b] - 1) * 100) if b else None, num(x[d])]


def econ_new(now, was, env, wenv, src):
    """전날 저장본에 없던 관측치 = 그날 새로 들어온 지표. 처음 수집을 시작한 지표(전날 값 없음)는 발표가 아니므로 뺀다."""
    L = []
    for k, v in (g(now, "indicators") or {}).items():
        o = g(was, "indicators", k) or {}
        if k == "us_nuc_util" or not o.get("native_obs") or not v.get("native_obs") or v["native_obs"] <= o["native_obs"]:
            continue
        s = src.get(v.get("src")) or {}
        L.append({"id": k, "n": v["name"], "u": v.get("unit"), "o": v["native_obs"], "v": num(v.get("native_value"), 3), "po": o["native_obs"], "p": num(o.get("native_value"), 3), "s": s.get("org") or v.get("src"), "url": s.get("url")})
    have = {x["id"] for x in L}
    for k, v in (g(env, "ind") or {}).items():
        o = g(wenv, "ind", k) or {}
        if k in have or k in (g(now, "indicators") or {}) or not o.get("o") or not v.get("o") or v["o"] <= o["o"]:
            continue
        s = g(env, "src", v.get("s")) or {}
        y = str(v.get("t") or "").startswith("yoy")
        L.append({"id": k, "n": v["n"][0], "e": v["n"][1], "u": "yoy" if y else None, "o": v["o"], "v": num(v.get("v")) if y else None, "po": o["o"], "p": num(o.get("v")) if y else None, "s": g(s, "org", 0), "url": s.get("url")})
    return L


def news_of(b):
    """첫 화면 '보도량 TOP3'와 같은 차례(시장 뉴스 m) — 여기서 다시 줄 세우지 않는다."""
    N, L = b.get("news") or {}, []
    for x in (N.get("m") or []) + (N.get("g") or []):
        if x.get("name") and x.get("x") and x["name"] not in {q["n"] for q in L}:
            L.append({"n": x["name"], "x": x["x"], "c": x.get("n"), "u": x.get("usual"), "m": x.get("outlets"), "t": x.get("title"), "url": x.get("url")})
    return L[:3]


def stamp(t):
    return t.astimezone(KST).isoformat(timespec="minutes")[:16]


def snap(G, C, d, now, prev):
    """미국 거래일 d의 저장본. 그날 장이 끝난 뒤 ~ 다음 장이 끝나기 전에 저장된 것만 본다."""
    ds, t0 = d.isoformat(), C.close("us", d)
    t1 = min(C.close("us", C.nxt("us", d)), now)
    o, at = {}, {}
    if t0 >= now:
        return {"d": ds}, at
    test = {"news": lambda x: g(x, "news", "date") == ds or g(x, "spread", "date") == ds, "opt": lambda x: g(x, "meta", "session") == ds,
            "econ": lambda x: g(x, "meta", "session", default=ds) == ds, "env": lambda x: True, "fg": lambda x: g(x, "items", "ndx", "d") == ds, "liq": lambda x: g(x, "daily", "d", -1, default="") >= ds}
    for k, p in FILES.items():
        v, t = G.pick(p, t0, t1, test[k])
        if v is not None:
            o[k], at[k] = v, stamp(t)
    o["d"] = ds
    return o, at


def facts(S, W):
    """저장본 → 화면에 쓰는 값. W = 바로 전 거래일 저장본(변화를 셀 때만)."""
    ds, r = S["d"], {}
    b = S.get("news")
    if b:
        r["news"] = news_of(b) if g(b, "news", "date") == ds else None
        sp = b.get("spread") or {}
        r["wide"] = {"up": sp.get("up"), "n": sp.get("n"), "best": sp.get("best")} if sp.get("date") == ds else None
        q = b.get("gpr") or {}
        r["gpr"] = {"p": q.get("p"), "d": q.get("date"), "new": bool(q.get("date") and q.get("date") != g(W, "news", "gpr", "date"))} if q.get("p") is not None else None
        r["wti"] = next(([x[1], x[2]] for x in g(b, "px", "rows") or [] if x[0] == "WTI" and x[2] == ds), None)
    i = g(S, "opt", "index", "SPY") or {}
    if i:
        lab = str(g(S, "opt", "summary", "flow", "label") or "").split("(")[0]
        r["vix"] = num(i.get("vix"))
        r["opt"] = {"pcr": num(i.get("pcr_oi")), "gex": num(i.get("gexA_adv"), 1), "st": FLOW.get(lab)}
    q = g(S, "fg", "items", "ndx")
    r["ndx"] = q["v"] if q else None
    L = g(S, "liq", "daily")
    if L and ds in L["d"]:
        k = L["d"].index(ds)
        f = lambda n: [num(L[n][k], 1), num(L[n][k] - L[n][k - 1], 1) if k and L[n][k] is not None and L[n][k - 1] is not None else None]
        r["liq"] = {"nl": f("nl"), "tga": f("tga"), "rrp": f("onrrp")}
    if S.get("econ") and g(W, "econ"):
        r["econ"] = econ_new(S["econ"], W["econ"], S.get("env"), W.get("env"), S["econ"].get("sources") or {})
    return {k: v for k, v in r.items()}


def events_on(ev, d):
    """그날의 주요 발표 — 종류별 한 줄(시각은 한국시간)."""
    o = {}
    for e in ev:
        if e.get("date") == d:
            x = o.setdefault(e["type"], {"t": e["type"], "at": None, "n": 0})
            x["n"] += 1
            if e.get("at"):
                t = dt.datetime.fromisoformat(e["at"].replace("Z", "+00:00")).astimezone(KST).isoformat(timespec="minutes")[:16]
                x["at"] = min(x["at"] or t, t)
    return sorted(o.values(), key=lambda x: (x["at"] or "", x["t"]))


def earn(sigs):
    """실적 예정일 — 그 주에 저장된 원장들에서 모은다(발표가 지나면 원장의 날짜가 다음 분기로 바뀌므로)."""
    o = {}
    for s in sigs:
        for x in s["stocks"]:
            e = x.get("earnings") or {}
            if e.get("date"):
                o[e["date"], x["ticker"]] = {"k": x["ticker"], "n": x.get("name") or x["ticker"], "w": e.get("timing") if e.get("timing") in ("BMO", "AMC") else None}
    return o


# ── 쉬운 한두 문장 — 숫자를 말로 옮길 뿐, 뉴스와 지수를 원인으로 잇지 않는다 ──────────────
def mv(p):
    return 2 if p >= 2 else 1 if p >= .3 else 0 if p > -.3 else -1 if p > -2 else -2


KO = {2: "크게 올랐", 1: "올랐", 0: "거의 그대로였", -1: "내렸", -2: "크게 내렸"}
EN = {2: "rose sharply", 1: "rose", 0: "barely moved", -1: "fell", -2: "fell sharply"}


def line(day):
    p = {k: g(day, "px", k, 0) for k in ("SPY", "QQQ", "KOSPI")}
    us, kr = p["SPY"], p["KOSPI"]
    a = b = ""
    if day["us"] == "closed" and day["kr"] == "closed":
        return {"k": "한국과 미국 모두 쉬는 날이었어요.", "e": "Both markets were closed."}
    if us is not None and kr is not None:
        x, y = mv(us), mv(kr)
        if x == y:
            a, b = f"한국과 미국 모두 {KO[x]}어요.", f"Korea and the US both {EN[x]}."
        else:
            a, b = f"한국은 {KO[y]}고 미국은 {KO[x]}어요.", f"Korea {EN[y]} while the US {EN[x]}."
    elif us is not None:
        a, b = f"미국은 {KO[mv(us)]}어요." + (" 한국은 쉬었어요." if day["kr"] == "closed" else ""), f"The US {EN[mv(us)]}." + (" Korea was closed." if day["kr"] == "closed" else "")
    elif kr is not None:
        a, b = f"한국은 {KO[mv(kr)]}어요." + (" 미국은 쉬었어요." if day["us"] == "closed" else " 미국 자료는 아직 들어오지 않았어요."), f"Korea {EN[mv(kr)]}." + (" The US was closed." if day["us"] == "closed" else " US data is not in yet.")
    else:
        return {"k": "그날 자료가 아직 들어오지 않았어요.", "e": "Data for this day is not in yet."}
    up, f = g(day, "wide", "up"), day.get("dndx")
    if up is not None:
        n = round(up / 10)
        a += f" S&P500 종목은 10개 중 {n}개가 올랐" if n else " S&P500에서 오른 종목은 거의 없었"
        b += f" About {n} in 10 S&P 500 stocks gained" if n else " Almost no S&P 500 stock gained"
        if f is not None and abs(f) >= 2:
            a += f"고 투자 심리는 {'나아졌' if f > 0 else '더 움츠러들었'}어요."
            b += f", and sentiment {'improved' if f > 0 else 'weakened'}."
        else:
            a, b = a + "어요.", b + "."
    return {"k": a, "e": b}


def week_line(W, days):
    us, nq, kr = (g(W, k, "p") for k in ("SPY", "QQQ", "KOSPI"))
    if us is None and kr is None:
        return {"k": "이번 주 지수 자료가 아직 없어요.", "e": "No index data for this week yet."}
    t = lambda p: ("올랐" if p > 0 else "내렸") if abs(p) >= .3 else "거의 그대로였"
    e = lambda p: ("rose" if p > 0 else "fell") if abs(p) >= .3 else "were flat"
    if us is None or kr is None:
        p, a, b = (us, "미국", "US stocks") if us is not None else (kr, "한국", "Korean stocks")
        return {"k": f"이번 주 {a} 증시는 {t(p)}어요.", "e": f"{b} {e(p)} this week."}
    if t(us) == t(kr):
        return {"k": f"이번 주 한국과 미국 증시는 함께 {t(us)}어요.", "e": f"Korean and US stocks both {e(us)} this week."}
    return {"k": f"이번 주 한국 증시는 {t(kr)}고 미국 증시는 {t(us)}어요.", "e": f"Korean stocks {e(kr)} while US stocks {e(us)} this week."}


# ── 이번 주 모의매매 로봇(전진 기록만) ───────────────────────────
iso = lambda i: f"{i // 10000}-{i // 100 % 100:02d}-{i % 100:02d}"
SIGN = {"tq": ["기회신호", "Opportunity signal"], "bu": ["기회신호", "Opportunity signal"], "gold": ["황금신호", "Golden signal"], "strong": ["기회신호", "Opportunity signal"],
        "ai": ["AI 종합 예측 상위 테마", "Top AI-ranked theme"], "bull": ["눌림 뒤 반등 확인", "Rebound after a dip"], "care": ["ETF 근거 3개 이상", "Three or more ETF reasons"], "qld": ["나스닥 변동성 꺾임", "Nasdaq volatility rolling over"]}


def rules(repo):
    """로봇 이름과 사고파는 규칙 — 2026-12-28에 고정한 규칙 파일 그대로. 신호 이름만 지금 화면 이름으로 바꿔 적는다."""
    f = lambda s: (s or "").replace("강한다중", "기회신호").replace("다중신호", "정밀신호").replace("강한매수", "매수신호")
    return {str(r["no"]): {"n": r["name"], "buy": f(r.get("buy")), "sell": f(r.get("sell"))} for r in (jload(repo, "tools/ar-forward-rules.json") or {}).get("robots") or []}


def robots(F, a, b, bars=None, RU=None):
    """a~b(그 주 월~금) 안의 전진 기록. 거래가 없으면 0건으로 적고 다른 기록으로 채우지 않는다."""
    if not F or not F.get("days"):
        return None
    lo, hi = int(a.replace("-", "")), int(b.replace("-", ""))
    D = [x for x in F["days"] if x["d"] <= hi]
    W = [x for x in D if x["d"] >= lo and x.get("eq")]
    if not W:
        return {"start": F.get("start"), "from": None, "robots": [], "n": 0, "cases": [], "miss": [], "open": []}
    base = next((x for x in reversed(D) if x["d"] < W[0]["d"] and x.get("eq")), None)
    seed, name = F.get("seed") or 10000, {k: v["n"] for k, v in (RU or {}).items()}
    ds = [x["d"] for x in D]
    ret = lambda k: num((W[-1]["eq"][k] / (base["eq"][k] if base else seed) - 1) * 100) if W[-1]["eq"].get(k) is not None else None
    T = [t for t in F.get("trades") or [] if lo <= t["x"] <= hi]
    R = []
    for no in sorted((k for k in W[-1]["eq"] if k != "QQQ"), key=int):
        X = [t for t in T if str(t["no"]) == no]
        R.append({"no": int(no), "n": name.get(no) or f"로봇 {no}", "r": ret(no), "t": len(X), "w": sum(t["r"] > 0 for t in X), "l": sum(t["r"] <= 0 for t in X)})

    def row(t, no):
        """산 날의 기록에서 투자금을, 그 전날 주문에서 신호일을 찾는다. 없으면 비워 둔다."""
        d = next((x for x in D if x["d"] == t["d"]), {})
        by = next((x for x in g(d, "buy", str(no)) or [] if x["k"] == t["k"] and x["g"] == t["g"]), {})
        s = next((x["d"] for x in reversed(D) if x["d"] < t["d"] and any(o["k"] == t["k"] and o["side"] == "buy" for o in g(x, "order", str(no)) or [])), None)
        am = by.get("a")
        return {"no": no, "rn": name.get(str(no)) or f"로봇 {no}", "k": t["k"], "g": SIGN.get(t["g"], [t["g"], t["g"]]), "buy": g(RU, str(no), "buy"), "sell": g(RU, str(no), "sell"), "s": iso(s) if s else None, "d": iso(t["d"]), "p": t["p"], "a": am, "q": num(am / t["p"], 4) if am and t["p"] else None}
    done = []
    for t in T:
        r = row(t, t["no"])
        r.update({"x": iso(t["x"]), "xp": t["xp"], "r": num(t["r"] * 100), "why": t["why"], "pl": num(r["a"] * t["r"]) if r["a"] else None, "gr": num((t["xp"] / t["p"] - 1) * 100) if t["p"] else None,
                  "h": sum(1 for q in ds if t["d"] < q <= t["x"])})
        done.append(r)
    win, loss = [t for t in done if t["r"] > 0], [t for t in done if t["r"] <= 0]
    # 대표 사례는 고르는 규칙을 고정한다: 가장 많이 번 거래 하나, 가장 많이 잃은 거래 하나
    cases = ([max(win, key=lambda t: (t["r"], t["x"], t["k"]))] if win else []) + ([min(loss, key=lambda t: (t["r"], t["x"], t["k"]))] if loss else [])
    miss = [{"no": int(no), "rn": name.get(no) or f"로봇 {no}", "d": iso(x["d"]), "k": m[0], "why": m[1]} for x in W for no, L in (x.get("miss") or {}).items() for m in L]
    opn = []
    for no, s in (F.get("acc") or {}).items():
        for h in s.get("held") or []:
            if h["d"] <= hi:
                r = row({"k": h["k"], "g": h["g"], "d": h["d"], "p": h["p"]}, int(no))
                r.update({"r": num((h["v"] / h["a"] - 1) * 100) if W[-1]["d"] == D[-1]["d"] and h.get("a") else None, "h": sum(1 for q in ds if h["d"] < q <= hi)})
                opn.append(r)
    for t in cases + opn[:2]:
        t["b"] = bars(t["k"], t["s"] or t["d"], t.get("x") or iso(W[-1]["d"])) if bars else None
    return {"start": F.get("start"), "from": iso(W[0]["d"]), "to": iso(W[-1]["d"]), "qqq": ret("QQQ"), "robots": R, "n": len(T), "w": len(win), "l": len(loss), "by": {k: sum(t["why"] == k for t in T) for k in sorted({t["why"] for t in T})}, "avg": num(sum(t["r"] for t in done) / len(done)) if done else None,
            "orders": sum(len(L) for x in W for L in (x.get("order") or {}).values()), "cases": cases, "miss": miss[:3], "nm": len(miss), "open": opn[:5], "no": len(opn)}


def bar_source(sig, fetch=True):
    """거래한 종목의 실제 일봉 — 원장(ohlc60)에 있으면 그것을, 없으면 야후에서 받는다. 못 받으면 None(그래프를 그리지 않는다)."""
    by = {s["ticker"]: s.get("ohlc60") for s in sig["stocks"]}

    def f(k, a, b):
        R = by.get(k)
        if not R and fetch and os.environ.get("CI"):
            try:
                import yfinance as yf
                h = yf.download(k, start=(dt.date.fromisoformat(a) - dt.timedelta(days=45)).isoformat(), end=(dt.date.fromisoformat(b) + dt.timedelta(days=1)).isoformat(), auto_adjust=False, progress=False, multi_level_index=False)
                R = [[i.strftime("%Y-%m-%d"), *(round(float(x), 4) for x in (r.Open, r.High, r.Low, r.Close))] for i, r in h.iterrows()]
            except Exception as e:                                   # noqa: BLE001 — 봉이 없으면 그래프만 뺀다
                print("::warning::로봇 거래 봉을 받지 못함", k, str(e)[:80])
        R = [r[:5] for r in R or [] if r and r[4] and r[0] <= b]
        i = next((n for n, r in enumerate(R) if r[0] >= a), None)
        return R[max(0, i - 10):] if i is not None else None
    return f


# ── 한 주 ─────────────────────────────────────────────
def build(repo, sat, asof, sig, now, ref=None):
    """sat = 발행 토요일. → {days, week, next, robot}"""
    G = Git(repo, ref or os.environ.get("WEEKLY_REF") or "HEAD")
    mon = sat - dt.timedelta(days=5)
    C, five = Cal(mon, sat), [mon + dt.timedelta(days=i) for i in range(5)]
    # 미국만 쉬는 금요일에도 한국 종가는 들어온다 → 시장마다 그 주에 이미 끝난 마지막 거래일까지만 본다
    kr = max((d for d in C.S["kr"] if d < sat and C.close("kr", d) <= now), default=mon).isoformat()
    P = closes(sig, {"SPY": asof, "QQQ": asof, "KOSPI": kr})
    base = C.prv("us", mon)                                          # 변화를 세는 출발점 = 지난주 마지막 미국 거래일
    was, _ = snap(G, C, base, now, None)
    prev, prev_f = was, facts(was, None)
    ev, sigs, days = sig.get("market_events") or [], [sig], []
    for d in five:
        ds, row = d.isoformat(), {"d": d.isoformat(), "w": DAYS[d.weekday()], "us": C.kind("us", d), "kr": C.kind("kr", d), "px": {}}
        for k, m in (("SPY", "us"), ("QQQ", "us"), ("KOSPI", "kr")):
            row["px"][k] = chg(P, k, ds) if C.on(m, d) else None
        if C.on("us", d) and ds <= asof:
            S, at = snap(G, C, d, now, prev)
            f = facts(S, prev)
            row.update(f, at=at)
            for k in ("vix", "ndx"):
                a, b = f.get(k), prev_f.get(k)
                row["d" + k] = num(a - b) if a is not None and b is not None else None
            prev, prev_f = S, {**prev_f, **{k: v for k, v in f.items() if v is not None}}
        row["ev"] = events_on(ev, ds)
        days.append(row)
    # 그 주에 저장된 원장 하나를 더 본다(실적 날짜가 다음 분기로 넘어가기 전 기록)
    for h, _ in G.commits("signals.json", C.close("us", base), C.close("us", base) + dt.timedelta(days=3))[:1]:
        sigs.append(G.show(h, "signals.json"))
    E = earn(sigs)
    for r in days:
        r["er"] = sorted((v for (d, _), v in E.items() if d == r["d"]), key=lambda x: x["k"])
        r["say"] = line(r)
    last = {k: max((d for d in P[k] if d >= mon.isoformat()), default=None) for k in P}
    was_d = {k: max((d for d in P[k] if d < mon.isoformat()), default=None) for k in P}
    W = {k: {"p": num((P[k][last[k]] / P[k][was_d[k]] - 1) * 100), "a": was_d[k], "b": last[k], "v": num(P[k][last[k]])} if last[k] and was_d[k] else None for k in P}
    b0 = facts(was, None)
    W["d0"] = {"d": base.isoformat(), "vix": b0.get("vix"), "ndx": b0.get("ndx"), "gpr": g(b0, "gpr", "p"), "gprd": g(b0, "gpr", "d"), "nl": g(b0, "liq", "nl", 0), "px": {k: num(P[k].get(was_d[k])) for k in P if was_d[k]}}
    W["say"] = week_line(W, days)
    # 일정 자료를 받지 못한 날은 '이벤트 없음'으로 적지 않는다
    return {"days": days, "week": W, "evok": bool(ev) and g(sig, "calendar_status", "ok") is not False, "next": coming(C, sat, ev, E), "robot": robots(jload(repo, "backtest/robot-forward.json"), mon.isoformat(), asof, bar_source(sig), rules(repo))}


def coming(C, sat, ev, E):
    """다음 주(월~금) 일정 + 그 뒤 가장 가까운 주요 발표 두 개. 시장 이벤트·실적·휴장만 — 저장된 것만 적는다."""
    L = []
    for i in range(2, 7):
        d = sat + dt.timedelta(days=i)
        ds = d.isoformat()
        r = {"d": ds, "w": DAYS[d.weekday()], "us": C.kind("us", d), "kr": C.kind("kr", d), "ev": events_on(ev, ds), "er": sorted((v for (x, _), v in E.items() if x == ds), key=lambda x: x["k"])}
        if r["ev"] or r["er"] or r["us"] != "open" or r["kr"] != "open":
            L.append(r)
    end, later = (sat + dt.timedelta(days=6)).isoformat(), []
    for d in sorted({e["date"] for e in ev if e["date"] > end})[:2]:
        later.append({"d": d, "ev": events_on(ev, d)})
    return {"a": (sat + dt.timedelta(days=2)).isoformat(), "b": end, "days": L, "later": later}


def jload(repo, p):
    try:
        with open(os.path.join(repo, p), encoding="utf-8") as f:
            return json.load(f)
    except FileNotFoundError:
        return None


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--sat", required=True)
    ap.add_argument("--repo", default=ROOT)
    ap.add_argument("--ref", default="HEAD")
    ap.add_argument("--now", default="")
    ap.add_argument("--signals", default="")
    a = ap.parse_args()
    now = dt.datetime.fromisoformat(a.now).astimezone(UTC) if a.now else dt.datetime.now(UTC)
    sig = json.load(open(a.signals or os.path.join(a.repo, "signals.json"), encoding="utf-8"))
    sat = dt.date.fromisoformat(a.sat)
    C = Cal(sat - dt.timedelta(days=5), sat)
    asof = max(d for d in C.S["us"] if d < sat and C.close("us", d) < now).isoformat()
    json.dump(build(a.repo, sat, asof, sig, now, a.ref), sys.stdout, ensure_ascii=False, indent=1)
