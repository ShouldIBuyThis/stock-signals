#!/usr/bin/env python3
"""종목 교체·복합 로봇 연구 ③ 매매표 만들기(읽기 전용 · 야후를 부르지 않는다 · 수익률을 계산하지 않는다).

기준: docs/2026-12-27-portfolio-robot-prereg.md. 일봉은 sf-collect.py가 저장한 것, 지표는 main.analyze(), 등급·다중·캔들·황금 조건은
index.html 함수(tools/pf-eval.js)를 그대로 쓴다. 강한매수 사건의 정의는 sf-build.py와 같다.
표 = 강한매수 사건마다 신호일(0)부터 21거래일 뒤까지의 시·고·저·종가·거래량과 하루하루의 상태. 여기에 날짜별 업종 흐름 · 나스닥 등급 ·
우량주 후보의 추세 강한매수 날짜 · 지수 시세를 붙인다.
사용: python tools/pf-build.py --data /tmp/lab-data --long /tmp/pf/long.pkl --out /tmp/pf [--fresh] [--jobs 4] [--selftest]
"""
import argparse
import importlib.util
import json
import os
import pickle
import subprocess
import sys
import time
from multiprocessing import Pool

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, ROOT)
import numpy as np
import pandas as pd
import main as M

_sp = importlib.util.spec_from_file_location("sfb", os.path.join(ROOT, "tools/sf-build.py")); B = importlib.util.module_from_spec(_sp); sys.modules["sfb"] = B; _sp.loader.exec_module(B)
K = 22                                              # 신호일(0) + 뒤 21거래일(20일 보유 + 하루)
ST = ["grade", "rev", "pull", "rs", "ps", "tier", "up", "cdl", "red", "org", "blk", "er", "gp"]
IND = ["rsi", "bb_pos", "vol_ratio", "ma20", "ma60"]
HM = (7, 10, 15, 20)
IX = B.IX
MEGA = 1e11


_S = {}
def init(path):
    global _S; _S = pickle.load(open(path, "rb"))
    _S["node"] = subprocess.Popen(["node", "--max-old-space-size=3000", "tools/pf-eval.js", _S["ctx"]], cwd=ROOT, stdin=subprocess.PIPE, stdout=subprocess.PIPE, text=True, bufsize=1)
    sys.stdout = open(os.devnull, "w")


def eps_state(e, tm, day):
    """그날 종가까지 발표된 실제 EPS만으로 (최근 4분기 합, 최근 8분기 모두 흑자인가, 분기 수). 장 마감 뒤·시각 모름 발표는 다음 날부터."""
    n = len(day); s4, a8, q = np.full(n, np.nan), np.full(n, np.nan), np.zeros(n)
    v = sorted((d, x) for d, _, x in e); r = {d: t for d, t, _ in e}; dd, xx = [], []
    for d, x in v:
        if dd and (pd.Timestamp(d) - pd.Timestamp(dd[-1])).days < 40: continue      # 같은 분기가 두 줄로 온 경우
        dd.append(d); xx.append(x)
    k = np.array([np.searchsorted(day, d, side="left") if r[d] == "BMO" else np.searchsorted(day, d, side="right") for d in dd], int)
    for j in range(len(dd)):
        a, b = k[j], k[j + 1] if j + 1 < len(dd) else min(n, k[j] + 140); q[a:b] = j + 1     # 다음 발표가 반년 넘게 없으면 낡은 값으로 보지 않는다
        if j >= 3: s4[a:b] = sum(xx[j - 3:j + 1])
        if j >= 7: a8[a:b] = float(all(z > 0 for z in xx[j - 7:j + 1]))
    return s4, a8, q


