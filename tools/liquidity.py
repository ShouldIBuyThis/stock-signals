#!/usr/bin/env python3
"""미국 유동성 추적기 — 공식 자료 직접 수집 (2026-12-16 원호스트 허락 요청)

출처(모두 키 없이 받는다 · 재배포 조건은 2026-12-16 각 기관 약관 원문으로 확인):
  · 미 재무부 Fiscal Data API — Daily Treasury Statement(TGA 잔액·입출금·국채 거래)·국채 바이백
      "The data is offered free, without restriction, and available to copy, adapt, redistribute"
  · 연준 이사회 Data Download Program — H.4.1(총자산·TGA·역레포·지준)·H.6(M2)·H.8(은행 대출)
      "information on Board's website is in the public domain ... Please cite to the Board as the source"
  · 뉴욕 연은 Markets Data API — 익일물 역레포(ON RRP) 결과·SOFR
      기준금리(SOFR) 자료는 약관이 정한 고지 문구를 화면에 그대로 붙인다(LIQ_NOTICE).
산출: backtest/liquidity.json(화면용) · backtest/liquidity-dts-cache.json(재무부 일별 입출금 합계 — 다시 받는 수고를 줄이는 캐시)
시점 원칙: 모든 값은 '발표 뒤 처음 닫히는 뉴욕 거래일 종가'부터 쓴다(미래 자료 참조 금지 · LAGS 표).
원장 아님 · 사이트 판정(evaluate)·테마 점수·등급과 무관하다. 예측력은 따로 검증한다(tools/liquidity-research.py).
"""
import argparse, csv, html, io, json, math, os, re, sys, time
import datetime as dt
import numpy as np, pandas as pd
import requests
from pandas.tseries.holiday import USFederalHolidayCalendar

UA = {"User-Agent": "Mozilla/5.0"}
FD = "https://api.fiscaldata.treasury.gov/services/api/fiscal_service"
DDP = "https://www.federalreserve.gov/datadownload"
NYF = "https://markets.newyorkfed.org/api"
START = "2009-01-01"            # 장기 그래프·연구 시작(금융위기 이후 양적완화부터)
KS = [1, 5, 20, 60, 120]        # 변화 기간(거래일)
VERSION = "2026-12-16 v1"

# 연준 DDP 묶음 — 해시가 바뀌면 고르기 화면에서 이름표로 다시 찾는다
PKG = {
    "h41_t1": ("H41", "f52e72511be65e16f71d4f5858951312", r"Table 1 \["),
    "h41_t5": ("H41", "ccfdc0c8cb86be87af324da79a6f8826", r"Table 5 \["),
    "h6_m":   ("H6",  "798e2796917702a5f8423426ba7e6b42", r"M1, M2 and other Release Data, Monthly"),
    "h8_saw": ("H8",  "17951c643555bee48d63bb6957a4a92e", r"^All Commercial Banks, SA \(Weekly\)"),
}
FBD = pd.offsets.CustomBusinessDay(calendar=USFederalHolidayCalendar())   # 연방 영업일(재무부·연준 발표)

LAGS = [  # 화면 '발표 주기·반영 시점' 표 — 코드의 avail_* 함수와 같은 규칙
    {"key": "tga", "name": "TGA 잔액(재무부 일일 현금표 DTS)", "freq": "매 영업일", "pub": "다음 영업일 16:00 ET",
     "use": "발표 다음 거래일 종가부터(관측일 +2영업일)"},
    {"key": "onrrp", "name": "익일물 역레포(ON RRP) 잔액", "freq": "매 영업일", "pub": "당일 13:15~13:30 ET",
     "use": "당일 종가부터"},
    {"key": "walcl", "name": "연준 총자산·지준·TGA·역레포(H.4.1, 수요일 기준)", "freq": "주 1회", "pub": "목요일 16:30 ET",
     "use": "발표 다음 거래일 종가부터(보통 금요일)"},
    {"key": "sofr", "name": "SOFR(담보 익일물 금리)", "freq": "매 영업일", "pub": "다음 영업일 08:00 ET",
     "use": "발표일 종가부터"},
    {"key": "flows", "name": "정부 지출·세입·국채 발행·상환(DTS)", "freq": "매 영업일", "pub": "다음 영업일 16:00 ET",
     "use": "발표 다음 거래일 종가부터"},
    {"key": "buyback", "name": "국채 바이백(재무부)", "freq": "수시(주 1~3회)", "pub": "입찰 당일 오후",
     "use": "입찰 다음 거래일 종가부터"},
    {"key": "bank", "name": "은행 대출·신용(H.8, 수요일 기준)", "freq": "주 1회", "pub": "다음 주 금요일 16:15 ET",
     "use": "관측일 +13일 뒤 첫 거래일(보수적)"},
    {"key": "m2", "name": "M2 통화량(H.6, 월간)", "freq": "월 1회", "pub": "다음 달 넷째 주 화요일 무렵 13:00 ET",
     "use": "월말 +35일 뒤 첫 거래일(보수적)"},
]

LIQ_NOTICE = [
    "출처: 미 재무부 재정서비스국 Fiscal Data(Daily Treasury Statement·Treasury Securities Buybacks) — 제한 없이 재사용 가능한 공개 자료.",
    "출처: Board of Governors of the Federal Reserve System, H.4.1·H.6·H.8 (Data Download Program) — 공공 자료.",
    "© {year} Federal Reserve Bank of New York. Content from the New York Fed subject to the Terms of Use at newyorkfed.org.",
    "The SOFR is subject to the Terms of Use posted at newyorkfed.org. The New York Fed is not responsible for publication of the SOFR "
    "by this website (shouldibuythis.github.io), does not sanction or endorse any particular republication, and has no liability for your use.",
    "The Secured Overnight Financing Rate (SOFR) Data are calculated using data provided under a license granted to the New York Fed by "
    "DTCC Solutions LLC (\"Solutions\"), an affiliate of The Depository Trust & Clearing Corporation. Solutions, its affiliates, and third "
    "parties from which they obtained data have no liability for the content of this material.",
]

