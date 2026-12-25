/* 금융산업·수익성 칸과 지정학·뉴스 칸의 국방부 지출 창(econ.js) 회귀 시험 — 사용: (저장소 루트에서) node tools/test-fin-ui.js   외부 주소는 전부 끊는다.
   초보자 화면에는 없는지 · 펼칠 때만 자료를 받는지 · 문장이 숫자와 맞는지 · 자료가 없으면 만들지 않는지 · 글자 잘림 · 영어 */
const http = require('http'), fs = require('fs'), path = require('path'), PW = require('playwright'), ROOT = path.join(__dirname, '..');
const TY = { html: 'text/html', js: 'text/javascript', json: 'application/json', css: 'text/css', svg: 'image/svg+xml' }, F = 'backtest/fin_industry.json', D = JSON.parse(fs.readFileSync(path.join(ROOT, F), 'utf8'));
let bad = 0; const ok = (n, c, x = '') => { if (!c) bad++; console.log(c ? '통과' : '실패', n, c ? '' : JSON.stringify(x)); };
(async () => {
  const srv = http.createServer((q, r) => { const f = path.join(ROOT, decodeURIComponent(q.url.split('?')[0]).replace(/\.\./g, '')); fs.readFile(f, (e, b) => { if (e) { r.writeHead(404); return r.end(); } r.writeHead(200, { 'content-type': TY[path.extname(f).slice(1)] || 'application/octet-stream' }); r.end(b); }); });
  await new Promise(r => srv.listen(0, r)); const base = `http://localhost:${srv.address().port}/index.html`, b = await PW[process.env.BROWSER || 'chromium'].launch();
  const open = async (o = {}) => {
    const c = await b.newContext({ viewport: { width: o.w || 390, height: 900 } }), p = await c.newPage(); p.er = []; p.fin = 0; p.on('pageerror', e => { if (!/^ResizeObserver loop/.test(e.message)) p.er.push(e.message); });
    await p.route('**/*', r => { const u = r.request().url(), m = u.match(/raw\.githubusercontent\.com\/[^/]+\/[^/]+\/main\/([^?]*)/);
      if (/fin_industry/.test(u)) { p.fin++; return o.data === null ? r.fulfill({ status: 404 }) : r.fulfill({ contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(o.data || D) }); }
      if (m && fs.existsSync(path.join(ROOT, m[1]))) return r.fulfill({ path: path.join(ROOT, m[1]), headers: { 'access-control-allow-origin': '*' } }); return u.startsWith('http://localhost') ? r.continue() : r.abort(); });
    await p.addInitScript(m => localStorage.setItem('id_mode', m), o.mode || 'pro');
    await p.goto(base + (o.en ? '?lang=en' : '')); await p.waitForFunction(() => typeof state !== 'undefined' && state.data, null, { timeout: 60000 }); await p.click('#tabs [data-tab="econ"]'); await p.waitForSelector(o.mode === 'beginner' ? '#ecTab' : '#ec-t-fin', { timeout: 30000 }); await p.waitForTimeout(o.en ? 2500 : 800); return p;
  };
  const go = async p => { await p.click('#ec-t-fin>summary'); await p.waitForTimeout(900); }, br = p => p.evaluate(() => (document.querySelector('.fi-br') || { innerText: '' }).innerText.replace(/\s+/g, ' '));
  const cut = p => p.evaluate(() => { const B = document.querySelector('#ec-t-fin').getBoundingClientRect(); return [...document.querySelectorAll('#ec-t-fin .fi-r *, #ec-t-fin .fi-t button, #ec-t-fin p')].filter(e => { const r = document.createRange(); r.selectNodeContents(e); const a = r.getBoundingClientRect(); return a.width && (a.right > B.right + 1 || a.left < B.left - 1); }).map(e => e.innerText.slice(0, 30)).concat(document.documentElement.scrollWidth > innerWidth ? ['화면 가로 넘침'] : []); });
  const last = (d, k) => d.s[k].filter(x => x[1] != null).pop()[1], ly = (d, k) => { const q = d.meta.asof; return d.s[k].find(x => x[0] === `${q.slice(0, 4) - 1}${q.slice(4)}`)[1]; }, T = ['bank', 'card', 'sec', 'ins', 'tech'];

  let p = await open({ mode: 'beginner' }); ok('초보자 화면에는 없음', !(await p.$('#ec-t-fin')) && p.fin === 0 && !p.er.length, [p.fin, p.er]); await p.context().close();

  p = await open(); ok('접힌 채로 시작하고 자료를 미리 받지 않음', p.fin === 0 && await p.evaluate(() => !document.querySelector('#ec-t-fin').open), p.fin); await go(p);
  ok('펼치면 자료 한 번', p.fin === 1, p.fin);
  const L = await p.$$eval('#ec-t-fin .fi-r', a => a.map(e => e.innerText.replace(/\s+/g, ' ')));
  ok('은행 8개 지표의 값이 자료와 같음', L.length === 8 && ['roe', 'roa', 'nim', 'eff', 'npl', 'nco', 'cet1', 'bis'].every((k, i) => L[i].includes(last(D, k).toFixed(2) + '%')), L);
  ok('한 줄 브리핑의 자기자본이익률', (await br(p)).includes(last(D, 'roe').toFixed(2) + '%'), await br(p));
  for (const k of T) { await p.click(`[data-ec="epf:${k}"]`); await p.waitForTimeout(80); ok('글자 잘림 없음 ' + k, !(await cut(p)).length && (await br(p)).length > 20, await cut(p)); }
  await p.addStyleTag({ content: '#ec-t-fin .fi-l{letter-spacing:.9px}' });   // 글씨가 더 넓은 기기(아이폰 등) 흉내 — 숫자가 칸을 넘지 않아야 한다
  for (const k of T) { await p.click(`[data-ec="epf:${k}"]`); await p.waitForTimeout(80); ok('글씨가 넓은 기기에서도 잘림 없음 ' + k, !(await cut(p)).length, (await cut(p)).slice(0, 3)); }
  ok('업종을 바꿔도 자료를 다시 받지 않음', p.fin === 1, p.fin);
  await p.click('[data-ec="epf:bank"]'); await p.click('#ec-t-fin [data-glk="roe"]'); await p.waitForTimeout(250); const g = await p.innerText('#glTip'); ok('ⓘ 설명과 작년·지난 분기', g.includes('주주 돈') && g.includes(ly(D, 'roe').toFixed(2)), g); await p.keyboard.press('Escape');
  await p.click('#ec-t-life>summary'); await p.waitForTimeout(400); ok('한 번에 하나만 펼침', await p.evaluate(() => !document.querySelector('#ec-t-fin').open)); ok('오류 없음', !p.er.length, p.er); await p.context().close();

  /* 값을 바꿔 문장이 숫자를 따라가는지 */
  const mk = f => { const d = JSON.parse(JSON.stringify(D)); f((k, v, y) => { const q = d.meta.asof, a = d.s[k]; a.find(x => x[0] === q)[1] = v; if (y !== undefined) a.find(x => x[0] === `${q.slice(0, 4) - 1}${q.slice(4)}`)[1] = y; }); return d; };
  for (const [n, f, want, no] of [
    ['수익성 내리고 손실 늘면 나쁨', s => { s('roe', 8, 12); s('nco', 1.2, .6); }, /작년보다 나쁨.*4\.00%p 낮아요.*나빠요/, /나아요/],
    ['손실만 그대로면 좋아졌다고 뭉뚱그리지 않음', s => { s('roe', 13, 12); s('nco', .6, .6); }, /조금 나음.*떼인 돈의 비율은 작년과 비슷해요/, /크게 달라지지/],
    ['작년 값이 없으면 비교하지 않음', s => { s('roe', 13, null); }, /판단 안 함.*작년 값이 없어/, /높아요|낮아요/],
    ['이번 분기 값이 없으면 비워 둠', s => { s('roe', null); }, /이번 분기 자료가 아직 없어요/, /높아요|낮아요/]]) {
    p = await open({ data: mk(f) }); await go(p); const t = await br(p); ok(n, want.test(t) && !no.test(t) && !p.er.length, t); await p.context().close(); }
  p = await open({ data: null }); await go(p); ok('자료를 못 받으면 숫자를 만들지 않음', !(await p.$('.fi-br')) && !p.er.length, p.er); await p.context().close();

  for (const w of [344, 390]) { p = await open({ en: 1, w }); await go(p); let ko = [], c = [], dd = []; for (const k of T) { await p.click(`[data-ec="epf:${k}"]`); await p.waitForTimeout(250); ko = ko.concat((await p.innerText('#ec-t-fin')).split('\n').filter(x => /[가-힣]/.test(x))); c = c.concat(await cut(p)); dd = dd.concat((await p.innerText('#ec-t-fin')).match(/.{0,20}(?:,\s*,|\.\.).{0,20}/g) || []); }
    ok(`영어 ${w}: 한글 없음 · 잘림 없음 · 문장부호 겹침 없음`, !ko.length && !c.length && !dd.length && !p.er.length, [ko.slice(0, 4), c.slice(0, 4), dd.slice(0, 3), p.er]); await p.context().close(); }
  /* 지정학·뉴스 칸의 '미국 국방부 현금지출'(관측용 · nb-detail.js): 전문가 한국어 화면에만 · 접힌 채로 · 펼칠 때만 자료 · 다시 그려도 고른 날짜 유지 */
  const DOD = '#ec-t-geo [data-ecs="ep-dod"]', watch = async o => { const q = await open(o); q.dod = 0; q.on('request', x => { if (/nb-detail\.js|dod_react/.test(x.url())) q.dod++; }); return q; };
  p = await open({ mode: 'beginner' }); ok('초보자 화면에는 국방부 지출 창 없음', !(await p.$('[data-ecs="ep-dod"]')) && !p.er.length, p.er); await p.context().close();
  for (const w of [344, 390, 884, 1280]) { p = await watch({ w }); await p.click('#ec-t-geo>summary'); await p.waitForSelector(DOD); await p.waitForTimeout(500);
    ok(`국방부 지출 ${w}: 접힌 채로 시작 · 자료를 미리 받지 않음`, p.dod === 0 && await p.evaluate(s => !document.querySelector(s).open, DOD), p.dod);
    await p.click(DOD + '>summary'); await p.waitForSelector(DOD + ' .nbd-ch svg', { timeout: 15000 }); await p.waitForTimeout(200);
    const see = () => p.evaluate(s => { const e = document.querySelector(s), t = e.innerText, R = e.getBoundingClientRect().right; return { t: ['관측용 지표', '전문가 전용', '쓰지 않아요', '억 달러', '급증 뒤 시장은 어땠나'].filter(x => !t.includes(x)), n: e.querySelectorAll('.nbd').length, day: (e.querySelector('.nbd-chips [aria-pressed=true]') || {}).textContent || '', rows: e.querySelectorAll('.nbd-rows li').length, over: document.documentElement.scrollWidth - innerWidth, out: [...e.querySelectorAll('.nbd *')].filter(x => !x.closest('.nbd-chips,svg') && x.getBoundingClientRect().right > R + 1).length, x: e.querySelectorAll('.nbd-x').length }; }, DOD), a = await see();
    ok(`국방부 지출 ${w}: 펼치면 관측용 표시와 그래프 · 넘침 없음`, !a.t.length && a.n === 1 && a.over <= 0 && !a.out && !a.x && p.dod === 2, [a, p.dod]);
    await p.click(DOD + ' .nbd-chips button'); const c = await see(); await p.click('[data-ec="eg:1y"]'); await p.waitForTimeout(300); const d = await see();
    ok(`국방부 지출 ${w}: 날짜를 누르면 기록 · 다시 그려도 유지`, c.day && c.rows > 3 && d.day === c.day && d.n === 1 && !d.out && p.dod === 2 && !p.er.length, [c, d, p.dod, p.er]); await p.context().close(); }
  p = await open({ en: 1 }); await p.click('#ec-t-geo>summary'); await p.waitForTimeout(900); ok('영어 화면에는 한국어로만 된 국방부 지출 창 없음', !(await p.$(DOD)) && !p.er.length, p.er); await p.context().close();
  await b.close(); srv.close(); console.log(bad ? `실패 ${bad}` : '모두 통과'); process.exit(bad ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
