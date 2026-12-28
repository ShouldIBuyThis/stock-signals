#!/usr/bin/env python3
"""교집합 매매 로봇 연구 ② 종목마다 하루하루의 네 재료 표 만들기(읽기 전용 · 야후를 부르지 않는다 · 수익률을 계산하지 않는다).

기준: docs/2026-12-28-intersection-robot-prereg.md. 지표는 main.analyze(), 등급·다중·캔들·오늘의 신호는 index.html 함수(tools/ix-eval.js),
일봉 손질·시가총액·업종 흐름·나스닥 등급은 앞 연구 sf-build.py·pf-build.py·pf-eval.js 것을 그대로 부른다.
사용: python tools/ix-build.py --raw /tmp/lab-data/raw.pkl --out /tmp/ix [--fresh] [--shard 0/2] [--jobs 4] [--selftest] [--few 0]
"""
import argparse
import gc
import hashlib
import importlib.util
import json
import os
import pickle
import subprocess
import sys
import time
from multiprocessing import Pool

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__))); sys.path.insert(0, ROOT)
import numpy as np
import pandas as pd
import main as M


def mod(n, f):
    sp = importlib.util.spec_from_file_location(n, os.path.join(ROOT, "tools", f)); m = importlib.util.module_from_spec(sp); sys.modules[n] = m; sp.loader.exec_module(m); return m


PB = mod("pfb", "pf-build.py"); B = PB.B; L = mod("arl", "ar-lib.py")
SIG = ["grade", "rs", "ps", "tier", "cdl", "nup", "ndiff", "red", "org", "shape", "blk", "eh", "eb", "gp"]     # ndiff = 캔들 코드와 다른 상승 신호 수
_S = {}
D0X = None                                          # (대상일 시작, 시장 자료 시작) — 다른 기간을 만들 때만 fr-old.py가 채운다


def init(path):
    global _S; _S = pickle.load(open(path, "rb"))
    _S["node"] = subprocess.Popen(["node", "--max-old-space-size=3000", "tools/ix-eval.js", _S["ctx"]], cwd=ROOT, stdin=subprocess.PIPE, stdout=subprocess.PIPE, text=True, bufsize=1)
    sys.stdout = open(os.devnull, "w")


def work(t):
    S = _S; o, p = pickle.load(open(os.path.join(S["dir"], t + ".pkl"), "rb")); m, d, day, c, liq = p["m"], p["d"], p["day"], p["c"], p["liq"]; w = np.where(liq)[0]
    if not len(w): return t, None, "대상일 없음"
    try: r, h, cat = B.rows_of(o, d, max(int(w[0]) - 10, 30), S)
    except Exception as e: return t, None, "지표 " + str(e)[:80]
    n = len(day); off = n - len(h)
    if [x[0] for x in h] != list(day[off:]): return t, None, "날짜 어긋남"
    vb, va = set(), set()
    for ed, tm in o.get("earn") or []:
        b, a, _, _ = M._earnings_windows({"date": ed, "timing": tm}); vb |= set(b); va |= set(a)
    O, H, Lo, V = (d[k].to_numpy(float) for k in ("Open", "High", "Low", "Volume")); s0 = max(0, off - 30); bars = [[day[i], round(O[i], 4), round(H[i], 4), round(Lo[i], 4), round(c[i], 4)] for i in range(s0, n)]
    nd = S["node"]; nd.stdin.write(json.dumps({"ticker": t, "category": cat, "_kr": m == "KR", "_hist": h, "bars": bars, "validation_blocked_dates": sorted(vb), "validation_affected_dates": sorted(va), "lev": o["lev"]}, ensure_ascii=False) + "\n"); nd.stdin.flush()
    R = json.loads(nd.stdout.readline())
    if "err" in R: return t, None, "등급 " + R["err"][:120]
    G = R["g"]; assert len(G) == len(h); up = [[x for x in g[6].split("|") if x] for g in G]
    sg = np.array([[g[0], g[1] or 0, g[2] or 0, g[3], g[4], len(u), sum(x != g[5] for x in u) if g[4] else len(u), g[7], g[8], S["light"].get(g[9], 0), g[10], g[11], g[12], g[13]] for g, u in zip(G, up)], np.float32)
    bb = np.array([np.nan if x[B.IX["bb_pos"]] is None else x[B.IX["bb_pos"]] for x in h], np.float32); ma20 = pd.Series(c).rolling(20).mean().to_numpy(); hi60 = pd.Series(H).rolling(60, min_periods=20).max().to_numpy(); k = slice(off, n); f = lambda a: np.asarray(a, np.float32)[k]
    code = {j: (g[5] if g[4] else "", "|".join(u), g[9]) for j, (g, u) in enumerate(zip(G, up)) if u or g[4]}
    return t, {"t": t, "nm": o.get("name") or t, "m": m, "kind": o["grp"], "watch": o.get("watch"), "role": o.get("role") or ("관심" if o.get("watch") else "표본"), "sector": o.get("sector") if o["grp"] == "주식" else None, "lev": o["lev"], "earn": bool(o.get("earn")), "div": o.get("div"),
               "day": np.array([int(x.replace("-", "")) for x in day[k]], np.int32), "O": f(O), "H": f(H), "L": f(Lo), "C": f(c), "tv": (V > 0)[k], "liq": liq[k], "bad": p["bad"][k], "cap": f(p["cap"]), "mult": f(p["mult"]), "ma20": f(ma20), "hi60": f(hi60), "bb": bb, "sig": sg, "code": code}, None


