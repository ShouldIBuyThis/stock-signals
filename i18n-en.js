/* i18n-en.js — 영어 화면용 사전과 번역기. i18n.js가 영어를 고른 사람에게만 불러온다.
   보이는 글자(텍스트 노드 · title/placeholder/aria-label · 문서 제목 · 알림창)만 바꾼다.
   evaluate()·점수·등급·원장·자료는 건드리지 않는다. 번역이 없는 문구는 한국어 그대로 둔다(지어내지 않음).
   사전 키에 들어 있는 숫자는 읽을 때 '#'로 바뀌고, 값의 {}에 원래 숫자가 순서대로 들어간다({0}{1}로 순서 지정 가능). */
(function () {
  'use strict';
  if (window.__I18N_EN) return; window.__I18N_EN = true;

  /* ── 종목 이름(관심종목 · 홍콩 따로 보기) ── */
  var NM = {
    '코카콜라': 'Coca-Cola', '버크셔해서웨이B': 'Berkshire Hathaway B', '미국 배당 ETF': 'US Dividend ETF', '월마트': 'Walmart',
    '일라이릴리': 'Eli Lilly', '유나이티드헬스': 'UnitedHealth', '헬스케어 펀드': 'Healthcare Fund', '모더나': 'Moderna',
    'JP모건': 'JPMorgan', '마스터카드': 'Mastercard', '비자': 'Visa', '금융 2x': 'Financials 2x', '금융 ETF': 'Financials ETF',
    'KODEX 미국S&P500금융': 'KODEX US S&P500 Financials', '캐터필러': 'Caterpillar', '어플라이드인더스트리얼': 'Applied Industrial',
    '산업재 3x': 'Industrials 3x', '마이크론': 'Micron', '샌디스크': 'SanDisk', '씨게이트': 'Seagate', 'SK하이닉스': 'SK hynix',
    '메모리 반도체 ETF': 'Memory Chip ETF', '인텔': 'Intel', '엔비디아': 'NVIDIA', '반도체 3x': 'Semiconductors 3x',
    '아스테라랩스': 'Astera Labs', '어플라이드머티어리얼즈': 'Applied Materials', '델': 'Dell', '브로드컴': 'Broadcom',
    '마벨테크놀로지': 'Marvell Technology', '세레브라스': 'Cerebras', '시놉시스': 'Synopsys', '암홀딩스': 'Arm Holdings',
    '슈퍼마이크로컴퓨터': 'Super Micro Computer', '엔테그리스': 'Entegris', '램리서치': 'Lam Research', '어플라이드디지털': 'Applied Digital',
    '네비우스': 'Nebius', '코어위브': 'CoreWeave', '아이렌': 'IREN', '아리스타네트웍스': 'Arista Networks', '시스코': 'Cisco',
    '마이크로소프트': 'Microsoft', '서비스나우': 'ServiceNow', '팔란티어': 'Palantir', '크라우드스트라이크': 'CrowdStrike',
    '스노우플레이크': 'Snowflake', '데이터독': 'Datadog', '클라우드플레어': 'Cloudflare', '앤트로픽': 'Anthropic',
    '팔로알토네트웍스': 'Palo Alto Networks', '포티넷': 'Fortinet', '어플라이드옵토': 'Applied Optoelectronics', '코닝': 'Corning', '루멘텀': 'Lumentum',
    '시에나': 'Ciena', '크레도테크놀로지': 'Credo Technology', '코히런트': 'Coherent', 'KODEX 미국AI광통신네트워크': 'KODEX US AI Optical Network',
    '테슬라': 'Tesla', '포니AI': 'Pony AI', '컨스텔레이션에너지': 'Constellation Energy', '블룸에너지': 'Bloom Energy', 'GE버노바': 'GE Vernova',
    '이오스에너지': 'Eos Energy', 'AI전력인프라 ETF': 'AI Power Infrastructure ETF', 'TIGER 미국AI전력SMR': 'TIGER US AI Power SMR', '금광주 3x': 'Gold Miners 3x', '금 현물 ETF': 'Gold ETF',
    '퍼스트마제스틱실버': 'First Majestic Silver', '엑슨모빌': 'ExxonMobil', '셰브론': 'Chevron', '미국 원유 ETF': 'US Oil ETF',
    '농산물 ETF': 'Agriculture ETF', 'MP머티리얼즈': 'MP Materials', '에너지퓨얼스': 'Energy Fuels', 'USA레어어스': 'USA Rare Earth', '서던코퍼': 'Southern Copper', '프리포트맥모란': 'Freeport-McMoRan', '구리 원자재 ETF': 'Copper ETF', '구리 광산 ETF': 'Copper Miners ETF', '중소형 구리 광산 ETF': 'Junior Copper Miners ETF', '비트마인': 'BitMine',
    '사이퍼마이닝': 'Cipher Mining', '테라울프': 'TeraWulf', '허트8': 'Hut 8', '웰타워(헬스케어 리츠)': 'Welltower (healthcare REIT)',
    '아이온큐': 'IonQ', '디웨이브': 'D-Wave', '인플렉션': 'Infleqtion', '리게티컴퓨팅': 'Rigetti Computing', '퀀티넘': 'Quantinuum',
    '로켓랩': 'Rocket Lab', '스페이스X': 'SpaceX', '플래닛랩스': 'Planet Labs', '조비에비에이션': 'Joby Aviation', '레드와이어': 'Redwire',
    'TIGER 미국우주테크': 'TIGER US Space Tech', '록히드마틴': 'Lockheed Martin', '액손': 'Axon', '미국주택건설 ETF': 'US Homebuilders ETF',
    '주택건설 3x': 'Homebuilders 3x', '민주당 의원 거래 ETF': 'Democratic Congress Trades ETF', '공화당 의원 거래 ETF': 'Republican Congress Trades ETF',
    '공화당 후원기업 ETF': 'Republican-backed Companies ETF', '메타': 'Meta', '애플': 'Apple', '구글': 'Google', '아마존': 'Amazon',
    'FANG·혁신기술 3x': 'FANG·Innovation 3x', '한국 3x': 'Korea 3x', 'KODEX 코스닥150': 'KODEX KOSDAQ 150', '코스피': 'KOSPI', '코스닥': 'KOSDAQ', '삼성전자': 'Samsung Electronics',
    '삼성전자우': 'Samsung Electronics (pref.)', 'DB하이텍': 'DB HiTek', '한미반도체': 'Hanmi Semiconductor', '주성엔지니어링': 'Jusung Engineering',
    '예스티': 'YEST', '유니테스트': 'UniTest', '하나마이크론': 'Hana Micron', 'SFA반도체': 'SFA Semicon', '원익IPS': 'Wonik IPS',
    '삼성SDI': 'Samsung SDI', '포스코퓨처엠': 'POSCO Future M', '성일하이텍': 'Sungeel HiTech', '효성중공업': 'Hyosung Heavy Industries',
    '두산에너빌리티': 'Doosan Enerbility', '두산': 'Doosan', '삼성에스디에스': 'Samsung SDS', '안랩': 'AhnLab', '카페24': 'Cafe24',
    'SK텔레콤': 'SK Telecom', 'LG유플러스': 'LG Uplus', 'KB금융': 'KB Financial', '우리금융지주': 'Woori Financial', 'NH투자증권': 'NH Investment & Securities',
    '현대해상': 'Hyundai Marine & Fire', '다우데이타': 'Daou Data', '삼성바이오로직스': 'Samsung Biologics', '셀트리온': 'Celltrion',
    '삼성에피스홀딩스': 'Samsung Epis Holdings', 'SK이노베이션': 'SK Innovation', '고려아연': 'Korea Zinc', 'HL만도': 'HL Mando',
    '로보티즈': 'Robotis', '현대모비스': 'Hyundai Mobis', '현대차2우B': 'Hyundai Motor 2nd Pref B', '기아': 'Kia', '대한항공': 'Korean Air', '제주항공': 'Jeju Air', '진에어': 'Jin Air',
    '트리니티항공': 'Trinity Air', '삼성전기': 'Samsung Electro-Mechanics', '하이브': 'HYBE', '티엘비': 'TLB', '이마트': 'E-MART',
    '한화에어로스페이스': 'Hanwha Aerospace', '현대로템': 'Hyundai Rotem',
    '호라이즌 로보틱스': 'Horizon Robotics', '화홍반도체': 'Hua Hong Semiconductor', 'SMIC(중신궈지)': 'SMIC', '센스타임': 'SenseTime'
  };
  /* ── 테마 이름 ── */
  var TH = {
    '2차전지·배터리': 'Batteries', '경기방어': 'Defensives', '광통신': 'Optical Networking', '국장': 'Korea Market', '금융': 'Financials',
    '데이터센터': 'Data Centers', '리츠': 'REITs', '미국 지수': 'US Index', '바이오': 'Biotech', '반도체': 'Semiconductors',
    '반도체 장비': 'Semi Equipment', '반도체·GPU': 'Semis·GPU', '반도체·메모리': 'Semis·Memory', '반도체·파운드리': 'Semis·Foundry',
    '방산·드론': 'Defense·Drones', '빅테크': 'Big Tech', '산업재': 'Industrials', '소프트웨어': 'Software', '암호화폐': 'Crypto',
    '양자컴퓨팅': 'Quantum Computing', '에너지·원전': 'Energy·Nuclear', '영화·엔터': 'Film·Entertainment', '우주·UAM': 'Space·UAM',
    '원자재·금': 'Commodities·Gold', '원자재·농산물': 'Commodities·Agri', '원자재·유가': 'Commodities·Oil', '원자재·희토류': 'Commodities·Rare Earths', '원자재·구리': 'Commodities·Copper',
    '은행·증권·보험': 'Banks·Brokers·Insurers', '인터넷·소프트웨어': 'Internet·Software', '자동차·로봇': 'Autos·Robotics',
    '전기차·자율주행': 'EV·Autonomous', '전력기기·원전': 'Power Equipment·Nuclear', '전자부품': 'Electronic Components', '정유': 'Refining',
    '정치·의회 거래': 'Politics·Congress Trades', '조선·방산': 'Shipbuilding·Defense', '주택': 'Housing', '지주회사': 'Holding Companies', '철강·금속': 'Steel·Metals',
    '통신': 'Telecom', '한국 지수': 'Korea Index', '항공': 'Airlines', '해운': 'Shipping', '유통': 'Retail', '헬스케어': 'Healthcare',
    '나스닥': 'Nasdaq', '나스닥100': 'Nasdaq-100', '배당(SCHD 편입 종목)': 'Dividend (SCHD holdings)', '양자': 'Quantum', '소프트': 'Software'
  };

  /* ── 통째 문구(화면에서 모은 문구 · 숫자는 자리표시) ── */
  var D = {
    /* 국장 단타 교집합 연구 신호(2026-12-23) */
    "과거 15분 후 상승 적중률": "past {0}-min up hit rate",
    "과거 그날 종가까지 상승 적중률": "past up hit rate to the close",
    "과거 종가까지 상승 적중률": "past up hit rate to the close",
    "과거 체결 뒤 60분 상승 적중률": "past up hit rate {0} min after fill",
    "🟢 기다려 살 가격(지정가 계획)": "🟢 Price to wait for (limit-order plan)",
    "기다리는 중(14:05까지)": "waiting (until {0}:{1})",
    "18,879 아래로 열리면 취소": "cancel if a bar opens below {0}",
    "주문 전": "before ordering",
    "지금 실제 가격이 이 값보다 3호가 이상 높을 때만 유효": "valid only while the real price is at least {0} ticks above this",
    "60분 안에 닿지 않아 끝난 계획": "expired, not touched within {0} min",
    "해당 없음 — 20분 뒤 가격이 이미 이 근처였거나 너무 멀어졌어요": "not applicable — {0} min later the price was already here or too far away",
    "13:10 봉에서 닿아 체결로 봐요(지난 계획)": "touched in the {0}:{1} bar, counted as filled (past plan)",
    "13:10 봉이 5,000 아래로 열렸어요": "the {0}:{1} bar opened below {2}",
    "과거 닿은 비율 50.62%": "touched {0}% of the time",
    "체결된 비율 44.44%": "filled {0}%",
    "체결된 뒤 60분 상승 59.32%(59건)": "up {0} min after fill: {1}% ({2} cases)",
    "과거 성적은 위 🟢 줄에": "track record is in the 🟢 line above",
    "비용을 빼고도 이익이었던 비율": "still profitable after costs",
    "비용 뒤 평균 손익": "avg P/L after costs",
    "(비용 전 +0.12%)": "(before costs {0}%)",
    "(60,132칸 시험 · 다중 비교 보정 통과 0)": "({0} cells tested · {1} passed multiple-testing correction)",
    "과거 적중률이에요 — 앞으로 오를 확률이 아니고, 통계 검증을 통과한 신호도 아니에요(55%는 표시 기준일 뿐이에요).": "These are past hit rates — not the chance of a future rise, and not statistically validated signals ({0}% is only the display cutoff).",
    "과거 닿은 비율 50.62% · 체결된 비율 44.44% · 체결된 뒤 60분 상승 59.32%(59건) · 비용 뒤 평균 +0.20% · 같은 신호를 바로 샀을 때 60.14%(138건 · 비용 뒤 +0.19%) — 기다리는 쪽이 더 낫다는 근거는 없어요 · 놓친 76건은 평균 +1.07% 올랐어요": "touched {0}% · filled {1}% · up {2} min after fill {3}% ({4} cases) · avg after costs {5}% · buying the same signals right away {6}% ({7} cases · after costs {8}%) — no evidence that waiting is better · the {9} missed ones rose {10}% on average",
    "조건: §31 규칙 11개 중 하나가 맞은 봉 → 종가 − 0.25 ATR(5분) 지정가 · 20분 뒤부터 60분만 유효": "Rule: a bar where one of the {1} §{0} rules is met → limit at close − {2} ATR ({3}-min) · valid for {5} min starting {4} min later",
    "개발 구간 59.38%(64건 · 비용 뒤 +0.05%) · 기준선 45.38% 대비 +13.9%p · 손익비 1.85 · 누적 최대 낙폭 10.21%p · 23거래일": "development period {0}% ({1} cases · after costs {2}%) · {4}%p vs the {3}% baseline · payoff ratio {5} · max drawdown {6}%p · {7} trading days",
    "30분 안에 함께 맞은 규칙": "Other rules met within {0} min",
    "국장 단타 교집합 규칙 10개 — 오늘 발생 5 · 없음 4 · 판정 불가 1": "{0} Korea day-trade combo rules — today: {1} fired · {2} none · {3} can't be judged",
    "국장 단타 규칙 10개 중 2개는 자료가 없어 판정 불가": "{1} of {0} Korea day-trade rules can't be judged (missing data)",
    "규칙": "Rule",
    "독립 승률": "Independent hit rate",
    "비용 뒤 이익 비율": "Profitable after costs",
    "비용 뒤 평균": "Avg after costs",
    "개발 승률": "Development hit rate",
    "손익비": "Payoff ratio",
    "측정 밖": "Outside test window",
    "당일 종가": "same-day close",
    "방향만": "direction only",
    "마감 전에 보유 시간이 안 끝나 과거 성적이 없는 시간대": "the holding time runs past the close, so there is no track record",
    "업종 동료 시세를 아직 안 받음": "sector peers' prices not loaded yet",
    "국장 전체 조회를 먼저 하면 판정": "run the full Korea scan first",
    "20거래일 같은 시각 거래대금이 화면 자료에 없음": "{0}-day same-time turnover is not in the on-screen data",
    "거래대금·업종 동료 시세 없음": "turnover history or sector peers' prices missing",
    "직전 4거래일 5분봉이 부족해요": "not enough 5-min bars for the previous {0} trading days",
    "오늘 확정된 5분봉이 아직 없어요": "no confirmed 5-min bar yet today",
    "독립 구간(11/10~12/16)은 약한 장 24일·중립 3일뿐이라 강한 장 성적은 몰라요 · 60,132칸을 시험해 고른 규칙이라 우연히 좋았던 것이 섞였을 수 있어요 · 진입 = 신호 봉 끝 20분 뒤 봉 시가 · 비용 = 0.21% + 진입·청산 각 1호가 · 당일 종가 = 14:55 봉 종가": "The independent period ({0}/{1}–{2}/{3}) had only {4} weak and {5} neutral days, so strong-market results are unknown · picked from {6} tested cells, so some may just be luck · entry = open of the bar {7} min after the signal bar ends · costs = {8}% + {9} tick each way · same-day close = close of the {10}:{11} bar",
    "현재가": "Price",
    "사전 관심 가격": "Price to watch in advance",
    "무효화 가격": "Invalidation price",
    "오늘 계획 없음": "No plan today",
    "국장 단타 신호가 나온 봉에서만 계산해요": "computed only on bars with a Korea day-trade signal",
    "15분봉 종가가 이 아래면 지지 붕괴(하락 주의)": "a {0}-min close below this breaks support (downside caution)",
    "재돌파 무효": "re-breakout invalid at",
    /* 2026-12-19 ㉙ 첫 화면의 숨은 장중·캡처 패널(펼쳐야 보임) */
    "🟢 초보자": "🟢 Beginner",
    "🔵 전문가": "🔵 Expert",
    "ⓘ 실시간이 아닌 지연 데이터예요 · 미장 약 1분 · 국장 약 20분": "ⓘ Delayed data, not real-time · US about {} min · Korea about {} min",
    "버튼을 눌렀을 때만": "Loads only when you press the button",
    "불러와요(자동 조회 없음). 연구 후보는 매매 신호가 아니에요.": "(no automatic lookup). Research candidates are not trading signals.",
    "📡 전체종목 신호 조회": "📡 Scan all stocks for signals",
    "📷 캡처 분석": "📷 Screenshot analysis",
    "시험판": "Beta",
    "캡처 시각": "Capture time",
    "(선택)": "(optional)",
    "🖼️ 5분봉 차트 캡처 고르기": "🖼️ Choose a {}-min chart screenshot",
    "캡처로 분석하기": "Analyze screenshot",
    "— 평소 보는 증권사 5분봉 화면을 보조지표·확대 설정 그대로 캡처해 올리면 돼요. 캡처 봉을 지연 시세와": "— Just upload a screenshot of your broker's {}-min chart as you usually view it, indicators and zoom included. If the screenshot's bars match the delayed quotes on",
    "8봉 이상 맞추면 수치 분석": "{}+ bars, you get a numeric analysis",
    ", 덜 맞으면": "; with fewer matches, an",
    "추정 분석": "estimated analysis",
    ", 못 맞추면 가격 없이": "; with no match, a price-free",
    "모양 분석": "shape analysis",
    "으로 보여 줘요. 확인할 수 없는 값은": ". Values that can't be confirmed are shown as",
    "으로 표시해요.": ".",
    "🔒 이미지는 이 기기 안에서만 읽고": "🔒 Images are read only on this device and",
    "저장·전송하지 않아요": "never saved or sent",
    ". 매매 신호가 아니에요.": ". Not a trading signal.",
    /* 머리말·탭·공통 버튼 */
    '지금이니?': 'Is It Now?',
    '지금이니? — 매수/매도 기술적 신호 모니터링': 'Is It Now? — Buy/Sell Technical Signal Monitor',
    '오늘의 주식매매 신호 모니터링': "Daily stock signals",
    '참고용': 'For reference', '✨ 추천기능': '✨ Picks', '기술적 신호 모니터링 안내': 'About technical signal monitoring',
    '기술적 신호 모니터링이란?': 'What is technical signal monitoring?',
    '실적·뉴스 등 시장 이벤트를 반영하지 않고, 차트 분석 후 기술적 신호만 조합한 분석입니다.': 'An analysis that combines technical signals from chart analysis only — it does not reflect market events such as earnings or news.',
    '외부 재료를 꼭 확인해보세요!': 'Always check outside news and events!',
    '티커·종목명 검색 (예: NVDA, 엔비디아)': 'Ticker or name (e.g. NVDA)',
    '⭐ 내 보유종목': '⭐ Holdings', '테마랭킹': 'Themes', '전체순위': 'Ranking', '방명록·': 'Guestbook·', '도움말': 'Help',
    '방명록·도움말': 'Guestbook·Help', '옵션·경제': 'Options·Macro', '화면 밝기 전환': 'Toggle light/dark', '장바구니': 'Cart',
    '🛒 장바구니': '🛒 Cart', '🧾 모의구매 점검이 가능해요': '🧾 You can run a mock-buy check', '닫기': 'Close', '맨 위로': 'Back to top',
    '빠른 메뉴': 'Quick menu', '입력 지우기': 'Clear input', '숨기기': 'Hide', '보기': 'View', '화면': 'Screen', '필터': 'Filter',
    'AI 비서': 'AI Assistant', 'AI 투자 비서': 'AI Investment Assistant',
    'AI 투자 비서 — 평단 평가·오늘의 추천·매도 타이밍': "AI Investment Assistant — cost-basis check · today's picks · sell timing",
    '🕘 모든 지표는 장 마감 후 종가 기준입니다': '🕘 All indicators are based on the post-market close',
    '모든 지표는 장 마감 후 종가 기준입니다': 'All indicators are based on the post-market close',
    '자세히': 'Details', '· 자세히': '· Details',
    '📡 전체종목 장중 모니터링(실험실)': '📡 Intraday monitor for all stocks (lab)', '전체종목 장중 모니터링(실험실)': 'Intraday monitor for all stocks (lab)',
    '전체종목 장중 모니터링(실험실) 닫기': 'Close intraday monitor (lab)', '버튼 조회': 'On demand',
    '버튼을 누르면 관심종목 전체의 장중 흐름을 한 번에 살펴봐요': 'Press the button to scan the intraday flow of the whole watchlist at once',
    '핵심 시그널 TOP 5': 'Top 5 key signals', '⭐ 보유종목': '⭐ Holdings', '⭐ 보유만': '⭐ Holdings only', '⭐ 보유만 보기': '⭐ Show holdings only',
    '미국 12/17 · 한국 12/18 종가 기준': 'Close: US {}/{} · Korea {}/{}', '🗓 옵션만기일 예정': '🗓 Options expiry ahead',
    '🌐 전체시장': '🌐 All markets', '🇺🇸 미국': '🇺🇸 US', '🇰🇷 한국': '🇰🇷 Korea', '🇭🇰 홍콩': '🇭🇰 Hong Kong',
    '🇺🇸 미국장': '🇺🇸 US market', '🇰🇷 한국장': '🇰🇷 Korea market', '미국장': 'US market', '한국장': 'Korea market',
    /* 위젯 제목·부제 */
    '정밀신호': 'Precision signal', '3~20일 스윙 관점': '3–20 day swing view', '🏆 종합 신호': '🏆 Overall signal',
    '최종 등급 · 매수강도': 'Final grade · buy strength', '🔄 반등 신호': '🔄 Rebound signal', '저점매수 — 바닥권 전환': 'Buy the dip — turning at the bottom',
    '📈 추세 신호': '📈 Trend signal', '상승추세 중 좋은 눌림목': 'Healthy pullback in an uptrend', '⚡ 거래량 폭발': '⚡ Volume surge',
    '20일 평균 대비': 'vs 20-day average', '🕯 캔들·패턴 신호': '🕯 Candle & pattern signals', '3일~2주 관점': '3-day to 2-week view',
    '📈 그래프 보기': '📈 View chart', '📈 실제 차트 보기': '📈 View actual chart', '📈 실제 캔들 차트 보기': '📈 View actual candle chart',
    /* 등급·판정 라벨 */
    '매수신호': 'Buy signal', '매수관심': 'Buy Watch', '중립': 'Neutral', '불안': 'Unstable', '안정': 'Stable', '음감마·고변동': 'negative gamma · high volatility', '양감마': 'positive gamma', '관망': 'Wait', '보류': 'On hold', '기회신호': 'Opportunity signal',
    '💡 기회신호': '💡 Opportunity signal', '정밀신호': 'Precision signal', '정밀': 'Precision', '종합': 'Overall', '추세': 'Trend', '반등': 'Rebound',
    '거래량': 'Volume', '테마': 'Theme', '살 만함': 'Worth buying', '사지 마': "Don't buy", '비중 줄이기': 'Reduce', '조금 팔기': 'Trim',
    '중립 · 참고': 'Neutral · reference', '연구 후보 · 관망': 'Research candidate · wait', '매수 검토': 'Consider buying', '매매 참고': 'Trading reference',
    '반등 매수신호': 'Rebound Buy signal', '📉 약세': '📉 Weak', '약세': 'weak', '양호': 'good', '🔄 반등신호': '🔄 Rebound signal',
    '🔥 과열 분할익절': '🔥 Overheated — take partial profit', '⚠ 장기 추세 약세': '⚠ Long-term trend weak', '🌱 바닥 다지기': '🌱 Building a bottom',
    '⚠ 3일 연속 상승 · 추격 주의': "⚠ Up {} days in a row · don't chase", '⚠️ 변동성 주의': '⚠️ Volatility caution', '✅ 검증': '✅ Verified',
    '🟡 연구 후보': '🟡 Research candidate', '⚪ 평소 수준': '⚪ Ordinary', '🟡 소표본': '🟡 Small sample', '🔵 연구 후보': '🔵 Research candidate',
    '방향 불분명': 'Direction unclear', '약화': 'Weakening', '혼조': 'Mixed', '확산': 'Broadening', '없음': 'None',
    '추가 확인 필요': 'Needs more confirmation', '참고값': 'Reference value', '참고만': 'Reference only', '필요할 때만': 'Only when needed',
    '기계적 판정': 'Mechanical judgment',
    /* 전체순위 탭 */
    '보기 방식': 'View mode', '모아보기': 'Compact', '펼쳐보기': 'Expanded', '정렬': 'Sort', '정렬 (전체순위)': 'Sort (Ranking)', '보기 (전체순위)': 'View (Ranking)',
    '시장': 'Market', '🏷️ 뱃지': '🏷️ Badges', '📖 모두 펼치기': '📖 Expand all', '▴ 접기': '▴ Collapse', '▾ 자세히 보기 (기술 상태·가격 위치)': '▾ More (technical state · price position)',
    '정밀신호순': 'By Precision signal', '보류 1종목': 'On hold: {}', '실적 영향권 · 순위 산정 안 함': 'Earnings window · not ranked',
    '순위 산정 안 함': 'not ranked', '실적 시간 미확인 — 장전·장후 양쪽 가능성 보수적 보류': 'Earnings time unconfirmed — held conservatively (pre- or post-market possible)',
    /* 카드별 전체보기 · 신호 없는 종목의 실제 봉 */
    '최근 캔들': 'Recent candles', '마지막 거래일 12-18': 'Last trading day {}{}', '실제 일봉 — 최근 5거래일 · 오른쪽 끝 = 2026-12-18 확정 봉': 'Actual daily candles — last {} trading days · right end = closed bar of {}{}{}', '실제 일봉 — 최근 40거래일 실측 가격': 'Actual daily candles — last {} trading days', '▼ = 마지막 거래일 · 주황 선 = 볼린저(20, 2σ) · 아래 막대 = 거래량': '▼ = last trading day · orange = Bollinger ({} {}σ) · bars = volume',
    '전체보기': 'View all', '오늘 신호 없음': 'No signal today', '연구 후보 신호만 있어요': 'Research-candidate signal only', "연구 후보 신호만 있어요 — 첫 화면 '오늘의 신호'에서 볼 수 있어요": "Research-candidate signal only — see Today's signals on the first screen", '실적 보류 중': 'On hold for earnings', '최근 5거래일 실제 봉': 'Last 5 real daily candles', '오늘 발생한 신호는 없어요': 'No signal fired today',
    '전체보기를 불러오지 못했어요. 잠시 뒤 다시 눌러 주세요': 'Could not load the full list. Please tap again shortly',
    '보유☆': 'Hold☆', '보유 종목으로 표시': 'Mark as holding', '관심종목 담기': 'Add to watchlist', '관심종목': 'Watchlist',
    '📈 최근 60거래일 신호 흐름': '📈 Signal flow, last 60 trading days', '중립 → 매수 전환 시점을 한눈에': 'See when Neutral turned to Buy at a glance',
    '기술 상태': 'Technical state', '지표를 읽기 쉽게 옮긴 것 — 점수·순위와는 별개예요': 'Indicators in plain words — separate from score and rank',
    '💪 힘': '💪 Strength', '🚀 상승 속도': '🚀 Upward speed', '💰 시장 관심': '💰 Market interest', '🌡 단기 상승 여력': '🌡 Short-term upside room',
    '📍 가격 위치': '📍 Price position', '🦵 무릎 부근': '🦵 Near the knee', '기술지표 자세히': 'Technical indicators in detail',
    '- 기술지표 자세히': '- Technical indicators in detail', '- 접기': '- Collapse',
    '스토캐 29.7': 'Stoch {}', '평소의 1.5배': '{}x usual', '볼린저 15': 'Bollinger {}',
    '중간 이하 · 52주 고가 대비 -29.3%': 'Below middle · {1}% from {0}-week high',
    '나스닥 3일 연속 하락 중 반등 매수신호': 'Rebound Buy signal while the Nasdaq is down {} days in a row',
    '직전 이틀 이미 +15.7%': 'Already up {}% over the prior two days', '3일 +27.4% 뒤의 거래량': 'Volume after a {1}% run in {0} days',
    '대량 거래량(1.6배) 음봉이나 정배열·상승 MA20 유지': 'Heavy-volume ({0}x) bearish candle, but bullish MA order and a rising MA{1} still hold',
    '시장 주의지만 관심종목 26%만 20일선 위': 'Market on caution, but only {0}% of the watchlist is above the {1}-day MA',
    '시장 약세지만 관심종목 26%만 20일선 위': 'Market weak, but only {0}% of the watchlist is above the {1}-day MA',
    '⚠ 대량 음봉 — 추세 유지': '⚠ Heavy-volume bearish candle — trend holds', '⏸ 강세장 — 관심으로 낮춤': '⏸ Bull market — lowered to Watch', '📈 추세추종': '📈 Trend following',
    '최근 5일 적중 58% (720건)': 'Last {}d hit rate {}% ({} cases)', '반등 매수신호 — 최근 5일 적중 58% (720건)': 'Rebound Buy signal — last {}d hit rate {}% ({} cases)',
    '· 3종목 공통': '· shared by {} stocks', '↑ 중립→매수신호': '↑ Neutral→Buy signal', '↑ 매수관심→매수신호': '↑ Buy Watch→Buy signal',
    '12/17종가': '{}/{} close', '12/17 종가': '{}/{} close', '(고변동 레버리지)': '(high-volatility leveraged)',
    '📉 RSI 34 · 과매도 매수신호': '📉 RSI {} · oversold Buy signal',
    'MA5 137760 · MA20 146030 · MA60 154788 · 변동성 4.2% · 2026-12-18': 'MA{} {} · MA{} {} · MA{} {} · volatility {}% · {}{}{}',
    '20일 -13.5% · 52주 고점 대비 -67.0% · 20일선 아래 · 50일선 아래': '{}d {}% · {3}% from {2}-week high · below {4}-day MA · below {5}-day MA',
    '20일 -0.8% · 52주 고점 대비 -46.1% · 20일선 아래 · 50일선 위': '{}d {}% · {3}% from {2}-week high · below {4}-day MA · above {5}-day MA',
    '20일 +5.0% · 52주 고점 대비 -63.6% · 20일선 위 · 50일선 위': '{}d {}% · {3}% from {2}-week high · above {4}-day MA · above {5}-day MA',
    '20일 +5.0% · 52주 고점 대비 -63.6% · 20일선 위 · 50일선 아래': '{}d {}% · {3}% from {2}-week high · above {4}-day MA · below {5}-day MA',
    /* 신호 문장(evaluate 사유 · 조각으로도 쓰인다) */
    '[반등] 거래량 1.5배 동반 — 전환 수급 · 이동평균 역배열 하락추세': '[Rebound] with {}x volume — reversal flow · MAs in bearish order (downtrend)',
    '이동평균 역배열 하락추세': 'MAs in bearish order (downtrend)', '이동평균 역배열 하락추세 · 20일선이 내려오는 중': 'MAs in bearish order (downtrend) · 20-day MA falling',
    '이동평균 역배열 하락추세 · MACD 데드크로스': 'MAs in bearish order (downtrend) · MACD dead cross',
    '바닥권 상승전환 — 5·20일선 회복 · 직전 이틀 -2% — 아직 상승 초입 구간': 'Turning up from the bottom — back above {}/{}-day MA · prior 2 days {}% — still early in the rise',
    /* 신호 통계 문장 */
    '평소 상승 54% → 이 신호 100%': 'Usual rise {}% → this signal {}%', '평소 하락 46% → 이 신호 46%': 'Usual fall {}% → this signal {}%',
    '평소 적중 40% → 이 신호 58%': 'Usual hit {}% → this signal {}%',
    '과거 상승 100% (7건)': 'Past rise {}% ({} cases)', '과거 하락 46% (2018건)': 'Past fall {}% ({} cases)',
    '10일 상승 55% · 평소 54% (886건)': '{}d rise {}% · usual {}% ({} cases)', '10일 하락 49% · 평소 46% (618건)': '{}d fall {}% · usual {}% ({} cases)',
    '886건 · 평소와 비슷': '{} cases · similar to usual', '720건 · 검증 완료': '{} cases · verified', '7건 · 연구 후보': '{} cases · research candidate',
    '2건 · 10일 뒤 50% · 평균 +0.4%': '{} cases · {}d later {}% · avg {}%', '3일 +2.0% · 5일 +2.5%': '{}d {}% · {}d {}%',
    '모양은 나왔지만 과거 10년 성적이 평소와 비슷했어요 (평소 54%보다 0%p 높음). 이것만으로 사기에는 근거가 약해요.': 'The shape appeared, but its {0}-year record was about the same as usual ({2}%p above the usual {1}%). Not enough reason to buy on this alone.',
    '모양은 나왔지만 과거 10년 성적이 평소와 비슷했어요 (평소 46%보다 0%p 높음). 이것만으로 팔기에는 근거가 약해요.': 'The shape appeared, but its {0}-year record was about the same as usual ({2}%p above the usual {1}%). Not enough reason to sell on this alone.',
    '모양은 나왔지만 과거 10년 성적이 평소와 비슷했어요 (평소 54%보다 1%p 낮음). 이것만으로 사기에는 근거가 약해요.': 'The shape appeared, but its {0}-year record was about the same as usual ({2}%p below the usual {1}%). Not enough reason to buy on this alone.',
    '모양은 나왔지만 과거 10년 성적이 평소와 비슷했어요 (평소 46%보다 1%p 낮음). 이것만으로 팔기에는 근거가 약해요.': 'The shape appeared, but its {0}-year record was about the same as usual ({2}%p below the usual {1}%). Not enough reason to sell on this alone.',
    '과거 같은 신호 뒤 10일 안에 오른 경우가 100%였어요 (평소 54%보다 46%p 높음).': 'After the same signal, the price rose within {0}d {1}% of the time ({3}%p above the usual {2}%).',
    '사이트 산식이 고른 매수신호예요. 최근 실제 기록에서 5일 뒤 적중 58%(평소 40%)로 평소보다 나았어요.': "A Buy signal picked by the site's formula. In the recent live record it hit {1}% after {0} days (usual {2}%), better than usual.",
    '사이트 매수신호지만 최근 실제 기록이 평소(42%)와 크게 다르지 않아요.': "A site Buy signal, but its recent live record is not much different from usual ({0}%).",
    '과거에 과열 뒤 위험 신호가 이어지면 10일 뒤 하락 53%, 이어지지 않으면 45%였어요. 지금 이 종목은': 'In the past, when risk signals followed overheating, the price was down {}d later {}% of the time, versus {}% when they did not. This stock right now has',
    '과거에 과열 뒤 위험 신호가 이어지면 10일 뒤 하락 53%, 이어지지 않으면 45%였어요. 지금 이 종목은 위험 신호는 아직 없어요.': 'In the past, when risk signals followed overheating, the price was down {}d later {}% of the time, versus {}% when they did not. This stock has no risk signal yet.',
    '위험 신호도 함께': 'risk signals as well', '떠 있어요.': 'showing.',
    '1년 저점보다 4배 넘게 오른 종목에 거래량이 몰렸어요. 이 정도 급등이면 거래량과 상관없이 절반은 한 번 크게 빠졌어요 — 매도 신호는 아니에요.': 'Volume piled into a stock up more than {1}x from its {0}-year low. After a run like this, about half dropped sharply at some point regardless of volume — this is not a sell signal.',
    '1년 저점보다 2배 넘게 오른 종목에 거래량이 평소 3배 넘게 몰렸어요. 위아래로 크게 출렁일 수 있다는 안내예요 — 매도 신호는 아니에요.': 'A stock up more than {1}x from its {0}-year low drew over {2}x its usual volume. A notice that it may swing sharply both ways — not a sell signal.',
    '셋이 겹친 \'참고 표시\'예요. 60거래일 소급 기준으로 이 조합(일봉∩캔들∩그날 ▲)은 3일 뒤 상승 55%(20건), ▲ 없던 날은 15%(13건)였어요. 표본이 적고 약세장 한 구간이라 매수 확정 신호가 아니에요. 등급·점수는 바꾸지 않아요.': "A 'reference mark' where all three overlap. Back-tested over {} trading days, this combo (daily ∩ candle ∩ that day's ▲) rose {}d later {}% of the time ({} cases), versus {}% ({} cases) on days without ▲. Small sample from one weak-market stretch — not a confirmed signal. Grade and score are unchanged.",
    /* 표·통계 공통 */
    '154종목': '{} stocks', '/ 154종목': '/ {} stocks', '1위': '#{}', '34.3배': '{}x', '1개': '{}', '1개월': '1 mo', '1년': '1 y', '3거래일': '{} trading days',
    '153건': '{} cases', '5일': '{}d', '5일 되돌림': '{}-day pullback', '10일 뒤 평균': 'Avg after {}d', '10일 뒤 상승 61%': '{}d later up {}%',
    '10일 뒤 상승 61% (153건)': '{}d later up {}% ({} cases)', '10일 안 최대 하락 평균': 'Avg max drop within {}d', '(10일 안)': '(within {}d)',
    '중간 최대 하락폭': 'Median max drawdown', '중간 최대 반등폭': 'Median max rebound', '47번 중 33번(70%)': '{1} of {0} times ({2}%)',
    '5일 뒤 170일 중 93일(55%)': '{}d later: {2} of {1} days ({3}%)', '47일 중 24일(51%)': '{1} of {0} days ({2}%)', '같은 급등 평소 34%': 'same surge, usual {}%',
    '60일 안 −25% 하락 40%': '{1}% drop within {0}d: {2}%', '60일 안 −25% 하락 40% (681건)': '{1}% drop within {0}d: {2}% ({3} cases)',
    '(연구: 60일 안 −25% 하락 40% · 같은 급등 평소 34%)': '(Research: {1}% drop within {0}d {2}% · same surge usual {3}%)',
    '(연구: 10일 뒤 상승 61% · 평소 55%)': '(Research: {}d later up {}% · usual {}%)',
    '(연구: 60일 안 큰 하락 27%(3건) · 과열 종목 평소 11%)': '(Research: big drop within {}d {}% ({} cases) · overheated usual {}%)',
    '(평균 +1.6%~+1.6%)': '(avg {}%–{}%)', '(60일 기준 1.45배)': '({}-day basis {}x)',
    '— 기록 31건 · 60일 안 −25% 하락': '— {0} recorded · {2}% drop within {1}d', '— 기록 0건': '— {} recorded',
    '/ 미발생 0 (판정된 4건 중 100%) · 측정 대기 27': '/ not occurred {0} ({2}% of {1} judged) · pending {3}', '/ 미발생 0 · 측정 대기 6': '/ not occurred {} · pending {}',
    '발생 4': 'occurred {}', '측정 대기': 'pending', '측정 불가': 'not measurable',
    '— 확정 1건 · 10일 뒤 상승 100% · 평균 +20.6% · 결과 대기 1건 · 첫 기록 2026-11-04': '— {} confirmed · {}d later up {}% · avg {}% · {} pending · first record {}{}{}',
    '— 확정 1건 · 10일 뒤 상승 0% · 평균 -10.9% · 결과 대기 4건 · 시가 기록 전이라 제외 2건 · 첫 기록 2026-10-05': '— {} confirmed · {}d later up {}% · avg {}% · {} pending · {} excluded (before open-price records) · first record {}{}{}',
    '— 확정 1건 · 5일 뒤 상승 100% · 평균 +21.5% · 첫 기록 2026-11-06': '— {} confirmed · {}d later up {}% · avg {}% · first record {}{}{}',
    '— 확정 1건 · 10일 뒤 상승 100% · 평균 +21.5% · 결과 대기 1건 · 첫 기록 2026-11-06': '— {} confirmed · {}d later up {}% · avg {}% · {} pending · first record {}{}{}',
    '— 확정 1건 · 10일 뒤 상승 0% · 평균 -1.1% · 결과 대기 1건 · 첫 기록 2026-11-11': '— {} confirmed · {}d later up {}% · avg {}% · {} pending · first record {}{}{}',
    '(609·595건) — 나머지 매수신호 60%·62%': '({}·{} cases) — other Buy signals {}%·{}%',
    '학습 71%(22) · 검증 89%(9) · 테스트 100%(6) · 평소 58%(+42%p) · 평균 +9.18% · 최대 하락 중간 −5.7%/최악 −17.8% · p=0.038 — 유의성·수익성 확정 아님': 'train {}%({}) · validation {}%({}) · test {}%({}) · usual {}%({}%p) · avg {}% · max drop median {}%/worst {}% · p={} — significance and profitability not confirmed',
    '학습 67%(32) · 시험 74%(24) · 평소 55%(+19%p) · 평균 +7.19% · 최대 하락 중간 −3.8%/최악 −28.6% — 유의성·수익성 확정 아님': 'train {}%({}) · test {}%({}) · usual {}%({}%p) · avg {}% · max drop median {}%/worst {}% — significance and profitability not confirmed',
    '유의성·수익성 확정 아님': 'significance and profitability not confirmed',
    '전체 70%(103) · 1·3·5·10일 뒤 상승 60·64·62·70%(평소 52·54·55·57) · 앞 반 59·63·61·71 · 뒤 반 62·65·63·69 · 평소 52~57%(+8~13%p) · 평균 — · 최대 하락 중간 —/최악 — — 유의성·수익성 확정 아님': 'all {}%({}) · up after {}·{}·{}·{}d {}·{}·{}·{}% (usual {}·{}·{}·{}) · first half {}·{}·{}·{} · second half {}·{}·{}·{} · usual {}~{}%({}~{}%p) · avg — · max drop median —/worst — — significance and profitability not confirmed',
    '전체 68%(223) · 앞 반 66%(130) · 뒤 반 69%(93) · 최근 20% 64%(30) · 평소 56%(+12%p) · 평균 +1.1% · 최대 하락 중간 —/최악 — — 유의성·수익성 확정 아님': 'all {}%({}) · first half {}%({}) · second half {}%({}) · latest {}% {}%({}) · usual {}%({}%p) · avg {}% · max drop median —/worst — — significance and profitability not confirmed',
    /* 캔들 */
    '🕯 캔들 모양 뜻': '🕯 What candle shapes mean', '🕯 캔들 모양 예시 (교육용 그림)': '🕯 Candle shape examples (illustrations)', '교육용 그림': 'illustration',
    '교육용 예시': 'Educational example', '오늘 캔들 신호': "Today's candle signal", '캔들 연구 자료': 'Candle research data', '그림 고르기': 'Pick a picture',
    '교과서 해석 색': 'Textbook color', '실제 최근 5거래일 일봉': 'Actual daily candles, last {} trading days',
    '실제 최근 5거래일 일봉(장 마감 확정 봉만)': 'Actual daily candles, last {} trading days (closed bars only)', '오른쪽 끝이 마지막 확정일': 'right end = last confirmed day',
    '눌러서 크게': 'tap to enlarge', '눌러서 보기': 'Tap to view', '눌러서 설명 보기': 'Tap for explanation',
    '마지막 종가 기준 · 볼밴 위에서 처음 나온 캔들 · 12/18종가': 'Based on last close · first candle above the Bollinger band · {}/{} close',
    '빨강 =': 'Red =', '(종가 > 시가) · 파랑 =': '(close > open) · Blue =', '(종가 < 시가)': '(close < open)',
    '— 확정 5건 · 10일 뒤 상승 40% · 평균 +1.8% · 시가 기록 전이라 제외 1건 · 첫 기록 2026-10-06': '— {} confirmed · {}d later up {}% · avg {}% · {} excluded (before open-price records) · first record {}{}{}',
    '일봉 종가 기준 · 매수신호와 캔들패턴 · 겹치면 황금신호': 'Daily close basis · Buy signal and candle patterns · overlap = Golden signal',
    '이름 옆 색 = 교과서 해석:': 'Color next to the name = textbook reading:', '반등 쪽 ·': 'rebound ·', '상승 지속 ·': 'continuation up ·', '주의 ·': 'caution ·', '하락 위험 ·': 'downside risk ·',
    '중립 — 모양 하나만으로는 과거 성적이 평소와 비슷한 경우가 많아요': 'neutral — a single shape alone often performed about the same as usual',
    '오늘 카드 등급이': 'only the stocks whose card grade today is', '매수신호·매수관심인 종목': 'Buy signal · Buy Watch',
    '신고가·신저가가 섞여 있으면 — 시장 방향이 뚜렷하지 않으니 다른 신호와 함께 판단': 'When new highs and new lows are mixed — the market direction is unclear, so judge together with other signals',
    '🟡 신고가·신저가가 섞여 있으면 — 시장 방향이 뚜렷하지 않으니 다른 신호와 함께 판단': '🟡 When new highs and new lows are mixed — the market direction is unclear, so judge together with other signals',
    '최근 2주 신고가 종목이 늘고 있어요.': 'Over the last {} weeks, more stocks are making new highs.',
    '최근 2주 신저가 종목이 늘고 있어요.': 'Over the last {} weeks, more stocks are making new lows.',
    '최근 2주 신저가 종목이 늘고 신고가는 줄어 관심종목 내부 흐름이 약해지고 있어요.': 'Over the last {} weeks, new lows rose and new highs fell — the watchlist is weakening inside.',
    '최근 2주 신저가 종목이 줄고 신고가가 늘어 관심종목 참여가 나아지고 있어요.': 'Over the last {} weeks, new lows fell and new highs rose — watchlist participation is improving.',
    '3일 이상 연속 하락 ·': 'Down {}+ days in a row ·',
    '홍콩 4종목끼리 · 상승추세 중 눌림목': 'Among {} Hong Kong stocks · pullback in an uptrend', '홍콩 4종목끼리 · 바닥권 전환': 'Among {} Hong Kong stocks · turning at the bottom',
    '홍콩끼리 · 20일 평균 대비': 'Hong Kong only · vs {}-day average', '홍콩은 추세·반등·거래량 순위만 있어서 추세 순으로 보여요': 'Hong Kong only has trend, rebound and volume ranks, so it is shown in trend order',
    '랭킹·정밀신호·통계·원장에 넣지 않는 실험실 화면이에요 · 순위 목록과 카드의 순위는': 'A lab view not included in ranking, Precision signals, statistics or the ledger · the ranks here and on the cards are among',
    '홍콩 종목끼리만': 'Hong Kong stocks only',
    '매긴 번호예요(국장·미장 순위와 별개 · 종합·정밀 순위는 국장·미장 원장으로 잰 적중률을 써서 홍콩에는 없어요) · 등급은 같은 산식을': '(separate from KR/US ranks · overall and Precision ranks use hit rates measured on the KR/US ledger, so Hong Kong has none) · grades are the same formula computed with',
    '이고, 홍콩 종목으로 승률을 검증한 적은 없어요 · VXN 가점·시장폭도 적용하지 않아요 · 야후 일봉, 홍콩 마감(현지 16:10) 뒤 확정 종가만 써서 그날 종가는 보통 다음 날 아침 갱신 때 들어와요 · 실적 발표 일정은 반영하지 않아요(국장·미장의 \'실적 영향권 보류\'가 없어요) · 변화 칩·신호 흐름은 원장이 아니라 갱신 때마다 야후 일봉으로 다시 계산한 값이에요 · 위 시장 버튼을 누르면 원래 목록으로 돌아가요': ', and win rates have never been verified on Hong Kong stocks · no VXN bonus or market breadth either · Yahoo daily bars, only confirmed closes after the HK close (local {}:{}), so the close usually arrives with the next morning update · earnings dates are not reflected (no earnings hold as in KR/US) · change chips and signal flow are recomputed from Yahoo daily bars at each update, not from the ledger · use the market buttons above to go back to the normal list',
    '실시간 기록 · 옛 규칙': 'Live record · old rule', '‘옛 규칙’은 미장에 나스닥 조건을 붙이기(11/11) 전에 실제로 뜬 황금신호예요. 지금 규칙으로는 황금신호가 아니라서 통계에서 뺐어요.': '"Old rule" marks Golden signals that really appeared before the Nasdaq condition was added for US stocks ({}/{}). They are not Golden under the current rule, so they are left out of the statistics.',
    '이름 옆 색 = 교과서 해석: 🟢 반등 쪽 · 🔵 상승 지속 · 🟠 주의 · 🔴 하락 위험 · ⚪ 중립 — 모양 하나만으로는 과거 성적이 평소와 비슷한 경우가 많아요': 'Color next to the name = textbook reading: 🟢 rebound · 🔵 continuation up · 🟠 caution · 🔴 downside risk · ⚪ neutral — a single shape alone often performed about the same as usual',
    '▮ 양봉': '▮ Bullish', '▮ 음봉': '▮ Bearish', '━ 볼린저(20, 2σ)': '━ Bollinger ({}, {}σ)', '▼ 신호일': '▼ Signal day', '· 아래 막대 = 거래량': '· bars below = volume',
    '▮ 둘의 차이': '▮ Difference', '━ 신고가 수': '━ New highs', '━ 신저가 수': '━ New lows',
    '꼬리 없이 시가=고가, 종가=저가': 'No wicks: open = high, close = low', '꼬리 없이 시가=저가, 종가=고가': 'No wicks: open = low, close = high',
    '몸통이 중간 크기인 양봉': 'Bullish candle with a medium body', '몸통이 중간 크기인 음봉': 'Bearish candle with a medium body',
    '몸통이 짧은 양봉': 'Bullish candle with a short body', '몸통이 짧은 음봉': 'Bearish candle with a short body',
    '시가≈종가(십자형)': 'Open ≈ close (cross)', '시가가 그날 고가': 'Open is the day high', '시가가 그날 저가': 'Open is the day low',
    '종가가 그날 고가': 'Close is the day high', '종가가 그날 저가': 'Close is the day low',
    '위·아래 꼬리가 둘 다 길고 몸통이 거의 없음': 'Long upper and lower wicks, almost no body', '작은 몸통 + 위아래 짧지 않은 꼬리': 'Small body + wicks that are not short',
    '장족십자 도지와 비슷하지만 몸통이 조금 있음': 'Like a long-legged doji but with a small body', '긴 윗꼬리·작은 몸통': 'Long upper wick · small body',
    '긴 윗꼬리·작은 몸통이 바닥에': 'Long upper wick · small body at a bottom', '긴 아랫꼬리·작은 몸통이 고점에': 'Long lower wick · small body at a top',
    '고가에서 밀려난 긴 윗꼬리': 'Long upper wick pushed down from the high', '고가에서 밀려난 긴 윗꼬리 — 위쪽 매도 압력': 'Long upper wick pushed down from the high — selling pressure above',
    '저가에서 되돌린 긴 아랫꼬리': 'Long lower wick recovered from the low', '평소보다 큰 진폭에 몸통이 꽉 찬 양봉': 'Bullish candle with a full body and a larger range than usual',
    '전날 고가보다 위에서 시작해 시가보다 높게 끝난 양봉': "Bullish candle that opened above yesterday's high and closed above its open",
    '전날 저가보다 아래에서 시작해 시가보다 낮게 끝난 음봉': "Bearish candle that opened below yesterday's low and closed below its open",
    '전날 양봉 몸통을 오늘 음봉이 통째로 감쌈': "Today's bearish body fully engulfs yesterday's bullish body",
    '전날 음봉 몸통을 오늘 양봉이 통째로 감쌈': "Today's bullish body fully engulfs yesterday's bearish body",
    '큰 양봉 3개가 계단처럼 연달아 올라감': 'Three big bullish candles stepping up in a row', '큰 음봉 3개가 계단처럼 연달아 내려감': 'Three big bearish candles stepping down in a row',
    '큰 양봉 → 별 → 큰 음봉(석별형)': 'Big bullish → star → big bearish (evening star)', '큰 음봉 → 별 → 큰 양봉(샛별형)': 'Big bearish → star → big bullish (morning star)',
    '큰 음봉 → 별 → 큰 양봉(샛별형) — 바닥 상승반전 패턴': 'Big bearish → star → big bullish (morning star) — bottom reversal pattern',
    '큰 양봉 다음 날 더 높게 시작했다가 전날 몸통 절반 아래로 밀린 음봉': "After a big bullish candle, a bearish candle that opened higher and fell below half of yesterday's body",
    '큰 음봉 다음 날 더 낮게 시작했다가 전날 몸통 절반 위로 올린 양봉': "After a big bearish candle, a bullish candle that opened lower and rose above half of yesterday's body",
    '큰 양봉 다음 날 위에 뜬 작은 별': 'A small star gapping up after a big bullish candle', '큰 양봉 다음 날 음봉': 'Bearish candle after a big bullish candle',
    '큰 양봉 몸통 안에 작은 음봉이 들어감': 'A small bearish candle inside a big bullish body', '큰 음봉 몸통 안에 작은 양봉이 들어감': 'A small bullish candle inside a big bearish body',
    '같은 모양이 바닥(볼밴 하단)에': 'Same shape at a bottom (lower Bollinger band)', '볼밴 위로 찢고 올라갔을 때': 'When price tears above the Bollinger band',
    '어떤 캔들에서 조금 팔고 밴드 안에서 되사면': 'which candle to sell a little on and buy back inside the band —',
    '이득이었나 (10년 실측)': 'was it worth it? (10-year measurement)', '에서 조금 팔면 이득': ': selling a little paid off',
    '조금 팔면 오히려 손해': 'Selling a little actually lost money', '— 들고 가는 편이 나았음': '— holding was better', '교수형 — 이득이지만': 'Hanging man — profitable, but',
    '유성형 · 교수형 — 이득이지만': 'Shooting star · hanging man — profitable, but', '표본 10건 미만': 'fewer than {} samples',
    '효과 미미 — 조금 팔아도 평균 +1% 미만': 'Little effect — selling a little gains under {}% on average', '테마별 \'조금 팔기\' 잘 맞은 캔들': "Candles where 'sell a little' worked, by theme",
    '평균 = 판 값과 되산 값 차이(왕복 0.2% 차감), 괄호 = 이익 비율·건수. 무작위 가격에서도 이익 비율은 54~60%가 나오므로 평균을 보세요. 백테스트이며 실제 기록이 아닙니다.': 'Average = difference between the sell and buy-back prices (minus {}% round trip); brackets = win ratio · count. Even random prices give a {}–{}% win ratio, so look at the average. This is a backtest, not a live record.',
    '도지·팽이 · 거래량 1.5배 · 윗꼬리≥30%': 'Doji·spinning top · volume {}x · upper wick≥{}%',
    /* 상단 안내 · 바닥글 */
    '· 05:40~06:40 미국장 · 16:40 한국장': '· US market {}:{}–{}:{} · Korea market {}:{}', '05:40~06:40 미국장 · 16:40 한국장': 'US market {}:{}–{}:{} · Korea market {}:{}',
    '종가 기준 일 1회 갱신': 'updated once a day on the close', '· 마지막 데이터 패치': '· last data patch', '· 갱신은 자동 실행이라': '· Updates run automatically, so they',
    '정시가 아니라 몇 분에서 수십 분 늦을 수 있습니다.': 'can be a few to tens of minutes late.', '· 프리장·장중은 반영하지 않고': '· Pre-market and intraday are not reflected;',
    '일봉 종가': 'only daily closes', '만 사용합니다.': 'are used.', '· 3~20일 스윙 관점': '· 3–20 day swing view', '· QQQ(미장) 추세 반영': '· reflects the QQQ (US) trend',
    '어제 종가 기준': "As of yesterday's close,", '는 20일선': ' is', '위': 'above', '아래': 'below', '입니다. 미국장 추세는': 'the 20-day MA. The US market trend is', '합니다.': '.',
    '꼭 읽어주세요': 'Please read', '· 신호 등급은': '· Signal grades are', '기준으로 이동평균·RSI·MACD·볼린저밴드·스토캐스틱·거래량을 조합한': 'based, combining moving averages · RSI · MACD · Bollinger Bands · stochastics · volume —',
    '일 뿐, 매매 추천이 아닙니다.': 'only, not a trading recommendation.', '공매도 수급·뉴스·공시·규제·유상증자·지수 편입': 'short selling flows · news · filings · regulation · rights offerings · index inclusion',
    '같은 이벤트는 이 신호에 전혀 반영되지 않습니다.': 'and similar events are not reflected in these signals at all.',
    'FOMC·CPI·PCE·주요 고용지표·옵션만기일(선물·옵션 동시 만기) 전후에는 신호 신뢰도가 낮아질 수 있습니다.': 'Signal reliability may drop around FOMC · CPI · PCE · major jobs data · options expiry (futures and options expire together).',
    '시장 이벤트는 랭킹을 중단하지 않고 경고만 표시합니다.': 'Market events do not stop the ranking; they only show a warning.',
    '신호 산출 방식·화면 구성·문구를 포함한 모든 콘텐츠의 무단 복제·재배포를 금합니다.': 'Unauthorized copying or redistribution of any content, including the signal method, screen layout and text, is prohibited.',
    'AI·크롤러·봇 등 자동화 도구의 접근·수집과 AI 학습·데이터셋 사용을 금지합니다.': 'Access or collection by automated tools such as AI, crawlers and bots, and use for AI training or datasets, is prohibited.',
    '위반 시 저작권·데이터베이스권 침해 및 부정경쟁행위로 손해배상 청구·형사 고소 등 법적 조치를 취할 수 있습니다.': 'Violations may lead to legal action, including damage claims and criminal complaints, for copyright and database-right infringement and unfair competition.',
    '이용약관': 'Terms of use', '시세 출처 yfinance · 투자 판단과 그 결과에 대한 책임은 이용자 본인에게 있습니다.': 'Price source: yfinance · You are solely responsible for your investment decisions and their results.',
    '실적발표 보류 1종목': '{} stock held for earnings', '실적 영향권에서는': 'Within an earnings window, we',
    '순위와 매수 등급을 보류': 'hold the rank and buy grade', '하고 신뢰도 검증에서도 해당 영향 구간을 제외합니다.': 'and also exclude that window from reliability checks.',
    '뜻 보기:': 'Meaning:', '· ⚠️ = 변동성 주의도 있음': '· ⚠️ = volatility caution too',
    '✅ 검증 🟡 연구 후보 ⚪ 평소 수준': '✅ Verified 🟡 Research candidate ⚪ Ordinary', '= 과거에 이 신호가 얼마나 믿을 만했나': '= how reliable this signal was in the past',
    '검증 배지는 어떻게 정하나요?': 'How are the verification badges decided?',
    '= 10년 동안 평소보다 5%p 이상 잘 맞았고, 30건 이상, 최근 기간에도 재현됐고, 우연으로 보기 어렵고(통계 검정), 틀릴 때 손실이 맞을 때 이익보다 지나치게 크지 않은 신호.': '= over {} years it beat the usual rate by {}%p or more, with {}+ cases, held up in the recent period, is unlikely to be chance (statistical test), and its losses when wrong are not much larger than its gains when right.',
    '= 평소보다 나았지만 위 조건 중 일부(표본 수·최근 재현·통계 검정 등)를 못 채운 신호.': '= better than usual, but missed some of the conditions above (sample size · recent replication · statistical test, etc.).',
    '= 검증·테스트 모두 75% 넘었지만 테스트 5~9건.': '= over {}% in both validation and test, but only {}–{} test cases.',
    '= 그 모양이 나와도 과거 성적이 아무 날과 비슷했던 신호. 사이트 \'매수신호\'는 최근 실제 기록(원장)으로 같은 기준을 적용.': "= even when the shape appeared, past results were like any random day. The site's 'Buy signal' applies the same standard using the recent live record (ledger).",
    '모든 성과는 \'신호가 그날 종가로 확정 → 다음 날 시가에 사거나 판다\'로 계산해요.': "All results assume 'the signal is fixed at that day's close → buy or sell at the next day's open'.",
    /* 시장·나스닥 카드 */
    '시장 국면': 'Market regime', '나스닥 전용 등급': 'Nasdaq-only grade', '이고요.': '.',
    '나스닥100 전용 등급 기록': 'Nasdaq-{} grade record', '매수 우위 1단계': 'Buy edge level {}', '2단계 조건이 2개 이상 겹침': '{1}+ level {0} conditions together',
    '3일 이상 연속 하락': 'Down {}+ straight days', '2일 연속 하락': 'Down {} straight days', '공포지수(VXN) 28 넘었다가 내림': 'VXN topped {} and turned down',
    '20일선 위 종목 30% 미만 + VXN 내림': 'Under {1}% above the {0}-day average + VXN turning down', '20일선 위 종목 30% 미만': 'Under {1}% above the {0}-day average', '지금 여기': 'Now here',
    '지수는 하루 움직임이 작아서': 'An index moves little in a day, so', '조금이라도 오르면': 'any gain', '오른 것으로 셌어요. 개별 종목 표(±1%를 넘어야 셈)와는 기준이 달라요.': 'counts as up. Single-stock tables use a different rule (moves beyond ±{}%).',
    '공포지수 조건은 22번뿐이라 참고만 하세요. 20일선 조건 하나만으로는 앞 절반 기간에 평소보다 낮아서 1단계만 줘요.': 'The fear-index condition has only {0} cases, so treat it as reference only. The {1}-day condition alone was below any day in the first half of the period, so it only earns level {2}.',
    '사흘 연속 내린 뒤에는 3~4일째에 올라 있던 날이 가장 많았어요(10번 중 6~7번, 평소 6번). 하루 기다렸다 사도 더 낫지는 않았어요.': 'After three straight down days, QQQ was most often higher on day {0}–{1} ({3}–{4} times in {2}, versus {5} for any day). Waiting one more day did not help.',
    'ⓘ 근거': 'ⓘ Basis', '📊 예측력 미확인 — 과거 같은 상황에서 나스닥 10일 뒤 상승 68%, 평소 64%로 비슷했어요': '📊 Predictive power unconfirmed — in similar past situations the Nasdaq was up {}d later {}% of the time, about the usual {}%',
    '나스닥 10일 뒤 상승확률': 'Nasdaq {}-day-ahead rise probability', '이런 날': 'Days like this',
    '이런 날 1024일(연속 구간 329번) · 2016-08-30~2026-11-04 · 상승확률 = 과거 같은 상황에서 QQQ 종가가 실제로 오른 비율(10일 1017건 · 20일 1011건)': 'Days like this: {} (in {} streaks) · {}{}{}~{}{}{} · rise probability = share of times QQQ actually closed higher in the same past situation ({}d: {} cases · {}d: {} cases)',
    '📅 과거 비슷했던 날 · 숫자 자세히': '📅 Similar past days · numbers in detail', '숫자 자세히': 'Numbers in detail', '평소와 비교': 'Compare with usual', '평소 확률': 'Usual probability',
    '평소': 'Usual', '평소 55%': 'Usual {}%', '날짜': 'Date', 'VXN 변화': 'VXN change', 'VXN 수준': 'VXN level', '하락 연속': 'Losing streak',
    '🔨 두드림 2회 · 과거 돌파 기록': '🔨 Tested {} times · past breakout record', '최근 20거래일 중 2번 이 저항선에서 막혔어요 · 같은 조건 실측 +3일 51%(101건)': 'Blocked at this resistance {1} times in the last {0} trading days · same condition measured {2}d {3}% ({4} cases)',
    '고위험 레버리지 상품': 'High-risk leveraged product', '레버리지 1배 환산 · 상승=빨강, 하락=파랑': 'Converted to 1x leverage · up = red, down = blue',
    '시장 기준 전용 · QQQ 시장필터 자기적용 없음 · 랭킹/정렬 제외 ·': 'Market benchmark only · QQQ market filter not self-applied · excluded from ranking/sorting ·',
    /* 홍콩 */
    '🇭🇰 홍콩주식(실험실)': '🇭🇰 Hong Kong stocks (lab)', '홍콩주식(실험실)': 'Hong Kong stocks (lab)', '홍콩 상장 · 실험실': 'Listed in Hong Kong · lab', '🇭🇰 홍콩 화면으로 크게 보기 (차트 포함)': '🇭🇰 Open the Hong Kong view (with charts)',
    '같은 산식 · 국장 종목과 같은 규칙 · 홍콩 승률 미검증': 'Same formula · same rules as Korean stocks · HK win rate unverified',
    '랭킹·정밀신호·통계·원장에 넣지 않는 실험실 칸이에요 · 등급은 같은 산식을': 'A lab panel not included in ranking, Precision signals, statistics or the ledger · grades are the same formula computed with',
    '국장 종목과 같은 규칙': 'the same rules as Korean stocks', '(미국 QQQ 국면 필터 미적용)으로 계산한': '(no US QQQ regime filter) as',
    '이고, 홍콩 종목으로 승률을 검증한 적은 없어요 · VXN 가점·시장폭도 적용하지 않아요 · 야후 일봉, 홍콩 마감(현지 16:10) 뒤 확정 종가만 써요': ', and win rates have never been verified on Hong Kong stocks · no VXN bonus or market breadth either · Yahoo daily bars, only confirmed closes after the HK close (local {}:{})',
    /* 테마 화면 */
    '🔭 앞설 테마 TOP5': '🔭 Leading themes TOP5', '🔭 아래 앞설 테마 TOP5·TOP3는': '🔭 The leading-theme TOP5·TOP3 below are',
    '🇺🇸 미장 전용': '🇺🇸 US only', '이에요. 🇰🇷 국장 전용 TOP5(상승 주도)는 🇰🇷 국장 버튼을 누르면 따로 보여요.': '. The 🇰🇷 Korea-only TOP5 (uptrend leaders) appears when you press the 🇰🇷 Korea button.',
    '🇺🇸 미장 전용 · 2026-12-17 종가 기준': '🇺🇸 US only · close of {}{}{}', '🇺🇸 미장 전용 · 앞으로 1~2주 · 여러 잣대에 동시에 걸린 순': '🇺🇸 US only · next {}–{} weeks · ranked by how many yardsticks agree',
    '🇺🇸 미장 앞설 테마 TOP5 · 상승 주도': '🇺🇸 US leading themes TOP5 · uptrend leaders', '앞설 테마 보기 방식': 'Leading-theme view mode',
    '상승 주도': 'Uptrend leaders', '단기 반등': 'Short-term rebound', '과거 실적': 'Past record', '· 이 방식 1위 자리 · 2017-03-02~2026-11-19 (연구 집계)': '· #{} spot of this method · {}{}{}~{}{}{} (research tally)',
    '현재 관심종목 고정 유니버스 소급 분석': 'retroactive analysis on the current fixed watchlist', '현재 구성 종목 소급 분석': 'Retroactive analysis on current constituents',
    '— 구성종목 중 일봉 200일 이동평균선(MA200) 위에 있는 비율이 높은 테마부터. 과거 실적은 그 순위 자리에 올랐던 테마의 3·5·10거래일 뒤 종가가 올랐던 비율(종가 상승)과 그날 전체 테마 중앙값보다 더 오른 비율(상대 강도)이에요. 상승확률 모델은 아직 검증 전이라 넣지 않았어요.': '— themes with the highest share of constituents above the daily 200-day moving average (MA200) come first. Past record = how often themes in that rank spot closed higher {2}·{3}·{4} trading days later (close up) and how often they beat that day\'s median of all themes (relative strength). No rise-probability model yet — it has not been verified.',
    '— 오늘 종가에 샀다면 3·5·10거래일 안에 테마 평균 종가가 한 번이라도 +1% 넘을 확률(②순신고가 로지스틱 모델 · 학습 2017-02-22~2021-12-31 · 보정 2022-01-03~2023-12-29). 모델 예측확률과 과거 실적은 서로 다른 숫자예요.': "— if bought at today's close, the probability the theme's average close tops {3}% at least once within {0}·{1}·{2} trading days (②net-new-high logistic model · trained {4}{5}{6}~{7}{8}{9} · calibrated {10}{11}{12}~{13}{14}{15}). The model's predicted probability and the past record are different numbers.",
    '— 일봉 200일선 위 종목 비율 순(추세 순위 · 확률 아님). 단기 반등 순위는 테마 화면의 앞설 테마 카드에서 볼 수 있어요.': '— ranked by the share of stocks above the daily 200-day MA (trend ranking · not a probability). The short-term rebound ranking is on the leading-theme card in the Themes view.',
    '일봉 200일선 위 종목 비율이 높은 순(장기 추세가 강한 테마) · 같으면 기존 순위 점수 순 · 확률이 아니라 추세 순위예요.': 'Ranked by share of stocks above the daily 200-day MA (themes with strong long-term trends) · ties by the existing score · a trend ranking, not a probability.',
    '종가 상승': 'Close up', '상대 강도': 'Relative strength', '5거래일 뒤(일주일)와 10거래일 뒤(2주)': '{} trading days (a week) and {} trading days (two weeks) later',
    '상대 강도 = 같은 날 전체 테마의 가운데값보다 더 오른 비율 · 무작위로 5개를 골라도 약 45~48%예요(같은 기간 연구 집계 · 50%가 기준이 아님)': 'Relative strength = share of times it beat the median of all themes that day · picking {} at random still gives about {}–{}% (same-period research tally · 50% is not the baseline)',
    '최근 구간 2024-01-02~2026-11-19: 5거래일 종가 상승 59% · 상대 강도 54% · 평균 +2.44% · 720건': 'Recent period {}{}{}~{}{}{}: {}-day close up {}% · relative strength {}% · avg {}% · {} cases',
    '📒 실전(2026-11-20~) 19일 · 5거래일 종가 상승 37% · 상대 강도 47% (70건) · 원장 이전 구간 33일 · 5거래일 종가 상승 52% · 상대 강도 65% (165건)': '📒 Live ({}{}{}~) {} days · {}-day close up {}% · relative strength {}% ({} cases) · pre-ledger period {} days · {}-day close up {}% · relative strength {}% ({} cases)',
    '상승확률 — 검증된 모델이 없어 표시하지 않아요(추세 순위만).': 'Rise probability — not shown because there is no verified model (trend ranking only).',
    '📖 숫자 읽는 법 · 언제 사나 · 얼마나 맞았나 (펼치기)': '📖 How to read the numbers · when to buy · how accurate (expand)', '📖 두 방식 읽는 법 (펼치기)': '📖 How to read the two methods (expand)', '📖 상승 주도·반등 읽는 법 (펼치기)': '📖 How to read uptrend and rebound (expand)', '기술적 상승 주도': 'Uptrend leaders', '기술적 반등': 'Technical rebound',
    '숫자 읽는 법': 'How to read the numbers', '언제 사나 (스윙 관점)': 'When to buy (swing view)', '어떻게 고르나': 'How themes are picked', '얼마나 맞았나': 'How accurate',
    "— '한 달'은 그 테마 종목들이 최근 20거래일(약 한 달) 동안 평균 몇 % 움직였는지, '일주일'은 최근 5거래일이에요. '20일선 위 종목'은 테마 안에서 한 달 평균가보다 위에 있는 종목의 비율이고요. 즉": "— 'Month' is the average % move of the theme's stocks over the last {} trading days (about a month), and 'week' is the last {} trading days. '% above 20-day MA' is the share of the theme's stocks above their one-month average price. In short,",
    '한 달은 큰 흐름, 일주일은 지금 자리': 'the month is the big trend, the week is where it stands now',
    "예요 — 한 달은 +인데 일주일이 −면 '오르던 테마가 잠깐 쉬는 중'이라 스윙 진입 자리로 보고, 둘 다 +면 이미 달리는 중이니 쫓아가지 말고 눌릴 때를 기다려요.": " — if the month is + but the week is −, it's 'a rising theme taking a short break', so treat it as a swing entry spot; if both are +, it's already running, so don't chase — wait for a pullback.",
    '— 이 예측은': '— This prediction measures', '를 잰 거라 1~2주 들고 가는 스윙에 맞아요. 테마 이름을 눌러 종목을 보고, 그중': ', so it suits swings held {}–{} weeks. Tap a theme name to see its stocks, and among them pick',
    '오늘 카드 등급이 매수신호·매수관심인 종목': "only the stocks whose card grade today is Buy signal · Buy Watch",
    '만 고르세요. 테마가 1위여도 카드가 중립이면 아직 자리가 아니에요. 테마 순위 이탈만으로 매도 시점을 검증한 것은 아니에요.': '. Even if the theme is #1, a Neutral card means it is not the spot yet. Dropping out of the theme ranking has not been verified as a sell timing.',
    '— 네 가지 기준(요즘 잘 오르는 테마 · 최근 5일 많이 빠진 테마 · 최근 한 달 많이 빠진 테마 · 20일선 위 종목이 많은 테마)로 각각 상위 3개를 뽑고,': '— take the top {2} by each of four yardsticks (themes rising lately · themes that fell most in the last {0} days · themes that fell most in the last month · themes with many stocks above the 20-day MA), then',
    '여러 잣대에 동시에 걸린 테마': 'themes caught by several yardsticks at once', '를 위로 올려요. 정밀신호와 같은 방식이에요.': 'move to the top. Same approach as the Precision signal.',
    '— 2025-12-19 ~ 2026-09-09 · 180거래일 백테스트: TOP3 평균수익이 전체 테마 중앙값을 넘은 날은': '— {}{}{} ~ {}{}{} · {}-trading-day backtest: days when the TOP3 average return beat the median of all themes were',
    '5일 뒤 170일 중 93일(55%), 10일 뒤 165일 중 103일(62%)': '{}d later {2} of {1} days ({3}%), {4}d later {6} of {5} days ({7}%)',
    '이에요. 앞선 폭은 +1.44/+2.21%p · 전반 61/67% · 후반 48/58%. 70% 기준에는 미달해 참고용이에요. 현재 관심종목으로 과거를 계산해 성적이 부풀 수 있으며, 연속 날짜의 결과는 서로 겹쳐요. 📒': '. Lead margin {}/{}%p · first half {}/{}% · second half {}/{}%. Below the {}% bar, so reference only. The past was computed with the current watchlist, so results may be inflated, and results on consecutive days overlap. 📒',
    '최근 60거래일': 'Over the last {} trading days', '로 다시 세어 보면': ', recounted:', '전체 테마 중앙값보다 더 올랐어요(앞선 폭 평균 +1.01%p).': 'it beat the median of all themes (avg lead {}%p).',
    '🗂 이전 방식 TOP3 보기 (네 기준 중복 순 · 2026-11-19까지 쓰던 것)': '🗂 Previous TOP3 method (four-yardstick overlap · used until {1}{2}{3})',
    '상위 3개의 평균수익을 비교한 통계예요 · 과거 통계일 뿐 예언이 아니에요 · 점수·등급·순위에는 쓰지 않아요 · 투자 권유가 아닙니다': 'Statistics comparing the average return of the top {} · past statistics, not a prophecy · not used for scores, grades or ranks · not investment advice',
    '🔥': '🔥', '강한 테마': 'Strong themes', '약한 테마': 'Weak themes', '테마 흐름': 'Theme flow', '테마 25개': '{} themes', '상승 22개': 'Up {}', '하락 3개': 'Down {}', '보합·자료 없음 1개': 'Flat/no data {}', '전체 25개 테마 표로 보기': 'View all {} themes as a table', '보는 법': 'How to read',
    '면적은 당일 가격 변동 강도예요. 실제 자금 유입 비중이 아니에요.': 'Tile area shows how strongly prices moved that day. It is not the share of actual money inflow.',
    '테두리가 있는 칸은 변동이 아주 작아 이름이 보이는 최소 크기로 그렸어요.': 'Outlined tiles barely moved, so they are drawn at the smallest size that still fits the name.',
    '4칸 · ±0.52% 미만': '{} tiles · under ±{}%', '최소 크기 칸': 'minimum-size tile',
    '한 달(20거래일)': 'Month ({} trading days)',
    '· 일주일(5거래일)': '· Week ({} trading days)', '· 20일선 위 종목': '· Above 20-day MA', '20일선 위 종목': 'Above 20-day MA',
    '한 달(20거래일) +42.0% · 일주일(5거래일) +9.1% · 20일선 위 종목 100%': 'Month ({0} trading days) {1}% · Week ({2} trading days) {3}% · above {4}-day MA {5}%',
    '이 테마 종목 보기': "View this theme's stocks", '🗂 테마별 종목': '🗂 Stocks by theme', '🗂 관심종목 테마별': '🗂 Watchlist by theme',
    '구성 종목': 'Constituents', '구성 자료 없음': 'No constituent data', '계산 종목 수 · 데이터 신뢰도': 'Stocks computed · data reliability',
    '9종목 · 높음': '{} stocks · high', '4종목 · 보통': '{} stocks · medium', '3종목 · 낮음': '{} stocks · low', '2종목 · 낮음': '{} stocks · low',
    '보유 3종목 · 누르면 상세 카드로 이동': '{} holdings · tap to open the stock card',
    '3종목 · 누르면 상세보기': '{} stocks · tap for details', '테마 평균 = 미국 상장 · 레버리지 아닌 구성종목 동일가중. 데이터 신뢰도 = 계산 종목 5개↑ 높음 · 3~4개 보통 · 2개 낮음. 테마 분류는 지금 관심종목 기준이라 과거 성적이 부풀 수 있어요. 과거 통계일 뿐 예언이 아니에요 · 종목 점수·등급에는 쓰지 않아요 · 투자 권유가 아닙니다.': 'Theme average = US-listed, non-leveraged constituents, equal-weighted. Data reliability = {}+ stocks high · {}–{} medium · {} low. Themes are classified by the current watchlist, so past results may be inflated. Past statistics, not a prophecy · not used for stock scores or grades · not investment advice.',
    '— 2025-12-19 ~ 2026-09-09 · 180거래일 백테스트': '— {}{}{} ~ {}{}{} · {}-trading-day backtest',
    /* 52주 신고가·신저가 */
    '52주 신고가·신저가': '52-week new highs/lows', '52주 신고가·신저가 종목 수 — 터치하거나 커서를 올리면 날짜가 나와요': '52-week new highs/lows count — tap or hover to see the date',
    '4그룹 순신고가 비율': 'Net-new-high ratio, 4 groups', '순신고가 비율': 'Net-new-high ratio', '순신고가 강도 · 5일 변화': 'Net-new-high strength · 5-day change',
    '순신고가(5일 평균) 변화 3·5·10일 +0%p · +0%p · +0%p': 'Net new highs ({0}-day avg) change {1}·{2}·{3}d {4}%p · {5}%p · {6}%p', '순신고가 +0%p': 'Net new highs {}%p',
    '순신고가 -5%p · 200선 비율 같음(기존 점수 순)': 'Net new highs {}%p · same 200-MA share (by existing score)',
    '순신고가 비율 = (신고가 수 − 신저가 수) ÷ 분석 가능 종목 수 × 100 · 기준일 2026-12-16 · 각 그룹의': 'Net-new-high ratio = (new highs − new lows) ÷ analyzable stocks × {} · as of {}{}{} · counted with each group\'s',
    '구성 종목으로 센 값이에요(ETF 한 종목이 아님).': 'constituents (not a single ETF).', '으로 센 값이에요(ETF 한 종목이 아님).': ' (not a single ETF).',
    '— 과거에 편출·상장폐지된 종목은 없어 실제 과거 구성과 달라요. 나스닥은 나스닥100 기준. 경기방어 = S&P500 중 필수소비재·유틸리티 전체 + 헬스케어의 제약·건강보험·의약품 유통. 배당(SCHD 편입 종목)은 구성 종목 자료가 아직 없어 표시하지 않아요(ETF 한 종목으로 대신하지 않음). 겹치는 종목: 나스닥100∩S&P500 86 · 경기방어⊂S&P500 78.': '— stocks removed or delisted in the past are not included, so it differs from the actual past composition. Nasdaq = Nasdaq-{}. Defensives = all S&P{} consumer staples and utilities + healthcare pharma, health insurance and drug distribution. Dividend (SCHD holdings) is not shown yet because constituent data is missing (no single ETF used instead). Overlaps: Nasdaq-{}∩S&P{} {} · Defensives⊂S&P{} {}.',
    '📊 S&P500 · 나스닥100 · 경기방어 · 배당 — 한 그래프 비교': '📊 S&P{} · Nasdaq-{} · Defensives · Dividend — compared on one chart',
    '신고가': 'New high', '신저가': 'New low', '신고가 비율': 'New-high ratio', '신저가 비율': 'New-low ratio', '신저가 상태': 'New-low status', '오늘 신고가': 'New highs today',
    '· 신저가': '· new lows', '신고가 · $219.67': 'New high · ${}', '🟢 신저가 0개': '🟢 New lows {}', '🔻 신저가 늘어남': '🔻 New lows rising', '신저가 늘어남': 'new lows rising',
    '신저가 변화 없음(0%)': 'New lows unchanged ({}%)', '신고가 비율(빨강) · 신저가 비율(파랑)': 'New-high ratio (red) · new-low ratio (blue)',
    '🗂 테마별 신고가·신저가 그래프': '🗂 New highs/lows chart by theme', '신고가 0% · 신저가 0% · 순 +0%p': 'New highs {}% · new lows {}% · net {}%p', '· 순 +0%p': '· net {}%p',
    '오늘 신고가권 0 · 신저가권 0 / 분석 가능 4종목(구성 4) · 최근 5일 신고가 종목 수 0·0·0·0·0': 'Today near new high {} · near new low {} / {} analyzable (of {}) · new-high count last {} days {}·{}·{}·{}·{}',
    '오늘 신고가권 1 · 신저가권 0 / 분석 가능 6종목(구성 6) · 최근 5일 신고가 종목 수 0·0·0·0·1 — 소수 종목에만 집중': 'Today near new high {} · near new low {} / {} analyzable (of {}) · new-high count last {} days {}·{}·{}·{}·{} — concentrated in a few stocks',
    '5일 전·오늘 모두 신저가권 종목 비율 변화 없음': 'Share near new lows unchanged between {} days ago and today', '5일 전엔 신저가권 종목이 있었는데 오늘 0개': '{} days ago some stocks were near new lows; today {}',
    '신저가권 비율(5일 평균)이 5일 새 늘었어요': 'Share near new lows ({}-day avg) rose over {} days',
    '비율 = 그날 신고가권(52주 고가 1% 안)·신저가권 종목 수 ÷ 그날 분석 가능 종목 수(1년 미만 상장·레버리지 제외). 기준일 2026-12-17 ·': 'Ratio = stocks near a new high (within {1}% of the {0}-week high) or new low that day ÷ analyzable stocks that day (excluding listings under {2} year and leveraged). As of {3}{4}{5} ·',
    '이라 과거에 목록에서 빠진 종목은 없어요(생존 편향). 상태(확산·약화·혼조)는 설명용이고 예측력은 검증 전이에요.': ', so stocks dropped from the list in the past are not included (survivorship bias). The status (broadening · weakening · mixed) is descriptive; its predictive power is not yet verified.',
    '자료 부족(분석 가능 4종목 미만 — 비율·비교 제외)': 'Not enough data (fewer than {} analyzable — excluded from ratio/comparison)', '(자료 부족)': '(not enough data)',
    '🇰🇷 한국장 테마(미국과 따로 집계 · 위 카드는 미국만)': '🇰🇷 Korea themes (counted separately from the US · cards above are US only)',
    '왜?': 'Why?', '(1%) · 신저가': '({}%) · new lows', '(0%) / 조사 101개': '({}%) / {} checked',
    '신고가: 최근 5일 평균 0.2개 보다 많음 ↑ · 20일 평균 0.3개 보다 많음 ↑': 'New highs: above the {}-day avg of {} ↑ · above the {}-day avg of {} ↑',
    '신저가: 최근 5일 평균 2.0개 보다 적음 ↓ · 20일 평균 2.0개 보다 적음 ↓': 'New lows: below the {}-day avg of {} ↓ · below the {}-day avg of {} ↓',
    '💬 최근 2주 신저가 종목이 줄고 신고가가 늘어 관심종목 참여가 나아지고 있어요.': '💬 Over the last {} weeks, new lows fell and new highs rose — watchlist participation is improving.',
    '🟡 신고가·신저가 모두 적으면 — 시장 방향이 뚜렷하지 않으니 다른 신호와 함께 판단': '🟡 When both new highs and new lows are few — market direction is unclear, so judge together with other signals',
    '일반적인 해석 예시예요(매수·매도 지시 아님) · 관심종목 기준이라 NYSE 전체와 달라요.': 'A typical interpretation example (not a buy/sell instruction) · based on the watchlist, so it differs from the whole NYSE.',
    '내 관심종목(미국) 101개 기준': 'Based on my {} US watchlist stocks', '직전 거래일 대비 변화': 'Change vs the previous trading day', '봉 간격': 'Bar interval', '폭': 'Breadth',
    /* 실적·주의 안내·연구 후보 */
    '실적 이벤트 영향권 · 기술등급 보류': 'Earnings event window · technical grade on hold', '실제 기록': 'Live record', '실제 발생 사례': 'Actual occurrences',
    '실제 가격 · 최근 40일': 'Actual prices · last {} days', '📅 과거 발생 사례 보기': '📅 View past occurrences', '📅 일봉': '📅 Daily',
    '주의 안내 (변동성·고점)': 'Caution notice (volatility · tops)', '급등 + 거래량 폭증 · 변동성 주의': 'Surge + volume spike · volatility caution',
    '희귀 고점 주의': 'Rare top caution', '상승 깃발 돌파': 'Bull flag breakout', '상승 깃발 돌파 (상승 지속 연구 후보)': 'Bull flag breakout (continuation research candidate)',
    '변동성 주의·고점 주의·상승 깃발: 진입 뒤 60거래일 동안의 최저가·최고가를 매일 기록해 \'60일 안 −25% 하락\' 발생 여부를 연구와 같은 기준으로 봅니다. 60일을 못 채운 건은 판정하지 않고 \'측정 대기\', 가격 기록이 빠진 건은 \'측정 불가\'예요. 표본이 쌓일 때까지는 판단에 쓰지 마세요.': "Volatility caution · top caution · bull flag: we record the lowest and highest prices daily for {0} trading days after entry and check whether a '{2}% drop within {1} days' happened, using the same standard as the research. Cases under {3} days are not judged ('pending'); cases with missing prices are 'not measurable'. Don't use these for decisions until samples build up.",
    '크게 오른 뒤 며칠 옆으로 쉬다가(깃발) 다시 위로 뚫고 힘 있는 양봉으로 마감한 날이에요.': 'A day when, after a big rise and a few days resting sideways (the flag), price broke out upward again and closed with a strong bullish candle.',
    '연구 후보 — 매수 등급·점수에는 넣지 않았어요. 세부 검증은 맨 아래 \'상세 연구·검증 자료\'.': "Research candidate — not included in buy grades or scores. Detailed checks are in 'Detailed research & verification data' at the bottom.",
    '상세 연구·검증 자료': 'Detailed research & verification data', '희귀·연구 후보 규칙 11개': '{} rare / research-candidate rules', '그 밖의 후보(정해진 날 뒤 종가 방향):': 'Other candidates (close direction after set days):',
    '📈 새 데이터 추적 (연구 이후 실제 기록)': '📈 New-data tracking (live record after the research)', '신호가 그날 원장에 기록된 경우만 셉니다(2026-11-06부터). 진입 = 다음 날 시가.': 'Counts only signals recorded in the ledger that day (from {}{}{}). Entry = next-day open.',
    '신호 통계: 관심종목 10년 백테스트 2016-09-13~2026-11-04 · 갱신 2026-12-13 17:33 UTC · 진입은 신호 다음 날 시가. 관심종목을 지금 골랐으므로 과거 성적이 좋아 보일 수 있어요(생존 편향).': 'Signal stats: {}-year watchlist backtest {}{}{}~{}{}{} · updated {}{}{} {}:{} UTC · entry at the next-day open after the signal. The watchlist was chosen now, so past results may look better (survivorship bias).',
    '승률 = n거래일 뒤 종가가 +1% 넘게 오르면 승, −1% 넘게 내리면 패(±1% 제외) · 실적 영향권 제외. 이 조건을 처음 찾은 기간과 겹치는 자료라 완전한 독립 검증은 아니에요. 과거 성적이지 확정된 확률이 아니에요.': 'Win rate = win if the close n trading days later is up more than {}%, loss if down more than {}% (±{}% excluded) · earnings windows excluded. The data overlaps the period where this condition was found, so it is not a fully independent check. A past record, not a confirmed probability.',
    '최근 3년 매수신호 중 종목 RSI 35 이하였던 날: +3·+5일 승률': 'Buy signals in the last {} years when the stock RSI was ≤{}: {}·{}d win rate',
    '앞 반 73%·74% vs 61%·63% · 뒤 반 68%·66% vs 58%·60% — 두 기간 모두 나머지보다 높았어요.': 'first half {}%·{}% vs {}%·{}% · second half {}%·{}% vs {}%·{}% — higher than the rest in both periods.',
    '표본': 'Sample', '표본 수': 'Sample size', '표본·검증': 'Sample · verification', '과거 적중률': 'Past hit rate', '과거 평균 수익률': 'Past average return',
    '최근 평균 수익률': 'Recent average return', '평균 수익': 'Average return', '과거 평균': 'Past average',
    '고파동 캔들 · 상단 근처 상승 지속': 'High-volatility candle · continuation near the upper band', '장족십자 도지 · 상단 근처 상승 지속': 'Long-legged doji · continuation near the upper band',
    '페어 리버설 돌파': 'Pair reversal breakout', 'Root 타격 되돌림': 'Root-strike retracement', '반도체 5일 반등 매수': 'Semiconductor {}-day rebound buy',
    '엔비디아 10일 반등 매수': 'NVIDIA {}-day rebound buy', '산업재 과매도 반등': 'Industrials oversold rebound', '산업재 규칙': 'Industrials rule',
    '(NVDA) — RSI9 35 이하(오늘·전날) ∧ 볼밴(10일, 1.5σ) 밖 1일 이상 뒤 재진입 ∧ 양봉': '(NVDA) — RSI{0} ≤ {1} (today · yesterday) ∧ re-entry after {4}+ day(s) outside the Bollinger band ({2}d, {3}σ) ∧ bullish candle',
    "(^SOX·SOXX·SOXL(사이트는 SOXL)) — RSI7 25 이하(오늘·전날) ∧ 볼밴(30일, 1.5σ) 하단 밖 3일 이상 (연구의 '실적 전후 제외'는 대상이 ETF라 적용되지 않았음)": "(^SOX·SOXX·SOXL (site uses SOXL)) — RSI{0} ≤ {1} (today · yesterday) ∧ {4}+ days below the lower Bollinger band ({2}d, {3}σ) (the research's 'exclude around earnings' was not applied because the target is an ETF)",
    '(관심종목 전체) — 볼밴(20일, 2σ) 상단 근처(밴드 80~100% 위치, 상단 안) · RSI14 50~70 · 고파동(위·아래 꼬리 각 30%↑, 몸통 10~30%, 하루 진폭이 14일 평균의 1.3배↑)': '(whole watchlist) — near the upper Bollinger band ({0}d, {1}σ) ({2}–{3}% of the band, inside the top) · RSI{4} {5}–{6} · high-volatility candle (upper and lower wicks each {7}%↑, body {8}–{9}%, daily range ≥{11}x the {10}-day average)',
    '(관심종목 전체) — 볼밴(20일, 2σ) 상단 근처(밴드 80~100% 위치, 상단 안) · RSI14 50~70 · 장족십자 도지(위·아래 꼬리 각 30%↑, 몸통 10%↓, 하루 진폭이 14일 평균의 1.3배↑)': '(whole watchlist) — near the upper Bollinger band ({0}d, {1}σ) ({2}–{3}% of the band, inside the top) · RSI{4} {5}–{6} · long-legged doji (upper and lower wicks each {7}%↑, body {8}%↓, daily range ≥{10}x the {9}-day average)',
    "(관심종목 전체) — 최근 60봉 스윙고점 3개로 그은 하락 추세선과 40봉 수평 넥라인(2번 이상 반응)을 같은 날 또는 1봉 차로 함께 위로 넘은 날(외부 매매법 '페어 리버설'의 일봉 근사)": "(whole watchlist) — a day when price broke above both a downtrend line drawn through {1} swing highs of the last {0} bars and a {2}-bar horizontal neckline ({3}+ touches), on the same day or within {4} bar (a daily approximation of the outside 'pair reversal' method)",
    "(관심종목 81개 3년) — 20봉 저점을 장중에 깼다가 그 위로 마감(스윕) → 3봉 안에 ATR 이상 큰 양봉이 직전 고가를 넘음(변위) → 5봉 안에 그 양봉 구간으로 되돌아와 중간 위 마감(되돌림 확인)한 날(외부 매매법 'Root 타격'의 일봉 근사)": "({} watchlist stocks, {} years) — broke the {}-bar low intraday and closed back above it (sweep) → within {} bars a big bullish candle of ATR+ size cleared the prior high (displacement) → within {} bars price came back into that candle and closed above its middle (retracement confirmed) (a daily approximation of the outside 'Root strike' method)",
    '깃대 10봉 +15%↑ → 5~15봉 깃발(깃대 고가 +1% 안 · 상승분 절반 넘게 안 밀림) → 깃발 최고가 첫 돌파 · RSI<70 · 볼밴 상단 밖 아님 · 몸통 50%↑ 양봉. 관심종목 89개 10년 · 다음 날 시가 · 3/5/10/20일 50/55/61/58% (평소 53/54/55/57) · 10일 앞 63%·뒤 59%·최근 20% 64% · 10일 평균 +5.0%': 'pole {} bars {}%↑ → {}–{}-bar flag (within {}% of the pole high · gives back less than half the gain) → first break of the flag high · RSI<{} · not above the upper Bollinger band · bullish body {}%↑. {} watchlist stocks, {} years · next-day open · {}/{}/{}/{}d {}/{}/{}/{}% (usual {}/{}/{}/{}) · {}d first half {}% · second half {}% · latest {}% {}% · {}d avg {}%',
    '1년(250봉) 최저가 대비 +100%↑ ∧ 오늘 포함 5일 안 거래량이 직전 20일 평균 3배↑ · 일반 주식(레버리지 제외). −25% 하락 10/20/60일 11/19/40% (급등 평소 8/16/34%) · 앞 34%(286)·뒤 44%(395) vs 평소 23·40% · 계속 상승 20/60일 30/30%': '{2}%↑ from the {0}-year ({1}-bar) low ∧ volume within {3} days incl. today ≥{5}x the prior {4}-day average · ordinary stocks (no leverage). {6}% drop at {7}/{8}/{9}d {10}/{11}/{12}% (surge usual {13}/{14}/{15}%) · first half {16}% ({17}) · second half {18}% ({19}) vs usual {20}·{21}% · kept rising {22}/{23}d {24}/{25}%',
    '+200%↑ 구간 · 거래량 3배는 추가 위험 없음(45% vs 45%) — 위험은 급등 폭 자체': '{}%↑ zone · {}x volume adds no extra risk ({}% vs {}%) — the risk is the size of the surge itself',
    '5일 누적 거래량비': '{}-day cum. volume ratio', '5일 누적 거래량비 = 최근 5거래일 거래량 합 ÷ (그 5일을 뺀 앞 20일 일평균 × 5) · 표시 전용(판정에 안 씀) · 고점 연구 진행 중': '{0}-day cumulative volume ratio = sum of volume over the last {1} trading days ÷ (daily avg of the prior {3} days excluding those {2} × {4}) · display only (not used in judgments) · top research in progress',
    '5일선 위 2.5%에서 거래량 0.3배로 횡보': '{1}% above the {0}-day MA, sideways on {2}x volume', '거래량비': 'Volume ratio', '20일선 이격 +25%': '{0}-day MA gap {1}%', '20일선 +25% 이격': '{1}% above the {0}-day MA', '200일선 위': 'Above the 200-day MA', '200일선(일봉 MA200) 위': 'Above the 200-day MA (daily MA200)',
    '20일선 돌파(60일선 상승 중)': 'Break above 20-day MA (60-day MA rising)', '5일선 안착 2일': 'Held above the {0}-day MA for {1} days', '5·20일선 골든크로스': '{}/{}-day MA golden cross',
    '포물선 뒤 20일선 첫 이탈': 'First break below 20-day MA after a parabolic run', '거래량 동반 20일 고점 돌파': '{}-day high breakout with volume',
    '과매도 뒤 5일선 안착(2일)': 'Held above {0}-day MA after oversold ({1} days)', '과매도 뒤 RSI 상승 다이버전스': 'Bullish RSI divergence after oversold',
    '과매도 뒤 볼밴 하단 재진입': 'Back inside the lower Bollinger band after oversold', '과매도 뒤 샛별형(상승반전)': 'Morning star (bullish reversal) after oversold',
    '과매도 뒤 스토캐스틱 K≤20 골든': 'Stochastic K≤{} golden cross after oversold', '· 🕯 과매도 뒤 스토캐스틱 K≤20 골든, 과매도 뒤 RSI 상승 다이버전스': '· 🕯 stochastic K≤{} golden cross after oversold, bullish RSI divergence after oversold',
    '고점 RSI 하락 다이버전스': 'Bearish RSI divergence at a top', '고점에서 큰 음봉': 'Big bearish candle at a top', '볼밴 상단 첫 이탈': 'First move outside the upper Bollinger band',
    '볼밴 하단 재진입': 'Back inside the lower Bollinger band', '상단 밖에서 윗꼬리·음봉 전환': 'Upper wick / turn bearish outside the upper band',
    '스토캐스틱 K≤20 골든': 'Stochastic K≤{} golden cross', '🔵 살 만함 · 저점 반등 · 스토캐스틱 K≤20 골든': '🔵 Worth buying · bottom rebound · stochastic K≤{} golden cross',
    '🔵 정밀': '🔵 Precision', '🔄 반등': '🔄 Rebound', '📈 추세': '📈 Trend', '⚡ 거래량': '⚡ Volume', '⚡ 거래량 1.5배': '⚡ Volume {}x', '거래량 1.5배': 'Volume {}x',
    '고파동': 'High-volatility candle', '관통형': 'Piercing line', '교수형': 'Hanging man', '먹구름형': 'Dark cloud cover',
    '샛별 형성': 'Morning-star setup', '샛별 형성 · 교수형 · 윗꼬리': 'Morning-star setup · hanging man · upper wick', '샛별형(상승)': 'Morning star (bullish)',
    '석별형': 'Evening star', '음봉 · 장대양봉 뒤 음봉': 'Bearish candle · bearish after a long bullish candle', '장대양봉 뒤 음봉': 'Bearish after a long bullish candle',
    '급등 + 거래량 폭증 · 변동성 주의 — 기록 31건 · 60일 안 −25% 하락': 'Surge + volume spike · volatility caution — {0} recorded · {2}% drop within {1}d',
    '🟡 소표본 연구 후보 · 레버리지 ETF 그룹 전체 통계(이 종목만의 승률 아님) · 3일 상승 76% · 평소 53% (25건·최근 2년)': '🟡 Small-sample research candidate · stats for the whole leveraged-ETF group (not this stock\'s own win rate) · {}d up {}% · usual {}% ({} cases · last {} years)',
    '이 종목 테마는 10년 실측이 없어요': "This stock's theme has no 10-year measurement", '이 종목의 최근 일봉 데이터가 다음 갱신부터 들어와요.': "This stock's recent daily data arrives from the next update.",
    '마지막 정상 신호 보기': 'View the last normal signal', '신호가 강하게 겹친 종목 설명': 'About stocks where signals strongly overlap', '오늘 신호가 강하게 겹친 종목': "Today's stocks with strongly overlapping signals",
    '🚦 오늘의 신호': "🚦 Today's signals", '황금신호': 'Golden signal', '일봉 매수신호 · 캔들패턴 · 그날 장중 5분 ▲ 겹침(미장은 나스닥 💡 또는 종목 💡 · 국장은 장중 조건 없이) · 1종목': 'Daily Buy signal · candle pattern · that day\'s intraday {0}-min ▲ overlap (US: Nasdaq 💡 or stock 💡 · Korea: no intraday condition) · {1} stock',
    '일봉 종가 기준 · 매수신호와 캔들패턴 (교집합은 맨 아래 🏆 황금신호) · 종목을 누르면 자세히': 'Daily close basis · Buy signal and candle patterns (the overlap is the 🏆 Golden signal at the bottom) · tap a stock for details',
    '🇰🇷 국장은 일봉 등급 ∩ (캔들 또는 볼밴 하단 %B≤10)으로 황금(3년 백테스트 3일 82%) · 장중 참고: 장중 자료를 못 받았어요 (중계 서버에 연결하지 못했어요)': '🇰🇷 Korea: golden = daily grade ∩ (candle or lower Bollinger %B≤{}) ({}-year backtest, {}d {}%) · intraday reference: intraday data not received (could not connect to the relay server)',
    '고파동 캔들': 'High-volatility candle', '장족십자 도지': 'Long-legged doji',
    '전체 신호 보기 (21종목)': 'View all signals ({} stocks)', '신호일 12-18': 'Signal day {}{}',
    '📷 내 캔들 스크린샷과 비교': '📷 Compare with my candle screenshot', '증권사 5분봉 차트 캡처 이미지': 'Broker 5-min chart screenshot', '캡처 종목 티커': 'Ticker in the screenshot',
    '캡처한 시각(선택)': 'Time of capture (optional)', '올린 그림은 이 화면에만 잠깐 보이고 저장되지 않아요.': 'Uploaded images are shown only briefly on this screen and are not saved.',
    '예: 053800.KQ': 'e.g. {}.KQ', '개별 종목 (예: NVDA)': 'Single stock (e.g. NVDA)', '개별 종목 검색': 'Search a stock', '개별 종목 조회': 'Look up a stock',
    '12/17 · 한국 12/18 종가 기준': '{}/{} · Korea {}/{} close', '해제: 미국 2026-12-21장부터 · 2026-12-21 23:30 KST 개장': 'Lifted: US from the {}{}{} session · opens {}{}{} {}:{} KST',
    '나스닥100 모의점검 장바구니': 'Nasdaq-{} mock-check cart', '모의점검 장바구니': 'Mock-check cart',
    '호라이즌 로보틱스 ▲ 5.16% 중립(참고) · 화홍반도체 ▼ 0.48% 중립(참고) · SMIC(중신궈지) ▲ 0.24% 중립(참고) · 센스타임 ▼ 1.00% 중립(참고)': null,
    /* 신호 설명(RARE_FACTS·SB_COND)·캔들 통계 */
    '위아래로 크게 흔들렸지만 밴드 위쪽에서 버틴 모양이에요. 흔히 \'고점 신호\'로 알려졌지만, 우리 10년 검증에서는 RSI가 과열(70) 전일 때 오히려 10일 뒤 더 오른 경우가 많았어요. 시험 기간 표본이 24건뿐이라 확정은 아니에요.': 'A big swing both ways that still held in the upper part of the band. It\'s often called a \'top signal\', but in our {}-year test, when RSI was still below overbought ({}), the price was more often higher {} days later. The test period has only {} cases, so this isn\'t settled.',
    '저점을 한 번 깨고 바로 되돌아온 뒤, 힘 있게 반등하고 다시 눌림을 확인한 자리예요. 3년 103건에서 10일 뒤 오른 비율이 70%(평소 57%)였지만 일봉으로 근사한 것이고, 매수 등급에는 넣지 않았어요.': 'It broke the low once, came right back, bounced strongly and then confirmed a pullback. Over {0} years ({1} cases), {3}% were higher {2} days later (usual {4}%), but this is a daily-bar approximation and isn\'t part of the buy grade.',
    '내려오던 추세선과 옆으로 막던 넥라인을 한꺼번에 뚫은 자리예요. 10년 동안 10일 뒤 오른 비율이 68%(223건, 평소 56%)로 앞·뒤 기간 모두 비슷했지만, 평균 수익은 +1.1%로 평소(+1.3%)보다 크지 않았어요. 매수 등급에는 넣지 않았어요.': 'It broke a falling trendline and a flat neckline at once. Over {0} years, {2}% were higher {1} days later ({3} cases, usual {4}%), similar in both halves of the period, but the average return of {5}% was no bigger than usual ({6}%). It isn\'t part of the buy grade.',
    '(상승 지속 연구 후보)': '(uptrend-continuation research candidate)',
    '크게 오른 종목이 거래량 폭증 뒤 볼밴 위에서 내려오고 전날 저가까지 깬 날이에요.': 'A big gainer, after a volume spike, fell back from above the Bollinger band and broke the previous day\'s low.',
    '60일 안 큰 하락 27%(3건)': '{1}% had a big drop within {0}d ({2} cases)',
    '11건(희귀)': '{} cases (rare)',
    '🟠 희귀 후보': '🟠 Rare candidate',
    '과열 맥락(최근 10일 RSI≥70 · 52주 고가 5% 안 · 60일 급등 ≥ max(30%, 진폭 8배)) ∧ 직전 5일 거래량 20일 평균 3배↑ ∧ 볼밴 상단 밖→안 ∧ 종가<전일 저가. 큰 하락 = max(20%, 진폭 8배) — 11건 중 3건. 10/20/60일 뒤 종가 하락 82/64/55% · −25% 폭락 0/0/27% · 평균 −3.9/−2.2/−1.3%. 2중(거래량3배+볼밴 복귀)만으로는 과열 맥락 안 78건 60일 −25% 17%(과열 평소 21%) — 3중일 때만 다름 · 확정 경고 아님': 'Overheated context (RSI≥{1} within the last {0} days · within {3}% of the {2}-week high · {4}-day surge ≥ max({5}%, {6}x range)) ∧ volume in the prior {7} days ≥{9}x the {8}-day average ∧ back inside from above the upper Bollinger band ∧ close < previous low. Big drop = max({10}%, {11}x range) — {13} of {12} cases. Close lower {14}/{15}/{16}d later {17}/{18}/{19}% · {20}% crash {21}/{22}/{23}% · avg {24}/{25}/{26}%. The {27}-part combo alone ({28}x volume + back inside the band) within the overheated context: {29} cases, {31}% drop within {30}d {32}% (overheated usual {33}%) — differs only with all {34} · not a confirmed warning',
    '1년 저점보다 3배 넘게 오른 종목에 거래량이 몰렸어요. 이 정도 급등이면 거래량과 상관없이 위아래로 크게 출렁인 경우가 많았어요 — 매도 신호는 아니에요.': 'Volume piled into a stock that is more than {1}x its {0}-year low. Surges this large often swung hard both ways regardless of volume — it is not a sell signal.',
    '위아래 꼬리가 긴 큰 흔들림이 밴드 위쪽에서 나온 모양이에요. 과열(RSI 70) 전이면 과거엔 계속 오른 경우가 많았지만, 시험 기간에는 학습 때보다 약해졌어요(76%→65%). 최악 −37.6%까지 빠진 사례도 있어요.': 'A big swing with long wicks on both ends, in the upper part of the band. Before overbought (RSI {}), it often kept rising in the past, but it weakened in the test period versus training ({}%→{}%). One case fell as far as {}%.',
    '최근 20거래일 안에 과매도(RSI14 30 이하 · 볼밴 하단 밖 · 60일 최고 종가 대비 −15% 이하)가 있었고, 오늘 반등 모양이 나온 경우.': 'Oversold within the last {0} trading days (RSI{1} ≤{2} · below the lower Bollinger band · {4}% or more below the {3}-day closing high), and a rebound pattern appeared today.',
    '저가가 볼밴 하단 근처(1% 안) · 아랫꼬리 60% 이상 · 몸통 30% 이하 · RSI14 40 이하.': 'Low near the lower Bollinger band (within {}%) · lower wick ≥{}% · body ≤{}% · RSI{} ≤{}.',
    '저가가 최근 120일(직전 5일 제외) 최저가의 −3%~+2% 안에서 양봉으로 반등 · 아랫꼬리 30% 이상.': 'Bullish rebound with the low within {2}%~{3}% of the {0}-day low (excluding the last {1} days) · lower wick ≥{4}%.',
    '과매도 맥락이 아닌 상태에서 이동평균선·고점 돌파.': 'Breakout above a moving average or a high outside an oversold context.',
    '종가가 직전 20일 최고 종가를 처음 넘고 거래량이 20일 평균의 1.5배 이상.': 'Close tops the prior {0}-day closing high for the first time on volume ≥{2}x the {1}-day average.',
    '20일선 > 60일선(60일선 상승 중), 최근 5일 안에 20일선 근처(2% 안)까지 눌렸다가 오늘 5일선 위로 첫 회복.': '{0}-day MA > {1}-day MA ({2}-day MA rising); pulled back near the {4}-day MA (within {5}%) in the last {3} days, then first recovery above the {6}-day MA today.',
    '볼린저(20일, 2σ) 상단 밖 구간에서 그 모양이 처음 나온 날.': 'The first day the pattern appears while above the upper Bollinger band ({}d, {}σ).',
    '직전 5일 안 거래량 3배 이상, 그 뒤 5일 수익률 +1% 미만, RSI 60 이상, 20일선 상승 중.': 'Volume ≥{1}x within the prior {0} days, then a {2}-day return below {3}%, RSI ≥{4}, {5}-day MA rising.',
    '60일 고점권(97% 안)에서 큰 양봉 → 작은 별 → 큰 양봉 몸통 절반 아래로 마감한 음봉(석별형).': 'Near the {0}-day high (≥{1}% of it): big bullish candle → small star → bearish candle closing below the middle of the big candle\'s body (evening star).',
    '최근 5일 RSI 70 이상 또는 60일 고점권에서, 몸통 60% 이상·변동폭이 평소(ATR)의 1.5배 넘는 장대음봉.': 'After RSI ≥{1} within the last {0} days or near the {2}-day high: a long bearish candle with body ≥{3}% and a range over {4}x normal (ATR).',
    '종가가 직전 20일 최저가 아래로 처음 내려가고 거래량이 20일 평균의 1.5배 이상.': 'Close drops below the prior {0}-day low for the first time on volume ≥{2}x the {1}-day average.',
    '종가는 직전 20일 최고인데 RSI는 직전 20일 최고(70 이상)보다 3 넘게 낮음.': 'Close at a {0}-day high while RSI is more than {3} below its prior {1}-day high (≥{2}).',
    '종가가 60일선 아래로 처음 내려가고 20일선이 5일 전보다 낮음.': 'Close drops below the {0}-day MA for the first time and the {1}-day MA is lower than {2} days ago.',
    '기준 45%·-0.2%': 'Baseline {}%·{}%',
    '조건 없음': 'No condition',
    '전일 종가 기준': 'Based on the previous close',
    /* 2026-12-19 최신 자료에서 새로 보인 문구 */
    '⚠ 오늘의 이벤트': '⚠ Today\'s event',
    '오늘의 이벤트': 'Today\'s event',
    '과거 10일 뒤 상승 70% (103건 · 평소 57%)': 'Past: up {1}% after {0} days ({2} cases · usual {3}%)',
    '과거 10일 뒤 상승 70%(103건 · 평소 57%)': 'Past: up {1}% after {0} days ({2} cases · usual {3}%)',
    '평소 상승 52~57% → 이 신호 70%': 'Usual rise {}–{}% → this signal {}%',
    '평소 상승 57% → 이 신호 70%': 'Usual rise {}% → this signal {}%',
    '평소 적중 50% → 이 신호 58%': 'Usual hit rate {}% → this signal {}%',
    '평소 하락 46% → 이 신호 49%': 'Usual fall {}% → this signal {}%',
    '신저가 감소': 'Fewer new lows',
    '🟢 신저가 감소': '🟢 Fewer new lows',
    '신저가 5%p↑ 감소': 'New lows down {}%p+',
    '신저가 0개': '{} new lows',
    '독립 검증 23건 · 신호일 종가 진입 기준(체결 보장 아님) 5일 안 +1% 도달 70%(16승 7패) · 기존 TOP3 65% · 도달 전 낙폭 깊음 · 최근 3년 2건 — 표본 부족': 'Independent test: {0} cases · entry at the signal-day close (fill not guaranteed) · reached {2}% within {1} days {3}% ({4}W {5}L) · previous TOP{6} {7}% · deep drawdown before reaching it · last {8} years {9} cases — too few samples',
    '독립 검증 23건 · 신호일 종가 진입 기준(체결 보장 아님) 5일 안 +1% 도달 70%(16승 7패) · 기존 TOP3 65% · 도달 전 낙폭 깊음 · 최근 3년 2건 — 표본 부족. 순위·매수 판단에는 쓰지 않아요.': 'Independent test: {0} cases · entry at the signal-day close (fill not guaranteed) · reached {2}% within {1} days {3}% ({4}W {5}L) · previous TOP{6} {7}% · deep drawdown before reaching it · last {8} years {9} cases — too few samples. Not used for ranking or buy decisions.',
    '최근 5일 평균 0.2개 와 비슷': 'about the same as the {}-day average of {}',
    '최근 5일 평균 0.2개 보다 많음 ↑': 'above the {}-day average of {} ↑',
    '최근 5일 평균 0.2개 보다 적음 ↓': 'below the {}-day average of {} ↓',
    '20일 평균 0.3개 와 비슷': 'about the same as the {}-day average of {}',
    '20일 평균 0.3개 보다 많음 ↑': 'above the {}-day average of {} ↑',
    '20일 평균 0.3개 보다 적음 ↓': 'below the {}-day average of {} ↓',
    '오늘 52주 신고가·신저가를 기록한 관심종목이 없어요.': 'No watchlist stock set a {}-week high or low today.',
    '최근 2주 신고가·신저가 수에 뚜렷한 변화가 없어요.': 'No clear change in the number of new highs/lows over the last {} weeks.',
    '💬 최근 2주 신고가·신저가 수에 뚜렷한 변화가 없어요.': '💬 No clear change in the number of new highs/lows over the last {} weeks.',
    '들고 가기': 'Hold',
    '대량 거래량(1.8배) 동반 음봉': 'Bearish candle on heavy volume ({}x)',
    '거래량 1.8배 동반 -0.7% 급락': '{1}% plunge on {0}x volume',
    '🫗 매도 소진 -1.22': '🫗 Selling exhaustion {}'
  };

  /* ── 조각 문구(통째 사전에 없을 때 문장 안에서 바꿔 끼운다) ── */
  var P = {
    /* 국장 단타 교집합 연구 신호 — 조건 이름·풀이(2026-12-23) */
    "거래량 1.2배": "1.2x volume",
    "거래량 1.5배": "1.5x volume",
    "거래량 2배": "2x volume",
    "거래량 3배": "3x volume",
    "거래대금 급가속": "turnover surge",
    "1시간 고점 돌파": "1-hour high breakout",
    "VWAP 위 상승": "rising above VWAP",
    "5분 골든크로스": "5-min golden cross",
    "VWAP 아래 골든크로스": "golden cross below VWAP",
    "RSI 상승 다이버전스": "bullish RSI divergence",
    "MACD 3봉 개선": "MACD improving 3 bars",
    "저점 상승": "higher lows",
    "볼린저 확장": "Bollinger expansion",
    "상승장악형": "bullish engulfing",
    "반등 캔들": "reversal candle",
    "테마 강세": "theme strength",
    "눌림 뒤 양봉": "up candle after a pullback",
    "15분 지지": "15-min support",
    "15분 고점 돌파": "15-min high breakout",
    "30분 상승 추세": "30-min uptrend",
    "30분 하락 추세 아님": "no 30-min downtrend",
    "지정가 눌림 매수": "limit buy on a pullback",
    "횡보 후 재돌파": "re-breakout after a range",
    "첫 별표 + 직전 고가 돌파": "first star + prior-high breakout",
    "VWAP 아래 선반등": "early rebound below VWAP",
    "20분 지연 화면 기준": "20-min delayed screen",
    "캡처 후 5분 이내 진입 기준": "entry within 5 min of the capture",
    "독립 검증": "independent test",
    "표본이 적어 방향만 참고": "small sample, direction only",
    "통계 검증 미통과": "not statistically validated",
    "통계 검증": "Statistical check:",
    "5분봉 거래량 ≥ 직전 20봉 평균의 1.2배": "5-min volume ≥ 1.2x the prior 20-bar average",
    "5분봉 거래량 ≥ 직전 20봉 평균의 1.5배": "5-min volume ≥ 1.5x the prior 20-bar average",
    "5분봉 거래량 ≥ 직전 20봉 평균의 2배": "5-min volume ≥ 2x the prior 20-bar average",
    "5분봉 거래량 ≥ 직전 20봉 평균의 3배": "5-min volume ≥ 3x the prior 20-bar average",
    "최근 5분 거래대금 ≥ 그 직전 5분의 1.5배 ∧ 같은 시각 20거래일 평균 이상": "last 5-min turnover ≥ 1.5x the previous 5 min ∧ ≥ its 20-day same-time average",
    "종가 > 직전 12봉 최고가": "close > prior 12-bar high",
    "종가 > VWAP ∧ 종가 > 직전 종가 ∧ EMA9 상승": "close > VWAP ∧ close > prior close ∧ EMA9 rising",
    "EMA9가 EMA20을 아래→위로 넘은 봉": "bar where EMA9 crosses above EMA20",
    "골든크로스 봉 ∧ 두 선 모두 VWAP 아래": "golden-cross bar ∧ both lines below VWAP",
    "가격 저점은 낮아졌는데 RSI14 저점은 3 넘게 높아짐 ∧ RSI 상승 중": "lower price low but RSI14 low more than 3 higher ∧ RSI rising",
    "MACD(12·26·9) 막대가 3봉 연속 커짐": "MACD (12·26·9) histogram grows 3 bars in a row",
    "최근 6봉 최저 > 그 앞 12봉 최저": "last 6-bar low > the 12-bar low before it",
    "볼린저(20·2) 폭이 좁아졌다가 1.3배 이상 벌어짐 ∧ 종가 > 중심선": "Bollinger (20·2) width widens 1.3x or more after a squeeze ∧ close > midline",
    "앞 음봉을 덮는 양봉": "up candle engulfing the prior down candle",
    "상승장악형·망치형·샛별형 중 하나": "bullish engulfing, hammer or morning star",
    "같은 업종 동료 평균 당일 수익률 − 지수 ETF ≥ 1.0%p": "sector peers' average day return − index ETF ≥ 1.0%p",
    "당일 고가에서 0.5~2.5 ATR 내려온 양봉 ∧ 종가·EMA9 > EMA20": "up candle 0.5–2.5 ATR below the day high ∧ close and EMA9 > EMA20",
    "15분봉이 VWAP·EMA20 근처에서 지지 확인": "15-min bar holds support near VWAP/EMA20",
    "오늘 앞선 15분봉 고가 위에서 마감": "closes above today's earlier 15-min highs",
    "30분봉 추세가 위": "30-min trend is up",
    "30분봉 추세가 아래가 아님": "30-min trend is not down",
    '아래에서 사려는 힘이 들어왔다는 상승 쪽 신호': 'a bullish sign that buyers stepped in from below',
    '매수세가 넘어온 상승 신호': 'a bullish sign that buyers took over',
    '효과 미미': 'negligible effect',
    '교수형 포함': 'incl. hanging man',
    '양꼬리': 'both wicks',
    '큰 양봉 다음 날 별': 'star after a big bullish candle',
    '장대양봉 다음 날 음봉': 'bearish candle after a long bullish candle',
    '종목 모아보기': 'stocks', '실제 일봉': 'actual daily candles', '종목 카드': 'stock card', '신고가·신저가 비율': 'new-high/new-low ratio', '(크게)': '(large)',
    '중립(참고)': 'Neutral (ref.)', '매수신호(참고)': 'Buy signal (ref.)', '매수관심(참고)': 'Buy Watch (ref.)',
    '갭상승': 'Gap-up', '갭하락': 'Gap-down', '아랫꼬리': 'lower-wick', '윗꼬리': 'upper-wick', '민머리': 'shaven-head', '민바닥': 'shaven-bottom',
    '민양봉': 'bullish marubozu', '민음봉': 'bearish marubozu', '장대양봉': 'long bullish candle', '장대음봉': 'long bearish candle', '중양봉': 'medium bullish candle',
    '중음봉': 'medium bearish candle', '단양봉': 'short bullish candle', '단음봉': 'short bearish candle', '양봉': 'bullish candle', '음봉': 'bearish candle',
    '팽이': 'spinning top', '도지': 'doji', '역망치형': 'inverted hammer', '망치형': 'hammer', '유성형': 'shooting star', '상승잉태형': 'bullish harami',
    '하락잉태형': 'bearish harami', '상승장악형': 'bullish engulfing', '하락장악형': 'bearish engulfing', '샛별형': 'morning star', '적삼병': 'three white soldiers',
    '흑삼병': 'three black crows', '장족십자': 'long-legged', '십자형': 'cross',
    '반등 신호': 'Rebound signal', '추세전환·상승 지속': 'Trend reversal · continuation', '단기과열·일부익절': 'Short-term overheating · partial profit',
    '하락추세·고점 위험': 'Downtrend · top risk', '반등 신호 발생': 'Rebound signal triggered', '추세 전환·상승 신호': 'Trend reversal · up signal', '단기 과열': 'Short-term overheating',
    '고점·하락 위험': 'Top · downside risk', '주의 안내': 'Caution notice',
    '과매도 뒤 상승장악형': 'Bullish engulfing after oversold', '볼밴 하단 망치형': 'Hammer at the lower Bollinger band', '과매도 뒤 거래량 실린 양봉': 'High-volume bullish candle after oversold',
    '120일 지지선 반등': 'Rebound off the 120-day support', '과매도 뒤 5·20일선 골든크로스': '5/20-day MA golden cross after oversold', '20·60일선 골든크로스': '20/60-day MA golden cross',
    '눌림목 뒤 추세 재개': 'Trend resumes after a pullback', 'RSI 70 과열 + 볼밴 상단 밖': 'RSI 70 overheated + above the upper Bollinger band', '볼밴 상단 과도 이탈': 'Far above the upper Bollinger band',
    '거래량 급증 뒤 상승 둔화': 'Rise slows after a volume spike', '주택: 상단 밖 + 거래량 1.5배': 'Housing: above the upper band + 1.5x volume', '양자: 상단 밖 + 음봉·윗꼬리·교수형·별': 'Quantum: above the upper band + bearish · upper wick · hanging man · star',
    '200일선 이격 +80%': '+80% above the 200-day MA', '고점 석별형(하락반전)': 'Evening star at a top (bearish reversal)', '고점 장대음봉': 'Long bearish candle at a top',
    '거래량 동반 지지선 붕괴': 'Support break with volume', '60일선 하향 이탈(20일선 하락 중)': 'Break below 60-day MA (20-day MA falling)', '블로우오프 대량 음봉': 'Blow-off high-volume bearish candle',
    '반도체: 볼밴 상단 밖 십자형': 'Semis: cross above the upper Bollinger band', 'SK하이닉스: 고가 돌파 + 긴 윗꼬리': 'SK hynix: breaks the high + long upper wick',
    '양자: 볼밴 위 체류 뒤 첫 재진입(VXN≥25)': 'Quantum: first re-entry after staying above the band (VXN≥25)', '반도체 과매도 반등': 'Semiconductor oversold rebound',
    '주택 과매도 반등': 'Housing oversold rebound', '양자 과매도 반등': 'Quantum oversold rebound', '엔비디아 과매도 반등': 'NVIDIA oversold rebound', '테슬라 과매도 반등': 'Tesla oversold rebound',
    '어플라이드 과매도 반등': 'Applied oversold rebound', '상단 밖 + 거래량 1.5배': 'above the upper band + 1.5x volume', '상단 밖 + 음봉·윗꼬리·교수형·별': 'above the upper band + bearish · upper wick · hanging man · star',
    '200일선 +80% 이격': '+80% above the 200-day MA', '5·20 골든크로스': '5/20 golden cross', '반도체 규칙': 'Semiconductor rule', '주택 규칙': 'Housing rule', '양자 규칙': 'Quantum rule',
    '엔비디아 규칙': 'NVIDIA rule', '테슬라 규칙': 'Tesla rule', '어플라이드 규칙': 'Applied rule', '상단 밖 십자형': 'cross above the upper band', '고가 돌파 긴 윗꼬리': 'breaks the high, long upper wick',
    '체류 뒤 재진입·VXN≥25': 're-entry after staying · VXN≥25', '테마 저점 규칙(정밀신호 보조)': 'Theme bottom rule (Precision support)', '🔵 테마 저점 규칙(정밀신호 보조)': '🔵 Theme bottom rule (Precision support)',
    '정밀신호와 겹침': 'overlaps a Precision signal', '정밀신호 보조': 'Precision support', '크게 흔들림': 'Big swings', '🟠 크게 흔들림': '🟠 Big swings', '일부 익절 후보': 'Partial profit candidate',
    '🟡 일부 익절 후보': '🟡 Partial profit candidate', '저점 반등 후보': 'Bottom rebound candidate', '🔵 저점 반등 후보': '🔵 Bottom rebound candidate', '저점 반등': 'bottom rebound',
    '고점 경계': 'Top alert', '하락 반전 경고': 'Bearish reversal warning', '단기 지지 붕괴': 'Short-term support broken',
    '볼밴 상단에서 윗꼬리가 반복돼 상승 소진 가능성이 있어요.': 'Repeated upper wicks at the upper Bollinger band — the rise may be exhausted.',
    '볼밴 상단에서 석별형이 확인됐어요.': 'An evening star was confirmed at the upper Bollinger band.', '단기 지지선 아래로 내려가 하방이 열려 있어요. 추가 하락에 주의하세요.': 'Fell below short-term support; the downside is open. Watch for further declines.',
    /* evaluate 사유 조각 */
    '정배열 상승': 'MAs in bullish order (rising)', '대량음봉 후 소화': 'digesting after a high-volume bearish candle', '강한 눌림목': 'strong pullback', '급등 후 조정': 'correction after a surge',
    '변동폭·거래량 축소, MA20 유지': 'range and volume shrinking, holding MA20', '대량음봉 후 안정': 'stable after a high-volume bearish candle', '정배열 눌림목': 'pullback in bullish MA order',
    '정배열 눌림': 'pullback in bullish MA order', '거래량 감소': 'volume falling', '정배열이나': 'bullish MA order but', '과열': 'overheated', '당일 급등 정배열 (추격 매수 위험)': 'same-day surge in bullish MA order (chasing risk)',
    '정배열 상승추세': 'Uptrend in bullish MA order', '바닥권 전환': 'Turning at the bottom', '바닥권 상승전환': 'Turning up from the bottom', '5·20일선 회복': 'back above 5/20-day MA',
    '단기 상승': 'Short-term rise', '단기 상승흐름 (5·20일선 위)': 'Short-term uptrend (above 5/20-day MA)', '5일선 위로 반등 시도': 'Trying to rebound above the 5-day MA',
    '역배열이나': 'bearish MA order but', '낙폭과대': 'oversold', '역배열 하락': 'Bearish MA order', '5·20일선 아래 약세': 'weak below 5/20-day MA', '5일선 위 숨고르기': 'Pausing above the 5-day MA',
    '매물 소화 구간': 'digesting supply', '20일선이 내려오는 중': '20-day MA falling', '추격 매수 위험': 'chasing risk', '연속 급등 과열': 'Overheated after consecutive surges',
    '과열 지표': 'overheating indicators', '많이 올랐지만 과열 지표는 아직': 'up a lot, but overheating indicators not yet', '바닥에서 오늘 처음 터진 날': 'first breakout from the bottom today',
    '사흘째 계속 오르는 날': 'third straight day up', '분출 초입': 'early burst', '상승 초입': 'Early rise', '아직 상승 초입 구간': 'still early in the rise', '직전 이틀': 'prior 2 days',
    '연속 급등 중이라 반등 진입 자리는 아님': 'surging in a row, so not a rebound entry spot', '대량 음봉 — 추세 유지': 'High-volume bearish candle — trend intact',
    '대량 거래 경계': 'High-volume alert', '감점 완화': 'penalty eased', '추세 훼손 위험': 'trend damage risk', '공포 투매': 'Panic selling', '급락': 'plunge',
    '건전한 숨고르기': 'healthy pause', '전환 수급': 'reversal flow', '전환 수급으로는 절반만 인정': 'only half counted as reversal flow', '초기 반등': 'Early rebound',
    '60일선 지지': '60-day MA support', 'MACD 개선': 'MACD improving', '바닥 다지기': 'Building a bottom', '바닥권 방향 전환 조짐': 'signs of a turn at the bottom',
    '미너비니형 돌파': 'Minervini-style breakout', '추세 정렬': 'trend aligned', '저항 근접': 'near resistance', '수축 후 확장': 'expansion after contraction',
    '52주 신고가 근접': 'Near a 52-week high', 'MACD 골든크로스(0선 아래·반등)': 'MACD golden cross (below zero · rebound)', 'MACD 골든크로스': 'MACD golden cross',
    'MACD 데드크로스': 'MACD dead cross', '볼린저 상단': 'upper Bollinger', '볼린저 상단권': 'near upper Bollinger', '볼린저 하단': 'lower Bollinger', '볼린저 하단권': 'near lower Bollinger',
    '과매도': 'oversold', '스토캐스틱 저점 골든크로스': 'Stochastic golden cross at a low', '스토캐스틱 고점 데드크로스': 'Stochastic dead cross at a high',
    '공포 구간이라': 'in the fear zone, so', '바닥권이라': 'near the bottom, so', '약세 감점 해제': 'Weak-market penalty lifted', '시장 약세지만': 'Market weak, but',
    '감점 안 함': 'no penalty', '시장 약세': 'Market weak', '감점': 'penalty', '주의 감점 해제': 'Caution penalty lifted', '시장 주의지만': 'Market on caution, but',
    '시장 주의': 'Market caution', '공포 구간': 'Fear zone', '공포 구간 가점': 'fear-zone bonus', '이런 날 매수신호는 3일 뒤 10번 중 9번 올라 있었어요': 'on days like this, Buy signals were higher 3 days later 9 times out of 10',
    '매수강도': 'Buy strength', '장기 추세 약세': 'Long-term trend weak', '강세장 — 관심으로 낮춤': 'Bull market — lowered to Watch',
    '나스닥 강세 국면': 'Nasdaq strong regime', '지수가 강할 때의 매수신호는 1년 실측상 승률이 낮아 매수관심으로 표시': 'Buy signals when the index is strong had a lower 1-year win rate, so shown as Buy Watch',
    '나스닥 연속하락 반등': 'Nasdaq losing-streak rebound', '정밀신호 상위 단계': 'above the Precision tier', '신규 진입 주의': 'Caution on new entries', '테마 하락 패턴': 'Theme downside pattern',
    '매수 등급 보류': 'buy grade on hold', '추세추종': 'Trend following', '돌파 포착': 'Breakout spotted', '과열 — 익절 구간 주의': 'Overheated — profit-taking zone',
    '과열 분할익절': 'Overheated — take partial profit', '경계 — 저항 임박': 'Alert — resistance near', '추격주의': "Don't chase", '전일 대량 음봉': "Yesterday's high-volume bearish candle",
    '뚜렷한 신호 없음': 'No clear signal', '연속 상승': 'up in a row', '추격 주의': "don't chase", '거래량 폭발': 'Volume surge', '변동성 주의': 'Volatility caution',
    '동반': 'with volume', '정배열': 'bullish MA order', '역배열': 'bearish MA order', '하락추세': 'downtrend', '상승추세': 'uptrend',
    /* 공통 낱말 */
    '이동평균': 'moving average', '볼린저밴드': 'Bollinger Bands', '볼린저': 'Bollinger', '볼밴': 'Bollinger band', '스토캐스틱': 'Stochastic', '스토캐': 'Stoch',
    '일봉': 'daily', '주봉': 'weekly', '월봉': 'monthly', '분봉': 'min bars', '종가': 'close', '시가': 'open', '고가': 'high', '저가': 'low', '고점': 'top', '저점': 'low',
    '변동성': 'volatility', '거래대금': 'turnover', '수익률': 'return', '적중': 'hit', '승률': 'win rate', '상승': 'up', '하락': 'down', '평균': 'avg', '최대': 'max', '최악': 'worst',
    '중간': 'median', '확정': 'confirmed', '결과 대기': 'pending', '첫 기록': 'first record', '기록': 'recorded', '학습': 'train', '검증': 'validation', '테스트': 'test', '시험': 'test',
    '앞 반': 'first half', '뒤 반': 'second half', '전반': 'first half', '후반': 'second half', '최근': 'recent', '오늘': 'today', '어제': 'yesterday', '전날': 'previous day',
    '다음 날': 'next day', '이번 주': 'this week', '연구': 'Research', '후보': 'candidate', '연구 후보': 'research candidate', '소표본': 'small sample', '참고': 'reference',
    '저항': 'resistance', '지지': 'support', '저항선': 'resistance line', '지지선': 'support line', '돌파': 'breakout', '이탈': 'break', '눌림목': 'pullback', '눌림': 'pullback',
    '골든크로스': 'golden cross', '데드크로스': 'dead cross', '다이버전스': 'divergence', '이격': 'gap', '과열주의': 'Overheat caution', '저항주의': 'Resistance caution',
    '종목': 'stocks', '건': 'cases', '배': 'x', '뒤': 'later', '안': 'within', '이상': 'or more', '이하': 'or less', '미만': 'under', '초과': 'over', '대비': 'vs', '및': 'and',
    '또는': 'or', '없음': 'none', '있음': 'yes', '전체': 'All', '보유': 'Hold', '해제': 'off', '닫기': 'Close', '열기': 'Open', '펼치기': 'expand', '접기': 'collapse',
    '자세히 보기': 'more', '상세보기': 'details', '누르면': 'tap for', '보기': 'view', '순위': 'rank', '등급': 'grade', '점수': 'score', '신호': 'signal', '통계': 'stats',
    '원장': 'ledger', '백테스트': 'backtest', '실측': 'measured', '평소보다': 'than usual', '기준': 'basis', '기준일': 'as of', '갱신': 'updated', '자료': 'data',
    '장중': 'intraday', '장전': 'pre-market', '장후': 'after-hours', '프리장': 'pre-market', '미장': 'US market', '국장': 'Korea market', '홍콩': 'Hong Kong',
    '미국': 'US', '한국': 'Korea', '나스닥': 'Nasdaq', '코스피': 'KOSPI', '코스닥': 'KOSDAQ', '시장': 'market', '실적': 'earnings', '실적발표': 'earnings', '발표': 'release',
    '예정': 'scheduled', '옵션만기일': 'Options expiry', '만기': 'expiry', '옵션': 'options', '경제': 'economy', '금리': 'rates', '환율': 'FX',
    '레버리지': 'leveraged', '상장': 'listed', '신고가권': 'near new high', '신저가권': 'near new low', '순신고가': 'net new highs', '분석 가능': 'analyzable', '구성': 'constituents',
    '모의구매': 'mock buy', '정찰병': 'scout buy', '분할 매수': 'split buy', '분할 매도': 'split sell', '매수': 'buy', '매도': 'sell', '익절': 'take profit', '손절': 'stop loss',
    '추천': 'pick', '비서': 'assistant', '이유': 'reason', '근거': 'basis', '조건': 'condition', '발동': 'triggered', '미발생': 'not occurred', '발생': 'occurred',
    '한 달': 'month', '일주일': 'week', '하루': 'day', '오른': 'rose', '내린': 'fell', '올랐어요': 'rose', '내렸어요': 'fell', '거래일': 'trading days', '일선': '-day MA',
    '상단': 'upper band', '하단': 'lower band', '꼬리': 'wick', '몸통': 'body', '진폭': 'range', '별': 'star', '깃발': 'flag', '깃대': 'pole', '넥라인': 'neckline', '스윙': 'swing',
    '시간 미확인': 'time unconfirmed', '확인': 'confirmed', '미확인': 'unconfirmed', '대기': 'pending', '완료': 'done', '실패': 'failed', '성공': 'succeeded', '오류': 'error',
    '불러오는 중': 'Loading', '불러오는 중…': 'Loading…', '계산 중': 'Calculating', '계산 중…': 'Calculating…'
  };

  /* ── 문장 틀(앞뒤 조각을 다시 번역해 끼운다) ── */
  var RULES = [
    [/^(.+?)에서 이 캔들에 팔면 평균 (\S+) — 손해$/, function (m) { var t = core(m[1]); return HG.test(t) ? null : t + ': selling on this candle averaged ' + m[2] + ' — a loss'; }],
    [/^(.+?) 테마에서 이 캔들 표본 (\d+)건 미만$/, function (m) { var t = core(m[1]); return HG.test(t) ? null : 'Fewer than ' + m[2] + ' samples of this candle in ' + t; }],
    [/^\[([^\]]+)\] (.+)$/, function (m) { var o = '[' + core(m[1]) + '] ' + core(m[2]); return HG.test(o) ? null : o; }],
    [/^(.+?) 종목 모아보기$/, function (m) { return 'View ' + core(m[1]) + ' stocks'; }],
    [/^(.+?) 신고가·신저가 비율\(크게\)$/, function (m) { return core(m[1]) + ' new-high/new-low ratio (large)'; }],
    [/^(.+?) 신고가·신저가 비율$/, function (m) { return core(m[1]) + ' new-high/new-low ratio'; }],
    [/^📇 (.+?) 종목 카드$/, function (m) { return '📇 ' + m[1] + ' stock card'; }],
    [/^(.+?) 실제 일봉$/, function (m) { return m[1] + ' actual daily candles'; }],
    [/^(.+?) 실제 일봉 · (.+)$/, function (m) { return m[1] + ' actual daily candles · ' + core(m[2]); }],
    [/^(.+?) · (.+?) (\d+)위 카드로 이동했어요$/, function (m) { return m[1] + ' · jumped to the ' + core(m[2]) + ' #' + m[3] + ' card'; }],
    [/^(.+?) 신호 히스토리$/, function (m) { return core(m[1]) + ' signal history'; }],
    [/^(.+?) 신호 변화$/, function (m) { return core(m[1]) + ' signal changes'; }],
    [/^([\d.]+)%5일 안 \+1%$/, function (m) { return m[1] + '% hit +1% within 5d'; }],
    [/^(.+?) (\d+)종목\(자료 부족\)$/, function (m) { return core(m[1]) + ' ' + m[2] + ' stocks (not enough data)'; }],
    [/^(.+?) (\d+)종목$/, function (m) { return core(m[1]) + ' ' + m[2] + (m[2] === '1' ? ' stock' : ' stocks'); }],
    [/^(\d+)종목$/, function (m) { return m[1] + (m[1] === '1' ? ' stock' : ' stocks'); }],
    [/^(\d+)위$/, function (m) { return '#' + m[1]; }],
    [/^≈(\d+)위$/, function (m) { return '≈#' + m[1]; }],
    [/^(\d+)\. (.+?) ([\d.]+%)$/, function (m) { return m[1] + '. ' + core(m[2]) + ' ' + m[3]; }],
    [/^(.+?) ([+\-−]?[\d.]+%)$/, function (m) { var a = exact(m[1]); return a != null ? a + ' ' + m[2] : null; }],
    [/^(.+?) ([▲▼]) ([\d.]+%) (.+)$/, function (m) { return core(m[1]) + ' ' + m[2] + ' ' + m[3] + ' ' + core(m[4]); }]
  ];
  /* 숫자+단위(마지막 단계) */
  var NUMU = [
    [/(\d[\d,.]*)\s?거래일/g, '$1 trading days'], [/(\d[\d,.]*)일선/g, '$1-day MA'], [/(\d[\d,.]*)주 /g, '$1-week '], [/(\d[\d,.]*)일/g, '$1d'],
    [/(\d[\d,.]*)\s?종목/g, '$1 stocks'], [/(\d[\d,.]*)배/g, '$1x'], [/(\d[\d,.]*)위/g, '#$1'], [/(\d[\d,.]*)건/g, '$1 cases'], [/(\d[\d,.]*)개월/g, '$1 mo'],
    [/(\d[\d,.]*)개/g, '$1'], [/(\d[\d,.]*)번/g, '$1 times'], [/(\d[\d,.]*)회/g, '$1x'], [/(\d[\d,.]*)년/g, '$1y'], [/(\d[\d,.]*)봉/g, '$1 bars'],
    [/(\d[\d,.]*)분/g, '$1 min'], [/(\d[\d,.]*)시간/g, '$1h'], [/(\d[\d,.]*)원/g, '₩$1'], [/(\d[\d,.]*)주/g, '$1w']
  ];

  /* ── 번역기 ── */
  var HG = /[\uAC00-\uD7A3\u3131-\u318E]/;
  var NUM = /[+\-−]?\d[\d,]*(?:\.\d+)?/g;
  function normKey(s) { var n = []; var k = s.replace(NUM, function (x) { n.push(x); return '#'; }); return { k: k, n: n }; }
  var DX = Object.create(null);
  /* 그림문자를 뺀 같은 글(클래식 화면)도 같은 사전으로 찾는다 — 원래 글에 뜻이 없을 때만 쓴다 */
  var EMO = /(?:(?:\uD83C[\uDDE6-\uDDFF]){2}|\uD83C[\uDF00-\uDFFF]|[\uD83D\uD83E][\uDC00-\uDFFF]|[\u26A0\u26A1\u26AA\u26AB\u2705\u274C\u2796\u2B50\u23F0-\u23F3])\uFE0F?\s?/g;
  var DXP = Object.create(null);
  function addExact(src, val) {
    if (val == null) return; DX[normKey(src).k] = val;
    if (typeof val === 'string') { var b = src.replace(EMO, '').trim(); if (b && b !== src) DXP[normKey(b).k] = val.replace(EMO, '').trim(); }
  }
  /* 전체순위 크리스탈 화면(2026-12-27) — 앞머리 그림글자를 뗀 문구. 이미 있는 뜻은 건드리지 않고 빈 것만 채운다. */
  var CXD = {
    '배지': 'Badges',
    '모두 펼치기': 'Expand all',
    '모두 접기': 'Collapse all',
    '보유만': 'Holdings',
    '종합 순': 'By overall',
    '접기': 'Collapse',
    '자세히 보기 (기술 상태·가격 위치)': 'More (technical state · price position)',
    '초보자 보기 · 점수·순위와는 별개예요': 'Simple view · separate from score and rank',
    '전문가 보기 · 막대 안의 선은 기준 구간이에요': 'Detailed view · lines inside the bars mark the reference zones',
    '최근 60거래일 신호 흐름': 'Signal flow, last {} trading days',
    '힘': 'Strength',
    '상승 속도': 'Upward speed',
    '단기 상승 여력': 'Short-term upside room',
    '가격 위치': 'Price position',
    '다른 쪽 보기': 'Show the other page',
    '신호 히스토리': 'signal history',
    '＋ 137종목 더 보기': '+ Show {} more',
    '실적': 'Earnings',
    '실적 일정': 'Earnings schedule',
    '캘린더 품질': 'Calendar quality',
    '장 시작 전': 'Before open',
    '장 종료 후': 'After close',
    '시간 미확인': 'Time unknown',
    '시간 확인': 'Time confirmed',
    '다가오는 국장 실적': 'Upcoming Korean earnings', '예상일': 'Estimated', '확정일': 'Confirmed', '확정': 'confirmed', '발표 시간 미확인': 'Release time unknown',
    '국장 · 야후 예상일 · 발표 시간 미확인': 'Korea market · date estimated by Yahoo · time unknown', '국장 · 발표 시간 미확인': 'Korea market · time unknown',
    '야후가 추정한 예상일이에요. 회사가 정하면 바뀔 수 있어요. 앞뒤 하루까지 ‘보류’가 붙어요.': 'Dates estimated by Yahoo. They can change once the company sets one. ‘On hold’ covers the day before through the day after.',
    '‘확정’ 표시가 없는 날짜는 야후가 추정한 예상일이에요. 회사가 정하면 바뀔 수 있어요. 앞뒤 하루까지 ‘보류’가 붙어요.': 'Dates without ‘confirmed’ are Yahoo estimates. They can change once the company sets one. ‘On hold’ covers the day before through the day after.',
    '받아 온 국장 실적 날짜가 없어요': 'No Korean earnings dates received', '날짜 자료 없음 25종목': 'No date for {} stocks',
    '국장 실적 예상일 2027-01-27 전후 — 발표 시간 미확인, 신규 진입 보류': 'Around the estimated Korean earnings date {}{}{} — time unknown, new entries on hold', '국장 실적 발표일 2027-01-27 전후 — 발표 시간 미확인, 신규 진입 보류': 'Around the Korean earnings date {}{}{} — time unknown, new entries on hold',
    '해제: 국장 2027-01-29장부터 · 09:00 개장': 'Lifted: Korea from the {}{}{} session · opens {}:{}',
    '오늘': 'Today',
    '이 날은 관심종목 실적 일정이 없어요': 'No watchlist earnings on this day',
    '관심종목 실적 일정 없음': 'No watchlist earnings in this window',
    '현재 보류된 종목이 없어요.': 'No stocks on hold right now.',
    '매칭 8 · 시간확인 5 · 시간미확인 3 · fallback 해결 0 · 기간 내 일정 미확인 77/85': 'Matched {} · time confirmed {} · time unknown {} · resolved by fallback {} · no date found in window {}/{}',
    '실적 조회 비대상 ETF·지수 20종목은 위 집계에서 제외': '{} ETFs and indexes are not checked for earnings and are left out above',
    '실제 차트': 'Actual chart',
    '카드 순서': 'Card order',
    '📈 추세 순': '📈 By trend',
    '🔄 반등 순': '🔄 By rebound',
    '⚡ 거래량 순': '⚡ By volume',
    '눈 부근': 'Near the eyes','가슴 부근': 'Near the chest','정수리 부근': 'Near the crown','발목 부근': 'Near the ankle','발끝 부근': 'Near the toes','고점권': 'near the high','중간권': 'mid-range','저점권': 'near the low','바닥권': 'at the bottom','경계 — 저항 임박 3.2%': 'Caution — resistance {}% away','누르면 크게': 'tap to enlarge','추세 순위': 'Trend rank','반등 순위': 'Rebound rank','거래량 순위': 'Volume rank','🇭🇰 홍콩 4종목 중': '🇭🇰 of {} Hong Kong stocks',
    '홍콩끼리만 · 국장·미장 순위와 별개': 'Hong Kong only · separate from KR/US ranks'
  };
  Object.keys(CXD).forEach(function (k) { if (!(k in D)) D[k] = CXD[k]; });
  Object.keys(D).forEach(function (k) { addExact(k, D[k]); });
  Object.keys(D).forEach(function (k) {
    var re = /^(?:[\u2600-\u27BF\u2B00-\u2BFF]|\uD83C[\uDF00-\uDFFF]|[\uD83D\uD83E][\uDC00-\uDFFF]|\u25BE|\u25B4)\uFE0F?\s*/;
    if (!re.test(k) || typeof D[k] !== 'string') return; var b = k.replace(re, ''), v = D[k].replace(re, '');
    if (b && !(normKey(b).k in DX)) DX[normKey(b).k] = v;
  });
  Object.keys(NM).forEach(function (k) { if (!(normKey(k).k in DX)) DX[normKey(k).k] = NM[k]; });
  Object.keys(TH).forEach(function (k) { if (!(normKey(k).k in DX)) DX[normKey(k).k] = TH[k]; });
  /* 조각 사전: 조각 + 이름·테마 + 숫자 없는 통째 문구 → 첫 글자별 목록(긴 것부터) */
  var FR = Object.create(null);
  function addFrag(k, v) { if (!k || v == null || /\{\d*\}/.test(v)) return; (FR[k[0]] || (FR[k[0]] = [])).push([k, v]); }
  Object.keys(D).forEach(function (k) { if (!/\d/.test(k) && k.length >= 2) addFrag(k, D[k]); });
  Object.keys(NM).forEach(function (k) { addFrag(k, NM[k]); });
  Object.keys(TH).forEach(function (k) { addFrag(k, TH[k]); });
  Object.keys(P).forEach(function (k) { addFrag(k, P[k]); });
  Object.keys(FR).forEach(function (c) { FR[c].sort(function (a, b) { return b[0].length - a[0].length; }); });

  var MON = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  function fill(v, n) {
    var i = 0;
    /* {m0}: 원문 0번째 숫자를 달 이름으로(예: '10월' → October) */
    return v.replace(/\{(m?)(\d*)\}/g, function (_, m, d) {
      var x = d !== '' ? n[+d] : n[i++]; if (x == null) return '';
      return m ? (MON[+x - 1] || x) : x;
    });
  }
  function exact(s) {
    var r = normKey(s), v = DX[r.k]; if (v == null) v = DXP[r.k];
    if (v == null) return null;
    return typeof v === 'function' ? v(r.n) : fill(v, r.n);
  }
  function phrase(s) {
    var out = '', i = 0, L = s.length;
    while (i < L) {
      var c = s[i], list = FR[c], hit = null;
      /* 한 글자 조각('배'·'건'·'안' 등)은 앞뒤가 한글이 아닐 때만 쓴다 — '배터리'가 'x터리'가 되지 않게 */
      if (list) for (var j = 0; j < list.length; j++) {
        var key = list[j][0];
        if (!s.startsWith(key, i)) continue;
        if (key.length === 1 && (HG.test(s[i - 1] || '') || HG.test(s[i + 1] || ''))) continue;
        if (i > 0 && /[0-9]/.test(key[0]) && /[0-9]/.test(s[i - 1])) continue;
        /* 숫자 바로 뒤 한 글자 단위('3배'·'93건')는 아래 NUMU가 붙여서 바꾼다 */
        if (key.length === 1 && /[0-9]/.test(s[i - 1] || '')) continue;
        hit = list[j]; break;
      }
      if (hit) {
        var prev = out[out.length - 1];
        if (prev && /[A-Za-z0-9)%]/.test(prev)) out += ' ';
        out += hit[1]; i += hit[0].length;
        if (i < L && /[A-Za-z0-9\uAC00-\uD7A3(]/.test(s[i])) out += ' ';
      } else { out += c; i++; }
    }
    for (var k = 0; k < NUMU.length; k++) out = out.replace(NUMU[k][0], NUMU[k][1]);
    /* 다 못 바꾼 문장은 반쯤 섞인 글(예: 'low 을 한 번 깨고')보다 원문이 낫다 — 한국어 그대로 둔다 */
    if (HG.test(out)) return s;
    return out.replace(/ {2,}/g, ' ');
  }
  var SEPS = [' — ', ' · ', ' / ', ' | ', ' → ', ': ', ', '];
  var SOFT = { ' — ': 1, ' · ': 1, ' / ': 1, ' | ': 1 };
  function balanced(x) { return (x.match(/\(/g) || []).length === (x.match(/\)/g) || []).length; }
  /* 한 번 계산한 조각 번역은 기억한다(구분자를 여러 개 시험하므로) — 두 번째 사전이 오면 비운다 */
  var CM = new Map();
  function hcount(x) { var m = x.match(/[\uAC00-\uD7A3]/g); return m ? m.length : 0; }
  function core(s) {
    if (!HG.test(s)) return s;
    var c = CM.get(s); if (c !== undefined) return c;
    var o = core0(s); CM.set(s, o); return o;
  }
  function core0(s) {
    var r = exact(s); if (r != null) return r;
    if (P[s] != null) return P[s];
    var lp = /^([·—\/:=•▸▾▴]\s+)(.+)$/.exec(s);
    if (lp) return lp[1] + core(lp[2]);
    for (var i = 0; i < RULES.length; i++) {
      var m = RULES[i][0].exec(s);
      if (m) { var o = RULES[i][1](m); if (o != null) return o; }
    }
    /* 구분자를 차례로 시험해 다 바뀌면 바로 쓴다. 섞여 남으면(' · '·' — '·' / '·' | '만) 한글이 가장 적은 쪽을 고른다
       (예: ' — '와 ' · '가 섞인 긴 상태 줄). ': '·' → '·', '는 한 문장 안이라 다 못 바꾸면 섞지 않는다 */
    var best = null, bh = 1e9;
    for (var j = 0; j < SEPS.length; j++) {
      if (s.indexOf(SEPS[j]) <= 0) continue;
      var parts = s.split(SEPS[j]);
      /* 괄호 안을 가르는 구분자는 건너뛴다 — '(… · …)'가 반쪽씩 번역되지 않게 */
      if (!parts.every(balanced)) continue;
      var outp = parts.map(function (x) { var t = x.trim(); return t ? core(t) : x; });
      var joined = outp.join(SEPS[j]);
      if (!HG.test(joined)) return joined;
      if (SOFT[SEPS[j]]) { var h = hcount(joined); if (h < bh) { bh = h; best = joined; } }
      else { var ph = phrase(s); if (!HG.test(ph)) return ph; }
    }
    if (best != null) return best;
    var b = /^(.*\S)\s*\(([^()]*)\)$/.exec(s);
    if (b && HG.test(b[1])) {
      var bo = core(b[1]) + ' (' + core(b[2]) + ')';
      return HG.test(bo) ? phrase(s) : bo;
    }
    return phrase(s);
  }
  /* '억 달러'를 숫자 그대로 옮긴 'N hundred million dollars'를 영어 단위로 읽게 한다(같은 금액: N억 = N/10 billion) */
  /* 서수(1st·2nd·3rd·11th…)는 실제 숫자에 맞게 — 사전의 '{0}th' 틀에 92가 와도 92nd */
  function ordfix(x) {
    return x.replace(/(\d+)(st|nd|rd|th)\b/g, function (all, d, sf) {
      var n = +d % 100, t = n % 10;
      return d + ((n >= 11 && n <= 13) ? 'th' : t === 1 ? 'st' : t === 2 ? 'nd' : t === 3 ? 'rd' : 'th');
    });
  }
  function money(x) {
    x = ordfix(x);
    if (x.indexOf(' trillion') > 0) x = x.replace(/([+\-−]?)(\$?)(\d[\d,]*(?:\.\d+)?) trillion( USD| dollars)/g, function (all, sg, dl, n) { return sg + '$' + n + 'T'; });
    if (x.indexOf('hundred million') < 0 && x.indexOf('ten-million') < 0) return x;
    function num(t) { return parseFloat(t.replace(/,/g, '')); }
    function fmt(v) { return String(Math.round(v * 100) / 100); }
    return x.replace(/([+\-−]?)(\$?)(\d[\d,]*(?:\.\d+)?) (hundred million|ten-million)( USD| dollars)?/g, function (all, sg, dl, n, u, sf) {
      if (!dl && !sf) return all;
      var v = num(n); if (!isFinite(v)) return all;
      return u === 'hundred million' ? sg + '$' + fmt(v / 10) + 'B' : sg + '$' + fmt(v * 10) + 'M';
    });
  }
  /* 한국어는 '1년에 약 40번(미장 …)'처럼 괄호를 붙여 쓰지만 영어 문장은 'a year (US market …)'으로 띄운다.
     붙여 쓰는 표기는 그대로 둔다: 승률(건수) 71%(22)·58%(+42%p) · 티커(만기일) AEM(2027-04-16) · 약어 PCR(OI)·GEX(A) · 함수 max(30%, …)·q(BH) · day(s) */
  var PFN = /(?:^|[^A-Za-z])(?:max|min|avg|abs|log|ln|exp|sum)$|(?:^|[\s·,;:(\[])[A-Za-z]$/, PAB = /(?:^|[^A-Za-z0-9])[A-Z][A-Z0-9.&\-]{0,7}$/;
  function needSp(pre, post) {
    if (!/[A-Za-z0-9%)\]]$/.test(pre) || /^(?:s\)|\))/.test(post)) return false;   /* day(s) · evaluate() */
    if (PFN.test(pre)) return false;
    if (PAB.test(pre) && (/^[A-Z0-9]/.test(post) || /^[A-Za-z][\w.%\-]*\)/.test(post))) return false;   /* PCR(volume)·GEX(A) */
    if (/(?:\d|%|%p)$/.test(pre) && /^[+\-−]?\d/.test(post)) return false;
    return true;
  }
  function pspace(x) {
    if (x.indexOf('(') < 1) return x;
    return x.replace(/([^\s(])\(/g, function (all, c, i) { return needSp(x.slice(Math.max(0, i - 23), i + 1), x.slice(i + 2, i + 30)) ? c + ' (' : all; });
  }
  var CACHE = new Map(), OUTS = new Set();
  function tr(raw) {
    if (!raw || !HG.test(raw) || OUTS.has(raw)) return raw;
    var lead = raw.match(/^\s*/)[0], trail = raw.match(/\s*$/)[0];
    var s = raw.trim().replace(/\s+/g, ' ');
    var o = CACHE.get(s);
    if (o === undefined) { try { o = core(s); if (o !== s) o = pspace(money(o)); } catch (e) { o = s; } CACHE.set(s, o); }
    var res = lead + o + trail; OUTS.add(res); return res;
  }

  /* ── 화면에 적용 ── */
  var SKIP = { SCRIPT: 1, STYLE: 1, NOSCRIPT: 1, TEXTAREA: 1, CODE: 1, PRE: 1 };
  var ATTRS = ['title', 'placeholder', 'aria-label'];
  function skipEl(el) {
    for (var e = el; e && e.nodeType === 1; e = e.parentElement) {
      if (SKIP[e.tagName] || (e.hasAttribute && e.hasAttribute('data-noi18n'))) return true;
    }
    return false;
  }
  /* 바꾼 글자의 원문을 기억한다 — 나중에 두 번째 사전(옵션·경제·도움말)이 오면 원문에서 다시 번역한다 */
  var ORIG = new WeakMap(), ORIGA = new WeakMap();
  /* 같은 낱말이 자리에 따라 뜻이 다른 것: 바로 뒤에 굵은 글자가 이어지는 문장 머리일 때만 이 뜻으로
     (예: 도움말 '보통 <b>1년에 약 40번</b>' — 혼자 쓰인 '보통'은 등급 라벨 'Medium') */
  var LEAD = { '보통': 'Typically' };
  function doText(n) {
    var v = n.nodeValue;
    if (!v || OUTS.has(v)) return;
    if (!HG.test(v) && v.charCodeAt(0) !== 40) return;   /* 한글이 없어도 '('로 시작하면 앞 조각과의 띄어쓰기만 본다 */
    if (skipEl(n.parentElement)) return;
    var t = xl(n, v);
    if (t !== v) { n.nodeValue = t; ORIG.set(n, [v, t]); OUTS.add(t); }
  }
  function xl(n, v) {
    var k = v.trim(), t;
    if (LEAD[k] && n.nextSibling && n.nextSibling.nodeType === 1 && !n.previousSibling) { t = v.replace(k, LEAD[k]); OUTS.add(t); return t; }
    return lspace(n, tr(v));
  }
  /* 앞 조각(바로 앞 글자 마디 · 굵은 글씨 같은 줄 안 요소)의 끝 글자를 보고 '(' 앞에 한 칸 띄운다 — 번역이 끝난 영어 글자에만 */
  var INL = { B: 1, I: 1, EM: 1, STRONG: 1, SPAN: 1, SMALL: 1, A: 1, U: 1, MARK: 1, SUB: 1, SUP: 1, ABBR: 1, LABEL: 1, BUTTON: 1 };   /* BUTTON: 옵션·경제의 용어 버튼(ec-term) */
  function prevTail(n) {
    var c = n;
    while (!c.previousSibling && c.parentElement && INL[c.parentElement.tagName]) c = c.parentElement;
    var p = c.previousSibling; if (!p) return '';
    var s = p.nodeType === 3 ? p.nodeValue : (p.nodeType === 1 && INL[p.tagName] ? p.textContent : '');
    return (s || '').slice(-24);
  }
  function lspace(n, t) {
    if (t.charCodeAt(0) !== 40 || HG.test(t)) return t;
    var pre = prevTail(n);
    return pre && needSp(pre, t.slice(1, 30)) ? ' ' + t : t;
  }
  function doAttrs(el) {
    if (el.nodeType !== 1 || el.hasAttribute('data-noi18n')) return;
    for (var i = 0; i < ATTRS.length; i++) {
      var a = el.getAttribute(ATTRS[i]);
      if (a && HG.test(a) && !OUTS.has(a)) {
        var t = tr(a);
        if (t !== a) { var m = ORIGA.get(el) || {}; m[ATTRS[i]] = [a, t]; ORIGA.set(el, m); el.setAttribute(ATTRS[i], t); }
      }
    }
  }
  function walk(root) {
    if (!root) return;
    if (root.nodeType === 3) { doText(root); return; }
    if (root.nodeType !== 1 && root.nodeType !== 9 && root.nodeType !== 11) return;
    if (root.nodeType === 1) { if (skipEl(root)) return; doAttrs(root); }
    var tw = document.createTreeWalker(root, NodeFilter.SHOW_TEXT), n;
    while ((n = tw.nextNode())) doText(n);
    if (root.querySelectorAll) {
      var els = root.querySelectorAll('[title],[placeholder],[aria-label]');
      for (var i = 0; i < els.length; i++) if (!skipEl(els[i])) doAttrs(els[i]);
    }
  }
  function doTitle() { if (HG.test(document.title)) document.title = tr(document.title); }

  /* CSS로 넣은 한국어 글자 */
  var css = document.createElement('style');
  css.textContent = '.market-bench>summary::after{content:"Expand ▾"}.market-bench[open]>summary::after{content:"Collapse ▴"}'
    /* 영어 문구가 길어 왼쪽 알약 라벨이 눌려 티커를 덮지 않게(영어 화면에만 적용) */
    + '.wrow .pl-pill{flex-shrink:0}.wrow .val{white-space:normal;min-width:0}.bodyrow .snote{white-space:normal;min-width:0;text-align:right}'
    /* 영어 탭 이름이 길어 좁은 휴대폰에서 🛒가 밀리지 않게 탭 여백만 줄인다(한국어 화면은 그대로) */
    + '@media (max-width:480px){.tabs button{padding:11px 7px}}@media (max-width:360px){.tabs button{padding:11px 4px;font-size:11.5px}}'
    /* 옵션·경제·도움말 사전(i18n-en2.js)이 아직 안 왔을 때 그 탭을 누르면 본문만 잠깐 가린다(최대 3초) */
    + 'html.i18n-wait2 #main{visibility:hidden}';
  document.head.appendChild(css);

  /* 알림창 문구 */
  ['alert', 'confirm', 'prompt'].forEach(function (f) {
    var orig = window[f]; if (typeof orig !== 'function') return;
    window[f] = function (msg) { var a = Array.prototype.slice.call(arguments); if (typeof msg === 'string') a[0] = tr(msg); return orig.apply(window, a); };
  });

  var mo = new MutationObserver(function (ms) {
    for (var i = 0; i < ms.length; i++) {
      var m = ms[i];
      if (m.type === 'childList') { for (var j = 0; j < m.addedNodes.length; j++) walk(m.addedNodes[j]); if (m.target && m.target.nodeName === 'TITLE') doTitle(); }
      else if (m.type === 'characterData') doText(m.target);
      else if (m.type === 'attributes') { if (!skipEl(m.target)) doAttrs(m.target); }
    }
  });
  function start() {
    walk(document.documentElement); doTitle();
    mo.observe(document.documentElement, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ATTRS });
    document.documentElement.classList.remove('i18n-wait');
  }
  if (document.readyState === 'loading') {
    /* 파서가 넣는 노드도 관찰자가 잡는다 — 지금 있는 것부터 바꾸고 바로 관찰 시작 */
    walk(document.documentElement); doTitle();
    mo.observe(document.documentElement, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ATTRS });
    document.addEventListener('DOMContentLoaded', function () { walk(document.body); doTitle(); document.documentElement.classList.remove('i18n-wait'); });
  } else start();

  /* ── 두 번째 사전(옵션·경제 탭·도움말·용어 팝업) ──
     첫 화면을 빨리 띄우려고 따로 받는다: 그 탭을 누를 때 바로, 아니면 페이지가 다 뜬 뒤 한가할 때.
     받으면 사전에 더하고, 이미 화면에 있는 글자는 기억해 둔 원문에서 다시 번역한다. 기존 사전 항목은 덮지 않는다. */
  function sortFR() { Object.keys(FR).forEach(function (c) { FR[c].sort(function (a, b) { return b[0].length - a[0].length; }); }); }
  function rewalk(root) {
    var tw = document.createTreeWalker(root, NodeFilter.SHOW_TEXT), n, list = [];
    while ((n = tw.nextNode())) list.push(n);
    for (var i = 0; i < list.length; i++) {
      n = list[i]; var o = ORIG.get(n);
      if (o && n.nodeValue === o[1]) {
        if (skipEl(n.parentElement)) continue;
        var t = xl(n, o[0]); if (t !== o[1]) { n.nodeValue = t; ORIG.set(n, [o[0], t]); }
      } else doText(n);
    }
    var els = root.querySelectorAll ? root.querySelectorAll('[title],[placeholder],[aria-label]') : [];
    for (var j = 0; j < els.length; j++) {
      var el = els[j]; if (skipEl(el)) continue;
      var m = ORIGA.get(el);
      for (var a = 0; a < ATTRS.length; a++) {
        var cur = el.getAttribute(ATTRS[a]), oa = m && m[ATTRS[a]];
        if (oa && cur === oa[1]) { var ta = tr(oa[0]); if (ta !== oa[1]) { m[ATTRS[a]] = [oa[0], ta]; el.setAttribute(ATTRS[a], ta); } }
      }
      doAttrs(el);
    }
  }
  var de = document.documentElement, D2S = 0;
  function addDict(d) {
    d = d || {};
    Object.keys(d).forEach(function (k) {
      var nk = normKey(k).k;
      if (d[k] == null || nk in DX) return;
      DX[nk] = d[k];
      if (!/\d/.test(k) && k.length >= 2) addFrag(k, d[k]);
    });
    sortFR();
    CACHE.clear(); OUTS.clear(); CM.clear();
    D2S = 2;
    try { rewalk(de); doTitle(); } finally { de.classList.remove('i18n-wait2'); }
  }
  var VQ = (function () { try { var q = (document.currentScript && document.currentScript.src || '').split('?')[1]; return q ? '?' + q : ''; } catch (e) { return ''; } })();
  function loadD2(hide) {
    if (D2S === 2) return;
    if (hide) { de.classList.add('i18n-wait2'); setTimeout(function () { de.classList.remove('i18n-wait2'); }, 3000); }
    if (D2S === 1) return;
    D2S = 1;
    var s = document.createElement('script');
    s.src = 'i18n-en2.js' + VQ; s.async = true;
    s.onerror = function () { D2S = 0; de.classList.remove('i18n-wait2'); };
    document.head.appendChild(s);
  }
  function onTab(e) { var b = e.target && e.target.closest && e.target.closest('[data-tab="help"],[data-tab="econ"]'); if (b) loadD2(true); }
  document.addEventListener('pointerdown', onTab, true);
  document.addEventListener('click', onTab, true);
  function idle() { (window.requestIdleCallback || function (f) { setTimeout(f, 1500); })(function () { loadD2(false); }, { timeout: 4000 }); }
  if (document.readyState === 'complete') idle(); else window.addEventListener('load', idle);

  /* 점검용(화면 동작에는 쓰지 않음) + 두 번째 사전이 부르는 입구 */
  window.__i18n = { tr: tr, core: core, add: addDict, size: function () { return Object.keys(DX).length; } };
  if (window.__I18N_D2) addDict(window.__I18N_D2);
})();
