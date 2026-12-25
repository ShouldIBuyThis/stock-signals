/* AI 비서(ai-ui.js) 회귀 시험 — 사용: (저장소 루트에서) node tools/test-ai-ui.js [tip|ans|en|gem]  (안 적으면 전부)
   외부 주소는 전부 끊는다. Gemini는 부르지 않고 중계 서버 자리에 가짜 답을 넣어 '보내는 내용·동의·숫자 대조·자동 전환'을 본다. */
const http = require('http'), fs = require('fs'), path = require('path'), PW = require('playwright'), ROOT = path.join(__dirname, '..');
const TY = { html: 'text/html', js: 'text/javascript', json: 'application/json', css: 'text/css', svg: 'image/svg+xml' }, AIU = 'https://ai.test/', CO = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' };
let bad = 0; const ok = (n, c, x = '') => { if (!c) bad++; console.log(c ? '통과' : '실패', n, c ? '' : typeof x === 'string' ? x : JSON.stringify(x)); };
const only = process.argv[2];

(async () => {
  const srv = http.createServer((q, r) => { const f = path.join(ROOT, decodeURIComponent(q.url.split('?')[0]).replace(/\.\./g, '')); fs.readFile(f, (e, b) => { if (e) { r.writeHead(404); return r.end(); } r.writeHead(200, { 'content-type': TY[path.extname(f).slice(1)] || 'application/octet-stream' }); r.end(b); }); });
  await new Promise(r => srv.listen(0, r)); const base = `http://localhost:${srv.address().port}/index.html`, b = await PW[process.env.BROWSER || 'chromium'].launch();
  /* gem: 가짜 중계 서버. {ready, ans:[...]} — ans가 문자열이면 그 오류 코드로 거절 */
  const open = async (o = {}) => {
    const c = await b.newContext({ viewport: { width: o.w || 390, height: o.h || 844 } }), p = await c.newPage(); p.er = []; p.sent = []; p.req = 0; p.gem = o.gem || { ready: false };
    p.on('pageerror', e => { if (!/^ResizeObserver loop/.test(e.message)) p.er.push(e.message); }); p.on('console', m => { if (m.type() === 'error' && /^ai-ui/.test(m.text())) p.er.push(m.text()); });
    await p.route('**/*', async r => {
      const q = r.request(), u = q.url(), m = u.match(/raw\.githubusercontent\.com\/[^/]+\/[^/]+\/main\/([^?]*)/); p.req++;
      if (u.startsWith(AIU)) {
        if (q.method() === 'OPTIONS') return r.fulfill({ status: 204, headers: CO }); if (/status$/.test(u)) return p.gem.dead ? r.abort() : r.fulfill({ headers: CO, contentType: 'application/json', body: JSON.stringify({ ready: p.gem.ready }) });
        p.sent.push(q.postData()); const a = p.gem.ans.length > 1 ? p.gem.ans.shift() : p.gem.ans[0]; return typeof a === 'string' ? r.fulfill({ status: 429, headers: CO, contentType: 'application/json', body: JSON.stringify({ error: a }) }) : r.fulfill({ headers: CO, contentType: 'application/json', body: JSON.stringify(typeof a === 'function' ? a(JSON.parse(q.postData())) : a) });
      }
      if (m && fs.existsSync(path.join(ROOT, m[1]))) return r.fulfill({ path: path.join(ROOT, m[1]), headers: CO }); return u.startsWith('http://localhost') ? r.continue() : r.abort();
    });
    await p.addInitScript(a => { window.__AI_API = a.u; if (!sessionStorage.x) { sessionStorage.x = 1; for (const k in a.ls) localStorage.setItem(k, a.ls[k]); } }, { u: AIU, ls: o.ls || {} });
    await p.goto(base + (o.en ? '?lang=en' : '')); await p.waitForFunction(() => typeof state !== 'undefined' && state.data && allStocks().length > 0 && window.__aiKit, null, { timeout: 60000 }); await p.waitForTimeout(o.en ? 4000 : 500); return p;
  };
  const TIP = '.ai-tip:not(.out)', tip = p => p.evaluate(s => { const t = document.querySelector(s); return t ? t.querySelector('span').innerText : null; }, TIP), last = p => p.evaluate(() => { const l = document.querySelectorAll('.ai-l .ai-o'); return l.length ? l[l.length - 1].innerText.replace(/\s+/g, ' ') : ''; });
  const keep = p => p.evaluate(() => JSON.stringify([localStorage.getItem('sibt-v2'), state.cart, state.holdings, allStocks().map(s => [s.ticker, s.sig && s.sig.grade, s.sig && s.sig.score])])), fits = p => p.evaluate(() => document.documentElement.scrollWidth <= innerWidth && [...document.querySelectorAll('#aiPanel .ai-l')].every(e => e.scrollWidth <= e.clientWidth + 1));
  const pick = p => p.evaluate(() => { const a = allStocks().filter(s => !s._benchmark && /^[A-Z]{2,5}$/.test(s.ticker) && s.name && s.name.length > 2 && has(s.price)), n = s => a.filter(z => z.name.includes(s.name) || s.name.includes(z.name)).length === 1; const s = a.find(z => n(z) && tickerStrongRecord(z) && (tickerStrongRecord(z).strong || {}).signals > 5) || a[0]; return { t: s.ticker, n: s.name }; });
  const ask = async (p, t) => { await p.fill('.ai-f input', t); await p.press('.ai-f input', 'Enter'); await p.waitForTimeout(500); };

  if (!only || only === 'tip') {
    const p = await open(); await p.waitForSelector(TIP); const t0 = Date.now(); ok('첫 화면 말풍선 한 개', await p.locator('.ai-tip').count() === 1 && /겹친 신호/.test(await tip(p))); await p.waitForFunction(() => !document.querySelector('.ai-tip')); const d = Date.now() - t0; ok('약 4초 뒤 사라짐', d > 3200 && d < 6500, d);
    await p.click('#tabs [data-tab="all"]'); await p.waitForSelector(TIP); await p.click('.ai-tip .x'); ok('닫기', !(await tip(p))); await p.click('#tabs [data-tab="theme"]'); await p.waitForTimeout(1300); ok('같은 메뉴에서 되풀이하지 않음', !(await tip(p)));
    await p.click('#fabAi'); await p.click('[data-ai-set]'); ok('추천 스위치 기본 켜짐 · 서버 준비 전에는 AI 스위치 없음', await p.getAttribute('[data-ai-tip]', 'aria-checked') === 'true' && await p.locator('[data-ai-gm]').count() === 0); await p.click('[data-ai-tip]'); await p.click('[data-ai-x]'); await p.reload(); await p.waitForFunction(() => window.__aiKit && state.data); await p.waitForTimeout(1500); ok('끄면 새로고침 뒤에도 말풍선 없음', !(await tip(p)));
    ok('말풍선만으로는 AI 서버에 아무것도 보내지 않음', p.sent.length === 0); ok('오류 0', !p.er.length, p.er); await p.context().close();
  }
  if (!only || only === 'ans' || only === 'en') for (const en of only === 'en' ? [1] : only === 'ans' ? [0] : [0, 1]) {
    const p = await open({ en, gem: { dead: true } }), k0 = await keep(p), s = await pick(p); await p.evaluate(t => { __aiKit.AI.tk = t; __aiKit.open(); }, s.t); const miss = [], ko = [];
    ok((en ? '영어 · ' : '') + '예시 질문 4개', await p.locator('.ai-s .ai-q').count() === 4);
    for (const k of await p.evaluate(() => Object.keys(__aiKit.Qs))) {
      await p.evaluate(a => { document.querySelector('[data-ai-new]').click(); __aiKit.AI.tk = a[1]; __aiKit.question(a[0]); }, [k, s.t]); await p.waitForTimeout(en ? 700 : 350); await p.evaluate(() => [...document.querySelectorAll('.ai-l details')].forEach(d => { d.open = true; })); await p.waitForTimeout(en ? 500 : 150);
      const r = await p.evaluate(() => { const l = document.querySelector('.ai-l'), o = [], w = document.createTreeWalker(l, 4); while (w.nextNode()) { const z = w.currentNode; if (/[가-힣]/.test(z.data) && z.parentNode.getClientRects().length) o.push(z.data.trim().slice(0, 50)); } return { t: (l.querySelector('.ai-t') || {}).innerText || '', o }; }); if (!r.t || /지금 표시하지 못했어요|could not be shown/.test(r.t) || !(await fits(p))) miss.push(k); if (en && r.o.length) ko.push([k, r.o.slice(0, 3)]);
    }
    ok((en ? '영어 · ' : '') + '모든 질문에 답 · 넘침 없음', !miss.length, miss); if (en) ok('영어 · 한글 0', !ko.length, ko);
    if (!en) { await ask(p, `${s.n} 지지 저항 알려줘`); ok('종목 이름과 낱말로 답', /지지/.test(await last(p)), await last(p)); await ask(p, '내일 비 와?'); const nm = await p.evaluate(() => { const U = allStocks().filter(s => /^[A-Z]{3,5}$/.test(s.ticker)).map(s => s.ticker), z = U.includes('NOW') ? 'NOW' : null, o = U.find(k => k !== 'NOW' && k.length === 4); return { z, o, a: __aiKit.namesIn(`How is ${o} now?`).map(s => s.ticker), b: __aiKit.namesIn('NOW 어때').map(s => s.ticker), c: __aiKit.namesIn(`${o}랑 ${U.find(k => k !== o && k.length === 4)} 비교`).length }; }); ok('흔한 낱말과 같은 티커(NOW)를 잘못 알아듣지 않음 · 두 종목 비교', nm.a.join() === nm.o && (!nm.z || nm.b.join() === 'NOW') && nm.c === 2, nm);
      ok('모르는 질문은 지어내지 않음', /확인되지 않아요/.test(await last(p)), await last(p)); ok('서버가 없으면 AI 단추·동의 화면 없음', await p.locator('[data-ai-more],[data-ai-yes]').count() === 0 && p.sent.length === 0);
      await p.evaluate(() => __aiKit.question('cross')); const go = await p.locator('.ai-o:last-child [data-ai-go^="card:"]').count(); if (go) { await p.locator('.ai-o:last-child [data-ai-go^="card:"]').first().click(); await p.waitForTimeout(800); ok('종목 이름 → 전체순위 카드', await p.evaluate(() => state.tab === 'all' && document.getElementById('aiPanel').hidden)); } else ok('교차 충족 종목이 없는 날', /0종목/.test(await last(p)));
      const a = JSON.parse(k0), z = JSON.parse(await keep(p)); ok('등급·점수·장바구니·보유종목 불변', JSON.stringify(a.slice(1)) === JSON.stringify(z.slice(1))); }
    ok((en ? '영어 · ' : '') + '오류 0', !p.er.length, p.er); await p.context().close();
  }
  if (!only || only === 'gem') {
    const p = await open({ gem: { ready: true, ans: [] } }), s = await pick(p); await p.evaluate(() => { state.holdings = ['HOLDME']; state.cart = ['CARTME']; }); const k0 = await keep(p), price = await p.evaluate(t => { const z = allStocks().find(q => q.ticker === t); return cartLevels(z).f(z.price); }, s.t);
    const good = { answerable: true, lead: `${s.n} 현재가는 ${price}이에요.`, points: [{ text: '<img src=x onerror="window.__xss=1"> 강한매수가 아니에요.', tone: 'care' }, { text: '적중률은 98765%예요.', tone: 'good' }, { text: '지금 사세요.', tone: 'good' }], table: { head: ['종목', '가격'], rows: [[s.n, price], [s.n, '$98,765']] }, show: ['lv', 'why'], tickers: [s.t] };
    p.gem.ans = [good]; await p.click('#fabAi'); await p.waitForFunction(() => __aiKit.GM.st === true); await ask(p, `${s.n} 어때?`); ok('처음에는 동의부터 · 동의 전에는 보내지 않음', await p.locator('[data-ai-yes]').count() === 2 && p.sent.length === 0 && /보내지 않아요/.test(await last(p)));
    await p.click('[data-ai-yes="1"]'); await p.waitForSelector('.ai-o .ai-u'); await p.waitForTimeout(400); const v = await last(p), body = JSON.parse(p.sent[0]); ok('동의 뒤 한 번 보냄 · 답 표시', p.sent.length === 1 && v.includes(price) && /Gemini가 사이트 자료를 정리/.test(v), v.slice(0, 200));
    ok('보내는 것은 질문·자료·언어뿐', Object.keys(body).sort().join() === 'facts,lang,q' && body.facts.includes(s.t) && !/HOLDME|CARTME|평단|sibt/i.test(p.sent[0]) && body.facts.length < 16000, body.facts.slice(0, 200));
    ok('자료에 없는 숫자와 매수 권유는 버림', !/98,?765/.test(v) && !/사세요/.test(v), v); ok('답 속 코드는 글자로만', await p.evaluate(() => !window.__xss && !document.querySelector('.ai-u img')) && v.includes('<img')); ok('사이트 그래프를 함께 보여 줌', await p.evaluate(() => !!document.querySelector('.ai-x .cu-g svg')) && await fits(p));
    await ask(p, `${s.n} 어때?`); ok('같은 질문은 다시 보내지 않음', p.sent.length === 1);
    const few = (t, rows) => ({ answerable: true, lead: t, points: [], table: rows ? { head: ['종목', '상태'], rows } : null, show: [], tickers: [] }), N5 = [...Array(14).keys()].map(i => i + 1).find(i => String(price).includes(String(i))) || 1;
    p.gem.ans = [few(`오른 비율은 ${N5}%(${N5}건)이에요.`)]; await ask(p, `${s.n} 오른 비율`); ok('사례가 적은데 답이 말하지 않으면 사이트가 덧붙임', /15건보다 적은 비율은 믿기 어려워요/.test(await last(p)), await last(p));
    p.gem.ans = [few(`오른 비율은 ${N5}%(${N5}건)이라 믿기 어려워요.`)]; await ask(p, `${s.n} 과거 비율`); ok('답이 이미 말했으면 되풀이하지 않음', !/15건보다 적은 비율은/.test(await last(p)), await last(p));
    p.gem.ans = [Object.assign(few('기록이에요.'), { points: [{ text: `오른 비율은 ${N5}%(${N5}건)인데 30건보다 적어 참고만 하세요.`, tone: 'info' }, { text: '오른 비율은 30%예요 98765.', tone: 'info' }] })]; await ask(p, `${s.n} 비율 설명`); ok('기준 건수를 말한 문장은 남고 자료에 없는 숫자는 여전히 버림', /30건보다 적어/.test(await last(p)) && !/98765/.test(await last(p)), await last(p));
    p.gem.ans = [few('테마를 견줬어요.')]; await ask(p, '실물경제가 앞선 테마는?'); ok('종목을 다루지 않은 답에는 카드 단추 없음', !/카드 보기/.test(await last(p)), await last(p));
    p.gem.ans = [Object.assign({}, good, { lead: '적중률은 98765%예요.' })]; await ask(p, `${s.n} 신호 알려줘`); ok('핵심 문장의 숫자가 다르면 사이트 답변으로', /숫자가 사이트 자료와 달라/.test(await last(p)), await last(p));
    const n = p.sent.length; await ask(p, `${s.n} 평단 100인데 어때`); await ask(p, '내 보유종목 괜찮아?'); await ask(p, '10주 샀는데 어떻게 해?'); ok('내 투자 정보가 든 질문은 보내지 않음', p.sent.length === n, p.sent.slice(n)); await p.evaluate(() => { _chatLog = []; document.querySelector('[data-ai-new]').click(); });
    await p.evaluate(t => { __aiKit.AI.tk = t; __aiKit.question('rec'); }, s.t); p.gem.ans = [good]; ok('추천 질문은 사이트 답변이 바로 · AI는 누를 때만', p.sent.length === n && await p.locator('[data-ai-more]').count() === 1); await p.click('[data-ai-more]'); await p.waitForTimeout(500); ok('AI 설명 보기', p.sent.length === n + 1 && /Gemini가/.test(await last(p)), await last(p));
    p.gem.ans = ['busy']; await ask(p, `${s.n} 캔들 어때`); ok('붐빌 때 사이트 답변', /1분 뒤 다시/.test(await last(p)) && await p.locator('.ai-wt').count() === 0, await last(p)); p.gem.ans = ['limit']; await ask(p, `${s.n} 위험해?`); const n2 = p.sent.length; ok('한도를 넘으면 사이트 답변', /AI 횟수를 다 써서/.test(await last(p)), await last(p)); await ask(p, `${s.n} 지지선`); ok('한도 뒤에는 더 보내지 않음', p.sent.length === n2 && /지지/.test(await last(p)));
    await p.click('[data-ai-set]'); ok('설정에 AI 설명 스위치', await p.getAttribute('[data-ai-gm]', 'aria-checked').catch(() => 'none') !== 'false'); const a = JSON.parse(k0), z = JSON.parse(await keep(p)); ok('등급·점수·장바구니·보유종목 불변', JSON.stringify(a.slice(1)) === JSON.stringify(z.slice(1))); ok('오류 0', !p.er.length, p.er); await p.context().close();
    const q = await open({ gem: { ready: true, ans: [good] } }); await q.click('#fabAi'); await q.waitForFunction(() => __aiKit.GM.st === true); await ask(q, `${s.n} 어때?`); await q.click('[data-ai-yes="0"]'); await q.waitForTimeout(400); ok('거절하면 사이트 답변 · 다시 묻지 않음', q.sent.length === 0 && (await last(q)).length > 20); await ask(q, `${s.n} 지지선`); ok('거절 뒤 동의 화면 없음', await q.locator('[data-ai-yes]').count() === 0 && q.sent.length === 0); await q.click('[data-ai-set]'); ok('설정에서 다시 켤 수 있음', await q.getAttribute('[data-ai-gm]', 'aria-checked') === 'false'); ok('오류 0', !q.er.length, q.er); await q.context().close();
  }
  console.log(bad ? `실패 ${bad}` : '모두 통과'); process.exit(bad ? 1 : 0);
})().catch(e => { console.error('중단', e.message.slice(0, 600)); process.exit(1); });
