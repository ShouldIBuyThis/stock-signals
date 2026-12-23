"""보도량 급증 뉴스 TOP3 — 세계 긴장도 · 미국 증시 (첫 화면 배너 · 정보 제공용 · 점수·등급에 쓰지 않는다)

출처: GDELT Article List(GAL) — 전 세계 온라인 기사의 제목·매체·언어 목록(무료 · 키 없음 · 출처 표시 조건). 본문은 받지도 저장하지도 않는다.
방법: 최근 24시간(미국 정규장 마감 뒤 22:00 UTC 기준) 영어 기사 제목을 주제 규칙(RULES)에 맞춰 센다.
  1) 같은 제목(재송고·복제)은 1건, 낱말이 70% 이상 겹치는 제목도 1건으로 묶는다 → 고유 기사 수 A · 매체(도메인) 수 O
  2) 배수 = 오늘 비중(A ÷ 그날 전체 고유 기사) ÷ 직전 30일 평균 비중. 비중으로 재는 까닭: 주말·수집 누락으로 전체 기사 수가 흔들린다
     평소가 하루 5건 미만이면 5건으로 본다(드문 주제의 배수 과장 방지)
  3) 통과 기준: A ≥ 30 · O ≥ 20 · 배수 ≥ 1.5. 순위 = log2(배수) × log10(A). 기사 절반 이상이 겹치는 주제는 순위가 높은 하나만 남긴다
  4) 셋이 안 되면 채우지 않는다
이름: 규칙마다 사람이 쓴 한국어 이름이 있고, 더 구체적인 이름(변형)은 그 말이 실제 제목에 있는 보도가 25% 이상(매체 수로 셈)이고 5건 이상일 때, 가장 비중이 큰 것을 쓴다.
      우려·기대·확산처럼 해석이 들어간 말은 쓰지 않는다. AI 요약·번역 없음.
운영: tools/market-banner.py가 build()를 부른다. 첫 실행·규칙(RULES 등) 변경 때만 30일치(약 4GB)를 다시 센다
연구: python tools/news-top3.py --cache <폴더> --end 2026-12-22 --debug
"""
import argparse, collections, concurrent.futures as cf, datetime as dt, gzip, hashlib, json, math, os, re, time, urllib.error, urllib.request

BASE = "https://storage.googleapis.com/data.gdeltproject.org/gdeltv3/gal/"
CUT_H, DAYS, FLOOR, MIN_A, MIN_O, MIN_X, NEAR = 22, 30, 5.0, 30, 20, 1.5, 0.7

# 인도 개별 주식 시세 페이지·연예·스포츠·날씨처럼 시장 뉴스가 아닌 제목
NOISE = re.compile(r"share price|stock price|\bbse\b|\bnse\b|\bcrore|\blakh|\bltd\b|horoscope|box office|recipe|celebrit|movie|film|trailer|season \d|episode|\bnfl\b|\bnba\b|\bnhl\b|soccer|football|"
                   r"cricket|world cup|concert|album|singer|actor|actress|super bowl|bigg boss|premier league|quarterback|coach|playoff|obituary|lottery|video game|xbox|playstation|quiz|crossword|"
                   r"private placement|flow-through|closing of .*financing|(shareholder|investor|stockholder)s? alert|lead plaintiff|rns announcement")
WIRE = set("prnewswire.com prnewswire.co.uk globenewswire.com businesswire.com newsfilecorp.com accesswire.com accessnewswire.com einpresswire.com einnews.com openpr.com prweb.com prlog.org newswire.ca newswire.com 24-7pressrelease.com".split())      # 회사가 낸 보도자료 — 뉴스로 세지 않는다
UP = r"\b(rise|rises|rising|rose|jump|jumps|jumped|surge|surges|surged|soar|soars|soared|climb|climbs|gain|gains|rally|rallies|higher|record|spike|spikes)\b"
DN = r"\b(fall|falls|fell|falling|drop|drops|dropped|slump|slumps|slide|slides|plunge|plunges|plunged|tumble|tumbles|sink|sinks|lower|decline|declines|crash|crashes|ease|eases)\b"
ABROAD = re.compile(r"\b(uk|britain|british|india|indian|rbi|canada|canadian|australia\w*|japan\w*|china|chinese|euro\w*|germany?|turk\w*|nigeria\w*|pakistan\w*|philippine\w*|new zealand|south africa\w*|mexico|brazil\w*|argentin\w*|ghana|kenya|sri lanka|bangladesh|iran\w*|russia\w*|korea\w*|taiwan|singapore|malaysia\w*|indonesia\w*|ireland|irish|scotland|egypt\w*)\b")      # 미국 지표 주제(US 표시)에서 다른 나라 기사를 뺀다
US = "US"

