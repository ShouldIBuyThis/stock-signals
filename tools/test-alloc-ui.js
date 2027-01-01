/* '자금 배분 비교'(alloc-ui.js) 회귀 시험 — 펼칠 때만 받기 · 자료 값과 화면 값 일치 · 로봇 화면 보존 · 폭·다크 · 받기 실패.
   사용: (저장소 루트에서) node tools/test-alloc-ui.js [390 340 884 fail]   (BROWSER=webkit 가능). 외부 주소는 전부 끊는다. */
const http = require('http'), fs = require('fs'), path = require('path'), PW = require('playwright'), ROOT = path.join(__dirname, '..');
const TY = { html: 'text/html', js: 'text/javascript', json: 'application/json', css: 'text/css', svg: 'image/svg+xml', webp: 'image/webp' };
let bad = 0; const ok = (n, c, x = '') => { if (!c) bad++; console.log(c ? '통과' : '실패', n, x); };
const D = JSON.parse(fs.readFileSync(path.join(ROOT, 'backtest/alloc_study.json'), 'utf8')), MET = ['단순', '분할'], PER = ['고르기', '되짚기'];
const pc = v => `${v > 0 ? '+' : v < 0 ? '−' : ''}${Math.abs(v * 100).toFixed(1)}%`, man = v => Math.round(v).toLocaleString('en-US');
(async () => {
  const srv = http.createServer((q, r) => fs.readFile(path.join(ROOT, decodeURIComponent(q.url.split('?')[0]).replace(/\.\./g, '')), (e, b) => { if (e) { r.writeHead(404); return r.end(); } r.writeHead(200, { 'content-type': TY[path.extname(q.url.split('?')[0]).slice(1)] || 'application/octet-stream' }); r.end(b); }));
  await new Promise(r => srv.listen(0, r)); const b = await PW[process.env.BROWSER || 'chromium'].launch();
  const open = async w => {
    const c = await b.newContext({ viewport: { width: w, height: 844 } }), p = await c.newPage(); p.er = []; p.rq = []; p.cut = null;
    p.on('pageerror', e => { if (!/^ResizeObserver loop/.test(e.message)) p.er.push(e.message); });
    await p.route('**/*', r => {
      const u = r.request().url(), m = u.match(/raw\.githubusercontent\.com\/[^/]+\/[^/]+\/main\/([^?]*)/); if (/alloc/.test(u)) p.rq.push(u); if (p.cut && p.cut.test(u)) return r.abort();
      if (m && fs.existsSync(path.join(ROOT, m[1]))) return r.fulfill({ path: path.join(ROOT, m[1]), headers: { 'access-control-allow-origin': '*' } }); return u.startsWith('http://localhost') ? r.continue() : r.abort();
    });
    await p.goto(`http://localhost:${srv.address().port}/index.html`); await p.waitForFunction(() => typeof state !== 'undefined' && state.data && allStocks().length > 0 && window.hxHelp !== null, null, { timeout: 60000 });
    await p.evaluate(() => document.querySelector('#tabs [data-tab="help"]').click()); await p.waitForSelector('.hx-sh'); await p.evaluate(() => document.querySelector('[data-hx=robot]>summary').click());
    await p.waitForFunction(() => { const h = document.querySelector('.rb-lab'); return h && h.shadowRoot && h.shadowRoot.querySelector('.sec') && document.querySelector('.rb-lab+rb-box'); }, null, { timeout: 30000 }); return p;
  };
  const box = (p, f, a) => p.evaluate(([s, a]) => (0, eval)('(' + s + ')')(document.querySelector('.rb-lab+rb-box').shadowRoot, a), [f.toString(), a]), ready = p => p.waitForFunction(() => document.querySelector('.rb-lab+rb-box').shadowRoot.querySelector('.al .cp'), null, { timeout: 15000 });
  const part = {
    async size(w) {
      const p = await open(w), t = `${w}px`, robots = () => p.evaluate(() => document.querySelector('.rb-lab').shadowRoot.textContent), r0 = await robots();
      ok(`${t} 접혀 있고 펼치기 전에는 받지 않음`, !p.rq.length && await box(p, r => r.querySelector('.hd').getAttribute('aria-expanded') === 'false'));
      await box(p, r => r.querySelector('.hd').click()); await ready(p); ok(`${t} 화면 파일 하나와 자료 하나만 받음`, p.rq.length === 2, p.rq.length);
      const miss = [];
      for (const m of [0, 1]) for (const q of [0, 1]) for (let a = 0; a < 5; a++) {
        await box(p, (r, x) => { for (const [k, v] of Object.entries(x)) r.querySelector(`[data-${k}="${v}"]`).click(); }, { m, p: q, a }); const s = D.sum[`${MET[m]}|${PER[q]}`], i = a + 1;
        const got = await box(p, r => ({ t: [...r.querySelectorAll('.k4>div')].slice(1).map(x => [x.querySelector('small').textContent.replace('정액 ', ''), x.querySelector('b').textContent]).concat([...r.querySelectorAll('.cp tbody tr')].map(x => [...x.children].slice(1).map(y => y.textContent))), e: r.querySelector('.k4>div').textContent, n: r.querySelector('.nt').textContent, g: r.querySelector('.lg2').textContent, p: r.querySelectorAll('.cx path[stroke-linejoin]').length }));
        const want = [[pc(s.ret[0]), pc(s.ret[i])], [0, i].map(k => `−${(s.mdd[k] * 100).toFixed(1)}%`), [0, i].map(k => `${(s.win[k] * 100).toFixed(1)}%`), [0, i].map(k => s.rr[k].toFixed(2)), [0, i].map(k => `${Math.round(s.cash[k] * 100)}%`), [0, i].map(k => `${man(s.n[k])}번`), [0, i].map(k => `${man(-s.worst[k])}만 원`)];
        const w0 = D.won[MET[m]][a][0], won = `${man(Math.abs(Math.round(w0 * 1e3) * 10))}원 ${w0 < 0 ? '적었어요' : '많았어요'}`, last = D.curve[`${MET[m]}|${PER[q]}`].map(v => v[v.length - 1]);
        if (JSON.stringify(got.t) !== JSON.stringify(want) || !got.n.includes(`${Math.round(s.beat500[i] * 40)}묶음`) || !got.n.includes(won) || got.p !== 2 || !got.g.includes(`${man(last[0] * 5000)}만`) || !got.g.includes(`${man(last[i] * 5000)}만`) || got.e !== `최종 자산${man(last[i] * 5000)}만정액 ${man(last[0] * 5000)}만`) miss.push([m, q, a]);
        if (Math.abs(last[i] - 1 - s.ret[i]) > .0016 || Math.abs(last[0] - 1 - s.ret[0]) > .0016) miss.push(['끝값', m, q, a, last[i] - 1, s.ret[i]]);
      }
      ok(`${t} 20가지 선택 모두 표·그래프·문장이 자료 값과 같음`, !miss.length, JSON.stringify(miss).slice(0, 200));
      const v = await box(p, r => { r.querySelectorAll('details').forEach(d => { d.open = true; }); return { vt: [...r.querySelectorAll('.vt tbody tr')].map(x => [...x.querySelectorAll('td')].map(y => y.textContent)), ex: r.querySelectorAll('.rw2').length, tx: r.querySelector('.al').textContent }; }), W = ['미통과', '엇갈림', '통과'];
      ok(`${t} 검증 결과 10줄이 자료와 같음(통과 못 한 것 포함)`, JSON.stringify(v.vt) === JSON.stringify(MET.flatMap(m => D.test[m].map(x => x.map(k => W[k]))))); ok(`${t} 지난 신호는 이익·손실 모두 그대로`, v.ex === D.ex.length && D.ex.every(x => v.tx.includes(pc(x.r / 100))));
      ok(`${t} 모의라는 표시가 있고 권하는 문구가 없음`, /과거 시험/.test(v.tx) && /실제 손익 아님/.test(v.tx) && !/(매수하세요|투자하세요|넣으세요|추천 금액|보장)/.test(v.tx));
      const o = await box(p, r => { const h = r.host.getBoundingClientRect(), A = [...r.querySelectorAll('.al *')].filter(e => !e.closest('svg')); return { over: A.filter(e => e.getBoundingClientRect().right > h.right + 1).length, small: A.filter(e => [...e.childNodes].some(c => c.nodeType === 3 && c.textContent.trim()) && parseFloat(getComputedStyle(e).fontSize) < 13).length, btn: Math.min(...[...r.querySelectorAll('.al button,.al summary')].map(e => e.offsetHeight)) }; });
      ok(`${t} 가로 넘침 없음 · 글자 13px 이상 · 누르는 칸 40px 이상`, !o.over && !o.small && o.btn >= 40 && await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), JSON.stringify(o));
      await p.evaluate(() => { document.documentElement.dataset.theme = 'dark'; }); await p.waitForFunction(() => document.querySelector('.rb-lab+rb-box').shadowRoot.querySelector('.th').classList.contains('dk'), null, { timeout: 5000 }).catch(() => 0); ok(`${t} 다크 화면을 따라감`, await box(p, r => r.querySelector('.th').classList.contains('dk')));
      const seen = k => p.evaluate(k => { document.querySelector(`.rb-t [data-t="${k}"]`).click(); return document.querySelector('.rb-lab+rb-box').offsetParent !== null; }, k); ok(`${t} '나의 모의주문'에서는 숨고 '모의매매봇'에서는 보임`, !await seen('po') && await seen('log'));
      ok(`${t} 로봇 화면 내용은 그대로`, r0 === await robots());
      await p.evaluate(() => { const r = document.querySelector('.rb-lab').shadowRoot; r.querySelectorAll('.sec').forEach(d => { d.open = true; }); let x = r.querySelector('[data-bot]'); if (!x) { r.querySelector('[data-op]').click(); x = r.querySelector('[data-bot]'); } x.click(); }); await p.waitForFunction(() => !document.querySelector('.rb-lab+rb-box').offsetParent, null, { timeout: 5000 }).catch(() => 0); ok(`${t} 로봇 하나를 볼 때는 숨김`, await p.evaluate(() => getComputedStyle(document.querySelector('.rb-lab+rb-box')).display === 'none'));
      await p.evaluate(() => document.querySelector('#tabs [data-tab="all"]').click()); await p.waitForTimeout(200); await p.evaluate(() => document.querySelector('#tabs [data-tab="help"]').click()); await p.waitForSelector('.hx-sh'); await p.evaluate(() => { const d = document.querySelector('[data-hx=robot]'); if (!d.open) d.querySelector('summary').click(); }); await p.waitForFunction(() => document.querySelectorAll('.rb-lab+rb-box').length === 1, null, { timeout: 8000 }).catch(() => 0); ok(`${t} 다른 메뉴에 갔다 와도 한 번만 있음`, await p.evaluate(() => document.querySelectorAll('.rb-lab+rb-box').length) === 1);
      ok(`${t} 오류 없음`, !p.er.length, p.er.join(' / ')); await p.context().close();
    },
    async fail() {
      const p = await open(390); p.cut = /alloc_study\.json/; await box(p, r => r.querySelector('.hd').click()); await p.waitForFunction(() => document.querySelector('.rb-lab+rb-box').shadowRoot.querySelector('.hd').getAttribute('aria-expanded') === 'false', null, { timeout: 15000 }); ok('자료를 못 받으면 접힌 상태로 돌아감', await box(p, r => !r.querySelector('.al')));
      p.cut = null; await box(p, r => r.querySelector('.hd').click()); await ready(p); ok('다시 누르면 열림', true); ok('실패해도 로봇 화면은 그대로 열려 있음', await p.evaluate(() => !!document.querySelector('.rb-lab').shadowRoot.querySelector('.sec'))); await p.context().close();
    },
  };
  const A = process.argv.slice(2), L = A.length ? A : ['390', '340', '884', 'fail']; await Promise.all(L.map(x => (x === 'fail' ? part.fail() : part.size(+x)).catch(e => ok(x, false, String(e).slice(0, 300)))));
  await b.close(); srv.close(); console.log(bad ? `실패 ${bad}` : '모두 통과'); process.exit(bad ? 1 : 0);
})();