def work(t):
    S = _S; o = S["stocks"][t]; p = S["P"][t]; m = p["m"]; d = p["d"]; day, c, liq = p["day"], p["c"], p["liq"]; w = np.where(liq)[0]
    if not len(w): return t, None, None, "대상일 없음"
    start = max(int(w[0]) - 10, 30)
    try: r, h, cat = B.rows_of(o, d, start, S)
    except Exception as e: return t, None, None, "지표 " + str(e)[:80]
    n = len(day); off = n - len(h)
    if [x[0] for x in h] != list(day[off:]): return t, None, None, "날짜 어긋남"
    vb, va = set(), set()
    for ed, tm in o.get("earn") or []:
        b, a, _, _ = M._earnings_windows({"date": ed, "timing": tm}); vb |= set(b); va |= set(a)
    O, H, L, V = (d[k].to_numpy(float) for k in ("Open", "High", "Low", "Volume")); s0 = max(0, off - 30)
    bars = [[day[i], round(O[i], 4), round(H[i], 4), round(L[i], 4), round(c[i], 4)] for i in range(s0, n)]
    nd = S["node"]; nd.stdin.write(json.dumps({"ticker": t, "category": cat, "_kr": m == "KR", "_hist": h, "bars": bars, "validation_blocked_dates": sorted(vb), "validation_affected_dates": sorted(va), "lev": o["lev"]}, ensure_ascii=False) + "\n")
    R = json.loads(nd.stdout.readline())
    if "err" in R: return t, None, None, "등급 " + R["err"][:120]
    G = R["g"]; psig = [day[j + off] for j, g in enumerate(G) if g[2] == 5 and not g[11]] if t in S["mega"] else None
    if o.get("only_long"): return t, [], (None, {}, psig), None
    cb = np.cumsum(p["bad"]); med, _ = S["X"][m]; mv = S["MA"][m]; stock = o["grp"] == "주식"; mult = p["mult"]; h20 = pd.Series(H).rolling(20, min_periods=1).max().to_numpy()
    s4, a8, nq = eps_state(S["eps"].get(t) or [], None, day) if m == "US" and stock else (np.full(n, np.nan),) * 2 + (np.zeros(n),)
    done = []                                       # 사이트 방식 과거 적중률: (결과가 확정되는 봉 번호, 성공 여부)
    for j, g in enumerate(G):
        i = j + off
        if g[0] == 5 and not g[11] and not (g[12] & 2) and i + 5 < n and cb[i + 5] - cb[i] == 0:
            x = c[i + 5] / c[i] - 1
            if abs(x) > .01: done.append((i + 5, x > 0))
    base = {"t": t, "nm": o.get("name") or t, "m": m, "seen": bool(o.get("watch")) or B.half(t) == 1, "watch": bool(o.get("watch")), "kind": o["grp"], "cand": t in S["cand"], "earn": bool(o.get("earn")), "sector": o.get("sector") if stock else None, "lev": o["lev"]}
    ev, A, last, sk = [], [], {}, {"거래대금": 0, "실적(사건)": 0, "자료": 0, "겹침": 0, "사건": 0, "같은 날 두 갈래": 0, "매수 뒤 자료 오류": 0}
    for j, g in enumerate(G):
        if g[0] != 5: continue
        i = j + off; path = "반등" if g[1] == 5 else "추세"
        if day[i] < B.D0: continue
        if not liq[i]: sk["거래대금"] += 1; continue
        if g[11]: sk["실적(사건)"] += 1; continue
        if i < off + 1 or cb[i] - cb[max(0, i - 20)] > 0: sk["자료"] += 1; continue
        if path in last and i - last[path] <= 5: sk["겹침"] += 1; continue
        last[path] = i; sk["사건"] += 1
        if base["watch"] and S["fresh"]: continue
        e1 = min(n, i + K)
        if cb[e1 - 1] - cb[i] > 0: sk["매수 뒤 자료 오류"] += 1; continue
        z = p["cap"][i]; a, b = B.SIZE[m]; q = [x for k, x in done if k <= i]; vm = med.get(day[i])
        ev.append({**base, "d": day[i], "path": path, "two": g[1] == 5 and g[2] == 5, "cap": z, "size": None if not z == z else "대형" if z >= a else "중형" if z >= b else "소형",
                   "vol": None if vm is None or p["vol"][i] != p["vol"][i] else "고변동" if p["vol"][i] > vm else "저변동", "sd60": p["vol"][i], "vmed": np.nan if vm is None else vm, "nh": len(q), "hr": float(np.mean(q)) if q else np.nan, "mult": mult[min(i + 1, n - 1)],
                   "dh20": c[i] / h20[i] - 1, "eps4": s4[i], "eps8": a8[i], **{f"ma{h_}": mv[h_].get(day[i]) for h_ in HM}})
        x = np.full((K, 6 + len(ST) + 1 + len(IND)), np.nan)
        for k in range(e1 - i):
            y = i + k; jj = y - off; gg = G[jj]
            x[k, :6] = (int(day[y].replace("-", "")), O[y], H[y], L[y], c[y], V[y]); x[k, 6:6 + len(ST)] = gg[:10] + gg[11:14]
            x[k, 6 + len(ST)] = S["light"].get(gg[10], 0); x[k, 7 + len(ST):] = [np.nan if h[jj][IX[f]] is None else h[jj][IX[f]] for f in IND]
        A.append(x)
    return t, ev, (np.array(A, float) if A else None, sk, psig), None