# (id, 탭 g=세계 긴장도 m=미국 증시, 기본 이름, 규칙(제목에 모두 있어야 함), [(더 구체적인 이름, 제목에 있어야 할 말)])
RULES = [
    ("ukraine", "gm", "우크라이나 전쟁", [r"ukrain|kyiv|zelensk|\bputin|kremlin|russia", r"war\b|strike|drone|missile|attack|cease ?fire|peace|troops|offensive|frontline|kill|refiner|shelling"],
     [("우크라이나, 자국산 탄도미사일 사용", r"(ukrainian|domestically|home|own)[- ]?(made|built|produced)?[- ]ballistic"), ("우크라이나 평화 협상", r"peace|cease ?fire|talks|negotiat"), ("우크라이나 전쟁 에너지 시설 공격", r"refiner|oil (depot|terminal|facilit)|energy infrastructure"), ("우크라이나 전쟁 드론 공격", r"drone")]),
    ("iran", "gm", "이란 군사 긴장", [r"\biran", r"strike|attack|missile|war\b|drone|nuclear|military|airspace|retaliat|hearing|troops|uranium|enrich"],
     [("이란 관련 드론 공격", r"drone"), ("이란 핵 문제", r"nuclear|uranium|enrich"), ("이란 전쟁 미 의회 청문회", r"hearing|summon|subpoena|testif"), ("이란 전쟁", r"\bwar\b")]),
    ("israel", "gm", "이스라엘·가자 분쟁", [r"israel|gaza|hamas|hezbollah|lebanon|west bank|netanyahu", r"strike|attack|war\b|kill|cease ?fire|truce|troops|hostage|military|talks|settle|raid|aid\b"],
     [("가자 휴전 협상", r"cease ?fire|truce"), ("레바논 공습", r"lebanon|hezbollah"), ("요르단강 서안 충돌", r"west bank|settler")]),
    ("redsea", "gm", "홍해 항로·후티 반군", [r"houthi|red sea|bab.el.mandeb|yemen"], []),
    ("hormuz", "gm", "호르무즈 해협 긴장", [r"hormuz"], []),
    ("canal", "gm", "파나마·수에즈 운하 통항", [r"panama canal|suez canal"], []),
    ("tanker", "gm", "유조선·해상 운송로 위협", [r"\btankers?\b|cargo ship|shipping lane|merchant (ship|vessel)|shadow fleet", r"seiz|attack|board|sanction|block|intercept|sink|hit|strike|pirat"], [("러시아 그림자 선단 단속", r"shadow fleet")]),
    ("taiwan", "gm", "대만해협 긴장", [r"taiwan", r"militar|drill|strait|invasion|invade|warship|blockade|\bpla\b|arms (sale|package)|defen[cs]e|war\b|reunif"], [("대만 주변 중국 군사훈련", r"drill|exercise"), ("미국의 대만 무기 판매", r"arms (sale|package)")]),
    ("scs", "gm", "남중국해 분쟁", [r"south china sea|scarborough|second thomas|spratly|coast guard.*(china|philippine)|(china|philippine).*coast guard"], []),
    ("china_japan", "gm", "중국·일본 갈등", [r"china|chinese|beijing", r"japan|tokyo|takaichi", r"tension|militar|row|dispute|warn|ban|radar|island|jets?\b"], []),
    ("nkorea", "gm", "북한 핵·미사일", [r"north korea|pyongyang|kim jong"], [("북한 핵전력 확대 선언", r"nuclear (force|arsenal|weapon)|expan"), ("북한 미사일 발사", r"launch|fires|test")]),
    ("indpak", "gm", "인도·파키스탄 긴장", [r"\bindia", r"pakistan", r"attack|strike|militar|border|cease ?fire|war\b|terror"], []),
    ("venezuela", "gm", "베네수엘라 긴장", [r"venezuela|maduro|caracas", r"\boil\b|tanker|blockade|militar|airstrike|warship|troops|sanction|invasion|coup"], [("베네수엘라 원유 봉쇄", r"oil|tanker|blockade")]),
    ("nato", "gm", "유럽 방위비·나토 군비", [r"\bnato\b|european defen[cs]e|defen[cs]e spending|rearm"], []),
    ("terror", "gm", "테러 공격", [r"terror(ist|ism)?\b|suicide bomb|car bomb", r"attack|bomb|kill|plot|arrest|threat"], []),
    ("cyber", "gm", "사이버 공격", [r"cyber ?-?attack|cyber ?-?security|ransomware|\bhack(ed|ers|ing)?\b|cyber threat"],
     [("호주 사이버 공격", r"australia"), ("랜섬웨어 공격", r"ransomware")]),
    ("breach", "m", "개인정보 유출 사고", [r"data breach"], []),      # 기업 사고라 세계 긴장도 탭에는 넣지 않는다
    ("sanction", "gm", "경제 제재", [r"\bsanction(s|ed|ing)?\b"], [("러시아 제재", r"russia|moscow"), ("이란 제재", r"\biran"), ("중국 제재", r"china|chinese|beijing"), ("베네수엘라 제재", r"venezuela")]),
    ("tariff", "gm", "관세·무역 협상", [r"\btariffs?\b|trade war|trade deal|trade talks|import dut"],
     [("미 대법원 관세 판결", r"supreme court|refund"), ("미·중 무역 협상", r"(china|beijing).*(\bus\b|u\.s|trump|america)|(\bus\b|u\.s|trump|america).*(china|beijing)"), ("미국·EU 무역 협상", r"(\beu\b|europe).*(\bus\b|u\.s|trump|america)|(\bus\b|u\.s|trump|america).*(\beu\b|europe)"),
      ("캐나다·인도 무역 협상", r"canad.*\bindia|\bindia.*canad"), ("미국·캐나다 무역 협상", r"canad.*(\bus\b|u\.s|trump|america)|(\bus\b|u\.s|trump|america).*canad"), ("미국·인도 무역 협상", r"\bindia.*(\bus\b|u\.s|trump|america)|(\bus\b|u\.s|trump|america).*\bindia"), ("관세 부담 물가 영향", r"price|inflation|cost")]),
    ("chipban", "gm", "AI 반도체 수출 규제", [r"\bchips?\b|nvidia|semiconductor", r"export|curb|restrict|\bban\b|smuggl|\bbill\b|congress|senate|loophole|countermeasure|beijing"],
     [("미 의회, AI 반도체 수출 규제 통과", r"pass(es|ed)|backs|approves|congress (just|moves)"), ("중국, 반도체 수출 규제에 반발", r"(china|beijing).*(warn|countermeasure|retaliat|oppos)")]),
    ("rareearth", "gm", "희토류·핵심광물 공급", [r"rare earths?|critical minerals?"], []),
    ("airspace", "gm", "드론 영공 침범", [r"\bdrones?\b", r"airport|airspace|incursion|sighting"], []),
    # ── 미국 증시 ──
    ("fed", "m", "연준 금리 전망", [r"\bfed\b|federal reserve|fomc|powell|fed chair", r"\brates?\b|\bcuts?\b|hike|hold|polic|inflation|chair|minutes|independen|nominee|pick"],
     [("차기 연준 의장 인선", r"chair|nominee|pick|successor"), ("연준 금리 인상 전망", r"(rate )?hikes?\b|rais(e|es|ing) rates|higher rates"), ("연준 금리 인하 전망", r"rate cuts?|cut(s|ting)? rates|lower rates|\bcuts?\b")]),
    ("boj", "m", "일본은행 금리 정책", [r"bank of japan|\bboj\b"], [("일본은행 금리 인상", r"hike|rais|highest")]),
    ("inflation", "m", "물가 지표", [US, r"\binflation\b|consumer prices|\bcpi\b|\bpce\b"], [("물가 상승세 둔화", r"cool|eas(e|es|ing)|slow|lower|fall"), ("물가 상승 압력", r"high|rise|rising|concern|hot|accelerat|soar")]),
    ("jobs", "m", "고용 지표", [US, r"jobless claims|unemployment|payrolls?\b|jobs report|labor market|hiring"], [("신규 실업수당 청구", r"jobless claims"), ("실업률 상승", r"unemployment.*(rise|high|jump|climb)")]),
    ("layoff", "m", "기업 감원", [r"\blay ?-?offs?\b|job cuts|cut(ting)? \d[\d,]* jobs|workforce reduction"], []),
    ("consumer", "m", "소비 지표", [US, r"consumer (confidence|sentiment|spending)|retail sales|holiday (sales|spending)"],
     [("소비자 신뢰지수 하락", r"confidence.*(drop|fall|fell|slip|slid|declin|sink|slump|low|worsen|weak)"), ("연말 소비", r"holiday|christmas")]),
    ("gdp", "m", "경제 성장률", [US, r"\bgdp\b|economic growth|economy (grew|grows|expand|shr[ia]nk|slow)"], []),
    ("housing", "m", "주택시장", [US, r"mortgage rates?|home sales|housing (starts|market)|home prices"], [("모기지(주택담보대출) 금리", r"mortgage rate")]),
    ("yield", "m", "국채 금리", [r"(treasury|bond|gilt) yields?|bond market|treasur(y|ies) (sell|auction)"], []),
    ("shutdown", "m", "미 연방정부 셧다운", [r"(government|federal|partial) shutdown|shutdown (deadline|threat|looms)"], []),
    ("trumpacc", "m", "어린이 '트럼프 계좌' 주식 지급", [r"trump accounts?"], [("어린이 '트럼프 계좌'에 스페이스X 주식", r"space ?x")]),
    ("spacex", "m", "스페이스X 주가·상장", [r"space ?x", r"shares?\b|stock|ipo|valuation|listing|market"], []),
    ("aibubble", "m", "AI 투자·지출", [r"\bai\b|artificial intelligence", r"bubble|overvalu|valuation|capex|spending|debt|boom"], [("AI 거품 논란", r"bubble|overvalu")]),
    ("airule", "m", "AI 규제·안전 논의", [r"\bai\b|artificial intelligence", r"regulat|\blaws?\b|safety|safeguard|catastroph|guardrail|\bbill\b|executive order|task force|legislat|moratorium"], [("AI 안전장치 요구", r"safeguard|catastroph|safety|warning"), ("트럼프 정부 AI 정책", r"trump|white house|executive order")]),
    ("datacenter", "m", "데이터센터 건설·전력", [r"data cent(er|re)s?", r"power|electric|grid|energy|water|moratorium|oppos|bill|resident|zoning|cost|nuclear|proposal|protest"], [("데이터센터 건설 반대", r"oppos|moratorium|protest|\bban\b|reject"), ("데이터센터 전력 수요", r"power|electric|grid|energy")]),
    ("nvidia", "m", "엔비디아", [r"nvidia|jensen huang"], [("엔비디아 칩 유통 추적 강화", r"track|where its chips"), ("엔비디아 수출 통제 논란", r"scandal|hearing|smuggl|export|china")]),
    ("memory", "m", "메모리 반도체 가격", [r"\bdram\b|memory (chip|price|shortage)|\bhbm\b|micron|sk hynix"], [("애플·마이크론 반도체 계약", r"apple.*micron|micron.*apple"), ("마이크론 실적", r"micron.*(earnings|results|revenue|profit|forecast|guidance|quarter)")]),
    ("bigtech", "m", "빅테크 규제·소송", [r"google|alphabet|\bapple\b|\bmeta\b|amazon|microsoft|openai", r"antitrust|lawsuit|\bsue[sd]?\b|\bfined?\b|probe|investigat|ruling|monopol|settle"], []),
    ("oil", "m", "국제유가", [r"oil prices?|crude|\bopec\b|\bbrent\b|\bwti\b"], [("국제유가 상승", UP), ("국제유가 하락", DN)]),
    ("gas", "m", "천연가스·LNG", [r"natural gas|\blng\b"], [("천연가스 가격 상승", r"(price|futures).*" + UP), ("천연가스 가격 하락", r"(price|futures).*" + DN)]),
    ("gasoline", "m", "미국 휘발유 가격", [r"gas prices|gasoline|pump prices"], [("미국 휘발유 가격 상승", UP), ("미국 휘발유 가격 하락", DN)]),
    ("gold", "m", "금·은 가격", [r"\b(gold|silver)\b", r"prices?|record|ounce|bullion|rall(y|ies)|surge|futures|all-time"], [("금·은 가격 사상 최고", r"record|all-time"), ("금·은 가격 하락", DN), ("금·은 가격 상승", UP)]),
    ("copper", "m", "구리 가격", [r"\bcopper\b", r"price|record|tariff|supply|deficit|surge|mine"], []),
    ("fda", "m", "FDA 신약 심사", [r"\bfda\b"], [("FDA 제품 회수", r"recall"), ("FDA 신약 승인", r"approv|clear|greenlight"), ("FDA 승인 거절", r"reject|declin|complete response")]),
    ("glp1", "m", "비만 치료제", [r"wegovy|ozempic|zepbound|mounjaro|glp-?1|weight.loss (drug|pill|shot|med)|novo nordisk|eli lilly"], [("먹는 비만 치료제", r"\bpills?\b|\boral\b")]),
    ("vaccine", "m", "미국 백신 정책", [r"vaccin", r"\bcdc\b|kennedy|\brfk\b|\bacip\b|schedule|mandate|\bhhs\b"], []),
    ("drugprice", "m", "미국 약값 정책", [r"(drug|medicine|prescription) prices?|drugmakers?|medicare", r"trump|deal|cut|negotiat|tariff|lower|price"], []),
    ("mna", "m", "대형 인수합병", [r"\bacqui(re|res|red|ring|sition)\b|\bmerger\b|takeover|buyout|\bto buy\b", r"\$|billion|\bbn\b|bid|deal|shareholder|hostile"],
     [("워너브러더스 인수전", r"warner|paramount|wbd"), ("바이오 기업 인수", r"pharma|therapeutic|biotech|biosciences")]),
    ("earnings", "m", "기업 실적 발표", [r"earnings|quarterly (results|profit|revenue)|\bq[1-4] (results|earnings|revenue|profit)|profit (warning|outlook)|guidance"], [("나이키 실적", r"\bnike\b"), ("페덱스 실적", r"fedex"), ("마이크론 실적", r"micron")]),
    ("ipo", "m", "신규 상장(IPO)", [r"\bipos?\b|goes public|public offering"], []),
    ("nuke", "m", "원전·우라늄", [r"nuclear (power|reactor|plant|energy|fuel|fusion)|\buranium\b|small modular reactor|\bsmrs?\b"], [("원전 재가동·신규 건설", r"restart|reopen|build|construct|new")]),
    ("grid", "m", "전력 요금·전력망", [r"electric(ity)? (prices?|bills?|rates?|costs?|demand)|power grid|power lines?|blackout|power outage|utility bills?"], [("대규모 정전", r"blackout|outage")]),
    ("renew", "m", "태양광·풍력 정책", [r"offshore wind|wind farms?|wind power|solar (power|farm|energy|panel|project)", r"trump|polic|tax credit|halt|court|judge|permit|tariff|lawsuit|cancel|interior department|subsid"], [("해상풍력 사업 중단", r"offshore.*(halt|pause|stop|suspend|block)|(halt|pause|stop|suspend|block).*(offshore|wind)")]),
    ("ev", "m", "전기차·테슬라", [r"\btesla\b|electric (vehicle|car)s?|\bevs?\b|robotaxi"], [("테슬라 로보택시", r"robotaxi|autonom|self-driving|driverless"), ("전기차 판매 둔화", r"(sales|demand).*(slow|fall|drop|slump|declin|weak)")]),
    ("crypto", "m", "가상자산", [r"bitcoin|\bcrypto\w*|ethereum|stablecoin"], [("가상자산 규제 법안", r"\bbill\b|regulat|\bsec\b|senate|legislat|clarity"), ("비트코인 하락", r"(bitcoin|crypto).*" + DN), ("비트코인 상승", r"(bitcoin|crypto).*" + UP)]),
    ("credit", "m", "기업 파산·채무불이행", [r"bankruptc(y|ies)|chapter 11|private credit|bank failure|credit (crunch|crisis)|\bdefaults?\b.*(debt|loan|bond)"], []),
    ("supply", "m", "공급망 차질", [r"supply chains?|port strike|dockworker|shortage", r"disrupt|strike|shortage|risk|crisis|delay|warn"], []),
    ("chinaeco", "m", "중국 경기", [r"china|chinese|beijing", r"\beconom(y|ic)\b|growth|stimulus|property (crisis|market|sector)|deflation|factory (output|activity)|yuan|vanke"], [("중국 부동산 위기", r"property|vanke|evergrande|developer")]),
    ("boeing", "m", "보잉·항공 안전", [r"boeing|\bfaa\b.*(ground|outage|probe|investigat|order)"], []),
]
C = [(i, t, n, [re.compile(p) for p in ps if p != US], [(vn, re.compile(vp)) for vn, vp in vs], US in ps) for i, t, n, ps, vs in RULES]      # 소문자 제목에 맞춘다
ANY = re.compile("|".join(f"(?:{next(p for p in ps if p != US)})" for _, _, _, ps, _ in RULES))      # 어느 주제에도 안 걸리는 제목을 먼저 버린다(속도)
# 눌렀을 때 열리는 대표 기사 주소 — 같은 제목이 여러 곳에 있으면 널리 알려진 매체를 먼저
PREFER = set("apnews.com bbc.com bbc.co.uk theguardian.com npr.org pbs.org cnbc.com cbsnews.com nbcnews.com abcnews.go.com cnn.com aljazeera.com france24.com dw.com yahoo.com finance.yahoo.com marketwatch.com "
             "fortune.com politico.com thehill.com axios.com usatoday.com latimes.com independent.co.uk japantimes.co.jp straitstimes.com channelnewsasia.com scmp.com euronews.com voanews.com time.com seekingalpha.com investing.com".split())
