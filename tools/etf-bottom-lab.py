#!/usr/bin/env python3
"""ETF 장기 저점권 월봉 매집 흔적 연구 (사전 등록 docs/2026-12-23-etf-bottom-accumulation.md · 보고 전용 · 산식·화면·원장 변경 없음)

  python tools/etf-bottom-lab.py fetch /tmp/lab-data      # 야후 일봉 최대 기간 · SEC N-PORT 월별 발행·환매 · ProShares 좌수 · 금리·주택
  python tools/etf-bottom-lab.py sb    /tmp/lab-data      # 화면 evaluate() 강한매수 약 12년 소급(main.analyze 그대로)
  python tools/etf-bottom-lab.py run   /tmp/lab-data      # 분석 → 표준출력 요약 + /tmp/etf-out.json
원본 시세는 저장소에 커밋하지 않는다.
"""
import concurrent.futures as cf, io, json, os, pickle, re, subprocess, sys, time, zipfile
import numpy as np, pandas as pd

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
UA = {"User-Agent": "Mozilla/5.0 (etf research script)"}

# ── 대상(고정) : 티커 → (분류, 배수, 기초 묶음, 화면 분류) · 레버리지는 기초 짝 티커를 함께 ──
_U1 = """SPY:SP500:미국 지수 QQQ:NDX:미국 지수 IWM:R2K:미국 지수 DIA:DJIA:미국 지수 MDY:SP400:미국 지수 XLK:TECH:빅테크 XLF:FIN:금융 FXO:FIN:금융
XLE:ENERGY:원자재·유가 XLV:HEALTH:헬스케어 XLI:INDU:산업재 XLY:DISC:산업재 XLP:STAPLE:경기방어 XLU:UTIL:경기방어 XLB:MATL:산업재 XLRE:REIT:리츠 VNQ:REIT:리츠
XLC:COMM:빅테크 SMH:SEMI:반도체·GPU SOXX:SEMI:반도체·GPU XBI:BIO:헬스케어 IBB:BIO:헬스케어 ITB:HOME:주택 XHB:HOME:주택 KRE:BANK:금융 KBE:BANK:금융 IAI:BROK:금융
KIE:INSUR:금융 IHI:MEDT:헬스케어 XRT:RETAIL:산업재 XOP:OILG:원자재·유가 OIH:OILG:원자재·유가 XME:METAL:원자재·희토류 GDX:GOLDM:원자재·금 GDXJ:GOLDM:원자재·금
SIL:SILVM:원자재·금 ITA:DEF:방산·드론 IYT:TRAN:산업재 JETS:AIR:산업재 TAN:SOLAR:에너지·원전 ICLN:CLEAN:에너지·원전 PBW:CLEAN:에너지·원전 LIT:LITH:전기차·자율주행
URA:URAN:에너지·원전 IGV:SOFT:소프트웨어 HACK:CYBER:소프트웨어 SKYY:CLOUD:소프트웨어 FDN:INET:빅테크 ARKK:INNOV:빅테크 ARKG:GENO:헬스케어 KWEB:CHNET:빅테크
COPX:COPM:원자재·희토류 REMX:RARE:원자재·희토류 MOO:AGRI:원자재·농산물 XPH:PHARM:헬스케어 SCHD:DIV:경기방어 EEM:EM:미국 지수 EFA:DEV:미국 지수 FXI:CHINA:미국 지수
MCHI:CHINA:미국 지수 EWY:KOREA:한국 지수 EWJ:JAPAN:미국 지수 EWZ:BRAZIL:미국 지수 INDA:INDIA:미국 지수 EWT:TAIWAN:미국 지수 EWW:MEXICO:미국 지수 TUR:TURKEY:미국 지수
ILF:LATAM:미국 지수 TLT:TSY20:경기방어 IEF:TSY10:경기방어 LQD:CREDIT:경기방어 HYG:HY:경기방어 EMB:EMBOND:경기방어 GLD:GOLD:원자재·금 SLV:SILVER:원자재·금
USO:OIL:원자재·유가 UNG:GAS:원자재·유가 DBA:AGCOM:원자재·농산물 DBC:COMDTY:원자재·농산물 CPER:COPPER:원자재·희토류 PPLT:PLAT:원자재·금 DRAM:SEMI:반도체·메모리
NANC:SP500:정치·의회 거래 GOP:SP500:정치·의회 거래 MAGA:SP500:정치·의회 거래"""
_UL = """NAIL:3:ITB SOXL:3:SOXX TQQQ:3:QQQ LABU:3:XBI FAS:3:XLF TNA:3:IWM UPRO:3:SPY SPXL:3:SPY TECL:3:XLK ERX:2:XLE CURE:3:XLV DRN:3:VNQ EDC:3:EEM YINN:3:FXI NUGT:2:GDX
JNUG:2:GDXJ GDXU:3:GDX FNGU:3:QQQ BULZ:3:QQQ DUSL:3:XLI DPST:3:KRE RETL:3:XRT UTSL:3:XLU DFEN:3:ITA MIDU:3:MDY TMF:3:TLT TYD:3:IEF KORU:3:EWY UDOW:3:DIA URTY:3:IWM
UMDD:3:MDY WEBL:3:FDN HIBL:3:SPY PILL:3:XPH TPOR:3:IYT WANT:3:XLY BRZU:2:EWZ GUSH:2:XOP INDL:2:INDA UYG:2:XLF SSO:2:SPY QLD:2:QQQ DDM:2:DIA MVV:2:MDY UWM:2:IWM ROM:2:XLK
USD:2:SMH UYM:2:XLB UGE:2:XLP DIG:2:XLE RXL:2:XLV URE:2:VNQ UCC:2:XLY UXI:2:XLI BIB:2:IBB UBT:2:TLT UGL:2:GLD AGQ:2:SLV UCO:2:USO BOIL:2:UNG EET:2:EEM XPP:2:FXI CWEB:2:KWEB"""
_UI = """SOXS:SOXX SQQQ:QQQ TZA:IWM FAZ:XLF LABD:XBI SPXS:SPY SPXU:SPY ERY:XLE DRV:VNQ DUST:GDX JDST:GDXJ YANG:FXI TMV:TLT TBT:TLT SDOW:DIA SH:SPY PSQ:QQQ SDS:SPY QID:QQQ TWM:IWM
SKF:XLF SCO:USO KOLD:UNG ZSL:SLV GLL:GLD DRIP:XOP TECS:XLK"""
_K1 = """069500:KS200 229200:KQ150 091160:KRSEMI 091170:KRBANK 091180:KRAUTO 117460:KRCHEM 117680:KRSTEEL 117700:KRCON 140700:KRINS 102970:KRBROK 139260:KRIT 139230:KRHEAVY
139270:KRFIN 139290:KRDISC 227540:KRHEALTH 266420:KRHEALTH 244580:KRBIO 305720:KRBATT 305540:KRBATT 157490:KRSOFT 228790:KRCOSM 228800:KRTRAVEL 140710:KRTRANS 102960:KRMACH
098560:KRTEL 132030:GOLD 130680:OIL 261220:OIL 192090:CHINA 133690:NDX 143850:SP500 453650:FIN 0173Y0:KRNEW 0123G0:KRNEW 0183J0:KRNEW"""
_KL = """122630:2:069500 123320:2:069500 233740:2:229200 204480:2:192090 243880:2:139260 243890:2:117460 267770:2:069500 412570:2:305720"""
_KI = """114800:069500 252670:069500 251340:229200"""
EXCLUDED = {"HQH": "폐쇄형 펀드(CEF) — 좌수 발행·환매가 없어 매집·유입을 볼 수 없음"}


