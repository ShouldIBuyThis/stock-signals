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


if __name__ == "__main__":
    a = argparse.ArgumentParser(); a.add_argument("--data", required=True); main(a.parse_args().data)
