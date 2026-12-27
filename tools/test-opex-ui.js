/* 옵션만기일 직전 주가흐름(opex.js) 화면 회귀 시험 — 표시만 본다. 사용: (저장소 루트에서) node tools/test-opex-ui.js
   외부 주소는 전부 끊고 저장소 파일만 쓴다. 날짜·자료가 바뀌어도 깨지지 않게 문구 모양과 화면 폭만 확인한다. */
const http = require('http'), fs = require('fs'), path = require('path'), PW = require('playwright'), ROOT = path.join(__dirname, '..');
const TY = { html: 'text/html', js: 'text/javascript', json: 'application/json', css: 'text/css', svg: 'image/svg+xml' };
let bad = 0;
const ok = (n, c, x = '') => { if (!c) bad++; console.log(c ? '통과' : '실패', n, x); };
(async () => {
  const srv = http.createServer((q, r) => fs.readFile(path.join(ROOT, decodeURIComponent(q.url.split('?')[0]).replace(/\.\./g, '')), (e, b) => { if (e) { r.writeHead(404); return r.end(); } r.writeHead(200, { 'content-type': TY[q.url.split('?')[0].split('.').pop()] || 'application/octet-stream' }); r.end(b); }));
  await new Promise(r => srv.listen(0, r));
  const base = `http://localhost:${srv.address().port}/index.html`, b = await PW[process.env.BROWSER || 'chromium'].launch();
  const run = async (w, o = {}) => {
    const t = `${w}px${o.dark ? ' 다크' : ''}${o.en ? ' 영어' : ''}`, c = await b.newContext({ viewport: { width: w, height: 900 } }), p = await c.newPage(), er = [];
    p.on('pageerror', e => { if (!/^ResizeObserver loop/.test(e.message)) er.push(e.message); });
    await p.route('**/*', r => { const u = r.request().url(), m = u.match(/raw\.githubusercontent\.com\/[^/]+\/[^/]+\/main\/([^?]*)/); if (m && fs.existsSync(path.join(ROOT, m[1]))) return r.fulfill({ path: path.join(ROOT, m[1]), headers: { 'access-control-allow-origin': '*' } }); return u.startsWith('http://localhost') ? r.continue() : r.abort(); });
    await p.goto(base + (o.en ? '?lang=en' : ''));
    await p.waitForFunction(() => typeof state !== 'undefined' && state.data && allStocks().length > 0, null, { timeout: 60000 });
    if (o.dark) await p.evaluate(() => { state.theme = 'dark'; applyTheme(); });
    await p.evaluate(() => [...document.querySelectorAll('button,a')].find(x => /^(옵션·경제|Options·Macro)/.test(x.textContent.trim()) && x.offsetParent).click());
    const open = async s => { await p.waitForSelector(s, { state: 'attached', timeout: 30000 }); await p.evaluate(s => { const d = document.querySelector(s); if (!d.open) d.querySelector('summary').click(); }, s); };
    await open('[data-ecd="o1"]'); await open('[data-ecd="a2"]'); await p.waitForSelector('#oxPanel .wx-h strong', { timeout: 30000 });
    const T = await p.evaluate(() => ({ sum: document.querySelector('[data-ecd="a2"]>summary').innerText.replace(/\s+/g, ' ').trim(), dd: document.querySelector('.wx-h strong').textContent, on: document.querySelectorAll('.wx-tl .on').length, br: (document.querySelector('.wx-n p') || {}).textContent || '', op: document.querySelectorAll('#oxPanel details[open]').length, n: document.querySelectorAll('#oxPanel .wx-d').length }));
    ok(`${t}: 제목`, T.sum.startsWith(o.en ? 'Price action into options expiry' : '옵션만기일 직전 주가흐름'), T.sum);
    ok(`${t}: 남은 날과 지금 위치 하나`, /^D-(\d+|DAY)$/.test(T.dd) && T.on === 1, T.dd);
    ok(`${t}: 브리핑은 한 문장`, T.br.length > 10 && (T.br.match(/[.。]/g) || []).length === 1, T.br);
    ok(`${t}: 통계·사례·설명은 모두 접힌 채`, T.op === 0 && T.n === 4, `${T.n}칸`);
    for (const s of ['wx-case', 'wx-what', 'wx-how', 'wx-old']) await open(`#oxPanel [data-oxd="${s}"]`);
    await p.waitForTimeout(800);
    const R = await p.evaluate(() => { const x = document.getElementById('oxPanel'), o = document.querySelector('.wx-old'); return { of: document.documentElement.scrollWidth - innerWidth, old: /마녀|witching/i.test(document.body.innerText), ko: ((x.innerText.replace(o.innerText, '')).match(/[^\n]*[가-힣][^\n]*/g) || []), cut: [...x.querySelectorAll('.wx *,.wx-f *')].filter(e => e.offsetParent && e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).overflow !== 'visible').length, st: o.innerText.length, svg: o.querySelectorAll('svg').length }; });
    ok(`${t}: 가로 넘침·글자 잘림 없음`, R.of <= 0 && !R.cut, `${R.of}px · ${R.cut}`);
    ok(`${t}: 옛 이름이 남지 않음`, !R.old);
    ok(`${t}: 기존 통계는 접힌 칸에 그대로`, R.st > 800 && R.svg > 0, `${R.st}자 · 그래프 ${R.svg}`);
    if (o.en) ok(`${t}: 새 화면에 남은 한글 없음`, !R.ko.length, R.ko.slice(0, 3).join(' | '));
    ok(`${t}: 화면 오류 없음`, !er.length, er.slice(0, 2).join(' | '));
    await c.close();
  };
  await Promise.all([run(344), run(412, { dark: 1 }), run(412, { en: 1 }), run(1180)]);
  await b.close(); srv.close();
  console.log(bad ? `실패 ${bad}` : '모두 통과'); process.exit(bad ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
