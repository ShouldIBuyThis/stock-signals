/* 카드별 전체보기(full-ui.js) 회귀 시험 — 표시만 본다. 사용: (저장소 루트에서) node tools/test-full-ui.js [빠르게]
   외부 주소는 전부 끊고 저장소 파일만 쓴다. 종목은 그날 자료에서 고르므로 종목이 바뀌어도 시험이 깨지지 않는다. */
const http = require('http'), fs = require('fs'), path = require('path'), PW = require('playwright'), ROOT = path.join(__dirname, '..');
const TY = { html: 'text/html', js: 'text/javascript', json: 'application/json', css: 'text/css', svg: 'image/svg+xml' };
let bad = 0, n = 0;
const ok = (t, c, x = '') => { n++; if (!c) bad++; if (!c || process.env.V) console.log(c ? '통과' : '실패', t, x); };

(async () => {
  const srv = http.createServer((q, r) => {
    const f = path.join(ROOT, decodeURIComponent(q.url.split('?')[0]).replace(/\.\./g, ''));
    fs.readFile(f, (e, b) => { if (e) { r.writeHead(404); return r.end(); } r.writeHead(200, { 'content-type': TY[path.extname(f).slice(1)] || 'application/octet-stream' }); r.end(b); });
  });
  await new Promise(r => srv.listen(0, r));
  const base = `http://localhost:${srv.address().port}/index.html`, B = await PW[process.env.BROWSER || 'chromium'].launch();
  const open = async (w, o = {}) => {
    const c = await B.newContext({ viewport: { width: w, height: 844 }, colorScheme: o.dark ? 'dark' : 'light', hasTouch: w < 900 }), p = await c.newPage();
    /* 토·일에 새 주간 브리핑이 나오면 첫 화면 알림이 '봤음' 기록(ss-wr-seen)을 남긴다 — 전체보기와 무관한 저장값이라 이미 본 상태로 시작한다(알림은 test-weekly-ui가 본다) */
    await p.addInitScript(() => { try { localStorage.setItem('ss-wr-seen', 'wr-9999-12-31'); } catch (e) {} });
    p.er = []; p.full = 0; p.on('pageerror', e => { if (!/^ResizeObserver loop/.test(e.message)) p.er.push(e.message); });
    await p.route('**/*', async r => {
      const u = r.request().url(), m = u.match(/raw\.githubusercontent\.com\/[^/]+\/[^/]+\/main\/([^?]*)/);
      if (/full-ui\.js/.test(u)) { p.full++; if (o.fail && p.full === 1) return r.abort(); }
      if (m && fs.existsSync(path.join(ROOT, m[1]))) return r.fulfill({ path: path.join(ROOT, m[1]), headers: { 'access-control-allow-origin': '*' } });
      return u.startsWith('http://localhost') ? r.continue() : r.abort();
    });
    await p.goto(base + (o.en ? '?lang=en' : ''));
    await p.waitForFunction(() => typeof state !== 'undefined' && state.data && allStocks().length > 0 && document.querySelector('.mu-seg'), null, { timeout: 60000 });
    await p.waitForTimeout(o.en ? 4000 : 1200);
    if (o.dark) { await p.click('#themeBtn'); await p.waitForTimeout(200); if (await p.evaluate(() => document.documentElement.dataset.theme !== 'dark')) throw new Error('다크로 바뀌지 않음'); }   /* 사이트는 기기 설정이 아니라 달 단추로 다크를 켠다 */
    p.snap = () => p.evaluate(() => { const s = {}; for (const k in state) if (!/^(data|_)/.test(k)) try { s[k] = JSON.stringify(state[k]); } catch (e) {} return JSON.stringify([s, Object.keys(localStorage).sort().map(k => k + '=' + localStorage[k]), document.getElementById('q').value, location.href]); });
    p.see = q => p.evaluate(s => { const e = document.querySelector(s); if (!e) return null; for (let d = e.closest('details'); d; d = d.parentElement && d.parentElement.closest('details')) if (!d.open) d.open = true; e.scrollIntoView({ block: 'center' }); return Math.round(scrollY); }, q);
    p.show = async q => { await p.see(q); await p.waitForTimeout(120); await p.click(q); await p.waitForSelector('.fvw'); await p.waitForTimeout(60); };
    p.hide = async how => { if (how === 'esc') await p.keyboard.press('Escape'); else if (how === 'back') await p.evaluate(() => history.back()); else await p.click('[data-fvx=close]'); await p.waitForFunction(() => !document.querySelector('.fvw')); await p.waitForTimeout(120); };
    return p;
  };
  /* 화면에 나온 줄을 기존 함수의 결과와 하나씩 대조 */
  const audit = p => p.evaluate(() => {
    const out = [], all = allStocks().concat(hkStocks()), by = t => all.find(s => s.ticker === t);
    document.querySelectorAll('.fvw .fv-r').forEach(li => {
      const t = li.dataset.t, s = by(t), th = li.querySelector('.sb-thumb'), sig = li.querySelector('.fv-s'), it = s._hk ? [] : sbItemsFor(s, { main: true });
      const no = /오늘 신호 없음|실적 보류 중|No signal today|On hold/.test(sig.textContent), dot = sig.querySelector('.cx-d');
      if (!s._hk && (it.length > 0) === no) out.push(t + ' 신호 표시 다름');
      if (!s._hk && !!dot !== it.length > 0) out.push(t + ' 신호 점');
      if (!li.querySelector('.fv-p').textContent.includes(fmtPrice(s).replace(/<[^>]+>/g, ''))) out.push(t + ' 가격');
      if (li.querySelector('.fv-c1').innerHTML !== fmtChg(s.change_1d)) out.push(t + ' 등락률');
      if (!th) out.push(t + ' 봉 없음'); else {
        const d = document.createElement('div'); d.innerHTML = plainThumb(s); const a = d.querySelectorAll('svg rect'), b = th.querySelectorAll('svg rect');
        if (th.dataset.edutk !== t) out.push(t + ' 봉 종목 다름');
        if (!it.length && th.outerHTML !== d.firstElementChild.outerHTML) out.push(t + ' 봉 모양 다름');
        if (!it.length && th.dataset.edubig) out.push(t + ' 없는 신호가 붙음');
        if (b.length < 3 || b.length > 6) out.push(t + ' 봉 수 ' + b.length); void a;
      }
    });
    return out;
  });
  const list = p => p.evaluate(() => [...document.querySelectorAll('.fvw .fv-g')].map(g => ({ t: g.querySelector('h3') ? g.querySelector('h3').childNodes[0].textContent || g.querySelector('h3').innerText : '', r: [...g.querySelectorAll('.fv-r')].map(e => e.dataset.t) })));
  const fit = p => p.evaluate(() => { const f = document.querySelector('.fvw'), o = []; if (f.scrollWidth > f.clientWidth + 1) o.push('가로 ' + f.scrollWidth + '>' + f.clientWidth); if (document.documentElement.scrollWidth > innerWidth) o.push('본문 가로');
    f.querySelectorAll('.fv-r').forEach(li => { const q = s => li.querySelector(s).getBoundingClientRect(), nm = q('.fv-n b'), pr = q('.fv-p'), ch = q('.fv-c1'), sg = q('.fv-s'), bt = q('.fv-l>:last-child'), w = li.getBoundingClientRect(); if (sg.right > ch.left + 1 || pr.right > bt.left + 1 || bt.right > w.right + 8 || q('.fv-n').right > pr.left + 1) o.push(li.dataset.t); if (nm.height > 34) o.push(li.dataset.t + ' 두 줄'); }); return o.slice(0, 5); });

  /* ① 모든 카드의 단추 · 목록 대조 · 자리 */
  const cards = async (w, o) => {
    const tag = `${w}${o.dark ? ' 다크' : ''}${o.sb ? ' 절전' : ''}`, p = await open(w, o); if (o.sb) await p.evaluate(() => document.documentElement.setAttribute('data-sb', '1'));
    ok(tag + ' 누르기 전에는 전체보기 파일을 받지 않음', p.full === 0);
    const kinds = await p.evaluate(() => { document.querySelectorAll('details').forEach(d => { if (d.querySelector('.fv-b')) d.open = true; }); return [...new Set([...document.querySelectorAll('.fv-b')].map(b => b.dataset.fv + '|' + (b.dataset.fvv || '')))]; });
    for (const k of ['sig|', 'rest|', 'theme|us', 'theme|kr', 'sector|', 'multi|', 'overall|', 'rev|', 'pull|', 'vol|', 'pattern|', 'board|all']) ok(`${tag} 카드에 단추: ${k}`, kinds.includes(k), kinds.join(' '));
    const pos = await p.evaluate(() => [...document.querySelectorAll('.fv-b')].filter(b => b.offsetWidth).flatMap(b => { const r = b.getBoundingClientRect(), P = b.parentElement, W = P.getBoundingClientRect(), o = []; if (r.right > innerWidth - 6 || r.left < 6 || W.right - r.right > 40) o.push(b.dataset.fv + ' 오른쪽 끝 아님'); if (r.height < 24) o.push(b.dataset.fv + ' 낮음'); [...P.children].forEach(c => { const q = c.getBoundingClientRect(); if (c !== b && q.width && q.left < r.right - 1 && q.right > r.left + 1 && q.top < r.bottom - 1 && q.bottom > r.top + 1) o.push(b.dataset.fv + ' 겹침'); }); return o; }));
    ok(tag + ' 단추가 카드 오른쪽 위 · 겹침 없음', !pos.length, pos.join(' '));
    const tap = await p.evaluate(() => { const o = [], at = e => { const r = e.getBoundingClientRect(); return document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); };
      [...document.querySelectorAll('.fv-b')].filter(b => b.offsetWidth).forEach(b => { b.scrollIntoView({ block: 'center' }); if (at(b) !== b) { const h = at(b); if (!h || !h.closest('.ai-tip,#fabAi,[class*=fab],[id*=fab]')) o.push(b.dataset.fv + ' 못 누름'); }
        const y = b.getBoundingClientRect(); document.querySelectorAll('button,a,summary').forEach(e => { if (e === b || !e.offsetWidth) return; const r = e.getBoundingClientRect(); if (Math.abs(r.top - y.top) < 70 && at(e) === b) o.push(b.dataset.fv + '가 ' + (e.className || e.textContent).toString().slice(0, 12) + ' 가림'); }); });
      scrollTo(0, 0); return o; });
    ok(tag + ' 단추가 다른 누르는 곳을 가리지 않음', !tap.length, tap.slice(0, 6).join(' / '));
    const before = await p.snap(), hs = await p.evaluate(() => state.data.stocks ? JSON.stringify(state.data.stocks).length : 0);
    let i = 0;
    for (const k of kinds) {
      const [a, v] = k.split('|'), q = `.fv-b[data-fv="${a}"]${v ? `[data-fvv="${v}"]` : ''}`;
      if (!(await p.evaluate(s => !!document.querySelector(s), q))) continue;
      /* 카드가 지금 보여 주는 종목(순서 포함) */
      const shown = await p.evaluate(s => { const b = document.querySelector(s), c = b.closest('.widget,.sb-group,.mu-gc'); return c ? [...new Set([...c.querySelectorAll('[data-goto]')].map(e => e.dataset.goto))] : null; }, q);
      await p.show(q); const y = await p.evaluate(() => scrollY), L = await list(p), all = L.flatMap(g => g.r), uniq = new Set(all);
      const er = await audit(p); ok(`${tag} ${k} 봉·가격·신호가 기존 화면 값과 같음(${uniq.size}종목)`, uniq.size > 0 && !er.length, er.slice(0, 4).join(', '));
      const want = await p.evaluate(([a, v]) => { const V = visible().map(s => s.ticker), kr = t => /\.K[SQ]$/.test(t), hk = hkStocks().map(s => s.ticker);
        if (['multi', 'overall', 'rev', 'pull', 'vol', 'pattern', 'sector', 'sig'].includes(a)) return V; if (a === 'theme') return V.filter(t => (v === 'kr' ? kr(t) : v === 'us' ? !kr(t) : true)); if (a === 'hk') return hk; if (a === 'board' && v === 'all') return sbBoardList().map(s => s.ticker); return null; }, [a, v]);
      if (want) ok(`${tag} ${k} 해당 종목 전부`, want.length === uniq.size && want.every(t => uniq.has(t)), `${uniq.size}/${want.length} ${want.filter(t => !uniq.has(t)).slice(0, 4)}`);
      if (shown && shown.length && ['multi', 'overall', 'rev', 'pull', 'vol', 'pattern', 'gold', 'board'].includes(a) && v !== 'all') ok(`${tag} ${k} 카드에 보이던 종목이 같은 순서로 맨 앞`, shown.every((t, j) => (a === 'board' ? uniq.has(t) : all[j] === t)), `${shown} / ${all.slice(0, shown.length)}`);
      const f = await fit(p); ok(`${tag} ${k} 글자·봉이 안 잘리고 안 겹침`, !f.length, f.join(' '));
      await p.evaluate(() => { document.querySelector('.fvw').scrollTop = 900; });
      await p.hide(['x', 'esc', 'back'][i++ % 3]);
      ok(`${tag} ${k} 닫으면 그 자리`, Math.abs((await p.evaluate(() => scrollY)) - y) <= 1);
    }
    ok(tag + ' 필터·검색어·저장값·주소 그대로', before === (await p.snap())); ok(tag + ' 자료 그대로', hs === (await p.evaluate(() => (state.data.stocks ? JSON.stringify(state.data.stocks).length : 0))));
    ok(tag + ' 스크립트 오류 0', !p.er.length, p.er.join(' | ')); await p.context().close();
  };

  /* ② 검색으로 찾은 종목(오늘 신호 없음) → 그 카드의 전체보기 → 미니 차트 확대 → 돌아오기 */
  const search = async (w, o) => {
    const tag = `${w}${o.dark ? ' 다크' : ''} 검색`, p = await open(w, o);
    const s = await p.evaluate(() => { const L = visible().filter(x => !x._kr && !x._hk && !sbItemsFor(x, { main: true }).length && !x.earnings_hold && (x.name || '').length > 2); const x = L[Math.floor(L.length / 2)]; return { t: x.ticker, n: x.name, c: x.category }; });
    await p.fill('#q', s.n); await p.waitForTimeout(250); await p.click(`#qres [data-goto="${s.t}"]`); await p.waitForTimeout(1600);
    const card = `.stock[data-tk="${s.t}"]`; ok(`${tag} 카드로 이동 + 검색어 유지`, (await p.inputValue('#q')) === s.n && (await p.locator(card).count()) === 1);
    const th = await p.evaluate(q => { const c = document.querySelector(q), t = c.querySelector('.cx-s1.off .sb-thumb'), s = allStocks().find(x => x.ticker === c.dataset.tk), k = realMiniCandles(s, 5, 0); return { on: !!t, txt: c.querySelector('.cx-s1.off') ? c.querySelector('.cx-s1.off').innerText.trim() : '', same: (() => { const d = document.createElement('div'); d.innerHTML = plainThumb(s); return !!t && t.outerHTML === d.firstElementChild.outerHTML && k.length > 0; })() }; }, card);
    ok(`${tag} 신호 없는 카드에도 실제 봉 · 신호 이름 없음`, th.on && th.same && /신호 없음/.test(th.txt), JSON.stringify(th));
    /* 아이콘 자리: '보유' 왼쪽, 이름·기존 단추는 아이콘이 없을 때와 같은 자리 */
    const ic = await p.evaluate(() => { const o = [], B = e => e.getBoundingClientRect(), C = [...document.querySelectorAll('#main .stock:not(.hk-stock)')], read = c => ['.s-nm', '.own', '.cart', '.hide'].map(q => { const r = B(c.querySelector(q)), z = B(c); return [r.left - z.left, r.top - z.top, r.width, r.height].map(Math.round).join(); }).join('|');
      const A = C.map(read); C.forEach(c => { const b = c.querySelector('.fv-i'); if (!b) { o.push(c.dataset.tk + ' 없음'); return; } const r = B(b), w = B(c.querySelector('.own')), pr = B(c.querySelector('.s-price')); if (r.right > w.left - 4 || w.left - r.right > 24) o.push(c.dataset.tk + ' 보유 왼쪽 아님'); if (r.bottom > pr.top + 2) o.push(c.dataset.tk + ' 가격 줄 침범');
        [c.querySelector('.s-nm'), ...c.querySelectorAll('.cx-id2 > *')].forEach(e => { const q = B(e); if (q.width && q.left < r.right - 1 && q.right > r.left + 1 && q.top < r.bottom - 1 && q.bottom > r.top + 1) o.push(c.dataset.tk + ' 겹침'); }); });
      C.forEach(c => { const b = c.querySelector('.fv-i'); if (b) b.style.display = 'none'; }); C.forEach((c, i) => { if (read(c) !== A[i]) o.push(c.dataset.tk + ' 자리 이동'); }); C.forEach(c => { const b = c.querySelector('.fv-i'); if (b) b.style.display = ''; }); return { n: C.length, o }; });
    ok(`${tag} 종목 카드 ${ic.n}장: 전체보기 아이콘이 보유 왼쪽 · 이름과 기존 단추 자리 그대로`, ic.n > 20 && !ic.o.length, ic.n + ' ' + ic.o.slice(0, 6).join(' / '));
    const hit = await p.evaluate(q => { const c = document.querySelector(q), at = e => { const r = e.getBoundingClientRect(); return document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); }, b = c.querySelector('.fv-i'); return at(b).closest('.fv-i') === b && ['.own', '.cart', '.hide'].every(k => { const e = c.querySelector(k); return at(e).closest(k) === e; }) && b.getAttribute('aria-label') === '전체보기'; }, card);
    ok(`${tag} 아이콘과 기존 단추가 각각 눌림`, hit);
    await p.show(card + ' .fv-i'); const snap = await p.snap();
    const r = await p.evaluate(t => { const li = document.querySelector('.fvw .fv-r.on'), b = li && li.getBoundingClientRect(); return { t: li && li.dataset.t, see: b && b.top > 60 && b.bottom < innerHeight, n: document.querySelectorAll('.fvw .fv-r').length, v: sortedByState(decorateMultiFlags(visible())).map(s => s.ticker).join(), l: [...document.querySelectorAll('.fvw .fv-r')].map(e => e.dataset.t).join(), k: document.querySelector('.fvw .fv-r.on .fv-k') && document.querySelector('.fvw .fv-r.on .fv-k').textContent, rk: state._ranks.overall[t] }; }, s.t);
    ok(`${tag} 지금 목록 전체가 같은 순서 · 그 종목이 보임 · 순번 그대로`, r.t === s.t && r.see && r.l.startsWith(r.v) && +r.k === r.rk, JSON.stringify({ ...r, v: 0, l: 0 }));
    /* 미니 차트 → 기존 확대 창 */
    await p.click('.fvw .fv-r.on .sb-thumb'); await p.waitForFunction(() => modal.classList.contains('on'));
    const m = await p.evaluate(t => { const h = document.getElementById('modal').innerHTML, x = document.getElementById('modal').innerText, z = [getComputedStyle(document.querySelector('.fvw')).zIndex, getComputedStyle(modal).zIndex]; return { t: x.includes(t), bb: /볼린저/.test(x), no: /오늘 발생한 신호는 없어요/.test(x), sd: /신호일/.test(x), pat: /이런 모양|교육|패턴 설명/.test(x), svg: document.querySelectorAll('#modal svg').length, z: +z[1] > +z[0], h: h.length, over: document.getElementById('modal').scrollWidth <= innerWidth }; }, s.t);
    const mk = await p.evaluate(() => { const T = [...document.querySelectorAll('#modal svg text')].find(e => /마지막 거래일|신호일/.test(e.textContent)); if (!T) return null; const n = c => { const a = c.match(/[\d.]+/g).map(Number).slice(0, 3).map(v => (v /= 255) <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4); return .2126 * a[0] + .7152 * a[1] + .0722 * a[2]; }; let b = T, bg = ''; while (b && b.nodeType === 1) { bg = getComputedStyle(b).backgroundColor; if (bg && !/, 0\)|transparent/.test(bg)) break; b = b.parentElement; } const x = n(getComputedStyle(T).fill), y = n(bg); return +((Math.max(x, y) + .05) / (Math.min(x, y) + .05)).toFixed(1); });
    ok(tag + ' 확대 차트의 날짜 표시가 배경에서 또렷함', mk >= 4.5, '대비 ' + mk);
    ok(`${tag} 기존 확대 창(큰 봉 + 볼린저 차트) · 신호 이름 없음`, m.t && m.bb && m.no && !m.sd && !m.pat && m.svg >= 2 && m.z && m.over, JSON.stringify(m));
    await p.evaluate(() => history.back()); await p.waitForTimeout(150); ok(`${tag} 뒤로 가기는 확대 창만 닫음`, await p.evaluate(() => !modal.classList.contains('on') && FVX.isOpen()));
    await p.click('.fvw .fv-r.on .sb-thumb'); await p.keyboard.press('Escape'); await p.waitForTimeout(80); ok(`${tag} Esc도 확대 창부터`, await p.evaluate(() => !modal.classList.contains('on') && FVX.isOpen()));
    /* 신호 있는 종목의 봉은 신호가 붙은 그대로 */
    const g = await p.evaluate(() => { const e = [...document.querySelectorAll('.fvw .sb-thumb')].find(b => b.dataset.edubig); if (!e) return null; e.click(); const x = document.getElementById('modal').innerText, o = { bb: /볼린저/.test(x), no: /오늘 발생한 신호는 없어요/.test(x), nm: x.includes(e.dataset.edubig) }; closeModal(); return o; });
    if (g) ok(`${tag} 신호 있는 종목은 기존 확대 창 그대로`, g.bb && !g.no && g.nm, JSON.stringify(g));
    /* 줄을 누르면 기존 종목 카드 */
    await p.click('.fvw .fv-r.on .fv-m'); const c = await p.evaluate(t => { const s = document.querySelector('.fvw .fv-r.on .fv-c .stock'); return { on: !!s && s.dataset.tk === t, dup: [...document.querySelectorAll('[id]')].map(e => e.id).filter((x, i, a) => a.indexOf(x) !== i && x), btn: !!document.querySelector('.fvw .stock [data-fv]') }; }, s.t);
    ok(`${tag} 누르면 기존 종목 카드가 펼쳐짐`, c.on && !c.btn && !c.dup.length, JSON.stringify(c));
    const f = await fit(p); ok(`${tag} 펼친 뒤에도 안 잘림`, !f.length, f.join(' '));
    await p.click('[data-fvtab="1"]'); const th2 = await p.evaluate(c => ({ l: [...document.querySelectorAll('.fvw .fv-r')].map(e => e.dataset.t).sort().join(), v: visible().filter(s => (s.category || '기타') === c).map(s => s.ticker).sort().join() }), s.c); ok(`${tag} 같은 테마 전부`, th2.l === th2.v, th2.l);
    await p.click('[data-fvtab="0"]'); if (await p.locator('.fv-q').count()) { await p.fill('.fv-q', s.n); const q = await p.evaluate(() => [...document.querySelectorAll('.fvw .fv-r')].filter(e => !e.hidden).map(e => e.dataset.t)); ok(`${tag} 목록 안에서 찾기`, q.includes(s.t) && q.length < 20, q.join()); }
    ok(`${tag} 여는 동안에도 바깥 상태 그대로`, snap === (await p.snap()));
    await p.hide('back'); const e = await p.evaluate(t => { const b = document.querySelector(`.stock[data-tk="${t}"]`).getBoundingClientRect(); return { q: document.getElementById('q').value, tab: state.tab, see: b.bottom > 0 && b.top < innerHeight, foc: document.activeElement.className }; }, s.t);
    ok(`${tag} 나오면 검색어·카드 자리 그대로`, e.q === s.n && e.tab === 'all' && e.see && /fv-i/.test(e.foc), JSON.stringify(e));
    ok(tag + ' 스크립트 오류 0', !p.er.length, p.er.join(' | ')); await p.context().close();
  };

  /* ③ 전체순위의 정렬·시장·보유만 조합 + 관심 담기 뒤 상태 */
  const filters = async () => {
    const p = await open(390); await p.evaluate(() => { state.tab = 'all'; render(); });
    for (const vw of ['compact', 'cards']) for (const so of ['signal', 'overall', 'reversal', 'trend', 'volume', 'category', 'hold']) {
      const has = await p.evaluate(([s, v]) => { state.view = v; state.sort = s; render(); return document.querySelectorAll('[data-fv=list],[data-fv=cat],[data-fv=hold]').length; }, [so, vw]);
      if (!has) { ok(`정렬 ${so} 단추`, so === 'hold' && !(await p.evaluate(() => earningsHoldStocks().length))); continue; }
      const q = await p.evaluate(() => { const b = document.querySelector('[data-fv=list],[data-fv=cat],[data-fv=hold]'); return `.fv-b[data-fv="${b.dataset.fv}"]`; });
      await p.show(q); const L = (await list(p)).flatMap(g => g.r), er = await audit(p);
      const W = await p.evaluate(s => ({ cards: [...document.querySelectorAll(state.view === 'compact' ? '#main .crow2' : '#main .stock')].map(e => e.dataset.tk || e.dataset.goto), all: visible().length, s: s }), so);
      ok(`${vw} 정렬 ${so}: 화면 카드가 같은 순서로 들어 있음`, W.cards.length > 0 && (/category/.test(so) ? L.length > 0 : W.cards.filter(t => L.includes(t)).length === W.cards.length && W.cards.every((t, i) => i === 0 || L.indexOf(t) > L.indexOf(W.cards[i - 1]))), `${W.cards.length}/${L.length}`);
      ok(`${vw} 정렬 ${so}: 실제 값`, !er.length, er.slice(0, 3).join(', ')); await p.hide('esc');
    }
    if (await p.evaluate(() => hkStocks().length)) { await p.evaluate(() => { state.market = 'hk'; render(); }); await p.show('.fv-b[data-fv=hk]'); const L = (await list(p)).flatMap(g => g.r), er = await audit(p), W = await p.evaluate(() => hkOrdered(hkStocks()).map(s => s.ticker)); ok('홍콩: 전부 같은 순서 · 실제 값', L.join() === W.join() && !er.length, L + ' ' + er.slice(0, 3)); await p.click('.fvw .fv-m'); ok('홍콩: 기존 카드가 펼쳐짐', await p.evaluate(() => !!document.querySelector('.fvw .hk-stock') && !document.querySelector('.fvw .hk-stock').id)); await p.hide('x'); }
    await p.evaluate(() => { state.market = 'kr'; state.sort = 'overall'; state.view = 'compact'; render(); }); await p.show('.fv-b[data-fv=list]'); ok('국장만 고른 상태에서는 국장 종목만', (await list(p)).flatMap(g => g.r).every(t => /\.K[SQ]$/.test(t))); await p.hide('x'); ok('국장 선택 유지', await p.evaluate(() => state.market === 'kr' && state.sort === 'overall'));
    ok('필터 스크립트 오류 0', !p.er.length, p.er.join(' | ')); await p.context().close();
  };

  /* ④ 영어 화면 · 받기 실패 */
  const misc = async () => {
    const p = await open(390, { en: true });
    for (const q of ['.fv-b[data-fv=sig]', '.fv-b[data-fv=multi]', '.fv-b[data-fv=board][data-fvv=all]']) {
      await p.show(q); await p.waitForTimeout(500);
      const k = await p.evaluate(() => { const nm = new Set(allStocks().concat(hkStocks()).map(s => s.name)); const o = []; const w = document.createTreeWalker(document.querySelector('.fvw'), 4); while (w.nextNode()) { const t = w.currentNode.data.trim(); if (/[가-힣]/.test(t) && !w.currentNode.parentElement.closest('.fv-n')) o.push(t); } return [...new Set(o)].slice(0, 8); });
      ok(`영어 ${q} 한글 0`, !k.length, k.join(' / ')); await p.hide('esc');
    }
    await p.see('.fv-b[data-fv=multi]'); await p.evaluate(() => { const b = document.querySelector('.fv-b[data-fv=multi]'); FVX.open(b); FVX.close(); FVX.open(b); }); await p.waitForTimeout(300); const again = await p.evaluate(() => FVX.isOpen() && document.querySelectorAll('.fvw').length === 1); await p.evaluate(() => history.back()); await p.waitForTimeout(300);
    ok('닫자마자 다시 열어도 뒤로 가기 한 번에 화면만 닫힘', again && (await p.evaluate(() => !FVX.isOpen() && !document.querySelector('.fvw') && typeof state !== 'undefined')));
    ok('영어 스크립트 오류 0', !p.er.length, p.er.join(' | ')); await p.context().close();
    const f = await open(390, { fail: true }); await f.see('.fv-b[data-fv=multi]'); await f.click('.fv-b[data-fv=multi]'); await f.waitForTimeout(600);
    ok('받기 실패: 안내하고 화면은 그대로', await f.evaluate(() => !document.querySelector('.fvw') && /전체보기를 불러오지 못했어요/.test(document.body.innerText)));
    await f.click('.fv-b[data-fv=multi]'); await f.waitForSelector('.fvw', { timeout: 5000 }).catch(() => {}); ok('다시 누르면 열림', await f.evaluate(() => !!document.querySelector('.fvw'))); await f.context().close();
  };
  const quick = process.argv.includes('빠르게');
  await Promise.all([cards(390, {}), search(390, {}), filters(), misc()]);
  if (!quick) { await Promise.all([cards(344, { dark: true }), cards(884, {}), search(344, {}), cards(884, { dark: true }), search(884, { dark: true })]); await Promise.all([cards(1280, { dark: true }), search(1280, {}), cards(390, { sb: true })]); }
  console.log(`${process.env.BROWSER || 'chromium'}: ${n}가지 확인 · 실패 ${bad}`); await B.close(); srv.close(); process.exit(bad ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
