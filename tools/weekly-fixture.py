#!/usr/bin/env python3
"""주간 브리핑 시험용 가짜 저장소 — 이름과 숫자는 모두 시험용이다(발행 도구는 이 파일을 부르지 않는다).

하루에 한 번씩 저장된 것처럼 날짜를 적어 커밋한 작은 git 저장소를 만들고, 진짜 도구(weekly-journal.py)로 읽는다.
  make(폴더, 토요일, 옵션) → (일지, 도구 모듈, 원장, 지금 시각)"""
import datetime as dt, importlib.util, json, os, subprocess

HERE = os.path.dirname(os.path.abspath(__file__))
UTC = dt.timezone.utc


def tool():
    s = importlib.util.spec_from_file_location("weekly_journal", os.path.join(HERE, "weekly-journal.py"))
    m = importlib.util.module_from_spec(s)
    s.loader.exec_module(m)
    return m


def forward(J, C, mon, asof, trades=True):
    """전진 기록 모양의 시험 자료 — 익절 1 · 손절 1 · 미체결 1 · 진행 중 1."""
    n = lambda d: int(d.isoformat().replace("-", ""))
    D = sorted(d for d in C.S["us"] if mon - dt.timedelta(days=12) <= d <= asof)
    W = [d for d in D if d >= mon]
    days = [{"d": n(d), "eq": {"1": 10000 + 20 * i, "4": 10000 + 35 * i, "QQQ": 10000 + 12 * i}, "buy": {}, "order": {}, "miss": {}} for i, d in enumerate(D)]
    at = {x["d"]: x for x in days}
    F = {"start": D[0].isoformat(), "seed": 10000, "days": days, "trades": [], "acc": {"1": {"held": []}, "4": {"held": []}}}
    if trades and len(W) >= 3:
        s0, b0 = D[D.index(W[0]) - 2], D[D.index(W[0]) - 1]
        at[n(s0)]["order"] = {"4": [{"side": "buy", "k": "NVDA", "g": "gold", "why": "시험"}, {"side": "buy", "k": "AMD", "g": "strong", "why": "시험"}]}
        at[n(b0)]["buy"] = {"4": [{"k": "NVDA", "g": "gold", "a": 3000, "p": 100}, {"k": "AMD", "g": "strong", "a": 2500, "p": 200}]}
        at[n(W[0])]["miss"] = {"4": [["MU", "다음 날 시가가 살 수 있는 가격보다 높음"]]}
        at[n(W[0])]["order"] = {"4": [{"side": "buy", "k": "AVGO", "g": "gold", "why": "시험"}]}
        at[n(W[1])]["buy"] = {"4": [{"k": "AVGO", "g": "gold", "a": 2000, "p": 50}]}
        F["trades"] = [{"no": 4, "k": "NVDA", "g": "gold", "d": n(b0), "x": n(W[1]), "r": .0632, "why": "익절", "p": 100, "xp": 106.5},
                       {"no": 4, "k": "AMD", "g": "strong", "d": n(b0), "x": n(W[2]), "r": -.0418, "why": "기한", "p": 200, "xp": 192}]
        F["acc"]["4"]["held"] = [{"k": "AVGO", "g": "gold", "d": n(W[1]), "p": 50, "a": 2000, "v": 2030}]
    return F


def signals(C, mon, sat, kr_end=None):
    """원장 모양 — 지수 종가와 거래한 종목의 일봉."""
    us, kr = (sorted(d for d in C.S[m] if d < sat) for m in ("us", "kr"))
    px = lambda L, a, k: [[d.isoformat(), round(a * (1 + .01 * ((i * k) % 5 - 2)), 2)] for i, d in enumerate(L)]
    q = px(us, 600, 2)
    bar = lambda L, a, s: [[d.isoformat(), a * (1 + s * i), a * (1 + s * i) * 1.02, a * (1 + s * i) * .98, a * (1 + s * i) * 1.005] for i, d in enumerate(L)]
    st = [{"ticker": "SPY", "hist": px(us, 700, 3), "ohlc60": []}, {"ticker": "069500.KS", "hist": px(kr, 80000, 1), "ohlc60": []}]
    st += [{"ticker": t, "name": t, "hist": [], "ohlc60": bar(us, a, s)} for t, a, s in (("NVDA", 92, .006), ("AMD", 210, -.005), ("AVGO", 49, .002))]
    st[2]["earnings"] = {"date": (sat + dt.timedelta(days=4)).isoformat(), "timing": "AMC"}
    ev = [{"date": (mon + dt.timedelta(days=1)).isoformat(), "type": "CPI", "at": f"{mon + dt.timedelta(days=1)}T13:30:00Z"}, {"date": (sat + dt.timedelta(days=5)).isoformat(), "type": "FOMC", "at": f"{sat + dt.timedelta(days=5)}T19:00:00Z"}]
    return {"market_events": ev, "qqq_signal_hist": [{"date": d, "price": p} for d, p in q], "stocks": st}


