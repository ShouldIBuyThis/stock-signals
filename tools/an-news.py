#!/usr/bin/env python3
"""주간 브리핑 해설용 근거 찾기 — 기사 제목에서 '그날 왜 움직였다고 했는지'만 뽑는다(읽기 전용).

사용: python3 tools/an-news.py get --id wr-2027-01-09 --out <제목 폴더>                       제목 목록 받기(한 주 약 0.6~0.8GB · 저장소에 남기지 않음)
      python3 tools/an-news.py --gal <제목 폴더> --issue wr.json --extra wx.json --out ev.json [--signals signals.json]

원칙
  - 제목·매체·시각·주소만 쓴다(GDELT Article List, 무료·출처 표시). 본문은 읽지 않는다.
  - 원인은 미리 정한 낱말표(CAUSE)에 있는 것만 적는다. 표에 없는 이유는 지어내지 않고 제목 원문만 보여 준다.
  - 근거의 세기를 셋으로 나눈다.
      said  : 제목이 '그 종목(지수)이 그 방향으로 움직였다'와 이유를 함께 적음  → 보도가 꼽은 이유
      near  : 움직이기 직전~그날 나온 소식이지만 주가와 잇지는 않음              → 가능한 해석
      late  : 장이 끝난 뒤 나온 소식                                            → 이유로 쓰지 않음
  - 기사가 많이 나온 것은 이유로 세지 않는다. 방향이 맞고 이유가 적힌 제목만 센다.
  - 발행 시각(publish_at) 뒤에 나온 기사는 쓰지 않는다. 나중에 다시 만들어도 발행 때와 같은 근거만 본다.

받는 범위: 그 주 월요일 30시간 전(토 18시 UTC)부터 발행 시각까지, 15분마다 나오는 목록 두 개씩. 그 앞 기사는 근거 창에 들지 않아 받지 않는다.
  더 성기게 받으면(절반) 이유가 확인되는 항목이 4분의 1쯤 사라져서 줄이지 않았다(2026-12-28 주로 확인).
"""
import argparse, collections, concurrent.futures as cf, datetime as dt, gzip, json, os, re, sys, time, urllib.error, urllib.request

GAL = "https://storage.googleapis.com/data.gdeltproject.org/gdeltv3/gal/"


def fetch(stamp):
    """목록 하나 — 없는 시각(404)은 None, 못 받으면 b""."""
    for k in range(3):
        try: return urllib.request.urlopen(urllib.request.Request(GAL + stamp + ".gal.json.gz", headers={"User-Agent": "Mozilla/5.0"}), timeout=60).read()
        except urllib.error.HTTPError as e:
            if e.code == 404: return None
        except OSError: pass
        time.sleep(2 * (k + 1))
    return b""


def get(sat, out, now=None, fetch=fetch):
    """한 주치 기사 제목·매체·시각·주소(영어·한국어)를 UTC 날짜별 파일로 모은다. 많이 비면 멈춘다 — 덜 본 채로 '이유 확인 안 됨'이라고 쓰지 않는다."""
    now = now or dt.datetime.now(dt.timezone.utc).replace(tzinfo=None); mon = dt.datetime.combine(dt.date.fromisoformat(sat) - dt.timedelta(days=5), dt.time()); a = mon - dt.timedelta(hours=30); b = min(now, mon + dt.timedelta(days=5, hours=14))
    T, lo, hi = [], a.isoformat()[:16], b.isoformat()[:16]
    while a < b: T += [(a + dt.timedelta(minutes=k)).strftime("%Y%m%d%H%M00") for k in (1, 2)]; a += dt.timedelta(minutes=15)
    G, size, bad, have = {}, 0, 0, collections.Counter()
    with cf.ThreadPoolExecutor(12) as ex:
        for i in range(0, len(T), 48):                                          # 한꺼번에 쌓아 두지 않는다
            for s, raw in zip(T[i:i + 48], ex.map(fetch, T[i:i + 48])):
                if raw is None: continue
                if not raw: bad += 1; continue
                size += len(raw)
                try: L = gzip.decompress(raw).decode("utf8", "replace").splitlines()
                except (OSError, EOFError): bad += 1; continue
                have[s[:8]] += 1
                for l in L:
                    try: x = json.loads(l)
                    except ValueError: continue
                    if x.get("lang") not in ("en", "ko"): continue
                    t = re.sub(r"\s+", " ", x.get("title") or "").strip()
                    if len(t) < 10 or not x.get("domain") or not lo <= (x.get("date") or "")[:16] <= hi: continue      # 날짜가 이 주를 벗어난 기사(오래된 기사가 늦게 잡힌 것)는 버린다
                    g = G.setdefault(x["date"][:10], {}).setdefault((x["lang"], t), [t, x["lang"], [], x["date"][:16], x.get("url") or ""])
                    if x["domain"] not in g[2]: g[2].append(x["domain"])
    want = collections.Counter(s[:8] for s in T); thin = [d for d in want if want[d] >= 16 and have[d] < .5 * want[d]]; os.makedirs(out, exist_ok=True)
    print(f"기사 제목 {sum(map(len, G.values())):,}개 · 내려받음 {size / 1e6:,.0f}MB · 목록 {sum(have.values())}/{len(T)}개 · 실패 {bad}개")
    if bad > .05 * len(T) or thin or not G: raise SystemExit(f"기사 제목이 덜 받아짐(실패 {bad}개 · 비는 날 {thin})")
    for d, v in G.items():
        with gzip.open(os.path.join(out, d + ".json.gz"), "wt", encoding="utf8", compresslevel=4) as f: json.dump(list(v.values()), f, ensure_ascii=False)

UP = r"surg|jump|soar|rall(?:y|ie)|climb|\bris(?:e|es|ing)\b|\brose\b|\bgain|\bpops?\b|spik|higher|\bup \d|crushed it|skyrocket|leap|advanc|급등|상승|강세|신고가|상한가|반등|오름|뛰|치솟|↑|회복"
DN = r"\bfall|\bfell\b|\bdrop|\bslid|slump|\bsink|\bsank\b|tumbl|plung|declin|lower|crash|sell-?off|\bdown \d|\bwilt|\bdiv(?:e|es|ing)\b|retreat|\bslip|losses|pullback|급락|하락|약세|폭락|내림|밀려|신저가|하한가|↓|후퇴|하회|아래로"
RU, RD = re.compile(UP, re.I), re.compile(DN, re.I)

