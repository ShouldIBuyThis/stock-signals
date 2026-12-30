#!/usr/bin/env node
/* 종합 순위가 브라우저마다 달라지는지 확인하는 읽기 전용 도구(산식·자료를 바꾸지 않는다).
   실제 화면(index.html)을 열고 그 안의 currentOverallRanked()를 그대로 부른다.
   쓰기: BROWSER=chromium|webkit|firefox node tools/rank-browsers.js [결과.json] */
const http = require('http'), fs = require('fs'), path = require('path');
const ROOT = path.resolve(__dirname, '..'), NAME = process.env.BROWSER || 'chromium';
const TYPE = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.json': 'application/json', '.css': 'text/css', '.svg': 'image/svg+xml' };
const srv = http.createServer((q, r) => { const f = path.join(ROOT, decodeURIComponent(q.url.split('?')[0]).replace(/\/$/, '/index.html')); if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { r.writeHead(404); return r.end(); } r.writeHead(200, { 'content-type': TYPE[path.extname(f)] || 'application/octet-stream' }); fs.createReadStream(f).pipe(r); });
const probe = () => {
  const ord = () => currentOverallRanked().map(s => s.ticker), out = {}, U = signalUniverse(), n = U.length;
  out.ua = navigator.userAgent; out.n = n; out.bt = !!TICKER_BT; out.run_at = state.data.run_at || state.data.updated_at || null; out.input = U.map(s => s.ticker);
  out.order = ord(); out.again = ord().join() === out.order.join();
  /* 비교에 쓰는 값 그대로 뽑기 */
  const st = k => { const v = U.map(s => Number(s.sig[k]) || 0), m = v.reduce((a, b) => a + b, 0) / Math.max(1, v.length); return { m, sd: Math.sqrt(v.reduce((a, b) => a + (b - m) * (b - m), 0) / Math.max(1, v.length)) || 1 }; };
  const P = st('pullScore'), R = st('revScore'), hm = tickerHitRanks();
  out.key = {}; U.forEach(s => { const p = ((Number(s.sig.pullScore) || 0) - P.m) / P.sd, r = ((Number(s.sig.revScore) || 0) - R.m) / R.sd, h = hm[s.ticker]; out.key[s.ticker] = [s.sig.grade, h ? h.rank : null, Math.max(p, r), Math.min(p, r)]; });
  /* 비교용(화면에는 안 쓴다) — 모순이 없는 규칙이면 브라우저끼리 같아지는지. 적중률 순위가 없는 종목을 가운데/뒤로/기준에서 빼기 + 지금 비교식을 정해진 방법으로만 정렬 */
  const K = out.key, hs = Object.values(K).map(x => x[1]).filter(x => x !== null).sort((a, b) => a - b), mid = hs.length ? hs[Math.floor(hs.length / 2)] : 0, id = (a, b) => a < b ? -1 : a > b ? 1 : 0;
  const by = h => out.input.slice().sort((a, b) => K[b][0] - K[a][0] || h(a) - h(b) || K[b][2] - K[a][2] || K[b][3] - K[a][3] || id(a, b));
  const cur = (a, b) => K[b][0] - K[a][0] || (K[a][1] !== null && K[b][1] !== null ? K[a][1] - K[b][1] : 0) || K[b][2] - K[a][2] || K[b][3] - K[a][3] || id(a, b);
  const ins = []; out.input.slice().sort(id).forEach(x => { let i = ins.length; while (i && cur(ins[i - 1], x) > 0) i--; ins.splice(i, 0, x); });
  out.alt = { 가운데: by(t => K[t][1] === null ? mid : K[t][1]), 뒤로: by(t => K[t][1] === null ? 1e9 : K[t][1]), 적중률빼기: by(() => 0), 정렬법고정: ins };
  /* 화면에 실제로 찍힌 번호 */
  out.shown = [...document.querySelectorAll('#main .stock:not(.hk-stock)')].map(e => e.dataset.tk);
  return out;
};
if (process.argv[2] === '--compare') {
  const D = process.argv[3], L = fs.readdirSync(D).filter(f => f.endsWith('.json')).map(f => [f.replace('.json', ''), JSON.parse(fs.readFileSync(path.join(D, f)))]);
  for (const k of ['기본', '적중률자료없음']) { const b = L[0][1][k]; console.log('==', k, '기준', L[0][0], L[0][1].version);
    L.forEach(([n, j]) => { const a = j[k], m = {}; b.order.forEach((t, i) => m[t] = i); const v = a.order.map((t, i) => Math.abs(m[t] - i)); let same = 0; a.input.forEach(t => { if (JSON.stringify(a.key[t]) === JSON.stringify(b.key[t])) same++; });
      console.log(n.padEnd(18), String(j.version).padEnd(16), '계산값 같은 종목', same + '/' + a.n, '| 입력 순서 같음', a.input.join() === b.input.join(), '| 자리 다른 종목', v.filter(Boolean).length, '최대', Math.max(...v), '| 상위20 겹침', a.order.slice(0, 20).filter(t => b.order.slice(0, 20).includes(t)).length, '| 1~8위', a.order.slice(0, 8).join(' ')); }); }
  for (const a of ['가운데', '뒤로', '적중률빼기', '정렬법고정']) { const s = new Set(L.map(x => x[1]['기본'].alt[a].join())), z = L[0][1]['기본'], o = z.alt[a], m = {}; z.order.forEach((t, i) => m[t] = i); console.log('규칙', a, '브라우저별 결과 가짓수', s.size, '| 지금 화면(' + L[0][0] + ')과 자리 다른 종목', o.filter((t, i) => z.order[i] !== t).length, '| 앞 10:', o.slice(0, 10).join(' ')); }
  console.log('지금 규칙 브라우저별 결과 가짓수', new Set(L.map(x => x[1]['기본'].order.join())).size, '/', L.length);
  const T = ['TSM', 'NVDA', 'AAPL', '005930.KS', '000660.KS', 'GLD', 'AMZN', 'BRK-B']; console.log('종목별 순위(' + L.map(x => x[0]).join(' / ') + ')'); T.forEach(t => console.log(' ', t, L.map(x => x[1]['기본'].order.indexOf(t) + 1).join(' / '))); process.exit(0);
}
(async () => {
  await new Promise(r => srv.listen(0, '127.0.0.1', r)); const base = `http://127.0.0.1:${srv.address().port}/`;
  const PW = require('playwright'), B = await PW[NAME].launch(), out = { browser: NAME, version: B.version() };
  const open = async (o = {}) => {
    const c = await B.newContext({ viewport: { width: 480, height: 900 }, locale: o.locale || 'ko-KR', timezoneId: o.tz || 'Asia/Seoul' }), p = await c.newPage();
    await p.route('**/*', r => { const u = r.request().url(); if (!u.startsWith(base)) return r.abort(); if (o.noBt && /ticker-record\.json/.test(u)) return r.abort(); return r.continue(); });
    await p.addInitScript(l => { try { Object.entries(l || {}).forEach(([k, v]) => localStorage.setItem(k, v)); } catch (e) {} }, o.ls);
    await p.goto(base + 'index.html', { waitUntil: 'load' }); await p.waitForFunction(nb => typeof state !== 'undefined' && state.data && (nb || TICKER_BT), !!o.noBt, { timeout: 60000 }); await p.waitForTimeout(800); return p; };
  const run = async (k, o, f) => { const p = await open(o); if (f) { await p.evaluate(f); await p.waitForTimeout(500); } out[k] = await p.evaluate(probe); await p.context().close(); };
  await Promise.all([run('기본'), run('적중률자료없음', { noBt: 1 }), run('영어뉴욕', { locale: 'en-US', tz: 'America/New_York' }),
    run('국장만', {}, () => { state.market = 'kr'; render(); }), run('미장만', {}, () => { state.market = 'us'; render(); })]);
  const f = process.argv[2]; if (f) fs.writeFileSync(f, JSON.stringify(out));
  const a = out['기본']; console.log(NAME, out.version, '종목', a.n, '다시 불러도 같음', a.again, '| 앞 15:', a.order.slice(0, 15).join(' '));
  Object.keys(out).filter(k => out[k].order).forEach(k => { const o = out[k].order, m = {}; a.order.forEach((t, i) => m[t] = i); const d = o.filter((t, i) => m[t] !== i); console.log(' ', k, '기본과 자리 다른 종목', d.length, '가장 크게', Math.max(0, ...o.map((t, i) => Math.abs((m[t] ?? i) - i)))); });
  await B.close(); srv.close();
})().catch(e => { console.error(e); process.exit(1); });
