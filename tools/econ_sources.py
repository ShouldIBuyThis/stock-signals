"""실물경제·지정학 대체자료 수집기 (tools/econ-daily.py 전용) — 2026-12-15 (원호스트 허락 요청)

원칙
  · 공식·공개 출처만, API 키 없이 받는다. 유료 API·로그인·비공개 내부 API·무단 크롤링은 쓰지 않는다.
  · 요청 헤더는 일반 문자열뿐 — 프로젝트명·개인 정보를 싣지 않는다. EIA는 브라우저인 척하는 이름을 거절하고
    프로그램 기본 이름은 받는다(2026-12-24 확인, robots.txt도 허용) → 있는 그대로 파이썬 기본 이름을 쓴다(PLAIN).
  · 각 수집기는 서로 독립이다. 하나가 실패해도 호출자(econ-daily.py)가 그 항목만 '수집 실패'로 표시하고 나머지를 계속한다.
  · 받은 숫자를 고치거나 채워 넣지 않는다. 결측은 결측으로 둔다.
반환 형식: pandas Series (index = 관측 시점 Timestamp, 월간은 그달 1일) 또는 {이름: Series}.
"""
import io, json, re, sys, time, urllib.request, urllib.error
import numpy as np, pandas as pd

UA = {"User-Agent": "Mozilla/5.0", "Accept": "*/*"}
PLAIN = {"User-Agent": "Python-urllib/%d.%d" % sys.version_info[:2]}      # 파이썬 표준 이름 그대로

def http(url, timeout=60, tries=3, pause=3.0, data=None, headers=None):
    h = dict(UA)
    h.update(headers or {})
    last = None
    for a in range(tries):
        try:
            req = urllib.request.Request(url, headers=h, data=data)
            with urllib.request.urlopen(req, timeout=timeout) as r:
                return r.read()
        except urllib.error.HTTPError as e:
            last = e
            if e.code in (429, 500, 502, 503, 504):
                if a < tries - 1:       # 마지막 시도 뒤에는 기다리지 않는다
                    time.sleep(pause * (a + 1) * (4 if e.code == 429 else 1))
                continue
            raise
        except Exception as e:      # 연결 끊김·시간 초과는 재시도
            last = e
            if a < tries - 1:
                time.sleep(pause * (a + 1))
    raise last

def _num(v):
    x = pd.to_numeric(v, errors="coerce")
    return float(x) if pd.notna(x) else None

MON = {m: i for i, m in enumerate(["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"], 1)}

def _ser(d):
    s = pd.Series(d, dtype=float).dropna()
    s.index = pd.DatetimeIndex(s.index)
    return s.sort_index()

# ───────────── 미국 인구조사국(Census) — 공개 엑셀 파일 ─────────────
def census_cust(url, sheet="Seasonally Adjusted", col=1):
    """starts_cust.xlsx·permits_cust.xlsx — 1959~ 월별(계절조정 연율, 천 호). 1열 = 미국 전체.
    sold_cust.xlsx처럼 시트 이름이 다른 파일은 '계절조정' 시트를 이름으로 찾는다(없으면 시트 목록을 담아 실패)."""
    xl = pd.ExcelFile(io.BytesIO(http(url)))
    names = xl.sheet_names
    pick = sheet if sheet in names else next((n for n in names if "seasonally adj" in n.lower() and "not" not in n.lower()), None) \
        or next((n for n in names if n.strip().upper() in ("SA", "SAAR")), None)
    if pick is None:
        raise ValueError(f"계절조정 시트 없음 — 시트 {names[:8]}")
    df = xl.parse(pick, header=None)
    out = {}
    for _, r in df.iterrows():
        d = pd.to_datetime(r.iloc[0], errors="coerce")
        v = _num(r.iloc[col])
        if pd.notna(d) and v is not None and 1950 < d.year < 2100:
            out[pd.Timestamp(d.year, d.month, 1)] = v
    return _ser(out)

