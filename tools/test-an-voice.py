#!/usr/bin/env python3
"""주간 해설 검사 — 숫자가 입력 자료에 있는지, 이유에 근거가 있는지, 단정 표현이 없는지.
사용: python3 tools/test-an-voice.py <wr.json> <wx.json> <ev.json> <wv.json>     새로 만든 해설 한 편(발행 때)
      python3 tools/test-an-voice.py                                              저장된 해설 전부 + 만드는 과정(인터넷 없이) + 지난주 순위 표시"""
import collections, datetime as dt, glob, gzip, importlib.util, json, os, re, shutil, subprocess, sys, tempfile
ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."); W0 = "backtest/weekly"


def load(f):
    sp = importlib.util.spec_from_file_location(re.sub(r"\W", "_", f), os.path.join(ROOT, "tools", f)); m = importlib.util.module_from_spec(sp); sp.loader.exec_module(m); return m


J = lambda p: json.load(open(p, encoding="utf8"))
M = load("an-voice.py")
BAN = [r"때문에", r"덕분에", r"자금이 (이동|유입|몰)", r"돈이 (몰|옮겨 갔습)", r"확실", r"보장", r"매수하세요", r"사야", r"팔아야", r"보도량", r"기사 \d+건", r"undefined|None|nan", r"  ", r"\(\)", r"([가-힣]+) \1 "]


def nums(o, S):
    if isinstance(o, bool) or o is None: return
    if isinstance(o, (int, float)):
        a = abs(o); S |= {f"{M.rd(a):.1f}", f"{a:.0f}", f"{a:.3f}", f"{a:.1f}"}
    elif isinstance(o, str): S.update(re.findall(r"\d+(?:\.\d+)?", o))
    elif isinstance(o, dict): [nums(v, S) for v in o.values()]; [S.update(re.findall(r"\d+", k)) for k in o]
    elif isinstance(o, list): [nums(v, S) for v in o]


def parts(R):
    """근거가 붙는 문장(items)과 그 밖의 문장(plain)."""
    items = list(R["lead"]) + [x for m in ("us", "kr") for k in ("up", "down") for y in R["themes"][m][k] + R["stocks"][m][k] for x in y["s"]] + [x for m in ("us", "kr") for x in R["rotate"][m]] + [x for d in R["days"] for x in d["s"]]
    plain = [x for v in R["charts"].values() for x in v] + ((R["ai"] or {}).get("s") or []) + [x for v in (R["cases"] or {}).values() for x in v] + (R["bot"] or []) + list(R["see"].values()) + [R["next"]["good"], R["next"]["bad"]] + [w["s"] for w in R["next"]["watch"] if w["s"]]
    return items, plain


def words(t, R, I):
    """파일 하나만 보고 할 수 있는 검사 — 표현·근거·출처 날짜·기준일."""
    items, plain = parts(R); end = I["publish_at"][:10]
    t(R["id"] == I["id"] and R["week"] == I["week"], "발행본과 다른 주")
    for x in items:
        if x["k"] in ("said", "near", "late", "con") and "가능성으로만" not in x["s"]: t(bool(x.get("q")), "근거 없는 이유: " + x["s"])
        if re.search(r"언론|꼽혔|꼽은 이유", x["s"]) and x["k"] != "none" and "확인되지 않" not in x["s"]: t(x["k"] == "said", "said 아님: " + x["s"])
        for q in x.get("q", []): t(q < len(R["src"]), "출처 번호")
    for s in [x["s"] for x in items] + plain:
        for b in BAN: t(not re.search(b, s), f"금지 표현 {b}: {s}")
        t(s.endswith(("요.", "요.)")) and "니다" not in s, "문장 끝: " + s); t(s.count("**") % 2 == 0, "굵은 글씨 짝: " + s); t(len(s) <= 175, f"너무 긺 {len(s)}: {s}")
    for x in R["src"]: t(all(x[k] for k in ("t", "s", "d", "u")) and x["u"].startswith(("http://", "https://")), "출처 빈칸"); t(x["d"] <= end, f"발행({end}) 뒤 기사: " + x["d"])
    for m in ("us", "kr"):
        for k in ("up", "down"): t(1 <= len(R["themes"][m][k]) <= 3, "테마 수"); t(all(len(y["s"]) <= 5 for y in R["themes"][m][k] + R["stocks"][m][k]), "해설 줄 수")
        for y in R["stocks"][m]["up"] + R["stocks"][m]["down"]: t(all(z[0] <= max(I["asof"], max(d["d"] for d in I["brief"]["days"])) for z in y.get("b") or []), "기준일 뒤 일봉 " + y["t"])
    t(all(z[0] <= I["asof"] for z in (R["next"].get("q") or {}).get("b", [])), "기준일 뒤 QQQ 일봉")
    t(all(d["s"] for d in R["days"]) and len(R["days"]) == len(I["brief"]["days"]), "요일 수")
    A = {r["k"]: (r["r"], r.get("p")) for r in (((I.get("types") or {}).get("ai") or {}).get("rows") or [])}; t(all(A.get(r["k"]) == (r["r"], r.get("p")) for r in (R["ai"] or {}).get("rows", [])), "AI 순위가 발행본과 다름")
    n = len("".join(x["s"] for x in R["lead"]).replace("**", "")); t(230 <= n <= 520, f"종합 해설 길이 {n}"); return items, plain, n   # 소리 내어 읽으면 30초~1분 남짓