# (이름, 방향, 정규식, 아나운서가 읽을 말) — 방향: +1 호재로 읽히는 말, -1 악재, 0 중립
CAUSE = [
    ("copper_tariff", 0, r"copper[^|]{0,40}tariff|tariff[^|]{0,40}copper|구리[^|]{0,12}관세|관세[^|]{0,12}구리", "미국의 구리 관세"),
    ("magnet_ban", 1, r"(pentagon|defen[cs]e department)[^|]{0,40}(magnet|ban\b)|magnet ban|희토류 ?자석", "미 국방부의 중국산 희토류 자석 사용 금지"),
    ("rare_limit", 0, r"(china|beijing)[^|]{0,45}(export|restrict|curb)[^|]{0,40}(rare earth|mineral)|(rare earth|mineral)[^|]{0,45}(export|restrict|curb|suppl|fears)|china export fears|희토류[^|]{0,14}(통제|수출|규제)", "중국의 희토류 수출 제한 우려"),
    ("chip_rule", 0, r"chips?\b[^|]{0,22}(curb|export|bill|ban\b|\blaw\b|control|restrict)|(export|curb)[^|]{0,25}\bchips?\b|반도체[^|]{0,10}(수출 ?규제|규제|통제)|칩통법|칩 수출", "미국의 대중 반도체 수출 규제"),
    ("tariff", 0, r"\btariff|관세", "관세"),
    ("cuba", 0, r"\bcuba|쿠바", "미국의 쿠바 공습"),
    ("oil_up", 0, r"(oil|crude)( prices?)?[^|]{0,18}(surg|jump|soar|ris(e|es|ing)|climb|spik|rall|higher)|(surg|jump|soar|rising|higher)[^|]{0,12}(oil|crude)|유가[^|]{0,8}(급등|상승|↑|뛰|치솟)", "국제유가 급등"),
    ("oil_dn", 0, r"(oil|crude)( prices?)?[^|]{0,18}(fall|drop|slid|slump|tumbl|plung|lower|eas)|유가[^|]{0,8}(급락|하락|↓)", "국제유가 하락"),
    ("iran", 0, r"\biran|hormuz|이란|호르무즈", "이란을 둘러싼 긴장"),
    ("ukraine", 0, r"ukrain|우크라", "우크라이나 전쟁"),
    ("yield", 0, r"(treasury|bond) (yield|sell)|yields?\b[^|]{0,14}(ris|jump|surg|climb|higher)|(국채|장기) ?금리|금리[^|]{0,5}(급등|상승|↑)", "국채 금리 상승"),
    ("boj", 0, r"(日|일본|日銀|\b일)(은행)? ?금리|일은[^|]{0,8}금리|bank of japan|\bboj\b", "일본의 금리 인상"),
    ("fed_up", -1, r"연준[^|]{0,14}(인상|긴축|매파)|금리 ?인상[^|]{0,8}(우려|전망|예고)|(\bfed\b|\brates?\b)[^|]{0,22}(hike|hawkish|tighten)", "연준의 금리 인상 우려"),
    ("fed_dn", 1, r"연준[^|]{0,14}(인하|완화|비둘기)|금리 ?인하[^|]{0,6}기대|(\bfed\b|\brates?\b)[^|]{0,22}(cut|dovish|easing)", "연준의 금리 인하 기대"),
    ("fed", 0, r"\bfed\b|fomc|federal reserve|rate (hike|cut)|연준|기준금리|금리 ?(인상|인하)|매파|비둘기", "연준의 금리 방향"),
    ("inflation", 0, r"inflation|\bcpi\b|\bpce\b|물가", "물가 지표"),
    ("jobs", 0, r"jobs? (report|data|growth)|payroll|unemployment|jobless|고용", "고용 지표"),
    ("ai_sell", -1, r"(\bai\b|tech|technology|chip|semiconductor|nvidia|big tech)[^|]{0,30}(sell-?off|slump|retreat|pullback|drop|slid|fall|declin|weigh|drag|wilt|lower|lead|fears|worr|bubble)|sell-?off in (ai|tech)|(반도체|기술주|ai|빅테크|엔비디아)[^|]{0,16}(약세|하락|급락|발목|위축|부진|거품|우려)", "기술주·반도체주 약세"),
    ("ai_buy", 1, r"(\bai\b|tech|technology|chip|semiconductor|nvidia|big tech)[^|]{0,30}(rall|rebound|recover|gain|surg|jump|boost|lift|higher|strength)|(반도체|기술주|ai|빅테크|엔비디아)[^|]{0,16}(강세|상승|급등|반등|훈풍)", "기술주·반도체주 강세"),
    ("dip_buy", 1, r"dip[- ]?buy|buy(ing|ers)? the dip|bargain|저가 ?매수", "저가 매수세"),
    ("profit_take", -1, r"profit[- ]?taking|차익 ?실현", "차익 실현"),
    ("foreign_sell", -1, r"외국인[^|]{0,12}(매도|팔|이탈)|foreign[^|]{0,15}sell", "외국인 매도"),
    ("foreign_buy", 1, r"외국인[^|]{0,12}(매수|담|사들)|담은 외국인|foreign[^|]{0,15}buy", "외국인 매수"),
    ("inst_buy", 1, r"기관[^|]{0,14}(순매수|매수)", "기관 매수"),
    ("exdiv", 0, r"배당락|ex-dividend", "배당락"),
    ("rotation", 0, r"순환매|rotation|rotat(e|ing) (into|out)", "업종 순환매"),
    ("index_add", 1, r"(\badds?\b|added|addition|join|inclusion|index buying)[^|]{0,45}(s&p|nasdaq.?100|midcap|smallcap|index)|(s&p|midcap|index)[^|]{0,30}(addition|inclusion|adds)|지수 ?편입", "주요 지수 편입"),
    ("class_action", -1, r"class action|sued|lawsuit|sues\b|securities fraud|집단 ?소송|피소|소송", "소송 소식"),
    ("probe", -1, r"\bprobe\b|investigat|subpoena|압수수색|당국 조사", "당국 조사"),
    ("loan_ok", 1, r"investment-grade|(secures?|lands?|closes?|wins?)[^|]{0,30}(loan|financing|funding)|자금 ?(조달|확보)[^|]{0,6}(성공|완료|확정)", "자금 조달 성공"),
    ("debt_fear", -1, r"debt[^|]{0,22}(fear|worr|concern|load|burden)|record coupon|(funding|financing) (gap|squeeze|crunch)|부채[^|]{0,8}(우려|부담)|빚 ?부담|자금난", "빚·자금 조달 부담 우려"),
    ("offering", -1, r"(stock|share|equity|convertible|notes?) (offering|sale)\b|dilut|for resale|resale (filing|by|of)|discounted share|share sale|authoriz(?:ed|e)[^|]{0,14}shares|rais\w* (?:its )?auth|유상증자|전환사채|cb 발행", "주식·채권 발행"),
    ("downgrade", -1, r"downgrad|(cut|slash|lower|trim)[^|]{0,18}(price )?targets?|목표가[^|]{0,4}(↓|하향|낮)|투자의견 하향", "증권사의 투자의견·목표가 하향"),
    ("upgrade", 1, r"\bupgrad|(rais|hike|boost|lift)[^|]{0,18}price targets?|목표가[^|]{0,4}(↑|상향|높)|투자의견 상향", "증권사의 투자의견·목표가 상향"),
    ("insider", -1, r"(ceo|cfo|chairman|insider|director|executive)[^|]{0,35}(sold|sells|selling|filed to sell)|블록딜|대주주[^|]{0,8}(매도|처분)", "경영진의 주식 매도"),
    ("labor_ok", 1, r"(노사|임단협|임금|노조)[^|]{0,18}(타결|합의|끝낸|잠정합의|마무리|봉합|해소)|union[^|]{0,25}(deal|agree|ratif)", "노사 협상 타결"),
    ("labor", -1, r"파업|노사 갈등|쟁의|(workers|union)[^|]{0,15}strike|walkout", "노사 갈등"),
    ("approval", 1, r"\bfda\b[^|]{0,25}(approv|clear)|approval|품목 ?허가|허가 (획득|승인)|판매 ?허가|국내 허가", "허가 소식"),
    ("trial", 0, r"phase (1|2|3|i|ii|iii)\b|clinical trial|임상", "임상 소식"),
    ("contract", 1, r"(signs?|wins?|lands?|secures?|awarded|inks?)[^|]{0,45}(contract|deal|order|agreement)|(supply|purchase) (deal|agreement|contract)|공급 ?계약|수주|위탁생산 계약|cmo 계약|계약 체결", "계약·수주"),
    ("jv", 0, r"합작[^|]{0,16}(종료|청산|인수)|지분 (전량|100%)|joint venture", "합작 공장 정리"),
    ("mna", 0, r"acqui(re|res|red|sition)|takeover|merger|buyout|\b인수\b|인수(한다|합병|전|를| )|합병", "인수·합병"),
    ("earn_good", 1, r"(beat|tops?|strong|record|blowout)[^|]{0,28}(earnings|results|profit|revenue|sales|estimates)|(earnings|results|profit)[^|]{0,20}(beat|top)|어닝 ?서프라이즈|호실적|최대 실적|실적[^|]{0,6}(기대|개선|반등)", "좋은 실적"),
    ("earn_bad", -1, r"(miss|weak|disappoint)[^|]{0,28}(earnings|results|profit|revenue|sales|estimates|outlook)|어닝 ?쇼크|실적 (부진|우려|악화)", "실적 실망"),
    ("earn", 0, r"\bearnings\b|quarterly results|after report|실적 발표", "실적 발표"),
    ("outlook_dn", -1, r"(tough|weak|gloomy)[^|]{0,18}(year|outlook)|oversupply|공급 과잉|업황 (둔화|하락|부진)", "업황 둔화 전망"),
    ("outlook_up", 1, r"업황[^|]{0,6}(회복|개선|호조)|전망 ?'?맑음|수요[^|]{0,10}(증가|회복|급증)|몸값 상승", "업황 회복 기대"),
    ("outage", -1, r"outage|data breach|hacked|cyberattack on|장애|해킹|유출", "장애·보안 사고"),
    ("attack_demand", 1, r"(security|cyber)[^|]{0,60}(amid|after|over)[^|]{0,45}attacks|(cyber)?attacks[^|]{0,25}security stocks", "사이버 공격 증가에 따른 보안 수요 기대"),
    ("debut", 1, r"신인[^|]{0,8}데뷔|컴백|comeback", "신인 데뷔·컴백 기대"),
    ("ces", 1, r"\bCES\b", "CES(1월 전자·기술 전시회) 기대"),
    ("robot", 1, r"피지컬 ?AI|로보틱스[^|]{0,8}(기대|성장)|physical ai", "로봇·피지컬 AI 성장 기대"),
    ("peak_contract", 1, r"수출[^|]{0,8}(계약|기대|증가|호조)|strong export|exports? (surge|jump|ris)", "수출 호조"),
    ("policy", 0, r"(정부|당국|국회)[^|]{0,18}(지원|육성|정책|법안 통과)|subsid(y|ies)|executive order", "정부 정책"),
    ("buyback", 1, r"buyback|repurchase|자사주|주주환원", "자사주·주주환원"),
    ("lockup", -1, r"lock-?up|보호예수|오버행", "보호예수 해제 물량"),
    ("btc_dn", -1, r"(bitcoin|crypto)[^|]{0,40}(" + DN + r"|below)|비트코인[^|]{0,14}(하락|급락|약세|붕괴)", "비트코인 약세"),
    ("btc_up", 1, r"(bitcoin|crypto)[^|]{0,40}(" + UP + r"|reclaim|above)|비트코인[^|]{0,14}(상승|급등|강세|돌파)", "비트코인 강세"),
    ("gold_up", 0, r"\bgold\b[^|]{0,18}(record|surg|ris|rall|high)|금값[^|]{0,8}(급등|상승|최고)", "금값 상승"),
]
CX = [(k, s, re.compile(p, re.I), n) for k, s, p, n in CAUSE]
GENERIC = {"ai_sell", "ai_buy", "earn", "tariff", "mna"}                      # 더 자세한 이유가 같이 잡히면 뒤로
MK = {
    "us": re.compile(r"\b(us|u\.s\.|american) (stocks?|shares|markets?)|wall st(reet)?\b|s&p 500|\bnasdaq( composite)?\b|dow jones|\bthe dow\b|stock(s| market)( index(es)?)? (today|fall|slip|drop|slid|end|close|ris|rall|climb|trade)|뉴욕증시|뉴욕 증시|미 증시|美 ?증시", re.I),
    "kr": re.compile(r"코스피|\bkospi\b|국내 증시|seoul shares|korean (stocks|shares)", re.I)}
