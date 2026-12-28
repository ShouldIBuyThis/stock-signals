#!/usr/bin/env python3
"""로봇마다 하루 자산을 뽑아 같은 기간의 SPY·QQQ와 견줄 수 있게 한다(연구용 · 읽기 전용).

규칙·체결·비용은 기존 도구의 것을 그대로 돌린다(ar-forward · es-switch · pf-lib · kd-lab · dv-lab). 여기서 새로 정하는 매매 규칙은 없다.
교집합형은 이미 시험한 칸 가운데 앞 기간(①) 성적만 보고 하나씩 골랐다: TQQQ 강한다중+회복·10일·+3% / 미국 교차3·20일 / 국장 정예·20일.
  --selftest · --part us --a sig·env2·acct --b ev·env · --part etf|spy --a sig·env2 --b us.pkl · --part kr --a kr.pkl --b us.pkl
"""
import argparse, base64, gzip, importlib.util, json, os, pickle, sys
import numpy as np, pandas as pd

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__))); sys.path.insert(0, ROOT)
def mod(n, f): sp = importlib.util.spec_from_file_location(n, os.path.join(ROOT, "tools", f)); m = importlib.util.module_from_spec(sp); sys.modules[n] = m; sp.loader.exec_module(m); return m
rd = lambda a, n=6: [None if not np.isfinite(x) else float(f"{x:.{n}g}") for x in np.asarray(a, float)]


def put(tag, o): s = json.dumps(o, ensure_ascii=False, separators=(",", ":"), default=lambda x: x.tolist()); print(f"{tag} {len(s) // 1024}KB"); print(f"@@{tag}" + base64.b64encode(gzip.compress(s.encode())).decode() + "@@")


def anyday(O, H, C, ok, h, tp, cb, cs, sub):
    """ok인 날마다 다음 날 시가에 사서 tp에 닿으면 팔고, 아니면 산 날부터 h거래일 뒤 종가에 판다 → (순수익률, 닿았나)."""
    r, hit = [], []
    for t in np.where(ok)[0]:
        b = t + 1
        if b + h >= len(O) or not np.isfinite(O[b]): continue
        p, g = O[b], None
        for i in range(b, b + h + 1):
            if H[i] > p * (1 + tp) * (1 + sub): g = max(p * (1 + tp), O[i]) if i > b else p * (1 + tp); break
        hit.append(g is not None); r.append((C[b + h] if g is None else g) * (1 - cs) / (p * (1 + cb)) - 1)
    return np.array(r), np.array(hit, bool)


def selftest():
    assert json.loads(json.dumps({"a": np.arange(3), "b": np.int64(2)}, default=lambda x: x.tolist())) == {"a": [0, 1, 2], "b": 2}
    O, H, C = np.array([10., 10, 10, 10, 10]), np.array([10., 10.2, 10.32, 10, 10]), np.array([10., 10, 10.2, 9.5, 9]); r, h = anyday(O, H, C, np.array([1, 0, 0, 0, 0], bool), 1, .03, 0, 0, .001); assert h[0] and abs(r[0] - .03) < 1e-12
    r, h = anyday(O, H, C, np.array([0, 0, 1, 0, 0], bool), 1, .03, 0, 0, .001); assert not h[0] and abs(r[0] + .1) < 1e-12; r, h = anyday(O, H, C, np.array([0, 0, 0, 1, 0], bool), 1, .03, 0, 0, .001); assert not len(r); print("[시험] 아무 날 매수 손계산 통과")