def counter():
    c = {"ok": 0, "bad": []}
    def t(v, m=""):
        if v: c["ok"] += 1
        else: c["bad"].append(m)
    return c, t


def check(wr, wx, ev, wv):
    I, W, E, R = (J(f) for f in (wr, wx, ev, wv)); ST = J(W0 + "/stops.json"); c, t = counter()
    t(json.dumps(R) == json.dumps(M.make(wr, wx, ev)), "같은 자료로 다시 만들면 달라짐"); items, plain, n = words(t, R, I)
    S = set(); nums(I, S); nums(W, S); nums(E, S); nums((ST.get("bal") or {}).get(I["id"]), S); nums(ST.get("lab"), S); S |= {str(i) for i in range(61)}; S |= {"500", "100", "200"}
    for m in ("us", "kr"):                                                         # 계산해서 쓰는 값: 1위와 꼴찌의 차이, 오른 비율, VIX 전날 값
        T = W["themes"][m]["rows"]; S.add(f"{M.rd(T[0]['r'] - T[-1]['r']):.1f}"); x = W["stocks"][m]; S.add(f"{x['upn'] / x['n'] * 100:.0f}")
    for d in I["brief"]["days"]:
        for e in d.get("econ") or []: S |= {format(e["v"], "g"), format(e.get("p") or 0, "g")}
        if d.get("vix") and d.get("dvix") is not None: S.add(f"{d['vix'] - d['dvix']:.1f}")
    nl = [d["liq"]["nl"][0] for d in I["brief"]["days"] if (d.get("liq") or {}).get("nl")]; S.add(f"{abs(nl[-1] - nl[0]) * 10:.0f}" if nl else "0")
    for a in list(((I["brief"].get("lab") or {}).get("cases") or {}).values()) + list((((ST.get("bal") or {}).get(I["id"]) or {}).get("cases") or {}).values()):
        S |= {f"{v:.{k}f}" for e in (a.get("ev") or []) + [{"px": a["buy"]}] if e.get("px") for v in [e["px"]] for k in (0, 2)}
    q = (R["next"].get("q") or {}); S |= {f"{v:.0f}" for v in ([q["b"][-1][4], q["m"][-1]] if q else [])}              # 나스닥100(QQQ) 종가와 20일 평균 — 저장된 일봉에서
    for s in [x["s"] for x in items] + plain:
        for x in re.findall(r"\d+(?:\.\d+)?", re.sub(r"(?<=\d),(?=\d)", "", s)): t(x in S, f"자료에 없는 숫자 {x}: {s}")
    k = collections.Counter(y["k"] for m in ("us", "kr") for z in ("up", "down") for y in R["stocks"][m][z])
    print(f"{I['week'][0]} 주 통과 {c['ok']} 실패 {len(c['bad'])} · 종합 {n}자 · 종목 근거 {dict(k)} · 출처 {len(R['src'])}"); [print("  ✗", f) for f in c["bad"][:12]]; return len(c["bad"])


def stored():
    """저장된 해설 전부 — 발행본은 그대로 두고 해설 파일만 본다."""
    bad = 0
    for f in sorted(glob.glob(W0 + "/wv-*.json")):
        c, t = counter(); words(t, J(f), J(f.replace("wv-", "wr-"))); print(f"{os.path.basename(f)} 통과 {c['ok']} 실패 {len(c['bad'])}"); [print("  ✗", x) for x in c["bad"][:12]]; bad += len(c["bad"])
    return bad


