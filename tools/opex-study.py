#!/usr/bin/env python3
"""미국 테마 · 분기 동시만기(네 마녀의 날) 정량 분석 — 2026-12-15 (원호스트 허락 요청)

원장이 아니다(backtest/ 연구 자료). 화면 판정(evaluate)과 무관하고 점수·등급에 섞지 않는다.
  · 미국 상장 종목·ETF만 쓴다. 국내 상장 종목·ETF는 넣지 않는다. 해외 시장 국가 ETF(EWY 등)는 테마 순위 밖 참고로만.
  · ADR·외국 본사 종목은 표시하고, 빼고 다시 센 순위도 같이 낸다.
  · 레버리지 ETF는 테마 통계에서 뺀다(NAIL은 주택 특별 분석에서 따로).
  · 가격 = 야후 일봉(수정주가, 정규장 종가). 장중에 돌면 오늘 봉은 버린다(미완성).
  · 옵션 = 야후 옵션 체인 스냅샷 — OI는 직전 거래일 OCC 집계, 거래량은 직전(또는 진행 중) 정규장, IV는 야후 계산값.
    과거 OI·감마 이력은 무료로 구할 수 없다 → 옵션 변수는 현재 스냅샷만 있고 과거 검증은 하지 않는다(가짜로 만들지 않는다).
  · 금리·주택 지표 = FRED 공개 CSV. NAHB 심리지수는 FRED에 없어 수집하지 못한다.
사용: python tools/opex-study.py --out DIR [--audit audit.json] [--selftest]
  --selftest 는 코드 점검용 합성 가격(무작위 보행)이다. 결과에 synthetic=true가 박히고 저장소에 올리지 않는다.
"""
import argparse, io, json, math, os, time, warnings
import datetime as dt
from concurrent.futures import ThreadPoolExecutor, as_completed
import numpy as np, pandas as pd
from scipy import stats as sst

warnings.filterwarnings("ignore")
pd.set_option("mode.chained_assignment", None)

START = "2014-10-01"            # 52주 지표 예열 포함
EXT0, MAIN0 = "2016-01-01", "2021-01-01"
PRE, POST = (20, 10, 5, 3, 1), (1, 3, 5, 10, 20)
WINS = [f"D-{k}" for k in PRE] + ["D"] + [f"D+{k}" for k in POST]
TYPES = {"Q": "분기 동시만기", "M": "월간 만기(분기 제외)", "F": "일반 금요일", "N": "일반 거래일"}
SPACING = {"Q": 63, "M": 21, "F": 5, "N": 1}

def T(key, name, etf, stocks, **kw):
    return dict(key=key, name=name, etf=etf, stocks=stocks, **kw)

# 테마 정의 — 요청 목록 + 사이트 기존 테마 + 추가. 구성은 대표 종목(전 종목 아님). 생존 편향: 지금 상장된 종목을 과거에 소급.
THEMES = [
    T("ai_semi", "AI 반도체", ["SMH", "SOXX"], ["NVDA", "AMD", "AVGO", "MRVL", "TSM", "ARM", "QCOM", "ALAB", "CRDO", "MPWR", "INTC"]),
    T("semi_equip", "반도체 장비", [], ["AMAT", "LRCX", "KLAC", "ASML", "TER", "ONTO", "ENTG", "NVMI", "CAMT"]),
    T("hbm", "HBM·메모리", ["DRAM"], ["MU", "SNDK", "WDC", "STX", "SKHY", "AMKR"], note="미국 상장 HBM 제조사는 MU·SKHY(ADR)뿐 — 삼성전자·SK하이닉스 국내 상장주는 제외"),
    T("ai_infra", "AI 인프라(서버·냉각)", [], ["VRT", "DELL", "SMCI", "HPE", "CLS", "JBL", "FLEX", "CRWV", "NBIS"]),
    T("datacenter", "데이터센터", ["SRVR", "DTCR"], ["EQIX", "DLR", "IRM", "APLD", "IREN", "CORZ", "CIFR", "WULF"]),
    T("optical", "광통신", [], ["COHR", "LITE", "AAOI", "CIEN", "FN", "GLW", "CRDO"]),
    T("network", "네트워크 장비", [], ["ANET", "CSCO", "FFIV", "EXTR", "NOK", "ERIC", "CIEN"]),
    T("bigtech", "빅테크", ["MAGS"], ["AAPL", "MSFT", "GOOGL", "AMZN", "META", "NVDA", "TSLA"]),
    T("software", "소프트웨어·클라우드", ["IGV", "WCLD"], ["MSFT", "ORCL", "CRM", "NOW", "ADBE", "PLTR", "INTU", "SNOW", "DDOG", "NET", "MDB", "WDAY", "ANT"]),
    T("quantum", "양자컴퓨터", ["QTUM"], ["IONQ", "RGTI", "QBTS", "QUBT", "INFQ", "QNT"]),
    T("nuclear", "원전", ["NLR", "NUKZ"], ["CEG", "VST", "TLN", "BWXT", "LEU", "CCJ", "OKLO", "SMR", "NNE"]),
    T("smr", "SMR", [], ["OKLO", "SMR", "NNE", "BWXT"]),
    T("uranium", "우라늄", ["URA", "URNM"], ["CCJ", "UEC", "UUUU", "NXE", "DNN", "LEU"]),
    T("grid", "전력망", ["GRID"], ["ETN", "PWR", "HUBB", "GEV", "MYRG", "POWL", "VRT"]),
    T("ess", "에너지저장장치(ESS)", [], ["FLNC", "EOSE", "ENS", "BE", "ENVX"]),
    T("robotics", "로봇·자동화", ["BOTZ", "ROBO"], ["ISRG", "TER", "ROK", "SYM", "ZBRA", "CGNX"]),
    T("autonomous", "자율주행", ["DRIV"], ["TSLA", "MBLY", "AUR", "PONY", "WRD", "UBER"]),
    T("humanoid", "휴머노이드", ["KOID", "HUMN"], ["TSLA", "SERV", "RR"], note="미국 상장 순수 휴머노이드 기업이 거의 없다 — 신뢰도 낮음"),
    T("space", "우주항공", ["UFO", "ARKX"], ["RKLB", "ASTS", "LUNR", "PL", "RDW", "BKSY", "SPCX", "FLY"]),
    T("defense", "방산", ["ITA", "XAR", "SHLD"], ["LMT", "NOC", "RTX", "GD", "LHX", "HII", "KTOS"]),
    T("drone", "드론·UAM", [], ["AVAV", "KTOS", "RCAT", "UMAC", "ONDS", "JOBY", "ACHR"]),
    T("cyber", "사이버보안", ["CIBR", "HACK", "BUG"], ["CRWD", "PANW", "FTNT", "ZS", "NET", "OKTA", "S", "CHKP"]),
    T("crypto", "가상자산", ["BLOK", "BITQ"], ["COIN", "MSTR", "MARA", "RIOT", "CLSK", "HOOD", "GLXY", "BMNR", "HUT"]),
    T("stablecoin", "스테이블코인", [], ["CRCL", "COIN", "PYPL"], note="상장 기업이 적고 CRCL은 2025-06 상장 — 신뢰도 낮음"),
    T("fintech", "핀테크", ["FINX", "ARKF"], ["PYPL", "XYZ", "SOFI", "AFRM", "UPST", "TOST", "NU", "HOOD"]),
    T("biotech", "바이오", ["XBI", "IBB"], ["VRTX", "REGN", "GILD", "AMGN", "BIIB", "ALNY", "MRNA", "NBIX"]),
    T("obesity", "비만치료제", [], ["LLY", "NVO", "VKTX", "ALT", "HIMS", "GPCR"]),
    T("healthcare", "헬스케어(대형)", ["XLV"], ["LLY", "UNH", "JNJ", "ABBV", "MRK", "PFE", "TMO", "ABT"]),
    T("rare_earth", "희토류", ["REMX"], ["MP", "USAR", "UAMY"]),
    T("critical_min", "핵심광물(리튬 등)", ["LIT", "PICK"], ["ALB", "SQM", "LAC", "TMC"]),
    T("copper", "구리", ["COPX", "CPER"], ["FCX", "SCCO", "TECK", "HBM", "ERO"]),
    T("gold", "금(금광주)", ["GDX", "GLD"], ["NEM", "AEM", "B", "KGC", "AU", "WPM", "FNV"]),
    T("silver", "은(은광주)", ["SIL", "SLV"], ["PAAS", "AG", "HL", "CDE", "FSM", "SVM"]),
    T("solar", "태양광", ["TAN"], ["FSLR", "ENPH", "SEDG", "RUN", "NXT", "ARRY", "CSIQ"]),
    T("homebuilder", "주택건설", ["ITB", "XHB"], ["DHI", "LEN", "PHM", "NVR", "TOL", "KBH", "TMHC", "MTH"]),
    T("reit", "부동산(리츠)", ["XLRE", "VNQ"], ["PLD", "AMT", "O", "SPG", "WELL", "PSA", "CCI", "DLR"]),
    T("financials", "금융(은행·카드)", ["XLF"], ["JPM", "BAC", "WFC", "C", "GS", "MS", "V", "MA", "AXP", "SCHW"]),
    T("smallcap", "소형주", ["IWM", "IJR"], [], note="구성 종목 2천 개를 받지 않아 신고가율 등 내부 지표는 산출 불가"),
    T("discretionary", "소비재(경기)", ["XLY"], ["AMZN", "TSLA", "HD", "MCD", "NKE", "SBUX", "LOW", "BKNG", "TJX", "CMG"]),
    T("staples", "필수소비재", ["XLP"], ["PG", "KO", "PEP", "COST", "WMT", "PM", "MO", "CL", "MDLZ"]),
    T("oil", "석유·가스", ["XLE", "XOP"], ["XOM", "CVX", "COP", "EOG", "OXY", "SLB", "PSX"]),
    T("industrials", "산업재", ["XLI"], ["CAT", "DE", "GE", "HON", "UNP", "PH", "URI"]),
    T("utilities", "유틸리티(전력 수요)", ["XLU"], ["NEE", "SO", "DUK", "AEP", "D", "CEG", "VST"]),
]
ADR = {"TSM", "ARM", "ASML", "SKHY", "PONY", "WRD", "NOK", "ERIC", "NVO", "GPCR", "SQM", "NU", "AU", "CHKP", "CAMT", "NVMI"}
FOREIGN = {"NBIS", "IREN", "CLS", "FN", "CCJ", "NXE", "DNN", "TECK", "HBM", "ERO", "AEM", "B", "KGC", "WPM", "FNV",
           "PAAS", "AG", "FSM", "SVM", "CSIQ", "MBLY", "LAC", "TMC", "SPOT"}
LEVERAGED = {"SOXL", "TQQQ", "NAIL", "FNGU", "BULZ", "UYG", "DUSL", "GDXU", "KORU", "TECL", "LABU", "SPXL", "UPRO"}
# 신규 주도 테마 발굴용 — 미국 업종·테마 ETF (구성 종목은 받지 않는다 → 가격 기반만)
DISCOVERY = ["KRE", "KIE", "IAI", "JETS", "IYT", "XRT", "PAVE", "XME", "SLX", "PHO", "MOO", "OIH", "IHI", "ARKG", "ARKK",
             "IPO", "XLC", "ESPO", "BETZ", "PEJ", "ICLN", "HYDR", "FAN", "PPLT", "PALL", "UNG", "IBIT", "ETHA", "MTUM", "RSP",
             "SOCL", "XLB", "XLK", "IYZ", "ITA", "XAR", "BATT", "SKYY", "CLOU", "NLR", "URNM"]
FOREIGN_MKT = ["KWEB", "FXI", "EWJ", "EWZ", "INDA", "EWT", "EUAD", "EWG"]     # 해외 시장 노출 — 미국 테마 순위 밖(참고)
BENCH = ["SPY", "QQQ", "IWM", "DIA"]
MACRO = ["^VIX", "^TNX", "DX-Y.NYB", "^IRX", "^VXN", "^RVX", "^GVZ", "^OVX"]
VOLIDX = {"SPY": "^VIX", "QQQ": "^VXN", "IWM": "^RVX", "GLD": "^GVZ"}
HOUSING = ["NAIL", "ITB", "XHB", "DHI", "LEN", "PHM", "NVR", "TOL", "KBH", "TMHC", "MTH"]
FRED = {"DGS10": "미국 10년물 금리(%)", "MORTGAGE30US": "30년 고정 모기지 금리(%)", "HOUST": "주택착공(천 호, 연율)",
        "PERMIT": "건축허가(천 건, 연율)", "HSN1F": "신규주택 판매(천 호, 연율)"}
# 연준 FOMC 정례회의 결정일(federalreserve.gov 공표 일정). 2020-03 긴급회의 포함.
FOMC = """2016-01-27 2016-03-16 2016-04-27 2016-06-15 2016-07-27 2016-09-21 2016-11-02 2016-12-14
2017-02-01 2017-03-15 2017-05-03 2017-06-14 2017-07-26 2017-09-20 2017-11-01 2017-12-13
2018-01-31 2018-03-21 2018-05-02 2018-06-13 2018-08-01 2018-09-26 2018-11-08 2018-12-19
2019-01-30 2019-03-20 2019-05-01 2019-06-19 2019-07-31 2019-09-18 2019-10-30 2019-12-11
2020-01-29 2020-03-03 2020-03-16 2020-04-29 2020-06-10 2020-07-29 2020-09-16 2020-11-05 2020-12-16
2021-01-27 2021-03-17 2021-04-28 2021-06-16 2021-07-28 2021-09-22 2021-11-03 2021-12-15
2022-01-26 2022-03-16 2022-05-04 2022-06-15 2022-07-27 2022-09-21 2022-11-02 2022-12-14
2023-02-01 2023-03-22 2023-05-03 2023-06-14 2023-07-26 2023-09-20 2023-11-01 2023-12-13
2024-01-31 2024-03-20 2024-05-01 2024-06-12 2024-07-31 2024-09-18 2024-11-07 2024-12-18
2025-01-29 2025-03-19 2025-05-07 2025-06-18 2025-07-30 2025-09-17 2025-10-29 2025-12-10
2026-01-28 2026-03-18 2026-04-29 2026-06-17 2026-07-29 2026-09-16 2026-10-28 2026-12-09""".split()

def log(*a):
    print(*a, flush=True)

def rnd(x, d=4):
    if x is None:
        return None
    try:
        x = float(x)
    except Exception:
        return None
    if not math.isfinite(x):
        return None
    return round(x, d)

def pct(x, d=2):
    return rnd(None if x is None else x * 100, d)

# ───────────────────────── 달력 ─────────────────────────
def nyse_sessions(a, b):
    import exchange_calendars as xc
    cal = xc.get_calendar("XNYS", start=a, end=b)
    s = cal.sessions   # sessions_in_range는 시작일이 휴장이면 DateOutOfBounds를 낸다
    if getattr(s, "tz", None) is not None:
        s = s.tz_localize(None)
    return pd.DatetimeIndex(s).normalize()

def expirations(sess):
    """월물 만기 = 셋째 금요일. 휴장이면 직전 거래일(예: 2026-06-19 준틴스 → 06-18)."""
    ss, out = set(sess), []
    for y in range(sess[0].year, sess[-1].year + 1):
        for m in range(1, 13):
            d1 = pd.Timestamp(y, m, 1)
            tf = d1 + pd.Timedelta(days=(4 - d1.weekday()) % 7 + 14)
            x = tf
            while x not in ss and x > d1:
                x -= pd.Timedelta(days=1)
            if x in ss:
                out.append((x, m in (3, 6, 9, 12), tf))
    return out

