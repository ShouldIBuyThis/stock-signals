#!/usr/bin/env python3
"""금융 펀더멘털 공식 자료 — 계획서·시안에 쓸 분기 시계열만 작게 받는다(연구용 · 사이트·원장·커밋과 무관).

확인이 끝난 공식 자료만 부른다(tools/fin-source-probe.py 결과):
  FDIC BankFind  은행 전체 합계(분기)        — 키 없음
  Census QSS     금융업 분기 매출             — 키 없음
  OCC            은행 트레이딩 수익 분기 보고 — 키 없음
막히면 그대로 적고 끝낸다. 값이 없으면 비워 두고 채우지 않는다.

사용: python tools/fin-source-collect.py /tmp/lab-data
"""
import csv, importlib.util, io, json, os, re, sys, zipfile

_s = importlib.util.spec_from_file_location("probe", os.path.join(os.path.dirname(os.path.abspath(__file__)), "fin-source-probe.py"))


def _probe():
    # probe 도구의 요청 규칙(robots 확인 · 일반 이름 · 다시 두드리지 않기)을 그대로 쓴다.
    argv, sys.argv = sys.argv, ["fin-source-probe.py", "0"]
    try:
        m = importlib.util.module_from_spec(_s); _s.loader.exec_module(m); return m
    finally:
        sys.argv = argv


def fdic(P, out):
    api = "https://api.fdic.gov/banks/financials"
    y = P.get("https://api.fdic.gov/banks/docs/risview_properties.yaml"); names = set(re.findall(r"^\s+([A-Z][A-Z0-9]+):\s*$", y.text, re.M)) if y is not None and y.ok else set()
    # 손익은 그해 누계다. 누계끼리 빼면 그 사이 합병된 은행의 이익이 사라지므로 FDIC의 분기 전용 항목(…Q)을 쓴다.
    want = ["ASSET", "EQTOT", "ERNAST", "NCLNLS", "LNLSGR", "LNCRCD", "RBCT1C", "RWAJT", "NETINCQ", "NIMQ", "NONIIQ", "NONIXQ", "ELNATQ", "NTLNLSQ", "NTCRCDQ", "IGLTRDQ"]
    print("  분기 항목 없음:", [w for w in want if w not in names]); want = [w for w in want if w in names]
    tot = next((w for w in ("RBC", "RBCT", "RBCTOT") if w in names), None)      # 총자본(BIS 총자본비율의 분자)
    r = P.get(api, params={"filters": "REPDTE:20260930", "fields": "NAME,ASSET,RBCRWAJ,RWAJT" + ("," + tot if tot else ""), "sort_by": "ASSET", "sort_order": "DESC", "limit": "3"})
    for d in (r.json().get("data", []) if r is not None and r.ok else []):
        d = d["data"]; print("  총자본 대조", tot, d.get("NAME"), "신고", d.get("RBCRWAJ"), "계산", round(d[tot] / d["RWAJT"] * 100, 3) if tot and d.get(tot) else None)
    # SPECGRP 3 = FDIC가 '카드 전문'으로 분류한 은행
    for tag, flt in (("all", ""), ("card", "SPECGRP:3 AND ")):
        rows = {}
        for i in range(0, len(want), 9):
            r = P.get(api, params={"filters": flt + "REPDTE:[19921231 TO 20261231]", "agg_by": "REPDTE", "agg_sum_fields": ",".join(want[i:i + 9]), "agg_limit": "400", "limit": "0"})
            if r is None or r.status_code != 200: print("  FDIC 합계 실패", tag, r is not None and r.text[:200]); continue
            for d in r.json().get("data", []): d = d.get("data", d); rows.setdefault(str(d.get("REPDTE")), {}).update(d)
        # 간편 자본규제(CBLR)를 고른 소형 은행은 위험가중자산을 신고하지 않는다. 분자만 섞이지 않게 분모를 신고한 은행만 따로 합한다.
        r = P.get(api, params={"filters": flt + "RWAJT:[1 TO *] AND REPDTE:[20150331 TO 20261231]", "agg_by": "REPDTE", "agg_sum_fields": "RBCT1C,RWAJT" + ("," + tot if tot else ""), "agg_limit": "400", "limit": "0"})
        for d in (r.json().get("data", []) if r is not None and r.ok else []):
            d = d.get("data", d); rows[str(d["REPDTE"])].update(c1=d["sum_RBCT1C"], rw=d["sum_RWAJT"], c1n=d["count"], tc=d.get("sum_" + tot) if tot else None)
        ks = sorted(rows); print("  FDIC", tag, len(ks), ks[:1], ks[-1:])
        json.dump([rows[k] for k in ks], open(os.path.join(out, f"fdic_{tag}.json"), "w"))


def census(P, out):
    r = P.get("https://www.census.gov/econ_getzippedfile/?programCode=QSS")
    if r is None or r.status_code != 200: return
    z = zipfile.ZipFile(io.BytesIO(r.content)); t = z.read("QSS-mf.csv").decode("utf-8", "replace").splitlines()
    # 앞부분은 이름표(CATEGORIES·DATA TYPES·TIME PERIODS…), 'DATA' 다음이 자료다.
    heads = [(i, l) for i, l in enumerate(t) if re.fullmatch(r'"?[A-Z][A-Z /-]+"?,*', l)]; print("  QSS 구역", heads)
    cut = next(i for i, l in heads if l.strip('",') == "DATA")
    with open(os.path.join(out, "qss_head.csv"), "w") as f: f.write("\n".join(t[:cut + 2]))
    hdr = next(csv.reader([t[cut + 1]])); print("  QSS 열", hdr)
    cats = {}
    for l in t[:cut]:
        c = next(csv.reader([l]), [])
        if len(c) >= 3 and c[0].isdigit() and re.match(r"5[24]", c[1]): cats[c[0]] = c[2]
    ci = hdr.index("cat_idx"); keep = [l for l in t[cut + 2:] if l and next(csv.reader([l]))[ci] in cats and cats[next(csv.reader([l]))[ci]].startswith("52")]
    with open(os.path.join(out, "qss_fin.csv"), "w") as f: f.write("\n".join([",".join(hdr)] + keep))
    print("  QSS 금융 줄", len(keep), "끝", keep[-1:] )


def occ(P, out):
    base = "https://www.occ.gov/publications-and-resources/publications/quarterly-report-on-bank-trading-and-derivatives-activities/"
    r = P.get(base)
    if r is None or r.status_code != 200: return
    m = re.findall(r'href="([^"]+/files/dq\d+\.xml)"', r.text); print("  OCC XML", m[:3])
    if not m: return
    x = P.get("https://www.occ.gov" + m[0] if m[0].startswith("/") else m[0])
    if x is None or x.status_code != 200: return
    open(os.path.join(out, "occ_latest.xml"), "wb").write(x.content)
    names = re.findall(r'ss:Name="([^"]+)"', x.text)[:60]; print("  OCC 표", names)


def main():
    out = sys.argv[1] if len(sys.argv) > 1 else "/tmp/lab-data"; os.makedirs(out, exist_ok=True); P = _probe()
    for n, f in (("FDIC", fdic), ("Census QSS", census), ("OCC", occ)):
        print("==", n)
        try: f(P, out)
        except Exception as e: print("  실패", type(e).__name__, str(e)[:200])
    for f in sorted(os.listdir(out)): print(f, os.path.getsize(os.path.join(out, f)))


if __name__ == "__main__":
    main()