SES = requests.Session()
SES.headers.update(UA)

def log(*a):
    print(*a, file=sys.stderr, flush=True)

def get(url, params=None, tries=4, timeout=120):
    err = None
    for i in range(tries):
        try:
            r = SES.get(url, params=params, timeout=timeout)
            if r.status_code == 200 and r.content:
                return r
            err = f"HTTP {r.status_code}" + ("" if r.content else " (빈 응답)")
            if r.status_code in (401, 403, 404):
                break                                   # 접근 거부는 우회하지 않는다
        except Exception as e:
            err = str(e)[:160]
        time.sleep(4 * (i + 1))
    raise RuntimeError(f"{url.split('?')[0]} — {err}")

def num(x):
    if x is None:
        return None
    if isinstance(x, (int, float)):
        return float(x) if math.isfinite(float(x)) else None
    s = str(x).strip()
    if s in ("", "null", "ND", "NA", "n.a.", "--"):
        return None
    try:
        v = float(s.replace(",", ""))
        return v if math.isfinite(v) else None
    except ValueError:
        return None

# ───────────────────────── 재무부 Fiscal Data ─────────────────────────
def fd_rows(path, fields, flt, sort="record_date"):
    out, page = [], 1
    while True:
        j = get(FD + path, {"fields": ",".join(fields), "filter": flt, "sort": sort,
                            "page[size]": 10000, "page[number]": page}).json()
        out += j.get("data", [])
        tp = int((j.get("meta") or {}).get("total-pages") or 1)
        if page >= tp:
            return out
        page += 1

TGA_TYPES = ("Federal Reserve Account", "Treasury General Account (TGA)",
             "Treasury General Account (TGA) Closing Balance")
TGA_OPEN = ("Federal Reserve Account", "Treasury General Account (TGA)",
            "Treasury General Account (TGA) Opening Balance")

def dts_tga(start):
    """TGA 마감 잔액(십억 달러). DTS 계정 이름은 2021-10·2022-04 두 번 바뀌었다:
       ~2021-09 'Federal Reserve Account' → 2021-10 'Treasury General Account (TGA)' → 2022-04-18 '... Closing Balance'(값이 open_today_bal 열)."""
    rows = fd_rows("/v1/accounting/dts/operating_cash_balance",
                   ["record_date", "account_type", "close_today_bal", "open_today_bal"], f"record_date:gte:{start}")
    close, opn = {}, {}
    for r in rows:
        t, d = r.get("account_type") or "", r["record_date"]
        if t in TGA_TYPES:
            v = num(r.get("close_today_bal"))
            if v is None and t.endswith("Closing Balance"):
                v = num(r.get("open_today_bal"))
            if v is not None:
                close[d] = v / 1000.0
        if t in TGA_OPEN:
            v = num(r.get("open_today_bal"))
            if v is not None:
                opn[d] = v / 1000.0
    c = pd.Series(close, dtype=float)
    o = pd.Series(opn, dtype=float)
    c.index, o.index = pd.to_datetime(c.index), pd.to_datetime(o.index)
    return c.sort_index(), o.sort_index()

DTS_COLS = ["dep", "wd", "pd_iss", "pd_red", "dod", "tga_dep", "tga_wd", "b_iss", "b_red", "c_iss", "c_red"]

SKIPPED_TOTALS = {}
CACHE_VER = 2                                   # 2: 2022-04~2023 '소계' 행 제외(1은 이중 계산)

def dts_flows(start):
    """입출금 표를 날짜별로 더한다(백만 달러). 합계 행·계정 간 이체는 뺀다.
       dep/wd = 모든 계정 입·출금(이체 제외) · pd_* = 국채 현금 발행·상환(Table III-B) · dod = 국방부 지출
       tga_dep/tga_wd = TGA(연준 계정)만, 이체 포함 — 잔액 항등식 점검용."""
    rows = fd_rows("/v1/accounting/dts/deposits_withdrawals_operating_cash",
                   ["record_date", "account_type", "transaction_type", "transaction_catg", "transaction_today_amt"],
                   f"record_date:gte:{start}")
    agg, cats = {}, {}
    for r in rows:
        at, cat, tt = r.get("account_type") or "", r.get("transaction_catg") or "", r.get("transaction_type") or ""
        if at.startswith("Treasury General Account Total") or cat in ("", "null"):
            continue
        if re.match(r"(?i)(sub-?\s*total|total)\b", cat):      # 2022-04~2023 '소계' 행 — 세면 이중 계산
            SKIPPED_TOTALS[cat] = SKIPPED_TOTALS.get(cat, 0) + 1
            continue
        v = num(r.get("transaction_today_amt"))
        if v is None:
            continue
        a = agg.setdefault(r["record_date"], dict.fromkeys(DTS_COLS, 0.0))
        is_tga = at in ("Federal Reserve Account", "Treasury General Account (TGA)")
        if tt == "Deposits" and is_tga:
            a["tga_dep"] += v
        if tt == "Withdrawals" and is_tga:
            a["tga_wd"] += v
        if re.search(r"(?i)transfer", cat):
            continue
        if tt == "Deposits":
            a["dep"] += v
            if cat.startswith("Public Debt Cash Issues"):
                a["pd_iss"] += v
        elif tt == "Withdrawals":
            a["wd"] += v
            if cat.startswith("Public Debt Cash Redemp"):
                a["pd_red"] += v
            if re.match(r"(Defense Vendor Payments|Dept of Defense|DoD - )", cat):
                a["dod"] += v
                cats[cat] = cats.get(cat) or r["record_date"]
    pdt = fd_rows("/v1/accounting/dts/public_debt_transactions",
                  ["record_date", "transaction_type", "security_market", "security_type", "transaction_today_amt"],
                  f"record_date:gte:{start}")
    for r in pdt:
        if (r.get("security_market") or "") != "Marketable":
            continue
        st, tt = r.get("security_type") or "", r.get("transaction_type") or ""
        k = "b" if st == "Bills" else ("c" if st in ("Notes", "Bonds") else None)
        v = num(r.get("transaction_today_amt"))
        if k is None or v is None:
            continue
        a = agg.setdefault(r["record_date"], dict.fromkeys(DTS_COLS, 0.0))
        a[k + ("_iss" if tt == "Issues" else "_red")] += v
    return agg, cats

