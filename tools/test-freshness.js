/* 자료 기준일·미갱신 표시 시험 — 사용: [BROWSER=webkit] node tools/test-freshness.js   시각을 고정하고 요약 파일(econ_dash.json)의 날짜만 바꿔 본다. 외부 주소는 전부 끊는다.
   ① 픽이 없을 때 '기준 미충족'과 '자료 갱신 대기'를 나누는지(금요일이 휴장이라 목요일이 마지막인 주 포함) ② 지표마다 실제 날짜가 붙고 늦은 것만 '미갱신'인지
   ③ 오래 열어 둔 화면으로 돌아오면 새 자료로 바뀌는지 ④ 영어·작은 화면에서 넘침이 없는지 */
const http = require('http'), fs = require('fs'), path = require('path'), PW = require('playwright'), ROOT = path.join(__dirname, '..');
const DASH = JSON.parse(fs.readFileSync(path.join(ROOT, 'backtest/econ_dash.json'), 'utf8')), TY = { html: 'text/html', js: 'text/javascript', json: 'application/json', css: 'text/css' };
let bad = 0; const ok = (n, c, x = '') => { if (!c) bad++; console.log(c ? '통과' : '실패', n, c ? '' : String(x).slice(0, 500)); };
/* 자료 날짜를 정한 요약 파일 — 날짜와 선정 여부 말고는 실제 파일 그대로 */
const mk = (ai, day, geo = '2026-12-28', gen = 'a') => { const d = JSON.parse(JSON.stringify(DASH)), m = d.market, c = d.core.find(x => x.id === 'c3'); d.generated_utc = gen; c.asof = ai; c.abstain = true; c.picks = 0; (c.rows || []).forEach(r => { r.pick = false; });
  m.regime.date = m.opt.session = m.liq.asof = m.econ.updated = day; if (m.opt.flow) m.opt.flow.asof = day; if (m.opt.vol) m.opt.vol.asof = day; m.geo.last = geo; m.econ.obs = ['2026-09', '2026-11']; m.liq.obs = { walcl: '2026-12-23', tga: '2026-12-29', onrrp: '2026-12-31' }; (m.updates || []).forEach(u => { u.d = /순위/.test(u.k) ? ai : day; }); return d; };
