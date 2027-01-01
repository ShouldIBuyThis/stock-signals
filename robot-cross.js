/* 모의매매 로봇(실험실) · 네 신호 로봇 — 최근 3거래일 강한매수 AND 상승 캔들 AND 상승 오늘의 신호 AND 종목 적중률 70%↑.
   신호 정의는 전부 사이트 것이다. 과거 매매는 tools/ix-list.py, 넓은 시험 성적은 tools/ix-lab.py 결과를 그대로 옮긴다. */
const RobotCross = (() => {
  const G = RobotGuide, esc = G.esc, svg = G.svg, IC = G.IC, ms = d => `${Math.floor(d / 100) % 100}/${d % 100}`, TN = { 3: '기회신호', 2: '정밀신호', 1: '매수신호' };
  const pc = (v, n = 1) => `${v > 0 ? '+' : v < 0 ? '−' : ''}${Math.abs(v * 100).toFixed(n)}%`, cl = v => v > 0 ? 'up' : v < 0 ? 'dn' : '', cut = (d, m) => { let y = Math.floor(d / 1e4), k = Math.floor(d / 100) % 100 - m; while (k < 1) { k += 12; y--; } return y * 1e4 + k * 100 + d % 100; };
  const b = { id: 'x4', name: '교차신호 로봇', av: 'scale', T: null, pr: null };
  const HOW = [['매수신호 이력', '점 세 개 중 하나라도 켜졌는지 봐요. 최근 3거래일이에요.'], ['캔들 신호', '‘교차’ 줄에 오늘 나온 상승 캔들이 있는지 봐요.'], ['오늘의 신호', '캔들 말고 다른 상승 신호가 하나 더 있는지 봐요.'], ['종목 적중률', '‘과거 최고’가 70% 이상, 10건 이상인지 봐요.']];
  G.F.x4 = { p: '첫 화면 → 시그널 브리핑 → 종목 한 줄', t: '매수신호 + 캔들 + 오늘의 신호 + 적중률', f: ['hit'], fn: '종목 한 줄에서 네 가지를 확인해요', u: HOW.map(x => `${x[0]}: ${x[1]}`), m: ['적중률은 10건 이상인 것만 쓰기', '다음 거래일 시가에 자산의 20%씩, 최대 5개', '산 날 뒤 5거래일째 종가에 팔기', '실적 발표 앞뒤와 주의 신호가 켜진 종목은 빼기'], c: 'live' };
  G.P.x4 = { w: .2, wt: '한 종목 20%, 최대 5개', lim: '다음 거래일 시가 · 지정가 없음', tp: '없음', out: '산 날 뒤 5거래일째 종가에 팔아요', rule: '최근 3거래일 매수신호 이력, 상승 캔들, 상승 오늘의 신호, 종목 적중률 70% 이상이 모두 맞을 때' };
  /* 네 가지 확인: [맞음, 화면에 보일 값] */
  function four(x) {
    const i = x.t3.findIndex(y => y[1] > 0), up = x.up.filter(v => v !== x.cdl), h = x.hit;
    return [[i >= 0, i < 0 ? '없음' : `${TN[x.t3[i][1]]} · ${ms(x.t3[i][0])}`], [!!x.cdl, x.cdl || '없음'], [up.length > 0, up.join(', ') || '없음'], [!!h && h.r >= 70 && h.n >= 10, h ? `${h.r}% · ${h.n}건${h.n < 10 ? '(10건 미만)' : ''}` : '기록 없음']];
  }
  const today = X => X.on.map(x => { const f = four(x), near = x.hold || x.red; return { x, f, k: f.filter(v => v[0]).length, stop: x.hold ? '실적 발표 앞뒤' : x.red ? '주의 신호 켜짐' : '', ok: f.every(v => v[0]) && !near }; }).sort((p, q) => q.k - p.k);
  G.reg('x4', X => { const L = today(X), H = L.filter(z => z.ok), t = L[0], c = HOW.map((h, i) => { const n = L.filter(z => z.f[i][0]).length; return [n ? 'y' : 'n', h[0], n ? `${n}종목` : '없음']; }); c.push([H.length ? 'y' : 'n', '네 가지가 한 종목에 모두', H.length ? `${H.length}종목` : '없음']);
    return { c, at: ['kr', 'us'].map(m => [m, Math.max(0, ...X.on.filter(x => x.m === m).map(x => x.d))]).filter(v => v[1]).map(v => `${v[0] === 'kr' ? '한국' : '미국'} ${ms(v[1])}`).join(', '), hit: H.map(z => [z.x.n, z.x.t, `${z.f[0][1]}`]), why: H.length ? '' : t ? `가장 많이 맞은 ${t.x.n}도 네 가지 중 ${t.k}가지예요.` : '최근 3거래일 안에 매수신호가 켜진 종목이 없어요.' }; });

  const dots = f => `<i class="x4-d" aria-hidden="true">${f.map(v => `<i class="${v[0] ? 'y' : ''}"></i>`).join('')}</i>`, cur = (t, v, d) => t.m === 'KR' ? `${Math.round(v).toLocaleString('en-US')}원` : `$${v.toFixed(2)}${typeof wonTxt === 'function' ? wonTxt(v, d) : ''}`;
  const row = t => { const e = t.r - t.ix, L = [['신호가 켜진 날', ms(t.s)], ['매수신호 이력', `${TN[t.tier]} · ${t.st.map(ms).join(', ')}`], ['캔들 신호', G.NM[t.c] || t.c], ['오늘의 신호', t.u.map(x => G.NM[x] || x).join(', ')], ['그날의 적중률', `${t.hr}% (${t.hc[2]}건)`], ['매수 주문', '다음 거래일 시가 · 지정가 아님'], ['체결가', cur(t, t.p, t.d)], ['익절가', '없음'], ['매도가', cur(t, t.xp, t.x)], ['매도 이유', '5거래일째 종가'], [t.m === 'KR' ? 'KODEX200보다' : 'QQQ보다', pc(e) + 'p']]; if (t.m === 'US') L.push(['SPY보다', pc(t.r - t.ix2) + 'p']);
    return `<details class="td"><summary><span><b>${esc(t.n)}</b><small>${esc(G.NM[t.c] || t.c)} · ${ms(t.d)} 매수</small></span><span class="${cl(t.r)}">${pc(t.r)}</span><span class="${cl(e)}">${pc(e)}p</span></summary><dl class="kv">${L.map(x => `<dt>${esc(x[0])}</dt><dd>${esc(x[1])}</dd>`).join('')}</dl></details>`; };
  const list = (C, m) => C.L.filter(t => t.d >= cut(C.asof, m)).sort((p, q) => q.d - p.d);
  function past(C, S) {
    const m = S.xm || 3, L = list(C, m), w = L.filter(t => t.r > 0).length, av = k => L.reduce((s, t) => s + t[k], 0) / L.length, n = S.xa ? 999 : 6, D = {}; L.forEach(t => { D[t.d] = (D[t.d] || 0) + 1; }); const top = Object.entries(D).sort((p, q) => q[1] - p[1])[0];
    return `<h3>모의매매 기록</h3><div class="sg" role="group" aria-label="기간">${[1, 3, 12].map(v => `<button type="button" data-xm="${v}" aria-pressed="${v === m}">${v === 12 ? '1년' : `${v}개월`}</button>`).join('')}</div>
      <p class="x4-s"><b>${L.length}번 중 ${w}번 벌었어요.</b> 거래당 평균 <span class="${cl(av('r'))}">${pc(av('r'))}</span>, 같은 날 산 지수는 <span class="${cl(av('ix'))}">${pc(av('ix'))}</span>예요.${top && top[1] >= 4 && top[1] / L.length >= .2 ? ` ${top[1]}번은 ${ms(+top[0])} 하루에 몰려 있어요.` : ''}</p>
      <div class="tr tg"><p class="tg-h"><span>매매와 캔들 신호</span><span>수익</span><span>지수보다</span></p>${L.slice(0, n).map(row).join('')}</div>${L.length > n ? `<button type="button" class="no more" data-xa>${L.length - n}번 더 보기</button>` : ''}
      <p class="s">${m === 12 ? '1년' : `${m}개월`}은 산 날 기준이고, 매매마다 5거래일씩 들고 있었어요. 지금 관심종목으로 지난 가격을 돌린 기록이라 실제보다 좋게 나와요.</p>`;
  }
  const tab = R => `<div class="x4-t"><table><thead><tr><th>시험한 종목</th><th>횟수</th><th>승률</th><th>평균</th><th>지수보다</th></tr></thead><tbody>${R.map(r => `<tr><th scope="row">${esc(r[0])}<small>${esc(r[1])}</small></th><td>${r[2].toLocaleString('en-US')}</td><td>${r[3]}%</td><td class="${cl(r[4])}">${pc(r[4] / 100)}</td><td class="${cl(r[5])}">${pc(r[5] / 100)}p</td></tr>`).join('')}</tbody></table></div>`;
  const step = C => `<table class="x4-m"><thead><tr><th>모두 켜진 날에 사면</th><th>미국</th><th>한국</th></tr></thead><tbody>${C.step.map(r => `<tr><th scope="row">${esc(r[0])}</th><td class="${cl(r[1])}">${pc(r[1] / 100, 2)}p</td><td class="${cl(r[2])}">${pc(r[2] / 100, 2)}p</td></tr>`).join('')}</tbody></table><p class="s">처음 보는 종목 2016~2026년, 같은 기간 지수와의 차이예요. 신호를 더 겹쳐도 계속 좋아지지는 않았어요.</p>`;
  const fold = (S, k, t, h) => `<details class="fold" data-fd="${k}" ${S.fd[k] ? 'open' : ''}><summary>${t}</summary><div>${h}</div></details>`;
  /* 상세 화면: 다른 로봇과 같은 순서 */
  function view(X, C, S, o) {
    const T = today(X), k = G.check('x4', X), base = o.img || 'img/', s = G.SITE.hit, A = list(C, 12), w = A.filter(t => t.r > 0).length, av = k => A.reduce((s, t) => s + t[k], 0) / A.length;
    return `<div class="top"><button type="button" class="bk" data-back aria-label="로봇 목록">${svg('<path d="M15 5l-7 7 7 7"/>')}</button>${o.av(b.av)}<div><h2>${b.name}</h2><p class="s">모의계좌 · 연구 중</p></div></div>
      <section class="ac"><div class="a1"><strong>${A.length}번 중 ${w}번 벌었어요</strong></div><p class="s">최근 1년 · 거래당 평균 ${pc(av('r'))} · 같은 날 산 지수 ${pc(av('ix'))}</p><p style="margin:6px 0 12px">${esc(C.say)}</p>
      <div class="ad">${G.line('use', '지금이니 활용법', esc(G.F.x4.p), `<h4>사이트에서 이렇게 봐요</h4><div class="x4-2"><button type="button" class="gd-s" data-gj="${s.go}" aria-label="사이트의 종목 줄 화면 보기"><div class="x4-i"><img class="lt" src="${base}row.webp?v=2" alt="사이트의 종목 줄. 위에서부터 최근 3거래일 신호, 교차 근거, 과거 최고 적중률" width="700" height="567"><img class="dk" src="${base}row_d.webp?v=2" alt="" width="700" height="567">${[[29.6, 1], [58.2, '2·3'], [73.8, 4]].map(v => `<em style="top:${v[0]}%">${v[1]}</em>`).join('')}</div></button>
        <ol class="x4-l">${HOW.map((h, i) => `<li><em>${i + 1}</em><div><b>${h[0]}</b><span>${esc(h[1])}</span></div></li>`).join('')}</ol></div><p class="gd-at">${esc(s.at)}</p>
        <div class="bt"><button type="button" class="no" data-gj="${s.go}">${svg(IC.go)}사이트에서 보기</button></div><h4>로봇이 따로 더한 조건</h4><ul class="gd-u">${G.F.x4.m.map(x => `<li>${esc(x)}</li>`).join('')}</ul>`, S)}${G.line('now', '오늘 조건 확인', `${esc(k.head)} · ${k.at} 종가`, `<p class="s">매수신호 이력이 있는 ${T.length}종목이에요.</p>${T.slice(0, S.xt ? 99 : 4).map(z => `<details class="td x4-c"><summary><span><b>${esc(z.x.n)}</b><small>${esc(z.f.map((v, i) => v[0] ? HOW[i][0] : '').filter(Boolean).join(', '))}</small></span>${dots(z.f)}<span class="n">${z.k}/4</span></summary><ul class="cd">${z.f.map((v, i) => `<li class="${v[0] ? 'y' : 'n'}">${svg(IC[v[0] ? 'y' : 'n'])}<span>${HOW[i][0]}</span><em>${esc(v[1])}</em></li>`).join('')}${z.stop ? `<li class="n">${svg(IC.n)}<span>제외</span><em>${z.stop}</em></li>` : ''}</ul></details>`).join('')}${!S.xt && T.length > 4 ? `<button type="button" class="no more" data-xt>${T.length - 4}종목 더 보기</button>` : ''}`, S)}</div>${o.follow || ''}<div style="height:12px"></div>
      ${fold(S, 'how4', '어떻게 사고팔아요?', `<ol class="st">${[['고르기', G.P.x4.rule + ' 사요. 적중률은 10건 이상인 것만 써요.'], ['사기', '다음 거래일 시가에 한 종목 20%씩, 최대 5개를 사요.'], ['팔기', '산 날 뒤 5거래일째 종가에 팔아요. 익절·손절 주문은 없어요.']].map((x, i) => `<li data-i="${i + 1}"><b>${x[0]}</b><span>${esc(x[1])}</span></li>`).join('')}</ol>`)}
      ${fold(S, 'res', '종목을 넓혀 보면', tab(C.res) + `<p class="s">${esc(C.note)}</p>`)}${fold(S, 'st', '신호를 많이 겹칠수록 좋을까요?', step(C))}${C.pick ? fold(S, 'pk', '더 나은 조합이 있었나요?', C.pick.map(p => `<p>${esc(p)}</p>`).join('') + tab(C.picks)) : ''}${fold(S, 'tip', '이렇게 연습해 보세요', `<ul class="gd-u">${C.use.map(x => `<li>${esc(x)}</li>`).join('')}</ul>`)}</section>
      ${past(C, S)}`;
  }
  /* 실험실 카드에서 부르는 조각 */
  const part = (k, X, C, S) => {
    if (k === 'time') return past(C, S).replace('<h3>모의매매 기록</h3>', '');
    if (k === 'per') return tab(C.res) + `<p class="s">${esc(C.note)}</p>`;
    if (k === 'num') return fold(S, 'tip', '이렇게 연습해 보세요', `<ul class="gd-u">${C.use.map(x => `<li>${esc(x)}</li>`).join('')}</ul>`);
    const T = today(X); return `<ol class="st">${[['고르기', G.P.x4.rule + ' 사요. 적중률은 10건 이상인 것만 써요.'], ['사기', '다음 거래일 시가에 한 종목 20%씩, 최대 5개를 사요.'], ['팔기', '산 날 뒤 5거래일째 종가에 팔아요. 익절·손절 주문은 없어요.']].map((x, i) => `<li data-i="${i + 1}"><b>${x[0]}</b><span>${esc(x[1])}</span></li>`).join('')}</ol>` + (T.length ? '' : '<p class="s">최근 3거래일 안에 매수신호가 켜진 종목이 없어요.</p>');
  };
  const last = C => { const t = list(C, 12)[0]; return ['최근 매매를 보여 주세요', [`${ms(t.s)}에 ${t.n}의 네 가지가 모두 맞았어요.`, `캔들은 ${G.NM[t.c] || t.c}, 오늘의 신호는 ${t.u.map(x => G.NM[x] || x).join(', ')}, 적중률은 ${t.hr}%(${t.hc[2]}건)였어요.`, `${ms(t.d)} 시가 ${cur(t, t.p)}에 사서 ${ms(t.x)} 종가 ${cur(t, t.xp)}에 팔아 ${pc(t.r)}였어요. 같은 기간 ${t.m === 'KR' ? 'KODEX200은' : 'QQQ는'} ${pc(t.ix)}예요.`]]; };
  function click(q, S, stay, root) { let x; if (x = q('[data-xm]')) { S.xm = +x.dataset.xm; S.xa = 0; stay([]); root.querySelector(`[data-xm="${S.xm}"]`).focus({ preventScroll: true }); } else if (q('[data-xa]')) { S.xa = 1; stay([]); } else if (q('[data-xt]')) { S.xt = 1; stay([]); } else return false; return true; }
  const init = C => { b.lo = Math.min(...C.L.map(t => t.r)); return b; };
  return { b, init, view, last, click, today, four, part, tab, step, dots, HOW };
})();