def dts_with_cache(cache_path, refresh_days=25, readonly=False):
    """재무부 입출금 합계는 2009년부터 수십만 행이라 매일 전부 받지 않는다 — 캐시 + 최근 25일 다시 받기."""
    cache, cats0 = {}, {}
    if cache_path and os.path.exists(cache_path):
        try:
            j = json.load(open(cache_path))
            if j.get("cols") == DTS_COLS and j.get("ver") == CACHE_VER:
                cache = {d: dict(zip(DTS_COLS, v)) for d, v in j.get("rows", {}).items()}
                cats0 = dict(j.get("cats") or {})
            else:
                log("  DTS 캐시 형식이 달라 처음부터 받는다")
        except Exception as e:
            log("  DTS 캐시 읽기 실패 — 처음부터 받는다:", e)
    if cache:
        last = max(cache)
        start = str((pd.Timestamp(last) - pd.Timedelta(days=refresh_days)).date())
    else:
        start = START
    log(f"  DTS 입출금 받기 {start}~ (캐시 {len(cache)}일)")
    new, cats = dts_flows(start)
    cache.update(new)
    for c, d in cats0.items():                       # 분류 첫 등장일은 캐시에 남겨 둔다(최근 25일만 다시 받으므로)
        cats[c] = min(d, cats[c]) if c in cats else d
    if cache_path and not readonly:
        os.makedirs(os.path.dirname(os.path.abspath(cache_path)), exist_ok=True)
        rows = {d: [round(cache[d][c], 1) for c in DTS_COLS] for d in sorted(cache)}
        txt = ('{"cols": ' + json.dumps(DTS_COLS) + ', "ver": ' + str(CACHE_VER) +
               ',\n"note": "재무부 DTS 입출금 날짜별 합계(백만 달러, 소계·계정 간 이체 제외) — tools/liquidity.py 캐시. 원장 아님.",\n"cats": ' +
               json.dumps(dict(sorted(cats.items())), ensure_ascii=False) + ',\n"rows": {\n')
        txt += ",\n".join(f'"{d}": {json.dumps(v)}' for d, v in rows.items()) + "\n}}\n"
        tmp = cache_path + ".tmp"
        open(tmp, "w").write(txt)
        os.replace(tmp, cache_path)
    df = pd.DataFrame.from_dict(cache, orient="index")[DTS_COLS]
    df.index = pd.to_datetime(df.index)
    return df.sort_index() / 1000.0, cats         # → 십억 달러

def buybacks():
    rows = fd_rows("/v1/accounting/od/buybacks_operations",
                   ["operation_date", "settlement_date", "operation_type", "total_par_amt_accepted"],
                   "operation_date:gte:2000-01-01", sort="operation_date")
    out = []
    for r in rows:
        v = num(r.get("total_par_amt_accepted"))
        if v is None:
            continue
        out.append({"d": r["operation_date"], "settle": r.get("settlement_date"), "type": r.get("operation_type") or "",
                    "b": v / 1e9})
    return out

# ───────────────────────── 연준 DDP ─────────────────────────
def ddp_find(rel, label_re):
    s = get(f"{DDP}/Choose.aspx", {"rel": rel}).text
    for m in re.finditer(r'value="(rel=[^"]*?series=(\w+)[^"]*)"[^>]*>(?:<label[^>]*>)?([^<]+)', s):
        if re.search(label_re, html.unescape(m.group(3)).strip()):
            return m.group(2)
    raise RuntimeError(f"DDP {rel} 묶음을 찾지 못함({label_re})")

def ddp_csv(key, frm="", to=""):
    rel, hsh, label_re = PKG[key]
    def fetch(h):
        url = (f"{DDP}/Output.aspx?rel={rel}&series={h}&lastobs=&from={frm}&to={to}"
               f"&filetype=csv&label=include&layout=seriescolumn&type=package")
        t = get(url, timeout=240).text.lstrip("﻿")
        rows = list(csv.reader(io.StringIO(t)))
        if len(rows) < 7 or not rows[0] or rows[0][0] != "Series Description":
            raise RuntimeError(f"DDP {key} 응답 형식 이상({len(t)}바이트)")
        return rows
    try:
        rows = fetch(hsh)
    except Exception as e:
        log(f"  DDP {key} 기본 묶음 실패({e}) — 이름표로 다시 찾는다")
        hsh = ddp_find(rel, label_re)
        rows = fetch(hsh)
    codes = rows[5][1:]
    mult = [num(x) or 1.0 for x in rows[2][1:]]
    idx, data = [], []
    for r in rows[6:]:
        if not r or not r[0]:
            continue
        idx.append(r[0])
        data.append([num(v) for v in r[1:]])
    df = pd.DataFrame(data, index=idx, columns=codes, dtype=float)
    df = df * np.array(mult) / 1e9                      # → 십억 달러
    if re.match(r"^\d{4}-\d{2}$", idx[0]):
        df.index = pd.to_datetime(df.index + "-01") + pd.offsets.MonthEnd(0)
    else:
        df.index = pd.to_datetime(df.index)
    return df.sort_index()

def h41(start=START):
    t5 = ddp_csv("h41_t5")                               # 표 5는 전체 기간(787KB)만 안정적 — from만 주면 빈 응답
    t5 = t5[t5.index >= pd.Timestamp(start)]
    parts = []
    y0, y1 = pd.Timestamp(start).year, pd.Timestamp.today().year
    for y in range(y0, y1 + 1, 4):                       # 표 1은 전체 기간을 한 번에 주지 않는다(빈 응답) — 4년씩
        parts.append(ddp_csv("h41_t1", frm=f"01/01/{y}", to=f"12/31/{min(y + 3, y1)}"))
    t1 = pd.concat(parts)
    t1 = t1[~t1.index.duplicated(keep="last")]
    need1 = {"RESPPLLDT_N.WW": "tga_w", "RESPPLLRD_N.WW": "rrp_w", "RESPPLLR_N.WW": "rrp_all_w",
             "RESH4R_N.WW": "res_w", "RESH4R_XAW_N.WW": "res_wa", "RESTBC_N.WW": "cur_w"}
    w = pd.DataFrame({v: t1[k] for k, v in need1.items() if k in t1})
    w["walcl"] = t5["RESPPMA_N.WW"]
    return w.sort_index()