RULE_HASH = hashlib.sha256(json.dumps([RULES, sorted(WIRE), NOISE.pattern, ABROAD.pattern, FLOOR, NEAR], ensure_ascii=False).encode()).hexdigest()[:10]


def norm(t): return re.sub(r"[^0-9a-z$%]+", " ", t.lower()).strip()


def fetch(stamp):
    for k in range(3):
        try: return urllib.request.urlopen(urllib.request.Request(BASE + stamp + ".gal.json.gz", headers={"User-Agent": "Mozilla/5.0"}), timeout=60).read()
        except urllib.error.HTTPError as e:
            if e.code == 404: return None      # 그 분에는 파일이 없음(정상)
            time.sleep(2 * (k + 1))
        except Exception: time.sleep(2 * (k + 1))
    return b""


def titles(day):
    """day 22:00 UTC 직전 24시간의 영어 기사 → {정규화 제목: [제목, {매체}, 시각, 주소]} · 받은 파일 수"""
    end = dt.datetime(day.year, day.month, day.day, CUT_H)
    st = [(end - dt.timedelta(hours=24) + dt.timedelta(minutes=q * 15 + k)).strftime("%Y%m%d%H%M00") for q in range(96) for k in (1, 2)]
    G, files = {}, 0
    with cf.ThreadPoolExecutor(10) as ex:
        for b in ex.map(fetch, st):
            if not b: continue
            files += 1
            for line in gzip.decompress(b).decode("utf8", "replace").splitlines():
                if '"lang":"en"' not in line and '"lang": "en"' not in line: continue
                try: a = json.loads(line)
                except ValueError: continue
                t = re.sub(r"\s+[|–—-]\s+[^|–—-]{2,40}$", "", (a.get("title") or "").strip())   # 끝에 붙은 매체 이름
                k = norm(t)[:90]
                if len(k) < 18: continue
                g = G.setdefault(k, [t[:180], set(), a["date"][:16], a["url"]]); g[1].add(a["domain"])
                if a["domain"] in PREFER and g[3].split("/")[2].removeprefix("www.") not in PREFER: g[2], g[3] = a["date"][:16], a["url"]
    return G, files


