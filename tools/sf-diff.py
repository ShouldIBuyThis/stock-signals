#!/usr/bin/env python3
"""원장 등급과 다시 계산한 등급이 다른 날의 원인 찾기(읽기 전용 · 원장은 고치지 않는다).

sf-build.py 시험 4에서 어긋난 날마다 (1) 원장 줄과 다시 계산한 줄에서 다른 칸을 적고
(2) 칸 묶음을 하나씩 원장 값으로 바꿔 넣어 등급이 원장과 같아지는 묶음을 원인으로 본다. 등급은 화면 evaluate() 그대로.
사용: python tools/sf-diff.py --data /tmp/lab-data
"""
import argparse
import importlib.util
import json
import os
import pickle
import subprocess
import sys
import tempfile

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sp = importlib.util.spec_from_file_location("sfb", os.path.join(ROOT, "tools/sf-build.py")); B = importlib.util.module_from_spec(sp); sys.modules["sfb"] = B; sp.loader.exec_module(B)
F, IX = B.F, B.IX
MK = ["market_level", "market_weak", "market_ret20", "market_vxn", "rs20"]
VO = ["vol_ratio", "vol3_ratio", "gap20_vol"]
G = {"시장 입력(나스닥 국면·공포지수)": MK, "거래량": VO, "가격·지표": [f for f in F if f not in MK + VO + ["date", "pat", "market_events"]]}


def far(a, b):
    if a is None or b is None or isinstance(a, (str, bool)) or isinstance(b, (str, bool)): return (a or None) != (b or None)
    return abs(float(a) - float(b)) > max(.011, abs(float(b)) * 2e-4)


def main():
    ap = argparse.ArgumentParser(); ap.add_argument("--data", required=True); ap.add_argument("--jobs", type=int, default=4); a = ap.parse_args()
    raw = pickle.load(open(os.path.join(a.data, "raw.pkl"), "rb")); tmp = tempfile.mkdtemp(); st = {t: o for t, o in raw["stocks"].items() if o.get("watch")}
    led = json.loads(subprocess.run(["node", "--max-old-space-size=4000", "tools/sf-ledger.js", "signals.json"], cwd=ROOT, capture_output=True, text=True, check=True).stdout)
    _, _, R = B.run({**raw, "stocks": st}, a.jobs, tmp, keep_all=True)
    sig = json.load(open(os.path.join(ROOT, "signals.json"), encoding="utf-8")); LH = {}
    def walk(x):
        if isinstance(x, dict):
            if x.get("ticker") and isinstance(x.get("hist"), list): LH[x["ticker"]] = {r[0]: r for r in x["hist"]}
            for v in x.values(): walk(v)
        elif isinstance(x, list):
            for v in x: walk(v)
    walk(sig); S = pickle.load(open(os.path.join(tmp, "S.pkl"), "rb"))
    bad = {t: [(d, led[t][d], g) for d, g, *_ in R[t] if d in led.get(t, {}) and led[t][d] != g] for t in R}; bad = {t: v for t, v in bad.items() if v}
    n = sum(d in led.get(t, {}) for t in R for d, *_ in R[t]); print(f"견준 날 {n} · 다른 날 {sum(map(len, bad.values()))} · 종목 {len(bad)}")
    f0 = (B.M._fetch_daily, B.M.drop_unclosed, B.M.drop_invalid_price_rows, B.M._refetch_if_gaps, B.M.restore_52w_blocks)
    node = subprocess.Popen(["node", "--max-old-space-size=3000", "tools/sf-eval.js", S["ctx"]], cwd=ROOT, stdin=subprocess.PIPE, stdout=subprocess.PIPE, text=True, bufsize=1)
    why = {}; band = {}; day = {}
    for t, v in sorted(bad.items()):
        o, p = S["stocks"][t], S["P"][t]; w = [i for i, x in enumerate(p["liq"]) if x]; start = max(int(w[0]) - 10, 30)
        r, h, cat = B.rows_of(o, p["d"], start, S); B.M._fetch_daily, B.M.drop_unclosed, B.M.drop_invalid_price_rows, B.M._refetch_if_gaps, B.M.restore_52w_blocks = f0
        vb, va = set(), set()
        for ed, tm in o.get("earn") or []: b, c, _, _ = B.M._earnings_windows({"date": ed, "timing": tm}); vb |= set(b); va |= set(c)
        def grade(hh):
            node.stdin.write(json.dumps({"ticker": t, "category": cat, "_kr": p["m"] == "KR", "_hist": hh, "validation_blocked_dates": sorted(vb), "validation_affected_dates": sorted(va), "lev": o["lev"], "all": True}, ensure_ascii=False) + "\n"); node.stdin.flush()
            q = json.loads(node.stdout.readline()); return {x[0]: x for x in q["g"]}
        H = {x[0]: x for x in h}; ex = lambda r_, f: r_[IX[f]] if len(r_) > IX[f] else None
        def swap(fs): return [[(ex(LH[t][x[0]], f) if x[0] in LH[t] and f in fs and len(LH[t][x[0]]) > i else y) for i, (f, y) in enumerate(zip(F, x))] for x in h]
        base = grade(h); res = {k: grade(swap(set(fs))) for k, fs in G.items()}; allf = grade(swap(set(F) - {"date"}))
        for d, lg, mg in v:
            c = [k for k in G if res[k].get(d, [0, None])[1] == lg]; k = c[0] if len(c) == 1 else "+".join(c) if c else "여러 칸 함께" if allf[d][1] == lg else "줄 밖의 값(시장폭 등)"
            why[k] = why.get(k, 0) + 1; day[d] = day.get(d, 0) + 1; q = f"{lg}→{mg}"; band[q] = band.get(q, 0) + 1
            df = [f"{f} {ex(LH[t][d], f)}/{ex(H[d], f)}" for f in F if f not in ("date", "pat", "market_events") and len(LH[t][d]) > IX[f] and far(ex(LH[t][d], f), ex(H[d], f))]
            print(f"  {d} {t} 원장 {lg} / 다시 {mg} (반등 {base[d][4]} 추세 {base[d][5]} · 원장값으로 {allf[d][4]} {allf[d][5]}) | {k} | 다른 칸 {len(df)}: {', '.join(df[:9])}")
    print("원인", why); print("등급 변화(원장→다시)", band); print("날짜", dict(sorted(day.items())))
    # 등급이 같은 날에도 입력이 얼마나 다른지
    tot = {}
    for t in list(R)[:40]:
        o, p = S["stocks"][t], S["P"][t]; w = [i for i, x in enumerate(p["liq"]) if x]
        if not w or t not in LH: continue
        r, h, _ = B.rows_of(o, p["d"], max(int(w[0]) - 10, 30), S); B.M._fetch_daily, B.M.drop_unclosed, B.M.drop_invalid_price_rows, B.M._refetch_if_gaps, B.M.restore_52w_blocks = f0
        for x in h:
            L = LH[t].get(x[0])
            if L is None: continue
            tot["날"] = tot.get("날", 0) + 1
            for f in F:
                if f not in ("date", "market_events") and len(L) > IX[f] and far(L[IX[f]], x[IX[f]]): tot[f] = tot.get(f, 0) + 1
    print("입력 칸별 다른 날(앞 40종목)", dict(sorted(tot.items(), key=lambda z: -z[1])[:16]))


if __name__ == "__main__": main()
