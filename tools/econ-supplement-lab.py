#!/usr/bin/env python3
"""누락분 보완 모의 실행(읽기 전용) — 저장소 자료를 바꾸지 않는다. 결과는 --out 임시 폴더에만 쓴다.

  1) 공식 출처를 한 번씩 받아 저장된 이력(economic_history)과 관측일·값을 비교한다(GDELT는 요청하지 않는다).
  2) 저장된 이력만으로 12-23 점수를 그대로 재현하는지 확인한 뒤, 끊겼던 자료(EIA)만 끼워 넣었을 때 달라지는 것을 센다.
  3) 같은 거래일 종가(국장은 같은 날짜까지만)로 교차 비교·지정학 순위·검증·대시보드 요약이 어떻게 달라지는지 본다.
사용: python tools/econ-supplement-lab.py --out /tmp/supp [--offline]
"""
import argparse, copy, importlib.util, io, json, os, shutil, subprocess, sys, time
import numpy as np, pandas as pd
HERE = os.path.dirname(os.path.abspath(__file__)); REPO = os.path.dirname(HERE)
sp = importlib.util.spec_from_file_location("econ_daily", os.path.join(HERE, "econ-daily.py")); ED = importlib.util.module_from_spec(sp); sp.loader.exec_module(ED)
ES, OX, J = ED.ES, ED.OX, ED.jload
BT = os.path.join(REPO, "backtest"); EIA = ("us_crude_stk", "us_crude_prod", "us_ng_stor", "us_wti", "us_hh")
T0 = time.time(); say = lambda *a: print(f"[{time.time() - T0:5.0f}s]", *a, flush=True)
f = lambda n: J(os.path.join(BT, n), {})

def stored_raw():
    out = {}
    d = os.path.join(BT, "economic_history")
    for r in ED.REG:
        j = J(os.path.join(d, r["id"] + ".json"), None)
        if j:
            s = pd.Series({pd.Timestamp(k if len(k) > 7 else k + "-01"): float(v[0]) for k, v in j["obs"].items() if v[0] is not None}).sort_index()
            out[r["id"]] = s
    return out

def econ(raw, out, today, rh):
    os.makedirs(os.path.join(out, "economic_history"), exist_ok=True)
    IND, Z, M = ED.build_indicators(dict(raw), REPO, out, today, {"retail_real": True}, False)
    names = {t["key"]: t["name"] for t in ED.THEMES}; keys = list(names)
    L, D = ED.econ_market(Z, IND, keys, names, REPS, today, rh, "us", ALT["meta"]["label"])
    for k, v in D.items():
        v["q"] = next((r["q"] for x in L.values() for r in x["rows"] if r["key"] == k), None)
        v["acc_lab"] = None if v.get("accel") is None else ("가속" if v["accel"] > 0.25 else "둔화" if v["accel"] < -0.25 else "보합")
    return IND, Z, L, D

def diff_econ(tag, L, D, L0, D0):
    ch = [(k, D0[k]["score"], D[k]["score"], D0[k]["accel"], D[k]["accel"], D0[k]["n"], D[k]["n"]) for k in D0 if (D0[k]["score"], D0[k]["accel"], D0[k]["n"]) != (D[k]["score"], D[k]["accel"], D[k]["n"])]
    say(f"■ {tag}: 점수가 달라진 테마 {len(ch)}/{len(D0)}", ch)
    for x in L0:
        a, b = [r["key"] for r in L0[x]["rows"]], [r["key"] for r in L[x]["rows"]]
        if a != b:
            mv = {k: ((a.index(k) + 1) if k in a else None, (b.index(k) + 1) if k in b else None) for k in dict.fromkeys(a + b) if (a.index(k) if k in a else -1) != (b.index(k) if k in b else -1)}
            say(f"   {x} {L0[x]['title']}: {len(a)}→{len(b)}개 · 순위 이동 {mv}")