def part_us(rot, stk):
    RL = mod("rtl", "rt-log.py"); FW = RL.mod("arf", "ar-forward.py"); L = FW.L; runs = RL.tap(FW); FW.replay(rot, stk); Z = pickle.load(open(os.path.join(rot, "sig.pkl"), "rb")); q, s = (L.frame(Z["raw"][t]) for t in ("QQQ", "SPY")); d = np.array([x for x in q.index if 20141201 <= x <= 20261224]); g = pd.Series(L.levels(q["raw"].to_numpy(float)), q.index).reindex(d).to_numpy(int)
    o = {"d": d, "g": g, "q": [rd(q[c].reindex(d)) for c in ("Open", "Close")], "s": [rd(s[c].reindex(d)) for c in ("Open", "Close")], "eq": {}}
    for no in (1, 2, 3, 4, 5): r = next(x for x in runs if x["no"] == no); e = pd.Series({x["d"]: x["eq"] for x in r["days"]}).reindex(d); o["eq"][no] = rd(e); print(no, FW.NAME[no], "빠진 날", int(e.isna().sum()), "배", round(float(e.iloc[-1] / e[e.index < 20150101].iloc[-1]), 4))
    # 아무 날이나 같은 방법으로 샀다면
    o["any"] = {}
    for t, cs in (("TQQQ", ((3, .03), (10, .03))), ("BULZ", ((2, .05),))):
        f = Z["sig"]["S"][t]; f = f[f.index <= 20261224]; lv = pd.Series(g, d).reindex(f.index).fillna(0).to_numpy(int); O, H, C = (f[c].to_numpy(float) for c in ("Open", "High", "Close")); base = f.index.to_numpy() >= 20150101
        for h, tp in cs:
            o["any"][f"{t}|{h}|{tp}"] = z = {}
            for n, m in (("전체", base), *((k, base & (lv == v)) for v, k in ((4, "강세"), (3, "중립"), (2, "주의"), (1, "약세")))): r, hit = anyday(O, H, C, m, h, tp, L.C_LEV, L.C_LEV + L.SEC, L.SUB); z[n] = {"n": len(r), "승률": float((r > 0).mean()), "닿음": float(hit.mean()), "평균": float(r.mean()), "번 때": float(r[r > 0].mean()), "잃은 때": float(r[r <= 0].mean()), "최악": float(r.min())}
            print("아무 날", t, h, tp, {k: (v["n"], round(v["승률"], 3), round(v["평균"], 4)) for k, v in z.items()})
    # 교집합형(개별주)
    P = mod("pfs", "pf-sim.py"); PL = P.L; ev = P.load(stk); ev.part["전체"] = ev.yr >= 2016; ev.span["전체"] = (2016, 2026); nm = ev.E["nm"].to_numpy(); o["교차"] = {}
    for mk, en, h in (("US", "교차3", 20), ("KR", "정예", 20)):
        a = PL.account(ev, P.entry(ev, en, h), mk, "전체", hold=h); u = PL.summ(a); T = [[t["r"]["t"], str(nm[t["i"]]), t["r"]["d"][1], t["out"][-1][0], round((t["got"] - t["cost"]) / t["cost"], 5), round(t["cost"], 2), int(np.asarray(t["r"]["x"])[0]), int(np.asarray(t["r"]["st"])[0])] for t in a["trades"]]
        o["교차"][mk] = {"규칙": f"{en} · {h}일", "d": a["d"], "eq": rd(a["eq"] / a["base"]), "비중": rd(a["inv"], 3), "매매": T, "들고": [[t["r"]["t"], str(nm[t["i"]]), t["r"]["d"][1], round(t["mark"] / t["p1"] - 1, 4)] for t in a["open"]]}; print("교차", mk, en, h, {k: (round(float(v), 4) if isinstance(v, (int, float, np.floating)) else v) for k, v in u.items() if not isinstance(v, (list, dict, np.ndarray))}, "매매", len(T), "끝", round(float(a["eq"][-1] / a["base"]), 4))
    put("PU", o)