MKNOT = re.compile(r"grab|ipo\b|asian (shares|stocks|markets)|europe|futures|선물|etf 시황|canada|tsx|toronto stock|sensex|nifty|ftse|\bdax\b|nikkei|hang seng|prediction|forecast|20(27|30)|내년|새해 전망|전망은|best stocks|to buy|why i|should you|dividend|bitcoin|코스닥(?!.*코스피)|이 종목|목표가|주간 전망|주식 초고수|week ahead", re.I)
WIRE = re.compile(r"prnewswire|globenewswire|businesswire|newsfilecorp|accesswire|accessnewswire|einpresswire|einnews|foreignpolicyjournal|openpr|prweb|prlog|newswire\.|24-7press|pr-inside|stocktitan|digbycourier|pressreleasepoint|menafn")
SPAM = re.compile(r"\(rating (up|down)grade\)|(shares?|stake|position)[^|]{0,30}(bought|sold|acquired|purchased|trimmed|lowered|raised) by|\bLLC\b|\bInc\. \(|price, news & analysis|stock price & news|stock quote|contact the|lead plaintiff|deadline|shareholder alert|notifies|reminds|announces class|class action (announcement|filing)|better buy|which .* stock|should you|prediction:|where will|vs\. |horoscope|police", re.I)
GOOD = ["reuters", "apnews", "cnbc", "bloomberg", "marketwatch", "wsj", "ft.com", "nytimes", "washingtonpost", "bbc", "cnn", "npr", "cbsnews", "nbcnews", "abcnews", "theguardian", "investors.com", "barrons", "morningstar", "finance.yahoo", "yahoo", "digitimes", "axios", "fortune", "investopedia", "livemint", "fool.com", "247wallst", "ibtimes", "seekingalpha",
        "newspim", "fnnews", "biz.chosun", "chosun", "donga", "etnews", "etoday", "zdnet", "ddaily", "heraldcorp", "segye", "kmib", "hankookilbo", "inews24", "newstomato", "koreatimes", "hani", "busan"]