ap = argparse.ArgumentParser(); ap.add_argument("--out", default="/tmp/supp"); ap.add_argument("--offline", action="store_true"); A = ap.parse_args()
OUT = A.out; os.makedirs(OUT, exist_ok=True)
ALT, OPT, CX, RH = f("alternative_data.json"), f("option_daily.json"), f("cross_analysis.json"), f("econ_rank_history.json")
REPS, SITE = ED.theme_reps(REPO); DAY = ALT["meta"]["updated"]; NOW = str(ED.now_et().date())
KEYS = [t["key"] for t in ED.THEMES]; L0, D0 = ALT["us"]["lists"], ALT["us"]["detail"]
say("저장된 자료 기준일", DAY, "· 지금(뉴욕)", ED.now_et().strftime("%m-%d %H:%M"))
S = stored_raw(); base = {k: v for k, v in S.items() if ALT["indicators"][k].get("native_obs")}
IND0, Z0, Lr, Dr = econ(base, OUT + "/r", DAY, copy.deepcopy(RH)); diff_econ("재현(저장 이력만 · 끊긴 자료 뺌)", Lr, Dr, L0, D0)
old = {**base, **{k: S[k] for k in EIA}}
_, _, Lo, Do = econ(old, OUT + "/o", DAY, copy.deepcopy(RH)); diff_econ("끊기기 전까지 쌓인 EIA 이력만 되살림", Lo, Do, L0, D0)
say("   석유·가스", {k: Do["oil"][k] for k in ("score", "z", "n", "contrib")})
if A.offline: sys.exit(0)

# ── 1) 공식 출처 한 번씩 ──
cache, http0 = {}, ES.http
def http(u, *a, **k):
    if u not in cache: cache[u] = http0(u, *a, **k)
    return cache[u]
ES.http = http
new, st, extra = ED.collect_econ(REPO, OUT, NOW, False)
say("■ 출처별 수집"); [print("  ", k, "성공", v["ok"], "실패", v["fail"]) for k, v in st.items()]
for u, b in cache.items():
    if "eia.gov" in u:
        try:
            c = pd.read_excel(io.BytesIO(b), sheet_name="Contents", header=None, engine="xlrd").astype(str)
            t = [" ".join(x for x in r if x != "nan") for r in c.values.tolist()]
            print("  ", u.rsplit("/", 1)[-1], [x for x in t if "elease" in x or "Last" in x or "2026" in x or "2027" in x][:6])
        except Exception as e: print("  ", u, e)
say("■ 지표별: 저장된 마지막 관측 → 지금 받은 마지막 관측")
for r in ED.REG:
    i = r["id"]; s = new.get(i)
    if r["src"] == "customs" or s is None: continue
    s = s.dropna(); o = S.get(i); inu = ALT["indicators"][i].get("native_obs")
    j = s.index.intersection(o.index) if o is not None else []
    rv = [str(x.date()) for x in j if abs(s[x] - o[x]) > 1e-6 * max(1, abs(o[x]))] if i != "us_retail" else []
    print("  ", i, "| 화면", inu, "| 이력", o is not None and str(o.index[-1].date()), "→", str(s.index[-1].date()), "값", round(float(s.iloc[-1]), 3), "| 개정", len(rv), rv[-3:])
ek = extra.get("eu_kr"); say("유럽통계청", ek and (ek["updated"], len(ek["rows"]), [(r["hs"], r["flow"], r["obs"], r["value"], r["yoy"]) for r in ek["rows"][:4]]))
json.dump(ek, open(OUT + "/eu_kr.json", "w"), ensure_ascii=False)

# ── 2) 끊긴 자료만 / 전체 다시 ──
A_ = {**base, **{k: new[k] for k in EIA if k in new}}
INDa, Za, La, Da = econ(A_, OUT + "/a", DAY, copy.deepcopy(RH)); diff_econ("누락분만 보완(EIA 새로 받은 것)", La, Da, L0, D0)
say("   석유·가스", D0["oil"], "→", Da["oil"])
for k in EIA: print("  ", k, {x: INDa[k].get(x) for x in ("native_obs", "native_value", "obs", "value", "tval", "z", "yoy", "norm5", "first_seen")})
full = {k: v for k, v in new.items()}
_, _, Lb, Db = econ({**full, **({} if "us_retail" in full or "us_retail_nom" in full else {})}, OUT + "/b", NOW, copy.deepcopy(RH)); diff_econ("참고: 전부 다시 받음", Lb, Db, L0, D0)

