// 세계 긴장도 ⓘ 팝업 시험 — 실제 index.html에서 누른다. 외부 요청은 모두 막고 자료만 로컬 파일로 준다.
// 사용: node tools/test-tension-ui.js        (BROWSER=webkit 이면 사파리 계열)
const pw = require('playwright'), http = require('http'), fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '..'), BR = process.env.BROWSER || 'chromium', F = 'backtest/tension_cases.json';
const REAL = JSON.parse(fs.readFileSync(path.join(ROOT, F), 'utf8')), BAN = JSON.parse(fs.readFileSync(ROOT + '/backtest/market_banner.json', 'utf8'));
let bad = 0, cnt = 0; const ok = (n, c, x = '') => { cnt++; if (!c) bad++; console.log(c ? '통과' : '실패', n, c ? '' : x); };
const round1 = v => (v > 0 ? '+' : v < 0 ? '−' : '') + Math.abs(v).toFixed(1) + '%';
(async () => {
  const srv = http.createServer((q, r) => { const f = path.join(ROOT, decodeURIComponent(q.url.split('?')[0])); fs.readFile(f, (e, b) => { r.writeHead(e ? 404 : 200, { 'content-type': /\.js$/.test(f) ? 'text/javascript' : /\.json$/.test(f) ? 'application/json' : /\.css$/.test(f) ? 'text/css' : /\.html$/.test(f) ? 'text/html; charset=utf-8' : 'application/octet-stream' }); r.end(e ? '' : b); }); });
  await new Promise(k => srv.listen(0, k)); const base = `http://localhost:${srv.address().port}/index.html`, b = await pw[BR].launch();
  // raw: main 자료(200 정상 · 그 밖은 실패), local: 배포본, st: 실패를 나중에 되돌릴 때 쓰는 상태
  const open = async ({ raw = 200, local = 200, q = '', w = 390, h = 844, dark = false, banner = BAN, data = REAL, raw2 = null } = {}) => {
    const st = { raw, local, asked: [] }, c = await b.newContext({ viewport: { width: w, height: h }, hasTouch: w < 800, locale: 'ko-KR' }), p = await c.newPage(); p.er = []; p.st = st; p.on('pageerror', e => p.er.push(e.message));
    if (dark) await p.addInitScript(() => localStorage.setItem('ss-theme', 'dark'));
    await p.route('**/*', async r => {
      const u = r.request().url(), here = u.startsWith('http://localhost');
      if (u.includes(F)) { st.asked.push(here ? 'local' : 'raw'); const k = here ? st.local : st.raw; return k === 200 ? r.fulfill({ json: data, headers: { 'access-control-allow-origin': '*' } }) : r.fulfill({ status: k, body: '', headers: { 'access-control-allow-origin': '*' } }); }
      if (/market_banner\.json/.test(u)) return r.fulfill({ json: banner, headers: { 'access-control-allow-origin': '*' } });
      return here ? r.continue() : r.abort();
    });
    await p.goto(base + q); await p.waitForSelector('#nb .tnsn-i', { timeout: 30000 }); return p;
  };
  const pop = async p => { await p.click('#nb .tnsn-i'); await p.waitForSelector('.tnsn-e', { timeout: 20000 }); }, T = (p, s) => p.locator(s).first().innerText(), J = [];
  let act = 0; const wq = [], Q = f => new Promise((res, rej) => { const go = () => { act++; f().then(res, rej).finally(() => { act--; if (wq.length) wq.shift()(); }); }; act < 4 ? go() : wq.push(go); });

  J.push(Q(async () => { const p = await open(); ok('누르기 전에는 자료를 받지 않음', !p.st.asked.length && !await p.evaluate(() => !!window.tensionOpen), p.st.asked.join());
    const tabs = await p.evaluate(() => [...document.querySelectorAll('.nb-tabs [data-t]')].map(x => x.textContent.trim())); ok('기존 배너 탭 두 개 그대로', tabs.length === 2 && /세계 긴장도/.test(tabs[0]) && /미국 증시/.test(tabs[1]), tabs.join());
    const on = await p.evaluate(() => document.querySelector('.nb-tabs [aria-selected="true"],.nb-tabs .on')?.textContent); await pop(p);
    ok('ⓘ는 배너 탭을 바꾸지 않음', on === await p.evaluate(() => document.querySelector('.nb-tabs [aria-selected="true"],.nb-tabs .on')?.textContent));
    ok('지금 값은 첫 화면 자료와 같음', (await T(p, '.tnsn-n b')) === String(BAN.gpr.p), await T(p, '.tnsn-n'));
    const L = await p.evaluate(() => [...document.querySelectorAll('.tnsn-e')].map(e => e.innerText.replace(/\s+/g, ' '))); ok('사건 8건 먼저', L.length === 8, L.length);
    ok('최근 사건이 맨 위(쿠바)', /쿠바/.test(L[0]) && /그때 기록/.test(L[0]), L[0]); ok('나머지는 모두 다시 계산 표시', L.slice(1).every(t => /다시 계산/.test(t)), L.slice(1).find(t => !/다시 계산/.test(t)));
    await p.click('[data-tna]'); ok('더 보기 → 전부', await p.locator('.tnsn-e').count() === REAL.events.length);
    const all = await p.evaluate(() => [...document.querySelectorAll('.tnsn-e')].map(e => e.innerText.replace(/\s+/g, ' '))), ev = REAL.events.slice().reverse();
    ok('목록 숫자가 자료와 같음', ev.every((x, i) => { const v = typeof x.m.sp.r[2] === 'number' ? x.m.sp.r[2] : x.m.sp.path.at(-1); const s = REAL.site.filter(a => a.saved < x.day).at(-1), g = s && (new Date(x.day) - new Date(s.d)) / 864e5 < 40 ? s.p : (x.vin || x.re).p; return all[i].includes(round1(+v.toFixed(1))) && all[i].includes(' ' + g + ' '); }), all.map((t, i) => t + ' / ' + ev[i].m.sp.r[2]).join('\n'));
    ok('화면 오류 없음', !p.er.length, p.er.join()); }));
  J.push(Q(async () => { const p = await open(); await pop(p); await p.click('[data-tno="cuba"]'); const t = (await T(p, '.tnsn-e.on, .tnsn-d')).replace(/\s+/g, ' ');
    const D = await T(p, '.tnsn-d'); ok('자료 공개일·사이트 저장일을 나눠 표시', /자료 공개일/.test(D) && /사이트 저장일/.test(D) && /2026\.12\.21/.test(D) && /2026\.12\.22/.test(D), t);
    const c = REAL.events.find(x => x.k === 'cuba'), s = REAL.site.filter(a => a.saved < c.day).at(-1); ok('쿠바 직전 저장 기록 84', s.p === 84 && /84은 처음 공개된 잠정치/.test(D) && D.includes(`${c.re_same ? c.re_same.p : c.re.p}이에요`), D.slice(0, 200));
    ok('지나지 않은 기간은 비움', /아직 지나지 않은 기간은 비워 뒀어요/.test(D) === c.m.sp.r.some(v => v === null)); ok('시장 네 칸', await p.locator('.tnsn-m > div').count() === 4);
    const y0 = (await p.locator('[data-tno="iranwar"]').boundingBox()).y; await p.locator('[data-tno="iranwar"]').scrollIntoViewIfNeeded(); await p.click('[data-tno="iranwar"]'); ok('하나만 펼침', await p.locator('.tnsn-d').count() === 1); const y1 = (await p.locator('[data-tno="iranwar"]').boundingBox()).y; ok('누른 줄이 화면 안에 남음', y1 > 0 && y1 < 844, y0 + '→' + y1);
    ok('기록이 없던 사건은 그렇게 적음', /그때 저장해 둔 기록이 없어/.test(await T(p, '.tnsn-d'))); await p.click('[data-tno="iranwar"]'); ok('다시 누르면 접힘', await p.locator('.tnsn-d').count() === 0); ok('화면 오류 없음(펼침)', !p.er.length, p.er.join()); }));
  J.push(Q(async () => { const p = await open(); await pop(p); await p.click('[data-tnv="q"]'); const L = await p.evaluate(() => [...document.querySelectorAll('.tnsn-e')].map(e => e.innerText.replace(/\s+/g, ' '))); ok('별일 없던 때 네 번', L.length === REAL.quiet.length && L.every((t, i) => t.includes(round1(+REAL.quiet[i].m.sp.r[3].toFixed(1)))), L.join('\n'));
    await p.click('.tnsn-al summary'); const A = await T(p, '.tnsn-al'); ok('25번 전체 비교와 한계 문구', A.includes(`${REAL.ep.length}번을 모두 세면`) && A.includes(`${Math.round(REAL.rate.up60)}%`) && A.includes(`${Math.round(REAL.base.up60)}%`) && /참고만 하세요/.test(A), A);
    const B = await T(p, '.tnsn-b'); ok('예측이 아니라는 안내와 출처', /미리 알 수 없었어요/.test(B) && /Caldara/.test(B)); ok('개발자 말·과장 없음', !/백테스트|표본|OR |undefined|NaN|null|적중|예언/.test(B), (B.match(/백테스트|표본|undefined|NaN|null|적중|예언/) || []).join());
    await p.click('[data-tnv="q"]'); await p.locator('.tnsn-e button').first().click(); ok('별일 없던 때도 펼침', await p.locator('.tnsn-d').count() === 1); }));
  J.push(Q(async () => { const p = await open(); await pop(p); ok('뒤 화면은 움직이지 않음', await p.evaluate(() => getComputedStyle(document.documentElement).overflow === 'hidden')); await p.keyboard.press('Escape'); ok('Esc로 닫힘', await p.locator('.tnsn-w').count() === 0); ok('누르던 ⓘ로 초점이 돌아감', await p.evaluate(() => document.activeElement?.classList.contains('tnsn-i')));
    ok('닫으면 다시 스크롤', await p.evaluate(() => getComputedStyle(document.documentElement).overflow !== 'hidden')); await pop(p); await p.click('.tnsn-x'); ok('✕로 닫힘', await p.locator('.tnsn-w').count() === 0); await pop(p); await p.mouse.click(195, 8); ok('바깥을 누르면 닫힘', await p.locator('.tnsn-w').count() === 0); ok('자료는 한 번만 받음', p.st.asked.length === 1, p.st.asked.join()); }));
  J.push(Q(async () => { const p = await open({ banner: { ...BAN, gpr: { p: 57, date: '2026-12-28' } } }); await pop(p); ok('첫 화면 값이 그대로 넘어감(자료 파일 값이 아님)', (await T(p, '.tnsn-n b')) === '57' && /지금 57/.test(await p.evaluate(() => document.querySelector('.tnsn-sc').textContent)), await T(p, '.tnsn-n')); }));
  J.push(Q(async () => { const p = await open({ raw: 500 }); await pop(p); ok('main 자료 실패 → 배포본', p.st.asked.join() === 'raw,local', p.st.asked.join()); }));
  J.push(Q(async () => { const p = await open({ raw: 500, local: 404 }); await p.click('#nb .tnsn-i'); await p.waitForSelector('[data-tnr]', { timeout: 20000 }); ok('둘 다 실패하면 알림과 다시 시도', /불러오지 못했어요/.test(await T(p, '.tnsn-b'))); p.st.local = 200; await p.click('[data-tnr]'); await p.waitForSelector('.tnsn-e', { timeout: 20000 }); ok('다시 시도하면 나옴', true); }));
  J.push(Q(async () => { const p = await open({ data: { events: [] }, local: 404 }); await p.click('#nb .tnsn-i'); await p.waitForSelector('[data-tnr]', { timeout: 20000 }); ok('모양이 다른 자료는 쓰지 않음', true); }));
  J.push(Q(async () => { const p = await open(); await p.click('#tabs [data-tab="econ"]'); await p.waitForSelector('.oe-health .tnsn-i', { timeout: 30000 }); const v = await p.evaluate(() => document.querySelector('.oe-health .tnsn-i').dataset.tn); await p.click('.oe-health .tnsn-i'); await p.waitForSelector('.tnsn-e', { timeout: 20000 }); ok('옵션·경제에서도 열리고 같은 값', (await T(p, '.tnsn-n b')) === v && v === String(BAN.gpr.p), v); ok('화면 오류 없음(옵션·경제)', !p.er.length, p.er.join()); }));
  J.push(Q(async () => { const p = await open({ q: '?lang=en' }); await p.waitForFunction(() => window.__LANG === 'en' && !/[가-힣]/.test(document.querySelector('#nb .tnsn-i').getAttribute('aria-label') || ''), null, { timeout: 15000 }).catch(() => {}); await pop(p); await p.click('[data-tno="cuba"]'); await p.click('[data-tna]'); let t = await T(p, '.tnsn'); await p.click('[data-tnv="q"]'); t += await T(p, '.tnsn'); ok('영어판에 한글 없음', !/[가-힣]/.test(t), (t.match(/[^\n]*[가-힣][^\n]*/g) || []).slice(0, 5).join(' | ')); }));
  for (const [w, h, dark] of [[344, 882, false], [390, 844, true], [884, 1104, false], [1280, 800, true]]) J.push(Q(async () => { const p = await open({ w, h, dark }); await pop(p);
    const M = async () => p.evaluate(() => { const b = document.querySelector('.tnsn-b'), r = b.getBoundingClientRect(), out = [...b.querySelectorAll('*')].filter(e => !e.closest('svg') && e.offsetWidth && (e.getBoundingClientRect().right > r.right + 1 || e.getBoundingClientRect().left < r.left - 1)).length; const sm = [...b.querySelectorAll('button')].filter(e => e.offsetHeight < 40).length; const f = Math.min(...[...b.querySelectorAll('*')].filter(e => !e.closest('svg') && [...e.childNodes].some(c => c.nodeType === 3 && c.textContent.trim())).map(e => parseFloat(getComputedStyle(e).fontSize))); return { over: document.documentElement.scrollWidth - innerWidth, inn: b.scrollWidth - b.clientWidth, out, sm, f }; });
    for (const k of ['', 'cuba', 'war12']) { if (k) await p.click(`[data-tno="${k}"]`); const m = await M(); ok(`${w}px${dark ? ' 다크' : ''} ${k || '처음'} 넘침·작은 글씨·작은 단추 없음`, m.over <= 0 && m.inn <= 0 && !m.out && !m.sm && m.f >= 11.5, JSON.stringify(m)); }
    if (dark) ok(`${w}px 다크 글자와 바탕 구분`, await p.evaluate(() => { const L = c => { const [r, g, b] = c.match(/[\d.]+/g).map(Number).map(v => (v /= 255) <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4); return .2126 * r + .7152 * g + .0722 * b; }, a = L(getComputedStyle(document.querySelector('.tnsn-nt,.tnsn-f p')).color), z = L(getComputedStyle(document.querySelector('.tnsn')).backgroundColor); return (Math.max(a, z) + .05) / (Math.min(a, z) + .05) >= 4.5; })); }));
  J.push(Q(async () => { const p = await open({ w: 344, h: 882 }); await pop(p); await p.click('[data-tno="cuba"]'); const g = () => p.evaluate(() => [...document.querySelectorAll('.tnsn-sc,.tnsn-g')].map(s => +(s.getBoundingClientRect().width / s.viewBox.baseVal.width).toFixed(2))); const a = await g();
    await p.setViewportSize({ width: 884, height: 1104 }); await p.waitForFunction(() => { const s = [...document.querySelectorAll('.tnsn-sc,.tnsn-g')]; return s.length === 6 && s.every(e => Math.abs(e.getBoundingClientRect().width / e.viewBox.baseVal.width - 1) <= .02); }, null, { timeout: 8000 }).catch(() => {}); const c = await g(); ok('접었다 펴도 그래프 글자 크기 그대로', a.length === 6 && c.length === 6 && [...a, ...c].every(v => Math.abs(v - 1) <= .02), JSON.stringify([a, c])); ok('펴도 열어 둔 사건 그대로', await p.locator('.tnsn-d').count() === 1); }));
  const R = await Promise.allSettled(J); for (const r of R) if (r.status === 'rejected') ok('시험이 끝까지 돌지 못함', false, String(r.reason).slice(0, 400));
  await b.close(); srv.close(); console.log(`${BR} · ${cnt - bad}/${cnt} 통과`); process.exit(bad ? 1 : 0);
})();
