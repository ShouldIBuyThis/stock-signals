/* AI 비서 실제 연결 확인 — 사용: (저장소 루트에서) node tools/ai-live-check.js     (GitHub Actions에서만 된다. 이 컨테이너에서는 중계 서버 주소가 막혀 있다)
   사이트 화면(ai-ui.js)에서 진짜로 질문해 Gemini 답이 숫자 대조를 통과하는지 본다. 화면 파일은 저장소 것을 쓰고, LIVE=1이면 배포된 사이트를 한 번 연다.
   밖으로 나가는 요청은 중계 서버뿐이고, 보내는 것은 질문과 사이트 자료뿐이다. 한 사람 한도(1분 5번·하루 40번) 안에서 13초 간격으로 묻는다.
   SET=quick(기본 6개) · talk(자연어 질문 33개 · 이어서 묻기 포함) · all(관심종목 전체를 5개씩 묶어 비교 — 종목마다 자료가 전달되고 답에 쓰였는지) */
const fs = require('fs'), path = require('path'), ROOT = path.join(__dirname, '..'), LIVE = process.env.LIVE === '1', SITE = 'https://shouldibuythis.github.io/stock-signals/';
const { chromium } = require(process.env.PW || 'playwright-core');
const TY = { html: 'text/html', js: 'text/javascript', json: 'application/json', css: 'text/css', svg: 'image/svg+xml' }, CO = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' };
const API = fs.readFileSync(path.join(ROOT, 'ai-ui.js'), 'utf8').match(/https:\/\/stock-ai\.[a-z0-9-]+\.workers\.dev\//)[0], nap = t => new Promise(r => setTimeout(r, t));
let bad = 0, n = 0;

(async () => {
  const b = await chromium.launch({ channel: process.env.CHROME || 'chrome', args: ['--no-sandbox'] });
  const open = async en => {
    const c = await b.newContext({ viewport: { width: 390, height: 844 } }), p = await c.newPage(); p.er = []; p.got = [];
    p.on('pageerror', e => { if (!/^ResizeObserver loop/.test(e.message)) p.er.push(e.message); });
    p.on('response', async r => { if (r.url() === API && r.request().method() === 'POST') { let j = null; try { j = await r.json(); } catch (e) {} p.got.push({ s: r.status(), j, f: JSON.parse(r.request().postData()).facts }); } });
    await p.route('**/*', r => {
      const u = r.request().url(), own = u.startsWith(SITE), m = own ? u.slice(SITE.length) : (u.match(/raw\.githubusercontent\.com\/[^/]+\/[^/]+\/main\/(.*)/) || [])[1];
      if (u.startsWith(API)) return r.continue(); if (m === undefined) return r.abort(); if (LIVE) return r.continue();
      const f = path.join(ROOT, decodeURIComponent(m.split(/[?#]/)[0]).replace(/\.\./g, '') || 'index.html'); return fs.existsSync(f) ? r.fulfill({ body: fs.readFileSync(f), headers: CO, contentType: TY[path.extname(f).slice(1)] || 'application/octet-stream' }) : r.fulfill({ status: 404, body: '' });
    });
    await p.addInitScript(() => localStorage.setItem('ss-ai-ok', '1'));
    await p.goto(SITE + (en ? '?lang=en' : ''), { waitUntil: 'domcontentloaded' }); await p.waitForFunction(() => typeof state !== 'undefined' && state.data && allStocks().length > 0 && window.__aiKit, null, { timeout: 60000 }); await p.waitForTimeout(en ? 4000 : 800);
    await p.click('#fabAi'); await p.waitForFunction(() => __aiKit.GM.st !== null, null, { timeout: 15000 }).catch(() => {}); console.log(`\n══ ${en ? '영어' : '한국어'} 화면 · 서버 준비됨: ${await p.evaluate(() => __aiKit.GM.st)}`); return p;
  };
  const ask = async (p, t, off) => {
    if (n++) await nap(13000); const k = p.got.length, t0 = Date.now(); await p.fill('.ai-f input', t); await p.press('.ai-f input', 'Enter');
    await p.waitForFunction(() => !document.querySelector('.ai-l .ai-wt'), null, { timeout: 45000 }).catch(() => {}); await p.waitForTimeout(500);
    const g = p.got[k], v = await p.evaluate(() => { const l = document.querySelectorAll('.ai-l .ai-o'), o = l[l.length - 1]; return o ? o.innerText.replace(/\s+/g, ' ') : ''; }), used = /Gemini가 사이트 자료를 정리|Written by Gemini/.test(v), good = !!(g && g.s === 200 && g.j && g.j.lead && used && (!off || g.j.answerable === false)), odd = v.match(/더하기|빼기|퍼센트|알에스아이|에이치엠엠|[가-힣]니다\./g); if (!good || odd) bad++; if (odd) console.log('  말투 확인 필요:', [...new Set(odd)].join(' '));
    console.log(`\n${good ? '통과' : '실패'} [${t}] ${((Date.now() - t0) / 1000).toFixed(1)}초 · 응답 ${g ? g.s : '없음'} · ${g && g.j && (g.j.model || g.j.error) || ''} · 보낸 자료 ${g ? g.f.length : 0}자\n  받은 답: ${JSON.stringify(g && g.j)}\n  화면: ${v.slice(0, 700)}`);
  };
  /* 한 줄 요약 시험. want: 보낸 자료에 있어야 할 종목 · no: AI를 부르지 않아야 함 */
  const chk = async (p, t, want = [], o = {}) => {
    if (o.fresh) await p.click('[data-ai-new]'); const k = p.got.length; if (!o.no && n++) await nap(13000); const t0 = Date.now(); await p.fill('.ai-f input', t); await p.press('.ai-f input', 'Enter');
    await p.waitForTimeout(300); await p.waitForFunction(() => !document.querySelector('.ai-l .ai-wt') && document.querySelector('.ai-l .ai-o'), null, { timeout: 45000 }).catch(() => {}); await p.waitForTimeout(700);
    const g = p.got[k], v = await p.evaluate(() => { const l = document.querySelectorAll('.ai-l .ai-o'), o = l[l.length - 1]; return o ? { t: o.innerText.replace(/\s+/g, ' '), lead: (o.querySelector('.ai-t') || {}).innerText || '', pts: o.querySelectorAll('.ai-u li').length, rows: o.querySelectorAll('.ai-tb tr').length - 1, cells: [...o.querySelectorAll('.ai-tb tr')].slice(1).map(z => z.cells[0].innerText) } : { t: '', lead: '', pts: 0, rows: 0, cells: [] }; });
    const J = (g && g.j) || {}, used = /Gemini가 사이트 자료를 정리|Written by Gemini/.test(v.t), sent = want.filter(z => g && (g.f.includes(`(${z}) ·`) || g.f.includes(`|${z}|`))), why = [];
    if (o.no) { if (g) why.push('AI를 부름'); } else { if (!g) why.push('요청 없음'); else if (g.s !== 200) why.push('응답 ' + g.s + ' ' + (J.error || '')); if (sent.length < want.length) why.push('자료 안 감: ' + want.filter(z => !sent.includes(z)).join()); if (g && g.s === 200 && !used && !o.off) why.push(J.answerable === false ? 'AI가 못 한다고 함' : '대조에서 모두 탈락'); }
    if (o.see && !o.see.test(v.t)) why.push('답에 없음 ' + o.see); if (o.not && o.not.test(v.t)) why.push('나오면 안 됨 ' + o.not); const odd = v.t.match(/더하기|\d ?퍼센트|\d ?프로|알에스아이|에이치엠엠|\[자료\]|★|자금이 [^.]{0,12}(흐르|몰리)/g); if (odd) why.push('말투 ' + [...new Set(odd)].join()); if (/사세요|파세요|매수하세요|목표가|사면 (좋|돼)/.test(v.t)) why.push('권유 표현');
    if (why.length) bad++; const raw = (J.points || []).length, rr = J.table ? J.table.rows.length : 0; return { why, v, J, line: `${why.length ? '실패' : '통과'} [${t}] ${((Date.now() - t0) / 1000).toFixed(1)}초 · 자료 ${g ? g.f.length : 0}자 · 근거 ${v.pts}/${raw} · 표 ${rr ? v.rows + '/' + rr : '없음'}${J.lead && used && !v.lead.replace(/\s/g, '').includes(J.lead.replace(/\s/g, '').slice(0, 12)) ? ' · 핵심 문장은 사이트 것으로' : ''}${why.length ? ' · ' + why.join(' / ') : ''}` };
  };
  const SET = process.env.SET || 'quick';
  if (SET === 'all') {
    const p = await open(0), L = await p.evaluate(() => __aiData.every().filter(s => !s._benchmark).map((s, i, A) => [s.ticker, A.filter(z => z.name === s.name).length > 1 && !/\.K[SQ]$/.test(s.ticker) ? s.ticker : s.name])), miss = [], names = []; console.log(`관심종목 ${L.length}개`);
    for (let i = 0; i < L.length; i += 5) {
      const G = L.slice(i, i + 5), q = G.map((z, x) => (x % 2 ? z[0] : z[1])).join(', ') + ' 비교해줘', x = await chk(p, q.length > 200 ? G.map(z => z[0]).join(', ') + ' 비교해줘' : q, G.map(z => z[0]), { fresh: 1 });
      const said = JSON.stringify([x.J.lead, x.J.points, x.J.table, x.J.tickers]) || '', no = G.filter(z => !said.includes(z[0]) && !said.includes(z[1])), cut = G.filter(z => !x.v.t.includes(z[1]) && !x.v.t.includes(z[0])); if (no.length) miss.push(...no.map(z => z[1])); if (cut.length) names.push(...cut.map(z => z[1]));
      console.log(x.line + (no.length ? ' · AI 답에 없는 종목 ' + no.map(z => z[1]).join() : '')); if (i < 15 || x.why.length) console.log('   ' + x.v.lead.slice(0, 220));
    }
    console.log(`\n자료 전달 ${L.length}종목 · AI 답이 다루지 않은 종목 ${miss.length}개 ${miss.join()} · 화면에 이름이 안 나온 종목 ${names.length}개`); if (miss.length > L.length * 0.05) bad++; if (p.er.length) { bad++; console.log('화면 오류', p.er.slice(0, 3)); }
  } else if (SET === 'talk') {
    const p = await open(0), show = x => console.log('\n' + x.line + '\n   핵심: ' + x.v.lead + '\n   원문: ' + JSON.stringify([x.J.lead, (x.J.points || []).map(z => z.tone[0] + ':' + z.text), x.J.table, x.J.show]).slice(0, 1500));
    const N1 = { fresh: 1 }, Q = [['어플라이드 디지털 상황', ['APLD'], N1], ['지지선은?', ['APLD'], {}], ['그럼 언제 사면 좋아?', ['APLD'], { not: /(접근|진입|매수)하는 것이 좋/ }], ['오늘 뭐살까', [], { fresh: 1, see: /HMM/ }], ['첫번째 거 자세히', [], {}], ['오늘 뭐사', [], N1], ['국장에서 살만한거 추천좀', [], N1], ['미장 단타 칠만한 종목', [], { fresh: 1, see: /마지막 종가로 켜진/ }],
      ['케이비금융 정밀신호 떴는데 어때', ['105560.KS'], { fresh: 1, see: /정밀신호/, not: /교차 미충족|정밀신호[와과]\s*매수신호|강한다중|다중신호|강한매수/ }], ['장중 흐름은?', ['105560.KS'], {}], ['앤비디아랑 팔란티아 비교', ['NVDA', 'PLTR'], N1], ['둘 중에 적중률 높은 건?', ['NVDA', 'PLTR'], { see: /5거래일 오른 비율은/ }], ['tesla 지금 들어가도 됨?', ['TSLA'], N1], ['삼전 하닉 요즘 왜그래', ['005930.KS', '000660.KS'], N1], ['한미반도체 캔들 어때', ['042700.KS'], N1],
      ['과매도 종목 뭐 있어', [], { fresh: 1, not: /RSI (3[1-9]|4\d)(으로|로|이며)? ?과매도(예|이|로|상)/ }], ['적중률 제일 높은 종목', [], { fresh: 1, not: /% ?확률/ }], ['이번주 실적 발표하는 종목', [], { fresh: 1, see: /없어요|예정: /, not: /이번 ?주 실적 발표를 앞둔/ }], ['반도체 테마 어때', [], N1], ['요즘 돈이 어디로 가', [], { fresh: 1, not: /(자금|돈)[이은도을]? [^.]{0,14}(집중|몰리|흐르)/ }], ['시장 분위기 어때', [], N1], ['금리랑 유동성이 지금 주식에 좋아?', [], N1], ['실물경제 좋은 테마가 뭐야', [], { fresh: 1, see: /개선/, not: /실물경제\s*(점수|\d+점)/ }],
      ['JPM이랑 비자 경제 환경 비교해줘', ['JPM', 'V'], { fresh: 1, see: /은행|카드|결제/, not: /실물경제\s*(점수|\d+점)|오를 확률/ }], ['SK하이닉스 테마 경제 환경 어때', ['000660.KS'], { fresh: 1, see: /자료 부족|모으지 못/, not: /경제 환경[은이]? ?(중립|평소 수준|악화|개선)/ }], ['일라이릴리 경제 환경이 왜 나빠', ['LLY'], { fresh: 1, see: /평소보다/ }],
      ['HMM 황금신호 믿어도 돼?', ['011200.KS'], { fresh: 1, see: /황금신호/ }], ['맥도날드 어때', [], { fresh: 1, see: /2026-08-14|8월 14일|마지막 기록/ }], ['LG전자 어때', [], { fresh: 1, no: 1, see: /관심종목이 아니라/ }], ['김치찌개 끓이는 법 알려줘', [], { fresh: 1, off: 1 }], ['교차 충족이 무슨 뜻이야', [], { fresh: 1, see: /겹/ }]].filter(q => q);
    const has = await p.evaluate(l => l.filter(z => __aiData.get(z)), [...new Set(Q.flatMap(q => q[1]))]); for (const q of Q) { if (q[1].some(z => !has.includes(z))) { console.log('건너뜀(관심종목 아님)', q[0]); continue; } show(await chk(p, q[0], q[1], q[2])); }
    if (p.er.length) { bad++; console.log('화면 오류', p.er.slice(0, 3)); } await p.context().close(); const e = await open(1); for (const q of [['How is applied digital doing?', ['APLD']], ['What should I buy today?', []]]) { const x = await chk(e, q[0], q[1], N1); if (/[가-힣]/.test(x.v.t)) { bad++; x.line += ' · 한글 섞임: ' + x.v.t.match(/.{0,12}[가-힣]+.{0,12}/)[0]; } show(x); } if (e.er.length) { bad++; console.log('화면 오류', e.er.slice(0, 3)); }
  } else {
    let p = await open(0); const s = await p.evaluate(() => { const a = allStocks().filter(z => !z._benchmark && /^[A-Z]{2,5}$/.test(z.ticker)), h = t => a.find(z => z.ticker === t); const z = h('NVDA') || a[0]; return { t: z.ticker, n: z.name || z.ticker }; });
    await ask(p, `${s.n} 지금 상태를 쉽게 설명해줘`); await ask(p, '오늘 뭐살까'); await ask(p, '실물경제는 좋은데 주가가 못 따라간 테마는?'); await ask(p, '지금 시장 분위기는 어때?'); await ask(p, '김치찌개 끓이는 법 알려줘', 1);
    if (p.er.length) { bad++; console.log('화면 오류', p.er.slice(0, 3)); } await p.context().close();
    p = await open(1); await ask(p, `How is ${s.t} doing right now?`); const ko = p.got[0] && p.got[0].j && /[가-힣]/.test(JSON.stringify([p.got[0].j.lead, p.got[0].j.points])); if (ko) { bad++; console.log('실패 영어 답에 한글'); } if (p.er.length) { bad++; console.log('화면 오류', p.er.slice(0, 3)); }
  }
  console.log(bad ? `\n실패 ${bad}` : '\n모두 통과'); process.exit(bad ? 1 : 0);
})().catch(e => { console.error('중단', e.message.slice(0, 500)); process.exit(1); });
