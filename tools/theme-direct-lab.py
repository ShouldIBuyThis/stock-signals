#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""지금 쓰는 테마 지표가 그 산업의 실제 제품 거래와 같이 움직였나(읽기 전용 · CI) — 사전 등록: docs/2026-12-27-theme-direct-prereg.md
  python tools/theme-direct-lab.py --data /tmp/td          # theme-direct.py가 받은 파일 + 지금 쓰는 지표
지표 수집·변환은 hc-env-lab.py / econ-score-lab2.py를 불러 쓴다(다시 짜지 않는다). 저장소에는 아무것도 쓰지 않는다.
"""
import argparse, importlib.util, json, os
import numpy as np
import pandas as pd

HERE = os.path.dirname(os.path.abspath(__file__))
_s = importlib.util.spec_from_file_location("hce", os.path.join(HERE, "hc-env-lab.py")); H = importlib.util.module_from_spec(_s); _s.loader.exec_module(H)
L2, ED, log = H.L2, H.ED, H.log
_t = importlib.util.spec_from_file_location("te", os.path.join(HERE, "theme-env.py")); TE = importlib.util.module_from_spec(_t); _t.loader.exec_module(TE)
CUT = pd.Timestamp("2019-01-01")
TRUTH = {  # 이름: (파일, [열쇠], 변환 y3|s12, 견줄 테마)
    "메모리": ("COMEXT", ["m854232"], "y3", ["hbm"]), "서버·그래픽카드": ("COMEXT", ["m847150", "m847180"], "y3", ["ai_semi", "ai_infra"]),
    "통신장비": ("COMEXT", ["m851762"], "y3", ["network"]), "광섬유": ("COMEXT", ["m854470"], "y3", ["optical"]), "반도체 장비": ("COMEXT", ["x848620"], "y3", ["semi_equip"]),
    "변압기·배전반": ("COMEXT", ["m850421", "m850422", "m850423", "m853720"], "y3", ["grid"]), "산업용 로봇": ("COMEXT", ["m847950", "m842870", "x847950", "x842870"], "y3", ["robotics"]),
    "리튬이온 배터리": ("COMEXT", ["m850760"], "y3", ["ess"]), "배터리 발전소": ("EIA860", ["Operating|batt"], "s12", ["ess"]), "태양광 발전소": ("EIA860", ["Operating|solar"], "s12", ["solar"]),
    "전력 판매액": ("ELEC", ["rev"], "y3", ["utilities", "grid"]), "전기차": ("COMEXT", ["m870380", "x870380"], "y3", ["autonomous"]), "농축 우라늄": ("COMEXT", ["m284420"], "s12", ["uranium", "smr", "nuclear"]),
    "국방부 계약": ("USA", ["dod"], "s12", ["defense"]), "우주 계약": ("USA", ["space"], "s12", ["space"]), "드론 계약": ("USA", ["uas"], "s12", ["drone"]), "보안 계약": ("USA", ["cyb"], "s12", ["cyber"])}


def elec(p):
    d = json.load(open(f"{p}/EIA861_MonthlyStates.json"))["rows"]; o = {}
    for r in d:
        try: y, m, v = int(float(r[0])), int(float(r[1])), float(r[-4])                    # 마지막 네 칸 = 전체(수입 천달러·판매량·고객 수·단가)
        except (TypeError, ValueError): continue
        k = f"{y}-{m:02d}-01"; o[k] = o.get(k, 0) + v
    return {"rev": o}


def truth(p):
    F, now = {}, pd.Timestamp.now(); this = pd.Timestamp(now.year, now.month, 1)
    for nm, (f, ks, tf, _) in TRUTH.items():
        if f not in F: F[f] = elec(p) if f == "ELEC" else json.load(open(f"{p}/{f}.json"))
        s = None
        for k in ks:
            v = F[f].get(k)
            if v: s = H.ser(v) if s is None else s.add(H.ser(v), fill_value=0)
        if s is None: log("  직접 자료 없음", nm); continue
        s = s[s.index < (pd.Timestamp(now - pd.Timedelta(days=95)).normalize().replace(day=1) if f == "USA" else this)]
        s = s.asfreq("MS"); s = s.fillna(0) if tf == "s12" else s
        a = s.rolling(12).sum() if tf == "s12" else s.rolling(3).mean()
        F.setdefault("_o", {})[nm] = ((a / a.shift(12) - 1) * 100).replace([np.inf, -np.inf], np.nan).dropna()
    return F["_o"]


def monthly(t, q):
    if not q: return t
    ix = pd.date_range(t.index[0] - pd.DateOffset(months=2), t.index[-1], freq="MS"); return t.reindex(ix).bfill(limit=2)          # 분기 값은 그 분기 석 달에 같은 값


def rho(j): return float(j.iloc[:, 0].rank().corr(j.iloc[:, 1].rank())) if len(j) > 11 else np.nan


def ci(j, reps=600, L=12):
    if len(j) < 48: return None
    r, n, o = np.random.default_rng(5), len(j), []
    for _ in range(reps):
        i = np.concatenate([np.arange(a, a + L) % n for a in r.integers(0, n, n // L + 1)])[:n]; o.append(rho(j.iloc[i]))
    return [round(float(x), 2) for x in np.nanpercentile(o, [5, 95])]


def grade(a, b, na, nb):
    if min(na, nb) < 48: return "보류(표본 부족)"
    return "쓸 만함" if min(a, b) >= .30 else "약함" if min(a, b) >= .15 else "맞지 않음"


def main(p):
    H.newdata = lambda _p: ({}, None)
    asof, keys, C, T, Z, MT, S, TF, _ = H.gather(p); Y = truth(p); R, n = [], 0
    for nm, y in Y.items():
        log(f"\n■ {nm} {y.index[0]:%Y-%m}~{y.index[-1]:%Y-%m} · 전년 대비 1년 전/반년 전/최근 {[round(float(y.iloc[-k]), 1) for k in (13, 7, 1)]} · 5년 가운데 {y.iloc[-60:].median():.1f} · 앞뒤 개월 {(y.index < CUT).sum()}/{(y.index >= CUT).sum()}")
        for th in TRUTH[nm][3]:
            for it in TE.MAP[th].split():
                neg, i = it[0] == "-", it.lstrip("-")
                if i not in T: log(f"   {th} {i} 과거 값 없음"); continue
                x = monthly(T[i], MT[i][2] is not None and TF[i] in (L2.Q4, L2.D4)) * (-1 if neg else 1)
                j = pd.concat([x, y], axis=1).dropna(); a, b = j[j.index < CUT], j[j.index >= CUT]; ra, rb = rho(a), rho(b); g = grade(ra, rb, len(a), len(b)); n += 1
                ll = {k: round(rho(pd.concat([x.shift(k), y], axis=1).dropna()[lambda d: d.index >= CUT]), 2) for k in (-6, -3, 3, 6)}
                log(f"   {th:<10} {i:<13} {(TE.N.get(i) or TE.U.get(i))[0][:22]:<22} 앞 {ra:+.2f}({len(a)}) 뒤 {rb:+.2f}({len(b)}) 뒤 90% {ci(b)} → {g} · 지표가 6·3개월 늦음/3·6개월 앞섬 {list(ll.values())}")
                R.append([nm, th, i, None if ra != ra else round(ra, 2), len(a), None if rb != rb else round(rb, 2), len(b), g])
            st = []
            for m in y.index:
                d = m + pd.offsets.MonthEnd(2); q = H.judge(TE.MAP[th], H.avail([i.lstrip("-") for i in TE.MAP[th].split()], d, T, Z, MT), MT)
                st.append((m, q["A"]))
            s = pd.DataFrame({"st": [v for _, v in st], "y": y.values}, index=y.index); b = s[s.index >= CUT]
            log(f"   {th} 판정 상태별 실제 증가율(뒤) {({str(k): [round(float(v.median()), 1), len(v)] for k, v in b.groupby('st').y} if len(b) else {})}")
    log(f"\n짝 {n}개 · " + json.dumps(R, ensure_ascii=False))



# ── 2차: 1차에서 시험 못 한 대체 지표 — 사전 등록 docs/2026-12-27-theme-direct2-prereg.md ──────────────
TWO = {  # 테마: (시험할 지표, 견줄 자료 = 지금 쓰는 지표 이름 또는 EU 무역 열쇠)
    "datacenter": ("us_ip_power h_host", "q_host"), "bigtech": ("q_ad us_ip_comp us_emp_csd", "q_soft"), "software": ("q_itsvc x_ip_itequip us_emp_csd", "q_soft"),
    "fintech": ("us_ret_nonstore x_revolving f_carddel f_cardco", "q_pay"), "biotech": ("m_vs_pharma us_ip_pharma q_rnd h_pharma", "@m300215 x300215"), "obesity": ("us_ip_pharma", "@m300439 x300439"),
    "critical_min": ("us_ip_copper", "@m283691 m282520"), "copper": ("m_no_anm m_no_eleq h_metal", "@m740311"), "gold": ("h_metal", "x_px_gold"), "silver": ("h_metal", "x_px_silver"),
    "homebuilder": ("us_emp_resbuild m_vs_cms", "us_newsales"), "reit": ("x_cre h_re", "q_lease"), "financials": ("us_emp_fin", "x_loans"), "discretionary": ("us_ip_autos x_revolving", "us_retail"),
    "oil": ("m_no_og us_emp_oilgas", "us_wti"), "industrials": ("us_c30_mfg us_ip_total us_jolts_mfg", "m_no_nxa")}


def merge(g):
    """한 지표에 견줄 자료가 여럿일 때: 하나라도 쓸 만함 → 약함 → 모두 맞지 않음 → 나머지는 보류."""
    return next((k for k in ("쓸 만함", "약함") if k in g), "맞지 않음" if g and set(g) == {"맞지 않음"} else "보류")


def keepline(line, cls, G, hold):
    ok = {"쓸 만함", "약함"} | ({"보류"} if hold else set())
    return " ".join(it for it in line.split() if cls.get(it.lstrip("-")) != "P" or G.get(it.lstrip("-"), "보류") in ok)


def two(p):
    H.newdata = lambda _p: ({}, None)
    asof, keys, C, T, Z, MT, S, TF, _ = H.gather(p); E = json.load(open(f"{p}/COMEXT.json")); this = pd.Timestamp.now().normalize().replace(day=1); R = []
    q = lambda i: MT[i][2] is not None and TF[i] in (L2.Q4, L2.D4)
    for th, (ids, tr) in TWO.items():
        if tr[0] == "@":
            s = None
            for k in tr[1:].split(): v = H.ser(E.get(k) or {"2010-01-01": np.nan}); s = v if s is None else s.add(v, fill_value=0)
            s = s[s.index < this].asfreq("MS").rolling(3).mean(); y = ((s / s.shift(12) - 1) * 100).replace([np.inf, -np.inf], np.nan).dropna()
        elif tr in T: y = monthly(T[tr], q(tr)).dropna()
        else: log(th, tr, "견줄 자료 없음"); continue
        if not len(y): log(th, tr, "견줄 자료가 비었음"); continue
        log(f"\n■ {th} ← {tr} {y.index[0]:%Y-%m}~{y.index[-1]:%Y-%m} · 최근 {y.iloc[-1]:+.1f} · 5년 가운데 {y.iloc[-60:].median():+.1f}")
        L = {i.lstrip("-"): i[0] == "-" for i in TE.MAP[th].split()}
        for i in ids.split():
            if i not in T: log("   과거 값 없음", i); R.append([th, i, tr, None, 0, None, 0, "보류(표본 부족)"]); continue
            j = pd.concat([monthly(T[i], q(i)) * (-1 if L[i] else 1), y], axis=1).dropna(); a, b = j[j.index < CUT], j[j.index >= CUT]; ra, rb = rho(a), rho(b); g = grade(ra, rb, len(a), len(b))
            log(f"   {i:<15} 앞 {ra:+.2f}({len(a)}) 뒤 {rb:+.2f}({len(b)}) 뒤 90% {ci(b)} → {g}"); R.append([th, i, tr, None if ra != ra else round(ra, 2), len(a), None if rb != rb else round(rb, 2), len(b), g])
    one = json.load(open(os.path.join(HERE, "theme-direct-rel1.json"))); G = {k: [g.split("(")[0] for g in v] for k, v in one["r1"].items()}
    for r in R: G.setdefault(f"{r[0]}|{r[1]}", []).append(r[7].split("(")[0])
    G = {k: merge(v) for k, v in G.items()}; d = pd.Timestamp.now().normalize(); now = json.load(open(os.path.join(HERE, "..", "backtest", "theme_env.json")))["th"]; W, n = [], {}
    for th, line in TE.MAP.items():
        cls = one["cls"].get(th, {}); g = {i: G.get(f"{th}|{i}", "보류") for i, c in cls.items() if c == "P"}
        for v in g.values(): n[v] = n.get(v, 0) + 1
        f = lambda l: H.judge(l, H.avail([i.lstrip("-") for i in l.split()], d, T, Z, MT), MT)["A"] if l else "na"
        a, b = keepline(line, cls, g, True), keepline(line, cls, g, False)
        W.append([th, now.get(th, {}).get("st"), f(line), f(a), f(b), len(line.split()), len(a.split()), len(b.split()), sum(c == "D" for c in cls.values())])
    log("\n대체 지표 묶음", n, "\n[테마, 화면 판정, 다시 계산, 맞지 않음만 뺌, 보류도 뺌, 지표 수, 남은 수, 남은 수, 직접]"); [log("  ", w) for w in W]
    log("화면과 다시 계산이 다른 테마(0이어야 정상)", [w[0] for w in W if w[1] and w[1] != w[2]])
    log("JSON2 " + json.dumps({"R": R, "W": W, "G": G}, ensure_ascii=False, separators=(",", ":")))


def selftest():
    assert merge(["맞지 않음", "약함"]) == "약함" and merge(["맞지 않음", "보류"]) == "보류" and merge(["맞지 않음"]) == "맞지 않음" and merge([]) == "보류" and merge(["약함", "쓸 만함"]) == "쓸 만함"
    assert keepline("a -b c d", {"a": "D", "b": "P", "c": "P", "d": "P"}, {"b": "약함", "c": "맞지 않음"}, True) == "a -b d" and keepline("a -b c d", {"a": "D", "b": "P", "c": "P", "d": "P"}, {"b": "약함", "c": "맞지 않음"}, False) == "a -b"
    for th, (ids, tr) in TWO.items():
        M = [i.lstrip("-") for i in TE.MAP[th].split()]; assert all(i in M for i in ids.split()), th; assert tr[0] == "@" or tr in M, (th, tr)
    assert sum(len(v[0].split()) for v in TWO.values()) == 35; print("자체 시험 통과")


# ── 3차: 새 직접 자료와 지금 쓰는 간접 지표 — 사전 등록 docs/2026-12-27-theme-direct3-prereg.md ──────────────
THREE = {"eu_mem_kr": ("y3", ["hbm"]), "nl_seq": ("y3", ["semi_equip"]), "eu_acc": ("y3", ["ai_infra", "ai_semi"]), "eu_fibp": ("y3", ["optical"]), "eu_fibr": ("y3", ["optical"]), "eu_trfp": ("y3", ["grid"]), "eu_hv": ("y3", ["grid"]),
         "eu_fuel": ("s12", ["nuclear", "smr", "uranium"]), "eu_lift": ("y3", ["robotics"]), "eu_lidar": ("y3", ["autonomous"]), "us_cyb2": ("s12", ["cyber"]), "nsf_qnt": ("q", []), "bls_bio": ("y3", ["biotech"]), "ctg_p1": ("q", ["biotech"]),
         "ie_pep": ("s12", ["obesity"]), "dk_glp": ("s12", ["obesity"]), "dk_php": ("y3", ["obesity"]), "eu_medp": ("y3", ["healthcare"])}


def three(p):
    H.newdata = lambda _p: ({}, None)
    asof, keys, C, T, Z, MT, S, TF, _ = H.gather(p); D = json.load(open(f"{p}/THIRD.json")); now = pd.Timestamp.now().normalize(); this = now.replace(day=1); R, V = [], []
    cls = json.load(open(os.path.join(HERE, "theme-direct-rel1.json")))["cls"]
    for i, (tf, ths) in THREE.items():
        if not D.get(i): log(f"\n■ {i} 자료 없음"); V.append([i, None]); continue
        s = H.ser(D[i]); s = s[s.index < ((now - pd.Timedelta(days=95)).replace(day=1) if i == "us_cyb2" else this)]
        if tf == "q": y = (s / s.shift(4) - 1) * 100
        else:
            s = s.asfreq("MS"); a = s.rolling(12).sum() if tf == "s12" else s.rolling(3).mean(); y = (a / a.shift(12) - 1) * 100
        y = y.replace([np.inf, -np.inf], np.nan).dropna()
        if not len(y): log(f"\n■ {i} 셀 수 있는 달 없음"); V.append([i, None]); continue
        w = y.iloc[-(20 if tf == "q" else 60):]; V.append([i, f"{y.index[0]:%Y-%m}", f"{y.index[-1]:%Y-%m}", round(float(y.iloc[-1]), 1), round(float(w.median()), 1), len(w)])
        log(f"\n■ {i} {V[-1][1:]} · 1년 전/반년 전 {[round(float(y.iloc[-k]), 1) for k in ((5, 3) if tf == 'q' else (13, 7)) if len(y) >= k]}")
        if tf == "q": y = monthly(y, True)
        for th in ths:
            for it in TE.MAP[th].split():
                k = it.lstrip("-")
                if cls.get(th, {}).get(k) != "P" or k not in T: continue
                x = monthly(T[k], MT[k][2] is not None and TF[k] in (L2.Q4, L2.D4)) * (-1 if it[0] == "-" else 1)
                j = pd.concat([x, y], axis=1).dropna(); a, b = j[j.index < CUT], j[j.index >= CUT]; ra, rb = rho(a), rho(b); g = grade(ra, rb, len(a), len(b))
                log(f"   {th:<10} {k:<13} {(TE.N.get(k) or TE.U.get(k))[0][:22]:<22} 앞 {ra:+.2f}({len(a)}) 뒤 {rb:+.2f}({len(b)}) 뒤 90% {ci(b)} → {g}")
                R.append([i, th, k, None if ra != ra else round(ra, 2), len(a), None if rb != rb else round(rb, 2), len(b), g])
    n = {}
    for r in R: n[r[7]] = n.get(r[7], 0) + 1
    log(f"\n짝 {len(R)}개 {n}"); log("JSON3 " + json.dumps({"R": R, "V": V}, ensure_ascii=False, separators=(",", ":")))


if __name__ == "__main__":
    a = argparse.ArgumentParser(); a.add_argument("--data"); a.add_argument("--two", action="store_true"); a.add_argument("--three", action="store_true"); a.add_argument("--selftest", action="store_true"); a = a.parse_args()
    if a.selftest: selftest()
    else: (three if a.three else two if a.two else main)(a.data)