def census_nrs():
    """newressales.xlsx 첫 시트 — 최근 약 13~25개월만 들어 있다. 이력은 저장소에 누적한다.
    읽히는 값은 계절조정 전(NSA) 블록이다: 판매는 그달 실제 건수(연율 아님). 확인 — 재고 ÷ 월 판매 = 재고 개월수(실측 474÷52≈9.1 vs 9.0).
    단위가 바뀌면(연율 블록이 섞이면) 저장소 이력이 오염되므로 항등식이 깨지면 실패로 멈춘다.
    반환 {'sold': 신규주택 판매(천 호, 월간·계절조정 전), 'forsale': 월말 판매 대기 재고(천 호), 'supply': 재고 개월수}"""
    df = pd.read_excel(io.BytesIO(http("https://www.census.gov/construction/nrs/xls/newressales.xlsx")), sheet_name=0, header=None)
    hdr = " | ".join(str(x) for x in df.iloc[4].tolist())
    c_for = next((j for j in range(df.shape[1]) if "for sale" in str(df.iloc[4, j]).lower()), 6)
    c_sup = next((j for j in range(df.shape[1]) if "month" in str(df.iloc[4, j]).lower()), None)
    out = {"sold": {}, "forsale": {}, "supply": {}}
    yr = None
    for _, r in df.iterrows():
        a = str(r.iloc[0]).strip()
        if re.fullmatch(r"(19|20)\d\d", a.split(".")[0]):
            yr = int(a.split(".")[0])
            continue
        m = MON.get(a[:3].lower())
        if yr and m and "annual" not in a.lower():
            d = pd.Timestamp(yr, m, 1)
            for k, c in (("sold", 1), ("forsale", c_for), ("supply", c_sup)):
                if c is not None:
                    v = _num(r.iloc[c])
                    if v is not None:
                        out[k][d] = v
    res = {k: _ser(v) for k, v in out.items() if v}
    if "sold" in res and len(res["sold"]) and float(res["sold"].median()) > 200:
        raise ValueError(f"판매 열이 연율로 보임(중앙값 {res['sold'].median():.0f}천) — 월간 건수 기대, 이력 오염 방지로 중단")
    if all(k in res for k in ("sold", "forsale", "supply")):
        j = pd.concat([res["sold"], res["forsale"], res["supply"]], axis=1, join="inner").dropna()
        j = j[(j.iloc[:, 0] > 0) & (j.iloc[:, 2] > 0)]
        if len(j) >= 3:
            dev = float(((j.iloc[:, 1] / j.iloc[:, 0]) / j.iloc[:, 2] - 1).abs().median())
            if dev > 0.05:
                raise ValueError(f"재고÷판매≠재고 개월수(편차 {dev:.0%}) — 열 배치가 바뀐 듯, 이력 오염 방지로 중단")
    res["_hdr"] = hdr[:200]
    return res

def _yearrow(x):
    """연도만 있는 행('1963', 1963.0)이면 그 연도."""
    if isinstance(x, (int, float, np.integer, np.floating)) and not isinstance(x, bool) and np.isfinite(x) \
            and float(x).is_integer() and 1900 <= x <= 2100:
        return int(x)
    m = re.fullmatch(r"((?:19|20)\d\d)(?:\.0)?", str(x).strip())
    return int(m.group(1)) if m else None

def _ym(x, yr=None):
    """엑셀 날짜 칸 → (연, 월). datetime · 'Jan 1963' · 'Jan-63' · '1963-01' · '196301' · (연도 행 다음) 'January'.
    두 자리 연도는 올해를 넘으면 1900년대로 본다(dateutil처럼 2063년으로 읽지 않도록). 'p'·'r' 표시는 뗀다."""
    if isinstance(x, pd.Timestamp) or hasattr(x, "year") and hasattr(x, "month"):
        try:
            return int(x.year), int(x.month)
        except Exception:
            return None
    s = re.sub(r"(?<=\d)\s*[prPR]\*?$|\s*\([prPR]\)\*?$", "", str(x).strip())
    m = re.fullmatch(r"((?:19|20)\d\d)[-/.](\d{1,2})(?:[-/.]\d{1,2})?(?:[ T].*)?", s) or re.fullmatch(r"((?:19|20)\d\d)(\d\d)", s)
    if m and 1 <= int(m.group(2)) <= 12:
        return int(m.group(1)), int(m.group(2))
    m = re.fullmatch(r"([A-Za-z]{3})[A-Za-z]*\.?[\s\-',]*(\d{4}|\d{2})", s)
    if m and m.group(1).lower() in MON:
        y = int(m.group(2))
        if y < 100:
            y += 2000 if 2000 + y <= pd.Timestamp.today().year else 1900
        return y, MON[m.group(1).lower()]
    m = re.fullmatch(r"([A-Za-z]{3})[A-Za-z]*\.?", s)
    if m and yr and m.group(1).lower() in MON:
        return yr, MON[m.group(1).lower()]
    return None