def make(root, sat, skip=(), late=(), trades=True, now=None):
    """skip = 저장이 아예 없던 날 · late = 파일은 저장됐지만 안에 적힌 날짜가 전날 것인 날"""
    J = tool()
    os.makedirs(os.path.join(root, "backtest"), exist_ok=True)
    os.makedirs(os.path.join(root, "tools"), exist_ok=True)
    git = lambda *a, **k: subprocess.run(["git", "-C", root, "-c", "user.name=t", "-c", "user.email=t@example.org", *a], check=True, capture_output=True, **k)
    git("init", "-q")
    put = lambda p, d: open(os.path.join(root, p), "w", encoding="utf-8").write(json.dumps(d, ensure_ascii=False))
    mon = sat - dt.timedelta(days=5)
    C = J.Cal(mon, sat)
    now = now or dt.datetime.combine(sat, dt.time(0, 0), UTC)
    us = [d for d in sorted(C.S["us"]) if C.prv("us", C.prv("us", mon)) <= d < sat]
    asof = max(d for d in us if C.close("us", d) < now)
    S = signals(C, mon, sat)
    put("tools/ar-forward-rules.json", {"robots": [{"no": 1, "name": "시험 로봇 하나", "buy": "강한다중", "sell": "시험"}, {"no": 4, "name": "시험 로봇 넷", "buy": "황금신호가 켜진 다음 날 시가", "sell": "목표가에 닿거나 기한이 차면"}]})
    put("backtest/robot-forward.json", forward(J, C, mon, asof, trades))
    put("signals.json", S)
    for i, d in enumerate(us):
        if d in skip or C.close("us", d) >= now:
            continue
        s = (C.prv("us", d) if d in late else d).isoformat()
        put("backtest/market_banner.json", {"news": {"date": s, "m": [{"name": f"시험 뉴스 {i}-1", "x": 1.5 + i / 10, "n": 90 + i, "usual": 55, "outlets": 40, "title": f"시험 기사 제목 {i}", "url": f"https://example.org/{i}/1"}, {"name": f"시험 뉴스 {i}-2", "x": 2.6, "n": 60, "usual": 20, "outlets": 20, "title": "둘째", "url": "https://example.org/2"}], "g": []},
                                            "spread": {"date": s, "up": 40 + i, "n": 500, "best": ["Tech", 1.2]}, "gpr": {"p": 60 + 4 * i, "date": s}, "px": {"rows": [["WTI", 80 + i, s]]}})
        put("backtest/option_daily.json", {"meta": {"session": s}, "index": {"SPY": {"vix": 15 + i * .7, "pcr_oi": 1.5 + i / 20, "gexA_adv": 12 - 8 * i}}, "summary": {"flow": {"label": "안정(양감마)" if i < 4 else "불안(음감마·고변동)"}}})
        ob = lambda k: (d - dt.timedelta(days=k)).isoformat()
        put("backtest/alternative_data.json", {"meta": {"session": s}, "sources": {"s": {"org": "시험 기관", "url": "https://example.org/econ"}}, "indicators": {"a": {"name": "시험 재고 지표", "unit": "천 배럴", "src": "s", "native_obs": "2026-11-01" if i < 3 else "2026-12-01", "native_value": 100 if i < 3 else 104}, "b": {"name": "그대로인 지표", "src": "s", "native_obs": "2026-11-01", "native_value": 5}}})
        put("backtest/theme_env.json", {"ind": {}, "src": {}})
        put("backtest/fear_greed.json", {"items": {"ndx": {"v": 50 - 3 * i, "d": s}}})
        L = [x.isoformat() for x in us[:i + 1]]
        put("backtest/liquidity.json", {"daily": {"d": L, "nl": [5800 + 10 * k for k in range(len(L))], "tga": [900 - 5 * k for k in range(len(L))], "onrrp": [1.0] * len(L)}})
        t = (C.close("us", d) + dt.timedelta(minutes=80)).isoformat()
        git("add", "-A")
        git("commit", "-q", "--allow-empty", "-m", s, env=dict(os.environ, GIT_AUTHOR_DATE=t, GIT_COMMITTER_DATE=t))
    return J.build(root, sat, asof.isoformat(), S, now), J, S, now