def h6():
    m = ddp_csv("h6_m")
    return pd.DataFrame({"m2_nsa": m["M2_N.M"], "m2_sa": m["M2.M"]}).dropna(how="all")

def h8():
    w = ddp_csv("h8_saw")
    keep = {"B1001NCBA": "credit", "B1020NCBA": "loans", "B1002NCBA": "secs"}
    return pd.DataFrame({v: w[k] for k, v in keep.items() if k in w}).dropna(how="all")

# ───────────────────────── 뉴욕 연은 ─────────────────────────
def nyf_onrrp(start="2013-01-01"):
    out, rate = {}, {}
    y0, y1 = max(pd.Timestamp(start).year, 2013), pd.Timestamp.today().year
    for y in range(y0, y1 + 1, 3):
        j = get(f"{NYF}/rp/results/search.json", {"startDate": f"{y}-01-01", "endDate": f"{min(y + 2, y1)}-12-31",
                                                   "operationTypes": "reverserepo", "term": "overnight"}).json()
        for o in (j.get("repo") or {}).get("operations", []):
            if o.get("operationType") != "Reverse Repo" or (o.get("term") or "").lower() != "overnight":
                continue
            d = o["operationDate"]
            out[d] = out.get(d, 0.0) + (num(o.get("totalAmtAccepted")) or 0.0) / 1e9
            for x in o.get("details") or []:
                if num(x.get("percentAwardRate")) is not None:
                    rate[d] = num(x["percentAwardRate"])
    s, r = pd.Series(out, dtype=float), pd.Series(rate, dtype=float)
    s.index, r.index = pd.to_datetime(s.index), pd.to_datetime(r.index)
    return s.sort_index(), r.sort_index()

def nyf_sofr():
    j = get(f"{NYF}/rates/secured/sofr/search.json", {"startDate": "2018-04-02", "endDate": str(dt.date.today())}).json()
    rows = {}
    for x in j.get("refRates", []):
        rows[x["effectiveDate"]] = {"sofr": num(x.get("percentRate")), "p1": num(x.get("percentPercentile1")),
                                    "p99": num(x.get("percentPercentile99")), "vol": num(x.get("volumeInBillions"))}
    df = pd.DataFrame.from_dict(rows, orient="index")
    df.index = pd.to_datetime(df.index)
    return df.sort_index()

# ───────────────────────── 시점(발표) 규칙 ─────────────────────────
def sessions(start="2005-01-01", end=None):
    import exchange_calendars as xc
    end = end or str((pd.Timestamp.today() + pd.Timedelta(days=10)).date())
    cal = xc.get_calendar("XNYS", start="2005-01-01", end=str((pd.Timestamp.today() + pd.Timedelta(days=400)).date()))
    s = cal.sessions
    s = pd.DatetimeIndex(s.tz_localize(None) if getattr(s, "tz", None) else s)
    return s[(s >= pd.Timestamp(start)) & (s <= pd.Timestamp(end))]

def first_session_on_or_after(dates, sess):
    pos = np.searchsorted(sess.values, pd.DatetimeIndex(dates).values, side="left")
    out = np.full(len(pos), np.datetime64("NaT", "ns"), dtype="datetime64[ns]")
    ok = pos < len(sess)
    out[ok] = sess.values[pos[ok]]
    return pd.DatetimeIndex(out)

_FHOL = None

def fbd_shift(dates, n=1, roll="backward"):
    """연방 영업일 이동(벡터) — n=1·roll=backward 는 'd + CustomBusinessDay(1)'과 같다(주말·휴일이면 다음 영업일)."""
    global _FHOL
    if _FHOL is None:
        _FHOL = USFederalHolidayCalendar().holidays("2000-01-01", "2040-12-31").values.astype("datetime64[D]")
    d = pd.DatetimeIndex(dates).values.astype("datetime64[D]")
    return pd.DatetimeIndex(np.busday_offset(d, n, roll=roll, holidays=_FHOL).astype("datetime64[ns]"))

def avail_dts(obs, sess):        # 다음 연방 영업일 16:00 ET 발표 → 그다음 거래일 종가
    pub = fbd_shift(obs)
    return first_session_on_or_after(pub + pd.Timedelta(days=1), sess)

def avail_same_day(obs, sess):   # ON RRP: 당일 13:15 ET 발표 → 당일 종가
    return first_session_on_or_after(obs, sess)

def avail_sofr(obs, sess):       # 다음 연방 영업일 08:00 ET 발표 → 그날 종가
    return first_session_on_or_after(fbd_shift(obs), sess)

def avail_h41(obs, sess):        # 수요일 자료 → 목요일(휴일이면 다음 영업일) 16:30 ET → 다음 거래일 종가
    pub = fbd_shift(pd.DatetimeIndex(obs) + pd.Timedelta(days=1), 0, roll="forward")
    return first_session_on_or_after(pub + pd.Timedelta(days=1), sess)

def avail_h8(obs, sess):         # 다음 주 금요일 16:15 ET — 보수적으로 +13일
    return first_session_on_or_after(pd.DatetimeIndex(obs) + pd.Timedelta(days=13), sess)

def avail_m2(obs, sess):         # 월말 +35일(보수적)
    return first_session_on_or_after(pd.DatetimeIndex(obs) + pd.Timedelta(days=35), sess)

def avail_buyback(obs, sess):
    return first_session_on_or_after(pd.DatetimeIndex(obs) + pd.Timedelta(days=1), sess)

