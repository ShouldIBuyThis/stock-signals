#!/usr/bin/env python3
"""금융 펀더멘털 공식 자료 → 분기 지표 요약(연구·시안용 · 읽기 전용). tools/fin-source-collect.py가 받은 폴더를 읽어 로그로만 찍는다.

FDIC 손익은 그해 누계라서 앞 분기를 빼 분기 값으로 바꾼 뒤 연율(×4)로 만든다. 분모는 앞뒤 분기 말 평균.
값이 없으면 null로 두고 채우지 않는다.
사용: python tools/fin-source-summary.py /tmp/lab-data
"""
import csv, importlib.util, json, os, sys

PREV = {"0630": "0331", "0930": "0630", "1231": "0930"}


def ratios(rows):
    D = {d["REPDTE"]: d for d in rows}; ks = sorted(D)
    g = lambda k, f: D[k].get("sum_" + f) if k in D else None

    def q(k, f):
        v = g(k, f)
        if v is None or k[4:] == "0331": return v
        p = g(k[:4] + PREV[k[4:]], f); return None if p is None else v - p

    def avg(k, f):
        i = ks.index(k); a, b = g(k, f), g(ks[i - 1], f) if i else None
        return None if a is None or b is None else (a + b) / 2
    div = lambda a, b, m: None if a is None or not b else round(a / b * m, 3)
    out = []
    for k in ks:
        nim, non = q(k, "NIM"), q(k, "NONII")
        out.append([k[:4] + "Q" + str(int(k[4:6]) // 3), D[k]["count"], div(q(k, "NETINC"), avg(k, "EQTOT"), 400), div(q(k, "NETINC"), avg(k, "ASSET"), 400), div(nim, avg(k, "ERNAST"), 400),
                    div(q(k, "NONIX"), None if nim is None or non is None else nim + non, 100), div(g(k, "NCLNLS"), g(k, "LNLSGR"), 100), div(q(k, "NTLNLS"), avg(k, "LNLSGR"), 400),
                    div(g(k, "RBCT1C"), g(k, "RWAJT"), 100), div(q(k, "NTCRCD"), avg(k, "LNCRCD"), 400), div(q(k, "IGLTRAD"), 1e6, 1), div(g(k, "LNCRCD"), 1e6, 1)])
    return out


def card_banks(here):
    # FDIC가 '카드 전문'으로 분류한 은행(SPECGRP 3)만의 합계
    s = importlib.util.spec_from_file_location("probe", os.path.join(here, "fin-source-probe.py")); P = importlib.util.module_from_spec(s); s.loader.exec_module(P); rows = {}
    for part in (["ASSET", "EQTOT", "NETINC", "NIM", "NONII", "NONIX", "ERNAST", "LNLSGR", "NTLNLS"], ["NCLNLS", "RBCT1C", "RWAJT", "LNCRCD", "NTCRCD", "IGLTRAD"]):
        r = P.get("https://api.fdic.gov/banks/financials", params={"filters": "SPECGRP:3 AND REPDTE:[19921231 TO 20261231]", "agg_by": "REPDTE", "agg_sum_fields": ",".join(part), "agg_limit": "400", "limit": "0"})
        if r is None or r.status_code != 200: print("카드 전문은행 실패"); return []
        for d in r.json().get("data", []): d = d.get("data", d); rows.setdefault(str(d["REPDTE"]), {}).update(d)
    return ratios([rows[k] for k in sorted(rows)])


def qss(d):
    H = [next(csv.reader([l]), []) for l in open(os.path.join(d, "qss_head.csv"), encoding="utf-8")]; sec, T = "", {}
    for r in H:
        if len(r) == 1 and r[0].isupper(): sec = r[0]; T[sec] = []
        elif r and sec: T[sec].append(r)
    for s in ("DATA TYPES", "TIME PERIODS", "NOTES", "DATA UPDATED ON"): print("QSS", s, T[s][:14] if s != "TIME PERIODS" else T[s][:2] + T[s][-2:])
    cat = {r[0]: r for r in T["CATEGORIES"] if r and r[0].isdigit()}; per = {r[0]: r[1] for r in T["TIME PERIODS"] if len(r) > 1 and r[0].isdigit()}; dt = {r[0]: r for r in T["DATA TYPES"] if r and r[0].isdigit()}
    S = {}
    for r in csv.DictReader(open(os.path.join(d, "qss_fin.csv"), encoding="utf-8")):
        if r["et_idx"] == "0": S.setdefault((r["cat_idx"], r["dt_idx"], r["is_adj"]), []).append((int(r["per_idx"]), r["val"]))
    for (c, t, a), L in sorted(S.items(), key=lambda x: (int(x[0][0]), x[0][1])):
        L.sort(); print("QSSROW", json.dumps({"c": cat[c][1], "n": cat[c][2], "t": dt[t][1], "adj": a, "from": per[str(L[0][0])], "to": per[str(L[-1][0])], "v": [v for _, v in L[-24:]]}, ensure_ascii=False))


def main():
    d = sys.argv[1]; print("열 분기·은행수·ROE·ROA·NIM·비용수익·부실채권·대손율·CET1·카드대손율·트레이딩($B)·카드대출($B)")
    for r in ratios(json.load(open(os.path.join(d, "fdic_agg.json")))): print("ALL", json.dumps(r))
    for r in card_banks(os.path.dirname(os.path.abspath(__file__))): print("CARD", json.dumps(r))
    qss(d)


if __name__ == "__main__":
    main()