def _sheet_series(df, today):
    """한 시트에서 (이름, Series) 후보를 모두 뽑는다 — 세로형(날짜 열 + 값 열들, 블록이 위아래로 쌓여도 날짜가 되돌아가면 새 블록)과
    가로형(행 = 연도, 열 = 1~12월)을 함께 본다. 어느 열이 무엇인지는 여기서 정하지 않는다(호출자가 대조로 고른다)."""
    out = []
    nr, nc = df.shape
    # 세로형
    best_dc, best_rows = None, {}
    for c in range(min(3, nc)):
        yr, rows = None, {}
        for i in range(nr):
            x = df.iat[i, c]
            y = _yearrow(x)
            if y:
                yr = y
                continue
            if c and _yearrow(df.iat[i, c - 1]):     # '연도 | 월 | 값' 배치
                yr = _yearrow(df.iat[i, c - 1])
            ym = _ym(x, yr)
            if ym:
                rows[i] = pd.Timestamp(ym[0], ym[1], 1)
        if len(rows) > len(best_rows):
            best_dc, best_rows = c, rows
    if len(best_rows) >= 24:
        blocks, cur, prev = [], [], None
        for i in sorted(best_rows):
            d = best_rows[i]
            if prev is not None and d <= prev:
                blocks.append(cur)
                cur = []
            cur.append(i)
            prev = d
        blocks.append(cur)
        for b, rows in enumerate(blocks):
            for c in range(nc):
                if c == best_dc:
                    continue
                ser = {best_rows[i]: _num(df.iat[i, c]) for i in rows if best_rows[i] <= today}
                ser = {d: v for d, v in ser.items() if v is not None}
                if len(ser) >= 24:
                    out.append((f"세로 {b}-{c}", _ser(ser)))
    # 가로형: 1~12월 머리글이 한 행에 있는 경우(표가 여러 개 쌓여 있으면 표마다 후보 하나)
    for h in range(nr):
        cols = {}
        for c in range(nc):
            t = str(df.iat[h, c]).strip()[:3].lower()
            if t in MON and MON[t] not in cols.values():
                cols[c] = MON[t]
        if len(cols) < 12:
            continue
        yc = max(min(cols) - 1, 0)          # 연도 열 = 1월 열 바로 왼쪽
        ser = {}
        for i in range(h + 1, nr):
            y = _yearrow(df.iat[i, yc])
            if not y:
                if any(str(df.iat[i, k]).strip()[:3].lower() in MON for k in cols):
                    break       # 다음 표의 머리글
                continue
            for c, mo in cols.items():
                v = _num(df.iat[i, c])
                d = pd.Timestamp(y, mo, 1)
                if v is not None and d <= today:
                    ser[d] = v
        if len(ser) >= 24:
            out.append((f"가로 {h}", _ser(ser)))
    return out