def universe():
    U = {}
    for x in _U1.replace("\n", " ").split(" "):      # 화면 분류에 공백이 있는 이름이 있어 ':' 개수로 다시 붙인다
        if ":" in x: k, f, c = x.split(":"); U[k] = dict(cls="US1", lev=1, fam=f, cat=c); last = k
        elif x: U[last]["cat"] += " " + x
    for x in _UL.split(): k, l, b = x.split(":"); U[k] = dict(cls="USL", lev=int(l), fam=U[b]["fam"], cat=U[b]["cat"], base=b)
    for x in _UI.split(): k, b = x.split(":"); U[k] = dict(cls="INV", lev=-1, fam=U[b]["fam"], cat=U[b]["cat"], base=b)
    for x in _K1.split(): k, f = x.split(":"); U[k + ".KS"] = dict(cls="KR1", lev=1, fam=f, cat="한국 지수")
    for x in _KL.split(): k, l, b = x.split(":"); U[k + ".KS"] = dict(cls="KRL", lev=2, fam=U[b + ".KS"]["fam"], cat="한국 지수", base=b + ".KS")
    for x in _KI.split(): k, b = x.split(":"); U[k + ".KS"] = dict(cls="INV", lev=-1, fam=U[b + ".KS"]["fam"], cat="한국 지수", base=b + ".KS")
    return U