def part_etf(rot, us):
    E = mod("ess", "es-switch.py"); D = E.load(rot, us); P, d, cash, first = D["P"], D["P"].d, D["cash"], D["first"]; V, En, G = E.signals(P, D["X"], D["vx"], D["br"], D["strong"], D["ai"], D["wk"]); at = lambda x, s="left": int(np.searchsorted(d, x, side=s)); a, b = at(20120101), at(20261224, "right"); o = {"d": d[a:b], "eq": {}, "매매": {}}
    why = lambda t: " · ".join(n for n in ("강한다중", "VXN 꺾임", "3일 연속 하락", "시장 폭 회복", "5일선 회복") if G[n][t]); mk = lambda en, h, x: [{**z, "tag": why(z["sig"])} for z in E.deals(P, En[en], h, x, len(d))]; tr, tx = mk("강한다중", 20, "+3%"), mk("강한다중+회복", 10, "+3%")
    sw = lambda *r: (lambda: E.switcher(V, D["wk"], "주도 테마", .25, *r)); q = lambda: E.fixed({"QQQ": 1.})
    for n, f, k, ref in (("스위치봇", sw(), {}, 171215130.99), ("반등이", lambda: E.fixed({}), {"trades": tr, "w": .05}, 13368957.36), ("균형이", sw(0., .5), {"trades": tr, "w": .3}, 154782486.97), ("교집합 TQQQ", q, {"trades": tx, "w": .25}, None), ("QQQ", q, {}, 135661962.28)):
        w = E.account(P, cash, a, b, first, f(), **k); e = float(w["eq"][-1]); print(n, round(e), "앞 연구와 같음" if ref and abs(e - ref) < 1 else "" if ref is None else f"다름 {ref}"); assert ref is None or abs(e - ref) < 1
        o["eq"][n] = rd(w["eq"] / E.SEED)
        if k: o["매매"][n] = [[z["d"], z["e"], int(d[z["sig"]]), round(z["r"], 5), round(z["q"], 5), z["why"], z["tag"], round(float(P.O[z["t"], P.ix["TQQQ"]]), 3), round(z["out"], 3)] for z in k["trades"] if a < z["t"] < b]; r = np.array([x[3] for x in o["매매"][n]]); print("   ", len(r), "번 승률", round((r > 0).mean(), 3), "평균", round(r.mean(), 4), "최악", round(r.min(), 4), "마지막", o["매매"][n][-2:])
    put("PE", o)


def part_spy(rot, us):
    """ETF 로봇 세 개와 같은 계좌(2012년 시작 · 비용 · 해마다 22% 세금)에 SPY만 담은 값. QQQ가 앞 연구와 똑같이 나올 때만 쓴다."""
    E = mod("ess", "es-switch.py"); L = E.L; D = E.load(rot, us); P = D["P"]; d = P.d; U = pickle.load(open(os.path.join(us, "us.pkl"), "rb"))["day"]; a, b = int(np.searchsorted(d, E.SPAN["①"][0])), int(np.searchsorted(d, E.SPAN["②"][1], "right")); j = P.ix["QQQ"]
    o = U["SPY"]; f = pd.DataFrame(o["x"].astype(float), columns=["Open", "High", "Low", "Close", "Volume"], index=pd.to_datetime([str(x) for x in o["d"]])); f["Div"] = pd.Series({pd.Timestamp(str(x)): y for x, y in o["div"]}).reindex(f.index).fillna(0.); S = L.Panel({"SPY": L.clean(L.frame({"df": f}))[0]}, d)
    run = lambda **k: float(E.account(P, D["cash"], a, b, P.first, E.fixed({"QQQ": 1.}), **k)["eq"][-1]); q, qt = run(), run(tax=True); assert abs(q - 135661962) < 1, q
    for m in ("O", "H", "L", "C", "V", "on", "id"): getattr(P, m)[:, j] = getattr(S, m)[:, 0]
    s = E.account(P, D["cash"], a, b, P.first, E.fixed({"QQQ": 1.})); t = E.account(P, D["cash"], a, b, P.first, E.fixed({"QQQ": 1.}), tax=True); e = np.asarray(s["eq"]) / E.SEED; dd = lambda x: float((x / np.maximum.accumulate(x) - 1).min())
    print("QQQ", q, qt, "SPY", float(s["eq"][-1]), float(t["eq"][-1]), "낙폭", dd(e)); put("PS", {"d": [int(x) for x in d[a:b]][::21] + [int(d[b - 1])], "QQQ": [q, qt], "SPY": [float(s["eq"][-1]), float(t["eq"][-1])], "낙폭": dd(e), "선": rd(np.r_[np.asarray(t["eq"])[::21], t["eq"][-1]] / 1e4)})