def census_sold_hist(url, ref):
    """sold_cust.xlsx — 신규주택 판매 장기 이력(계절조정 전 월간 건수, 천 호).
    시트 이름·배치가 바뀌어 왔으므로(실측 2026-12: 'Annual','Monthly','Seasonal Factors') 열을 추측하지 않는다.
    모든 시트의 후보 열을 newressales(같은 발표, 계절조정 전 월간)의 최근 판매와 대조해, 겹치는 달의 90% 이상이 ±1천 호 안에서
    같은 열만 쓴다. 맞는 열이 없으면 지어내지 않고 시트·머리글 정보를 담아 실패한다."""
    ref = ref.dropna() if ref is not None else None
    if ref is None or len(ref) < 8:
        raise ValueError("대조할 최근 판매(newressales)가 없어 이력 열을 확정할 수 없음")
    xl = pd.ExcelFile(io.BytesIO(http(url)))
    today = pd.Timestamp.today().normalize()
    best, seen = None, []
    for sh in xl.sheet_names:
        df = xl.parse(sh, header=None)
        cands = _sheet_series(df, today)
        seen.append(f"{sh}{df.shape[0]}x{df.shape[1]}:{len(cands)}")
        for nm, s in cands:
            ov = s.index.intersection(ref.index)
            if len(ov) < 8:
                continue
            hit = float(((s[ov] - ref[ov]).abs() <= 1.0).mean())
            if best is None or (hit, len(s)) > (best[0], best[1]):
                best = (hit, len(s), s, f"{sh} {nm}", len(ov))
    if best is None:
        raise ValueError(f"최근 판매와 겹치는 열 없음 — 시트·후보 {' '.join(seen)[:90]}")
    if best[0] < 0.9:
        raise ValueError(f"최근 판매와 맞는 열 없음(최고 일치 {best[0]:.0%}, {best[3]}, 겹침 {best[4]}달)")
    return best[2]

def census_c30():
    """privsatime.xlsx — 민간 건설 지출(계절조정 연율, 백만 달러). 최신 행이 위, 'p'=잠정·'r'=개정 표시가 붙는다.
    반환 ({열이름: Series}, {열이름: {관측월: 'p'|'r'}})"""
    df = pd.read_excel(io.BytesIO(http("https://www.census.gov/construction/c30/xlsx/privsatime.xlsx")), sheet_name=0, header=None)
    hi = next(i for i in range(12) if str(df.iloc[i, 0]).strip().lower().startswith("date"))
    names = [" ".join(str(x).replace("_x000D_", " ").split()) for x in df.iloc[hi].tolist()]
    want = {"total": "Total", "residential": "Residential", "data_center": "Data center", "manufacturing": "Manufacturing",
            "power": "Power", "commercial": "Commercial", "office": "Office"}
    cols = {}
    for k, w in want.items():
        for j, n in enumerate(names):
            if n.lower().startswith(w.lower()):
                cols[k] = j
                break
    ser, flag = {k: {} for k in cols}, {}
    for i in range(hi + 1, len(df)):
        a = str(df.iloc[i, 0]).strip()
        m = re.fullmatch(r"([A-Za-z]{3})-(\d\d)([pr]?)", a)
        if not m:
            continue
        yy = int(m.group(2))            # 표는 1993년부터 — 'Dec-99'를 2099년으로 읽지 않도록 올해를 넘는 두 자리 연도는 1900년대
        d = pd.Timestamp(2000 + yy if 2000 + yy <= pd.Timestamp.today().year else 1900 + yy, MON[m.group(1).lower()], 1)
        if m.group(3):
            flag[d.strftime("%Y-%m")] = m.group(3)
        for k, j in cols.items():
            v = _num(df.iloc[i, j])
            if v is not None:
                ser[k][d] = v
    return {k: _ser(v) for k, v in ser.items() if v}, flag

MRTS_KINDS = {"total": "retail and food services sales, total", "nonstore": "nonstore retailers",
              "food_bev": "food and beverage stores", "health": "health and personal care stores",
              "autos": "motor vehicle and parts dealers", "building": "building mat", "general": "general merchandise stores"}

