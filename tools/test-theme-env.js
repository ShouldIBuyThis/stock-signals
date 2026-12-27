/* 테마 경제 환경(theme-env.js) 회귀 시험 — 사용: (저장소 루트에서) node tools/test-theme-env.js   외부 주소는 전부 끊는다.
   예전 100점 점수가 화면·AI 자료에 남지 않는지 · 네 상태와 원인이 자료와 같은지 · 자료 부족을 중립이나 악화로 바꾸지 않는지 · 기존 순위는 그대로인지 · 모든 종목에 전달되는지 */
const http = require('http'), fs = require('fs'), path = require('path'), PW = require('playwright'), ROOT = path.join(__dirname, '..');
const TY = { html: 'text/html', js: 'text/javascript', json: 'application/json', css: 'text/css', svg: 'image/svg+xml' }, F = 'backtest/theme_env.json', D = JSON.parse(fs.readFileSync(path.join(ROOT, F), 'utf8')), DASH = JSON.parse(fs.readFileSync(path.join(ROOT, 'backtest/econ_dash.json'), 'utf8'));
let bad = 0; const ok = (n, c, x = '') => { if (!c) bad++; console.log(c ? '통과' : '실패', n, c ? '' : JSON.stringify(x)); }, OLD = /실물경제\s*(점수|\d+점)|점수 중앙값|undefined|NaN/;
(async () => {
  const srv = http.createServer((q, r) => { const f = path.join(ROOT, decodeURIComponent(q.url.split('?')[0]).replace(/\.\./g, '')); fs.readFile(f, (e, b) => { if (e) { r.writeHead(404); return r.end(); } r.writeHead(200, { 'content-type': TY[path.extname(f).slice(1)] || 'application/octet-stream' }); r.end(b); }); });
  await new Promise(r => srv.listen(0, r)); const base = `http://localhost:${srv.address().port}/index.html`, b = await PW[process.env.BROWSER || 'chromium'].launch();
  const open = async (o = {}) => {
    const c = await b.newContext({ viewport: { width: 390, height: 900 } }), p = await c.newPage(); p.er = []; p.on('pageerror', e => { if (!/^ResizeObserver loop/.test(e.message)) p.er.push(e.message); });
    await p.route('**/*', r => { const u = r.request().url(), m = u.match(/raw\.githubusercontent\.com\/[^/]+\/[^/]+\/main\/([^?]*)/);
      if (/theme_env\.json/.test(u) && o.data !== undefined) return o.data === null ? r.fulfill({ status: 404 }) : r.fulfill({ contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(o.data) });
      if (m && fs.existsSync(path.join(ROOT, m[1]))) return r.fulfill({ path: path.join(ROOT, m[1]), headers: { 'access-control-allow-origin': '*' } }); return u.startsWith('http://localhost') ? r.continue() : r.abort(); });
    await p.addInitScript(m => localStorage.setItem('id_mode', m), o.mode || 'pro');
    await p.goto(base + (o.en ? '?lang=en' : '')); await p.waitForFunction(() => typeof state !== 'undefined' && state.data && window.__brKit && window.__aiData, null, { timeout: 60000 }); return p;
  };
  const econ = async (p, sel = '#ecTab .ev-bar') => { await p.click('#tabs [data-tab="econ"]'); await p.waitForSelector(sel, { timeout: 30000 }); await p.waitForTimeout(800); };
  const cnt = d => { const o = { up: 0, mid: 0, down: 0, na: 0 }; return ks => { ks.forEach(k => o[d.th[k].st]++); return o; }; };
  const main = async mode => {
    /* 전문가 요약은 2026-12-27부터 expert-view.js가 그린다(그림자 뿌리 안이라 글자를 따로 읽는다) */
    const p = await open({ mode }); await econ(p, mode === 'pro' ? '#ecTab xv-view[part=top] .xv-h' : undefined); const t = await p.evaluate(() => document.querySelector('#ecTab').innerText + (window.__xv ? ['top', 'rec'].map(x => __xv.root(x).textContent.replace(/^[^]*?<\/style>/, '')).join(' ') : '')); ok(mode + ' 옵션·경제에 예전 점수 없음', !OLD.test(t), (t.match(OLD) || [])[0]);
    const G = await p.evaluate(() => { const g = __envKit.group(); return [__envKit.keys, Object.fromEntries(Object.entries(g).map(z => [z[0], z[1].length]))]; }); ok(mode + ' 30개 테마 네 상태 개수가 자료와 같음', G[0].length === 30 && JSON.stringify(G[1]) === JSON.stringify(cnt(D)(G[0])), G[1]);
    ok(mode + ' 가로 넘침·오류 없음', await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth) && !p.er.length, p.er); return p;
  };
  await Promise.all([main('beginner').then(p => p.context().close()), (async () => {
    const p = await main('pro'); await p.evaluate(() => __brKit.ready(9000));
    const R = await p.evaluate(() => { const X = __aiData, B = __brKit; return X.every().filter(s => !s._benchmark).map(s => { const a = B.brief(s), e = a.basis.find(q => q.k === 'ev'), f = X.pack(X.plan(s.ticker + ' 지금 어때')); return { t: s.ticker, kr: /\.K[SQ]$/.test(s.ticker), st: e && e.st, tx: e && e.t, sent: f.includes('테마 경제 환경'), f: /실물경제\s*(점수|\d+점)|점수 중앙값/.test(f), g: a.good.concat(a.bad).filter(q => q.k === 'ev').map(q => q.t), gd: a.good.some(q => q.k === 'ev'), bd: a.bad.some(q => q.k === 'ev') }; }); });
    ok(`모든 종목(${R.length})의 총평과 AI 자료에 경제 환경이 들어감`, R.every(x => x.st && x.st !== 'wait' && x.sent), R.filter(x => !x.st || !x.sent).map(x => x.t)); ok('AI 자료에 예전 점수 없음', !R.some(x => x.f), R.filter(x => x.f).map(x => x.t));
    ok('자료 부족은 긍정·주의에 올리지 않음', R.filter(x => x.st === 'na').every(x => /자료 부족/.test(x.tx) && !x.g.length), R.filter(x => x.st === 'na' && x.g.length)); ok('평소 수준도 긍정·주의에 올리지 않음', R.filter(x => / 평소 수준/.test(x.tx)).every(x => !x.g.length)); ok('개선은 긍정에만, 악화는 주의에만', R.every(x => (!x.gd || / 개선/.test(x.tx)) && (!x.bd || / 악화/.test(x.tx))));
    ok('은행과 카드·결제를 다른 지표로 봄', (z => /^은행 /.test(z('JPM')) && /^카드·결제 /.test(z('V')) && z('JPM') !== z('V'))(t => (R.find(x => x.t === t) || {}).tx || ''), R.filter(x => ['JPM', 'V'].includes(x.t)));
    ok('기존 실물경제 순위는 자료 그대로', await p.evaluate(rows => rows.every(r => { const q = __cuKit.CU.eco.heat.us.rows.find(z => z.key === r[0]); return q && q.cells.econ.r === r[1]; }), DASH.heat.us.rows.filter(r => r.cells.econ).map(r => [r.key, r.cells.econ.r])));
    const S = await p.evaluate(() => ['실물경제 좋은 테마는?', '국장 실물경제 좋은 테마는?', '경제 환경이 무슨 뜻이야'].map(q => { const P = __aiData.plan(q); __aiData.pack(P); return (P.say && P.say.t) || __aiData.term(q) || ''; })); ok('AI 비서의 테마 답도 상태로 말함', /공식 통계가 평소보다 좋은/.test(S[0]) && /판단할 수 없어요/.test(S[1]) && /네 가지/.test(S[2]) && !S.some(t => OLD.test(t)), S); await p.context().close();
  })()]);
  /* 자료가 오래됐거나 없을 때 상태를 지어내지 않는다 */
  const o2 = JSON.parse(JSON.stringify(D)); o2.meta.updated = '2020-01-01T00:00:00Z'; let p = await open({ data: o2 }); await p.evaluate(() => __brKit.ready(9000)); ok('갱신이 멈추면 모두 자료 부족', await p.evaluate(() => __envKit.group().na.length === 30)); await p.context().close();
  p = await open({ data: null }); await p.evaluate(() => __brKit.ready(9000)); const m = await p.evaluate(() => { const a = __brKit.brief(__aiData.get('NVDA')); return [a.basis.find(q => q.k === 'ev').st, a.good.concat(a.bad).some(q => q.k === 'ev')]; }); ok('받지 못하면 실패로 표시하고 판단에 쓰지 않음', m[0] === 'fail' && !m[1] && !p.er.length, [m, p.er]); await p.context().close();
  p = await open({ en: 1, mode: 'beginner' }); await econ(p); await p.waitForTimeout(1500); const e = await p.innerText('#ecTab .ev-bar >> xpath=ancestor::*[self::section or self::details or self::div][1]').catch(() => ''); ok('영어 화면에 한글 없음(경제 환경)', !/[가-힣]/.test(e), e.slice(0, 200)); await p.context().close();
  /* 영어 총평: 이름표가 옆 칸을 덮지 않고, 지표 이름과 괄호를 띄운다 */
  p = await open({ en: 1 }); await p.evaluate(() => __brKit.ready(9000)); await p.evaluate(() => { state.cart = ['JPM', 'INTC']; toggleCartPanel(true); }); await p.waitForSelector('.cu-why>summary', { timeout: 20000 }); await p.waitForTimeout(1500); await p.locator('.cu-why>summary').first().click(); await p.waitForTimeout(300);
  const lay = () => p.evaluate(() => [...document.querySelectorAll('.cu-why dt')].filter(d => { const r = document.createRange(); r.selectNodeContents(d); return r.getBoundingClientRect().right > d.nextElementSibling.getBoundingClientRect().left + 1; }).map(d => d.innerText)); const o1 = await lay(), tx = await p.innerText('.cu-why');
  ok('영어 총평 이름표가 옆 칸을 덮지 않음', !o1.length, o1); ok('영어 총평에 경제 환경이 있고 괄호를 띄움', /Backdrop/.test(tx) && !/[a-z]\([+−-]?\d/.test(tx), (tx.match(/.{12}[a-z]\([+−-]?\d.{8}/) || [])[0]);
  await p.evaluate(() => { [...document.querySelectorAll('.cu-why dt')].find(d => /Backdrop/.test(d.innerText)).append('Economic backdrop'); }); ok('(점검 자체 확인) 긴 이름표는 잡아냄', (await lay()).length === 1); await p.context().close();
  console.log(bad ? `실패 ${bad}` : '모두 통과'); process.exit(bad ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
