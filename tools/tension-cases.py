"""세계 긴장도 과거 사례(표시 전용 · 원장 아님). 사건 목록과 고르는 기준은 결과를 보기 전에 정했다. 산식은 tools/econ-daily.py의 게이지와 같다(30일 평균의 10년 백분위).
   실행: python3 tools/tension-cases.py [나갈 JSON]   (야후·제공처 접속이 되는 CI에서) · 자체 시험: --selftest"""
import sys, io, json, time, datetime as D, urllib.request, urllib.error
import numpy as np, pandas as pd
B = "https://www.matteoiacoviello.com/"; UA = {"User-Agent": "Mozilla/5.0 (research script)"}
EV = [("2001-09-11", "sep11", "미국 9·11 테러"), ("2003-03-20", "iraq", "이라크 전쟁"), ("2014-03-01", "crimea", "러시아의 크림반도 개입"),
      ("2020-01-03", "soleimani", "미국의 솔레이마니 공격"), ("2022-02-24", "ukraine", "러시아·우크라이나 전쟁"), ("2023-10-07", "gaza", "이스라엘·하마스 전쟁"),
      ("2024-04-13", "iran1", "이란의 이스라엘 공격"), ("2024-10-01", "iran2", "이란의 두 번째 이스라엘 공격"), ("2025-06-13", "war12", "이스라엘·이란 12일 전쟁"),
      ("2026-01-03", "venezuela", "미국의 베네수엘라 공격"), ("2026-02-28", "iranwar", "미국·이스라엘의 이란 공격"), ("2026-12-28", "cuba", "미국의 쿠바 공격")]
PX = {"sp": "^GSPC", "nq": "^IXIC", "gold": "GC=F", "oil": "CL=F"}; HI = 80

def http(u):
    for k in range(3):
        try: return urllib.request.urlopen(urllib.request.Request(u, headers=UA), timeout=40).read()
        except urllib.error.HTTPError as e:
            if e.code == 404: return None
        except Exception: pass
        time.sleep(2 + 3 * k)
    return None

def read(b):
    df = pd.read_excel(io.BytesIO(b), sheet_name=0, engine="xlrd"); df.columns = [str(c).strip() for c in df.columns]
    day = next(c for c in df.columns if c.upper() == "DAY"); idx = pd.to_datetime(df[day].astype(int).astype(str), format="%Y%m%d", errors="coerce")
    return pd.Series(pd.to_numeric(df["GPRD"], errors="coerce").values, index=idx).dropna().sort_index()

def gauge(g, end=None):
    """게이지 값과 그 바탕 — end까지의 자료만 쓴다."""
    g = g if end is None else g[g.index <= pd.Timestamp(end)]; m = g.rolling(30).mean()
    if not len(m) or np.isnan(m.iloc[-1]): return None
    h = m[m.index >= m.index[-1] - pd.DateOffset(years=10)].dropna()
    return {"p": float(round((h < m.iloc[-1]).mean() * 100)), "ma30": round(float(m.iloc[-1]), 1), "d": str(m.index[-1].date()), "n": int(len(h))}

def gauges(g):
    """날마다의 게이지(그날까지 자료만) — 10년 치가 다 찬 날부터."""
    m = g.rolling(30).mean().dropna(); v, ix = m.values, m.index; lo = ix.searchsorted(ix - pd.DateOffset(years=10)); out = np.full(len(v), np.nan)
    for i in range(len(v)):
        if ix[i] - pd.DateOffset(years=10) >= ix[0]: out[i] = round((v[lo[i]:i + 1] < v[i]).mean() * 100)
    return pd.Series(out, index=ix).dropna()

def vintage(day, back=40):
    """day 하루 전까지 공개된 마지막 보관본."""
    for k in range(1, back):
        d = D.date.fromisoformat(day) - D.timedelta(days=k); b = http(f"{B}gpr_archive_files/data_gpr_daily_recent_{d:%Y%m%d}.xls")
        if b: return str(d), read(b)
        time.sleep(.1)
    return None, None