def census_mrts(years=11):
    """mrtssales92-present.xlsx — 업종별 월 소매판매(백만 달러). 시트=연도, 'ADJUSTED' 블록(계절조정)만 쓴다."""
    books = pd.read_excel(io.BytesIO(http("https://www.census.gov/retail/mrts/www/mrtssales92-present.xlsx")), sheet_name=None, header=None)
    out = {k: {} for k in MRTS_KINDS}
    ys = sorted([k for k in books if re.fullmatch(r"\d{4}", str(k).strip())], reverse=True)[:years]
    for y in ys:
        df = books[y]
        hdr_row = next((i for i in range(10) if any(re.match(r"[A-Za-z]{3}\.? \d{4}", str(x)) for x in df.iloc[i].tolist())), None)
        if hdr_row is None:
            continue
        mcols = {}
        for j, x in enumerate(df.iloc[hdr_row].tolist()):
            m = re.match(r"([A-Za-z]{3})\.? (\d{4})", str(x))
            if m and m.group(1).lower() in MON:
                mcols[j] = pd.Timestamp(int(m.group(2)), MON[m.group(1).lower()], 1)
        # 계절조정 구역 제목은 'ADJUSTED(2)'처럼 각주 번호가 붙는다(비조정 구역은 'NOT ADJUSTED') — 2026-12-15 첫 실행에서 못 찾음
        adj = next((i for i in range(len(df)) if str(df.iloc[i, 1]).strip().upper().startswith("ADJUSTED")), None)
        if adj is None:
            continue
        for i in range(adj + 1, len(df)):
            name = str(df.iloc[i, 1]).strip().lower()
            for k, w in MRTS_KINDS.items():
                if name.startswith(w) and not out[k].get("_done_" + y):
                    for j, d in mcols.items():
                        v = _num(df.iloc[i, j])
                        if v is not None:
                            out[k][d] = v
                    out[k]["_done_" + y] = True
    return {k: _ser({d: v for d, v in o.items() if not isinstance(d, str)}) for k, o in out.items() if len(o) > 1}

# ───────────── 주택 금리·재고 ─────────────
def freddie_pmms():
    """Freddie Mac PMMS 30년 고정 모기지 금리(%) — 주간(목요일)."""
    d = pd.read_csv(io.BytesIO(http("https://www.freddiemac.com/pmms/docs/PMMS_history.csv")))
    s = pd.Series(pd.to_numeric(d["pmms30"], errors="coerce").values, index=pd.to_datetime(d["date"], errors="coerce"))
    return s[s.index.notna()].dropna().sort_index()

def realtor_national():
    """Realtor.com 리서치 자료(전국 월간) — 매물 수·중위 호가·시장 체류일. {이름: Series}"""
    d = pd.read_csv(io.BytesIO(http("https://econdata.s3-us-west-2.amazonaws.com/Reports/Core/RDC_Inventory_Core_Metrics_Country_History.csv")))
    d = d[pd.to_numeric(d["month_date_yyyymm"], errors="coerce").notna()]
    idx = pd.to_datetime(d["month_date_yyyymm"].astype(int).astype(str), format="%Y%m")
    out = {}
    for k in ("active_listing_count", "median_listing_price", "median_days_on_market", "new_listing_count"):
        if k in d:
            out[k] = pd.Series(pd.to_numeric(d[k], errors="coerce").values, index=idx).dropna().sort_index()
    return out

# ───────────── 미국 에너지정보청(EIA) — 공개 XLS ─────────────
EIA = {"crude_stocks": ("pet", "WCESTUS1", "w", "원유 재고(전략비축 제외, 천 배럴)"),
       "crude_prod": ("pet", "WCRFPUS2", "w", "원유 생산(천 배럴/일)"),
       "ng_storage": ("ng", "NW2_EPG0_SWO_R48_BCF", "w", "천연가스 저장량(48개 주, Bcf)"),
       "wti": ("pet", "RWTC", "d", "WTI 현물($/배럴)"),
       "henry_hub": ("ng", "RNGWHHD", "d", "헨리허브 천연가스 현물($/MMBtu)")}

def eia_series(key):
    area, code, f, _ = EIA[key]
    df = pd.read_excel(io.BytesIO(http(f"https://www.eia.gov/dnav/{area}/hist_xls/{code}{f}.xls", headers=PLAIN)), sheet_name="Data 1", header=None, engine="xlrd")
    out = {}
    for i in range(2, len(df)):
        d = pd.to_datetime(df.iloc[i, 0], errors="coerce")
        v = _num(df.iloc[i, 1])
        if pd.notna(d) and v is not None:
            out[d.normalize()] = v
    return _ser(out)