def run(raw, jobs, tmp, fresh=False, cut=None, only=None, shard=None):
    """cut = 그 날짜 뒤 자료를 전부 잘라 낸 뒤 처음부터 다시 만든다(미래 자료 시험). shard = (몇 번째, 몇 조각)."""
    B.D0 = D0X[0] if D0X else "2007-01-01" if fresh else "2016-01-01"; t0 = time.time(); ext = raw["ext"]; st = {t: o for t, o in raw["stocks"].items() if t != B.CASE and (only is None or t in only)}; cutf = (lambda d: d) if cut is None else (lambda d: d[[x.strftime("%Y-%m-%d") <= cut for x in d.index]]); P = {}
    for t, o in st.items():
        d = cutf(o["df"]).astype(float)
        if len(d) < 150: continue
        p = B.prep({**o, "df": d}); ml = np.ones(len(p["day"]))
        for s, f in o.get("splits", []): ml[p["day"] < s] *= f
        p["mult"] = ml; P[t] = p
        if fresh and o.get("role", "").startswith("상위") : p["liq"] = p["liq"] & (p["day"] >= "2016-01-01")      # 상위 모음은 2016년부터만 쓴다
    q = cutf(ext["QQQ"]).astype(float); vx = {i.strftime("%Y-%m-%d"): round(float(v), 4) for i, v in cutf(ext["^VXN"])["Close"].items() if v == v}
    f0 = (M._fetch_daily, M.drop_unclosed, M.drop_invalid_price_rows, M._refetch_if_gaps, M.restore_52w_blocks); B.patch(q); M.HIST_DAYS = len(q) - 70; mk = M.market_state("QQQ"); card = M.prepare_qqq_card(M.analyze("QQQ", "나스닥100 ETF", "시장 기준"), [], False)
    M._fetch_daily, M.drop_unclosed, M.drop_invalid_price_rows, M._refetch_if_gaps, M.restore_52w_blocks = f0; slim, s0 = [], D0X[1] if D0X else "2006-11-01" if fresh else "2015-11-01"
    for t, p in P.items():
        if st[t].get("watch") and p["m"] == "US": ma = pd.Series(p["c"]).rolling(20).mean(); slim.append({"ticker": t, "_hist": [[a, round(float(b), 2), None, None, None, None if x != x else round(float(x), 2)] for a, b, x in zip(p["day"], p["c"], ma) if a >= s0]})
    D = json.load(open(os.path.join(ROOT, "signals.json"))); ctx = os.path.join(tmp, "ctx.json"); json.dump({**{k: v for k, v in D.items() if not isinstance(v, (list, dict))}, "hist_fields": B.F, "stocks": slim, "qqq_card": {"hist": card["hist"]}, "market": {}, "vxn_by_date": vx}, open(ctx, "w"), ensure_ascii=False)
    js = lambda f: json.loads(subprocess.run(["node", "--max-old-space-size=3000", "tools/pf-eval.js", ctx, f], cwd=ROOT, capture_output=True, text=True, check=True).stdout); lg = js("--light"); qt = {int(d.replace("-", "")): v for d, v in js("--market").items()}; assert len(qt) > 1000 or cut, "나스닥 등급이 비었다"; code = {"🟢": 1, "🔵": 1, "🟠": 2, "🔴": 3, "⚪": 0}
    S = {"dir": tmp, "mkt": mk, "qmap": M.market_hist_map(mk), "vxn": vx, "ctx": ctx, "light": {k: code[v] for k, v in lg.items()}}; pth = os.path.join(tmp, "_set.pkl"); pickle.dump(S, open(pth, "wb"), protocol=4)
    h = lambda t: int(hashlib.sha1(("ix|" + t).encode()).hexdigest(), 16); order = sorted((t for t in P if P[t]["liq"].any() and not (fresh and st[t].get("role") == "관심")), key=lambda t: -int(P[t]["liq"].sum()))
    if shard: order = [t for t in order if h(t) % shard[1] == shard[0]]
    np_, sector = len(P), PB.sector_flow(P, st); [pickle.dump(({k: v for k, v in st[t].items() if k != "df"}, P[t]), open(os.path.join(tmp, t + ".pkl"), "wb"), protocol=4) for t in order]; P.clear(); gc.collect()      # 종목마다 따로 저장 — 작업자는 자기 종목만 읽는다(메모리)
    print(f"준비 {time.time() - t0:.0f}초 · 종목 {np_} → 만들 종목 {len(order)}", flush=True); out, why = {}, {}
    with Pool(jobs, initializer=init, initargs=(pth,)) as pool:
        wait, k, t1 = {t: pool.apply_async(work, (t,)) for t in order}, 0, time.time()      # 작업자가 죽으면 그 종목은 영영 답이 없다 → 4분 동안 하나도 안 끝나면 이름을 남기고 끝낸다
        while wait:
            done = [t for t, r in wait.items() if r.ready()]
            if not done:
                if time.time() - t1 > 240: why["멈춤(4분 무응답)"] = list(wait); print("멈춘 종목", list(wait), flush=True); pool.terminate(); break
                time.sleep(.5); continue
            t1 = time.time()
            for t in done:
                _, z, err = wait.pop(t).get(); k += 1
                if err: why.setdefault(err, []).append(t)
                else: out[t] = z
                if k % 100 == 0: print(f"  {k}/{len(order)} · {time.time() - t0:.0f}초", flush=True)
    ix = {}
    for k in ("QQQ", "SPY", "069500.KS"):
        if k not in ext and k not in st: continue   # 2006년 이전 자료에는 한국 ETF가 없다
        x = cutf(ext[k] if k in ext else st[k]["df"]).astype(float).dropna(subset=["Close"]); c = x["Close"].to_numpy(); ix[k] = {"day": np.array([int(i.strftime("%Y%m%d")) for i in x.index]), "O": x["Open"].to_numpy(), "C": c, "lvl": L.levels(c)}
    for f in ("_set.pkl", "ctx.json", *(t + ".pkl" for t in order)): os.remove(os.path.join(tmp, f))
    print("못 만든 종목", {a: (len(b), b[:4]) for a, b in why.items()}, "· 만든 종목", len(out), f"· {time.time() - t0:.0f}초"); return {"S": out, "index": ix, "qt": qt, "sector": sector, "fresh": fresh}