def sector_flow(P, st):
    """⑤ 업종 흐름 — 업종(시장별)의 20일선 위 비율이 5거래일 전보다 높음 ∧ 업종 5일 평균수익 > 시장 5일 평균수익. 5종목 미만인 날은 값 없음."""
    out = {}
    for m in ("US", "KR"):
        f = []
        for t, p in P.items():
            z = st[t].get("sector")
            if p["m"] != m or st[t]["grp"] != "주식" or st[t].get("only_long") or not z or not p["liq"].any(): continue
            c = pd.Series(p["c"]); w = p["liq"]; f.append(pd.DataFrame({"d": p["day"][w], "z": z, "u": (c > c.rolling(20).mean()).to_numpy(float)[w], "r": np.clip((c / c.shift(5) - 1).to_numpy()[w], -.5, .5)}))
        if not f: out[m] = {}; continue
        x = pd.concat(f); mk = x.groupby("d")["r"].mean(); g = x.groupby(["z", "d"]).agg(n=("u", "size"), u=("u", "mean"), r=("r", "mean")); o = {}
        for z in g.index.get_level_values(0).unique():
            q = g.loc[z].reindex(mk.index); ok = (q["n"] >= 5) & (q["n"].shift(5) >= 5); v = (q["u"] > q["u"].shift(5)) & (q["r"] > mk); o[z] = {int(d.replace("-", "")): bool(b) for d, b, k in zip(q.index, v, ok) if k}
        out[m] = o
    return out


