#!/usr/bin/env python3
"""종목 교체·복합 로봇 연구 ⑦ 로봇 실험실 시안에 쓸 자료 뽑기(읽기 전용). 판정은 pf-sim.py·pf-dca.py가 낸 것을 그대로 옮기고,
화면용으로 네 표본 칸을 합친 2016~2026 한 계좌를 같은 엔진으로 다시 굴려 자산 흐름과 매매 내역을 적는다(판정에 쓰지 않는다).
사용: python tools/pf-lab.py --data /tmp/lab-data      (ev.pkl · env.json · res.pkl · dca.pkl)  → 로그에 @@LAB@@ 줄
"""
import argparse
import importlib.util
import os
import pickle

import numpy as np

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
def mod(n, f): sp = importlib.util.spec_from_file_location(n, os.path.join(ROOT, "tools", f)); m = importlib.util.module_from_spec(sp); sp.loader.exec_module(m); return m
P = mod("pfs", "pf-sim.py"); L, R = P.L, P.R


def month_end(d, *v): d = np.asarray(d); w = np.r_[d[1:] // 100 != d[:-1] // 100, True]; return [[int(d[i]), *(round(float(x[i]), 4) for x in v)] for i in np.where(w)[0]]


def pack(s, a, nm, n=40):
    u = L.summ(a); ix = np.cumprod(1 + a["ix"]); sm = np.cumprod(1 + a["same"]); T = []; kept = {(z["old"], z["d"]): (s.t[z["new"]], g) for z, g in ((z, gain(s, a, z)) for z in a["swaps"] if z["new"] is not None and "px" in z)}; sold = {}
    for (i, d), v in kept.items(): sold[i] = v
    for t in (a["trades"][-n:] if n else ()):
        r = t["r"]; i = t["i"]; o = t["out"]; T.append([r["t"], nm[i], r["d"][1], t["p1"], o[-1][0], sum(x[1] * x[2] for x in o) / sum(x[2] for x in o), t["cost"], (t["got"] - t["cost"]) / t["cost"], t["got"] - t["cost"], " · ".join(dict.fromkeys(x[3] for x in o)), *(sold.get(i) or (None, None))])
    return {"자산": float(a["eq"][-1] / a["base"]), "연": u["연"], "낙폭": u["낙폭"], "지수": u["지수"], "지수낙폭": u["지수낙폭"], "같은비중": u["같은비중"], "같은위험": u["같은위험"], "비중": u["비중"], "거래": u["거래"], "승률": u["승률"], "손익비": u["손익비"], "교체": u["교체"], "비용": u["비용"], "선": month_end(a["d"], np.r_[a["eq"]] / a["base"], ix, sm), "내역": T}


def gain(s, a, z):
    g = L.swap_gain(s, {**a, "swaps": [z]}); return [float(g[0, 2]), float(g[0, 3])] if len(g) else None


def main():
    ap = argparse.ArgumentParser(); ap.add_argument("--data", required=True); a = ap.parse_args(); RES = pickle.load(open(os.path.join(a.data, "res.pkl"), "rb")); D = pickle.load(open(os.path.join(a.data, "dca.pkl"), "rb")); s = P.load(a.data); s.groups = RES["groups"]; s.count(); s.part["전체"] = s.yr >= 2016; s.span["전체"] = (2016, 2026); nm = s.E["nm"].to_numpy(); out = {"m": {}}
    ver = {(o["mk"], o.get("ent"), o["hold"], o.get("tp", False), o.get("swap") or ("현금 조절" if o.get("control") else "유지")): (o.get("계좌판정"), o.get("교체판정"), {k: (z["교체이득"][0], z["교체이득"][1]) for k, z in o["칸"].items()}) for o in RES["acc"] if o["kind"] == "C" and not o.get("lag")}; seg = {o["name"]: o["계좌판정"] for o in RES["acc"] if o["kind"] == "E"}
    for mk in ("US", "KR"):
        g = {}
        for e in P.ENT:                              # 진입 세 가지 × 교체 방식(7일·20일) — 고르지 않고 전부 싣는다
            for h in (7, 20):
                rows = {}
                for sw in (None, *P.SW, "단계 익절", "현금 조절"):
                    kw = dict(hold=h, tp=sw == "단계 익절", swap=sw if sw in P.SW else None, control=sw == "현금 조절"); r = L.account(s, P.entry(s, e, h), mk, "전체", **kw); v = ver.get((mk, e, h, kw["tp"], kw["swap"] or ("현금 조절" if kw["control"] else "유지"))); rows[sw or "유지"] = {**pack(s, r, nm, 30 if h == 7 else 0), "판정": v[0], "교체판정": v[1], "이득": v[2]}
                g[f"{e}|{h}"] = rows
        E_ = {}
        for n, (m, kw) in P.SEG.items():
            if m == mk: E_[n] = {**pack(s, L.account(s, P.seg_sel(s, n, kw["hold"]), mk, "전체", **kw), nm, 20), "판정": seg[n]}
        W = {how: pack(s, L.account(s, P.entry(s, "교차2", 7), mk, "전체", hold=7, how=how), nm, 0) for how in ("고정", "신호별", "종합", "변동성", "종합×변동성")}; out["m"][mk] = {"교체": g, "종목군": E_, "비중": W}
    out["비중판정"] = [{k: d[k] for k in ("진입", "보유", "시장", "비중", "판정")} | {"칸": {k: list(v) for k, v in d["칸"].items()}} for d in RES["D"]]; f = lambda z: {k: v for k, v in z.items() if k != "매수"}
    out["적립"] = [{"로봇": z["로봇"], "표": z["표"], "비교": {k: list(v) for k, v in z["비교"].items()}, "판정": z["판정"], "기준": z["기준"]} for z in D["F"]]; out["추가"] = [{**{k: z[k] for k in ("신호", "배수", "표", "판정")}, "순위": z["아무 날 500번 중"]} for z in D["boost"]]; out["레버"] = D["lev"]; out["복합"] = [{k: v for k, v in z.items() if k not in ("초과", "달", "자리")} for z in D["G"]]; R.blob("LAB", out)


if __name__ == "__main__": main()