def merge(fs, out):
    """조각 표 합치기 — 종목이 겹치면 안 되고 시장 자료는 같아야 한다."""
    T = None
    for f in fs:
        Z = pickle.load(open(f, "rb"))
        if T is None: T = Z; continue
        assert not set(T["S"]) & set(Z["S"]) and T["fresh"] == Z["fresh"] and T["qt"] == Z["qt"] and all(np.array_equal(T["index"][k]["C"], Z["index"][k]["C"]) for k in T["index"]), "조각이 맞지 않는다"
        assert T["sector"] == Z["sector"], "업종 흐름이 다르다"; T["S"].update(Z["S"])
    os.makedirs(out, exist_ok=True); pickle.dump(T, open(os.path.join(out, "tab.pkl"), "wb"), protocol=4); print("합친 종목", len(T["S"]))


def main():
    ap = argparse.ArgumentParser(); ap.add_argument("--raw"); ap.add_argument("--merge", nargs="+"); ap.add_argument("--out", required=True); ap.add_argument("--fresh", action="store_true"); ap.add_argument("--shard"); ap.add_argument("--jobs", type=int, default=4); ap.add_argument("--selftest", action="store_true"); ap.add_argument("--few", type=int, default=0); a = ap.parse_args()
    if a.merge: return merge(a.merge, a.out)
    os.makedirs(a.out, exist_ok=True); tmp = os.path.join(a.out, "_tmp"); os.makedirs(tmp, exist_ok=True); raw = pickle.load(open(a.raw, "rb")); h = lambda t: hashlib.sha1(t.encode()).hexdigest(); W = [t for t, o in raw["stocks"].items() if o.get("watch")]; N = sorted((t for t, o in raw["stocks"].items() if not o.get("watch")), key=h)
    if a.selftest:                                  # §9-1 뒤를 잘라도 앞이 같은가
        pick = set(N[:50] + sorted(W, key=h)[:16] + ["SPY"]) | {t for t in W if B.mkt(t) == "US"}; cut, lim = "2023-06-30", 20230519; x, y = run(raw, a.jobs, tmp, a.fresh, only=pick), run(raw, a.jobs, tmp, a.fresh, cut=cut, only=pick); bad = n = 0
        for t in x["S"]:
            u, v = x["S"][t], y["S"].get(t)
            if v is None: continue
            i, j = u["day"] <= lim, v["day"] <= lim
            for k in ("day", "O", "H", "L", "C", "liq", "sig", "ma20", "hi60"):
                n += 1
                if i.sum() != j.sum() or not np.allclose(u[k][i], v[k][j], atol=1e-6, equal_nan=True):
                    q = u["sig"][i] != v["sig"][j] if k == "sig" and i.sum() == j.sum() else None; bad += 1; print("다름", t, k, i.sum(), j.sum(), None if q is None else [(SIG[c], int(q[:, c].sum())) for c in range(len(SIG)) if q[:, c].any()], flush=True)
            ci, cj = {q: w for q, w in u["code"].items() if u["day"][q] <= lim}, {q: w for q, w in v["code"].items() if v["day"][q] <= lim}; bad += ci != cj; n += 1
        g = {k: v for k, v in x["qt"].items() if k <= lim} == {k: v for k, v in y["qt"].items() if k <= lim}; print(f"[시험 1] 뒤를 잘라도 앞이 같은가: 종목 {len(x['S'])} · 비교 {n}칸 · 다른 칸 {bad} · 나스닥 등급 {g} → {'통과' if not bad and g else '실패'}"); sys.exit(0 if not bad and g else 1)
    T = run(raw, a.jobs, tmp, a.fresh, only=None if not a.few else set(N[:a.few] + W + ["SPY"]), shard=tuple(map(int, a.shard.split("/"))) if a.shard else None); pickle.dump(T, open(os.path.join(a.out, "tab.pkl"), "wb"), protocol=4); os.rmdir(tmp); c = {}
    for z in T["S"].values(): s = z["sig"]; k = (z["m"], z["kind"]); v = c.setdefault(k, np.zeros(6, int)); v += [1, int(z["liq"].sum()), int(((s[:, 0] == 5) & z["liq"]).sum()), int(((s[:, 4] > 0) & z["liq"]).sum()), int(((s[:, 5] > 0) & z["liq"]).sum()), int(((s[:, 4] > 0) & (s[:, 6] > 0) & z["liq"]).sum())]
    print("종목·대상일·강한매수일·캔들일·오늘의 신호일·서로 다른 둘인 날"); [print("  ", k, v.tolist()) for k, v in sorted(c.items())]; bad = sum(int(((z["sig"][:, 4] > 0) & (z["sig"][:, 5] == 0)).sum()) for z in T["S"].values()); print("캔들 신호가 켜졌는데 오늘의 신호가 꺼진 날", bad, "· 파일", round(os.path.getsize(os.path.join(a.out, "tab.pkl")) / 1048576), "MB")


if __name__ == "__main__": main()