# ───────────────────────── 수집 ─────────────────────────
def fetch_prices(tickers, start, synthetic=False, sess=None):
    if synthetic:
        rng = np.random.default_rng(1)
        out = {}
        for t in tickers:
            n = len(sess)
            r = rng.normal(0.0004, 0.02, n)
            c = 50 * np.exp(np.cumsum(r))
            h, l = c * (1 + abs(rng.normal(0, .01, n))), c * (1 - abs(rng.normal(0, .01, n)))
            out[t] = pd.DataFrame({"Open": c, "High": h, "Low": l, "Close": c, "Volume": rng.integers(100000, 10000000, n).astype(float)}, index=sess)
        return out
    import yfinance as yf
    frames, tickers = {}, sorted(set(tickers))
    for i in range(0, len(tickers), 40):
        ch, df = tickers[i:i + 40], None
        for att in range(3):
            try:
                df = yf.download(ch, start=start, auto_adjust=True, group_by="ticker", threads=True, progress=False)
                break
            except Exception as e:
                log("  download 재시도", att + 1, e)
                time.sleep(5 * (att + 1))
        if df is None:
            continue
        for t in ch:
            try:
                sub = df[t] if isinstance(df.columns, pd.MultiIndex) else df
                sub = sub.dropna(how="all")
                if len(sub) > 5:
                    sub.index = pd.DatetimeIndex(sub.index).tz_localize(None).normalize() if getattr(sub.index, "tz", None) is not None else pd.DatetimeIndex(sub.index).normalize()
                    frames[t] = sub
            except Exception:
                pass
    for t in [t for t in tickers if t not in frames]:
        try:
            sub = yf.Ticker(t).history(start=start, auto_adjust=True)
            if len(sub) > 5:
                sub.index = pd.DatetimeIndex(sub.index).tz_localize(None).normalize()
                frames[t] = sub
        except Exception:
            pass
    return frames

def fetch_caps(tickers, synthetic=False):
    if synthetic:
        return {t: 1e10 * (1 + i % 7) for i, t in enumerate(tickers)}
    import yfinance as yf
    def one(t):
        for _ in range(2):
            try:
                fi = yf.Ticker(t).fast_info
                try:
                    v = fi["marketCap"]
                except Exception:
                    v = getattr(fi, "market_cap", None)
                if v and v > 0:
                    return t, float(v)
            except Exception:
                time.sleep(1)
        return t, None
    out = {}
    with ThreadPoolExecutor(6) as ex:
        for t, v in ex.map(one, tickers):
            if v:
                out[t] = v
    return out

def _http_get(url, timeout=(8, 25), tries=2):
    import requests
    last = None
    for i in range(tries):
        try:
            r = requests.get(url, timeout=timeout, headers={"User-Agent": "Mozilla/5.0"})
            if r.status_code == 200 and r.content:
                return r
            last = f"HTTP {r.status_code}"
        except Exception as e:
            last = e
        time.sleep(1 + i)
    raise RuntimeError(str(last)[:160])

def _census_eits(prog, cats, since):
    """인구조사국 EITS(경제지표) API — 키 없이 조회. 계절조정·합계·오차 아닌 행만."""
    rows, why = None, []
    for q in (f"get=cell_value,data_type_code,category_code,seasonally_adj,error_data&for=us:*&time=from+{since}",
              f"get=cell_value,data_type_code,category_code,seasonally_adj&time=from+{since}"):
        try:
            r = _http_get(f"https://api.census.gov/data/timeseries/eits/{prog}?{q}", timeout=(8, 40))
            rows = r.json()
            break
        except Exception as e:
            body = ""
            try:
                body = (r.headers.get("content-type", "") + " " + r.text[:140].replace("\n", " ")) if "r" in locals() else ""
            except Exception:
                pass
            why.append(f"{str(e)[:80]} | {body}")
    if rows is None:
        raise RuntimeError(" / ".join(why))
    hd = rows[0]
    ix = {h: i for i, h in enumerate(hd)}
    for cat in cats:
        pts = {}
        for x in rows[1:]:
            if x[ix["category_code"]] != cat or x[ix["data_type_code"]] != "TOTAL" or x[ix["seasonally_adj"]] != "yes":
                continue
            if "error_data" in ix and x[ix["error_data"]] not in ("no", None):
                continue
            try:
                pts[pd.Timestamp(x[ix["time"]] + "-01")] = float(x[ix["cell_value"]])
            except Exception:
                continue
        if len(pts) >= 12:
            return cat, pd.Series(pts).sort_index()
    raise RuntimeError(f"{prog}: {cats} 계열 없음")

def fetch_fred(synthetic=False, tnx=None):
    """FRED가 막히면(2026-12-15 CI에서 5개 모두 40초 시간초과) 공식 대체 출처로 넘어간다.
    반환: {sid: Series}, {sid: 출처 설명}"""
    out, src = {}, {}
    if synthetic:
        return out, src
    fred_down = False
    for sid in FRED:
        if fred_down:
            break
        try:
            r = _http_get(f"https://fred.stlouisfed.org/graph/fredgraph.csv?id={sid}&cosd=2010-01-01", tries=1)
            df = pd.read_csv(io.StringIO(r.text))
            df.columns = ["date", "v"]
            df["date"] = pd.to_datetime(df["date"])
            df["v"] = pd.to_numeric(df["v"], errors="coerce")
            out[sid] = df.dropna().set_index("date")["v"]
            src[sid] = "FRED"
        except Exception as e:
            log("  FRED 실패", sid, e, "→ 이후 FRED 건너뜀, 대체 출처 사용")
            fred_down = True
    if fred_down:   # 같은 자료의 ALFRED(세인트루이스 연준 보존판) 경로를 한 번만 시도
        for sid in FRED:
            if sid in out:
                continue
            try:
                r = _http_get(f"https://alfred.stlouisfed.org/graph/alfredgraph.csv?id={sid}", timeout=(8, 20), tries=1)
                df = pd.read_csv(io.StringIO(r.text))
                df = df.iloc[:, [0, -1]]
                df.columns = ["date", "v"]
                df["date"] = pd.to_datetime(df["date"], errors="coerce")
                df["v"] = pd.to_numeric(df["v"], errors="coerce")
                ser = df.dropna().set_index("date")["v"]
                if len(ser) > 12:
                    out[sid] = ser
                    src[sid] = "ALFRED(세인트루이스 연준) — FRED 대체"
            except Exception as e:
                log("  ALFRED 실패", sid, str(e)[:100], "→ 나머지 ALFRED 건너뜀")
                break
    if "DGS10" not in out and tnx is not None and tnx.notna().sum() > 100:
        out["DGS10"] = tnx.dropna().astype(float)
        src["DGS10"] = "야후 ^TNX(CBOE 10년물 금리 지수, 일별 종가) — FRED 대체"
    if "MORTGAGE30US" not in out:
        try:
            r = _http_get("https://www.freddiemac.com/pmms/docs/PMMS_history.csv")
            df = pd.read_csv(io.StringIO(r.text))
            dc = next(c for c in df.columns if "date" in c.lower())
            vc = next(c for c in df.columns if c.lower().replace("_", "") in ("pmms30", "30yrfrm", "frm30") or c.lower() == "pmms30")
            ser = pd.Series(pd.to_numeric(df[vc], errors="coerce").values, index=pd.to_datetime(df[dc], errors="coerce")).dropna()
            ser = ser[ser.index.notna()].sort_index()
            if len(ser) > 50:
                out["MORTGAGE30US"] = ser
                src["MORTGAGE30US"] = "프레디맥 PMMS(주간 30년 고정) — FRED 대체"
        except Exception as e:
            log("  모기지 대체 실패", e)
    for sid, prog, cats in (("HOUST", "resconst", ["ASTARTS", "STARTS"]), ("PERMIT", "resconst", ["APERMITS", "PERMITS"]),
                            ("HSN1F", "ressales", ["ASOLD", "SOLD"])):
        if sid in out:
            continue
        try:
            cat, ser = _census_eits(prog, cats, 2014)
            out[sid] = ser
            src[sid] = f"인구조사국 EITS {prog}/{cat}(계절조정) — FRED 대체"
        except Exception as e:
            log("  인구조사국 대체 실패", sid, e)
            src.setdefault("_fail", {})[sid] = ("FRED 응답 없음 · 인구조사국 API가 키를 요구(Missing Key)" if "Missing Key" in str(e)
                                                else "FRED 응답 없음 · 인구조사국 대체 실패")
    log("거시 자료:", {k: (v, len(out.get(k, []))) for k, v in src.items() if k != "_fail"})
    return out, src

def fetch_options(tickers, target, spot, synthetic=False, budget=1500):
    """티커별 1년 이내 만기 체인. 반환 {t: {exp: (calls_df, puts_df)}}"""
    out, failed, t0 = {}, [], time.time()
    if synthetic:
        rng = np.random.default_rng(2)
        for t in tickers:
            s = spot.get(t)
            if not s:
                continue
            ks = np.round(np.linspace(s * .7, s * 1.3, 31), 2)
            ch = {}
            for j, e in enumerate([target, target + pd.Timedelta(days=28), target + pd.Timedelta(days=91)]):
                Ty = max((e - pd.Timestamp.today().normalize()).days, 1) / 365
                ivs = 0.3 + 0.1 * abs(ks / s - 1) + 0.02 * j
                def mk(call):
                    px = bs_price(s, ks, Ty, ivs, 0.04, call)
                    return pd.DataFrame({"strike": ks, "openInterest": rng.integers(0, 5000, len(ks)), "volume": rng.integers(0, 900, len(ks)),
                                         "impliedVolatility": 0.015625, "bid": px * 0.98, "ask": px * 1.02, "lastPrice": px,
                                         "lastTradeDate": pd.Timestamp.now(tz="UTC")})
                ch[e] = (mk(True), mk(False))
            out[t] = ch
        return out, failed
    import yfinance as yf
    horizon = pd.Timestamp.today().normalize() + pd.Timedelta(days=400)

    def one(t):
        if time.time() - t0 > budget:
            return t, None, "시간 제한"
        try:
            tk = yf.Ticker(t)
            exps = [pd.Timestamp(e) for e in tk.options]
        except Exception as e:
            return t, None, f"만기 목록 실패: {e}"
        exps = [e for e in exps if e <= horizon][:40]
        if not exps:
            return t, None, "옵션 없음"
        ch = {}
        for e in exps:
            for att in range(3):
                try:
                    oc = tk.option_chain(e.strftime("%Y-%m-%d"))
                    cols = [x for x in ("strike", "openInterest", "volume", "impliedVolatility", "bid", "ask", "lastPrice", "lastTradeDate") if x in oc.calls.columns]
                    ch[e] = (oc.calls[cols].copy(), oc.puts[cols].copy())
                    break
                except Exception:
                    time.sleep(1.5 * (att + 1))
            time.sleep(0.15)
        return t, ch, None

    with ThreadPoolExecutor(3) as ex:
        futs = [ex.submit(one, t) for t in tickers]
        for f in as_completed(futs):
            t, ch, err = f.result()
            if ch:
                out[t] = ch
            else:
                failed.append([t, err])
    return out, failed

# ───────────────────────── 지표 ─────────────────────────
def rsi(p, n=14):
    d = p.diff()
    g = d.clip(lower=0).ewm(alpha=1 / n, adjust=False).mean()
    l = (-d.clip(upper=0)).ewm(alpha=1 / n, adjust=False).mean()
    return 100 - 100 / (1 + g / l.replace(0, np.nan))

def series_metrics(P, spy, qqq):
    m = pd.DataFrame(index=P.index)
    for k in (1, 5, 10, 20, 60, 120):
        m[f"r{k}"] = P.pct_change(k, fill_method=None)
    m["r5p"] = P.shift(5).pct_change(5, fill_method=None)
    m["acc"] = m["r5"] - m["r5p"]
    m["ex20s"] = m["r20"] - spy.pct_change(20, fill_method=None)
    m["ex20q"] = m["r20"] - qqq.pct_change(20, fill_method=None)
    m["ex60s"] = m["r60"] - spy.pct_change(60, fill_method=None)
    m["ex60q"] = m["r60"] - qqq.pct_change(60, fill_method=None)
    m["ex5s"] = m["r5"] - spy.pct_change(5, fill_method=None)
    m["rsi"] = rsi(P)
    e12, e26 = P.ewm(span=12, adjust=False).mean(), P.ewm(span=26, adjust=False).mean()
    macd = e12 - e26
    m["macdh"] = (macd - macd.ewm(span=9, adjust=False).mean()) / P * 100
    rs = P / spy
    m["rs5"] = rs.pct_change(5, fill_method=None)
    m["rs20"] = rs.pct_change(20, fill_method=None)
    m["rs20chg"] = m["rs20"] - m["rs20"].shift(20)
    hi = P.rolling(252, min_periods=60).max()
    lo = P.rolling(252, min_periods=60).min()
    m["dd52"] = P / hi - 1
    m["reb52"] = P / lo - 1
    m["reb60"] = P / P.rolling(60, min_periods=20).min() - 1
    m["ma200"] = P / P.rolling(200, min_periods=150).mean() - 1
    m["z20"] = m["r20"] / m["r20"].rolling(252, min_periods=120).std()
    return m

class Panels:
    """종목 단위 패널(날짜 × 종목)을 한 번만 계산해 두고 테마별로 잘라 쓴다."""
    def __init__(self, C, H, L, V):
        self.C = C
        self.r1 = C.pct_change(fill_method=None)
        self.r20 = C.pct_change(20, fill_method=None)
        self.nh, self.nl, self.ab, self.ok = {}, {}, {}, {}
        for n in (20, 60, 252):
            mx = C.rolling(n, min_periods=n).max()
            mn = C.rolling(n, min_periods=n).min()
            self.ok[n] = mx.notna() & C.notna()
            self.nh[n] = (C >= mx * (1 - 1e-9)) & self.ok[n]
            self.nl[n] = (C <= mn * (1 + 1e-9)) & self.ok[n]
        for n in (5, 20, 60, 200):
            ma = C.rolling(n, min_periods=n).mean()
            self.ab[n] = ((C > ma) & ma.notna(), ma.notna() & C.notna())
        self.dv = C * V
        self.V = V
        pc = C.shift(1)
        tr = np.fmax(np.fmax(H - L, (H - pc).abs()), (L - pc).abs())
        self.atrp = tr.rolling(14, min_periods=10).mean() / C

def theme_breadth(PN, mem, minn):
    b = pd.DataFrame(index=PN.C.index)
    if not mem:
        return b
    def rate(flag, okm):
        k = okm[mem].sum(axis=1)
        return (flag[mem].sum(axis=1) / k).where(k >= minn)
    for n in (20, 60, 252):
        b[f"nh{n}"] = rate(PN.nh[n], PN.ok[n])
        b[f"nl{n}"] = rate(PN.nl[n], PN.ok[n])
    for n in (5, 20, 60, 200):
        b[f"ab{n}"] = rate(*PN.ab[n])
    r1 = PN.r1[mem]
    k1 = r1.notna().sum(axis=1)
    b["up1"] = ((r1 > 0).sum(axis=1) / k1).where(k1 >= minn)
    b["n"] = k1
    rr = PN.r20[mem]
    b["disp20"] = rr.std(axis=1).where(rr.notna().sum(axis=1) >= 3)
    dv = PN.dv[mem].sum(axis=1, min_count=1)
    b["dvg5"] = dv.rolling(5).mean() / dv.rolling(20).mean() - 1
    b["dvg20"] = dv.rolling(20).mean() / dv.rolling(60).mean() - 1
    vv = PN.V[mem].sum(axis=1, min_count=1)
    b["vg5"] = vv.rolling(5).mean() / vv.rolling(20).mean() - 1
    b["atrp"] = PN.atrp[mem].mean(axis=1)
    b["adv"] = dv.rolling(20).mean()
    b["net20"] = b["nh20"] - b["nl20"]
    b["net20chg5"] = b["net20"] - b["net20"].shift(5)
    b["net52"] = b["nh252"] - b["nl252"]
    s5 = lambda c: b[c].rolling(5, min_periods=3).mean()
    b["dNH"] = s5("nh20") - s5("nh20").shift(10)
    b["dNL"] = s5("nl20") - s5("nl20").shift(10)
    b["dUP"] = s5("up1") - s5("up1").shift(10)
    b["dAB20"] = b["ab20"] - b["ab20"].shift(10)
    return b

def ew_index(PN, mem, minn):
    r = PN.r1[mem]
    k = r.notna().sum(axis=1)
    m = r.mean(axis=1)
    ok = k >= minn
    if not ok.any():
        return None
    first = ok.idxmax()
    rr = m.where(k >= 1, 0.0).loc[first:]
    idx = (1 + rr.fillna(0)).cumprod()
    return idx.reindex(PN.C.index)