def cached(day, folder):
    with gzip.open(f"{folder}/{day:%Y%m%d}.json.gz", "rt", encoding="utf8") as f:
        h = json.loads(f.readline())
        return {k: v for k, v in ((norm(r[0])[:90], [r[0], set(r[2]), r[4], r[5]]) for r in map(json.loads, f) if r[1] == "en")}, h["files"]


def dedupe(rows):
    """낱말이 NEAR 이상 겹치는 제목을 한 건으로 — 매체가 많은 제목을 대표로 둔다"""
    rows = sorted(rows, key=lambda r: -len(r[1])); out, idx = [], collections.defaultdict(set)
    for r in rows:
        w = {x for x in norm(r[0]).split() if len(x) > 2}
        cand = collections.Counter(j for x in w for j in idx[x])
        hit = next((j for j, c in cand.most_common(5) if c / max(1, len(w | out[j][4])) >= NEAR), None)
        if hit is None:
            out.append([r[0], set(r[1]), r[2], r[3], w])
            for x in w: idx[x].add(len(out) - 1)
        else: out[hit][1] |= r[1]
    return out


def count(G):
    hits = collections.defaultdict(list)
    for r in G.values():
        t = r[0].lower()
        if not ANY.search(t) or NOISE.search(t) or r[1] & WIRE: continue
        abroad = None
        for i, _, _, ps, _, us in C:
            if not all(p.search(t) for p in ps): continue
            if us:
                if abroad is None: abroad = bool(ABROAD.search(t))
                if abroad: continue
            hits[i].append(r)
    return {i: dedupe(v) for i, v in hits.items()}