def pit(series, avail, sess):
    """관측값을 '쓸 수 있는 날' 기준으로 거래일 축에 올린다 — 같은 날 여럿이면 가장 늦은 관측."""
    s = pd.Series(np.asarray(series, dtype=float), index=pd.DatetimeIndex(avail))
    s = s[s.index.notna()]
    s = s[~s.index.duplicated(keep="last")]
    return s.reindex(sess.union(s.index)).ffill().reindex(sess)

def pit_obsdate(obs, avail, sess):
    s = pd.Series(pd.DatetimeIndex(obs).values, index=pd.DatetimeIndex(avail))
    s = s[s.index.notna()]
    s = s[~s.index.duplicated(keep="last")]
    return s.reindex(sess.union(s.index)).ffill().reindex(sess)

# ───────────────────────── 조립 ─────────────────────────
def collect(repo, cache_path=None, readonly=False):
    """모든 출처를 받는다. 실패한 출처는 status에 적고 나머지로 계속한다."""
    raw, status = {}, {}
    def run(key, fn):
        t0 = time.time()
        try:
            raw[key] = fn()
            status[key] = {"ok": True, "sec": round(time.time() - t0, 1)}
            log(f"  {key}: 완료 {time.time() - t0:.0f}s")
        except Exception as e:
            status[key] = {"ok": False, "error": str(e)[:220]}
            log(f"  {key}: 실패 — {e}")
    run("tga", lambda: dts_tga(START))
    run("dts", lambda: dts_with_cache(cache_path, readonly=readonly))
    run("buyback", buybacks)
    run("h41", h41)
    run("h6", h6)
    run("h8", h8)
    run("onrrp", lambda: nyf_onrrp())
    run("sofr", nyf_sofr)
    return raw, status

def build_panel(raw, sess):
    """거래일 축의 시점 기준 패널(십억 달러 · 금리는 %)."""
    P = pd.DataFrame(index=sess)
    O = {}                                    # 각 열의 관측일(신선도)
    if "tga" in raw:
        c = raw["tga"][0]
        a = avail_dts(c.index, sess)
        P["tga"], O["tga"] = pit(c.values, a, sess), pit_obsdate(c.index, a, sess)
    if "onrrp" in raw:
        s, r = raw["onrrp"]
        a = avail_same_day(s.index, sess)
        P["onrrp"], O["onrrp"] = pit(s.values, a, sess), pit_obsdate(s.index, a, sess)
        P.loc[P.index < s.index.min(), "onrrp"] = 0.0          # 상시 ON RRP 이전(2013-09 시험 운영 전)은 0
        if len(r):
            P["rrp_rate"] = pit(r.values, avail_same_day(r.index, sess), sess)
    if "h41" in raw:
        w = raw["h41"]
        a = avail_h41(w.index, sess)
        for c_ in ["walcl", "tga_w", "rrp_w", "res_w", "cur_w"]:
            if c_ in w:
                P[c_] = pit(w[c_].values, a, sess)
        O["walcl"] = pit_obsdate(w.index, a, sess)
        nlw = (w["walcl"] - w["tga_w"] - w["rrp_w"]).dropna()
        P["nl_w"] = pit(nlw.values, avail_h41(nlw.index, sess), sess)
    if "sofr" in raw:
        f = raw["sofr"]
        a = avail_sofr(f.index, sess)
        P["sofr"], O["sofr"] = pit(f["sofr"].values, a, sess), pit_obsdate(f.index, a, sess)
        P["sofr_p99"] = pit(f["p99"].values, a, sess)
        # SOFR − ON RRP 금리 차: 같은 관측일끼리 뺀 뒤 SOFR 발표 시점(관측일 +1영업일)부터 쓴다.
        # (2026-12-16 수정 — 거래일 축에서 빼면 SOFR는 전날, RRP 금리는 당일 값이라 금리 변경일에 ±25bp 가짜 튐이 생겼다)
        if "onrrp" in raw and len(raw["onrrp"][1]):
            sp = ((f["sofr"] - raw["onrrp"][1].reindex(f.index)) * 100).dropna()
            if len(sp):
                P["sofr_rrp_bp"] = pit(sp.values, avail_sofr(sp.index, sess), sess)
    if "h6" in raw:
        m = raw["h6"]["m2_nsa"].dropna()
        yoy = (m / m.shift(12) - 1) * 100
        a = avail_m2(m.index, sess)
        P["m2"], P["m2_yoy"], O["m2"] = pit(m.values, a, sess), pit(yoy.values, a, sess), pit_obsdate(m.index, a, sess)
    if "h8" in raw:
        b = raw["h8"]
        a = avail_h8(b.index, sess)
        for c_ in ["credit", "loans"]:
            if c_ in b:
                P[c_] = pit(b[c_].values, a, sess)
                P[c_ + "_yoy"] = pit(((b[c_] / b[c_].shift(52) - 1) * 100).values, a, sess)
        O["bank"] = pit_obsdate(b.index, a, sess)
    if "dts" in raw:
        D = raw["dts"][0]
        a = avail_dts(D.index, sess)
        r20 = D.rolling(20, min_periods=20).sum()
        P["spend20"] = pit((r20["wd"] - r20["pd_red"]).values, a, sess)
        P["rcpt20"] = pit((r20["dep"] - r20["pd_iss"]).values, a, sess)
        P["netiss20"] = pit((r20["pd_iss"] - r20["pd_red"]).values, a, sess)
        P["bills20"] = pit((r20["b_iss"] - r20["b_red"]).values, a, sess)
        P["cpn20"] = pit((r20["c_iss"] - r20["c_red"]).values, a, sess)
        P["dod20"] = pit(r20["dod"].values, a, sess)
        O["flows"] = pit_obsdate(D.index, a, sess)
    if "buyback" in raw and raw["buyback"]:
        bb = pd.Series({pd.Timestamp(x["d"]): 0.0 for x in raw["buyback"]})
        for x in raw["buyback"]:
            bb[pd.Timestamp(x["d"])] += x["b"]
        bb = bb.sort_index()
        a = avail_buyback(bb.index, sess)
        daily = pd.Series(bb.values, index=a).groupby(level=0).sum().reindex(sess).fillna(0.0)
        P["bb60"] = daily.rolling(60, min_periods=1).sum()
    # 순유동성(일별 추정) = 연준 총자산(최근 수요일) − TGA(일별) − ON RRP(일별)
    if {"walcl", "tga", "onrrp"} <= set(P.columns):
        P["nl"] = P["walcl"] - P["tga"] - P["onrrp"]
    if {"sofr", "sofr_p99"} <= set(P.columns):
        P["sofr_tail_bp"] = (P["sofr_p99"] - P["sofr"]) * 100
    return P, O