SRC = {"newspim.com": "뉴스핌", "fnnews.com": "파이낸셜뉴스", "biz.chosun.com": "조선비즈", "chosun.com": "조선일보", "donga.com": "동아일보", "etnews.com": "전자신문", "etoday.co.kr": "이투데이", "zdnet.co.kr": "지디넷코리아", "ddaily.co.kr": "디지털데일리", "biz.heraldcorp.com": "헤럴드경제", "heraldcorp.com": "헤럴드경제",
       "segye.com": "세계일보", "kmib.co.kr": "국민일보", "hankookilbo.com": "한국일보", "inews24.com": "아이뉴스24", "newstomato.com": "뉴스토마토", "koreatimes.com": "한국일보(미주)", "hani.co.kr": "한겨레", "busan.com": "부산일보", "newsway.co.kr": "뉴스웨이", "insight.co.kr": "인사이트", "news.mtn.co.kr": "머니투데이방송",
       "cnbc.com": "CNBC", "apnews.com": "AP", "reuters.com": "로이터", "fool.com": "모틀리풀", "aol.com": "AOL", "247wallst.com": "24/7 월스트리트", "digitimes.com": "디지타임스", "investors.com": "IBD", "marketwatch.com": "마켓워치", "ibtimes.com.au": "IB타임스", "finance.yahoo.com": "야후파이낸스", "livemint.com": "민트", "seekingalpha.com": "시킹알파", "econotimes.com": "이코노타임스", "cointelegraph.com": "코인텔레그래프", "computerworld.com": "컴퓨터월드", "morningstar.com": "모닝스타"}

