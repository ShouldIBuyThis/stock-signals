#!/usr/bin/env python3
"""첫 화면 뉴스 배너 자료 — backtest/market_banner.json(화면용 약 2KB) + backtest/news_counts.json(주제별 하루 기사 수 31일 · 배포 안 함)
econ-daily.yml이 미장 갱신·옵션·경제 갱신 뒤에 부른다. 정보 표시 전용 — evaluate()·점수·등급·원장과 무관하다.
  news   : 그 거래일 22:00 UTC 전 24시간의 보도량 TOP3 (tools/news-top3.py build · GDELT)
  spread : S&P500 확산도 (tools/sp500-spread.py · 야후·위키백과)
  gpr·px : 이미 저장된 backtest/alternative_data.json에서 옮긴다(새로 받거나 계산하지 않는다)
네 부분은 서로 독립이다. 한 부분이 실패하면 그 부분만 이전 자료와 이전 날짜를 그대로 둔다. 이미 그 거래일 자료면 다시 받지 않는다.
사용: python tools/market-banner.py --session 2026-12-22 [--dir backtest]"""
import argparse, datetime as dt, importlib.util, json, os, sys

HERE = os.path.dirname(os.path.abspath(__file__))
KEEP = ("name", "x", "n", "usual", "outlets", "title", "url")
SEC_EN = {"기술": "Technology", "금융": "Financials", "헬스케어": "Health care", "경기소비재": "Consumer discretionary", "커뮤니케이션": "Communication", "산업재": "Industrials",
          "필수소비재": "Consumer staples", "에너지": "Energy", "유틸리티": "Utilities", "소재": "Materials", "부동산": "Real estate"}      # 영어 화면용
PX = (("CL=F", "WTI"), ("GC=F", "금"), ("DX-Y.NYB", "달러지수"))


def tool(name):
    sp = importlib.util.spec_from_file_location(name.replace("-", "_"), os.path.join(HERE, name + ".py"))
    m = importlib.util.module_from_spec(sp)
    sys.modules[sp.name] = m      # 여러 프로세스로 나눠 셀 때 함수를 찾을 수 있게
    sp.loader.exec_module(m)
    return m


def load(p):
    try: return json.load(open(p, encoding="utf8"))
    except (OSError, ValueError): return {}


def save(p, d):
    with open(p + ".tmp", "w", encoding="utf8") as f: json.dump(d, f, ensure_ascii=False, separators=(",", ":"))
    os.replace(p + ".tmp", p)


def update(folder, session, now, news=None, spread=None, redo=()):
    pb, pc = os.path.join(folder, "market_banner.json"), os.path.join(folder, "news_counts.json")
    old, cnt = load(pb), load(pc)
    out, new_cnt = {k: old[k] for k in ("news", "gpr", "px", "spread") if k in old}, None

    def part(name, fn):
        try:
            r = fn()
            if r: out[name] = r
        except Exception as e: print(f"::warning::뉴스 배너 {name} 갱신 실패 — 이전 자료({(old.get(name) or {}).get('date', '없음')}) 유지: {type(e).__name__} {str(e)[:160]}")

    def f_news():
        nonlocal new_cnt
        if (old.get("news") or {}).get("date", "") >= session: return None
        if now < dt.datetime.fromisoformat(session + "T22:05:00+00:00"): print("뉴스: 22:05 UTC 전이라 다음 실행에서 받음"); return None
        T = news or tool("news-top3")
        r = T.build(dt.date.fromisoformat(session), cnt.get("hist", {}) if cnt.get("rules") == T.RULE_HASH else {})
        new_cnt = {"rules": r["rules"], "hist": r["hist"]}
        return {"date": session, **{t: [{k: x[k] for k in KEEP} for x in r["top"][t] if x["url"].startswith(("https://", "http://"))] for t in "gm"}}

    def f_spread():
        if "spread" not in redo and (old.get("spread") or {}).get("date", "") >= session: return None   # --redo spread: 그 거래일 확산도를 다시 계산(자료 보완용)
        r = (spread or tool("sp500-spread")).spread(session)
        return {**{k: r[k] for k in ("date", "index", "n", "members", "up", "beat", "sectors_up")}, "best": [*r["best"], SEC_EN.get(r["best"][0], "")]}

    st = (load(os.path.join(folder, "alternative_data.json")).get("geo") or {}).get("state") or {}

    def f_gpr():
        g = st["gpr"]; return {"p": round(g["pctl10y"]), "date": g["last"]}

    def f_px():
        rows = [[n, st["prices"][k]["d20"], st["prices"][k]["last"]] for k, n in PX if (st["prices"].get(k) or {}).get("d20") is not None]
        return {"date": max(r[2] for r in rows), "rows": rows}

    for n, fn in (("gpr", f_gpr), ("px", f_px), ("spread", f_spread), ("news", f_news)): part(n, fn)
    if new_cnt: save(pc, new_cnt)
    if out != old: save(pb, out)
    print("뉴스 배너", "바뀜" if out != old else "변경 없음", json.dumps({k: v.get("date") for k, v in out.items()}, ensure_ascii=False),
          json.dumps({t: [f"{r['name']} {r['x']}배" for r in out["news"][t]] for t in "gm"} if "news" in out else {}, ensure_ascii=False))
    return out


if __name__ == "__main__":
    a = argparse.ArgumentParser(); a.add_argument("--session", required=True); a.add_argument("--dir", default="backtest")
    a.add_argument("--redo", default="", help="쉼표로 구분 — 이미 그 거래일 자료가 있어도 다시 계산할 부분(현재 spread만)"); a = a.parse_args()
    update(a.dir, a.session, dt.datetime.now(dt.timezone.utc), redo=tuple(x for x in a.redo.split(",") if x))