# ───────────────────────── 이벤트 스터디 ─────────────────────────
def window_table(P, B):
    """각 거래일 t를 D로 볼 때의 구간 수익·초과·구간 최대낙폭 (넘파이 배열)."""
    P = P.astype(float)
    B = B.astype(float)
    out = {}
    for k in PRE:
        s, e = P.shift(k + 1), P.shift(1)
        r = e / s - 1
        rb = B.shift(1) / B.shift(k + 1) - 1
        mn = P.rolling(k, min_periods=k).min().shift(1)
        out[f"D-{k}"] = (r.values, (r - rb).values, np.minimum(mn / s - 1, 0).values)
    r = P / P.shift(1) - 1
    out["D"] = (r.values, (r - (B / B.shift(1) - 1)).values, np.minimum(r, 0).values)
    for k in POST:
        r = P.shift(-k) / P - 1
        rb = B.shift(-k) / B - 1
        mn = P.rolling(k, min_periods=k).min().shift(-k)
        out[f"D+{k}"] = (r.values, (r - rb).values, np.minimum(mn / P - 1, 0).values)
    return out

def summarize(x, ex, mdd, typ, k):
    msk = ~np.isnan(x)
    x, ex, mdd = x[msk], ex[msk], mdd[msk]
    n = len(x)
    if n < 3:
        return None
    m, sd = x.mean(), x.std(ddof=1)
    neff = n if k <= SPACING[typ] else max(2.0, n * SPACING[typ] / k)
    se = sd / math.sqrt(neff)
    tc = sst.t.ppf(0.975, max(1, neff - 1))
    exv = ex[~np.isnan(ex)]
    return dict(n=n, mean=pct(m), med=pct(np.median(x)), up=rnd((x > 0).mean() * 100, 1), dn=rnd((x < 0).mean() * 100, 1),
                ex=pct(exv.mean()) if len(exv) else None, mdd=pct(mdd.mean()), mddw=pct(mdd.min()), sd=pct(sd),
                lo=pct(m - tc * se), hi=pct(m + tc * se), neff=rnd(neff, 1), se=se, raw_mean=m)

def boot_mean_ci(x, reps=2000, seed=0):
    x = x[~np.isnan(x)]
    if len(x) < 5:
        return None, None
    rng = np.random.default_rng(seed)
    mm = x[rng.integers(0, len(x), (reps, len(x)))].mean(axis=1)
    return pct(np.quantile(mm, .025)), pct(np.quantile(mm, .975))

def wilson(k, n, z=1.96):
    if not n:
        return None, None
    p = k / n
    d = 1 + z * z / n
    c = (p + z * z / (2 * n)) / d
    h = z * math.sqrt(p * (1 - p) / n + z * z / (4 * n * n)) / d
    return rnd((c - h) * 100, 1), rnd((c + h) * 100, 1)

def bh(ps):
    ps = np.asarray([1.0 if p is None or not np.isfinite(p) else p for p in ps], float)
    n = len(ps)
    if n == 0:
        return []
    o = np.argsort(ps)
    q = np.empty(n)
    run = 1.0
    for i in range(n - 1, -1, -1):
        j = o[i]
        run = min(run, ps[j] * n / (i + 1))
        q[j] = run
    return q

def auc(y, s):
    y, s = np.asarray(y), np.asarray(s)
    m = ~np.isnan(s) & ~np.isnan(y)
    y, s = y[m], s[m]
    p, n = (y == 1).sum(), (y == 0).sum()
    if p < 3 or n < 3:
        return None
    r = sst.rankdata(s)
    return (r[y == 1].sum() - p * (p + 1) / 2) / (p * n)

def ridge_logit(X, y, lam=1.0, it=50):
    X1 = np.c_[np.ones(len(X)), X]
    w = np.zeros(X1.shape[1])
    R = lam * np.eye(X1.shape[1])
    R[0, 0] = 0
    for _ in range(it):
        z = np.clip(X1 @ w, -30, 30)
        p = 1 / (1 + np.exp(-z))
        g = X1.T @ (p - y) + R @ w
        Hs = X1.T @ (X1 * (p * (1 - p))[:, None]) + R
        try:
            st = np.linalg.solve(Hs, g)
        except np.linalg.LinAlgError:
            break
        w -= st
        if np.abs(st).max() < 1e-7:
            break
    return w

def predict_logit(w, X):
    return 1 / (1 + np.exp(-np.clip(np.c_[np.ones(len(X)), X] @ w, -30, 30)))

# ───────────────────────── 옵션 ─────────────────────────
def bs_greeks(S, K, T, iv, r, call):
    T = np.maximum(T, 1 / 365)
    iv = np.clip(iv, 0.01, 5)
    d1 = (np.log(S / K) + (r + iv * iv / 2) * T) / (iv * np.sqrt(T))
    pdf = np.exp(-d1 * d1 / 2) / np.sqrt(2 * np.pi)
    gamma = pdf / (S * iv * np.sqrt(T))
    delta = sst.norm.cdf(d1) if call else sst.norm.cdf(d1) - 1
    return delta, gamma

def bs_price(S, K, T, sig, r, call):
    T = np.maximum(T, 1 / 365)
    sq = sig * np.sqrt(T)
    d1 = (np.log(S / K) + (r + sig * sig / 2) * T) / sq
    d2 = d1 - sq
    if call:
        return S * sst.norm.cdf(d1) - K * np.exp(-r * T) * sst.norm.cdf(d2)
    return K * np.exp(-r * T) * sst.norm.cdf(-d2) - S * sst.norm.cdf(-d1)

def bs_iv(px, S, K, T, r, call, lo=0.01, hi=5.0, it=50):
    """옵션 가격 → 내재변동성(벡터 이분법). 가능한 가격 범위를 벗어나면 NaN."""
    px = np.asarray(px, float)
    K = np.asarray(K, float)
    a = np.full(px.shape, lo)
    b = np.full(px.shape, hi)
    with np.errstate(all="ignore"):
        ok = np.isfinite(px) & (px > 0)
        ok &= px >= bs_price(S, K, T, a, r, call) - 1e-9
        ok &= px <= bs_price(S, K, T, b, r, call) + 1e-9
        for _ in range(it):
            m = (a + b) / 2
            up = bs_price(S, K, T, m, r, call) > px
            b = np.where(up, m, b)
            a = np.where(up, a, m)
    return np.where(ok, (a + b) / 2, np.nan)

def clean_chain(df, S, T, r, call, asof):
    """야후 impliedVolatility는 장 마감 뒤 1/64·3/128·1/32 같은 계산 실패값을 준다
    (2026-12-15 03:25 ET 실측: SPY 12/18물 1.6%, 실현 27.8%). 그래서 야후 IV는 쓰지 않고
    호가 중간값(없으면 마지막 완결 거래일에 체결된 가격)에서 IV를 직접 역산한다."""
    d = df.copy()
    for c in ("openInterest", "volume", "strike", "bid", "ask", "lastPrice"):
        d[c] = pd.to_numeric(d[c], errors="coerce") if c in d else np.nan
    d["openInterest"] = d["openInterest"].fillna(0)
    d["volume"] = d["volume"].fillna(0)
    d = d[d["strike"] > 0].copy()
    d["iv"] = np.nan
    d["src"] = ""
    if not len(d):
        return d
    q = (d["bid"] > 0) & (d["ask"] > 0) & (d["ask"] >= d["bid"]) & ((d["ask"] - d["bid"]) <= 0.25 * (d["ask"] + d["bid"]))   # 호가 폭 ≤ 중간값의 50%
    fresh = pd.Series(True, index=d.index)
    if "lastTradeDate" in d:
        ltd = pd.to_datetime(d["lastTradeDate"], errors="coerce", utc=True)
        fresh = (ltd.dt.tz_convert("America/New_York").dt.tz_localize(None).dt.normalize() >= asof).fillna(False)
    last_ok = fresh & (d["lastPrice"] > 0)
    px = np.where(q, (d["bid"] + d["ask"]) / 2, np.where(last_ok, d["lastPrice"], np.nan)).astype(float)
    K = d["strike"].values.astype(float)
    with np.errstate(all="ignore"):
        iv = bs_iv(px, S, K, T, r, call)
        intr = np.maximum(S - K * np.exp(-r * T), 0) if call else np.maximum(K * np.exp(-r * T) - S, 0)
        keep = (np.abs(np.log(K / S)) < 0.5) & ((px - intr) >= 0.01)
    iv = np.where(keep, iv, np.nan)
    d["iv"] = iv
    d["src"] = np.where(np.isnan(iv), "", np.where(q.values, "mid", "last"))
    return d

def options_analysis(t, chains, S, target, asof, r, adv, cap, rv20):
    res = {"ticker": t, "spot": rnd(S, 4)}
    exps = sorted(chains)
    T0 = None
    for e in exps:
        if abs((e - target).days) <= 1:
            T0 = e
    # 1) 만기별 정리 + 스마일(OTM 풋 K≤S, OTM 콜 K≥S의 역산 IV — 유동성이 있는 쪽)
    prep, atm = {}, {}
    n_mid = n_last = 0
    for e in exps:
        Ty = max((e - asof).days, 1) / 365          # 마지막 완결 거래일 종가 → 만기일 종가(달력일)
        c = clean_chain(chains[e][0], S, Ty, r, True, asof)
        p = clean_chain(chains[e][1], S, Ty, r, False, asof)
        pts = pd.concat([p.loc[(p["strike"] <= S * 1.02) & p["iv"].notna(), ["strike", "iv"]],
                         c.loc[(c["strike"] >= S * 0.98) & c["iv"].notna(), ["strike", "iv"]]])
        sm = pts.groupby("strike")["iv"].median().sort_index() if len(pts) else pd.Series(dtype=float)
        sm = sm if len(sm) >= 3 and sm.index.min() <= S <= sm.index.max() else None
        if sm is not None:
            atm[e] = float(np.interp(S, sm.index.values, sm.values))
        n_mid += int((c["src"] == "mid").sum() + (p["src"] == "mid").sum())
        n_last += int((c["src"] == "last").sum() + (p["src"] == "last").sum())
        prep[e] = [Ty, c, p, sm]
    # 2) 스마일이 없는 만기는 가장 가까운 만기의 ATM IV로 평평하게 채운다. 자기 스마일이 있는 OI 비중을 따로 보고.
    oi_all = oi_own = 0.0
    for e in exps:
        Ty, c, p, sm = prep[e]
        oi_e = float(c["openInterest"].sum() + p["openInterest"].sum())
        oi_all += oi_e
        if sm is not None:
            xs, ys = sm.index.values, sm.values
            c["ivf"] = np.interp(c["strike"].values, xs, ys) if len(c) else []
            p["ivf"] = np.interp(p["strike"].values, xs, ys) if len(p) else []
            oi_own += oi_e
        else:
            v = atm[min(atm, key=lambda x: abs((x - e).days))] if atm else np.nan
            c["ivf"] = v
            p["ivf"] = v
    greeks_ok = bool(atm) and oi_all > 0 and oi_own / oi_all >= 0.3
    res["iv_cov"] = pct(oi_own / oi_all, 0) if oi_all else None
    res["iv_src"] = ("호가 중간값" if n_mid >= n_last else "마지막 완결 거래일 체결가") if (n_mid + n_last) else None
    res["greeks_ok"] = greeks_ok
    tot_oi_n = tot_oi = t0_oi_n = 0.0
    call_oi = put_oi = call_vol = put_vol = 0.0
    t0c = t0p = t0cv = t0pv = 0.0
    agg = {}
    gexA = gexB = gexD = dexA = dexB = 0.0
    grid = np.linspace(S * 0.8, S * 1.2, 41)
    profA = np.zeros_like(grid)
    profB = np.zeros_like(grid)
    profD = np.zeros_like(grid)
    notional = dnotional = 0.0
    for e in exps:
        Ty, c, p, sm = prep[e]
        oi_c, oi_p = c["openInterest"].sum(), p["openInterest"].sum()
        call_oi += oi_c
        put_oi += oi_p
        call_vol += c["volume"].sum()
        put_vol += p["volume"].sum()
        tot_oi += oi_c + oi_p
        tot_oi_n += (oi_c + oi_p) * 100 * S
        if e == T0:
            t0c, t0p, t0cv, t0pv = oi_c, oi_p, c["volume"].sum(), p["volume"].sum()
            t0_oi_n = (oi_c + oi_p) * 100 * S
        for d, call in ((c, True), (p, False)):
            if not len(d):
                continue
            K, oi = d["strike"].values.astype(float), d["openInterest"].values.astype(float)
            notional += (oi * 100 * S).sum()
            for k_, o_ in zip(K, oi):
                a = agg.setdefault(round(float(k_), 4), [0.0, 0.0])
                a[0 if call else 1] += o_
            iv = np.asarray(d["ivf"].values, float)
            m = np.isfinite(iv)
            if not greeks_ok or not m.any():
                continue
            K, oi, iv = K[m], oi[m], iv[m]
            dl, gm = bs_greeks(S, K, Ty, iv, r, call)
            dnotional += (oi * 100 * S * np.abs(dl)).sum()
            g1 = (gm * oi * 100 * S * S * 0.01).sum()          # 1% 움직임당 달러 감마
            sgn_a = 1 if call else -1                            # A: 딜러 콜 롱·풋 숏
            gexA += sgn_a * g1
            gexB += -g1                                          # B: 딜러 전부 숏
            otm = (K > S) if call else (K < S)
            gexD += -(gm[otm] * oi[otm] * 100 * S * S * 0.01).sum()   # D: OTM만 딜러 숏, ITM은 중립
            v = (dl * oi * 100 * S).sum()                        # 달러 델타(풋은 음수)
            dexA += v if call else -v                            # A: 콜 롱 → +콜 델타, 풋 숏 → −풋 델타
            dexB -= v                                            # B: 전부 숏
            for j, Sx in enumerate(grid):
                _, gx = bs_greeks(Sx, K, Ty, iv, r, call)
                vv = gx * oi * 100 * Sx * Sx * 0.01
                profA[j] += sgn_a * vv.sum()
                profB[j] += -vv.sum()
                o2 = (K > Sx) if call else (K < Sx)
                profD[j] += -vv[o2].sum()
    # 3) 기간구조·30일 스큐(스마일이 0.9S~1.1S를 덮는 만기만 — 바깥으로 늘리지 않는다)
    term = [[e.strftime("%Y-%m-%d"), (e - asof).days, pct(atm[e], 1)] for e in exps if e in atm][:10]
    skew30 = best30 = None
    for e in exps:
        sm = prep[e][3]
        dte = (e - asof).days
        if sm is None or not (14 <= dte <= 60) or sm.index.min() > S * 0.9 or sm.index.max() < S * 1.1:
            continue
        if best30 is None or abs(dte - 30) < abs(best30 - 30):
            best30 = dte
            skew30 = float(np.interp(S * 0.9, sm.index.values, sm.values) - np.interp(S * 1.1, sm.index.values, sm.values))
    G = lambda v: rnd(v, 0) if greeks_ok else None
    GA = lambda v, dd=2: pct(v / adv, dd) if (greeks_ok and adv) else None
    res.update(exp_target=T0.strftime("%Y-%m-%d") if T0 is not None else None, n_exp=len(exps),
               oi_total=int(tot_oi), oi_call=int(call_oi), oi_put=int(put_oi), vol_call=int(call_vol), vol_put=int(put_vol),
               pcr_oi=rnd(put_oi / call_oi, 3) if call_oi else None, pcr_vol=rnd(put_vol / call_vol, 3) if call_vol else None,
               t0_oi_call=int(t0c), t0_oi_put=int(t0p), t0_pcr_oi=rnd(t0p / t0c, 3) if t0c else None,
               t0_pcr_vol=rnd(t0pv / t0cv, 3) if t0cv else None,
               t0_share=pct(t0_oi_n / tot_oi_n, 1) if tot_oi_n else None,
               notional=rnd(notional, 0), delta_notional=G(dnotional),
               notional_adv=rnd(notional / adv, 2) if adv else None, notional_cap=pct(notional / cap, 2) if cap else None,
               gexA=G(gexA), gexB=G(gexB), gexD=G(gexD), gexA_adv=GA(gexA), gexB_adv=GA(gexB), gexD_adv=GA(gexD),
               dexA=G(dexA), dexB=G(dexB), dexA_adv=GA(dexA, 1),
               term=term, skew30=pct(skew30, 1) if skew30 is not None else None, skew_dte=best30,
               rv20=pct(rv20, 1))
    # 감마 플립(시나리오 A 0 교차 중 현재가에 가장 가까운 것)
    flips = []
    if greeks_ok:
        for j in range(len(grid) - 1):
            if profA[j] == 0 or np.sign(profA[j]) != np.sign(profA[j + 1]):
                x = grid[j] + (grid[j + 1] - grid[j]) * abs(profA[j]) / (abs(profA[j]) + abs(profA[j + 1]) + 1e-12)
                flips.append(x)
    res["flipA"] = rnd(min(flips, key=lambda x: abs(x - S)), 2) if flips else None
    res["flipA_gap"] = pct(res["flipA"] / S - 1, 1) if res["flipA"] else None
    res["prof"] = {"x": [rnd(x, 2) for x in grid], "A": [rnd(v / 1e6, 3) for v in profA], "B": [rnd(v / 1e6, 3) for v in profB],
                   "D": [rnd(v / 1e6, 3) for v in profD]} if greeks_ok else None
    # 만기 T0 행사가 분포·벽·맥스페인(OI만 쓰므로 IV와 무관)
    if T0 is not None:
        Ty, c, p, sm = prep[T0]
        ks = sorted(set(c["strike"]).union(set(p["strike"])))
        co = c.groupby("strike")["openInterest"].sum()
        po = p.groupby("strike")["openInterest"].sum()
        band = [k for k in ks if S * 0.75 <= k <= S * 1.25]
        res["strikes"] = [[rnd(k, 2), int(co.get(k, 0)), int(po.get(k, 0))] for k in band]
        if len(co) and co.max() > 0:
            res["call_wall"] = rnd(co.idxmax(), 2)
            res["call_wall_gap"] = pct(co.idxmax() / S - 1, 1)
        if len(po) and po.max() > 0:
            res["put_wall"] = rnd(po.idxmax(), 2)
            res["put_wall_gap"] = pct(po.idxmax() / S - 1, 1)
        tot = (co.add(po, fill_value=0)).sort_values(ascending=False)
        res["top_strikes"] = [[rnd(k, 2), int(v), pct(k / S - 1, 1)] for k, v in tot.head(3).items()]
        best, bp = None, None
        for K in ks:
            pain = ((K - co.index.values).clip(min=0) * co.values).sum() + ((po.index.values - K).clip(min=0) * po.values).sum()
            if bp is None or pain < bp:
                best, bp = K, pain
        res["max_pain"] = rnd(best, 2)
        res["max_pain_gap"] = pct(best / S - 1, 1) if best else None
        res["iv_t0"] = pct(atm[T0], 1) if T0 in atm else None
        res["iv_rv"] = rnd(res["iv_t0"] - res["rv20"], 1) if res.get("iv_t0") is not None and res.get("rv20") is not None else None
        nx = [e for e in exps if e > T0]
        if nx:
            e1 = nx[0]
            res["next_exp"] = e1.strftime("%Y-%m-%d")
            res["next_oi"] = int(prep[e1][1]["openInterest"].sum() + prep[e1][2]["openInterest"].sum())
    return res

