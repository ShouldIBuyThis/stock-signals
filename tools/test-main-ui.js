/* 첫 화면(main-ui.js · head-ui.js) 회귀 시험 — 표시만 본다. 사용: (저장소 루트에서) node tools/test-main-ui.js
   신호가 하나도 없는 날도 통과해야 한다. 외부 주소는 전부 끊고 저장소 파일만 쓴다. */
const http = require('http'), fs = require('fs'), path = require('path'), { chromium } = require('playwright'), ROOT = path.join(__dirname, '..');
const TY = { html: 'text/html', js: 'text/javascript', json: 'application/json', css: 'text/css', svg: 'image/svg+xml' };
let bad = 0; const ok = (n, c, x = '') => { if (!c) bad++; console.log(c ? '통과' : '실패', n, x); };
(async () => {
  const srv = http.createServer((q, r) => { const f = path.join(ROOT, decodeURIComponent(q.url.split('?')[0]).replace(/\.\./g, '')); fs.readFile(f, (e, b) => { if (e) { r.writeHead(404); return r.end(); } r.writeHead(200, { 'content-type': TY[path.extname(f).slice(1)] || 'application/octet-stream' }); r.end(b); }); });
  await new Promise(r => srv.listen(0, r)); const base = `http://localhost:${srv.address().port}/index.html`, b = await chromium.launch();
  const open = async (w, opt = {}) => {
    const c = await b.newContext({ viewport: { width: w, height: 844 } }), p = await c.newPage(); p.er = []; p.on('pageerror', e => p.er.push(e.message));
    await p.route('**/*', async r => { const u = r.request().url(), m = u.match(/raw\.githubusercontent\.com\/[^/]+\/[^/]+\/main\/([^?]*)/); if (m && fs.existsSync(path.join(ROOT, m[1]))) return r.fulfill({ path: path.join(ROOT, m[1]), headers: { 'access-control-allow-origin': '*' } }); return /^http:\/\/localhost/.test(u) ? r.continue() : r.abort(); });
    if (opt.classic) await p.addInitScript(() => localStorage.setItem('ss-main-view', 'classic'));
    await p.goto(base + (opt.en ? '?lang=en' : '')); await p.waitForFunction(() => typeof state !== 'undefined' && state.data && allStocks().length > 0 && document.querySelector('.mu-seg'), null, { timeout: 60000 }); await p.waitForTimeout(opt.en ? 4000 : 600); return p;
  };
  const one = async (w, en) => {
    const p = await open(w, { en }), t = `${w}px${en ? ' EN' : ''}`;
    const a = await p.evaluate(() => ({ stk: [...document.querySelectorAll('.mu-stk')].map(x => !!x.querySelector('.mu-x .xs')), sig: document.querySelectorAll('#main .mu-sig').length, tiles: document.querySelectorAll('.mu-st [data-mu-pop]').length, gx: !!document.querySelector('.mu-gx'), t5: document.querySelector('.mu-top5').open, sec: document.querySelectorAll('.sectorlist').length }));
    ok(`${t} 브리핑 한 개 · 집계 4칸 · 카드마다 교차 여부`, a.sig === 1 && a.tiles === 4 && a.stk.every(Boolean), `카드 ${a.stk.length}`);
    ok(`${t} 처음에는 설명 버튼·TOP 5 접힘 · 테마별 종목 있음`, !a.gx && !a.t5 && a.sec > 0);
    const mk = []; for (let i = 0; i < 4; i++) { if (i) { await p.click('[data-mu-mkt]'); await p.waitForTimeout(150); } mk.push(await p.evaluate(() => { const h = document.querySelector('.mu-sig .mu-h').getBoundingClientRect(); return { m: document.querySelector('[data-mu-mkt]').dataset.muMkt, n: [...document.querySelectorAll('.mu-st b')].map(x => +x.textContent), h: h.height, g: state.market }; })); }
    ok(`${t} 시장 전환: 전체 → 미장 → 국장 → 전체 · 미장+국장 = 전체 · 기존 시장 필터 그대로`, mk.map(x => x.m).join() === 'all,us,kr,all' && mk[0].n.every((v, i) => v === mk[1].n[i] + mk[2].n[i] && v === mk[3].n[i]) && mk.every(x => x.h < 40 && x.g === 'all'), mk.map(x => x.n.join('/')).join(' · '));
    await p.click('[data-mu-info]'); const pops = [];
    for (const k of ['strong', 'multi', 'strict', 'gold', 'today', 'candle']) { await p.evaluate(k => document.querySelector(`.mu-gx [data-mu-pop=${k}]`).click(), k); await p.waitForTimeout(220); pops.push(await p.evaluate(() => { const q = document.querySelectorAll('.mu-pop'), r = q[0] && q[0].getBoundingClientRect(); return q.length === 1 && r.left >= 0 && r.right <= innerWidth && r.top >= 0 && r.bottom <= innerHeight && q[0].querySelector('.ph').textContent.length > 4; })); }
    ok(`${t} 신호 설명 6종 — 한 번에 하나 · 화면 안`, pops.every(Boolean), pops.join());
    await p.keyboard.press('Escape'); await p.click('[data-mu-info]'); ok(`${t} Esc·다시 누름 → 모두 닫힘`, await p.evaluate(() => !document.querySelector('.mu-pop, .mu-gx')));
    await p.evaluate(() => document.querySelector('.mu-mkt').scrollIntoView()); await p.waitForFunction(() => document.querySelector('.mu-m3'), null, { timeout: 15000 }).catch(() => {});
    const m = await p.evaluate(async () => { const e = await (await fetch('backtest/econ_dash.json')).json(), c = e.core.find(x => /^AI 종합/.test(x.title || '')), n = document.querySelector('.mu-mkt'); return { three: n.querySelectorAll('.mu-m3>div').length, table: n.querySelectorAll('table, details').length, win: !c || c.ind.win == null || n.innerText.includes(c.ind.win + '%') }; });
    ok(`${t} 마켓 브리핑 세 칸 · 표 없음 · 적중률은 자료 값 그대로`, m.three === 3 && !m.table && m.win);
    if (en) { const ko = await p.evaluate(() => (document.querySelector('.mu-sig').innerText + document.querySelector('.mu-mkt').innerText).split('\n').filter(l => /[가-힣]/.test(l))); ok(`${t} 영어 화면에 한글 없음`, !ko.length, ko.slice(0, 4).join(' / ')); }
    ok(`${t} 가로 넘침·오류 없음`, await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth) && !p.er.length, p.er.join().slice(0, 200)); await p.context().close();
  };
  const classic = async () => {
    const p = await open(390, { classic: true }); const v = await p.evaluate(() => ({ on: document.body.classList.contains('mu-on'), sig: !!document.querySelector('.mu-sig'), wd: !!document.querySelector('#main .widgets') })); ok('클래식: 기존 화면 그대로(브리핑 없음)', !v.on && !v.sig && v.wd);
    await p.click('[data-mu-mode=brief]'); await p.waitForTimeout(500); ok('클래식 → 브리핑 전환', await p.evaluate(() => document.querySelectorAll('.mu-sig').length === 1 && !document.querySelector('.mu-cbar')) && !p.er.length); await p.context().close();
  };
  await Promise.all([one(390), one(884), one(390, true), classic()]); await b.close(); srv.close(); console.log(bad ? `실패 ${bad}` : '모두 통과'); process.exit(bad ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