def closed(s, now=None):
    """마감되지 않은 오늘 봉은 뺀다(뉴욕 17:30 뒤에만 오늘 봉을 쓴다 — 금·유가 선물이 17시에 마감)."""
    n = pd.Timestamp(now) if now else pd.Timestamp.now(tz="America/New_York").tz_localize(None)
    return s[s.index < (n.normalize() + pd.Timedelta(days=1) if n >= n.normalize() + pd.Timedelta(hours=17, minutes=30) else n.normalize())]

def react(s, day):
    """사건 전 마지막 종가를 0으로 둔 뒤 흐름(%). 사건 날짜 '전날'까지의 마지막 종가가 기준."""
    s = s.dropna(); i = int(s.index.searchsorted(pd.Timestamp(day))) - 1
    if i < 0 or (pd.Timestamp(day) - s.index[i]).days > 10: return None
    b, a = float(s.iloc[i]), s.iloc[max(0, i - 20):i + 61]; r = lambda n: round((float(s.iloc[i + n]) / b - 1) * 100, 2) if i + n < len(s) else None
    f = s.iloc[i + 1:i + 21]; return {"base": str(s.index[i].date()), "px": round(b, 2), "r": [r(1), r(5), r(20), r(60)], "dd": round((min(float(f.min()), b) / b - 1) * 100, 2) if len(f) else None,
                                   "n": int(min(60, len(s) - 1 - i)), "o": int(i - max(0, i - 20)), "path": [round((float(x) / b - 1) * 100, 2) for x in a]}

def episodes(q, sp):
    """80 이상으로 올라선 때 전부. 다음 월요일(공개일) 종가부터 잰다."""
    hi, out, last = q[q >= HI], [], None
    for d in hi.index:
        if last is None or (d - last).days > 30: out.append(d)
        last = d
    rows = []
    for d in out:
        k = d + pd.Timedelta(days=(7 - d.weekday()) % 7 or 7); rows.append({"d": str(d.date()), "known": str(k.date()), "p": float(q[d]), **after(sp, k)})
    return rows

def after(sp, k):
    i = int(sp.index.searchsorted(k)); b = float(sp.iloc[i]) if i < len(sp) else None
    if b is None: return {"r20": None, "r60": None, "dd60": None}
    r = lambda n: round((float(sp.iloc[i + n]) / b - 1) * 100, 2) if i + n < len(sp) else None
    f = sp.iloc[i:i + 61]; return {"r20": r(20), "r60": r(60), "dd60": round((float(f.min()) / b - 1) * 100, 2) if i + 60 < len(sp) else None}

def rate(rows):
    a = [x for x in rows if x["r20"] is not None]; c = [x for x in rows if x["r60"] is not None]; pc = lambda n, m: round(100 * n / m, 1) if m else None
    return {"n20": len(a), "up20": pc(sum(x["r20"] > 0 for x in a), len(a)), "n60": len(c), "up60": pc(sum(x["r60"] > 0 for x in c), len(c)), "fall5": pc(sum(x["dd60"] < -5 for x in c), len(c)), "med60": round(float(np.median([x["r60"] for x in c])), 2) if c else None}

def vins(old): return {x["k"]: x["vin"] for x in old.get("events", []) if x.get("vin")}