# ───────────────────────── 본체 ─────────────────────────
def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--out", required=True)
    ap.add_argument("--audit")
    ap.add_argument("--oilog", default="backtest/opex-oi-log.json")
    ap.add_argument("--selftest", action="store_true")
    a = ap.parse_args()
    os.makedirs(a.out, exist_ok=True)
    SYN = a.selftest
    now_utc = dt.datetime.now(dt.timezone.utc)
    from zoneinfo import ZoneInfo
    now_et = now_utc.astimezone(ZoneInfo("America/New_York"))
    sess_all = nyse_sessions(START, "2030-12-31")
    today = pd.Timestamp(now_et.date())
    complete = sess_all[sess_all < today] if (today in sess_all and now_et.time() < dt.time(16, 20)) else sess_all[sess_all <= today]
    sess = complete
    exps_all = expirations(sess_all)
    qexp_future = [e for e, q, _ in exps_all if q and e > sess[-1]]
    target = qexp_future[0] if qexp_future else None
    log(f"기준: 마지막 완결 거래일 {sess[-1].date()} · 다음 분기 만기 {target.date() if target is not None else None} · ET {now_et:%Y-%m-%d %H:%M}")

    stocks = sorted({s for th in THEMES for s in th["stocks"]})
    etfs = sorted({e for th in THEMES for e in th["etf"]})
    allt = sorted(set(stocks + etfs + DISCOVERY + FOREIGN_MKT + BENCH + MACRO + HOUSING))
    t0 = time.time()
    frames = fetch_prices(allt, START, SYN, sess)
    log(f"가격 수집 {len(frames)}/{len(allt)} · {time.time() - t0:.0f}s")
    missing = sorted(set(allt) - set(frames))
    def panel(field):
        return pd.DataFrame({t: f[field].reindex(sess) for t, f in frames.items() if field in f}, index=sess).astype(float)
    C, H, L, V = panel("Close"), panel("High"), panel("Low"), panel("Volume")
    # 오늘 장중 봉이 섞이지 않도록 마지막 완결 거래일에서 자른다(위 sess가 이미 잘려 있음)
    asof = sess[-1]
    if "SPY" not in C or C["SPY"].iloc[-1] != C["SPY"].iloc[-1]:
        # 야후가 마지막 날을 아직 안 줬으면 한 칸 당긴다
        last_ok = C["SPY"].last_valid_index()
        C, H, L, V = (x.loc[:last_ok] for x in (C, H, L, V))
        sess = C.index
        asof = sess[-1]
    spy, qqq = C["SPY"], C["QQQ"]
    caps = fetch_caps([t for t in stocks if t in C.columns], SYN)
    log(f"시가총액 {len(caps)}/{len(stocks)}")
    fred, fred_src = fetch_fred(SYN, C.get("^TNX"))
    PN = Panels(C, H, L, V)

    # 컨트롤 변수
    vix = C.get("^VIX")
    tnx = C.get("^TNX")
    if tnx is not None and tnx.median() > 20:
        tnx = tnx / 10
    dxy = C.get("DX-Y.NYB")
    irx = C.get("^IRX")
    r_free = float(irx.dropna().iloc[-1]) / 100 if irx is not None and irx.notna().any() else 0.04
    r_free = 0.04 if (SYN or not (0 <= r_free <= 0.2)) else r_free   # 합성 ^IRX·이상값 방어(IV 역산에 쓰인다)
    fomc = pd.DatetimeIndex(pd.to_datetime(FOMC))
    pos = pd.Series(np.arange(len(sess)), index=sess)
    fomc_pos = [pos.index.get_indexer([d], method="bfill")[0] for d in fomc if d <= sess[-1]]
    fomc_near = np.zeros(len(sess), bool)
    for p_ in fomc_pos:
        if p_ >= 0:
            fomc_near[max(0, p_ - 5):p_ + 6] = True

    # 만기 분류
    typ = np.array(["N"] * len(sess), dtype=object)
    exp_rows = []
    for e, q, tf in exps_all:
        if e in pos.index:
            typ[pos[e]] = "Q" if q else "M"
    wd = sess.weekday
    for i in range(len(sess)):
        if typ[i] == "N" and wd[i] == 4:
            typ[i] = "F"
    ext_mask = sess >= pd.Timestamp(EXT0)
    qpast = [e for e, q, _ in exps_all if q and e <= sess[-1]]
    cur_exp = target
    if qpast and sess_all.get_loc(sess[-1]) - sess_all.get_loc(qpast[-1]) <= 20:
        cur_exp = qpast[-1]          # 만기 후 20거래일까지는 지난 만기를 '현재 만기'로 본다(모니터링)
    main_mask = sess >= pd.Timestamp(MAIN0)

    # 테마 구축
    themes_out, TS = [], {}
    for th in THEMES:
        mem = [s for s in th["stocks"] if s in C.columns and s not in LEVERAGED and C[s].notna().sum() > 30]
        mem_noadr = [s for s in mem if s not in ADR and s not in FOREIGN]
        minn = 3 if len(mem) >= 4 else 2
        ew = ew_index(PN, mem, minn) if len(mem) >= 2 else None
        etf = next((e for e in th["etf"] if e in C.columns and C[e].notna().sum() > 60), None)
        cand = []
        if etf:
            cand.append(("ETF:" + etf, C[etf]))
        if ew is not None:
            cand.append((f"동일가중 {len(mem)}종목", ew))
        if not cand:
            log("  테마 제외(자료 없음):", th["name"])
            continue
        # 이력이 더 긴 쪽을 가격 시계열로 쓴다(동률이면 ETF — 생존 편향 없음)
        fv = lambda s_: -s_.first_valid_index().value if s_.first_valid_index() is not None else -float("inf")
        src, P = max(cand, key=lambda x: (fv(x[1]), x[0].startswith("ETF")))
        P = P.astype(float)
        M = series_metrics(P, spy, qqq)
        B = theme_breadth(PN, mem, minn)
        # 시총가중(현재 시총 고정 — 근사) vs 동일가중 20일 괴리
        w = {s: caps[s] for s in mem if s in caps}
        cw20 = ew20 = None
        if len(w) >= 2:
            r20 = PN.r20.loc[asof, list(w)]
            ww = pd.Series(w)[r20.notna()]
            if ww.sum() > 0:
                cw20 = float((r20.dropna() * ww).sum() / ww.sum())
                ew20 = float(r20.dropna().mean())
        TS[th["key"]] = dict(P=P, M=M, B=B, mem=mem, src=src)
        hist_start = P.first_valid_index()
        flags = []
        if hist_start is not None and hist_start > pd.Timestamp("2021-06-30"):
            flags.append("신규(이력 짧음)")
        if len(mem) and sum(1 for s in mem if C[s].first_valid_index() is not None and C[s].first_valid_index() <= pd.Timestamp("2019-01-01")) < max(2, len(mem) // 2):
            flags.append("구성종목 이력 짧음")
        top = sorted(mem, key=lambda s: -caps.get(s, 0))[:3]
        themes_out.append(dict(key=th["key"], name=th["name"], src=src, etf=etf, members=mem, n_members=len(mem),
                               adr=[s for s in mem if s in ADR], foreign=[s for s in mem if s in FOREIGN],
                               missing=[s for s in th["stocks"] if s not in C.columns], top=top, note=th.get("note"),
                               hist_start=str(hist_start.date()) if hist_start is not None else None, flags=flags,
                               cw20=pct(cw20), ew20=pct(ew20), cwew_gap=pct(cw20 - ew20) if cw20 is not None and ew20 is not None else None,
                               noadr_members=mem_noadr))
        # ADR 제외판(순위 변화 확인용)
        if len(mem_noadr) != len(mem) and len(mem_noadr) >= 2 and not src.startswith("ETF"):
            ew2 = ew_index(PN, mem_noadr, 3 if len(mem_noadr) >= 4 else 2)
            if ew2 is not None:
                TS[th["key"]]["P_noadr"] = ew2
    log(f"테마 {len(themes_out)}개 구성")

    # ── 1) 현재 지표 ──
    def cur(key):
        z = TS[key]
        m, b = z["M"].loc[asof], z["B"].loc[asof] if len(z["B"].columns) else pd.Series(dtype=float)
        g = lambda s, c: (None if c not in s or pd.isna(s[c]) else float(s[c]))
        return {**{c: g(m, c) for c in z["M"].columns}, **{c: g(b, c) for c in z["B"].columns}}
    CUR = {t["key"]: cur(t["key"]) for t in themes_out}

    # ── 2) 이벤트 스터디 ──
    WT = {}
    for t in themes_out:
        WT[t["key"]] = window_table(TS[t["key"]]["P"], spy)
    for b in ("SPY", "QQQ", "IWM"):
        WT["@" + b] = window_table(C[b], spy)
    def es_table(key, mask):
        tab = {}
        for ty in TYPES:
            sel = (typ == ty) & mask
            row = {}
            for w in WINS:
                k = 0 if w == "D" else int(w[2:])
                r, ex, md = WT[key][w]
                s = summarize(r[sel], ex[sel], md[sel], ty, max(k, 1))
                if s:
                    if ty == "Q":
                        s["blo"], s["bhi"] = boot_mean_ci(r[sel])
                    row[w] = s
            tab[ty] = row
        return tab
    ES = {}
    for key in list(WT):
        ES[key] = {"ext": es_table(key, ext_mask), "main": es_table(key, main_mask)}
    # 분기 만기 고유 효과 검정(Q vs M·F·N) — 시장(SPY·QQQ·IWM) / 테마별
    tests = []
    for key in WT:
        for per in ("ext", "main"):
            for w in WINS:
                q = ES[key][per]["Q"].get(w)
                if not q:
                    continue
                for other in ("M", "F", "N"):
                    o = ES[key][per][other].get(w)
                    if not o:
                        continue
                    d = q["raw_mean"] - o["raw_mean"]
                    se = math.sqrt(q["se"] ** 2 + o["se"] ** 2)
                    z = d / se if se > 0 else 0
                    p = 2 * (1 - sst.norm.cdf(abs(z)))
                    tests.append(dict(key=key, per=per, w=w, vs=other, diff=pct(d), z=rnd(z, 2), p=p, nq=q["n"], no=o["n"]))
    for fam in ("@", "t"):
        idx = [i for i, x in enumerate(tests) if (x["key"].startswith("@")) == (fam == "@")]
        qv = bh([tests[i]["p"] for i in idx])
        for i, qq in zip(idx, qv):
            tests[i]["q"] = rnd(qq, 4)
            tests[i]["p"] = rnd(tests[i]["p"], 4)
    sig_mkt = [x for x in tests if x["key"].startswith("@") and x.get("q") is not None and x["q"] < 0.10]
    sig_th = [x for x in tests if not x["key"].startswith("@") and x.get("q") is not None and x["q"] < 0.10]
    n_th_tests = sum(1 for x in tests if not x["key"].startswith("@"))
    log(f"고유 효과 검정 {len(tests)}건 · 시장 유의(q<.10) {len(sig_mkt)} · 테마 유의 {len(sig_th)}/{n_th_tests}")

    # ── 3) 가설 패널(테마 × 만기) ──
    FEATS = ["pre20ex", "pre5", "rsi", "z20", "dNH", "dNL", "dUP", "ab20", "acc", "dvg5", "disp20", "dd52", "negdiv", "posdiv", "r60", "rs20chg"]
    CTRL = ["vix", "d10y", "ddxy", "spy60", "fomc", "dec"]
    rows = []
    vix_s = vix.reindex(sess) if vix is not None else pd.Series(np.nan, index=sess)
    d10y = (tnx - tnx.shift(20)).reindex(sess) if tnx is not None else pd.Series(np.nan, index=sess)
    ddxy = (dxy.pct_change(20, fill_method=None)).reindex(sess) if dxy is not None else pd.Series(np.nan, index=sess)
    spy60 = spy.pct_change(60, fill_method=None)
    for t in themes_out:
        key = t["key"]
        z = TS[key]
        M, Bd = z["M"], z["B"]
        P = z["P"].values
        r1 = pd.Series(P, index=sess).pct_change(fill_method=None).values
        W = WT[key]
        has_b = "nh20" in Bd.columns
        for i in np.where(((typ == "Q") | (typ == "M")) & ext_mask)[0]:
            if i < 25 or np.isnan(P[i - 1]) or np.isnan(P[i - 21]):
                continue
            j = i - 1
            f = dict(theme=key, i=int(i), date=str(sess[i].date()), q=int(typ[i] == "Q"), month=int(sess[i].month))
            f["pre20ex"] = W["D-20"][1][i]
            f["pre20"] = W["D-20"][0][i]
            f["pre10"] = W["D-10"][0][i]
            f["pre5"] = W["D-5"][0][i]
            for c in ("rsi", "z20", "acc", "r60", "rs20chg", "dd52", "ma200", "r120"):
                f[c] = float(M[c].iloc[j]) if not pd.isna(M[c].iloc[j]) else np.nan
            for c in ("dNH", "dNL", "dUP", "ab20", "dvg5", "disp20", "nh20", "nl20"):
                f[c] = float(Bd[c].iloc[j]) if has_b and c in Bd and not pd.isna(Bd[c].iloc[j]) else np.nan
            f["negdiv"] = float(f["pre10"] > 0 and f["dNH"] < 0) if not np.isnan(f["dNH"]) else np.nan
            f["posdiv"] = float(f["pre10"] < 0 and f["dNL"] < 0 and (f["dUP"] > 0 or f["dvg5"] > 0)) if not np.isnan(f["dNL"]) else np.nan
            f["vix"] = vix_s.iloc[j]
            f["d10y"] = d10y.iloc[j]
            f["ddxy"] = ddxy.iloc[j]
            f["spy60"] = spy60.iloc[j]
            f["fomc"] = float(fomc_near[i])
            f["dec"] = float(sess[i].month == 12)
            for k in POST:
                f[f"post{k}"] = W[f"D+{k}"][0][i]
                f[f"post{k}ex"] = W[f"D+{k}"][1][i]
            f["d0"] = W["D"][0][i]
            if i + 5 < len(P) and i >= 6:
                a_, b_ = np.nanstd(r1[i + 1:i + 6]), np.nanstd(r1[i - 5:i])
                f["volratio"] = a_ / b_ if b_ > 0 else np.nan
            else:
                f["volratio"] = np.nan
            rows.append(f)
    PNL = pd.DataFrame(rows)
    PNL = PNL[PNL["post5"].notna() | (PNL["date"] >= str(sess[-30].date()))]
    QP = PNL[PNL["q"] == 1].copy()
    log(f"가설 패널: 분기 {len(QP)}행 · 전체(월간 포함) {len(PNL)}행 · 분기 만기 {QP['date'].nunique()}회")

    def fm_ic(df, feat, out):
        ics = []
        for d, g in df.groupby("date"):
            g = g[[feat, out]].dropna()
            if len(g) >= 6 and g[feat].nunique() > 2:
                ics.append(sst.spearmanr(g[feat], g[out])[0])
        ics = np.array([x for x in ics if np.isfinite(x)])
        if len(ics) < 6:
            return None
        m, s = ics.mean(), ics.std(ddof=1)
        tt = m / (s / math.sqrt(len(ics))) if s > 0 else 0
        return dict(ic=rnd(m, 4), t=rnd(tt, 2), p=2 * (1 - sst.t.cdf(abs(tt), len(ics) - 1)), n=len(ics),
                    half=[rnd(ics[:len(ics) // 2].mean(), 3), rnd(ics[len(ics) // 2:].mean(), 3)])

    def ev_boot_diff(df, flag, out, reps=2000):
        d = df[[flag, out, "date"]].dropna()
        a, b = d[d[flag] == 1], d[d[flag] == 0]
        if len(a) < 5 or len(b) < 5:
            return None
        dates = d["date"].unique()
        rng = np.random.default_rng(3)
        g = {k: v for k, v in d.groupby("date")}
        diffs = []
        for _ in range(reps):
            pick = pd.concat([g[x] for x in rng.choice(dates, len(dates))])
            aa, bb = pick[pick[flag] == 1][out], pick[pick[flag] == 0][out]
            if len(aa) and len(bb):
                diffs.append(aa.mean() - bb.mean())
        diffs = np.array(diffs)
        obs = a[out].mean() - b[out].mean()
        p = 2 * min((diffs <= 0).mean(), (diffs >= 0).mean())
        return dict(n1=len(a), n0=len(b), m1=pct(a[out].mean()), m0=pct(b[out].mean()), diff=pct(obs),
                    lo=pct(np.quantile(diffs, .025)), hi=pct(np.quantile(diffs, .975)), p=max(p, 1 / reps),
                    up1=rnd((a[out] > 0).mean() * 100, 1), up0=rnd((b[out] > 0).mean() * 100, 1))

    H = {}
    # ① 강세 지속 · ③ 약세 반등 (분기 만기, 만기 전 20일 초과수익 3분위)
    for k in (3, 5, 10, 20):
        H.setdefault("h1", {})[f"ic{k}"] = fm_ic(QP, "pre20ex", f"post{k}ex")
    QP["terc"] = QP.groupby("date")["pre20ex"].transform(lambda s: pd.qcut(s.rank(method="first"), 3, labels=False) if s.notna().sum() >= 6 else np.nan)
    QP["top"] = (QP["terc"] == 2).astype(float).where(QP["terc"].notna())
    QP["bot"] = (QP["terc"] == 0).astype(float).where(QP["terc"].notna())
    for k in (5, 10, 20):
        H["h1"][f"top{k}"] = ev_boot_diff(QP, "top", f"post{k}ex")
        H.setdefault("h3", {})[f"bot{k}"] = ev_boot_diff(QP, "bot", f"post{k}")
    # ② 과열 반전
    QP["over"] = (((QP["rsi"] >= 70) | (QP["z20"] >= 2)).astype(float)).where(QP["rsi"].notna())
    for k in (5, 10, 20):
        H.setdefault("h2", {})[f"over{k}"] = ev_boot_diff(QP, "over", f"post{k}ex")
    # ⑤ 부정 다이버전스 · ⑥ 긍정 다이버전스
    for k in (5, 10):
        H.setdefault("h5", {})[f"neg{k}"] = ev_boot_diff(QP, "negdiv", f"post{k}ex")
        H.setdefault("h6", {})[f"pos{k}"] = ev_boot_diff(QP, "posdiv", f"post{k}")
    # ⑧ 지속 기간: 분기 만기 후 누적(시장·테마 평균) − 일반 거래일 기준선
    dur = {}
    for key in ("@SPY", "@QQQ", "@IWM"):
        rr = []
        for k in POST:
            q, n_ = ES[key]["ext"]["Q"].get(f"D+{k}"), ES[key]["ext"]["N"].get(f"D+{k}")
            if q and n_:
                d = q["raw_mean"] - n_["raw_mean"]
                se = math.sqrt(q["se"] ** 2 + n_["se"] ** 2)
                rr.append(dict(k=k, diff=pct(d), lo=pct(d - 1.96 * se), hi=pct(d + 1.96 * se)))
        dur[key[1:]] = rr
    pooled = []
    for k in POST:
        v = QP[f"post{k}ex"].dropna()
        if len(v) > 10:
            per_ev = QP.groupby("date")[f"post{k}ex"].mean().dropna()
            lo, hi = boot_mean_ci(per_ev.values)
            pooled.append(dict(k=k, mean=pct(per_ev.mean()), lo=lo, hi=hi, n_ev=len(per_ev)))
    dur["테마평균(초과)"] = pooled
    H["h8"] = dur
    # ⑨ 계절(3·6·9·12월)
    h9 = {}
    for key in ("@SPY", "@QQQ"):
        r, _, _ = WT[key]["D+5"]
        sel = (typ == "Q") & ext_mask
        mon = sess.month[sel]
        vals = r[sel]
        grp = {m: vals[(mon == m) & ~np.isnan(vals)] for m in (3, 6, 9, 12)}
        ok = [g for g in grp.values() if len(g) >= 3]
        kw = sst.kruskal(*ok) if len(ok) >= 2 else None
        h9[key[1:]] = dict(by={str(m): dict(n=len(g), mean=pct(g.mean()) if len(g) else None, up=rnd((g > 0).mean() * 100, 1) if len(g) else None) for m, g in grp.items()},
                           kw_p=rnd(kw.pvalue, 4) if kw else None)
    pq = QP.groupby(["date", "month"])["post5ex"].mean().reset_index()
    grp = {m: pq[pq["month"] == m]["post5ex"].dropna().values for m in (3, 6, 9, 12)}
    ok = [g for g in grp.values() if len(g) >= 3]
    kw = sst.kruskal(*ok) if len(ok) >= 2 else None
    h9["테마평균(초과)"] = dict(by={str(m): dict(n=len(g), mean=pct(g.mean()) if len(g) else None, up=rnd((g > 0).mean() * 100, 1) if len(g) else None) for m, g in grp.items()},
                            kw_p=rnd(kw.pvalue, 4) if kw else None)
    H["h9"] = h9
    # 가설 p값 BH 보정
    hp = []
    for hk, hv in H.items():
        if hk in ("h8", "h9"):
            continue
        for kk, vv in hv.items():
            if vv and vv.get("p") is not None:
                hp.append((hk, kk, vv["p"]))
    for (hk, kk, _), qq in zip(hp, bh([x[2] for x in hp])):
        H[hk][kk]["q"] = rnd(qq, 4)
        H[hk][kk]["p"] = rnd(H[hk][kk]["p"], 4)

    # ── 4) 회귀(OLS·로지스틱·패널 FE) · 사건 군집 표준오차 ──
    import statsmodels.api as sm
    REG = {}
    use = [f for f in ["pre20ex", "rsi", "dNH", "dNL", "ab20", "acc", "dvg5", "disp20"] if f in QP]
    dfr = QP.dropna(subset=use + CTRL + ["post5ex", "post5"]).copy()
    if len(dfr) > 80:
        Z = dfr[use + CTRL].astype(float)
        Z = (Z - Z.mean()) / Z.std(ddof=0).replace(0, 1)
        Xc = sm.add_constant(Z)
        g = dfr["date"].astype("category").cat.codes
        try:
            o = sm.OLS(dfr["post5ex"].astype(float) * 100, Xc).fit(cov_type="cluster", cov_kwds={"groups": g})
            REG["ols"] = dict(n=int(o.nobs), r2=rnd(o.rsquared, 4), coef={k: [rnd(o.params[k], 3), rnd(o.pvalues[k], 4)] for k in o.params.index})
        except Exception as e:
            REG["ols"] = dict(err=str(e))
        try:
            lg = sm.Logit((dfr["post5"] > 0).astype(float), Xc).fit(disp=0, cov_type="cluster", cov_kwds={"groups": g})
            REG["logit"] = dict(n=int(lg.nobs), pr2=rnd(lg.prsquared, 4), coef={k: [rnd(lg.params[k], 3), rnd(lg.pvalues[k], 4)] for k in lg.params.index})
        except Exception as e:
            REG["logit"] = dict(err=str(e))
        try:   # 이원 고정효과(테마·만기) — 시장 공통 요인은 만기 고정효과가 흡수
            Zf = dfr[use].astype(float)
            Zf = (Zf - Zf.mean()) / Zf.std(ddof=0).replace(0, 1)
            D1 = pd.get_dummies(dfr["theme"], prefix="t", drop_first=True, dtype=float)
            D2 = pd.get_dummies(dfr["date"], prefix="e", drop_first=True, dtype=float)
            Xf = sm.add_constant(pd.concat([Zf, D1, D2], axis=1))
            fe = sm.OLS(dfr["post5ex"].astype(float) * 100, Xf).fit(cov_type="cluster", cov_kwds={"groups": g})
            REG["panel_fe"] = dict(n=int(fe.nobs), r2=rnd(fe.rsquared, 4), coef={k: [rnd(fe.params[k], 3), rnd(fe.pvalues[k], 4)] for k in use})
        except Exception as e:
            REG["panel_fe"] = dict(err=str(e))
        for r_ in ("ols", "logit", "panel_fe"):
            if "coef" in REG.get(r_, {}):
                ks = [k for k in REG[r_]["coef"] if k != "const"]
                for k, qq in zip(ks, bh([REG[r_]["coef"][k][1] for k in ks])):
                    REG[r_]["coef"][k].append(rnd(qq, 4))

    # ── 5) 워크포워드(표본 외) — 지난 만기만으로 학습해 다음 만기 예측 ──
    def walk(df, feats, out, label, min_ev=12):
        df = df.dropna(subset=feats + [out]).copy()
        dates = sorted(df["date"].unique())
        preds = []
        for i in range(min_ev, len(dates)):
            tr, te = df[df["date"] < dates[i]], df[df["date"] == dates[i]]
            if len(tr) < 100 or len(te) < 3:
                continue
            mu, sd = tr[feats].mean(), tr[feats].std(ddof=0).replace(0, 1)
            w = ridge_logit(((tr[feats] - mu) / sd).values, (tr[out] > 0).astype(float).values)
            p = predict_logit(w, ((te[feats] - mu) / sd).values)
            for (_, r_), pp in zip(te.iterrows(), p):
                preds.append((dates[i], r_["theme"], pp, float(r_[out] > 0), r_[out]))
        if len(preds) < 30:
            return None
        pr = pd.DataFrame(preds, columns=["date", "theme", "p", "y", "ret"])
        a_ = auc(pr["y"].values, pr["p"].values)
        base = pr["y"].mean()
        brier = ((pr["p"] - pr["y"]) ** 2).mean()
        brier0 = ((base - pr["y"]) ** 2).mean()
        rng = np.random.default_rng(5)
        ds = pr["date"].unique()
        gg = {k: v for k, v in pr.groupby("date")}
        bs = []
        for _ in range(500):
            pk = pd.concat([gg[x] for x in rng.choice(ds, len(ds))])
            v = auc(pk["y"].values, pk["p"].values)
            if v is not None:
                bs.append(v)
        pr["tt"] = pr.groupby("date")["p"].transform(lambda s: pd.qcut(s.rank(method="first"), 3, labels=False) if len(s) >= 6 else np.nan)
        sp = pr.groupby("date").apply(lambda g: g[g["tt"] == 2]["ret"].mean() - g[g["tt"] == 0]["ret"].mean()).dropna()
        slo, shi = boot_mean_ci(sp.values)
        return dict(label=label, n=len(pr), n_ev=len(ds), auc=rnd(a_, 3), auc_lo=rnd(np.quantile(bs, .025), 3) if bs else None,
                    auc_hi=rnd(np.quantile(bs, .975), 3) if bs else None, base=rnd(base * 100, 1),
                    brier=rnd(brier, 4), brier0=rnd(brier0, 4), spread=pct(sp.mean()), spread_lo=slo, spread_hi=shi)
    WF = {}
    wf_feats = ["pre20ex", "pre5", "rsi", "dNH", "dNL", "ab20", "acc", "dvg5"]
    WF["분기·5일 상승"] = walk(QP, wf_feats, "post5", "분기 만기 · D+5 상승 여부")
    WF["분기·10일 초과"] = walk(QP, wf_feats, "post10ex", "분기 만기 · D+10 SPY 초과 여부")
    WF["전체·5일 상승"] = walk(PNL, wf_feats, "post5", "월간+분기 · D+5 상승 여부", min_ev=36)
    # 단일 변수 설명력(IC)·예측력(표본 외 AUC) — 그래프 14
    FI = []
    for f in ["pre20ex", "pre5", "rsi", "z20", "dNH", "dNL", "dUP", "ab20", "acc", "dvg5", "disp20", "dd52", "negdiv", "posdiv", "vix", "d10y", "ddxy"]:
        if f not in QP:
            continue
        ic = fm_ic(QP, f, "post5ex")
        wf = walk(QP, [f], "post5", f, min_ev=12)
        FI.append(dict(f=f, ic=ic and ic["ic"], ic_t=ic and ic["t"], ic_p=ic and rnd(ic["p"], 4), oos_auc=wf and wf["auc"],
                       oos_lo=wf and wf["auc_lo"], oos_hi=wf and wf["auc_hi"]))
    for o_ in ("OI 집중도", "감마 노출(GEX)", "풋/콜 비율", "맥스페인 괴리"):
        FI.append(dict(f=o_, ic=None, oos_auc=None, na="과거 옵션 이력 없음 — 산출 불가"))
    qv = bh([x.get("ic_p") if x.get("ic_p") is not None else 1 for x in FI])
    for x, qq in zip(FI, qv):
        if x.get("ic_p") is not None:
            x["ic_q"] = rnd(qq, 4)
    # 롤링 상관(만기별 단면 스피어만, 8회 이동평균)
    rc = []
    for d, g in QP.groupby("date"):
        g = g[["pre20ex", "post5ex"]].dropna()
        if len(g) >= 6:
            rc.append((d, sst.spearmanr(g["pre20ex"], g["post5ex"])[0]))
    rcs = pd.Series([x[1] for x in rc], index=[x[0] for x in rc])
    ROLL = dict(dates=list(rcs.index), ic=[rnd(x, 3) for x in rcs.values], roll8=[rnd(x, 3) for x in rcs.rolling(8, min_periods=4).mean().values])
    # 분위수 수익
    QUANT = {}
    for f in ["pre20ex", "rsi", "dNH", "dNL", "acc"]:
        d = QP[[f, "post5ex", "post5"]].dropna()
        if len(d) < 50:
            continue
        d["qq"] = pd.qcut(d[f].rank(method="first"), 5, labels=False)
        QUANT[f] = [dict(q=int(k) + 1, n=len(g), ex=pct(g["post5ex"].mean()), up=rnd((g["post5"] > 0).mean() * 100, 1)) for k, g in d.groupby("qq")]

    # ── 6) 옵션 스냅샷 ──
    opt_t = []
    for t in themes_out:
        if t["etf"]:
            opt_t.append(t["etf"])
        opt_t += t["top"][:1]
    opt_t = list(dict.fromkeys(opt_t + ["SPY", "QQQ", "IWM", "ITB", "XHB", "NAIL", "DHI", "LEN", "PHM", "NVR", "TOL"]))
    opt_t = [x for x in opt_t if x in C.columns]
    spot = {x: float(C[x].dropna().iloc[-1]) for x in opt_t}
    t_opt = time.time()
    chains, opt_failed = fetch_options(opt_t, target, spot, SYN) if target is not None else ({}, [])
    log(f"옵션 체인 {len(chains)}/{len(opt_t)} · {time.time() - t_opt:.0f}s · 실패 {len(opt_failed)}")
    OPT = {}
    for x, ch in chains.items():
        try:
            adv = float((C[x] * V[x]).rolling(20).mean().iloc[-1])
            rv = float(np.log(C[x]).diff().iloc[-20:].std() * math.sqrt(252))
            OPT[x] = options_analysis(x, ch, spot[x], target, asof, r_free, adv, caps.get(x), rv)
            vi = VOLIDX.get(x)
            if vi and vi in C and C[vi].notna().sum() > 252:
                s = C[vi].dropna().iloc[-252:]
                cv = s.iloc[-1]
                OPT[x]["iv_rank"] = rnd((cv - s.min()) / (s.max() - s.min()) * 100, 1) if s.max() > s.min() else None
                OPT[x]["iv_pctl"] = rnd((s < cv).mean() * 100, 1)
                OPT[x]["iv_rank_src"] = vi
        except Exception as e:
            log("  옵션 분석 실패", x, e)
    # OI 일지(추가 전용) — 롤오버·IV 이력은 이 기록이 쌓여야 계산된다
    oilog = {}
    if os.path.exists(a.oilog):
        try:
            oilog = json.load(open(a.oilog))
        except Exception:
            oilog = {}
    day = now_et.strftime("%Y-%m-%d")
    if not SYN:
        oilog.setdefault("snap", {})[day] = {x: [o.get("exp_target"), o.get("t0_oi_call"), o.get("t0_oi_put"), o.get("next_exp"), o.get("next_oi"), o.get("oi_total"), o.get("iv_t0")] for x, o in OPT.items()}
        oilog["fields"] = ["target_exp", "target_call_oi", "target_put_oi", "next_exp", "next_oi", "total_oi", "atm_iv_target"]
        oilog["note"] = "추가 전용 · 날짜 = 수집일(ET). OI는 직전 거래일 OCC 집계(야후 표기)."
    snaps = sorted(oilog.get("snap", {}))
    for x, o in OPT.items():
        seq = [(d, oilog["snap"][d].get(x)) for d in snaps if oilog["snap"][d].get(x) and oilog["snap"][d][x][0] == o.get("exp_target")]
        if len(seq) >= 2:
            (d0, a0), (d1, a1) = seq[0], seq[-1]
            t0a, t0b = (a0[1] or 0) + (a0[2] or 0), (a1[1] or 0) + (a1[2] or 0)
            o["roll"] = dict(since=d0, target_chg=pct(t0b / t0a - 1, 1) if t0a else None,
                             next_chg=pct((a1[4] or 0) / (a0[4] or 1) - 1, 1) if a0[4] else None)
        else:
            o["roll"] = None

    # 테마별 옵션 묶음(대표 ETF + 대표 종목) — 명목 가중
    for t in themes_out:
        xs = [x for x in [t["etf"]] + t["top"][:1] if x and x in OPT]
        if not xs:
            t["opt"] = None
            continue
        tot = sum((OPT[x]["notional"] or 0) for x in xs)
        sh = [(OPT[x]["t0_share"], OPT[x]["notional"] or 0) for x in xs if OPT[x].get("t0_share") is not None]
        adv = sum(float((C[x] * V[x]).rolling(20).mean().iloc[-1]) for x in xs)
        # 감마는 IV를 역산할 수 있었던 티커만 합친다(못 한 티커를 0으로 더하면 값이 작아 보이는 왜곡)
        xg = [x for x in xs if OPT[x].get("greeks_ok")]
        adv_g = sum(float((C[x] * V[x]).rolling(20).mean().iloc[-1]) for x in xg)
        gA = sum(OPT[x]["gexA"] for x in xg) if xg else None
        gB = sum(OPT[x]["gexB"] for x in xg) if xg else None
        mp = [abs(OPT[x]["max_pain_gap"]) for x in xs if OPT[x].get("max_pain_gap") is not None]
        # 벽이 없으면 거리도 없다(0.0을 '없음'으로 읽던 `or 99`를 없앤다 — 현재가가 벽 위에 있으면 0이 정상값)
        tw = [min(abs(g) for g in (OPT[x].get("call_wall_gap"), OPT[x].get("put_wall_gap")) if g is not None)
              for x in xs if OPT[x].get("call_wall_gap") is not None or OPT[x].get("put_wall_gap") is not None]
        t["opt"] = dict(tickers=xs, t0_share=rnd(sum(a * b for a, b in sh) / sum(b for _, b in sh), 1) if sh and sum(b for _, b in sh) else None,
                        notional_adv=rnd(tot / adv, 2) if adv else None, gexA_adv=pct(gA / adv_g, 2) if (gA is not None and adv_g) else None,
                        gexB_adv=pct(gB / adv_g, 2) if (gB is not None and adv_g) else None, wall_gap=rnd(min(tw), 1) if tw else None,
                        maxpain_gap=rnd(min(mp), 1) if mp else None,
                        pcr_oi=OPT[xs[0]].get("pcr_oi"), iv_rv=OPT[xs[0]].get("iv_rv"), flip_gap=OPT[xs[0]].get("flipA_gap"))

    # ── 7) 순위 A~I ──
    keys = [t["key"] for t in themes_out]
    def pr(vals, higher=True):
        s = pd.Series(vals, dtype=float)
        return s.rank(pct=True, ascending=higher).values
    def compose(comp, weights=None, universe=None):
        df = pd.DataFrame({c: pr([CUR[k].get(f) if not callable(f) else f(k) for k in keys], hi) for c, (f, hi) in comp.items()}, index=keys) if comp else None
        if df is None:
            return {}
        if universe is not None:
            df = df.loc[[k for k in keys if universe(k)]]
            df = df.rank(pct=True) if len(df) else df
        w = pd.Series(weights if weights else {c: 1.0 for c in comp})
        w = w[w > 0]
        if w.empty or df is None or not len(df):
            return {}
        sc = (df[w.index] * w).sum(axis=1, min_count=1) / (df[w.index].notna() * w).sum(axis=1)
        need = max(1, int(math.ceil(len(w) * 0.6)))
        sc = sc.where(df[w.index].notna().sum(axis=1) >= need)
        return {k: rnd(v * 100, 1) for k, v in sc.items() if v == v}
    # 예측 순위 가중치 = 과거 IC(월간+분기 만기 패널, Fama-MacBeth) 중 BH q<0.10만 반영
    def validated(spec, out, universe_fn=None):
        res, ps = [], []
        df = PNL.copy()
        if universe_fn is not None:
            df = df[universe_fn(df)]
        for name, (f, sign) in spec.items():
            ic = fm_ic(df, f, out)
            res.append([name, f, sign, ic])
            ps.append(ic["p"] if ic else 1)
        qv = bh(ps)
        W, rep = {}, []
        for (name, f, sign, ic), qq in zip(res, qv):
            ok = ic is not None and qq < 0.10 and np.sign(ic["ic"]) == sign and ic["half"][0] * ic["half"][1] > 0
            W[name] = abs(ic["ic"]) if ok else 0.0
            rep.append(dict(name=name, feat=f, sign=sign, ic=ic and ic["ic"], t=ic and ic["t"], p=ic and rnd(ic["p"], 4), q=rnd(qq, 4),
                            n=ic and ic["n"], half=ic and ic["half"], weight=None, used=bool(ok)))
        tot = sum(W.values())
        for r_ in rep:
            r_["weight"] = rnd(W[r_["name"]] / tot, 3) if tot > 0 else 0
        return W if tot > 0 else None, rep
    RANK = {}
    RANK["A"] = dict(title="현재 시장 주도 테마", kind="설명용", formula="백분위 평균(20일·60일 SPY 초과, 52주 신고가율, 60일선 위 비율, 상대강도 20일 변화) — 동일가중",
                     score=compose({"20일 초과": ("ex20s", True), "60일 초과": ("ex60s", True), "52주 신고가율": ("nh252", True),
                                    "60일선 위": ("ab60", True), "RS 변화": ("rs20chg", True)}))
    RANK["B"] = dict(title="상승 모멘텀 강화", kind="설명용", formula="백분위 평균(5일 가속도, 20일 신고가율 10일 변화, 20일선 위 비율 10일 변화, 거래대금 5/20일, 상대강도 5일)",
                     score=compose({"가속도": ("acc", True), "신고가율 변화": ("dNH", True), "20일선 변화": ("dAB20", True),
                                    "거래대금": ("dvg5", True), "RS 5일": ("rs5", True)}))
    specC = {"RSI": ("rsi", -1), "가속도": ("acc", 1), "신고가율 변화": ("dNH", 1), "52주 고점 근접": ("dd52", -1), "분산": ("disp20", -1)}
    wC, repC = validated(specC, "post10ex", lambda d: d["r60"] > 0)
    def risk_score(spec, W, uni):
        if not W:
            return {}
        comp = {n: (f, sign < 0) for n, (f, sign) in spec.items()}   # 위험 = 미래 초과수익을 낮추는 방향
        return compose(comp, W, uni)
    RANK["C"] = dict(title="상승 둔화·고점 위험", kind="검증 가중" if wC else "검증 통과 지표 없음",
                     formula="60일 상승 테마만. 미래 10일 SPY 초과수익과의 과거 순위상관(IC) 중 BH q<0.10·반쪽 부호 일치 지표만 |IC| 가중",
                     validation=repC, score=risk_score(specC, wC, lambda k: (CUR[k].get("r60") or -1) > 0))
    specE = {"5일 낙폭": ("pre5", -1), "20일 초과 부진": ("pre20ex", -1), "RSI 낮음": ("rsi", -1), "신저가율 감소": ("dNL", -1),
             "상승종목 증가": ("dUP", 1), "거래대금": ("dvg5", 1)}
    curmap = {"pre5": "r5", "pre20ex": "ex20s"}
    def pred_score(spec, W, uni=None):
        if not W:
            return {}
        comp = {n: (curmap.get(f, f), sign > 0) for n, (f, sign) in spec.items()}
        return compose(comp, W, uni)
    wE, repE = validated(specE, "post5")
    RANK["E"] = dict(title="만기 후 단기 반등 가능성", kind="검증 가중" if wE else "검증 통과 지표 없음",
                     formula="모든 테마. 미래 5일 수익과의 과거 IC 중 BH q<0.10·반쪽 부호 일치 지표만 |IC| 가중", validation=repE, score=pred_score(specE, wE))
    specF = {"20일 초과": ("pre20ex", 1), "60일 수익": ("r60", 1), "20일선 위": ("ab20", 1), "신고가율 변화": ("dNH", 1), "가속도": ("acc", 1), "RS 변화": ("rs20chg", 1)}
    wF, repF = validated(specF, "post20ex")
    RANK["F"] = dict(title="만기 후 추세 지속 가능성", kind="검증 가중" if wF else "검증 통과 지표 없음",
                     formula="모든 테마. 미래 20일 SPY 초과수익과의 과거 IC 중 BH q<0.10·반쪽 부호 일치 지표만 |IC| 가중", validation=repF, score=pred_score(specF, wF))
    specG = {"긍정 다이버전스": ("posdiv", 1), "신저가율 감소": ("dNL", -1), "상승종목 증가": ("dUP", 1), "거래대금": ("dvg5", 1), "RSI": ("rsi", 1)}
    wG, repG = validated(specG, "post20", lambda d: d["r60"] < 0)
    gcur = {"posdiv": None}
    def posdiv_now(k):
        c = CUR[k]
        if c.get("dNL") is None or c.get("r10") is None:
            return None
        return float(c["r10"] < 0 and c["dNL"] < 0 and ((c.get("dUP") or 0) > 0 or (c.get("dvg5") or 0) > 0))
    def negdiv_now(k):
        c = CUR[k]
        if c.get("dNH") is None or c.get("r10") is None:
            return None
        return float(c["r10"] > 0 and (c["dNH"] < 0 or (c.get("dNL") or 0) > 0))
    for k in keys:
        CUR[k]["posdiv"] = posdiv_now(k)
        CUR[k]["negdiv"] = negdiv_now(k)
    RANK["G"] = dict(title="하락 추세 종료·바닥 형성 가능성", kind="검증 가중" if wG else "검증 통과 지표 없음",
                     formula="60일 하락 테마만. 미래 20일 수익과의 과거 IC 중 BH q<0.10·반쪽 부호 일치 지표만 |IC| 가중", validation=repG,
                     score=pred_score(specG, wG, lambda k: (CUR[k].get("r60") or 1) < 0))
    def optv(k, f):
        t = next(x for x in themes_out if x["key"] == k)
        return (t.get("opt") or {}).get(f)
    RANK["D"] = dict(title="옵션 만기 수급 민감도", kind="설명용(과거 검증 불가)",
                     formula="백분위 평균(12/18 OI 명목 비중, 옵션 명목/20일 거래대금, |GEX(A)|/거래대금, 최대 OI 행사가와 현재가 근접도) — 동일가중",
                     score=compose({"만기 집중": (lambda k: optv(k, "t0_share"), True), "명목/거래대금": (lambda k: optv(k, "notional_adv"), True),
                                    "|GEX|": (lambda k: abs(optv(k, "gexA_adv")) if optv(k, "gexA_adv") is not None else None, True),
                                    "벽 근접": (lambda k: optv(k, "wall_gap"), False)}))
    # 옵션 수급 강세(설명용) — 화면의 '옵션 기반 테마 순위'에만 쓴다. 최종표·I 종합에는 넣지 않는다(과거 OI 이력이 없어 검증 불가).
    RANK["O"] = dict(title="옵션 수급 강세", kind="설명용(과거 검증 불가)",
                     formula="백분위 평균(풋/콜 OI 비율 낮음, GEX(A)/20일 거래대금 높음, 현재가가 감마 플립(A) 위) — 동일가중. 콜이 많다는 것은 상승 예측이 아니다(매수·매도 주체를 공개 OI로 구분할 수 없다)",
                     score=compose({"풋/콜 낮음": (lambda k: optv(k, "pcr_oi"), False), "GEX(A)": (lambda k: optv(k, "gexA_adv"), True),
                                    "플립 위": (lambda k: optv(k, "flip_gap"), False)}))
    def h_uni(k):
        c = CUR[k]
        return (c.get("ma200") or -1) > 0 and (c.get("r120") or -1) > 0 and (c.get("r10") or 1) < 0
    RANK["H"] = dict(title="펀더멘털 대비 일시적 수급 악화 가능성", kind="설명용(대리변수)",
                     formula="200일선 위·120일 상승인데 10일 하락한 테마만. 백분위 평균(10일 낙폭, 옵션 민감도 D, 52주 신고가율 유지) — 실적 자료 미사용, 장기 추세를 펀더멘털 대리로 사용",
                     score=compose({"10일 낙폭": ("r10", False), "옵션 민감도": (lambda k: RANK["D"]["score"].get(k), True), "신고가율 유지": ("nh252", True)}, None, h_uni))
    comps = {}
    for code in ("E", "F"):
        if RANK[code]["score"]:
            comps[code] = RANK[code]["score"]
    if RANK["C"]["score"]:
        comps["C"] = {k: 100 - v for k, v in RANK["C"]["score"].items()}
    Ii = {}
    for k in keys:
        vs = [comps[c][k] for c in comps if k in comps[c]]
        atr = CUR[k].get("atrp")
        if vs:
            Ii[k] = np.mean(vs)
    atr_r = pr([CUR[k].get("atrp") for k in keys], False)
    Iscore = {k: rnd(0.5 * Ii[k] + 0.5 * float(atr_r[keys.index(k)] * 100), 1) for k in Ii if not np.isnan(atr_r[keys.index(k)])}
    RANK["I"] = dict(title="종합 위험조정 매력도", kind="검증 통과 점수만 결합" if comps else "검증 통과 점수 없음",
                     formula="검증 통과한 E·F·(100−C) 점수 평균 50% + 변동성(ATR%) 낮은 순 50%" if comps else "산출 불가 — 검증 통과 점수 없음",
                     score=Iscore if comps else {})
    for code, r_ in RANK.items():
        sc = r_["score"]
        order = sorted(sc, key=lambda k: -sc[k])
        r_["order"] = order
        r_["rank"] = {k: i + 1 for i, k in enumerate(order)}

    # ADR 포함/제외 순위 비교 (A)
    adr_cmp = []
    for t in themes_out:
        k = t["key"]
        if "P_noadr" in TS[k]:
            P2 = TS[k]["P_noadr"]
            m2 = series_metrics(P2, spy, qqq).loc[asof]
            adr_cmp.append(dict(key=k, name=t["name"], ex20_with=pct(CUR[k].get("ex20s")), ex20_without=pct(m2.get("ex20s")),
                                ex60_with=pct(CUR[k].get("ex60s")), ex60_without=pct(m2.get("ex60s")), adr=t["adr"] + t["foreign"]))
    if adr_cmp:
        alt = {k: dict(CUR[k]) for k in keys}
        for c in adr_cmp:
            P2 = TS[c["key"]]["P_noadr"]
            m2 = series_metrics(P2, spy, qqq).loc[asof]
            alt[c["key"]].update({x: (None if pd.isna(m2.get(x)) else float(m2.get(x))) for x in ("ex20s", "ex60s", "rs20chg")})
        base_cur = CUR
        CUR = alt
        scA2 = compose({"20일 초과": ("ex20s", True), "60일 초과": ("ex60s", True), "52주 신고가율": ("nh252", True), "60일선 위": ("ab60", True), "RS 변화": ("rs20chg", True)})
        CUR = base_cur
        o2 = sorted(scA2, key=lambda k: -scA2[k])
        for c in adr_cmp:
            c["rankA_with"] = RANK["A"]["rank"].get(c["key"])
            c["rankA_without"] = o2.index(c["key"]) + 1 if c["key"] in o2 else None

    # ── 8) 신규 주도 테마 발굴(업종·테마 ETF 가격 기반) ──
    disc = []
    for x in DISCOVERY + FOREIGN_MKT:
        if x not in C.columns or C[x].notna().sum() < 130:
            continue
        m = series_metrics(C[x].astype(float), spy, qqq).loc[asof]
        disc.append(dict(t=x, ex20=pct(m["ex20s"]), ex60=pct(m["ex60s"]), rs20chg=pct(m["rs20chg"]), dd52=pct(m["dd52"]),
                         foreign=x in FOREIGN_MKT, covered=any(x in th["etf"] for th in THEMES)))
    dd = pd.DataFrame(disc)
    if len(dd):
        sc = pd.concat([dd["ex20"].rank(pct=True), dd["ex60"].rank(pct=True), dd["rs20chg"].rank(pct=True), dd["dd52"].rank(pct=True)], axis=1).mean(axis=1)
        dd["score"] = (sc * 100).round(1)
        dd = dd.sort_values("score", ascending=False)
        disc = dd.to_dict("records")
        for d in disc:
            d["candidate"] = (not d["foreign"]) and (not d["covered"]) and d["score"] >= dd["score"].quantile(0.8)

    # ── 9) 테마별 과거 분기 만기 후 상승 확률 · 최종표 ──
    def grade(n):
        return "사용 가능(50+)" if n >= 50 else "방향만(30~50)" if n >= 30 else "참고(15~30)" if n >= 15 else "신뢰 불가(<15)"
    final = []
    for t in themes_out:
        k = t["key"]
        c = CUR[k]
        es = ES[k]["ext"]["Q"]
        up = {w: (es.get(w) or {}).get("up") for w in ("D+1", "D+3", "D+5", "D+10", "D+20")}
        nq = (es.get("D+5") or {}).get("n", 0)
        decel = None
        if c.get("r20") is not None and c["r20"] > 0 and c.get("r5p") is not None and c.get("r5") is not None:
            decel = pct(c["r5p"] - c["r5"])
        drec = None
        if c.get("r20") is not None and c["r20"] < 0 and c.get("r5p") is not None and c.get("r5") is not None:
            drec = pct(c["r5"] - c["r5p"])
        # 유형 분류(서술 규칙 — 가설 검증 결과와 별개)
        ty, why = None, []
        if nq < 15 and (t["hist_start"] or "2030") > "2021-12-31":
            ty, why = "구조적 하락·반등 신뢰도 부족형", ["과거 분기 만기 표본 15회 미만"]
        elif (c.get("r120") or 0) < 0 and (c.get("ma200") or 0) < 0:
            ty, why = "구조적 하락·반등 신뢰도 부족형", ["120일 하락", "200일선 아래"]
        # 2026-12-15 실데이터 첫 실행에서 고침: 20일 하락 중인 테마가 '상승 추세 지속형'(소비재 r20 -3.8%),
        # 신저가 56%인 테마가 '과열'(필수소비재)로 분류됐다. 과열·지속은 20일 수익도 플러스일 때만 붙인다.
        elif (c.get("r60") or 0) > 0 and (c.get("r20") or 0) > 0 and ((c.get("rsi") or 0) >= 70 or c.get("negdiv") == 1 or ((c.get("acc") or 0) < 0 and (c.get("dNH") or 0) < 0)):
            ty = "과열 및 상승 둔화형"
            why = ["60일·20일 상승"] + [x for x, ok in (("RSI 70+", (c.get("rsi") or 0) >= 70), ("부정 다이버전스", c.get("negdiv") == 1),
                                                     ("가속도 둔화·신고가율 감소", (c.get("acc") or 0) < 0 and (c.get("dNH") or 0) < 0)) if ok]
        # 2026-12-15 두 번째 고침: 나머지를 전부 '구조적 하락'으로 보내 5·20·60일이 모두 오른 방산,
        # 20일 반등 중인 네트워크 장비가 '구조적 하락'으로 찍혔다. 네 유형을 아래 순서로 빈틈없이 나눈다.
        elif (c.get("r60") or 0) > 0 and (c.get("r20") or 0) > 0:
            ty = "상승 추세 지속형"
            why = ["60일·20일 상승", "60일선 위 종목 과반"] if (c.get("ab60") or 0) >= 0.5 else ["60일·20일 상승", "60일선 위 종목 절반 미만 — 소수 종목 주도"]
        elif ((c.get("ma200") or -1) > 0 or (c.get("r120") or -1) > 0) and ((c.get("r10") or 0) < 0 or (c.get("r20") or 0) < 0):
            ty = "일시적 수급 악화·반등 후보형"
            why = ["장기 추세 유지(200일선 위 또는 120일 상승)", "최근 10~20일 하락"] + (["긍정 다이버전스"] if c.get("posdiv") == 1 else [])
        elif ((c.get("ma200") or -1) > 0 or (c.get("r120") or -1) > 0) and (c.get("r20") or 0) > 0:
            ty = "일시적 수급 악화·반등 후보형"
            why = ["장기 추세 유지(200일선 위 또는 120일 상승)", "60일 하락 뒤 최근 20일 반등 진행"]
        else:
            ty, why = "구조적 하락·반등 신뢰도 부족형", ["장기 추세 확인 불가(자료 부족) 또는 추세 혼조"]
        o = t.get("opt") or {}
        risk = None
        if c.get("atrp") is not None or c.get("dd52") is not None:
            risk_raw = (c.get("atrp") or 0) * 100 + abs(c.get("dd52") or 0) * 20
            risk = "높음" if risk_raw >= 6 else "중간" if risk_raw >= 3.5 else "낮음"
        fac = []
        if c.get("negdiv") == 1:
            fac.append("가격↑·신고가율↓(부정 다이버전스)")
        if c.get("posdiv") == 1:
            fac.append("가격↓·신저가율↓(긍정 다이버전스)")
        if o.get("t0_share") is not None and o["t0_share"] >= 30:
            fac.append(f"12/18 만기 OI 비중 {o['t0_share']:.0f}%")
        if o.get("gexA_adv") is not None:
            fac.append(f"GEX(A) {'+' if o['gexA_adv'] >= 0 else ''}{o['gexA_adv']:.1f}%/거래대금")
        if (c.get("rsi") or 0) >= 70:
            fac.append("RSI 과열")
        if (c.get("dd52") or 0) <= -0.25:
            fac.append("52주 고점 대비 -25% 이하")
        if t["flags"]:
            fac += t["flags"]
        n5, u5 = (es.get("D+5") or {}).get("n", 0), (es.get("D+5") or {}).get("up")
        wl = wilson(u5 / 100 * n5, n5) if u5 is not None and n5 else (None, None)
        final.append(dict(key=k, name=t["name"], top=t["top"], src=t["src"], pu1=up["D+1"], pu20=up["D+20"], pu5_lo=wl[0], pu5_hi=wl[1], r5=pct(c.get("r5")), r20=pct(c.get("r20")), r60=pct(c.get("r60")),
                          ex20=pct(c.get("ex20s")), nh252=pct(c.get("nh252"), 0), nh20=pct(c.get("nh20"), 0), nl252=pct(c.get("nl252"), 0),
                          nl20=pct(c.get("nl20"), 0), up1=pct(c.get("up1"), 0), ab20=pct(c.get("ab20"), 0), decel=decel, drec=drec,
                          t0_share=o.get("t0_share"), gexA_adv=o.get("gexA_adv"), gexB_adv=o.get("gexB_adv"),
                          pu3=up["D+3"], pu5=up["D+5"], pu10=up["D+10"], n_q=nq, conf=grade(nq), risk=risk, type=ty, why=why, factors=fac,
                          rank={code: RANK[code]["rank"].get(k) for code in RANK}))

    # 기존 순위(사이트 앞설 테마) 대응
    SITE = {"반도체·GPU": "ai_semi", "반도체·메모리": "hbm", "광통신": "optical", "데이터센터": "datacenter", "빅테크": "bigtech",
            "소프트웨어": "software", "양자컴퓨팅": "quantum", "에너지·원전": "nuclear", "우주·UAM": "space", "암호화폐": "crypto",
            "금융": "financials", "원자재·금": "gold", "원자재·구리": "copper", "원자재·유가": "oil", "경기방어": "staples", "헬스케어": "healthcare", "산업재": "industrials"}
    audit = None
    if a.audit and os.path.exists(a.audit):
        audit = json.load(open(a.audit))
        before = audit.get("수정 전(국내 ETF 포함)", {}).get("all", [])
        after = audit.get("미국만", {}).get("all", [])
        rb = {r_["name"]: i + 1 for i, r_ in enumerate(before)}
        ra = {r_["name"]: i + 1 for i, r_ in enumerate(after)}
        for f in final:
            site = next((s for s, kk in SITE.items() if kk == f["key"]), None)
            f["site_cat"] = site
            f["site_rank_before"] = rb.get(site)
            f["site_rank_after"] = ra.get(site)

    # ── 10) 현재 진행 중 만기 — 핵심 그래프 3개 자료 ──
    core_th = []
    tq = [i for i in np.where((typ == "Q") & ext_mask)[0] if i + 20 < len(sess)]
    d_off = None
    if cur_exp is not None:
        d_off = int(sess_all.get_loc(asof) - sess_all.get_loc(cur_exp))   # 마지막 완결 거래일이 D±몇인지
    for t in themes_out:
        k = t["key"]
        P = TS[k]["P"].values
        S_ = spy.values
        paths = []
        for i in tq:
            if i - 21 < 0 or np.isnan(P[i - 21]):
                continue
            seg = P[i - 21:i + 21] / P[i - 21] - 1
            sb = S_[i - 21:i + 21] / S_[i - 21] - 1
            if np.isnan(seg).any():
                continue
            paths.append(seg - sb)
        paths = np.array(paths)
        avg = lo = hi = None
        if len(paths) >= 5:
            mu, sd = paths.mean(axis=0), paths.std(axis=0, ddof=1)
            se = sd / math.sqrt(len(paths))
            avg = [pct(x, 1) for x in mu]
            lo = [pct(x, 1) for x in mu - 1.96 * se]
            hi = [pct(x, 1) for x in mu + 1.96 * se]
        actual = None
        if cur_exp is not None:
            iE = sess_all.get_loc(cur_exp)
            st = iE - 21
            if 0 <= st < len(sess) and not np.isnan(P[st]):
                en = min(len(sess), iE + 21)
                seg = P[st:en] / P[st] - 1
                sb = S_[st:en] / S_[st] - 1
                actual = [pct(x, 1) for x in (seg - sb)]
        Bd = TS[k]["B"]
        tail = lambda c: [pct(v, 1) for v in Bd[c].iloc[-40:].values] if c in Bd else None
        Mm = TS[k]["M"]
        core_th.append(dict(key=k, name=t["name"], n_paths=int(len(paths)), avg=avg, lo=lo, hi=hi, actual=actual,
                            nh20=tail("nh20"), nl20=tail("nl20"), acc=[pct(v, 1) for v in Mm["acc"].iloc[-40:].values]))
    dates40 = [str(d.date()) for d in sess[-40:]]

    # 회전(최근 60거래일, 5일 간격) — A 순위 재계산
    rot = {"dates": [], "rank": {k: [] for k in keys}}
    for back in range(60, -1, -5):
        if back >= len(sess):
            continue
        dte = sess[-1 - back]
        vals = {}
        for k in keys:
            mm, bb = TS[k]["M"].loc[dte], TS[k]["B"].loc[dte] if len(TS[k]["B"].columns) else {}
            vals[k] = [mm.get("ex20s"), mm.get("ex60s"), (bb.get("nh252") if len(bb) else None), (bb.get("ab60") if len(bb) else None), mm.get("rs20chg")]
        dfv = pd.DataFrame(vals, index=["a", "b", "c", "d", "e"]).T.astype(float).rank(pct=True)
        sc = dfv.mean(axis=1, skipna=True).where(dfv.notna().sum(axis=1) >= 3)
        order = sc.sort_values(ascending=False).dropna().index.tolist()
        rot["dates"].append(str(dte.date()))
        for k in keys:
            rot["rank"][k].append(order.index(k) + 1 if k in order else None)

    # 다이버전스 이력(최근 60거래일 · 가격 vs 내부 강도)
    divh = {}
    for t in themes_out:
        k = t["key"]
        Bd, Mm = TS[k]["B"], TS[k]["M"]
        if "nh20" not in Bd:
            continue
        neg = ((Mm["r10"] > 0) & ((Bd["dNH"] < 0) | (Bd["dNL"] > 0))).astype(float).where(Bd["dNH"].notna())
        pos = ((Mm["r10"] < 0) & (Bd["dNL"] < 0) & ((Bd["dUP"] > 0) | (Bd["dvg5"] > 0))).astype(float).where(Bd["dNL"].notna())
        divh[k] = dict(neg=[None if pd.isna(v) else int(v) for v in neg.iloc[-60:].values],
                       pos=[None if pd.isna(v) else int(v) for v in pos.iloc[-60:].values],
                       r10=[pct(v, 1) for v in Mm["r10"].iloc[-60:].values], net20=[pct(v, 0) for v in Bd["net20"].iloc[-60:].values])

    # 산점도(만기 전 신고가율·신저가율 변화 vs 만기 후 5일)
    scat = QP[["theme", "date", "dNH", "dNL", "post5", "post5ex"]].dropna()
    scat_out = dict(dNH=[pct(v, 1) for v in scat["dNH"]], dNL=[pct(v, 1) for v in scat["dNL"]], post5=[pct(v) for v in scat["post5"]],
                    theme=scat["theme"].tolist(), date=scat["date"].tolist(),
                    r_nh=rnd(sst.spearmanr(scat["dNH"], scat["post5"])[0], 3) if len(scat) > 10 else None,
                    r_nl=rnd(sst.spearmanr(scat["dNL"], scat["post5"])[0], 3) if len(scat) > 10 else None,
                    p_nh=rnd(sst.spearmanr(scat["dNH"], scat["post5"])[1], 4) if len(scat) > 10 else None,
                    p_nl=rnd(sst.spearmanr(scat["dNL"], scat["post5"])[1], 4) if len(scat) > 10 else None,
                    pr_nh=rnd(sst.pearsonr(scat["dNH"], scat["post5"])[0], 3) if len(scat) > 10 else None,
                    pr_nl=rnd(sst.pearsonr(scat["dNL"], scat["post5"])[0], 3) if len(scat) > 10 else None)
    # 12월 만기 후 수익 분포
    decd = {}
    for k in keys + ["@SPY", "@QQQ"]:
        rr = []
        for i in np.where((typ == "Q") & ext_mask)[0]:
            if sess[i].month != 12:
                continue
            v5, v10 = WT[k]["D+5"][0][i], WT[k]["D+10"][0][i]
            rr.append([str(sess[i].date()), pct(v5), pct(v10)])
        decd[k] = rr

    # ── 11) 주택 특별 분석 ──
    HS = {}
    try:
        itb, nail = C["ITB"].astype(float), C["NAIL"].astype(float)
        ri, rn = itb.pct_change(fill_method=None), nail.pct_change(fill_method=None)
        lev = {}
        for n in (20, 60, 120, 250):
            a_ = ri.iloc[-n:]
            b_ = rn.iloc[-n:]
            ideal = float((1 + 3 * a_.fillna(0)).prod() - 1)
            simple3 = float(3 * ((1 + a_.fillna(0)).prod() - 1))
            actual = float((1 + b_.fillna(0)).prod() - 1)
            var = float(a_.var())
            lev[str(n)] = dict(itb=pct(float((1 + a_.fillna(0)).prod() - 1)), nail=pct(actual), x3=pct(simple3), daily3=pct(ideal),
                               vol_drag=pct(ideal - simple3), track=pct(actual - ideal), theo_drag=pct(-3 * var * n))   # (L²−L)/2·σ²·n = 3σ²n
        HS["leverage"] = lev
        # 금리 민감도: ITB = a + b·SPY + c·Δ10Y(bp) (최근 500거래일)
        if tnx is not None:
            dy = (tnx.diff() * 100).reindex(sess)
            dfh = pd.DataFrame({"itb": ri, "spy": spy.pct_change(fill_method=None), "dy": dy}).dropna().iloc[-500:]
            Xh = sm.add_constant(dfh[["spy", "dy"]])
            oh = sm.OLS(dfh["itb"], Xh).fit(cov_type="HAC", cov_kwds={"maxlags": 5})
            last20 = pd.DataFrame({"itb": ri, "spy": spy.pct_change(fill_method=None), "dy": dy}).iloc[-20:]
            contrib_rate = float(oh.params["dy"] * last20["dy"].sum())
            contrib_mkt = float(oh.params["spy"] * last20["spy"].sum())
            tot20 = float(last20["itb"].sum())
            HS["rates"] = dict(beta_mkt=rnd(oh.params["spy"], 3), beta_10y=rnd(oh.params["dy"] * 1000, 3), p_10y=rnd(oh.pvalues["dy"], 4),
                               r2=rnd(oh.rsquared, 3), d10y_20=rnd(last20["dy"].sum(), 1), itb_20=pct(tot20), c_rate=pct(contrib_rate),
                               c_mkt=pct(contrib_mkt), c_resid=pct(tot20 - contrib_rate - contrib_mkt), n=int(oh.nobs))
            # 만기 창(D-5~현재) 잔차
            if d_off is not None:
                w0 = max(0, len(sess) - 1 - (5 + d_off) + 0)
                seg = pd.DataFrame({"itb": ri, "spy": spy.pct_change(fill_method=None), "dy": dy}).iloc[w0:]
                pred = oh.params["const"] * len(seg) + oh.params["spy"] * seg["spy"].sum() + oh.params["dy"] * seg["dy"].sum()
                HS["opex_window"] = dict(start=str(sess[w0].date()), itb=pct(seg["itb"].sum()), explained=pct(pred), resid=pct(seg["itb"].sum() - pred))
                # 과거 분기 만기 D-5~D-1 잔차 분포와 비교
                res_all = (dfh["itb"] - oh.predict(Xh))
                hist = []
                for i in np.where((typ == "Q") & ext_mask)[0]:
                    sd_ = sess[max(0, i - 5):i]
                    v = res_all.reindex(sd_).sum(min_count=5)
                    if len(sd_) == 5 and not pd.isna(v):
                        hist.append(v)
                if hist:
                    HS["opex_window"]["resid_pctl"] = rnd((np.array(hist) < (seg["itb"].sum() - pred)).mean() * 100, 0)
                    HS["opex_window"]["n_hist"] = len(hist)
        hb = theme_breadth(PN, [s for s in ["DHI", "LEN", "PHM", "NVR", "TOL", "KBH", "TMHC", "MTH"] if s in C], 3).iloc[-1]
        HS["breadth"] = {c: pct(hb.get(c), 0) for c in ("nh20", "nh60", "nh252", "nl20", "nl60", "nl252", "ab20", "ab60", "ab200")}
        HS["prices"] = {x: dict(r5=pct(C[x].pct_change(5, fill_method=None).iloc[-1]), r20=pct(C[x].pct_change(20, fill_method=None).iloc[-1]),
                                r60=pct(C[x].pct_change(60, fill_method=None).iloc[-1]), dd52=pct(float(C[x].iloc[-1] / C[x].iloc[-252:].max() - 1)))
                        for x in HOUSING if x in C}
        ev = {}
        for x in ("ITB", "XHB", "NAIL"):
            if x not in C:
                continue
            wt = window_table(C[x].astype(float), spy)
            ev[x] = {}
            for ty in ("Q", "M", "N"):
                sel = (typ == ty) & ext_mask
                ev[x][ty] = {w: {kk: vv for kk, vv in (summarize(wt[w][0][sel], wt[w][1][sel], wt[w][2][sel], ty, int(w[2:])) or {}).items()
                                 if kk in ("n", "mean", "med", "up", "lo", "hi")} for w in ("D+1", "D+3", "D+5", "D+10", "D+20")}
        HS["event"] = ev
        HS["options"] = {x: {kk: OPT[x].get(kk) for kk in ("t0_share", "pcr_oi", "t0_pcr_oi", "call_wall", "call_wall_gap", "put_wall", "put_wall_gap",
                                                             "max_pain", "max_pain_gap", "iv_t0", "rv20", "iv_rv", "gexA_adv", "gexB_adv", "flipA", "flipA_gap",
                                                             "notional_adv", "skew30", "roll")} for x in HOUSING if x in OPT}
        fr = {}
        for sid, lab in FRED.items():
            if sid in fred and len(fred[sid]):
                s = fred[sid]
                last = s.index[-1]
                yoy = s.asof(last - pd.Timedelta(days=365))
                sr = fred_src.get(sid, "")
                if sid in ("HOUST", "PERMIT", "HSN1F") and "EITS" in sr and not any(f"/{c}(" in sr for c in ("ASTARTS", "APERMITS", "ASOLD")):
                    lab = lab.replace("연율", "월간·계절조정")   # 연율 계열을 못 찾고 월간 계열로 대체된 경우 단위 표기를 바꾼다
                fr[sid] = dict(label=lab, src=sr, date=str(last.date()), value=rnd(s.iloc[-1], 3), yoy=rnd(s.iloc[-1] - yoy, 3) if yoy == yoy else None,
                               chg_3m=rnd(s.iloc[-1] - s.asof(last - pd.Timedelta(days=92)), 3),
                               recent=[[str(d.date()), rnd(v, 3)] for d, v in s.iloc[-8:].items()])
        HS["fred"] = fr
        _why = fred_src.get("_fail", {})
        HS["fred_missing"] = [f"{FRED[x]} — {_why.get(x, 'FRED 응답 없음')} → 미수집" for x in FRED if x not in fr] + ["NAHB 주택시장지수 — FRED 미제공 → 미수집"]
        # 판단(설명용 규칙)
        rt = HS.get("rates", {})
        ow = HS.get("opex_window", {})
        notes = []
        if rt:
            if rt.get("c_rate") is not None and rt.get("itb_20") is not None and rt["itb_20"] < 0:
                share = (rt["c_rate"] or 0) / rt["itb_20"] if rt["itb_20"] else 0
                notes.append(f"최근 20일 ITB {rt['itb_20']}% 중 금리 변화로 설명되는 몫 {rt['c_rate']}%, 시장 {rt['c_mkt']}%, 설명 안 된 잔차 {rt['c_resid']}%")
        if ow:
            notes.append(f"만기 창({ow['start']}~) ITB 잔차 {ow['resid']}% — 과거 분기 만기 D-5~D-1 잔차 중 하위 {ow.get('resid_pctl')}% 위치")
        HS["notes"] = notes
    except Exception as e:
        HS["error"] = str(e)
        log("  주택 분석 오류", e)

    # ── 12) 저장 ──
    calendar = []
    for e, q, tf in exps_all:
        if e.year < 2025 or e.year > 2030:
            continue
        i = sess_all.get_loc(e)
        w0 = sess_all[max(0, i - 5)]
        w1 = sess_all[min(len(sess_all) - 1, i + 5)]
        calendar.append(dict(d=str(e.date()), q=q, w0=str(w0.date()), w1=str(w1.date()), shifted=bool(e != tf),
                             win=[str(x.date()) for x in sess_all[max(0, i - 5):i + 6]] if q else None))
    meta = dict(generated_utc=now_utc.strftime("%Y-%m-%dT%H:%MZ"), generated_et=now_et.strftime("%Y-%m-%d %H:%M ET"),
                price_asof=str(asof.date()), price_kind="정규장 종가(야후 일봉 · 수정주가) — 장중 실행이면 당일 봉 제외",
                options_kind="야후 옵션 체인 지연 스냅샷 — OI = 직전 거래일 OCC 집계, 거래량 = 직전/진행 중 정규장, IV = 옵션 가격(호가 중간값, 없으면 마지막 완결 거래일 체결가)에서 블랙-숄즈로 역산 — 야후 표시 IV는 쓰지 않음",
                options_fetched_et=now_et.strftime("%Y-%m-%d %H:%M ET"), market_open_at_fetch=bool(today in sess_all and dt.time(9, 30) <= now_et.time() < dt.time(16, 0)),
                target=str(target.date()) if target is not None else None, cur_exp=str(cur_exp.date()) if cur_exp is not None else None, d_offset_asof=d_off,
                period_ext=f"{EXT0[:4]}~{asof.year}", period_main=f"{MAIN0[:4]}~{asof.year}",
                n_q_ext=int(((typ == "Q") & ext_mask).sum()), n_q_main=int(((typ == "Q") & main_mask).sum()),
                n_m_ext=int(((typ == "M") & ext_mask).sum()), n_themes=len(themes_out), synthetic=SYN,
                missing_tickers=missing, options_failed=opt_failed, r_free=rnd(r_free, 4),
                limits=["과거 옵션 OI·감마·IV 이력은 무료 출처가 없어 가설 ④·⑦과 옵션 변수의 과거 예측력은 검증하지 않았다(현재 스냅샷만).",
                        "IV Rank·Percentile은 변동성 지수가 있는 SPY(VIX)·QQQ(VXN)·IWM(RVX)·GLD(GVZ)만 산출. 나머지는 오늘부터 일지에 쌓인다.",
                        "딜러 실제 포지션은 공개 OI로 확정할 수 없다 — 감마는 시나리오 A(딜러 콜 롱·풋 숏)·B(딜러 전부 숏)·D(OTM만 딜러 숏)로 비교.",
                        "IV는 옵션 가격에서 직접 역산한다. 장이 닫혀 호가가 비면 마지막 완결 거래일 체결가를 쓰는데, 체결 시각이 제각각이라 하루 변동이 큰 날에는 스큐·기간구조가 한쪽으로 기울 수 있다(티커별 'IV 출처'에 표시). 호가 폭이 중간값의 50%를 넘는 호가는 쓰지 않는다.",
                        "구성 종목은 현재 상장 종목을 과거에 소급(생존 편향). ETF 가격 시계열은 생존 편향이 없다.",
                        "분기 만기일은 S&P·나스닥 지수 리밸런싱 적용일과 같은 날이라 두 효과를 분리할 수 없다.",
                        "12월 분기 만기 주간은 대부분 FOMC 주간과 겹친다(통제 변수 fomc로만 보정).",
                        "CPI 발표일·개별 실적 발표일 이력은 수집하지 못해 통제하지 못했다.",
                        "NAHB 주택시장지수는 FRED에서 제공하지 않아 수집하지 못했다."],
                site_audit=audit and {k: dict(hit5=v.get("hit5"), top=[r_["name"] for r_ in v.get("multi", [])[:5]]) for k, v in audit.items()})
    core = dict(meta=meta, calendar=calendar, themes=[{kk: t[kk] for kk in ("key", "name", "src", "etf", "top", "n_members", "adr", "foreign", "flags", "note", "hist_start", "cwew_gap", "opt", "members")} for t in themes_out],
                final=final, rank={c: {kk: r_[kk] for kk in ("title", "kind", "formula", "order") if kk in r_} | {"score": r_["score"], "validation": r_.get("validation")} for c, r_ in RANK.items()},
                core=dict(dates40=dates40, themes=core_th), adr_cmp=adr_cmp, discovery=disc,
                housing=HS, hyp=H, wf=WF,
                # 화면 첫 줄 요약용(큰 opex-es.json을 받지 않고도 '시장 전체로 만기 효과가 있었나'를 보여 준다)
                summary={key[1:]: {w: {ty: {kk: (ES[key]["ext"][ty].get(w) or {}).get(kk) for kk in ("n", "mean", "up", "lo", "hi")}
                                        for ty in ("Q", "N")} for w in ("D-5", "D", "D+1", "D+5", "D+20")} for key in ("@SPY", "@QQQ", "@IWM")},
                sig=dict(n_tests=len(tests), mkt=len(sig_mkt), theme=len(sig_th),
                         theme_total=sum(1 for x in tests if not x["key"].startswith("@")),
                         top=sorted(sig_th + sig_mkt, key=lambda x: x["q"])[:12]))
    def clean(o):
        if isinstance(o, dict):
            return {str(k): clean(v) for k, v in o.items() if k not in ("se", "raw_mean")}
        if isinstance(o, (list, tuple)):
            return [clean(v) for v in o]
        if isinstance(o, (np.floating, float)):
            return rnd(o, 6)
        if isinstance(o, (np.integer,)):
            return int(o)
        if isinstance(o, (np.bool_,)):
            return bool(o)
        if isinstance(o, pd.Timestamp):
            return str(o.date())
        return o
    EF = ["n", "mean", "med", "up", "dn", "ex", "mdd", "mddw", "sd", "lo", "hi", "blo", "bhi"]
    es_c = {k: {per: {ty: [([v.get(f) for f in EF] if (v := ES[k][per][ty].get(w)) else None) for w in WINS] for ty in TYPES} for per in ES[k]} for k in ES}
    TF = ["key", "per", "w", "vs", "diff", "z", "p", "q", "nq", "no"]
    tests_c = [[x.get(f) for f in TF] for x in tests]
    esout = dict(meta=meta, es_fields=EF, wins=WINS, types=TYPES, es=es_c, test_fields=TF, tests=tests_c)
    detail = dict(meta=meta, reg=REG, fi=FI, roll=ROLL, quant=QUANT, scatter=scat_out, dec=decd, rotation=rot,
                  divergence=divh, h_detail=H, dates60=[str(d.date()) for d in sess[-60:]])
    optout = dict(meta=meta, tickers={x: o for x, o in OPT.items()})
    for nm, obj in (("opex-core.json", core), ("opex-detail.json", detail), ("opex-es.json", esout), ("opex-options.json", optout)):
        with open(os.path.join(a.out, nm), "w", encoding="utf-8") as fh:
            json.dump(clean(obj), fh, ensure_ascii=False, separators=(",", ":"))
        log(f"저장 {nm} {os.path.getsize(os.path.join(a.out, nm)) / 1024:.0f}KB")
    if not SYN:
        with open(os.path.join(a.out, "opex-oi-log.json"), "w", encoding="utf-8") as fh:
            json.dump(oilog, fh, ensure_ascii=False, separators=(",", ":"))

    # ── 요약(작업 로그용) ──
    log("\n== 요약 ==")
    for key in ("@SPY", "@QQQ", "@IWM"):
        q, n_ = ES[key]["ext"]["Q"], ES[key]["ext"]["N"]
        log(key, " ".join(f"{w}:Q{(q.get(w) or {}).get('mean')}/N{(n_.get(w) or {}).get('mean')}" for w in ("D", "D+1", "D+5", "D+20")))
    for x in sig_mkt[:10]:
        log("  시장 유의:", x)
    log("테마 유의 상위:", sorted(sig_th, key=lambda x: x["q"])[:8])
    log("가설:", json.dumps({k: {kk: (vv or {}).get("q") for kk, vv in v.items()} for k, v in H.items() if k not in ("h8", "h9")}, ensure_ascii=False))
    log("워크포워드:", json.dumps(WF, ensure_ascii=False))
    for code in "ABCDEFGHI":
        r_ = RANK[code]
        log(code, r_["title"], r_["kind"], [next(t["name"] for t in themes_out if t["key"] == k) for k in r_["order"][:6]])

if __name__ == "__main__":
    main()
