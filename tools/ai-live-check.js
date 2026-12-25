/* AI 비서 실제 연결 확인 — 사용: (저장소 루트에서) node tools/ai-live-check.js     (GitHub Actions에서만 된다. 이 컨테이너에서는 중계 서버 주소가 막혀 있다)
   사이트 화면(ai-ui.js)에서 진짜로 질문해 Gemini 답이 숫자 대조를 통과하는지 본다. 화면 파일은 저장소 것을 쓰고, LIVE=1이면 배포된 사이트를 한 번 연다.
   밖으로 나가는 요청은 중계 서버뿐이고, 보내는 것은 질문과 사이트 자료뿐이다. 무료 한도를 아끼려고 질문은 6개, 13초 간격이다. */
const fs = require('fs'), path = require('path'), ROOT = path.join(__dirname, '..'), LIVE = process.env.LIVE === '1', SITE = 'https://shouldibuythis.github.io/stock-signals/';
const { chromium } = require(process.env.PW || 'playwright-core');
const TY = { html: 'text/html', js: 'text/javascript', json: 'application/json', css: 'text/css', svg: 'image/svg+xml' }, CO = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' };
const API = fs.readFileSync(path.join(ROOT, 'ai-ui.js'), 'utf8').match(/https:\/\/stock-ai\.[a-z0-9-]+\.workers\.dev\//)[0], nap = t => new Promise(r => setTimeout(r, t));
let bad = 0, n = 0;

(async () => {
  const b = await chromium.launch({ channel: process.env.CHROME || 'chrome', args: ['--no-sandbox'] });
  const open = async en => {
    const c = await b.newContext({ viewport: { width: 390, height: 844 } }), p = await c.newPage(); p.er = []; p.got = [];
    p.on('pageerror', e => { if (!/^ResizeObserver loop/.test(e.message)) p.er.push(e.message); });
    p.on('response', async r => { if (r.url() === API && r.request().method() === 'POST') { let j = null; try { j = await r.json(); } catch (e) {} p.got.push({ s: r.status(), j, f: JSON.parse(r.request().postData()).facts }); } });
    await p.route('**/*', r => {
      const u = r.request().url(), own = u.startsWith(SITE), m = own ? u.slice(SITE.length) : (u.match(/raw\.githubusercontent\.com\/[^/]+\/[^/]+\/main\/(.*)/) || [])[1];
      if (u.startsWith(API)) return r.continue(); if (m === undefined) return r.abort(); if (LIVE) return r.continue();
      const f = path.join(ROOT, decodeURIComponent(m.split(/[?#]/)[0]).replace(/\.\./g, '') || 'index.html'); return fs.existsSync(f) ? r.fulfill({ body: fs.readFileSync(f), headers: CO, contentType: TY[path.extname(f).slice(1)] || 'application/octet-stream' }) : r.fulfill({ status: 404, body: '' });
    });
    await p.addInitScript(() => localStorage.setItem('ss-ai-ok', '1'));
    await p.goto(SITE + (en ? '?lang=en' : ''), { waitUntil: 'domcontentloaded' }); await p.waitForFunction(() => typeof state !== 'undefined' && state.data && allStocks().length > 0 && window.__aiKit, null, { timeout: 60000 }); await p.waitForTimeout(en ? 4000 : 800);
    await p.click('#fabAi'); await p.waitForFunction(() => __aiKit.GM.st !== null, null, { timeout: 15000 }).catch(() => {}); console.log(`\n══ ${en ? '영어' : '한국어'} 화면 · 서버 준비됨: ${await p.evaluate(() => __aiKit.GM.st)}`); return p;
  };
  const ask = async (p, t, off) => {
    if (n++) await nap(13000); const k = p.got.length, t0 = Date.now(); await p.fill('.ai-f input', t); await p.press('.ai-f input', 'Enter');
    await p.waitForFunction(() => !document.querySelector('.ai-l .ai-wt'), null, { timeout: 30000 }).catch(() => {}); await p.waitForTimeout(500);
    const g = p.got[k], v = await p.evaluate(() => { const l = document.querySelectorAll('.ai-l .ai-o'), o = l[l.length - 1]; return o ? o.innerText.replace(/\s+/g, ' ') : ''; }), used = /Gemini가 사이트 자료를 정리|Written by Gemini/.test(v), good = !!(g && g.s === 200 && g.j && g.j.lead && used && (!off || g.j.answerable === false)), said = g && g.j && g.j.lead ? JSON.stringify([g.j.lead, g.j.points, g.j.table]) : '', odd = said.match(/더하기|빼기|퍼센트|알에스아이|에이치엠엠|[가-힣]니다[."]/g); if (!good || odd) bad++; if (odd) console.log('  말투 확인 필요:', [...new Set(odd)].join(' '));
    console.log(`\n${good ? '통과' : '실패'} [${t}] ${((Date.now() - t0) / 1000).toFixed(1)}초 · 응답 ${g ? g.s : '없음'} · ${g && g.j && (g.j.model || g.j.error) || ''} · 보낸 자료 ${g ? g.f.length : 0}자\n  받은 답: ${JSON.stringify(g && g.j)}\n  화면: ${v.slice(0, 700)}`);
  };
  let p = await open(0); const s = await p.evaluate(() => { const a = allStocks().filter(z => !z._benchmark && /^[A-Z]{2,5}$/.test(z.ticker)), h = t => a.find(z => z.ticker === t); const z = h('NVDA') || a[0]; return { t: z.ticker, n: z.name || z.ticker }; });
  await ask(p, `${s.n} 지금 상태를 쉽게 설명해줘`); await ask(p, '오늘 신호가 겹친 종목을 비교해줘'); await ask(p, '실물경제는 좋은데 주가가 못 따라간 테마는?'); await ask(p, '지금 시장 분위기는 어때?'); await ask(p, '김치찌개 끓이는 법 알려줘', 1);
  if (p.er.length) { bad++; console.log('화면 오류', p.er.slice(0, 3)); } await p.context().close();
  p = await open(1); await ask(p, `How is ${s.t} doing right now?`); const ko = p.got[0] && p.got[0].j && /[가-힣]/.test(JSON.stringify([p.got[0].j.lead, p.got[0].j.points])); if (ko) { bad++; console.log('실패 영어 답에 한글'); } if (p.er.length) { bad++; console.log('화면 오류', p.er.slice(0, 3)); }
  console.log(bad ? `\n실패 ${bad}` : '\n모두 통과'); process.exit(bad ? 1 : 0);
})().catch(e => { console.error('중단', e.message.slice(0, 500)); process.exit(1); });
