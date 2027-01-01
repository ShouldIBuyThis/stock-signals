/* 옵션·경제 전문가 요약(expert-view.js) 회귀 시험 — 사용: (저장소 루트에서) [BROWSER=webkit] node tools/test-expert-ui.js   외부 주소는 전부 끊는다.
   초보자 화면에 닿지 않는지 · 네 모델의 순위·적중률·검증 여부가 저장된 자료와 같은지 · 실물경제 판정과 '실제 감소/둔화' 구분이 자료와 같은지 ·
   자동으로 넘어가지 않는지 · 탭을 다시 그려도 고른 상태가 남는지 · 팝업과 펼침이 모두 열리는지 · 영어에 한글이 없는지 · 파일을 못 받으면 예전 요약으로 돌아가는지 */
const http = require('http'), fs = require('fs'), path = require('path'), PW = require('playwright'), ROOT = path.join(__dirname, '..'), J = f => JSON.parse(fs.readFileSync(path.join(ROOT, 'backtest', f), 'utf8'));
const TY = { html: 'text/html', js: 'text/javascript', json: 'application/json', css: 'text/css', svg: 'image/svg+xml' }, DASH = J('econ_dash.json'), ENV = J('theme_env.json'), REL = J('theme_rel.json');
let bad = 0; const ok = (n, c, x = '') => { if (!c) bad++; console.log(c ? '통과' : '실패', n, c ? '' : JSON.stringify(x).slice(0, 700)); };
(async () => {
  const srv = http.createServer((q, r) => { const f = path.join(ROOT, decodeURIComponent(q.url.split('?')[0]).replace(/\.\./g, '')); fs.readFile(f, (e, b) => { if (e) { r.writeHead(404); return r.end(); } r.writeHead(200, { 'content-type': TY[path.extname(f).slice(1)] || 'application/octet-stream' }); r.end(b); }); });
  await new Promise(r => srv.listen(0, r)); const base = `http://localhost:${srv.address().port}/index.html`, b = await PW[process.env.BROWSER || 'chromium'].launch();
  const open = async (o = {}) => {
    const c = await b.newContext({ viewport: { width: o.w || 390, height: 900 } }), p = await c.newPage(); p.er = []; p.got = []; p.on('pageerror', e => { if (!/^ResizeObserver loop/.test(e.message)) p.er.push(e.message); }); p.on('request', r => p.got.push(r.url()));
    await p.route('**/*', r => { const u = r.request().url(), m = u.match(/raw\.githubusercontent\.com\/[^/]+\/[^/]+\/main\/([^?]*)/); if (o.block && o.block.test(u)) return r.fulfill({ status: 404 });
      if (m && fs.existsSync(path.join(ROOT, m[1]))) return r.fulfill({ path: path.join(ROOT, m[1]), headers: { 'access-control-allow-origin': '*' } }); return u.startsWith('http://localhost') ? r.continue() : r.abort(); });
    await p.addInitScript(([m, d]) => { localStorage.setItem('id_mode', m); if (d) localStorage.setItem('sibt-theme', 'dark'); }, [o.mode || 'pro', o.dark]);
    await p.goto(base + (o.en ? '?lang=en' : '')); await p.waitForFunction(() => typeof state !== 'undefined' && state.data, null, { timeout: 60000 }); await p.click('#tabs [data-tab="econ"]');
    if (o.old) await p.waitForSelector('#ecTab .ev-bar', { timeout: 30000 }); else { await p.waitForFunction(() => window.__xv && window.__xv.data() && window.__xv.data().OB.hot && window.__xv.data().WM && window.__xv.data().V, null, { timeout: 30000 }); await p.waitForTimeout(500); }
    return p;
  };
  /* 화면 안에서 쓰는 도우미 */
  const lib = p => p.evaluate(() => { window.T = p => __xv.root(p); window.$1 = s => T('top').querySelector(s); window.st = () => { const t = $1('.tr'); return { i: __xv.state.i, nm: $1('.mn span').textContent, x: Math.round(t.scrollLeft / t.clientWidth * 100) / 100, h: t.offsetHeight, sh: T('top').querySelectorAll('.sl')[__xv.state.i].offsetHeight, inert: [...T('top').querySelectorAll('.sl')].map(e => +e.inert).join('') }; }; });
  const jobs = {
    async 초보자() { const p = await open({ mode: 'beginner', old: 1 }); await p.waitForTimeout(600); ok('초보자 화면은 새 파일을 받지도 그리지도 않음', !p.got.some(u => /expert-view|theme_rel|ai-model-versions/.test(u)) && await p.evaluate(() => !document.querySelector('xv-view') && !window.__xv)); ok('초보자 화면 오류 없음', !p.er.length, p.er); await p.context().close(); },
    async 자료() {
      const p = await open(); await lib(p);
      const pos = await p.evaluate(() => { const y = s => { const e = document.querySelector('#ecTab ' + s); return e ? e.getBoundingClientRect().top + scrollY : -1; }; return [y('.ep-br'), y('.ep-o'), y('xv-view[part=top]'), y('#ec-a4'), y('xv-view[part=rec]'), y('.oe-heat, #ec-a4 ~ section')]; });
      ok('순서: 브리핑 → 요약 숫자 → 핵심 순위 → 데이터 터미널 → 괴리 분석 → 테마 종합 순위', pos.every((v, i) => v >= 0 && (!i || v > pos[i - 1])), pos);
      const LATE = await p.evaluate(d => BB.late(d, 'week'), DASH.core.find(x => x.id === 'c3').asof);   /* 두 상태를 나누는 규칙은 test-freshness.js가 시각을 고정해 따로 시험한다 */
      const V = await p.evaluate(() => [...T('top').querySelectorAll('.sl')].map(e => ({ b: [...e.querySelectorAll('.st1 b')].map(x => x.textContent), s: [...e.querySelectorAll('.bs .vb')].map(x => x.textContent), r: [...e.querySelectorAll('.rk')].map(x => [+x.querySelector('.no').textContent, !!x.querySelector('.pk'), x.querySelector('small').textContent, x.querySelector('.cg').textContent, x.querySelector('.n b').textContent]) })));
      /* 그 주에 조건을 채운 테마가 0개인 모델은 화면이 카드를 만들지 않는다 — 장수도 자료로 센다 */
      const IDS = ['c3', 'c1', 'c2', 'c4'].filter(id => ((DASH.core.find(x => x.id === id) || {}).rows || []).length);
      ok('순위가 있는 모델만 카드로 나옴', V.length === IDS.length, [V.length, IDS]);
      IDS.forEach((id, k) => { const c = DASH.core.find(x => x.id === id), v = V[k], np = c.rows.slice(0, 10).filter(r => r.pick).length;
        ok(`${id} 적중률·기준선·표본·검증 여부가 저장 자료 그대로`, v.b[0] === c.ind.win.toFixed(1) + '%' && v.b[1] === c.ind.base.toFixed(1) + '%' && v.b[2] === c.ind.n + '건' && v.s[0] === (c.adopted ? '검증 통과' : '검증 미통과') && v.s[1] === (np ? `실제 픽 ${np}개` : c.adopted ? (LATE ? '자료 갱신 대기' : '기준 미충족') : '관망'), v);
        ok(`${id} 순위·픽·대표 종목·변동 그대로`, v.r.length === Math.max(5, np) && v.r.every(r => { const o = c.rows.find(x => x.rank === r[0]); return o && o.pick === r[1] && o.reps.join(' · ') === r[2] && o.name.startsWith(r[4].slice(0, 2)) && r[3] === (o.prev == null ? '신규' : o.prev === o.rank ? '유지' : `${o.prev}→${o.rank}위`); }), v.r); });
      /* 판정과 다섯 상태를 자료에서 따로 세어 맞춰 본다 */
      const C = await p.evaluate(() => Object.fromEntries(Object.entries(__xv.data().T).map(([k, t]) => [k, [t.st, t.c.shrink, t.c.slow, t.c.fast, t.c.mid]]))), diff = [];
      for (const [k, e] of Object.entries(ENV.th)) { const n = { s: 0, l: 0, f: 0, m: 0 }; for (const [i, g] of REL.m[k] || []) { const x = ENV.ind[i]; if (!x || typeof x.v !== 'number' || typeof x.z !== 'number' || g < 0) continue; if (x.v < 0) n.s++; else if (x.z <= -.5) n.l++; else if (x.z >= .5) n.f++; else n.m++; } if (JSON.stringify(C[k]) !== JSON.stringify([e.st, n.s, n.l, n.f, n.m])) diff.push([k, C[k], n]); }
      ok('테마별 판정과 감소·둔화·가속 개수가 자료와 같음', !diff.length && Object.keys(C).length === Object.keys(ENV.th).length, diff);
      /* 모든 펼침과 팝업 */
      const R = await p.evaluate(() => { const bad = [], D = __xv.data(), sb = T('pop').querySelector('#sb'), sh = T('pop').querySelector('#sh'), B = /undefined|NaN|\[object|null/; let n = 0;
        const chk = t => { n++; if (sh.hidden) bad.push('안 열림 ' + t); const m = sb.textContent.match(/.{0,30}(undefined|NaN|null|\[object).{0,20}/); if (m) bad.push('빈 값 ' + t + ' ' + m[0]); if (sb.parentNode.scrollWidth > sb.parentNode.clientWidth + 1) bad.push('팝업 넘침 ' + t); };
        const see = t => { n++; for (const x of ['top', 'rec']) { const e = T(x).querySelector(x === 'top' ? '.cols' : '#r'); if (B.test(e.textContent)) bad.push('빈 값 ' + t); } if (document.documentElement.scrollWidth > innerWidth) bad.push('가로 넘침 ' + t); };
        const fake = (k, v) => { const e = document.createElement('button'); e.dataset[k] = v; $1('.cols').append(e); e.click(); e.remove(); chk(k + v); };
        for (const c of D.C) { fake('w', c.id); for (const r of c.rows) fake('t', c.id + ':' + r[0]); } for (const x of D.OB.good) fake('ob', 'g:' + x[0]); for (const x of D.OB.hot) fake('ob', 'h:' + x[0]);
        const cnt = {}, seen = new Set(); for (const g of ['up', 'mid', 'down', 'na']) { $1(`[data-g="${g}"]`).click(); see(g); const L = [...T('top').querySelectorAll('#e .ls [data-s]')]; cnt[g] = [+$1(`[data-g="${g}"] .v`).textContent, L.length];
          for (const e of L) { const k = e.dataset.s; seen.add(k); e.click(); sb.querySelectorAll('details').forEach(d => { d.open = true; }); if (new Set([...sb.querySelectorAll('[data-m]')].map(e => e.dataset.m)).size !== D.T[k].m.length) bad.push('지표 수 ' + k); if (D.T[k].w.length && !sb.querySelector('[data-wk]')) bad.push('직접 자료 없음 ' + k); chk('s' + k); } }
        const r = s => T('rec').querySelector(s); if (r('.fi')) bad.push('괴리 메뉴가 처음부터 열려 있음'); r('[data-f]').click(); see('f'); const A = [...T('rec').querySelectorAll('[data-a]')].map(e => e.dataset.a); if (A.length !== 6) bad.push('괴리 메뉴 ' + A);
        for (const a of A) { r(`[data-a="${a}"]`).click(); see('a' + a); for (const g of [...T('rec').querySelectorAll('[data-gp]')].map(e => e.dataset.gp)) { r(`[data-gp="${g}"]`).click(); see('gp' + g); } }
        __xv.close(); return [n, bad, cnt, seen.size, document.documentElement.style.overflow]; });
      const c0 = {}; for (const t of Object.values(ENV.th)) c0[t.st] = (c0[t.st] || 0) + 1; ok(`펼침과 팝업 ${R[0]}개가 모두 열리고 빈 값·넘침 없음`, !R[1].length && R[4] === '', R[1].slice(0, 6)); ok('네 줄의 테마 수가 판정과 같고 모든 테마가 열림', Object.keys(R[2]).every(g => R[2][g][0] === (c0[g] || 0) && R[2][g][1] === (c0[g] || 0)) && R[3] === Object.keys(ENV.th).length, R[2]);
      ok('자료 화면 오류 없음', !p.er.length, p.er); await p.context().close(); },
    async 넘기기() {
      const p = await open(); await lib(p); const s0 = await p.evaluate(() => st()), N = DASH.core.filter(c => (c.rows || []).length).length, E = N - 1, M = N > 3 ? 2 : 0;   /* 순위가 있는 카드 수 · 끝 카드 · 메뉴로 갈 카드 */
      ok('처음은 AI 종합 분석 v2이고 카드 높이가 맞음', s0.i === 0 && s0.nm === 'AI 종합 분석 v2' && Math.abs(s0.h - s0.sh) <= 1, s0);
      const go = async f => { await p.evaluate(f); await p.waitForTimeout(900); return p.evaluate(() => st()); }; let s = s0; await p.waitForTimeout(4000); ok('4초 동안 스스로 넘어가지 않음', (await p.evaluate(() => st())).i === 0);
      s = await go(() => $1('[data-go="1"]').click()); ok('화살표로 다음 모델, 높이도 맞춤', s.i === 1 && s.x === 1 && s.inert === '10' + '1'.repeat(N - 2) && Math.abs(s.h - s.sh) <= 1, s); s = await go(`$1('.dt [data-to="${E}"]').click()`); ok('점으로 이동', s.i === E && s.x === E, s);
      ok('양 끝에서 화살표 꺼짐', await p.evaluate(() => $1('[data-go="1"]').disabled && !$1('[data-go="-1"]').disabled)); s = await go(`$1('.mn').click(); $1('.mu [data-to="${M}"]').click()`); ok('메뉴로 이동하고 메뉴는 닫힘', s.i === M && await p.evaluate(() => $1('.mu').hidden), s);
      const y = await p.evaluate(() => scrollY); s = await go(() => { const t = $1('.tr'); t.scrollLeft = t.clientWidth; }); ok('밀어서 이동해도 페이지는 제자리', s.i === 1 && await p.evaluate(() => scrollY) === y, s);
      s = await go(() => $1('[data-all="c1"]').click()); ok('10위까지 펼침', await p.evaluate(() => T('top').querySelectorAll('.sl[data-i="1"] .rk').length) === Math.min(10, DASH.core.find(c => c.id === 'c1').rows.length) && Math.abs(s.h - s.sh) <= 1, s);
      /* 데이터 터미널을 펼치면 탭 전체가 다시 그려진다 — 고른 모델과 펼침이 남아야 한다 */
      await p.evaluate(() => { T('rec').querySelector('[data-f]').click(); window.__o = document.querySelector('#ecTab xv-view'); document.querySelector('#ecTab .ep-o button').click(); }); await p.waitForTimeout(1200); s = await p.evaluate(() => st());
      const k = await p.evaluate(() => [document.querySelector('#ecTab xv-view') !== window.__o, document.querySelectorAll('xv-view').length, !!T('rec').querySelector('.fi'), T('top').querySelectorAll('.sl[data-i="1"] .rk').length]); ok('탭을 다시 그려도 모델·펼침이 남음', k[0] && k[1] === 2 && k[2] && k[3] === Math.min(10, DASH.core.find(c => c.id === 'c1').rows.length) && s.i === 1 && s.x === 1 && Math.abs(s.h - s.sh) <= 1, [k, s]);
      /* 팝업: 초점 가두기와 되돌리기 */
      await p.evaluate(() => { const e = $1('.sl[data-i="1"] .rk'); e.focus(); e.click(); }); ok('팝업이 열리면 닫기에 초점', await p.evaluate(() => { const a = T('pop').activeElement; return !!a && a.dataset.x === '1' && !T('pop').querySelector('#sh').hidden; })); await p.keyboard.press('Shift+Tab'); ok('탭 키가 팝업 밖으로 안 나감', await p.evaluate(() => !!T('pop').activeElement)); await p.keyboard.press('Escape'); ok('Esc로 닫고 누른 자리로 돌아감', await p.evaluate(() => T('pop').querySelector('#sh').hidden && !!T('top').activeElement && T('top').activeElement.classList.contains('rk')));
      ok('넘기기 화면 오류 없음', !p.er.length, p.er); await p.context().close(); },
    async 영어() {
      const p = await open({ en: 1, w: 344 }); await lib(p); await p.waitForTimeout(1200);
      const L = await p.evaluate(() => { const H = /[가-힣]/, bad = new Set(), D = __xv.data(), scan = (r, t) => { const w = document.createTreeWalker(r, 4); while (w.nextNode()) { const s = w.currentNode.nodeValue.trim(); if (H.test(s) && w.currentNode.parentNode.tagName !== 'STYLE') bad.add(t + ': ' + s.slice(0, 80)); } r.querySelectorAll('[aria-label]').forEach(e => H.test(e.getAttribute('aria-label')) && bad.add(t + ' aria: ' + e.getAttribute('aria-label'))); };
        const fake = (k, v) => { const e = document.createElement('button'); e.dataset[k] = v; $1('.cols').append(e); e.click(); e.remove(); scan(T('pop'), k + v); const x = T('pop').querySelector('#sh>div'); x.querySelectorAll('details').forEach(d => { d.open = true; }); if (x.scrollWidth > x.clientWidth + 1) bad.add('팝업 넘침 ' + k + v); };
        for (const c of D.C) { $1(`[data-all="${c.id}"]`).click(); $1(`[data-dx="${c.id}"]`).click(); fake('w', c.id); for (const r of c.rows) fake('t', c.id + ':' + r[0]); } for (const x of D.OB.good) fake('ob', 'g:' + x[0]); for (const x of D.OB.hot) fake('ob', 'h:' + x[0]); for (const k of Object.keys(D.T)) fake('s', k);
        for (const g of ['up', 'mid', 'down', 'na']) { $1(`[data-g="${g}"]`).click(); scan(T('top'), g); } T('rec').querySelector('[data-f]').click(); for (const a of [...T('rec').querySelectorAll('[data-a]')].map(e => e.dataset.a)) { T('rec').querySelector(`[data-a="${a}"]`).click(); scan(T('rec'), a); for (const g of [...T('rec').querySelectorAll('[data-gp]')].map(e => e.dataset.gp)) { T('rec').querySelector(`[data-gp="${g}"]`).click(); scan(T('rec'), g); } }
        __xv.close(); return [...bad]; });
      ok('영어 화면에 한글·팝업 넘침 없음(344px, 펼침·팝업 전부)', !L.length, [L.length, ...L.slice(0, 8)]); ok('영어 화면 넘침·오류 없음', await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth) && !p.er.length, p.er); await p.context().close(); },
    async 폭() { for (const w of [344, 884, 1280]) { const p = await open({ w, dark: w === 884 }); await lib(p); const r = await p.evaluate(() => { const B = e => e.getBoundingClientRect(), c = B($1('#c')), e = B($1('#e')), o = B($1('#o')), small = [...T('top').querySelectorAll('button')].filter(x => x.offsetParent && !x.closest('[inert]') && !x.closest('.dt') && B(x).height < 43.5).map(x => x.textContent.slice(0, 20)); return { over: document.documentElement.scrollWidth - innerWidth, two: Math.abs(c.top - e.top) < 2 && e.left > c.left, below: o.top >= c.bottom - 1, small, clip: [...T('top').querySelectorAll('.cols *')].filter(x => x.offsetParent && !x.closest('.tr') && B(x).right > innerWidth + 1).length }; });
      ok(`${w}px 넘침 없음, ${w >= 884 ? '두 열' : '세로 배치'}, 누르는 칸 44px`, r.over <= 0 && r.two === (w >= 884) && r.below && !r.small.length && !r.clip && !p.er.length, [r, p.er]); await p.context().close(); } },
    async 실패() { let p = await open({ block: /expert-view\.js/, old: 1 }); ok('새 파일을 못 받으면 예전 요약이 보임', await p.evaluate(() => !!document.querySelector('.oe-pro .ev-bar') && !document.querySelector('xv-view'))); await p.context().close(); p = await open({ block: /theme_rel\.json/, old: 1 }); ok('관련성 자료를 못 받아도 예전 요약이 보임', await p.evaluate(() => !!document.querySelector('.oe-pro .ev-bar'))); await p.context().close(); }
  };
  const L = Object.values(jobs); for (let i = 0; i < L.length; i += 3) await Promise.all(L.slice(i, i + 3).map(f => f()));
  await b.close(); console.log(bad ? `실패 ${bad}` : '모두 통과'); process.exit(bad ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