def one_day(a):
    day, folder = a
    G, files = cached(day, folder) if folder else titles(day)
    return day.isoformat(), {"files": files, "all": len(G), "n": {i: len(v) for i, v in count(G).items()}}


def name_of(rule, arts):
    al, best = sum(len(a[1]) for a in arts), (0, rule[2], None)
    for vn, vp in rule[4]:
        m = [len(a[1]) for a in arts if vp.search(a[0].lower())]
        if len(m) >= 5 and sum(m) / al >= max(0.25, best[0] + 1e-9): best = (sum(m) / al, vn, vp)
    return best[1:]


def pick(tab, today, total, base, debug=False):
    rows = []
    for rule in C:
        i = rule[0]
        if tab not in rule[1] or i not in today: continue
        arts = today[i]; A = len(arts); O = len(set().union(*(a[1] for a in arts)))
        usual = sum(b["n"].get(i, 0) / b["all"] for b in base) / len(base) * total       # 오늘 전체 기사 수로 환산한 평소 하루 건수
        x = A / max(usual, FLOOR)
        ok = A >= MIN_A and O >= MIN_O and x >= MIN_X
        nm, vp = name_of(rule, arts)
        rep = next((a for a in arts if vp and vp.search(a[0].lower())), arts[0])
        rows.append({"id": i, "name": nm, "x": round(x, 1), "n": A, "outlets": O, "usual": round(usual, 1), "score": round(math.log2(max(x, .01)) * math.log10(max(A, 1)), 2), "ok": ok,
                     "title": rep[0], "url": rep[3], "at": rep[2], "carried": len(rep[1]), "_k": {a[0] for a in arts}})
    rows.sort(key=lambda r: -r["score"]); out = []
    for r in rows:
        if not r["ok"]: continue
        if any(len(r["_k"] & q["_k"]) >= .5 * min(len(r["_k"]), len(q["_k"])) for q in out): continue
        out.append(r)
    if debug:
        for r in rows[:14]: print(f"   {'○' if r['ok'] else '×'}{'★' if r in out[:3] else ' '} {r['name']} {r['x']}배 · {r['n']}건(평소 {r['usual']}) · 매체 {r['outlets']} · 점수 {r['score']} | {r['title'][:95]} ({r['carried']})")
    return [{k: v for k, v in r.items() if k not in ("_k", "ok")} for r in out[:3]]