# 영어 이름(사이트 영어 사전에서 읽고, 없는 것·애매한 것만 여기서 보탠다)
ALIAS = {"FCX": r"freeport", "SCCO": r"southern copper", "USAR": r"usa rare earth", "MP": r"mp materials", "CBRS": r"cerebras", "HUT": r"\bhut ?8\b", "WULF": r"terawulf", "CIFR": r"cipher (mining|digital)", "BMNR": r"bitmine", "QNT": r"quantinuum", "IREN": r"\biren\b", "NBIS": r"nebius", "CRWV": r"coreweave", "APLD": r"applied digital",
         "TSM": r"\btsmc\b|taiwan semiconductor", "AMD": r"\bamd\b|advanced micro", "ASML": r"\basml\b", "IBM": r"\bibm\b", "META": r"\bmeta\b(?! ?(data|verse))", "AAPL": r"\bapple\b(?! (pie|cider))", "AMZN": r"\bamazon\b(?! (rainforest|river|prime))", "GOOGL": r"alphabet|google", "MSFT": r"microsoft", "V": r"\bvisa (stock|shares|inc)", "MA": r"mastercard",
         "NET": r"cloudflare", "NOW": r"servicenow", "SNOW": r"snowflake[^|]{0,25}(stock|shares|snow\b|data|ai\b|software|outage)|(azure|software|cloud)[^|]{0,30}snowflake", "TEAM": r"atlassian", "MU": r"\bmicron\b", "STX": r"\bseagate\b", "DELL": r"\bdell\b", "ARM": r"\barm (holdings|stock|shares)", "COHR": r"\bcoherent (corp|stock|shares)", "LITE": r"lumentum", "VST": r"\bvistra\b", "CEG": r"constellation energy", "GEV": r"ge vernova", "SPCX": r"spacex",
         "0126Z0.KS": r"삼성에피스|에피스홀딩스", "207940.KS": r"삼성바이오로직스|삼바|삼성바이오", "068270.KS": r"셀트리온", "006400.KS": r"삼성SDI", "003670.KS": r"포스코퓨처엠", "042000.KQ": r"카페24", "005930.KS": r"삼성전자(?!우)|삼전", "005935.KS": r"삼성전자우", "000660.KS": r"SK하이닉스|하이닉스|삼전·?닉스", "009150.KS": r"삼성전기", "356860.KQ": r"티엘비", "139480.KS": r"이마트(?!24)", "352820.KS": r"하이브(?!리드)", "010120.KS": r"LS ?일렉트릭|LS ELECTRIC",
         "034730.KS": r"\bSK\(주\)|SK㈜|SK 지주", "003550.KS": r"\bLG\(주\)|㈜LG|LG 지주", "035420.KS": r"네이버|NAVER", "030200.KS": r"\bKT\b(?!&G)", "005380.KS": r"현대차(?!증권)", "005387.KS": r"현대차2?우B?", "000270.KS": r"(?<![가-힣])기아(?![가-힣])|기아차"}
NOALIAS = re.compile(r"ETF|KODEX|TIGER|3x|2x|1\.5x|Fund$|RISE|SOL ")

# 테마마다 기사에서 찾을 말
THEME = {"원자재·구리": r"\bcopper\b|구리", "원자재·유가": r"oil (stocks|prices?|giants?)|\bcrude\b|energy stocks|exxon|chevron|유가|정유주", "원자재·희토류": r"rare[- ]earth|희토류", "원자재·금": r"gold (price|stocks|miners|futures)|\bbullion\b|금값|금 ?시세", "소프트웨어": r"software stocks|cybersecurity stocks|security stocks|소프트웨어주", "광통신": r"optical (stocks|networking)|lumentum|\bcoherent stock|광통신",
         "데이터센터": r"data[- ]?cent(er|re) (stocks|debt)|neocloud|coreweave|nebius|\biren\b|applied digital|데이터센터[^|]{0,8}주", "암호화폐": r"bitcoin|crypto (stocks|miners?)|비트코인", "우주·UAM": r"space stocks|rocket lab|우주항공주", "양자컴퓨팅": r"quantum (computing )?(stocks?|names)|\bionq\b|rigetti|d-wave|양자컴퓨터", "반도체·메모리": r"memory (stocks|chip)|\bmicron\b|sandisk|메모리[^|]{0,6}(주|株)", "반도체·GPU": r"(chip|semiconductor|ai) stocks?|chipmakers?|nvidia|반도체주|반도체株", "반도체·파운드리": r"\btsmc\b|\bintel\b",
         "빅테크": r"big tech|magnificent seven|mag(nificent)? ?7|빅테크", "에너지·원전": r"nuclear stocks|uranium|원전주", "방산·드론": r"defen[cs]e stocks|방산주", "헬스케어": r"health ?care stocks|헬스케어주", "금융": r"bank stocks|financial stocks|은행주", "경기방어": r"defensive stocks|consumer staples|방어주", "주택": r"homebuilder", "전기차·자율주행": r"\btesla\b|ev stocks", "산업재": r"industrial stocks|caterpillar",
         "바이오": r"바이오(주|株| ETF|·|로직스)|제약·?바이오|셀트리온", "2차전지·배터리": r"2차전지|이차전지|배터리(주|株)", "영화·엔터": r"엔터(주|株|·)|하이브|엔터 ?etf", "인터넷·소프트웨어": r"인터넷주|네이버|카카오", "반도체": r"반도체(주|株)|삼성전자|SK하이닉스|삼전·?닉", "반도체 장비": r"반도체 ?장비|소부장", "통신": r"통신주|SK텔레콤", "지주회사": r"지주사|지주회사", "전력기기·원전": r"전력기기|원전주", "은행·증권·보험": r"은행주|증권주|금융주|보험주", "자동차·로봇": r"자동차(주|株)|현대차|로봇주", "조선·방산": r"조선주|방산주", "항공": r"항공주", "정유": r"정유주|S-?Oil", "해운": r"해운주|HMM", "전자부품": r"전자부품|삼성전기", "유통": r"유통(주(?!식)|株)|대형마트"}


def src(d): return SRC.get(d.removeprefix("www."), d.removeprefix("www."))
def rank(d): return next((i for i, g in enumerate(GOOD) if g in d), 99)
def clean(t): return re.sub(r"\s*[-|–]\s*(AOL(\.com)?|The Motley Fool|24/7 Wall St\.?|Stock Market News|IFR|Yahoo[^|]*|EconoTimes|CNBC|Reuters)\s*$", "", re.sub(r"\s*\|[^|]{2,28}$", "", t)).strip()
def urlday(u):
    m = re.search(r"/(20\d\d)[/-]?(0[1-9]|1[0-2])[/-]?(0[1-9]|[12]\d|3[01])(?!\d{0}\d{9,})", u)
    try: return dt.date(int(m[1]), int(m[2]), int(m[3])).isoformat() if m else None
    except ValueError: return None


def load(gal, a, b):
    d, R = dt.date.fromisoformat(a), []
    while d <= dt.date.fromisoformat(b):
        f = os.path.join(gal, d.isoformat() + ".json.gz")
        if os.path.exists(f):
            for t, l, o, at, u in json.load(gzip.open(f, "rt")):
                o = [x for x in o if not WIRE.search(x)]
                if not o or SPAM.search(t): continue
                k = urlday(u)
                if k and abs((dt.date.fromisoformat(k) - dt.date.fromisoformat(at[:10])).days) > 1: continue      # 오래전 기사가 늦게 잡힌 것
                o.sort(key=rank); R.append((at, clean(t), l, o, u))
        d += dt.timedelta(days=1)
    return R