def regime_frame(nl):
    """사전 등록한 국면 규칙(docs/2026-12-16-liquidity-research.md §2) — 추적기와 연구가 같은 함수를 쓴다.
       d20 = 20거래일 변화, z20 = d20을 지난 756거래일(최소 252) 분포로 표준화(그날까지 자료만),
       확대: z20 ≥ +0.5 이고 60거래일 변화 > 0 · 축소: z20 ≤ −0.5 이고 60거래일 변화 < 0 · 나머지 중립."""
    d20, d60 = nl.diff(20), nl.diff(60)
    mu = d20.rolling(756, min_periods=252).mean()
    sd = d20.rolling(756, min_periods=252).std()
    z20 = (d20 - mu) / sd
    reg = pd.Series(np.where((z20 >= 0.5) & (d60 > 0), 1, np.where((z20 <= -0.5) & (d60 < 0), -1, 0)), index=nl.index)
    reg[z20.isna() | d60.isna()] = np.nan
    pct = d20.rolling(756, min_periods=252).rank(pct=True) * 100
    return pd.DataFrame({"d20": d20, "d60": d60, "z20": z20, "reg": reg, "pct20": pct})

def r1(x, d=1):
    if x is None:
        return None
    try:
        x = float(x)
    except (TypeError, ValueError):
        return None
    return round(x, d) if math.isfinite(x) else None

def arr(s, d=1):
    return [r1(v, d) for v in s]

def checks(raw):
    out = {}
    try:                                   # DTS TGA(수요일) = H.4.1 TGA 수요일 수준이어야 한다
        c = raw["tga"][0]
        w = raw["h41"]["tga_w"].dropna()
        j = pd.concat([c.rename("dts"), w.rename("h41")], axis=1, join="inner").dropna()
        j = j[j.index >= "2015-01-01"]
        dif = (j["dts"] - j["h41"]).abs()
        out["tga_dts_vs_h41"] = {"n": int(len(j)), "median_abs_b": r1(dif.median(), 2), "share_within_1b": r1((dif <= 1).mean() * 100, 1)}
    except Exception as e:
        out["tga_dts_vs_h41"] = {"error": str(e)[:120]}
    try:                                   # ON RRP(뉴욕 연은) vs H.4.1 역레포 '기타'(수요일)
        s = raw["onrrp"][0]
        w = raw["h41"]["rrp_w"].dropna()
        j = pd.concat([s.rename("nyf"), w.rename("h41")], axis=1, join="inner").dropna()
        dif = (j["nyf"] - j["h41"]).abs()
        out["onrrp_vs_h41"] = {"n": int(len(j)), "median_abs_b": r1(dif.median(), 2), "share_within_5b": r1((dif <= 5).mean() * 100, 1)}
    except Exception as e:
        out["onrrp_vs_h41"] = {"error": str(e)[:120]}
    try:                                   # TGA 잔액 항등식: 마감 − 개시 = TGA 입금 − TGA 출금(이체 포함)
        c, o = raw["tga"]
        D = raw["dts"][0]
        j = pd.concat([c.rename("c"), o.rename("o"), D["tga_dep"], D["tga_wd"]], axis=1, join="inner").dropna()
        j = j[j.index >= "2012-01-01"]     # 2009~2011 보충금융계정(SFP) 상환은 TGA 밖 계정에서 나가 항등식이 SFP 증감만큼 어긋난다
        res = (j["c"] - j["o"]) - (j["tga_dep"] - j["tga_wd"])
        out["tga_identity"] = {"n": int(len(j)), "share_within_0_05b": r1((res.abs() <= 0.05).mean() * 100, 1),
                               "worst_b": r1(res.abs().max(), 2), "since": str(j.index.min().date()) if len(j) else None}
    except Exception as e:
        out["tga_identity"] = {"error": str(e)[:120]}
    return out

