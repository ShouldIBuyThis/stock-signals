/* help-video.js — 도움말 STEP 01~07 튜토리얼 '영상'(시안). 재생 버튼을 눌렀을 때만 받는 별도 파일.
   MP4·GIF 없이 HTML·CSS·SVG만 쓴다. 화면은 실제 사이트를 본뜬 독립 모형이라 실제 DOM·저장값·네트워크를 건드리지 않는다.
   모형 속 종목은 시연용 예시이고 적중률·가격 같은 숫자는 싣지 않는다(회색 막대로 가린다).
   전역: hxPlay(n) 재생 · hxThumb(n) 정지 장면(HTML 문자열) · HX_STEPS [{n,menu,title,sec,point,en}] */
(function () {
  "use strict";
  const W = window, D = document, SY = W.speechSynthesis;
  const EN = () => W.__LANG === "en" || D.documentElement.lang === "en";
  const T = (k, e) => EN() ? e : k;
  const B = w => `<i class="hxv-b" style="width:${w}em"></i>`;                 // 숫자 자리(시연이라 가림)
  const A = (s, n) => s === n ? " hxv-in" : "";                                // 이 상태에서 새로 나타난 요소
  const V = c => `<em class="hxv-v ${c}">${c === "g" ? T("✅ 검증", "✅ Verified") : c === "y" ? T("🟡 연구 후보", "🟡 Research") : T("⚪ 평소 수준", "⚪ Ordinary")}</em>`;
  const stk = c => T("종목" + c, "Stock " + c);
  const top = on => `<div class="hxv-top"><b>${T("지금이니?", "Is It Now?")}</b>${[T("테마랭킹", "Themes"), T("전체순위", "Ranking"), T("도움말", "Help"), T("옵션·경제", "Options·Macro")].map((t, i) => `<span class="hxv-tab${i === on ? " on" : ""}"${i === 3 ? ' data-k="te"' : ""}>${t}</span>`).join("")}</div>`;
  const row = (c, k, tk, nm, bd) => `<div class="hxv-r" data-k="${k}"><i class="hxv-d ${c}"></i><b>${tk}</b><span>${nm}</span>${bd || ""}</div>`;
  const grp = (c, k, hd, n, inner) => `<div class="hxv-g ${c}"><div class="hxv-gh" data-k="${k}">${hd} <small>${n}</small></div>${inner}</div>`;
  const kv = (k, l, v) => `<p data-k="${k}"><span class="hxv-l">${l}</span>${v}</p>`;
  const sec = (k, t, sub, cal, f) => `<div class="hxv-s${f ? " f" : ""}" data-k="${k}"><b>${t}</b><small>${sub || ""}</small>${cal ? `<em class="hxv-cal hxv-in">${cal}</em>` : ""}</div>`;
  const fold = (k, t, sub, open, c) => `<div class="hxv-s ${c || ""}" data-k="${k}"><b>${t}</b><small>${sub || ""}</small><u>${open ? "▴" : "▾"}</u></div>`;
  const seg = pro => `<span class="hxv-seg"><i${pro ? "" : ' class="on"'}>${T("초보자", "Beginner")}</i><i data-k="pro"${pro ? ' class="on"' : ""}>${T("전문가", "Expert")}</i></span>`;
  const ske = n => `<p class="hxv-sk">${Array(n).fill("<i></i>").join("")}</p>`;
  const bub = (me, h, c, k) => `<div class="hxv-bb${me ? " me" : ""}${c || ""}"${k ? ` data-k="${k}"` : ""}>${h}</div>`;
  const btn2 = (k, t, on, c) => `<span class="hxv-btn${on ? " on" : ""}${c || ""}" data-k="${k}">${t}</span>`;
  const today = () => `🚦 ${T("오늘의 신호", "Today")}`, oe = () => T("옵션·경제", "Options·Macro");
  const cmp = () => kv("cmp", T("평소와 비교", "Compare with usual"), B(3) + " → " + B(3)) + kv("n", T("표본·검증", "Sample · verification"), B(4));
  const pan = (h, tk, extra, c) => `<div class="hxv-pn${c}"><p>${h} · <small>${T("누르면 상세 카드로 이동", "tap to jump to the card")}</small></p>${row("", "", tk, T("예시 종목", "Demo stock"))}${extra || ""}</div>`;

  /* 대본 — sc: [길이(ms), 커서가 가리킬 곳, 누름(1), 그 뒤 화면 상태, 자막 ko, 자막 en] · r(s): 상태 s의 모형 화면 · th: 미리보기 상태 */
  const S = [
    { ko: ["매수 신호 활용법", "첫 화면 › 🚦 오늘의 신호", "신호 묶음에서 종목을 눌러 적중률·표본·진입 조건을 확인하는 법"],
      en: ["Using buy signals", "Home › 🚦 Today", "Tap a stock in a signal group to check its hit rate, sample size and entry conditions"], th: 1,
      r: s => top(0) + `<div class="hxv-h" data-k="t">${today()} <small>${T("종목을 누르면 자세히", "tap a stock for details")}</small></div>`
        + (s ? "" : `<div class="hxv-lg" data-k="lg">${V("g")}${V("y")}${V("n")}<small>${T("= 과거에 얼마나 믿을 만했나", "= how reliable it was")}</small></div>`)
        + grp("g", "g", `🟢 <b>${T("반등 신호", "Rebound signal")}</b>`, T("2종목", "2 stocks"),
          row("g", "a", stk("A"), T("볼밴 하단 망치형", "Hammer at lower Bollinger band"), V("g"))
          + (s ? `<div class="hxv-cd${A(s, 1)}">${cmp()}<p data-k="cs"><span class="hxv-l">${T("매매 참고", "Trading note")}</span>${B(3)}<span class="hxv-btn">📅 ${T("과거 발생 사례 보기", "Past cases")}</span></p></div>` : "")
          + row("g", "b", stk("B"), T("120일 지지선 반등", "Bounce at 120-day support"), V("n")))
        + (s ? "" : grp("b", "bl", `🔵 <b>${T("추세전환·상승 지속", "Trend reversal · continuation")}</b>`, T("1종목", "1 stock"), row("b", "", stk("C"), T("5·20일선 골든크로스", "5/20-day golden cross"), V("y")))),
      sc: [[3000, "t", 0, 0, "첫 화면의 '오늘의 신호'에는 오늘 새로 뜬 신호가 색깔별로 모여 있어요.", "On the home screen, 'Today' gathers today's new signals by color."],
        [3000, "g", 0, 0, "초록은 반등 신호, 파랑은 추세 전환과 상승 지속 신호예요.", "Green is a rebound signal. Blue is a trend reversal or continuation."],
        [3200, "lg", 0, 0, "배지는 이 신호가 과거에 얼마나 믿을 만했는지 알려 줘요.", "The badge tells you how reliable this signal was in the past."],
        [2800, "a", 1, 1, "종목을 누르면 카드가 펼쳐져요.", "Tap a stock to open its card."],
        [3400, "cmp", 0, 1, "'평소와 비교'에서 적중률을, '표본·검증'에서 건수를 확인해요.", "Check the hit rate under 'Compare with usual' and the count under 'Sample · verification'."],
        [3400, "cs", 0, 1, "과거 발생 사례까지 열어 보세요. 표본이 적으면 참고만 하고, 매수 확정 신호로 보지는 마세요.", "Open the past cases too. If the sample is small, treat it as a reference, not a confirmed buy signal."]] },
    { ko: ["익절·고점 신호 활용법", "첫 화면 › 🟠 단기과열·일부익절", "과열·일부익절 표시를 분할 익절 판단에 참고하는 법"],
      en: ["Using take-profit & top signals", "Home › 🟠 Short-term overheating · partial profit", "Using the overheating / partial-profit marks when deciding to sell in parts"], th: 1,
      r: s => `<div class="hxv-h">${today()}</div>`
        + grp("o", "o", `🟠 <b>${T("단기과열·일부익절", "Short-term overheating · partial profit")}</b>`, T("2종목", "2 stocks"),
          row("o", "a", stk("C"), T("RSI 70 과열 + 볼밴 상단 밖", "RSI 70 overheated + above upper band"), V("n"))
          + (s ? `<div class="hxv-cd${A(s, 1)}">${cmp()}<p class="hxv-co" data-k="nt">${T("과열 뒤 위험 신호가 이어졌을 때와 아닐 때의 과거 기록", "Past record with and without a following risk signal")} ${B(3)} · ${T("지금 이 종목은 <b>위험 신호는 아직 없어요.</b>", "this stock has <b>no risk signal yet.</b>")}</p></div>`
            : row("o", "", stk("D"), T("거래량 급증 뒤 상승 둔화", "Rise slowing after a volume spike"), V("n"))))
        + grp("r", "r", `🔴 <b>${T("하락추세·고점 위험", "Downtrend · top risk")}</b>`, T("1종목", "1 stock"), row("r", "", stk("E"), T("고점 장대음봉", "Long bearish candle at the top"), V("n"))),
      sc: [[3400, "o", 0, 0, "주황 묶음은 '단기과열·일부익절'이에요. 당장 팔라는 뜻이 아니라 쉬어 가는 자리라는 표시예요.", "The orange group is 'Short-term overheating · partial profit'. It marks a place to pause, not an order to sell."],
        [2800, "a", 1, 1, "종목을 눌러 과거 기록을 펼쳐 보세요.", "Tap a stock to open its past record."],
        [3400, "cmp", 0, 1, "이 신호 뒤에 실제로 얼마나 내렸는지 평소와 비교해서 보여 줘요.", "It compares how often prices fell after this signal with ordinary days."],
        [3800, "nt", 0, 1, "위험 신호가 함께 떴는지도 알려 줘요. 없다면 한꺼번에 팔기보다 나눠서 익절하는 걸 생각해 볼 수 있어요.", "It also says whether a risk signal is on. If not, you can consider taking profit in parts rather than all at once."],
        [3400, "r", 0, 1, "빨강 '하락추세·고점 위험'이 같이 뜨면 더 조심해서 봐야 해요.", "If the red 'Downtrend · top risk' group lights up too, be more careful."]] },
    { ko: ["AI 비서 활용법", "화면 오른쪽 아래 › 🤖 AI 비서", "종목·시장 상황을 묻고 답의 근거를 확인하는 법"],
      en: ["Using the AI Assistant", "Bottom right › 🤖 AI Assistant", "Ask about a stock or the market and check what the answer is based on"], th: 1,
      r: s => (s ? "" : top(0) + `<div class="hxv-h">${today()}</div>` + ske(4))
        + (s ? "" : `<span class="hxv-fab" data-k="f">🤖 ${T("AI 비서", "AI Assistant")}</span>`)
        + (s ? `<div class="hxv-md${A(s, 1)}"><div class="hxv-mh">🤖 ${T("투자 비서", "Investment Assistant")} <small>${T("계산으로만 답해요", "answers by calculation only")}</small></div>`
          + (s < 3 ? bub(0, T("안녕하세요! 무엇이 궁금하세요? 아래에서 골라 주세요.", "Hello! What would you like to know? Pick one below.")) : "")
          + (s > 1 ? bub(1, "🎯 " + T("언제 사고팔까?", "When to buy or sell?"), A(s, 2)) : "")
          + (s === 2 ? bub(0, T("어느 종목인가요? 이름이나 티커를 쳐 주세요.", "Which stock? Type its name or ticker.") + `<span class="hxv-ip">${stk("A")}</span>`, " hxv-in") : "")
          + (s > 2 ? bub(0, `<b>${stk("A")}</b>${T("는 지금", " is now")} ${B(3)}<br>${T("아래로", "Below,")} ${B(3)}${T("까지가 <b>단기 지지</b> 구간이에요.", " is the <b>short-term support</b> zone.")}<br>${T("위로는", "Above,")} ${B(3)}${T("에서 한 번 확인이 필요해요.", " needs a check.")}<br><span data-k="w">⚠ ${T("언제 사고팔지는 결국 본인 판단이에요.", "When to buy or sell is your own call.")}</span>`, " hxv-in", "an") : "")
          + (s === 1 ? `<div class="hxv-cs">${[["💼", "내 평단 평가해줘", "Rate my average price"], ["🎯", "언제 사고팔까?", "When to buy or sell?"], ["📈", "오늘 시장 국면과 추천", "Today's market and picks"], ["🏅", "뭘 사면 잘 맞았어?", "What worked best?"]].map((c, i) => `<span class="hxv-btn" data-k="c${i}">${c[0]} ${T(c[1], c[2])}</span>`).join("")}</div>` : "") + "</div>" : ""),
      sc: [[3000, "f", 1, 1, "화면 오른쪽 아래 'AI 비서' 버튼을 눌러요.", "Tap the 'AI Assistant' button at the bottom right."],
        [3600, "c2", 0, 1, "정해진 질문 가운데 골라요. 종목도, 오늘 시장 상황도 물어볼 수 있어요.", "Pick from the ready-made questions. You can ask about a stock or about today's market."],
        [3600, "c1", 1, 2, "'언제 사고팔까?'를 누르면 어느 종목인지 물어봐요. 이름이나 티커를 쳐서 골라요.", "Tap 'When to buy or sell?' and it asks which stock. Type a name or ticker to choose."],
        [3800, "an", 0, 3, "답은 사이트에 있는 자료를 계산해서 만들어요. 지지 구간 같은 근거가 함께 나와요.", "The answer is calculated from the site's own data and shows its basis, such as the support zone."],
        [3400, "w", 0, 3, "숫자는 과거 기록일 뿐이에요. 근거를 읽고 최종 판단은 직접 해요.", "The numbers are past records only. Read the basis and make the final call yourself."]] },
    { ko: ["옵션·경제 활용법", "위쪽 탭 › 옵션·경제", "미래 예측 순위와 현재 실물경제 진단을 구분해 읽는 법"],
      en: ["Using Options·Macro", "Top tabs › Options·Macro", "Telling forecast rankings apart from the diagnosis of conditions right now"], th: 4,
      r: s => top(s ? 3 : 0) + (s ? `<div class="hxv-hd"><b>${oe()}</b><small>${T("미국 마감 기준", "as of US close")}</small>${seg(0)}</div>`
        + `<div class="hxv-2" data-k="br">${sec("", T("오늘의 시장 브리핑", "Today's market briefing"), "", s === 1 && T("지금 상태", "Now"))}${sec("", T("시장 건전성", "Market health"))}</div>`
        + sec("co", T("핵심 예측 순위", "Key forecast rankings"), T("연구 모델 4개", "4 research models"), (s === 2 || s === 4) && T("미래 예측", "Forecast"))
        + sec("", T("테마 종합 순위", "Overall theme ranking"), "", 0, 1) + sec("", T("상세 분석", "Detailed analysis"), "", 0, 1)
        + sec("xq", T("결과 교차 비교", "Cross-check of results"), T("미래 상승 후보는 지금 어떤 상태일까요?", "How are the candidates doing now?"), s > 2 && T("현재 진단", "Diagnosis now"))
        : `<div class="hxv-h">${today()}</div>` + ske(5)),
      sc: [[3000, "te", 1, 1, "위쪽 탭에서 '옵션·경제'를 눌러요.", "Tap 'Options·Macro' in the top tabs."],
        [3400, "br", 0, 1, "맨 위 '오늘의 시장 브리핑'과 '시장 건전성'은 지금 시장이 어떤지 알려 줘요.", "'Today's market briefing' and 'Market health' at the top describe the market right now."],
        [3800, "co", 0, 2, "'핵심 예측 순위'는 연구 모델이 앞으로를 내다보고 테마를 줄 세운 거예요. 미래 이야기예요.", "'Key forecast rankings' are themes lined up by research models looking ahead. That is about the future."],
        [3800, "xq", 0, 3, "'결과 교차 비교'는 그 후보들이 지금 어떤 상태인지 진단해요. 현재 이야기예요.", "'Cross-check of results' diagnoses how those candidates are doing now. That is about the present."],
        [3400, "xq", 0, 4, "예측과 진단은 따로 읽어요. 순위가 높아도 지금 상태를 함께 확인하세요.", "Read forecast and diagnosis separately. Even with a high rank, check the current state too."]] },
    { ko: ["전문가 모드 활용법", "옵션·경제 › 초보자 ↔ 전문가", "실물경제 원자료·관측일·출처를 직접 확인하는 법"],
      en: ["Using Expert mode", "Options·Macro › Beginner ↔ Expert", "Checking the raw economic data, observation dates and sources yourself"], th: 2,
      r: s => `<div class="hxv-hd"><b>${oe()}</b><small>${T("미국 마감 기준", "as of US close")}</small>${seg(s)}</div>` + (!s
        ? sec("", T("오늘의 시장 브리핑", "Today's market briefing")) + sec("", T("시장 건전성", "Market health")) + sec("", T("핵심 예측 순위", "Key forecast rankings")) + ske(3)
        : (s < 2 ? `<div class="hxv-in">${sec("ov", T("실물경제 데이터 개요", "Real-economy overview"), T("두 줄 브리핑 · 테마별 영향", "two-line briefing · impact by theme"))}</div>` : "")
          + sec("", T("실물경제 데이터 터미널", "Real-economy data terminal"), B(2) + " " + T("갱신", "updated"))
          + fold("sh", T("항만·물류", "Ports & shipping"), T("해협 통과 선박, 공급망 압력, 운임", "strait transits, supply-chain pressure, freight"), s > 1, "c")
          + (s > 1 ? `<div class="hxv-cd hxv-in"><p><b>${T("해협별 선박 통과량", "Ship transits by strait")}</b><small>${T("최근 7일 하루 평균", "7-day daily average")}</small></p><p class="hxv-ky" data-k="ky"><i class="g"></i>${T("작년 같은 주 = 100", "Same week last year = 100")} <i></i>${T("지금", "Now")}</p>${[62, 44].map((w, i) => `<p class="hxv-br"><span>${T("해협 ", "Strait ") + "AB"[i]}</span><u><i class="g"></i><i style="width:${w}%"></i></u></p>`).join("")}<p class="hxv-co" data-k="src">${T("출처 IMF PortWatch · 자료 날짜는 줄마다 표시", "Source: IMF PortWatch · data dates on each row")}</p></div>` : "")
          + fold("", T("위성 관측", "Satellite observation"), "", 0, "c") + (s < 2 ? fold("", T("에너지·원자재", "Energy & commodities"), "", 0, "c") + fold("", T("한국 수출입", "Korean trade"), "", 0, "c") : "")),
      sc: [[3000, "pro", 1, 1, "옵션·경제 위쪽에서 '전문가'를 눌러요.", "Tap 'Expert' at the top of Options·Macro."],
        [3600, "ov", 0, 1, "쉬운 요약 대신 '실물경제 데이터 개요'와 '데이터 터미널'이 맨 위에 나와요.", "Instead of the easy summary, the 'Real-economy overview' and the 'data terminal' come first."],
        [3000, "sh", 1, 2, "보고 싶은 분야를 누르면 그 칸만 펼쳐져요.", "Tap a category and only that one opens."],
        [3800, "ky", 0, 2, "회색은 비교 기준, 파랑은 지금이에요. 늘고 줄어든 걸 좋다 나쁘다로 색칠하지 않아요.", "Grey is the baseline and blue is now. Rises and falls are not colored as good or bad."],
        [3600, "src", 0, 2, "아래에서 출처와 자료 날짜를 직접 확인하고, 해석은 스스로 해 보세요.", "Check the source and the data dates below, and draw your own reading."]] },
    { ko: ["네 마녀의 날 활용법", "옵션·경제 › 네 마녀의 날", "옵션 만기 일정과 과거 기록, 주의사항을 보는 법"],
      en: ["Using Quad Witching", "Options·Macro › Quad witching", "Reading the expiry schedule, past records and cautions"], th: 2,
      r: s => `<div class="hxv-h">${oe()} › ${T("상세 분석", "Detailed analysis")}</div>`
        + fold("o1", T("옵션 수급 · 감마", "Options flow · gamma"), T("기관 수급과 옵션 포지셔닝", "Institutional flows and options positioning"), s)
        + (s ? `<div class="hxv-sub${A(s, 1)}">` + fold("", T("일일 옵션 상세 추적", "Daily options tracker"), "", 0, "c")
          + fold("a2", T("네 마녀의 날 특별분석", "Quad witching special analysis"), s < 2 ? T("평소에는 접혀 있어요", "usually folded") : "", s > 1, "c")
          + (s > 1 ? `<div class="hxv-cd hxv-in"><p data-k="nx">📅 <b>${T("옵션 만기(네 마녀의 날) 과거 통계", "Options expiration (quad witching) past stats")}</b></p><p><small>${T("다음 만기", "Next expiry")}</small> ${B(3)} · ${B(3)}<small>${T("(D−5)부터 자동 표시", "(D−5): shown automatically from then")}</small></p><p data-k="bx">${[["🧩", "옵션 기반 테마 순위", "Options-based theme ranking"], ["📋", "테마 종합표", "Theme summary table"], ["🔬", "자세히 보기", "Details"]].map(c => `<span class="hxv-btn">${c[0]} ${T(c[1], c[2])}</span>`).join("")}</p></div>` : "") + "</div>"
          : fold("", T("선행 발굴 · 악재 선반영", "Early finds · bad news priced in"), T("바닥권 및 선행 신호 탐색", "bottoming and leading signals")) + fold("", T("경제지표 · 유동성", "Economic indicators · liquidity"), T("세부 지표와 추세 그래프", "detailed indicators and trend charts"))),
      sc: [[3200, "o1", 1, 1, "옵션·경제 아래쪽 '상세 분석'에서 '옵션 수급·감마'를 눌러요.", "Under 'Detailed analysis' in Options·Macro, tap 'Options flow · gamma'."],
        [3400, "a2", 1, 2, "'네 마녀의 날 특별분석'을 펼쳐요. 만기 다섯 거래일 전부터는 저절로 펼쳐져요.", "Open 'Quad witching special analysis'. From five trading days before expiry it opens by itself."],
        [3200, "nx", 0, 2, "먼저 다음 만기일이 언제인지 확인해요.", "First check when the next expiry is."],
        [3600, "bx", 0, 2, "과거 만기 때 테마들이 어떻게 움직였는지 순위와 표로 볼 수 있어요.", "Rankings and tables show how themes moved around past expiries."],
        [3400, "bx", 0, 2, "과거 기록이지 예측이 아니에요. 참고로만 봐 주세요.", "These are past records, not a forecast. Use them only as a reference."]] },
    { ko: ["관심종목 활용법", "위쪽 › ⭐ 내 보유종목 · 🛒 장바구니", "보유종목을 표시하고 모의구매로 점검하는 법 (알림 기능은 아직 없어요)"],
      en: ["Using your watchlist", "Top › ⭐ Holdings · 🛒 Cart", "Marking holdings and reviewing with a mock-buy check (no alerts yet)"], th: 3,
      r: s => `<div class="hxv-top"><b>${T("지금이니?", "Is It Now?")}</b>${btn2("hb", "⭐ " + T("내 보유종목", "Holdings"), s === 5)}${btn2("cb", "🛒 " + T("장바구니", "Cart"), s === 3 || s === 4)}</div>`
        + (s === 3 || s === 4 ? pan("🛒 " + T("장바구니", "Cart") + " 1/5", stk("A"), btn2("rv", "🧾 " + T("모의구매 점검하기", "Run mock-buy check"), 0, " pr"), A(s, 3)) : "")
        + (s === 5 ? pan(T("보유 1종목", "1 holding"), stk("A"), "", " hxv-in") : "")
        + `<div class="hxv-g"><div class="hxv-gh"><b>${stk("A")}</b> <small>${T("예시 종목", "Demo stock")}</small></div>${ske(2)}<p class="hxv-ac">${btn2("own", T("보유", "Hold") + (s ? "★" : "☆"), s)}${btn2("ct", s > 1 ? "🛒✓" : "🛒", s > 1)}</p></div>`
        + (s === 2 ? `<span class="hxv-tt hxv-in">🛒 ${T("관심종목에 담았어", "Added to your watchlist")}</span>` : "")
        + (s === 4 ? `<div class="hxv-md hxv-in"><div class="hxv-mh">🛒 ${T("모의구매 점검", "Mock-buy check")} · ${T("1종목", "1 stock")}</div>${ske(3)}${ske(2)}</div>` : ""),
      sc: [[3200, "own", 1, 1, "종목 카드에서 '보유☆'를 누르면 내 보유종목으로 표시돼요.", "On a stock card, tap 'Hold☆' to mark it as a holding."],
        [3400, "ct", 1, 2, "장바구니 버튼을 누르면 관심종목으로 담겨요. 실제 주문이 아니라 연습용이에요.", "Tap the cart button to add it to your watchlist. It is practice only, not a real order."],
        [3400, "cb", 1, 3, "위쪽 '장바구니'를 열면 담은 종목이 모여 있어요. 다섯 개까지 담을 수 있어요.", "Open 'Cart' at the top to see what you added. It holds up to five."],
        [3800, "rv", 1, 4, "'모의구매 점검하기'를 누르면 담은 종목의 기술 상태와 종목 구성을 한 번에 점검해 줘요.", "Tap 'Run mock-buy check' to review the technical state and the mix of everything in the cart at once."],
        [3800, "hb", 1, 5, "'내 보유종목'에는 보유 표시한 종목이 모여요. 알림 기능은 아직 없어서 직접 열어 확인해 주세요.", "'Holdings' gathers the stocks you marked. There are no alerts yet, so open it yourself to check."]] }];

  const CSS = `.hxv-st,.hxv-ov{--hL:var(--line,#e5e7eb);--hM:var(--muted,#6b7280);--hS:var(--surface,#fff);--hZ:var(--surface2,#fbfcfd);--hI:var(--ink,#111827);--hD:var(--down,#2f6fed);--hG:var(--buy,#0f9d58);--hO:var(--sell,#f0872b);--hF:var(--faint,#9ca3af);--hN:var(--neutral-soft,#f1f3f5)}
.hxv-st{position:relative;width:100%;aspect-ratio:16/10;container-type:inline-size;overflow:hidden;border-radius:10px;background:var(--bg,#f7f8fa);color:var(--hI);border:1px solid var(--hL);font-family:var(--font,system-ui,sans-serif);text-align:left;box-sizing:border-box}
.hxv-sc{position:absolute;inset:0 0 1.5em;font-size:10px;font-size:3.3cqw;line-height:1.35;padding:.6em .7em;display:flex;flex-direction:column;gap:.4em}
.hxv-sc *{box-sizing:border-box;margin:0;font-style:normal;text-decoration:none}
.hxv-sc small{font-size:.8em;color:var(--hM);font-weight:400}
.hxv-top,.hxv-hd{display:flex;align-items:center;gap:.5em;font-size:.86em;padding:.3em .55em;border-radius:.6em;background:var(--hS);border:1px solid var(--hL)}
.hxv-top b,.hxv-hd small{margin-right:auto}.hxv-hd b{font-size:1.15em}
.hxv-tab{padding:.1em .5em;border-radius:1em;color:var(--hM);white-space:nowrap}
.hxv-tab.on,.hxv-seg i.on,.hxv-btn.on{background:var(--navy-soft,#eef1f7);color:var(--hI);font-weight:700}
.hxv-seg{display:flex;border:1px solid var(--hL);border-radius:1em;overflow:hidden}.hxv-seg i{padding:.1em .6em}
.hxv-h{font-weight:800;font-size:1.05em}
.hxv-lg{display:flex;gap:.35em;align-items:center;white-space:nowrap}
.hxv-v{font-size:.78em;padding:.1em .45em;border-radius:1em;white-space:nowrap;background:var(--hN);color:var(--hM)}
.hxv-v.g{background:var(--buy-soft,#e7f6ee);color:var(--hG)}.hxv-v.y{background:var(--sell-soft,#fdf1e5);color:var(--hO)}
.hxv-g,.hxv-pn,.hxv-cd{background:var(--hS);border:1px solid var(--hL);border-radius:.6em;padding:.35em .55em;display:flex;flex-direction:column;gap:.25em}
.hxv-g{border-left:.3em solid var(--hL)}.hxv-g.g{border-left-color:var(--hG)}.hxv-g.b{border-left-color:var(--hD)}.hxv-g.o{border-left-color:var(--hO)}.hxv-g.r{border-left-color:var(--up,#e5484d)}
.hxv-gh{font-size:.92em;align-self:flex-start}
.hxv-r{display:flex;align-items:center;gap:.45em;padding:.2em .4em;border-radius:.45em;background:var(--hZ);font-size:.9em;white-space:nowrap}
.hxv-r span{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;color:var(--reason,#374151)}
.hxv-d{width:.6em;height:.6em;border-radius:50%;background:var(--hF);flex:none}.hxv-d.g{background:var(--hG)}.hxv-d.b{background:var(--hD)}.hxv-d.o{background:var(--hO)}.hxv-d.r{background:var(--up,#e5484d)}
.hxv-cd{border-style:dashed;font-size:.86em;gap:.22em}.hxv-cd p{display:flex;align-items:center;gap:.4em;flex-wrap:wrap}
.hxv-l{color:var(--hM);min-width:8em}.hxv-cd .hxv-co{display:block;color:var(--hM)}.hxv-co b{color:var(--hI)}
.hxv-b{display:inline-block;height:.55em;border-radius:.3em;background:var(--hL);vertical-align:middle}
.hxv-sk{display:flex;flex-direction:column;gap:.35em}.hxv-sk i{height:.7em;border-radius:.35em;background:var(--hL)}.hxv-sk i:nth-child(even){width:70%}
.hxv-s{display:flex;align-items:center;gap:.5em;padding:.28em .6em;border-radius:.6em;background:var(--hS);border:1px solid var(--hL);font-size:.92em;white-space:nowrap}
.hxv-s{overflow:hidden}.hxv-s b{min-width:0;overflow:hidden;text-overflow:ellipsis}.hxv-s small{flex:1 1 0;min-width:0;overflow:hidden;text-overflow:ellipsis}.hxv-s.f{opacity:.55;padding-block:.1em;font-size:.8em}.hxv-s.c{font-size:.86em;background:var(--hZ)}
.hxv-cal{font-size:.8em;font-weight:800;padding:.05em .6em;border-radius:1em;border:1px dashed var(--hO);color:var(--hO)}
.hxv-2{display:flex;gap:.4em}.hxv-2>*{flex:1;min-width:0}
.hxv-sub{margin-left:.8em;display:flex;flex-direction:column;gap:.3em}
.hxv-ky i{display:inline-block;width:.7em;height:.7em;border-radius:.2em;background:var(--hD)}.hxv-ky i.g,.hxv-br i.g{background:var(--hF)}
.hxv-br span{width:4.5em}.hxv-br u{flex:1;display:flex;flex-direction:column;gap:.12em}.hxv-br u i{height:.4em;border-radius:.3em;background:var(--hD)}.hxv-br i.g{width:55%}
.hxv-btn{padding:.18em .6em;border-radius:1em;border:1px solid var(--hL);background:var(--hZ);font-size:.88em;white-space:nowrap}
.hxv-btn.on{border-color:var(--hD)}.hxv-btn.pr{align-self:flex-start;background:var(--hD);color:#fff;border-color:transparent}
.hxv-ac{display:flex;gap:.4em;justify-content:flex-end}
.hxv-fab{position:absolute;right:.7em;bottom:.7em;padding:.4em .8em;border-radius:2em;background:#1f2a44;color:#fff;font-weight:700;font-size:.9em;border:1px solid rgba(255,255,255,.25)}
.hxv-md{position:absolute;inset:.8em;z-index:1;background:var(--hS);border-radius:.8em;padding:.6em .7em;display:flex;flex-direction:column;gap:.4em;box-shadow:0 0 0 30em rgba(8,12,22,.45)}
.hxv-mh{font-weight:800}.hxv-bb{max-width:88%;padding:.35em .6em;border-radius:.8em;font-size:.86em;background:var(--hN);align-self:flex-start}
.hxv-bb.me{align-self:flex-end;background:var(--hD);color:#fff}
.hxv-ip{display:block;margin-top:.3em;padding:.15em .5em;border-radius:.4em;border:1px solid var(--hD);background:var(--hS)}
.hxv-cs{display:flex;flex-wrap:wrap;gap:.3em;margin-top:auto}
.hxv-tt{position:absolute;left:0;right:0;bottom:1.4em;margin:auto;width:max-content;background:rgba(17,24,39,.9);color:#fff;padding:.3em .9em;border-radius:1.2em;font-size:.85em}
.hxv-on{outline:.16em solid var(--hD);outline-offset:.1em;border-radius:.5em}
.hxv-in{animation:hxv-in .35s ease-out}@keyframes hxv-in{from{opacity:0;transform:translateY(.5em)}}
.hxv-demo{position:absolute;left:0;right:0;bottom:0;z-index:2;height:15px;height:4.95cqw;line-height:15px;line-height:4.95cqw;font-size:8px;font-size:2.5cqw;text-align:center;background:var(--hN);color:var(--hM);pointer-events:none}
.hxv-cur{position:absolute;left:0;top:0;z-index:3;width:28px;width:9cqw;pointer-events:none;transition:transform .7s cubic-bezier(.3,.7,.2,1);filter:drop-shadow(0 2px 3px rgba(0,0,0,.35))}
.hxv-cur svg{display:block;width:100%;transition:transform .12s;transform-origin:40% 4%}.hxv-cur.tap svg{transform:scale(.86)}
.hxv-rp{position:absolute;z-index:2;width:26px;width:8cqw;aspect-ratio:1;margin:-13px 0 0 -13px;margin:-4cqw 0 0 -4cqw;border-radius:50%;border:2px solid var(--hD);background:rgba(47,111,237,.18);pointer-events:none;animation:hxv-rp .6s ease-out forwards}
@keyframes hxv-rp{from{transform:scale(.2);opacity:1}to{transform:scale(1.7);opacity:0}}
.hxv-ov{position:fixed;inset:0;z-index:99999;background:rgba(8,12,22,.76);display:flex;align-items:center;justify-content:center;padding:8px;font-family:var(--font,system-ui,sans-serif);box-sizing:border-box}
.hxv-pl{width:min(760px,100%);max-height:100%;overflow:auto;box-sizing:border-box;background:var(--hS);color:var(--hI);border-radius:16px;padding:12px;display:flex;flex-direction:column;gap:10px;box-shadow:0 20px 60px rgba(0,0,0,.4)}
.hxv-ph,.hxv-ct{display:flex;align-items:center;gap:8px;min-width:0}
.hxv-ph b{flex:1;min-width:0;font-size:15px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.hxv-no{font-size:11px;font-weight:800;letter-spacing:.06em;color:var(--hD);white-space:nowrap}
.hxv-ib{width:40px;height:40px;flex:none;padding:0;border-radius:50%;border:1px solid var(--hL);background:var(--hZ);color:var(--hI);display:flex;align-items:center;justify-content:center;cursor:pointer}
.hxv-ib svg{width:16px;height:16px}.hxv-ib:disabled{opacity:.4;cursor:default}.hxv-ib:focus-visible,.hxv-big:focus-visible{outline:2px solid var(--hD);outline-offset:2px}
.hxv-ib[aria-pressed=true]{background:var(--hD);color:#fff;border-color:transparent}
.hxv-st[data-a]{cursor:pointer}
.hxv-big{position:absolute;inset:0;margin:auto;z-index:4;width:64px;height:64px;padding:0;border-radius:50%;border:0;background:rgba(17,24,39,.8);color:#fff;cursor:pointer;display:flex;align-items:center;justify-content:center}.hxv-big[hidden]{display:none}.hxv-big svg{width:24px;height:24px}
.hxv-cap{margin:0;min-height:3em;font-size:15px;line-height:1.5;font-weight:600;word-break:keep-all}
.hxv-pg{flex:1;min-width:30px;height:6px;border-radius:3px;background:var(--hL);overflow:hidden}.hxv-pg i{display:block;height:100%;width:0;background:var(--hD)}
.hxv-tm{font-size:12px;color:var(--hM);font-variant-numeric:tabular-nums;white-space:nowrap}
.hxv-nt{margin:0;font-size:12px;color:var(--hM)}.hxv-nt[hidden]{display:none}
@media (max-width:480px){.hxv-cap{min-height:4.5em}}
@media (prefers-reduced-motion:reduce){.hxv-cur,.hxv-cur svg{transition:none}.hxv-in{animation:none}.hxv-rp{animation:none;opacity:.85}}`;
  /* 장갑 낀 손 — 집게손가락 끝(40%, 4%)이 누르는 자리 */
  const HAND = `<svg viewBox="0 0 32 40" aria-hidden="true"><path d="M10 4a3 3 0 0 1 6 0v12.6l2-.5a2.6 2.6 0 0 1 3.200 1.300l.8-.1a2.600 2.600 0 0 1 2.900 1.600l.6 0a2.500 2.500 0 0 1 2.500 2.500V27c0 3.600-1.900 5.700-4 7H12c-2.400-1.500-5.200-5.800-7.600-9.800a2.300 2.300 0 0 1 3.700-2.600l1.900 2.300z" fill="#fff" stroke="#1f2a44" stroke-width="1.6" stroke-linejoin="round"/><path d="M11 34h13.500v4.500H11z" fill="#1f2a44"/><path d="M16 17v5M21 17.500v4.500M24.700 19v3.500" fill="none" stroke="#1f2a44" stroke-width="1.200" stroke-linecap="round"/></svg>`;
  const IC = { p: "M4 2.500v11l9-5.500z", z: "M3.500 2.500h3.200v11H3.500zM9.300 2.500h3.200v11H9.300z", r: "M3 2.500h2v11H3zM14 2.500v11L6 8z", x: "m3.300 2.200 4.700 4.700 4.700-4.700 1.100 1.100L9.100 8l4.700 4.700-1.100 1.100L8 9.100l-4.700 4.700-1.100-1.100L6.900 8 2.200 3.300z", v: "M2 6h3l4-3.200v10.400L5 10H2zM11 5.100l.9-.9a5 5 0 0 1 0 7.600l-.9-.9a3.700 3.700 0 0 0 0-5.800z", m: "M2 6h3l4-3.200v10.400L5 10H2zM10.400 6.300l.9-.9L13 7.100l1.700-1.700.9.9L13.900 8l1.700 1.700-.9.900L13 8.900l-1.700 1.700-.9-.9L12.100 8z" };
  const ic = k => `<svg viewBox="0 0 16 16" aria-hidden="true"><path d="${IC[k]}" fill="currentColor"/></svg>`;
  const ib = (a, l) => `<button type="button" class="hxv-ib" data-a="${a}" aria-label="${l}" title="${l}">${ic(a)}</button>`;
  let P = null, VO = false, CSSD = 0;
  const css = () => { if (CSSD) return; CSSD = 1; const s = D.createElement("style"); s.id = "hxv-css"; s.textContent = CSS; D.head.appendChild(s); };
  const RM = () => !!(W.matchMedia && W.matchMedia("(prefers-reduced-motion:reduce)").matches);
  const tm = ms => { const s = Math.round(ms / 1e3); return (s / 60 | 0) + ":" + String(s % 60).padStart(2, "0"); };
  const lang = () => EN() ? "en" : "ko";

  function say(t) {
    if (!VO || !SY) return;
    try {
      SY.cancel();
      const u = new SpeechSynthesisUtterance(t.replace(/[^\p{L}\p{N}\s.,?!%]/gu, " ")), v = SY.getVoices().find(v => (v.lang || "").toLowerCase().startsWith(lang()));
      u.lang = EN() ? "en-US" : "ko-KR"; if (v) u.voice = v; u.rate = 1.05; SY.speak(u);
    } catch (e) {}
  }
  function draw(s) { P.s = s; P.scr.innerHTML = P.S.r(s); }
  function aim(jump) {
    const k = P.sc[P.i][1], el = k && P.scr.querySelector(`[data-k="${k}"]`);
    P.scr.querySelectorAll(".hxv-on").forEach(e => e.classList.remove("hxv-on"));
    if (!el) return;
    el.classList.add("hxv-on");
    const a = el.getBoundingClientRect(), b = P.stg.getBoundingClientRect(), w = P.cur.offsetWidth;
    P.x = a.left - b.left + Math.min(a.width * .62, a.width - w * .15); P.y = Math.min(a.top - b.top + a.height * .6, b.height - w * .7);
    if (jump) P.cur.style.transition = "none";
    P.cur.style.transform = `translate(${P.x - w * .4}px,${P.y - w * .05}px)`;
    if (jump) { void P.cur.offsetWidth; P.cur.style.transition = ""; }
  }
  function tap() {
    const me = P, c = P.sc[P.i], r = D.createElement("i");
    r.className = "hxv-rp"; r.style.left = P.x + "px"; r.style.top = P.y + "px"; P.stg.appendChild(r);
    setTimeout(() => r.remove(), 650);
    P.cur.classList.add("tap");
    setTimeout(() => { if (P !== me) return; P.cur.classList.remove("tap"); if (P.sc[P.i] === c) { draw(c[3]); aim(); } }, RM() ? 0 : 260);
  }
  function go(i) {
    if (i >= P.sc.length) { P.end = P.pz = 1; P.bar.style.width = "100%"; P.pg.setAttribute("aria-valuenow", 100); P.tme.textContent = tm(P.tot) + " / " + tm(P.tot); return ui(); }
    const c = P.sc[i]; P.i = i; P.t = P.w = P.did = 0;
    if (!c[2] && c[3] !== P.s) draw(c[3]);
    P.cap.textContent = c[EN() ? 5 : 4];
    aim(RM()); say(P.cap.textContent);
  }
  function frame(now) {
    if (!P) return;
    P.raf = requestAnimationFrame(frame);
    const dt = Math.min(100, now - P.last), c = P.sc[P.i]; P.last = now;
    if (P.pz) return;
    P.t += dt;
    if (c[2] && !P.did && P.t >= c[0] * .45) { P.did = 1; tap(); }
    const el = P.base[P.i] + Math.min(P.t, c[0]), pc = el / P.tot * 100;
    P.bar.style.width = pc + "%"; P.pg.setAttribute("aria-valuenow", Math.round(pc)); P.tme.textContent = tm(el) + " / " + tm(P.tot);
    if (P.t >= c[0]) { if (VO && SY && SY.speaking && (P.w += dt) < 6e3) P.t = c[0]; else go(P.i + 1); }   // 음성이 덜 끝났으면 최대 6초 기다린다
  }
  function ui() {
    const b = P.ov.querySelector('[data-a="p"].hxv-ib'), v = P.ov.querySelector('[data-a="v"]'), l = P.pz ? T("재생", "Play") : T("일시정지", "Pause");
    b.innerHTML = ic(P.pz ? "p" : "z"); b.setAttribute("aria-label", l); b.title = l;
    P.big.hidden = !P.pz; P.big.innerHTML = ic(P.end ? "r" : "p"); P.big.setAttribute("aria-label", P.end ? T("다시 보기", "Watch again") : l);
    v.innerHTML = ic(VO ? "v" : "m"); v.setAttribute("aria-pressed", VO ? "true" : "false"); v.disabled = !SY;
    const vl = !SY ? T("이 브라우저는 음성을 지원하지 않아요", "This browser has no speech support") : VO ? T("음성 끄기", "Voice off") : T("음성 켜기", "Voice on"); v.setAttribute("aria-label", vl); v.title = vl;
    const nt = !SY ? T("이 브라우저는 음성을 지원하지 않아 자막으로만 보여 드려요.", "This browser has no speech support, so captions only.") : P.nv ? T("이 기기에 한국어 음성이 없어 자막으로만 보여 드려요.", "No English voice on this device, so captions only.") : "";
    P.nt.hidden = !nt; P.nt.textContent = nt;
  }
  function rst() { P.end = P.pz = 0; draw(0); go(0); P.last = performance.now(); ui(); }
  function tog() { if (P.end) return rst(); P.pz = !P.pz; if (P.pz) { SY && SY.cancel(); } else { P.last = performance.now(); say(P.cap.textContent); } ui(); }
  function voice() {
    if (!SY) return;
    VO = !VO; P.nv = 0;
    if (!VO) SY.cancel();
    else { const vs = SY.getVoices(); if (vs.length && !vs.some(v => (v.lang || "").toLowerCase().startsWith(lang()))) { VO = false; P.nv = 1; } else if (!P.pz) say(P.cap.textContent); }
    ui();
  }
  function close() {
    if (!P) return;
    const p = P; P = null;
    cancelAnimationFrame(p.raf); try { SY && SY.cancel(); } catch (e) {}
    D.removeEventListener("keydown", key, true); D.removeEventListener("keyup", key, true); W.removeEventListener("resize", p.rz);
    p.ov.remove(); D.body.style.overflow = p.bo;
    try { p.fo && p.fo.focus(); } catch (e) {}
  }
  function key(e) {
    if (!P) return;
    const k = e.key, dn = e.type === "keydown";
    if (k === "Escape") { e.preventDefault(); e.stopPropagation(); if (dn) close(); }
    else if (k === " " || k === "Spacebar") { e.preventDefault(); if (dn && !e.repeat) tog(); }
    else if (k === "Tab" && dn) { const f = [...P.ov.querySelectorAll("button:not([hidden]):not(:disabled)")], i = f.indexOf(D.activeElement); e.preventDefault(); f[(i + (e.shiftKey ? -1 : 1) + f.length) % f.length].focus(); }
  }

  W.hxPlay = function (n) {
    const S1 = S[n - 1]; if (!S1) return false;
    css(); close();
    const ov = D.createElement("div"), no = "STEP " + String(n).padStart(2, "0"), nm = S1[lang()][0], q = s => ov.querySelector(s);
    ov.className = "hxv-ov"; ov.setAttribute("role", "dialog"); ov.setAttribute("aria-modal", "true"); ov.setAttribute("aria-label", no + " " + nm);
    ov.innerHTML = `<div class="hxv-pl"><div class="hxv-ph"><span class="hxv-no">${no}</span><b>${nm}</b>${ib("x", T("닫기", "Close"))}</div>
<div class="hxv-st" data-a="p"><div class="hxv-sc"></div><span class="hxv-demo">${T("시연용 예시 화면 · 숫자는 가렸어요", "Demo screen · numbers hidden")}</span><div class="hxv-cur">${HAND}</div><button type="button" class="hxv-big" hidden></button></div>
<p class="hxv-cap" aria-live="polite"></p>
<div class="hxv-ct">${ib("p", "")}${ib("r", T("처음부터", "Restart"))}<div class="hxv-pg" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-label="${T("진행", "Progress")}"><i></i></div><span class="hxv-tm"></span>${ib("v", "")}</div><p class="hxv-nt" hidden></p></div>`;
    let t = 0; const base = S1.sc.map(c => (t += c[0]) - c[0]);
    P = { n, S: S1, sc: S1.sc, base, tot: t, ov, stg: q(".hxv-st"), scr: q(".hxv-sc"), cur: q(".hxv-cur"), cap: q(".hxv-cap"), bar: q(".hxv-pg i"), pg: q(".hxv-pg"), tme: q(".hxv-tm"), big: q(".hxv-big"), nt: q(".hxv-nt"),
      fo: D.activeElement, bo: D.body.style.overflow, rz: () => P && aim(1), i: 0, t: 0, w: 0, x: 0, y: 0 };
    D.body.appendChild(ov); D.body.style.overflow = "hidden";
    ov.addEventListener("click", e => { const a = e.target.closest("[data-a]"); if (!a) { if (e.target === ov) close(); return; } ({ x: close, p: tog, r: rst, v: voice })[a.dataset.a](); });
    D.addEventListener("keydown", key, true); D.addEventListener("keyup", key, true); W.addEventListener("resize", P.rz);
    P.cur.style.transition = "none"; P.cur.style.transform = `translate(${P.stg.clientWidth * .5}px,${P.stg.clientHeight * .75}px)`; void P.cur.offsetWidth; P.cur.style.transition = "";
    rst(); P.raf = requestAnimationFrame(frame);
    try { q('[data-a="p"].hxv-ib').focus(); } catch (e) {}
    return true;
  };
  W.hxThumb = function (n) {
    const S1 = S[n - 1]; if (!S1) return "";
    css();
    return `<div class="hxv-st hxv-tb" aria-hidden="true"><div class="hxv-sc">${S1.r(S1.th)}</div><span class="hxv-demo">${T("예시 화면", "Demo")}</span></div>`;
  };
  W.HX_STEPS = S.map((s, i) => ({ n: i + 1, menu: s.ko[1], title: s.ko[0], sec: Math.round(s.sc.reduce((a, c) => a + c[0], 0) / 1e3), point: s.ko[2], en: { menu: s.en[1], title: s.en[0], point: s.en[2] } }));
  /* 카드에 data-hx-thumb="n"을 달아 두면 이 파일이 온 뒤 미리보기를 채운다(선택 사항) */
  D.querySelectorAll("[data-hx-thumb]").forEach(e => { e.innerHTML = W.hxThumb(+e.dataset.hxThumb); });
})();
