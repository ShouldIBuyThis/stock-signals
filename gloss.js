/* 공통 용어 풀이 팝업 + 개념 그림 — 2026-12-16 E-1 (원호스트 허락 요청)
   data-term="키" 단추를 어느 화면에서 누르든 같은 팝업이 지금 화면 위에 뜬다(다른 곳으로 이동하지 않음).
   - 넓은 화면: 누른 말 옆에 작은 상자 · 좁은 화면(560px 미만): 아래쪽 시트(손가락으로 닫기 쉬움).
   - 열고 닫기: 같은 말을 다시 누르기 · 상자 밖 누르기 · × · Esc.
   - 그림은 전부 '개념 설명용 가상 그래프'다. 실제 자료·예측·판정이 아니다(숫자도 예시).
   불러오기: 옵션·경제 탭은 index.html econModuleLoad()가 opex.js·econ.js보다 먼저, 다른 화면은 첫 클릭 때 부른다.
   econ.js·opex.js는 window.GL.terms(용어 사전)로 단추를 만들고, 테마 '선행지표 특성 ⓘ'처럼 내용을 직접 만드는 곳은
   window.GL.open(누른 요소, html, 이름)으로 같은 상자를 쓴다. */
(function () {
  "use strict";
  if (window.GL) return;
  const esc = v => String(v == null ? "" : v).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

  /* [이름, 쉬운 설명, 그림 키(선택), 사례(선택)] — 예전 econ.js 사전을 그대로 옮기고 새 말을 더했다. */
  const TERMS = {
    pcr: ["풋/콜 비율(PCR)", "하락에 대비하는 풋옵션이 상승 쪽 콜옵션의 몇 배인지예요. 1보다 크면 하락 대비 계약이 더 많다는 뜻이지만, 이것만으로 오르내림을 맞히지는 못해요."],
    oi: ["미결제약정(OI)", "아직 청산되지 않고 남아 있는 옵션 계약 수예요. 미국 OCC가 장 마감 뒤 집계해 다음 날 아침 공개해서 가격보다 하루 늦어요."],
    gamma: ["감마(딜러 감마 추정)", "주가가 1% 움직일 때 옵션을 판 딜러가 위험을 줄이려고 주식을 사고팔아야 하는 양을 추정한 값이에요. 딜러의 실제 포지션은 공개되지 않아 가정(시나리오)에 따른 추정이에요. 흔히 플러스면 움직임을 누르고, 마이너스면 키우는 쪽이라고 설명해요.", "gamma",
      "지수가 감마 전환 가격 아래로 내려가면 하루 출렁임이 커지기 쉽다고들 해요. 이 사이트에서 예측력을 검증한 규칙은 아니에요."],
    flip: ["감마 전환 가격", "딜러 감마 추정치가 플러스에서 마이너스로 바뀌는 주가 수준이에요. 이보다 아래에서는 흔들림이 커지기 쉽다고들 하지만, 가정에 따른 추정이고 이 사이트에서 예측력을 검증한 값은 아니에요.", "gamma"],
    wall: ["콜 벽·풋 벽", "콜(또는 풋) 미결제약정이 가장 많이 몰린 행사가예요. 저항선(콜 벽)·지지선(풋 벽)처럼 이야기되지만 이 사이트에서는 아직 검증 전이에요.", "optflow"],
    iv: ["내재변동성(IV)", "옵션 가격에 들어 있는 '앞으로 얼마나 흔들릴지'에 대한 시장의 예상치(연율 %)예요. IV30은 30일, IV90은 90일 기준이에요."],
    rv: ["실현변동성(RV)", "주가가 실제로 흔들린 정도(연율 %)예요. RV20은 최근 20거래일 기준이에요."],
    ivrv: ["IV−RV(변동성 프리미엄)", "예상 흔들림(IV)에서 실제 흔들림(RV)을 뺀 값이에요. 플러스면 옵션값이 최근 실제 흔들림보다 비싸게 매겨져 있다는 뜻이에요(보통은 플러스예요)."],
    skew: ["스큐", "급락 대비용 풋옵션이 콜옵션보다 얼마나 비싼지(내재변동성 차, %p)예요. 클수록 급락을 걱정하는 사람이 많다는 뜻이에요."],
    front: ["근월물 비중", "가장 가까운 월물 만기에 몰린 미결제약정 비중이에요. 높으면 그 만기 전후로 옵션 수급이 크게 바뀔 수 있어요."],
    vix: ["변동성 지수(VIX·VXN 등)", "지수 옵션 가격으로 계산한 앞으로 30일의 예상 흔들림이에요. 흔히 '공포 지수'라고 불러요. 1년 백분위가 높을수록 평소보다 불안한 상태예요."],
    pctl: ["백분위", "지난 기간의 값들을 줄 세웠을 때 지금 값의 위치(0~100)예요. 90이면 지난 기간 값의 90%보다 높다는 뜻이에요."],
    z: ["표준점수", "평소(평균)에서 얼마나 떨어져 있는지를 표준편차 단위로 나타낸 값이에요. 0이 평소, +1이면 꽤 높은 편, +2면 매우 높은 편이에요."],
    yoy: ["전년 대비", "1년 전 같은 달(같은 주)과 비교한 변화율이에요. 계절 영향을 덜 받아요."],
    accel: ["가속도", "최근 변화가 그 전 변화보다 빨라졌는지(플러스, 가속) 느려졌는지(마이너스, 둔화)예요."],
    obs: ["서술형 관찰 순위", "지금 상태를 줄 세운 것일 뿐 앞으로 오를 확률이 아니에요. 예측력은 '교집합 및 과거 검증'에서 따로 검증해요."],
    oos: ["표본 외 검증", "규칙을 정할 때 쓰지 않은 나중 기간에서 성적을 다시 재는 거예요. 과거에 끼워 맞춘 규칙을 걸러내는 가장 중요한 시험이에요."],
    prereg: ["사전 등록", "결과를 보기 전에 규칙과 합격 기준을 먼저 문서로 고정해 두는 거예요. 결과를 보고 기준을 바꾸는 일을 막아요."],
    hit: ["적중률(승률)", "고른 테마가 정한 기간 뒤 올랐던 비율(절대 적중) 또는 시장보다 나았던 비율(초과 적중)이에요. 50% 근처면 동전 던지기와 비슷해요.", "ci"],
    exc: ["초과수익", "같은 기간 시장 지수보다 더 번 수익이에요. 이 사이트는 거래비용을 뺀 값으로 봐요."],
    pf: ["손익비(PF)", "번 돈의 합 ÷ 잃은 돈의 합이에요. 1보다 크면 번 쪽이 더 많아요."],
    mdd: ["최대 낙폭(MDD)", "가장 높았던 때부터 가장 많이 떨어진 폭이에요. 클수록 중간에 크게 잃었던 때가 있었다는 뜻이에요."],
    ci: ["95% 구간(신뢰구간)", "표본이 우연히 달랐다면 값이 이 정도 범위에서 나올 수 있다는 폭이에요. 적중률 구간이 50%를 포함하면 '우연과 구분되지 않는다'는 뜻이에요.", "ci",
      "표본 30개로 58%면 구간이 약 46~70%라 50%를 품어요(우연과 구분 안 됨). 표본 300개로 62%면 약 56~67%라 50%보다 확실히 위예요."],
    abstain: ["관망", "점수가 미리 정한 문턱보다 낮으면 그 주(또는 그 종목)는 사지 않고 쉬는 규칙이에요."],
    ic: ["순위 상관(IC)", "점수 순위와 실제 수익 순위가 얼마나 같은 방향인지예요(−1~+1). 0이면 관계가 없다는 뜻이에요."],
    q: ["q값(BH 보정)", "여러 가지를 한꺼번에 시험하면 우연히 좋아 보이는 결과가 섞여요. 그걸 걸러내려고 보정한 확률값이에요. 0.10보다 작아야 '우연일 가능성이 낮다'고 봐요."],
    tga: ["재무부 일반계정(TGA)", "미국 재무부가 연준에 둔 통장이에요. 잔액이 늘면 그만큼 시중의 돈이 재무부로 들어가 묶여요.", "liq"],
    rrp: ["역레포(ON RRP)", "금융기관이 남는 돈을 연준에 하루씩 맡기는 창구예요. 여기 잔액이 늘면 시장에 도는 돈이 줄어요.", "liq"],
    res: ["지급준비금", "은행이 연준에 맡겨 둔 돈이에요. 은행 시스템의 여유 자금으로 봐요."],
    nl: ["순유동성", "연준 총자산에서 TGA와 역레포를 뺀 값이에요. 금융시장에 실제로 도는 달러의 대략적인 양으로 써요.", "liq"],
    sofr: ["SOFR", "미국 국채를 담보로 하루 돈을 빌리는 금리예요. 역레포 금리보다 크게 오르면 단기 자금이 빠듯하다는 신호예요."],
    m2: ["M2(통화량)", "현금·예금 등을 합친 넓은 의미의 통화량이에요."],
    gpr: ["지정학 위험 지수(GPR)", "주요 신문에서 전쟁·테러·군사 긴장 관련 기사가 차지하는 비중으로 만든 지수예요(Caldara·Iacoviello). 높을수록 지정학 긴장이 크다는 뜻이에요."],
    safe: ["안전자산", "금·장기 국채·달러처럼 시장이 불안할 때 돈이 몰리는 경향이 있는 자산이에요."],
    rs: ["상대강도", "같은 기간 S&P500보다 얼마나 더(플러스) 또는 덜(마이너스) 올랐는지(%p)예요."],
    witch: ["네 마녀의 날", "3·6·9·12월 셋째 금요일처럼 미국 주가지수와 개별 주식의 선물·옵션 만기가 한꺼번에 몰리는 날이에요. 거래량이 크게 늘어요."],
    gscpi: ["공급망 압력지수(GSCPI)", "뉴욕 연준이 운임·배송 지연·재고 등을 묶어 만든 지수예요. 0이 평균, 높을수록 공급망이 빡빡해요."],
    surv: ["생존 편향", "지금 살아남은 종목으로 과거를 재면 사라진 종목이 빠져 실제보다 성적이 좋게 나오는 왜곡이에요."],
    sens: ["민감도", "어떤 요인(예: 지정학 위험)이 크게 바뀐 주(달)에 그 테마가 시장보다 평균적으로 얼마나 더(덜) 움직였는지예요. 과거 관계일 뿐 예측이 아니에요."],
    tval: ["t값", "결과가 우연이 아닐 정도예요. 대략 2보다 크거나 −2보다 작으면 우연일 가능성이 낮다고 봐요."],
    lead: ["선행 기간", "점수를 매긴 뒤 몇 거래일 동안의 수익으로 성적을 쟀는지예요. 20거래일은 약 한 달이에요."],
    regime: ["국면(확대·중립·축소)", "순유동성이 최근 크게 늘었는지(확대)·줄었는지(축소)·그 사이인지(중립)를 미리 정한 규칙으로 나눈 거예요."],
    grade: ["신뢰 등급(A~D)", "A = 사전 기준 채택·시험 픽 200개 이상, B = 채택·50개 이상, C = 검증만 통과, D = 미통과예요. 실물경제 자료가 120일 넘게 묵었으면 한 단계 내려요."],
    nsamp: ["표본 수", "통계를 낸 사례 수예요. 50개 이상은 쓸 만, 30~50개는 방향만, 15~30개는 참고, 15개 미만은 믿기 어려워요."],
    gdelt: ["뉴스 보도량(GDELT)", "전 세계 공개 뉴스에서 그 주제 기사가 차지하는 비중이에요. 1.0배 = 평소(지난 180일 평균)만큼, 1.5배 이상이면 평소보다 눈에 띄게 많이 보도된 거예요."],
    bounce: ["만기 후 상승 비율", "과거 분기 만기 뒤 정한 기간의 수익이 플러스였던 비율이에요. 조건 없는 과거 평균이라 50% 근처면 동전 던지기와 비슷해요."],
    es: ["이벤트 스터디", "같은 종류의 날(여기서는 옵션 만기일) 전후 수익을 여러 번 모아 평균을 낸 분석이에요."],
    tech: ["기술 순위(주가 흐름)", "이 사이트 테마 화면의 산식(주가 흐름)으로 매긴 테마 순위예요."],
    wf: ["워크포워드", "해마다 그 전까지의 자료로만 규칙을 다시 고르고 바로 다음 해에 시험해 이어 붙이는 방식이에요. 미래 자료를 보고 고르는 일을 막아요(여기서는 2016~2020년을 한 해씩)."],
    hold: ["숨긴 과거 구간", "규칙을 고를 때 전혀 보지 않고 숨겨 둔 기간(여기서는 2005~2011년)이에요. 마지막에 1등 조합 하나만 딱 한 번 시험해서 과거에 끼워 맞춘 규칙을 걸러내요."],
    inter: ["교집합", "여러 조건이 동시에 맞는 테마만 고르는 거예요. 예: 실물경제가 강하면서 주가는 아직 덜 오른 테마.", "inter",
      "조건을 하나씩 따로 보면 후보가 많지만, 셋이 겹치는 곳(가운데)은 몇 개 안 돼요. 대신 표본이 작아져서 신뢰구간이 넓어지는 점을 같이 봐야 해요."],
    pval: ["p값", "실제로는 효과가 없는데 이만큼 좋은 결과가 우연히 나올 확률이에요. 작을수록 우연이 아닐 가능성이 커요. 이 연구는 0.025 미만을 합격 기준으로 미리 정했어요."],
    base: ["기준선", "아무 테마나 같은 기간 들고 있었을 때의 성적이에요. 고른 테마가 이것보다 나아야 '고르는 실력'이라고 볼 수 있어요."],
    champ: ["챔피언", "워크포워드 기준을 넘은 조합 가운데 초과수익이 가장 큰 1개예요. 숨긴 과거 합격 시험은 이 하나만 해요(여러 개를 시험하면 우연히 붙는 게 섞여요)."],
    /* ── 2026-12-16 E-1 새 말 ── */
    econind: ["실물경제 지표", "공장 가동·주문·수출·고용·주택 착공·소매 판매처럼 실제 경제 활동을 숫자로 잰 공식 통계예요. 대부분 한 달 단위로 몇 주 늦게 발표돼서, 이 사이트는 '발표된 날' 이후에만 그 숫자를 써요(아직 발표 안 된 미래 숫자를 미리 보지 않게).", "econind",
      "10월 주택 착공은 11월 중순에 발표돼요. 그래서 11월 초의 판단에는 9월 숫자까지만 들어가요."],
    leadfind: ["선행 발굴", "실물경제는 먼저 좋아지기 시작했는데 주가는 아직 반응하지 않은 테마를 찾는 거예요. 그 뒤 주가가 기술적으로 반등하기 시작하면 '실물이 받쳐 주는 반등'일 수 있어요. 개념일 뿐 늘 맞지는 않아서, 테마마다 과거에 실제로 그랬는지 따로 검증해요(테마 이름 옆 '선행지표 특성 ⓘ').", "leadfind",
      "주택 착공·건설지출이 바닥에서 돌아섰는데 주택건설주는 아직 바닥권 → 주가가 20일선을 되찾는 반등 신호가 나오면 후보가 돼요."],
    liq: ["유동성", "금융시장에 도는 돈의 양이에요. 이 사이트는 연준 총자산에서 재무부 통장(TGA)과 역레포를 뺀 '순유동성'으로 재요. 늘면 주식 같은 위험자산에 우호적이라고들 하지만, 테마마다 반응 시차가 달라요.", "liq"],
    optflow: ["옵션 수급", "옵션 시장에서 어느 가격대·어느 방향(오를 쪽 콜/내릴 쪽 풋)으로 계약이 몰렸는지예요. 미결제약정이 몰린 가격대(콜 벽·풋 벽), 풋/콜 비율, 딜러 감마 추정으로 봐요. 이 사이트에서 앞날을 맞히는 힘은 아직 검증 중이에요.", "optflow"],
    leadlag: ["선행·후행", "두 흐름 중 하나가 먼저 움직이고(선행) 다른 하나가 뒤따라오는(후행) 관계예요. 같이 움직이는 것(상관)과 먼저 움직여서 다음을 맞히는 것(예측력)은 달라요 — 이 사이트는 '먼저 움직인 쪽이 나중 움직임을 실제로 맞혔는지'를 표본 외에서 따로 재요.", "leadlag"],
    coinc: ["동행", "두 흐름이 거의 같은 때 같이 움직여서 어느 쪽이 먼저라고 말하기 어려운 경우예요. 같이 움직여도 앞날을 맞히는 데는 도움이 안 될 수 있어요.", "leadlag"],
    unclear: ["불명확", "검증에서 어느 쪽이 먼저인지 통계적으로 확인되지 않은 경우예요. 흔히 알려진 산업 특성과 다를 수 있고, 표본이 쌓이면 바뀔 수 있어요."],
    reverse: ["악재 선반영", "실물경제 숫자는 아직 나쁜데 주가가 먼저 바닥을 찍고 오르는 현상이에요. 주식시장은 앞날을 미리 반영하기 때문에 주택·반도체·철강·화학·해운 같은 경기민감 업종에서 자주 이야기돼요. 이 사이트는 테마별로 과거에 정말 그랬는지 따로 검증해요.", "reverse",
      "모기지 금리가 정점을 찍을 무렵 주택건설주가 먼저 바닥을 다지고, 착공·판매 숫자는 몇 달 뒤에야 바닥을 확인하는 경우가 있어요."],
    bottom: ["경기 바닥 발굴", "실물경제가 최하위권이어도 악화 속도가 줄고 주가가 바닥을 지키는 테마를 찾는 연구 후보예요. 검증을 통과하기 전에는 매수 신호가 아니라 '살펴볼 후보'예요.", "reverse"],
    mregime: ["시장 국면", "나스닥100(QQQ)이 20일선·60일선 위에 있는지로 나눈 4단계예요. 강세장 = 20일선 위 + 20일선이 60일선 위 + 20일선 상승 · 약세장 = 20일선·60일선 모두 아래 · 주의장 = 20일선 아래지만 60일선 위 · 나머지 = 중립장이에요. 국면은 매수 판정의 감점·제한에 쓰여요.", "mregime",
      "잠깐 눌린 날도, 큰 하락 직전도 '20일선 아래·60일선 위'면 똑같이 주의장이에요. 이 둘을 가를 수 있는지 2012년 이후 자료로 따로 재검증했어요(연구 자료)."]
  };

  /* ── 개념 그림(가벼운 SVG) — 색은 정체를 나타낸다: 실물경제 초록 · 주가 파랑 · 반등 신호 노랑 · 유동성 청록.
     글자는 본문 색(그래프 색을 글자에 쓰지 않음). 모든 그림 아래 '개념 설명용 가상 그래프'를 적는다. ── */
  const W = 320, H = 178, B = 142;   // 너비·높이·바닥선 y
  const svg = (lab, body, h) => `<svg viewBox="0 0 ${W} ${h || H}" class="gl-svg" role="img" aria-label="${esc(lab)}">${body}</svg>`;
  const tx = (x, y, s, o) => `<text x="${x}" y="${y}"${o && o.a ? ` text-anchor="${o.a}"` : ""} class="gl-t${o && o.m ? " gl-tm" : ""}${o && o.b ? " gl-tb" : ""}">${esc(s)}</text>`;
  const axis = `<line x1="14" x2="306" y1="${B}" y2="${B}" class="gl-ax"/>`;
  const key = items => `<div class="gl-key">${items.map(([c, s]) => `<span><i class="gl-k ${c}"></i>${esc(s)}</span>`).join("")}</div>`;
  const FIG = {
    leadfind: () => ({
      title: "선행 발굴이 찾는 이상적인 흐름",
      sub: "실물경제가 주가보다 먼저 회복하는 가상의 사례",
      svg: svg("실물경제가 먼저 바닥을 지나 오르고, 주가는 음영 구간 동안 반응하지 않다가 노란 점(기술적 반등)부터 따라 오르는 가상 그래프",
        `<rect x="92" y="26" width="92" height="${B - 26}" class="gl-zone"/>${tx(138, 21, "선행 발굴 구간", { a: "middle", b: 1 })}
         <line x1="184" x2="184" y1="26" y2="${B}" class="gl-dash"/>${axis}
         <path d="M14,48 C40,62 66,116 92,118 C122,120 140,92 170,74 C210,52 260,40 306,34" class="gl-l gl-e"/>
         <path d="M14,40 C44,52 76,100 104,114 C126,124 150,130 172,129 C192,128 214,108 240,88 C266,70 288,58 306,52" class="gl-l gl-p"/>
         <circle cx="184" cy="126" r="6" class="gl-sig"/>${tx(192, 139, "기술적 반등")}
         ${tx(138, 139, "주가 미반영", { a: "middle", m: 1 })}
         ${tx(306, 24, "실물경제", { a: "end" })}${tx(306, 68, "주가", { a: "end" })}
         ${tx(48, 157, "경기 악화", { a: "middle" })}${tx(112, 157, "실물경제 회복", { a: "middle" })}${tx(262, 157, "주가 회복", { a: "middle" })}
         ${tx(160, 172, "시간 →", { a: "middle", m: 1 })}`),
      foot: `${key([["gl-ke", "실물경제"], ["gl-kp", "주가"], ["gl-ks", "반등 신호"], ["gl-kz", "선행 발굴 구간"]])}
        <ol class="gl-flow"><li>경기 악화</li><li>실물경제 먼저 회복</li><li>주가 미반영 구간(음영)</li><li>기술적 반등 신호(노란 점)</li><li>주가 회복</li></ol>`
    }),
    reverse: () => ({
      title: "악재 선반영 — 주가가 먼저 바닥",
      sub: "실물경제 숫자는 아직 나쁜데 주가가 먼저 돌아서는 가상의 사례",
      svg: svg("주가가 먼저 바닥을 찍고 오르는 동안 실물경제는 음영 구간 내내 더 나빠지다가 나중에 바닥을 지나는 가상 그래프",
        `<rect x="96" y="26" width="100" height="${B - 26}" class="gl-zone"/>${tx(146, 21, "악재 선반영 구간", { a: "middle", b: 1 })}
         <line x1="96" x2="96" y1="26" y2="${B}" class="gl-dash"/>${axis}
         <path d="M14,52 C50,60 100,96 140,118 C160,128 180,131 196,129 C230,122 270,86 306,66" class="gl-l gl-e"/>
         <path d="M14,40 C44,54 70,112 96,121 C120,127 150,98 180,82 C220,62 270,52 306,44" class="gl-l gl-p"/>
         <circle cx="96" cy="121" r="6" class="gl-sig"/>${tx(104, 137, "바닥 방어")}
         ${tx(306, 32, "주가", { a: "end" })}${tx(318, 106, "실물경제", { a: "end" })}
         ${tx(34, 157, "경기 악화", { a: "middle" })}${tx(100, 157, "주가 바닥", { a: "middle" })}${tx(204, 157, "실물경제 바닥", { a: "middle" })}
         ${tx(160, 172, "시간 →", { a: "middle", m: 1 })}`),
      foot: `${key([["gl-kp", "주가"], ["gl-ke", "실물경제"], ["gl-ks", "주가 바닥 신호"], ["gl-kz", "악재 선반영 구간"]])}
        <p class="gl-mut">이럴 때 '실물경제 하위권'만 보고 나쁘게 판단하면 늦어요. 그래서 이 사이트는 테마마다 주가와 실물경제 중 누가 먼저 바닥을 찍었는지 따로 재요.</p>`
    }),
    liq: () => ({
      title: "순유동성 = 연준 자산 − 재무부 통장 − 역레포",
      sub: "숫자는 모양을 보여 주려는 예시예요",
      svg: svg("연준 총자산 막대에서 재무부 통장과 역레포를 빼면 순유동성 막대가 남는 가상 그래프",
        `${tx(14, 30, "연준 총자산")}<rect x="96" y="20" width="210" height="16" rx="3" class="gl-bar"/>
         ${tx(14, 62, "− 재무부 통장")}<rect x="258" y="52" width="48" height="16" rx="3" class="gl-bar2"/>
         ${tx(14, 94, "− 역레포")}<rect x="224" y="84" width="34" height="16" rx="3" class="gl-bar2"/>
         <line x1="96" x2="306" y1="114" y2="114" class="gl-ax"/>
         ${tx(14, 136, "= 순유동성", { b: 1 })}<rect x="96" y="126" width="128" height="16" rx="3" class="gl-liq"/>
         <line x1="224" x2="224" y1="20" y2="146" class="gl-dash"/>${tx(160, 165, "재무부 통장·역레포가 늘면 시장에 도는 돈(청록)이 줄어요", { a: "middle", m: 1 })}`, 172),
      foot: `<p class="gl-mut">연준이 돈을 풀어도(자산 ↑) 재무부가 세금·국채로 돈을 거둬 통장에 쌓거나(TGA ↑) 금융기관이 연준에 맡기면(역레포 ↑) 시장의 돈은 그만큼 줄어요.</p>`
    }),
    gamma: () => ({
      title: "감마 전환 가격 위·아래의 흔들림",
      sub: "흔히 하는 설명을 그린 가상 그래프 — 이 사이트에서 검증된 규칙은 아니에요",
      svg: svg("주가가 감마 전환 가격 위에서는 작게 출렁이고 아래로 내려가면 크게 출렁이는 가상 그래프",
        `<line x1="14" x2="306" y1="84" y2="84" class="gl-dash"/>${tx(306, 79, "감마 전환 가격(추정)", { a: "end", m: 1 })}
         <path d="M14,52 L30,46 L44,56 L58,48 L72,57 L86,49 L100,58 L114,50 L128,60 L142,56 L156,70 L170,92 L184,118 L198,96 L212,132 L226,100 L240,136 L254,104 L268,128 L282,98 L296,122 L306,108" class="gl-l gl-p"/>
         ${tx(14, 30, "감마 +: 딜러가 반대로 매매 → 출렁임 작게")}${tx(306, 158, "감마 −: 같은 방향 매매 → 출렁임 크게", { a: "end" })}`, 166),
      foot: `<p class="gl-mut">딜러의 실제 포지션은 공개되지 않아요. 그래서 감마·전환 가격은 '가정에 따른 추정'으로만 표시해요.</p>`
    }),
    optflow: () => ({
      title: "옵션 수급 — 행사가별 미결제약정",
      sub: "콜(위)·풋(아래)이 가장 많이 몰린 가격이 콜 벽·풋 벽 · 숫자는 예시",
      svg: svg("행사가별로 위쪽 막대는 콜, 아래쪽 막대는 풋 미결제약정이고 가장 긴 막대가 각각 콜 벽과 풋 벽인 가상 그래프",
        (() => {
          const S = [90, 95, 100, 105, 110, 115, 120], C = [8, 14, 22, 30, 52, 26, 18], P = [20, 48, 34, 24, 12, 8, 6];
          const x = i => 40 + i * 40, mid = 92;
          return `<line x1="14" x2="306" y1="${mid}" y2="${mid}" class="gl-ax"/>`
            + S.map((s, i) => `<rect x="${x(i) - 9}" y="${mid - C[i]}" width="18" height="${C[i]}" rx="2" class="gl-bar"/><rect x="${x(i) - 9}" y="${mid + 1}" width="18" height="${P[i]}" rx="2" class="gl-bar2"/>${tx(x(i), 162, s, { a: "middle", m: 1 })}`).join("")
            + `${tx(x(4), mid - 58, "콜 벽", { a: "middle", b: 1 })}${tx(x(1) - 13, mid + 46, "풋 벽", { a: "end", b: 1 })}`
            + `<line x1="${x(2) + 16}" x2="${x(2) + 16}" y1="22" y2="148" class="gl-dash"/>${tx(x(2) + 12, 30, "지금 주가", { a: "end" })}`
            + `${tx(14, 14, "위 = 콜(오를 쪽) · 아래 = 풋(내릴 쪽)", { m: 1 })}${tx(160, 178, "행사가 →", { a: "middle", m: 1 })}`;
        })(), 182),
      foot: `${key([["gl-kb", "콜 미결제약정"], ["gl-kb2", "풋 미결제약정"]])}<p class="gl-mut">벽이 저항·지지처럼 작동한다는 말이 있지만, 이 사이트에서는 아직 예측력을 검증 중이에요.</p>`
    }),
    inter: () => ({
      title: "교집합 — 조건이 모두 겹치는 곳",
      sub: "세 조건을 동시에 만족하는 테마만 남겨요",
      svg: svg("세 원(실물경제 강함, 주가 아직 덜 오름, 유동성·옵션 우호)이 겹치는 가운데가 교집합인 그림",
        `<circle cx="128" cy="70" r="50" class="gl-c1"/><circle cx="192" cy="70" r="50" class="gl-c2"/><circle cx="160" cy="118" r="50" class="gl-c3"/>
         ${tx(92, 52, "실물경제", { a: "middle" })}${tx(92, 66, "강함", { a: "middle" })}
         ${tx(228, 52, "주가 아직", { a: "middle" })}${tx(228, 66, "덜 오름", { a: "middle" })}
         ${tx(160, 150, "유동성·옵션", { a: "middle" })}${tx(160, 164, "우호", { a: "middle" })}
         ${tx(160, 92, "교집합", { a: "middle", b: 1 })}`, 176),
      foot: `<p class="gl-mut">조건이 늘수록 후보는 줄고 표본도 작아져요. 그래서 교집합 결과는 표본 수·신뢰구간과 같이 봐야 해요.</p>`
    }),
    ci: () => ({
      title: "신뢰구간이 50%를 품는지 보세요",
      sub: "점 = 적중률, 가로 막대 = 95% 구간 · 숫자는 예시",
      svg: svg("표본 30개 58%는 구간이 50%를 품고, 표본 300개 62%는 구간이 50%보다 위에 있는 가상 그래프",
        (() => {
          const X = v => 30 + (v - 30) / 50 * 270;
          return `<line x1="${X(50)}" x2="${X(50)}" y1="18" y2="120" class="gl-dash"/>${tx(X(50), 132, "50% = 동전 던지기", { a: "middle", m: 1 })}
            ${tx(14, 36, "표본 30개 · 58%")}<line x1="${X(46)}" x2="${X(70)}" y1="48" y2="48" class="gl-err"/><circle cx="${X(58)}" cy="48" r="5" class="gl-dot"/>${tx(306, 66, "50%를 품음 → 우연과 구분 안 됨", { a: "end", m: 1 })}
            ${tx(14, 84, "표본 300개 · 62%")}<line x1="${X(56)}" x2="${X(67)}" y1="96" y2="96" class="gl-err"/><circle cx="${X(62)}" cy="96" r="5" class="gl-dot"/>${tx(306, 114, "50%보다 위 → 우연보다 나음", { a: "end", m: 1 })}
            ${[30, 40, 50, 60, 70, 80].map(v => tx(X(v), 150, v + "%", { a: "middle", m: 1 })).join("")}`;
        })(), 156),
      foot: `<p class="gl-mut">같은 60% 근처라도 표본이 적으면 구간이 넓어 '진짜 실력'인지 알 수 없어요. 이 사이트는 표본 50개 이상·구간이 50%를 넘는지를 함께 봐요.</p>`
    }),
    econind: () => ({
      title: "발표 시점 — 아직 안 나온 숫자는 쓰지 않아요",
      sub: "월간 지표의 예(주택 착공)",
      svg: svg("10월 활동이 11월 중순에 발표되고, 사이트는 발표일부터만 그 숫자를 쓰는 시간 막대 그림",
        `<line x1="14" x2="306" y1="70" y2="70" class="gl-ax"/>
         <rect x="24" y="56" width="96" height="28" rx="4" class="gl-bar2"/>${tx(72, 74, "10월 활동", { a: "middle" })}
         ${tx(72, 104, "실제로 일어난 달", { a: "middle", m: 1 })}
         <circle cx="196" cy="70" r="7" class="gl-sig"/>${tx(196, 46, "11월 중순 발표", { a: "middle", b: 1 })}
         <line x1="204" x2="300" y1="70" y2="70" class="gl-l gl-e"/>${tx(252, 92, "이날부터 사용", { a: "middle" })}
         <line x1="124" x2="188" y1="70" y2="70" class="gl-dash"/>${tx(156, 122, "이 사이엔 아직 모름", { a: "middle", m: 1 })}`, 132),
      foot: `<p class="gl-mut">과거를 시험할 때도 그날 실제로 발표돼 있던 숫자만 써요(미래 정보 참조 방지). 나중에 수정된 값으로 과거를 다시 쓰지 않아요.</p>`
    }),
    leadlag: () => ({
      title: "선행·후행·동행",
      sub: "같은 모양이 시차를 두고 나타나는 가상의 사례",
      svg: svg("초록 선이 먼저 고점을 찍고 파란 선이 시차를 두고 뒤따라 고점을 찍는 가상 그래프",
        `${axis}
         <path d="M14,120 C50,118 80,40 110,38 C140,36 160,110 200,118 C240,124 270,110 306,104" class="gl-l gl-e"/>
         <path d="M14,126 C60,126 110,50 170,46 C210,44 230,112 260,120 C280,124 296,120 306,118" class="gl-l gl-p"/>
         <line x1="110" x2="110" y1="30" y2="${B}" class="gl-dash"/><line x1="170" x2="170" y1="30" y2="${B}" class="gl-dash"/>
         <line x1="114" x2="166" y1="24" y2="24" class="gl-arr"/>${tx(140, 18, "시차", { a: "middle", b: 1 })}
         ${tx(104, 30, "먼저(선행)", { a: "end" })}${tx(178, 40, "뒤따름(후행)")}${tx(160, 162, "시간 →", { a: "middle", m: 1 })}`, 168),
      foot: `${key([["gl-ke", "먼저 움직인 흐름"], ["gl-kp", "뒤따른 흐름"]])}<p class="gl-mut">두 선이 시차 없이 같이 움직이면 '동행', 검증에서 순서를 확인하지 못하면 '불명확'이라고 적어요.</p>`
    }),
    mregime: () => ({
      title: "시장 국면 — 20일선·60일선으로 나누기",
      sub: "나스닥100 가격(파랑)과 두 이동평균선의 가상 모양",
      svg: svg("가격이 두 선 위면 강세장, 20일선 아래지만 60일선 위면 주의장, 둘 다 아래면 약세장인 가상 그래프",
        `<rect x="104" y="24" width="64" height="${B - 24}" class="gl-zone"/><rect x="168" y="24" width="70" height="${B - 24}" class="gl-zone2"/>
         ${tx(58, 20, "강세", { a: "middle", b: 1 })}${tx(136, 20, "주의", { a: "middle", b: 1 })}${tx(203, 20, "약세", { a: "middle", b: 1 })}${tx(274, 20, "회복", { a: "middle", b: 1 })}
         ${axis}
         <path d="M14,92 C60,80 100,62 130,62 C160,64 190,84 220,96 C250,104 280,100 306,92" class="gl-ma60"/>
         <path d="M14,74 C60,58 96,46 120,52 C150,62 180,92 214,106 C244,112 274,94 306,80" class="gl-ma20"/>
         <path d="M14,66 C50,46 84,36 104,52 C124,70 146,78 168,96 C190,116 214,128 238,118 C262,98 282,74 306,64" class="gl-l gl-p"/>
         ${tx(306, 52, "가격", { a: "end" })}${tx(14, 158, "― 20일선(점선) · ― 60일선(회색)", { m: 1 })}`, 166),
      foot: `<ul class="gl-ul"><li><b>강세장</b> — 가격이 20일선 위 + 20일선이 60일선 위 + 20일선이 오르는 중</li><li><b>주의장</b> — 20일선 아래지만 60일선 위</li><li><b>약세장</b> — 20일선·60일선 모두 아래</li><li><b>중립장</b> — 그 밖</li></ul>`
    })
  };

  /* ── 상자 하나를 모든 곳이 같이 쓴다 ── */
  const ST = { b: null, k: null, sheet: false };
  function css() {
    if (document.getElementById("glCss")) return;
    const s = document.createElement("style");
    s.id = "glCss";
    s.textContent = `
#glTip{position:fixed;z-index:9999;background:var(--surface,#fff);color:var(--ink,#111);border:1px solid var(--line,#e5e7eb);border-radius:12px;box-shadow:var(--shadow,0 8px 28px rgba(0,0,0,.18));padding:10px 12px 12px;font-size:12.5px;line-height:1.65;overflow:auto;overscroll-behavior:contain;-webkit-overflow-scrolling:touch}
#glTip.gl-pop{max-height:min(72vh,620px)}
#glTip.gl-sheet{left:8px!important;right:8px;bottom:8px;top:auto!important;width:auto!important;max-height:78vh;border-radius:14px}
#glTip .gl-h{display:flex;align-items:flex-start;gap:8px;position:sticky;top:-10px;background:inherit;padding:2px 0 4px;margin-top:-2px}
#glTip .gl-h b{flex:1;font-size:13.5px}
#glTip .gl-x{font:inherit;font-size:18px;line-height:1;min-width:36px;min-height:32px;border:1px solid var(--line,#e5e7eb);background:var(--surface2,#fafafa);color:var(--ink,#111);border-radius:999px;cursor:pointer}
#glTip p{margin:4px 0 8px}
#glTip .gl-ex{background:var(--surface2,#fafafa);border-left:3px solid var(--line,#e5e7eb);padding:6px 8px;border-radius:6px}
#glTip .gl-mut,#glTip .gl-tm{color:var(--muted,#6b7280)}
#glTip figure{margin:8px 0 4px}
#glTip .gl-ft{font-weight:700;font-size:12.5px}
#glTip .gl-fs{display:block;color:var(--muted,#6b7280);font-size:11.5px}
#glTip .gl-svg{display:block;width:100%;height:auto;margin:6px 0 2px;color:var(--ink,#111)}
#glTip .gl-cap{font-size:11px;color:var(--muted,#6b7280);text-align:right;margin:0}
.gl-fig{--g-econ:#16a34a;--g-px:#2563eb;--g-sig:#eab308;--g-liq:#db2777;--g-opt:#ea580c;--g-ring:var(--surface,#fff)}
html[data-theme="dark"] .gl-fig{--g-px:#3b82f6}
.gl-svg .gl-t{font-size:10.5px;fill:currentColor}
.gl-svg .gl-tm{fill:var(--muted,#6b7280)}
.gl-svg .gl-tb{font-weight:700}
.gl-svg .gl-ax{stroke:var(--line,#d1d5db);stroke-width:1}
.gl-svg .gl-dash{stroke:var(--muted,#6b7280);stroke-width:1.2;stroke-dasharray:4 3;fill:none}
.gl-svg .gl-zone{fill:currentColor;opacity:.08}
.gl-svg .gl-zone2{fill:currentColor;opacity:.14}
.gl-svg .gl-l{fill:none;stroke-width:2.6;stroke-linecap:round;stroke-linejoin:round}
.gl-svg .gl-e{stroke:var(--g-econ)}
.gl-svg .gl-p{stroke:var(--g-px)}
.gl-svg .gl-sig{fill:var(--g-sig);stroke:var(--g-ring);stroke-width:2}
.gl-svg .gl-bar{fill:var(--g-px);opacity:.85}
.gl-svg .gl-bar2{fill:var(--muted,#9ca3af);opacity:.55}
.gl-svg .gl-liq{fill:var(--g-liq)}
.gl-svg .gl-c1{fill:var(--g-econ);opacity:.22;stroke:var(--g-econ);stroke-width:1.5}
.gl-svg .gl-c2{fill:var(--g-px);opacity:.18;stroke:var(--g-px);stroke-width:1.5}
.gl-svg .gl-c3{fill:var(--g-liq);opacity:.18;stroke:var(--g-liq);stroke-width:1.5}
.gl-svg .gl-err{stroke:currentColor;stroke-width:2;stroke-linecap:round}
.gl-svg .gl-dot{fill:var(--g-px);stroke:var(--g-ring);stroke-width:2}
.gl-svg .gl-arr{stroke:currentColor;stroke-width:1.4}
.gl-svg .gl-ma20{fill:none;stroke:currentColor;stroke-width:1.6;stroke-dasharray:3 3}
.gl-svg .gl-ma60{fill:none;stroke:var(--muted,#9ca3af);stroke-width:2}
#glTip .gl-key{display:flex;flex-wrap:wrap;gap:4px 12px;font-size:11.5px;margin:2px 0 4px}
#glTip .gl-key span{display:inline-flex;align-items:center;gap:5px}
#glTip .gl-k{display:inline-block;width:14px;height:4px;border-radius:2px}
#glTip .gl-ke{background:var(--g-econ)}#glTip .gl-kp{background:var(--g-px)}#glTip .gl-kb{background:var(--g-px);height:8px}#glTip .gl-kb2{background:var(--muted,#9ca3af);height:8px;opacity:.6}
#glTip .gl-ks{background:var(--g-sig);width:9px;height:9px;border-radius:50%}
#glTip .gl-kz{background:currentColor;opacity:.12;height:10px}
#glTip .gl-flow{margin:4px 0 6px;padding-left:20px;font-size:12px}
#glTip .gl-flow li::marker{font-weight:700}
#glTip .gl-ul{margin:4px 0 6px;padding-left:18px}
#glTip .gl-badge{display:inline-block;font-size:10.5px;border:1px solid var(--line,#e5e7eb);border-radius:999px;padding:0 7px;margin-left:4px;color:var(--muted,#6b7280);vertical-align:1px}
.gl-term{font:inherit;color:inherit;background:none;border:0;padding:0;margin:0;cursor:help;text-decoration:underline dotted;text-underline-offset:3px;text-decoration-thickness:1px}
.gl-term:focus-visible{outline:2px solid var(--buy,#2563eb);outline-offset:1px;border-radius:2px}
.gl-ms{display:flex;flex-wrap:wrap;align-items:center;gap:4px 5px;margin:4px 0 6px;font-size:12px}
.gl-ms-h{color:var(--muted,#6b7280);margin-right:2px}
.gl-ms-c{display:flex;flex-wrap:wrap;gap:4px;width:100%}
.gl-msb,.gl-msc{font:inherit;font-size:11.5px;line-height:1.2;min-height:28px;padding:3px 9px;border-radius:999px;border:1px solid var(--line,#e5e7eb);background:var(--surface,#fff);color:var(--ink,#111);cursor:pointer}
.gl-msb{font-weight:600;background:var(--surface2,#f6f7f9)}
.gl-msb.on,.gl-msc.on{background:var(--buy,#2563eb);border-color:var(--buy,#2563eb);color:#fff}
.gl-msc:not(.on){color:var(--muted,#6b7280)}
.gl-msb:focus-visible,.gl-msc:focus-visible{outline:2px solid var(--buy,#2563eb);outline-offset:1px}
.gl-pv{font-size:12px;line-height:1.5;margin:3px 0 6px;padding:4px 9px;border-radius:8px;background:var(--surface2,#f6f7f9);border:1px solid var(--line,#e5e7eb)}
#ecTab svg rect[class*="hit"],#ecTab svg rect[class*="hv"]{cursor:pointer}`;
    document.head.appendChild(s);
  }
  function box() {
    css();
    let t = document.getElementById("glTip");
    if (!t) {
      t = document.createElement("div");
      t.id = "glTip"; t.hidden = true;
      t.setAttribute("role", "dialog");
      document.body.appendChild(t);
    }
    return t;
  }
  function place(t, b) {
    const vw = document.documentElement.clientWidth || window.innerWidth, vh = window.innerHeight;
    ST.sheet = vw < 560;
    t.className = "gl-fig " + (ST.sheet ? "gl-sheet" : "gl-pop");
    if (ST.sheet) { t.style.left = t.style.top = t.style.width = ""; return; }
    const w = Math.min(380, vw - 24), r = b.getBoundingClientRect();
    t.style.width = w + "px";
    t.style.left = Math.max(12, Math.min(r.left, vw - w - 12)) + "px";
    t.style.top = "8px";
    const h = t.offsetHeight;
    t.style.top = (r.bottom + 6 + h <= vh - 8 ? r.bottom + 6 : r.top - 6 - h >= 8 ? r.top - 6 - h : Math.max(8, vh - 8 - h)) + "px";
  }
  function open(b, html, label) {
    const t = box();
    t.innerHTML = html;
    if (!t.querySelector(".gl-x")) t.insertAdjacentHTML("afterbegin", `<div class="gl-h"><b></b><button type="button" class="gl-x" aria-label="닫기">×</button></div>`);
    t.setAttribute("aria-label", label || "용어 풀이");
    t.hidden = false;
    t.scrollTop = 0;
    place(t, b);
    ST.b = b; ST.k = null;
  }
  function hide() {
    const t = document.getElementById("glTip");
    if (t && !t.hidden) t.hidden = true;
    ST.b = null; ST.k = null;
  }
  function figHtml(k) {
    const f = FIG[k] && FIG[k]();
    if (!f) return "";
    return `<figure><div class="gl-ft">${esc(f.title)}</div><span class="gl-fs">${esc(f.sub)}</span>${f.svg}
      <p class="gl-cap">개념 설명용 가상 그래프 · 실제 자료 아님</p>${f.foot || ""}</figure>`;
  }
  function termHtml(k) {
    const g = TERMS[k];
    return `<div class="gl-h"><b>${esc(g[0])}</b><button type="button" class="gl-x" aria-label="닫기">×</button></div>
      <p>${esc(g[1])}</p>${g[2] ? figHtml(g[2]) : ""}${g[3] ? `<p class="gl-ex"><b>사례</b> ${esc(g[3])}</p>` : ""}`;
  }
  function show(b) {
    const k = b && b.dataset && b.dataset.term;
    if (!k || !TERMS[k]) return;
    open(b, termHtml(k), TERMS[k][0]);
    ST.k = k;
  }
  /* 캡처 단계에서 먼저 받아 전파를 멈춘다 — 표 행 클릭(테마 선택 등)이 같이 일어나지 않게. */
  document.addEventListener("click", e => {
    const t = e.target;
    if (!t || !t.closest) return;
    if (ST.b && ST.b.contains && ST.b.contains(t)) { e.preventDefault(); e.stopPropagation(); hide(); return; }   // 같은 것을 다시 누르면 닫기
    /* 내용을 다른 파일이 만드는 상자(예: econ.js의 테마 '선행지표 특성 ⓘ') — window.GLP[이름](누른 요소)가 GL.open을 부른다.
       클릭 처리를 여기 한 곳에 모아 두 파일의 실행 순서와 상관없이 '같은 것 다시 누르면 닫기'가 똑같이 동작한다. */
    const p = t.closest("[data-glp]");
    const pf = p && (window.GLP || {})[p.dataset.glp];
    if (pf) {
      e.preventDefault(); e.stopPropagation();
      const id = "p:" + p.dataset.glp + ":" + (p.dataset.glk || "");
      if (ST.b && ST.k === id && !document.documentElement.contains(ST.b)) { hide(); return; }
      pf(p); ST.k = id; return;
    }
    const b = t.closest("[data-term]");
    if (b) {
      e.preventDefault(); e.stopPropagation();
      /* 화면이 새 자료로 다시 그려져 단추가 바뀌었어도(같은 말) 다시 누르면 닫는다 */
      if (ST.b && ST.k === b.dataset.term && !document.documentElement.contains(ST.b)) { hide(); return; }
      show(b); return;
    }
    if (ST.b && (!t.closest("#glTip") || t.closest(".gl-x"))) hide();
  }, true);
  document.addEventListener("keydown", e => {
    if (e.key === "Escape" && ST.b) { const b = ST.b; hide(); if (b.focus) b.focus(); }
  });
  window.addEventListener("scroll", () => { if (ST.b && !ST.sheet) hide(); }, { passive: true });
  window.addEventListener("resize", () => { if (ST.b && !ST.sheet) hide(); });

  /* 단추 만들기: T("키", "보일 말") — 사전에 없으면 그냥 글자 */
  const T = (k, lab) => TERMS[k] ? `<button type="button" class="gl-term ec-term" data-term="${esc(k)}">${esc(lab || TERMS[k][0])}</button>` : esc(lab || k);
  /* 열린 상자의 내용만 바꾼다(자리·스크롤 유지) — 자료가 늦게 도착했을 때 */
  function update(html) {
    const t = document.getElementById("glTip");
    if (!t || t.hidden) return false;
    const st = t.scrollTop;
    t.innerHTML = html;
    t.scrollTop = st;
    /* 내용이 길어지면 자리를 다시 잡는다 — 짧은 '불러오는 중' 기준으로 단추 아래에 놓였던 상자가 화면 밑으로 잘리지 않게.
       단추가 화면 갱신으로 사라졌으면 지금 자리에서 화면 안으로만 끌어올린다. */
    if (!ST.sheet) {
      if (ST.b && document.documentElement.contains(ST.b)) place(t, ST.b);
      else { const vh = window.innerHeight || 800, h = t.offsetHeight, top = parseFloat(t.style.top) || 8; if (top + h > vh - 8) t.style.top = Math.max(8, vh - 8 - h) + "px"; }
    }
    return true;
  }
  const isOpen = () => !!ST.b;

  /* ── 테마 여러 개 고르기 단추(2026-12-16 F-U2) — econ.js·opex.js가 같이 쓴다(한 개만 고르던 드롭다운 대신).
     기본 = 그 그래프 순위 TOP5 · '전체' · '초기화'(모두 끔). 고른 것은 이번 방문 동안 화면을 다시 그려도 남는다.
     단추를 누르면 그 화면이 등록한 다시 그리기(GL.ms.on)를 부른다 — 판정·순위 계산과 무관(보여 줄 테마만 고른다). */
  const MS = {}, MSR = {};
  const msGet = (id, keys, top) => MS[id] ? MS[id].filter(k => keys.indexOf(k) >= 0) : keys.slice(0, top || 5);
  function msBar(ns, id, items, top) {
    css();
    top = top || 5;
    const keys = items.map(x => x[0]), sel = msGet(id, keys, top), isAll = !!MS[id] && sel.length === keys.length;
    return `<div class="gl-ms" data-msns="${esc(ns)}" data-msid="${esc(id)}" data-mstop="${top}" role="group" aria-label="그래프에 보일 테마 고르기">
      <span class="gl-ms-h">보일 테마 <b>${sel.length}</b>/${keys.length}</span>
      <button type="button" class="gl-msb${MS[id] ? "" : " on"}" data-ms="top" title="순위 위쪽 ${Math.min(top, keys.length)}개(기본)">TOP${Math.min(top, keys.length)}</button>
      <button type="button" class="gl-msb${isAll ? " on" : ""}" data-ms="all">전체 선택</button>
      <button type="button" class="gl-msb" data-ms="none" title="모두 끄고 하나씩 고르기">초기화</button>
      <span class="gl-ms-c">${items.map(([k, n]) => { const on = sel.indexOf(k) >= 0;
        return `<button type="button" class="gl-msc${on ? " on" : ""}" aria-pressed="${on}" data-ms="t" data-k="${esc(k)}">${esc(n)}</button>`; }).join("")}</span></div>`;
  }
  document.addEventListener("click", e => {
    const b = e.target && e.target.closest ? e.target.closest("[data-ms]") : null;
    const box = b && b.closest(".gl-ms");
    if (!box) return;
    const id = box.dataset.msid, ns = box.dataset.msns, top = +box.dataset.mstop || 5, a = b.dataset.ms;
    const keys = Array.prototype.map.call(box.querySelectorAll(".gl-msc"), x => x.dataset.k), cur = msGet(id, keys, top);
    if (a === "top") delete MS[id];
    else if (a === "all") MS[id] = keys.slice();
    else if (a === "none") MS[id] = [];
    else if (a === "t") { const k = b.dataset.k; MS[id] = cur.indexOf(k) >= 0 ? cur.filter(x => x !== k) : keys.filter(x => x === k || cur.indexOf(x) >= 0); }
    if (MSR[ns]) { try { MSR[ns](); } catch (er) { if (typeof console !== "undefined") console.error(er); } }
  });

  /* 그래프를 누르면 그 지점 값을 그래프 바로 아래에 적는다 — 마우스를 올릴 수 없는 휴대폰에서도 보이게(옵션·경제 탭 안).
     값은 그래프가 이미 가진 설명(<title>) 그대로다(새 계산 없음). */
  document.addEventListener("click", e => {
    const t = e.target;
    if (!t || !t.closest) return;
    const svg = t.closest("svg");
    if (!svg || !svg.closest("#ecTab") || t.closest("#glTip")) return;
    let el = t, ttl = null;
    for (; el && !ttl; el = el.parentNode) {
      ttl = Array.prototype.find.call(el.children || [], c => String(c.tagName).toLowerCase() === "title") || null;
      if (el === svg) break;
    }
    if (!ttl || !ttl.textContent.trim()) return;
    let out = svg.nextElementSibling;
    if (!out || !out.classList.contains("gl-pv")) {
      css();
      out = document.createElement("div");
      out.className = "gl-pv";
      out.setAttribute("aria-live", "polite");
      svg.parentNode.insertBefore(out, svg.nextSibling);
    }
    out.textContent = "📍 " + ttl.textContent.trim();
  });

  window.GL = { terms: TERMS, T, show, open, update, hide, isOpen, fig: figHtml, esc,
    ms: { bar: msBar, get: msGet, set: (id, arr) => { MS[id] = arr; }, on: (ns, fn) => { MSR[ns] = fn; } } };
})();