(async () => {
  const srv = http.createServer((q, r) => fs.readFile(path.join(ROOT, decodeURIComponent(q.url.split('?')[0]).replace(/\.\./g, '')), (e, b) => { r.writeHead(e ? 404 : 200, { 'content-type': TY[q.url.split('?')[0].split('.').pop()] || 'application/octet-stream' }); r.end(b); }));
  await new Promise(r => srv.listen(0, r)); const base = `http://localhost:${srv.address().port}/index.html`, b = await PW[process.env.BROWSER || 'chromium'].launch();
  const open = async (at, d, o = {}) => {
    const c = await b.newContext({ viewport: { width: o.w || 390, height: 900 } }), p = await c.newPage(); p.er = []; p.d = d; p.on('pageerror', e => { if (!/^ResizeObserver loop/.test(e.message)) p.er.push(e.message); });
    await p.route('**/*', r => { const u = r.request().url(), m = u.match(/raw\.githubusercontent\.com\/[^/]+\/[^/]+\/main\/([^?]*)/); if (/econ_dash\.json/.test(u)) return r.fulfill({ json: p.d, headers: { 'access-control-allow-origin': '*' } });
      if (m && fs.existsSync(path.join(ROOT, m[1]))) return r.fulfill({ path: path.join(ROOT, m[1]), headers: { 'access-control-allow-origin': '*' } }); return u.startsWith('http://localhost') ? r.continue() : r.abort(); });
    await p.addInitScript(() => localStorage.setItem('id_mode', 'beginner')); await p.clock.install({ time: new Date(at) }); await p.goto(base + (o.en ? '?lang=en' : '')); await p.waitForFunction(() => typeof state !== 'undefined' && state.data && window.BB && document.querySelector('.mu-mkt'), null, { timeout: 60000 });
    await p.evaluate(() => document.querySelector('.mu-mkt').scrollIntoView()); await p.waitForFunction(() => document.querySelector('.mu-m3'), null, { timeout: 20000 }); if (o.en) await p.waitForTimeout(1500); return p;
  };
  const tx = (p, q) => p.evaluate(q => [...document.querySelectorAll(q)].map(n => n.innerText.replace(/\s+/g, ' ').trim()).join(' ¦ '), q), wide = p => p.evaluate(() => document.documentElement.scrollWidth - innerWidth);
  /* ① 두 상태 — 시각은 UTC로 적는다(뉴욕 겨울 = UTC−5) */
  const R = [['목요일이 마지막인 주 · 장 마감 뒤 아직 계산 전', '2026-12-31T23:00:00Z', '2026-12-24', 1, '12.31'], ['그 주 계산이 끝난 뒤', '2026-12-31T23:00:00Z', '2026-12-31', 0], ['휴장인 금요일', '2027-01-01T17:00:00Z', '2026-12-24', 1, '12.31'],
    ['목요일 장중에는 지난주가 최신', '2026-12-31T16:00:00Z', '2026-12-24', 0], ['다음 주 수요일에도 지난주가 최신', '2027-01-06T23:30:00Z', '2026-12-31', 0], ['보통 주 금요일 마감 뒤', '2027-01-08T22:00:00Z', '2026-12-31', 1, '1.8'], ['한 주를 통째로 놓침', '2027-01-12T15:00:00Z', '2026-12-31', 1, '1.8']];
  const p = await open(R[0][1], mk(R[0][2], '2026-12-31'));
  for (const [n, at, asof, late, due] of R) { await p.clock.setFixedTime(new Date(at)); const r = await p.evaluate(a => [BB.ai({ asof: a }), BB.late(a, 'week')], asof); ok(n, !!r[0].late === !!late && r[1] === !!late && r[0].k === (late ? '자료 갱신 대기' : '기준 미충족') && (!due || r[0].d.replace(/^\d+-0?(\d+)-0?(\d+)$/, '$1.$2') === due), JSON.stringify(r)); }
  const D = [['그날 저녁 7시 전에는 기다림', '2026-12-31T23:30:00Z', '2026-12-30', '', false], ['그날 저녁 7시가 지나면 미갱신', '2027-01-01T00:30:00Z', '2026-12-30', '', true], ['주말·휴장일에는 마지막 거래일이면 정상', '2027-01-03T18:00:00Z', '2026-12-31', '', false], ['긴장도는 매주 나오는 자료라 8일까지 정상', '2027-01-05T18:00:00Z', '2026-12-28', 'geo', false], ['긴장도가 한 주를 건너뛰면 미갱신', '2027-01-11T18:00:00Z', '2026-12-28', 'geo', true], ['날짜가 없으면 판단하지 않음', '2027-01-05T18:00:00Z', '', '', false], ['달력 밖의 날은 판단하지 않음', '2032-01-05T18:00:00Z', '2026-12-28', '', false]];
  for (const [n, at, d, k, w] of D) { await p.clock.setFixedTime(new Date(at)); const r = await p.evaluate(([d, k]) => BB.late(d, k), [d, k]); ok(n, r === w, r); }
  await p.context().close();
  /* ② 첫 화면 — 대기 / 미충족, 지표별 날짜 */
  let q = await open('2026-12-31T23:00:00Z', mk('2026-12-24', '2026-12-31')), a = await tx(q, '.mu-ai .ag>.ar:first-child'), c = await tx(q, '.mu-m3>div');
  ok('첫 화면 — 계산 전이면 대기와 두 날짜', /자료 갱신 대기 12\.24 종가까지 계산 · 12\.31 종가 반영 전/.test(a) && !/기준 미충족|탐색 중/.test(a), a);
  ok('첫 화면 세 칸 — 값마다 실제 날짜, 긴장도는 따로', /^미국 증시 ?12\.31/.test(c) && /옵션 수급 ?12\.31/.test(c) && /주요 위험 ?12\.31/.test(c) && /상위 \d+% ?12\.28/.test(c) && !/미갱신/.test(c), c);
  await q.click('.mu-ai [data-bb=wait]'); await q.waitForSelector('#bbTip'); a = await tx(q, '#bbTip'); ok('말풍선 — 어느 종가가 빠졌는지', /자료 갱신 대기/.test(a) && /12\.31 종가로는 아직/.test(a) && /12\.24 종가 기준/.test(a), a);
  /* ③ 20분 넘게 열어 둔 화면으로 돌아오면 새 요약으로 */
  q.d = mk('2026-12-31', '2026-12-31', '2026-12-28', 'b'); await q.clock.runFor(21 * 6e4); await q.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await q.waitForFunction(() => /기준 미충족/.test(document.querySelector('.mu-ai').innerText), null, { timeout: 8000 }).catch(() => {}); a = await tx(q, '.mu-ai .ag>.ar:first-child'); ok('돌아오면 새 자료로 — 기준 미충족과 기준일', /기준 미충족 12\.31 종가 기준 · 매수 타이밍 탐색 중/.test(a), a);
  await q.click('.mu-ai [data-bb=wait]'); await q.waitForSelector('#bbTip'); a = await tx(q, '#bbTip'); ok('말풍선 — 점수가 기준보다 낮다고 적음', /기준 미충족/.test(a) && /기준보다 낮아 고르지 않았어요/.test(a) && /\d/.test(a), a); ok('오류 없음', !q.er.length, q.er.join()); await q.context().close();
  /* ④ 옵션·경제 탭 — 칸마다 날짜, 늦은 자료만 미갱신 */
  for (const [w, en] of [[344, 0], [390, 0], [390, 1], [1280, 0]]) {
    q = await open('2027-01-06T01:00:00Z', mk('2026-12-31', '2027-01-04', '2026-12-28'), { w, en }); c = await tx(q, '.mu-m3>div'); const t = `${w}px${en ? ' 영어' : ''}`, L = en ? 'Delayed' : '미갱신';
    ok(`${t} 첫 화면 — 하루 늦은 자료에 미갱신`, (c.match(new RegExp(L, 'g')) || []).length === 3 && !new RegExp(L + ' 12').test(c) && (!en || !/[가-힣]/.test(c)), c); ok(`${t} 첫 화면 넘침 없음`, await wide(q) <= 0 && await q.evaluate(() => [...document.querySelectorAll('.mu-m3 *')].every(n => { const r = n.getBoundingClientRect(), z = n.closest('.mu-m3>div').getBoundingClientRect(); return !r.width || r.right <= z.right + 1; })));
    ok(`${t} 첫 화면 세 칸 — 값 높이가 같음`, await q.evaluate(() => new Set([...document.querySelectorAll('.mu-m3>div>b')].map(n => Math.round(n.getBoundingClientRect().top))).size === 1));
    await q.click('#tabs [data-tab=econ]'); await q.waitForSelector('#ecTab .oe-g .oe-c', { timeout: 20000 }); await q.waitForTimeout(en ? 2500 : 500); c = await tx(q, '#ecTab .oe-g .dt'); ok(`${t} 시장 건전성 네 칸 — 날짜와 미갱신`, c === `${L} 1/4 ¦ 12/28 ¦ ${L} 1/4 ¦ ${L} ${en ? 'Sep–Nov data' : '9~11월 통계'}`, c);
    for (const [k, w2] of [['liq', en ? /Fed assets 12\.23, Treasury account 12\.29 and reverse repo 12\.31/ : /연준 총자산 12\.23 · 재무부 계좌 12\.29 · 역레포 12\.31/], ['econ', en ? /Statistics for 2026-09 to 2026-11/ : /9~11월 통계예요/]]) { await q.click(`#ecTab .oe-g [data-bb=${k}]`); const z = await tx(q, '#bbTip'); ok(`${t} 말풍선(${k}) — 구성 자료의 실제 날짜`, w2.test(z) && (!en || !/[가-힣]/.test(z)), z); await q.keyboard.press('Escape'); await q.evaluate(() => BB.close()); }
    const h = await tx(q, '#ecTab .oe-hd .oe-d'), f = await tx(q, '#ecTab .oe-ft .a'), k = await tx(q, '#dk-c3 .oe-ab'); ok(`${t} 머리·맨 아래 기준일 · AI 모델은 정상`, h.includes(L) && (f.match(new RegExp(L, 'g')) || []).length === 5 && f.includes(en ? 'Sep–Nov data' : '9~11월 통계') && k === (en ? 'Bar not met' : '기준 미충족'), [h, f, k].join(' | ')); ok(`${t} 탭 넘침·오류 없음`, await wide(q) <= 0 && !q.er.length, q.er.join());
    /* 위젯(갤럭시·아이폰)이 읽는 자리의 모양은 그대로 — 이름 칸에 날짜가 섞이지 않는다 */
    if (!en) ok(`${t} 위젯이 읽는 칸 그대로`, await q.evaluate(() => [...document.querySelectorAll('#ecTab .oe-g .oe-c')].every(n => !/\d+\/\d+/.test(n.querySelector('.k').textContent + n.querySelector('.s').textContent)))); await q.context().close();
  }
  /* ⑤ 요약이 아직 옛 모양이면(통계의 달이 없음) 모은 날이라고 적는다 */
  { const d = mk('2026-12-31', '2026-12-31'); delete d.market.econ.obs; delete d.market.liq.obs; q = await open('2027-01-01T17:00:00Z', d); await q.click('#tabs [data-tab=econ]'); await q.waitForSelector('#ecTab .oe-g .oe-c'); await q.waitForTimeout(400); c = await tx(q, '#ecTab .oe-g .dt'); ok('옛 요약 — 통계의 달 대신 수집일', c === '12/31 ¦ 12/28 ¦ 12/31 ¦ 12/31 수집', c);
    await q.click('#ecTab .oe-g [data-bb=liq]'); c = await tx(q, '#bbTip'); ok('옛 요약 — 말풍선에 없는 날짜를 만들지 않음', c.length > 10 && !/undefined|NaN|연준 총자산/.test(c), c); await q.context().close(); }
  await b.close(); srv.close(); console.log(bad ? `실패 ${bad}` : '모두 통과'); process.exit(bad ? 1 : 0);
})().catch(e => { console.log('실패 시험이 멈춤', String(e.stack || e).slice(0, 900)); process.exit(1); });