# ══════════════ 수집 ══════════════
def _yahoo(tk):
    import yfinance as yf
    for i in range(3):
        try:
            t = yf.Ticker(tk); d = t.history(period="max", interval="1d", auto_adjust=False)
            if d is None or len(d) < 60: raise ValueError(f"{0 if d is None else len(d)}봉")
            d.index = pd.to_datetime([x.date() for x in d.index]); cols = ["Open", "High", "Low", "Close", "Adj Close", "Volume"]
            sp = [(str(x.date()), float(r)) for x, r in d.get("Stock Splits", pd.Series(dtype=float)).items() if r and r != 1]
            d = d[cols].dropna(subset=["Open", "High", "Low", "Close"]); d = d[(d["Close"] > 0) & (d["Low"] > 0)]
            return tk, d[~d.index.duplicated(keep="last")], sp, None
        except Exception as e: err = str(e)[:80]; time.sleep(2 + 3 * i)
    return tk, None, [], err


def _robots(url, log=None):
    """robots.txt를 먼저 읽고 금지면 받지 않는다(우회하지 않는다)."""
    import requests, urllib.robotparser as rp
    from urllib.parse import urlparse
    h = urlparse(url); r = requests.get(f"{h.scheme}://{h.netloc}/robots.txt", headers=UA, timeout=30)
    if log: log(f"robots {h.netloc} HTTP {r.status_code} · 앞부분 {re.sub(chr(10), ' / ', r.text[:160])!r}")
    if r.status_code == 404: return True
    if r.status_code != 200: return False
    p = rp.RobotFileParser(); p.parse(r.text.splitlines()); return p.can_fetch(UA["User-Agent"], url)


class HttpFile(io.RawIOBase):
    """큰 zip에서 필요한 표만 범위 요청으로 읽는다(전체 내려받기 없음)."""
    def __init__(s, url):
        import requests
        s.S = requests.Session(); s.S.headers.update(UA); s.url = url; s.pos = 0; s.got = 0
        r = s.S.get(url, headers={"Range": "bytes=0-0"}, timeout=60)
        if r.status_code != 206: raise ValueError(f"HTTP {r.status_code}")
        s.size = int(r.headers["Content-Range"].split("/")[1])
    def seekable(s): return True
    def readable(s): return True
    def tell(s): return s.pos
    def seek(s, o, w=0): s.pos = o if w == 0 else (s.pos + o if w == 1 else s.size + o); return s.pos
    def readinto(s, b):
        n = min(len(b), s.size - s.pos)
        if n <= 0: return 0
        r = s.S.get(s.url, headers={"Range": f"bytes={s.pos}-{s.pos + n - 1}"}, timeout=120); r.raise_for_status()
        b[:len(r.content)] = r.content; s.pos += len(r.content); s.got += len(r.content); time.sleep(0.15); return len(r.content)