def run(raw, jobs, tmp, long=None, cut=None, only=None, fresh=False):
    """cut을 주면 그 날짜 뒤 자료를 전부 잘라 낸 뒤 처음부터 다시 만든다(미래 자료 시험)."""
    if fresh: B.D0 = "2007-01-01"
    st = {t: o for t, o in raw["stocks"].items() if t != B.CASE and (only is None or t in only)}; ext = raw["ext"]; long = long or {"stocks": {}, "eps": {}}
    for t, o in long["stocks"].items():             # 우량주 후보(원본에 없는 대형주)는 추세 강한매수 날짜만 구한다 — 실험 A~E 표본에는 넣지 않는다
        if t not in st and not fresh and (only is None or t in only): st[t] = {**o, "df": o["df"][["Open", "High", "Low", "Close", "Volume"]], "name": t, "sector": None, "watch": None, "lev": 1, "earn": [(d, tm) for d, tm, _ in long["eps"].get(t) or []], "only_long": True}
    cutf = (lambda d: d) if cut is None else (lambda d: d[[x.strftime("%Y-%m-%d") <= cut for x in d.index]]); t0 = time.time(); P = {}
    for t, o in st.items():
        o = {**o, "df": cutf(o["df"])}
        if len(o["df"]) < 150: continue
        p = B.prep(o); ml = np.ones(len(p["day"]))
        for s, f in o.get("splits", []): ml[p["day"] < s] *= f
        p["mult"] = ml; P[t] = p
    mega = {t for t, p in P.items() if p["m"] == "US" and st[t]["grp"] == "주식" and np.nanmax(np.r_[p["cap"], 0]) >= MEGA}
    for t in [t for t in P if st[t].get("only_long") and t not in mega]: del P[t]
    P0 = {t: p for t, p in P.items() if not st[t].get("only_long")}; X = B.cross(P0); MA = {}
    for m in ("US", "KR"):                          # 같은 날 같은 시장에서 아무거나 '다음 날 시가에 사서 h일째 종가에' 판 평균(±50%에서 자름)
        f = []
        for t, p in P0.items():
            if p["m"] != m or not p["liq"].any() or (fresh and st[t].get("watch")): continue
            O = p["d"]["Open"].to_numpy(float); c = p["c"]; n = len(c); cb = np.cumsum(p["bad"]); y = np.full((n, len(HM)), np.nan)
            for q, h in enumerate(HM):
                v = c[h:] / np.where(O[1:n - h + 1] > 0, O[1:n - h + 1], np.nan) - 1; v[(cb[h:] - cb[:-h]) > 0] = np.nan; y[:n - h, q] = np.clip(v, -.5, .5)
            w = p["liq"]; f.append(pd.DataFrame(y[w], columns=list(HM)).assign(d=p["day"][w]))
        g = pd.concat(f).groupby("d").mean() if f else pd.DataFrame(columns=list(HM)); MA[m] = {h: g[h].to_dict() for h in HM}
    q = cutf(ext["QQQ"]); vx = {i.strftime("%Y-%m-%d"): round(float(v), 4) for i, v in cutf(ext["^VXN"])["Close"].items() if v == v}
    f0 = (M._fetch_daily, M.drop_unclosed, M.drop_invalid_price_rows, M._refetch_if_gaps, M.restore_52w_blocks); B.patch(q); M.HIST_DAYS = len(q) - 70
    mk = M.market_state("QQQ"); card = M.prepare_qqq_card(M.analyze("QQQ", "나스닥100 ETF", "시장 기준"), [], False)
    M._fetch_daily, M.drop_unclosed, M.drop_invalid_price_rows, M._refetch_if_gaps, M.restore_52w_blocks = f0
    slim, s0 = [], "2006-11-01" if fresh else "2015-11-01"      # 시장폭 = 미국 관심종목이 20일선 위인 비율
    for t, p in P0.items():
        if st[t].get("watch") and p["m"] == "US":
            ma = pd.Series(p["c"]).rolling(20).mean(); slim.append({"ticker": t, "_hist": [[a, round(float(b), 2), None, None, None, None if x != x else round(float(x), 2)] for a, b, x in zip(p["day"], p["c"], ma) if a >= s0]})
    D = json.load(open(os.path.join(ROOT, "signals.json")))     # 화면이 켜지는 데 필요한 틀만 빌린다 — 종목·시장 자료는 전부 바꿔 넣는다
    ctx = os.path.join(tmp, "ctx.json"); json.dump({**{k: v for k, v in D.items() if not isinstance(v, (list, dict))}, "hist_fields": B.F, "stocks": slim, "qqq_card": {"hist": card["hist"]}, "market": {}, "vxn_by_date": vx}, open(ctx, "w"), ensure_ascii=False)
    js = lambda f: json.loads(subprocess.run(["node", "--max-old-space-size=3000", "tools/pf-eval.js", ctx, f], cwd=ROOT, capture_output=True, text=True, check=True).stdout)
    lg = js("--light"); QT = {int(d.replace("-", "")): v for d, v in js("--market").items()}; assert len(QT) > 1000 or cut, "나스닥 등급이 비었다"; code = {"🟢": 1, "🔵": 1, "🟠": 2, "🔴": 3, "⚪": 0}
    cand = set(json.load(open(os.path.join(ROOT, "tools/candle-final-dirs.json")))["us"]) | set(json.load(open(os.path.join(ROOT, "tools/candle-p1-kr53.json")))["tickers"])
    S = {"stocks": {t: {k: v for k, v in o.items() if k != "df"} for t, o in st.items() if t in P}, "P": P, "X": X, "MA": MA, "mkt": mk, "qmap": M.market_hist_map(mk), "vxn": vx, "ctx": ctx, "cand": cand, "light": {k: code[v] for k, v in lg.items()}, "fresh": fresh, "mega": mega, "eps": long["eps"]}
    pth = os.path.join(tmp, "S.pkl"); pickle.dump(S, open(pth, "wb"), protocol=4); print(f"준비 {time.time() - t0:.0f}초 · 종목 {len(P)} · 우량주 후보 {len(mega)}(원본 밖 {sum(bool(st[t].get('only_long')) for t in mega)}) · 나스닥 등급 {len(QT)}일", flush=True)
    ev, A, why, sk, bs = [], [], {}, {}, {}; order = sorted((t for t in P if not (fresh and st[t].get("watch"))), key=lambda t: -int(P[t]["liq"].sum()))
    with Pool(jobs, initializer=init, initargs=(pth,)) as pool:
        for k, (t, e, z, err) in enumerate(pool.imap_unordered(work, order)):
            if err: why.setdefault(err, []).append(t); continue
            if e: ev += e; A.append(z[0])
            if z[2] is not None: bs[t] = z[2]
            for a, b in z[1].items(): sk[a] = sk.get(a, 0) + b
            if k % 100 == 99: print(f"  {k + 1}/{len(order)} · 매매 {len(ev)} · {time.time() - t0:.0f}초", flush=True)
    E = pd.DataFrame(ev); A = np.concatenate(A); q = E.sort_values(["d", "t", "path"], kind="stable").index.to_numpy(); E, A = E.loc[q].reset_index(drop=True), A[q]
    dup = E.duplicated(["t", "d"]).to_numpy(); sk["같은 날 두 갈래"] = int(dup.sum()); E, A = E[~dup].reset_index(drop=True), A[~dup]
    print("세어 본 것", sk, "· 못 만든 종목", {a: (len(b), b[:4]) for a, b in why.items()}, "· 매매", len(E)); ix = {}
    for k in ("QQQ", "069500.KS"): x = cutf(ext[k]); ix[k] = {i.strftime("%Y-%m-%d"): (float(a), float(b)) for i, a, b in zip(x.index, x["Open"], x["Close"])}
    return {"E": E, "A": A.astype(np.float64), "cols": ["day", "O", "H", "L", "C", "V"] + ST + ["shape"] + IND, "index": ix, "fresh": fresh, "count": sk, "sector": sector_flow(P0, st), "qt": QT, "psig": bs, "vmed": {m: X[m][0] for m in X}}


