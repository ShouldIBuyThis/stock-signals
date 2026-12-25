/* AI 비서의 자료 연결 — ① 질문에서 종목·테마 찾기 ② 질문 종류 나누기 ③ 사이트가 이미 계산한 자료를 질문에 맞게 묶기.
   지금 열어 둔 메뉴와 관계없이 관심종목 전체(화면 목록에서 뺀 종목 포함)와, 관심종목에서 뺀 종목의 마지막 기록까지 찾는다.
   값은 전부 기존 함수(__muKit·__cuKit·__brKit)에서 읽는다. 새 점수·순위·확률을 만들지 않고 원장에는 쓰지 않는다.
   '사이트에 없음'과 '불러오기 실패'를 자료 안에서 나눠 적는다. */
(() => {
  "use strict";
  const M = window.__muKit, C = window.__cuKit, B = window.__brKit; if (!M || !C || !B) return;
  const K = M.K, L = M.L, md = M.md, CU = C.CU, TR = B.tr, bare = B.bare, sg = B.sg, ok = has;

  /* ══ ① 이름 찾기 ══ */
  /* 코드=영문 이름/별명. 한글 이름은 종목 자료에서 읽는다 */
  const AL = "KO=Coca-Cola/코크|BRK-B=Berkshire Hathaway B/버크셔/버크셔해서웨이/버핏|SCHD=US Dividend ETF/슈드/배당etf/배당다우존스|WMT=Walmart|LLY=Eli Lilly/릴리|UNH=UnitedHealth/유나이티드헬스케어|HQH=Healthcare Fund|MRNA=Moderna|JPM=JPMorgan/제이피모건/jp모간/제이피모간/모건|MA=Mastercard/마스터|V=Visa/비자카드|UYG=Financials 2x/금융2배|FXO=Financials ETF|CAT=Caterpillar/캐터필라|AIT=Applied Industrial|DUSL=Industrials 3x/산업재3배|MU=Micron/마이크론테크놀로지/마이크론테크|SNDK=SanDisk/샌디|STX=Seagate/시게이트|SKHY=SK hynix/하이닉스adr/sk하이닉스adr|DRAM=Memory Chip ETF/메모리etf/디램etf|TSM=티에스엠씨/대만반도체|INTC=Intel|NVDA=NVIDIA/엔비/엔비댜/엔디비아/앤비디아|AMD=에이엠디/암드|SOXL=Semiconductors 3x/속슬/반도체3배/삭슬|ALAB=Astera Labs/아스테라/아스테라랩|AMAT=Applied Materials/어플라이드머티리얼즈/어플라이드머티어리얼/어플라이드머트리얼즈/어플라이드머터리얼즈|DELL=Dell/델테크놀로지|AVGO=Broadcom|MRVL=Marvell Technology/마벨/마블테크놀로지|ASML=에이에스엠엘|CBRS=Cerebras/세레브라스시스템즈|SNPS=Synopsys|ARM=Arm Holdings/arm홀딩스/에이알엠|SMCI=Super Micro Computer/슈마컴/슈퍼마이크로/슈마이크로|ENTG=Entegris|LRCX=Lam Research/램리서처|APLD=Applied Digital/어플라이드디지탈/어플디|NBIS=Nebius/네비|CRWV=CoreWeave/코위브|IREN=IREN/아이리스에너지|ANET=Arista Networks/아리스타/아리스타네트워크|CSCO=Cisco/시스코시스템즈|MSFT=Microsoft/마소/엠에스|NOW=ServiceNow|PLTR=Palantir/팔란/팔란티르|CRWD=CrowdStrike/크스|SNOW=Snowflake/스노플레이크|DDOG=Datadog/데이타독|NET=Cloudflare/클라우드플래어|ANT=Anthropic/앤쓰로픽/엔트로픽|IBM=아이비엠|PANW=Palo Alto Networks/팔로알토/팔로알토네트워크|AAOI=Applied Optoelectronics/어플라이드옵토일렉트로닉스/어플옵|GLW=Corning|LITE=Lumentum/루멘텀홀딩스|CIEN=Ciena/씨에나|CRDO=Credo Technology/크레도|COHR=Coherent/코히어런트|TSLA=Tesla/테슬|PONY=Pony AI/포니/포니에이아이|CEG=Constellation Energy/컨스텔레이션/콘스텔레이션에너지/콘스텔레이션|BE=Bloom Energy/블룸|GEV=GE Vernova/지이버노바/버노바|EOSE=Eos Energy/이오스|GDXU=Gold Miners 3x/금광주3배/금광3배|GLD=Gold ETF/금현물/금etf/금값/금시세/골드|AG=First Majestic Silver/퍼스트마제스틱|XOM=ExxonMobil/엑손모빌/엑슨/엑손|CVX=Chevron/쉐브론/셰브런|USO=US Oil ETF/원유etf/원유|DBA=Agriculture ETF/농산물|MP=MP Materials/엠피머티리얼즈/mp머티리얼스|UUUU=Energy Fuels/에너지퓨얼즈|BMNR=BitMine|CIFR=Cipher Mining/사이퍼|WULF=TeraWulf|HUT=Hut 8/허트에잇/헛8/허트|WELL=Welltower (healthcare REIT)/웰타워|IONQ=IonQ/아온큐/아이온|QBTS=D-Wave/디웨이브퀀텀|INFQ=Infleqtion|RGTI=Rigetti Computing/리게티|QNT=Quantinuum/퀀티뉴엄/콴티넘|RKLB=Rocket Lab/로켓|SPCX=SpaceX/스페이스엑스/스페이스액스|PL=Planet Labs/플래닛|JOBY=Joby Aviation/조비|RDW=Redwire|LMT=Lockheed Martin/록히드/록마|AXON=Axon/엑손엔터프라이즈|ITB=US Homebuilders ETF/주택건설etf/미국주택etf|NAIL=Homebuilders 3x/주택건설3배/네일|META=Meta/페이스북/메타플랫폼스|AAPL=Apple|GOOGL=Google/알파벳/goog|AMZN=Amazon/아마존닷컴|FNGU=팡3배/팡플러스|BULZ=FANG·Innovation 3x/불즈/혁신기술3배|SPY=s&p500/sp500/에스앤피500/에센피500/에스앤피/스파이/snp500|KORU=Korea 3x/한국3배/코루|069500.KS=KOSPI/kodex200/코스피200|229200.KS=KOSDAQ/코스닥150|005930.KS=Samsung Electronics/삼전/삼성|005935.KS=Samsung Electronics (pref.)/삼전우/삼성전자우선주|000660.KS=SK hynix/하이닉스/닉스/에스케이하이닉스/하닉/sk닉스|000990.KS=DB HiTek/디비하이텍/동부하이텍|042700.KS=Hanmi Semiconductor/한미반|403870.KQ=에이치피에스피|036930.KQ=Jusung Engineering/주성/주성엔지|122640.KQ=YEST|086390.KQ=UniTest|067310.KQ=Hana Micron/하마론|036540.KQ=SFA Semicon/에스에프에이반도체|240810.KQ=Wonik IPS/원익/원익아이피에스|006400.KS=Samsung SDI/삼성에스디아이/삼스디|003670.KS=POSCO Future M/포퓨/포퓨엠/포스코케미칼|365340.KQ=Sungeel HiTech/성일|010120.KS=ls일렉트릭/엘에스일렉트릭/ls일렉/엘에스일렉|298040.KS=효성/Hyosung Heavy Industries/효중|034020.KS=Doosan Enerbility/두빌/두에빌/두산중공업|078930.KS=지에스|000150.KS=Doosan|034730.KS=에스케이|003550.KS=엘지|035420.KS=네이버|018260.KS=Samsung SDS/삼성sds/삼스|053800.KQ=AhnLab/안철수연구소|042000.KQ=Cafe24/카페이십사|064400.KS=엘지씨엔에스/엘지cns|017670.KS=SK Telecom/skt/에스케이텔레콤/슼텔/스크텔|030200.KS=케이티|032640.KS=LG Uplus/엘지유플러스/유플러스/lgu+|105560.KS=KB Financial/케이비금융/케이비/국민은행/kb금융지주/kb|316140.KS=Woori Financial/우리금융/우리은행|005940.KS=NH Investment & Securities/엔에이치투자증권/nh투자/농협증권|001450.KS=Hyundai Marine & Fire/현대해상화재|032190.KQ=Daou Data/다우데이터|207940.KS=Samsung Biologics/삼성바이오/삼바/삼바이오|068270.KS=Celltrion/셀트|0126Z0.KS=Samsung Epis Holdings/삼성에피스/에피스|096770.KS=SK Innovation/sk이노/에스케이이노베이션/슼이노|010130.KS=Korea Zinc|204320.KS=HL Mando/에이치엘만도/만도|108490.KQ=Robotis/로보티스|012330.KS=Hyundai Mobis/모비스|012450.KS=Hanwha Aerospace/한화에어로/한에어로|064350.KS=Hyundai Rotem/로템|003490.KS=Korean Air/대한항공우|089590.KS=Jeju Air|272450.KS=Jin Air|091810.KS=Trinity Air/티웨이항공/티웨이|011200.KS=에이치엠엠/현대상선/흠|009150.KS=Samsung Electro-Mechanics|079160.KS=cgv/씨제이씨지브이/씨지브이|352820.KS=HYBE/빅히트";
  /* 관심종목에서 뺀 종목: 코드=이름/별명@마지막 기록일 — 값은 원장 파일에서 읽는다 */
  const OLD = "MCD=맥도날드/McDonald's/맥날@2026-08-14|HIMS=힘스앤허스/Hims & Hers/힘스@2026-08-17|VST=비스트라/Vistra@2026-08-17|SMR=뉴스케일파워/NuScale Power/뉴스케일@2026-08-17|OKLO=오클로/Oklo@2026-08-17|MSTR=스트래티지/Strategy/MicroStrategy/마이크로스트래티지/마스트래@2026-08-17|RCAT=레드캣홀딩스/Red Cat/레드캣@2026-08-17|LHX=L3해리스/L3Harris@2026-08-17|ETHU=이더리움 2x ETF/Ether 2x ETF@2026-08-17|RDDT=레딧/Reddit@2026-08-17|LUNR=인튜이티브머신즈/Intuitive Machines/인튜이티브머신@2026-08-17|POET=포엣테크놀로지스/POET Technologies/포엣@2026-12-09|COIN=코인베이스/Coinbase@2026-12-09|CRCL=서클/Circle Internet@2026-12-09|BITO=비트코인 ETF/Bitcoin ETF@2026-12-09|497570.KS=TIGER 미국필라델피아AI반도체나스닥@2026-08-27|0127R0.KS=RISE 미국AI클라우드인프라@2026-08-27|453630.KS=KODEX 미국S&P500필수소비재@2026-08-27|474800.KS=KIWOOM 미국원유에너지기업@2026-08-27|494840.KS=TIGER 미국방산TOP10@2026-08-27|458730.KS=TIGER 미국배당다우존스/타이거 미국배당다우존스@2026-08-27|0144M0.KS=KODEX 미국드론UAM TOP10/미국드론UAM@2026-09-02|950160.KQ=코오롱티슈진/Kolon TissueGene/티슈진@2026-12-08|123330.KQ=제닉/Genic@2026-12-09|090430.KS=아모레퍼시픽/Amorepacific/아모레@2026-12-09|267260.KS=HD현대일렉트릭/HD Hyundai Electric/현대일렉트릭@2026-12-09|000880.KS=한화/Hanwha@2026-12-09|042660.KS=한화오션/Hanwha Ocean/대우조선해양@2026-12-09|010950.KS=S-Oil/에쓰오일/에스오일@2026-12-09|347850.KQ=디앤디파마텍/D&D Pharmatech@2026-12-09|005490.KS=포스코홀딩스/POSCO홀딩스/POSCO Holdings/포스코/posco@2026-12-09|373220.KS=LG에너지솔루션/LG Energy Solution/엔솔/LG엔솔@2026-12-09|267250.KS=HD현대/HD Hyundai@2026-12-09|035720.KS=카카오/Kakao@2026-12-09|181710.KS=NHN/엔에이치엔@2026-12-09|192820.KS=코스맥스/Cosmax@2026-12-09|005360.KS=모나미/Monami@2026-12-09";
  /* 사이트에 한 번도 없던 이름 가운데 자주 묻는 것 — 비슷한 종목으로 잘못 알아듣지 않게 하려고 둔다 */
  const NOT = "현대차 현대자동차 기아 기아차 LG전자 엘지전자 LG화학 LG이노텍 LG디스플레이 SK스퀘어 SK온 SK바이오팜 SK바이오사이언스 에코프로 에코프로비엠 엘앤에프 알테오젠 HLB 리가켐바이오 유한양행 한미약품 크래프톤 엔씨소프트 넷마블 카카오뱅크 카카오페이 토스 신한지주 하나금융지주 메리츠금융지주 삼성생명 삼성화재 삼성증권 미래에셋증권 키움증권 삼성중공업 삼성물산 HD현대중공업 HD한국조선해양 두산로보틱스 두산밥캣 두산퓨얼셀 한화솔루션 한화시스템 한국전력 한전기술 현대건설 GS건설 CJ제일제당 오리온 농심 삼양식품 KT&G 한국항공우주 LIG넥스원 풍산 이수페타시스 리노공업 레인보우로보틱스 아시아나항공 JYP SM엔터테인먼트 YG엔터테인먼트 넷플릭스 Netflix 디즈니 Disney 스타벅스 Starbucks 나이키 Nike 코스트코 Costco 오라클 Oracle 퀄컴 Qualcomm 어도비 Adobe 세일즈포스 Salesforce 우버 Uber 에어비앤비 Airbnb 리비안 Rivian 루시드 Lucid 니오 알리바바 Alibaba 바이두 Baidu 텐센트 Tencent 화이자 Pfizer 노보노디스크 존슨앤존슨 머크 암젠 보잉 Boeing 페이팔 PayPal 로빈후드 Robinhood 쇼피파이 Shopify 스포티파이 Spotify 템퍼스 Tempus 사운드하운드 SoundHound 빅베어 BigBear 아처에비에이션 Archer 골드만삭스 모건스탠리 뱅크오브아메리카 씨티그룹 웰스파고 블랙록 에이리스 펩시 펩시코 홈디포 타겟 알트리아 TQQQ SQQQ QLD VOO TSLL NVDL SOXS SOXX SMH JEPI JEPQ NFLX DIS SBUX NKE COST ORCL QCOM ADBE CRM UBER ABNB RIVN LCID NIO BABA PFE NVO BA PYPL HOOD SHOP SOUN BBAI ACHR TEM GS BAC TXN KLAC 이더리움 리플 솔라나 도지코인 화웨이 폭스콘 소니 토요타 애스트라제네카".split(" ");
  const CHO = "ㄱㄱㄴㄷㄷㄹㅁㅂㅂㅅㅅㅇㅈㅈㅊㅋㅌㅍㅎ", JUNG = ["ㅏ", "E", "ㅑ", "Y", "ㅓ", "E", "ㅕ", "Y", "ㅗ", "ㅘ", "W", "W", "ㅛ", "ㅜ", "ㅝ", "W", "ㅟ", "ㅠ", "ㅡ", "ㅣ", "ㅣ"], JONG = ["", "ㄱ", "ㄱ", "ㄱ", "ㄴ", "ㄴ", "ㄴ", "ㄷ", "ㄹ", "ㄱ", "ㅁ", "ㅂ", "ㄷ", "ㄷ", "ㅂ", "ㄹ", "ㅁ", "ㅂ", "ㅂ", "ㄷ", "ㄷ", "ㅇ", "ㄷ", "ㄷ", "ㄱ", "ㄷ", "ㅂ", "ㄷ"];
  /* 소리가 비슷한 글자(ㅐ·ㅔ, 된소리·예사소리, 받침)를 같은 것으로 보고 자모로 푼다 */
  const jamo = w => [...w].map(c => { const n = c.charCodeAt(0) - 44032; return n < 0 || n > 11171 ? c : CHO[n / 588 | 0] + JUNG[(n % 588) / 28 | 0] + JONG[n % 28]; }).join("");
  const dist = (a, b, m) => { if (Math.abs(a.length - b.length) > m) return 99; let p = Array.from({ length: b.length + 1 }, (_, i) => i), pp = null; for (let i = 1; i <= a.length; i++) { const c = [i]; let lo = i; for (let j = 1; j <= b.length; j++) { c[j] = Math.min(p[j] + 1, c[j - 1] + 1, p[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); if (pp && i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) c[j] = Math.min(c[j], pp[j - 2] + 1); if (c[j] < lo) lo = c[j]; } if (lo > m) return 99; pp = p; p = c; } return p[b.length]; };
  const LAT = /^[a-z0-9&+]+$/, sq = v => String(v || "").normalize("NFKC").toLowerCase().replace(/[^a-z0-9가-힣&+]/g, "");
  const PART = "은|는|이|가|을|를|의|도|만|랑|이랑|와|과|하고|에|엔|에서|으로|로|요|야|이야|님|주|보다|한테|까지|부터|처럼|이고|인데|이란|이면|면|든|이든|나|이나|말고|빼고|는요|은요|도요|에게|에는";
  const TAILW = "주가|주식|종목|차트|어때|어떄|어떰|어떤|어떻|어떠|상황|분석|전망|신호|실적|지금|오늘|요즘|최근|왜|사도|살까|살만|사고|팔까|매수|매도|비교|추천|관련|테마|장중|지지|저항|적중|승률|좋아|좋은|좋냐|괜찮|위험|과열|목표|알려|설명|정리|요약|볼밴|볼린저|캔들|흐름|얼마|상태|점검|들어가|사면|팔면|사야|팔아야|떡상|떡락|급등|급락|올랐|내렸|떨어|오를|내릴|보유|물렸|손절|익절|중에|이거|그거|ㅇㄸ|ㄱㄱ|뭐|무슨|언제|봐줘|대해|vs";
  const tailOk = r => !r || new RegExp(`^(${PART})?((${TAILW}).*)?$`).test(r), cutTail = w => { const m = w.match(new RegExp(`^(.{2,}?)(?:${PART})?(?:${TAILW}).*$`)); if (m) return m[1]; const p = w.match(new RegExp(`^(.{2,}?)(?:${PART})$`)); return p ? p[1] : w; };
  const COMMON = new Set("now on it all are be so an or a i do go can has any see you net run key well fast open low cost real play path arm app main big time how is me my by for at we to up out one two new old good best bid ask buy sell hold day am pm us eu ai pe eps ma cat ant snow hut lite ag mp pl v ko".split(" "));
  /* 이름처럼 보이지 않는 낱말은 오타 맞추기에서 뺀다 */
  const STOP = /^(오늘|내일|어제|지금|요즘|최근|추천|종목|주식|시장|국장|미장|한국|미국|국내|해외|테마|업종|신호|매수|매도|강한|다중|황금|교차|캔들|장중|지지|저항|실적|적중|승률|과열|과매도|위험|주의|금리|환율|유가|달러|유동성|지정학|위성|옵션|경제|실물|산업|수익|순위|순환|반등|하락|상승|추세|돌파|이탈|거래량|볼린|볼밴|비교|차이|설명|분석|전망|상황|어때|어떤|어떻|무슨|무엇|언제|얼마|얼마나|어디|누구|그거|이거|저거|그럼|그러면|그리고|그래서|사이트|관심|전체|모든|가장|제일|많이|조금|좋은|나쁜|괜찮|알려|보여|정리|요약|해줘|해주|주세요|있어|없어|있는|없는|있나|없나|인가|일까|할까|살까|팔까|사도|팔아|들어|나와|나온|켜진|겹친|먼저|다음|둘중|하나|둘|셋|아이콘|그래도|데드캣|이노베이션|로보틱스|첫|두번|세번|종가|현재|가격|목표|손절|익절|기준|확인|이유|근거|의미|차트|지표|데이터|자료|투자|초보|단타|스윙|장기|단기|연준|물가|고용|발표|일정|이벤트|뉴스|공포|탐욕|변동성|나스닥|다우|지수|코인|비트코인|배당|김치|날씨|안녕|고마|도움|기능|사용|방법|메뉴|버튼|설정|언어|영어|한글|what|which|how|why|when|where|stock|stocks|signal|signals|today|market|theme|themes|compare|between|about|doing|right|should|could|would|there|these|those|show|tell|give|list|please|earnings|support|resistance|intraday|overbought|oversold|strong|golden|multi|risk|rate|rates|options|economy|watchlist|site|help|feature|features|explain|mean|does|good|best|look|looks)/;

  const SPELL = { lg: "엘지", sk: "에스케이", kb: "케이비", kt: "케이티", hd: "에이치디", ge: "지이" }, GROUP = /^(삼성|lg|엘지|sk|에스케이|한화|두산|현대|hd현대|hd|카카오|포스코|posco|네이버|kb|케이비|kt|케이티|cj|gs|롯데|신한|하나|우리|미래에셋|효성|농협|nh)/;
  let IX = null, IXn = 0;
  let EV = null, EVt = 0, EVd = null;
  const every = () => { if (EV && EVd === state.data && Date.now() - EVt < 1500) return EV; EV = allStocks({ themeInputs: true }); EVt = Date.now(); EVd = state.data; return EV; };   /* 화면 목록에서 뺀 ETF까지 — 원장에 있으면 찾는다 */
  const hidden = s => typeof THEME_ONLY_TICKERS !== "undefined" && THEME_ONLY_TICKERS.has(s.ticker);
  const oldL = OLD.split("|").map(v => { const m = v.match(/^([^=]+)=(.*)@(.*)$/), n = m[2].split("/"); return { ticker: m[1], name: n[0], al: n, date: m[3], old: true }; });
  function index() {
    const A = every(); if (IX && IXn === A.length) return IX; const o = new Map(), put = (k, e, z) => { k = sq(k); if (k.length < 2 && k !== "델") return; if (!z) { const v = k.replace(/^(lg|sk|kb|kt|hd|ge)(?=[가-힣]|$)/, m => SPELL[m]); if (v !== k) put(v, e, 1); } const p = o.get(k); if (!p) { o.set(k, [e]); return; } if (!p.some(q => q.t === e.t)) p.push(e); }, al = {};
    AL.split("|").forEach(v => { const i = v.indexOf("="); al[v.slice(0, i)] = v.slice(i + 1).split("/").filter(Boolean); });
    A.concat((state.data && state.data.hk_cards) || []).forEach(s => { const e = { t: s.ticker, k: "s" }; put(s.name, e); put(String(s.name || "").replace(/\s*\(.*?\)/g, ""), e); (al[s.ticker] || []).forEach(w => put(w, e)); const en = TR(s.name || ""); if (en !== s.name) put(en, e); });
    oldL.forEach(s => s.al.forEach(w => put(w, { t: s.ticker, k: "o" }))); NOT.forEach(w => { if (!o.has(sq(w))) put(w, { t: w, k: "n" }); });
    IX = [...o].map(q => ({ w: q[0], e: q[1], lat: LAT.test(q[0]), j: LAT.test(q[0]) ? q[0] : jamo(q[0]) })).sort((a, b) => b.w.length - a.w.length); IXn = A.length; return IX;
  }
  const get = t => every().find(s => s.ticker === t) || ((state.data && state.data.hk_cards) || []).find(s => s.ticker === t) || null;

  /* 질문 → { S 사이트 종목, old 뺀 종목, no 사이트에 없는 이름, fix 고쳐 읽은 이름, amb 어느 쪽인지 모르는 이름, th 테마 } */
  function find(q) {
    const src = String(q || "").normalize("NFKC"), T = [], ix = index(); let cs = "", bs = [], be = [], at = [];
    src.replace(/[A-Za-z0-9가-힣&+]+/g, (w, i) => { const a = cs.length, v = w.toLowerCase(); T.push({ w: v, raw: w, a, z: a + v.length }); for (let j = 0; j < v.length; j++) { cs += v[j]; at.push(i + j); bs.push(j === 0); be.push(j === v.length - 1); } return w; });
    const used = new Array(cs.length).fill(0), hits = [], late = [], end = i => { let j = i; while (j < cs.length && !be[j]) j++; return j + 1; }, ko = /[가-힣]/.test(src), free = (a, z) => { for (let i = a; i < z; i++) if (used[i]) return false; return true; }, take = (a, z, e, how, w) => { for (let i = a; i < z; i++) used[i] = 1; hits.push({ a, e, how, w }); };
    const PRE = /^(오늘|지금|요즘|미국|한국|국장|미장|그럼|근데|혹시)$/;
    /* 코드: 여섯 자리 숫자 코드와 영문 티커 */
    const C1 = new Map(); every().concat(((state.data && state.data.hk_cards) || [])).forEach(s => C1.set(s.ticker, "s")); oldL.forEach(s => C1.set(s.ticker, "o"));
    T.forEach(t => { const m = t.raw.toUpperCase().match(/^([0-9][0-9A-Z]{5})/); if (m) { const k = [".KS", ".KQ"].map(z => m[1] + z).find(z => C1.has(z)); if (k && free(t.a, t.a + 6)) take(t.a, t.a + 6, [{ t: k, k: C1.get(k) }], "code"); } const h = t.w.match(/^(\d{4})(hk)?$/); if (h && C1.has(h[1] + ".HK")) take(t.a, t.z, [{ t: h[1] + ".HK", k: "s" }], "code"); });
    /* 이름(긴 이름부터) */
    ix.forEach(x => { let i = -1; while ((i = cs.indexOf(x.w, i + 1)) >= 0) { const z = i + x.w.length; if (!free(i, z)) continue; const c0 = i ? cs[i - 1] : "", ed = end(z - 1), rest = z < ed ? cs.slice(z, ed) : ""; let st0 = bs[i], mid = false; if (!st0) { let a = i; while (a > 0 && !bs[a]) a--; st0 = PRE.test(cs.slice(a, i)); if (!st0) st0 = mid = (!x.lat && x.w.length >= 4) || (x.lat && x.w.length >= 4 && !/[a-z0-9]/.test(c0)); }
      if (!st0) continue; if (x.lat && /^[a-z0-9&+]/.test(rest)) continue; const long = x.lat ? x.w.length >= 4 : x.w.length >= 4;
      if (!tailOk(rest) && !long) { const w = cutTail(cs.slice(i, ed)); if (w.length > x.w.length && /^[가-힣]/.test(rest) && GROUP.test(w)) late.push([i, ed, [{ t: src.slice(at[i], at[i] + w.length), k: "n" }], "no", ""]); continue; } if (x.lat && x.w.length <= 4 && COMMON.has(x.w) && src.slice(at[i], at[z - 1] + 1) !== src.slice(at[i], at[z - 1] + 1).toUpperCase()) continue; if (mid) { late.push([i, z, x.e, "name", x.w]); continue; } take(i, z, x.e, "name", x.w); } });
    /* 영문 티커 — 흔한 낱말과 같은 것은 대문자로 적었거나 한국어 문장에서 그 낱말만 따로 적었을 때만 */
    T.forEach(t => { const m = t.raw.match(/^([A-Za-z]{1,5})(?:[-.]?([Bb]))?/); if (!m || !free(t.a, t.a + m[1].length)) return; const u = m[1].toUpperCase(), rest = t.w.slice(m[1].length); if (/^[a-z0-9&+]/.test(rest)) return; const nx = T[T.indexOf(t) + 1], k = C1.has(u) ? u : u === "BRK" ? "BRK-B" : null; if (!k) return;
      const up = m[1] === u; if (u.length === 1 && !up) return; if (COMMON.has(m[1].toLowerCase()) && !up && !(ko && u.length >= 3)) return; if (u.length <= 3 && !tailOk(rest)) return; if (/^(MA|V|BE|AG)$/.test(u) && /^(선|자|이평|형)/.test(rest || (nx && nx.w) || "")) return; take(t.a, t.a + m[1].length + (k === "BRK-B" && nx && nx.w === "b" ? 1 : 0), [{ t: k, k: C1.get(k) }], "ticker"); });
    /* 오타: 남은 낱말을 한 개~세 개씩 붙여 자모 거리로 견준다. 짧은 이름은 소리가 같을 때만 */
    const F = T.filter(t => free(t.a, t.z) && t.w.length > 1), cand = [];
    F.forEach((t, i) => { let w = ""; for (let n = 0; n < 3 && i + n < F.length; n++) { if (n && F[i + n].a !== F[i + n - 1].z) break; const sp = n === 0 && STOP.test(F[i].w); if (sp && F[i].w.length < 4) break; const last = F[i + n].w; w += last; const list = [...new Set([w, cutTail(w)])]; list.forEach(v => { if (v.length < 2 || /^(로보틱스|아이콘|이노베이션|디스플레이)$/.test(v) || (n && STOP.test(last))) return; const lat = LAT.test(v), j = lat ? v : jamo(v); let bd = 99, bx = [];
      ix.forEach(x => { if (x.lat !== lat || x.w.length < (lat ? 5 : 2)) return; if (lat ? x.w[0] !== v[0] : x.w.length < 4 && x.j[0] !== j[0]) return; const n1 = x.j.length, m = lat ? (n1 >= 9 ? 2 : 1) : x.w.length < 3 ? 0 : n1 < 10 ? 1 : n1 < 15 ? 2 : 3, d = dist(j, x.j, m); if (d > m || (sp && (d > 1 || x.w.length < 4 || Math.abs(x.w.length - v.length) > 0))) return; if (d < bd) { bd = d; bx = [x]; } else if (d === bd) bx.push(x); });
      if (bx.length) cand.push({ i, n: n + 1, a: F[i].a, z: F[i + n].z, d: bd / bx[0].j.length, x: bx, w: v }); }); } });
    cand.sort((p, q2) => p.d - q2.d || q2.w.length - p.w.length).forEach(c => { if (!free(c.a, c.z)) return; const e = [], sn = new Set(); c.x.forEach(x => x.e.forEach(y => { if (!sn.has(y.t)) { sn.add(y.t); e.push(y); } })); take(c.a, c.z, e, "fuzzy", src.slice(at[c.a], at[c.z - 1] + 1)); });

    late.sort((p, q2) => (p[3] === "no") - (q2[3] === "no")).forEach(q2 => { if (free(q2[0], q2[1])) take(...q2); });
    /* 고르기 */
    const r = { S: [], old: [], no: [], fix: [], amb: [], th: [] }, adr = /adr|skhy|미장|미국|나스닥|달러/i.test(src), nmOf = e => (e.k === "s" ? (get(e.t) || {}).name || e.t : e.k === "o" ? oldL.find(z => z.ticker === e.t).name : e.t);
    hits.sort((p, q2) => p.a - q2.a).forEach(h => { let e = h.e; if (e.length > 1) { const kr = e.filter(y => /\.K[SQ]$/.test(y.t)), us = e.filter(y => !/\.K[SQ]$/.test(y.t)); if (kr.length && us.length && new Set(e.map(nmOf).map(sq)).size === 1) e = adr ? us : kr; } if (e.length > 1) { r.amb.push({ w: h.w, l: e.slice(0, 4).map(y => ({ t: y.t, n: nmOf(y) })) }); return; }
      const y = e[0]; if (h.how === "fuzzy") r.fix.push([cutTail(h.w), nmOf(y)]); if (y.k === "s") { const s = get(y.t); if (s && !r.S.some(z => z.ticker === s.ticker)) r.S.push(s); } else if (y.k === "o") { const s = oldL.find(z => z.ticker === y.t); if (!r.old.includes(s)) r.old.push(s); } else if (!r.no.includes(y.t)) r.no.push(y.t); });
    /* 회사 이름 끝말이 붙은 낱말은 모르는 회사로 본다 */
    T.forEach(t => { if (!free(t.a, t.z)) return; const w = cutTail(t.w); if (w.length >= 4 && /(전자|화학|중공업|제약|바이오|증권|은행|건설|통신|오션|뱅크|게임즈|엔터테인먼트|홀딩스|테크놀로지|모터스|에너지솔루션|머티리얼즈|반도체)$/.test(w) && !STOP.test(w)) r.no.push(w); });
    /* 테마: 쓰이지 않은 글자에서만 찾는다 */
    const left = src.split("").map((c, i) => { const p = at.indexOf(i); return p >= 0 && used[p] ? " " : c; }).join("").toLowerCase(); r.left = left; r.th = theme(left); return r;
  }
  const THW = [["반도체 장비|장비주", ["반도체 장비"]], ["메모리|hbm|낸드|디램", ["반도체·메모리", "반도체"]], ["파운드리", ["반도체·파운드리"]], ["gpu|ai ?반도체", ["반도체·GPU"]], ["반도체|칩|semiconductor|chip", ["반도체·메모리", "반도체·파운드리", "반도체·GPU", "반도체", "반도체 장비"]], ["데이터 ?센터|data ?cent", ["데이터센터"]], ["소프트웨어|클라우드|보안|saas|software|cloud", ["소프트웨어", "인터넷·소프트웨어"]], ["광통신|광 ?네트워크|optical", ["광통신"]], ["전기차|자율주행|\\bev\\b", ["전기차·자율주행", "자동차·로봇"]], ["원전|원자력|전력|smr|nuclear|power", ["에너지·원전", "전력기기·원전"]], ["금광|귀금속|금 테마|금 관련|gold", ["원자재·금"]], ["유가|석유|정유|oil", ["원자재·유가", "정유"]], ["농산물", ["원자재·농산물"]], ["희토류|rare earth", ["원자재·희토류"]], ["비트코인|암호화폐|크립토|코인|crypto|bitcoin", ["암호화폐"]], ["리츠|reit", ["리츠"]], ["양자|quantum", ["양자컴퓨팅"]], ["우주|uam|위성주|space", ["우주·UAM"]], ["방산|드론|국방주|defen[sc]e", ["방산·드론", "조선·방산"]], ["주택|homebuild", ["주택"]], ["빅테크|m7|매그니피센트|big ?tech", ["빅테크"]], ["2차 ?전지|이차전지|배터리|battery", ["2차전지·배터리"]], ["지주", ["지주회사"]], ["인터넷|플랫폼", ["인터넷·소프트웨어"]], ["통신", ["통신"]], ["은행|증권|보험|금융|핀테크|bank|financ", ["금융", "은행·증권·보험"]], ["바이오|제약|헬스케어|biotech|health", ["바이오", "헬스케어"]], ["철강|금속|steel", ["철강·금속"]], ["로봇|자동차|robot|auto\\b", ["자동차·로봇"]], ["조선|shipbuild", ["조선·방산"]], ["항공주|항공 ?테마|항공사|airline", ["항공"]], ["해운|shipping", ["해운"]], ["전자부품|mlcc", ["전자부품"]], ["엔터|영화", ["영화·엔터"]], ["경기방어|배당주|defensive", ["경기방어"]], ["산업재|industrial", ["산업재"]]];
  function theme(v) { const cats = new Set(every().map(s => s.category)), o = []; let t = v; THW.forEach(q => { const re = new RegExp(q[0], "i"); if (re.test(t)) { t = t.replace(new RegExp(q[0], "ig"), " "); q[1].forEach(c => { if (cats.has(c) && !o.includes(c)) o.push(c); }); } }); const kr = /국장|한국|국내|코스피|코스닥|korea/i.test(v), us = /미장|미국|나스닥|\bus\b|u\.s\./i.test(v); return kr === us ? o : o.filter(c => every().some(s => s.category === c && M.isKr(s) === kr)); }

  /* ══ ② 질문 종류 ══ */
  const RX = {
    pick: /(뭐|뭘|무엇을?|무슨 ?(주식|종목)|어떤 ?(주식|종목|거|걸))\s*(를|을)?\s*(사|살|담|매수|들어|타야|탈|추천|좋)|뭐사|뭐살|뭐 ?담|살\s*만한|추천|유망|후보|골라|찍어|픽|만한\s*(거|것|종목|주식|데|게)|(좋은|괜찮은|쓸만한)\s*(종목|주식|거|것|놈)|먼저 볼|오늘\s*뭐\s*(해|봐|보)|what (should|to|can|do) (i |we )?(buy|pick|look)|recommend|best (stock|pick)|good (stock|buy)|ideas?\b|worth (buying|watching)/i,
    weak: /살까|사야|사도|들어가도|매수해도|담아도|팔까|팔아야|should i/i,
    all: /전체|모든|관심\s*종목|종목\s*(중|들|별|수)|(어떤|무슨|어느|몇)\s*종목|종목(은|이|을)?\s*(있|알려|찾|뭐|뭔|어떤|보여|정리)|[가-힣](은|는|운|인|한|뜬|진|른|린|난|할|온)\s*(종목|주식)|가장|제일|순위|랭킹|top\s*\d|상위|하위|많이\s*(오른|내린|떨어|빠진|늘)|(켜진|뜬|나온|겹친|임박한?|높은|낮은|과매도인?|과열된?)\s*(종목|주식|거|것|데|곳)|which (stocks?|names?)|all (the )?stocks|watchlist|highest|lowest|most|top \d|rank|list/i,
    market: /시장|증시|장세|장\s*(분위기|상황|흐름)|나스닥|다우|지수|국면|금리|환율|달러|유가|유동성|변동성|vix|vxn|공포|탐욕|지정학|전쟁|긴장|물가|cpi|pce|fomc|연준|고용|경기|실물|옵션|위성|산업\s*수익|순환매|market|nasdaq|\brates?\b|inflation|macro|economy|fear|dollar|geopolit|liquidity|volatility|rotation/i,
    theme: /돈이?\s*(어디|몰|들어)|자금\s*(흐름|이|어디)|테마|업종|섹터|순환매|theme|sector|industr/i,
    pron: /그거|이거|저거|그것|이것|(그|이|저|두|세)\s*종목|걔|얘|쟤|그건|이건|그게|이게|거기|둘\s*(중|다|이|은|을)|둘이|셋\s*(중|다)|방금|아까|앞에\s*(말|나온)|위에\s*(말|나온)|\b(it|its|this|they|them|their|those|these|both)\b/i,
    ord: /(첫|두|세|네|다섯)\s*번\s*째|(\d)\s*번\s*째|마지막\s*(거|종목)|\b(first|second|third|last) (one|stock)/i,
    more: /지지|저항|실적|적중|승률|확률|장중|vwap|분봉|캔들|봉|볼밴|볼린저|차트|rsi|macd|스토캐|이평|일선|왜|이유|근거|위험|주의|조심|과열|신호|교차|언제|더\s|자세|그럼|그러면|그래서|비교|차이|반등|추세|거래량|괜찮|전망|목표|손절|익절|상황|어때|분석|테마는|support|resist|earn|why|risk|more|chart|signal|candle|trend|compare|which|how about/i,
    not: /말고|빼고|제외|다른\s*(거|것|종목|데|건)|except|other (stock|one)|instead|besides/i,
    cmp: /비교|둘|차이|보다|\bvs\b|중에|중\s|낫|나아|or\b|compare|better|versus/i,
    narrow: /적중|승률|실적|순위|옵션|경제|earn|hit rate|rank/i, broad: /상황|어때|분석|장중|분봉|vwap|지금|점검|설명|알려|doing|look|now|intraday/i
  };
  /* ctx = 직전 대화의 종목(S)·테마(th), head = 창 위쪽에 고른 종목 */
  function plan(q, ctx, head) {
    const F = find(q), v = F.left != null ? F.left : q, c = (ctx && ctx.S) || [], P = { q, F, S: F.S.slice(0, 5), old: F.old.slice(0, 3), th: F.th, from: F.S.length ? "name" : "", ex: [], mode: "" }, named = F.S.length + F.old.length;
    const t = k => RX[k].test(q);
    if (t("not") && t("pick") || (t("not") && (F.S.length || c.length) && !t("cmp"))) { P.ex = (F.S.length ? F.S : c.map(get).filter(Boolean)).slice(0, 6); P.S = []; P.old = []; P.mode = P.th.length ? "theme" : "pick"; return P; }
    if (!named && c.length && /^(그럼|그러면|그)?\s*테마(는|도)/.test(q) && !P.th.length) { P.S = c.map(get).filter(Boolean).slice(0, 5); P.from = "talk"; P.wth = 1; }
    else if (!named && c.length) { const o = q.match(RX.ord); if (o) { const i = o[2] ? +o[2] - 1 : /마지막|last/i.test(o[0]) ? c.length - 1 : /첫|first/i.test(o[0]) ? 0 : /두|second/i.test(o[0]) ? 1 : /세|third/i.test(o[0]) ? 2 : /네/.test(o[0]) ? 3 : 4, s = get(c[i]); if (s) { P.S = [s]; P.from = "talk"; } }
      else if (t("pron") || (!t("pick") && !t("all") && !P.th.length && !(t("market") && !/교차|신호/.test(q)) && !t("theme") && (t("more") || t("weak")) && !F.no.length)) { P.S = c.map(get).filter(Boolean).slice(0, 5); P.from = "talk"; } }
    else if (F.S.length === 1 && c.length && (t("cmp") || (t("pron") && !/이거|이건|this/i.test(q))) && !c.includes(F.S[0].ticker)) { P.S = F.S.concat(c.map(get).filter(Boolean)).slice(0, 5); P.from = "both"; }
    if (!P.S.length && !named && !F.no.length && !F.amb.length && head && !t("pick") && !t("all") && !P.th.length && !t("market") && !t("theme") && (t("more") || t("weak") || t("pron"))) { P.S = [head]; P.from = "head"; }
    if (!P.S.length && !named && P.from !== "talk" && c.length && !c.some(get) && !t("pick") && !t("all") && !P.th.length && !t("market") && (t("more") || t("weak") || t("pron"))) { P.old = oldL.filter(z => c.includes(z.ticker)).slice(0, 3); P.from = "talk"; }
    P.mode = P.S.length + P.old.length > 1 ? "cmp" : P.S.length || P.old.length ? "one" : P.th.length ? "theme" : t("weak") && t("market") && !/뭐|뭘|종목|추천/.test(q) ? "market" : t("pick") || t("weak") ? "pick" : t("all") ? "all" : t("theme") ? "theme" : t("market") ? "market" : F.no.length ? "none" : F.amb.length ? "amb" : "free";
    return P;
  }

  /* ══ ③ 자료 묶기 ══ */
  /* 필요한 자료를 먼저 받는다: 옵션·경제·환율(처음 한 번), 물어본 종목이 3개 이하일 때만 그 종목의 장중 봉 */
  const OK = new Map();   /* 뺀 종목 기록 파일 */
  function old(s) { const mk = /\.K[SQ]$/.test(s.ticker) ? "kr" : "us", u = `history/${mk}/${s.date}.json`; if (!OK.has(u)) OK.set(u, fetch("https://raw.githubusercontent.com/ShouldIBuyThis/stock-signals/main/" + u).then(r => { if (!r.ok) throw 0; return r.json(); }).then(j => j.stocks || [], () => { OK.delete(u); return null; })); return OK.get(u).then(l => { s.row = l ? l.find(z => z.ticker === s.ticker) || null : undefined; return s; }); }
  function prep(P, ms) {
    const lim = ms || 6500, wt = (p, n) => Promise.race([p, new Promise(r => setTimeout(r, n))]), id = P.S.length && P.S.length <= 3 && (RX.broad.test(P.q) || !RX.narrow.test(P.q)) ? P.S.filter(s => !s._benchmark && !/\.HK$/.test(s.ticker) && !M.intraday(s)) : [];
    return Promise.all([wt(B.ready(4500), 4800), ...id.map(s => { const p = C.idLoad(s); return wt(p && p.then ? p : new Promise(r => { let n = 0; const f = () => { if (CU.idErr.get(s.ticker) !== "…" || n++ > 30) r(); else setTimeout(f, 200); }; f(); }), lim); }), ...P.old.map(s => wt(old(s), lim))]).then(() => P, () => P);
  }
  const N = v => (ok(v) ? v : null), num0 = v => (ok(v) ? Math.round(v) : "–"), pct = (a, b) => (ok(a) && ok(b) && b ? sg((a / b - 1) * 100) : "–"), nm = B.name, day = s => md(s.last_date);
  const ST = { none: ["해당 자료가 사이트에 없음", "the site has no such data"], wait: ["아직 확인하지 못함(불러오는 중)", "not checked yet (still loading)"], fail: ["확인하지 못함(불러오기 실패)", "not checked (loading failed)"] };
  const rowOf = s => { try { return C.row(s); } catch (e) { return null; } };
  /* 한 종목의 모든 자료. ★ = 평소와 다른 점 · [기록] = 과거 검증 결과 · 그 밖은 관측값 */
  function dossier(s) {
    const V = C.lv(s), o = [`[종목] ${nm(s)} (${s.ticker}) · ${s.last_date} 종가 기준${hidden(s) ? " · 화면 목록에서는 빼 둔 ETF" : ""}${s._benchmark ? " · 지수" : ""}`, `- 종가: ${V.f(s.price)}${ok(s.change_1d) ? ` (하루 ${sg(s.change_1d)})` : ""}`]; let a = null; try { a = B.brief(s); } catch (e) {}
    if (!a) { o.push(`- RSI ${num0(s.rsi)}, 볼린저밴드 위치 ${num0(s.bb_pos)}, 20일선 대비 ${pct(s.price, s.ma20)}, 60일선 대비 ${pct(s.price, s.ma60)}`, "- 이 종목은 신호·장중·테마 자료를 만들지 않는 시세 참고용이에요"); return o.join("\n"); }
    const T = l => l.map(q => q.t).join(" / "); o.push(`- 사이트 종합: ${a.lead.join(" ")}`); if (a.key) o.push(`- 대표 신호: ${L(a.key)}${a.day ? ` (${a.day})` : ""}`);
    if (a.good.length) o.push(`- 긍정 근거: ${T(a.good)}`); if (a.bad.length) o.push(`- 주의 근거: ${T(a.bad)}`); if (a.clash.length) o.push(`- 엇갈리는 점: ${T(a.clash)}`); if (a.watch.length) o.push(`- 앞으로 확인할 것: ${T(a.watch)}`);
    a.basis.forEach(q => { o.push(`${q.n ? "★" : "-"} ${q.l}${q.k === "rec" ? "[기록]" : ""}: ${q.st === "ok" ? q.t : ST[q.st] ? ST[q.st][K(0, 1)] : q.t}`); }); return o.join("\n");
  }
  function oldDossier(s) {
    const r = s.row, h = `[뺀 종목] ${s.name} (${s.ticker}) — 지금은 관심종목에 없음. 마지막 기록 ${s.date}`; if (r === undefined) return h + "\n- 기록 파일을 불러오지 못함(불러오기 실패)"; if (!r) return h + "\n- 이 날짜 기록에 없음";
    const f = v => (/\.K[SQ]$/.test(s.ticker) ? Math.round(v).toLocaleString("en-US") + "원" : "$" + (+v).toFixed(2));
    return `${h}\n- 종가 ${f(r.price)} (하루 ${sg(r.change_1d || 0)})\n- RSI ${num0(r.rsi)} · 볼린저밴드 위치 ${num0(r.bb_pos)}(0 하단 · 100 상단) · 스토캐스틱 ${num0(r.stoch_k)}\n- 5일선 대비 ${pct(r.price, r.ma5)} · 20일선 대비 ${pct(r.price, r.ma20)} · 60일선 대비 ${pct(r.price, r.ma60)} ${r.ma120 ? ` · 120일선 대비 ${pct(r.price, r.ma120)}` : ""}\n- MACD ${r.macd_cross === "golden" ? "골든크로스" : r.macd_cross === "dead" ? "데드크로스" : r.macd_hist > 0 ? "시그널선 위" : "시그널선 아래"} · 거래량 20일 평균의 ${ok(r.vol_ratio) ? r.vol_ratio : "–"}배 · 52주 고점 대비 ${ok(r.pct_from_high) ? sg(r.pct_from_high) : "–"}\n- 그날 이후의 값은 사이트에 없음`;
  }
  /* 전체 종목 한 줄 표 — 열 순서는 HEAD와 같다 */
  const HEAD = "종목|코드|테마|대표 신호(켜진 날)|교차|지금 위치|하루|RSI|볼밴(0~100)|20일선 대비|60일선 대비|거래량(20일 평균 배수)|신호 뒤 5거래일 오른 비율(건수)|지지 20일 저점|저항 20일 고점|다음 실적";
  function line(s) {
    const x = rowOf(s), V = C.lv(s), k = x ? C.topKey(x) : null, R = s._benchmark ? null : M.recOf(s), rk = x ? C.recKey(x) || "strong" : "strong", h = R && R[rk] && (R[rk][5] || R[rk]["5"]), e = s.earnings || {}, dl = typeof earnDaysLeft === "function" ? earnDaysLeft(s) : null, st = x && x.S ? M.xState(x.S) : "none";
    return [nm(s), s.ticker, TR(s.category || "–"), s.earnings_hold ? K("실적 보류", "on hold (earnings)") : k ? `${L(k)}(${bare(M.onStr(x.on[k], k === "gold"))})` : K("없음", "none"), ["ok", "sig"].includes(st) ? K("충족", "met") : st === "clash" ? K("방향 불일치", "conflicting") : "–", B.zone(s, x).t, ok(s.change_1d) ? sg(s.change_1d) : "–", num0(s.rsi), num0(s.bb_pos), pct(s.price, s.ma20), pct(s.price, s.ma60), ok(s.vol_ratio) ? s.vol_ratio.toFixed(1) : "–", h && h.n && ok(h.rate) ? K(`${Math.round(h.rate)}%(${h.n}건)`, `${Math.round(h.rate)}% (${h.n} cases)`) : K("기록 없음", "no record"), V.sup1 == null ? "–" : V.f(V.sup1), V.res1 == null ? "–" : V.f(V.res1), dl != null ? e.date : "–"].join("|");
  }
  const TB = { k: "", v: null };
  function table(f) { const A = allStocks().filter(s => !s._benchmark), key = A.length + "|" + A.map(s => s.last_date + s.price).join().length + "|" + (A[0] || {}).last_date + (A[A.length - 1] || {}).last_date + K(0, 1); if (TB.k !== key) { TB.k = key; TB.v = A.map(s => [s, line(s)]); } return TB.v.filter(q => !f || f(q[0])); }
  const tb = (t, f) => { const l = table(f); return l.length ? `[${t} · ${l.length}종목]\n${HEAD}\n${l.map(q => q[1]).join("\n")}` : ""; };
  function themes(cs) { const TH = B.themes(), one = (l, w) => { const a = cs && cs.length ? l.filter(q => cs.includes(q.name)) : l; return a.length ? `[${w} 테마 하루 평균 순위 · 자금 유입액이 아님]\n${a.map(q => `${q.r}위/${q.n} ${TR(q.name)} ${sg(q.avg)}${q.b == null ? "" : ` (앞 4거래일 ${sg(q.b)}${q.turn > 0 ? ", 오름으로 바뀜★" : q.turn < 0 ? ", 내림으로 바뀜★" : ""})`}`).join("\n")}` : ""; }; return [one(TH.kr, "국장"), one(TH.us, "미장")].filter(Boolean).join("\n\n"); }
  function econ(cs) {
    const D = CU.eco; if (!D) return `[옵션·경제 순위]\n${CU.ecoTry === "fail" ? "확인하지 못함(불러오기 실패)" : "아직 확인하지 못함(불러오는 중)"}`; const cols = D.heat.cols, out = [];
    [["us", "미장"], ["kr", "국장"]].forEach(g => { let R = ((D.heat[g[0]] || {}).rows) || []; if (cs && cs.length) { const ks = new Set(every().filter(s => cs.includes(s.category) && M.isKr(s) === (g[0] === "kr")).flatMap(s => C.links(s).map(l => l.key))); R = R.filter(r => ks.has(r.key)); } if (R.length) out.push(`[${g[1]} 테마의 옵션·경제 순위(관측 · 숫자가 작을수록 상위)]\n${R.map(r => `${TR(r.name)}: ${cols.map(c => (r.cells[c.k] && r.cells[c.k].r ? `${TR(c.lab)} ${r.cells[c.k].r}/${r.cells[c.k].n}` : "")).filter(Boolean).join(", ")}`).filter(z => !/: $/.test(z)).join("\n")}`); });
    if (!cs || !cs.length) (D.core || []).forEach(q => { const r = (q.rows || []).slice(0, 5); if (r.length) out.push(`[핵심 순위: ${q.title}${q.ind && q.ind.win != null ? ` · 이 순위 방식의 과거 적중률 ${q.ind.win}%(${q.ind.n}${K("건", " cases")})[기록]` : ""}${q.abstain ? " · 이번 주는 관망" : ""}]\n${r.map(z => `${z.rank}위 ${TR(z.name || z.key)}${z.pick ? "(이번 선정)" : ""}`).join(", ")}`); }); return out.join("\n\n");
  }
  const env = (kr, us) => { let l = []; try { l = B.env(kr, us); } catch (e) {} return l.length ? `[시장 전체 자료 — 한 줄에 하나]\n${l.map(q => `${q.n ? "★" : "-"} ${q[0]}: ${q.st === "ok" ? q[1] : (ST[q.st] || ST.none)[0]}`).join("\n")}` : ""; };
  /* 질문에 나온 기준으로 전체 종목을 줄 세운다(값은 자료 그대로 · 새 점수 아님) */
  const SCR = [
    [/과매도|rsi.{0,8}(낮|작)|(낮|작)은\s*rsi|oversold|lowest rsi/i, "RSI가 낮은 순", "Lowest RSI", s => s.rsi, 1, v => "RSI " + Math.round(v)],
    [/과열|과매수|비싼|고점|rsi.{0,8}(높|큰)|높은\s*rsi|overbought|overheat|highest rsi/i, "RSI가 높은 순", "Highest RSI", s => s.rsi, -1, v => "RSI " + Math.round(v)],
    [/적중|승률|잘\s*맞|hit rate|win rate/i, "", "", (s, k) => { const R = M.recOf(s), h = R && R[k] && (R[k][5] || R[k]["5"]); return h && h.n >= 15 && ok(h.rate) ? h.rate + h.n / 1e4 : null; }, -1, (v, s, k) => { const h = M.recOf(s)[k][5] || M.recOf(s)[k]["5"]; return K(`${Math.round(h.rate)}%(${h.n}건)`, `${Math.round(h.rate)}% (${h.n} cases)`); }],
    [/많이\s*(내|떨|빠|하락)|급락|하락률|떡락|(biggest )?los(er|t)|fell most/i, "하루 하락률이 큰 순", "Biggest one-day falls", s => s.change_1d, 1, v => sg(v)],
    [/많이\s*(오|상승)|급등|상승률|떡상|gain|rose most/i, "하루 상승률이 큰 순", "Biggest one-day gains", s => s.change_1d, -1, v => sg(v)],
    [/거래량|volume/i, "거래량이 평소보다 많은 순", "Highest volume vs average", s => s.vol_ratio, -1, v => K(`20일 평균의 ${v.toFixed(1)}배`, `${v.toFixed(1)}x the 20-day average`)],
    [/실적|earning/i, "실적 발표가 가까운 순", "Nearest earnings dates", s => { const d = typeof earnDaysLeft === "function" ? earnDaysLeft(s) : null; return d != null && d >= 0 ? d : null; }, 1, (v, s) => K(`${s.earnings.date} (${v}일 뒤)`, `${s.earnings.date} (in ${v} days)`)],
    [/신고가|52.?week high/i, "52주 고점에 가까운 순", "Closest to 52-week high", s => s.pct_from_high, -1, v => K(`52주 고점 대비 ${sg(v)}`, `${sg(v)} from the 52-week high`)],
    [/신저가|52.?week low/i, "52주 저점에 가까운 순", "Closest to 52-week low", s => s.pct_from_low, 1, v => K(`52주 저점 대비 ${sg(v)}`, `${sg(v)} from the 52-week low`)],
    [/지지|support/i, "지지(20일 저점)에 가까운 순", "Closest to support", s => { const v = C.lv(s).sup1; return v ? (s.price / v - 1) * 100 : null; }, 1, (v, s) => K(`지지 ${C.lv(s).f(C.lv(s).sup1)}까지 ${v.toFixed(1)}%`, `${v.toFixed(1)}% above support ${C.lv(s).f(C.lv(s).sup1)}`)],
    [/저항|돌파|resist|breakout/i, "저항(20일 고점)에 가까운 순", "Closest to resistance", s => { const v = C.lv(s).res1; return v ? (v / s.price - 1) * 100 : null; }, 1, (v, s) => K(`저항 ${C.lv(s).f(C.lv(s).res1)}까지 ${v.toFixed(1)}%`, `${v.toFixed(1)}% below resistance ${C.lv(s).f(C.lv(s).res1)}`)],
    [/볼밴|볼린저|bollinger/i, "볼린저밴드 위치가 낮은 순", "Lowest band position", s => s.bb_pos, 1, v => K(`밴드 위치 ${Math.round(v)}`, `band position ${Math.round(v)}`)]
  ];
  function screen(P, n) {
    const q = SCR.find(z => z[0].test(P.q)); if (!q) return null; const kr = /국장|한국|국내|코스피|코스닥|korea/i.test(P.q), us = /미장|미국|나스닥|\bus\b/i.test(P.q), ex = new Set((P.ex || []).map(s => s.ticker)), k = /강한\s*다중/.test(P.q) ? "strict" : /다중/.test(P.q) ? "multi" : "strong";
    const l = allStocks().filter(s => !s._benchmark && !ex.has(s.ticker) && (kr === us || M.isKr(s) === kr) && (!P.th.length || P.th.includes(s.category))).map(s => [s, q[3](s, k)]).filter(z => ok(z[1])).sort((a, b) => (a[1] - b[1]) * q[4]).slice(0, n || 10);
    return { t: q[1] ? K(q[1], q[2]) : K(`${L(k)} 뒤 5거래일 오른 비율이 높은 순(과거 15건 이상)`, `Highest 5-day rise rate after ${L(k)} (15+ past cases)`), l: l.map(z => ({ s: z[0], v: q[5](z[1], z[0], k) })) };
  }
  /* 사이트 후보: 신호 단계 → 교차 → 과거 비율 순으로 줄만 세운 것 */
  function cands(P, n) {
    const kr = /국장|한국|국내|코스피|코스닥|korea/i.test(P.q), us = /미장|미국|나스닥|\bus\b/i.test(P.q), ex = new Set((P.ex || []).map(s => s.ticker)), R = B.picks(s => !ex.has(s.ticker) && (kr === us || M.isKr(s) === kr) && (!P.th.length || P.th.includes(s.category))); return Object.assign(R, { top: R.go.slice(0, n || 6) });
  }
  function candText(P) {
    const R = cands(P, 8), one = a => `${a.name}(${a.s.ticker}) — ${a.lead.join(" ")}${a.good.length ? ` 긍정: ${a.gTop.map(q => q.t).join(" / ")}.` : ""}${a.bad.length ? ` 주의: ${a.bTop.map(q => q.t).join(" / ")}.` : ""}${a.hn ? ` [기록] ${a.rl} 뒤 5거래일 오른 비율 ${Math.round(a.hn.rate)}%(${a.hn.n}${K("건", " cases")}).` : " [기록] 없음."}`;
    return `[사이트 후보 — 매수 신호가 켜져 있고 위험 신호가 없는 ${R.go.length}종목. 신호 단계 → 교차 → 과거 비율 순서로 줄만 세움(점수 아님)]\n${R.top.map((a, i) => `${i + 1}. ${one(a)}`).join("\n") || "지금은 조건에 맞는 종목이 없음"}${R.hold.length ? `\n신호는 켜졌지만 위험 신호가 함께 있어 뒤로 미룬 종목: ${R.hold.slice(0, 8).map(a => `${a.name}(${a.s.ticker})`).join(", ")}` : ""}`;
  }
  const counts = () => { const w = {}; table().forEach(q => { const x = rowOf(q[0]), k = x && C.topKey(x); if (k) (w[k] = w[k] || []).push(q[0]); }); return `[켜져 있는 매수 신호 — 종목마다 대표 등급 하나로만 셈]\n${["gold", "strict", "multi", "strong"].map(k => `${L(k)} ${(w[k] || []).length}종목${w[k] ? ": " + w[k].map(s => `${nm(s)}(${s.ticker})`).join(", ") : ""}`).join("\n")}`; };
  const GLO = `[사이트 용어]
- 강한매수: 상승 중 눌림목과 하락 뒤 반등을 따로 채점해 하나라도 가장 높은 5등급이면 켜짐
- 다중신호: 강한매수 중 볼린저밴드 위치 68 이하이고 RSI 60 이하인 과열이 적은 자리
- 강한다중: 나스닥 변동성지수 VXN 25 이상일 때, 많이 오르지 않은 강한매수. 평온한 시장에서는 안 나옴
- 황금신호: 위 세 등급 중 하나와 그날 상승 신호가 겹친 것. 미장은 장중 5분봉 재돌파까지 확인해야 켜짐
- 대표 표시 순서: 황금신호 > 강한다중 > 다중신호 > 강한매수. 한 종목에 하나만 표시
- 교차 충족: 최근 3거래일 안에 켜진 매수 신호 + 마지막 거래일에 뜬 오늘의 신호 또는 캔들 신호가 하나라도 겹친 것. 상승 확률이 아님
- 적중률·오른 비율: 과거에 신호가 뜬 뒤 정해진 거래일 뒤 오른 비율(±1% 보합 제외). 앞으로의 확률이 아님
- 메뉴: 시그널 브리핑, 테마 흐름, 전체순위, 옵션·경제, 장바구니(최대 5종목), 고점판독기, 도움말`;
  /* 질문 계획 → 보낼 글. more = 화면이 덧붙일 기존 조각(엇갈린 테마·과열 등) */
  function pack(P, talk, more) {
    EVt = 0; P.S = P.S.map(s => get(s.ticker) || s); const o = [], F = P.F, A = allStocks(), d = k => { const s = A.find(z => !z._benchmark && M.isKr(z) === (k === "kr")); return s ? s.last_date : "–"; }, krS = P.S.some(s => M.isKr(s)) || P.old.some(s => /\.K[SQ]$/.test(s.ticker)), usS = P.S.some(s => !M.isKr(s)) || P.old.some(s => !/\.K[SQ]$/.test(s.ticker)), q = P.q, wantE = /실물|경제|옵션|엇갈|위성|수익성|macro|econom|option/i.test(q);
    o.push(`[자료 안내]\n기준일: 미장 ${d("us")} · 국장 ${d("kr")} 종가. ★ = 평소와 다른 점, [기록] = 과거 검증 결과, 표시 없는 값과 (관측)은 방향을 예측하지 않는 참고 자료.`);
    const L0 = []; if (P.S.length) L0.push(`찾은 종목: ${P.S.map(s => `${nm(s)}(${s.ticker})`).join(", ")}${P.from === "talk" ? " — 직전 대화의 종목" : P.from === "head" ? " — 화면에서 고른 종목" : ""}`); if (F.fix.length) L0.push(`고쳐 읽은 이름: ${F.fix.map(z => `${z[0]} → ${z[1]}`).join(", ")}`); if (P.old.length) L0.push(`관심종목에서 뺀 종목: ${P.old.map(s => s.name).join(", ")}`); if (F.no.length) L0.push(`사이트에 자료가 없는 이름: ${F.no.join(", ")}`); if (P.th.length) L0.push(`테마: ${P.th.join(", ")}`); if (P.ex.length) L0.push(`빼 달라고 한 종목: ${P.ex.map(s => nm(s)).join(", ")}`); if (L0.length) o.push("[질문에서 찾은 것]\n" + L0.join("\n"));
    if (talk && talk.length) o.push(`[직전 대화]\n${talk.slice(-3).map(z => `질문: ${z.q.slice(0, 200)}\n답: ${z.a.slice(0, 300)}`).join("\n")}`);
    if (P.S.length || P.old.length) {
      P.S.forEach(s => o.push(dossier(s))); P.old.forEach(s => o.push(oldDossier(s)));
      if (P.S.length > 1) { try { const c = B.compare(P.S.filter(s => !/\.HK$/.test(s.ticker))); o.push(`[선택 종목 견주기]\n${c.lead.join(" ")}\n${c.top && c.heavy ? `테마 쏠림: ${c.top[0]} ${c.top[1]}종목` : ""}`.trim()); } catch (e) {} o.push(tb("선택 종목 한 줄 비교", s => P.S.some(z => z.ticker === s.ticker))); }
      const cats = new Set(P.S.map(s => s.category)), sel = new Set(P.S.map(s => s.ticker)); if (P.S.length === 1 || P.S.length < 4) o.push(tb("같은 테마의 다른 종목", s => cats.has(s.category) && !sel.has(s.ticker) && P.S.some(z => z.category === s.category && M.isKr(z) === M.isKr(s)))); o.push(env(krS, usS));
      if (P.F.th.length || P.wth) o.push(themes(P.wth ? [...cats] : P.F.th));
    } else if (P.mode === "theme") { const cs = P.th; if (cs.length) { o.push(themes(cs), tb("이 테마의 종목", s => cs.includes(s.category)), candText(P), econ(cs)); } else o.push(themes(), econ(), counts()); o.push(env(true, true)); }
    else if (P.mode === "market") o.push(env(true, true), themes(), econ(), counts());
    else { const R = screen(P); if (R && R.l.length) o.push(`[질문 기준으로 줄 세운 결과: ${R.t} · 위 ${R.l.length}종목]\n${R.l.map((z, i) => `${i + 1}위 ${nm(z.s)}(${z.s.ticker}) ${z.v}`).join("\n")}`); if (/장중|분봉|단타|vwap|intraday|day.?trad/i.test(q)) o.push("[장중] 전체 종목의 장중 봉은 자동으로 조회하지 않음. 첫 화면 '전체종목 장중 모니터링'을 켜거나 종목 이름을 넣어 물으면 확인할 수 있음"); if (!(R && R.l.length)) o.push(candText(P)); o.push(counts(), tb("관심종목 전체", s => !new Set(P.ex.map(z => z.ticker)).has(s.ticker) || P.mode !== "pick"), themes(), env(true, true)); if (P.mode === "free") o.push(GLO); }
    if (wantE && P.mode !== "market" && P.mode !== "theme") o.push(econ()); if (P.mode !== "free" && /뜻|의미|뭐야|무엇|조건|기준|차이|mean|what is|explain/i.test(q)) o.push(GLO);
    (more || []).forEach(z => o.push(z)); const f = o.filter(Boolean).join("\n\n"); return f.length > 39000 ? f.slice(0, 39000) + "\n(뒤쪽 자료는 길이 때문에 뺌)" : f;
  }
  window.__aiData = { find, plan, prep, pack, dossier, oldDossier, table, line, HEAD, themes, econ, env, cands, screen, get, every, hidden, old, RX, index, jamo, dist, OLD: oldL };
})();