def pack(J, sp, px, out):
    """화면용으로 줄인다. 제공처는 옛 공개본을 오래 두지 않으므로 한 번 확인한 '당시 값'은 지우지 않고 이어 간다."""
    import os
    old = json.load(open(out, encoding="utf-8")) if out and os.path.exists(out) else {}
    keep = vins(old)
    for x in J["events"]: x["vin"] = keep.get(x["k"]) or x["vin"]
    seen = {(a["d"], a["p"]) for a in old.get("site", [])}; site = list(old.get("site", J["site"])); b = "backtest/market_banner.json"
    if old and os.path.exists(b):                                      # 사이트가 실제로 보여 준 값을 날짜와 함께 덧붙인다(고치지 않는다)
        g = (json.load(open(b, encoding="utf-8")) or {}).get("gpr") or {}
        if g.get("date") and (g["date"], g["p"]) not in seen: site.append({"saved": J["made"], "d": g["date"], "p": g["p"]})
    J["site"] = site; quiet = [e for e in J["ep"] if e["quiet"]][::-1][:4]; J["quiet"] = []
    for e in quiet:                                                    # 최근 것부터 네 개 — 성적 순서가 아니다
        i = int(sp.index.searchsorted(pd.Timestamp(e["known"]))); d = str((sp.index[i] + pd.Timedelta(days=1)).date())
        q = [[int((a - pd.Timestamp(e["d"])).days), int(v)] for a, v in J["_q"][(J["_q"].index >= pd.Timestamp(e["d"]) - pd.Timedelta(days=60)) & (J["_q"].index <= pd.Timestamp(e["d"]) + pd.Timedelta(days=60))].iloc[::3].items()]
        J["quiet"].append({"day": e["d"], "known": e["known"], "p": e["p"], "g": q, "m": {a: react(s, d) for a, s in px.items()}})
    J.pop("_q"); J["ep"] = [[e["d"], int(e["p"]), e["r20"], e["r60"], e["dd60"], e["ev"], int(e["quiet"])] for e in J["ep"]]
    for x in J["events"] + J["quiet"]:
        for m in x["m"].values():
            if m: m["path"] = [round(v, 1) for v in m["path"]]
    J = json.loads(json.dumps(J, ensure_ascii=False))
    if old and all(J[k] == old.get(k) for k in J if k != "made"): J["made"] = old["made"]       # 달라진 것이 없으면 파일도 그대로(빈 커밋 방지)
    return J

def today(): return str((D.datetime.now(D.timezone.utc) + D.timedelta(hours=9)).date())      # 사이트 저장일과 같은 한국 날짜

def main(out):
    import os, yfinance as yf
    first = not (out and os.path.exists(out))      # 옛 공개본은 처음 만들 때만 찾는다(다음부터는 저장해 둔 값을 이어 간다)
    kept = {} if first else vins(json.load(open(out, encoding="utf-8")))
    cur = read(http(B + "gpr_files/data_gpr_daily_recent.xls")); q = gauges(cur); print("자료", cur.index[0].date(), cur.index[-1].date(), "게이지", q.index[0].date(), len(q))
    px = {k: yf.download(t, start="1994-01-01", auto_adjust=False, progress=False)["Close"].squeeze().dropna() for k, t in PX.items()}
    for k in px: px[k].index = pd.DatetimeIndex(px[k].index).tz_localize(None); px[k] = closed(px[k])
    print("시세", {k: (str(s.index[0].date()), str(s.index[-1].date()), len(s)) for k, s in px.items()})
    ev = []
    for day, k, n in EV:
        pre = str(D.date.fromisoformat(day) - D.timedelta(days=1)); vd, vs = vintage(day) if first and day >= "2018" else (None, None)
        x = {"day": day, "k": k, "n": n, "re": gauge(cur, pre), "vin": kept.get(k) or ({"pub": vd, **gauge(vs)} if vs is not None else None)}
        if x["vin"]: x["re_same"] = gauge(cur, x["vin"]["d"])        # 이어 온 '당시 값'도 매번 같은 날로 다시 계산한다
        g = q[(q.index >= pd.Timestamp(day) - pd.Timedelta(days=60)) & (q.index <= pd.Timestamp(day) + pd.Timedelta(days=60))]; x["g"] = [[int((d - pd.Timestamp(day)).days), int(v)] for d, v in g.iloc[::3].items()]
        x["m"] = {a: react(s, day) for a, s in px.items()}; ev.append(x)
    sp = px["sp"]; ep = episodes(q, sp); mon = [after(sp, d) for d in pd.date_range(q.index[0], sp.index[-1], freq="W-MON")]
    for e in ep:
        e["ev"] = [x["k"] for x in ev if 0 <= (pd.Timestamp(x["day"]) - pd.Timestamp(e["d"])).days <= 30]
        e["quiet"] = bool(e["r60"] is not None and e["r60"] > 0 and e["dd60"] >= -5)
    assert len(ep) >= 25 and all(x["m"]["sp"] and x["re"] for x in ev), "자료가 모자라요 — 이전 파일을 그대로 둔다"
    J = {"made": today(), "last": str(cur.index[-1].date()), "from": str(q.index[0].date()), "events": ev, "ep": ep, "rate": rate(ep), "base": rate(mon), "now": gauge(cur), "_q": q,
         "site": [{"saved": "2026-12-15", "d": "2026-12-14", "p": 71, "ma30": 131.8}, {"saved": "2026-12-22", "d": "2026-12-21", "p": 84, "ma30": 148.0}, {"saved": "2026-12-29", "d": "2026-12-28", "p": 68, "ma30": 128.7}]}
    J = pack(J, sp, px, out); s = json.dumps(J, ensure_ascii=False, separators=(",", ":"))
    if out: open(out, "w", encoding="utf-8").write(s)
    for x in ev: print(x["day"], x["n"], "| 당시", x["vin"], "| 다시", x["re"], "| 같은 날까지", x.get("re_same"), "|", {a: (v and (v["r"], v["dd"])) for a, v in x["m"].items()})
    print("높았던 때", len(ep), J["rate"], "아무 월요일", J["base"], "조용", sum(e["quiet"] for e in ep), "사건 겹침", [(e["d"], e["ev"]) for e in ep if e["ev"]])
    print("조용했던 최근 네 번", [(x["day"], {a: v and v["r"] for a, v in x["m"].items()}) for x in J["quiet"]])
    print("@@J" + s)