# ───────────── 유럽통계청(Eurostat Comext) — EU 27개국의 한국 상대 월간 무역, HS 품목별 ─────────────
def comext_kr(codes, flow, since="2019-01"):
    """flow 1 = EU가 한국에서 수입, 2 = EU가 한국으로 수출. {HS: 월별 유로 금액}. 한국 전체 수출이 아니라 EU로 간 몫이다."""
    u = ("https://ec.europa.eu/eurostat/api/comext/dissemination/statistics/1.0/data/ds-045409?format=JSON&lang=en&freq=M&reporter=EU27_2020&partner=KR"
         f"&flow={flow}&indicators=VALUE_IN_EUROS&sinceTimePeriod={since}" + "".join(f"&product={c}" for c in codes))
    j = json.loads(http(u, timeout=90, headers=PLAIN))
    if j.get("size", [])[:3] != [1, 1, 1] or j["id"][3] != "product" or j["id"][-1] != "time":
        raise ValueError(f"응답 축이 예상과 다름 {j.get('id')} {j.get('size')}")
    pi, ti = (j["dimension"][k]["category"]["index"] for k in ("product", "time"))
    out = {}
    for c in codes:
        if c in pi:
            v = {pd.Timestamp(t + "-01"): j["value"].get(str(pi[c] * len(ti) + i)) for t, i in ti.items()}
            s = _ser({k: x for k, x in v.items() if x is not None})
            if len(s):
                out[c] = s
    return out, str(j.get("updated") or "")[:10]

# ───────────── 연준 G.17 산업생산 — 공개 텍스트 ─────────────
def fed_g17(codes, fname="ip_sa.txt"):
    """G.17 ipdisk 텍스트. 줄 형식이 '"이름" "코드" 연도 값…' 또는 '"코드" 연도 값…'이라 둘 다 받는다."""
    t = http(f"https://www.federalreserve.gov/releases/g17/ipdisk/{fname}").decode("latin-1")
    want = set(codes)
    out, names = {c: {} for c in codes}, {}
    tok = re.compile(r'"[^"]*"|\S+')
    for line in t.splitlines():
        ts = tok.findall(line)
        if len(ts) < 3:
            continue
        i = 0
        if ts[0].startswith('"') and ":" in ts[0]:
            nm = ts[0].strip('"')
            i = 1
        else:
            nm = None
        code = ts[i].strip('"') if i < len(ts) else ""
        if code not in want or i + 1 >= len(ts) or not re.fullmatch(r"\d{4}", ts[i + 1]):
            continue
        if nm:
            names[code] = nm
        yr = int(ts[i + 1])
        for m, v in enumerate(ts[i + 2:i + 14], 1):
            x = _num(v)
            if x is not None:
                out[code][pd.Timestamp(yr, m, 1)] = x
    return {c: _ser(v) for c, v in out.items() if v}, names

# ───────────── 미국 노동통계국(BLS) 공개 API v1(키 없음, 하루 요청 수 제한) ─────────────
def bls_v1(series, start, end):
    body = json.dumps({"seriesid": list(series), "startyear": str(start), "endyear": str(end)}).encode()
    j = json.loads(http("https://api.bls.gov/publicAPI/v1/timeseries/data/", data=body, headers={"Content-Type": "application/json"}))
    if j.get("status") != "REQUEST_SUCCEEDED":
        raise RuntimeError(f"BLS {j.get('status')}: {' '.join(j.get('message') or [])[:160]}")
    out, msg = {}, " ".join(j.get("message") or [])
    for s in j["Results"]["series"]:
        d = {}
        for r in s.get("data", []):
            p = r.get("period", "")
            if p.startswith("M") and p != "M13":
                v = _num(str(r.get("value", "")).replace(",", ""))
                if v is not None:
                    d[pd.Timestamp(int(r["year"]), int(p[1:]), 1)] = v
        if d:
            out[s["seriesID"]] = _ser(d)
    return out, msg