def fetch_nport(tickers, log):
    """SEC N-PORT 분기 자료 — 펀드가 신고한 월별 발행·재투자·환매 금액과 순자산. 반환 DataFrame[t, month, sales, reinv, redem, na, filed, ret]"""
    import requests
    base = "https://www.sec.gov"
    page = base + "/data-research/sec-markets-data/form-n-port-data-sets"
    if not _robots(page, log) or not _robots(base + "/files/company_tickers_mf.json"): log("N-PORT: robots 금지 — 받지 않음"); return None
    r = requests.get(base + "/files/company_tickers_mf.json", headers=UA, timeout=60)
    if r.status_code != 200: log(f"N-PORT: 티커표 HTTP {r.status_code} — 우회하지 않고 중단"); return None
    j = r.json(); ix = {f: i for i, f in enumerate(j["fields"])}
    ser = {row[ix["symbol"]]: row[ix["seriesId"]] for row in j["data"]}
    want = {ser[t]: t for t in tickers if t in ser}; log(f"N-PORT: 티커표 {len(ser)} · 대상 {len(tickers)} 중 연결 {len(want)} · 없음 {sorted(set(tickers) - set(want.values()))}")
    r = requests.get(page, headers=UA, timeout=60)
    if r.status_code != 200: log(f"N-PORT: 목록 HTTP {r.status_code} — 중단"); return None
    urls = sorted(set(re.findall(r'href="([^"]*nport[^"]*\.zip)"', r.text)), key=lambda u: re.search(r"(20\d\dq\d)", u).group(1) if re.search(r"(20\d\dq\d)", u) else u)
    log(f"N-PORT: 분기 파일 {len(urls)}개 {urls[0].split('/')[-1] if urls else ''}~{urls[-1].split('/')[-1] if urls else ''}")
    def one(u):
        u = u if u.startswith("http") else base + u
        try:
            f = HttpFile(u); z = zipfile.ZipFile(io.BufferedReader(f, 1 << 20)); nm = {os.path.basename(n).upper(): n for n in z.namelist()}
            rd = lambda k, **kw: pd.read_csv(z.open(nm[k + ".TSV"]), sep="\t", dtype=str, low_memory=False, on_bad_lines="skip", **kw)
            fi = rd("FUND_REPORTED_INFO"); fi = fi[fi["SERIES_ID"].isin(want)]; su = rd("SUBMISSION"); su = su[su["ACCESSION_NUMBER"].isin(fi["ACCESSION_NUMBER"])]
            mr = None
            if "MONTHLY_TOTAL_RETURN.TSV" in nm: mr = rd("MONTHLY_TOTAL_RETURN"); mr = mr[mr["ACCESSION_NUMBER"].isin(fi["ACCESSION_NUMBER"])].drop_duplicates("ACCESSION_NUMBER")
            d = fi.merge(su, on="ACCESSION_NUMBER", how="left", suffixes=("", "_s"))
            if mr is not None: d = d.merge(mr, on="ACCESSION_NUMBER", how="left", suffixes=("", "_r"))
            return u, d, f.got / 1e6, None
        except Exception as e: return u, None, 0, str(e)[:120]
    out = []
    with cf.ThreadPoolExecutor(3) as ex:
        for u, d, mb, e in ex.map(one, urls):
            if e: log("N-PORT 실패", u.split("/")[-1], e); continue
            out.append(d); log(f"N-PORT {u.split('/')[-1]} 행 {len(d)} · {mb:.1f}MB")
    if not out: return None
    log("N-PORT 열:", [c for c in out[-1].columns if re.search("FLOW|NET_ASSETS|DATE|PERIOD|RETURN", c)])
    A = pd.concat(out, ignore_index=True); A["t"] = A["SERIES_ID"].map(want); return A