def selftest():
    ix = pd.date_range("1985-01-01", "2005-12-31"); rng = np.random.default_rng(1); g = pd.Series(100 + rng.normal(0, 10, len(ix)), index=ix); g["2003-01-01":"2003-02-15"] = 300
    q = gauges(g); assert q.index[0] >= pd.Timestamp("1995-01-01"); d = pd.Timestamp("2002-06-03"); a = gauge(g, d); assert a["p"] == q[d], (a, q[d])
    h = g.copy(); h[h.index > d] = 9999; assert gauge(h, d) == a and gauges(h)[d] == q[d]                          # 미래 자료를 바꿔도 같은 값
    s = pd.Series(np.arange(100.0, 100.0 + len(pd.bdate_range("2002-01-01", "2003-12-31"))), index=pd.bdate_range("2002-01-01", "2003-12-31"))
    r = react(s, "2003-01-04"); assert r["base"] == "2003-01-03" and r["r"][0] == round(100 / float(s["2003-01-03"]), 2) and r["path"][r["o"]] == 0 and r["dd"] == 0; assert react(s, "2003-12-31")["r"][1] is None
    e = [x for x in episodes(q, s) if x["d"].startswith("2003")]; assert e and pd.Timestamp(e[0]["known"]).weekday() == 0 and e[0]["known"] > e[0]["d"]
    t = pd.Series([1.0, 2.0], index=pd.to_datetime(["2026-12-30", "2026-12-31"])); assert len(closed(t, "2026-12-31 07:20")) == 1 and len(closed(t, "2026-12-31 17:31")) == 2 and len(closed(t, "2027-01-01 02:00")) == 2; assert vins({"events": [{"k": "a", "vin": {"d": "x"}}, {"k": "b", "vin": None}, {"k": "c"}]}) == {"a": {"d": "x"}} and vins({}) == {}; print("자체 시험 통과")

if __name__ == "__main__":
    a = [x for x in sys.argv[1:] if not x.startswith("--")]
    selftest() if "--selftest" in sys.argv else main(a[0] if a else None)