# 지수에는 방향이 정해진 이유만 쓴다(유가 하락을 지수 하락의 이유로 세지 않게). 0 = 양쪽 모두 가능
MS = {"copper_tariff": -1, "rare_limit": -1, "chip_rule": -1, "tariff": -1, "cuba": -1, "oil_up": -1, "oil_dn": 1, "iran": -1, "ukraine": -1, "yield": -1, "exdiv": -1}
MSKIP = ("gold_up", "jv", "trial", "approval", "contract", "index_add", "class_action", "insider", "offering", "labor", "labor_ok", "outage", "attack_demand", "buyback", "lockup", "btc_dn", "btc_up", "probe", "debt_fear", "mna", "upgrade", "downgrade", "magnet_ban", "loan_ok", "robot", "ces", "debut")
# 테마 기사에서 이유로 세지 않을 말 — 같이 오른 다른 것이거나 그 테마 자신의 가격
TSKIP = {"원자재·구리": ("oil_up", "iran", "yield", "fed", "ai_sell"), "원자재·유가": ("yield", "fed", "copper_tariff", "ai_sell", "inflation"), "원자재·희토류": ("cuba", "oil_up", "fed"), "암호화폐": ("outage", "ai_sell", "oil_up"), "원자재·금": ("oil_up", "gold_up"), "*": ("insider", "class_action", "index_add", "outage")}
# '~에도', 'despite ~'는 이유가 아니라 이겨 낸 악재(호재)다 → 이유를 찾기 전에 떼어 낸다
DESPITE = re.compile(r"\b(?:even as|even though|despite|in spite of|shrug(?:s|ging)? off|brush(?:es|ing)? off|regardless of)\b.*?(?=\s(?:while|as|on|after|amid)\s|[,;:|]|$)|(?:[^\s,…\"'·\[\]]+\s){0,2}[^\s,…\"'·\[\]]+(?:에도|불구하고)(?:\s불구하고)?", re.I)


WHY = re.compile(r"\b(as|after|on|amid|following|because|over|thanks to)\b|(에|로|소식|기대|우려|앞두고|여파|훈풍)(?=[\s…⋯,\"'’”]|$)", re.I)


def split(t): return DESPITE.sub(" ", t), " ".join(DESPITE.findall(t))


LONG = re.compile(r"\b(1[5-9]|[2-9]\d)(\.\d+)?\s?%|\bin 20\d\d\b|this year|올해|연간", re.I)


def causes(t, skip=()):
    H = [(k, s, n) for k, s, p, n in CX if k not in skip and p.search(t)]; ks = {h[0] for h in H}
    if "loan_ok" in ks: H = [h for h in H if h[0] != "debt_fear"]
    if ks & {"boj", "fed_up", "fed_dn"}: H = [h for h in H if h[0] != "fed" and not ("boj" in ks and h[0] in ("fed_up", "fed_dn"))]
    if "labor_ok" in ks: H = [h for h in H if h[0] != "labor"]
    if ks & {"rare_limit", "chip_rule", "copper_tariff"}: H = [h for h in H if h[0] != "tariff"]
    if ks & {"btc_dn", "btc_up"} and LONG.search(t): H = [h for h in H if h[0] not in ("btc_dn", "btc_up")]      # '44% 내렸다'처럼 몇 달·한 해를 되짚는 말은 그날 이유가 아니다
    return [h for h in H if h[0] not in GENERIC] or H


def tally(L, skip=(), want=0, ms=None):
    """제목들에서 이유별로 서로 다른 제목 수를 센다. want = 실제 방향(+1/-1) — 반대 방향 말은 뺀다."""
    G = collections.OrderedDict()
    for r in L:
        for k, s, n in causes(split(r[1])[0], skip):
            s = ms.get(k, s) if ms else s
            if want and s and s != want: continue
            g = G.setdefault(k, {"k": k, "n": n, "s": s, "c": 0, "T": [], "seen": set()}); key = re.sub(r"\W", "", r[1].lower())[:36]
            if key in g["seen"]: continue
            g["seen"].add(key); g["c"] += 1; g["T"].append(r)
    out = []
    for g in sorted(G.values(), key=lambda g: (-g["c"], g["k"] in GENERIC)):
        b = min(g["T"], key=best); out.append({"k": g["k"], "n": g["n"], "s": g["s"], "c": g["c"], "q": quote(b)})
    return out


OPIN = re.compile(r"\b(could|would|should|buffett|opportunity|buying|says?|here.?s|20(26|27))\b|\?", re.I)
def best(r): k = rank(r[3][0]); return (bool(OPIN.search(r[1])), 0 if r[2] == "ko" or re.search("[가-힣]", r[1]) else 1 if k < 99 else 2, k, len(causes(r[1])) > 3, r[0])      # 보여 줄 제목: 한국어 → 알려진 매체 → 이른 것
def quote(r): return {"t": r[1], "l": r[2], "s": src(r[3][0]), "at": r[0], "u": r[4]}


def fork(fn, J, n=4):
    """일을 n갈래로 나눠 돌린다(제목 50만 개를 갈래마다 복사하지 않게 fork로)."""
    P = []
    for i in range(n):
        r, w = os.pipe(); pid = os.fork()
        if not pid:
            os.close(r)
            with os.fdopen(w, "w") as f: f.write(json.dumps([fn(j) for j in J[i::n]], ensure_ascii=False))
            os._exit(0)
        os.close(w); P.append((pid, r))
    out = [None] * len(J)
    for i, (pid, r) in enumerate(P):
        with os.fdopen(r) as f: d = f.read()
        if os.waitpid(pid, 0)[1] or not d: raise SystemExit("근거 찾기 갈래 실패")
        out[i::n] = json.loads(d)
    return out