# ───────────── 뉴욕연은 GSCPI · 지정학 위험(GPR) ─────────────
def nyfed_gscpi():
    df = pd.read_excel(io.BytesIO(http("https://www.newyorkfed.org/medialibrary/research/interactives/gscpi/downloads/gscpi_data.xlsx")),
                       sheet_name=0, header=None, engine="xlrd")
    out = {}
    for i in range(len(df)):
        d = pd.to_datetime(df.iloc[i, 0], errors="coerce", format="mixed")
        v = _num(df.iloc[i, 1])
        if pd.notna(d) and v is not None:
            out[pd.Timestamp(d.year, d.month, 1)] = v
    return _ser(out)

def gpr_daily():
    df = pd.read_excel(io.BytesIO(http("https://www.matteoiacoviello.com/gpr_files/data_gpr_daily_recent.xls")), sheet_name=0, engine="xlrd")
    idx = pd.to_datetime(df["DAY"].astype(int).astype(str), format="%Y%m%d", errors="coerce")
    out = {}
    for k in ("GPRD", "GPRD_ACT", "GPRD_THREAT"):
        if k in df:
            out[k] = pd.Series(pd.to_numeric(df[k], errors="coerce").values, index=idx).dropna().sort_index()
    return out

def gpr_monthly():
    df = pd.read_excel(io.BytesIO(http("https://www.matteoiacoviello.com/gpr_files/data_gpr_export.xls")), sheet_name=0, engine="xlrd")
    idx = pd.to_datetime(df["month"], errors="coerce")
    return {k: pd.Series(pd.to_numeric(df[k], errors="coerce").values, index=idx).dropna().sort_index()
            for k in ["GPR", "GPRT", "GPRA"] + [c for c in df if str(c).startswith("GPRC_")] if k in df}      # GPRC_* = 나라별(그 나라를 다룬 기사 비중 %)

# ───────────── IMF PortWatch — 해협·운하 일별 통과(공개 내려받기) ─────────────
def portwatch_chokepoints(since="2022-01-01"):
    """일별 통과 선박 수·적재 용량. 항만별 원자료(약 680MB)는 너무 커서 받지 않는다."""
    b = http("https://portwatch.imf.org/api/download/v1/items/3da2b9ca97684916b75c4013f95d18ab/csv?layers=0", timeout=180)
    d = pd.read_csv(io.BytesIO(b), encoding="utf-8-sig")
    d["date"] = pd.to_datetime(d["date"], errors="coerce")
    d = d[d["date"] >= pd.Timestamp(since)]
    keep = [c for c in ("n_total", "n_tanker", "n_container", "n_dry_bulk", "capacity", "capacity_tanker", "capacity_container") if c in d]
    return {nm: g.set_index("date")[keep].sort_index() for nm, g in d.groupby("portname")}

# ───────────── GDELT DOC 2.0 — 공개 뉴스 보도량(기사 본문은 저장하지 않는다) ─────────────
def gdelt_volume(query, timespan="6m"):
    from urllib.parse import quote
    u = f"https://api.gdeltproject.org/api/v2/doc/doc?query={quote(query)}&mode=timelinevol&format=json&timespan={timespan}"
    j = json.loads(http(u, timeout=60, tries=2, pause=6))
    ser = (j.get("timeline") or [{}])[0].get("data", [])
    return _ser({pd.to_datetime(x["date"][:8], format="%Y%m%d"): float(x["value"]) for x in ser})

# ───────────── 공개 채용 게시판 API(Greenhouse·Lever) — 공고 수만 센다(본문 저장 안 함) ─────────────
def greenhouse_jobs(token):
    j = json.loads(http(f"https://boards-api.greenhouse.io/v1/boards/{token}/jobs", timeout=60))
    out = []
    for x in j.get("jobs", []):
        out.append({"id": str(x.get("id")), "title": x.get("title") or "", "loc": ((x.get("location") or {}).get("name") or "")[:60],
                    "first": (x.get("first_published") or x.get("updated_at") or "")[:10]})
    return out

def lever_jobs(site):
    j = json.loads(http(f"https://api.lever.co/v0/postings/{site}?mode=json", timeout=60))
    out = []
    for x in j:
        c = x.get("categories") or {}
        ts = x.get("createdAt")
        out.append({"id": str(x.get("id")), "title": x.get("text") or "", "loc": (c.get("location") or "")[:60],
                    "first": pd.Timestamp(ts, unit="ms").strftime("%Y-%m-%d") if ts else ""})
    return out

