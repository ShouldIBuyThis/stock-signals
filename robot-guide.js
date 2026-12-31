/* 모의매매 로봇(실험실) · 활용 안내 — ① 로봇이 쓰는 사이트 기능 ② 매매마다 산 날의 사이트 신호 ③ 이 로봇 따라하기(규칙 엔진 → AI 비서).
   사이트 산식은 만들지 않는다. 오늘 값은 collect()가 사이트에 이미 있는 함수로 읽고, 없는 값은 '아직 연결 안 됨'으로 둔다.
   매수 여부는 check()의 고정 규칙(ar-forward-rules.json · nr-forward-rules.json)만 정한다. Gemini에는 facts()의 사실만 넘기고, 돌아온 답은 vet()가 다시 거른다. */
const RobotGuide = (() => {
  const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const svg = (p, c = '') => `<svg viewBox="0 0 24 24" class="${c}" aria-hidden="true">${p}</svg>`;
  const IC = { y: '<path d="M5 12.5l4.5 4.5L19 7.5"/>', n: '<path d="M7 7l10 10M17 7L7 17"/>', w: '<circle cx="12" cy="12" r="8.2"/><path d="M8.500 12h7"/>', go: '<path d="M8 16L16.500 7.500M9.500 7h7.500v7.500"/>' };
  const md = d => `${Math.floor(d / 100) % 100}월 ${d % 100}일`, ms = d => `${Math.floor(d / 100) % 100}/${d % 100}`, num = d => +String(d).replace(/-/g, '');
  const pc = (v, n = 1) => `${v > 0 ? '+' : v < 0 ? '−' : ''}${Math.abs(v * 100).toLocaleString('en-US', { minimumFractionDigits: n, maximumFractionDigits: n })}%`;
  const TN = { 3: '기회신호', 2: '정밀신호', 1: '매수신호' }, GN = { 5: '매수신호', 4: '매수관심', 3: '중립', 2: '주의', 1: '위험' }, LV = { strong: '강세', neutral: '중립', caution: '주의', weak: '약세' };

  /* ══ 사이트 기능: [이름, 있는 곳, 이동, 화면 조각] ══ */
  const SITE = {
    ai: { n: 'AI 종합 분석 v2 순위', at: '옵션·경제 › 전문가 › 핵심 예측 순위', go: 'ai', img: 'ai', h: 936 / 700 },
    gold: { n: '황금신호', at: '첫 화면 › 시그널 브리핑 › 황금신호', go: 'gold', img: 'gold', h: 594 / 700 },
    qqq: { n: '나스닥 매수 우위 3단계', at: '첫 화면 › 더 알아보기 › 미국지수 전용', go: 'card:QQQ', img: 'qqq', h: 660 / 700 },
    lv: { n: '시장 흐름', at: '첫 화면 › 더 알아보기 › 미국지수 전용', go: 'card:QQQ', img: 'qqq', h: 660 / 700 },
    bulz: { n: 'BULZ 카드의 기회신호', at: '전체순위 › BULZ', go: 'card:BULZ', img: 'bulz', h: 644 / 724 },
    sum: { n: '기회신호', at: '첫 화면 › 시그널 브리핑', go: 'sum', img: 'sum', h: 784 / 780 },
    card: { n: '매수신호와 교차 근거', at: '전체순위 › 종목 카드', go: 'all', img: 'card', h: 756 / 724 },
    hit: { n: '종목별 과거 적중률', at: '첫 화면 › 시그널 브리핑 › 종목 줄', go: 'sum', img: 'row', h: 567 / 700 },
    flow: { n: '테마 흐름', at: '첫 화면 › 테마 흐름 › 한국', go: 'flow', img: 'flow', h: 840 / 700 },
    earn: { n: '실적 캘린더', at: '전체순위 › 정렬 › 실적', go: 'earn' }
  };
  /* 로봇마다: t 목록에 보일 기능 이름 · f 활용 기능(첫 번째가 대표) · u 쓰는 법 · m 로봇이 따로 더한 조건 · c 연결 상태(live 연결됨 / part 일부 / no 아직) · gap 아직 없는 것 */
  const F = {
    r3: { p: '옵션·경제 → AI 종합 분석 v2 순위', t: 'AI 종합 분석 v2 순위', f: ['ai'], u: ['주 마지막 거래일에 순위 1~3위 테마를 봐요.', '‘관망’이면 새로 사지 않아요.'], m: ['대표 ETF가 5일선·20일선 위', '최근 5일 수익이 플러스', '주 마지막 종가가 50일선 아래면 팔기'], c: 'part', gap: '테마 대표 ETF(UFO·TAN·SRVR·CIBR 등)는 사이트에 종목 카드가 없어서, 이동평균 확인은 아직 자동으로 이어지지 않아요.' },
    r5: { p: '시장 흐름 → AI 종합 분석 v2 · 기회신호', t: '시장 흐름 + AI 종합 분석 v2 + 기회신호', f: ['lv', 'ai', 'sum'], u: ['시장 흐름을 먼저 보고 쓸 기능을 골라요.', '강세면 AI 종합 분석 v2 상위 3개 테마, 중립이면 기회신호가 켜진 미국 종목을 봐요.', '약세면 나스닥 카드의 공포지수(VXN) 꺾임을 봐요.'], m: ['같은 흐름이 이틀 이어져야 바뀐 것으로 보기', '한 종목 20%, 강세장 ETF는 3분의 1씩', '정한 날에 팔기'], c: 'part', gap: 'QLD와 테마 대표 ETF는 사이트에 종목 카드가 없어요.' },
    r4: { p: '첫 화면 → 시그널 브리핑 → 황금신호', t: '황금신호', f: ['gold', 'lv'], u: ['첫 화면에서 황금신호가 켜진 미국 종목을 봐요.', '시장 흐름이 ‘중립’일 때만 사요.'], m: ['한 종목 20%, 최대 5개', '20거래일째 종가에 팔기'], c: 'live', gap: '과거 기록의 미국 황금신호는 장중 확인을 뺀 ‘황금 후보’예요. 그때의 장중 자료가 없기 때문이에요.' },
    r1: { p: 'TQQQ → 기회신호', t: 'TQQQ 기회신호', f: ['qqq'], fn: 'TQQQ 기회신호', u: ['TQQQ 가격에 사이트의 종목 신호 산식을 그대로 넣어 기회신호가 켜진 날을 찾아요.'], m: ['자산의 25%만 사기', '산 값보다 3% 위에 지정가', '3거래일째 종가에 팔기'], c: 'no', gap: 'TQQQ는 아직 사이트 종목 목록에 없어요. 그래서 TQQQ 카드 대신 가장 가까운 나스닥 카드로 이어 놨어요. 두 신호는 계산법이 달라요.' },
    r2: { p: '전체순위 → BULZ → 기회신호', t: 'BULZ 카드의 기회신호', f: ['bulz'], u: ['BULZ 종목 카드의 ‘최근 신호 흐름’에 기회신호가 켜졌는지 봐요.'], m: ['산 값보다 5% 위에 지정가', '2거래일째 종가에 팔기', '평소에는 단기국채에 두기'], c: 'live' },
    e2: { p: '첫 화면 → 미국지수 전용 → 나스닥100', t: '나스닥 매수 우위 3단계', f: ['qqq'], u: ['나스닥 카드가 매수 우위 3단계인지 봐요.', '3일 연속 하락, 공포지수 꺾임, 바닥권 가운데 두 가지가 겹친 날이에요.'], m: ['TQQQ를 자산의 5%만 사기', '산 값보다 3% 위에 지정가', '20거래일째 종가에 팔기'], c: 'live' },
    e1: { p: '쓰는 신호 없음 · ETF 수익 비교', t: '사이트 신호를 쓰지 않아요', f: [], u: [], m: ['기술주(XLK·SMH)와 배당·방어주(XLF·XLP·XLU·XLV)의 20일 수익 비교', '한 번에 25%씩 옮기기'], c: 'no', gap: '비교에 쓰는 ETF 여섯 개와 QLD가 사이트에 없어요. 사이트에서 볼 수 있는 것은 SCHD 카드뿐이에요.', go: 'card:SCHD' },
    e3: { p: '첫 화면 → 미국지수 전용 → 나스닥100', t: '나스닥 매수 우위 3단계', f: ['qqq'], u: ['나스닥 카드가 매수 우위 3단계가 되면 반등 몫을 사요.'], m: ['평소에는 스위치봇처럼 SCHD와 QLD를 옮기기', '3단계 때 TQQQ 30%와 +3% 지정가', '20거래일 안에 팔고 되돌리기'], c: 'part', gap: 'SCHD·QLD 비중 계산에 쓰는 ETF들은 사이트에 없어요.' },
    x1: { p: '첫 화면 → 미국지수 전용 → 나스닥100', t: '나스닥 매수 우위 3단계 + 겹친 반등 신호', f: ['qqq'], u: ['최근 3거래일 안에 나스닥이 매수 우위 3단계였는지 봐요.', '공포지수 꺾임, 시장 폭 회복, 5일선 회복 가운데 하나가 겹쳐야 해요.'], m: ['TQQQ를 자산의 25%만 사기', '산 값보다 3% 위에 지정가', '10거래일째 종가에 팔기'], c: 'live' },
    x2: { p: '전체순위 → 매수신호 → 교차 근거', t: '매수신호 + 교차 근거 3개', f: ['card', 'hit', 'earn'], u: ['매수신호가 켜진 미국 종목 카드에서 정밀신호, 캔들·볼린저밴드 모양, 거래량을 봐요.', '종목별 과거 적중률이 60% 이상이면 근거 하나로 쳐요.', '실적 발표가 가까우면 사지 않아요.'], m: ['업종 흐름, 경제·유동성까지 여섯 근거 중 세 개', '한 종목 20%, 최대 5개', '20거래일째 종가에 팔기'], c: 'part', gap: '업종 흐름과 경제·유동성 근거는 연구 도구에서만 계산하고 있어요.' },
    x3: { p: '전체순위 → 매수신호 → 교차 근거·적중률', t: '매수신호 + 정밀신호 + 모양 + 적중률', f: ['card', 'hit', 'earn'], u: ['매수신호가 켜진 국내 종목 카드에서 정밀신호와 캔들·볼린저밴드 모양을 봐요.', '종목별 과거 적중률이 15번 이상, 60% 이상이어야 해요.', '실적 발표가 가까우면 사지 않아요.'], m: ['한 종목 20%, 최대 5개', '20거래일째 종가에 팔기'], c: 'live' },
    kd: { p: '첫 화면 → 테마 흐름 → 한국', t: '테마 흐름', f: ['flow'], u: ['오늘 강한 테마를 보고 주도 테마를 짐작해요.'], m: ['첫 1시간에 2~15% 오르고 KODEX200보다 강한 대형주', '거래량이 평소의 2배 이상', '2거래일째 종가에 팔기'], c: 'no', gap: '로봇의 주도 테마는 첫 1시간 값으로 따로 계산해요. 사이트의 테마 흐름은 전날 종가라 같은 값이 아니에요.' },
    dkr: { p: '쓰는 신호 없음 · 배당과 시가총액', t: '사이트 신호를 쓰지 않아요', f: [], u: [], m: ['업종 시가총액 1~3위 중 배당수익률 3% 이상, 5년 연속 배당', '매달 첫 거래일에 똑같이 나눠 사기', '스윙 물량만 +5%에서 절반 팔기'], c: 'no', gap: '배당 이력과 업종별 시가총액 순위가 사이트에 없어요.' }
  };
  F.dus = Object.assign({}, F.dkr, { go: 'card:SCHD', gap: '배당 이력과 업종별 시가총액 순위가 사이트에 없어요. 비슷한 상품으로 SCHD 카드는 볼 수 있어요.' });
  const CS = { live: '사이트와 연결됨', part: '일부만 연결됨', no: '아직 연결 안 됨' };

  /* ══ 오늘 값 — 사이트 화면 안에서만 돈다. 전부 사이트에 있는 함수의 결과를 옮겨 적는다 ══ */
  function collect(dash) {
    const A = allStocks(), M = window.__muKit; if (!M.MU.rec) return null; const R = M.MU.rec, tk = { '💡 기회신호': 3, '정밀신호': 2, '매수신호': 1 }, q = qqqBenchmarkStock(), ex = state.data.market_extra || {}, F0 = histFields(), H = (state.data.qqq_card || {}).hist || [], cl = H.map(r => r[F0.indexOf('price')]);
    let down = 0; for (let i = cl.length - 1; i > 0 && cl[i] < cl[i - 1]; i--) down++;
    const C3 = ((dash && dash.core) || []).find(c => c.id === 'c3') || {}, mm = new Map(multiSignalRank(A.filter(s => !s.earnings_hold)).map(x => [x.ticker, x])), gold = new Map((SB_GOLD.cands || []).map(c => [c.s.ticker, c.kr || (SB_GOLD.m.get(sbGoldKey(c.s)) || {}).ok ? 1 : 2])), bw = typeof breadthNow === 'function' ? breadthNow() : null, qg = qqqGrade();
    const row = s => { const ds = (R.days.get(s.ticker) || []).slice(0, 3), t3 = ds.map(d => { const x = R.st.get(d + '|' + s.ticker); return [num(d), x ? tk[x.tier] || 0 : null]; }), it = sbItemsFor(s, { main: true }).filter(x => !x.site), up = it.filter(x => x.kind === 'green' || x.kind === 'blue').map(x => x.title || x.name || x.label || x.code), pw = patternWidgetRows([s])[0], rec = tickerStrongRecord(s), b = tickerHitScore(rec), h5 = rec && (rec.strong || rec)[5];
      return { t: s.ticker, n: s.name, m: isKR(s.ticker) ? 'kr' : 'us', k: s.category || '', lev: !!(s.leveraged || LEVERAGED[s.ticker]), d: num(s.last_date), g: s.sig.grade, q: t3.length && t3[0][0] === num(s.last_date) ? t3[0][1] : 0, t3, au: gold.get(s.ticker) || 0, up, cdl: pw && pw.p >= 3 ? pw.label : '', bb: s.bb_pos == null ? null : Math.round(s.bb_pos * 10) / 10, vr: s.vol_ratio, ev: s.earnings && s.earnings.date ? num(s.earnings.date) : null, hold: !!s.earnings_hold, hit: b ? { l: b.kindLabel, h: b.h, r: Math.round(b.rate), n: b.n } : null, h5: h5 && h5.n ? [Math.round(h5.rate), h5.n] : null, red: it.some(x => x.kind === 'red') }; };
    const L = A.filter(s => !s._benchmark).map(row);
    return { asof: num(q.last_date), lv: LV[(state.data.market || {}).level] || null, lkr: LV[(A.find(s => isKR(s.ticker) && s.market_level) || {}).market_level] || null, qqq: { p: q.price, g: q.sig.grade, tn: q.sig.label || '', s3: !!qg.bulb, b3: (L => { const i = L.findIndex(x => x.bulb); return i < 0 ? null : num(L[i].d); })(qqqSignalHistory(q).slice().sort((a, b) => a.d < b.d ? 1 : -1).slice(0, 3)), down, vxn: ex.vxn && [ex.vxn.value, ex.vxn.prev], br: bw && bw.n >= 20 ? Math.round(bw.pct * 10) / 10 : null }, ai: { d: num(C3.asof || 0), w: !!C3.abstain, k: C3.picks || 0, r: (C3.rows || []).slice(0, 5).map(x => [x.rank, x.name, x.pick ? 1 : 0]) }, on: L.filter(x => x.t3.some(y => y[1] > 0)), bulz: L.find(x => x.t === 'BULZ') || null, n: L.length };
  }

  /* ══ 고정 규칙 엔진 — 살지 말지는 여기서만 정한다. 돌려주는 값: {st, head, lv, buy, on, c, why, w, ord} ══ */
  const P = {
    r3: { w: 1 / 3, wt: '한 개에 자산의 3분의 1', lim: '다음 거래일 시가 · 지정가 없음', tp: '없음', out: '주 마지막 종가가 50일선 아래면 다음 거래일 시가에 팔아요', rule: 'AI 종합 분석 v2 상위 3개 테마 ETF가 5일선·20일선 위이고 최근 5일 수익이 플러스일 때' },
    r5: { w: .2, wt: '한 종목 20%, 최대 5개', lim: '다음 거래일 시가 · 지정가 없음', tp: '없음', out: '20거래일째 종가에 팔아요', rule: '지금 흐름(중립)에서는 기회신호가 켜진 미국 종목' },
    r4: { w: .2, wt: '한 종목 20%, 최대 5개', lim: '다음 거래일 시가 · 지정가 없음', tp: '없음', out: '20거래일째 종가에 팔아요', rule: '시장 흐름이 중립이고 미국 종목에 황금신호가 켜졌을 때' },
    r1: { w: .25, wt: '자산의 25%', lim: '다음 거래일 시가 · 지정가 없음', tp: '산 값보다 3% 위에 지정가', out: '3거래일 안에 닿지 않으면 종가에 팔아요', rule: 'TQQQ에 기회신호가 켜졌을 때' },
    r2: { w: 1, wt: '자산 전부', lim: '다음 거래일 시가 · 지정가 없음', tp: '산 값보다 5% 위에 지정가', out: '2거래일 안에 닿지 않으면 종가에 팔아요', rule: 'BULZ에 기회신호가 켜졌을 때' },
    e2: { w: .05, wt: '자산의 5%', lim: '다음 거래일 시가 · 지정가 없음', tp: '산 값보다 3% 위에 지정가', out: '20거래일 안에 닿지 않으면 종가에 팔아요', rule: '나스닥이 매수 우위 3단계일 때 TQQQ' },
    e1: { w: .25, wt: '한 번에 25%씩', lim: '다음 거래일 시가 · 지정가 없음', tp: '없음', out: '주 마지막 거래일마다 다시 비교해요', rule: '기술주와 배당·방어주의 20일 수익을 비교해 앞선 쪽으로' },
    e3: { w: .3, wt: '3단계 때 TQQQ 30%', lim: '다음 거래일 시가 · 지정가 없음', tp: 'TQQQ만 산 값보다 3% 위에 지정가', out: '20거래일 안에 팔고 원래 비중으로 되돌려요', rule: '나스닥이 매수 우위 3단계일 때 TQQQ' },
    x1: { w: .25, wt: '자산의 25%', lim: '다음 거래일 시가 · 지정가 없음', tp: '산 값보다 3% 위에 지정가', out: '10거래일 안에 닿지 않으면 종가에 팔아요', rule: '최근 3거래일 안에 나스닥이 매수 우위 3단계가 되고 반등 신호가 하나 더 겹쳤을 때 TQQQ' },
    x2: { w: .2, wt: '한 종목 20%, 최대 5개', lim: '다음 거래일 시가 · 지정가 없음', tp: '없음', out: '산 날을 포함해 20거래일째 종가에 팔아요', rule: '매수신호가 켜진 미국 종목에 근거 여섯 개 중 세 개 이상이 겹쳤을 때' },
    x3: { w: .2, wt: '한 종목 20%, 최대 5개', lim: '다음 거래일 시가 · 지정가 없음', tp: '없음', out: '산 날을 포함해 20거래일째 종가에 팔아요', rule: '매수신호가 켜진 국내 종목에 정밀신호, 모양, 적중률이 모두 맞을 때' },
    kd: { w: .2, wt: '한 종목 20%, 최대 5개', lim: '10시 자료를 본 뒤 다음 60분봉 종가 · 지정가 없음', tp: '없음', out: '2거래일째 종가에 팔아요', rule: '첫 1시간에 2~15% 오른 주도 테마 대형주이고 거래량이 평소의 2배 이상일 때' },
    dkr: { w: .1, wt: '매달 넣을 돈을 10종목에 똑같이', lim: '매달 첫 거래일 · 지정가 없음', tp: '스윙 물량만 산 값보다 5% 위에서 절반', out: '배당이 20% 넘게 줄면 다른 종목으로 바꿔요', rule: '분기마다 고른 배당주 10종목' }
  };
  P.dus = P.dkr;
  const near = (d, a, n) => { if (!d) return false; const t = v => new Date(Math.floor(v / 1e4), Math.floor(v / 100) % 100 - 1, v % 100), k = (t(d) - t(a)) / 864e5; return k >= 0 && k <= n * 1.45; };
  const sigOf = x => { const i = x.t3.findIndex(y => y[1] > 0); return i < 0 ? '' : `${x.au && !i ? '황금신호' : TN[x.t3[i][1]]} · ${ms(x.t3[i][0])}`; };
  /* 다른 모듈이 로봇을 더할 때: reg(id, 판정 함수) */
  const EX = {}, reg = (id, f) => { EX[id] = f; };
  /* 로봇 기록이 끝난 날. 사이트 종가가 이보다 새로우면 기록에만 있는 값(TQQQ 신호·ETF 20일 수익)은 '확인 못 함'으로 둔다 */
  let REC = 0; const until = d => { REC = d; };
  function check(id, X, now24) {
    if (EX[id]) { const z = EX[id](X), n = z.hit.length; return { id, st: n ? 'buy' : 'wait', head: n ? `오늘 조건을 채운 종목이 ${n}개 있어요` : '신규 매수 대기예요', lv: X.lv, see: [], p: P[id], asof: X.asof, ...z }; }
    const p = P[id], us = X.on.filter(x => x.m === 'us' && x.d === X.asof), kr = X.on.filter(x => x.m === 'kr'), q3 = X.qqq.s3, c = [], hit = []; let head = '', st = 'wait', why = '', see = [];
    const nq = () => c.push([q3 ? 'y' : 'n', '나스닥 매수 우위 3단계', q3 ? '켜짐' : '꺼짐'], [X.qqq.down >= 3 ? 'y' : 'n', '3일 연속 하락', `${X.qqq.down}일째`], [X.qqq.vxn[1] >= 28 && X.qqq.vxn[0] < X.qqq.vxn[1] ? 'y' : 'n', '공포지수 28 이상에서 꺾임', X.qqq.vxn[0].toFixed(1)], [X.qqq.br != null && X.qqq.br < 30 && X.qqq.vxn[0] < X.qqq.vxn[1] ? 'y' : 'n', '바닥권 + 공포지수 꺾임', X.qqq.br == null ? '확인 못 함' : `20일선 위 ${X.qqq.br}%`]);
    if (id === 'r3') { c.push([X.ai.w ? 'n' : 'y', 'AI 종합 분석 v2', X.ai.w ? '관망 · 기준을 넘은 테마 없음' : `상위 ${X.ai.k}개 선택`]); X.ai.r.slice(0, 3).forEach(r => c.push(['w', `순위 ${r[0]}위`, `${r[1]}${r[2] ? '' : ' · 관찰만'}`])); c.push(['w', '대표 ETF 이동평균', X.ai.w ? '고른 테마가 없어 볼 것이 없음' : '사이트에서 아직 확인 못 함']); if (X.ai.w) why = 'AI 종합 분석 v2가 ‘관망’이에요. 순위는 나와 있지만 살 기준을 넘은 테마가 없어요.'; else { st = 'part'; why = '고른 테마의 대표 ETF 가격이 사이트에 없어 마지막 조건을 확인하지 못했어요.'; } }
    else if (id === 'r5') { c.push(['y', '시장 흐름', X.lv]); if (X.lv === '중립') { const L = us.filter(x => x.q === 3 && !x.lev); L.forEach(x => hit.push([x.n, x.t, sigOf(x)])); c.push([L.length ? 'y' : 'n', '기회신호가 켜진 미국 종목', L.length ? `${L.length}종목` : '없음']); why = '중립장에서는 기회신호가 켜진 미국 종목만 사는데, 관심종목 안에 켜진 종목이 없어요.'; see = us.filter(x => x.q > 0 && x.q < 3); } else { st = 'part'; why = `${X.lv}장 조건은 대표 ETF 가격이 필요해 사이트에서 아직 확인하지 못해요.`; } }
    else if (id === 'r4') { const L = us.filter(x => x.au === 1), W = us.filter(x => x.au === 2); c.push([X.lv === '중립' ? 'y' : 'n', '시장 흐름이 중립', X.lv], [L.length ? 'y' : 'n', '황금신호가 켜진 미국 종목', L.length ? `${L.length}종목` : '없음']); if (X.lv === '중립') L.forEach(x => hit.push([x.n, x.t, sigOf(x)])); if (W.length) { st = 'part'; c.push(['w', '장중 확인 전인 후보', W.map(x => x.n).join(', ')]); } see = kr.filter(x => x.au === 1); why = `미국 종목에는 황금신호가 켜지지 않았어요.${see.length ? ` 오늘 황금신호 ${see.length}종목은 ${see.length > 1 ? '모두 ' : ''}국내 종목이라 이 로봇은 사지 않아요.` : ''}`; }
    else if (id === 'r1' && REC && X.asof > REC) { st = 'part'; c.push(['w', 'TQQQ 기회신호', '확인 못 함'], ['w', '사이트의 TQQQ 카드', '아직 없음']); why = `TQQQ는 사이트 종목 목록에 없어서 오늘 신호를 확인하지 못해요. 마지막 기록은 ${md(REC)} 종가의 ‘중립’이에요.`; }
    else if (id === 'r1') { st = 'part'; c.push(['n', 'TQQQ 기회신호', '꺼짐 · 12/24 로봇 기록'], ['w', '사이트의 TQQQ 카드', '아직 없음']); why = '12월 24일 종가에 TQQQ 신호는 ‘중립’이었어요.'; }
    else if (id === 'r2') { const b = X.bulz, o = b && b.q === 3; c.push([o ? 'y' : 'n', 'BULZ 기회신호', b ? (o ? '켜짐' : `꺼짐 · 지금 ${GN[b.g]}`) : '확인 못 함']); if (o) hit.push([b.n, 'BULZ', sigOf(b)]); why = 'BULZ 카드에 기회신호가 켜지지 않았어요.'; }
    else if (id === 'e2' || id === 'x1') { nq(); if (id === 'x1') { c.shift(); c.unshift([X.qqq.b3 ? 'y' : 'n', '최근 3거래일 나스닥 매수 우위 3단계', X.qqq.b3 ? ms(X.qqq.b3) : '없음']); if (X.qqq.b3 && !q3) st = 'part'; } if (q3 && id === 'e2') hit.push(['나스닥 3배', 'TQQQ', `나스닥 매수 우위 3단계 · ${ms(X.asof)}`]); why = (n => `3단계는 세 가지 가운데 두 가지가 겹쳐야 켜져요. 오늘은 ${n ? `${n}가지만 맞아요.` : '하나도 맞지 않아요.'}`)(c.filter((x, i) => i && x[0] === 'y').length); }
    else if ((id === 'e1' || id === 'e3') && REC && X.asof > REC) { st = 'part'; c.push(['w', '기술주 20일 수익', '확인 못 함'], ['w', '배당·방어주 20일 수익', '확인 못 함']); if (id === 'e3') { c.push([q3 ? 'y' : 'n', '나스닥 매수 우위 3단계', q3 ? '켜짐' : '꺼짐']); if (q3) hit.push(['나스닥 3배', 'TQQQ', `나스닥 매수 우위 3단계 · ${ms(X.asof)}`]); } why = `비교에 쓰는 ETF가 사이트에 없어서 오늘 비교는 확인하지 못해요. 마지막 비교는 ${md(REC)} 종가예요.`; }
    else if (id === 'e1' || id === 'e3') { const g = now24, t = g[0] > g[1]; c.push([t ? 'y' : 'w', '기술주 20일 수익', pc(g[0])], [t ? 'w' : 'y', '배당·방어주 20일 수익', pc(g[1])]); if (id === 'e3') c.push([q3 ? 'y' : 'n', '나스닥 매수 우위 3단계', q3 ? '켜짐' : '꺼짐']); st = 'move'; hit.push([t ? '나스닥 2배' : '미국 배당주', t ? 'QLD' : 'SCHD', `20일 수익 비교 · ${ms(X.asof)}`]); if (id === 'e3' && q3) hit.push(['나스닥 3배', 'TQQQ', `나스닥 매수 우위 3단계 · ${ms(X.asof)}`]); why = id === 'e3' && !q3 ? 'TQQQ는 나스닥이 매수 우위 3단계여야 사요. 지금은 아니에요.' : ''; }
    else if (id === 'x2' || id === 'x3') {
      const L = (id === 'x2' ? us : kr).filter(x => x.g === 5 && !x.lev), D = L.map(x => { const e = [x.q >= 2, x.up.length > 0 || !!x.cdl || (x.bb != null && x.bb <= 10), !!x.h5 && x.h5[1] >= 15 && x.h5[0] >= 60], stop = near(x.ev, x.d, 20) || x.hold ? '실적 발표가 가까움' : x.red ? '주의 신호가 켜짐' : ''; return { x, e, stop, k: e.filter(Boolean).length }; });
      D.sort((a, b) => b.k - a.k); D.forEach(z => { const no = ['정밀신호', '캔들·볼린저 모양', '적중률'].filter((_, i) => !z.e[i]), ok = id === 'x3' && !no.length && !z.stop; if (ok) hit.push([z.x.n, z.x.t, sigOf(z.x)]); c.push([ok ? 'y' : 'n', z.x.n, z.stop || (id === 'x2' ? `확인된 근거 ${z.k}개` : no.length ? `${no.join('·')} 부족` : '모두 맞음')]); });
      if (!L.length) c.push(['n', '매수신호가 켜진 종목', '없음']); if (id === 'x2') { c.push(['w', '업종 흐름 · 경제·유동성', '아직 연결 안 됨']); if (D.some(z => !z.stop && z.k >= 1)) st = 'part'; } why = !L.length ? '매수신호가 켜진 종목이 없어요.' : id === 'x3' ? '매수신호는 켜졌지만 정밀신호, 모양, 적중률이 한 종목에서 모두 맞지 않았어요.' : (z => z.k >= 1 && !z.stop ? `${z.x.n}는 확인된 근거가 ${z.k}개예요. 업종 흐름과 경제·유동성은 사이트에 아직 연결되지 않아서, 세 개를 채웠는지 확인될 때까지 사지 않아요.` : '매수신호는 켜졌지만 겹친 근거가 세 개에 못 미쳐요.')(D[0]); }
    else if (id === 'kd') { st = 'part'; c.push(['w', '첫 1시간 자료', '장이 열리고 1시간 뒤에 나와요'], ['w', '사이트 연결', '아직 안 됨']); why = '이 로봇은 장중 첫 1시간 값으로 골라요. 종가만으로는 고를 수 없어요.'; }
    else { st = 'month'; c.push(['w', '다음 적립', X.asof >= 20270104 ? '다음 달 첫 거래일' : id === 'dkr' ? '1월 첫 거래일' : '1월 4일']); why = '매달 첫 거래일에만 사는 로봇이에요.'; }
    if (hit.length && st !== 'move') st = 'buy';
    head = { buy: `오늘 조건을 채운 종목이 ${hit.length}개 있어요`, move: `다음 거래일 시가에 ${hit[0] ? hit[0][1] : ''}로 25% 옮겨요`, month: '다음 적립일을 기다려요' }[st] || (REC && X.asof > REC && /^(r1|e1|e3)$/.test(id) ? '오늘 조건은 확인하지 못했어요' : '신규 매수 대기예요');
    return { id, st, head, lv: id === 'x3' || id === 'kd' || id === 'dkr' ? X.lkr || '확인 못 함' : X.lv, c, hit, see, why, p, asof: id === 'x3' || id === 'kd' || id === 'dkr' ? Math.max(...kr.map(x => x.d), 0) || X.asof : X.asof };
  }
  const ye = t => { const c = t.charCodeAt(t.length - 1) - 0xac00; return t + (c >= 0 && c < 11172 && c % 28 ? '이에요' : '예요'); };
  const won = v => v >= 1e8 ? `${(v / 1e8).toLocaleString('en-US', { maximumFractionDigits: 1 })}억 원` : `${Math.round(v / 1e4).toLocaleString('en-US')}만 원`;

  /* ══ Gemini에 넘기는 사실 묶음과 답 거르기 ══ */
  const facts = (b, k, cash, own) => [own ? '[질문의 답]' : '[로봇의 오늘 판단]', `- 로봇 이름: ${b.name}. 모의계좌로만 연습하는 연구용 로봇이다. 아직 검증 중이다.`, `- ${(k.at || ms(k.asof))} 종가 기준 시장 국면은 ${k.lv}.`, `- 오늘 판단: ${k.head}`, k.hit.length ? '' : '- 조건을 채운 종목 없음 · 신규 매수 대기', k.why ? `- 이유: ${k.why}` : '', '[오늘 조건 확인]', ...k.c.map(x => `- ${{ y: '맞음', n: '안 맞음', w: '참고' }[x[0]]}: ${x[1]} = ${x[2]}`), ...k.hit.map(h => `- 조건을 채운 종목: ${h[0]} (${h[1]}) · ${h[2]}`), '[로봇 규칙 · 고정]', `- 사는 조건: ${k.p.rule}`, `- 비중: ${k.p.wt} · 모의 투자금 ${won(cash)}이면 ${won(cash * k.p.w)}`, `- 매수 주문: ${k.p.lim}`, `- 익절: ${k.p.tp}`, `- 청산: ${k.p.out}`, '- 손절 주문: 없음', '- 조건을 채우지 못한 종목은 사지 않는다. 다른 종목으로 바꾸거나 규칙을 바꾸지 않는다.'].filter(Boolean);
  /* 사실에 없는 종목 코드·숫자·권유 문장이 있으면 그 문장을 버린다. 남는 문장이 없으면 규칙 답을 쓴다 */
  const vet = (T, L, all = []) => { const f = L.join('\n'), n = new Set((f.match(/\d+(?:\.\d+)?/g) || []).map(Number)); return T.filter(t => !(t.match(/\d+(?:\.\d+)?/g) || []).some(v => !n.has(+v)) && !(t.match(/\b[A-Z]{2,5}\b/g) || []).some(v => !f.includes(v) && !['AI', 'ETF', 'VXN'].includes(v)) && !all.some(x => t.includes(x) && !f.includes(x)) && !/(지금|오늘|당장)[^.]{0,12}(사세요|매수하세요|팔아\s?버리)|추천(해요|합니다|드려)|확실(히|해)|보장/.test(t)); };

  /* ══ 화면 ══ */
  const cond = L => `<ul class="cd">${L.map(c => `<li class="${c[0]}">${svg(IC[c[0]])}<span>${esc(c[1])}</span><em>${esc(c[2])}</em></li>`).join('')}</ul>`;
  const tag = id => `${esc(F[id].t)}`;
  const shot = (s, base) => s.img ? `<div class="gd-sh" style="--r:${s.h.toFixed(3)}"><img class="lt" src="${base}${s.img}.webp?v=3" alt="사이트의 ${esc(s.n)} 화면" width="700" height="${Math.round(700 * s.h)}" loading="lazy" decoding="async"><img class="dk" src="${base}${s.img}_d.webp?v=3" alt="" width="700" height="${Math.round(700 * s.h)}" loading="lazy" decoding="async"></div>` : '';
  const line = (k, t, m, h, S) => `<details class="fold ad-f" data-fd="${k}" ${S.fd[k] ? 'open' : ''}><summary><span>${t}<small>${m}</small></span></summary><div>${h}</div></details>`;
  /* 지금이니 활용법: 접힌 줄에 길을 적고, 펼치면 사이트 화면·쓰는 법·바로가기·로봇이 따로 더한 조건 */
  function use(b, S, o = {}) {
    const f = F[b.id], base = o.img || 'img/', k = f.f.length ? Math.min(S.gi || 0, f.f.length - 1) : -1, s = k < 0 ? null : SITE[f.f[k]];
    return line('use', '지금이니 활용법', esc(f.p), `${f.f.length > 1 ? `<div class="sg gd-t" role="group" aria-label="기능 고르기">${f.f.map((x, i) => `<button type="button" data-gi="${i}" aria-pressed="${i === k}">${esc({ ai: 'AI 순위', lv: '시장 흐름', sum: '기회신호', gold: '황금신호', card: '종목 카드', hit: '적중률', earn: '실적' }[x])}</button>`).join('')}</div>` : ''}
      ${f.u.length ? `<h4>사이트에서 이렇게 봐요</h4><ul class="gd-u">${f.u.map(x => `<li>${esc(x)}</li>`).join('')}</ul>` : ''}
      ${s ? `<button type="button" class="gd-s" data-gj="${s.go}" aria-label="사이트의 ${esc(s.n)} 화면 보기">${shot(s, base)}${s.img ? '' : `<span class="gd-e">${esc(s.n)}</span>`}</button><p class="gd-at">${esc(s.at)}</p>` : ''}
      ${s || f.go ? `<div class="bt"><button type="button" class="no" data-gj="${s ? s.go : f.go}">${svg(IC.go)}사이트에서 보기</button></div>` : ''}
      <h4>로봇이 따로 더한 조건</h4><ul class="gd-u">${f.m.map(x => `<li>${esc(x)}</li>`).join('')}</ul>${f.gap ? `<p class="s gd-g">${esc(f.gap)}</p>` : ''}`, S);
  }
  const hits = k => k.hit.length ? `<ul class="gd-h">${k.hit.map(h => `<li><b>${esc(h[0])}</b><small>${esc(h[1])}</small><em>${esc(h[2])}</em></li>`).join('')}</ul>` : '';
  /* 오늘 조건: 규칙 엔진 결과. 채운 종목이 없으면 '신규 매수 대기' */
  function today(b, X, S, o = {}) {
    const k = check(b.id, X, o.now24); return line('now', '오늘 조건 확인', `${esc(k.head)} · ${(k.at || ms(k.asof))} 종가`, `${k.why ? `<p>${esc(k.why)}</p>` : ''}${cond(k.c)}${hits(k)}${k.see.length ? `<p class="s">참고로 켜진 신호: ${k.see.slice(0, 4).map(x => `${esc(x.n)} ${esc(sigOf(x))}`).join(', ')}</p>` : ''}`, S);
  }
  /* 따라하기 답: 규칙 엔진 결과만 옮긴다 */
  function follow(b, X, now24, cash = 5e6) {
    const k = check(b.id, X, now24), a = `${won(cash * k.p.w)}`, dl = L => `<dl class="kv">${L.map(x => `<dt>${esc(x[0])}</dt><dd>${esc(x[1])}</dd>`).join('')}</dl>`, C = [1e6, 5e6, 1e7];
    return `<div class="gd-f" data-gf="${b.id}"><p class="gd-l">모의 따라하기 · 실제 매수 권고가 아니에요</p><h4>${esc(k.head)}</h4>${k.why ? `<p>${esc(k.why)}</p>` : ''}
      ${dl([['시장 국면', `${k.lv} · ${(k.at || ms(k.asof))} 종가`], ['사는 조건', k.p.rule]])}<h5>오늘 조건 확인</h5>${cond(k.c)}
      <h5>조건을 채운 종목</h5>${hits(k) || `<p class="s">${/못했어요$/.test(k.head) ? '오늘 조건을 확인하지 못해 고르지 않아요.' : '없어요. 신규 매수 대기예요.'}</p>`}${k.see.length ? `<p class="s">참고로 켜진 신호: ${k.see.slice(0, 4).map(x => `${esc(x.n)} ${esc(sigOf(x))}`).join(', ')}</p>` : ''}
      <h5>신호가 켜지면 이렇게 사요</h5><div class="sg" role="group" aria-label="모의 투자금">${C.map(v => `<button type="button" data-gc="${v}" aria-pressed="${v === cash}">${won(v)}</button>`).join('')}</div>${dl([['모의매수', `${a} · ${k.p.wt}`], ['매수 주문', k.p.lim], ['익절', k.p.tp], ['청산', k.p.out], ['손절 주문', '없음']])}</div>`;
  }
  const chips = () => [['why', '왜 오늘은 이렇게 해요?'], ['how', '얼마씩 사고 언제 팔아요?'], ['where', '사이트 어디에서 확인해요?'], ['last', '최근 매매를 보여 주세요'], ['risk', '조심할 점은요?']];
  /* 이어지는 질문: 규칙 답(문장 배열). 모르는 질문은 모른다고 한다 */
  const kind = q => /골라|추천|바꿔|바꾸|대신|다른 (종목|거)|네가|알아서|그냥 사|사도 (돼|될|되)|사면 (안 ?(돼|되)|돼|되)|사라고|찍어/.test(q) ? 'fix' : /손절/.test(q) ? 'stop' : /왜|이유|(^|\s)안 ?(사|샀)/.test(q) ? 'why' : /오를까|내일|켜질까|전망|예측/.test(q) ? 'next' : /얼마|비중|금액|언제 ?팔|익절|지정가|손절|청산/.test(q) ? 'how' : /어디|화면|메뉴|확인/.test(q) ? 'where' : /최근|지난|내역|매매/.test(q) ? 'last' : /위험|조심|손실|낙폭|믿/.test(q) ? 'risk' : /조건|기준|어떤 종목|뭐 ?사|종목/.test(q) ? 'cond' : null;
  function reply(kd, b, X, now24, cash = 5e6, last) {
    const k = check(b.id, X, now24), f = F[b.id];
    if (kd === 'why') return [k.st === 'buy' ? '사는 조건이 모두 맞은 종목이 있어서예요.' : k.st === 'move' ? '기술주와 배당·방어주의 20일 수익을 비교한 결과예요.' : k.why, k.c.map(c => `${c[1]}: ${c[2]}`).join(', ') + '.'];
    if (kd === 'fix') return ['로봇 규칙은 고정이라 제가 종목을 고르거나 조건을 바꾸지 않아요.', k.hit.length ? `오늘 규칙대로 고른 것은 ${k.hit.map(h => `${h[0]}(${h[1]})`).join(', ')}예요.` : '오늘 조건을 채운 종목이 없어서 신규 매수 대기예요.', `사는 조건: ${k.p.rule}.`];
    if (kd === 'stop') return ['이 로봇은 손절 주문을 걸지 않아요.', `파는 때: ${k.p.out}.`];
    if (kd === 'next') return ['앞으로 오를지, 신호가 켜질지는 미리 알 수 없어요.', `사는 조건: ${k.p.rule}.`, '종가가 확정된 뒤 조건이 맞으면 그때 알려 드려요.'];
    if (kd === 'how') return [`${ye(k.p.wt)}. 모의 투자금이 ${won(cash)}이면 ${won(cash * k.p.w)}이에요.`, `매수 주문: ${k.p.lim}.`, `익절: ${k.p.tp}.`, `${k.p.out}. 손절 주문은 없어요.`];
    if (kd === 'where') return f.f.length ? [...f.f.map(x => `${SITE[x].n}: ${SITE[x].at}`), ...(f.gap ? [f.gap] : [])] : [f.gap];
    if (kd === 'cond') return [`${k.p.rule} 사요.`, k.hit.length ? `조건을 채운 종목은 ${k.hit.map(h => `${h[0]}(${h[2]})`).join(', ')}예요.` : '오늘 조건을 채운 종목은 없어요. 신규 매수 대기예요.'];
    if (kd === 'last') return last || ['최근 매매 기록이 없어요.'];
    if (kd === 'risk') return ['아직 검증 중인 로봇이라 모의계좌로만 연습해요.', b.win != null && b.pr && b.pr.wr ? `과거 기록에서 가장 크게 잃은 매매는 ${pc(b.pr.wr.lo)}였어요.` : b.lo != null ? `과거 기록에서 가장 크게 잃은 매매는 ${pc(b.lo)}였어요.` : `과거 기록에서 자산이 가장 많이 줄었을 때는 ${String(b.dd).replace('-', '−')}%였어요.`, '손절 주문을 걸지 않는 로봇이라 정한 날까지 손실이 커질 수 있어요.'];
    return ['이 질문은 로봇 기록과 규칙만으로 답할 수 없어요. 아래 질문을 눌러 보세요.'];
  }

  /* ══ 매매 한 건: 산 날 사이트에 켜져 있던 신호. w = 그날까지 자료로 다시 계산한 값(rt-why.py), 없으면 '기록 없음' ══ */
  const EV = ['정밀신호', '캔들·볼린저 모양', '당일 매수세', '종목별 적중률', '업종 흐름', '경제·유동성'];
  /* 신호 이름은 사이트(index.html SB_NAMES)와 같은 글자를 쓴다. 사이트에 붙이면 그쪽 이름을 그대로 읽는다 */
  const NM = Object.assign({ B_DIVUP: '과매도 뒤 RSI 상승 다이버전스', B_ENGULF: '과매도 뒤 상승장악형', B_HAMMER: '볼밴 하단 망치형', B_MSTAR: '과매도 뒤 샛별형(상승반전)', B_VOLUP: '과매도 뒤 거래량 실린 양봉', B_SUPPORT: '120일 지지선 반등', B_STOCH: '과매도 뒤 스토캐스틱 K≤20 골든', B_BBLO: '과매도 뒤 볼밴 하단 재진입', B_MA5: '과매도 뒤 5일선 안착(2일)', B_G520: '과매도 뒤 5·20일선 골든크로스', U_MA20: '20일선 돌파(60일선 상승 중)', U_BREAK: '거래량 동반 20일 고점 돌파', U_G520: '5·20일선 골든크로스', U_G2060: '20·60일선 골든크로스', U_PULL: '눌림목 뒤 추세 재개', R5_SEMI: '반도체 5일 반등 매수', M_SEMI: '반도체 과매도 반등', M_IND: '산업재 과매도 반등', M_HOUSE: '주택 과매도 반등', M_QUANT: '양자 과매도 반등' }, typeof SB_NAMES === 'object' ? SB_NAMES : {});
  const AIM = { r1: ['TQQQ 기회신호', '+3%', 3], r2: ['BULZ 기회신호', '+5%', 2], e2: ['나스닥 매수 우위 3단계', '+3%', 20], x1: ['나스닥 매수 우위 3단계', '+3%', 10] };
  function sigName(b, w, T) {
    if (AIM[b.id]) return AIM[b.id][0]; if (b.id === 'r4') return '황금신호'; if (b.id === 'x2' || b.id === 'x3') return w && w.q ? (w.au ? (b.id === 'x2' ? '황금신호(종가 기준)' : '황금신호') : TN[w.q]) : '매수신호'; if (b.id === 'kd') return '주도 테마';
    if (T) { const a = T.ev.find(x => x[0] === 'AI 종합 순위'); if (a) return `AI 종합 순위 ${a[1].split(' · ')[0]}`; if (T.g === 'strong') return '기회신호'; if (T.g === 'qld') return '공포지수 꺾임'; if (T.g === 'care') return '교차 근거 3개'; } return '기록 없음';
  }
  function trade(b, t, w, T, kr) {
    const A = AIM[b.id], wd = T && T.d ? T.d : t[0], cur = v => v == null ? null : kr ? `${Math.round(v).toLocaleString('en-US')}원` : `$${v.toFixed(2)}${typeof wonTxt === 'function' && /^\d{8}$/.test(wd) ? wonTxt(v, wd) : ''}`, p = T && T.p ? T.p : w && w.p, hold = w && w.n === 0 ? '산 날 바로 매도' : w && w.n != null ? `${w.n}거래일${w.gap > 1 ? ` · 가격 자료가 빠진 ${w.gap}일 포함` : ''}` : null, ai = T && T.ev.find(x => x[0] === 'AI 종합 순위'), tp = T && T.tp ? cur(T.tp) : A && p ? cur(p * (1 + parseFloat(A[1]) / 100)) : null;
    const evs = w && w.v != null && b.id[0] === 'x' ? EV.filter((_, i) => w.v >> i & 1).join(', ') || '없음' : T ? T.ev.filter(x => !/^(AI 종합 순위|이 종목 과거 적중률|신호 날 종가)$/.test(x[0])).map(x => `${x[0]} ${String(x[1]).replace(/\$([\d,]+(?:\.\d+)?)/g, (m, a) => m + (typeof wonTxt === 'function' ? wonTxt(+a.replace(/,/g, ''), T.s) : ''))}`).join(', ') : w && w.ex ? w.ex.map(x => x.replace('VXN', '공포지수')).join(', ') : b.id === 'kd' ? '첫 1시간 상승률·거래량 (그날 값은 저장하지 않음)' : null, h0 = T && T.ev.find(x => x[0] === '이 종목 과거 적중률'), hit = h0 ? h0[1] : w && w.hr && w.hr[1] ? `${w.hr[0]}% (${w.hr[1]}번)` : ai || A || b.id === 'kd' || (T && T.g === 'qld') ? '이 로봇은 쓰지 않음' : '기록 없음';
    const out = T ? T.why : t[8] === 1 ? '익절 지정가에 닿음' : null, sell = t[8] === 2 ? '아직 보유 중' : { 기한: '정한 날이 됨', 익절: '익절 지정가에 닿음' }[out] || out || (A ? `${A[2]}거래일 안에 익절가에 닿지 않음` : '정한 날이 됨');
    const L = [['신호가 켜진 날', w && w.s ? md(w.s) : T ? md(T.s) : '기록 없음'], ['사이트 신호', sigName(b, w, T) + (ai ? ` · ${ai[1].split(' · ')[1]}` : '')], ['함께 본 근거', evs || '기록 없음'], ...(w && w.g != null && b.id !== 'kd' ? [['그날 캔들 신호', w.c ? NM[w.c] || w.c : '없음'], ['그날 오늘의 신호', (w.u || '').split('|').filter(x => NM[x]).map(x => NM[x]).join(', ') || '없음']] : []), ['그날의 적중률', hit], ['매수 주문', b.id === 'kd' ? '다음 60분봉 종가' : '다음 거래일 시가 · 지정가 아님'], ['체결가', p ? cur(p) : '기록 없음'], ['익절가', tp || '없음'], ['매도 이유', sell], ['실제 보유', hold || '기록 없음'], ['SPY보다', pc(t[2] - t[4]) + 'p'], ['QQQ보다', pc(t[2] - t[5]) + 'p']];
    if (kr && t[6] != null) L.push(['KODEX200보다', pc(t[2] - t[6]) + 'p']); return `<dl class="kv">${L.map(x => `<dt>${esc(x[0])}</dt><dd>${esc(x[1])}</dd>`).join('')}</dl>`;
  }

  /* ══ 사이트 안에서 바로 이동(사이트에 붙였을 때만 쓴다) — 기존 이동 함수만 부른다 ══ */
  function jump(k) {
    const [a, v] = k.split(':'), tab = t => { const b = document.querySelector(`#tabs [data-tab="${t}"]`); if (b) b.click(); }, until = (f, n = 40) => new Promise(r => { const go = i => { const e = f(); if (e || i <= 0) return r(e || null); setTimeout(() => go(i - 1), 100); }; go(n); }), see = e => { if (!e) return false; for (let x = e; x; x = x.parentElement) if (x.tagName === 'DETAILS') x.open = true; e.scrollIntoView({ block: e.getBoundingClientRect().height > innerHeight * .7 ? 'start' : 'center' }); return true; };
    if (a === 'card') { gotoStock(v); return Promise.resolve(true); }
    if (a === 'all') { tab('all'); return Promise.resolve(true); }
    if (a === 'earn') { tab('all'); return until(() => [...document.querySelectorAll('main button,.ctl button')].find(b => b.offsetParent && b.textContent.trim() === '실적')).then(b => { if (b) b.click(); return !!b; }); }
    if (a === 'ai') { tab('econ'); return until(() => document.querySelector('[data-ec="lqm:pro"]')).then(b => { const o = [...document.querySelectorAll('[data-ec="lqm:pro"]')].find(x => x.offsetParent) || b; if (o) o.click(); return until(() => { const h = document.querySelector('.xv-h[data-xv=top]'); return h && h.shadowRoot && h.shadowRoot.querySelector('section.core'); }); }).then(see); }
    tab('theme'); return until(() => a === 'gold' ? document.querySelector('.mu-gc') : a === 'flow' ? [...document.querySelectorAll('h3')].find(x => /한국/.test(x.textContent) && x.offsetParent) : document.querySelector('section.mu.mu-sig')).then(see);
  }
  return { SITE, F, P, CS, NM, IC, esc, svg, reg, until, collect, check, facts, vet, use, today, line, follow, chips, kind, reply, trade, sigName, jump, tag, won };
})();
