#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""테마별 실물경제 점수 개편 2차 연구(읽기 전용) — 사전 등록: docs/2026-12-26-econ-score-v2-prereg.md

  · 운영 산식(tools/econ-daily.py)은 불러서 쓰기만 한다. 저장소에는 아무것도 쓰지 않고 로그로만 남긴다.
  python tools/econ-score-lab2.py --probe      # 자료가 언제부터 있는지만 확인(점수·수익률 계산 없음)
"""
import argparse, csv, importlib.util, io, os, re, sys, zipfile
import pandas as pd

HERE = os.path.dirname(os.path.abspath(__file__))


def load(name, fn):
    s = importlib.util.spec_from_file_location(name, os.path.join(HERE, fn))
    m = importlib.util.module_from_spec(s)
    s.loader.exec_module(m)
    return m


sys.path.insert(0, HERE)
L1 = load("lab1", "econ-score-lab.py")
FI = load("fin_industry", "fin-industry.py")
ED, ES, OX, log = L1.ED, L1.ES, L1.OX, L1.log
MONS = {m: i for i, m in enumerate("Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec".split(), 1)}


def census_zip(code):
    """인구조사국 경제지표 압축 파일(QSS·M3 같은 형식). (이름표, {(항목, 자료종류, 계절조정): Series})"""
    z = zipfile.ZipFile(io.BytesIO(FI.http(f"https://www.census.gov/econ_getzippedfile/?programCode={code}", timeout=180)))
    fn = next(n for n in z.namelist() if n.lower().endswith(".csv"))
    sec, T, rows, hdr = "", {}, [], None
    for r in csv.reader(z.read(fn).decode("utf-8", "replace").splitlines()):
        if sec == "DATA":
            if hdr is None:
                hdr = r
            elif len(r) == len(hdr):
                rows.append(r)
        elif len([x for x in r if x]) == 1 and re.fullmatch(r"[A-Z][A-Z /-]+", r[0]):
            sec = r[0]
            T[sec] = []
        elif r and sec:
            T[sec].append(r)
    ix = {h: i for i, h in enumerate(hdr)}
    cat = {r[0]: (r[1], r[2]) for r in T["CATEGORIES"] if len(r) > 2 and r[0].isdigit()}
    typ = {r[0]: (r[1], r[2]) for r in T["DATA TYPES"] if len(r) > 2 and r[0].isdigit()}
    per = {}
    for r in T["TIME PERIODS"]:
        if len(r) > 1 and r[0].isdigit():
            q, m = re.fullmatch(r"Q([1-4])\D?(\d{4})", r[1]), re.fullmatch(r"([A-Z][a-z]{2})\D?(\d{4})", r[1])
            per[r[0]] = pd.Timestamp(int(q[2]), int(q[1]) * 3, 1) if q else pd.Timestamp(int(m[2]), MONS[m[1]], 1) if m else None
    out = {}
    for r in rows:
        if ("et_idx" in ix and r[ix["et_idx"]] != "0") or r[ix["cat_idx"]] not in cat or r[ix["dt_idx"]] not in typ:
            continue
        v = r[ix["val"]].replace(",", "")
        d = per.get(r[ix["per_idx"]])
        if d is not None and re.fullmatch(r"-?\d+(\.\d+)?", v):
            out.setdefault((cat[r[ix["cat_idx"]]][0], typ[r[ix["dt_idx"]]][0], r[ix["is_adj"]]), {})[d] = float(v)
    return cat, typ, {k: pd.Series(v).sort_index() for k, v in out.items()}


BLS_TRY = {"CES5552400001": "보험 고용", "CES5552300001": "증권 고용", "CES5552200001": "신용중개 고용", "CES5051320001": "소프트웨어 출판 고용", "CES5051800001": "데이터 처리·호스팅 고용",
           "CES3133300001": "기계 제조 고용", "CES3133410001": "컴퓨터 제조 고용", "CES3133420001": "통신장비 제조 고용", "CES3133500001": "전기장비 제조 고용", "CES3232540001": "의약품 제조 고용",
           "CES1021220001": "금속 광산 고용", "CES5553100001": "부동산 고용", "CUSR0000SETE": "자동차보험료(CPI)", "CUSR0000SEHA": "월세(CPI)", "CES3133440001": "반도체 고용", "CES5552000001": "금융·보험 고용"}
BLS_PPI = {"PCU334413334413": "반도체 생산자물가", "PCU334111334111": "컴퓨터 생산자물가", "PCU335311335311": "변압기 생산자물가", "PCU335911335911": "축전지 생산자물가", "PCU333242333242": "반도체 장비 생산자물가",
           "PCU334112334112": "저장장치 생산자물가", "PCU518210518210": "데이터 처리 생산자물가", "PCU524126524126": "손해보험 생산자물가", "PCU522110522110": "은행 생산자물가", "PCU5231--5231--": "증권 생산자물가",
           "PCU3254--3254--": "의약품 생산자물가", "PCU2211--2211--": "전력 생산자물가", "PCU334210334210": "전화장비 생산자물가", "PCU3364--3364--": "항공우주 생산자물가", "PCU531120531120": "상업용 건물 임대 물가"}
FUNDS = "FSELX FSPTX FSCSX FDCPX FSDCX FSTCX FBIOX FSPHX FSAGX FSUTX FSENX FSNGX FSESX FSDAX FSHOX FRESX FDFAX FSCPX FSRPX FSAVX FCYIX FSDPX FSRBX FSPCX FSLBX FIDSX FSVLX FSRFX FSMEX FSCHX NAESX VGSIX VGHCX VGENX VGPMX SPY XLF XLK XLE XLV XLI XLP XLY XLU XLB IWM SMH IBB ^SOX ^BKX ^XAU ^NBI ^RUT ^XBD ^OSX ^IXF ^HGX".split()


def rng(s):
    s = s.dropna()
    return f"{s.index[0]:%Y-%m}~{s.index[-1]:%Y-%m} {len(s)}" if len(s) else "없음"


def probe(only=""):
    for code in (only.split(",") if only else ("QSS", "M3")):
        try:
            cat, typ, S = census_zip(code)
            log(f"== {code} 자료종류", [v for v in typ.values()], "계열", len(S))
            for c, n in cat.values():
                g = {}
                for (cc, t, a), s in S.items():
                    if cc == c:
                        g[f"{t}{a}"] = f"{s.index[0]:%y%m}-{s.index[-1]:%y%m}"
                keep = {k: v for k, v in g.items() if k[:-1] in ("QREV", "NO", "VS", "UO", "TI")}
                if keep:
                    log("  ", code, c, "|", n[:70], "|", " ".join(f"{k}:{v}" for k, v in sorted(keep.items())))
        except Exception as e:
            log(code, "실패", type(e).__name__, str(e)[:200])
    if only:
        return
    for nm, ids in (("BLS", BLS_TRY), ("PPI", BLS_PPI)):
        got = {}
        for a, b in ((1990, 1999), (2000, 2009), (2017, 2026)):
            try:
                r, msg = ES.bls_v1(list(ids), a, b)
                for k, s in r.items():
                    got[k] = s.combine_first(got[k]) if k in got else s
            except Exception as e:
                log(nm, a, "실패", type(e).__name__, str(e)[:160])
        for k, n in ids.items():
            log("  ", nm, k, n, rng(got[k]) if k in got else "없음")
    for k in ("wti", "henry_hub", "crude_stocks", "crude_prod", "ng_storage"):
        try:
            log("  EIA", k, rng(ES.eia_series(k)))
        except Exception as e:
            log("  EIA", k, type(e).__name__)
    try:
        ser, _ = ES.census_c30()
        log("  건설지출", {k: rng(v) for k, v in ser.items()})
        r = ES.census_mrts(years=40)
        log("  소매", {k: rng(v) for k, v in r.items()})
        log("  모기지", rng(ES.freddie_pmms()))
        fed = FI.fed_series(FI.http(FI.FED, timeout=180))
        log("  연준 카드", {k: (min(v), max(v), len(v)) for k, v in fed.items()})
        for rel in L1.DDPS:
            log("  ", rel, {k: rng(v) for k, v in L1.ddp(rel, [c for r, c in L1.XSRC.values() if r == rel]).items()})
    except Exception as e:
        log("  실패", type(e).__name__, str(e)[:200])
    px = OX.fetch_prices(FUNDS, "1990-01-01")
    for t in FUNDS:                      # 가격은 시작일·개수만 적는다(값·수익률은 찍지 않는다)
        s = px[t]["Close"].dropna() if t in px else None
        log("  가격", t, f"{s.index[0].date()}~{s.index[-1].date()} {len(s)} · 1995~2004 {int(((s.index >= '1995') & (s.index < '2005')).sum())}일" if s is not None else "없음")


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--probe", nargs="?", const="", default=None, help="자료 시작일만 확인. 값을 주면 그 인구조사국 자료만(예: M3)")
    a = ap.parse_args()
    if a.probe is not None:
        probe(a.probe)