def display(raw, status, P, O, sess_last, cats, sess_all=None):
    now = pd.Timestamp.now(tz="America/New_York")
    P = P[P.index <= sess_last]
    last = P.index[-1]
    R = regime_frame(P["nl"]) if "nl" in P else None
    def card(col, scale=1.0, d=1):
        if col not in P or P[col].dropna().empty:
            return None
        s = P[col]
        v = s.iloc[-1]
        ch = {str(k): r1((s.iloc[-1] - s.iloc[-1 - k]) * scale, d) if len(s) > k else None for k in KS}
        return {"v": r1(v, d), "chg": ch}
    latest = {}
    for col, d in [("nl", 1), ("walcl", 1), ("tga", 1), ("onrrp", 1), ("res_w", 1), ("nl_w", 1), ("sofr", 2),
                   ("sofr_rrp_bp", 1), ("sofr_tail_bp", 1), ("m2", 1), ("m2_yoy", 2), ("credit", 1), ("loans", 1),
                   ("loans_yoy", 2), ("credit_yoy", 2), ("spend20", 1), ("rcpt20", 1), ("netiss20", 1), ("bills20", 1),
                   ("cpn20", 1), ("bb60", 1), ("dod20", 2), ("cur_w", 1), ("rrp_w", 1), ("tga_w", 1)]:
        c_ = card(col, d=d)
        if c_:
            latest[col] = c_
    obs = {k: (str(v.iloc[-1].date()) if len(v) and pd.notna(v.iloc[-1]) else None) for k, v in O.items()}
    # 이미 발표됐지만 아직 반영 전인 관측(미래 참조 방지: 발표가 장 마감 뒤라 다음 거래일 값부터 쓴다)
    pend = {}
    if sess_all is not None:
        rawidx = {
            "tga": (raw["tga"][0].index if "tga" in raw else None, avail_dts),
            "flows": (raw["dts"][0].index if "dts" in raw else None, avail_dts),
            "onrrp": (raw["onrrp"][0].index if "onrrp" in raw else None, avail_same_day),
            "walcl": (raw["h41"]["walcl"].dropna().index if "h41" in raw else None, avail_h41),
            "sofr": (raw["sofr"].index if "sofr" in raw else None, avail_sofr),
            "bank": (raw["h8"].index if "h8" in raw else None, avail_h8),
            "m2": (raw["h6"]["m2_nsa"].dropna().index if "h6" in raw else None, avail_m2),
        }
        for k, (idx, f) in rawidx.items():
            if idx is None or not len(idx) or not obs.get(k):
                continue
            lo = pd.Timestamp(idx.max())
            if str(lo.date()) > obs[k]:
                a_ = f(pd.DatetimeIndex([lo]), sess_all)[0]
                pend[k] = {"obs": str(lo.date()), "use_from": None if pd.isna(a_) else str(a_.date())}
    # 지난해 같은 때(약 252거래일 전) — 흐름 비교용
    yago = {}
    for col in ["spend20", "rcpt20", "netiss20", "dod20", "bills20"]:
        if col in P and len(P) > 252 and pd.notna(P[col].iloc[-253]):
            yago[col] = r1(P[col].iloc[-253], 2 if col == "dod20" else 1)
    reg = None
    if R is not None and R["reg"].notna().any():
        rr = R.dropna(subset=["reg"])
        cur = rr["reg"].iloc[-1]
        since = rr.index[-1]
        for d_, v_ in zip(rr.index[::-1], rr["reg"].values[::-1]):
            if v_ != cur:
                break
            since = d_
        hist = []          # 국면 구간(최근 40개)
        prev, st, pd_prev = None, None, None
        for d_, v_ in zip(rr.index, rr["reg"].values):
            if v_ != prev:
                if prev is not None:
                    hist.append([str(st.date()), str(pd_prev.date()), int(prev)])
                prev, st = v_, d_
            pd_prev = d_
        hist.append([str(st.date()), str(pd_prev.date()), int(prev)])
        share = {str(k): r1((rr["reg"] == k).mean() * 100, 1) for k in (-1, 0, 1)}
        reg = {"now": int(cur), "since": str(since.date()), "z20": r1(rr["z20"].iloc[-1], 2), "d20": r1(rr["d20"].iloc[-1], 1),
               "d60": r1(rr["d60"].iloc[-1], 1), "pct20": r1(rr["pct20"].iloc[-1], 0), "hist": hist[-40:], "share": share,
               "attr20": {k: r1(-(P[k].iloc[-1] - P[k].iloc[-21]) if k != "walcl" else (P[k].iloc[-1] - P[k].iloc[-21]), 1)
                          for k in ["walcl", "tga", "onrrp"] if k in P and len(P) > 21}}
    # 그래프 — 최근 2년 일별, 2009~ 주간(수요일)
    D2 = P.iloc[-504:]
    daily = {"d": [str(x.date()) for x in D2.index]}
    for col, d in [("nl", 1), ("walcl", 1), ("tga", 1), ("onrrp", 1), ("res_w", 1), ("sofr", 3), ("sofr_rrp_bp", 1),
                   ("spend20", 1), ("rcpt20", 1), ("netiss20", 1), ("bills20", 1), ("cpn20", 1), ("bb60", 1), ("dod20", 2)]:
        if col in D2:
            daily[col] = arr(D2[col], d)
    if R is not None:
        daily["reg"] = [None if pd.isna(v) else int(v) for v in R["reg"].reindex(D2.index)]
        daily["z20"] = arr(R["z20"].reindex(D2.index), 2)
    weekly = None
    if "h41" in raw:
        w = raw["h41"].copy()
        w = w[w.index >= START]
        weekly = {"d": [str(x.date()) for x in w.index], "walcl": arr(w["walcl"]), "tga": arr(w["tga_w"]), "rrp": arr(w["rrp_w"]),
                  "res": arr(w["res_w"]), "nl": arr(w["walcl"] - w["tga_w"] - w["rrp_w"])}
        if "h8" in raw:
            b = raw["h8"].reindex(w.index)
            weekly["loans"] = arr(b["loans"]) if "loans" in b else None
    monthly = None
    if "h6" in raw:
        m = raw["h6"]
        m = m[m.index >= "2007-01-01"]
        yoy = (m["m2_nsa"] / m["m2_nsa"].shift(12) - 1) * 100
        mm = m.index >= START
        monthly = {"d": [str(x.date())[:7] for x in m.index[mm]], "m2": arr(m["m2_sa"][mm]), "m2_yoy": arr(yoy[mm], 2)}
    bb_recent = [x for x in raw.get("buyback", []) if x["d"] >= str((last - pd.Timedelta(days=200)).date())][-12:]
    src = {
        "fd": {"org": "미 재무부 Fiscal Data", "url": "https://fiscaldata.treasury.gov/", "parts": ["tga", "dts", "buyback"],
               "terms": "제한 없이 복사·가공·재배포 가능(상업·비상업)"},
        "frb": {"org": "연준 이사회 DDP(H.4.1·H.6·H.8)", "url": "https://www.federalreserve.gov/datadownload/", "parts": ["h41", "h6", "h8"],
                "terms": "공공 자료 — 출처(연준 이사회) 표기"},
        "nyf": {"org": "뉴욕 연은 Markets Data API", "url": "https://markets.newyorkfed.org/", "parts": ["onrrp", "sofr"],
                "terms": "이용약관 고지 문구 표기 조건으로 재게시 가능(SOFR 고지 포함)"},
    }
    for k, s_ in src.items():
        st = [status.get(p, {"ok": False, "error": "미실행"}) for p in s_["parts"]]
        s_["status"] = "정상" if all(x.get("ok") for x in st) else ("일부 실패" if any(x.get("ok") for x in st) else "실패")
        s_["fail"] = [f"{p}: {status[p]['error']}" for p in s_["parts"] if p in status and not status[p].get("ok")]
    # 국방부 지출 분류가 바뀐 날(새 분류 첫 등장일) — 그 전후 합계는 서로 비교하지 않는다
    dod_breaks = sorted({d for d in cats.values() if d > min(cats.values())}) if cats else []
    return {
        "meta": {"generated_et": now.strftime("%Y-%m-%d %H:%M ET"), "asof": str(last.date()), "version": VERSION, "synthetic": False,
                 "units": "금액은 모두 십억 달러(B$) · 금리 % · 스프레드 bp", "start": START, "ks": KS},
        "sources": src, "status": status, "obs": obs, "pending": pend, "latest": latest, "yago": yago, "regime": reg,
        "daily": daily, "weekly": weekly, "monthly": monthly, "buybacks": bb_recent,
        "dod": {"cats": sorted([[c, d] for c, d in cats.items()], key=lambda x: (x[1], x[0])), "breaks": dod_breaks,
                "yago_ok": bool(len(P) > 273 and (not dod_breaks or str(P.index[-273].date()) >= dod_breaks[-1]))},
        "lags": LAGS, "checks": checks(raw), "notice": [x.replace("{year}", str(now.year)) for x in LIQ_NOTICE],
        "formula": {
            "nl": "순유동성(일별 추정) = 연준 총자산 WALCL(최근 수요일, H.4.1) − TGA(재무부 일일 마감 잔액) − 익일물 역레포 ON RRP(뉴욕 연은 당일 결과)",
            "nl_w": "순유동성(주간 공식) = H.4.1 수요일 수준: 총자산 − 재무부 일반계정(TGA) − 역레포(기타·ON RRP 포함)",
            "regime": "국면: 순유동성 20거래일 변화(d20)를 지난 3년(756거래일, 최소 1년) 분포로 표준화한 z20 — z20 ≥ +0.5이고 60거래일 변화 > 0이면 확대, "
                      "z20 ≤ −0.5이고 60거래일 변화 < 0이면 축소, 나머지 중립. 그날까지 공개된 자료만 쓴다.",
            "flows": "정부 지출 = TGA 출금 − 국채 현금 상환 · 세입 등 = 입금 − 국채 현금 발행 · 순발행 = 국채 현금 발행 − 상환(모두 계정 간 이체 제외, 최근 20영업일 합)",
            "sofr": "SOFR − ON RRP 금리(bp): 0에 가까우면 돈이 넉넉, 커지면 단기 자금이 빠듯 · SOFR 99분위 − SOFR(bp): 꼬리 위험",
        },
        "notes": [
            "주간(H.4.1·H.8)·월간(M2) 자료는 새 발표가 있을 때만 값이 바뀌어 1·5거래일 변화가 0일 수 있어요.",
            "M2·H.8은 계절조정·벤치마크로 나중에 고쳐질 수 있어요(최신 값 기준) — 연구에서는 전년 대비(비계절조정 M2)를 쓰고 이 한계를 적었어요.",
            "ON RRP는 2013년 4월 시험 운영 전에는 0으로 둡니다. 2014~2015년 분기말 기간물 역레포는 '익일물'이 아니라 빼요(주간 공식 값의 '기타'에는 들어 있어요).",
            "이 추적기는 사실 집계예요. 유동성과 테마 수익률의 관계는 아래 연구에서 따로 검증하고, 검증되지 않은 예측력은 그렇게 표시해요.",
        ],
    }