def main():
    if sys.argv[1:2] == ["get"]: ap = argparse.ArgumentParser(); ap.add_argument("--id", required=True); ap.add_argument("--out", required=True); A = ap.parse_args(sys.argv[2:]); return get(A.id[-10:], A.out)
    ap = argparse.ArgumentParser(); [ap.add_argument("--" + k, required=k != "signals") for k in ("gal", "issue", "extra", "out")]; ap.add_argument("--signals", default="signals.json"); A = ap.parse_args()
    I, W, S = (json.load(open(f, encoding="utf8")) for f in (A.issue, A.extra, A.signals)); mon = I["week"][0]; fri = (dt.date.fromisoformat(mon) + dt.timedelta(days=4)).isoformat()
    R = load(A.gal, (dt.date.fromisoformat(mon) - dt.timedelta(days=3)).isoformat(), (dt.date.fromisoformat(fri) + dt.timedelta(days=1)).isoformat()); end = dt.datetime.fromisoformat(I["publish_at"]).astimezone(dt.timezone.utc).strftime("%Y-%m-%dT%H:%M") if I.get("publish_at") else "9"
    R = [r for r in R if r[0] <= end]; print("제목", len(R), file=sys.stderr)
    if not R: raise SystemExit("기사 제목이 없음")
    F = S["hist_fields"]; iD, iP, iC, iV = (F.index(k) for k in ("date", "price", "change_1d", "vol_ratio")); by = {s["ticker"]: s for s in S["stocks"]}
    days = [d["d"] for d in I["brief"]["days"]]; here = os.path.dirname(os.path.abspath(__file__)); en = "".join(open(os.path.join(here, "..", f), encoding="utf8").read() for f in ("i18n-en.js", "i18n-en2.js"))

    def T(d, h): return (dt.datetime.fromisoformat(d) + dt.timedelta(hours=h)).strftime("%Y-%m-%dT%H:%M")
    SAID = {"us": (13.5, 38), "kr": (0, 15)}; NEAR = {"us": (-27, 21), "kr": (-17.5, 6.5)}                       # UTC 시각: 미국 장 끝 21시, 한국 장 끝 06:30
    win = lambda d, w: (T(d, w[0]), T(d, w[1])); within = lambda L, w: [r for r in L if w[0] <= r[0] <= w[1]]
    alias = lambda s: re.compile(ALIAS[s["ticker"]] if s["ticker"] in ALIAS else alias0(s), re.I)
    def alias0(s):
        n = s["name"]; m = re.search(r'["\']?' + re.escape(n) + r'["\']?\s*:\s*["\']([^"\']+)', en); e = m[1] if m else n
        if NOALIAS.search(e) or NOALIAS.search(n): return r"(?!x)x"
        base = re.escape(re.sub(r" (Group|Holdings|Technology|Technologies|Systems|Corp|Inc)$", "", e)) if len(e) > 3 else r"\b" + re.escape(e) + r"\b(?= (stock|shares))"
        return (r"\b" + base + r"\b") if not s["ticker"].endswith((".KS", ".KQ")) else (re.escape(n) if re.search("[가-힣]", n) else r"(?<![A-Za-z])" + re.escape(n) + r"(?![A-Za-z])(?=.*[가-힣])")

    def peer(k, d):
        V = [x[iC] for s in S["stocks"] if s["ticker"] != k and s.get("category") == by[k].get("category") and s["ticker"].endswith((".KS", ".KQ")) == k.endswith((".KS", ".KQ")) for x in s["hist"][-30:] if x[iD] == d and isinstance(x[iC], (int, float))]
        return [round(sum(V) / len(V), 2), len(V), sum(1 for v in V if v > 0)] if V else None
    def moves(h, r):                                                            # 주간 방향과 같은 쪽으로 크게 움직인 날 둘까지
        L = [(x[iD], x[iC], x[iV]) for x in h if x[iD] in days and isinstance(x[iC], (int, float)) and x[iC] * r > 0]; L.sort(key=lambda x: -abs(x[1])); return [x for i, x in enumerate(L[:2]) if i == 0 or abs(x[1]) >= abs(L[0][1]) * .5]

    def close(a, rx, t, solo=False):                                                        # 이름과 방향 말이 가까이 있어야 그 종목이 움직였다는 뜻으로 본다
        lim = 26 if re.search("[가-힣]", t) else 62; A = [m.span() for m in a.finditer(t)]; B = [m.span() for m in rx.finditer(t)]
        if solo and A and re.search(r"nasdaq|\bdow\b|s&p|wall st|코스피|증시", re.sub(r"(?i)stock market today", "", t[:A[0][0]]), re.I): return False
        return any(max(x[0], y[0]) - min(x[1], y[1]) <= lim for x in A for y in B)
    def lead(a, t):                                                             # 그 회사가 제목의 주인공인가(맨 앞에 나오는가)
        u = re.sub(r"^\W*(\[[^\]]*\]|(why|is|how|what|did|does|will|can)\b|속보|특징주|단독)*[\s\W]*", "", t, flags=re.I); m = a.search(u); return bool(m and m.start() <= (3 if re.search("[가-힣]", t) else 8))

    def head(m, a, rx):                                                         # 사전에 없는 이유는 이름을 붙이지 않고 제목 그대로 보여 준다
        L = [x for x in m if lead(a, x[1]) and not re.search(r"\?|here.?s|what to|recovers from|사볼까|…$|^why|^how", x[1], re.I)]; W = [x for x in L if (lambda u, k: k and WHY.search(u[k.end():]))(x[1], rx.search(x[1])) or (re.search("[가-힣]", x[1]) and WHY.search(x[1]))]
        q = min(W or L or m, key=best) if m else None; return {"head": quote(q) if q else None, "why": bool(W)}

    BT, BC = [r for r in R if re.search(r"bitcoin|비트코인", r[1], re.I)], {}
    def btc(mk, d):                                                             # 그날 비트코인이 올랐다는 제목 수, 내렸다는 제목 수
        if (mk, d) not in BC: K = [{k for k, _, _ in causes(r[1])} for r in within(BT, win(d, SAID[mk]))]; BC[mk, d] = sum("btc_up" in k for k in K), sum("btc_dn" in k for k in K)
        return BC[mk, d]

    def explain(L, mk, MV, r, a, theme=False):
        """L = 그 종목(테마)이 나온 제목. 움직인 날마다 said/near를 찾고, 그 밖의 반대 소식·늦은 소식을 따로 둔다."""
        want, rx, ox, O = 1 if r > 0 else -1, RU if r > 0 else RD, RD if r > 0 else RU, []
        for d, c, v in MV:
            m = [x for x in within(L, win(d, SAID[mk])) if close(a, rx, x[1], not theme)]; sd = tally(m, TSKIP.get(theme, ()) + (TSKIP["*"] if theme else ()), want); b = [] if theme else tally([x for x in within(L, win(d, NEAR[mk])) if lead(a, x[1])], ("earn", "fed", "ai_sell", "ai_buy"), want)
            if theme: sd = [x for x in sd if (x["c"] > 1 or x["s"] or x["k"] == "rotation") and x["c"] * 6 >= sd[0]["c"]]                # 한 번 나온 바깥 소식은 테마의 이유로 쓰지 않는다
            if any(x["k"].startswith("btc_") for x in sd): u, n = btc(mk, d); sd = [x for x in sd if not x["k"].startswith("btc_") or (u > 1.5 * n if x["k"] == "btc_up" else n > 1.5 * u)]      # 오르내림 보도가 엇갈린 날은 이유로 쓰지 않는다
            dp = [] if theme else sorted({n for x in m for k, _, n in causes(split(x[1])[1])})
            sk = {x["k"] for x in sd}; O.append({"d": d, "r": round(c, 2), "v": v, "said": sd[:3], "near": [x for x in b if x["k"] not in sk][:3], "despite": dp[:2], "moved": len(m), **head(m, a, rx)})
        used = {x["k"] for o in O for x in o["said"] + o["near"]}; last = max([d for d, _, _ in MV] or [days[0]])
        J = [x for x in L if lead(a, x[1])]
        late = [] if theme else [x for x in tally([x for x in J if x[0] > T(last, 21 if mk == "us" else 6.5)]) if x["k"] not in used and not (x["s"] and x["s"] != want)][:1]
        con = [] if theme else [x for x in tally([x for x in J if x[0] >= T(days[0], -30)]) if x["s"] == -want and x["k"] not in ("ai_sell", "ai_buy", "ces", "debut", "dip_buy", "foreign_buy", "foreign_sell") and not (x["k"] == "labor" and "labor_ok" in used)][:2]
        return {"days": O, "late": late, "con": con}

    out = {"v": 1, "week": [mon, fri], "n": len(R), "src": "GDELT Article List(기사 제목·매체·시각)", "market": {"us": {}, "kr": {}}, "stocks": {}, "themes": {"us": {}, "kr": {}}}
    for d in I["brief"]["days"]:                                                # 1. 그날 지수
        for mk, k in (("us", "SPY"), ("kr", "KOSPI")):
            p = (d.get("px") or {}).get(k)
            if not p or abs(p[0]) < .05: continue
            rx, w = RU if p[0] > 0 else RD, (14.5, 38) if mk == "us" else (1, 15); L = [x for x in within(R, win(d["d"], w)) if MK[mk].search(x[1]) and not MKNOT.search(x[1]) and rx.search(x[1])]
            out["market"][mk][d["d"]] = {"r": p[0], "n": len(L), "by": tally(L, MSKIP, 1 if p[0] > 0 else -1, MS)[:6], "despite": sorted({n for x in L for k, _, n in causes(split(x[1])[1])})[:2]}
    jobs, seen = [], set()
    for mk in ("us", "kr"):
        for x in [x for k in ("up", "down") for x in W["stocks"][mk][k]]:
            if x["t"] in by and x["t"] not in seen: seen.add(x["t"]); jobs.append(("s", mk, x["t"], x["r"], None))           # 2. 강세·약세 종목
        rows = W["themes"][mk]["rows"]; jobs += [("t", mk, t["n"], t["r"], t) for t in (rows if len(rows) <= 8 else rows[:4] + sorted((t for t in rows[4:-4] if t["st"] == "fade"), key=lambda t: t["pk"])[:2] + rows[-4:])]   # 3. 강세·약세 테마

    def work(job):
        kind, mk, k, r, t = job
        if kind == "s":
            a = alias(by[k]); L = [x for x in R if a.search(x[1])]; o = {"n": len(L), "r": r, **explain(L, mk, moves(by[k]["hist"], r), r, a)}
            for x in o["days"]: x["peer"] = peer(k, x["d"])
            return o
        tk = [by[x[0]] for x in t["tk"] if x[0] in by]; pats = [THEME.get(k)] + [alias(s).pattern for s in tk]; a = re.compile("|".join(f"(?:{p})" for p in pats if p), re.I); dd = {}
        for s in tk:
            for x in s["hist"]:
                if x[iD] in days and isinstance(x[iC], (int, float)): dd.setdefault(x[iD], []).append((x[iC], x[iV] or 0))
        mv = [(d, sum(c for c, _ in v) / len(v), round(sum(z for _, z in v) / len(v), 2)) for d, v in dd.items()]; mv = sorted([m for m in mv if m[1] * r > 0], key=lambda m: -abs(m[1])); L = [x for x in R if a.search(x[1])]
        o = {"n": len(L), "r": r, **explain(L, mk, mv[:2], r, a, k)}
        for x in o["days"]:
            for c in x["said"]:
                t = c["q"]["t"]; W1 = [s["ticker"] for s in tk if alias(s).search(t)]; c["who"] = W1[0] if len(W1) == 1 and not re.search(r"stocks|etf|sector|shares rally|관련주|테마|株|주(?= |도|는|가|·|…|$)", t, re.I) else None
        return o

    for job, o in zip(jobs, fork(work, jobs)): (out["stocks"] if job[0] == "s" else out["themes"][job[1]])[job[2]] = o
    json.dump(out, open(A.out, "w", encoding="utf8"), ensure_ascii=False, indent=1)


if __name__ == "__main__": main()