# ── 3) 같은 종가로 교차 비교 ──
asof, sess_all = ED.last_complete_session(ED.nyse_cal()); say("마지막으로 끝난 미국 거래일", asof.date(), "· 저장된 거래일", CX["asof"])
assert str(asof.date()) == CX["asof"]
kr = ED.kr_universe(REPO); tk = sorted(set(ED.price_universe()) | set(ED.GEO_PX) | {t for v in kr.values() for t in v})
px = OX.fetch_prices(tk, "2015-01-01", synthetic=False, sess=sess_all[(sess_all >= pd.Timestamp("2015-01-01")) & (sess_all <= asof)])
px = {t: d.loc[:asof] for t, d in px.items()}; C = ED.closes(px); say(f"가격 {len(px)}/{len(tk)}", "못 받음", [t for t in tk if t not in px])
SG = json.load(open(os.path.join(REPO, "signals.json"), encoding="utf-8")); bad, n = [], 0
for s in SG["stocks"]:
    t = s["ticker"]
    if ED.is_kr(t) or t not in C: continue
    c = C[t].dropna(); n += 1
    if str(c.index[-1].date()) != DAY or abs(c.iloc[-1] / s["price"] - 1) > 1e-3: bad.append((t, str(c.index[-1].date()), round(float(c.iloc[-1]), 2), s["price"]))
say(f"사이트 12-23 미국 종가 대조 {n}종목 · 어긋남 {len(bad)}", bad[:8])
tmp = OUT + "/_tmp"; os.makedirs(tmp, exist_ok=True); tech = ED.run_tech(REPO, C, asof, kr, tmp)
def cross(det, Z): return ED.run_cross(tech, OPT, det, C, asof, REPS, SITE, Z, KEYS, copy.deepcopy(RH), DAY)
c0, c1 = cross(D0, Z0), cross(Da, Za); R0, Rs = {r["key"]: r for r in c0["rows"]}, {r["key"]: r for r in CX["rows"]}
say("■ 교차 비교 재현: 저장본과 다른 칸", {x: [k for k in Rs if Rs[k].get(x) != R0[k].get(x)] for x in ("tech", "opt", "econ", "econ_score", "types", "acc_lab")})
for r in c1["rows"]:
    a = R0[r["key"]]; d = {x: (a.get(x), r.get(x)) for x in ("tech", "opt", "econ", "econ_score", "types", "acc_lab", "rel") if a.get(x) != r.get(x)}
    if d: print("  ", r["key"], d)
print("   유형 목록 변화", {k: (c0["lists"][k]["keys"], c1["lists"][k]["keys"]) for k in c0["lists"] if c0["lists"][k]["keys"] != c1["lists"][k]["keys"]})
v0, v1 = (ED.run_validation(C, tech, z, asof, len(ED.opt_history_files(REPO)), KEYS) for z in (Z0, Za))
def flat(o, p=""):
    if isinstance(o, dict):
        for k, v in o.items(): yield from flat(v, p + "/" + str(k))
    elif isinstance(o, list): yield p, json.dumps(o, ensure_ascii=False)[:200]
    else: yield p, o
sv = CX["validation"]
for nm, a, b in (("저장본 vs 재현", sv, v0), ("재현 vs EIA 보완", v0, v1)):
    x, y = dict(flat(a)), dict(flat(b)); d = [(k, x[k], y[k]) for k in x if k in y and x[k] != y[k]]; say(f"■ 검증표 {nm}: 다른 값 {len(d)}/{len(x)}", [t for t in d if "/n" not in t[0]][:10])