def fetch(dst):
    os.makedirs(dst, exist_ok=True); lines = []
    def log(*a): s = " ".join(map(str, a)); print(s, flush=True); lines.append(s)
    U = universe(); extra = ["^GSPC", "^TNX", "^VIX", "^VXN", "^HGX", "^DJUSHB", "^KS11"]
    log("대상", len(U), pd.Series([v["cls"] for v in U.values()]).value_counts().to_dict())
    P, SP, bad = {}, {}, {}
    with cf.ThreadPoolExecutor(5) as ex:
        for tk, d, sp, e in ex.map(_yahoo, list(U) + extra):
            if d is None: bad[tk] = e
            else: P[tk] = d; SP[tk] = sp
    log(f"야후 {len(P)}개 · 실패 {bad}")
    log("시작 연도:", pd.Series({t: d.index[0].year for t, d in P.items() if t in U}).value_counts().sort_index().to_dict())
    log("마지막 날:", pd.Series({t: str(d.index[-1].date()) for t, d in P.items()}).value_counts().head(4).to_dict())
    import yfinance as yf; INF = {}
    for t in ["NAIL", "ITB", "XHB", "SOXL", "TQQQ", "LABU", "FAS", "UYG"]:
        try: i = yf.Ticker(t).info; INF[t] = {k: i.get(k) for k in ("totalAssets", "navPrice", "sharesOutstanding", "longName", "category")}
        except Exception as e: INF[t] = str(e)[:60]
    log("야후 순자산:", INF)
    us = [t for t, v in U.items() if v["cls"] in ("US1", "USL", "INV") and "." not in t and t != "VNQ"]
    try: NP = fetch_nport(us, log)
    except Exception as e: NP = None; log("N-PORT 전체 실패", str(e)[:160])
    # ProShares 공식 '과거 NAV' 내려받기(일별 좌수·순자산)
    PS = {}; psl = ["TQQQ", "UYG", "SSO", "QLD", "UPRO", "UDOW", "URTY", "UMDD", "DDM", "MVV", "UWM", "ROM", "USD", "UYM", "UGE", "DIG", "RXL", "URE", "UCC", "UXI", "BIB", "UBT", "UGL", "AGQ", "UCO", "BOIL", "EET", "XPP"]
    try:
        import requests; u0 = "https://accounts.profunds.com/etfdata/ByFund/{}-historical_nav.csv"
        if not _robots(u0.format("TQQQ")): log("ProShares: robots 금지·확인 불가 — 받지 않음")
        else:
            for t in psl:
                r = requests.get(u0.format(t), headers=UA, timeout=40)
                if r.status_code in (401, 403, 429): log(f"ProShares HTTP {r.status_code} — 중단(우회 없음)"); break
                if r.status_code != 200: log("ProShares", t, r.status_code); continue
                PS[t] = pd.read_csv(io.StringIO(r.text)); time.sleep(0.4)
            log(f"ProShares {len(PS)}개", list(next(iter(PS.values())).columns) if PS else "", {t: len(d) for t, d in list(PS.items())[:4]})
    except Exception as e: log("ProShares 실패", str(e)[:120])
    sys.path.insert(0, os.path.join(ROOT, "tools")); import econ_sources as ES
    MA = {}
    for k, f in (("pmms", ES.freddie_pmms), ("starts", lambda: ES.census_cust("https://www.census.gov/construction/nrc/xls/starts_cust.xlsx")),
                 ("permits", lambda: ES.census_cust("https://www.census.gov/construction/nrc/xls/permits_cust.xlsx")),
                 ("sold", lambda: ES.census_sold_hist("https://www.census.gov/construction/nrs/xls/sold_cust.xlsx", ES.census_nrs().get("sold")))):
        try: MA[k] = f(); log("거시", k, len(MA[k]), str(MA[k].index[0])[:10], str(MA[k].index[-1])[:10], round(float(MA[k].iloc[-1]), 2))
        except Exception as e: log("거시 실패", k, str(e)[:120])
    pickle.dump(dict(P=P, SP=SP, NP=NP, PS=PS, MA=MA, INF=INF, log=lines), open(os.path.join(dst, "etf.pkl"), "wb"))
    log(f"저장 {os.path.getsize(os.path.join(dst, 'etf.pkl')) / 1e6:.0f}MB")


def nport(dst):
    """SEC 자료만 다시 — 이용 안내대로 자기 이름을 밝히는 일반 이름으로 한 번만 시도하고, 거절이면 거기서 멈춘다."""
    UA["User-Agent"] = "etf-research-script/1.0 (non-commercial study)"
    f = os.path.join(dst, "etf.pkl"); Z = pickle.load(open(f, "rb")); U = universe(); log = lambda *a: print(*a, flush=True)
    try: Z["NP"] = fetch_nport([t for t, v in U.items() if v["cls"] in ("US1", "USL", "INV") and "." not in t and t != "VNQ"], log)
    except Exception as e: log("N-PORT 실패", str(e)[:200]); return
    pickle.dump(Z, open(f, "wb"))


# ══════════════ 강한매수 소급(main.analyze + 화면 evaluate 그대로) ══════════════
SB_YEARS = 13
def _sb_one(a):
    dst, tk, cat = a; sys.path.insert(0, ROOT); import main as M
    M._refetch_if_gaps = lambda df, t: (df, [])
    D = pickle.load(open(os.path.join(dst, "sb_in.pkl"), "rb")); M._fetch_daily = lambda t, days_back=520: D[t].copy()
    n = len(D[tk]); M.HIST_DAYS = max(30, min(252 * SB_YEARS - 260, n - 70))
    try:
        import contextlib
        with contextlib.redirect_stdout(io.StringIO()): r = M.analyze(tk, tk, cat)
        return tk, r, None
    except Exception as e: return tk, None, str(e)[:120]