def main():
    ap = argparse.ArgumentParser(); ap.add_argument("--data", required=True); ap.add_argument("--long"); ap.add_argument("--out", required=True); ap.add_argument("--jobs", type=int, default=4); ap.add_argument("--fresh", action="store_true"); ap.add_argument("--selftest", action="store_true"); ap.add_argument("--few", type=int, default=0); a = ap.parse_args()
    os.makedirs(a.out, exist_ok=True); tmp = os.path.join(a.out, "_tmp"); os.makedirs(tmp, exist_ok=True); raw = pickle.load(open(os.path.join(a.data, "raw.pkl"), "rb")); long = pickle.load(open(a.long, "rb")) if a.long else None
    import hashlib
    h = lambda t: hashlib.sha1(t.encode()).hexdigest(); W = [t for t, o in raw["stocks"].items() if o.get("watch")]; N = [t for t, o in raw["stocks"].items() if not o.get("watch")]
    if a.selftest:                                  # §15-1 뒤를 잘라도 앞이 같은가
        big = sorted(long["stocks"], key=h)[:12] if long else []
        pick = set(sorted(N, key=h)[:60] + sorted(W, key=h)[:16] + big) | {t for t in W if B.mkt(t) == "US"}; cut, lim = "2023-06-30", "2023-05-19"
        x, y = run(raw, a.jobs, tmp, long, only=pick, fresh=a.fresh), run(raw, a.jobs, tmp, long, cut=cut, only=pick, fresh=a.fresh); p, q = (z["E"]["d"] <= lim for z in (x, y)); e, f = (z["E"][w].reset_index(drop=True) for z, w in ((x, p), (y, q)))
        ok = len(e) == len(f) and len(e) > 0 and e.equals(f) and np.allclose(x["A"][p.to_numpy()], y["A"][q.to_numpy()], atol=1e-9, equal_nan=True); n = int(lim.replace("-", "")); c = lambda D: {k: v for k, v in D.items() if k <= n}
        s = all(c(x["sector"][m][z]) == c(y["sector"][m].get(z, {})) for m in x["sector"] for z in x["sector"][m]); g = c(x["qt"]) == c(y["qt"]); u = all([d for d in x["psig"][t] if d <= lim] == [d for d in y["psig"].get(t, []) if d <= lim] for t in x["psig"] if t in y["psig"])
        bad = [k for k in e if len(e) == len(f) and not e[k].equals(f[k])]; print(f"[시험 1] 뒤를 잘라도 앞이 같은가: 사건 {len(e)}/{len(f)}건 · 다른 칸 {bad} · 업종 흐름 {s} · 나스닥 등급 {g} · 추세 신호 {u}({len(x['psig'])}종목) → {'통과' if ok and s and g and u else '실패'}"); sys.exit(0 if ok and s and g and u else 1)
    T = run(raw, a.jobs, tmp, long, fresh=a.fresh, only=None if not a.few else set(sorted(N, key=h)[:a.few] + W)); pickle.dump(T, open(os.path.join(a.out, "ev.pkl"), "wb"), protocol=4)
    for f in ("S.pkl", "ctx.json"): os.remove(os.path.join(tmp, f))
    os.rmdir(tmp); E = T["E"]; print("매매", len(E), E.groupby(["m", "path"]).size().to_dict(), "· 해마다", E.groupby(E["d"].str[:4]).size().to_dict())
    q = list(T["qt"].values()); print("나스닥 등급 날수 0·1·2", [sum(x[0] == k for x in q) for k in (0, 1, 2)], "· 강한다중", sum(x[1] for x in q), "· 추세 강한매수를 구한 우량주 후보", len(T["psig"]), "· EPS 붙은 미국 사건", round(float(E[(E.m == "US") & (E.kind == "주식")]["eps4"].notna().mean()), 3))


if __name__ == "__main__": main()