ED.collect_geo_daily = lambda *a, **k: (J(os.path.join(BT, "economic_history", "_daily.json"), {}), [], [])
g0, g1 = (ED.run_geo(REPO, OUT, C, asof, REPS, x, copy.deepcopy(RH), DAY, False) for x in ({}, A_))
G = ALT["geo"]
for nm, a, b in (("저장본 vs 재현", G, g0), ("재현 vs EIA 보완", g0, g1)):
    say(f"■ 지정학 {nm}", {k: ([r["key"] for r in a["lists"][k].get("rows", [])][:8], [r["key"] for r in b["lists"][k].get("rows", [])][:8]) for k in a["lists"] if [r["key"] for r in a["lists"][k].get("rows", [])] != [r["key"] for r in b["lists"][k].get("rows", [])]})
    x, y = dict(flat(a["validation"])), dict(flat(b["validation"])); print("   검증값 변화", [(k, x[k], y.get(k)) for k in x if x[k] != y.get(k)][:12])
say("나라별 위험", [(x["c"], x["last"], x["v"], x["avg10"], x["ly"]) for x in g1["state"].get("gpr_c", [])]); say("해협", [(x["name"], x["last"], x["n7"], x.get("ly7"), x.get("avg23")) for x in g1["state"].get("chokepoints", [])]); say("지정학 출처", g1["src"], "GPR", G["state"]["gpr"]["last"], "→", g1["state"]["gpr"]["last"], "월", G["state"]["gpr_m"], g1["state"].get("gpr_m"))

# ── 4) 화면 요약(econ-dash) — 핵심 예측 순위가 그대로인지 ──
def dash(tag, alt, cx):
    d = OUT + "/repo_" + tag; shutil.rmtree(d, ignore_errors=True); shutil.copytree(REPO, d, ignore=shutil.ignore_patterns(".git", "history", "intraday-*", "peak-*", "docs", "_site"))
    for nm, o in (("alternative_data", alt), ("cross_analysis", cx), ("econ_summary", ED.lite_summary(OPT, alt, cx))): ED.jsave(f"{d}/backtest/{nm}.json", o)
    r = subprocess.run([sys.executable, f"{d}/tools/econ-dash.py", "--repo", d], capture_output=True, text=True); print("  ", tag, r.returncode, r.stdout[-160:].strip(), r.stderr[-300:].strip())
    return J(f"{d}/backtest/econ_dash.json", {}), J(f"{d}/backtest/econ_models.json", {})
new_alt = copy.deepcopy(ALT); new_alt["us"] = {"lists": La, "detail": Da}
for k in EIA: new_alt["indicators"][k] = INDa[k]
new_cx = dict(c1, validation=CX["validation"], kr=CX["kr"], summary=CX.get("summary"))
(d0, m0), (d1, m1) = dash("now", ALT, CX), dash("new", new_alt, new_cx); live = f("econ_dash.json")
say("■ 대시보드: 저장본 재현", {k: d0.get(k) == live.get(k) for k in ("heat", "core", "sub")}, "· 보완 뒤 같음", {k: d0.get(k) == d1.get(k) for k in ("heat", "core", "sub")}, "모델표", m0.get("rows") == m1.get("rows") if "rows" in m0 else {k: m0[k] == m1.get(k) for k in m0})
h0, h1 = ({r["key"]: (i + 1, {k: (v or {}).get("c") for k, v in r["cells"].items()}) for i, r in enumerate(x["heat"]["us"]["rows"])} for x in (d0, d1))
print("   히트맵 변화", {k: (h0.get(k), h1.get(k)) for k in {**h0, **h1} if h0.get(k) != h1.get(k)})
for a, b in zip(d0["sub"], d1["sub"]):
    if a != b: print("   보조 순위 변화", a["id"], a["title"], [r["key"] for r in a["rows"]][:10], "→", [r["key"] for r in b["rows"]][:10])
for d in ("repo_now", "repo_new", "_tmp"): shutil.rmtree(f"{OUT}/{d}", ignore_errors=True)
ED.jsave(OUT + "/alt_new.json", new_alt); ED.jsave(OUT + "/cross_new.json", new_cx); ED.jsave(OUT + "/geo_new.json", g1); say("끝")