# ───────────── 미국 교통안전청(TSA) 공항 검색대 통과 인원 ─────────────
def tsa_throughput(year=None):
    """최근 약 1년은 기본 페이지, 그 전 해는 연도별 페이지(있을 때만)."""
    h = http("https://www.tsa.gov/travel/passenger-volumes" + (f"/{year}" if year else "")).decode("utf-8", "replace")
    t = pd.read_html(io.StringIO(h))[0]
    s = pd.Series(pd.to_numeric(t.iloc[:, 1].astype(str).str.replace(",", ""), errors="coerce").values,
                  index=pd.to_datetime(t.iloc[:, 0], errors="coerce"))
    return s[s.index.notna()].dropna().sort_index()

# ───────────── 관세청 품목별 수출입실적(공공데이터포털 OpenAPI) — 무료 서비스 키 필요 ─────────────
def customs_kr(key, hs, start, end):
    """키는 GitHub 비밀값(DATA_GO_KR_KEY)으로만 받는다 — 코드·화면·저장소에 남기지 않는다. 조회 기간 1년 이내."""
    import xml.etree.ElementTree as ETree
    from urllib.parse import urlencode
    q = urlencode({"serviceKey": key, "strtYymm": start, "endYymm": end, "hsSgn": hs}, safe="%")
    last = None
    for path in ("Itemtrade/getItemtradeList", "nitemtrade/getNitemtradeList"):
        try:
            b = http(f"https://apis.data.go.kr/1220000/{path}?{q}", timeout=60, tries=2)
            root = ETree.fromstring(b)
        except Exception as e:
            last = e
            continue
        code = (root.findtext(".//resultCode") or "").strip()
        if code and code not in ("00", "0", "000"):
            last = RuntimeError(f"관세청 응답 {code} {(root.findtext('.//resultMsg') or '')[:60]}")
            continue
        by = {}
        for it in root.iter("item"):
            d = {c.tag.lower(): (c.text or "").strip() for c in it}
            ym = d.get("year", "")
            if re.fullmatch(r"\d{4}\.\d{2}", ym):
                code = re.sub(r"\D", "", d.get("hscd") or d.get("hscode") or d.get("hssgn") or "")
                by.setdefault(ym.replace(".", ""), []).append((code, [_num(d.get(k)) for k in ("expdlr", "expwgt", "impdlr", "impwgt")]))
        out = []
        for ym, rows in sorted(by.items()):
            exact = [v for c, v in rows if c == hs]          # 요청한 HS 단위의 합계 행이 있으면 그것만(하위 품목과 이중 합산 금지)
            use = exact[:1] if exact else [v for _, v in rows]
            tot = [sum(x[j] for x in use if x[j] is not None) if any(x[j] is not None for x in use) else None for j in range(4)]
            out.append({"ym": ym, "exp_usd": tot[0], "exp_kg": tot[1], "imp_usd": tot[2], "imp_kg": tot[3], "rows": len(rows)})
        if out:
            return out
        last = RuntimeError("응답에 월별 행이 없음(형식 확인 필요)")
    raise last

# ───────────── 미국 원자력규제위원회(NRC) 원전 출력 보고(최근 365일, 공공 자료) ─────────────
def nrc_power():
    u = ("https://www.nrc.gov/documents-reports/document-collections/events-reports-associated-with/"
         "power-reactor-status-reports/PowerReactorStatusForLast365Days.txt")
    t = http(u, timeout=60).decode("utf-8", "replace").splitlines()
    rows = [l.split("|") for l in t[1:] if l.count("|") >= 2]
    d = pd.DataFrame([r[:3] for r in rows], columns=["d", "unit", "p"])
    d["d"] = pd.to_datetime(d["d"], errors="coerce").dt.normalize()
    d["p"] = pd.to_numeric(d["p"], errors="coerce")
    d = d.dropna()
    s = d.groupby("d")["p"].mean()
    return s[d.groupby("d")["unit"].count() >= 50].sort_index()       # 원전 50기 이상 보고된 날만(누락일 왜곡 방지)
