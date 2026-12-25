#!/usr/bin/env python3
"""금융 펀더멘털 공식 자료 → 분기 지표 요약(연구·시안용 · 읽기 전용). tools/fin-source-collect.py가 받은 폴더를 읽어 로그로만 찍는다.

FDIC의 분기 전용 손익(…Q)을 연율(×4)로 만들고, 분모는 앞뒤 분기 말 평균을 쓴다.
값이 없으면 null로 두고 채우지 않는다.
사용: python tools/fin-source-summary.py /tmp/lab-data
"""
import csv, json, os, sys


def ratios(rows):
    D = {d["REPDTE"]: d for d in rows}; ks = sorted(D)
    g = lambda k, f: D[k].get("sum_" + f)

    def avg(k, f):
        i = ks.index(k); a, b = g(k, f), g(ks[i - 1], f) if i else None
        return None if a is None or b is None else (a + b) / 2
    div = lambda a, b, m: None if a is None or not b else round(a / b * m, 3)
    out = []
    for k in ks:
        nim, non, ni = g(k, "NIMQ"), g(k, "NONIIQ"), g(k, "NETINCQ")
        out.append([k[:4] + "Q" + str(int(k[4:6]) // 3), D[k]["count"], div(ni, avg(k, "EQTOT"), 400), div(ni, avg(k, "ASSET"), 400), div(nim, avg(k, "ERNAST"), 400),
                    div(g(k, "NONIXQ"), None if nim is None or non is None else nim + non, 100), div(g(k, "NCLNLS"), g(k, "LNLSGR"), 100), div(g(k, "NTLNLSQ"), avg(k, "LNLSGR"), 400),
                    div(D[k].get("c1"), D[k].get("rw"), 100), div(g(k, "NTCRCDQ"), avg(k, "LNCRCD"), 400), div(g(k, "IGLTRDQ"), 1e6, 1), div(g(k, "LNCRCD"), 1e6, 1), div(D[k].get("tc"), D[k].get("rw"), 100)])
    return out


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
    for t in ("all", "card"):
        for r in ratios(json.load(open(os.path.join(d, f"fdic_{t}.json")))): print(t.upper(), json.dumps(r))
    qss(d)


if __name__ == "__main__":
    main()
