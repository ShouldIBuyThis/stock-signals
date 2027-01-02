/* 모의매매 로봇 화면(robot-ui.js) 회귀 시험 — 도움말 줄 · AI 비서 화면 · 따라 하기 · 새 날짜 자료 · 받기 실패 · 영어.
   사용: (저장소 루트에서) node tools/test-robot-ui.js   (BROWSER=webkit 가능)
   외부 주소는 전부 끊는다. Gemini는 가짜 서버로 대신하고 실제 구글은 부르지 않는다. */
const http = require('http'), fs = require('fs'), path = require('path'), PW = require('playwright'), ROOT = path.join(__dirname, '..');
const TY = { html: 'text/html', js: 'text/javascript', json: 'application/json', css: 'text/css', svg: 'image/svg+xml', webp: 'image/webp' };
let bad = 0; const ok = (n, c, x = '') => { if (!c) bad++; console.log(c ? '통과' : '실패', n, x); };
const J = f => JSON.parse(fs.readFileSync(path.join(ROOT, 'backtest', f), 'utf8')), LOG = J('robot-log.json'), IDS = [...LOG.bots.map(b => b.id), 'x4'];

(async () => {
  const srv = http.createServer((q, r) => fs.readFile(path.join(ROOT, decodeURIComponent(q.url.split('?')[0]).replace(/\.\./g, '')), (e, b) => { if (e) { r.writeHead(404); return r.end(); } r.writeHead(200, { 'content-type': TY[path.extname(q.url.split('?')[0]).slice(1)] || 'application/octet-stream' }); r.end(b); }));
  await new Promise(r => srv.listen(0, r)); const base = `http://localhost:${srv.address().port}/index.html`, b = await PW[process.env.BROWSER || 'chromium'].launch();
  const open = async (w, o = {}) => {
    const c = await b.newContext({ viewport: { width: w, height: 844 } }), p = await c.newPage(); p.er = []; p.rq = []; p.sent = []; p.cut = o.cut || null;
    p.on('pageerror', e => { if (!/^ResizeObserver loop/.test(e.message)) p.er.push(e.message); });
    if (o.ai) await p.addInitScript(() => { window.__AI_API = 'https://fake.test/'; localStorage.setItem('ss-ai-ok', '1'); });
    await p.route('**/*', r => {
      const u = r.request().url(), m = u.match(/raw\.githubusercontent\.com\/[^/]+\/[^/]+\/main\/([^?]*)/), f = (u.match(/\/((?:backtest\/)?robot-[\w./-]+)/) || [])[1];
      if (u.startsWith('https://fake.test/')) { const h = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' }; if (r.request().method() === 'OPTIONS') return r.fulfill({ status: 204, headers: h }); if (/status/.test(u)) return r.fulfill({ json: { ready: true }, headers: h }); p.sent.push(JSON.parse(r.request().postData())); return r.fulfill({ json: o.ai, headers: h }); }
      if (f) p.rq.push(f); if (p.cut && p.cut.test(u)) return r.abort();
      if (o.date && /\/robot-guide\.js(\?|$)/.test(u)) return r.fulfill({ contentType: 'text/javascript', body: fs.readFileSync(path.join(ROOT, 'robot-guide.js'), 'utf8') + `;{const c=RobotGuide.collect;RobotGuide.collect=d=>{const x=c(d);if(x)x.asof=${o.date};return x}}` });
      if (m && fs.existsSync(path.join(ROOT, m[1]))) return r.fulfill({ path: path.join(ROOT, m[1]), headers: { 'access-control-allow-origin': '*' } });
      return u.startsWith('http://localhost') ? r.continue() : r.abort();
    });
    await p.goto(base + (o.en ? '?lang=en' : '')); await p.waitForFunction(() => typeof state !== 'undefined' && state.data && allStocks().length > 0 && window.__aiKit && window.hxHelp !== null, null, { timeout: 60000 }); await p.waitForTimeout(o.en ? 3500 : 700); return p;
  };
  const help = async p => { await p.evaluate(() => document.querySelector('#tabs [data-tab="help"]').click()); await p.waitForSelector('.hx-sh'); await p.waitForTimeout(150); };
  const lab = (p, f, a) => p.evaluate(([s, a]) => (0, eval)('(' + s + ')')(document.querySelector('.rb-lab rb-box').shadowRoot, a), [f.toString(), a]);
  const ready = p => p.waitForFunction(() => { const h = document.querySelector('.rb-lab rb-box'); return h && h.shadowRoot && h.shadowRoot.querySelector('.bc'); }, null, { timeout: 30000 });
  const unfold = p => p.evaluate(() => document.querySelector('[data-hx=robot]>summary').click());

  const part = {
    async help(w) {
      const p = await open(w); await help(p); const t = `${w}px`;
      const a = await p.evaluate(() => { const r = [...document.querySelectorAll('.hx-sh>*')].filter(e => e.matches('.hx-go,.hx-f')); return [r[0].className, r[1] && r[1].dataset.hx, r[1] && r[1].open]; });
      ok(`${t} 추천기능 바로 아래 접힌 줄 · 펼치기 전 받은 자료 없음`, /hx-go/.test(a[0]) && a[1] === 'robot' && a[2] === false && p.rq.every(f => /^robot-ui\.js/.test(f)), p.rq.join());
      await unfold(p); await ready(p);
      const L = await lab(p, r => [...r.querySelectorAll('.bc')].map(e => e.dataset.id)); ok(`${t} 로봇 ${IDS.length}개가 모두 있음`, IDS.every(i => L.includes(i)) && L.length === IDS.length, IDS.filter(i => !L.includes(i)).join());
      const bot = LOG.bots.find(x => x.id === 'r3'), one = await lab(p, r => r.querySelector('[data-id=r3]').textContent);
      ok(`${t} 누적 수익률이 기록 파일 값과 같음`, one.replace(/,/g, '').includes(`+${Math.round(bot.ret * 100)}%`), `+${Math.round(bot.ret * 100)}%`);
      const over = [], wide = () => p.evaluate(() => { const W = innerWidth; return document.documentElement.scrollWidth > W ? 1 : [...document.querySelectorAll('.rb-lab rb-box')].flatMap(b => b.shadowRoot && !b.hidden ? [...b.shadowRoot.querySelectorAll('*')] : []).filter(e => { const r = e.getBoundingClientRect(); return r.width && r.height && r.right > W + 1 && !e.closest('.yr,.sg,.fl,svg'); }).length; });
      if (await wide()) over.push('목록');
      /* 카드마다 다섯 가지(투자 방식·성과·국면·숫자·일지)를 차례로 펴고, 그 안의 작은 탭까지 눌러 본다 */
      for (const id of IDS) { const K = await lab(p, (r, id) => [...r.querySelectorAll(`[data-id="${id}"] [data-pk5]`)].map(e => e.dataset.pk5), id); if (K.length !== 5) over.push(id + ' 단추 ' + K.length);
        for (const k of K) { const n = await lab(p, (r, [id, k]) => { const c = r.querySelector(`[data-id="${id}"]`), b = c.querySelector(`[data-pk5="${k}"]`); b.click(); const h = c.querySelector('.pn'), T = () => h.textContent.replace(/@keyframes.*/s, ''), good = () => !h.hidden && T().length > 40 && !/undefined|NaN|\[object/.test(T()); let ok = good() && c.querySelector(`[data-pk5="${k}"]`).getAttribute('aria-expanded') === 'true'; [...h.querySelectorAll('[data-tab]')].map(e => e.dataset.tab).forEach(t => { h.querySelector(`[data-tab="${t}"]`).click(); ok = ok && good(); }); return ok; }, [id, k]); if (!n) over.push(`${id} ${k} 내용`); if (await wide()) over.push(`${id} ${k} 넘침`); }
        await lab(p, (r, id) => { const o = r.querySelector(`[data-id="${id}"] [data-pk5][aria-expanded=true]`); if (o) o.click(); }, id); }
      ok(`${t} 로봇마다 다섯 가지가 모두 펴짐 · 가로 넘침 없음`, !over.length, over.join());
      const st = await lab(p, r => { const d = r.querySelector('.lab0'); d.open = true; return [...d.querySelectorAll('.li0')].map(e => e.dataset.lab); }), no = []; for (const k of st) { await lab(p, (r, k) => { r.querySelector(`[data-lab="${k}"]`).open = true; }, k); await p.waitForTimeout(k === 'al' ? 1500 : 120); const x = await lab(p, (r, k) => { const d = r.querySelector(`[data-lab="${k}"]`); return [d.lastElementChild.textContent.length > 60 && !/undefined|NaN|불러오지 못했어요/.test(d.lastElementChild.textContent), r.querySelectorAll('.li0[open]').length]; }, k); if (!x[0] || x[1] !== 1) no.push(k + ' ' + x); if (await wide()) no.push(k + ' 넘침'); }
      ok(`${t} 전략 연구실 9가지(기존 7가지 + 기간 만료 매도 비교 + 개선 후보 시험)가 모두 열림`, ['all', 'long', 'duel', 'reg', 'al', 'x', 'st', 'exit', 'trial'].join() === st.join() && !no.length, st.join() + ' ' + no.join()); const bk = await p.evaluate(() => [...document.querySelectorAll('.hx-sh>*')].filter(e => e.offsetParent).length); ok(`${t} 도움말의 다른 줄도 그대로 보임`, bk > 5, bk);
      await p.evaluate(() => { document.documentElement.dataset.theme = 'dark'; }); await p.waitForTimeout(100); ok(`${t} 다크 화면을 따라감`, await lab(p, r => r.querySelector('.th').classList.contains('dk')));
      ok(`${t} 오류 없음`, !p.er.length, p.er.join(' / ')); await p.context().close();
    },
    async date() {
      for (const [d, tx] of [[20261229, '새 종가'], [20270112, '해가 바뀐 뒤']]) { const p = await open(390, { date: d }); await help(p); await unfold(p); await ready(p); const o = await lab(p, r => { const o = {}; for (const id of ['r1', 'e1', 'r5']) { const c = r.querySelector(`[data-id="${id}"]`), g = k => { c.querySelector(`[data-pk5="${k}"]`).click(); return c.querySelector('.pn'); }; o[id] = g('how').textContent; const h = g(c.querySelector('[data-pk5=time]') ? 'time' : 'log'), w = h.querySelector('[data-tab=wait]'); if (w) { w.click(); o[id + 'w'] = h.textContent; } } return o; });
        ok(`${tx}: 확인할 수 없는 로봇은 확인하지 못했다고 적음`, /오늘 조건은 확인하지 못했어요/.test(o.r1) && /오늘 조건은 확인하지 못했어요/.test(o.e1)); ok(`${tx}: 지난 대기 주문에는 기록 날짜를 적고 담기 단추가 없음`, /까지의 기록이에요/.test(o.e1w) && !/SCHD → QLD.{0,40}모의로 담기/.test(o.e1w)); ok(`${tx}: 오류 없음`, !p.er.length, p.er.join()); await p.context().close(); }
    },
    async fail() {
      const p = await open(390, { cut: /backtest\/robot-log\.json/ }); await help(p); await unfold(p); await p.waitForFunction(() => /불러오지 못했어요/.test((document.querySelector('.rb-lab rb-box') || {}).shadowRoot ? document.querySelector('.rb-lab rb-box').shadowRoot.textContent : ''), null, { timeout: 20000 }); ok('자료를 못 받으면 다시 불러오기를 보여 줌', true);
      p.cut = null; await lab(p, r => r.querySelector('button').click()); await ready(p); ok('다시 누르면 열림', true); await p.context().close();
    },
    async ai(w) {
      const T0 = { answerable: true, lead: '오늘은 조건을 채운 종목이 없어 기다려요.', points: [{ text: '지금 바로 매수하세요.', tone: 'good' }, { text: '내일 98765달러까지 올라요.', tone: 'good' }] }, p = await open(w, { ai: T0 }), t = `AI ${w}px`;
      await p.evaluate(() => window.__aiKit.open()); await p.waitForTimeout(1500);
      const r0 = await p.evaluate(() => ({ row: (document.querySelector('.rb-m') || {}).innerText || '', q: document.querySelectorAll('.ai-l [data-ai-q],.ai-l button').length, log: document.querySelectorAll('.ai-l rb-box').length, big: performance.getEntriesByType('resource').some(e => /robot-log/.test(e.name)) }));
      ok(`${t} 로봇 줄이 있고 기존 추천 질문은 그대로 · 큰 기록은 아직 안 받음`, /모의투자 실험실/.test(r0.row) && r0.q > 3 && !r0.log && !r0.big, r0.row.replace(/\n/g, ' | '));
      const air = (f, a) => p.evaluate(([s, a]) => (0, eval)('(' + s + ')')(document.querySelector('.rb-v rb-box').shadowRoot, a), [f.toString(), a]);
      await p.evaluate(() => document.querySelector('[data-robots]').click()); await p.waitForFunction(() => { const h = document.querySelector('.rb-v rb-box'); return h.shadowRoot && h.shadowRoot.querySelector('.bc'); }, null, { timeout: 30000 });
      await air(r => { r.querySelector('[data-fw=r5]').click(); r.querySelector('[data-id=r5] [data-aif]').click(); }); await p.waitForTimeout(500);
      const ans = () => p.evaluate(() => { const a = [...document.querySelectorAll('.ai-l rb-box')]; return { n: a.length, t: a.length ? a.pop().shadowRoot.textContent : '', chip: !document.querySelector('.gd-c').hidden, view: document.getElementById('aiPanel').classList.contains('rb-on'), f: localStorage.getItem('rb-follow') }; });
      let a = await ans(); ok(`${t} 따라 하기 → 대화창에 오늘 조건 · 이 기기에 저장`, a.n === 1 && /실제 매수 권고가 아니에요/.test(a.t) && a.chip && !a.view && /"r5":true/.test(a.f)); ok(`${t} 누르기만 해서는 Gemini를 부르지 않음`, !p.sent.length);
      const type = async q => { await p.fill('.ai-f input', q); await p.evaluate(() => document.querySelector('.ai-f').dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))); await p.waitForTimeout(900); };
      await type('손절은 안 해요?'); a = await ans(); ok(`${t} 로봇 질문은 규칙으로 답함`, a.n === 2 && a.t.length > 20);
      ok(`${t} Gemini 답에서 권유와 근거 없는 숫자는 버림`, p.sent.length === 1 && /기다려요/.test(a.t) && !/매수하세요|98765/.test(a.t), String(p.sent.length)); const s = JSON.stringify(p.sent); ok(`${t} 보낸 내용에 개인 정보 없음`, !/holdings|평단|cart/.test(s) && /lang/.test(s));
      const n0 = p.sent.length; await type('내 평단 100달러인데 언제 팔아요?'); ok(`${t} 내 투자 정보가 든 질문은 보내지 않음`, p.sent.length === n0);
      await type('삼성전자 지금 어때?'); const c = await ans(); ok(`${t} 다른 종목 질문은 기존 비서가 답함`, /삼성전자/.test(await p.evaluate(() => document.querySelector('.ai-l').lastElementChild.innerText)) && c.n <= 3);
      await p.evaluate(() => document.querySelector('[data-gx]').click()); a = await ans(); ok(`${t} 그만하기`, !a.chip && /"r5":false/.test(a.f)); ok(`${t} 오류 없음`, !p.er.length, p.er.join(' / ')); await p.context().close();
    },
    async en() { const p = await open(390, { en: 1 }); await help(p); await p.waitForTimeout(500); const r = await p.evaluate(() => [window.__LANG, !!document.querySelector('[data-hx=robot]'), !!document.querySelector('.rb-m')]); ok('영어 화면에는 한국어 기록을 넣지 않음', r[0] === 'en' && !r[1] && !r[2], r.join()); ok('영어 화면 오류 없음', !p.er.length, p.er.join()); await p.context().close(); }
  };
  const jobs = [() => part.help(320), () => part.help(884), () => part.date(), () => part.fail(), () => part.ai(390), () => part.ai(1280), () => part.en()], go = async () => { for (let j; (j = jobs.shift());) await j().catch(e => ok('시험이 끝까지 돌지 못함', false, String(e.message).slice(0, 300))); };
  await Promise.all([go(), go(), go()]); console.log(bad ? `실패 ${bad}` : '모두 통과'); await b.close(); srv.close(); process.exit(bad ? 1 : 0);
})();
