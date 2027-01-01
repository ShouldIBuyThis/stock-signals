#!/usr/bin/env python3
"""주간 해설 문장 검사 — 숫자가 입력 자료에 있는지, 이유에 근거가 있는지, 단정 표현이 없는지.
사용: python3 tools/test-an-voice.py <wr.json> <wx.json> <ev.json> [wr wx ev …]"""
import importlib.util, json, re, sys
sp = importlib.util.spec_from_file_location("v", __file__.replace("test-an-voice", "an-voice")); M = importlib.util.module_from_spec(sp); sp.loader.exec_module(M)
NM = {x["ticker"]: x["name"] for x in json.load(open("signals.json", encoding="utf8"))["stocks"]}
BAN = [r"때문에", r"덕분에", r"자금이 (이동|유입|몰)", r"돈이 (몰|옮겨 갔습)", r"확실", r"보장", r"매수하세요", r"사야", r"팔아야", r"보도량", r"기사 \d+건", r"undefined|None|nan", r"  ", r"\(\)", r"([가-힣]+) \1 "]


def nums(o, S):
    if isinstance(o, bool) or o is None: return
    if isinstance(o, (int, float)):
        a = abs(o); S |= {f"{M.rd(a):.1f}", f"{a:.0f}", f"{a:.3f}", f"{a:.1f}"}
    elif isinstance(o, str): S.update(re.findall(r"\d+(?:\.\d+)?", o))
    elif isinstance(o, dict): [nums(v, S) for v in o.values()]; [S.update(re.findall(r"\d+", k)) for k in o]
    elif isinstance(o, list): [nums(v, S) for v in o]


def check(wr, wx, ev):
    I, W, E = (json.load(open(f, encoding="utf8")) for f in (wr, wx, ev)); ST = json.load(open("backtest/weekly/stops.json", encoding="utf8")); R = M.V(I, W, E, ST).build(NM); ok = bad = 0; fail = []
    def t(c, m):
        nonlocal ok, bad
        if c: ok += 1
        else: bad += 1; fail.append(m)
    t(json.dumps(R) == json.dumps(M.V(I, W, E, ST).build(NM)), "다시 만들면 달라짐")
    S = set(); nums(I, S); nums(W, S); nums(E, S); nums((ST.get("bal") or {}).get(I["id"]), S); nums(ST.get("lab"), S); S |= {str(i) for i in range(61)}; S |= {"500", "100", "200"}
    for m in ("us", "kr"):                                                         # 계산해서 쓰는 값: 1위와 꼴찌의 차이, 오른 비율, VIX 전날 값
        T = W["themes"][m]["rows"]; S.add(f"{M.rd(T[0]['r'] - T[-1]['r']):.1f}"); x = W["stocks"][m]; S.add(f"{x['upn'] / x['n'] * 100:.0f}")
    for d in I["brief"]["days"]:
        for e in d.get("econ") or []: S |= {format(e["v"], "g"), format(e.get("p") or 0, "g")}
        if d.get("vix") and d.get("dvix") is not None: S.add(f"{d['vix'] - d['dvix']:.1f}")
    nl = [d["liq"]["nl"][0] for d in I["brief"]["days"] if (d.get("liq") or {}).get("nl")]; S.add(f"{abs(nl[-1] - nl[0]) * 10:.0f}" if nl else "0")
    for c in list(((I["brief"].get("lab") or {}).get("cases") or {}).values()) + list((((ST.get("bal") or {}).get(I["id"]) or {}).get("cases") or {}).values()):
        S |= {f"{v:.{k}f}" for e in (c.get("ev") or []) + [{"px": c["buy"]}] if e.get("px") for v in [e["px"]] for k in (0, 2)}
    items = [x for x in R["lead"]] + [x for m in ("us", "kr") for k in ("up", "down") for y in R["themes"][m][k] + R["stocks"][m][k] for x in y["s"]] + [x for m in ("us", "kr") for x in R["rotate"][m]] + [x for d in R["days"] for x in d["s"]]
    plain = [x for v in R["charts"].values() for x in v] + ((R["ai"] or {}).get("s") or []) + [x for v in (R["cases"] or {}).values() for x in v] + (R["bot"] or []) + list(R["see"].values()) + [R["next"]["good"], R["next"]["bad"]] + [w["s"] for w in R["next"]["watch"] if w["s"]]
    for x in items:
        if x["k"] in ("said", "near", "late", "con") and "가능성으로만" not in x["s"]: t(bool(x.get("q")), "근거 없는 이유: " + x["s"])
        if re.search(r"언론|꼽혔|꼽은 이유", x["s"]) and x["k"] != "none" and "확인되지 않" not in x["s"]: t(x["k"] == "said", "said 아님: " + x["s"])
        for q in x.get("q", []): t(q < len(R["src"]), "출처 번호")
    for s in [x["s"] for x in items] + plain:
        for n in re.findall(r"\d+(?:\.\d+)?", re.sub(r"(?<=\d),(?=\d)", "", s)): t(n in S, f"자료에 없는 숫자 {n}: {s}")
        for b in BAN: t(not re.search(b, s), f"금지 표현 {b}: {s}")
        t(s.endswith(("요.", "요.)")) and "니다" not in s, "문장 끝: " + s); t(s.count("**") % 2 == 0, "굵은 글씨 짝: " + s); t(len(s) <= 175, f"너무 긺 {len(s)}: {s}")
    n = len("".join(x["s"] for x in R["lead"]).replace("**", "")); t(230 <= n <= 520, f"종합 해설 길이 {n}")   # 소리 내어 읽으면 30초~1분 남짓
    for x in R["src"]: t(all(x[k] for k in ("t", "s", "d", "u")), "출처 빈칸"); t(x["d"] <= max(d["d"] for d in I["brief"]["days"]) or x["d"] <= I["id"], "발행 뒤 기사: " + x["d"])
    for m in ("us", "kr"):
        for k in ("up", "down"): t(1 <= len(R["themes"][m][k]) <= 3, "테마 수"); t(all(len(y["s"]) <= 5 for y in R["themes"][m][k] + R["stocks"][m][k]), "해설 줄 수")
    t(all(d["s"] for d in R["days"]) and len(R["days"]) == len(I["brief"]["days"]), "요일 수")
    c = {}; [c.__setitem__(y["k"], c.get(y["k"], 0) + 1) for m in ("us", "kr") for k in ("up", "down") for y in R["stocks"][m][k]]
    print(f"{I['week'][0]} 주 통과 {ok} 실패 {bad} · 종합 {n}자 · 종목 근거 {c} · 출처 {len(R['src'])}"); [print("  ✗", f) for f in fail[:12]]; return bad


A = sys.argv[1:]; sys.exit(1 if sum(check(*A[i:i + 3]) for i in range(0, len(A), 3)) else 0)