def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--repo", default=".")
    ap.add_argument("--out", default=None)
    ap.add_argument("--cache", default=None)
    a = ap.parse_args()
    repo = os.path.abspath(a.repo)
    out = a.out or os.path.join(repo, "backtest", "liquidity.json")
    cache = a.cache or os.path.join(repo, "backtest", "liquidity_history", "dts_flows.json")
    t0 = time.time()
    raw, status = collect(repo, cache)
    core = [k for k in ("tga", "h41", "onrrp") if k not in raw]
    if core:
        log(f"핵심 자료 실패({core}) — 이전 파일을 그대로 둔다")
        sys.exit(2)
    now = pd.Timestamp.now(tz="America/New_York")
    sess = sessions(START)
    today = pd.Timestamp(now.date())
    # 오늘 종가가 아직이면(16:00 ET 전) 어제까지만 — 장중 값이 섞이지 않게
    cut = today if now.hour >= 16 else today - pd.Timedelta(days=1)
    sess_last = sess[sess <= cut][-1]
    P, O = build_panel(raw, sess[sess <= sess_last])
    cats = raw["dts"][1] if "dts" in raw else {}
    res = display(raw, status, P, O, sess_last, cats, sess)
    txt = json.dumps(res, ensure_ascii=False, separators=(",", ":"), allow_nan=False)
    tmp = out + ".tmp"
    open(tmp, "w").write(txt)
    os.replace(tmp, out)
    log(f"저장 {out} · {len(txt) / 1024:.0f}KB · {time.time() - t0:.0f}s · 기준 {res['meta']['asof']}")
    if SKIPPED_TOTALS:
        log(f"  뺀 소계 행: {SKIPPED_TOTALS}")
    lt = res["latest"]
    for k in ("nl", "walcl", "tga", "onrrp", "res_w", "sofr"):
        if k in lt:
            log(f"  {k}: {lt[k]['v']} · 20일 {lt[k]['chg']['20']} · 관측 {res['obs'].get(k if k != 'res_w' else 'walcl')}")
    log("  국면:", json.dumps({k: v for k, v in (res["regime"] or {}).items() if k not in ("hist",)}, ensure_ascii=False))
    log("  점검:", json.dumps(res["checks"], ensure_ascii=False))

if __name__ == "__main__":
    main()
