"""보유 전략 연구 결과(hr.json) → 화면용 표(hold-table.json). 계산은 하지 않는다. 낮춘 회복률만 '더 긴 기간이 더 짧은 기간보다 적을 수 없다'에 맞춘다."""
import json, sys

CL = ["미국 주식", "한국 주식", "일반 ETF", "레버리지"]; VT = ["낮음", "보통", "높음"]


def main(a, b):
    R = json.load(open(a)); T, W = {}, {}; r = lambda v, d=4: None if v is None else round(v, d)
    for k, rows in R["table"].items():
        c, t, u = k.split("|")
        if c not in CL or t not in VT: continue
        mx, o = 0, []
        for x in rows:
            if not x["ok"]: o.append({"h": x["h"], "n": x["n"], "m": x["m"], "t": x["t"]}); continue
            mx = max(mx, x["adj"]); d = {"h": x["h"], "n": x["n"], "m": x["m"], "t": x["t"], "lo": r(mx), "hi": r(max(mx, x["raw"])), "day": x["day"]}
            for q in ("sup", "res"):
                if x.get(q) is not None: d[q] = r(x[q])
            if x.get("mae"): d["mae"] = [r(v) for v in x["mae"]]
            o.append(d)
        T[f"{CL.index(c)}|{VT.index(t)}|{u}"] = o
    for k, rows in R["ways"].items():
        c, t, h = k.split("|")
        if c not in CL or t not in VT: continue
        W[f"{CL.index(c)}|{VT.index(t)}|{h}"] = {w: {"n": d["n"], "mean": r(d["mean"]), "med": r(d["med"]), "bad": r(d["bad"]), "low": r(d["low"]), "rec": [r(v, 3) for v in d["rec"]], "al": [r(v, 4) for v in d["al"]] if d.get("al") else None, "reg": [r(v) for v in d["reg"]], "goal": d.get("goal"), "pass": bool(d.get("pass")), "miss": d.get("miss")} for w, d in rows.items()}
    F = [{"g": CL.index(f["g"]) if f["g"] in CL else f["g"], "h": f["h"], "f": f["f"], "d": r(f["diff"]), "on": r(f["on"]), "off": r(f["off"]), "p": r(f["holm"]), "pass": f["pass"]} for f in R["factors"]]
    O = {"asof": R["last"], "n": R["n"], "tickers": R["tickers"], "cls": CL, "vol": VT, "cut": [[r(v) for v in R["cut"][c]] for c in CL], "U": R["U"], "HZ": R["HZ"], "T": T, "W": W, "F": F, "now": {t: [d["cls"], d["ter"], d["vol"], d["day"]] for t, d in R["now"].items()}}
    s = json.dumps(O, ensure_ascii=False, separators=(",", ":")); open(b, "w").write(s); print(f"{b} {len(s.encode()) // 1024}KB · 회복표 {len(T)} · 방법표 {len(W)} · 합격 방법 {sum(d['pass'] for x in W.values() for d in x.values())} · 합격 지표 {sum(f['pass'] for f in F)} · 지금 종목 {len(O['now'])}")


if __name__ == "__main__": main(sys.argv[1], sys.argv[2])
