#!/usr/bin/env node
/* 전체순위 '종합' 순서 시험 — 종목을 어떤 순서로 넣어도 같은 순위가 나와야 한다(비교 규칙에 모순이 없다는 뜻).
   실제 화면의 currentOverallRanked()를 그대로 부른다. BROWSER=webkit|firefox로 다른 브라우저도 돈다. */
const http = require('http'), fs = require('fs'), path = require('path'), crypto = require('crypto'), PW = require('playwright');
const ROOT = path.resolve(__dirname, '..'), TY = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.json': 'application/json', '.css': 'text/css', '.svg': 'image/svg+xml' };
const srv = http.createServer((q, r) => { const f = path.join(ROOT, decodeURIComponent(q.url.split('?')[0]).replace(/\/$/, '/index.html')); if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { r.writeHead(404); return r.end(); } r.writeHead(200, { 'content-type': TY[path.extname(f)] || 'application/octet-stream' }); fs.createReadStream(f).pipe(r); });
let n = 0, bad = 0; const ok = (t, c, d = '') => { n++; if (!c) { bad++; console.log('실패', t, String(d).slice(0, 300)); } };
(async () => {
  await new Promise(r => srv.listen(0, '127.0.0.1', r)); const base = `http://127.0.0.1:${srv.address().port}/`, name = process.env.BROWSER || 'chromium', B = await PW[name].launch();
  const p = await (await B.newContext({ viewport: { width: 480, height: 900 } })).newPage(), er = []; p.on('pageerror', e => er.push(e.message));
  await p.route('**/*', r => r.request().url().startsWith(base) ? r.continue() : r.abort());
  await p.goto(base + 'index.html'); await p.waitForFunction(() => typeof state !== 'undefined' && state.data && TICKER_BT, null, { timeout: 60000 }); await p.waitForTimeout(500);
  const x = await p.evaluate(() => {
    const U = signalUniverse().slice(), keep = window.signalUniverse, ord = () => currentOverallRanked().map(s => s.ticker), base = ord(), hm = tickerHitRanks();
    let seed = 7, diff = 0; const rnd = () => (seed = seed * 16807 % 2147483647) / 2147483647;
    for (let k = 0; k < 40; k++) { const a = U.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } window.signalUniverse = () => a; if (ord().join() !== base.join()) diff++; }
    window.signalUniverse = keep;
    const by = Object.fromEntries(U.map(s => [s.ticker, s])), g = base.map(t => by[t].sig.grade), rk = U.map(s => hm[s.ticker]).filter(Boolean).map(v => v.rank).sort((a, b) => a - b), mid = rk[Math.floor(rk.length / 2)];
    const none = base.filter(t => !hm[t]);
    let hitBad = 0; base.forEach((t, i) => { const u = base[i + 1]; if (u && g[i] === g[i + 1] && (hm[t] ? hm[t].rank : mid) > (hm[u] ? hm[u].rank : mid)) hitBad++; });
    state.tab = 'all'; state.sort = 'overall'; render();
    return { diff, base, n: U.length, down: g.every((v, i) => !i || g[i - 1] >= v), hitBad, none: none.length, avg: none.reduce((a, t) => a + base.indexOf(t) + 1, 0) / Math.max(1, none.length), map: Object.entries(overallRankMap()).every(([t, i]) => base[i - 1] === t), alt: base.length === new Set(base).size };
  });
  ok('넣는 순서를 40번 바꿔도 순위가 같다', x.diff === 0, x.diff + '번 달라짐'); ok('종목이 빠지거나 겹치지 않는다', x.alt && x.base.length === x.n);
  ok('등급이 높은 종목이 먼저', x.down); ok('등급이 같으면 적중률 순위 순(기록 없는 종목은 가운데 값)', x.hitBad === 0, x.hitBad); ok('화면 순위 번호도 같은 순서', x.map); ok('스크립트 오류 0', !er.length, er.join());
  console.log(`${name} ${B.version()}: ${n}가지 확인 · 실패 ${bad} · 종목 ${x.n}(기록 없음 ${x.none}, 평균 ${x.avg.toFixed(0)}위) · 순서 지문 ${crypto.createHash('sha256').update(x.base.join()).digest('hex').slice(0, 12)} · 앞 10 ${x.base.slice(0, 10).join(' ')}`);
  await B.close(); srv.close(); process.exit(bad ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
