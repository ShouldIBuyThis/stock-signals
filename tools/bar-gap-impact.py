#!/usr/bin/env python3
"""빠진 봉(미국 12-22)이 12-23 신호에 준 영향 — 읽기 전용. 저장소 파일을 바꾸지 않고 /tmp에 다시 계산한 판을 만들어 비교한다.
계산은 main.py의 analyze()·market_state()와 화면의 evaluate()를 그대로 쓴다."""
import copy, json, os, subprocess, sys, time
from concurrent.futures import ThreadPoolExecutor
REPO = os.path.dirname(os.path.dirname(os.path.abspath(__file__))); os.chdir(REPO); sys.path.insert(0, REPO); sys.dont_write_bytecode = True
os.environ["RUN_SCOPE"] = "us"
import main as M
OUT = "/tmp/gap"; os.makedirs(OUT, exist_ok=True); T0 = time.time()
D = json.load(open("signals.json", encoding="utf-8")); N = copy.deepcopy(D); DAY = D["market"]["last_date"]; F = M.HIST_FIELDS; ix = {f: i for i, f in enumerate(F)}
rows = [s for s in N["stocks"] if not s["ticker"].endswith((".KS", ".KQ", ".HK"))]
def one(s):
    for _ in range(2):
        try: return s["ticker"], M.analyze(s["ticker"], s["name"], s["category"])
        except Exception as e: err = e; time.sleep(1)
    return s["ticker"], str(err)[:80]
with ThreadPoolExecutor(4) as ex: R = dict(ex.map(one, rows))
mkt = M.market_state(M.MARKET_TICKER); bad = {t: r for t, r in R.items() if isinstance(r, str) or r.get("last_date") != DAY}
print(f"[{time.time()-T0:.0f}s] 다시 계산 {len(R) - len(bad)}/{len(R)} · 제외", {t: (r if isinstance(r, str) else r.get("last_date")) for t, r in bad.items()})
print("남은 빠진 봉", {t: r["_bar_gaps"] for t, r in R.items() if not isinstance(r, str) and r.get("_bar_gaps")})
ks = ("last_date", "level", "below_ma20", "price", "ma20", "ret20", "detail"); print("시장 국면(QQQ)", {k: (D["market"].get(k), mkt.get(k)) for k in ks})
N["market"] = {**N["market"], **{k: mkt.get(k) for k in mkt if k in N["market"]}}; px = []; ch = []
for s in rows:
    r = R[s["ticker"]]
    if s["ticker"] in bad: continue
    if abs(r["price"] / s["price"] - 1) > 1e-3: px.append((s["ticker"], s["price"], r["price"]))
    ch.append((s["ticker"], s["change_1d"], r["change_1d"]))
    lv, wk, rt = M.market_inputs_for(s["ticker"], mkt["level"], mkt.get("ret20"))
    s.update({k: v for k, v in r.items() if k in s and k not in ("hist", "ticker", "name", "category", "earnings") and not k.startswith(("prev_", "earnings"))}); s.update(market_level=lv, market_weak=wk, market_ret20=rt)
    if s.get("ret20") is not None and rt is not None: s["rs20"] = M.safe(float(s["ret20"]) - float(rt))
    if s["hist"][-1][ix["date"]] == DAY: s["hist"][-1] = [s.get("last_date") if f == "date" else s.get(f) for f in F]
print("12-23 종가가 다른 종목", px, "· 등락률이 달라진 종목", sum(abs(a - b) > .05 for _, a, b in ch if a is not None and b is not None), "/", len(ch), "· 부호 반대", sum(a * b < 0 for _, a, b in ch if a is not None and b is not None))
json.dump(N, open(OUT + "/new.json", "w", encoding="utf-8"), ensure_ascii=False)
print(subprocess.run(["node", "tools/bar-gap-impact.js", "signals.json", OUT + "/new.json"], capture_output=True, text=True).stdout)
import yfinance as yf, pandas as pd
d = yf.download(["^GSPC", "SPY", "QQQ", "CL=F", "BZ=F", "GC=F", "DX-Y.NYB", "NG=F"], start="2026-12-15", auto_adjust=False, progress=False)["Close"]; print(d.loc[:DAY].tail(4).round(2).to_string())