def build(end, hist, folder=None, min_base=DAYS, debug=False):
    """end 22:00 UTC까지의 TOP3와 갱신된 날짜별 건수(hist). 모자란 과거 날짜만 새로 센다"""
    need = [end - dt.timedelta(days=i) for i in range(1, DAYS + 1)]
    need = [d for d in need if d.isoformat() not in hist and (not folder or os.path.exists(f"{folder}/{d:%Y%m%d}.json.gz"))]
    with cf.ProcessPoolExecutor(min(4, os.cpu_count() or 1)) as ex:
        for d, v in ex.map(one_day, [(d, folder) for d in need]): hist[d] = v
    G, files = cached(end, folder) if folder else titles(end)
    today = count(G)
    lo = (end - dt.timedelta(days=DAYS)).isoformat()
    base = [v for d, v in hist.items() if lo <= d < end.isoformat() and v["files"] >= 120]      # 하루 약 185개 중 3분의 2 미만이면 기준에서 뺀다
    if files < 120 or len(base) < min(min_base, 20): raise RuntimeError(f"자료 부족: 오늘 파일 {files} · 기준일 {len(base)}")
    if debug: print(f"■ {end} 파일 {files} · 영어 고유 {len(G)} · 기준 {len(base)}일")
    res = {}
    for tab in ("g", "m"):
        if debug: print("  [세계 긴장도]" if tab == "g" else "  [미국 증시]")
        res[tab] = pick(tab, today, len(G), base, debug)
    hist[end.isoformat()] = {"files": files, "all": len(G), "n": {i: len(v) for i, v in today.items()}}
    return {"asof": f"{end}T{CUT_H}:00Z", "rules": RULE_HASH, "articles": len(G), "base_days": len(base), "top": res, "hist": {d: hist[d] for d in sorted(hist) if d >= lo}}


def main():      # 연구용 — 운영은 tools/market-banner.py가 build()를 부른다
    ap = argparse.ArgumentParser()
    ap.add_argument("--out"); ap.add_argument("--end"); ap.add_argument("--cache"); ap.add_argument("--debug", action="store_true"); ap.add_argument("--min-base", type=int, default=DAYS)
    a = ap.parse_args()
    end = dt.date.fromisoformat(a.end) if a.end else (dt.datetime.now(dt.timezone.utc) - dt.timedelta(hours=CUT_H, minutes=5)).date()
    old = json.load(open(a.out, encoding="utf8")) if a.out and os.path.exists(a.out) else {}
    out = build(end, old.get("hist", {}) if old.get("rules") == RULE_HASH else {}, a.cache, a.min_base, a.debug)
    if a.out:
        with open(a.out, "w", encoding="utf8") as f: json.dump(out, f, ensure_ascii=False, separators=(",", ":"))
        print(f"{a.out} {os.path.getsize(a.out) / 1024:.1f}KB · 세계 {[r['name'] for r in out['top']['g']]} · 증시 {[r['name'] for r in out['top']['m']]}")


if __name__ == "__main__":
    main()