def part_kr(own, us):
    L = mod("arl2", "ar-lib.py"); KR, U = pickle.load(open(os.path.join(own, "kr.pkl"), "rb")), pickle.load(open(os.path.join(us, "us.pkl"), "rb"))["day"]
    def fr(o): f = pd.DataFrame(o["x"].astype(float), columns=["Open", "High", "Low", "Close", "Volume"], index=pd.to_datetime([str(x) for x in o["d"]])); f["Div"] = pd.Series({pd.Timestamp(str(a)): b for a, b in o["div"]}).reindex(f.index).fillna(0.) if o["div"] else 0.; return L.clean(L.frame({"df": f}))[0]
    k = fr(KR["day"]["069500.KS"]); d = np.array([x for x in k.index if 20141201 <= x <= 20261224]); fx = U["KRW=X"]; al = lambda v, i: pd.Series(np.asarray(v, float), i).reindex(np.union1d(i, d)).ffill().shift(1).reindex(d).to_numpy(); f = al(fx["x"][:, 3], fx["d"]); o = {"d": d, "g": pd.Series(L.levels(k["raw"].to_numpy(float)), k.index).reindex(d).to_numpy(int), "k": [rd(k[c].reindex(d)) for c in ("Open", "Close")]}
    for n, t in (("q", "QQQ"), ("s", "SPY")): z = fr(U[t]); o[n] = rd(al(z["Close"], z.index.to_numpy()) * f)
    # 국장 단타 계좌의 매매 전부(고르는 과정은 kd-lab 그대로)
    K = mod("kdl", "kd-lab.py"); got = {}; b0 = K.book
    def book(*a, **k): got["a"] = b0(*a, **k); return got["a"]
    K.book = book; r = K.study(KR, "/tmp/kd2"); r = r if isinstance(r, dict) else json.load(open("/tmp/kd2/kd.json")) if os.path.exists("/tmp/kd2/kd.json") else {}; nm = {t: KR["info"].get(t, {}).get("name", t) for t in KR["day"]}; o["단타"] = [[*x, nm.get(x[1], x[1])] for x in got["a"]["log"]]; print("국장 단타", r.get("고른 것", {}).get("규칙"), "매매", len(o["단타"]), "끝", round(1e7 + sum(x[4] for x in o["단타"])), "계좌", round(got["a"]["끝"]))
    # 적립: 원화로 산 QQQ·SPY와 KODEX200(배당 연구의 계좌 그대로)
    V = mod("dvl", "dv-lab.py"); M = V.Mk(KR, True); one = np.array([[1, 0, 0, 2, 0, -1, 0, 0]], float); o["적립"] = {}; g = lambda t, c=3: pd.Series(U[t]["x"][:, c].astype(float), U[t]["d"]).reindex(np.union1d(U[t]["d"], M.d)).ffill().shift(1).reindex(M.d).to_numpy(); f = g("KRW=X"); v1 = lambda v: v[:, None]
    for t in ("QQQ", "SPY"):
        X = V.Mk.__new__(V.Mk); X.__dict__.update(M.__dict__); X.t, X.ix = [t], {t: 0}; X.O = X.H = X.L = X.C = v1(g(t) * f); X.on = np.isfinite(X.C); Q = np.zeros(len(M.d))
        for a, v in U[t]["div"]:
            z = int(np.searchsorted(M.d, a, side="right"))
            if a > M.d[0] and z < len(M.d): Q[z] += v * f[z]
        X.Q = v1(Q); X.cb = np.full((len(M.d), 1), .0012); X.cs = X.cb + .00002; X.ma20 = X.bbu = X.hh = X.hh0 = X.rsi = X.C; X.cut = np.zeros((len(M.d), 1), bool); X.bst = np.full((len(M.d), 2), -1)
        for y, s in V.STARTS.items(): r = V.sim(X, None, one, (s, 20261224), 1e6, own=np.array([0]), usx=True); o["적립"].setdefault(t, {})[y] = {"세후": float(r["세후"][0]), "낙폭": float(r["낙폭"][0]), "달": r["d"][r["mo"]].tolist(), "선": [round(float(v)) for v in r["V"][r["mo"], 0]]}; print("적립", t, y, round(float(r["세후"][0])), "원 낙폭", round(float(r["낙폭"][0]), 3))
    for y, w in (("5년", 88902384), ("10년", 302241165), ("15년", 802473490)): assert abs(o["적립"]["QQQ"][y]["세후"] - w) < 2, (y, o["적립"]["QQQ"][y]["세후"])
    print("앞 연구의 QQQ(원화) 세 값과 같음"); put("PK", o)


if __name__ == "__main__":
    ap = argparse.ArgumentParser(); [ap.add_argument(x) for x in ("--part", "--a", "--b")]; ap.add_argument("--selftest", action="store_true"); a = ap.parse_args(); np.seterr(all="ignore"); import warnings; warnings.filterwarnings("ignore"); selftest()
    if a.part: {"us": part_us, "etf": part_etf, "spy": part_spy, "kr": part_kr}[a.part](a.a, a.b)