def sb(dst):
    import multiprocessing as mp
    Z = pickle.load(open(os.path.join(dst, "etf.pkl"), "rb")); P, U = Z["P"], universe(); sys.path.insert(0, ROOT); import main as M
    tks = [t for t in P if t in U and U[t]["cls"] in ("US1", "USL")]
    cut = lambda d: d.iloc[-252 * SB_YEARS:].drop(columns=["Adj Close"]).tz_localize("America/New_York")
    D = {t: cut(P[t]) for t in set(tks) | {"QQQ"}}; pickle.dump(D, open(os.path.join(dst, "sb_in.pkl"), "wb"))
    M._refetch_if_gaps = lambda df, t: (df, []); M._fetch_daily = lambda t, days_back=520: D[t].copy()
    M.HIST_DAYS = len(D["QQQ"]) - 80; mkt = M.market_state("QQQ"); print("시장 국면 이력", len((mkt or {}).get("hist") or []))
    M.HIST_DAYS = len(D["QQQ"]) - 90; qcard = M.prepare_qqq_card(M.analyze("QQQ", "나스닥100 ETF", "시장 기준"), [], False)
    t0 = time.time(); rows, bad = [], {}
    with mp.Pool(os.cpu_count()) as pool:
        for tk, r, e in pool.imap_unordered(_sb_one, [(dst, t, U[t]["cat"]) for t in tks]):
            if e: bad[tk] = e
            else: rows.append(r)
    print(f"analyze {len(rows)}개 {time.time() - t0:.0f}초 · 실패 {bad}")
    M.attach_historical_market(rows, mkt); M.attach_historical_rs20(rows, mkt)
    vxn = {d.strftime("%Y-%m-%d"): round(float(v), 4) for d, v in P["^VXN"]["Close"].items()} if "^VXN" in P else {}
    out = []; rows.sort(key=lambda r: r["ticker"])
    for i in range(0, len(rows), 24):
        f = os.path.join(dst, f"sbraw{i}.json"); g = os.path.join(dst, f"sbout{i}.json")
        json.dump(dict(kind="backtest", earnings_excluded=True, hist_fields=M.HIST_FIELDS, market=mkt, qqq_card=qcard, macro=dict(vxn=vxn), stocks=rows[i:i + 24], failed=[]), open(f, "w"), ensure_ascii=False)
        r = subprocess.run(["node", "--max-old-space-size=6000", "tools/etf-sb-export.js", f, g], cwd=ROOT, capture_output=True, text=True)
        if r.returncode: print("내보내기 실패", r.stderr[-400:]); sys.exit(1)
        print(r.stdout.strip()); out += json.load(open(g)); os.remove(f); os.remove(g)
    json.dump(out, open(os.path.join(dst, "sb.json"), "w")); os.remove(os.path.join(dst, "sb_in.pkl"))
    A = pd.DataFrame(out, columns=["t", "d", "ph", "sb", "rev", "gr"]); print("강한매수 날", int(A.sb.sum()), "· 전체", len(A), "·", A.d.min(), "~", A.d.max())
    # 원장 대조(관심종목 ETF · 최근 30거래일 · 읽기만)
    try:
        g = os.path.join(dst, "led.json"); r = subprocess.run(["node", "tools/etf-sb-export.js", "signals.json", g, "ledger"], cwd=ROOT, capture_output=True, text=True); L = pd.DataFrame(json.load(open(g)), columns=["t", "d", "ph", "sb", "rev", "gr"]); os.remove(g)
        m = L.merge(A, on=["t", "d"], suffixes=("_l", "")); print(f"원장과 겹치는 {len(m)}행({m.t.nunique()}종목): 강한매수 여부 일치 {(m.sb == m.sb_l).mean():.1%} · 등급 일치 {(m.gr == m.gr_l).mean():.1%} · 국면 일치 {(m.ph == m.ph_l).mean():.1%} · 원장 강매 {int(m.sb_l.sum())} 소급 {int(m.sb.sum())}")
    except Exception as e: print("원장 대조 실패", str(e)[:200])


if __name__ == "__main__":
    cmd, dst = (sys.argv + ["", ""])[1:3]
    if cmd == "fetch": fetch(dst)
    elif cmd == "sb": sb(dst)
    elif cmd == "nport": nport(dst)
    elif cmd == "run":
        sys.path.insert(0, os.path.join(ROOT, "tools")); import etf_bottom_stats as S; S.run(dst, universe(), sys.argv[3:])
    else: sys.exit(__doc__)