def offline():
    """인터넷 없이 만드는 과정 — 받기·발행 시각·덜 받았을 때 멈춤·실패 때 아무것도 남기지 않음·빠진 주 찾기."""
    N = load("an-news.py"); bad = 0; tmp = tempfile.mkdtemp(); U = dt.datetime
    def ok(n, v, x=""):
        nonlocal bad; bad += not v; print(("통과 " if v else "실패 ") + n + ("" if v else " " + str(x)[:300]))
    try:
        row = lambda t, lang, d: {"title": t, "lang": lang, "domain": "example.com", "date": d, "url": "https://example.com/a"}
        def fake(stamp, miss=lambda s: False, asked=[]):
            asked.append(stamp); d = f"{stamp[:4]}-{stamp[4:6]}-{stamp[6:8]}T{stamp[8:10]}:{stamp[10:12]}:00Z"
            if miss(stamp): return b""
            return gzip.compress("\n".join(json.dumps(x, ensure_ascii=False) for x in [row("같은 제목이 두 번 나온 기사입니다", "ko", d), row("같은 제목이 두 번 나온 기사입니다", "ko", d), row("Ein Titel in einer anderen Sprache", "de", d), row("오래된 기사가 이번 주에 늦게 잡힌 경우", "ko", "2026-01-05T00:00:00Z")]).encode())
        asked = []; N.get("2027-01-02", tmp + "/a", U(2027, 1, 1, 0, 19), lambda s: fake(s, asked=asked)); F = sorted(os.listdir(tmp + "/a")); L = [x for f in F for x in json.load(gzip.open(f"{tmp}/a/{f}", "rt", encoding="utf8"))]
        ok("받기 — 월요일 30시간 전부터 지금까지만", asked[0] == "20261226180100" and asked[-1] <= "20270101001900" and F[0][:10] == "2026-12-26" and F[-1][:10] == "2027-01-01", (asked[0], asked[-1], F))
        ok("받기 — 한국어·영어만, 같은 제목은 하루 한 번, 오래된 기사는 버림", len(L) == len(F) and all(x[1] == "ko" and x[2] == ["example.com"] for x in L), len(L))
        for n, miss in (("하루가 통째로 빔", lambda s: s[:8] == "20261229"), ("전부 실패", lambda s: True)):
            try: N.get("2027-01-02", tmp + "/b", U(2027, 1, 1, 0, 19), lambda s: fake(s, miss)); ok(f"받기 — {n}이면 멈춤", 0)
            except SystemExit as e: ok(f"받기 — {n}이면 멈추고 파일을 남기지 않음", bool(str(e)) and not glob.glob(tmp + "/b/*"), e)

        V = sorted(glob.glob(W0 + "/wv-*.json"))[-1]; d = V[-15:-5]; I = J(f"{W0}/wr-{d}.json"); src = J(V)["src"]; wd = tmp + "/w"; os.makedirs(wd + "/gal"); os.makedirs(f"{wd}/{W0}")
        for f in ("tools", "signals.json", "backtest/econ_dash.json"): os.symlink(os.path.realpath(f), f"{wd}/{f}")
        for f in (f"wr-{d}.json", f"wx-{d}.json", "stops.json"): shutil.copy(f"{W0}/{f}", f"{wd}/{W0}/{f}")
        was = open(f"{W0}/wr-{d}.json", "rb").read(); sh = lambda g: subprocess.run(["bash", "tools/weekly-voice.sh", "wr-" + d, g], cwd=wd, capture_output=True, text=True); out = f"{wd}/{W0}/wv-{d}.json"
        now = U.fromisoformat(I["publish_at"]) + dt.timedelta(hours=4); ok("빠진 해설 찾기 — 최근 발행본만, 3일까지만", M.missing(f"{wd}/{W0}", now) == "wr-" + d and M.missing(f"{wd}/{W0}", now + dt.timedelta(days=4)) == "" and M.missing(f"{wd}/{W0}", now - dt.timedelta(days=1)) == "")
        x = sh(wd + "/none"); ok("기사 제목이 없으면 실패로 끝나고 해설을 남기지 않음", x.returncode and not os.path.exists(out), x.stderr)
        x = sh(wd + "/gal"); ok("빈 폴더여도 마찬가지", x.returncode and not os.path.exists(out), x.stderr)
        G = collections.defaultdict(list); late = (U.fromisoformat(I["publish_at"]).astimezone(dt.timezone.utc) + dt.timedelta(hours=1)).strftime("%Y-%m-%dT%H:%M")
        for s in src: G[s["d"]].append([s["t"], s["l"], ["example.com"], s["d"] + "T00:10", s["u"]])
        G[late[:10]].append(["[뉴욕증시] 발행 뒤에 나온 기사라 쓰면 안 되는 제목…나스닥 급락", "ko", ["late.example"], late, "https://late.example/a"])
        for k, v in G.items(): json.dump(v, gzip.open(f"{wd}/gal/{k}.json.gz", "wt", encoding="utf8"), ensure_ascii=False)
        x = sh(wd + "/gal"); ok("기사 제목 몇 개만으로도 끝까지 만들어지고 검사를 통과", not x.returncode and os.path.exists(out), x.stdout[-600:] + x.stderr[-300:])
        if os.path.exists(out): a = open(out, "rb").read(); ok("발행 뒤 기사는 쓰지 않음", b"late.example" not in a); x = sh(wd + "/gal"); ok("이미 있는 해설은 다시 만들지 않음 · 발행본은 그대로", not x.returncode and open(out, "rb").read() == a and open(f"{wd}/{W0}/wr-{d}.json", "rb").read() == was and M.missing(f"{wd}/{W0}", now) == "")

        D = load("econ-dash.py"); w2 = tmp + "/p"; os.makedirs(w2 + "/weekly"); json.dump({"weeks": [{"asof": "2027-01-08", "r": {"ai": ["z", "a", "b"]}}, {"asof": "2027-01-15", "r": {"ai": ["a", "c", "b"]}}, {"asof": "2027-01-22", "r": {"ai": ["b", "a", "c"]}}]}, open(w2 + "/weekly/ranks.json", "w"))
        C = [{"id": "c3", "asof": "2027-01-22", "rows": [{"key": k, "rank": i + 1, "score": 90 - i, "prev": 9} for i, k in enumerate("bacz")]}, {"id": "s3", "obs": 1, "asof": "2027-01-22", "rows": [{"key": "a", "rank": 1, "prev": 7}]}, {"id": "c4", "asof": "2027-01-22", "rows": [{"key": "a", "rank": 1, "prev": 5}]}]; LG = {}; D.stored_prev(w2, C, LG)
        ok("지난주 순위 — 바로 앞 주에 저장된 순위, 목록 밖은 신규, 순위·점수는 그대로", [(r["key"], r["rank"], r["score"], r["prev"]) for r in C[0]["rows"]] == [("b", 1, 90, 3), ("a", 2, 89, 1), ("c", 3, 88, 2), ("z", 4, 87, None)], C[0]["rows"])
        ok("지난주 순위 — 매일 바뀌는 카드와 기록이 없는 카드는 그대로", C[1]["rows"][0]["prev"] == 7 and C[2]["rows"][0]["prev"] == 5 and LG["cards"]["c4"] == {"2027-01-22": ["a"]}, C[1:])
    finally: shutil.rmtree(tmp, ignore_errors=True)
    K = {w["asof"]: w["r"] for w in J(W0 + "/ranks.json")["weeks"]}; E = J("backtest/econ_dash.json"); e = []; n = 0
    for c in E["core"] + E["sub"]:                                                 # 지금 화면에 나가는 값 — 주간 카드의 지난주 순위가 주간 브리핑 기록과 같은지
        k = {"c1": "econ", "c3": "ai", "s1": "liq"}.get(c["id"]); past = [a for a in K if k and a < c["asof"] and K[a].get(k)]
        if past: L = K[max(past)][k]; n += len(c["rows"]); e += [(c["id"], r["key"], r["prev"]) for r in c["rows"] if r["prev"] != (L.index(r["key"]) + 1 if r["key"] in L else None)]
    ok(f"화면의 지난주 순위 {n}개 = 저장된 주간 기록", n and not e, e); return bad


if __name__ == "__main__":
    A = [os.path.abspath(x) for x in sys.argv[1:]]; os.chdir(ROOT) if not A else None
    sys.exit(1 if (sum(check(*A[i:i + 4]) for i in range(0, len(A), 4)) if A else stored() + offline()) else 0)
